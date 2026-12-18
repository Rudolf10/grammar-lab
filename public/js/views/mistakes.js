// Mistake tracker: one row per rule with counter, "recurring" badge and recent examples.

import { html, mount, formatDate } from '../ui.js';
import { store } from '../store.js';
import { sortedMistakes, isRecurring, deleteRule, RECURRING_THRESHOLD } from '../core/tracker.js';

export function renderMistakes(container) {
  const list = sortedMistakes(store.state.mistakes);
  mount(container, html`
    <section class="mistakes">
      <h2>Mistake tracker</h2>
      <p class="muted">Every mistake is recorded under its grammar rule. Rules with ${RECURRING_THRESHOLD}+ mistakes are
        <span class="badge recurring">recurring</span> and come back automatically in reviews and tests.</p>
      ${list.length
        ? html`<ul class="rule-list">
            ${list.map((m) => html`
              <li class="card rule">
                <details>
                  <summary>
                    <span class="rule-label">${m.label}</span>
                    ${isRecurring(m) ? html`<span class="badge recurring">recurring</span>` : ''}
                    <span class="count">${m.count}×</span>
                  </summary>
                  <p class="muted small">First: ${formatDate(m.firstSeen)} · Last: ${formatDate(m.lastSeen)}</p>
                  <ul class="examples">
                    ${m.examples.map((ex) => html`
                      <li>
                        <span class="en">${ex.prompt}</span>
                        <span class="answer-line"><span class="mine">${ex.given}</span> <span aria-hidden="true">→</span> <span class="answer-correct">${ex.correct}</span></span>
                      </li>`)}
                  </ul>
                  <button class="link danger" data-action="delete-rule" data-id="${m.id}">Remove this rule from the tracker</button>
                </details>
              </li>`)}
          </ul>`
        : html`<div class="card"><p>No mistakes recorded yet.</p></div>`}
    </section>`);
}

export function mistakesEvents(container, { rerender }) {
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="delete-rule"]');
    if (!btn) return;
    const entry = store.state.mistakes[btn.dataset.id];
    if (!entry || !confirm(`Remove "${entry.label}" from the tracker?`)) return;
    store.update((state) => { state.mistakes = deleteRule(state.mistakes, btn.dataset.id); });
    rerender();
  });
}
