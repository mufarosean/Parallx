// browser-keys-focus-probe.mjs — what the Browser does with the keyboard's focus and keys:
// the zoom control by keyboard, the window's keys while a web tab is open, keys a page
// takes itself, Ctrl+W in a split, and right-click then Escape.
//
// Boots the built app hidden with a new profile and workspace, serves its own pages,
// presses real keys (the window's through Playwright, the page view's through
// webContents.sendInputEvent) and reads the result back from the app.
//
//   node scripts/build.mjs && xvfb-run -a -s "-screen 0 1400x900x24" node tests/probes/browser-keys-focus-probe.mjs [outDir]
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext')).catch(() => {});
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.writeFile(path.join(workspace, 'note.md'), '# Note\n\nA note in group 1.\n');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;

// ── Pages ──
const rows = Array.from({ length: 60 }, (_, i) => `<p>Row ${i}</p>`).join('');
const editor = (label) => `<!doctype html><title>${label}</title><body style="margin:0;background:#fff"><div id="ed" contenteditable="true" style="width:300px;height:120px;border:1px solid #888">type here</div><script>window.__saves = 0; window.__keys = 0; document.getElementById('ed').addEventListener('keydown', (e) => { window.__keys++; if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); window.__saves++; } });</script></body>`;
const srv = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  res.writeHead(200, { 'content-type': 'text/html' });
  if (p === '/handler') res.end(editor('Handler'));
  else if (p === '/nohandler') res.end('<!doctype html><title>Plain editor</title><body style="margin:0;background:#fff"><div id="ed" contenteditable="true" style="width:300px;height:120px;border:1px solid #888">type here</div></body>');
  else if (p === '/frame') res.end('<!doctype html><title>Framed</title><body style="margin:0;background:#fff"><iframe id="f" src="/handler" style="width:400px;height:200px;border:0"></iframe><p>outside the frame</p></body>');
  else res.end(`<!doctype html><title>Plain ${p}</title><body style="background:#fff"><h1>Plain ${p}</h1><input id="q">${rows}</body>`);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const A = `http://127.0.0.1:${srv.address().port}`;

const problems = [];
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}: ${JSON.stringify(got)}`); if (!ok) problems.push(name); };
const seen = (name, got) => console.log(`  saw  ${name}: ${JSON.stringify(got)}`);

let app; let page;
/** One part of the probe: a part that stops is a problem, and the next still runs. */
async function section(name, fn) {
  try { await fn(); } catch (err) { console.log(` FAIL ${name} stopped: ${String(err?.message ?? err).split('\n')[0]}`); problems.push(`${name} stopped`); await page.keyboard.press('Escape').catch(() => {}); await closeAll().catch(() => {}); }
}
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ dialog, webContents }) => {
    const P = globalThis.__probe = { dialogs: [], prints: [] };
    dialog.showSaveDialog = async (...args) => { const o = args[args.length - 1] || {}; P.dialogs.push({ title: o.title || null, at: Date.now() }); return { canceled: true }; };
    const proto = Object.getPrototypeOf(webContents.getAllWebContents()[0]);
    proto.print = function (opts, cb) { P.prints.push({ id: this.id, at: Date.now() }); const f = typeof opts === 'function' ? opts : cb; if (typeof f === 'function') f(false, 'probe stub'); };
  });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setBounds({ x: 0, y: 0, width: 1400, height: 900 }); w.show(); w.focus(); });
  await sleep(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  await sleep(2500);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const P = (expr) => app.evaluate((_e, src) => new Function('P', `return (${src})`)(globalThis.__probe), expr);
const now = () => app.evaluate(() => Date.now());
const views = () => page.evaluate(() => window.parallxElectron.browser.view('list', null));
const wc = (id, fn, arg) => app.evaluate(({ webContents }, a) => { const w = webContents.fromId(a.id); if (!w || w.isDestroyed()) return { gone: true }; return new Function('wc', 'arg', `return (${a.fn})(wc, arg)`)(w, a.arg); }, { id, fn, arg });
const js = (id, code) => app.evaluate(({ webContents }, a) => webContents.fromId(a.id).mainFrame.executeJavaScript(a.code, true), { id, code });
const zoomOf = async (id) => Math.round((await wc(id, '(wc) => wc.getZoomFactor()')) * 100);
const input = (id, events) => app.evaluate(async ({ webContents }, a) => {
  const w = webContents.fromId(a.id);
  for (const e of a.events) { if (e.wait) { await new Promise((r) => setTimeout(r, e.wait)); continue; } if (!w || w.isDestroyed()) break; w.sendInputEvent(e); }
}, { id, events });
const pageKey = (id, keyCode, modifiers = []) => input(id, [{ type: 'keyDown', keyCode, modifiers }, { wait: 20 }, { type: 'keyUp', keyCode, modifiers }]);
const pageMouse = (id, x, y, button = 'left') => input(id, [{ type: 'mouseMove', x, y }, { wait: 30 }, { type: 'mouseDown', x, y, button, clickCount: 1 }, { wait: 40 }, { type: 'mouseUp', x, y, button, clickCount: 1 }]);
async function waitFor(fn, ms = 8000, every = 100) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => undefined); if (v) return v; await sleep(every); } return v; }
async function openPage(url) {
  const before = new Set((await views()).map((v) => v.tabId));
  await run('browser.openUrl', url);
  const v = await waitFor(async () => (await views()).find((x) => !before.has(x.tabId) && x.kind === 'user') || null, 10000);
  if (!v) throw new Error(`no tab opened for ${url}`);
  await waitFor(async () => { const r = await wc(v.webContentsId, '(wc) => ({ url: wc.getURL(), loading: wc.isLoading() })'); return r.url === url && !r.loading; }, 10000);
  await sleep(800);
  return { tabId: v.tabId, wcId: v.webContentsId };
}
async function closeAll() {
  await page.evaluate(async () => { const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' }); for (const g of es._editorPart.groups) for (const e of [...g.model.editors]) await es.closeEditor(e, g.model.id, true).catch(() => {}); });
  await sleep(400);
}
/** Where the keyboard is in the window: the focused element, its name, the window area it is in. */
const focusAt = () => page.evaluate(() => {
  const a = document.activeElement;
  if (!a) return { tag: null };
  const part = a.closest('[data-part-id]');
  return { tag: a.tagName, name: a.getAttribute('aria-label') || a.getAttribute('title') || a.id || String(a.className).slice(0, 40), modal: !!a.closest('.ui-overlay, [role="dialog"]'), part: part ? part.getAttribute('data-part-id').replace('workbench.parts.', '') : null, inZoom: !!a.closest('.br-zoom'), disabled: !!a.disabled };
});
const zoomShown = () => page.evaluate(() => { const z = [...document.querySelectorAll('.br-zoom')].find((x) => x.closest('.br-pane, [class*="br-"]')?.offsetParent !== null) || document.querySelector('.br-zoom'); return z ? { hidden: z.hidden, onScreen: z.offsetParent !== null } : null; });
const zoomField = () => page.evaluate(() => { const z = [...document.querySelectorAll('.br-zoom input')].find((x) => x.offsetParent !== null); return z ? z.value : null; });
const quickOpen = () => page.evaluate(() => { const l = document.getElementById('quick-access-list'); return !!l && l.offsetParent !== null; });
const editors = () => page.evaluate(() => { const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' }); return es._editorPart.groups.map((g) => g.model.editors.map((e) => e.typeId === 'browser.page' ? 'web' : (e.name || e.id))); });
const viewState = (id) => app.evaluate(({ BrowserWindow, webContents }, id) => {
  const w = BrowserWindow.getAllWindows()[0];
  const v = w.contentView.children.find((x) => x.webContents && x.webContents.id === id);
  const b = v ? v.getBounds() : null;
  return { attached: !!v, visible: v ? (typeof v.getVisible === 'function' ? v.getVisible() : null) : false, w: b ? b.width : 0, h: b ? b.height : 0, destroyed: !webContents.fromId(id) };
}, id);

try {
  await launch();

  // ── 1. The zoom control by keyboard ──
  console.log('\n[1] Zoom control by keyboard');
  await section('[1]', async () => {
  {
    const t = await openPage(`${A}/zoom`);
    await run('browser.zoom'); await sleep(400);
    seen('after browser.zoom, focus', await focusAt());
    await page.keyboard.press('Shift+Tab'); await sleep(150);
    const onOut = await focusAt();
    check('Shift+Tab from the percent reaches Zoom Out', onOut.name === 'Zoom Out', onOut);
    const trail = [];
    for (let i = 0; i < 14; i++) {
      const before = await zoomOf(t.wcId);
      if (before <= 25) break;
      const f0 = await focusAt();
      if (f0.name !== 'Zoom Out') { await page.keyboard.press('Shift+Tab'); await sleep(100); }
      await page.keyboard.press('Enter'); await sleep(350);
      const f = await focusAt();
      trail.push({ zoom: await zoomOf(t.wcId), focus: f.tag === 'BODY' ? 'BODY' : f.name });
    }
    seen('Enter on Zoom Out, each press', trail);
    const atMin = await focusAt();
    check('zoom reached 25% by Enter on Zoom Out', (await zoomOf(t.wcId)) === 25, await zoomOf(t.wcId));
    check('at 25% the focus is not on BODY and is in the zoom control', atMin.tag !== 'BODY' && atMin.inZoom, atMin);
    check('focus was never on BODY on the way down', !trail.some((x) => x.focus === 'BODY'), trail.filter((x) => x.focus === 'BODY'));
    check('at 25% the percent field reads 25%', (await zoomField()) === '25%', { field: await zoomField(), pageZoom: await zoomOf(t.wcId) });
    await page.screenshot({ path: path.join(shots, '1-zoom-25.png') });
    // The other end: Zoom In by Enter up to the top step.
    const up = [];
    for (let i = 0; i < 20; i++) {
      let f0 = await focusAt();
      for (let k = 0; k < 4 && f0.name !== 'Zoom In'; k++) { await page.keyboard.press(f0.name === 'Reset Zoom' ? 'Shift+Tab' : 'Tab'); await sleep(100); f0 = await focusAt(); }
      if (f0.name !== 'Zoom In' || f0.disabled) break;
      const before = await zoomOf(t.wcId);
      await page.keyboard.press('Enter'); await sleep(350);
      const f = await focusAt();
      const z = await zoomOf(t.wcId);
      up.push({ zoom: z, focus: f.tag === 'BODY' ? 'BODY' : f.name });
      if (z === before) break;
    }
    seen('Enter on Zoom In, each press', up);
    const atMax = await focusAt();
    check('at the top step the focus is not on BODY and is in the zoom control', atMax.tag !== 'BODY' && atMax.inZoom, { ...atMax, zoom: await zoomOf(t.wcId) });
    check('at the top step the percent field reads what the page is at', (await zoomField()) === `${await zoomOf(t.wcId)}%`, { field: await zoomField(), pageZoom: await zoomOf(t.wcId) });
    check('focus was never on BODY on the way up', !up.some((x) => x.focus === 'BODY'), up.filter((x) => x.focus === 'BODY'));
    // Reset from 150% by keyboard.
    let f = await focusAt();
    for (let k = 0; k < 4 && f.name !== 'Zoom percent'; k++) { await page.keyboard.press('Shift+Tab'); await sleep(100); f = await focusAt(); }
    await page.keyboard.press('Control+a'); await page.keyboard.type('150'); await page.keyboard.press('Enter'); await sleep(500);
    check('typing 150 and Enter in the percent sets 150%', (await zoomOf(t.wcId)) === 150, await zoomOf(t.wcId));
    await page.keyboard.press('Tab'); await sleep(100); await page.keyboard.press('Tab'); await sleep(100);
    const onReset = await focusAt();
    check('Tab, Tab from the percent reaches Reset Zoom', onReset.name === 'Reset Zoom', onReset);
    await page.keyboard.press('Enter'); await sleep(500);
    const afterReset = await focusAt();
    const shownAfterReset = await zoomShown();
    check('after Reset the percent field reads 100%', (await zoomField()) === '100%', { field: await zoomField(), pageZoom: await zoomOf(t.wcId) });
    check('Reset Zoom by Enter gives 100%', (await zoomOf(t.wcId)) === 100, await zoomOf(t.wcId));
    check('after Reset the focus is not on BODY and is in the zoom control', afterReset.tag !== 'BODY' && afterReset.inZoom, afterReset);
    check('the control is still shown while the focus is in it', shownAfterReset && shownAfterReset.hidden === false, shownAfterReset);
    await page.screenshot({ path: path.join(shots, '1-zoom-reset.png') });
    let left = await focusAt();
    for (let k = 0; k < 4 && left.inZoom; k++) { await page.keyboard.press('Tab'); await sleep(400); left = await focusAt(); }
    const shownLeft = await zoomShown();
    check('once Tab has taken the focus out at 100%, the control hides', shownLeft && shownLeft.hidden === true && !left.inZoom, { focus: left, control: shownLeft });
    check('after leaving, the focus is not on BODY', left.tag !== 'BODY', left);
    // Again, leaving by Escape.
    await run('browser.zoom'); await sleep(300);
    const reopened = await zoomShown();
    await page.keyboard.press('Escape'); await sleep(400);
    const esc = await focusAt();
    seen('opened again at 100%, then Escape', { shownWhenOpened: reopened, focusAfterEscape: esc, control: await zoomShown() });
    check('after Escape the focus is not on BODY', esc.tag !== 'BODY', esc);
    await page.screenshot({ path: path.join(shots, '1-zoom-left.png') });
    await closeAll();
  }
  });

  // ── 2. The window's keys with a web tab open ──
  console.log('\n[2] F6, Ctrl+P, Ctrl+S with a web tab open');
  await section('[2]', async () => {
  {
    const t = await openPage(`${A}/keys`);
    await run('workbench.action.focusSideBar').catch(() => {});
    const sb = await page.evaluate(() => { const s = document.querySelector('[data-part-id="workbench.parts.sidebar"]'); if (!s || s.offsetParent === null) return null; const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height - 30, w: r.width }; });
    await sleep(200);
    let f = await focusAt();
    if (f.part !== 'sidebar') { await page.evaluate(() => { const s = document.querySelector('[data-part-id="workbench.parts.sidebar"]'); const c = s && (s.querySelector('button, [tabindex]') || s); if (c) { if (!c.hasAttribute('tabindex') && c.tagName !== 'BUTTON') c.tabIndex = -1; c.focus(); } }); f = await focusAt(); }
    check('DOM focus is in the sidebar to start', f.part === 'sidebar', { focus: f, sidebar: sb });
    // a. The editor area has not had the focus since this tab opened.
    const cold = [];
    for (let i = 0; i < 6; i++) { await page.keyboard.press('F6'); await sleep(350); const x = await focusAt(); cold.push(x.part || x.tag); }
    check('F6 from the sidebar moves on when nothing in the editor area was focused before', new Set(cold).size >= 2 && cold[0] !== 'sidebar', cold);
    // b. After the person has been in the tab's address bar.
    const a0 = await page.evaluate(() => { const a = [...document.querySelectorAll('input')].find((x) => x.offsetParent !== null && x.getAttribute('aria-label') === 'Address'); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (a0) await page.mouse.click(a0.x, a0.y);
    await sleep(200);
    await run('workbench.action.focusSideBar'); await sleep(200);
    const stops = [];
    for (let i = 0; i < 8; i++) { await page.keyboard.press('F6'); await sleep(350); const x = await focusAt(); stops.push(`${x.part || x.tag}:${x.name}`.slice(0, 40)); }
    seen('after a click in the address bar: F6 pressed 8 times from the sidebar, where the focus is after each', stops);
    const areas = stops.map((x) => x.split(':')[0]);
    check('F6 moves between areas (it leaves the sidebar and comes back round)', new Set(areas).size >= 4 && areas[0] !== 'sidebar' && areas.includes('sidebar'), areas);
    check('F6 reaches the editor and the status bar', areas.includes('editor') && areas.includes('statusbar'), areas);
    check('F6 did not open the address bar from outside the editor area (focus only lands there on the editor stop)', stops.filter((x) => /Address/.test(x)).every((x) => x.startsWith('editor:')), stops);
    const back = [];
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Shift+F6'); await sleep(350); const x = await focusAt(); back.push(x.part || x.tag); }
    seen('Shift+F6 three times', back);
    // Back to the sidebar, then Ctrl+P.
    for (let i = 0; i < 8 && (await focusAt()).part !== 'sidebar'; i++) { await page.keyboard.press('F6'); await sleep(300); }
    const pre = await focusAt();
    const at0 = await now();
    await page.keyboard.press('Control+p'); await sleep(700);
    const qo = await quickOpen();
    const printed0 = await P(`P.prints.filter((p) => p.at >= ${at0}).length`);
    check('Ctrl+P with the focus in the sidebar opens quick open (and does not print)', qo && printed0 === 0, { focusBefore: pre.part, quickOpen: qo, printCalls: printed0 });
    await page.screenshot({ path: path.join(shots, '2-quick-open.png') });
    await page.keyboard.press('Escape'); await sleep(400);
    check('Escape closes quick open', !(await quickOpen()), await quickOpen());
    // The address bar.
    const addr = a0;
    if (addr) await page.mouse.click(addr.x, addr.y); else await run('browser.focusAddress');
    await sleep(300);
    const inAddr = await focusAt();
    seen('focus after clicking the address bar', inAddr);
    const at1 = await now();
    await page.keyboard.press('Control+p'); await sleep(900);
    const pr = await P(`P.prints.filter((p) => p.at >= ${at1})`);
    const qo2 = await quickOpen();
    check('Ctrl+P with the focus in the address bar prints the page', pr.length === 1 && pr[0].id === t.wcId && !qo2, { printCalls: pr.length, ofThisPage: pr[0]?.id === t.wcId, quickOpen: qo2 });
    if (qo2) { await page.keyboard.press('Escape'); await sleep(300); if (addr) await page.mouse.click(addr.x, addr.y); }
    const at2 = await now();
    await page.keyboard.press('Control+s'); await sleep(1200);
    const dl = await P(`P.dialogs.filter((d) => d.at >= ${at2})`);
    check('Ctrl+S with the focus in the address bar asks where to save the page', dl.length === 1 && /Save Page/.test(dl[0].title || ''), dl.map((d) => d.title));
    await closeAll();
  }
  });

  // ── 3. Keys the page may take first ──
  console.log('\n[3] Ctrl+S goes to the page first');
  await section('[3]', async () => {
  {
    const edCentre = { x: 150, y: 60 };
    // a. The page handles Ctrl+S itself.
    let t = await openPage(`${A}/handler`);
    await wc(t.wcId, '(wc) => { wc.focus(); return true; }');
    await pageMouse(t.wcId, edCentre.x, edCentre.y); await sleep(300);
    let at = await now();
    await pageKey(t.wcId, 'S', ['control']); await sleep(1500);
    let dl = await P(`P.dialogs.filter((d) => d.at >= ${at}).map((d) => ({ title: d.title, afterMs: d.at - ${at} }))`);
    let st = await js(t.wcId, '({ saves: window.__saves, keys: window.__keys, focus: document.activeElement && document.activeElement.id })');
    check('page with a handler: its handler ran and no save dialog opened', st.saves === 1 && dl.length === 0, { page: st, dialogs: dl });
    // Twice in a row.
    at = await now();
    await pageKey(t.wcId, 'S', ['control']); await sleep(300); await pageKey(t.wcId, 'S', ['control']); await sleep(1500);
    dl = await P(`P.dialogs.filter((d) => d.at >= ${at}).map((d) => ({ title: d.title, afterMs: d.at - ${at} }))`);
    st = await js(t.wcId, '({ saves: window.__saves })');
    check('twice more: handler ran each time, still no dialog', st.saves === 3 && dl.length === 0, { page: st, dialogs: dl });
    await closeAll();
    // b. No handler.
    t = await openPage(`${A}/nohandler`);
    await wc(t.wcId, '(wc) => { wc.focus(); return true; }');
    await pageMouse(t.wcId, edCentre.x, edCentre.y); await sleep(300);
    at = await now();
    await pageKey(t.wcId, 'S', ['control']); await sleep(1500);
    dl = await P(`P.dialogs.filter((d) => d.at >= ${at}).map((d) => ({ title: d.title, afterMs: d.at - ${at} }))`);
    check('page with no handler: Ctrl+S opens the save dialog, once', dl.length === 1 && /Save Page/.test(dl[0].title || ''), dl);
    await closeAll();
    // c. The handler lives in a same-origin iframe that has the focus.
    t = await openPage(`${A}/frame`);
    await sleep(600);
    await wc(t.wcId, '(wc) => { wc.focus(); return true; }');
    await pageMouse(t.wcId, edCentre.x, edCentre.y); await sleep(400);
    const fst0 = await js(t.wcId, '({ top: document.activeElement && document.activeElement.tagName, inner: (() => { const w = document.getElementById("f").contentWindow; return w.document.activeElement && w.document.activeElement.id; })() })');
    at = await now();
    await pageKey(t.wcId, 'S', ['control']); await sleep(2000);
    dl = await P(`P.dialogs.filter((d) => d.at >= ${at}).map((d) => ({ title: d.title, afterMs: d.at - ${at} }))`);
    st = await js(t.wcId, '(() => { const w = document.getElementById("f").contentWindow; return { saves: w.__saves, keys: w.__keys }; })()');
    seen('handler in a focused same-origin iframe', { focusBefore: fst0, frame: st, dialogs: dl });
    check('iframe handler: its handler ran and no save dialog opened', st.saves === 1 && dl.length === 0, { frame: st, dialogs: dl });
    await closeAll();
  }
  });

  // ── 4. Ctrl+W in a split ──
  console.log('\n[4] Split: a note in group 1, a web tab in group 2');
  await section('[4]', async () => {
  for (const how of ['wc.focus() only', 'a real click in the page']) {
    await closeAll();
    await run('file.openFile', path.join(workspace, 'note.md')).catch(async () => { await run('file.openFile', { path: path.join(workspace, 'note.md') }); });
    await sleep(800);
    const t = await openPage(`${A}/split`);
    await run('workbench.action.moveEditorToNextGroup'); await sleep(1200);
    const laid = await editors();
    const v = (await views()).find((x) => x.kind === 'user');
    const id = v ? v.webContentsId : t.wcId;
    // Make group 1 active with a real click in the note.
    const g1 = await page.evaluate(() => { const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' }); const g = es._editorPart.groups[0]; const el = g.element || g._element || document.querySelectorAll('.editor-group')[0]; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    // A real click in the note also takes the keyboard from the page view; Playwright's click does not, so say it.
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.focus(); });
    if (g1) { await page.mouse.click(g1.x, g1.y); await sleep(400); }
    const activeOf = () => page.evaluate(() => { const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' }); const p = es._editorPart; const a = p.activeGroup; return { index: p.groups.indexOf(a), editor: a && a.model.activeEditor ? a.model.activeEditor.typeId : null }; });
    let active = await activeOf();
    const byClick = active.index === 0;
    let byTab = false;
    if (!byClick) { // then by a real click on the note's tab
      const tab = await page.evaluate(() => { const t = [...document.querySelectorAll('.ui-tab')].find((x) => x.offsetParent !== null && /note/.test(x.textContent)); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (tab) { await page.mouse.click(tab.x, tab.y); await sleep(400); active = await activeOf(); byTab = active.index === 0; }
    }
    if (active.index !== 0) { await run('workbench.action.focusFirstEditorGroup'); await sleep(400); active = await activeOf(); }
    seen('group 1 made active', { clickedAt: g1, byClickInTheNote: byClick, byClickOnItsTab: byTab, active, domFocus: await focusAt() });
    await wc(id, '(wc) => { wc.focus(); return true; }');
    if (how !== 'wc.focus() only') { await pageMouse(id, 200, 200); }
    await sleep(400);
    const atKey = await activeOf();
    await pageKey(id, 'W', ['control']); await sleep(1500);
    const after = await editors();
    const closedWeb = !after.flat().includes('web');
    const noteKept = after.flat().some((x) => /note/.test(x));
    if (how === 'wc.focus() only') await page.screenshot({ path: path.join(shots, '4-split-after-ctrl-w.png') });
    check(`Ctrl+W in the page (${how}) closes the web tab, not the note`, laid.length === 2 && active.index === 0 && closedWeb && noteKept, { layoutBefore: laid, activeGroupBeforeThePage: active, activeGroupAtTheKey: atKey, layoutAfter: after });
  }
  await closeAll();
  });

  // ── 5. Right-click then Escape at once, 15 times ──
  console.log('\n[5] Right-click, Escape, 15 times');
  await section('[5]', async () => {
  {
    const t = await openPage(`${A}/menu`);
    const bad = []; const menus = [];
    for (let i = 0; i < 15; i++) {
      await wc(t.wcId, '(wc) => { wc.focus(); return true; }');
      const delay = [0, 0, 0, 0, 0, 20, 40, 60, 80, 100, 120, 150, 200, 0, 0][i];
      await pageMouse(t.wcId, 300 + i * 5, 250, 'right');
      // Escape the moment the menu is on screen (a person cannot press it sooner), then later and later.
      const t0 = Date.now();
      const open = await waitFor(() => page.evaluate(() => !!document.querySelector('.context-menu')), 3000, 5);
      if (delay) await sleep(delay);
      await page.keyboard.press('Escape');
      menus.push({ menuAfterMs: Date.now() - t0, shown: !!open });
      await sleep(1000);
      const vs = await viewState(t.wcId);
      const dom = await page.evaluate(() => { const c = [...document.querySelectorAll('.br-content')].find((x) => x.offsetParent !== null); return { bg: c ? getComputedStyle(c).backgroundImage.slice(0, 20) : 'no .br-content', menuOpen: !!document.querySelector('.context-menu') }; });
      const ok = vs.attached && vs.visible !== false && vs.w > 0 && vs.h > 0 && dom.bg === 'none' && !dom.menuOpen;
      if (!ok) { bad.push({ i, delay, view: vs, dom }); await page.screenshot({ path: path.join(shots, `5-left-hidden-${i}.png`) }); await page.keyboard.press('Escape'); await sleep(500); }
    }
    seen('each round: the menu came up, and how long after the right-click Escape went', menus);
    check('after each of 15 right-click + Escape, 1 s later: the view is attached and visible, .br-content has no picture, no menu', bad.length === 0, bad);
    // The page still answers after all that.
    await wc(t.wcId, '(wc) => { wc.focus(); return true; }');
    await pageMouse(t.wcId, 300, 250); await sleep(200);
    const alive = await js(t.wcId, 'document.title');
    check('the page still answers', /Plain/.test(alive), alive);
    await page.screenshot({ path: path.join(shots, '5-after.png') });
    const os = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().length).catch(() => 0);
    seen('window capture bytes', os);
  }
  });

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
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
