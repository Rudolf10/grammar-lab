// Settings: theme, export/import of your data, reset.

import { html, mount, toast, downloadText } from '../ui.js';
import { store } from '../store.js';
import { exportState, importState } from '../core/storage.js';

export function renderSettings(container) {
  const { settings } = store.state;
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
        <h3>Your data</h3>
        <p>Everything is saved in this browser, on this device. Export a file as a backup,
          or to move your progress to another device (phone ↔ computer) with Import.</p>
        <div class="actions">
          <button class="btn" data-action="export">Export my data</button>
          <label class="btn">Import my data<input type="file" id="import-file" accept="application/json,.json" hidden></label>
        </div>
        <h4>Reset</h4>
        <div class="actions">
          <button class="btn danger" data-action="reset">Delete all my data</button>
        </div>
      </div>
    </section>`);
}

export function settingsEvents(container, { rerender, applyTheme, reloadLessons }) {
  container.addEventListener('change', async (e) => {
    if (!container.querySelector('.settings')) return;
    if (e.target.id === 'theme-select') {
      store.update((s) => { s.settings.theme = e.target.value; });
      applyTheme();
    }
    if (e.target.id === 'import-file') {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const imported = importState(await file.text());
        if (!confirm('Importing replaces all the data on this device (progress, handbook, mistakes, imported lessons). Continue?')) return;
        store.replace(imported);
        reloadLessons();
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

  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || !container.querySelector('.settings')) return;
    if (btn.dataset.action === 'export') {
      const date = new Date().toISOString().slice(0, 10);
      downloadText(`grammarlab-data-${date}.json`, exportState(store.state));
    }
    if (btn.dataset.action === 'reset' && confirm('Delete ALL your data (progress, handbook, mistakes, imported lessons)? Export first if you want a backup.')) {
      store.reset();
      reloadLessons();
      applyTheme();
      toast('All data deleted.');
      rerender();
    }
  });
}
