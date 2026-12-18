// Renders a grammar explanation. Used by the lesson (explanation step) and by the handbook,
// which stores sections with the same fields.

import { html } from '../ui.js';

const paragraphs = (list) => (list || []).map((p) => html`<p>${p}</p>`);

export function renderSectionBody(s) {
  return html`
    ${s.summary ? html`<p class="summary">${s.summary}</p>` : ''}
    ${s.rule?.length ? html`<h4>The rule</h4>${paragraphs(s.rule)}` : ''}
    ${s.why?.length ? html`<h4>Why it works this way</h4>${paragraphs(s.why)}` : ''}
    ${s.table?.headers?.length ? html`
      <div class="table-wrap">
        <table>
          ${s.table.caption ? html`<caption>${s.table.caption}</caption>` : ''}
          <thead><tr>${s.table.headers.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
          <tbody>${s.table.rows.map((row) => html`<tr>${row.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody>
        </table>
      </div>` : ''}
    ${s.examples?.length ? html`
      <h4>Examples</h4>
      <ul class="examples">
        ${s.examples.map((e) => html`
          <li>
            <span class="en">${e.en}</span>
            <span class="it" lang="it">${e.it}</span>
            ${e.note ? html`<span class="note">${e.note}</span>` : ''}
          </li>`)}
      </ul>` : ''}
    ${s.italian_mistakes?.length ? html`
      <h4>Typical mistakes for Italian speakers</h4>
      <ul class="mistakes-list">
        ${s.italian_mistakes.map((m) => html`
          <li>
            <span class="wrong"><s>${m.wrong}</s></span>
            <span class="right">${m.right}</span>
            <span class="note">${m.why}</span>
          </li>`)}
      </ul>` : ''}
    ${s.false_friends?.length ? html`
      <h4>False friends</h4>
      <ul class="false-friends">
        ${s.false_friends.map((f) => html`
          <li><strong>${f.word}</strong> ≠ <span lang="it">${f.looks_like_it}</span>
            → <span lang="it">${f.actually_means_it}</span>${f.note ? html` <span class="note">${f.note}</span>` : ''}</li>`)}
      </ul>` : ''}
    ${s.exceptions?.length ? html`<h4>Exceptions</h4><ul>${s.exceptions.map((x) => html`<li>${x}</li>`)}</ul>` : ''}
    ${s.vocabulary?.length ? html`
      <h4>Vocabulary</h4>
      <dl class="vocab">${s.vocabulary.map((v) => html`<div><dt>${v.en}</dt><dd lang="it">${v.it}</dd></div>`)}</dl>` : ''}
  `;
}
