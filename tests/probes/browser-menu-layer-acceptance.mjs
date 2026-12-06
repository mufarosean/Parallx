// browser-menu-layer-acceptance.mjs: @acceptance for the Browser's menus that open over a web page.
//
// Written from the owner's request before any of it is built, by a verifier;
// the builder does not edit it. His words (2026-12-06): "the right click menu
// is slow, there is a noticeable delay when I click and when the menu shows
// up. Second the three dot menu causes browser to flash white still." And, on
// being told the app takes a picture of the page, hides the page and draws the
// menu over the picture: "Why is a page being captured when we right click
// menu? ... Obviously, this is not the first time a browser has been built."
//
// The requirement: the page's right-click menu, the three-dot Page Menu and the
// Back / Forward history menus are drawn ABOVE the live page, as browsers do:
// no picture of the page, and the page never hidden, moved or replaced. The
// menus keep Parallx's own look.
//
// Nothing here assumes how the menu is built. It is found the way a person
// finds it:
//   - on the screen: a 60 fps recording of the page's rectangle (ffmpeg
//     x11grab). The fixture page is still everywhere except one small strip,
//     so the menu is the rectangle of pixels that changed outside that strip;
//   - its rows: every webContents of the app is searched for a visible
//     role=menu with role=menuitem rows (open shadow roots included), and a
//     row's place on screen is the place of its webContents in the window's
//     view tree (or of its own window) plus the row's rectangle.
// Input is what a person's hands do: a mouse press goes to whichever view is
// topmost at that point of the screen (other windows, then the window's child
// views from the top down, then the window's own page) and focuses it, as a
// real press does; a key goes to whichever webContents Electron reports as
// holding the keyboard focus. Both through webContents.sendInputEvent.
//
// The fixture page ("Layer one") shows, in one strip on the left, a 10-bit
// counter drawn as black and white squares between a magenta and a cyan guard
// square; it steps 20 times a second. A recording in which the counter stops
// is a picture of the page; a frame without the guards is a blank page.
//
//   mkdir -p test-results && xvfb-run -a -s "-screen 0 1400x900x24" \
//     node tests/probes/browser-menu-layer-acceptance.mjs test-results/menu-layer
//
// One line per check: ok, FAIL with what came back, or NOT RUN with why. A
// count at the end, <outDir>/report.json, frames under <outDir>/shots. Exit 1
// on any FAIL.
//
// What the screen checks need: Linux, a display, ffmpeg with x11grab, a
// display scale of 1. Without them they are NOT RUN and the checks read from
// the app (the view's place in the window, the rows, the keys) still run. The
// recording is of a software-rendered virtual display: it shows a page that is
// hidden, frozen, blank or late, but not what a graphics card on Windows does
// between two frames; that only the owner's machine shows.
//
// Speed (check 4): press and release of the right button are sent together,
// and the time runs from the release to the first recorded frame in which the
// menu's rectangle looks more like the open menu than like the page. Five
// opens; the middle one is held to 100 ms. Three plain presses in the page
// first show how long this display takes to show a page's own answer to a
// press; if that cannot be read sensibly the check is NOT RUN.
//
// Limits of this run, said once: no window manager runs under xvfb, so a menu
// that is its own top-level window may not be given the keyboard there; rows
// inside a closed shadow root cannot be read; the look is compared in the
// theme the app starts in.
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

try {
  note(`fixture at ${A}`);
  await launch();
  const win = await app.evaluate(({ screen }) => ({ bounds: globalThis.__mlp.main.getContentBounds(), scale: screen.getPrimaryDisplay().scaleFactor }));
  winOrigin = { x: win.bounds.x, y: win.bounds.y }; scale = win.scale || 1;
  note(`window ${short(win)}`);

  // ═══ 1, 2, 3 (and 4 for the right-click): opens and closes of each menu, recorded ═══
  for (const kind of KINDS) {
    const items = [L.view(kind), L.pic(kind), L.live(kind), L.blank(kind), L.on(kind), L.away(kind), ...(kind === 'right-click' ? [L.speed] : [])];
    await step(`${kind}: opens and closes`, items, 180000, async (put, skip) => {
      const t = await openLive(kind === 'right-click' ? 'rc' : 'dots');
      if (kind === 'three-dot') { const b = await pageButton('Page Menu'); if (!b || !b.lastOfToolbar) throw new Error(`the Page Menu button is not the last button of .br-toolbar: ${short(b)}`); }
      const why = noScreen();
      let R;
      if (why) {
        // No recording here: the opens and closes still run, for what the app itself says.
        R = { cyc: [], usable: false, witness0: await pageWitness(t.wcId) };
        const picturesBefore = await pictures();
        for (const how of ['escape', 'click', 'escape']) {
          const before = await viewOf(t.wcId);
          const o = await openMenu(kind, t, t.at);
          const c = { how, before, tUp: o.press.tUp };
          c.watch = await watchOpen(t, before, picturesBefore, c.tUp, 950);
          c.menu = await menuRows();
          if (how === 'escape') await key('Escape'); else await click(t.vr.x + t.away.x, t.vr.y + t.away.y);
          await sleep(1000);
          c.after = await viewOf(t.wcId); c.picturesAfter = (await pictures()).filter((p) => !picturesBefore.includes(p)); c.menuAfter = await menuRows();
          if (c.menuAfter) { await page.keyboard.press('Escape').catch(() => {}); await sleep(600); }
          R.cyc.push(c);
        }
        R.witness = await pageWitness(t.wcId);
      } else R = await recordCycles(kind, t, kind === 'right-click' ? ['escape', 'click', 'escape', 'click', 'click'] : ['escape', 'click', 'escape'], kind === 'right-click' ? 'rec-right-click' : 'rec-three-dot'); // two more of the right-click, for the speed
      kept[kind] = { R, t };
      const cyc = R.cyc;
      const opened = cyc.map((c) => !!c.menu || !!c.rect);
      saw(`[${kind}] the menu, as found`, { rowsFoundIn: menuSummary(cyc[0].menu), onScreen: cyc.map((c) => c.rect || null), pressWentTo: cyc[0].pressWent, closeWentTo: cyc.map((c) => c.closeWent), focusWhileOpen: cyc.map((c) => c.focusedOpen), pageView: t.wcId });
      if (!opened.every(Boolean)) { for (const it of items) put(it, false, { why: 'the menu did not open on every try, so nothing was measured', opened, rows: cyc.map((c) => labels(c.menu)) }); return; }

      // 1. The view and the picture.
      const viewBad = cyc.flatMap((c, k) => c.watch.bad.filter((b) => !b.attached || !b.visible || !sameBounds(b.bounds, c.before.bounds)).map((b) => ({ open: k + 1, afterMs: b.afterMs, attached: b.attached, visible: b.visible, bounds: b.bounds })));
      const afterBad = cyc.map((c, k) => ({ open: k + 1, ...c.after })).filter((a, k) => !a.attached || !a.visible || !sameBounds(a.bounds, cyc[k].before.bounds));
      // What the page itself saw since before the first open.
      const visSince = (R.witness.vis || []).slice((R.witness0.vis || []).length); const resizes = R.witness.resizes - R.witness0.resizes;
      const hid = visSince.includes('hidden');
      put(L.view(kind), cyc.every((c) => c.watch.samples >= 4) && viewBad.length === 0 && afterBad.length === 0 && !hid && resizes === 0, { boundsBefore: cyc[0].before.bounds, samplesPerOpen: cyc.map((c) => c.watch.samples), badSamples: viewBad.length, firstBad: viewBad.slice(0, 3), afterClose: afterBad, pageSaw: { visibility: visSince, resizes } });
      const picBad = cyc.flatMap((c, k) => c.watch.bad.filter((b) => b.pictures.length).map((b) => ({ open: k + 1, afterMs: b.afterMs, pictures: b.pictures })));
      const picLeft = cyc.flatMap((c, k) => (c.picturesAfter.length ? [{ open: k + 1, oneSecondAfterClose: c.picturesAfter }] : []));
      put(L.pic(kind), picBad.length === 0 && picLeft.length === 0, { samplesWithAPicture: picBad.length, first: picBad.slice(0, 2), left: picLeft });

      // 3 (the part the rows answer): closing by a click on the page.
      const byClick = cyc[1];
      const stillThere = cyc.map((c) => !!c.menuAfter);
      if (why) {
        for (const it of [L.live(kind), L.blank(kind), L.on(kind), ...(kind === 'right-click' ? [L.speed] : [])]) skip(it, why);
        put(L.away(kind), !!byClick.menu && !byClick.menuAfter, { rowsBefore: labels(byClick.menu), rowsAfter: labels(byClick.menuAfter), note: 'read from the rows only: no screen recording here' });
        return;
      }
      if (!R.usable) { for (const it of [L.live(kind), L.blank(kind), L.on(kind), L.away(kind), ...(kind === 'right-click' ? [L.speed] : [])]) skip(it, `the screen capture could not keep up (${R.n} frames at ${R.fps} fps): rerun on a less loaded machine`); return; }
      for (const [k, c] of cyc.entries()) { framePng(R.file, c.frames.open, path.join(shots, `${kind}-open-${k + 1}.png`)); if (k === 0) { framePng(R.file, c.frames.pre, path.join(shots, `${kind}-before.png`)); framePng(R.file, c.frames.post, path.join(shots, `${kind}-after-close.png`)); } }

      // 2. Live, and never blank.
      const baseOk = liveOk(R.baseline);
      if (!baseOk) skip(L.live(kind), `before any menu the recording itself does not show the counter stepping (${short(R.baseline)}): this display cannot show it`);
      else put(L.live(kind), cyc.every((c) => liveOk(c.live)), { beforeAnyMenu: R.baseline, whileOpen: cyc.map((c) => c.live), wholeRecording: R.whole, pageFramesDrawn: R.witness.raf - R.witness0.raf, capturedFps: R.fps });
      const byPhase = {}; for (const f of R.flagged) byPhase[f.phase] = (byPhase[f.phase] || 0) + 1;
      const worst = [...R.flagged].sort((x, y) => y.changedPct - x.changedPct).slice(0, 4);
      const savedBad = worst.slice(0, 3).map((f) => framePng(R.file, f.frame, path.join(shots, `${kind}-changed-frame-${f.frame}.png`)));
      put(L.blank(kind), R.flagged.length === 0, { frames: R.n, changedFrames: R.flagged.length, byPhase, worst, saved: savedBad.filter(Boolean), maskedMenuRects: R.masks });

      // 3. On screen above the page, and gone after.
      const area = R.reg.width * R.reg.height;
      const placed = cyc.map((c) => {
        const r = c.rect; if (!r) return { ok: false, why: 'nothing changed on the still page while the menu was said to be open' };
        const sane = r.width >= 60 && r.height >= 40 && r.width * r.height < area * 0.45 && r.changedInsidePct >= 40;
        let near;
        if (kind === 'right-click') { const g = grow(r, 14); near = t.at.x >= g.x && t.at.x <= g.x + g.width && t.at.y >= g.y && t.at.y <= g.y + g.height; }
        else { const bx = c.button.x - (t.vr.x - winOrigin.x); near = r.y <= 40 && bx >= r.x - 40 && bx <= r.x + r.width + 40; }
        // Where the rows say the menu is and where the screen shows it must be one place.
        let agree = null;
        if (c.menu && c.menu.screen) { const m = { x: c.menu.screen.x - t.vr.x, y: c.menu.screen.y - t.vr.y, width: c.menu.screen.width, height: c.menu.screen.height }; const mx0 = Math.max(0, m.x); const my0 = Math.max(0, m.y); const mx1 = Math.min(R.reg.width, m.x + m.width); const my1 = Math.min(R.reg.height, m.y + m.height); /* the part of it over the page */ const ix = Math.max(0, Math.min(mx1, r.x + r.width) - Math.max(mx0, r.x)); const iy = Math.max(0, Math.min(my1, r.y + r.height) - Math.max(my0, r.y)); agree = mx1 > mx0 && my1 > my0 && (ix * iy) / ((mx1 - mx0) * (my1 - my0)) >= 0.8; }
        return { ok: sane && near && agree !== false && !c.left && c.goneAfterMs !== null, rect: r, plausibleSize: sane, atTheAnchor: near, rowsAndScreenAgree: agree, leftAfterClose: c.left, pageBackAfterMs: c.goneAfterMs };
      });
      put(L.on(kind), placed.every((p) => p.ok) && !stillThere.some(Boolean), { opens: placed, rowsStillThereAfterClose: stillThere, closedBy: cyc.map((c) => c.how), closeWentTo: cyc.map((c) => (c.closeWent && c.closeWent.noFocus ? 'no webContents held the keyboard focus: the key had nowhere to go' : c.closeWent && c.closeWent.wcId)), focusWhileOpen: cyc.map((c) => c.focusedOpen) });
      put(L.away(kind), !!byClick.rect && byClick.goneAfterMs !== null && !byClick.left && !byClick.menuAfter, { menuWas: byClick.rect, clickAt: t.away, clickWentTo: byClick.closeWent, pageBackAfterMs: byClick.goneAfterMs, leftOnScreen: byClick.left, rowsAfter: labels(byClick.menuAfter), pageSawThePress: R.witness.downs - R.witness0.downs - 3 });

      // 4. Speed.
      const seen = cyc.map((c) => c.firstSeenMs); const full = cyc.map((c) => c.fullMs);
      const tap = R.tapMs.filter((x) => x !== null);
      saw(`4. [${kind}] milliseconds from the button going up to the menu on screen`, { moreMenuThanPage: seen, fullyDrawn: full, thisMachineShowsAPagesOwnAnswerToAPressIn: R.tapMs, capturedFps: R.fps, note: 'a frame is 16.7 ms: each figure is up to one frame late' });
      if (kind === 'right-click') {
        const sorted = seen.filter((x) => x !== null).sort((a, b) => a - b); const median = sorted.length === seen.length ? sorted[sorted.length >> 1] : null;
        const got = { medianMs: median, msPerOpen: seen, fullyDrawnMs: full, limitMs: 100, capturedFps: R.fps, pageOwnAnswerToAPressMs: R.tapMs, pressToRelease: 'sent together (0 ms apart)' };
        if (tap.length < 2 || Math.max(...tap) > 80 || Math.min(...tap) < -5) skip(L.speed, `the clock of the recording and of the presses could not be tied on this machine (a page's own answer to a press showed after ${short(R.tapMs)} ms; 0 to 80 expected)`);
        else put(L.speed, median !== null && median <= 100, got); // the middle one of five: one slow frame of this display is not the menu's doing
      }
    });
  }

  // ═══ 5. It still works as a menu ═══
  await step('right-click: rows, keys, row click', [L.rows, L.keys, L.esc, L.rowClick], 90000, async (put) => {
    const t = await openLive('works');
    // a. Rows.
    await openMenu('right-click', t, t.at);
    let m = await waitMenu();
    const want = [/^back\b/, /^reload\b/, /^save page as\b/, /^print\b/, /^view page source\b/, /^inspect\b/];
    const missing = want.filter((re) => !rowOf(m, re)).map(String);
    put(L.rows, !!m && missing.length === 0, m ? { rows: labels(m), missing } : { why: 'no visible role=menu with role=menuitem rows was found in any webContents of the app', webContents: await M('M.hosts().map((h) => ({ id: h.id, kind: h.kind, visible: h.visible }))') });
    // b. ArrowDown to Reload, Enter.
    if (!m) { put(L.keys, false, { why: 'no rows to read: see the rows line' }); }
    else {
      const loads0 = loadsOf(t.url); const w0 = await pageWitness(t.wcId);
      const trail = []; let onReload = false; let moved = false;
      const enabled = m.rows.filter((r) => !r.disabled);
      const idx = enabled.findIndex((r) => /^reload\b/.test(norm(r.label)));
      const startActive = m.rows.find((r) => r.active);
      for (let i = 0; i < m.rows.length + 2 && !onReload; i++) {
        const k = await key('Down'); await sleep(120); // Electron's name for the key: sendInputEvent delivers nothing for 'ArrowDown'
        if (k.noFocus) { trail.push({ key: 'no webContents held the keyboard focus: the key had nowhere to go' }); break; }
        const now = await menuRows(); const a = now && now.rows.find((r) => r.active);
        trail.push({ keyWentTo: k.wcId ?? k, active: a ? a.label : null });
        // A key has to have moved the lit row: a row that was lit when the menu opened proves no key.
        if ((a ? a.label : null) !== (startActive ? startActive.label : null)) moved = true;
        if (moved && a && /^reload\b/.test(norm(a.label))) onReload = true;
        // The lit row cannot be read: count instead, from nothing lit, one ArrowDown per row that is not disabled.
        if (!a && !startActive && i === idx) { onReload = true; trail.push({ counted: idx + 1 }); }
        if (!now) break;
      }
      const e = onReload ? await key('Enter') : null;
      const reloaded = onReload && await waitFor(async () => loadsOf(t.url) > loads0 && (await pageWitness(t.wcId)).loadedAt !== w0.loadedAt, 5000);
      const gone = await waitNoMenu(2000);
      put(L.keys, !!reloaded && !!gone, { litAtOpen: startActive ? startActive.label : null, aKeyMovedTheLitRow: moved, arrowDowns: trail, enterWentTo: e && (e.wcId ?? e), pageLoads: { before: loads0, after: loadsOf(t.url) }, menuGone: !!gone, pageView: t.wcId });
      if (!gone) { await page.keyboard.press('Escape'); await sleep(400); }
    }
    await sleep(600);
    // c. Escape, then a key for the page.
    await click(t.vr.x + t.away.x, t.vr.y + t.away.y); await sleep(250);
    await openMenu('right-click', t, t.at);
    m = await waitMenu();
    const focusOpen = await M('M.focused()');
    const k1 = await key('Escape');
    const gone = await waitNoMenu(2000);
    await sleep(200);
    const keys0 = (await pageWitness(t.wcId)).keys.length;
    const k2 = await key('k'); await sleep(300);
    const w = await pageWitness(t.wcId);
    put(L.esc, !!m && !!gone && w.keys.slice(keys0).includes('k'), { menuOpened: !!m, focusWhileOpen: focusOpen, escapeWentTo: k1.wcId ?? k1, menuGone: !!gone, nextKeyWentTo: k2.wcId ?? k2, pageView: t.wcId, pageSawKeys: w.keys.slice(keys0), mainWindowFocusIsOn: await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}.${String(a.className).split(' ')[0]} ${a.getAttribute('aria-label') || ''}`.trim() : null; }) });
    if (!gone) { await page.keyboard.press('Escape'); await sleep(400); }
    // d. A mouse click on Reload.
    await openMenu('right-click', t, t.at);
    m = await waitMenu();
    const row = rowOf(m, /^reload\b/);
    if (!row || !row.screen) put(L.rowClick, false, { why: m ? (row ? 'the Reload row was found but its webContents has no place on screen the probe can find' : 'no Reload row') : 'no rows found', rows: labels(m) });
    else {
      await sleep(350); // the menu has stopped moving
      const again = rowOf(await menuRows(), /^reload\b/) || row;
      const loads0 = loadsOf(t.url);
      const c = await click(again.screen.x + again.screen.width / 2, again.screen.y + again.screen.height / 2);
      const reloaded = await waitFor(async () => loadsOf(t.url) > loads0, 5000);
      const gone2 = await waitNoMenu(2000);
      put(L.rowClick, !!reloaded && !!gone2, { rowAt: { x: Math.round(again.screen.x), y: Math.round(again.screen.y) }, clickWentTo: { wcId: c.wcId, kind: c.kind }, pageLoads: { before: loads0, after: loadsOf(t.url) }, menuGone: !!gone2 });
    }
  });

  await step('three-dot: Escape and focus', [L.dotsEsc], 60000, async (put) => {
    const t = await openLive('dotsfocus');
    const o = await openMenu('three-dot', t);
    const m = await waitMenu();
    await sleep(300);
    const focusOpen = await M('M.focused()');
    const k = await key('Escape');
    const gone = await waitNoMenu(2000);
    await sleep(250);
    const mainId = await M('M.main.webContents.id');
    const focusAfter = await M('M.focused()');
    const el = await page.evaluate(() => { const a = document.activeElement; return a ? { tag: a.tagName, label: a.getAttribute('aria-label') || '', inToolbar: !!a.closest('.br-toolbar'), shown: a.offsetParent !== null } : null; });
    put(L.dotsEsc, !!m && !!gone && focusAfter === mainId && !!el && el.label === 'Page Menu' && el.inToolbar && el.shown, { menuOpened: !!m, rows: labels(m), clickWentTo: o.press.wcId, focusWhileOpen: focusOpen, escapeWentTo: k.wcId ?? k, menuGone: !!gone, keyboardIsIn: focusAfter, mainWindow: mainId, pageView: t.wcId, focusedElement: el });
  });

  // ═══ 6. The look ═══
  await step('look', [L.look('right-click'), L.look('three-dot'), L.native], 120000, async (put, skip) => {
    const natives = await M('M.nativeMenus.map((m) => m.labels)');
    put(L.native, natives.length === 0, { nativeMenusAskedFor: natives.length, first: natives[0] || null });
    const why = noScreen();
    if (why) { for (const k of KINDS) skip(L.look(k), why); return; }
    // The app's own menu, outside the Browser: right-click the note's tab, with no browser tab open.
    await closeEditors();
    await run('file.openFile', path.join(workspace, 'note.md')).catch(() => run('file.openFile', { path: path.join(workspace, 'note.md') }));
    await sleep(900);
    const tab = await page.evaluate(() => { const x = [...document.querySelectorAll('.ui-tab')].find((e) => e.offsetParent !== null && /note/i.test(e.textContent)); if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    let ref = null; let refWhy = 'no tab for the note to right-click';
    if (tab) {
      const g = await grabMenu(async () => (await click(winOrigin.x + tab.x, winOrigin.y + tab.y, 'right', 40)), null, 'reference-menu');
      const dom = await page.evaluate(() => { const m = [...document.querySelectorAll('.context-menu')].filter((e) => e.getBoundingClientRect().width > 0).pop(); if (!m) return null; const r = m.getBoundingClientRect(); const cs = getComputedStyle(m); return { x: r.left, y: r.top, width: r.width, height: r.height, css: { background: cs.backgroundColor, radius: cs.borderTopLeftRadius } }; });
      refWhy = !dom ? 'right-clicking the note\'s tab opened no .context-menu' : g.why || 'the sheet on screen is not where the .context-menu is';
      // The sheet read from the screen must be the .context-menu itself (its box, less its 1px border).
      if (dom && g.sheet && Math.abs(g.sheet.x - (winOrigin.x + dom.x)) <= 3 && Math.abs(g.sheet.y - (winOrigin.y + dom.y)) <= 3 && Math.abs(g.sheet.width - dom.width) <= 4 && Math.abs(g.sheet.height - dom.height) <= 4) ref = { background: g.background, cornerRadius: g.cornerRadius, corners: g.corners, sheet: g.sheet, css: dom.css };
      else if (dom) refWhy += ` (${short({ sheet: g.sheet || null, contextMenu: dom })})`;
      await page.keyboard.press('Escape'); await sleep(300);
    }
    saw('6. the app\'s own menu outside the Browser (a tab\'s menu), read from the screen', ref || refWhy);
    await closeEditors();
    for (const kind of KINDS) {
      if (!ref) { skip(L.look(kind), `no reference to compare with: ${refWhy}`); continue; }
      const t = await openLive(`look-${kind}`);
      const g = await grabMenu(async () => (await openMenu(kind, t, t.at)).press, stripOnScreen(t), `look-${kind}`);
      if (kind === 'right-click') kept.midSheet = g.sheet ? { sheet: g.sheet, rows: labels(g.menu) } : null;
      const dc = g.background ? Math.max(...g.background.map((v, i) => Math.abs(v - ref.background[i]))) : null;
      // The sheet must be over the page: it is the menu and not something else that changed.
      const overPage = !!g.sheet && g.sheet.x + g.sheet.width > t.vr.x && g.sheet.x < t.vr.x + t.vr.width && g.sheet.y + g.sheet.height > t.vr.y && g.sheet.y < t.vr.y + t.vr.height;
      put(L.look(kind), !!g.sheet && overPage && dc <= 6 && Math.abs(g.cornerRadius - ref.cornerRadius) <= 2, g.sheet ? { background: g.background, reference: ref.background, channelDifference: dc, allowed: 6, cornerRadius: g.cornerRadius, referenceCornerRadius: ref.cornerRadius, allowedRadiusDifference: 2, corners: g.corners, sheet: g.sheet, overThePage: overPage } : { why: g.why, changedOnScreen: g.rect || null, rows: labels(g.menu) });
      await tidy();
    }
  });

  // ═══ 7. The Back button's history menu ═══
  await step('back history', [L.backView, L.backRows, L.backOn, L.backLive], 120000, async (put, skip) => {
    const t = await openLive('hist');
    // To the second page by its link, as a person does.
    await click(t.vr.x + 90, t.vr.y + 58);
    const there = await waitFor(async () => { const r = await wcInfo(t.wcId); return r && /\/live2/.test(r.url) && !r.loading; }, 8000);
    if (!there) throw new Error(`the link did not lead to the second page: ${short(await wcInfo(t.wcId))}`);
    await waitFor(async () => { const b = await pageButton('Back'); return b && !b.disabled; }, 4000);
    await sleep(700);
    const why = noScreen();
    let c; let R = null;
    if (why) {
      const picturesBefore = await pictures(); const before = await viewOf(t.wcId);
      const o = await openMenu('back', t);
      c = { before, tUp: o.press.tUp };
      c.watch = await watchOpen(t, before, picturesBefore, c.tUp, 950);
      c.menu = await menuRows();
      await key('Escape'); await sleep(800);
      c.after = await viewOf(t.wcId);
    } else { R = await recordCycles('back', t, ['escape'], 'rec-back-history'); c = R.cyc[0]; if (R.usable && c.frames) framePng(R.file, c.frames.open, path.join(shots, 'back-history-open.png')); }
    saw('[Back history] the menu, as found', { rowsFoundIn: menuSummary(c.menu), onScreen: c.rect || null });
    if (!c.menu && !c.rect) { for (const it of [L.backView, L.backRows, L.backOn, L.backLive]) put(it, false, { why: 'right-clicking Back opened no menu the probe could find', back: await pageButton('Back') }); return; }
    put(L.backView, c.watch.samples >= 4 && c.watch.bad.length === 0 && c.after.attached && c.after.visible && sameBounds(c.after.bounds, c.before.bounds), { boundsBefore: c.before.bounds, samples: c.watch.samples, badSamples: c.watch.bad.length, firstBad: c.watch.bad.slice(0, 2), afterClose: c.after });
    put(L.backRows, !!c.menu && c.menu.rows.some((r) => /layer one/i.test(r.text) || /\/live\?t=hist/.test(r.text)), c.menu ? { rows: c.menu.rows.map((r) => r.text) } : { why: 'no visible role=menu with role=menuitem rows was found in any webContents' });
    if (why) { skip(L.backOn, why); skip(L.backLive, why); return; }
    if (!R.usable) { skip(L.backOn, `the screen capture could not keep up (${R.n} frames at ${R.fps} fps)`); skip(L.backLive, `the screen capture could not keep up (${R.n} frames at ${R.fps} fps)`); return; }
    {
      const r = c.rect; let agree = null;
      if (r && c.menu && c.menu.screen) { const m = { x: c.menu.screen.x - t.vr.x, y: c.menu.screen.y - t.vr.y, width: c.menu.screen.width, height: c.menu.screen.height }; const mx0 = Math.max(0, m.x); const my0 = Math.max(0, m.y); const mx1 = Math.min(R.reg.width, m.x + m.width); const my1 = Math.min(R.reg.height, m.y + m.height); const ix = Math.max(0, Math.min(mx1, r.x + r.width) - Math.max(mx0, r.x)); const iy = Math.max(0, Math.min(my1, r.y + r.height) - Math.max(my0, r.y)); agree = mx1 > mx0 && my1 > my0 && (ix * iy) / ((mx1 - mx0) * (my1 - my0)) >= 0.8; }
      const bx = c.button ? c.button.x - (t.vr.x - winOrigin.x) : null;
      const near = !!r && r.y <= 40 && bx !== null && bx >= r.x - 60 && bx <= r.x + r.width + 60;
      put(L.backOn, !!r && r.width >= 60 && r.height >= 20 && r.width * r.height < R.reg.width * R.reg.height * 0.45 && near && agree !== false && !c.left && c.goneAfterMs !== null && !c.menuAfter, { onScreen: r, belowTheBackButton: near, rowsAndScreenAgree: agree, leftAfterClose: c.left, pageBackAfterMs: c.goneAfterMs, rowsStillThere: !!c.menuAfter, escapeWentTo: c.closeWent && (c.closeWent.wcId ?? c.closeWent) });
    }
    if (!liveOk(R.baseline)) skip(L.backLive, `before the menu the recording does not show the counter stepping (${short(R.baseline)})`);
    else put(L.backLive, liveOk(c.live) && R.flagged.length === 0, { beforeTheMenu: R.baseline, whileOpen: c.live, changedFrames: R.flagged.length, worst: [...R.flagged].sort((x, y) => y.changedPct - x.changedPct).slice(0, 3) });
  });

  // ═══ 8. Near the bottom-right corner ═══
  await step('edge', [L.edge, L.edgeView], 120000, async (put, skip) => {
    const t = await openLive('edge');
    const corner = { x: t.vr.width - 14, y: t.vr.height - 14 };
    const why = noScreen();
    const content = await M('M.main.getContentBounds()');
    const insideWindow = (r) => !!r && r.x >= content.x && r.y >= content.y && r.x + r.width <= content.x + content.width + 0.5 && r.y + r.height <= content.y + content.height + 0.5;
    if (why) {
      const picturesBefore = await pictures(); const before = await viewOf(t.wcId);
      const o = await openMenu('right-click', t, corner);
      const watch = await watchOpen(t, before, picturesBefore, o.press.tUp, 950);
      const m = await menuRows();
      put(L.edge, !!m && !!m.screen && insideWindow(m.screen) && m.rows.every((r) => insideWindow(r.screen)), { menu: menuSummary(m), window: content, note: 'read from the rows only: no screen recording here' });
      put(L.edgeView, watch.samples >= 4 && watch.bad.length === 0, { samples: watch.samples, firstBad: watch.bad.slice(0, 2) });
      return;
    }
    const picturesBefore = await pictures(); const before = await viewOf(t.wcId);
    let press = null;
    const g = await grabMenu(async () => { press = (await openMenu('right-click', t, corner)).press; return press; }, stripOnScreen(t), 'edge-open');
    const v = await viewOf(t.wcId); const pics = (await pictures()).filter((p) => !picturesBefore.includes(p));
    put(L.edgeView, v.attached && v.visible && sameBounds(v.bounds, before.bounds) && pics.length === 0, { boundsBefore: before.bounds, withTheMenuOpen: v, pictures: pics });
    if (!g.sheet) { put(L.edge, false, { why: g.why, changedOnScreen: g.rect || null, rows: labels(g.menu) }); return; }
    // The sheet at the corner must be the size of the same menu in the middle of the page: a menu cut off by an edge is smaller.
    const mid = kept.midSheet;
    if (!mid) { put(L.edge, false, { why: 'the same menu in the middle of the page was not found on screen (check 6), so there is no size to compare with', sheetOnScreen: g.sheet }); return; }
    const rowsHere = labels(g.menu);
    const sameRows = !!rowsHere && !!mid.rows && rowsHere.join('|') === mid.rows.join('|');
    const sameSize = Math.abs(g.sheet.width - mid.sheet.width) <= 3 && Math.abs(g.sheet.height - mid.sheet.height) <= 3;
    const sheetInside = insideWindow(g.sheet) && g.sheet.x + g.sheet.width <= SCREEN.w && g.sheet.y + g.sheet.height <= SCREEN.h;
    const rowsInside = !!g.menu && !!g.menu.screen && insideWindow(g.menu.screen) && g.menu.rows.every((r) => insideWindow(r.screen));
    put(L.edge, sameRows && sameSize && sheetInside && rowsInside, { clickedAtScreen: { x: t.vr.x + corner.x, y: t.vr.y + corner.y }, sheetOnScreen: g.sheet, sheetInTheMiddleOfThePage: mid.sheet, sameSize, sameRows, sheetInsideTheWindow: sheetInside, rowsSayInsideTheWindow: rowsInside, window: content });
  });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  line('the probe ran to its end', 'FAIL', String(err?.message ?? err).split('\n')[0]);
} finally {
  await within(15000, 'close', app?.close() ?? Promise.resolve()).catch(() => { try { app.process().kill('SIGKILL'); } catch { /* gone */ } });
  srv.close();
}

const count = (s) => results.filter((r) => r.status === s).length;
await fs.writeFile(path.join(root, 'report.json'), JSON.stringify({ results, errors }, null, 2));
console.log(`\n[probe] page errors in the app window: ${errors.length}`);
for (const e of errors.slice(0, 6)) console.log('  ' + e);
console.log(`[probe] ${count('ok')} ok, ${count('FAIL')} FAIL, ${count('NOT RUN')} NOT RUN`);
console.log(`[probe] report: ${path.join(root, 'report.json')}  frames: ${shots}`);
process.exit(count('FAIL') ? 1 : 0);
