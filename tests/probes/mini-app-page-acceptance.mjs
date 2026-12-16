// @acceptance: A Mini-App as a whole page (New › Mini-App Page, Fill Page on any sizable block, `page: true` on a block registration)
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   1  The sidebar's New menu lists Mini-App Page after Database and before the
//      template items. Picked: a new page, open, one running Mini-App that is as
//      wide as the page's content area and ends within 80 px of the pane's
//      bottom, and the page does not scroll.
//   2  It follows the pane: window shorter/narrower, taller/wider, side bar
//      hidden and shown.
//   3  A page like any other: in the tree, renamed, duplicated, to the Trash and
//      back; after a relaunch it fills and parallx.state is kept.
//   4  Fill Page on an ordinary page's Mini-App block: a toggle (aria-pressed)
//      reached by Tab. On: fills, no height edge, no Fit Content. Off: the
//      height and width from before. Each press one Ctrl+Z. Locked: not offered.
//   5  `page: true` in src/api/parallx.d.ts; a throwaway extension's block gets
//      "<label> Page" in the menu while it runs, one without `page` gets none.
//   6  Blank Page and Database still work; a Chart block has no Fill Page; no errors.
// Lines marked (holds today) are the ground: true before the build as well.
// Sizes are read on screen against the page's pane (.canvas-editor-wrapper, the scroller).
//
//   xvfb-run -a node tests/probes/mini-app-page-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot, setToolEnabled, openBlockList, openBlockListByKeys } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-page-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const APP = 'parallx.chat.app'; const CHART = 'parallx.chat.chart';
const EXT = 'probe-lab.pagelab'; const EXT_NAME = 'Probe Page Lab'; const PANEL = `${EXT}.panel`; const PLAIN = `${EXT}.plain`; const DRAWN = 'PANEL-RENDERED';
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(appRoot, 'data/extensions', EXT), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
// The throwaway extension: two sizable blocks, one that says it can be a page of its own and one that does not.
await fs.writeFile(path.join(appRoot, 'data/extensions', EXT, 'parallx-manifest.json'), JSON.stringify({ manifestVersion: 1, id: EXT, name: EXT_NAME, version: '0.0.1', publisher: 'probe-lab', description: 'A tiny tool the acceptance probe installs: two page blocks.', main: 'main.js', activationEvents: ['*'], engines: { parallx: '^0.1.0' }, contributes: {} }, null, 2));
await fs.writeFile(path.join(appRoot, 'data/extensions', EXT, 'main.js'), `export function activate(api, context) {
  const block = (name, label, text, more) => api.canvas.registerBlock({ typeId: '${EXT}.' + name, label, description: 'A probe block', icon: 'square', defaultConfig: {}, sizable: true, ...more,
    render(body) { const p = document.createElement('p'); p.textContent = text; body.appendChild(p); return { dispose() { p.remove(); } }; } });
  context.subscriptions.push(block('panel', 'Probe Panel', '${DRAWN}', { page: true }), block('plain', 'Probe Plain', 'PLAIN-RENDERED', {}));
}
export function deactivate() {}
`);
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The app under test: #o is a count kept with parallx.state, #boot is drawn once.
const keeper = `title: Keeper
<button id="b" type="button">Add One</button> <output id="o">…</output> <i id="boot"></i>
<script>
boot.textContent = Math.random().toString(36).slice(2);
let n = 0;
(async () => { try { const s = await parallx.state.get(); n = (s && s.n) || 0; o.textContent = n; } catch (e) { o.textContent = 'no state: ' + e.message; } })();
b.onclick = async () => { n++; try { await parallx.state.set({ n }); o.textContent = n; } catch (e) { o.textContent = 'set failed: ' + e.message; } };
</script>`;

const problems = []; const errors = []; const retried = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 800)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const near = (a, b, by = 4) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= by;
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
/** The id of the one page made since `before` was read; null when none or more than one was. */
const madeSince = (before) => until(() => { const now = pageIds().filter((id) => !before.includes(id)); return now.length === 1 ? now[0] : null; }, 8000);

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await resize(1440, 900);
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' }).hasCommand?.('canvas.newPageWithBlock')), 60000);
  await sleep(2500);
}
const resize = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { BrowserWindow.getAllWindows()[0].setSize(w, h); }, [w, h]);
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const shot = (name) => screenshot(app, page, path.join(root, `${name}.png`), { keepFocus: true });

// ── A block on the page that is shown, by its type ──────────────────────────
const block = (type = APP) => page.locator(`.canvas-toolblock[data-block-type="${type}"]:visible`).first();
const count = (type = APP) => page.locator(`.canvas-toolblock[data-block-type="${type}"]:visible`).count();
const inApp = () => block().frameLocator('iframe');
const read = (sel) => inApp().locator(sel).textContent({ timeout: 4000 }).then((s) => s.trim(), () => null);
/** The block against its pane: both sizes, the room left beside it and under it, how far the pane scrolls, the app's frame. */
const geo = (type) => page.evaluate((type) => {
  const el = [...document.querySelectorAll(`.canvas-toolblock[data-block-type="${type}"]`)].find((e) => e.getClientRects().length);
  const pane = el?.closest('.canvas-editor-wrapper');
  if (!pane) return null;
  const b = el.getBoundingClientRect(), p = pane.getBoundingClientRect(), f = el.querySelector('iframe')?.getBoundingClientRect();
  return { width: Math.round(b.width), height: Math.round(b.height), beside: pane.clientWidth - Math.round(b.width), under: Math.round(p.bottom - b.bottom), paneW: pane.clientWidth, paneH: pane.clientHeight, scrolls: pane.scrollHeight - pane.clientHeight, frame: f ? Math.round(f.height) : null };
}, type);
/** geo() once it has stopped changing: six readings alike over 1.5 s. A hidden window draws few frames, so a block's answer to its pane's new size can come 0.75 s after the pane stops. */
async function settle(type = APP) { let was = ''; let same = 0; let g = null; const end = Date.now() + 12000; while (Date.now() < end) { await sleep(300); g = await geo(type); const now = J(g); same = now === was ? same + 1 : 0; was = now; if (same >= 5 && g) break; } return g; }
/** Fills the pane: beside it no more than the page's two gutters, its bottom edge within 80 px of the pane's, at least half the pane tall. */
const fills = (g) => !!g && g.beside >= 0 && g.beside <= 160 && g.under >= -1 && g.under <= 80 && g.height >= g.paneH / 2;
const noScroll = (g) => !!g && g.scrolls <= 1;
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
/** A button of the block by its exact name, only when it is shown. */
const action = (name, type = APP) => block(type).getByRole('button', { name, exact: true }).and(page.locator(':visible'));
const shown = async (name, type = APP) => { await openBlockList(block(type)); return action(name, type).count(); };
const pressed = async (name, type = APP) => { await openBlockList(block(type)); return action(name, type).first().getAttribute('aria-pressed', { timeout: 2000 }).catch(() => null); };
async function click(name, type = APP) { if (!(await shown(name, type))) return false; await action(name, type).first().click(); await sleep(500); return true; }
const edges = (type = APP) => block(type).locator('[role="separator"]:visible').count();
const NO_FILL = 'no button named "Fill Page" shown in the block';
/** Edit Source, the text replaced by `src`, Done; true once the app drew. */
async function editSource(src) {
  if (!(await click('Edit Source'))) return false;
  const area = block().locator('textarea').first(); await area.waitFor(); await area.click();
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), src);
  await page.keyboard.press('Control+A'); await page.keyboard.press('Control+V'); await sleep(200);
  await click('Done');
  return !!(await until(() => read('#boot'), 10000));
}
async function closePage() { await sleep(1200); for (let k = 0; k < 6 && (await page.locator('.canvas-editor-wrapper:visible').count()); k++) { await cmd('workbench.action.closeActiveEditor'); await sleep(500); } }
async function openPage(id, type = APP) { await cmd('canvas.openPage', id); await until(async () => (await count(type)) === 1, 15000); await sleep(600); }
async function newPage(type, config, title) { const id = await cmd('canvas.newPageWithBlock', type, config, title); await until(async () => (await count(type)) === 1, 15000); await sleep(600); return id; }
async function lock() { await page.getByRole('button', { name: 'Page settings' }).click(); await page.getByRole('menuitemcheckbox', { name: 'Lock Page' }).click(); await sleep(800); return page.evaluate(() => !!document.querySelector('.canvas-locked')); }

// ── The sidebar's New menu, by the names a person reads ─────────────────────
const TODAY = ['Blank Page', 'Database', 'From Template…', 'Manage Templates…'];
/** The menu opened; its items' names in order (everything in the smallest box that holds both Manage Templates… and Blank Page). */
async function openNew() {
  await page.keyboard.press('Escape'); await cmd('workbench.view.show', 'view.canvas'); await sleep(400);
  await page.getByRole('button', { name: 'Show new-page options' }).first().click(); await sleep(400);
  return page.evaluate(() => {
    const vis = (e) => e.getClientRects().length > 0; const sel = 'button, [role^="menuitem"]';
    const last = [...document.querySelectorAll(sel)].filter(vis).filter((e) => e.textContent.trim() === 'Manage Templates…').pop();
    let box = last?.parentElement; while (box && !box.textContent.includes('Blank Page')) box = box.parentElement;
    return box ? [...box.querySelectorAll(sel)].filter(vis).map((e) => (e.getAttribute('aria-label') || e.textContent).trim()) : [];
  });
}
const closeNew = async () => { await page.keyboard.press('Escape'); await sleep(300); };
const newNames = async () => { const names = await openNew(); await closeNew(); return names; };
/** `name` picked in the New menu: the id of the page it made, or null (not offered, or no one page made). */
async function pick(name) {
  const before = pageIds(); const names = await openNew();
  if (!names.includes(name)) { await closeNew(); return null; }
  await page.locator('button:visible, [role^="menuitem"]:visible').filter({ hasText: new RegExp(`^\\s*${esc(name)}\\s*$`) }).last().click();
  return madeSince(before);
}
const between = (names, name) => names.indexOf('Database') >= 0 && names.indexOf(name) > names.indexOf('Database') && names.indexOf(name) < names.indexOf('From Template…');
const treeRow = (id) => page.locator(`.canvas-node[data-page-id="${id}"]:visible`).first().innerText({ timeout: 3000 }).then((s) => s.trim(), () => null);

try {
  await launch();

  // ── 1: the menu, the page it makes ────────────────────────────────────────
  const names = await newNames();
  check('1 ground (holds today): the New menu lists Blank Page, Database, From Template…, Manage Templates… in that order', J(names.filter((n) => TODAY.includes(n))) === J(TODAY), names);
  check('1 the New menu lists Mini-App Page after Database and before From Template…', between(names, 'Mini-App Page'), names);
  const NONE = 'no "Mini-App Page" in the New menu, or picking it made no page';
  const appPage = await pick('Mini-App Page');
  const there = appPage && await until(async () => (await count()) === 1, 15000);
  const text = there ? await until(() => inApp().locator('body').innerText({ timeout: 1500 }).then((t) => t.trim(), () => ''), 10000) : null;
  check('1 picking it makes one new page and opens it: one Mini-App block on it, its app running in a frame', !!there && !!text && (await page.locator('.canvas-toolblock:visible').count()) === 1, appPage ? { blocks: await count(), text } : NONE);
  const first = there ? await settle() : null;
  check('1 the block fills the pane: as wide as the page\'s content area, its bottom edge within 80 px of the pane\'s', fills(first), first ?? NONE);
  check('1 the page has no vertical scrollbar for the starter app', fills(first) && noScroll(first), first ?? NONE);
  if (there) await shot('1-mini-app-page');

  // ── 2: it follows the pane ────────────────────────────────────────────────
  const at = async (w, h) => { await resize(w, h); await sleep(600); return there ? settle() : null; };
  const smaller = await at(1100, 700); const larger = await at(1500, 980); const normal = await at(1440, 900);
  check('2 the window made shorter and narrower: the pane changed and the block fills it again', fills(smaller) && noScroll(smaller) && smaller.paneH < first.paneH - 100 && smaller.paneW < first.paneW - 100, there ? { first, smaller } : NONE);
  check('2 made taller and wider, then back to the normal size: it fills each time', fills(larger) && noScroll(larger) && larger.paneH > smaller.paneH + 100 && fills(normal) && near(normal.height, first.height, 3), there ? { larger, normal, first } : NONE);
  await cmd('workbench.action.toggleSidebar'); const hidden = there ? await settle() : null;
  if (there) await shot('2-side-bar-hidden');
  await cmd('workbench.action.toggleSidebar'); const again = there ? await settle() : null;
  check('2 the side bar hidden: the pane is wider and the block fills it; shown again: as before', fills(hidden) && hidden.paneW > first.paneW + 100 && fills(again) && near(again.width, first.width, 3), there ? { first, hidden, again } : NONE);

  // ── 3: a page like any other ──────────────────────────────────────────────
  const title = appPage ? pageRow(appPage)?.title : null;
  check('3 it is in the tree under its title', !!title && (await treeRow(appPage))?.includes(title), appPage ? { title, row: await treeRow(appPage) } : NONE);
  if (appPage) { void cmd('canvas.renamePage', appPage); const box = page.getByRole('dialog').getByRole('textbox').last(); await box.fill('Probe Whole Page'); await box.press('Enter'); }
  const renamed = appPage && await until(async () => pageRow(appPage)?.title === 'Probe Whole Page' && (await treeRow(appPage))?.includes('Probe Whole Page'), 6000);
  check('3 renamed: the tree and data.db have the new title, and the block still fills', !!renamed && fills(await settle()), appPage ? { stored: pageRow(appPage), row: await treeRow(appPage), now: await geo(APP) } : NONE);
  const source = there ? await editSource(keeper) : false;
  if (source) { await tap('#b'); await tap('#b'); await until(async () => (await read('#o')) === '2', 5000); }
  const kept = source ? await read('#o') : null;
  check('3 Edit Source and Done on that page: the probe\'s own app runs there, fills, and counts to 2 with parallx.state', kept === '2' && fills(await settle()), there ? { source, kept, now: await geo(APP) } : NONE);
  await closePage();
  const ids = pageIds();
  if (appPage) await cmd('canvas.duplicatePage', appPage);
  const copy = appPage ? await madeSince(ids) : null;
  const copied = copy && await until(async () => (await count()) === 1 && !!(await read('#boot')), 15000);
  check('3 duplicated: the copy is a page of its own, open, with the app running, and its block fills', !!copied && fills(await settle()) && pageRow(copy)?.a === 0, appPage ? { copy, row: copy && pageRow(copy), now: await geo(APP) } : NONE);
  await closePage();
  if (appPage) { void cmd('canvas.deletePage', appPage); await page.getByRole('button', { name: 'Move to Trash' }).click(); }
  const trashed = appPage && await until(async () => pageRow(appPage)?.a === 1 && (await treeRow(appPage)) === null, 8000);
  if (appPage) await cmd('canvas.restorePage', appPage);
  const restored = appPage && await until(async () => pageRow(appPage)?.a === 0 && !!(await treeRow(appPage)), 8000);
  if (restored) await openPage(appPage);
  check('3 sent to the Trash it leaves the tree; restored it is back, opens, and fills', !!trashed && !!restored && fills(await settle()), appPage ? { trashed, restored, now: await geo(APP) } : NONE);

  // ── 4: Fill Page on an ordinary page ──────────────────────────────────────
  await closePage();
  const plainId = await newPage(APP, { src: keeper }, 'Ordinary'); await until(() => read('#boot'), 10000);
  // A kept height first: three ArrowDowns on the height edge (three steps of undo).
  await block().locator('[role="separator"]').last().evaluate((h) => h.focus()); for (let k = 0; k < 3; k++) { await page.keyboard.press('ArrowDown'); await sleep(250); }
  const before = await settle(); const hadEdge = await edges(); const hadFit = await shown('Fit Content');
  check('4 ground (holds today): an ordinary page\'s Mini-App block sits in the text column with a kept height, a height edge and Fit Content', !fills(before) && before.beside > 300 && hadEdge === 1 && hadFit === 1 && (await pressed('Full Width')) === 'false', { before, hadEdge, hadFit });
  // What a Mini-App block draws around its frame (its bar, the app's own head and foot) is measured here, on a block that does not fill.
  const around = before.height - before.frame;
  check('1 the app\'s frame fills the filled block: no more is around it than around the frame of an ordinary page\'s block', fills(first) && near(first.height - first.frame, around, 4) && first.frame > before.frame + 100, { first, ordinary: before, around });
  check('4 its bar has Fill Page, a toggle that is not pressed', (await shown('Fill Page')) === 1 && (await pressed('Fill Page')) === 'false', { shown: await shown('Fill Page'), pressed: await pressed('Fill Page') });
  // By keyboard: Enter on the block's ••• opens its list, Tab to Fill Page, then Space.
  let tabs = 0;
  if (await shown('Fill Page')) { await openBlockListByKeys(page, block()); for (let n = 1; n <= 20 && !tabs; n++) { if (n > 1) await page.keyboard.press('Tab'); if (await action('Fill Page').first().evaluate((b) => b === document.activeElement)) tabs = n; } }
  if (tabs) { await page.keyboard.press('Space'); await sleep(500); }
  const on = await settle();
  check('4 Tab reaches Fill Page and Space presses it: pressed, and the block fills the pane', tabs > 0 && (await pressed('Fill Page')) === 'true' && fills(on), tabs ? { tabs, pressed: await pressed('Fill Page'), on } : NO_FILL);
  check('4 filled, the height edge and Fit Content are not offered (they were before)', tabs > 0 && fills(on) && hadEdge === 1 && hadFit === 1 && (await edges()) === 0 && (await shown('Fit Content')) === 0, tabs ? { edges: await edges(), fitContent: await shown('Fit Content') } : NO_FILL);
  if (tabs) await shot('4-fill-page-on');
  const off = await click('Fill Page'); const back = await settle();
  const same = (g) => !!g && near(g.height, before.height, 3) && near(g.width, before.width, 3);
  check('4 pressed again: unpressed, the block has the height and width from before, the edge and Fit Content are back', off && (await pressed('Fill Page')) === 'false' && same(back) && (await edges()) === 1 && (await shown('Fit Content')) === 1 && (await pressed('Full Width')) === 'false', off ? { before, back, edges: await edges() } : NO_FILL);
  /** One Ctrl+Z, made again from the block's title when the first changed nothing (the keys had no home). */
  const undo = async () => { const was = J(await settle()); await page.keyboard.press('Control+Z'); await sleep(500); if (J(await settle()) === was) { await block().click({ position: { x: 3, y: 3 } }); await page.keyboard.press('Control+Z'); await sleep(500); } return { g: await settle(), pressed: await pressed('Fill Page') }; };
  const z1 = off ? await undo() : null; const z2 = off ? await undo() : null;
  check('4 one Ctrl+Z undoes the second press alone: filled and pressed again', off && fills(z1.g) && z1.pressed === 'true', off ? z1 : NO_FILL);
  check('4 a second Ctrl+Z undoes the first press and no more: unpressed, the kept height as it was (not one ArrowDown back)', off && z2.pressed === 'false' && same(z2.g), off ? { before, z2 } : NO_FILL);
  const onAgain = off && await click('Fill Page'); await sleep(1200);
  await closePage(); await openPage(plainId);
  check('4 after the page is closed and reopened it is still pressed and fills', !!onAgain && (await pressed('Fill Page')) === 'true' && fills(await settle()), onAgain ? { pressed: await pressed('Fill Page'), now: await geo(APP) } : NO_FILL);
  await click('Fill Page'); await settle();
  const had = await shown('Fill Page'); const locked = await lock(); const lockedNow = await settle();
  check('4 on a locked page Fill Page is not offered (it was before the lock) and the block stays as it was', locked && had === 1 && (await shown('Fill Page')) === 0 && same(lockedNow), { locked, had, shownNow: await shown('Fill Page'), before, lockedNow });
  await lock(); await sleep(500);
  const filledThenLocked = (await click('Fill Page')) && fills(await settle()) && (await lock());
  check('4 a filled block on a page then locked stays filled, with no Fill Page offered', !!filledThenLocked && (await shown('Fill Page')) === 0 && fills(await settle()), filledThenLocked ? { shown: await shown('Fill Page'), now: await geo(APP) } : NO_FILL);
  await closePage();

  // ── 5: the contribution is generic ────────────────────────────────────────
  const dts = readFileSync(path.join(repo, 'src/api/parallx.d.ts'), 'utf8');
  check('5 src/api/parallx.d.ts has `page?: boolean` on a block registration, with a comment above it', /\*\/\s*readonly page\?: boolean/.test(dts), 'no `readonly page?: boolean` under a comment');
  const offNames = await newNames();
  const turnedOn = await setToolEnabled(page, EXT, true);
  const onNames = await until(async () => { const n = await newNames(); return n.includes('Probe Panel Page') && n; }, 8000) ?? await newNames();
  check('5 with the throwaway extension turned on the New menu lists Probe Panel Page between Database and From Template… (not before it was on); Mini-App Page is still there', turnedOn === true && !offNames.includes('Probe Panel Page') && between(onNames, 'Probe Panel Page') && between(onNames, 'Mini-App Page'), { turnedOn, offNames, onNames });
  await cmd('canvas.newPageWithBlock', PLAIN);
  const plainBlock = await until(async () => (await count(PLAIN)) === 1 && (await block(PLAIN).innerText()).includes('PLAIN-RENDERED'), 10000);
  check('5 its block registered without `page` gets no entry (ground: both blocks registered)', turnedOn === true && onNames.includes('Probe Panel Page') && !onNames.some((n) => /Probe Plain/.test(n)) && !!plainBlock, { onNames, plainBlock });
  const plainFill = plainBlock && await click('Fill Page', PLAIN);
  check('5 any sizable block has Fill Page: the extension\'s plain block has it, and pressed it fills', !!plainFill && (await pressed('Fill Page', PLAIN)) === 'true' && fills(await settle(PLAIN)), plainBlock ? { shown: await shown('Fill Page', PLAIN), now: await geo(PLAIN) } : 'the extension\'s plain block did not draw');
  await closePage();
  const NO_PANEL = 'no "Probe Panel Page" in the New menu, or picking it made no page';
  const panelPage = await pick('Probe Panel Page');
  const drew = panelPage && await until(async () => (await count(PANEL)) === 1 && (await block(PANEL).innerText()).includes(DRAWN), 10000);
  const panel = drew ? await settle(PANEL) : null;
  check('5 picking it makes a page whose one block drew what the extension rendered, and fills', !!drew && (await page.locator('.canvas-toolblock:visible').count()) === 1 && fills(panel) && noScroll(panel), panelPage ? { panel, text: await block(PANEL).innerText().catch(() => null) } : NO_PANEL);
  if (drew) await shot('5-probe-panel-page');
  const errs = errors.length;
  await setToolEnabled(page, EXT, false);
  const note = drew && await until(async () => { const t = await block(PANEL).innerText().catch(() => ''); return !t.includes(DRAWN) && t.includes(EXT_NAME) && /turned off|\boff\b|turn it on/i.test(t) && t; }, 8000);
  const goneNames = await newNames();
  check('5 turned off: the entry is gone from the menu, the page stays (tree, data.db) and its block shows the note naming the tool, with no error', !!note && !goneNames.includes('Probe Panel Page') && pageRow(panelPage)?.a === 0 && !!(await treeRow(panelPage)) && errors.length === errs, panelPage ? { goneNames, text: await block(PANEL).innerText().catch(() => null), errors: errors.slice(errs) } : NO_PANEL);
  if (drew) await shot('5-tool-off');
  await setToolEnabled(page, EXT, true);
  const redrew = drew && await until(async () => (await block(PANEL).innerText().catch(() => '')).includes(DRAWN), 8000);
  check('5 turned on again it draws again and fills, with no restart, and the entry is back', !!redrew && fills(await settle(PANEL)) && (await newNames()).includes('Probe Panel Page'), panelPage ? { text: await block(PANEL).innerText().catch(() => null), now: await geo(PANEL) } : NO_PANEL);
  await closePage();

  // ── 6: nothing that held breaks ───────────────────────────────────────────
  const blank = await pick('Blank Page');
  check('6 Blank Page from the same menu makes a page with no tool block and opens it (holds today)', !!blank && !!(await until(() => page.locator('.canvas-editor-wrapper:visible').count(), 8000)) && (await page.locator('.canvas-toolblock:visible').count()) === 0, { blank });
  await closePage();
  const dbs = all('SELECT id FROM databases').length; const db = await pick('Database');
  check('6 Database from the same menu makes a database (holds today)', !!(await until(() => all('SELECT id FROM databases').length === dbs + 1, 8000)), { db, before: dbs, now: all('SELECT id FROM databases').length });
  await closePage();
  await newPage(CHART);
  check('6 a Chart block (not sizable) draws and has no Fill Page (holds today)', (await count(CHART)) === 1 && (await shown('Fill Page', CHART)) === 0 && (await edges(CHART)) === 0, { blocks: await count(CHART), fillPage: await shown('Fill Page', CHART) });
  await closePage();

  // ── 3: after the app is quit and launched again ───────────────────────────
  await sleep(1500); await app.close(); app = null;
  await launch();
  if (appPage) await openPage(appPage);
  const late = appPage ? await settle() : null; const count2 = appPage ? await until(async () => (await read('#o')) === '2', 8000) : null;
  check('3 after a relaunch the Mini-App page still fills, with no scrollbar', fills(late) && noScroll(late), appPage ? late : NONE);
  check('3 and its app has the count it kept with parallx.state (2)', !!count2 && kept === '2', appPage ? { kept, now: await read('#o') } : NONE);
  if (appPage) await shot('3-after-relaunch');
  const nowNames = await newNames();
  check('5 after the relaunch the menu still lists Mini-App Page and Probe Panel Page', ['Mini-App Page', 'Probe Panel Page'].every((n) => between(nowNames, n)), nowNames);
  check('6 no page errors (holds today)', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await app?.close().catch(() => {});
}
if (retried.length) console.log(`   note: clicks that first went to the page, not the frame (place: times made again): ${retried.join('; ')}`);
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
