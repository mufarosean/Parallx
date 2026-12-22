// home-feed-tools-probe.mjs — Home across tools: each tool's first step on a new workspace, a
// Planner task among the things last worked on, the one switch for Picked Up and Pinned, and
// nothing of a tool left on Home once it is turned off.
//
// Boots the built app hidden with a new profile and workspace, acts by keyboard and mouse, and
// reads Home back from the page.
//
//   npm run probes -- home-feed-tools
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
// No background indexing, suggestions or heartbeat: the probe is the only thing acting.
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
// Hidden is the default in test mode (electron/main.cjs). Never set PARALLX_SHOW_WINDOW without his word.

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const wait = (ms) => page.waitForTimeout(ms);
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(300); } return got; };
const setTool = (id, on) => page.evaluate(async ({ id, on }) => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); }, { id, on });

// Home as it is on screen.
const home = () => page.evaluate(() => {
  const root = [...document.querySelectorAll('.home')].find((h) => h.offsetParent !== null);
  if (!root) return null;
  const shown = (el) => !!el && el.offsetParent !== null;
  const cards = (list) => [...(list?.children ?? [])].map((li) => ({
    from: li.querySelector('.home-card__from')?.textContent?.trim() ?? '',
    number: li.querySelector('.home-card__number')?.textContent?.trim() ?? '',
    line: li.querySelector('.home-card__line')?.textContent?.trim() ?? '',
    action: li.querySelector('button')?.textContent?.trim() ?? '',
  }));
  const lists = [...root.querySelectorAll('.home-today')];
  const today = lists.find((s) => s.querySelector('#home-today-label'));
  const start = lists.find((s) => !s.querySelector('#home-today-label'));
  return {
    title: root.querySelector('h1')?.textContent?.trim() ?? '',
    today: shown(today) ? cards(today.querySelector('ul')) : [],
    start: shown(start) ? cards(start.querySelector('ul')) : [],
    feed: [...root.querySelectorAll('.home-entry')].map((li) => ({
      title: li.querySelector('.home-entry__title')?.textContent?.trim() ?? '',
      where: li.querySelector('.home-entry__where')?.textContent?.trim() ?? '',
      side: li.querySelector('.home-entry__side')?.textContent?.trim() ?? '',
    })),
    show: [...root.querySelectorAll('[role="radiogroup"][aria-label="Show"] [role="radio"]')].map((r) => ({ name: r.textContent.trim(), on: r.getAttribute('aria-checked') === 'true' })),
    chips: root.querySelectorAll('.home-filters .px-chip').length,
  };
});
const openHome = async () => { await run('home.open'); await wait(1200); };

try {
  await launch();
  await openHome();

  // ── A workspace nothing has been opened in ──
  const fresh = await until(async () => { const h = await home(); return h && h.start.length ? h : null; });
  check('a new workspace says Welcome to Parallx', fresh?.title === 'Welcome to Parallx', fresh?.title);
  const own = fresh?.start.filter((c) => !c.from).map((c) => c.action) ?? [];
  check('its own first steps: Open a Folder…, New Page, Turn On Tools (no ellipsis), Introduce This Workspace To The AI',
    ['New Page', 'Turn On Tools', 'Introduce This Workspace To The AI'].every((l) => own.includes(l)) && !own.includes('Turn On Tools…'), own);
  const fromTools = fresh?.start.filter((c) => c.from) ?? [];
  check('each tool that is on adds its own first step, said to be from that tool', ['Planner', 'Worksheets'].every((t) => fromTools.some((c) => c.from === t && c.action && c.line)), fromTools);
  check('a first step carries no number, and nothing is under Today yet', fromTools.every((c) => !c.number) && fresh?.today.length === 0, { fromTools, today: fresh?.today });
  console.log(`  note first steps from tools: ${fromTools.map((c) => `${c.from} (${c.action})`).join(', ')}`);
  await screenshot(app, page, path.join(shots, '1-new-workspace.png'), { keepFocus: true });

  // A tool turned off takes its first step with it.
  await setTool('parallx.planner', false);
  const without = await until(async () => { const h = await home(); return h && !h.start.some((c) => c.from === 'Planner') ? h : null; });
  check('the Planner turned off: its first step is gone, the others stay', !!without && without.start.some((c) => c.from === 'Worksheets'), (await home())?.start);
  await setTool('parallx.planner', true);
  check('turned on again: its first step is back', !!(await until(async () => (await home())?.start.some((c) => c.from === 'Planner'))), (await home())?.start);

  // ── A task made in the Planner, as a person makes one ──
  await run('planner.newTask');
  await wait(1500);
  await page.keyboard.type('File the return', { delay: 25 });
  await page.keyboard.press('Enter');
  await wait(1500);
  await openHome();
  const withTask = await until(async () => { const h = await home(); return h && h.feed.some((e) => e.title === 'File the return') ? h : null; });
  check('the task is on Home among the things last worked on, as a Task', !!withTask && withTask.feed.find((e) => e.title === 'File the return')?.where.startsWith('Task'), (await home())?.feed);
  check('Home is no longer the welcome, and the first steps are gone', !!withTask && withTask.title !== 'Welcome to Parallx' && withTask.start.length === 0, { title: withTask?.title, start: withTask?.start });
  await screenshot(app, page, path.join(shots, '2-a-task-on-home.png'), { keepFocus: true });

  // ── One switch for Picked Up and Pinned ──
  const h = await home();
  check('Picked Up and Pinned are one switch (a radio group named Show), Picked Up on; no filter chips are left', h?.show.length === 2 && h.show[0].name === 'Picked Up' && h.show[0].on && !h.show[1].on && h.chips === 0, { show: h?.show, chips: h?.chips });
  await page.evaluate(() => [...document.querySelectorAll('.home [role="radiogroup"][aria-label="Show"] [role="radio"]')].find((r) => r.getAttribute('aria-checked') === 'true')?.focus());
  await page.keyboard.press('ArrowRight'); await wait(500);
  const pinnedView = await home();
  check('the arrow key moves the switch to Pinned, and nothing is pinned yet', pinnedView?.show[1].on && pinnedView.feed.length === 0, { show: pinnedView?.show, feed: pinnedView?.feed });
  await page.keyboard.press('ArrowLeft'); await wait(500);
  check('and back to Picked Up, with the task again', (await home())?.feed.some((e) => e.title === 'File the return'), (await home())?.feed);

  // ── Opening it from Home ──
  const at = await page.evaluate(() => { const b = [...document.querySelectorAll('.home .home-entry__title')].find((e) => e.textContent.trim() === 'File the return'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (at) await page.mouse.click(at.x, at.y);
  const opened = await until(() => page.evaluate(() => [...document.querySelectorAll('input, textarea')].some((i) => i.offsetParent !== null && i.value === 'File the return')), 8000);
  check('a click on it opens the task in the Planner', opened === true, await page.evaluate(() => (document.querySelector('.editor-tab-bar .ui-tab[aria-selected="true"]')?.textContent ?? '').trim()));
  await screenshot(app, page, path.join(shots, '3-the-task-opened.png'), { keepFocus: true });
  await page.keyboard.press('Escape'); await wait(400);

  // ── The Planner turned off: nothing of it on Home ──
  await openHome();
  await setTool('parallx.planner', false);
  const off = await until(async () => { const x = await home(); return x && !x.feed.some((e) => e.title === 'File the return') ? x : null; });
  check('the Planner turned off: its task leaves Home', !!off, (await home())?.feed);
  check('and no card or step of the Planner is left', !!off && ![...off.today, ...off.start].some((c) => c.from === 'Planner'), off && [...off.today, ...off.start]);
  await setTool('parallx.planner', true);
  check('turned on again: the task is back', !!(await until(async () => (await home())?.feed.some((e) => e.title === 'File the return'))), (await home())?.feed);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await screenshot(app, page, path.join(shots, 'stopped.png'), { keepFocus: true }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
