// progress-seam-probe.mjs — the core's progress seam (src/services/progressProviders.ts, the core command
// `progress.getRegistry`) in the real app: the tools that are on register into it, the kinds of work they hold
// are said there, a reader (Study's paper card) draws a tool's door from it, and a tool turned off leaves it at
// once, with no restart, and comes back with its data when turned on again.
//
// Before this probe the seam was held only by unit tests (tests/unit/progressProviders.test.ts and the
// providers' own); no probe in tests/probes read the live registry.
//
//   xvfb-run -a node tests/probes/progress-seam-probe.mjs [outDir]
//
// What is read back: the registry's list() in the page (ids, workKinds, the groups a provider reports), Study's
// paper card on Papers (its doors, by their data-door), the tab in front after a door is pressed by the mouse.
// What the probe writes itself (a Study subject with the paper Mack, two flashcards tagged Mack) goes in through
// the tools' own commands; every check reads what the app made of it, never the input.
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'progress-seam-'));
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.mkdir(path.join(appRoot, 'ext'), { recursive: true });
for (const d of await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(repo, 'ext', d.name), path.join(appRoot, 'ext', d.name), 'junction');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name} :: ${typeof got === 'string' ? got : JSON.stringify(got)}`); if (!ok) problems.push(name.split(' ')[0]); };

const FC = 'parallx-community.flashcards';
const WS = 'parallx.worksheet';
const STUDY = 'parallx-community.study';

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const wait = (ms) => page.waitForTimeout(ms);
const enable = (id, on) => page.evaluate(({ id, on }) => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on), { id, on });
const has = (id) => page.evaluate((id) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id);
async function until(fn, ms = 15000) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => null); if (v) return v; await wait(250); } return v; }

/** The live registry as a reader meets it: each provider's id, tool, kinds of work, and its groups with their counts. */
const registry = () => page.evaluate(async () => {
  const reg = await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('progress.getRegistry');
  if (!reg || typeof reg.list !== 'function') return null;
  const out = [];
  for (const p of reg.list()) {
    let groups = [];
    try { groups = (await p.groups()).map((g) => ({ group: g.group, label: g.label, total: g.total, good: g.good })); } catch { groups = 'threw'; }
    out.push({ id: p.id, toolId: p.toolId, workKinds: p.workKinds ? [...p.workKinds] : null, canOpen: typeof p.openWork === 'function' || typeof p.open === 'function', groups });
  }
  return out;
});
const provider = async (id) => ((await registry()) || []).find((p) => p.id === id) || null;
/** The doors of Mack's card on Papers, as drawn. */
const doors = () => page.evaluate(() => Array.from(document.querySelectorAll('.st-paper__door')).filter((b) => b.getClientRects().length).map((b) => ({ door: b.getAttribute('data-door'), name: (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ') })));
const cardsDoor = async () => (await doors()).find((d) => /^tool:flashcards\.cards$/.test(d.door)) || null;
/** What is in front: the active editor's tab label. */
const front = () => page.evaluate(() => { const t = Array.from(document.querySelectorAll('[role="tab"][aria-selected="true"]')).filter((x) => x.getClientRects().length).map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim()); return t; });

let subjectId = 0; let mackId = 0;
async function openMack() { await run('study.openPapers', { subjectId, paperId: mackId }); await wait(1500); }

try {
  await launch();
  for (const id of [WS, FC, STUDY]) await enable(id, true);
  must(await until(() => has('study.newSubject'), 30000), 'Study on (study.newSubject)');
  must(await until(() => has('flashcards.addCards'), 30000), 'Flashcards on (flashcards.addCards)');

  // ── The empty case: tools on, nothing made yet.
  const empty = await until(async () => { const r = await registry(); return r && r.some((p) => p.id === 'flashcards.cards') ? r : null; }, 20000);
  const fc0 = (empty || []).find((p) => p.id === 'flashcards.cards');
  const ws0 = (empty || []).find((p) => p.toolId === WS || /^worksheet/.test(p.id));
  check('P1 with Worksheets and Flashcards on, the live registry lists a provider of each, each saying the kinds of work it holds (Flashcards cards; Worksheets problems and quiz)',
    !!fc0 && JSON.stringify(fc0.workKinds) === '["cards"]' && !!ws0 && Array.isArray(ws0.workKinds) && ws0.workKinds.includes('problems') && ws0.workKinds.includes('quiz'),
    (empty || []).map((p) => ({ id: p.id, toolId: p.toolId, workKinds: p.workKinds })));
  check('P2 empty: Flashcards with no card reports no group', !!fc0 && Array.isArray(fc0.groups) && fc0.groups.length === 0, fc0 && fc0.groups);

  // ── A subject with the paper Mack (Study's record), and Mack's card on Papers with no tool door yet.
  const subj = await run('study.newSubject', { name: 'Seam Subject' });
  subjectId = Number(subj && (subj.id ?? subj)) || 0;
  mackId = Number(await run('study.papers.add', subjectId, 'Mack')) || 0;
  must(subjectId && mackId, `the subject and Mack on Study's record (${JSON.stringify(subj)}, ${mackId})`);
  await openMack();
  const before = await doors();
  check('P3 Mack on Papers with no card of Mack anywhere: no Cards door', !(before || []).some((d) => /^tool:/.test(d.door || '')), before);

  // ── Two cards tagged Mack, made by Flashcards' own command; the registry and Study hear it.
  await run('flashcards.addCards', { deckName: 'Seam Deck', cards: [{ front: 'What does Mack assume about development?', back: 'Independent, stable factors.', tags: ['Mack'] }, { front: 'Mack variance of what?', back: 'Of the ultimate.', tags: ['Mack'] }] });
  const fc1 = await until(async () => { const p = await provider('flashcards.cards'); return p && Array.isArray(p.groups) && p.groups.some((g) => /mack/i.test(g.label) && g.total === 2) ? p : null; });
  check('P4 after two cards tagged Mack, Flashcards reports a group Mack of 2, none good yet', !!fc1 && fc1.groups.find((g) => /mack/i.test(g.label)).good === 0, fc1 && fc1.groups);
  await openMack();
  const door1 = await until(cardsDoor, 10000);
  check('P5 Study\'s card for Mack on Papers draws a Cards door from the seam, counting 2', !!door1 && /\bof 2\b/.test(door1.name), await doors());
  await screenshot(app, page, path.join(shots, '01-mack-with-cards-door.png'), { keepFocus: true });

  // ── Press the door with the mouse: Flashcards takes the work.
  const box = await page.locator('.st-paper__door[data-door="tool:flashcards.cards"]:visible').first().boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const fcFront = await until(async () => { const f = await front(); return f.some((t) => /flashcard|cards|seam deck|study/i.test(t)) && !f.some((t) => /^papers$/i.test(t)) ? f : null; }, 10000);
  const fcSurface = await page.evaluate(() => Array.from(document.querySelectorAll('[class*="fc-"]')).some((e) => e.getClientRects().length && /mack/i.test(e.textContent || '')));
  check('P6 the Cards door pressed by the mouse puts Flashcards in front on Mack\'s cards', !!fcFront && fcSurface, { front: await front(), mackCardShown: fcSurface });
  await screenshot(app, page, path.join(shots, '02-after-cards-door.png'), { keepFocus: true });

  // ── Flashcards turned off: it leaves the seam at once, and Study's door with it. Twice in a row.
  for (const round of [1, 2]) {
    await enable(FC, false);
    const gone = await until(async () => { const r = await registry(); return r && !r.some((p) => p.id === 'flashcards.cards') ? r : null; }, 10000);
    check(`P7.${round} Flashcards turned off (round ${round}): its provider leaves the registry, no restart; Worksheets' stays`, !!gone && gone.some((p) => p.toolId === WS || /^worksheet/.test(p.id)), gone ? gone.map((p) => p.id) : await registry());
    await openMack();
    const noDoor = await until(async () => ((await cardsDoor()) ? null : 'gone'), 8000);
    check(`P8.${round} with Flashcards off, Mack's card on Papers has no Cards door`, noDoor === 'gone', await doors());
    if (round === 1) await screenshot(app, page, path.join(shots, '03-flashcards-off.png'), { keepFocus: true });
    await enable(FC, true);
    const back = await until(async () => { const p = await provider('flashcards.cards'); return p && Array.isArray(p.groups) && p.groups.some((g) => /mack/i.test(g.label) && g.total === 2) ? p : null; }, 20000);
    check(`P9.${round} turned on again: the provider is back with the same cards (Mack, 2)`, !!back, await registry());
    await openMack();
    const again = await until(cardsDoor, 10000);
    check(`P10.${round} and Mack's Cards door is back on Papers`, !!again && /\bof 2\b/.test(again.name), await doors());
  }

  // ── Worksheets turned off: its provider goes too; Flashcards' stays.
  await enable(WS, false);
  const wsGone = await until(async () => { const r = await registry(); return r && !r.some((p) => p.toolId === WS || /^worksheet/.test(p.id)) ? r : null; }, 10000);
  check('P11 Worksheets turned off: its provider leaves the registry; Flashcards\' stays', !!wsGone && wsGone.some((p) => p.id === 'flashcards.cards'), wsGone ? wsGone.map((p) => p.id) : await registry());
  await enable(WS, true);

  // ── After a restart: the providers register again on their own, with the data kept.
  await app.close(); await launch();
  const restarted = await until(async () => { const p = await provider('flashcards.cards'); return p && Array.isArray(p.groups) && p.groups.some((g) => /mack/i.test(g.label) && g.total === 2) ? p : null; }, 30000);
  check('P12 after the app is closed and opened: Flashcards\' provider is in the registry again with Mack\'s 2 cards', !!restarted, await registry());
  const wsBack = await until(async () => { const r = await registry(); return r && r.some((p) => p.toolId === WS || /^worksheet/.test(p.id)) ? 'yes' : null; }, 20000);
  check('P13 and Worksheets\' provider too', wsBack === 'yes', await registry());
  await openMack();
  check('P14 and Mack\'s Cards door on Papers', !!(await until(cardsDoor, 10000)), await doors());
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await screenshot(app, page, path.join(shots, 'stopped.png'), { keepFocus: true }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
function must(v, what) { if (!v) throw new Error(`could not get ${what}`); return v; }
check('Z1 no page errors', errors.length === 0, errors.slice(0, 5));
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
