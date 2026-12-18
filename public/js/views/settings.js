// Settings: theme, Claude API key, demo mode, model, export/import, reset.

import { html, mount, toast, downloadText } from '../ui.js';
import { store, apiKeyStore } from '../store.js';
import { exportState, importState } from '../core/storage.js';
import { DEFAULT_MODEL } from '../core/claude.js';

export function renderSettings(container) {
  const { settings } = store.state;
  const hasKey = Boolean(apiKeyStore.get());
  mount(container, html`
    <section class="settings">
      <h2>Settings</h2>

      <div class="card">
        <h3>Appearance</h3>
        <label class="field">Theme
          <select id="theme-select">
            ${['auto', 'light', 'dark'].map((t) => html`<option value="${t}" ${settings.theme === t ? 'selected' : ''}>${t === 'auto' ? 'Same as system' : t[0].toUpperCase() + t.slice(1)}</option>`)}
          </select>
        </label>
      </div>

      <div class="card">
        <h3>Claude API</h3>
        <p id="api-status" class="${hasKey || settings.demo ? 'muted' : 'notice'}">${settings.demo
          ? 'Demo mode is on: sample content, Claude is not called and nothing is billed.'
          : hasKey ? `Ready. Model: ${settings.model}.` : 'No API key yet: add one below, or turn on Demo mode to try the app.'}</p>
        <form id="key-form" class="inline-form" autocomplete="off">
          <label class="sr-only" for="api-key">API key</label>
          <input id="api-key" type="password" placeholder="${hasKey ? 'A key is saved — type to replace it' : 'sk-ant-…'}" autocomplete="off">
          <button class="btn" type="submit">Save key</button>
          ${hasKey ? html`<button class="btn" type="button" data-action="clear-key">Remove key</button>` : ''}
        </form>
        <p class="muted small">The key is stored only in this browser (localStorage, in plain text), is sent only to
          api.anthropic.com and is <strong>never</strong> included in the export file. Use a key dedicated to this app,
          with a monthly spending limit set in the Claude Console.</p>
        <label class="check"><input type="checkbox" id="demo-toggle" ${settings.demo ? 'checked' : ''}> Demo mode (sample content, no API key needed)</label>
        <label class="field">Model
          <input type="text" id="model-input" value="${settings.model}" spellcheck="false">
        </label>
        <p class="muted small">Default: ${DEFAULT_MODEL}.</p>
      </div>

      <div class="card">
        <h3>Your data</h3>
        <p>Everything is saved in this browser. Export a JSON file as a backup or to move to another computer.</p>
        <div class="actions">
          <button class="btn" data-action="export">Export JSON</button>
          <label class="btn">Import JSON<input type="file" id="import-file" accept="application/json,.json" hidden></label>
        </div>
        <h4>Reset</h4>
        <div class="actions">
          <button class="btn" data-action="clear-cache">Regenerate explanations (clear cache)</button>
          <button class="btn danger" data-action="reset">Delete all data</button>
        </div>
      </div>
    </section>`);
}

export function settingsEvents(container, { rerender, applyTheme }) {
  container.addEventListener('change', async (e) => {
    if (e.target.id === 'demo-toggle') {
      store.update((s) => { s.settings.demo = e.target.checked; });
      rerender();
    }
    if (e.target.id === 'model-input') {
      const model = e.target.value.trim() || DEFAULT_MODEL;
      store.update((s) => { s.settings.model = model; });
      toast(`Model set to ${model}.`);
      rerender();
    }
    if (e.target.id === 'theme-select') {
      store.update((s) => { s.settings.theme = e.target.value; });
      applyTheme();
    }
    if (e.target.id === 'import-file') {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const imported = importState(await file.text());
        if (!confirm('Importing replaces all the data in this browser (progress, handbook, mistakes). Continue?')) return;
        store.replace(imported);
        applyTheme();
        toast('Data imported.', 'success');
        rerender();
      } catch (err) {
        toast(`Import failed: ${err.message}`, 'error');
      } finally {
        e.target.value = '';
      }
    }
  });

  container.addEventListener('submit', (e) => {
    if (e.target.id !== 'key-form') return;
    e.preventDefault();
    const value = container.querySelector('#api-key').value.trim();
    if (!value) return;
    apiKeyStore.set(value);
    toast('API key saved in this browser.', 'success');
    rerender();
  });

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || !container.querySelector('.settings')) return;
    switch (btn.dataset.action) {
      case 'clear-key':
        apiKeyStore.clear();
        toast('API key removed.');
        rerender();
        break;
      case 'export': {
        const date = new Date().toISOString().slice(0, 10);
        downloadText(`english-grammar-${date}.json`, exportState(store.state));
        break;
      }
      case 'clear-cache':
        if (confirm('Delete the saved explanations? They will be generated again (this uses the API). The handbook is not affected.')) {
          store.update((s) => { s.lessonCache = {}; });
          toast('Cache cleared.');
        }
        break;
      case 'reset':
        if (confirm('Delete ALL your data (progress, handbook, mistakes)? Export first if you want a backup.')) {
          store.reset();
          applyTheme();
          toast('All data deleted.');
          rerender();
        }
        break;
      default:
        break;
    }
  });
}
