// browser-parity-acceptance.mjs: @acceptance assessment of the Browser extension against standard browser features.
//
// Written from the owner's request before any of it is built, by a verifier;
// the builder does not edit it. His words: "we need a true assessment of
// standard browser features", "we need an assessment probe". He named five
// complaints, each checked here as a person would meet it:
//   1. zoom in/out are not easy to use: he has to reopen the menu each step
//      and cannot pick a zoom percent;
//   2. no right-click Save Image As;
//   3. no Ctrl+scroll zoom;
//   4. "the browser flashes every time I right click the page";
//   5. "going back does not correctly retain prior page position".
//
// The bar is what Chrome and Firefox BOTH do on Windows (bar-researcher,
// 2026-12-05). The vendor pages could not be opened from the environment the
// bar was read in, so each item rests on a search summary [S] or on memory
// [M], as the bar gives it; source keys as given:
//   Zoom [S] (Ctrl+= / Ctrl+- / Ctrl+0, Ctrl+wheel, per-site zoom, percent
//     shown while not 100% and adjustable without reopening a menu: Chrome's
//     bubble, Firefox's address-bar percent; steps about 25/30%..500%).
//   Right-click [S][M] (page, link, image, link+image, video, selection and
//     editable menus; Inspect last; Shift+F10 / menu key; no visible
//     disturbance of the page when the menu opens).
//   Keyboard [S] (Chrome and Firefox keyboard shortcut pages).
//   Mouse [M] (X1/X2, middle-click, Ctrl/Shift+click, middle-click a tab,
//     right-click Back, Ctrl+wheel, hover shows URL).
//   Navigation [S] (HTML spec scrollRestoration "auto", form state restore).
//   Tabs, Downloads, PDFs, Find, Print, View source, DevTools, Spellcheck,
//   Passwords, Fullscreen, Media [S][M].
//
// How it runs: the real built app, a throwaway app root and workspace, the
// Browser turned on through IToolEnablementService, fixture pages from a
// local HTTP server (127.0.0.1 and localhost: two origins, no internet). The
// window is SHOWN (no PARALLX_HIDDEN_PROBE: a hidden window never puts the
// native page view on screen, so flashes, wheel input and back-scroll could
// not be seen), so run it under a virtual display on Linux:
//
//   mkdir -p test-results && xvfb-run -a -s "-screen 0 1400x900x24" \
//     node tests/probes/browser-parity-acceptance.mjs test-results/parity
//
// Input is real: webContents.sendInputEvent into the page view (wheel with
// Ctrl, right and middle buttons, keys), Playwright's mouse and keyboard in
// the app window, menu rows clicked in the DOM. Results are read back from the
// app: getZoomFactor, getURL, scrollY, the menu rows in the DOM, files on
// disk, the view list, the clipboard, what the main process saw. The save
// dialog is stubbed in main (dialog.showSaveDialog / showSaveDialogSync, and a
// download left without a path) to answer a path under <outDir>/saves, and
// whether a dialog was asked for is recorded. wc.print, shell.openPath and
// shell.showItemInFolder are stubbed to record only. A native Menu.popup, if
// the app ever uses one, is recorded instead of shown and read the same way.
//
// The flash check records the screen with ffmpeg x11grab at 60 fps while the
// page is right-clicked and the menu closed with Escape; a frame whose page
// area (outside the menu's own rectangle) differs markedly from both the
// frame before and the frame after is a flash. Offending frames are saved.
//
// One line per bar item: ok, FAIL with what came back, or NOT RUN with why.
// Every check runs even when an earlier one fails (each step is time-boxed).
// A count at the end and <outDir>/report.json. Exit 1 on any FAIL.
//
// Not runnable here (reported NOT RUN): X1/X2 side buttons (on Windows they
// arrive as the window's app-command; sendInputEvent has no such buttons; a
// stand-in that emits app-command is reported on its own line), picture-in-
// picture, the real print dialog and preview, password saving on a real
// site, and spelling suggestions when the spellchecker has no dictionary
// (downloaded from the internet on Linux).
import fs from 'node:fs/promises';
import { appendFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { spawn, execFileSync } from 'node:child_process';
import { _electron as electron } from 'playwright';
import { tinyPdf } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] && !process.argv[2].startsWith('--') ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'parity-'));
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
const saveDir = path.join(root, 'saves');
const framesDir = path.join(root, 'flash');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots, saveDir, framesDir]) await fs.mkdir(d, { recursive: true });
try { await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_HIDDEN_PROBE;

const t0 = Date.now();
const progressLog = path.join(root, 'progress.log');
const note = (m) => { const l = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`; appendFileSync(progressLog, l + '\n'); if (process.env.PARITY_VERBOSE) console.log(l); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (ms, label, p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms} ms: ${label}`)), ms))]);
const HAS_FFMPEG = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const DISPLAY = process.env.DISPLAY || '';
const SCREEN = { w: 1400, h: 900 };

// ── Results ──
const results = [];
const short = (v) => { let s; try { s = JSON.stringify(v); } catch { s = String(v); } return s && s.length > 700 ? s.slice(0, 700) + '…' : s; };
function line(area, item, status, got) {
  results.push({ area, item, status, got: got === undefined ? null : got });
  const tag = status === 'ok' ? '  ok    ' : status === 'FAIL' ? ' FAIL   ' : ' NOT RUN';
  console.log(`${tag} [${area}] ${item}${status === 'ok' ? '' : `: ${status === 'NOT RUN' ? got : short(got)}`}`);
}
/**
 * One step: the items it answers, a time box, and a body that calls
 * put(item, ok, got) or skip(item, why). Whatever it leaves unanswered (a
 * throw, a timeout) is a FAIL naming the error, so every item gets a line.
 */
async function step(area, items, ms, fn) {
  const done = new Set();
  const put = (item, ok, got) => { if (done.has(item)) return; done.add(item); line(area, item, ok ? 'ok' : 'FAIL', got); };
  const skip = (item, why) => { if (done.has(item)) return; done.add(item); line(area, item, 'NOT RUN', why); };
  note(`step ${area}: ${items[0]}`);
  if (!alive()) { for (const it of items) skip(it, `the app is not running (${short(exited)})`); return; }
  await app.evaluate(() => globalThis.__probe.lastListener()).catch(() => {});
  let err = null;
  try { await within(ms, items[0], fn(put, skip)); } catch (e) { err = e; note(`  ! ${e && e.stack || e}`); }
  const died = !alive();
  for (const it of items) if (!done.has(it)) put(it, false, died ? { appExited: exited, during: 'this step', error: String(err && err.message || err || '') } : { stepError: String(err && err.message || err || 'the step did not answer this item') });
  if (died) {
    // The rest of the assessment still runs: a new app on the same profile.
    note(`the app exited during "${items[0]}": relaunching`);
    try { await launch(); } catch (e) { note(`relaunch failed: ${e.message}`); }
    return;
  }
  await cleanupBetween().catch(() => {});
}

// ── Fixtures ──
function crcTable() { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; }
const CRC = crcTable();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, f) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = f(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PIC = png(120, 80, (x, y) => (x < 60 ? [220, 40, 40] : [40, 40, 220]).map((v) => (y < 40 ? v : 255 - v)));
const PIC2 = png(120, 80, (x) => (x < 60 ? [240, 200, 0] : [0, 160, 80]));
const FAV = png(16, 16, () => [255, 0, 170]);
const PDF = tinyPdf('Parity probe PDF');
let VIDEO = null;
if (HAS_FFMPEG) {
  const vf = path.join(root, 'clip.webm');
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=160x120:d=2', '-c:v', 'libvpx', '-b:v', '200k', vf]); VIDEO = await fs.readFile(vf); } catch { VIDEO = null; }
}

const html = (title, body, head = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}<style>body{font:16px sans-serif;margin:0}</style></head><body>${body}</body></html>`;
const LONG_ROWS = Array.from({ length: 300 }, (_, i) => `<p style="height:40px;margin:0;border-bottom:1px solid #ccc">Row ${i}</p>`).join('');
const DYN_SCRIPT = `<script>addEventListener('load', () => setTimeout(() => { const d = document.getElementById('dyn'); for (let i = 0; i < 300; i++) { const p = document.createElement('p'); p.style.cssText = 'height:40px;margin:0;border-bottom:1px solid #ccc'; p.textContent = 'Row ' + i; d.appendChild(p); } window.__built = true; }, 400));</script>`;
const FIXED_LINK = (href) => `<a id="go" href="${href}" style="position:fixed;left:20px;top:20px;padding:10px 16px;background:#ffd;font-size:20px;z-index:9">Go on</a>`;
const requests = [];
const routes = {
  '/zoom-a': () => html('Site A', '<h1 style="margin:60px">Site A</h1><p style="margin:60px">Zoom fixture.</p><script>window.__ctrlWheels = 0; addEventListener("wheel", (e) => { if (e.ctrlKey) window.__ctrlWheels++; }, { passive: true });</script>'),
  '/zoom-b': () => html('Site B', '<h1 style="margin:60px">Site B</h1>'),
  '/menu': () => html('Menu fixture', `
    <img id="pic" src="/pic.png" width="120" height="80" style="position:absolute;left:40px;top:40px">
    <a id="lnk" href="/target.html" style="position:absolute;left:40px;top:160px;font-size:20px">Plain link</a>
    <a id="lnkimg" href="/target2.html" style="position:absolute;left:40px;top:220px"><img id="pic2" src="/pic2.png" width="120" height="80"></a>
    <p id="sel" style="position:absolute;left:40px;top:320px;font-size:20px;margin:0">Select these words please</p>
    <textarea id="ed" spellcheck="true" style="position:absolute;left:40px;top:380px;width:320px;height:60px;font-size:18px"></textarea>
    ${VIDEO ? '<video id="vid" src="/clip.webm" controls muted width="160" height="120" style="position:absolute;left:420px;top:40px"></video>' : ''}
    <!-- probe-source-marker -->`),
  '/target.html': () => html('Target one', '<p>Target one body</p>'),
  '/target2.html': () => html('Target two', '<p>Target two body</p>'),
  '/pic.png': { body: PIC, type: 'image/png' },
  '/pic2.png': { body: PIC2, type: 'image/png' },
  '/fav.png': { body: FAV, type: 'image/png' },
  '/clip.webm': { body: VIDEO || Buffer.alloc(0), type: 'video/webm' },
  // A flat, high-contrast page: a solid colour with a black text block top left.
  '/flash': () => html('Flash fixture', '<div style="position:fixed;inset:0;background:#1f8a3a"></div><div id="blk" style="position:absolute;left:60px;top:60px;width:360px;height:160px;background:#000;color:#fff;font:28px sans-serif;padding:16px;box-sizing:border-box">Parity flash test<br>Black text block</div><script>window.__vis = []; document.addEventListener("visibilitychange", () => window.__vis.push(document.visibilityState)); window.__blur = 0; addEventListener("blur", () => window.__blur++);</script>'),
  '/long': () => html('Long static', FIXED_LINK('/long-next') + LONG_ROWS),
  '/long-next': () => html('Long next', FIXED_LINK('/long') + LONG_ROWS.replaceAll('Row ', 'Next row ')),
  '/dyn': () => html('Dynamic', FIXED_LINK('/long-next') + '<div id="dyn"></div>' + DYN_SCRIPT),
  '/dyn-nostore': { fn: () => html('Dynamic no-store', FIXED_LINK('/long-next') + '<div id="dyn"></div>' + DYN_SCRIPT), headers: { 'cache-control': 'no-store' } },
  '/form': () => html('Form', '<input id="t" name="t" style="position:absolute;left:40px;top:80px;width:300px;font-size:18px"><a id="go" href="/long-next" style="position:absolute;left:40px;top:160px;font-size:20px">Go on</a>'),
  '/hard': { fn: () => html('Hard reload', `<p style="margin:40px">Loaded ${Date.now()}</p>`), headers: { 'cache-control': 'max-age=3600' } },
  '/tab1': () => html('Tab one', '<h1>Tab one</h1>'),
  '/tab2': () => html('Tab two', '<h1>Tab two</h1>'),
  '/tab3': () => html('Tab three', '<h1>Tab three</h1>'),
  '/hist1': () => html('History one', '<a id="go" href="/hist2" style="font-size:24px;position:absolute;left:40px;top:40px">Next</a>'),
  '/hist2': () => html('History two', '<h1>History two</h1>'),
  '/find': () => html('Find fixture', '<p>one needle here</p><p>two needle there</p><p>three needle everywhere</p>'),
  '/links': () => html('Links fixture', `
    <a id="mid" href="/tab2" style="position:absolute;left:40px;top:40px;font-size:20px">Middle me</a>
    <a id="ctl" href="/tab3" style="position:absolute;left:40px;top:100px;font-size:20px">Ctrl me</a>
    <a id="shf" href="/hist2" style="position:absolute;left:40px;top:160px;font-size:20px">Shift me</a>
    <a id="hov" href="/hover-target-xyz" style="position:absolute;left:40px;top:220px;font-size:20px">Hover me</a>`),
  '/hover-target-xyz': () => html('Hover target', '<p>hover</p>'),
  '/fav': () => html('Favicon page', '<h1>Favicon</h1>', '<link rel="icon" href="/fav.png">'),
  '/audio': () => html('Audio page', '<button id="play" style="position:absolute;left:40px;top:40px;font-size:20px" onclick="const c = new AudioContext(); const o = c.createOscillator(); const g = c.createGain(); g.gain.value = 0.2; o.connect(g).connect(c.destination); o.start(); window.__playing = c.state">Play</button>'),
  '/dl': () => html('Downloads fixture', '<a id="slow" href="/dl-slow.bin" style="position:absolute;left:40px;top:40px;font-size:20px">Slow file</a><a id="small" href="/report-small.txt" style="position:absolute;left:40px;top:100px;font-size:20px">Small file</a><a id="ctrlj" href="/report-ctrlj.txt" style="position:absolute;left:40px;top:160px;font-size:20px">Ctrl J file</a>'),
  '/report-small.txt': { body: 'small report\n', type: 'text/plain', headers: { 'content-disposition': 'attachment; filename="report-small.txt"' } },
  '/report-ctrlj.txt': { body: 'ctrl j report\n', type: 'text/plain', headers: { 'content-disposition': 'attachment; filename="report-ctrlj.txt"' } },
  '/dl-slow.bin': 'slow',
  '/pdflink': () => html('PDF link', '<a id="pdf" href="/doc.pdf" style="position:absolute;left:40px;top:40px;font-size:20px">The PDF</a>'),
  '/doc.pdf': { body: PDF, type: 'application/pdf' },
  '/slow-page': 'slowpage',
  '/login': () => html('Sign in', '<form action="/welcome" method="post" style="position:absolute;left:40px;top:40px"><input id="u" name="username" autocomplete="username" style="display:block;font-size:18px;margin:8px 0"><input id="p" type="password" name="password" autocomplete="current-password" style="display:block;font-size:18px;margin:8px 0"><button id="s" style="font-size:18px">Sign In</button></form>'),
  '/welcome': () => html('Welcome', '<h1>Signed in</h1>'),
  '/fullscreen': () => html('Fullscreen', '<button id="fs" style="position:absolute;left:40px;top:40px;font-size:20px" onclick="document.documentElement.requestFullscreen()">Full screen</button>'),
  '/scroll': () => html('Scroll keys', LONG_ROWS),
};
const srv = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  requests.push({ path: p, method: req.method, pragma: req.headers.pragma || null, cacheControl: req.headers['cache-control'] || null, host: req.headers.host, at: Date.now() });
  const r = routes[p];
  if (!r) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
  if (r === 'slow') {
    // 64 KB every 250 ms for 100 s: a download that stays in progress.
    const chunk = Buffer.alloc(64 * 1024, 7); const total = 400; let sent = 0;
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="dl-slow.bin"', 'content-length': String(chunk.length * total) });
    const timer = setInterval(() => { if (res.destroyed || sent >= total) { clearInterval(timer); if (!res.destroyed) res.end(); return; } res.write(chunk); sent++; }, 250);
    res.on('close', () => clearInterval(timer));
    return;
  }
  if (r === 'slowpage') {
    // A page that keeps loading for 20 s.
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><title>Slow page</title><p>Loading slowly</p>');
    let n = 0; const timer = setInterval(() => { if (res.destroyed || n++ > 80) { clearInterval(timer); if (!res.destroyed) res.end('<p>done</p>'); return; } res.write(`<span>${n} </span>`); }, 250);
    res.on('close', () => clearInterval(timer));
    return;
  }
  if (typeof r === 'function') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(r()); return; }
  if (r.fn) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...r.headers }); res.end(r.fn()); return; }
  res.writeHead(200, { 'content-type': r.type, ...(r.headers || {}) }); res.end(r.body);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const PORT = srv.address().port;
const A = `http://127.0.0.1:${PORT}`;
const B = `http://localhost:${PORT}`;

// ── The app ──
let app; let page; let exited = null;
const errors = [];
const alive = () => !!app && exited === null;
async function launch() {
  exited = null;
  app = await electron.launch({ args: ['.', '--no-sandbox'], cwd: repo, env, timeout: 90000 });
  for (const s of [app.process().stdout, app.process().stderr]) s?.on('data', (c) => appendFileSync(path.join(root, 'electron.log'), c));
  app.process().on('exit', (code, signal) => { exited = { code, signal, atS: Math.round((Date.now() - t0) / 1000) }; note(`Electron exited ${short(exited)}`); });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (r) => r.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  // Playwright dismisses page dialogs nobody listens for; the probe leaves them to the app.
  app.context().on('dialog', () => {});
  await installMain();
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await app.evaluate(({ BrowserWindow }, s) => { const w = BrowserWindow.getAllWindows()[0]; w.setBounds({ x: 0, y: 0, width: s.w, height: s.h }); w.show(); w.focus(); }, SCREEN);
  await sleep(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  for (let i = 0; i < 100; i++) { if (await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand?.('browser.openUrl') ?? true)) break; await sleep(100); }
  await sleep(1500);
  // Only browser tabs in the editor group: Ctrl+1..9 and Ctrl+Tab then mean browser tabs.
  await closeEditors(() => true);
}

/** The main-process instruments: what the app asks for, recorded; dialogs answered with a path. */
async function installMain() {
  await app.evaluate(({ app: a, dialog, shell, Menu, webContents, BrowserWindow }, cfg) => {
    const P = globalThis.__probe = { dialogs: [], saves: 0, prints: [], pdfs: [], menus: [], ctx: [], zoomReq: [], items: [], shell: [], spell: [], sessions: new Set(), wheels: 0 };
    const base = (p) => String(p || '').split(/[\\/]/).pop() || 'file';
    const answer = (kind, opts) => { const p = `${cfg.saveDir}/${++P.saves}-${base(opts && opts.defaultPath)}`; P.dialogs.push({ kind, defaultPath: (opts && opts.defaultPath) || null, title: (opts && opts.title) || null, path: p, at: Date.now() }); return p; };
    const optsOf = (args) => args.find((x) => x && typeof x === 'object' && !(x.constructor && /Window|WebContents/.test(x.constructor.name)) && !x.webContents) || {};
    dialog.showSaveDialog = async (...args) => ({ canceled: false, filePath: answer('showSaveDialog', optsOf(args)) });
    dialog.showSaveDialogSync = (...args) => answer('showSaveDialogSync', optsOf(args));
    shell.showItemInFolder = (p) => { P.shell.push({ fn: 'showItemInFolder', p, at: Date.now() }); };
    shell.openPath = async (p) => { P.shell.push({ fn: 'openPath', p, at: Date.now() }); return ''; };
    shell.openExternal = async (u) => { P.shell.push({ fn: 'openExternal', p: u, at: Date.now() }); };
    const proto = Object.getPrototypeOf(webContents.getAllWebContents()[0]);
    proto.print = function (opts, cb) { P.prints.push({ id: this.id, at: Date.now() }); const f = typeof opts === 'function' ? opts : cb; if (typeof f === 'function') f(false, 'probe stub'); };
    const realPdf = proto.printToPDF;
    proto.printToPDF = function (...args) { P.pdfs.push({ id: this.id, at: Date.now() }); return realPdf.apply(this, args); };
    const items = (m) => (m && m.items ? m.items.map((i) => ({ label: i.label || '', type: i.type, enabled: i.enabled, sub: i.submenu ? items(i.submenu) : null })) : []);
    Menu.prototype.popup = function () { P.menus.push({ menu: this, at: Date.now(), open: true, items: items(this) }); };
    Menu.prototype.closePopup = function () { for (const m of P.menus) if (m.menu === this) m.open = false; };
    const watch = (wc) => {
      wc.on('context-menu', (_e, p) => P.ctx.push({ id: wc.id, at: Date.now(), x: p.x, y: p.y, mediaType: p.mediaType, linkURL: p.linkURL, srcURL: p.srcURL, misspelledWord: p.misspelledWord, suggestions: p.dictionarySuggestions, spellcheckEnabled: p.spellcheckEnabled, isEditable: p.isEditable, selectionText: p.selectionText, source: p.menuSourceType }));
      wc.on('zoom-changed', (_e, dir) => P.zoomReq.push({ id: wc.id, dir, at: Date.now() }));
      const s = wc.session;
      if (s && !P.sessions.has(s)) {
        P.sessions.add(s);
        s.on('will-download', P.onDownload);
        s.on('spellcheck-dictionary-download-failure', (_e, lang) => P.spell.push({ ev: 'failure', lang }));
        s.on('spellcheck-dictionary-initialized', (_e, lang) => P.spell.push({ ev: 'initialized', lang }));
        s.on('spellcheck-dictionary-download-begin', (_e, lang) => P.spell.push({ ev: 'begin', lang }));
      }
    };
    // The probe's download listener must run after the app's, so a path the app sets is seen: re-added last before each step.
    P.onDownload = (_e, item) => {
      const rec = { url: item.getURL(), filename: item.getFilename(), at: Date.now(), item, pathBefore: item.getSavePath() };
      // The app left the path empty: Electron would ask with its own dialog. Count that as the dialog and answer it.
      if (!item.getSavePath()) { rec.electronDialog = true; item.setSavePath(answer('electron-download-dialog', { defaultPath: item.getFilename() })); }
      rec.path = item.getSavePath();
      P.items.push(rec);
    };
    P.lastListener = () => { for (const s of P.sessions) { s.removeListener('will-download', P.onDownload); s.on('will-download', P.onDownload); } };
    webContents.getAllWebContents().forEach(watch);
    a.on('web-contents-created', (_e, wc) => watch(wc));
    // A menu drawn outside the main window's document (a view stacked above the page): found by what it is to a
    // person and a screen reader, a visible role=menu with role=menuitem rows, in any webContents that has a place
    // in the main window. Nothing here names the app's own classes or files.
    const MENU_SRC = `(() => {
      const deep = (rootNode, sel, out) => { for (const el of rootNode.querySelectorAll(sel)) out.push(el); for (const el of rootNode.querySelectorAll('*')) if (el.shadowRoot) deep(el.shadowRoot, sel, out); return out; };
      const seen = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return null; if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return null; return { x: r.left, y: r.top, width: r.width, height: r.height }; };
      const out = [];
      for (const m of deep(document, '[role="menu"]', [])) {
        const rect = seen(m); if (!rect) continue;
        const rows = [];
        for (const row of deep(m, '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="separator"]', [])) {
          if (row.closest('[role="menu"]') !== m && row.getRootNode() === m.getRootNode()) continue;
          if (row.getAttribute('role') === 'separator') { rows.push({ separator: true }); continue; }
          const rr = seen(row); if (!rr) continue;
          const lab = row.querySelector('[class*="label"]');
          const cls = String(row.className || '');
          rows.push({ label: (row.getAttribute('aria-label') || (lab ? lab.textContent : row.textContent) || '').replace(/\\s+/g, ' ').trim(), disabled: row.getAttribute('aria-disabled') === 'true' || /disabled/.test(cls), opensSubmenu: row.hasAttribute('aria-haspopup') || /submenu/.test(cls), rect: rr });
        }
        out.push({ rect, submenu: /submenu/.test(String(m.className || '')), rows });
      }
      return out;
    })()`;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    /** Every visible role=menu in a visible view of the main window (not the window's own document: the probe reads that itself). Rectangles in screen coordinates; each row keeps its centre in its own view. */
    P.layerMenus = async () => {
      const w = BrowserWindow.getAllWindows().filter((x) => !x.isDestroyed()).sort((x, y) => x.id - y.id)[0];
      if (!w) return [];
      const c = w.getContentBounds(); const hosts = [];
      const walk = (view, ox, oy, vis) => { for (const k of view.children || []) { const b = k.getBounds(); const v = vis && (typeof k.getVisible !== 'function' || k.getVisible()); if (k.webContents && !k.webContents.isDestroyed()) hosts.push({ wc: k.webContents, x: ox + b.x, y: oy + b.y, width: b.width, height: b.height, visible: v }); walk(k, ox + b.x, oy + b.y, v); } };
      walk(w.contentView, c.x, c.y, w.isVisible() && !w.isMinimized());
      const found = [];
      for (const h of hosts) {
        if (!h.visible || h.width < 2 || h.height < 2 || h.wc.isDestroyed() || /^devtools:/.test(h.wc.getURL())) continue;
        let r = null;
        try { r = await Promise.race([h.wc.executeJavaScript(MENU_SRC, true), wait(1500).then(() => null)]); } catch { r = null; }
        if (!r || !r.length) continue;
        const z = h.wc.getZoomFactor() || 1;
        for (const m of r) {
          if (!m.rows.some((q) => !q.separator)) continue;
          found.push({ wcId: h.wc.id, submenu: m.submenu, rect: { x: h.x + m.rect.x * z, y: h.y + m.rect.y * z, width: m.rect.width * z, height: m.rect.height * z }, rows: m.rows.map((q) => (q.separator ? { separator: true } : { label: q.label, disabled: q.disabled, opensSubmenu: q.opensSubmenu, at: { x: Math.round((q.rect.x + q.rect.width / 2) * z), y: Math.round((q.rect.y + q.rect.height / 2) * z) } })) });
        }
      }
      return found;
    };
    /** A mouse press on a point of one view, as a person presses a row. */
    P.pressIn = async (wcId, x, y, moveOnly) => {
      const wc = webContents.fromId(wcId);
      if (!wc || wc.isDestroyed()) return false;
      wc.sendInputEvent({ type: 'mouseMove', x, y });
      if (moveOnly) return true;
      await wait(30);
      if (wc.isDestroyed()) return false;
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await wait(40);
      if (!wc.isDestroyed()) wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
      return true;
    };
    /** A key to whichever webContents holds the keyboard, as a real key press goes. */
    P.keyToFocused = async (keyCode) => {
      const wc = webContents.getFocusedWebContents();
      if (!wc || wc.isDestroyed()) return { noFocus: true };
      wc.sendInputEvent({ type: 'keyDown', keyCode });
      await wait(20);
      if (!wc.isDestroyed()) wc.sendInputEvent({ type: 'keyUp', keyCode });
      return { wcId: wc.id };
    };
  }, { saveDir });
}
const P = (expr) => app.evaluate((_e, src) => { const P = globalThis.__probe; return new Function('P', `return (${src})`)(P); }, expr);

// ── Helpers ──
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const views = () => within(8000, 'view list', page.evaluate(() => window.parallxElectron.browser.view('list', null)));
const wcCall = (wcId, fn, arg) => within(10000, `wc ${fn}`, app.evaluate(({ webContents }, a) => { const wc = webContents.fromId(a.id); if (!wc || wc.isDestroyed()) return { gone: true }; return new Function('wc', 'arg', `return (${a.fn})(wc, arg)`)(wc, a.arg); }, { id: wcId, fn, arg }));
const zoomOf = async (wcId) => Math.round((await wcCall(wcId, '(wc) => wc.getZoomFactor()')) * 1000) / 1000;
const urlOf = (wcId) => wcCall(wcId, '(wc) => wc.getURL()');
const js = (wcId, code) => within(10000, 'page script', app.evaluate(({ webContents }, a) => { const wc = webContents.fromId(a.id); return wc && !wc.isDestroyed() ? wc.mainFrame.executeJavaScript(a.code, true) : 'no webContents'; }, { id: wcId, code }));
const input = (wcId, events) => within(15000, 'input', app.evaluate(async ({ webContents }, a) => {
  const wc = webContents.fromId(a.id);
  if (!wc || wc.isDestroyed()) return false;
  for (const e of a.events) { if (e.wait) { await new Promise((r) => setTimeout(r, e.wait)); continue; } if (wc.isDestroyed()) break; /* the key just closed this view: a real keyboard's later events go nowhere */ wc.sendInputEvent(e); }
  return true;
}, { id: wcId, events }));
const PRINTABLE = (k) => k.length === 1;
const key = (wcId, keyCode, modifiers = []) => input(wcId, [{ type: 'keyDown', keyCode, modifiers }, ...(PRINTABLE(keyCode) && !modifiers.some((m) => m === 'control' || m === 'alt') ? [{ type: 'char', keyCode, modifiers }] : []), { wait: 20 }, { type: 'keyUp', keyCode, modifiers }]);
const typeText = (wcId, text) => input(wcId, [...text].flatMap((ch) => [{ type: 'keyDown', keyCode: ch }, { type: 'char', keyCode: ch }, { type: 'keyUp', keyCode: ch }, { wait: 10 }]));
const mouse = (wcId, x, y, button = 'left', modifiers = [], clickCount = 1) => input(wcId, [{ type: 'mouseMove', x, y, modifiers }, { wait: 30 }, { type: 'mouseDown', x, y, button, clickCount, modifiers }, { wait: 40 }, { type: 'mouseUp', x, y, button, clickCount, modifiers }]);
const wheel = (wcId, x, y, deltaY, modifiers = []) => input(wcId, [{ type: 'mouseMove', x, y, modifiers }, { type: 'mouseWheel', x, y, deltaX: 0, deltaY, wheelTicksX: 0, wheelTicksY: deltaY / 120, accelerationRatioX: 1, accelerationRatioY: 1, hasPreciseScrollingDeltas: false, canScroll: true, modifiers }]);
/** Centre of an element in the view's own coordinates (CSS px times the page zoom). */
async function centre(wcId, sel) {
  const r = await js(wcId, `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!r) throw new Error(`no ${sel} on the page`);
  const z = await zoomOf(wcId);
  return { x: Math.round(r.x * z), y: Math.round(r.y * z) };
}
const clickEl = async (wcId, sel, button = 'left', modifiers = []) => { const c = await centre(wcId, sel); await mouse(wcId, c.x, c.y, button, modifiers); return c; };
const focusPage = (wcId) => wcCall(wcId, '(wc) => { wc.focus(); return true; }');
const scrollY = async (wcId) => Math.round(Number(await js(wcId, 'scrollY')));
async function waitFor(fn, ms = 8000, every = 150) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => undefined); if (v) return v; await sleep(every); } return v; }
const waitLoaded = (wcId, part, ms = 10000) => waitFor(async () => { const r = await wcCall(wcId, '(wc) => ({ url: wc.getURL(), loading: wc.isLoading() })'); return r && !r.gone && r.url.includes(part) && !r.loading ? r : null; }, ms);
// The Browser is one editor tab; its pages are the tabs of its own row (page-tabs.js), each with its page's id.
const browserEditors = () => page.evaluate(() => [...document.querySelectorAll('.br-ptab')].map((r) => ({ id: r.dataset.id, tabId: r.dataset.id })));
const activeEditorId = () => page.evaluate(() => { const t = [...document.querySelectorAll('.br-ptab.is-active')].find((x) => x.offsetParent !== null); return t ? t.dataset.id : null; });
async function closeEditors(pred, arg) {
  await page.evaluate(async ([src, arg]) => {
    const keep = new Function('e', 'arg', `return !(${src})(e, arg)`);
    const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
    for (const g of es._editorPart.groups) for (const e of [...g.model.editors]) if (!keep({ id: e.id, typeId: e.typeId }, arg)) await es.closeEditor(e, g.model.id, true).catch(() => {});
  }, [pred.toString(), arg ?? null]);
  await sleep(300);
}
/** Open a page in a new tab as browser.openUrl does, and wait until its view has loaded it and is on screen. */
async function openPage(url) {
  const before = new Set((await views()).map((v) => v.tabId));
  await within(15000, 'browser.openUrl', run('browser.openUrl', url));
  const v = await waitFor(async () => (await views()).find((x) => !before.has(x.tabId) && x.kind === 'user') || null, 10000);
  if (!v) throw new Error(`no tab opened for ${url}`);
  await waitLoaded(v.webContentsId, url.replace(/^https?:\/\/[^/]+/, ''));
  await waitFor(() => onScreen(v.webContentsId), 4000);
  await sleep(300);
  return { tabId: v.tabId, wcId: v.webContentsId, url };
}
/** The view's rectangle on screen (window content origin plus the view's bounds), or null when it is not attached. */
const viewRect = (wcId) => app.evaluate(({ BrowserWindow }, id) => {
  const w = BrowserWindow.getAllWindows()[0];
  const c = w.getContentBounds();
  const v = w.contentView.children.find((x) => x.webContents && x.webContents.id === id);
  if (!v) return null;
  const b = v.getBounds();
  return { x: c.x + b.x, y: c.y + b.y, width: b.width, height: b.height };
}, wcId);
const onScreen = async (wcId) => { const r = await viewRect(wcId); return r && r.width > 0 ? r : null; };
const paneSel = '.br-pane';
/** Visible pane (the active browser tab's). */
const visiblePane = `[...document.querySelectorAll('${paneSel}')].find((p) => p.offsetParent !== null)`;
/** Percent values shown as text in the visible pane's own chrome (not the page area, not the status bar). */
const shownZoom = () => page.evaluate((vp) => {
  const pane = eval(vp);
  if (!pane) return null;
  const content = pane.querySelector('.br-content');
  const out = [];
  for (const el of pane.querySelectorAll('*')) {
    if (content && (content === el || content.contains(el))) continue;
    if (el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    const texts = [[...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ')];
    if ((el.tagName === 'INPUT' && !el.classList.contains('br-address')) || el.tagName === 'SELECT') texts.push(el.value);
    for (const t of texts) for (const m of String(t).matchAll(/(\d{2,3})\s?%/g)) out.push(Number(m[1]));
  }
  return out;
}, visiblePane);
/** Visible controls whose accessible name matches, anywhere in the app window except inside an open menu. */
const controls = (reSrc, scope = 'document') => page.evaluate(({ reSrc, scope, vp }) => {
  const re = new RegExp(reSrc, 'i');
  const rootEl = scope === 'pane' ? eval(vp) : document;
  if (!rootEl) return [];
  const out = [];
  for (const el of rootEl.querySelectorAll('button, [role=button], a[href], input, select, [role=spinbutton], [role=combobox], [role=slider], [tabindex]')) {
    if (el.closest('.context-menu') || el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ');
    if (re.test(name)) out.push({ name, tag: el.tagName, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), value: 'value' in el ? el.value : undefined });
  }
  return out;
}, { reSrc, scope, vp: visiblePane });
const paneButtons = () => page.evaluate((vp) => { const p = eval(vp); return p ? [...p.querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.closest('.br-content')).map((b) => b.getAttribute('aria-label') || b.textContent.trim()) : []; }, visiblePane);
/** Text visible somewhere in the app window. */
const visibleText = (needle) => page.evaluate((n) => {
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length && ![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.includes(n))) continue;
    if (!(el.textContent || '').includes(n)) continue;
    if (el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    return `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${(el.textContent || '').trim().slice(0, 60)}"`;
  }
  return false;
}, needle);
let _spellControl;
// A zoom button's accessible name: "Zoom In", "Zoom in (Ctrl+=)", "+", "Increase zoom"...
const ZOOM_IN_NAME = '^(zoom in|increase zoom|make (the )?(page|text) larger|enlarge|\\+)(\\b|\\s|$)';
const ZOOM_OUT_NAME = '^(zoom out|decrease zoom|make (the )?(page|text) smaller|reduce|-|−)(\\b|\\s|$)';
const norm = (s) => String(s || '').replace(/…|\.\.\./g, '').replace(/\s+/g, ' ').trim().toLowerCase();

// ── Menus: the DOM context menu, a menu drawn in a view above the page, or a native one the stub recorded ──
const domMenu = () => page.evaluate(() => {
  const menus = [...document.querySelectorAll('.context-menu')].filter((m) => m.isConnected && m.getBoundingClientRect().width > 0);
  if (!menus.length) return null;
  const top = menus.filter((m) => !m.classList.contains('context-menu--submenu')).pop() || menus[menus.length - 1];
  const r = top.getBoundingClientRect();
  return { kind: 'dom', rows: [...top.children].map((c) => c.classList.contains('context-menu-separator') ? { separator: true } : { label: (c.querySelector('.context-menu-item-label') || c).textContent.trim(), disabled: c.classList.contains('context-menu-item--disabled') }).filter((x) => x.separator || x.label), rect: { x: r.left, y: r.top, width: r.width, height: r.height } };
});
/** A menu drawn in a view above the page: the last visible role=menu that is not a submenu (see P.layerMenus). */
const layerMenus = () => P('P.layerMenus()').catch(() => []);
const layerMenu = async () => { const all = await layerMenus(); if (!all.length) return null; const top = all.filter((m) => !m.submenu).pop() || all[all.length - 1]; return { kind: 'layer', wcId: top.wcId, rows: top.rows, rect: top.rect }; };
/** The menu on screen that Parallx drew, wherever it drew it: in the main window's document, or in a view above the page. */
const shownMenu = async () => (await domMenu()) || (await layerMenu());
/** Escape as a person presses it: to the main window when its document holds the menu (as before), else to whichever webContents has the keyboard (the view a menu is drawn in). */
const pressEscape = async () => { if (await domMenu()) { await page.keyboard.press('Escape'); return; } const r = await P(`P.keyToFocused('Escape')`).catch(() => null); if (!r || r.noFocus) await page.keyboard.press('Escape').catch(() => {}); };
let menuMark = 0;
const markMenus = async () => { menuMark = Date.now(); await page.evaluate(() => document.querySelectorAll('.context-menu').length).catch(() => 0); };
async function openMenu(ms = 2500) {
  return waitFor(async () => {
    const d = await shownMenu();
    if (d) return d;
    const n = await P(`P.menus.filter((m) => m.open && m.at >= ${menuMark}).map((m) => m.items).pop() || null`);
    return n ? { kind: 'native', rows: n.map((i) => (i.type === 'separator' ? { separator: true } : { label: i.label, disabled: i.enabled === false, sub: i.sub })) } : null;
  }, ms, 100);
}
const labels = (m) => (m ? m.rows.filter((r) => !r.separator).map((r) => r.label) : null);
const hasRow = (m, re) => !!m && m.rows.some((r) => !r.separator && re.test(norm(r.label)));
async function pick(re) {
  const d = await domMenu();
  if (d) {
    return page.evaluate((src) => {
      const re = new RegExp(src);
      const n = (s) => String(s || '').replace(/…|\.\.\./g, '').replace(/\s+/g, ' ').trim().toLowerCase();
      const menus = [...document.querySelectorAll('.context-menu')].filter((m) => m.isConnected);
      for (const m of menus.reverse()) for (const row of m.querySelectorAll('.context-menu-item')) {
        const l = (row.querySelector('.context-menu-item-label') || row).textContent;
        if (re.test(n(l))) { row.click(); return true; }
      }
      return false;
    }, re.source);
  }
  // A menu in a view above the page: a real press on the row, in the view that draws it (submenus first, as above).
  const layers = await layerMenus();
  if (layers.length) {
    for (const m of [...layers].reverse()) for (const row of m.rows) {
      if (!row.separator && re.test(norm(row.label))) return P(`P.pressIn(${m.wcId}, ${row.at.x}, ${row.at.y}, false)`);
    }
    return false;
  }
  return app.evaluate((_e, src) => {
    const re = new RegExp(src);
    const n = (s) => String(s || '').replace(/…|\.\.\./g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    const m = globalThis.__probe.menus.filter((x) => x.open).pop();
    if (!m) return false;
    const find = (menu) => { for (const it of menu.items) { if (it.submenu) { const f = find(it.submenu); if (f) return f; } if (re.test(n(it.label))) return it; } return null; };
    const it = find(m.menu);
    if (!it) return false;
    m.open = false;
    it.click();
    return true;
  }, re.source);
}
async function closeMenu() {
  if (await domMenu()) { await page.keyboard.press('Escape').catch(() => {}); await sleep(250); }
  // A menu in a view above the page has the keyboard: Escape goes there, once per open level (a submenu, then the menu).
  for (let i = 0; i < 3 && await layerMenu(); i++) { await pressEscape(); await sleep(250); }
  await app.evaluate(() => { for (const m of globalThis.__probe.menus) m.open = false; }).catch(() => {});
}
async function rightClick(wcId, x, y) { await markMenus(); const before = await P('P.ctx.length'); await mouse(wcId, x, y, 'right'); const m = await openMenu(); const reached = (await P('P.ctx.length')) > before; return { menu: m, reached }; }

/** A full-screen picture under the virtual display (the native page view included). */
async function shot(name) {
  if (!HAS_FFMPEG || !DISPLAY) return null;
  const f = path.join(shots, `${name}.png`);
  try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', `${SCREEN.w}x${SCREEN.h}`, '-i', `${DISPLAY}+0,0`, '-frames:v', '1', f], { timeout: 15000 }); return f; } catch (e) { note(`shot ${name}: ${e.message}`); return null; }
}
/** Between steps: no menu open, the app window's own focus cleared, devtools closed, zoom back to 100% on every view. */
async function cleanupBetween() {
  await closeMenu();
  await app.evaluate(({ webContents }) => { for (const wc of webContents.getAllWebContents()) { try { if (wc.isDevToolsOpened()) wc.closeDevTools(); } catch { /* gone */ } } });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; if (w.isFullScreen()) w.setFullScreen(false); });
}
const fileInfo = async (p) => { try { const b = await fs.readFile(p); return { size: b.length, bytes: b }; } catch { return null; } };
async function waitFile(p, ms = 8000) { return waitFor(async () => { const f = await fileInfo(p); return f && f.size > 0 ? f : null; }, ms, 200); }
const dialogsSince = (t) => P(`P.dialogs.filter((d) => d.at >= ${t}).map((d) => ({ kind: d.kind, defaultPath: d.defaultPath, path: d.path }))`);
const itemsSince = (t) => P(`P.items.filter((d) => d.at >= ${t}).map((d) => ({ url: d.url, filename: d.filename, path: d.path, electronDialog: !!d.electronDialog, state: d.item.getState(), received: d.item.getReceivedBytes(), paused: d.item.isPaused() }))`);
/** A save: the dialog asked for, then a file at the answered path (or a download it started) with bytes that pass `test`. */
async function savedFile(t, test, ms = 8000) {
  const end = Date.now() + ms;
  let dialogs = []; let its = []; let file = null;
  while (Date.now() < end) {
    dialogs = await dialogsSince(t);
    its = await itemsSince(t);
    for (const d of [...dialogs.map((x) => x.path), ...its.map((x) => x.path)]) { const f = await fileInfo(d); if (f && f.size > 0 && test(f.bytes)) { file = { path: d, size: f.size }; break; } }
    if (file) break;
    await sleep(250);
  }
  return { dialogAsked: dialogs.length > 0, dialogs, downloads: its.map((x) => ({ filename: x.filename, path: x.path, state: x.state, electronDialog: x.electronDialog })), file };
}

// ── Screen recording for the flash check ──
function startRecording(file, r, fps = 60) {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', String(fps), '-video_size', `${r.width}x${r.height}`, '-i', `${DISPLAY}+${r.x},${r.y}`, '-c:v', 'ffv1', '-threads', '4', file], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  ff.stderr.on('data', (c) => { err += c; });
  const done = new Promise((res) => ff.on('exit', (code) => res({ code, err: err.slice(-400) })));
  return { stop: async () => { try { ff.stdin.write('q'); } catch { /* gone */ } const t = setTimeout(() => ff.kill('SIGINT'), 4000); const r2 = await done; clearTimeout(t); return r2; } };
}
/** Decode a recording to rgb24 frames sampled every `s` pixels; returns { frames, w, h, count }. */
async function decodeSampled(file, W, H, s = 3) {
  // passthrough: one output frame per captured frame (no duplicates to fill a constant rate).
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-i', file, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const fb = W * H * 3; const cur = Buffer.alloc(fb); let off = 0; const frames = [];
  const sw = Math.ceil(W / s); const sh = Math.ceil(H / s);
  const take = () => { const o = new Uint8Array(sw * sh * 3); let k = 0; for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) { const i = (y * W + x) * 3; o[k++] = cur[i]; o[k++] = cur[i + 1]; o[k++] = cur[i + 2]; } frames.push(o); };
  ff.stdout.on('data', (chunk) => { let p = 0; while (p < chunk.length) { const n = Math.min(fb - off, chunk.length - p); chunk.copy(cur, off, p, p + n); off += n; p += n; if (off === fb) { take(); off = 0; } } });
  await new Promise((res) => ff.on('exit', res));
  return { frames, sw, sh, s };
}
function frameDiff(a, b, d, maskFn, thr = 60) {
  let n = 0; let diff = 0;
  for (let y = 0; y < d.sh; y++) for (let x = 0; x < d.sw; x++) {
    if (maskFn(x * d.s, y * d.s)) continue;
    const i = (y * d.sw + x) * 3; n++;
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > thr) diff++;
  }
  return n ? diff / n : 0;
}
const extractFrame = (file, idx, out) => { try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vf', `select=eq(n\\,${idx})`, '-fps_mode', 'passthrough', '-frames:v', '1', out], { timeout: 30000 }); return out; } catch { return null; } };
/** Frame times from the container: the real capture rate. */
const frameTimes = (file) => { try { return execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', file], { timeout: 30000 }).toString().trim().split(/\s+/).map(Number).filter((x) => Number.isFinite(x)); } catch { return []; } };
/** Mean colour and spread of the page area outside the mask, to say what a flagged frame shows. */
function describeFrame(f, d, maskFn) {
  let n = 0; const sum = [0, 0, 0]; const sq = [0, 0, 0];
  for (let y = 0; y < d.sh; y++) for (let x = 0; x < d.sw; x++) { if (maskFn(x * d.s, y * d.s)) continue; const i = (y * d.sw + x) * 3; n++; for (let c = 0; c < 3; c++) { sum[c] += f[i + c]; sq[c] += f[i + c] * f[i + c]; } }
  const mean = sum.map((v) => Math.round(v / n));
  const spread = Math.round(Math.sqrt(sq.reduce((a, v, c) => a + v / n - (sum[c] / n) ** 2, 0) / 3));
  return { mean, spread };
}

// ═════════════════════════════════════════════════════════════════════════════
try {
  note(`fixtures at ${A} and ${B}`);
  await launch();
  note('app up');
  const win = await app.evaluate(({ BrowserWindow, screen }) => ({ bounds: BrowserWindow.getAllWindows()[0].getContentBounds(), scale: screen.getPrimaryDisplay().scaleFactor }));
  note(`window ${short(win)}`);

  // ═══ Zoom ═══
  await step('Zoom', ['Ctrl+= in the page zooms in', 'Ctrl+- in the page zooms out', 'Ctrl+0 in the page resets to 100%'], 40000, async (put) => {
    const t = await openPage(`${A}/zoom-a`);
    await focusPage(t.wcId);
    const z0 = await zoomOf(t.wcId);
    await key(t.wcId, '=', ['control']); await sleep(500);
    const z1 = await zoomOf(t.wcId);
    put('Ctrl+= in the page zooms in', z1 > z0, { before: z0, after: z1 });
    await key(t.wcId, '-', ['control']); await sleep(300); await key(t.wcId, '-', ['control']); await sleep(500);
    const z2 = await zoomOf(t.wcId);
    put('Ctrl+- in the page zooms out', z2 < z1 && z2 < 1, { before: z1, after: z2 });
    await key(t.wcId, '0', ['control']); await sleep(500);
    const z3 = await zoomOf(t.wcId);
    put('Ctrl+0 in the page resets to 100%', z3 === 1, { after: z3 });
  });

  await step('Zoom', ['Ctrl+wheel up in the page zooms in', 'Ctrl+wheel down in the page zooms out'], 40000, async (put) => {
    const t = await openPage(`${A}/zoom-a?wheel`);
    await focusPage(t.wcId);
    const z0 = await zoomOf(t.wcId);
    const zr0 = await P('P.zoomReq.length');
    await wheel(t.wcId, 500, 300, 120, ['control']); await sleep(800);
    const z1 = await zoomOf(t.wcId);
    const reached = { pageSawCtrlWheel: await js(t.wcId, 'window.__ctrlWheels'), electronZoomRequests: await P(`P.zoomReq.slice(${zr0}).map((z) => z.dir)`) };
    put('Ctrl+wheel up in the page zooms in', z1 > z0 + 0.01, { before: z0, after: z1, ...reached });
    await wheel(t.wcId, 500, 300, -120, ['control']); await sleep(300);
    await wheel(t.wcId, 500, 300, -120, ['control']); await sleep(800);
    const z2 = await zoomOf(t.wcId);
    put('Ctrl+wheel down in the page zooms out', z2 < z1 - 0.01, { before: z1, after: z2, electronZoomRequests: await P(`P.zoomReq.slice(${zr0}).map((z) => z.dir)`) });
    await key(t.wcId, '0', ['control']); await sleep(300);
  });

  await step('Zoom', ['the current percent shows in the pane while not 100%', 'the percent stays on show (not a passing status message)'], 40000, async (put) => {
    const t = await openPage(`${A}/zoom-a?shown`);
    await focusPage(t.wcId);
    await key(t.wcId, '=', ['control']); await sleep(500);
    const z = await zoomOf(t.wcId);
    const s1 = await shownZoom();
    await shot('zoom-110-pane');
    put('the current percent shows in the pane while not 100%', z !== 1 && (s1 || []).includes(Math.round(z * 100)), { zoom: z, percentsShownInPane: s1, paneButtons: await paneButtons() });
    await sleep(3000);
    const s2 = await shownZoom();
    put('the percent stays on show (not a passing status message)', z !== 1 && (s2 || []).includes(Math.round(z * 100)), { zoom: z, after3s: s2 });
    await key(t.wcId, '0', ['control']); await sleep(300);
  });

  await step('Zoom', ['zoom in twice from one on-screen control, no menu reopened', 'zoom out from an on-screen control'], 40000, async (put) => {
    const t = await openPage(`${A}/zoom-a?control`);
    await focusPage(t.wcId);
    await key(t.wcId, '=', ['control']); await sleep(600);
    const zStart = await zoomOf(t.wcId);
    await closeMenu();
    const ins = await controls(ZOOM_IN_NAME);
    if (!ins.length) put('zoom in twice from one on-screen control, no menu reopened', false, { zoom: zStart, noVisibleZoomInControl: true, paneButtons: await paneButtons() });
    else {
      const c = ins[0];
      await page.mouse.click(c.x, c.y); await sleep(500);
      const z1 = await zoomOf(t.wcId);
      const again = (await controls(ZOOM_IN_NAME)).find((x) => x.name === c.name);
      if (again) { await page.mouse.click(again.x, again.y); await sleep(500); }
      const z2 = await zoomOf(t.wcId);
      put('zoom in twice from one on-screen control, no menu reopened', z1 > zStart && !!again && z2 > z1, { control: c.name, start: zStart, afterFirst: z1, stillOnScreen: !!again, afterSecond: z2 });
    }
    const outs = await controls(ZOOM_OUT_NAME);
    if (!outs.length) put('zoom out from an on-screen control', false, { noVisibleZoomOutControl: true });
    else { const zb = await zoomOf(t.wcId); await page.mouse.click(outs[0].x, outs[0].y); await sleep(500); const za = await zoomOf(t.wcId); put('zoom out from an on-screen control', za < zb, { control: outs[0].name, before: zb, after: za }); }
    await key(t.wcId, '0', ['control']); await sleep(300);
  });

  await step('Zoom', ['set a chosen percent (150%)'], 40000, async (put) => {
    const t = await openPage(`${A}/zoom-a?percent`);
    await focusPage(t.wcId);
    await key(t.wcId, '=', ['control']); await sleep(600);
    const tried = [];
    // 1. A zoom field (input, select, spin button or combo box) on screen.
    const fields = (await controls('zoom|^\\d{2,3}\\s?%$')).filter((c) => ['INPUT', 'SELECT'].includes(c.tag) || /spin|combo/i.test(c.tag));
    if (fields.length) {
      const f = fields[0]; tried.push(`field ${f.name}`);
      if (f.tag === 'SELECT') await page.locator('select').filter({ hasText: '150' }).first().selectOption({ label: '150%' }).catch(() => {});
      else { await page.mouse.click(f.x, f.y); await page.keyboard.press('Control+A'); await page.keyboard.type('150'); await page.keyboard.press('Enter'); }
      await sleep(600);
    }
    // 2. The shown percent opens a list with 150%.
    if ((await zoomOf(t.wcId)) !== 1.5) {
      const pct = await controls('^\\d{2,3}\\s?%$', 'pane');
      if (pct.length) { tried.push(`percent ${pct[0].name}`); await page.mouse.click(pct[0].x, pct[0].y); await sleep(500); const opt = (await controls('^150\\s?%$')); if (opt.length) { await page.mouse.click(opt[0].x, opt[0].y); await sleep(600); } else if (await pick(/^150 ?%$/)) await sleep(600); }
    }
    // 3. The page menu lists 150% (directly or in a Zoom submenu).
    if ((await zoomOf(t.wcId)) !== 1.5) {
      await closeMenu();
      const mb = await controls('^page menu$', 'pane');
      if (mb.length) {
        tried.push('page menu');
        await markMenus(); await page.mouse.click(mb[0].x, mb[0].y);
        const m = await openMenu();
        if (m && m.kind === 'dom') {
          const sub = await page.evaluate(() => { const r = [...document.querySelectorAll('.context-menu .context-menu-item--has-submenu')].find((x) => /zoom/i.test(x.textContent)); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
          if (sub) { await page.mouse.move(sub.x, sub.y); await sleep(600); }
        }
        if (m && m.kind === 'layer') {
          const sub = m.rows.find((r) => !r.separator && r.opensSubmenu && /zoom/i.test(r.label));
          if (sub) { await P(`P.pressIn(${m.wcId}, ${sub.at.x}, ${sub.at.y}, true)`); await sleep(600); }
        }
        if (await pick(/^150 ?%$/)) await sleep(600); else tried.push(`page menu rows: ${short(labels(await openMenu(500)))}`);
        await closeMenu();
      }
    }
    const z = await zoomOf(t.wcId);
    const s = await shownZoom();
    put('set a chosen percent (150%)', Math.abs(z - 1.5) < 0.01, { zoom: z, tried, percentsShown: s });
    await key(t.wcId, '0', ['control']); await sleep(300);
  });

  await step('Zoom', ['zoom is per site: another site in the same tab opens at 100%', 'on the other site, Ctrl+= steps up from its own 100% (to 110%)', 'back on the zoomed site, its zoom returns', 'a new tab on the zoomed site opens at its zoom', 'the shown percent matches the page zoom at every step'], 60000, async (put) => {
    const t = await openPage(`${A}/zoom-a?site`);
    await focusPage(t.wcId);
    await key(t.wcId, '=', ['control']); await sleep(300); await key(t.wcId, '=', ['control']); await sleep(600);
    const steps = [];
    const at = async (label) => { const z = await zoomOf(t.wcId); const s = await shownZoom(); steps.push({ label, url: (await urlOf(t.wcId)).replace(/:\d+/, ''), zoom: z, shown: s }); return z; };
    const zA = await at('A zoomed');
    // To B (localhost, another origin) in the same tab, through the address bar.
    await page.locator('.br-pane:visible .br-address').click();
    await page.keyboard.press('Control+A'); await page.keyboard.type(`${B}/zoom-b`); await page.keyboard.press('Enter');
    await waitLoaded(t.wcId, '/zoom-b'); await sleep(800);
    const zB = await at('B in the same tab');
    put('zoom is per site: another site in the same tab opens at 100%', zA > 1 && zB === 1, { zA, zB });
    await focusPage(t.wcId); await key(t.wcId, '=', ['control']); await sleep(600);
    const zB2 = await at('B after Ctrl+=');
    put('on the other site, Ctrl+= steps up from its own 100% (to 110%)', zB2 === 1.1, { before: zB, after: zB2 });
    await key(t.wcId, '0', ['control']); await sleep(500);
    await at('B after Ctrl+0');
    await page.locator('.br-pane:visible .br-toolbar button[aria-label="Back"]').click();
    await waitLoaded(t.wcId, '/zoom-a'); await sleep(800);
    const zA2 = await at('A again (Back)');
    put('back on the zoomed site, its zoom returns', zA > 1 && zA2 === zA, { zA, zA2 });
    const t2 = await openPage(`${A}/zoom-a?newtab`);
    await sleep(500);
    const zN = await zoomOf(t2.wcId);
    steps.push({ label: 'A in a new tab', zoom: zN, shown: await shownZoom() });
    put('a new tab on the zoomed site opens at its zoom', zA > 1 && zN === zA, { zA, newTab: zN });
    const mismatches = steps.filter((s) => (s.zoom === 1 ? !(s.shown || []).every((v) => v === 100) : !(s.shown || []).includes(Math.round(s.zoom * 100))));
    put('the shown percent matches the page zoom at every step', mismatches.length === 0, { steps });
    await focusPage(t2.wcId); await key(t2.wcId, '0', ['control']);
    await focusPage(t.wcId); await key(t.wcId, '0', ['control']); await sleep(300);
  });

  await step('Zoom', ['zoom goes down to about 25-30%', 'zoom goes up to 500%'], 60000, async (put) => {
    const t = await openPage(`${A}/zoom-a?range`);
    await focusPage(t.wcId);
    for (let i = 0; i < 20; i++) { await key(t.wcId, '-', ['control']); await sleep(60); }
    await sleep(400);
    const lo = await zoomOf(t.wcId);
    put('zoom goes down to about 25-30%', lo <= 0.3 + 1e-6, { lowest: lo });
    for (let i = 0; i < 40; i++) { await key(t.wcId, '=', ['control']); await sleep(60); }
    await sleep(400);
    const hi = await zoomOf(t.wcId);
    put('zoom goes up to 500%', hi >= 5 - 1e-6, { highest: hi });
    await key(t.wcId, '0', ['control']); await sleep(300);
  });
  await closeEditors(() => true);

  // ═══ Right-click ═══
  const RC = {
    back: /^back$/, forward: /^forward$/, reload: /^reload$/, savePage: /^save page as$/, print: /^print$/, source: /^view (page )?source$/, inspect: /^inspect( element)?$/,
    linkTab: /^open link in new tab$/, linkWin: /^open link in new window$/, linkPriv: /^open link in (new )?(private|incognito)( browsing)? window$/, saveLink: /^save link as$/, copyLink: /^copy link( address)?$/,
    imgTab: /^open image in new tab$/, saveImg: /^save image as$/, copyImg: /^copy image$/, copyImgAddr: /^copy image (address|link)$/,
    saveVid: /^save video as$/, copyVidAddr: /^copy video (address|link)$/, pip: /^picture[- ]in[- ]picture$/, loop: /^loop$/, controls: /^show controls$/,
    copy: /^copy$/, search: /^search\b.*"/, undo: /^undo$/, cut: /^cut$/, paste: /^paste$/, del: /^delete$/, selAll: /^select all$/, addDict: /^add to dictionary$/,
  };
  let menuTab = null;
  const freshMenuTab = async () => { await closeEditors(() => true); menuTab = await openPage(`${A}/menu`); await focusPage(menuTab.wcId); await sleep(300); return menuTab; };

  await step('Right-click', ['page menu: Back', 'page menu: Forward', 'page menu: Reload', 'page menu: Save Page As…', 'page menu: Print…', 'page menu: View Page Source', 'page menu: Inspect', 'page menu: Inspect is the last item'], 30000, async (put) => {
    const t = await freshMenuTab();
    const { menu, reached } = await rightClick(t.wcId, 760, 480);
    await shot('menu-page');
    const got = { reachedPage: reached, rows: labels(menu) };
    put('page menu: Back', hasRow(menu, RC.back), got);
    put('page menu: Forward', hasRow(menu, RC.forward), got);
    put('page menu: Reload', hasRow(menu, RC.reload), got);
    put('page menu: Save Page As…', hasRow(menu, RC.savePage), got);
    put('page menu: Print…', hasRow(menu, RC.print), got);
    put('page menu: View Page Source', hasRow(menu, RC.source), got);
    put('page menu: Inspect', hasRow(menu, RC.inspect), got);
    const rows = labels(menu) || [];
    put('page menu: Inspect is the last item', rows.length > 0 && RC.inspect.test(norm(rows[rows.length - 1])), got);
    await closeMenu();
  });

  await step('Right-click', ['page menu: Save Page As… asks where and saves the page', 'page menu: Print… prints', 'page menu: View Page Source shows the source', 'page menu: Inspect opens DevTools'], 60000, async (put) => {
    const t = menuTab || await freshMenuTab();
    const act = async (re) => { await focusPage(t.wcId); const r = await rightClick(t.wcId, 760, 480); if (!hasRow(r.menu, re)) { await closeMenu(); return { missing: true, rows: labels(r.menu) }; } const at = Date.now(); await pick(re); return { at }; };
    let a = await act(RC.savePage);
    if (a.missing) put('page menu: Save Page As… asks where and saves the page', false, a);
    else { const s = await savedFile(a.at, (b) => b.toString('utf8').includes('probe-source-marker')); put('page menu: Save Page As… asks where and saves the page', s.dialogAsked && !!s.file, s); }
    a = await act(RC.print);
    if (a.missing) put('page menu: Print… prints', false, a);
    else { await sleep(800); const pr = await P(`P.prints.filter((p) => p.at >= ${a.at}).length + P.pdfs.filter((p) => p.at >= ${a.at}).length`); put('page menu: Print… prints', pr > 0, { printCalls: pr }); }
    a = await act(RC.source);
    if (a.missing) put('page menu: View Page Source shows the source', false, a);
    else { const shown = await waitFor(() => sourceShown(), 6000); put('page menu: View Page Source shows the source', !!shown, { shown: shown || null }); }
    a = await act(RC.inspect);
    if (a.missing) put('page menu: Inspect opens DevTools', false, a);
    else { const open = await waitFor(() => wcCall(t.wcId, '(wc) => wc.isDevToolsOpened()'), 6000); put('page menu: Inspect opens DevTools', open === true, { devToolsOpen: open }); }
  });

  await step('Right-click', ['link menu: Open Link In New Tab', 'link menu: no Open Link In New Window (his decision: one window)', 'link menu: Open Link in Private Tab stands where a private window would (his decision)', 'link menu: Save Link As…', 'link menu: Copy Link Address', 'link menu: Copy Link Address copies the address', 'link menu: Save Link As… asks where and saves the target', 'link menu: Open Link In New Tab opens it'], 60000, async (put) => {
    const t = await freshMenuTab();
    const c = await centre(t.wcId, '#lnk');
    const { menu, reached } = await rightClick(t.wcId, c.x, c.y);
    await shot('menu-link');
    const got = { reachedPage: reached, rows: labels(menu) };
    put('link menu: Open Link In New Tab', hasRow(menu, RC.linkTab), got);
    // His decision (the work board, browser-new-window: never): Parallx stays one window. What is checked is that it keeps to that.
    put('link menu: no Open Link In New Window (his decision: one window)', !hasRow(menu, RC.linkWin), got);
    put('link menu: Open Link in Private Tab stands where a private window would (his decision)', !hasRow(menu, RC.linkPriv) && hasRow(menu, /^open link in private tab$/), got);
    put('link menu: Save Link As…', hasRow(menu, RC.saveLink), got);
    put('link menu: Copy Link Address', hasRow(menu, RC.copyLink), got);
    const target = `${A}/target.html`;
    if (hasRow(menu, RC.copyLink)) {
      await app.evaluate(({ clipboard }) => clipboard.writeText('probe-before'));
      await pick(RC.copyLink); await sleep(500);
      const clip = await app.evaluate(({ clipboard }) => clipboard.readText());
      put('link menu: Copy Link Address copies the address', clip === target, { clipboard: clip, want: target });
    } else put('link menu: Copy Link Address copies the address', false, { missing: true, rows: labels(menu) });
    await closeMenu();
    let r = await rightClick(t.wcId, c.x, c.y);
    if (hasRow(r.menu, RC.saveLink)) { const at = Date.now(); await pick(RC.saveLink); const s = await savedFile(at, (b) => b.toString('utf8').includes('Target one body')); put('link menu: Save Link As… asks where and saves the target', s.dialogAsked && !!s.file, s); }
    else put('link menu: Save Link As… asks where and saves the target', false, { missing: true, rows: labels(r.menu) });
    await closeMenu();
    await focusPage(t.wcId);
    r = await rightClick(t.wcId, c.x, c.y);
    if (hasRow(r.menu, RC.linkTab)) {
      const before = new Set((await views()).map((v) => v.tabId));
      await pick(RC.linkTab);
      const nv = await waitFor(async () => (await views()).find((v) => !before.has(v.tabId) && v.url.includes('/target.html')), 8000);
      put('link menu: Open Link In New Tab opens it', !!nv, { newView: nv ? nv.url : null, views: (await views()).map((v) => v.url) });
    } else put('link menu: Open Link In New Tab opens it', false, { missing: true });
    await closeMenu();
  });

  await step('Right-click', ['image menu: Open Image In New Tab', 'image menu: Save Image As…', 'image menu: Copy Image', 'image menu: Copy Image Address', 'image menu: Save Image As… asks where and saves the image', 'image menu: Copy Image puts the picture on the clipboard', 'image menu: Copy Image Address copies the address'], 60000, async (put) => {
    const t = await freshMenuTab();
    const c = await centre(t.wcId, '#pic');
    const { menu, reached } = await rightClick(t.wcId, c.x, c.y);
    await shot('menu-image');
    const got = { reachedPage: reached, mediaType: await P('(P.ctx[P.ctx.length - 1] || {}).mediaType'), rows: labels(menu) };
    put('image menu: Open Image In New Tab', hasRow(menu, RC.imgTab), got);
    put('image menu: Save Image As…', hasRow(menu, RC.saveImg), got);
    put('image menu: Copy Image', hasRow(menu, RC.copyImg), got);
    put('image menu: Copy Image Address', hasRow(menu, RC.copyImgAddr), got);
    await closeMenu();
    let r = await rightClick(t.wcId, c.x, c.y);
    if (hasRow(r.menu, RC.saveImg)) { const at = Date.now(); await pick(RC.saveImg); const s = await savedFile(at, (b) => b.equals(PIC)); put('image menu: Save Image As… asks where and saves the image', s.dialogAsked && !!s.file, s); }
    else put('image menu: Save Image As… asks where and saves the image', false, { missing: true, rows: labels(r.menu) });
    await closeMenu();
    r = await rightClick(t.wcId, c.x, c.y);
    if (hasRow(r.menu, RC.copyImg)) {
      await app.evaluate(({ clipboard }) => clipboard.writeText('probe-before'));
      await pick(RC.copyImg); await sleep(800);
      const img = await app.evaluate(({ clipboard }) => { const i = clipboard.readImage(); return i.isEmpty() ? null : i.getSize(); });
      put('image menu: Copy Image puts the picture on the clipboard', !!img && img.width === 120 && img.height === 80, { clipboardImage: img });
    } else put('image menu: Copy Image puts the picture on the clipboard', false, { missing: true });
    await closeMenu();
    r = await rightClick(t.wcId, c.x, c.y);
    if (hasRow(r.menu, RC.copyImgAddr)) {
      await app.evaluate(({ clipboard }) => clipboard.writeText('probe-before'));
      await pick(RC.copyImgAddr); await sleep(500);
      const clip = await app.evaluate(({ clipboard }) => clipboard.readText());
      put('image menu: Copy Image Address copies the address', clip === `${A}/pic.png`, { clipboard: clip });
    } else put('image menu: Copy Image Address copies the address', false, { missing: true });
    await closeMenu();
  });

  await step('Right-click', ['link+image menu: both the link and the image items'], 30000, async (put) => {
    const t = menuTab || await freshMenuTab();
    await focusPage(t.wcId);
    const c = await centre(t.wcId, '#pic2');
    const { menu, reached } = await rightClick(t.wcId, c.x, c.y);
    const need = { openLinkInNewTab: hasRow(menu, RC.linkTab), copyLinkAddress: hasRow(menu, RC.copyLink), saveLinkAs: hasRow(menu, RC.saveLink), openImageInNewTab: hasRow(menu, RC.imgTab), saveImageAs: hasRow(menu, RC.saveImg), copyImage: hasRow(menu, RC.copyImg) };
    put('link+image menu: both the link and the image items', Object.values(need).every(Boolean), { reachedPage: reached, need, rows: labels(menu) });
    await closeMenu();
  });

  await step('Right-click', ['video menu: Save Video As…', 'video menu: Copy Video Address', 'video menu: Picture-in-Picture', 'video menu: Loop', 'video menu: Show Controls'], 30000, async (put, skip) => {
    if (!VIDEO) { for (const it of ['video menu: Save Video As…', 'video menu: Copy Video Address', 'video menu: Picture-in-Picture', 'video menu: Loop', 'video menu: Show Controls']) skip(it, 'no video fixture (ffmpeg with libvpx is needed to make one)'); return; }
    const t = menuTab || await freshMenuTab();
    await focusPage(t.wcId);
    const c = await centre(t.wcId, '#vid');
    const { menu, reached } = await rightClick(t.wcId, c.x, c.y - 20);
    const got = { reachedPage: reached, mediaType: await P('(P.ctx[P.ctx.length - 1] || {}).mediaType'), rows: labels(menu) };
    put('video menu: Save Video As…', hasRow(menu, RC.saveVid), got);
    put('video menu: Copy Video Address', hasRow(menu, RC.copyVidAddr), got);
    put('video menu: Picture-in-Picture', hasRow(menu, RC.pip), got);
    put('video menu: Loop', hasRow(menu, RC.loop), got);
    put('video menu: Show Controls', hasRow(menu, RC.controls), got);
    await closeMenu();
  });

  await step('Right-click', ['selection menu: Copy', 'selection menu: Search for "…"'], 30000, async (put) => {
    const t = menuTab || await freshMenuTab();
    await focusPage(t.wcId);
    const c = await centre(t.wcId, '#sel');
    // Double-click a word: a selection made with the mouse.
    await input(t.wcId, [{ type: 'mouseMove', x: c.x, y: c.y }, { type: 'mouseDown', x: c.x, y: c.y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x: c.x, y: c.y, button: 'left', clickCount: 1 }, { wait: 60 }, { type: 'mouseDown', x: c.x, y: c.y, button: 'left', clickCount: 2 }, { type: 'mouseUp', x: c.x, y: c.y, button: 'left', clickCount: 2 }]);
    await sleep(300);
    const selected = await js(t.wcId, 'String(getSelection())');
    const { menu, reached } = await rightClick(t.wcId, c.x, c.y);
    const got = { selected, reachedPage: reached, rows: labels(menu) };
    put('selection menu: Copy', !!selected && hasRow(menu, RC.copy), got);
    put('selection menu: Search for "…"', !!selected && hasRow(menu, RC.search), got);
    await closeMenu();
  });

  await step('Right-click', ['editable menu: Undo', 'editable menu: Cut', 'editable menu: Copy', 'editable menu: Paste', 'editable menu: Delete', 'editable menu: Select All', 'editable menu: spelling suggestions for a misspelled word', 'editable menu: Add to Dictionary'], 40000, async (put, skip) => {
    const t = await freshMenuTab();
    await clickEl(t.wcId, '#ed');
    await typeText(t.wcId, 'Ths speling is wrng ');
    await sleep(1500);
    const typed = await js(t.wcId, 'document.querySelector("#ed").value');
    const c = await centre(t.wcId, '#ed');
    // Right-click on the first word ("Ths").
    const wx = c.x - 140; const wy = c.y - 14;
    const { menu, reached } = await rightClick(t.wcId, wx, wy);
    await shot('menu-editable');
    const ctx = await P('(() => { const c = P.ctx[P.ctx.length - 1] || {}; return { isEditable: c.isEditable, misspelledWord: c.misspelledWord, suggestions: c.suggestions }; })()');
    const got = { typed, reachedPage: reached, ctx, rows: labels(menu) };
    for (const [item, re] of [['editable menu: Undo', RC.undo], ['editable menu: Cut', RC.cut], ['editable menu: Copy', RC.copy], ['editable menu: Paste', RC.paste], ['editable menu: Delete', RC.del], ['editable menu: Select All', RC.selAll]]) put(item, hasRow(menu, re), got);
    const spell = await P('P.spell');
    const sugg = ctx.suggestions || [];
    if (sugg.length) {
      put('editable menu: spelling suggestions for a misspelled word', sugg.some((s) => hasRow(menu, new RegExp(`^${s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))), { ...got, chromiumSuggests: sugg });
      put('editable menu: Add to Dictionary', hasRow(menu, RC.addDict), got);
    } else {
      await closeMenu();
      const ctl = await spellControl();
      if (ctl && ctl.suggestions && ctl.suggestions.length) {
        put('editable menu: spelling suggestions for a misspelled word', false, { ...got, why: 'Chromium offers no suggestion in the app\'s page, though a control window with spellcheck on does', control: ctl });
        put('editable menu: Add to Dictionary', hasRow(menu, RC.addDict), got);
      } else {
        skip('editable menu: spelling suggestions for a misspelled word', `a control window with spellcheck on gets no suggestion either (${short(ctl)}; dictionary events ${short(spell)}): no dictionary in this environment (Linux downloads it from the internet)`);
        skip('editable menu: Add to Dictionary', 'needs a word Chromium marks as misspelled (no dictionary here)');
      }
    }
    await closeMenu();
  });

  await step('Right-click', ['Shift+F10 in the page opens the menu', 'the menu key in the page opens the menu'], 30000, async (put, skip) => {
    const t = menuTab || await freshMenuTab();
    await focusPage(t.wcId);
    await markMenus();
    const before = await P('P.ctx.length');
    await key(t.wcId, 'F10', ['shift']);
    const m = await openMenu(2000);
    put('Shift+F10 in the page opens the menu', !!m, { chromiumContextMenuEvent: (await P('P.ctx.length')) > before, rows: labels(m) });
    await closeMenu();
    skip('the menu key in the page opens the menu', 'sendInputEvent has no key code for the context-menu key (Apps); Shift+F10 above takes the same path in Chromium');
  });

  await step('Right-click', ['right-clicking the page and closing the menu does not flash the page', 'the page is not hidden from itself while the menu is open'], 90000, async (put, skip) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/flash`);
    await focusPage(t.wcId);
    await sleep(800);
    const vr = await onScreen(t.wcId);
    if (!HAS_FFMPEG || !DISPLAY || process.platform !== 'linux') { skip('right-clicking the page and closing the menu does not flash the page', 'needs Linux, a display and ffmpeg x11grab'); }
    else if (!vr) put('right-clicking the page and closing the menu does not flash the page', false, { why: 'the page view is not on screen' });
    else {
      const scale = win.scale || 1;
      const reg = { x: Math.round(vr.x * scale), y: Math.round(vr.y * scale), width: Math.floor(vr.width * scale / 2) * 2, height: Math.floor(vr.height * scale / 2) * 2 };
      const file = path.join(framesDir, 'right-click.mkv');
      const rec = startRecording(file, reg);
      await sleep(1500);
      // Three times: open the menu, hold it, close it with Escape. A flash can be a race that shows one time in several.
      const click = { x: Math.round(vr.width * 0.62), y: Math.round(vr.height * 0.6) };
      let menu = null; let reached = false; let mr = null; let still = null; const rects = [];
      for (let k = 0; k < 3; k++) {
        await focusPage(t.wcId);
        const r1 = await rightClick(t.wcId, click.x, click.y);
        menu = menu || r1.menu; reached = reached || r1.reached;
        await sleep(900);
        const rr = (await shownMenu())?.rect || null;
        if (rr) rects.push(rr);
        await pressEscape();
        await sleep(1200);
        still = still || await shownMenu();
      }
      await sleep(300);
      const stopped = await rec.stop();
      // The union of the menu's rectangles (it opens at the same point each time).
      if (rects.length) mr = { x: Math.min(...rects.map((q) => q.x)), y: Math.min(...rects.map((q) => q.y)), width: Math.max(...rects.map((q) => q.x + q.width)) - Math.min(...rects.map((q) => q.x)), height: Math.max(...rects.map((q) => q.y + q.height)) - Math.min(...rects.map((q) => q.y)) };
      // The menu's own rectangle (and its shadow) is not the page; outside it every frame should be the page.
      const pad = 24;
      const mask = mr ? { x0: (mr.x - vr.x - pad) * scale, y0: (mr.y - vr.y - pad) * scale, x1: (mr.x + mr.width - vr.x + pad) * scale, y1: (mr.y + mr.height - vr.y + pad) * scale } : null;
      const inMask = (x, y) => !!mask && x >= mask.x0 && x <= mask.x1 && y >= mask.y0 && y <= mask.y1;
      const d = await decodeSampled(file, reg.width, reg.height, 3);
      const n = d.frames.length;
      const flagged = []; const series = [];
      if (n >= 3) {
        const pre = d.frames[0]; const post = d.frames[n - 1];
        for (let i = 1; i < n - 1; i++) {
          const a = frameDiff(d.frames[i], pre, d, inMask); const b = frameDiff(d.frames[i], post, d, inMask);
          series.push(Math.round(a * 1000) / 10);
          if (a > 0.003 && b > 0.003) flagged.push({ frame: i, vsBeforePct: Math.round(a * 1000) / 10, vsAfterPct: Math.round(b * 1000) / 10, pageArea: describeFrame(d.frames[i], d, inMask) });
        }
      }
      const prePost = n >= 2 ? Math.round(frameDiff(d.frames[0], d.frames[n - 1], d, inMask) * 1000) / 10 : null;
      const saved = [];
      if (n) { saved.push(extractFrame(file, 0, path.join(framesDir, 'frame-before.png'))); saved.push(extractFrame(file, n - 1, path.join(framesDir, 'frame-after.png'))); }
      // The worst flagged frames, plus the first and last of each run.
      const pickFrames = [...new Set([...flagged.slice(0, 3), ...flagged.slice(-3), ...[...flagged].sort((x, y) => y.vsBeforePct - x.vsBeforePct).slice(0, 3)].map((f) => f.frame))].slice(0, 8);
      for (const i of pickFrames) saved.push(extractFrame(file, i, path.join(framesDir, `flash-frame-${String(i).padStart(3, '0')}.png`)));
      const times = frameTimes(file);
      const fps = times.length > 1 ? Math.round((times.length - 1) / (times[times.length - 1] - times[0])) : null;
      const before = n ? describeFrame(d.frames[0], d, inMask) : null;
      const blank = flagged.filter((f) => f.pageArea.spread < 10 && before && Math.abs(f.pageArea.mean[1] - before.mean[1]) > 40).length;
      const got = { cycles: 3, blankFrames: blank, otherChangedFrames: flagged.length - blank, reachedPage: reached, menuOpened: !!menu, menuRect: mr, menuGoneAfterEscape: !still, menusSeen: rects.length, frames: n, framesInFile: times.length, capturedFps: fps, pageAreaBefore: before, flaggedFrames: flagged.length, flagged: flagged.slice(0, 12), beforeVsAfterPct: prePost, diffVsBeforePctPerFrame: series.join(' '), saved: saved.filter(Boolean).map((p) => path.relative(root, p)), ffmpeg: stopped.code };
      await fs.writeFile(path.join(framesDir, 'analysis.json'), JSON.stringify(got, null, 2));
      if (!reached || !menu) put('right-clicking the page and closing the menu does not flash the page', false, { ...got, why: 'the right-click did not open a menu, so nothing was measured' });
      else if (n < 30 || (fps !== null && fps < 30)) skip('right-clicking the page and closing the menu does not flash the page', `the screen capture could not keep up (${n} frames, ${fps} fps): rerun on a less loaded machine`);
      else put('right-clicking the page and closing the menu does not flash the page', flagged.length === 0 && (prePost ?? 1) < 0.3, got);
    }
    const vis = await js(t.wcId, 'JSON.stringify({ vis: window.__vis, blur: window.__blur })').catch((e) => e.message);
    // A blur is expected when focus moves to a menu; a visibilitychange to hidden means the page was taken off screen.
    put('the page is not hidden from itself while the menu is open', typeof vis === 'string' && !JSON.parse(vis).vis.includes('hidden'), { pageSaw: vis });
  });
  await closeEditors(() => true);

  // ═══ Keyboard ═══
  await step('Keyboard', ['Alt+Left in the page goes back', 'Alt+Right in the page goes forward'], 40000, async (put) => {
    const t = await openPage(`${A}/hist1`);
    await clickEl(t.wcId, '#go'); await waitLoaded(t.wcId, '/hist2');
    await focusPage(t.wcId); await key(t.wcId, 'Left', ['alt']);
    const back = await waitLoaded(t.wcId, '/hist1', 5000);
    put('Alt+Left in the page goes back', !!back, { url: await urlOf(t.wcId) });
    await focusPage(t.wcId); await key(t.wcId, 'Right', ['alt']);
    const fwd = await waitLoaded(t.wcId, '/hist2', 5000);
    put('Alt+Right in the page goes forward', !!fwd, { url: await urlOf(t.wcId) });
  });

  await step('Keyboard', ['F5 in the page reloads', 'Ctrl+R in the page reloads', 'Ctrl+F5 in the page reloads past the cache', 'Ctrl+Shift+R in the page reloads past the cache'], 50000, async (put) => {
    const t = await openPage(`${A}/hard`);
    const hits = () => requests.filter((r) => r.path === '/hard');
    const tryKey = async (k, mods) => { const n = hits().length; await focusPage(t.wcId); await key(t.wcId, k, mods); await waitFor(async () => hits().length > n, 4000); await waitLoaded(t.wcId, '/hard', 5000); const h = hits().slice(n); return { newRequests: h.length, headers: h.map((x) => ({ pragma: x.pragma, cacheControl: x.cacheControl })) }; };
    let r = await tryKey('F5', []);
    put('F5 in the page reloads', r.newRequests > 0, r);
    r = await tryKey('R', ['control']);
    put('Ctrl+R in the page reloads', r.newRequests > 0, r);
    r = await tryKey('F5', ['control']);
    put('Ctrl+F5 in the page reloads past the cache', r.headers.some((h) => h.pragma === 'no-cache' || /no-cache/.test(h.cacheControl || '')), r);
    r = await tryKey('R', ['control', 'shift']);
    put('Ctrl+Shift+R in the page reloads past the cache', r.headers.some((h) => h.pragma === 'no-cache' || /no-cache/.test(h.cacheControl || '')), r);
  });

  await step('Keyboard', ['Esc in the page stops loading'], 40000, async (put) => {
    const t = await openPage(`${A}/tab1`);
    await clickEl(t.wcId, 'h1');
    await page.locator('.br-pane:visible .br-address').click();
    await page.keyboard.press('Control+A'); await page.keyboard.type(`${A}/slow-page`); await page.keyboard.press('Enter');
    const loading = await waitFor(() => wcCall(t.wcId, '(wc) => wc.isLoading() && wc.getURL().includes("/slow-page")'), 6000);
    await sleep(800);
    await focusPage(t.wcId); await key(t.wcId, 'Escape');
    const stopped = await waitFor(async () => !(await wcCall(t.wcId, '(wc) => wc.isLoading()')), 2000);
    put('Esc in the page stops loading', !!loading && !!stopped, { wasLoading: !!loading, stoppedWithin2s: !!stopped });
    await wcCall(t.wcId, '(wc) => { wc.stop(); return true; }');
  });

  await step('Keyboard', ['Ctrl+L in the page focuses the address bar', 'Alt+D in the page focuses the address bar', 'F6 in the page focuses the address bar'], 40000, async (put) => {
    const t = await openPage(`${A}/tab1`);
    for (const [item, k, mods] of [['Ctrl+L in the page focuses the address bar', 'L', ['control']], ['Alt+D in the page focuses the address bar', 'D', ['alt']], ['F6 in the page focuses the address bar', 'F6', []]]) {
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      await focusPage(t.wcId); await key(t.wcId, k, mods); await sleep(500);
      const a = await page.evaluate(() => ({ cls: document.activeElement && document.activeElement.className, label: document.activeElement && document.activeElement.getAttribute('aria-label') }));
      put(item, /br-address/.test(a.cls || ''), a);
    }
  });

  await step('Keyboard', ['Alt+Enter in the address bar opens the address in a new tab'], 30000, async (put) => {
    const t = await openPage(`${A}/tab1`);
    const before = new Set((await views()).map((v) => v.tabId));
    await page.locator('.br-pane:visible .br-address').click();
    await page.keyboard.press('Control+A'); await page.keyboard.type(`${A}/tab2`); await page.keyboard.press('Alt+Enter');
    await sleep(2500);
    const nv = (await views()).find((v) => !before.has(v.tabId) && v.url.includes('/tab2'));
    const here = await urlOf(t.wcId);
    put('Alt+Enter in the address bar opens the address in a new tab', !!nv && here.includes('/tab1'), { newTab: nv ? nv.url : null, thisTab: here });
  });

  await step('Keyboard', ['Ctrl+T in the page opens a new tab'], 30000, async (put) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/tab1`);
    const n0 = (await browserEditors()).length;
    await focusPage(t.wcId); await key(t.wcId, 'T', ['control']); await sleep(1500);
    const n1 = (await browserEditors()).length;
    put('Ctrl+T in the page opens a new tab', n1 === n0 + 1, { before: n0, after: n1 });
  });
  // Each closing key on its own: if one takes the whole app down, the others are still measured.
  for (const [item, k] of [['Ctrl+W in the page closes the tab (and only the tab)', 'W'], ['Ctrl+F4 in the page closes the tab (and only the tab)', 'F4']]) {
    await step('Keyboard', [item], 30000, async (put) => {
      await closeEditors(() => true);
      await openPage(`${A}/tab1`);
      const t = await openPage(`${A}/tab2`);
      const n0 = (await browserEditors()).length;
      await focusPage(t.wcId); await key(t.wcId, k, ['control']); await sleep(2000);
      if (!alive()) { put(item, false, { appExited: exited, note: 'the key closed Parallx itself, not the tab' }); return; }
      const eds = await browserEditors();
      put(item, !eds.some((e) => e.tabId === t.tabId) && eds.length === n0 - 1, { before: n0, after: eds.length, closedThisTab: !eds.some((e) => e.tabId === t.tabId) });
    });
  }
  await step('Keyboard', ['Ctrl+Shift+T in the page reopens the closed tab', 'the reopened tab keeps its history'], 40000, async (put) => {
    await closeEditors(() => true);
    const keep = await openPage(`${A}/tab1`);
    const h = await openPage(`${A}/hist1`);
    await clickEl(h.wcId, '#go'); await waitLoaded(h.wcId, '/hist2');
    // Closed with the mouse (the tab's own close button), so this does not depend on Ctrl+W.
    await page.locator(`.br-ptab[data-id="${h.tabId}"]`).first().hover();
    await page.locator(`.br-ptab[data-id="${h.tabId}"] .br-ptab-close`).first().click();
    await sleep(1500);
    const closed = !(await browserEditors()).some((e) => e.tabId === h.tabId);
    const before = new Set((await views()).map((v) => v.tabId));
    await page.locator(`.br-ptab[data-id="${keep.tabId}"]`).first().click(); await sleep(500);
    await focusPage(keep.wcId); await key(keep.wcId, 'T', ['control', 'shift']);
    const re = await waitFor(async () => (await views()).find((v) => !before.has(v.tabId) && v.url.includes('/hist2')), 4000);
    put('Ctrl+Shift+T in the page reopens the closed tab', closed && !!re, { closedByMouse: closed, reopened: re ? re.url : null, views: (await views()).map((v) => v.url.replace(A, '')) });
    put('the reopened tab keeps its history', !!re && re.canGoBack === true, { reopened: re || null });
  });

  await step('Keyboard', ['Ctrl+Tab in the page goes to the next tab', 'Ctrl+PgDn in the page goes to the next tab', 'Ctrl+Shift+Tab in the page goes to the previous tab', 'Ctrl+PgUp in the page goes to the previous tab', 'Ctrl+1 in the page goes to the first tab', 'Ctrl+2 in the page goes to the second tab', 'Ctrl+9 in the page goes to the last tab'], 80000, async (put) => {
    await closeEditors(() => true);
    const tabs = [await openPage(`${A}/tab1`), await openPage(`${A}/tab2`), await openPage(`${A}/tab3`)];
    const ids = (await browserEditors()).map((e) => e.tabId);
    const activeIdx = async () => { const a = await activeEditorId(); return ids.findIndex((x) => a && a.endsWith(x)); };
    const activate = async (i) => { await page.locator(`.br-ptab[data-id="${ids[i]}"]`).first().click(); await sleep(600); };
    const wcOfIdx = (i) => tabs.find((x) => x.tabId === ids[i]).wcId;
    const tryKey = async (startIdx, k, mods) => { await activate(startIdx); const was = await activeIdx(); if (was !== startIdx) throw new Error(`could not start from tab ${startIdx} (active ${was})`); const w = wcOfIdx(startIdx); await focusPage(w); await key(w, k, mods); await sleep(800); return activeIdx(); };
    let r = await tryKey(0, 'Tab', ['control']); put('Ctrl+Tab in the page goes to the next tab', r === 1, { from: 0, now: r, order: ids });
    r = await tryKey(0, 'PageDown', ['control']); put('Ctrl+PgDn in the page goes to the next tab', r === 1, { from: 0, now: r });
    r = await tryKey(2, 'Tab', ['control', 'shift']); put('Ctrl+Shift+Tab in the page goes to the previous tab', r === 1, { from: 2, now: r });
    r = await tryKey(2, 'PageUp', ['control']); put('Ctrl+PgUp in the page goes to the previous tab', r === 1, { from: 2, now: r });
    r = await tryKey(2, '1', ['control']); put('Ctrl+1 in the page goes to the first tab', r === 0, { from: 2, now: r });
    r = await tryKey(0, '2', ['control']); put('Ctrl+2 in the page goes to the second tab', r === 1, { from: 0, now: r });
    r = await tryKey(0, '9', ['control']); put('Ctrl+9 in the page goes to the last tab', r === 2, { from: 0, now: r });
  });

  await step('Keyboard', ['Ctrl+F in the page opens find', 'F3 in the page goes to the next match', 'Ctrl+G in the page goes to the next match', 'Shift+F3 in the page goes to the previous match'], 40000, async (put) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/find`);
    await focusPage(t.wcId); await key(t.wcId, 'F', ['control']); await sleep(600);
    const findInput = '.br-pane:visible input[aria-label="Find in page"]';
    const open = await page.locator(findInput).isVisible().catch(() => false);
    put('Ctrl+F in the page opens find', open, { findBarVisible: open });
    if (open) { await page.locator(findInput).fill(''); await page.keyboard.type('needle'); await sleep(800); }
    const count = () => page.evaluate(() => { const p = [...document.querySelectorAll('.br-pane')].find((x) => x.offsetParent !== null); const m = (p ? p.innerText : '').match(/(\d+) of (\d+)/); return m ? m[0] : null; });
    const c0 = await count();
    const press = async (k, mods) => { await focusPage(t.wcId); await key(t.wcId, k, mods); await sleep(700); return count(); };
    const c1 = await press('F3', []);
    put('F3 in the page goes to the next match', !!c0 && !!c1 && c1 !== c0 && /^2 of 3$/.test(c1), { before: c0, after: c1 });
    const c2 = await press('G', ['control']);
    put('Ctrl+G in the page goes to the next match', !!c2 && /^3 of 3$/.test(c2), { before: c1, after: c2 });
    const c3 = await press('F3', ['shift']);
    put('Shift+F3 in the page goes to the previous match', !!c3 && /^2 of 3$/.test(c3), { before: c2, after: c3 });
  });

  await step('Keyboard', ['Ctrl+P in the page prints', 'Ctrl+S in the page asks where and saves the page', 'Ctrl+U in the page shows the source'], 50000, async (put) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/menu`);
    let at = Date.now();
    await focusPage(t.wcId); await key(t.wcId, 'P', ['control']); await sleep(1500);
    const pr = await P(`P.prints.filter((p) => p.at >= ${at}).length + P.pdfs.filter((p) => p.at >= ${at}).length`);
    put('Ctrl+P in the page prints', pr > 0, { printCalls: pr });
    at = Date.now();
    await focusPage(t.wcId); await key(t.wcId, 'S', ['control']);
    const s = await savedFile(at, (b) => b.toString('utf8').includes('probe-source-marker'), 5000);
    put('Ctrl+S in the page asks where and saves the page', s.dialogAsked && !!s.file, s);
    await focusPage(t.wcId); await key(t.wcId, 'U', ['control']);
    const shown = await waitFor(() => sourceShown(), 5000);
    put('Ctrl+U in the page shows the source', !!shown, { shown: shown || null });
  });

  await step('Keyboard', ['F12 in the page opens DevTools', 'Ctrl+Shift+I in the page opens DevTools'], 40000, async (put) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/tab1`);
    await focusPage(t.wcId); await key(t.wcId, 'F12');
    let o = await waitFor(() => wcCall(t.wcId, '(wc) => wc.isDevToolsOpened()'), 4000);
    put('F12 in the page opens DevTools', o === true, { devToolsOpen: !!o });
    await wcCall(t.wcId, '(wc) => { if (wc.isDevToolsOpened()) wc.closeDevTools(); return true; }'); await sleep(800);
    await focusPage(t.wcId); await key(t.wcId, 'I', ['control', 'shift']);
    o = await waitFor(() => wcCall(t.wcId, '(wc) => wc.isDevToolsOpened()'), 4000);
    put('Ctrl+Shift+I in the page opens DevTools', o === true, { devToolsOpen: !!o });
  });

  await step('Keyboard', ['F11 in the page goes full screen'], 30000, async (put) => {
    const t = await openPage(`${A}/tab1`);
    const fs0 = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
    await focusPage(t.wcId); await key(t.wcId, 'F11');
    const fs1 = await waitFor(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()), 3000);
    put('F11 in the page goes full screen', fs0 === false && fs1 === true, { before: fs0, windowFullScreen: !!fs1 });
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setFullScreen(false); });
    await sleep(800);
  });

  await step('Keyboard', ['Ctrl+D in the page bookmarks it', 'Ctrl+H in the page shows history'], 30000, async (put) => {
    const t = await openPage(`${A}/tab2`);
    await focusPage(t.wcId); await key(t.wcId, 'D', ['control']); await sleep(1000);
    const star = await page.evaluate(() => { const p = [...document.querySelectorAll('.br-pane')].find((x) => x.offsetParent !== null); const b = p && p.querySelector('button[aria-label="Bookmark This Page"]'); return b ? { active: b.classList.contains('is-active'), title: b.title } : null; });
    put('Ctrl+D in the page bookmarks it', !!star && (star.active || /remove/i.test(star.title)), star);
    await focusPage(t.wcId); await key(t.wcId, 'H', ['control']); await sleep(1500);
    const hist = await page.evaluate(() => [...document.querySelectorAll('.br-pane')].filter((x) => x.offsetParent !== null).map((p) => (p.querySelector('.br-address') || {}).value));
    const histVisible = (hist || []).includes('about:history');
    put('Ctrl+H in the page shows history', histVisible, { visiblePaneAddresses: hist });
  });

  await step('Keyboard', ['Ctrl+J in the page shows downloads'], 50000, async (put, skip) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/dl`);
    const at = Date.now();
    await clickEl(t.wcId, '#ctrlj');
    await waitFor(async () => (await itemsSince(at)).some((x) => x.state === 'completed'), 8000);
    // Off the link, so the status bar stops showing its address.
    await input(t.wcId, [{ type: 'mouseMove', x: 700, y: 500 }]);
    // The Explorer, not the Browser sidebar, so the download list is not already on screen.
    await page.locator('[data-px-id="activitybar.explorer-container"]').first().click().catch(() => {});
    // The "Downloaded …" message names the file: closed with its own close button first.
    for (let i = 0; i < 5; i++) { const x = await controls('^dismiss notification$|^close$'); const n = x.filter((c) => c.name.toLowerCase() === 'dismiss notification'); if (!n.length) break; await page.mouse.click(n[0].x, n[0].y); await sleep(400); }
    const gone = await waitFor(async () => !(await visibleText('report-ctrlj')), 15000, 500);
    if (!gone) { skip('Ctrl+J in the page shows downloads', `the file name stayed on screen before the key (${await visibleText('report-ctrlj')}), so the check cannot tell`); return; }
    await focusPage(t.wcId); await key(t.wcId, 'J', ['control']); await sleep(1500);
    const shown = await visibleText('report-ctrlj');
    await shot('ctrl-j');
    put('Ctrl+J in the page shows downloads', shown, { downloadNameOnScreen: shown, downloads: await itemsSince(at) });
  });

  await step('Keyboard', ['Ctrl+Shift+B in the page shows or hides the bookmarks bar'], 30000, async (put) => {
    const t = await openPage(`${A}/tab3`);
    const read = () => page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }).inspect('browser.showBookmarksBar').value);
    const v0 = await read();
    await focusPage(t.wcId); await key(t.wcId, 'B', ['control', 'shift']); await sleep(1000);
    const v1 = await read();
    put('Ctrl+Shift+B in the page shows or hides the bookmarks bar', v0 !== v1, { before: v0, after: v1 });
  });

  await step('Keyboard', ['Space in the page scrolls down', 'PgDn in the page scrolls down', 'End in the page goes to the bottom', 'Home in the page goes to the top'], 40000, async (put) => {
    const t = await openPage(`${A}/scroll`);
    await clickEl(t.wcId, 'p'); await sleep(200);
    const y0 = await scrollY(t.wcId);
    await key(t.wcId, ' '); await sleep(700); const y1 = await scrollY(t.wcId);
    put('Space in the page scrolls down', y1 > y0 + 100, { before: y0, after: y1 });
    await key(t.wcId, 'PageDown'); await sleep(700); const y2 = await scrollY(t.wcId);
    put('PgDn in the page scrolls down', y2 > y1 + 100, { before: y1, after: y2 });
    await key(t.wcId, 'End'); await sleep(900); const y3 = await scrollY(t.wcId); const maxY = Number(await js(t.wcId, 'document.documentElement.scrollHeight - innerHeight'));
    put('End in the page goes to the bottom', Math.abs(y3 - maxY) < 5, { after: y3, bottom: maxY });
    await key(t.wcId, 'Home'); await sleep(900); const y4 = await scrollY(t.wcId);
    put('Home in the page goes to the top', y4 === 0, { after: y4 });
  });

  await step('Keyboard', ['Ctrl+Shift+Delete in the page offers to clear browsing data'], 30000, async (put) => {
    const t = await openPage(`${A}/tab1`);
    await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'INotificationService' })?.clearHistory?.());
    await focusPage(t.wcId); await key(t.wcId, 'Delete', ['control', 'shift']); await sleep(1500);
    const msgs = await page.evaluate(() => (window.__parallx_workbench__._services.get({ id: 'INotificationService' })?.history ?? []).map((n) => n.message));
    const onScreen2 = await visibleText('Clear browsing data');
    put('Ctrl+Shift+Delete in the page offers to clear browsing data', msgs.some((m) => /clear/i.test(m)) || onScreen2, { messages: msgs, onScreen: onScreen2 });
    await page.keyboard.press('Escape').catch(() => {});
  });
  await closeEditors(() => true);

  // ═══ Mouse ═══
  await step('Mouse', ['X1 side button goes back', 'X2 side button goes forward'], 5000, async (_put, skip) => {
    skip('X1 side button goes back', 'on Windows the side buttons reach Electron as the window\'s app-command (browser-backward); sendInputEvent has no such button and Linux sends no app-command; see the stand-in line');
    skip('X2 side button goes forward', 'as above (browser-forward)');
  });

  await step('Mouse', ['stand-in: the window\'s app-command browser-backward goes back', 'stand-in: app-command browser-forward goes forward'], 40000, async (put) => {
    const t = await openPage(`${A}/hist1`);
    await clickEl(t.wcId, '#go'); await waitLoaded(t.wcId, '/hist2');
    const emit = (cmd) => app.evaluate(({ BrowserWindow }, c) => { const w = BrowserWindow.getAllWindows()[0]; return w.emit('app-command', { preventDefault() {} }, c); }, cmd);
    const l1 = await emit('browser-backward');
    const b = await waitLoaded(t.wcId, '/hist1', 3000);
    put('stand-in: the window\'s app-command browser-backward goes back', !!b, { listeners: l1, url: await urlOf(t.wcId) });
    if (!b) await wcCall(t.wcId, '(wc) => { wc.navigationHistory.goBack(); return true; }').then(() => waitLoaded(t.wcId, '/hist1', 3000));
    const l2 = await emit('browser-forward');
    const f = await waitLoaded(t.wcId, '/hist2', 3000);
    put('stand-in: app-command browser-forward goes forward', !!f, { listeners: l2, url: await urlOf(t.wcId) });
  });

  await step('Mouse', ['middle-click on a link opens it in a new tab', 'the middle-clicked tab opens in the background', 'Ctrl+click on a link opens it in a new tab', 'the Ctrl+clicked tab opens in the background', 'Shift+click on a link opens it in a new tab in front, and no second window (his decision)'], 60000, async (put) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/links`);
    const myEditor = await activeEditorId();
    const tryClick = async (sel, button, mods, want) => {
      await page.locator(`.br-ptab[data-id="${t.tabId}"]`).first().click(); await sleep(500);
      const before = new Set((await views()).map((v) => v.tabId)); const wins = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
      const eds = (await browserEditors()).length;
      await focusPage(t.wcId); await clickEl(t.wcId, sel, button, mods);
      await sleep(2500);
      const nv = (await views()).filter((v) => !before.has(v.tabId));
      return { newViews: nv.map((v) => v.url), newEditors: (await browserEditors()).length - eds, newWindows: (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)) - wins, thisTab: await urlOf(t.wcId), stillActive: (await activeEditorId()) === myEditor, opened: nv.some((v) => v.url.includes(want)) };
    };
    let r = await tryClick('#mid', 'middle', [], '/tab2');
    put('middle-click on a link opens it in a new tab', r.opened && r.thisTab.includes('/links'), r);
    put('the middle-clicked tab opens in the background', r.opened && r.stillActive, r);
    r = await tryClick('#ctl', 'left', ['control'], '/tab3');
    put('Ctrl+click on a link opens it in a new tab', r.opened && r.thisTab.includes('/links'), r);
    put('the Ctrl+clicked tab opens in the background', r.opened && r.stillActive, r);
    r = await tryClick('#shf', 'left', ['shift'], '/hist2');
    put('Shift+click on a link opens it in a new tab in front, and no second window (his decision)', r.opened && r.newWindows === 0 && !r.stillActive && r.thisTab.includes('/links'), r);
  });

  await step('Mouse', ['middle-click on a tab closes it'], 30000, async (put) => {
    const t = await openPage(`${A}/tab1`);
    await sleep(300);
    const loc = page.locator(`.br-ptab[data-id="${t.tabId}"]`).first();
    await loc.click({ button: 'middle' }); await sleep(1200);
    const still = (await browserEditors()).some((e) => e.tabId === t.tabId);
    put('middle-click on a tab closes it', !still, { stillOpen: still });
  });

  await step('Mouse', ['right-click on Back lists the earlier pages'], 30000, async (put) => {
    const t = await openPage(`${A}/hist1`);
    await clickEl(t.wcId, '#go'); await waitLoaded(t.wcId, '/hist2'); await sleep(500);
    await markMenus();
    await page.locator('.br-pane:visible .br-toolbar button[aria-label="Back"]').click({ button: 'right' });
    const m = await openMenu(2000);
    put('right-click on Back lists the earlier pages', hasRow(m, /history one|\/hist1/), { rows: labels(m) });
    await closeMenu();
  });

  await step('Mouse', ['hovering a link shows its address'], 30000, async (put) => {
    const t = await openPage(`${A}/links`);
    const before = await visibleText('/hover-target-xyz');
    const c = await centre(t.wcId, '#hov');
    await input(t.wcId, [{ type: 'mouseMove', x: c.x - 5, y: c.y }, { wait: 50 }, { type: 'mouseMove', x: c.x, y: c.y }]);
    await sleep(800);
    const after = await visibleText('/hover-target-xyz');
    put('hovering a link shows its address', !before && after, { before, after });
    await input(t.wcId, [{ type: 'mouseMove', x: 700, y: 500 }]);
  });
  await closeEditors(() => true);

  // ═══ Navigation ═══
  async function scrollToAtLeast(wcId, target) {
    let y = await scrollY(wcId);
    for (let i = 0; i < 60 && y < target; i++) { await wheel(wcId, 500, 400, -120); await sleep(60); y = await scrollY(wcId); }
    await sleep(400);
    return scrollY(wcId);
  }
  async function backScroll(pathName, how, minY) {
    await closeEditors(() => true);
    const t = await openPage(`${A}${pathName}`);
    if (pathName.startsWith('/dyn')) await waitFor(() => js(t.wcId, 'window.__built === true'), 5000);
    await focusPage(t.wcId);
    const y0 = await scrollToAtLeast(t.wcId, minY);
    await clickEl(t.wcId, '#go');
    await waitLoaded(t.wcId, '/long-next');
    await sleep(500);
    if (how === 'toolbar') await page.locator('.br-pane:visible .br-toolbar button[aria-label="Back"]').click();
    else { await focusPage(t.wcId); await key(t.wcId, 'Left', ['alt']); }
    await waitLoaded(t.wcId, pathName, 6000);
    await sleep(2000);
    const y1 = await scrollY(t.wcId);
    return { y0, y1, url: (await urlOf(t.wcId)).replace(A, ''), wc: t.wcId, tabId: t.tabId };
  }
  for (const [pth, label] of [['/long', 'a static page'], ['/dyn', 'a page built by script after load'], ['/dyn-nostore', 'a script-built page sent no-store']]) {
    for (const [how, hl] of [['toolbar', 'the toolbar Back'], ['alt', 'Alt+Left in the page']]) {
      const item = `Back with ${hl} returns to the scroll position on ${label}`;
      await step('Navigation', [item], 45000, async (put) => {
        const r = await backScroll(pth, how, how === 'toolbar' ? 1800 : 2600);
        put(item, r.y0 >= 1000 && r.url === pth && Math.abs(r.y1 - r.y0) <= 50, { scrolledTo: r.y0, afterBack: r.y1, url: r.url });
      });
    }
  }
  await step('Navigation', ['Forward returns to the scroll position too'], 45000, async (put) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/long`);
    await focusPage(t.wcId);
    await clickEl(t.wcId, '#go'); await waitLoaded(t.wcId, '/long-next'); await sleep(400);
    await focusPage(t.wcId);
    const y0 = await scrollToAtLeast(t.wcId, 2200);
    await page.locator('.br-pane:visible .br-toolbar button[aria-label="Back"]').click();
    await waitLoaded(t.wcId, '/long', 6000); await sleep(800);
    await page.locator('.br-pane:visible .br-toolbar button[aria-label="Forward"]').click();
    await waitLoaded(t.wcId, '/long-next', 6000); await sleep(2000);
    const y1 = await scrollY(t.wcId);
    put('Forward returns to the scroll position too', y0 >= 1000 && Math.abs(y1 - y0) <= 50, { scrolledTo: y0, afterForward: y1 });
  });
  await step('Navigation', ['Back restores text typed in a form'], 40000, async (put) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/form`);
    await clickEl(t.wcId, '#t');
    await typeText(t.wcId, 'typed by the probe');
    const v0 = await js(t.wcId, 'document.querySelector("#t").value');
    await clickEl(t.wcId, '#go'); await waitLoaded(t.wcId, '/long-next'); await sleep(400);
    await page.locator('.br-pane:visible .br-toolbar button[aria-label="Back"]').click();
    await waitLoaded(t.wcId, '/form', 6000); await sleep(2000);
    const v1 = await js(t.wcId, 'document.querySelector("#t").value');
    put('Back restores text typed in a form', v0 === 'typed by the probe' && v1 === v0, { typed: v0, afterBack: v1 });
  });
  await step('Navigation', ['Reload keeps the scroll position'], 40000, async (put) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/long`);
    await focusPage(t.wcId);
    const y0 = await scrollToAtLeast(t.wcId, 2000);
    await page.locator('.br-pane:visible .br-toolbar button[aria-label="Reload"]').click();
    await sleep(300); await waitLoaded(t.wcId, '/long', 6000); await sleep(2000);
    const y1 = await scrollY(t.wcId);
    put('Reload keeps the scroll position', y0 >= 1000 && Math.abs(y1 - y0) <= 50, { scrolledTo: y0, afterReload: y1 });
  });
  await closeEditors(() => true);

  // ═══ Tabs ═══
  await step('Tabs', ['the tab shows the site\'s favicon'], 30000, async (put) => {
    const t = await openPage(`${A}/fav`);
    await sleep(1500);
    const tab = await page.evaluate((id) => { const el = document.querySelector(`.br-ptab[data-id="${id}"]`); if (!el) return null; const icon = el.querySelector('.br-ptab-open') || el; const img = icon.querySelector('img, image, canvas'); const bg = [icon, ...icon.querySelectorAll('*')].map((x) => getComputedStyle(x).backgroundImage).find((b) => b && b !== 'none'); return { img: img ? (img.src || img.getAttribute('href') || img.tagName).slice(0, 80) : null, bg: bg ? bg.slice(0, 80) : null, html: icon.innerHTML.slice(0, 160) }; }, t.tabId);
    put('the tab shows the site\'s favicon', !!tab && (!!tab.img || !!tab.bg), tab);
  });
  await step('Tabs', ['the tab shows that its page is loading'], 30000, async (put) => {
    const t = await openPage(`${A}/tab1`);
    const idle = await page.evaluate((id) => document.querySelector(`.br-ptab[data-id="${id}"]`)?.outerHTML || null, t.tabId);
    await page.locator('.br-pane:visible .br-address').click();
    await page.keyboard.press('Control+A'); await page.keyboard.type(`${A}/slow-page`); await page.keyboard.press('Enter');
    await waitFor(() => wcCall(t.wcId, '(wc) => wc.isLoading() && wc.getURL().includes("/slow-page")'), 5000);
    await sleep(1200);
    const during = await page.evaluate((id) => { const el = document.querySelector(`.br-ptab[data-id="${id}"]`); if (!el) return null; const busy = el.querySelector('[aria-busy="true"], [role="progressbar"], [class*="load" i], [class*="spin" i], [class*="busy" i], [class*="progress" i]') || (el.getAttribute('aria-busy') === 'true' ? el : null); return { busy: busy ? (busy.className || busy.getAttribute('role')) : null, html: el.outerHTML.slice(0, 300) }; }, t.tabId);
    put('the tab shows that its page is loading', !!during && !!during.busy, { during, idleHtml: idle && idle.slice(0, 200) });
    await wcCall(t.wcId, '(wc) => { wc.stop(); return true; }');
  });
  await step('Tabs', ['the tab shows that its page plays sound', 'the tab can be muted'], 40000, async (put, skip) => {
    const t = await openPage(`${A}/audio`);
    await clickEl(t.wcId, '#play');
    const audible = await waitFor(() => wcCall(t.wcId, '(wc) => wc.isCurrentlyAudible()'), 5000);
    if (!audible) {
      skip('the tab shows that its page plays sound', `Chromium did not report the page as audible here (no audio output in this environment; the page's AudioContext: ${await js(t.wcId, 'String(window.__playing)').catch(() => '?')})`);
    } else {
      const ind = await page.evaluate((id) => { const el = document.querySelector(`.br-ptab[data-id="${id}"]`); if (!el) return null; const a = [...el.querySelectorAll('*')].find((x) => /audio|sound|speaker|volume|mute|playing/i.test(`${x.className} ${x.getAttribute('aria-label') || ''} ${x.getAttribute('title') || ''}`)); return { indicator: a ? (a.getAttribute('aria-label') || a.className) : null, html: el.outerHTML.slice(0, 300) }; }, t.tabId);
      put('the tab shows that its page plays sound', !!ind && !!ind.indicator, ind);
    }
    // Mute: a control on the tab, or the tab's right-click menu.
    const muted0 = await wcCall(t.wcId, '(wc) => wc.isAudioMuted()');
    let how = null;
    const btn = await page.evaluate((id) => { const el = document.querySelector(`.br-ptab[data-id="${id}"]`); const b = el && [...el.querySelectorAll('*')].find((x) => /^mute/i.test(x.getAttribute('aria-label') || x.getAttribute('title') || '')); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, t.tabId);
    if (btn) { await page.mouse.click(btn.x, btn.y); how = 'tab button'; }
    else {
      await markMenus();
      await page.locator(`.br-ptab[data-id="${t.tabId}"]`).first().click({ button: 'right' });
      const m = await openMenu(2000);
      if (hasRow(m, /^mute( tab| site)?$/)) { await pick(/^mute( tab| site)?$/); how = 'tab menu'; } else how = `no mute control (tab menu: ${short(labels(m))})`;
      await closeMenu();
    }
    await sleep(800);
    const muted1 = await wcCall(t.wcId, '(wc) => wc.isAudioMuted()');
    put('the tab can be muted', muted0 === false && muted1 === true, { how, before: muted0, after: muted1 });
  });
  await step('Tabs', ['the tab can be duplicated'], 30000, async (put) => {
    const t = await openPage(`${A}/tab2`);
    const before = new Set((await views()).map((v) => v.tabId));
    await markMenus();
    await page.locator(`.br-ptab[data-id="${t.tabId}"]`).first().click({ button: 'right' });
    const m = await openMenu(2000);
    if (hasRow(m, /^duplicate( tab)?$/)) { await pick(/^duplicate( tab)?$/); await sleep(2000); }
    const nv = (await views()).filter((v) => !before.has(v.tabId) && v.url.includes('/tab2'));
    put('the tab can be duplicated', nv.length > 0, { tabMenu: labels(m), newViews: nv.map((v) => v.url) });
    await closeMenu();
  });
  await closeEditors(() => true);

  // ═══ Downloads ═══
  await step('Downloads', ['a download in progress shows its progress', 'Pause is offered and pauses it', 'Resume is offered and resumes it', 'Cancel is offered and cancels it', 'a cancelled download can be retried'], 90000, async (put) => {
    const t = await openPage(`${A}/dl`);
    const at = Date.now();
    await clickEl(t.wcId, '#slow');
    const dl = await waitFor(async () => (await itemsSince(at)).find((x) => x.filename === 'dl-slow.bin' && x.received > 0), 8000);
    // Where a person would look: the Browser sidebar, its Downloads section open.
    await page.locator('[data-px-id="activitybar.browser-container"]').first().click().catch(() => {});
    await sleep(800);
    await page.evaluate(() => { const h = [...document.querySelectorAll('.br-section-head')].find((x) => /Downloads/.test(x.textContent)); if (h && h.getAttribute('aria-expanded') === 'false') h.click(); });
    await sleep(1500);
    await shot('downloads-in-progress');
    const prog = await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) { if (!/dl-slow\.bin/.test(el.textContent || '') || el.children.length > 8) continue; const r = el.getBoundingClientRect(); if (!r.width || !r.height || el.closest('[hidden]')) continue; const row = el.closest('.br-item, [role=listitem], li, div') || el; const txt = row.innerText || ''; const bar = row.querySelector('[role=progressbar], progress, .br-dlbar'); return { text: txt.slice(0, 160), bar: !!bar }; } return null; });
    put('a download in progress shows its progress', !!dl && !!prog && (/\d+(\.\d+)?\s?(KB|MB|%)/.test(prog.text) || prog.bar), { started: !!dl, shown: prog });
    const ctl = async (re) => (await controls(re))[0] || null;
    const p = await ctl('^pause');
    if (p) { await page.mouse.click(p.x, p.y); await sleep(1000); }
    let st = (await itemsSince(at)).find((x) => x.filename === 'dl-slow.bin');
    put('Pause is offered and pauses it', !!p && !!st && st.paused === true, { control: p && p.name, item: st, controlsNearby: (await controls('pause|resume|cancel|stop|retry')).map((c) => c.name) });
    const r = await ctl('^(resume|continue)');
    const recv0 = st ? st.received : 0;
    if (r) { await page.mouse.click(r.x, r.y); await sleep(1500); }
    st = (await itemsSince(at)).find((x) => x.filename === 'dl-slow.bin');
    put('Resume is offered and resumes it', !!r && !!st && st.paused === false && st.received > recv0, { control: r && r.name, item: st });
    const c = await ctl('^cancel');
    if (c) { await page.mouse.click(c.x, c.y); await sleep(1200); }
    st = (await itemsSince(at)).find((x) => x.filename === 'dl-slow.bin');
    put('Cancel is offered and cancels it', !!c && !!st && st.state === 'cancelled', { control: c && c.name, item: st });
    const at2 = Date.now();
    const rt = await ctl('^(retry|try again|restart)');
    if (rt) { await page.mouse.click(rt.x, rt.y); await sleep(2000); }
    const again = (await itemsSince(at2)).find((x) => x.filename === 'dl-slow.bin');
    put('a cancelled download can be retried', !!rt && !!again, { control: rt && rt.name, restarted: again || null });
    // Stop whatever still runs.
    await app.evaluate(() => { for (const d of globalThis.__probe.items) { try { if (d.item.getState() === 'progressing') d.item.cancel(); } catch { /* done */ } } });
  });
  await step('Downloads', ['a setting to ask where to save each download', 'a finished download offers Open', 'a finished download offers Show in Folder'], 40000, async (put) => {
    const keys = await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ISettingsRegistryService' }).getAllSchemas().filter((s) => /^browser\./.test(s.key)).map((s) => ({ key: s.key, description: String(s.description || '').slice(0, 120) })));
    const ask = keys.filter((k) => /ask|where|location|prompt|choose/i.test(`${k.key} ${k.description}`) && /download|save/i.test(`${k.key} ${k.description}`));
    put('a setting to ask where to save each download', ask.length > 0, { browserSettings: keys.map((k) => k.key), matching: ask });
    await closeEditors(() => true);
    const t = await openPage(`${A}/dl`);
    const at = Date.now();
    await clickEl(t.wcId, '#small');
    await waitFor(async () => (await itemsSince(at)).some((x) => x.filename === 'report-small.txt' && x.state === 'completed'), 8000);
    await page.locator('[data-px-id="activitybar.browser-container"]').first().click().catch(() => {});
    await sleep(800);
    await page.evaluate(() => { const h = [...document.querySelectorAll('.br-section-head')].find((x) => /Downloads/.test(x.textContent)); if (h && h.getAttribute('aria-expanded') === 'false') h.click(); });
    await sleep(1200);
    await shot('downloads-finished');
    // Open: a click on the finished download's name (as in Chrome's list), or an Open control by it.
    const name = await page.evaluate(() => { const el = [...document.querySelectorAll('body *')].find((x) => x.children.length === 0 && x.offsetParent !== null && /^report-small\.txt$/.test((x.textContent || '').trim())); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const shellAt = Date.now();
    const openCtl = (await controls('^open( file)?$')).find(Boolean);
    if (openCtl) await page.mouse.click(openCtl.x, openCtl.y); else if (name) await page.mouse.click(name.x, name.y);
    await sleep(1000);
    const opened = await P(`P.shell.filter((c) => c.at >= ${shellAt}).map((c) => ({ fn: c.fn, p: String(c.p).split(/[\\/]/).pop() }))`);
    put('a finished download offers Open', opened.some((c) => c.fn === 'openPath' && c.p === 'report-small.txt'), { how: openCtl ? `control ${openCtl.name}` : (name ? 'clicked its name' : 'not on screen'), shellCalls: opened });
    const showAt = Date.now();
    const sif = await page.evaluate(() => { const r = [...document.querySelectorAll('.br-item, [role=listitem], li')].find((x) => x.offsetParent !== null && /report-small\.txt/.test(x.textContent)); const b = r && [...r.querySelectorAll('button, [role=button], a')].find((x) => /show in folder|show in explorer|open folder|open containing folder/i.test(x.getAttribute('aria-label') || x.getAttribute('title') || x.textContent)); if (!b) return null; const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
    if (sif) { await page.mouse.click(sif.x, sif.y); await sleep(1000); }
    const shown = await P(`P.shell.filter((c) => c.at >= ${showAt}).map((c) => ({ fn: c.fn, p: String(c.p).split(/[\\/]/).pop() }))`);
    put('a finished download offers Show in Folder', shown.some((c) => c.fn === 'showItemInFolder' && c.p === 'report-small.txt'), { control: !!sif, shellCalls: shown });
    await page.locator('[data-px-id="activitybar.explorer-container"]').first().click().catch(() => {});
  });
  await closeEditors(() => true);

  // ═══ PDFs ═══
  await step('PDFs', ['a PDF link opens in a viewer, not as a download'], 40000, async (put) => {
    const t = await openPage(`${A}/pdflink`);
    const at = Date.now();
    const eds0 = (await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IEditorService' }).getOpenEditors().map((e) => e.typeId)));
    await clickEl(t.wcId, '#pdf');
    await sleep(3500);
    const dls = (await itemsSince(at)).filter((x) => /doc\.pdf/.test(x.filename) || /doc\.pdf/.test(x.url));
    const vs = await views();
    const pdfView = vs.find((v) => v.url.includes('/doc.pdf'));
    const contentType = pdfView ? await js(pdfView.webContentsId, 'document.contentType').catch((e) => e.message) : null;
    const eds1 = (await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IEditorService' }).getOpenEditors().map((e) => e.typeId)));
    const pdfEditor = eds1.filter((x) => /pdf/i.test(x)).length > eds0.filter((x) => /pdf/i.test(x)).length;
    const inViewer = (!!pdfView && contentType === 'application/pdf') || pdfEditor;
    await shot('pdf');
    put('a PDF link opens in a viewer, not as a download', inViewer && dls.length === 0, { viewShowsPdf: !!pdfView, contentType, pdfEditorOpened: pdfEditor, downloads: dls });
  });
  await closeEditors(() => true);

  // ═══ Find ═══
  await step('Find', ['find shows "n of m"', 'Enter goes to the next match', 'Shift+Enter goes to the previous match', 'Esc closes find'], 40000, async (put) => {
    const t = await openPage(`${A}/find`);
    await run('browser.find');
    await sleep(500);
    const fi = page.locator('.br-pane:visible input[aria-label="Find in page"]');
    await fi.click(); await page.keyboard.type('needle'); await sleep(800);
    const count = () => page.evaluate(() => { const p = [...document.querySelectorAll('.br-pane')].find((x) => x.offsetParent !== null); const m = (p ? p.innerText : '').match(/(\d+) of (\d+)/); return m ? m[0] : null; });
    const c0 = await count();
    put('find shows "n of m"', c0 === '1 of 3', { shown: c0 });
    await page.keyboard.press('Enter'); await sleep(600); const c1 = await count();
    put('Enter goes to the next match', c1 === '2 of 3', { shown: c1 });
    await page.keyboard.press('Shift+Enter'); await sleep(600); const c2 = await count();
    put('Shift+Enter goes to the previous match', c2 === '1 of 3', { shown: c2 });
    await page.keyboard.press('Escape'); await sleep(500);
    const open = await fi.isVisible().catch(() => false);
    put('Esc closes find', !open, { stillOpen: open });
    void t;
  });
  await closeEditors(() => true);

  // ═══ Print, view source, DevTools ═══
  await step('Print', ['Ctrl+P shows a print preview'], 5000, async (_put, skip) => { skip('Ctrl+P shows a print preview', 'the real print dialog and its preview need a desktop print system; the Keyboard line checks that Ctrl+P asks the page to print (wc.print, stubbed)'); });
  await step('View source', ['a view-source: address shows the page source'], 30000, async (put) => {
    const t = await openPage(`${A}/tab1`);
    await page.locator('.br-pane:visible .br-address').click();
    await page.keyboard.press('Control+A'); await page.keyboard.type(`view-source:${A}/menu`); await page.keyboard.press('Enter');
    const shown = await waitFor(() => sourceShown(), 6000);
    put('a view-source: address shows the page source', !!shown, { shown: shown || null, thisTab: await urlOf(t.wcId) });
  });
  await closeEditors(() => true);

  // ═══ Spellcheck and passwords ═══
  await step('Spellcheck', ['spellcheck is on in page text fields'], 40000, async (put, skip) => {
    const t = await openPage(`${A}/menu`);
    const ctl = await spellControl();
    const mine = await spellSample(t.wcId);
    if (!ctl || ctl.spellcheckEnabled !== true) skip('spellcheck is on in page text fields', `a control window with spellcheck on also reports no spellcheck here (${short(ctl)}; dictionary events ${short(await P('P.spell'))}): no dictionary in this environment`);
    else put('spellcheck is on in page text fields', !!mine && mine.spellcheckEnabled === true, { pageView: mine, control: ctl });
  });
  // His decision (the work board, browser-passwords: no): the Browser keeps no passwords. What is checked is that
  // it keeps to that: nothing offered after a sign-in, nothing filled in on the next visit.
  await step('Passwords', ['after a sign-in form, the browser does not offer to save the password (his decision)', 'on the next visit nothing is filled in (his decision)', 'saving a password on a real site'], 50000, async (put, skip) => {
    await closeEditors(() => true);
    const t = await openPage(`${A}/login`);
    await clickEl(t.wcId, '#u'); await typeText(t.wcId, 'probe-user');
    await clickEl(t.wcId, '#p'); await typeText(t.wcId, 'probe-secret-1');
    await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'INotificationService' })?.clearHistory?.());
    await clickEl(t.wcId, '#s');
    await waitLoaded(t.wcId, '/welcome', 6000); await sleep(2500);
    const offered = await page.evaluate(() => { const re = /(save|remember).{0,30}password|password.{0,30}(save|remember)/i; const msgs = (window.__parallx_workbench__._services.get({ id: 'INotificationService' })?.history ?? []).map((n) => n.message); const onScreen = [...document.querySelectorAll('body *')].some((el) => el.offsetParent !== null && el.children.length === 0 && re.test(el.textContent || '')); return { messages: msgs.filter((m) => re.test(m)), onScreen }; });
    await shot('after-sign-in');
    put('after a sign-in form, the browser does not offer to save the password (his decision)', offered.messages.length === 0 && !offered.onScreen, offered);
    const t2 = await openPage(`${A}/login`);
    await sleep(2000);
    const filled = await js(t2.wcId, 'JSON.stringify({ u: document.querySelector("#u").value, p: document.querySelector("#p").value.length })');
    put('on the next visit nothing is filled in (his decision)', JSON.parse(filled).u === '' && JSON.parse(filled).p === 0, { fields: filled });
    skip('saving a password on a real site', 'needs a real site and the internet; the local sign-in form above stands in');
  });
  await closeEditors(() => true);

  // ═══ Fullscreen and media ═══
  await step('Fullscreen', ['a page can go full screen', 'Esc leaves page full screen'], 40000, async (put) => {
    // A request for full screen is first asked where it should go (a menu over the page; browser-fullscreen-acceptance.mjs
    // covers it and each choice). Here the setting says In the Pane, so the request goes there with no question.
    const fsSetting = (value) => page.evaluate(async (value) => { await window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }).getConfiguration('browser').update('fullScreen', value); }, value);
    await fsSetting('pane');
    await sleep(400);
    const t = await openPage(`${A}/fullscreen`);
    await clickEl(t.wcId, '#fs');
    const on = await waitFor(async () => (await js(t.wcId, '!!document.fullscreenElement')) === true, 4000);
    put('a page can go full screen', !!on, { fullscreenElement: !!on });
    await sleep(500);
    await focusPage(t.wcId); await key(t.wcId, 'Escape');
    const off = await waitFor(async () => (await js(t.wcId, '!!document.fullscreenElement')) === false, 3000);
    put('Esc leaves page full screen', !!on && !!off, { leftFullscreen: !!off });
    await js(t.wcId, 'document.fullscreenElement && document.exitFullscreen().catch(() => {}); true').catch(() => {});
    await fsSetting('ask');
  });
  await step('Media', ['picture-in-picture'], 5000, async (_put, skip) => { skip('picture-in-picture', 'opens a separate always-on-top window from the OS compositor; not observable under a virtual display here'); });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  line('Probe', 'the probe ran to the end', 'FAIL', String(err && err.message || err));
} finally {
  if (app && exited === null) await within(20000, 'close', app.close()).catch(() => {});
  srv.close();
}

/**
 * Chromium says in the context-menu event whether the field under the pointer
 * is spellchecked, and offers suggestions for a misspelled word. A control
 * window with spellcheck on must do so first: without a dictionary (Linux
 * downloads it from the internet) it does not for any field, and then a
 * reading from the app's page means nothing.
 */
async function spellSample(wcId) {
  const c = await centre(wcId, '#ed');
  const n = await P('P.ctx.length');
  await focusPage(wcId); await mouse(wcId, c.x, c.y, 'right');
  await waitFor(async () => (await P('P.ctx.length')) > n, 3000);
  await closeMenu();
  return P(`(() => { const c = P.ctx.filter((x) => x.id === ${wcId}).pop(); return c ? { isEditable: c.isEditable, spellcheckEnabled: c.spellcheckEnabled, misspelledWord: c.misspelledWord, suggestions: c.suggestions } : null; })()`);
}
async function spellControl() {
  if (_spellControl !== undefined) return _spellControl;
  const id = await app.evaluate(async ({ BrowserWindow }, url) => { const w = new BrowserWindow({ show: false, x: 0, y: 0, width: 500, height: 500, webPreferences: { spellcheck: true, sandbox: true } }); globalThis.__probeControl = w; await w.loadURL(url); await w.webContents.executeJavaScript('document.querySelector("#ed").value = "Ths speling is wrng "; document.querySelector("#ed").focus(); true'); return w.webContents.id; }, `${A}/menu`);
  await sleep(1500);
  try { _spellControl = await spellSample(id); } finally { await app.evaluate(() => { globalThis.__probeControl.destroy(); }).catch(() => {}); await sleep(500); }
  return _spellControl;
}

/** Is the source of /menu (its HTML comment, which no rendered page shows) on screen, in a page view or the app window? */
async function sourceShown() {
  for (const v of await views()) {
    if (/^view-source:/.test(v.url)) return { view: v.url };
    const t = await js(v.webContentsId, 'document.body ? document.body.innerText : ""').catch(() => '');
    if (typeof t === 'string' && t.includes('probe-source-marker')) return { viewText: v.url };
  }
  return (await visibleText('probe-source-marker')) ? { appWindow: true } : null;
}

// ── Report ──
const count = (s) => results.filter((r) => r.status === s).length;
const summary = { passed: count('ok'), failed: count('FAIL'), notRun: count('NOT RUN') };
console.log(`\n[probe] ${summary.passed} passed, ${summary.failed} failed, ${summary.notRun} not run`);
if (errors.length) { console.log(`[probe] page errors: ${errors.length}`); for (const e of errors.slice(0, 5)) console.log('  ' + e); }
await fs.writeFile(path.join(root, 'report.json'), JSON.stringify({ when: new Date().toISOString(), fixtures: { A, B }, summary, results, pageErrors: errors.slice(0, 20) }, null, 2));
console.log(`[probe] report: ${path.join(root, 'report.json')}`);
console.log(`[probe] shots: ${shots}  flash frames: ${framesDir}`);
process.exitCode = summary.failed ? 1 : 0;
