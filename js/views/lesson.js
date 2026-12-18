// Lesson / test page. Rendering only: all logic lives in lesson-engine.js.

import { html, mount, pct } from '../ui.js';
import { store } from '../store.js';
import { getPlanItem, planItemAfter, nextPlanItem } from '../core/curriculum.js';
import { score, wrongRules, CHOICE_TYPES } from '../core/grading.js';
import * as engine from '../lesson-engine.js';
import { renderSectionBody } from './section.js';

const LESSON_STEPS = [
  ['review', 'Review'], ['explanation', 'Explanation'], ['exercises', 'Exercises'],
  ['correction', 'Correction'], ['extra', 'Extra round'], ['end', 'End'],
];
const TEST_STEPS = [['exercises', 'Test'], ['correction', 'Correction'], ['extra', 'Extra round'], ['end', 'End']];
const STEP_ALIAS = { extraCorrection: 'extra' };

function stepper(session) {
  const steps = session.kind === 'lesson' ? LESSON_STEPS : TEST_STEPS;
  const current = STEP_ALIAS[session.step] || session.step;
  const index = steps.findIndex(([key]) => key === current);
  return html`
    <ol class="stepper" aria-label="Lesson steps">
      ${steps.map(([key, label], i) => html`
        <li class="${i < index ? 'done' : i === index ? 'current' : ''}" ${i === index ? 'aria-current="step"' : ''}>
          <span class="dot">${i < index ? '✓' : i + 1}</span><span class="label">${label}</span>
        </li>`)}
    </ol>`;
}

function loadingOrError(key, what) {
  const error = engine.loadError(key);
  if (error) {
    return html`
      <div class="card error-box" role="alert">
        <p><strong>Could not load ${what}.</strong></p>
        <p>${error}</p>
        <button class="btn" data-action="retry" data-key="${key}">Try again</button>
      </div>`;
  }
  return html`
    <div class="card loading" aria-busy="true">
      <div class="spinner" aria-hidden="true"></div>
      <p>Claude is preparing ${what}… This can take up to a minute.</p>
    </div>`;
}

// ---------- exercise items ----------

function sentenceWithGap(prompt, inner) {
  const [before, after] = prompt.split('___');
  return html`${before}${inner}${after}`;
}

function typeLabel(type) {
  return { gap_fill: 'Fill the gap', multiple_choice: 'Multiple choice', choose_form: 'Choose the correct form', correct_mistake: 'Correct the mistake' }[type];
}

function renderInput(setKey, item, answer) {
  const name = `${setKey}-${item.id}`;
  if (item.type === 'gap_fill') {
    const input = html`<input class="gap" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
      data-answer="${setKey}" data-item="${item.id}" value="${answer ?? ''}" aria-label="Answer for sentence ${item.id}">`;
    return html`<p class="sentence">${sentenceWithGap(item.prompt, input)} <span class="hint">(${item.verb_hint})</span></p>`;
  }
  if (CHOICE_TYPES.has(item.type)) {
    return html`
      <p class="sentence">${sentenceWithGap(item.prompt, html`<span class="blank">_____</span>`)}</p>
      <div class="options" role="radiogroup" aria-label="Options">
        ${item.options.map((opt) => html`
          <label class="option">
            <input type="radio" name="${name}" value="${opt}" data-answer="${setKey}" data-item="${item.id}" ${answer === opt ? 'checked' : ''}>
            <span>${opt}</span>
          </label>`)}
      </div>`;
  }
  // correct_mistake: edit the sentence
  return html`
    <p class="sentence wrong-sentence">${item.prompt}</p>
    <textarea rows="2" spellcheck="false" data-answer="${setKey}" data-item="${item.id}"
      aria-label="Corrected sentence">${answer ?? item.prompt}</textarea>`;
}

function renderItems(setKey, set) {
  return html`
    <ol class="exercise-list">
      ${set.items.map((item) => html`
        <li class="card exercise">
          <span class="type">${typeLabel(item.type)}</span>
          ${renderInput(setKey, item, set.answers[item.id])}
        </li>`)}
    </ol>`;
}

const VERDICT = {
  correct: ['✓', 'Correct'],
  typo: ['✓', 'Correct, with a typo'],
  wrong: ['✗', 'Wrong'],
};

function renderResults(set) {
  const items = new Map(set.items.map((i) => [i.id, i]));
  return html`
    ${set.note ? html`<p class="notice">${set.note}</p>` : ''}
    <ol class="results">
      ${set.results.map((r) => {
        const item = items.get(r.id);
        const [icon, label] = VERDICT[r.verdict];
        return html`
          <li class="card result ${r.verdict}">
            <div class="result-head"><span class="verdict" aria-label="${label}">${icon}</span>
              <span class="type">${typeLabel(item.type)} · ${r.ruleLabel}</span></div>
            <p class="sentence">${item.prompt}${item.verb_hint ? html` <span class="hint">(${item.verb_hint})</span>` : ''}</p>
            <p class="answer-line">
              <span class="label">Your answer</span> <span class="mine">${r.userAnswer || '(no answer)'}</span>
              ${r.verdict !== 'correct' ? html`<span class="arrow" aria-hidden="true">→</span>
                <span class="label">Correct</span> <span class="answer-correct">${r.correctAnswer}</span>` : ''}
            </p>
            ${r.verdict === 'typo' ? html`<p class="typo-note">Typo: ${r.typoNote}</p>` : ''}
            <p class="why"><strong>Why:</strong> ${r.why}</p>
            <p class="why-it" lang="it">${r.whyIt}</p>
            <p class="translation" lang="it">🇮🇹 ${item.translation_it}</p>
          </li>`;
      })}
    </ol>`;
}

function scoreBadge(results) {
  const { right, total } = score(results);
  return html`<p class="score-line"><strong>${right}/${total}</strong> (${pct(right, total)}%)</p>`;
}

// ---------- steps ----------

function reviewStep(session) {
  const set = session.review;
  if (!set) return loadingOrError('review', 'your review sentences');
  if (!set.results) {
    return html`
      <h3>Review</h3>
      <p class="muted">Three sentences on the previous lesson and on your recurring mistakes.</p>
      ${renderItems('review', set)}
      ${engine.isLoading('grade-review') ? html`<p class="muted" aria-busy="true">Checking…</p>` : ''}
      <div class="actions"><button class="btn primary" data-action="check" data-set="review">Check answers</button></div>`;
  }
  return html`
    <h3>Review: results</h3>
    ${scoreBadge(set.results)}
    ${renderResults(set)}
    <div class="actions"><button class="btn primary" data-action="goto" data-step="explanation">Continue to the explanation</button></div>`;
}

function explanationStep(session) {
  const cached = store.state.lessonCache[session.planId];
  if (!cached) return loadingOrError('explanation', 'the explanation');
  return html`
    ${session.reviewSkipped ? html`<p class="muted">No review today: this is your first lesson.</p>` : ''}
    <article class="card explanation">
      <h3>${cached.explanation.title}</h3>
      ${renderSectionBody(cached.explanation)}
    </article>
    <div class="actions"><button class="btn primary" data-action="goto" data-step="exercises">Start the exercises</button></div>`;
}

function exercisesStep(session) {
  const set = session.main;
  const what = session.kind === 'test' ? 'your review test (20 sentences)' : 'your exercises';
  if (!set) return loadingOrError('main', what);
  const checking = engine.isLoading('grade-main');
  return html`
    <h3>${session.kind === 'test' ? 'Review test' : 'Exercises'}</h3>
    <p class="muted">${set.items.length} sentences. Small spelling mistakes are accepted but flagged.</p>
    ${renderItems('main', set)}
    ${checking ? html`<p class="muted" aria-busy="true">Claude is checking your answers…</p>` : ''}
    <div class="actions"><button class="btn primary" data-action="check" data-set="main" ${checking ? 'disabled' : ''}>Submit answers</button></div>`;
}

function correctionStep(session) {
  const rules = wrongRules(session.main.results);
  return html`
    <h3>Correction</h3>
    ${scoreBadge(session.main.results)}
    ${renderResults(session.main)}
    <div class="actions">
      ${rules.length
        ? html`<p>You made mistakes on ${rules.length} rule(s): ${rules.map((r) => r.label).join(', ')}.</p>
               <button class="btn primary" data-action="goto" data-step="extra">Extra round: 5 sentences on these rules</button>
               <button class="btn" data-action="finish">Skip and finish</button>`
        : html`<p>No mistakes: no extra round needed.</p><button class="btn primary" data-action="finish">Finish</button>`}
    </div>`;
}

function extraStep(session) {
  const set = session.extra;
  if (!set) return loadingOrError('extra', 'your extra round');
  if (session.step === 'extra') {
    const checking = engine.isLoading('grade-extra');
    return html`
      <h3>Extra round</h3>
      <p class="muted">Five new sentences only on the rules you got wrong.</p>
      ${renderItems('extra', set)}
      ${checking ? html`<p class="muted" aria-busy="true">Claude is checking your answers…</p>` : ''}
      <div class="actions"><button class="btn primary" data-action="check" data-set="extra" ${checking ? 'disabled' : ''}>Submit answers</button></div>`;
  }
  return html`
    <h3>Extra round: correction</h3>
    ${scoreBadge(set.results)}
    ${renderResults(set)}
    <div class="actions"><button class="btn primary" data-action="finish">Finish</button></div>`;
}

function endStep(session) {
  const { main, extra, review } = session.summary;
  const after = planItemAfter(session.planId);
  const next = after || nextPlanItem(Object.keys(store.state.progress.completed));
  const label = session.kind === 'test' ? 'Test' : 'Lesson';
  return html`
    <div class="card end">
      <h3>${label} complete</h3>
      <p class="big-score">${main.right}/${main.total} <span>(${pct(main.right, main.total)}%)</span></p>
      <ul class="end-stats">
        ${review ? html`<li>Review: ${review.right}/${review.total}</li>` : ''}
        ${extra ? html`<li>Extra round: ${extra.right}/${extra.total}</li>` : ''}
      </ul>
      <h4>Added to your handbook</h4>
      ${session.handbookChanges.length
        ? html`<ul>${session.handbookChanges.map((c) => html`<li>${c.action === 'created' ? 'New section' : 'Expanded'}: <a href="#/handbook/${c.id}">${c.title}</a></li>`)}</ul>`
        : html`<p class="muted">Nothing new this time.</p>`}
      <div class="actions">
        ${next ? html`<button class="btn primary" data-action="start" data-id="${next.id}">Next: ${next.title}</button>` : html`<p>You have completed the whole plan. Well done!</p>`}
        <button class="btn" data-action="change-topic">Change topic</button>
      </div>
    </div>`;
}

export function renderLesson(container) {
  const session = store.state.session;
  if (!session) {
    location.hash = '#/';
    return;
  }
  const item = getPlanItem(session.planId);
  engine.ensureData();
  const body = {
    review: reviewStep,
    explanation: explanationStep,
    exercises: exercisesStep,
    correction: correctionStep,
    extra: extraStep,
    extraCorrection: extraStep,
    end: endStep,
  }[session.step](session);

  mount(container, html`
    <section class="lesson">
      <header class="lesson-head">
        <p class="eyebrow">${item.kind === 'test' ? item.group : `Lesson ${item.number} · ${item.group}`}</p>
        <h2>${item.title}</h2>
        ${stepper(session)}
      </header>
      ${body}
      ${session.step !== 'end' ? html`<p class="leave"><button class="link" data-action="abandon">Leave this lesson</button></p>` : ''}
    </section>`);
}

/** Event handlers for the lesson page (delegated on the main container). */
export function lessonEvents(container, { navigate }) {
  const onAnswer = (e) => {
    const el = e.target.closest('[data-answer]');
    if (el && (el.type !== 'radio' || el.checked)) engine.setAnswer(el.dataset.answer, el.dataset.item, el.value);
  };
  container.addEventListener('input', onAnswer);
  container.addEventListener('change', onAnswer);
  container.addEventListener('keydown', (e) => {
    // Enter in a gap moves to the next gap instead of doing nothing
    if (e.key === 'Enter' && e.target.matches('input.gap')) {
      e.preventDefault();
      const inputs = [...container.querySelectorAll('input.gap, textarea[data-answer]')];
      inputs[inputs.indexOf(e.target) + 1]?.focus();
    }
  });
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || !container.querySelector('.lesson')) return;
    const { action } = btn.dataset;
    if (action === 'check') {
      const set = store.state.session[btn.dataset.set];
      // correct_mistake boxes are pre-filled with the sentence, so they always have an answer
      const missing = set.items.filter((i) => i.type !== 'correct_mistake' && !String(set.answers[i.id] ?? '').trim()).length;
      if (missing && !confirm(`${missing} sentence(s) without an answer. Submit anyway?`)) return;
      engine.submitSet(btn.dataset.set);
    } else if (action === 'goto') {
      engine.goTo(btn.dataset.step);
      window.scrollTo(0, 0);
    } else if (action === 'retry') {
      engine.retry(btn.dataset.key);
    } else if (action === 'finish') {
      engine.finish();
      window.scrollTo(0, 0);
    } else if (action === 'start') {
      engine.startItem(btn.dataset.id);
      navigate('#/lesson');
    } else if (action === 'change-topic') {
      engine.abandon();
      navigate('#/plan');
    } else if (action === 'abandon') {
      if (confirm('Leave this lesson? Your answers in this lesson will be lost (mistakes already corrected stay in the tracker).')) {
        engine.abandon();
        navigate('#/');
      }
    }
  });
}
