// Study plan: all lessons and review tests with their status, and the import of new lessons.

import { html, mount, toast } from '../ui.js';
import { store } from '../store.js';
import { PLAN, nextPlanItem } from '../core/curriculum.js';
import { lessonsFromFile } from '../core/content.js';

export function renderPlan(container) {
  const { completed } = store.state.progress;
  const session = store.state.session;
  const next = nextPlanItem(Object.keys(completed));

  // Group consecutive items by their group name
  const groups = [];
  for (const item of PLAN) {
    const last = groups.at(-1);
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }

  mount(container, html`
    <section class="plan">
      <h2>Study plan</h2>
      <p class="muted">30 lessons and 3 review tests, plus any lessons you import. You can start any topic; the dashboard suggests the next one in order.</p>
      ${groups.map((g) => html`
        <div class="plan-group">
          <h3>${g.name}</h3>
          <ul class="plan-list">
            ${g.items.map((item) => {
              const done = completed[item.id];
              const active = session && session.step !== 'end' && session.planId === item.id;
              const status = active ? 'In progress' : done ? `Done · best ${done.bestPct}%` : next?.id === item.id ? 'Next' : '';
              return html`
                <li class="plan-item ${item.kind} ${done ? 'done' : ''} ${next?.id === item.id ? 'is-next' : ''}">
                  <span class="num">${item.kind === 'lesson' ? item.number : `T${item.number}`}</span>
                  <span class="title">${item.title}</span>
                  <span class="status">${status}</span>
                  <span class="plan-buttons">
                    ${active
                      ? html`<a class="btn small" href="#/lesson">Resume</a>`
                      : html`<button class="btn small" data-action="start" data-id="${item.id}">${done ? 'Redo' : 'Start'}</button>`}
                    ${item.custom ? html`<button class="btn small danger" data-action="remove-lesson" data-id="${item.id}" aria-label="Remove ${item.title}">✕</button>` : ''}
                  </span>
                </li>`;
            })}
          </ul>
        </div>`)}

      <div class="card import-card">
        <h3>Add lessons</h3>
        <p>You can add new lessons from a lesson file (.json). A file can contain one lesson or several.
          To create one, download the template, fill it in (by hand or with any AI chat) and import it here.</p>
        <div class="actions">
          <label class="btn primary">Import lesson file<input type="file" id="lesson-file" accept="application/json,.json" hidden></label>
          <a class="btn" href="lessons/TEMPLATE.json" download="grammarlab-lesson-template.json">Download the template</a>
        </div>
      </div>
    </section>`);
}

export function planEvents(container, { rerender, reloadLessons }) {
  container.addEventListener('change', async (e) => {
    if (e.target.id !== 'lesson-file') return;
    const file = e.target.files[0];
    if (!file) return;
    try {
      const lessons = lessonsFromFile(await file.text());
      store.update((state) => {
        for (const lesson of lessons) state.customLessons[lesson.id] = lesson;
      });
      reloadLessons();
      toast(`Imported: ${lessons.map((l) => l.title).join(', ')}`, 'success');
      rerender();
    } catch (err) {
      toast(`Import failed. ${err.message}`, 'error');
    } finally {
      e.target.value = '';
    }
  });
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="remove-lesson"]');
    if (!btn) return;
    const lesson = store.state.customLessons[btn.dataset.id];
    if (!lesson || !confirm(`Remove the lesson "${lesson.title}"? Your progress on it is kept in the history.`)) return;
    store.update((state) => {
      delete state.customLessons[btn.dataset.id];
      if (state.session?.planId === btn.dataset.id) state.session = null;
    });
    reloadLessons();
    rerender();
  });
}
