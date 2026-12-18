// Application state held in memory and saved to localStorage after every change.

import { loadState, saveState, defaultState, API_KEY_KEY } from './core/storage.js';

export const store = {
  state: loadState(window.localStorage),

  save() {
    try {
      saveState(window.localStorage, this.state);
    } catch (err) {
      // Most likely the storage quota is full
      console.error(err);
      alert('Could not save your data in the browser (storage full?). Export your data from Settings.');
    }
  },

  /** Apply a change and save. `fn` receives the state and may mutate it. */
  update(fn) {
    fn(this.state);
    this.save();
  },

  replace(newState) {
    this.state = newState;
    this.save();
  },

  reset() {
    this.state = defaultState();
    this.save();
  },
};

// The API key is kept apart from the state so it is never exported.
export const apiKeyStore = {
  get: () => window.localStorage.getItem(API_KEY_KEY) || '',
  set: (key) => window.localStorage.setItem(API_KEY_KEY, key.trim()),
  clear: () => window.localStorage.removeItem(API_KEY_KEY),
};
