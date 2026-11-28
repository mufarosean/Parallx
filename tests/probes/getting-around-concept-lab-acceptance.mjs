// getting-around-concept-lab-acceptance.mjs — @acceptance for "Getting around",
// piece 9, Concept Lab (ext/concept-lab, extension parallx.concept-lab) onto the
// core's places point, and a title on its pages (docs/MASTER_LIST.md, "Getting
// around: one way to move in every tool", "The order of work" item 9; his picks
// 1A, 2A, 3A and the rules every tab follows; the table's row: places All
// Modules and each module; things none; a module is a place, read not kept).
//
// Written from the request before the build, by a verifier who is not the
// builder. The builder does not edit this file. Every line not marked [guard]
// failed on the app as it was when it was written (dev at d7e241bc); the lines
// marked [guard] passed then and must keep passing. On that app: 8/53 passed,
// the eight guards (G1, W7, K1, K4, T3, T4, X1, G2); the other 45 failed.
//
// The builder's calls, tested as the spec:
//   tool id concept-lab, title "Concept Lab", icon the manifest's line-chart;
//   every screen shares ONE tab (editor type conceptLab, instance main), named
//   for the place: "All Modules" or the module's title. Place ids: modules (the
//   first) and each module's id; addresses parallx://place/concept-lab/modules
//   and parallx://place/concept-lab/<moduleId>, no parameters. Trail "Concept
//   Lab › All Modules", "Concept Lab › <module title>"; the "Concept Lab" crumb
//   goes to All Modules in the same tab. The module's own back arrow
//   (conceptLab.back) is gone. Every place has the kit's page header
//   (.px-page-header__title): "All Modules" with a subtitle; the module's title
//   with its subtitle. After every move the keys are on that title. A module's
//   own state (story step, answers, sliders, preset, ghosts) is the view's, not
//   the address's: away and back, a module is on the step it was left on.
//
// What it holds the piece to:
//   R. A Concept Lab tab the older build saved (conceptLab/main, its pane's view
//      state { provider: { route } }, as that build writes it, read from a
//      workspace-state.json the app at d7e241bc wrote) comes back as its place:
//      route module mcmc-watch → MCMC Sampling; route home → All Modules; no
//      state → All Modules.
//   W. Each column row (All Modules and the 25 modules) pressed: one Concept Lab
//      tab, named for the place, the tool's icon; the trail; the address; the
//      shared mark on that row only; the kit's title (and subtitle); the row is
//      a place link; no back arrow. By Enter, the keys on the title.
//   H. On All Modules: a module card pressed, and Resume: the module in the same
//      tab, a step of Back, the keys on its title, the column's mark following.
//   N. In a module, a connection row (Builds On, Where The Exam Uses This): the
//      module it names, in the same tab, a step of Back, the mark following.
//   B. Alt+Left / Alt+Right step between Concept Lab's places in the one tab.
//   K. A module's step is kept across a move away and back (row, Back), and is
//      not in the address.
//   C. conceptLab.open: no argument (no tab: All Modules; a tab: as it is), a
//      module id, an unknown id; the keys on the title, the mark following.
//   T. The chat tool conceptLab_open (run through the app's tools service, as
//      the chat runs a registered tool): its module in the one tab.
//   L. A place's address as a link in a page: there, in the one tab.
//   P. The trail's "Concept Lab" crumb: All Modules in the same tab.
//   A. Twice in a row; after a switch away.
//   O. Ctrl+click on a row, a card, a connection row; the row's menu and the
//      tab's menu: Open in Its Own Tab.
//   S. After the app is closed and opened, the one tab comes back at its place.
//   X. Turned off: no Concept Lab tab or column [guard]; its address opens
//      nothing; on again, a command lands in the one tab.
//   G. [guards] the column's rows; the stage (sliders, story steps) still works;
//      no page errors.
// Screenshots (shots/) of All Modules and a module, dark and light, are for a
// person to look at, not judged here.
// Not checked (said in the reply): prediction answers, slider values, presets
// and pinned ghosts kept across a move (the story step stands for the view's
// own state); the mouse's side buttons and the trail's arrows (pieces 1-2 test
// those in the core).
//
// Run against a build (default: this checkout; PARALLX_PROBE_BUILD names another
// built tree, e.g. a worktree at an older commit, its ext/ used with it):
//   node scripts/build.mjs && xvfb-run -a node tests/probes/getting-around-concept-lab-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { PROJECT_ROOT, launchEnv, cmd, screenshot, toolList, setToolEnabled } from './scene.mjs';

const BUILD = process.env.PARALLX_PROBE_BUILD ? path.resolve(process.env.PARALLX_PROBE_BUILD) : PROJECT_ROOT;
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'tests', '.tmp-getting-around-concept-lab');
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

const TOOL = 'parallx.concept-lab';
const TYPE = 'conceptLab';
const COLUMN = '.view[data-view-id="conceptLab.modules"]';
/** The manifest's line-chart icon: its second stroke. */
const ICON_MARK = 'm19 9-5 5-4-4-3 3';
/** The 25 modules (id → title), as the app at d7e241bc lists them. */
const MODULES = {
  'brosius-line': 'Brosius: Least-Squares Development', 'mse-valley': 'Mack 2000: Benktander Credibility', 'prior-posterior': 'Prior To Posterior',
  'dist-zoo': 'Loss Distributions', 'validation-machine': 'Meyers: Model Validation', 'csr-story': 'Meyers: The CSR Model', 'mcmc-watch': 'MCMC Sampling',
  'mack-machinery': 'Mack 1994: Standard Errors', 'clark-curves': 'Clark: Growth Curves & MLE', 'odp-bootstrap': 'Shapland: The ODP Bootstrap',
  'glm-equals-cl': 'Taylor: GLM Equals Chain Ladder', 'marshall-ladder': 'Marshall: Risk Margins', 'random-variable': 'Random Variables',
  'mean-machine': 'Mean, Variance & Skewness', 'distribution-anatomy': 'PDF, CDF & Quantiles', 'sums-clt': 'Aggregate Losses & The CLT',
  'conditional-expectation': 'Conditional Expectation', correlation: 'Correlation & Diversification', 'process-fan': 'Loss Development As A Process',
  'likelihood-surface': 'Maximum Likelihood Estimation', 'sampling-error': 'Process vs Parameter Risk', shrinkage: 'Credibility & Shrinkage',
  'glm-anatomy': 'Generalized Linear Models', 'residual-lens': 'Pearson Residuals', 'meyers-arc': 'Meyers: CCL & CSR',
};
const SUBTITLES = {
  'mcmc-watch': 'What Stan actually does with those 10,000 draws',
  'mack-machinery': 'The RAA triangle, three estimators, and where the standard errors come from',
  'random-variable': 'A random variable is a number attached to chance, and frequency finds probability',
};
const ALL = { place: 'modules', tab: 'All Modules', row: 'All Modules' };
const mod = (id) => ({ place: id, tab: MODULES[id], row: MODULES[id], id });
const ROWS = ['All Modules', ...Object.values(MODULES)];
const ELECTRON_ARGS = ['.', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'];

/** The parts of a place address: its tool, place and query. */
function parseAddr(a) {
  const m = /^parallx:\/\/place\/([^/?#]+)\/([^?#]*)(?:\?([^#]*))?$/i.exec(String(a ?? ''));
  if (!m) return null;
  return { tool: m[1], place: decodeURIComponent(m[2]), query: m[3] ?? '' };
}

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
  if (t && !t.enabled) { await setToolEnabled(page, TOOL, true); await wait(4_000); }
  return (await toolList(page)).find((x) => x.id === TOOL)?.enabled === true;
}

/** What a person sees: the tabs, the trail under them, the page, the column, the focus. */
const read = () => page.evaluate(({ TOOL, COLUMN, ICON_MARK }) => {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const tabs = [...document.querySelectorAll('.editor-group .ui-tab')].filter((t) => !t.classList.contains('ui-tab--leaving') && vis(t) && !t.closest('.editor-pane-container')).map((t) => {
    const icon = t.querySelector('.ui-tab-icon');
    return {
      id: t.dataset.tabId ?? '', label: (t.querySelector('.ui-tab-label')?.textContent ?? '').trim(), active: t.classList.contains('ui-tab--active'),
      icon: !!icon && vis(icon) && (icon.innerHTML ?? '').includes(ICON_MARK),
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
    }))
    : [];
  const panes = group?.querySelector('.editor-pane-container');
  const inPane = (sel) => [...(panes?.querySelectorAll(sel) ?? [])].filter(vis);
  const title = inPane('.px-page-header__title')[0];
  const subtitle = inPane('.px-page-header__subtitle')[0];
  const back = inPane('[data-px-id="conceptLab.back"], .cl-back, .px-page-header__back')[0];
  const ownTitle = inPane('.cl-home-title, .cl-title').map((e) => (e.textContent ?? '').trim());
  const dots = inPane('.cl-story-dot');
  const step = dots.findIndex((d) => d.classList.contains('cl-active'));
  const sliders = inPane('[data-px-id^="conceptLab.param."]').map((e) => ({ id: e.getAttribute('data-px-id'), value: e.value }));
  const view = document.querySelector(COLUMN);
  const nameOf = (e) => (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim();
  const marked = view && vis(view) ? [...view.querySelectorAll('[aria-current="page"]')].filter(vis).map((e) => ({ name: (e.textContent ?? '').replace(/\s+/g, ' ').trim(), pxCurrent: e.classList.contains('px-current') })) : null;
  const rowNames = view && vis(view) ? [...view.querySelectorAll('[data-px-id^="conceptLab.side."], a, button, [role="link"], [role="button"], [data-place-address]')].filter(vis).map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()).filter((n, i, a) => n && a.indexOf(n) === i) : null;
  const ae = document.activeElement;
  const cl = tabs.filter((t) => t.id.startsWith(`${TOOL}:`));
  return {
    count: tabs.length, labels: tabs.map((t) => t.label), active: act?.label ?? null, activeId: act?.id ?? null, activeIcon: act?.icon ?? false,
    activeIsCl: !!act && act.id.startsWith(`${TOOL}:`),
    cl: cl.map((t) => t.label), clIds: cl.map((t) => t.id),
    crumbs, address: crumbs.length ? crumbs[crumbs.length - 1].address : '',
    title: title ? (title.textContent ?? '').trim() : null, subtitle: subtitle ? (subtitle.textContent ?? '').trim() : null,
    back: back ? (back.getAttribute('aria-label') || back.textContent || '(a back link)').trim() : null, ownTitle,
    step, steps: dots.length, sliders,
    column: !!view && vis(view), marked, rowNames,
    focus: ae ? { tag: ae.tagName, cls: String(ae.className ?? ''), pxid: ae.getAttribute('data-px-id') ?? null, text: (ae.textContent ?? '').trim().slice(0, 50), inEditor: !!panes?.contains(ae) } : null,
  };
}, { TOOL, COLUMN, ICON_MARK });
const titleFocused = (s) => !!s.focus && /\bpx-page-header__title\b/.test(s.focus.cls) && s.focus.inEditor;
const short = (s) => ({ active: s.active, activeId: s.activeId, cl: s.cl, crumbs: s.crumbs.map((c) => c.label), address: s.address, title: s.title });
/** On this place, in exactly one Concept Lab tab in front: its name, the tool's icon, the trail, the address with no parameters, the kit's title. */
function atPlace(s, p, { many = false } = {}) {
  if (!((many || s.cl.length === 1) && s.activeIsCl && s.active === p.tab && s.activeIcon)) return false;
  const want = ['Concept Lab', p.tab];
  if (s.crumbs.length !== want.length || s.crumbs.some((c, i) => c.label !== want[i]) || !s.crumbs[0].icon) return false;
  const a = parseAddr(s.address);
  if (!a || a.tool !== 'concept-lab' || a.place !== p.place || a.query !== '') return false;
  return s.title === p.tab;
}

const centre = (sel) => page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
async function showColumn() {
  const shown = await page.evaluate((COLUMN) => { const v = document.querySelector(COLUMN); return !!v && v.getClientRects().length > 0; }, COLUMN);
  if (shown) return true;
  const at = await centre('.activity-bar-item[data-icon-id="conceptLab-container"]');
  if (at) { await page.mouse.click(at.x, at.y); await wait(1_400); }
  return page.evaluate((COLUMN) => { const v = document.querySelector(COLUMN); return !!v && v.getClientRects().length > 0; }, COLUMN);
}
/** The column row whose text is exactly `label` (the outermost such control): its centre, its place address. */
async function rowAt(label, { focus = false } = {}) {
  await showColumn();
  return page.evaluate(({ label, COLUMN, focus }) => {
    const view = document.querySelector(COLUMN);
    if (!view) return null;
    const e = [...view.querySelectorAll('[data-px-id^="conceptLab.side."], a, button, [role="link"], [role="button"], [data-place-address]')].find((x) => x.getClientRects().length && (x.textContent ?? '').replace(/\s+/g, ' ').trim() === label);
    if (!e) return null;
    e.scrollIntoView({ block: 'nearest' });
    if (focus) e.focus();
    const r = e.getBoundingClientRect();
    return { x: r.x + Math.min(60, r.width / 2), y: r.y + r.height / 2, focused: document.activeElement === e, placeAddress: e.dataset.placeAddress ?? e.closest('[data-place-address]')?.dataset.placeAddress ?? '' };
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
// A right-click waits for the scroll that bringing the row into view started: the core closes a menu
// whose anchor's container scrolls, and that scroll event lands after the click otherwise.
const pressRow = async (label, opts = {}) => {
  if (!opts.right) return clickAt(await rowAt(label), opts);
  if (!(await rowAt(label))) return false;
  await wait(800);
  return clickAt(await rowAt(label), opts);
};
async function enterRow(label, { ms = 2_200 } = {}) {
  const at = await rowAt(label, { focus: true });
  if (!at?.focused) return false;
  await page.keyboard.press('Enter'); await wait(ms);
  return true;
}
/** A visible control in the active editor, by one of the selectors: its centre and place address. */
const inPageAt = (sels) => page.evaluate((sels) => {
  const act = [...document.querySelectorAll('.editor-group .ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
  const panes = act?.closest('.editor-group')?.querySelector('.editor-pane-container');
  for (const sel of sels) {
    const e = [...(panes?.querySelectorAll(sel) ?? [])].find((x) => x.getClientRects().length && !x.disabled);
    if (!e) continue;
    e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, placeAddress: e.dataset.placeAddress ?? e.closest('[data-place-address]')?.dataset.placeAddress ?? '' };
  }
  return null;
}, sels);
const cardSels = (id) => [`[data-px-id="conceptLab.home.${id}"]`, `[data-place-address="parallx://place/concept-lab/${id}"]`];
const connSels = (group, id) => [`[data-px-id="conceptLab.connection.${group}.${id}"]`];
async function pressTab({ id = null, right = false, ms = 1_400 } = {}) {
  const at = await page.evaluate(({ id }) => {
    const t = [...document.querySelectorAll('.editor-group .ui-tab')].filter((x) => x.getClientRects().length && !x.closest('.editor-pane-container') && !x.classList.contains('ui-tab--leaving') && (id !== null ? x.dataset.tabId === id : x.classList.contains('ui-tab--active'))).pop();
    if (!t) return null; const l = (t.querySelector('.ui-tab-label') ?? t).getBoundingClientRect(); return { x: l.x + Math.min(20, l.width / 2), y: l.y + l.height / 2 };
  }, { id });
  return clickAt(at, { right, ms });
}
async function pressCrumb(index, { ms = 2_200 } = {}) {
  const at = await page.evaluate((index) => {
    const act = [...document.querySelectorAll('.editor-group .ui-tab--active')].find((t) => t.getClientRects().length && !t.closest('.editor-pane-container'));
    const ribbon = act?.closest('.editor-group')?.querySelector('.editor-ribbon');
    const c = [...(ribbon?.querySelectorAll('.parallx-breadcrumb-item') ?? [])].filter((x) => x.getClientRects().length)[index];
    if (!c) return null; const r = (c.querySelector('.breadcrumb-label, [class*="label"]') ?? c).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, index);
  return clickAt(at, { ms });
}
const menuItems = () => page.evaluate(() => [...document.querySelectorAll('.context-menu')].filter((m) => m.getClientRects().length).flatMap((m) => [...m.querySelectorAll('.context-menu-item')].map((r) => (r.querySelector('.context-menu-item-label')?.textContent ?? r.textContent ?? '').trim())));
async function pickMenuItem(text, ms = 2_200) {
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
const key = async (k, ms = 2_200) => { await page.keyboard.press(k); await wait(ms); };
const runCmd = (id, args = [], cap = 8_000) => page.evaluate(async ({ id, args, cap }) => {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' });
  try { return await Promise.race([svc.executeCommand(id, ...args), new Promise((r) => setTimeout(() => r('(still running)'), cap))]); } catch (e) { return `failed: ${String(e?.message || e).slice(0, 160)}`; }
}, { id, args, cap });
const hasCommand = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand?.(id), id);
/** A chat tool's handler, as the chat runs it: { content, isError }. */
const runTool = (name, args) => page.evaluate(async ({ name, args }) => {
  const tools = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  const t = tools?.getTool?.(name); if (!t) return { content: `no tool ${name}`, isError: true, missing: true };
  const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
  try { const r = await t.handler(args, token); return { content: String(r?.content ?? ''), isError: !!r?.isError }; } catch (e) { return { content: `failed: ${String(e?.message || e).slice(0, 160)}`, isError: true }; }
}, { name, args });
/** The column's mark: exactly the row `label` (aria-current="page" + px-current); with null, no row marked. */
async function markIs(label) {
  const shown = await showColumn();
  const s = await read();
  const m = s.marked ?? [];
  const ok = shown && (label === null ? m.length === 0 : m.length === 1 && m[0].name === label && m[0].pxCurrent);
  return { ok, shown, marked: m };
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
  await page.mouse.click(at.x, at.y); await wait(2_800);
  return true;
}
/** The story's Next Step pressed by the mouse, n times. */
async function nextStep(n) {
  let pressed = 0;
  for (let i = 0; i < n; i++) if (await clickAt(await inPageAt(['[data-px-id="conceptLab.story.next"]']), { ms: 900 })) pressed++;
  return pressed;
}

// ── Run 1: the app writes its saved state once (Concept Lab on) ──
await launch();
const onFirst = await ensureOn();
await wait(1_000);
await app.close(); app = null;
console.log(`[seed] Concept Lab on: ${onFirst}`);

// ── R. A tab the older build saved ──
// The build at d7e241bc saves its one tab as typeId conceptLab, inputId parallx.concept-lab:conceptLab:main,
// named "Concept Lab", icon line-chart, and the active pane's view state wrapped as { provider: { route } }.
const statePath = path.join(ws, '.parallx', 'workspace-state.json');
const oldTab = (state) => {
  const inputId = `${TOOL}:${TYPE}:main`;
  const t = { typeId: TYPE, inputId, pinned: true, data: { inputId, instanceId: 'main', name: 'Concept Lab', icon: 'line-chart', ownerToolId: TOOL } };
  if (state !== undefined) t.state = state;
  return t;
};
async function writeSaved(state) {
  const file = JSON.parse(await fs.readFile(statePath, 'utf8'));
  const wb = JSON.parse(file.workbench);
  const groupId = wb.editors?.groups?.[0]?.id ?? 'editor-group-1';
  wb.editors = { groups: [{ id: groupId, editors: [oldTab(state)], activeEditorIndex: 0 }], activeGroupIndex: 0, activeGroupId: groupId };
  file.workbench = JSON.stringify(wb);
  await fs.writeFile(statePath, JSON.stringify(file, null, 2));
}
async function restoreRead() {
  await launch(); await ensureOn(); await wait(4_500);
  let s = await read();
  if (s.clIds.length === 1 && !s.activeIsCl) { await pressTab({ id: s.clIds[0], ms: 2_400 }); s = await read(); }
  return s;
}
const restores = [
  { name: 'R1 the older build\'s tab on a module (route module mcmc-watch)', state: { provider: { route: { view: 'module', moduleId: 'mcmc-watch' } } }, p: mod('mcmc-watch') },
  { name: 'R2 the older build\'s tab on the home (route home)', state: { provider: { route: { view: 'home', moduleId: null } } }, p: ALL },
  { name: 'R3 the older build\'s tab with no saved state', state: undefined, p: ALL },
];
let s;
try {
  for (let i = 0; i < restores.length; i++) {
    const r = restores[i];
    let wrote = false;
    try { await writeSaved(r.state); wrote = true; } catch (e) { console.log(`[seed] the saved state could not be written: ${e?.message ?? e}`); }
    s = await restoreRead();
    check(`${r.name} comes back as ONE Concept Lab tab on its place: "${r.p.tab}", trail "Concept Lab › ${r.p.tab}", the tool's icon, address parallx://place/concept-lab/${r.p.place}, the kit's title`, wrote && atPlace(s, r.p), short(s));
    if (i < restores.length - 1) { await app.close(); app = null; }
  }

  // ── G. The column's rows [guard] ──
  await closeAllEditors();
  await showColumn();
  s = await read();
  const named = (s.rowNames ?? []).filter((n) => ROWS.includes(n));
  check(`G1 the column shows All Modules first, then the ${ROWS.length - 1} modules, once each`, named[0] === 'All Modules' && named.length === ROWS.length && new Set(named).size === ROWS.length, s.rowNames, { guard: true });

  // ── W. The walk down the column ──
  const walk = []; const addresses = {};
  for (const row of ROWS) {
    const p = row === 'All Modules' ? ALL : mod(Object.keys(MODULES).find((k) => MODULES[k] === row));
    const at = await rowAt(row);
    const pressed = await clickAt(at, { ms: 2_400 });
    s = await read();
    const m = await markIs(row);
    addresses[row] = s.address;
    walk.push({ row, pressed, at: atPlace(s, p), mark: m.ok, link: !!parseAddr(at?.placeAddress) && parseAddr(at.placeAddress).place === p.place, noBack: s.back === null, hasSub: !!s.subtitle, got: short(s), marked: m.marked });
    if (row === 'All Modules') await screenshot(app, page, path.join(shots, 'all-modules-dark.png'));
    if (row === MODULES['mcmc-watch']) await screenshot(app, page, path.join(shots, 'mcmc-watch-dark.png'));
  }
  const bad = (k) => walk.filter((w) => !(w.pressed && w[k])).map((w) => ({ row: w.row, ...w.got, marked: w.marked }));
  check(`W1 each of the ${ROWS.length} rows pressed: one Concept Lab tab named for the place ("All Modules" or the module's title), the tool's icon, trail "Concept Lab › <place>", its address with no parameters, the kit's title (.px-page-header__title) saying the same`, bad('at').length === 0, bad('at').slice(0, 4));
  check('W2 each row pressed: the column marks that row only, with the shared mark (aria-current="page" + px-current)', bad('mark').length === 0, bad('mark').slice(0, 4));
  check('W3 each row is a place link to its own place (data-place-address, ui.bindPlaceLink)', walk.every((w) => w.link), walk.filter((w) => !w.link).map((w) => w.row).slice(0, 6));
  check('W4 each place has a page-header subtitle and no back arrow of its own (conceptLab.back gone)', walk.every((w) => w.pressed && w.noBack && w.hasSub), walk.filter((w) => !(w.noBack && w.hasSub)).map((w) => w.row).slice(0, 6));
  const addrList = Object.values(addresses).filter((a) => parseAddr(a)?.tool === 'concept-lab');
  check(`W5 every row has its own address (${ROWS.length} different parallx://place/concept-lab/… addresses)`, addrList.length === ROWS.length && new Set(addrList).size === ROWS.length, Object.values(addresses).slice(0, 4));
  const subs = [];
  for (const id of Object.keys(SUBTITLES)) { await pressRow(MODULES[id], { ms: 2_200 }); const r = await read(); subs.push({ id, title: r.title, subtitle: r.subtitle }); }
  check('W6 a module\'s kit title is its title and its subtitle its subtitle (MCMC Sampling, Mack 1994: Standard Errors, Random Variables)', subs.every((x) => x.title === MODULES[x.id] && x.subtitle === SUBTITLES[x.id]), subs);
  check('W7 a module still draws its stage: sliders (conceptLab.param.*) and the story\'s steps', (await read()).sliders.length > 0 && (await read()).steps > 1, { sliders: (await read()).sliders.length, steps: (await read()).steps }, { guard: true });
  const byEnter = [];
  for (const row of ['All Modules', MODULES['mcmc-watch'], MODULES['random-variable']]) {
    const other = row === 'All Modules' ? MODULES['mack-machinery'] : 'All Modules';
    await pressRow(other, { ms: 1_800 });
    const went = await enterRow(row, { ms: 2_400 });
    const r = await read();
    byEnter.push({ row, went, at: r.active === row, title: titleFocused(r), focus: r.focus });
  }
  check('W8 a row given the keys and Enter pressed (All Modules, MCMC Sampling, Random Variables): its place, the keys on the page header\'s title', byEnter.every((b) => b.went && b.at && b.title), byEnter);

  // ── H. On All Modules: a card, Resume ──
  await closeAllEditors();
  await pressRow('All Modules', { ms: 2_400 });
  const h0 = await read();
  const cardAt = await inPageAt(cardSels('mcmc-watch'));
  await clickAt(cardAt, { ms: 2_400 });
  s = await read();
  let mk = await markIs(MODULES['mcmc-watch']);
  check('H1 on All Modules, the MCMC Sampling card pressed: MCMC Sampling in the same tab, the keys on its title, the column\'s mark on MCMC Sampling', !!cardAt && atPlace(s, mod('mcmc-watch')) && s.activeId === h0.activeId && titleFocused(s) && mk.ok, { card: !!cardAt, ...short(s), focus: s.focus, mark: mk.marked });
  check('H2 the card is a place link to parallx://place/concept-lab/mcmc-watch', parseAddr(cardAt?.placeAddress)?.place === 'mcmc-watch', { placeAddress: cardAt?.placeAddress });
  await key('Alt+ArrowLeft');
  s = await read();
  mk = await markIs('All Modules');
  check('H3 then Alt+Left: All Modules in the same tab (the card was a step of Back), the keys on its title, the mark on All Modules', atPlace(s, ALL) && s.activeId === h0.activeId && titleFocused(s) && mk.ok, { ...short(s), focus: s.focus, mark: mk.marked });
  // Resume: the last module (a step taken in Mack makes it the last).
  await pressRow(MODULES['mack-machinery'], { ms: 2_200 });
  await nextStep(1);
  await pressRow('All Modules', { ms: 2_200 });
  const r0 = await read();
  const resumeAt = await inPageAt(['[data-px-id="conceptLab.home.resume"]']);
  await clickAt(resumeAt, { ms: 2_400 });
  s = await read();
  mk = await markIs(MODULES['mack-machinery']);
  check('H4 Resume on All Modules (Mack 1994 last): Mack 1994: Standard Errors in the same tab, the keys on its title, the mark following', !!resumeAt && atPlace(s, mod('mack-machinery')) && s.activeId === r0.activeId && titleFocused(s) && mk.ok, { resume: !!resumeAt, ...short(s), focus: s.focus, mark: mk.marked });
  await key('Alt+ArrowLeft');
  s = await read();
  check('H5 then Alt+Left: All Modules in the same tab (Resume was a step of Back)', atPlace(s, ALL) && s.activeId === r0.activeId, short(s));

  // ── N. Connection rows ──
  await pressRow(MODULES['mcmc-watch'], { ms: 2_400 });
  const n0 = await read();
  const connAt = await inPageAt(connSels('builds-on', 'prior-posterior'));
  await clickAt(connAt, { ms: 2_400 });
  s = await read();
  mk = await markIs(MODULES['prior-posterior']);
  check('N1 in MCMC Sampling, Builds On › Prior To Posterior pressed: Prior To Posterior in the same tab, the keys on its title, the mark following', !!connAt && atPlace(s, mod('prior-posterior')) && s.activeId === n0.activeId && titleFocused(s) && mk.ok, { conn: !!connAt, ...short(s), focus: s.focus, mark: mk.marked });
  check('N2 the connection row is a place link to parallx://place/concept-lab/prior-posterior', parseAddr(connAt?.placeAddress)?.place === 'prior-posterior', { placeAddress: connAt?.placeAddress });
  await key('Alt+ArrowLeft');
  s = await read();
  mk = await markIs(MODULES['mcmc-watch']);
  check('N3 then Alt+Left: MCMC Sampling in the same tab, the mark back on it', atPlace(s, mod('mcmc-watch')) && s.activeId === n0.activeId && mk.ok, { ...short(s), mark: mk.marked });
  const conn2 = await inPageAt(connSels('where-the-exam-uses-this', 'meyers-arc'));
  await clickAt(conn2, { ms: 2_400 });
  s = await read();
  check('N4 in MCMC Sampling, Where The Exam Uses This › Meyers: CCL & CSR pressed: that module in the same tab, the keys on its title', !!conn2 && atPlace(s, mod('meyers-arc')) && s.activeId === n0.activeId && titleFocused(s), { conn: !!conn2, ...short(s), focus: s.focus });

  // ── B. Back and Forward ──
  await closeAllEditors();
  await pressRow('All Modules'); await pressRow(MODULES['mcmc-watch']); await pressRow(MODULES['mack-machinery'], { ms: 2_600 });
  const bId = (await read()).activeId;
  await key('Alt+ArrowLeft');
  s = await read(); mk = await markIs(MODULES['mcmc-watch']);
  check('B1 All Modules → MCMC Sampling → Mack 1994, Alt+Left: MCMC Sampling in the same tab, the keys on its title, the mark on it', atPlace(s, mod('mcmc-watch')) && s.activeId === bId && titleFocused(s) && mk.ok, { ...short(s), focus: s.focus, mark: mk.marked });
  await key('Alt+ArrowLeft');
  s = await read(); mk = await markIs('All Modules');
  check('B2 Alt+Left again: All Modules in the same tab, the mark on it', atPlace(s, ALL) && s.activeId === bId && mk.ok, { ...short(s), mark: mk.marked });
  await key('Alt+ArrowRight');
  s = await read();
  check('B3 Alt+Right: MCMC Sampling in the same tab', atPlace(s, mod('mcmc-watch')) && s.activeId === bId, short(s));
  await key('Alt+ArrowRight');
  s = await read(); mk = await markIs(MODULES['mack-machinery']);
  check('B4 Alt+Right again: Mack 1994: Standard Errors in the same tab, the keys on its title, the mark on it', atPlace(s, mod('mack-machinery')) && s.activeId === bId && titleFocused(s) && mk.ok, { ...short(s), focus: s.focus, mark: mk.marked });

  // ── K. A module's own state: kept, not in the address ──
  await pressRow(MODULES['random-variable'], { ms: 2_400 });
  const k0 = await read();
  await nextStep(2);
  const k1 = await read();
  await pressRow(MODULES['correlation'], { ms: 2_200 });
  await pressRow(MODULES['random-variable'], { ms: 2_400 });
  const k2 = await read();
  check(`K1 Random Variables moved two steps (${k0.step + 1} → ${k1.step + 1}), away to another module and back by its row: on the step it was left on`, k1.step === k0.step + 2 && k2.step === k1.step, { before: k0.step, moved: k1.step, back: k2.step }, { guard: true });
  check('K2 the step is not in the address: Random Variables\' address has no parameters, before and after the steps', atPlace(k0, mod('random-variable')) && atPlace(k1, mod('random-variable')) && atPlace(k2, mod('random-variable')), { before: k0.address, moved: k1.address, back: k2.address });
  await pressRow(MODULES['correlation'], { ms: 2_200 });
  await key('Alt+ArrowLeft', 2_600);
  const k3 = await read();
  check('K3 away again, then Alt+Left: Random Variables, in the same tab, on the step it was left on', atPlace(k3, mod('random-variable')) && k3.activeId === k2.activeId && k3.step === k1.step, { ...short(k3), step: k3.step, want: k1.step });
  await pressRow(MODULES['random-variable'], { ms: 2_400 });
  const st0 = (await read()).step;
  await nextStep(1);
  const k4 = await read();
  check('K4 the story still moves: on Random Variables (by its row), Next Step pressed, one step on', st0 >= 0 && k4.step === st0 + 1, { from: st0, to: k4.step }, { guard: true });

  // ── C. conceptLab.open ──
  await closeAllEditors();
  await showColumn();
  let done = await runCmd('conceptLab.open'); await wait(2_600);
  s = await read(); mk = await markIs('All Modules');
  const cId = s.activeId;
  check('C1 no Concept Lab tab, conceptLab.open with no argument: one tab on All Modules, the keys on its title, the mark on All Modules', atPlace(s, ALL) && titleFocused(s) && mk.ok, { done, ...short(s), focus: s.focus, mark: mk.marked });
  done = await runCmd('conceptLab.open', ['mack-machinery']); await wait(2_600);
  s = await read(); mk = await markIs(MODULES['mack-machinery']);
  check('C2 conceptLab.open mack-machinery: Mack 1994: Standard Errors in the same tab, the keys on its title, the mark following', atPlace(s, mod('mack-machinery')) && s.activeId === cId && titleFocused(s) && mk.ok, { done, ...short(s), focus: s.focus, mark: mk.marked });
  done = await runCmd('conceptLab.open'); await wait(2_600);
  s = await read();
  check('C3 then conceptLab.open with no argument: the tab as it is (Mack 1994: Standard Errors), the same tab', atPlace(s, mod('mack-machinery')) && s.activeId === cId, { done, ...short(s) });
  done = await runCmd('conceptLab.open', ['no-such-module']); await wait(2_600);
  s = await read();
  check('C4 conceptLab.open with an unknown id: as with none (still Mack 1994: Standard Errors, the same tab, one tab)', atPlace(s, mod('mack-machinery')) && s.activeId === cId, { done, ...short(s) });

  // ── T. The chat tool ──
  const t1 = await runTool('conceptLab_open', { moduleId: 'mcmc-watch' }); await wait(2_600);
  s = await read(); mk = await markIs(MODULES['mcmc-watch']);
  check('T1 the chat tool conceptLab_open { moduleId: mcmc-watch }: MCMC Sampling in the one tab (the same tab), the mark following', !t1.isError && atPlace(s, mod('mcmc-watch')) && s.activeId === cId && mk.ok, { t1, ...short(s), mark: mk.marked });
  const t2 = await runTool('conceptLab_open', { moduleId: 'mack-machinery', params: { pct: 75 } }); await wait(2_600);
  s = await read();
  const pct = s.sliders.find((x) => x.id === 'conceptLab.param.pct')?.value;
  check('T2 conceptLab_open { moduleId: mack-machinery, params: { pct: 75 } }: Mack 1994: Standard Errors in the one tab', !t2.isError && atPlace(s, mod('mack-machinery')) && s.activeId === cId, { t2, ...short(s) });
  check('T3 its slider took the value the tool gave (Quoted Percentile 75)', !t2.isError && Number(pct) === 75, { t2, pct }, { guard: true });
  const t4 = await runTool('conceptLab_open', { moduleId: 'no-such-module' }); await wait(1_200);
  const s4 = await read();
  check('T4 conceptLab_open with an unknown module: an error, and the tab does not move', t4.isError && s4.active === s.active && s4.cl.length === s.cl.length, { t4, before: s.active, after: s4.active }, { guard: true });

  // ── P. The "Concept Lab" crumb ──
  const p0 = await read();
  const crumbed = await pressCrumb(0);
  s = await read();
  check('P1 on Mack 1994, the trail\'s "Concept Lab" crumb pressed: All Modules in the same tab, the keys on its title', crumbed && p0.crumbs[0]?.label === 'Concept Lab' && atPlace(s, ALL) && s.activeId === p0.activeId && titleFocused(s), { crumbed, before: short(p0), after: short(s), focus: s.focus });

  // ── L. Links in a page ──
  await closeAllEditors();
  const linkAll = 'parallx://place/concept-lab/modules'; const linkMod = 'parallx://place/concept-lab/mcmc-watch';
  const lPage = await makeLinkPage('Probe Concept Lab Links', [linkMod, linkAll]);
  await pressRow(MODULES['random-variable'], { ms: 2_200 });
  const l0 = await read();
  let clicked = await clickLink(lPage, linkMod);
  s = await read(); mk = await markIs(MODULES['mcmc-watch']);
  check(`L1 ${linkMod} clicked in a page: MCMC Sampling in the one Concept Lab tab (the tab that was on Random Variables), the mark following`, clicked && atPlace(s, mod('mcmc-watch')) && s.activeId === l0.activeId && mk.ok, { clicked, lPage, ...short(s), mark: mk.marked });
  clicked = await clickLink(lPage, linkAll);
  s = await read();
  check(`L2 ${linkAll} clicked in a page: All Modules in the one tab`, clicked && atPlace(s, ALL) && s.activeId === l0.activeId, { clicked, ...short(s) });

  // ── A. Twice in a row; after a switch away ──
  await closeAllEditors();
  await pressRow(MODULES['mcmc-watch']); const a0 = await read();
  await pressRow(MODULES['mcmc-watch']); await pressRow(MODULES['mcmc-watch']); s = await read();
  check('A1 MCMC Sampling pressed three times in a row: one Concept Lab tab, the same tab, on MCMC Sampling', atPlace(a0, mod('mcmc-watch')) && atPlace(s, mod('mcmc-watch')) && s.activeId === a0.activeId, { first: short(a0), last: short(s) });
  const elsewhere = await runTool('canvas_create_page', { title: 'Probe Elsewhere', markdown: 'Another tab.' });
  await cmd(page, 'canvas.openPage', (/id: ([0-9a-f-]{20,})/i.exec(elsewhere.content) || [])[1]); await wait(2_000);
  const away = await read();
  await pressRow(MODULES['random-variable'], { ms: 2_400 });
  s = await read();
  check('A2 after switching to a page\'s tab, Random Variables pressed: the one Concept Lab tab comes forward (same tab) on Random Variables; the page\'s tab stays', !away.activeIsCl && atPlace(s, mod('random-variable')) && s.activeId === a0.activeId && s.labels.includes('Probe Elsewhere'), { away: away.active, after: short(s) });
  await cmd(page, 'canvas.openPage', (/id: ([0-9a-f-]{20,})/i.exec(elsewhere.content) || [])[1]); await wait(1_600);
  await runCmd('conceptLab.open'); await wait(2_400);
  s = await read();
  check('A3 switched away again, conceptLab.open: the one tab comes forward as it was (Random Variables)', atPlace(s, mod('random-variable')) && s.activeId === a0.activeId, short(s));

  // ── O. A tab of its own ──
  await closeAllEditors();
  await pressRow(MODULES['mcmc-watch'], { ms: 2_200 });
  const o0 = await read();
  await pressRow(MODULES['mack-machinery'], { ctrl: true, ms: 2_600 });
  let o1 = await read();
  check('O1 on MCMC Sampling, Ctrl+click on the Mack 1994 row: a second Concept Lab tab, on Mack 1994, in front; the MCMC Sampling tab stays', atPlace(o0, mod('mcmc-watch')) && o1.cl.length === 2 && o1.activeId !== o0.activeId && o1.clIds.includes(o0.activeId) && atPlace(o1, mod('mack-machinery'), { many: true }) && o1.cl.includes(MODULES['mcmc-watch']), { before: short(o0), after: short(o1) });
  await closeAllEditors();
  await pressRow('All Modules', { ms: 2_200 });
  const o2 = await read();
  await clickAt(await inPageAt(cardSels('random-variable')), { ctrl: true, ms: 2_600 });
  o1 = await read();
  check('O2 on All Modules, Ctrl+click on the Random Variables card: a second Concept Lab tab on Random Variables; the All Modules tab stays', o1.cl.length === 2 && o1.clIds.includes(o2.activeId) && atPlace(o1, mod('random-variable'), { many: true }) && o1.cl.includes('All Modules'), short(o1));
  await closeAllEditors();
  await pressRow(MODULES['mcmc-watch'], { ms: 2_200 });
  const o3 = await read();
  await clickAt(await inPageAt(connSels('builds-on', 'prior-posterior')), { ctrl: true, ms: 2_600 });
  o1 = await read();
  check('O3 in MCMC Sampling, Ctrl+click on the Prior To Posterior connection row: a second Concept Lab tab on Prior To Posterior; the MCMC Sampling tab stays', o1.cl.length === 2 && o1.clIds.includes(o3.activeId) && atPlace(o1, mod('prior-posterior'), { many: true }) && o1.cl.includes(MODULES['mcmc-watch']), short(o1));
  await closeAllEditors();
  await pressRow(MODULES['mcmc-watch'], { ms: 2_200 });
  const o4 = await read();
  await pressRow(MODULES['random-variable'], { right: true, ms: 800 });
  const rowMenu = await menuItems();
  const pickedRow = await pickMenuItem('Open in Its Own Tab', 2_600);
  o1 = await read();
  check('O4 the Random Variables row\'s menu (right-click) has "Open in Its Own Tab": one more Concept Lab tab, on Random Variables; the MCMC Sampling tab stays', rowMenu.includes('Open in Its Own Tab') && pickedRow && o1.cl.length === o4.cl.length + 1 && o1.cl.includes(MODULES['mcmc-watch']) && o1.cl.includes(MODULES['random-variable']), { rowMenu, after: short(o1) });
  await closeAllEditors();
  await pressRow(MODULES['mack-machinery'], { ms: 2_200 });
  const o5 = await read();
  await pressTab({ right: true, ms: 800 });
  const tabMenu = await menuItems();
  const pickedTab = await pickMenuItem('Open in Its Own Tab', 2_600);
  o1 = await read();
  check('O5 the Concept Lab tab\'s own menu has "Open in Its Own Tab": one more Concept Lab tab, both on Mack 1994: Standard Errors', tabMenu.includes('Open in Its Own Tab') && pickedTab && o1.cl.length === o5.cl.length + 1 && o1.cl.every((l) => l === MODULES['mack-machinery']) && atPlace(o1, mod('mack-machinery'), { many: true }), { tabMenu, after: short(o1) });

  // ── Light and dark ──
  await closeAllEditors();
  await page.evaluate(() => document.documentElement.setAttribute('data-px-mode', 'light'));
  await wait(700);
  await pressRow('All Modules', { ms: 2_400 }); await screenshot(app, page, path.join(shots, 'all-modules-light.png'));
  await pressRow(MODULES['mcmc-watch'], { ms: 2_400 }); await screenshot(app, page, path.join(shots, 'mcmc-watch-light.png'));
  await page.evaluate(() => document.documentElement.setAttribute('data-px-mode', 'dark'));

  // ── S. After the app is closed and opened ──
  await closeAllEditors();
  await runCmd('conceptLab.open', ['random-variable']); await wait(2_600);
  const s0 = await read();
  await wait(1_500);
  await app.close(); app = null;
  await launch(); await ensureOn(); await wait(2_000);
  s = await read();
  if (s.clIds.length === 1 && !s.activeIsCl) await pressTab({ id: s.clIds[0], ms: 2_600 });
  s = await read();
  check('S1 on Random Variables, the app closed and opened: one Concept Lab tab comes back on Random Variables (its name, trail, address)', atPlace(s0, mod('random-variable')) && atPlace(s, mod('random-variable')), { before: short(s0), after: short(s) });

  // ── X. Turned off and on ──
  await runCmd('conceptLab.open', ['mcmc-watch']); await wait(2_200);
  const offAddr = (await read()).address;
  const xPage = await makeLinkPage('Probe Concept Lab Off', [parseAddr(offAddr) ? offAddr : linkMod]);
  const off = await setToolEnabled(page, TOOL, false); await wait(2_500);
  const x0 = await read();
  const cmdGone = !(await hasCommand('conceptLab.open'));
  check('X1 Concept Lab turned off: no Concept Lab tab, no Concept Lab column, its command gone', off === true && x0.cl.length === 0 && !x0.column && cmdGone, { off, cl: x0.cl, column: x0.column, cmdGone }, { guard: true });
  const offClicked = parseAddr(offAddr) ? await clickLink(xPage, offAddr) : 'no address read';
  await wait(1_500);
  const x1 = await read();
  check(`X2 while off, MCMC Sampling's place address (${offAddr || 'none read'}, read while on) opens nothing: no Concept Lab tab`, !!parseAddr(offAddr) && x1.cl.length === 0, { offAddr, offClicked, cl: x1.cl });
  const on = await setToolEnabled(page, TOOL, true); await wait(4_000);
  await runCmd('conceptLab.open', ['mack-machinery']); await wait(2_600);
  const x2 = await read();
  check('X3 turned on again, conceptLab.open mack-machinery: one Concept Lab tab on Mack 1994: Standard Errors, its trail', on === true && atPlace(x2, mod('mack-machinery')), { on, ...short(x2) });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`); failed.push('the probe stopped');
  if (page) await screenshot(app, page, path.join(shots, 'stopped.png')).catch(() => {});
} finally { await app?.close().catch(() => {}); }

const real = allErrors.filter((e) => !/Ollama|EmbeddingService|ERR_CONNECTION_REFUSED/.test(e));
check('G2 no page errors across the runs', real.length === 0, real.slice(0, 6), { guard: true });
console.log(`\n[probe] page errors: ${real.length}`); for (const e of real.slice(0, 6)) console.log('  ' + e);
console.log(`[probe] shots: ${shots}`);
console.log(`[probe] guards (true before the piece, must stay true): ${guards.join(', ') || 'none'}`);
const total = passed + failed.length;
console.log(`RESULT: ${passed}/${total} passed`);
process.exitCode = failed.length ? 1 : 0;
