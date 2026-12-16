// @acceptance: A Mini-App bound to a database (data: line, Choose Database…, parallx.data)
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   1  Unbound: every parallx.data call rejects naming "Choose Database…"; the bar offers it.
//   2  Bound in the dialog (a column of another name, one "Not used"): rows and
//      columns under the declared names.
//   3  update, add, remove from the app are in data.db; the removed row is in
//      the Trash; nothing else changed.
//   4  onChange: a change by another block, by the app's own engine outside any
//      Mini-App, and by the app itself reaches it, with no reload.
//   5  A value the column cannot take rejects with the reason; nothing changes.
//   6  Each placement its own database; kept over a page reopen and a relaunch.
//      An app with no data: line gets the database's own columns.
//   7  New Database: named after the app, the declared columns, bound, [] then add.
//   8  The database in the Trash: calls reject saying so; another can be chosen.
//   9  The sample app with no data: line works as before; state and call exist.
//  10  parallx.data has no other call, and none takes a database.
// Lines marked (holds today) are the ground: true before the build as well.
// The databases are seeded through the canvas's own tools and read from data.db.
//
//   xvfb-run -a node tests/probes/mini-app-data-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot, openBlockList } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-data-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The app under test: #q takes a call as JSON (["update", id, {...}]), Run makes
// it, #out says how it ended, #n counts calls ended; #chg counts onChange, #live
// is rows() as read inside onChange. It throws nothing without parallx.data.
const tracker = (declared) => `title: ${declared ? 'Tracker' : 'Plain'}
${declared ? 'data: Status (select), Due (date), Points (number), Notes\n' : ''}<label>Call <input id="q"></label> <button id="run" type="button">Run</button> <output id="n">0</output> <output id="chg">0</output>
<pre id="out"></pre><pre id="live"></pre>
<script>
const txt = (p) => p.then((v) => 'ok: ' + JSON.stringify(v === undefined ? null : v), (e) => 'rejected: ' + (e && e.message || e));
run.onclick = async () => { let r; try { const c = JSON.parse(q.value); r = await txt(parallx.data[c[0]](...c.slice(1))); } catch (e) { r = 'threw: ' + e.message; } out.textContent = r; n.textContent = +n.textContent + 1; };
try { parallx.data.onChange(async () => { live.textContent = await txt(parallx.data.rows()); chg.textContent = +chg.textContent + 1; }); } catch (e) { live.textContent = 'threw: ' + e.message; }
</script>`;

const problems = []; const errors = []; const retried = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 900)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
/** JSON with every object's keys in order, so two readings compare as text. */
const J = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const copy = (v) => JSON.parse(JSON.stringify(v));

// ── data.db, read as the app left it ────────────────────────────────────────
const coreFile = path.join(workspace, '.parallx', 'data.db');
function all(sql, params = []) {
  if (!existsSync(coreFile)) return [];
  const d = new DatabaseSync(coreFile, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
/** A database's columns ("Name (type)") and its rows by title, each with its filled cells by column name. */
function table(id) {
  const cols = all('SELECT id, name, type FROM database_properties WHERE database_id = ? ORDER BY sort_order', [id]);
  const cells = all('SELECT page_id, property_id, value FROM page_property_values WHERE database_id = ?', [id]);
  const rows = {};
  for (const r of all('SELECT p.id, p.title FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0', [id])) {
    rows[r.title] = {};
    for (const c of cols) { const cell = cells.find((x) => x.page_id === r.id && x.property_id === c.id); let v = null; try { v = JSON.parse(cell?.value ?? 'null'); } catch { v = cell.value; } if (!empty(v)) rows[r.title][c.name] = v; }
  }
  return { cols: cols.map((c) => `${c.name} (${c.type})`), rows };
}
/** Every database by title (those in the Trash too), and the titles of every page in the Trash. */
function snap() {
  const out = { trash: all('SELECT title FROM pages WHERE is_archived = 1').map((r) => r.title).sort(), dbs: {} };
  for (const d of all('SELECT d.id, p.title FROM databases d JOIN pages p ON p.id = d.id')) out.dbs[d.title] = table(d.id);
  return out;
}

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => { const s = window.__parallx_workbench__?._services; return !!s?.get({ id: 'ICommandService' }).hasCommand?.('canvas.newPageWithBlock') && !!s.get({ id: 'ILanguageModelToolsService' }).getTool('canvas_add_database_row'); }), 60000);
  await sleep(2500);
}
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
/** One of the canvas's own AI tools, run as the model would run it: what it answered. */
const tool = (name, args) => page.evaluate(async ({ name, args }) => (await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool(name).handler(args, { isCancellationRequested: false })).content, { name, args });
async function makeDb(title, properties, rows) {
  const id = /\(id: ([^)]+)\)/.exec(await tool('canvas_create_database', { title, properties }))?.[1];
  for (const [rowTitle, values] of rows) await tool('canvas_add_database_row', { databaseId: id, title: rowTitle, values });
  return id;
}
const blocks = () => page.locator('.canvas-toolblock[data-block-type="parallx.chat.app"]');
const block = (i) => blocks().nth(i);
const inApp = (i) => block(i).frameLocator('iframe');
const read = (i, sel) => inApp(i).locator(sel).textContent({ timeout: 6000 }).then((s) => s.trim(), () => null);
/** What the block says it is bound to: the header of its ••• list, read with the list open, then shut again. */
const bar = async (i) => { await openBlockList(block(i)); const t = await block(i).innerText().catch(() => ''); await page.keyboard.press('Escape'); return t; };
/** A real mouse click inside block i's frame, made again until the frame saw it (see mini-app-state-acceptance.mjs). */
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
/** parallx.data[name](...args) made in block i by typing it and pressing Run: { ok: value } | { rejected: words } | { threw: words }. */
async function call(i, ...c) {
  const before = Number(await read(i, '#n'));
  const text = JSON.stringify(c); // typed again when the keys went to the page, not the field
  for (let go = 0; go < 4; go++) { await tap(i, '#q'); await page.keyboard.press('Control+A'); await page.keyboard.type(text); if ((await inApp(i).locator('#q').inputValue().catch(() => '')) === text) break; if (go === 3) throw new Error(`typing never reached the app in block ${i}`); }
  await tap(i, '#run');
  await until(async () => Number(await read(i, '#n')) === before + 1, 8000);
  const said = (await read(i, '#out')) ?? '';
  const [, how, rest] = /^(ok|rejected|threw): ([\s\S]*)$/.exec(said) ?? [null, 'threw', `nothing came back: ${said}`];
  return { [how]: how === 'ok' ? JSON.parse(rest) : rest };
}
/** rows() of block i as { title: values without the empty ones }, or what went wrong. */
async function rowsOf(i) { const r = await call(i, 'rows'); return Array.isArray(r.ok) ? Object.fromEntries(r.ok.map((x) => [x.title, Object.fromEntries(Object.entries(x.values ?? {}).filter(([, v]) => !empty(v)))])) : r; }
async function editSource(i, src) {
  await openBlockList(block(i)); await block(i).getByRole('button', { name: 'Edit Source' }).click({ timeout: 20000 });
  await block(i).locator('textarea').click();
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), src);
  await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V');
  await block(i).getByRole('button', { name: 'Done' }).click();
  await until(async () => (await read(i, '#n')) !== null, 10000);
}
const shot = (name) => screenshot(app, page, path.join(root, `${name}.png`), { keepFocus: true });
const lastLine = () => page.locator('.canvas-tiptap-editor > p').last();
async function openPage(id, n) { await cmd('canvas.openPage', id); await until(async () => (await blocks().count()) === n, 15000); for (let i = 0; i < n; i++) await until(async () => (await read(i, '#n')) !== null, 10000); }

// ── The dialog, by roles and names only ─────────────────────────────────────
const dialogs = () => page.locator('[role="dialog"]:visible');
/** The dialog's control (a native select or a combobox) named for a declared column. */
const control = (name) => dialogs().last().getByRole('combobox', { name: new RegExp(`\\b${name}\\b`) }).first();
const chosen = (c) => c.evaluate((el) => (el.tagName === 'SELECT' ? el.selectedOptions[0]?.textContent ?? '' : el.innerText).trim());
async function choose(c, option) {
  if (await c.evaluate((el) => el.tagName === 'SELECT')) { await c.focus(); await c.selectOption({ label: option }); return; } // a native list opens outside the page: set by its label
  await c.click(); await page.getByRole('option', { name: option, exact: true }).filter({ visible: true }).first().click();
}
/** Click `title` where the dialog shows it (a list, a button), else choose it in the dialog's first select. */
async function pickInDialog(title) {
  const d = dialogs().last();
  const item = d.getByText(title, { exact: true }).and(d.locator(':not(option)')).first();
  if (await item.isVisible().catch(() => false)) await item.click(); else await choose(d.getByRole('combobox').first(), title);
}
/** Press the dialog's last button that is not Cancel, Close, New Database or a list, if it is still open; wait for it to close. */
async function confirm() {
  if (await dialogs().count()) await dialogs().last().locator('button:enabled:not([aria-haspopup]):not([role="option"]):not([role="radio"]):not([role="tab"])').filter({ hasNotText: /^\s*(Cancel|Close|New Database)\s*$/ }).last().click();
  if (!(await until(async () => !(await dialogs().count()), 8000))) throw new Error('the dialog did not close');
}
/** Choose Database… on block i: pick `title`, set each declared column to the given one, confirm. Returns what was chosen for him before a change. */
async function bind(i, title, map = {}, shotName = '') {
  await openBlockList(block(i)); await block(i).getByRole('button', { name: /Choose Database/ }).click({ timeout: 20000 });
  await dialogs().last().waitFor();
  await pickInDialog(title);
  const auto = {};
  for (const [declared, real] of Object.entries(map)) { const c = control(declared); auto[declared] = await chosen(c); if (auto[declared] !== real) await choose(c, real); }
  if (shotName) await shot(shotName);
  await confirm();
  await until(async () => (await read(i, '#n')) !== null, 10000);
  return auto;
}
/** A numbered part of the probe: what throws in it is that part's failure, and the next part still runs. */
async function part(n, fn) { try { await fn(); } catch (e) { check(`${n} ran to its end`, false, String(e?.message ?? e).split('\n')[0]); await page.keyboard.press('Escape').catch(() => {}); } }

const TASKS = 'Probe Tasks'; const OTHER = 'Probe Other';
const WANT_TASKS = { Alpha: { Status: 'Todo', Due: '2027-01-05', Points: 3 }, Beta: { Status: 'Doing', Due: '2027-02-10', Points: 5 }, Gamma: { Status: 'Done', Points: 8 } };
const WANT_OTHER = { Solo: { Status: 'Open', Points: 1, Notes: 'only' } };
let ids = {}; let pageId; let tasksId; let otherId; let unboundSaid = '';

try {
  await launch();
  tasksId = await makeDb(TASKS, [{ name: 'State', type: 'select', options: ['Todo', 'Doing', 'Done'] }, { name: 'Due', type: 'date' }, { name: 'Score', type: 'number' }, { name: 'Notes', type: 'text' }, { name: 'Owner', type: 'text' }],
    [['Alpha', { State: 'Todo', Due: '2027-01-05', Score: 3, Notes: 'n-alpha', Owner: 'me' }], ['Beta', { State: 'Doing', Due: '2027-02-10', Score: 5, Notes: 'n-beta' }], ['Gamma', { State: 'Done', Score: 8 }]]);
  otherId = await makeDb(OTHER, [{ name: 'Status', type: 'select', options: ['Open'] }, { name: 'Due', type: 'date' }, { name: 'Points', type: 'number' }, { name: 'Notes', type: 'text' }], [['Solo', { Status: 'Open', Points: 1, Notes: 'only' }]]);
  const seeded = await until(() => { const s = snap(); return J(s.dbs[TASKS]?.rows.Alpha) === J({ State: 'Todo', Due: '2027-01-05', Score: 3, Notes: 'n-alpha', Owner: 'me' }) && J(s.dbs[OTHER]?.rows) === J(WANT_OTHER) && s; });
  check('0 ground (holds today): the two databases are in data.db as seeded', !!seeded && Object.keys(seeded.dbs[TASKS].rows).length === 3, snap());

  // Block 0 by the command; blocks 1 and 2 by the / menu (the sample Counter), then given their source.
  pageId = await cmd('canvas.newPageWithBlock', 'parallx.chat.app', { src: tracker(true) }, 'Data Apps');
  await until(async () => (await blocks().count()) === 1, 15000);
  for (const i of [1, 2]) {
    await lastLine().click(); await page.keyboard.type('/mini-app'); await sleep(800); await page.keyboard.press('Enter');
    await until(async () => (await blocks().count()) === i + 1, 10000);
    if (i === 2) await part(9, async () => {
      await until(() => inApp(2).locator('#b').evaluate((el) => typeof el.onclick === 'function').catch(() => false), 10000);
      await tap(2, '#b'); await tap(2, '#b');
      const sample = { count: await read(2, '#o'), has: await inApp(2).locator('body').evaluate(() => [typeof parallx.call, typeof parallx.state.get, typeof parallx.state.set].join()) };
      check('9 the sample Counter (no data: line, no database) counts, and parallx.call and parallx.state exist (holds today)', sample.count === '2' && sample.has === 'function,function,function', sample);
    });
    await editSource(i, tracker(i === 1));
  }

  await part(1, async () => {
    const said = [];
    for (const c of [['rows'], ['columns'], ['add', { title: 'Nowhere' }], ['update', 'x', { title: 'y' }], ['remove', 'x']]) said.push(await call(0, ...c));
    unboundSaid = said[0].rejected ?? '';
    check('1 with no database chosen rows, columns, add, update and remove each reject with words naming "Choose Database…"', said.every((s) => /Choose Database(…|\.\.\.)/.test(s.rejected ?? '')), said);
    await openBlockList(block(0));
    check('1 the block offers Choose Database… and it opens a dialog', await block(0).getByRole('button', { name: /Choose Database/ }).isVisible().catch(() => false) && (await block(0).getByRole('button', { name: /Choose Database/ }).click({ timeout: 20000 }), await dialogs().last().waitFor().then(() => true, () => false)), 'no Choose Database… in the block\'s list, or it opened no dialog');
    await page.keyboard.press('Escape');
  });

  await part(2, async () => {
    const auto = await bind(0, TASKS, { Status: 'State', Due: 'Due', Points: 'Score', Notes: 'Not used' }, '1-dialog');
    check('2 in the dialog the column of the same name was already chosen (Due is Due, Notes is Notes)', auto.Due === 'Due' && auto.Notes === 'Notes', auto);
    check('2 the bar names the database', !!(await until(async () => (await bar(0)).includes(TASKS), 5000)), await bar(0));
    const r = await call(0, 'rows'); ids = Object.fromEntries((r.ok ?? []).map((x) => [x.title, x.id]));
    const got = await rowsOf(0);
    check('2 rows(): the three rows, values under the declared names (State as Status, Score as Points), nothing of Notes (Not used) or Owner', J(got) === J(WANT_TASKS) && Object.values(ids).every((x) => typeof x === 'string' && x), { got, ids });
    const cols = (await call(0, 'columns')).ok;
    const types = Object.fromEntries((Array.isArray(cols) ? cols : []).map((c) => [c.name, c.type]));
    check('2 columns(): Status (select), Due (date), Points (number), Notes (text), none under the database\'s own other names', types.Status === 'select' && types.Due === 'date' && types.Points === 'number' && types.Notes === 'text' && !('State' in types) && !('Score' in types) && !('Owner' in types), cols ?? 'no columns');
    await shot('2-bound');
  });

  let ownChange = null;
  await part(3, async () => {
    const before = snap(); const chg = Number(await read(0, '#chg'));
    const did = [await call(0, 'update', ids.Alpha, { values: { Points: 13, Status: 'Doing' } }), await call(0, 'add', { title: 'Delta', values: { Status: 'Todo', Due: '2027-03-01', Points: 2 } }), await call(0, 'remove', ids.Beta)];
    check('3 update, add and remove resolve; add resolves the new row', did.every((d) => 'ok' in d) && did[1].ok?.title === 'Delta' && !!did[1].ok?.id && did[1].ok?.values?.Points === 2, did);
    const want = copy(before); const t = want.dbs[TASKS].rows;
    Object.assign(t.Alpha, { Score: 13, State: 'Doing' }); t.Delta = { State: 'Todo', Due: '2027-03-01', Score: 2 }; delete t.Beta; want.trash = [...want.trash, 'Beta'].sort();
    const after = await until(() => { const s = snap(); return J(s) === J(want) && s; }, 5000);
    check('3 in data.db: Alpha has Score 13 and State Doing, Delta is a row with its values, Beta is in the Trash, and nothing else changed', !!after && 'ok' in did[0], { want, got: snap() });
    const got = await rowsOf(0);
    check('3 rows() afterwards says the same', J(got) === J({ Alpha: { ...WANT_TASKS.Alpha, Points: 13, Status: 'Doing' }, Delta: { Status: 'Todo', Due: '2027-03-01', Points: 2 }, Gamma: WANT_TASKS.Gamma }), got);
    ownChange = { before: chg, after: Number(await read(0, '#chg')), live: await read(0, '#live') };
  });

  await part(5, async () => {
    const before = snap();
    const bad = [await call(0, 'update', ids.Alpha, { title: 'Renamed', values: { Status: 'Done', Points: 'abc' } }), await call(0, 'add', { title: 'Bad', values: { Due: 'not a date' } })];
    await sleep(1500);
    check('5 text into the number column and a date that is none each reject with the reason', /number/i.test(bad[0].rejected ?? '') && /date/i.test(bad[1].rejected ?? ''), bad);
    check('5 and nothing changed: no new title, no Status of the refused update, no row "Bad"', 'rejected' in bad[0] && 'rejected' in bad[1] && J(snap()) === J(before), { before, got: snap() });
  });

  await part(6, async () => {
    await bind(1, OTHER);
    await bind(2, TASKS);
    const got = [await rowsOf(0), await rowsOf(1), await rowsOf(2)];
    check('6 a second block with the same source, bound to another database, lists that one; the first still its own', J(got[1]) === J(WANT_OTHER) && J(Object.keys(got[0]).sort()) === J(Object.keys(snap().dbs[TASKS].rows).sort()) && (await bar(1)).includes(OTHER) && !(await bar(1)).includes(TASKS), { got, bar: await bar(1) });
    const cols = (await call(2, 'columns')).ok; const names = (Array.isArray(cols) ? cols : []).map((c) => c.name);
    check('6 an app with no data: line, bound: columns() and rows() use the database\'s own names', ['State', 'Due', 'Score', 'Notes', 'Owner'].every((n) => names.includes(n)) && J(got[2].Gamma) === J({ State: 'Done', Score: 8 }), { cols, rows: got[2] });
  });

  await part(4, async () => {
    const frame = block(0).locator('iframe'); await frame.evaluate((el) => { el.__probeSame = true; });
    const was = { chg0: Number(await read(0, '#chg')), chg1: Number(await read(1, '#chg')), n0: await read(0, '#n') };
    const upd = await call(2, 'update', ids.Gamma, { values: { Score: 21 } });
    const byBlock = await until(async () => /"Points":21\b/.test((await read(0, '#live')) ?? ''), 6000);
    await tool('canvas_add_database_row', { databaseId: tasksId, title: 'Epsilon', values: { Score: 34 } });
    const byEngine = await until(async () => /Epsilon/.test((await read(0, '#live')) ?? '') && /"Points":34\b/.test(await read(0, '#live')), 6000);
    const now = { upd, byBlock: !!byBlock, byEngine: !!byEngine, chg0: Number(await read(0, '#chg')), chg1: Number(await read(1, '#chg')), n0: await read(0, '#n'), sameFrame: await frame.evaluate((el) => el.__probeSame === true), live: await read(0, '#live'), was, ownChange };
    check('4 a row changed by another block reaches the first app through onChange (Gamma, Points 21)', now.byBlock && 'ok' in upd, now);
    check('4 a row added outside any Mini-App reaches it too (Epsilon, Points 34)', now.byEngine, now);
    check('4 with no reload (same frame, its call count as it was), and the app bound to the other database was not called', now.byBlock && now.byEngine && now.sameFrame && now.n0 === was.n0 && now.chg0 >= was.chg0 + 2 && now.chg1 === was.chg1, now);
    check('4 the app\'s own changes reached its onChange', !!ownChange && ownChange.after > ownChange.before && /Delta/.test(ownChange.live ?? ''), ownChange);
  });

  await part(10, async () => {
    const keys = await inApp(0).locator('body').evaluate(() => Object.keys(parallx.data).sort().join()).catch((e) => String(e).split('\n')[0]);
    const before = snap();
    const tries = [await call(0, 'rows', otherId), await call(0, 'rows', { database: otherId, databaseId: otherId, name: OTHER }), await call(0, 'add', { title: 'Stray', database: otherId, databaseId: otherId, values: {} }, otherId)];
    await sleep(1000);
    const after = snap();
    check('10 parallx.data is add, columns, onChange, remove, row, rows, update and nothing else', keys === 'add,columns,onChange,remove,row,rows,update', keys);
    check('10 a database id passed to rows() or add() reaches no other database', keys.includes('rows') && tries.every((t) => !JSON.stringify(t).includes('Solo')) && J(after.dbs[OTHER]) === J(before.dbs[OTHER]), { tries, other: after.dbs[OTHER] });
  });

  const stillBound = async (when) => {
    const got = [await rowsOf(0), await rowsOf(1)]; const bars = [await bar(0), await bar(1)];
    check(`6 ${when} each block is still bound to its own database (rows and bar)`, J(Object.keys(got[0]).sort()) === J(Object.keys(snap().dbs[TASKS].rows).sort()) && got[0].Alpha?.Points === 13 && J(got[1]) === J(WANT_OTHER) && bars[0].includes(TASKS) && bars[1].includes(OTHER), { got, bars });
  };
  await part(6, async () => {
    await cmd('workbench.action.closeActiveEditor'); await until(async () => (await blocks().count()) === 0, 8000);
    await openPage(pageId, 3);
    await stillBound('after the page is closed and reopened');
  });
  await sleep(1500); await app.close(); app = null;
  await launch();
  await part(6, async () => { await openPage(pageId, 3); await stillBound('after the app is quit and launched again'); });

  await part(7, async () => {
    const before = snap();
    await openBlockList(block(1)); await block(1).getByRole('button', { name: /Choose Database/ }).click({ timeout: 20000 });
    await dialogs().last().waitFor(); await shot('3-dialog-bound');
    await pickInDialog('New Database'); await confirm();
    await until(async () => (await read(1, '#n')) !== null, 10000);
    const made = await until(() => Object.keys(snap().dbs).filter((t) => !(t in before.dbs)), 6000) ?? [];
    check('7 New Database makes one database, named after the app (Tracker), with Status (select), Due (date), Points (number), Notes (text)', made.length === 1 && made[0].includes('Tracker') && J([...snap().dbs[made[0]].cols].sort()) === J(['Due (date)', 'Notes (text)', 'Points (number)', 'Status (select)']), { made, cols: snap().dbs[made[0]]?.cols });
    const first = await call(1, 'rows');
    const add = await call(1, 'add', { title: 'First', values: { Status: 'Todo', Points: 4 } });
    const row = await until(() => J(snap().dbs[made[0]]?.rows) === J({ First: { Status: 'Todo', Points: 4 } }), 5000);
    check('7 the block is bound to it: rows() resolves [], add() resolves, and the row is in the new database in data.db', J(first.ok) === '[]' && add.ok?.title === 'First' && !!row && J(snap().dbs[OTHER]) === J(before.dbs[OTHER]), { first, add, rows: snap().dbs[made[0]]?.rows });
    await shot('4-new-database');
  });

  await part(8, async () => {
    void page.evaluate((id) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('canvas.deletePage', id); }, tasksId);
    await page.getByRole('button', { name: 'Move to Trash' }).click();
    const trashed = await until(() => all('SELECT is_archived AS a FROM pages WHERE id = ?', [tasksId])[0]?.a === 1, 8000);
    check('8 ground (holds today): Probe Tasks is in the Trash', !!trashed, snap().trash);
    const said = [await call(0, 'rows'), await call(0, 'add', { title: 'Late' }), await call(0, 'columns')];
    check('8 with its database in the Trash rows, add and columns reject with words that say so (not the words of no database chosen)', said.every((s) => /trash|gone|no longer|deleted|removed|not found|missing/i.test(s.rejected ?? '') && s.rejected !== unboundSaid), { said, unboundSaid });
    await bind(0, OTHER);
    const got = await rowsOf(0);
    check('8 Choose Database… then picks another: the app lists Probe Other', J(got) === J(WANT_OTHER) && (await bar(0)).includes(OTHER), { got, bar: await bar(0) });
  });
  await shot('5-end');
  check('9 no page errors (holds today)', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await app?.close().catch(() => {});
}
if (retried.length) console.log(`   note: clicks that first went to the page, not the frame (place: times made again): ${retried.join('; ')}`);
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
