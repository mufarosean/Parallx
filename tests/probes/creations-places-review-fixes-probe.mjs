// creations-places-review-fixes-probe.mjs — the five review fixes of Getting
// around piece 10 (Creations onto the places point, f098e540), each seen on the
// real app with real keys and mouse:
//   C1  In the Character Studio place, a name typed and a pause past the 1 s
//       save: the tab becomes the character's own tab
//       (text-generator-character-editor/<file>, named for her), and the Name
//       field still has the keys: more letters typed land in it, and the name
//       on disk is the whole name.
//   C4  On the Tables place, textGenerator.newTable with a name: back on the
//       Tables tab, the new table is in its list (read from the page).
//   A2  The column's Home, Characters, Stories, Tables and Settings rows are
//       not drawn as grey system buttons: computed background transparent (or,
//       on the marked row, not the system button face), no border (width 0 or
//       style none, never outset), the column's own font.
//   A6  On the Stories and on the Tables place, a row is reached by Tab from
//       the page's title, has a name, its Delete shows while it has focus, and
//       Enter opens its own tab (text-generator-story/<file>,
//       text-generator-tables/<name>).
//   A7  A chat row in the column is reached by Tab, and Enter opens the chat's
//       own tab (text-generator-chat/<thread id>); its Delete shows on focus.
//   R1  A character's own tab shows her name once: in the kit header, with no
//       name field in sight; the header's Rename (mouse) puts the keys in the
//       name field and shows it; a new name typed and Tab away: the tab, the
//       header and the file on disk read it, the field out of sight again.
//   R2  The same on a story's own tab.
//   R1c and R2c also read the trail under the tabs: its last step is the new name.
// Screenshots of the focused rows (dark) in shots/.
//
// Run against a build (default: this checkout; PARALLX_PROBE_BUILD names another
// built tree, e.g. a worktree at an older commit, its ext/ used with it):
//   node scripts/build.mjs && xvfb-run -a node tests/probes/creations-places-review-fixes-probe.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { PROJECT_ROOT, launchEnv, screenshot, toolList, setToolEnabled } from './scene.mjs';

const BUILD = process.env.PARALLX_PROBE_BUILD ? path.resolve(process.env.PARALLX_PROBE_BUILD) : PROJECT_ROOT;
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'tests', '.tmp-creations-review-fixes');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace'); const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
try { await fs.symlink(path.join(BUILD, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
console.log(`[probe] build: ${BUILD}`);

const TOOL = 'parallx-community.creations-ai';
const COLUMN = '.view[data-view-id="textGenerator.home"]';
const TG = path.join(ws, '.parallx', 'extensions', 'text-generator');
const CHAT = { id: 'probe-thread-ada', title: 'Tea With Ada' };
const STORY = { file: 'story-probe1.json', id: 'story-probe1', title: 'The Engine Tale' };
const TABLE = 'probe-names';

let passed = 0; const failed = [];
const check = (name, ok, got) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (ok) passed += 1; else failed.push(name.split(' ')[0]); };
const sameName = (a, b) => String(a ?? '').trim().toLowerCase().replace(/[-_\s]+/g, ' ') === String(b ?? '').trim().toLowerCase().replace(/[-_\s]+/g, ' ');

let app; let page; const errors = [];
const wait = (ms) => page.waitForTimeout(ms);
async function launch() {
  app = await electron.launch({ args: ['.', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'], cwd: BUILD, env: launchEnv(appRoot) });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
  await page.setViewportSize({ width: 1400, height: 900 }).catch(() => {});
  await page.waitForSelector('[data-part-id="workbench.parts.titlebar"]', { state: 'attached', timeout: 90_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await wait(2_500);
}
async function ensureOn() {
  const t = (await toolList(page)).find((x) => x.id === TOOL);
  if (t && !t.enabled) { await setToolEnabled(page, TOOL, true); await wait(5_000); }
  return (await toolList(page)).find((x) => x.id === TOOL)?.enabled === true;
}
const runCmd = (id, args = [], cap = 8_000) => page.evaluate(async ({ id, args, cap }) => {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' });
  try { return await Promise.race([svc.executeCommand(id, ...args), new Promise((r) => setTimeout(() => r('(still running)'), cap))]); } catch (e) { return `failed: ${String(e?.message || e).slice(0, 160)}`; }
}, { id, args, cap });
const startCmd = (id) => page.evaluate((id) => { void window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' })?.executeCommand(id)?.catch?.(() => {}); }, id);
async function closeAll() {
  for (let i = 0; i < 40 && (await tabs()).length; i++) { await runCmd('workbench.action.closeActiveEditor'); await wait(250); }
  await page.keyboard.press('Escape').catch(() => {}); await wait(400);
}
/** The tabs a person sees, and which is in front. */
const tabs = () => page.evaluate(() => [...document.querySelectorAll('.editor-group .ui-tab')].filter((t) => !t.classList.contains('ui-tab--leaving') && t.getClientRects().length && !t.closest('.editor-pane-container')).map((t) => ({ id: t.dataset.tabId ?? '', label: (t.querySelector('.ui-tab-label')?.textContent ?? '').trim(), active: t.classList.contains('ui-tab--active') })));
const front = async () => (await tabs()).find((t) => t.active) ?? null;
/** The trail under the tabs of the group in front: its steps' labels. */
const trailNow = () => page.evaluate(() => {
  const act = [...document.querySelectorAll('.editor-group .ui-tab.ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
  const group = act?.closest('.editor-group');
  const ribbon = group?.querySelector('.editor-ribbon');
  if (!ribbon || !ribbon.getClientRects().length || ribbon.classList.contains('hidden')) return [];
  return [...ribbon.querySelectorAll('.parallx-breadcrumb-item')].filter((c) => c.getClientRects().length).map((c) => ((c.querySelector('.breadcrumb-label, [class*="label"]') ?? c).textContent ?? '').trim());
});
/** Where the keys are. */
const focusNow = () => page.evaluate(() => { const a = document.activeElement; return a ? { tag: a.tagName, cls: String(a.className ?? ''), label: a.getAttribute('aria-label') ?? '', value: 'value' in a ? String(a.value) : null, inPane: !!a.closest('.editor-pane-container'), inColumn: !!a.closest('.view[data-view-id="textGenerator.home"]') } : null; });
async function showColumn() {
  const shown = () => page.evaluate((C) => { const v = document.querySelector(C); return !!v && v.getClientRects().length > 0; }, COLUMN);
  if (await shown()) return true;
  const at = await page.evaluate(() => { const e = document.querySelector('.activity-bar-item[data-icon-id="text-generator-container"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (at) { await page.mouse.click(at.x, at.y); await wait(1_400); }
  return shown();
}
/** Tab pressed (up to `max` times) until the focused element matches `sel`; returns its name, or null. */
async function tabTo(sel, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab'); await wait(60);
    const hit = await page.evaluate((sel) => { const a = document.activeElement; return a && a.matches(sel) ? (a.getAttribute('aria-label') || a.innerText || '').trim().split('\n')[0] : null; }, sel);
    if (hit !== null) return { name: hit, presses: i + 1 };
  }
  return null;
}
/** Focus the page title of the tab in front (tabindex -1), as a move leaves it, so Tab starts from the page. */
const focusTitle = () => page.evaluate(() => { const t = [...document.querySelectorAll('.editor-pane-container .px-page-header__title')].find((x) => x.getClientRects().length); if (!t) return false; t.focus(); return document.activeElement === t; });
/** The focused row's Delete: shown (laid out, not see-through), once its fade has run? */
const focusedDeleteShown = async (delSel) => { await wait(300); return page.evaluate((delSel) => {
  for (const an of document.getAnimations()) { try { if (an.effect?.getComputedTiming().iterations !== Infinity) an.finish(); } catch { /* detached */ } }
  const a = document.activeElement; const d = a?.querySelector(delSel);
  if (!d) return { found: false };
  let e = d; let op = 1; while (e && e !== document.body) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return { found: true, shown: false, why: `display/visibility on ${e.className}` }; op *= Number(cs.opacity); e = e.parentElement; }
  return { found: true, shown: d.getClientRects().length > 0 && op > 0.5, opacity: op };
}, delSel); };

async function answerDialog(text) {
  const ok = await page.waitForSelector('.parallx-modal-input, .parallx-quickpick-input', { state: 'visible', timeout: 6_000 }).then(() => true, () => false);
  if (!ok) return false;
  await page.focus('.parallx-modal-input, .parallx-quickpick-input').catch(() => {});
  await page.keyboard.type(text, { delay: 30 }); await wait(400);
  await page.keyboard.press('Enter'); await wait(2_800);
  return true;
}
const tgFiles = async (dir) => { try { return await fs.readdir(path.join(TG, dir)); } catch { return []; } };

try {
  // Run 1: Creations on; it scaffolds Ada Lovelace.
  await launch();
  const on = await ensureOn();
  await wait(3_000);
  await app.close(); app = null;
  const adaFile = (await tgFiles('characters')).find((f) => f === 'ada-lovelace.json');
  console.log(`[seed] Creations on: ${on}; Ada scaffolded: ${!!adaFile}`);
  // The seed: a chat with Ada, a story, a table.
  const now = Date.now();
  const dir = path.join(TG, 'threads', CHAT.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'thread.json'), JSON.stringify({ id: CHAT.id, title: CHAT.title, characters: [{ file: 'ada-lovelace.json', addedAt: now }], writingPreset: 'immersive-rp', pov: '', userName: 'Anon', userPlaysAs: null, responseLength: null, temperatureOverride: null, maxTokensOverride: null, contextWindowOverride: null, modelId: null, autoReply: true, writingPresetOverride: '', responseLengthOverride: '', standingNote: '', smartTurnOrder: false, supportingCast: [], createdAt: now, updatedAt: now }, null, 2));
  await fs.writeFile(path.join(dir, 'messages.jsonl'), `${JSON.stringify({ role: 'assistant', author: 'ai', content: 'Good day! Shall we talk of engines?', timestamp: now })}\n`);
  await fs.mkdir(path.join(TG, 'stories'), { recursive: true });
  await fs.writeFile(path.join(TG, 'stories', STORY.file), JSON.stringify({ id: STORY.id, title: STORY.title, brief: { premise: 'An engine that writes.' }, chapters: [{ id: 'ch-1', title: 'Chapter 1' }], beats: [], memory: '', memoryAt: 0, createdAt: now, updatedAt: now }, null, 2));
  await fs.mkdir(path.join(TG, 'tables'), { recursive: true });
  await fs.writeFile(path.join(TG, 'tables', `${TABLE}.txt`), 'output\n  [name]\n\nname\n  Ada\n  Grace\n  Charles\n');

  // Run 2.
  await launch();
  await ensureOn();
  await wait(2_000);

  // ── C1. The Studio: a name typed, a pause, the tab becomes hers; the keys stay in the field ──
  await closeAll();
  await runCmd('textGenerator.newCharacter'); await wait(2_800);
  const c1Before = await front();
  const nameAt = await page.evaluate(() => { const i = [...document.querySelectorAll('.editor-pane-container input[aria-label="Name"]')].find((x) => x.getClientRects().length); if (!i) return null; i.scrollIntoView({ block: 'nearest' }); const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const charsBefore = new Set(await tgFiles('characters'));
  if (nameAt) { await page.mouse.click(nameAt.x, nameAt.y); await page.keyboard.type('Grace', { delay: 50 }); }
  await wait(2_500); // past the 1 s save
  const c1Mid = await front();
  const c1MidFocus = await focusNow();
  await page.keyboard.type(' Hopper', { delay: 50 });
  await wait(2_500);
  const c1After = await front();
  const c1Focus = await focusNow();
  const newChar = (await tgFiles('characters')).filter((f) => !charsBefore.has(f) && f.endsWith('.json'));
  let diskName = null;
  try { diskName = JSON.parse(await fs.readFile(path.join(TG, 'characters', newChar[0]), 'utf8')).name; } catch { /* none */ }
  await screenshot(app, page, path.join(shots, 'c1-studio-became-her-tab.png'), { keepFocus: true });
  const herId = newChar[0] ? `${TOOL}:text-generator-character-editor:${newChar[0]}` : '(none)';
  check('C1a in the Character Studio place (its tab "Character Studio"), "Grace" typed in Name, a pause past 1 s: the tab in front is her own (text-generator-character-editor/<her file>), named "Grace"',
    c1Before?.label === 'Character Studio' && c1Mid?.id === herId && c1Mid?.label === 'Grace', { before: c1Before, mid: c1Mid, newChar });
  check('C1b after that change of tab, the keys are still in the Name field (it holds "Grace")',
    c1MidFocus?.tag === 'INPUT' && c1MidFocus.label === 'Name' && c1MidFocus.value === 'Grace' && c1MidFocus.inPane, c1MidFocus);
  check('C1c " Hopper" typed on: the letters land in the Name field ("Grace Hopper"), the tab is named "Grace Hopper", and the name on disk is "Grace Hopper"',
    c1Focus?.tag === 'INPUT' && c1Focus.label === 'Name' && c1Focus.value === 'Grace Hopper' && c1After?.id === herId && c1After?.label === 'Grace Hopper' && diskName === 'Grace Hopper', { focus: c1Focus, tab: c1After, diskName });

  // ── C4. New Table from the Tables place: back on Tables, the new table is listed ──
  await closeAll();
  await runCmd('textGenerator.openTables'); await wait(2_600);
  const tablesTab = await front();
  const listNames = () => page.evaluate(() => [...document.querySelectorAll('.editor-pane-container .tg-cc-row')].filter((r) => r.getClientRects().length).map((r) => (r.querySelector('.tg-cc-row-name')?.textContent ?? r.innerText ?? '').trim()));
  const c4Before = await listNames();
  await startCmd('textGenerator.newTable');
  const answered = await answerDialog('probe dice');
  const c4Thing = await front();
  const tabAt = await page.evaluate((id) => { const t = [...document.querySelectorAll('.editor-group .ui-tab')].find((x) => x.dataset.tabId === id && x.getClientRects().length); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, tablesTab?.id ?? '');
  if (tabAt) { await page.mouse.click(tabAt.x, tabAt.y); await wait(1_500); }
  const c4Back = await front();
  const c4After = await listNames();
  const onDisk = (await tgFiles('tables')).includes('probe-dice.txt');
  await screenshot(app, page, path.join(shots, 'c4-tables-after-new.png'));
  check('C4 on the Tables place, textGenerator.newTable "probe dice": the table on disk, its own tab opened; back on the Tables tab (clicked), "probe dice" is in its list (it was not before)',
    tablesTab?.label === 'Tables' && answered && onDisk && c4Thing?.id === `${TOOL}:text-generator-tables:probe-dice` && c4Back?.id === tablesTab?.id && !c4Before.some((n) => sameName(n, 'probe dice')) && c4After.some((n) => sameName(n, 'probe dice')),
    { tablesTab, answered, onDisk, thing: c4Thing, back: c4Back, before: c4Before, after: c4After });

  // ── A2. The column's rows drawn as rows, not system buttons ──
  await closeAll();
  await runCmd('textGenerator.openStories'); await wait(2_400); // one row marked
  await showColumn();
  const rows = await page.evaluate((C) => {
    const v = document.querySelector(C); if (!v) return null;
    const colFont = getComputedStyle(v).fontFamily;
    const want = ['Home', 'Characters', 'Stories', 'Tables', 'Settings'];
    return want.map((label) => {
      const e = [...v.querySelectorAll('a, button, [role="link"], [role="button"], .tg-nav-item')].filter((x) => x.getClientRects().length && (x.innerText ?? '').split('\n')[0].trim() === label).find((x, _i, all) => !all.some((y) => y !== x && y.contains(x)));
      if (!e) return { label, found: false };
      const cs = getComputedStyle(e);
      return { label, found: true, tag: e.tagName, bg: cs.backgroundColor, borderStyle: cs.borderTopStyle, borderWidth: cs.borderTopWidth, appearance: cs.appearance, font: cs.fontFamily === colFont, current: e.getAttribute('aria-current') === 'page' };
    });
  }, COLUMN);
  const SYSTEM_FACE = /^rgb\((239|240), \1, \1\)$/; // Chromium's ButtonFace grey
  const flat = (r) => r.found && (r.current ? !SYSTEM_FACE.test(r.bg) : (r.bg === 'rgba(0, 0, 0, 0)' || r.bg === 'transparent')) && (r.borderWidth === '0px' || r.borderStyle === 'none') && r.borderStyle !== 'outset' && r.font;
  check('A2 the column\'s Home, Characters, Stories, Tables and Settings rows: background transparent (the marked row: its mark, not the system grey), no border (never outset), the column\'s font',
    !!rows && rows.length === 5 && rows.every(flat), rows);
  await screenshot(app, page, path.join(shots, 'a2-column-rows.png'));

  // ── A6. Stories and Tables: a row by Tab, its Delete on focus, Enter opens its own tab ──
  for (const [place, cmdId, name, wantId] of [['Stories', 'textGenerator.openStories', STORY.title, `${TOOL}:text-generator-story:${STORY.file}`], ['Tables', 'textGenerator.openTables', TABLE, `${TOOL}:text-generator-tables:${TABLE}`]]) {
    await closeAll();
    await runCmd(cmdId); await wait(2_600);
    const placeTab = await front();
    const titled = await focusTitle();
    // Tab until the row named for the thing.
    let reached = null;
    for (let i = 0; i < 80 && !reached; i++) {
      await page.keyboard.press('Tab'); await wait(60);
      const f = await page.evaluate(() => { const a = document.activeElement; return a?.classList.contains('tg-cc-row') ? { name: (a.getAttribute('aria-label') || '').trim(), text: (a.querySelector('.tg-cc-row-name')?.textContent ?? '').trim(), role: a.getAttribute('role') } : null; });
      if (f && sameName(f.text, name)) reached = { ...f, presses: i + 1 };
    }
    const del = reached ? await focusedDeleteShown('.tg-cc-row-action--danger') : null;
    if (reached) await screenshot(app, page, path.join(shots, `a6-${place.toLowerCase()}-row-focused.png`), { keepFocus: true });
    if (reached) { await page.keyboard.press('Enter'); await wait(2_600); }
    const opened = await front();
    check(`A6 ${place}: from the page's title, Tab reaches the "${name}" row (a named control)`, placeTab?.label === place && titled && !!reached && !!reached.name && reached.role === 'button', { placeTab, titled, reached });
    check(`A6 ${place}: that row focused, its Delete is shown`, !!del?.shown, del);
    check(`A6 ${place}: Enter on it opens its own tab (${wantId.split(':').slice(1).join('/')})`, !!reached && opened?.id === wantId && sameName(opened.label, name), { opened });
  }

  // ── A7. A chat row in the column, by Tab; Enter opens the chat ──
  await closeAll();
  await showColumn();
  const fromRow = await page.evaluate((C) => { const v = document.querySelector(C); const e = [...(v?.querySelectorAll('.tg-nav-item, button, a') ?? [])].filter((x) => x.getClientRects().length && (x.innerText ?? '').split('\n')[0].trim() === 'Settings').pop(); e?.focus(); return !!e && document.activeElement === e; }, COLUMN);
  const chatRow = fromRow ? await tabTo('.tg-chat-row', 30) : null;
  const chatDel = chatRow ? await focusedDeleteShown('.tg-chat-row-delete') : null;
  if (chatRow) await screenshot(app, page, path.join(shots, 'a7-chat-row-focused.png'), { keepFocus: true });
  if (chatRow) { await page.keyboard.press('Enter'); await wait(2_800); }
  const chatTab = await front();
  check(`A7 from the column's Settings row, Tab reaches the "${CHAT.title}" chat row (named)`, fromRow && !!chatRow && /Tea With Ada/.test(chatRow.name), { fromRow, chatRow });
  check('A7 that chat row focused, its Delete is shown', !!chatDel?.shown, chatDel);
  check(`A7 Enter on it opens the chat's own tab (text-generator-chat/${CHAT.id})`, !!chatRow && chatTab?.id === `${TOOL}:text-generator-chat:${CHAT.id}`, { chatTab });
  // Twice: back to the column, the same row by Tab, Enter: still the one chat tab.
  const fromRow2 = await page.evaluate((C) => { const v = document.querySelector(C); const e = [...(v?.querySelectorAll('.tg-nav-item, button, a') ?? [])].filter((x) => x.getClientRects().length && (x.innerText ?? '').split('\n')[0].trim() === 'Settings').pop(); e?.focus(); return !!e && document.activeElement === e; }, COLUMN);
  const chatRow2 = fromRow2 ? await tabTo('.tg-chat-row', 30) : null;
  if (chatRow2) { await page.keyboard.press('Enter'); await wait(2_400); }
  const t2 = await tabs();
  check('A7 again (Tab to the row, Enter): the same chat tab in front, not a second one', !!chatRow2 && (await front())?.id === `${TOOL}:text-generator-chat:${CHAT.id}` && t2.filter((t) => t.id === `${TOOL}:text-generator-chat:${CHAT.id}`).length === 1, { chatRow2, tabs: t2 });

  // ── R. A character's and a story's own tab: the name shown once (the header); Rename brings the field back ──
  // Last, as the rename may move a file the checks above use.
  const nameRead = () => page.evaluate(() => {
    const pane = [...document.querySelectorAll('.editor-pane-container')].find((p) => p.getClientRects().length && p.querySelector('.cr-thing'));
    if (!pane) return null;
    const seen = (e) => { if (!e.getClientRects().length) return false; for (let x = e; x && x !== document.body; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false; } return true; };
    const title = [...pane.querySelectorAll('.px-page-header__title')].find(seen);
    const fields = [...pane.querySelectorAll('input.cs-title')];
    const field = fields[0] ?? null;
    const a = document.activeElement;
    return { header: (title?.textContent ?? '').trim(), shownFields: fields.filter(seen).map((f) => f.value), fieldValue: field ? field.value : null, focusInField: !!field && a === field, fieldShown: !!field && seen(field), text: pane.innerText };
  });
  const renameAt = () => page.evaluate(() => {
    const pane = [...document.querySelectorAll('.editor-pane-container')].find((p) => p.getClientRects().length && p.querySelector('.cr-thing'));
    const b = pane && [...pane.querySelectorAll('.px-page-header button, .px-page-header [role="button"]')].find((x) => x.getClientRects().length && /rename/i.test(`${x.getAttribute('aria-label') ?? ''} ${x.innerText ?? ''}`));
    if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  const occurrences = (text, name) => (String(text ?? '').match(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) ?? []).length;
  const charNames = async () => { const out = []; for (const f of (await tgFiles('characters')).filter((x) => x.endsWith('.json'))) { try { out.push(JSON.parse(await fs.readFile(path.join(TG, 'characters', f), 'utf8')).name); } catch { /* not one */ } } return out; };
  const storyTitle = async () => { try { return JSON.parse(await fs.readFile(path.join(TG, 'stories', STORY.file), 'utf8')).title; } catch { return null; } };
  for (const [tag, what, cmdId, open, oldName, newName, kind, onDisk] of [
    ['R1', 'character', 'textGenerator.openCharacters', 'Ada Lovelace', 'Ada Lovelace', 'Ada King', 'text-generator-character-editor', async () => (await charNames()).includes('Ada King')],
    ['R2', 'story', 'textGenerator.openStories', STORY.title, STORY.title, 'The Engine Saga', 'text-generator-story', async () => (await storyTitle()) === 'The Engine Saga'],
  ]) {
    await closeAll();
    await runCmd(cmdId); await wait(2_600);
    // Press the thing's card or row on its place.
    const at = await page.evaluate((name) => {
      const pane = [...document.querySelectorAll('.editor-pane-container')].find((p) => p.getClientRects().length);
      const hits = [...(pane?.querySelectorAll('button, [role="button"], a, .tg-cc-row, [class*="card"]') ?? [])].filter((x) => x.getClientRects().length && (x.innerText ?? '').includes(name));
      const e = hits.find((x) => !hits.some((y) => y !== x && x.contains(y))) ?? hits[0];
      if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + Math.min(40, r.width / 2), y: r.y + r.height / 2 };
    }, open);
    if (at) { await page.mouse.click(at.x, at.y); await wait(2_800); }
    const tab0 = await front();
    const r0 = await nameRead();
    await screenshot(app, page, path.join(shots, `r-${what}-tab.png`));
    check(`${tag}a ${what}: its own tab (${kind}), the name "${oldName}" in the header and in no name field shown (once)`,
      !!tab0 && tab0.id.includes(`:${kind}:`) && !!r0 && r0.header === oldName && r0.shownFields.length === 0 && r0.fieldValue === oldName,
      { tab: tab0, header: r0?.header, shownFields: r0?.shownFields, fieldValue: r0?.fieldValue, inText: occurrences(r0?.text, oldName) });
    const btn = await renameAt();
    if (btn) { await page.mouse.click(btn.x, btn.y); await wait(600); }
    const r1 = await nameRead();
    await screenshot(app, page, path.join(shots, `r-${what}-renaming.png`), { keepFocus: true });
    check(`${tag}b ${what}: the header's Rename pressed: the keys are in the name field and it is shown`, !!btn && !!r1 && r1.focusInField && r1.fieldShown, { btn, focusInField: r1?.focusInField, fieldShown: r1?.fieldShown });
    if (r1?.focusInField) { await page.keyboard.press('Control+A'); await page.keyboard.type(newName, { delay: 40 }); await wait(400); await page.keyboard.press('Tab'); }
    await wait(3_000); // past the save
    const tab2 = await front();
    const r2 = await nameRead();
    const disk = await onDisk();
    const trail2 = await trailNow();
    check(`${tag}c ${what}: "${newName}" typed, Tab away: the tab is named "${newName}", the header reads "${newName}", the trail ends "${newName}", the file on disk has it, the name field out of sight again`,
      !!r1?.focusInField && tab2?.label === newName && tab2.id.includes(`:${kind}:`) && r2?.header === newName && trail2[trail2.length - 1] === newName && !trail2.includes(oldName) && disk && r2.shownFields.length === 0,
      { tab: tab2, header: r2?.header, trail: trail2, shownFields: r2?.shownFields, disk, chars: what === 'character' ? await charNames() : undefined });
  }
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  failed.push('the probe stopped');
  try { await page.screenshot({ path: path.join(shots, 'stopped.png') }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
console.log(`[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`RESULT: ${passed}/${passed + failed.length} passed${failed.length ? ` (failed: ${failed.join(', ')})` : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = failed.length ? 1 : 0;
