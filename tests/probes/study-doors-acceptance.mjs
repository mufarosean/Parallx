// @acceptance: a paper's doors into the other tools, each through a contribution point: on Papers (and on Home's paper of today) every tool that holds work of a paper shows a door named for that tool's work, with the tool's own figure; a door opens that paper's material in its tool (Flashcards: that paper's cards only; Worksheets: a new quiz on that paper, and a quiz saved to that paper resumed from it); a quiz saved to one paper shows under that paper only; a paper's recipes show on its Recipes door; "Tie to…" ties a tool's group to a paper by the keys, and the tie stays after a restart; a tool turned off takes its doors at once and brings them back when on; a Flashcards task on Home has Start, which opens that paper's cards; every door is reached and named by the keys
// Written from the request alone, before the build (piece 4 of the Study
// rebuild), by a verifier that builds none of it. The builder does not edit
// this file: a check that is wrong is reported, not changed.
//
// The request (docs/MASTER_LIST.md, the Study rebuild, "Build it all. No
// stops.", piece 4 of six): "Doors: `figure`, `saved` and more kinds of work
// on the progress provider seam; a quiz on one paper and a Recipes provider
// in Worksheets; Flashcards opening a paper's cards." And from the second
// drawing: "The doors still to build, each through a contribution point: a
// quiz saved to one paper, a paper's recipes, a paper tied to its cards."
// His words: "If a quiz is for a specific paper, not several, it should be
// tied to that paper." "Study at its core is a harness. It takes information
// that already exists and maps it to the plan." "The system should not fight
// the user." Piece 1's record: "A flashcards task shows no Start until piece
// 4, because Flashcards cannot yet open a paper's cards."
//
// The design as agreed with the caller (read, not yet built): a door on a
// paper is any progress provider with a group tied to that paper (Study's
// st_paper_ties, filled by matching and by a "Tie to…" menu); the tile is
// named by the provider's displayName, so Study names no tool; it shows the
// tool's own figure (an optional figure(groups), "12 due") and, where the
// tool has them, saved items (saved(groups): id, label, done), such as a
// quiz saved to one paper that can be resumed; new kinds of work 'saved',
// 'new', 'items'. Worksheets: a quiz belongs to one paper, offered as saved
// or new from that paper; a second provider "Recipes" grouped by the
// recipe's paper. Flashcards: a paper's cards opened from its door over its
// own tag or deck view; Study never calls a Flashcards command by name. A
// door shows only while its provider is registered.
//
// What a person must find when the piece is done (PARALLX_PROBE_ONLY is not
// used: one run, with restarts in it):
//
//   D1  On Papers, Mack's doors include one for each tool that holds Mack's
//       work, named for that work: "Problems" (Worksheets), "Cards" or
//       "Flashcards", "Recipes"; each with the tool's figure, a number that
//       counts Mack's items (problems 4; cards 4 in all, 2 due, 1 new or 3
//       due and new; recipes 2, or 3 problems that have one). A paper with
//       none of a tool's work has no door for it. Home's paper of today
//       (Mack) shows the same tool doors.
//   D2  A door opens that paper's material in its tool: Cards opens
//       Flashcards on Mack's cards only (the card shown first is Mack's,
//       where the deck's whole queue would show another's first); "New Quiz"
//       on Mack (or, failing a control of that name, the Problems door)
//       opens a Worksheets quiz of Mack's four problems and no other.
//   D3  That quiz, moved on to its second problem and named "Chain Ladder
//       Drill", is listed under Mack on Papers (a control, or an item of a
//       menu behind one of Mack's doors); it is under no other paper; a quiz
//       of problems from two papers ("Mixed Review") is not under Mack;
//       pressed, it resumes at problem 2 of 4; all of it again after a
//       restart.
//   D4  Mack's Recipes door shows Mack's two recipes by name ("MSE
//       Calculation", "Variance of Reserves"), on Papers or in what it opens,
//       and not Clark's ("LDF Curve Fit").
//   D5  "Tie to…", reached and worked by the keys alone, ties Flashcards'
//       group "Valuation Basics" (a tag that names no paper) to Goldfarb
//       (2010): Study's record holds the tie (st_paper_ties), Goldfarb then
//       has a Cards door counting those 2 cards, it opens those cards only,
//       and all of it is there after a restart.
//   D6  Flashcards turned off: Mack's Cards door goes at once, on the Papers
//       already open, while Problems and Recipes stay; on again, it comes
//       back. Worksheets off: Problems, Recipes and the saved quiz go, Cards
//       stays; on again, they come back. No restart.
//   D7  Home: the task "Cards of Mack (1994)" (a Flashcards task) has Start;
//       Start, pressed by the keys, opens Flashcards on Mack's cards only.
//   D8  Keys: from Mack's control on Papers, Tab reaches each of Mack's doors
//       (Guide, Source, Problems, Cards, Recipes) and the saved quiz, each
//       named beginning with its word (the quiz by its name), the focus shown
//       on each.
//   D9  Study's bundled code names no Flashcards or Worksheets command beyond
//       the two it named before this piece (flashcards.addCards,
//       worksheet.newCoverageQuizzes), and neither tool's id.
//    0  is not in the request: the ground the other checks stand on. Its
//       checks pass before the build and must go on passing.
//
// How it runs. A scripted model stands in for the owner's to read the
// syllabus in New Subject (the plumbing only). Planner is turned off;
// Flashcards and Worksheets are turned on. The zone is America/Chicago. A
// run across local midnight reads another today than the plan was written
// for: run it again.
//
//   A base workspace made by the app: the fixtures of
//   study-papers-record-acceptance (the syllabus of five papers in three
//   sections, the Rising Fellow folder); with the app closed, Worksheets'
//   problems written into the table Worksheets made (four of Mack, paper
//   mack1994, three of them naming a recipe in their sheet: "Mack 1994 - MSE
//   Calculation" twice, "Mack 1994 - Variance of Reserves" once; three of
//   Clark, paper clark, one naming "Clark - LDF Curve Fit"), which
//   Worksheets reads when it starts; and Flashcards' cards written into the
//   tables Flashcards made, in one deck "Exam 7 Cards": four tagged "Mack
//   (1994)" (two due yesterday, one new, one due in ten days), two tagged
//   "Clark" (one due three days ago), two tagged "Valuation Basics" (one due
//   four days ago) and one with no tag due five days ago. Then New Subject…
//   from the syllabus with the folder, through the sheet, as a person does.
//   Copied, and with the app closed: a plan in Study's record (as the Papers
//   probe writes it) whose today holds "Read Mack (1994), pages 1 to 15" and
//   "Cards of Mack (1994)" (kind cards, 20 minutes), and a saved Worksheets
//   quiz "Mixed Review" of one Mack and one Clark problem, open at its
//   second.
//
//   node scripts/build.mjs && node scripts/bundle-study.mjs && xvfb-run -a node tests/probes/study-doors-acceptance.mjs [outDir]
//
// Where a result is read from. Never from what the probe typed alone. What
// Papers and Home show from the page (the words a person sees, the
// controls' spoken names, the focus); what opened from the page in front
// (Flashcards' card on screen, Worksheets' quiz bar "<name> · k of n" and
// its row of problems, each titled with the problem's title); the tie from
// Study's record (<workspace>/.parallx/extensions/study/data.db,
// st_paper_ties: any row holding the group's name and Goldfarb's paper id);
// the seed from the workspace's file and Flashcards' file.
//
// Fixed words (the builder keeps them). From the request: "Tie to…" (a
// control or menu item beginning "Tie"), "Recipes", "Start". From the
// drawing: "New Quiz" (a control beginning so; if there is none, the
// Problems door is taken for a new quiz, so only D3 depends on the quiz
// being saved to the paper). A door's spoken name begins with its word:
// Guide, Source, Notes, Problems, Cards or Flashcards, Recipes, Quizzes.
// "…" is the one character U+2026.
//
// How the request is read where it leaves room (told to the builder):
//   - "labelled by tool": by the provider's displayName, as the design says;
//     so Flashcards' door may be "Cards" (its provider's name today) or
//     "Flashcards". A door is never named for Study's own idea of the tool
//   - "the tool's figure": any figure on the door holding a number that
//     counts the paper's items of that tool; its words are the tool's
//   - "a saved quiz resumes": pressed from the paper, the quiz opens at the
//     problem it was left on, not at the first
//   - "Tie to…": wherever it is offered on Papers (a group's control, its
//     menu, or the paper's), as long as Tab reaches it and the choice is
//     made by arrows, typing and Enter; either the group or the paper may be
//     chosen first. The tie is read in st_paper_ties as the design names it
//   - "turn a tool off": through the app's tool switch (the enablement
//     service Settings uses); the Papers view already open must change by
//     itself within a few seconds
//   - "Flashcards: that paper's cards only": what Flashcards shows first
//     (or all it lists, in a list) is Mack's cards and no other card. The
//     probe does not rate cards, so the data stays as seeded
//
// Not checked here: the look (visual-consistency-probe and
// keyboard-audit-probe read it; this probe takes screenshots in dark and
// light); touch; the Whole exam group and coverage quizzes; a recipe opened
// as a recipe page (no such page exists: what the Recipes door opens is the
// tool's); a quiz finished ("done") shown as such; a tie removed or moved; a
// real model; his own Exam 7 workspace (only his machine can show it).
//
// Obsolete by this piece (found by reading, not run): none. The Papers probe
// (study-papers-record-acceptance.mjs) says "Not checked here: ...
// Flashcards, Recipes and Quizzes doors (the next piece)" and holds nothing
// this piece changes; studyProgress.test.ts "the providers as they are now"
// guards the seam this piece widens and should keep passing;
// flashcardsProgress.test.ts and worksheetProgressProvider.test.ts test the
// providers' groups and words, which stay. Piece 1's "A flashcards task
// shows no Start" was a decision recorded in the master list, not a check.
//
// On the app as it was: run 2026-12-07 (America/Chicago 2026-12-06) by the
// verifier on dev at 2305e5ca, before any of piece 4 was built, built with
// npm run build and scripts/bundle-study.mjs: 28 checks, 8 ok, 20 FAIL. The
// ground (0.1 to 0.4) held, so the seeding stands as written; 0.4 shows the
// card checks can fail: Flashcards' own Study over every card shows the
// loose card first. Four checks hold already and are KEPT, not new:
//   D1.1  Mack's Problems door already shows "0 of 4" (Study's own figure
//         from Worksheets' counts); the piece must keep a figure counting 4
//   D1.4  Venter, with no tool's work, already has no tool door (a guard)
//   D2.2  Mack's Problems door already starts a Worksheets quiz of Mack's
//         four problems (openWork 'problems'); no control "New Quiz" exists,
//         so the probe took that door. What is new about the quiz is D3
//   D9    Study already names no Flashcards or Worksheets command beyond
//         flashcards.addCards and worksheet.newCoverageQuizzes (a guard)
// Every check of the new behaviour failed, each for the reason it names:
// no Cards or Recipes door on Papers or Home (D1.2, D1.3, D1.5), so none to
// press, take away or bring back (D2.1, D4.1, D5.2, D6.1 to D6.4, D8.1);
// the quiz, named and at its problem 2 in Worksheets, listed under no
// paper (D3.1 to D3.4); no control beginning "Tie" on Papers and no table
// st_paper_ties (D5.1, D5.3); no Start on Home's line "Cards of Mack
// (1994)" (D7.1, D7.2). Z failed because no check of the new behaviour
// passed AND because of page errors that are not of this piece: during D3.1
// (Next Problem in a Worksheets quiz, then Rename… in its Quizzes list) the
// app throws
// '[scene] "worksheet.sheet.rating" is registered twice under worksheet'
// (and .note, .star, .mark, .noteToggle, .more) on the app as it is. Z holds
// the build to no page errors over the whole run, so that Worksheets fault
// has to be found and fixed for Z to pass; it is reported, not excused.
// Run time about 2 minutes.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-doors-acceptance'));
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
// ── Papers, read as a person and a screen reader would ──────────────────────
function installPapersHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const ROW = 'button, [role="button"], a[href], [role="link"], [role="tab"], [role="option"], [role="treeitem"], [role="radio"], [role="row"], [role="listitem"], li, summary, [tabindex]';
  const REAL = 'button, [role="button"], a[href], [role="link"], [role="tab"], [role="option"], [role="treeitem"], [role="radio"], summary';
  const BTN = 'button, [role="button"], a[href], [role="link"], [role="tab"]';
  const HEAD = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
  const DOOR = /^(?:open )?(?:the )?(guide|source|notes|problems|flashcards|cards|recipes|quizzes)\b/i;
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
  const btnOf = (n) => ({ name: accName(n), text: norm(n.textContent), popup: !!n.getAttribute('aria-haspopup'), disabled: !!n.disabled || n.getAttribute('aria-disabled') === 'true', door: (DOOR.exec(accName(n)) || [])[1] ? DOOR.exec(accName(n))[1].toLowerCase() : '', ...centre(n) });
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
      for (const nm of names) {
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
    rating: () => Array.from(document.querySelectorAll('[role="radiogroup"][aria-label="Rate this problem"] [role="radio"]')).filter(shown).length,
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
  // The two tools whose doors this probe reads, on.
  for (const id of ['parallx.worksheet', 'parallx-community.flashcards']) { const t = await set(id, true); if (t !== true) throw new Error(`${id} could not be turned on: ${t}`); }
  await waitStudy(page);
  await page.evaluate(installPageHelpers);
  await page.evaluate(installDoorHelpers);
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

// ── The plan of run 1, written into Study's record with the app closed ──────
const PLAN = 'Spring Block';
const RULE = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
const PHASE_NAMES = ['First Pass', 'Problem Drill'];
const read = (i, a, b) => ({ kind: 'read', paper: i, title: `Read ${PAPERS[i].name}, pages ${a} to ${b}`, from: a, to: b, minutes: 60, keys: ['read', fold(PAPERS[i].authors), `pages${a}to${b}`] });
const notes = (i) => ({ kind: 'notes', paper: i, title: `Notes on ${PAPERS[i].name}`, from: 0, to: 0, minutes: 30, keys: ['noteson', fold(PAPERS[i].authors)] });
async function openApp(S) { await S.open(); }
async function restart(S) { await S.close(); await openApp(S); }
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

// ── This probe's own seed ───────────────────────────────────────────────────
const FC_TOOL = 'parallx-community.flashcards';
const MACK = PAPERS[0].name; const VENTER = PAPERS[1].name; const CLARK = PAPERS[2].name; const GOLDFARB = PAPERS[3].name; const BREHM = PAPERS[4].name;
const ALL_NAMES = PAPERS.map((p) => p.name);
const QUIZ_NAME = 'Chain Ladder Drill';
const MIXED = 'Mixed Review';
const TIE_GROUP = 'Valuation Basics';
const MACK_RECIPES = ['MSE Calculation', 'Variance of Reserves'];
const CLARK_RECIPE = 'LDF Curve Fit';
const CARD_TASK = `Cards of ${MACK}`;
const CARDS_SEED = [
  { k: 'L1', front: 'Loose card one: what is a loss development factor?', tags: '', state: 'review', due: -5, rating: 3 },
  { k: 'V1', front: 'Valuation card one: what is free cash flow to equity?', tags: TIE_GROUP, state: 'review', due: -4, rating: 3 },
  { k: 'V2', front: 'Valuation card two: what is abnormal earnings valuation?', tags: TIE_GROUP, state: 'new' },
  { k: 'C1', front: 'Clark card one: what curve does Clark fit?', tags: 'Clark', state: 'review', due: -3, rating: 2 },
  { k: 'C2', front: 'Clark card two: what is the scale parameter?', tags: 'Clark', state: 'new' },
  { k: 'M1', front: 'Mack card one: what does Mack 1994 estimate?', tags: MACK, state: 'review', due: -1, rating: 3 },
  { k: 'M2', front: 'Mack card two: which assumption is about variance?', tags: MACK, state: 'review', due: -1, rating: 4 },
  { k: 'M3', front: 'Mack card three: how is the mean squared error split?', tags: MACK, state: 'new' },
  { k: 'M4', front: 'Mack card four: what is parameter risk?', tags: MACK, state: 'review', due: 10, rating: 2 },
];
const fronts = (pred) => CARDS_SEED.filter(pred).map((c) => c.front);
const MACK_FRONTS = fronts((c) => c.tags === MACK);
const TIE_FRONTS = fronts((c) => c.tags === TIE_GROUP);
/** Mack's counts a figure may give: 4 in all, 2 due, 1 new, 3 due and new. */
const MACK_CARD_NUMS = [4, 2, 1, 3];

function fcFile(ws) {
  const a = path.join(ws, '.parallx', 'extensions', 'flashcards', 'data.db');
  if (existsSync(a)) return a;
  const b = path.join(ws, '.parallx', 'extensions', FC_TOOL, 'data.db');
  return existsSync(b) ? b : '';
}
function fcAll(ws, sql, params = []) {
  const f = fcFile(ws);
  if (!f) return null;
  const d = new DatabaseSync(f, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return null; } finally { d.close(); }
}
/** Flashcards' cards, written into the tables Flashcards made, with the app closed. */
function seedCards(ws) {
  const d = new DatabaseSync(fcFile(ws));
  try {
    const now = Date.now();
    const deck = Number(d.prepare('INSERT INTO fc_decks (name, description, created_at) VALUES (?, ?, ?)').run('Exam 7 Cards', '', now - 30 * DAY_MS).lastInsertRowid);
    const card = d.prepare('INSERT INTO fc_cards (deck_id, front, back, tags, created_at, state, ease, interval_days, due_at, reps) VALUES (?, ?, ?, ?, ?, ?, 2.5, ?, ?, ?)');
    const review = d.prepare("INSERT INTO fc_reviews (card_id, reviewed_at, rating, interval_before, interval_after, ease_before, ease_after, state_before, state_after) VALUES (?, ?, ?, 1, 3, 2.5, 2.5, 'learning', 'review')");
    CARDS_SEED.forEach((c, i) => {
      const isReview = c.state === 'review';
      const id = Number(card.run(deck, c.front, `Answer to ${c.k}.`, c.tags, now - (20 - i) * DAY_MS, c.state, isReview ? 3 : 0, isReview ? now + c.due * DAY_MS : 0, isReview ? 2 : 0).lastInsertRowid);
      if (isReview) review.run(id, now + (c.due - 3) * DAY_MS, c.rating);
    });
  } finally { d.close(); }
}
/** Worksheets' problems, written into the table Worksheets made, with the app closed: a recipe named in the sheet as a workbook names it. */
function seedProblems2(ws) {
  const d = new DatabaseSync(coreFile(ws));
  const sheet = (title, recipe) => {
    const cells = { 0: { 0: { v: title } }, 2: { 1: { v: 'Given the following information:' } }, 4: { 1: { v: 'Accident Year' }, 2: { v: 'Reported' } }, 5: { 1: { v: 2021 }, 2: { v: 1200 } }, 7: { 1: { v: 'Question: estimate the ultimate loss.' } } };
    if (recipe) { cells[12] = { 1: { v: 'Recipe' } }; cells[13] = { 1: { v: recipe } }; }
    return JSON.stringify({ id: 'wb', sheetOrder: ['s1'], appVersion: '0.1', sheets: { s1: { id: 's1', name: 'Sheet1', rowCount: 40, columnCount: 12, cellData: cells } } });
  };
  const list = [
    ['RF Mack 1994 - 1', 'mack1994', `Mack 1994 - ${MACK_RECIPES[0]}`],
    ['RF Mack 1994 - 2', 'mack1994', `Mack 1994 - ${MACK_RECIPES[0]}`],
    ['RF Mack 1994 - 3', 'mack1994', `Mack 1994 - ${MACK_RECIPES[1]}`],
    ['RF Mack 1994 - 4', 'mack1994', ''],
    ['RF Clark - 1', 'clark', `Clark - ${CLARK_RECIPE}`],
    ['RF Clark - 2', 'clark', ''],
    ['RF Clark - 3', 'clark', ''],
  ];
  try {
    const ins = d.prepare("INSERT INTO ws_items (title, question_md, created_at, sheet_json, paper, source, kind, quadrant, sheet_name, source_label) VALUES (?, '', ?, ?, ?, 'rf', 'quant', 1, ?, 'Probe workbook')");
    list.forEach(([title, paper, recipe], i) => ins.run(title, Date.now() - (40 + i) * DAY_MS, sheet(title, recipe), paper, title));
  } finally { d.close(); }
}
const wsItems = (ws) => coreAll(ws, 'SELECT id, title, paper, recipe, recipe_paper FROM ws_items ORDER BY id');
/** A saved quiz of two papers' problems, open at its second, written with the app closed. */
function seedMixedQuiz(ws) {
  const items = wsItems(ws);
  const m = items.find((r) => r.paper === 'mack1994'); const c = items.find((r) => r.paper === 'clark');
  const d = new DatabaseSync(coreFile(ws));
  try {
    const t = Date.now() - 2 * DAY_MS;
    d.prepare("INSERT INTO ws_quiz_session (id, name, item_ids, position, skipped, marked, started_at, touched_at, finished_at) VALUES ('probe-mixed', ?, ?, 1, '[]', '[]', ?, ?, NULL)").run(MIXED, JSON.stringify([Number(m.id), Number(c.id)]), t, t);
  } finally { d.close(); }
}
const quizRows = (ws) => coreAll(ws, 'SELECT * FROM ws_quiz_session ORDER BY started_at');

/** The plan, as the Papers probe writes it, with today's reading of Mack and a Flashcards task. */
const SEED2 = {
  venterRead: { at: -3, done: true, ...read(1, 1, 7) },
  mackRead: { at: 'B', ...read(0, 1, 15) },
  mackCards: { at: 'B', kind: 'cards', paper: 0, title: CARD_TASK, from: 0, to: 0, minutes: 20 },
  clarkRead: { at: 'B+1', ...read(2, 1, 9) },
};
function seedPlan2(ws, B) {
  const W = mondayOf(B);
  const start = addDays(W, -7); const exam = addDays(W, 46);
  const d = new DatabaseSync(studyFile(ws));
  try {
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
    const ins = d.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'study', 0, ?, ?)");
    let ord = 0;
    for (const t of Object.values(SEED2)) {
      const date = t.at === 'B' ? B : t.at === 'B+1' ? addDays(B, 1) : addDays(B, t.at);
      ins.run(planId, date, pid(t.paper), t.kind, t.title, t.from, t.to, t.minutes, t.done ? t.minutes : null, t.done ? now - DAY_MS : 0, t.done ? date : '', ++ord, p1, now);
    }
    return { planId, paperIds: Object.fromEntries(PAPERS.map((p, i) => [p.name, pid(i)])) };
  } finally { d.close(); }
}

// ── The page, read for this probe ───────────────────────────────────────────
function installDoorHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const scope = () => { const part = document.querySelector('[data-part-id="workbench.parts.editor"]') || document.body; return Array.from(part.querySelectorAll('.editor-pane-container')).find(shown) || part; };
  const accName = (n) => {
    const by = n.getAttribute('aria-labelledby');
    if (by) { const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')); if (t) return t; }
    const al = norm(n.getAttribute('aria-label')); if (al) return al;
    if (norm(n.textContent)) return norm(n.textContent);
    return norm(n.getAttribute('title'));
  };
  const PRESSABLE = 'button, [role="button"], a[href], [role="link"], [role="menuitem"], [role="option"], [role="treeitem"], [role="tab"], [role="listitem"][tabindex], [tabindex="0"]';
  const centre = (n) => { let r = n.getBoundingClientRect(); if (r.bottom < 0 || r.top > window.innerHeight || r.top < 60) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); } return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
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
  const rowTextOf = (n, titles) => { for (let a = n; a && a !== document.body; a = a.parentElement) { const t = norm(a.textContent); const hits = titles.filter((x) => t.includes(x)); if (hits.length === 1) return t; if (hits.length > 1) return ''; } return ''; };
  window.__dd = {
    /** The words of the pane in front. */
    text: () => seen(scope()),
    /** Every pressable control of the pane in front whose name or words hold `label`. */
    controls(label) {
      const f = fold(label);
      return Array.from(scope().querySelectorAll(PRESSABLE)).filter((n) => shown(n) && !n.closest('.ui-tab, .editor-ribbon, .parallx-breadcrumb')).map((n) => ({ name: accName(n), text: norm(n.textContent), title: norm(n.getAttribute('title')), popup: !!n.getAttribute('aria-haspopup'), ...centre(n) })).filter((c) => fold(`${c.name} ${c.text} ${c.title}`).includes(f));
    },
    /** Every button of the pane in front whose name begins with a door's word. */
    doors(source, flags) {
      const re = new RegExp(source, flags);
      return Array.from(scope().querySelectorAll('button, [role="button"], a[href], [role="link"]')).filter((n) => shown(n) && !n.closest('.ui-tab, .editor-ribbon, .parallx-breadcrumb') && re.test(accName(n))).map((n) => ({ name: accName(n), text: norm(n.textContent), popup: !!n.getAttribute('aria-haspopup'), ...centre(n) }));
    },
    /** Where the focus is: its spoken name, whether in the pane in front, whether a focus ring shows, the line of the task it is in. */
    focus(titles = []) {
      let a = document.activeElement;
      const ad = a && a.getAttribute && a.getAttribute('aria-activedescendant');
      if (ad && document.getElementById(ad)) a = document.getElementById(ad);
      if (!a || a === document.body) return { name: '', inPane: false, ring: false, row: '' };
      const cs = getComputedStyle(a);
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
      return { name: accName(a), inPane: scope().contains(a), ring: !!ring, row: titles.length ? rowTextOf(a, titles) : '', popup: !!a.getAttribute('aria-haspopup'), tag: a.tagName };
    },
    /** A Start control on the line of a task (and not another's). */
    startFor(title, others) {
      return Array.from(scope().querySelectorAll('button, [role="button"]')).filter((n) => shown(n) && /^start\b/i.test(accName(n))).map((n) => ({ name: accName(n), row: rowTextOf(n, [title, ...others]), ...centre(n) })).filter((s) => s.name.includes(title) || s.row.includes(title));
    },
    /** Whatever picker is open: a menu, the app's quick pick, or a dialog; its items and the one the keys are on. */
    picker() {
      const menu = Array.from(document.querySelectorAll('[role="menu"], [role="listbox"]')).filter(shown).pop();
      const qp = Array.from(document.querySelectorAll('.parallx-quickpick')).filter(shown).pop();
      const dlg = Array.from(document.querySelectorAll('[role="dialog"]')).filter(shown).pop();
      const root = qp || menu || dlg;
      if (!root) return null;
      const items = Array.from(root.querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="option"], .parallx-quickpick-row, [role="radio"], [role="checkbox"], button, li')).filter(shown).map((n) => accName(n)).filter(Boolean);
      let a = document.activeElement;
      const ad = a && a.getAttribute && a.getAttribute('aria-activedescendant');
      const act = (ad && document.getElementById(ad)) || root.querySelector('[aria-selected="true"], .parallx-quickpick-row--active, .active, [data-active="true"]') || a;
      const field = Array.from(root.querySelectorAll('input[type="text"], input[type="search"], input:not([type])')).find(shown);
      return { kind: qp ? 'quickpick' : menu ? 'menu' : 'dialog', items: [...new Set(items)].slice(0, 40), active: act ? accName(act) : '', field: !!field, fieldFocused: !!field && document.activeElement === field };
    },
    /** Worksheets' quiz in front: its bar ("<name> · k of n") and its problems, each titled with the problem's title. */
    quiz() {
      const g = Array.from(document.querySelectorAll('[role="group"][aria-label="Problems in this quiz"]')).find(shown);
      if (!g) return null;
      const bar = g.parentElement ? norm(g.parentElement.textContent) : '';
      const titles = Array.from(g.querySelectorAll('button')).map((b) => norm(b.getAttribute('title')).replace(/:.*$/, ''));
      const current = Array.from(g.querySelectorAll('button')).findIndex((b) => b.getAttribute('aria-current') === 'step') + 1;
      const pos = /([^·]+?)\s*·\s*(\d+) of (\d+)/.exec(bar);
      return { bar: bar.slice(0, 160), name: pos ? norm(pos[1]) : '', at: pos ? Number(pos[2]) : 0, of: pos ? Number(pos[3]) : 0, titles, current };
    },
  };
  return true;
}

// ── Steps ───────────────────────────────────────────────────────────────────
const dd = (S, fn, ...args) => S.page.evaluate(({ fn, args }) => window.__dd[fn](...args), { fn, args });
/** Door words: a door's spoken name begins with one. */
const DOOR_RE = /^(?:open )?(?:the )?(guide|source|notes|problems|flashcards|cards|recipes|quizzes)\b/i;
// A task's own controls ("Cards of Mack (1994)", "Read …, pages 1 to 15") are not doors.
const A_TASK_NAME = (name) => String(name || '').includes(CARD_TASK) || /\bpages \d+ to \d+\b/i.test(String(name || ''));
const doorWord = (name) => { if (A_TASK_NAME(name)) return ''; const m = DOOR_RE.exec(name || ''); if (!m) return ''; const w = m[1].toLowerCase(); return w === 'flashcards' ? 'cards' : w; };
const numsIn = (s) => (String(s || '').match(/\d+/g) || []).map(Number);
/** A paper's doors on Papers, opened: [{ word, name, text, popup, x, y }]. */
async function doorsOf(S, paper) {
  await needPapers(S);
  const st = await openPaper(S, paper);
  return (st.doors || []).map((d) => ({ ...d, word: doorWord(d.name) })).filter((d) => d.word);
}
const doorList = (ds) => (ds.length ? ds.map((d) => `"${d.name}"`).join(', ') : 'none');
/** The door of a word, with the numbers of its figure (in its name or words, after its word). */
const doorFor = (ds, word) => { const d = ds.find((x) => x.word === word); return d ? { ...d, nums: numsIn(`${d.name.replace(DOOR_RE, '')} ${String(d.text || '').replace(/^\s*\S+/, '')}`) } : null; };
/** Tab from where the focus is until `pred(focus)`, at most `max` presses; the focus then, or null. */
async function tabTo(S, pred, { max = 120, titles = [], seen = null } = {}) {
  for (let i = 0; i < max; i++) {
    await S.page.keyboard.press('Tab');
    await sleep(40);
    const f = await dd(S, 'focus', titles);
    if (seen) seen.push(f);
    if (pred(f)) return f;
  }
  return null;
}
/** Focus put on a paper's own control on Papers by the mouse, as a person starts. */
async function focusPaperRow(S, paper) {
  await needPapers(S);
  const st = await openPaper(S, paper);
  if (st.row) await S.page.mouse.click(st.row.x, st.row.y);
  await sleep(300);
  return !!st.row;
}
/** Flashcards' cards on screen: which of the seeded fronts the page in front shows. */
async function cardsOnScreen(S, ms = 8000) {
  const t = await until(async () => { const x = await dd(S, 'text'); return CARDS_SEED.some((c) => x.includes(c.front)) ? x : null; }, ms, 200);
  const text = t || await dd(S, 'text');
  return { shown: CARDS_SEED.filter((c) => text.includes(c.front)).map((c) => c.k), text: text.slice(0, 200) };
}
const onlyOf = (shown, keys) => shown.length > 0 && shown.every((k) => keys.includes(k));
const keysOf = (tag) => CARDS_SEED.filter((c) => c.tags === tag).map((c) => c.k);
/** The open picker answered by the keys with whichever target it lists: arrows to the item and Enter, or typing and Enter. */
async function answerByKeys(S, targets, how) {
  for (let step = 0; step < 3; step++) {
    const p = await until(() => dd(S, 'picker'), 2500, 150);
    if (!p) return how.length ? true : false;
    const target = targets.find((t) => p.items.some((i) => fold(i).includes(fold(t))) && !how.some((h) => h.includes(t))) || (p.field ? targets.find((t) => !how.some((h) => h.includes(t))) : null);
    if (!target) { how.push(`a ${p.kind} without ${targets.join(' or ')}: ${p.items.slice(0, 12).join(' / ')}`); await S.page.keyboard.press('Escape'); return false; }
    if (p.field) {
      if (!p.fieldFocused) { for (let i = 0; i < 12 && !(await dd(S, 'picker'))?.fieldFocused; i++) await S.page.keyboard.press('Tab'); }
      await S.page.keyboard.type(target);
      await sleep(600);
      await S.page.keyboard.press('Enter');
      how.push(`typed "${target}" and Enter in a ${p.kind}`);
    } else {
      let ok = false;
      for (let i = 0; i < 40; i++) {
        const now = await dd(S, 'picker');
        if (now && fold(now.active).includes(fold(target))) { ok = true; break; }
        if (!now) break;
        await S.page.keyboard.press(p.kind === 'dialog' ? 'Tab' : 'ArrowDown');
        await sleep(60);
      }
      if (!ok) { how.push(`the keys did not reach "${target}" in a ${p.kind}`); await S.page.keyboard.press('Escape'); return false; }
      await S.page.keyboard.press(p.kind === 'dialog' ? 'Space' : 'Enter');
      how.push(`arrows to "${target}" and ${p.kind === 'dialog' ? 'Space' : 'Enter'} in a ${p.kind}`);
      if (p.kind === 'dialog') {
        const b = await tabTo(S, (f) => /^(tie|ok|done|save|apply|confirm)\b/i.test(f.name), { max: 20 });
        if (b) { await S.page.keyboard.press('Enter'); how.push(`then "${b.name}"`); }
      }
    }
    await sleep(700);
  }
  return true;
}
/** "Tie to…" found by Tab on Papers (Goldfarb open) and worked by the keys: what happened, step by step. */
async function tieByKeys(S) {
  const how = [];
  await focusPaperRow(S, GOLDFARB);
  const f = await tabTo(S, (x) => x.inPane && (/^tie\b/i.test(x.name) || fold(x.name).includes(fold(TIE_GROUP)) || x.name === `More Actions for ${GOLDFARB}`), { max: 160 });
  if (!f) return { ok: false, how: ['Tab reached no control beginning "Tie", none naming the group and no More Actions of the paper on Papers'] };
  how.push(`Tab to "${f.name}"`);
  if (!/^tie\b/i.test(f.name)) {
    // The group's control: its own menu, or the menu of the right-click key.
    await S.page.keyboard.press(f.popup ? 'Enter' : 'Shift+F10');
    await sleep(500);
    const p = await dd(S, 'picker');
    if (!p || !p.items.some((i) => /^tie\b/i.test(i))) { await S.page.keyboard.press('Escape'); return { ok: false, how: [...how, `its menu has no "Tie…": ${p ? p.items.slice(0, 10).join(' / ') : 'no menu'}`] }; }
    for (let i = 0; i < 30; i++) { const now = await dd(S, 'picker'); if (now && /^tie\b/i.test(now.active)) break; await S.page.keyboard.press('ArrowDown'); await sleep(60); }
    how.push('its menu, arrows to "Tie…"');
  }
  await S.page.keyboard.press('Enter');
  await sleep(600);
  const ok = await answerByKeys(S, [GOLDFARB, TIE_GROUP], how);
  return { ok, how };
}
/** Study's record: the ties of a group to a paper (any row naming the group and holding the paper's id). */
function tieRows(ws, paperId) {
  const rows = studyAll(ws, 'SELECT * FROM st_paper_ties') || null;
  if (!rows) return { table: false, rows: [] };
  return { table: true, rows: rows.filter((r) => Object.values(r).some((v) => fold(v).includes(fold(TIE_GROUP))) && Object.values(r).some((v) => Number(v) === paperId)) };
}
/** A saved item of a paper: a control naming it while that paper is open (in its blocks, else on the page), or an item of a menu behind one of its doors. */
async function savedOn(S, paper, label, { blockOnly = false } = {}) {
  await needPapers(S);
  await closeMenus(S);
  const st = await openPaper(S, paper);
  if (!st.row) return { found: false, how: 'the paper is not on Papers' };
  const inBlock = (await pp(S, 'buttons', paper, liveNames(S.workspace))).find((b) => fold(b.name).includes(fold(label)));
  if (inBlock) return { found: true, how: `"${inBlock.name}" in the paper's block`, x: inBlock.x, y: inBlock.y, kind: 'control' };
  if (!blockOnly) {
    const onPage = (await dd(S, 'controls', label)).filter((c) => !fold(c.name).includes(fold(paper)) || fold(label).includes(fold(paper)));
    if (onPage.length) return { found: true, how: `"${onPage[0].name}" on Papers`, x: onPage[0].x, y: onPage[0].y, kind: 'control' };
  }
  for (const d of (st.doors || []).filter((x) => x.popup)) {
    await S.page.mouse.click(d.x, d.y);
    await sleep(500);
    const items = await S.find('body', /./, MENU_ITEMS);
    const hit = items.find((i) => fold(i.name).includes(fold(label)));
    if (hit) return { found: true, how: `"${hit.name}" in the menu of "${d.name}"`, x: hit.x, y: hit.y, kind: 'menu', door: d };
    await closeMenus(S);
  }
  return { found: false, how: `no control and no door's menu names "${label}"` };
}
/** Worksheets' quiz in front, once its bar shows. */
const quizInFront = (S, ms = 10000) => until(async () => { const q = await dd(S, 'quiz'); return q && q.of > 0 ? q : null; }, ms, 200);
/** A new quiz on a paper from Papers: "New Quiz" (a control or a door's menu item), else the Problems door. */
async function newQuizOn(S, paper) {
  await needPapers(S);
  await closeMenus(S);
  const st = await openPaper(S, paper);
  let route = '';
  const btn = (await pp(S, 'buttons', paper, liveNames(S.workspace))).find((b) => /^new quiz\b/i.test(b.name)) || (await dd(S, 'controls', 'New Quiz')).find((c) => /^new quiz\b/i.test(c.name));
  if (btn) { await S.page.mouse.click(btn.x, btn.y); route = `"${btn.name}"`; }
  if (!route) {
    for (const d of (st.doors || []).filter((x) => x.popup)) {
      await S.page.mouse.click(d.x, d.y);
      await sleep(500);
      const hit = (await S.find('body', /^new quiz\b/i, MENU_ITEMS))[0];
      if (hit) { await S.click(hit); route = `"${hit.name}" in the menu of "${d.name}"`; break; }
      await closeMenus(S);
    }
  }
  if (!route) {
    const p = doorFor((st.doors || []).map((d) => ({ ...d, word: doorWord(d.name) })), 'problems');
    if (!p) return { route: 'no New Quiz and no Problems door on the paper', quiz: null, named: false };
    await S.page.mouse.click(p.x, p.y);
    route = `the Problems door "${p.name}" (no control named New Quiz)`;
  }
  await sleep(900);
  // A name asked for: given.
  let named = false;
  const pk = await dd(S, 'picker');
  if (pk && pk.field) {
    if (!pk.fieldFocused) await S.page.keyboard.press('Tab');
    await S.page.keyboard.press('Control+A');
    await S.page.keyboard.type(QUIZ_NAME);
    await S.page.keyboard.press('Enter');
    named = true;
    await sleep(900);
  }
  let quiz = await quizInFront(S, 5000);
  if (!quiz) {
    // A builder in front with the paper's problems: started.
    const start = (await dd(S, 'controls', 'Start')).find((c) => /^start\b/i.test(c.name));
    if (start) { await S.page.mouse.click(start.x, start.y); route += `, then "${start.name}"`; quiz = await quizInFront(S, 8000); }
  }
  return { route, quiz, named };
}
/** The quiz in front renamed in Worksheets' own Quizzes list (its row's More menu, Rename…). */
async function renameQuiz(S, from, to) {
  S.run('worksheet.quizzes');
  await sleep(1500);
  const more = (await dd(S, 'controls', `More actions for ${from}`))[0];
  if (!more) return 'no "More actions for" the quiz in Worksheets\' Quizzes';
  await S.page.mouse.click(more.x, more.y);
  await sleep(400);
  const r = await takeItem(S, /^rename/i, 'Rename');
  if (!r.ok) return `no Rename… in its menu: ${JSON.stringify(r.seen)}`;
  await sleep(300);
  await S.page.keyboard.press('Control+A');
  await S.page.keyboard.insertText(to);
  await S.page.keyboard.press('Enter');
  await sleep(800);
  return 'renamed';
}
async function setAppearance(S, m) {
  await S.cmd('settings.openAppearance');
  await sleep(800);
  await S.page.evaluate((m) => Array.from(document.querySelectorAll(`[data-px-id="appearance.mode.${m}"]`)).find((e) => e.getClientRects().length)?.click(), m);
  await sleep(800);
  await S.page.keyboard.press('Escape');
  await sleep(300);
}

// ── The run ─────────────────────────────────────────────────────────────────
const CHECKS = {
  '0.1': 'ground: the app made the subject (five papers in Study\'s record); Worksheets holds four problems of Mack and three of Clark and read their recipes from the sheets (three of Mack, one of Clark); Flashcards holds the nine cards',
  '0.2': 'ground: the tools report through the progress seam today: Flashcards a group "Mack (1994)" of 4 cards, Worksheets a group "Mack (1994)" of 4 problems',
  '0.4': 'ground: Flashcards\' own Study over all its cards shows first the card due longest (the loose one), so a door that opened the whole deck would show a card that is not Mack\'s',
  '0.3': 'ground: Papers shows the five papers, and Mack opened shows its Guide door (as piece 3 left it)',
  'D1.1': 'Mack on Papers: a door named "Problems…" whose figure counts Mack\'s 4 problems',
  'D1.2': 'Mack on Papers: a door named "Cards…" or "Flashcards…" (Flashcards\' work), whose figure counts Mack\'s cards (4 in all, 2 due, 1 new or 3 due and new), not the deck\'s 9',
  'D1.3': 'Mack on Papers: a door named "Recipes…" whose figure counts Mack\'s recipes (2, or 3 problems with one)',
  'D1.4': 'a paper with none of a tool\'s work (Venter) has no Problems, Cards or Recipes door',
  'D1.5': 'Home\'s paper of today (Mack) shows the same tool doors as Papers: Problems, Cards (or Flashcards) and Recipes',
  'D2.1': 'Mack\'s Cards door, reached by Tab and pressed with Enter, opens Flashcards on Mack\'s cards only (the card shown is Mack\'s; the deck\'s own queue would show another\'s first)',
  'D2.2': 'a new quiz on Mack from its paper on Papers ("New Quiz", or the Problems door) opens a Worksheets quiz of Mack\'s four problems and no other',
  'D3.1': 'that quiz, moved to its problem 2 and named "Chain Ladder Drill", is listed under Mack on Papers',
  'D3.2': 'it is listed under no other paper, and the quiz of two papers ("Mixed Review") is not listed under Mack',
  'D3.3': 'pressed from Mack, it resumes in Worksheets at problem 2 of 4',
  'D3.4': 'after a restart it is still listed under Mack only and still resumes at problem 2 of 4',
  'D4.1': 'Mack\'s Recipes door, pressed, shows Mack\'s two recipes by name (on Papers or in what it opens), and Mack\'s door does not name Clark\'s recipe',
  'D5.1': '"Tie to…", reached by Tab and worked by the keys alone, ties the group "Valuation Basics" to Goldfarb (2010): the tie is in Study\'s record (st_paper_ties) and Goldfarb shows a Cards door counting its 2 cards',
  'D5.2': 'Goldfarb\'s Cards door opens Flashcards on the Valuation Basics cards only',
  'D5.3': 'after a restart the tie is still in the record and Goldfarb still shows its Cards door',
  'D6.1': 'Flashcards turned off: Mack\'s Cards door goes from the Papers already open within 5 s, with no restart; Problems and Recipes stay',
  'D6.2': 'Flashcards turned on again: the Cards door comes back, with its figure, on the same Papers',
  'D6.3': 'Worksheets turned off: Mack\'s Problems and Recipes doors and the saved quiz go within 5 s; the Cards door stays',
  'D6.4': 'Worksheets turned on again: Problems, Recipes and the saved quiz come back',
  'D7.1': 'Home: the Flashcards task "Cards of Mack (1994)" has a Start control on its line',
  'D7.2': 'that Start, reached by Tab and pressed with Enter, opens Flashcards on Mack\'s cards only',
  'D8.1': 'keys: from Mack\'s control on Papers, Tab reaches Mack\'s Guide, Source, Problems, Cards (or Flashcards) and Recipes doors and the saved quiz, each named beginning with its word (the quiz by its name), with the focus shown on each',
  'D9': 'Study\'s bundled code names no Flashcards or Worksheets command beyond flashcards.addCards and worksheet.newCoverageQuizzes, and neither tool\'s id',
};
// Checks that hold on the app as it was: ground, or behaviour that is not new. Filled from the first run (see the header).
const KEPT = new Set(['D1.1', 'D1.4', 'D2.2', 'D9']);
async function check(c, id, fn) {
  const errs = pageErrors.length;
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
  if (pageErrors.length > errs) console.log(`       (page errors during ${id}: ${[...new Set(pageErrors.slice(errs))].map((e) => e.slice(0, 90)).join(' | ')})`);
}

const BASE_WORKSPACE = path.join(OUT, 'runs', 'workspace');
async function makeBase() {
  const fixtures = await makeFixtures();
  const S = makeSession(await newRoot('base', fixtures, BASE_WORKSPACE), ZONE);
  try {
    await S.open();
    const ws = S.workspace;
    must(await until(() => coreAll(ws, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'ws_items'")[0]?.n === 1, 30_000, 250), 'Worksheets\' table of problems in the workspace file');
    must(await until(() => (fcAll(ws, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'fc_cards'") || [])[0]?.n === 1, 30_000, 250), 'Flashcards\' table of cards in its file');
    await sleep(1200);
    await S.close();
    seedProblems2(ws);
    seedCards(ws);
    await S.open();
    await makeSubject(S);
    await until(() => wsItems(ws).filter((r) => r.recipe).length >= 4, 15_000, 300);
    await sleep(2000);
  } finally {
    await S.close();
  }
  const snap = path.join(OUT, 'runs', 'snapshot');
  await fs.rm(snap, { recursive: true, force: true });
  await fs.cp(BASE_WORKSPACE, snap, { recursive: true });
  await fs.rename(BASE_WORKSPACE, path.join(OUT, 'runs', 'base', 'workspace-after')).catch(() => {});
  return snap;
}

async function run(S, c, ctx) {
  const ws = S.workspace;
  const ids = ctx.seed.paperIds;
  const names = () => liveNames(ws);

  await check(c, '0.1', async () => {
    const papers = liveNames(ws); const items = wsItems(ws); const cards = fcAll(ws, 'SELECT COUNT(*) AS n FROM fc_cards')?.[0]?.n ?? -1;
    const mack = items.filter((r) => r.paper === 'mack1994'); const clark = items.filter((r) => r.paper === 'clark');
    const rec = { mack: mack.filter((r) => r.recipe).map((r) => `${r.recipe}/${r.recipe_paper}`), clark: clark.filter((r) => r.recipe).map((r) => `${r.recipe}/${r.recipe_paper}`) };
    const ok = same(papers, ALL_NAMES) && mack.length === 4 && clark.length === 3 && rec.mack.length === 3 && rec.clark.length === 1 && cards === CARDS_SEED.length;
    return [ok, { papers, mack: mack.length, clark: clark.length, recipes: rec, cards }];
  });
  await check(c, '0.2', async () => {
    const got = await S.page.evaluate(async () => {
      const reg = await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('progress.getRegistry');
      const out = {};
      for (const p of reg.list()) out[p.id] = (await p.groups()).map((g) => `${g.label}:${g.total}`);
      return out;
    });
    const fc = Object.entries(got).find(([id]) => /flashcards/i.test(id)); const wsp = Object.entries(got).find(([id]) => /worksheet/i.test(id) && (got[id] || []).some((g) => /mack/i.test(g)));
    return [!!fc && fc[1].includes(`${MACK}:4`) && !!wsp && wsp[1].includes(`${MACK}:4`), got];
  });
  await check(c, '0.3', async () => {
    const shown = await openPapers(S, 10000);
    if (!shown) return [false, 'Papers did not show the five papers'];
    const ds = await doorsOf(S, MACK);
    await S.shot('papers-mack-before-anything');
    return [!!doorFor(ds, 'guide'), doorList(ds)];
  });

  await check(c, '0.4', async () => {
    S.run('flashcards.study');
    const got = await cardsOnScreen(S);
    await S.shot('flashcards-own-study-all');
    return [same(got.shown, ['L1']), got.shown];
  });

  // D1: the doors and their figures.
  let mackDoors = await doorsOf(S, MACK).catch(() => []);
  await S.shot('papers-mack-doors-dark');
  await check(c, 'D1.1', async () => { const d = doorFor(mackDoors, 'problems'); return [!!d && d.nums.includes(4), d ? { door: d.name, words: d.text, nums: d.nums } : doorList(mackDoors)]; });
  await check(c, 'D1.2', async () => { const d = doorFor(mackDoors, 'cards'); return [!!d && d.nums.some((n) => MACK_CARD_NUMS.includes(n)) && !d.nums.includes(9), d ? { door: d.name, words: d.text, nums: d.nums } : doorList(mackDoors)]; });
  await check(c, 'D1.3', async () => { const d = doorFor(mackDoors, 'recipes'); return [!!d && d.nums.some((n) => n === 2 || n === 3), d ? { door: d.name, words: d.text, nums: d.nums } : doorList(mackDoors)]; });
  await check(c, 'D1.4', async () => { const ds = await doorsOf(S, VENTER); const bad = ds.filter((d) => ['problems', 'cards', 'recipes'].includes(d.word)); return [bad.length === 0, doorList(ds)]; });
  await check(c, 'D1.5', async () => {
    S.run('study.openHome');
    await sleep(1500);
    const ds = await until(async () => { const x = (await dd(S, 'doors', DOOR_RE.source, 'i')).map((d) => ({ ...d, word: doorWord(d.name) })); return x.length ? x : null; }, 6000, 200) || [];
    await S.shot('home-doors');
    const words = new Set(ds.map((d) => d.word));
    return [['problems', 'cards', 'recipes'].every((w) => words.has(w)), doorList(ds.filter((d) => d.word))];
  });

  // D2.1: the Cards door by the keys.
  await check(c, 'D2.1', async () => {
    await focusPaperRow(S, MACK);
    const f = await tabTo(S, (x) => x.inPane && doorWord(x.name) === 'cards', { max: 80 });
    if (!f) return [false, 'Tab reached no door named Cards or Flashcards'];
    await S.page.keyboard.press('Enter');
    const got = await cardsOnScreen(S);
    await S.shot('cards-door-opened');
    return [onlyOf(got.shown, keysOf(MACK)), { door: f.name, shown: got.shown }];
  });

  // D2.2 and D3: a quiz on Mack.
  let quizMade = null;
  await check(c, 'D2.2', async () => {
    quizMade = await newQuizOn(S, MACK);
    const q = quizMade.quiz;
    await S.shot('new-quiz-on-mack');
    const ok = !!q && q.of === 4 && q.titles.length === 4 && q.titles.every((t) => /^RF Mack 1994 - \d$/.test(t));
    return [ok, { route: quizMade.route, quiz: q }];
  });
  let saved = null;
  await check(c, 'D3.1', async () => {
    if (!quizMade || !quizMade.quiz) return [false, 'no quiz was opened on Mack'];
    const next = (await dd(S, 'controls', 'Next Problem'))[0];
    if (!next) return [false, 'no Next Problem in the quiz'];
    await S.page.mouse.click(next.x, next.y);
    const at2 = await until(async () => { const q = await dd(S, 'quiz'); return q && q.at === 2 ? q : null; }, 6000, 200);
    if (!at2) return [false, `the quiz did not move to problem 2: ${JSON.stringify(await dd(S, 'quiz'))}`];
    if (!quizMade.named || at2.name !== QUIZ_NAME) {
      const r = await renameQuiz(S, at2.name, QUIZ_NAME);
      if (r !== 'renamed') return [false, `naming the quiz: ${r}`];
    }
    const row = await until(() => quizRows(ws).find((q) => q.name === QUIZ_NAME), 5000, 200);
    if (!row) return [false, `Worksheets holds no quiz named "${QUIZ_NAME}": ${JSON.stringify(quizRows(ws).map((q) => q.name))}`];
    S.run('study.openPapers');
    await sleep(900);
    saved = await savedOn(S, MACK, QUIZ_NAME);
    await S.shot('papers-mack-saved-quiz');
    return [saved.found, saved.how];
  });
  await check(c, 'D3.2', async () => {
    if (!saved || !saved.found) return [false, 'not listed under Mack, so nothing to compare'];
    const elsewhere = [];
    for (const p of [VENTER, CLARK, GOLDFARB, BREHM]) { const s = await savedOn(S, p, QUIZ_NAME); if (s.found) elsewhere.push(`${p}: ${s.how}`); }
    const mixed = await savedOn(S, MACK, MIXED, { blockOnly: true });
    return [elsewhere.length === 0 && !mixed.found, { elsewhere, mixedUnderMack: mixed.found ? mixed.how : 'no' }];
  });
  const resume = async () => {
    const s = await savedOn(S, MACK, QUIZ_NAME);
    if (!s.found) return [false, `not listed under Mack: ${s.how}`];
    await S.page.mouse.click(s.x, s.y);
    const q = await quizInFront(S, 8000);
    return [!!q && q.name === QUIZ_NAME && q.at === 2 && q.of === 4, { pressed: s.how, quiz: q }];
  };
  await check(c, 'D3.3', resume);

  // D4: recipes.
  await check(c, 'D4.1', async () => {
    const ds = await doorsOf(S, MACK);
    const d = doorFor(ds, 'recipes');
    if (!d) return [false, `no Recipes door: ${doorList(ds)}`];
    const before = await pp(S, 'says', MACK, names());
    await S.page.mouse.click(d.x, d.y);
    await sleep(1500);
    const menu = (await S.find('body', /./, MENU_ITEMS)).map((i) => i.name).join(' · ');
    const after = `${await dd(S, 'text')} · ${menu} · ${await pp(S, 'says', MACK, names()).catch(() => '')}`;
    await S.shot('recipes-door-opened');
    await closeMenus(S);
    const all = `${before} · ${after}`;
    const named = MACK_RECIPES.filter((r) => after.includes(r));
    const clarkOnMack = `${before} · ${menu}`.includes(CLARK_RECIPE);
    return [named.length === MACK_RECIPES.length && !clarkOnMack, { door: d.name, named, clarkOnMack, text: after.slice(0, 300), seenBefore: all.length }];
  });

  // D5: Tie to… by the keys.
  let tie = null;
  await check(c, 'D5.1', async () => {
    tie = await tieByKeys(S);
    await sleep(800);
    const rec = tieRows(ws, ids[GOLDFARB]);
    const ds = await doorsOf(S, GOLDFARB);
    const d = doorFor(ds, 'cards');
    await S.shot('goldfarb-after-tie');
    return [tie.ok && rec.rows.length > 0 && !!d && d.nums.includes(2), { how: tie.how, record: rec.table ? rec.rows : 'no table st_paper_ties', doors: doorList(ds) }];
  });
  await check(c, 'D5.2', async () => {
    const ds = await doorsOf(S, GOLDFARB);
    const d = doorFor(ds, 'cards');
    if (!d) return [false, `no Cards door on Goldfarb: ${doorList(ds)}`];
    await S.page.mouse.click(d.x, d.y);
    const got = await cardsOnScreen(S);
    return [onlyOf(got.shown, keysOf(TIE_GROUP)), { door: d.name, shown: got.shown }];
  });

  // D6: a tool off and on, on the Papers already open.
  const doorsNow = async (paper) => (await pp(S, 'doors', paper, names())).map((d) => ({ ...d, word: doorWord(d.name) })).filter((d) => d.word);
  const waitDoors = (paper, test, ms) => until(async () => { const ds = await doorsNow(paper); return test(ds) ? ds : null; }, ms, 200);
  await check(c, 'D6.1', async () => {
    await doorsOf(S, MACK);
    if (!doorFor(await doorsNow(MACK), 'cards')) return [false, `no Cards door to begin with: ${doorList(await doorsNow(MACK))}`];
    const r = await setTool(S, FC_TOOL, false);
    if (r !== true) return [false, `Flashcards could not be turned off: ${r}`];
    const ds = await waitDoors(MACK, (x) => !doorFor(x, 'cards'), 5000);
    await S.shot('papers-flashcards-off');
    const now = ds || await doorsNow(MACK);
    return [!!ds && !!doorFor(now, 'problems') && !!doorFor(now, 'recipes'), doorList(now)];
  });
  await check(c, 'D6.2', async () => {
    const r = await setTool(S, FC_TOOL, true);
    if (r !== true) return [false, `Flashcards could not be turned on: ${r}`];
    const ds = await waitDoors(MACK, (x) => { const d = doorFor(x, 'cards'); return !!d && d.nums.length > 0; }, 15000);
    return [!!ds, doorList(ds || await doorsNow(MACK))];
  });
  await check(c, 'D6.3', async () => {
    await doorsOf(S, MACK);
    const before = await doorsNow(MACK);
    if (!doorFor(before, 'problems') || !doorFor(before, 'recipes')) return [false, `not there to begin with: ${doorList(before)}`];
    const r = await setTool(S, WS_TOOL, false);
    if (r !== true) return [false, `Worksheets could not be turned off: ${r}`];
    const ds = await waitDoors(MACK, (x) => !doorFor(x, 'problems') && !doorFor(x, 'recipes'), 5000);
    const quizLeft = (await pp(S, 'buttons', MACK, names())).some((b) => fold(b.name).includes(fold(QUIZ_NAME))) || (await dd(S, 'controls', QUIZ_NAME)).length > 0;
    await S.shot('papers-worksheets-off');
    const now = ds || await doorsNow(MACK);
    return [!!ds && !quizLeft && !!doorFor(now, 'cards'), { doors: doorList(now), quizStillListed: quizLeft }];
  });
  await check(c, 'D6.4', async () => {
    const r = await setTool(S, WS_TOOL, true);
    if (r !== true) return [false, `Worksheets could not be turned on: ${r}`];
    const ds = await waitDoors(MACK, (x) => !!doorFor(x, 'problems') && !!doorFor(x, 'recipes'), 20000);
    const s = ds ? await savedOn(S, MACK, QUIZ_NAME) : { found: false };
    return [!!ds && s.found, { doors: doorList(ds || await doorsNow(MACK)), quiz: s.how || 'not looked for' }];
  });

  // D7: Home's Flashcards task.
  const others = [SEED2.mackRead.title];
  await check(c, 'D7.1', async () => {
    S.run('study.openHome');
    await sleep(1500);
    const st = await until(async () => { const x = await dd(S, 'startFor', CARD_TASK, others); return x.length ? x : null; }, 6000, 200);
    await S.shot('home-cards-task');
    const t = await dd(S, 'text');
    return [!!st, st ? st.map((x) => x.name) : `no Start on the line of "${CARD_TASK}" (the task is ${t.includes(CARD_TASK) ? '' : 'not '}on Home)`];
  });
  await check(c, 'D7.2', async () => {
    S.run('study.openHome');
    await sleep(1200);
    const st = (await dd(S, 'startFor', CARD_TASK, others))[0];
    if (!st) return [false, 'no Start for the task'];
    // From the top of Home, by Tab.
    const first = await S.page.evaluate(() => { const p = document.querySelector('[data-part-id="workbench.parts.editor"] .editor-pane-container'); const b = p && Array.from(p.querySelectorAll('button')).find((n) => n.getClientRects().length); if (b) b.focus(); return !!b; });
    const f = await tabTo(S, (x) => /^start\b/i.test(x.name) && (x.name.includes(CARD_TASK) || x.row.includes(CARD_TASK)), { max: 120, titles: [CARD_TASK, ...others] });
    if (!first || !f) return [false, 'Tab did not reach the Start of the task'];
    await S.page.keyboard.press('Enter');
    const got = await cardsOnScreen(S);
    await S.shot('home-cards-start-opened');
    return [onlyOf(got.shown, keysOf(MACK)), { start: f.name, shown: got.shown }];
  });

  // D8: the keys over Mack's doors.
  await check(c, 'D8.1', async () => {
    await doorsOf(S, MACK);
    await focusPaperRow(S, MACK);
    const seen = [];
    await tabTo(S, () => false, { max: 70, seen });
    const inPane = seen.filter((f) => f.inPane);
    const want = ['guide', 'source', 'problems', 'cards', 'recipes'];
    const reached = Object.fromEntries(want.map((w) => [w, inPane.find((f) => doorWord(f.name) === w) || null]));
    const quiz = inPane.find((f) => fold(f.name).includes(fold(QUIZ_NAME))) || null;
    const missing = [...want.filter((w) => !reached[w]), ...(quiz ? [] : ['the saved quiz'])];
    const noRing = [...Object.values(reached), quiz].filter((f) => f && !f.ring).map((f) => f.name);
    return [missing.length === 0 && noRing.length === 0, { missing, noRing, reached: [...Object.values(reached), quiz].filter(Boolean).map((f) => f.name) }];
  });
  await check(c, 'D9', async () => {
    const src = await fs.readFile(path.join(REPO, 'ext', 'study', 'main.js'), 'utf8');
    const cmds = [...new Set(src.match(/['"`](?:flashcards|worksheet)\.[A-Za-z][\w.]*['"`]/g) || [])].map((s) => s.slice(1, -1)).filter((s) => !['flashcards.addCards', 'worksheet.newCoverageQuizzes'].includes(s));
    const ids2 = [...new Set(src.match(/['"`](?:parallx-community\.flashcards|parallx\.worksheet)['"`]/g) || [])];
    return [cmds.length === 0 && ids2.length === 0, { commands: cmds, toolIds: ids2 }];
  });

  // Light mode, for the look (screenshots only).
  try { await setAppearance(S, 'light'); await doorsOf(S, MACK); await S.shot('papers-mack-doors-light'); await setAppearance(S, 'dark'); } catch { /* screenshots only */ }

  // After a restart.
  await restart(S);
  await check(c, 'D3.4', async () => {
    const under = await savedOn(S, MACK, QUIZ_NAME);
    const elsewhere = [];
    for (const p of [VENTER, CLARK]) { const s = await savedOn(S, p, QUIZ_NAME); if (s.found) elsewhere.push(p); }
    if (!under.found || elsewhere.length) return [false, { underMack: under.how, elsewhere }];
    const [ok, got] = await resume();
    return [ok, got];
  });
  await check(c, 'D5.3', async () => {
    const rec = tieRows(ws, ids[GOLDFARB]);
    const ds = await doorsOf(S, GOLDFARB);
    const d = doorFor(ds, 'cards');
    return [rec.rows.length > 0 && !!d && d.nums.includes(2), { record: rec.table ? rec.rows.length : 'no table', doors: doorList(ds) }];
  });
}

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  console.log(`[probe] zone ${ZONE}: today is ${todayIn(ZONE)}`);
  const done = new Set();
  const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, CHECKS[id] ?? '(unnamed check)', ok, got); };
  let S = null; let stopped = '';
  try {
    const snap = await makeBase();
    const root = await newRoot('run', snap, BASE_WORKSPACE);
    const seed = seedPlan2(root.workspace, todayIn(ZONE));
    seedMixedQuiz(root.workspace);
    S = makeSession(root, ZONE);
    await openApp(S);
    await run(S, c, { seed });
  } catch (err) {
    stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
    if (S && S.page) await S.shot('stopped');
  } finally {
    if (S) await S.close();
  }
  for (const id of Object.keys(CHECKS)) if (!done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
  const isGround = (r) => r.id.startsWith('0.');
  const reached = results.some((r) => !isGround(r) && !KEPT.has(r.id) && r.ok);
  record('Z', 'no page errors, over a run that reached the piece (a check of the new behaviour passed)', pageErrors.length === 0 && reached, pageErrors.length ? [...new Set(pageErrors)].slice(0, 6) : reached ? 'none' : 'none, but no check of the new behaviour passed');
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
