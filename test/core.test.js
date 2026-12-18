// Unit tests for the pure modules shared by browser and server.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalize, levenshtein, isInflectionPair, findTypoMatch, gradeItemLocally,
  fallbackVerdict, score, wrongRules, matchesAccepted,
} from '../public/js/core/grading.js';
import { recordMistake, topRecurring, slugify, isRecurring, ruleCatalog, deleteRule } from '../public/js/core/tracker.js';
import { sectionFromExplanation, upsertSection, applyGapUpdate, searchHandbook, orderedSections } from '../public/js/core/handbook.js';
import { defaultState, migrate, loadState, saveState, exportState, importState, STATE_KEY } from '../public/js/core/storage.js';
import { LESSONS, TESTS, PLAN, getPlanItem, previousLesson, nextPlanItem, planItemAfter } from '../public/js/core/curriculum.js';
import { BANK } from '../public/js/core/mock.js';

// ---------- grading ----------

test('normalize: case, spaces, quotes, contractions, final punctuation', () => {
  assert.equal(normalize('  Hasn’t   Received. '), 'has not received');
  assert.equal(normalize("We'll ship it!"), 'we will ship it');
  assert.equal(normalize("can't"), 'cannot');
  assert.equal(normalize("won't"), 'will not');
  assert.equal(normalize("It's"), "it's"); // ambiguous, kept
  assert.equal(normalize('Hello , world .'), 'hello, world');
});

test('levenshtein', () => {
  assert.equal(levenshtein('kitten', 'sitting'), 3);
  assert.equal(levenshtein('', 'abc'), 3);
  assert.equal(levenshtein('same', 'same'), 0);
  assert.equal(levenshtein('recieved', 'received'), 1); // adjacent swap
});

test('inflection pairs are grammar, not typos', () => {
  assert.ok(isInflectionPair('ship', 'shipped'));
  assert.ok(isInflectionPair('test', 'tested'));
  assert.ok(isInflectionPair('cut', 'cutting'));
  assert.ok(isInflectionPair('apply', 'applied'));
  assert.ok(isInflectionPair('use', 'using'));
  assert.ok(isInflectionPair('resist', 'resists'));
  assert.ok(!isInflectionPair('recieved', 'received'));
});

test('findTypoMatch accepts misspellings but not wrong forms', () => {
  assert.equal(findTypoMatch('recieved', ['received']), 'received');
  assert.equal(findTypoMatch('has not recieved', ["hasn't received"]), "hasn't received");
  assert.equal(findTypoMatch('ship', ['shipped']), null); // wrong form
  assert.equal(findTypoMatch('resist', ['resists']), null); // missing -s is grammar
  assert.equal(findTypoMatch('has', ['have']), null); // short words: no typo tolerance
  assert.equal(findTypoMatch('was shipped', ['shipped']), null); // different structure
  assert.equal(findTypoMatch('', ['x']), null);
});

const gap = { id: 'E1', type: 'gap_fill', prompt: 'The customer ___ the datasheet yet.', verb_hint: 'not receive', options: [],
  answers: ["hasn't received", 'has not received'], translation_it: '', rule_id: 'present-perfect-yet', rule_label: 'pp yet',
  explanation: 'why', explanation_it: 'perché' };
const mc = { ...gap, id: 'E2', type: 'multiple_choice', options: ['hear', 'hearing'], answers: ['hearing'], rule_id: 'lft', rule_label: 'look forward to + -ing' };
const cm = { ...gap, id: 'E3', type: 'correct_mistake', prompt: 'I am working here for five years.', answers: ['I have worked here for five years.'] };

test('gradeItemLocally', () => {
  assert.equal(gradeItemLocally(gap, 'has not received').verdict, 'correct');
  assert.equal(gradeItemLocally(gap, "HASN'T received ").verdict, 'correct');
  assert.equal(gradeItemLocally(gap, 'didn\'t receive').verdict, 'pending');
  assert.equal(gradeItemLocally(gap, '').verdict, 'wrong');
  assert.equal(gradeItemLocally(mc, 'hearing').verdict, 'correct');
  assert.equal(gradeItemLocally(mc, 'hear').verdict, 'wrong');
  assert.equal(gradeItemLocally(cm, 'I have worked here for five years').verdict, 'correct');
  assert.equal(gradeItemLocally(cm, 'I am working here for five years.').verdict, 'wrong'); // unchanged
  assert.equal(gradeItemLocally(cm, 'I worked here for five years.').verdict, 'pending');
});

test('fallbackVerdict, score, wrongRules', () => {
  const typo = fallbackVerdict(gradeItemLocally(gap, 'has not recieved'), gap);
  assert.equal(typo.verdict, 'typo');
  assert.match(typo.typoNote, /recieved/);
  const wrong = fallbackVerdict(gradeItemLocally(gap, 'did not receive'), gap);
  assert.equal(wrong.verdict, 'wrong');
  const results = [typo, wrong, gradeItemLocally(mc, 'hear'), gradeItemLocally(mc, 'hearing')];
  assert.deepEqual(score(results), { right: 2, total: 4 });
  assert.deepEqual(wrongRules(results).map((r) => r.id), ['present-perfect-yet', 'lft']);
});

test('every mock bank item is gradable with its own answers', () => {
  for (const item of BANK) {
    assert.ok(matchesAccepted(item.answers[0], item.answers), item.prompt);
    if (item.type !== 'correct_mistake') assert.equal(item.prompt.split('___').length, 2, item.prompt);
    if (item.options.length) assert.ok(item.options.includes(item.answers[0]), item.prompt);
  }
});

// ---------- tracker ----------

test('tracker counts by rule and marks recurring at 2+', () => {
  let m = {};
  m = recordMistake(m, { ruleId: 'Look forward to + -ing', ruleLabel: 'look forward to + -ing', prompt: 'p', given: 'hear', correct: 'hearing', date: '2026-01-01' });
  assert.equal(Object.keys(m)[0], 'look-forward-to-ing');
  assert.equal(topRecurring(m).length, 0);
  m = recordMistake(m, { ruleId: 'look-forward-to-ing', ruleLabel: 'x', prompt: 'p2', given: 'to hear', correct: 'hearing', date: '2026-01-02' });
  m = recordMistake(m, { ruleLabel: 'uncountable: information', prompt: 'p3', given: 'informations', correct: 'information', date: '2026-01-03' });
  const entry = m['look-forward-to-ing'];
  assert.equal(entry.count, 2);
  assert.ok(isRecurring(entry));
  assert.equal(entry.label, 'look forward to + -ing'); // first label kept
  assert.equal(entry.examples[0].prompt, 'p2'); // newest first
  assert.deepEqual(topRecurring(m).map((x) => x.id), ['look-forward-to-ing']);
  assert.equal(ruleCatalog(m).length, 2);
  assert.equal(Object.keys(deleteRule(m, 'look-forward-to-ing')).length, 1);
  assert.equal(slugify('will → would in reported speech'), 'will-would-in-reported-speech');
  assert.equal(slugify(''), 'general');
});

test('tracker keeps at most 5 examples and does not mutate input', () => {
  let m = {};
  for (let i = 0; i < 8; i++) m = recordMistake(m, { ruleId: 'r', ruleLabel: 'r', prompt: `p${i}`, given: 'g', correct: 'c' });
  const before = JSON.stringify(m);
  recordMistake(m, { ruleId: 'r', ruleLabel: 'r', prompt: 'x', given: 'g', correct: 'c' });
  assert.equal(JSON.stringify(m), before);
  assert.equal(m.r.examples.length, 5);
  assert.equal(m.r.count, 8);
});

// ---------- handbook ----------

const explanation = {
  title: 'Past simple vs present perfect', summary: 'S', rule: ['R1'], why: ['W1'],
  table: { caption: 'c', headers: ['a', 'b'], rows: [['1', '2']] },
  examples: [{ en: 'We shipped it yesterday.', it: 'Lo abbiamo spedito ieri.', note: '' }],
  vocabulary: [{ en: 'liner', it: 'liner' }],
  italian_mistakes: [{ wrong: 'I have shipped yesterday', right: 'I shipped yesterday', why: 'w' }],
  false_friends: [], exceptions: [],
};

test('handbook: lesson section created, then merged without duplicates', () => {
  const lesson = getPlanItem('L04');
  let hb = {};
  let r = upsertSection(hb, sectionFromExplanation(lesson, explanation, 'd1'), 'd1');
  hb = r.handbook;
  assert.equal(r.change.action, 'created');
  r = upsertSection(hb, sectionFromExplanation(lesson, explanation, 'd2'), 'd2');
  assert.equal(r.change.action, 'unchanged');
  const more = { ...explanation, examples: [...explanation.examples, { en: 'Has it arrived yet?', it: 'È già arrivato?', note: '' }] };
  r = upsertSection(hb, sectionFromExplanation(lesson, more, 'd3'), 'd3');
  assert.equal(r.change.action, 'expanded');
  assert.equal(r.handbook.L04.examples.length, 2);
  assert.equal(r.handbook.L04.createdAt, 'd1');
});

test('handbook: gap updates create or expand sections by id or title', () => {
  let hb = {};
  const update = { section_id: 'uncountable-nouns', title: 'Uncountable nouns', summary: 's', rule: ['r'],
    examples: [{ en: 'The information is correct.', it: "L'informazione è corretta.", note: '' }], italian_mistakes: [] };
  let r = applyGapUpdate(hb, update, 'd1');
  assert.equal(r.change.action, 'created');
  hb = r.handbook;
  assert.equal(hb['uncountable-nouns'].group, 'Extra topics');
  r = applyGapUpdate(hb, { ...update, section_id: 'other-id', examples: [{ en: 'Equipment is expensive.', it: 'x', note: '' }] }, 'd2');
  assert.equal(r.change.action, 'expanded'); // matched by title
  assert.equal(r.change.id, 'uncountable-nouns');
  assert.equal(r.handbook['uncountable-nouns'].examples.length, 2);
});

test('handbook: search matches content, not field names; ordering', () => {
  const lesson = getPlanItem('L04');
  let hb = upsertSection({}, sectionFromExplanation(lesson, explanation)).handbook;
  hb = applyGapUpdate(hb, { section_id: 'articles', title: 'Articles', summary: 'zero article', rule: [], examples: [], italian_mistakes: [] }).handbook;
  assert.equal(searchHandbook(hb, 'yesterday').length, 1);
  assert.equal(searchHandbook(hb, 'ieri spedito').length, 1); // Italian text too, all words
  assert.equal(searchHandbook(hb, 'examples').length, 0); // field name is not content
  assert.equal(searchHandbook(hb, '').length, 2);
  assert.deepEqual(orderedSections(hb).map((s) => s.id), ['L04', 'articles']);
});

// ---------- storage ----------

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
}

test('storage: load default, save/load round trip, corrupt data kept aside', () => {
  const storage = new MemoryStorage();
  assert.deepEqual(loadState(storage), defaultState());
  const state = defaultState();
  state.mistakes = { a: { id: 'a', label: 'a', count: 1, examples: [] } };
  saveState(storage, state);
  assert.deepEqual(loadState(storage), state);
  storage.setItem(STATE_KEY, '{broken');
  const original = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(loadState(storage), defaultState());
  } finally {
    console.error = original;
  }
  assert.ok([...storage.map.keys()].some((k) => k.startsWith(`${STATE_KEY}.corrupt.`)));
});

test('storage: export/import round trip, no session, validation errors', () => {
  const state = defaultState();
  state.progress.completed.L01 = { lastRight: 8, lastTotal: 10, bestPct: 80, attempts: 1, completedAt: 'x' };
  state.session = { planId: 'L02' };
  const text = exportState(state);
  assert.ok(!/apiKey|sk-ant/.test(text));
  const back = importState(text);
  assert.equal(back.progress.completed.L01.bestPct, 80);
  assert.equal(back.session, null);
  assert.throws(() => importState('nope'), /not valid JSON/);
  assert.throws(() => importState('{"a":1}'), /not an export/);
  assert.throws(() => importState(JSON.stringify({ format: 'english-grammar-study', data: { version: 99 } })), /Unsupported/);
  assert.deepEqual(migrate({ version: 1, mistakes: [] }).mistakes, {}); // wrong type → default
});

// ---------- curriculum ----------

test('curriculum: 30 lessons, 3 tests after 10/20/30, unique ids, helpers', () => {
  assert.equal(LESSONS.length, 30);
  assert.equal(TESTS.length, 3);
  assert.equal(PLAN.length, 33);
  assert.equal(new Set(PLAN.map((p) => p.id)).size, 33);
  assert.equal(PLAN[10].id, 'T1');
  assert.equal(PLAN[21].id, 'T2');
  assert.equal(PLAN[32].id, 'T3');
  assert.equal(previousLesson('L01'), null);
  assert.equal(previousLesson('L11').id, 'L10');
  assert.equal(nextPlanItem([]).id, 'L01');
  assert.equal(nextPlanItem(LESSONS.slice(0, 10).map((l) => l.id)).id, 'T1');
  assert.equal(nextPlanItem(PLAN.map((p) => p.id)), null);
  assert.equal(planItemAfter('L10').id, 'T1');
  assert.equal(planItemAfter('T3'), null);
  for (const l of LESSONS) assert.ok(l.focus.length > 0, l.id);
});
