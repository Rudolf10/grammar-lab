// JSON schemas for Claude's structured output, plus a small validator.
// Structured outputs require every property to be present and no extra properties,
// so "not applicable" is expressed with "" or [] instead of optional fields.

const str = (description) => (description ? { type: 'string', description } : { type: 'string' });
const arr = (items, description) => (description ? { type: 'array', items, description } : { type: 'array', items });
const obj = (properties, description) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
  ...(description ? { description } : {}),
});

const Example = obj({
  en: str("Example sentence in English, realistic for the learner's job"),
  it: str('Natural Italian translation'),
  note: str('Short note on what the example shows, or ""'),
});

const ItalianMistake = obj({
  wrong: str('Typical wrong sentence an Italian speaker would say'),
  right: str('Corrected sentence'),
  why: str('Why it is wrong, mentioning the Italian structure that causes it'),
});

export const EXERCISE_TYPES = ['gap_fill', 'multiple_choice', 'choose_form', 'correct_mistake'];

export const ExplanationSchema = obj({
  title: str(),
  summary: str('One or two sentences: the core idea of the rule'),
  rule: arr(str(), 'Paragraphs stating the rule(s) clearly'),
  why: arr(str(), 'Paragraphs explaining WHY English works this way (the logic, the meaning behind the form)'),
  table: obj({ caption: str(), headers: arr(str()), rows: arr(arr(str())) }, 'Structure table: forms, uses, signal words'),
  examples: arr(Example, "6-8 examples from the learner's job, each with Italian translation"),
  vocabulary: arr(obj({ en: str(), it: str() }), 'New or technical words used in this explanation, with Italian translation'),
  italian_mistakes: arr(ItalianMistake, '3-5 typical mistakes made by Italian speakers'),
  false_friends: arr(obj({
    word: str('English word'),
    looks_like_it: str('Italian word it resembles'),
    actually_means_it: str('What the English word really means, in Italian'),
    note: str(),
  }), 'False friends relevant to this topic or to the examples; [] if none'),
  exceptions: arr(str(), 'Exceptions and special cases'),
});

export const ExerciseItemSchema = obj({
  id: str(),
  type: { type: 'string', enum: EXERCISE_TYPES },
  prompt: str('Sentence. For gap_fill, multiple_choice and choose_form it contains "___" exactly once. For correct_mistake it is a sentence with exactly one grammar mistake.'),
  verb_hint: str('gap_fill: the verb in brackets in its base form (e.g. "ship"); otherwise ""'),
  options: arr(str(), 'multiple_choice: 3-4 options; choose_form: 2-3 forms; otherwise []'),
  answers: arr(str(), 'Accepted answers. First = main answer. Choice types: the exact text of the correct option. gap_fill: the words that fill the gap (include contracted and full forms). correct_mistake: the full corrected sentence(s).'),
  translation_it: str('Italian translation of the correct sentence'),
  rule_id: str('kebab-case id of the grammar rule tested; reuse a known id when it matches'),
  rule_label: str('Short rule name, e.g. "look forward to + -ing"'),
  explanation: str('Why the answer is correct, 1-3 sentences in English'),
  explanation_it: str('Italian translation of the explanation'),
});

export const ExerciseSetSchema = obj({ items: arr(ExerciseItemSchema) });

export const AdjudicationSchema = obj({
  results: arr(obj({
    id: str(),
    verdict: { type: 'string', enum: ['correct', 'typo', 'wrong'] },
    correct_answer: str("The correct answer (the learner's own answer if correct or typo-corrected)"),
    why: str("Personalised explanation of the learner's answer, in English"),
    why_it: str('Italian translation of "why"'),
    rule_id: str(),
    rule_label: str(),
    typo_note: str('For verdict "typo": the misspelling and the correct spelling; otherwise ""'),
  })),
  handbook_updates: arr(obj({
    section_id: str('kebab-case id; reuse an existing handbook section id if it fits'),
    title: str(),
    summary: str(),
    rule: arr(str()),
    examples: arr(Example),
    italian_mistakes: arr(ItalianMistake),
  }), 'Only for gaps OUTSIDE the lesson topic revealed by the answers; [] otherwise'),
});

/**
 * Check `value` against the subset of JSON Schema used above.
 * Throws an Error naming the first problem found (path + reason).
 */
export function validate(schema, value, path = '$') {
  const fail = (why) => {
    throw new Error(`Invalid data at ${path}: ${why}`);
  };
  switch (schema.type) {
    case 'string':
      if (typeof value !== 'string') fail('expected a string');
      if (schema.enum && !schema.enum.includes(value)) fail(`"${value}" is not one of ${schema.enum.join(', ')}`);
      return value;
    case 'array':
      if (!Array.isArray(value)) fail('expected an array');
      value.forEach((v, i) => validate(schema.items, v, `${path}[${i}]`));
      return value;
    case 'object':
      if (value === null || typeof value !== 'object' || Array.isArray(value)) fail('expected an object');
      for (const key of schema.required) {
        if (!(key in value)) fail(`missing "${key}"`);
        validate(schema.properties[key], value[key], `${path}.${key}`);
      }
      return value;
    default:
      throw new Error(`Unsupported schema type ${schema.type}`);
  }
}
