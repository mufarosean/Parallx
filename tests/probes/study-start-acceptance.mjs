// @acceptance: Start on a task opens its material with a Study bar over it: the task named, a timer that counts his time (the core's idle-aware clock) and stops when idle or paused, the page reached against the task's pages (reported by the editor through its open-editor descriptor, which any editor may leave out), the last page offering to finish, Done ticking the task with the timer's minutes logged to the paper, a problems task counting the problems done in its tool, closing the material ending the session with its time logged and the task left where it is, the bar reached and named by the keys, Study off taking the bar at once; no page errors
// Written from the request alone, before the build (piece 6, the last of the
// Study rebuild), by a verifier that builds none of it. The builder does not
// edit this file: a check that is wrong is reported, not changed.
//
// The request (docs/MASTER_LIST.md, the Study rebuild). The seven pieces he
// agreed: "7. Start: the Study bar over the material, the timer, a task
// finishing from the page reached or the problems done." The six-piece order
// under "Build it all. No stops.": "6. Start: the Study bar, the timer, the
// page reached reported by any editor through its open-editor descriptor."
// The drawing he said go on (docs/study-one-system.html, step 2, "Unchanged
// from the first drawing"): "The material opens where you stopped, with the
// task riding along." Its bar: Pause, the timer "18:42 of 50 min", the task
// "Mack (1994) · read the guide, pages 12 to 31", Notes, "Page 19", Stop
// Here, Done. Its caption: "A timer, the task, and the paper's notes one
// press away, opened beside the guide. Reach page 31 and the task ticks
// itself with the real minutes; stop early and the rest moves to tomorrow."
// The first drawing's pick 2A: "Start opens the paper under a Study bar with
// a timer; the task ticks itself from the page reached or the problems done,
// and what is left moves on ... it needs a contribution point from the PDF
// viewer and Worksheets." His rule, agreed after both: "The system should not
// fight the user", read as "Study never reshuffles on its own. Unfinished
// work shows on the next study day as a carried row ...; nothing is dropped
// and no other day changes."
//
// The design as agreed (read, not built; scratchpad study-design.md, "D.
// Seams"): "Page reached: OpenEditorDescriptor (parallx.d.ts:1327) gains
// position?: { page: number; pages: number }. The PDF pane sets it where it
// already hears pagechanging (src/editor/panes/pdf/pdfEditorPane.ts:638),
// throttled, firing onDidChangeOpenEditors. Any editor may report one." The
// timer is the core's clock (api.work.createClock: counts while the surface
// shows and a key, click, tap or scroll came within the idle time, the
// setting clock.idleMinutes, 10 by default; a stretch that ends idle is
// taken back; createClockStatus says "Paused: no input for N minutes").
// st_paper_files.page_reached is the record's page reached of a file.
//
// What a person must find when the piece is done:
//
//   G   (ground, not in the request; holds before the build) Home lists
//       today's three tasks, each with Start.
//   S1  Start on "Read Mack (1994), pages 3 to 17" (by the mouse) opens
//       Mack's guide in front at page 3 (S1.1, a guard: it does so already);
//       a Study bar shows over the PDF naming the task (Mack and its last
//       page 17), with a Done control (S1.2).
//   S2  The bar's timer counts his time: four minutes with a key each
//       minute add 3:20 to 5:30 (S2.1); fourteen minutes with no input add
//       at most one minute, and the bar says the clock stopped (S2.2); keys
//       again and it counts again (S2.3); Pause, then three minutes of keys,
//       adds at most 10 s, and the control then resumes (S2.4); pressed, it
//       counts again (S2.5).
//   S3  The page reached: the PDF scrolled by the wheel to page 9 or more,
//       the bar shows that page within 3 s (S3.1); the PDF's open-editor
//       descriptor (IEditorService.getOpenEditors, what api.editors.
//       openEditors returns) holds position { page: that page, pages: 20 }
//       (S3.2); onDidChangeOpenEditors fired, and at its last firing the
//       descriptor already held that page (S3.3).
//   S4  Page 17 (the task's last) typed into the PDF's Page number: within
//       5 s the task is either ticked with an Undo on screen, or a new line
//       offers finishing (last page, finish, Done) and the task is not yet
//       ticked (S4.1). Which of the two is reported.
//   S5  Done, reached by Tab inside the bar and pressed by Enter (when S4
//       did not tick it already): the task is ticked in Study's record with
//       minutes_done the timer's own minutes (within 1.5), not the 90
//       planned (S5.1); the work log holds those minutes on Mack today,
//       counted once: at least them, at most them and the three paused
//       minutes Study's reading clock may count beside the bar (S5.2); the
//       bar goes (S5.3); Mack's guide's page reached in the
//       record is 17 (S5.4); Home shows the reading ticked and the week
//       line "<those minutes> min of" (S5.5).
//   S6  A second session: Start on "Read Clark (2003), pages 1 to 4"; a bar
//       naming Clark (S6.1); three minutes of keys, page 2 typed, then the
//       PDF's tab closed by its close button: the bar goes (S6.2); Clark's
//       reading is not ticked and is still on today (S6.3, a guard: Study
//       moved nothing by itself); its time is logged to Clark today, 2 to 5
//       minutes (S6.4, a guard: Study's reading clock, 32-work.js, already
//       logs time with a paper's PDF showing); Clark's guide's page reached
//       is 2 (S6.5).
//   S7  A problems task, "3 problems on Mack (1994)", is a quiz in Study
//       since 31 December 2026: Start opens it under the task's name with
//       three of Mack's problems and no bar over it, as it keeps its own time
//       (S7.1); one rated Easy, it is at "2 of 3" (S7.2); its tab closed, the
//       task is not ticked and Start opens the same quiz where he left it
//       (S7.3); all rated, the task is ticked by itself (S7.4).
//   S8  Keys: the bar, or the group it is, has a name (S8.1); from the PDF's
//       tab, Tab reaches a control in the bar (S8.2); its controls, each
//       reached by Tab, are named and include Pause, Stop and Done (S8.3);
//       each shows its focus (an outline or a ring) (S8.4).
//   S9  An editor that reports no position: during Clark's session a
//       Markdown file opened: its descriptor has no position and the list is
//       read with no error (S9.1); three minutes of keys there add at most
//       10 s to the bar's timer once back on Clark's PDF (S9.2).
//   S10 Study turned off with a bar showing: the bar goes within 5 s
//       (S10.1); the PDF stays open (S10.2); on again, Home opens (S10.3, a
//       guard).
//   S11 After a restart: Mack's reading ticked with the same minutes, and
//       Clark's logged time kept (S11.1).
//   S12 Kept as guards (hold before the build): Study's bundle names no
//       Worksheets or Flashcards command beyond flashcards.addCards and
//       worksheet.newCoverageQuizzes, and the PDF editor's type id no more
//       than the once it does today (S12.1); parallx.d.ts's
//       OpenEditorDescriptor declares position with page and pages (S12.2,
//       new).
//   Z   No page errors over the run (counted only on a run in which a check
//       of the new behaviour passed, so it fails before the build).
//
// How it runs. Zone America/Chicago. One workspace with three PDFs written
// by the probe (Mack's guide, 20 pages; Mack's paper, 8; Clark's summary, 6)
// and a Markdown file. First launch: Study and Worksheets on, Planner off,
// so Study makes its tables; closed. Then, with the app closed, Study's
// record as the other Study probes write it, four problems on Mack and two on
// Clark among it: subject "CAS Exam 7 (2027)", papers Mack (1994), Venter (1998), Clark
// (2003); Mack's guide and source and Clark's guide as its files; a plan
// "Spring Block" of two hours a day with today's tasks "Read Mack (1994),
// pages 3 to 17" (90 min), "3 problems on Mack (1994)" (45 min, count 3)
// and "Read Clark (2003), pages 1 to 4" (30 min), and tomorrow's reading.
// No task is ticked. The app opens again on it. Time passes on the page's
// clock, moved by the probe (Playwright's page.clock, installed before the
// first Start; time otherwise flows). "A key" is Shift. A run that crosses
// local midnight reads another today than the plan was written for: run it
// again.
//
//   node scripts/build.mjs && node scripts/bundle-study.mjs && xvfb-run -a node tests/probes/study-start-acceptance.mjs [outDir]
//
// Where a result is read from. Never from what the probe typed alone. The
// page: the bar (the smallest element holding both a control named Done and
// one named Pause or Resume, with the task's words in it), the PDF toolbar's
// "Page number", Home; the editor service's descriptors (getOpenEditors, the
// list the api returns as it is) and its onDidChangeOpenEditors; Study's
// record (<workspace>/.parallx/extensions/study/data.db: st_tasks,
// st_work_log, st_paper_files).
//
// How the request is read where it leaves room (told to the builder):
//   - "the bar over the material": anywhere over or above the material's
//     editor, visible while that editor is in front, not inside Study's own
//     tab; it holds Pause (Resume while paused), the timer, the task, the
//     page reached, Stop (a control beginning "Stop", the drawing's "Stop
//     Here") and Done
//   - "the timer": shown as m:ss or h:mm:ss in the bar (the drawing's
//     "18:42"). It is the core's clock, so idleness is the core's: with no
//     input for the idle time the stretch is taken back
//   - "the page reached against the task's pages": the bar shows "Page N"
//     (or "p. N", or "N of 17") for the page in front
//   - "a task finishing from the page reached": the drawing says it "ticks
//     itself with the real minutes"; the rule he agreed after it says the
//     system does not fight him. Both are accepted: ticked with an Undo on
//     screen, or an offer to finish he answers with Done. Never ticked with
//     no way back
//   - "stop early and the rest moves to tomorrow": against "Study never
//     reshuffles on its own"; the agreed rule wins: the task stays on its
//     day and carries as the record already carries unfinished work
//   - "logs time to the paper": a row of Study's work log on the paper, on
//     today, of the minutes the timer counted; a tick takes the timer's
//     minutes, not the planned ones
//   - "the page reached" kept: st_paper_files.page_reached of the file read,
//     since "The material opens where you stopped"
//   - "leaving the material ends the session": closing its tab. Showing
//     another tab is not leaving: the clock does not count while the
//     material is not in front, and whether the bar stays is the builder's
//   - "the problems done": problems rated in the tool during the session
//
// Not checked here: the Notes door on the bar (in the drawing, not in the
// request's words); a problems task finished from its last problem; the
// timer against the planned minutes ("of 50 min"); a real idle hour on the
// real clock, the window hidden; touch (touch-drag-probe and the keyboard
// audit cover the kit's controls); the look (screenshots in dark and light
// are taken and looked at; visual-consistency-probe reads it); Windows and
// his own Exam 7 workspace (only his machine can show them).
//
// Obsolete by this piece (found by reading, not run): none. No probe or test
// asserts that Start opens material with no bar, or that the open-editor
// descriptor has exactly its current fields: study-home-record-acceptance
// and study-doors-acceptance press Start and read what opened (the PDF's
// page, Flashcards' card, Worksheets' quiz), which still holds;
// study-papers-record-acceptance's page reached of 12 is written by that
// probe into the record and read by the Guide door, which this piece keeps.
//
// On the app as it was: run 2026-12-07 UTC (America/Chicago Sunday
// 2026-12-06) by the verifier on dev at 72c002e7 (piece 5 in), before any of
// piece 6 was built, built with npm run build and scripts/bundle-study.mjs,
// Linux under xvfb: 38 checks, 6 ok, 32 FAIL, no page errors, 82 s. The
// seeding held: Home showed the plan, today's three tasks each with Start,
// Mack's doors Guide "p. 1 of 20", Source, Problems "0 of 4 rated"; Start
// opened Mack's guide at page 3 and the problems task Worksheets' quiz of
// Mack's problems (screenshots looked at). Six hold already and are KEPT,
// not new; they are guards that must still hold after the build:
//   G1      the ground
//   S1.1    Start already opens the guide at the task's first page
//   S6.3    nothing ticks or moves Clark's reading: nothing does
//   S6.4    Study's reading clock already logs Clark's 3 minutes
//   S10.3   Study off and on, Home opens
//   S12.1   Study names no Worksheets or Flashcards command beyond the two,
//           and the PDF type once (32-work.js, the reading clock)
// Every check of the new behaviour failed, each for the reason it names: no
// element holds a Done and a Pause control over the PDF or the quiz (S1.2,
// S6.1, S7.1, and so S2, S4, S5.1, S5.3, S6.2, S7.2, S7.3, S8, S9.2, S10.1,
// S10.2, which need the bar); the descriptor has no position after the
// wheel took the PDF to page 9 (S3.2, S9.1), onDidChangeOpenEditors fired 6
// times with none (S3.3); nothing ticks Mack's reading, so the work log on
// Mack holds 0 (S5.2) and Home's week line stays "0 h of 14 h" (S5.5), and
// after the restart Mack is not ticked (S11.1); st_paper_files.page_reached
// stays 0 for Mack and Clark (S5.4, S6.5); parallx.d.ts has no position
// (S12.2); Z counts only with a new check passing. The PDF already sets its
// tab's status ("p. 17" in Open Editors); the position is the new, typed
// form of it.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { addProblems } from './study-setup-steps.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-start-acceptance'));
const ELECTRON = path.join(REPO, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
async function until(fn, ms = 5000, step = 150) {
  const end = Date.now() + ms;
  for (;;) {
    let v = null;
    try { v = await fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(step);
  }
}
function must(value, what) {
  if (!value) throw new Error(`could not find ${what}`);
  return value;
}

// ── The checks ────────────────────────────────────────────────────────────────
const results = [];
const KEPT = new Set(['G1', 'S1.1', 'S6.3', 'S6.4', 'S10.3', 'S12.1']);
function record(id, label, ok, got) {
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 700)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${label}${detail}`);
  results.push({ id, label, ok: !!ok });
}
const pageErrors = [];
async function check(id, label, fn) {
  const errs = pageErrors.length;
  try { const [ok, got] = await fn(); record(id, label, ok, got); } catch (err) { record(id, label, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
  if (pageErrors.length > errs) console.log(`       (page errors during ${id}: ${[...new Set(pageErrors.slice(errs))].map((e) => e.slice(0, 120)).join(' | ')})`);
}

// ── Dates ────────────────────────────────────────────────────────────────────
const DAY_MS = 86400000;
const ZONE = 'America/Chicago';
const utc = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const addDays = (s, n) => new Date(utc(s) + n * DAY_MS).toISOString().slice(0, 10);
const wdIndex = (s) => (new Date(utc(s)).getUTCDay() + 6) % 7;
const mondayOf = (s) => addDays(s, -wdIndex(s));
function todayIn(zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

// ── What is seeded ───────────────────────────────────────────────────────────
const STUDY = 'parallx-community.study';
const PLANNER = 'parallx.planner';
const WORKSHEET = 'parallx.worksheet';
const SUBJECT = 'CAS Exam 7 (2027)';
const PLAN = 'Spring Block';
const RF = 'Exam 7/Rising Fellow';
const FILES = {
  mackGuide: { rel: `${RF}/Study Guides/Mack 1994 Study Guide.pdf`, pages: 20, title: 'Mack 1994 Study Guide' },
  mackSource: { rel: `${RF}/Papers/Mack 1994.pdf`, pages: 8, title: 'Mack 1994, the paper' },
  clarkGuide: { rel: `${RF}/Study Guides/Clark Summary.pdf`, pages: 6, title: 'Clark Summary' },
};
const NOTES_MD = 'Exam 7/Reading Notes.md';
const PAPERS = [{ name: 'Mack (1994)' }, { name: 'Venter (1998)' }, { name: 'Clark (2003)' }];
const RULE = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
const T = todayIn(ZONE);
const START = addDays(mondayOf(T), -7);
const EXAM = addDays(mondayOf(T), 46);
const TASK = {
  mack: { title: 'Read Mack (1994), pages 3 to 17', kind: 'read', paper: 0, from: 3, to: 17, count: 0, minutes: 90, date: T },
  probs: { title: '3 problems on Mack (1994)', kind: 'problems', paper: 0, from: 0, to: 0, count: 3, minutes: 45, date: T },
  clark: { title: 'Read Clark (2003), pages 1 to 4', kind: 'read', paper: 2, from: 1, to: 4, count: 0, minutes: 30, date: T },
  later: { title: 'Read Mack (1994), pages 18 to 20', kind: 'read', paper: 0, from: 18, to: 20, count: 0, minutes: 30, date: addDays(T, 1) },
};
const TODAY_TITLES = [TASK.mack.title, TASK.probs.title, TASK.clark.title];

/** A real PDF: one line of text per page. */
function makePdf(pages) {
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((t, i) => {
    const s = `BT /F1 16 Tf 72 720 Td (${t.replace(/[\\()]/g, (ch) => `\\${ch}`)}) Tj ET`;
    objs[4 + 2 * i] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`;
    objs[5 + 2 * i] = `<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const offs = [];
  for (let k = 1; k < objs.length; k++) { offs[k] = Buffer.byteLength(out); out += `${k} 0 obj\n${objs[k]}\nendobj\n`; }
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offs.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

// ── Files ────────────────────────────────────────────────────────────────────
const studyFile = (ws) => path.join(ws, '.parallx', 'extensions', 'study', 'data.db');
function allOf(file, sql, params = []) {
  if (!existsSync(file)) return null;
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return null; } finally { d.close(); }
}
const studyAll = (ws, sql, params) => allOf(studyFile(ws), sql, params);
const recTask = (ws, id) => { const r = (studyAll(ws, 'SELECT id, date, kind, title, done_at, minutes_done, minutes_planned FROM st_tasks WHERE id = ?', [id]) || [])[0]; return r ? { ...r, done_at: Number(r.done_at) || 0, minutes_done: r.minutes_done === null ? null : Number(r.minutes_done) } : null; };
const logMinutes = (ws, paperId, day) => (studyAll(ws, 'SELECT minutes FROM st_work_log WHERE paper_id = ? AND day = ?', [paperId, day]) || []).reduce((a, r) => a + (Number(r.minutes) || 0), 0);
const pageReached = (ws, fileId) => Number((studyAll(ws, 'SELECT page_reached FROM st_paper_files WHERE id = ?', [fileId]) || [])[0]?.page_reached) || 0;

function seedStudy(ws) {
  const d = new DatabaseSync(studyFile(ws));
  try {
    if (d.prepare('SELECT COUNT(*) AS n FROM st_plans').get().n !== 0) throw new Error('a plan exists already in the base workspace');
    const now = Date.now();
    const sid = Number(d.prepare('INSERT INTO st_subjects (name, created_at, imported_at, questions_at) VALUES (?, ?, ?, ?)').run(SUBJECT, now - 9 * DAY_MS, now, now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`subject:${sid}`, now);
    const pid = PAPERS.map((p, i) => Number(d.prepare('INSERT INTO st_papers (subject_id, name, section, ord, guide_pages, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(sid, p.name, 'Estimation of Policy Liabilities', i + 1, i === 0 ? FILES.mackGuide.pages : i === 2 ? FILES.clarkGuide.pages : 0, now).lastInsertRowid));
    const file = d.prepare("INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, page_reached, ord) VALUES (?, ?, ?, ?, '', ?, ?, 0, ?)");
    const fid = {
      mackGuide: Number(file.run(sid, pid[0], 'guide', FILES.mackGuide.rel, FILES.mackGuide.title, FILES.mackGuide.pages, 1).lastInsertRowid),
      mackSource: Number(file.run(sid, pid[0], 'source', FILES.mackSource.rel, FILES.mackSource.title, FILES.mackSource.pages, 2).lastInsertRowid),
      clarkGuide: Number(file.run(sid, pid[2], 'guide', FILES.clarkGuide.rel, FILES.clarkGuide.title, FILES.clarkGuide.pages, 1).lastInsertRowid),
    };
    const planId = Number(d.prepare('INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(sid, PLAN, now - 8 * DAY_MS, START, EXAM, 14, JSON.stringify(RULE), JSON.stringify(pid), now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`plan:${planId}`, now);
    const phase = Number(d.prepare("INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, 'First Pass', 'read', ?, ?, 0, 1)").run(planId, START, addDays(EXAM, -1)).lastInsertRowid);
    const ins = d.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, '', ?, 'study', 0, ?, ?)");
    const tid = {};
    let ord = 0;
    for (const [k, t] of Object.entries(TASK)) tid[k] = Number(ins.run(planId, t.date, pid[t.paper], t.kind, t.title, t.from, t.to, t.count, t.minutes, ++ord, phase, now).lastInsertRowid);
    // The problems a task draws on are Study's own (31 December 2026): four on Mack, two on Clark.
    addProblems(d, [...[1, 2, 3, 4].map((n) => ({ paperId: pid[0], title: `RF Mack 1994 - ${n}` })), ...[1, 2].map((n) => ({ paperId: pid[2], title: `RF Clark - ${n}` }))]);
    return { sid, planId, pid, fid, tid };
  } finally { d.close(); }
}

// ── The page, read as a person and a screen reader do ───────────────────────
function installHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const accName = (n) => {
    if (!n || n.nodeType !== 1) return '';
    const by = n.getAttribute('aria-labelledby');
    if (by) { const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')); if (t) return t; }
    const al = norm(n.getAttribute('aria-label')); if (al) return al;
    if (n.tagName === 'INPUT' || n.tagName === 'SELECT' || n.tagName === 'TEXTAREA') {
      if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l && norm(l.textContent)) return norm(l.textContent); }
    } else if (norm(n.textContent)) return norm(n.textContent);
    return norm(n.getAttribute('title')) || norm(n.getAttribute('placeholder'));
  };
  const centre = (n) => { let r = n.getBoundingClientRect(); if (r.bottom < 0 || r.top > window.innerHeight) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); } return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const seen = (root) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !shown(n)) return;
      const block = !/^inline/.test(getComputedStyle(n).display);
      if (block) out.push('\n');
      if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `); else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    if (root) walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
  };
  const PRESSABLE = 'button, [role="button"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], a[href], input[type="checkbox"]';
  const editorPart = () => document.querySelector('[data-part-id="workbench.parts.editor"]') || document.body;
  const pane = () => Array.from(editorPart().querySelectorAll('.editor-pane-container')).find(shown) || editorPart();
  const inDialog = (n) => !!n.closest('[role="dialog"], .parallx-modal-box, [role="menu"]');
  /**
   * The Study bar: the smallest element holding both a control named Done and
   * one named Pause or Resume, visible, outside a dialog; `words` (folded) all
   * in its text. Null when there is none.
   */
  const barOf = (words = []) => {
    const ctl = Array.from(document.querySelectorAll(PRESSABLE)).filter((n) => shown(n) && !inDialog(n));
    const dones = ctl.filter((n) => /^done\b/i.test(accName(n)));
    const pauses = ctl.filter((n) => /^(pause|resume|continue|go on)\b/i.test(accName(n)));
    let best = null;
    for (const d of dones) {
      for (const p of pauses) {
        let a = d.parentElement;
        while (a && !a.contains(p)) a = a.parentElement;
        if (!a || a === document.body) continue;
        const t = fold(seen(a) + ' ' + Array.from(a.querySelectorAll('[aria-label]')).map((x) => x.getAttribute('aria-label')).join(' ') + ' ' + (a.getAttribute('aria-label') || ''));
        if (!words.every((w) => t.includes(fold(w)))) continue;
        if (!best || best.contains(a)) best = a;
      }
    }
    return best;
  };
  const namedGroup = (n) => {
    for (let a = n, i = 0; a && i < 4; a = a.parentElement, i++) {
      const role = a.getAttribute('role') || '';
      const name = norm(a.getAttribute('aria-label')) || (a.getAttribute('aria-labelledby') ? accName(a) : '');
      if (/^(toolbar|region|group|complementary|banner|status|form|navigation)$/.test(role) && name) return { role, name };
    }
    return null;
  };
  const focusRing = (n) => {
    const cs = getComputedStyle(n);
    const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
    const ring = cs.boxShadow && cs.boxShadow !== 'none';
    return outline || ring;
  };
  window.__sb = {
    text: () => seen(pane()),
    bar(words) {
      const b = barOf(words);
      if (!b) return null;
      const r = b.getBoundingClientRect();
      const studyTab = !!b.closest('.editor-pane-container') && /study/i.test(String(window.__parallx_workbench__._services.get({ id: 'IEditorService' }).activeEditor?.id || ''));
      return {
        text: seen(b), group: namedGroup(b), studyTab, rect: { x: r.x, y: r.y, w: r.width, h: r.height },
        controls: Array.from(b.querySelectorAll(PRESSABLE)).filter(shown).map((n) => ({ name: accName(n), ...centre(n) })),
      };
    },
    /** Words announced or shown in a status line anywhere: role status, alert, aria-live, toasts. */
    said: () => Array.from(document.querySelectorAll('[role="status"], [role="alert"], [aria-live], .parallx-notification, .ui-toast')).filter(shown).map((n) => norm(n.textContent)).filter(Boolean).join(' | '),
    undoShown: () => Array.from(document.querySelectorAll(PRESSABLE)).some((n) => shown(n) && /^undo\b/i.test(accName(n))),
    /** The Start control of the row of Home that holds `title` and no other of `titles`. */
    startOf(title, titles) {
      const hits = [];
      for (const n of pane().querySelectorAll(PRESSABLE)) {
        if (!shown(n) || !/^start\b/i.test(accName(n))) continue;
        for (let a = n.parentElement; a && a !== document.body; a = a.parentElement) {
          const t = norm(a.textContent); const has = titles.filter((x) => t.includes(x));
          if (has.length === 1) { if (has[0] === title) hits.push(centre(n)); break; }
          if (has.length > 1) break;
        }
      }
      return hits[0] || null;
    },
    /** The tick of the row that holds `title`: whether it is checked. Home draws its tick as a
     *  toggle button named by the task (aria-pressed), so that counts as a tick when its name
     *  starts with the title; a checkbox counts as before. */
    ticked(title, titles) {
      for (const n of pane().querySelectorAll('[role="checkbox"], input[type="checkbox"], button[aria-pressed], [role="button"][aria-pressed]')) {
        if (!shown(n)) continue;
        const toggle = n.hasAttribute('aria-pressed') && n.getAttribute('role') !== 'checkbox' && n.type !== 'checkbox';
        if (toggle && !accName(n).startsWith(title)) continue;
        for (let a = n.parentElement; a && a !== document.body; a = a.parentElement) {
          const t = norm(a.textContent); const has = titles.filter((x) => t.includes(x));
          if (has.length === 1) { if (has[0] === title) return toggle ? n.getAttribute('aria-pressed') === 'true' : (n.getAttribute('aria-checked') === 'true' || n.checked === true); break; }
          if (has.length > 1) break;
        }
      }
      return null;
    },
    pdfPage() { const i = Array.from(document.querySelectorAll('input[aria-label="Page number"]')).find(shown); return i ? Number(i.value) || null : null; },
    pdfPageField() { const i = Array.from(document.querySelectorAll('input[aria-label="Page number"]')).find(shown); return i ? centre(i) : null; },
    pdfPoint() { const v = Array.from(document.querySelectorAll('.pdf-viewer-container')).find(shown); if (!v) return null; const r = v.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 300) }; },
    /** The workbench's tabs: { label, active, x, y, close }. */
    tabs: () => Array.from(document.querySelectorAll('.editor-group .ui-tab')).filter((t) => shown(t) && !t.classList.contains('ui-tab--leaving')).map((t) => { const c = t.querySelector('.ui-tab-close'); return { label: norm(t.querySelector('.ui-tab-label')?.textContent), active: t.classList.contains('ui-tab--active'), ...centre(t), close: c ? (() => { const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })() : null }; }),
    active() { const e = window.__parallx_workbench__._services.get({ id: 'IEditorService' }).activeEditor; return e ? { id: String(e.id || ''), name: String(e.name || ''), typeId: String(e.typeId || '') } : null; },
    /** The open-editor descriptors as the api hands them out. */
    descriptors() {
      try { return { ok: true, list: JSON.parse(JSON.stringify(window.__parallx_workbench__._services.get({ id: 'IEditorService' }).getOpenEditors())) }; } catch (e) { return { ok: false, error: String(e) }; }
    },
    /** Listen to onDidChangeOpenEditors: each firing keeps the descriptors' positions at that moment. */
    listen() {
      const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
      window.__sbFires = [];
      window.__sbSub?.dispose?.();
      window.__sbSub = es.onDidChangeOpenEditors(() => { try { window.__sbFires.push(es.getOpenEditors().map((d) => ({ filePath: d.filePath || '', position: d.position ? { page: d.position.page, pages: d.position.pages } : null }))); } catch (e) { window.__sbFires.push(String(e)); } });
      return true;
    },
    fires: () => window.__sbFires || [],
    /** Where the focus is: its name, whether it is inside the bar, and whether it shows. */
    focus(words) {
      const a = document.activeElement;
      if (!a || a === document.body) return { name: '', inBar: false };
      const b = barOf(words);
      return { name: accName(a), tag: a.tagName, inBar: !!b && b.contains(a), ring: focusRing(a) };
    },
    /** Easy, among a problem's ratings. */
    rateEasy() {
      const e = Array.from(document.querySelectorAll('.st-problem__rate [data-value="easy"]')).find(shown);
      return e ? centre(e) : null;
    },
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
let shotN = 0;
async function launch(dir, workspace) {
  const appRoot = path.join(dir, 'app');
  await fs.mkdir(path.join(appRoot, 'data'), { recursive: true });
  await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: workspace }));
  const extDir = path.join(appRoot, 'ext');
  if (!existsSync(extDir)) {
    await fs.mkdir(extDir, { recursive: true });
    for (const d of await fs.readdir(path.join(REPO, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(REPO, 'ext', d.name), path.join(extDir, d.name), 'junction');
  }
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  Object.assign(env, { PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data', 'chromium-cache'), TZ: ZONE });
  const args = process.getuid?.() === 0 ? ['--no-sandbox', '.', '--mute-audio', '--disable-gpu'] : ['.', '--mute-audio', '--disable-gpu'];
  const app = await electron.launch({ executablePath: ELECTRON, args, cwd: REPO, env, timeout: 90_000 });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  const page = await app.firstWindow();
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await page.waitForTimeout(1_200);
  const set = (id, on) => page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
  const off = await set(PLANNER, false);
  if (off !== true) console.log(`   note: Planner could not be turned off: ${off}`);
  for (const id of [WORKSHEET, STUDY]) { const r = await set(id, true); if (r !== true) throw new Error(`${id} could not be turned on: ${r}`); }
  await waitStudy(page);
  await page.evaluate(installHelpers);
  return { app, page };
}
const waitStudy = (page) => page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 }).then(() => page.waitForTimeout(800));

function makeSession(dir, workspace) {
  const S = {
    dir, workspace, app: null, page: null, clockOn: false,
    async open() { const a = await launch(dir, workspace); S.app = a.app; S.page = a.page; S.clockOn = false; },
    async close() { try { await S.app?.close(); } catch { /* gone */ } S.app = null; S.page = null; },
    hasCommand: (id) => S.page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id),
    run: (id, ...args) => { void S.page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); },
    sb: (fn, ...args) => S.page.evaluate(({ fn, args }) => window.__sb[fn](...args), { fn, args }),
    shot: async (name) => { try { await fs.mkdir(path.join(OUT, 'shots'), { recursive: true }); const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    async setTool(id, on) {
      const r = await S.page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
      if (r !== true) throw new Error(`${id} could not be turned ${on ? 'on' : 'off'}: ${r}`);
      if (id === STUDY) { await until(async () => (await S.hasCommand('study.open')) === on, 30_000, 100); if (on) { await waitStudy(S.page); await S.page.evaluate(installHelpers); } }
      await sleep(300);
    },
  };
  return S;
}

// ── Time on the page's clock, and the timer the bar shows ───────────────────
const MIN = 60_000;
/** The page's clock, from now, or from 20:00 today when it is later than that: the run moves it about 40 minutes and must not cross midnight into another day. */
async function fakeClock(S) {
  if (S.clockOn) return;
  const time = await S.page.evaluate(() => { const n = new Date(); return Math.min(n.getTime(), new Date(n.getFullYear(), n.getMonth(), n.getDate(), 20, 0, 0).getTime()); });
  await S.page.clock.install({ time });
  S.clockOn = true;
}
/** `times` minutes, each followed by a key (none when `key` is false). */
async function minutes(S, times, key = true) {
  for (let i = 0; i < times; i++) {
    await S.page.clock.runFor(MIN);
    if (key) { await S.page.keyboard.press('Shift'); await sleep(60); }
  }
  await sleep(300);
}
/** The first m:ss or h:mm:ss in the bar's words, in seconds; null when none. */
function timerOf(bar) {
  if (!bar) return null;
  const m = String(bar.text).replace(/\n/g, ' ').match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
  if (!m) return null;
  return m[3] !== undefined ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
}
/** The page the bar names: "Page N", "p. N", or "N of <last>". */
function barPage(bar, last) {
  if (!bar) return null;
  const t = String(bar.text).replace(/\n/g, ' ');
  const m = t.match(/\bpage\s+(\d+)\b/i) || t.match(/\bp\.\s*(\d+)\b/) || t.match(new RegExp(`\\b(\\d+)\\s+of\\s+${last}\\b`));
  return m ? Number(m[1]) : null;
}
const W = { mack: ['Mack', '17'], probs: ['Mack', 'problem'], clark: ['Clark'] };
const bar = (S, words) => S.sb('bar', words);

// ── Steps a person takes ─────────────────────────────────────────────────────
async function openHome(S) {
  S.run('study.openHome');
  return until(async () => { const t = await S.sb('text'); return TODAY_TITLES.every((x) => t.includes(x)) ? t : null; }, 15_000, 200);
}
async function pressStart(S, title) {
  must(await openHome(S), 'Home listing today\'s tasks');
  const pt = must(await S.sb('startOf', title, TODAY_TITLES), `Start on "${title}" on Home`);
  await S.page.mouse.click(pt.x, pt.y);
}
async function tabOf(S, re) { return (await S.sb('tabs')).find((t) => re.test(t.label)) || null; }
async function showTab(S, re) { const t = must(await tabOf(S, re), `a tab matching ${re}`); await S.page.mouse.click(t.x, t.y); await sleep(500); }
async function typePage(S, n) {
  const f = must(await S.sb('pdfPageField'), 'the PDF toolbar\'s Page number');
  await S.page.mouse.click(f.x, f.y, { clickCount: 3 });
  await S.page.keyboard.press('Control+A');
  await S.page.keyboard.type(String(n));
  await S.page.keyboard.press('Enter');
  return until(async () => (await S.sb('pdfPage')) === n, 6000, 150);
}
const descOf = (list, rel) => (list || []).find((d) => String(d.filePath || '').replace(/\\/g, '/').endsWith(rel));
async function mode(S, m) {
  S.run('settings.openAppearance');
  await sleep(900);
  await S.page.evaluate((m) => Array.from(document.querySelectorAll(`[data-px-id="appearance.mode.${m}"]`)).find((e) => e.getClientRects().length)?.click(), m);
  await sleep(800);
  await S.page.keyboard.press('Escape');
  await sleep(300);
}

// ── The run ──────────────────────────────────────────────────────────────────
async function main() {
  await fs.rm(OUT, { recursive: true, force: true });
  const dir = path.join(OUT, 'run');
  const ws = path.join(dir, 'workspace');
  await fs.mkdir(path.join(ws, '.parallx'), { recursive: true });
  await fs.writeFile(path.join(ws, '.parallx', 'ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  for (const f of Object.values(FILES)) {
    const p = path.join(ws, f.rel);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, makePdf(Array.from({ length: f.pages }, (_, i) => `${f.title}, page ${i + 1} of ${f.pages}`)));
  }
  await fs.writeFile(path.join(ws, NOTES_MD), '# Reading notes\n\nMack: the chain ladder\'s three assumptions.\n');
  const S = makeSession(dir, ws);
  const t0 = Date.now();
  let seed = null;
  try {
    // First launch: each tool makes its tables.
    await S.open();
    must(await until(() => (studyAll(ws, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'st_tasks'") || [])[0]?.n === 1, 30_000, 250), 'Study\'s record');
    await sleep(1200);
    await S.close();
    seed = seedStudy(ws);
    await S.open();

    // ── Ground ──
    await check('G1', 'Home lists today\'s three tasks, each with Start', async () => {
      const t = await openHome(S);
      const starts = [];
      for (const x of TODAY_TITLES) starts.push(!!(await S.sb('startOf', x, TODAY_TITLES)));
      await S.shot('home');
      return [!!t && starts.every(Boolean), { listed: !!t, starts }];
    });

    // ── S1: Start on Mack's reading ──
    await fakeClock(S);
    await pressStart(S, TASK.mack.title);
    await check('S1.1', 'Start opens Mack\'s guide in front at the task\'s first page (3)', async () => {
      const pg = await until(async () => { const a = await S.sb('active'); const p = await S.sb('pdfPage'); return a && /Mack 1994 Study Guide/i.test(a.name) && p ? p : null; }, 15_000, 200);
      return [pg === TASK.mack.from, { page: pg, active: await S.sb('active') }];
    });
    await sleep(1200);
    await check('S1.2', 'a Study bar over the PDF names the task (Mack, its last page 17) and has Done', async () => {
      const b = await until(() => bar(S, W.mack), 8000, 200);
      await S.shot('bar-on-pdf-dark');
      const a = await S.sb('active');
      return [!!b && !b.studyTab && /Mack 1994 Study Guide/i.test(a?.name || ''), b ? { text: b.text, group: b.group, controls: b.controls.map((c) => c.name), active: a?.name } : 'no element holding both a Done and a Pause control with Mack and 17 in it'];
    });

    // ── S8: the keys (before the timer, while the bar is fresh) ──
    let barNames = [];
    await check('S8.1', 'the bar (or the group it is) has a name', async () => {
      const b = must(await bar(S, W.mack), 'the bar');
      return [!!b.group, b.group || { text: b.text.slice(0, 120) }];
    });
    await check('S8.2', 'from the PDF\'s tab, Tab reaches a control in the bar', async () => {
      must(await bar(S, W.mack), 'the bar');
      await showTab(S, /Mack 1994 Study Guide/i);
      const visited = [];
      for (let i = 0; i < 80; i++) {
        await S.page.keyboard.press('Tab');
        await sleep(40);
        const f = await S.sb('focus', W.mack);
        visited.push(f.name.slice(0, 30));
        if (f.inBar) return [true, { reachedAfter: i + 1, on: f.name }];
      }
      return [false, { visited: visited.slice(0, 30) }];
    });
    await check('S8.3', 'the bar\'s controls, reached by Tab, are named and include Pause, Stop and Done', async () => {
      const f0 = await S.sb('focus', W.mack);
      must(f0.inBar, 'the focus in the bar (S8.2)');
      const seenNames = []; const rings = [];
      let f = f0;
      for (let i = 0; i < 20 && f.inBar; i++) {
        seenNames.push(f.name); rings.push(f.ring);
        await S.page.keyboard.press('Tab');
        await sleep(40);
        f = await S.sb('focus', W.mack);
      }
      // And back the other way, to catch a control before the first reached.
      for (let i = 0; i < seenNames.length + 3; i++) { await S.page.keyboard.press('Shift+Tab'); await sleep(40); const g = await S.sb('focus', W.mack); if (g.inBar && !seenNames.includes(g.name)) { seenNames.push(g.name); rings.push(g.ring); } }
      barNames = seenNames.map((n, i) => ({ n, ring: rings[i] }));
      const named = seenNames.every((n) => n.length > 0);
      const has = (re) => seenNames.some((n) => re.test(n));
      return [named && has(/^(pause|resume)\b/i) && has(/^stop\b/i) && has(/^done\b/i), { reached: seenNames }];
    });
    await check('S8.4', 'each control of the bar shows its focus', async () => {
      if (!barNames.length) return [false, 'no control of the bar reached by Tab'];
      const bad = barNames.filter((x) => !x.ring).map((x) => x.n);
      return [bad.length === 0, bad.length ? { noRing: bad } : { all: barNames.length }];
    });

    // ── S2: the timer ──
    const pdfPt = await S.sb('pdfPoint');
    if (pdfPt) await S.page.mouse.click(pdfPt.x, pdfPt.y);
    let tA = null; let tB = null; let tC = null; let tD = null; let tE = null;
    await check('S2.1', 'four minutes with a key each minute add 3:20 to 5:30 to the bar\'s timer', async () => {
      tA = timerOf(await bar(S, W.mack));
      must(tA !== null, 'a timer (m:ss) on the bar');
      await minutes(S, 4);
      tB = timerOf(await bar(S, W.mack));
      return [tB !== null && tB - tA >= 200 && tB - tA <= 330, { before: tA, after: tB }];
    });
    await check('S2.2', 'a quarter of an hour on a page without a key is reading and counts; past half an hour the stretch is taken back, and the bar says the clock stopped', async () => {
      must(tB !== null, 'the timer of S2.1');
      // The idle time of a reading is thirty minutes (2027-01-02): a page of a paper is read without touching anything.
      await minutes(S, 14, false);
      const reading = timerOf(await bar(S, W.mack));
      await minutes(S, 20, false);
      const b = await bar(S, W.mack);
      tC = timerOf(b);
      const said = `${b ? b.text : ''} ${await S.sb('said')}`;
      const stopped = /no input|idle|not counted|stopped|paused/i.test(said);
      await S.shot('bar-idle');
      return [tC !== null && tC - tB <= 60 && stopped && reading - tB >= 780, { before: tB, reading, after: tC, stoppedLine: stopped, said: said.slice(0, 200) }];
    });
    await check('S2.3', 'keys again: two minutes with a key each add at least 1:30', async () => {
      must(tC !== null, 'the timer of S2.2');
      await S.page.keyboard.press('Shift');
      await minutes(S, 2);
      tD = timerOf(await bar(S, W.mack));
      return [tD !== null && tD - tC >= 90, { before: tC, after: tD }];
    });
    await check('S2.4', 'Pause, then three minutes of keys, adds at most 10 s; the control then resumes', async () => {
      const b = must(await bar(S, W.mack), 'the bar');
      const p = must(b.controls.find((c) => /^pause\b/i.test(c.name)), 'Pause on the bar');
      await S.page.mouse.click(p.x, p.y);
      await sleep(300);
      const t1 = timerOf(await bar(S, W.mack));
      await minutes(S, 3);
      const b2 = await bar(S, W.mack);
      tE = timerOf(b2);
      const resume = b2 && b2.controls.find((c) => /^(resume|continue|go on|start)\b/i.test(c.name));
      await S.shot('bar-paused');
      return [t1 !== null && tE !== null && tE - t1 <= 10 && !!resume, { atPause: t1, after: tE, resume: resume ? resume.name : null }];
    });
    await check('S2.5', 'pressed again, it counts: two minutes of keys add at least 1:30', async () => {
      const b = must(await bar(S, W.mack), 'the bar');
      const r = must(b.controls.find((c) => /^(resume|continue|go on|start)\b/i.test(c.name)), 'Resume on the bar');
      await S.page.mouse.click(r.x, r.y);
      await sleep(300);
      const t1 = timerOf(await bar(S, W.mack));
      await minutes(S, 2);
      const t2 = timerOf(await bar(S, W.mack));
      return [t1 !== null && t2 !== null && t2 - t1 >= 90, { atResume: t1, after: t2 }];
    });

    // ── S3: the page reached ──
    let reachedPage = null;
    await S.sb('listen');
    await check('S3.1', 'the PDF scrolled by the wheel to page 9 or more: the bar shows that page within 3 s', async () => {
      const pt = must(await S.sb('pdfPoint'), 'the PDF\'s pages');
      await S.page.mouse.move(pt.x, pt.y);
      for (let i = 0; i < 80; i++) {
        await S.page.mouse.wheel(0, 300);
        await sleep(70);
        if (((await S.sb('pdfPage')) || 0) >= 9) break;
      }
      await sleep(400);
      reachedPage = await S.sb('pdfPage');
      must(reachedPage >= 9, `the PDF at page 9 or more (it is at ${reachedPage})`);
      const shown = await until(async () => { const p = barPage(await bar(S, W.mack), 17); return p === reachedPage ? p : null; }, 3000, 150);
      const b = await bar(S, W.mack);
      await S.shot('bar-page-reached');
      return [shown === reachedPage, { pdf: reachedPage, bar: barPage(b, 17), text: b ? b.text : 'no bar' }];
    });
    await check('S3.2', 'the PDF\'s open-editor descriptor holds position { page: that page, pages: 20 }', async () => {
      must(reachedPage, 'the page of S3.1');
      const d = await S.sb('descriptors');
      const pdf = descOf(d.list, FILES.mackGuide.rel);
      return [!!pdf && !!pdf.position && pdf.position.page === reachedPage && pdf.position.pages === FILES.mackGuide.pages, { ok: d.ok, position: pdf ? pdf.position ?? 'none' : 'no descriptor of the PDF', want: { page: reachedPage, pages: FILES.mackGuide.pages } }];
    });
    await check('S3.3', 'onDidChangeOpenEditors fired, and at its last firing the descriptor held that page', async () => {
      const fires = await S.sb('fires');
      const last = [...fires].reverse().find((f) => Array.isArray(f) && descOf(f, FILES.mackGuide.rel));
      const pos = last ? descOf(last, FILES.mackGuide.rel).position : null;
      return [!!pos && pos.page === reachedPage, { fired: fires.length, lastPosition: pos, want: reachedPage }];
    });

    // ── S4: the last page ──
    const timerBeforeDone = { s: null };
    const barBeforeDone = !!(await bar(S, W.mack));
    let selfTicked = false;
    await check('S4.1', 'page 17 typed into Page number: the task ticks with an Undo on screen, or a new line offers finishing', async () => {
      const before = `${(await bar(S, W.mack))?.text || ''} ${await S.sb('said')}`;
      timerBeforeDone.s = timerOf(await bar(S, W.mack));
      // Reached with most of its time still to go, the end ticks nothing (2027-01-02): it is leafed to. With the time it takes, it does.
      must(await typePage(S, TASK.mack.to), 'the PDF at page 17'); await sleep(600);
      if (recTask(ws, seed.tid.mack)?.done_at) return [false, 'ticked by leafing to the end'];
      must(await typePage(S, TASK.mack.to - 2), 'the PDF at page 15'); await minutes(S, 30);
      timerBeforeDone.s = timerOf(await bar(S, W.mack));
      must(await typePage(S, TASK.mack.to), 'the PDF at page 17');
      const OFFER = /last page|finish|end of the reading|reached the end|mark (it )?done|all \d+ pages|done\?/i;
      const got = await until(async () => {
        const t = recTask(ws, seed.tid.mack);
        if (t && t.done_at) return { way: 'ticked', undo: await S.sb('undoShown') };
        const now = `${(await bar(S, W.mack))?.text || ''} ${await S.sb('said')}`;
        const m = now.match(OFFER);
        // A line that says the task was ticked ("…: done, 8 min. Ticked when you reached the end.") is the tick's own
        // announcement, not an offer: its record is read again on the next look.
        if (m && !OFFER.test(before) && !/\bticked\b/i.test(now)) return { way: 'offered', words: m[0] };
        return null;
      }, 5000, 200);
      await S.shot('bar-last-page');
      selfTicked = got?.way === 'ticked';
      return [!!got && (got.way === 'offered' || got.undo === true), got || { bar: (await bar(S, W.mack))?.text?.slice(0, 200) || 'no bar', said: (await S.sb('said')).slice(0, 200) }];
    });

    // ── S5: Done ──
    await check('S5.1', 'Done, by Tab and Enter: the task ticked with the timer\'s minutes (within 1.5), not the 90 planned', async () => {
      if (!selfTicked) {
        const b = must(await bar(S, W.mack), 'the bar');
        timerBeforeDone.s = timerOf(b) ?? timerBeforeDone.s;
        // From the PDF's tab, Tab until Done in the bar has the focus.
        await showTab(S, /Mack 1994 Study Guide/i);
        let on = await S.sb('focus', W.mack);
        for (let i = 0; i < 90 && !(on.inBar && /^done\b/i.test(on.name)); i++) { await S.page.keyboard.press('Tab'); await sleep(40); on = await S.sb('focus', W.mack); }
        must(on.inBar && /^done\b/i.test(on.name), 'Done reached by Tab in the bar');
        await S.page.keyboard.press('Enter');
      }
      const t = await until(() => { const x = recTask(ws, seed.tid.mack); return x && x.done_at ? x : null; }, 6000, 200);
      const want = timerBeforeDone.s === null ? null : timerBeforeDone.s / 60;
      return [!!t && want !== null && t.minutes_done !== null && Math.abs(t.minutes_done - want) <= 1.5 && t.minutes_done !== TASK.mack.minutes, { minutesDone: t ? t.minutes_done : 'not ticked', timerMinutes: want, selfTicked }];
    });
    await check('S5.2', 'the work log holds those minutes on Mack today, counted once', async () => {
      const t = recTask(ws, seed.tid.mack);
      await sleep(1500);
      const m = logMinutes(ws, seed.pid[0], T);
      // At least the timer's minutes; at most those and the 3 paused minutes the reading clock may count; never twice.
      return [!!t && t.minutes_done !== null && m > 0 && m >= t.minutes_done - 0.6 && m <= t.minutes_done + 4, { logged: m, minutesDone: t ? t.minutes_done : null }];
    });
    await check('S5.3', 'the bar goes after Done', async () => {
      must(barBeforeDone, 'a bar before Done');
      const gone = await until(async () => !(await bar(S, W.mack)), 4000, 200);
      return [!!gone, gone ? 'gone' : (await bar(S, W.mack))?.text?.slice(0, 160)];
    });
    await check('S5.4', 'Mack\'s guide\'s page reached in the record is 17', async () => {
      const p = await until(() => pageReached(ws, seed.fid.mackGuide) === TASK.mack.to, 4000, 200);
      return [!!p, { pageReached: pageReached(ws, seed.fid.mackGuide) }];
    });
    let homeWeek = '';
    await check('S5.5', 'Home shows the reading ticked and the hours of the week hold those minutes (in tenths of an hour)', async () => {
      const t = recTask(ws, seed.tid.mack);
      const text = must(await openHome(S), 'Home');
      const tick = await S.sb('ticked', TASK.mack.title, TODAY_TITLES);
      const m = t && t.minutes_done !== null ? Math.round(t.minutes_done) : -1;
      homeWeek = (text.match(/Hours This Week\s+(\d+(?:\.\d+)? of \d+(?:\.\d+)? h)\b/) || ['', ''])[1];
      await S.shot('home-after-done');
      return [tick === true && m >= 0 && homeWeek.startsWith(`${Math.round(m / 6) / 10} of `), { ticked: tick, weekLine: homeWeek, minutesDone: t ? t.minutes_done : null }];
    });

    // ── S6 and S9: Clark, closed ──
    await pressStart(S, TASK.clark.title);
    await until(async () => /Clark Summary/i.test((await S.sb('active'))?.name || '') && (await S.sb('pdfPage')), 15_000, 200);
    await sleep(1000);
    await check('S6.1', 'Start on Clark\'s reading: a bar naming Clark', async () => {
      const b = await until(() => bar(S, W.clark), 8000, 200);
      return [!!b, b ? b.text.slice(0, 200) : 'no bar'];
    });
    const cpt = await S.sb('pdfPoint');
    if (cpt) await S.page.mouse.click(cpt.x, cpt.y);
    await minutes(S, 3);
    await typePage(S, 2);
    await sleep(800);
    await check('S9.1', 'a Markdown file opened: its descriptor has no position, and the list reads with no error', async () => {
      const errs = pageErrors.length;
      S.run('file.openFile', path.join(ws, NOTES_MD));
      must(await until(async () => /Reading Notes/i.test((await S.sb('active'))?.name || ''), 10_000, 200), 'the Markdown file in front');
      await sleep(600);
      const d = await S.sb('descriptors');
      const md = descOf(d.list, NOTES_MD);
      const pdf = descOf(d.list, FILES.clarkGuide.rel);
      return [d.ok && !!md && (md.position === undefined || md.position === null) && pageErrors.length === errs && !!pdf?.position, { ok: d.ok, md: md ? (md.position ?? 'no position') : 'no descriptor', clarkPdf: pdf ? pdf.position ?? 'no position' : 'none', errors: pageErrors.length - errs }];
    });
    await check('S9.2', 'three minutes of keys on the Markdown file add at most 10 s to the bar\'s timer', async () => {
      await showTab(S, /Clark Summary/i);
      const t1 = timerOf(await bar(S, W.clark));
      must(t1 !== null, 'the timer on Clark\'s bar');
      await showTab(S, /Reading Notes/i);
      await minutes(S, 3);
      await showTab(S, /Clark Summary/i);
      await sleep(500);
      const t2 = timerOf(await bar(S, W.clark));
      return [t2 !== null && t2 - t1 <= 10, { before: t1, after: t2 }];
    });
    await check('S6.2', 'Clark\'s PDF tab closed by its close button: the bar goes', async () => {
      must(await bar(S, W.clark), 'a bar over Clark\'s PDF before its tab is closed');
      const tab = must(await tabOf(S, /Clark Summary/i), 'Clark\'s tab');
      await S.page.mouse.move(tab.x, tab.y);
      await sleep(200);
      const t2 = must(await tabOf(S, /Clark Summary/i), 'Clark\'s tab');
      if (t2.close) await S.page.mouse.click(t2.close.x, t2.close.y); else { await S.page.mouse.click(t2.x, t2.y); await S.page.keyboard.press('Control+W'); }
      must(await until(async () => !(await tabOf(S, /Clark Summary/i)), 5000, 200), 'Clark\'s tab closed');
      const gone = await until(async () => !(await bar(S, W.clark)), 4000, 200);
      return [!!gone, gone ? 'gone' : 'still shown'];
    });
    await check('S6.3', 'Clark\'s reading is not ticked and is still on today', async () => {
      const t = recTask(ws, seed.tid.clark);
      return [!!t && !t.done_at && t.date === T, t];
    });
    await check('S6.4', 'its time is logged to Clark today: 2 to 5 minutes', async () => {
      const m = await until(() => { const x = logMinutes(ws, seed.pid[2], T); return x > 0 ? x : null; }, 5000, 200);
      return [m !== null && m >= 2 && m <= 5, { logged: m ?? 0 }];
    });
    await check('S6.5', 'Clark\'s guide\'s page reached in the record is 2', async () => {
      const p = await until(() => pageReached(ws, seed.fid.clarkGuide) === 2, 4000, 200);
      return [!!p, { pageReached: pageReached(ws, seed.fid.clarkGuide) }];
    });

    // ── S7: a problems task ──
    await pressStart(S, TASK.probs.title);
    await sleep(2500);
    // The task is a quiz of Study's own (31 December 2026): it keeps its own time, so no Study bar is over it, and finished it ticks its task.
    const quizOf = () => (studyAll(ws, 'SELECT id, finished_at FROM st_sessions WHERE work_key = ?', [`task:${seed.tid.probs}`]) || [])[0] || null;
    const itemsOf = (id) => studyAll(ws, 'SELECT i.chosen, i.answered_at, q.format, q.paper_id FROM st_session_items i JOIN st_questions q ON q.id = i.question_id WHERE i.session_id = ? ORDER BY i.ord', [id]) || [];
    const vis = (css) => S.page.locator(css).locator('visible=true').first();
    const scopeLine = () => vis('.st-sess-tb__scope').innerText({ timeout: 2000 }).then(norm).catch(() => '');
    const problem = () => vis('.st-problem__title').innerText({ timeout: 2000 }).then(norm).catch(() => '');
    const rateEasy = async () => {
      const e = must(await until(() => S.sb('rateEasy'), 8000, 200), 'Easy among the problem\'s ratings');
      await S.page.mouse.click(e.x, e.y);
      await sleep(700);
    };
    let first = '';
    await check('S7.1', 'Start on "3 problems on Mack (1994)": a quiz of three of Mack\'s problems opens under the task\'s name, on the first one\'s sheet, with no bar over it (it keeps its own time)', async () => {
      const line = await until(async () => { const l = await scopeLine(); return l.includes(TASK.probs.title) ? l : null; }, 12_000, 200);
      first = await until(problem, 8000, 200) || '';
      await until(async () => (await S.page.locator('.st-problem__sheet canvas').locator('visible=true').count()) > 0, 10_000, 200);
      const sheet = await S.page.locator('.st-problem__sheet canvas').locator('visible=true').count();
      await S.shot('quiz-of-problems');
      const q = must(quizOf(), 'the quiz in the record, made for the task');
      const items = itemsOf(q.id);
      const b = await bar(S, W.probs);
      return [!!line && /\b1 of 3\b/.test(line) && !!first && sheet > 0 && !b && items.length === 3 && items.every((i) => i.format === 'sheet' && Number(i.paper_id) === seed.pid[0]), { line, first, sheet, bar: !!b, items }];
    });
    await check('S7.2', 'one problem rated Easy and Next: the quiz counts it (its second of three)', async () => {
      await rateEasy();
      await vis('[data-px-id="study.session.next"]').click();
      const line = await until(async () => { const l = await scopeLine(); return /\b2 of 3\b/.test(l) ? l : null; }, 6000, 200);
      const items = itemsOf(must(quizOf(), 'the quiz').id);
      return [!!line && items.filter((i) => i.chosen === 'easy').length === 1, { line: line || await scopeLine(), items }];
    });
    await check('S7.3', 'its tab closed: the task is not ticked, and Start opens the same quiz where he left it', async () => {
      const q = must(quizOf(), 'the quiz');
      const at = must(await until(problem, 5000, 200), 'the second problem');
      const tab = must((await S.sb('tabs')).find((t) => t.active), 'the quiz\'s tab');
      await S.page.mouse.move(tab.x, tab.y);
      await sleep(200);
      const c = must((await S.sb('tabs')).find((t) => t.active), 'the quiz\'s tab');
      if (c.close) await S.page.mouse.click(c.close.x, c.close.y); else await S.page.keyboard.press('Control+W');
      const gone = await until(async () => !(await scopeLine()), 5000, 200);
      const t = recTask(ws, seed.tid.probs);
      await pressStart(S, TASK.probs.title);
      const line = await until(async () => { const l = await scopeLine(); return /\b2 of 3\b/.test(l) ? l : null; }, 10_000, 200);
      const again = await until(problem, 8000, 200);
      const all = studyAll(ws, 'SELECT COUNT(*) AS n FROM st_sessions') || [];
      return [!!gone && !!t && !t.done_at && !!line && again === at && at !== first && quizOf()?.id === q.id, { gone: !!gone, ticked: !!t?.done_at, line, was: at, now: again, sessions: all[0]?.n }];
    });
    await check('S7.4', 'the other two rated: the quiz ends and the task is ticked by itself, with minutes', async () => {
      for (let i = 0; i < 2; i++) {
        await until(problem, 8000, 200);
        await rateEasy();
        await vis('[data-px-id="study.session.next"]').click();
        await sleep(1200);
      }
      const t = await until(() => { const x = recTask(ws, seed.tid.probs); return x && x.done_at ? x : null; }, 6000, 200);
      const q = quizOf();
      return [!!t && t.minutes_done >= 1 && !!q && Number(q.finished_at) > 0, { task: t || recTask(ws, seed.tid.probs), finished: q?.finished_at }];
    });

    // ── Light, then S10: Study off with a bar showing ──
    await pressStart(S, TASK.clark.title);
    await until(async () => /Clark Summary/i.test((await S.sb('active'))?.name || ''), 15_000, 200);
    await until(() => bar(S, W.clark), 8000, 200);
    await mode(S, 'light');
    if (await tabOf(S, /Clark Summary/i)) await showTab(S, /Clark Summary/i);
    await sleep(600);
    await S.shot('bar-on-pdf-light');
    await mode(S, 'dark');
    if (await tabOf(S, /Clark Summary/i)) await showTab(S, /Clark Summary/i);
    await sleep(600);
    let hadBar = !!(await bar(S, W.clark));
    await check('S10.1', 'Study turned off with a bar showing: the bar goes within 5 s', async () => {
      must(hadBar, 'a bar over Clark\'s PDF before Study is turned off');
      await S.setTool(STUDY, false);
      const gone = await until(async () => !(await S.page.evaluate(() => !!window.__sb && !!window.__sb.bar(['Clark']))), 5000, 200);
      return [!!gone, gone ? 'gone' : 'still shown'];
    });
    await check('S10.2', 'the PDF stays open', async () => {
      must(hadBar, 'the bar of S10.1');
      const t = await tabOf(S, /Clark Summary/i);
      return [!!t, (await S.sb('tabs')).map((x) => x.label)];
    });
    await check('S10.3', 'Study on again: Home opens', async () => {
      await S.setTool(STUDY, true);
      const t = await openHome(S);
      return [!!t, t ? 'Home' : 'no Home'];
    });

    // ── S11: after a restart ──
    const before = { mack: recTask(ws, seed.tid.mack), clarkLog: logMinutes(ws, seed.pid[2], T) };
    await S.close();
    await S.open();
    await check('S11.1', 'after a restart: Mack\'s reading ticked with the same minutes, Clark\'s time kept', async () => {
      const t = await openHome(S);
      const tick = await S.sb('ticked', TASK.mack.title, TODAY_TITLES);
      const m = recTask(ws, seed.tid.mack);
      const c = logMinutes(ws, seed.pid[2], T);
      const good = !!before.mack?.done_at && tick === true && m && m.minutes_done === before.mack.minutes_done && before.clarkLog > 0 && c === before.clarkLog;
      return [!!t && good, { ticked: tick, minutes: m?.minutes_done, before: before.mack?.minutes_done, clarkLog: c, clarkBefore: before.clarkLog }];
    });
  } catch (err) {
    console.log(`   run stopped: ${String((err && err.stack) || err).split('\n').slice(0, 3).join(' | ')}`);
    if (S.page) await S.shot('stopped');
  } finally {
    await S.close();
  }

  // ── S12: read in the files ──
  await check('S12.1', 'Study\'s bundle names no Worksheets or Flashcards command but the two it named before, and the PDF editor\'s type at most once', async () => {
    const src = readFileSync(path.join(REPO, 'ext', 'study', 'main.js'), 'utf8');
    const named = [...new Set((src.match(/['"`](?:worksheet|flashcards)\.[A-Za-z][\w.]*['"`]/g) || []).map((s) => s.slice(1, -1)))];
    const extra = named.filter((n) => !['flashcards.addCards', 'worksheet.newCoverageQuizzes'].includes(n));
    const pdf = (src.match(/parallx\.editor\.pdf/g) || []).length;
    return [extra.length === 0 && pdf <= 1, { extra, pdfTypeNamed: pdf }];
  });
  await check('S12.2', 'parallx.d.ts\'s OpenEditorDescriptor declares position with page and pages', async () => {
    const d = readFileSync(path.join(REPO, 'src', 'api', 'parallx.d.ts'), 'utf8');
    const at = d.indexOf('export interface OpenEditorDescriptor');
    const body = at >= 0 ? d.slice(at, d.indexOf('}', d.indexOf('{', at)) + 1) : '';
    return [/position\?\s*:\s*\{[^}]*\bpage\s*:\s*number[^}]*\bpages\s*:\s*number/.test(body), body ? body.match(/position[^\n]*/)?.[0] ?? 'no position' : 'no interface'];
  });

  const newPassed = results.some((r) => r.ok && !KEPT.has(r.id) && r.id !== 'S12.2');
  record('Z', 'no page errors over the run (counted with a check of the new behaviour passing)', newPassed && pageErrors.length === 0, { pageErrors: [...new Set(pageErrors)].slice(0, 6), newPassed });
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length} checks, ${results.length - fails} ok, ${fails} FAIL, ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(fails ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
