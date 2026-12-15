// @acceptance: A Mini-App keeps what it holds, uncapped ("We should not cap.")
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   0  A small value is kept and read back after a reopen.
//   1  parallx.state.set of about 1 MB and of about 10 MB resolves: no error reaches the app.
//   2  Twice in a row: a second 1 MB value replaces the first whole.
//   3  Closed and reopened, the app reads each whole value back (length, checksum, end marker).
//   4  The value is in the stored block (data.db), whole.
//   5  With the value stored, the chat's read of the page (canvas_read_page) carries none of it.
//   6  After the app is quit and launched again: 3 and 4 again. The page still saves. No page errors.
// Lines marked (holds today) are the ground: true before the build as well.
//
//   xvfb-run -a node tests/probes/mini-app-no-cap-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-no-cap-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const APP = 'parallx.chat.app';
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The value: `n` characters made from `seed` (not one letter repeated), ending in a marker; and its checksum.
// The same two functions run in the app (as source text) and here, so what the app reads back is measured, not echoed.
const GEN = `function gen(n, seed) { const a = 'abcdefghijklmnopqrstuvwxyz0123456789'; const end = 'END-' + seed + '-' + n; let x = seed >>> 0; const parts = []; let left = n - end.length;
  while (left > 0) { const k = Math.min(4096, left); const c = new Array(k); for (let i = 0; i < k; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; c[i] = a.charCodeAt(x % 36); } parts.push(String.fromCharCode.apply(null, c)); left -= k; }
  return parts.join('') + end; }
function sum(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }`;
const { gen, sum } = new Function(`${GEN}; return { gen, sum };`)();
const MB1 = 1_000_000; const MB10 = 10_000_000;
const want = { a: { seed: 11, n: MB1 }, a2: { seed: 12, n: MB1 }, b: { seed: 13, n: MB10 } };
for (const w of Object.values(want)) { const s = gen(w.n, w.seed); w.sum = sum(s); w.end = s.slice(-24); w.mid = s.slice(w.n / 2, w.n / 2 + 200); }

// The app under test: Keep Small, Keep 1 MB (seed 11), Keep 1 MB Again (seed 12), Keep 10 MB (seed 13).
// #r what the last set came to; #len #sum #end #small what get() gave when the app started.
const hoard = `title: Hoard
<button id="ks" type="button">Keep Small</button> <button id="k1" type="button">Keep 1 MB</button>
<button id="k1b" type="button">Keep 1 MB Again</button> <button id="k10" type="button">Keep 10 MB</button>
<p>Last: <output id="r">none</output></p>
<p>Read: <output id="said">…</output> <output id="small"></output> length <output id="len"></output> sum <output id="sum"></output> end <output id="end"></output></p>
<script>
${GEN}
const $ = (id) => document.getElementById(id);
const keep = async (make, label) => { $('r').textContent = 'setting ' + label; await new Promise((r) => setTimeout(r, 0)); try { await parallx.state.set(make()); $('r').textContent = 'kept ' + label; } catch (e) { $('r').textContent = 'refused ' + label + ': ' + (e && e.message); } };
$('ks').onclick = () => keep(() => ({ small: 'wren-7' }), 'small');
$('k1').onclick = () => keep(() => ({ seed: 11, big: gen(${MB1}, 11) }), '1 MB');
$('k1b').onclick = () => keep(() => ({ seed: 12, big: gen(${MB1}, 12) }), '1 MB again');
$('k10').onclick = () => keep(() => ({ seed: 13, big: gen(${MB10}, 13) }), '10 MB');
(async () => { try { const s = await parallx.state.get(); const big = (s && s.big) || '';
  $('small').textContent = (s && s.small) || ''; $('len').textContent = big.length; $('sum').textContent = big ? sum(big) : ''; $('end').textContent = big.slice(-24);
  $('said').textContent = s === null ? 'new' : 'kept'; } catch (e) { $('said').textContent = 'no state: ' + e.message; } })();
</script>`;

const problems = []; const errors = []; const retried = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 600)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }

// ── data.db, read as the app left it ────────────────────────────────────────
const coreFile = path.join(workspace, '.parallx', 'data.db');
function all(sql, params = []) {
  if (!existsSync(coreFile)) return [];
  const d = new DatabaseSync(coreFile, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
/** What the page's Mini-App block holds as stored: { seed, len, sum, end, small } or null. */
function stored(pageId) {
  const walk = (n) => (n?.type === 'toolBlock' && n.attrs?.blockType === APP ? n.attrs : (n?.content ?? []).map(walk).find(Boolean) ?? null);
  try {
    const c = JSON.parse(all('SELECT content FROM pages WHERE id = ?', [pageId])[0]?.content ?? '{}');
    const s = walk(c.doc ?? c)?.config?.state; const big = typeof s?.big === 'string' ? s.big : '';
    return s ? { seed: s.seed ?? null, small: s.small ?? null, len: big.length, sum: big ? sum(big) : '', end: big.slice(-24) } : null;
  } catch { return null; }
}
const same = (got, w) => !!got && Number(got.len) === w.n && got.sum === w.sum && got.end === w.end;

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' })?.hasCommand?.('canvas.newPageWithBlock')), 60000);
  await sleep(2500);
}
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
/** The chat's read of a page, as chat calls the tool (its handler). */
const readPage = (pageId) => page.evaluate(async (pageId) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  for (let i = 0; i < 200 && !tools.getTool('canvas_read_page'); i++) await new Promise((r) => setTimeout(r, 100));
  const t = tools.getTool('canvas_read_page'); if (!t) return 'no tool canvas_read_page';
  return String((await t.handler({ pageId }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) })).content);
}, pageId);
const block = () => page.locator(`.canvas-toolblock[data-block-type="${APP}"]:visible`).first();
const inApp = () => block().frameLocator('iframe');
const read = (sel, ms = 4000) => inApp().locator(sel).textContent({ timeout: ms }).then((s) => s.trim(), () => null);
/** What the app read back when it started: once its get() has settled. */
async function readBack() {
  await until(async () => { const s = await read('#said', 1500); return s && s !== '…' ? s : null; }, 30000, 300);
  return { said: await read('#said'), small: await read('#small'), len: await read('#len'), sum: await read('#sum'), end: await read('#end') };
}
/** A real mouse click on `sel` of the app, made again until the frame saw it (see mini-app-state-acceptance.mjs). */
async function tap(sel) {
  let was = null;
  const box = await until(async () => { const b = await inApp().locator(sel).boundingBox().catch(() => null); const still = was && b && was.x === b.x && was.y === b.y; was = b; return still ? b : null; }, 10000, 200);
  if (!box) throw new Error(`not found in the app: ${sel}`);
  const landed = () => inApp().locator('body').evaluate(() => { if (window.__probeDowns === undefined) { window.__probeDowns = 0; addEventListener('mousedown', () => { window.__probeDowns++; }, true); } return window.__probeDowns; });
  for (let go = 0; go < 8; go++) {
    const before = await landed();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if (await until(async () => (await landed()) > before, 800, 100)) { if (go) retried.push(`${sel}: ${go}`); return; }
  }
  throw new Error(`a click never reached the app: ${sel}`);
}
/** Click a Keep button; what #r settled on (kept or refused), up to 60 s. */
async function keep(sel) { await tap(sel); return until(async () => { const r = await read('#r', 1500); return r && !r.startsWith('setting') && r !== 'none' ? r : null; }, 60000, 300); }
async function closeAll() { await sleep(1200); for (let k = 0; k < 8 && (await page.locator('.canvas-editor-wrapper:visible').count()); k++) { await cmd('workbench.action.closeActiveEditor'); await sleep(500); } }
async function openPage(id) { await closeAll(); await cmd('canvas.openPage', id); await until(() => block().count(), 20000); }
const shot = (name) => screenshot(app, page, path.join(root, `${name}.png`), { keepFocus: true });
async function part(n, fn) { try { await fn(); } catch (e) { check(`${n} ran to its end`, false, String(e?.message ?? e).split('\n')[0]); } }

let pa; let pb;
try {
  await launch();
  pa = await cmd('canvas.newPageWithBlock', APP, { src: hoard }, 'Hoard One');
  await until(() => block().count(), 15000);

  await part(0, async () => {
    const r = await keep('#ks');
    await until(() => stored(pa)?.small === 'wren-7', 15000, 500);
    await openPage(pa); const back = await readBack();
    check('0 (holds today) a small value is kept: set resolves, and reopened the app reads it back', r === 'kept small' && back.said === 'kept' && back.small === 'wren-7', { r, back });
  });

  await part(1, async () => {
    const r = await keep('#k1');
    check('1 a value of about 1 MB (1,000,000 characters): set resolves, no error reaches the app', r === 'kept 1 MB', r);
    const r2 = await keep('#k1b');
    check('2 set again at once with a second 1 MB value: it resolves too', r2 === 'kept 1 MB again', r2);
    await shot('1-one-mb');
    pb = await cmd('canvas.newPageWithBlock', APP, { src: hoard }, 'Hoard Ten');
    await until(() => block().count(), 15000); await readBack();
    const r10 = await keep('#k10');
    check('1 a value of about 10 MB (10,000,000 characters): set resolves, no error reaches the app', r10 === 'kept 10 MB', r10);
    await shot('2-ten-mb');
  });

  await part(4, async () => {
    const a = await until(() => { const s = stored(pa); return s && s.seed === 12 ? s : null; }, 30000, 1000) ?? stored(pa);
    const b = await until(() => { const s = stored(pb); return s && s.seed === 13 ? s : null; }, 60000, 1000) ?? stored(pb);
    check('4 the stored block holds the second 1 MB value whole (length, checksum, end), not the first', a?.seed === 12 && same(a, want.a2), { a, want: want.a2 });
    check('4 the stored block holds the 10 MB value whole', b?.seed === 13 && same(b, want.b), { b, want: { n: want.b.n, sum: want.b.sum, end: want.b.end } });
  });

  await part(3, async () => {
    await openPage(pa); const a = await readBack();
    check('3 closed and reopened, the app reads the 1 MB value back whole: the second one (length, checksum, end marker)', a.said === 'kept' && same(a, want.a2), { a, want: { n: want.a2.n, sum: want.a2.sum, end: want.a2.end } });
    await openPage(pb); const b = await readBack();
    check('3 closed and reopened, the app reads the 10 MB value back whole', b.said === 'kept' && same(b, want.b), { b, want: { n: want.b.n, sum: want.b.sum, end: want.b.end } });
    await shot('3-reopened');
  });

  await part(5, async () => {
    await closeAll();
    for (const [id, w, label] of [[pa, want.a2, '1 MB'], [pb, want.b, '10 MB']]) {
      const r = await readPage(id);
      const held = same(stored(id), w); // without the value stored, the read carrying none of it says nothing
      check(`5 with the ${label} value in the stored block, the chat's read of its page carries none of it: no end marker, no run of it, the read under 100 KB`, held && r.includes('Mini-App') && !r.includes(w.end) && !r.includes(w.mid.slice(0, 60)) && r.length < 100_000, { held, length: r.length, head: r.slice(0, 300) });
    }
  });

  await part(6, async () => {
    await openPage(pa);
    await page.locator('.canvas-tiptap-editor > p').last().click(); await page.keyboard.type('typed after the big values'); await sleep(2000);
    await closeAll(); await sleep(1500); await app.close(); app = null;
    await launch();
    await openPage(pa); const a = await readBack();
    const line = await page.locator('.canvas-tiptap-editor').textContent().catch(() => '');
    check('6 after a relaunch the app reads the 1 MB value back whole', a.said === 'kept' && same(a, want.a2), a);
    check('6 (holds today) the page still saves: the line typed after the big values is there', line.includes('typed after the big values'), line.slice(-80));
    await openPage(pb); const b = await readBack();
    check('6 after a relaunch the app reads the 10 MB value back whole', b.said === 'kept' && same(b, want.b), b);
    check('6 after a relaunch the stored blocks still hold both values whole', same(stored(pa), want.a2) && same(stored(pb), want.b), { a: stored(pa), b: stored(pb) });
    await shot('4-relaunched');
  });
  check('6 no page errors (holds today)', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await app?.close().catch(() => {});
}
if (retried.length) console.log(`   note: clicks that first went to the page, not the frame (place: times made again): ${retried.join('; ')}`);
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
