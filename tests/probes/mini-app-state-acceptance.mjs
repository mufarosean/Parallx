// @acceptance: A Mini-App keeps what it holds (parallx.state.get / parallx.state.set)
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   0  In the frame, parallx.state.get() resolves null on a new placement.
//   1  A saved counter shows again after the page is closed and reopened, and
//      after the app is quit and launched again.
//   2  Each placement keeps its own: two blocks with one source differ; a copy
//      (copy and paste in the page) starts with the original's value, then
//      goes its own way.
//   3  Saving does not redraw: typing in a field that saves on every key keeps
//      focus, caret and every character; the frame element is the same one.
//   4  Edit Source keeps the saved value for the new code.
//   5  A value of 8 MB is kept (the owner, 2026-12-15: "We should not cap"):
//      set resolves, get reads it back whole, it is there whole after the app
//      is quit and launched again, the page still saves.
//   6  An app without parallx.state works as before; parallx.call exists.
//   7  No page errors.
// Lines marked (holds today) are the ground: true before the build as well.
// The app is driven inside its frame with real mouse and keys, and read there.
//
//   xvfb-run -a node tests/probes/mini-app-state-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot, openBlockList } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-state-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The app under test. #o the counter, #t a field saved on every key, #k how
// many sets have resolved, #m what get and the big set came to, #z the big
// value as get read it when the app started (its length, if whole). It counts in
// the session with or without parallx.state, and throws nothing.
const keeper = (mark) => `title: Keeper
<button id="b" type="button">Add One</button> <output id="o"></output> <label>Note <input id="t"></label>
<button id="big" type="button">Save Big</button> <output id="k">0</output> <output id="m"></output> <output id="z"></output> <i id="ver">${mark}</i>
<script>
let v = { n: 0, t: '' }, kept = 0;
const save = async () => { try { await parallx.state.set(v); k.textContent = ++kept; } catch (e) { m.textContent = 'set failed: ' + e.message; } };
b.onclick = () => { v.n++; o.textContent = v.n; save(); };
t.oninput = () => { v.t = t.value; save(); };
const BIG = 'x'.repeat(8e6) + 'end';
const whole = (s) => s && typeof s.big === 'string' ? (s.big === BIG ? 'whole ' + s.big.length : 'broken ' + s.big.length) : 'none';
big.onclick = () => { let p; try { p = parallx.state.set({ n: v.n, t: v.t, big: BIG }); } catch (e) { m.textContent = 'threw: ' + e.message; return; }
  p.then(async () => { let back; try { back = await parallx.state.get(); } catch (e) { m.textContent = 'get failed: ' + e.message; return; }
    m.textContent = 'big kept, read back ' + whole(back); }, (e) => { m.textContent = 'refused: ' + (e && e.message); }); };
(async () => { let s, said; try { s = await parallx.state.get(); said = s === null ? 'new' : 'kept'; } catch (e) { said = 'no state: ' + e.message; }
  z.textContent = whole(s); if (s) v = { n: s.n, t: s.t }; o.textContent = v.n; t.value = v.t; m.textContent = said; })();
</script>`;

const problems = []; const errors = []; const retried = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' }).hasCommand?.('canvas.newPageWithBlock')), 60000);
  await sleep(2500);
}
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const blocks = () => page.locator('.canvas-toolblock[data-block-type="parallx.chat.app"]');
const block = (i) => blocks().nth(i);
const inApp = (i) => block(i).frameLocator('iframe');
/** What the app in block i shows at `sel`, or null. */
const read = (i, sel) => inApp(i).locator(sel).textContent({ timeout: 6000 }).then((s) => s.trim(), () => null);
/** The Keeper in block i once its get() has settled: what it said. */
const settled = (i) => until(() => read(i, '#m'), 10000);
/**
 * A real mouse click on `sel` of the app in block i, at where it is once it
 * has stopped moving. In the hidden window Playwright's own click waits for
 * ever on a frame's element, and the first click on a frame that is new or
 * has moved goes to the page, not into the frame: so the click is counted
 * inside the frame (a listener, nothing else) and made again until it lands.
 */
async function tap(i, sel) {
  await block(i).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  let was = null;
  const box = await until(async () => { const b = await inApp(i).locator(sel).boundingBox().catch(() => null); const still = was && b && was.x === b.x && was.y === b.y; was = b; return still ? b : null; }, 10000, 200);
  if (!box) throw new Error(`not found in block ${i}: ${sel}`);
  const landed = () => inApp(i).locator('body').evaluate(() => { if (window.__probeDowns === undefined) { window.__probeDowns = 0; addEventListener('mousedown', () => { window.__probeDowns++; }, true); } return window.__probeDowns; });
  for (let go = 0; go < 8; go++) {
    const before = await landed();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if (await until(async () => (await landed()) > before, 800, 100)) { if (go) retried.push(`block ${i} ${sel}: ${go}`); return; }
  }
  throw new Error(`a click never reached the app in block ${i}: ${sel}`);
}
/** Press Add One in block i `n` times, then give its sets two seconds to resolve. */
async function press(i, n) {
  const before = Number(await read(i, '#k'));
  for (let j = 0; j < n; j++) await tap(i, '#b');
  await until(async () => Number(await read(i, '#k')) === before + n, 2000);
}
const counts = async () => { const out = []; for (let i = 0; i < await blocks().count(); i++) out.push(await read(i, '#o')); return out; };
async function editSource(i, src) {
  await openBlockList(block(i)); await block(i).getByRole('button', { name: 'Edit Source' }).click();
  await block(i).locator('textarea').click();
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), src);
  await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V');
  await block(i).getByRole('button', { name: 'Done' }).click();
  await until(async () => (await read(i, '#ver')) !== null, 10000);
  await settled(i);
}
const shot = (name) => screenshot(app, page, path.join(root, `${name}.png`), { keepFocus: true });
const lastLine = () => page.locator('.canvas-tiptap-editor > p').last();
async function openPage(id, n) { await cmd('canvas.openPage', id); await until(async () => (await blocks().count()) === n, 15000); for (let i = 0; i < n; i++) await settled(i); }

try {
  await launch();
  // Block 0 by the command; block 1 by the / menu (the sample Counter), then given the same source.
  const pageId = await cmd('canvas.newPageWithBlock', 'parallx.chat.app', { src: keeper('v1') }, 'Keeper');
  await until(async () => (await blocks().count()) === 1, 15000);
  check('0 a new placement: parallx.state.get() resolves null', (await settled(0)) === 'new', await read(0, '#m'));

  await lastLine().click(); await page.keyboard.type('/mini-app'); await sleep(800); await page.keyboard.press('Enter');
  await until(async () => (await blocks().count()) === 2, 10000);
  await until(() => inApp(1).locator('#b').evaluate((el) => typeof el.onclick === 'function').catch(() => false), 10000); // its script has run
  await tap(1, '#b'); await tap(1, '#b');
  const sample = { count: await read(1, '#o'), call: await inApp(1).locator('body').evaluate(() => typeof parallx.call).catch((e) => String(e)) };
  check('6 the sample Counter counts and parallx.call exists (holds today)', sample.count === '2' && sample.call === 'function', sample);
  await editSource(1, keeper('v1'));

  await press(0, 3); await press(1, 1);
  // A copy of block 1: caret under it, Up selects it, copy, paste on the empty line.
  await lastLine().click(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Control+C');
  await lastLine().click(); await page.keyboard.press('Control+V');
  await until(async () => (await blocks().count()) === 3, 10000); await settled(2);
  const copyStart = { original: await read(1, '#o'), copy: await read(2, '#o'), copySaid: await read(2, '#m') };
  check('2 a pasted copy starts with the value the original had', copyStart.original === '1' && copyStart.copy === '1' && copyStart.copySaid === 'kept', copyStart);
  await press(2, 3); await press(1, 1); // on screen now 3, 2, 4 (the copy 4 only if it started at 1)

  // 3: type in block 0's field, at the end and then at the start.
  const frameEl = block(0).locator('iframe');
  await frameEl.evaluate((el) => { el.__probeSame = true; });
  const keptBefore = Number(await read(0, '#k'));
  await tap(0, '#t');
  await page.keyboard.type('hello world', { delay: 40 }); await page.keyboard.press('Home'); await page.keyboard.type('ab', { delay: 40 });
  await until(async () => Number(await read(0, '#k')) === keptBefore + 13, 2000);
  const typed = await inApp(0).locator('#t').evaluate((t) => ({ value: t.value, focused: document.activeElement === t && document.hasFocus(), caret: t.selectionStart }));
  Object.assign(typed, { setsResolved: Number(await read(0, '#k')) - keptBefore, sameFrame: await frameEl.evaluate((el) => el.__probeSame === true), said: await read(0, '#m') });
  check('3 thirteen keys, thirteen sets resolved, no redraw: focus, caret, text and frame as they were',
    typed.value === 'abhello world' && typed.focused && typed.caret === 2 && typed.setsResolved === 13 && typed.sameFrame, typed);
  await shot('1-three-apps');

  await cmd('workbench.action.closeActiveEditor'); await until(async () => (await blocks().count()) === 0, 8000);
  await openPage(pageId, 3);
  const reopened = { counts: await counts(), note: await inApp(0).locator('#t').inputValue().catch(() => null), said: await read(0, '#m') };
  check('1 after the page is closed and reopened the counter and the note are back', reopened.counts[0] === '3' && reopened.note === 'abhello world' && reopened.said === 'kept', reopened);
  check('2 two blocks with one source, and the copy, each kept its own (3, 2, 4)', reopened.counts.join() === '3,2,4', reopened.counts);

  // 4: new code for block 0 reads the value the old code saved.
  await editSource(0, keeper('v2'));
  const edited = { ver: await read(0, '#ver'), count: await read(0, '#o'), said: await read(0, '#m') };
  check('4 Edit Source: the new code reads the saved value', edited.ver === 'v2' && edited.count === '3' && edited.said === 'kept', edited);

  // 5: 8 MB from block 1, then a line typed in the page.
  const saidBefore = await read(1, '#m');
  await tap(1, '#big');
  await until(async () => (await read(1, '#m')) !== saidBefore, 15000);
  const big = await read(1, '#m');
  check('5 state.set of 8 MB resolves and get reads it back whole', big === 'big kept, read back whole 8000003', big);
  await shot('2-big-kept');
  await lastLine().click(); await page.keyboard.type('typed after the big value'); await sleep(1500);
  await app.close(); app = null;

  await launch();
  await openPage(pageId, 3);
  const again = { counts: await counts(), ver: await read(0, '#ver'), said: [await read(0, '#m'), await read(1, '#m'), await read(2, '#m')], big: [await read(0, '#z'), await read(1, '#z'), await read(2, '#z')] };
  check('1 after the app is quit and launched again every counter is back (3, 2, 4)', again.counts.join() === '3,2,4' && again.said.join() === 'kept,kept,kept', again);
  check('4 the value is still with the new code after the relaunch', again.ver === 'v2' && again.counts[0] === '3', again);
  check('5 after the relaunch the 8 MB value is back whole, with its counter (2), and only in its own block', again.counts[1] === '2' && again.said[1] === 'kept' && again.big.join() === 'none,whole 8000003,none', again);
  const line = await page.locator('.canvas-tiptap-editor').textContent();
  check('5 the page still saves: the line typed after the big value is there (holds today)', line.includes('typed after the big value'), line.slice(-80));
  await shot('3-relaunched');
  check('7 no page errors (holds today)', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await app?.close().catch(() => {});
}
if (retried.length) console.log(`   note: clicks that first went to the page, not the frame (place: times made again): ${retried.join('; ')}`);
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
