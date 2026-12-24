// browser-pin-tab-probe.mjs — a Browser tab pinned: it goes to the left as its mark alone, with no
// Close on it, keeps its place through a restart, and comes back as it was when unpinned.
//
// Boots the built app hidden with a new profile and workspace, turns the Browser on, opens three
// pages of a small site served from this machine, pins one by its command (the tab menu's Pin Tab
// runs the same), reads the row, restarts, and unpins.
//
//   npm run probes -- browser-pin-tab
import fs from 'node:fs/promises';
import http from 'node:http';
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
try { await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 10000, step = 200) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const server = http.createServer((req, res) => { const n = (req.url || '/').replace(/\W/g, '') || 'home'; res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<title>Site ${n}</title><h1>Site ${n}</h1>`); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(':')[0]); };
let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1280, 800); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await sleep(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  await page.waitForFunction(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('browser.pinTab'), null, { timeout: 30000 });
  await sleep(1000);
}
const close = async () => { await app?.close().catch(() => {}); app = null; };
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
// Taken twice: the hidden window's first capture after a change can be the frame before it.
const shot = async (name) => { const file = path.join(shots, `${name}.png`); await screenshot(app, page, file, { keepFocus: true }); await sleep(300); if (!(await screenshot(app, page, file, { keepFocus: true }))) console.log(`   note: no screenshot ${name}`); };
/** The Browser's row of page tabs, left to right. */
const row = () => page.evaluate(() => Array.from(document.querySelectorAll('.br-ptab')).filter((r) => r.getClientRects().length).map((r) => {
  const open = r.querySelector('.br-ptab-open'); const label = open?.querySelector('.px-btn__label');
  return { id: r.dataset.id, name: open?.getAttribute('aria-label') || (open?.textContent || '').trim(), title: open?.title || '', pinned: r.classList.contains('is-pinned'), active: r.classList.contains('is-active'), width: Math.round(r.getBoundingClientRect().width), x: Math.round(r.getBoundingClientRect().x), close: !!r.querySelector('.br-ptab-close'), labelShown: !!label && label.getClientRects().length > 0, icon: !!open?.querySelector('svg, img') };
}));
const named = (rows, re) => rows.find((r) => re.test(r.name) || re.test(r.title));

try {
  await launch();
  for (const p of ['alpha', 'beta', 'gamma']) { await run('browser.openUrl', `${base}/${p}`, { newTab: true }).catch(() => run('browser.openUrl', `${base}/${p}`)); await sleep(1200); }
  let rows = await until(async () => { const r = await row(); return ['alpha', 'beta', 'gamma'].every((n) => named(r, new RegExp(`Site ${n}`))) ? r : null; }, 20000);
  if (!rows) throw new Error(`the three pages are not in the row: ${JSON.stringify(await row())}`);
  const gamma = named(rows, /Site gamma/);
  check('0.1 ground: three pages in the row, none pinned, each with its Close', rows.length >= 3 && rows.every((r) => !r.pinned && r.close), rows);

  // The tab's menu offers Pin Tab.
  const at = await page.evaluate((id) => { const r = Array.from(document.querySelectorAll('.br-ptab')).find((x) => x.dataset.id === id); const b = r.getBoundingClientRect(); return { x: b.x + 30, y: b.y + b.height / 2 }; }, gamma.id);
  await page.mouse.click(at.x, at.y, { button: 'right' }); await sleep(900);
  const here = await page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"], .context-menu, .px-context-menu')).map((m) => m.textContent).join(' | '));
  const layer = await app.evaluate(async ({ webContents }) => { for (const wc of webContents.getAllWebContents()) { try { const t = await wc.executeJavaScript('document.body ? document.body.innerText : ""', true); if (/Pin Tab/.test(t) && /Close Other Tabs/.test(t)) return t.replace(/\s+/g, ' ').slice(0, 300); } catch { /* not readable */ } } return null; });
  await shot('1-tab-menu');
  check('1.1 a tab\'s menu offers Pin Tab', /Pin Tab/.test(here || '') || !!layer, { here: (here || '').slice(0, 200), layer });
  await page.keyboard.press('Escape'); await sleep(400);

  // Pinned.
  const pinned = await run('browser.pinTab', gamma.id);
  rows = await until(async () => { const r = await row(); return r[0] && r[0].id === gamma.id && r[0].pinned ? r : null; }, 8000) || await row();
  await sleep(400);
  await shot('2-pinned');
  const g = rows.find((r) => r.id === gamma.id); const others = rows.filter((r) => r.id !== gamma.id);
  check('2.1 pinned, the tab is first in the row, narrow, its mark alone (no words shown, no Close)', pinned === true && rows[0].id === gamma.id && g.pinned && g.width <= 40 && g.icon && !g.labelShown && !g.close && others.every((r) => !r.pinned && r.close && r.width > g.width), rows);
  check('2.2 its name is still said: to a screen reader, and in its tip', /Site gamma, pinned/.test(g.name) && /^Pinned: Site gamma/.test(g.title), { name: g.name, title: g.title });
  await run('browser.showTab', gamma.id); await sleep(500);
  check('2.3 pressing it brings its page to the front', (await row()).find((r) => r.id === gamma.id)?.active === true, await row());
  await run('browser.moveTabRight'); await sleep(400);
  check('2.4 Move Tab Right does not take a pinned tab in among the others', (await row())[0].id === gamma.id, (await row()).map((r) => r.id));
  const before = (await row()).map((r) => [r.id, r.pinned]);
  await sleep(1200);
  await close();

  // After a restart.
  await launch();
  await sleep(3000);
  // The Browser's tab may not be in front after a start: one of its pages asked for brings it.
  if (!(await row()).length) { await run('browser.showTab', before[1][0]); await sleep(1500); }
  rows = await until(async () => { const r = await row(); return r.length >= 3 ? r : null; }, 20000) || await row();
  check('3.1 after the app is closed and opened the tab is still pinned and first, the others in their order', JSON.stringify(rows.map((r) => [r.id, r.pinned])) === JSON.stringify(before), { before, now: rows.map((r) => [r.id, r.pinned]) });

  // Unpinned.
  await run('browser.pinTab', gamma.id);
  rows = await until(async () => { const r = await row(); return r.every((x) => !x.pinned) ? r : null; }, 8000) || await row();
  const back = rows.find((r) => r.id === gamma.id);
  check('4.1 unpinned, it has its words and its Close again, and is the first of the others', !!back && !back.pinned && back.close && back.labelShown && back.width > 40 && rows[0].id === gamma.id, rows);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await shot('stopped'); } catch { /* no window */ }
} finally {
  await close();
  server.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
if (errors.length) problems.push('page errors');
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
