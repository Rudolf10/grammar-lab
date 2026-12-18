// Tests for the AI layer: prompts, schemas, output cleaning, demo content,
// and the direct Claude API call (with a fake fetch, so nothing is billed).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { runTask } from '../public/js/core/tasks.js';
import { mockTask } from '../public/js/core/mock.js';
import { buildPrompt, SYSTEM_PROMPT } from '../public/js/core/prompts.js';
import { sanitizeItem, sanitizeItems } from '../public/js/core/postprocess.js';
import { validate, ExerciseSetSchema, ExplanationSchema, AdjudicationSchema } from '../public/js/core/schemas.js';
import { callClaude, API_URL } from '../public/js/core/claude.js';

const fast = { demo: true, mockDelayMs: 0 };
const known = [{ id: 'consider-ing', label: 'consider + -ing', count: 2 }];

test('demo mode: every task returns valid, cleaned output', async () => {
  const exercises = await runTask('exercises', { planId: 'L04', knownRules: known }, fast);
  assert.equal(exercises.items.length, 10);
  assert.deepEqual(exercises.items.map((i) => i.id), Array.from({ length: 10 }, (_, i) => `E${i + 1}`));
  assert.equal((await runTask('review', { planId: 'L02', recurring: [], knownRules: [] }, fast)).items.length, 3);
  assert.equal((await runTask('test', { planId: 'T1', recurring: [], knownRules: [] }, fast)).items.length, 20);
  const extra = await runTask('extra', { planId: 'L04', rules: [{ id: 'consider-ing', label: 'consider + -ing' }] }, fast);
  assert.equal(extra.items.length, 5);
  assert.equal(extra.items[0].rule_id, 'consider-ing');
  assert.equal((await runTask('explanation', { planId: 'L04' }, fast)).title, 'Past simple vs present perfect');
  const adj = await runTask('adjudicate', { planId: 'L04', knownRules: [], handbookSections: [], items: [
    { id: 'E1', type: 'gap_fill', prompt: 'We ___ it.', verb_hint: 'ship', user_answer: 'shiped', accepted_answers: ['shipped'], rule_id: 'r', rule_label: 'r' },
  ] }, fast);
  assert.equal(adj.results[0].verdict, 'typo');
});

test('unknown tasks and plan ids are rejected', async () => {
  await assert.rejects(runTask('explanation', { planId: 'T1' }, fast), /Unknown lesson/);
  await assert.rejects(runTask('nope', {}, fast), /Unknown task/);
  await assert.rejects(runTask('toString', {}, fast), /Unknown task/);
});

test('prompts include lesson focus, known rules and recurring mistakes', () => {
  const p = buildPrompt('review', { planId: 'L05', recurring: [{ id: 'look-forward-to-ing', label: 'look forward to + -ing' }], knownRules: known });
  assert.equal(p.system, SYSTEM_PROMPT);
  assert.match(p.user, /Past simple vs present perfect/); // previous lesson
  assert.match(p.user, /look-forward-to-ing/);
  assert.match(p.user, /consider-ing/);
  assert.match(buildPrompt('test', { planId: 'T3', recurring: [], knownRules: [] }).user, /lessons 21-30/);
  assert.equal(buildPrompt('adjudicate', { planId: 'L01', items: [], knownRules: [], handbookSections: [] }).effort, 'low');
});

test('schemas: structured-output rules and validator', async () => {
  // every object must list all its properties as required and forbid extras
  const check = (s) => {
    if (s.type === 'object') {
      assert.deepEqual(s.required, Object.keys(s.properties));
      assert.equal(s.additionalProperties, false);
      Object.values(s.properties).forEach(check);
    }
    if (s.type === 'array') check(s.items);
  };
  [ExerciseSetSchema, ExplanationSchema, AdjudicationSchema].forEach(check);
  validate(ExplanationSchema, await mockTask('explanation', { planId: 'L01' }, { delayMs: 0 }));
  assert.throws(() => validate(ExerciseSetSchema, { items: [{ id: 'x' }] }), /missing "type"/);
  assert.throws(() => validate(AdjudicationSchema, { results: [{ id: 'a', verdict: 'maybe' }] }), /not one of/);
});

test('sanitizeItem fixes or drops broken items', () => {
  const base = { id: 'x', type: 'multiple_choice', prompt: 'We look forward to ____ from you.', verb_hint: 'z',
    options: ['hear', 'Hearing', 'hearing '], answers: ['hearing'], translation_it: '', rule_id: 'Look Forward', rule_label: 'lf',
    explanation: '', explanation_it: '' };
  const fixed = sanitizeItem(base);
  assert.equal(fixed.prompt, 'We look forward to ___ from you.');
  assert.equal(fixed.verb_hint, '');
  assert.equal(fixed.rule_id, 'look-forward');
  assert.deepEqual(fixed.options, ['hear', 'hearing']);
  assert.equal(sanitizeItem({ ...base, answers: ['heard'] }), null);
  assert.equal(sanitizeItem({ ...base, prompt: 'No gap here.' }), null);
  assert.equal(sanitizeItem({ ...base, type: 'correct_mistake', prompt: 'Same.', answers: ['same'] }), null);
  assert.throws(() => sanitizeItems([{ ...base, answers: [] }], { prefix: 'E', count: 10 }), /no usable/);
});

// ---------- direct API call with a fake fetch ----------

const message = (obj, stop_reason = 'end_turn') => ({
  id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(obj) }],
  stop_reason, usage: { input_tokens: 1, output_tokens: 1 },
});

function fakeFetch(replies) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const r = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: r.headers ?? {} });
  };
  fn.calls = calls;
  return fn;
}

test('live call: request shape, headers and parsed output', async () => {
  const sample = await mockTask('exercises', { planId: 'L04' }, { delayMs: 0 });
  const fetchImpl = fakeFetch([{ body: message(sample) }]);
  const out = await runTask('exercises', { planId: 'L04', knownRules: known }, { apiKey: 'k-123', fetchImpl });
  assert.equal(out.items.length, 10);
  const { url, init, body } = fetchImpl.calls[0];
  assert.equal(url, API_URL);
  assert.equal(init.headers['x-api-key'], 'k-123');
  assert.equal(init.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.match(init.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.output_config.effort, 'medium');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.equal(body.fallbacks, 'default');
  assert.equal(body.system, SYSTEM_PROMPT);
  assert.ok(!('thinking' in body)); // Opus 5.5: adaptive thinking by default
});

test('live call: no key, retry on 529, readable errors', async () => {
  const prompt = buildPrompt('review', { planId: 'L02', recurring: [], knownRules: [] });
  await assert.rejects(callClaude(prompt, { apiKey: '' }), /No Claude API key/);

  const sample = await mockTask('review', {}, { delayMs: 0 });
  const retrying = fakeFetch([{ status: 529, body: { error: { type: 'overloaded_error' } }, headers: { 'retry-after': '0.01' } }, { body: message(sample) }]);
  await callClaude(prompt, { apiKey: 'k', fetchImpl: retrying });
  assert.equal(retrying.calls.length, 2);

  const cases = [
    [{ status: 401, body: { error: { type: 'authentication_error', message: 'invalid x-api-key' } } }, /key is not valid/],
    [{ status: 400, body: { error: { type: 'invalid_request_error', message: 'bad thing' } } }, /bad thing/],
    [{ body: message(sample, 'refusal') }, /declined/],
    [{ body: message(sample, 'max_tokens') }, /cut off/],
    [{ body: { content: [{ type: 'text', text: 'not json' }], stop_reason: 'end_turn' } }, /unexpected format/],
  ];
  for (const [reply, pattern] of cases) {
    await assert.rejects(callClaude(prompt, { apiKey: 'k', fetchImpl: fakeFetch([reply]) }), pattern);
  }
  const offline = fakeFetch([new TypeError('Failed to fetch')]);
  await assert.rejects(callClaude(prompt, { apiKey: 'k', fetchImpl: offline }), /Cannot reach/);
  assert.equal(offline.calls.length, 3); // 1 try + 2 retries
});

test('live call: malformed JSON from Claude is rejected by the validator', async () => {
  const fetchImpl = fakeFetch([{ body: message({ items: [{ id: 1 }] }) }]);
  await assert.rejects(runTask('review', { planId: 'L02', recurring: [], knownRules: [] }, { apiKey: 'k', fetchImpl }), /expected format/);
});
