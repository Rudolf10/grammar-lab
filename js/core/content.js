// Lesson content: reading and checking lesson files, and picking exercises for
// lessons, reviews, extra rounds and tests. Pure logic (no DOM), tested in Node.
//
// A lesson file is JSON (see public/lessons/L01.json and public/lessons/TEMPLATE.json):
// {
//   "format": "grammarlab-lesson", "version": 1, "id": "L01", "title": "...", "group": "...",
//   "rules": { "key": "human-readable rule name" },
//   "explanation": { summary, rule[], why[], table{caption,headers,rows}, examples[{en,it,note}],
//                    vocabulary[{en,it}], italian_mistakes[{wrong,right,why}],
//                    false_friends[{word,looks_like_it,actually_means_it,note}], exceptions[] },
//   "exercises": [ { type, rule, prompt, verb?, options?, answer? | answers?, it, why, why_it } ]
// }
// A file can also hold several lessons: { "format": "grammarlab-lessons", "lessons": [ ... ] }.

import { getPlanItem, previousLesson, setCustomLessons, BUILTIN_IDS } from './curriculum.js';
import { sanitizeItem } from './postprocess.js';

export const LESSON_FORMAT = 'grammarlab-lesson';
export const LESSONS_FORMAT = 'grammarlab-lessons';
const TYPES = ['gap_fill', 'multiple_choice', 'choose_form', 'correct_mistake'];
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const strList = (v) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/**
 * Check a lesson object and convert it to the internal shape.
 * Throws an Error whose message lists the problems in plain words.
 */
export function normalizeLesson(raw) {
  const problems = [];
  if (!isObject(raw)) throw new Error('The lesson is not a JSON object.');
  const id = str(raw.id);
  const where = id || str(raw.title) || 'lesson';
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(id)) problems.push('"id" is missing or not valid (use letters, numbers, - or _, e.g. "C01").');
  if (!str(raw.title)) problems.push('"title" is missing.');
  const rules = isObject(raw.rules) ? raw.rules : {};
  if (!Object.keys(rules).length) problems.push('"rules" is missing or empty.');
  const e = isObject(raw.explanation) ? raw.explanation : null;
  if (!e) problems.push('"explanation" is missing.');
  const exercises = Array.isArray(raw.exercises) ? raw.exercises : [];
  if (exercises.length < 5) problems.push('"exercises" needs at least 5 exercises (15 or more is better).');

  const items = [];
  exercises.forEach((ex, i) => {
    const n = i + 1;
    if (!isObject(ex)) return problems.push(`Exercise ${n} is not an object.`);
    if (!TYPES.includes(ex.type)) return problems.push(`Exercise ${n}: "type" must be one of ${TYPES.join(', ')}.`);
    if (!str(rules[ex.rule])) return problems.push(`Exercise ${n}: "rule" must be one of the keys in "rules".`);
    const answers = ex.answers !== undefined ? strList(ex.answers) : strList([ex.answer]);
    const item = sanitizeItem({
      id: `${id}-${String(n).padStart(2, '0')}`,
      type: ex.type,
      prompt: str(ex.prompt),
      verb_hint: ex.type === 'gap_fill' ? str(ex.verb) : '',
      options: strList(ex.options),
      answers,
      translation_it: str(ex.it),
      rule_id: `${id}-${ex.rule}`,
      rule_label: str(rules[ex.rule]),
      explanation: str(ex.why),
      explanation_it: str(ex.why_it),
    });
    if (!item) {
      return problems.push(`Exercise ${n} ("${str(ex.prompt).slice(0, 50)}") is not usable: check the "___" gap, the options and the answer.`);
    }
    items.push({ ...item, id: `${id}-${String(n).padStart(2, '0')}`, lessonId: id });
  });

  if (problems.length) throw new Error(`${where}: ${problems.join(' ')}`);
  const list = (v, map) => (Array.isArray(v) ? v.filter(isObject).map(map) : []);
  return {
    id,
    title: str(raw.title),
    group: str(raw.group) || 'My lessons',
    focus: strList(raw.focus),
    rules,
    items,
    explanation: {
      title: str(raw.title),
      summary: str(e.summary),
      rule: strList(e.rule),
      why: strList(e.why),
      table: isObject(e.table) && Array.isArray(e.table.headers) && e.table.headers.length
        ? { caption: str(e.table.caption), headers: e.table.headers.map(String), rows: (e.table.rows || []).map((r) => (Array.isArray(r) ? r.map(String) : [])) }
        : null,
      examples: list(e.examples, (x) => ({ en: str(x.en), it: str(x.it), note: str(x.note) })),
      vocabulary: list(e.vocabulary, (x) => ({ en: str(x.en), it: str(x.it) })),
      italian_mistakes: list(e.italian_mistakes, (x) => ({ wrong: str(x.wrong), right: str(x.right), why: str(x.why) })),
      false_friends: list(e.false_friends, (x) => ({ word: str(x.word), looks_like_it: str(x.looks_like_it), actually_means_it: str(x.actually_means_it), note: str(x.note) })),
      exceptions: strList(e.exceptions),
    },
  };
}

/** Lessons contained in an imported file (one lesson or a collection). */
export function lessonsFromFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON. If you copied it from a chat, make sure you copied all of it.');
  }
  if (isObject(data) && data.format === LESSONS_FORMAT && Array.isArray(data.lessons)) return data.lessons.map(normalizeLesson);
  if (Array.isArray(data)) return data.map(normalizeLesson);
  if (isObject(data) && (data.format === LESSON_FORMAT || data.exercises)) return [normalizeLesson(data)];
  throw new Error('This file does not contain lessons for this app.');
}

// ---------- registry ----------

/** lessonId → normalized lesson */
const CONTENT = new Map();
const ITEMS_BY_RULE = new Map();
const LESSON_OF_RULE = new Map();

function index() {
  ITEMS_BY_RULE.clear();
  LESSON_OF_RULE.clear();
  for (const lesson of CONTENT.values()) {
    for (const item of lesson.items) {
      if (!ITEMS_BY_RULE.has(item.rule_id)) ITEMS_BY_RULE.set(item.rule_id, []);
      ITEMS_BY_RULE.get(item.rule_id).push(item);
      LESSON_OF_RULE.set(item.rule_id, lesson.id);
    }
  }
}

const BUILTIN = new Map(); // lessons shipped with the app
let custom = []; // imported lessons (already normalized)

function rebuild() {
  CONTENT.clear();
  for (const [id, lesson] of BUILTIN) CONTENT.set(id, lesson);
  for (const lesson of custom) CONTENT.set(lesson.id, lesson); // an import can replace a built-in lesson
  setCustomLessons(custom.filter((l) => !BUILTIN_IDS.has(l.id)));
  index();
}

/** Register the built-in lessons (normalized). */
export function registerBuiltinLessons(lessons) {
  for (const lesson of lessons) BUILTIN.set(lesson.id, lesson);
  rebuild();
}

/** Replace the set of imported lessons (normalized, as saved in the state). */
export function setImportedLessons(lessons) {
  custom = [...lessons];
  rebuild();
}

export const hasContent = (lessonId) => CONTENT.has(lessonId);
export const getLessonContent = (lessonId) => CONTENT.get(lessonId) || null;
export const getExplanation = (lessonId) => CONTENT.get(lessonId)?.explanation || null;
export const lessonOfRule = (ruleId) => LESSON_OF_RULE.get(ruleId) || null;

/**
 * Load the built-in lessons listed in lessons/index.json.
 * @returns {Promise<string[]>} problems found (empty if all good)
 */
export async function loadBuiltinLessons(fetchImpl = globalThis.fetch.bind(globalThis), base = 'lessons/') {
  const problems = [];
  const list = await (await fetchImpl(`${base}index.json`)).json();
  const results = await Promise.allSettled(list.files.map(async (file) => {
    const res = await fetchImpl(`${base}${file}`);
    if (!res.ok) throw new Error(`${file}: not found`);
    return normalizeLesson(await res.json());
  }));
  const lessons = [];
  for (const r of results) {
    if (r.status === 'fulfilled') lessons.push(r.value);
    else problems.push(r.reason.message);
  }
  registerBuiltinLessons(lessons);
  return problems;
}

// ---------- pickers (rng injectable for tests) ----------

function shuffle(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Keep the bank order (easier → harder) of the chosen items. */
function inBankOrder(items) {
  const order = new Map();
  let i = 0;
  for (const lesson of CONTENT.values()) for (const item of lesson.items) order.set(item.id, i++);
  return [...items].sort((a, b) => order.get(a.id) - order.get(b.id));
}

/** Add random items from `pool` to `chosen` until it has `n` items (no duplicates). */
function take(pool, n, chosen, rng) {
  for (const item of shuffle(pool, rng)) {
    if (chosen.length >= n) break;
    if (!chosen.some((c) => c.id === item.id)) chosen.push(item);
  }
  return chosen;
}

const itemsOfRules = (ruleIds) => ruleIds.flatMap((id) => ITEMS_BY_RULE.get(id) || []);

/** 10 exercises from the lesson bank, with every exercise type represented. */
export function pickExercises(lessonId, { n = 10, rng = Math.random } = {}) {
  const items = CONTENT.get(lessonId)?.items || [];
  const chosen = [];
  for (const type of TYPES) take(items.filter((i) => i.type === type), chosen.length + 1, chosen, rng);
  return inBankOrder(take(items, n, chosen, rng));
}

/** 3 gap-fill sentences on the recurring mistakes and on the previous lesson. */
export function pickReview(lessonId, { recurringRuleIds = [], rng = Math.random, n = 3 } = {}) {
  const prev = previousLesson(lessonId);
  const gaps = (items) => items.filter((i) => i.type === 'gap_fill' && i.lessonId !== lessonId);
  const recurringPool = gaps(itemsOfRules(recurringRuleIds));
  const prevPool = prev ? gaps(CONTENT.get(prev.id)?.items || []) : [];
  const chosen = [];
  take(recurringPool, Math.min(2, n), chosen, rng); // up to 2 on recurring mistakes
  take(prevPool, n, chosen, rng); // the rest on the previous lesson
  take(recurringPool, n, chosen, rng); // fill up if needed
  return chosen;
}

/** 5 new sentences on the rules got wrong, avoiding sentences already used in this lesson. */
export function pickExtra(wrongRuleIds, { excludeIds = [], rng = Math.random, n = 5 } = {}) {
  const exclude = new Set(excludeIds);
  const pools = wrongRuleIds.map((id) => shuffle((ITEMS_BY_RULE.get(id) || []).filter((i) => !exclude.has(i.id)), rng));
  const chosen = [];
  for (let round = 0; chosen.length < n && pools.some((p) => p.length > round); round++) {
    for (const pool of pools) if (pool[round] && chosen.length < n) chosen.push(pool[round]);
  }
  // not enough new sentences: reuse sentences of the same rules, then of the same lessons
  take(itemsOfRules(wrongRuleIds), n, chosen, rng);
  const lessons = new Set(wrongRuleIds.map(lessonOfRule));
  take([...lessons].flatMap((id) => CONTENT.get(id)?.items || []).filter((i) => !exclude.has(i.id)), n, chosen, rng);
  return chosen;
}

/** 20 sentences: up to 6 on recurring mistakes, the rest spread across the covered lessons. */
export function pickTest(testId, { recurringRuleIds = [], rng = Math.random, n = 20 } = {}) {
  const test = getPlanItem(testId);
  const covered = test.covers.filter((id) => CONTENT.has(id));
  const coveredSet = new Set(covered);
  const chosen = [];
  take(itemsOfRules(recurringRuleIds).filter((i) => coveredSet.has(i.lessonId)), 6, chosen, rng);
  // T3 covers the whole plan with extra weight on lessons 21–30
  const order = shuffle(testId === 'T3' ? [...covered, ...covered.slice(20)] : covered, rng);
  for (let round = 0; chosen.length < n && round < 25; round++) {
    for (const id of order) {
      if (chosen.length >= n) break;
      take(CONTENT.get(id).items, chosen.length + 1, chosen, rng);
    }
  }
  return inBankOrder(chosen);
}
