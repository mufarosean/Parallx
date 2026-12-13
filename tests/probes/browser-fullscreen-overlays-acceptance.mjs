// browser-fullscreen-overlays-acceptance.mjs: @acceptance for "overlays seen while a page is in full screen".
//
// Written from the request before the piece is built, by its verifier; the builder does not edit it.
// The request (docs/master-list/browser.md, "In full screen a toast or the palette opens behind the
// page and cannot be seen"): with a Browser page in full screen (In the Pane, Parallx Window, Full
// Screen), the command palette, a toast and the Browser's shield panel must be seen and usable, and
// the page must be shown again, at its right place with nothing over it, when each closes. Outside
// full screen they already are, and that must stay so.
//
// "Seen" is read from the window's stacking: the thing's rectangle, in whichever document of the
// Parallx window draws it, with no native view above it at its centre and corners (a hidden window's
// capture leaves child views out, so pixels cannot say). Input is real: keys go to the document that
// has the keyboard, clicks to whatever is on top at the point. The fixture page is served here.
// Full Screen (the OS kind) shows a hidden window on Windows: there it runs only with
// PARALLX_PROBE_FULLSCREEN=1, after his yes. PARALLX_SHOW_WINDOW is never set.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/browser-fullscreen-overlays-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'browser-fs-overlays-'));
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
const OS_FULLSCREEN = process.platform === 'linux' || process.env.PARALLX_PROBE_FULLSCREEN === '1';

const problems = []; const notRun = []; const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (v) => { let s; try { s = JSON.stringify(v); } catch { s = String(v); } return s && s.length > 500 ? s.slice(0, 500) + '…' : s; };
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${short(got)}`}`); if (!ok) problems.push(name); return ok; };
const skip = (name, why) => { console.log(` NOT RUN ${name}: ${why}`); notRun.push(`${name} (${why})`); };
async function waitFor(fn, ms = 6000, every = 150) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => undefined); if (v) return v; await sleep(every); } return v; }

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Fixture</title></head><body style="margin:0;background:#fff;font:16px sans-serif">
<button id="fs" style="position:fixed;left:16px;top:16px;width:200px;height:44px">Go full screen</button>
<div id="box" style="position:fixed;left:16px;top:80px;width:480px;height:270px;background:#246">Fixture page</div>
<script>document.getElementById('fs').onclick = () => document.getElementById('box').requestFullscreen().catch((e) => { window.__fsErr = String(e); });</script></body></html>`;
const srv = http.createServer((_q, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${srv.address().port}`;

let app; let page; let mainId; let mainWc; let pageWc; let mainZoom = 1;
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const wcDo = (id, fn, arg) => app.evaluate(({ webContents }, a) => { const w = webContents.fromId(a.id); if (!w || w.isDestroyed()) return null; return new Function('wc', 'arg', `return (${a.fn})(wc, arg)`)(w, a.arg); }, { id, fn, arg });
const pageJs = (code) => wcDo(pageWc, '(wc, code) => wc.executeJavaScript(code, true)', code);
const setSetting = (value) => page.evaluate(async (v) => { const c = window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }).getConfiguration('browser'); await c.update('fullScreen', v); return c.get('fullScreen'); }, value);

// Every web document drawn in the Parallx window, bottom to top: the workbench, then each native view.
const STACK = `const walk = (v, out) => { for (const c of (v.children || [])) { out.push(c); walk(c, out); } return out; };
  const stack = (w) => [{ wc: w.webContents, b: { x: 0, y: 0, width: 1e6, height: 1e6 } }, ...walk(w.contentView, []).filter((v) => v.webContents && !v.webContents.isDestroyed() && v.webContents.id !== w.webContents.id && (typeof v.getVisible !== 'function' || v.getVisible())).map((v) => ({ wc: v.webContents, b: v.getBounds() }))];`;
/** The page view: its rectangle in the window, the window's size and state, and which document is on top at the view's centre. */
const viewInfo = () => app.evaluate(({ BrowserWindow }, a) => {
  const w = BrowserWindow.fromId(a.mainId); const [cw, ch] = w.getContentSize();
  const s = new Function('w', `${a.STACK} return stack(w);`)(w);
  const me = s.find((k) => k.wc.id === a.pageWc);
  const info = { inMain: !!me, content: { x: 0, y: 0, width: cw, height: ch }, osFullScreen: w.isFullScreen(), shown: w.isVisible() };
  if (!me) return info;
  const c = { x: me.b.x + me.b.width / 2, y: me.b.y + me.b.height / 2 };
  const top = [...s].reverse().find((k) => c.x >= k.b.x && c.x < k.b.x + k.b.width && c.y >= k.b.y && c.y < k.b.y + k.b.height);
  return { ...info, bounds: me.b, topAtCentre: top ? top.wc.id : null };
}, { mainId, pageWc, STACK });

// What a person looks for, found in any document of the window but the web page's own.
const FIND = `(a) => {
  const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && (!e.checkVisibility || e.checkVisibility({ checkVisibilityCSS: true, opacityProperty: true })); };
  const box = (e) => { const r = e.getBoundingClientRect(); const c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { x: r.left, y: r.top, width: r.width, height: r.height, hit: !!c && (e.contains(c) || c.contains(e) && c.getBoundingClientRect().width <= r.width + 40) }; };
  const all = (sel) => [...document.querySelectorAll(sel)].filter(vis);
  if (a.kind === 'palette') { const el = all('input.command-palette-input, input[placeholder*="command" i], input[role=combobox]')[0]; const rows = all('.command-palette-item, [role=option]'); return el ? { main: box(el), row: rows[0] ? box(rows[0]) : null, value: el.value, focused: document.activeElement === el, rows: rows.slice(0, 3).map((r) => r.textContent.trim()) } : null; }
  if (a.kind === 'shieldButton') { const el = all('button, [role=button]').find((b) => /^shields?$/i.test((b.getAttribute('aria-label') || b.title || '').trim())); return el ? { main: box(el), disabled: !!el.disabled } : null; }
  if (a.kind === 'shield') { const el = all('[role=switch]').find((s) => /block trackers/i.test(s.getAttribute('aria-label') || s.textContent)); return el ? { main: box(el), on: el.getAttribute('aria-checked') } : null; }
  const msg = all('body *').filter((e) => e.textContent.includes(a.text) && ![...e.children].some((c) => c.textContent.includes(a.text)))[0];
  if (!msg) return null;
  let btn = null; for (let p = msg; p && !btn; p = p.parentElement) btn = [...p.querySelectorAll('button, [role=button]')].find((b) => vis(b) && b.textContent.trim() === a.action) || null;
  return { main: box(msg), button: btn ? box(btn) : null };
}`;
const locate = (a) => app.evaluate(async ({ BrowserWindow }, p) => {
  const w = BrowserWindow.fromId(p.mainId);
  for (const k of new Function('w', `${p.STACK} return stack(w);`)(w)) {
    if (k.wc.id === p.pageWc) continue;
    const r = await Promise.race([k.wc.executeJavaScript(`(${p.FIND})(${JSON.stringify(p.a)})`).catch(() => null), new Promise((res) => setTimeout(() => res(null), 3000))]);
    if (!r) continue;
    const z = k.wc.getZoomFactor(); const ox = k.b.width > 1e5 ? 0 : k.b.x; const oy = k.b.width > 1e5 ? 0 : k.b.y;
    for (const key of ['main', 'button', 'row']) if (r[key]) Object.assign(r[key], { x: ox + r[key].x * z, y: oy + r[key].y * z, width: r[key].width * z, height: r[key].height * z });
    return { ...r, wcId: k.wc.id };
  }
  return null;
}, { mainId, pageWc, STACK, FIND, a });
/** The document on top at window points: what a person sees there, and what a click there reaches. */
const topAt = (pts) => app.evaluate(({ BrowserWindow }, a) => {
  const s = new Function('w', `${a.STACK} return stack(w);`)(BrowserWindow.fromId(a.mainId)).reverse();
  return a.pts.map((p) => { const k = s.find((v) => p.x >= v.b.x && p.x < v.b.x + v.b.width && p.y >= v.b.y && p.y < v.b.y + v.b.height); return { wcId: k.wc.id, ox: k.b.width > 1e5 ? 0 : k.b.x, oy: k.b.width > 1e5 ? 0 : k.b.y, zoom: k.wc.getZoomFactor() }; });
}, { mainId, STACK, pts });
/** Seen: drawn by its document with nothing of that document over its centre, and no native view over its centre or corners. */
async function seen(found, key = 'main') {
  const r = found && found[key]; if (!r) return { ok: false, why: 'not found in any document of the window' };
  const i = Math.min(3, r.width / 4, r.height / 4);
  const pts = [[r.width / 2, r.height / 2], [i, i], [r.width - i, i], [i, r.height - i], [r.width - i, r.height - i]].map(([dx, dy]) => ({ x: r.x + dx, y: r.y + dy }));
  const tops = await topAt(pts);
  const under = tops.filter((t) => t.wcId !== found.wcId);
  if (under.length) return { ok: false, why: under.some((t) => t.wcId === pageWc) ? 'behind the page view' : 'behind another view', rect: r, coveredPoints: under.length, page: (await viewInfo()).bounds };
  return r.hit ? { ok: true } : { ok: false, why: 'covered inside its own document', rect: r };
}
/** Found and seen, given the time a person would give it (a picture of the page takes a moment to come up). */
async function look(a, key = 'main') { let f = null; let s = { ok: false }; for (const end = Date.now() + 3500; Date.now() < end && !s.ok; await sleep(200)) { f = await locate(a); s = await seen(f, key); } return { f, s }; }
const sendKeys = (wcId, keys, text) => app.evaluate(async ({ webContents }, a) => {
  const w = webContents.fromId(a.wcId); if (!w || w.isDestroyed()) return;
  for (const k of a.keys) { w.sendInputEvent({ type: 'keyDown', keyCode: k }); if (k === 'Return') w.sendInputEvent({ type: 'char', keyCode: '\r' }); await new Promise((r) => setTimeout(r, 40)); w.sendInputEvent({ type: 'keyUp', keyCode: k }); }
  for (const ch of a.text) { w.sendInputEvent({ type: 'char', keyCode: ch }); await new Promise((r) => setTimeout(r, 15)); }
}, { wcId, keys, text: text || '' });
/** The document that has the keyboard in the Parallx window (the page after a click in it, the workbench otherwise). */
const keyboardOwner = () => app.evaluate(({ webContents }, a) => { const f = webContents.getFocusedWebContents(); return f && !f.isDestroyed() && f.id === a.pageWc ? a.pageWc : (f && f.id !== a.mainWc && f.hostWebContents == null && f.getType() !== 'window' ? f.id : a.mainWc); }, { pageWc, mainWc });
const PW = { Return: 'Enter', Escape: 'Escape', F1: 'F1' };
async function press(key) { const o = await keyboardOwner(); if (o === mainWc) await page.keyboard.press(PW[key]); else await sendKeys(o, [key]); await sleep(250); return o; }
async function type(text) { const o = await keyboardOwner(); if (o === mainWc) await page.keyboard.type(text, { delay: 15 }); else await sendKeys(o, [], text); await sleep(350); return o; }
/** A real click at a window point: it goes to whatever is on top there. */
async function clickAt(p) {
  const [t] = await topAt([p]);
  if (t.wcId === mainWc) await page.mouse.click(p.x / mainZoom, p.y / mainZoom);
  else await app.evaluate(async ({ webContents }, a) => { const w = webContents.fromId(a.id); w.sendInputEvent({ type: 'mouseMove', x: a.x, y: a.y }); for (const ty of ['mouseDown', 'mouseUp']) { w.sendInputEvent({ type: ty, x: a.x, y: a.y, button: 'left', clickCount: 1 }); await new Promise((r) => setTimeout(r, 60)); } }, { id: t.wcId, x: Math.round((p.x - t.ox) / t.zoom), y: Math.round((p.y - t.oy) / t.zoom) });
  await sleep(300); return t.wcId;
}
const centre = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const near = (a, b, tol = 8) => !!a && !!b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= tol);
const inFs = () => pageJs('!!document.fullscreenElement');
const paneRect = () => page.evaluate((z) => { const e = [...document.querySelectorAll('.br-content')].find((c) => c.getBoundingClientRect().width > 0); const r = e.getBoundingClientRect(); return { x: r.left * z, y: r.top * z, width: r.width * z, height: r.height * z }; }, mainZoom);
/** The page is shown again: on top over its own area, at the rectangle its state asks for, with no picture left in its place. */
async function restored(mode, label, what) {
  const read = async () => {
    const fsNow = await inFs(); const vi = await viewInfo();
    const want = fsNow && (mode === 'window' || mode === 'screen') ? vi.content : await paneRect();
    const picture = await page.evaluate(() => [...document.querySelectorAll('.br-snapshot')].some((c) => !c.hidden && c.getBoundingClientRect().width > 0));
    return { ok: vi.inMain && near(vi.bounds, want) && vi.topAtCentre === pageWc && !picture, fullScreen: fsNow, bounds: vi.bounds, want, topIsPage: vi.topAtCentre === pageWc, picture };
  };
  let got = await read(); for (let i = 0; i < 12 && !got.ok; i++) { await sleep(200); got = await read(); }
  check(`${label}: after ${what} the page is shown again at its place, nothing over it`, got.ok, got);
}

async function enter(mode) {
  if (await inFs()) return true;
  await setSetting(mode);
  const b = JSON.parse(await pageJs('JSON.stringify(document.getElementById("fs").getBoundingClientRect())'));
  const z = await wcDo(pageWc, '(wc) => wc.getZoomFactor()'); const vi = await viewInfo();
  await clickAt({ x: vi.bounds.x + (b.x + b.width / 2) * z, y: vi.bounds.y + (b.y + b.height / 2) * z });
  await waitFor(inFs, 6000); await sleep(700);
  return inFs();
}
async function leave() { await pageJs('document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : null'); await waitFor(async () => !(await inFs()), 5000); await sleep(500); }
/** Whatever is still open is closed through the workbench, so one failure does not become the next check's. */
async function tidy() {
  for (let i = 0; i < 3 && await locate({ kind: 'palette' }); i++) { await page.keyboard.press('Escape'); await sleep(200); }
  await page.evaluate(() => { for (const b of document.querySelectorAll('.parallx-notification button')) b.click(); });
  if (await locate({ kind: 'shield' })) await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await sleep(300);
}
/** The person is in the page. F1 there first; if the page keeps it, F6 (the Browser's key out of the page, to its address bar) and then F1. */
const routes = new Set();
async function openPalette() {
  await sendKeys(pageWc, ['F1']);
  let pal = await waitFor(() => locate({ kind: 'palette' }), 1200);
  if (pal) { routes.add('F1 in the page'); return pal; }
  await sendKeys(pageWc, ['F6']);
  const out = await waitFor(() => page.evaluate(() => document.activeElement instanceof HTMLInputElement), 2500);
  await page.keyboard.press('F1');
  pal = await waitFor(() => locate({ kind: 'palette' }), 3000);
  if (pal) routes.add(out ? 'F6 then F1 (F1 in the page did nothing)' : 'F1 in the workbench (F1 and F6 in the page did nothing)');
  return pal;
}

async function scenario(mode) {
  const label = mode ? `full screen (${mode})` : 'outside full screen';
  const ready = async () => { await tidy(); if (mode) return enter(mode); const vi = await viewInfo(); await clickAt({ x: vi.bounds.x + vi.bounds.width - 40, y: vi.bounds.y + vi.bounds.height - 40 }); return true; };
  if (mode) { const ok = await enter(mode); const vi = await viewInfo(); if (!check(`${label}: the fixture page goes full screen on a real click`, ok && (mode === 'pane' ? near(vi.bounds, await paneRect()) : near(vi.bounds, vi.content)) && (mode !== 'screen' || vi.osFullScreen), { ok, vi, err: await pageJs('window.__fsErr || null') })) return; }

  // The command palette, from the keyboard: seen, takes typing, Escape closes it.
  await ready();
  let pal = await openPalette();
  check(`${label}: the command palette opens from the keyboard`, !!pal, pal);
  const opened = !!pal;
  let s; ({ f: pal, s } = await look({ kind: 'palette' })); check(`${label}: the palette's input is seen`, s.ok, s);
  await page.screenshot({ path: path.join(shots, `${mode || 'outside'}-palette.png`) }).catch(() => {});
  let owner = await type('Zoom In'); pal = await locate({ kind: 'palette' });
  check(`${label}: the palette takes typing from the keyboard`, !!pal && /zoom in/i.test(pal.value) && pal.rows.some((r) => /zoom in/i.test(r)), { typedInto: owner === pageWc ? 'the page' : owner === mainWc ? 'the workbench' : owner, palette: pal });
  ({ s } = await look({ kind: 'palette' }, 'row')); check(`${label}: the palette's list is seen (its first row)`, s.ok, s);
  await press('Escape');
  check(`${label}: Escape closes the palette`, opened && !!(await waitFor(async () => !(await locate({ kind: 'palette' })), 2000)), opened ? 'still open' : 'it never opened');
  await tidy(); await restored(mode, label, 'the palette is closed');

  // Again, and this time a command is run from it: the page's own zoom is read back from the main process.
  await ready();
  const zoom0 = await wcDo(pageWc, '(wc) => wc.getZoomFactor()');
  await openPalette(); ({ s } = await look({ kind: 'palette' }));
  await type('Zoom In'); const rowSeen = (await look({ kind: 'palette' }, 'row')).s; await press('Return'); await sleep(600);
  const zoom1 = await wcDo(pageWc, '(wc) => wc.getZoomFactor()');
  check(`${label}: a command chosen in the palette runs (opened a second time, seen, Enter on "Zoom In")`, s.ok && rowSeen.ok && zoom1 > zoom0, { seen: s, rowSeen, zoomBefore: zoom0, zoomAfter: zoom1 });
  await run('browser.zoomReset').catch(() => {});
  await tidy(); await restored(mode, label, 'a command is run from the palette');

  // A toast with an action: seen, and its button takes a real click.
  await ready();
  const text = `Probe toast ${mode || 'outside'}`;
  await page.evaluate((t) => { window.__toastPicked = 'pending'; window.__parallx_workbench__._services.get({ id: 'INotificationService' }).notify('information', t, [{ title: 'Probe Action' }], 'probe', 0).then((a) => { window.__toastPicked = a ? a.title : 'closed'; }); }, text);
  let toast; ({ f: toast, s } = await look({ kind: 'toast', text, action: 'Probe Action' })); check(`${label}: a toast is seen`, s.ok, s);
  const sb = await seen(toast, 'button');
  await page.screenshot({ path: path.join(shots, `${mode || 'outside'}-toast.png`) }).catch(() => {});
  const hit = toast && toast.button ? await clickAt(centre(toast.button)) : null;
  const picked = await waitFor(() => page.evaluate(() => (window.__toastPicked !== 'pending' ? window.__toastPicked : null)), 2500);
  check(`${label}: the toast's action button is seen and takes a click`, sb.ok && picked === 'Probe Action', { seen: sb, picked: picked || 'pending', clickWentTo: hit === pageWc ? 'the page' : hit === mainWc ? 'the workbench' : hit });
  await tidy(); await restored(mode, label, 'the toast is gone');

  // The shield panel: opened by its toolbar button where that is seen, else by a keyboard command if the Browser has one.
  await ready();
  const btn = await locate({ kind: 'shieldButton' }); const btnSeen = await seen(btn);
  const cmd = await page.evaluate(() => [...window.__parallx_workbench__._services.get({ id: 'ICommandService' }).getCommands().keys()].find((id) => /^browser\..*shield/i.test(id) && !/openShields|shieldsLog/i.test(id)) || null);
  if (!btnSeen.ok && !cmd) { skip(`${label}: the shield panel`, 'FINDING: no way to open it in this mode (its toolbar button is covered by the page and the Browser has no command for it)'); return; }
  if (btnSeen.ok) await clickAt(centre(btn.main)); else await run(cmd);
  let sh; ({ f: sh, s } = await look({ kind: 'shield' })); check(`${label}: the shield panel (opened by ${btnSeen.ok ? 'its toolbar button' : `the command ${cmd}`}) is seen`, s.ok, s);
  await page.screenshot({ path: path.join(shots, `${mode || 'outside'}-shield.png`) }).catch(() => {});
  const site = () => page.evaluate((u) => window.parallxElectron.browser.getSite(u).then((x) => x.settings.shields), `${ORIGIN}/`);
  const before = await site();
  const went = sh ? await clickAt(centre(sh.main)) : null;
  const after = await waitFor(async () => { const v = await site(); return v !== before ? { v } : null; }, 2500);
  check(`${label}: a switch in the shield panel takes a click (Block Trackers And Ads changes for the site)`, s.ok && !!after, { seen: s, before, after: after ? after.v : before, clickWentTo: went === pageWc ? 'the page' : went === mainWc ? 'the workbench' : went });
  await sleep(800); // the site's page reloads on a change
  await press('Escape');
  if (await locate({ kind: 'shield' })) { const vi = await viewInfo(); await clickAt({ x: vi.content.width - 30, y: vi.content.height - 60 }); }
  const gone = await waitFor(async () => !(await locate({ kind: 'shield' })), 2500);
  check(`${label}: the shield panel closes (Escape, else a click away from it)`, !!gone, 'still open');
  await restored(mode, label, 'the shield panel is closed');
}

try {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox'], cwd: repo, env, timeout: 90000 });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (r) => r.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  ({ mainId, mainWc } = await app.evaluate(({ BrowserWindow }, osFs) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1440, 900); if (!osFs) w.setFullScreenable(false); return { mainId: w.id, mainWc: w.webContents.id }; }, OS_FULLSCREEN));
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await sleep(1500);
  await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true));
  await page.waitForFunction(() => [...window.__parallx_workbench__._services.get({ id: 'ICommandService' }).getCommands().keys()].includes('browser.openUrl'), null, { timeout: 30000 });
  await sleep(1500);
  mainZoom = await waitFor(() => wcDo(mainWc, '(wc) => wc.getZoomFactor()'), 5000);
  await run('browser.openUrl', `${ORIGIN}/`);
  pageWc = await waitFor(() => app.evaluate(({ webContents }, o) => { const w = webContents.getAllWebContents().find((c) => !c.isDestroyed() && c.getURL().startsWith(o)); return w ? w.id : null; }, ORIGIN), 20000);
  await waitFor(async () => (await viewInfo()).inMain && (await pageJs('document.readyState')) === 'complete', 15000);
  await sleep(800);
  const v0 = await viewInfo();
  check('the fixture page is shown in its pane', v0.inMain && near(v0.bounds, await paneRect()) && v0.topAtCentre === pageWc, v0);
  check('the Parallx window is hidden for the whole run', !v0.shown, v0);

  await scenario(null);
  for (const mode of ['pane', 'window', 'screen']) {
    if (mode === 'screen' && !OS_FULLSCREEN) { skip('full screen (screen)', 'it shows the window on this system; run with PARALLX_PROBE_FULLSCREEN=1 after his yes'); continue; }
    await scenario(mode);
    await tidy(); await leave(); await setSetting('ask');
  }
  check('the page is back in its pane at the end', near((await viewInfo()).bounds, await paneRect()) && !(await inFs()), await viewInfo());
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await page.screenshot({ path: path.join(shots, 'stopped.png') }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
  srv.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
if (routes.size) console.log(`[probe] the palette was opened by: ${[...routes].join('; ')}`);
if (notRun.length) { console.log(`[probe] not run: ${notRun.length}`); for (const n of notRun) console.log('  ' + n); }
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
