// getting-around-creations-acceptance.mjs — @acceptance for "Getting around",
// piece 10, Creations (ext/creations-ai, extension parallx-community.creations-ai)
// onto the core's places point (docs/MASTER_LIST.md, "Getting around: one way
// to move in every tool", "The order of work" item 10; his picks 1A, 2A, 3A and
// the rules every tab follows; the table's Creations row).
//
// Written from the request before the build, by a verifier who is not the
// builder. The builder does not edit this file. Every line not marked [guard]
// failed on the app as it was when it was written (dev at 20a4b1d3); the lines
// marked [guard] passed then and must keep passing.
//
// The builder's calls, tested as the spec:
//   tool id creations, title "Creations", icon px-storybook (the manifest's);
//   every place shares ONE Creations tab, named for the place. Places (id
//   "Title"): home "Home", characters "Characters" (params view=lorebooks, q),
//   studio "Character Studio" (a new character until its first save names it),
//   stories "Stories", new-story "New Story" (until first saved), tables
//   "Tables", settings "Settings", chat-settings "Chat Settings" (chat=<thread>).
//   Addresses parallx://place/creations/<place>?<params>. Trails: a place
//   "Creations › <place>"; Studio "Creations › Characters › Character Studio";
//   New Story "Creations › Stories › New Story"; Chat Settings "Creations ›
//   <chat title> › Chat Settings". Things keep a tab each, named for themselves:
//   a character (text-generator-character-editor/<file>; trail "Creations ›
//   Characters › <name>"), a story (text-generator-story/<file>; "Creations ›
//   Stories › <title>"), a table (text-generator-tables/<name>; "Creations ›
//   Tables › <name>"), a chat (text-generator-chat/<thread>; "Creations › <chat
//   title>"); a character's Chat Behaviour (inside its tab) "Creations ›
//   Characters › <name> › Chat Behaviour". The kit's page header is every
//   title; Home's the front header with "Who do you want to meet?". The hand-made
//   crumbs go: the kit header's "Creations" back link, the "‹ Characters"
//   button, "Back To Studio". Column rows Home, Characters, Stories, Tables,
//   Settings are place links with the shared mark; with a thing in front the row
//   of the place it sits under is marked (a chat: its row in the chat list).
//
// What it holds the piece to:
//   R. Tabs the older build saved (the shape the app at 20a4b1d3 writes, read
//      from its workspace-state.json): home, characters, settings, stories,
//      tables, character-editor:new and chat-settings:<thread> each come back as
//      their place in ONE Creations tab; three in one group make one tab, on the
//      one that was showing; a character, a story, a table and a chat come back
//      as those things' own tabs, with their trails, nothing doubled.
//   W. Each column row (Home, Characters, Stories, Tables, Settings) pressed: one
//      Creations place tab, named for the place, the tool's icon, the trail, its
//      own address, the kit's title (Home's the front header), no back link, the
//      shared mark on that row only; the row a place link with a name; by Enter,
//      the keys on the title.
//   C. The nine commands: their place in the one tab (newCharacter → Character
//      Studio, newStory → New Story), the keys on the title, the mark following;
//      newTable asks a name, then the new table's own tab; newChat, a character
//      picked, the new chat's tab. Twice in a row: the same tab.
//   H. Home: Continue (the chat's tab), Keep Writing (the story's tab), a cast
//      card (the character's tab), See All (Characters in the same tab), the
//      quick cards New Character and New Story (their places in the same tab).
//   T. Things: a gallery card → the character's own tab (its Studio fills it:
//      no gallery, no "‹ Characters"); opened again → the same tab; Chat
//      Behaviour inside it with its trail, the name crumb back to the Studio, no
//      "Back To Studio"; a story row, a table row → their tabs; a chat from the
//      column → its tab, its row marked; the chat drawer's "Edit <name>" → the
//      character's tab; the mark on the place a thing sits under.
//   N. A new character: Studio, a name typed, saved: the same tab becomes the
//      character's own (same spot, named, its trail, the Studio not drawn again,
//      what was typed still there), no place tab left. A new story likewise.
//   P. Characters' view and search ride in the address (recorded without moving
//      the keys); an address with them opens with them. Crumbs: "Creations"
//      → Home, "Characters" from a character's tab → Characters in Creations'
//      tab; Chat Settings' chat crumb → the chat's tab.
//   L. Links in a page: a place's address; parallx://creations/character?file=…
//   B. Alt+Left / Alt+Right between places in the one tab; Back from a thing
//      opened on a place returns to the place.
//   O. Ctrl+click on a row and on a crumb; the row's menu and the tab's menu:
//      Open in Its Own Tab.
//   S. After the app is closed and opened, the place tab and a thing's tab come
//      back with their trails.
//   X. Turned off: no Creations tab, no column, its commands gone [guard]; its
//      address opens nothing; on again, a command lands in the one tab.
//   G. [guards] Creations on, Ada Lovelace scaffolded, the column's five rows,
//      a name typed in the Studio saved to disk, no page errors.
// Screenshots (shots/) of each place and thing, dark and some light, are for a
// person to look at, not judged here.
// Not checked (said in the reply): anything that needs a model (generation,
// a chat reply, Surprise Me's roll into a new Studio with autoGenerate); the
// quick cards New Roleplay and New Table (the commands they run are checked);
// Back from a thing to a thing; the visual-consistency probe itself (its
// Creations rise is read here as Home's title being the kit's front header).
//
// Run against a build (default: this checkout; PARALLX_PROBE_BUILD names another
// built tree, e.g. a worktree at an older commit, its ext/ used with it):
//   node scripts/build.mjs && xvfb-run -a node tests/probes/getting-around-creations-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { PROJECT_ROOT, launchEnv, cmd, screenshot, toolList, setToolEnabled } from './scene.mjs';

const BUILD = process.env.PARALLX_PROBE_BUILD ? path.resolve(process.env.PARALLX_PROBE_BUILD) : PROJECT_ROOT;
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'tests', '.tmp-getting-around-creations');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace'); const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
try { await fs.symlink(path.join(BUILD, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
console.log(`[probe] build: ${BUILD}`);

let passed = 0; const failed = []; const guards = [];
const check = (name, ok, got, { guard = false } = {}) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${guard ? '[guard] ' : ''}${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
  if (guard) guards.push(name.split(' ')[0]);
  if (ok) passed += 1; else failed.push(name);
};

const TOOL = 'parallx-community.creations-ai';
const SEG = 'creations';
const COLUMN = '.view[data-view-id="textGenerator.home"]';
const CONTAINER_ICON = 'text-generator-container';
/** The manifest's px-storybook icon: its spine stroke. */
const ICON_MARK = 'M12 7 V20';
const TG = path.join(ws, '.parallx', 'extensions', 'text-generator');
const ELECTRON_ARGS = ['.', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'];

// The seeded workspace (written after the first run has scaffolded Ada Lovelace).
const ADA = { file: 'ada-lovelace.json', name: 'Ada Lovelace' };
const BAB = { file: 'probe-babbage.json', name: 'Charles Babbage' };
const FILLERS = [1, 2, 3, 4, 5].map((i) => ({ file: `probe-filler-${i}.json`, name: `Filler Person ${['One', 'Two', 'Three', 'Four', 'Five'][i - 1]}` }));
const CHAT_ADA = { id: 'probe-thread-ada', title: 'Tea With Ada' };
const CHAT_BAB = { id: 'probe-thread-babbage', title: 'Engines With Charles' };
const STORY1 = { file: 'story-probe1.json', id: 'story-probe1', title: 'The Engine Tale' };
const STORY2 = { file: 'story-probe2.json', id: 'story-probe2', title: 'A Second Draft' };
const TABLE = { name: 'probe-names' };
const LORE = 'Victorian Science';

const PLACE_TABS = ['Home', 'Characters', 'Character Studio', 'Stories', 'New Story', 'Tables', 'Settings', 'Chat Settings'];
const P = {
  home: { place: 'home', tab: 'Home', trail: ['Creations', 'Home'], title: 'Who do you want to meet?', front: true, row: 'Home' },
  characters: { place: 'characters', tab: 'Characters', trail: ['Creations', 'Characters'], title: 'Characters', row: 'Characters' },
  studio: { place: 'studio', tab: 'Character Studio', trail: ['Creations', 'Characters', 'Character Studio'], title: 'Character Studio', row: 'Characters' },
  stories: { place: 'stories', tab: 'Stories', trail: ['Creations', 'Stories'], title: 'Stories', row: 'Stories' },
  newStory: { place: 'new-story', tab: 'New Story', trail: ['Creations', 'Stories', 'New Story'], title: 'New Story', row: 'Stories' },
  tables: { place: 'tables', tab: 'Tables', trail: ['Creations', 'Tables'], title: 'Tables', row: 'Tables' },
  settings: { place: 'settings', tab: 'Settings', trail: ['Creations', 'Settings'], title: 'Settings', row: 'Settings' },
};
const chatSettingsOf = (c) => ({ place: 'chat-settings', tab: 'Chat Settings', trail: ['Creations', c.title, 'Chat Settings'], title: 'Chat Settings', params: { chat: c.id } });
const ROWS = ['Home', 'Characters', 'Stories', 'Tables', 'Settings'];
const ROW_PLACE = { Home: P.home, Characters: P.characters, Stories: P.stories, Tables: P.tables, Settings: P.settings };
const T = {
  character: (c) => ({ id: `${TOOL}:text-generator-character-editor:${c.file}`, tab: c.name, trail: ['Creations', 'Characters', c.name], title: c.name, row: 'Characters' }),
  story: (s) => ({ id: `${TOOL}:text-generator-story:${s.file}`, tab: s.title, trail: ['Creations', 'Stories', s.title], title: s.title, row: 'Stories' }),
  table: (t) => ({ id: `${TOOL}:text-generator-tables:${t.name}`, tab: t.name, trail: ['Creations', 'Tables', t.name], title: t.name, row: 'Tables' }),
  chat: (c) => ({ id: `${TOOL}:text-generator-chat:${c.id}`, tab: c.title, trail: ['Creations', c.title], title: c.title, chatRow: c.title }),
};

/** A table's name may be shown as its file stem or in title case (probe-names, Probe Names): the same name. */
const sameName = (a, b) => String(a ?? '').trim().toLowerCase().replace(/[-_\s]+/g, ' ') === String(b ?? '').trim().toLowerCase().replace(/[-_\s]+/g, ' ');

/** The parts of a place address: its tool, place and parameters. */
function parseAddr(a) {
  const m = /^parallx:\/\/place\/([^/?#]+)\/([^?#]*)(?:\?([^#]*))?$/i.exec(String(a ?? ''));
  if (!m) return null;
  const params = {};
  for (const [k, v] of new URLSearchParams(m[3] ?? '')) params[k] = v;
  return { tool: m[1], place: decodeURIComponent(m[2]), params };
}
const sameParams = (a, b) => { const ka = Object.keys(a ?? {}).sort(); const kb = Object.keys(b ?? {}).sort(); return ka.length === kb.length && ka.every((k, i) => k === kb[i] && String(a[k]) === String(b[k])); };

let app; let page;
const allErrors = [];
const wait = (ms) => page.waitForTimeout(ms);

async function launch() {
  app = await electron.launch({ args: ELECTRON_ARGS, cwd: BUILD, env: launchEnv(appRoot) });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => { allErrors.push(`pageerror: ${String(e).slice(0, 400)}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(m.text())) allErrors.push(`console: ${m.text().slice(0, 400)}`); });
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

/** What a person sees: the tabs, the trail under them, the page, the column, the focus. */
const read = () => page.evaluate(({ TOOL, COLUMN, ICON_MARK, PLACE_TABS }) => {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const tabs = [...document.querySelectorAll('.editor-group .ui-tab')].filter((t) => !t.classList.contains('ui-tab--leaving') && vis(t) && !t.closest('.editor-pane-container')).map((t, index) => {
    const icon = t.querySelector('.ui-tab-icon');
    return {
      id: t.dataset.tabId ?? '', label: (t.querySelector('.ui-tab-label')?.textContent ?? '').trim(), active: t.classList.contains('ui-tab--active'),
      icon: !!icon && vis(icon) && (icon.innerHTML ?? '').includes(ICON_MARK), anyIcon: !!icon && vis(icon) && !!icon.querySelector('svg, img'),
      group: t.closest('.editor-group')?.getAttribute('data-editor-group-id') ?? null, index,
    };
  });
  const act = tabs.find((t) => t.active) ?? null;
  const group = act ? document.querySelector(`.editor-group[data-editor-group-id="${act.group}"]`) : null;
  const ribbon = group?.querySelector('.editor-ribbon');
  const crumbs = ribbon && vis(ribbon) && !ribbon.classList.contains('hidden')
    ? [...ribbon.querySelectorAll('.parallx-breadcrumb-item')].filter(vis).map((c) => ({
      label: ((c.querySelector('.breadcrumb-label, [class*="label"]') ?? c).textContent ?? '').trim(),
      icon: !!c.querySelector('svg, img'), address: c.dataset.address ?? '',
    }))
    : [];
  const panes = group?.querySelector('.editor-pane-container');
  const inPane = (sel) => [...(panes?.querySelectorAll(sel) ?? [])].filter(vis);
  const titleEl = inPane('.px-page-header__title')[0];
  const field = titleEl ? (titleEl.matches('input, textarea') ? titleEl : titleEl.querySelector('input, textarea')) : null;
  const title = titleEl ? (field ? field.value : titleEl.textContent ?? '').trim() : null;
  const front = !!titleEl?.closest('.px-page-header--front');
  const back = inPane('.px-page-header__back')[0];
  // A choice inside a group control (the gallery's Characters / Lorebooks switch: role radio in a radiogroup) is not a back button.
  const buttons = inPane('button, [role="button"], a').filter((b) => !b.closest('[role="radiogroup"], [role="tablist"], [role="radio"], [role="tab"]')).map((b) => norm(b.getAttribute('aria-label') || b.textContent));
  const handCrumbs = inPane('[data-px-id="textGenerator.characters.back"], .cr-back').length + buttons.filter((n) => n === 'Characters' || n === 'Back To Studio').length;
  const heroH1 = inPane('h1').filter((h) => !h.classList.contains('px-page-header__title')).map((h) => norm(h.textContent));
  const nameInput = inPane('input[aria-label="Name"]')[0];
  const searchInput = inPane('input[aria-label="Search characters"], input[aria-label="Search lorebooks"]')[0];
  const text = norm(panes ? [...panes.children].filter(vis).map((c) => c.innerText).join(' ') : '');
  const view = document.querySelector(COLUMN);
  const marked = view && vis(view) ? [...view.querySelectorAll('[aria-current="page"]')].filter(vis).map((e) => ({ name: (e.innerText ?? '').split('\n')[0].trim(), pxCurrent: e.classList.contains('px-current') })) : null;
  const ae = document.activeElement;
  const cr = tabs.filter((t) => t.id.startsWith(`${TOOL}:`));
  const placeTabs = cr.filter((t) => PLACE_TABS.includes(t.label));
  return {
    count: tabs.length, labels: tabs.map((t) => t.label), active: act?.label ?? null, activeId: act?.id ?? null, activeIndex: act?.index ?? -1,
    activeIcon: act?.icon ?? false, activeAnyIcon: act?.anyIcon ?? false, activeIsCr: !!act && act.id.startsWith(`${TOOL}:`),
    cr: cr.map((t) => t.label), crIds: cr.map((t) => t.id), places: placeTabs.map((t) => t.label), placeIds: placeTabs.map((t) => t.id),
    crumbs, address: crumbs.length ? crumbs[crumbs.length - 1].address : '',
    title, front, back: back ? (back.getAttribute('aria-label') || back.textContent || '(a back link)').trim() : null, handCrumbs, heroH1,
    nameValue: nameInput ? nameInput.value : null, searchValue: searchInput ? searchInput.value : null, text: text.slice(0, 4000),
    column: !!view && vis(view), marked,
    focus: ae ? { tag: ae.tagName, cls: String(ae.className ?? ''), text: norm(ae.getAttribute('aria-label') || ae.textContent).slice(0, 60), value: 'value' in ae ? String(ae.value).slice(0, 60) : null, inEditor: !!panes?.contains(ae) } : null,
  };
}, { TOOL, COLUMN, ICON_MARK, PLACE_TABS });
const titleFocused = (s) => !!s.focus && /\bpx-page-header__title\b/.test(s.focus.cls) && s.focus.inEditor;
const short = (s) => ({ active: s.active, activeId: s.activeId, places: s.places, cr: s.cr, crumbs: s.crumbs.map((c) => c.label), address: s.address, title: s.title });

/** On this place, in exactly one Creations place tab in front: its name, the tool's icon, the trail, the address and its parameters, the kit's title. */
function atPlace(s, p, { many = false, params } = {}) {
  if (!((many || s.places.length === 1) && s.activeIsCr && s.active === p.tab && s.activeIcon)) return false;
  if (s.crumbs.length !== p.trail.length || s.crumbs.some((c, i) => c.label !== p.trail[i]) || !s.crumbs[0].icon) return false;
  const a = parseAddr(s.address);
  if (!a || a.tool !== SEG || a.place !== p.place || !sameParams(a.params, params ?? p.params ?? {})) return false;
  if (p.front && !s.front) return false;
  return s.title === p.title;
}
/** On this thing, in its own Creations tab in front: its editor type and instance, its name, an icon, its trail, the kit's title naming it. */
function atThing(s, t, { trail } = {}) {
  const want = trail ?? t.trail;
  if (!(s.activeIsCr && s.activeId === t.id && sameName(s.active, t.tab) && s.activeAnyIcon)) return false;
  if (s.crumbs.length !== want.length || s.crumbs.some((c, i) => !sameName(c.label, want[i])) || !s.crumbs[0].icon) return false;
  return sameName(s.title, t.title);
}

const centre = (sel) => page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
async function showColumn() {
  const isShown = () => page.evaluate((COLUMN) => { const v = document.querySelector(COLUMN); return !!v && v.getClientRects().length > 0; }, COLUMN);
  if (await isShown()) return true;
  const at = await centre(`.activity-bar-item[data-icon-id="${CONTAINER_ICON}"]`);
  if (at) { await page.mouse.click(at.x, at.y); await wait(1_400); }
  return isShown();
}
/**
 * A column row whose first line of text is `label`: its centre, whether it is a
 * control a person can reach (a button or link, by Tab) and its name, its place
 * address. Today's divs (.tg-nav-item, .tg-chat-row) are found too, so a press
 * can still be made and what it does read; whether the row is a control is read
 * apart from that.
 */
async function rowAt(label, { focus = false } = {}) {
  await showColumn();
  return page.evaluate(({ label, COLUMN, focus }) => {
    const view = document.querySelector(COLUMN);
    if (!view) return null;
    const first = (e) => (e.innerText ?? '').split('\n')[0].trim();
    const cands = [...view.querySelectorAll('a, button, [role="link"], [role="button"], [data-place-address], .tg-nav-item, .tg-chat-row')].filter((x) => x.getClientRects().length && first(x) === label && !x.matches('.tg-chat-row-delete'));
    // The outermost such element (a row, not its label).
    const e = cands.find((x) => !cands.some((y) => y !== x && y.contains(x)));
    if (!e) return null;
    e.scrollIntoView({ block: 'nearest' });
    if (focus) e.focus();
    const r = e.getBoundingClientRect();
    const role = e.getAttribute('role') || (e.tagName === 'A' ? 'link' : e.tagName === 'BUTTON' ? 'button' : '');
    return {
      x: r.x + Math.min(60, r.width / 2), y: r.y + r.height / 2, focused: document.activeElement === e,
      control: (role === 'link' || role === 'button') && e.tabIndex >= 0, name: (e.getAttribute('aria-label') || e.innerText || '').trim().split('\n')[0],
      placeAddress: e.dataset.placeAddress ?? e.closest('[data-place-address]')?.dataset.placeAddress ?? '',
    };
  }, { label, COLUMN, focus });
}
async function clickAt(at, { ctrl = false, right = false, ms = 2_200 } = {}) {
  if (!at) return false;
  if (ctrl) await page.keyboard.down('Control');
  await page.mouse.click(at.x, at.y, { button: right ? 'right' : 'left' });
  if (ctrl) await page.keyboard.up('Control');
  await wait(ms);
  return true;
}
const pressRow = async (label, opts = {}) => {
  if (!opts.right) return clickAt(await rowAt(label), opts);
  if (!(await rowAt(label))) return false;
  await wait(800);
  return clickAt(await rowAt(label), opts);
};
async function enterRow(label, { ms = 2_400 } = {}) {
  const at = await rowAt(label, { focus: true });
  if (!at?.focused) return false;
  await page.keyboard.press('Enter'); await wait(ms);
  return true;
}
/**
 * A visible control in the active editor: by selector, else the smallest visible
 * button, link or row whose text (or name) is `text` (exact) or includes `includes`.
 */
const inPageAt = (sels, { text = null, includes = null } = {}) => page.evaluate(({ sels, text, includes }) => {
  const act = [...document.querySelectorAll('.editor-group .ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
  const panes = act?.closest('.editor-group')?.querySelector('.editor-pane-container');
  const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const at = (e) => { e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, placeAddress: e.dataset.placeAddress ?? e.closest('[data-place-address]')?.dataset.placeAddress ?? '' }; };
  for (const sel of sels) {
    const e = [...(panes?.querySelectorAll(sel) ?? [])].find((x) => x.getClientRects().length && !x.disabled);
    if (e) return at(e);
  }
  if (text === null && includes === null) return null;
  const cands = [...(panes?.querySelectorAll('button, a, [role="button"], [role="link"], [role="row"], [role="option"], [role="listitem"], [role="radio"], [tabindex], [data-place-address], .tg-cc-row') ?? [])]
    .filter((x) => x.getClientRects().length && !x.disabled && !x.matches('input, textarea, select, .px-page-header__title'))
    .filter((x) => { const n = norm(x.innerText || x.getAttribute('aria-label')); const l = norm(x.getAttribute('aria-label')); return text !== null ? (n === text || l === text) : (n.includes(includes) || l.includes(includes)); });
  const e = cands.find((x) => !cands.some((y) => y !== x && x.contains(y)));
  return e ? at(e) : null;
}, { sels, text, includes });
async function pressTab({ id = null, right = false, ms = 1_400 } = {}) {
  const at = await page.evaluate(({ id }) => {
    const t = [...document.querySelectorAll('.editor-group .ui-tab')].filter((x) => x.getClientRects().length && !x.closest('.editor-pane-container') && !x.classList.contains('ui-tab--leaving') && (id !== null ? x.dataset.tabId === id : x.classList.contains('ui-tab--active'))).pop();
    if (!t) return null; const l = (t.querySelector('.ui-tab-label') ?? t).getBoundingClientRect(); return { x: l.x + Math.min(20, l.width / 2), y: l.y + l.height / 2 };
  }, { id });
  return clickAt(at, { right, ms });
}
async function pressCrumb(index, { ctrl = false, ms = 2_400 } = {}) {
  const at = await page.evaluate((index) => {
    const act = [...document.querySelectorAll('.editor-group .ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
    const ribbon = act?.closest('.editor-group')?.querySelector('.editor-ribbon');
    const c = [...(ribbon?.querySelectorAll('.parallx-breadcrumb-item') ?? [])].filter((x) => x.getClientRects().length)[index];
    if (!c) return null; const r = (c.querySelector('.breadcrumb-label, [class*="label"]') ?? c).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, index);
  return clickAt(at, { ctrl, ms });
}
const menuItems = () => page.evaluate(() => [...document.querySelectorAll('.context-menu')].filter((m) => m.getClientRects().length).flatMap((m) => [...m.querySelectorAll('.context-menu-item')].map((r) => (r.querySelector('.context-menu-item-label')?.textContent ?? r.textContent ?? '').trim())));
async function pickMenuItem(text, ms = 2_400) {
  const at = await page.evaluate((text) => {
    const r = [...document.querySelectorAll('.context-menu .context-menu-item')].filter((x) => x.getClientRects().length).find((x) => ((x.querySelector('.context-menu-item-label')?.textContent ?? x.textContent ?? '').trim()) === text);
    if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, text);
  if (!at) { await page.keyboard.press('Escape'); await wait(300); return false; }
  await page.mouse.click(at.x, at.y); await wait(ms);
  return true;
}
async function closeAllEditors() {
  for (let i = 0; i < 40 && (await read()).count > 0; i++) { await cmd(page, 'workbench.action.closeActiveEditor'); await wait(250); }
  await page.keyboard.press('Escape').catch(() => {});
  await wait(500);
}
const key = async (k, ms = 2_400) => { await page.keyboard.press(k); await wait(ms); };
const runCmd = (id, args = [], cap = 8_000) => page.evaluate(async ({ id, args, cap }) => {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' });
  try { return await Promise.race([svc.executeCommand(id, ...args), new Promise((r) => setTimeout(() => r('(still running)'), cap))]); } catch (e) { return `failed: ${String(e?.message || e).slice(0, 160)}`; }
}, { id, args, cap });
/** A command that asks something (a name, a pick): started, not waited on. */
const startCmd = (id) => page.evaluate((id) => { void window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' })?.executeCommand(id)?.catch?.(() => {}); }, id);
const hasCommand = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand?.(id), id);
const runTool = (name, args) => page.evaluate(async ({ name, args }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  const t = tools?.getTool?.(name); if (!t) return { content: `no tool ${name}`, isError: true, missing: true };
  const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
  try { const r = await t.handler(args, token); return { content: String(r?.content ?? ''), isError: !!r?.isError }; } catch (e) { return { content: `failed: ${String(e?.message || e).slice(0, 160)}`, isError: true }; }
}, { name, args });
/** The column's mark: exactly one row, whose first line is `label` (aria-current="page" + px-current). */
async function markIs(label) {
  const shown = await showColumn();
  const s = await read();
  const m = s.marked ?? [];
  return { ok: shown && m.length === 1 && m[0].name === label && m[0].pxCurrent, shown, marked: m };
}
async function makeLinkPage(title, hrefs) {
  const md = hrefs.map((h, i) => `See [link ${i + 1}](${h}).`).join('\n\n');
  const r = await runTool('canvas_create_page', { title, markdown: md });
  return (/id: ([0-9a-f-]{20,})/i.exec(r.content) || [])[1] ?? `no id: ${r.content.slice(0, 120)}`;
}
async function clickLink(pageId, href) {
  if (!pageId || /^no /.test(pageId)) return false;
  await cmd(page, 'canvas.openPage', pageId); await wait(2_000);
  const at = await page.evaluate((href) => { const a = [...document.querySelectorAll('[data-px-surface="canvas"] a')].find((x) => x.getClientRects().length && x.getAttribute('href') === href); if (!a) return null; a.scrollIntoView({ block: 'nearest' }); const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, href);
  if (!at) return false;
  await page.mouse.click(at.x, at.y); await wait(3_000);
  return true;
}
/** Types into the open input box or quick pick and presses Enter. */
async function answerDialog(text) {
  const ok = await page.waitForSelector('.parallx-modal-input, .parallx-quickpick-input', { state: 'visible', timeout: 6_000 }).then(() => true, () => false);
  if (!ok) return false;
  await page.focus('.parallx-modal-input, .parallx-quickpick-input').catch(() => {});
  await page.keyboard.type(text, { delay: 30 }); await wait(500);
  await page.keyboard.press('Enter'); await wait(2_800);
  return true;
}
const tgFiles = async (dir) => { try { return await fs.readdir(path.join(TG, dir)); } catch { return []; } };

// ── Run 1: Creations turned on; it scaffolds Ada Lovelace; the app writes its saved state ──
await launch();
const onFirst = await ensureOn();
await wait(3_000);
await app.close(); app = null;
const adaOnDisk = (await tgFiles('characters')).includes(ADA.file);
console.log(`[seed] Creations on: ${onFirst}; Ada scaffolded: ${adaOnDisk}`);

// ── The seed: characters, chats, stories, a table ──
const now = Date.now();
let adaData = {};
try { adaData = JSON.parse(await fs.readFile(path.join(TG, 'characters', ADA.file), 'utf8')); } catch { /* checked by G1 */ }
const charAt = async (c, id, updatedAt) => fs.writeFile(path.join(TG, 'characters', c.file), JSON.stringify({ ...adaData, id, name: c.name, roleInstruction: `You are ${c.name}.`, createdAt: updatedAt, updatedAt }, null, 2));
await fs.mkdir(path.join(TG, 'characters'), { recursive: true });
await charAt(BAB, 'char-probebab', now);
await charAt(ADA, adaData.id || 'char-probeada', now - 60_000);
for (let i = 0; i < FILLERS.length; i++) await charAt(FILLERS[i], `char-probefill${i}`, now - 3_600_000 * (i + 2));
const threadAt = async (c, file, updatedAt) => {
  const dir = path.join(TG, 'threads', c.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'thread.json'), JSON.stringify({ id: c.id, title: c.title, characters: [{ file, addedAt: updatedAt }], writingPreset: 'immersive-rp', pov: '', userName: 'Anon', userPlaysAs: null, responseLength: null, temperatureOverride: null, maxTokensOverride: null, contextWindowOverride: null, modelId: null, autoReply: true, writingPresetOverride: '', responseLengthOverride: '', standingNote: '', smartTurnOrder: false, supportingCast: [], createdAt: updatedAt, updatedAt }, null, 2));
  await fs.writeFile(path.join(dir, 'messages.jsonl'), `${JSON.stringify({ role: 'assistant', author: 'ai', content: 'Good day! Shall we talk of engines?', timestamp: updatedAt })}\n`);
};
await threadAt(CHAT_ADA, ADA.file, now);
await threadAt(CHAT_BAB, BAB.file, now - 7_200_000);
await fs.mkdir(path.join(TG, 'stories'), { recursive: true });
const storyAt = (s, updatedAt) => fs.writeFile(path.join(TG, 'stories', s.file), JSON.stringify({ id: s.id, title: s.title, brief: { premise: 'An engine that writes.' }, chapters: [{ id: 'ch-1', title: 'Chapter 1' }], beats: [], memory: '', memoryAt: 0, createdAt: updatedAt, updatedAt }, null, 2));
await storyAt(STORY1, now);
await storyAt(STORY2, now - 7_200_000);
await fs.mkdir(path.join(TG, 'tables'), { recursive: true });
await fs.writeFile(path.join(TG, 'tables', `${TABLE.name}.txt`), 'output\n  [name]\n\nname\n  Ada\n  Grace\n  Charles\n');

// ── R. Tabs the older build saved ──
// The app at 20a4b1d3 saves a Creations tab as typeId <type>, inputId <tool>:<type>:<instance>, data
// { inputId, instanceId, name, icon, ownerToolId } (read from the workspace-state.json it wrote).
const statePath = path.join(ws, '.parallx', 'workspace-state.json');
const OLD = {
  home: ['text-generator-home', 'home', 'Creations', 'px-ai-mark'],
  characters: ['text-generator-characters', 'characters', 'Characters', 'users'],
  settings: ['text-generator-settings', 'settings', 'Settings', 'settings'],
  stories: ['text-generator-story', 'stories', 'Stories', 'book-open'],
  tables: ['text-generator-tables', 'tables', 'Tables', 'dices'],
  studio: ['text-generator-character-editor', 'new', 'Character Studio', 'sparkles'],
  chatSettings: ['text-generator-chat-settings', CHAT_ADA.id, 'Chat Settings', 'settings'],
  ada: ['text-generator-character-editor', ADA.file, ADA.name, 'user'],
  story: ['text-generator-story', STORY1.file, STORY1.title, 'book-open'],
  table: ['text-generator-tables', TABLE.name, 'Tables', 'dices'],
  chat: ['text-generator-chat', CHAT_ADA.id, CHAT_ADA.title, 'message-circle'],
};
const oldTab = ([typeId, instanceId, name, icon]) => {
  const inputId = `${TOOL}:${typeId}:${instanceId}`;
  return { typeId, inputId, pinned: true, data: { inputId, instanceId, name, icon, ownerToolId: TOOL } };
};
async function writeSaved(keys, activeIndex) {
  const file = JSON.parse(await fs.readFile(statePath, 'utf8'));
  const wb = JSON.parse(file.workbench);
  const groupId = wb.editors?.groups?.[0]?.id ?? 'editor-group-1';
  wb.editors = { groups: [{ id: groupId, editors: keys.map((k) => oldTab(OLD[k])), activeEditorIndex: activeIndex }], activeGroupIndex: 0, activeGroupId: groupId };
  file.workbench = JSON.stringify(wb);
  await fs.writeFile(statePath, JSON.stringify(file, null, 2));
}
async function restoreRead() {
  await launch(); await ensureOn(); await wait(4_500);
  let s = await read();
  if (s.placeIds.length === 1 && !(s.activeIsCr && PLACE_TABS.includes(s.active))) { await pressTab({ id: s.placeIds[0], ms: 2_600 }); s = await read(); }
  return s;
}
const restores = [
  { name: 'R1 text-generator-home:home', keys: ['home'], p: P.home },
  { name: 'R2 text-generator-characters:characters', keys: ['characters'], p: P.characters },
  { name: 'R3 text-generator-settings:settings', keys: ['settings'], p: P.settings },
  { name: 'R4 text-generator-story:stories', keys: ['stories'], p: P.stories },
  { name: 'R5 text-generator-tables:tables', keys: ['tables'], p: P.tables },
  { name: 'R6 text-generator-character-editor:new', keys: ['studio'], p: P.studio },
  { name: `R7 text-generator-chat-settings:${CHAT_ADA.id}`, keys: ['chatSettings'], p: chatSettingsOf(CHAT_ADA) },
  { name: 'R8 three in one group (characters, settings in front, stories)', keys: ['characters', 'settings', 'stories'], active: 1, p: P.settings },
];
let s; let mk;
try {
  for (const r of restores) {
    let wrote = false;
    try { await writeSaved(r.keys, r.active ?? 0); wrote = true; } catch (e) { console.log(`[seed] the saved state could not be written: ${e?.message ?? e}`); }
    s = await restoreRead();
    check(`${r.name}, saved by the older build, comes back as ONE Creations place tab on ${r.p.tab}: trail "${r.p.trail.join(' › ')}", Creations' icon, address parallx://place/creations/${r.p.place}${r.p.params ? `?chat=${CHAT_ADA.id}` : ''}, the kit's title "${r.p.title}"`, wrote && atPlace(s, r.p) && s.places.length === 1, short(s));
    if (r.p.place === 'chat-settings') {
      await screenshot(app, page, path.join(shots, 'chat-settings-dark.png'));
      const crumbed = await pressCrumb(1);
      const s2 = await read();
      check(`R7b on Chat Settings, the trail's "${CHAT_ADA.title}" crumb pressed: the chat's own tab (text-generator-chat/${CHAT_ADA.id}), named "${CHAT_ADA.title}", trail "Creations › ${CHAT_ADA.title}"`, atPlace(s, r.p) && crumbed && atThing(s2, T.chat(CHAT_ADA)), { crumbed, before: short(s), after: short(s2) });
    }
    await app.close(); app = null;
  }
  // The things an older build saved: each its own tab, with its trail; nothing doubled.
  await writeSaved(['ada', 'story', 'table', 'chat'], 0);
  await launch(); await ensureOn(); await wait(4_500);
  const r0 = await read();
  const things = [
    { key: 'R9 a character (text-generator-character-editor:ada-lovelace.json)', t: T.character(ADA) },
    { key: `R10 a story (text-generator-story:${STORY1.file})`, t: T.story(STORY1) },
    { key: `R11 a table (text-generator-tables:${TABLE.name})`, t: T.table(TABLE) },
    { key: `R12 a chat (text-generator-chat:${CHAT_ADA.id})`, t: T.chat(CHAT_ADA) },
  ];
  for (const th of things) {
    await pressTab({ id: th.t.id, ms: 2_600 });
    s = await read();
    check(`${th.key}, saved by the older build, comes back as its own tab named "${th.t.tab}", trail "${th.t.trail.join(' › ')}", the kit's title naming it`, atThing(s, th.t), short(s));
  }
  s = await read();
  check('R13 those four come back as four Creations tabs, no Creations place tab beside them, none doubled', s.cr.length === 4 && s.places.length === 0 && new Set(s.crIds).size === 4 && things.every((th) => s.crIds.includes(th.t.id)), { before: r0.cr, after: s.cr, ids: s.crIds });

  // ── G. Guards ──
  check('G1 Creations is on and scaffolded its example character (characters/ada-lovelace.json)', onFirst === true && adaOnDisk, { onFirst, adaOnDisk }, { guard: true });
  await closeAllEditors();
  await showColumn();
  const rowsSeen = [];
  for (const row of ROWS) rowsSeen.push(!!(await rowAt(row)));
  check(`G2 the column shows its rows ${ROWS.join(', ')} and the seeded chats`, rowsSeen.every(Boolean) && !!(await rowAt(CHAT_ADA.title)) && !!(await rowAt(CHAT_BAB.title)), { rowsSeen }, { guard: true });

  // ── W. The walk down the column ──
  const walk = []; const addresses = {};
  for (const row of ROWS) {
    const p = ROW_PLACE[row];
    const at = await rowAt(row);
    const pressed = await clickAt(at, { ms: 2_600 });
    s = await read();
    mk = await markIs(row);
    addresses[row] = s.address;
    walk.push({ row, pressed, at: atPlace(s, p), mark: mk.ok, link: !!at?.control && !!at?.name && parseAddr(at?.placeAddress)?.place === p.place, noBack: s.back === null && s.handCrumbs === 0, got: short(s), marked: mk.marked, ctl: { control: at?.control, name: at?.name, placeAddress: at?.placeAddress }, front: s.front, heroH1: s.heroH1 });
    await screenshot(app, page, path.join(shots, `${p.place}-dark.png`));
  }
  const bad = (k) => walk.filter((w) => !(w.pressed && w[k])).map((w) => ({ row: w.row, ...w.got, marked: w.marked, ctl: w.ctl }));
  check('W1 each column row pressed (Home, Characters, Stories, Tables, Settings): one Creations place tab named for the place, Creations\' icon, trail "Creations › <place>", its address, the kit\'s title naming it', bad('at').length === 0, bad('at'));
  check('W2 each row pressed: the column marks that row only (aria-current="page" + px-current)', bad('mark').length === 0, bad('mark').map((b) => ({ row: b.row, marked: b.marked })));
  check('W3 each row is a place link: a button or link reachable by Tab, with a name, data-place-address its own place', bad('link').length === 0, bad('link').map((b) => ({ row: b.row, ...b.ctl })));
  check('W4 no place has a kit back link (the "Creations" link on Characters and Settings gone) or a hand-made back button', bad('noBack').length === 0, bad('noBack').map((b) => b.row));
  const addrList = Object.values(addresses).filter((a) => parseAddr(a)?.tool === SEG);
  check('W5 each row has its own parallx://place/creations/… address (five different)', addrList.length === ROWS.length && new Set(addrList).size === ROWS.length, addresses);
  const home = walk.find((w) => w.row === 'Home');
  check('W6 Home\'s title is the kit\'s front page header (.px-page-header--front) asking "Who do you want to meet?", no other h1 of its own (the visual probe\'s Creations rise)', !!home && home.got.title === P.home.title && home.front && home.heroH1.length === 0, { title: home?.got.title, front: home?.front, heroH1: home?.heroH1 });
  const byEnter = [];
  for (const row of ['Characters', 'Settings', 'Home']) {
    await pressRow(row === 'Home' ? 'Tables' : 'Home', { ms: 2_000 });
    const went = await enterRow(row);
    const r = await read();
    byEnter.push({ row, went, at: atPlace(r, ROW_PLACE[row]), title: titleFocused(r), focus: r.focus });
  }
  check('W7 a row given the keys and Enter pressed (Characters, Settings, Home): its place in the one tab, the keys on the page header\'s title', byEnter.every((b) => b.went && b.at && b.title), byEnter);
  await pressRow('Characters'); const a0 = await read();
  await pressRow('Characters'); await pressRow('Characters'); s = await read();
  check('W8 Characters pressed three times in a row: one Creations place tab, the same tab, on Characters', atPlace(a0, P.characters) && atPlace(s, P.characters) && s.activeId === a0.activeId, { first: short(a0), last: short(s) });

  // ── C. The commands ──
  await closeAllEditors();
  await showColumn();
  const cmds = [
    ['textGenerator.openHome', P.home], ['textGenerator.openCharacters', P.characters], ['textGenerator.newCharacter', P.studio],
    ['textGenerator.openSettings', P.settings], ['textGenerator.openStories', P.stories], ['textGenerator.newStory', P.newStory], ['textGenerator.openTables', P.tables],
  ];
  let cId = null; const cBad = [];
  for (const [id, p] of cmds) {
    const done = await runCmd(id); await wait(2_600);
    s = await read(); mk = await markIs(p.row);
    if (cId === null) cId = s.activeId;
    const ok = atPlace(s, p) && s.activeId === cId && titleFocused(s) && mk.ok;
    if (!ok) cBad.push({ id, done, ...short(s), focus: s.focus?.cls, marked: mk.marked });
    if (p === P.studio) await screenshot(app, page, path.join(shots, 'studio-dark.png'));
    if (p === P.newStory) await screenshot(app, page, path.join(shots, 'new-story-dark.png'));
  }
  check('C1 the seven open commands (openHome, openCharacters, newCharacter → Character Studio, openSettings, openStories, newStory → New Story, openTables): each its place in the one Creations tab (the same tab), the keys on its title, the column\'s mark on its row (Studio → Characters, New Story → Stories)', cBad.length === 0, cBad);
  await runCmd('textGenerator.openCharacters'); await wait(2_000);
  const c2a = await read();
  await runCmd('textGenerator.openCharacters'); await wait(2_000);
  s = await read();
  check('C2 openCharacters twice in a row: still one place tab, the same tab, on Characters', atPlace(c2a, P.characters) && atPlace(s, P.characters) && s.activeId === c2a.activeId, short(s));
  // newTable: a name asked; then the new table's own tab.
  await startCmd('textGenerator.newTable');
  const answeredT = await answerDialog('probe dice');
  s = await read(); mk = await markIs('Tables');
  const diceOnDisk = (await tgFiles('tables')).includes('probe-dice.txt');
  check('C3 newTable, "probe dice" given as its name: the table on disk (tables/probe-dice.txt), and its own tab (text-generator-tables/probe-dice), named for it, trail "Creations › Tables › probe-dice", the column\'s mark on Tables', answeredT && diceOnDisk && atThing(s, T.table({ name: 'probe-dice' })) && mk.ok, { answeredT, diceOnDisk, ...short(s), marked: mk.marked });
  // newChat: a character picked; the new chat's own tab.
  const before = new Set(await tgFiles('threads'));
  await startCmd('textGenerator.newChat');
  const answeredC = await answerDialog('Charles');
  await wait(1_000);
  const newIds = (await tgFiles('threads')).filter((d) => !before.has(d));
  let newTitle = null;
  try { newTitle = JSON.parse(await fs.readFile(path.join(TG, 'threads', newIds[0], 'thread.json'), 'utf8')).title; } catch { /* none */ }
  s = await read(); mk = await markIs(newTitle ?? '(none)');
  check('C4 newChat, Charles Babbage picked: one new chat on disk, and its own tab (text-generator-chat/<its id>), named for the chat, trail "Creations › <its title>", the kit\'s title naming it, its row in the column\'s chat list marked', answeredC && newIds.length === 1 && !!newTitle && atThing(s, T.chat({ id: newIds[0], title: newTitle })) && mk.ok, { answeredC, newIds, newTitle, ...short(s), marked: mk.marked });

  // ── H. Home's cards ──
  await closeAllEditors();
  await runCmd('textGenerator.openHome'); await wait(3_000);
  const h0 = await read();
  const homeCard = async (name, sels, opts, want, { place = false, row = null } = {}) => {
    await runCmd('textGenerator.openHome'); await wait(2_400);
    const before = await read();
    const at = await inPageAt(sels, opts);
    await clickAt(at, { ms: 2_800 });
    const after = await read();
    const m = row ? await markIs(row) : { ok: true, marked: null };
    const ok = !!at && (place ? atPlace(after, want) && after.activeId === before.activeId && titleFocused(after) : atThing(after, want) && after.placeIds.includes(before.activeId)) && m.ok;
    check(name, ok, { found: !!at, before: short(before), after: short(after), focus: after.focus?.cls, marked: m.marked });
    return after;
  };
  // The newest chat on disk (newChat above made one): the one Continue names.
  let newest = CHAT_ADA;
  try {
    const metas = [];
    for (const d of await tgFiles('threads')) { try { metas.push(JSON.parse(await fs.readFile(path.join(TG, 'threads', d, 'thread.json'), 'utf8'))); } catch { /* not a chat */ } }
    metas.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (metas[0]) newest = { id: metas[0].id, title: metas[0].title };
  } catch { /* the seeded one */ }
  await homeCard(`H1 Home's Continue card (the newest chat, "${newest.title}"): the chat's own tab, trail "Creations › ${newest.title}"; Home's tab stays; the chat's row marked`, [], { includes: 'Continue' }, T.chat(newest), { row: newest.title });
  await screenshot(app, page, path.join(shots, 'chat-dark.png'));
  await homeCard(`H2 Home's Keep Writing card: the story's own tab "${STORY1.title}", trail "Creations › Stories › ${STORY1.title}"; Home's tab stays; the mark on Stories`, [], { includes: 'Keep Writing' }, T.story(STORY1), { row: 'Stories' });
  await screenshot(app, page, path.join(shots, 'story-dark.png'));
  await homeCard(`H3 Home's cast card for ${BAB.name}: the character's own tab, trail "Creations › Characters › ${BAB.name}"; Home's tab stays; the mark on Characters`, [`[aria-label="Open ${BAB.name}"]`], { includes: BAB.name }, T.character(BAB), { row: 'Characters' });
  await screenshot(app, page, path.join(shots, 'character-dark.png'));
  await homeCard('H4 Home\'s See All: Characters in the same Creations tab, the keys on its title', ['[data-px-id="textGenerator.home.seeAllCharacters"]'], { includes: 'See All' }, P.characters, { place: true, row: 'Characters' });
  await homeCard('H5 Home\'s quick card New Character: Character Studio in the same Creations tab, the keys on its title', ['[data-px-id="textGenerator.home.quick.new-character"]'], { includes: 'Start from a line' }, P.studio, { place: true, row: 'Characters' });
  await homeCard('H6 Home\'s quick card New Story: New Story in the same Creations tab, the keys on its title', ['[data-px-id="textGenerator.home.quick.new-story"]'], { includes: 'Write it beat by beat' }, P.newStory, { place: true, row: 'Stories' });
  void h0;

  // ── T. Things ──
  await closeAllEditors();
  await pressRow('Characters', { ms: 2_600 });
  const t0 = await read();
  const cardAt = () => inPageAt([`[aria-label="Open ${ADA.name}"]`], { includes: ADA.name });
  await clickAt(await cardAt(), { ms: 2_800 });
  s = await read(); mk = await markIs('Characters');
  const noGallery = (x) => !x.text.includes(BAB.name) && x.searchValue === null;
  check(`T1 on Characters, ${ADA.name}'s card pressed: her own tab (text-generator-character-editor/${ADA.file}), named for her, trail "Creations › Characters › ${ADA.name}", the kit's title her name; the Characters tab stays; the mark on Characters`, atPlace(t0, P.characters) && atThing(s, T.character(ADA)) && s.placeIds.includes(t0.activeId) && mk.ok, { before: short(t0), after: short(s), marked: mk.marked });
  check('T2 her Studio fills the tab: no gallery (no other character, no search) and no hand-made "‹ Characters" or kit back link', atThing(s, T.character(ADA)) && noGallery(s) && s.handCrumbs === 0 && s.back === null, { handCrumbs: s.handCrumbs, back: s.back, gallery: !noGallery(s), active: s.active });
  await pressTab({ id: t0.activeId, ms: 2_000 });
  await clickAt(await cardAt(), { ms: 2_800 });
  s = await read();
  check(`T3 back on Characters, ${ADA.name}'s card pressed again: her one tab comes forward (never two)`, atThing(s, T.character(ADA)) && s.crIds.filter((id) => id === T.character(ADA).id).length === 1 && s.cr.filter((l) => l === ADA.name).length === 1, short(s));
  // Chat Behaviour inside the character's tab.
  const cb0 = await read();
  await clickAt(await inPageAt(['[data-px-id="textGenerator.studio.chatBehaviour"]'], { text: 'Chat Behaviour' }), { ms: 2_800 });
  s = await read();
  const behaviourTrail = ['Creations', 'Characters', ADA.name, 'Chat Behaviour'];
  check(`T4 in her tab, Chat Behaviour pressed: the same tab, trail "${behaviourTrail.join(' › ')}", no "Back To Studio" button`, s.activeId === cb0.activeId && s.crumbs.length === 4 && s.crumbs.every((c, i) => c.label === behaviourTrail[i]) && s.handCrumbs === 0, { ...short(s), handCrumbs: s.handCrumbs });
  await screenshot(app, page, path.join(shots, 'chat-behaviour-dark.png'));
  await pressCrumb(2);
  s = await read();
  check(`T5 then the trail's "${ADA.name}" crumb: her Studio again in the same tab (her name in it), trail "Creations › Characters › ${ADA.name}"`, atThing(s, T.character(ADA)) && s.activeId === cb0.activeId && (sameName(s.title, ADA.name) || s.nameValue === ADA.name), { ...short(s), nameValue: s.nameValue });
  // Stories and Tables rows.
  await pressRow('Stories', { ms: 2_600 });
  const st0 = await read();
  await clickAt(await inPageAt([], { text: STORY2.title }), { ms: 2_800 });
  s = await read(); mk = await markIs('Stories');
  check(`T6 on Stories, the row "${STORY2.title}" pressed: the story's own tab, trail "Creations › Stories › ${STORY2.title}"; the Stories tab stays; the mark on Stories`, atPlace(st0, P.stories) && atThing(s, T.story(STORY2)) && s.placeIds.includes(st0.activeId) && mk.ok, { before: short(st0), after: short(s), marked: mk.marked });
  await pressRow('Tables', { ms: 2_600 });
  const tb0 = await read();
  await clickAt(await inPageAt([], { text: TABLE.name }), { ms: 2_800 });
  s = await read(); mk = await markIs('Tables');
  check(`T7 on Tables, the row "${TABLE.name}" pressed: the table's own tab, trail "Creations › Tables › ${TABLE.name}"; the Tables tab stays; the mark on Tables`, atPlace(tb0, P.tables) && atThing(s, T.table(TABLE)) && s.placeIds.includes(tb0.activeId) && mk.ok, { before: short(tb0), after: short(s), marked: mk.marked });
  await screenshot(app, page, path.join(shots, 'table-dark.png'));
  // A chat from the column, twice.
  await pressRow(CHAT_BAB.title, { ms: 2_800 });
  s = await read(); mk = await markIs(CHAT_BAB.title);
  check(`T8 the column's chat row "${CHAT_BAB.title}" pressed: the chat's own tab, named for it, trail "Creations › ${CHAT_BAB.title}", the kit's title naming it, its row marked`, atThing(s, T.chat(CHAT_BAB)) && mk.ok, { ...short(s), marked: mk.marked });
  await pressRow('Home', { ms: 2_000 });
  await pressRow(CHAT_BAB.title, { ms: 2_800 });
  s = await read();
  check('T9 pressed again after a move away: the same one chat tab, never two', atThing(s, T.chat(CHAT_BAB)) && s.crIds.filter((id) => id === T.chat(CHAT_BAB).id).length === 1, short(s));
  // The chat drawer's Edit <name>.
  await clickAt(await inPageAt(['[data-px-id="textGenerator.chat.settings"]', 'button[title="Chat settings"]']), { ms: 1_600 });
  const editAt = await inPageAt(['[data-px-id="textGenerator.chat.drawer.editCharacter"]'], { includes: `Edit ${BAB.name}` });
  await clickAt(editAt, { ms: 2_800 });
  s = await read(); mk = await markIs('Characters');
  check(`T10 in that chat, the drawer's "Edit ${BAB.name}" pressed: his own tab, trail "Creations › Characters › ${BAB.name}", the mark on Characters`, !!editAt && atThing(s, T.character(BAB)) && mk.ok, { edit: !!editAt, ...short(s), marked: mk.marked });

  // ── N. A new character, a new story: the place tab becomes the thing's own ──
  await closeAllEditors();
  await runCmd('textGenerator.openHome'); await wait(2_400);
  await runCmd('textGenerator.newCharacter'); await wait(2_800);
  const n0 = await read();
  const nameAt = await centre('.editor-pane-container input[aria-label="Name"]');
  await page.evaluate(() => { const i = [...document.querySelectorAll('.editor-pane-container input[aria-label="Name"]')].find((x) => x.getClientRects().length); if (i) i.__probeMark = 'kept'; });
  const charsBefore = new Set(await tgFiles('characters'));
  if (nameAt) { await page.mouse.click(nameAt.x, nameAt.y); await page.keyboard.type('Grace Hopper', { delay: 40 }); }
  await wait(4_000);
  const newChar = (await tgFiles('characters')).filter((f) => !charsBefore.has(f) && f.endsWith('.json'));
  let newCharName = null;
  try { newCharName = JSON.parse(await fs.readFile(path.join(TG, 'characters', newChar[0]), 'utf8')).name; } catch { /* none */ }
  s = await read();
  const kept = await page.evaluate(() => { const i = [...document.querySelectorAll('.editor-pane-container input[aria-label="Name"]')].find((x) => x.getClientRects().length); return i ? { mark: i.__probeMark ?? null, value: i.value } : null; });
  check('G3 in the Studio, a name typed (Grace Hopper): the character is saved to disk under a new file, with that name', newChar.length === 1 && newCharName === 'Grace Hopper', { newChar, newCharName }, { guard: true });
  const gh = newChar[0] ? T.character({ file: newChar[0], name: 'Grace Hopper' }) : null;
  check('N1 the Studio (one Creations tab on Character Studio) saved with its name: that tab becomes her own tab (text-generator-character-editor/<her file>), in the same spot, named "Grace Hopper", trail "Creations › Characters › Grace Hopper"; no place tab left', atPlace(n0, P.studio) && !!gh && atThing(s, gh) && s.activeIndex === n0.activeIndex && s.count === n0.count && s.places.length === 0, { before: short(n0), after: short(s), index: [n0.activeIndex, s.activeIndex], count: [n0.count, s.count] });
  check('N2 the Studio is not drawn again: the same name field, what was typed still in it', atPlace(n0, P.studio) && kept?.mark === 'kept' && kept?.value === 'Grace Hopper', { kept });
  await closeAllEditors();
  await runCmd('textGenerator.newStory'); await wait(2_800);
  const ns0 = await read();
  const storiesBefore = new Set(await tgFiles('stories'));
  const titleAt = await centre('.editor-pane-container input[aria-label="Title"]');
  if (titleAt) { await page.mouse.click(titleAt.x, titleAt.y); await page.keyboard.type('Probe New Tale', { delay: 40 }); }
  await wait(4_000);
  const newStoryFile = (await tgFiles('stories')).filter((f) => !storiesBefore.has(f));
  s = await read();
  const nsT = newStoryFile[0] ? T.story({ file: newStoryFile[0], title: 'Probe New Tale' }) : null;
  check('N3 New Story (one Creations tab), a title typed (Probe New Tale) and saved: the story on disk, and that tab becomes the story\'s own (text-generator-story/<its file>), in the same spot, trail "Creations › Stories › Probe New Tale"; no place tab left', atPlace(ns0, P.newStory) && !!nsT && atThing(s, nsT) && s.activeIndex === ns0.activeIndex && s.count === ns0.count && s.places.length === 0, { newStoryFile, before: short(ns0), after: short(s) });

  // ── P. Characters' parameters; crumbs ──
  await closeAllEditors();
  await pressRow('Characters', { ms: 2_600 });
  const p0 = await read();
  await clickAt(await inPageAt(['[data-px-id="textGenerator.characters.view"] [data-value="lorebooks"]'], { text: 'Lorebooks' }), { ms: 2_000 });
  s = await read();
  check('P1 on Characters, Lorebooks chosen: the address records view=lorebooks, the same tab, the keys stay on what was pressed (not moved to the title)', atPlace(p0, P.characters) && atPlace(s, P.characters, { params: { view: 'lorebooks' } }) && s.activeId === p0.activeId && !titleFocused(s) && s.focus?.inEditor && /Lorebooks/.test(s.focus?.text ?? ''), { ...short(s), focus: s.focus });
  await clickAt(await inPageAt(['[data-px-id="textGenerator.characters.view"] [data-value="characters"]'], { text: 'Characters' }), { ms: 2_000 });
  const searchAt = await centre('.editor-pane-container input[aria-label="Search characters"]');
  if (searchAt) { await page.mouse.click(searchAt.x, searchAt.y); await page.keyboard.type('babb', { delay: 60 }); }
  await wait(2_500);
  s = await read();
  check('P2 then Characters again and "babb" typed in the search: once it settles the address records q=babb (no view), the keys still in the search field with "babb"', atPlace(s, P.characters, { params: { q: 'babb' } }) && s.activeId === p0.activeId && s.focus?.value === 'babb', { ...short(s), focus: s.focus });
  // An address with them opens with them.
  const lView = 'parallx://place/creations/characters?view=lorebooks'; const lQ = 'parallx://place/creations/characters?q=babb';
  const lHome = 'parallx://place/creations/home'; const lChar = `parallx://creations/character?file=${BAB.file}`;
  // A page for each link, so what one link does to its page cannot hide the next.
  const linkPages = {};
  for (const [i, h] of [lView, lQ, lHome, lChar].entries()) linkPages[h] = await makeLinkPage(`Probe Creations Link ${i + 1}`, [h]);
  await closeAllEditors();
  await pressRow('Settings', { ms: 2_400 });
  const l0 = await read();
  let clicked = await clickLink(linkPages[lView], lView);
  s = await read();
  check(`P3 ${lView} clicked in a page: Characters in the one Creations tab (the one that was on Settings) showing the lorebooks (${LORE}, no character)`, clicked && atPlace(s, P.characters, { params: { view: 'lorebooks' } }) && s.activeId === l0.activeId && s.text.includes(LORE) && !s.text.includes(ADA.name), { clicked, ...short(s), lore: s.text.includes(LORE) });
  clicked = await clickLink(linkPages[lQ], lQ);
  s = await read();
  check(`P4 ${lQ} clicked in a page: Characters in the one tab, its search "babb", ${BAB.name} shown and ${ADA.name} not`, clicked && atPlace(s, P.characters, { params: { q: 'babb' } }) && s.activeId === l0.activeId && s.searchValue === 'babb' && s.text.includes(BAB.name) && !s.text.includes(ADA.name), { clicked, ...short(s), search: s.searchValue });
  clicked = await clickLink(linkPages[lHome], lHome);
  s = await read();
  check(`L1 ${lHome} clicked in a page: Home in the one Creations tab`, clicked && atPlace(s, P.home) && s.activeId === l0.activeId, { clicked, ...short(s) });
  clicked = await clickLink(linkPages[lChar], lChar);
  s = await read();
  check(`L2 ${lChar} (the chat tools' link kind) clicked in a page: ${BAB.name}'s own tab with its trail`, clicked && atThing(s, T.character(BAB)), { clicked, ...short(s) });
  // Crumbs from a thing's tab.
  await closeAllEditors();
  await runCmd('textGenerator.openSettings'); await wait(2_400);
  const k0 = await read();
  await pressRow(CHAT_ADA.title, { ms: 2_600 });
  await runCmd('textGenerator.openCharacters'); await wait(2_400);
  await clickAt(await inPageAt([`[aria-label="Open ${BAB.name}"]`], { includes: BAB.name }), { ms: 2_800 });
  const k1 = await read();
  await pressCrumb(1);
  s = await read();
  check(`P5 in ${BAB.name}'s tab, the trail's "Characters" crumb pressed: Characters in Creations' one place tab (the tab that was opened on Settings), the keys on its title; his tab stays`, atThing(k1, T.character(BAB)) && atPlace(s, P.characters) && s.activeId === k0.activeId && titleFocused(s) && s.crIds.includes(T.character(BAB).id), { before: short(k1), after: short(s), focus: s.focus?.cls });
  await pressTab({ id: T.character(BAB).id, ms: 2_000 });
  await pressCrumb(0);
  s = await read();
  check(`P6 in his tab, the trail's "Creations" crumb pressed: Home in Creations' one place tab`, atPlace(s, P.home) && s.activeId === k0.activeId, short(s));

  // ── B. Back and Forward ──
  await closeAllEditors();
  await pressRow('Home'); await pressRow('Characters'); await pressRow('Settings', { ms: 2_600 });
  const bId = (await read()).activeId;
  await key('Alt+ArrowLeft');
  s = await read(); mk = await markIs('Characters');
  check('B1 Home → Characters → Settings, Alt+Left: Characters in the same tab, the keys on its title, the mark on it', atPlace(s, P.characters) && s.activeId === bId && titleFocused(s) && mk.ok, { ...short(s), focus: s.focus?.cls, marked: mk.marked });
  await key('Alt+ArrowLeft');
  s = await read();
  check('B2 Alt+Left again: Home in the same tab', atPlace(s, P.home) && s.activeId === bId, short(s));
  await key('Alt+ArrowRight');
  s = await read();
  check('B3 Alt+Right: Characters in the same tab', atPlace(s, P.characters) && s.activeId === bId, short(s));
  await clickAt(await inPageAt([`[aria-label="Open ${ADA.name}"]`], { includes: ADA.name }), { ms: 2_800 });
  const b4 = await read();
  await key('Alt+ArrowLeft', 2_800);
  s = await read();
  check(`B4 on Characters, ${ADA.name}'s card pressed (her own tab), then Alt+Left: Characters, in Creations' place tab, in front`, atThing(b4, T.character(ADA)) && atPlace(s, P.characters) && s.activeId === bId, { thing: short(b4), after: short(s) });

  // ── O. A tab of its own ──
  await closeAllEditors();
  await pressRow('Characters', { ms: 2_400 });
  const o0 = await read();
  await pressRow('Stories', { ctrl: true, ms: 2_800 });
  let o1 = await read();
  check('O1 on Characters, Ctrl+click on the Stories row: a second Creations place tab on Stories, in front; the Characters tab stays', atPlace(o0, P.characters) && o1.places.length === 2 && o1.activeId !== o0.activeId && o1.placeIds.includes(o0.activeId) && atPlace(o1, P.stories, { many: true }) && o1.places.includes('Characters'), { before: short(o0), after: short(o1) });
  await closeAllEditors();
  await pressRow('Characters', { ms: 2_400 });
  const o2 = await read();
  await pressRow('Tables', { right: true, ms: 800 });
  const rowMenu = await menuItems();
  const pickedRow = await pickMenuItem('Open in Its Own Tab', 2_800);
  o1 = await read();
  check('O2 the Tables row\'s menu (right-click) has "Open in Its Own Tab": one more Creations place tab, on Tables; the Characters tab stays', rowMenu.includes('Open in Its Own Tab') && pickedRow && o1.places.length === o2.places.length + 1 && o1.places.includes('Characters') && o1.places.includes('Tables'), { rowMenu, after: short(o1) });
  await closeAllEditors();
  await pressRow('Settings', { ms: 2_400 });
  const o3 = await read();
  await pressTab({ right: true, ms: 800 });
  const tabMenu = await menuItems();
  const pickedTab = await pickMenuItem('Open in Its Own Tab', 2_800);
  o1 = await read();
  check('O3 the Creations place tab\'s own menu has "Open in Its Own Tab": one more Creations place tab, both on Settings', tabMenu.includes('Open in Its Own Tab') && pickedTab && o1.places.length === o3.places.length + 1 && o1.places.every((l) => l === 'Settings') && atPlace(o1, P.settings, { many: true }), { tabMenu, after: short(o1) });
  await closeAllEditors();
  await pressRow('Home', { ms: 2_400 });
  const o4 = await read();
  await pressRow(CHAT_ADA.title, { ms: 2_600 });
  await pressCrumb(0, { ctrl: true, ms: 2_800 });
  o1 = await read();
  check(`O4 in the chat "${CHAT_ADA.title}", Ctrl+click on the trail's "Creations" crumb: a second Creations place tab, on Home; the first place tab stays`, atPlace(o4, P.home) && o1.places.length === 2 && o1.placeIds.includes(o4.activeId) && o1.activeId !== o4.activeId && atPlace(o1, P.home, { many: true }), short(o1));

  // ── Light ──
  await closeAllEditors();
  await page.evaluate(() => document.documentElement.setAttribute('data-px-mode', 'light'));
  await wait(700);
  await pressRow('Home', { ms: 2_600 }); await screenshot(app, page, path.join(shots, 'home-light.png'));
  await pressRow('Characters', { ms: 2_600 }); await screenshot(app, page, path.join(shots, 'characters-light.png'));
  await clickAt(await inPageAt([`[aria-label="Open ${ADA.name}"]`], { includes: ADA.name }), { ms: 2_800 }); await screenshot(app, page, path.join(shots, 'character-light.png'));
  await page.evaluate(() => document.documentElement.setAttribute('data-px-mode', 'dark'));

  // ── S. After the app is closed and opened ──
  await closeAllEditors();
  await runCmd('textGenerator.openStories'); await wait(2_400);
  await pressRow(CHAT_ADA.title, { ms: 2_600 });
  const s0 = await read();
  await pressTab({ id: s0.placeIds[0] ?? '', ms: 1_800 });
  const s1 = await read();
  await wait(1_500);
  await app.close(); app = null;
  await launch(); await ensureOn(); await wait(3_000);
  s = await read();
  const pId = s.placeIds[0];
  if (pId) await pressTab({ id: pId, ms: 2_600 });
  const sa = await read();
  await pressTab({ id: T.chat(CHAT_ADA).id, ms: 2_600 });
  const sb = await read();
  check(`S1 on Stories with the chat "${CHAT_ADA.title}" open beside it, the app closed and opened: one Creations place tab on Stories and the chat's tab, each with its trail`, atPlace(s1, P.stories) && atPlace(sa, P.stories) && atThing(sb, T.chat(CHAT_ADA)) && sb.cr.length === 2, { before: short(s1), place: short(sa), chat: short(sb) });

  // ── X. Turned off and on ──
  await runCmd('textGenerator.openTables'); await wait(2_400);
  const offAddr = (await read()).address;
  const xPage = await makeLinkPage('Probe Creations Off', [parseAddr(offAddr) ? offAddr : 'parallx://place/creations/tables']);
  const off = await setToolEnabled(page, TOOL, false); await wait(3_000);
  const x0 = await read();
  const cmdGone = !(await hasCommand('textGenerator.openCharacters'));
  const trailGone = !x0.crumbs.some((c) => c.label === 'Creations');
  check('X1 Creations turned off: no Creations tab (place or thing), no Creations column, its commands gone, no Creations trail', off === true && x0.cr.length === 0 && !x0.column && cmdGone && trailGone, { off, cr: x0.cr, column: x0.column, cmdGone, trailGone }, { guard: true });
  const offClicked = parseAddr(offAddr) ? await clickLink(xPage, offAddr) : 'no address read';
  await wait(1_500);
  const x1 = await read();
  check(`X2 while off, Tables' place address (${offAddr || 'none read'}, read while on) opens nothing: no Creations tab`, !!parseAddr(offAddr) && x1.cr.length === 0, { offAddr, offClicked, cr: x1.cr });
  const on = await setToolEnabled(page, TOOL, true); await wait(5_000);
  await runCmd('textGenerator.openCharacters'); await wait(2_800);
  const x2 = await read();
  check('X3 turned on again, openCharacters: one Creations place tab on Characters, its trail', on === true && atPlace(x2, P.characters), { on, ...short(x2) });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`); failed.push('the probe stopped');
  if (page) await screenshot(app, page, path.join(shots, 'stopped.png')).catch(() => {});
} finally { await app?.close().catch(() => {}); }

const real = allErrors.filter((e) => !/Ollama|EmbeddingService|ERR_CONNECTION_REFUSED|11434|Failed to fetch/.test(e));
check('G4 no page errors across the runs', real.length === 0, real.slice(0, 6), { guard: true });
console.log(`\n[probe] page errors: ${real.length}`); for (const e of real.slice(0, 6)) console.log('  ' + e);
console.log(`[probe] shots: ${shots}`);
console.log(`[probe] guards (true before the piece, must stay true): ${guards.join(', ') || 'none'}`);
const total = passed + failed.length;
console.log(`RESULT: ${passed}/${total} passed`);
process.exitCode = failed.length ? 1 : 0;
