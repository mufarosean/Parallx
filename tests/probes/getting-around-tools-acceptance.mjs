// getting-around-tools-acceptance.mjs — @acceptance for "Getting around",
// piece 11 (docs/MASTER_LIST.md, "Getting around: one way to move in every
// tool", "The order of work" item 11; his picks 1A, 2A, 3A and the rules every
// tab follows): Tools and Extensions' places in one tab, Workspace Graph's
// title and tab icon, the Browser's History opening once.
//
// Written from the request before the build, by a verifier who is not the
// builder. The builder does not edit this file. Every line not marked [guard]
// failed on the app as it was when it was written (dev at 1948ebcc); the lines
// marked [guard] passed then and must keep passing.
//
// The builder's calls, tested as the spec:
//   Tools and Extensions (built-in parallx.tool-gallery) on the places point:
//   tool id `tools`, title "Tools and Extensions", a visible icon on the tab.
//   Places: `list` (tab "Tools and Extensions", trail the one crumb "Tools and
//   Extensions", marked current, address parallx://place/tools/list) and `tool`
//   with param id=<tool id> (tab = the tool's display name, e.g. "Planner";
//   trail "Tools and Extensions › Planner"; address
//   parallx://place/tools/tool?id=parallx.planner). The trail's first crumb goes
//   back to the list in the same tab. Ctrl+click on a list row, or the tab's
//   menu Open in Its Own Tab, opens a place in a tab of its own. Every place has
//   the kit page header (.px-page-header__title) as its title, the tool's page
//   titled with the tool's name; the keys land on that title after a move by
//   keyboard or command. On a tool's page its Enable/Disable (and Uninstall for
//   an external tool) and its Details / Feature Contributions / Runtime Status
//   switch stay; a tool turned off from its page keeps the page.
//   Tabs the older build saved ('tool-gallery' and 'tool-detail' tool editors,
//   the shape read from the workspace-state.json the app at 1948ebcc writes)
//   come back as places in ONE tab, on the one that was showing.
//   Workspace Graph (ext/workspace-graph): kit page header title "Workspace
//   Graph"; its tab an icon (an svg in the tab's icon slot), also for a tab the
//   older build saved (icon 'codicon-graph'); one tab however it is opened.
//   Browser (ext/browser): one History tab, named "History", whichever of the
//   History row (browser.side.history), Ctrl+H and the command
//   browser.openHistory is used, in either order, pressed quickly twice too;
//   the Browser's own Back for its pages stays as it is.
//
// What it holds the piece to (each a line below):
//   R. The older build's saved tabs (Home, a 'tool-gallery' tab, 'tool-detail'
//      Planner (showing), a Workspace Graph tab, 'tool-detail' Browser, one group)
//      come back as ONE Tools and Extensions tab on Planner's page, nothing
//      doubled, the Workspace Graph tab with an icon.
//   W. Every way in: the column's row (mouse, then Enter), View menu, Tools menu,
//      Home's "Turn On Tools…", the command, Ctrl+P's tool row, a list row (mouse
//      and Enter), a place address link in a page: exactly one Tools and
//      Extensions tab, the right place, name, trail, address, kit title; the keys
//      on the title after a keyboard or command move.
//   T. The trail's first crumb back to the list in the same tab; Alt+Left back
//      to the list in the same tab.
//   O. Ctrl+click on a list row, the tab's menu Open in Its Own Tab.
//   P. On a tool's page: Enable/Disable, Uninstall (external), the three-way
//      switch [guards]; Disable from the page keeps the page [guard].
//   S. After the app is closed and opened, the one tab comes back on its place.
//   G. Workspace Graph: title, icon, one tab (command twice, and its side view's
//      expand button when the app shows that view).
//   H. Browser History once; B. Back on Browser pages (two local pages served by
//      the probe on localhost) [guards].
//   X. Turned off: Workspace Graph's tab goes, the Browser's tabs and column
//      row go [guards]; Tools and Extensions is required [guard]; Planner's
//      places still work [guard].
// Read in code, not a check: Settings has no link to a tool's page (no
// 'tool-detail' or tools.showInstalled in src/built-in/settings or the
// settings editor at 1948ebcc).
// Screenshots (shots/) of the list, a tool's page (dark and light), Workspace
// Graph and History are for a person to look at, not judged here.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/getting-around-tools-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { PROJECT_ROOT, launchApp, cmd, screenshot, toolList, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'tests', '.tmp-getting-around-tools');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace'); const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
try { await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }

let passed = 0; const failed = []; const guards = [];
const check = (name, ok, got, { guard = false } = {}) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${guard ? '[guard] ' : ''}${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
  if (guard) guards.push(name.split(' ')[0]);
  if (ok) passed += 1; else failed.push(name);
};

const TG = 'parallx.tool-gallery';
const WG = 'parallx.workspace-graph';
const BR = 'parallx.browser';
const PLANNER = { id: 'parallx.planner', name: 'Planner' };
const BROWSER = { id: BR, name: 'Browser' };
const GRAPH = { id: WG, name: 'Workspace Graph' };
const LIST = 'Tools and Extensions';
const LIST_ADDR = 'parallx://place/tools/list';
const toolAddr = (t) => `parallx://place/tools/tool?id=${t.id}`;

/** The parts of a place address: its tool, place and parameters. */
function parseAddr(a) {
  const m = /^parallx:\/\/place\/([^/?#]+)\/([^?#]*)(?:\?([^#]*))?$/i.exec(String(a ?? ''));
  if (!m) return null;
  const params = {};
  for (const [k, v] of new URLSearchParams(m[3] ?? '')) params[k] = v;
  return { tool: m[1], place: decodeURIComponent(m[2]), params };
}

let app; let page; let errors = [];
const wait = (ms) => page.waitForTimeout(ms);

/** What a person sees: the tabs, the trail under them, the page in front, the focus. */
const read = () => page.evaluate(({ TG, WG, BR }) => {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const tabs = [...document.querySelectorAll('.editor-group .ui-tab')].filter((t) => !t.classList.contains('ui-tab--leaving') && vis(t) && !t.closest('.editor-pane-container')).map((t) => {
    const icon = t.querySelector('.ui-tab-icon');
    return {
      id: t.dataset.tabId ?? '', label: (t.querySelector('.ui-tab-label')?.textContent ?? '').trim(), active: t.classList.contains('ui-tab--active'),
      icon: !!icon && vis(icon) && !!icon.querySelector('svg, img'),
      group: t.closest('.editor-group')?.getAttribute('data-editor-group-id') ?? null,
    };
  });
  const act = tabs.find((t) => t.active) ?? null;
  const group = act ? document.querySelector(`.editor-group[data-editor-group-id="${act.group}"]`) : null;
  const ribbon = group?.querySelector('.editor-ribbon');
  const crumbs = ribbon && vis(ribbon) && !ribbon.classList.contains('hidden')
    ? [...ribbon.querySelectorAll('.parallx-breadcrumb-item')].filter(vis).map((c) => ({
      label: ((c.querySelector('.breadcrumb-label, [class*="label"]') ?? c).textContent ?? '').trim(),
      icon: !!c.querySelector('svg, img'), address: c.dataset.address ?? '',
      current: c.classList.contains('current') || !!c.getAttribute('aria-current'),
    }))
    : [];
  const panes = group?.querySelector('.editor-pane-container');
  const inPane = (sel) => [...(panes?.querySelectorAll(sel) ?? [])].filter(vis);
  const titles = inPane('.px-page-header__title').map((e) => norm(e.textContent));
  const list = inPane('.tool-gallery-list').length > 0;
  const toolPage = inPane('.tool-editor').length > 0;
  const buttons = inPane('button, [role="button"]').flatMap((b) => [norm(b.textContent), norm(b.getAttribute('aria-label'))]).filter(Boolean);
  const switchTabs = inPane('.tool-editor-tab, [role="tab"]').map((b) => norm(b.textContent));
  const brAddress = inPane('.br-address')[0];
  const ae = document.activeElement;
  const of = (prefix) => tabs.filter((t) => t.id.startsWith(`${prefix}:`));
  return {
    count: tabs.length, labels: tabs.map((t) => t.label), active: act?.label ?? null, activeId: act?.id ?? null, activeIcon: act?.icon ?? false,
    tools: of(TG).map((t) => t.label), toolsIds: of(TG).map((t) => t.id), activeIsTools: !!act && act.id.startsWith(`${TG}:`),
    graph: of(WG).map((t) => ({ label: t.label, id: t.id, icon: t.icon })), browser: of(BR).map((t) => ({ label: t.label, id: t.id })),
    home: tabs.filter((t) => t.id.startsWith('parallx.home:')).length,
    crumbs, address: crumbs.length ? crumbs[crumbs.length - 1].address : '',
    title: titles[0] ?? null, titles, list, toolPage, buttons, switchTabs, text: norm(panes ? [...panes.children].filter(vis).map((c) => c.innerText).join(' ') : '').slice(0, 3000),
    brUrl: brAddress ? brAddress.value : null,
    browserColumn: !!document.querySelector('.activity-bar-item[data-icon-id="browser-container"]'),
    focus: ae ? { tag: ae.tagName, cls: String(ae.className ?? ''), text: norm(ae.textContent).slice(0, 60), inEditor: !!panes?.contains(ae) } : null,
  };
}, { TG, WG, BR });
const titleFocused = (s, name) => !!s.focus && /\bpx-page-header__title\b/.test(s.focus.cls) && s.focus.inEditor && s.focus.text === name;
const short = (s) => ({ active: s.active, activeId: s.activeId, tools: s.tools, crumbs: s.crumbs.map((c) => c.label), address: s.address, title: s.title });

/** On the list, in exactly one Tools and Extensions tab, in front. */
function atList(s, { many = false } = {}) {
  if (!((many || s.tools.length === 1) && s.activeIsTools && s.active === LIST && s.activeIcon)) return false;
  if (s.crumbs.length !== 1 || s.crumbs[0].label !== LIST || !s.crumbs[0].current) return false;
  const a = parseAddr(s.address);
  if (!a || a.tool !== 'tools' || a.place !== 'list') return false;
  return s.list && s.title === LIST;
}
/** On a tool's page, in exactly one Tools and Extensions tab, in front. */
function atTool(s, t, { many = false } = {}) {
  if (!((many || s.tools.length === 1) && s.activeIsTools && s.active === t.name && s.activeIcon)) return false;
  if (s.crumbs.length !== 2 || s.crumbs[0].label !== LIST || s.crumbs[1].label !== t.name || !s.crumbs[0].icon) return false;
  const a = parseAddr(s.address);
  if (!a || a.tool !== 'tools' || a.place !== 'tool' || a.params.id !== t.id) return false;
  return s.toolPage && s.title === t.name;
}

const centre = (sel) => page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
async function clickAt(at, { ctrl = false, right = false, ms = 1_800 } = {}) {
  if (!at) return false;
  if (ctrl) await page.keyboard.down('Control');
  await page.mouse.click(at.x, at.y, { button: right ? 'right' : 'left' });
  if (ctrl) await page.keyboard.up('Control');
  await wait(ms);
  return true;
}
const clickSel = async (sel, opts) => clickAt(await centre(sel), opts);
/** A row of the list in front (its name `name`): its centre; with focus, the row is focused. */
const listRow = (name, { focus = false } = {}) => page.evaluate(({ name, focus }) => {
  const act = [...document.querySelectorAll('.editor-group .ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
  const panes = act?.closest('.editor-group')?.querySelector('.editor-pane-container');
  const r = [...(panes?.querySelectorAll('.tool-gallery-row') ?? [])].find((x) => x.getClientRects().length && (x.querySelector('.tool-gallery-row-name')?.textContent ?? '').trim() === name);
  if (!r) return null;
  r.scrollIntoView({ block: 'center' });
  if (focus) r.focus();
  const nameEl = r.querySelector('.tool-gallery-row-name') ?? r;
  const b = nameEl.getBoundingClientRect();
  return { x: b.x + Math.min(30, b.width / 2), y: b.y + b.height / 2, focused: document.activeElement === r };
}, { name, focus });
/** A visible button in the page in front whose text or name is `text`. */
const inPageAt = (text) => page.evaluate((text) => {
  const act = [...document.querySelectorAll('.editor-group .ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
  const panes = act?.closest('.editor-group')?.querySelector('.editor-pane-container');
  const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const e = [...(panes?.querySelectorAll('button, [role="button"], [role="tab"], .tool-editor-tab') ?? [])].find((x) => x.getClientRects().length && !x.disabled && (norm(x.textContent) === text || norm(x.getAttribute('aria-label')) === text));
  if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, text);
async function pressTab({ id = null, label = null, right = false, ms = 1_400 } = {}) {
  const at = await page.evaluate(({ id, label }) => {
    const t = [...document.querySelectorAll('.editor-group .ui-tab')].filter((x) => x.getClientRects().length && !x.closest('.editor-pane-container') && !x.classList.contains('ui-tab--leaving')
      && (id !== null ? x.dataset.tabId === id : label !== null ? (x.querySelector('.ui-tab-label')?.textContent ?? '').trim() === label : x.classList.contains('ui-tab--active'))).pop();
    if (!t) return null; const l = (t.querySelector('.ui-tab-label') ?? t).getBoundingClientRect(); return { x: l.x + Math.min(20, l.width / 2), y: l.y + l.height / 2 };
  }, { id, label });
  return clickAt(at, { right, ms });
}
async function pressCrumb(index, { ms = 2_000 } = {}) {
  const at = await page.evaluate((index) => {
    const act = [...document.querySelectorAll('.editor-group .ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
    const ribbon = act?.closest('.editor-group')?.querySelector('.editor-ribbon');
    const c = [...(ribbon?.querySelectorAll('.parallx-breadcrumb-item') ?? [])].filter((x) => x.getClientRects().length)[index];
    if (!c) return null; const r = (c.querySelector('.breadcrumb-label, [class*="label"]') ?? c).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, index);
  return clickAt(at, { ms });
}
const menuItems = () => page.evaluate(() => [...document.querySelectorAll('.context-menu')].filter((m) => m.getClientRects().length).flatMap((m) => [...m.querySelectorAll('.context-menu-item')].map((r) => (r.querySelector('.context-menu-item-label')?.textContent ?? r.textContent ?? '').trim())));
async function pickMenuItem(text, ms = 2_000) {
  const at = await page.evaluate((text) => {
    const r = [...document.querySelectorAll('.context-menu .context-menu-item')].filter((x) => x.getClientRects().length).find((x) => ((x.querySelector('.context-menu-item-label')?.textContent ?? x.textContent ?? '').trim()) === text);
    if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, text);
  if (!at) { await page.keyboard.press('Escape'); await wait(300); return false; }
  await page.mouse.click(at.x, at.y); await wait(ms);
  return true;
}
/** A title bar menu (View, Tools) opened by the mouse, then its row `row` pressed. */
async function titlebarMenu(menu, row) {
  const at = await page.evaluate((menu) => { const e = [...document.querySelectorAll('.titlebar-menu-item')].find((x) => x.getClientRects().length && x.textContent.trim() === menu); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, menu);
  if (!(await clickAt(at, { ms: 700 }))) return { opened: false, picked: false };
  const rows = await menuItems();
  return { opened: true, rows: rows.filter((r) => /Tools/.test(r)), picked: await pickMenuItem(row) };
}
async function closeAllEditors() {
  for (let i = 0; i < 40 && (await read()).count > 0; i++) { await cmd(page, 'workbench.action.closeActiveEditor'); await wait(250); }
  await page.keyboard.press('Escape').catch(() => {});
  await wait(500);
}
const key = async (k, ms = 2_000) => { await page.keyboard.press(k); await wait(ms); };
const runTool = (name, args) => page.evaluate(async ({ name, args }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  const t = tools?.getTool?.(name); if (!t) return `no tool ${name}`;
  const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
  try { return String((await t.handler(args, token))?.content ?? ''); } catch (e) { return `failed: ${String(e?.message || e).slice(0, 160)}`; }
}, { name, args });
async function clickLink(pageId, href) {
  if (!pageId || /^no /.test(pageId)) return false;
  await cmd(page, 'canvas.openPage', pageId); await wait(2_000);
  const at = await page.evaluate((href) => { const a = [...document.querySelectorAll('[data-px-surface="canvas"] a')].find((x) => x.getClientRects().length && x.getAttribute('href') === href); if (!a) return null; a.scrollIntoView({ block: 'nearest' }); const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, href);
  if (!at) return false;
  await page.mouse.click(at.x, at.y); await wait(2_500);
  return true;
}

// ── Browser helpers ──
async function showBrowserColumn() {
  const shown = async () => !!(await centre('[data-px-id="browser.side.history"]'));
  if (await shown()) return true;
  await clickSel('.activity-bar-item[data-icon-id="browser-container"]', { ms: 1_400 });
  return shown();
}
/** Each Browser tab, pressed in turn, and what its page shows (its address field); the tab in front before is pressed again. */
async function browserTabs() {
  const s0 = await read();
  const out = [];
  for (const t of s0.browser) {
    await pressTab({ id: t.id, ms: 700 });
    const s = await read();
    out.push({ label: t.label, id: t.id, url: s.activeId === t.id ? s.brUrl : '(not in front)' });
  }
  if (s0.activeId) await pressTab({ id: s0.activeId, ms: 700 });
  return out;
}
const isHistory = (u) => u === 'about:history';
async function addressGo(url, ms = 2_500) {
  const at = await centre('.editor-group .editor-pane-container .br-address');
  if (!at) return false;
  await page.mouse.click(at.x, at.y); await wait(200);
  await page.keyboard.press('Control+a'); await page.keyboard.type(url, { delay: 15 }); await page.keyboard.press('Enter');
  await wait(ms);
  return true;
}
/** Focus on the Browser page's content (not the address field), so its keys are the page's. */
async function focusBrowserPage() {
  const at = await page.evaluate(() => {
    const act = [...document.querySelectorAll('.editor-group .ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
    const pane = [...(act?.closest('.editor-group')?.querySelectorAll('.br-pane') ?? [])].find((x) => x.getClientRects().length);
    if (!pane) return null; const r = pane.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height - 40 };
  });
  return clickAt(at, { ms: 400 });
}

async function launch() {
  ({ app, page, errors } = await launchApp(appRoot));
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await wait(2_500);
}

// ── Run 1: Workspace Graph and the Browser turned on; the app writes its saved state ──
await launch();
const onWg = await setToolEnabled(page, WG, true);
const onBr = await setToolEnabled(page, BR, true);
await wait(3_000);
await app.close(); app = null;
console.log(`[seed] Workspace Graph on: ${onWg}; Browser on: ${onBr}`);

// The older build's saved tabs, in the shape the app at 1948ebcc writes (read from its workspace-state.json):
// Home, a 'tool-gallery' tab, 'tool-detail' tabs (instance = tool id), a Workspace Graph tab with icon 'codicon-graph'.
const statePath = path.join(ws, '.parallx', 'workspace-state.json');
let seededOld = false;
try {
  const file = JSON.parse(await fs.readFile(statePath, 'utf8'));
  const wb = JSON.parse(file.workbench);
  const groupId = wb.editors?.groups?.[0]?.id ?? 'editor-group-1';
  const ed = (owner, typeId, instanceId, name, icon) => ({
    typeId, inputId: `${owner}:${typeId}:${instanceId}`, pinned: true,
    data: { inputId: `${owner}:${typeId}:${instanceId}`, instanceId, name, icon, ownerToolId: owner },
  });
  wb.editors = {
    groups: [{
      id: groupId,
      editors: [
        ed('parallx.home', 'home', 'home', 'Home', 'px-mark'),
        ed(TG, 'tool-gallery', 'tool-gallery', LIST, 'px-tools'),
        ed(TG, 'tool-detail', PLANNER.id, PLANNER.name, 'package'),
        ed(WG, 'workspace-graph', 'main', GRAPH.name, 'codicon-graph'),
        ed(TG, 'tool-detail', BROWSER.id, BROWSER.name, 'plug'),
      ],
      activeEditorIndex: 2,
    }],
    activeGroupIndex: 0, activeGroupId: groupId,
  };
  file.workbench = JSON.stringify(wb);
  await fs.writeFile(statePath, JSON.stringify(file, null, 2));
  seededOld = true;
} catch (e) { console.log(`[seed] the saved state could not be written: ${e?.message ?? e}`); }
console.log(`[seed] older-build tabs written into the saved state: ${seededOld}`);

let server = null;
try {
  await launch();

  // ── R. The older build's tabs come back ──
  let s = await read();
  console.log(`[restore] ${JSON.stringify({ labels: s.labels, tools: s.tools, toolsIds: s.toolsIds, graph: s.graph, active: s.active })}`);
  check('R1 the older build\'s three saved Tools tabs (the list, Planner, Browser) come back as ONE Tools and Extensions tab', seededOld && s.tools.length === 1, { seededOld, tools: s.tools, toolsIds: s.toolsIds });
  if (s.tools.length === 1 && !s.activeIsTools) { await pressTab({ id: s.toolsIds[0], ms: 1_800 }); s = await read(); }
  check('R2 that tab is on the one that was showing: Planner\'s page, as a place (named "Planner", trail "Tools and Extensions › Planner", its address, kit title "Planner")', atTool(s, PLANNER), short(s));
  s = await read();
  check('R3 nothing doubled, nothing else lost: one Home tab, one Workspace Graph tab', s.home === 1 && s.graph.length === 1, { home: s.home, graph: s.graph }, { guard: true });
  check('R4 the Workspace Graph tab the older build saved (icon codicon-graph) comes back with an icon on its tab', s.graph.length === 1 && s.graph[0].icon, s.graph);
  await closeAllEditors();

  // ── W. Every way in ──
  // The column's row, by the mouse.
  const colRow = await clickSel('[data-px-id="column.toolsAndExtensions"]', { ms: 2_000 });
  s = await read();
  const listId = s.activeId;
  check('W1 the column\'s "Tools and Extensions" row: one Tools and Extensions tab on the list (one crumb, current, parallx://place/tools/list, kit title)', colRow && atList(s) && s.address === LIST_ADDR, { colRow, ...short(s), crumbs: s.crumbs });
  check('W2 the list keeps the kit page header "Tools and Extensions" as its title (the no-header guard)', s.list && s.title === LIST, { list: s.list, titles: s.titles }, { guard: true });
  await screenshot(app, page, path.join(shots, 'list-dark.png'));
  // A row of the list, by the mouse: its page in the same tab.
  let at = await listRow(PLANNER.name);
  const pressedRow = await clickAt(at, { ms: 2_000 });
  s = await read();
  check('W3 a row of the list (Planner) pressed: Planner\'s page in the SAME tab (one tab, same id), named "Planner", trail "Tools and Extensions › Planner"', pressedRow && atTool(s, PLANNER) && s.activeId === listId, { pressedRow, listId, ...short(s) });
  check('W4 Planner\'s page address is parallx://place/tools/tool?id=parallx.planner', s.address === toolAddr(PLANNER), s.address);
  check('W5 Planner\'s page has the kit page header, titled "Planner"', s.toolPage && s.titles.includes(PLANNER.name), { toolPage: s.toolPage, titles: s.titles });
  await screenshot(app, page, path.join(shots, 'tool-planner-dark.png'));
  await page.evaluate(() => document.documentElement.setAttribute('data-px-mode', 'light')); await wait(600);
  await screenshot(app, page, path.join(shots, 'tool-planner-light.png'));
  await page.evaluate(() => document.documentElement.setAttribute('data-px-mode', 'dark')); await wait(300);
  // The trail's first crumb: back to the list in the same tab.
  const crumbed = await pressCrumb(0);
  s = await read();
  check('T1 the trail\'s first crumb "Tools and Extensions": the list in the same tab', crumbed && atList(s) && s.activeId === listId, { crumbed, ...short(s) });
  // A row by Enter: its page, the keys on its title.
  at = await listRow(BROWSER.name, { focus: true });
  if (at?.focused) await key('Enter');
  s = await read();
  check('W6 a list row (Browser) focused and Enter: Browser\'s page in the same tab, named "Browser"', !!at?.focused && atTool(s, BROWSER) && s.activeId === listId, { focused: at?.focused, ...short(s) });
  check('W7 after that keyboard move the keys are on the page\'s kit title "Browser"', titleFocused(s, BROWSER.name), s.focus);
  // Back across places in the same tab.
  await key('Alt+ArrowLeft');
  s = await read();
  check('T2 Alt+Left from Browser\'s page: the list, in the same tab, still one Tools and Extensions tab', atList(s) && s.activeId === listId, short(s));
  // After the tab is switched away: the command brings the one tab forward on the list.
  await cmd(page, 'home.open'); await wait(1_500);
  at = await listRow(PLANNER.name);
  await cmd(page, 'tools.showInstalled'); await wait(1_800);
  s = await read();
  check('W8 Home in front, then the command tools.showInstalled: the one Tools and Extensions tab (same id) on the list', atList(s) && s.activeId === listId, { listId, ...short(s) });
  check('W9 after the command the keys are on the list\'s kit title', titleFocused(s, LIST), s.focus);
  // Ctrl+P: a tool's row opens its page in the one tab.
  await cmd(page, 'home.open'); await wait(1_200);
  await page.keyboard.press('Control+p'); await wait(800);
  await page.keyboard.type(BROWSER.name, { delay: 30 }); await wait(1_200);
  const qo = await page.evaluate((name) => {
    const l = document.querySelector('[data-px-id="quickAccess.list"]');
    const rows = l ? [...l.children].map((x) => ({ text: (x.textContent ?? '').trim(), selected: x.classList.contains('selected') || x.getAttribute('aria-selected') === 'true' })) : [];
    return { rows: rows.slice(0, 6), index: rows.findIndex((r) => r.text.startsWith(`Tool: ${name}`) && !/^Tool: (Disable|Enable) /.test(r.text)) };
  }, BROWSER.name);
  let qoChosen = false;
  if (qo.index >= 0) {
    const sel = qo.rows.findIndex((r) => r.selected);
    const steps = qo.index - (sel < 0 ? 0 : sel);
    for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowDown');
    await key('Enter', 2_200); qoChosen = true;
  } else await key('Escape', 400);
  s = await read();
  check('W10 Ctrl+P, "Browser", its Tool row chosen by Enter: Browser\'s page in the one Tools and Extensions tab (same id)', qoChosen && atTool(s, BROWSER) && s.activeId === listId, { qo, ...short(s) });
  check('W11 after Ctrl+P the keys are on the page\'s kit title "Browser"', titleFocused(s, BROWSER.name), s.focus);
  // Ctrl+P again, another tool: still the one tab, renamed.
  await page.keyboard.press('Control+p'); await wait(800);
  await page.keyboard.type(PLANNER.name, { delay: 30 }); await wait(1_200);
  const qo2 = await page.evaluate((name) => { const l = document.querySelector('[data-px-id="quickAccess.list"]'); const rows = l ? [...l.children].map((x) => (x.textContent ?? '').trim()) : []; return rows.findIndex((t) => t.startsWith(`Tool: ${name}`) && !/^Tool: (Disable|Enable) /.test(t)); }, PLANNER.name);
  if (qo2 >= 0) { for (let i = 0; i < qo2; i++) await page.keyboard.press('ArrowDown'); await key('Enter', 2_200); } else await key('Escape', 400);
  s = await read();
  check('W12 Ctrl+P again, Planner\'s Tool row: Planner\'s page in the same one tab (twice in a row, no second tab)', qo2 >= 0 && atTool(s, PLANNER) && s.activeId === listId, { qo2, ...short(s) });
  // The menus.
  await cmd(page, 'home.open'); await wait(1_200);
  const vm = await titlebarMenu('View', LIST);
  s = await read();
  check('W13 View menu, Tools and Extensions: the one tab (same id) on the list', vm.picked && atList(s) && s.activeId === listId, { vm, ...short(s) });
  await pressCrumb(0, { ms: 300 });
  at = await listRow(PLANNER.name); await clickAt(at, { ms: 1_800 });
  await cmd(page, 'home.open'); await wait(1_200);
  const tm = await titlebarMenu('Tools', LIST);
  s = await read();
  check('W14 from Planner\'s page, Home in front, Tools menu, Tools and Extensions: the one tab (same id) on the list', tm.picked && atList(s) && s.activeId === listId, { tm, ...short(s) });
  // Home's "Turn On Tools…".
  await cmd(page, 'home.open'); await wait(1_800);
  const stepped = await clickSel('[data-px-id="home.step.tools"]', { ms: 2_000 });
  s = await read();
  check('W15 Home\'s "Turn On Tools…": the one Tools and Extensions tab (same id) on the list', stepped && atList(s) && s.activeId === listId, { stepped, ...short(s) });
  // The column's row by Enter: the keys on the title.
  await cmd(page, 'home.open'); await wait(1_200);
  const focusedCol = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-px-id="column.toolsAndExtensions"]')].find((x) => x.getClientRects().length); e?.focus(); return !!e && document.activeElement === e; });
  if (focusedCol) await key('Enter');
  s = await read();
  check('W16 the column\'s row focused and Enter: the list in the one tab, the keys on its kit title', focusedCol && atList(s) && s.activeId === listId && titleFocused(s, LIST), { focusedCol, ...short(s), focus: s.focus });
  // A place address as a link in a page.
  const pageId = /id: ([0-9a-f-]{20,})/i.exec(await runTool('canvas_create_page', { title: 'Probe Tools Links', markdown: `Go to [Planner's page](${toolAddr(PLANNER)}).\n\nOr [the list](${LIST_ADDR}).` }))?.[1] ?? null;
  const linked = await clickLink(pageId, toolAddr(PLANNER));
  s = await read();
  check(`W17 the address ${toolAddr(PLANNER)} clicked as a link in a page: Planner's page in the one Tools and Extensions tab (same id)`, linked && atTool(s, PLANNER) && s.activeId === listId, { pageId, linked, ...short(s) });
  const linked2 = await clickLink(pageId, LIST_ADDR);
  s = await read();
  check(`W18 the address ${LIST_ADDR} clicked as a link in a page: the list in the one tab (same id)`, linked2 && atList(s) && s.activeId === listId, { linked2, ...short(s) });

  // ── P. A tool's page keeps what it had ──
  await closeAllEditors();
  await cmd(page, 'tools.showInstalled'); await wait(1_800);
  at = await listRow(BROWSER.name); await clickAt(at, { ms: 2_000 });
  s = await read();
  check('P1 Browser\'s page (an external tool) still has Disable and Uninstall on the page', s.active === BROWSER.name && s.activeIsTools && s.buttons.includes('Disable') && s.buttons.includes('Uninstall'), { active: s.active, buttons: s.buttons.slice(0, 20) }, { guard: true });
  const statusAt = await inPageAt('Runtime Status');
  await clickAt(statusAt, { ms: 900 });
  s = await read();
  check('P2 the page\'s Details / Feature Contributions / Runtime Status switch stays; Runtime Status shows the activation events', ['Details', 'Feature Contributions', 'Runtime Status'].every((t) => s.switchTabs.includes(t)) && !!statusAt && /Activation Events/.test(s.text), { switchTabs: s.switchTabs, pressed: !!statusAt }, { guard: true });
  // Workspace Graph: open its tab, then its page in Tools, then Disable from the page.
  await cmd(page, 'workspaceGraph.open'); await wait(2_500);
  await cmd(page, 'tools.showInstalled'); await wait(1_500);
  at = await listRow(GRAPH.name); await clickAt(at, { ms: 2_000 });
  const p3a = await read();
  const disableAt = await inPageAt('Disable');
  await clickAt(disableAt, { ms: 3_000 });
  s = await read();
  check('P3 Workspace Graph turned off from its page: the page stays in front (same tab), now offering Enable; Workspace Graph\'s own tab is gone', p3a.active === GRAPH.name && p3a.activeIsTools && !!disableAt && s.activeId === p3a.activeId && s.active === GRAPH.name && s.buttons.includes('Enable') && s.graph.length === 0, { before: { active: p3a.active, id: p3a.activeId, graph: p3a.graph }, after: { active: s.active, id: s.activeId, buttons: s.buttons.slice(0, 12), graph: s.graph } }, { guard: true });
  check('P4 that page is still Workspace Graph\'s place, its kit title "Workspace Graph"', atTool(s, GRAPH), short(s));
  const enableAt = await inPageAt('Enable');
  await clickAt(enableAt, { ms: 4_000 });

  // ── O. A place in a tab of its own ──
  await closeAllEditors();
  await cmd(page, 'tools.showInstalled'); await wait(1_800);
  const o0 = await read();
  at = await listRow(PLANNER.name);
  await clickAt(at, { ctrl: true, ms: 2_200 });
  let o1 = await read();
  check('O1 Ctrl+click on the Planner row: a second Tools and Extensions tab, on Planner\'s page (a place, its trail and address), in front; the list\'s tab stays', atList(o0) && o1.tools.length === 2 && o1.tools.includes(LIST) && o1.activeId !== o0.activeId && atTool(o1, PLANNER, { many: true }), { before: short(o0), after: short(o1) });
  await closeAllEditors();
  await cmd(page, 'tools.showInstalled'); await wait(1_800);
  at = await listRow(PLANNER.name); await clickAt(at, { ms: 2_000 });
  o1 = await read();
  await pressTab({ right: true, ms: 700 });
  const tabMenu = await menuItems();
  const picked = await pickMenuItem('Open in Its Own Tab');
  const o2 = await read();
  check('O2 the Tools and Extensions tab\'s menu has "Open in Its Own Tab": a second tab on Planner\'s page', tabMenu.includes('Open in Its Own Tab') && picked && o2.tools.length === 2 && o2.tools.every((l) => l === PLANNER.name) && atTool(o2, PLANNER, { many: true }), { tabMenu, before: short(o1), after: short(o2) });

  // ── G. Workspace Graph ──
  await closeAllEditors();
  await cmd(page, 'workspaceGraph.open'); await wait(3_000);
  s = await read();
  const gId = s.activeId;
  check('G1 workspaceGraph.open: one Workspace Graph tab, named "Workspace Graph", in front', s.graph.length === 1 && s.active === GRAPH.name && gId?.startsWith(`${WG}:`), { graph: s.graph, active: s.active }, { guard: true });
  check('G2 its tab has an icon (an svg in the tab\'s icon slot)', s.graph.length === 1 && s.graph[0].icon && s.activeIcon, s.graph);
  check('G3 its page has the kit page header, titled "Workspace Graph"', s.titles.includes(GRAPH.name), s.titles);
  await screenshot(app, page, path.join(shots, 'graph-dark.png'));
  await cmd(page, 'home.open'); await wait(1_200);
  await cmd(page, 'workspaceGraph.open'); await wait(2_000);
  s = await read();
  check('G4 Home in front, workspaceGraph.open again: the same Workspace Graph tab (same id) in front, still one', s.graph.length === 1 && s.activeId === gId, { gId, graph: s.graph, active: s.activeId }, { guard: true });
  // Its side view's expand button, where the app shows that view (read, not assumed: its view names container "view.explorer").
  await clickSel('.activity-bar-item[data-icon-id="explorer-container"]', { ms: 1_400 });
  const expandAt = await centre('[data-px-id="workspaceGraph.side.expand"]');
  if (expandAt) {
    await cmd(page, 'home.open'); await wait(1_000);
    await clickAt(await centre('[data-px-id="workspaceGraph.side.expand"]'), { ms: 2_000 });
    s = await read();
    check('G5 the side view\'s expand button: the same Workspace Graph tab (same id), still one', s.graph.length === 1 && s.activeId === gId, { gId, graph: s.graph, active: s.activeId });
  } else {
    console.log('NOT RUN G5 the side view\'s expand button: the app shows no Workspace Graph side view (its button workspaceGraph.side.expand is not on screen after the Explorer is shown)');
  }

  // ── H. The Browser's History opens once ──
  await closeAllEditors();
  const histCol = await showBrowserColumn();
  await clickSel('[data-px-id="browser.side.history"]', { ms: 2_000 });
  let bt = await browserTabs();
  s = await read();
  check('H1 the History row pressed once: one Browser tab, named "History", showing about:history', histCol && bt.length === 1 && bt[0].label === 'History' && isHistory(bt[0].url), { histCol, bt }, { guard: true });
  await screenshot(app, page, path.join(shots, 'history-dark.png'));
  const h1Id = s.activeId;
  await showBrowserColumn();
  await clickSel('[data-px-id="browser.side.history"]', { ms: 2_000 });
  bt = await browserTabs(); s = await read();
  check('H2 the History row pressed again: still ONE tab showing History, the same one, in front', bt.filter((t) => isHistory(t.url)).length === 1 && bt.length === 1 && s.activeId === h1Id, { bt, active: s.activeId, h1Id });
  // A New Tab beside it, then Ctrl+H in that tab.
  await cmd(page, 'browser.newTab'); await wait(2_000);
  s = await read();
  const newTabId = s.activeId;
  await focusBrowserPage();
  await key('Control+h', 2_000);
  s = await read();
  bt = await browserTabs();
  check('H3 History open, a New Tab in front, Ctrl+H: the History tab comes forward; one tab shows History; the New Tab still shows its page', s.activeId === h1Id && bt.filter((t) => isHistory(t.url)).length === 1 && bt.some((t) => t.id === newTabId && !isHistory(t.url)), { active: s.activeId, h1Id, newTabId, bt });
  // The same by the command.
  await pressTab({ id: newTabId, ms: 1_000 });
  await cmd(page, 'browser.openHistory'); await wait(2_000);
  s = await read(); bt = await browserTabs();
  check('H4 the New Tab in front, the command browser.openHistory: the History tab comes forward; still one tab shows History', s.activeId === h1Id && bt.filter((t) => isHistory(t.url)).length === 1 && bt.length === 2, { active: s.activeId, h1Id, bt });
  // The other order: Ctrl+H first, then the row.
  await closeAllEditors();
  await cmd(page, 'browser.newTab'); await wait(2_000);
  await focusBrowserPage();
  await key('Control+h', 2_000);
  await showBrowserColumn();
  await clickSel('[data-px-id="browser.side.history"]', { ms: 2_000 });
  s = await read(); bt = await browserTabs();
  const shown = bt.filter((t) => isHistory(t.url));
  check('H5 Ctrl+H first (in a New Tab), then the History row: one tab shows History, named "History", in front', shown.length === 1 && shown[0].label === 'History' && s.activeId === shown[0].id, { active: s.activeId, bt });
  // Pressed quickly twice.
  await closeAllEditors();
  await showBrowserColumn();
  const hAt = await centre('[data-px-id="browser.side.history"]');
  if (hAt) { await page.mouse.click(hAt.x, hAt.y); await wait(60); await page.mouse.click(hAt.x, hAt.y); await wait(2_500); }
  bt = await browserTabs();
  check('H6 the History row pressed twice quickly: one History tab', !!hAt && bt.filter((t) => isHistory(t.url)).length === 1 && bt.filter((t) => t.label === 'History').length === 1, { bt });

  // ── B. The Browser's own Back stays [guards] ──
  await closeAllEditors();
  await cmd(page, 'browser.newTab'); await wait(2_000);
  server = http.createServer((req, res) => {
    const which = req.url.includes('two') ? 'Two' : 'One';
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><title>Page ${which}</title><h1>Page ${which}</h1>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  await addressGo(`http://localhost:${port}/one`, 4_000);
  await addressGo(`http://localhost:${port}/two`, 4_000);
  const b2 = await read();
  await clickSel('.editor-group .editor-pane-container [data-px-id="browser.back"]', { ms: 3_000 });
  const b3 = await read();
  check('B1 a Browser tab on a local page two after page one, its own Back button: page one, in the same tab', /\/two$/.test(b2.brUrl ?? '') && /\/one$/.test(b3.brUrl ?? '') && b3.activeId === b2.activeId, { before: b2.brUrl, after: b3.brUrl }, { guard: true });
  await clickSel('.editor-group .editor-pane-container [data-px-id="browser.forward"]', { ms: 2_500 });
  await focusBrowserPage();
  await key('Alt+ArrowLeft', 3_000);
  const b4 = await read();
  check('B2 then Forward and Alt+Left in the page: the Browser\'s own Back, page one, in the same Browser tab', /\/one$/.test(b4.brUrl ?? '') && b4.activeId === b2.activeId, { after: b4.brUrl, id: b4.activeId }, { guard: true });

  // ── S. After the app is closed and opened ──
  await closeAllEditors();
  await cmd(page, 'tools.showInstalled'); await wait(1_800);
  at = await listRow(BROWSER.name); await clickAt(at, { ms: 2_000 });
  const s0 = await read();
  await wait(1_500);
  await app.close(); app = null;
  await launch();
  s = await read();
  if (s.tools.length === 1 && !s.activeIsTools) { await pressTab({ id: s.toolsIds[0], ms: 1_800 }); s = await read(); }
  check('S1 on Browser\'s page in the one tab, the app closed and opened: one Tools and Extensions tab comes back on Browser\'s page (trail, address, title)', atTool(s0, BROWSER) && atTool(s, BROWSER), { before: short(s0), after: short(s) });

  // ── X. Guards: other tools, turned off ──
  await closeAllEditors();
  await cmd(page, 'planner.open'); await wait(2_000);
  s = await read();
  const pa = parseAddr(s.address);
  check('X1 Planner\'s places still work: planner.open, a Planner tab with the trail "Planner › …" and a parallx://place/planner/… address', s.crumbs[0]?.label === 'Planner' && s.crumbs.length >= 2 && pa?.tool === 'planner', short(s), { guard: true });
  const tg = (await toolList(page)).find((t) => t.id === TG);
  check('X2 Tools and Extensions is required: it cannot be turned off', !!tg && tg.required && tg.enabled, tg, { guard: true });
  await cmd(page, 'workspaceGraph.open'); await wait(2_500);
  const offWg = await setToolEnabled(page, WG, false); await wait(2_500);
  s = await read();
  check('X3 Workspace Graph turned off: its tab goes', offWg === true && s.graph.length === 0, { offWg, graph: s.graph }, { guard: true });
  await cmd(page, 'browser.newTab'); await wait(2_000);
  const x4a = await read();
  const offBr = await setToolEnabled(page, BR, false); await wait(2_500);
  s = await read();
  check('X4 the Browser turned off: its tabs and its column row go', x4a.browser.length >= 1 && offBr === true && s.browser.length === 0 && !s.browserColumn, { before: x4a.browser, offBr, after: s.browser, column: s.browserColumn }, { guard: true });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`); failed.push('the probe stopped');
  if (page) await screenshot(app, page, path.join(shots, 'stopped.png')).catch(() => {});
} finally {
  await app?.close().catch(() => {});
  server?.close();
}

const real = errors.filter((e) => !/Ollama|EmbeddingService|ERR_CONNECTION_REFUSED/.test(e));
console.log(`\n[probe] page errors: ${real.length}`); for (const e of real.slice(0, 6)) console.log('  ' + e);
console.log(`[probe] shots: ${shots}`);
console.log(`[probe] guards (true before the piece, must stay true): ${guards.join(', ') || 'none'}`);
const total = passed + failed.length;
console.log(`RESULT: ${passed}/${total} passed`);
process.exitCode = failed.length ? 1 : 0;
