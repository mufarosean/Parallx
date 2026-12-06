// browser-menu-layer-probe.mjs: the verifier's further checks of the Browser's menus drawn above a web page.
//
// Beside tests/probes/browser-menu-layer-acceptance.mjs (whose launch, fixture, mouse, keys and
// menu search this file repeats): what happens around such a menu.
//   a. after a row that hands the keyboard to the pane (Find In Page, Zoom) or to the page (Select All in a field), typing lands there
//   b. in a light look, the menu over a page has the background of a context menu elsewhere in the app
//   c. the window is resized while the menu is open
//   d. the tab is switched by command while the menu is open
//   e. the Browser tool is turned off with a page open, then on again
//   f. with browser.menusAbovePage off, the menu is the workbench's own
//   g. on the new-tab page the Page Menu is the workbench's own
//   h. a menu opened by the mouse lights no row until an arrow key; one opened by the keyboard lights the first
//   i. a page in HTML full screen stays on screen when a toast or the quick open is over the pane
//   j. the page tab's own menu (the workbench's, hanging from the tab strip over the page) is whole on screen
// Each line is `ok`, `FAIL`, or `saw` (a reading with no verdict). Exit 1 on any FAIL.
//
//   xvfb-run -a -s "-screen 0 1400x900x24" node tests/probes/browser-menu-layer-probe.mjs test-results/menu-layer-x [--only=a,c]
import fs from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] && !process.argv[2].startsWith('--') ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'menu-layer-'));
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
try { await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.writeFile(path.join(workspace, 'note.md'), '# Note\n\nA note, for a menu outside the Browser.\n');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_HIDDEN_PROBE; // the window is shown: a hidden window never puts the page view on screen

const t0 = Date.now();
const progressLog = path.join(root, 'progress.log');
const note = (m) => { const l = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`; appendFileSync(progressLog, l + '\n'); if (process.env.PROBE_VERBOSE) console.log(l); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (ms, label, p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms} ms: ${label}`)), ms))]);
const HAS_FFMPEG = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const DISPLAY = process.env.DISPLAY || '';
const SCREEN = { w: 1400, h: 900 };
const r1 = (v) => Math.round(v * 10) / 10;

// ── Results ──
const results = [];
const short = (v) => { let s; try { s = JSON.stringify(v); } catch { s = String(v); } return s && s.length > 900 ? s.slice(0, 900) + '…' : s; };
function line(item, status, got) {
  results.push({ item, status, got: got === undefined ? null : got });
  const tag = status === 'ok' ? '  ok    ' : status === 'FAIL' ? ' FAIL   ' : status === 'saw' ? '  saw   ' : ' NOT RUN';
  console.log(`${tag} ${item}${status === 'ok' ? '' : `: ${status === 'NOT RUN' ? got : short(got)}`}`);
}
const saw = (item, got) => line(item, 'saw', got);
/** One step: the lines it owes, a time box, and a body that calls put(item, ok, got) or skip(item, why). What it leaves unanswered is a FAIL naming the error. */
async function step(name, items, ms, fn) {
  const done = new Set();
  const put = (item, ok, got) => { if (done.has(item)) return; done.add(item); line(item, ok ? 'ok' : 'FAIL', got); };
  const skip = (item, why) => { if (done.has(item)) return; done.add(item); line(item, 'NOT RUN', why); };
  note(`step ${name}`);
  let err = null;
  try { await within(ms, name, fn(put, skip)); } catch (e) { err = e; note(`  ! ${e && e.stack || e}`); }
  for (const it of items) if (!done.has(it)) put(it, false, { stepError: String(err && err.message || err || 'the step did not answer this line').split('\n')[0] });
  await tidy().catch(() => {});
}

// ── The fixture: still everywhere except the strip A ──
const CELLS = { x: 40, y: 300, size: 24, bits: 10 };
const SYNC = { x: 40, y: 340, w: 48, h: 24 };
/** The strip that moves (counter, sync square, sliding bar), in page pixels. Everything else on the page is still. */
const STRIP = { x: 24, y: 284, w: 328, h: 128 };
const STEP_MS = 50;
const live = (title, next) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
html,body{margin:0;height:100%;overflow:hidden}
body{font:16px sans-serif;background:#1f8a3a;background-image:linear-gradient(#0b3d18 2px,transparent 2px),linear-gradient(90deg,#0b3d18 2px,transparent 2px);background-size:80px 80px}
#next{position:fixed;left:40px;top:40px;padding:8px 14px;background:#ffd;color:#000;font-size:20px}
#blk{position:fixed;left:40px;top:120px;width:300px;height:120px;background:#000;color:#fff;font-size:24px;padding:14px;box-sizing:border-box}
#cells{position:fixed;left:${CELLS.x}px;top:${CELLS.y}px;display:flex}
#cells i{display:block;width:${CELLS.size}px;height:${CELLS.size}px;background:#000}
#sync{position:fixed;left:${SYNC.x}px;top:${SYNC.y}px;width:${SYNC.w}px;height:${SYNC.h}px;background:rgb(0,60,255)}
#bar{position:fixed;left:40px;top:380px;width:288px;height:12px;background:#000}#bar b{display:block;width:24px;height:12px;background:#fff}
</style></head><body>
<a id="next" href="${next}">Next page</a><div id="blk">${title}<br>still text block</div>
<div id="cells"><i style="background:rgb(255,0,255)"></i>${'<i class="bit"></i>'.repeat(CELLS.bits)}<i style="background:rgb(0,255,255)"></i></div>
<div id="sync"></div><div id="bar"><b></b></div>
<script>
window.__keys = []; window.__vis = []; window.__resizes = 0; window.__ctx = 0; window.__raf = 0; window.__downs = 0; window.__loadedAt = Date.now();
addEventListener('keydown', (e) => window.__keys.push(e.key));
document.addEventListener('visibilitychange', () => window.__vis.push(document.visibilityState));
addEventListener('resize', () => window.__resizes++);
addEventListener('contextmenu', () => window.__ctx++);
addEventListener('mousedown', (e) => { if (e.button === 0) { window.__downs++; document.getElementById('sync').style.background = window.__downs % 2 ? 'rgb(255,220,0)' : 'rgb(0,60,255)'; } });
const bits = [...document.querySelectorAll('#cells .bit')]; const knob = document.querySelector('#bar b'); let last = -1;
(function tick() { requestAnimationFrame(tick); window.__raf++; const now = performance.now(); const v = Math.floor(now / ${STEP_MS}) % ${2 ** CELLS.bits};
  knob.style.transform = 'translateX(' + Math.round((now / 4) % 264) + 'px)';
  if (v === last) return; last = v; for (let i = 0; i < bits.length; i++) bits[i].style.background = (v >> (bits.length - 1 - i)) & 1 ? '#fff' : '#000'; })();
</script></body></html>`;
const requests = [];
const srv = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  requests.push({ url: req.url, at: Date.now() });
  if (p === '/live') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(live('Layer one', '/live2')); return; }
  if (p === '/live2') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(live('Layer two', '/live')); return; }
  res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found');
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const A = `http://127.0.0.1:${srv.address().port}`;
const loadsOf = (url) => requests.filter((q) => url.endsWith(q.url)).length;

// ── The app ──
let app; let page; let exited = null;
const errors = [];
async function launch() {
  app = await electron.launch({ args: ['.', '--no-sandbox', '--mute-audio'], cwd: repo, env, timeout: 90000 });
  for (const s of [app.process().stdout, app.process().stderr]) s?.on('data', (c) => appendFileSync(path.join(root, 'electron.log'), c));
  app.process().on('exit', (code, signal) => { exited = { code, signal }; note(`Electron exited ${short(exited)}`); });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (r) => r.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  app.context().on('dialog', () => {});
  await installMain();
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await app.evaluate(({ BrowserWindow }, s) => { const w = BrowserWindow.getAllWindows()[0]; w.setBounds({ x: 0, y: 0, width: s.w, height: s.h }); w.show(); w.focus(); }, SCREEN);
  await sleep(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  for (let i = 0; i < 100; i++) { if (await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand?.('browser.openUrl') ?? true)) break; await sleep(100); }
  await sleep(1500);
  await closeEditors();
}

/** The main-process side: where each webContents is on screen, the mouse, the keyboard, the search for menus. */
async function installMain() {
  await app.evaluate(({ BrowserWindow, webContents, Menu, dialog }) => {
    const M = globalThis.__mlp = { nativeMenus: [], prints: [], dialogs: [] };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const now = () => performance.timeOrigin + performance.now();
    M.now = now;
    M.main = BrowserWindow.getAllWindows().sort((a, b) => a.id - b.id)[0];
    dialog.showSaveDialog = async () => { M.dialogs.push({ at: now() }); return { canceled: true }; };
    dialog.showSaveDialogSync = () => { M.dialogs.push({ at: now() }); return undefined; };
    const proto = Object.getPrototypeOf(webContents.getAllWebContents()[0]);
    proto.print = function (opts, cb) { M.prints.push({ id: this.id, at: now() }); const f = typeof opts === 'function' ? opts : cb; if (typeof f === 'function') f(false, 'probe stub'); };
    // An operating-system menu is not Parallx's menu: recorded, not shown.
    Menu.prototype.popup = function () { M.nativeMenus.push({ at: now(), labels: this.items.map((i) => i.label) }); };
    /** Every webContents that has a place on screen, topmost first. */
    M.hosts = () => {
      const out = [];
      const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
      const ordered = [...wins.filter((w) => w !== M.main).sort((x, y) => y.id - x.id), M.main];
      for (const w of ordered) {
        const c = w.getContentBounds();
        const shown = w.isVisible() && !w.isMinimized();
        const walk = (view, ox, oy, vis) => {
          const kids = view.children || [];
          for (let i = kids.length - 1; i >= 0; i--) {
            const k = kids[i]; const b = k.getBounds();
            const v = vis && (typeof k.getVisible !== 'function' || k.getVisible());
            walk(k, ox + b.x, oy + b.y, v);
            if (k.webContents && !k.webContents.isDestroyed()) out.push({ id: k.webContents.id, kind: 'view', win: w.id, mainWindow: w === M.main, rect: { x: ox + b.x, y: oy + b.y, width: b.width, height: b.height }, inWindow: { x: ox + b.x - c.x, y: oy + b.y - c.y, width: b.width, height: b.height }, visible: v });
          }
        };
        walk(w.contentView, c.x, c.y, shown);
        out.push({ id: w.webContents.id, kind: 'window', win: w.id, mainWindow: w === M.main, rect: c, inWindow: { x: 0, y: 0, width: c.width, height: c.height }, visible: shown });
      }
      return out;
    };
    M.hit = (x, y) => M.hosts().find((h) => h.visible && h.rect.width > 0 && h.rect.height > 0 && x >= h.rect.x && x < h.rect.x + h.rect.width && y >= h.rect.y && y < h.rect.y + h.rect.height) || null;
    M.focused = () => { const wc = webContents.getFocusedWebContents(); return wc && !wc.isDestroyed() ? wc.id : null; };
    /** A mouse press at a point of the screen: to the topmost view there, which takes the keyboard focus as a pressed view does. */
    M.click = async (x, y, button, gap) => {
      const h = M.hit(x, y);
      if (!h) return { miss: true, x, y };
      const wc = webContents.fromId(h.id);
      const lx = Math.round(x - h.rect.x); const ly = Math.round(y - h.rect.y);
      const focusedBefore = M.focused();
      if (focusedBefore !== wc.id) wc.focus();
      wc.sendInputEvent({ type: 'mouseMove', x: lx, y: ly });
      await wait(30);
      if (wc.isDestroyed()) return { miss: true, gone: true };
      const tDown = now();
      wc.sendInputEvent({ type: 'mouseDown', x: lx, y: ly, button, clickCount: 1 });
      if (gap) await wait(gap);
      const tUp = now();
      if (!wc.isDestroyed()) wc.sendInputEvent({ type: 'mouseUp', x: lx, y: ly, button, clickCount: 1 });
      return { wcId: h.id, kind: h.kind, mainWindow: h.mainWindow, tDown, tUp, focusedBefore };
    };
    /** A key: to the webContents that holds the keyboard focus. */
    M.key = async (keyCode) => {
      const wc = webContents.getFocusedWebContents();
      if (!wc || wc.isDestroyed()) return { noFocus: true };
      const at = now();
      wc.sendInputEvent({ type: 'keyDown', keyCode });
      if (keyCode.length === 1) wc.sendInputEvent({ type: 'char', keyCode });
      await wait(20);
      if (!wc.isDestroyed()) wc.sendInputEvent({ type: 'keyUp', keyCode });
      return { wcId: wc.id, at };
    };
    const SRC = `(() => {
      const deep = (rootNode, sel, out) => { for (const el of rootNode.querySelectorAll(sel)) out.push(el); for (const el of rootNode.querySelectorAll('*')) if (el.shadowRoot) deep(el.shadowRoot, sel, out); return out; };
      const seen = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return null; return { x: r.left, y: r.top, width: r.width, height: r.height }; };
      let active = document.activeElement; while (active && active.shadowRoot && active.shadowRoot.activeElement) active = active.shadowRoot.activeElement;
      const out = [];
      for (const m of deep(document, '[role="menu"]', [])) {
        const rect = seen(m); if (!rect) continue;
        const ad = m.getAttribute('aria-activedescendant');
        const rows = [];
        for (const row of deep(m, '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]', [])) {
          const rr = seen(row); if (!rr) continue;
          const lab = row.querySelector('[class*="label"]');
          const cls = String(row.className || '');
          rows.push({ label: (row.getAttribute('aria-label') || (lab ? lab.textContent : row.textContent) || '').replace(/\\s+/g, ' ').trim(), text: (row.textContent || '').replace(/\\s+/g, ' ').trim(), disabled: row.getAttribute('aria-disabled') === 'true' || /disabled/.test(cls), active: row === active || (!!ad && row.id === ad) || row.getAttribute('aria-selected') === 'true' || /(--|-|_|^| )(selected|highlighted|highlight|focused|active)( |$)/.test(cls), rect: rr });
        }
        out.push({ rect, label: m.getAttribute('aria-label') || '', submenu: /submenu/.test(String(m.className || '')), cls: String(m.className || '').slice(0, 80), focusInside: !!active && m.contains(active), rows });
      }
      return out;
    })()`;
    /** Every visible role=menu in any webContents, with its rows, in screen coordinates where its webContents has a place on screen. */
    M.menus = async () => {
      const hosts = M.hosts(); const found = [];
      for (const wc of webContents.getAllWebContents()) {
        if (wc.isDestroyed() || /^devtools:/.test(wc.getURL())) continue;
        let r = null;
        try { r = await Promise.race([wc.executeJavaScript(SRC, true), wait(1500).then(() => null)]); } catch { r = null; }
        if (!r || !r.length) continue;
        const host = hosts.find((h) => h.id === wc.id) || null;
        const z = wc.getZoomFactor() || 1;
        const place = (q) => (host ? { x: host.rect.x + q.x * z, y: host.rect.y + q.y * z, width: q.width * z, height: q.height * z } : null);
        for (const m of r) found.push({ wcId: wc.id, host: host ? { kind: host.kind, mainWindow: host.mainWindow, visible: host.visible } : null, label: m.label, submenu: m.submenu, cls: m.cls, focusInside: m.focusInside, screen: place(m.rect), rows: m.rows.map((row) => ({ label: row.label, text: row.text, disabled: row.disabled, active: row.active, screen: place(row.rect) })) });
      }
      return found;
    };
    M.view = (id) => { const h = M.hosts().find((x) => x.id === id && x.kind === 'view' && x.mainWindow); return h ? { attached: true, visible: h.visible, bounds: h.inWindow, screen: h.rect } : { attached: false }; };
  });
}
const M = (expr) => within(15000, `main: ${expr.slice(0, 60)}`, app.evaluate((_e, src) => new Function('M', `return (${src})`)(globalThis.__mlp), expr));

// ── Helpers ──
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const views = () => within(8000, 'view list', page.evaluate(() => window.parallxElectron.browser.view('list', null)));
const js = (wcId, code) => within(10000, 'page script', app.evaluate(({ webContents }, a) => { const wc = webContents.fromId(a.id); return wc && !wc.isDestroyed() ? wc.mainFrame.executeJavaScript(a.code, true) : 'no webContents'; }, { id: wcId, code }));
const wcInfo = (wcId) => app.evaluate(({ webContents }, id) => { const wc = webContents.fromId(id); return wc && !wc.isDestroyed() ? { url: wc.getURL(), loading: wc.isLoading() } : null; }, wcId);
async function waitFor(fn, ms = 8000, every = 100) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => undefined); if (v) return v; await sleep(every); } return v; }
const click = (x, y, button = 'left', gap = 40) => M(`M.click(${Math.round(x)}, ${Math.round(y)}, ${JSON.stringify(button)}, ${gap})`);
const key = (k) => M(`M.key(${JSON.stringify(k)})`);
const viewOf = (wcId) => M(`M.view(${wcId})`);
const norm = (s) => String(s || '').replace(/…|\.\.\./g, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** The open menu, as its rows say: the last visible role=menu that is not a submenu. */
async function menuRows() { const all = await M('M.menus()'); const tops = all.filter((m) => !m.submenu && m.rows.length); return tops.length ? tops[tops.length - 1] : (all.filter((m) => m.rows.length).pop() || null); }
const waitMenu = (ms = 2500) => waitFor(() => menuRows(), ms, 80);
const waitNoMenu = (ms = 2500) => waitFor(async () => !(await menuRows()), ms, 80);
const rowOf = (m, re) => (m ? m.rows.find((r) => re.test(norm(r.label)) || re.test(norm(r.text))) : null);
const labels = (m) => (m ? m.rows.map((r) => r.label) : null);
async function closeEditors() {
  await page.evaluate(async () => { const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' }); for (const g of es._editorPart.groups) for (const e of [...g.model.editors]) await es.closeEditor(e, g.model.id, true).catch(() => {}); });
  await sleep(400);
}
/** Between steps: no menu left open (Escape where the keyboard is, then in the window itself), no browser tab. */
async function tidy() {
  if (!app || exited) return;
  for (let i = 0; i < 2 && await menuRows().catch(() => null); i++) { await key('Escape').catch(() => {}); await sleep(250); }
  if (await menuRows().catch(() => null)) { await page.keyboard.press('Escape').catch(() => {}); await sleep(250); }
  await closeEditors();
}
/** A new tab on the fixture, its view on screen, the keyboard in the page (a real press in the page's still area). */
async function openLive(tag, pathPart = '/live') {
  const url = `${A}${pathPart}?t=${tag}`;
  const before = new Set((await views()).map((v) => v.tabId));
  await within(15000, 'browser.openUrl', run('browser.openUrl', url));
  const v = await waitFor(async () => (await views()).find((x) => !before.has(x.tabId) && x.kind === 'user') || null, 10000);
  if (!v) throw new Error(`no tab opened for ${url}`);
  const wcId = v.webContentsId;
  await waitFor(async () => { const r = await wcInfo(wcId); return r && r.url === url && !r.loading; }, 10000);
  const vs = await waitFor(async () => { const s = await viewOf(wcId); return s.attached && s.visible && s.bounds.width > 0 ? s : null; }, 6000);
  if (!vs) throw new Error('the page view did not come on screen');
  await sleep(500);
  const t = { wcId, url, tabId: v.tabId, vr: vs.screen, bounds: vs.bounds };
  t.away = { x: Math.round(t.vr.width * 0.45), y: Math.round(t.vr.height * 0.86) }; // still page, clear of every menu here
  t.at = { x: Math.round(t.vr.width * 0.62), y: Math.round(t.vr.height * 0.3) };    // where the page is right-clicked
  if (t.vr.width < 700 || t.vr.height < 520) throw new Error(`the page view is too small for the fixture: ${short(t.vr)}`);
  await click(t.vr.x + t.away.x, t.vr.y + t.away.y);
  await sleep(300);
  return t;
}
const pageButton = (label) => page.evaluate((label) => {
  const pane = [...document.querySelectorAll('.br-pane')].find((p) => p.offsetParent !== null);
  const b = pane && [...pane.querySelectorAll('.br-toolbar button')].find((x) => x.getAttribute('aria-label') === label);
  if (!b) return null;
  const all = [...pane.querySelectorAll('.br-toolbar button')].filter((x) => x.offsetParent !== null);
  const r = b.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, right: r.right, bottom: r.bottom, lastOfToolbar: all[all.length - 1] === b, disabled: b.disabled };
}, label);
let winOrigin = { x: 0, y: 0 };
/** What the pane draws in the page's place: a picture of the page, if there is one. */
const pictures = () => page.evaluate(() => {
  const out = [];
  const shown = (el) => { const r = el.getBoundingClientRect(); return !el.hidden && r.width > 40 && r.height > 40 && (typeof el.checkVisibility !== 'function' || el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) ? `${Math.round(r.width)}x${Math.round(r.height)}` : null; };
  for (const el of document.querySelectorAll('.br-snapshot')) { const s = shown(el); if (s) out.push(`${el.tagName.toLowerCase()}.br-snapshot ${s}`); }
  for (const c of document.querySelectorAll('.br-content')) {
    if (c.offsetParent === null) continue;
    const bg = getComputedStyle(c).backgroundImage;
    if (bg && bg !== 'none') out.push(`.br-content background-image ${bg.slice(0, 30)}`);
    for (const el of c.querySelectorAll('canvas, img, video')) { if (el.classList.contains('br-snapshot')) continue; const s = shown(el); if (s) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} in .br-content ${s}`); }
  }
  return out;
});
const sameBounds = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
const pageWitness = (wcId) => js(wcId, 'JSON.stringify({ vis: window.__vis, resizes: window.__resizes, raf: window.__raf, downs: window.__downs, keys: window.__keys, ctx: window.__ctx, loadedAt: window.__loadedAt, title: document.title })').then((s) => { try { return JSON.parse(s); } catch { return { unreadable: String(s).slice(0, 80) }; } });

/** Open one of the three menus the way a person does. Returns the press ({ tDown, tUp, wcId }) and the anchor. */
async function openMenu(kind, t, at) {
  if (kind === 'right-click') return { press: await click(t.vr.x + at.x, t.vr.y + at.y, 'right', 0), at };
  const b = await pageButton(kind === 'three-dot' ? 'Page Menu' : 'Back');
  if (!b) throw new Error(`no ${kind === 'three-dot' ? 'Page Menu' : 'Back'} button in the visible pane's toolbar`);
  const press = await click(winOrigin.x + b.x, winOrigin.y + b.y, kind === 'three-dot' ? 'left' : 'right', 40);
  return { press, button: b };
}
/** While a menu is open: where the view is and whether a picture shows, sampled until `ms` after the press. */
async function watchOpen(t, before, picturesBefore, tUpWall, ms = 900) {
  const bad = []; let n = 0;
  const startWall = await M('M.now()'); const start = Date.now();
  while (Date.now() - start < ms - (startWall - tUpWall)) {
    await sleep(110);
    const v = await viewOf(t.wcId); const pics = (await pictures()).filter((p) => !picturesBefore.includes(p)); n++;
    const after = Math.round(Date.now() - start + (startWall - tUpWall));
    if (!v.attached || !v.visible || !sameBounds(v.bounds, before.bounds) || pics.length) bad.push({ afterMs: after, attached: v.attached, visible: v.visible ?? null, bounds: v.bounds ?? null, pictures: pics });
  }
  return { samples: n, bad };
}

// ── Screen recording ──
const CAN_RECORD = HAS_FFMPEG && !!DISPLAY && process.platform === 'linux';
let scale = 1;
const noScreen = () => (!CAN_RECORD ? 'needs Linux, a display and ffmpeg x11grab' : scale !== 1 ? `the display scale is ${scale}, the frame analysis is written for 1` : null);
/** Record a rectangle of the screen. Frame times are the wall clock (-copyts), so a frame can be set against the time a button was sent. */
function startRecording(file, r, fps = 60) {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', String(fps), '-video_size', `${r.width}x${r.height}`, '-i', `${DISPLAY}+${r.x},${r.y}`, '-copyts', '-c:v', 'ffv1', '-threads', '4', file], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  ff.stderr.on('data', (c) => { err += c; });
  const done = new Promise((res) => ff.on('exit', (code) => res({ code, err: err.slice(-300) })));
  return { stop: async () => { try { ff.stdin.write('q'); } catch { /* gone */ } const k = setTimeout(() => ff.kill('SIGINT'), 5000); const r2 = await done; clearTimeout(k); return r2; } };
}
const frameTimes = (file) => { try { return execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', file], { timeout: 60000, maxBuffer: 1 << 26 }).toString().trim().split(/\s+/).map((x) => Number(x) * 1000).filter((x) => Number.isFinite(x)); } catch { return []; } };
const S = 3; // frames are kept sampled every S pixels; the counter squares are read at full size
/** Decode a recording: sampled frames, and per frame the colours at `points` (full-size coordinates). */
async function decode(file, W, H, points) {
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-i', file, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const fb = W * H * 3; const cur = Buffer.alloc(fb); let off = 0; const frames = []; const reads = [];
  const sw = Math.ceil(W / S); const sh = Math.ceil(H / S);
  const take = () => {
    const o = new Uint8Array(sw * sh * 3); let k = 0;
    for (let y = 0; y < H; y += S) for (let x = 0; x < W; x += S) { const i = (y * W + x) * 3; o[k++] = cur[i]; o[k++] = cur[i + 1]; o[k++] = cur[i + 2]; }
    frames.push(o);
    reads.push(points.map((p) => { const i = (p.y * W + p.x) * 3; return [cur[i], cur[i + 1], cur[i + 2]]; }));
  };
  ff.stdout.on('data', (chunk) => { let p = 0; while (p < chunk.length) { const n = Math.min(fb - off, chunk.length - p); chunk.copy(cur, off, p, p + n); off += n; p += n; if (off === fb) { take(); off = 0; } } });
  await new Promise((res) => ff.on('exit', res));
  return { frames, reads, sw, sh, W, H };
}
/** One frame of a recording at full size, as rgb24. */
function frameRaw(file, idx, W, H) { try { const b = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', `select=eq(n\\,${idx})`, '-fps_mode', 'passthrough', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 60000, maxBuffer: W * H * 3 + 1024 }); return b.length === W * H * 3 ? b : null; } catch { return null; } }
const framePng = (file, idx, out) => { try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vf', `select=eq(n\\,${idx})`, '-fps_mode', 'passthrough', '-frames:v', '1', out], { timeout: 60000 }); return path.relative(root, out); } catch { return null; } };
/** A rectangle of the screen, now, as rgb24. */
function grabRaw(r) { try { const b = execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', `${r.width}x${r.height}`, '-i', `${DISPLAY}+${r.x},${r.y}`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 20000, maxBuffer: r.width * r.height * 3 + 1024 }); return b.length === r.width * r.height * 3 ? b : null; } catch { return null; } }
const rawPng = (buf, W, H, out) => { try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-video_size', `${W}x${H}`, '-i', '-', '-frames:v', '1', out], { input: buf, timeout: 20000 }); return path.relative(root, out); } catch { return null; } };

const POINTS = [
  { x: CELLS.x + CELLS.size / 2, y: CELLS.y + CELLS.size / 2 },
  ...Array.from({ length: CELLS.bits }, (_, i) => ({ x: CELLS.x + CELLS.size * (i + 1) + CELLS.size / 2, y: CELLS.y + CELLS.size / 2 })),
  { x: CELLS.x + CELLS.size * (CELLS.bits + 1) + CELLS.size / 2, y: CELLS.y + CELLS.size / 2 },
  { x: SYNC.x + SYNC.w / 2, y: SYNC.y + SYNC.h / 2 },
];
/** What the counter strip shows in one frame: { guards, value, sync }. */
function readStrip(read) {
  const mag = read[0]; const cy = read[CELLS.bits + 1]; const sy = read[CELLS.bits + 2];
  const guards = mag[0] > 180 && mag[1] < 90 && mag[2] > 180 && cy[0] < 90 && cy[1] > 180 && cy[2] > 180;
  let value = 0; let clean = true;
  for (let i = 1; i <= CELLS.bits; i++) { const [r, g, b] = read[i]; const lum = (r + g + b) / 3; if (lum > 60 && lum < 195) clean = false; value = (value << 1) | (lum > 128 ? 1 : 0); }
  return { guards, value, clean, sync: sy[0] > 128 ? 1 : 0, syncClean: (sy[0] > 200 && sy[2] < 80) || (sy[0] < 60 && sy[2] > 200) };
}
const inStrip = (x, y) => x >= STRIP.x && x < STRIP.x + STRIP.w && y >= STRIP.y && y < STRIP.y + STRIP.h;
const px = (f, d, sx, sy) => { const i = (sy * d.sw + sx) * 3; return [f[i], f[i + 1], f[i + 2]]; };
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
/** The rectangle of the still page that differs between two frames (page pixels), or null. Specks are ignored. */
function changedRect(a, b, d, thr = 60) {
  const rows = new Uint32Array(d.sh); const cols = new Uint32Array(d.sw); let total = 0;
  for (let y = 0; y < d.sh; y++) for (let x = 0; x < d.sw; x++) { if (inStrip(x * S, y * S)) continue; if (dist(px(a, d, x, y), px(b, d, x, y)) > thr) { rows[y]++; cols[x]++; total++; } }
  let y0 = -1; let y1 = -1; let x0 = -1; let x1 = -1;
  for (let y = 0; y < d.sh; y++) if (rows[y] >= 4) { if (y0 < 0) y0 = y; y1 = y; }
  for (let x = 0; x < d.sw; x++) if (cols[x] >= 4) { if (x0 < 0) x0 = x; x1 = x; }
  if (y0 < 0 || x0 < 0) return null;
  let inside = 0; let n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (inStrip(x * S, y * S)) continue; n++; if (dist(px(a, d, x, y), px(b, d, x, y)) > thr) inside++; }
  return { x: x0 * S, y: y0 * S, width: (x1 - x0 + 1) * S, height: (y1 - y0 + 1) * S, changedInsidePct: n ? Math.round((inside / n) * 100) : 0, changedPixels: total * S * S };
}
/** Share of the still page, outside `masks` (page rectangles) and the strip, that differs between two frames. */
function diffOutside(a, b, d, masks, thr = 60) {
  let n = 0; let diff = 0;
  for (let y = 0; y < d.sh; y++) for (let x = 0; x < d.sw; x++) {
    const X = x * S; const Y = y * S;
    if (inStrip(X, Y) || masks.some((m) => X >= m.x && X < m.x + m.width && Y >= m.y && Y < m.y + m.height)) continue;
    n++; if (dist(px(a, d, x, y), px(b, d, x, y)) > thr) diff++;
  }
  return n ? diff / n : 0;
}
const grow = (r, pad) => ({ x: r.x - pad, y: r.y - pad, width: r.width + 2 * pad, height: r.height + 2 * pad });
/** The colour most pixels of a rectangle have, in a full-size rgb24 picture. */
function modeColour(img, W, r) {
  const counts = new Map(); let best = null; let bestN = 0; let n = 0;
  for (let y = Math.max(0, Math.round(r.y)); y < r.y + r.height; y++) for (let x = Math.max(0, Math.round(r.x)); x < r.x + r.width; x++) { const i = (y * W + x) * 3; if (i + 2 >= img.length) continue; const k = (img[i] << 16) | (img[i + 1] << 8) | img[i + 2]; const c = (counts.get(k) || 0) + 1; counts.set(k, c); n++; if (c > bestN) { bestN = c; best = k; } }
  return best === null ? null : { rgb: [best >> 16, (best >> 8) & 255, best & 255], sharePct: Math.round((bestN / n) * 100) };
}
/** The rectangle that differs between two full-size pictures, outside `skip`. Specks are ignored. */
function changedRectFull(a, b, W, H, skip) {
  const rows = new Uint32Array(H); const cols = new Uint32Array(W);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (skip && x >= skip.x && x < skip.x + skip.width && y >= skip.y && y < skip.y + skip.height) continue; const i = (y * W + x) * 3; if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) { rows[y]++; cols[x]++; } }
  let y0 = -1; let y1 = -1; let x0 = -1; let x1 = -1;
  for (let y = 0; y < H; y++) if (rows[y] >= 8) { if (y0 < 0) y0 = y; y1 = y; }
  for (let x = 0; x < W; x++) if (cols[x] >= 8) { if (x0 < 0) x0 = x; x1 = x; }
  return y0 < 0 || x0 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}
/** The menu's sheet inside `r` (the rectangle of the pixels that took the background colour) and how round its corners are, in a full-size rgb24 picture. */
function sheet(img, W, H, r, bg, before) {
  // Of the background colour, and (the window's own chrome can have that colour too) not what was there before the menu.
  const is = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const i = (y * W + x) * 3; return Math.abs(img[i] - bg[0]) + Math.abs(img[i + 1] - bg[1]) + Math.abs(img[i + 2] - bg[2]) <= 12 && Math.abs(img[i] - before[i]) + Math.abs(img[i + 1] - before[i + 1]) + Math.abs(img[i + 2] - before[i + 2]) > 6; };
  const X0 = Math.max(0, Math.round(r.x)); const Y0 = Math.max(0, Math.round(r.y)); const X1 = Math.min(W, Math.round(r.x + r.width)); const Y1 = Math.min(H, Math.round(r.y + r.height));
  const rowN = []; const colN = new Uint32Array(Math.max(0, X1 - X0));
  for (let y = Y0; y < Y1; y++) { let c = 0; for (let x = X0; x < X1; x++) if (is(x, y)) { c++; colN[x - X0]++; } rowN.push(c); }
  if (!rowN.length) return null;
  const rowMax = Math.max(...rowN); const colMax = Math.max(...colN);
  if (rowMax < 40 || colMax < 20) return null;
  const ys = rowN.map((c, i) => (c >= rowMax * 0.4 ? i : -1)).filter((i) => i >= 0); const xs = [...colN].map((c, i) => (c >= colMax * 0.4 ? i : -1)).filter((i) => i >= 0);
  const b = { x: X0 + xs[0], y: Y0 + ys[0], width: xs[xs.length - 1] - xs[0] + 1, height: ys[ys.length - 1] - ys[0] + 1 };
  // A corner of radius r leaves r*r*(1 - pi/4) pixels of a square outside the sheet. The least of the four corners: a lit row near a corner only adds.
  const K = 12; const corners = [];
  for (const [cx, cy, dx, dy] of [[b.x, b.y, 1, 1], [b.x + b.width - 1, b.y, -1, 1], [b.x, b.y + b.height - 1, 1, -1], [b.x + b.width - 1, b.y + b.height - 1, -1, -1]]) {
    let out = 0; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) if (!is(cx + i * dx, cy + j * dy)) out++;
    corners.push(r1(Math.sqrt(out / (1 - Math.PI / 4))));
  }
  return { rect: b, cornerRadius: Math.min(...corners), corners };
}

/**
 * The whole screen before and with a menu: where the screen changed, the colour most of it has, the sheet and its corners.
 * `open` opens the menu and returns its press; `skip` is a screen rectangle that moves by itself. The menu is left open.
 */
async function grabMenu(open, skip, shotName) {
  const full = { x: 0, y: 0, width: SCREEN.w, height: SCREEN.h };
  const before = grabRaw(full);
  const press = await open();
  await sleep(800);
  const after = grabRaw(full);
  const menu = await menuRows();
  if (!before || !after) return { menu, press, why: 'the screen could not be grabbed' };
  if (shotName) rawPng(after, SCREEN.w, SCREEN.h, path.join(shots, `${shotName}.png`));
  const rect = changedRectFull(before, after, SCREEN.w, SCREEN.h, skip);
  if (!rect) return { menu, press, why: 'nothing changed on screen' };
  if (rect.width * rect.height > SCREEN.w * SCREEN.h * 0.4) return { menu, press, rect, why: 'most of the screen changed, not a menu-sized rectangle' };
  const bg = modeColour(after, SCREEN.w, grow(rect, -10));
  const sh = bg && sheet(after, SCREEN.w, SCREEN.h, grow(rect, 4), bg.rgb, before);
  return sh ? { menu, press, rect, background: bg.rgb, sheet: sh.rect, cornerRadius: sh.cornerRadius, corners: sh.corners } : { menu, press, rect, why: 'no sheet of one colour was found in what changed' };
}
const stripOnScreen = (t) => ({ x: t.vr.x + STRIP.x, y: t.vr.y + STRIP.y, width: STRIP.w, height: STRIP.h });

/**
 * Record `cycles` opens and closes of one menu over the fixture and read the recording.
 * closes: per cycle 'escape' or 'click'. Returns what each check needs.
 */
async function recordCycles(kind, t, closes, name, at = t.at) {
  const reg = { x: t.vr.x, y: t.vr.y, width: Math.floor(t.vr.width / 2) * 2, height: Math.floor(t.vr.height / 2) * 2 };
  const file = path.join(root, `${name}.mkv`);
  const picturesBefore = await pictures();
  const witness0 = await pageWitness(t.wcId);
  const rec = startRecording(file, reg);
  await sleep(1300);
  // Three plain presses in the page first: how long this machine takes to show a page's own answer to a press.
  const taps = [];
  for (const gapMs of [310, 395, 350]) { taps.push(await click(t.vr.x + t.away.x, t.vr.y + t.away.y, 'left', 0)); await sleep(gapMs); } // uneven: not all at one point of the display's frame
  await sleep(500);
  const cyc = [];
  for (const how of closes) {
    const before = await viewOf(t.wcId);
    const nativeBefore = await M('M.nativeMenus.length');
    const o = await openMenu(kind, t, at);
    const c = { how, tDown: o.press.tDown, tUp: o.press.tUp, pressWent: { wcId: o.press.wcId, kind: o.press.kind }, before, button: o.button || null };
    c.watch = await watchOpen(t, before, picturesBefore, c.tUp, 950);
    c.menu = await menuRows();
    c.nativeMenu = (await M('M.nativeMenus.length')) > nativeBefore;
    c.focusedOpen = await M('M.focused()');
    if (how === 'escape') { const k = await key('Escape'); c.tClose = k.at ?? await M('M.now()'); c.closeWent = k; }
    else { const k = await click(t.vr.x + t.away.x, t.vr.y + t.away.y, 'left', 40); c.tClose = k.tDown ?? await M('M.now()'); c.closeWent = { wcId: k.wcId, kind: k.kind }; }
    await sleep(1000);
    c.after = await viewOf(t.wcId);
    c.picturesAfter = (await pictures()).filter((p) => !picturesBefore.includes(p));
    c.menuAfter = await menuRows();
    if (c.menuAfter) { await page.keyboard.press('Escape').catch(() => {}); await sleep(600); c.forcedClosed = true; }
    cyc.push(c);
  }
  await sleep(400);
  const stopped = await rec.stop();
  const witness = await pageWitness(t.wcId);
  note(`${name}: recorded, ffmpeg ${short(stopped)}`);
  const times = frameTimes(file);
  const d = await decode(file, reg.width, reg.height, POINTS);
  const n = Math.min(times.length, d.frames.length);
  const fps = n > 1 ? Math.round((n - 1) / ((times[n - 1] - times[0]) / 1000)) : 0;
  const out = { kind, file, reg, cyc, n, fps, witness0, witness, times, d, strip: d.reads.slice(0, n).map(readStrip), usable: n >= 60 && fps >= 50, taps };
  if (!out.usable) return out;
  const at_ = (ms) => { let lo = 0; let hi = n - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (times[mid] <= ms) lo = mid; else hi = mid - 1; } return lo; };
  out.frameAt = at_;
  // The machine's own floor: press in the page -> the page's sync square has changed on screen.
  out.tapMs = taps.map((p) => { const want = out.strip[at_(p.tDown - 20)].sync ^ 1; for (let i = at_(p.tDown); i < n; i++) if (out.strip[i].sync === want) return r1(times[i] - p.tDown); return null; });
  for (const c of cyc) {
    const iPre = at_(c.tDown - 40); const iOpen = at_(c.tUp + 800); const iPost = at_(c.tClose + 850);
    c.frames = { pre: iPre, open: iOpen, post: iPost };
    c.rect = changedRect(d.frames[iPre], d.frames[iOpen], d);
    c.left = c.rect ? changedRect(d.frames[iPre], d.frames[iPost], d) : null;
    c.goneAfterMs = null;
    if (c.rect) {
      // Speed: the first frame in which the rectangle looks more like the open menu than like the page, and the first in which it is the open menu.
      const pre = d.frames[iPre]; const open = d.frames[iOpen]; const pts = [];
      for (let y = Math.floor(c.rect.y / S); y < (c.rect.y + c.rect.height) / S; y++) for (let x = Math.floor(c.rect.x / S); x < (c.rect.x + c.rect.width) / S; x++) if (!inStrip(x * S, y * S) && dist(px(pre, d, x, y), px(open, d, x, y)) > 60) pts.push([x, y]);
      c.firstSeenMs = null; c.fullMs = null;
      for (let i = at_(c.tDown); i <= iOpen; i++) {
        let toOpen = 0; let toPre = 0; let done = 0;
        for (const [x, y] of pts) { const p = px(d.frames[i], d, x, y); const a = dist(p, px(open, d, x, y)); toOpen += a; toPre += dist(p, px(pre, d, x, y)); if (a <= 60) done++; }
        if (c.firstSeenMs === null && toOpen < toPre) c.firstSeenMs = r1(times[i] - c.tUp);
        if (c.fullMs === null && done >= pts.length * 0.95) { c.fullMs = r1(times[i] - c.tUp); break; }
      }
      for (let i = at_(c.tClose); i <= iPost; i++) { let back = 0; for (const [x, y] of pts) if (dist(px(d.frames[i], d, x, y), px(pre, d, x, y)) <= 60) back++; if (back >= pts.length * 0.95) { c.goneAfterMs = r1(times[i] - c.tClose); break; } }
    }
  }
  // The counter: is it stepping, and is the strip there, frame by frame.
  const runs = (i0, i1) => { let longest = 0; let from = i0; const seenV = new Set(); for (let i = i0; i <= i1; i++) { seenV.add(out.strip[i].value); if (out.strip[i].value !== out.strip[from].value) from = i; longest = Math.max(longest, times[i] - times[from]); } return { ms: Math.round(times[i1] - times[i0]), values: seenV.size, longestStillMs: Math.round(longest) }; };
  out.baseline = runs(at_(times[0] + 200), at_(taps[0].tDown - 50));
  for (const c of cyc) c.live = runs(at_(c.tUp + 250), at_(c.tClose - 50));
  out.whole = runs(0, n - 1);
  // Blank or changed frames: the still page outside every menu rectangle against the first frame; and the guards.
  const masks = cyc.filter((c) => c.rect).map((c) => grow(c.rect, 30));
  out.masks = masks;
  const phase = (ms) => { for (let k = 0; k < cyc.length; k++) { const c = cyc[k]; if (ms >= c.tDown - 20 && ms < c.tUp + 300) return `open ${k + 1}`; if (ms >= c.tUp + 300 && ms < c.tClose) return `while open ${k + 1}`; if (ms >= c.tClose && ms < c.tClose + 400) return `close ${k + 1}`; } return 'between'; };
  out.flagged = [];
  for (let i = 1; i < n; i++) {
    const share = diffOutside(d.frames[i], d.frames[0], d, masks);
    const st = out.strip[i];
    if (share > 0.003 || !st.guards) out.flagged.push({ frame: i, phase: phase(times[i]), changedPct: r1(share * 100), guards: st.guards });
  }
  return out;
}
const liveOk = (l) => l.longestStillMs <= 200 && l.values >= Math.max(4, Math.floor(l.ms / STEP_MS / 2));
const menuSummary = (m) => (m ? { webContents: m.wcId, host: m.host, rows: labels(m), screen: m.screen && { x: Math.round(m.screen.x), y: Math.round(m.screen.y), width: Math.round(m.screen.width), height: Math.round(m.screen.height) } } : null);

// The lines, named once.
const KINDS = ['right-click', 'three-dot'];
const L = {
  view: (k) => `1. [${k}] while the menu is open the page's view is still in the window, visible, where it was`,
  pic: (k) => `1. [${k}] no picture of the page is showing while the menu is open`,
  live: (k) => `2. [${k}] the page under the open menu keeps running on screen (its counter keeps stepping)`,
  blank: (k) => `2. [${k}] no frame of the page outside the menu is blank or changed, at open, while open or at close`,
  on: (k) => `3. [${k}] the menu is on screen over the page, and the page is back there after it closes`,
  away: (k) => `3. [${k}] a click on the page outside the menu closes it`,
  speed: '4. [right-click] the menu is on screen within 100 ms of the button going up (the middle one of five opens)',
  rows: '5. [right-click] rows: Back, Reload, Save Page As…, Print…, View Page Source, Inspect',
  keys: '5. [right-click] ArrowDown to Reload, Enter: the page reloads and the menu is gone',
  esc: '5. [right-click] Escape closes the menu and the next key goes to the page',
  rowClick: '5. [right-click] a mouse click on the Reload row reloads the page',
  dotsEsc: '5. [three-dot] Escape closes the menu and the keyboard focus is on the Page Menu button',
  look: (k) => `6. [${k}] the menu's background colour and corner radius on screen are those of the app's own menu`,
  native: '6. no operating-system menu was asked for',
  backView: '7. [Back history] while the menu is open the view is in the window, visible, where it was, and no picture shows',
  backRows: '7. [Back history] the menu lists the earlier page',
  backOn: '7. [Back history] the menu is on screen over the page, and the page is back there after Escape',
  backLive: '7. [Back history] the page under the open menu keeps running on screen',
  edge: '8. [right-click at the bottom-right corner] the whole menu is on screen inside the window',
  edgeView: '8. [right-click at the bottom-right corner] the view stays where it was and no picture shows',
};
const kept = {}; // what later steps reuse: the recording of each kind


// ════════ The further checks ════════
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const wants = (k) => !only.length || only.includes(k);
const form = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><title>Form</title><body style="margin:0;background:#246"><input id="f" value="old words here" style="position:fixed;left:60px;top:60px;width:400px;font-size:24px"><p style="margin-top:200px;color:#fff">A page with one field.</p></body>'); });
await new Promise((r) => form.listen(0, '127.0.0.1', r));
const F = `http://127.0.0.1:${form.address().port}`;
const mainDomMenu = () => page.evaluate(() => { const ms = [...document.querySelectorAll('.context-menu')].filter((m) => m.isConnected && m.getBoundingClientRect().width > 0); if (!ms.length) return null; const m = ms[ms.length - 1]; const r = m.getBoundingClientRect(); return { rect: { x: r.left, y: r.top, width: r.width, height: r.height }, rows: [...m.querySelectorAll('.context-menu-item')].map((x) => { const b = x.getBoundingClientRect(); return { label: (x.querySelector('.context-menu-item-label') || x).textContent.trim(), x: b.left + b.width / 2, y: b.top + b.height / 2 }; }) }; });
const layerWcs = () => app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => !w.isDestroyed()).map((w) => ({ id: w.id, url: w.getURL().slice(0, 120) })));
const focusNow = async () => ({ focusedWebContents: await M('M.focused()'), mainWindowWc: await M('M.main.webContents.id'), activeInWindow: await page.evaluate(() => { const a = document.activeElement; return a ? { tag: a.tagName, cls: String(a.className).slice(0, 60), label: a.getAttribute('aria-label'), value: 'value' in a ? a.value : undefined, inFindBar: /find in page/i.test(a.getAttribute('aria-label') || ''), inZoom: !!a.closest('.br-zoom') } : null; }) });
const typeKeys = async (s) => { for (const ch of s) { await key(ch); await sleep(60); } };
const setLook = async (name) => {
  await run('workbench.action.quickOpen'); await sleep(700);
  await page.keyboard.type(name, { delay: 40 }); await sleep(1000);
  shotFull(`look-${name}-offered`);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[role="option"]')].filter((x) => x.offsetParent !== null).map((x) => { const r = x.getBoundingClientRect(); return { text: x.textContent.trim().replace(/\s+/g, ' ').slice(0, 60), x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
  const row = rows.find((r) => new RegExp(`^(theme: )?${name}\\s*mode`, "i").test(r.text));
  if (row) await page.mouse.click(row.x, row.y); else await page.keyboard.press('Escape');
  await sleep(1500);
  return rows.map((r) => r.text).slice(0, 8);
};
const lookNow = () => page.evaluate(() => ({ bodyClass: document.body.className.slice(0, 120), html: [...document.documentElement.attributes].map((a) => `${a.name}=${a.value}`).join(' ').slice(0, 200), body: [...document.body.attributes].filter((a) => a.name !== 'class' && a.name !== 'style').map((a) => `${a.name}=${a.value}`).join(' ').slice(0, 200), bg: getComputedStyle(document.body).backgroundColor }));
const FULL = { x: 0, y: 0, width: SCREEN.w, height: SCREEN.h };
const inset = (r, d) => ({ x: Math.round(r.x + d), y: Math.round(r.y + d), width: Math.round(r.width - 2 * d), height: Math.round(r.height - 2 * d) });
const bgOf = (img, r) => { const m = modeColour(img, SCREEN.w, inset(r, 6)); return m ? m.rgb : null; };

try {
  await launch();
  const win = await app.evaluate(({ screen }) => ({ bounds: globalThis.__mlp.main.getContentBounds(), scale: screen.getPrimaryDisplay().scaleFactor }));
  winOrigin = { x: win.bounds.x, y: win.bounds.y }; scale = win.scale || 1;

  if (wants('a')) await step('a', ['a1 Page Menu > Find In Page: typing goes into the find field', 'a2 Page Menu > Zoom: typing goes into the zoom field', 'a3 right-click a field > Select All: typing replaces the field text', 'a4 right-click > Reload: the next key reaches the page'], 120000, async (put) => {
    const t = await openLive('a');
    for (const [item, re, want] of [['a1 Page Menu > Find In Page: typing goes into the find field', /^find in page$/, 'inFindBar'], ['a2 Page Menu > Zoom: typing goes into the zoom field', /^zoom \(/, 'inZoom']]) {
      await click(t.vr.x + t.away.x, t.vr.y + t.away.y); await sleep(300); // the keyboard starts in the page
      const before = await focusNow();
      await openMenu('three-dot', t);
      const m = await waitMenu();
      const row = rowOf(m, re);
      if (!row || !row.screen) { put(item, false, { why: 'no such row', rows: labels(m) }); await key('Escape'); continue; }
      await click(row.screen.x + row.screen.width / 2, row.screen.y + row.screen.height / 2);
      await sleep(700);
      const after = await focusNow();
      const text = want === 'inZoom' ? '175' : 'layer';
      if (want === 'inZoom') { await key('Backspace'); await key('Backspace'); await key('Backspace'); await key('Backspace'); }
      await typeKeys(text); await sleep(400);
      const typed = await focusNow();
      const pageKeys = (await pageWitness(t.wcId)).keys;
      const menuLeft = await menuRows();
      put(item, !menuLeft && after.focusedWebContents === after.mainWindowWc && !!after.activeInWindow && after.activeInWindow[want] && after.activeInWindow.tag === 'INPUT' && String(typed.activeInWindow.value).includes(text), { menuHost: m.host, focusBeforeMenu: before.focusedWebContents, afterChoosing: after, afterTyping: typed.activeInWindow, keysThePageGot: pageKeys.slice(-8), menuStillOpen: !!menuLeft });
      await shotFull(`a-${want}`);
      await page.keyboard.press('Escape').catch(() => {}); await sleep(300);
    }
    // A field in a page: right-click it, Select All, type.
    await closeEditors();
    const before = new Set((await views()).map((v) => v.tabId));
    await run('browser.openUrl', `${F}/form`);
    const v = await waitFor(async () => (await views()).find((x) => !before.has(x.tabId) && x.kind === 'user') || null, 10000);
    const vs = await waitFor(async () => { const s = await viewOf(v.webContentsId); return s.attached && s.visible && s.bounds.width > 0 ? s : null; }, 6000);
    await sleep(800);
    await click(vs.screen.x + 200, vs.screen.y + 78); await sleep(300);
    await click(vs.screen.x + 200, vs.screen.y + 78, 'right', 0);
    const m = await waitMenu();
    const row = rowOf(m, /^select all$/);
    if (!row) put('a3 right-click a field > Select All: typing replaces the field text', false, { rows: labels(m) });
    else {
      await click(row.screen.x + row.screen.width / 2, row.screen.y + row.screen.height / 2); await sleep(600);
      const f = await M('M.focused()');
      await typeKeys('Z'); await sleep(400);
      const value = await js(v.webContentsId, 'document.getElementById("f").value');
      put('a3 right-click a field > Select All: typing replaces the field text', value === 'Z' && f === v.webContentsId, { menuHost: m.host, focusedWebContentsAfterChoosing: f, pageWebContents: v.webContentsId, fieldValueAfterTypingZ: value });
    }
    await closeEditors();
    const t2 = await openLive('a4');
    await openMenu('right-click', t2, t2.at);
    const m2 = await waitMenu(); const r2 = rowOf(m2, /^reload$/);
    if (!r2) put('a4 right-click > Reload: the next key reaches the page', false, { rows: labels(m2) });
    else {
      const loads = loadsOf(t2.url);
      await click(r2.screen.x + r2.screen.width / 2, r2.screen.y + r2.screen.height / 2);
      await waitFor(async () => loadsOf(t2.url) > loads, 5000); await sleep(1200);
      const f = await M('M.focused()');
      await typeKeys('q'); await sleep(300);
      const w = await pageWitness(t2.wcId);
      put('a4 right-click > Reload: the next key reaches the page', loadsOf(t2.url) > loads && w.keys.includes('q'), { reloaded: loadsOf(t2.url) > loads, focusedWebContents: f, pageWebContents: t2.wcId, keysThePageGot: w.keys });
    }
  });

  if (wants('b')) await step('b', ['b1 the app is in a light look', 'b2 light: the menu over a page has the background of a context menu elsewhere', 'b3 dark and light menus over a page differ (the reading can tell them apart)'], 150000, async (put) => {
    const t = await openLive('b');
    const read = async (tag) => {
      await click(t.vr.x + t.away.x, t.vr.y + t.away.y); await sleep(300);
      await openMenu('right-click', t, t.at);
      const m = await waitMenu(); await sleep(700);
      const img = grabRaw(FULL); if (img) rawPng(img, SCREEN.w, SCREEN.h, path.join(shots, `b-${tag}-over-page.png`));
      const over = m && m.screen && img ? bgOf(img, m.screen) : null;
      await key('Escape'); await sleep(600);
      // Elsewhere: the tab's own menu, in the main window.
      // Elsewhere: a file's own menu in the Explorer, in the main window and clear of the page.
      const file = await page.evaluate(() => { const x = [...document.querySelectorAll('.part-sidebar *, [class*="sidebar"] *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'note.md' && e.offsetParent !== null && e.getBoundingClientRect().top > 340); if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left + 4, y: r.top + r.height / 2 }; });
      if (!file) throw new Error('note.md is not in the Explorer');
      await page.mouse.click(file.x, file.y + 120, { button: 'right' }); await sleep(900);
      const dm = await mainDomMenu();
      const img2 = grabRaw(FULL); if (img2) rawPng(img2, SCREEN.w, SCREEN.h, path.join(shots, `b-${tag}-elsewhere.png`));
      const else_ = dm && img2 ? bgOf(img2, { x: winOrigin.x + dm.rect.x, y: winOrigin.y + dm.rect.y, width: dm.rect.width, height: dm.rect.height }) : null;
      await page.keyboard.press('Escape'); await sleep(500);
      return { overPage: over, overPageHost: m && m.host, overPageRect: m && m.screen, elsewhere: else_, elsewhereRows: dm && dm.rows.map((r) => r.label).slice(0, 3) };
    };
    const dark = await read('dark');
    const lookBefore = await lookNow();
    const offered = await setLook('Light');
    const look = await lookNow();
    put('b1 the app is in a light look', look.bg !== lookBefore.bg, { before: lookBefore, quickOpenOffered: offered, after: look });
    const light = await read('light');
    const same = (p, q) => !!p && !!q && Math.max(...p.map((v, i) => Math.abs(v - q[i]))) <= 3;
    put('b2 light: the menu over a page has the background of a context menu elsewhere', same(light.overPage, light.elsewhere), { light, dark });
    put('b3 dark and light menus over a page differ (the reading can tell them apart)', !!dark.overPage && !!light.overPage && !same(dark.overPage, light.overPage), { dark: dark.overPage, light: light.overPage });
    await setLook('Dark');
  });

  if (wants('c')) await step('c', ['c1 resizing the window closes the open menu', 'c2 after the resize the page view is where the pane says', 'c3 the next right-click opens a menu at the pointer'], 90000, async (put) => {
    const t = await openLive('c');
    const paneRect = () => page.evaluate(() => { const c = [...document.querySelectorAll('.br-content')].find((e) => e.offsetParent !== null); const r = c.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; });
    await openMenu('right-click', t, t.at);
    const m = await waitMenu();
    const v0 = await viewOf(t.wcId); const pr0 = await paneRect();
    await app.evaluate(() => { globalThis.__mlp.main.setSize(1200, 780); });
    await sleep(1500);
    const left = await menuRows();
    const img = grabRaw(FULL); if (img) rawPng(img, SCREEN.w, SCREEN.h, path.join(shots, 'c-after-resize.png'));
    put('c1 resizing the window closes the open menu', !!m && !left, { opened: !!m, menuAfterResize: left && { rows: labels(left), screen: left.screen, host: left.host } });
    if (left) { await key('Escape'); await sleep(500); }
    const v1 = await viewOf(t.wcId); const pr = await paneRect();
    put('c2 after the resize the page view is where the pane says', v1.attached && v1.visible && !sameBounds(v1.bounds, v0.bounds) && ['x', 'y', 'width', 'height'].every((k) => v1.bounds[k] - pr[k] === v0.bounds[k] - pr0[k]), { viewBefore: v0.bounds, paneContentBefore: pr0, viewAfter: v1, paneContentAfter: pr, pictures: await pictures(), pageRunning: (await pageWitness(t.wcId)).raf });
    const at = { x: Math.round(v1.screen.width * 0.5), y: Math.round(v1.screen.height * 0.3) };
    await click(v1.screen.x + at.x, v1.screen.y + at.y, 'right', 0);
    const m2 = await waitMenu(); await sleep(500);
    const img2 = grabRaw(FULL); if (img2) rawPng(img2, SCREEN.w, SCREEN.h, path.join(shots, 'c-menu-after-resize.png'));
    const px = v1.screen.x + at.x; const py = v1.screen.y + at.y;
    put('c3 the next right-click opens a menu at the pointer', !!m2 && !!m2.screen && Math.abs(m2.screen.x - px) <= 12 && Math.abs(m2.screen.y - py) <= 12, { pointer: { x: px, y: py }, menu: m2 && m2.screen, rows: labels(m2), host: m2 && m2.host });
    await key('Escape'); await sleep(400);
    await app.evaluate((_e, s) => { globalThis.__mlp.main.setSize(s.w, s.h); }, SCREEN); await sleep(800);
  });

  if (wants('d')) await step('d', ['d1 switching tab by command leaves no menu on screen'], 90000, async (put) => {
    await run('file.openFile', path.join(workspace, 'note.md')); await sleep(1200);
    const t = await openLive('d');
    const tabsBefore = await page.evaluate(() => [...document.querySelectorAll('.ui-tab')].filter((e) => e.offsetParent !== null).map((e) => `${e.classList.contains('ui-tab--active') ? '*' : ''}${e.textContent.trim().slice(0, 20)}`));
    await openMenu('right-click', t, t.at);
    const m = await waitMenu(); await sleep(400);
    const before = grabRaw(FULL);
    await run('workbench.action.nextEditor'); await sleep(1500);
    const tabsAfter = await page.evaluate(() => [...document.querySelectorAll('.ui-tab')].filter((e) => e.offsetParent !== null).map((e) => `${e.classList.contains('ui-tab--active') ? '*' : ''}${e.textContent.trim().slice(0, 20)}`));
    const left = await menuRows(); const dom = await mainDomMenu();
    const img = grabRaw(FULL); if (img) rawPng(img, SCREEN.w, SCREEN.h, path.join(shots, 'd-after-switch.png'));
    if (before) rawPng(before, SCREEN.w, SCREEN.h, path.join(shots, 'd-menu-open.png'));
    // On screen: is the menu's sheet colour still where the menu was?
    const was = m && m.screen && before ? bgOf(before, m.screen) : null; const now = m && m.screen && img ? bgOf(img, m.screen) : null;
    const hosts = await M('M.hosts().filter((h) => h.kind === "view").map((h) => ({ id: h.id, visible: h.visible, w: h.rect.width, h: h.rect.height }))');
    put('d1 switching tab by command leaves no menu on screen', !!m && tabsBefore.join() !== tabsAfter.join() && !left && !dom, { opened: !!m, tabsBefore, tabsAfter, menuFoundAfter: left && { rows: labels(left), host: left.host, screen: left.screen }, mainDomMenuAfter: dom && dom.rows.length, colourWhereTheMenuWas: { withMenu: was, afterSwitch: now }, views: hosts, pageView: await viewOf(t.wcId) });
    if (left) {
      await sleep(3000);
      const later = await menuRows();
      saw('d2 three seconds later, is the menu still there', { still: !!later });
      // A press on the note, clear of the menu, as a person would do next.
      const hit = await click(winOrigin.x + 520, winOrigin.y + 600); await sleep(800);
      const afterPress = await menuRows();
      shotFull('d-after-press');
      saw('d3 after a press on the other tab, clear of the menu', { pressWentTo: hit, menuStillThere: !!afterPress, focusedWebContents: await M('M.focused()'), mainWindowWc: await M('M.main.webContents.id') });
      if (afterPress) { await key('Escape'); await sleep(400); saw('d4 after Escape', { menuStillThere: !!(await menuRows()) }); }
    }
  });

  if (wants('e')) await step('e', ['e1 a menu-layer webContents exists while the Browser is on and has shown a menu', 'e2 turned off: no menu-layer webContents is left', 'e3 turned on again: right-click opens a menu and its row runs'], 120000, async (put) => {
    const t = await openLive('e');
    await openMenu('right-click', t, t.at); const m = await waitMenu(); await key('Escape'); await sleep(500);
    const on = await layerWcs();
    put('e1 a menu-layer webContents exists while the Browser is on and has shown a menu', !!m && on.some((w) => /menu-layer/.test(w.url)), { webContents: on });
    await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', false); });
    await sleep(2500);
    const off = await layerWcs();
    const cmdOff = await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand?.('browser.openUrl'));
    await shotFull('e-off');
    put('e2 turned off: no menu-layer webContents is left', cmdOff === false && !off.some((w) => /menu-layer/.test(w.url)), { browserCommandStillThere: cmdOff, webContents: off, viewsInWindow: await M('M.hosts().filter((h) => h.kind === "view").length') });
    await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
    for (let i = 0; i < 100; i++) { if (await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand?.('browser.openUrl'))) break; await sleep(100); }
    await sleep(1500); await closeEditors();
    const t2 = await openLive('e2');
    await openMenu('right-click', t2, t2.at); const m2 = await waitMenu(); const r = rowOf(m2, /^reload$/);
    const loads = loadsOf(t2.url);
    if (r) { await click(r.screen.x + r.screen.width / 2, r.screen.y + r.screen.height / 2); await waitFor(async () => loadsOf(t2.url) > loads, 5000); }
    await sleep(500);
    put('e3 turned on again: right-click opens a menu and its row runs', !!m2 && !!r && loadsOf(t2.url) > loads && !(await menuRows()), { rows: labels(m2), host: m2 && m2.host, reloadRan: loadsOf(t2.url) > loads, webContents: (await layerWcs()).filter((w) => /menu-layer/.test(w.url)) });
  });

  if (wants('f')) await step('f', ['f1 the setting took', 'f2 setting off: right-click opens a .context-menu in the main window, none in a view', 'f3 setting off: a row of it runs and Escape closes it'], 120000, async (put) => {
    const cfgSvc = () => page.evaluate(async () => { const c = window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }); return c.inspect ? c.inspect('browser.menusAbovePage').value : c.getConfiguration('browser').get('menusAbovePage'); });
    const was = await cfgSvc();
    const set = await page.evaluate(async () => { const c = window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }); try { await c._updateValue('browser.menusAbovePage', false); return true; } catch (e) { return String(e && e.message || e); } });
    await sleep(600);
    const now = await cfgSvc();
    put('f1 the setting took', now === false && was !== false, { before: was, updateSaid: set, after: now });
    const t = await openLive('f');
    await openMenu('right-click', t, t.at); await sleep(1200);
    const dom = await mainDomMenu(); const any = await M('M.menus()');
    await shotFull('f-old-menu');
    const inViews = any.filter((x) => x.host && x.host.kind === 'view');
    put('f2 setting off: right-click opens a .context-menu in the main window, none in a view', !!dom && dom.rows.length > 0 && inViews.length === 0, { mainDomRows: dom && dom.rows.map((r) => r.label), roleMenusInViews: inViews.map((x) => ({ wc: x.wcId, rows: x.rows.length })), pictures: await pictures(), pageView: await viewOf(t.wcId) });
    await page.keyboard.press('Escape'); await sleep(900);
    const closed = !(await mainDomMenu());
    await openMenu('right-click', t, t.at); await sleep(1200);
    const dom2 = await mainDomMenu(); const r = dom2 && dom2.rows.find((x) => /^reload$/i.test(x.label));
    const loads = loadsOf(t.url);
    if (r) { await page.mouse.click(r.x, r.y); await waitFor(async () => loadsOf(t.url) > loads, 5000); }
    await sleep(900);
    put('f3 setting off: a row of it runs and Escape closes it', closed && !!r && loadsOf(t.url) > loads && !(await mainDomMenu()), { escapeClosedIt: closed, reloadRow: !!r, reloadRan: loadsOf(t.url) > loads, menuLeft: !!(await mainDomMenu()), pageViewAfter: await viewOf(t.wcId), picturesAfter: await pictures() });
    await page.evaluate(async () => { const c = window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }); await c._updateValue('browser.menusAbovePage', true); });
  });

  if (wants('g')) await step('g', ['g1 on the new-tab page the Page Menu is a .context-menu in the main window'], 60000, async (put) => {
    await run('browser.newTab'); await sleep(2000);
    const b = await pageButton('Page Menu');
    const vs = await views();
    await page.mouse.click(b.x, b.y); await sleep(1000);
    const dom = await mainDomMenu(); const any = await M('M.menus()');
    await shotFull('g-newtab-menu');
    const inViews = any.filter((x) => x.host && x.host.kind === 'view');
    put('g1 on the new-tab page the Page Menu is a .context-menu in the main window', !!dom && dom.rows.some((r) => /^new tab$/i.test(r.label)) && inViews.length === 0, { address: await page.evaluate(() => { const p = [...document.querySelectorAll('.br-pane')].find((x) => x.offsetParent !== null); const i = p && p.querySelector('input'); return i ? i.value : null; }), views: vs.map((v) => ({ kind: v.kind, url: v.url })), mainDomRows: dom && dom.rows.map((r) => r.label), roleMenusInViews: inViews.map((x) => ({ wc: x.wcId, rows: x.rows.map((r) => r.label).slice(0, 4) })) });
    await page.keyboard.press('Escape'); await sleep(300);
  });
  if (wants('h')) await step('h', ['h1 right-click by mouse: no row is lit at open', 'h2 right-click by mouse, then Enter: nothing runs and the menu closes', 'h3 right-click by mouse, Down, Enter: the page reloads', 'h4 menu opened by Shift+F10 in the page: the first enabled row is lit'], 120000, async (put) => {
    const t = await openLive('h');
    const lit = (m) => (m ? m.rows.filter((r) => r.active).map((r) => r.label) : null);
    const state = async () => ({ loads: loadsOf(t.url), prints: await M('M.prints.length'), dialogs: await M('M.dialogs.length'), tabs: (await views()).length, url: (await wcInfo(t.wcId)).url, source: (await page.evaluate(() => document.querySelectorAll('.ui-tab').length)) });
    await openMenu('right-click', t, t.at);
    const m = await waitMenu(); await sleep(400);
    const m1 = await menuRows();
    put('h1 right-click by mouse: no row is lit at open', !!m1 && lit(m1).length === 0, { rows: labels(m1), lit: lit(m1), focusedWebContents: await M('M.focused()'), menuWebContents: m1 && m1.wcId });
    shotFull('h-mouse-open');
    const s0 = await state();
    const k = await key('Enter'); await sleep(1500);
    const s1 = await state(); const left = await menuRows();
    put('h2 right-click by mouse, then Enter: nothing runs and the menu closes', !!m && !left && JSON.stringify(s0) === JSON.stringify(s1), { enterWentTo: k, before: s0, after: s1, menuLeft: left && labels(left) });
    if (left) { await key('Escape'); await sleep(400); }
    await click(t.vr.x + t.away.x, t.vr.y + t.away.y); await sleep(300);
    await openMenu('right-click', t, t.at); await waitMenu(); await sleep(300);
    const kd = await key('Down'); await sleep(250);
    const m2 = await menuRows(); const loads = loadsOf(t.url);
    const ke = await key('Enter');
    const re = await waitFor(async () => loadsOf(t.url) > loads, 5000); await sleep(600);
    put('h3 right-click by mouse, Down, Enter: the page reloads', lit(m2) && lit(m2).join() === 'Reload' && !!re && !(await menuRows()), { downWentTo: kd, litAfterDown: lit(m2), enterWentTo: ke, reloaded: !!re, menuLeft: !!(await menuRows()) });
    await sleep(800);
    await click(t.vr.x + t.away.x, t.vr.y + t.away.y); await sleep(300);
    await app.evaluate(async ({ webContents }, id) => { const wc = webContents.fromId(id); wc.sendInputEvent({ type: 'keyDown', keyCode: 'F10', modifiers: ['shift'] }); await new Promise((r) => setTimeout(r, 20)); wc.sendInputEvent({ type: 'keyUp', keyCode: 'F10', modifiers: ['shift'] }); }, t.wcId);
    const m3 = await waitMenu(); await sleep(400); const m4 = await menuRows();
    shotFull('h-key-open');
    const firstEnabled = m4 && (m4.rows.find((r) => !r.disabled) || {}).label;
    put('h4 menu opened by Shift+F10 in the page: the first enabled row is lit', !!m3 && !!m4 && lit(m4).join() === firstEnabled, { rows: labels(m4), lit: lit(m4), firstEnabled });
    await key('Escape'); await sleep(400);
  });

  if (wants('i')) await step('i', ['i1 control: not in full screen, a toast or the quick open over the pane takes the page view out of sight', 'i2 the page goes HTML full screen', 'i3 in full screen with a toast up: the page view stays on screen', 'i4 in full screen with the quick open up: the page view stays on screen'], 150000, async (put) => {
    const t = await openLive('i');
    const GREEN = (c) => !!c && Math.abs(c[0] - 31) < 12 && Math.abs(c[1] - 138) < 12 && Math.abs(c[2] - 58) < 12;
    const toast = (msg) => page.evaluate((msg) => { void window.__parallx_workbench__._services.get({ id: 'INotificationService' }).notify('info', msg, [{ title: 'Keep' }], 'probe', 60000); }, msg);
    const untoast = () => page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'INotificationService' }).dismissAll());
    const read = async (name) => { const v = await viewOf(t.wcId); const img = grabRaw(FULL); if (img) rawPng(img, SCREEN.w, SCREEN.h, path.join(shots, `${name}.png`)); const w = await pageWitness(t.wcId); return { view: v, pictures: await pictures(), pageVisibility: w.vis, fullscreenElement: await js(t.wcId, '!!document.fullscreenElement'), toastOnScreen: await page.evaluate(() => { const e = [...document.querySelectorAll('[class*="notification"], [class*="toast"]')].find((x) => x.offsetParent !== null && x.getBoundingClientRect().width > 50 && /probe toast/.test(x.textContent)); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }), img }; };
    const inSight = (r) => r.view.attached && r.view.visible && r.view.bounds.x >= 0 && r.view.bounds.width > 100;
    // control
    await toast('probe toast one'); await sleep(1500);
    const c1 = await read('i-control-toast'); delete c1.img;
    await untoast(); await sleep(800);
    await run('workbench.action.quickOpen'); await sleep(1500);
    const c2 = await read('i-control-quickopen'); delete c2.img;
    await page.keyboard.press('Escape'); await sleep(1000);
    put('i1 control: not in full screen, a toast or the quick open over the pane takes the page view out of sight', !inSight(c1) || !inSight(c2), { withToast: c1, withQuickOpen: c2 });
    // full screen, asked by the page with a user gesture
    await js(t.wcId, 'document.documentElement.requestFullscreen().then(() => true, (e) => String(e))');
    const on = await waitFor(async () => (await js(t.wcId, '!!document.fullscreenElement')) === true, 4000); await sleep(1200);
    const f0 = await read('i-fullscreen'); const img0 = f0.img; delete f0.img;
    const at = (img, x, y) => (img ? [img[(y * SCREEN.w + x) * 3], img[(y * SCREEN.w + x) * 3 + 1], img[(y * SCREEN.w + x) * 3 + 2]] : null);
    const PTS = [[700, 500], [1000, 700], [300, 650]];
    put('i2 the page goes HTML full screen', !!on && inSight(f0) && f0.view.bounds.width >= SCREEN.w - 4, { fullscreenElement: !!on, ...f0, pixels: PTS.map(([x, y]) => at(img0, x, y)) });
    await toast('probe toast two'); await sleep(1800);
    const f1 = await read('i-fullscreen-toast'); const img1 = f1.img; delete f1.img;
    put('i3 in full screen with a toast up: the page view stays on screen', inSight(f1) && sameBounds(f1.view.bounds, f0.view.bounds) && f1.fullscreenElement === true && PTS.every(([x, y]) => GREEN(at(img1, x, y))), { ...f1, pixels: PTS.map(([x, y]) => at(img1, x, y)) });
    await untoast(); await sleep(600);
    await run('workbench.action.quickOpen'); await sleep(1800);
    const f2 = await read('i-fullscreen-quickopen'); const img2 = f2.img; delete f2.img;
    put('i4 in full screen with the quick open up: the page view stays on screen', inSight(f2) && sameBounds(f2.view.bounds, f0.view.bounds) && f2.fullscreenElement === true && PTS.every(([x, y]) => GREEN(at(img2, x, y))), { ...f2, pixels: PTS.map(([x, y]) => at(img2, x, y)) });
    await page.keyboard.press('Escape').catch(() => {}); await sleep(500);
    await js(t.wcId, 'document.fullscreenElement && document.exitFullscreen().catch(() => {}); true').catch(() => {}); await sleep(800);
    await app.evaluate(() => { const w = globalThis.__mlp.main; if (w.isFullScreen()) w.setFullScreen(false); }); await sleep(500);
  });
  const J_AT = [0, 1, 3];
  if (wants('j')) await step('j', J_AT.flatMap((n) => [`j1 [${n} tabs before it] the page tab's own menu is whole on screen over the page`, `j2 [${n} tabs before it] after Escape the live page is back at its place`]), 180000, async (put) => {
    for (const n of J_AT) {
      const A1 = `j1 [${n} tabs before it] the page tab's own menu is whole on screen over the page`; const A2 = `j2 [${n} tabs before it] after Escape the live page is back at its place`;
      await closeEditors();
      for (let k = 0; k < n; k++) { const f = path.join(workspace, `filler-${k}.md`); await fs.writeFile(f, `# Filler ${k}\n`); await run('file.openFile', f); await sleep(700); }
      const t = await openLive(`j${n}`);
      const v0 = await viewOf(t.wcId);
      const tab = await page.evaluate((id) => { const x = [...document.querySelectorAll(`.ui-tab[data-tab-id$="${id}"]`)].find((e) => e.offsetParent !== null); if (!x) return null; const r = x.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), active: x.classList.contains('ui-tab--active') }; }, t.tabId);
      if (!tab) { put(A1, false, { why: 'the page tab was not found in the tab strip' }); continue; }
      await page.mouse.click(tab.x, tab.y, { button: 'right' }); await sleep(1200);
      const dm = await mainDomMenu();
      const img = grabRaw(FULL); if (img) rawPng(img, SCREEN.w, SCREEN.h, path.join(shots, `j-${n}-tab-menu.png`));
      const v1 = await viewOf(t.wcId); const pics = await pictures();
      if (!dm || !img) { put(A1, false, { why: dm ? 'the screen could not be grabbed' : 'no .context-menu opened on the tab', tab }); await page.keyboard.press('Escape'); continue; }
      // On screen, inside the menu's rectangle: no pixel of the page (its green ground, its pale link box) may show.
      const R = { x: Math.round(winOrigin.x + dm.rect.x) + 3, y: Math.round(winOrigin.y + dm.rect.y) + 3, w: Math.round(dm.rect.width) - 6, h: Math.round(dm.rect.height) - 6 };
      let pagePixels = 0; let lowestPage = null;
      for (let y = R.y; y < R.y + R.h; y++) for (let x = R.x; x < R.x + R.w; x++) { const o = (y * SCREEN.w + x) * 3; const r = img[o], g = img[o + 1], b = img[o + 2]; if ((g > r + 50 && g > b + 30) || (r > 240 && g > 240 && b > 200 && b < 235)) { pagePixels++; if (lowestPage === null) lowestPage = { x, y }; } }
      const overlapsPage = R.y + R.h > v0.screen.y && R.x + R.w > v0.screen.x;
      const bg = bgOf(img, { x: R.x, y: R.y, width: R.w, height: R.h });
      put(A1, overlapsPage && dm.rows.length >= 5 && pagePixels === 0, { tab, menuOnScreen: R, rows: dm.rows.map((r) => r.label), menuHangsOverThePage: overlapsPage, pagePixelsInsideTheMenu: pagePixels, firstAt: lowestPage, commonColourInside: bg, pageViewWhileOpen: v1, pictures: pics });
      await page.keyboard.press('Escape'); await sleep(1200);
      const v2 = await viewOf(t.wcId); const img2 = grabRaw(FULL); const pics2 = await pictures();
      const w1 = await pageWitness(t.wcId); await sleep(300); const w2 = await pageWitness(t.wcId);
      // The page's ground, live, at a point the menu covered (clear of the fixture's boxes and grid lines).
      const px = Math.round(v0.screen.x + 30); const py = Math.round(v0.screen.y + 30); const o = (py * SCREEN.w + px) * 3;
      const c = img2 ? [img2[o], img2[o + 1], img2[o + 2]] : null;
      put(A2, !(await mainDomMenu()) && v2.attached && v2.visible && sameBounds(v2.bounds, v0.bounds) && pics2.length === 0 && w2.raf > w1.raf && !!c && Math.abs(c[0] - 31) < 12 && Math.abs(c[1] - 138) < 12 && Math.abs(c[2] - 58) < 12, { viewBefore: v0.bounds, viewAfter: v2, pictures: pics2, pageFramesIn300ms: w2.raf - w1.raf, pixelOnThePage: c, pageSawVisibility: w2.vis });
    }
  });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  line('the probe ran to its end', 'FAIL', String(err?.message ?? err).split('\n')[0]);
} finally {
  await within(15000, 'close', app?.close() ?? Promise.resolve()).catch(() => { try { app.process().kill('SIGKILL'); } catch { /* gone */ } });
  srv.close(); form.close();
}

function shotFull(name) { const img = grabRaw(FULL); if (img) rawPng(img, SCREEN.w, SCREEN.h, path.join(shots, `${name}.png`)); }
const count = (s) => results.filter((r) => r.status === s).length;
await fs.writeFile(path.join(root, 'report.json'), JSON.stringify({ results, errors }, null, 2));
console.log(`\n[probe] page errors in the app window: ${errors.length}`);
for (const e of errors.slice(0, 6)) console.log('  ' + e);
console.log(`[probe] ${count('ok')} ok, ${count('FAIL')} FAIL, ${count('NOT RUN')} NOT RUN`);
console.log(`[probe] shots: ${shots}`);
process.exit(count('FAIL') ? 1 : 0);
