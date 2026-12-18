// Study plan: all lessons and review tests, with status. Any item can be started ("Change topic").

import { html, mount } from '../ui.js';
import { store } from '../store.js';
import { PLAN, nextPlanItem } from '../core/curriculum.js';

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
      <p class="muted">30 lessons and 3 review tests. You can start any topic; the dashboard suggests the next one in order.</p>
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
                  ${active
                    ? html`<a class="btn small" href="#/lesson">Resume</a>`
                    : html`<button class="btn small" data-action="start" data-id="${item.id}">${done ? 'Redo' : 'Start'}</button>`}
                </li>`;
            })}
          </ul>
        </div>`)}
    </section>`);
}
