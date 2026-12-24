// browser-fullscreen-acceptance.mjs: @acceptance for the Browser's full screen choices (agreed 2026-12-10).
//
// Written from the request before the piece is built, by its verifier; the
// builder does not edit it. His words, on a screenshot of the Chrome extension
// "Windowed" (menu: PiP, Windowed, In-window, Fullscreen): "are you aware of
// the chrome extension that allows you to go full screen in a window?", then
// "can we create it for parallx? add it as a feature to browser". The design
// is "Browser: full screen choices" in docs/MASTER_LIST.md. What must be true:
//
//  1. When a page in a Browser site tab asks for full screen
//     (element.requestFullscreen(), a video's full screen button), Parallx does
//     not go full screen at once: a small menu appears over that page with five
//     choices, each a named, keyboard-reachable control with a visible focus:
//     "Picture in Picture", "Separate Window", "In the Pane", "Parallx Window",
//     "Full Screen". The menu takes focus when it opens; the arrow keys move
//     between the choices; Enter picks; Tab leaves the menu (it closes, and
//     with no choice made the page leaves full screen and stays in its pane).
//     (Corrected 2026-12-10 by the verifier: the first version held Tab to
//     moving between the choices, from an error in the builder's brief. The
//     WAI-ARIA APG menu pattern says Tab and Shift+Tab "move focus out of the
//     menu or menubar, and close all menus and submenus"
//     (https://www.w3.org/WAI/ARIA/apg/patterns/menubar/), and the shared
//     Browser menu layer, which every Browser menu uses, does that
//     (src/ui/contextMenu.ts, case 'Tab': dismiss). Keyboard reach is still
//     held: arrows to every choice, Enter, Escape, Tab out.)
//  2. In the Pane: the page's full-screen element fills only that tab's pane
//     (the page view stays inside its editor group; the sidebar, the tab row
//     and the other split group stay visible and uncovered).
//  3. Parallx Window: the page view covers the whole Parallx window's content
//     (today's behaviour); the OS window is NOT made full screen.
//  4. Full Screen: the Parallx window becomes full screen
//     (BrowserWindow.isFullScreen()) and the page fills it; on leaving, the
//     window is no longer full screen.
//  5. Separate Window: a second OS window shows the page's full-screen
//     element; the original pane no longer shows that page while it is out.
//     Closing that window, or Esc, brings the page back into its tab's pane.
//  6. Picture in Picture: the page leaves full screen and its video enters
//     picture-in-picture (document.pictureInPictureElement, read from the
//     page); the tab stays in its pane.
//  7. From every mode, Esc pressed in the page (or that window) leaves full
//     screen: the page is back in its pane at the pane's rectangle, the tab row
//     and the sidebar visible again.
//  8. A setting "When a page goes full screen" in the Browser's own settings
//     (its manifest configuration): Ask (default) and one value per mode. With
//     a mode chosen a request goes straight to that mode, no menu.
//  9. The assistant's pages (agent tabs) still never go full screen: no menu,
//     no change of rectangle.
// 10. Escape, or a click away, while the menu is open cancels: the page leaves
//     full screen and stays in its pane.
//
// Beyond the stated cases: a second request after a pick asks again (a pick
// is not a setting); switching to another tab while In the Pane takes the page
// off the screen; the menu is readable in dark and in light; the setting goes
// with the Browser turned off and comes back with its value; the setting
// survives closing and opening the app.
//
// His rule (2026-12-09): the app never appears on his screen during a test
// run. Every Parallx window is watched; one that shows is hidden at once and
// that is a problem ("no Parallx window appeared on the screen"). Two things
// cannot be seen without a window on his screen:
//  - OS full screen. On Windows a hidden window made full screen is shown, at
//    the monitor's size (the first run of this probe, on the app as it was,
//    did exactly that: today every request makes the window full screen). So
//    by default the probe makes every Parallx window not full-screenable
//    (setFullScreenable(false)) and names checks 4, 3's "not made full
//    screen" and the setting at Full Screen under "not run".
//    PARALLX_PROBE_FULLSCREEN=1, set only after his yes, runs them.
//  - Picture in Picture opens Chromium's own floating window, which no probe
//    can hide: picking it runs only with PARALLX_PROBE_PIP=1, after his yes.
// The menu's Full Screen and Picture in Picture controls are checked either way.
//
// Checks are read from what a person sees: accessible names, the focused
// element, page view rectangles in the window, the window's full screen state,
// the page's own document.fullscreenElement. Input is real: Playwright's mouse
// and keys in the workbench, webContents.sendInputEvent into a page view or
// any other view that is on top at the point clicked. The fixture page comes
// from a local server, no internet.
//
// Hidden window (test mode; PARALLX_SHOW_WINDOW is never set), --mute-audio,
// Ollama at localhost:11434 refused.
//
//   node scripts/build.mjs && node tests/probes/browser-fullscreen-acceptance.mjs [outDir]
//   (Linux: xvfb-run -a node tests/probes/browser-fullscreen-acceptance.mjs [outDir])
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'browser-fullscreen-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
try { await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.writeFile(path.join(workspace, 'note.md'), '# Note\n\nA page beside the site.\n');
// The assistant may reach the local fixture server (check 9 loads the same page in an agent tab).
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache'), PARALLX_BROWSER_AGENT_ALLOW_LOCAL: '127.0.0.1' };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW;
// Hidden is the default in test mode (electron/main.cjs). Never set PARALLX_SHOW_WINDOW without his word.
const PIP_ALLOWED = process.env.PARALLX_PROBE_PIP === '1';
const FULLSCREEN_ALLOWED = process.env.PARALLX_PROBE_FULLSCREEN === '1';
const SHOWN_ALLOWED = PIP_ALLOWED || FULLSCREEN_ALLOWED; // his yes to a window on the screen for this run

const problems = [];
const notRun = [];
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (v) => { let s; try { s = JSON.stringify(v); } catch { s = String(v); } return s && s.length > 700 ? s.slice(0, 700) + '…' : s; };
let total = 0;
const check = (name, ok, got) => { total++; console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${short(got)}`}`); if (!ok) problems.push(name); };
const skip = (name, why) => { console.log(` NOT RUN ${name}: ${why}`); notRun.push(`${name} (${why})`); };
const within = (ms, label, p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms} ms: ${label}`)), ms))]);
async function waitFor(fn, ms = 8000, every = 150) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => undefined); if (v) return v; await sleep(every); } return v; }

// ── Fixture: a playing video (a drawn, changing canvas) and a button that asks for full screen ──
const VIDEO_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Video page</title></head>
<body style="margin:0;font:16px sans-serif;background:#fff">
<button id="fs" style="position:fixed;left:16px;top:16px;width:200px;height:44px;font-size:16px">Go full screen</button>
<video id="v" muted autoplay playsinline style="position:fixed;left:16px;top:80px;width:480px;height:270px;background:#000"></video>
<script>
window.__t = 0;
const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
setInterval(() => { window.__t++; x.fillStyle = 'hsl(' + (window.__t * 7 % 360) + ',70%,45%)'; x.fillRect(0, 0, 320, 180); x.fillStyle = '#fff'; x.font = '48px sans-serif'; x.fillText(String(window.__t), 24, 110); }, 50);
const v = document.getElementById('v'); v.srcObject = c.captureStream(20); v.play().catch(() => {});
document.getElementById('fs').onclick = () => { window.__fsErr = null; v.requestFullscreen().catch((e) => { window.__fsErr = String(e); }); };
</script></body></html>`;
const srv = http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/video') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(VIDEO_PAGE); return; }
  res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found');
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const A = `http://127.0.0.1:${srv.address().port}`;

// ── The app ──
let app; let page; let mainId = null; let mainWcId = null; let mainZoom = 1;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox'], cwd: repo, env, timeout: 90000 });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (r) => r.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.emulateMedia({ colorScheme: null }).catch(() => {});
  // His rule: no Parallx window on his screen. Every window is watched (a 'show' event, and a poll of
  // isVisible, since a hidden window made full screen is shown with no 'show' event); one that shows is
  // hidden at once and noted. Without his yes no window may go OS full screen.
  await app.evaluate(({ app: eapp, BrowserWindow }, a) => {
    globalThis.__fsProbeShown = globalThis.__fsProbeShown || [];
    const note = (w, how) => { globalThis.__fsProbeShown.push({ id: w.id, title: w.getTitle(), how, fullScreen: w.isFullScreen(), at: Date.now() }); };
    const guard = (w) => {
      if (w.__fsProbeGuard) return; w.__fsProbeGuard = true;
      if (!a.fullscreenAllowed) { try { w.setFullScreenable(false); } catch { /* old window */ } }
      if (a.shownAllowed) return;
      w.on('show', () => { note(w, 'show event'); setImmediate(() => { try { if (!w.isDestroyed()) w.hide(); } catch { /* gone */ } }); });
    };
    for (const w of BrowserWindow.getAllWindows()) guard(w);
    eapp.on('browser-window-created', (_e, w) => guard(w));
    if (!a.shownAllowed && !globalThis.__fsProbePoll) {
      globalThis.__fsProbePoll = setInterval(() => { for (const w of BrowserWindow.getAllWindows()) { try { if (!w.isDestroyed() && w.isVisible()) { note(w, 'visible'); if (w.isFullScreen()) w.setFullScreen(false); w.hide(); } } catch { /* gone */ } } }, 50);
    }
  }, { fullscreenAllowed: FULLSCREEN_ALLOWED, shownAllowed: SHOWN_ALLOWED });
  const ids = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1440, 900); return { id: w.id, wc: w.webContents.id }; });
  mainId = ids.id; mainWcId = ids.wc;
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await sleep(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  await page.waitForFunction(() => [...window.__parallx_workbench__._services.get({ id: 'ICommandService' }).getCommands().keys()].includes('browser.openUrl'), null, { timeout: 30000 });
  await sleep(1500);
  // Playwright's handle on the main process is sometimes replaced just after a tool is turned on, and a call
  // made at that moment is refused ("Execution context was destroyed"); the same call a moment later is answered.
  for (let i = 0; ; i++) {
    try { mainZoom = await app.evaluate(({ webContents }, id) => webContents.fromId(id).getZoomFactor(), mainWcId); break; }
    catch (e) { if (i >= 5 || !/context was destroyed/i.test(String(e))) throw e; await sleep(1000); }
  }
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const views = () => within(10000, 'view list', page.evaluate(() => window.parallxElectron.browser.view('list', null)));
const wcEval = (id, fn, arg) => app.evaluate(({ webContents }, a) => { const w = webContents.fromId(a.id); if (!w || w.isDestroyed()) return { gone: true }; return new Function('wc', 'arg', `return (${a.fn})(wc, arg)`)(w, a.arg); }, { id, fn, arg });
const pageJs = (id, code) => within(8000, 'page script', wcEval(id, '(wc, code) => wc.executeJavaScript(code, true)', code));

// Where a page's view is: its window, its rectangle in that window, the window's content size and full screen state.
const viewInfo = (wcId) => app.evaluate(({ BrowserWindow }, id) => {
  const walk = (v, out) => { for (const c of (v.children || [])) { out.push(c); walk(c, out); } return out; };
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    const v = walk(w.contentView, []).find((k) => k.webContents && !k.webContents.isDestroyed() && k.webContents.id === id);
    if (v) { const [cw, ch] = w.getContentSize(); return { winId: w.id, bounds: v.getBounds(), content: { width: cw, height: ch }, fullScreen: w.isFullScreen(), viewVisible: typeof v.getVisible === 'function' ? v.getVisible() : true }; }
  }
  return null;
}, wcId);
const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()).map((w) => { const [cw, ch] = w.getContentSize(); return { id: w.id, fullScreen: w.isFullScreen(), visible: w.isVisible(), content: { width: cw, height: ch }, title: w.getTitle() }; }));
const onScreen = (vi) => !!vi && vi.viewVisible && vi.bounds.width > 0 && vi.bounds.height > 0 && vi.bounds.x + vi.bounds.width > 0 && vi.bounds.x < vi.content.width && vi.bounds.y < vi.content.height;
const near = (a, b, tol = 2) => !!a && !!b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= tol);
const overlap = (a, b, tol = 2) => !!a && !!b && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > tol && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > tol;
const holds = (outer, p) => !!outer && p.x >= outer.x && p.x <= outer.x + outer.width && p.y >= outer.y && p.y <= outer.y + outer.height;
const centre = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

// The view on top at a point of a window (what a click there reaches), else the window's own page.
const topAt = (winId, x, y) => app.evaluate(({ BrowserWindow }, a) => {
  const w = BrowserWindow.fromId(a.winId); if (!w || w.isDestroyed()) return null;
  const walk = (v, out) => { for (const c of (v.children || [])) { out.push(c); walk(c, out); } return out; };
  const kids = walk(w.contentView, []);
  for (let i = kids.length - 1; i >= 0; i--) {
    const k = kids[i]; if (!k.webContents || k.webContents.isDestroyed()) continue;
    if (typeof k.getVisible === 'function' && !k.getVisible()) continue;
    const b = k.getBounds();
    if (a.x >= b.x && a.x < b.x + b.width && a.y >= b.y && a.y < b.y + b.height) return { wcId: k.webContents.id, ox: b.x, oy: b.y, zoom: k.webContents.getZoomFactor(), own: false };
  }
  return { wcId: w.webContents.id, ox: 0, oy: 0, zoom: w.webContents.getZoomFactor(), own: true };
}, { winId, x, y });
const sendMouse = (wcId, x, y) => app.evaluate(async ({ webContents }, a) => {
  const w = webContents.fromId(a.id); if (!w || w.isDestroyed()) return false;
  w.sendInputEvent({ type: 'mouseMove', x: a.x, y: a.y });
  for (const t of ['mouseDown', 'mouseUp']) { w.sendInputEvent({ type: t, x: a.x, y: a.y, button: 'left', clickCount: 1 }); await new Promise((r) => setTimeout(r, 60)); }
  return true;
}, { id: wcId, x: Math.round(x), y: Math.round(y) });
/** A real click at a point of a window: it goes to whatever is on top there. */
async function clickAt(winId, x, y) {
  const t = await topAt(winId, x, y);
  if (!t) return null;
  if (t.own && winId === mainId) await page.mouse.click(x / mainZoom, y / mainZoom);
  else await sendMouse(t.wcId, (x - t.ox) / t.zoom, (y - t.oy) / t.zoom);
  return t;
}
const KEYCODE = { ArrowDown: 'Down', ArrowUp: 'Up', Tab: 'Tab', Enter: 'Return', Escape: 'Escape' };
const sendKey = (wcId, key) => app.evaluate(async ({ webContents }, a) => {
  const w = webContents.fromId(a.id); if (!w || w.isDestroyed()) return false;
  w.sendInputEvent({ type: 'keyDown', keyCode: a.code });
  if (a.code === 'Return') w.sendInputEvent({ type: 'char', keyCode: '\r' });
  await new Promise((r) => setTimeout(r, 50));
  w.sendInputEvent({ type: 'keyUp', keyCode: a.code });
  return true;
}, { id: wcId, code: KEYCODE[key] || key });
/** A key to the document that holds the menu: Playwright's keyboard in the workbench, else that view's own input. */
const keyTo = async (wcId, key) => { if (wcId === mainWcId) await page.keyboard.press(key); else await sendKey(wcId, key); await sleep(150); };

const shot = async (name, wcId = null) => {
  try {
    const b64 = await within(15000, 'capture', app.evaluate(async ({ BrowserWindow, webContents }, id) => { const w = id ? webContents.fromId(id) : BrowserWindow.getAllWindows()[0].webContents; return (await w.capturePage()).toPNG().toString('base64'); }, wcId));
    await fs.writeFile(path.join(shots, name), Buffer.from(b64, 'base64'));
  } catch (e) { console.log(`[probe] screenshot ${name} failed: ${String(e.message).split('\n')[0]}`); }
};

// ── The menu, wherever it is drawn (the workbench, a menu layer above the page, the page): five named controls ──
const MENU_FIND = `(() => {
  const LABELS = [['pip', /^picture[ -]in[ -]picture$/i], ['separate', /^separate window$/i], ['pane', /^in the pane$/i], ['parallx', /^parallx window$/i], ['full', /^full screen$/i]];
  const INTER = 'button, [role=button], [role=menuitem], [role=menuitemradio], [role=option], [role=radio], a[href], [tabindex]';
  const all = []; const walk = (r) => { for (const el of r.querySelectorAll('*')) { all.push(el); if (el.shadowRoot) walk(el.shadowRoot); } }; walk(document);
  const visible = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; if (el.closest('[hidden]')) return false; return el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true, opacityProperty: true }) : true; };
  const nameOf = (el) => {
    const l = el.getAttribute('aria-label'); if (l && l.trim()) return l.trim();
    const lb = el.getAttribute('aria-labelledby'); if (lb) { const t = lb.split(/\\s+/).map((id) => (el.getRootNode().getElementById ? el.getRootNode().getElementById(id) : document.getElementById(id))?.textContent || '').join(' ').trim(); if (t) return t; }
    const t = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim(); if (t) return t;
    return (el.getAttribute('title') || '').trim();
  };
  const found = {};
  for (const [k, re] of LABELS) { const el = all.find((e) => e.matches(INTER) && visible(e) && re.test(nameOf(e))); if (el) found[k] = el; }
  const keys = Object.keys(found);
  if (!keys.length) return null;
  let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
  const activeKey = keys.find((k) => found[k] === a) || null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { if (!c || c === 'transparent') return [0, 0, 0, 0]; cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const over = (top, base) => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3]));
  const chain = (el) => { const out = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) out.push(n); return out; };
  const bgOf = (el) => { let base = [255, 255, 255]; for (const n of chain(el).reverse()) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0) base = over(c, base); } return base; };
  const contrastOf = (el) => { const t = [el, ...el.querySelectorAll('*')].find((n) => [...n.childNodes].some((x) => x.nodeType === 3 && x.nodeValue.trim())) || el; const fg = rgba(getComputedStyle(t).color); const bg = bgOf(t); const on = over(fg, bg); const x = lum(on), y = lum(bg); return { ratio: +((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(2), bgLum: +lum(bg).toFixed(3) }; };
  let focusLook = null;
  if (activeKey) { const cs = getComputedStyle(a); focusLook = { outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, shadow: cs.boxShadow !== 'none', focusVisible: a.matches(':focus-visible') }; }
  const items = {};
  for (const k of keys) { const el = found[k]; const r = el.getBoundingClientRect(); items[k] = { name: nameOf(el), role: el.getAttribute('role') || el.tagName.toLowerCase(), box: { x: r.x, y: r.y, width: r.width, height: r.height }, tabIndex: el.tabIndex, ...contrastOf(el) }; }
  const bs = Object.values(items).map((i) => i.box);
  const union = { x: Math.min(...bs.map((b) => b.x)), y: Math.min(...bs.map((b) => b.y)) }; union.width = Math.max(...bs.map((b) => b.x + b.width)) - union.x; union.height = Math.max(...bs.map((b) => b.y + b.height)) - union.y;
  return { keys, items, activeKey, activeName: a ? nameOf(a).slice(0, 60) : null, focusLook, union, inner: { w: innerWidth, h: innerHeight }, url: location.href.slice(0, 80) };
})()`;
const LABEL = { pip: 'Picture in Picture', separate: 'Separate Window', pane: 'In the Pane', parallx: 'Parallx Window', full: 'Full Screen' };
async function findMenu() {
  return within(15000, 'find the menu', app.evaluate(async ({ webContents }, a) => {
    const out = [];
    for (const w of webContents.getAllWebContents()) {
      if (w.isDestroyed()) continue;
      try {
        const r = await Promise.race([w.executeJavaScript(a.code, false), new Promise((res) => setTimeout(() => res(null), 1500))]);
        if (r && Array.isArray(r.keys)) out.push({ wcId: w.id, zoom: w.getZoomFactor(), ...r });
      } catch { /* not a page */ }
    }
    out.sort((x, y) => y.keys.length - x.keys.length);
    return out[0] || null;
  }, { code: MENU_FIND }));
}
const menuShown = (m) => !!m && m.keys.length === 5;
/** A rectangle of the menu's document in window coordinates. */
async function menuToWindow(m, box) {
  if (m.wcId === mainWcId) return { winId: mainId, x: box.x * mainZoom, y: box.y * mainZoom, width: box.width * mainZoom, height: box.height * mainZoom };
  const vi = await viewInfo(m.wcId);
  if (!vi) return null;
  const z = m.zoom || 1;
  return { winId: vi.winId, x: vi.bounds.x + box.x * z, y: vi.bounds.y + box.y * z, width: box.width * z, height: box.height * z };
}

// ── The workbench as a person sees it: sidebar, editor groups, tab rows (window coordinates) ──
async function layout() {
  const L = await page.evaluate(() => {
    const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && (!el.checkVisibility || el.checkVisibility({ checkVisibilityCSS: true })); };
    const R = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
    const sb = document.querySelector('[data-part-id="workbench.parts.sidebar"]');
    const groups = [...document.querySelectorAll('.editor-group')].filter(vis).filter((g) => !g.parentElement.closest('.editor-group'));
    const tabRows = [...document.querySelectorAll('.editor-group [role=tablist]')].filter(vis);
    return { sidebar: vis(sb) ? R(sb) : null, groups: groups.map(R), tabRows: tabRows.map(R) };
  });
  const s = (r) => r && { x: r.x * mainZoom, y: r.y * mainZoom, width: r.width * mainZoom, height: r.height * mainZoom };
  return { sidebar: s(L.sidebar), groups: L.groups.map(s), tabRows: L.tabRows.map(s) };
}
/** A tab in the tab row of the group at a point: its rectangle (window coordinates). */
const tabIn = (groupPoint, re) => page.evaluate(({ p, re, z }) => {
  const g = [...document.querySelectorAll('.editor-group')].find((x) => { const r = x.getBoundingClientRect(); return p.x / z >= r.left && p.x / z <= r.right && p.y / z >= r.top && p.y / z <= r.bottom && !x.parentElement.closest('.editor-group'); });
  if (!g) return null;
  const t = [...g.querySelectorAll('[role=tab]')].find((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || x.textContent || '').trim()) && x.getBoundingClientRect().width > 0);
  if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.x * z, y: r.y * z, width: r.width * z, height: r.height * z };
}, { p: groupPoint, re, z: mainZoom });

// ── The page: is it full screen, what fills it, is a video in picture-in-picture ──
const PAGE_READ = `(() => { const v = document.getElementById('v'); const f = document.fullscreenElement; const r = f ? f.getBoundingClientRect() : null; const p = document.pictureInPictureElement; return { fs: f ? (f.id || f.tagName) : null, fsRect: r && { x: r.x, y: r.y, w: r.width, h: r.height }, inner: { w: innerWidth, h: innerHeight }, pip: p ? (p.id || p.tagName) : null, err: window.__fsErr || null, frames: window.__t || 0, playing: !!v && !v.paused }; })()`;
const pageState = (v) => pageJs(v.webContentsId, PAGE_READ).catch((e) => ({ error: String(e.message || e) }));
const fills = (ps) => !!ps && ps.fs === 'v' && !!ps.fsRect && Math.abs(ps.fsRect.w - ps.inner.w) <= 2 && Math.abs(ps.fsRect.h - ps.inner.h) <= 2;

/** The page's own "Go full screen" button, clicked in the page (a user gesture). */
async function request(v) {
  const r = await pageJs(v.webContentsId, `(() => { const b = document.getElementById('fs').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  await sendMouse(v.webContentsId, r.x, r.y);
  await sleep(300);
}
/** Waits for the menu after a request; null if none came. */
const awaitMenu = (ms = 4000) => waitFor(async () => { const m = await findMenu(); return menuShown(m) ? m : null; }, ms, 250);

/** Picks a choice from the open menu by keys: arrows (or Tab) to it, then Enter. */
async function pickByKeys(m, key) {
  for (let i = 0; i < 8 && m; i++) {
    if (m.activeKey === key) { await keyTo(m.wcId, 'Enter'); return true; }
    const before = m.activeKey;
    await keyTo(m.wcId, 'ArrowDown');
    let n = await findMenu();
    m = menuShown(n) ? n : null;
  }
  return false;
}
async function pickByMouse(m, key) {
  const w = m && m.items[key] && await menuToWindow(m, m.items[key].box);
  if (!w) return false;
  await clickAt(w.winId, w.x + w.width / 2, w.y + w.height / 2);
  return true;
}
/** Back to a clean start: Esc in the page and any menu, then whatever is still left. */
async function resetFs(v) {
  await sendKey(v.webContentsId, 'Escape'); await sleep(400);
  const m = await findMenu().catch(() => null);
  if (menuShown(m)) { await keyTo(m.wcId, 'Escape'); await sleep(300); }
  await pageJs(v.webContentsId, `(() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); return 1; })()`).catch(() => {});
  await app.evaluate(({ BrowserWindow }, id) => { for (const w of BrowserWindow.getAllWindows()) { if (w.isDestroyed()) continue; if (w.id !== id) w.close(); else if (w.isFullScreen()) w.setFullScreen(false); } }, mainId);
  await sleep(800);
}

/** The pane rectangle: the page view's place in the main window while the page is not full screen. */
async function paneRect(v) {
  const vi = await waitFor(async () => { const x = await viewInfo(v.webContentsId); return x && x.winId === mainId && onScreen(x) && x.bounds.width < x.content.width - 50 ? x : null; }, 8000);
  return vi ? vi.bounds : null;
}
/** In the pane: the view inside its editor group, not over the sidebar, a tab row, or the other group. */
function paneVerdict(vi, L, P) {
  if (!vi || !P) return { ok: false, vi, P };
  const b = vi.bounds;
  const g = L.groups.find((x) => holds(x, centre(P)));
  const others = L.groups.filter((x) => x !== g);
  const inside = !!g && b.x >= g.x - 2 && b.y >= g.y - 2 && b.x + b.width <= g.x + g.width + 2 && b.y + b.height <= g.y + g.height + 2;
  const r = { inMain: vi.winId === mainId, onScreen: onScreen(vi), inside, coversSidebar: overlap(b, L.sidebar), coversTabRow: L.tabRows.some((t) => overlap(b, t)), coversOtherGroup: others.some((o) => overlap(b, o)), sidebarShown: !!L.sidebar, tabRowShown: L.tabRows.length > 0, bigEnough: b.width * b.height >= 0.9 * P.width * P.height, windowFullScreen: vi.fullScreen, bounds: b, group: g, P };
  r.ok = r.inMain && r.onScreen && r.inside && !r.coversSidebar && !r.coversTabRow && !r.coversOtherGroup && r.sidebarShown && r.tabRowShown && r.bigEnough && !r.windowFullScreen;
  return r;
}
/** Back in its pane after leaving: not full screen, at the pane's rectangle, the sidebar and tab row there. */
async function backInPane(v, P) {
  const vi = await waitFor(async () => { const x = await viewInfo(v.webContentsId); return x && x.winId === mainId && near(x.bounds, P) && !x.fullScreen ? x : null; }, 5000);
  const got = vi || await viewInfo(v.webContentsId);
  const ps = await pageState(v);
  const L = await layout();
  const ok = !!vi && onScreen(vi) && !ps.fs && !!L.sidebar && L.tabRows.length > 0 && !L.tabRows.some((t) => overlap(vi.bounds, t)) && !overlap(vi.bounds, L.sidebar);
  return { ok, view: got, P, page: ps, sidebar: !!L.sidebar, tabRows: L.tabRows.length };
}

// ── The setting "When a page goes full screen" ──
const settingInfo = () => page.evaluate(() => {
  const s = window.__parallx_workbench__._services;
  const c = s.get({ id: 'IConfigurationService' });
  let reg = null; try { reg = s.get({ id: 'ISettingsRegistryService' }); } catch { /* none */ }
  const hits = c.getAllSchemas().filter((x) => x.key.startsWith('browser.') && /full.?screen/i.test(`${x.key} ${x.description || ''}`));
  return hits.map((x) => { const r = reg && reg.getSchema ? reg.getSchema(x.key) : null; return { key: x.key, description: x.description, enum: x.enum || (r && r.enumValues) || null, defaultValue: x.defaultValue, toolId: x.toolId, label: r && r.label, enumLabels: r && r.enumLabels, value: c.getConfiguration('browser').get(x.key.slice('browser.'.length)) }; });
});
const classify = (val, lab) => {
  const t = `${val} ${lab || ''}`;
  if (/\bask\b/i.test(t)) return 'ask';
  if (/pip|picture/i.test(t)) return 'pip';
  if (/pane|in-?tab\b/i.test(t)) return 'pane';
  if (/separate|pop-?out|new-?window|own-?window|windowed|detach/i.test(t)) return 'separate';
  if (/parallx|\bapp\b|in-?window|workbench/i.test(t)) return 'parallx';
  if (/full/i.test(t)) return 'full';
  return null;
};
let SETTING = null; // { key, values: { ask, pip, separate, pane, parallx, full } }
const setSetting = (value) => page.evaluate(async ({ key, value }) => { const c = window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }); await c.getConfiguration('browser').update(key.slice('browser.'.length), value); return c.getConfiguration('browser').get(key.slice('browser.'.length)); }, { key: SETTING.key, value });

async function setMode(mode) {
  await run('settings.openAppearance');
  await page.waitForSelector(`.px-mode-btn[data-mode="${mode}"]`, { timeout: 15000 });
  const r = await page.locator(`.px-mode-btn[data-mode="${mode}"]`).first().boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await sleep(500);
  for (let i = 0; i < 3; i++) {
    const open = await page.evaluate(() => !!document.querySelector('.px-mode-btn') && document.querySelector('.px-mode-btn').getBoundingClientRect().width > 0);
    if (!open) break;
    await page.keyboard.press('Escape'); await sleep(400);
  }
  return page.evaluate(() => document.documentElement.getAttribute('data-px-mode') || 'dark');
}
async function showBrowserSidebar() {
  const on = await page.evaluate(() => document.querySelector('[data-px-id="activitybar.browser-container"]')?.getAttribute('aria-selected') === 'true');
  if (!on) { const r = await page.locator('[data-px-id="activitybar.browser-container"]').first().boundingBox(); if (r) await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await sleep(700); }
}
async function openSite(url) {
  const before = new Set((await views()).map((v) => v.tabId));
  await within(20000, `open ${url}`, run('browser.openUrl', url));
  const v = await waitFor(async () => (await views()).find((x) => !before.has(x.tabId) && x.kind === 'user' && String(x.url || '').startsWith(url)) || null, 15000);
  if (!v) throw new Error(`no tab opened for ${url}`);
  await waitFor(async () => { const r = await wcEval(v.webContentsId, '(wc) => ({ url: wc.getURL(), loading: wc.isLoading() })'); return r.url.startsWith(url) && !r.loading; }, 15000);
  await waitFor(async () => (await pageState(v)).frames > 5, 8000);
  await sleep(800);
  return v;
}
const shownWindows = () => app.evaluate(() => globalThis.__fsProbeShown || []);

let shownSoFar = [];
try {
  await launch();
  console.log(`[probe] theme: ${await setMode('dark')}`);

  // ── Setup: a note split into two groups, the site in the right one, the Browser sidebar shown ──
  await run('file.openFile', path.join(workspace, 'note.md')).catch(() => {});
  await sleep(800);
  let split = false;
  try { await run('workbench.action.splitEditor'); await sleep(1000); split = (await layout()).groups.length >= 2; } catch { /* no split */ }
  console.log(`[probe] split editor groups: ${split}`);
  const vid = await openSite(`${A}/video`);
  await showBrowserSidebar();
  await sleep(800);
  const P = await paneRect(vid);
  const L0 = await layout();
  console.log(`[probe] pane rectangle: ${short(P)}; groups: ${short(L0.groups)}`);
  if (!P) throw new Error('the video page never sat in its pane');
  await shot('0-site-in-pane.png');
  if (!split) skip('2. the other split group stays uncovered', 'the editor could not be split here');

  // ── 1. A request shows the menu, not full screen at once ──
  console.log('\n[1] A full screen request asks first');
  {
    await request(vid);
    const m = await awaitMenu();
    const vi = await viewInfo(vid.webContentsId);
    const ps = await pageState(vid);
    check('1. right after a request Parallx has not gone full screen: the page view is still its pane\'s rectangle and the window is not full screen', !!vi && near(vi.bounds, P) && !vi.fullScreen, { view: vi, P, page: ps });
    check('1. a menu appears with five named controls: Picture in Picture, Separate Window, In the Pane, Parallx Window, Full Screen', menuShown(m), m ? { found: m.keys, items: m.items } : 'no control with any of the five names in any view');
    if (menuShown(m)) {
      await shot('1-menu-dark.png');
      if (m.wcId !== mainWcId) await shot('1-menu-dark-view.png', m.wcId);
      const uw = await menuToWindow(m, m.union);
      const top = uw ? await topAt(uw.winId, centre(uw).x, centre(uw).y) : null;
      check('1. the menu sits over that page (inside the pane, and on top where it is drawn)', !!uw && uw.winId === mainId && holds(P, centre(uw)) && !!top && top.wcId === m.wcId, { menu: uw, P, topAt: top, menuIn: m.wcId === mainWcId ? 'workbench' : m.url });
      check('1. the menu takes focus when it opens (a choice is focused)', !!m.activeKey, { active: m.activeName });
      check('1. the focused choice shows its focus (an outline or ring)', !!m.focusLook && (m.focusLook.outline || m.focusLook.shadow), m.focusLook);
      check('1. each choice is readable in the dark theme (>= 4.5:1)', Object.values(m.items).every((i) => i.ratio >= 4.5), Object.fromEntries(Object.entries(m.items).map(([k, i]) => [k, i.ratio])));
      const a0 = m.activeKey;
      await keyTo(m.wcId, 'ArrowDown');
      const m1 = await findMenu();
      check('1. ArrowDown moves focus to another choice', menuShown(m1) && !!m1.activeKey && m1.activeKey !== a0, { before: a0, after: m1 && m1.activeKey });
      // 10. Escape cancels.
      await keyTo(m.wcId, 'Escape');
      await sleep(600);
      const gone = !menuShown(await findMenu());
      const back = await backInPane(vid, P);
      check('10. Escape while the menu is open closes it; the page leaves full screen and stays in its pane', gone && back.ok, { menuGone: gone, ...back });
      // Tab leaves the menu (APG menu pattern): it closes, and with no choice made the page is back in its pane.
      await resetFs(vid);
      await request(vid);
      const mT = await awaitMenu();
      let tabOk = false; let tabGot = 'no menu the second time';
      if (menuShown(mT)) {
        await keyTo(mT.wcId, 'Tab');
        await sleep(600);
        const goneT = !menuShown(await findMenu());
        const backT = await backInPane(vid, P);
        tabOk = goneT && backT.ok; tabGot = { menuGone: goneT, ...backT };
      }
      check('1. Tab leaves the menu (it closes); with no choice made the page leaves full screen and stays in its pane', tabOk, tabGot);
    } else {
      check('10. Escape while the menu is open closes it; the page leaves full screen and stays in its pane', false, 'no menu to cancel');
      check('1. Tab leaves the menu (it closes); with no choice made the page leaves full screen and stays in its pane', false, 'no menu');
      await shot('1-no-menu-today.png');
    }
    await resetFs(vid);
  }

  // ── 10. A click away cancels ──
  {
    await request(vid);
    const m = await awaitMenu();
    let ok = false; let got = 'no menu to click away from';
    if (menuShown(m)) {
      const L = await layout();
      const away = L.groups.find((g) => !holds(g, centre(P))) || L.sidebar;
      const pt = centre(away);
      const t = await clickAt(mainId, pt.x, pt.y);
      await sleep(700);
      const gone = !menuShown(await findMenu());
      const back = await backInPane(vid, P);
      ok = gone && back.ok; got = { clickedAt: pt, reached: t, menuGone: gone, ...back };
    }
    check('10. a click away from the open menu (on the other group) closes it; the page leaves full screen and stays in its pane', ok, got);
    await resetFs(vid);
  }

  // ── 2. In the Pane, by keys; then twice in a row, by mouse; and a tab switch ──
  console.log('\n[2] In the Pane');
  {
    await request(vid);
    const m = await awaitMenu();
    const picked = menuShown(m) && await pickByKeys(m, 'pane');
    await sleep(1000);
    const vi = await viewInfo(vid.webContentsId);
    const L = await layout();
    const pv = paneVerdict(vi, L, P);
    const ps = await pageState(vid);
    const menuGone = !menuShown(await findMenu());
    await shot('2-in-the-pane.png');
    await shot('2-in-the-pane-page.png', vid.webContentsId);
    check('2. In the Pane (picked by arrows and Enter): the menu closes and the page view stays inside its editor group', picked && menuGone && pv.ok, { picked, menuGone, ...pv });
    check('2. In the Pane: the video fills the page (the page\'s own full-screen element, at the view\'s size)', picked && fills(ps) && !!vi && Math.abs(ps.inner.w - vi.bounds.width) <= 4 && Math.abs(ps.inner.h - vi.bounds.height) <= 4, { picked, page: ps, view: vi && vi.bounds });
    check('2. In the Pane: the sidebar, the tab row and the other split group stay visible and uncovered', picked && pv.sidebarShown && pv.tabRowShown && !pv.coversSidebar && !pv.coversTabRow && !pv.coversOtherGroup, { picked, ...pv });
    // A tab switch: the page leaves the screen, it does not stay over the other tab.
    if (picked) {
      const noteTab = await tabIn(centre(P), 'note\\.md');
      if (noteTab) {
        await clickAt(mainId, noteTab.x + noteTab.width / 2, noteTab.y + noteTab.height / 2);
        await sleep(1000);
        const off = await viewInfo(vid.webContentsId);
        check('2. while In the Pane, switching to the note tab in that group takes the page off the screen', !onScreen(off) || !overlap(off.bounds, P, 10), off);
        // The Browser is one editor tab holding its pages: the way back from the note is that tab, named Browser.
        const siteTab = await tabIn(centre(P), '^browser\\b|video page|127\\.0\\.0\\.1');
        if (siteTab) { await clickAt(mainId, siteTab.x + siteTab.width / 2, siteTab.y + siteTab.height / 2); await sleep(1200); }
      } else skip('2. switching tabs while In the Pane', 'no note.md tab found in the site\'s group');
    } else check('2. while In the Pane, switching to the note tab in that group takes the page off the screen', false, 'In the Pane was never reached');
    // 7. Esc in the page.
    await sendKey(vid.webContentsId, 'Escape');
    const back = await backInPane(vid, P);
    check('7. from In the Pane, Esc in the page leaves full screen: back at the pane\'s rectangle, tab row and sidebar shown', picked && back.ok, { picked, ...back });
    await resetFs(vid);
    // Twice in a row: the pick is not remembered (Ask stays Ask); this time by mouse.
    await request(vid);
    const mB = await awaitMenu();
    check('2. a second request asks again (a pick is not a setting)', menuShown(mB), mB && mB.keys);
    const pickedB = menuShown(mB) && await pickByMouse(mB, 'pane');
    await sleep(1000);
    const pvB = paneVerdict(await viewInfo(vid.webContentsId), await layout(), P);
    check('2. In the Pane picked by a click: the page view stays inside its editor group', pickedB && pvB.ok, { pickedB, ...pvB });
    await resetFs(vid);
  }

  // ── 3. Parallx Window, by mouse ──
  console.log('\n[3] Parallx Window');
  {
    await request(vid);
    const m = await awaitMenu();
    const picked = menuShown(m) && await pickByMouse(m, 'parallx');
    const vi = await waitFor(async () => { const x = await viewInfo(vid.webContentsId); return x && x.bounds.x === 0 && x.bounds.y === 0 && Math.abs(x.bounds.width - x.content.width) <= 2 && Math.abs(x.bounds.height - x.content.height) <= 2 ? x : null; }, 4000) || await viewInfo(vid.webContentsId);
    const ps = await pageState(vid);
    await shot('3-parallx-window-page.png', vid.webContentsId);
    check('3. Parallx Window (picked by a click): the page view covers the whole window content and the video fills it', picked && !!vi && vi.winId === mainId && vi.bounds.x === 0 && vi.bounds.y === 0 && Math.abs(vi.bounds.width - vi.content.width) <= 2 && Math.abs(vi.bounds.height - vi.content.height) <= 2 && fills(ps), { picked, view: vi, page: ps });
    if (FULLSCREEN_ALLOWED) check('3. Parallx Window: the OS window is not made full screen', picked && !!vi && !vi.fullScreen, { picked, view: vi });
    else skip('3. Parallx Window: the OS window is not made full screen', 'the probe keeps every window from going full screen (his rule); PARALLX_PROBE_FULLSCREEN=1 after his yes');
    await sendKey(vid.webContentsId, 'Escape');
    const back = await backInPane(vid, P);
    check('7. from Parallx Window, Esc in the page leaves full screen: back at the pane\'s rectangle, tab row and sidebar shown', picked && back.ok, { picked, ...back });
    await resetFs(vid);
  }

  // ── 4. Full Screen, by keys ──
  console.log('\n[4] Full Screen');
  if (!FULLSCREEN_ALLOWED) {
    for (const n of ['4. Full Screen: the Parallx window is full screen and the page fills it', '4. leaving Full Screen: the window is no longer full screen', '7. from Full Screen, Esc: back in the pane']) skip(n, 'a hidden window made full screen is shown on his screen; PARALLX_PROBE_FULLSCREEN=1 after his yes');
  } else {
    await request(vid);
    const m = await awaitMenu();
    const picked = menuShown(m) && await pickByKeys(m, 'full');
    const vi = await waitFor(async () => { const x = await viewInfo(vid.webContentsId); return x && x.fullScreen ? x : null; }, 5000) || await viewInfo(vid.webContentsId);
    await sleep(600);
    const vi2 = await viewInfo(vid.webContentsId);
    const ps = await pageState(vid);
    check('4. Full Screen (picked by keys): the Parallx window is full screen (isFullScreen)', picked && !!vi && vi.winId === mainId && vi.fullScreen, { picked, view: vi });
    check('4. Full Screen: the page view fills the window and the video fills the page', picked && !!vi2 && vi2.bounds.x === 0 && vi2.bounds.y === 0 && Math.abs(vi2.bounds.width - vi2.content.width) <= 2 && Math.abs(vi2.bounds.height - vi2.content.height) <= 2 && fills(ps), { picked, view: vi2, page: ps });
    await sendKey(vid.webContentsId, 'Escape');
    const left = await waitFor(async () => { const w = (await windows()).find((x) => x.id === mainId); return w && !w.fullScreen ? w : null; }, 5000);
    const back = await backInPane(vid, P);
    check('4. leaving Full Screen (Esc in the page): the window is no longer full screen', picked && !!left, { picked, windows: await windows() });
    check('7. from Full Screen, Esc in the page: back at the pane\'s rectangle, tab row and sidebar shown', picked && back.ok, { picked, ...back });
    await resetFs(vid);
  }

  // ── 5. Separate Window, by keys; Esc brings it back; then closing the window brings it back ──
  console.log('\n[5] Separate Window');
  {
    const w0 = await windows();
    await request(vid);
    const m = await awaitMenu();
    const picked = menuShown(m) && await pickByKeys(m, 'separate');
    const vi = await waitFor(async () => { const x = await viewInfo(vid.webContentsId); return x && x.winId !== mainId ? x : null; }, 5000) || await viewInfo(vid.webContentsId);
    await sleep(600);
    const w1 = await windows();
    const ps = await pageState(vid);
    const newWin = w1.find((w) => !w0.some((o) => o.id === w.id));
    if (vi && vi.winId !== mainId) await shot('5-separate-window-page.png', vid.webContentsId);
    check('5. Separate Window (picked by keys): a second OS window opens and holds the page', picked && !!newWin && !!vi && vi.winId === newWin.id, { picked, before: w0.map((w) => w.id), after: w1, view: vi });
    check('5. Separate Window: the page fills that window and the video fills the page', picked && !!vi && vi.winId !== mainId && Math.abs(vi.bounds.width - vi.content.width) <= 2 && Math.abs(vi.bounds.height - vi.content.height) <= 2 && fills(ps), { picked, view: vi, page: ps });
    const inMain = picked ? await app.evaluate(({ BrowserWindow }, a) => { const w = BrowserWindow.fromId(a.mainId); const walk = (v, out) => { for (const c of (v.children || [])) { out.push(c); walk(c, out); } return out; }; const k = walk(w.contentView, []).find((x) => x.webContents && !x.webContents.isDestroyed() && x.webContents.id === a.id); if (!k) return null; const b = k.getBounds(); return { bounds: b, visible: typeof k.getVisible === 'function' ? k.getVisible() : true }; }, { mainId, id: vid.webContentsId }) : 'not picked';
    const cw = (w1.find((w) => w.id === mainId) || { content: { width: 1440 } }).content.width;
    check('5. while it is out, the original pane no longer shows the page', picked && (inMain === null || !inMain.visible || inMain.bounds.x + inMain.bounds.width <= 0 || inMain.bounds.x >= cw), { picked, inMain });
    await sendKey(vid.webContentsId, 'Escape');
    const back = await backInPane(vid, P);
    const w2 = await waitFor(async () => { const ws = await windows(); return ws.length === w0.length ? ws : null; }, 4000) || await windows();
    check('7. from Separate Window, Esc in that window: the page is back in its pane at the pane\'s rectangle, the extra window gone', picked && back.ok && w2.length === w0.length, { picked, windows: w2.map((w) => w.id), ...back });
    await resetFs(vid);
    // Closing the window brings the page back.
    await request(vid);
    const mB = await awaitMenu();
    const pickedB = menuShown(mB) && await pickByKeys(mB, 'separate');
    const out = await waitFor(async () => { const x = await viewInfo(vid.webContentsId); return x && x.winId !== mainId ? x : null; }, 5000);
    if (out) await app.evaluate(({ BrowserWindow }, id) => { const w = BrowserWindow.fromId(id); if (w && !w.isDestroyed()) w.close(); }, out.winId);
    await sleep(800);
    const backB = await backInPane(vid, P);
    const live = await wcEval(vid.webContentsId, '(wc) => !wc.isDestroyed()').catch(() => false);
    check('5. closing the separate window brings the page back into its pane (the page still alive)', pickedB && !!out && live === true && backB.ok, { pickedB, out, live, ...backB });
    await resetFs(vid);
  }

  // ── 6. Picture in Picture ──
  console.log('\n[6] Picture in Picture');
  if (!PIP_ALLOWED) {
    skip('6. Picture in Picture: the video enters picture-in-picture, the tab stays in its pane', 'it opens Chromium\'s own floating window on the screen; run with PARALLX_PROBE_PIP=1 after his yes');
    skip('7. from Picture in Picture, leaving brings the page back to its pane', 'as above');
  } else {
    await request(vid);
    const m = await awaitMenu();
    const picked = menuShown(m) && await pickByKeys(m, 'pip');
    const ps = await waitFor(async () => { const s = await pageState(vid); return s.pip ? s : null; }, 5000) || await pageState(vid);
    const pv = paneVerdict(await viewInfo(vid.webContentsId), await layout(), P);
    check('6. Picture in Picture: the page leaves full screen and its video is in picture-in-picture', picked && ps.pip === 'v' && !ps.fs, { picked, page: ps });
    check('6. Picture in Picture: the tab stays in its pane', picked && pv.ok && near(pv.bounds, P), { picked, ...pv });
    await pageJs(vid.webContentsId, 'document.pictureInPictureElement ? document.exitPictureInPicture().then(() => 1) : 0').catch(() => {});
    const back = await backInPane(vid, P);
    check('7. from Picture in Picture, leaving it: the page in its pane at the pane\'s rectangle', picked && back.ok && !back.page.pip, { picked, ...back });
    await resetFs(vid);
  }

  // ── 9. The assistant's pages never go full screen ──
  console.log('\n[9] An assistant tab');
  {
    const tabId = 'fs-acceptance-agent';
    const created = await page.evaluate((t) => window.parallxElectron.browser.view('create', t, 'agent', {}), tabId).catch((e) => ({ error: String(e) }));
    const AB = { x: 760, y: 140, width: 600, height: 420 };
    let agentLoaded = false;
    if (created && created.webContentsId) {
      await page.evaluate(({ t, b }) => window.parallxElectron.browser.view('bounds', t, { ...b, visible: true }), { t: tabId, b: AB });
      await page.evaluate(({ t, u }) => window.parallxElectron.browser.view('navigate', t, u), { t: tabId, u: `${A}/video` }).catch(() => {});
      agentLoaded = !!(await waitFor(async () => (await pageState({ webContentsId: created.webContentsId })).frames > 3, 6000));
      if (!agentLoaded) { await wcEval(created.webContentsId, '(wc, html) => wc.loadURL("data:text/html;base64," + Buffer.from(html).toString("base64")).then(() => 1, () => 0)', VIDEO_PAGE).catch(() => {}); agentLoaded = !!(await waitFor(async () => (await pageState({ webContentsId: created.webContentsId })).frames > 3, 6000)); }
    }
    if (!agentLoaded) skip('9. an assistant tab\'s full screen request shows no menu and keeps its rectangle', `the agent view could not be made or loaded here: ${short(created)}`);
    else {
      const av = { webContentsId: created.webContentsId };
      const b0 = (await viewInfo(av.webContentsId))?.bounds;
      await request(av);
      await sleep(2500);
      const m = await findMenu();
      const vi = await viewInfo(av.webContentsId);
      const ps = await pageState(av);
      check('9. an assistant tab\'s full screen request shows no menu, keeps its rectangle, and the page is not full screen', !menuShown(m) && !!vi && near(vi.bounds, b0) && !vi.fullScreen && !ps.fs, { menu: m && m.keys, before: b0, view: vi, page: ps });
      await sendKey(av.webContentsId, 'Escape');
    }
    await page.evaluate((t) => window.parallxElectron.browser.view('destroy', t), tabId).catch(() => {});
    await sleep(500);
  }

  // ── 8. The setting ──
  console.log('\n[8] The setting "When a page goes full screen"');
  {
    const hits = await settingInfo();
    const s = hits.find((h) => Array.isArray(h.enum) && h.enum.length >= 6) || hits[0] || null;
    const values = {};
    if (s && Array.isArray(s.enum)) for (const v of s.enum) { const k = classify(v, s.enumLabels && s.enumLabels[v]); if (k && !values[k]) values[k] = v; }
    const allSix = ['ask', 'pip', 'separate', 'pane', 'parallx', 'full'].every((k) => values[k]);
    check('8. the Browser has a setting "When a page goes full screen" (in its own configuration)', !!s && s.toolId === 'parallx.browser' && /when a page goes full ?screen/i.test(`${s.label || ''} ${s.description || ''}`), hits);
    check('8. its values are Ask and one per mode (Picture in Picture, Separate Window, In the Pane, Parallx Window, Full Screen)', !!s && allSix && s.enum.length === 6, { enum: s && s.enum, labels: s && s.enumLabels, matched: values });
    check('8. Ask is the default', !!s && !!values.ask && s.defaultValue === values.ask && s.value === values.ask, s && { default: s.defaultValue, value: s.value });
    if (s && allSix) SETTING = { key: s.key, values };
    const modeChecks = [
      ['pane', 'In the Pane', async () => { const pv = paneVerdict(await viewInfo(vid.webContentsId), await layout(), P); return { ok: pv.ok && fills(await pageState(vid)), got: pv }; }],
      ['parallx', 'Parallx Window', async () => { const vi = await waitFor(async () => { const x = await viewInfo(vid.webContentsId); return x && x.bounds.x === 0 && Math.abs(x.bounds.width - x.content.width) <= 2 ? x : null; }, 3000) || await viewInfo(vid.webContentsId); return { ok: !!vi && vi.bounds.x === 0 && vi.bounds.y === 0 && Math.abs(vi.bounds.width - vi.content.width) <= 2 && Math.abs(vi.bounds.height - vi.content.height) <= 2 && !vi.fullScreen, got: vi }; }],
      ['full', 'Full Screen', async () => { const vi = await waitFor(async () => { const x = await viewInfo(vid.webContentsId); return x && x.fullScreen ? x : null; }, 4000) || await viewInfo(vid.webContentsId); return { ok: !!vi && vi.winId === mainId && vi.fullScreen, got: vi }; }],
      ['separate', 'Separate Window', async () => { const vi = await waitFor(async () => { const x = await viewInfo(vid.webContentsId); return x && x.winId !== mainId ? x : null; }, 4000) || await viewInfo(vid.webContentsId); return { ok: !!vi && vi.winId !== mainId, got: vi }; }],
    ];
    for (const [k, label, verify] of modeChecks) {
      if (k === 'full' && !FULLSCREEN_ALLOWED) { skip(`8. with the setting at ${label}`, 'a hidden window made full screen is shown on his screen; PARALLX_PROBE_FULLSCREEN=1 after his yes'); continue; }
      if (!SETTING) { check(`8. with the setting at ${label}, a request goes straight to ${label}, no menu`, false, 'no such setting'); continue; }
      const now = await setSetting(SETTING.values[k]);
      await request(vid);
      await sleep(1500);
      const m = await findMenu();
      const r = await verify();
      check(`8. with the setting at ${label}, a request goes straight to ${label}, no menu`, now === SETTING.values[k] && !menuShown(m) && r.ok, { setting: now, menu: m && m.keys, got: r.got });
      await sendKey(vid.webContentsId, 'Escape');
      await sleep(500);
      await resetFs(vid);
    }
    if (SETTING) {
      if (PIP_ALLOWED) {
        await setSetting(SETTING.values.pip);
        await request(vid);
        const ps = await waitFor(async () => { const x = await pageState(vid); return x.pip ? x : null; }, 4000) || await pageState(vid);
        const m = await findMenu();
        check('8. with the setting at Picture in Picture, a request goes straight to picture-in-picture, no menu', !menuShown(m) && ps.pip === 'v', { menu: m && m.keys, page: ps });
        await resetFs(vid);
      } else skip('8. with the setting at Picture in Picture', 'it opens Chromium\'s floating window on the screen; PARALLX_PROBE_PIP=1 after his yes');
      await setSetting(SETTING.values.ask);
      await request(vid);
      const m = await awaitMenu();
      check('8. set back to Ask, a request shows the menu again', menuShown(m), m && m.keys);
      await resetFs(vid);
    }
  }

  // ── The menu in the light theme ──
  console.log('\n[L] The menu in light');
  {
    console.log(`[probe] theme: ${await setMode('light')}`);
    await sleep(600);
    await request(vid);
    const m = await awaitMenu();
    if (menuShown(m)) { await shot('L-menu-light.png'); if (m.wcId !== mainWcId) await shot('L-menu-light-view.png', m.wcId); }
    check('L. in the light theme the menu is readable (each choice >= 4.5:1) and on a light surface', menuShown(m) && Object.values(m.items).every((i) => i.ratio >= 4.5) && Object.values(m.items).every((i) => i.bgLum > 0.4), m ? Object.fromEntries(Object.entries(m.items).map(([k, i]) => [k, { ratio: i.ratio, bgLum: i.bgLum }])) : 'no menu');
    check('L. in the light theme the focused choice shows its focus', menuShown(m) && !!m.focusLook && (m.focusLook.outline || m.focusLook.shadow), m && m.focusLook);
    await resetFs(vid);
    await setMode('dark');
  }

  // ── The Browser turned off and on: the setting goes and comes back with its value ──
  console.log('\n[T] The Browser off and on');
  {
    if (SETTING) await setSetting(SETTING.values.pane);
    const has = () => page.evaluate((k) => { const c = window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }); return { mine: k ? c.hasSchema(k) : false, pageTheme: c.hasSchema('browser.pageTheme') }; }, SETTING && SETTING.key);
    await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', false); });
    await sleep(1500);
    const off = await has();
    await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
    await page.waitForFunction(() => [...window.__parallx_workbench__._services.get({ id: 'ICommandService' }).getCommands().keys()].includes('browser.openUrl'), null, { timeout: 30000 }).catch(() => {});
    await sleep(1500);
    const on = await has();
    const val = SETTING ? (await settingInfo()).find((h) => h.key === SETTING.key)?.value : undefined;
    check('T. the setting goes with the Browser turned off and comes back on, like its other settings, with its value kept', !!SETTING && off.mine === off.pageTheme && on.mine && on.pageTheme && val === SETTING.values.pane, { setting: SETTING && SETTING.key, off, on, value: val });
  }

  // ── After closing and opening the app: the setting holds and acts ──
  console.log('\n[R] After closing and opening the app');
  {
    shownSoFar = shownSoFar.concat(await shownWindows().catch(() => []));
    await app.close().catch(() => {});
    await launch();
    await sleep(2000);
    const v2 = await openSite(`${A}/video`);
    await showBrowserSidebar();
    await sleep(800);
    const P2 = await paneRect(v2);
    const val = SETTING ? (await settingInfo()).find((h) => h.key === SETTING.key)?.value : undefined;
    let ok = false; let got = 'no setting';
    if (SETTING && P2) {
      await request(v2);
      await sleep(1500);
      const m = await findMenu();
      const pv = paneVerdict(await viewInfo(v2.webContentsId), await layout(), P2);
      ok = val === SETTING.values.pane && !menuShown(m) && pv.ok; got = { value: val, menu: m && m.keys, ...pv };
      await shot('R-in-the-pane-after-restart.png');
      await resetFs(v2);
    }
    check('R. after closing and opening the app the setting is still In the Pane, and a request goes straight into the pane', ok, got);
  }
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  await shot('stopped.png');
} finally {
  try { shownSoFar = shownSoFar.concat(await shownWindows()); } catch { /* app gone */ }
  if (SHOWN_ALLOWED) console.log(`[probe] windows shown (allowed by his yes for this run): ${short(shownSoFar)}`);
  else {
    total++;
    const ok = shownSoFar.length === 0;
    console.log(`${ok ? '  ok ' : ' FAIL'} his rule: no Parallx window appeared on the screen during the run${ok ? '' : `: ${short(shownSoFar)}`}`);
    if (!ok) problems.push('a Parallx window appeared on the screen');
  }
  await app?.close().catch(() => {});
  srv.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] not run: ${notRun.length ? notRun.join('; ') : 'none'}`);
console.log(`[probe] ${total} checks, ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
