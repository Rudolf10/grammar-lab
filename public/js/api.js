// Runs AI tasks with the current settings (demo mode, model, API key from this browser).

import { store, apiKeyStore } from './store.js';
import { runTask as run } from './core/tasks.js';

/** Run an AI task. See core/prompts.js for the input of each task. */
export function runTask(task, input) {
  const { demo, model } = store.state.settings;
  return run(task, input, { demo, model, apiKey: apiKeyStore.get() });
}

/** True when the app can produce content (a key is saved, or demo mode is on). */
export function isConfigured() {
  return store.state.settings.demo || Boolean(apiKeyStore.get());
}
