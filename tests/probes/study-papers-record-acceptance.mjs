// @acceptance: Papers is Study's view by paper, on Study's own record: every paper of the subject in syllabus order under its section, each saying where it stands and when it is planned and opening to the same paper with its doors as Home's; each door opens the real thing; a paper is added, renamed, removed (with Undo), reordered and given its files, its pages and its notes page by mouse, keys and menu; New Subject… writes Study's record and no canvas page; Export to a Database… makes the canvas database only when asked, once
// Written from the request and the agreed drawing alone, before the build, by
// a verifier that builds none of it. It was written while the piece before it
// (Plan) was still being built, so the app could not be started then; it was
// first run on the app as it was afterwards (see "On the app as it was"). The
// builder does not edit this file: a check that is wrong is reported, not
// changed.
//
// The request (docs/MASTER_LIST.md, "The first drawing rejected too; redrawn
// as one system", "He said go on the second drawing" and "Build it all. No
// stops.", 2026-12-05; the drawing docs/study-one-system.html, its Papers
// window and the door table): "Study at its core is a harness. It takes
// information that already exists and maps it to the plan." "You have two
// possible views, a view by plan and a view by paper/content. We know that
// each paper will have study material, flashcards, worksheet problems, notes."
// "I can click notes and be taken to the notes page, I can click material and
// be taken to the source/Rising Fellow material. I can click practice
// problems ... or click cookbook." "If we can make this more streamlined by
// not relying on canvas pages for this, then we do that." Piece 3 of the
// build: "Papers, New Subject on the record, Export to a Database…;
// 27-subjects.js, the subject, unit and progress views go."
//
// What a person must find when the piece is done (the letter is the
// statement; PARALLX_PROBE_ONLY=1,2 takes the runs of this file):
//
//   A  Papers, opened by the command study.openPapers, by the control "Papers"
//      on Home and by "Open <paper>" on Home's paper of today: every paper of
//      the subject, in the syllabus's order, under its section; each says
//      where it stands (not started, in progress, done) and when it is
//      planned. It is a place of Study's one tab, not a tab of its own.
//   B  A paper opened is the paper Home shows: its name as a heading and its
//      doors. Guide opens its guide file at the page the record says he
//      reached; Source its source file; Problems the tool's problems of that
//      paper; a tool turned off takes its door at once and brings it back. A
//      door with nothing behind it is absent or says so; none is dead.
//   W  The whole exam's files (a practice exam, the flashcards file) are
//      named on Papers and each opens.
//   T  One record: a task ticked on Home, and one ticked on Plan, change the
//      paper's standing on Papers; Home's "k of n papers" is the number of
//      papers Papers says are done.
//   C  He adds a paper, attaches a guide file to it and sets its pages,
//      attaches a source file to another, makes a paper's notes page, attaches
//      a page he already has as another's notes, renames a paper, removes one
//      and takes that back with Undo, and reorders papers by the menu, by the
//      keys and by a drag. Each is in Study's record and on the page; only
//      "make its notes page" makes a canvas page, and it makes one.
//   X  Export to a Database… asks first (a dialog; nothing is made while it
//      is open or when it is cancelled); confirmed, the canvas has one new
//      database with one row for each paper; run again, there is no second
//      database and no row twice; after a paper is added, one more row.
//   O  The old subject page, unit view and Progress view are gone: the
//      commands study.openSubject, study.openProgress and study.openUnit are
//      each either not registered or put Papers (or Home) in Study's one tab;
//      the subject's row in Study's sidebar leads there too; tabs an older
//      build saved on those places come back as Study's one tab, not as a
//      Progress tab.
//   K  Every control on Papers has a name; no label is in capitals, has an em
//      dash or three dots for "…"; a paper's menu is in Title Case; the papers
//      are reached and opened by the keys with the focus shown, and a door by
//      Tab and Enter; the Export dialog keeps Tab inside and Escape closes it.
//   R  All of it is as he left it after the app is closed and opened, and
//      after Study is turned off (its commands gone) and on.
//   N  With no subject, Papers says so and offers New Subject…; the sheet
//      reads the syllabus (the scripted model) and shows its papers; Create
//      writes the subject, its papers in order with their sections and their
//      files to Study's record and makes no canvas page and no database;
//      Papers lists them, also after a restart.
//   Z  Nothing Papers did made, trashed or deleted a canvas page other than
//      the notes page and the export he asked for; no page errors.
//    0  is not in the request: the ground the other checks stand on. Its
//       checks pass before the build and must go on passing.
//
// On the app as it was: run 2026-12-06 by a second verifier on 54123a3e (dev
// before piece 3; the probe file there is this one, unchanged), built with
// scripts/bundle-study.mjs and npm run build: 52 checks, 5 ok, 47 FAIL. The
// ground (0.1, 0.2, 0.3) held, so the seeding stands as written. N3 held:
// New Subject… already wrote the subject, its papers in order with their
// sections and their guide and source files to Study's record (study_014), so
// N3 is KEPT. Z2 held only because N3 then counted as new behaviour; with N3
// kept it fails there, as it should. Every other check of the new behaviour
// failed for the reason it names: study.openPapers not registered, no
// "Papers" or "Open Mack (1994)" on Home, a Progress tab restored (O3), New
// Subject making 20 canvas pages and 5 databases (N4). It was run only after
// the piece was built (baf21af0), not before the build began: the order the
// ship-piece skill asks for was not kept for this probe. On baf21af0: 52 of
// 52 ok. No check or seeding was changed by that run.
//
// How it runs. A scripted model stands in for the owner's to read the
// syllabus (the plumbing only). Planner is turned off. The zone is
// America/Chicago (Linux and macOS; Windows keeps its own). A run across
// local midnight reads another today than the plan was written for: run it
// again.
//
//   run 1 (a workspace made once by the app through New Subject…: the
//     syllabus of five papers in three sections and the Rising Fellow folder,
//     with a guide for each paper, Papers/Mack 1994.pdf as Mack's source, a
//     recipe, three practice exams and a flashcards file; four problems of
//     Mack written into Worksheets' own table with the app closed. Copied,
//     and with the app closed a plan is written into Study's record; today B,
//     W the Monday of B's week). "Spring Block", start W-7, exam W+46, two
//     hours every day. Tasks, all Study's:
//       W-7  Read Venter (1998), pages 1 to 7        ticked
//       W-6  Notes on Venter (1998)                  ticked
//       W-5  Read Clark (2003), pages 1 to 5         ticked
//       B    Read Mack (1994), pages 1 to 15
//       B+1  Read Goldfarb (2010), pages 1 to 6
//       W+7  Read Mack (1994), pages 16 to 30
//       W+8  Read Clark (2003), pages 6 to 9
//       W+9  Read Brehm et al. (2007), pages 1 to 10
//     So Venter is done, Clark in progress, the other three not started. The
//     record's page reached of Mack's guide is set to 12 (st_paper_files).
//     Two files lie outside the materials folder for him to attach:
//     Exam 7/Extras/Friedland Notes.pdf (8 pages) and Exam 7/Extras/Venter
//     Original Paper.pdf. The probe then, by mouse and keys: ticks Mack's
//     reading on Home and Goldfarb's on Plan; adds the paper "Friedland
//     (2010)", attaches its guide, sets its pages to 6; attaches Venter's
//     source; makes Brehm's notes page; attaches a page made by Canvas: New
//     Page as Clark's notes; renames Clark to "Clark (2003), LDF Curves";
//     removes Goldfarb by the keys and undoes it; moves Clark up by the menu,
//     Mack down by the keys, drags a paper; exports, exports again, adds
//     "Quokka (2015)" and exports a third time; restarts twice (the second
//     time onto tabs written as an older build saved them); turns Study off
//     and on.
//   run 2 (the fixtures alone: no subject). Papers, empty; New Subject… from
//     it.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-papers-record-acceptance.mjs [outDir]
//
// Where a result is read from. Never from what the probe typed alone. What
// Papers, Home and Plan show from the page (the words a person sees, the
// controls' spoken names and states, their order in the document); what
// opened from the editor service, the tabs, the PDF toolbar's "Page number"
// and Worksheets' "Rate this problem"; Study's record from its file
// (<workspace>/.parallx/extensions/study/data.db: st_subjects, st_papers,
// st_paper_files, st_tasks, as study_014_record.sql made them); the canvas
// from the workspace's file (<workspace>/.parallx/data.db: pages, databases,
// database_pages).
//
// Fixed words (the builder keeps them). Given with the request: "Papers" (the
// view's name: its heading or its tab, and the control on Home that opens
// it), "New Subject…", "Export to a Database…", "Add Paper", "Guide",
// "Source", "Notes", "Problems" (a door's name begins with its word), "Undo".
// Set here: "Open <the paper's name>" (the control on Home's paper of today,
// those words and no more); "Not started", "In progress", "Done" (a paper's
// standing, in any letter case; "not yet started", "under way", "finished"
// and "complete" are read as the same); "Move Up" and "Move Down" (a paper's
// menu); a paper's menu item to rename begins "Rename" and to remove begins
// "Remove" or "Delete". The command ids study.openPapers and
// study.exportToDatabase (from the design, for names only). The "…" is the
// one character U+2026.
//
// What the probe holds on to (settled the least restrictive way it could be
// read; the builder keeps these, or the check fails):
//   - as today: New Subject's sheet (a control named for the syllabus, one
//     for the materials folder, Next or Continue, Create), study.newSubject,
//     study.openHome, study.openPlan; Home and Plan as pieces 1 and 2 left
//     them (a task is a line with one tick control whose spoken name holds
//     its words; Plan's weeks "Week N" and their day controls; Home's "k of n
//     papers"); the PDF toolbar's "Page number"; Worksheets' "Rate this
//     problem"; canvas.newPage
//   - Papers is an editor of Study (its id begins with Study's tool id), one
//     of the places of Study's one tab. Each paper is there as a control
//     (button, link, tab, option, tree item, radio, or a row or list item
//     that takes the focus) whose name or words hold the paper's name and no
//     other paper's; pressing it opens the paper where it is not open. A
//     paper counts as open when its control is marked (aria-selected,
//     aria-pressed, aria-checked, aria-current or aria-expanded="true"), or
//     its name is in a heading with its doors
//   - "a paper's block": around each place the paper's name is written, the
//     largest block that holds no other paper's name. Its standing, its day
//     and its doors are read there (words, aria-label, title). With the
//     paper marked or in a heading and no door in its block, the doors on the
//     page outside every other paper's block are taken as its own
//   - a section is named by its title from the syllabus, written before the
//     first of its papers and after the last paper of the section before
//   - standing, read from the block: "not started" before "in progress"
//     before "done", so "In progress, 1 of 2 done" is in progress
//   - "when it is planned": the block names a day on which a task of the
//     paper not yet ticked lies: "today" or "tomorrow", its weekday (within
//     six days), its date ("14 December", "Dec 14", "12/14"), or its week of
//     the plan ("Week 3")
//   - a paper's actions (attach a file, pages, notes, rename, remove, move)
//     are found, in this order: a button of the opened paper named for it;
//     an item of a menu behind a button of the paper that has aria-haspopup
//     or is named More, Actions or Options, or behind the paper's own button
//     of that kind when nothing is behind the door yet ("Guide", "Notes");
//     an item of the right-click menu of the paper's control. Where the app
//     then asks which kind of file ("Guide", "Source") or whether the notes
//     page is new or one he has, the item so named is taken
//   - a file is chosen in the system's dialog (answered with the file) or in
//     a picker of the app (a quick pick or a dialog with a field: the file's
//     name is typed and its row taken); a page the same way by its title
//   - pages: a field named with "pages" in the paper's block, or behind an
//     action holding "pages", then a field; Enter sets it
//   - rename: the action, then a field (the focus in it, or a dialog's);
//     Enter. Failing an action, F2 on the paper's control
//   - "Add Paper" gives a field (the focus in it, a dialog, or a field on
//     the page); Enter, or a button Add, Save, Done or Create, adds it
//   - remove by the keys: Tab to the paper, then its menu (a menu button
//     reached by Tab and Enter, else Shift+F10 on the paper), the arrows to
//     the item, Enter; else Delete on the paper. A question after is answered
//     with the button beginning Remove, Delete, Yes or OK. "Undo" is then a
//     button named so, on the page or in a notice
//   - move by the keys, any of: Alt+ArrowDown with the focus on the paper's
//     control or a control in its block; Space, ArrowDown, Space on a handle
//     named for dragging, reordering or moving; "Move Down" chosen by the
//     keys in the paper's menu
//   - a drag: the mouse pressed on a handle of the paper named for dragging,
//     reordering or moving where there is one, else on its name, moved onto
//     another paper's control, released
//   - "Export to a Database…" is found as a button on Papers, an item of a
//     menu on Papers or of a menu in Study's sidebar, or failing those as a
//     command of Study's manifest with that title (study.exportToDatabase).
//     It opens a dialog (role="dialog") that keeps Tab inside, with a button
//     beginning Export, Create, Make, Update, OK or Done and one named
//     Cancel; Escape cancels
//   - with no subject, Papers says so (no, none, nothing, empty, yet, add,
//     new) and shows a button named "New Subject…"
//
// How the request is read where it leaves room (told to the builder):
//   - "where it stands": by the plan's tasks, as Home's "So far" already
//     counts: no task of the paper ticked, not started; some, in progress;
//     the plan gives it tasks and every one is ticked, done. The tick checks
//     (T1, T2) hold only that a paper leaves "not started"; T3 holds Papers
//     and Home to the same count
//   - "syllabus order": the order of the syllabus (st_papers.ord), papers
//     under their section, sections in the syllabus's order
//   - "the guide at its page": the page the record holds as reached
//     (st_paper_files.page_reached, written here as 12 with the app closed);
//     the viewer reporting the page is a later piece
//   - "New Subject… creates no canvas database": no canvas page of any kind
//     and no database, since "only then are canvas pages made" is said of
//     Export. So a new subject's papers have no notes page until he makes or
//     attaches one, and no Notes door (or one that says so)
//   - "attach a file (guide/source)": a row of st_paper_files for the paper
//     with that kind and the file's path; "set its pages": that row's pages,
//     or st_papers.guide_pages; "its notes page": st_papers.notes_page_id, or
//     a row of st_paper_files of kind notes with the page's id
//   - "rename": the same row of st_papers (its id, its tasks, its files, its
//     standing) with the new name; "remove": the row marked removed (or
//     gone) and the paper off the page, its tasks not deleted; "Undo": the
//     paper back where it was with its tasks and files
//   - "reorder": among the papers of one section; the record's order
//     (st_papers.ord) and the page's order agree after each move
//   - "Export … does not duplicate": after a second run the canvas has the
//     same number of databases as after the first and each paper is one row
//   - "their commands either open the new view or are gone": taken either
//     way, per command. A command that stays is run with the ids the old
//     callers gave it (the subject's id; for the unit a paper's id as well)
//     and must put Papers or Home in Study's one tab: no canvas page, no
//     second Study tab, no tab named Progress. Papers is preferred to Home
//     but both are taken
//
// Not checked here: the tiles' figures beyond the Guide's page (each tool's
// own count is the next piece); Flashcards, Recipes and Quizzes doors (the
// next piece); the whole exam's files brought into a tool from Papers (see
// Retires, study-intake-acceptance); a drag by a finger and the kit's own key
// route for a drag (touch-drag-probe and keyboard-audit-probe are the place);
// a paper moved to another section; two subjects (which one Papers shows,
// and a way to change it); a subject removed; an export after a rename or a
// removal; where the exported database is put and its columns beyond the
// title; the import of his real subject made by an older build (only his
// machine can show it); question banks adopted from a database he already
// has (see Retires, study-record-acceptance); the look of Papers (light,
// dark, narrow), which visual-consistency-probe and keyboard-audit-probe
// read: this probe only takes screenshots; a real model.
//
// Retires: (for the caller to apply with the build; nothing is deleted by
// this commit)
//
//   tests/probes/study-unit-acceptance.mjs, the whole file: the unit's tab
//     "<Subject> · <Unit>", its groups, Add Notes or Files…, Find Matches…,
//     the Units database's Material column. The tab and the column go. What
//     survives is here: one press opens an item in its own editor (B2, B3,
//     C5), a tool's group opens the tool (B4), a file and a page are attached
//     to a paper and stay (C2, C4, C6, R1), a tool off takes only its own
//     part at once (B5), keys and names (K). Not carried: a page belonging to
//     several papers; Find Matches… (no such step is in the request); an item
//     whose file was deleted or whose page is in the Trash saying it is
//     missing (the paper card already says "Nothing to open here any more"
//     when pressed; that one message stays unit-tested in
//     studyHomeRecord.test.ts); a file renamed in the Explorer being
//     followed; 300 questions drawn within a second.
//   tests/probes/study-progress-acceptance.mjs, the whole file: the tab
//     "<Subject> Progress", its bars, In Order and Weakest First, the bar's
//     parts as buttons, the sidebar's thin bars, Also Called matched in
//     Units. What survives is here: where each paper stands, from one record
//     (A3, T1 to T3), a tool's work reached from the paper (B4), a tool off
//     takes its part (B5), Study off and nothing of it runs (R2). Its phase
//     11 (any extension reaches the progress providers through one core
//     command, with Study off; the stacked bar in the kit) guards the core,
//     not this surface: keep running PARALLX_PROBE_ONLY=11 if it still
//     starts without Study's Progress, else it is owed as a probe of its
//     own. Not carried: the four colours of a bar, weakest first, the
//     groups that match no paper.
//   tests/probes/study-record-acceptance.mjs, the whole file: a subject as a
//     canvas page with Units, Questions and a Work Log that Study reads and
//     writes back. All of that surface goes. What survives is here: New
//     Subject… makes the subject and Study lists it (N), Study off changes
//     nothing and on brings it back (R2). Not carried, and owed by the piece
//     that puts questions on the record (study_015): a database he already
//     has adopted as the questions, an answer going back to its question,
//     Mark as Right or Wrong correcting it, a unit's questions studied alone;
//     api.canvas.databases typed and documented (its phase 11) shrinks with
//     the door to what Export uses.
//   tests/probes/study-syllabus-acceptance.mjs: its C (Create makes Units,
//     Notes, Questions and a Work Log) and the half of D that reads those
//     databases. Its A, B and E (the sheet reads the syllabus, places the
//     files, lists what it could not place, keys and names) describe the
//     sheet, which stays: keep running them. Here N2 to N4 hold the sheet's
//     reading and where Create now writes.
//   tests/probes/study-intake-acceptance.mjs: its A (the whole exam's files
//     shown in the subject's own view, the tab its sidebar row opens) is the
//     old subject page; here W1 holds that they are named on Papers and
//     open. Its B to F (each tool's import offered next to a file, off and
//     on, keys, a restart) must survive on Papers and are NOT carried here:
//     they are owed, either by that probe re-pointed at Papers by a verifier
//     or by the next piece's probe.
//   tests/probes/study-work-acceptance.mjs, the whole file: the Work Log as
//     a canvas database, Done read from its rows, rows he adds or changes in
//     the table. What survives is here only as T (a tick is in the one
//     record every view reads). Not carried, and to stay under test where
//     the code stays (tests/unit/studyWork.test.ts, its pure part and its
//     clock): Worksheets' and Flashcards' work, reading and discussion
//     reaching the log with one idle-aware clock, no double counting, the
//     local day. That needs a probe of its own on st_work_log once the log
//     writer is rewritten; this one does not replace it.
//   tests/probes/getting-around-study-acceptance.mjs: retire the rows of its
//     walk and its R, W, A, B, C, L and S checks that name the subject, its
//     Progress and a unit as places (study.openProgress, study.openUnit, the
//     trail "Study › Subject › Mack", the unit's address). What survives is
//     here: Papers is a place of the one Study tab, pressed twice it is
//     still one tab (A7), tabs an older build saved come back as one (O3),
//     the commands land in the one tab (O1). Its checks on Home, the Plan,
//     Weak Spots, Marked, a session as a thing, the session's deep link,
//     Worksheets untouched and Study off stay: keep them.
//   tests/probes/study-places-review-fixes-probe.mjs, the whole file: the
//     subject page's header (its subtitle, its More Actions) and the setup
//     sheet cancelled from the subject's or a unit's page. Both pages go.
//     Not carried: the setup sheet giving the focus back to the control it
//     was opened from; it is owed where Papers offers Study… on a paper.
//   tests/probes/study-walk-acceptance.mjs: retire phases 3, 4 and 8 and
//     checks 9.2 to 9.4 (one unit per paper from a sources folder and a
//     question bank, Remove Unit… in a unit row's menu, the unit's tab that
//     is gone, Find Matches…). What survives is here: one paper per paper of
//     the syllabus (N3), a paper removed with its tasks and files kept (C8).
//     Its phase 6 (a clock without idle time) is not of this surface: keep
//     it if it still starts.
//   tests/probes/coverage-quizzes-acceptance.mjs, run 1 (A to E): nothing
//     dies. It is Worksheets' own series and guards nothing of this piece:
//     keep it whole.
//   tests/probes/study-app-probe.mjs: keep. Its C reads the sidebar's
//     materials and sessions, which stay; nothing of it reads a subject.
//   tests/probes/study-usable-acceptance.mjs: keep. Sessions, the setup
//     sheet, sources and the chat tools are not this surface.
//   tests/unit/studySubjectsRecord.test.ts, studySubjects.test.ts,
//     studyWalkSubjects.test.ts: the code that kept the subject's canvas
//     databases in step (27-subjects.js, the mapping, units from a folder,
//     Remove Unit). They go with it.
//   tests/unit/studyProgress.test.ts: the Progress tab, Open Progress and
//     the sidebar's bars go; its block "the providers as they are now"
//     guards the seam the doors use: keep it.
//   tests/unit/studyUnitAddNotes.test.ts, studyUnitModel.test.ts: the unit
//     view's picker and the Material cell's form. Keep any block on
//     functions that stay for the import (parsing a Material entry).
//   tests/unit/studyWork.test.ts: the blocks that write Work Log rows
//     through the door; keep "the pure part" and the clock.
//   tests/unit/studyPlaces.test.ts: the cases for the places subject,
//     progress and unit; keep Home, Plan, Weak Spots, Marked.
//   tests/unit/studyWalkModel.test.ts: the blocks "New Subject with a
//     sources folder and a question bank", "a name that holds a unit's
//     name" and "Find Matches, after the walk-through"; its plan blocks went
//     with piece 2.
//   tests/unit/studyPane.test.ts: only what opens the subject, the unit or
//     Progress, and its count of tables when study_015 adds none or some.
//   Untouched: studyBundle, studyDayModel, studyHome, studyHomeFixes,
//     studyHomeRecord, studyImport, studyMapKeeps, studyModel,
//     studyNotesAndChat, studyPlacing, studyProgressModel (the matching the
//     doors use), studyRecord, studyRecordImport, studySyllabus, studyToday.
//   Not on the caller's list, found by reading (not run here): audit-seed.mjs
//     with keyboard-audit-probe.mjs and visual-consistency-probe.mjs open the
//     subject, a unit and Progress as screens; they need Papers in their
//     place.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-plan-record-acceptance'));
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
const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const wdIndex = (s) => (new Date(utc(s)).getUTCDay() + 6) % 7;
const weekdayOf = (s) => WEEKDAYS[wdIndex(s)];
const mondayOf = (s) => addDays(s, -wdIndex(s));
const weeksBetween = (a, b) => Math.round((utc(mondayOf(b)) - utc(mondayOf(a))) / (7 * DAY_MS));
/** A day as the page must name it: its weekday (short and long) and its day of the month. */
const dayOf = (date) => ({ date, wd: weekdayOf(date), long: WEEKDAY_LONG[wdIndex(date)], d: Number(date.slice(8, 10)) });
const weekOf = (date) => Array.from({ length: 7 }, (_, i) => dayOf(addDays(mondayOf(date), i)));
const dayRe = (date) => { const d = dayOf(date); return new RegExp(`\\b(?:${d.wd}|${d.long})\\b[^\\d]{0,12}\\b${d.d}\\b`, 'i'); };
/** The words that name a day in a sentence: its weekday, its date, "14 December", "December 14". */
function dayMarks(date) {
  const d = dayOf(date); const m = Number(date.slice(5, 7)); const mon = MONTHS[m - 1].slice(0, 3);
  return [dayRe(date), new RegExp(date), new RegExp(`\\b${d.d}(?:st|nd|rd|th)?\\s+${mon}`, 'i'), new RegExp(`\\b${mon}[a-z]*\\.?\\s+${d.d}\\b`, 'i'), new RegExp(`\\b${m}/${d.d}\\b`)];
}
/** Today in a zone, as the app started in that zone reads it. */
function todayIn(zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const ZONE = 'America/Chicago';

// ── The syllabus, the reply, the files ───────────────────────────────────────
const SUBJECT = 'CAS Exam 7 (2027)';
const SECTIONS = ['Estimation of Policy Liabilities', 'Insurance Company Valuation', 'Enterprise Risk Management'];
const RF = 'Exam 7/Rising Fellow';
const PAPERS = [
  { name: 'Mack (1994)', title: 'Measuring the Variability of Chain Ladder Reserve Estimates', authors: 'Mack', year: 1994, section: 0, guide: `${RF}/Study Guides/Mack 1994 Study Guide.pdf`, pages: 30 },
  { name: 'Venter (1998)', title: 'Testing the Assumptions of Age-to-Age Factors', authors: 'Venter', year: 1998, section: 0, guide: `${RF}/Study Guides/Venter Study Guide.pdf`, pages: 7 },
  { name: 'Clark (2003)', title: 'LDF Curve-Fitting and Stochastic Reserving: A Maximum Likelihood Approach', authors: 'Clark', year: 2003, section: 0, guide: `${RF}/Study Guides/Clark Summary.pdf`, pages: 9 },
  { name: 'Goldfarb (2010)', title: 'P&C Insurance Company Valuation', authors: 'Goldfarb', year: 2010, section: 1, guide: `${RF}/Study Guides/Goldfarb Study Guide.pdf`, pages: 6 },
  { name: 'Brehm et al. (2007)', title: 'Enterprise Risk Analysis for Property and Liability Insurance Companies', authors: 'Brehm', year: 2007, section: 2, guide: `${RF}/Study Guides/Brehm Study Guide.pdf`, pages: 10 },
];
const RECIPE = { file: `${RF}/Recipes/Mack 1994 Recipe.pdf`, pages: 3 };
const EXAMS = [`${RF}/Practice Exams/Practice Exam 1.pdf`, `${RF}/Practice Exams/Practice Exam 2.pdf`, `${RF}/Practice Exams/Practice Exam 3.pdf`];
const CARDS = `${RF}/Exam 7 Flashcards.pdf`;
const MARKER = 'Spring 2027 sitting';
const SYLLABUS_FILE = 'Exam 7 Syllabus 2027.md';
function syllabusText() {
  const lines = ['# Exam 7 Syllabus', '', `Content outline for the ${MARKER}. Candidates are responsible for the readings below.`, ''];
  SECTIONS.forEach((s, i) => {
    lines.push(`## Section ${'ABC'[i]}: ${s}`, '');
    for (const p of PAPERS.filter((x) => x.section === i)) lines.push(`- ${p.authors}, "${p.title}," ${p.year}. Available from the CAS online library.`);
    lines.push('');
  });
  return lines.join('\n');
}
const asReply = (p) => ({ name: p.name, title: p.title, authors: p.authors, author: p.authors, year: p.year });
const GOOD_REPLY = JSON.stringify({
  name: SUBJECT, subject: SUBJECT, exam: SUBJECT,
  sections: SECTIONS.map((s, i) => ({ title: s, name: s, papers: PAPERS.filter((p) => p.section === i).map(asReply) })),
  papers: PAPERS.map((p) => ({ ...asReply(p), section: SECTIONS[p.section] })),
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
const SOURCE = { file: `${RF}/Papers/Mack 1994.pdf`, pages: 5 };
/** Files outside the materials folder, for him to attach. */
const EXTRA = { guide: { file: 'Exam 7/Extras/Friedland Notes.pdf', pages: 8 }, source: { file: 'Exam 7/Extras/Venter Original Paper.pdf', pages: 4 } };
const WS_TOOL = 'parallx.worksheet';
const WS_PAPER = 'mack1994';
const PROBLEMS = 4;
const REACHED = 12;
async function makeFixtures() {
  const dir = path.join(OUT, 'fixtures');
  await fs.rm(dir, { recursive: true, force: true });
  const put = async (rel, body) => { const f = path.join(dir, rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };
  await put(`Exam 7/${SYLLABUS_FILE}`, syllabusText());
  for (const p of PAPERS) await put(p.guide, makePdf(pagesOfText(noExt(base(p.guide)), p.pages)));
  await put(SOURCE.file, makePdf(pagesOfText('Mack 1994, the paper', SOURCE.pages)));
  await put(RECIPE.file, makePdf(pagesOfText(noExt(base(RECIPE.file)), RECIPE.pages)));
  for (const f of EXAMS) await put(f, makePdf(pagesOfText(noExt(base(f)), 2)));
  await put(CARDS, makePdf(['What does Mack 1994 estimate?', 'The standard error of the chain ladder reserve.']));
  await put(EXTRA.guide.file, makePdf(pagesOfText('Friedland Notes', EXTRA.guide.pages)));
  await put(EXTRA.source.file, makePdf(pagesOfText('Venter, the paper', EXTRA.source.pages)));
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

// ── The two files, read as the app left them ────────────────────────────────
const coreFile = (ws) => path.join(ws, '.parallx', 'data.db');
function coreAll(ws, sql, params = []) {
  const file = coreFile(ws);
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
/** The canvas as it is: every page with whether it is in the Trash, and how many databases. */
function canvasState(ws) {
  return { pages: Object.fromEntries(coreAll(ws, 'SELECT id, is_archived FROM pages').map((r) => [r.id, Number(r.is_archived) || 0])), databases: coreAll(ws, 'SELECT COUNT(*) AS n FROM databases')[0]?.n ?? -1 };
}
function canvasDiff(before, after) {
  const made = Object.keys(after.pages).filter((id) => !(id in before.pages));
  const lost = Object.keys(before.pages).filter((id) => !(id in after.pages));
  const trashed = Object.keys(before.pages).filter((id) => id in after.pages && after.pages[id] && !before.pages[id]);
  return { ok: made.length === 0 && lost.length === 0 && trashed.length === 0 && before.databases === after.databases && before.databases >= 0, pagesMade: made.length, pagesDeleted: lost.length, pagesTrashed: trashed.length, databasesBefore: before.databases, databasesAfter: after.databases };
}
const studyFile = (ws) => path.join(ws, '.parallx', 'extensions', 'study', 'data.db');
function studyAll(ws, sql, params = []) {
  const file = studyFile(ws);
  if (!existsSync(file)) return null;
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return null; } finally { d.close(); }
}
const recSubjects = (ws) => studyAll(ws, 'SELECT id, name FROM st_subjects ORDER BY id') || [];
/** Every paper of the record, removed ones too, in the record's order. */
const recPapersAll = (ws) => (studyAll(ws, 'SELECT id, subject_id, name, section, ord, guide_pages, notes_page_id, removed FROM st_papers ORDER BY ord, id') || []).map((r) => ({ ...r, id: Number(r.id), removed: Number(r.removed) || 0, guide_pages: Number(r.guide_pages) || 0 }));
const recPapers = (ws) => recPapersAll(ws).filter((p) => !p.removed);
const liveNames = (ws) => recPapers(ws).map((p) => p.name);
const recFiles = (ws) => (studyAll(ws, 'SELECT id, paper_id, kind, path, page_id, pages, page_reached FROM st_paper_files ORDER BY id') || []).map((r) => ({ ...r, id: Number(r.id), paper_id: Number(r.paper_id), pages: Number(r.pages) || 0, page_reached: Number(r.page_reached) || 0 }));
const filesOf = (ws, paperId, kind) => recFiles(ws).filter((f) => f.paper_id === paperId && f.kind === kind);
const samePath = (p, rel) => String(p || '').replace(/\\/g, '/').toLowerCase().endsWith(rel.replace(/\\/g, '/').toLowerCase());
const recTasks = (ws, planId) => (studyAll(ws, 'SELECT id, date, paper_id, kind, title, done_at FROM st_tasks WHERE plan_id = ? ORDER BY id', [planId]) || []).map((r) => ({ ...r, id: Number(r.id), paper_id: Number(r.paper_id), done_at: Number(r.done_at) }));
/** The notes page the record holds for a paper: its id, or ''. */
function notesOf(ws, paperId) {
  const p = recPapersAll(ws).find((x) => x.id === paperId);
  return (p && p.notes_page_id) || (filesOf(ws, paperId, 'notes').find((f) => f.page_id) || {}).page_id || '';
}
/** The canvas's databases not in the Trash, each with its rows' titles in order. */
function canvasDatabases(ws) {
  return coreAll(ws, 'SELECT d.id, p.title FROM databases d JOIN pages p ON p.id = d.id WHERE p.is_archived = 0').map((d) => ({ id: d.id, title: d.title, rows: coreAll(ws, 'SELECT p.title FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0 ORDER BY dp.sort_order, p.id', [d.id]).map((r) => norm(r.title)) }));
}
const canvasPages = (ws) => coreAll(ws, 'SELECT id, title, is_archived FROM pages');
/** What a paper's block says of where it stands: "not started" before "in progress" before "done". */
function standingOf(text) {
  const t = String(text || '');
  if (/\bnot (yet )?started\b/i.test(t)) return 'not started';
  if (/\bin progress\b|\bunder ?way\b/i.test(t)) return 'in progress';
  if (/\bdone\b|\bfinished\b|\bcompleted?\b/i.test(t)) return 'done';
  return '';
}
/** Does a text name a day a task lies on: today, tomorrow, the weekday (within six days), the date, or the plan's week. */
function saysDay(text, date, today, planStart) {
  const t = String(text || '');
  const ahead = Math.round((utc(date) - utc(today)) / DAY_MS);
  const d = dayOf(date);
  if (ahead === 0 && /\btoday\b/i.test(t)) return 'today';
  if (ahead === 1 && /\btomorrow\b/i.test(t)) return 'tomorrow';
  if (ahead >= 0 && ahead <= 6 && new RegExp(`\\b(?:${d.wd}|${d.long})\\b`, 'i').test(t)) return d.long;
  if (dayMarks(date).some((re) => re.test(t))) return date;
  if (new RegExp(`\\bweek\\s+${weeksBetween(planStart, date) + 1}\\b`, 'i').test(t)) return `week ${weeksBetween(planStart, date) + 1}`;
  return '';
}

// ── The page: the controls a person reads, the forms ────────────────────────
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
  const CLICKABLE = 'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="radio"], [role="tab"], [role="treeitem"], [role="checkbox"], [role="switch"], a[href], summary, input[type="checkbox"], input[type="radio"]';
  const FIELDS = 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), textarea, select, [role="combobox"], [role="spinbutton"], [role="radiogroup"], [role="listbox"], [role="group"], button[aria-haspopup]';
  const dialog = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box, .st-sheet')).filter(shown); return all.length ? all[all.length - 1] : null; };
  const editor = () => document.querySelector('[data-part-id="workbench.parts.editor"]');
  // The form: the open dialog; with `loose` set, the editor when there is no dialog (a form drawn on the page).
  const form = () => dialog() || (window.__apLoose ? editor() : null);
  const scopeEl = (scope) => {
    if (scope === 'sidebar') return document.querySelector('[data-part-id="workbench.parts.sidebar"]');
    if (scope === 'editor') return editor();
    if (scope === 'form') return form();
    if (scope === 'dialog') return dialog();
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
  const describe = (n, label) => ({ ...point(n), label, tag: n.tagName, role: n.getAttribute('role') || '', type: n.getAttribute('type') || '', value: fieldValue(n), options: n.tagName === 'SELECT' ? Array.from(n.options).map((o) => norm(o.textContent)) : null });
  window.__ap = {
    seen: (scope) => seen(scopeEl(scope)),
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
    /** A control of the form whose label or name matches (and not `notSource`): field, menu button or button. */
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
          return describe(n, label);
        }
        return null;
      };
      return pick(FIELDS, labelsOf) || pick('button, [role="button"]', (n) => [...namesOf(n), ...labelsOf(n)]);
    },
    /** A field of the form by its label (and not `notSource`). */
    field(source, flags, notSource) {
      const f = form();
      if (!f) return null;
      const re = new RegExp(source, flags);
      const not = notSource ? new RegExp(notSource, flags) : null;
      for (const n of f.querySelectorAll(FIELDS)) {
        if (!shown(n)) continue;
        const all = labelsOf(n);
        const label = all.find((x) => re.test(x));
        if (label === undefined || (not && all.some((x) => not.test(x)))) continue;
        markField(n);
        return describe(n, label);
      }
      return null;
    },
    formOpen: () => !!dialog(),
    formText: () => { const f = dialog(); return f ? String(f.innerText || '') : ''; },
    /** Is something refused in words: an alert, a field marked wrong, in the form or the page. */
    refusal() {
      const al = Array.from(document.querySelectorAll('[role="alert"], [aria-invalid="true"], [role="status"]')).filter(shown);
      return { alerts: al.filter((n) => n.getAttribute('role') === 'alert').map((n) => norm(n.textContent).slice(0, 160)).filter(Boolean), invalid: al.filter((n) => n.getAttribute('aria-invalid') === 'true').length, text: norm((form() || document.body).innerText || '').slice(0, 1500) };
    },
    /** Is the focus inside the open dialog? */
    focusInDialog: () => { const d = dialog(); const a = document.activeElement; return !!d && !!a && d.contains(a); },
    tabs: () => Array.from(document.querySelectorAll('.ui-tab')).map((t) => ({ active: t.classList.contains('ui-tab--active'), label: norm(t.querySelector('.ui-tab-label')?.textContent) })),
  };
  return true;
}

// ── Plan and Home, read as a person and a screen reader would ────────────────
function installPlanHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const TICK = '[role="checkbox"], input[type="checkbox"], [role="switch"], [role="menuitemcheckbox"], [aria-pressed]';
  const CLICK = 'button, [role="button"], a[href], [role="link"], [role="tab"]';
  const DAY = 'button, [role="button"], [role="tab"], [role="option"], [role="radio"], [role="gridcell"][tabindex], a[href], [role="link"]';
  const CONTROLS = 'button, [role="button"], a[href], [role="link"], [role="checkbox"], input, select, textarea, [role="switch"], [role="tab"], [role="menuitem"], [role="spinbutton"], [aria-pressed], [tabindex]:not([tabindex="-1"])';
  const HEAD = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
  const WEEKDAY_NAME = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+\d/i;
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
  // A day of a strip is pressed or not: it is no tick.
  const isDayNode = (n) => n.matches(DAY) && WEEKDAY_NAME.test(accName(n));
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
  const tickNodes = () => Array.from(scope().querySelectorAll(TICK)).filter((n) => seenOf(n) && !isDayNode(n));
  const tickOf = (keys) => tickNodes().map((n) => ({ n, name: accName(n) })).filter((h) => has(h.name, keys)).sort((a, b) => a.name.length - b.name.length)[0] || null;
  const docIndex = (n) => { let i = 0; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT); while (w.nextNode()) { i++; if (w.currentNode === n) return i; } return -1; };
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
  const dayReOf = (d) => new RegExp(`\\b(?:${d.wd}|${d.long})\\b[^\\d]{0,12}\\b${d.d}\\b`, 'i');
  const isOn = (x) => !!x && (x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-checked') === 'true' || (x.hasAttribute('aria-current') && x.getAttribute('aria-current') !== 'false'));

  // The weeks of Plan: for each n, the smallest element whose aria-label or words begin "Week n".
  const weekMarks = (M) => {
    const all = Array.from(scope().querySelectorAll('*')).filter(shown).map((el) => ({ el, al: norm(el.getAttribute('aria-label')), tx: norm((el.textContent || '').trimStart().slice(0, 24)), len: (el.textContent || '').length }));
    const out = [];
    for (let n = 1; n <= M; n++) {
      const re = new RegExp(`^week\\s+${n}\\b`, 'i');
      const hits = all.filter((h) => re.test(h.al) || re.test(h.tx));
      if (!hits.length) { out.push(null); continue; }
      const small = hits.slice().sort((a, b) => a.len - b.len)[0].el;
      const exp = hits.filter((h) => h.el.hasAttribute('aria-expanded')).sort((a, b) => a.len - b.len)[0]?.el || small.querySelector('[aria-expanded]') || null;
      const ctl = exp || hits.filter((h) => h.el.matches(CLICK + ', [role="treeitem"], summary, [role="row"][tabindex], [tabindex="0"]')).sort((a, b) => a.len - b.len)[0]?.el || small;
      out.push({ small, exp, ctl });
    }
    return out;
  };
  /** A week's own block: the block around its mark holding no other week, what follows up to the next week, and what it controls. */
  const weekParts = (n, M) => {
    const marks = weekMarks(M);
    const m = marks[n - 1];
    if (!m) return [];
    const others = marks.filter((x, i) => x && i !== n - 1).map((x) => x.small);
    let el = m.small;
    while (el.parentElement && el.parentElement !== scope() && !others.some((o) => el.parentElement.contains(o))) el = el.parentElement;
    const parts = [el];
    for (let s = el.nextElementSibling; s && !others.some((o) => s === o || s.contains(o)); s = s.nextElementSibling) parts.push(s);
    const ctrl = (m.exp || m.ctl).getAttribute('aria-controls');
    if (ctrl) for (const id of ctrl.split(/\s+/)) { const c = document.getElementById(id); if (c && !parts.some((p) => p.contains(c))) parts.push(c); }
    return parts;
  };
  const dayNodes = (n, M) => {
    const inside = (roots) => roots.flatMap((r) => [...(r.matches(DAY) ? [r] : []), ...r.querySelectorAll(DAY)]).filter(shown);
    return n ? inside(weekParts(n, M)) : inside([scope()]);
  };

  window.__hm = {
    /** The tick control of each task: its name, state and place on the page. */
    ticks(keysList) {
      return keysList.map((keys) => { const h = tickOf(keys); return h ? { name: h.name, checked: checked(h.n), order: docIndex(h.n), ...centre(h.n) } : null; });
    },
    /** A task's line: its words, its controls, and where to press to drag it. */
    line(keys) {
      const m = markLine(keys);
      if (!m) return null;
      const t = centre(m.h.n);
      const r = m.line.getBoundingClientRect();
      return { text: seen(m.line).replace(/\n/g, ' · ').slice(0, 300), tick: t, words: { x: Math.min(r.right - 8, t.x + 60), y: t.y }, controls: m.ctls.map((c, j) => ctlOf(c, j, m.h.n)) };
    },
    activeInLine(keys) {
      const m = markLine(keys);
      const a = document.activeElement;
      if (!a || a === document.body) return { inLine: false, name: '', tag: '' };
      const c = m && m.line.contains(a) ? (a.closest('[data-hm-ctl]') || a) : null;
      return { inLine: !!c, j: c ? Number(c.getAttribute('data-hm-ctl')) : -1, name: accName(a).slice(0, 80), tag: a.tagName, popup: !!a.getAttribute('aria-haspopup'), isTick: !!m && a === m.h.n };
    },
    activeField() {
      const a = document.activeElement;
      if (!a || !(a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable || a.getAttribute('role') === 'spinbutton' || a.getAttribute('role') === 'textbox')) return null;
      if (a.tagName === 'INPUT' && /^(checkbox|radio|button|submit)$/i.test(a.type)) return null;
      return { name: accName(a), value: a.value ?? norm(a.textContent), type: a.getAttribute('type') || '', inEditor: scope().contains(a) };
    },
    activeName() { const a = document.activeElement; return a ? accName(a).slice(0, 160) : ''; },
    /** Fields anywhere on screen that belong to no task line, by name (and not `notSource`). */
    fields(source, flags, notSource) {
      const re = new RegExp(source, flags);
      const not = notSource ? new RegExp(notSource, flags) : null;
      const lines = tickNodes().map(lineOf);
      return Array.from(document.body.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea, [role="spinbutton"], [role="textbox"]')).filter((n) => shown(n) && !lines.some((l) => l.contains(n)) && re.test(accName(n)) && !(not && not.test(accName(n)))).map((n) => ({ name: accName(n), value: n.value ?? '', ...centre(n) }));
    },
    text: () => seen(scope()),
    headings: () => Array.from(scope().querySelectorAll(HEAD)).filter(shown).map((n) => norm(n.textContent)).filter(Boolean),
    /** Buttons, links and tabs of the editor (ticks and days aside) whose name matches. */
    buttons(source, flags) {
      const re = new RegExp(source, flags);
      const ticks = tickNodes();
      return Array.from(scope().querySelectorAll(CLICK)).filter((n) => shown(n) && !ticks.includes(n)).map((n) => ({ n, name: accName(n) })).filter((b) => re.test(b.name)).map((b) => ({ name: b.name, disabled: !!b.n.disabled || b.n.getAttribute('aria-disabled') === 'true', pressed: b.n.getAttribute('aria-pressed') || '', popup: !!b.n.getAttribute('aria-haspopup'), ...centre(b.n) }));
    },
    /** Each week of the plan as Plan names it: null where "Week n" is not there. */
    weeks(M) {
      return weekMarks(M).map((m) => (m ? { name: (norm(m.ctl.getAttribute('aria-label')) || norm(m.ctl.textContent)).slice(0, 120), expanded: m.exp ? m.exp.getAttribute('aria-expanded') || '' : '', control: m.ctl.matches(CONTROLS), ...centre(m.ctl) } : null));
    },
    /** What a person reads in a week's own block. */
    weekText(n, M) { return weekParts(n, M).map(seen).join('\n'); },
    /** The control of each day of `list` ({ wd, long, d }): inside week n of M's block (the whole editor with n 0, or when the block holds none of them). */
    days(list, n = 0, M = 0) {
      let nodes = dayNodes(n, M).map((x) => ({ n: x, name: accName(x), text: norm(x.textContent) }));
      const res = list.map(dayReOf);
      if (n && !nodes.some((h) => res.some((re) => re.test(h.name) || re.test(h.text)))) nodes = dayNodes(0, 0).map((x) => ({ n: x, name: accName(x), text: norm(x.textContent) }));
      return list.map((d, i) => {
        const re = res[i];
        const hit = nodes.filter((h) => re.test(h.name) || re.test(h.text)).sort((a, b) => a.name.length - b.name.length)[0];
        if (!hit) return null;
        const x = hit.n;
        return { name: hit.name.slice(0, 200), text: seen(x).replace(/\n/g, ' · ').slice(0, 200), marked: isOn(x) || isOn(x.parentElement), today: /\btoday\b/i.test(`${hit.name} ${hit.text}`) || x.getAttribute('aria-current') === 'date', popup: !!x.getAttribute('aria-haspopup'), ...centre(x) };
      });
    },
    /** The day a task's line is filed under by an element named for a day of `list`, or null. */
    dayGroupOf(keys, list) {
      const h = tickOf(keys);
      if (!h) return null;
      for (let a = h.n.parentElement; a && a !== scope(); a = a.parentElement) {
        const nm = norm(a.getAttribute('aria-label')) || (a.getAttribute('aria-labelledby') ? accName(a) : '');
        if (!nm) continue;
        const i = list.findIndex((d) => dayReOf(d).test(nm));
        if (i >= 0) return list[i].date;
      }
      return null;
    },
    /** Which day of `list` the focus is on (its index), or -1. */
    activeDay(list) {
      const a = document.activeElement;
      if (!a || !a.matches(DAY)) return -1;
      const nm = `${accName(a)} ${norm(a.textContent)}`;
      return list.findIndex((d) => dayReOf(d).test(nm));
    },
    /** Which week (1 to M) the focus is on, or 0. */
    activeWeek(M) {
      const a = document.activeElement;
      if (!a) return 0;
      const i = weekMarks(M).findIndex((m) => m && (m.ctl === a || m.ctl.contains(a) || a.contains(m.small)) && a !== scope() && a !== document.body);
      return i + 1;
    },
    /** Does the control with the focus show it: an outline or a ring. */
    focusRing() {
      const a = document.activeElement;
      if (!a || a === document.body) return false;
      const cs = getComputedStyle(a);
      return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
    },
    /** The rows a list has the focus or the highlight on. */
    highlighted() {
      const a = document.activeElement;
      const out = [];
      if (a) { out.push(a); const ad = a.getAttribute('aria-activedescendant'); if (ad && document.getElementById(ad)) out.push(document.getElementById(ad)); }
      out.push(...document.querySelectorAll('.parallx-quickpick-row--active, [role="option"][aria-selected="true"]'));
      return out.filter(shown).map((n) => accName(n).slice(0, 160));
    },
    /** Where to click so that Tab starts on the open editor: a heading of it. */
    start() {
      const h = Array.from(scope().querySelectorAll(HEAD)).find((n) => shown(n) && !n.closest(CLICK));
      if (!h) return null;
      const r = h.getBoundingClientRect();
      return { x: r.x + Math.min(8, r.width / 2), y: r.y + r.height / 2, text: norm(h.textContent).slice(0, 80) };
    },
    /** Controls on the open editor with no name a screen reader reads. */
    unnamed() {
      return Array.from(scope().querySelectorAll(CONTROLS)).filter((n) => seenOf(n) && !n.closest('[aria-hidden="true"]') && !accName(n)).map((n) => `${n.tagName.toLowerCase()}.${String(n.className || '').split(' ')[0]}`).slice(0, 12);
    },
    /** Words on the open editor shown in capitals: by style, or written so (four letters or more). */
    uppercase() {
      const out = [];
      for (const n of scope().querySelectorAll('*')) {
        if (!shown(n) || n.closest('[aria-hidden="true"]')) continue;
        const own = norm(Array.from(n.childNodes).filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join(' '));
        if (!/\p{L}{3,}/u.test(own)) continue;
        if (getComputedStyle(n).textTransform === 'uppercase' || (/\p{Lu}{4,}/u.test(own) && !/\p{Ll}/u.test(own))) out.push(own.slice(0, 40));
        if (out.length >= 8) break;
      }
      return out;
    },
    /** The block around some words (a break's name): the smallest holding them and a button beginning Remove or Delete. */
    removeNear(words) {
      const f = fold(words);
      const btns = Array.from(scope().querySelectorAll(CLICK)).filter((n) => shown(n) && /^(remove|delete)\b/i.test(accName(n)));
      const named = btns.find((b) => fold(accName(b)).includes(f));
      if (named) return { name: accName(named), ...centre(named) };
      let best = null;
      for (const b of btns) {
        for (let a = b.parentElement, i = 0; a && a !== scope() && i < 5; a = a.parentElement, i++) {
          if (!fold(a.textContent).includes(f)) continue;
          const size = (a.textContent || '').length;
          if (btns.filter((x) => a.contains(x)).length === 1 && (!best || size < best.size)) best = { b, size };
          break;
        }
      }
      return best ? { name: accName(best.b), ...centre(best.b) } : null;
    },
    active() {
      const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
      const e = es.activeEditor;
      if (!e) return null;
      const tab = Array.from(document.querySelectorAll('.ui-tab.ui-tab--active .ui-tab-label')).map((x) => norm(x.textContent)).filter(Boolean);
      return { id: String(e.id || ''), name: String(e.name || ''), tabs: tab };
    },
  };
  return true;
}

// ── Papers, read as a person and a screen reader would ──────────────────────
function installPapersHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const ROW = 'button, [role="button"], a[href], [role="link"], [role="tab"], [role="option"], [role="treeitem"], [role="radio"], [role="row"], [role="listitem"], li, summary, [tabindex]';
  const REAL = 'button, [role="button"], a[href], [role="link"], [role="tab"], [role="option"], [role="treeitem"], [role="radio"], summary';
  const BTN = 'button, [role="button"], a[href], [role="link"], [role="tab"]';
  const HEAD = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
  const DOOR = /^(?:open )?(?:the )?(guide|source|notes|problems)\b/i;
  const NOT_ROW = /^(remove|delete|rename|move|more|actions?|drag|reorder|attach|add|set|start|new|export|undo|make|choose|change|close)\b/i;
  const A_DAY = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+\d/i;
  const A_TASK = /\bpages \d+ to \d+\b/i;
  // The pane in front, without the workbench's own tabs and trail.
  const scope = () => { const part = document.querySelector('[data-part-id="workbench.parts.editor"]') || document.body; return Array.from(part.querySelectorAll('.editor-pane-container')).find(shown) || part; };
  const inChrome = (n) => !!n.closest('.ui-tab, .editor-ribbon, .parallx-breadcrumb, [aria-hidden="true"]');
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
  const centre = (n) => {
    let r = n.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || r.top < 60 || r.bottom > window.innerHeight - 4) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const isOn = (x) => !!x && (x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-checked') === 'true' || x.getAttribute('aria-expanded') === 'true' || (x.hasAttribute('aria-current') && x.getAttribute('aria-current') !== 'false'));
  const labels = (el) => { const out = []; for (const x of [el, ...el.querySelectorAll('[aria-label], [title], [data-parallx-title], [aria-valuetext]')]) for (const a of ['aria-label', 'title', 'data-parallx-title', 'aria-valuetext']) { const v = x.getAttribute && x.getAttribute(a); if (v) out.push(v); } return out.join(' · '); };
  const holds = (el, nm) => { const f = fold(nm); return fold(el.textContent).includes(f) || fold(labels(el)).includes(f); };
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
  const indexOf = () => { const m = new Map(); let i = 0; for (const el of scope().querySelectorAll('*')) m.set(el, ++i); return m; };
  /** Where a paper's name is written: the deepest elements whose words hold it, and any element labelled with it. */
  const starts = (nm) => {
    const f = fold(nm); const out = [];
    for (const el of scope().querySelectorAll('*')) {
      if (!shown(el) || inChrome(el)) continue;
      const byLabel = fold(el.getAttribute('aria-label') || '').includes(f);
      const byText = fold(el.textContent).includes(f) && !Array.from(el.children).some((ch) => fold(ch.textContent).includes(f));
      if (byLabel || byText) out.push(el);
    }
    return out;
  };
  /** A paper's blocks: around each place its name is written, the largest block holding no other paper's name. */
  const blocksOf = (nm, names) => {
    const others = names.filter((x) => x !== nm); const sc = scope(); const set = [];
    for (let el of starts(nm)) {
      if (others.some((o) => holds(el, o))) continue;
      while (el.parentElement && el.parentElement !== sc && sc.contains(el.parentElement) && !others.some((o) => holds(el.parentElement, o))) el = el.parentElement;
      if (!set.includes(el)) set.push(el);
    }
    return set.filter((b) => !set.some((o) => o !== b && o.contains(b)));
  };
  /** A paper's own control: named with it and with no other paper, no door, no action, no day, no task. */
  const rowOf = (nm, names) => {
    const f = fold(nm); const others = names.filter((x) => x !== nm).map(fold);
    const c = Array.from(scope().querySelectorAll(ROW)).filter((n) => shown(n) && !inChrome(n) && !n.getAttribute('aria-haspopup') && !n.matches('[data-door]') && !n.matches('[role="checkbox"], [role="switch"], input, [aria-checked]:not([role="radio"]):not([role="option"])'))
      .map((n) => ({ n, name: accName(n), text: norm(n.textContent) }))
      .filter((h) => { const all = fold(`${h.name} ${h.text}`); return all.includes(f) && !others.some((o) => all.includes(o)) && !DOOR.test(h.name) && !NOT_ROW.test(h.name) && !A_DAY.test(h.name) && !A_TASK.test(h.name); });
    const rank = (h) => (h.n.matches(REAL) ? 0 : h.n.matches('[tabindex="0"], [role="row"], [role="listitem"]') ? 1 : 2);
    c.sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length);
    return c[0] ? { ...c[0], control: rank(c[0]) < 2 && (c[0].n.matches(REAL) || c[0].n.tabIndex >= 0 || c[0].n.hasAttribute('tabindex')) } : null;
  };
  /** Where to press on a paper's control: on its name. */
  const namePoint = (row, nm) => {
    const f = fold(nm); let el = row;
    for (;;) { const next = Array.from(el.children).find((ch) => shown(ch) && fold(ch.textContent).includes(f) && !ch.matches('button, [role="button"], a[href]')); if (!next) break; el = next; }
    return centre(el);
  };
  const doorsIn = (roots) => roots.flatMap((r) => [...(r.matches(BTN) ? [r] : []), ...r.querySelectorAll(BTN)]).filter((n) => shown(n) && DOOR.test(accName(n)));
  const doorNodes = (nm, names) => {
    let list = doorsIn(blocksOf(nm, names)); let how = 'in the paper\'s block';
    if (!list.length) {
      const row = rowOf(nm, names);
      const head = Array.from(scope().querySelectorAll(HEAD)).some((h) => shown(h) && fold(h.textContent).includes(fold(nm)));
      if ((row && (isOn(row.n) || isOn(row.n.parentElement))) || head) {
        const otherBlocks = names.filter((x) => x !== nm).flatMap((o) => blocksOf(o, names));
        list = doorsIn([scope()]).filter((n) => !otherBlocks.some((b) => b.contains(n)));
        how = 'on the page, outside every other paper\'s block';
      }
    }
    return { list: [...new Set(list)], how };
  };
  const btnOf = (n) => ({ name: accName(n), popup: !!n.getAttribute('aria-haspopup'), disabled: !!n.disabled || n.getAttribute('aria-disabled') === 'true', door: (DOOR.exec(accName(n)) || [])[1] ? DOOR.exec(accName(n))[1].toLowerCase() : '', ...centre(n) });
  window.__pp = {
    /** Each paper's own control, or null. */
    rows(list, names) {
      const idx = indexOf();
      return list.map((nm) => { const r = rowOf(nm, names); return r ? { name: r.name.slice(0, 200), control: r.control, marked: isOn(r.n) || isOn(r.n.parentElement), expanded: r.n.getAttribute('aria-expanded') || '', order: idx.get(r.n) || 0, ...namePoint(r.n, nm) } : null; });
    },
    /** What a paper's blocks say: their words and their spoken labels. */
    says(nm, names) { return blocksOf(nm, names).map((b) => `${seen(b)}\n${labels(b)}`).join('\n'); },
    /** A paper's doors: buttons whose name begins Guide, Source, Notes or Problems. */
    doors(nm, names) { const d = doorNodes(nm, names); return d.list.map((n) => ({ ...btnOf(n), how: d.how })); },
    /** Every button of a paper's blocks (and of the page outside the other papers', when the paper is the open one). */
    buttons(nm, names) {
      const blocks = blocksOf(nm, names);
      const all = blocks.flatMap((b) => [...(b.matches(BTN) ? [b] : []), ...b.querySelectorAll(`${BTN}, [aria-haspopup]`)]).filter(shown);
      return [...new Set(all)].map(btnOf);
    },
    /** Fields of a paper's blocks whose name matches. */
    fields(nm, names, source, flags) {
      const re = new RegExp(source, flags);
      return blocksOf(nm, names).flatMap((b) => Array.from(b.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea, [role="spinbutton"], [role="textbox"]'))).filter((n) => shown(n) && re.test(accName(n))).map((n) => ({ name: accName(n), value: n.value ?? '', ...centre(n) }));
    },
    /** Which paper the focus is on (its control or its block), and on what. */
    activePaper(names) {
      let a = document.activeElement;
      const ad = a && a.getAttribute('aria-activedescendant');
      if (ad && document.getElementById(ad)) a = document.getElementById(ad);
      if (!a || a === document.body || !scope().contains(a)) return { paper: '', name: a ? accName(a).slice(0, 80) : '' };
      // The paper whose row the focus is on, whatever block holds that row; else the paper whose block it is in.
      const here = names.find((nm) => { const r = rowOf(nm, names); return !!r && (r.n === a || r.n.contains(a)); });
      for (const nm of here ? [here] : names) {
        const r = rowOf(nm, names);
        const onRow = !!r && (r.n === a || r.n.contains(a));
        if (onRow || blocksOf(nm, names).some((b) => b.contains(a))) return { paper: nm, onRow, name: accName(a).slice(0, 120), popup: !!a.getAttribute('aria-haspopup'), door: DOOR.test(accName(a)), tag: a.tagName };
      }
      return { paper: '', name: accName(a).slice(0, 80) };
    },
    /** The sections and the papers in the order they are written: [{ kind, label, at }]. */
    layout(sections, names) {
      const idx = indexOf(); const out = [];
      for (const s of sections) {
        const f = fold(s);
        const el = Array.from(scope().querySelectorAll('*')).find((x) => shown(x) && !inChrome(x) && fold(Array.from(x.childNodes).filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' ')).includes(f));
        out.push({ kind: 'section', label: s, at: el ? idx.get(el) : -1 });
      }
      for (const nm of names) { const r = rowOf(nm, names); out.push({ kind: 'paper', label: nm, at: r ? idx.get(r.n) : -1 }); }
      return out;
    },
    headings: () => Array.from(scope().querySelectorAll(HEAD)).filter(shown).map((n) => norm(n.textContent)).filter(Boolean),
    text: () => seen(scope()),
    /** Names of controls on the page and in an open menu that hold an em dash or three dots for "…". */
    badCopy() {
      const nodes = [...scope().querySelectorAll(`${BTN}, [role="menuitem"], label, ${HEAD}`), ...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="dialog"] button')].filter(shown);
      return [...new Set(nodes.map(accName).filter((n) => /—|\.\.\./.test(n)))].slice(0, 8);
    },
    pdfPage() { const i = Array.from(document.querySelectorAll('input[aria-label="Page number"]')).find(shown); return i ? i.value : null; },
    rating: () => Array.from(document.querySelectorAll('[role="radiogroup"][aria-label="Rate this problem"] [role="radio"], .ws-exam-chip')).filter(shown).length, // while a quiz is open its problem says when the rating comes instead
    /** The editor in front, with everything that names what it shows. */
    active() {
      const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
      const e = es.activeEditor;
      if (!e) return null;
      const bits = [e.id, e.name, e.pageId, e.typeId, e.description, e.resource && String(e.resource), e.uri && String(e.uri), e.filePath, e.path].filter(Boolean).map(String);
      const tab = Array.from(document.querySelectorAll('.ui-tab.ui-tab--active .ui-tab-label')).map((x) => norm(x.textContent)).filter(Boolean);
      return { id: String(e.id || ''), name: String(e.name || ''), all: bits.join(' | '), tabs: tab };
    },
    /** The workbench's tabs: [{ id, label, active }]. */
    tabs: () => Array.from(document.querySelectorAll('.editor-group .ui-tab')).filter((t) => shown(t) && !t.classList.contains('ui-tab--leaving') && !t.closest('.editor-pane-container')).map((t) => ({ id: t.dataset.tabId || '', label: norm(t.querySelector('.ui-tab-label')?.textContent), active: t.classList.contains('ui-tab--active') })),
    /** A field of an in-app picker (a quick pick, or a dialog's text field), or null. */
    pickerField() {
      const n = Array.from(document.querySelectorAll('.parallx-quickpick input, [role="dialog"] input[type="text"], [role="dialog"] input[type="search"], [role="dialog"] input:not([type]), [role="dialog"] [role="combobox"]')).find(shown);
      return n ? centre(n) : null;
    },
    /** What is on screen, to tell whether a press did anything. */
    stamp() {
      const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
      const over = Array.from(document.querySelectorAll('[role="dialog"], [role="menu"], [role="listbox"], [role="alert"], [role="status"], .parallx-quickpick')).filter(shown).map((n) => norm(n.textContent).slice(0, 80));
      return JSON.stringify([String(es.activeEditor?.id || ''), over, norm(scope().innerText || '').length, document.activeElement ? accName(document.activeElement).slice(0, 40) : '']);
    },
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
const STUDY = 'parallx-community.study';
const PLANNER = 'parallx.planner';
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
  const set = (id, on) => page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
  // Planner off, as in the probes before this one.
  const off = await set(PLANNER, false);
  if (off !== true) console.log(`   note: Planner could not be turned off: ${off}`);
  const on = await set(STUDY, true);
  if (on !== true) throw new Error(`${STUDY} could not be turned on: ${on}`);
  await waitStudy(page);
  await page.evaluate(installPageHelpers);
  await page.evaluate(installPlanHelpers);
  await page.evaluate(installPapersHelpers);
  const r = await page.evaluate(installProbeModel, { good: GOOD_REPLY, marker: MARKER });
  if (r !== 'ok') throw new Error(`scripted model not registered: ${r}`);
  return { app, page };
}
/** Study has finished starting once its last registration (the chat tools) is in. */
const waitStudy = (page) => page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 }).then(() => page.waitForTimeout(600));

function makeSession({ dir, workspace }, zone = ZONE) {
  const S = {
    dir, workspace, zone, app: null, page: null,
    async open() { const a = await launch(dir, workspace, S.zone); S.app = a.app; S.page = a.page; },
    async close() { try { await S.app?.close(); } catch { /* gone */ } S.app = null; S.page = null; },
    hasCommand: (id) => S.page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id),
    cmd: (id, ...args) => S.page.evaluate(async ({ id, args }) => {
      const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
      try { const r = await svc.executeCommand(id, ...args); return { ok: true, r: r === undefined ? null : (typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r) }; } catch (e) { return { ok: false, e: String((e && e.message) || e) }; }
    }, { id, args }),
    run: (id, ...args) => { void S.page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); },
    today: () => S.page.evaluate(() => { const n = new Date(); const p = (v) => String(v).padStart(2, '0'); return { date: `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }; }),
    shot: async (name) => { try { const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    /** With `on`, a form drawn on the page (no dialog) is read as the form. */
    loose: (on) => S.page.evaluate((on) => { window.__apLoose = !!on; }, on),
    seen: (scope = 'form') => S.page.evaluate((scope) => window.__ap.seen(scope), scope),
    find: (scope, re, sel) => S.page.evaluate(({ scope, source, flags, sel }) => window.__ap.find(scope, source, flags, sel), { scope, source: re.source, flags: re.flags, sel }),
    control: (re, not = null) => S.page.evaluate(({ source, flags, notSource }) => window.__ap.control(source, flags, notSource), { source: re.source, flags: re.flags, notSource: not ? not.source : null }),
    field: (re, not = null) => S.page.evaluate(({ source, flags, notSource }) => window.__ap.field(source, flags, notSource), { source: re.source, flags: re.flags, notSource: not ? not.source : null }),
    formOpen: () => S.page.evaluate(() => window.__ap.formOpen()),
    formText: () => S.page.evaluate(() => window.__ap.formText()),
    refusal: () => S.page.evaluate(() => window.__ap.refusal()),
    tabs: () => S.page.evaluate(() => window.__ap.tabs()),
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
      must(await until(async () => (await S.hasCommand('study.open')) === on, 30_000, 50), `Study turned ${on ? 'on' : 'off'} (its command study.open)`);
      if (on) await waitStudy(S.page);
    },
  };
  return S;
}
const setTool = async (S, id, on) => S.page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });

// ── Steps a person takes (New Subject, as the pieces before left it) ────────
const MENU_ITEMS = '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], .parallx-quickpick-row';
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
/**
 * New Subject from the syllabus with the Rising Fellow folder. `open` brings
 * the sheet up (the command when not given); `onRead` is told once the papers
 * read from the syllabus show in the sheet; `beforeCreate` just before Create.
 */
async function makeSubject(S, { open = null, onRead = null, beforeCreate = null } = {}) {
  if (open) await open();
  else { must(await S.hasCommand('study.newSubject'), 'the command study.newSubject'); S.run('study.newSubject'); }
  must(await until(() => S.formOpen(), 8000), 'the New Subject sheet');
  await sleep(500);
  const abs = path.join(S.workspace, 'Exam 7', SYLLABUS_FILE);
  const chosen = await findOrAdvance(S, async () => { const ctl = await S.control(SYLLABUS); return ctl ? pointAt(S, ctl, abs, new RegExp(esc(noExt(SYLLABUS_FILE)), 'i'), [abs]) : null; });
  must(chosen && !/^not offered/.test(chosen), `the syllabus chosen in New Subject (${chosen || 'no Syllabus control'})`);
  const read = await until(async () => { const t = (await S.seen('form')).toLowerCase(); return PAPERS.every((p) => t.includes(p.name.toLowerCase())); }, 20_000, 200);
  if (onRead) await onRead(!!read);
  must(read, 'the papers read from the syllabus in New Subject');
  const mat = must(await findOrAdvance(S, () => S.control(MATERIALS, SYLLABUS)), 'the materials folder control in New Subject');
  const absRF = path.join(S.workspace, RF);
  const how = await pointAt(S, mat, absRF, new RegExp(`${esc(RF)}$|^Rising Fellow$`, 'i'), [absRF]);
  must(await until(async () => fold(await S.seen('form')).includes(fold(noExt(base(EXAMS[0])))), 10_000, 200), `the materials placed in New Subject (${how})`);
  if (beforeCreate) await beforeCreate();
  for (let step = 0; step < 4 && (await S.formOpen()); step++) {
    const create = (await S.find('form', /^create( subject)?\b/i, 'button')).find((h) => !h.disabled) || (await S.find('form', NEXT, 'button')).find((h) => !h.disabled);
    must(create, `Create in New Subject (it shows: ${norm(await S.formText()).slice(0, 160)})`);
    await S.click(create);
    await until(async () => !(await S.formOpen()), 8000);
    await sleep(400);
  }
  must(await until(() => (recPapers(S.workspace).length === PAPERS.length ? true : null), 40_000, 250), `the subject's ${PAPERS.length} papers in Study's record (st_papers)`);
  await sleep(1500);
}

/** Worksheets' problems of one paper, written into the table Worksheets made, with the app closed. */
function seedProblems(ws, n) {
  const d = new DatabaseSync(coreFile(ws));
  const sheet = (title) => JSON.stringify({ id: 'wb', sheetOrder: ['s1'], appVersion: '0.1', sheets: { s1: { id: 's1', name: 'Sheet1', rowCount: 40, columnCount: 12, cellData: { 0: { 0: { v: title } }, 2: { 1: { v: 'Given the following information:' } }, 4: { 1: { v: 'Accident Year' }, 2: { v: 'Reported' } }, 5: { 1: { v: 2021 }, 2: { v: 1200 } }, 7: { 1: { v: 'Question: estimate the ultimate loss.' } } } } } });
  try {
    const ins = d.prepare("INSERT INTO ws_items (title, question_md, created_at, sheet_json, paper, source, kind, quadrant, sheet_name, source_label) VALUES (?, '', ?, ?, ?, 'rf', 'quant', 1, ?, 'Probe workbook')");
    for (let i = 1; i <= n; i++) { const title = `RF Mack 1994 - ${i}`; ins.run(title, Date.now() - (40 + i) * DAY_MS, sheet(title), WS_PAPER, title); }
  } finally { d.close(); }
}

async function typeOver(S, text) {
  await S.page.keyboard.press('Control+A');
  await S.page.keyboard.type(String(text));
}

// ── The plan of run 1, written into Study's record with the app closed ──────
const PLAN = 'Spring Block';
const RULE = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
const PHASE_NAMES = ['First Pass', 'Problem Drill'];
const read = (i, a, b) => ({ kind: 'read', paper: i, title: `Read ${PAPERS[i].name}, pages ${a} to ${b}`, from: a, to: b, minutes: 60, keys: ['read', fold(PAPERS[i].authors), `pages${a}to${b}`] });
const notes = (i) => ({ kind: 'notes', paper: i, title: `Notes on ${PAPERS[i].name}`, from: 0, to: 0, minutes: 30, keys: ['noteson', fold(PAPERS[i].authors)] });
/** The seeded tasks: `at` in days from W (the Monday of today's week), 'B' for today, 'B+1' for tomorrow. */
const SEED = {
  venterRead: { at: -7, done: true, ...read(1, 1, 7) },
  venterNotes: { at: -6, done: true, ...notes(1) },
  clarkA: { at: -5, done: true, ...read(2, 1, 5) },
  mackA: { at: 'B', ...read(0, 1, 15) },
  goldfarb: { at: 'B+1', ...read(3, 1, 6) },
  mackB: { at: 7, ...read(0, 16, 30) },
  clarkB: { at: 8, ...read(2, 6, 9) },
  brehm: { at: 9, ...read(4, 1, 10) },
};
function seedPlan(ws, B) {
  const W = mondayOf(B);
  const start = addDays(W, -7); const exam = addDays(W, 46);
  const d = new DatabaseSync(studyFile(ws));
  try {
    if (d.prepare('SELECT COUNT(*) AS n FROM st_plans').get().n !== 0) throw new Error('a plan exists already in the base workspace');
    const sid = d.prepare('SELECT id FROM st_subjects ORDER BY id LIMIT 1').get()?.id;
    if (!sid) throw new Error('no subject in Study\'s record to give the plan to');
    const papers = d.prepare('SELECT id, name FROM st_papers WHERE subject_id = ? AND removed = 0 ORDER BY ord, id').all(sid);
    const pid = (i) => { const p = papers.find((x) => x.name === PAPERS[i].name); if (!p) throw new Error(`no paper "${PAPERS[i].name}" in st_papers`); return Number(p.id); };
    const now = Date.now();
    const planId = Number(d.prepare('INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(sid, PLAN, now - 8 * DAY_MS, start, exam, 14, JSON.stringify(RULE), JSON.stringify(PAPERS.map((_, i) => pid(i))), now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`plan:${planId}`, now);
    const ph = d.prepare('INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, ?, ?, ?, ?, 0, ?)');
    const p1 = Number(ph.run(planId, PHASE_NAMES[0], 'read', start, addDays(W, 20), 1).lastInsertRowid);
    ph.run(planId, PHASE_NAMES[1], 'problems', addDays(W, 21), addDays(exam, -1), 2);
    const ins = d.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'study', 0, ?, ?)");
    const ids = {}; const dates = {};
    for (const [k, t] of Object.entries(SEED)) {
      const date = t.at === 'B' ? B : t.at === 'B+1' ? addDays(B, 1) : addDays(W, t.at);
      dates[k] = date;
      ids[k] = Number(ins.run(planId, date, pid(t.paper), t.kind, t.title, t.from, t.to, t.minutes, t.done ? t.minutes : null, t.done ? now - DAY_MS : 0, t.done ? date : '', p1, now).lastInsertRowid);
    }
    // The page he reached in Mack's guide, as the record holds it.
    const reached = d.prepare("UPDATE st_paper_files SET page_reached = ? WHERE paper_id = ? AND kind = 'guide'").run(REACHED, pid(0)).changes;
    return { planId, ids, dates, start, exam, W, sid: Number(sid), paperIds: PAPERS.map((_, i) => pid(i)), reached: Number(reached) };
  } finally { d.close(); }
}

// ── Steps on Plan and Home ───────────────────────────────────────────────────
const hm = (S, fn, ...args) => S.page.evaluate(({ fn, args }) => window.__hm[fn](...args), { fn, args });
const flat = (t) => String(t || '').replace(/\s+/g, ' ');
const pageText = async (S) => flat(await hm(S, 'text'));
async function openApp(S) { await S.open(); }
async function restart(S) { await S.close(); await openApp(S); }
const tickOf = async (S, keys) => (await hm(S, 'ticks', [keys]))[0];
async function openHome(S, keysList = [], ms = 8000) {
  const r = await S.cmd('study.openHome');
  if (!r.ok) throw new Error(`study.openHome: ${r.e}`);
  await sleep(700);
  if (!keysList.length) return true;
  return !!(await until(async () => (await hm(S, 'ticks', keysList)).every(Boolean), ms, 200));
}
/** Plan is in front: Study's editor, with every week of the plan named. */
const onPlan = (S, M, ms = 6000) => until(async () => { const a = await hm(S, 'active'); const w = await hm(S, 'weeks', M); return a && a.id.startsWith(STUDY) && w.every(Boolean) ? w : null; }, ms, 200);
/** Plan opened by its command; the weeks it names, or null. */
async function openPlan(S, M, ms = 8000) {
  S.run('study.openPlan');
  await sleep(800);
  return onPlan(S, M, ms);
}
/** A week of Plan opened (where it opens and closes): its seven day controls. */
async function openWeek(S, P, n) {
  const list = weekOf(addDays(mondayOf(P.start), (n - 1) * 7));
  const w = (await hm(S, 'weeks', P.M))[n - 1];
  if (!w) return { list, days: list.map(() => null) };
  let days = await hm(S, 'days', list, n, P.M);
  if (w.expanded === 'false' || (!days.some(Boolean) && w.control)) {
    await S.page.mouse.click(w.x, w.y);
    days = (await until(async () => { const d = await hm(S, 'days', list, n, P.M); return d.some(Boolean) ? d : null; }, 4000, 150)) || days;
    await sleep(250);
    days = await hm(S, 'days', list, n, P.M);
  }
  return { list, days };
}
const weekNo = (P, date) => weeksBetween(P.start, date) + 1;
/** A day's control in its open week, or null. */
async function dayCtl(S, P, date) {
  const { list, days } = await openWeek(S, P, weekNo(P, date));
  return days[list.findIndex((d) => d.date === date)] || null;
}
/** A day of Plan pressed so that its tasks show; its control as it then is. */
async function showDay(S, P, date) {
  const d = await dayCtl(S, P, date);
  if (!d) return null;
  if (!d.marked) {
    await S.page.mouse.click(d.x, d.y);
    await sleep(500);
    if ((await S.find('body', /./, '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')).length) { await S.page.keyboard.press('Escape'); await sleep(150); }
  }
  return dayCtl(S, P, date);
}

// ── Steps on Papers ─────────────────────────────────────────────────────────
const pp = (S, fn, ...args) => S.page.evaluate(({ fn, args }) => window.__pp[fn](...args), { fn, args });
const doorWords = (list) => (list.length ? list.map((d) => `"${d.name}"${d.disabled ? ' (not available)' : ''}`).join(', ') : 'none');
const ACTION_MENU = /\b(more|actions?|options)\b/i;
const SAYS_NONE = /\b(no|none|not|nothing|empty|yet|add|attach|make|new|choose|missing)\b|…/i;
/** Papers is in front: Study's editor, with every paper of the record there as a control of its own. */
async function onPapers(S, ms = 6000) {
  return until(async () => {
    const names = liveNames(S.workspace);
    const a = await pp(S, 'active');
    if (!a || !a.id.startsWith(STUDY) || !names.length) return null;
    const rows = await pp(S, 'rows', names, names);
    return rows.every((r) => r && r.control) ? { active: a, rows } : null;
  }, ms, 200);
}
/** Papers opened by its command; what it shows, or null. */
async function openPapers(S, ms = 8000) {
  S.run('study.openPapers');
  await sleep(700);
  return onPapers(S, ms);
}
async function needPapers(S) {
  if (await onPapers(S, 1500)) return true;
  if (!(await openPapers(S, 8000))) throw new Error('Papers is not in front (study.openPapers did not show every paper of the record as a control in Study\'s editor)');
  return true;
}
/** A paper opened on Papers (pressed where it is not open): its control and its doors as they then are. */
async function openPaper(S, name) {
  const names = liveNames(S.workspace);
  const look = async () => {
    const r = (await pp(S, 'rows', [name], names))[0];
    const d = await pp(S, 'doors', name, names);
    const head = (await pp(S, 'headings')).some((h) => fold(h).includes(fold(name)));
    return { row: r, doors: d, head, open: !!r && (r.marked || r.expanded === 'true' || (head && d.length > 0)) };
  };
  let st = await look();
  if (!st.row) return st;
  if (!st.open) {
    await S.page.mouse.click(st.row.x, st.row.y);
    await until(async () => { const x = await look(); return x.open || x.head; }, 3000, 150);
    await sleep(350);
    st = await look();
  }
  return st;
}
const doorOf = (st, word) => (st.doors || []).find((d) => d.door === word) || null;
/** A door of a paper pressed; the door, or null when the paper has none of that word that can be pressed. */
async function pressDoor(S, name, word) {
  const st = await openPaper(S, name);
  const d = doorOf(st, word);
  if (!d || d.disabled) return { door: null, doors: st.doors || [], row: !!st.row };
  await S.page.mouse.click(d.x, d.y);
  return { door: d, doors: st.doors, row: true };
}
const activeHolds = (S, name, ms = 8000) => until(async () => { const x = await pp(S, 'active'); return x && fold(x.all + x.tabs.join(' ')).includes(fold(name)) ? x : null; }, ms, 150);
const closeMenus = async (S) => { for (let i = 0; i < 2; i++) { if ((await S.find('body', /./, MENU_ITEMS)).length) { await S.page.keyboard.press('Escape'); await sleep(150); } } };
/** An item of whatever menu is open, pressed; { ok, how } or what the menu held. */
async function takeItem(S, re, how) {
  const items = await S.find('body', /./, MENU_ITEMS);
  const hit = items.find((i) => re.test(i.name) && !i.disabled);
  if (hit) { await S.click(hit); await sleep(400); return { ok: true, how: `${how}, "${hit.name}"` }; }
  if (items.length) { await S.page.keyboard.press('Escape'); await sleep(150); }
  return { ok: false, seen: items.map((i) => i.name.slice(0, 28)).slice(0, 10) };
}
/**
 * An action of a paper, found as a person would: a button of the opened
 * paper; an item of a menu behind one of its buttons (one with a popup, one
 * named More, Actions or Options, or its own `lead` button when nothing is
 * behind that door yet); an item of the right-click menu of its control.
 */
async function paperAction(S, name, re, lead = null) {
  await closeMenus(S);
  const st = await openPaper(S, name);
  if (!st.row) return { ok: false, why: `no control for "${name}" on Papers` };
  const names = liveNames(S.workspace);
  const btns = await pp(S, 'buttons', name, names);
  const direct = btns.find((b) => re.test(b.name) && !b.disabled && !b.popup);
  if (direct) { await S.page.mouse.click(direct.x, direct.y); await sleep(400); return { ok: true, how: `the button "${direct.name}"` }; }
  const seen = [];
  const behind = btns.filter((b) => !b.disabled && !/^(remove|delete|rename)\b/i.test(b.name) && (b.popup || ACTION_MENU.test(b.name) || (lead && lead.test(b.name))));
  for (const b of behind.slice(0, 5)) {
    const before = await pp(S, 'stamp');
    await S.page.mouse.click(b.x, b.y);
    await sleep(400);
    const r = await takeItem(S, re, `the button "${b.name}"`);
    if (r.ok) return r;
    seen.push(...(r.seen || []));
    if (await S.formOpen()) {
      const hit = (await S.find('dialog', re, 'button, [role="button"], [role="option"], [role="radio"]')).find((h) => !h.disabled);
      if (hit) { await S.click(hit); await sleep(400); return { ok: true, how: `the button "${b.name}", then "${hit.name}"` }; }
      // The button itself began the action (a chooser, a field): leave it open for the caller.
      return { ok: true, how: `the button "${b.name}" (it opened a form)`, began: true };
    }
    if (lead && lead.test(b.name) && (await pp(S, 'stamp')) !== before) return { ok: true, how: `the button "${b.name}" (it acted at once)`, began: true };
  }
  const row = (await pp(S, 'rows', [name], names))[0];
  if (row) {
    await S.page.mouse.click(row.x, row.y, { button: 'right' });
    await sleep(400);
    const r = await takeItem(S, re, 'a right click on the paper');
    if (r.ok) return r;
    seen.push(...(r.seen || []));
  }
  return { ok: false, why: `no button, menu item or right-click item of "${name}" matches ${re} (buttons: ${btns.map((b) => b.name.slice(0, 24)).slice(0, 10).join(' / ') || 'none'}; menu items seen: ${[...new Set(seen)].join(' / ') || 'none'})` };
}
/** Where the app asks one more thing in a menu or a dialog (which kind of file, a new page or one he has), the item named so is taken. */
async function chooseIfAsked(S, re) {
  const hit = (await S.find('body', re, `${MENU_ITEMS}, [role="dialog"] [role="radio"], [role="dialog"] button`)).find((h) => !h.disabled);
  if (!hit) return '';
  await S.click(hit);
  await sleep(400);
  return hit.name;
}
/** In a picker of the app (a quick pick, a dialog with a field): the name typed and its row taken. */
async function pickInApp(S, text) {
  const f = await until(() => pp(S, 'pickerField'), 2000, 150);
  if (!f) return 'no picker in the app (the system\'s dialog was answered)';
  await S.page.mouse.click(f.x, f.y);
  await S.page.keyboard.type(text);
  await sleep(700);
  const row = (await S.find('body', new RegExp(esc(text), 'i'), `${MENU_ITEMS}, [role="dialog"] [role="checkbox"], [role="dialog"] [role="row"], [role="dialog"] li, [role="dialog"] label`)).find((h) => !h.disabled && h.tag !== 'INPUT');
  if (row) { await S.click(row); await sleep(400); return `typed, then the row "${row.name.slice(0, 60)}"`; }
  await S.page.keyboard.press('Enter');
  await sleep(400);
  return 'typed, then Enter';
}
/** A dialog still open is confirmed by its button. */
async function confirmIfOpen(S, re) {
  if (!(await S.formOpen())) return '';
  const yes = (await S.find('dialog', re, 'button')).find((h) => !h.disabled);
  if (!yes) return '';
  await S.click(yes);
  await sleep(400);
  return yes.name;
}
const kindOnly = (kind) => new RegExp(`^(?:as\\s+)?(?:an?\\s+|the\\s+)?${kind}(?:\\s+(?:file|paper))?\\s*(?:…)?$`, 'i');
/** A file attached to a paper as its guide or its source. */
async function attachFile(S, paper, kind, rel) {
  const abs = path.join(S.workspace, rel);
  await S.answerSystemDialog([abs]);
  const word = new RegExp(`\\b${kind}\\b`, 'i');
  const act = await paperAction(S, paper, new RegExp(`\\b${kind}\\b|^(attach|add) (a )?file`, 'i'), word);
  if (!act.ok) return act;
  await sleep(500);
  const asked1 = await chooseIfAsked(S, kindOnly(kind));
  const picked = await pickInApp(S, noExt(base(rel)));
  const asked2 = await chooseIfAsked(S, kindOnly(kind));
  const confirmed = await confirmIfOpen(S, /^(attach|add|ok|done|save|choose|select|open)\b/i);
  return { ok: true, how: [act.how, asked1 && `"${asked1}"`, picked, asked2 && `"${asked2}"`, confirmed && `"${confirmed}"`].filter(Boolean).join('; ') };
}
/** Text typed into the field an action gave: the one with the focus, else a dialog's; Enter. */
async function typeInGiven(S, text, fieldRe = /./) {
  const where = await until(async () => ((await hm(S, 'activeField')) ? 'focus' : (await S.formOpen()) ? 'form' : null), 3000, 100);
  if (!where) return '';
  if (where === 'form' && !(await hm(S, 'activeField'))) { const f = (await S.field(fieldRe)) || (await S.field(/./)); if (!f) return ''; await S.click(f); }
  await typeOver(S, text);
  await S.page.keyboard.press('Enter');
  await sleep(450);
  await confirmIfOpen(S, /^(add|save|done|create|ok|rename|set)\b/i);
  return where === 'form' ? 'a form' : 'a field with the focus in it';
}
/** Papers' own More Actions (its header's ⋯), opened; its items' names. Papers drawn again 2026-12-31: docs/master-list/study.md, "The clutter". */
async function pageMenu(S) {
  const at = await S.page.evaluate(() => { const n = [...document.querySelectorAll('.st-home__side [data-px-id="pageHeader.more"]')].find((x) => x.getClientRects().length); if (!n) return null; n.scrollIntoView({ block: 'center' }); const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (!at) return [];
  await S.page.mouse.click(at.x, at.y); await sleep(400);
  return S.page.evaluate(() => [...document.querySelectorAll('.context-menu [role^="menuitem"]')].map((n) => n.textContent.trim()));
}
/** Add Paper…: in Papers' More Actions, the name typed, Enter (or its Add button). */
async function addPaper(S, name) {
  const items = await pageMenu(S);
  const got = await takeItem(S, /^add paper…$/i, 'More Actions');
  if (!got.ok) return { ok: false, why: `no "Add Paper…" in Papers' More Actions (${items.join(' / ')})` };
  let how = await typeInGiven(S, name, /name|paper|title/i);
  if (!how) {
    const f = (await hm(S, 'fields', 'paper|name|title|new', 'i', 'pages?|minutes?'))[0];
    if (!f) return { ok: false, why: 'Add Paper was pressed and no field to type the name in came up' };
    await S.page.mouse.click(f.x, f.y); await typeOver(S, name); await S.page.keyboard.press('Enter'); await sleep(450);
    how = 'a field on the page';
  }
  if (!recPapers(S.workspace).some((p) => p.name === name)) {
    const add = (await hm(S, 'buttons', '^(add|save|done|create)$', 'i')).find((b) => !b.disabled);
    if (add) { await S.page.mouse.click(add.x, add.y); await sleep(400); }
  }
  const p = await until(() => recPapers(S.workspace).find((x) => x.name === name) || null, 5000, 150);
  return p ? { ok: true, how, paper: p } : { ok: false, why: `"${name}" was typed (${how}) and no paper of that name came into the record` };
}
/** By the keys alone: Tab from Papers' heading until the focus is on the paper (the arrows where the list is one stop). */
async function tabToPaper(S, name, fits = () => true, max = 90) {
  const names = liveNames(S.workspace);
  const st = await hm(S, 'start');
  if (!st) return { reached: false, why: 'no heading to start from' };
  await S.page.mouse.click(st.x, st.y);
  const passed = [];
  for (let k = 0; k < max; k++) {
    await S.page.keyboard.press('Tab');
    await sleep(35);
    let a = await pp(S, 'activePaper', names);
    if (a.paper === name && fits(a)) return { reached: true, at: a, how: 'Tab' };
    if (a.paper && a.paper !== name && a.onRow) {
      for (const key of ['ArrowDown', 'ArrowUp']) {
        for (let j = 0; j < names.length; j++) {
          await S.page.keyboard.press(key); await sleep(60);
          a = await pp(S, 'activePaper', names);
          if (a.paper === name && fits(a)) return { reached: true, at: a, how: `Tab, then ${key}` };
        }
      }
    }
    passed.push((a.paper ? `[${a.paper.slice(0, 10)}] ` : '') + a.name.slice(0, 20));
  }
  return { reached: false, passed: passed.slice(-10) };
}
/** With a menu open: the arrows to the item, Enter. */
async function keysToItem(S, re) {
  let at = '';
  for (let k = 0; k < 18; k++) { at = (await hm(S, 'highlighted')).find((n) => re.test(n)) || ''; if (at) break; await S.page.keyboard.press('ArrowDown'); await sleep(70); }
  if (!at) { const last = (await hm(S, 'highlighted')).join(' / ').slice(0, 120); await S.page.keyboard.press('Escape'); await sleep(120); return { ok: false, last }; }
  await S.page.keyboard.press('Enter');
  await sleep(450);
  return { ok: true, item: at };
}
/** A paper's menu opened by the keys alone: a menu button of the paper reached by Tab, Enter; else Shift+F10 on the paper. */
async function keyMenu(S, name) {
  const names = liveNames(S.workspace);
  const r = await tabToPaper(S, name);
  if (!r.reached) return { ok: false, why: { paperNotReachedByTheKeys: r } };
  let a = r.at;
  for (let k = 0; k < 8 && a.paper === name && !(a.popup || ACTION_MENU.test(a.name)); k++) { await S.page.keyboard.press('Tab'); await sleep(40); a = await pp(S, 'activePaper', names); }
  if (a.paper === name && (a.popup || ACTION_MENU.test(a.name))) {
    await S.page.keyboard.press('Enter'); await sleep(400);
    if ((await S.find('body', /./, MENU_ITEMS)).length) return { ok: true, how: `${r.how} to "${a.name}", Enter` };
  }
  const again = await tabToPaper(S, name, (x) => x.onRow);
  if (!again.reached) return { ok: false, why: 'the paper\'s own control was not reached by the keys a second time' };
  await S.page.keyboard.press('Shift+F10'); await sleep(400);
  if ((await S.find('body', /./, MENU_ITEMS)).length) return { ok: true, how: `${again.how} to "${again.at.name}", Shift+F10` };
  return { ok: false, why: `no menu by the keys: no menu button of "${name}" reached by Tab, and Shift+F10 on it opened none`, onRow: true };
}
/** Drag one paper onto another with the mouse. */
async function dragPaper(S, name, onto) {
  const names = liveNames(S.workspace);
  const from = async () => { const h = (await pp(S, 'buttons', name, names)).find((b) => !b.popup && !b.disabled && !b.door && /drag|reorder|grip|handle|\bmove\b/i.test(b.name) && !/^move (up|down)\b/i.test(b.name)); return h ? { ...h, handle: true } : (await pp(S, 'rows', [name], names))[0]; };
  const to = async () => (await pp(S, 'rows', [onto], names))[0];
  let f = await from(); let t = await to();
  if (!f || !t) return { ok: false, why: `no control to drag (${!!f}) or to drop on (${!!t})` };
  f = await from(); t = await to();
  const m = S.page.mouse;
  await m.move(f.x, f.y); await sleep(80);
  await m.down(); await sleep(180);
  await m.move(f.x + 4, f.y + (t.y > f.y ? 6 : -6), { steps: 4 }); await sleep(120);
  await m.move((f.x + t.x) / 2, (f.y + t.y) / 2, { steps: 10 }); await sleep(80);
  await m.move(f.x, t.y + (t.y > f.y ? 6 : -6), { steps: 12 }); await sleep(250);
  await m.move(f.x + 1, t.y + (t.y > f.y ? 7 : -7)); await sleep(200);
  await m.up();
  await sleep(600);
  return { ok: true, how: f.handle ? `pressed on "${f.name}"` : 'pressed on the paper\'s name', onto: t.name };
}
const EXPORT = /^export to a database/i;
const EXPORT_NAME = 'Export to a Database…';
/** Export to a Database… found as a person would, and pressed: a button on Papers, an item of a menu on Papers or in Study's sidebar, else Study's command of that title. */
async function openExport(S) {
  await closeMenus(S);
  let how = ''; let name = '';
  const btn = (await S.find('editor', EXPORT, 'button, [role="button"]')).find((h) => !h.disabled);
  if (btn) { await S.click(btn); how = 'a button on Papers'; name = btn.name; }
  for (const scope of how ? [] : ['editor', 'sidebar']) {
    const popups = (await S.find(scope, /./, 'button, [role="button"]')).filter((b) => !b.disabled && ACTION_MENU.test(b.name)).sort((a, b) => a.y - b.y).slice(0, 6);
    for (const b of popups) {
      await S.click(b); await sleep(350);
      const it = (await S.find('body', EXPORT, MENU_ITEMS)).find((i) => !i.disabled);
      if (it) { await S.click(it); how = `the menu "${b.name}" ${scope === 'editor' ? 'on Papers' : 'in Study\'s sidebar'}`; name = it.name; break; }
      await closeMenus(S);
    }
    if (how) break;
  }
  if (!how) {
    let title = '';
    try { title = (JSON.parse(await fs.readFile(path.join(REPO, 'ext', 'study', 'parallx-manifest.json'), 'utf8')).contributes?.commands || []).find((x) => x.id === 'study.exportToDatabase')?.title || ''; } catch { title = ''; }
    if (await S.hasCommand('study.exportToDatabase')) { S.run('study.exportToDatabase'); how = `Study's command study.exportToDatabase, titled "${title}" in its manifest (no control on Papers or in a menu)`; name = title; }
  }
  const open = await until(() => S.formOpen(), 5000, 150);
  return { how, name, open: !!open };
}
/** The Export dialog confirmed; resolves once it has closed. */
async function confirmExport(S) {
  const yes = (await S.find('dialog', /^(export|create|make|update|ok|done)\b/i, 'button')).find((h) => !h.disabled);
  if (!yes) return { ok: false, why: `no button to confirm in the dialog (${norm(await S.formText()).slice(0, 160)})` };
  await S.click(yes);
  await until(async () => !(await S.formOpen()), 20_000, 200);
  await sleep(2500);
  return { ok: true, pressed: yes.name };
}
/** Home's "Papers k of n", or null. */
async function homePapersDone(S) {
  const m = /\bpapers\s+(\d+)\s+of\s+(\d+)\b/i.exec(await pageText(S));
  return m ? { done: Number(m[1]), of: Number(m[2]) } : null;
}
/** Tabs as an older build saved them, written into the workspace's saved state with the app closed. */
async function writeOldTabs(ws, list, activeIndex) {
  const statePath = path.join(ws, '.parallx', 'workspace-state.json');
  const file = JSON.parse(await fs.readFile(statePath, 'utf8'));
  const wb = JSON.parse(file.workbench);
  const groupId = wb.editors?.groups?.[0]?.id ?? 'editor-group-1';
  const old = ([instanceId, name]) => ({ typeId: 'study', inputId: `${STUDY}:study:${instanceId}`, pinned: true, data: { inputId: `${STUDY}:study:${instanceId}`, instanceId, name, ownerToolId: STUDY } });
  wb.editors = { groups: [{ id: groupId, editors: list.map(old), activeEditorIndex: activeIndex }], activeGroupIndex: 0, activeGroupId: groupId };
  file.workbench = JSON.stringify(wb);
  await fs.writeFile(statePath, JSON.stringify(file, null, 2));
}

// ── The runs ─────────────────────────────────────────────────────────────────
const PHASES = [];
const phase = (n, title, checks, fn) => PHASES.push({ n, title, checks, fn });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}
// Checks that hold on the app as it was: kept behaviour, not new. DRAFT: empty until the first run fills it (see the header).
const KEPT = new Set(['N3']);
const PANE = '.editor-pane-container';
const PRESS = 'button, [role="button"], a[href], [role="link"]';
const FRIEDLAND = 'Friedland (2010)'; const QUOKKA = 'Quokka (2015)'; const CLARK_NEW = 'Clark (2003), LDF Curves';
const SMALL_WORDS = /^(a|an|the|and|or|of|to|in|on|at|for|by|as|with|from|into|its|et|al)$/i;

phase(1, 'Papers on a subject and a plan in the record: the list, a paper and its doors, one record with Home and Plan, a paper added, changed, removed and moved, Export to a Database…, the old views gone, the keys, a restart (A to K, O, R, T, W, X, Z)', {
  '0.1': 'ground: the app made the subject; Study\'s record holds its five papers in the syllabus\'s order, Mack\'s guide and source files and the page reached (12); Worksheets holds four problems of Mack',
  '0.2': 'ground: the plan written into Study\'s record with the app closed is the one Home shows (today\'s reading of Mack, with its tick)',
  A1: 'study.openPapers puts Papers in front, in Study\'s editor, named "Papers": every paper of the subject is a control there, in the syllabus\'s order',
  A2: 'the papers are under their sections: each section\'s title from the syllabus is written before its papers, in the syllabus\'s order',
  A3: 'each paper says where it stands: Venter (1998) done, Clark (2003) in progress, Mack (1994), Goldfarb (2010) and Brehm et al. (2007) not started',
  A4: 'a paper says when it is planned: Mack (1994) today; Brehm et al. (2007) the day its reading lies on',
  A5: 'from Home, the control named "Papers" pressed shows Papers',
  A6: 'from Home, Papers is one press away and opens on today\'s paper',
  A7: 'Papers is a place of Study\'s one tab: after Home, Papers, Plan, Papers and Papers again there is one Study tab',
  B1: 'Mack (1994) opened: its name is a heading and it has the doors Guide, Source and Problems, the same doors Home shows for it',
  B2: 'the Guide door opens the guide\'s file at the page the record says he reached (12)',
  B3: 'the Source door opens the source file',
  B4: 'the Problems door opens Worksheets on a problem of the paper, leaving Study behind',
  B5: 'Worksheets turned off: the Problems door goes from Papers at once and the others stay; turned on, it is back',
  B6: 'Brehm et al. (2007) has its Guide door; Source, Notes and Problems, with nothing behind them, are absent or say so; none is dead (a door that is there and does not say so does something when pressed)',
  W1: 'the whole exam\'s files are named on Papers (a practice exam, the flashcards file) and a practice exam pressed opens its file',
  T1: 'today\'s reading of Mack ticked on Home: Study\'s record has the tick and Papers no longer says Mack is not started (in progress or done)',
  T2: 'Goldfarb\'s reading ticked on Plan: Papers no longer says Goldfarb is not started',
  T3: 'one record: Home\'s "k of n papers" is the number of papers Papers says are done (at least one), and n the number of papers',
  C1: 'Add Paper… ("Friedland (2010)"): the record has the paper, after the others; Papers lists it',
  C2: 'a guide file attached to Friedland (2010): the record has it as the paper\'s guide; the paper has a Guide door and it opens that file',
  C3: 'its pages set to 6 from the Guide door\'s menu: the record has 6',
  C4: 'a source file attached to Venter (1998): the record has it; the paper has a Source door and it opens that file',
  C5: 'Brehm\'s notes page made: the canvas has one page more and no database more; the record has that page as the paper\'s notes; the Notes door opens it',
  C6: 'a page he already has attached as Clark\'s notes: no page is made; the record has that page; the Notes door opens it',
  C7: 'Clark (2003) renamed from its menu: the record has the same paper under the new name with its tasks, its files and its notes; Papers shows the new name and still says in progress',
  C8: 'Goldfarb (2010) removed by the keys alone: it is off Papers and marked removed in the record (or gone), its tasks not deleted; Undo brings it back where it was, with its tasks and files',
  C9: 'a paper moved up from its menu ("Move Up"): the record\'s order and the page\'s order have it one place up',
  C10: 'a paper moved down by the keys alone: the record\'s order and the page\'s order have it one place down',
  C11: 'a paper dragged with the mouse onto another: it has another place, in the record and on the page alike',
  X1: '"Export to a Database…" is found (on Papers, in a menu, or as Study\'s command of that name) and opens a dialog; while it is open and after Cancel the canvas is as it was',
  K3: 'the Export dialog keeps Tab inside it and Escape closes it',
  X2: 'Export confirmed: the canvas has the papers database, with one row for each paper of the subject and no other row; beside it only the plan\'s database, the subject having a plan',
  X3: 'Export again: no second database, each paper still one row',
  X4: 'a paper added ("Quokka (2015)"), Export again: still one database, with one row more, for that paper',
  O1: 'the old views\' commands (study.openSubject, study.openProgress, study.openUnit) are each either gone or put Papers (or Home) in Study\'s one tab: no canvas page, no second Study tab, no tab named Progress',
  O2: 'in Study\'s sidebar nothing is named Progress, and the subject\'s row pressed (where there is one) shows Papers or Home in Study\'s one tab',
  K1: 'every control on Papers has a name a screen reader reads; no label is in capitals, holds an em dash or three dots for "…"; "Add Paper…" is in its More Actions',
  K2: 'by the keys alone: Tab reaches a paper, the arrows (or Tab) another, Enter opens it; Tab then reaches its Guide door and Enter opens the file; the focus is shown at each stop',
  K4: 'a paper\'s menu is in Title Case, without an em dash or three dots, and offers to rename, to remove and to move the paper',
  R1: 'after the app is closed and opened Papers is as he left it: the record the same; the names, the order, where each stands, Friedland\'s Guide door and Brehm\'s Notes door',
  O3: 'tabs an older build saved on a subject\'s Progress and on a unit come back as one Study tab showing Papers or Home; no tab is named Progress',
  R2: 'Study turned off: its commands are gone and Papers with them; turned on: Papers opens as he left it',
  Z1: 'over the whole run the canvas gained only what he asked for (the notes page and the exported database with its rows); nothing was put in the Trash or deleted',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const B = (await S.today()).date;
  if (B !== ctx.day) throw new Error(`today is ${B} in the app and the plan was written for ${ctx.day}: run it again`);
  const seed = ctx.seed;
  const P = { planId: seed.planId, start: seed.start, exam: seed.exam, M: 8 };
  const ID = { mack: seed.paperIds[0], venter: seed.paperIds[1], clark: seed.paperIds[2], goldfarb: seed.paperIds[3], brehm: seed.paperIds[4] };
  const nameOf = (id) => (recPapersAll(ws).find((p) => p.id === id) || {}).name || '';
  const N = () => liveNames(ws);
  const says = (id) => pp(S, 'says', nameOf(id), N());
  const standing = async (id) => standingOf(await says(id));
  const standings = async (ids = recPapers(ws).map((p) => p.id)) => Object.fromEntries(await Promise.all(ids.map(async (id) => [nameOf(id), await standing(id)])));
  const pageOrder = async () => { const names = N(); const rows = await pp(S, 'rows', names, names); return names.map((n, i) => ({ n, at: rows[i] ? rows[i].order : -1 })).filter((x) => x.at > 0).sort((a, b) => a.at - b.at).map((x) => x.n); };
  const tasks = () => recTasks(ws, P.planId);
  const tasksOf = (id) => tasks().filter((t) => t.paper_id === id).map((t) => t.id);
  const studyTabs = async () => (await pp(S, 'tabs')).filter((t) => t.id.startsWith(`${STUDY}:`));
  const closeFront = async () => { await S.cmd('workbench.action.closeActiveEditor'); await sleep(400); };
  /** Leave whatever a door opened and have Papers in front again. */
  const back = async () => { const a = await pp(S, 'active'); if (a && !a.id.startsWith(STUDY)) await closeFront(); await needPapers(S); };
  let papersSeen = false;
  const papers = async () => { await needPapers(S); papersSeen = true; };
  const kToday = SEED.mackA.keys;

  // 0. The ground.
  await check(c, '0.1', async () => {
    const names = N();
    const g = filesOf(ws, ID.mack, 'guide'); const s = filesOf(ws, ID.mack, 'source');
    const problems = coreAll(ws, 'SELECT COUNT(*) AS n FROM ws_items WHERE paper = ?', [WS_PAPER])[0]?.n ?? 0;
    const ok = same(names, PAPERS.map((p) => p.name)) && g.some((f) => samePath(f.path, PAPERS[0].guide) && f.page_reached === REACHED) && s.some((f) => samePath(f.path, SOURCE.file)) && problems === PROBLEMS;
    return [ok, { papers: names, mackGuide: g.map((f) => `${f.path} (reached ${f.page_reached})`), mackSource: s.map((f) => f.path), problems }];
  });
  await check(c, '0.2', async () => {
    const shown = await openHome(S, [kToday], 12_000);
    const t = await tickOf(S, kToday);
    return [shown && !!t && !t.checked && tasks().length === Object.keys(SEED).length, { today: B, tick: t ? `${t.name} (${t.checked ? 'ticked' : 'not ticked'})` : 'none', tasksInRecord: tasks().length }];
  });
  // A page of his own, for C6: made by the canvas's own command, before anything is counted.
  let ownPage = null;
  {
    const had = new Set(canvasPages(ws).map((p) => p.id));
    await S.cmd('canvas.newPage');
    ownPage = await until(() => canvasPages(ws).find((p) => !had.has(p.id)) || null, 8000, 200);
    await sleep(600);
    if (ownPage) await closeFront();
    console.log(`   a page of his own for C6: ${ownPage ? `"${ownPage.title}" (${ownPage.id})` : 'canvas.newPage made none'}`);
  }
  const canvasStart = canvasState(ws);
  const homeDoors = await (async () => { await openHome(S, [kToday], 8000); return (await pp(S, 'doors', PAPERS[0].name, N())).map((d) => d.door).sort(); })();

  // A. Papers: reached, listed, where each stands.
  await check(c, 'A1', async () => {
    const has = await S.hasCommand('study.openPapers');
    const on = has ? await openPapers(S) : null;
    if (on) papersSeen = true;
    await S.shot('1-papers');
    const order = on ? await pageOrder() : [];
    const heads = on ? await pp(S, 'headings') : [];
    const titled = heads.some((h) => /^papers\b/i.test(h)) || (!!on && on.active.tabs.some((t) => /\bpapers\b/i.test(t)));
    return [has && !!on && same(order, PAPERS.map((p) => p.name)) && titled, { command: has, papersInFront: !!on, order, namedPapers: titled, headings: heads.slice(0, 6), tab: on ? on.active.tabs : await pp(S, 'active') }];
  });
  await check(c, 'A2', async () => {
    await papers();
    const lay = (await pp(S, 'layout', SECTIONS, N())).slice().sort((a, b) => a.at - b.at);
    const want = SECTIONS.flatMap((s, i) => [s, ...PAPERS.filter((p) => p.section === i).map((p) => p.name)]);
    return [lay.every((x) => x.at > 0) && same(lay.map((x) => x.label), want), { written: lay.map((x) => `${x.at > 0 ? '' : '(not found) '}${x.label}`), want }];
  });
  await check(c, 'A3', async () => {
    await papers();
    const got = await standings();
    const want = { [PAPERS[0].name]: 'not started', [PAPERS[1].name]: 'done', [PAPERS[2].name]: 'in progress', [PAPERS[3].name]: 'not started', [PAPERS[4].name]: 'not started' };
    return [same(got, want), { says: got, want }];
  });
  await check(c, 'A4', async () => {
    await papers();
    const mack = saysDay(await says(ID.mack), B, B, P.start);
    await openPaper(S, nameOf(ID.brehm));
    const brehm = saysDay(await says(ID.brehm), seed.dates.brehm, B, P.start);
    await openPaper(S, nameOf(ID.mack));
    const mackOpen = mack || saysDay(await says(ID.mack), B, B, P.start);
    return [!!mackOpen && !!brehm, { mackSays: mackOpen || 'no day', brehmSays: brehm || `no day (its reading is on ${seed.dates.brehm})`, brehmBlock: (await says(ID.brehm)).replace(/\s+/g, ' ').slice(0, 200) }];
  });
  await check(c, 'A5', async () => {
    await openHome(S, [kToday], 8000);
    const btn = (await S.find(PANE, /^papers\b/i, PRESS)).find((h) => !h.disabled);
    if (!btn) return [false, `no control named "Papers" on Home (${(await hm(S, 'buttons', '.', '')).map((b) => b.name.slice(0, 22)).slice(0, 16).join(' / ')})`];
    await S.click(btn);
    const on = await onPapers(S, 6000);
    if (on) papersSeen = true;
    return [!!on, { pressed: btn.name, papersInFront: !!on, active: await pp(S, 'active') }];
  });
  await check(c, 'A6', async () => {
    await openHome(S, [kToday], 8000);
    const mack = PAPERS[0].name;
    const btn = (await S.find(PANE, /^papers$/i, PRESS)).find((h) => !h.disabled);
    if (!btn) return [false, 'no Papers on Home'];
    await S.click(btn);
    const on = await onPapers(S, 6000);
    const names = N();
    const row = on ? (await pp(S, 'rows', [mack], names))[0] : null;
    const d = on ? await pp(S, 'doors', mack, names) : [];
    const head = on ? (await pp(S, 'headings')).some((h) => fold(h).includes(fold(mack))) : false;
    return [!!on && !!row && (row.marked || (head && d.length > 0)), { pressed: btn.name, papersInFront: !!on, mackMarked: !!row && row.marked, mackInAHeading: head, doors: doorWords(d) }];
  });
  await check(c, 'A7', async () => {
    await S.cmd('study.openHome'); await sleep(500);
    const a = await openPapers(S);
    S.run('study.openPlan'); await sleep(1200);
    const b = await openPapers(S);
    const b2 = await openPapers(S);
    const tabs = await studyTabs();
    return [!!a && !!b && !!b2 && tabs.length === 1, { papersEachTime: [!!a, !!b, !!b2], studyTabs: tabs.map((t) => t.label) }];
  });

  // B. A paper and its doors.
  const mack = PAPERS[0];
  await check(c, 'B1', async () => {
    await papers();
    const st = await openPaper(S, mack.name);
    await S.shot('1-paper-open');
    const words = st.doors.map((d) => d.door).sort();
    return [st.head && ['guide', 'problems', 'source'].every((w) => words.includes(w)) && same(words, homeDoors), { nameInAHeading: st.head, doors: doorWords(st.doors), foundHow: st.doors[0]?.how, homeShows: homeDoors }];
  });
  await check(c, 'B2', async () => {
    await papers();
    const r = await pressDoor(S, mack.name, 'guide');
    if (!r.door) return [false, `no Guide door on ${mack.name} (${doorWords(r.doors)})`];
    const a = await activeHolds(S, base(mack.guide));
    const pg = a ? await until(async () => { const v = await pp(S, 'pdfPage'); return v && Number(v) === REACHED ? v : null; }, 10_000, 200) : null;
    await S.shot('1-door-guide');
    return [!!a && !!pg, { door: r.door.name, opened: a ? a.tabs : await pp(S, 'active'), page: pg ?? (await pp(S, 'pdfPage')) ?? 'no Page number field', want: REACHED }];
  });
  await back().catch(() => {});
  await check(c, 'B3', async () => {
    await papers();
    const r = await pressDoor(S, mack.name, 'source');
    if (!r.door) return [false, `no Source door on ${mack.name} (${doorWords(r.doors)})`];
    const a = await activeHolds(S, base(SOURCE.file));
    return [!!a, { door: r.door.name, want: base(SOURCE.file), active: a || (await pp(S, 'active')) }];
  });
  await back().catch(() => {});
  await check(c, 'B4', async () => {
    await papers();
    const had = await pp(S, 'rating');
    const r = await pressDoor(S, mack.name, 'problems');
    if (!r.door) return [false, `no Problems door on ${mack.name} (${doorWords(r.doors)})`];
    const on = await until(async () => ((await pp(S, 'rating')) > 0 ? pp(S, 'active') : null), 40_000, 250);
    await S.shot('1-door-problems');
    return [had === 0 && !!on && !on.id.startsWith(STUDY), { door: r.door.name, problemShown: !!on, active: on || (await pp(S, 'active')) }];
  });
  await back().catch(() => {});
  await check(c, 'B5', async () => {
    await papers();
    const d0 = (await openPaper(S, mack.name)).doors;
    if (!d0.some((d) => d.door === 'problems')) return [false, `no Problems door to begin with (${doorWords(d0)})`];
    const off = await setTool(S, WS_TOOL, false);
    const gone = await until(async () => { const d = await pp(S, 'doors', mack.name, N()); return !d.some((x) => x.door === 'problems') && d.some((x) => x.door === 'guide') && d.some((x) => x.door === 'source') ? d : null; }, 6000, 150);
    const whileOff = await pp(S, 'doors', mack.name, N());
    const on = await setTool(S, WS_TOOL, true);
    const backAgain = await until(async () => (await pp(S, 'doors', mack.name, N())).some((x) => x.door === 'problems'), 15_000, 200);
    return [off === true && on === true && !!gone && !!backAgain, { whileOff: doorWords(whileOff), backWhenOn: !!backAgain }];
  });
  if ((await setTool(S, WS_TOOL, true)) !== true) console.log('   note: Worksheets could not be turned back on');
  await check(c, 'B6', async () => {
    await papers();
    const brehm = nameOf(ID.brehm);
    const st = await openPaper(S, brehm);
    const guide = doorOf(st, 'guide');
    const verdicts = {};
    for (const w of ['source', 'notes', 'problems']) {
      const d = doorOf(await openPaper(S, brehm), w);
      if (!d) { verdicts[w] = 'absent'; continue; }
      if (d.disabled) { verdicts[w] = `there, not available ("${d.name}")`; continue; }
      if (SAYS_NONE.test(d.name.replace(/^\S+\s*/, ''))) { verdicts[w] = `says so ("${d.name}")`; continue; }
      const before = await pp(S, 'stamp');
      await S.page.mouse.click(d.x, d.y);
      const did = await until(async () => (await pp(S, 'stamp')) !== before, 3000, 150);
      verdicts[w] = did ? `does something when pressed ("${d.name}")` : `DEAD ("${d.name}": pressed, nothing on screen changed)`;
      await closeMenus(S);
      if (await S.formOpen()) { await S.page.keyboard.press('Escape'); await sleep(250); }
      await back().catch(() => {});
    }
    return [!!guide && !guide.disabled && !Object.values(verdicts).some((v) => v.startsWith('DEAD')), { guide: guide ? guide.name : 'none', ...verdicts }];
  });
  await check(c, 'W1', async () => {
    await papers();
    const exam = noExt(base(EXAMS[0])); const cards = noExt(base(CARDS));
    const text = fold(await pp(S, 'text'));
    const ctl = (await S.find(PANE, new RegExp(`${esc(exam)}\\b`, 'i'))).find((h) => !h.disabled);
    if (!ctl) return [false, { examNamed: text.includes(fold(exam)), cardsNamed: text.includes(fold(cards)), control: `no control named with "${exam}" on Papers` }];
    await S.click(ctl);
    const a = await activeHolds(S, base(EXAMS[0]));
    const ok = text.includes(fold(exam)) && text.includes(fold(cards)) && !!a;
    await back().catch(() => {});
    return [ok, { examNamed: text.includes(fold(exam)), cardsNamed: text.includes(fold(cards)), pressed: ctl.name, opened: a ? a.tabs : 'not the practice exam' }];
  });

  // T. One record with Home and Plan.
  await check(c, 'T1', async () => {
    await openHome(S, [kToday], 8000);
    const t = await tickOf(S, kToday);
    if (!t) return [false, 'today\'s reading is not on Home'];
    await S.page.mouse.click(t.x, t.y);
    const rec = await until(() => (tasks().find((x) => x.id === seed.ids.mackA)?.done_at > 0 ? true : null), 5000, 150);
    await papers();
    const st = await until(async () => { const s = await standing(ID.mack); return s && s !== 'not started' ? s : null; }, 5000, 200);
    return [!!rec && !!st, { tickInRecord: !!rec, papersSays: st || (await standing(ID.mack)) || 'nothing of where it stands' }];
  });
  await check(c, 'T2', async () => {
    if (!(await openPlan(S, P.M, 8000))) return [false, 'Plan did not open (study.openPlan)'];
    const d = await showDay(S, P, seed.dates.goldfarb);
    const t = d ? await until(() => tickOf(S, SEED.goldfarb.keys), 3000, 150) : null;
    if (!t) return [false, `Goldfarb's reading is not listed on Plan under ${seed.dates.goldfarb}`];
    await S.page.mouse.click(t.x, t.y);
    const rec = await until(() => (tasks().find((x) => x.id === seed.ids.goldfarb)?.done_at > 0 ? true : null), 5000, 150);
    await papers();
    const st = await until(async () => { const s = await standing(ID.goldfarb); return s && s !== 'not started' ? s : null; }, 5000, 200);
    return [!!rec && !!st, { tickInRecord: !!rec, papersSays: st || (await standing(ID.goldfarb)) || 'nothing of where it stands' }];
  });
  await check(c, 'T3', async () => {
    await papers();
    const got = await standings();
    const done = Object.values(got).filter((s) => s === 'done').length;
    await openHome(S, [], 8000); await sleep(600);
    const home = await until(() => homePapersDone(S), 4000, 200);
    await papers();
    return [!!home && done >= 1 && home.done === done && home.of === N().length, { papersSays: got, doneOnPapers: done, homeSays: home ? `${home.done} of ${home.of} papers` : 'no "k of n papers" on Home' }];
  });

  // C. A paper added, given its files and its notes, renamed, removed, moved.
  let friedland = 0;
  await check(c, 'C1', async () => {
    await papers();
    const r = await addPaper(S, FRIEDLAND);
    if (!r.ok) return [false, r.why];
    friedland = r.paper.id;
    const all = recPapers(ws);
    const row = await until(async () => (await pp(S, 'rows', [FRIEDLAND], N()))[0], 4000, 150);
    await S.shot('1-paper-added');
    return [all[all.length - 1].id === friedland && !!row && row.control, { how: r.how, recordOrder: all.map((p) => p.name), onPapers: !!row }];
  });
  await check(c, 'C2', async () => {
    await papers();
    if (!friedland) return [false, 'no Friedland (2010) to attach to (C1)'];
    const r = await attachFile(S, FRIEDLAND, 'guide', EXTRA.guide.file);
    if (!r.ok) return [false, r.why];
    const f = await until(() => filesOf(ws, friedland, 'guide').find((x) => samePath(x.path, EXTRA.guide.file)) || null, 6000, 200);
    await papers();
    const p = f ? await pressDoor(S, FRIEDLAND, 'guide') : { door: null, doors: [] };
    const a = p.door ? await activeHolds(S, base(EXTRA.guide.file)) : null;
    await back().catch(() => {});
    return [!!f && !!a, { how: r.how, inRecord: f ? f.path : filesOf(ws, friedland, 'guide').map((x) => x.path), door: p.door ? p.door.name : `none (${doorWords(p.doors)})`, opened: !!a }];
  });
  await check(c, 'C3', async () => {
    await papers();
    if (!friedland) return [false, 'no Friedland (2010) (C1)'];
    await openPaper(S, FRIEDLAND);
    let how = '';
    {
      // In the Guide door's own menu.
      const d = doorOf(await openPaper(S, FRIEDLAND), 'guide');
      if (!d) return [false, 'no Guide door to right-click'];
      await S.page.mouse.click(d.x, d.y, { button: 'right' }); await sleep(400);
      const act = await takeItem(S, /^change page count…$/i, 'a right click on the Guide door');
      if (!act.ok) return [false, `no "Change Page Count…" in the Guide door's menu (${(act.seen || []).join(' / ')})`];
      const typed = await typeInGiven(S, 6, /pages?/i);
      if (!typed) return [false, `${act.how}: no field for the pages came up`];
      how = `${act.how}, ${typed}`;
    }
    const got = () => ({ file: (filesOf(ws, friedland, 'guide')[0] || {}).pages || 0, paper: (recPapersAll(ws).find((p) => p.id === friedland) || {}).guide_pages || 0 });
    const ok = await until(() => (got().file === 6 || got().paper === 6 ? true : null), 5000, 150);
    return [!!ok, { how, record: got() }];
  });
  await check(c, 'C4', async () => {
    await papers();
    const venter = nameOf(ID.venter);
    const r = await attachFile(S, venter, 'source', EXTRA.source.file);
    if (!r.ok) return [false, r.why];
    const f = await until(() => filesOf(ws, ID.venter, 'source').find((x) => samePath(x.path, EXTRA.source.file)) || null, 6000, 200);
    await papers();
    const p = f ? await pressDoor(S, venter, 'source') : { door: null, doors: [] };
    const a = p.door ? await activeHolds(S, base(EXTRA.source.file)) : null;
    await back().catch(() => {});
    return [!!f && !!a, { how: r.how, inRecord: f ? f.path : filesOf(ws, ID.venter, 'source').map((x) => x.path), door: p.door ? p.door.name : `none (${doorWords(p.doors)})`, opened: !!a }];
  });
  const NOTES_LEAD = /\bnotes\b/i;
  let brehmNotes = '';
  await check(c, 'C5', async () => {
    await papers();
    const brehm = nameOf(ID.brehm);
    if (notesOf(ws, ID.brehm)) return [false, `the record already holds a notes page for ${brehm}: New Subject made one (${notesOf(ws, ID.brehm)})`];
    const before = canvasState(ws);
    const act = await paperAction(S, brehm, /^(new|make|create|add)\b.*\bnotes\b/i, NOTES_LEAD);
    if (!act.ok) return [false, act.why];
    const asked = await chooseIfAsked(S, /^(new|make|create)\b/i);
    await confirmIfOpen(S, /^(create|make|add|ok|done|save)\b/i);
    brehmNotes = (await until(() => notesOf(ws, ID.brehm) || null, 8000, 200)) || '';
    await sleep(800);
    const after = canvasState(ws);
    const made = Object.keys(after.pages).filter((id) => !(id in before.pages));
    await papers();
    const p = await pressDoor(S, brehm, 'notes');
    const a = p.door && brehmNotes ? await until(async () => { const x = await pp(S, 'active'); return x && x.all.includes(brehmNotes) ? x : null; }, 8000, 150) : null;
    await S.shot('1-door-notes');
    await back().catch(() => {});
    return [made.length === 1 && after.databases === before.databases && brehmNotes === made[0] && !!a, { how: [act.how, asked && `"${asked}"`].filter(Boolean).join(', '), pagesMade: made.length, databasesMade: after.databases - before.databases, recordNotesPage: brehmNotes || 'none', door: p.door ? p.door.name : `none (${doorWords(p.doors)})`, opened: !!a }];
  });
  await check(c, 'C6', async () => {
    await papers();
    if (!ownPage) return [false, 'canvas.newPage made no page to attach'];
    const clark = nameOf(ID.clark);
    const before = canvasState(ws);
    const act = await paperAction(S, clark, /^(attach|choose|link|use|pick|select)\b.*\b(notes|page)\b|\bexisting\b/i, NOTES_LEAD);
    if (!act.ok) return [false, act.why];
    const asked = await chooseIfAsked(S, /\bexisting\b|^(attach|choose|link|use|pick|select)\b/i);
    const title = norm(ownPage.title) || 'Untitled';
    const picked = await pickInApp(S, title);
    await confirmIfOpen(S, /^(attach|add|ok|done|save|choose|select)\b/i);
    const got = (await until(() => (notesOf(ws, ID.clark) === ownPage.id ? ownPage.id : null), 6000, 200)) || notesOf(ws, ID.clark);
    const diff = canvasDiff(before, canvasState(ws));
    await papers();
    const p = await pressDoor(S, clark, 'notes');
    const a = p.door ? await until(async () => { const x = await pp(S, 'active'); return x && x.all.includes(ownPage.id) ? x : null; }, 8000, 150) : null;
    await back().catch(() => {});
    return [got === ownPage.id && diff.ok && !!a, { how: [act.how, asked && `"${asked}"`, picked].filter(Boolean).join('; '), page: `"${title}" (${ownPage.id})`, recordNotesPage: got || 'none', canvas: diff, door: p.door ? p.door.name : `none (${doorWords(p.doors)})`, opened: !!a }];
  });
  await check(c, 'C7', async () => {
    await papers();
    const old = nameOf(ID.clark);
    const was = { tasks: tasksOf(ID.clark), files: recFiles(ws).filter((f) => f.paper_id === ID.clark).length, notes: notesOf(ws, ID.clark), standing: await standing(ID.clark) };
    let how = '';
    const act = await paperAction(S, old, /^rename\b/i);
    if (act.ok) how = act.how;
    else { const row = (await pp(S, 'rows', [old], N()))[0]; if (!row) return [false, act.why]; await S.page.mouse.click(row.x, row.y); await S.page.keyboard.press('F2'); how = 'F2 on the paper'; }
    const typed = await typeInGiven(S, CLARK_NEW, /name|rename|title|paper/i);
    if (!typed) return [false, `${how}: no field to type the new name in came up${act.ok ? '' : ` (${act.why})`}`];
    const ok = await until(() => (nameOf(ID.clark) === CLARK_NEW ? true : null), 5000, 150);
    await papers();
    const row = (await pp(S, 'rows', [CLARK_NEW], N()))[0];
    const now = { tasks: tasksOf(ID.clark), files: recFiles(ws).filter((f) => f.paper_id === ID.clark).length, notes: notesOf(ws, ID.clark), standing: await standing(ID.clark) };
    return [!!ok && !!row && same(was, now) && now.standing === 'in progress' && !N().includes(old), { how: `${how}, ${typed}`, recordName: nameOf(ID.clark), onPapers: !!row, before: was, after: now }];
  });
  await check(c, 'C8', async () => {
    await papers();
    const name = nameOf(ID.goldfarb);
    const was = { order: N(), tasks: tasksOf(ID.goldfarb), files: recFiles(ws).filter((f) => f.paper_id === ID.goldfarb).length };
    let how = '';
    const m = await keyMenu(S, name);
    if (m.ok) {
      const it = await keysToItem(S, /^(remove|delete)\b/i);
      if (!it.ok) return [false, `${m.how}: the arrows did not reach an item beginning Remove or Delete (last: ${it.last})`];
      how = `${m.how}, the arrows to "${it.item}", Enter`;
    } else if (m.onRow) { await S.page.keyboard.press('Delete'); await sleep(400); how = 'Tab to the paper, Delete'; } else return [false, m.why];
    if (await S.formOpen()) {
      let yes = false;
      for (let k = 0; k < 8 && !yes; k++) { yes = /^(remove|delete|yes|ok)\b/i.test(await hm(S, 'activeName')); if (!yes) { await S.page.keyboard.press('Tab'); await sleep(50); } }
      if (!yes) return [false, `${how}: a question came up and the keys did not reach its button to remove`];
      await S.page.keyboard.press('Enter'); await sleep(400);
    }
    const gone = await until(() => (!N().includes(name) ? true : null), 5000, 150);
    const offPage = gone ? await until(async () => !(await pp(S, 'rows', [name], [...N(), name]))[0], 4000, 150) : false;
    const tasksKept = same(tasksOf(ID.goldfarb), was.tasks);
    await S.shot('1-paper-removed');
    const undo = gone ? await until(async () => (await S.find('body', /^undo\b/i, 'button, [role="button"]')).find((h) => !h.disabled) || null, 3000, 150) : null;
    if (undo) await S.click(undo);
    const backIn = undo ? await until(() => (same(N(), was.order) ? true : null), 5000, 150) : null;
    await papers().catch(() => {});
    const now = { order: N(), tasks: tasksOf(ID.goldfarb), files: recFiles(ws).filter((f) => f.paper_id === ID.goldfarb).length };
    const row = backIn ? (await pp(S, 'rows', [name], N()))[0] : null;
    return [!!gone && !!offPage && tasksKept && !!undo && !!backIn && same(was, now) && !!row, { how, removedInRecord: !!gone, offPapers: !!offPage, tasksKeptWhileRemoved: tasksKept, undoOffered: !!undo, backAsItWas: same(was, now), onPapersAgain: !!row }];
  });
  // The papers of the first section, as the record and the page order them.
  const secA = () => [ID.mack, ID.venter, ID.clark].map(nameOf);
  const orderA = async () => { const a = secA(); return { record: N().filter((n) => a.includes(n)), page: (await pageOrder()).filter((n) => a.includes(n)) }; };
  const moved = async (name, by, how) => {
    const before = await orderA();
    const r = await how();
    if (!r.ok) return [false, r.why];
    const want = before.record.indexOf(name) + by;
    const ok = await until(async () => { const o = await orderA(); return o.record.indexOf(name) === want && same(o.record, o.page) ? o : null; }, 5000, 200);
    return [!!ok, { how: r.how, before: before.record, after: await orderA() }];
  };
  await check(c, 'C9', async () => {
    await papers();
    const name = (await orderA()).record[2];
    return moved(name, -1, () => paperAction(S, name, /^move up\b/i));
  });
  await check(c, 'C10', async () => {
    await papers();
    const name = (await orderA()).record[0];
    return moved(name, 1, async () => {
      const names = N();
      const want = (await orderA()).record.indexOf(name) + 1;
      const there = () => until(async () => ((await orderA()).record.indexOf(name) === want ? true : null), 1500, 150);
      const r = await tabToPaper(S, name);
      if (!r.reached) return { ok: false, why: { paperNotReachedByTheKeys: r } };
      await S.page.keyboard.press('Alt+ArrowDown'); await sleep(300);
      if (await there()) return { ok: true, how: `${r.how} to "${r.at.name}", Alt+ArrowDown` };
      let a = (await tabToPaper(S, name)).at || {};
      for (let k = 0; k < 8 && a.paper === name; k++) {
        if (/drag|reorder|grip|handle|\bmove\b/i.test(a.name) && !a.popup) {
          await S.page.keyboard.press('Space'); await sleep(150); await S.page.keyboard.press('ArrowDown'); await sleep(150); await S.page.keyboard.press('Space'); await sleep(300);
          if (await there()) return { ok: true, how: `Tab to "${a.name}", Space, ArrowDown, Space` };
          await S.page.keyboard.press('Escape');
          break;
        }
        await S.page.keyboard.press('Tab'); await sleep(40); a = await pp(S, 'activePaper', names);
      }
      const m = await keyMenu(S, name);
      if (!m.ok) return { ok: false, why: `Alt+ArrowDown on the paper moved nothing, no handle took Space and the arrows, and ${typeof m.why === 'string' ? m.why : 'its menu was not reached by the keys'}` };
      const it = await keysToItem(S, /^move down\b/i);
      return it.ok ? { ok: true, how: `${m.how}, the arrows to "${it.item}", Enter` } : { ok: false, why: `${m.how}: the arrows did not reach "Move Down" (last: ${it.last})` };
    });
  });
  await check(c, 'C11', async () => {
    await papers();
    const before = await orderA();
    const name = before.record[2]; const onto = before.record[0];
    const r = await dragPaper(S, name, onto);
    if (!r.ok) return [false, r.why];
    const ok = await until(async () => { const o = await orderA(); return o.record.indexOf(name) !== 2 && same(o.record, o.page) ? o : null; }, 5000, 200);
    return [!!ok, { how: r.how, dragged: name, onto, before: before.record, after: await orderA() }];
  });

  // X. Export to a Database…
  const madeSince = (before) => canvasDatabases(ws).filter((d) => !before.some((b) => b.id === d.id));
  // Export makes the papers database and, for a subject with a plan, the plan's ("<Subject> Plan") beside it: the papers one is judged here, and nothing else may be made.
  const exportOf = (before) => madeSince(before).filter((d) => / Papers$/.test(String(d.title)));
  const strays = (before) => madeSince(before).filter((d) => !/ (Papers|Plan)$/.test(String(d.title)) || (/ Plan$/.test(String(d.title)) && madeSince(before).filter((x) => / Plan$/.test(String(x.title))).length > 1)).map((d) => d.title);
  const rowsRight = (db) => { const want = N().map(fold).sort(); const got = (db ? db.rows : []).map(fold).sort(); return { ok: same(got, want), rows: db ? db.rows : [], want: N() }; };
  const dbsBefore = canvasDatabases(ws);
  const canvasBeforeExport = canvasState(ws);
  let exported = null;
  await check(c, 'X1', async () => {
    await papers();
    const r = await openExport(S);
    await S.shot('1-export-dialog');
    if (!r.open) return [false, { found: r.how || 'no control, menu item or command of Study named "Export to a Database…"', dialog: false }];
    const whileOpen = canvasDiff(canvasBeforeExport, canvasState(ws));
    const inside = [];
    for (let k = 0; k < 10; k++) { await S.page.keyboard.press('Tab'); await sleep(40); inside.push(await S.page.evaluate(() => window.__ap.focusInDialog())); }
    await S.page.keyboard.press('Escape');
    const closed = await until(async () => !(await S.formOpen()), 3000, 100);
    c('K3', inside.every(Boolean) && !!closed, { tabStayedInside: inside.every(Boolean), escapeClosedIt: !!closed });
    if (!closed) { const cancel = (await S.find('dialog', /^cancel$/i, 'button'))[0]; if (cancel) await S.click(cancel); await until(async () => !(await S.formOpen()), 3000, 100); }
    // Again, and Cancel by its button.
    const again = await openExport(S);
    const cancel = again.open ? (await S.find('dialog', /^cancel$/i, 'button')).find((h) => !h.disabled) : null;
    if (cancel) await S.click(cancel);
    const shut = await until(async () => !(await S.formOpen()), 3000, 100);
    await sleep(1200);
    const after = canvasDiff(canvasBeforeExport, canvasState(ws));
    return [!!r.how && r.name === EXPORT_NAME && whileOpen.ok && !!cancel && !!shut && after.ok, { found: r.how, named: r.name, canvasWhileOpen: whileOpen, cancelButton: !!cancel, canvasAfterCancel: after }];
  });
  const doExport = async () => {
    await papers();
    const r = await openExport(S);
    if (!r.open) return { ok: false, why: 'the Export dialog did not open' };
    return confirmExport(S);
  };
  await check(c, 'X2', async () => {
    const r = await doExport();
    if (!r.ok) return [false, r.why];
    const made = await until(() => { const m = exportOf(dbsBefore); return m.length && rowsRight(m[0]).ok ? m : null; }, 20_000, 300) || exportOf(dbsBefore);
    exported = made[0] || null;
    await S.shot('1-exported');
    return [made.length === 1 && !strays(dbsBefore).length && rowsRight(exported).ok, { pressed: r.pressed, papersDatabasesMade: made.length, strays: strays(dbsBefore), title: exported?.title, ...rowsRight(exported) }];
  });
  await check(c, 'X3', async () => {
    if (!exported) return [false, 'nothing was exported (X2)'];
    const r = await doExport();
    if (!r.ok) return [false, r.why];
    await sleep(2500);
    const made = exportOf(dbsBefore);
    const db = made.find((d) => d.id === exported.id) || made[0];
    return [made.length === 1 && !strays(dbsBefore).length && rowsRight(db).ok, { papersDatabasesNow: made.length, strays: strays(dbsBefore), ...rowsRight(db) }];
  });
  await check(c, 'X4', async () => {
    if (!exported) return [false, 'nothing was exported (X2)'];
    await papers();
    const a = await addPaper(S, QUOKKA);
    if (!a.ok) return [false, a.why];
    const r = await doExport();
    if (!r.ok) return [false, r.why];
    const ok = await until(() => { const m = exportOf(dbsBefore); return m.length === 1 && rowsRight(m[0]).ok ? true : null; }, 15_000, 300);
    const made = exportOf(dbsBefore);
    return [!!ok && !strays(dbsBefore).length, { papersDatabasesNow: made.length, strays: strays(dbsBefore), ...rowsRight(made[0]) }];
  });
  const canvasAfterExport = canvasState(ws);

  // O. The old views.
  const landed = async () => {
    const a = await pp(S, 'active');
    const tabs = await pp(S, 'tabs');
    const isPapers = !!(await onPapers(S, 1500));
    const isHome = !isPapers && !!a && a.id.startsWith(STUDY) && !!(await tickOf(S, SEED.mackB.keys).catch(() => null) || (await hm(S, 'buttons', '^add (a )?task\\b', 'i')).length);
    return { papers: isPapers, home: isHome, studyTabs: tabs.filter((t) => t.id.startsWith(`${STUDY}:`)).length, progressTab: tabs.some((t) => /\bprogress\b/i.test(t.label)), active: a ? `${a.id} ${a.tabs.join(',')}` : 'none' };
  };
  const landedRight = (l) => (l.papers || l.home) && l.studyTabs === 1 && !l.progressTab;
  await check(c, 'O1', async () => {
    await papers();
    const out = {};
    let ok = true;
    for (const [id, args] of [['study.openSubject', [seed.sid]], ['study.openProgress', [seed.sid]], ['study.openUnit', [seed.sid, String(ID.mack)]]]) {
      if (!(await S.hasCommand(id))) { out[id] = 'gone'; continue; }
      await S.cmd('study.openHome'); await sleep(400);
      const pagesBefore = canvasState(ws);
      S.run(id, ...args);
      await sleep(1800);
      if ((await S.find('body', /./, '.parallx-quickpick-row')).length) { await S.page.keyboard.press('Enter'); await sleep(1200); }
      const l = await landed();
      const diff = canvasDiff(pagesBefore, canvasState(ws));
      out[id] = l.papers ? 'opens Papers' : { ...l, canvas: diff };
      if (!landedRight(l) || !diff.ok) ok = false;
      if (l.papers) papersSeen = true;
      if (await S.formOpen()) { await S.page.keyboard.press('Escape'); await sleep(200); }
    }
    return [ok && papersSeen, out];
  });
  await check(c, 'O2', async () => {
    await papers();
    const named = (await S.find('sidebar', /\bprogress\b/i)).map((h) => h.name.slice(0, 60));
    const row = (await S.find('sidebar', new RegExp(esc(SUBJECT), 'i'))).filter((h) => !h.disabled && !ACTION_MENU.test(h.name)).sort((a, b) => a.name.length - b.name.length)[0];
    if (!row) return [named.length === 0, { namedProgress: named, subjectRow: 'none in the sidebar' }];
    await S.cmd('study.openHome'); await sleep(400);
    await S.click(row); await sleep(1500);
    const l = await landed();
    return [named.length === 0 && landedRight(l), { namedProgress: named, pressed: row.name.slice(0, 60), landed: l }];
  });

  // K. Names, copy, the keys.
  await check(c, 'K1', async () => {
    await papers();
    await openPaper(S, mack.name);
    const un = await hm(S, 'unnamed');
    const caps = await hm(S, 'uppercase');
    const bad = await pp(S, 'badCopy');
    const add = await pageMenu(S);
    await closeMenus(S);
    return [un.length === 0 && caps.length === 0 && bad.length === 0 && add.includes('Add Paper…'), { unnamed: un, inCapitals: caps, emDashOrThreeDots: bad, addPaper: add }];
  });
  await check(c, 'K2', async () => {
    await papers();
    const names = N();
    const st = await hm(S, 'start');
    if (!st) return [false, 'no heading on Papers to start from'];
    await S.page.mouse.click(st.x, st.y);
    const rings = []; const stops = [];
    let a = { paper: '' };
    for (let k = 0; k < 90 && !(a.paper && a.onRow); k++) { await S.page.keyboard.press('Tab'); await sleep(35); a = await pp(S, 'activePaper', names); }
    if (!(a.paper && a.onRow)) return [false, { reachedAPaperByTab: false, lastStop: await hm(S, 'activeName') }];
    rings.push(await hm(S, 'focusRing')); stops.push(a.paper);
    const first = a.paper;
    let how = '';
    for (const key of ['ArrowDown', 'ArrowUp']) { await S.page.keyboard.press(key); await sleep(120); a = await pp(S, 'activePaper', names); if (a.paper && a.paper !== first && a.onRow) { how = key; break; } }
    if (!how) { for (let k = 0; k < 14; k++) { await S.page.keyboard.press('Tab'); await sleep(40); a = await pp(S, 'activePaper', names); if (a.paper && a.paper !== first && a.onRow) { how = 'Tab'; break; } } }
    if (!how) return [false, { reached: first, anotherPaperByArrowsOrTab: false, rows: (await pp(S, 'rows', names, names)).map((x) => (x ? x.name.slice(0, 60) : null)), focusNowOn: await hm(S, 'activeName') }];
    const second = a.paper;
    rings.push(await hm(S, 'focusRing')); stops.push(second);
    await S.page.keyboard.press('Enter'); await sleep(600);
    const opened = await until(async () => { const row = (await pp(S, 'rows', [second], names))[0]; const d = await pp(S, 'doors', second, names); return (row && row.marked) || d.length > 0 ? d : null; }, 3000, 150);
    let onDoor = false;
    for (let k = 0; k < 40 && !onDoor; k++) { a = await pp(S, 'activePaper', names); onDoor = a.door && /^(open )?(the )?guide\b/i.test(a.name) && (a.paper === second || !a.paper); if (!onDoor) { await S.page.keyboard.press('Tab'); await sleep(40); } }
    if (onDoor) { rings.push(await hm(S, 'focusRing')); stops.push(a.name); await S.page.keyboard.press('Enter'); }
    const guide = PAPERS.find((p) => p.name === second || (second === CLARK_NEW && p.name === 'Clark (2003)'));
    const file = onDoor ? await activeHolds(S, guide ? base(guide.guide) : base(EXTRA.guide.file), 8000) : null;
    await back().catch(() => {});
    return [!!opened && onDoor && !!file && rings.every(Boolean), { stops, focusShownAtEach: rings, paperToPaperBy: how, enterOpenedThePaper: !!opened, tabReachedItsGuideDoor: onDoor, enterOpenedTheFile: !!file }];
  });
  await check(c, 'K4', async () => {
    await papers();
    const name = nameOf(ID.brehm);
    await openPaper(S, name);
    const names = N();
    const btn = (await pp(S, 'buttons', name, names)).find((b) => !b.disabled && (b.popup || ACTION_MENU.test(b.name)) && !b.door);
    if (btn) await S.page.mouse.click(btn.x, btn.y); else { const row = (await pp(S, 'rows', [name], names))[0]; if (row) await S.page.mouse.click(row.x, row.y, { button: 'right' }); }
    await sleep(400);
    const items = (await S.find('body', /./, '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')).map((i) => i.name);
    await S.shot('1-paper-menu');
    await closeMenus(S);
    const strip = (s) => names.reduce((t, n) => t.split(n).join(''), s);
    const notTitle = items.filter((i) => strip(i).split(/[\s/]+/).some((w) => /^\p{Ll}/u.test(w) && w.replace(/[^\p{L}]/gu, '').length > 3 && !SMALL_WORDS.test(w)));
    const bad = items.filter((i) => /—|\.\.\./.test(i));
    const has = (re) => items.some((i) => re.test(i));
    return [items.length > 0 && notTitle.length === 0 && bad.length === 0 && has(/^rename\b/i) && has(/^(remove|delete)\b/i) && has(/^move (up|down)\b/i), { openedBy: btn ? `the button "${btn.name}"` : 'a right click on the paper', items, notInTitleCase: notTitle, emDashOrThreeDots: bad }];
  });

  // R. A restart; tabs an older build saved; Study off and on.
  const recordNow = () => ({ papers: recPapersAll(ws).map((p) => [p.id, p.name, p.section, p.removed, p.guide_pages, p.notes_page_id]), files: recFiles(ws).map((f) => [f.paper_id, f.kind, f.path, f.page_id, f.pages]), done: tasks().filter((t) => t.done_at > 0).map((t) => t.id) });
  const papersShow = async () => {
    const names = N();
    const fr = (await openPaper(S, FRIEDLAND)).doors || [];
    const br = (await openPaper(S, nameOf(ID.brehm))).doors || [];
    return { order: await pageOrder(), recordOrder: names, standing: await standings([ID.mack, ID.venter, ID.clark, ID.goldfarb, ID.brehm]), friedlandGuide: fr.some((d) => d.door === 'guide'), brehmNotes: br.some((d) => d.door === 'notes') };
  };
  const shownRight = (s) => same(s.order, s.recordOrder) && s.friedlandGuide && s.brehmNotes;
  await check(c, 'R1', async () => {
    await papers();
    const was = recordNow(); const saw = await papersShow();
    await restart(S);
    const on = await openPapers(S, 15_000);
    const now = recordNow(); const sees = on ? await papersShow() : null;
    await S.shot('1-after-restart');
    return [!!on && same(was, now) && !!sees && shownRight(sees) && same(saw, sees), { papersOpen: !!on, recordTheSame: same(was, now), before: saw, after: sees }];
  });
  await check(c, 'O3', async () => {
    await S.close();
    let seeded = '';
    try { await writeOldTabs(ws, [[`progress-${seed.sid}`, `${SUBJECT} Progress`], [`unit-${seed.sid}-gone`, `${SUBJECT} · ${PAPERS[0].name}`]], 0); } catch (e) { seeded = String((e && e.message) || e).slice(0, 160); }
    await openApp(S);
    await sleep(1500);
    const tabs = await pp(S, 'tabs');
    const st = tabs.filter((t) => t.id.startsWith(`${STUDY}:`));
    if (st.length === 1 && !st[0].active) { await S.page.evaluate((id) => { const t = Array.from(document.querySelectorAll('.editor-group .ui-tab')).find((x) => x.dataset.tabId === id); if (t) t.click(); }, st[0].id); await sleep(1200); }
    const l = await landed();
    return [!seeded && landedRight(l), { savedTabsWritten: seeded || 'yes', tabs: tabs.map((t) => t.label), landed: l }];
  });
  await check(c, 'R2', async () => {
    const was = recordNow();
    await S.setStudy(false);
    await sleep(900);
    const gone = !(await S.hasCommand('study.openPapers')) && !(await S.hasCommand('study.exportToDatabase'));
    const a = await pp(S, 'active').catch(() => null);
    await S.setStudy(true);
    await S.page.evaluate(installPlanHelpers); await S.page.evaluate(installPapersHelpers);
    const on = await openPapers(S, 15_000);
    await sleep(600);
    const sees = on ? await papersShow() : null;
    return [gone && !(a && a.id.startsWith(STUDY)) && !!on && same(was, recordNow()) && !!sees && shownRight(sees), { commandsGoneWhileOff: gone, studyEditorStillInFrontWhileOff: !!(a && a.id.startsWith(STUDY)), papersOpensWhenOn: !!on, recordTheSame: same(was, recordNow()), papers: sees }];
  });

  // Z. The canvas, over the run: only what he asked for.
  await check(c, 'Z1', async () => {
    const end = canvasState(ws);
    const untilExport = canvasDiff(canvasStart, canvasBeforeExport);
    const sinceExport = canvasDiff(canvasAfterExport, end);
    const exportMade = canvasDiff(canvasBeforeExport, canvasAfterExport);
    const ok = papersSeen && untilExport.pagesMade === (brehmNotes ? 1 : 0) && untilExport.pagesDeleted === 0 && untilExport.pagesTrashed === 0 && untilExport.databasesAfter === untilExport.databasesBefore && sinceExport.ok && exportMade.pagesDeleted === 0 && exportMade.pagesTrashed === 0 && exportMade.databasesAfter - exportMade.databasesBefore <= 2 && !strays(dbsBefore).length;
    return [ok, { papersWasOpened: papersSeen, beforeExport: untilExport, theExport: exportMade, afterExport: sinceExport }];
  });
});

phase(2, 'No subject yet: Papers empty, New Subject… on Study\'s record and no canvas page (N)', {
  '0.3': 'ground: the workspace has no subject and Study\'s record no paper; the command study.newSubject is there',
  N1: 'with no subject, study.openPapers shows Papers saying so in words, with a button named "New Subject…"',
  N2: 'that button opens the New Subject sheet; the syllabus chosen, the scripted model\'s reading fills it with the five papers',
  N3: 'Create writes Study\'s record: one subject named from the syllabus, its five papers in the syllabus\'s order with their sections, each paper\'s guide file, and Mack\'s source file',
  N4: 'New Subject made no canvas page and no database (the canvas counted before and after)',
  N5: 'Papers then lists the five papers under their sections, each not started, and Mack (1994) has its Guide and Source doors and no Notes door that leads anywhere',
  N6: 'after the app is closed and opened Papers lists them still, and the canvas is still as it was',
}, async (S, c) => {
  const ws = S.workspace;
  await check(c, '0.3', async () => {
    const has = await S.hasCommand('study.newSubject');
    return [has && recSubjects(ws).length === 0 && recPapersAll(ws).length === 0, { command: has, subjects: recSubjects(ws).length, papers: recPapersAll(ws).length }];
  });
  const canvasBefore = canvasState(ws);
  let offered = null;
  await check(c, 'N1', async () => {
    const has = await S.hasCommand('study.openPapers');
    if (has) { S.run('study.openPapers'); await sleep(1500); }
    const a = await pp(S, 'active');
    const text = has ? await pp(S, 'text') : '';
    offered = has ? (await S.find(PANE, /^new subject/i, PRESS)).find((h) => !h.disabled) || null : null;
    await S.shot('2-papers-empty');
    const saysSo = /\b(no|none|nothing|empty|yet|add|new)\b/i.test(text.replace(/new subject…?/gi, ' '));
    return [has && !!a && a.id.startsWith(STUDY) && saysSo && !!offered && offered.name === 'New Subject…', { command: has, studyInFront: !!a && a.id.startsWith(STUDY), saysSo, button: offered ? offered.name : 'none', page: text.replace(/\s+/g, ' ').slice(0, 200) }];
  });
  let read = false; let made = '';
  try {
    await makeSubject(S, { open: offered ? async () => { await S.click(offered); } : null, onRead: (ok) => { read = ok; } });
  } catch (err) { made = String((err && err.message) || err).split('\n')[0].slice(0, 240); }
  await S.shot('2-after-create');
  c('N2', !!offered && read, { openedFromPapers: !!offered, papersReadFromTheSyllabus: read, ...(made ? { stopped: made } : {}) });
  await check(c, 'N3', async () => {
    if (made) return [false, made];
    const subs = recSubjects(ws); const papers = recPapers(ws); const files = recFiles(ws);
    const order = same(papers.map((p) => p.name), PAPERS.map((p) => p.name));
    const sections = papers.map((p) => p.section);
    const sectionsRight = papers.every((p, i) => fold(p.section).includes(fold(SECTIONS[PAPERS[i].section])));
    const guides = PAPERS.map((p, i) => !!papers[i] && files.some((f) => f.paper_id === papers[i].id && f.kind === 'guide' && samePath(f.path, p.guide)));
    const source = !!papers[0] && files.some((f) => f.paper_id === papers[0].id && f.kind === 'source' && samePath(f.path, SOURCE.file));
    return [subs.length === 1 && fold(subs[0].name) === fold(SUBJECT) && order && sectionsRight && guides.every(Boolean) && source, { subjects: subs.map((s) => s.name), papers: papers.map((p) => p.name), sections, guidePlaced: guides, mackSource: source }];
  });
  await check(c, 'N4', async () => {
    if (made) return [false, made];
    await sleep(1500);
    const diff = canvasDiff(canvasBefore, canvasState(ws));
    return [diff.ok, diff];
  });
  const shows = async () => {
    const on = await openPapers(S, 12_000);
    if (!on) return null;
    const names = liveNames(ws);
    const lay = (await pp(S, 'layout', SECTIONS, names)).slice().sort((a, b) => a.at - b.at);
    const want = SECTIONS.flatMap((s, i) => [s, ...PAPERS.filter((p) => p.section === i).map((p) => p.name)]);
    const standing = []; for (const n of names) standing.push(standingOf(await pp(S, 'says', n, names)));
    const st = await openPaper(S, PAPERS[0].name);
    const notes = doorOf(st, 'notes');
    return { layout: lay.every((x) => x.at > 0) && same(lay.map((x) => x.label), want), written: lay.map((x) => x.label), standing, doors: st.doors.map((d) => d.name), guide: !!doorOf(st, 'guide'), source: !!doorOf(st, 'source'), notesLeadsNowhere: !notes || notes.disabled || SAYS_NONE.test(notes.name.replace(/^\S+\s*/, '')) };
  };
  const right = (s) => !!s && s.layout && s.standing.length === PAPERS.length && s.standing.every((x) => x === 'not started') && s.guide && s.source && s.notesLeadsNowhere;
  await check(c, 'N5', async () => {
    if (made) return [false, made];
    const s = await shows();
    await S.shot('2-papers-after-create');
    return [right(s), s || 'Papers did not open with the five papers'];
  });
  await check(c, 'N6', async () => {
    if (made) return [false, made];
    await restart(S);
    const s = await shows();
    const diff = canvasDiff(canvasBefore, canvasState(ws));
    return [right(s) && diff.ok, { papers: s || 'Papers did not open with the five papers', canvas: diff }];
  });
});

// ── The workspace run 1 starts from: made by the app, once ──────────────────
const BASE_WORKSPACE = path.join(OUT, 'runs', 'workspace');
let baseMade = null;
async function baseOf() {
  if (baseMade) { if (baseMade.failed) throw new Error(baseMade.failed); return baseMade; }
  const b = (baseMade = { snapshot: '', failed: '' });
  const fixtures = await makeFixtures();
  const S = makeSession(await newRoot('base', fixtures, BASE_WORKSPACE), ZONE);
  try {
    await S.open();
    const ws = S.workspace;
    must(await until(() => coreAll(ws, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'ws_items'")[0]?.n === 1, 30_000, 250), 'Worksheets\' table of problems in the workspace file');
    await sleep(1200);
    await S.close();
    seedProblems(ws, PROBLEMS);
    await S.open();
    await makeSubject(S);
    console.log(`[probe] the base workspace was made by the app (zone ${ZONE}, today ${(await S.today()).date}): the subject "${SUBJECT}" from the syllabus, its papers in Study's record: ${recPapers(ws).map((p) => p.name).join(', ')}; ${PROBLEMS} problems of Mack in Worksheets`);
    await sleep(2000);
  } catch (err) {
    b.failed = `the base workspace: ${String((err && err.message) || err).split('\n')[0].slice(0, 280)}`;
    if (S.page) await S.shot('base-stopped');
    console.log(`[probe] ${b.failed}`);
  } finally {
    await S.close();
  }
  if (b.failed) throw new Error(b.failed);
  b.snapshot = path.join(OUT, 'runs', 'snapshot');
  await fs.rm(b.snapshot, { recursive: true, force: true });
  await fs.cp(BASE_WORKSPACE, b.snapshot, { recursive: true });
  await fs.rename(BASE_WORKSPACE, path.join(OUT, 'runs', 'base', 'workspace-after')).catch(() => {});
  return b;
}

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  console.log(`[probe] zone ${ZONE}: today is ${todayIn(ZONE)}, a ${WEEKDAY_LONG[wdIndex(todayIn(ZONE))]}`);
  for (const p of PHASES) {
    if (ONLY && !ONLY.has(p.n)) continue;
    console.log(`\n── ${p.n}. ${p.title}`);
    const tp = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, p.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = '';
    try {
      const ctx = { day: todayIn(ZONE), seed: null };
      let root;
      if (p.n === 1) {
        const b = await baseOf();
        root = await newRoot(`run-${p.n}`, b.snapshot, BASE_WORKSPACE);
        ctx.seed = seedPlan(root.workspace, ctx.day);
      } else {
        // Run 2 starts from the files alone: no subject.
        root = await newRoot(`run-${p.n}`, await makeFixtures(), BASE_WORKSPACE);
      }
      S = makeSession(root, ZONE);
      await openApp(S);
      await p.fn(S, c, ctx);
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
  console.log(`[probe] the ground: ${ground.filter((r) => r.ok).length} of ${ground.length} ok; kept from the app as it was (${[...KEPT].join(' ') || 'none'}): ${kept.filter((r) => r.ok).length} of ${kept.length} ok; the new behaviour: ${fresh.filter((r) => r.ok).length} of ${fresh.length} ok`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
