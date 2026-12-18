// Lesson/test flow: state machine, content loading, grading, tracker and handbook updates.
// The view (views/lesson.js) only renders the session and calls these functions.
//
// Lesson steps: review → explanation → exercises → correction → [extra → extraCorrection] → end
// Test steps:                          exercises → correction → [extra → extraCorrection] → end
//
// session = {
//   token, planId, kind, step, startedAt,
//   review: {items, answers, results, note} | null, reviewSkipped,
//   main:   {items, answers, results, note} | null,
//   extra:  {items, answers, results, note} | null,
//   handbookChanges: [{id, title, action}], summary: {...} | null
// }

import { store } from './store.js';
import { runTask } from './api.js';
import { getPlanItem, previousLesson } from './core/curriculum.js';
import { gradeSetLocally, fallbackVerdict, score, wrongRules } from './core/grading.js';
import { recordMistake, recurringMistakes, ruleCatalog } from './core/tracker.js';
import { sectionFromExplanation, upsertSection, applyGapUpdate } from './core/handbook.js';

/** In-memory loading/error flags (not persisted): key → true / message */
const pending = new Map();
const errors = new Map();
let onChange = () => {};

export function setChangeListener(fn) {
  onChange = fn;
}

const S = () => store.state.session;
const flagKey = (key) => `${S()?.token}:${key}`;
export const isLoading = (key) => pending.has(flagKey(key));
export const loadError = (key) => errors.get(flagKey(key)) || null;

const emptySet = (items) => ({ items, answers: {}, results: null, note: '' });
const recurringRules = () => recurringMistakes(store.state.mistakes).slice(0, 15).map((m) => ({ id: m.id, label: m.label }));
const knownRules = () => ruleCatalog(store.state.mistakes);

export function startItem(planId) {
  const item = getPlanItem(planId);
  if (!item) throw new Error(`Unknown lesson: ${planId}`);
  const isLesson = item.kind === 'lesson';
  // Nothing to review before the first lesson if there are no mistakes yet.
  const skipReview = isLesson && !previousLesson(planId) && recurringRules().length === 0;
  store.update((state) => {
    state.session = {
      token: `${planId}-${Date.now()}`,
      planId,
      kind: item.kind,
      step: !isLesson ? 'exercises' : skipReview ? 'explanation' : 'review',
      startedAt: new Date().toISOString(),
      review: null,
      reviewSkipped: skipReview,
      main: null,
      extra: null,
      handbookChanges: [],
      summary: null,
    };
  });
  ensureData();
}

export function abandon() {
  store.update((state) => {
    state.session = null;
  });
}

/** Run `loader` once for `key`, store its result with `apply`, and re-render. */
async function load(key, loader, apply) {
  const session = S();
  if (!session) return;
  const fk = flagKey(key);
  // A failed load is retried only when the learner presses "Try again" (see retry()).
  if (pending.has(fk) || errors.has(fk)) return;
  pending.set(fk, true);
  onChange();
  try {
    const result = await loader();
    // Ignore results that arrive after the learner left this lesson
    if (S()?.token === session.token) store.update((state) => apply(state, result));
  } catch (err) {
    errors.set(fk, err.message);
  } finally {
    pending.delete(fk);
    onChange();
  }
}

function loadReview() {
  const s = S();
  if (s.review || s.reviewSkipped) return;
  load('review', () => runTask('review', { planId: s.planId, recurring: recurringRules(), knownRules: knownRules() }),
    (state, res) => { state.session.review = emptySet(res.items); });
}

function loadExplanation() {
  const s = S();
  if (s.kind !== 'lesson' || store.state.lessonCache[s.planId]) return;
  load('explanation', () => runTask('explanation', { planId: s.planId }),
    (state, res) => { state.lessonCache[s.planId] = { explanation: res, createdAt: new Date().toISOString() }; });
}

function loadMain() {
  const s = S();
  if (s.main) return;
  const loader = s.kind === 'lesson'
    ? () => runTask('exercises', { planId: s.planId, knownRules: knownRules() })
    : () => runTask('test', { planId: s.planId, recurring: recurringRules(), knownRules: knownRules() });
  load('main', loader, (state, res) => { state.session.main = emptySet(res.items); });
}

function loadExtra() {
  const s = S();
  if (s.extra || !s.main?.results) return;
  const rules = wrongRules(s.main.results);
  if (!rules.length) return;
  load('extra', () => runTask('extra', { planId: s.planId, rules, knownRules: knownRules() }),
    (state, res) => { state.session.extra = emptySet(res.items); });
}

/**
 * Start whatever loading the current step needs, and prefetch the next steps
 * so the learner does not wait (explanation and exercises load while doing the review).
 */
export function ensureData() {
  const s = S();
  if (!s) return;
  switch (s.step) {
    case 'review':
      loadReview(); loadExplanation(); loadMain();
      break;
    case 'explanation':
      loadExplanation(); loadMain();
      break;
    case 'exercises':
      loadMain();
      break;
    case 'extra':
      loadExtra();
      break;
    default:
      break;
  }
}

export function retry(key) {
  errors.delete(flagKey(key));
  ensureData();
}

export function setAnswer(setKey, itemId, value) {
  const set = S()?.[setKey];
  if (!set || set.results) return;
  set.answers[itemId] = value;
  store.save();
}

export function goTo(step) {
  store.update((state) => { state.session.step = step; });
  ensureData();
  onChange();
}

function mergeHandbookChange(changes, change) {
  if (change.action === 'unchanged') return changes;
  const existing = changes.find((c) => c.id === change.id);
  if (!existing) return [...changes, change];
  if (change.action === 'created') existing.action = 'created';
  return changes;
}

/**
 * Grade a set: local check first, then Claude for free-text answers that did not match.
 * Records mistakes in the tracker and applies handbook updates for gaps outside the topic.
 */
export async function submitSet(setKey) {
  const s = S();
  const set = s?.[setKey];
  if (!set || set.results || isLoading(`grade-${setKey}`)) return;
  const token = s.token;
  const itemsById = new Map(set.items.map((i) => [i.id, i]));
  // An untouched correct_mistake box still contains the original sentence: that is the answer.
  const answers = { ...set.answers };
  for (const item of set.items) {
    if (item.type === 'correct_mistake' && answers[item.id] === undefined) answers[item.id] = item.prompt;
  }
  let results = gradeSetLocally(set.items, answers);
  const toCheck = results.filter((r) => r.verdict === 'pending');
  let note = '';
  let gapUpdates = [];

  if (toCheck.length) {
    pending.set(flagKey(`grade-${setKey}`), true);
    onChange();
    try {
      const res = await runTask('adjudicate', {
        planId: s.planId,
        items: toCheck.map((r) => {
          const item = itemsById.get(r.id);
          return {
            id: r.id, type: item.type, prompt: item.prompt, verb_hint: item.verb_hint,
            user_answer: r.userAnswer, accepted_answers: item.answers, rule_id: item.rule_id, rule_label: item.rule_label,
          };
        }),
        knownRules: knownRules(),
        handbookSections: Object.values(store.state.handbook).map((h) => ({ id: h.id, title: h.title })),
      });
      const verdicts = new Map(res.results.map((r) => [r.id, r]));
      results = results.map((r) => {
        if (r.verdict !== 'pending') return r;
        const v = verdicts.get(r.id);
        if (!v) return fallbackVerdict(r, itemsById.get(r.id));
        return {
          ...r,
          verdict: v.verdict,
          correctAnswer: v.correct_answer || r.correctAnswer,
          why: v.why || r.why,
          whyIt: v.why_it || r.whyIt,
          ruleId: v.rule_id || r.ruleId,
          ruleLabel: v.rule_label || r.ruleLabel,
          typoNote: v.typo_note || '',
        };
      });
      gapUpdates = res.handbook_updates || [];
    } catch (err) {
      results = results.map((r) => (r.verdict === 'pending' ? fallbackVerdict(r, itemsById.get(r.id)) : r));
      note = `Claude could not check ${toCheck.length} answer(s) (${err.message}). They were checked locally, which is stricter: a valid alternative answer may be marked wrong.`;
    } finally {
      pending.delete(`${token}:grade-${setKey}`);
    }
  }

  if (S()?.token !== token) return; // learner left meanwhile

  store.update((state) => {
    const session = state.session;
    const date = new Date().toISOString();
    session[setKey].results = results;
    session[setKey].note = note;
    for (const r of results) {
      if (r.verdict !== 'wrong') continue;
      const item = itemsById.get(r.id);
      state.mistakes = recordMistake(state.mistakes, {
        ruleId: r.ruleId, ruleLabel: r.ruleLabel, prompt: item.prompt,
        given: r.userAnswer || '(no answer)', correct: r.correctAnswer, lessonId: session.planId, date,
      });
    }
    for (const update of gapUpdates) {
      const { handbook, change } = applyGapUpdate(state.handbook, update, date);
      state.handbook = handbook;
      session.handbookChanges = mergeHandbookChange(session.handbookChanges, change);
    }
    if (setKey === 'main') session.step = 'correction';
    if (setKey === 'extra') session.step = 'extraCorrection';
  });
  onChange();
}

/** Close the lesson: progress, history, handbook section for the topic. */
export function finish() {
  const s = S();
  if (!s || s.step === 'end' || !s.main?.results) return;
  store.update((state) => {
    const session = state.session;
    const date = new Date().toISOString();
    const main = score(session.main.results);
    const extra = session.extra?.results ? score(session.extra.results) : null;
    const review = session.review?.results ? score(session.review.results) : null;

    if (session.kind === 'lesson') {
      const explanation = state.lessonCache[session.planId]?.explanation;
      if (explanation) {
        const section = sectionFromExplanation(getPlanItem(session.planId), explanation, date);
        const { handbook, change } = upsertSection(state.handbook, section, date);
        state.handbook = handbook;
        session.handbookChanges = mergeHandbookChange(session.handbookChanges, change);
      }
    }

    const previous = state.progress.completed[session.planId];
    const thisPct = main.total ? Math.round((main.right / main.total) * 100) : 0;
    state.progress.completed[session.planId] = {
      lastRight: main.right,
      lastTotal: main.total,
      bestPct: Math.max(previous?.bestPct ?? 0, thisPct),
      attempts: (previous?.attempts ?? 0) + 1,
      completedAt: date,
    };
    state.progress.history.push({
      id: session.planId, date, right: main.right, total: main.total,
      extraRight: extra?.right ?? null, extraTotal: extra?.total ?? null,
    });
    session.summary = { main, extra, review, date };
    session.step = 'end';
  });
  onChange();
}
