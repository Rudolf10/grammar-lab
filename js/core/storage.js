// Persistent state in localStorage (one versioned JSON document) plus JSON export/import.
// The API key is stored under a separate key and is NEVER included in exports.

export const STATE_KEY = 'egs.state';
export const API_KEY_KEY = 'egs.apiKey';
export const STATE_VERSION = 1;
export const EXPORT_FORMAT = 'english-grammar-study';

export function defaultState() {
  return {
    version: STATE_VERSION,
    settings: { theme: 'auto', demo: false, model: 'claude-opus-5-5' },
    progress: {
      completed: {}, // planItemId → { lastRight, lastTotal, bestPct, attempts, completedAt }
      history: [], // [{ id, date, right, total, extraRight, extraTotal }]
    },
    lessonCache: {}, // lessonId → { explanation, createdAt }
    session: null, // lesson/test in progress (see views/lesson.js)
    mistakes: {}, // ruleId → tracker entry (see core/tracker.js)
    handbook: {}, // sectionId → section (see core/handbook.js)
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
    lessonCache: isObject(raw.lessonCache) ? raw.lessonCache : {},
    session: isObject(raw.session) ? raw.session : null,
    mistakes: isObject(raw.mistakes) ? raw.mistakes : {},
    handbook: isObject(raw.handbook) ? raw.handbook : {},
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

/** JSON text for the export file. The API key is never part of the state. */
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
