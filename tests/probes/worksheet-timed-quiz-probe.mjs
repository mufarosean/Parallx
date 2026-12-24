// worksheet-timed-quiz-probe.mjs — a quiz with a time limit: set in the quiz builder, counted
// down in the quiz's bar, kept with the quiz, and said to be over when it runs out.
//
// Boots the built app hidden with a new profile and workspace, writes four problems into
// Worksheets' own table with the app closed, makes a quiz with a 45-minute limit in New Quiz,
// reads the bar and Worksheets' record, restarts, then moves the quiz's start back with the
// app closed so the limit has run out.
//
//   npm run probes -- worksheet-timed-quiz
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 10000, step = 200) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const must = (v, what) => { if (!v) throw new Error(`not found: ${what}`); return v; };

const coreFile = path.join(workspace, '.parallx', 'data.db');
function all(sql, params = []) {
  if (!existsSync(coreFile)) return [];
  const d = new DatabaseSync(coreFile, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}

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
const close = async () => { await app?.close().catch(() => {}); app = null; };
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).then(() => true, (e) => String(e)), { id, args });
const hasCommand = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id);
// Taken twice: the hidden window's first capture after a change can be the frame before it.
const shot = async (name) => { const file = path.join(shots, `${name}.png`); await screenshot(app, page, file, { keepFocus: true }); await sleep(300); if (!(await screenshot(app, page, file, { keepFocus: true }))) console.log(`   note: no screenshot ${name}`); };
/** The middle of a kit control by its id (the input inside it, when it wraps one). */
const at = (id) => page.evaluate((id) => {
  const el = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === id && n.getClientRects().length);
  const n = el && !el.matches('input, button') ? el.querySelector('input, button') || el : el;
  if (!n) return null;
  n.scrollIntoView({ block: 'center' });
  const r = n.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, name: n.getAttribute('aria-label') || '' };
}, id);
/** The quiz's bar: what its clock says, whether it is marked as over, and its title. null when no clock is shown. */
const clock = () => page.evaluate(() => {
  const c = Array.from(document.querySelectorAll('.ws-sessionbar__clock')).find((n) => n.getClientRects().length && !n.hidden);
  return c ? { words: (c.textContent || '').trim(), over: c.classList.contains('ws-sessionbar__clock--over'), title: c.title || '' } : null;
});
const quizOnScreen = () => page.evaluate(() => Array.from(document.querySelectorAll('.ws-sessionbar')).some((n) => n.getClientRects().length));
/** The open quiz reopened as he reopens it: Quizzes, then its row there. */
async function openQuiz(name) {
  if (await quizOnScreen()) return true;
  await run('worksheet.quizzes');
  const row = await until(() => page.evaluate((name) => {
    const b = Array.from(document.querySelectorAll('button, [role="button"], [role="link"], a')).find((n) => n.getClientRects().length && (n.textContent || '').includes(name) && !n.closest('[role="tablist"], .parallx-tab, [data-part-id*="sidebar"]'));
    if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + Math.min(60, r.width / 2), y: r.y + r.height / 2 };
  }, name), 15000);
  if (!row) return false;
  await page.mouse.click(row.x, row.y);
  return !!(await until(quizOnScreen, 20000));
}
const sessions = () => all('SELECT id, name, started_at FROM ws_quiz_session ORDER BY started_at');
const clocks = () => all('SELECT session_id, minutes FROM ws_quiz_clock');

try {
  // ── Launch 1: Worksheets makes its tables; four problems are written with the app closed ──
  await launch();
  must(await until(() => hasCommand('worksheet.practice'), 60000), 'Worksheets running (worksheet.practice)');
  must(await until(() => all("SELECT name FROM sqlite_master WHERE name IN ('ws_items', 'ws_quiz_clock')").length === 2, 30000, 300), 'Worksheets\' tables, the quiz clock\'s among them');
  await sleep(1500);
  await close();
  { const d = new DatabaseSync(coreFile);
    try {
      const sheet = (t) => JSON.stringify({ id: 'wb', sheetOrder: ['s1'], appVersion: '0.1', sheets: { s1: { id: 's1', name: 'Sheet1', rowCount: 40, columnCount: 12, cellData: { 0: { 0: { v: t } }, 2: { 1: { v: 'Given the following information:' }, 6: { v: 'Worked solution' } } } } } });
      const ins = d.prepare("INSERT INTO ws_items (title, question_md, created_at, sheet_json, paper, source, kind, quadrant, sheet_name, source_label) VALUES (?, '', ?, ?, 'mack1994', 'rf', 'quant', 1, ?, 'Probe workbook')");
      const withSolution = () => d.prepare('UPDATE ws_items SET solution_col = 6').run(); // each problem has a worked solution from column G, hidden until revealed
      for (let i = 1; i <= 4; i++) { const t = `RF Mack 1994 - ${i}`; ins.run(t, Date.now() - i * 86400000, sheet(t), t); }
      withSolution();
    } finally { d.close(); } }

  // ── Launch 2: a quiz with a time limit, from New Quiz ──
  await launch();
  must(await until(() => hasCommand('worksheet.practice'), 60000), 'worksheet.practice');
  await sleep(2000);
  await run('worksheet.practice');
  const field = must(await until(() => at('worksheet.builder.minutes'), 15000), 'the Time limit field in New Quiz');
  await sleep(600);
  await shot('1-builder');
  check('1.1 New Quiz has a Time limit field, named for a screen reader, empty to begin with', field.name === 'Time limit in minutes' && (await page.evaluate(() => { const el = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === 'worksheet.builder.minutes'); const i = el && (el.matches('input') ? el : el.querySelector('input')); return i ? i.value : null; })) === '', field);
  await page.mouse.click(field.x, field.y);
  await page.keyboard.type('45', { delay: 30 });
  const start = must(await at('worksheet.builder.start'), 'Start Quiz');
  await page.mouse.click(start.x, start.y);
  must(await until(quizOnScreen, 30000), 'the quiz on screen');
  const first = must(await until(clock, 15000), 'the clock in the quiz\'s bar');
  await sleep(1200);
  await shot('2-timed-quiz');
  const second = await clock();
  const secs = (w) => { const m = /^(\d+):(\d\d):(\d\d)$/.exec(w || ''); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : -1; };
  check('2.1 the quiz started with 45 minutes shows a clock counting down from 45 minutes', secs(first.words) > 44 * 60 && secs(first.words) <= 45 * 60 && !first.over && secs(second.words) < secs(first.words) && secs(second.words) > 0, { first, second });
  check('2.2 the clock says in words what it is: the quiz, its minutes and when it began', /45 minutes from /.test(first.title), first.title);
  const made = sessions(); const kept = clocks();
  check('2.3 the time limit is kept with the quiz in Worksheets\' record', made.length === 1 && kept.length === 1 && kept[0].session_id === made[0].id && kept[0].minutes === 45, { made, kept });
  await close();

  // ── Launch 3: the same quiz after a restart ──
  await launch();
  must(await until(() => hasCommand('worksheet.practice'), 60000), 'worksheet.practice');
  await sleep(2000);
  const reopened = await openQuiz(made[0].name);
  const resumed = reopened ? await until(clock, 15000) : null;
  check('3.1 after the app is closed and opened, the quiz still has its clock, with less time left', !!resumed && secs(resumed.words) > 0 && secs(resumed.words) < secs(second.words), { resumed, onScreen: await quizOnScreen() });
  await close();

  // ── Launch 4: the limit has run out (the quiz's start moved back an hour, app closed) ──
  { const d = new DatabaseSync(coreFile); try { d.prepare('UPDATE ws_quiz_session SET started_at = started_at - 3600000').run(); } finally { d.close(); } }
  await launch();
  must(await until(() => hasCommand('worksheet.practice'), 60000), 'worksheet.practice');
  await sleep(2000);
  const over = (await openQuiz(made[0].name)) ? await until(clock, 15000) : null;
  await sleep(800);
  await shot('3-time');
  const said = await page.evaluate(() => (document.body.innerText || '').includes('Time.') && /finish the line you are on/.test(document.body.innerText || ''));
  check('4.1 with the limit run out the clock says Time, marked as over, and a message says what to do; the quiz is still there to finish', !!over && over.words === 'Time' && over.over && said && (await quizOnScreen()), { over, said });

  // ── A quiz with no limit has no clock ──
  await run('worksheet.practice');
  const again = must(await until(() => at('worksheet.builder.start'), 15000), 'Start Quiz, for a quiz with no limit');
  await sleep(500);
  await page.mouse.click(again.x, again.y);
  await until(async () => sessions().length === 2, 15000);
  await sleep(2500);
  check('5.1 a quiz made with the field left empty has no clock and no row', sessions().length === 2 && clocks().length === 1 && !(await clock()), { sessions: sessions().length, clocks: clocks(), clock: await clock() });

  // ── Exam conditions: every open quiz, timed or not ──
  const header = () => page.evaluate(() => {
    const seen = (sel) => Array.from(document.querySelectorAll(sel)).some((n) => n.getClientRects().length);
    const h = Array.from(document.querySelectorAll('.ws-item__header')).find((n) => n.getClientRects().length);
    return h ? { rating: seen('[data-px-id="worksheet.sheet.rating"]'), reveal: seen('[data-px-id="worksheet.sheet.reveal"]'), words: (h.innerText || '').replace(/\s+/g, ' ') } : null;
  });
  const press = async (id) => { const b = must(await until(() => at(id), 15000), id); await page.mouse.click(b.x, b.y); };
  const pressWords = async (words, within = 'body') => {
    const b = must(await until(() => page.evaluate(({ words, within }) => { const n = Array.from(document.querySelectorAll(`${within} button`)).find((x) => x.getClientRects().length && (x.textContent || '').trim() === words); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, { words, within }), 15000), `the button ${words}`);
    await page.mouse.click(b.x, b.y);
  };
  const open = must(await until(async () => { const h = await header(); return h && /RF Mack 1994/.test(h.words) ? h : null; }, 20000), 'a problem of the open quiz on screen');
  await shot('4-exam-conditions');
  check('6.1 in an open quiz with no time limit, the problem offers no rating and no Reveal Solution, and says when they come', !open.rating && !open.reveal && open.words.includes('Solution and rating after Complete Quiz'), open);
  await press('worksheet.quiz.overview');
  await press('worksheet.quiz.summary');
  await pressWords('Complete Quiz…');
  await pressWords('Complete Anyway');
  must(await until(() => page.evaluate(() => /completed /.test(document.body.innerText || '') && Array.from(document.querySelectorAll('button')).some((b) => b.getClientRects().length && (b.textContent || '').trim() === 'Reopen Quiz')), 15000), 'the quiz completed, on its summary');
  const row = must(await page.evaluate(() => { const n = Array.from(document.querySelectorAll('.ws-list__row')).find((x) => x.getClientRects().length); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }), 'a problem on the summary');
  await page.mouse.click(row.x, row.y);
  const after = must(await until(async () => { const h = await header(); return h && /RF Mack 1994/.test(h.words) && (h.rating || h.reveal) ? h : null; }, 20000), 'the problem of the completed quiz, with its controls');
  await sleep(600);
  await shot('5-after-complete');
  check('6.2 once the quiz is completed, the same problem offers its rating and Reveal Solution', after.rating && after.reveal && !after.words.includes('after Complete Quiz'), after);
  await press('worksheet.sheet.reveal');
  const shown = await until(async () => { const h = await header(); return h && /Hide Solution/.test(h.words) ? h : null; }, 10000);
  check('6.3 Reveal Solution then shows the solution (the button becomes Hide Solution)', !!shown, await header());
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await shot('stopped'); } catch { /* no window */ }
} finally {
  await close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
if (errors.length) problems.push('page errors');
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
