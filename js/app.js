// Entry point: hash router, theme, and one set of delegated event listeners per view.

import { store } from './store.js';
import * as engine from './lesson-engine.js';
import { toast, html, mount } from './ui.js';
import { loadBuiltinLessons, setImportedLessons } from './core/content.js';
import { renderDashboard } from './views/dashboard.js';
import { renderPlan, planEvents } from './views/plan.js';
import { renderLesson, lessonEvents } from './views/lesson.js';
import { renderHandbook, handbookEvents } from './views/handbook.js';
import { renderMistakes, mistakesEvents } from './views/mistakes.js';
import { renderSettings, settingsEvents } from './views/settings.js';

const main = document.getElementById('app');
const THEMES = ['auto', 'light', 'dark'];
const THEME_ICON = { auto: '◐', light: '☀', dark: '☾' };

function applyTheme() {
  const theme = store.state.settings.theme || 'auto';
  document.documentElement.dataset.theme = theme;
  const btn = document.getElementById('theme-toggle');
  btn.textContent = THEME_ICON[theme];
  btn.title = `Theme: ${theme} (click to change)`;
}

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function currentRoute() {
  const [, page = '', param] = location.hash.replace(/^#/, '').split('/');
  return { page, param };
}

function render() {
  const { page, param } = currentRoute();
  document.querySelectorAll('.nav a').forEach((a) => {
    const active = a.getAttribute('href') === `#/${page}`;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  switch (page) {
    case 'lesson': return renderLesson(main);
    case 'plan': return renderPlan(main);
    case 'handbook': return renderHandbook(main, param);
    case 'mistakes': return renderMistakes(main);
    case 'settings': return renderSettings(main);
    default: return renderDashboard(main);
  }
}

// Re-render the lesson page when loading/grading progresses (only if it is on screen).
engine.setChangeListener(() => {
  if (currentRoute().page === 'lesson') render();
});

// "Start" buttons exist on several pages (dashboard, plan, end of lesson).
main.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action="start"]');
  if (!btn || main.querySelector('.lesson')) return; // the lesson page handles its own
  const session = store.state.session;
  if (session && session.step !== 'end' && session.planId !== btn.dataset.id
      && !confirm('A lesson is in progress. Leave it and start this one?')) return;
  if (session && session.step !== 'end' && session.planId === btn.dataset.id) return navigate('#/lesson');
  try {
    engine.startItem(btn.dataset.id);
    navigate('#/lesson');
  } catch (err) {
    toast(err.message, 'error');
  }
});

/** Apply the imported lessons saved in the state (after import, removal, reset). */
function reloadLessons() {
  setImportedLessons(Object.values(store.state.customLessons));
}

lessonEvents(main, { navigate });
handbookEvents(main);
mistakesEvents(main, { rerender: render });
settingsEvents(main, { rerender: render, applyTheme, reloadLessons });
planEvents(main, { rerender: render, reloadLessons });

document.getElementById('theme-toggle').addEventListener('click', () => {
  const current = store.state.settings.theme || 'auto';
  store.update((s) => { s.settings.theme = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length]; });
  applyTheme();
  if (currentRoute().page === 'settings') render();
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

// Keep several open tabs consistent: reload state when another tab saves.
window.addEventListener('storage', (e) => {
  if (e.key === 'egs.state') {
    location.reload();
  }
});

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast(e.reason?.message || 'Unexpected error', 'error');
});

applyTheme();
mount(main, html`<p class="muted" aria-busy="true">Loading lessons…</p>`);
loadBuiltinLessons()
  .then((problems) => {
    if (problems.length) console.error('Some lessons could not be loaded:', problems);
    reloadLessons();
    render();
  })
  .catch((err) => {
    console.error(err);
    mount(main, html`<div class="card error-box" role="alert"><p><strong>The lessons could not be loaded.</strong></p>
      <p>Check your connection and reload the page.</p></div>`);
  });

// Offline support and "Add to Home screen" (only over https or localhost).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker not registered:', err));
}
