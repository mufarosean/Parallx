// study-progress-probe.mjs — Progress in the real app: the weeks, the papers, what is due again, the level
// with Cash Out, the quizzes, and the same hours and XP on Home and Plan.
//
// Boots the built app hidden on a copy of a workspace that holds a subject with a plan, papers and problems
// (given as a folder with `workspace` and `data`), writes work into Study's own tables with the app closed,
// and reads and presses the page.
//
//   node tests/probes/study-progress-probe.mjs <outDir> <base>   (or STUDY_BASE=<base>)
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { boot } from './mockup-app.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const base = process.argv[3] || process.env.STUDY_BASE;
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };

const workspace = path.join(root, 'workspace');
const file = path.join(workspace, '.parallx/extensions/study/data.db');
await fs.mkdir(path.join(root, 'app/ext'), { recursive: true });
if (base) {
  await fs.cp(path.join(base, 'workspace'), workspace, { recursive: true });
  await fs.cp(path.join(base, 'data'), path.join(root, 'app/data'), { recursive: true, filter: (f) => !/chromium-cache/.test(f) });
}
for (const e of await fs.readdir(path.join(repo, 'ext'))) await fs.symlink(path.join(repo, 'ext', e), path.join(root, 'app/ext', e), 'junction').catch(() => {});

const DAY = 86400000;
const local = (ms) => { const d = new Date(ms); const p = (v) => String(v).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const now = Date.now(); const today = local(now);

async function first() {
  const b = await boot(root);
  await b.page.evaluate(async () => { const s = window.__parallx_workbench__._services; const has = (id) => s.get({ id: 'ICommandService' }).hasCommand(id); await s.get({ id: 'IToolEnablementService' }).setEnablement('parallx-community.study', true); for (let i = 0; i < 80 && !has('study.openProgress'); i++) await new Promise((r) => setTimeout(r, 250)); });
  await b.wait(1500);
  await b.app.close();
}
// Opened once first, so Study's tables stand (and are this build's).
await first();

const d = new DatabaseSync(file);
if (!base) {
  const at = (n) => local(now + n * DAY);
  d.exec("INSERT INTO st_banks (id, name, kind, imported_at) VALUES (5, 'Exam 7', 'provider', 1); INSERT INTO st_subjects (id, name, bank_id, created_at, imported_at, papers_at, files_at) VALUES (1, 'Exam 7', 5, 1, 1, 1, 1)");
  d.exec("INSERT INTO st_import (key, state, note, at) VALUES ('subject:1', 'done', '', 1), ('plan:1', 'done', '', 1)");
  for (const [i, n] of ['Mack (1994)', 'Venter (1998)', 'Clark (2003)'].entries()) d.prepare('INSERT INTO st_papers (id, subject_id, name, ord, created_at) VALUES (?, 1, ?, ?, 1)').run(i + 1, n, i + 1);
  d.prepare("INSERT INTO st_plans (id, subject_id, page_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, 1, 'none', 'Spring', 1, ?, ?, 14, ?, 1)").run(at(-20), at(60), JSON.stringify({ Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 }));
}
const subject = d.prepare('SELECT id FROM st_subjects ORDER BY id LIMIT 1').get().id;
const paper = d.prepare('SELECT id FROM st_papers WHERE subject_id = ? AND removed = 0 ORDER BY ord LIMIT 1').get(subject).id;
d.prepare("UPDATE st_plans SET start_date = ? WHERE subject_id = ? AND start_date > ?").run(local(now - 20 * DAY), subject, local(now - 20 * DAY));
const ids = [];
for (let i = 0; i < 12; i++) {
  const q = Number(d.prepare("INSERT INTO st_questions (format, stem, answer, origin, paper_id, created_at) VALUES ('sheet', ?, '', 'sheet', ?, 1)").run(`Seeded problem ${i + 1}`, paper).lastInsertRowid);
  d.prepare("INSERT INTO st_sheets (question_id, workbook, source, grp) VALUES (?, '{}', 'rf', 'seeded')").run(q);
  ids.push(q);
}
const session = (name, start, end) => Number(d.prepare("INSERT INTO st_sessions (name, scope_json, mode, answer_format, size, started_at, finished_at) VALUES (?, ?, 'practice', 'type', 6, ?, ?)").run(name, JSON.stringify({ kind: 'quiz', subjectId: subject, questionIds: ids.slice(0, 6), materialIds: [], label: name }), start, end).lastInsertRowid);
const done = session('Seeded quiz', now - 8 * DAY, now - 8 * DAY + 60000);
const open = session('Seeded open quiz', now - DAY, 0);
ids.slice(0, 6).forEach((q, i) => {
  d.prepare("INSERT INTO st_session_items (session_id, question_id, draw, ord, format_used, status, answered_at) VALUES (?, ?, 0, ?, 'sheet', 'pending', 0)").run(done, q, i);
  d.prepare("INSERT INTO st_session_items (session_id, question_id, draw, ord, format_used, status, answered_at) VALUES (?, ?, 0, ?, 'sheet', 'pending', 0)").run(open, q, i);
  d.prepare("INSERT INTO st_sheet_work (question_id, session_id, started_at, updated_at, work, rating, completed, worked_at) VALUES (?, ?, ?, ?, '{}', ?, 1, ?)").run(q, done, now - 8 * DAY, now - 8 * DAY, ['easy', 'easy', 'easy', 'medium', 'hard', 'hard'][i], now - 8 * DAY);
});
const log = (day, source, minutes, slot = '') => d.prepare("INSERT INTO st_work_log (subject_id, paper_id, day, source, slot, kind, tool, minutes) VALUES (?, ?, ?, ?, ?, 'Problems', 'Seed', ?)").run(subject, paper, day, source, slot, minutes);
log(local(now - 8 * DAY), 'seed:a', 120); log(today, 'seed:a', 60);
d.close();
// Dollars per 100 XP.
const setRate = (page) => page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IConfigurationService' }).getConfiguration('study').update('xpCashRate', 5));

const b = await boot(root, { args: process.env.PROBE_SCALE ? [`--force-device-scale-factor=${process.env.PROBE_SCALE}`] : [] });
const { app, page, run, wait } = b;
const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
const until = async (fn, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await wait(150); } };
const text = (sel) => page.evaluate((s) => (document.querySelector(s)?.innerText || '').replace(/\s*\n\s*/g, ' | '), sel);
const card = (name) => page.evaluate((n) => { const c = [...document.querySelectorAll('.st-prog__card')].find((x) => new RegExp(n).test(x.getAttribute('aria-label')) && !x.hidden); return c ? c.innerText.replace(/\s*\n\s*/g, ' | ') : ''; }, name);
const press = async (sel) => { const at = await page.evaluate((s) => { const n = document.querySelector(s); if (!n) return null; n.scrollIntoView({ block: 'center' }); const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel); if (!at) return false; await page.mouse.click(at.x, at.y); await wait(700); return true; };
try {
  await until(() => page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('study.openProgress')), 30000);
  await setRate(page);
  await run('study.openProgress', { subjectId: subject });
  await until(async () => /Week 1/.test(await card('By Week')));
  await b.shot('progress');
  check('the weeks have their hours', /\b2\b/.test(await card('By Week')) , await card('By Week'));
  const table = await page.evaluate(() => [...document.querySelectorAll('.st-prog [role="table"] [role="row"]')].map((r) => [...r.children].map((c) => c.textContent)));
  check('the chart is a table for a screen reader', table[0]?.join() === 'Week,Dates,Hours' && table.length > 2, table);
  await press('[data-px-id="study.progress.measure"] [role="radio"]:nth-child(2), [data-px-id="study.progress.measure"] button:nth-child(2)');
  check('the switch shows the problems of a week', (await page.evaluate(() => [...document.querySelectorAll('.st-prog [role="table"] [role="cell"]:last-child')].map((x) => x.textContent))).includes('6'), await card('By Week'));
  check('a paper says how many are worked', /\d+ of \d+/.test(await card('By Paper')), await card('By Paper'));
  check('due again counts the hard and the medium', /\| 3 \|/.test(`${await card('Due Again')} |`) || /Due Again \| [3-9]/.test(await card('Due Again')), await card('Due Again'));
  const quizzes = await card('Past Quizzes');
  check('the open quiz is first, and a past one says its result', /Seeded open quiz \| Open \| 0 of 6/.test(quizzes) && /Seeded quiz \| 3 of 6/.test(quizzes), quizzes);
  const level = await card('^Level');
  const xp = /XP \| (\d+ of 300)/.exec(level)?.[1];
  check('the level has its XP and what is left to cash', !!xp && /To cash out \| \$\d/.test(level), level);
  await press('[data-px-id="study.progress.cashOut"]');
  const asked = await until(() => text('[role="dialog"], .parallx-modal-box'), 4000);
  check('Cash Out asks first', /Cash out \d+ XP for \$/.test(asked || ''), asked);
  await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button, .parallx-modal-box button')].find((x) => /^Cash Out$/.test(x.innerText.trim()))?.click());
  check('cashed out, nothing is left and the level stands', await until(async () => /To cash out \| \$0\.00/.test(await card('^Level')) && (await card('^Level')).includes(xp)), await card('^Level'));
  await press('.st-prog__paper');
  check('a paper opens Questions on it', /Questions/.test(await until(() => page.evaluate(() => document.querySelector('[aria-label="Study views"] [aria-current="page"]')?.innerText || '')) || ''), null);
  await run('study.openHome'); await wait(1500);
  const home = await text('.st-home__sofar');
  check('Home says the same XP', !!xp && home.includes(xp), home);
  check('Home counts the hours studied', /Hours \| 3(\.\d)? of/.test(home) || /Hours \| [3-9]/.test(home), home);
  await run('study.openProgress', { subjectId: subject }); await wait(1200);
  await press('[data-px-id="study.progress.quizDue"]');
  check('Quiz opens what is due', await until(() => page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IEditorGroupService' }).groups.flatMap((g) => g.model?.editors || []).some((e) => /:study:session-/.test(e.id)))), null);
  check('no error in the page', !errors.length, errors);
} finally { await app.close().catch(() => {}); }
console.log(`${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
