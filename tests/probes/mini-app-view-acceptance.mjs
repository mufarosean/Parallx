// @acceptance: A Mini-App as a database view tab (Add a View…, parallx.data and parallx.state in a view, registerDatabaseView)
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   1  Add a View… lists Mini-App after the seven; picking it adds an active tab
//      named Mini-App with its own icon and a sandboxed app listing the rows.
//   2  parallx.data is on that database with no choosing: its own columns, the
//      rows the view's sort and filter give, add/update/remove seen in data.db
//      and in the Table view, a change from outside through onChange.
//   3  parallx.state is kept with the view: over a tab switch and a relaunch,
//      two views of one database each their own.
//   4  Edit Source (a named button reached by Tab) shows the text, Done draws
//      it. Locked: no Edit Source, state cannot be written, rows still read.
//   5  The frame is as wide as the view's body; a short app scrolls nowhere.
//   6  Rename, delete; Layout lists Mini-App, turns a Table view into it and
//      back without losing the source.
//   7  api.canvas.registerDatabaseView: a throwaway extension's view type is
//      offered and drawn; turned off, the tab stays with a note naming the
//      tool, its stored view untouched; on again it draws. A stored type no
//      tool provides is not drawn as a Table.
//   8  The seven built-in types still add and draw; no page errors.
// Lines marked (holds today) are the ground: true before the build as well.
// Menus, tabs and buttons are found by role and name; rows are read in data.db.
//
//   xvfb-run -a node tests/probes/mini-app-view-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot, setToolEnabled } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-view-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const EXT = 'probe-lab.viewlab'; const EXT_NAME = 'Probe View Lab'; const EXT_VIEW = 'Probe Tally'; const DRAWN = 'TALLY-RENDERED';
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(appRoot, 'data/extensions', EXT), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
// The throwaway extension: one view type through the planned contribution point. It does nothing where the point is missing.
await fs.writeFile(path.join(appRoot, 'data/extensions', EXT, 'parallx-manifest.json'), JSON.stringify({ manifestVersion: 1, id: EXT, name: EXT_NAME, version: '0.0.1', publisher: 'probe-lab', description: 'A tiny tool the acceptance probe installs: one database view type.', main: 'main.js', activationEvents: ['*'], engines: { parallx: '^0.1.0' }, contributes: {} }, null, 2));
await fs.writeFile(path.join(appRoot, 'data/extensions', EXT, 'main.js'), `export function activate(api, context) {
  if (typeof api.canvas?.registerDatabaseView !== 'function') return;
  context.subscriptions.push(api.canvas.registerDatabaseView({ typeId: '${EXT}.tally', label: '${EXT_VIEW}', icon: 'sigma',
    render(body) { const p = document.createElement('p'); p.textContent = '${DRAWN}'; body.appendChild(p); return { dispose() { p.remove(); } }; } }));
}
export function deactivate() {}
`);
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The app under test: #q takes a call as JSON (["data","update",id,{...}] or
// ["state","set",{...}]), Run makes it, #out says how it ended, #n counts calls
// ended; #chg counts onChange and #live is rows() read inside it; #ver is its mark.
const tracker = (mark, dataLine = '') => `title: Tracker ${mark}
${dataLine ? `${dataLine}\n` : ''}<label>Call <input id="q"></label> <button id="run" type="button">Run</button> <output id="n">0</output> <output id="chg">0</output> <i id="ver">${mark}</i>
<pre id="out"></pre><pre id="live"></pre>
<script>
const txt = (p) => p.then((v) => 'ok: ' + JSON.stringify(v === undefined ? null : v), (e) => 'rejected: ' + (e && e.message || e));
run.onclick = async () => { let r; try { const c = JSON.parse(q.value); r = await txt(Promise.resolve(parallx[c[0]][c[1]](...c.slice(2)))); } catch (e) { r = 'threw: ' + e.message; } out.textContent = r; n.textContent = +n.textContent + 1; };
try { parallx.data.onChange(async () => { live.textContent = await txt(parallx.data.rows()); chg.textContent = +chg.textContent + 1; }); } catch (e) { live.textContent = 'threw: ' + e.message; }
</script>`;

const problems = []; const errors = []; const retried = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 900)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const J = (v) => JSON.stringify(v);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SEVEN = ['Table', 'Board', 'List', 'Gallery', 'Calendar', 'Timeline', 'Chart'];

// ── data.db, read as the app left it ────────────────────────────────────────
const coreFile = path.join(workspace, '.parallx', 'data.db');
function all(sql, params = []) {
  if (!existsSync(coreFile)) return [];
  const d = new DatabaseSync(coreFile, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
/** A database's views as stored, in tab order. */
const views = (id) => all('SELECT id, name, type, filter_config, sort_config, config FROM database_views WHERE database_id = ? ORDER BY sort_order', [id]).map((v) => ({ ...v }));
/** A database's rows by title (not those in the Trash), each with its cells by column name. */
function stored(id) {
  const cols = all('SELECT id, name FROM database_properties WHERE database_id = ?', [id]);
  const out = {};
  for (const r of all('SELECT p.id, p.title FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0', [id])) {
    out[r.title] = {};
    for (const c of all('SELECT property_id, value FROM page_property_values WHERE database_id = ? AND page_id = ?', [id, r.id])) { let v = null; try { v = JSON.parse(c.value); } catch { v = c.value; } const name = cols.find((x) => x.id === c.property_id)?.name; if (name && v != null && v !== '') out[r.title][name] = v; }
  }
  return out;
}
const rowId = (id, title) => all('SELECT p.id FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.title = ?', [id, title])[0]?.id;
const trash = () => all('SELECT title FROM pages WHERE is_archived = 1').map((r) => r.title);

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => { const s = window.__parallx_workbench__?._services; return !!s?.get({ id: 'ICommandService' }).hasCommand?.('database.setCell') && !!s.get({ id: 'ILanguageModelToolsService' }).getTool('canvas_add_database_row'); }), 60000);
  await sleep(2500);
}
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const tool = (name, args) => page.evaluate(async ({ name, args }) => (await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool(name).handler(args, { isCancellationRequested: false })).content, { name, args });
async function makeDb(title, properties, rows) {
  const id = /\(id: ([^)]+)\)/.exec(await tool('canvas_create_database', { title, properties }))?.[1];
  for (const [rowTitle, values] of rows) await tool('canvas_add_database_row', { databaseId: id, title: rowTitle, values });
  return id;
}
const shot = (name) => screenshot(app, page, path.join(root, `${name}.png`), { keepFocus: true });

// ── The database's pane: tabs, menus and buttons by role and name ───────────
const pane = () => page.locator('.canvas-db-pane:visible').last();
const body = () => pane().locator('.canvas-db-body');
const bodyText = () => body().innerText().then((s) => s.trim(), () => '');
const grid = () => body().locator('[role="grid"]');
const button = (name) => pane().getByRole('button', { name, exact: true }).first();
const tabEls = () => pane().locator('.canvas-db-tabs').locator('button, [role="tab"]');
const tabNames = () => tabEls().evaluateAll((els) => els.map((e) => e.textContent.trim()).filter(Boolean));
const tab = (name) => tabEls().filter({ hasText: new RegExp(`^\\s*${esc(name)}\\s*$`) }).first();
const activeTab = () => pane().locator('.canvas-db-tabs').locator('[aria-selected="true"], [aria-current]:not([aria-current="false"]), .canvas-db-tab--active').first().textContent({ timeout: 2000 }).then((s) => s.trim(), () => null);
/** The tab of that name made the active one. False when there is none. */
async function go(name) { await closeMenus(); if (!(await tab(name).count())) return false; await tab(name).click(); const there = await until(async () => (await activeTab()) === name, 5000); await sleep(500); return !!there; }
async function openDb(id) { await cmd('canvas.openPage', id); await until(async () => (await tabEls().count()) > 0, 15000); await sleep(800); }
const menus = () => page.locator('[role="menu"]:visible');
const item = (name) => menus().last().locator('[role^="menuitem"]').filter({ hasText: new RegExp(`^\\W*${esc(name)}\\W*$`) }).first();
async function closeMenus() { for (let k = 0; k < 4 && (await menus().count()); k++) { await page.keyboard.press('Escape'); await sleep(200); } }
/** A pane button's menu opened and stepped into the named submenus. False when a step is not there. */
async function open(name, ...into) {
  await closeMenus();
  if (!(await button(name).count())) return false;
  await button(name).click();
  if (!(await until(() => menus().count(), 4000))) return false;
  for (const [k, n] of into.entries()) { if (!(await item(n).count())) return false; await item(n).click(); if (!(await until(async () => (await menus().count()) > k + 1, 4000))) return false; }
  return true;
}
/** The names in that menu, in order. */
async function listOf(name, ...into) { const got = (await open(name, ...into)) ? await menus().last().locator('[role^="menuitem"]').evaluateAll((els) => els.map((e) => e.textContent.replace('✓', '').trim())) : []; await closeMenus(); return got; }
/** The last name of `path` picked in that menu. False when it is not offered. */
async function choose(name, ...path) {
  const last = path.pop();
  if (!(await open(name, ...path)) || !(await item(last).count())) { await closeMenus(); return false; }
  await item(last).click(); await until(async () => !(await menus().count()), 4000); await sleep(700); return true;
}
/** Add a View… → `label`: whether it was offered, and the tab then active. */
async function addView(label) { const offered = await choose('Add a View…', label); await sleep(600); return { offered, active: await activeTab() }; }
async function rename(to) {
  if (!(await choose('View Settings…', 'Rename View…'))) return false;
  const box = page.getByRole('textbox', { name: 'View name' }).last(); await box.fill(to); await box.press('Enter');
  return !!(await until(async () => (await activeTab()) === to, 5000));
}

// ── The app in the view's body ──────────────────────────────────────────────
const frame = () => body().locator('iframe').first();
const inApp = () => body().frameLocator('iframe').first();
const read = (sel, ms = 5000) => inApp().locator(sel).textContent({ timeout: ms }).then((s) => s.trim(), () => null);
const ver = (mark) => until(async () => (await read('#ver', 1500)) === mark, 10000);
/** A real mouse click inside the frame, made again until the frame saw it (see mini-app-state-acceptance.mjs). */
async function tap(sel) {
  await frame().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  let was = null;
  const box = await until(async () => { const b = await inApp().locator(sel).boundingBox().catch(() => null); const still = was && b && was.x === b.x && was.y === b.y; was = b; return still ? b : null; }, 10000, 200);
  if (!box) throw new Error(`not found in the app: ${sel}`);
  const landed = () => inApp().locator('body').evaluate(() => { if (window.__probeDowns === undefined) { window.__probeDowns = 0; addEventListener('mousedown', () => { window.__probeDowns++; }, true); } return window.__probeDowns; });
  for (let k = 0; k < 8; k++) {
    const before = await landed();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if (await until(async () => (await landed()) > before, 800, 100)) { if (k) retried.push(`${sel}: ${k}`); return; }
  }
  throw new Error(`a click never reached the app: ${sel}`);
}
/** parallx[ns][name](...args) made in the view's app by typing it and pressing Run: { ok } | { rejected } | { threw }. */
async function call(...c) {
  if ((await read('#n', 3000)) === null) return { threw: 'the probe\'s app is not running in the view body' };
  try {
    const before = Number(await read('#n')); const text = JSON.stringify(c);
    for (let k = 0; k < 4; k++) { await tap('#q'); await page.keyboard.press('Control+A'); await page.keyboard.type(text); if ((await inApp().locator('#q').inputValue().catch(() => '')) === text) break; if (k === 3) throw new Error('typing never reached the app'); }
    await tap('#run');
    await until(async () => Number(await read('#n')) === before + 1, 8000);
    const said = (await read('#out')) ?? '';
    const [, how, rest] = /^(ok|rejected|threw): ([\s\S]*)$/.exec(said) ?? [null, 'threw', `nothing came back: ${said}`];
    return { [how]: how === 'ok' ? JSON.parse(rest) : rest };
  } catch (e) { return { threw: String(e?.message ?? e).split('\n')[0] }; }
}
const titles = async () => { const r = await call('data', 'rows'); return Array.isArray(r.ok) ? r.ok.map((x) => x.title) : r; };
/** Edit Source, the text replaced, Done: the text Edit Source showed, or null when there is no such button. */
async function editSource(src, mark) {
  if (!(await button('Edit Source').count())) return null;
  await button('Edit Source').click();
  const area = pane().locator('textarea').first(); await area.waitFor();
  const was = await area.inputValue();
  if (src === null) { await button('Done').click(); return was; }
  await area.click(); await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), src);
  await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V');
  await button('Done').click(); await ver(mark);
  return was;
}
/** Tab from the first view tab until a button of this name has focus: how many presses, 0 when 40 were not enough. */
async function tabTo(name) {
  await tabEls().first().focus();
  for (let k = 1; k <= 40; k++) { await page.keyboard.press('Tab'); if (await page.evaluate((name) => { const a = document.activeElement; return !!a && (a.tagName === 'BUTTON' || a.getAttribute('role') === 'button') && (a.getAttribute('aria-label') || a.textContent || '').trim() === name; }, name)) return k; }
  return 0;
}
/** A numbered part of the probe: what throws in it is that part's failure, and the next part still runs. */
async function part(n, fn) { try { await fn(); } catch (e) { check(`${n} ran to its end`, false, String(e?.message ?? e).split('\n')[0]); await closeMenus().catch(() => {}); } }

const TASKS = 'Probe Fruit'; const OTHER = 'Probe Other'; const A = 'App A'; const B = 'App B';
let tasksId; let otherId; let ids = {}; let scoreId; let addNames = [];

try {
  await launch();
  tasksId = await makeDb(TASKS, [{ name: 'State', type: 'select', options: ['Todo', 'Doing', 'Done'] }, { name: 'Score', type: 'number' }, { name: 'Notes', type: 'text' }],
    [['Plum', { State: 'Todo', Score: 3, Notes: 'n-plum' }], ['Pear', { State: 'Doing', Score: 5 }], ['Apple', { State: 'Done', Score: 8 }]]);
  otherId = await makeDb(OTHER, [{ name: 'Status', type: 'select', options: ['Open'] }, { name: 'Due', type: 'date' }], [['Solo', { Status: 'Open', Due: '2027-01-05' }]]);
  await until(() => Object.keys(stored(tasksId)).length === 3 && Object.keys(stored(otherId)).length === 1);
  scoreId = all('SELECT id FROM database_properties WHERE database_id = ? AND name = ?', [tasksId, 'Score'])[0]?.id;
  // An installed extension starts turned off: it is turned on as he would in Settings, before anything is asked of it.
  const turnedOn = await setToolEnabled(page, EXT, true); await sleep(2500);
  await openDb(tasksId);
  addNames = await listOf('Add a View…');
  const ground = { tabs: await tabNames(), active: await activeTab(), grid: await until(async () => /Plum[\s\S]*Pear[\s\S]*Apple/.test(await grid().innerText().catch(() => '')), 8000), addNames, views: views(tasksId).map((v) => v.type) };
  check('0 ground (holds today): the database opens on its Table view with Plum, Pear, Apple, and Add a View… starts with the seven types in order', J(ground.tabs) === J(['Table']) && ground.active === 'Table' && !!ground.grid && J(addNames.slice(0, 7)) === J(SEVEN), ground);

  await part(1, async () => {
    check('1 Add a View… lists Mini-App right after the seven built-in types', addNames[7] === 'Mini-App', addNames);
    const before = views(tasksId);
    const added = await addView('Mini-App');
    const now = views(tasksId).filter((v) => !before.some((b) => b.id === v.id));
    const icons = await tabEls().evaluateAll((els) => els.filter((e) => e.textContent.trim()).map((e) => e.querySelector('svg')?.innerHTML ?? ''));
    check('1 picking it adds a tab named Mini-App, makes it the active tab, and stores one new view that is none of the seven types', added.offered && added.active === 'Mini-App' && J(await tabNames()) === J(['Table', 'Mini-App']) && now.length === 1 && now[0].name === 'Mini-App' && !SEVEN.map((s) => s.toLowerCase()).includes(now[0].type), { added, tabs: await tabNames(), now });
    check('1 its tab has an icon, and not the Table tab\'s', added.active === 'Mini-App' && icons.length === 2 && !!icons[1] && icons[1] !== icons[0], icons.map((s) => s.slice(0, 80)));
    const sandbox = await frame().getAttribute('sandbox', { timeout: 8000 }).catch(() => null);
    const shown = await until(async () => { const t = await inApp().locator('body').innerText({ timeout: 1500 }).catch(() => ''); return ['Plum', 'Pear', 'Apple'].every((x) => t.includes(x)) && t; }, 10000);
    check('1 the view\'s body runs an app in a sandboxed frame (scripts, no same origin) that shows the rows\' titles', typeof sandbox === 'string' && /allow-scripts/.test(sandbox) && !/allow-same-origin/.test(sandbox) && !!shown, { sandbox, body: await bodyText() });
    await shot('1-starter');
  });

  await part(4, async () => {
    const presses = await tabTo('Edit Source');
    if (presses) await page.keyboard.press('Enter');
    const text = presses ? await pane().locator('textarea').first().inputValue({ timeout: 4000 }).catch(() => null) : null;
    check('4 Edit Source is a named button reached by Tab; Enter on it shows the source text (it starts with title:)', presses > 0 && /^\s*title:/.test(text ?? ''), { presses, text: text?.slice(0, 200) });
    if (text !== null) { await shot('2-edit-source'); await button('Done').click(); }
    await editSource(tracker('A1'), 'A1');
    check('4 Done draws the new app (its mark is A1), and Edit Source then shows the text it was given', (await read('#ver')) === 'A1' && (await editSource(null))?.trim() === tracker('A1'), { ver: await read('#ver'), tabs: await tabNames() });
  });

  await part(5, async () => {
    await ver('A1');
    const box = await body().evaluate((b) => { const f = b.querySelector('iframe'); if (!f) return null; const s = getComputedStyle(b); const inner = b.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); let scrollers = 0; for (let p = f.parentElement; p; p = p.parentElement) { if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) scrollers++; if (p === b) break; } return { frame: Math.round(f.getBoundingClientRect().width), body: Math.round(inner), scrollers }; });
    const inner = await inApp().locator('body').evaluate(() => ({ view: innerHeight, scroll: document.documentElement.scrollHeight }), null, { timeout: 4000 }).catch(() => null);
    check('5 the frame is as wide as the view\'s body (within 8 px)', !!box && box.body > 300 && Math.abs(box.frame - box.body) <= 8, box);
    check('5 a short app has no scrollbar of its own: nothing scrolls inside the frame or between it and the body', !!box && !!inner && box.scrollers === 0 && inner.scroll <= inner.view + 1, { box, inner });
  });

  await part(6, async () => {
    const did = (await activeTab()) === 'Mini-App' && await rename(A);
    check('6 Rename View… renames the Mini-App view (tab and data.db say App A) and the app is still there', !!did && J(await tabNames()) === J(['Table', A]) && views(tasksId).some((v) => v.name === A) && (await read('#ver')) === 'A1', { tabs: await tabNames(), stored: views(tasksId).map((v) => v.name) });
  });

  await part(2, async () => {
    const cols = (await call('data', 'columns')).ok; const types = Object.fromEntries((Array.isArray(cols) ? cols : []).map((c) => [c.name, c.type]));
    check('2 with no choosing step and no data: line, columns() gives the database\'s own: State (select), Score (number), Notes (text)', types.State === 'select' && types.Score === 'number' && types.Notes === 'text', cols ?? 'no columns');
    const r = await call('data', 'rows'); ids = Object.fromEntries((r.ok ?? []).map((x) => [x.title, x.id]));
    check('2 rows() gives the three rows in the view\'s order (Plum, Pear, Apple) with values under those names', J((r.ok ?? []).map((x) => x.title)) === J(['Plum', 'Pear', 'Apple']) && r.ok[0].values?.Score === 3 && r.ok[0].values?.State === 'Todo' && r.ok[0].values?.Notes === 'n-plum' && Object.values(ids).every((x) => typeof x === 'string' && x), r);
    // The view's own sort and filter, set with the toolbar: Sort → Add Sort (Name, ascending); Filter → Name is Pear.
    const onA = (await activeTab()) === A;
    if (onA) { await button('Sort').click(); await page.getByRole('button', { name: 'Add Sort', exact: true }).click(); await sleep(900); }
    const sorted = await titles();
    check('2 after the view is sorted by Name, rows() is Apple, Pear, Plum', J(sorted) === J(['Apple', 'Pear', 'Plum']) && J(JSON.parse(views(tasksId).find((v) => v.name === A)?.sort_config ?? '[]').map((s) => s.dir)) === J(['asc']), { sorted, stored: views(tasksId) });
    if (onA) { await button('Filter').click(); await page.getByRole('textbox', { name: 'Filter value' }).fill('Pear'); await page.getByRole('button', { name: 'Add Filter', exact: true }).click(); await sleep(900); }
    const filtered = await titles();
    await go('Table'); const tableSees = await grid().innerText().catch(() => ''); await go(A);
    check('2 after the view is filtered to Name is Pear, rows() is Pear alone (the Table view still shows all three)', J(filtered) === J(['Pear']) && ['Plum', 'Pear', 'Apple'].every((x) => tableSees.includes(x)), { filtered, tableSees });
    if (onA) { await pane().getByRole('button', { name: 'Remove filter' }).first().click(); await sleep(900); }
    check('2 with the filter removed rows() is the three again, still sorted', J(await titles()) === J(['Apple', 'Pear', 'Plum']), await titles());

    await editSource(tracker('A2', 'data: State (select), Score (number)'), 'A2');
    const declared = (await call('data', 'columns')).ok; const dTypes = Object.fromEntries((Array.isArray(declared) ? declared : []).map((c) => [c.name, c.type]));
    const dRows = await call('data', 'rows');
    check('2 an app that declares data: State (select), Score (number) gets those columns and its rows under those names, with no choosing', dTypes.State === 'select' && dTypes.Score === 'number' && (dRows.ok ?? []).find((x) => x.title === 'Apple')?.values?.Score === 8 && (dRows.ok ?? []).find((x) => x.title === 'Apple')?.values?.State === 'Done', { declared, dRows });

    const did = [await call('data', 'update', ids.Pear, { values: { Score: 13 } }), await call('data', 'add', { title: 'Lime', values: { State: 'Todo', Score: 2 } }), await call('data', 'remove', ids.Plum)];
    const want = { Pear: { State: 'Doing', Score: 13 }, Lime: { State: 'Todo', Score: 2 }, Apple: { State: 'Done', Score: 8 } };
    const inDb = await until(() => J(Object.keys(stored(tasksId)).sort()) === J(['Apple', 'Lime', 'Pear']) && Object.entries(want).every(([t, v]) => stored(tasksId)[t].Score === v.Score && stored(tasksId)[t].State === v.State) && trash().includes('Plum'), 5000);
    check('2 update, add and remove from the app resolve and are in data.db: Pear has Score 13, Lime is a row, Plum is in the Trash', did.every((d) => 'ok' in d) && did[1].ok?.title === 'Lime' && !!inDb, { did, stored: stored(tasksId), trash: trash() });
    check('2 rows() afterwards: Apple, Lime, Pear in the view\'s order', J(await titles()) === J(['Apple', 'Lime', 'Pear']), await titles());
    await go('Table');
    const seen = await until(async () => { const t = await grid().innerText().catch(() => ''); return /Lime/.test(t) && /\b13\b/.test(t) && !/Plum/.test(t) && t; }, 6000);
    check('2 the Table view of the same database shows the change (Lime, 13, no Plum)', 'ok' in did[0] && !!seen, await bodyText());
    // A change made in the Table view: its own cell command, on the Table tab, then on the app's tab while the app runs.
    await cmd('database.setCell', rowId(tasksId, 'Apple'), scoreId, 21); await until(() => stored(tasksId).Apple?.Score === 21, 5000);
    await go(A);
    const back = await call('data', 'rows');
    check('2 a cell set in the Table view is what the app reads when its tab is shown again (Apple, Score 21)', (back.ok ?? []).find((x) => x.title === 'Apple')?.values?.Score === 21, back);
    const hasFrame = await frame().evaluate((el) => { el.__probeSame = true; return true; }, null, { timeout: 3000 }).catch(() => false);
    const was = { chg: Number(await read('#chg')), n: await read('#n') };
    await cmd('database.setCell', rowId(tasksId, 'Pear'), scoreId, 34);
    const byCell = await until(async () => /"Score":34\b/.test((await read('#live')) ?? ''), 6000);
    await tool('canvas_add_database_row', { databaseId: tasksId, title: 'Kiwi', values: { Score: 55 } });
    const byRow = await until(async () => /Kiwi/.test((await read('#live')) ?? ''), 6000);
    const now = { hasFrame, byCell: !!byCell, byRow: !!byRow, chg: Number(await read('#chg')), n: await read('#n'), same: hasFrame && await frame().evaluate((el) => el.__probeSame === true), live: await read('#live'), was };
    check('2 a cell set outside the app while it runs reaches it through onChange (Pear, Score 34), and so does a new row (Kiwi)', now.byCell && now.byRow && stored(tasksId).Pear?.Score === 34, now);
    check('2 with no reload: the same frame, its count of calls as it was', now.byCell && now.same && now.n === was.n && now.chg >= was.chg + 2, now);
  });

  await part(3, async () => {
    await go(A);
    const fresh = await call('state', 'get'); const set = await call('state', 'set', { n: 1, who: 'A' });
    await go('Table'); await go(A);
    const kept = await call('state', 'get');
    check('3 state.get() is null in a new view; a value set is there after the tab was switched away and back', fresh.ok === null && 'ok' in fresh && 'ok' in set && J(kept.ok) === J({ n: 1, who: 'A' }), { fresh, set, kept });
    const added = await addView('Mini-App'); const named = added.offered && await rename(B);
    await editSource(tracker('B1'), 'B1');
    const freshB = await call('state', 'get'); await call('state', 'set', { n: 2 });
    await go(A); const a = await call('state', 'get'); const verA = await read('#ver');
    await go(B); const b = await call('state', 'get');
    check('3 a second Mini-App view of the same database starts with none and each keeps its own (and its own source)', !!named && 'ok' in freshB && freshB.ok === null && J(a.ok) === J({ n: 1, who: 'A' }) && J(b.ok) === J({ n: 2 }) && verA === 'A2' && (await read('#ver')) === 'B1', { added, named, freshB, a, b, verA });
  });

  await part(6, async () => {
    await go('Table');
    const onTable = await listOf('View Settings…'); const layout = await listOf('View Settings…', 'Layout');
    await go(A);
    const onApp = await listOf('View Settings…');
    check('6 View Settings… › Layout lists Mini-App after the seven', J(layout.slice(0, 8)) === J([...SEVEN, 'Mini-App']), layout);
    check('6 a Mini-App view\'s settings offer Rename View… and Delete View, and Duplicate if a Table view\'s do (today no view can be duplicated)', (await activeTab()) === A && (await read('#ver')) === 'A2' && onApp.includes('Rename View…') && onApp.includes('Delete View') && (!onTable.some((n) => /Duplicate/.test(n)) || onApp.some((n) => /Duplicate/.test(n))), { onApp, onTable });
    const flip = await addView('Table'); await rename('Flip');
    const toApp = await choose('View Settings…', 'Layout', 'Mini-App');
    const runs = toApp && await until(async () => /Apple/.test(await inApp().locator('body').innerText({ timeout: 1500 }).catch(() => '')), 10000);
    check('6 Layout turns a Table view into a Mini-App view: a running app that shows the rows', flip.active === 'Table' && !!runs && !(await grid().count()), { flip, toApp, body: await bodyText() });
    await editSource(tracker('F1'), 'F1');
    const toTable = await choose('View Settings…', 'Layout', 'Table');
    const table = toTable && await until(async () => /Apple/.test(await grid().innerText().catch(() => '')), 6000);
    const again = await choose('View Settings…', 'Layout', 'Mini-App');
    check('6 back to Table it draws the table; to Mini-App again its source is not lost (mark F1)', !!table && again && !!(await ver('F1')), { toTable, again, ver: await read('#ver', 1500), body: await bodyText() });
    const before = views(tasksId).map((v) => v.name);
    const gone = (await activeTab()) === 'Flip' && !!(await ver('F1')) && await choose('View Settings…', 'Delete View');
    check('6 Delete View removes a Mini-App view: its tab and its stored view are gone, the others stay', !!gone && !!(await until(async () => J(await tabNames()) === J(['Table', A, B]), 5000)) && J(views(tasksId).map((v) => v.name)) === J(before.filter((n) => n !== 'Flip')), { tabs: await tabNames(), stored: views(tasksId).map((v) => v.name), before });
  });

  await part(7, async () => {
    const dts = readFileSync(path.join(repo, 'src/api/parallx.d.ts'), 'utf8');
    check('7 src/api/parallx.d.ts documents registerDatabaseView in the canvas API', /\*\/\s*(export function )?registerDatabaseView\s*\(/.test(dts), 'no registerDatabaseView with a comment above it');
    check('7 the throwaway extension\'s view type is in Add a View… under its label', turnedOn === true && addNames.includes(EXT_VIEW), { turnedOn, addNames });
    const added = await addView(EXT_VIEW);
    const drew = added.offered && await until(async () => (await bodyText()).includes(DRAWN), 6000);
    check('7 a view of that type is the active tab and its body shows what the extension rendered', added.active === EXT_VIEW && !!drew, { added, body: await bodyText() });
    const before = views(tasksId).find((v) => v.name === EXT_VIEW); const errs = errors.length;
    await setToolEnabled(page, EXT, false);
    const note = await until(async () => { const t = await bodyText(); return !t.includes(DRAWN) && t.includes(EXT_NAME) && /\boff\b|disabled|enable|not running|turn(ed)? (it )?on/i.test(t) && t; }, 8000);
    check('7 with the extension turned off the tab is still there and its body is a note naming the tool and saying it is off, with no error', !!drew && !!note && (await tabNames()).includes(EXT_VIEW) && errors.length === errs, { body: await bodyText(), tabs: await tabNames(), errors: errors.slice(errs) });
    await shot('4-tool-off');
    check('7 the view is not drawn as a Table, its stored view is untouched, and Add a View… no longer offers the type', !!drew && !(await grid().count()) && !!before && J(views(tasksId).find((v) => v.id === before.id)) === J(before) && before.type !== 'table' && !(await listOf('Add a View…')).includes(EXT_VIEW), { before, now: views(tasksId).find((v) => v.name === EXT_VIEW), grid: await grid().count() });
    await setToolEnabled(page, EXT, true);
    check('7 turned on again it draws again, with no restart', !!drew && !!(await until(async () => (await bodyText()).includes(DRAWN), 8000)), await bodyText());
  });

  await part(8, async () => {
    await openDb(otherId);
    const got = [];
    for (const label of SEVEN) { const a = await addView(label); const b = await body().evaluate((el) => ({ kids: el.children.length, h: Math.round(el.getBoundingClientRect().height), frames: el.querySelectorAll('iframe').length })).catch(() => null); got.push({ label, ...a, ...b }); }
    const types = views(otherId).map((v) => v.type);
    check('8 each of the seven built-in types adds a view, becomes the active tab and draws (holds today)', got.every((g) => g.offered && g.active === g.label && g.kids > 0 && g.h > 20 && g.frames === 0) && J(types) === J(['table', ...SEVEN.map((s) => s.toLowerCase())]), { got, types });
    const added = await addView('Mini-App');
    const text = added.offered ? await until(async () => { const t = await inApp().locator('body').innerText({ timeout: 1500 }).catch(() => ''); return t.includes('Solo') && t; }, 10000) : null;
    check('2 a Mini-App view on another database shows that database\'s rows (Solo) and none of the first', !!text && !/Apple|Pear|Lime|Kiwi/.test(text), { added, text });
  });

  // Quit; a view of a type no tool provides is put in data.db; launch again.
  await sleep(1500); await app.close(); app = null;
  { const d = new DatabaseSync(coreFile); d.prepare('INSERT INTO database_views (id, database_id, name, type, sort_order) VALUES (?, ?, ?, ?, ?)').run('probe-orphan', tasksId, 'Orphan', 'nobody.here.view', 99); d.close(); }
  await launch(); await openDb(tasksId);

  await part(3, async () => {
    const a = (await go(A)) && !!(await ver('A2')) && await call('state', 'get');
    const b = (await go(B)) && !!(await ver('B1')) && await call('state', 'get');
    check('3 after the app is quit and launched again each view has its source and its own state', J(a?.ok) === J({ n: 1, who: 'A' }) && J(b?.ok) === J({ n: 2 }), { a, b, tabs: await tabNames() });
  });

  await part(7, async () => {
    const tally = (await tabNames()).includes(EXT_VIEW) && (await go(EXT_VIEW)) && await until(async () => (await bodyText()).includes(DRAWN), 8000);
    check('7 after a relaunch the extension\'s view draws again', !!tally, { tabs: await tabNames(), body: await bodyText() });
    const there = (await tabNames()).includes('Orphan') && await go('Orphan');
    const text = await bodyText();
    check('7 ground (holds today): the stored view of a type no tool provides has its tab', !!there, await tabNames());
    check('7 it is not drawn as a Table (no grid, no rows): its body says the view is not available, and its stored type is kept', !!there && !(await grid().count()) && !/Apple|Pear/.test(text) && text.length > 10 && views(tasksId).find((v) => v.id === 'probe-orphan')?.type === 'nobody.here.view', { text, grid: await grid().count(), stored: views(tasksId).find((v) => v.id === 'probe-orphan') });
    await shot('5-orphan');
  });

  await part(4, async () => {
    await go(A); await ver('A2'); await shot('3-app-a');
    const had = await button('Edit Source').count();
    const locked = await choose('Database Menu…', 'Lock Database');
    check('4 ground (holds today): Lock Database locks it (data.db)', locked && !!(await until(() => all('SELECT is_locked AS l FROM databases WHERE id = ?', [tasksId])[0]?.l === 1, 5000)), locked);
    await sleep(800); await ver('A2');
    const noEdit = !(await button('Edit Source').count());
    const reads = await titles(); const set = await call('state', 'set', { n: 99 });
    await go('Table'); await go(A);
    const kept = await call('state', 'get');
    await choose('Database Menu…', 'Unlock Database'); await sleep(800);
    const backAgain = await button('Edit Source').count();
    check('4 on a locked database the Mini-App view has no Edit Source (it has one before, and again once unlocked)', had > 0 && noEdit && backAgain > 0, { had, noEdit, backAgain });
    check('4 locked, the app still reads rows but cannot write state: a set is not kept', Array.isArray(reads) && reads.includes('Apple') && J(kept.ok) === J({ n: 1, who: 'A' }), { reads, set, kept });
  });
  check('8 no page errors (holds today)', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await app?.close().catch(() => {});
}
if (retried.length) console.log(`   note: clicks that first went to the page, not the frame (place: times made again): ${retried.join('; ')}`);
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
