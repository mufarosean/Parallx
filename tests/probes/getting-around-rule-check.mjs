// getting-around-rule-check.mjs — the rule every tab follows, checked in the
// real app ("Getting around", docs/MASTER_LIST.md; his picks 1A, 2A, 3A).
//
// Boots the built app hidden on the audit's seeded workspace with every tool
// turned on (and each --ext=<dir> tool folder loaded beside ext/), then walks
// what the app itself says is there, so a new tool is covered without an edit
// here:
//   1. every place of every tool, from the core's place links (each tool's
//      places, by address), each once, then each again;
//   2. every command a tool's manifest contributes whose title (after a
//      "Tool: " prefix) starts with "Open" or "Show" and opens no dialog (no
//      "…"): the ways in to its screens and things;
//   3. the places of tools that came up during 2 (a tool started by a command);
//   4. each place with what it was given (a photo, a chat, a list) whose
//      address the app showed during 1 to 3: a place link, a link in a page,
//      a crumb (up to 80).
// After each step it reads the tabs and the page in front, and reports:
//   BREACH (a)  a tool's places in more than one tab (none was asked for with
//               Open in Its Own Tab or Ctrl+click), or a tab of the tool's own
//               that is not its place tab but shows one of its places (a place
//               opened in a tab of its own through editors.openEditor)
//   BREACH (b)  a tab with no icon (an svg or img in the tab's icon slot)
//   BREACH (c)  a screen with no title: a place, or a tab a tool or the core
//               draws, with no visible kit page header title
//               (.px-page-header__title) with text. Content is not a screen
//               and carries its own title: a file, a canvas page, a web page
//               (the Browser's own about: pages too), a text or code editor,
//               a PDF, a sheet.
//   UNCHECKED   a place whose address did not open (a dead address)
// The last line is `getting-around rule: <n> breaches`; exit 1 when n > 0 or
// anything was unchecked (a walk that found no places or no commands too). Page errors are listed, not counted.
//
// Launch and seed are the audit's (scene.mjs, audit-seed.mjs); the walk is
// read from the app's registries, not from a list kept here.
//
//   node scripts/build.mjs && node tests/probes/getting-around-rule-check.mjs [outDir] [--ext=<dir> ...]
//   (on Linux with no display it runs itself under xvfb-run)
//   npm run check:getting-around
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Linux with no display (the cloud): run again under a virtual one. Windows and a desktop run as they are.
if (process.platform === 'linux' && !process.env.DISPLAY) {
  const r = spawnSync('xvfb-run', ['-a', process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
import { PROJECT_ROOT, launchApp, cmd, cmdNoWait, toolList, setToolEnabled } from './scene.mjs';
import { seedBeforeLaunch, seedAfterLaunch } from './audit-seed.mjs';

const args = process.argv.slice(2);
const extra = args.filter((a) => a.startsWith('--ext=')).map((a) => path.resolve(a.slice(6)));
const outArg = args.find((a) => !a.startsWith('--'));
const root = outArg ? path.resolve(outArg) : path.join(PROJECT_ROOT, 'tests', '.tmp-getting-around-rule');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
// The app loads its tools from <appRoot>/ext: the repo's, and each extra folder beside them.
if (!extra.length) await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction');
else {
  const extDir = path.join(appRoot, 'ext');
  await fs.mkdir(extDir);
  for (const name of await fs.readdir(path.join(PROJECT_ROOT, 'ext'))) await fs.symlink(path.join(PROJECT_ROOT, 'ext', name), path.join(extDir, name), 'junction');
  for (const dir of extra) await fs.symlink(dir, path.join(extDir, `zz-extra-${path.basename(dir)}`), 'junction');
}

const breaches = [];
const unchecked = [];
const seen = new Set();
/** One line per breach, said once (the same tab breaks the same rule at every step). */
const breach = (rule, key, text) => { if (seen.has(`${rule}|${key}`)) return; seen.add(`${rule}|${key}`); breaches.push(`BREACH (${rule}) ${text}`); console.log(`BREACH (${rule}) ${text}`); };

/** Runs in the page: every tab, and the page in front of its group. */
function readTabs() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const svc = window.__parallx_workbench__?._services;
  const editors = svc?.get?.({ id: 'IEditorService' })?.getOpenEditors?.() ?? [];
  const tabs = editors.map((d) => {
    const el = [...document.querySelectorAll('.editor-group .ui-tab')].find((t) => t.dataset.tabId === d.id && !t.classList.contains('ui-tab--leaving') && !t.closest('.editor-pane-container'));
    const icon = el?.querySelector('.ui-tab-icon');
    return { id: d.id, name: d.name, typeId: d.typeId, file: !!d.filePath, active: d.isActive, shown: !!el && vis(el), icon: !!icon && vis(icon) && !!icon.querySelector('svg, img') };
  });
  const act = editors.find((d) => d.isActive);
  const group = act ? document.querySelector(`.editor-group[data-editor-group-id="${act.groupId}"]`) : null;
  const pane = group?.querySelector('.editor-pane-container');
  const inPane = (sel) => [...(pane?.querySelectorAll(sel) ?? [])].filter(vis);
  const title = inPane('.px-page-header__title').map((e) => norm(e.textContent)).find(Boolean) ?? '';
  // Content carries its own title: a canvas page, a web page (the Browser's tab, under its address field,
  // its own about: pages included), a text or code editor, a PDF, a sheet, an image.
  const content = inPane('[data-px-surface="canvas"], webview, iframe, .br-address, .cm-editor, .monaco-editor, .pdfViewer, .pdf-editor-pane, .ws-pane__sheet, .image-editor, .image-viewer, video').length > 0;
  // Addresses with what a place was given (a photo, a chat, a list) that the app shows: place links, page links, crumbs.
  const links = [...document.querySelectorAll('[data-place-address], a[href^="parallx://place/"], [data-address^="parallx://place/"]')]
    .filter(vis).map((e) => e.dataset.placeAddress || e.getAttribute('href') || e.dataset.address || '').filter((a) => /^parallx:\/\/place\/[^?]+\?./.test(a));
  return { tabs, activeId: act?.id ?? null, title, content, links };
}
const placePrefix = (id) => id.slice(0, id.lastIndexOf(':') + 1); // `<toolId>:<typeId>:`

let app; let page; let errors = [];
const wait = (ms) => page.waitForTimeout(ms);
/** Every tool's place addresses, from the core's place links: { tool: [address, …] }. */
const placeAddresses = () => page.evaluate(() => {
  const links = window.__parallx_workbench__?._services?.get?.({ id: 'ILinkResolverService' });
  const contract = (links?.allContracts?.() ?? []).find((c) => c.segment === 'place');
  return Object.fromEntries(Object.entries(contract?.kinds ?? {}).map(([tool, k]) => [tool, [...(k.examples ?? [])]]));
});
const openAddress = (address) => page.evaluate(async (address) => {
  const links = window.__parallx_workbench__?._services?.get?.({ id: 'ILinkResolverService' });
  try { return await links.open(address); } catch (e) { return String(e?.message || e); }
}, address);

/** What each tool with places is: its place tabs' id prefix, its owner, its places' names. */
const placeTools = new Map();

/** The rules over the tabs as they are now; `fresh` the tabs this step opened, `where` what was done. */
function judge(s, where, fresh = new Set()) {
  for (const a of s.links ?? []) found.add(a);
  for (const t of s.tabs) if (t.shown && !t.icon) breach('b', t.id, `the tab "${t.name}" (${t.id}) has no icon (after ${where})`);
  for (const [tool, p] of placeTools) {
    if (!p.prefix) continue;
    const own = s.tabs.filter((t) => t.id.startsWith(p.prefix));
    if (own.length > 1) breach('a', `${tool}:many`, `${tool}: its places are in ${own.length} tabs (${own.map((t) => `"${t.name}"`).join(', ')}) after ${where}, with no Open in Its Own Tab or Ctrl+click`);
    for (const t of s.tabs) {
      if (t.id.startsWith(p.prefix) || !t.id.startsWith(`${p.owner}:`) || t.file) continue;
      if (p.names.has(t.name)) breach('a', t.id, `${tool}: its place "${t.name}" opened in a tab of its own (${t.id}, after ${where}), not in the tool's one tab`);
    }
  }
  const front = s.tabs.find((t) => t.id === s.activeId);
  if (front && (fresh.has(front.id) || [...placeTools.values()].some((p) => p.prefix && front.id.startsWith(p.prefix))) && !front.file && !s.content && !s.title) {
    breach('c', front.id, `the screen "${front.name}" (${front.id}) has no title: no kit page header (after ${where})`);
  }
}

/** The addresses with params the walk has seen on screen, opened after the plain ones. */
const found = new Set();
const opened = new Set();
const notUnchecked = (what) => { unchecked.push(what); console.log(`UNCHECKED ${what}`); };
const toolOf = (address) => (/^parallx:\/\/place\/([^/?#]+)/.exec(address) ?? [])[1];

/** Open one place by its address and hold the tabs to the rule. */
async function visit(address, where, report = true) {
  const p = placeTools.get(toolOf(address)) ?? { prefix: '', owner: '', names: new Set() };
  placeTools.set(toolOf(address), p);
  await page.keyboard.press('Escape');
  const before = new Set((await page.evaluate(readTabs)).tabs.map((t) => t.id));
  const ok = await openAddress(address);
  await wait(1_400);
  const s = await page.evaluate(readTabs);
  opened.add(address);
  if (ok !== true || !s.activeId) { if (report) notUnchecked(`${address}: did not open (${ok})`); return; }
  if (!p.prefix) { p.prefix = placePrefix(s.activeId); p.owner = s.activeId.split(':')[0]; }
  const front = s.tabs.find((t) => t.id === s.activeId);
  if (front && s.activeId.startsWith(p.prefix)) p.names.add(front.name);
  judge(s, where, new Set(s.tabs.map((t) => t.id).filter((id) => !before.has(id))));
}

async function walkPlaces(only) {
  const all = await placeAddresses();
  let walked = 0;
  for (const [tool, addresses] of Object.entries(all)) {
    if (only && !only(tool)) continue;
    for (const round of [1, 2]) for (const address of addresses) await visit(address, `opening ${address}${round === 2 ? ' again' : ''}`, round === 1);
    const p = placeTools.get(tool) ?? { prefix: '' };
    console.log(`[places] ${tool}: ${addresses.length} places, tab ${p.prefix || '(none)'}`);
    walked += 1;
  }
  return walked;
}

/** The commands tools contribute that open a screen or a thing: "Open …"/"Show …", no dialog. */
const openCommands = () => page.evaluate(() => {
  const reg = window.__parallx_workbench__?._services?.get?.({ id: 'IToolRegistryService' });
  const en = window.__parallx_workbench__?._services?.get?.({ id: 'IToolEnablementService' });
  const out = [];
  for (const t of reg?.getAll?.() ?? []) {
    const m = (t.description ?? t).manifest ?? (t.description ?? t);
    if (en && !en.isEnabled(m.id)) continue;
    for (const c of m.contributes?.commands ?? []) {
      const title = String(c.title ?? '').replace(/^[^:]+:\s*/, ''); // a built-in's "Dashboard: Open"
      if (/^(Open|Show)\b/.test(title) && !/(…|\.\.\.)\s*$/.test(title)) out.push({ tool: m.id, id: c.id, title: c.title });
    }
  }
  return out;
});

try {
  const seedPre = await seedBeforeLaunch(ws);
  ({ app, page, errors } = await launchApp(appRoot));
  for (const t of await toolList(page)) if (!t.enabled) await setToolEnabled(page, t.id, true);
  await wait(3_000);
  await seedAfterLaunch(page, seedPre);
  judge(await page.evaluate(readTabs), 'the seed');
  // The walk starts from no tabs, so every tab after is one a step opened.
  for (let i = 0; i < 60 && (await page.evaluate(readTabs)).tabs.length; i++) { await cmd(page, 'workbench.action.closeActiveEditor'); await wait(120); }

  const tools = await walkPlaces();
  const commands = await openCommands();
  for (const c of commands) {
    await page.keyboard.press('Escape');
    const before = new Set((await page.evaluate(readTabs)).tabs.map((t) => t.id));
    await cmdNoWait(page, c.id);
    await wait(1_600);
    // A popover, a quick pick or an input box the command opened over the page closes; the tabs stay.
    await page.keyboard.press('Escape'); await wait(150); await page.keyboard.press('Escape'); await wait(300);
    const s = await page.evaluate(readTabs);
    judge(s, `${c.id} ("${c.title}")`, new Set(s.tabs.map((t) => t.id).filter((id) => !before.has(id))));
  }
  const known = new Set(placeTools.keys());
  const later = await walkPlaces((tool) => !known.has(tool));
  // The places with what they were given (a photo, a chat, a plan) that the walk saw links to, each once.
  let withParams = 0;
  for (const address of [...found]) {
    if (opened.has(address) || withParams >= 80) continue;
    withParams += 1;
    await visit(address, `opening ${address} (a link the app showed)`);
  }
  console.log(`[walk] ${tools + later} tools with places, ${[...placeTools.values()].reduce((n, p) => n + p.names.size, 0)} place names seen, ${withParams} places with what they were given, ${commands.length} commands run`);
  // A walk that found nothing checked nothing: that is not a pass.
  if (!tools) notUnchecked('no tool\'s places were found (the core\'s place links)');
  if (!commands.length) notUnchecked('no tool\'s Open or Show command was found (the tool registry)');
} finally {
  await app?.close().catch(() => {});
}
if (errors.length) console.log(`[page errors] ${errors.length}\n${errors.slice(0, 8).map((e) => `  ${e}`).join('\n')}`);
console.log(`getting-around rule: ${breaches.length} breaches${unchecked.length ? ` (${unchecked.length} not checked)` : ''}`);
process.exitCode = breaches.length || unchecked.length ? 1 : 0;
