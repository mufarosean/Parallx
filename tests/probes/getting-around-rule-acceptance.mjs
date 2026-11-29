// getting-around-rule-acceptance.mjs — @acceptance for "Getting around",
// piece 12, the last (docs/MASTER_LIST.md, "Getting around: one way to move in
// every tool", "The order of work" item 12; his picks 1A, 2A, 3A and the rules
// every tab follows): "The authoring guide rewritten for the point, and a check
// that fails when a tool opens a place in a tab of its own or a tab has no icon
// or a screen has no title."
//
// Written from the request before the build, by a verifier who is not the
// builder. The builder does not edit this file. Every line not marked [guard]
// failed on the app as it was when it was written (dev at 848de9ad); the lines
// marked [guard] passed then and must keep passing.
//
// The builder's calls, tested as the spec:
//   The check: tests/probes/getting-around-rule-check.mjs, run (after
//   node scripts/build.mjs) as `node tests/probes/getting-around-rule-check.mjs
//   [outDir] [--ext=<dir> ...]` under a display, and as `npm run
//   check:getting-around`. It boots the built app hidden on a seeded workspace
//   with every tool on, plus each --ext folder (parallx-manifest.json + main.js)
//   loaded beside the tools in ext/; it walks every tool's places (read from the
//   running app) and the tools' things and screens, and prints one line per
//   breach starting `BREACH (a)` (a tool's places in more than one tab without
//   Open in Its Own Tab or Ctrl+click, a screen opened in a tab of its own
//   through editors.openEditor among them), `BREACH (b)` (a tab with no icon) or
//   `BREACH (c)` (a screen, a place or a thing a tool draws, with no visible
//   kit page header title with text); its last line is
//   `getting-around rule: <n> breaches`; exit 0 when n = 0, else 1.
//   The guide: docs/PARALLX_EXTENSION_AUTHORING_FOR_AI.md, §8 "Templates" holds
//   T3 (a heading `### T3…`), a complete tool with places: a ```json block after
//   a line naming parallx-manifest.json and a ```js block after a line naming
//   main.js. Filled in by replacing only the placeholders §8 lists at its top
//   (<PUBLISHER>, <NAME>, <EXT_ID> = <publisher>.<name>, <DISPLAY>,
//   <DESCRIPTION>) and saved as a folder, it loads as a working tool that
//   follows the rule.
//
// What it holds the piece to (each a line below):
//   N. `npm run check:getting-around` runs the check.
//   C. The check, with nothing added: exit 0, no BREACH line, last line
//      `getting-around rule: 0 breaches` (the app after pieces 1-11 follows
//      the rule).
//   E. T3 is extracted from the guide's own text by this probe (never a copy
//      written here), filled with the five placeholders, saved in a scratch
//      folder: no placeholder left, the manifest parses and is a tool [guard:
//      the extraction works on T3 as it was]; it registers places and opens no
//      screen with editors.openEditor.
//   K. The check with --ext=<that folder>: exit 0, 0 breaches.
//   T. Independently of the check, in the real app with that tool loaded: it
//      runs and registers places (no page error from it [guard]); each place opened from its address: ONE tab
//      for its places, named for the place, with an icon, the trail in the bar
//      under the tabs (the tool, then the place), the kit page header title,
//      the keys on that title; its commands and its column (when it has them),
//      twice: still one tab; Open in Its Own Tab: a second tab (allowed), both
//      with icon and title; closed and opened (in light): the tab comes back on
//      its place; turned off: its tab goes.
//   M. Mutants, scratch tools written by this probe (not the builder's), run
//      through the check with --ext: (a1) a tool with places whose command and
//      column row open its Stats screen in a tab of its own through
//      editors.openEditor; (a2) one whose plain command and column row open a
//      second place tab (places.open with newTab, no Ctrl, no menu); (b) one
//      whose thing (a note, its own tab by the rule) has no icon (it has no
//      column, since a tab that brings no icon takes its tool's column icon;
//      its home place has a button to the note); (c) one
//      whose place draws no kit page header. Each is named in a BREACH line of
//      its own kind, in no line of another kind; the template's tool in none;
//      every BREACH line names one of them; the count line matches the lines;
//      one mutant alone makes the check exit 1. The mutants are first seen in
//      the app to be what they say [guards].
//   G. The guide as text (few, and weak evidence next to E/K/T): §4.3b
//      documents api.places.register and the fields the eleven pieces use
//      [guard]; §2's table sends a tool with screens to T3, named for places;
//      no code block opens a tool's main screen in a tab of its own
//      (openEditor with instanceId 'main', as §5.8 and T3 do now); §9's
//      checklist names one tab for a tool's places, a tab with an icon, the
//      kit's page header on every screen, and no keys of its own for
//      Alt+Left/Right.
// Screenshots (shots/) of the template's place in dark and light, and of each
// mutant, are for a person to look at, not judged here.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/getting-around-rule-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmd, screenshot, toolList, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'tests', '.tmp-getting-around-rule');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'); const ws = path.join(root, 'workspace'); const shots = path.join(root, 'shots'); const exts = path.join(root, 'exts');
for (const d of [path.join(appRoot, 'data', 'extensions'), path.join(ws, '.parallx'), shots, exts]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
try { await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }

let passed = 0; const failed = []; const guards = [];
const check = (name, ok, got, { guard = false } = {}) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${guard ? '[guard] ' : ''}${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
  if (guard) guards.push(name.split(' ')[0]);
  if (ok) passed += 1; else failed.push(name);
};

const GUIDE = path.join(PROJECT_ROOT, 'docs', 'PARALLX_EXTENSION_AUTHORING_FOR_AI.md');
const CHECK = path.join(PROJECT_ROOT, 'tests', 'probes', 'getting-around-rule-check.mjs');
const guide = await fs.readFile(GUIDE, 'utf8');

// ── The guide's text ─────────────────────────────────────────────────────
/** From the heading matching `re` to the next heading of the same level or higher. */
function section(md, re, level) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => re.test(l));
  if (start < 0) return '';
  const stop = new RegExp(`^#{1,${level}} `);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) if (stop.test(lines[i])) { end = i; break; }
  return lines.slice(start, end).join('\n');
}
/** The fenced blocks of a text: { lang, body, before } (before: the last non-empty line ahead of the fence). */
function blocks(text) {
  const out = [];
  const re = /^```([a-z]*)[ \t]*\n([\s\S]*?)\n```[ \t]*$/gm;
  let m;
  while ((m = re.exec(text))) {
    const ahead = text.slice(0, m.index).split('\n').map((l) => l.trim()).filter(Boolean);
    out.push({ lang: m[1], body: m[2], before: ahead[ahead.length - 1] ?? '' });
  }
  return out;
}

// ── N. The npm script ──
const pkg = JSON.parse(await fs.readFile(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
const script = pkg.scripts?.['check:getting-around'] ?? null;
const checkExists = fsSync.existsSync(CHECK);
check('N1 `npm run check:getting-around` exists and runs tests/probes/getting-around-rule-check.mjs, and that file is there', !!script && /tests\/probes\/getting-around-rule-check\.mjs/.test(script) && checkExists, { script, checkExists });

// ── G. The guide as text ──
const s43b = section(guide, /^### 4\.3b\b/, 3);
const fields = {
  register: /api\.places\.register\(/.test(s43b), formerTabs: /formerTabs/.test(s43b), titleOf: /titleOf/.test(s43b), trailOf: /trailOf/.test(s43b),
  stepOpen: /\bopen:\s*\(/.test(s43b), saveViewState: /saveViewState/.test(s43b), restoreViewState: /restoreViewState/.test(s43b),
  setTitle: /places\.setTitle\(/.test(s43b), setTrail: /places\.setTrail\(/.test(s43b), markCurrent: /ui\.markCurrent\(/.test(s43b),
  bindPlaceLinkMenuFalse: /ui\.bindPlaceLink\([^\n]*menu:\s*false/.test(s43b),
};
check('G1 §4.3b documents api.places.register and formerTabs, titleOf, trailOf, a step with open, saveViewState/restoreViewState, places.setTitle, places.setTrail, ui.markCurrent, ui.bindPlaceLink with menu: false', Object.values(fields).every(Boolean), fields, { guard: true });

const s2 = section(guide, /^## 2\. /, 2);
const s8 = section(guide, /^## 8\. /, 2);
const t3 = section(s8, /^### T3\b/, 3);
const t3Heading = t3.split('\n')[0] ?? '';
const s2Row = s2.split('\n').find((l) => /^\|/.test(l) && /\bT3\b/.test(l)) ?? '';
check('G2 the guide sends a tool with screens to places: §2\'s table row for T3 and T3\'s heading both name places', /place/i.test(s2Row) && /place/i.test(t3Heading), { s2Row, t3Heading });

const mainScreenBlocks = blocks(guide).filter((b) => /editors\.openEditor\(/.test(b.body) && /instanceId:\s*['"]main['"]/.test(b.body)).map((b) => b.before);
check('G3 no code block in the guide opens a tool\'s main screen in a tab of its own (editors.openEditor with instanceId \'main\', as §5.8 and T3 did)', mainScreenBlocks.length === 0, { blocksAfter: mainScreenBlocks });

const s9 = section(guide, /^## 9\. /, 2);
const items = s9.split('\n').filter((l) => /^\s*- \[ \]/.test(l));
const want = {
  oneTab: items.some((l) => /place/i.test(l) && /one tab/i.test(l)),
  tabIcon: items.some((l) => /\btab/i.test(l) && /icon/i.test(l)),
  pageHeader: items.some((l) => /(page header|createPageHeader)/i.test(l) && /(every|each) (screen|place)/i.test(l)),
  altArrows: items.some((l) => /Alt\+(Left|←)/i.test(l) && /(Right|→)/.test(l)),
};
check('G4 §9\'s checklist names the rule: one tab for a tool\'s places, a tab with an icon, the kit\'s page header on every screen, Alt+Left/Right not taken', Object.values(want).every(Boolean), want);

// ── E. T3 from the guide, filled in ──
const FILL = { '<EXT_ID>': 'probe.zqtemplate', '<PUBLISHER>': 'probe', '<NAME>': 'zqtemplate', '<DISPLAY>': 'Zqtemplate Probe', '<DESCRIPTION>': 'A tool built from the guide\'s template T3 by the acceptance probe.' };
const topOf8 = s8.split('\n').slice(0, 6).join('\n');
const fill = (t) => Object.entries(FILL).reduce((acc, [k, v]) => acc.split(k).join(v), t);
const t3Blocks = blocks(t3);
const manBlock = t3Blocks.find((b) => b.lang === 'json' && /parallx-manifest\.json/.test(b.before));
const mainBlock = t3Blocks.find((b) => (b.lang === 'js' || b.lang === 'javascript') && /main\.js/.test(b.before));
const T3DIR = path.join(exts, 'zqtemplate');
let t3Manifest = null; let t3Main = null; let e1 = {};
if (manBlock && mainBlock) {
  const manText = fill(manBlock.body); t3Main = fill(mainBlock.body);
  const left = [...new Set([...(manText + t3Main).matchAll(/<[A-Z][A-Z_]+>/g)].map((m) => m[0]))];
  try { t3Manifest = JSON.parse(manText); } catch (err) { e1.parse = String(err.message); }
  await fs.mkdir(T3DIR, { recursive: true });
  await fs.writeFile(path.join(T3DIR, 'parallx-manifest.json'), manText);
  await fs.writeFile(path.join(T3DIR, 'main.js'), t3Main);
  e1 = { ...e1, left, id: t3Manifest?.id, main: t3Manifest?.main };
}
const placeholdersListed = Object.keys(FILL).every((k) => topOf8.includes(k));
check('E1 §8 lists the five placeholders; T3 has a parallx-manifest.json json block and a main.js js block; filled, no placeholder left, the manifest parses with id probe.zqtemplate and main main.js', placeholdersListed && !!manBlock && !!mainBlock && !!t3Manifest && e1.left?.length === 0 && t3Manifest.id === FILL['<EXT_ID>'] && t3Manifest.main === 'main.js', { placeholdersListed, manifest: !!manBlock, main: !!mainBlock, ...e1 }, { guard: true });
check('E2 the filled T3 is a tool with places: its main.js registers them (api.places.register) and opens no screen with editors.openEditor', !!t3Main && /api\.places\.register\(/.test(t3Main) && !/editors\.openEditor\(/.test(t3Main), { register: !!t3Main && /api\.places\.register\(/.test(t3Main), openEditor: !!t3Main && /editors\.openEditor\(/.test(t3Main) });

// ── M. The mutants ──
const page$ = (title) => `const r = document.createElement('div'); api.ui.createPageHeader(r, { title: ${JSON.stringify(title)} }); const p = document.createElement('p'); p.textContent = 'A screen of a scratch tool.'; r.appendChild(p); container.appendChild(r);`;
/** A scratch tool: manifest + main.js, a column (activity bar container and view) whose rows run its commands. */
async function writeMutant(token, display, { commands, editors = [], body, column = true }) {
  const id = `probe.${token}`;
  const dir = path.join(exts, token);
  await fs.mkdir(dir, { recursive: true });
  const manifest = {
    manifestVersion: 1, id, name: display, version: '0.1.0', publisher: 'probe', description: `A scratch tool of the getting-around acceptance probe (${token}).`,
    main: 'main.js', activationEvents: ['onStartupFinished'], engines: { parallx: '^0.1.0' },
    contributes: {
      commands: commands.map((c) => ({ id: `${id}.${c.id}`, title: c.title, category: display })),
      ...(column ? {
        viewContainers: [{ id: `${token}-container`, title: display, icon: 'wallet', location: 'sidebar' }],
        views: [{ id: `${id}.column`, name: display, defaultContainerId: `${token}-container` }],
      } : {}),
      ...(editors.length ? { editors: editors.map((e) => ({ typeId: `${id}.${e}`, displayName: display })) } : {}),
    },
  };
  const main = `// A scratch tool of tests/probes/getting-around-rule-acceptance.mjs: ${token}.
export async function activate(api, context) {
  const ID = ${JSON.stringify(id)};
  const PL = ${JSON.stringify(token)};
${body}
  const ROWS = ${JSON.stringify(commands.map((c) => ({ id: c.id, label: c.row })))};
  if (${column}) context.subscriptions.push(api.views.registerViewProvider(ID + '.column', {
    createView(container) {
      container.innerHTML = '';
      for (const row of ROWS) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = row.label; b.className = 'zq-row';
        b.addEventListener('click', () => { void api.commands.executeCommand(ID + '.' + row.id); });
        container.appendChild(b);
      }
      return { dispose() { container.innerHTML = ''; } };
    },
  }));
}
export async function deactivate() {}
`;
  await fs.writeFile(path.join(dir, 'parallx-manifest.json'), JSON.stringify(manifest, null, 2));
  await fs.writeFile(path.join(dir, 'main.js'), main);
  return { token, id, dir, display };
}
const placesOf = (token, display, extra = '', after = '') => `
  context.subscriptions.push(api.places.register({
    id: PL, title: ${JSON.stringify(display)}, icon: 'wallet',
    places: [{ id: 'home', title: ${JSON.stringify(`${display.split(' ')[0]} Home`)} }, { id: 'stats', title: ${JSON.stringify(`${display.split(' ')[0]} Stats`)} }],
    createView(container, host) {
      return {
        show(loc) {
          container.innerHTML = '';
          ${extra || `${page$('__TITLE__')}`.replace('"__TITLE__"', `(loc.place === 'stats' ? ${JSON.stringify(`${display.split(' ')[0]} Stats`)} : ${JSON.stringify(`${display.split(' ')[0]} Home`)})`)}
          ${after}
        },
        dispose() { container.innerHTML = ''; },
      };
    },
  }));
  context.subscriptions.push(api.commands.registerCommand(ID + '.open', () => api.places.open({ tool: PL, place: 'home' })));`;

const MUT = {};
MUT.a1 = await writeMutant('zqmuta', 'Zqmuta Probe', {
  commands: [{ id: 'open', title: 'Open Zqmuta Probe', row: 'Zqmuta Home' }, { id: 'openStats', title: 'Open Zqmuta Stats', row: 'Zqmuta Stats' }],
  editors: ['stats'],
  body: `${placesOf('zqmuta', 'Zqmuta Probe')}
  // The breach: its Stats screen (also one of its places) in a tab of its own, through editors.openEditor.
  context.subscriptions.push(api.editors.registerEditorProvider(ID + '.stats', { icon: 'wallet', createEditorPane(container) { container.innerHTML = ''; ${page$('Zqmuta Stats')} return { dispose() { container.innerHTML = ''; } }; } }));
  context.subscriptions.push(api.commands.registerCommand(ID + '.openStats', () => api.editors.openEditor({ typeId: ID + '.stats', title: 'Zqmuta Stats', icon: 'wallet', instanceId: 'stats' })));`,
});
MUT.a2 = await writeMutant('zqmutn', 'Zqmutn Probe', {
  commands: [{ id: 'open', title: 'Open Zqmutn Probe', row: 'Zqmutn Home' }, { id: 'openStats', title: 'Open Zqmutn Stats', row: 'Zqmutn Stats' }],
  body: `${placesOf('zqmutn', 'Zqmutn Probe')}
  // The breach: a plain command (and its plain column row) opens a second place tab: no Ctrl, no Open in Its Own Tab.
  context.subscriptions.push(api.commands.registerCommand(ID + '.openStats', () => api.places.open({ tool: PL, place: 'stats' }, { newTab: true })));`,
});
MUT.b = await writeMutant('zqmutb', 'Zqmutb Probe', {
  commands: [{ id: 'open', title: 'Open Zqmutb Probe', row: 'Zqmutb Home' }, { id: 'openNote', title: 'Open Zqmutb Note', row: 'Zqmutb Note' }],
  editors: ['note'],
  // No column: a tool's tabs that bring no icon take its column's (src/editor/toolTabIcons.ts), so this tool has none; its home page has a button to the note.
  column: false,
  body: `${placesOf('zqmutb', 'Zqmutb Probe', '', `if (loc.place === 'home') { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Open Zqmutb Note'; b.addEventListener('click', () => { void api.commands.executeCommand(ID + '.openNote'); }); container.firstChild.appendChild(b); }`)}
  // A thing (a note) in a tab of its own, as the rule allows, with its trail and its kit title. The breach: no icon (none given, its type has none).
  context.subscriptions.push(api.editors.registerEditorProvider(ID + '.note', { createEditorPane(container, input) { container.innerHTML = ''; ${page$('Zqmutb Note')} try { api.places.setTrail(input.id, [{ label: 'Zqmutb Home', location: { place: 'home' } }, { label: 'Zqmutb Note' }]); } catch {} return { dispose() { container.innerHTML = ''; } }; } }));
  context.subscriptions.push(api.commands.registerCommand(ID + '.openNote', () => api.editors.openEditor({ typeId: ID + '.note', title: 'Zqmutb Note', instanceId: 'note-1' })));`,
});
MUT.c = await writeMutant('zqmutc', 'Zqmutc Probe', {
  commands: [{ id: 'open', title: 'Open Zqmutc Probe', row: 'Zqmutc Home' }, { id: 'openStats', title: 'Open Zqmutc Stats', row: 'Zqmutc Stats' }],
  body: `${placesOf('zqmutc', 'Zqmutc Probe', `const r = document.createElement('div');
          if (loc.place === 'stats') { const p = document.createElement('p'); p.textContent = 'Zqmutc Stats: a place with no page header.'; r.appendChild(p); }
          else { api.ui.createPageHeader(r, { title: 'Zqmutc Home' }); }
          container.appendChild(r);`)}
  // The breach: its Stats place draws no kit page header (no title).
  context.subscriptions.push(api.commands.registerCommand(ID + '.openStats', () => api.places.open({ tool: PL, place: 'stats' })));`,
});

// ── Runs of the check ──
/** Runs the builder's check; one app at a time, so never while this probe's own app is open. */
function runCheck(name, extDirs) {
  const out = path.join(root, `check-${name}`);
  if (!checkExists) return Promise.resolve({ code: null, lines: [], last: '', breaches: [], note: 'no check file' });
  const args = [CHECK, out, ...extDirs.map((d) => `--ext=${d}`)];
  const [bin, argv] = process.platform === 'linux' && !process.env.DISPLAY ? ['xvfb-run', ['-a', 'node', ...args]] : ['node', args];
  return new Promise((resolve) => {
    const child = spawn(bin, argv, { cwd: PROJECT_ROOT, env: process.env });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 40 * 60_000);
    child.on('close', async (code) => {
      clearTimeout(timer);
      await fs.mkdir(out, { recursive: true }).catch(() => {});
      await fs.writeFile(path.join(root, `check-${name}.log`), `${stdout}\n--- stderr ---\n${stderr}`).catch(() => {});
      const lines = stdout.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
      const breaches = lines.filter((l) => /^BREACH \([abc]\)/.test(l));
      console.log(`[check ${name}] exit ${code}; ${breaches.length} BREACH lines; last line: ${JSON.stringify(lines[lines.length - 1] ?? '')}`);
      for (const b of breaches.slice(0, 12)) console.log(`  ${b.slice(0, 240)}`);
      resolve({ code, lines, last: lines[lines.length - 1] ?? '', breaches, stderr: stderr.slice(-600) });
    });
  });
}
const countOf = (last) => { const m = /^getting-around rule: (\d+) breach(es)?$/.exec(last.trim()); return m ? Number(m[1]) : null; };
const names = (line, token) => line.toLowerCase().replace(/[^a-z0-9]/g, '').includes(token);

// C. Nothing added.
const r0 = await runCheck('plain', []);
check('C1 the check on the app as it is, nothing added: exit 0, no BREACH line, last line "getting-around rule: 0 breaches"', r0.code === 0 && r0.breaches.length === 0 && r0.last.trim() === 'getting-around rule: 0 breaches', { code: r0.code, breaches: r0.breaches.slice(0, 8), last: r0.last, note: r0.note, stderr: r0.stderr });

// K. The template's tool beside them.
const rT = manBlock && mainBlock ? await runCheck('template', [T3DIR]) : { code: null, breaches: [], last: '', note: 'no template' };
check('K1 the check with --ext=<the filled T3>: exit 0, no BREACH line, "getting-around rule: 0 breaches"', rT.code === 0 && rT.breaches.length === 0 && rT.last.trim() === 'getting-around rule: 0 breaches', { code: rT.code, breaches: rT.breaches.slice(0, 8), last: rT.last, note: rT.note });

// M. All four mutants and the template together, then one mutant alone.
const all = [MUT.a1, MUT.a2, MUT.b, MUT.c];
const rM = await runCheck('mutants', [...all.map((m) => m.dir), ...(manBlock && mainBlock ? [T3DIR] : [])]);
const kindsNaming = (token) => [...new Set(rM.breaches.filter((l) => names(l, token)).map((l) => l.slice(8, 9)))];
check('M1 with the four mutants (and the template) beside the tools: exit 1, the count line matches the BREACH lines, every BREACH line names one of the mutants', rM.code === 1 && countOf(rM.last) === rM.breaches.length && rM.breaches.length >= 4 && rM.breaches.every((l) => all.some((m) => names(l, m.token))), { code: rM.code, last: rM.last, n: rM.breaches.length, notNamingAMutant: rM.breaches.filter((l) => !all.some((m) => names(l, m.token))).slice(0, 6), note: rM.note });
const want$ = { a1: 'a', a2: 'a', b: 'b', c: 'c' };
const what = { a1: 'Stats opened through editors.openEditor in a tab of its own', a2: 'a second place tab from a plain command and row', b: 'a thing\'s tab with no icon', c: 'a place with no kit page header' };
for (const k of ['a1', 'a2', 'b', 'c']) {
  const got = kindsNaming(all.find((m) => m === MUT[k]).token);
  check(`M2${k} mutant ${k} (${MUT[k].token}: ${what[k]}) is named in a BREACH (${want$[k]}) line`, got.includes(want$[k]), { kindsNamingIt: got });
  check(`M3${k} mutant ${k} (${MUT[k].token}) is named in no BREACH line of another kind`, rM.breaches.length > 0 && got.every((x) => x === want$[k]), { kindsNamingIt: got });
}
check('M4 the template\'s tool (zqtemplate) is named in no BREACH line beside the mutants', rM.code === 1 && rM.breaches.length > 0 && !rM.breaches.some((l) => names(l, 'zqtemplate')), { naming: rM.breaches.filter((l) => names(l, 'zqtemplate')).slice(0, 4) });
const rC = await runCheck('mutant-c', [MUT.c.dir]);
check('M5 mutant c alone: exit 1, a BREACH (c) line naming it, "getting-around rule: <n> breaches" with n the number of BREACH lines', rC.code === 1 && rC.breaches.some((l) => l.startsWith('BREACH (c)') && names(l, 'zqmutc')) && countOf(rC.last) === rC.breaches.length && rC.breaches.length >= 1, { code: rC.code, breaches: rC.breaches.slice(0, 6), last: rC.last, note: rC.note });

// ── T. The template's tool and the mutants in the real app, read by this probe ──
for (const m of [...all.map((x) => x.dir), ...(manBlock && mainBlock ? [T3DIR] : [])]) await fs.cp(m, path.join(appRoot, 'data', 'extensions', path.basename(m)), { recursive: true });

let app; let page; let errors = [];
const wait = (ms) => page.waitForTimeout(ms);
async function launch() {
  ({ app, page, errors } = await launchApp(appRoot));
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 }).catch(() => {});
  await wait(1_500);
}
/** The tabs, the trail of the group in front, the page in front and the focus, for one tool (`prefix` = its id). */
const read = (prefix) => page.evaluate((prefix) => {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const norm = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const tabs = [...document.querySelectorAll('.editor-group .ui-tab')].filter((t) => !t.classList.contains('ui-tab--leaving') && vis(t) && !t.closest('.editor-pane-container')).map((t) => {
    const icon = t.querySelector('.ui-tab-icon');
    return { id: t.dataset.tabId ?? '', label: norm(t.querySelector('.ui-tab-label')?.textContent), active: t.classList.contains('ui-tab--active'), icon: !!icon && vis(icon) && !!icon.querySelector('svg, img'), group: t.closest('.editor-group')?.getAttribute('data-editor-group-id') ?? null };
  });
  const act = tabs.find((t) => t.active && document.querySelector(`.editor-group[data-editor-group-id="${t.group}"]`)?.contains(document.activeElement)) ?? tabs.find((t) => t.active) ?? null;
  const group = act ? document.querySelector(`.editor-group[data-editor-group-id="${act.group}"]`) : null;
  const ribbon = group?.querySelector('.editor-ribbon');
  const crumbs = ribbon && vis(ribbon) ? [...ribbon.querySelectorAll('.parallx-breadcrumb-item')].filter(vis).map((c) => ({ label: norm((c.querySelector('.breadcrumb-label, [class*="label"]') ?? c).textContent), icon: !!c.querySelector('svg, img'), address: c.dataset.address ?? '' })) : [];
  const panes = group?.querySelector('.editor-pane-container');
  const titles = [...(panes?.querySelectorAll('.px-page-header__title') ?? [])].filter(vis).map((e) => norm(e.textContent)).filter(Boolean);
  const ae = document.activeElement;
  const mine = tabs.filter((t) => t.id.startsWith(`${prefix}:`));
  return {
    mine, all: tabs.map((t) => t.label), active: act?.label ?? null, activeId: act?.id ?? null, activeIcon: act?.icon ?? false, activeMine: !!act && act.id.startsWith(`${prefix}:`),
    crumbs, title: titles[0] ?? null, focusOnTitle: !!ae && /\bpx-page-header__title\b/.test(String(ae.className ?? '')) && !!panes?.contains(ae) && norm(ae.textContent) === (titles[0] ?? '#'),
  };
}, prefix);
const short = (s) => ({ mine: s.mine.map((t) => `${t.label}${t.icon ? '' : ' (no icon)'}`), active: s.active, activeMine: s.activeMine, crumbs: s.crumbs.map((c) => c.label), title: s.title, focusOnTitle: s.focusOnTitle });
/** The places a tool registered (read from the app's links: the core's one `place` contract, a kind per tool). */
const placeKinds = () => page.evaluate(async () => {
  const links = window.__parallx_workbench__?._services?.get?.({ id: 'ILinkResolverService' });
  const c = (links?.allContracts?.() ?? []).find((x) => x.segment === 'place');
  const out = {};
  for (const [kind, k] of Object.entries(c?.kinds ?? {})) {
    const places = [];
    for (const ex of k.examples ?? []) {
      const meta = await links.resolveMetadata(ex).catch(() => null);
      places.push({ address: ex, place: /^parallx:\/\/place\/[^/]+\/([^?#]*)/.exec(ex)?.[1] ?? '', meta: meta?.title ?? null });
    }
    out[kind] = { description: k.description ?? '', places };
  }
  return out;
});
const openLink = (address) => page.evaluate((a) => window.__parallx_workbench__._services.get({ id: 'ILinkResolverService' }).open(a), address);
const parseAddr = (a) => { const m = /^parallx:\/\/place\/([^/?#]+)\/([^?#]*)/i.exec(String(a ?? '')); return m ? { tool: decodeURIComponent(m[1]), place: decodeURIComponent(m[2]) } : null; };
async function closeAllEditors() {
  for (let i = 0; i < 40 && (await read('#')).all.length > 0; i++) { await cmd(page, 'workbench.action.closeActiveEditor'); await wait(250); }
  await page.keyboard.press('Escape').catch(() => {}); await wait(400);
}
const clickAt = async (at, { right = false, ms = 1_800 } = {}) => { if (!at) return false; await page.mouse.click(at.x, at.y, { button: right ? 'right' : 'left' }); await wait(ms); return true; };
const tabAt = (id) => page.evaluate((id) => { const t = [...document.querySelectorAll('.editor-group .ui-tab')].filter((x) => x.getClientRects().length && x.dataset.tabId === id).pop(); if (!t) return null; const r = (t.querySelector('.ui-tab-label') ?? t).getBoundingClientRect(); return { x: r.x + Math.min(20, r.width / 2), y: r.y + r.height / 2 }; }, id);
async function pickMenuItem(text, ms = 2_000) {
  const at = await page.evaluate((text) => { const r = [...document.querySelectorAll('.context-menu .context-menu-item')].filter((x) => x.getClientRects().length).find((x) => ((x.querySelector('.context-menu-item-label')?.textContent ?? x.textContent ?? '').trim()) === text); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, text);
  if (!at) { await page.keyboard.press('Escape'); await wait(300); return false; }
  await page.mouse.click(at.x, at.y); await wait(ms); return true;
}
/** Press a tool's column (its activity bar item), then return the centres of the buttons in its views. */
async function columnRows(manifest) {
  const container = manifest?.contributes?.viewContainers?.[0]?.id;
  const viewIds = (manifest?.contributes?.views ?? []).map((v) => v.id);
  if (!container || !viewIds.length) return null;
  const item = await page.evaluate((c) => { const e = [...document.querySelectorAll('[data-icon-id]')].find((x) => x.dataset.iconId === c && x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, container);
  const isOpen = await page.evaluate((ids) => ids.some((id) => [...document.querySelectorAll(`[data-view-id="${CSS.escape(id)}"]`)].some((e) => e.getClientRects().length && e.querySelector('button, [role="button"], a'))), viewIds);
  if (!isOpen) await clickAt(item, { ms: 1_500 });
  return page.evaluate((ids) => {
    const seen = new Set(); const out = [];
    for (const id of ids) for (const w of document.querySelectorAll(`[data-view-id="${CSS.escape(id)}"]`)) for (const b of w.querySelectorAll('button, [role="button"], a[href]')) {
      if (seen.has(b) || !b.getClientRects().length || b.closest('.pane-header, .view-pane-header, [class*="header"]')) continue; seen.add(b);
      const r = b.getBoundingClientRect(); out.push({ label: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 40), x: r.x + r.width / 2, y: r.y + r.height / 2 });
    }
    return out;
  }, viewIds);
}
/** One tab for the tool, in front, named for the place, with an icon, the trail (tool first, this place last), the kit title with the keys on it. */
function atPlace(s, kind, p, { focus = true, many = false } = {}) {
  const a = parseAddr(s.crumbs[s.crumbs.length - 1]?.address);
  const placeTitle = (p.meta ?? '').includes(': ') ? p.meta.slice(p.meta.indexOf(': ') + 2) : null;
  const toolTitle = (p.meta ?? '').includes(': ') ? p.meta.slice(0, p.meta.indexOf(': ')) : null;
  const res = {
    oneTab: many ? s.mine.length >= 1 : s.mine.length === 1, front: s.activeMine, named: !!placeTitle && s.active === placeTitle, icon: s.activeIcon,
    trail: s.crumbs.length >= 1 && s.crumbs[0].label === toolTitle && ((a?.tool === kind && a?.place === p.place) || (s.crumbs.length === 1 && s.crumbs[0].label === toolTitle)),
    title: !!s.title, keys: !focus || s.focusOnTitle,
  };
  return { ok: Object.values(res).every(Boolean), res };
}

const T3ID = FILL['<EXT_ID>'];
try {
  await launch();
  const before = await placeKinds();
  const list = await toolList(page);
  const ids = [T3ID, ...all.map((m) => m.id)];
  const listed = Object.fromEntries(ids.map((id) => [id, list.find((t) => t.id === id)?.enabled ?? 'not listed']));
  for (const id of ids) if (listed[id] !== 'not listed') await setToolEnabled(page, id, true);
  await wait(3_000);
  for (const m of all) await cmd(page, `${m.id}.open`); // the mutants activate on startup; this makes sure their places are registered
  await wait(1_500);
  const after = await placeKinds();
  console.log(`[tools] listed/enabled before: ${JSON.stringify(listed)}; place kinds: ${Object.keys(after).join(', ')}`);
  const t3Kinds = Object.keys(after).filter((k) => !before[k] && !all.some((m) => m.token === k));
  // The template's own commands: run once in case it activates on one, and the kinds are read again.
  for (const c of t3Manifest?.contributes?.commands ?? []) { await cmd(page, c.id); await wait(1_200); }
  const after2 = await placeKinds();
  const t3Kind = [...new Set([...t3Kinds, ...Object.keys(after2).filter((k) => !after[k] && !before[k])])].find((k) => after2[k]) ?? null;
  const t3Places = t3Kind ? after2[t3Kind].places : [];
  check('T1 the filled T3 loads as a tool, turned on, and registers places the app lists (the core\'s place links: a kind for it with at least one place)', listed[T3ID] !== 'not listed' && !!t3Kind && t3Places.length >= 1, { listed: listed[T3ID], t3Kind, t3Places, kinds: Object.keys(after2) });
  const t3Errors = errors.filter((e) => /zqtemplate/i.test(e));
  check('T2 no page error from the template\'s tool while it loads and opens', t3Errors.length === 0, t3Errors.slice(0, 4), { guard: true });

  // Each place from its address, twice round.
  await closeAllEditors();
  const t3Res = [];
  for (let round = 0; round < 2; round++) for (const p of t3Places) {
    const opened = await openLink(p.address); await wait(2_000);
    const s = await read(T3ID); const r = atPlace(s, t3Kind, p);
    t3Res.push({ round, address: p.address, opened, ...r.res, got: short(s) });
  }
  if (t3Places[0]) { await screenshot(app, page, path.join(shots, 'template-place-dark.png')); }
  check('T3 each of the template\'s places opened from its address (two rounds): ONE tab for its places, in front, named for the place, with an icon, the trail (the tool, then the place), the kit page header title, the keys on it', t3Places.length > 0 && t3Res.every((r) => r.opened && r.oneTab && r.front && r.named && r.icon && r.trail && r.title && r.keys), t3Res.filter((r) => !(r.opened && r.oneTab && r.front && r.named && r.icon && r.trail && r.title && r.keys)).slice(0, 4).concat(t3Places.length ? [] : [{ none: 'no places' }]));

  // Its commands and its column, twice.
  const cmdRes = [];
  for (let round = 0; round < 2; round++) for (const c of t3Manifest?.contributes?.commands ?? []) {
    const ran = await cmd(page, c.id); await wait(2_000);
    const s = await read(T3ID);
    cmdRes.push({ round, id: c.id, ran, oneTab: s.mine.length === 1, front: s.activeMine, icon: s.activeIcon, title: !!s.title, trail: s.crumbs.length >= 1 && !!t3Kind, got: short(s) });
  }
  check('T4 each command the template contributes (twice): still ONE tab for the tool, in front, with an icon, a trail and the kit title', t3Kind !== null && cmdRes.every((r) => r.ran === true && r.oneTab && r.front && r.icon && r.title && r.trail), cmdRes.filter((r) => !(r.ran === true && r.oneTab && r.front && r.icon && r.title && r.trail)).slice(0, 4).concat(t3Kind ? [] : [{ none: 'no places' }]));
  const rowRes = [];
  const hasColumn = !!t3Manifest?.contributes?.viewContainers?.length;
  if (hasColumn) {
    for (let round = 0; round < 2; round++) {
      const rows = (await columnRows(t3Manifest)) ?? [];
      for (const row of rows.slice(0, 8)) {
        await clickAt(row, { ms: 2_000 });
        const s = await read(T3ID);
        rowRes.push({ round, row: row.label, oneTab: s.mine.length <= 1, front: s.mine.length === 0 || s.activeMine, icon: s.mine.length === 0 || s.activeIcon, title: s.mine.length === 0 || !!s.title, got: short(s) });
      }
      if (!rows.length) rowRes.push({ round, none: 'no rows found in its column' });
    }
  }
  check(`T5 its column${hasColumn ? '' : ' (the template has none)'}: each row pressed (twice): never a second tab for the tool; when its tab is in front, an icon and the kit title`, t3Kind !== null && rowRes.every((r) => !r.none && r.oneTab && r.front && r.icon && r.title), rowRes.filter((r) => r.none || !(r.oneTab && r.front && r.icon && r.title)).slice(0, 4));

  // Open in Its Own Tab: allowed, a second tab.
  let own = { menu: false };
  const s5 = await read(T3ID);
  if (s5.mine.length === 1) {
    await clickAt(await tabAt(s5.mine[0].id), { right: true, ms: 800 });
    own.menu = await pickMenuItem('Open in Its Own Tab', 2_200);
    const s = await read(T3ID);
    own = { ...own, n: s.mine.length, icons: s.mine.every((t) => t.icon), title: !!s.title, got: short(s) };
  }
  check('T6 the tab\'s menu Open in Its Own Tab: a second tab for the tool (allowed), both with an icon, the new one with the kit title', own.menu && own.n === 2 && own.icons && own.title, own);

  // Closed and opened (now in light): its tab comes back on its place.
  await closeAllEditors();
  const last = t3Places[t3Places.length - 1];
  if (last) { await openLink(last.address); await wait(2_000); }
  const sBefore = await read(T3ID);
  await wait(1_500);
  await app.close(); app = null;
  try {
    const gs = path.join(appRoot, 'data', 'global-storage.json');
    const cur = fsSync.existsSync(gs) ? JSON.parse(await fs.readFile(gs, 'utf8')) : {};
    cur['parallx.colorTheme'] = 'parallx-light-modern';
    await fs.writeFile(gs, JSON.stringify(cur));
    const ap = path.join(appRoot, 'data', 'appearance.json'); // the appearance the app keeps (mode light/dark)
    const look = fsSync.existsSync(ap) ? JSON.parse(await fs.readFile(ap, 'utf8')) : {};
    await fs.writeFile(ap, JSON.stringify({ ...look, mode: 'light' }));
  } catch (e) { console.log(`[light] not set: ${e?.message ?? e}`); }
  await launch();
  await wait(2_000);
  let sAfter = await read(T3ID);
  if (sAfter.mine.length === 1 && !sAfter.activeMine) { await clickAt(await tabAt(sAfter.mine[0].id)); sAfter = await read(T3ID); }
  const back = last ? atPlace(sAfter, t3Kind, last, { focus: false }) : { ok: false, res: { none: 'no places' } };
  check('T7 on its last place, the app closed and opened: ONE tab for the tool comes back on that place (named, icon, trail, kit title)', !!last && atPlace(sBefore, t3Kind, last).ok && back.ok, { before: short(sBefore), after: short(sAfter), res: back.res });
  if (sAfter.mine.length) await screenshot(app, page, path.join(shots, 'template-place-light.png'));

  // Turned off: its tab goes; on again, it opens.
  const off = await setToolEnabled(page, T3ID, false); await wait(2_500);
  const sOff = await read(T3ID);
  const on = await setToolEnabled(page, T3ID, true); await wait(3_000);
  for (const c of t3Manifest?.contributes?.commands ?? []) { await cmd(page, c.id); await wait(1_000); }
  const reopened = t3Places[0] ? await openLink(t3Places[0].address) : false; await wait(2_000);
  const sOn = await read(T3ID);
  check('T8 the template\'s tool turned off: its tab goes at once; on again, its first place opens in one tab with icon and title', off === true && sOff.mine.length === 0 && on === true && reopened && sOn.mine.length === 1 && sOn.activeIcon && !!sOn.title, { off, left: sOff.mine.map((t) => t.label), on, reopened, after: short(sOn) });

  // The mutants are what they say (seen here, so the M lines test the check, not the mutants).
  await closeAllEditors();
  const mut = {};
  for (const k of ['a1', 'a2', 'b', 'c']) {
    const m = MUT[k];
    await cmd(page, `${m.id}.open`); await wait(1_800);
    const first = await read(m.id);
    const second = k === 'b' ? 'openNote' : 'openStats';
    const ran = await cmd(page, `${m.id}.${second}`); await wait(2_000);
    const s = await read(m.id);
    await screenshot(app, page, path.join(shots, `mutant-${k}.png`));
    mut[k] = { first: short(first), ran, after: short(s), s };
    await closeAllEditors();
  }
  const A1 = mut.a1.after; const A2 = mut.a2.after; const B = mut.b.s; const C = mut.c.s;
  check('M0a1 [mutant a1 seen] Home then Open Zqmuta Stats: two tabs for the tool, the second through openEditor (not a place tab), both with an icon and a kit title', mut.a1.ran === true && A1.mine.length === 2 && mut.a1.s.mine.every((t) => t.icon) && !!A1.title && mut.a1.first.mine.length === 1, mut.a1, { guard: true });
  check('M0a2 [mutant a2 seen] Home then Open Zqmutn Stats (a plain command): two place tabs for the tool, both with an icon and a kit title', mut.a2.ran === true && A2.mine.length === 2 && mut.a2.s.mine.every((t) => t.icon) && !!A2.title, mut.a2, { guard: true });
  check('M0b [mutant b seen] Open Zqmutb Note: its note tab, in front, has no icon and has the kit title "Zqmutb Note"; its place tab has an icon', mut.b.ran === true && B.activeMine && !B.activeIcon && B.title === 'Zqmutb Note' && B.mine.filter((t) => t.icon).length === 1, { ...mut.b, s: undefined }, { guard: true });
  check('M0c [mutant c seen] Open Zqmutc Stats: one tab, with an icon, named "Zqmutc Stats", and no kit page header title', mut.c.ran === true && C.mine.length === 1 && C.activeIcon && C.active === 'Zqmutc Stats' && !C.title, { ...mut.c, s: undefined }, { guard: true });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`); failed.push('the probe stopped');
  if (page) await screenshot(app, page, path.join(shots, 'stopped.png')).catch(() => {});
} finally {
  await app?.close().catch(() => {});
}

const real = errors.filter((e) => !/Ollama|EmbeddingService|ERR_CONNECTION_REFUSED/.test(e));
console.log(`\n[probe] page errors: ${real.length}`); for (const e of real.slice(0, 6)) console.log('  ' + e);
console.log(`[probe] scratch tools: ${exts}; check logs: ${root}/check-*.log; shots: ${shots}`);
console.log(`[probe] guards (true before the piece, must stay true): ${guards.join(', ') || 'none'}`);
const total = passed + failed.length;
console.log(`RESULT: ${passed}/${total} passed`);
process.exitCode = failed.length ? 1 : 0;
