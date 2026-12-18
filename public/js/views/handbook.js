// Grammar handbook: search box, topic index, sections, print / save as PDF.

import { html, mount, formatDate } from '../ui.js';
import { store } from '../store.js';
import { searchHandbook, orderedSections } from '../core/handbook.js';
import { renderSectionBody } from './section.js';

let query = '';

function renderResults(container) {
  const results = searchHandbook(store.state.handbook, query);
  const target = container.querySelector('#handbook-sections');
  mount(target, results.length
    ? html`${results.map((s) => html`
        <article class="card hb-section" id="hb-${s.id}">
          <header>
            <p class="eyebrow">${s.lessonId ? `Lesson ${Number(s.lessonId.slice(1))} · ${s.group}` : s.group}</p>
            <h3>${s.title}</h3>
            <p class="muted small">Updated ${formatDate(s.updatedAt)}</p>
          </header>
          ${renderSectionBody(s)}
        </article>`)}`
    : html`<p class="muted">${query ? 'No sections match your search.' : ''}</p>`);
  container.querySelector('#hb-count').textContent = query ? `${results.length} result(s)` : '';
}

export function renderHandbook(container, focusId) {
  const sections = orderedSections(store.state.handbook);
  if (!sections.length) {
    mount(container, html`
      <section class="handbook">
        <h2>Grammar handbook</h2>
        <div class="card"><p>Your handbook is empty. It grows automatically: every lesson you complete adds a section,
          and corrections add new sections when they find gaps outside the lesson topic.</p>
          <a class="btn primary" href="#/">Go to the dashboard</a></div>
      </section>`);
    return;
  }
  mount(container, html`
    <section class="handbook">
      <div class="hb-head">
        <h2>Grammar handbook</h2>
        <button class="btn" data-action="print">Print / save as PDF</button>
      </div>
      <div class="hb-layout">
        <nav class="hb-index card" aria-label="Handbook index">
          <label class="search">
            <span class="sr-only">Search the handbook</span>
            <input type="search" id="hb-search" placeholder="Search (e.g. since, liner, would)" value="${query}">
          </label>
          <p class="muted small" id="hb-count" aria-live="polite"></p>
          <h3>Topics</h3>
          <ol>${sections.map((s) => html`<li><button class="link" data-action="jump" data-id="${s.id}">${s.title}</button></li>`)}</ol>
        </nav>
        <div id="handbook-sections"></div>
      </div>
    </section>`);
  renderResults(container);
  if (focusId) {
    // Clear the search so the requested section is visible, then scroll to it
    if (query) { query = ''; container.querySelector('#hb-search').value = ''; renderResults(container); }
    requestAnimationFrame(() => document.getElementById(`hb-${focusId}`)?.scrollIntoView({ behavior: 'smooth' }));
  }
}

export function handbookEvents(container) {
  container.addEventListener('input', (e) => {
    if (e.target.id !== 'hb-search') return;
    query = e.target.value;
    renderResults(container);
  });
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || !container.querySelector('.handbook')) return;
    if (btn.dataset.action === 'print') window.print();
    if (btn.dataset.action === 'jump') {
      if (query) {
        query = '';
        container.querySelector('#hb-search').value = '';
        renderResults(container);
      }
      document.getElementById(`hb-${btn.dataset.id}`)?.scrollIntoView({ behavior: 'smooth' });
    }
  });
}
