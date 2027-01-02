// study-xp-probe.mjs — Study's XP on Home: a row of "So Far" that says the level, the XP and
// what earned it, worked out from the subject's work log and the marks of its sessions.
//
// Boots the built app hidden with a new profile and workspace, turns Study on, writes a subject
// with the app closed, makes a plan through New Plan, then (closed again) writes work-log rows
// and two answers to one question, and reads Home.
//
//   npm run probes -- study-xp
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

try {
  await launch();
  await setTool(STUDY, true, 'study.newPlan');
  must(await until(() => all("SELECT name FROM sqlite_master WHERE name = 'st_paper_files'").length === 1, 30000, 300), 'Study\'s tables');
  await sleep(1500);
  await close();
  let sid = 0;
  { const d = new DatabaseSync(studyFile);
    try {
      const now = Date.now();
      sid = Number(d.prepare("INSERT INTO st_subjects (name, created_at, imported_at, papers_at, files_at, questions_at) VALUES ('Probe Exam', ?, 1, 1, 1, 1)").run(now).lastInsertRowid);
      [['Mack (1994)', 'mack1994', 40], ['Venter (1998)', 'venter1998', 30]].forEach(([name, key, pages], i) => { d.prepare('INSERT INTO st_papers (subject_id, name, ord, guide_pages, also_called, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(sid, name, i + 1, pages, key, now); });
    } finally { d.close(); } }

  await launch();
  must(await until(() => hasCommand('study.newPlan'), 60000), 'study.newPlan');
  await sleep(2500);
  const EXAM = addDays(new Date().toISOString().slice(0, 10), 60);
  await tool('study_plan_new', { subject: 'Probe Exam', name: 'Spring Sitting', exam: EXAM, hours: { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 }, phases: [{ name: 'Everything', from: new Date().toISOString().slice(0, 10), to: addDays(EXAM, -1), how: 'paper by paper', work: ['read', 'problems'] }] });
  must(await until(async () => { const d = await dialog(); return d && /Week 1\b/.test(d.text) ? d : null; }, 15000, 250), 'New Plan with the plan drawn');
  await press('Create');
  const plan = must(await until(() => all('SELECT * FROM st_plans WHERE exam_date = ?', [EXAM])[0], 20000, 200), 'the plan in the record');
  await sleep(3000);
  const soFar = () => page.evaluate(() => { const r = Array.from(document.querySelectorAll('[role="region"][aria-label="So Far"]')).find((n) => n.getClientRects().length); return r ? (r.innerText || '').replace(/\s+/g, ' ').trim() : null; });
  await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.openHome'));
  const before = must(await until(async () => { const t = await soFar(); return t && /Papers/.test(t) ? t : null; }, 20000, 300), 'Home with So Far');
  check('1. with nothing earned, So Far has no level row', !/Level \d|XP/.test(before), before);
  await close();

  // The work of the plan's first day: 12 problems in two hours, 31 of 40 cards kept, and a question missed then answered right.
  { const d = new DatabaseSync(studyFile, { enableForeignKeyConstraints: false });
    try {
      const log = d.prepare("INSERT INTO st_work_log (subject_id, paper_id, day, source, slot, kind, tool, minutes, items, right_n, origin, his, src_row) VALUES (?, 0, ?, 'probe:xp', ?, ?, 'Probe', ?, ?, ?, 'App', 0, '')");
      log.run(sid, plan.start_date, 'a', 'Problems', 120, 12, null);
      log.run(sid, plan.start_date, 'b', 'Cards', 30, 40, 31);
      const q = Number(d.prepare("INSERT INTO st_questions (format, stem, created_at) VALUES ('short', 'What is the chain ladder?', ?)").run(Date.now()).lastInsertRowid);
      [['wrong', 1000], ['right', 2000]].forEach(([result, at], i) => {
        const item = Number(d.prepare('INSERT INTO st_session_items (session_id, question_id, ord, answered_at) VALUES (9001, ?, ?, ?)').run(q, i, at).lastInsertRowid);
        d.prepare('INSERT INTO st_subject_marks (item_id, session_id, subject_id, row_id, correct, result) VALUES (?, 9001, ?, \'\', ?, ?)').run(item, sid, result === 'right' ? 1 : 0, result);
      });
    } finally { d.close(); } }

  await launch();
  must(await until(() => hasCommand('study.openHome'), 60000), 'study.openHome');
  await sleep(2500);
  await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('study.openHome'));
  const after = must(await until(async () => { const t = await soFar(); return t && /Papers/.test(t) ? t : null; }, 20000, 300), 'Home with So Far');
  const withXp = await until(async () => { const t = await soFar(); return t && /XP/.test(t) ? t : null; }, 10000, 300);
  // 12 x 10 + 31 x 2 + 10 + 25 = 217.
  check('2. So Far says the level and the XP: 217 of 300 XP', !!withXp && /Level 1\s+217 of 300 XP/.test(withXp), withXp || after);
  // What earned it was a sentence under the bar until Home was drawn again (2026-12-31).
  check('3. with no sentence under it', !!withXp && !/problems worked|cards kept|full day/.test(withXp), withXp || after);
  check('4. the rows the probe wrote are still in the work log: Study removed none of them', all("SELECT id FROM st_work_log WHERE source = 'probe:xp'").length === 2, all('SELECT source, kind, items FROM st_work_log'));
  await page.evaluate(() => { const r = document.querySelector('[role="region"][aria-label="So Far"]'); if (r) r.scrollIntoView({ block: 'center' }); });
  await sleep(2500);
  const fits = await page.evaluate(() => { const r = document.querySelector('[role="region"][aria-label="So Far"]'); const b = r.getBoundingClientRect(); return { inside: Array.from(r.querySelectorAll('*')).every((n) => { const x = n.getBoundingClientRect(); return x.right <= b.right + 1 && x.left >= b.left - 1; }), right: Math.round(b.right), window: innerWidth }; });
  check('4b. every line of So Far is inside its box, and the box inside the window', fits.inside && fits.right <= fits.window, fits);
  await shot('1-so-far-with-xp');
  check('5. no error in the page', errors.length === 0, errors);
} catch (e) {
  problems.push('stopped'); console.log(` FAIL the probe stopped: ${String(e && e.stack || e).slice(0, 600)}`);
} finally {
  await close();
}
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
