// End-to-end test in a real (headless) browser with the built-in lessons.
// Requires Playwright:  npm install --no-save playwright && npx playwright install chromium
// Run:                  npm run test:e2e        (screenshots are saved in test/e2e/screenshots)
// Optional env vars:    PLAYWRIGHT_MODULE (path to an installed playwright), CHROME_PATH (browser binary)

import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const shots = path.join(here, 'screenshots');
const PORT = 3456;
const BASE = `http://localhost:${PORT}`;

let chromium;
try {
  ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'));
} catch {
  console.error('Playwright is not installed. Run: npm install --no-save playwright && npx playwright install chromium');
  process.exit(2);
}

await mkdir(shots, { recursive: true });
const server = spawn(process.execPath, ['scripts/serve.js'], { cwd: root, env: { ...process.env, PORT: String(PORT) } });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('running at') && resolve());
  server.on('exit', (code) => reject(new Error(`server exited ${code}`)));
});

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const consoleErrors = [];
let step = '';
const log = (msg) => { step = msg; console.log(`• ${msg}`); };

/** The exercises are chosen at random, so read them from the saved session. */
const sessionSet = (page, setKey) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem('egs.state')).session[k].items, setKey);

/** Swap two letters in the middle of the longest word: a typo at distance 1. */
function makeTypo(answer) {
  const words = answer.split(' ');
  const i = words.reduce((best, w, j) => (w.length > words[best].length ? j : best), 0);
  const w = words[i];
  if (w.length < 6 || !/^[a-z]+$/i.test(w)) return null;
  const k = Math.floor(w.length / 2);
  if (w[k] === w[k - 1]) return null;
  words[i] = w.slice(0, k - 1) + w[k] + w[k - 1] + w.slice(k + 1);
  return words.join(' ');
}

/**
 * Answers every exercise of a set: the items whose index is in `wrong` get a wrong answer,
 * the first suitable gap fill (if `typo`) gets a typo, all the others get the right answer.
 * Returns how many typos were made.
 */
async function answerSet(page, setKey, { wrong = [], typo = false } = {}) {
  const items = await sessionSet(page, setKey);
  let typos = 0;
  for (const [i, item] of items.entries()) {
    const sel = `[data-answer="${setKey}"][data-item="${item.id}"]`;
    const isWrong = wrong.includes(i);
    if (item.type === 'gap_fill') {
      let value = isWrong ? 'zzz' : item.answers[0];
      if (!isWrong && typo && !typos) {
        const t = makeTypo(item.answers[0]);
        if (t) { value = t; typos++; }
      }
      await page.locator(`input${sel}`).fill(value);
    } else if (item.type === 'correct_mistake') {
      await page.locator(`textarea${sel}`).fill(isWrong ? item.prompt : item.answers[0]);
    } else {
      const value = isWrong ? item.options.find((o) => !item.answers.includes(o)) : item.answers[0];
      await page.evaluate(({ s, v }) => {
        [...document.querySelectorAll(`input[type=radio]${s}`)].find((r) => r.value === v).click();
      }, { s: sel, v: value });
    }
  }
  return typos;
}

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  page.on('dialog', (d) => d.accept()); // confirm() prompts: always accept
  const nav = (name) => page.locator('.nav').getByRole('link', { name }).click();

  log('Dashboard on first visit: lessons loaded, lesson 1 is next');
  await page.goto(BASE);
  await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
  assert.match(await page.locator('.next').innerText(), /Lesson 1: Present simple vs present continuous/);
  assert.match(await page.locator('.dashboard').innerText(), /0\/30/);
  await page.screenshot({ path: path.join(shots, '01-dashboard-empty.png'), fullPage: true });

  log('Start lesson 1: no review (first lesson), explanation shown');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.locator('.explanation').waitFor();
  assert.match(await page.locator('.lesson').innerText(), /No review today/);
  assert.equal(await page.locator('.explanation table').count(), 1);
  await page.screenshot({ path: path.join(shots, '02-explanation.png'), fullPage: true });

  log('Exercises: 10 sentences, answer with 3 mistakes and 1 typo');
  await page.getByRole('button', { name: 'Start the exercises' }).click();
  await page.locator('.exercise').first().waitFor();
  assert.equal(await page.locator('.exercise').count(), 10);
  const items = await sessionSet(page, 'main');
  assert.equal(new Set(items.map((i) => i.type)).size, 4, 'all four exercise types');
  const typos = await answerSet(page, 'main', { wrong: [1, 4, 7], typo: true });

  log('Reload keeps the answers (session saved in localStorage)');
  const firstGap = items.find((i) => i.type === 'gap_fill');
  const before = await page.locator(`input[data-item="${firstGap.id}"]`).inputValue();
  await page.reload();
  await page.locator('.exercise').first().waitFor();
  assert.equal(await page.locator(`input[data-item="${firstGap.id}"]`).inputValue(), before);

  await page.getByRole('button', { name: 'Submit answers' }).click();
  await page.locator('.result').first().waitFor();
  log(`Correction: 7/10, ${typos} typo flagged, why + translation shown`);
  assert.match(await page.locator('.score-line').innerText(), /7\/10/);
  assert.equal(await page.locator('.result.wrong').count(), 3);
  assert.equal(await page.locator('.result.typo').count(), typos);
  if (typos) assert.match(await page.locator('.result.typo .typo-note').innerText(), /→|instead|should/i);
  assert.equal(await page.locator('.result .why-it').count(), 10);
  assert.equal(await page.locator('.result .translation').count(), 10);
  await page.screenshot({ path: path.join(shots, '03-correction.png'), fullPage: true });

  log('Extra round: 5 sentences on the wrong rules, all answered correctly');
  await page.getByRole('button', { name: /Extra round/ }).click();
  await page.locator('.exercise').first().waitFor();
  assert.equal(await page.locator('.exercise').count(), 5);
  await answerSet(page, 'extra');
  await page.getByRole('button', { name: 'Submit answers' }).click();
  await page.locator('.result').first().waitFor();
  assert.equal(await page.locator('.result.wrong').count(), 0);
  await page.getByRole('button', { name: 'Finish' }).click();

  log('End screen: score and handbook additions');
  await page.locator('.end').waitFor();
  const endText = await page.locator('.end').innerText();
  assert.match(endText, /7\/10/);
  assert.match(endText, /Present simple vs present continuous/);
  await page.screenshot({ path: path.join(shots, '04-end.png'), fullPage: true });

  log('Next lesson: lesson 2 starts with a 3-sentence review');
  await page.getByRole('button', { name: /Next: State verbs/ }).click();
  await page.locator('.exercise').first().waitFor();
  assert.equal(await page.locator('.exercise').count(), 3);
  assert.match(await page.locator('.lesson h3').first().innerText(), /Review/);

  log('Dashboard: in progress, 1/30, last score');
  await nav('Dashboard');
  await page.locator('.dashboard').waitFor();
  const dash = await page.locator('.dashboard').innerText();
  assert.match(dash, /In progress/i);
  assert.match(dash, /1\/30/);
  assert.match(dash, /7\/10/);
  await page.screenshot({ path: path.join(shots, '05-dashboard.png'), fullPage: true });

  log('Mistake tracker lists the rules of the 3 mistakes');
  await nav('Mistakes');
  await page.locator('.mistakes').waitFor();
  assert.ok((await page.locator('.rule').count()) >= 1);

  log('Handbook: section for lesson 1, search');
  await nav('Handbook');
  await page.locator('.hb-section').first().waitFor();
  const sections = await page.locator('.hb-section').count();
  assert.ok(sections >= 1);
  await page.locator('#hb-search').fill('zzzz-no-match');
  assert.equal(await page.locator('.hb-section').count(), 0);
  await page.locator('#hb-search').fill('at the moment');
  assert.ok((await page.locator('.hb-section').count()) >= 1);
  await page.locator('#hb-search').fill('');
  await page.screenshot({ path: path.join(shots, '06-handbook.png'), fullPage: true });

  log('Plan page: 33 items, lesson 1 done; import the template lesson, then remove it');
  await nav('Plan');
  await page.locator('.plan-item').first().waitFor();
  assert.equal(await page.locator('.plan-item').count(), 33);
  assert.match(await page.locator('.plan-item').first().innerText(), /Done · best 70%/);
  await page.locator('#lesson-file').setInputFiles(path.join(root, 'public', 'lessons', 'TEMPLATE.json'));
  await page.locator('.toast', { hasText: 'Imported' }).waitFor();
  await page.locator('.plan-item').nth(33).waitFor();
  assert.equal(await page.locator('.plan-item').count(), 34);
  assert.match(await page.locator('.plan-item').last().innerText(), /Make vs do/);
  await page.screenshot({ path: path.join(shots, '07-plan-imported.png'), fullPage: true });
  await page.locator('.plan-item').last().getByRole('button', { name: /Start|Redo/ }).click();
  await page.locator('.lesson-head', { hasText: 'Make vs do' }).waitFor(); // starts with the review
  await page.getByRole('button', { name: 'Leave this lesson' }).click();
  await nav('Plan');
  await page.locator('.plan-item').first().waitFor();
  await page.getByRole('button', { name: /Remove Make vs do/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('.plan-item').length === 33);

  log('A broken lesson file gives a readable error');
  await page.locator('#lesson-file').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"grammarlab-lesson"}') });
  await page.locator('.toast', { hasText: 'Import failed' }).waitFor();
  assert.equal(await page.locator('.plan-item').count(), 33);

  log('Settings: export → delete → import restores the data');
  await nav('Settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export my data' }).click()]);
  const exportPath = path.join(shots, 'export.json');
  await download.saveAs(exportPath);
  const exported = await readFile(exportPath, 'utf8');
  assert.equal(JSON.parse(exported).format, 'english-grammar-study');
  await page.getByRole('button', { name: 'Delete all my data' }).click();
  await nav('Dashboard');
  await page.locator('.dashboard').waitFor();
  assert.match(await page.locator('.dashboard').innerText(), /0\/30/);
  await nav('Settings');
  await page.locator('#import-file').setInputFiles(exportPath);
  await page.locator('.toast', { hasText: 'Data imported' }).waitFor();
  await nav('Dashboard');
  await page.locator('.dashboard').waitFor();
  assert.match(await page.locator('.dashboard').innerText(), /1\/30/);

  log('Dark mode');
  await nav('Settings');
  await page.locator('#theme-select').selectOption('dark');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.match(bg, /^rgba?\(7, 19, 15/); // dark pastel-green background
  await nav('Handbook');
  await page.screenshot({ path: path.join(shots, '08-handbook-dark.png'), fullPage: false });

  log('Mobile layout (375 px): no horizontal scroll');
  const mobile = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true });
  const m = await mobile.newPage();
  m.on('pageerror', (e) => consoleErrors.push(e.message));
  await m.goto(BASE);
  await m.evaluate((data) => localStorage.setItem('egs.state', JSON.stringify(JSON.parse(data).data)), exported);
  await m.reload(); // load the state just written
  for (const [hash, name] of [['#/', '09-mobile-dashboard'], ['#/handbook', '10-mobile-handbook'], ['#/plan', '11-mobile-plan']]) {
    await m.evaluate((h) => { location.hash = h; }, hash);
    await m.locator('main h2').first().waitFor();
    await m.waitForTimeout(100);
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${hash} overflows by ${overflow}px`);
    await m.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
  }
  await m.locator('.plan-item').nth(1).getByRole('button', { name: /Start|Resume|Redo/ }).click();
  await m.locator('section.lesson').waitFor();
  await m.waitForTimeout(100);
  assert.ok((await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, 'lesson overflows');
  await m.screenshot({ path: path.join(shots, '12-mobile-lesson.png'), fullPage: true });

  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join(' | ')}`);
  console.log('\nE2E OK');
} catch (err) {
  console.error(`\nE2E FAILED at step: ${step}\n`, err);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
