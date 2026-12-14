// @acceptance: A Mini-App in a row's page layout (Add a Section…, parallx.data.row(), one source and one state for the database, registerRowSection)
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   1  The Properties panel's header has Add a Section…; its menu (named Add a
//      Section) lists what the running tools offer, Mini-App among them.
//   2  Picked: a region between the panel and the page's content, on every row
//      of that database, on no other page; kept in databases.config (rowSections).
//   3  Its app runs sandboxed and shows this row: data.row(), rows(), update seen
//      in the panel, a panel change seen through onChange; another row, that row.
//   4  One source and one parallx.state for the database, on every row's page.
//   5  Remove Section: gone from every row's page and from databases.config.
//   6  Locked: shown and running; nothing to add, edit or remove; state is not
//      written, rows still are.
//   7  api.canvas.registerRowSection: a throwaway extension's section is offered
//      while it is on, draws with each row's id, keeps setConfig; off, a note.
//   8  Keyboard: Tab, Enter, arrows; names; focus shown. No page errors.
// Lines marked (holds today) are the ground: true before the build as well.
// The app's update is called as the view's is today: update(id, { values: { Column: value } }).
//
//   xvfb-run -a node tests/probes/mini-app-row-section-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot, setToolEnabled } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-row-section-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const APP = 'parallx.chat.app'; const ADD = 'Add a Section…';
const EXT = 'probe-lab.sectionlab'; const EXT_NAME = 'Probe Section Lab'; const STRIP = `${EXT}.strip`; const STRIP_LABEL = 'Probe Strip';
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(appRoot, 'data/extensions', EXT), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
// The throwaway extension: one kind of row section. It draws STRIP|<rowId>|<databaseId>|<what it keeps>|<editable or locked>, and Mark keeps the row it was pressed on.
await fs.writeFile(path.join(appRoot, 'data/extensions', EXT, 'parallx-manifest.json'), JSON.stringify({ manifestVersion: 1, id: EXT, name: EXT_NAME, version: '0.0.1', publisher: 'probe-lab', description: 'A tiny tool the acceptance probe installs: one row section.', main: 'main.js', activationEvents: ['*'], engines: { parallx: '^0.1.0' }, contributes: {} }, null, 2));
await fs.writeFile(path.join(appRoot, 'data/extensions', EXT, 'main.js'), `export function activate(api, context) {
  if (typeof api.canvas?.registerRowSection !== 'function') return;
  context.subscriptions.push(api.canvas.registerRowSection({ typeId: '${STRIP}', label: '${STRIP_LABEL}', icon: 'square',
    render(body, ctx) {
      const p = document.createElement('p'); const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Mark';
      const draw = () => { p.textContent = ['STRIP', ctx.rowId, ctx.databaseId, (ctx.config && ctx.config.mark) || 'none', ctx.editable ? 'editable' : 'locked'].join('|'); };
      b.onclick = () => { Promise.resolve(ctx.setConfig({ mark: 'from-' + ctx.rowId })).catch(() => {}); };
      draw(); body.append(p, b);
      return { update: draw, dispose() { p.remove(); b.remove(); } };
    } }));
}
export function deactivate() {}
`);
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The app under test: #q takes a call as JSON (["data","row"] or ["state","set",{...}]), Run makes it, #out says how
// it ended, #n counts calls ended; #chg counts onChange and #live is row() read inside it; #ver is its mark.
const tracker = (mark) => `title: Tracker ${mark}
<label>Call <input id="q"></label> <button id="run" type="button">Run</button> <output id="n">0</output> <output id="chg">0</output> <i id="ver">${mark}</i>
<pre id="out"></pre><pre id="live"></pre>
<script>
const txt = (p) => p.then((v) => 'ok: ' + JSON.stringify(v === undefined ? null : v), (e) => 'rejected: ' + (e && e.message || e));
run.onclick = async () => { let r; try { const c = JSON.parse(q.value); r = await txt(Promise.resolve(parallx[c[0]][c[1]](...c.slice(2)))); } catch (e) { r = 'threw: ' + e.message; } out.textContent = r; n.textContent = +n.textContent + 1; };
try { parallx.data.onChange(async () => { try { live.textContent = await txt(Promise.resolve(parallx.data.row())); } catch (e) { live.textContent = 'threw: ' + e.message; } chg.textContent = +chg.textContent + 1; }); } catch (e) { live.textContent = 'threw: ' + e.message; }
</script>`;

const problems = []; const errors = []; const retried = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 900)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const J = (v) => JSON.stringify(v);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── data.db, read as the app left it ────────────────────────────────────────
const coreFile = path.join(workspace, '.parallx', 'data.db');
function all(sql, params = []) {
  if (!existsSync(coreFile)) return [];
  const d = new DatabaseSync(coreFile, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const configText = (id) => all('SELECT config FROM databases WHERE id = ?', [id])[0]?.config ?? '';
/** The database's sections as stored: databases.config › rowSections ([] when none). */
const sections = (id) => { try { const s = JSON.parse(configText(id) || '{}').rowSections; return Array.isArray(s) ? s : []; } catch { return []; } };
const kinds = (id) => [APP, STRIP].filter((t) => sections(id).some((s) => J(s).includes(`"${t}"`)));
const rowId = (id, title) => all('SELECT p.id FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.title = ?', [id, title])[0]?.id;
/** One stored cell of a row, by column name. */
function cell(id, title, column) {
  const v = all('SELECT v.value FROM page_property_values v JOIN database_properties c ON c.id = v.property_id AND c.database_id = v.database_id WHERE v.database_id = ? AND v.page_id = ? AND c.name = ?', [id, rowId(id, title), column])[0]?.value;
  try { return JSON.parse(v); } catch { return v ?? null; }
}
const pageIds = () => all('SELECT id FROM pages').map((r) => r.id);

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

// ── A row's page: its Properties panel, its sections, the menu ──────────────
const bar = () => page.locator('.canvas-property-bar:visible').last();
const prop = (name) => bar().locator(`.canvas-property-row[data-property-key="${name}"] input.canvas-prop-input`).first();
const propValue = (name) => prop(name).inputValue({ timeout: 2000 }).catch(() => null);
const section = (type = APP) => page.locator(`.canvas-row-section[data-section-type="${type}"]:visible`).first();
const count = (type) => page.locator(type ? `.canvas-row-section[data-section-type="${type}"]:visible` : '.canvas-row-section:visible').count();
const text = (type) => section(type).innerText({ timeout: 2000 }).then((s) => s.trim(), () => '');
const addBtn = () => bar().locator('.canvas-property-bar__header').getByRole('button', { name: ADD, exact: true });
const button = (name, type = APP) => section(type).getByRole('button', { name, exact: true }).and(page.locator(':visible'));
const menus = () => page.locator('[role="menu"]:visible');
const item = (name) => menus().last().locator('[role^="menuitem"]').filter({ hasText: new RegExp(`^\\W*${esc(name)}\\W*$`) }).first();
async function closeMenus() { for (let k = 0; k < 4 && (await menus().count()); k++) { await page.keyboard.press('Escape'); await sleep(200); } }
async function closeAll() { await closeMenus(); await sleep(900); for (let k = 0; k < 8 && (await page.locator('.canvas-editor-wrapper:visible, .canvas-db-pane:visible').count()); k++) { await cmd('workbench.action.closeActiveEditor'); await sleep(450); } }
/** A page opened alone, as an ordinary canvas page; for a row, once its panel shows. */
async function openPage(id, isRow = true) { await closeAll(); await cmd('canvas.openPage', id); await until(() => page.locator('.canvas-editor-wrapper:visible').count(), 15000); if (isRow) await until(() => bar().count(), 10000); await sleep(1200); }
/** Add a Section… opened with the mouse: the menu's name and its items' names, or null when there is no such button. */
async function menuOf() {
  await closeMenus();
  if (!(await addBtn().count())) return null;
  await addBtn().first().click();
  if (!(await until(() => menus().count(), 4000))) return { name: null, items: [] };
  const got = { name: await menus().last().getAttribute('aria-label'), items: await menus().last().locator('[role^="menuitem"]').evaluateAll((els) => els.map((e) => e.textContent.trim())) };
  await closeMenus(); return got;
}
/** `label` picked in Add a Section… with the mouse. False when it is not offered. */
async function add(label) {
  await closeMenus();
  if (!(await addBtn().count())) return false;
  await addBtn().first().click(); await until(() => menus().count(), 4000);
  if (!(await item(label).count())) { await closeMenus(); return false; }
  await item(label).click(); await sleep(900); return true;
}
/** What the section is to a screen reader and where it sits: after the panel, before the page's content. */
const placed = (type) => section(type).evaluate((el) => {
  const wrap = el.closest('.canvas-editor-wrapper') ?? document; const bar = wrap.querySelector('.canvas-property-bar'); const content = wrap.querySelector('.ProseMirror, .tiptap');
  const after = (a, b) => !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const r = el.getBoundingClientRect(), b = bar?.getBoundingClientRect(), c = content?.getBoundingClientRect();
  return { role: el.getAttribute('role') ?? el.tagName.toLowerCase(), name: el.getAttribute('aria-label') ?? document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent.trim() ?? null,
    afterPanel: after(bar, el) && !!b && r.top >= b.bottom - 1, beforeContent: after(el, content) && !!c && r.bottom <= c.top + 1, height: Math.round(r.height) };
}, null, { timeout: 3000 }).catch(() => null);
const isRegion = (p, name) => !!p && (p.role === 'region' || p.role === 'section') && p.name === name;
/** Remove Section pressed, and whatever it asks answered yes. False when there is no such button. */
async function remove(type) {
  if (!(await button('Remove Section', type).count())) return false;
  await button('Remove Section', type).first().click(); await sleep(600);
  const yes = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').getByRole('button', { name: /^(Remove|Remove Section|Delete|OK|Yes)$/ });
  if (await yes.count()) await yes.first().click();
  await until(async () => !(await count(type)), 5000); return true;
}

// ── Keys ────────────────────────────────────────────────────────────────────
const active = () => page.evaluate(() => { const a = document.activeElement; if (!a) return null; const s = getComputedStyle(a); return { button: a.tagName === 'BUTTON' || a.getAttribute('role') === 'button', name: (a.getAttribute('aria-label') || a.textContent || '').trim(), tag: a.tagName, label: a.getAttribute('aria-label'), inSection: a.closest('.canvas-row-section')?.getAttribute('data-section-type') ?? null, inHeader: !!a.closest('.canvas-property-bar__header'), shown: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' }; });
/** `key` pressed until `is(active)` holds: { presses, ...active } or null after `max`. */
async function press(key, is, max) { for (let k = 1; k <= max; k++) { await page.keyboard.press(key); const a = await active(); if (a && is(a)) return { presses: k, ...a }; } return null; }
const focusFirstInPanel = () => bar().locator('.canvas-property-bar__body').locator('input, button, [tabindex="0"]').first().evaluate((el) => el.focus());
/** Tab, from the panel's first control, until a button of this name inside that section has focus. */
async function tabTo(name, type = APP) { await closeMenus(); await focusFirstInPanel(); return press('Tab', (a) => a.button && a.name === name && a.inSection === type, 60); }

// ── The app in the Mini-App section ─────────────────────────────────────────
const frame = () => section().locator('iframe').first();
const inApp = () => section().frameLocator('iframe').first();
const read = (sel, ms = 5000) => inApp().locator(sel).textContent({ timeout: ms }).then((s) => s.trim(), () => null);
const ver = (mark) => until(async () => (await read('#ver', 1500)) === mark, 10000);
const appText = () => until(() => inApp().locator('body').innerText({ timeout: 1500 }).then((t) => t.trim(), () => ''), 10000);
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
/** parallx[ns][name](...args) made in the section's app by typing it and pressing Run: { ok } | { rejected } | { threw }. */
async function call(...c) {
  if ((await read('#n', 3000)) === null) return { threw: 'the probe\'s app is not running in a Mini-App section of this page' };
  try {
    const before = Number(await read('#n')); const typed = JSON.stringify(c);
    for (let k = 0; k < 4; k++) { await tap('#q'); await page.keyboard.press('Control+A'); await page.keyboard.type(typed); if ((await inApp().locator('#q').inputValue().catch(() => '')) === typed) break; if (k === 3) throw new Error('typing never reached the app'); }
    await tap('#run');
    await until(async () => Number(await read('#n')) === before + 1, 8000);
    const said = (await read('#out')) ?? '';
    const [, how, rest] = /^(ok|rejected|threw): ([\s\S]*)$/.exec(said) ?? [null, 'threw', `nothing came back: ${said}`];
    return { [how]: how === 'ok' ? JSON.parse(rest) : rest };
  } catch (e) { return { threw: String(e?.message ?? e).split('\n')[0] }; }
}
/** Edit Source, the text replaced, Done (all with the mouse): false when there is no Edit Source. */
async function editSource(src, mark) {
  if (!(await button('Edit Source').count())) return false;
  await button('Edit Source').first().click();
  const area = section().locator('textarea').first(); await area.waitFor(); await area.click();
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), src);
  await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V');
  await button('Done').first().click();
  return !!(await ver(mark));
}
/** The database's own menu, on its page: Lock Database or Unlock Database. True once data.db says so. */
async function setLock(id, on) {
  await closeAll(); await cmd('canvas.openPage', id);
  const b = page.locator('.canvas-db-pane:visible').last().getByRole('button', { name: 'Database Menu…', exact: true }).first();
  await b.waitFor({ timeout: 15000 }); await sleep(800); await b.click(); await until(() => menus().count(), 4000);
  await item(on ? 'Lock Database' : 'Unlock Database').click();
  const done = await until(() => all('SELECT is_locked AS l FROM databases WHERE id = ?', [id])[0]?.l === (on ? 1 : 0), 5000);
  await sleep(600); return !!done;
}
/** A numbered part of the probe: what throws in it is that part's failure, and the next part still runs. */
async function part(n, fn) { try { await fn(); } catch (e) { check(`${n} ran to its end`, false, String(e?.message ?? e).split('\n')[0]); await closeMenus().catch(() => {}); } }

const NO_ADD = `no button named "${ADD}" in the Properties panel's header`; const NO_SECTION = 'no Mini-App section on the row\'s page';
let fruit; let other; let plum; let pear; let solo; let loose; let listed = null; let hasApp = false; let hasStrip = false; let mark = null;

try {
  await launch();
  fruit = await makeDb('Probe Fruit', [{ name: 'Score', type: 'number' }, { name: 'Notes', type: 'text' }], [['Plum', { Score: 3, Notes: 'n-plum' }], ['Pear', { Score: 5, Notes: 'n-pear' }], ['Apple', { Score: 8, Notes: 'n-apple' }]]);
  other = await makeDb('Probe Other', [{ name: 'Notes', type: 'text' }], [['Solo', { Notes: 'n-solo' }]]);
  await until(() => rowId(fruit, 'Apple') && rowId(other, 'Solo'));
  plum = rowId(fruit, 'Plum'); pear = rowId(fruit, 'Pear'); solo = rowId(other, 'Solo');
  { const before = pageIds(); await cmd('canvas.newPage'); loose = await until(() => pageIds().find((id) => !before.includes(id)), 8000); }

  await part(0, async () => {
    await openPage(plum);
    const ground = { score: await propValue('Score'), notes: await propValue('Notes'), header: await bar().locator('.canvas-property-bar__header').innerText().catch(() => null), sections: await count() };
    check('0 ground (holds today): a row\'s page shows its Properties panel with the row\'s values (Score 3, Notes n-plum) and no section', ground.score === '3' && ground.notes === 'n-plum' && /Properties/.test(ground.header ?? '') && ground.sections === 0 && sections(fruit).length === 0, ground);
    await openPage(loose, false);
    check('0 ground (holds today): a page in no database has no section and no Add a Section…', (await page.locator('.canvas-editor-wrapper:visible').count()) === 1 && (await count()) === 0 && (await page.getByRole('button', { name: ADD, exact: true }).and(page.locator(':visible')).count()) === 0, { sections: await count() });
  });

  await part(1, async () => {
    await openPage(plum);
    listed = await menuOf(); // the throwaway extension is still turned off here
    check('1 the Properties panel\'s header has a button named Add a Section…; it opens a menu named Add a Section', !!listed && listed.name === 'Add a Section', listed ?? NO_ADD);
    check('1 the menu lists Mini-App (chat is on) and not Probe Strip (its tool is off)', !!listed && listed.items.includes('Mini-App') && !listed.items.includes(STRIP_LABEL), listed ?? NO_ADD);
  });

  await part(8, async () => {
    // Tab from the page's title; if the title keeps Tab for itself, Shift+Tab from the panel's first control.
    await page.locator('.canvas-page-title:visible').first().evaluate((el) => el.focus()).catch(() => {});
    const isAdd = (a) => a.button && a.name === ADD && a.inHeader;
    let at = listed ? await press('Tab', isAdd, 12) : null;
    if (listed && !at) { await focusFirstInPanel(); at = await press('Shift+Tab', isAdd, 4); }
    check('8 Tab reaches Add a Section…, and its focus is shown (an outline or a ring)', !!at && at.shown, at ?? (listed ? 'Tab never arrived on it' : NO_ADD));
    if (at) await page.keyboard.press('Enter');
    const opened = at && await until(() => menus().count(), 3000);
    const on = opened ? await (async () => { for (let k = 0; k <= 12; k++) { const a = await active(); if (a?.name === 'Mini-App' && a.tag !== 'BODY') return { downs: k, ...a }; await page.keyboard.press('ArrowDown'); await sleep(120); } return null; })() : null;
    if (on) await page.keyboard.press('Enter');
    hasApp = !!on && !!(await until(() => count(APP), 6000));
    check('8 Enter opens the menu, the arrow keys reach Mini-App and Enter picks it: the section is on the page', hasApp, at ? { opened: !!opened, on, sections: await count(APP) } : NO_ADD);
    await closeMenus();
    if (!hasApp && listed) hasApp = (await add('Mini-App')) && !!(await until(() => count(APP), 6000)); // by mouse, so the parts below are checked on their own
  });

  await part(2, async () => {
    const p = hasApp ? await placed(APP) : null;
    check('2 picked, the section is on this row\'s page at once: one .canvas-row-section with data-section-type parallx.chat.app, a region named Mini-App', hasApp && (await count()) === 1 && isRegion(p, 'Mini-App'), p ?? NO_SECTION);
    check('2 it sits between the Properties panel and the page\'s content, and the panel is still open with the row\'s values', !!p && p.afterPanel && p.beforeContent && p.height > 20 && (await propValue('Score')) === '3', p ? { ...p, score: await propValue('Score') } : NO_SECTION);
    const kept = await until(() => sections(fruit).length === 1 && kinds(fruit).includes(APP), 5000);
    check('2 data.db: that database\'s config has rowSections, one entry holding parallx.chat.app; the other database\'s has none', !!kept && sections(other).length === 0, { fruit: configText(fruit), other: configText(other) });
  });

  await part(3, async () => {
    const sandbox = hasApp ? await frame().getAttribute('sandbox', { timeout: 8000 }).catch(() => null) : null;
    const here = hasApp ? await until(async () => { const t = (await appText()) ?? ''; return t.includes('Plum') && t; }, 10000) ?? await appText() : null;
    check('3 the section runs a starter app in a sandboxed frame (scripts, no same origin) that shows this row: Plum, 3, n-plum, and not Pear\'s notes', typeof sandbox === 'string' && /allow-scripts/.test(sandbox) && !/allow-same-origin/.test(sandbox) && /Plum/.test(here ?? '') && /\b3\b/.test(here) && here.includes('n-plum') && !here.includes('n-pear'), hasApp ? { sandbox, here } : NO_SECTION);
    if (hasApp) await shot('1-starter-on-plum');
    await openPage(pear);
    const there = await until(() => count(APP), 8000); const p = there ? await placed(APP) : null;
    const t = there ? await until(async () => { const s = (await appText()) ?? ''; return s.includes('Pear') && s; }, 10000) ?? await appText() : null;
    check('2 another row\'s page of the same database has the section too, with nothing added there', hasApp && !!there && (await count()) === 1 && isRegion(p, 'Mini-App') && p.afterPanel && p.beforeContent && sections(fruit).length === 1, hasApp ? { there, p } : NO_SECTION);
    check('3 on that row\'s page the same starter app shows that row: Pear, 5, n-pear, and not Plum\'s notes', !!t && /Pear/.test(t) && /\b5\b/.test(t) && t.includes('n-pear') && !t.includes('n-plum'), hasApp ? { t } : NO_SECTION);
    await openPage(solo);
    check('2 a row of another database has no section (its panel shows n-solo)', hasApp && (await propValue('Notes')) === 'n-solo' && (await count()) === 0, { hasApp, notes: await propValue('Notes'), sections: await count() });
    await openPage(loose, false);
    check('2 a page in no database has no section', hasApp && (await page.locator('.canvas-editor-wrapper:visible').count()) === 1 && (await count()) === 0, { hasApp, sections: await count() });
  });

  await part(4, async () => {
    await openPage(plum); if (hasApp) await until(() => count(APP), 8000);
    const at = hasApp ? await tabTo('Edit Source') : null;
    if (at) await page.keyboard.press('Enter');
    const area = section().getByRole('textbox', { name: 'Mini-App source' });
    const src = at ? await area.inputValue({ timeout: 4000 }).catch(() => null) : null;
    check('8 Edit Source is a named button reached by Tab with its focus shown; Enter shows a textarea named Mini-App source holding the source (it starts with title:)', !!at && at.shown && /^\s*title:/.test(src ?? ''), hasApp ? { at, src: src?.slice(0, 200) } : NO_SECTION);
    if (src !== null) await shot('2-edit-source');
    let done = null;
    if (src !== null) { await area.click(); await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), tracker('S1')); await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V'); done = await press('Tab', (a) => a.button && a.name === 'Done' && a.inSection === APP, 6); if (done) await page.keyboard.press('Enter'); }
    check('8 Done is reached by Tab from the textarea; Enter on it draws the new app (its mark is S1)', !!done && done.shown && !!(await ver('S1')), hasApp ? { done, ver: await read('#ver', 1500) } : NO_SECTION);
    if (hasApp && (await read('#ver', 1500)) !== 'S1') { if (await button('Done').count()) await button('Done').first().click(); await editSource(tracker('S1'), 'S1'); }
    const rm = hasApp ? await tabTo('Remove Section') : null;
    check('8 Remove Section is a named button reached by Tab, with its focus shown', !!rm && rm.shown, hasApp ? rm ?? 'Tab never arrived on it' : NO_SECTION);
  });

  await part(3, async () => {
    const row = await call('data', 'row'); const rows = await call('data', 'rows'); const mine = (rows.ok ?? []).find?.((r) => r.id === plum);
    check('3 parallx.data.row() resolves to the row whose page it is on: its id is the page\'s, its title Plum, its values Score 3 and Notes n-plum', row.ok?.id === plum && row.ok.title === 'Plum' && row.ok.values?.Score === 3 && row.ok.values?.Notes === 'n-plum', row);
    check('3 parallx.data.rows() still gives all three rows, and row() has the shape of its entry for this row', J((rows.ok ?? []).map?.((r) => r.title).sort()) === J(['Apple', 'Pear', 'Plum']) && !!mine && !!row.ok && J(Object.keys(row.ok).sort()) === J(Object.keys(mine).sort()), { row, rows });
    const did = await call('data', 'update', plum, { values: { Score: 13 } });
    const wrote = 'ok' in did && await until(async () => cell(fruit, 'Plum', 'Score') === 13 && (await propValue('Score')) === '13', 6000);
    check('3 parallx.data.update on this row writes (data.db) and the page\'s Properties panel shows the new value (Score 13)', !!wrote, { did, stored: cell(fruit, 'Plum', 'Score'), panel: await propValue('Score') });
    // A value changed in the panel by hand: click, select all, type, Enter.
    const same = await frame().evaluate((el) => { el.__probeSame = true; return true; }, null, { timeout: 3000 }).catch(() => false);
    const was = { chg: Number(await read('#chg', 2000)), n: await read('#n', 2000) };
    await prop('Score').click(); await page.keyboard.press('Control+A'); await page.keyboard.type('44'); await page.keyboard.press('Enter');
    const stored = await until(() => cell(fruit, 'Plum', 'Score') === 44, 5000);
    const heard = same && await until(async () => /"Score":44\b/.test((await read('#live', 1500)) ?? ''), 6000);
    const now = { stored: !!stored, heard: !!heard, chg: Number(await read('#chg', 2000)), n: await read('#n', 2000), same: same && await frame().evaluate((el) => el.__probeSame === true).catch(() => false), live: await read('#live', 2000), was };
    check('3 a value changed in the Properties panel reaches the app through onChange: row() read there has Score 44, in the same frame with no reload', now.stored && now.heard && now.same && now.n === was.n && now.chg > was.chg, now);
    const fresh = await call('state', 'get'); const set = await call('state', 'set', { n: 1, who: 'plum' });
    check('4 parallx.state.get() is null in a new section, and a set resolves', 'ok' in fresh && fresh.ok === null && 'ok' in set, { fresh, set });
  });

  await part(4, async () => {
    await openPage(pear); const there = hasApp && !!(await ver('S1'));
    const row = await call('data', 'row'); const state = await call('state', 'get');
    check('4 one source for the database: Pear\'s page runs what was written on Plum\'s (mark S1), and row() there is Pear', there && row.ok?.id === pear && row.ok.title === 'Pear' && row.ok.values?.Score === 5, { ver: await read('#ver', 1500), row });
    check('4 parallx.state is one value for the section: what was set on Plum\'s page is read on Pear\'s', J(state.ok) === J({ n: 1, who: 'plum' }), state);
    const edited = there && await editSource(tracker('S2'), 'S2');
    await openPage(plum);
    check('4 source changed on Pear\'s page is what runs on Plum\'s (mark S2), and its state is still there', !!edited && !!(await ver('S2')) && J((await call('state', 'get')).ok) === J({ n: 1, who: 'plum' }), { edited, ver: await read('#ver', 1500) });
  });

  await part(7, async () => {
    const dts = readFileSync(path.join(repo, 'src/api/parallx.d.ts'), 'utf8');
    check('7 src/api/parallx.d.ts documents registerRowSection in the canvas API, its context having rowId, databaseId, editable, config and setConfig', /\*\/\s*(export function )?registerRowSection\s*\(/.test(dts) && /readonly rowId: string/.test(dts), 'no registerRowSection with a comment above it, or no `readonly rowId: string`');
    // An installed extension starts turned off: it is turned on as he would in Settings, before anything is asked of it.
    const turnedOn = await setToolEnabled(page, EXT, true);
    const now = await until(async () => { const m = await menuOf(); return m?.items.includes(STRIP_LABEL) && m; }, 8000) ?? await menuOf();
    check('7 with the throwaway extension turned on, Add a Section… lists Probe Strip (not before), and Mini-App still', turnedOn === true && !!listed && !listed.items.includes(STRIP_LABEL) && !!now && now.items.includes(STRIP_LABEL) && now.items.includes('Mini-App'), { turnedOn, listed, now });
    hasStrip = (await add(STRIP_LABEL)) && !!(await until(async () => (await text(STRIP)).includes(`STRIP|${plum}|${fruit}|none|editable`), 8000));
    const p = hasStrip ? await placed(STRIP) : null;
    check('7 added, it draws on Plum\'s page what the extension rendered with this row\'s id and the database\'s, in a region named Probe Strip between the panel and the content', hasStrip && isRegion(p, STRIP_LABEL) && p.afterPanel && p.beforeContent, { text: await text(STRIP), p });
    check('7 data.db has both sections, and the Mini-App section is still on the page and running', hasStrip && sections(fruit).length === 2 && J(kinds(fruit)) === J([APP, STRIP]) && (await count()) === 2 && !!(await ver('S2')), { stored: configText(fruit), sections: await count() });
    if (hasStrip) { await shot('3-probe-strip'); await section(STRIP).getByRole('button', { name: 'Mark', exact: true }).click(); }
    mark = `from-${plum}`;
    const kept = hasStrip && await until(async () => configText(fruit).includes(mark) && (await text(STRIP)).includes(`|${mark}|`), 6000);
    check('7 setConfig from the section is kept in data.db (databases.config) and the section is told (update)', !!kept, { stored: configText(fruit), text: await text(STRIP) });
    await openPage(pear);
    const onPear = hasStrip && await until(async () => (await text(STRIP)).includes(`STRIP|${pear}|${fruit}|${mark}|editable`), 8000);
    check('7 on Pear\'s page it draws with Pear\'s id, and ctx.config gives back what was kept on Plum\'s', !!onPear, { text: await text(STRIP) });
    const before = configText(fruit); const errs = errors.length;
    await setToolEnabled(page, EXT, false);
    const note = hasStrip && await until(async () => { const t = await text(STRIP); return !t.includes('STRIP|') && t.includes(EXT_NAME) && /turned off|\boff\b|turn it on/i.test(t) && t; }, 8000);
    check('7 turned off: the section\'s place shows a note naming Probe Section Lab and that it is turned off, with no error', !!note && errors.length === errs, { text: await text(STRIP), sections: await count(), errors: errors.slice(errs) });
    if (hasStrip) await shot('4-tool-off');
    const offMenu = await menuOf();
    check('7 nothing is lost from data.db, Add a Section… no longer lists Probe Strip, and the Mini-App section still runs', hasStrip && configText(fruit) === before && !!offMenu && !offMenu.items.includes(STRIP_LABEL) && offMenu.items.includes('Mini-App') && !!(await ver('S2')), { before, now: configText(fruit), offMenu });
    await setToolEnabled(page, EXT, true);
    check('7 turned on again it draws again, with no restart', hasStrip && !!(await until(async () => (await text(STRIP)).includes(`STRIP|${pear}|${fruit}|${mark}|editable`), 8000)), { text: await text(STRIP) });
  });

  // Quit and launch again.
  await closeAll(); await sleep(1500); await app.close(); app = null;
  await launch();

  await part(2, async () => {
    await openPage(plum);
    const there = hasApp && !!(await until(() => count(APP), 10000)) && !!(await ver('S2'));
    const state = await call('state', 'get'); const row = await call('data', 'row');
    check('2 after the app is quit and launched again the section is still on the row\'s page, running its source (mark S2) on this row', there && row.ok?.id === plum && kinds(fruit).includes(APP), { sections: await count(), ver: await read('#ver', 1500), row });
    check('4 and its state is the one kept before the relaunch', J(state.ok) === J({ n: 1, who: 'plum' }), state);
    check('7 the extension\'s section draws again after the relaunch, with what it kept', hasStrip && !!(await until(async () => (await text(STRIP)).includes(`STRIP|${plum}|${fruit}|${mark}|editable`), 8000)), { text: await text(STRIP) });
    await shot('5-after-relaunch');
  });

  await part(6, async () => {
    const had = { add: await addBtn().count(), edit: await button('Edit Source').count(), remove: await button('Remove Section').count(), removeStrip: await button('Remove Section', STRIP).count() };
    const locked = await setLock(fruit, true);
    check('6 ground (holds today): Lock Database locks it (data.db)', locked, locked);
    await openPage(plum);
    const runs = hasApp && !!(await until(() => count(APP), 10000)) && !!(await ver('S2'));
    const strip = await until(async () => (await text(STRIP)).includes(`STRIP|${plum}|${fruit}|${mark}|locked`), 6000);
    check('6 on a locked database the sections still show and run, and a tool\'s section is told it is not editable', runs && !!strip && (await count()) === 2, { sections: await count(), ver: await read('#ver', 1500), strip: await text(STRIP) });
    const now = { add: await addBtn().count(), edit: await button('Edit Source').count(), remove: await button('Remove Section').count(), removeStrip: await button('Remove Section', STRIP).count() };
    check('6 locked: no Add a Section…, no Edit Source, no Remove Section (each was there before the lock)', runs && J(had) === J({ add: 1, edit: 1, remove: 1, removeStrip: 1 }) && J(now) === J({ add: 0, edit: 0, remove: 0, removeStrip: 0 }), { had, now });
    await shot('6-locked');
    const set = await call('state', 'set', { n: 99 }); const here = await call('state', 'get');
    const did = await call('data', 'update', plum, { values: { Score: 21 } });
    const wrote = 'ok' in did && await until(async () => cell(fruit, 'Plum', 'Score') === 21 && (await propValue('Score')) === '21', 6000);
    check('6 locked, parallx.data.update still writes: data.db and the panel have Score 21', !!wrote, { did, stored: cell(fruit, 'Plum', 'Score'), panel: await propValue('Score') });
    await openPage(pear); await ver('S2');
    const kept = await call('state', 'get');
    check('6 locked, parallx.state.set is refused: the value read here and on another row\'s page is the one from before', runs && J(here.ok) === J({ n: 1, who: 'plum' }) && J(kept.ok) === J({ n: 1, who: 'plum' }), { set, here, kept });
    const unlocked = await setLock(fruit, false);
    await openPage(plum); await until(() => count(APP), 10000);
    check('6 unlocked again, Add a Section…, Edit Source and Remove Section are back', unlocked && (await addBtn().count()) === 1 && (await button('Edit Source').count()) === 1 && (await button('Remove Section').count()) === 1, { unlocked, add: await addBtn().count(), edit: await button('Edit Source').count(), remove: await button('Remove Section').count() });
  });

  await part(5, async () => {
    const before = kinds(fruit); const removed = await remove(APP);
    const gone = removed && await until(async () => !(await count(APP)) && !kinds(fruit).includes(APP), 6000);
    check('5 Remove Section on the Mini-App section: gone from this row\'s page and from databases.config; the other section and the panel stay', !!gone && J(before) === J([APP, STRIP]) && J(kinds(fruit)) === J([STRIP]) && sections(fruit).length === 1 && (await count(STRIP)) === 1 && (await propValue('Notes')) === 'n-plum', hasApp ? { removed, before, stored: configText(fruit), sections: await count() } : NO_SECTION);
    await openPage(pear);
    const strip = await until(async () => (await text(STRIP)).includes(`STRIP|${pear}|`), 8000);
    check('5 it is gone from another row\'s page too (the other section still draws there)', !!gone && !!strip && (await count(APP)) === 0, { strip: await text(STRIP), apps: await count(APP) });
    const last = await remove(STRIP);
    check('5 the last section removed: the page has none, databases.config has none, and the panel still shows the row', last && (await count()) === 0 && sections(fruit).length === 0 && (await propValue('Notes')) === 'n-pear', { last, sections: await count(), stored: configText(fruit) });
    const again = await add('Mini-App'); const t = again ? await until(async () => { const s = (await appText()) ?? ''; return s.includes('Pear') && s; }, 10000) : null;
    check('5 added again after that, a Mini-App section is there once and shows this row', again && (await count(APP)) === 1 && sections(fruit).length === 1 && !!t, { again, sections: await count(APP), stored: configText(fruit) });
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
