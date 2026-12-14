// save-image-type-acceptance.mjs — @acceptance: the Browser's "Save Image As…" proposes the image's real
// type (from Content-Type, else from the first bytes): the dialog's default name carries the extension,
// its first filter includes it, and the saved bytes are the image's.
// Hidden app, local HTTP server. Real input: a right mouse press on each image in the page view and a left
// press on the menu row (webContents.sendInputEvent). Stubbed: dialog.showSaveDialog in main, which records
// its options and answers <outDir>/saves/<n>/<the proposed name>, as a person pressing Save would.
//
//   mkdir -p test-results && xvfb-run -a node tests/probes/save-image-type-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'save-image-type-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
const saveDir = path.join(root, 'saves');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
for (let i = 1; i <= 40; i++) await fs.mkdir(path.join(saveDir, String(i)), { recursive: true });
try { await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE; delete env.PARALLX_SHOW_WINDOW;

const problems = []; let ran = 0;
const short = (v) => { const s = JSON.stringify(v); return s && s.length > 500 ? s.slice(0, 500) + '…' : s; };
const check = (name, ok, got) => { ran++; console.log(`${ok ? '  ok ' : ' FAIL'} ${name}: ${short(got)}`); if (!ok) problems.push(name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 8000, every = 150) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => undefined); if (v) return v; await sleep(every); } return v; }

// ── Image bodies ──
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, rgb) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const BODY = {
  png: png(40, 40, [220, 40, 40]),
  png2: png(40, 40, [40, 160, 80]),
  webp: Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'),
  gif: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
  // Not decodable: the ftyp box of an AVIF file and an empty mdat. Enough to tell the type by its first bytes.
  avif: Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypavif'), Buffer.from([0, 0, 0, 0]), Buffer.from('avifmif1miaf'), Buffer.from([0, 0, 0, 8]), Buffer.from('mdat')]),
  jpeg: null, // encoded by Chromium (a canvas) after launch
};
const DATA_URL = `data:image/png;base64,${BODY.png2.toString('base64')}`;
// id, address, body, Content-Type (null: no such header), the extensions that are right
const CASES = [
  { n: '1', id: 'c1', url: '/photo/12345', body: 'png', type: 'image/png', ext: ['png'], what: 'PNG, no extension, image/png' },
  { n: '2', id: 'c2', url: '/img?id=7&format=auto', body: 'webp', type: 'image/webp', ext: ['webp'], what: 'WebP, query-string address, image/webp' },
  { n: '3', id: 'c3', url: '/media/av1-9981', body: 'avif', type: 'image/avif', ext: ['avif'], what: 'AVIF, no extension, image/avif' },
  { n: '4', id: 'c4', url: '/blob/77', body: 'jpeg', type: 'application/octet-stream', ext: ['jpg', 'jpeg'], what: 'JPEG bytes, application/octet-stream, no extension' },
  { n: '5', id: 'c5', url: '/raw/anim', body: 'gif', type: null, ext: ['gif'], what: 'GIF bytes, no Content-Type, no extension' },
  { n: '6', id: 'c6', url: '/cat.png', body: 'png', type: 'image/png', ext: ['png'], exact: 'cat.png', what: '/cat.png, image/png' },
  { n: '7', id: 'c7', url: '/pic.jpg', body: 'webp', type: 'image/webp', ext: ['webp'], what: '/pic.jpg serving image/webp' },
  { n: '9a', id: 'c9', url: null, body: 'png2', type: null, ext: ['png'], what: 'data:image/png;base64 image' },
];
const srv = http.createServer((req, res) => {
  if (req.url === '/gallery') {
    const imgs = CASES.map((c) => `<img id="${c.id}" src="${(c.url || DATA_URL).replace(/&/g, '&amp;')}" alt="${c.id}" width="60" height="60" style="display:block;margin:10px;background:#ccd">`).join('');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Gallery</title></head><body style="margin:0">${imgs}</body></html>`);
  }
  const c = CASES.find((x) => x.url === req.url);
  if (!c) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('none'); }
  res.writeHead(200, { ...(c.type ? { 'Content-Type': c.type } : {}), 'Content-Length': BODY[c.body].length, 'Cache-Control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : BODY[c.body]);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const A = `http://127.0.0.1:${srv.address().port}`;

// ── The app ──
let app; let page;
const P = (expr) => app.evaluate((_e, src) => new Function('P', `return (${src})`)(globalThis.__probe), expr);
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (r) => r.abort('connectionrefused'));
  page = await app.firstWindow();
  await app.evaluate(({ dialog, webContents, app: a, BrowserWindow }, saveDir) => {
    const P = globalThis.__probe = { dialogs: [], ctx: [] };
    BrowserWindow.getAllWindows()[0].setSize(1400, 900);
    const optsOf = (args) => [...args].reverse().find((x) => x && typeof x === 'object' && !x.webContents) || {}; // the options, not the window
    const answer = (opts) => { const name = String(opts.defaultPath || '').split(/[\\/]/).pop() || 'unnamed'; const p = `${saveDir}/${P.dialogs.length + 1}/${name}`; P.dialogs.push({ defaultPath: opts.defaultPath || null, name, filters: opts.filters ? JSON.parse(JSON.stringify(opts.filters)) : null, path: p }); return p; };
    dialog.showSaveDialog = async (...args) => ({ canceled: false, filePath: answer(optsOf(args)) });
    dialog.showSaveDialogSync = (...args) => answer(optsOf(args));
    const watch = (wc) => wc.on('context-menu', (_e, p) => P.ctx.push({ id: wc.id, mediaType: p.mediaType, srcURL: p.srcURL, hasImageContents: p.hasImageContents }));
    webContents.getAllWebContents().forEach(watch);
    a.on('web-contents-created', (_e, wc) => watch(wc));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    P.press = async (wcId, x, y, button) => {
      const wc = webContents.fromId(wcId);
      wc.sendInputEvent({ type: 'mouseMove', x, y }); await wait(30);
      wc.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: 1 }); await wait(40);
      wc.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: 1 });
      return true;
    };
    /** The visible menu row whose label matches, in any webContents but the page's: where it is, to press it. */
    P.menuRow = async (pageWcId, reSrc) => {
      const src = `(() => { const re = new RegExp(${JSON.stringify(reSrc)}, 'i'); const rows = [...document.querySelectorAll('[role="menuitem"], .context-menu-item')].filter((r) => r.getBoundingClientRect().width > 2);
        const row = rows.find((r) => re.test((r.textContent || '').replace(/\\s+/g, ' ').trim())); if (!row) return rows.length ? { rows: rows.map((r) => r.textContent.trim()) } : null;
        const b = row.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), label: row.textContent.trim(), rows: rows.map((r) => r.textContent.trim()) }; })()`;
      for (const wc of webContents.getAllWebContents()) {
        if (wc.id === pageWcId || wc.isDestroyed() || /^devtools:/.test(wc.getURL())) continue;
        const r = await Promise.race([wc.executeJavaScript(src, true).catch(() => null), wait(1500).then(() => null)]);
        if (r) return { wcId: wc.id, ...r };
      }
      return null;
    };
  }, saveDir);
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await sleep(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  for (let i = 0; i < 100; i++) { if (await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand?.('browser.openUrl') ?? true)) break; await sleep(100); }
  await sleep(1500);
  BODY.jpeg = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 40; const g = c.getContext('2d'); g.fillStyle = '#28c'; g.fillRect(0, 0, 40, 40); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; }), 'base64');
}
const js = (wcId, code) => app.evaluate(({ webContents }, a) => webContents.fromId(a.id).mainFrame.executeJavaScript(a.code, true), { id: wcId, code });
async function closeMenu() { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape').catch(() => {}); await sleep(150); } }

/** Right-click the image, press "Save Image As…", and return what the dialog was given and what was saved. */
async function saveImage(wcId, c, { waitForFile = true } = {}) {
  const at = await js(wcId, `(() => { const e = document.getElementById(${JSON.stringify(c.id)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  await sleep(200);
  const ctxBefore = await P('P.ctx.length'); const dlgBefore = await P('P.dialogs.length');
  await P(`P.press(${wcId}, ${at.x}, ${at.y}, 'right')`);
  const ctx = await waitFor(() => P(`P.ctx[${ctxBefore}] || null`), 4000);
  const row = await waitFor(async () => { const r = await P(`P.menuRow(${wcId}, '^save image as')`); return r && r.x !== undefined ? r : null; }, 4000);
  if (!row) { const seen = await P(`P.menuRow(${wcId}, '^save image as')`); await closeMenu(); return { ctx, menu: seen, noRow: true }; }
  if (c.shot) await page.screenshot({ path: path.join(shots, c.shot) }).catch(() => {});
  await P(`P.press(${row.wcId}, ${row.x}, ${row.y}, 'left')`);
  const dialog = await waitFor(() => P(`P.dialogs[${dlgBefore}] || null`), 10000);
  if (!dialog) { await closeMenu(); return { ctx, row: row.label, noDialog: true }; }
  const out = { ctx, row: row.label, dialog };
  if (waitForFile) Object.assign(out, await fileOf(dialog));
  return out;
}
async function fileOf(dialog) {
  const bytes = await waitFor(async () => { const b = await fs.readFile(dialog.path); return b.length ? b : null; }, 8000, 200);
  await sleep(300); // a download still writing
  return { file: path.basename(dialog.path), bytes: bytes ? await fs.readFile(dialog.path) : null };
}
const extOf = (name) => { const m = /\.([A-Za-z0-9]+)$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };
const filterExts = (d) => (d && Array.isArray(d.filters) && d.filters[0] && Array.isArray(d.filters[0].extensions) ? d.filters[0].extensions.map((e) => String(e).toLowerCase().replace(/^\./, '')) : null);
function report(c, r, label = `${c.n}. ${c.what}`) {
  const got = { imageUnderPointer: r.ctx ? r.ctx.mediaType : null, row: r.row || null, defaultName: r.dialog ? r.dialog.name : null, filters: r.dialog ? r.dialog.filters : null };
  if (r.noRow) got.menu = r.menu; if (r.noDialog) got.noDialog = true;
  const name = r.dialog ? r.dialog.name : ''; const fx = filterExts(r.dialog);
  check(`${label}: default name ${c.exact ? `is ${c.exact}` : `ends .${c.ext.join(' or .')}`}`, !!r.dialog && (c.exact ? name === c.exact : c.ext.includes(extOf(name))), got);
  check(`${label}: first filter includes ${c.ext.join(' or ')}`, !!fx && c.ext.some((e) => fx.includes(e)), got);
  if ('bytes' in r) {
    const same = !!r.bytes && r.bytes.equals(BODY[c.body]);
    check(`${label}: saved file has the extension and the served bytes`, same && c.ext.includes(extOf(r.file)), { file: r.file, size: r.bytes ? r.bytes.length : null, served: BODY[c.body].length, sameBytes: same });
  }
}

try {
  await launch();
  const before = new Set((await page.evaluate(() => window.parallxElectron.browser.view('list', null))).map((v) => v.tabId));
  await run('browser.openUrl', `${A}/gallery`);
  const view = await waitFor(async () => (await page.evaluate(() => window.parallxElectron.browser.view('list', null))).find((v) => !before.has(v.tabId) && v.kind === 'user') || null, 15000);
  if (!view) throw new Error('no Browser tab opened');
  const wcId = view.webContentsId;
  await waitFor(() => js(wcId, `location.pathname === '/gallery' && document.readyState === 'complete' && [...document.images].every((i) => i.complete)`), 15000);
  await sleep(800);
  const decoded = await js(wcId, `Object.fromEntries([...document.images].map((i) => [i.id, i.naturalWidth > 0]))`);
  console.log(`[probe] images the page decoded: ${JSON.stringify(decoded)}`);

  CASES[0].shot = 'image-menu.png';
  for (const c of CASES) report(c, await saveImage(wcId, c));

  // 9b. Twice in a row, different types, the second begun before the first file is looked at.
  const [w, g] = [CASES[1], CASES[4]];
  const first = await saveImage(wcId, w, { waitForFile: false });
  const second = await saveImage(wcId, g, { waitForFile: false });
  if (first.dialog) Object.assign(first, await fileOf(first.dialog));
  if (second.dialog) Object.assign(second, await fileOf(second.dialog));
  report(w, first, '9b. twice in a row, first (WebP)');
  report(g, second, '9b. twice in a row, second (GIF)');
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await page.screenshot({ path: path.join(shots, 'stopped.png') }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
  srv.close();
}
console.log(`\n[probe] ${ran} checks, ${problems.length} problems${problems.length ? ':\n  ' + problems.join('\n  ') : ''}`);
console.log(`[probe] output: ${root}`);
process.exit(problems.length ? 1 : 0);
