// @acceptance: Export to a Database… also writes the subject's plan, as a second database
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
// The request: today the export writes only the papers ("questions, tasks and
// plans are not exported"). When built:
//   1  A subject with a plan: Export makes "<Subject> Papers" as today and
//      "<Subject> Plan", one row per task of the current plan: its title, day,
//      paper (by name; empty with none), kind, minutes planned, done or not.
//   2  Export Again brings the plan database up to date, nothing twice: a tick,
//      a moved day, an added task; a task gone has its row marked Removed; the
//      row and the column he added stay.
//   3  A subject with no plan: the papers database only, no error.
//   4  The dialog says the plan is exported too; the message after says both.
//   5  The plan database in the Trash is made again; papers as before.
//   6  No page errors.
// Columns are found by what they hold; only "Removed" is found by name.
// Lines marked (holds today) are the ground: true before the build as well.
// The record is changed with SQL while the app is closed (a tick, a move, a
// task added and removed), and so are his own row and column and the Trash.
//
//   xvfb-run -a node tests/probes/study-export-plan-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot, messages } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'study-export-plan-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(appRoot, 'ext'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(repo, 'ext', 'study'), path.join(appRoot, 'ext', 'study'), 'junction');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache'), TZ: 'UTC' };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const must = (v, what) => { if (!v) throw new Error(`not found: ${what}`); return v; };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// ── The two files, read as the app left them ────────────────────────────────
const coreFile = path.join(workspace, '.parallx', 'data.db');
const studyFile = path.join(workspace, '.parallx', 'extensions', 'study', 'data.db');
function all(file, sql, params = []) {
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
function write(file, fn) { const d = new DatabaseSync(file); try { return fn((sql, ...p) => d.prepare(sql).run(...p)); } finally { d.close(); } }
const papersOf = (sid) => all(studyFile, 'SELECT id, name FROM st_papers WHERE subject_id = ? AND removed = 0 ORDER BY ord, id', [sid]);
const tasksOf = (planId) => all(studyFile, 'SELECT id, title, date, paper_id, kind, minutes_planned, done_at FROM st_tasks WHERE plan_id = ? ORDER BY id', [planId]);
/** The canvas's databases not in the Trash: [{ id, title }]. */
const dbs = () => all(coreFile, 'SELECT d.id, p.title FROM databases d JOIN pages p ON p.id = d.id WHERE p.is_archived = 0');
/** A database's columns and its rows (not in the Trash), each row with its cells by column id. */
function table(id) {
  const cols = all(coreFile, 'SELECT id, name, type FROM database_properties WHERE database_id = ? ORDER BY sort_order', [id]);
  const cells = all(coreFile, 'SELECT page_id, property_id, value FROM page_property_values WHERE database_id = ?', [id]);
  const rows = all(coreFile, 'SELECT p.id, p.title FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0 ORDER BY dp.sort_order, p.id', [id])
    .map((r) => ({ id: r.id, title: String(r.title).trim(), cells: Object.fromEntries(cells.filter((c) => c.page_id === r.id).map((c) => { let v = null; try { v = JSON.parse(c.value); } catch { v = c.value; } return [c.property_id, v]; })) }));
  return { id, cols, rows };
}
const empty = (v) => v == null || v === '' || v === false || (Array.isArray(v) && !v.length);
/** A cell as words: its value, with the title of any page it points at. */
function words(v) {
  if (empty(v)) return '';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s + all(coreFile, 'SELECT id, title FROM pages').filter((p) => s.includes(p.id)).map((p) => ` ${p.title}`).join('');
}
const yes = (v) => v === true || v === 1 || /^(yes|done)$/i.test(typeof v === 'string' ? v : '');
/** The row per paper of a papers database: ok when each paper has one row and there is no other. */
const papersRight = (id, sid) => { const got = table(id).rows.map((r) => r.title).sort(); const want = papersOf(sid).map((p) => p.name).sort(); return { ok: want.length > 0 && JSON.stringify(got) === JSON.stringify(want), rows: got, want }; };
/**
 * A plan database against the record's tasks: each task one row by its title,
 * and for each thing a row says, a column that holds it for every task.
 * `gone` are titles of tasks no longer in the plan, `his` titles of rows he added.
 */
function planRight(id, planId, sid, { gone = [], his = [] } = {}) {
  const t = table(id); const tasks = tasksOf(planId); const papers = papersOf(sid);
  const rowOf = (title) => t.rows.filter((r) => r.title === title);
  const once = tasks.every((x) => rowOf(x.title).length === 1);
  const extra = t.rows.map((r) => r.title).filter((x) => !tasks.some((k) => k.title === x) && !gone.includes(x) && !his.includes(x));
  const cell = (x, c) => (rowOf(x.title)[0] || { cells: {} }).cells[c.id];
  const holds = (fits) => t.cols.filter((c) => c.type !== 'title' && c.name !== 'Removed' && fits((x) => cell(x, c))).map((c) => c.name);
  const each = (fit) => (of) => tasks.every((x) => fit(x, of(x)));
  const found = {
    day: holds(each((x, v) => words(v).includes(x.date))),
    paper: holds(each((x, v) => { const p = papers.find((k) => k.id === x.paper_id); return p ? words(v).includes(p.name) && !papers.some((k) => k !== p && words(v).includes(k.name)) : empty(v); })),
    kind: holds((of) => tasks.every((a) => !empty(of(a)) && tasks.every((b) => (a.kind === b.kind) === (words(of(a)) === words(of(b)))))),
    minutes: holds(each((x, v) => typeof v !== 'boolean' && !empty(v) && Number(v) === Number(x.minutes_planned))),
    done: holds(each((x, v) => yes(v) === x.done_at > 0)),
  };
  const removedCol = t.cols.find((c) => c.name === 'Removed');
  const marked = t.rows.filter((r) => removedCol && yes(r.cells[removedCol.id])).map((r) => r.title).sort();
  const missing = Object.keys(found).filter((k) => !found[k].length);
  return { ok: tasks.length > 0 && once && !extra.length && !missing.length, rows: t.rows.length, tasks: tasks.length, eachTaskOneRow: once, rowsOfNoTask: extra, noColumnHolds: missing, found, marked, columns: t.cols.map((c) => c.name) };
}

// ── The app ─────────────────────────────────────────────────────────────────
let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx-community.study', true));
  must(await until(() => page.evaluate(() => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('study.exportToDatabase')), 60000), 'study.exportToDatabase');
  await sleep(2500);
}
const close = async () => { await app?.close().catch(() => {}); app = null; };
const run = (id, ...args) => { void page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); };
const shot = async (name) => { if (!(await screenshot(app, page, path.join(shots, `${name}.png`), { keepFocus: true }))) console.log(`   note: no screenshot ${name}`); };
/** The Export dialog as it shows: its words and its Export button, or null. */
const dialog = () => page.evaluate(() => {
  const d = Array.from(document.querySelectorAll('[role="dialog"]')).filter((n) => n.getClientRects().length && /Export to a Database/.test(n.innerText || '')).pop();
  const b = d && Array.from(d.querySelectorAll('button')).find((n) => !n.disabled && /^Export( Again)?$/.test((n.textContent || '').trim()));
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { text: d.innerText.replace(/\s+/g, ' '), button: b.textContent.trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
/** Export to a Database… on a subject, confirmed with the mouse on the dialog's own button; resolves once the canvas has settled. */
async function exportIt(subjectId, tag) {
  await messages(page);
  run('study.exportToDatabase', subjectId);
  const d = must(await until(dialog), `the Export dialog (${tag})`);
  await shot(`${tag}-dialog`);
  await page.mouse.click(d.x, d.y);
  const closed = !!(await until(async () => !(await dialog()), 20000, 200));
  const why = closed ? '' : await page.evaluate(() => document.querySelector('.st-ask__why')?.textContent || '');
  if (!closed) await page.keyboard.press('Escape');
  const size = () => JSON.stringify(all(coreFile, 'SELECT (SELECT COUNT(*) FROM pages) AS p, (SELECT COUNT(*) FROM page_property_values) AS v, (SELECT MAX(updated_at) FROM page_property_values) AS u'));
  let last = ''; let since = Date.now();
  await until(() => { const s = size(); if (s !== last) { last = s; since = Date.now(); } return Date.now() - since > 2000; }, 20000, 250);
  return { dialog: d.text, button: d.button, closed, why, said: (await messages(page)).join(' / ') };
}
const saysBoth = (s) => /\bplan\b/i.test(s) && /\bpapers?\b/i.test(s);

try {
  // ── Launch 1: Study on, so its tables are made; then the record, by SQL ───
  await launch();
  must(await until(() => all(studyFile, "SELECT name FROM sqlite_master WHERE name IN ('st_tasks', 'st_papers')").length === 2, 30000, 300), "Study's tables");
  await close();
  const now = Date.now();
  const S = write(studyFile, (q) => {
    const subject = (name, at) => Number(q('INSERT INTO st_subjects (name, created_at, imported_at, papers_at, files_at, questions_at) VALUES (?, ?, 1, 1, 1, 1)', name, at).lastInsertRowid);
    const paper = (sid, name, i) => Number(q("INSERT INTO st_papers (subject_id, name, section, ord, created_at) VALUES (?, ?, 'Section A', ?, ?)", sid, name, i, now).lastInsertRowid);
    const plan = (sid, name, start, exam) => Number(q("INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (?, ?, ?, ?, ?, 14, '{\"Mon\":2,\"Tue\":2,\"Wed\":2,\"Thu\":2,\"Fri\":2,\"Sat\":2,\"Sun\":2}', 1)", sid, name, now, start, exam).lastInsertRowid);
    const a = subject('Probe Exam', now - 2000); const b = subject('Bare Subject', now - 1000);
    const [mack, venter, clark] = ['Mack (1994)', 'Venter (1998)', 'Clark (2003)'].map((n, i) => paper(a, n, i + 1));
    ['Alpha (2001)', 'Beta (2002)'].forEach((n, i) => paper(b, n, i + 1));
    const p = plan(a, 'Spring sitting', day(-10), day(60)); const old = plan(a, 'Last sitting', day(-200), day(-100));
    const task = (planId, title, date, paperId, kind, minutes, done = 0) => q("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, minutes_planned, minutes_done, done_at, done_on, ord, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", planId, date, paperId, kind, title, minutes, done ? minutes : null, done ? now : 0, done ? day(0) : '', minutes, now);
    task(p, 'Read Mack pages 1 to 12', day(1), mack, 'read', 25, 1);
    task(p, 'Notes on Mack', day(1), mack, 'notes', 40);
    task(p, 'Venter problems 1 to 6', day(2), venter, 'problems', 55);
    task(p, 'Read Venter pages 1 to 8', day(3), venter, 'read', 70);
    task(p, 'Practice Exam 1', day(3), 0, 'exam', 90);
    task(old, 'Task of the last sitting', day(-120), mack, 'read', 30, 1);
    return { a, b, p, clark };
  });

  // ── Launch 2: the first export of each subject ────────────────────────────
  await launch();
  const before = dbs();
  const one = await exportIt(S.a, '1-first');
  const madeA = dbs().filter((d) => !before.some((k) => k.id === d.id));
  const papersDb = madeA.find((d) => d.title === 'Probe Exam Papers'); const planDb = madeA.find((d) => d.title === 'Probe Exam Plan');
  const first = planDb ? planRight(planDb.id, S.p, S.a) : null;
  check('0 ground (holds today): Export on the subject with a plan closes its dialog and makes "Probe Exam Papers", a row per paper', one.closed && !!papersDb && papersRight(papersDb.id, S.a).ok, { ...one, made: madeA.map((d) => d.title), papers: papersDb && papersRight(papersDb.id, S.a) });
  check('1.1 Export makes two databases, "Probe Exam Papers" and "Probe Exam Plan"', madeA.length === 2 && !!papersDb && !!planDb, { made: madeA.map((d) => d.title) });
  check('1.2 "Probe Exam Plan" has one row per task of the current plan (5, none of the last sitting\'s), each saying its title, day, paper (empty with none), kind, minutes planned and done', !!first && first.ok && first.rows === 5 && !first.marked.length, first || 'no plan database');
  check('4.1 the dialog said, before he confirmed, that the plan is exported too', one.button === 'Export' && /\bplan\b/i.test(one.dialog), { button: one.button, dialog: one.dialog });
  check('4.2 the message after the first export says what was done for the papers and for the plan', saysBoth(one.said), { said: one.said });
  if (planDb) { run('canvas.openPage', planDb.id); await sleep(3000); await shot('1-plan-database'); }
  const beforeB = dbs();
  const bare = await exportIt(S.b, '3-no-plan');
  const madeB = dbs().filter((d) => !beforeB.some((k) => k.id === d.id));
  check('3 (holds today) a subject with no plan: Export makes "Bare Subject Papers" with a row per paper, no other database, and no error', bare.closed && !bare.why && madeB.length === 1 && madeB[0].title === 'Bare Subject Papers' && papersRight(madeB[0].id, S.b).ok && !/\b(error|failed|could not)\b/i.test(bare.said), { ...bare, made: madeB.map((d) => d.title) });
  await close();

  // With the app closed: a tick, a move, a task added, a task gone; and in the plan database his own column (a note on one row) and his own row.
  const GONE = 'Read Venter pages 1 to 8'; const HIS = 'A row he added';
  write(studyFile, (q) => {
    q("UPDATE st_tasks SET done_at = ?, done_on = ?, minutes_done = 40, updated_at = ? WHERE plan_id = ? AND title = 'Notes on Mack'", now, day(0), now, S.p);
    q("UPDATE st_tasks SET date = ?, carried_from = date, placed_by = 'user', pinned = 1, updated_at = ? WHERE plan_id = ? AND title = 'Venter problems 1 to 6'", day(5), now, S.p);
    q("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, minutes_planned, ord, placed_by, updated_at) VALUES (?, ?, ?, 'notes', 'Notes on Clark', 15, 1, 'user', ?)", S.p, day(4), S.clark, now);
    q('DELETE FROM st_tasks WHERE plan_id = ? AND title = ?', S.p, GONE);
  });
  const noted = planDb ? table(planDb.id).rows.find((r) => r.title === 'Practice Exam 1') : null;
  if (planDb && noted) write(coreFile, (q) => {
    q("INSERT INTO database_properties (id, database_id, name, type, sort_order) VALUES ('probe-his-note', ?, 'His note', 'text', 99)", planDb.id);
    q("INSERT INTO page_property_values (page_id, property_id, database_id, value) VALUES (?, 'probe-his-note', ?, ?)", noted.id, planDb.id, JSON.stringify('keep me'));
    q("INSERT INTO pages (id, parent_id, title, sort_order) SELECT 'probe-his-row', parent_id, ?, 999 FROM pages WHERE id = ?", HIS, noted.id);
    q("INSERT INTO database_pages (database_id, page_id, sort_order) VALUES (?, 'probe-his-row', 999)", planDb.id);
  });

  // ── Launch 3: Export Again, twice ─────────────────────────────────────────
  await launch();
  const again = await exportIt(S.a, '2-again');
  const now3 = dbs();
  const second = planDb ? planRight(planDb.id, S.p, S.a, { gone: [GONE], his: [HIS] }) : null;
  const t3 = planDb ? table(planDb.id) : { rows: [], cols: [] };
  const hisNote = (t3.rows.find((r) => r.title === 'Practice Exam 1') || { cells: {} }).cells['probe-his-note'];
  check('2.1 Export Again makes no database more', !!planDb && now3.length === before.length + 3 && now3.some((d) => d.id === planDb.id), { databases: now3.map((d) => d.title) });
  check('2.2 Export Again: the ticked task shows done, the moved task its new day, the added task has a row, each task still one row (5 tasks, 7 rows)', !!second && second.ok && second.rows === 7, second || 'no plan database');
  check('2.3 Export Again: the row of the task no longer in the plan is still there and is the only one marked Removed', !!second && t3.rows.filter((r) => r.title === GONE).length === 1 && JSON.stringify(second.marked) === JSON.stringify([GONE]), second ? { marked: second.marked, rows: t3.rows.map((r) => r.title) } : 'no plan database');
  check('2.4 Export Again: the row he added and the column he added (with its note) stay as he made them', t3.rows.filter((r) => r.title === HIS).length === 1 && t3.cols.some((c) => c.name === 'His note') && hisNote === 'keep me', { rows: t3.rows.map((r) => r.title), columns: t3.cols.map((c) => c.name), note: hisNote ?? null });
  check('4.3 Export Again: the dialog names the plan, and the message after says what was done for the papers and for the plan', again.button === 'Export Again' && /\bplan\b/i.test(again.dialog) && saysBoth(again.said), again);
  const snap = () => JSON.stringify([dbs(), planDb && table(planDb.id), papersDb && table(papersDb.id)]);
  const was = snap();
  await exportIt(S.a, '2-again-twice');
  check('2.5 Export Again a second time in a row changes nothing in either database', !!planDb && snap() === was, { rows: planDb ? table(planDb.id).rows.map((r) => r.title) : 'no plan database' });
  check('5.1 (holds today) through the exports the papers database is the same one, a row per paper, none twice', !!papersDb && papersRight(papersDb.id, S.a).ok, papersDb ? papersRight(papersDb.id, S.a) : 'no papers database');
  await close();

  // ── Launch 4: the plan database in the Trash, then Export Again ───────────
  if (planDb) write(coreFile, (q) => { q('UPDATE pages SET is_archived = 1 WHERE id = ? OR id IN (SELECT page_id FROM database_pages WHERE database_id = ?)', planDb.id, planDb.id); });
  await launch();
  const before4 = dbs();
  await exportIt(S.a, '5-after-trash');
  const made4 = dbs().filter((d) => !before4.some((k) => k.id === d.id));
  const third = made4.length === 1 ? planRight(made4[0].id, S.p, S.a) : null;
  check('5.2 the plan database put in the Trash is made again: one new "Probe Exam Plan", a row per task of the plan (5), none marked Removed', !!planDb && made4.length === 1 && made4[0].title === 'Probe Exam Plan' && !!third && third.ok && third.rows === 5 && !third.marked.length, { made: made4.map((d) => d.title), plan: third });
  check('5.3 (holds today) the papers database is still the one made first, a row per paper', !!papersDb && dbs().some((d) => d.id === papersDb.id) && papersRight(papersDb.id, S.a).ok, papersDb ? papersRight(papersDb.id, S.a) : 'no papers database');
  await shot('5-after-trash');
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await shot('stopped'); } catch { /* no window */ }
} finally {
  await close();
}
check('6 no page errors', errors.length === 0, errors.slice(0, 8));
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
