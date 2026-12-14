// planner-day-loads-acceptance.mjs — @acceptance
//
// The request: Planner takes other tools' days by one route, the core's
// calendar point (`calendar.getRegistry`). No extension names Planner; the
// day badges of Flashcards and Study stay in month and week; a third tool's
// provider shows and goes; a tool turned off takes its badge with it, and
// nothing is doubled when a tool or Planner comes back.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/planner-day-loads-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'dayloads-'));
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(appRoot, 'ext'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
for (const name of ['flashcards', 'study']) await fs.symlink(path.join(repo, 'ext', name), path.join(appRoot, 'ext', name), 'junction');
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
// Hidden is the default in test mode. Never set PARALLX_SHOW_WINDOW without his word.

const PLANNER = 'parallx.planner'; const FLASHCARDS = 'parallx-community.flashcards'; const STUDY = 'parallx-community.study';
const OPEN = { [PLANNER]: 'planner.open', [FLASHCARDS]: 'flashcards.open', [STUDY]: 'study.open' };
const DAY = 86_400_000;
const pad = (n) => String(n).padStart(2, '0');
const at = (offset, h = 0) => { const d = new Date(); d.setHours(h, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TODAY = at(0); const LATER = at(2); const THIRD = at(4);
// What is seeded, and so what each day's badge must say.
const FC = { today: 3, later: 2 }; const ST = { today: 2, later: 1 };
const WANT_TODAY = [['flashcards', FC.today], ['Study', ST.today]]; const WANT_LATER = [['flashcards', FC.later], ['Study', ST.later]];

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const same = (got, want) => JSON.stringify([...(got || [])].sort()) === JSON.stringify([...want].sort());

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await wait(1500);
  for (const id of [PLANNER, FLASHCARDS, STUDY]) await setTool(id, true);
  await wait(1500);
}
const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => screenshot(app, page, path.join(shots, name));
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).then((r) => (r === undefined || typeof r === 'function' ? null : JSON.parse(JSON.stringify(r)))), { id, args });
const has = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id);
async function setTool(id, on) {
  await page.evaluate(({ id, on }) => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on), { id, on });
  await page.waitForFunction(({ c, on }) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(c) === on, { c: OPEN[id], on }, { timeout: 30000 });
  await wait(1200);
}

/** The badge of one day in Planner's month or week view, as [label, count] pairs read from the badge element; null when the day has no badge. */
async function badge(view, day) {
  await run('planner.show', 'calendar', null, iso(day));
  await page.waitForSelector('.planner-month, .planner-week', { timeout: 15000 });
  const tab = page.locator('[role="radio"], [role="tab"], button').filter({ hasText: new RegExp(`^${view === 'month' ? 'Month' : 'Week'}$`) }).first();
  const box = await tab.boundingBox();
  if (!box) throw new Error(`no ${view} switch in Planner's calendar`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForSelector(view === 'month' ? '.planner-month__cell' : '.planner-week__weekday', { timeout: 15000 });
  await wait(700);
  return page.evaluate(({ view, dayStart, dom }) => {
    let host; let cells;
    if (view === 'month') { cells = [...document.querySelectorAll(`.planner-month__cell[data-day-start="${dayStart}"]`)]; host = cells[0]; }
    else { cells = [...document.querySelectorAll('.planner-week__weekday')].filter((w) => w.querySelector('.planner-week__weekday-num')?.textContent.trim() === String(dom)); host = cells[0]; }
    if (cells.length !== 1) return { error: `${cells.length} ${view} cells for the day` };
    const els = [...host.querySelectorAll(view === 'month' ? '.planner-month__load' : '.planner-week__load')].filter((e) => e.getBoundingClientRect().width > 0);
    if (!els.length) return null;
    return els.flatMap((e) => e.textContent.split(' · ')).map((part) => { const m = /^(\d+) (.+)$/.exec(part.trim()); return m ? [m[2], Number(m[1])] : ['?' + part, 0]; });
  }, { view, dayStart: day.getTime(), dom: day.getDate() });
}
const only = (pairs, label) => (Array.isArray(pairs) ? pairs.filter((p) => p[0] === label) : pairs);
const dbFile = (tool) => path.join(workspace, '.parallx', 'extensions', tool, 'data.db');

try {
  // ── 1. No extension names Planner; the core point names no tool ──────────
  for (const f of ['ext/study/main.js', 'ext/flashcards/main.js']) {
    const named = [...new Set(readFileSync(path.join(repo, f), 'utf8').match(/['"`]planner\.[A-Za-z][\w.]*/g) || [])];
    check(`1. ${f} names no planner. command`, named.length === 0, named);
  }
  const toolNames = ['planner', 'worksheets?', 'agents?', 'atelier', 'google', ...(await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name.replace(/-/g, '[- ]?'))];
  const corePoint = readFileSync(path.join(repo, 'src/services/calendarSources.ts'), 'utf8');
  const toolsNamed = [...new Set(corePoint.match(new RegExp(`\\b(${toolNames.join('|')})\\b`, 'gi')) || [])];
  check('1. src/services/calendarSources.ts names no tool', toolsNamed.length === 0, toolsNamed);

  // ── Seed: cards and concepts made by the tools, then given due days on disk ──
  await launch();
  const made = await run('flashcards.addCards', { deckName: 'Day Loads', cards: Array.from({ length: FC.today + FC.later + 1 }, (_, i) => ({ front: `Front ${i}`, back: `Back ${i}` })) });
  await wait(800);
  // New cards are not due on a day: the calendar is empty, and the reader says so.
  const empty = { month: await badge('month', TODAY), week: await badge('week', TODAY) };
  check('0. before any card or concept is due, today has no badge (month, week)', empty.month === null && empty.week === null, { empty, made });
  await app.close();
  if (!existsSync(dbFile('flashcards')) || !existsSync(dbFile('study'))) throw new Error('Flashcards or Study kept no data.db to seed');
  const fc = new DatabaseSync(dbFile('flashcards'));
  const ids = fc.prepare('SELECT id FROM fc_cards ORDER BY id').all().map((r) => Number(r.id));
  if (ids.length !== FC.today + FC.later + 1) throw new Error(`flashcards.addCards made ${ids.length} cards`);
  const due = fc.prepare("UPDATE fc_cards SET state = 'review', due_at = ? WHERE id = ?");
  ids.forEach((id, i) => { if (i < FC.today) due.run(at(0, 12).getTime(), id); else if (i < FC.today + FC.later) due.run(at(2, 12).getTime(), id); }); // the last stays new: not counted
  fc.close();
  const st = new DatabaseSync(dbFile('study'));
  const mat = Number(st.prepare("INSERT INTO st_materials (kind, uri, label, page_count, content_hash, outline_json, created_at) VALUES ('pdf', 'file:///probe/day-loads.pdf', 'Day Loads', 3, '', '[]', ?)").run(Date.now()).lastInsertRowid);
  const concept = st.prepare("INSERT INTO st_concepts (material_id, section_id, title, summary, page, anchor_quote, ord, created_at, mastery, answers, misses, last_answered_at) VALUES (?, 0, ?, '', 1, '', ?, ?, ?, ?, 0, ?)");
  for (let i = 0; i < ST.today; i++) concept.run(mat, `Weak ${i}`, i, Date.now(), 0.1, 1, at(-1, 12).getTime()); // weak: due today
  for (let i = 0; i < ST.later; i++) concept.run(mat, `Clean ${i}`, 10 + i, Date.now(), 1, 1, at(-12, 12).getTime()); // clean: stale in 14 days, so due in 2
  concept.run(mat, 'Unasked', 20, Date.now(), 0, 0, 0); // never answered: not counted
  st.close();

  // ── 2. Flashcards' and Study's badges, month and week, with the counts seeded ──
  await launch();
  const read = async () => ({ monthToday: await badge('month', TODAY), monthLater: await badge('month', LATER), weekToday: await badge('week', TODAY), weekLater: await badge('week', LATER) });
  const first = await read();
  check(`2. month: today shows ${FC.today} flashcards and ${ST.today} Study`, same(first.monthToday, WANT_TODAY), first.monthToday);
  check(`2. month: two days on shows ${FC.later} flashcards and ${ST.later} Study`, same(first.monthLater, WANT_LATER), first.monthLater);
  check(`2. week: today shows ${FC.today} flashcards and ${ST.today} Study`, same(first.weekToday, WANT_TODAY), first.weekToday);
  check(`2. week: two days on shows ${FC.later} flashcards and ${ST.later} Study`, same(first.weekLater, WANT_LATER), first.weekLater);
  const bare = await badge('month', THIRD);
  check('2. a day with nothing due has no badge', bare === null, bare);
  await badge('month', TODAY); await shot('01-month.png');
  await badge('week', TODAY); await shot('02-week.png');

  // ── 3. A third tool's provider through calendar.getRegistry: shows, then goes ──
  const reg = await page.evaluate(async ({ dayStart }) => {
    const registry = await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('calendar.getRegistry');
    const names = []; for (let o = registry; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) names.push(...Object.getOwnPropertyNames(o));
    const fns = [...new Set(names)].filter((n) => typeof registry[n] === 'function');
    const method = fns.find((n) => /^register.*dayload/i.test(n)) || fns.find((n) => /dayload/i.test(n));
    if (!method) return { method: null, fns };
    window.__probeLoads = { calls: 0 };
    window.__probeLoads.sub = registry[method]({
      id: 'probe-third-tool',
      getDayLoads: async () => { window.__probeLoads.calls++; return [{ dayStartMs: dayStart, count: 7, label: 'rota shifts' }]; },
      onDidChange: () => ({ dispose() {} }),
    });
    return { method, disposable: typeof window.__probeLoads.sub?.dispose === 'function' };
  }, { dayStart: THIRD.getTime() });
  check('3. calendar.getRegistry gives a way to register day loads (a function named like /dayload/i)', !!reg.method, `none among: ${(reg.fns || []).join(', ')}`);
  if (reg.method) {
    const shown = await badge('month', THIRD);
    check(`3. a third tool's provider (${reg.method}) shows "7 rota shifts" on its day in month`, same(shown, [['rota shifts', 7]]), shown);
    const beside = await badge('month', TODAY);
    check('3. Flashcards and Study stay as they were beside it', same(beside, WANT_TODAY), beside);
    await badge('month', THIRD); await shot('03-third-tool.png');
    await page.evaluate(() => window.__probeLoads.sub.dispose());
    const gone = await badge('month', THIRD);
    check('3. disposed: its badge is gone without a restart', gone === null, gone);
  }

  // ── 4. Flashcards off: its badge goes; on: back, once ────────────────────
  await setTool(FLASHCARDS, false);
  const off = { month: await badge('month', TODAY), week: await badge('week', TODAY) };
  check('4. Flashcards off: no flashcards badge (month, week), Study stays', same(off.month, [WANT_TODAY[1]]) && same(off.week, [WANT_TODAY[1]]), off);
  await shot('04-flashcards-off.png');
  await setTool(FLASHCARDS, true);
  await wait(2500);
  const back = { month: await badge('month', TODAY), week: await badge('week', LATER) };
  check('4. Flashcards on again: its badge is back, once, same counts', same(back.month, WANT_TODAY) && same(back.week, WANT_LATER), back);
  await setTool(FLASHCARDS, false); await setTool(FLASHCARDS, true); await wait(2500);
  const twice = await badge('month', TODAY);
  check('4. off and on a second time: still one flashcards badge', same(only(twice, 'flashcards'), [WANT_TODAY[0]]), twice);

  // ── 5. Planner off then on: badges back, once; nothing throws while off ──
  const before5 = errors.length;
  await setTool(PLANNER, false);
  await wait(3000);
  check('5. Planner off: its calendar is closed and no page error came', !(await has('planner.open')) && (await page.locator('.planner-month, .planner-week').count()) === 0 && errors.length === before5, errors.slice(before5));
  await setTool(PLANNER, true);
  await wait(2500);
  const again = await read();
  check('5. Planner on again: month badges back, once, same counts', same(again.monthToday, WANT_TODAY) && same(again.monthLater, WANT_LATER), again);
  check('5. Planner on again: week badges back, once, same counts', same(again.weekToday, WANT_TODAY) && same(again.weekLater, WANT_LATER), again);
  // The hard case: Flashcards and Study come on while no calendar tool is on, and wait longer than any retry.
  const before5b = errors.length;
  await setTool(PLANNER, false);
  await setTool(FLASHCARDS, false); await setTool(FLASHCARDS, true);
  await setTool(STUDY, false); await setTool(STUDY, true);
  await wait(13000);
  check('5. Flashcards and Study turned on with Planner off: no page error', errors.length === before5b, errors.slice(before5b));
  await setTool(PLANNER, true);
  await wait(2500);
  const late = { month: await badge('month', TODAY), week: await badge('week', LATER) };
  check('5. Planner turned on after them: their badges show, once, same counts', same(late.month, WANT_TODAY) && same(late.week, WANT_LATER), late);
  await badge('month', TODAY); await shot('05-planner-back.png');
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await shot('stopped.png'); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
// ── 6. No page errors throughout ───────────────────────────────────────────
check('6. no page errors throughout', errors.length === 0, errors.slice(0, 8));
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
