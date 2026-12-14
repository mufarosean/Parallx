// @acceptance: New Plan… lays a coverage-quizzes phase, second to last, when a tool that holds quizzes is on
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
// The request (docs/master-list/study.md, piece 5): "Coverage quizzes. About 15
// quizzes of randomized problems that together cover the whole bank ... placed
// in the second-to-last phase and worked in Worksheets' quizzes". The record
// says the New Plan of 2026-12-07 has "No Quizzes phase". When built:
//   1  Worksheets on (it holds quizzes), a subject with pages, problems and
//      practice exams: New Plan… makes a quizzes phase after the problem
//      phases and directly before the practice exams; the preview shows it.
//   2  Its days carry "Coverage quiz k of N", each k once, in order, one a day
//      while the phase has the days; N is Worksheets' series, 15 with none.
//   3  Worksheets off: no such phase or task; practice exams still last.
//   4  Home, on the day of such a task: Start opens that very quiz.
//   5  ext/study/main.js names no `worksheet.` or `flashcards.` command.
//   6  A plan with no quiz phase is unchanged by being opened.
//   0  is the ground the others stand on, and holds before the build.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-plan-quizzes-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'study-plan-quizzes-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.mkdir(path.join(appRoot, 'ext'), { recursive: true });
for (const d of await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(repo, 'ext', d.name), path.join(appRoot, 'ext', d.name), 'junction');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache'), TZ: 'UTC' };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

const STUDY = 'parallx-community.study'; const WS_TOOL = 'parallx.worksheet';
const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const must = (v, what) => { if (!v) throw new Error(`not found: ${what}`); return v; };
const addDays = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const TODAY = new Date().toISOString().slice(0, 10);

// ── The two files, read as the app left them ────────────────────────────────
const coreFile = path.join(workspace, '.parallx', 'data.db');
const studyFile = path.join(workspace, '.parallx', 'extensions', 'study', 'data.db');
function all(file, sql, params = []) {
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const planOf = (exam) => all(studyFile, 'SELECT * FROM st_plans WHERE exam_date = ?', [exam])[0] || null;
const phasesOf = (id) => all(studyFile, 'SELECT * FROM st_plan_phases WHERE plan_id = ? ORDER BY ord, id', [id]);
const tasksOf = (id) => all(studyFile, 'SELECT * FROM st_tasks WHERE plan_id = ? ORDER BY date, ord, id', [id]);
const QUIZ = /^Coverage quiz (\d+) of (\d+)$/;
const isQuizPhase = (p) => /quiz/i.test(`${p.work} ${p.name}`);
const isProblemPhase = (p) => /problem|mixed|hard/i.test(`${p.work} ${p.name}`);
const isExamPhase = (p) => /practice exam/i.test(`${p.work} ${p.name}`);
const said = (ph) => ph.map((p) => `${p.name} (${p.work}) ${p.start_date}..${p.end_date}`);
const seriesOf = () => all(coreFile, 'SELECT id, name, item_ids FROM ws_quiz_session').map((r) => ({ ...r, m: /^Coverage (\d+) of (\d+)$/.exec(String(r.name).trim()) })).filter((r) => r.m).map((r) => ({ k: Number(r.m[1]), N: Number(r.m[2]), ids: JSON.parse(r.item_ids).map(Number) }));
const snapshot = (id) => JSON.stringify({ plan: all(studyFile, 'SELECT * FROM st_plans WHERE id = ?', [id]), phases: phasesOf(id), tasks: tasksOf(id), days: all(studyFile, 'SELECT * FROM st_plan_days WHERE plan_id = ? ORDER BY date', [id]), breaks: all(studyFile, 'SELECT * FROM st_plan_breaks WHERE plan_id = ? ORDER BY id', [id]) });

// ── The app ─────────────────────────────────────────────────────────────────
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
const run = (id, ...args) => { void page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); };
const hasCommand = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id);
async function setTool(id, on, command) {
  const r = await page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
  if (r !== true) throw new Error(`${id} could not be turned ${on ? 'on' : 'off'}: ${r}`);
  must(await until(async () => (await hasCommand(command)) === on, 30000), `${id} turned ${on ? 'on' : 'off'} (${command})`);
  await sleep(1500);
}
/** The middle of a kit control by its id (the input inside it, when it wraps one). */
const at = (id) => page.evaluate((id) => {
  const el = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === id && n.getClientRects().length);
  const n = el && !el.matches('input, button') ? el.querySelector('input, button') || el : el;
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, id);
const typeAt = async (pt, text) => { await page.mouse.click(pt.x, pt.y); await page.keyboard.press('Control+A'); await page.keyboard.type(String(text)); };
const shot = async (name) => { if (!(await screenshot(app, page, path.join(shots, `${name}.png`), { keepFocus: true }))) console.log(`   note: no screenshot ${name}`); };
const previewText = () => page.evaluate(() => (document.querySelector('.st-ask__preview')?.innerText || '').replace(/\s+/g, ' '));

/** New Plan… filled as a person fills it (name, 2 h every day, the exam date) and created. Returns the plan's row and what the preview said. */
async function newPlan(name, exam, tag) {
  run('study.newPlan');
  const nameAt = must(await until(() => at('study.newPlan.name')), 'the New Plan dialog (its Name field)');
  await typeAt(nameAt, name);
  for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) { await typeAt(must(await at(`study.newPlan.hours.${d}`), `the ${d} hours field`), '2'); await page.keyboard.press('Tab'); }
  const examAt = must(await at('study.newPlan.exam'), 'the Exam date field');
  await page.mouse.click(examAt.x, examAt.y);
  const typed = must(await until(() => page.evaluate(() => {
    const pop = Array.from(document.querySelectorAll('[role="dialog"]')).filter((n) => n.getClientRects().length && n.querySelector('[role="grid"]') && n.querySelector('input')).pop();
    const i = pop ? pop.querySelector('input') : null; if (!i) return null;
    const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }), 4000), 'the month with a field to type the exam date in');
  await typeAt(typed, exam);
  await page.keyboard.press('Enter');
  const preview = (await until(async () => { const t = await previewText(); return /Week 1\b/.test(t) && /practice exam/i.test(t) ? t : null; }, 12000, 250)) || (await previewText());
  await sleep(600);
  await shot(`${tag}-preview`);
  const before = !!planOf(exam);
  const create = must(await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('[role="dialog"] button')).find((n) => n.getClientRects().length && !n.disabled && /^Create$/.test((n.textContent || '').trim()));
    if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }), 'Create in New Plan');
  await page.mouse.click(create.x, create.y);
  const plan = must(await until(() => planOf(exam), 20000, 200), `the plan "${name}" in Study's record after Create`);
  let last = ''; let since = Date.now();
  await until(() => { const t = JSON.stringify(tasksOf(plan.id).map((x) => [x.id, x.date])); if (t !== last) { last = t; since = Date.now(); } return t !== '[]' && Date.now() - since > 2000; }, 20000, 250);
  await shot(`${tag}-plan`);
  return { plan, preview, before, phases: phasesOf(plan.id), tasks: tasksOf(plan.id) };
}

/** Checks 1 and 2 over one plan made with Worksheets on: the phase, then its tasks for a series of N. */
function judge(tag, made, N) {
  const ph = made.phases;
  const qi = ph.findIndex(isQuizPhase);
  const lastProblem = ph.map(isProblemPhase).lastIndexOf(true);
  check(`1 ${tag}: a quizzes phase after the problem phases and directly before the practice exams, second to last`, qi >= 0 && qi === ph.length - 2 && isExamPhase(ph[ph.length - 1]) && lastProblem >= 0 && lastProblem < qi && ph.filter(isQuizPhase).length === 1, { phases: said(ph) });
  const quiz = made.tasks.map((t) => ({ t, m: QUIZ.exec(t.title) })).filter((x) => x.m).map((x) => ({ date: x.t.date, k: Number(x.m[1]), of: Number(x.m[2]) }));
  const q = ph[qi] || { start_date: '9999', end_date: '0000' };
  const days = qi < 0 ? 0 : Math.round((Date.parse(q.end_date) - Date.parse(q.start_date)) / 86400000) + 1; // every day of this plan has hours
  const perDay = Math.max(0, ...Object.values(quiz.reduce((a, x) => ({ ...a, [x.date]: (a[x.date] || 0) + 1 }), {})));
  const inOrder = quiz.length === N && quiz.every((x, i) => x.k === i + 1 && x.of === N && (i === 0 || quiz[i - 1].date <= x.date));
  const inside = quiz.every((x) => q.start_date <= x.date && x.date <= q.end_date);
  check(`2 ${tag}: its days carry "Coverage quiz k of ${N}", k = 1..${N} each once, in order by date, all in the phase, one a day while it has ${N} days`, qi >= 0 && inOrder && inside && (days < N || perDay === 1), { quizTasks: quiz.map((x) => `${x.date}:${x.k}/${x.of}`), phaseDays: days, mostOnADay: perDay });
  return { quizPhase: ph[qi] || null };
}

try {
  // ── Launch 1: the tools on, so their tables are made ──────────────────────
  await launch();
  await setTool(STUDY, true, 'study.newPlan');
  await setTool(WS_TOOL, true, 'worksheet.newCoverageQuizzes');
  must(await until(() => all(coreFile, "SELECT name FROM sqlite_master WHERE name IN ('ws_items', 'ws_quiz_session')").length === 2 && all(studyFile, "SELECT name FROM sqlite_master WHERE name = 'st_paper_files'").length === 1, 30000, 300), 'the tables of Worksheets and Study');
  await sleep(1500);
  await close();
  // The subject (two papers with pages, two practice exams) and eight problems of the bank, written with the app closed.
  const PAPERS = [{ name: 'Mack (1994)', key: 'mack1994', pages: 12 }, { name: 'Venter (1998)', key: 'venter1998', pages: 8 }];
  { const d = new DatabaseSync(studyFile);
    try {
      const now = Date.now();
      const sid = Number(d.prepare("INSERT INTO st_subjects (name, created_at, imported_at, papers_at, files_at, questions_at) VALUES ('Probe Exam', ?, 1, 1, 1, 1)").run(now).lastInsertRowid);
      PAPERS.forEach((p, i) => { d.prepare('INSERT INTO st_papers (subject_id, name, ord, guide_pages, also_called, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(sid, p.name, i + 1, p.pages, p.key, now); });
      for (const n of [1, 2]) d.prepare("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, label, pages, ord) VALUES (?, 0, 'exam', ?, ?, 2, ?)").run(sid, `Exams/Practice Exam ${n}.pdf`, `Practice Exam ${n}`, n);
    } finally { d.close(); } }
  { const d = new DatabaseSync(coreFile);
    try {
      const sheet = (t) => JSON.stringify({ id: 'wb', sheetOrder: ['s1'], appVersion: '0.1', sheets: { s1: { id: 's1', name: 'Sheet1', rowCount: 40, columnCount: 12, cellData: { 0: { 0: { v: t } }, 2: { 1: { v: 'Given the following information:' } } } } } });
      const ins = d.prepare("INSERT INTO ws_items (title, question_md, created_at, sheet_json, paper, source, kind, quadrant, sheet_name, source_label) VALUES (?, '', ?, ?, ?, 'rf', 'quant', 1, ?, 'Probe workbook')");
      for (const p of PAPERS) for (let i = 1; i <= 4; i++) { const t = `RF ${p.name} - ${i}`; ins.run(t, Date.now() - i * 86400000, sheet(t), p.key, t); }
    } finally { d.close(); } }

  // ── Launch 2: the plans ───────────────────────────────────────────────────
  await launch();
  must(await until(() => hasCommand('study.newPlan'), 60000), 'study.newPlan');
  must(await until(() => hasCommand('worksheet.newCoverageQuizzes'), 60000), 'worksheet.newCoverageQuizzes');
  await sleep(2500);
  // A: no series made yet.
  const A = await newPlan('Plan A', addDays(TODAY, 60), 'A');
  check('0.1 ground: New Plan… with Worksheets on makes a plan with problem phases and the practice exams last, and tasks', A.phases.some(isProblemPhase) && isExamPhase(A.phases[A.phases.length - 1] || {}) && A.tasks.some((t) => t.kind === 'problems') && seriesOf().length === 0, { phases: said(A.phases), tasks: A.tasks.length, series: seriesOf().length });
  { const t = A.preview; const q = t.search(/quiz/i); const pr = t.search(/problem|mixed|hard/i); const ex = t.search(/practice exam/i);
    check('1 preview: before Create the dialog shows the quizzes phase between the problems and the practice exams, with nothing in the record yet', !A.before && q >= 0 && pr >= 0 && pr < q && q < ex, { planAlreadyMade: A.before, preview: t.slice(0, 400) }); }
  judge('no series made', A, 15);
  // The series of 4 quizzes of 2, made as he makes it (the command's two questions).
  run('worksheet.newCoverageQuizzes');
  for (const v of ['4', '2']) {
    const box = must(await until(() => page.evaluate(() => { const i = Array.from(document.querySelectorAll('.parallx-modal-box input')).find((n) => n.getClientRects().length); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }), 8000), 'the question of New Coverage Quizzes…');
    await typeAt(box, v); await page.keyboard.press('Enter'); await sleep(900);
  }
  const series = (await until(() => { const s = seriesOf().filter((q) => q.N === 4); return s.length === 4 ? s : null; }, 20000, 250)) || [];
  check('0.2 ground: Worksheets made the series "Coverage 1 of 4" … "Coverage 4 of 4"', series.length === 4, seriesOf().map((q) => `${q.k}/${q.N}`));
  await sleep(1500);
  const B = await newPlan('Plan B', addDays(TODAY, 61), 'B');
  judge('series of 4', B, 4);
  // C: Worksheets off before New Plan.
  await setTool(WS_TOOL, false, 'worksheet.newCoverageQuizzes');
  const C = await newPlan('Plan C', addDays(TODAY, 62), 'C');
  check('3 Worksheets off: the plan is made with its tasks, has no quizzes phase and no coverage quiz task, and the practice exams phase is last', C.phases.length >= 2 && C.tasks.some((t) => t.kind === 'read') && !C.phases.some(isQuizPhase) && !C.tasks.some((t) => /quiz/i.test(`${t.title} ${t.kind}`)) && isExamPhase(C.phases[C.phases.length - 1]), { phases: said(C.phases), tasks: C.tasks.length, quizTasks: C.tasks.filter((t) => /quiz/i.test(t.title)).length });
  await setTool(WS_TOOL, true, 'worksheet.newCoverageQuizzes');
  await close();

  // With the app closed: what plan C is, and the second quiz of plan B brought to today (as he may move a task).
  const cBefore = snapshot(C.plan.id);
  const second = tasksOf(B.plan.id).find((t) => t.title === 'Coverage quiz 2 of 4') || null;
  if (second) { const d = new DatabaseSync(studyFile); try { d.prepare("UPDATE st_tasks SET date = ?, ord = 0.5, placed_by = 'user', pinned = 1, updated_at = ? WHERE id = ?").run(TODAY, Date.now(), second.id); } finally { d.close(); } }

  // ── Launch 3: the old plan opened, and Home on the day of a quiz ──────────
  await launch();
  must(await until(() => hasCommand('study.openPlan'), 60000), 'study.openPlan');
  must(await until(() => hasCommand('worksheet.newCoverageQuizzes'), 60000), 'worksheet.newCoverageQuizzes');
  await sleep(2500);
  const paneText = () => page.evaluate(() => (document.querySelector('[data-part-id="workbench.parts.editor"]')?.innerText || '').replace(/\s+/g, ' '));
  const cExam = new Date(`${C.plan.exam_date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); // the three plans differ by their exam day
  run('study.openPlan', { planId: C.plan.id });
  const planShown = await until(async () => { const t = await paneText(); return /Week 1\b/.test(t) && t.includes(`Exam on ${cExam}`) ? t : null; }, 12000, 250);
  await shot('C-opened');
  run('study.openHome', C.plan.id);
  await sleep(4000);
  check('6 a plan with no quiz phase (plan C, Worksheets on again), opened in Plan and in Home, is unchanged in the record', !!planShown && JSON.parse(cBefore).tasks.length > 0 && !JSON.parse(cBefore).phases.some(isQuizPhase) && snapshot(C.plan.id) === cBefore, { planShown: !!planShown, pane: (await paneText()).slice(0, 160), phasesNow: said(phasesOf(C.plan.id)), tasksBefore: JSON.parse(cBefore).tasks.length, tasksNow: tasksOf(C.plan.id).length });
  // 4: Home of plan B, today.
  run('study.openHome', B.plan.id);
  const startBtn = await until(() => page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((n) => n.getClientRects().length && /^(Start|Open): Coverage quiz 2 of 4$/.test(n.getAttribute('aria-label') || ''));
    if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, name: b.getAttribute('aria-label') };
  }), 10000, 250);
  await shot('home-quiz-day');
  let opened = null;
  if (startBtn) {
    await page.mouse.click(startBtn.x, startBtn.y);
    opened = await until(() => page.evaluate(() => { const b = Array.from(document.querySelectorAll('.ws-sessionbar')).find((n) => n.getClientRects().length); const t = Array.from(document.querySelectorAll('.ws-item__title')).filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).filter(Boolean).pop(); return b && t ? { pos: b.querySelector('.ws-sessionbar__pos')?.textContent?.trim() || '', title: t } : null; }), 20000, 300);
    await sleep(1200);
    await shot('quiz-opened');
  }
  const want = series.find((q) => q.k === 2);
  const firstTitle = want ? (all(coreFile, 'SELECT title FROM ws_items WHERE id = ?', [want.ids[0]])[0] || {}).title : '';
  check('4 Home on the day of "Coverage quiz 2 of 4": the task has Start, and it opens "Coverage 2 of 4" in Worksheets\' quiz (1 of 2, its first problem)', !!second && !!startBtn && !!opened && /\b1\s*of\s*2\b/.test(opened.pos) && !!firstTitle && opened.title === firstTitle, { taskInPlan: !!second, control: startBtn ? startBtn.name : 'none', opened, wantFirstProblem: firstTitle });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await shot('stopped'); } catch { /* no window */ }
} finally {
  await close();
}
// 5: the bundle, read from disk.
{ const src = readFileSync(path.join(repo, 'ext/study/main.js'), 'utf8');
  const named = [...new Set(src.match(/\b(?:worksheet|flashcards)\.[A-Za-z][\w.]*/g) || [])];
  check('5 ext/study/main.js (the bundle, with study.newPlan in it) names no worksheet. or flashcards. command', src.includes('study.newPlan') && named.length === 0, { named: named.slice(0, 8) }); }
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
