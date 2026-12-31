// @acceptance: Study keeps tasks and days in its own record and Home is the drawn one: the exam line, the weeks, the week as a strip of days, today's paper with its doors, tasks ticked, timed, reordered, moved, removed and added in place, the carried row, so far, the day closing; what he places stays placed
// Written from the request and the agreed drawing alone, before the build, by
// a verifier that builds none of it, and seen to fail on the app as it was
// (dev at e2c8a5d7, 2026-12-05). The builder does not edit this file: a check
// that is wrong is reported, not changed.
//
// The request (docs/MASTER_LIST.md, "The first drawing rejected too; redrawn
// as one system", "He said go on the second drawing" and "Build it all. No
// stops.", 2026-12-05; the drawing docs/study-one-system.html, its first
// window): "I open the app, navigate to Study, and I am taken to the home
// page. Home page lays out information about the exam, week X out of X weeks,
// phase 1, days to exam, progress so far, today's work. Maybe today I am
// studying Mack Chain Ladder, so the information needed is set up. I can click
// notes and be taken to the notes page, I can click material and be taken to
// the source/Rising Fellow material. I can click practice problems". "If we
// can make this more streamlined by not relying on canvas pages for this, then
// we do that. Logic for adding breaks, moving unfinished things, and even
// adding. ... user should have full control of that. The system should not
// fight the user." Piece 1 of the build, "Record and Home": Study keeps tasks
// and days in its own tables, imported once from the canvas databases and the
// old tick tables, never writing or deleting a canvas page; Home is the drawn
// one. A plan made the old way (the New Plan sheet, which stays for this
// piece) shows on the new Home after import.
//
// What a person must find when the piece is done (the letter is the
// statement; PARALLX_PROBE_ONLY=1,2,3 takes the runs of this file):
//
//   A  Study is opened from the activity bar and Home is in front.
//   B  The exam line, set as type: the exam's name, its date in words, "Week N
//      of M", today's phase, "D days to go", "X of Y h" this week.
//   C  A line of the weeks to the exam with the plan's phases named; the week
//      as a strip of seven days, Monday to Sunday, today marked, each day with
//      its hours (or off) and its paper.
//   D  Today's paper named, with its doors: Guide (its guide PDF, at a page),
//      Source (its source file), Notes (its page in Notes), Problems (its
//      problems in the tool that holds them). A door is there only while
//      something is behind it: no file, no door; the tool turned off, no door.
//      The plan's task for today is a line with a tick and its time.
//   E  Add Task puts a task he names on the day, as often as he likes.
//   F  A task is ticked by the keys and by a click and unticked; Study's own
//      record has the tick; a task is given minutes, and the hours this week
//      follow a ticked task's minutes.
//   G  A task is moved up by the keys alone; moved to tomorrow; removed.
//   H  Another day pressed on the strip shows that day; the day without hours
//      pressed shows a day off; "So far" has figures.
//   I  All of it is as he left it after the app is closed and opened, and
//      after Study is turned off and on.
//   J  The last task of today ticked, Home says "Done for today" with a line
//      for tomorrow; not before; still so after a restart.
//   K  A tick made the old way before the plan was imported shows ticked.
//      A paper with no source file and no problems has no Source and no
//      Problems door.
//   L  The next day, what was left undone (the plan's task and one he added)
//      is a carried row each, marked with its day, with Move to Today and
//      Tomorrow; each goes where he sends it and stays there over a restart.
//      Start on a reading from a later page opens the guide at that page.
//   N  With the plan's canvas page and its four databases in the Trash, Home
//      still shows the day and a tick still works and stays.
//   Z  Nothing Home did put a canvas page in the Trash, deleted one, or
//      changed the Tasks the plan wrote; no page errors.
//    0  is not in the request: the ground the other checks stand on (the app
//       as it is makes the subject, the problems, the plan and its Tasks as
//       the probe needs them). Its checks pass before the build and must go on
//       passing. Six more hold before the build because the old Home did them
//       too, and are printed with "(kept: …)": A2, D2, K1, L2, L3, Z1. Every
//       other check fails before the build.
//
// On the app as it was (e2c8a5d7, 2026-12-05, Linux, one run of 156 s):
// 48 checks, 10 ok, 38 FAIL. The ground 4 of 4 ok; the six kept 6 of 6 ok;
// the new behaviour 0 of 38 ok (Z2, no page errors, counts only on a run in
// which a check of the new behaviour passed, so it fails before the build).
//
// Re-based for piece 2 (2026-12-06, by the verifier; on dev at 57bf277e it was
// 0 of 48, its setup filling the old New Plan sheet, which piece 2 replaced):
//   - the plan is made through the New Plan… dialog (Name, Exam date, Start
//     date, the hours of each weekday; no Hours goal, no Work hours) and read
//     from Study's record (st_plans, st_plan_phases, st_plan_days, st_tasks:
//     the tasks Study placed, by date), where "the plan as New Plan wrote it"
//     used to be the canvas databases Plan, Week, Phases and Days. No check of
//     Home changed its meaning.
//   - 0.2 no longer wants today's reading to start at page 1: New Plan lays
//     the work from the plan's start (three days back), not from today.
//   - K1 was "a tick made the old way before the plan was imported shows
//     ticked" (st_task_marks, carried at the import of a canvas plan). A plan
//     made now is never imported, so the tick is written into st_tasks with
//     the app closed and K1 reads that Home shows it. The carrying of old
//     ticks is tested in tests/unit/studyRecordImport.test.ts.
//   - N1 and N2 were gone (their subject was a plan's canvas page and four
//     databases in the Trash, and a plan made now has none) and are back
//     (2026-12-06, asked by the caller) as run 3: a plan made the old way is
//     written with the app closed into the canvas (a page under the
//     subject's page with the four databases Plan, Week, Phases and Days and
//     their columns as stPlanColumns gives them) and st_plans, in the shape
//     of tests/unit/fixtures/studyOldPlan.ts; the app imports it into the
//     record; the plan's page and everything under it are put in the Trash
//     (is_archived, as the Trash does) with the app closed; then N1, Home
//     still shows today's tasks, and N2, a tick works and stays over a
//     restart. Both hold on the app as it is (the import is built) and are
//     printed as kept.
//   - makePlan passes a preview step (Preview, Next, Continue, See Plan,
//     Show Plan) before Create where the dialog has one, and sets a date in
//     the kit's date field (button.px-pickfield: pressed, the month's field
//     typed YYYY-MM-DD, Enter) where the dialog uses it: New Plan's second
//     round asks for both, and the Home checks do not test them. Z1's "the plan's Days hold the Tasks New Plan wrote" now
//     reads the record: the tasks Study placed are on the days it put them.
// Where the header below speaks of the sheet, Days or Tasks cells, read it so.
// On 57bf277e after this: 46 checks. On e79645b6 with run 3 (2026-12-06,
// Linux; runs 1 and 3 in America/Chicago, a Sunday; one run of 119 s): 49
// checks, 49 ok: the ground 5 of 5 (0.5 is run 3's: the old plan imported),
// kept 8 of 8 (A2 D2 K1 L2 L3 Z1 N1 N2), the rest 36 of 36, every check of
// before keeping its result. PARALLX_PROBE_ONLY=1,2,3 takes the runs.
//
// Re-based for piece 3 (2026-12-06, by a second verifier; on dev at baf21af0
// it was 0 of 49: makeSubject waited for New Subject to make the subject's
// canvas page with Units and Materials, which piece 3 removes on purpose):
//   - the subject is still made through the New Subject… sheet, and is read
//     from Study's record (st_subjects, st_papers, st_paper_files) where it
//     was read from the canvas page, its Units and its Materials: "the units"
//     are the record's papers in order, "a paper's material" its file rows.
//   - New Subject makes no notes page now, so in runs 1 and 2 Mack's notes
//     page is made in the base as a person makes it: Papers, Mack (1994),
//     Make Notes Page. 0.1 asked for a Notes page of every paper; it now asks
//     that Mack's, the one Home's Notes door opens (D5, K2, D7), is in the
//     record and alive in the canvas. D5 reads the page from the record
//     (st_papers.notes_page_id) where it read the Notes database's row.
//   - 0.3's "no paper has a source file" reads no file row of kind source,
//     where it read no "Papers/" path in the Materials column.
//   - run 3 seeds his real data's shape: with the app closed, the subject New
//     Subject wrote is turned back into what an older build left (a canvas
//     page with a Units database: Order, Section, Guide Pages; the record's
//     papers and files taken out, the subject not imported), the old plan
//     under that page, so the app carries the subject, then the plan, once.
//     Without the Units the old plan places no task (29-plan-carry.js reads
//     them) and 0.5 fails: that was the probe's ground, not the app.
// On baf21af0 after this (Linux, 126 s): 49 checks, 49 ok (ground 5 of 5,
// kept 8 of 8, the rest 36 of 36). No check changed what it holds Home to.
//
// How it runs. Two workspaces, each made once by the app itself through its
// own sheets (New Subject… from a syllabus and a folder of Rising Fellow
// files, a scripted model standing in for the owner's to read the syllabus:
// the plumbing only; New Plan… with the phases as it proposes them), then
// copied for the run. Everything on Home is done with the real mouse and keys.
//
//   full (run 1, America/Chicago, today B). Mack (1994) is the first paper,
//        its guide 240 pages, with a source file (Papers/Mack 1994.pdf) and
//        four problems in Worksheets (written into Worksheets' own table with
//        the app closed, under its key for the paper). The plan starts B-3,
//        exam B+25, three hours a day, none on the weekday of B-2. Today's
//        Tasks, as New Plan wrote them, are one reading of Mack from page 1;
//        tomorrow's are Mack's too.
//   bare (run 2, Pacific/Pago_Pago, today E). Mack's guide is three pages, no
//        paper has a source file, Worksheets holds no problem. Before the
//        plan is made, with the app closed, one tick is written the old way
//        (st_task_marks: plan 1, E, "read|Mack (1994)"). The plan starts E,
//        exam E+30: E's Tasks are Mack's reading and a reading of Venter.
//        The run then opens the app in Pacific/Kiritimati, 25 hours on in
//        local dates: today is L, after E. (Linux and macOS; Windows keeps
//        its own zone, so run 2 fails there at 0.4.)
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-home-record-acceptance.mjs [outDir]
//
// A run across local midnight (of Chicago in run 1, of Pago Pago between the
// base and run 2) reads another today than the plan was made for: run it
// again. Between 23:00 and midnight in Pago Pago, L is two days after E and
// 0.4 can fail.
//
// Where a result is read from. Never from what the probe typed alone. The
// plan as New Plan wrote it (today's Tasks, the phases, the hours of each
// day) from the workspace's database file (<workspace>/.parallx/data.db);
// what Home shows from the page (the words a person sees, headings, the
// controls' spoken names and states, their order in the document); what
// opened from the editor service, the tabs and the PDF toolbar's "Page
// number"; Study's own record from its file
// (<workspace>/.parallx/extensions/study/data.db, table st_tasks: date,
// title, done_at).
//
// What the probe holds on to (the builder keeps these, or the check fails):
//   - as today: New Subject and New Plan (the sheets' fields), which still
//     write the plan's page with Plan, Week, Phases and Days, Days holding
//     each day's Tasks in the old words ("Read <paper>, pages a to b"): that
//     is the plan "made the old way", and the reference for what Home shows;
//     study.openHome opens Home; home.open the app's Home; the PDF toolbar's
//     "Page number"; Worksheets' problem sheet with its "Rate this problem"
//   - Study's Home is an editor of Study (its id begins with Study's tool id)
//   - a task is a line with one tick control ([role="checkbox"],
//     input[type="checkbox"], [role="switch"] or an element with aria-pressed)
//     whose spoken name holds the task's key words (letters and digits, case
//     and punctuation aside): for a reading "read" and "pages a to b", for a
//     task he added its title. The line's other controls (minutes, menu,
//     Start) are inside the block around the tick that holds no other tick
//     and no heading
//   - the exam line's words: "Week N of M", "D days to go", "X of Y h" next
//     to "this week" (X in hours, or minutes said as "30 min"); the exam date
//     with its month in letters and its year
//   - the weeks line is an element (not a control) with an aria-label that
//     holds "week", with one child or list item per week, or aria-valuemax M,
//     or "N of M" in its name
//   - a day of the strip is a button, tab, option or radio whose name or
//     words hold its weekday ("Sat" or "Saturday") and its day of the month;
//     the day shown is marked aria-current, aria-selected, aria-pressed or
//     aria-checked; a day with hours says them ("3 h"), a day without says
//     off, rest or free
//   - today's paper is in a heading (h1 to h6 or role heading); a door is a
//     button or link, no tick, whose name begins with Guide, Source, Notes or
//     Problems (a figure may follow: "Guide p. 11 of 31")
//   - "Add Task" is a button named so; it gives a field (the focus in it, a
//     dialog, or a field on Home named for the task); Enter, or a button Add /
//     Save / Done, adds it
//   - minutes: a field on the task's line, or a control on it naming its
//     minutes, or a menu item with "minutes" in it, then a field; after, the
//     line says "N min" or the field holds N
//   - a task's menu: a button on its line with aria-haspopup (or named More,
//     Actions, Options, …), else a right click on the task; its items are
//     [role="menuitem"]: one with "Tomorrow" in it (or behind one beginning
//     "Move"), one beginning Remove or Delete; a question after is answered
//     yes
//   - moving by keys, any of: Alt+ArrowUp with the focus on a control of the
//     task's line; Space, ArrowUp, Space on a handle named for moving; "Move
//     Up" chosen by keys in the task's menu
//   - a carried row: a button whose name begins "Move to Today" and beside
//     it one beginning "Tomorrow" (or "Move to Tomorrow"), in a block that
//     holds the task's words and its day (the weekday's name, "yesterday" or
//     the date)
//   - the next task's control: a button on its line beginning Start or Open
//   - "So far" as a line of its own, with "k of 5 papers" and "Hours x of y"
//     (as drawn); "Done for today" in those words; a line holding "Tomorrow"
//     that names tomorrow's paper
//
// How the request is read where it leaves room (told to the builder):
//   - "the exam's name": the subject's name (or "Exam 7") in a heading
//   - "Week N of M": Monday-based weeks; N from the week of the plan's start,
//     M to the week of the exam (one fewer is taken too when the exam is on a
//     Monday)
//   - "hours this week": Y the planned hours of the plan's days in this
//     Monday-to-Sunday week; X the minutes of the tasks ticked in it
//   - "press a day to show it": Home then lists that day's tasks in place of
//     today's, and the day is the marked one
//   - "a door only shows when there is something behind it": no source file
//     and no syllabus link, no Source door; no problem of the paper in any
//     tool, or the tool off, no Problems door
//   - "Guide at a page": the Guide door opens the guide PDF showing a page;
//     which page is not held to before the viewer reports the page reached
//     (a later piece). A reading's own Start opens at its first page
//   - "what he places stays placed": the order, the day and the minutes he
//     gave are the same after a restart, a carried task he sent somewhere is
//     not carried again, and a task he added and left undone is carried, not
//     dropped and not moved by Study
//   - "no canvas database row is needed for a tick": the tick is in st_tasks,
//     no row is added to the old st_task_marks, and with the plan's canvas
//     pages in the Trash a tick still works and stays
//
// Not checked here: a move by drag (the mouse or a finger; touch-drag-probe
// is the place); moving a task to a day he picks other than tomorrow; a task
// edited in place (its words); a day with
// tasks of two papers ("today's paper" is then not defined by the request);
// the Flashcards count; problems, practice exam and quiz tasks opened from
// Home (no such task falls on today in these plans); "Day 1 of 3 on this
// paper", "Open <paper>" and "N hours to spare" of the drawing; the import of
// a workspace made by an older build (old moves, st_task_moves, and Work Log
// rows), and a second import doing nothing; the look of Home (light, dark,
// narrow), which visual-consistency-probe and keyboard-audit-probe read; a
// real model.
//
// Retires: (for the caller to apply with the build; nothing is deleted by
// this commit, because the unit files import functions that exist until the
// build and the stop hook runs them. H3 was added here for the one guard the
// old checks had that this probe lacked: a day without hours shown as off.)
//
//   tests/probes/study-today-acceptance.mjs, the whole file. It guarded the
//     old Home's day: today's tasks with ticks, minutes, Open at the page,
//     carried rows, Move to Today, a rest day, ticks kept in st_task_marks.
//     It already fails at its setup on the app as it is (23 of 24: its plan
//     wants a Phases row "Start to exam" that New Plan no longer writes).
//     What Home must still do is here: D2, F1 to F4, K1, L1 to L5, H3.
//   tests/probes/study-journey-acceptance.mjs, the whole file. A1 to A8 (the
//     old day loop: a tick writing a Work Log row in the canvas, the app
//     Home's card, Open on an exam, problems and quiz task) pass today; B, C
//     and D (12 checks) were never built and fail. The Work Log row per tick
//     is what this piece ends; the app Home's card is A2 here; exam, problems
//     and quiz tasks opened from Home are not checked here (see Not checked)
//     and are owed by the piece that makes those tasks.
//   tests/probes/study-walk-acceptance.mjs: retire only its phases 1, 2, 5
//     and checks 7.3 to 7.6 (the plan's canvas databases read back and the
//     plan tab's week). Its phases 3, 4, 6, 8 and checks 9.2 to 9.4 (New
//     Subject's units, Remove Unit, Find Matches, the idle clock, Enter
//     starting) guard things this piece does not replace: keep the file and
//     run it with PARALLX_PROBE_ONLY=3,4,6,8,9 until the piece that replaces
//     them. All 74 pass today.
//   tests/unit/studyHome.test.ts: the blocks on stHomeBlocks, "Home's words
//     and months" (stHomeHours, stHomeAddMonths), "the weekly look back"
//     (stHomeLookBack): they test the old Home's model, which the drawn Home
//     replaces. Keep "his measured pace" (stPlanPace, stPlanPaceWords,
//     stPlanPhases: the New Plan sheet, which stays for this piece; move the
//     block to a plan test file if this file goes) and the stHomeCard block
//     for as long as the app Home's card is built by that function (A2).
//   tests/unit/studyToday.test.ts: the blocks "tasks left from the days
//     before" and "a task moved to another day" (stTodayCarry,
//     stTodayMovedTo) and the lines on stTodayMarkKey and stTodayIdsOf: they
//     test carrying and moving worked out from st_task_marks and
//     st_task_moves, which st_tasks replaces (L1 to L5 here). Keep "where
//     today is" (stTodayParts, stTodayWhere), "what a task opens"
//     (stTodayTarget, stTodayTaskId) and "a task's minutes" (stTodayMinutes).
//
//   Not on the caller's list, but they drive the old Home or the plan tab and
//   will be broken by this piece (found by reading; not run here):
//   coverage-quizzes-acceptance.mjs (Home's Open on a quiz task),
//   getting-around-study-acceptance.mjs, study-places-review-fixes-probe.mjs,
//   study-plan-acceptance.mjs, study-plan-tab-probe.mjs,
//   study-work-acceptance.mjs, study-breaks/phases/placing probes, and
//   audit-seed.mjs with visual-consistency-probe.mjs (both call
//   study.openPlan).
//   - "survive": the same ticks shown, read back from Home after the event
//   - "leaves": gone from Home within 5 s of the click
//   - "the right place" of a Read task: its first page
//
// Not checked here: flashcards and problems as tasks (no Work places them yet
// in this probe's plan); the look of Today; a real model.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-home-record-acceptance'));
const ELECTRON = path.join(REPO, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const ONLY = (() => {
  const raw = String(process.env.PARALLX_PROBE_ONLY || '').trim();
  return raw ? new Set(raw.split(/[\s,]+/).filter(Boolean).map(Number)) : null;
})();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const noExt = (f) => f.replace(/\.[a-z0-9]+$/i, '');
const base = (rel) => path.basename(rel);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));
async function until(fn, ms = 5000, step = 100) {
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
function record(id, label, ok, got) {
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 900)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${label}${ok && !detail ? '' : detail}`);
  results.push({ id, label, ok: !!ok });
}

// ── Dates ────────────────────────────────────────────────────────────────────
const DAY_MS = 86400000;
const utc = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const addDays = (s, n) => new Date(utc(s) + n * DAY_MS).toISOString().slice(0, 10);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const weekdayOf = (s) => WEEKDAYS[(new Date(utc(s)).getUTCDay() + 6) % 7];
const dateOf = (v) => (typeof v === 'string' ? v.slice(0, 10) : '');


// ── The syllabus, the reply, the files ───────────────────────────────────────
const SUBJECT = 'CAS Exam 7 (2027)';
const SECTIONS = ['Estimation of Policy Liabilities', 'Insurance Company Valuation', 'Enterprise Risk Management'];
const RF = 'Exam 7/Rising Fellow';
// Each paper and its guide (the file whose name holds Guide or Summary). No paper has a link in the
// syllabus, so a Source door can only be a file. The guides' pages differ by workspace (VARIANTS).
const BASE_PAPERS = [
  { name: 'Mack (1994)', title: 'Measuring the Variability of Chain Ladder Reserve Estimates', authors: 'Mack', year: 1994, section: 0, guide: `${RF}/Study Guides/Mack 1994 Study Guide.pdf` },
  { name: 'Venter (1998)', title: 'Testing the Assumptions of Age-to-Age Factors', authors: 'Venter', year: 1998, section: 0, guide: `${RF}/Study Guides/Venter Study Guide.pdf` },
  { name: 'Clark (2003)', title: 'LDF Curve-Fitting and Stochastic Reserving: A Maximum Likelihood Approach', authors: 'Clark', year: 2003, section: 0, guide: `${RF}/Study Guides/Clark Summary.pdf` },
  { name: 'Goldfarb (2010)', title: 'P&C Insurance Company Valuation', authors: 'Goldfarb', year: 2010, section: 1, guide: `${RF}/Study Guides/Goldfarb Study Guide.pdf` },
  { name: 'Brehm et al. (2007)', title: 'Enterprise Risk Analysis for Property and Liability Insurance Companies', authors: 'Brehm', year: 2007, section: 2, guide: `${RF}/Study Guides/Brehm Study Guide.pdf` },
];
// full: Mack's guide is long (today and tomorrow are Mack's alone), Mack has a source file and
//       problems in Worksheets. bare: Mack's guide is three pages (the first day holds a second
//       paper's reading too), no paper has a source file and Worksheets holds no problem.
const VARIANTS = {
  // Mack's guide is long, so the days around today are all Mack's: New Plan gives the reading a share of the plan's days, and a short guide would end on today with two more papers behind it.
  full: { pages: [240, 7, 9, 6, 10], source: { file: `${RF}/Papers/Mack 1994.pdf`, pages: 5 }, problems: 4, zone: 'America/Chicago', startBack: 3, examOn: 25 },
  bare: { pages: [3, 7, 9, 6, 10], source: null, problems: 0, zone: 'Pacific/Pago_Pago', startBack: 0, examOn: 30 },
  // old: the plan written the old way, into the canvas, with the app closed (run 3).
  old: { pages: [3, 7, 9, 6, 10], source: null, problems: 0, zone: 'America/Chicago', startBack: 3, examOn: 25, oldPlan: true },
};
let PAPERS = BASE_PAPERS.map((p, i) => ({ ...p, link: '', pages: VARIANTS.full.pages[i] }));
const useVariant = (kind) => { PAPERS = BASE_PAPERS.map((p, i) => ({ ...p, link: '', pages: VARIANTS[kind].pages[i] })); };
const RECIPE = { file: `${RF}/Recipes/Mack 1994 Recipe.pdf`, pages: 3 };
const EXAMS = [`${RF}/Practice Exams/Practice Exam 1.pdf`, `${RF}/Practice Exams/Practice Exam 2.pdf`, `${RF}/Practice Exams/Practice Exam 3.pdf`];
const CARDS = `${RF}/Exam 7 Flashcards.pdf`;
const MARKER = 'Spring 2027 sitting';
const SYLLABUS_FILE = 'Exam 7 Syllabus 2027.md';
// Worksheets' problems of Mack (1994): its own key for the paper, which it labels "Mack (1994)".
const WS_PAPER = 'mack1994';
function syllabusText() {
  const lines = ['# Exam 7 Syllabus', '', `Content outline for the ${MARKER}. Candidates are responsible for the readings below.`, ''];
  SECTIONS.forEach((s, i) => {
    lines.push(`## Section ${'ABC'[i]}: ${s}`, '');
    for (const p of BASE_PAPERS.filter((x) => x.section === i)) lines.push(`- ${p.authors}, "${p.title}," ${p.year}. Available from the CAS online library.`);
    lines.push('');
  });
  return lines.join('\n');
}
const asReply = (p) => ({ name: p.name, title: p.title, authors: p.authors, author: p.authors, year: p.year });
const GOOD_REPLY = JSON.stringify({
  name: SUBJECT, subject: SUBJECT, exam: SUBJECT,
  sections: SECTIONS.map((s, i) => ({ title: s, name: s, papers: BASE_PAPERS.filter((p) => p.section === i).map(asReply) })),
  papers: BASE_PAPERS.map((p) => ({ ...asReply(p), section: SECTIONS[p.section] })),
});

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
const pagesOfText = (title, n) => Array.from({ length: n }, (_, i) => `${title}, page ${i + 1} of ${n}`);
async function makeFixtures(kind) {
  useVariant(kind);
  const V = VARIANTS[kind];
  const dir = path.join(OUT, `fixtures-${kind}`);
  await fs.rm(dir, { recursive: true, force: true });
  const put = async (rel, body) => { const f = path.join(dir, rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };
  await put(`Exam 7/${SYLLABUS_FILE}`, syllabusText());
  for (const p of PAPERS) await put(p.guide, makePdf(pagesOfText(noExt(base(p.guide)), p.pages)));
  if (V.source) await put(V.source.file, makePdf(pagesOfText(noExt(base(V.source.file)), V.source.pages)));
  await put(RECIPE.file, makePdf(pagesOfText(noExt(base(RECIPE.file)), RECIPE.pages)));
  for (const f of EXAMS) await put(f, makePdf(pagesOfText(noExt(base(f)), 2)));
  await put(CARDS, makePdf(['What does Mack 1994 estimate?', 'The standard error of the chain ladder reserve.']));
  return dir;
}


// ── A fresh profile and a workspace ─────────────────────────────────────────
async function newRoot(name, from, workspace = path.join(OUT, 'runs', name, 'workspace')) {
  const dir = path.join(OUT, 'runs', name);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.rm(workspace, { recursive: true, force: true });
  await fs.mkdir(path.join(dir, 'app', 'data'), { recursive: true });
  await fs.cp(from, workspace, { recursive: true });
  await fs.mkdir(path.join(workspace, '.parallx'), { recursive: true });
  await fs.writeFile(path.join(workspace, '.parallx', 'ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  return { dir, workspace };
}

// ── The workspace's database file, read as the app left it ──────────────────
const coreFile = (ws) => path.join(ws, '.parallx', 'data.db');
function coreAll(ws, sql, params = []) {
  const file = coreFile(ws);
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const parse = (s) => { try { return JSON.parse(s); } catch { return s; } };
const pagesTitled = (ws, title) => coreAll(ws, 'SELECT id, title, parent_id FROM pages WHERE title = ? AND is_archived = 0 AND id NOT IN (SELECT id FROM databases)', [title]);
const databases = (ws, parentId) => coreAll(ws, 'SELECT d.id, p.title, p.parent_id FROM databases d JOIN pages p ON p.id = d.id WHERE p.is_archived = 0 AND p.parent_id = ? ORDER BY p.sort_order', [parentId]);
const columns = (ws, dbId) => coreAll(ws, 'SELECT id, name, type, config, sort_order FROM database_properties WHERE database_id = ? ORDER BY sort_order', [dbId]).map((p) => ({ ...p, config: parse(p.config) }));
function rowsOf(ws, dbId) {
  const cols = columns(ws, dbId);
  const rows = coreAll(ws, 'SELECT p.id AS pageId, p.title, dp.sort_order AS sort FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0 ORDER BY dp.sort_order, p.id', [dbId]);
  const by = new Map(rows.map((r) => [r.pageId, { ...r, values: {} }]));
  for (const v of coreAll(ws, 'SELECT page_id, property_id, value FROM page_property_values WHERE database_id = ?', [dbId])) {
    const r = by.get(v.page_id); const c = cols.find((x) => x.id === v.property_id);
    if (r && c) r.values[c.name] = parse(v.value);
  }
  return [...by.values()];
}
const colNamed = (ws, dbId, name) => columns(ws, dbId).find((c) => norm(c.name).toLowerCase() === name.toLowerCase()) || null;
// The subject is read from Study's record (st_subjects, st_papers, st_paper_files): since piece 3 New
// Subject… writes it there and makes no canvas page, no Units and no Materials; what the checks call the
// units are its papers in the record's order, and a paper's material its files there.
function subjectOf(ws) {
  const rec = (studyAll(ws, 'SELECT * FROM st_subjects WHERE name = ? ORDER BY id', [SUBJECT]) || [])[0] || null;
  const papers = rec ? (studyAll(ws, 'SELECT * FROM st_papers WHERE subject_id = ? AND removed = 0 ORDER BY ord, id', [rec.id]) || []) : [];
  return { rec, papers };
}
const paperNamed = (s, name) => s.papers.find((x) => norm(x.name) === norm(name)) || null;
const paperFiles = (ws, s, name) => { const x = paperNamed(s, name); return x ? (studyAll(ws, 'SELECT * FROM st_paper_files WHERE subject_id = ? AND paper_id = ? ORDER BY ord, id', [s.rec.id, x.id]) || []) : []; };
/** The canvas page the record holds as the paper's notes ('' none): st_papers.notes_page_id, or a file row of kind notes. */
const notesPageOf = (ws, s, name) => { const x = paperNamed(s, name); if (!x) return ''; return x.notes_page_id || (paperFiles(ws, s, name).find((f) => f.kind === 'notes' && f.page_id) || {}).page_id || ''; };
// The plan is read from Study's record (st_plans and its tables): since piece 2 New Plan… writes it there
// and makes no canvas page. What the checks call the plan's Tasks are the tasks Study placed (placed_by
// 'study'), by date, in their words.
function planOf(ws) {
  const s = subjectOf(ws);
  const rec = (studyAll(ws, 'SELECT * FROM st_plans WHERE name = ? ORDER BY id', [PLAN]) || [])[0] || null;
  return { subject: s, rec, id: rec ? Number(rec.id) : 0 };
}
const wholePlan = (p) => !!(p.rec && p.rec.start_date && p.rec.exam_date);
const mustPlan = (ws) => { const p = planOf(ws); if (!wholePlan(p) || !p.subject.rec || !p.subject.papers.length) throw new Error(`no plan "${PLAN}" with its dates in Study's record under the subject "${SUBJECT}"`); return p; };
/** The plan's phases as the record holds them, in order. */
const phasesIn = (ws, p) => studyAll(ws, 'SELECT name, work, start_date, end_date FROM st_plan_phases WHERE plan_id = ? ORDER BY ord, id', [p.id]) || [];
const text = (v) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') : typeof v === 'object' ? (v.text ?? v.value ?? JSON.stringify(v)) : String(v));
/** Every day of the plan from the record, in date order: its hours (the week rule, none in a break, a day he set over both), its phase and the Tasks Study placed on it. */
function daysIn(ws, p) {
  const rule = parse(p.rec.study_days_json || '{}') || {};
  const own = new Map((studyAll(ws, 'SELECT date, hours, off FROM st_plan_days WHERE plan_id = ?', [p.id]) || []).map((d) => [d.date, d]));
  const breaks = studyAll(ws, 'SELECT start_date, end_date FROM st_plan_breaks WHERE plan_id = ?', [p.id]) || [];
  const phases = phasesIn(ws, p);
  const tasks = studyAll(ws, "SELECT date, title FROM st_tasks WHERE plan_id = ? AND placed_by = 'study' ORDER BY date, ord, id", [p.id]) || [];
  const out = [];
  for (let date = p.rec.start_date; date < p.rec.exam_date; date = addDays(date, 1)) {
    let h = breaks.some((b) => b.start_date <= date && date <= b.end_date) ? 0 : Number(rule[weekdayOf(date)]) || 0;
    const o = own.get(date);
    if (o) h = Number(o.off) ? 0 : o.hours === null || o.hours === undefined ? h : Number(o.hours) || 0;
    const ph = phases.find((x) => x.start_date <= date && date <= x.end_date);
    out.push({ pageId: '', title: date, date, type: h > 0 ? 'Study' : 'Rest', phase: ph ? norm(ph.name) : '', planned: h, edited: !!o, tasks: tasks.filter((t) => t.date === date).map((t) => t.title).join('; '), has: true });
  }
  return out;
}
/** The papers in the record's order, with their files ("kind:path", as the record holds them) and what they go by in Tasks. */
function unitsIn(ws, p) {
  return p.subject.papers.map((r) => {
    const paper = PAPERS.find((x) => norm(x.name) === norm(r.name)) || null;
    return { id: Number(r.id), name: r.name, order: Number(r.ord), guidePages: Number(r.guide_pages), material: paperFiles(ws, p.subject, r.name).map((f) => `${f.kind}:${f.path || f.page_id}`).join(' '), aliases: [r.name, ...(paper ? [noExt(base(paper.guide))] : [])] };
  });
}
const tasksByDate = (ws, p) => Object.fromEntries(daysIn(ws, p).map((d) => [d.date, d.tasks]));
const blank = (t) => !norm(t);


// ── The page: the controls a person reads, the forms, the canvas table ──────
// <model>
// The scripted model: provider "probe", model "probe-model". The syllabus
// request (any message holding the marker line) gets the papers; every other
// request "Understood.".
function installProbeModel({ good, marker }) {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ILanguageModelsService' });
  if (!svc?.registerProvider) return 'no models service';
  const M = (window.__probeModel = window.__probeModel || { calls: [] });
  const info = { id: 'probe-model', displayName: 'Probe Model', family: 'probe', parameterSize: '1B', quantization: 'none', contextLength: 32768, capabilities: ['completion'] };
  svc.registerProvider({
    id: 'probe', displayName: 'Probe', local: true,
    async listModels() { return [info]; }, async checkAvailability() { return { available: true }; }, async getModelInfo() { return info; },
    async *sendChatRequest(modelId, messages, options, signal) {
      const t = (m) => (typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content ?? ''));
      const all = messages.map(t).join('\n');
      const kind = all.includes(marker) ? 'syllabus' : 'other';
      M.calls.push({ kind, chars: all.length });
      const out = kind === 'syllabus' ? good : 'Understood.';
      for (let i = 0; i < out.length; i += 200) { if (signal?.aborted) return; yield { content: out.slice(i, i + 200), done: false }; }
      yield { content: '', done: true };
    },
  });
  svc.setActiveModel?.('probe-model');
  return 'ok';
}
// </model>

function installPageHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const CLICKABLE = 'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="radio"], [role="tab"], [role="treeitem"], [role="checkbox"], [role="switch"], a[href], summary, input[type="checkbox"], input[type="radio"]';
  const FIELDS = 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), textarea, select, [role="combobox"], [role="radiogroup"], [role="listbox"], [role="group"], button[aria-haspopup]';
  const form = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box, .st-sheet')).filter(shown); return all.length ? all[all.length - 1] : null; };
  const scopeEl = (scope) => {
    if (scope === 'sidebar') return document.querySelector('[data-part-id="workbench.parts.sidebar"]');
    if (scope === 'editor') return document.querySelector('[data-part-id="workbench.parts.editor"]');
    if (scope === 'form') return form();
    if (scope === 'body') return document.body;
    return Array.from(document.querySelectorAll(scope)).find(shown) || null;
  };
  const namesOf = (n) => {
    const words = norm(n.textContent);
    return (words ? [n.getAttribute('aria-label'), words] : [n.getAttribute('aria-label'), n.getAttribute('title'), n.getAttribute('data-parallx-title')]).map(norm).filter(Boolean);
  };
  const labelsOf = (n) => {
    const out = [n.getAttribute('aria-label')];
    const by = n.getAttribute('aria-labelledby');
    if (by) out.push(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '));
    if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l) out.push(l.textContent); }
    const wrap = n.closest('label'); if (wrap) out.push(wrap.textContent);
    out.push(n.getAttribute('placeholder'), n.getAttribute('title'));
    if (n.tagName === 'BUTTON' && !n.getAttribute('aria-haspopup')) out.push(n.textContent);
    return out.map(norm).filter(Boolean);
  };
  // Where to click: a person scrolls to what they click.
  const point = (n) => {
    for (let a = n.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const sy = /(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight;
      if (!sy) continue;
      const r = n.getBoundingClientRect(); const b = a.getBoundingClientRect();
      const cy = r.y + r.height / 2;
      if (cy < b.top || cy > b.bottom) a.scrollTop += cy - (b.top + b.height / 2);
    }
    let r = n.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const fieldValue = (n) => {
    if (n.tagName === 'SELECT') return norm(n.selectedOptions[0]?.textContent);
    if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') return n.value;
    return norm(n.textContent);
  };
  /** The words a person sees: hidden parts skipped, a select as its chosen option, a field as its value. */
  const seen = (root) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !shown(n)) return;
      const block = !/^inline/.test(getComputedStyle(n).display) || n.tagName === 'BR';
      if (block) out.push('\n');
      if (n.tagName === 'SELECT') out.push(` ${norm(n.selectedOptions[0]?.textContent)} `);
      else if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `);
      else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    if (root) walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
  };
  const markField = (n) => { document.querySelectorAll('[data-probe-field]').forEach((x) => x.removeAttribute('data-probe-field')); n.setAttribute('data-probe-field', '1'); };
  const table = (dbId) => {
    const surfaces = Array.from(document.querySelectorAll('[data-px-surface="database"]')).filter(shown);
    const s = dbId ? surfaces.find((e) => (e.getAttribute('data-px-instance') || '').endsWith(dbId)) : surfaces[0];
    return s ? { surface: s, heads: Array.from(s.querySelectorAll('.canvas-db-th__name')).map((h) => norm(h.textContent)), rows: Array.from(s.querySelectorAll('tr.canvas-db-row')) } : null;
  };
  window.__ap = {
    shown, scopeEl,
    seen: (scope) => seen(scopeEl(scope)),
    text: (scope) => { const s = scopeEl(scope); return s ? String(s.innerText || '') : ''; },
    find(scope, source, flags, sel) {
      const s = scopeEl(scope);
      if (!s) return [];
      const re = new RegExp(source, flags);
      const out = [];
      for (const n of s.querySelectorAll(sel || CLICKABLE)) {
        if (!shown(n)) continue;
        const name = namesOf(n).find((x) => re.test(x));
        if (name === undefined) continue;
        out.push({ ...point(n), name, disabled: !!n.disabled || n.getAttribute('aria-disabled') === 'true', tag: n.tagName });
      }
      return out;
    },
    /** A control of the dialog whose label or name matches (and not `notSource`): field, menu button or button. */
    control(source, flags, notSource) {
      const f = form();
      if (!f) return null;
      const re = new RegExp(source, flags);
      const not = notSource ? new RegExp(notSource, flags) : null;
      const pick = (sel, names) => {
        for (const n of f.querySelectorAll(sel)) {
          if (!shown(n)) continue;
          const all = names(n);
          const label = all.find((x) => re.test(x));
          if (label === undefined || (not && all.some((x) => not.test(x)))) continue;
          markField(n);
          return { ...point(n), label, tag: n.tagName, role: n.getAttribute('role') || '', type: n.getAttribute('type') || '', value: fieldValue(n), options: n.tagName === 'SELECT' ? Array.from(n.options).map((o) => norm(o.textContent)) : null };
        }
        return null;
      };
      return pick(FIELDS, labelsOf) || pick('button, [role="button"]', (n) => [...namesOf(n), ...labelsOf(n)]);
    },
    /** A field of the dialog by its label. */
    field(source, flags) {
      const f = form();
      if (!f) return null;
      const re = new RegExp(source, flags);
      for (const n of f.querySelectorAll(FIELDS)) {
        if (!shown(n)) continue;
        const label = labelsOf(n).find((x) => re.test(x));
        if (label === undefined) continue;
        markField(n);
        return { ...point(n), label, tag: n.tagName, role: n.getAttribute('role') || '', type: n.getAttribute('type') || '', value: fieldValue(n), options: n.tagName === 'SELECT' ? Array.from(n.options).map((o) => norm(o.textContent)) : null };
      }
      return null;
    },
    formOpen: () => !!form(),
    formText: () => { const f = form(); return f ? String(f.innerText || '') : ''; },
    tabs: () => Array.from(document.querySelectorAll('.ui-tab')).map((t) => { const l = t.querySelector('.ui-tab-label') || t; return { active: t.classList.contains('ui-tab--active'), label: norm(t.querySelector('.ui-tab-label')?.textContent), ...point(l) }; }),
    tableState(dbId) { const t = table(dbId); return t ? { heads: t.heads, titles: t.rows.map((r) => norm(r.querySelector('.canvas-db-cell__titletext')?.textContent)) } : null; },
    cell(dbId, rowTitle, column) {
      const t = table(dbId);
      if (!t) return null;
      const i = t.heads.findIndex((h) => h.toLowerCase() === String(column).toLowerCase());
      const tr = t.rows.find((r) => norm(r.querySelector('.canvas-db-cell__titletext')?.textContent) === norm(rowTitle));
      if (i < 0 || !tr) return null;
      const td = tr.querySelectorAll('td[role="gridcell"]')[i];
      if (!td) return null;
      td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const target = td.querySelector('.canvas-db-cell__titletext, .canvas-db-cell__value, .canvas-db-checkbtn') || td;
      const sc = td.closest('.canvas-db-scroll');
      let dx = 0, over = null;
      if (sc) {
        const sr = sc.getBoundingClientRect(), cr = td.getBoundingClientRect();
        const right = Math.min(sr.right, window.innerWidth), left = Math.max(sr.left, 0);
        if (cr.right > right) dx = Math.ceil(cr.right - right) + 16; else if (cr.left < left) dx = Math.floor(cr.left - left) - 16;
        over = { x: (left + right) / 2, y: Math.max(sr.top, 0) + Math.min(sr.height, window.innerHeight - Math.max(sr.top, 0)) / 2 };
      }
      const r = target.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: norm(td.innerText), editable: td.dataset.editable === 'true', dx, over };
    },
    editorOpen: () => { const a = document.activeElement; return !!a && !!a.closest('[data-px-surface="database"]') && a.matches('input, textarea, [contenteditable="true"]'); },
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
const STUDY = 'parallx-community.study';
const WS_TOOL = 'parallx.worksheet';
const ZONE = 'America/Chicago';
const pageErrors = [];
let shotN = 0;
async function launch(dir, workspace, zone) {
  const appRoot = path.join(dir, 'app');
  await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: workspace }));
  const extDir = path.join(appRoot, 'ext');
  if (!existsSync(extDir)) {
    await fs.mkdir(extDir, { recursive: true });
    for (const d of await fs.readdir(path.join(REPO, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(REPO, 'ext', d.name), path.join(extDir, d.name), 'junction');
  }
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  Object.assign(env, { PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data', 'chromium-cache'), TZ: zone });
  const args = process.getuid?.() === 0 ? ['--no-sandbox', '.', '--mute-audio', '--disable-gpu'] : ['.', '--mute-audio', '--disable-gpu'];
  const app = await electron.launch({ executablePath: ELECTRON, args, cwd: REPO, env, timeout: 90_000 });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await page.waitForTimeout(1_200);
  for (const id of [WS_TOOL, STUDY]) {
    const on = await page.evaluate(async (id) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true); return true; } catch (e) { return String(e); } }, id);
    if (on !== true) throw new Error(`${id} could not be turned on: ${on}`);
  }
  await waitStudy(page);
  await page.evaluate(installPageHelpers);
  const r = await page.evaluate(installProbeModel, { good: GOOD_REPLY, marker: MARKER });
  if (r !== 'ok') throw new Error(`scripted model not registered: ${r}`);
  return { app, page };
}
/** Study has finished starting once its last registration (the chat tools) is in. */
const waitStudy = (page) => page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 }).then(() => page.waitForTimeout(600));

function makeSession({ dir, workspace }, zone = ZONE) {
  const S = {
    dir, workspace, zone, app: null, page: null, readyAt: 0,
    async open() { const a = await launch(dir, workspace, S.zone); S.app = a.app; S.page = a.page; S.readyAt = Date.now(); },
    async close() { try { await S.app?.close(); } catch { /* gone */ } S.app = null; S.page = null; },
    hasCommand: (id) => S.page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id),
    cmd: (id, ...args) => S.page.evaluate(async ({ id, args }) => {
      const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
      try { const r = await svc.executeCommand(id, ...args); return { ok: true, r: r === undefined ? null : (typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r) }; } catch (e) { return { ok: false, e: String((e && e.message) || e) }; }
    }, { id, args }),
    run: (id, ...args) => { void S.page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); },
    tool: (name, args) => S.page.evaluate(async ({ name, args }) => {
      const t = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool(name);
      if (!t) return `no tool ${name}`;
      try { const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }); return String((r && r.content) || ''); } catch (e) { return `threw: ${e && e.message}`; }
    }, { name, args }),
    today: () => S.page.evaluate(() => { const n = new Date(); const p = (v) => String(v).padStart(2, '0'); return { date: `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }; }),
    shot: async (name) => { try { const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    seen: (scope = 'form') => S.page.evaluate((scope) => window.__ap.seen(scope), scope),
    find: (scope, re, sel) => S.page.evaluate(({ scope, source, flags, sel }) => window.__ap.find(scope, source, flags, sel), { scope, source: re.source, flags: re.flags, sel }),
    control: (re, not = null) => S.page.evaluate(({ source, flags, notSource }) => window.__ap.control(source, flags, notSource), { source: re.source, flags: re.flags, notSource: not ? not.source : null }),
    field: (re) => S.page.evaluate(({ source, flags }) => window.__ap.field(source, flags), { source: re.source, flags: re.flags }),
    formOpen: () => S.page.evaluate(() => window.__ap.formOpen()),
    formText: () => S.page.evaluate(() => window.__ap.formText()),
    tabs: () => S.page.evaluate(() => window.__ap.tabs()),
    cell: (dbId, row, column) => S.page.evaluate(({ dbId, row, column }) => window.__ap.cell(dbId, row, column), { dbId, row, column }),
    async press(scope, re, sel) {
      const hit = (await S.find(scope, re, sel)).find((h) => !h.disabled);
      if (!hit) return null;
      await S.page.mouse.click(hit.x, hit.y);
      return hit;
    },
    click: (pt, opts) => S.page.mouse.click(pt.x, pt.y, opts),
    answerSystemDialog: (paths) => S.app.evaluate(({ dialog }, paths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths }); dialog.showOpenDialogSync = () => paths; }, paths),
    /** Study turned on or off, as Settings does it; returns when its commands have come or gone. */
    async setStudy(on) {
      const r = await S.page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id: STUDY, on });
      if (r !== true) throw new Error(`Study could not be turned ${on ? 'on' : 'off'}: ${r}`);
      const at = Date.now();
      must(await until(async () => (await S.hasCommand('study.open')) === on, 30_000, 50), `Study turned ${on ? 'on' : 'off'} (its command study.open)`);
      if (on) await waitStudy(S.page);
      return at;
    },
  };
  return S;
}

// ── Steps a person takes (Study as the pieces before left it) ───────────────
const MENU_ITEMS = '[role="menuitem"], [role="menuitemradio"], [role="option"], .parallx-quickpick-row';
const NEXT = /^(next|continue)\b/i;
/** Point a control at `abs`: type it, pick the option named like `option`, or answer the system dialog. */
async function pointAt(S, ctl, abs, option, dialogPaths) {
  await S.answerSystemDialog(dialogPaths);
  if ((ctl.tag === 'INPUT' || ctl.tag === 'TEXTAREA') && ctl.type !== 'file') {
    await S.click(ctl); await S.page.keyboard.press('Control+A'); await S.page.keyboard.type(abs); await S.page.keyboard.press('Tab');
    return 'typed';
  }
  if (ctl.tag === 'SELECT') {
    const label = (ctl.options || []).find((o) => option.test(o));
    if (!label) return `not offered: ${JSON.stringify(ctl.options).slice(0, 200)}`;
    await S.page.selectOption('[data-probe-field]', { label });
    return 'selected';
  }
  await S.click(ctl);
  await sleep(600);
  const items = await S.find('body', /./, MENU_ITEMS);
  if (items.length) {
    const hit = await S.press('body', option, MENU_ITEMS);
    if (hit) { await sleep(300); return `picked ${hit.name}`; }
    const browse = await S.press('body', /browse|choose|other|folder…|file…|\.\.\.|…/i, MENU_ITEMS);
    if (browse) { await sleep(600); return `menu: ${browse.name}`; }
    await S.page.keyboard.press('Escape');
    return `not offered: ${items.map((i) => i.name).slice(0, 12).join(' / ')}`;
  }
  return 'clicked (system dialog)';
}
async function findOrAdvance(S, finder) {
  for (let i = 0; i < 3; i++) {
    const got = await finder();
    if (got) return got;
    const next = (await S.find('form', NEXT, 'button')).find((h) => !h.disabled);
    if (!next || i === 2) return null;
    await S.click(next);
    await sleep(900);
  }
  return null;
}
const SYLLABUS = /syllabus/i;
const MATERIALS = /material|folder/i;
/** New Subject from the syllabus with the Rising Fellow folder, as piece 1 does it. */
async function makeSubject(S) {
  must(await S.hasCommand('study.newSubject'), 'the command study.newSubject');
  S.run('study.newSubject');
  must(await until(() => S.formOpen(), 8000), 'the New Subject sheet after study.newSubject');
  await sleep(500);
  const abs = path.join(S.workspace, 'Exam 7', SYLLABUS_FILE);
  const chosen = await findOrAdvance(S, async () => { const ctl = await S.control(SYLLABUS); return ctl ? pointAt(S, ctl, abs, new RegExp(esc(noExt(SYLLABUS_FILE)), 'i'), [abs]) : null; });
  must(chosen && !/^not offered/.test(chosen), `the syllabus chosen in New Subject (${chosen || 'no Syllabus control'})`);
  must(await until(async () => { const t = (await S.seen('form')).toLowerCase(); return [PAPERS[0], PAPERS[PAPERS.length - 1]].every((p) => t.includes(p.name.toLowerCase())); }, 20_000, 200), 'the papers read from the syllabus in New Subject');
  const mat = must(await findOrAdvance(S, () => S.control(MATERIALS, SYLLABUS)), 'the materials folder control in New Subject');
  const absRF = path.join(S.workspace, RF);
  const how = await pointAt(S, mat, absRF, new RegExp(`${esc(RF)}$|^Rising Fellow$`, 'i'), [absRF]);
  must(await until(async () => fold(await S.seen('form')).includes(fold(noExt(base(EXAMS[0])))), 10_000, 200), `the materials placed in New Subject (${how})`);
  await S.shot('base-new-subject');
  for (let step = 0; step < 4 && (await S.formOpen()); step++) {
    const create = (await S.find('form', /^create( subject)?\b/i, 'button')).find((h) => !h.disabled) || (await S.find('form', NEXT, 'button')).find((h) => !h.disabled);
    must(create, `Create in New Subject (it shows: ${norm(await S.formText()).slice(0, 160)})`);
    await S.click(create);
    await until(async () => !(await S.formOpen()), 8000);
    await sleep(400);
  }
  must(await until(() => { const s = subjectOf(S.workspace); return s.rec && s.papers.length === PAPERS.length ? s : null; }, 20_000, 200), `the subject and its ${PAPERS.length} papers in Study's record, made by Create`);
  await sleep(1500);
}
const PAPER_CTL = 'button, [role="button"], [role="option"], [role="treeitem"], [role="tab"], [role="link"], a[href]';
/** A paper's notes page made as a person makes it since piece 3: Papers, the paper, Make Notes Page. */
async function makeNotesPage(S, name) {
  must(await S.hasCommand('study.openPapers'), 'the command study.openPapers');
  await S.cmd('study.openPapers');
  const ctl = new RegExp(`^${esc(name)}`);
  must(await until(async () => (await S.find('editor', ctl, PAPER_CTL)).length > 0, 10_000, 150), `${name} on Papers`);
  await S.press('editor', ctl, PAPER_CTL);
  const make = must(await until(async () => (await S.find('editor', /^make notes page\b/i, 'button, [role="button"], [role="menuitem"]')).find((h) => !h.disabled) || null, 6000, 150), `Make Notes Page on ${name}`);
  await S.click(make);
  const id = must(await until(() => notesPageOf(S.workspace, subjectOf(S.workspace), name) || null, 10_000, 150), `${name}'s notes page in Study's record`);
  must(await until(() => coreAll(S.workspace, 'SELECT id FROM pages WHERE id = ? AND is_archived = 0', [id]).length === 1, 10_000, 150), `${name}'s notes page in the canvas`);
  await sleep(800);
  await S.cmd('workbench.action.closeAllEditors');
  await sleep(400);
}
// New Plan…, as piece 2 made it: a dialog with Name, Exam date, Start date and the hours of each weekday.
const PF = {
  name: /^(plan )?name\b/i, exam: /^exam( date)?\b/i, start: /^start( date)?\b/i,
  day: (d) => new RegExp(`^(?=.*\\b${d}(?:${{ Mon: 'day', Tue: 'sday', Wed: 'nesday', Thu: 'rsday', Fri: 'day', Sat: 'urday', Sun: 'day' }[d]})?\\b)(?=.*\\bhours\\b)(?!.*\\bwork\\b)`, 'i'),
};
async function fillField(S, re, value, what) {
  const f = must(await S.field(re), what);
  // The kit's date field (src/ui/dateTimeField.ts): pressed, it opens a month with a field to type the date in; Enter picks it.
  if (await S.page.evaluate(() => !!document.querySelector('[data-probe-field]')?.matches('button.px-pickfield'))) {
    await S.click(f);
    const inp = must(await until(() => S.page.evaluate(() => { const box = Array.from(document.querySelectorAll('[role="dialog"]')).find((n) => /^choose\b/i.test(n.getAttribute('aria-label') || '')); const i = box && box.querySelector('input'); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }), 3000, 100), `the month of ${what}`);
    await S.page.mouse.click(inp.x, inp.y);
    await S.page.keyboard.press('Control+A'); await S.page.keyboard.type(String(value)); await S.page.keyboard.press('Enter');
    await sleep(250);
    return;
  }
  if (f.tag === 'INPUT' && f.type === 'date') await S.page.locator('[data-probe-field]').fill(String(value));
  else { await S.click(f); await S.page.keyboard.press('Control+A'); await S.page.keyboard.type(String(value)); }
  await sleep(50);
}
async function makePlan(S, { start, exam }) {
  must(await S.hasCommand('study.newPlan'), 'the command study.newPlan');
  S.run('study.newPlan');
  const subj = new RegExp(`^${esc(SUBJECT)}(?![A-Za-z0-9])`);
  const sel = '.parallx-quickpick-row, [role="dialog"] [role="option"], .parallx-modal-box [role="option"]';
  const seen = await until(async () => ((await S.formOpen()) && (await S.field(PF.exam)) ? 'sheet' : (await S.find('body', subj, sel)).length ? 'asked' : null), 8000, 80);
  if (seen === 'asked') await S.press('body', subj, sel);
  must(await until(async () => (await S.formOpen()) && (await S.field(PF.exam)), 8000, 80), 'the New Plan dialog');
  await sleep(400);
  await fillField(S, PF.name, PLAN, 'the Name field of the New Plan dialog');
  await fillField(S, PF.exam, exam, 'the Exam date field');
  await fillField(S, PF.start, start, 'the Start date field');
  for (const d of WEEKDAYS) await fillField(S, PF.day(d), PERSONAL[d], `the hours field of ${d}`);
  // Create; where the dialog first shows the plan it would make (Preview, Next), that step is passed first.
  let created = null;
  for (let i = 0; i < 4 && !created; i++) {
    created = await S.press('form', /^create( plan)?$/i, 'button');
    if (!created && !(await S.press('form', /^(preview|next|continue|see (the )?plan|show (the )?plan)\b/i, 'button'))) break;
    await sleep(600);
  }
  must(created, 'the Create button of the New Plan dialog');
  must(await until(async () => !(await S.formOpen()), 20_000, 80), 'the New Plan dialog closed after Create');
}

// ── Home, read as a person and a screen reader would ─────────────────────────
// A task is known by its key words (letters and digits, case and punctuation
// aside): a reading by "read" and its pages, a task he added by its title.
function installHomeHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const TICK = '[role="checkbox"], input[type="checkbox"], [role="switch"], [role="menuitemcheckbox"], [aria-pressed]';
  const CLICK = 'button, [role="button"], a[href], [role="link"]';
  const DAY = 'button, [role="button"], [role="tab"], [role="option"], [role="radio"], [role="gridcell"][tabindex], a[href], [role="link"]';
  const CONTROLS = 'button, [role="button"], a[href], [role="link"], [role="checkbox"], input, select, textarea, [role="switch"], [role="tab"], [role="menuitem"], [role="spinbutton"], [aria-pressed], [tabindex]:not([tabindex="-1"])';
  const HEAD = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
  const accName = (n) => {
    const by = n.getAttribute('aria-labelledby');
    if (by) { const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')); if (t) return t; }
    const al = norm(n.getAttribute('aria-label')); if (al) return al;
    if (n.tagName === 'INPUT' || n.tagName === 'SELECT' || n.tagName === 'TEXTAREA') {
      if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l && norm(l.textContent)) return norm(l.textContent); }
      const w = n.closest('label'); if (w && norm(w.textContent)) return norm(w.textContent);
    } else if (norm(n.textContent)) return norm(n.textContent);
    return norm(n.getAttribute('title')) || norm(n.getAttribute('placeholder'));
  };
  const scope = () => document.querySelector('[data-part-id="workbench.parts.editor"]') || document.body;
  const seenOf = (n) => shown(n) || (n.tagName === 'INPUT' && !!n.closest('label') && shown(n.closest('label')));
  const isTick = (n) => n.matches(TICK);
  const checked = (n) => n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-pressed') === 'true' || (n.tagName === 'INPUT' && n.checked === true);
  const centre = (n) => {
    let t = n;
    const r0 = n.getBoundingClientRect();
    if ((r0.width < 4 || r0.height < 4 || !shown(n)) && n.closest('label')) t = n.closest('label');
    let r = t.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || r.top < 60) { t.scrollIntoView({ block: 'center' }); r = t.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const has = (name, keys) => { const f = fold(name); return Array.isArray(keys) && keys.length > 0 && keys.every((k) => f.includes(k)); };
  // (Home drawn again 2026-12-31, his word "Remove them & build": docs/master-list/study.md, "The clutter".)
  // The day's tasks: those left from the days before are a list of their own, under Not Finished.
  const LEFT = '.st-home__carried';
  const tickNodes = () => Array.from(scope().querySelectorAll(TICK)).filter((n) => seenOf(n) && !n.closest(LEFT));
  const tickOf = (keys) => tickNodes().map((n) => ({ n, name: accName(n) })).filter((h) => has(h.name, keys)).sort((a, b) => a.name.length - b.name.length)[0] || null;
  const docIndex = (n) => { let i = 0; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT); while (w.nextNode()) { i++; if (w.currentNode === n) return i; } return -1; };
  /** The words a person sees under `root`: hidden parts skipped, a field as its value. */
  const seen = (root) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !shown(n)) return;
      const block = !/^inline/.test(getComputedStyle(n).display);
      if (block) out.push('\n');
      if (n.tagName === 'SELECT') out.push(` ${norm(n.selectedOptions[0]?.textContent)} `);
      else if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `); else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    if (root) walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
  };
  /** The line a tick is on: the largest block around it holding no other tick and no heading. */
  const lineOf = (n) => {
    const all = tickNodes();
    let line = n;
    while (line.parentElement && line.parentElement !== scope() && all.filter((t) => line.parentElement.contains(t)).length <= 1 && !Array.from(line.parentElement.querySelectorAll(HEAD)).some(shown)) line = line.parentElement;
    return line;
  };
  const ctlOf = (c, j, tick) => ({ j, name: accName(c), tag: c.tagName, role: c.getAttribute('role') || '', type: c.getAttribute('type') || '', popup: !!c.getAttribute('aria-haspopup'), isTick: c === tick, value: c.tagName === 'INPUT' || c.tagName === 'TEXTAREA' ? c.value : '', disabled: !!c.disabled || c.getAttribute('aria-disabled') === 'true', ...centre(c) });
  const markLine = (keys) => {
    document.querySelectorAll('[data-hm-line]').forEach((x) => x.removeAttribute('data-hm-line'));
    document.querySelectorAll('[data-hm-ctl]').forEach((x) => x.removeAttribute('data-hm-ctl'));
    const h = tickOf(keys);
    if (!h) return null;
    const line = lineOf(h.n);
    line.setAttribute('data-hm-line', '1');
    const ctls = Array.from(line.querySelectorAll(CONTROLS)).filter(seenOf);
    ctls.forEach((c, j) => c.setAttribute('data-hm-ctl', String(j)));
    return { h, line, ctls };
  };
  window.__hm = {
    /** The tick control of each task: its name, state and place on the page. */
    ticks(keysList) {
      return keysList.map((keys) => { const h = tickOf(keys); return h ? { name: h.name, checked: checked(h.n), order: docIndex(h.n), ...centre(h.n) } : null; });
    },
    /** A task's line: its words (fields as their values) and its controls. */
    line(keys) {
      const m = markLine(keys);
      if (!m) return null;
      const t = centre(m.h.n);
      const r = m.line.getBoundingClientRect();
      return { text: seen(m.line).replace(/\n/g, ' · ').slice(0, 300), tick: t, words: { x: Math.min(r.right - 8, t.x + 60), y: t.y }, controls: m.ctls.map((c, j) => ctlOf(c, j, m.h.n)) };
    },
    /** Where the focus is, against a task's line (marked afresh). */
    activeInLine(keys) {
      const m = markLine(keys);
      const a = document.activeElement;
      if (!a || a === document.body) return { inLine: false, name: '', tag: '' };
      const c = m && m.line.contains(a) ? (a.closest('[data-hm-ctl]') || a) : null;
      return { inLine: !!c, j: c ? Number(c.getAttribute('data-hm-ctl')) : -1, name: accName(a).slice(0, 80), tag: a.tagName, popup: !!a.getAttribute('aria-haspopup'), isTick: !!m && a === m.h.n };
    },
    /** The field the focus is in, if it is one. */
    activeField() {
      const a = document.activeElement;
      if (!a || !(a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable || a.getAttribute('role') === 'spinbutton' || a.getAttribute('role') === 'textbox')) return null;
      if (a.tagName === 'INPUT' && /^(checkbox|radio|button|submit)$/i.test(a.type)) return null;
      return { name: accName(a), value: a.value ?? norm(a.textContent), type: a.getAttribute('type') || '', inEditor: scope().contains(a) };
    },
    activeName() { const a = document.activeElement; return a ? accName(a).slice(0, 100) : ''; },
    /** Fields of the editor that belong to no task line, by name (the form Add Task shows when it is no dialog). */
    looseFields(source, flags) {
      const re = new RegExp(source, flags);
      const lines = tickNodes().map(lineOf);
      return Array.from(scope().querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea, [role="spinbutton"], [role="textbox"]')).filter((n) => shown(n) && !lines.some((l) => l.contains(n)) && re.test(accName(n))).map((n) => ({ name: accName(n), ...centre(n) }));
    },
    /** The words a person sees on the open editor. */
    text: () => seen(scope()),
    headings: () => Array.from(scope().querySelectorAll(HEAD)).filter(shown).map((n) => norm(n.textContent)).filter(Boolean),
    /** Buttons and links of the editor (ticks aside) whose name matches. */
    buttons(source, flags) {
      const re = new RegExp(source, flags);
      return Array.from(scope().querySelectorAll(CLICK)).filter((n) => shown(n) && !isTick(n)).map((n) => ({ n, name: accName(n) })).filter((b) => re.test(b.name)).map((b) => ({ name: b.name, disabled: !!b.n.disabled || b.n.getAttribute('aria-disabled') === 'true', pressed: b.n.getAttribute('aria-pressed') || '', ...centre(b.n) }));
    },
    /** The control of each day of the week: named with its weekday and its day of the month. */
    days(list) {
      const nodes = Array.from(scope().querySelectorAll(DAY)).filter(shown);
      return list.map((d) => {
        const re = new RegExp(`\\b(?:${d.wd}|${d.long})\\b[^\\d]{0,12}\\b${d.d}\\b`, 'i');
        const hit = nodes.map((n) => ({ n, name: accName(n), text: norm(n.textContent) })).filter((h) => re.test(h.name) || re.test(h.text)).sort((a, b) => a.name.length - b.name.length)[0];
        if (!hit) return null;
        const n = hit.n;
        const on = (x) => !!x && (x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-checked') === 'true' || (x.hasAttribute('aria-current') && x.getAttribute('aria-current') !== 'false'));
        return { name: hit.name.slice(0, 160), text: seen(n).replace(/\n/g, ' · ').slice(0, 160), marked: on(n) || on(n.parentElement), popup: !!n.getAttribute('aria-haspopup'), ...centre(n) };
      });
    },
    /** A line of the weeks to the exam: something named for the weeks, with a part per week or saying "N of M". */
    weeksLine() {
      const nodes = Array.from(scope().querySelectorAll('[role="img"], [role="list"], [role="progressbar"], [role="meter"], [role="group"], [role="figure"], ol, ul, [aria-label]')).filter((n) => shown(n) && !n.matches(CONTROLS));
      return nodes.map((n) => ({ n, name: accName(n) })).filter((h) => /\bweeks?\b/i.test(norm(h.n.getAttribute('aria-label')) || (h.n.getAttribute('aria-labelledby') ? h.name : ''))).map((h) => ({ name: h.name.slice(0, 120), role: h.n.getAttribute('role') || h.n.tagName.toLowerCase(), parts: h.n.children.length, items: h.n.querySelectorAll('[role="listitem"], li').length, max: h.n.getAttribute('aria-valuemax') || '', now: h.n.getAttribute('aria-valuenow') || '', current: h.n.querySelectorAll('[aria-current]').length }));
    },
    /** The tasks left from the days before: each row's words, and its More Actions. */
    carried() {
      return Array.from(scope().querySelectorAll(`${LEFT} [data-task-id]`)).filter(shown).map((row) => ({ text: seen(row).replace(/\n/g, ' · ').slice(0, 300), fold: fold(seen(row)), more: centre(row.querySelector('[aria-haspopup="menu"]')), grip: centre(row.querySelector('.st-home__grip')) }));
    },
    /** Where to click so that Tab starts on Home: a heading of the open editor. */
    start() {
      const h = Array.from(scope().querySelectorAll(HEAD)).find((n) => shown(n) && !n.closest(CLICK));
      if (!h) return null;
      const r = h.getBoundingClientRect();
      return { x: r.x + Math.min(8, r.width / 2), y: r.y + r.height / 2, text: norm(h.textContent).slice(0, 80) };
    },
    /** Controls on Home with no name a screen reader reads. */
    unnamed() {
      return Array.from(scope().querySelectorAll(CONTROLS)).filter((n) => seenOf(n) && !n.closest('[aria-hidden="true"]') && !accName(n)).map((n) => `${n.tagName.toLowerCase()}.${String(n.className || '').split(' ')[0]}`).slice(0, 12);
    },
    pdfPage() { const i = Array.from(scope().querySelectorAll('input[aria-label="Page number"]')).find(shown); return i ? i.value : null; },
    active() {
      const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
      const e = es.activeEditor;
      if (!e) return null;
      const bits = [e.id, e.name, e.pageId, e.typeId, e.description, e.resource && String(e.resource), e.uri && String(e.uri), e.filePath, e.path].filter(Boolean).map(String);
      const tab = Array.from(document.querySelectorAll('.ui-tab.ui-tab--active .ui-tab-label')).map((x) => norm(x.textContent)).filter(Boolean);
      return { id: String(e.id || ''), name: String(e.name || ''), all: bits.join(' | '), tabs: tab };
    },
    /** The app Home's Study card: the smallest block around a button whose words begin with Study. */
    studyCard() {
      const btns = Array.from(scope().querySelectorAll(CLICK)).filter((b) => shown(b) && !/\b(remove|close|hide|more|dismiss)\b/i.test(accName(b)));
      for (const b of btns) {
        for (let a = b.parentElement, i = 0; a && a !== scope() && i < 6; a = a.parentElement, i++) {
          if (a.getBoundingClientRect().height > 500) break;
          if (/^\s*study(?![a-z])/i.test(a.textContent || '')) return { text: norm(a.textContent).slice(0, 200), button: { name: accName(b), ...centre(b) } };
        }
      }
      return null;
    },
    // A problem's sheet: its rating, or in a quiz still open what stands in its place (exam conditions).
    rating: () => Array.from(document.querySelectorAll('[role="radiogroup"][aria-label="Rate this problem"] [role="radio"], .ws-exam-chip')).filter(shown).length,
  };
  return true;
}

// ── The plan the base workspaces hold, and what the app wrote of it ─────────
const PLAN = 'Spring Block';
let PERSONAL = {};
const parts = (t) => String(t || '').split('; ').map(norm).filter(Boolean);
const dayRow = (ws, p, date) => daysIn(ws, p).find((d) => d.date === date) || null;
const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const wdIndex = (s) => (new Date(utc(s)).getUTCDay() + 6) % 7;
const mondayOf = (s) => addDays(s, -wdIndex(s));
const weeksBetween = (a, b) => Math.round((utc(mondayOf(b)) - utc(mondayOf(a))) / (7 * DAY_MS));
/** The words that mark a carried task with its day. */
function dayMarks(date, today) {
  const wd = wdIndex(date);
  const m = Number(date.slice(5, 7)); const d = Number(date.slice(8, 10));
  const mon = MONTHS[m - 1];
  const out = [new RegExp(`\\b${WEEKDAY_LONG[wd]}\\b`, 'i'), new RegExp(`\\b${WEEKDAY_LONG[wd].slice(0, 3)}\\b`, 'i'), new RegExp(date), new RegExp(`\\b${mon.slice(0, 3)}[a-z]*\\.?\\s+${d}\\b`, 'i'), new RegExp(`\\b${d}\\s+${mon.slice(0, 3)}`, 'i'), new RegExp(`\\b${m}/${d}\\b`)];
  if (addDays(date, 1) === today) out.push(/\byesterday\b/i);
  return out;
}
/** A date as a person writes it, the year with it: "30 April 2027", "April 30, 2027", "Apr 30, 2027". */
function dateWordsRe(date) {
  const y = date.slice(0, 4); const d = Number(date.slice(8, 10)); const mon = MONTHS[Number(date.slice(5, 7)) - 1].slice(0, 3);
  return new RegExp(`\\b${d}(?:st|nd|rd|th)?\\s+${mon}[a-z]*\\.?,?\\s+${y}\\b|\\b${mon}[a-z]*\\.?\\s+${d}(?:st|nd|rd|th)?,?\\s+${y}\\b`, 'i');
}
/** A task of the plan as the old way wrote it ("Read Mack (1994), pages 1 to 18"): its paper and the key words Home must show for it. */
function planTask(words) {
  let m = /^Read (.+?)(?:, (?:pages (\d+) to (\d+)|p\. (\d+)))?(?:, continued)?$/.exec(words);
  if (m) {
    const from = Number(m[2] || m[4] || 0); const to = Number(m[3] || m[4] || 0);
    return { words, kind: 'read', paper: m[1], from, to, keys: ['read', from && to && from !== to ? `pages${from}to${to}` : from ? `${from}` : fold(m[1])] };
  }
  m = /^Notes on (.+?)(?:, (?:pages (\d+) to (\d+)|p\. (\d+)))?(?:, continued)?$/.exec(words);
  if (m) return { words, kind: 'notes', paper: m[1], from: Number(m[2] || m[4] || 0), to: Number(m[3] || m[4] || 0), keys: ['notes', m[2] ? `pages${m[2]}to${m[3]}` : fold(m[1])] };
  m = /^Practice exam: (.+)$/.exec(words);
  if (m) return { words, kind: 'exam', paper: '', from: 0, to: 0, keys: [fold(m[1])] };
  return { words, kind: 'other', paper: '', from: 0, to: 0, keys: [fold(words)] };
}
const planTasksOn = (ws, p, date) => parts(dayRow(ws, p, date)?.tasks).map(planTask);
const firstWord = (paper) => fold(String(paper).split(/[\s(,]/)[0]);

// ── Study's own file, read as the app left it ───────────────────────────────
const studyFile = (ws) => path.join(ws, '.parallx', 'extensions', 'study', 'data.db');
function studyAll(ws, sql, params = []) {
  const file = studyFile(ws);
  if (!existsSync(file)) return null;
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return null; } finally { d.close(); }
}
const studyHas = (ws, table) => (studyAll(ws, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [table]) || []).length > 0;
/** Study's record of tasks (st_tasks): the rows of a day, or null while it keeps no such table. */
const recordTasks = (ws, date) => (studyHas(ws, 'st_tasks') ? studyAll(ws, 'SELECT * FROM st_tasks WHERE date = ? ORDER BY ord, id', [date]) : null);
const recordTitled = (ws, title) => (studyHas(ws, 'st_tasks') ? studyAll(ws, 'SELECT * FROM st_tasks WHERE title = ?', [title]) : null);
const oldMarks = (ws) => (studyAll(ws, 'SELECT plan_id, date, task FROM st_task_marks') || []).map((r) => `${r.plan_id}|${r.date}|${r.task}`).sort();
/** The canvas as it is: every page with whether it is in the Trash, and the Tasks of the plan's Days. */
function canvasState(ws, p) {
  return { pages: Object.fromEntries(coreAll(ws, 'SELECT id, is_archived FROM pages').map((r) => [r.id, Number(r.is_archived) || 0])), tasks: p && p.rec ? tasksByDate(ws, p) : {} };
}

// ── Steps on Home ────────────────────────────────────────────────────────────
const hm = (S, fn, ...args) => S.page.evaluate(({ fn, args }) => window.__hm[fn](...args), { fn, args });
const flat = (t) => String(t || '').replace(/\s+/g, ' ');
const homeText = async (S) => flat(await hm(S, 'text'));
async function openApp(S) {
  await S.open();
  await S.page.evaluate(installHomeHelpers);
}
async function restart(S, zone = null) {
  await S.close();
  if (zone) S.zone = zone;
  await openApp(S);
}
/** Study's Home, opened by its command; true once it shows a tick for each of `keysList`, within `ms`. */
async function openHome(S, keysList = [], ms = 8000) {
  const r = await S.cmd('study.openHome');
  if (!r.ok) throw new Error(`study.openHome: ${r.e}`);
  await sleep(700);
  if (!keysList.length) return true;
  return !!(await until(async () => (await hm(S, 'ticks', keysList)).every(Boolean), ms, 200));
}
const tickOf = async (S, keys) => (await hm(S, 'ticks', [keys]))[0];
const waitTick = (S, keys, want, ms = 4000) => until(async () => { const t = await tickOf(S, keys); return want === null ? !t : !!t && t.checked === want; }, ms, 120);
async function clickTick(S, keys) {
  const t = await tickOf(S, keys);
  if (!t) return false;
  await S.page.mouse.click(t.x, t.y);
  return true;
}
/** The tasks of `named` ({ label: keys }) that are on screen, in the order they are read. */
async function orderOf(S, named) {
  const labels = Object.keys(named);
  const t = await hm(S, 'ticks', labels.map((l) => named[l]));
  return labels.map((l, i) => ({ l, o: t[i] ? t[i].order : -1 })).filter((x) => x.o >= 0).sort((a, b) => a.o - b.o).map((x) => x.l);
}
/** Tab from Home's first heading until the focus is in the task's line and `fits`; the stops passed on the way. */
async function tabInto(S, keys, fits = () => true, max = 90) {
  const st = await hm(S, 'start');
  if (!st) return { reached: false, why: 'no heading on Home to start from' };
  await S.page.mouse.click(st.x, st.y);
  const passed = [];
  let was = false;
  for (let k = 0; k < max; k++) {
    await S.page.keyboard.press('Tab');
    await sleep(35);
    const a = await hm(S, 'activeInLine', keys);
    if (a.inLine && fits(a)) return { reached: true, presses: k + 1, at: a };
    if (a.inLine) was = true; else if (was) break;
    passed.push(a.name.slice(0, 24));
  }
  return { reached: false, from: st.text, passed: passed.slice(-12) };
}
const MORE = /\b(more|actions?|menu|options)\b|…|\.\.\./i;
/** A task's menu, opened as a person does: its button on the line, else a right click on its words. The items shown. */
async function taskMenu(S, keys) {
  const L = await hm(S, 'line', keys);
  if (!L) return { items: [], how: 'no line for the task' };
  const btn = L.controls.find((c) => !c.isTick && !c.disabled && (c.popup || MORE.test(c.name)) && !/^(start|open)\b/i.test(c.name) && c.tag !== 'INPUT');
  if (btn) await S.page.mouse.click(btn.x, btn.y); else await S.page.mouse.click(L.words.x, L.words.y, { button: 'right' });
  await sleep(350);
  return { items: await S.find('body', /./, MENU_ITEMS), how: btn ? `the button "${btn.name}"` : 'a right click on the task' };
}
/** Pick from a task's menu the item matching `re`; `via` names an item that leads to it (a submenu, a list of days). */
async function menuPick(S, keys, re, via = null) {
  const m = await taskMenu(S, keys);
  let hit = m.items.find((i) => re.test(i.name) && !i.disabled);
  if (!hit && via) {
    const lead = m.items.find((i) => via.test(i.name) && !i.disabled);
    if (lead) { await S.click(lead); await sleep(450); hit = (await S.find('body', re, `${MENU_ITEMS}, [role="dialog"] button`)).find((i) => !i.disabled); }
  }
  if (!hit) { await S.page.keyboard.press('Escape'); await sleep(150); return { ok: false, why: m.items.length ? `not offered (${m.how}): ${m.items.map((i) => i.name).slice(0, 10).join(' / ')}` : `no menu (${m.how})` }; }
  await S.click(hit);
  await sleep(350);
  // A question before the change is answered yes.
  if (await S.formOpen()) { const yes = (await S.find('form', /^(remove|delete|move|yes|ok|confirm)\b/i, 'button')).find((h) => !h.disabled); if (yes) { await S.click(yes); await sleep(300); } }
  return { ok: true, picked: hit.name, how: m.how };
}
async function typeOver(S, text) {
  await S.page.keyboard.press('Control+A');
  await S.page.keyboard.type(String(text));
}
/** Add Task on the day shown: its button, the title typed, minutes where the form asks, Enter (or its Add button). */
async function addTask(S, title, minutes) {
  const btn = (await hm(S, 'buttons', '^add (a )?task\\b', 'i')).find((b) => !b.disabled);
  if (!btn) return { ok: false, why: `no "Add Task" control on Home (buttons: ${(await hm(S, 'buttons', '.', '')).map((b) => b.name.slice(0, 24)).slice(0, 14).join(' / ')})` };
  await S.page.mouse.click(btn.x, btn.y);
  const where = await until(async () => ((await S.formOpen()) ? 'form' : (await hm(S, 'activeField')) ? 'field' : (await hm(S, 'looseFields', 'task|title|what|name|new', 'i')).length ? 'loose' : null), 4000, 100);
  if (!where) return { ok: false, why: 'Add Task was pressed and no field to type the task in came up' };
  await sleep(250);
  let gaveMinutes = false;
  if (where === 'form') {
    const f = (await S.field(/task|title|what|name/i)) || (await S.field(/./));
    if (!f) return { ok: false, why: `the Add Task form has no field (${norm(await S.formText()).slice(0, 120)})` };
    await S.click(f); await typeOver(S, title);
    const mf = await S.field(/minute|\bmin\b/i);
    if (mf) { await S.click(mf); await typeOver(S, minutes); gaveMinutes = true; await S.click(f); }
  } else {
    if (where === 'loose' && !(await hm(S, 'activeField'))) { const f = (await hm(S, 'looseFields', 'task|title|what|name|new', 'i'))[0]; await S.page.mouse.click(f.x, f.y); }
    await typeOver(S, title);
    const mf = (await hm(S, 'looseFields', 'minute|\\bmin\\b', 'i'))[0];
    if (mf) { await S.page.mouse.click(mf.x, mf.y); await typeOver(S, minutes); gaveMinutes = true; }
  }
  await S.page.keyboard.press('Enter');
  const keys = [fold(title)];
  let on = await until(() => tickOf(S, keys), 2500, 120);
  if (!on) {
    const add = (await S.formOpen()) ? (await S.find('form', /^(add|add task|create|save|done)$/i, 'button')).find((h) => !h.disabled) : (await hm(S, 'buttons', '^(add|save|done|create)$', 'i')).find((b) => !b.disabled);
    if (add) { await S.page.mouse.click(add.x, add.y); on = await until(() => tickOf(S, keys), 3000, 120); }
  }
  if (await S.formOpen()) { await S.page.keyboard.press('Escape'); await sleep(200); }
  return on ? { ok: true, how: where === 'form' ? 'a form' : 'a field on Home', gaveMinutes, tick: on } : { ok: false, why: `"${title}" was typed (${where}) and no task of that name came onto the day` };
}
const minutesShown = (L, n) => !!L && (new RegExp(`(^|[^\\d.])${n}\\s*min`, 'i').test(L.text) || L.controls.some((c) => !c.isTick && c.value === String(n)));
/** Give a task `n` minutes: a minutes field on its line, else a control on it that says its minutes, else its menu. */
async function giveMinutes(S, keys, n) {
  const L = await hm(S, 'line', keys);
  if (!L) return { ok: false, why: 'no line for the task' };
  const isField = (c) => !c.isTick && ((c.tag === 'INPUT' && !/^(checkbox|radio)$/i.test(c.type)) || c.role === 'spinbutton' || c.role === 'textbox');
  let how = '';
  const f = L.controls.find((c) => isField(c) && /min/i.test(c.name)) || L.controls.find(isField);
  if (f) { await S.page.mouse.click(f.x, f.y); how = `the field "${f.name}"`; }
  else {
    const b = L.controls.find((c) => !c.isTick && !c.popup && /\bmin(utes?)?\b/i.test(c.name) && !/^(start|open|move)\b/i.test(c.name));
    if (b) { await S.page.mouse.click(b.x, b.y); how = `the control "${b.name}"`; }
    else { const r = await menuPick(S, keys, /minute|\btime\b/i); if (!r.ok) return { ok: false, why: `no minutes field on the line (${L.controls.map((c) => c.name.slice(0, 20)).join(' / ')}); its menu: ${r.why}` }; how = `the menu item "${r.picked}"`; }
    if (!(await until(() => hm(S, 'activeField'), 2500, 100))) { const ff = (await S.formOpen()) ? await S.field(/./) : null; if (!ff) return { ok: false, why: `${how} gave no field to type minutes in` }; await S.click(ff); }
  }
  await sleep(120);
  await typeOver(S, n);
  await S.page.keyboard.press('Enter');
  await sleep(300);
  if (await S.formOpen()) { const ok = (await S.find('form', /^(ok|save|set|done)\b/i, 'button')).find((h) => !h.disabled); if (ok) await S.click(ok); await sleep(300); }
  const shown = await until(async () => minutesShown(await hm(S, 'line', keys), n), 3500, 150);
  return { ok: !!shown, how, line: (await hm(S, 'line', keys))?.text };
}
/**
 * Move a task one place up or down by the keys alone. Tried in turn: Alt+Arrow with the focus on each
 * control of its line; Space, Arrow, Space on a handle named for moving; its menu opened and "Move Up"
 * or "Move Down" chosen by keys. `named` is every task whose order is read.
 */
async function keyMove(S, named, label, dir) {
  const keys = named[label];
  const before = await orderOf(S, named);
  const moved = async () => { const now = await until(async () => { const o = await orderOf(S, named); return same(o, before) ? null : o; }, 1200, 120); return now; };
  const tried = [];
  for (let stop = 0; stop < 6; stop++) {
    const r = await tabInto(S, keys, (a) => a.j >= stop);
    if (!r.reached) break;
    tried.push(r.at.name.slice(0, 30));
    await S.page.keyboard.press(`Alt+Arrow${dir}`);
    let now = await moved();
    if (now) return { ok: true, how: `Alt+Arrow${dir} on "${r.at.name}"`, before, order: now };
    await S.page.keyboard.press('Escape');
    if (!r.at.isTick && !r.at.popup && /reorder|drag|move|handle|grip/i.test(r.at.name)) {
      await S.page.keyboard.press('Space'); await sleep(120); await S.page.keyboard.press(`Arrow${dir}`); await sleep(120); await S.page.keyboard.press('Space');
      now = await moved();
      if (now) return { ok: true, how: `Space, Arrow${dir}, Space on "${r.at.name}"`, before, order: now };
      await S.page.keyboard.press('Escape');
    }
    if (r.at.popup || MORE.test(r.at.name)) {
      await S.page.keyboard.press('Enter'); await sleep(350);
      const want = new RegExp(`^move ${dir}\\b`, 'i');
      if ((await S.find('body', want, MENU_ITEMS)).length) {
        for (let k = 0; k < 14; k++) { if (want.test(await hm(S, 'activeName'))) break; await S.page.keyboard.press('ArrowDown'); await sleep(60); }
        if (want.test(await hm(S, 'activeName'))) { await S.page.keyboard.press('Enter'); now = await moved(); if (now) return { ok: true, how: `"Move ${dir}" in the menu of "${r.at.name}", by keys`, before, order: now }; }
      }
      await S.page.keyboard.press('Escape'); await sleep(150);
    }
    stop = r.at.j;
  }
  return { ok: false, before, order: await orderOf(S, named), tried };
}
/** The week's days (Monday to Sunday of `today`), as the strip must name them. */
const weekOf = (today) => Array.from({ length: 7 }, (_, i) => { const date = addDays(mondayOf(today), i); return { date, wd: WEEKDAYS[i], long: WEEKDAY_LONG[i], d: Number(date.slice(8, 10)) }; });
const DOORS = ['Guide', 'Source', 'Notes', 'Problems'];
/** The doors on Home: a button or link whose name begins with the door's word. */
async function doorsOn(S) {
  const out = {};
  for (const d of DOORS) out[d] = (await hm(S, 'buttons', `^(open )?(the )?${d}\\b`, 'i')).find((b) => !b.disabled) || null;
  return out;
}
const doorsWords = (d) => DOORS.map((k) => `${k}: ${d[k] ? `"${d[k].name}"` : 'none'}`).join(', ');
async function pressDoor(S, name) {
  const d = (await doorsOn(S))[name];
  if (!d) return null;
  await S.page.mouse.click(d.x, d.y);
  return d;
}
/** "X of Y h … this week" as Home says it: { x, unit, y } or null. */
function hoursThisWeek(text) {
  const m = /(\d+(?:\.\d+)?)\s*(h|hours?|min|minutes)?\s*of\s*(\d+(?:\.\d+)?)\s*(?:h|hours?)\b[^a-z0-9]{0,8}this week/i.exec(text) || /this week[^a-z0-9]{0,8}(\d+(?:\.\d+)?)\s*(h|hours?|min|minutes)?\s*of\s*(\d+(?:\.\d+)?)\s*(?:h|hours?)\b/i.exec(text);
  return m ? { x: Number(m[1]), unit: /^min/i.test(m[2] || '') ? 'min' : 'h', y: Number(m[3]), said: m[0] } : null;
}

// ── The runs ─────────────────────────────────────────────────────────────────
const PHASES = [];
const phase = (n, title, base, checks, fn) => PHASES.push({ n, title, base, checks, fn });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}
// Checks that hold on the app as it was: kept behaviour, not new (see the header).
const KEPT = new Set(['A2', 'D2', 'K1', 'L2', 'L3', 'Z1', 'N1', 'N2']);
const ZEBRA = 'Zebra drill'; const QUOKKA = 'Quokka review'; const WOMBAT = 'Wombat recap';
const K = { zebra: [fold(ZEBRA)], quokka: [fold(QUOKKA)], wombat: [fold(WOMBAT)] };
/** Study's Home is in front: the active editor is Study's and shows the task. */
const onStudyHome = (S, keys) => until(async () => { const a = await hm(S, 'active'); return a && a.id.startsWith(STUDY) && (await tickOf(S, keys)) ? a : null; }, 6000, 150);
const setTool = async (S, id, on) => S.page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });

phase(1, 'Home on a study day: landing, the exam line, the weeks, the strip, the paper and its doors, the tasks changed in place, the day closing, a restart (A to J)', 'full', {
  '0.1': 'ground: the app made the subject (its five papers in Study\'s record, Mack (1994) with a notes page made on Papers and holding its guide and its source file), Worksheets holds four problems of Mack (1994), and New Plan made "Spring Block" with its phases',
  '0.2': 'ground: the plan as New Plan wrote it: today is a study day whose Tasks are one reading of Mack (1994), and tomorrow holds Tasks',
  A1: 'the Study icon of the activity bar pressed: Home is in front, in a tab, with today\'s task on it',
  A2: 'the app Home\'s Study card still leads to Study\'s Home with today\'s task (kept: the old Home had it)',
  // The header drawn again 2026-12-31 ("TYhis looks busy"): the title, one quiet line under it; the exam's date is on Plan's last week.
  B1: 'the header names the exam (the subject) as a heading, with one line under it: the days to go, the week and the phase; no date',
  B2: 'the exam line says "Week N of M" (N the plan\'s week from its start, M its weeks to the exam) and today\'s phase',
  B3: 'the exam line says the days to go ("25 days to go")',
  B4: 'So Far says the hours this week, "0 of Y h", Y the week\'s planned hours',
  C1: 'a line of the weeks to the exam: something named for the weeks, a part for each week (or saying N of M), and only today\'s phase named on Home (in the exam line)',
  C2: 'the week is a strip of seven days, Monday to Sunday, each a control named with its weekday and date; today\'s is marked; a study day says its hours, a day without hours that it is off; today and tomorrow name their paper',
  D1: 'today\'s paper is named as a heading (Mack (1994)) and has the doors Guide, Source, Notes and Problems',
  D2: 'the plan\'s task for today is a line with a tick (not ticked) and its time; every control on Home has a name a screen reader reads (kept: the old Home had it)',
  D3: 'the Guide door opens Mack\'s guide PDF in the editor, at a page',
  D4: 'the Source door opens Mack\'s source file (Mack 1994.pdf), not the guide',
  D5: 'the Notes door opens Mack\'s page in the subject\'s Notes',
  D6: 'the Problems door opens Worksheets on a problem (its sheet with the rating), leaving Home behind',
  D8: 'nothing explains or repeats itself: no clock, no "Yours", no sentence on dragging, no "Open Mack (1994)"; a right-click on a task opens its menu, and on Problems offers New Quiz',
  D7: 'Worksheets turned off: the Problems door goes from Home at once, the other doors stay; turned on, it is back',
  E1: 'Add Task adds a task he names to today: it is a line with a tick, not ticked',
  E2: 'Add Task twice more: each task is on today once, after the plan\'s task, in the order added',
  F1: 'Tab reaches the plan task\'s tick and Space ticks it; Study\'s own record has it done (st_tasks, today, done) and no old tick row was written',
  F2: 'a click unticks it (the record follows) and a second click ticks it again',
  F3: 'a ticked task is given 30 minutes on its line, and the hours this week say 0.5 of Y h (or 30 min)',
  F4: 'a task not ticked is given 40 minutes: its line says 40 min',
  G1: 'a task is moved up one place by the keys alone',
  G2: 'and up again, above the plan\'s task: the order on screen is his',
  G3: 'a task is moved to tomorrow from its menu: it leaves today, the record has it on tomorrow, and (when tomorrow is in the week) pressing tomorrow on the strip shows it there',
  G4: 'a task is removed from its menu: it leaves today',
  H1: 'pressing another day of the strip shows that day (it is marked, its tasks are listed, today\'s are not); pressing today brings today back',
  H3: 'pressing the day of this week that has no hours shows it: it is marked, Home says it is a day off, and none of today\'s tasks are listed; pressing today brings today back',
  H2: '"So far" is on Home with its figures: the papers (k of 5) and the hours (x of y)',
  I1: 'the app closed and opened: what he placed is as he left it (the order, the tick and its 30 minutes, the 40 minutes, the task on tomorrow, the removed one gone)',
  I2: 'and after Study is turned off and on',
  J1: 'while a task of today is not ticked Home does not say the day is done; the last one ticked, its name is "Done for Today", said once, with nothing under it',
  J2: 'the closed day is still closed after the app is closed and opened',
  Z1: 'nothing Home did touched the canvas: no page went to the Trash or was deleted, and the plan\'s Days hold the Tasks New Plan wrote (kept: the old Home wrote none either)',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const V = VARIANTS.full;
  const p = mustPlan(ws);
  const B = (await S.today()).date;
  if (B !== ctx.day) console.log(`   note: today is ${B}, the base was made on ${ctx.day}`);
  const start = addDays(ctx.day, -V.startBack); const exam = addDays(ctx.day, V.examOn);
  const T1 = planTasksOn(ws, p, B)[0] || null;
  const tomorrow = addDays(B, 1);
  const tmTasks = planTasksOn(ws, p, tomorrow);
  const mack = PAPERS[0];
  await check(c, '0.1', async () => {
    const s = subjectOf(ws);
    const mackNotes = notesPageOf(ws, s, mack.name);
    const notesAlive = !!mackNotes && coreAll(ws, 'SELECT id FROM pages WHERE id = ? AND is_archived = 0', [mackNotes]).length === 1;
    const units = unitsIn(ws, p);
    const mat = units[0] ? units[0].material : '';
    const problems = coreAll(ws, 'SELECT COUNT(*) AS n FROM ws_items WHERE paper = ?', [WS_PAPER])[0]?.n ?? 0;
    const phases = phasesIn(ws, p).map((r) => `${r.name} (${r.work})`);
    const ok = same(units.map((u) => u.name), PAPERS.map((x) => x.name)) && notesAlive && mat.includes(base(mack.guide)) && mat.includes(base(V.source.file)) && problems === V.problems && phases.length > 0;
    return [ok, { papers: units.map((u) => u.name), mackNotesPage: mackNotes || 'none', notesAlive, mackHoldsGuide: mat.includes(base(mack.guide)), mackHoldsSource: mat.includes(base(V.source.file)), problems, phases, days: daysIn(ws, p).length }];
  });
  await check(c, '0.2', async () => {
    const r = dayRow(ws, p, B);
    const t = planTasksOn(ws, p, B);
    const ok = !!r && r.type === 'Study' && t.length === 1 && t[0].kind === 'read' && t[0].paper === mack.name && t[0].from >= 1 && t[0].to > t[0].from && tmTasks.length > 0;
    return [ok, { today: B, weekday: weekdayOf(B), type: r?.type, phase: r?.phase, planned: r?.planned, tasks: r?.tasks, tomorrow: dayRow(ws, p, tomorrow)?.tasks }];
  });
  if (!T1) throw new Error(`today (${B}) has no task in the plan New Plan made: the run stands on one`);
  const todayRow = dayRow(ws, p, B);
  const before = canvasState(ws, p);
  const marksBefore = oldMarks(ws);
  const week = weekOf(B);
  const N = weeksBetween(start, B) + 1;
  const M = weeksBetween(start, exam) + 1;
  const Ms = wdIndex(exam) === 0 ? [M, M - 1] : [M];   // an exam on a Monday: its week holds no study day, so one fewer is as true
  const plannedWeek = daysIn(ws, p).filter((d) => d.date >= week[0].date && d.date <= week[6].date).reduce((t, d) => t + d.planned, 0);

  // A. Landing.
  await check(c, 'A1', async () => {
    const hit = await S.press('body', /^Study$/, '.activity-bar-item, [data-part-id="workbench.parts.activitybar"] [role="tab"], [data-part-id="workbench.parts.activitybar"] button');
    if (!hit) return [false, 'no Study icon in the activity bar'];
    const on = await onStudyHome(S, T1.keys);
    await S.shot('1-landed');
    return [!!on, { pressed: hit.name, active: on || (await hm(S, 'active')), tabs: (await S.tabs()).map((t) => t.label) }];
  });
  await check(c, 'A2', async () => {
    await S.cmd('home.open'); await sleep(1800);
    const card = await hm(S, 'studyCard');
    if (!card) return [false, 'no Study card with a button on the app Home'];
    await S.page.mouse.click(card.button.x, card.button.y);
    const on = await onStudyHome(S, T1.keys);
    return [!!on, { card: card.text.slice(0, 90), pressed: card.button.name, active: on || (await hm(S, 'active')) }];
  });
  const shown = await openHome(S, [T1.keys], 10_000);
  await S.shot('1-home');

  // B. The exam line.
  await check(c, 'B1', async () => {
    const t = await homeText(S); const heads = await hm(S, 'headings');
    const named = heads.some((h) => fold(h).includes(fold(SUBJECT)) || fold(h) === fold('Exam 7'));
    const line = /\b\d+ days? to go · Week \d+ of \d+ · \S/.exec(t);
    const dated = dateWordsRe(exam).exec(t);
    return [named && !!line && !dated, { headings: heads.slice(0, 8), line: line ? line[0] : 'none', date: dated ? dated[0] : 'none' }];
  });
  await check(c, 'B2', async () => {
    const t = await homeText(S);
    const said = /\bweek\s+(\d+)\s+of\s+(\d+)\b/i.exec(t);
    const ok = !!said && Number(said[1]) === N && Ms.includes(Number(said[2])) && t.toLowerCase().includes(todayRow.phase.toLowerCase());
    return [ok, { want: `Week ${N} of ${Ms.join(' or ')}`, said: said ? said[0] : 'no "Week N of M"', phase: todayRow.phase, phaseNamed: t.toLowerCase().includes(todayRow.phase.toLowerCase()) }];
  });
  await check(c, 'B3', async () => {
    const t = await homeText(S);
    const n = Math.round((utc(exam) - utc(B)) / DAY_MS);
    const said = /\b(\d+)\s+days?\s+to\s+go\b/i.exec(t);
    return [!!said && Number(said[1]) === n, { want: `${n} days to go`, said: said ? said[0] : (/\b\d+\s+days?\b[^.]{0,30}/i.exec(t) || ['no "days to go"'])[0] }];
  });
  await check(c, 'B4', async () => {
    const h = hoursThisWeek(await homeText(S));
    return [!!h && h.x === 0 && h.y === plannedWeek, { want: `0 of ${plannedWeek} h, this week`, said: h ? h.said : 'no "X of Y h … this week"' }];
  });

  // C. The weeks and the week.
  await check(c, 'C1', async () => {
    const t = (await homeText(S)).toLowerCase();
    const phases = phasesIn(ws, p).map((r) => norm(r.name));
    const missing = phases.filter((n) => !t.includes(n.toLowerCase()));
    const lines = await hm(S, 'weeksLine');
    const fits = lines.find((l) => Ms.includes(l.parts) || Ms.includes(l.items) || Ms.includes(Number(l.max)) || Ms.some((m) => new RegExp(`\\b${N}\\s+of\\s+${m}\\b`).test(l.name)));
    return [!!fits && phases.length > 1 && phases.slice(1).filter((n) => !/^(notes|problems)$/i.test(n)).every((n) => missing.includes(n)), /* Notes and Problems are doors of the paper too */ { weeks: Ms, line: fits || (lines.length ? lines.slice(0, 3) : 'nothing on Home is named for the weeks'), phases, phasesNotNamed: missing }];
  });
  const stripNow = () => hm(S, 'days', week);
  await check(c, 'C2', async () => {
    const d = await stripNow();
    const rows = week.map((w) => dayRow(ws, p, w.date));
    const said = (i) => (d[i] ? `${d[i].name} ${d[i].text}` : '');
    const hoursOk = week.map((w, i) => { const r = rows[i]; if (!d[i] || !r) return true; return r.planned > 0 ? new RegExp(`(^|[^\\d.])${r.planned}\\s*h\\b`, 'i').test(said(i)) : /\boff\b|\brest\b|\bfree\b/i.test(said(i)); });
    const paperOk = [B, tomorrow].map((date) => { const i = week.findIndex((w) => w.date === date); const t = planTasksOn(ws, p, date); return i < 0 || !t.length || (!!d[i] && fold(said(i)).includes(firstWord(t[0].paper))); });
    const marked = d.map((x, i) => (x && x.marked ? week[i].wd : null)).filter(Boolean);
    const ok = d.every(Boolean) && same(marked, [weekdayOf(B)]) && hoursOk.every(Boolean) && paperOk.every(Boolean);
    return [ok, { days: week.map((w, i) => (d[i] ? `${w.wd} ${w.d}: "${said(i).slice(0, 60)}"` : `${w.wd} ${w.d}: no control`)), marked, hoursSaid: hoursOk, todayAndTomorrowNameTheirPaper: paperOk }];
  });

  // D. The paper, its doors, its task.
  await check(c, 'D1', async () => {
    const heads = await hm(S, 'headings');
    const d = await doorsOn(S);
    return [heads.some((h) => fold(h).includes(fold(mack.name))) && DOORS.every((k) => d[k]), { headings: heads.slice(0, 10), doors: doorsWords(d) }];
  });
  await check(c, 'D2', async () => {
    const t = await tickOf(S, T1.keys);
    const L = await hm(S, 'line', T1.keys);
    const un = await hm(S, 'unnamed');
    const time = L ? /\b\d+(?:\.\d+)?\s*(?:min|h)\b/i.exec(L.text) : null;
    return [shown && !!t && !t.checked && !!time && un.length === 0, { task: T1.words, tick: t ? `${t.name} (${t.checked ? 'ticked' : 'not ticked'})` : 'none', line: L?.text, time: time ? time[0] : 'none', unnamed: un }];
  });
  const back = () => openHome(S, [T1.keys], 8000);
  const activeHolds = (name) => until(async () => { const x = await hm(S, 'active'); return x && fold(x.all + x.tabs.join(' ')).includes(fold(name)) ? x : null; }, 8000, 150);
  await check(c, 'D3', async () => {
    const d = await pressDoor(S, 'Guide');
    if (!d) return [false, `no Guide door (${doorsWords(await doorsOn(S))})`];
    const a = await activeHolds(base(mack.guide));
    const pg = a ? await until(async () => { const v = await hm(S, 'pdfPage'); return v && /^\d+$/.test(v) ? v : null; }, 8000, 200) : null;
    await S.shot('1-door-guide');
    return [!!a && !!pg && Number(pg) >= 1 && Number(pg) <= mack.pages, { door: d.name, active: a || (await hm(S, 'active')), page: pg ?? 'no Page number field' }];
  });
  await back();
  await check(c, 'D4', async () => {
    const d = await pressDoor(S, 'Source');
    if (!d) return [false, `no Source door (${doorsWords(await doorsOn(S))})`];
    const a = await activeHolds(base(V.source.file));
    return [!!a, { door: d.name, want: base(V.source.file), active: a || (await hm(S, 'active')) }];
  });
  await back();
  await check(c, 'D5', async () => {
    const d = await pressDoor(S, 'Notes');
    if (!d) return [false, `no Notes door (${doorsWords(await doorsOn(S))})`];
    const notesId = notesPageOf(ws, subjectOf(ws), mack.name);
    const pageRow = notesId ? { pageId: notesId } : null;
    const a = await until(async () => { const x = await hm(S, 'active'); return x && pageRow && x.all.includes(pageRow.pageId) ? x : null; }, 8000, 150);
    return [!!a, { door: d.name, notesPage: pageRow ? pageRow.pageId : 'none', active: a || (await hm(S, 'active')) }];
  });
  await back();
  await check(c, 'D6', async () => {
    const had = await hm(S, 'rating');
    const d = await pressDoor(S, 'Problems');
    if (!d) return [false, `no Problems door (${doorsWords(await doorsOn(S))})`];
    const on = await until(async () => ((await hm(S, 'rating')) > 0 ? hm(S, 'active') : null), 40_000, 250);
    await S.shot('1-door-problems');
    const ok = had === 0 && !!on && !on.id.startsWith(STUDY);
    if (on) { await S.cmd('workbench.action.closeActiveEditor'); await sleep(400); }
    return [ok, { door: d.name, problemShown: !!on, active: on || (await hm(S, 'active')) }];
  });
  await back();
  await check(c, 'D8', async () => {
    const t = await homeText(S);
    const at = (sel) => S.page.evaluate((sel) => { const n = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!n) return null; const b = n.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, icons: n.querySelectorAll('svg').length }; }, sel);
    const menuAt = async (p) => { if (!p) return []; await S.page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(400); const m = await S.page.evaluate(() => [...document.querySelectorAll('.context-menu [role^="menuitem"]')].map((n) => n.innerText.trim())); await S.page.keyboard.press('Escape'); await sleep(250); return m; };
    const mins = await at('.st-home__minsbtn');
    const task = await menuAt(await at('.st-home__task .st-home__words'));
    const problems = await menuAt(await at('.st-paper__door[data-door^="tool:"]'));
    const said = ['Yours', 'Drag a task', 'to spare', `Open ${mack.name}`].filter((w) => t.includes(w));
    return [!said.length && !!mins && mins.icons === 0 && task.includes('Move to Tomorrow') && task.includes('Move to…') && problems.includes('New Quiz'), { said, minutesIcons: mins ? mins.icons : 'no minutes', task, problems }];
  });
  await check(c, 'D7', async () => {
    const d0 = await doorsOn(S);
    if (!d0.Problems) return [false, `no Problems door to begin with (${doorsWords(d0)})`];
    const off = await setTool(S, WS_TOOL, false);
    const gone = await until(async () => { const d = await doorsOn(S); return !d.Problems && d.Guide && d.Notes ? d : null; }, 6000, 150);
    const dOff = await doorsOn(S);
    const on = await setTool(S, WS_TOOL, true);
    const backAgain = await until(async () => (await doorsOn(S)).Problems, 15_000, 200);
    return [off === true && on === true && !!gone && !!backAgain, { whileOff: doorsWords(dOff), backWhenOn: !!backAgain }];
  });
  if (await setTool(S, WS_TOOL, true) !== true) console.log('   note: Worksheets could not be turned back on');
  await back();

  // E. Add Task.
  const named = { T1: T1.keys, Zebra: K.zebra, Quokka: K.quokka, Wombat: K.wombat };
  await check(c, 'E1', async () => {
    const r = await addTask(S, ZEBRA, 25);
    if (!r.ok) return [false, r.why];
    await S.shot('1-added');
    return [!r.tick.checked && same(await orderOf(S, named), ['T1', 'Zebra']), { how: r.how, tick: r.tick.name, order: await orderOf(S, named), line: (await hm(S, 'line', K.zebra))?.text }];
  });
  await check(c, 'E2', async () => {
    const a = await addTask(S, QUOKKA, 20);
    const b = await addTask(S, WOMBAT, 15);
    const order = await orderOf(S, named);
    return [a.ok && b.ok && same(order, ['T1', 'Zebra', 'Quokka', 'Wombat']), { second: a.ok ? 'added' : a.why, third: b.ok ? 'added' : b.why, order }];
  });

  // F. The tick and the minutes.
  const doneToday = () => { const r = recordTasks(ws, B); return r === null ? null : r.filter((x) => Number(x.done_at) > 0).length; };
  await check(c, 'F1', async () => {
    const reach = await tabInto(S, T1.keys, (a) => a.isTick);
    if (!reach.reached) return [false, { tab: reach }];
    await S.page.keyboard.press('Space');
    const on = await waitTick(S, T1.keys, true);
    const rec = await until(() => (doneToday() === 1 ? 1 : null), 4000, 150);
    return [!!on && rec === 1 && same(oldMarks(ws), marksBefore), { tabPresses: reach.presses, ticked: !!on, recordDoneToday: doneToday() ?? 'Study keeps no st_tasks table', oldTickRows: oldMarks(ws).length - marksBefore.length }];
  });
  await check(c, 'F2', async () => {
    if (!(await tickOf(S, T1.keys))?.checked) return [false, 'the task is not ticked to begin with (F1)'];
    await clickTick(S, T1.keys);
    const off = await waitTick(S, T1.keys, false);
    const rec0 = await until(() => (doneToday() === 0 ? true : null), 4000, 150);
    await sleep(250);
    await clickTick(S, T1.keys);
    const on = await waitTick(S, T1.keys, true);
    const rec1 = await until(() => (doneToday() === 1 ? true : null), 4000, 150);
    return [!!off && !!rec0 && !!on && !!rec1, { unticked: !!off, recordThen: rec0 ? 0 : doneToday(), tickedAgain: !!on, recordNow: doneToday() }];
  });
  if (!(await tickOf(S, T1.keys))?.checked) { await clickTick(S, T1.keys); await waitTick(S, T1.keys, true, 2500); }
  await check(c, 'F3', async () => {
    if (!(await tickOf(S, T1.keys))?.checked) return [false, 'the plan\'s task could not be ticked'];
    const r = await giveMinutes(S, T1.keys, 30);
    const h = await until(async () => { const x = hoursThisWeek(await homeText(S)); return x && ((x.unit === 'h' && x.x === 0.5) || (x.unit === 'min' && x.x === 30)) ? x : null; }, 4000, 200);
    const said = hoursThisWeek(await homeText(S));
    return [r.ok && !!h && h.y === plannedWeek, { minutes: r.ok ? `given by ${r.how}` : r.why, line: r.line, thisWeek: said ? said.said : 'no "X of Y h … this week"', wantY: plannedWeek }];
  });
  await check(c, 'F4', async () => {
    const r = await giveMinutes(S, K.zebra, 40);
    return [r.ok, r.ok ? { how: r.how, line: r.line } : (r.why || { line: r.line, how: r.how })];
  });

  // G. The order, another day, removed.
  await check(c, 'G1', async () => {
    const r = await keyMove(S, named, 'Quokka', 'Up');
    return [r.ok && same(r.order, ['T1', 'Quokka', 'Zebra', 'Wombat']), r];
  });
  await check(c, 'G2', async () => {
    const r = await keyMove(S, named, 'Quokka', 'Up');
    await S.shot('1-reordered');
    return [r.ok && same(r.order, ['Quokka', 'T1', 'Zebra', 'Wombat']), r];
  });
  const tmIdx = week.findIndex((w) => w.date === tomorrow);
  const pressDay = async (i) => { const d = (await stripNow())[i]; if (!d) return null; await S.page.mouse.click(d.x, d.y); await sleep(600); if ((await S.find('body', /./, MENU_ITEMS)).length) await S.page.keyboard.press('Escape'); return d; };
  await check(c, 'G3', async () => {
    const r = await menuPick(S, K.zebra, /tomorrow/i, /^move\b/i);
    if (!r.ok) return [false, r.why];
    const left = await waitTick(S, K.zebra, null, 4000);
    const rec = await until(() => { const t = recordTitled(ws, ZEBRA); return t && t.length === 1 && t[0].date === tomorrow ? t[0] : null; }, 4000, 150);
    let there = 'tomorrow is not in this week';
    if (tmIdx >= 0) {
      await pressDay(tmIdx);
      there = !!(await until(() => tickOf(S, K.zebra), 4000, 150));
      await pressDay(week.findIndex((w) => w.date === B));
      await until(() => tickOf(S, T1.keys), 4000, 150);
    }
    const t = recordTitled(ws, ZEBRA);
    return [!!left && !!rec && there !== false, { picked: r.picked, leftToday: !!left, record: t === null ? 'Study keeps no st_tasks table' : t.map((x) => x.date), want: tomorrow, shownOnTomorrow: there }];
  });
  await check(c, 'G4', async () => {
    const r = await menuPick(S, K.wombat, /^(remove|delete)\b/i);
    if (!r.ok) return [false, r.why];
    const left = await waitTick(S, K.wombat, null, 4000);
    return [!!left && same(await orderOf(S, named), ['Quokka', 'T1']), { picked: r.picked, leftToday: !!left, order: await orderOf(S, named) }];
  });

  // H. Another day, and so far.
  await check(c, 'H1', async () => {
    const todayIdx = week.findIndex((w) => w.date === B);
    const i = tmIdx >= 0 ? tmIdx : todayIdx - 1;
    const d0 = (await stripNow())[i];
    if (!d0) return [false, `no control for ${week[i].wd} ${week[i].d} on Home`];
    const longBefore = new RegExp(`\\b${week[i].long}\\b`).test(await homeText(S));
    await pressDay(i);
    const its = planTasksOn(ws, p, week[i].date);
    const seen = await until(async () => { const d = (await stripNow())[i]; const mine = (await hm(S, 'ticks', its.map((t) => t.keys))).every(Boolean); const gone = !(await tickOf(S, T1.keys)); return d && d.marked && mine && gone ? d : null; }, 5000, 200);
    await S.shot('1-another-day');
    const t = await homeText(S);
    const saysDay = longBefore || new RegExp(`\\b${week[i].long}\\b|\\btomorrow\\b|\\byesterday\\b`, 'i').test(t);
    const state = { pressed: `${week[i].wd} ${week[i].d}`, wasMarkedBefore: d0.marked, markedNow: !!(await stripNow())[i]?.marked, itsTasks: its.map((x) => x.words), itsTasksShown: (await hm(S, 'ticks', its.map((x) => x.keys))).map(Boolean), todaysTaskStillShown: !!(await tickOf(S, T1.keys)), saysTheDay: saysDay };
    await pressDay(todayIdx);
    const backOn = await until(async () => { const d = (await stripNow())[todayIdx]; return d && d.marked && (await tickOf(S, T1.keys)) ? d : null; }, 5000, 200);
    return [!d0.marked && !!seen && saysDay && !!backOn, { ...state, todayBack: !!backOn }];
  });
  await check(c, 'H3', async () => {
    const todayIdx = week.findIndex((w) => w.date === B);
    const offWd = weekOf(addDays(B, -2)).find((w) => w.date === addDays(B, -2)).wd;
    const i = week.findIndex((w) => w.wd === offWd);
    const d0 = (await stripNow())[i];
    if (!d0) return [false, `no control for ${week[i].wd} ${week[i].d} on Home`];
    const offWords = (t) => (t.match(/\b(day off|off|rest|free)\b/gi) || []).length;
    const before = offWords(await homeText(S));
    await pressDay(i);
    const its = planTasksOn(ws, p, week[i].date);
    const seen = await until(async () => { const d = (await stripNow())[i]; return d && d.marked && !(await tickOf(S, T1.keys)) && offWords(await homeText(S)) > before ? d : null; }, 5000, 200);
    await S.shot('1-day-off');
    const state = { pressed: `${week[i].wd} ${week[i].d}`, planTasksThatDay: its.length, markedNow: !!(await stripNow())[i]?.marked, saysOffMoreThanBefore: offWords(await homeText(S)) > before, todaysTaskStillShown: !!(await tickOf(S, T1.keys)) };
    await pressDay(todayIdx);
    const backOn = await until(async () => { const d = (await stripNow())[todayIdx]; return d && d.marked && (await tickOf(S, T1.keys)) ? d : null; }, 5000, 200);
    return [its.length === 0 && !!seen && !!backOn, { ...state, todayBack: !!backOn }];
  });
  await back();
  await check(c, 'H2', async () => {
    const t = await homeText(S);
    const sofar = (await hm(S, 'text')).split('\n').some((l) => /^so far:?$/i.test(l.trim()));
    const papers = new RegExp(`\\bpapers\\s+(\\d+) of ${PAPERS.length}\\b`, 'i').exec(t);
    const hours = /\bhours?\b[^a-z]{0,6}(\d+(?:\.\d+)?)\s*of\s*(\d+(?:\.\d+)?)/i.exec(t);
    return [sofar && !!papers && !!hours, { soFar: sofar, papers: papers ? papers[0] : 'no "k of 5 papers"', hours: hours ? hours[0] : 'no "Hours x of y"' }];
  });

  // I. What he placed stays placed.
  const stateNow = async () => {
    const order = await orderOf(S, named);
    const t1 = await tickOf(S, T1.keys); const q = await tickOf(S, K.quokka);
    const rec = recordTitled(ws, ZEBRA);
    return { order, t1Ticked: !!t1 && t1.checked, t1Has30: minutesShown(await hm(S, 'line', T1.keys), 30), quokkaTicked: !!q && q.checked, zebraOn: rec === null ? 'no st_tasks' : rec.map((x) => x.date).join(','), wombat: !!(await tickOf(S, K.wombat)), thisWeek: hoursThisWeek(await homeText(S))?.said ?? 'none' };
  };
  const wantState = (s) => same(s.order, ['Quokka', 'T1']) && s.t1Ticked && s.t1Has30 && !s.quokkaTicked && s.zebraOn === tomorrow && !s.wombat;
  await check(c, 'I1', async () => {
    const was = await stateNow();
    await restart(S);
    await openHome(S, [T1.keys], 12_000);
    const now = await stateNow();
    let zebra40 = 'tomorrow is not in this week';
    if (tmIdx >= 0) { await pressDay(tmIdx); await until(() => tickOf(S, K.zebra), 4000, 150); zebra40 = minutesShown(await hm(S, 'line', K.zebra), 40); await pressDay(week.findIndex((w) => w.date === B)); await until(() => tickOf(S, T1.keys), 4000, 150); }
    await S.shot('1-after-restart');
    return [wantState(was) && wantState(now) && same(was, now) && zebra40 !== false, { before: was, after: now, zebraHas40OnTomorrow: zebra40 }];
  });
  await check(c, 'I2', async () => {
    await S.setStudy(false); await sleep(900); await S.setStudy(true);
    await S.page.evaluate(installHomeHelpers);
    await openHome(S, [T1.keys], 12_000);
    const now = await stateNow();
    return [wantState(now), now];
  });

  // J. The day closes.
  const DONE = /\bdone for today\b/i;
  await check(c, 'J1', async () => {
    await openHome(S, [T1.keys, K.quokka], 8000);
    const early = DONE.test(await homeText(S));
    if (!(await tickOf(S, T1.keys))?.checked) { await clickTick(S, T1.keys); await waitTick(S, T1.keys, true, 2500); }
    if (!(await clickTick(S, K.quokka))) return [false, { saidBeforeAllTicked: early, why: 'no second task of today to tick last (E2)' }];
    const closed = await until(async () => (DONE.test(await homeText(S)) ? true : null), 5000, 200);
    await S.shot('1-closed');
    const lines = (await hm(S, 'text')).split('\n').filter((l) => /\btomorrow\b/i.test(l));
    const once = ((await hm(S, 'text')).match(/done for today/gi) || []).length === 1;
    return [!early && !!closed && once && !lines.length, { saidBeforeAllTicked: early, doneForToday: !!closed, tomorrowLines: lines.map((l) => l.slice(0, 120)).slice(0, 4), tomorrowInPlan: dayRow(ws, p, tomorrow)?.tasks }];
  });
  await check(c, 'J2', async () => {
    await restart(S);
    await openHome(S, [], 0);
    const closed = await until(async () => (DONE.test(await homeText(S)) ? true : null), 8000, 200);
    return [!!closed, { doneForTodayAfterRestart: !!closed, recordDoneToday: doneToday() ?? 'Study keeps no st_tasks table' }];
  });
  await check(c, 'Z1', async () => {
    const after = canvasState(ws, mustPlan(ws));
    const lost = Object.keys(before.pages).filter((id) => !(id in after.pages));
    const trashed = Object.keys(before.pages).filter((id) => id in after.pages && after.pages[id] && !before.pages[id]);
    const tasksSame = same(before.tasks, after.tasks);
    return [lost.length === 0 && trashed.length === 0 && tasksSame, { pagesDeleted: lost.length, pagesTrashed: trashed.length, daysTasksUnchanged: tasksSame }];
  });
});

phase(2, 'The next day: an old tick carried in, doors only where something is behind them, the carried row, Start at the page, the plan\'s databases in the Trash (K to N)', 'bare', {
  '0.3': 'ground: in Pacific/Pago_Pago today (E) the plan holds a reading of Mack (1994) and a second task; Mack\'s reading stands ticked in Study\'s record (written with the app closed); no paper has a source file and Worksheets holds no problem',
  K1: 'on E, the reading ticked before the run (in Study\'s record, the app closed) shows ticked on Home and the other task not',
  K2: 'on E, the paper has its Guide and Notes doors and no Source and no Problems door: nothing is behind them',
  K3: 'on E, Add Task adds "Zebra drill"; it is left undone',
  '0.4': 'ground: in Pacific/Kiritimati today (L) is after E, and the plan\'s first task of L is a reading starting after page 1',
  L1: 'on L, the two tasks left undone on E (the plan\'s and the one he added) are a row each under Not Finished, marked with E\'s day, with Move to Today and Move to Tomorrow in the menu; today\'s own tasks are listed, and the task ticked on E is not carried',
  L2: 'Start (or Open) on today\'s first task, a reading from a later page, opens that paper\'s guide at that page (kept: the old Home\'s Open did)',
  L3: 'the carried reading dragged by its grip onto today in the strip: it is among today\'s tasks, its carried row is gone (kept: the old Home had it)',
  L4: 'Tomorrow on the carried "Zebra drill": its row is gone, it is not among today\'s tasks, the record has it on tomorrow',
  L5: 'after the app is closed and opened both stay where he put them: nothing is carried again',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const p = mustPlan(ws);
  const E = (await S.today()).date;
  if (E !== ctx.day) console.log(`   note: today is ${E}, the base was made on ${ctx.day}`);
  const eTasks = planTasksOn(ws, p, E);
  const eMack = eTasks.find((t) => t.kind === 'read' && t.paper === PAPERS[0].name) || null;
  const eOther = eTasks.find((t) => t !== eMack) || null;
  await check(c, '0.3', async () => {
    const done = (recordTasks(ws, E) || []).filter((x) => Number(x.done_at) > 0).map((x) => x.title);
    const mats = unitsIn(ws, p).map((u) => u.material).join(' ');
    const problems = coreAll(ws, 'SELECT COUNT(*) AS n FROM ws_items')[0]?.n ?? 0;
    return [!!eMack && !!eOther && done.length === 1 && done[0] === eMack.words && !/(^|\s)source:/.test(mats) && problems === 0, { E, tasks: eTasks.map((t) => t.words), tickedInRecord: done, problems }];
  });
  if (!eMack || !eOther) throw new Error(`today (${E}) has not Mack's reading and a second task: "${dayRow(ws, p, E)?.tasks}"`);
  const shown = await openHome(S, [eMack.keys, eOther.keys], 12_000);
  await S.shot('2-home-E');
  await check(c, 'K1', async () => {
    const [a, b] = await hm(S, 'ticks', [eMack.keys, eOther.keys]);
    return [shown && !!a && a.checked && !!b && !b.checked, { ticked: a ? `${a.name}: ${a.checked}` : 'none', other: b ? `${b.name}: ${b.checked}` : 'none' }];
  });
  await check(c, 'K2', async () => {
    const d = await doorsOn(S);
    return [!!d.Guide && !!d.Notes && !d.Source && !d.Problems, doorsWords(d)];
  });
  await check(c, 'K3', async () => {
    const r = await addTask(S, ZEBRA, 25);
    if (r.ok) await sleep(1200);
    return [r.ok && !r.tick.checked, r.ok ? { how: r.how, tick: r.tick.name } : r.why];
  });

  await restart(S, 'Pacific/Kiritimati');
  const L = (await S.today()).date;
  console.log(`   note: today was ${E} (Pacific/Pago_Pago) and is ${L} (Pacific/Kiritimati)`);
  const lTasks = planTasksOn(ws, p, L);
  const next = lTasks[0] || null;
  await check(c, '0.4', async () => [L > E && !!next && next.kind === 'read' && next.from > 1, { E, L, tasksOfL: lTasks.map((t) => t.words) }]);
  await openHome(S, lTasks.map((t) => t.keys), 12_000);
  await S.shot('2-home-L');
  /** The menu of a task left from another day, read and closed; with `pick`, that item pressed. */
  const carriedMenu = async (r, pick = '') => {
    await S.page.mouse.click(r.more.x, r.more.y); await sleep(400);
    const items = await S.page.evaluate(() => [...document.querySelectorAll('.context-menu [role^="menuitem"]')].map((n) => { const b = n.getBoundingClientRect(); return { name: n.innerText.trim(), x: b.x + b.width / 2, y: b.y + b.height / 2 }; }));
    const at = pick ? items.find((i) => i.name === pick) : null;
    if (at) await S.page.mouse.click(at.x, at.y); else await S.page.keyboard.press('Escape');
    await sleep(300);
    return items.map((i) => i.name);
  };
  const rowOf = async (keys) => (await hm(S, 'carried')).find((r) => keys.every((k) => r.fold.includes(k))) || null;
  const named = Object.fromEntries([...lTasks.map((t, i) => [`L${i + 1}`, t.keys]), ['carriedReading', eOther.keys], ['Zebra', K.zebra]]);
  await check(c, 'L1', async () => {
    const marks = dayMarks(E, L);
    const rows = { reading: await rowOf(eOther.keys), zebra: await rowOf(K.zebra), tickedOnE: await rowOf(eMack.keys) };
    const inMenu = async (r) => (r ? carriedMenu(r) : []);
    const menus = [await inMenu(rows.reading), await inMenu(rows.zebra)];
    const good = (r) => !!r && marks.some((re) => re.test(r.text)) && menus.every((m) => m.includes('Move to Today') && m.includes('Move to Tomorrow'));
    const todays = await orderOf(S, named);
    const ok = good(rows.reading) && good(rows.zebra) && !rows.tickedOnE && lTasks.every((_, i) => todays.includes(`L${i + 1}`));
    return [ok, { carriedReading: rows.reading ? { row: rows.reading.text.slice(0, 120), menu: menus[0] } : 'no row', carriedZebra: rows.zebra ? { row: rows.zebra.text.slice(0, 120), menu: menus[1] } : 'no row', tickedOnECarried: !!rows.tickedOnE, todaysTasks: todays }];
  });
  await check(c, 'L2', async () => {
    if (!next || next.kind !== 'read') return [false, 'no reading first today (0.4)'];
    const L1 = await hm(S, 'line', next.keys);
    const inLine = L1 ? L1.controls.find((x) => !x.isTick && !x.disabled && /^(start|open)\b/i.test(x.name)) : null;
    const btn = inLine || (await hm(S, 'buttons', '^(start|open)\\b', 'i')).find((b) => !b.disabled && next.keys.every((k) => fold(b.name).includes(k))) || null;
    if (!btn) return [false, `no Start or Open control for "${next.words}" (its line: ${L1 ? L1.controls.map((x) => x.name.slice(0, 22)).join(' / ') : 'none'})`];
    await S.page.mouse.click(btn.x, btn.y);
    const paper = PAPERS.find((q) => q.name === next.paper);
    const a = await until(async () => { const x = await hm(S, 'active'); return x && fold(x.all + x.tabs.join(' ')).includes(fold(base(paper.guide))) ? x : null; }, 8000, 150);
    const pg = await until(async () => ((await hm(S, 'pdfPage')) === String(next.from) ? true : null), 8000, 200);
    await S.shot('2-start-at-page');
    return [!!a && !!pg, { pressed: btn.name, task: next.words, opened: !!a, page: (await hm(S, 'pdfPage')) ?? 'no Page number field', want: next.from }];
  });
  await openHome(S, lTasks.map((t) => t.keys), 10_000);
  await check(c, 'L3', async () => {
    const r = await rowOf(eOther.keys);
    if (!r) return [false, 'no carried row for the reading'];
    const day = await S.page.evaluate(() => { const n = document.querySelector('.st-home__striphost .px-day-strip__day[aria-current], .st-home__striphost .px-day-strip__day--today'); const b = n && n.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; });
    if (!day) return [false, 'today is not marked on the strip'];
    await S.page.mouse.move(r.grip.x, r.grip.y); await S.page.mouse.down(); await S.page.mouse.move(r.grip.x + 20, r.grip.y - 20, { steps: 4 }); await S.page.mouse.move(day.x, day.y, { steps: 10 }); await sleep(150); await S.page.mouse.up();
    const on = await until(async () => ((await tickOf(S, eOther.keys)) && !(await rowOf(eOther.keys)) ? true : null), 5000, 150);
    return [!!on, { dragged: 'onto today', amongTodays: !!(await tickOf(S, eOther.keys)), rowGone: !(await rowOf(eOther.keys)), todaysTasks: await orderOf(S, named) }];
  });
  const tomorrow = addDays(L, 1);
  await check(c, 'L4', async () => {
    const r = await rowOf(K.zebra);
    if (!r) return [false, 'no carried row for "Zebra drill"'];
    await carriedMenu(r, 'Move to Tomorrow');
    const gone = await until(async () => (!(await rowOf(K.zebra)) && !(await tickOf(S, K.zebra)) ? true : null), 5000, 150);
    const rec = await until(() => { const t = recordTitled(ws, ZEBRA); return t && t.length === 1 && t[0].date === tomorrow ? true : null; }, 4000, 150);
    const t = recordTitled(ws, ZEBRA);
    return [!!gone && !!rec, { pressed: 'Move to Tomorrow', rowGone: !(await rowOf(K.zebra)), amongTodays: !!(await tickOf(S, K.zebra)), record: t === null ? 'Study keeps no st_tasks table' : t.map((x) => x.date), want: tomorrow }];
  });
  const placed = async () => ({ todays: await orderOf(S, named), carriedRows: (await hm(S, 'carried')).length, zebraOn: (recordTitled(ws, ZEBRA) || []).map((x) => x.date).join(',') || 'none' });
  const wantPlaced = (s) => s.todays.includes('carriedReading') && !s.todays.includes('Zebra') && s.carriedRows === 0 && s.zebraOn === tomorrow;
  await check(c, 'L5', async () => {
    const was = await placed();
    await restart(S);
    await openHome(S, lTasks.map((t) => t.keys), 12_000);
    const now = await placed();
    return [wantPlaced(was) && wantPlaced(now) && same(was, now), { before: was, after: now }];
  });
});

// ── The workspaces the runs start from: made by the app, once each ──────────
/** Worksheets' problems of one paper, written into the table Worksheets made, with the app closed. */
function seedProblems(ws, n) {
  const d = new DatabaseSync(coreFile(ws));
  const sheet = (title) => JSON.stringify({ id: 'wb', sheetOrder: ['s1'], appVersion: '0.1', sheets: { s1: { id: 's1', name: 'Sheet1', rowCount: 40, columnCount: 12, cellData: { 0: { 0: { v: title } }, 2: { 1: { v: 'Given the following information:' } }, 4: { 1: { v: 'Accident Year' }, 2: { v: 'Reported' } }, 5: { 1: { v: 2021 }, 2: { v: 1200 } }, 7: { 1: { v: 'Question: estimate the ultimate loss.' } } } } } });
  try {
    const ins = d.prepare("INSERT INTO ws_items (title, question_md, created_at, sheet_json, paper, source, kind, quadrant, sheet_name, source_label) VALUES (?, '', ?, ?, ?, 'rf', 'quant', 1, ?, 'Probe workbook')");
    for (let i = 1; i <= n; i++) { const title = `RF Mack 1994 - ${i}`; ins.run(title, Date.now() - (40 + i) * DAY_MS, sheet(title), WS_PAPER, title); }
  } finally { d.close(); }
}
/** A tick made before the run, in Study's record, with the app closed: Mack's reading of `date`, 12 minutes. */
function seedTick(ws, date) {
  const d = new DatabaseSync(studyFile(ws));
  try {
    const r = d.prepare("UPDATE st_tasks SET done_at = ?, done_on = ?, minutes_done = 12 WHERE date = ? AND kind = 'read' AND title LIKE ?").run(Date.now(), date, date, `Read ${PAPERS[0].name}%`);
    if (Number(r.changes) !== 1) throw new Error(`the tick made before: ${r.changes} readings of ${PAPERS[0].name} on ${date} in st_tasks, not one`);
  } finally { d.close(); }
}
const BASE_WORKSPACE = path.join(OUT, 'runs', 'workspace');
const bases = {};
async function baseOf(kind) {
  if (bases[kind]) { if (bases[kind].failed) throw new Error(bases[kind].failed); useVariant(kind); return bases[kind]; }
  const V = VARIANTS[kind];
  const b = (bases[kind] = { snapshot: '', day: '', failed: '' });
  const fixtures = await makeFixtures(kind);
  const S = makeSession(await newRoot(`base-${kind}`, fixtures, BASE_WORKSPACE), V.zone);
  try {
    await S.open();
    const ws = S.workspace;
    const day = (await S.today()).date;
    b.day = day;
    // Three hours a day, none on the weekday of two days back (a day off in every week).
    const off = weekdayOf(addDays(day, -2));
    PERSONAL = Object.fromEntries(WEEKDAYS.map((d) => [d, d === off ? 0 : 3]));
    if (V.problems) {
      must(await until(() => coreAll(ws, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'ws_items'")[0]?.n === 1, 30_000, 250), 'Worksheets\' table of problems in the workspace file');
      await sleep(1200);
      await S.close();
      seedProblems(ws, V.problems);
      await S.open();
    }
    await makeSubject(S);
    if (!V.oldPlan) await makeNotesPage(S, PAPERS[0].name);
    const start = addDays(day, -V.startBack); const exam = addDays(day, V.examOn);
    if (V.oldPlan) {
      await sleep(2000);
      await S.close();
      b.old = seedOldPlan(ws, { start, exam });
      console.log(`[probe] base "${kind}" was made by the app (zone ${V.zone}, today ${day}): the subject from the syllabus; the plan "${OLD_PLAN}" ${start} to ${exam} written the old way into the canvas and st_plans, app closed`);
      throw Object.assign(new Error('done'), { done: true });
    }
    await makePlan(S, { start, exam });
    const span = V.startBack + V.examOn;
    const p = must(await until(() => { const x = planOf(ws); return wholePlan(x) && daysIn(ws, x).length === span ? x : null; }, 40_000, 150), `the plan "${PLAN}" with its ${span} days in Study's record`);
    // The plan places its tasks right after; they are waited for, then left to settle.
    let last = null; let since = Date.now();
    await until(() => { const t = JSON.stringify(tasksByDate(ws, p)); if (t !== last) { last = t; since = Date.now(); } return !blank(dayRow(ws, p, day)?.tasks) && Date.now() - since > 3000; }, 30_000, 250);
    if (kind === 'bare') { await sleep(1500); await S.close(); seedTick(ws, day); await S.open(); }
    console.log(`[probe] base "${kind}" was made by the app (zone ${V.zone}, today ${day}): the subject from the syllabus, the plan "${PLAN}" ${start} to ${exam}, no hours on ${off}; today's Tasks: ${dayRow(ws, p, day)?.tasks || 'none'}`);
    await sleep(2500);
  } catch (err) {
    if (err && err.done) { /* the old plan's base: nothing more to make */ } else {
    b.failed = `the base workspace (${kind}): ${String((err && err.message) || err).split('\n')[0].slice(0, 280)}`;
    if (S.page) await S.shot(`base-${kind}-stopped`);
    console.log(`[probe] ${b.failed}`);
    }
  } finally {
    await S.close();
  }
  if (b.failed) throw new Error(b.failed);
  b.snapshot = path.join(OUT, 'runs', `snapshot-${kind}`);
  await fs.rm(b.snapshot, { recursive: true, force: true });
  await fs.cp(BASE_WORKSPACE, b.snapshot, { recursive: true });
  await fs.rename(BASE_WORKSPACE, path.join(OUT, 'runs', `base-${kind}`, 'workspace-after')).catch(() => {});
  return b;
}

// ── Run 3: a plan made the old way, in the canvas, imported, its pages then in the Trash ──
/**
 * A plan as Study made it before plans moved into its own record, written
 * with the app closed in the shape of tests/unit/fixtures/studyOldPlan.ts:
 * a page under the subject's page holding four databases (Plan, Week,
 * Phases, Days) with the columns of stPlanColumns (ext/study/src/
 * 29-plan-carry.js), the Plan row, the Week rows of the usual week (Floor
 * one under, Stretch one over), one Study phase reading from the start to
 * the day before the exam, Days empty (Study fills it when it follows the
 * plan), and the st_plans row naming them, not imported.
 */
function seedOldPlan(ws, { start, exam }) {
  const uuid = () => globalThis.crypto.randomUUID();
  const c = new DatabaseSync(coreFile(ws));
  const d = new DatabaseSync(studyFile(ws));
  try {
    const subject = d.prepare('SELECT id, page_id FROM st_subjects ORDER BY id LIMIT 1').get();
    if (!subject) throw new Error('no subject in Study\'s record to give the old plan to');
    if (d.prepare('SELECT COUNT(*) AS n FROM st_plans').get().n !== 0) throw new Error('a plan exists already');
    const content = JSON.stringify({ schemaVersion: 2, doc: { type: 'doc', content: [{ type: 'paragraph' }] } });
    let font = 'default';
    const page = (parent, title) => {
      const id = uuid();
      const max = parent ? c.prepare('SELECT MAX(sort_order) AS m FROM pages WHERE parent_id = ?').get(parent).m : c.prepare('SELECT MAX(sort_order) AS m FROM pages WHERE parent_id IS NULL').get().m;
      c.prepare('INSERT INTO pages (id, parent_id, title, content, content_schema_version, sort_order, font_family) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, parent, title, content, 2, (Number(max) || 0) + 1, font);
      return id;
    };
    const opts = (list) => list.map((value, i) => ({ value, color: ['blue', 'green', 'orange', 'purple', 'pink', 'red', 'yellow', 'gray'][i % 8] }));
    font = (c.prepare('SELECT font_family FROM pages WHERE id = ?').get(subject.page_id || '') || {}).font_family || 'default';
    const kept = { computedBy: STUDY };
    const COLS = {
      Plan: [['Exam Date', 'date', {}], ['Start Date', 'date', {}], ['Hours Goal', 'number', { format: 'number' }], ['Following', 'select', { options: opts(['Floor', 'Standard', 'Stretch']) }]],
      Week: [['Days', 'tags', { options: opts(WEEKDAYS) }], ['Account', 'select', { options: opts(['Personal', 'Work']) }], ['From', 'date', {}], ['Until', 'date', {}], ['Floor', 'number', { format: 'number' }], ['Standard', 'number', { format: 'number' }], ['Stretch', 'number', { format: 'number' }]],
      Phases: [['Kind', 'select', { options: opts(['Study', 'Rest', 'Catch-up', 'Holiday']) }], ['Start', 'date', {}], ['End', 'date', {}], ['Follows', 'select', { options: opts(['Whole plan', 'Before exam']) }], ['Items', 'number', { format: 'number' }], ['Minutes per Item', 'number', { format: 'number' }], ['Work', 'select', { options: opts(['Read', 'Notes', 'Problems', 'Mixed', 'Hard Ones', 'Practice Exams']) }]],
      Days: [['Date', 'date', {}], ['Type', 'select', { options: opts(['Study', 'Rest', 'Catch-up', 'Holiday']) }], ['Phase', 'text', {}], ['Work', 'number', { format: 'number' }], ['Floor', 'number', { format: 'number' }], ['Standard', 'number', { format: 'number' }], ['Stretch', 'number', { format: 'number' }], ['Planned', 'number', { format: 'number', ...kept }], ['Running', 'number', { format: 'number', ...kept }], ['Done', 'number', { format: 'number', ...kept }], ['Edited', 'checkbox', {}], ['Note', 'text', {}], ['Tasks', 'text', kept]],
    };
    // Since piece 3 New Subject… writes the subject to Study's record alone. In his workspace the subject is
    // as an older build made it: a canvas page with a Units database (a row a paper: Order, Section, Guide
    // Pages), the plan's page under it, and none of it carried into the record yet. The old plan places its
    // work from those Units. So the subject New Subject wrote is turned back into that, with the app closed:
    // its page and Units written, its papers and files taken out of the record and the subject marked not
    // imported, for the app to carry it, then the plan, the way it will carry his.
    if (!subject.page_id) {
      subject.page_id = page(null, SUBJECT);
      const units = page(subject.page_id, 'Units');
      c.prepare('INSERT INTO databases (id, page_id) VALUES (?, ?)').run(units, units);
      c.prepare('INSERT INTO database_views (id, database_id, name, type, sort_order) VALUES (?, ?, ?, ?, ?)').run(uuid(), units, 'Table', 'table', 1);
      const ucol = {};
      [['Order', 'number', { format: 'number' }], ['Section', 'text', {}], ['Guide Pages', 'number', { format: 'number' }]].forEach(([col, type, config], i) => { const pid = uuid(); ucol[col] = pid; c.prepare('INSERT INTO database_properties (id, database_id, name, type, config, sort_order) VALUES (?, ?, ?, ?, ?, ?)').run(pid, units, col, type, JSON.stringify(config), i + 1); });
      PAPERS.forEach((x, i) => {
        const id = page(units, x.name);
        c.prepare('INSERT INTO database_pages (database_id, page_id, sort_order) VALUES (?, ?, ?)').run(units, id, i + 1);
        for (const [col, v] of [['Order', i + 1], ['Section', SECTIONS[x.section]], ['Guide Pages', x.pages]]) c.prepare("INSERT INTO page_property_values (page_id, property_id, database_id, value, updated_at) VALUES (?, ?, ?, ?, datetime('now'))").run(id, ucol[col], units, JSON.stringify(v));
      });
      d.prepare('UPDATE st_subjects SET page_id = ?, units_db = ?, imported_at = 0 WHERE id = ?').run(subject.page_id, units, subject.id);
      d.prepare('DELETE FROM st_paper_files WHERE subject_id = ?').run(subject.id);
      d.prepare('DELETE FROM st_papers WHERE subject_id = ?').run(subject.id);
      d.prepare('DELETE FROM st_import WHERE key = ?').run(`subject:${subject.id}`);
    }
    const top = page(subject.page_id, OLD_PLAN);
    const dbs = {}; const props = {};
    for (const [name, cols] of Object.entries(COLS)) {
      const id = page(top, name);
      c.prepare('INSERT INTO databases (id, page_id) VALUES (?, ?)').run(id, id);
      c.prepare('INSERT INTO database_views (id, database_id, name, type, sort_order) VALUES (?, ?, ?, ?, ?)').run(uuid(), id, 'Table', 'table', 1);
      props[name] = {};
      cols.forEach(([col, type, config], i) => { const pid = uuid(); props[name][col] = pid; c.prepare('INSERT INTO database_properties (id, database_id, name, type, config, sort_order) VALUES (?, ?, ?, ?, ?, ?)').run(pid, id, col, type, JSON.stringify(config), i + 1); });
      dbs[name] = id;
    }
    const row = (db, title, values) => {
      const id = page(dbs[db], title);
      const max = c.prepare('SELECT MAX(sort_order) AS m FROM database_pages WHERE database_id = ?').get(dbs[db]).m;
      c.prepare('INSERT INTO database_pages (database_id, page_id, sort_order) VALUES (?, ?, ?)').run(dbs[db], id, (Number(max) || 0) + 1);
      for (const [col, v] of Object.entries(values)) c.prepare("INSERT INTO page_property_values (page_id, property_id, database_id, value, updated_at) VALUES (?, ?, ?, ?, datetime('now'))").run(id, props[db][col], dbs[db], JSON.stringify(v));
      return id;
    };
    row('Plan', OLD_PLAN, { 'Start Date': start, 'Exam Date': exam, 'Hours Goal': 0, Following: 'Standard' });
    // The usual week as the old sheet wrote it: the weekdays with the same hours share a row.
    const groups = new Map();
    for (const day of WEEKDAYS) { const h = PERSONAL[day]; if (!h) continue; if (!groups.has(h)) groups.set(h, []); groups.get(h).push(day); }
    for (const [h, days] of groups) row('Week', `Personal, ${days.length > 2 ? `${days[0]} to ${days[days.length - 1]}` : days.join(' and ')}`, { Days: days, Account: 'Personal', Floor: Math.max(0, h - 1), Standard: h, Stretch: h + 1 });
    row('Phases', 'First pass', { Kind: 'Study', Start: start, End: addDays(exam, -1), Work: 'Read', Items: 0, 'Minutes per Item': 0 });
    d.prepare('INSERT INTO st_plans (subject_id, name, page_id, plan_db, week_db, phases_db, days_db, written_json, follows_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(subject.id, OLD_PLAN, top, dbs.Plan, dbs.Week, dbs.Phases, dbs.Days, '{}', '{}', 1);
    return { page: top, dbs };
  } finally { c.close(); d.close(); }
}
const OLD_PLAN = 'Spring Block';
const taskKeys = (t) => (t.kind === 'read' && Number(t.target_from) > 0 ? ['read', `pages${t.target_from}to${t.target_to}`] : [fold(t.title)]);

phase(3, 'A plan made the old way: imported from the canvas, its pages then put in the Trash (N)', 'old', {
  '0.5': 'ground: the old plan written into the canvas and st_plans with the app closed is imported by Study once the app runs (st_plans.imported_at set, today\'s tasks in st_tasks), while its page and four databases are still in the canvas',
  N1: 'with the plan\'s page and its four databases put in the Trash and the app closed and opened, Home still shows today\'s tasks (each of today\'s tasks in the record, by its words)',
  N2: 'a tick on Home on today\'s first task works (the record has it done) and after the app is closed and opened it still shows ticked, the record unchanged',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const B = (await S.today()).date;
  const plan = () => (studyAll(ws, 'SELECT * FROM st_plans WHERE name = ? ORDER BY id', [OLD_PLAN]) || [])[0] || null;
  const todays = () => (recordTasks(ws, B) || []).filter((t) => Number(t.plan_id) === Number(plan()?.id));
  const imported = await until(() => (plan() && Number(plan().imported_at) > 0 && todays().length > 0 ? true : null), 90_000, 500);
  await check(c, '0.5', async () => {
    const p = plan();
    const alive = coreAll(ws, 'SELECT COUNT(*) AS n FROM pages WHERE id IN (?, ?, ?, ?, ?) AND is_archived = 0', [ctx.old.page, ...Object.values(ctx.old.dbs)])[0]?.n;
    return [!!imported && alive === 5, { today: B, zone: S.zone, importedAt: p ? Number(p.imported_at) : 'no plan', tasksToday: todays().map((t) => t.title), canvasPagesAlive: alive }];
  });
  if (!imported) throw new Error('the old plan was not imported within 90 s');
  await sleep(2000);
  await S.close();
  {
    const cdb = new DatabaseSync(coreFile(ws));
    // As the Trash takes a page: the page and every page under it.
    try {
      let level = [ctx.old.page];
      while (level.length) { for (const id of level) cdb.prepare('UPDATE pages SET is_archived = 1 WHERE id = ?').run(id); level = level.flatMap((id) => cdb.prepare('SELECT id FROM pages WHERE parent_id = ?').all(id).map((r) => r.id)); }
    } finally { cdb.close(); }
  }
  await openApp(S);
  const list = todays().sort((a, b) => Number(a.ord) - Number(b.ord));
  await check(c, 'N1', async () => {
    const shown = await openHome(S, list.map(taskKeys), 12_000);
    const ticks = await hm(S, 'ticks', list.map(taskKeys));
    await S.shot('3-home-old-plan-trashed');
    const trashed = coreAll(ws, 'SELECT COUNT(*) AS n FROM pages WHERE id IN (?, ?, ?, ?, ?) AND is_archived = 1', [ctx.old.page, ...Object.values(ctx.old.dbs)])[0]?.n;
    return [shown && list.length > 0 && trashed === 5, { trashed, today: list.map((t, i) => `${t.title}: ${ticks[i] ? 'shown' : 'not on Home'}`) }];
  });
  await check(c, 'N2', async () => {
    const first = list[0];
    if (!first) return [false, 'no task today in the record'];
    const keys = taskKeys(first);
    if (!(await clickTick(S, keys))) return [false, 'today\'s first task has no tick on Home'];
    const on = await waitTick(S, keys, true);
    const rec = await until(() => { const t = (recordTasks(ws, B) || []).find((x) => Number(x.id) === Number(first.id)); return t && Number(t.done_at) > 0 ? t : null; }, 4000, 150);
    await restart(S);
    await openHome(S, [keys], 12_000);
    const after = await tickOf(S, keys);
    const still = (recordTasks(ws, B) || []).find((x) => Number(x.id) === Number(first.id));
    return [!!on && !!rec && !!after && after.checked && Number(still?.done_at) > 0, { task: first.title, tickedOnHome: !!on, recordDone: !!rec, afterRestart: after ? (after.checked ? 'ticked' : 'not ticked') : 'not on Home', recordAfter: still ? Number(still.done_at) > 0 : 'gone' }];
  });
});

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  for (const p of PHASES) {
    if (ONLY && !ONLY.has(p.n)) continue;
    console.log(`\n── ${p.n}. ${p.title}`);
    const tp = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, p.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = '';
    try {
      const b = await baseOf(p.base);
      S = makeSession(await newRoot(`run-${p.n}`, b.snapshot, BASE_WORKSPACE), VARIANTS[p.base].zone);
      await openApp(S);
      await p.fn(S, c, b);
    } catch (err) {
      stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
      if (S && S.page) await S.shot(`${p.n}-stopped`);
    } finally {
      if (S) await S.close();
      if (S) await fs.rename(BASE_WORKSPACE, path.join(S.dir, 'workspace-after')).catch(() => {});
    }
    for (const id of Object.keys(p.checks)) if (!done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
    console.log(`   (${Math.round((Date.now() - tp) / 1000)} s)`);
  }
  console.log('\n── Over the whole run');
  const isGround = (r) => r.id.startsWith('0.');
  const reached = results.some((r) => !isGround(r) && !KEPT.has(r.id) && r.ok);
  record('Z2', 'no page errors, over a run that reached the piece (a check of the new behaviour passed)', pageErrors.length === 0 && reached, pageErrors.length ? [...new Set(pageErrors)].slice(0, 6) : reached ? 'none' : 'none, but no check of the new behaviour passed');
  const failed = results.filter((r) => !r.ok);
  const ground = results.filter(isGround);
  const kept = results.filter((r) => KEPT.has(r.id));
  const fresh = results.filter((r) => !isGround(r) && !KEPT.has(r.id));
  console.log(`\n[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((r) => r.id).join(' ')})` : ''}`);
  console.log(`[probe] the ground: ${ground.filter((r) => r.ok).length} of ${ground.length} ok; kept from the old Home (${[...KEPT].join(' ')}): ${kept.filter((r) => r.ok).length} of ${kept.length} ok; the new behaviour: ${fresh.filter((r) => r.ok).length} of ${fresh.length} ok`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
