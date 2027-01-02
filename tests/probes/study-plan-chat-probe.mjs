// study-plan-chat-probe.mjs — the study plan changed by talking: Study's plan tools, called as
// the model calls them, open Plan's own dialogs filled in; nothing changes until he presses.
//
// Boots the built app hidden with a new profile and workspace, turns Study on, writes a subject
// (two papers, two practice exams) with the app closed, then calls study_plan_new,
// study_plan and study_plan_change through ILanguageModelToolsService.invokeTool and presses
// the dialogs' buttons with the real mouse. The record is read from Study's file on disk.
//
// No language model here: the tools are called directly with the arguments a model would give.
// This proves what each tool does with them, never that his model picks the tool or the dates.
//
//   npm run probes -- study-plan-chat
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
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots, path.join(appRoot, 'ext')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
for (const d of await fs.readdir(path.join(repo, 'ext'), { withFileTypes: true })) if (d.isDirectory() && !existsSync(path.join(appRoot, 'ext', d.name))) await fs.symlink(path.join(repo, 'ext', d.name), path.join(appRoot, 'ext', d.name), 'junction');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache'), TZ: 'UTC' };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

const STUDY = 'parallx-community.study';
const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const must = (v, what) => { if (!v) throw new Error(`not found: ${what}`); return v; };
const addDays = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const studyFile = path.join(workspace, '.parallx', 'extensions', 'study', 'data.db');
function all(sql, params = []) {
  if (!existsSync(studyFile)) return [];
  const d = new DatabaseSync(studyFile, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const tasksOf = (id) => all('SELECT id, date, ord, title, placed_by, pinned, done_at FROM st_tasks WHERE plan_id = ? ORDER BY date, ord, id', [id]);
const where = (id) => JSON.stringify(tasksOf(id).map((t) => [t.id, t.date, t.ord, t.placed_by, t.pinned]));
const onDay = (id, date) => tasksOf(id).filter((t) => t.date === date).map((t) => t.id);
const breaksOf = (id) => all('SELECT id, name, start_date, end_date FROM st_plan_breaks WHERE plan_id = ? ORDER BY id', [id]);
const daysOf = (id) => all('SELECT date, hours, off FROM st_plan_days WHERE plan_id = ? ORDER BY date', [id]);
const undoOf = (id) => all('SELECT label FROM st_plan_undo WHERE plan_id = ?', [id])[0] || null;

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
const hasCommand = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id);
async function setTool(id, on, command) {
  const r = await page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
  if (r !== true) throw new Error(`${id} could not be turned ${on ? 'on' : 'off'}: ${r}`);
  must(await until(async () => (await hasCommand(command)) === on, 30000), `${id} turned ${on ? 'on' : 'off'} (${command})`);
  await sleep(1500);
}
/** A tool called as the model calls it. */
const tool = (name, args = {}) => page.evaluate(async ({ name, args }) => {
  const svc = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  const result = await svc.invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return { content: String(result?.content ?? ''), isError: !!result?.isError };
}, { name, args });
// Taken twice: the hidden window's first capture after a change can be the frame before it.
const shot = async (name) => { const file = path.join(shots, `${name}.png`); await screenshot(app, page, file, { keepFocus: true }); await sleep(300); if (!(await screenshot(app, page, file, { keepFocus: true }))) console.log(`   note: no screenshot ${name}`); };
/** The dialog on screen: its title, its words, whether the keys are inside it, and its buttons. null with none. */
const dialog = () => page.evaluate(() => {
  const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((n) => n.getClientRects().length).pop();
  if (!d) return null;
  const named = d.getAttribute('aria-label') || (d.getAttribute('aria-labelledby') ? (document.getElementById(d.getAttribute('aria-labelledby'))?.textContent || '') : '');
  return { title: named.trim(), focus: (document.activeElement?.textContent || '').trim(), text: (d.innerText || '').replace(/\s+/g, ' '), modal: d.getAttribute('aria-modal'), focusInside: d.contains(document.activeElement), buttons: Array.from(d.querySelectorAll('button')).filter((b) => b.getClientRects().length).map((b) => (b.textContent || '').trim()) };
});
/** Press a button by its words with the real mouse: in the dialog, or (the toast's Undo) outside one. */
async function press(label, { inDialog = true } = {}) {
  const pt = must(await until(() => page.evaluate(({ label, inDialog }) => {
    const b = Array.from(document.querySelectorAll('button')).find((n) => n.getClientRects().length && !n.disabled && (n.textContent || '').trim() === label && !!n.closest('[role="dialog"]') === inDialog);
    if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, { label, inDialog }), 6000), `the button ${label}`);
  await page.mouse.click(pt.x, pt.y);
}
const closed = () => until(async () => !(await dialog()), 6000);
const field = (id) => page.evaluate((id) => {
  const el = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === id && n.getClientRects().length);
  const n = el && !el.matches('input') ? el.querySelector('input') || el : el;
  return n ? String(n.matches('input') ? n.value : n.textContent || '').trim() : null;
}, id);

try {
  // ── Launch 1: Study on, so its tables are made; then a subject written with the app closed ──
  await launch();
  await setTool(STUDY, true, 'study.newPlan');
  must(await until(() => all("SELECT name FROM sqlite_master WHERE name = 'st_paper_files'").length === 1, 30000, 300), 'Study\'s tables');
  await sleep(1500);
  await close();
  { const d = new DatabaseSync(studyFile);
    try {
      const now = Date.now();
      const sid = Number(d.prepare("INSERT INTO st_subjects (name, created_at, imported_at, papers_at, files_at, questions_at) VALUES ('Probe Exam', ?, 1, 1, 1, 1)").run(now).lastInsertRowid);
      [['Mack (1994)', 'mack1994', 40], ['Venter (1998)', 'venter1998', 30]].forEach(([name, key, pages], i) => { d.prepare('INSERT INTO st_papers (subject_id, name, ord, guide_pages, also_called, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(sid, name, i + 1, pages, key, now); });
      for (const n of [1, 2]) d.prepare("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, label, pages, ord) VALUES (?, 0, 'exam', ?, ?, 2, ?)").run(sid, `Exams/Practice Exam ${n}.pdf`, `Practice Exam ${n}`, n);
    } finally { d.close(); } }

  // ── Launch 2 ──
  await launch();
  must(await until(() => hasCommand('study.newPlan'), 60000), 'study.newPlan');
  await sleep(2500);

  // 1. Before any plan.
  const none = await tool('study_plan');
  check('1.1 study_plan with no plan says so and names the subject a plan can be made for', none.isError && /no plan yet/.test(none.content) && /study_plan_new/.test(none.content) && /Probe Exam/.test(none.content), none);
  const TODAY = new Date().toISOString().slice(0, 10);
  const EXAM = addDays(TODAY, 60);
  const week = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 3, Sun: 2 };
  const thin = await tool('study_plan_new', { subject: 'Probe Exam', exam: EXAM, hours: {} });
  check('1.2 study_plan_new without hours opens nothing and says what is missing', thin.isError && /at least one day of the week/.test(thin.content) && !(await dialog()), { thin, dialog: await dialog() });
  const wrong = await tool('study_plan_new', { subject: 'Nothing Like It', exam: EXAM, hours: week });
  check('1.3 study_plan_new for a subject Study does not have names the ones it has', wrong.isError && /Probe Exam/.test(wrong.content) && !(await dialog()), wrong);

  // 2. New Plan from a description.
  const made = await tool('study_plan_new', { subject: 'probe exam', name: 'Spring Sitting', exam: EXAM, hours: { monday: 2, Tue: 2, wed: 2, Thu: 2, Fri: 2, Sat: 3, Sun: 2 }, time_off: [{ start: addDays(TODAY, 10), end: addDays(TODAY, 12) }], phases: [{ name: 'My First Read', from: TODAY, to: addDays(TODAY, 30), how: 'paper by paper', work: ['read', 'questions', 'problems'] }, { name: 'All of It', from: addDays(TODAY, 31), to: addDays(EXAM, -1), how: 'mixed', work: ['questions', 'problems', 'due'] }] });
  const np = must(await until(async () => { const d = await dialog(); return d && /Week 1\b/.test(d.text) ? d : null; }, 15000, 250), 'New Plan with the plan drawn under the form');
  await sleep(500);
  await shot('1-new-plan-filled');
  const got = { name: await field('study.newPlan.name'), mon: await field('study.newPlan.hours.Mon'), sat: await field('study.newPlan.hours.Sat'), exam: await field('study.newPlan.exam'), off: await field('study.newPlan.off.1.start') };
  check('2.1 study_plan_new opens New Plan filled in: the name, the hours of each weekday, the exam date, the time off', !made.isError && got.name === 'Spring Sitting' && Number(got.mon) === 2 && Number(got.sat) === 3 && !!got.exam && !!got.off && np.buttons.includes('Create'), { got, buttons: np.buttons });
  check('2.1b the phases in it are the ones named, and no others', (await page.evaluate(() => [...document.querySelectorAll('.st-form__phase input')].filter((n) => n.type === 'text' || !n.type).map((n) => n.value).filter((v) => /[a-z]/i.test(v)))).join('|') === 'My First Read|All of It', np.text.slice(0, 600));
  check('2.2 its answer says nothing is made until he presses Create, and nothing is in the record', /Nothing is made yet/.test(made.content) && /Create/.test(made.content) && /weeks/.test(made.content) && all('SELECT id FROM st_plans').length === 0, { content: made.content, plans: all('SELECT id FROM st_plans').length });
  check('2.3 the dialog is a modal dialog with a name and the keys inside it', np.modal === 'true' && /^New Plan for /.test(np.title) && np.focus === 'Cancel', { focus: np.focus, modal: np.modal, title: np.title, focusInside: np.focusInside });
  const second = await tool('study_plan_change', { action: 'replan' });
  const again = await tool('study_plan_new', { subject: 'Probe Exam', exam: EXAM, hours: week });
  check('2.4 a second ask while New Plan waits is refused, and New Plan stays as it is', again.isError && /already open/.test(again.content) && (await field('study.newPlan.name')) === 'Spring Sitting', { second, again });
  await press('Create');
  const plan = must(await until(() => all('SELECT * FROM st_plans WHERE exam_date = ?', [EXAM])[0], 20000, 200), 'the plan in Study\'s record after Create');
  let last = ''; let since = Date.now();
  await until(() => { const t = where(plan.id); if (t !== last) { last = t; since = Date.now(); } return t !== '[]' && Date.now() - since > 2000; }, 20000, 250);
  const P = plan.id;
  check('2.5 Create makes the plan he was shown: its name, hours, time off and tasks, all Study\'s', plan.name === 'Spring Sitting' && JSON.parse(plan.study_days_json).Sat === 3 && breaksOf(P).length === 1 && breaksOf(P)[0].start_date === addDays(TODAY, 10) && breaksOf(P)[0].end_date === addDays(TODAY, 12) && tasksOf(P).length > 5 && tasksOf(P).every((t) => t.placed_by === 'study'), { plan: plan.name, breaks: breaksOf(P), tasks: tasksOf(P).length });
  await sleep(1500);
  await shot('2-plan-made');

  // 3. Reading the plan.
  const read = await tool('study_plan');
  const today = (/Today is [^(]*\((\d{4}-\d{2}-\d{2})\)/.exec(read.content) || [])[1] || TODAY;
  const D1 = addDays(today, 1); const D2 = addDays(today, 3);
  check('3.1 study_plan gives today, the exam date, the hours by weekday, the time off and the days with their tasks', !read.isError && read.content.includes(`(${EXAM})`) && /Hours by day of the week: Mon 2, Tue 2, Wed 2, Thu 2, Fri 2, Sat 3, Sun 2\./.test(read.content) && /Time off: Time off, /.test(read.content) && read.content.includes(`${D1} `) && /Study's/.test(read.content) && /Hours to spare:/.test(read.content), read.content.slice(0, 900));
  check('3.2 tomorrow and the day three days on each hold a task of Study\'s (the ground the moves stand on)', onDay(P, D1).length > 0 && onDay(P, D2).length > 0, { d1: onDay(P, D1), d2: onDay(P, D2) });

  // 4. A day moved to another day.
  const before = where(P); const d1 = onDay(P, D1);
  const mv = await tool('study_plan_change', { action: 'move_day', date: 'tomorrow', to: D2 });
  const md = must(await until(async () => { const d = await dialog(); return d && d.title === 'Move Tasks' ? d : null; }), 'the Move Tasks dialog');
  await sleep(400);
  await shot('3-move-day-preview');
  check('4.1 move_day opens Move Tasks with the tasks listed, says nothing has changed, and nothing has', !mv.isError && mv.content.includes(`(${D1})`) && mv.content.includes(`(${D2})`) && /Nothing has changed yet/.test(mv.content) && md.buttons.includes('Move Tasks') && /nothing changes until you press Move Tasks/.test(md.text) && md.focusInside && md.focus === 'Cancel' && where(P) === before && !undoOf(P), { focus: md.focus, content: mv.content, dialog: md.text.slice(0, 300), same: where(P) === before });
  // The keys are on Cancel: an Enter meant for the chat closes it and changes nothing.
  await page.keyboard.press('Enter');
  const shut = await closed();
  await sleep(500);
  check('4.2 Enter pressed as it opens (the keys are on Cancel) closes it: the plan is as it was', !!shut && where(P) === before && !undoOf(P), { shut: !!shut, same: where(P) === before });
  const both = await Promise.all([tool('study_plan_change', { action: 'time_off', date: D1 }), tool('study_plan_change', { action: 'day_hours', date: D1, hours: 1 })]);
  await sleep(800);
  const one = await dialog();
  check('4.2b two changes asked in one breath: one is opened, the other refused to wait its turn', both.filter((r) => r.isError && /One change at a time/.test(r.content)).length === 1 && !!one && where(P) === before, { both, title: one?.title });
  await page.keyboard.press('Escape');
  await closed();
  await tool('study_plan_change', { action: 'move_day', date: D1, to: D2 });
  await press('Move Tasks');
  must(await until(() => onDay(P, D1).length === 0, 8000), 'tomorrow\'s tasks moved');
  await sleep(600);
  await shot('4-moved-undo-toast');
  const toast = await page.evaluate(() => Array.from(document.querySelectorAll('button')).some((n) => n.getClientRects().length && (n.textContent || '').trim() === 'Undo' && !n.closest('[role="dialog"]')));
  check('4.3 his press moves them: tomorrow\'s tasks are on the other day, still Study\'s, Undo is kept and offered', d1.every((id) => onDay(P, D2).includes(id)) && tasksOf(P).every((t) => t.placed_by === 'study' && !t.pinned) && !!undoOf(P) && toast, { d2: onDay(P, D2), undo: undoOf(P), toast });
  const un = await tool('study_plan_change', { action: 'undo' });
  check('4.4 undo puts every task back exactly where it was', !un.isError && /Undone/.test(un.content) && where(P) === before && !undoOf(P), { content: un.content, same: where(P) === before });
  const un2 = await tool('study_plan_change', { action: 'undo' });
  check('4.5 undo with nothing kept says so and changes nothing', /Nothing to undo/.test(un2.content) && where(P) === before, un2);

  // 5. Time off.
  const off = await tool('study_plan_change', { action: 'time_off', date: D1, name: 'Dentist' });
  const bd = must(await until(async () => { const d = await dialog(); return d && d.title === 'Add Time Off' ? d : null; }), 'the Add Break dialog');
  await until(async () => /(go(es)? to (an)?other day|laid again around)/.test((await dialog())?.text || ''), 4000);
  await shot('5-time-off-preview');
  check('5.1 time_off opens Add Break filled in (name, first and last day) with what it would move, and nothing is saved', !off.isError && /Nothing has changed yet/.test(off.content) && (await field('study.plan.break.name')) === 'Dentist' && !!(await field('study.plan.break.start')) && bd.buttons.includes('Add') && bd.focus === 'Cancel' && breaksOf(P).length === 1 && where(P) === before, { content: off.content, name: await field('study.plan.break.name'), breaks: breaksOf(P).length });
  await press('Add');
  must(await until(() => breaksOf(P).length === 2, 8000), 'the break in the record');
  await sleep(500);
  check('5.2 his press adds the break and moves Study\'s tasks off its day', breaksOf(P).some((b) => b.name === 'Dentist' && b.start_date === D1 && b.end_date === D1) && onDay(P, D1).length === 0 && !!undoOf(P), { breaks: breaksOf(P), d1: onDay(P, D1) });
  await tool('study_plan_change', { action: 'undo' });
  check('5.3 undo takes the break away and puts the tasks back', breaksOf(P).length === 1 && where(P) === before, { breaks: breaksOf(P), same: where(P) === before });

  // 6. A day's hours, shown first.
  const dh = await tool('study_plan_change', { action: 'day_hours', date: D1, hours: 0 });
  const cd = must(await until(async () => { const d = await dialog(); return d && d.title === 'Change the Plan' ? d : null; }), 'the Change the Plan dialog');
  await sleep(300);
  await shot('6-day-off-preview');
  check('6.1 day_hours 0 opens Change the Plan: a day off, its tasks staying, the hours to spare now and after; nothing saved', !dh.isError && /would be a day off/.test(cd.text) && /stays? on it/.test(cd.text) && /No task moves\. Now: .* After: /.test(cd.text) && cd.buttons.includes('Take Day Off') && cd.modal === 'true' && cd.focus === 'Cancel' && daysOf(P).length === 0, { text: cd.text, days: daysOf(P) });
  await press('Take Day Off');
  must(await until(() => daysOf(P).some((d) => d.date === D1 && d.off === 1), 8000), 'the day off in the record');
  check('6.2 his press takes the day off; no task moved', where(P) === before && daysOf(P).length === 1, { days: daysOf(P) });

  // 7. Replan, now that tomorrow has work and no hours.
  const rp = await tool('study_plan_change', { action: 'replan' });
  const rd = must(await until(async () => { const d = await dialog(); return d && d.title === 'Replan' ? d : null; }), 'the Replan dialog');
  await sleep(300);
  await shot('7-replan-preview');
  check('7.1 replan opens Replan with the weeks as they would be, and nothing has moved', !rp.isError && /laid again over its days/.test(rp.content) && /Nothing has changed yet/.test(rp.content) && rd.buttons.includes('Replan') && where(P) === before, { content: rp.content.slice(0, 400) });
  await page.keyboard.press('Escape');
  await closed();
  const later = await tool('study_plan_change', { action: 'replan', date: D2 });
  const ld = must(await until(async () => { const d = await dialog(); return d && d.title === 'Replan' ? d : null; }), 'the Replan dialog, from a later day');
  check('7.2 replan from a later day leaves tomorrow alone: nothing to move', /nothing to move/.test(later.content) && /Nothing to move/.test(ld.text) && !ld.buttons.includes('Replan'), { content: later.content, text: ld.text });
  await page.keyboard.press('Escape');
  await closed();
  await tool('study_plan_change', { action: 'replan' });
  await press('Replan');
  must(await until(() => onDay(P, D1).length === 0, 8000), 'tomorrow emptied by Replan');
  check('7.3 his press replans: tomorrow, a day off, holds no task; Undo is kept', onDay(P, D1).length === 0 && !!undoOf(P), { undo: undoOf(P) });
  await tool('study_plan_change', { action: 'undo' });
  check('7.4 undo puts them back on tomorrow', where(P) === before, { same: where(P) === before });

  // 8. Hours given back, and the toast's Undo.
  await tool('study_plan_change', { action: 'day_hours', date: D1, hours: 1.5 });
  must(await until(async () => { const d = await dialog(); return d && d.title === 'Change the Plan' ? d : null; }), 'Change the Plan for the hours');
  await press('Set Hours');
  must(await until(() => daysOf(P).some((d) => d.date === D1 && d.hours === 1.5 && d.off === 0), 8000), 'the day\'s hours in the record');
  await press('Undo', { inDialog: false });
  const back = await until(() => daysOf(P).some((d) => d.date === D1 && d.off === 1), 8000);
  check('8.1 Set Hours saves the day\'s hours, and the Undo offered after puts the day back as it was (a day off)', !!back, daysOf(P));

  // 9. A weekday's hours and the exam date.
  const wk = await tool('study_plan_change', { action: 'weekday_hours', weekday: 'Sunday', hours: 4 });
  must(await until(async () => { const d = await dialog(); return d && /Sundays would have 4 h/.test(d.text) ? d : null; }), 'Change the Plan for Sundays');
  await shot('8-weekday-preview');
  await press('Set Hours');
  const sun = await until(() => JSON.parse(all('SELECT study_days_json FROM st_plans WHERE id = ?', [P])[0].study_days_json).Sun === 4, 8000);
  check('9.1 weekday_hours is shown, then saved at his press', !wk.isError && !!sun, { content: wk.content });
  const badExam = await tool('study_plan_change', { action: 'exam_date', date: addDays(today, -30) });
  check('9.2 an exam date before the plan starts is refused in words and opens nothing', badExam.isError && /must be after the plan starts/.test(badExam.content) && !(await dialog()), badExam);
  const ex = await tool('study_plan_change', { action: 'exam_date', date: addDays(EXAM, 7) });
  must(await until(async () => { const d = await dialog(); return d && /The exam would be on/.test(d.text) ? d : null; }), 'Change the Plan for the exam date');
  await press('Set Exam Date');
  const moved = await until(() => all('SELECT exam_date FROM st_plans WHERE id = ?', [P])[0].exam_date === addDays(EXAM, 7), 8000);
  check('9.3 exam_date is shown, then saved at his press', !ex.isError && !!moved, { content: ex.content });
  const bad = await tool('study_plan_change', { action: 'move_day', date: 'someday', to: D2 });
  check('9.4 a day it cannot read is refused with today\'s date, and opens nothing', bad.isError && /Could not read/.test(bad.content) && bad.content.includes(`(${today})`) && !(await dialog()), bad);

  // 10. Study off: its tools go with it.
  await setTool(STUDY, false, 'study.newPlan');
  const gone = await tool('study_plan');
  await setTool(STUDY, true, 'study.newPlan');
  const here = await tool('study_plan');
  check('10.1 Study turned off takes its plan tools away at once; turned on, they are back', gone.isError && /not found/.test(gone.content) && !here.isError && /Spring Sitting/.test(here.content), { gone: gone.content, here: here.content.slice(0, 120) });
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
