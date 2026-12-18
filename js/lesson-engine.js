// Lesson/test flow: steps, exercise selection, grading, tracker and handbook updates.
// The view (views/lesson.js) only renders the session and calls these functions.
//
// Lesson steps: review → explanation → exercises → correction → [extra → extraCorrection] → end
// Test steps:                          exercises → correction → [extra → extraCorrection] → end
//
// session = {
//   token, planId, kind, step, startedAt, reviewSkipped,
//   review: {items, answers, results} | null,
//   main:   {items, answers, results},
//   extra:  {items, answers, results} | null,
//   handbookChanges: [{id, title, action}], summary: {...} | null
// }
// The chosen exercises are copied into the session, so a lesson can be resumed after a reload.

import { store } from './store.js';
import { getPlanItem } from './core/curriculum.js';
import { gradeSetLocally, fallbackVerdict, score, wrongRules } from './core/grading.js';
import { recordMistake, recurringMistakes } from './core/tracker.js';
import { sectionFromExplanation, upsertSection } from './core/handbook.js';
import { pickExercises, pickReview, pickExtra, pickTest, getExplanation, lessonOfRule, hasContent } from './core/content.js';

let onChange = () => {};
export function setChangeListener(fn) {
  onChange = fn;
}

const S = () => store.state.session;
const emptySet = (items) => ({ items, answers: {}, results: null });
const recurringRuleIds = () => recurringMistakes(store.state.mistakes).map((m) => m.id);

export function startItem(planId) {
  const item = getPlanItem(planId);
  if (!item) throw new Error(`Unknown lesson: ${planId}`);
  if (item.kind === 'lesson' && !hasContent(planId)) throw new Error(`The content of "${item.title}" is not available.`);
  const isLesson = item.kind === 'lesson';
  const review = isLesson ? pickReview(planId, { recurringRuleIds: recurringRuleIds() }) : [];
  const main = isLesson ? pickExercises(planId) : pickTest(planId, { recurringRuleIds: recurringRuleIds() });
  // Nothing to review (first lesson, no mistakes yet): go straight to the explanation.
  const skipReview = isLesson && review.length === 0;
  store.update((state) => {
    state.session = {
      token: `${planId}-${Date.now()}`,
      planId,
      kind: item.kind,
      step: !isLesson ? 'exercises' : skipReview ? 'explanation' : 'review',
      startedAt: new Date().toISOString(),
      reviewSkipped: skipReview,
      review: skipReview ? null : emptySet(review),
      main: emptySet(main),
      extra: null,
      handbookChanges: [],
      summary: null,
    };
  });
}

export function abandon() {
  store.update((state) => {
    state.session = null;
  });
}

export function setAnswer(setKey, itemId, value) {
  const set = S()?.[setKey];
  if (!set || set.results) return;
  set.answers[itemId] = value;
  store.save();
}

export function goTo(step) {
  store.update((state) => {
    const session = state.session;
    if (step === 'extra' && !session.extra) {
      const used = [...(session.review?.items || []), ...session.main.items].map((i) => i.id);
      const rules = wrongRules(session.main.results).map((r) => r.id);
      session.extra = emptySet(pickExtra(rules, { excludeIds: used }));
    }
    session.step = step;
  });
  onChange();
}

function mergeHandbookChange(changes, change) {
  if (change.action === 'unchanged') return changes;
  const existing = changes.find((c) => c.id === change.id);
  if (!existing) return [...changes, change];
  if (change.action === 'created') existing.action = 'created';
  return changes;
}

/** Add the handbook section of `lessonId` if it is not there yet. */
function addLessonSection(state, lessonId, date) {
  const explanation = getExplanation(lessonId);
  const lesson = getPlanItem(lessonId);
  if (!explanation || !lesson) return;
  const { handbook, change } = upsertSection(state.handbook, sectionFromExplanation(lesson, explanation, date), date);
  state.handbook = handbook;
  state.session.handbookChanges = mergeHandbookChange(state.session.handbookChanges, change);
}

/**
 * Grade a set, record mistakes in the tracker, and add to the handbook the sections
 * of rules got wrong that belong to other lessons (gaps outside today's topic).
 */
export function submitSet(setKey) {
  const set = S()?.[setKey];
  if (!set || set.results) return;
  // An untouched correct_mistake box still contains the original sentence: that is the answer.
  const answers = { ...set.answers };
  for (const item of set.items) {
    if (item.type === 'correct_mistake' && answers[item.id] === undefined) answers[item.id] = item.prompt;
  }
  const itemsById = new Map(set.items.map((i) => [i.id, i]));
  // Typed answers that do not match exactly: accepted as typos if close enough, otherwise wrong.
  const results = gradeSetLocally(set.items, answers)
    .map((r) => (r.verdict === 'pending' ? fallbackVerdict(r, itemsById.get(r.id)) : r));

  store.update((state) => {
    const session = state.session;
    const date = new Date().toISOString();
    session[setKey].results = results;
    for (const r of results) {
      if (r.verdict !== 'wrong') continue;
      const item = itemsById.get(r.id);
      state.mistakes = recordMistake(state.mistakes, {
        ruleId: r.ruleId, ruleLabel: r.ruleLabel, prompt: item.prompt,
        given: r.userAnswer || '(no answer)', correct: r.correctAnswer, lessonId: session.planId, date,
      });
      const owner = lessonOfRule(r.ruleId);
      if (owner && owner !== session.planId && !state.handbook[owner]) addLessonSection(state, owner, date);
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

    if (session.kind === 'lesson') addLessonSection(state, session.planId, date);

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
