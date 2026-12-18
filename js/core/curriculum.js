// Study plan: 30 progressive lessons plus three 20-sentence review tests
// (after lessons 10, 20 and 30). Pure data + helpers, no DOM access, so it
// can be imported both by the browser and by the Node tests.

/** @typedef {{id:string, kind:'lesson', number:number, title:string, focus:string[], group:string}} Lesson */
/** @typedef {{id:string, kind:'test', number:number, title:string, covers:string[], group:string}} ReviewTest */

const L = (number, group, title, focus) => ({
  id: `L${String(number).padStart(2, '0')}`,
  kind: 'lesson',
  number,
  group,
  title,
  focus,
});

export const LESSONS = [
  L(1, 'Tenses', 'Present simple vs present continuous', [
    'facts, routines and specifications vs actions happening now or around now',
    'third person -s, do/does in negatives and questions',
    'time expressions: usually, at the moment, currently, this week',
  ]),
  L(2, 'Tenses', 'State verbs and present tenses in technical descriptions', [
    'state verbs not used in continuous: consist of, contain, need, belong, seem, depend',
    'verbs with two meanings: have, think, see, weigh',
    'present simple for describing materials and datasheet properties',
  ]),
  L(3, 'Tenses', 'Past simple', [
    'regular and irregular verbs (send/sent, cut/cut, ship/shipped spelling)',
    'did in questions and negatives, finished time expressions: yesterday, last week, ago, in 2023',
  ]),
  L(4, 'Tenses', 'Past simple vs present perfect', [
    'finished time vs time up to now, result visible now',
    'already, yet, just, ever, never, so far, recently',
    'Italian passato prossimo trap: "Ho spedito ieri" = "I shipped yesterday", not "I have shipped yesterday"',
  ]),
  L(5, 'Tenses', 'Present perfect simple vs continuous, for and since', [
    'duration up to now: for + period, since + point in time',
    'Italian present tense trap: "Lavoro qui da 5 anni" = "I have worked/been working here for 5 years"',
    'result/quantity (simple) vs activity/duration (continuous)',
  ]),
  L(6, 'Tenses', 'Past continuous and past perfect', [
    'background action vs interrupting event (was testing when...)',
    'past perfect for the earlier past (had already shipped before the complaint arrived)',
    'narrating a complaint or a non-conformity timeline',
  ]),
  L(7, 'Tenses', 'Future forms: will, going to, present continuous, present simple', [
    'decisions and promises (will), plans and evidence (going to)',
    'fixed arrangements (present continuous), schedules and timetables (present simple)',
  ]),
  L(8, 'Tenses', 'Future continuous, future perfect and time clauses', [
    'will be doing, will have done (by Friday)',
    'when / as soon as / until / before + present simple for future meaning (no will)',
  ]),
  L(9, 'Questions', 'Question forms', [
    'word order with auxiliaries (do/does/did, have, be, modals)',
    'subject questions vs object questions (Who sent...? vs Who did you send...?)',
    'question words: how long, how often, how much/many, which, whose',
  ]),
  L(10, 'Questions', 'Indirect questions and question tags', [
    'Could you tell me when the order will ship? (no inversion)',
    'if/whether in indirect yes/no questions',
    'question tags: isn\'t it?, didn\'t they?, won\'t you?',
  ]),
  L(11, 'Modals', 'Ability, permission and possibility', [
    'can, could, be able to, may, might',
    'could vs was able to for a specific past achievement',
  ]),
  L(12, 'Modals', 'Obligation, necessity and advice', [
    'must vs have to, mustn\'t vs don\'t have to / don\'t need to / needn\'t',
    'should, ought to, had better',
  ]),
  L(13, 'Modals', 'Deduction and past modals', [
    'must / might / can\'t for deduction in the present',
    'must have, might have, can\'t have, should have, could have + past participle',
  ]),
  L(14, 'Conditionals', 'Zero and first conditional', [
    'if + present, present (general truths, material behaviour)',
    'if + present, will (real future possibilities)',
    'unless, as long as, provided that, in case',
  ]),
  L(15, 'Conditionals', 'Second and third conditional', [
    'if + past, would (hypothetical present/future)',
    'if + past perfect, would have + past participle (unreal past)',
    'no would in the if-clause (Italian condizionale trap)',
  ]),
  L(16, 'Conditionals', 'Mixed conditionals, wish and if only', [
    'past condition with present result and vice versa',
    'wish + past simple, wish + past perfect, wish + would',
  ]),
  L(17, 'Passive', 'The passive: present and past', [
    'be + past participle, by + agent only when useful',
    'process descriptions: the liner is removed, the parts are die-cut',
  ]),
  L(18, 'Passive', 'The passive in all tenses and advanced structures', [
    'present perfect, future and modal passive (has been tested, will be shipped, must be stored)',
    'it is said that / is believed to, have/get something done',
  ]),
  L(19, 'Reported speech', 'Reported statements', [
    'tense backshift (is → was, will → would, has done → had done)',
    'say vs tell, time and place changes (tomorrow → the next day)',
    'when backshift is optional (still true)',
  ]),
  L(20, 'Reported speech', 'Reported questions, requests and reporting verbs', [
    'asked if/whether, asked when + statement word order',
    'tell/ask someone to do, reporting verbs: confirm, deny, recommend, suggest, promise',
  ]),
  L(21, 'Verb patterns', 'Gerund vs infinitive', [
    'verb + -ing (avoid, consider, suggest, finish) vs verb + to (agree, decide, expect, manage)',
    'preposition + -ing, look forward to + -ing',
    'adjective + to infinitive, purpose with to / in order to',
  ]),
  L(22, 'Verb patterns', 'Verbs that change meaning, used to and be used to', [
    'stop, remember, forget, try, regret + -ing vs + to',
    'used to do vs be/get used to doing',
  ]),
  L(23, 'Vocabulary grammar', 'Phrasal verbs at work', [
    'separable vs inseparable (send it back, look into it)',
    'common work phrasal verbs: follow up, set up, carry out, run out of, put off, come up with, sort out, peel off',
  ]),
  L(24, 'Nouns', 'Articles: a/an, the and zero article', [
    'first mention vs known reference, unique things, superlatives',
    'zero article for general plurals and uncountables (Adhesives are..., Silicone is...)',
    'Italian trap: "Il silicone resiste" = "Silicone resists", not "The silicone resists"',
  ]),
  L(25, 'Nouns', 'Countable and uncountable nouns', [
    'information, equipment, feedback, advice, research, software, packaging, machinery',
    'a piece of, much/many, a little/a few, subject-verb agreement',
    'nouns that change meaning: paper / a paper, experience / an experience',
  ]),
  L(26, 'Prepositions', 'Prepositions of time and place, dependent prepositions', [
    'in/on/at for time and place, by vs until, within, during',
    'adjective/verb/noun + preposition: responsible for, compliant with, resistant to, depend on, increase in',
  ]),
  L(27, 'Determiners', 'Determiners and quantifiers', [
    'some/any/no, much/many/a lot of, few/a few, little/a little',
    'each/every, both/either/neither, all/whole, another/other/others',
    'subject-verb agreement with "each of", "one of", "a number of", "the number of"',
  ]),
  L(28, 'Adjectives and adverbs', 'Adjectives and adverbs: order, comparison and position', [
    'adjective vs adverb (good/well, fast/fast, hard/hardly)',
    '-ed vs -ing adjectives, order of adjectives, compound adjectives (a 2-mm-thick foam)',
    'comparatives and superlatives, as...as, the more... the more',
    'position of frequency adverbs and of adverbs like also, only, still',
  ]),
  L(29, 'Clauses', 'Relative clauses', [
    'defining vs non-defining (commas), who/which/that/whose/where',
    'omitting the relative pronoun, preposition + which',
    'Italian trap: no "that" after a comma, "which" referring to a whole clause',
  ]),
  L(30, 'Clauses', 'Linking words and connectors', [
    'contrast: although, even though, despite/in spite of + -ing/noun, however, whereas',
    'cause and result: because of, due to, therefore, as a result, so that',
    'purpose: to, in order to, so as to, so that; addition: moreover, in addition, as well as',
  ]),
];

export const TESTS = [
  { id: 'T1', kind: 'test', number: 1, group: 'Review test', title: 'Review test 1 (lessons 1–10)', covers: LESSONS.slice(0, 10).map((l) => l.id) },
  { id: 'T2', kind: 'test', number: 2, group: 'Review test', title: 'Review test 2 (lessons 11–20)', covers: LESSONS.slice(10, 20).map((l) => l.id) },
  { id: 'T3', kind: 'test', number: 3, group: 'Review test', title: 'Review test 3 (lessons 1–30)', covers: LESSONS.map((l) => l.id) },
];

/** Ids of the lessons shipped with the app (custom lessons are added after them). */
export const BUILTIN_IDS = new Set(LESSONS.map((l) => l.id));

const BUILTIN_PLAN = [
  ...LESSONS.slice(0, 10), TESTS[0],
  ...LESSONS.slice(10, 20), TESTS[1],
  ...LESSONS.slice(20, 30), TESTS[2],
];

/**
 * Plan order: L01..L10, T1, L11..L20, T2, L21..L30, T3, then imported lessons.
 * PLAN is updated in place by setCustomLessons(), so every importer sees the current plan.
 */
export const PLAN = [...BUILTIN_PLAN];
const BY_ID = new Map(PLAN.map((item) => [item.id, item]));

/** Add imported lessons ({id, title, group, focus}) at the end of the plan. */
export function setCustomLessons(lessons) {
  const custom = lessons.map((l, i) => ({
    id: l.id,
    kind: 'lesson',
    number: LESSONS.length + i + 1,
    group: l.group || 'My lessons',
    title: l.title,
    focus: l.focus || [],
    custom: true,
  }));
  PLAN.splice(0, PLAN.length, ...BUILTIN_PLAN, ...custom);
  BY_ID.clear();
  for (const item of PLAN) BY_ID.set(item.id, item);
}

export function getPlanItem(id) {
  return BY_ID.get(id) || null;
}

/** The lesson before `id` in the plan, skipping tests (used for the review step). */
export function previousLesson(id) {
  const lessons = PLAN.filter((item) => item.kind === 'lesson');
  const index = lessons.findIndex((l) => l.id === id);
  return index > 0 ? lessons[index - 1] : null;
}

/** First plan item that is not completed yet, or null if the whole plan is done. */
export function nextPlanItem(completedIds) {
  const done = new Set(completedIds);
  return PLAN.find((item) => !done.has(item.id)) || null;
}

/** Plan item right after `id` (regardless of completion). */
export function planItemAfter(id) {
  const index = PLAN.findIndex((item) => item.id === id);
  return index >= 0 && index < PLAN.length - 1 ? PLAN[index + 1] : null;
}
