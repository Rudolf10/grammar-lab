// Dashboard: progress in the plan, next step, last score, top 5 recurring mistakes.

import { html, mount, pct, formatDate } from '../ui.js';
import { store } from '../store.js';
import { LESSONS, TESTS, PLAN, getPlanItem, nextPlanItem } from '../core/curriculum.js';
import { topRecurring } from '../core/tracker.js';
import { isConfigured } from '../api.js';

const STEP_NAMES = {
  review: 'review', explanation: 'explanation', exercises: 'exercises', correction: 'correction',
  extra: 'extra round', extraCorrection: 'extra round', end: 'end',
};

export function renderDashboard(container) {
  const { progress, session, mistakes, handbook } = store.state;
  const completedIds = Object.keys(progress.completed);
  const lessonsDone = LESSONS.filter((l) => progress.completed[l.id]).length;
  const testsDone = TESTS.filter((t) => progress.completed[t.id]).length;
  const planPct = pct(completedIds.filter((id) => getPlanItem(id)).length, PLAN.length);
  const next = nextPlanItem(completedIds);
  const last = progress.history.at(-1);
  const lastItem = last ? getPlanItem(last.id) : null;
  const top = topRecurring(mistakes, 5);
  const inProgress = session && session.step !== 'end' ? getPlanItem(session.planId) : null;

  mount(container, html`
    <section class="dashboard">
      <h2>Dashboard</h2>
      ${isConfigured() ? '' : html`<p class="notice">To generate lessons, add your Claude API key in <a href="#/settings">Settings</a>, or turn on Demo mode there to try the app.</p>`}
      <div class="grid">
        <div class="card stat">
          <h3>Progress</h3>
          <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${planPct}" aria-label="Plan progress">
            <div class="bar" style="width:${planPct}%"></div>
          </div>
          <p><strong>${lessonsDone}/${LESSONS.length}</strong> lessons · <strong>${testsDone}/${TESTS.length}</strong> review tests</p>
          <p class="muted">${Object.keys(handbook).length} handbook sections · ${Object.keys(mistakes).length} rules in the tracker</p>
        </div>

        <div class="card stat next">
          ${inProgress
            ? html`<h3>In progress</h3>
                   <p class="title">${inProgress.title}</p>
                   <p class="muted">Step: ${STEP_NAMES[session.step]}</p>
                   <a class="btn primary" href="#/lesson">Resume</a>`
            : next
              ? html`<h3>Next</h3>
                     <p class="title">${next.kind === 'lesson' ? `Lesson ${next.number}: ` : ''}${next.title}</p>
                     <p class="muted">${next.group}</p>
                     <button class="btn primary" data-action="start" data-id="${next.id}">Start</button>`
              : html`<h3>Plan complete</h3><p>All lessons and tests done. Redo any topic from the plan.</p>`}
          <a class="btn" href="#/plan">See the plan</a>
        </div>

        <div class="card stat">
          <h3>Last score</h3>
          ${last
            ? html`<p class="big-score">${last.right}/${last.total} <span>(${pct(last.right, last.total)}%)</span></p>
                   <p class="muted">${lastItem?.title ?? last.id} · ${formatDate(last.date)}</p>
                   ${last.extraTotal ? html`<p class="muted">Extra round: ${last.extraRight}/${last.extraTotal}</p>` : ''}`
            : html`<p class="muted">No lessons completed yet.</p>`}
        </div>

        <div class="card stat">
          <h3>Top recurring mistakes</h3>
          ${top.length
            ? html`<ol class="top-mistakes">${top.map((m) => html`<li><span>${m.label}</span> <span class="count" title="mistakes">${m.count}×</span></li>`)}</ol>
                   <a href="#/mistakes">Open the mistake tracker</a>`
            : html`<p class="muted">No recurring mistakes yet. A rule becomes "recurring" after 2 mistakes.</p>`}
        </div>
      </div>
    </section>`);
}
