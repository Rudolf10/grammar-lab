// Demo mode (Settings → Demo mode): returns fixed sample content instead of calling
// Claude, so the app can be tried without an API key and tested automatically.
// Every response is validated with the same schemas as real Claude output.

import { getPlanItem } from './curriculum.js';
import { findTypoMatch } from './grading.js';

const item = (type, prompt, verb_hint, options, answers, translation_it, rule_id, rule_label, explanation, explanation_it) =>
  ({ id: '', type, prompt, verb_hint, options, answers, translation_it, rule_id, rule_label, explanation, explanation_it });

/** Sample bank: correct, job-related sentences covering several rules. */
export const BANK = [
  item('gap_fill', 'We ___ the samples to the customer yesterday.', 'ship', [], ['shipped'],
    'Abbiamo spedito i campioni al cliente ieri.', 'past-simple-finished-time', 'past simple with finished time (yesterday, last week)',
    '"Yesterday" is a finished time, so English uses the past simple, not the present perfect.',
    '"Yesterday" indica un tempo concluso, quindi in inglese si usa il past simple, non il present perfect.'),
  item('gap_fill', 'The customer ___ the new datasheet yet.', 'not receive', [], ["hasn't received", 'has not received'],
    'Il cliente non ha ancora ricevuto la nuova scheda tecnica.', 'present-perfect-yet', 'present perfect with yet / already / just',
    '"Yet" connects the past to now (the datasheet could still arrive), so we use the present perfect.',
    '"Yet" collega il passato al presente (la scheda può ancora arrivare), quindi si usa il present perfect.'),
  item('gap_fill', 'I ___ in the technical office since 2021.', 'work', [],
    ['have worked', "'ve worked", 'have been working', "'ve been working"],
    "Lavoro nell'ufficio tecnico dal 2021.", 'present-perfect-for-since', 'present perfect with for / since (not present simple)',
    'The action started in the past and continues now: English uses the present perfect where Italian uses the present.',
    "L'azione è iniziata nel passato e continua ora: l'inglese usa il present perfect dove l'italiano usa il presente."),
  item('multiple_choice', 'Could you send me ___ information about the release liner?', '', ['an', 'some', 'many'], ['some'],
    'Potrebbe inviarmi qualche informazione sul liner?', 'uncountable-information', 'uncountable: information',
    '"Information" is uncountable: no "an", no plural, use "some" or "a piece of".',
    '"Information" è non numerabile: niente "an", niente plurale; si usa "some" o "a piece of".'),
  item('multiple_choice', 'We look forward to ___ from you.', '', ['hear', 'hearing', 'heard'], ['hearing'],
    'Restiamo in attesa di un vostro riscontro.', 'look-forward-to-ing', 'look forward to + -ing',
    'In "look forward to", "to" is a preposition, and a preposition is followed by the -ing form.',
    'In "look forward to", "to" è una preposizione, e dopo una preposizione si usa la forma in -ing.'),
  item('choose_form', 'The peel test ___ last week by the quality team.', '', ['was carried out', 'has been carried out'], ['was carried out'],
    'Il peel test è stato eseguito la settimana scorsa dal team qualità.', 'passive-past-simple', 'past simple passive with finished time',
    '"Last week" is finished time, so the passive uses the past simple: was + past participle.',
    '"Last week" è un tempo concluso, quindi il passivo usa il past simple: was + participio passato.'),
  item('choose_form', 'Each of the thermal pads ___ a protective liner.', '', ['has', 'have'], ['has'],
    'Ciascuno dei thermal pad ha un liner protettivo.', 'subject-verb-agreement-x-of-y', "subject-verb agreement in 'X of Y'",
    'The subject is "each" (singular), not "thermal pads", so the verb is singular: has.',
    'Il soggetto è "each" (singolare), non "thermal pads", quindi il verbo è singolare: has.'),
  item('correct_mistake', 'Yesterday the customer told us that they will send the drawing the following day.', '', [],
    ['Yesterday the customer told us that they would send the drawing the following day.'],
    'Ieri il cliente ci ha detto che avrebbe inviato il disegno il giorno seguente.', 'will-would-reported-speech', 'will → would in reported speech',
    'After a past reporting verb (told), "will" moves back to "would".',
    'Dopo un verbo introduttivo al passato (told), "will" diventa "would".'),
  item('correct_mistake', 'I am working here for five years.', '', [],
    ['I have worked here for five years.', "I've worked here for five years.", 'I have been working here for five years.', "I've been working here for five years."],
    'Lavoro qui da cinque anni.', 'present-perfect-for-since', 'present perfect with for / since (not present simple)',
    'For a period that started in the past and continues now, English uses the present perfect, not the present.',
    "Per un periodo iniziato nel passato che continua ora, l'inglese usa il present perfect, non il presente."),
  item('correct_mistake', 'If the adhesive will be stored above 30 °C, its shelf life decreases.', '', [],
    ['If the adhesive is stored above 30 °C, its shelf life decreases.'],
    "Se l'adesivo viene conservato sopra i 30 °C, la sua shelf life diminuisce.", 'no-will-in-if-clause', 'no will in the if-clause',
    'In conditional sentences the if-clause uses a present tense, even with future meaning.',
    'Nelle frasi condizionali la frase con "if" usa il presente, anche con significato futuro.'),
  item('gap_fill', 'Silicone adhesives ___ high temperatures better than acrylic ones.', 'resist', [], ['resist'],
    'Gli adesivi siliconici resistono alle alte temperature meglio di quelli acrilici.', 'present-simple-general-truths', 'present simple for general truths and properties',
    'Material properties are general truths: present simple, and no -s because the subject is plural.',
    'Le proprietà dei materiali sono verità generali: present simple, senza -s perché il soggetto è plurale.'),
  item('multiple_choice', '___ datasheet you sent us last week is out of date.', '', ['A', 'The', 'No article'], ['The'],
    'La scheda tecnica che ci avete inviato la settimana scorsa non è aggiornata.', 'article-the-specific', 'the for a specific, identified thing',
    'The relative clause identifies exactly which datasheet, so we use "the".',
    'La frase relativa identifica esattamente quale scheda tecnica, quindi si usa "the".'),
  item('gap_fill', 'When the die-cutting line ___ free, we will run your parts.', 'be', [], ['is'],
    'Quando la linea di fustellatura sarà libera, produrremo i vostri pezzi.', 'time-clause-present-future', 'when / as soon as + present for the future',
    'After time words like "when" and "as soon as", English uses the present for future meaning, not "will".',
    'Dopo parole di tempo come "when" e "as soon as", l\'inglese usa il presente con valore futuro, non "will".'),
  item('choose_form', 'We are considering ___ a thinner PET film.', '', ['to use', 'using'], ['using'],
    'Stiamo valutando di usare un film PET più sottile.', 'consider-ing', 'consider + -ing',
    '"Consider" is followed by the -ing form, never by "to" + infinitive.',
    '"Consider" è seguito dalla forma in -ing, mai da "to" + infinito.'),
  item('multiple_choice', 'The foam is resistant ___ oils and fuels.', '', ['at', 'to', 'from'], ['to'],
    'La schiuma è resistente a oli e carburanti.', 'resistant-to', 'resistant to (dependent preposition)',
    'The adjective "resistant" always takes the preposition "to".',
    'L\'aggettivo "resistant" vuole sempre la preposizione "to".'),
  item('gap_fill', 'By the end of next week we ___ all the samples.', 'test', [], ['will have tested', "'ll have tested"],
    'Entro la fine della prossima settimana avremo testato tutti i campioni.', 'future-perfect-by', 'future perfect with by + time',
    '"By + a future time" means "before that moment": the action will be complete, so we use the future perfect.',
    '"By + un momento futuro" significa "prima di quel momento": l\'azione sarà completata, quindi si usa il future perfect.'),
  item('multiple_choice', 'Could you tell me when ___?', '', ['will the order ship', 'the order will ship', 'does the order ship'], ['the order will ship'],
    'Potrebbe dirmi quando verrà spedito l\'ordine?', 'indirect-question-word-order', 'indirect questions: statement word order',
    'In an indirect question the word order is the same as in a statement: subject + verb.',
    'Nelle domande indirette l\'ordine delle parole è quello della frase affermativa: soggetto + verbo.'),
  item('choose_form', "You ___ remove the liner by hand: the machine does it automatically.", '', ["don't have to", "mustn't"], ["don't have to"],
    'Non è necessario rimuovere il liner a mano: lo fa la macchina in automatico.', 'mustnt-vs-dont-have-to', "mustn't vs don't have to",
    '"Don\'t have to" means it is not necessary; "mustn\'t" means it is forbidden.',
    '"Don\'t have to" significa che non è necessario; "mustn\'t" significa che è vietato.'),
  item('correct_mistake', 'We need more informations about the operating temperature.', '', [],
    ['We need more information about the operating temperature.'],
    'Ci servono più informazioni sulla temperatura di esercizio.', 'uncountable-information', 'uncountable: information',
    '"Information" is uncountable, so it has no plural form.',
    '"Information" è non numerabile, quindi non ha plurale.'),
  item('gap_fill', 'The parts ___ by our supplier before they reach us.', 'inspect', [], ['are inspected'],
    'I pezzi vengono ispezionati dal nostro fornitore prima di arrivare da noi.', 'passive-present-simple', 'present simple passive for processes',
    'This is a routine process and the parts receive the action: present simple passive (are + past participle).',
    'È un processo di routine e i pezzi subiscono l\'azione: passivo al present simple (are + participio passato).'),
  item('correct_mistake', 'The tape, that we use for the battery modules, is UL 94 V-0 rated.', '', [],
    ['The tape, which we use for the battery modules, is UL 94 V-0 rated.'],
    'Il nastro, che usiamo per i moduli batteria, è certificato UL 94 V-0.', 'no-that-non-defining', 'no "that" in non-defining relative clauses',
    'A clause between commas adds extra information (non-defining): use "which", never "that".',
    'Una frase tra virgole aggiunge un\'informazione accessoria (non-defining): si usa "which", mai "that".'),
];

const copy = (list) => list.map((x) => ({ ...x, options: [...x.options], answers: [...x.answers] }));

function rotate(list, start) {
  const n = list.length;
  return list.map((_, i) => list[(start + i) % n]);
}

function planNumber(planId) {
  return getPlanItem(planId)?.number ?? 1;
}

function mockExplanation({ planId }) {
  const lesson = getPlanItem(planId);
  const examples = BANK.slice(0, 7).map((b) => ({
    en: b.prompt.includes('___') ? b.prompt.replace('___', b.answers[0]) : b.answers[0],
    it: b.translation_it,
    note: b.rule_label,
  }));
  return {
    title: lesson.title,
    summary: `[Demo content] This is sample text for "${lesson.title}". Add your API key in Settings and turn off Demo mode to get the real explanation written by Claude.`,
    rule: [
      `In the real app this section explains the rule of "${lesson.title}" step by step: ${lesson.focus.join('; ')}.`,
      'Each point comes with examples taken from your work: quotations, datasheets, complaints, peel tests and thermal pads.',
    ],
    why: [
      'This part explains the logic behind the form: what meaning the structure expresses and why English chooses it.',
      'It also compares the English structure with the Italian one, which is where most mistakes come from.',
    ],
    table: {
      caption: 'Structure (demo)',
      headers: ['Form', 'Use', 'Signal words', 'Example'],
      rows: [
        ['Past simple', 'Finished time', 'yesterday, last week, in 2023', 'We shipped the samples yesterday.'],
        ['Present perfect', 'Time up to now / result now', 'yet, already, since, for', "The customer hasn't replied yet."],
      ],
    },
    examples,
    vocabulary: [
      { en: 'release liner', it: 'liner / carta siliconata di protezione' },
      { en: 'lead time', it: 'tempo di consegna' },
      { en: 'shelf life', it: 'durata di conservazione' },
    ],
    italian_mistakes: [
      { wrong: 'I have shipped the samples yesterday.', right: 'I shipped the samples yesterday.', why: 'Italian uses the passato prossimo with "ieri"; English needs the past simple with finished time.' },
      { wrong: 'I work here since 2021.', right: 'I have worked here since 2021.', why: 'Italian uses the present with "da"; English uses the present perfect.' },
    ],
    false_friends: [
      { word: 'actually', looks_like_it: 'attualmente', actually_means_it: 'in realtà', note: '"Attualmente" = currently / at the moment.' },
    ],
    exceptions: ['With "just" both forms are possible in American English: "I just sent it" / "I\'ve just sent it".'],
  };
}

function mockExercises({ planId }) {
  return { items: copy(rotate(BANK, (planNumber(planId) - 1) % BANK.length).slice(0, 10)) };
}

function mockReview() {
  return { items: copy(BANK.filter((b) => b.type === 'gap_fill').slice(0, 3)) };
}

function mockExtra({ rules }) {
  const wanted = new Set(rules.map((r) => r.id));
  const onRules = BANK.filter((b) => wanted.has(b.rule_id));
  const filler = BANK.filter((b) => !wanted.has(b.rule_id));
  return { items: copy([...onRules, ...filler].slice(0, 5)) };
}

function mockTest() {
  return { items: copy(BANK.slice(0, 20)) };
}

function mockAdjudicate({ items }) {
  const handbook_updates = [];
  const results = items.map((it) => {
    const typoOf = findTypoMatch(it.user_answer, it.accepted_answers);
    if (typoOf) {
      return {
        id: it.id, verdict: 'typo', correct_answer: typoOf,
        why: 'Correct grammar, small spelling mistake.', why_it: 'Grammatica corretta, piccolo errore di ortografia.',
        rule_id: it.rule_id, rule_label: it.rule_label, typo_note: `"${it.user_answer}" → "${typoOf}"`,
      };
    }
    if (/\binformations\b/i.test(it.user_answer)) {
      handbook_updates.push({
        section_id: 'uncountable-nouns', title: 'Uncountable nouns',
        summary: '[Demo] Some nouns are uncountable in English even if they are countable in Italian.',
        rule: ['Information, equipment, feedback and advice have no plural and take a singular verb.'],
        examples: [{ en: 'The information is in the datasheet.', it: 'Le informazioni sono nella scheda tecnica.', note: 'singular verb' }],
        italian_mistakes: [{ wrong: 'more informations', right: 'more information', why: 'Italian "informazioni" is plural; English "information" is uncountable.' }],
      });
    }
    return {
      id: it.id, verdict: 'wrong', correct_answer: it.accepted_answers[0] ?? '',
      why: `[Demo] Your answer "${it.user_answer}" does not apply the rule "${it.rule_label}".`,
      why_it: `[Demo] La tua risposta "${it.user_answer}" non applica la regola "${it.rule_label}".`,
      rule_id: it.rule_id, rule_label: it.rule_label, typo_note: '',
    };
  });
  return { results, handbook_updates };
}

const MOCKS = {
  explanation: mockExplanation,
  exercises: mockExercises,
  review: mockReview,
  extra: mockExtra,
  test: mockTest,
  adjudicate: mockAdjudicate,
};

export async function mockTask(task, input, { delayMs = 250 } = {}) {
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return MOCKS[task](input);
}
