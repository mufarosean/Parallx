// study-quiz-probe.mjs — a quiz of problems and conceptual questions, in the real app, hidden, both tools on
// Run: npm run build, then xvfb-run -a node tests/probes/study-quiz-probe.mjs <new folder>
//
//   A  A mixed quiz: a problem on its sheet inside the quiz, a number typed in a cell (kept, and not read as the
//      quiz's own keys), the solution shown and hidden, rated, on to a question answered in words, back and forward.
//   B  The app closed and opened again: the quiz is where it was, with what was typed on the sheet.
//   C  Exam conditions: no rating and no solution until it is over; then each problem opens with both.
//   D  A time limit counts down in the bar and says Time.
//   E  The record: his work, one rating a problem, the time on the paper, no key counted twice.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { boot } from './mockup-app.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const root = path.resolve(process.argv[2] || path.join(REPO, 'test-results', `study-quiz-${Date.now()}`));
const seed = process.env.PARALLX_STUDY_BASE || '';
const started = Date.now();
const results = [];
const check = (name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'ok  ' : 'FAIL'}  ${name}${detail && !pass ? ` — ${detail}` : ''}`); };

await fs.mkdir(path.join(root, 'app/ext'), { recursive: true });
await fs.mkdir(path.join(root, 'workspace/.parallx'), { recursive: true });
if (seed) { await fs.cp(path.join(seed, 'workspace'), path.join(root, 'workspace'), { recursive: true }); await fs.cp(path.join(seed, 'data'), path.join(root, 'app/data'), { recursive: true, filter: (f) => !/chromium-cache/.test(f) }); }
await fs.symlink(path.join(REPO, 'ext/study'), path.join(root, 'app/ext/study'), 'junction');
const DB = path.join(root, 'workspace/.parallx/extensions/study/data.db');

let b;
const evaluate = (fn, arg) => b.page.evaluate(fn, arg);
const open = async () => {
  b = await boot(root);
  // A new folder's extension is off until it is turned on.
  await evaluate(async () => { const s = window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }); for (const id of ['parallx-community.study', 'parallx.worksheet']) if (!s.isEnabled(id)) await s.setEnablement(id, true); });
  await until(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('study.openHome'));
};
const until = async (fn, arg, ms = 15000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await evaluate(fn, arg).catch(() => null); if (v) return v; await b.wait(150); } return v; };
const id = (px) => `.st-root [data-px-id="${px}"]`;
const at = (sel) => evaluate((q) => { const n = [...document.querySelectorAll(q)].filter((x) => x.getClientRects().length).pop(); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, off: !!n.disabled }; }, sel);
const press = async (sel, ms = 500) => { const p = await at(sel); if (!p || p.off) { check(`press ${sel}`, false, p ? 'it is off' : 'not on screen'); return false; } await b.page.mouse.click(p.x, p.y); await b.wait(ms); return true; };
const title = () => evaluate(() => [...document.querySelectorAll('.st-problem__title')].filter((x) => x.getClientRects().length).map((x) => x.textContent).join(''));
const sheetUp = () => until(() => { const n = [...document.querySelectorAll('.st-problem__sheet .ws-pane__sheet')].filter((x) => x.getClientRects().length).pop(); return n && n.__wsHost && n.querySelector('canvas') && n.__wsHost.getSnapshot() ? true : null; });
const cells = () => evaluate(() => { const n = [...document.querySelectorAll('.st-problem__sheet .ws-pane__sheet')].filter((x) => x.getClientRects().length).pop(); const s = n && n.__wsHost && n.__wsHost.getSnapshot(); return s ? JSON.stringify(s.sheets[s.sheetOrder[0]].cellData) : ''; });
/** Click a cell low in the sheet, where the problem has nothing, and type. */
const typeInSheet = async (text) => { const box = await evaluate(() => { const n = [...document.querySelectorAll('.st-problem__sheet .ws-pane__sheet')].filter((x) => x.getClientRects().length).pop(); const r = n.getBoundingClientRect(); return { x: r.x + 300, y: r.bottom - 120 }; }); await b.page.mouse.click(box.x, box.y); await b.wait(300); await b.page.keyboard.type(text, { delay: 20 }); await b.page.keyboard.press('Enter'); await b.wait(900); };
const row = (sql, ...p) => { const d = new DatabaseSync(DB, { readOnly: true }); try { return d.prepare(sql).get(...p); } finally { d.close(); } };
/** A quiz as Study makes one (stStartQuiz), with the app closed. */
const quiz = (name, ids, { mode = 'practice', minutes = 0, startedAt = Date.now() } = {}) => {
  const d = new DatabaseSync(DB);
  const sid = Number(d.prepare("INSERT INTO st_sessions (name, scope_json, mode, answer_format, size, model, num_ctx, started_at, minutes_limit, work_key) VALUES (?, ?, ?, 'type', ?, '', 0, ?, ?, ?)")
    .run(name, JSON.stringify({ kind: 'quiz', materialIds: [], questionIds: ids, subjectId: 1, paperId: 1, label: name }), mode, ids.length, startedAt, minutes, `probe:${name}`).lastInsertRowid);
  ids.forEach((q, i) => d.prepare('INSERT INTO st_session_items (session_id, question_id, draw, ord) VALUES (?, ?, 0, ?)').run(sid, q, i));
  d.close();
  return sid;
};
// A quiz made and not begun waits on its day, not in the sidebar: it is opened by its id, as the plan and Progress open one.
const front = async (name) => { const id = row('SELECT id FROM st_sessions WHERE name = ? ORDER BY id DESC', name)?.id; if (!id) return false; await evaluate((sessionId) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.open', { sessionId }), id); await b.wait(1500); return !!(await evaluate((n) => [...document.querySelectorAll('.st-sess-tb')].some((x) => x.getClientRects().length && x.innerText.includes(n)), name)); };

let one; let exam; let ids;
try {
  await open(); await b.wait(1500); await b.app.close();
  {
    const d = new DatabaseSync(DB);
    d.exec("INSERT OR IGNORE INTO st_banks (id, name, kind, imported_at) VALUES (900, 'Probe', 'subject', 1); INSERT OR IGNORE INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 900, 1)");
    d.exec("INSERT OR IGNORE INTO st_papers (id, subject_id, name, created_at) VALUES (1, 1, 'Mack (1994)', 1)");
    const add = (stem) => {
      const cell = (v) => ({ v, t: typeof v === 'number' ? 2 : 1 });
      const book = { id: 'p', sheetOrder: ['s'], sheets: { s: { id: 's', name: 'Sheet1', rowCount: 60, columnCount: 14, cellData: { 2: { 0: cell('Reported'), 1: cell(1200) }, 0: { 0: cell(stem), 7: cell('SOLUTION') }, 3: { 7: cell('Ultimate'), 8: cell(1500) } } } } };
      const q = Number(d.prepare("INSERT INTO st_questions (material_id, concept_id, format, stem, answer, origin, paper_id, created_at) VALUES (0, 0, 'sheet', ?, '', 'sheet', 1, 1)").run(stem).lastInsertRowid);
      d.prepare("INSERT INTO st_sheets (question_id, workbook, solution_col, kind, source, source_label, grp, grp_label) VALUES (?, ?, 7, 'quant', 'rf', 'Rising Fellow', 'mack', 'Mack (1994)')").run(q, JSON.stringify(book));
      return q;
    };
    const say = Number(d.prepare("INSERT INTO st_questions (material_id, concept_id, format, stem, answer, numeric_json, origin, bank_id, paper_id, provider_id, created_at) VALUES (0, 0, 'numeric', 'How many assumptions has the chain ladder in Mack?', '3', '{\"value\":3,\"tolerance\":0}', 'bank', (SELECT bank_id FROM st_subjects WHERE id = 1), 1, 'subject:1', 1)").run().lastInsertRowid);
    ids = { a: add('Reserve of one year'), b: add('Lognormal interval'), c: add('Weighted residuals'), say };
    d.close();
  }
  one = quiz('Mack mixed', [ids.a, ids.say, ids.b]);
  exam = quiz('Mack exam', [ids.b, ids.c], { mode: 'test' });
  quiz('Mack timed', [ids.c], { minutes: 60 });
  quiz('Mack late', [ids.a], { minutes: 1, startedAt: Date.now() - 120000 });

  // A
  await open();
  await b.page.locator('.activity-bar-item[data-icon-id="study-container"]').first().click(); await b.wait(1200);
  check('A1 the quiz opens', await front('Mack mixed'));
  check('A2 its first problem is on a sheet inside the quiz', (await title()) === 'Reserve of one year' && !!(await sheetUp()), await title());
  await b.shot('01-problem');
  check('A3 the solution is hidden until asked for', (await evaluate(() => document.querySelector('.st-root [data-px-id="study.problem.solution"]')?.getAttribute('aria-pressed'))) === 'false');
  check('A4 Next waits for a rating', (await at(id('study.session.next')))?.off === true);
  // The exam's function list holds on a problem: a function it does not have answers #NAME?, one it has computes (from Worksheets' own probe, whose practice problems are here now).
  await typeInSheet('=NUMBERVALUE("12")'); await b.wait(500);
  const functions = await cells();
  await typeInSheet('=SUM(1,2)'); await b.wait(500);
  check('A4a on a problem the exam\'s list of functions is applied, and SUM computes', /"v":"#NAME\?"/.test(functions) && /"v":3[,}]/.test(await cells()), functions.slice(0, 300));
  await typeInSheet('41k');
  check('A5 what he types is in the sheet, and k did not skip the problem', /41k/.test(await cells()) && (await title()) === 'Reserve of one year', (await cells()).slice(0, 200));
  await press(id('study.problem.solution'), 900);
  check('A6 the solution shows, his work beside it', /41k/.test(await cells()) && (await evaluate(() => document.querySelector('.st-root [data-px-id="study.problem.solution"]').getAttribute('aria-pressed'))) === 'true');
  await press(id('study.problem.solution'), 600);
  await b.wait(500);
  check('A7 his work is kept as he goes', /41k/.test(row('SELECT work FROM st_sheet_work WHERE question_id = ?', ids.a)?.work || ''));
  // Dark Sheet in the problem's More Actions turns the sheet and nothing round it.
  const look = () => evaluate(() => { const n = [...document.querySelectorAll('.st-problem__sheet .ws-pane__sheet')].filter((x) => x.getClientRects().length).pop(); const bars = [...document.querySelectorAll('.st-sess-tb, .st-problem__head')].filter((x) => x.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return [e.className, r.x, r.y, r.width, r.height, c.color, c.backgroundColor].join(); }).join('|'); return { dark: !!n.querySelector('.univer-dark') || n.classList.contains('univer-dark') || !!n.closest('.univer-dark'), bars }; });
  const flip = async (label) => { await press(id('study.problem.more'), 500); const p = await evaluate((l) => { const n = [...document.querySelectorAll('[role="menuitem"]')].filter((x) => x.getClientRects().length && x.innerText.trim() === l).pop(); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, label); if (!p) { await b.page.keyboard.press('Escape'); return false; } await b.page.mouse.click(p.x, p.y); await b.wait(900); return true; };
  const before = await look(); const went = await flip('Dark Sheet'); const dark = await look(); const back = await flip('Light Sheet'); const after = await look();
  check('A7a Dark Sheet in More Actions turns the sheet dark and Light Sheet back, the bars round it unchanged', went && back && !before.dark && dark.dark && !after.dark && dark.bars === before.bars && after.bars === before.bars, { went, back, before, dark, after });
  await press('.st-problem__rate [data-value="medium"]', 900);
  check('A8 rated Medium: answered', row('SELECT status, chosen FROM st_session_items WHERE session_id = ? AND question_id = ?', one, ids.a)?.chosen === 'medium');
  await press(id('study.session.next'), 1200);
  check('A9 the next question is answered in words, in the same quiz', !!(await at('.st-root .st-ta__num')) && !(await at('.st-problem')));
  await b.shot('02-question');
  await b.page.locator('.st-root .st-ta__num').last().fill('3'); await b.page.keyboard.press('Enter'); await b.wait(1200);
  check('A10 it is marked', row('SELECT status FROM st_session_items WHERE session_id = ? AND question_id = ?', one, ids.say)?.status === 'right');
  await press(id('study.session.next'), 1500);
  check('A11 then the last problem', (await title()) === 'Lognormal interval' && !!(await sheetUp()), await title());
  await typeInSheet('77');
  await press(id('study.previousQuestion'), 1200);
  await press(id('study.past.previous'), 1800);
  check('A12 back to the first problem, with his work and rating', (await title()) === 'Reserve of one year' && !!(await sheetUp()) && /41k/.test(await cells()), `${await title()} ${(await cells()).slice(0, 300)} | kept: ${(row('SELECT work FROM st_sheet_work WHERE question_id = ?', ids.a)?.work || '').includes('41k')}`);
  await press(id('study.past.next'), 900); await press(id('study.past.next'), 1800);
  check('A13 and forward to the one he was on, his work still there', (await title()) === 'Lognormal interval' && !!(await sheetUp()) && /77/.test(await cells()), await title());

  // B
  await b.wait(500); await b.app.close();
  await open(); await b.wait(1500);
  await b.page.locator('.activity-bar-item[data-icon-id="study-container"]').first().click(); await b.wait(900);
  await front('Mack mixed');
  check('B1 after a restart the quiz is where it was, with what he typed', (await title()) === 'Lognormal interval' && !!(await sheetUp()) && /77/.test(await cells()), await title());
  await press('.st-problem__rate [data-value="hard"]', 900);
  await press(id('study.session.next'), 1800);
  const res = await evaluate(() => [...document.querySelectorAll('.st-res')].pop()?.innerText.replace(/\s+/g, ' ') || '');
  check('B2 the results: 1 of 3 right, each question with how it went', /^1 ?of 3/.test(res) && /Medium/.test(res) && /Right/.test(res) && /Hard/.test(res), res.slice(0, 200));
  await b.shot('03-results');
  await press(id('study.results.quizMissed'), 2500);
  check('B3 Quiz Missed starts one of what was missed', (await title()) === 'Lognormal interval' && row("SELECT size FROM st_sessions WHERE name LIKE '%missed'")?.size === 1, await title());
  await sheetUp();
  check('B4 on a clean sheet', !/77/.test(await cells()));

  // C
  await front('Mack exam');
  check('C1 under exam conditions: no rating, no solution', (await title()) === 'Lognormal interval' && !!(await sheetUp()) && !(await at('.st-problem__rate')) && !(await at(id('study.problem.solution'))), await title());
  await typeInSheet('88');
  await press(id('study.session.next'), 2000);
  check('C2 Next hands it in as it stands', row('SELECT status FROM st_session_items WHERE session_id = ? AND question_id = ?', exam, ids.b)?.status === 'answered');
  await press(id('study.session.next'), 2000);
  const over = await evaluate(() => [...document.querySelectorAll('.st-res')].pop()?.innerText.replace(/\s+/g, ' ') || '');
  check('C3 over: both wait for his rating', (over.match(/Not rated/g) || []).length === 2, over.slice(0, 160));
  await press('.st-quizrows__row', 300); // the last row
  await b.wait(1500);
  check('C4 a problem opens with its rating and its solution', !!(await sheetUp()) && !!(await at('.st-problem__rate')) && !!(await at(id('study.problem.solution'))));
  await press(id('study.review.previous'), 1800);
  check('C5 with the work he handed in', (await title()) === 'Lognormal interval' && !!(await sheetUp()) && /88/.test(await cells()), await title());
  await press('.st-problem__rate [data-value="easy"]', 900);
  check('C6 rated Easy: right', row('SELECT status, chosen FROM st_session_items WHERE session_id = ? AND question_id = ?', exam, ids.b)?.chosen === 'easy');
  await b.shot('04-review');

  // D
  await front('Mack timed');
  const clock = () => evaluate(() => [...document.querySelectorAll('.st-sess-tb__clock')].filter((x) => x.getClientRects().length).pop()?.textContent || '');
  const first = await clock();
  await b.wait(1300);
  const then = await clock();
  check('D1 the time limit counts down', /^5\d:\d\d$/.test(first) && then < first, `${first} then ${then}`);
  await front('Mack late');
  check('D2 it says Time and stops nothing', (await clock()) === 'Time' && !!(await at('.st-problem__rate')), await clock());

  // E
  await b.wait(800); await b.app.close(); b = null;
  const spent = row('SELECT COALESCE(SUM(seconds), 0) AS s FROM st_sheet_time WHERE question_id = ? AND src = ?', ids.b, '').s;
  check('E1 the time on a problem is kept to it', spent > 0, String(spent));
  check('E2 one attempt a quiz, one rating a problem', row('SELECT COUNT(*) AS n FROM st_sheet_work WHERE question_id = ? AND completed = 1', ids.a).n === 1 && row('SELECT COUNT(*) AS n FROM st_answers WHERE session_id = ? AND question_id = ?', one, ids.a).n === 1);
  const log = row("SELECT SUM(items) AS n, SUM(right_n) AS r FROM st_work_log WHERE source = 'study:sheets'");
  check('E3 the day\'s work log has the problems, from Study', Number(log?.n) >= 2, JSON.stringify(log));
} catch (err) {
  check('the run went to its end', false, String(err && err.message).slice(0, 300));
} finally {
  if (b) await b.app.close().catch(() => {});
}
console.log(`${results.filter(Boolean).length}/${results.length} in ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(results.every(Boolean) ? 0 : 1);
