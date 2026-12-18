// Mistake tracker: one entry per grammar rule, with a counter.
// Rules with 2+ mistakes are "recurring" and are fed back into reviews and tests.
// All functions are pure: they return new objects and never mutate their input.

export const RECURRING_THRESHOLD = 2;
const MAX_EXAMPLES = 5;

/** Turn any label into a stable rule id: "Look forward to + -ing" → "look-forward-to-ing". */
export function slugify(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'general';
}

/**
 * Record one mistake.
 * @param {Record<string, any>} mistakes
 * @param {{ruleId?:string, ruleLabel:string, prompt:string, given:string, correct:string, lessonId?:string, date?:string}} m
 */
export function recordMistake(mistakes, m) {
  const id = slugify(m.ruleId || m.ruleLabel);
  const date = m.date || new Date().toISOString();
  const existing = mistakes[id];
  const example = { prompt: m.prompt, given: m.given, correct: m.correct, lessonId: m.lessonId || null, date };
  const entry = existing
    ? {
        ...existing,
        count: existing.count + 1,
        lastSeen: date,
        examples: [example, ...existing.examples].slice(0, MAX_EXAMPLES),
      }
    : {
        id,
        label: m.ruleLabel || id,
        count: 1,
        firstSeen: date,
        lastSeen: date,
        examples: [example],
      };
  return { ...mistakes, [id]: entry };
}

export function isRecurring(entry) {
  return entry.count >= RECURRING_THRESHOLD;
}

/** All entries sorted by count (desc), then most recent. */
export function sortedMistakes(mistakes) {
  return Object.values(mistakes).sort(
    (a, b) => b.count - a.count || String(b.lastSeen).localeCompare(String(a.lastSeen)),
  );
}

export function recurringMistakes(mistakes) {
  return sortedMistakes(mistakes).filter(isRecurring);
}

export function topRecurring(mistakes, n = 5) {
  return recurringMistakes(mistakes).slice(0, n);
}

/** Compact catalogue sent to Claude so it reuses existing rule ids instead of inventing new ones. */
export function ruleCatalog(mistakes, limit = 60) {
  return sortedMistakes(mistakes)
    .slice(0, limit)
    .map((m) => ({ id: m.id, label: m.label, count: m.count }));
}

export function deleteRule(mistakes, id) {
  const copy = { ...mistakes };
  delete copy[id];
  return copy;
}
