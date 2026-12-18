// Persistent state in localStorage (one versioned JSON document) plus JSON export/import.

export const STATE_KEY = 'egs.state';
export const STATE_VERSION = 1;
export const EXPORT_FORMAT = 'english-grammar-study';

export function defaultState() {
  return {
    version: STATE_VERSION,
    settings: { theme: 'auto' },
    progress: {
      completed: {}, // planItemId → { lastRight, lastTotal, bestPct, attempts, completedAt }
      history: [], // [{ id, date, right, total, extraRight, extraTotal }]
    },
    session: null, // lesson/test in progress (see views/lesson.js)
    mistakes: {}, // ruleId → tracker entry (see core/tracker.js)
    handbook: {}, // sectionId → section (see core/handbook.js)
    customLessons: {}, // lessonId → imported lesson file (see core/content.js)
  };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Fill missing parts with defaults and drop unknown top-level keys.
 * Throws if the document is clearly not our data.
 */
export function migrate(raw) {
  if (!isObject(raw)) throw new Error('The data is not a JSON object.');
  const version = raw.version ?? 1;
  if (typeof version !== 'number' || version > STATE_VERSION) {
    throw new Error(`Unsupported data version: ${version}. Update the app first.`);
  }
  const base = defaultState();
  const progress = isObject(raw.progress) ? raw.progress : {};
  return {
    version: STATE_VERSION,
    settings: { ...base.settings, ...(isObject(raw.settings) ? raw.settings : {}) },
    progress: {
      completed: isObject(progress.completed) ? progress.completed : {},
      history: Array.isArray(progress.history) ? progress.history : [],
    },
    session: isObject(raw.session) ? raw.session : null,
    mistakes: isObject(raw.mistakes) ? raw.mistakes : {},
    handbook: isObject(raw.handbook) ? raw.handbook : {},
    customLessons: isObject(raw.customLessons) ? raw.customLessons : {},
  };
}

/** Load state from a Storage-like object (localStorage in the browser). */
export function loadState(storage) {
  const text = storage.getItem(STATE_KEY);
  if (!text) return defaultState();
  try {
    return migrate(JSON.parse(text));
  } catch (err) {
    // Keep the broken copy so nothing is lost, then start clean.
    storage.setItem(`${STATE_KEY}.corrupt.${Date.now()}`, text);
    console.error('Saved data could not be read, a backup copy was kept:', err);
    return defaultState();
  }
}

export function saveState(storage, state) {
  storage.setItem(STATE_KEY, JSON.stringify(state));
}

/** JSON text for the export file. */
export function exportState(state, date = new Date().toISOString()) {
  return JSON.stringify({ format: EXPORT_FORMAT, exportedAt: date, data: state }, null, 2);
}

/** Parse and validate an export file. Returns a migrated state or throws a readable error. */
export function importState(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  if (!isObject(parsed) || parsed.format !== EXPORT_FORMAT || !isObject(parsed.data)) {
    throw new Error('This file is not an export of this app.');
  }
  const state = migrate(parsed.data);
  if (state.session) state.session = null; // never resume a half-finished lesson from another device
  return state;
}
