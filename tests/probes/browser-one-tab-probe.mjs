// browser-one-tab-probe.mjs: the Browser is one editor tab with its pages inside it.
//
// The owner's pick: one "Browser" editor tab; its pages sit in their own row
// under the editor tabs, above the address bar, with their own +. No group's
// editor tab row carries a + of the Browser's. A page tab's close x shows on
// hover (and focus), not always. Closing the last page leaves the Browser
// open on a start page; the pages come back after a restart.
//
// Hidden window (test mode; PARALLX_SHOW_WINDOW is never set), --mute-audio.
//   node scripts/build.mjs && xvfb-run -a node tests/probes/browser-one-tab-probe.mjs [outDir]
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'browser-one-tab-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
try { await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.writeFile(path.join(workspace, 'note.md'), '# Note\n\nA page that is not a site.\n');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = http.createServer((req, res) => { const n = (req.url || '/').replace(/\W/g, '') || 'home'; res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<title>Site ${n}</title><h1>Site ${n}</h1>`); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const problems = [];
const check = (ok, what, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(what); };
const errors = [];
const shot = (o) => page.screenshot({ ...o, timeout: 10000 }).catch((e) => console.log(`(no screenshot: ${String(e.message).split('\n')[0]})`));
let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1280, 800); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await sleep(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  await page.waitForFunction(() => [...window.__parallx_workbench__._services.get({ id: 'ICommandService' }).getCommands().keys()].includes('browser.openUrl'), null, { timeout: 30000 });
  await sleep(1000);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const state = () => page.evaluate(() => {
  const ws = window.__parallx_workbench__;
  const svc = ws._services.get({ id: 'IEditorService' });
  const groups = [...document.querySelectorAll('.editor-group, [class*="editor-group"]')].length;
  return {
    groups,
    pageTabs: [...document.querySelectorAll('.br-ptab')].map((r) => ({ name: r.querySelector('.br-ptab-open')?.textContent?.trim(), active: r.classList.contains('is-active') })),
    browserEditorTabs: (window.__parallx_workbench__._services.get({ id: 'IEditorService' })?.getOpenEditors?.() || []).filter((e) => String(e.id).includes(':browser.page:')).map((e) => e.name),
    editorPlus: document.querySelectorAll('.ui-tab-bar-new').length,
    visiblePlusInRow: [...document.querySelectorAll('.ui-tab-bar-new')].filter((b) => b.offsetParent !== null).length,
    hasSvc: !!svc,
  };
});

try {
  await launch();
  await run('browser.openUrl', `${base}/one`);
  await sleep(1500);
  await run('browser.openUrl', `${base}/two`);
  await sleep(1500);
  await run('browser.openUrl', `${base}/three`);
  await sleep(2000);
  let s = await state();
  check(s.pageTabs.length === 3, 'three pages are three tabs in the Browser\'s own row', s.pageTabs);
  check(s.browserEditorTabs.length === 1, 'one Browser editor tab', s.browserEditorTabs);
  check(/Browser \(3\)/.test(s.browserEditorTabs[0] || ''), 'the editor tab says Browser (3)', s.browserEditorTabs);
  check(s.visiblePlusInRow === 0, 'no + in any editor tab row', s.visiblePlusInRow);
  check(s.pageTabs[2]?.active && /Site three/.test(s.pageTabs[2]?.name || ''), 'the newest page is in front and named for its site', s.pageTabs);
  // The row sits between the editor tabs and the address bar.
  const order = await page.evaluate(() => {
    const row = document.querySelector('.br-ptabs')?.getBoundingClientRect();
    const bar = [...document.querySelectorAll('.br-host-page:not([hidden]) .br-toolbar')][0]?.getBoundingClientRect();
    const tabs = document.querySelector('.br-host')?.closest('[class*="editor-group"]')?.querySelector('.ui-tab-bar, .editor-tab-bar, [role="tablist"]')?.getBoundingClientRect();
    return { row: row && [row.top, row.bottom], bar: bar && [bar.top, bar.bottom], tabs: tabs && [tabs.top, tabs.bottom] };
  });
  check(order.row && order.bar && order.row[1] <= order.bar[0] + 1, 'page tabs sit right above the address bar', order);
  check(!order.tabs || order.tabs[1] <= order.row[0] + 1, 'page tabs sit under the editor tabs', order);
  // The close x: hidden until hover or focus.
  const op = (i) => page.evaluate((i) => getComputedStyle(document.querySelectorAll('.br-ptab-close')[i]).opacity, i);
  check(await op(0) === '0' && await op(2) === '0', 'close x hidden when not hovered, even on the page in front', [await op(0), await op(2)]);
  const box = await page.locator('.br-ptab').nth(0).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await sleep(300);
  check(await op(0) === '1', 'close x shows on hover', await op(0));
  await shot({ path: path.join(shots, 'browser-three-pages-hover.png') });
  await page.mouse.move(5, 400);
  // Click a page tab: it comes to the front.
  await page.locator('.br-ptab-open').nth(0).click();
  await sleep(500);
  s = await state();
  check(s.pageTabs[0]?.active, 'clicking a page tab brings it to the front', s.pageTabs);
  const shown = await page.evaluate(() => document.querySelector('.br-host-page:not([hidden]) .br-address')?.value);
  check(/\/one/.test(shown || ''), 'its address shows', shown);
  // The page tab row's +.
  await page.locator('.br-ptabs-new').click();
  await sleep(1200);
  s = await state();
  check(s.pageTabs.length === 4 && s.pageTabs[3].active, 'the row\'s + opens a new page at the end', s.pageTabs);
  // Drag the first page tab to the end, with the mouse.
  const ids = async () => page.evaluate(() => [...document.querySelectorAll('.br-ptab')].map((r) => r.dataset.id));
  const before = await ids();
  const b0 = await page.locator('.br-ptab').nth(0).boundingBox(); const bl = await page.locator('.br-ptab').nth(3).boundingBox();
  await page.mouse.move(b0.x + 30, b0.y + b0.height / 2); await page.mouse.down();
  for (let x = b0.x + 30; x <= bl.x + bl.width - 10; x += 20) { await page.mouse.move(x, b0.y + b0.height / 2); await sleep(20); }
  await page.mouse.up(); await sleep(500);
  let after = await ids();
  check(after[3] === before[0] && after.length === 4, 'dragging a page tab moves it along the row', { before, after });
  check(await page.evaluate(() => document.querySelector('.br-ptab.is-active')?.dataset.id) === before[0], 'the dragged tab is the one in front', null);
  // Move Left from the keyboard command.
  await run('browser.moveTabLeft'); await sleep(300);
  after = await ids();
  check(after[2] === before[0], 'Move Tab Left moves the page in front one place left', after);
  // Right-click: the tab's menu.
  const b2 = await page.locator('.br-ptab').nth(1).boundingBox();
  await page.mouse.click(b2.x + 30, b2.y + b2.height / 2, { button: 'right' }); await sleep(800);
  const menuText = await page.evaluate(() => [...document.querySelectorAll('[role="menu"], .context-menu, .px-context-menu')].map((m) => m.textContent).join(' | '));
  // The menu may be drawn above the page in its own layer: read every web contents for it.
  const layer = await app.evaluate(async ({ webContents }) => { for (const wc of webContents.getAllWebContents()) { try { const t = await wc.executeJavaScript('document.body ? document.body.innerText : ""', true); if (/Close Other Tabs/.test(t) && /Move Left/.test(t)) return t.replace(/\s+/g, ' ').slice(0, 200); } catch { /* not readable */ } } return null; });
  check(/Close Other Tabs/.test(menuText || '') || !!layer, 'right-clicking a page tab opens its menu', menuText || layer);
  await shot({ path: path.join(shots, 'tab-menu.png') });
  await page.keyboard.press('Escape'); await sleep(300);
  // A document beside it: its group has no +.
  await run('file.openFile', path.join(workspace, 'note.md'));
  await sleep(1500);
  await shot({ path: path.join(shots, 'doc-in-front.png') });
  s = await state();
  check(s.visiblePlusInRow === 0, 'a document group has no +', s.visiblePlusInRow);
  check(s.browserEditorTabs.length === 1, 'still one Browser editor tab with a document open', s.browserEditorTabs);
  await run('browser.showTab', (await page.evaluate(() => document.querySelector('.br-ptab')?.dataset.id)));
  await sleep(800);
  // Close pages down to the last; the last one leaves a start page.
  for (let i = 0; i < 4; i++) { await run('browser.closeTab'); await sleep(500); }
  s = await state();
  check(s.pageTabs.length === 1 && s.browserEditorTabs.length === 1, 'closing the last page leaves the Browser open with one start page', s);
  check(/New Tab/.test(s.pageTabs[0]?.name || ''), 'that page is the start page', s.pageTabs);
  check(/^Browser$/.test(s.browserEditorTabs[0] || ''), 'with one page the tab says Browser', s.browserEditorTabs);
  // Two pages, then a restart: both come back.
  await run('browser.go', `${base}/kept`);
  await sleep(1200);
  await run('browser.openUrl', `${base}/also`);
  await sleep(2000);
  await app.close();
  await launch();
  await sleep(3000);
  if (!(await page.locator('.br-ptab').count())) { await run('browser.newTab'); await sleep(1500); }
  s = await state();
  check(s.pageTabs.length >= 2 && s.pageTabs.some((p) => /kept/.test(p.name || '')) && s.pageTabs.some((p) => /also/.test(p.name || '')), 'the pages come back after a restart', s.pageTabs);
  await shot({ path: path.join(shots, 'after-restart.png') });
  // A page never brought to the front since the restart, closed from the row: its page view ends too.
  const bg = await page.evaluate(() => [...document.querySelectorAll('.br-ptab:not(.is-active)')].map((r) => r.dataset.id)[0]);
  await run('browser.showTab', bg); await sleep(1500); // give it a view
  const other = await page.evaluate(() => [...document.querySelectorAll('.br-ptab:not(.is-active)')].map((r) => r.dataset.id)[0]);
  await run('browser.showTab', other); await sleep(800);
  await run('browser.closeTab', bg); await sleep(1500);
  const viewsLeft = await page.evaluate(() => window.parallxElectron.browser.view('list', null));
  check(!viewsLeft.some((v) => v.tabId === bg), 'a closed page behind the one in front ends its page view', viewsLeft.map((v) => v.tabId));
  // Closing the Browser's editor tab closes its pages.
  await run('browser.showTab', other); await sleep(300);
  await run('workbench.action.closeActiveEditor');
  await sleep(1500);
  await run('browser.newTab'); await sleep(1500);
  s = await state();
  check(s.pageTabs.length === 1, 'after closing the Browser, a new tab opens a Browser with only that page', s.pageTabs);
  check(errors.length === 0, 'no page errors', errors);
} catch (e) {
  check(false, 'probe ran', String(e && e.stack || e).slice(0, 600));
} finally {
  try { await app?.close(); } catch { /* gone */ }
  server.close();
}
console.log(`\n${problems.length} problem(s). Shots: ${shots}`);
process.exit(problems.length ? 1 : 0);
