// Grammar handbook: sections that grow automatically from completed lessons and from
// mistakes on rules of other lessons (gaps outside the day's topic). Pure functions only.
//
// Section shape (same field names as a lesson explanation):
// { id, title, group, lessonId|null, createdAt, updatedAt, summary, rule:string[], why:string[],
//   table:{caption, headers:string[], rows:string[][]}|null, examples:[{en,it,note}],
//   vocabulary:[{en,it}], italian_mistakes:[{wrong,right,why}],
//   false_friends:[{word,looks_like_it,actually_means_it,note}], exceptions:string[] }

const LIST_FIELDS = ['rule', 'why', 'examples', 'vocabulary', 'italian_mistakes', 'false_friends', 'exceptions'];

function emptySection(id, title, group, lessonId, date) {
  return {
    id, title, group, lessonId, createdAt: date, updatedAt: date,
    summary: '', rule: [], why: [], table: null, examples: [], vocabulary: [],
    italian_mistakes: [], false_friends: [], exceptions: [],
  };
}

/** Key used to detect duplicates in a list field. */
function itemKey(item) {
  if (typeof item === 'string') return item.trim().toLowerCase();
  return String(item.en ?? item.wrong ?? item.word ?? JSON.stringify(item)).trim().toLowerCase();
}

/** Append items not already present (by key). Returns [mergedList, addedCount]. */
function mergeList(existing = [], incoming = []) {
  const keys = new Set(existing.map(itemKey));
  const out = [...existing];
  let added = 0;
  for (const item of incoming) {
    const key = itemKey(item);
    if (!key || keys.has(key)) continue;
    keys.add(key);
    out.push(item);
    added++;
  }
  return [out, added];
}

/** Build the handbook section for a lesson from its explanation. */
export function sectionFromExplanation(lesson, explanation, date = new Date().toISOString()) {
  const section = emptySection(lesson.id, lesson.title, lesson.group, lesson.id, date);
  return {
    ...section,
    summary: explanation.summary,
    rule: explanation.rule,
    why: explanation.why,
    table: explanation.table && explanation.table.headers?.length ? explanation.table : null,
    examples: explanation.examples,
    vocabulary: explanation.vocabulary,
    italian_mistakes: explanation.italian_mistakes,
    false_friends: explanation.false_friends,
    exceptions: explanation.exceptions,
  };
}

/**
 * Add or expand a section.
 * Lesson sections keep everything already collected (e.g. examples added later by
 * corrections) and take the newest core explanation.
 * @returns {{handbook:object, change:{id:string,title:string,action:'created'|'expanded'|'unchanged'}}}
 */
export function upsertSection(handbook, incoming, date = new Date().toISOString()) {
  const existing = handbook[incoming.id];
  if (!existing) {
    return {
      handbook: { ...handbook, [incoming.id]: { ...incoming, createdAt: date, updatedAt: date } },
      change: { id: incoming.id, title: incoming.title, action: 'created' },
    };
  }
  const merged = { ...existing };
  let added = 0;
  for (const field of LIST_FIELDS) {
    const [list, n] = mergeList(existing[field], incoming[field]);
    merged[field] = list;
    added += n;
  }
  if (incoming.summary && !existing.summary) { merged.summary = incoming.summary; added++; }
  if (incoming.table && !existing.table) { merged.table = incoming.table; added++; }
  if (added === 0) {
    return { handbook, change: { id: existing.id, title: existing.title, action: 'unchanged' } };
  }
  merged.updatedAt = date;
  return {
    handbook: { ...handbook, [existing.id]: merged },
    change: { id: existing.id, title: existing.title, action: 'expanded' },
  };
}

/** Sections in a readable order: lesson sections by lesson id, then extra topics by title. */
export function orderedSections(handbook) {
  return Object.values(handbook).sort((a, b) => {
    if (a.lessonId && b.lessonId) return a.lessonId.localeCompare(b.lessonId);
    if (a.lessonId) return -1;
    if (b.lessonId) return 1;
    return a.title.localeCompare(b.title);
  });
}

/** All string values inside a nested object/array (keys excluded). */
function textValues(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(textValues);
  if (value && typeof value === 'object') return Object.values(value).flatMap(textValues);
  return [];
}

/** Full-text search over every text field of a section. All words must match. */
export function searchHandbook(handbook, query) {
  const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const sections = orderedSections(handbook);
  if (!words.length) return sections;
  return sections.filter((s) => {
    const { id, lessonId, createdAt, updatedAt, ...content } = s; // skip technical fields
    const haystack = textValues(content).join(' ').toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}
