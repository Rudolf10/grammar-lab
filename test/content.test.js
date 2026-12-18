// Checks every built-in lesson file and the exercise pickers.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadBuiltinLessons, getLessonContent, lessonsFromFile, setImportedLessons,
  pickExercises, pickReview, pickExtra, pickTest, lessonOfRule, normalizeLesson,
} from '../public/js/core/content.js';
import { LESSONS, getPlanItem, PLAN } from '../public/js/core/curriculum.js';
import { gradeItemLocally, normalize } from '../public/js/core/grading.js';

const LESSON_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'lessons');
const fsFetch = async (url) => {
  const text = await readFile(path.join(LESSON_DIR, url.replace(/^lessons\//, '')), 'utf8');
  return { ok: true, json: async () => JSON.parse(text) };
};

let index;
before(async () => {
  index = JSON.parse(await readFile(path.join(LESSON_DIR, 'index.json'), 'utf8'));
  const problems = await loadBuiltinLessons(fsFetch);
  assert.deepEqual(problems, []);
});

const loaded = () => LESSONS.filter((l) => getLessonContent(l.id));
let seq = 0;
const rng = () => ((seq = (seq * 9301 + 49297) % 233280) / 233280); // deterministic

test('index lists one file per lesson, matching the plan', () => {
  for (const file of index.files) assert.match(file, /^L\d\d\.json$/);
  for (const lesson of loaded()) {
    const content = getLessonContent(lesson.id);
    assert.equal(content.title, lesson.title, `${lesson.id} title differs from the plan`);
  }
});

test('every lesson has a complete explanation', () => {
  for (const { id } of loaded()) {
    const e = getLessonContent(id).explanation;
    assert.ok(e.summary, `${id} summary`);
    assert.ok(e.rule.length >= 2, `${id} rule`);
    assert.ok(e.why.length >= 2, `${id} why`);
    assert.ok(e.table && e.table.rows.length >= 3, `${id} table`);
    for (const row of e.table.rows) assert.equal(row.length, e.table.headers.length, `${id} table row ${row[0]}`);
    assert.ok(e.examples.length >= 6, `${id} examples`);
    for (const x of e.examples) assert.ok(x.en && x.it, `${id} example translation: ${x.en}`);
    assert.ok(e.italian_mistakes.length >= 3, `${id} italian mistakes`);
    assert.ok(e.vocabulary.length >= 3, `${id} vocabulary`);
  }
});

test('every lesson has 15+ exercises of all four types, every rule practised twice', () => {
  for (const { id } of loaded()) {
    const { items, rules } = getLessonContent(id);
    assert.ok(items.length >= 15, `${id} has only ${items.length} exercises`);
    const types = new Set(items.map((i) => i.type));
    assert.equal(types.size, 4, `${id} types: ${[...types]}`);
    assert.ok(items.filter((i) => i.type === 'gap_fill').length >= 4, `${id} needs 4+ gap fills (reviews use them)`);
    for (const key of Object.keys(rules)) {
      const n = items.filter((i) => i.rule_id === `${id.toLowerCase()}-${key}`).length;
      assert.ok(n >= 2, `${id} rule "${key}" is used ${n} time(s)`);
    }
  }
});

test('every exercise is self-consistent', () => {
  const prompts = new Set();
  for (const { id } of loaded()) {
    for (const item of getLessonContent(id).items) {
      const where = `${item.id} "${item.prompt}"`;
      assert.ok(item.translation_it && item.explanation && item.explanation_it, `${where}: missing translation/why`);
      for (const a of item.answers) assert.equal(gradeItemLocally(item, a).verdict, 'correct', `${where}: answer "${a}"`);
      assert.ok(!item.answers.some((a) => a.includes('___')), `${where}: answer contains a gap`);
      if (item.type === 'correct_mistake') {
        assert.notEqual(gradeItemLocally(item, item.prompt).verdict, 'correct', `${where}: wrong sentence accepted`);
      }
      if (item.type === 'gap_fill') assert.ok(item.verb_hint, `${where}: no verb in brackets`);
      if (item.type === 'multiple_choice' || item.type === 'choose_form') {
        const wrong = item.options.filter((o) => normalize(o) !== normalize(item.answers[0]));
        assert.equal(wrong.length, item.options.length - 1, `${where}: options`);
      }
      const key = normalize(item.prompt);
      assert.ok(!prompts.has(key), `${where}: duplicate sentence`);
      prompts.add(key);
    }
  }
});

test('pickExercises: 10 different exercises, all types', () => {
  for (const { id } of loaded()) {
    const items = pickExercises(id, { rng });
    assert.equal(items.length, 10, id);
    assert.equal(new Set(items.map((i) => i.id)).size, 10, id);
    assert.equal(new Set(items.map((i) => i.type)).size, 4, id);
  }
});

test('pickReview: 3 gap fills from the previous lesson and recurring mistakes', () => {
  const ids = loaded().map((l) => l.id);
  if (ids.length < 2) return;
  const [first, second] = ids;
  assert.equal(pickReview(first, { rng }).length, 0); // first lesson, no mistakes
  const review = pickReview(second, { rng });
  assert.equal(review.length, 3);
  assert.ok(review.every((i) => i.type === 'gap_fill' && i.lessonId === first));
  const recurring = getLessonContent(first).items.find((i) => i.type === 'gap_fill').rule_id;
  if (ids.length < 3) return;
  // reviewing lesson 3 with a recurring mistake from lesson 1: recurring items first, then lesson 2
  const withMistakes = pickReview(ids[2], { rng, recurringRuleIds: [recurring] });
  assert.equal(withMistakes.length, 3);
  assert.equal(withMistakes[0].rule_id, recurring);
  assert.ok(withMistakes.every((i) => i.rule_id === recurring || i.lessonId === second));
});

test('pickExtra: 5 new sentences on the wrong rules', () => {
  for (const { id } of loaded()) {
    const used = pickExercises(id, { rng });
    const rules = [...new Set(used.slice(0, 2).map((i) => i.rule_id))];
    const extra = pickExtra(rules, { excludeIds: used.map((i) => i.id), rng });
    assert.equal(extra.length, 5, id);
    assert.equal(new Set(extra.map((i) => i.id)).size, 5, id);
    assert.ok(extra.every((i) => i.lessonId === id), id);
    // sentences on the wrong rules come first
    assert.ok(rules.includes(extra[0].rule_id), id);
    assert.equal(lessonOfRule(rules[0]), id);
  }
});

test('pickTest: 20 different sentences from the covered lessons', () => {
  for (const testItem of PLAN.filter((p) => p.kind === 'test')) {
    if (!testItem.covers.every((id) => getLessonContent(id))) continue;
    const items = pickTest(testItem.id, { rng });
    assert.equal(items.length, 20, testItem.id);
    assert.equal(new Set(items.map((i) => i.id)).size, 20, testItem.id);
    assert.ok(items.every((i) => testItem.covers.includes(i.lessonId)), testItem.id);
  }
});

test('import: template is a valid lesson; imported lessons join the plan', async () => {
  const template = await readFile(path.join(LESSON_DIR, 'TEMPLATE.json'), 'utf8');
  const [lesson] = lessonsFromFile(template);
  assert.equal(lesson.id, 'C01');
  setImportedLessons([lesson]);
  assert.equal(getPlanItem('C01').number, 31);
  assert.equal(PLAN.at(-1).id, 'C01');
  assert.equal(pickExercises('C01', { rng }).length, Math.min(10, lesson.items.length));
  setImportedLessons([]);
  assert.equal(getPlanItem('C01'), null);
  // a collection file
  const many = JSON.stringify({ format: 'grammarlab-lessons', lessons: [JSON.parse(template), { ...JSON.parse(template), id: 'C02' }] });
  assert.deepEqual(lessonsFromFile(many).map((l) => l.id), ['C01', 'C02']);
});

test('import: readable errors for broken files', () => {
  assert.throws(() => lessonsFromFile('{oops'), /not valid JSON/);
  assert.throws(() => lessonsFromFile('{"hello":1}'), /does not contain lessons/);
  assert.throws(() => normalizeLesson({ format: 'grammarlab-lesson', id: 'x y', exercises: [] }), /"id".*"title".*"rules".*"explanation".*"exercises"/);
  const base = { id: 'C9', title: 'T', rules: { a: 'rule a' }, explanation: { summary: 's' } };
  const ex = { type: 'gap_fill', rule: 'a', prompt: 'We ___ it.', verb: 'ship', answers: ['ship'], it: '', why: '', why_it: '' };
  assert.throws(() => normalizeLesson({ ...base, exercises: [ex, ex, ex, ex, { ...ex, prompt: 'No gap.' }] }), /Exercise 5/);
  assert.throws(() => normalizeLesson({ ...base, exercises: [ex, ex, ex, ex, { ...ex, rule: 'zzz' }] }), /Exercise 5: "rule"/);
});
