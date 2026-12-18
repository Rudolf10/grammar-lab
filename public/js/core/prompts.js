// Prompt construction. The system prompt is fixed; each task adds a user message
// with its context as JSON, plus the JSON schema Claude's answer must follow.

import { getPlanItem, previousLesson, LESSONS } from './curriculum.js';
import { ExplanationSchema, ExerciseSetSchema, AdjudicationSchema } from './schemas.js';

export const SYSTEM_PROMPT = `You are an experienced English teacher and grammar author, a native speaker who also speaks Italian fluently. You write study material for one specific learner.

# The learner
- Italian, materials engineer (MSc in Polymer Engineering), works as Sales Support Engineer / Technical Office at a company that converts adhesive tapes, foams, technical films and functional materials by die-cutting, laminating, slitting and rewinding.
- Markets: Electronics, Battery/BESS, Automotive, Industrial. Materials: acrylic and silicone adhesives, PET/PI/PC films, electrical insulators, thermal pads and gap fillers, EMI/EMC shielding materials.
- Daily tasks: technical-commercial support, material selection, customer requests, quotations and costing, samples, datasheets (TDS) and compliance documents (RoHS, REACH, UL 94), complaints and non-conformities (8D reports), contact with customers, suppliers, production and sales.
- Level B1+. Goal: really UNDERSTAND the grammar (the logic behind each rule), not memorise lists.

# How to teach
- Explanations in clear, natural English at B1+/B2 level. Short sentences. Explain the WHY: what meaning or logic the form expresses, and how it differs from the Italian structure.
- Every example sentence gets a natural Italian translation. New or technical words get an Italian translation too.
- Use realistic sentences from the learner's job: die-cutting and kiss-cutting, release liners, datasheets, quotations and lead times, MOQ, samples and approvals, customer complaints, peel tests (180° peel adhesion), shear tests, thermal pads and thermal conductivity, BESS modules, EMI gaskets, adhesive transfer, storage conditions, shelf life. Vary the situations. Do not invent real company or brand names; use realistic numbers and units.
- Point out typical mistakes of Italian speakers and relevant false friends (e.g. "actually" ≠ "attualmente", "eventually" ≠ "eventualmente", "sensible" ≠ "sensibile").
- Use standard international business English. Accept British and American spelling.
- Be strictly correct. Every sentence you present as correct must be correct and natural.

# Exercise rules (when you write exercises)
- Allowed types only: "gap_fill" (gap with the verb in brackets), "multiple_choice", "choose_form" (choose between 2-3 forms of the same word/structure), "correct_mistake". Never free writing.
- Each item tests ONE rule and has ONE clearly correct answer given the context. Add context words (time expressions, situation) so the answer is unambiguous.
- gap_fill: "prompt" contains "___" exactly once; "verb_hint" is the base form of the verb; "answers" lists every acceptable filling (full and contracted forms, e.g. "has not arrived", "hasn't arrived").
- multiple_choice and choose_form: "prompt" contains "___" exactly once; "options" lists the choices; answers[0] is the exact text of the correct option.
- correct_mistake: "prompt" contains exactly one grammar mistake and nothing else wrong; "answers" lists the full corrected sentence(s), changing only what is necessary.
- Fields that do not apply are "" or [].
- "rule_id" is a short kebab-case id, "rule_label" a short human name such as "look forward to + -ing", "will → would in reported speech", "uncountable: information", "subject-verb agreement in 'X of Y'". When a rule in the list of known rules matches, reuse its exact id and label.
- "explanation" says in 1-3 sentences why the answer is correct; "explanation_it" is its Italian translation; "translation_it" translates the correct sentence.
- Mix the exercise types and vary the situations.`;

const json = (value) => JSON.stringify(value, null, 2);

function lessonContext(item) {
  return { id: item.id, title: item.title, group: item.group, focus: item.focus };
}

function requirePlanItem(planId, kind) {
  const item = getPlanItem(planId);
  if (!item || (kind && item.kind !== kind)) {
    const err = new Error(`Unknown ${kind || 'plan item'}: ${planId}`);
    err.status = 400;
    throw err;
  }
  return item;
}

/** Topics covered by a plan item (a lesson covers itself, a test covers its lessons). */
function coveredLessons(item) {
  return item.kind === 'test' ? item.covers.map((id) => getPlanItem(id)) : [item];
}

const builders = {
  explanation({ planId }) {
    const lesson = requirePlanItem(planId, 'lesson');
    return {
      schema: ExplanationSchema,
      effort: 'medium',
      user: `Write the explanation for this lesson.

Lesson:
${json(lessonContext(lesson))}

Requirements:
- "rule": 2-4 paragraphs. "why": 2-4 paragraphs on the logic behind the rule and the contrast with Italian.
- "table": a structure table (forms / use / signal words / example), 3-6 rows.
- "examples": 6-8 job-related examples with Italian translation.
- "italian_mistakes": 3-5 items. "false_friends": only genuinely relevant ones ([] is fine). "exceptions": the important ones only.`,
    };
  },

  exercises({ planId, knownRules }) {
    const lesson = requirePlanItem(planId, 'lesson');
    return {
      schema: ExerciseSetSchema,
      effort: 'medium',
      count: 10,
      user: `Write exactly 10 exercises for this lesson.

Lesson:
${json(lessonContext(lesson))}

Mix: about 3 gap_fill, 3 multiple_choice, 2 choose_form, 2 correct_mistake. Cover the different points in "focus", from easier to harder.

Known rules (reuse these ids when they match):
${json(knownRules)}`,
    };
  },

  review({ planId, recurring, knownRules }) {
    const lesson = requirePlanItem(planId, 'lesson');
    const previous = previousLesson(lesson.id);
    return {
      schema: ExerciseSetSchema,
      effort: 'medium',
      count: 3,
      user: `Write exactly 3 "gap_fill" review sentences, to be done at the start of today's lesson.

Today's lesson (do NOT test it, it has not been explained yet): ${lesson.title}
Previous lesson: ${previous ? json(lessonContext(previous)) : 'none'}
Recurring mistakes of the learner (rules got wrong 2+ times):
${json(recurring)}

Test the previous lesson and the recurring mistakes, giving priority to the recurring mistakes. If both lists are empty, test general B1 grammar useful for the learner's job.

Known rules (reuse these ids when they match):
${json(knownRules)}`,
    };
  },

  extra({ planId, rules }) {
    const item = requirePlanItem(planId);
    return {
      schema: ExerciseSetSchema,
      effort: 'medium',
      count: 5,
      user: `The learner got these rules wrong in the exercises of "${item.title}":
${json(rules)}

Write exactly 5 NEW exercises that test ONLY these rules (spread across them, more items on the first ones). Use different sentences from any previous exercise. Use the same rule_id and rule_label as given above. Mix the allowed types.`,
    };
  },

  test({ planId, recurring, knownRules }) {
    const test = requirePlanItem(planId, 'test');
    const lessons = coveredLessons(test).map(lessonContext);
    return {
      schema: ExerciseSetSchema,
      effort: 'medium',
      count: 20,
      user: `Write a review test of exactly 20 exercises: "${test.title}".

Lessons covered:
${json(lessons)}

Recurring mistakes of the learner (include at least ${Math.min(6, recurring.length)} items on these):
${json(recurring)}
${test.id === 'T3' ? '\nGive extra weight to lessons 21-30, but cover the whole plan.\n' : ''}
Spread the remaining items across the lessons. Mix all four types (about 6 gap_fill, 6 multiple_choice, 4 choose_form, 4 correct_mistake), from easier to harder.

Known rules (reuse these ids when they match):
${json(knownRules)}`,
    };
  },

  adjudicate({ planId, items, knownRules, handbookSections }) {
    const item = requirePlanItem(planId);
    const topics = coveredLessons(item).map((l) => l.title);
    return {
      schema: AdjudicationSchema,
      effort: 'low',
      user: `Check these answers. They did not match the expected answers exactly, so decide for each one.

Lesson or test: "${item.title}" (topics: ${topics.join('; ')})

Answers to check:
${json(items)}

For each item return:
- verdict "correct": the answer is grammatically correct, natural, and correctly applies the rule being tested, even if it differs from the expected answers.
- verdict "typo": the learner clearly applied the grammar correctly but misspelled a word (e.g. "recieved", "shiped"). A wrong form is NEVER a typo: wrong tense, missing or extra -s, wrong auxiliary, wrong preposition, wrong word order, "ship" instead of "shipped". Put the misspelling and the correct spelling in "typo_note".
- verdict "wrong": anything else. In "why", explain the learner's specific mistake and the reason behind the correct form (not a generic definition).
- Keep the given rule_id/rule_label unless the learner's real mistake is about a different rule; then use the matching known rule or a new short one.
- If an answer reveals a gap OUTSIDE the topics above (e.g. wrong subject-verb agreement in a lesson on the passive), add one entry to "handbook_updates" for that gap: reuse an existing section id when it fits, otherwise create a new one. If there are no such gaps, return [].

Known rules:
${json(knownRules)}

Existing handbook sections:
${json(handbookSections)}`,
    };
  },
};

/**
 * Build the request for a task.
 * @returns {{system:string, user:string, schema:object, effort:string, count?:number}}
 */
export function buildPrompt(task, input) {
  const build = Object.hasOwn(builders, task) ? builders[task] : null;
  if (!build) {
    const err = new Error(`Unknown task: ${task}`);
    err.status = 400;
    throw err;
  }
  return { system: SYSTEM_PROMPT, ...build(input) };
}

export const LESSON_COUNT = LESSONS.length;
