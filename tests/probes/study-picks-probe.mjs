// study-picks-probe.mjs — Study asks for problems by what they are to him, and Worksheets chooses them.
//
// Real app, hidden, both tools on, a small bank (three papers, some rated, some starred, a practice
// exam). By hand on Home: Add Task, New problems, six of them, each study day for a week; Start opens
// a quiz of six never rated, over all three papers; Start again opens that same quiz; the next day's
// task takes others. A starred set by tag. A practice exam opens whole with its clock. The menu's
// Remove This and Later Ones, and Undo.
//
//   npm run probes -- study-picks
import fs from 'node:fs/promises'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { boot, repo } from './mockup-app.mjs';
const root = path.resolve(process.argv[2] || `test-results/probe-study-picks-${Date.now()}`);
await fs.mkdir(path.join(root, 'app', 'ext'), { recursive: true });
await fs.symlink(path.join(repo, 'ext', 'study'), path.join(root, 'app', 'ext', 'study')).catch(() => {});
const coreFile = path.join(root, 'workspace/.parallx/data.db'); const studyFile = path.join(root, 'workspace/.parallx/extensions/study/data.db');
const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got).slice(0, 700)}`}`); if (!ok) problems.push(name); };
const read = (file, sql, ...p) => { const d = new DatabaseSync(file, { readOnly: true }); try { return d.prepare(sql).all(...p); } finally { d.close(); } };
const write = (file, fn) => { const d = new DatabaseSync(file); try { fn(d); } finally { d.close(); } };
const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA');
let a = await boot(root); let { app, page, wait, run, shot, shots } = a;
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await wait(150); } };
const enable = () => page.evaluate(async () => { const en = window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }); for (const id of ['parallx-community.study', 'parallx.worksheet']) await en.setEnablement(id, true); });
const has = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id);
const press = async (id) => { const sel = `[data-px-id="${id}"]`; await page.locator(sel).locator('visible=true').first().click(); await wait(250); };
const type = async (id, text) => { const n = page.locator(`[data-px-id="${id}"]`).locator('visible=true').first(); const f = (await n.evaluate((e) => e.tagName)) === 'INPUT' ? n : n.locator('input').first(); await f.click(); await page.keyboard.press('Control+A'); await page.keyboard.type(text); };
const choose = async (id, label) => { await press(id); await page.locator('.ui-dropdown__item', { hasText: label }).locator('visible=true').first().click(); await wait(250); };
const quizzes = () => read(coreFile, 'SELECT id, name, item_ids, paper FROM ws_quiz_session ORDER BY started_at').map((q) => ({ ...q, ids: JSON.parse(q.item_ids) }));
const quizOnScreen = () => page.evaluate(() => [...document.querySelectorAll('.editor-tab-bar .ui-tab--active .ui-tab-label')].map((n) => n.textContent).join('|'));
try {
  await enable(); await until(() => has('study.home.addTask'), 40000); await wait(2500); await app.close();
  const now = Date.now(); let exam1 = 0; const paperOf = new Map();
  write(studyFile, (d) => {
    const sid = Number(d.prepare("INSERT INTO st_subjects (name, created_at, imported_at, papers_at, files_at, questions_at) VALUES ('Exam 7', ?, 1, 1, 1, 1)").run(now).lastInsertRowid);
    [['Clark', 'clark'], ['Mack (1994)', 'mack1994'], ['Friedland', 'friedland']].forEach(([n, k], i) => d.prepare('INSERT INTO st_papers (subject_id, name, ord, guide_pages, also_called, created_at) VALUES (?, ?, ?, 10, ?, ?)').run(sid, n, i + 1, k, now));
    const pid = Number(d.prepare("INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (?, 'Spring', ?, ?, ?, 21, ?, 1)").run(sid, now, day(-3), day(60), JSON.stringify({ Mon: 3, Tue: 3, Wed: 3, Thu: 3, Fri: 3, Sat: 3, Sun: 3 })).lastInsertRowid);
    exam1 = Number(d.prepare("INSERT INTO st_tasks (plan_id, date, kind, title, minutes_planned, ord, updated_at) VALUES (?, ?, 'exam', 'Practice exam: Practice Exam 1', 240, 9, ?)").run(pid, day(0), now).lastInsertRowid);
  });
  write(coreFile, (d) => {
    const ins = d.prepare("INSERT INTO ws_items (title, question_md, created_at, sheet_json, paper, source, kind, quadrant, sheet_name, source_label, tags) VALUES (?, '', ?, '', ?, ?, 'quant', 1, ?, 'Probe', ?)");
    for (const p of ['clark', 'mack1994', 'friedland']) for (let i = 1; i <= 8; i++) { const id = Number(ins.run(`${p} ${i}`, now, p, 'rf', `${p}${i}`, i > 6 ? 'final' : '').lastInsertRowid); paperOf.set(id, p); if (i > 6) d.prepare('INSERT INTO ws_star (item_id, starred_at) VALUES (?, ?)').run(id, now); if (i === 8) d.prepare("INSERT INTO ws_attempts (item_id, started_at, updated_at, self_grade, completed) VALUES (?, ?, ?, 'hard', 1)").run(id, now - 5e8, now - 5e8); }
    for (let i = 1; i <= 4; i++) ins.run(`PE1 Q${5 - i}`, now, 'pe1', 'exam', `PE1 Q${5 - i}`, '');
  });
  a = await boot(root); ({ app, page, wait, run, shot, shots } = a); page.on('pageerror', (e) => errors.push(String(e)));
  await until(() => has('study.openHome'), 40000); await wait(1500);
  await run('study.openHome'); await until(() => page.locator('[data-px-id="study.home.addTask"]').first().isVisible().catch(() => false)); await wait(1200);

  await press('study.home.addTask'); await choose('study.home.add.kind', 'New problems');
  await type('study.home.add.count', '6'); await choose('study.home.add.repeat', 'Each study day for a week'); await shot('form');
  const form = await page.evaluate(() => { const f = document.querySelector('.st-home__form'); return { hint: f.querySelector('input').placeholder, out: [...f.querySelectorAll('*')].some((n) => n.getBoundingClientRect().right > f.getBoundingClientRect().right + 1) }; });
  check('the form names the task itself, and everything in it fits', form.hint === 'New problems' && !form.out, form);
  await press('study.home.add.commit'); await wait(1200);
  const rows = read(studyFile, "SELECT * FROM st_tasks WHERE kind = 'new' ORDER BY date");
  check('Add puts it on seven study days, six problems each, an hour and a half', rows.length === 7 && rows.every((r) => r.title === '6 new problems' && r.target_count === 6 && r.minutes_planned === 90), rows);

  await shot('home'); await press(`study.home.start.${rows[0].id}`); await until(() => quizzes().length === 1); await wait(1500);
  const [q] = quizzes(); const newOnes = q?.ids ?? [];
  check('Start opens a quiz of six problems never rated, two from each paper', newOnes.length === 6 && ['clark', 'mack1994', 'friedland'].every((p) => newOnes.filter((id) => paperOf.get(id) === p).length === 2) && /new problems/.test(await quizOnScreen()), { quizzes: quizzes(), tab: await quizOnScreen() });
  await shot('quiz');
  await run('study.home.openTask', rows[0].id, 'open'); await wait(1500);
  check('opening the task again is the same quiz, not another draw', quizzes().length === 1, quizzes().length);
  await run('study.home.openTask', rows[1].id, 'open'); await until(() => quizzes().length === 2); await wait(800);
  check('tomorrow\'s six are six others', quizzes()[1]?.ids.length === 6 && quizzes()[1].ids.every((id) => !newOnes.includes(id)), quizzes().map((x) => x.ids));

  const starred = await run('study.home.addTask', { kind: 'starred', tag: 'final' }); await run('study.home.openTask', starred, 'open'); await until(() => quizzes().length === 3); await wait(800);
  check('starred problems of a tag: all six of them', quizzes()[2]?.ids.length === 6 && /^Every starred problem tagged final/.test(quizzes()[2].name), quizzes()[2]);
  write(coreFile, (d) => d.prepare('DELETE FROM ws_star WHERE item_id = ?').run(quizzes()[2].ids[0]));
  const again = await run('study.home.addTask', { kind: 'starred', tag: 'final', date: day(1) }); await run('study.home.openTask', again, 'open'); await until(() => quizzes().length === 4); await wait(500);
  check('a star taken off is gone from the next day\'s set', quizzes()[3]?.ids.length === 5, quizzes()[3]?.ids);

  await run('study.home.openTask', exam1, 'open'); await until(() => quizzes().length === 5); await wait(1800);
  const clock = read(coreFile, 'SELECT minutes FROM ws_quiz_clock'); const bar = await page.evaluate(() => /[34]:\d\d:\d\d/.exec(document.querySelector('.editor-group')?.innerText ?? '')?.[0] ?? '');
  check('a practice exam opens whole, in the exam\'s order, with 4 hours on its clock', quizzes()[4]?.paper === 'pe1' && read(coreFile, `SELECT title FROM ws_items WHERE id = ?`, quizzes()[4].ids[0])[0].title === 'PE1 Q1' && clock[0]?.minutes === 240 && !!bar, { q: quizzes()[4], clock, bar });
  await shot('exam');

  await run('study.openHome'); await wait(1200); await press(`study.home.more.${rows[0].id}`); await wait(300);
  await page.locator('.context-menu-item', { hasText: 'Remove This and Later Ones' }).click(); await wait(900);
  check('Remove This and Later Ones takes all seven', read(studyFile, "SELECT id FROM st_tasks WHERE kind = 'new'").length === 0, read(studyFile, "SELECT id, date FROM st_tasks WHERE kind = 'new'"));
  await page.locator('.px-toast__undo').first().click(); await wait(900);
  check('Undo puts them back', read(studyFile, "SELECT id FROM st_tasks WHERE kind = 'new'").length === 7, null);
  check('no error in the page', errors.length === 0, errors);
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems.push('the probe stopped'); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}\n[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
