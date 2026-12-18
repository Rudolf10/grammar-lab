// Application state held in memory and saved to localStorage after every change.

import { loadState, saveState, defaultState } from './core/storage.js';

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
