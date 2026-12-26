// autopilot-run-probe.mjs: a whole job in the real app, with a scripted model.
// It does the job; it shows itself; it asks before a delete and takes no for
// an answer; Escape stops it; a hand on the app takes over and hands back.
//
// Usage: npm run probes -- autopilot-run

import path from 'node:path';
import fs from 'node:fs/promises';
import { launchApp, setToolEnabled, screenshot, PROJECT_ROOT } from './scene.mjs';
import { auditWorkspace, stubNativeDialogs } from './audit-screens.mjs';
import { installModel } from './probe-model.mjs';

const { appRoot } = await auditWorkspace('run');
const { app, page } = await launchApp(appRoot);
const shots = path.join(PROJECT_ROOT, 'test-results/autopilot-run-probe/shots'); await fs.mkdir(shots, { recursive: true });
const shot = (n) => screenshot(app, page, path.join(shots, `${n}.png`), { keepFocus: true });
const check = (name, ok, detail = '') => { console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? `  (${String(detail).replace(/\s+/g, ' ')})` : ''}`); if (!ok) process.exitCode = 1; };
const wait = (ms) => page.waitForTimeout(ms);

/** The script: for each choice, [action, name of the control (a pattern), text]; the numbers are found on the screen it was sent. */
let script = [], slow = 0;
const reply = async (messages) => {
  const ask = messages.at(-1).content;
  if (/Is it finished\?$/.test(ask)) return JSON.stringify({ proof: 'x', finished: true, missing: '' });
  if (slow) await new Promise((r) => setTimeout(r, slow));
  const [action, name, text = '', thought = ''] = script.shift() ?? ['stuck', null, 'the script ended'];
  const n = name ? ask.split('THE SCREEN NOW')[1].match(new RegExp(`\\[(\\d+)\\] [^"\\n]*"${name}`, 'i'))?.[1] : '';
  return JSON.stringify({ thought: thought || `${action} ${name ?? ''}`, action, target: n ?? '', text });
};
const start = (job) => page.evaluate((job) => { window.__job = window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('autopilot.doJob', job).then((r) => (window.__done = r)); window.__done = null; }, job);
const finished = async (ms = 30_000) => { await page.waitForFunction(() => !!window.__done, null, { timeout: ms }); return page.evaluate(() => window.__done); };
const bar = () => page.evaluate(() => document.querySelector('.ap-bar')?.innerText.replace(/\s+/g, ' ') ?? null);
const until = (re, ms = 10_000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('.ap-bar')?.innerText ?? ''), re, { timeout: ms }).then(() => true, () => false);
let r;
try {
  await stubNativeDialogs(app); await setToolEnabled(page, 'parallx.autopilot', true); await wait(1500);
  await installModel(page, reply);

  slow = 700; script = [['click', 'Planner"', '', 'Opening the Planner'], ['click', 'Tasks"', '', 'Going to your tasks'], ['click', 'New Task"', '', 'Starting a new task'], ['type', 'Title"', 'Call the dentist', 'Writing the title'], ['click', 'Create Task"', '', 'Saving it'], ['done', null, 'Call the dentist']];
  await start('Add a task called "Call the dentist"');
  check('it says what it is doing, with Take Over and Stop', await until('Opening the Planner') && /Take Over/.test(await bar()) && /Stop/.test(await bar()), await bar()); await shot('1-working');
  await until('Writing the title'); await shot('2-typing');
  r = await finished(); await wait(500); await shot('3-done');
  check('the job is done: the task is in the list', r.ok && await page.evaluate(() => /Call the dentist/.test(document.querySelector('[data-part-id*=editor]')?.innerText ?? '')), JSON.stringify(r).slice(0, 300));
  check('it leaves nothing behind on the screen', await page.evaluate(() => !document.querySelector('[data-autopilot]')));

  slow = 0; const files = () => page.evaluate(() => [...document.querySelectorAll('[role=treeitem]')].some((n) => /alpha\.md/.test(n.textContent)));
  script = [['click', 'Explorer"'], ['right-click', 'alpha\\.md"'], ['click', 'Delete', '', 'Deleting alpha.md'], ['stuck', null, 'you said no']];
  await start('Delete alpha.md'); const asked = await until('Click "Delete'); await wait(300); await shot('4-asks');
  check('it asks before a delete, and waits', asked && await files(), await bar());
  await page.locator('.ap-bar button', { hasText: 'No' }).click({ timeout: 4_000 }); r = await finished(); check('no means no', !r.ok && await files() && r.steps.some((s) => s.came === 'the person said no'), JSON.stringify(r.steps).slice(0, 400));
  await page.keyboard.press('Escape');

  slow = 1500; script = [['click', 'Canvas"'], ['click', 'Dashboard"'], ['click', 'Worksheets"']];
  await start('Look around'); await until('Canvas'); await page.keyboard.press('Escape'); r = await finished(5_000); check('Escape stops it at once', r.stopped === true, JSON.stringify(r).slice(0, 200));

  slow = 900; script = [['click', 'Canvas"'], ['click', 'Dashboard"'], ['done', null, 'Dashboard']];
  await start('Open the Dashboard'); await until('Canvas'); await wait(400);
  const spot = await page.evaluate(() => { const e = document.querySelector('.editor-watermark, .home, [data-part-id*=editor]').getBoundingClientRect(); return { x: e.right - 60, y: e.bottom - 160 }; });
  await page.mouse.click(spot.x, spot.y); const waits = await until('You have the app'); await wait(300); await shot('5-taken-over'); const n0 = script.length; await wait(1800);
  check('a hand on the app takes over, and it waits', waits && script.length >= n0 - 1 && await page.evaluate(() => !window.__done), await bar());
  await page.locator('.ap-bar button', { hasText: 'Hand Back' }).click(); r = await finished(); check('Hand Back lets it go on and finish', r.ok, JSON.stringify(r).slice(0, 200));
} catch (e) { check('the run', false, `${String(e?.message ?? e).slice(0, 120)} | last: ${JSON.stringify(await page.evaluate(() => window.__done).catch(() => null))?.slice(0, 900)} | bar: ${await bar().catch(() => '')}`); await shot('failed').catch(() => {}); }
await app.close().catch(() => {});
process.exit(process.exitCode ?? 0);
