// End-to-end test in a real (headless) browser, with the app in demo mode (no API calls).
// Requires Playwright:  npm install --no-save playwright && npx playwright install chromium
// Run:                  npm run test:e2e        (screenshots are saved in test/e2e/screenshots)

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

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  page.on('dialog', (d) => d.accept()); // confirm() prompts: always accept

  log('Dashboard on first visit');
  await page.goto(BASE);
  await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
  assert.match(await page.locator('.next').innerText(), /Lesson 1: Present simple vs present continuous/);
  assert.match(await page.locator('.dashboard .notice').innerText(), /API key/);
  await page.screenshot({ path: path.join(shots, '01-dashboard-empty.png'), fullPage: true });

  log('Without a key, starting a lesson shows a clear error; then turn on demo mode');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.locator('.error-box', { hasText: 'No Claude API key' }).waitFor();
  await page.getByRole('button', { name: 'Leave this lesson' }).click();
  await page.locator('.nav').getByRole('link', { name: 'Settings' }).click();
  await page.locator('#demo-toggle').check();
  await page.locator('#api-status', { hasText: 'Demo mode is on' }).waitFor();
  await page.locator('.nav').getByRole('link', { name: 'Dashboard' }).click();
  await page.locator('.dashboard').waitFor();
  assert.equal(await page.locator('.dashboard .notice').count(), 0);

  log('Start lesson 1: no review (first lesson), explanation shown');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.locator('.explanation').waitFor();
  assert.match(await page.locator('.lesson').innerText(), /No review today/);
  assert.equal(await page.locator('.explanation table').count(), 1);
  await page.screenshot({ path: path.join(shots, '02-explanation.png'), fullPage: true });

  log('Exercises: answer 10 sentences (one typo, three mistakes)');
  await page.getByRole('button', { name: 'Start the exercises' }).click();
  await page.locator('.exercise').first().waitFor();
  assert.equal(await page.locator('.exercise').count(), 10);
  const ex = (n) => page.locator('.exercise').nth(n - 1);
  await ex(1).locator('input.gap').fill('shiped'); // typo
  await ex(2).locator('input.gap').fill("hasn't received");
  await ex(3).locator('input.gap').fill('work'); // wrong (present simple)
  await ex(4).getByText('an', { exact: true }).click(); // wrong (uncountable)
  await ex(5).getByText('hearing', { exact: true }).click();
  await ex(6).getByText('was carried out', { exact: true }).click();
  await ex(7).getByText('has', { exact: true }).click();
  await ex(8).locator('textarea').fill('Yesterday the customer told us that they would send the drawing the following day.');
  // ex 9 left unchanged → wrong
  await ex(10).locator('textarea').fill('If the adhesive is stored above 30 °C, its shelf life decreases.');

  log('Reload keeps the answers (session saved in localStorage)');
  await page.reload();
  await page.locator('.exercise').first().waitFor();
  assert.equal(await ex(1).locator('input.gap').inputValue(), 'shiped');

  await page.getByRole('button', { name: 'Submit answers' }).click();
  await page.locator('.result').first().waitFor();
  log('Correction: 7/10, typo flagged, why + translation shown');
  assert.match(await page.locator('.score-line').innerText(), /7\/10/);
  assert.equal(await page.locator('.result.typo').count(), 1);
  assert.equal(await page.locator('.result.wrong').count(), 3);
  assert.match(await page.locator('.result.typo .typo-note').innerText(), /shiped.*shipped/);
  assert.ok((await page.locator('.result .why-it').count()) === 10);
  await page.screenshot({ path: path.join(shots, '03-correction.png'), fullPage: true });

  log('Extra round on the wrong rules');
  await page.getByRole('button', { name: /Extra round/ }).click();
  await page.locator('.exercise').first().waitFor();
  assert.equal(await page.locator('.exercise').count(), 5);
  const cm = page.locator('.exercise', { hasText: 'informations' });
  await cm.locator('textarea').fill('We need more informations about the temperature.'); // reveals a gap → handbook
  await page.getByRole('button', { name: 'Submit answers' }).click();
  await page.locator('.result').first().waitFor();
  await page.getByRole('button', { name: 'Finish' }).click();

  log('End screen: score and handbook additions');
  await page.locator('.end').waitFor();
  const endText = await page.locator('.end').innerText();
  assert.match(endText, /7\/10/);
  assert.match(endText, /New section: Present simple vs present continuous/);
  assert.match(endText, /New section: Uncountable nouns/);
  await page.screenshot({ path: path.join(shots, '04-end.png'), fullPage: true });

  log('Next lesson: lesson 2 starts with a 3-sentence review');
  await page.getByRole('button', { name: /Next: State verbs/ }).click();
  await page.locator('.exercise').first().waitFor();
  assert.equal(await page.locator('.exercise').count(), 3);
  assert.match(await page.locator('.lesson h3').first().innerText(), /Review/);

  log('Dashboard: in progress, last score, recurring mistakes');
  await page.locator('.nav').getByRole('link', { name: 'Dashboard' }).click();
  await page.locator('.dashboard').waitFor();
  const dash = await page.locator('.dashboard').innerText();
  assert.match(dash, /In progress/i);
  assert.match(dash, /1\/30/);
  assert.match(dash, /7\/10/);
  assert.match(dash, /present perfect with for \/ since/);
  await page.screenshot({ path: path.join(shots, '05-dashboard.png'), fullPage: true });

  log('Mistake tracker shows the recurring rule');
  await page.locator('.nav').getByRole('link', { name: 'Mistakes' }).click();
  await page.locator('.mistakes').waitFor();
  assert.ok((await page.locator('.rule .badge.recurring').count()) >= 1);

  log('Handbook: index, search, sections');
  await page.locator('.nav').getByRole('link', { name: 'Handbook' }).click();
  await page.locator('.hb-section').first().waitFor();
  assert.equal(await page.locator('.hb-section').count(), 2);
  await page.locator('#hb-search').fill('zzzz-no-match');
  assert.equal(await page.locator('.hb-section').count(), 0);
  await page.locator('#hb-search').fill('informations');
  assert.equal(await page.locator('.hb-section').count(), 1);
  await page.locator('#hb-search').fill('');
  await page.screenshot({ path: path.join(shots, '06-handbook.png'), fullPage: true });

  log('Plan page lists 33 items and the first one is done');
  await page.locator('.nav').getByRole('link', { name: 'Plan' }).click();
  await page.locator('.plan-item').first().waitFor();
  assert.equal(await page.locator('.plan-item').count(), 33);
  assert.match(await page.locator('.plan-item').first().innerText(), /Done · best 70%/);

  log('Settings: API key is never exported; export → reset → import restores data');
  await page.locator('.nav').getByRole('link', { name: 'Settings' }).click();
  await page.locator('#api-status').filter({ hasText: 'Demo mode' }).waitFor();
  await page.locator('#api-key').fill('sk-ant-secret-test');
  await page.getByRole('button', { name: 'Save key' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON' }).click()]);
  const exportPath = path.join(shots, 'export.json');
  await download.saveAs(exportPath);
  const exported = await readFile(exportPath, 'utf8');
  assert.ok(!exported.includes('sk-ant-secret-test'));
  assert.equal(JSON.parse(exported).format, 'english-grammar-study');
  await page.getByRole('button', { name: 'Delete all data' }).click();
  await page.locator('.nav').getByRole('link', { name: 'Dashboard' }).click();
  await page.locator('.dashboard').waitFor();
  assert.match(await page.locator('.dashboard').innerText(), /0\/30/);
  await page.locator('.nav').getByRole('link', { name: 'Settings' }).click();
  await page.locator('#import-file').setInputFiles(exportPath);
  await page.locator('.toast', { hasText: 'Data imported' }).waitFor();
  await page.locator('.nav').getByRole('link', { name: 'Dashboard' }).click();
  await page.locator('.dashboard').waitFor();
  assert.match(await page.locator('.dashboard').innerText(), /1\/30/);

  log('Dark mode');
  await page.locator('.nav').getByRole('link', { name: 'Settings' }).click();
  await page.locator('#theme-select').selectOption('dark');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(bg, 'rgb(17, 21, 28)');
  await page.locator('.nav').getByRole('link', { name: 'Handbook' }).click();
  await page.screenshot({ path: path.join(shots, '07-handbook-dark.png'), fullPage: false });

  log('Mobile layout (375 px): no horizontal scroll');
  const mobile = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true });
  const m = await mobile.newPage();
  m.on('pageerror', (e) => consoleErrors.push(e.message));
  await m.goto(BASE);
  await m.evaluate((data) => localStorage.setItem('egs.state', JSON.stringify(JSON.parse(data).data)), exported);
  await m.reload(); // load the state just written
  for (const [hash, name] of [['#/', '08-mobile-dashboard'], ['#/handbook', '09-mobile-handbook'], ['#/plan', '10-mobile-plan']]) {
    await m.evaluate((h) => { location.hash = h; }, hash);
    await m.locator('main h2').first().waitFor();
    await m.waitForTimeout(100);
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${hash} overflows by ${overflow}px`);
    await m.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
  }
  await m.evaluate(() => { location.hash = '#/lesson'; });
  await m.locator('.exercise').first().waitFor();
  assert.ok((await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, 'lesson overflows');
  await m.screenshot({ path: path.join(shots, '11-mobile-lesson.png'), fullPage: true });

  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join(' | ')}`);
  console.log('\nE2E OK');
} catch (err) {
  console.error(`\nE2E FAILED at step: ${step}\n`, err);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
