// study-questions-probe.mjs — every question of a subject in one list, and quizzes made from it.
//
// Real app, hidden, Study and the sheet tool on. A subject of three papers with 12 conceptual questions
// and 1,500 problems. By hand: the filters, their address, Back; ticking with Ctrl, Shift and the keys;
// Tag…, Move… and Undo; Star; a workbook read in from the header's menu, twice; New Quiz now, on a day,
// several over the study days; a practice exam whole; the sidebar.
//
//   npm run probes -- study-questions
import fs from 'node:fs/promises'; import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { boot, repo } from './mockup-app.mjs';
const XLSX = createRequire(import.meta.url)('xlsx');
const root = path.resolve(process.argv[2] || `test-results/probe-study-questions-${Date.now()}`);
await fs.mkdir(path.join(root, 'app', 'ext'), { recursive: true });
await fs.symlink(path.join(repo, 'ext', 'study'), path.join(root, 'app', 'ext', 'study')).catch(() => {});
const file = path.join(root, 'workspace/.parallx/extensions/study/data.db');
const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got).slice(0, 700)}`}`); if (!ok) problems.push(name); };
const read = (sql, ...p) => { const d = new DatabaseSync(file, { readOnly: true }); try { return d.prepare(sql).all(...p); } finally { d.close(); } };
const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA');

/** A workbook as his is: a sheet a problem, its paper in the sheet's name, a rating, a solution to the right; and a practice exam's. */
async function workbook(name, clark) {
  const wb = XLSX.utils.book_new();
  const add = (sheet, rows) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheet);
  add('Clark.RF_01', [['RF Clark - 1', '', 'Self-Rating:', 'Hard', '', 'Solution'], ['Given', clark], ['SHOW ALL WORK'], ['', '', '', '', '', 7]]);
  add('Clark.RF_02', [['RF Clark - 2', '', 'Self-Rating:', 'Unrated', '', 'Solution'], ['Given', 2], ['SHOW ALL WORK']]);
  add('Nobody.RF_01', [['RF Nobody - 1', '', '', '', '', 'Solution'], ['Given', 3], ['SHOW ALL WORK']]);
  for (const n of [10, 2, 1]) add(`Q #${n}`, [['Source:', 'PE 1', 'Exam 7', `Q #${n}`], ['Given', n], ['SHOW ALL WORK'], ['SOLUTION'], ['', 4]]);
  await fs.writeFile(path.join(root, 'workspace', name), XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

let a = await boot(root); let { app, page, wait, run, shot, shots } = a;
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await wait(150); } };
const enable = () => page.evaluate(async () => { const en = window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }); for (const id of ['parallx-community.study', 'parallx.worksheet']) await en.setEnablement(id, true); });
const has = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id);
const seen = (sel) => page.locator(sel).locator('visible=true').first();
const press = async (id) => { await seen(`[data-px-id="${id}"]`).click(); await wait(300); };
const type = async (id, text) => { const n = seen(`[data-px-id="${id}"]`); const f = (await n.evaluate((e) => e.tagName)) === 'INPUT' ? n : n.locator('input').first(); await f.click(); await page.keyboard.press('Control+A'); if (text) await page.keyboard.type(text); else await page.keyboard.press('Delete'); await wait(350); };
const choose = async (id, label) => { await press(id); await page.locator('.ui-dropdown__item').filter({ hasText: label }).locator('visible=true').first().click(); await wait(350); };
const pick = async (label) => { await page.locator('.parallx-quickpick-row, [role="option"]').filter({ hasText: label }).locator('visible=true').first().click(); await wait(500); };
const menu = async (label) => { await page.locator('.context-menu-item').filter({ hasText: label }).locator('visible=true').first().click(); await wait(500); };
const state = () => page.evaluate(() => {
  const p = [...document.querySelectorAll('.st-qs')].filter((n) => n.getClientRects().length).pop(); if (!p) return null;
  const rows = [...p.querySelectorAll('.st-qs__row')];
  return { n: p.querySelector('.st-qs__n').textContent, drawn: rows.length, ticked: rows.filter((r) => r.classList.contains('st-qs__row--on')).length, titles: rows.slice(0, 4).map((r) => r.querySelector('.st-qs__title').textContent), first: rows[0]?.querySelector('.st-qs__open').textContent ?? '', focus: document.activeElement?.closest('.st-qs__row')?.querySelector('.st-qs__title')?.textContent ?? '' };
});
const count = async (n) => until(async () => (await state())?.n === n);
const address = () => page.evaluate(() => { const g = window.__parallx_workbench__._services.get({ id: 'IEditorGroupService' }).groups; return String(g.flatMap((x) => x.model?.editors || []).find((e) => /:study-place:/.test(e.id))?.place ?? ''); });
const row = (text) => page.locator('.st-qs__row').filter({ hasText: text }).locator('.st-qs__open').locator('visible=true').first();
const sessions = () => read("SELECT s.id, s.name, s.mode, s.minutes_limit, s.work_key, s.paper_id, (SELECT COUNT(*) FROM st_session_items i WHERE i.session_id = s.id) AS n FROM st_sessions s ORDER BY s.id");
try {
  await enable(); await until(() => has('study.openQuestions'), 40000); await wait(2500); await app.close();
  const d = new DatabaseSync(file); const now = Date.now();
  d.exec('BEGIN');
  d.prepare("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'Exam 7', 'provider', 1)").run();
  d.prepare("INSERT INTO st_subjects (id, name, bank_id, created_at, imported_at, papers_at, files_at, questions_at) VALUES (1, 'Exam 7', 5, ?, 1, 1, 1, 1)").run(now);
  ['Mack (1994)', 'Clark (2003)', 'Friedland'].forEach((n, i) => d.prepare("INSERT INTO st_papers (id, subject_id, name, ord, guide_pages, also_called, created_at) VALUES (?, 1, ?, ?, 10, ?, ?)").run(i + 1, n, i + 1, i === 1 ? 'clark' : '', now));
  d.prepare("INSERT INTO st_plans (id, subject_id, name, page_id, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, 1, 'Spring', '', ?, ?, ?, 21, ?, 1)").run(now, day(-2), day(40), JSON.stringify({ Mon: 3, Tue: 3, Wed: 3, Thu: 3, Fri: 3, Sat: 3, Sun: 3 }));
  const q = d.prepare("INSERT INTO st_questions (format, stem, answer, bank_id, paper_id, attempts, last_result, last_answered_at, origin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  for (let i = 1; i <= 12; i++) q.run('short', `Conceptual ${i}: why?`, 'Because.', 5, (i % 3) + 1, i <= 2 ? 1 : 0, i === 1 ? 'Wrong' : i === 2 ? 'Right' : '', i <= 2 ? now - 4 * 86400000 : 0, 'bank', now);
  const s = d.prepare("INSERT INTO st_sheets (question_id, workbook, kind, source, source_label, grp, grp_label, sheet_name) VALUES (?, '{}', 'quant', ?, ?, ?, ?, ?)");
  for (let i = 1; i <= 1500; i++) { const r = q.run('sheet', `Problem ${String(i).padStart(4, '0')}`, '', 0, (i % 3) + 1, 0, '', 0, 'sheet', now); s.run(Number(r.lastInsertRowid), i % 5 ? 'rf' : 'cas', i % 5 ? 'Rising Fellow' : 'CAS', 'g', 'G', `p${i}`); }
  d.exec('COMMIT'); d.close();
  await workbook('Book.xlsx', 1);

  a = await boot(root); ({ app, page, wait, run, shot, shots } = a); page.on('pageerror', (e) => errors.push(String(e)));
  await until(() => has('study.openQuestions'), 40000); await wait(1500);
  const before = Date.now(); await run('study.openQuestions'); await count('1512'); const took = Date.now() - before;
  let v = await state(); await shot('questions');
  check('1,512 questions, a piece of them drawn, in under 3 s', v.n === '1512' && v.drawn === 100 && took < 3000, { ...v, took });
  await page.locator('.st-qs').evaluate((n) => { n.scrollTop = n.scrollHeight; }); await until(async () => (await state()).drawn >= 200);
  check('scrolling to the end draws more', (await state()).drawn >= 200, await state());
  await page.locator('.st-qs').evaluate((n) => { n.scrollTop = 0; }); await wait(500);

  await choose('study.questions.paper', 'Mack (1994)'); await choose('study.questions.kind', 'Conceptual'); await count('4');
  check('a paper and a kind narrow it, and the address says so', /paper=1/.test(await address()) && /kind=question/.test(await address()), [await state(), await address()]);
  await run('study.openPlan'); await wait(1200); await page.keyboard.press('Alt+ArrowLeft'); await wait(1500);
  check('Back finds the page as it was narrowed', (await state())?.n === '4', await state());
  await choose('study.questions.paper', 'All papers'); await choose('study.questions.result', 'Due again'); await count('1');
  check('due again: the one wrong four days ago', /^Conceptual 1:/.test((await state()).titles[0]) && /Wrong/.test((await state()).first), await state());
  await choose('study.questions.result', 'Any result'); await choose('study.questions.kind', 'Problems: CAS'); check('problems of one source', await count('300'), await state());
  await choose('study.questions.kind', 'All kinds'); await type('study.questions.search', 'problem 000'); await count('10');

  await row('Problem 0002').click({ modifiers: ['Control'] }); await row('Problem 0005').click({ modifiers: ['Shift'] }); await wait(300);
  check('Ctrl then Shift ticks four, and opens none', (await state()).ticked === 4 && (await state()).n === '4 of 10' && sessions().length === 0, [await state(), sessions()]);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space'); await wait(300); v = await state();
  check('by the keys: down, Space ticks one more, the focus on it', v.ticked === 5 && v.focus === 'Problem 0006', v); await shot('ticked');
  await press('study.questions.tagThem'); await wait(300); await page.keyboard.type('Final Roster'); await page.keyboard.press('Enter'); await wait(700);
  check('Tag… tags the five', read("SELECT COUNT(*) AS n FROM st_question_tags WHERE tag = 'final-roster'")[0].n === 5, read('SELECT * FROM st_question_tags'));
  await press('study.questions.move'); await pick('Friedland'); await wait(500);
  const onFried = () => read("SELECT COUNT(*) AS n FROM st_questions WHERE stem IN ('Problem 0002','Problem 0003','Problem 0004','Problem 0005','Problem 0006') AND paper_id = 3")[0].n;
  check('Move… moves them', onFried() === 5, onFried());
  await page.locator('.px-toast__undo').first().click(); await wait(700); check('Undo puts each back on its own paper', onFried() === 2, onFried());
  await row('Problem 0003').focus(); await page.keyboard.press('Escape'); await wait(300); check('Escape unticks', (await state()).ticked === 0, await state());
  await page.locator('.st-qs__row').filter({ hasText: 'Problem 0007' }).locator('button').first().click(); await wait(500);
  check('a star is put on by its own button', read("SELECT marked FROM st_questions WHERE stem = 'Problem 0007'")[0].marked === 1, null);
  await type('study.questions.search', ''); await wait(400); await press('study.questions.starred'); check('starred only', await count('1'), await state());
  await press('study.questions.starred'); await count('1512');

  await choose('study.questions.paper', 'Clark'); await count('504');
  const importBook = async () => { await seen('[data-px-id="pageHeader.more"]').click(); await wait(600); await menu('Import Workbook…'); if (await page.locator('[role="option"], .parallx-quickpick-row').locator('visible=true').count()) await pick('Book.xlsx'); };
  const inBook = () => read("SELECT s.sheet_name AS s, q.paper_id AS p, s.source FROM st_sheets s JOIN st_questions q ON q.id = s.question_id WHERE q.source_uri LIKE '%Book.xlsx' ORDER BY s.sheet_name");
  await importBook(); await until(() => inBook().length === 6, 30000); await wait(800);
  check('a workbook comes in: its Clark problems on Clark, one on no paper, three of a practice exam', inBook().filter((r) => r.p === 2).length === 2 && inBook().filter((r) => r.source === 'exam').length === 3 && inBook().filter((r) => !r.p).length === 4, inBook());
  check('the page has them at once, the file\'s rating with them', (await count('506')) && read("SELECT w.rating FROM st_sheet_work w JOIN st_sheets s ON s.question_id = w.question_id WHERE s.sheet_name = 'Clark.RF_01'")[0]?.rating === 'hard', await state());
  await workbook('Book.xlsx', 99); await importBook(); await wait(3500);
  check('read in again, the changed sheet replaces the old and nothing doubles', inBook().length === 6 && /99/.test(read("SELECT workbook FROM st_sheets WHERE sheet_name = 'Clark.RF_01'")[0].workbook), inBook());
  await choose('study.questions.paper', 'No paper'); check('the one with no paper can be found', await count('1'), await state());

  await choose('study.questions.paper', 'Mack (1994)'); await choose('study.questions.kind', 'Conceptual'); await count('4');
  await press('study.questions.newQuiz'); await wait(500); await shot('new-quiz');
  const dialog = () => page.evaluate(() => { const n = [...document.querySelectorAll('[role="dialog"]')].filter((x) => x.getClientRects().length).pop(); return n ? n.innerText.replace(/\n+/g, ' | ') : ''; });
  check('New Quiz says what it is from', /4 on Mack \(1994\), conceptual/.test(await dialog()), await dialog());
  await type('study.newQuiz.count', '3'); await choose('study.newQuiz.when', 'Tomorrow'); await press('study.newQuiz.confirm'); await wait(1200);
  const task = read("SELECT * FROM st_tasks WHERE kind = 'quiz'")[0];
  check('on a day it is a task of the plan, waiting: its quiz made, no tab, not in the sidebar', task?.date === day(1) && task.target_count === 3 && sessions()[0]?.work_key === `task:${task.id}` && sessions()[0].n === 3 && !(await page.locator('.st-sb__it--session').count()), [task, sessions()]);
  await choose('study.questions.kind', 'All kinds'); await choose('study.questions.paper', 'All papers'); await type('study.questions.search', 'conceptual'); await count('12');
  await press('study.questions.newQuiz'); await type('study.newQuiz.quizzes', '3'); await wait(300);
  const each = await page.locator('[data-px-id="study.newQuiz.count"]').evaluate((n) => (n.tagName === 'INPUT' ? n : n.querySelector('input')).value);
  await choose('study.newQuiz.when', 'Tomorrow'); await press('study.newQuiz.confirm'); await wait(1500);
  const series = read("SELECT t.date, t.title, GROUP_CONCAT(i.question_id) AS ids FROM st_tasks t JOIN st_sessions s ON s.work_key = 'task:' || t.id JOIN st_session_items i ON i.session_id = s.id WHERE t.title LIKE '%of 3' GROUP BY t.id ORDER BY t.date");
  check('three quizzes over the study days hold all twelve, each once', each === '4' && series.length === 3 && new Set(series.map((x) => x.date)).size === 3 && new Set(series.flatMap((x) => x.ids.split(','))).size === 12, [each, series]);
  await type('study.questions.search', ''); await choose('study.questions.paper', 'Practice Exam 1'); await count('3');
  check('a practice exam is seen only when asked for, in its own order', JSON.stringify((await state()).titles.map((t) => Number(/Q #(\d+)/.exec(t)?.[1]))) === '[1,2,10]', await state());
  await press('study.questions.newQuiz'); await wait(400); await press('study.newQuiz.confirm'); await until(() => sessions().length === 5); await wait(1500);
  const exam = sessions().at(-1);
  check('it opens whole, under exam conditions, with four hours', exam?.mode === 'test' && exam.minutes_limit === 240 && exam.n === 3 && exam.name === 'Practice Exam 1', exam);

  await run('study.weakSpots'); await wait(1500); check('Study Weak Spots lands on Questions, hard or wrong', /result=poor/.test(await address()) && (await state())?.n === '2', [await address(), await state()]);
  await seen('.activity-bar-item[data-icon-id="study-container"]').click(); await wait(1200);
  const side = await page.evaluate(() => [...document.querySelectorAll('.st-sb__sec .px-section-label')].map((n) => n.textContent));
  check('the sidebar holds the subjects and no Review or Question banks', side.some((t) => /^Subjects/.test(t)) && !side.some((t) => /Review|banks|Materials/.test(t)), side);
  await run('study.openQuestions', { subjectId: 1, kind: 'question', paper: '1' }); await count('4');
  await row('Conceptual').click({ button: 'right' }); await wait(600); await shot('menu'); await menu('Note…'); await page.keyboard.type('Ask again before the exam'); await press('study.question.note.confirm'); await wait(500);
  check('a note is kept', read('SELECT note FROM st_question_notes')[0]?.note === 'Ask again before the exam', read('SELECT * FROM st_question_notes'));
  await row('Conceptual').press('Enter'); await until(() => sessions().length === 6); await wait(1200);
  check('Enter opens the question by itself', sessions().at(-1)?.n === 1 && (await page.locator('.st-card__q').locator('visible=true').count()) === 1, sessions().at(-1));
  check('no error in the page', errors.length === 0, errors);
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems.push('the probe stopped'); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}\n[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
