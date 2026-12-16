// @acceptance: One Mini-App on many pages (Save To Library, Use Library App…, Use Own Copy; a "Mini-Apps" database whose rows are the saved apps)
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   1  Save To Library: the source becomes a row of a database titled Mini-Apps
//      (text column Source); the block's stored config gains app { database, row },
//      its host has data-shared="true", Use Own Copy replaces Save To Library;
//      the app runs on and what it kept is unchanged.
//   2  Use Library App… (a menu named Use Library App, the apps by title) on
//      another page's block: it runs the saved app, shared, the same `app`.
//      A duplicated page is a third placement.
//   3  Changed once: Edit Source on one placement writes the row's Source; the
//      placement beside it in a split changes without being reopened, the others
//      when opened. A change to the row's cell from the table reaches them too.
//   4  Each placement keeps its own parallx.state, before and after a change.
//   5  Use Own Copy: stops following, keeps the source of that moment.
//   6  The library is a database like any other: in the tree, a table, a row
//      renamed; the row in the Trash: each placement runs its last copy, unshared.
//   7  Locked page: none of the three actions; the shared app runs and follows.
//   8  Keyboard: Tab, Enter, arrows. A relaunch. No page errors.
// Lines marked (holds today) are the ground: true before the build as well.
// One page is open at a time, except in a split, where a block is found by its page's title.
//
//   xvfb-run -a node tests/probes/mini-app-library-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot, openBlockList, openBlockListByKeys } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-library-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const APP = 'parallx.chat.app'; const LIB = 'Mini-Apps';
const SAVE = 'Save To Library'; const USE = 'Use Library App…'; const OWN = 'Use Own Copy';
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The app under test: #ver is the mark of its source, #o a count kept with parallx.state.
const counter = (title, mark) => `title: ${title}
<button id="b" type="button">Add One</button> <output id="o">…</output> <i id="ver">${mark}</i>
<script>
let n = 0;
(async () => { try { const s = await parallx.state.get(); n = (s && s.n) || 0; o.textContent = n; } catch (e) { o.textContent = 'no state: ' + e.message; } })();
b.onclick = async () => { n++; try { await parallx.state.set({ n }); o.textContent = n; } catch (e) { o.textContent = 'set failed: ' + e.message; } };
</script>`;
const NAME = 'Shared Counter'; const NAME2 = 'Other Tool'; const RENAMED = 'Renamed Counter';
const v = (mark) => counter(NAME, mark);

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
const pageRow = (id) => all('SELECT title, is_archived AS a FROM pages WHERE id = ?', [id])[0] ?? null;
const pageIds = () => all('SELECT id FROM pages').map((r) => r.id);
const madeSince = (before) => until(() => { const now = pageIds().filter((id) => !before.includes(id)); return now.length === 1 ? now[0] : null; }, 8000);
/** The stored config of the page's one Mini-App block (pages.content), or null. */
function cfg(pageId) {
  const walk = (n) => (n?.type === 'toolBlock' && n.attrs?.blockType === APP ? n.attrs.config ?? {} : (n?.content ?? []).map(walk).find(Boolean) ?? null);
  try { return walk(JSON.parse(all('SELECT content FROM pages WHERE id = ?', [pageId])[0]?.content ?? '{}').doc); } catch { return null; }
}
/** Every database titled Mini-Apps that is not in the Trash. */
const libs = () => all('SELECT d.id FROM databases d JOIN pages p ON p.id = d.page_id WHERE p.title = ? AND p.is_archived = 0', [LIB]).map((r) => r.id);
const libRows = (db) => all('SELECT p.id, p.title, p.is_archived AS a FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ?', [db]);
const sourceColumn = (db) => all('SELECT id, type FROM database_properties WHERE database_id = ? AND name = ?', [db, 'Source'])[0] ?? null;
/** The row's stored Source cell. */
function sourceOf(db, row) {
  const s = all('SELECT value FROM page_property_values WHERE database_id = ? AND page_id = ? AND property_id = ?', [db, row, sourceColumn(db)?.id ?? ''])[0]?.value;
  try { return JSON.parse(s); } catch { return s ?? null; }
}

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => { const c = window.__parallx_workbench__?._services.get({ id: 'ICommandService' }); return !!c?.hasCommand?.('canvas.newPageWithBlock') && !!c.hasCommand('database.setCell'); }), 60000);
  await sleep(2500);
}
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const shot = (name) => screenshot(app, page, path.join(root, `${name}.png`), { keepFocus: true });

// ── A Mini-App block: the one shown, or in a split the one on the page titled `on` ──
const pane = (on) => page.locator('.canvas-editor-wrapper:visible').filter({ has: page.locator('.canvas-page-title', { hasText: on }) }).first();
const block = (on) => (on ? pane(on) : page).locator(`.canvas-toolblock[data-block-type="${APP}"]:visible`).first();
const count = () => page.locator(`.canvas-toolblock[data-block-type="${APP}"]:visible`).count();
const inApp = (on) => block(on).frameLocator('iframe');
const read = (sel, on, ms = 4000) => inApp(on).locator(sel).textContent({ timeout: ms }).then((s) => s.trim(), () => null);
const ver = (mark, on, ms = 10000) => until(async () => (await read('#ver', on, 1500)) === mark, ms);
const action = (name, on) => block(on).getByRole('button', { name, exact: true }).and(page.locator(':visible'));
const shown = async (name, on) => { await openBlockList(block(on)); return action(name, on).count(); };
async function click(name, on) { if (!(await shown(name, on))) return false; await action(name, on).first().click(); await sleep(500); return true; }
/** What a person sees of the block: its source's mark, its count, whether it is marked shared, which of the three actions it offers. */
const look = async (on) => ({ ver: await read('#ver', on, 1500), n: await read('#o', on, 1500), shared: await block(on).locator('.px-af-host[data-af-form="app"]').first().getAttribute('data-shared', { timeout: 1500 }).catch(() => null), offers: (await Promise.all([SAVE, USE, OWN].map(async (a) => ((await shown(a, on)) ? a : null)))).filter(Boolean) });
/** look() once it has stopped changing: six readings alike over 1.5 s. A hidden window draws few frames, so a block's answer can come late. */
async function settle(on) { let was = ''; let same = 0; let g = null; const end = Date.now() + 12000; while (Date.now() < end) { await sleep(300); g = await look(on); const now = J(g); same = now === was ? same + 1 : 0; was = now; if (same >= 5) break; } return g; }
const is = (g, mark, n, shared, offers) => !!g && g.ver === mark && g.n === String(n) && (shared ? g.shared === 'true' : g.shared === null) && (!offers || J(g.offers) === J(offers));
/** A real mouse click on `sel` of the app, made again until the frame saw it (see mini-app-state-acceptance.mjs). */
async function tap(sel, on) {
  let was = null;
  const box = await until(async () => { const b = await inApp(on).locator(sel).boundingBox().catch(() => null); const still = was && b && was.x === b.x && was.y === b.y; was = b; return still ? b : null; }, 10000, 200);
  if (!box) throw new Error(`not found in the app: ${sel}`);
  const landed = () => inApp(on).locator('body').evaluate(() => { if (window.__probeDowns === undefined) { window.__probeDowns = 0; addEventListener('mousedown', () => { window.__probeDowns++; }, true); } return window.__probeDowns; });
  for (let go = 0; go < 8; go++) {
    const before = await landed();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if (await until(async () => (await landed()) > before, 800, 100)) { if (go) retried.push(`${sel}: ${go}`); return; }
  }
  throw new Error(`a click never reached the app: ${sel}`);
}
/** Add One pressed until the app's count is `to`. */
async function addTo(to, on) { for (let k = 0; k < 6 && Number(await read('#o', on)) < to; k++) { const was = await read('#o', on); await tap('#b', on); await until(async () => (await read('#o', on)) !== was, 4000); } return (await read('#o', on)) === String(to); }
/** Edit Source, the text replaced by `src`, Done (all with the mouse): what the block said while its text was open, or null when there is no Edit Source. */
async function editSource(src, mark, on) {
  if (!(await click('Edit Source', on))) return null;
  const area = block(on).locator('textarea').first(); await area.waitFor(); await area.click();
  const said = await block(on).innerText();
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), src);
  await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V'); await sleep(200);
  await click('Done', on); await ver(mark, on);
  return said;
}
const menus = () => page.locator('[role="menu"]:visible');
const item = (name) => menus().last().locator('[role^="menuitem"]').filter({ hasText: new RegExp(`^\\W*${esc(name)}\\W*$`) }).first();
async function closeMenus() { for (let k = 0; k < 4 && (await menus().count()); k++) { await page.keyboard.press('Escape'); await sleep(200); } }
/** Use Library App… opened with the mouse: the menu's name and its items, or null when the block has no such button. */
async function menuOf(on) {
  await closeMenus();
  if (!(await click(USE, on))) return null;
  if (!(await until(() => menus().count(), 4000))) return { name: null, items: [] };
  const got = { name: await menus().last().getAttribute('aria-label'), items: await menus().last().locator('[role^="menuitem"]').evaluateAll((els) => els.map((e) => e.textContent.trim())) };
  await closeMenus(); return got;
}
/** `title` picked in Use Library App… with the mouse. False when it is not offered. */
async function use(title, on) {
  await closeMenus();
  if (!(await click(USE, on))) return false;
  await until(() => menus().count(), 4000);
  if (!(await item(title).count())) { await closeMenus(); return false; }
  await item(title).click(); await sleep(900); return true;
}
// ── Keys ────────────────────────────────────────────────────────────────────
const active = () => page.evaluate(() => { const a = document.activeElement; if (!a) return null; const s = getComputedStyle(a); return { tag: a.tagName, name: (a.getAttribute('aria-label') || a.textContent || '').trim(), shown: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' }; });
/** Tab, from the block's first button, until the block's button of this name has focus: { tabs, name, shown } or null. */
async function tabTo(name, on) {
  await closeMenus();
  if (!(await shown(name, on))) return null;
  await openBlockListByKeys(page, block(on));
  for (let n = 1; n <= 20; n++) { if (n > 1) await page.keyboard.press('Tab'); if (await action(name, on).first().evaluate((b) => b === document.activeElement)) return { tabs: n, ...(await active()) }; }
  return null;
}
// ── Pages ───────────────────────────────────────────────────────────────────
async function closeAll() { await closeMenus(); await sleep(1200); for (let k = 0; k < 8 && (await page.locator('.canvas-editor-wrapper:visible, .canvas-db-pane:visible').count()); k++) { await cmd('workbench.action.closeActiveEditor'); await sleep(500); } }
/** The page opened alone, once its Mini-App block is there. */
async function openPage(id) { await closeAll(); await cmd('canvas.openPage', id); await until(async () => (await count()) === 1, 15000); await sleep(600); }
async function newPage(src, title) { await closeAll(); const id = await cmd('canvas.newPageWithBlock', APP, { src }, title); await until(async () => (await count()) === 1, 15000); await sleep(600); return id; }
/** Two pages side by side: `left` opened, the editor split, `right` opened in the new half. True when both blocks are shown. */
async function beside(left, right) { await openPage(left); await cmd('workbench.action.splitEditor'); await sleep(1500); await cmd('canvas.openPage', right); return !!(await until(async () => (await count()) === 2 && (await page.locator('.canvas-editor-wrapper:visible').count()) === 2, 15000)); }
async function lock() { await page.getByRole('button', { name: 'Page settings' }).click(); await page.getByRole('menuitemcheckbox', { name: 'Lock Page' }).click(); await sleep(800); return page.evaluate(() => !!document.querySelector('.canvas-locked')); }
const treeRow = (id) => page.locator(`.canvas-node[data-page-id="${id}"]:visible`).first().innerText({ timeout: 3000 }).then((s) => s.trim(), () => null);
/** A numbered part of the probe: what throws in it is that part's failure, and the next part still runs. */
async function part(n, fn) { try { await fn(); } catch (e) { check(`${n} ran to its end`, false, String(e?.message ?? e).split('\n')[0]); await closeMenus().catch(() => {}); } }

const A = 'Lib One'; const B = 'Lib Two'; const Z = 'Lib Other';
const NO_SAVE = `no button named "${SAVE}" on the block, or pressing it saved nothing`; const NO_USE = `no "${USE}" on the block, or the saved app was not in its menu`; const NO_OWN = `no "${OWN}" on a shared block`;
let a; let b; let c; let z; let lib = null; let row = null; let saved = false; let used = false; let copied = false; let own = false; let now = 'V1';

try {
  await launch();

  await part(0, async () => {
    const g1 = await newPage(counter('Twin', 'G1'), 'Ground One'); const g2 = await newPage(counter('Twin', 'G1'), 'Ground Two');
    check('0 ground (holds today): a fresh workspace has no database titled Mini-Apps', existsSync(coreFile) && pageIds().length === 2 && libs().length === 0 && all('SELECT id FROM pages WHERE title = ?', [LIB]).length === 0, { pages: pageIds().length, libs: libs() });
    const two = await beside(g1, g2);
    const at = await tabTo('Edit Source', 'Ground One');
    const twoHas = await shown('Edit Source', 'Ground Two'); await openBlockListByKeys(page, block('Ground One'));
    check('0 ground (holds today): a Mini-App block has Edit Source, a button with its focus shown', twoHas === 1 && (await block('Ground One').getByRole('button', { name: 'Edit Source', exact: true }).evaluate((e) => { e.focus(); return e === document.activeElement && e.tagName === 'BUTTON'; })) && (await active()).shown, { two, at, active: await active() });
    const said = await editSource(counter('Twin', 'G2'), 'G2', 'Ground One');
    const other = await settle('Ground Two');
    check('0 ground (holds today): two blocks made from the same source are independent: one changed beside the other in a split, the other still runs and stores the old text', two && (await read('#ver', 'Ground One')) === 'G2' && other.ver === 'G1' && cfg(g1)?.src === counter('Twin', 'G2') && cfg(g2)?.src === counter('Twin', 'G1') && other.shared === null, { other, one: await read('#ver', 'Ground One') });
    check('0 ground (holds today): the hint under a block\'s own source does not speak of every page', !!said && !/every page/i.test(said), said);
  });

  // ── 1: Save To Library ─────────────────────────────────────────────────────
  await part(1, async () => {
    a = await newPage(v('V1'), A); await ver('V1');
    const kept = await addTo(2);
    const before = await settle();
    check('1 ground (holds today): the probe\'s app runs on its page and counts to 2 with parallx.state, stored in the block (data.db)', kept && before.ver === 'V1' && !!(await until(() => cfg(a)?.state?.n === 2, 5000)), { before, stored: cfg(a) });
    check('1 an unshared Mini-App block offers Save To Library and Use Library App…, not Use Own Copy, and is not marked shared', J(before.offers) === J([SAVE, USE]) && before.shared === null, before);
    const at = await tabTo(SAVE);
    check('8 Save To Library is a named button reached by Tab, its focus shown', !!at && at.tag === 'BUTTON' && at.name === SAVE && at.shown, at ?? NO_SAVE);
    if (at) await page.keyboard.press('Enter');
    let made = at && await until(() => libs().length === 1 && libRows(libs()[0]).length === 1, 8000);
    check('8 Enter on it saves the app (a Mini-Apps database with one row is in data.db)', !!made, at ? { libs: libs() } : NO_SAVE);
    if (!made && await click(SAVE)) made = await until(() => libs().length === 1 && libRows(libs()[0]).length === 1, 8000); // by mouse, so the parts below are checked on their own
    lib = libs()[0] ?? null; const rows = lib ? libRows(lib) : []; row = rows[0]?.id ?? null; saved = !!made && !!row;
    check('1 Save To Library makes one database titled Mini-Apps with a text column named Source', saved && libs().length === 1 && /text/i.test(sourceColumn(lib)?.type ?? ''), saved ? { libs: libs(), column: sourceColumn(lib) } : NO_SAVE);
    check('1 it has one row: its title is the app\'s title and its Source is the block\'s source', saved && rows.length === 1 && rows[0].title === NAME && rows[0].a === 0 && sourceOf(lib, row) === v('V1'), saved ? { rows, source: sourceOf(lib, row) } : NO_SAVE);
    const stored = saved && await until(() => J(cfg(a)?.app) === J({ database: lib, row }), 6000);
    check('1 data.db: the block\'s stored config gains app { database, row } with the database\'s id and the row\'s page id', !!stored && /"app":\{"database":"[^"]+","row":"[^"]+"\}/.test(J(cfg(a))), saved ? cfg(a) : NO_SAVE);
    const after = saved ? await settle() : null;
    check('1 the block shows it is shared (data-shared="true" on its host), no longer offers Save To Library and offers Use Own Copy', saved && after.shared === 'true' && !after.offers.includes(SAVE) && after.offers.includes(OWN), after ?? NO_SAVE);
    check('1 the app keeps running and what it kept is unchanged by the save: mark V1, count 2, state n 2 in data.db', saved && is(after, 'V1', 2, true) && cfg(a)?.state?.n === 2, saved ? { after, stored: cfg(a)?.state } : NO_SAVE);
    if (saved) await shot('1-saved-to-library');
    // A second app saved from another page: the same database, a second row.
    z = await newPage(counter(NAME2, 'Z1'), Z); await ver('Z1');
    const second = (await click(SAVE)) && await until(() => lib && libRows(lib).length === 2, 8000);
    check('1 a second app saved from another page goes to the same database: still one Mini-Apps, two rows, the new one titled after that app', !!second && libs().length === 1 && J(libRows(lib).map((r) => r.title).sort()) === J([NAME2, NAME].sort()) && sourceOf(lib, row) === v('V1') && J(cfg(a)?.app) === J({ database: lib, row }), saved ? { libs: libs(), rows: libRows(lib) } : NO_SAVE);
  });

  // ── 2: Use Library App… ────────────────────────────────────────────────────
  await part(2, async () => {
    b = await newPage(counter('Local Thing', 'B0'), B); await ver('B0');
    const listed = await menuOf();
    check('2 on another page\'s block Use Library App… opens a menu named Use Library App that lists the library\'s apps by title', !!listed && listed.name === 'Use Library App' && J([...listed.items].sort()) === J([NAME2, NAME].sort()), listed ?? NO_USE);
    const at = await tabTo(USE);
    if (at) await page.keyboard.press('Enter');
    const opened = at && await until(() => menus().count(), 3000);
    if (opened) await shot('2-use-library-app-menu');
    const on = opened ? await (async () => { for (let k = 0; k <= 8; k++) { const f = await active(); if (f?.name === NAME && f.tag !== 'BODY') return { downs: k, ...f }; await page.keyboard.press('ArrowDown'); await sleep(120); } return null; })() : null;
    if (on) await page.keyboard.press('Enter');
    used = !!on && !!(await ver('V1'));
    check('8 Use Library App… is reached by Tab, Enter opens its menu, the arrow keys reach the app and Enter picks it: the block runs the saved app', !!at && at.name === USE && used, at ? { at, opened: !!opened, on, ver: await read('#ver', null, 1500) } : NO_USE);
    await closeMenus();
    if (!used && listed) used = (await use(NAME)) && !!(await ver('V1')); // by mouse
    const g = used ? await settle() : null;
    check('2 picked: the block\'s frame shows the saved app\'s content (mark V1), not its old one (B0), and it is marked shared', used && g.ver === 'V1' && g.shared === 'true' && g.offers.includes(OWN) && !g.offers.includes(SAVE), g ?? NO_USE);
    check('2 its stored config has the same app as the first placement\'s', used && !!(await until(() => J(cfg(b)?.app) === J({ database: lib, row }), 6000)) && J(cfg(a)?.app) === J(cfg(b)?.app), used ? { a: cfg(a)?.app, b: cfg(b)?.app } : NO_USE);
    check('4 a new placement starts with nothing kept: its count is 0, not the first placement\'s 2', used && g.n === '0', g ?? NO_USE);
    // A third placement: the page duplicated.
    await closeAll(); const ids = pageIds(); await cmd('canvas.duplicatePage', b); c = await madeSince(ids);
    const there = c && await until(async () => (await count()) === 1 && !!(await read('#ver')), 15000);
    const g3 = there ? await settle() : null;
    copied = used && !!there && g3.shared === 'true' && g3.ver === 'V1';
    check('2 the page duplicated: its block is a third placement of the same app (shared, mark V1, the same app in its stored config)', copied && J(cfg(c)?.app) === J({ database: lib, row }) && libRows(lib).length === 2, used ? { g3, stored: c && cfg(c)?.app } : NO_USE);
    if (copied) await addTo(3);
    await openPage(b); if (used) await addTo(1);
  });

  // ── 3 and 4: changed once, each its own state ─────────────────────────────
  await part(3, async () => {
    const two = await beside(a, b);
    const same = two && await pane(B).evaluate((el) => { el.__probeSame = true; return true; }).catch(() => false);
    const said = saved && used ? await editSource(v('V2'), 'V2', A) : null;
    if (said !== null) now = 'V2';
    check('3 the hint under a shared app\'s source says the change goes to every page that uses the app', !!said && /every page/i.test(said), said ?? (saved ? NO_USE : NO_SAVE));
    check('3 Edit Source and Done on one placement: the library row\'s Source in data.db has the new text', saved && !!(await until(() => sourceOf(lib, row) === v('V2'), 6000)) && libRows(lib).length === 2, saved ? { source: sourceOf(lib, row) } : NO_SAVE);
    const beside2 = used ? { changed: !!(await ver('V2', B)), ...(await settle(B)), samePane: same && await pane(B).evaluate((el) => el.__probeSame === true).catch(() => false) } : null;
    check('3 the placement beside it in a split runs the new source without being reopened, still shared', used && beside2.changed && beside2.samePane && beside2.shared === 'true', beside2 ?? NO_USE);
    if (beside2?.changed) await shot('3-changed-once-in-a-split');
    const ga = saved ? await settle(A) : null; const gb = beside2;
    check('4 after the change each placement still has its own kept value (2 and 1), on screen and in data.db', saved && used && is(ga, 'V2', 2, true) && gb.n === '1' && cfg(a)?.state?.n === 2 && cfg(b)?.state?.n === 1, { a: ga, b: gb, stored: [cfg(a)?.state, cfg(b)?.state] });
    if (c) await openPage(c);
    const gc = c ? await settle() : null;
    check('3 the third placement runs the new source when its page is opened, with its own kept value (3)', copied && is(gc, 'V2', 3, true), copied ? gc : NO_USE);
    // Changed again, from another placement.
    const again = copied ? await editSource(v('V3'), 'V3') : null;
    if (again !== null) now = 'V3';
    if (a) await openPage(a);
    check('3 changed a second time from another placement: the row has it and the first placement runs it, count still 2', again !== null && sourceOf(lib, row) === v('V3') && is(await settle(), 'V3', 2, true), copied ? { source: sourceOf(lib, row)?.slice(0, 80), now: await look() } : NO_USE);
    // Changed from outside any block: the row's Source cell, through the table's own cell command on the library's page.
    await closeAll();
    if (lib) { await cmd('canvas.openPage', lib); await until(() => page.locator('.canvas-db-pane:visible').count(), 15000); await sleep(1000); await cmd('database.setCell', row, sourceColumn(lib)?.id, v('V4')); }
    const wrote = lib && await until(() => sourceOf(lib, row) === v('V4'), 6000);
    if (wrote) now = 'V4';
    if (a) await openPage(a); const oa = wrote ? { changed: !!(await ver('V4')), ...(await settle()) } : null;
    if (b) await openPage(b); const ob = wrote ? { changed: !!(await ver('V4')), ...(await settle()) } : null;
    check('3 the row\'s Source changed in the library\'s table (not from a block) reaches the placements: both run it, each with its own count', !!wrote && is(oa, 'V4', 2, true) && is(ob, 'V4', 1, true), lib ? { wrote: !!wrote, oa, ob } : NO_SAVE);
  });

  // ── 5: Use Own Copy ────────────────────────────────────────────────────────
  await part(5, async () => {
    if (c) await openPage(c);
    const before = copied ? await settle() : null;
    const at = copied ? await tabTo(OWN) : null;
    check('8 Use Own Copy is a named button reached by Tab, its focus shown', !!at && at.tag === 'BUTTON' && at.name === OWN && at.shown, at ?? NO_OWN);
    if (at) await page.keyboard.press('Enter'); await sleep(600);
    let g = copied ? await settle() : null;
    if (copied && g.shared !== null && await click(OWN)) g = await settle(); // by mouse
    own = copied && before.shared === 'true' && g.shared === null && !!(await until(() => cfg(c) && !('app' in cfg(c)), 6000));
    check('5 Use Own Copy: the block is no longer marked shared and its stored config has no app', own, copied ? { before, g, stored: cfg(c) } : NO_OWN);
    check('5 it keeps running the source as it was at that moment (now its own stored text) and its kept value (3)', own && is(g, now, 3, false) && cfg(c)?.src === v(now), copied ? { g, src: cfg(c)?.src?.slice(0, 80) } : NO_OWN);
    check('5 Save To Library is offered on it again, Use Own Copy is not', own && g.offers.includes(SAVE) && !g.offers.includes(OWN), g ?? NO_OWN);
    const was = now;
    if (a) await openPage(a);
    if (own && (await editSource(v('V5'), 'V5')) !== null) now = 'V5';
    const follows = own && now === 'V5' && sourceOf(lib, row) === v('V5');
    if (b) await openPage(b); const gb = follows ? { changed: !!(await ver('V5')), ...(await settle()) } : null;
    if (c) await openPage(c); const gc = follows ? await settle() : null;
    check('5 a later change to the library row does not reach it (reopened, it runs the old source, count 3); the other placements still follow', follows && is(gc, was, 3, false) && is(gb, 'V5', 1, true), own ? { was, gb, gc } : NO_OWN);
  });

  // ── 7: a locked page ───────────────────────────────────────────────────────
  await part(7, async () => {
    if (c) await openPage(c);
    const had = await settle(); const lockedC = await lock(); const gc = await settle();
    check('7 on a locked page an unshared block offers neither Save To Library nor Use Library App… (it did before the lock) and still runs', lockedC && own && J(had.offers) === J([SAVE, USE]) && gc.offers.length === 0 && gc.ver === had.ver, { lockedC, had, gc });
    if (b) await openPage(b);
    const hadB = await settle(); const lockedB = await lock(); const gb = await settle();
    check('7 on a locked page a shared block offers none of the three actions (Use Own Copy was there before the lock), and it still runs, marked shared', lockedB && used && hadB.offers.includes(OWN) && gb.offers.length === 0 && is(gb, now, 1, true), { lockedB, hadB, gb });
    if (used && lockedB) await shot('7-locked-shared');
    if (a) await openPage(a);
    if (used && lockedB && (await editSource(v('V6'), 'V6')) !== null) now = 'V6';
    if (b) await openPage(b);
    const after = now === 'V6' ? { changed: !!(await ver('V6')), ...(await settle()) } : null;
    check('7 the shared app on the locked page still follows: changed from another page, it runs the new source when opened', !!after && is(after, 'V6', 1, true) && after.offers.length === 0 && await page.evaluate(() => !!document.querySelector('.canvas-locked')), after ?? (used ? 'the source could not be changed from the other placement' : NO_USE));
  });

  // ── 8: after the app is quit and launched again ───────────────────────────
  await closeAll(); await sleep(1500); await app.close(); app = null;
  await launch();
  await part(8, async () => {
    const seen = {};
    for (const [k, id] of [['a', a], ['b', b], ['c', c], ['z', z]]) { if (id) { await openPage(id); await until(() => read('#ver', null, 1500), 10000); seen[k] = await settle(); } }
    check('8 after a relaunch the placements are still shared and run the latest source, each with its own kept value (2 and 1)', saved && used && now !== 'V1' && is(seen.a, now, 2, true) && is(seen.b, now, 1, true) && sourceOf(lib, row) === v(now), { now, a: seen.a, b: seen.b });
    check('8 and the block that took its own copy still runs that copy, unshared, count 3; the second saved app still runs shared', own && seen.c?.shared === null && seen.c.n === '3' && seen.c.ver !== now && is(seen.z, 'Z1', 0, true), { c: seen.c, z: seen.z });
    check('8 ground (holds today): after a relaunch a Mini-App block still runs its source with what it kept (count 2)', seen.a?.n === '2' && /^V\d$/.test(seen.a.ver ?? ''), seen.a);
  });

  // ── 6: the library is a database like any other ───────────────────────────
  await part(6, async () => {
    await closeAll(); await cmd('workbench.view.show', 'view.canvas'); await sleep(600);
    check('6 the library is in the sidebar\'s tree as Mini-Apps', !!lib && (await until(async () => ((await treeRow(lib)) ?? '').includes(LIB), 6000)) !== null, lib ? { row: await treeRow(lib) } : NO_SAVE);
    if (lib) { await cmd('canvas.openPage', lib); await until(() => page.locator('.canvas-db-pane:visible').count(), 15000); }
    const table = lib ? await until(async () => { const t = await page.locator('.canvas-db-pane:visible').last().innerText().catch(() => ''); return t.includes(NAME) && t.includes(NAME2) && t; }, 8000) : null;
    check('6 it opens as a table whose rows are the saved apps, with a Source column', !!table && /Source/.test(table) && (await page.locator('.canvas-db-pane:visible [role="grid"], .canvas-db-pane:visible table').count()) > 0, lib ? { text: await page.locator('.canvas-db-pane:visible').last().innerText().catch(() => null) } : NO_SAVE);
    if (table) await shot('6-library-table');
    // The row renamed, as any page is.
    await closeAll();
    if (row) { void cmd('canvas.renamePage', row); const box = page.getByRole('dialog').getByRole('textbox').last(); await box.fill(RENAMED); await box.press('Enter'); }
    const renamed = row && await until(() => pageRow(row)?.title === RENAMED, 6000);
    if (a) await openPage(a);
    const ga = renamed ? await settle() : null;
    if (c) await openPage(c);
    const listed = renamed ? await menuOf() : null;
    check('6 the row renamed does not break the placements: still shared, same source and count; Use Library App… lists the new title', !!renamed && is(ga, now, 2, true) && J(cfg(a)?.app) === J({ database: lib, row }) && !!listed && listed.items.includes(RENAMED) && !listed.items.includes(NAME), row ? { renamed: !!renamed, ga, listed } : NO_SAVE);
    // The row sent to the Trash.
    await closeAll(); const errs = errors.length;
    if (row) { void cmd('canvas.deletePage', row); await page.getByRole('button', { name: 'Move to Trash' }).click(); }
    const trashed = row && await until(() => pageRow(row)?.a === 1, 8000);
    const seen = {};
    for (const [k, id] of [['a', a], ['b', b], ['z', z]]) { if (id) { await openPage(id); await until(() => read('#ver', null, 1500), 10000); seen[k] = await settle(); } }
    check('6 the row in the Trash: each placement keeps running its last copy with its own count, with no error', !!trashed && saved && used && seen.a.ver === now && seen.a.n === '2' && seen.b.ver === now && seen.b.n === '1' && errors.length === errs, row ? { trashed: !!trashed, now, a: seen.a, b: seen.b, errors: errors.slice(errs) } : NO_SAVE);
    check('6 drawn again they are no longer marked shared; the one on an unlocked page offers Save To Library again', !!trashed && saved && seen.a.shared === null && seen.b.shared === null && seen.a.offers.includes(SAVE) && !seen.a.offers.includes(OWN), row ? { a: seen.a, b: seen.b } : NO_SAVE);
    check('6 the other saved app is untouched: its placement is still shared and runs', !!trashed && is(seen.z, 'Z1', 0, true), seen.z ?? NO_SAVE);
    if (trashed) await shot('6-row-in-trash');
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
