// browser-look-acceptance.mjs: @acceptance for the Browser look (his picks 1A, 2B, 3A, 2026-12-09).
//
// Written from the request before the piece is built, by its verifier; the
// builder does not edit it. His words: "I feel like the current UI is
// unintuitive and boring." His picks from docs/mockups/browser.html: 1A, 2B,
// 3A ("I said your picks were good, but I want 2b instead of 2A"). The scope
// is "Browser look: the next piece" in docs/MASTER_LIST.md. What must be true:
//
//  1. (1A) One row above a site: Back, Forward, Reload and the address field
//     showing the host (and path); a shield control at the LEFT inside the
//     address field, the star inside it at the right. No second row of Back
//     and Forward: the workbench breadcrumb is not shown on a Browser site
//     tab. No New Tab (+) button in that row.
//  2. (2B) Tabs in the Browser sidebar: one row per open site with the site's
//     own icon when it has one, a loading indicator while it loads, a sound
//     indicator while it plays audio, the title and a close control; the
//     active one marked. Pinned sites as tiles above the list. A New Tab row
//     right after the last tab opens a tab; Ctrl+T still does. A row's click
//     shows that site; its close control closes the tab. The editor tab row
//     gives EVERY site its own tab, like every browser, and a + right after
//     the last tab opens a New Tab tab at the end of the row; pages and
//     Dashboard tabs are unaffected. Bookmarks, Downloads and Site Settings
//     stay below the tabs, as readable kit rows under section headings.
//     (Overruled by him 2026-12-10, on seeing one shared tab: "jesus fuclking
//     christ, wy doe severy site share one tab???"; and earlier, on the +:
//     "every browser has a + right by the last tab that allows a user to
//     quickly add a tab". This probe first held the editor tab row to ONE
//     Browser tab; the five checks that said so were rewritten to his rule by
//     the verifier, and the + check added. The sidebar tab list, 2B, stays.)
//  3. (3A) The New Tab page: a title, a search/address box, pinned site tiles
//     and a short "Pick up where you left off" list from history; quiet.
//  4. The internal pages (New Tab, Bookmarks, History, Site Settings /
//     Blocked Trackers) are readable: text contrast >= 4.5:1 against its
//     measured background, and the page background follows the theme (dark
//     in dark, light in light).
//  5. Every new control reachable by keyboard, named, and showing focus.
//
// How "pinned" is made is not fixed by the request (the tab menu's Pin is a
// feature kept apart, not agreed). The probe pins a site with whatever the app
// offers in the sidebar row (a control or menu item named Pin); if nothing is
// offered it bookmarks the site with the star, and says which it did. Either
// way a tile for that site must then appear above the tab list and on the
// New Tab page.
//
// Checks are read from what a person sees: roles, accessible names, rectangles
// and measured colours, not class names. Input is real: Playwright's mouse and
// keys in the window, webContents.sendInputEvent into a page. Fixture pages
// come from a local server on two hosts (localhost for the pinned site,
// 127.0.0.1 for the rest), no internet.
//
// Hidden window (test mode; PARALLX_SHOW_WINDOW is never set), --mute-audio,
// Ollama at localhost:11434 refused.
//
//   node scripts/build.mjs && node tests/probes/browser-look-acceptance.mjs [outDir]
//   (Linux: xvfb-run -a node tests/probes/browser-look-acceptance.mjs [outDir])
import fs from 'node:fs/promises';
import http from 'node:http';
import zlib from 'node:zlib';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'browser-look-'));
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
// Hidden is the default in test mode (electron/main.cjs). Never set PARALLX_SHOW_WINDOW without his word.

const problems = [];
const notRun = [];
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (v) => { let s; try { s = JSON.stringify(v); } catch { s = String(v); } return s && s.length > 600 ? s.slice(0, 600) + '…' : s; };
let total = 0;
const check = (name, ok, got) => { total++; console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${short(got)}`}`); if (!ok) problems.push(name); };
const within = (ms, label, p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms} ms: ${label}`)), ms))]);

// ── Fixtures ──
function crcTable() { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; }
const CRC = crcTable();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, f) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const FAV = png(32, 32, (x, y) => ((x + y) % 8 < 4 ? [255, 0, 170] : [0, 170, 255]));
const page_ = (title, body, head = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}</head><body style="margin:0;font:16px sans-serif;background:#fff">${body}</body></html>`;
const TITLES = { fav: 'Favicon page', plain: 'Plain page', slow: 'Slow page', sound: 'Sound page', old1: 'Older reading one', old2: 'Older reading two', typed: 'Typed address page' };
const routes = {
  '/fav': () => page_(TITLES.fav, '<h1>Favicon page</h1>', '<link rel="icon" type="image/png" href="/fav.png">'),
  '/fav.png': 'png',
  '/plain': () => page_(TITLES.plain, '<h1>Plain page</h1><p>No icon of its own.</p>'),
  '/old1': () => page_(TITLES.old1, '<h1>Older one</h1>'),
  '/old2': () => page_(TITLES.old2, '<h1>Older two</h1>'),
  '/typed': () => page_(TITLES.typed, '<h1>Typed</h1>'),
  // The whole page is a button: a click into the page view is a user gesture that starts a tone.
  '/sound': () => page_(TITLES.sound, '<button id="play" style="position:fixed;inset:0;width:100%;height:100%;font-size:28px" onclick="if(!window.__c){const c=new AudioContext();const o=c.createOscillator();const g=c.createGain();g.gain.value=0.3;o.connect(g).connect(c.destination);o.start();window.__c=c;}">Play a tone</button>'),
  '/slow': () => page_(TITLES.slow, '<p>Loading slowly</p><img src="/hang.png" width="10" height="10">'),
  '/hang.png': 'hang',
};
// The Slow page keeps loading (its image never arrives) until release().
const hanging = [];
let released = false;
const release = () => { released = true; for (const res of hanging.splice(0)) if (!res.destroyed) { res.writeHead(200, { 'content-type': 'image/png' }); res.end(FAV); } };
const srv = http.createServer((req, res) => {
  if (released && req.url.startsWith('/hang')) { res.writeHead(200, { 'content-type': 'image/png' }); res.end(FAV); return; }
  const p = req.url.split('?')[0];
  const r = routes[p];
  if (!r) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
  if (r === 'png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(FAV); return; }
  if (r === 'hang') { hanging.push(res); return; } // answered when the probe calls release()
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(r());
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const PORT = srv.address().port;
const A = `http://127.0.0.1:${PORT}`;
const PIN = `http://localhost:${PORT}`; // the pinned site is on its own host

// ── The app ──
let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox'], cwd: repo, env, timeout: 90000 });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (r) => r.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  // Playwright pins prefers-color-scheme to light; the app decides its own theme.
  await page.emulateMedia({ colorScheme: null }).catch(() => {});
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await sleep(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  await page.waitForFunction(() => [...window.__parallx_workbench__._services.get({ id: 'ICommandService' }).getCommands().keys()].includes('browser.openUrl'), null, { timeout: 30000 });
  await sleep(1500);
  await page.evaluate(HELPERS);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const views = () => within(10000, 'view list', page.evaluate(() => window.parallxElectron.browser.view('list', null)));
const wcEval = (id, fn, arg) => app.evaluate(({ webContents }, a) => { const w = webContents.fromId(a.id); if (!w || w.isDestroyed()) return { gone: true }; return new Function('wc', 'arg', `return (${a.fn})(wc, arg)`)(w, a.arg); }, { id, fn, arg });
async function waitFor(fn, ms = 8000, every = 150) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => undefined); if (v) return v; await sleep(every); } return v; }
const openSiteTitles = async () => { const out = []; for (const v of (await views()).filter((x) => x.kind === 'user')) { const t = await wcEval(v.webContentsId, '(wc) => wc.getTitle()').catch(() => null); if (typeof t === 'string') out.push(t); } return out; };
// Each title matched to a tab of its own (a tab used once): the titles with no tab of their own.
const unmatched = (titles, tabNames) => { const left = [...tabNames]; const miss = []; for (const t of titles) { const i = left.findIndex((n) => !!n && !!t && (n.includes(t) || t.includes(n))); if (i < 0) miss.push(t); else left.splice(i, 1); } return miss; };
const B = (fn, ...args) => page.evaluate(({ fn, args }) => window.__bl[fn](...args), { fn, args });
// The window's own capture (main process): a hidden window paints, but Playwright's screenshot can wait forever for a frame.
const shot = async (name) => {
  try {
    const b64 = await within(15000, 'capture', app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')));
    await fs.writeFile(path.join(shots, name), Buffer.from(b64, 'base64'));
  } catch (e) { console.log(`[probe] screenshot ${name} failed: ${String(e.message).split('\n')[0]}`); }
};

/** Open a site the way the request's checks need: a tab that loads it. Returns its view. */
async function openSite(url, waitLoaded = true) {
  const before = new Set((await views()).map((v) => v.tabId));
  await within(20000, `open ${url}`, run('browser.openUrl', url));
  const v = await waitFor(async () => (await views()).find((x) => !before.has(x.tabId) && x.kind === 'user' && String(x.url || '').startsWith(url)) || null, 15000);
  if (!v) throw new Error(`no tab opened for ${url}`);
  if (waitLoaded) await waitFor(async () => { const r = await wcEval(v.webContentsId, '(wc) => ({ url: wc.getURL(), loading: wc.isLoading() })'); return r.url.startsWith(url) && !r.loading; }, 15000);
  await sleep(600);
  return v;
}
async function setMode(mode) {
  await run('settings.openAppearance');
  await page.waitForSelector(`.px-mode-btn[data-mode="${mode}"]`, { timeout: 15000 });
  const r = await page.locator(`.px-mode-btn[data-mode="${mode}"]`).first().boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await sleep(500);
  // Settings opens as a dialog: close it, so what is measured next is the Browser.
  for (let i = 0; i < 3; i++) {
    const open = await page.evaluate(() => !!document.querySelector('.px-mode-btn') && document.querySelector('.px-mode-btn').getBoundingClientRect().width > 0);
    if (!open) break;
    await page.keyboard.press('Escape'); await sleep(400);
  }
  const still = await page.evaluate(() => !!document.querySelector('.px-mode-btn') && document.querySelector('.px-mode-btn').getBoundingClientRect().width > 0);
  if (still) throw new Error('the Settings dialog did not close');
  return page.evaluate(() => document.documentElement.getAttribute('data-px-mode') || 'dark');
}
async function showBrowserSidebar() {
  const on = await page.evaluate(() => document.querySelector('[data-px-id="activitybar.browser-container"]')?.getAttribute('aria-selected') === 'true');
  if (!on) {
    const r = await page.locator('[data-px-id="activitybar.browser-container"]').first().boundingBox();
    if (r) await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await sleep(700);
  }
}
async function clickBox(box) { if (!box) return false; await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2); await sleep(120); await page.mouse.click(box.x + box.w / 2, box.y + box.h / 2); return true; }

// ── In-page helpers: names, visibility, measured colours, regions ──
const HELPERS = `window.__bl = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { if (!c || c === 'transparent') return [0, 0, 0, 0]; cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (top, base) => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3]));
  const chain = (el) => { const out = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) out.push(n); return out; };
  const bgOf = (el) => { let base = [255, 255, 255]; for (const n of chain(el).reverse()) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0) base = over(c, base); } return base; };
  const opacityOf = (el) => chain(el).reduce((a, n) => a * parseFloat(getComputedStyle(n).opacity || '1'), 1);
  const visible = (el) => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; if (el.closest('[hidden]')) return false; return el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true }) : true; };
  const shown = (el) => visible(el) && opacityOf(el) >= 0.1;
  const nameOf = (el) => {
    if (!el) return '';
    const l = el.getAttribute('aria-label'); if (l && l.trim()) return l.trim();
    const lb = el.getAttribute('aria-labelledby'); if (lb) { const t = lb.split(/\\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim(); if (t) return t; }
    if (el.id) { const lab = document.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (lab && lab.textContent.trim()) return lab.textContent.trim(); }
    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { const t = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim(); if (t) return t; }
    const ti = el.getAttribute('title'); if (ti && ti.trim()) return ti.trim();
    const alt = el.querySelector && el.querySelector('img[alt]'); if (alt && alt.alt.trim()) return alt.alt.trim();
    return '';
  };
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
  const INTERACTIVE = 'button, input:not([type=hidden]), select, textarea, a[href], [role=button], [role=tab], [role=option], [role=link], [role=menuitem], [role=treeitem], [role=switch], [role=checkbox], [role=gridcell], [tabindex]:not([tabindex="-1"])';
  // The Browser's own views in the sidebar (its view container's views, data-view-id browser.*), not the core's lists beside them.
  const sbPart = () => document.querySelector('[data-part-id="workbench.parts.sidebar"]');
  const scopes = () => { const p = sbPart(); return p ? [...p.querySelectorAll('[data-view-id^="browser"]')].filter((v) => !v.parentElement.closest('[data-view-id^="browser"]')) : []; };
  const qa = (sel) => scopes().flatMap((v) => [...v.querySelectorAll(sel)]);
  const inScope = (n) => scopes().some((v) => v.contains(n));
  const sidebar = () => scopes()[0] || null;
  const activeGroup = () => { const gs = [...document.querySelectorAll('.editor-group')].filter(visible); return gs.find((g) => g.classList.contains('active')) || gs.find((g) => g.contains(document.activeElement)) || gs[0] || null; };
  // The editor area's tab rows only (the sidebar's Open list is not the tab row).
  const tabRows = () => [...document.querySelectorAll('.editor-group [role=tablist]')].filter((t) => visible(t) && /open editors/i.test(nameOf(t)));
  const editorTabs = () => tabRows().flatMap((t) => [...t.querySelectorAll('[role=tab]')].filter((x) => visible(x) && !x.parentElement.closest('[role=tab]')).map((x) => ({ name: nameOf(x).replace(/\\s*×$/, ''), selected: x.getAttribute('aria-selected') === 'true' })));
  const backCtl = /^(go )?back\\b/i, fwdCtl = /^(go )?forward\\b/i;
  // The site's address field: the visible text input named Address in the active editor group, topmost.
  const addressInput = () => { const g = activeGroup(); if (!g) return null; return [...g.querySelectorAll('input')].filter((i) => visible(i) && /^address\\b|address bar/i.test(nameOf(i))).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] || null; };
  const controlsIn = (scope, re) => scope ? [...scope.querySelectorAll(INTERACTIVE)].filter((e) => visible(e) && re.test(nameOf(e))) : [];
  const SHIELD = /shield|site settings|site controls|tracker|privacy|protection/i, STAR = /bookmark|\\bstar\\b|favou?rite/i;
  const tabBarBottom = () => { const g = activeGroup(); const t = g && [...g.querySelectorAll('[role=tablist]')].find(visible); return t ? t.getBoundingClientRect().bottom : (g ? g.getBoundingClientRect().top : 0); };
  // The page area: the active group below the browser's own row (the address input's bottom) or below the tab row.
  const regionTop = () => { const a = addressInput(); const tb = tabBarBottom(); if (a) { const ar = a.getBoundingClientRect(); if (ar.top - tb < 80) return Math.max(ar.bottom + 4, tb); } return tb; };
  function toolbar() {
    const g = activeGroup(); const a = addressInput();
    if (!g || !a) return { address: false };
    const ar = a.getBoundingClientRect(); const mid = (ar.top + ar.bottom) / 2;
    const all = [...g.querySelectorAll(INTERACTIVE)].filter(visible);
    const onRow = all.filter((e) => { const r = e.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; });
    const backs = all.filter((e) => backCtl.test(nameOf(e)));
    const fwds = all.filter((e) => fwdCtl.test(nameOf(e)));
    const back = onRow.find((e) => backCtl.test(nameOf(e))); const fwd = onRow.find((e) => fwdCtl.test(nameOf(e)));
    const reload = onRow.find((e) => /^(reload|refresh|stop)\\b/i.test(nameOf(e)));
    const shield = onRow.find((e) => SHIELD.test(nameOf(e)));
    const star = onRow.find((e) => STAR.test(nameOf(e)));
    const newTab = onRow.filter((e) => /^new (private )?tab\\b/i.test(nameOf(e)) && e !== a);
    // The address field: the smallest ancestor of the input that holds both the shield and the star.
    let field = null;
    if (shield && star) { for (let n = a.parentElement; n && n !== g; n = n.parentElement) { if (n.contains(shield) && n.contains(star)) { field = n; break; } } }
    const fieldHoldsNav = !!field && [back, fwd, reload].some((x) => x && field.contains(x));
    const fieldText = (a.value || '') + ' ' + (field ? (field.innerText || '') : (a.parentElement?.innerText || ''));
    const cs = getComputedStyle(a);
    const fg = rgba(cs.color); const bg = bgOf(a); const fgOn = over([fg[0], fg[1], fg[2], fg[3] * opacityOf(a)], bg);
    return {
      address: true, addressBox: box(a), fieldText: fieldText.replace(/\\s+/g, ' ').trim(),
      onRow: onRow.map((e) => nameOf(e).slice(0, 40)),
      back: !!back, fwd: !!fwd, reload: !!reload, backs: backs.length, fwds: fwds.length, backNames: backs.map((e) => nameOf(e).slice(0, 40)),
      shield: shield ? { name: nameOf(shield), box: box(shield) } : null, star: star ? { name: nameOf(star), box: box(star) } : null,
      newTab: newTab.map((e) => nameOf(e)), field: field ? box(field) : null, fieldHoldsNav,
      addressContrast: +ratio(fgOn, bg).toFixed(2),
      navRow: [back, fwd, reload].every((x) => x && (() => { const r = x.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - mid) <= 8; })()),
      gapToTabs: +(ar.top - tabBarBottom()).toFixed(1),
    };
  }
  // A site's row in the browser sidebar: from the title text up to the element that is the row.
  function rowFor(title, all) {
    const found = [];
    const hits = [];
    for (const sb of scopes()) {
      const walker = document.createTreeWalker(sb, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t; t = walker.nextNode()) if (t.nodeValue.includes(title) && t.parentElement && visible(t.parentElement)) hits.push([sb, t.parentElement]);
    }
    for (const [sb, h] of hits) {
      let row = null;
      for (let n = h, i = 0; n && n !== sb && i < 7; n = n.parentElement, i++) {
        const r = n.getBoundingClientRect();
        if (r.height > 64) break;
        const closer = [...n.querySelectorAll('button, [role=button]')].find((b) => /^close\\b|close tab/i.test(nameOf(b)));
        if (closer || n.matches('[role=tab],[role=option],[role=treeitem],[role=listitem],[role=row],[role=button],[role=link],button,a[href],[tabindex]')) { row = n; if (closer) break; }
      }
      if (!row) continue;
      // A tile (pinned) has no title text beside a close control: rows hold the title as text.
      if (!all) return row;
      if (!found.includes(row)) found.push(row);
    }
    return all ? found : null;
  }
  // The bottom of the lowest row of any of these titles (two tabs may share a title).
  const lastRowBottom = (titles) => Math.max(-1, ...titles.flatMap((t) => rowFor(t, true)).map((r) => r.getBoundingClientRect().bottom));
  function rowInfo(title) {
    const row = rowFor(title);
    if (!row) return null;
    const closer = [...row.querySelectorAll('button, [role=button]')].find((b) => /^close\\b|close tab/i.test(nameOf(b)));
    const sel = [row, ...row.querySelectorAll('*'), row.parentElement].filter(Boolean);
    const selected = sel.some((n) => n.getAttribute('aria-selected') === 'true' || ['true', 'page', 'location', 'step'].includes(n.getAttribute('aria-current') || ''));
    const imgs = [...row.querySelectorAll('img')].filter((i) => visible(i) && i.complete && i.naturalWidth > 0).map((i) => (i.currentSrc || i.src).slice(0, 80));
    const bgImgs = [...row.querySelectorAll('*')].filter((n) => visible(n) && /url\\(/.test(getComputedStyle(n).backgroundImage)).map((n) => getComputedStyle(n).backgroundImage.slice(0, 80));
    const busy = [row, ...row.querySelectorAll('*')].some((n) => n.getAttribute('aria-busy') === 'true' || (n.matches('[role=progressbar],[role=status]') && visible(n)) || (visible(n) && /\\bloading\\b/i.test((n.getAttribute('aria-label') || '') + ' ' + (n.getAttribute('title') || ''))));
    const spinning = [...row.querySelectorAll('*')].some((n) => visible(n) && n.getAnimations && n.getAnimations().some((a) => a.playState === 'running' && (a.effect?.getTiming?.().iterations === Infinity)));
    const sound = [row, ...row.querySelectorAll('*')].some((n) => visible(n) && /sound|audio|playing|speaker|\\bmute/i.test((n.getAttribute('aria-label') || '') + ' ' + (n.getAttribute('title') || '') + ' ' + (n.children.length ? '' : (n.textContent || ''))));
    return { box: box(row), name: nameOf(row).slice(0, 80), closer: closer ? { name: nameOf(closer), box: box(closer), shown: shown(closer) } : null, selected, imgs, bgImgs, busy, spinning, sound, focusable: row.matches(INTERACTIVE) || !!row.querySelector(INTERACTIVE) };
  }
  // Headings in the browser sidebar (role heading or h1-h6) and the New Tab control there.
  function sidebarInfo() {
    const sb = sidebar(); if (!sb || !qa('*').some(visible)) return { shown: false, views: scopes().map((v) => v.getAttribute('data-view-id')) };
    const vw = Math.max(...scopes().map((v) => v.getBoundingClientRect().width));
    const heads = qa('h1,h2,h3,h4,h5,h6,[role=heading]').filter(visible).map((h) => { const cs = getComputedStyle(h); const fg = rgba(cs.color); const bg = bgOf(h); const on = over([fg[0], fg[1], fg[2], fg[3] * opacityOf(h)], bg); return { text: (h.innerText || '').trim().slice(0, 40), box: box(h), px: parseFloat(cs.fontSize), upper: cs.textTransform === 'uppercase', contrast: +ratio(on, bg).toFixed(2) }; });
    // A row, not an icon: at least half the view's width.
    const newTabs = qa(INTERACTIVE).filter((e) => visible(e) && /^new tab\\b/i.test(nameOf(e))).map((e) => ({ name: nameOf(e), box: box(e), tag: e.tagName, role: e.getAttribute('role'), isRow: e.getBoundingClientRect().width >= vw / 2 }));
    const unnamed = qa(INTERACTIVE).filter((e) => visible(e) && !nameOf(e)).map((e) => e.outerHTML.slice(0, 120));
    return { shown: true, heads, newTabs, unnamed, box: box(sb) };
  }
  // Every visible text in the page area: its measured contrast. Returns the worst and the page background.
  function readability() {
    const g = activeGroup(); if (!g) return null;
    const top = regionTop(); const gr = g.getBoundingClientRect();
    const midX = gr.left + gr.width / 2, midY = top + (gr.bottom - top) / 2;
    const atMid = document.elementFromPoint(midX, Math.min(midY, top + 200));
    const pageBg = atMid && g.contains(atMid) ? bgOf(atMid) : null;
    const items = [];
    for (const el of g.querySelectorAll('*')) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect(); if (r.top < top - 1 || r.bottom > gr.bottom + 1) continue;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim()).map((n) => n.nodeValue.trim()).join(' ');
      if (!own) continue;
      if (el.closest('[disabled],[aria-disabled="true"]')) continue;
      const op = opacityOf(el); if (op < 0.1) continue;
      const cs = getComputedStyle(el); const fg = rgba(cs.color); const bg = bgOf(el); const on = over([fg[0], fg[1], fg[2], fg[3] * op], bg);
      items.push({ text: own.slice(0, 40), contrast: +ratio(on, bg).toFixed(2), px: parseFloat(cs.fontSize) });
    }
    items.sort((a, b) => a.contrast - b.contrast);
    return { top, pageBg: pageBg && pageBg.map(Math.round), pageLum: pageBg ? +lum(pageBg).toFixed(3) : null, count: items.length, below45: items.filter((i) => i.contrast < 4.5).length, worst: items.slice(0, 6) };
  }
  // The New Tab page as a person reads it: headings, the search box, what can be clicked, top to bottom.
  function newTabPage() {
    const g = activeGroup(); if (!g) return null;
    const gr = g.getBoundingClientRect();
    const inputs = [...g.querySelectorAll('input')].filter((i) => visible(i) && /search|address/i.test(nameOf(i) + ' ' + (i.placeholder || ''))).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    const search = inputs[inputs.length - 1] || null;
    const top = inputs.length > 1 ? inputs[0].getBoundingClientRect().bottom + 2 : tabBarBottom();
    const inArea = (e) => { const r = e.getBoundingClientRect(); return r.top >= top - 1 && r.bottom <= gr.bottom + 1; };
    const heads = [...g.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].filter((h) => visible(h) && inArea(h)).map((h) => ({ text: (h.innerText || '').trim().slice(0, 60), box: box(h) }));
    const clickables = [...g.querySelectorAll(INTERACTIVE + ', [role=listitem], [onclick]')].filter((e) => visible(e) && inArea(e) && e !== search).map((e) => ({ name: nameOf(e).slice(0, 80), title: e.getAttribute('title') || '', box: box(e), focusable: e.matches(INTERACTIVE) }));
    // Rows that only take a mouse click (a div with a click listener) are found by their text instead.
    const texts = [...g.querySelectorAll('*')].filter((e) => visible(e) && inArea(e) && e.children.length === 0 && (e.textContent || '').trim()).map((e) => ({ text: e.textContent.trim().slice(0, 80), box: box(e) }));
    return { search: search ? { name: nameOf(search), box: box(search) } : null, heads, clickables, texts, top };
  }
  const active = () => { const a = document.activeElement; if (!a || a === document.body) return null; return { name: nameOf(a).slice(0, 60), tag: a.tagName, role: a.getAttribute('role'), inSidebar: inScope(a), box: box(a) }; };
  // Whether the focused element shows its focus: an outline or a ring, or a changed look from its unfocused self.
  function focusLook() { const a = document.activeElement; if (!a || a === document.body) return null; const cs = getComputedStyle(a); return { outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor : '', shadow: cs.boxShadow !== 'none' ? cs.boxShadow.slice(0, 60) : '', bg: cs.backgroundColor, border: cs.borderColor, focusVisible: a.matches(':focus-visible') }; }
  function focusFirstIn(title) { const sb = sidebar(); if (!title) { const p = sbPart(); const f = p && [...p.querySelectorAll(INTERACTIVE)].find(visible); if (f) { f.focus(); return true; } return false; } const row = title ? rowFor(title) : null; const scope = row || sb; const f = scope && [scope, ...scope.querySelectorAll(INTERACTIVE)].find((e) => e.matches(INTERACTIVE) && e.tabIndex >= 0 && visible(e)); if (f) { f.focus(); return document.activeElement === f; } return false; }
  function sidebarTiles(firstRowTop) {
    return qa(INTERACTIVE + ', img').filter((e) => visible(e) && e.getBoundingClientRect().bottom <= firstRowTop + 1).map((e) => ({ name: nameOf(e).slice(0, 60), title: e.getAttribute('title') || '', alt: e.getAttribute('alt') || '', box: box(e) }));
  }
  function findMenuItem(re) { const items = [...document.querySelectorAll('[role=menuitem],[role=menuitemcheckbox],[role=option]')].filter(visible); const m = items.find((i) => new RegExp(re, 'i').test(nameOf(i))); return m ? box(m) : null; }
  // The + of the active group's tab row: a control named New Tab beside the tabs (not inside one), and the last tab.
  function tabRowPlus() {
    const g = activeGroup(); const t = g && tabRows().find((r) => g.contains(r)); if (!t) return null;
    const tabs = [...t.querySelectorAll('[role=tab]')].filter((x) => visible(x) && !x.parentElement.closest('[role=tab]'));
    const last = tabs[tabs.length - 1] || null;
    const scope = t.parentElement || t;
    const plus = [...scope.querySelectorAll('button, [role=button]')].find((b) => visible(b) && !b.closest('[role=tab]') && /^new tab\\b/i.test(nameOf(b))) || null;
    return { count: tabs.length, last: last ? { name: nameOf(last).replace(/\\s*×$/, ''), box: box(last) } : null, maxRight: Math.max(-1, ...tabs.map((x) => x.getBoundingClientRect().right)), plus: plus ? { name: nameOf(plus), box: box(plus) } : null };
  }
  // The sidebar's tab rows: each holds one close control; the row is its nearest ancestor with the title text.
  function sidebarTabRows() {
    const firstSection = qa('h1,h2,h3,h4,h5,h6,[role=heading]').filter((h) => visible(h) && /^(bookmarks|downloads|site settings)/i.test((h.innerText || '').trim())).map((h) => h.getBoundingClientRect().top);
    const limit = firstSection.length ? Math.min(...firstSection) : Infinity;
    const closers = qa('button, [role=button]').filter((b) => /^close\\b|close tab/i.test(nameOf(b)) && b.getBoundingClientRect().top < limit && b.getBoundingClientRect().height > 0);
    return closers.map((c) => { let n = c.parentElement; while (n && !(n.innerText || '').replace(nameOf(c), '').trim()) n = n.parentElement; return ((n && n.innerText) || '').replace(/\\s+/g, ' ').trim().slice(0, 60); });
  }
  return { toolbar, rowInfo, sidebarInfo, readability, newTabPage, editorTabs, tabRowPlus, sidebarTabRows, active, focusLook, focusFirstIn, sidebarTiles, findMenuItem,
    rowControl: (title, re) => { const row = rowFor(title); if (!row) return null; const c = [...row.querySelectorAll('button,[role=button],[role=menuitem]')].find((b) => visible(b) && new RegExp(re, 'i').test(nameOf(b))); return c ? box(c) : null; },
    activeInRow: (title) => { const row = rowFor(title); return !!row && (row === document.activeElement || row.contains(document.activeElement)); },
    lastRowBottom,
    sidebarText: () => scopes().map((v) => v.innerText || '').join('\\n').slice(0, 1200) };
})();`;

const ALLROW = [TITLES.fav, TITLES.plain, TITLES.slow, TITLES.sound];
const activeAddress = async () => (await B('toolbar')).fieldText || '';

try {
  await launch();
  const mode0 = await setMode('dark');
  console.log(`[probe] theme: ${mode0}`);

  // ── 0. The empty case: no site open ──
  console.log('\n[0] No site open');
  await showBrowserSidebar();
  {
    const sb = await B('sidebarInfo');
    check('0. the Browser sidebar offers a New Tab row with no site open', sb.shown && sb.newTabs.some((n) => n.isRow), sb);
    await shot('0-sidebar-empty.png');
  }

  // ── Pages and Dashboard tabs, then four sites ──
  await run('file.openFile', path.join(workspace, 'note.md')).catch(() => {});
  await sleep(800);
  await run('dashboard.open').catch(() => {});
  await sleep(1200);
  const tabsBefore = await B('editorTabs');
  console.log(`[probe] tab row before any site: ${short(tabsBefore.map((t) => t.name))}`);

  const vFav = await openSite(`${PIN}/fav`);
  const vPlain = await openSite(`${A}/plain`);
  const vSound = await openSite(`${A}/sound`);
  // Two older pages for history, closed again.
  for (const p of ['/old1', '/old2']) {
    const v = await openSite(`${A}${p}`);
    await page.evaluate(async (title) => {
      const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
      for (const g of es._editorPart.groups) for (const e of [...g.model.editors]) if (e.typeId === 'browser.page' && (e.name || '').includes(title)) await es.closeEditor(e, g.model.id, true).catch(() => {});
    }, p === '/old1' ? TITLES.old1 : TITLES.old2);
    await wcEval(v.webContentsId, '(wc) => wc.close()').catch(() => {});
    await sleep(400);
  }
  await showBrowserSidebar();
  await sleep(800);

  // ── 1. One row above a site (1A) ──
  console.log('\n[1] One row above a site (1A)');
  await run('browser.openUrl', `${A}/plain`).catch(() => {}); // a new tab on the plain page: the active site
  await sleep(1500);
  {
    const tb = await B('toolbar');
    await shot('1-site-toolbar.png');
    check('1. Back, Forward, Reload and the address field sit on one row', tb.address && tb.navRow, tb);
    check('1. the address field shows the host and the path', /127\.0\.0\.1/.test(tb.fieldText) && /\/plain/.test(tb.fieldText), tb.fieldText);
    check('1. the shield control and the star are inside the address field (a box holding the address, not the Back/Reload row)', !!tb.field && !tb.fieldHoldsNav, { field: tb.field, fieldHoldsNav: tb.fieldHoldsNav, shield: tb.shield, star: tb.star });
    check('1. the shield sits at the left of the address text', !!tb.shield && !!tb.field && tb.shield.box.right <= tb.addressBox.left + 2, { shield: tb.shield, address: tb.addressBox });
    check('1. the star sits at the right of the address text', !!tb.star && !!tb.field && tb.star.box.left >= tb.addressBox.right - 2, { star: tb.star, address: tb.addressBox });
    check('1. no New Tab (+) button in the toolbar row', tb.newTab.length === 0, tb.newTab);
    check('1. one Back and one Forward in the editor (the workbench breadcrumb is not shown on a site tab)', tb.backs === 1 && tb.fwds === 1, { backs: tb.backNames, fwds: tb.fwds });
    check('1. the row sits right under the tab row (no bar between them)', typeof tb.gapToTabs === 'number' && tb.gapToTabs <= 12, tb.gapToTabs);
    check('1. the address text is readable (contrast >= 4.5:1, dark theme)', tb.addressContrast >= 4.5, tb.addressContrast);
  }

  // ── 2. Tabs in the Browser sidebar (2B) ──
  console.log('\n[2] Tabs in the Browser sidebar (2B)');
  // A tab that keeps loading.
  const vSlow = await openSite(`${A}/slow`, false);
  await sleep(1200);
  await showBrowserSidebar();
  {
    const rows = {};
    for (const t of ALLROW) rows[t] = await B('rowInfo', t);
    await shot('2-sidebar-tabs.png');
    const missing = ALLROW.filter((t) => !rows[t]);
    check('2. the sidebar lists each open site as a row with its title', missing.length === 0, { missing, sidebar: await B('sidebarText') });
    check('2. each row has a close control', ALLROW.every((t) => rows[t]?.closer), Object.fromEntries(ALLROW.map((t) => [t, rows[t]?.closer || null])));
    check('2. the row of a site with an icon shows that icon (an image that loaded)', !!rows[TITLES.fav] && (rows[TITLES.fav].imgs.length > 0 || rows[TITLES.fav].bgImgs.length > 0), rows[TITLES.fav]);
    const slowLoading = await wcEval(vSlow.webContentsId, '(wc) => wc.isLoading()');
    check('2. the row of a site still loading shows a loading indicator', slowLoading === true && !!rows[TITLES.slow] && (rows[TITLES.slow].busy || rows[TITLES.slow].spinning), { slowLoading, row: rows[TITLES.slow] });
    check('2. a row of a site done loading shows none', !!rows[TITLES.plain] && !rows[TITLES.plain].busy && !rows[TITLES.plain].spinning, rows[TITLES.plain]);
    const selected = ALLROW.filter((t) => rows[t]?.selected);
    check('2. exactly one row is marked active, the site being shown (Slow page)', selected.length === 1 && selected[0] === TITLES.slow, selected);
    // The loading indicator goes when the page finishes.
    release();
    const done = await waitFor(async () => (await wcEval(vSlow.webContentsId, '(wc) => !wc.isLoading()')) === true, 25000, 500);
    await sleep(800);
    const after = await B('rowInfo', TITLES.slow);
    check('2. the loading indicator goes once the page has loaded', done === true && !!after && !after.busy && !after.spinning, { done, after });
  }

  // Sound: a click into the page view starts a tone; the main process says when the tab is audible.
  {
    const showView = (tabId) => page.evaluate((t) => window.parallxElectron.browser.view('bounds', t, { x: 0, y: 60, width: 1000, height: 700, visible: true }).catch(() => {}), tabId).catch(() => {});
    await showView(vSound.tabId);
    await app.evaluate(async ({ webContents }, id) => { const w = webContents.fromId(id); for (const t of ['mouseDown', 'mouseUp']) { w.sendInputEvent({ type: t, x: 200, y: 200, button: 'left', clickCount: 1 }); await new Promise((r) => setTimeout(r, 60)); } }, vSound.webContentsId);
    const audible = await waitFor(async () => (await wcEval(vSound.webContentsId, '(wc) => wc.isCurrentlyAudible()')) === true, 8000, 300);
    await sleep(1200);
    const row = await B('rowInfo', TITLES.sound);
    if (audible !== true) {
      // --mute-audio may keep Chromium from calling the tab audible; then the check cannot be made here.
      // Not counted as a problem: the flags every run must use make it unrunnable, not failed. Named in the last lines.
      console.log(' NOT RUN 2. a row of a site playing sound shows a sound indicator: the tab never reported audible under --mute-audio');
      notRun.push('2. sound indicator (Chromium reports no audible tab under --mute-audio)');
    } else {
      check('2. a row of a site playing sound shows a sound indicator', !!row && row.sound, row);
      const quiet = await B('rowInfo', TITLES.plain);
      check('2. a silent site\'s row shows none', !!quiet && !quiet.sound, quiet);
      await shot('2-sidebar-sound.png');
    }
    await app.evaluate(({ webContents }, id) => { const w = webContents.fromId(id); w.executeJavaScript('window.__c && window.__c.close()').catch(() => {}); }, vSound.webContentsId).catch(() => {});
  }

  // The editor tab row: every open site its own tab (his rule, 2026-12-10), the note and the Dashboard untouched.
  {
    const tabs = await B('editorTabs');
    const names = tabs.map((t) => t.name);
    const others = tabsBefore.map((t) => t.name);
    const browserTabs = names.filter((n) => !others.includes(n));
    const sites = await openSiteTitles();
    const miss = unmatched(sites, browserTabs);
    check('2. the editor tab row gives each open site its own tab, named by its title (five sites, five tabs)', sites.length === 5 && browserTabs.length === sites.length && miss.length === 0, { sites, browserTabs, noTabOfItsOwn: miss });
    check('2. the note and Dashboard tabs are still in the tab row', others.length >= 1 && others.every((n) => names.includes(n)), { before: others, now: names });
  }

  // A click on a row shows that site; that row becomes the active one.
  {
    const r = await B('rowInfo', TITLES.fav);
    await clickBox(r?.box && { x: r.box.x + 8, y: r.box.y + 2, w: Math.min(80, r.box.w / 3), h: r.box.h - 4 });
    await sleep(1200);
    const addr = await activeAddress();
    const now = await B('rowInfo', TITLES.fav);
    check('2. clicking a row shows that site (the address shows it)', /localhost/.test(addr) && /\/fav/.test(addr), { addr, row: r });
    check('2. and that row is now the active one', !!now && now.selected, now);
    const tabs = await B('editorTabs');
    const others = tabsBefore.map((t) => t.name);
    const browserTabs = tabs.map((t) => t.name).filter((n) => !others.includes(n));
    const sites = await openSiteTitles();
    const sel = tabs.find((t) => t.selected);
    check('2. after switching sites every site still has its own tab (none removed or merged), the Favicon page tab selected', sites.length === 5 && browserTabs.length === sites.length && unmatched(sites, browserTabs).length === 0 && !!sel && sel.name.includes(TITLES.fav), { sites, browserTabs, selected: sel?.name });
  }

  // Pinned sites: pin the localhost site with what the sidebar offers, else star it.
  let pinnedHow = 'none';
  {
    let pinBox = await B('rowControl', TITLES.fav, '^pin\\b');
    if (!pinBox) {
      const r = await B('rowInfo', TITLES.fav);
      if (r) { await page.mouse.click(r.box.x + r.box.w / 2, r.box.y + r.box.h / 2, { button: 'right' }); await sleep(600); }
      pinBox = await B('findMenuItem', '^pin\\b');
      if (pinBox) pinnedHow = 'the row menu\'s Pin';
    } else pinnedHow = 'the row\'s Pin control';
    if (pinBox) { await clickBox(pinBox); await sleep(800); }
    else {
      await page.keyboard.press('Escape'); await sleep(200);
      let tb = await B('toolbar');
      if (!/localhost/.test(tb.fieldText || '')) { await run('browser.openUrl', `${PIN}/fav`); await sleep(2000); tb = await B('toolbar'); }
      if (tb.star) { await clickBox(tb.star.box); pinnedHow = 'the star (no Pin offered)'; await sleep(1000); await page.keyboard.press('Escape'); await sleep(300); }
    }
    console.log(`[probe] pinned the localhost site with ${pinnedHow}`);
    const firstRowTop = Math.min(...(await Promise.all(ALLROW.map((t) => B('rowInfo', t)))).filter(Boolean).map((r) => r.box.top), 1e9);
    const tiles = await B('sidebarTiles', firstRowTop === 1e9 ? 0 : firstRowTop);
    const pinTile = tiles.find((t) => /localhost|favicon page/i.test(`${t.name} ${t.title} ${t.alt}`));
    await shot('2-sidebar-pinned.png');
    check(`2. the pinned site shows as a tile above the tab list (pinned with ${pinnedHow})`, firstRowTop !== 1e9 && !!pinTile, { firstRowTop, tiles });
    if (pinTile) {
      // Show another site, then the tile brings the pinned one back.
      const p = await B('rowInfo', TITLES.plain);
      if (p) { await clickBox({ x: p.box.x + 8, y: p.box.y + 2, w: Math.min(80, p.box.w / 3), h: p.box.h - 4 }); await sleep(900); }
      await clickBox(pinTile.box); await sleep(1200);
      const addr = await activeAddress();
      check('2. clicking the pinned tile shows that site', /localhost/.test(addr), addr);
    }
  }

  // The New Tab row: right after the last tab, above Bookmarks; a click opens a tab.
  {
    // Every row of every title: two tabs share a title here, and the later one may be the last row.
    const lb = await B('lastRowBottom', [...ALLROW, TITLES.typed]);
    const lastBottom = lb > 0 ? lb : null;
    const sb = await B('sidebarInfo');
    const nt = sb.newTabs.find((n) => lastBottom !== null && n.box.top >= lastBottom - 1) || sb.newTabs[0] || null;
    check('2. a New Tab row sits right after the last tab', !!nt && nt.isRow && lastBottom !== null && nt.box.top >= lastBottom - 1 && nt.box.top - lastBottom <= 24, { lastBottom, newTabs: sb.newTabs });
    const viewsBefore = (await views()).length;
    const tabsBeforeClick = await B('editorTabs');
    if (nt) await clickBox(nt.box);
    await sleep(1500);
    const tabsAfter = await B('editorTabs');
    const ntp = await B('newTabPage');
    const rowCount = (await B('sidebarText')).split(/\n/).filter((l) => /^new tab$/i.test(l.trim())).length;
    const ntNames = (ts) => ts.filter((t) => /new tab/i.test(t.name)).length;
    const selAfter = tabsAfter.find((t) => t.selected);
    check('2. clicking New Tab opens a new tab showing the New Tab page, and adds one tab to the tab row, named New Tab and selected', !!nt && !!ntp?.search && tabsAfter.length === tabsBeforeClick.length + 1 && ntNames(tabsAfter) === ntNames(tabsBeforeClick) + 1 && !!selAfter && /new tab/i.test(selAfter.name), { selected: selAfter?.name, viewsBefore, tabsBefore: tabsBeforeClick.map((t) => t.name), tabsAfter: tabsAfter.map((t) => t.name), search: ntp?.search, sidebarNewTabLines: rowCount });
  }

  // ── 3. The New Tab page (3A) ──
  console.log('\n[3] The New Tab page (3A)');
  {
    await sleep(800);
    const n = await B('newTabPage');
    await shot('3-new-tab-page.png');
    const firstHead = n?.heads?.[0];
    check('3. a title above the search box', !!n?.search && !!firstHead && firstHead.text.length > 0 && firstHead.box.bottom <= n.search.box.top + 2, { heads: n?.heads, search: n?.search });
    check('3. a search or address box', !!n?.search, n?.search);
    const tile = n?.clickables?.find((c) => /localhost|favicon page/i.test(`${c.name} ${c.title}`));
    check('3. the pinned site shows as a tile', !!tile, n?.clickables?.slice(0, 12));
    const pickHead = n?.heads?.find((h) => /pick up where you left off/i.test(h.text));
    check('3. a "Pick up where you left off" heading', !!pickHead, n?.heads);
    const visited = [TITLES.plain, TITLES.sound, TITLES.old1, TITLES.old2, TITLES.slow, TITLES.fav];
    const below = pickHead ? n.texts.filter((t) => t.box.top >= pickHead.box.bottom - 1 && visited.some((v) => t.text.includes(v))) : [];
    check('3. under it, one to three pages from history', below.length >= 1 && below.length <= 3, below.map((t) => t.text));
    const histLike = n ? n.texts.filter((t) => visited.some((v) => t.text.includes(v)) && !/localhost|favicon page/i.test(t.text)) : [];
    check('3. quiet: no more than three history pages on the page, at most three headings, no other list', !!n && histLike.length <= 3 && n.heads.length <= 3 && !n.heads.some((h) => /recently visited|bookmarks|downloads|news/i.test(h.text)), { heads: n?.heads?.map((h) => h.text), histLike: histLike.map((t) => t.text) });
    // The search box takes an address.
    if (n?.search) {
      await clickBox(n.search.box);
      await page.keyboard.type(`${A}/typed`);
      await page.keyboard.press('Enter');
      await sleep(2000);
      const addr = await activeAddress();
      check('3. typing an address in the box and Enter opens it', /\/typed/.test(addr), addr);
    }
  }

  // Ctrl+T, twice: two more rows, and two more tabs in the tab row.
  {
    const count = async () => (await B('sidebarText')).split(/\n/).filter((l) => /^new tab$/i.test(l.trim())).length;
    const rowsNT0 = await count();
    const tabs0 = await B('editorTabs');
    // Focus inside the Browser's editor (its address field), as a person would be.
    const tb = await B('toolbar');
    if (tb.addressBox) { await clickBox(tb.addressBox); await page.keyboard.press('Escape'); }
    await page.keyboard.press('Control+t'); await sleep(1200);
    await page.keyboard.press('Control+t'); await sleep(1200);
    const rowsNT = await count();
    const tabs = await B('editorTabs');
    check('2. Ctrl+T twice opens two new tabs, listed in the sidebar', rowsNT - rowsNT0 >= 2, { before: rowsNT0, after: rowsNT, sidebar: await B('sidebarText') });
    const ntIn = (ts) => ts.filter((t) => /new tab/i.test(t.name)).length;
    const selNow = tabs.find((t) => t.selected);
    check('2. and the tab row holds two more tabs, each named New Tab, the last one opened selected', tabs.length === tabs0.length + 2 && ntIn(tabs) === ntIn(tabs0) + 2 && !!selNow && /new tab/i.test(selNow.name), { before: tabs0.map((t) => t.name), after: tabs.map((t) => t.name), selected: selNow?.name });
    await shot('2-sidebar-after-ctrl-t.png');
  }

  // Close through the row: the Plain page's tab goes, its page view is destroyed, the others stay.
  {
    const r = await B('rowInfo', TITLES.plain);
    if (r) { await page.mouse.move(r.box.x + r.box.w / 2, r.box.y + r.box.h / 2); await sleep(300); }
    const r2 = await B('rowInfo', TITLES.plain);
    const plainIds = (await views()).filter((v) => /\/plain$/.test(v.url || '')).map((v) => v.tabId);
    if (r2?.closer) await clickBox(r2.closer.box);
    await sleep(1200);
    const gone = await B('rowInfo', TITLES.plain);
    const left = (await views()).filter((v) => /\/plain$/.test(v.url || '')).map((v) => v.tabId);
    const others = await Promise.all([TITLES.fav, TITLES.sound].map((t) => B('rowInfo', t)));
    check('2. the row\'s close control closes that tab (row gone, one page view fewer)', !!r2?.closer && left.length === plainIds.length - 1, { closer: r2?.closer, plainIds, left, rowAfter: gone && gone.name });
    check('2. the other rows stay', others.every(Boolean), others.map((o) => o && o.name));
  }

  // Bookmarks, Downloads and Site Settings below the tabs: headings and readable rows.
  {
    const sb = await B('sidebarInfo');
    const rows = (await Promise.all([TITLES.fav, TITLES.sound, TITLES.slow].map((t) => B('rowInfo', t)))).filter(Boolean);
    const lastBottom = rows.length ? Math.max(...rows.map((r) => r.box.bottom)) : Infinity;
    const want = ['Bookmarks', 'Downloads', 'Site Settings'];
    const found = want.map((w) => sb.heads.find((h) => h.text.toLowerCase().startsWith(w.toLowerCase())) || null);
    check('2. Bookmarks, Downloads and Site Settings are section headings in the sidebar', found.every(Boolean), sb.heads);
    check('2. the three sections sit below the tabs', found.every((h) => h && h.box.top >= lastBottom - 1), { lastBottom, found });
    check('2. their headings are readable (>= 4.5:1, not uppercase)', found.every((h) => h && h.contrast >= 4.5 && !h.upper), found);
    check('2. every control in the browser sidebar has a name', sb.unnamed.length === 0, sb.unnamed);
    await shot('2-sidebar-sections.png');
  }

  // ── 5. Keyboard and names ──
  console.log('\n[5] Keyboard and names');
  {
    await B('focusFirstIn', null);
    const reached = [];
    const looks = [];
    for (let i = 0; i < 40; i++) {
      const a = await B('active');
      if (a) reached.push(a);
      if (a?.inSidebar) looks.push({ name: a.name, look: await B('focusLook') });
      await page.keyboard.press('Tab'); await sleep(80);
      // Inside a list that moves by arrows, walk it too.
      const b = await B('active');
      if (b && b.inSidebar && /^(option|tab|treeitem|row|gridcell)$/.test(b.role || '')) {
        for (let k = 0; k < 10; k++) { await page.keyboard.press('ArrowDown'); await sleep(60); const c = await B('active'); if (c) { reached.push(c); looks.push({ name: c.name, look: await B('focusLook') }); } }
      }
    }
    const names = reached.filter((r) => r.inSidebar).map((r) => r.name);
    const rowsHit = [TITLES.fav, TITLES.sound, TITLES.slow].filter((t) => names.some((n) => n.includes(t)));
    check('5. each site row in the sidebar is reached by keyboard', rowsHit.length === 3, { rowsHit, names: [...new Set(names)].slice(0, 30) });
    const lastRowBottom = await B('lastRowBottom', [...ALLROW, TITLES.typed]);
    check('5. the New Tab row (after the last tab) is reached by keyboard', lastRowBottom > 0 && reached.some((r) => r.inSidebar && /^new tab\b/i.test(r.name) && r.box.top >= lastRowBottom - 1), { lastRowBottom, newTabFocus: reached.filter((r) => /^new tab/i.test(r.name)).map((r) => r.box) });
    check('5. a close control is reached by keyboard', names.some((n) => /^close\b|close tab/i.test(n)), [...new Set(names)].slice(0, 30));
    check('5. the pinned tile is reached by keyboard', names.some((n) => /localhost|favicon page/i.test(n) && !/^close/i.test(n)), [...new Set(names)].slice(0, 30));
    const noRing = looks.filter((l) => l.look && !l.look.outline && !l.look.shadow).map((l) => l.name);
    check('5. each focused control in the sidebar shows its focus (outline or ring)', looks.length > 0 && noRing.length === 0, { noRing: [...new Set(noRing)].slice(0, 10), seen: looks.length });
    // Enter on a focused site row shows that site.
    await B('focusFirstIn', TITLES.sound);
    let onRow = await page.evaluate((t) => window.__bl.activeInRow(t), TITLES.sound);
    if (onRow) { await page.keyboard.press('Enter'); await sleep(1200); }
    const addr = await activeAddress();
    check('5. Enter on a focused site row shows that site', onRow && /\/sound/.test(addr), { onRow, addr });
    // The toolbar: from the address field, the shield and the star by Tab and Shift+Tab, on a site.
    if (!/^https?:|127\.0\.0\.1|localhost/.test(await activeAddress())) { await run('browser.openUrl', `${A}/plain`); await sleep(2000); }
    const tb = await B('toolbar');
    if (tb.addressBox) { await clickBox(tb.addressBox); await sleep(200); }
    const seen = [];
    for (const k of ['Shift+Tab', 'Shift+Tab', 'Shift+Tab']) { await page.keyboard.press(k); await sleep(80); const a = await B('active'); if (a) seen.push(a.name); }
    if (tb.addressBox) { await clickBox(tb.addressBox); await sleep(200); }
    for (const k of ['Tab', 'Tab', 'Tab']) { await page.keyboard.press(k); await sleep(80); const a = await B('active'); if (a) seen.push(a.name); }
    await page.keyboard.press('Escape');
    check('5. the shield control is reached by keyboard from the address field, named', seen.some((n) => /shield|site settings|site controls|tracker|privacy|protection/i.test(n)), seen);
    check('5. the star is reached by keyboard from the address field, named', seen.some((n) => /bookmark|\bstar\b|favou?rite/i.test(n)), seen);
  }

  // ── 4. Internal pages readable, dark and light ──
  console.log('\n[4] Internal pages, measured');
  for (const mode of ['dark', 'light']) {
    const got = await setMode(mode);
    // As a person meets them: a tab showing a white site, then the internal page typed into that tab's address field.
    // (Today the page area keeps the last site's own colour, so this is where they turn light.)
    await openSite(`${A}/plain`);
    const typeAddress = async (text) => {
      const t = await B('toolbar');
      if (!t.addressBox) return false;
      await clickBox(t.addressBox); await sleep(150);
      await page.keyboard.press('Control+a'); await page.keyboard.type(text); await page.keyboard.press('Enter');
      await sleep(1600);
      return true;
    };
    for (const [label, addr, isShown] of [
      ['New Tab', 'about:newtab', async () => !!(await B('newTabPage'))?.search],
      ['Bookmarks', 'about:bookmarks', async () => (await B('newTabPage'))?.heads.some((h) => /bookmarks/i.test(h.text))],
      ['History', 'about:history', async () => (await B('newTabPage'))?.heads.some((h) => /history/i.test(h.text))],
      ['Site Settings', 'about:shields', async () => (await B('newTabPage'))?.heads.some((h) => /blocked trackers|site settings|shields/i.test(h.text))],
    ]) {
      // Back to the white site first, so the tab has just shown a light page.
      await typeAddress(`${A}/plain`);
      await sleep(600);
      const typed = await typeAddress(addr);
      const there = typed && await isShown();
      check(`4. ${label} page (${got}): typed ${addr} into a site tab's address field and the page shows`, !!there, { typed, heads: (await B('newTabPage'))?.heads?.map((h) => h.text) });
      const rd = await B('readability');
      await shot(`4-${mode}-${label.replace(/\s+/g, '-').toLowerCase()}.png`);
      const bgOk = rd && rd.pageLum !== null && (mode === 'dark' ? rd.pageLum < 0.12 : rd.pageLum > 0.6);
      check(`4. ${label} page (${got}): the page background follows the ${mode} theme`, !!bgOk, rd && { pageBg: rd.pageBg, pageLum: rd.pageLum });
      check(`4. ${label} page (${got}): every text >= 4.5:1 against its background`, !!rd && rd.count > 0 && rd.below45 === 0, rd && { count: rd.count, below: rd.below45, worst: rd.worst });
    }
    const tb = await B('toolbar');
    if (mode === 'light') check('1. the address text is readable in the light theme too', tb.addressContrast >= 4.5, tb.addressContrast);
  }
  await setMode('dark');

  // ── The + right after the last tab of the editor tab row (his rule) ──
  console.log('\n[+] The + after the last tab');
  {
    const p0 = await B('tabRowPlus');
    const tabs0 = await B('editorTabs');
    await shot('plus-before.png');
    const after = p0?.plus && p0.last && p0.plus.box.left >= p0.maxRight - 1 && p0.plus.box.left - p0.last.box.right <= 24 && Math.abs((p0.plus.box.top + p0.plus.box.h / 2) - (p0.last.box.top + p0.last.box.h / 2)) <= 8;
    if (p0?.plus) await clickBox(p0.plus.box);
    await sleep(1500);
    const tabs = await B('editorTabs');
    const last = tabs[tabs.length - 1];
    const noteAt = tabs.findIndex((t) => /note\.md/.test(t.name));
    const ntIn = (ts) => ts.filter((t) => /new tab/i.test(t.name)).length;
    await shot('plus-after.png');
    check('+. a New Tab (+) control sits in the editor tab row right after the last tab', !!after, p0);
    check('+. clicking it adds one New Tab tab at the end of the row, selected, after the page tabs (note.md)', !!p0?.plus && tabs.length === tabs0.length + 1 && ntIn(tabs) === ntIn(tabs0) + 1 && !!last && /new tab/i.test(last.name) && last.selected && noteAt >= 0 && noteAt < tabs.length - 1, { before: tabs0.map((t) => t.name), after: tabs.map((t) => t.name), selected: tabs.find((t) => t.selected)?.name });
  }

  // ── After a restart: every restored site its own tab in the tab row ──
  console.log('\n[R] After closing and opening the app');
  {
    const names0 = tabsBefore.map((t) => t.name);
    await app.close().catch(() => {});
    await launch();
    await sleep(2500);
    await showBrowserSidebar();
    await sleep(800);
    const tabs = await B('editorTabs');
    const browserTabs = tabs.map((t) => t.name).filter((n) => !names0.includes(n));
    const rows = await B('sidebarTabRows');
    const miss = unmatched(rows.map((r) => r.replace(/^new tab.*$/i, 'New Tab')), browserTabs);
    check('R. after a restart each restored site has its own tab in the tab row (as many Browser tabs as sidebar rows, two or more)', rows.length >= 2 && browserTabs.length === rows.length && miss.length === 0, { sidebarRows: rows, browserTabs, noTabOfItsOwn: miss });
    await shot('R-after-restart.png');
  }
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  await shot('stopped.png');
} finally {
  await app?.close().catch(() => {});
  srv.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] not run: ${notRun.length ? notRun.join('; ') : 'none'}`);
console.log(`[probe] ${total} checks, ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
