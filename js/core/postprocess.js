// Checks on Claude's output beyond what the JSON schema can express.
// Structured outputs guarantee the shape; these checks guarantee the items are usable
// (a gap exists, the correct option is among the options, ...). Broken items are dropped.

import { normalize } from './grading.js';
import { slugify } from './tracker.js';

const GAP = '___';

function cleanStrings(list) {
  return list.map((s) => String(s).trim()).filter(Boolean);
}

/** Returns a fixed copy of the item, or null if it cannot be used. */
export function sanitizeItem(raw) {
  const item = {
    ...raw,
    prompt: String(raw.prompt).trim().replace(/_{2,}/g, GAP),
    verb_hint: String(raw.verb_hint || '').trim(),
    options: cleanStrings(raw.options || []),
    answers: cleanStrings(raw.answers || []),
    rule_label: String(raw.rule_label || '').trim() || 'General grammar',
  };
  item.rule_id = slugify(raw.rule_id || item.rule_label);
  if (!item.answers.length) return null;

  if (item.type === 'correct_mistake') {
    item.options = [];
    item.verb_hint = '';
    // The sentence to correct must actually differ from the corrected one.
    if (item.answers.some((a) => normalize(a) === normalize(item.prompt))) return null;
    return item;
  }

  // gap_fill, multiple_choice, choose_form need exactly one gap
  if (item.prompt.split(GAP).length !== 2) return null;

  if (item.type === 'gap_fill') {
    item.options = [];
    return item;
  }

  // multiple_choice / choose_form
  item.verb_hint = '';
  if (item.options.length < 2) return null;
  const correct = item.options.find((o) => normalize(o) === normalize(item.answers[0]));
  if (!correct) return null;
  item.answers = [correct];
  // de-duplicate options
  item.options = [...new Map(item.options.map((o) => [normalize(o), o])).values()];
  return item;
}

/**
 * Sanitize a list of items, assign stable ids (prefix + index) and keep at most `count`.
 * Throws if nothing usable is left.
 */
export function sanitizeItems(items, { prefix, count }) {
  const clean = items.map(sanitizeItem).filter(Boolean).slice(0, count ?? items.length);
  if (!clean.length) {
    const err = new Error('Claude returned no usable exercises. Please try again.');
    err.status = 502;
    throw err;
  }
  return clean.map((item, i) => ({ ...item, id: `${prefix}${i + 1}` }));
}
