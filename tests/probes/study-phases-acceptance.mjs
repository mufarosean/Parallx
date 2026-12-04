// @acceptance: New Plan proposes the study phases from the subject's material (guide pages, problems, practice exams), sized by the hours each needs, each showing its dates, Work, items, minutes, the hours it needs and has and Fits or N h short; he changes, removes and adds phases with the numbers following, Check Every Day names each day's phase, and Create writes his phases (no "Start to exam") whose days hold their tasks
// Written from the request (the owner's words, 2026-12-01, and the agreed
// design, version 3, step 4 "Your time") before the build, by a verifier that
// did not build it, and seen to fail on the app as it was (9182db73). The
// builder does not edit this file: a check that is wrong is reported, not
// changed.
//
// The request: "The new plan menu needs to be robust, it can't account for
// some things while ignoring others." "Have the user set a robust plan with
// controls for flexibility and then they do not have to think about it and
// they can just execute." Agreed design, step 4 "Your time": "The phases come
// sized: every hour count is from the pages, problems and cards found", each
// phase with its dates, what it holds, and "Fits" or "N h short"; Check Every
// Day before Create. Today New Plan makes one Study phase "Start to exam" and
// he adds phases by hand in the Phases database afterwards.
//
// What a person must find when the piece is done (the number is the
// statement of the request; PARALLX_PROBE_ONLY=0,1,2 takes the phases of this
// file):
//
//   1  Once the dates are given, New Plan proposes the phases from the
//      subject's material, in study order, among: Read (the guides), Notes,
//      Problems, Mixed (every problem), Hard Ones, Practice Exams (when the
//      subject has practice exam files). Each shows its name, its first and
//      last day, its Work, how much it holds (guide pages, problems or exams
//      found in the subject), minutes for each, the hours it needs (items x
//      minutes / 60), the hours it has (its study days' Standard hours, breaks
//      and days off at none), and "Fits" or "N h short".             P1 P2 P3
//   2  The proposed phases run one after another without overlap from the
//      plan's start to the last study day before the days off, each sized in
//      proportion to what it needs.                                      P4 P5
//   3  He changes a phase's first or last day, its Work and its minutes,
//      removes a phase and adds one; what it needs, has and the fit follow
//      (the numbers checked). A break added changes the hours a phase has.
//                                                                    E1 .. E7
//   4  Check Every Day shows each study day with its phase's name.    C1 C2
//   5  Nothing is made before Create. Create writes his phases to the plan's
//      Phases (Kind Study, Start, End, Work, Items, Minutes per Item as
//      shown), with no "Start to exam" phase, and the plan's Days show tasks
//      from them on study days (a Read phase's days "Read <paper>, pages a to
//      b").                                                     N1 K1 .. K4
//   6  A subject with no material found says so on the sheet and keeps
//      today's single phase for the whole plan.                    Z1 (0.8)
//   7  Every phase control is reachable by Tab and named for a screen
//      reader; phases' names are told apart.                              A1
//   P6 (past the stated cases) the sheet cancelled and opened again proposes
//      the same phases, and nothing was made.
//   H  No page errors.
//    0  is not in the request: the ground the other checks stand on (the app
//       as it is makes the subject from a syllabus with its files, imports
//       the problems into Worksheets' bank, reads the same material into a
//       plan's tasks, and makes today's single phase). Its checks pass before
//       the build and must go on passing; every other check fails before it.
//
// How it runs. Each phase gets its own app, profile and workspace, a copy of
// one in which the app itself made, once:
//   - Worksheets' Problem Bank from a workbook the probe writes with the
//     repo's xlsx package, brought in by worksheet.importExcel and the
//     picker's Import N Problems button: Mack1994 6 problems (2 rated Hard in
//     the workbook's Self-rating cell), Venter 4 (1 Hard), Clark 5 (2 Hard):
//     15 problems, 5 hard ones.
//   - the subject "CAS Exam 7 (2027)" from a syllabus with a folder of Rising
//     Fellow files (New Subject..., as study-placing-acceptance.mjs makes it;
//     a scripted model stands in for the owner's to read the syllabus: the
//     plumbing only, no model is used for anything the piece does). Its
//     units, in order: Mack (1994), Venter, Clark, Goldfarb (2010), each with
//     a guide PDF of 12, 8, 10 and 6 pages (36), and three practice exam
//     files (Practice Exam 1, 2, 3). Units are named as Worksheets labels its
//     papers so the bank's problems are the units' (Goldfarb has none).
//   - the subject "Bare Subject" (study.newSubject given a name): no units,
//     no files, no problems.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-phases-acceptance.mjs [outDir]
//
// The plan (dates from today B, the app's local date when the base workspace
// is made, the zone pinned to America/Chicago): "Phase Block", start B+1, exam
// B+43, so its days run B+1 to B+42; 3 days off before the exam (B+40 to
// B+42), so the last study day is B+39; hours goal 150. The usual week,
// Standard hours: personal Mon 2, Tue 3, Wed 2, Thu 1, Fri 2, Sat 4, Sun 1;
// work Mon 1, Wed 1, Fri 1, the rest 0 (a day: Mon 3, Tue 3, Wed 3, Thu 1,
// Fri 3, Sat 4, Sun 1).
//
// What the material holds, by Work (the reference the sheet is held to; the
// ground checks 0.4 to 0.7 show Study reads these very counts today):
//   Read 36 pages, Notes 36 pages, Problems 15 problems, Mixed 15 problems,
//   Hard Ones 5 problems, Practice Exams 3 exams.
//
// Where a result is read from. Never from what the probe typed alone: the
// sheet's own words and fields on screen (a phase's numbers, its date fields'
// spoken names, its minutes field as the app holds it), the focus as Tab
// moves it, the workspace's database file (<workspace>/.parallx/data.db:
// pages, databases, columns, rows, ws_items, ws_attempts) and Study's own
// database (<workspace>/.parallx/extensions/*/data.db, st_plans).
//
// What the probe holds on to (the builder keeps these, or the check fails):
//   - the sheet as today: study.newPlan <subject name> opens it; fields named
//     Name, Exam date, Start date, Hours goal, Days off before the exam, the
//     week's "<weekday>, personal/work hours"; Add a Break, a break's name
//     field and its two date fields; Check Every Day; Create; Cancel. The
//     sheet may become steps: the probe presses Next or Continue to reach a
//     field it does not see, and Back to return
//   - a proposed phase on the sheet is a block holding one Work control and
//     two date fields (its first day before its last): the Work control is a
//     select, or the kit's dropdown (a button with aria-haspopup="listbox",
//     inside role=combobox), named with the word "work" (not "hours") or
//     showing one of the six Work words; the date fields are the kit's date
//     field (px-pickfield), an input of type date, or a text field named
//     first day/last day/start/end/from/until
//   - in the block: a field named with "minutes" (or "min") holding the
//     minutes for each item; a button named Remove or Delete; its name in a
//     text field named with "name", else a heading (h2..h5, role=heading,
//     legend), else the block's aria-label; how much it holds as "N pages"
//     (Read, Notes), "N problems" (Problems, Mixed, Hard Ones; "N hard
//     problems" too), "N exams" (Practice Exams; "N practice exams" too), or
//     a field named items/pages/problems/exams holding N
//   - the hours in the block's words: needed as "needs N h" ("need N h",
//     "N h needed", "needed N h"), had as "has N h" ("have N h", "N h
//     available", "available N h"); "Fits", or "N h short"; N may have a
//     decimal; "hours", "hrs" stand for h
//   - a control named "Add Phase" (or "Add a Phase", "Add Study Phase")
//     adds a phase block
//   - Check Every Day's lines as today: one element (role listitem/row, li,
//     tr) a date, naming its date, its hours as "N h", and for a study day
//     its phase's name; a day off "rest" or "off"; a break day its name
//   - as today: the plan's Phases columns Kind, Start, End, Work, Items,
//     Minutes per Item; Days columns Date, Type, Phase, Planned, Tasks; the
//     tasks' words ("Read <unit>, pages a to b", "p. n"; "Practice Exam N")
//
// How the request is read where it leaves room (told to the builder):
//   - "in study order, among": the proposed Works are distinct and follow
//     Read, Notes, Problems, Mixed, Hard Ones, Practice Exams; Read, Problems
//     and Practice Exams are among them (the subject has guides, problems and
//     exam files); the others may or may not be
//   - "how much it holds": by its Work, the count above; it follows a Work
//     changed
//   - "the hours it needs": items x minutes / 60, from the count above and
//     the minutes its field holds, shown within 0.5 h (rounding); "has": the
//     Standard hours of its days that are neither days off nor break days,
//     within 0.5 h; "Fits" when needs <= has, else "N h short" with N within
//     1 h of needs - has (either is taken when the two are within 0.5 h)
//   - "one after another ... sized in proportion": sorted by first day, the
//     first starts on the plan's start, each next starts the day after the
//     last one ends, the last ends on the last study day; and at every
//     boundary the hours before it are within 4 h (the longest day) of the
//     whole's hours times the share of what the phases before it need
//   - "phases' names are told apart": no two phases share a name, and each
//     kind of phase control (Work, first day, last day, minutes, Remove)
//     has a different spoken name in each phase (a screen reader hearing
//     "Minutes" twice cannot tell which); a kit dropdown's name counts its
//     combobox's label
//   - "Check Every Day shows each study day with its phase's name": each day
//     inside a phase that is neither off nor a break has its phase's name
//     (case aside) and its Standard hours
//   - "as shown": Items is the count for its Work, Minutes per Item the
//     minutes its field held at Create, Start and End its dates, Work its
//     Work, the row titled with its name
//   - "Days show tasks from them": each Study phase made has a study day
//     with Tasks; the Read phase's days read every unit's guide pages, 36 in
//     all; the Practice Exams phase holds each exam once
//   - "says so": a line of the sheet (or a role=alert) saying no or nothing
//     with material, found, guides, pages or problems ("No material found",
//     "Nothing found to place"), once the dates are given
//   - the edits, in order: E1 the Read phase's minutes raised by 7; E2 the
//     phase with the most days ends 3 days earlier; E6 a phase added in the
//     days E2 freed, Work Mixed, 10 minutes; E3 the Problems phase's Work set
//     to Hard Ones, then back to Problems; E4 the Practice Exams phase's
//     minutes set so it needs 10 h more than it has; E5 a proposed Notes,
//     Mixed or Hard Ones phase removed (else the added one); E7 a break
//     "Dentist" on the Problems phase's 2nd and 3rd days
//
// Not checked here: cards (no Flashcards material is seeded: the request's
// list of phases has none); a subject with guides but no exam files (no
// Practice Exams phase: only the case with exam files is checked); what
// changing the plan's dates after the phases are proposed does; Worksheets
// turned off; the look in light and dark (a screenshot in the theme the app
// opens in is taken); a real model (none is used).
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-phases-acceptance'));
const ELECTRON = path.join(REPO, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const XLSX = createRequire(path.join(REPO, 'package.json'))('xlsx');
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
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 1200)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${label}${ok && !detail ? '' : detail}`);
  results.push({ id, label, ok: !!ok });
}

// ── Dates and hours ─────────────────────────────────────────────────────────
const DAY_MS = 86400000;
const utc = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const addDays = (s, n) => new Date(utc(s) + n * DAY_MS).toISOString().slice(0, 10);
const daysFrom = (a, b) => Math.round((utc(b) - utc(a)) / DAY_MS);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const weekdayOf = (s) => WEEKDAYS[(new Date(utc(s)).getUTCDay() + 6) % 7];
const dateOf = (v) => (typeof v === 'string' ? v.slice(0, 10) : '');
const range = (a, b) => { const out = []; if (!a || !b) return out; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const SUBJECT = 'CAS Exam 7 (2027)';
const BARE = 'Bare Subject';
const PLAN = 'Phase Block';
const OFF = 3;
const GOAL = 150;
const PERSONAL = { Mon: 2, Tue: 3, Wed: 2, Thu: 1, Fri: 2, Sat: 4, Sun: 1 };
const WORK = { Mon: 1, Tue: 0, Wed: 1, Thu: 0, Fri: 1, Sat: 0, Sun: 0 };
const hoursOf = (d) => PERSONAL[weekdayOf(d)] + WORK[weekdayOf(d)];
const LONGEST_DAY = Math.max(...WEEKDAYS.map((d) => PERSONAL[d] + WORK[d]));

/** The plan's dates, counted from today B (set once the base workspace is made). */
const D = { B: '', START: '', EXAM: '', LAST: '', LAST_STUDY: '', PLAN_DAYS: [], OFF_DAYS: [], STUDY_DAYS: [], DATE_RES: new Map() };
function setDates(B) {
  D.B = B; D.START = addDays(B, 1); D.EXAM = addDays(B, 43); D.LAST = addDays(D.EXAM, -1);
  D.LAST_STUDY = addDays(D.EXAM, -OFF - 1);
  D.PLAN_DAYS = range(D.START, D.LAST);
  D.OFF_DAYS = range(addDays(D.EXAM, -OFF), D.LAST);
  D.STUDY_DAYS = range(D.START, D.LAST_STUDY);
  D.DATE_RES = new Map(D.PLAN_DAYS.map((d) => [d, dateRe(d)]));
}
/** The Standard hours a run of days has: its days inside the plan, the days off and the break days at none. */
function hasOf(first, last, breakDates = []) {
  const skip = new Set([...D.OFF_DAYS, ...breakDates]);
  return range(first, last).filter((d) => d >= D.START && d <= D.LAST && !skip.has(d)).reduce((n, d) => n + hoursOf(d), 0);
}
/** The ways a day line may write a date: ISO, "Dec 15", "December 15", "15 Dec", "12/15". */
function dateRe(iso) {
  const y = iso.slice(0, 4); const m = Number(iso.slice(5, 7)); const d = Number(iso.slice(8, 10));
  const long = MONTHS[m - 1]; const short = long.slice(0, 3);
  return new RegExp(`(?:${esc(iso)}|\\b(?:${long}|${short})\\.?\\s+0?${d}(?!\\d)|(?<!\\d)0?${d}\\s+(?:${long}|${short})\\b|(?<![\\d/])0?${m}/0?${d}(?![\\d])(?:/${y})?)`, 'i');
}
const datesIn = (t) => D.PLAN_DAYS.filter((d) => D.DATE_RES.get(d).test(t));
const hoursIn = (t) => [...String(t).matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/gi)].map((m) => Number(m[1]));
/** "Tue, Dec 15, 2026" or "Tuesday, December 15, 2026" in a spoken name → 2026-12-15. */
function isoIn(words) {
  const s = String(words || '');
  const iso = /\b(20\d\d-\d\d-\d\d)\b/.exec(s);
  if (iso) return iso[1];
  const m = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(s);
  if (!m) return '';
  const mo = MONTHS.findIndex((x) => x.slice(0, 3).toLowerCase() === m[1].slice(0, 3).toLowerCase()) + 1;
  return `${m[3]}-${String(mo).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
}

// ── The material ─────────────────────────────────────────────────────────────
const RF = 'Exam 7/Rising Fellow';
const SECTIONS = ['Estimation of Policy Liabilities', 'Insurance Company Valuation'];
// Named as Worksheets labels its papers (paperLabel: mack1994 → "Mack (1994)", venter → "Venter", clark → "Clark").
const PAPERS = [
  { name: 'Mack (1994)', title: 'Measuring the Variability of Chain Ladder Reserve Estimates', authors: 'Mack', year: 1994, section: 0, guide: `${RF}/Study Guides/Mack 1994 Study Guide.pdf`, pages: 12, bank: 'Mack1994', problems: 6, hard: 2 },
  { name: 'Venter', title: 'Testing the Assumptions of Age-to-Age Factors', authors: 'Venter', year: 1998, section: 0, guide: `${RF}/Study Guides/Venter Study Guide.pdf`, pages: 8, bank: 'Venter', problems: 4, hard: 1 },
  { name: 'Clark', title: 'LDF Curve-Fitting and Stochastic Reserving: A Maximum Likelihood Approach', authors: 'Clark', year: 2003, section: 0, guide: `${RF}/Study Guides/Clark Summary.pdf`, pages: 10, bank: 'Clark', problems: 5, hard: 2 },
  { name: 'Goldfarb (2010)', title: 'P&C Insurance Company Valuation', authors: 'Goldfarb', year: 2010, section: 1, guide: `${RF}/Study Guides/Goldfarb Study Guide.pdf`, pages: 6, bank: '', problems: 0, hard: 0 },
];
const EXAMS = [`${RF}/Practice Exams/Practice Exam 1.pdf`, `${RF}/Practice Exams/Practice Exam 2.pdf`, `${RF}/Practice Exams/Practice Exam 3.pdf`];
const PAGES = PAPERS.reduce((n, p) => n + p.pages, 0);
const PROBLEMS = PAPERS.reduce((n, p) => n + p.problems, 0);
const HARD = PAPERS.reduce((n, p) => n + p.hard, 0);
const WORKS = ['Read', 'Notes', 'Problems', 'Mixed', 'Hard Ones', 'Practice Exams'];
/** What a phase of each Work holds in this subject, and the word it is counted in. */
const HOLDS = { Read: PAGES, Notes: PAGES, Problems: PROBLEMS, Mixed: PROBLEMS, 'Hard Ones': HARD, 'Practice Exams': EXAMS.length };
const UNIT_WORD = { Read: 'pages', Notes: 'pages', Problems: 'problems', Mixed: 'problems', 'Hard Ones': 'problems', 'Practice Exams': 'exams' };
const MARKER = 'Spring 2027 sitting';
const SYLLABUS_FILE = 'Exam 7 Syllabus 2027.md';
const BANK_FILE = 'imports/Exam 7 bank.xlsx';
function syllabusText() {
  const lines = ['# Exam 7 Syllabus', '', `Content outline for the ${MARKER}. Candidates are responsible for the readings below.`, ''];
  SECTIONS.forEach((s, i) => {
    lines.push(`## Section ${'AB'[i]}: ${s}`, '');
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
/** The problem workbook: sheets named Paper.RF_NN as problemImport.ts reads them, the first `hard` of a paper rated Hard. */
function writeBank(file) {
  const wb = XLSX.utils.book_new();
  for (const p of PAPERS.filter((x) => x.problems)) {
    for (let n = 1; n <= p.problems; n++) {
      const nn = String(n).padStart(2, '0');
      const ws = XLSX.utils.aoa_to_sheet([
        [`${p.bank} phase problem ${nn}`, '', '', '', 'SOLUTION'],
        n <= p.hard ? ['Self-rating', 'Hard'] : [],
        [`Question ${nn} on ${p.bank}: estimate the reserve for accident year ${2010 + n}.`, '', '', '', 100 + n],
        [],
        ['SHOW ALL WORK'],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, `${p.bank}.RF_${nn}`);
    }
  }
  XLSX.writeFile(wb, file);
}
async function makeFixtures() {
  const dir = path.join(OUT, 'fixtures');
  await fs.rm(dir, { recursive: true, force: true });
  const put = async (rel, body) => { const f = path.join(dir, rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };
  await put(`Exam 7/${SYLLABUS_FILE}`, syllabusText());
  for (const p of PAPERS) await put(p.guide, makePdf(pagesOfText(noExt(base(p.guide)), p.pages)));
  for (const f of EXAMS) await put(f, makePdf(pagesOfText(noExt(base(f)), 2)));
  await fs.mkdir(path.join(dir, path.dirname(BANK_FILE)), { recursive: true });
  writeBank(path.join(dir, BANK_FILE));
  return dir;
}

// ── A fresh profile and a workspace ─────────────────────────────────────────
async function newRoot(name, from, workspace) {
  const dir = path.join(OUT, 'runs', name);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.rm(workspace, { recursive: true, force: true });
  await fs.mkdir(path.join(dir, 'app', 'data'), { recursive: true });
  await fs.cp(from, workspace, { recursive: true });
  await fs.mkdir(path.join(workspace, '.parallx'), { recursive: true });
  await fs.writeFile(path.join(workspace, '.parallx', 'ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  return { dir, workspace };
}

// ── The workspace's database files, read as the app left them ───────────────
const coreFile = (ws) => path.join(ws, '.parallx', 'data.db');
function sqlAll(file, sql, params = []) {
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const coreAll = (ws, sql, params = []) => sqlAll(coreFile(ws), sql, params);
const parse = (s) => { try { return JSON.parse(s); } catch { return s; } };
const pageCount = (ws) => Number((coreAll(ws, 'SELECT COUNT(*) AS n FROM pages WHERE is_archived = 0')[0] || {}).n || 0);
const pagesTitled = (ws, title) => coreAll(ws, 'SELECT id, title, parent_id FROM pages WHERE title = ? AND is_archived = 0 AND id NOT IN (SELECT id FROM databases)', [title]);
const databases = (ws, parentId) => coreAll(ws, 'SELECT d.id, p.title, p.parent_id FROM databases d JOIN pages p ON p.id = d.id WHERE p.is_archived = 0 AND p.parent_id = ? ORDER BY p.sort_order', [parentId]);
const columns = (ws, dbId) => coreAll(ws, 'SELECT id, name, type, config FROM database_properties WHERE database_id = ? ORDER BY sort_order', [dbId]).map((p) => ({ ...p, config: parse(p.config) }));
function rowsOf(ws, dbId) {
  const cols = columns(ws, dbId);
  const rows = coreAll(ws, 'SELECT p.id AS pageId, p.title FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0 ORDER BY dp.sort_order, p.id', [dbId]);
  const by = new Map(rows.map((r) => [r.pageId, { ...r, values: {} }]));
  for (const v of coreAll(ws, 'SELECT page_id, property_id, value FROM page_property_values WHERE database_id = ?', [dbId])) {
    const r = by.get(v.page_id); const c = cols.find((x) => x.id === v.property_id);
    if (r && c) r.values[c.name] = parse(v.value);
  }
  return [...by.values()];
}
const readdir = (dir) => (existsSync(dir) ? readdirSync(dir) : []);
/** Study's own database: how many plans its st_plans holds. */
function studyPlans(ws) {
  const dir = path.join(ws, '.parallx', 'extensions');
  let n = 0;
  for (const e of readdir(dir)) n += Number((sqlAll(path.join(dir, e, 'data.db'), 'SELECT COUNT(*) AS n FROM st_plans')[0] || {}).n || 0);
  return n;
}
const studyHasFile = (ws) => readdir(path.join(ws, '.parallx', 'extensions')).some((e) => sqlAll(path.join(ws, '.parallx', 'extensions', e, 'data.db'), "SELECT name FROM sqlite_master WHERE name = 'st_subjects'").length > 0);
const bankOf = (ws) => coreAll(ws, 'SELECT id, title, paper FROM ws_items ORDER BY id');
const hardOf = (ws) => coreAll(ws, "SELECT DISTINCT item_id FROM ws_attempts WHERE lower(self_grade) = 'hard'");
function subjectOf(ws, name = SUBJECT) {
  const page = pagesTitled(ws, name)[0] || null;
  const under = page ? databases(ws, page.id) : [];
  const named = (t) => under.find((d) => norm(d.title) === t) || null;
  return { page, units: named('Units'), materials: named('Materials') };
}
function planOf(ws, subject = SUBJECT) {
  const s = subjectOf(ws, subject);
  const page = s.page ? pagesTitled(ws, PLAN).find((p) => p.parent_id === s.page.id) || null : null;
  const under = page ? databases(ws, page.id) : [];
  const named = (t) => under.find((d) => norm(d.title) === t) || null;
  return { subject: s, page, plan: named('Plan'), week: named('Week'), phases: named('Phases'), days: named('Days') };
}
const wholePlan = (p) => !!(p.page && p.plan && p.week && p.phases && p.days);
const cellText = (v) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') : typeof v === 'object' ? (v.text ?? v.value ?? JSON.stringify(v)) : String(v));
function daysIn(ws, p) {
  return rowsOf(ws, p.days.id).map((r) => ({ title: r.title, date: dateOf(r.values.Date), type: r.values.Type ?? '', planned: num(r.values.Planned), phase: norm(Array.isArray(r.values.Phase) ? r.values.Phase.join(', ') : r.values.Phase), tasks: cellText(r.values.Tasks) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
const phasesIn = (ws, p) => rowsOf(ws, p.phases.id).map((r) => ({ pageId: r.pageId, title: norm(r.title), kind: cellText(r.values.Kind), start: dateOf(r.values.Start), end: dateOf(r.values.End), work: cellText(r.values.Work), items: r.values.Items, minutes: r.values['Minutes per Item'] }));
const tasksByDate = (ws, p) => Object.fromEntries(daysIn(ws, p).map((d) => [d.date, d.tasks]));

// ── Reading Tasks ────────────────────────────────────────────────────────────
const partsOf = (t) => String(t || '').split(/;|\n/).map(norm).filter(Boolean);
/** Pages read by unit: "Read <unit>, pages a to b" / "p. n". */
function readPages(days) {
  const by = {};
  for (const d of days) for (const part of partsOf(d.tasks)) {
    const m = /^Read\s+(.+?),\s*(?:pages?\s+(\d+)\s*(?:to|-|–)\s*(\d+)|p(?:age|\.)?\s*(\d+))\s*$/i.exec(part);
    if (!m) continue;
    const n = m[4] ? 1 : Number(m[3]) - Number(m[2]) + 1;
    by[m[1]] = (by[m[1]] || 0) + n;
  }
  return by;
}
/** Problems by unit: "<unit>, problems a to b" / "problem n". */
function problemCounts(days) {
  const by = {};
  for (const d of days) for (const part of partsOf(d.tasks)) {
    const m = /^(.+?),\s*(?:problems\s+(\d+)\s*(?:to|-|–)\s*(\d+)|problem\s+(\d+))\s*$/i.exec(part);
    if (!m) continue;
    by[m[1]] = (by[m[1]] || 0) + (m[4] ? 1 : Number(m[3]) - Number(m[2]) + 1);
  }
  return by;
}
const hardCount = (days) => days.reduce((n, d) => n + [...String(d.tasks).matchAll(/(\d+)\s+hard\s+problems?/gi)].reduce((a, m) => a + Number(m[1]), 0), 0);
const examPlaces = (days) => Object.fromEntries(EXAMS.map((f) => { const n = noExt(base(f)); const re = new RegExp(`${esc(n)}(?!\\d)`, 'gi'); return [n, days.flatMap((d) => (String(d.tasks).match(re) || []).map(() => d.date))]; }));
const sameCounts = (got, want) => Object.keys(want).every((k) => got[k] === want[k]) && Object.keys(got).every((k) => k in want);

// ── The page: two sets of helpers ────────────────────────────────────────────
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

/** The New Subject sheet's helpers (as study-placing-acceptance.mjs has them). */
function installSubjectHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const CLICKABLE = 'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="radio"], [role="tab"], [role="treeitem"], [role="checkbox"], [role="switch"], a[href], summary, input[type="checkbox"], input[type="radio"]';
  const FIELDS = 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), textarea, select, [role="combobox"], [role="radiogroup"], [role="listbox"], [role="group"], button[aria-haspopup]';
  const form = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box, .st-sheet')).filter(shown); return all.length ? all[all.length - 1] : null; };
  const scopeEl = (scope) => {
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
  const point = (n) => {
    for (let a = n.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (!(/(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight)) continue;
      const r = n.getBoundingClientRect(); const b = a.getBoundingClientRect();
      const cy = r.y + r.height / 2;
      if (cy < b.top || cy > b.bottom) a.scrollTop += cy - (b.top + b.height / 2);
    }
    let r = n.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); }
    // A field can sit inside the window and inside its scroller's box yet still be covered,
    // e.g. by a sheet's fixed footer laid over the scrolling body. Where the element has a
    // scrolling ancestor and the centre point does not land on it, centre it in that scroller.
    const scroller = (() => { for (let a = n.parentElement; a && a !== document.documentElement; a = a.parentElement) { const cs = getComputedStyle(a); if ((/(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight) || (/(auto|scroll)/.test(cs.overflowX) && a.scrollWidth > a.clientWidth)) return a; } return null; })();
    const lands = (q) => { const x = q.x + q.width / 2, y = q.y + q.height / 2; if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false; const h = document.elementFromPoint(x, y); return !!h && (h === n || n.contains(h)); };
    if (scroller && !lands(r)) { n.scrollIntoView({ block: 'center', inline: 'center' }); r = n.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const fieldValue = (n) => (n.tagName === 'SELECT' ? norm(n.selectedOptions[0]?.textContent) : n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' ? n.value : norm(n.textContent));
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
    formOpen: () => !!form(),
    formText: () => { const f = form(); return f ? String(f.innerText || '') : ''; },
  };
  return true;
}

/** The New Plan sheet's helpers: its fields, its controls by name, the date field's calendar, the day list, and the phase blocks. */
function installSheetHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const CTL = 'input:not([type="hidden"]), textarea, select, button, [role="button"], [role="combobox"], [role="spinbutton"], [role="tab"], [contenteditable="true"], summary, a[href]';
  const isPicker = (n) => !!n.closest('.px-picker');
  const form = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box, .st-sheet')).filter((n) => shown(n) && !isPicker(n) && !n.querySelector(':scope > [role="listbox"]')); return all.length ? all[all.length - 1] : null; };
  const nameOf = (n) => {
    const out = [];
    const by = n.getAttribute('aria-labelledby');
    if (by) out.push(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '));
    out.push(n.getAttribute('aria-label'));
    if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l) out.push(l.textContent); }
    const wrap = n.closest('label'); if (wrap) out.push(wrap.textContent);
    if (/^(BUTTON|SUMMARY|A)$/.test(n.tagName) || /^(button|tab)$/.test(n.getAttribute('role') || '')) out.push(n.textContent);
    out.push(n.getAttribute('title'));
    return out.map(norm).find(Boolean) || '';
  };
  /** The name a screen reader gives, with the label of a kit dropdown's combobox around the button. */
  const spoken = (n) => { const box = n.closest('[role="combobox"][aria-label]'); return norm(`${box && box !== n ? box.getAttribute('aria-label') : ''} ${nameOf(n)}`); };
  const point = (n) => {
    for (let a = n.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (!(/(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight)) continue;
      const r = n.getBoundingClientRect(); const b = a.getBoundingClientRect();
      const cy = r.y + r.height / 2;
      if (cy < b.top + 4 || cy > b.bottom - 4) a.scrollTop += cy - (b.top + b.height / 2);
    }
    let r = n.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); }
    // A field can sit inside the window and inside its scroller's box yet still be covered,
    // e.g. by a sheet's fixed footer laid over the scrolling body. Where the element has a
    // scrolling ancestor and the centre point does not land on it, centre it in that scroller.
    const scroller = (() => { for (let a = n.parentElement; a && a !== document.documentElement; a = a.parentElement) { const cs = getComputedStyle(a); if ((/(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight) || (/(auto|scroll)/.test(cs.overflowX) && a.scrollWidth > a.clientWidth)) return a; } return null; })();
    const lands = (q) => { const x = q.x + q.width / 2, y = q.y + q.height / 2; if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false; const h = document.elementFromPoint(x, y); return !!h && (h === n || n.contains(h)); };
    if (scroller && !lands(r)) { n.scrollIntoView({ block: 'center', inline: 'center' }); r = n.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  let nextK = Number(window.__spNextK || 1);
  const keyOf = (n) => { if (!n.dataset.pk) { n.dataset.pk = String(nextK++); window.__spNextK = nextK; } return n.dataset.pk; };
  const valueOf = (n) => (n.tagName === 'SELECT' ? norm(n.selectedOptions[0]?.textContent) : n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' ? n.value : norm(n.textContent));
  const info = (n, withPoint = true) => ({
    k: keyOf(n), tag: n.tagName, type: (n.getAttribute('type') || '').toLowerCase(), role: n.getAttribute('role') || '', name: nameOf(n), spoken: spoken(n),
    cls: String(n.className || ''), haspopup: n.getAttribute('aria-haspopup') || '', disabled: !!n.disabled || n.getAttribute('aria-disabled') === 'true',
    value: valueOf(n), ...(withPoint ? point(n) : {}),
  });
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
    return out.join('').split('\n').map(norm).filter(Boolean);
  };
  // The phase blocks.
  const WORKS = ['Practice Exams', 'Hard Ones', 'Problems', 'Mixed', 'Notes', 'Read'];
  const workWord = (t) => WORKS.find((w) => new RegExp(`(^|[^A-Za-z])${w}([^A-Za-z]|$)`, 'i').test(String(t || ''))) || '';
  const exactWork = (t) => WORKS.find((w) => norm(t).toLowerCase() === w.toLowerCase()) || '';
  const isWork = (n) => {
    if (!shown(n)) return false;
    if (n.tagName === 'SELECT') return Array.from(n.options).filter((o) => exactWork(o.textContent)).length >= 3;
    const candidate = (n.tagName === 'BUTTON' && n.getAttribute('aria-haspopup') === 'listbox') || (n.getAttribute('role') === 'combobox' && !n.querySelector('button, input')) || (n.tagName === 'INPUT' && n.hasAttribute('list'));
    if (!candidate) return false;
    const s = spoken(n);
    return (/\bwork\b/i.test(s) && !/\bhours?\b/i.test(s)) || !!exactWork(valueOf(n));
  };
  const isDate = (n) => shown(n) && !n.closest('.px-picker') && (n.classList.contains('px-pickfield')
    || (n.tagName === 'INPUT' && n.type === 'date')
    || (n.tagName === 'BUTTON' && /dialog|grid/.test(n.getAttribute('aria-haspopup') || ''))
    || (n.tagName === 'INPUT' && /^(|text)$/.test(n.type) && /\b(first|last)\s+day\b|\bstarts?\b|\bends?\b|\bfrom\b|\buntil\b/i.test(nameOf(n)) && !/^(start|exam)( date)?$/i.test(nameOf(n))));
  const ctlsIn = (root) => Array.from(root.querySelectorAll(CTL)).filter(shown);
  const worksIn = (root) => ctlsIn(root).filter(isWork);
  const blockOf = (w, f) => {
    for (let a = w.parentElement; a && a !== f.parentElement; a = a.parentElement) {
      if (worksIn(a).length > 1) return null;
      if (ctlsIn(a).filter(isDate).length >= 2) return a;
    }
    return null;
  };
  const nameOfBlock = (row) => {
    const field = ctlsIn(row).find((n) => n.tagName === 'INPUT' && /^(|text)$/.test(n.type) && /\bname\b/i.test(nameOf(n)));
    if (field) return { name: norm(field.value), field };
    const head = Array.from(row.querySelectorAll('h2, h3, h4, h5, [role="heading"], legend')).find(shown);
    if (head) return { name: norm(head.textContent), field: null };
    return { name: norm(row.getAttribute('aria-label') || ''), field: null };
  };
  const phases = () => {
    const f = form(); if (!f) return [];
    const out = [];
    for (const w of worksIn(f)) {
      const row = blockOf(w, f);
      if (!row) { out.push({ k: '', work: workWord(valueOf(w)), workCtl: info(w, false), broken: 'no block with two date fields holds this Work control alone' }); continue; }
      const ctls = ctlsIn(row);
      const dates = ctls.filter(isDate);
      const minutes = ctls.find((n) => (n.tagName === 'INPUT' || n.getAttribute('role') === 'spinbutton') && /\bmin(ute)?s?\b/i.test(nameOf(n)));
      const remove = ctls.find((n) => (n.tagName === 'BUTTON' || n.getAttribute('role') === 'button') && /\b(remove|delete)\b/i.test(nameOf(n)));
      const items = ctls.find((n) => n.tagName === 'INPUT' && n !== minutes && /\b(items?|pages|problems|exams|how many)\b/i.test(nameOf(n)) && !/\bmin(ute)?s?\b/i.test(nameOf(n)));
      const nm = nameOfBlock(row);
      out.push({
        k: keyOf(row), name: nm.name, nameCtl: nm.field ? info(nm.field, false) : null,
        work: workWord(valueOf(w)), workCtl: info(w, false), workTag: w.tagName,
        dates: dates.map((n) => info(n, false)), minutes: minutes ? info(minutes, false) : null, remove: remove ? info(remove, false) : null, items: items ? info(items, false) : null,
        lines: seen(row), label: norm(row.getAttribute('aria-label') || ''),
      });
    }
    return out;
  };
  window.__sb = {
    formOpen: () => !!form(),
    formLabel: () => { const f = form(); return f ? norm(f.getAttribute('aria-label') || '') : ''; },
    lines: () => seen(form()),
    text: () => { const f = form(); return f ? String(f.innerText || '') : ''; },
    alerts: () => { const f = form(); return f ? Array.from(f.querySelectorAll('[role="alert"]')).filter(shown).map((n) => norm(n.textContent)).filter(Boolean) : []; },
    controls: () => { const f = form(); return f ? Array.from(f.querySelectorAll(CTL)).filter(shown).map((n) => info(n, false)) : []; },
    find(source, flags) { const f = form(); if (!f) return []; const re = new RegExp(source, flags); return Array.from(f.querySelectorAll(CTL)).filter((n) => shown(n) && re.test(nameOf(n))).map((n) => info(n)); },
    field(source, flags) {
      const f = form(); if (!f) return null;
      const re = new RegExp(source, flags);
      const n = Array.from(f.querySelectorAll('input:not([type="hidden"]), textarea, select, button[aria-haspopup], [role="combobox"]')).find((x) => shown(x) && re.test(nameOf(x)));
      return n ? info(n) : null;
    },
    at: (k) => { const n = document.querySelector(`[data-pk="${k}"]`); return n && shown(n) ? info(n) : null; },
    focusKey: () => { const a = document.activeElement; return a && a !== document.body ? { k: a.dataset.pk || '', name: nameOf(a), tag: a.tagName, label: norm(a.getAttribute('aria-label') || '') } : null; },
    pickerOpen: () => Array.from(document.querySelectorAll('.px-picker, [role="dialog"]')).some((n) => shown(n) && (n.classList.contains('px-picker') || !!n.querySelector('[role="grid"]')) && n !== form()),
    pickerInput: () => {
      const pop = Array.from(document.querySelectorAll('.px-picker, [role="dialog"]')).filter((n) => shown(n) && n !== form() && (n.classList.contains('px-picker') || n.querySelector('[role="grid"]'))).pop();
      const inp = pop ? Array.from(pop.querySelectorAll('input:not([type="hidden"])')).find(shown) : null;
      return inp ? info(inp) : null;
    },
    /** Options of an open listbox: [{ name, x, y }]. */
    options: () => Array.from(document.querySelectorAll('[role="option"]')).filter(shown).map((n) => ({ name: norm(n.textContent), ...point(n) })),
    /** The day lines: elements of role row or listitem (or tr, li) in the sheet that hold no Work control. */
    dayRows: () => { const f = form(); return f ? Array.from(f.querySelectorAll('[role="row"], [role="listitem"], tr, li')).filter((n) => shown(n) && !worksIn(n).length).map((n) => norm(n.innerText || n.textContent)) : []; },
    phases,
    focusFirstField: () => { const f = form(); const n = f ? ctlsIn(f).find((x) => x.tagName === 'INPUT') : null; if (!n) return null; n.focus(); return keyOf(n); },
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
const STUDY = 'parallx-community.study';
const WS_TOOL = 'parallx.worksheet';
const ZONE = 'America/Chicago';
const pageErrors = [];
let shotN = 0;
async function launch(dir, workspace) {
  const appRoot = path.join(dir, 'app');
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
  await page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 });
  await page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('worksheet.importExcel'); } catch { return false; } }, null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(installSubjectHelpers);
  await page.evaluate(installSheetHelpers);
  const r = await page.evaluate(installProbeModel, { good: GOOD_REPLY, marker: MARKER });
  if (r !== 'ok') throw new Error(`scripted model not registered: ${r}`);
  return { app, page };
}

function makeSession({ dir, workspace }) {
  const S = {
    dir, workspace, app: null, page: null,
    async open() { const a = await launch(dir, workspace); S.app = a.app; S.page = a.page; },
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
    today: () => S.page.evaluate(() => { const n = new Date(); const p = (v) => String(v).padStart(2, '0'); return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`; }),
    shot: async (name) => { try { const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    // The New Subject sheet (placing's helpers).
    ap: (name, ...a) => S.page.evaluate(({ name, a }) => window.__ap[name](...a), { name, a }),
    apFind: (scope, re, sel) => S.page.evaluate(({ scope, source, flags, sel }) => window.__ap.find(scope, source, flags, sel), { scope, source: re.source, flags: re.flags, sel }),
    apControl: (re, not = null) => S.page.evaluate(({ source, flags, notSource }) => window.__ap.control(source, flags, notSource), { source: re.source, flags: re.flags, notSource: not ? not.source : null }),
    async apPress(scope, re, sel) { const hit = (await S.apFind(scope, re, sel)).find((h) => !h.disabled); if (!hit) return null; await S.page.mouse.click(hit.x, hit.y); return hit; },
    answerSystemDialog: (paths) => S.app.evaluate(({ dialog }, paths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths }); dialog.showOpenDialogSync = () => paths; }, paths),
    // The New Plan sheet.
    sb: (name, ...a) => S.page.evaluate(({ name, a }) => window.__sb[name](...a), { name, a }),
    find: (re) => S.sb('find', re.source, re.flags),
    field: (re) => S.sb('field', re.source, re.flags),
    click: (pt) => S.page.mouse.click(pt.x, pt.y),
    key: (k) => S.page.keyboard.press(k),
  };
  return S;
}

// ── Making the base: the bank, the subject, the bare subject ────────────────
const MENU_ITEMS = '[role="menuitem"], [role="menuitemradio"], [role="option"], .parallx-quickpick-row';
const NEXT = /^(next|continue)\b/i;
async function pointAt(S, ctl, abs, option, dialogPaths) {
  await S.answerSystemDialog(dialogPaths);
  if ((ctl.tag === 'INPUT' || ctl.tag === 'TEXTAREA') && ctl.type !== 'file') {
    await S.click(ctl); await S.key('Control+A'); await S.page.keyboard.type(abs); await S.key('Tab');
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
  const items = await S.apFind('body', /./, MENU_ITEMS);
  if (items.length) {
    const hit = await S.apPress('body', option, MENU_ITEMS);
    if (hit) { await sleep(300); return `picked ${hit.name}`; }
    const browse = await S.apPress('body', /browse|choose|other|folder…|file…|\.\.\.|…/i, MENU_ITEMS);
    if (browse) { await sleep(600); return `menu: ${browse.name}`; }
    await S.key('Escape');
    return `not offered: ${items.map((i) => i.name).slice(0, 12).join(' / ')}`;
  }
  return 'clicked (system dialog)';
}
async function findOrAdvance(S, finder) {
  for (let i = 0; i < 3; i++) {
    const got = await finder();
    if (got) return got;
    const next = (await S.apFind('form', NEXT, 'button')).find((h) => !h.disabled);
    if (!next || i === 2) return null;
    await S.click(next);
    await sleep(900);
  }
  return null;
}
async function importBank(S) {
  const inside = path.join(S.workspace, BANK_FILE);
  S.run('worksheet.importExcel', inside);
  const btn = must(await until(async () => (await S.apFind('editor', /^Import \d+ Problems?$/, 'button')).find((h) => !h.disabled), 60_000, 300), 'the picker\'s Import N Problems button');
  await S.click(btn);
  must(await until(() => bankOf(S.workspace).length === PROBLEMS, 60_000, 300), `${PROBLEMS} problems in the bank (it has ${bankOf(S.workspace).length})`);
  await sleep(1000);
}
async function makeSubject(S) {
  S.run('study.newSubject');
  must(await until(() => S.ap('formOpen'), 8000), 'the New Subject sheet after study.newSubject');
  await sleep(500);
  const abs = path.join(S.workspace, 'Exam 7', SYLLABUS_FILE);
  const chosen = await findOrAdvance(S, async () => { const ctl = await S.apControl(/syllabus/i); return ctl ? pointAt(S, ctl, abs, new RegExp(esc(noExt(SYLLABUS_FILE)), 'i'), [abs]) : null; });
  must(chosen && !/^not offered/.test(chosen), `the syllabus chosen in New Subject (${chosen || 'no Syllabus control'})`);
  must(await until(async () => { const t = (await S.ap('seen', 'form')).toLowerCase(); return [PAPERS[0], PAPERS[PAPERS.length - 1]].every((p) => t.includes(p.name.toLowerCase())); }, 20_000, 200), 'the papers read from the syllabus in New Subject');
  const mat = must(await findOrAdvance(S, () => S.apControl(/material|folder/i, /syllabus/i)), 'the materials folder control in New Subject');
  const absRF = path.join(S.workspace, RF);
  const how = await pointAt(S, mat, absRF, new RegExp(`${esc(RF)}$|^Rising Fellow$`, 'i'), [absRF]);
  must(await until(async () => fold(await S.ap('seen', 'form')).includes(fold(noExt(base(EXAMS[0])))), 10_000, 200), `the materials placed in New Subject (${how})`);
  for (let step = 0; step < 4 && (await S.ap('formOpen')); step++) {
    const create = (await S.apFind('form', /^create( subject)?\b/i, 'button')).find((h) => !h.disabled) || (await S.apFind('form', NEXT, 'button')).find((h) => !h.disabled);
    must(create, `Create in New Subject (it shows: ${norm(await S.ap('formText')).slice(0, 160)})`);
    await S.click(create);
    await until(async () => !(await S.ap('formOpen')), 8000);
    await sleep(400);
  }
  must(await until(() => { const s = subjectOf(S.workspace); return s.page && s.units && s.materials ? s : null; }, 20_000, 200), 'the subject page with Units and Materials made by Create');
  await sleep(1500);
  // The tab the subject opened is closed, so a later sheet is not behind it.
  await S.cmd('workbench.action.closeAllEditors').catch(() => {});
}

// ── Steps a person takes on the New Plan sheet ──────────────────────────────
const PF = {
  name: /^(plan )?name\b/i, exam: /^exam( date)?\b/i, start: /^start( date)?\b/i, goal: /^hours goal\b/i, off: /^days off\b/i,
  day: (d, account) => new RegExp(`^(?=.*\\b${d}(?:${{ Mon: 'day', Tue: 'sday', Wed: 'nesday', Thu: 'rsday', Fri: 'day', Sat: 'urday', Sun: 'day' }[d]})?\\b)(?=.*\\b${account}\\b)`, 'i'),
};
const isDateCtl = (c) => /\bpx-pickfield\b/.test(c.cls) || (c.tag === 'BUTTON' && /dialog|grid/.test(c.haspopup)) || (c.tag === 'INPUT' && c.type === 'date');
const isTextField = (c) => (c.tag === 'INPUT' && /^(|text|search)$/.test(c.type) && !/\bpx-pickfield\b/.test(c.cls)) || c.tag === 'TEXTAREA';

async function typeInto(S, ctl, value) {
  await S.click(ctl);
  await S.key('Control+A');
  await S.page.keyboard.type(String(value));
  await sleep(60);
}
/**
 * Set a date field to `iso`: a text input is typed into; the app's date field
 * is opened (a click) and the date walked to in the month grid with the arrow
 * and page keys, then Enter. Returns the date the field now speaks.
 */
async function setDate(S, k, iso) {
  let c = must(await S.sb('at', k), `the date field ${k}`);
  if (c.tag === 'INPUT' && c.type === 'date') { await S.page.locator(`[data-pk="${k}"]`).fill(iso); await sleep(150); return iso; }
  if (c.tag === 'INPUT' || c.tag === 'TEXTAREA') { await typeInto(S, c, iso); await S.key('Tab'); await sleep(250); c = await S.sb('at', k); return c ? isoIn(c.value) || isoIn(c.name) : ''; }
  await S.click(c);
  must(await until(() => S.sb('pickerOpen'), 3000, 60), `the calendar of the date field "${c.name}"`);
  await sleep(150);
  for (let i = 0; i < 400; i++) {
    const f = await S.sb('focusKey');
    const at = isoIn(f?.label || f?.name);
    if (!at) throw new Error(`the calendar's focus is not on a day (${JSON.stringify(f)})`);
    if (at === iso) break;
    const gap = daysFrom(at, iso);
    await S.key(gap > 40 ? 'PageDown' : gap < -40 ? 'PageUp' : gap >= 7 ? 'ArrowDown' : gap <= -7 ? 'ArrowUp' : gap > 0 ? 'ArrowRight' : 'ArrowLeft');
    await sleep(25);
  }
  await S.key('Enter');
  await until(async () => !(await S.sb('pickerOpen')), 2000, 50);
  await sleep(300);
  c = await S.sb('at', k);
  return c ? isoIn(c.name) || isoIn(c.value) : '';
}
/** Press Next/Continue (forward) or Back (back) once; false when there is none. */
async function step(S, forward) {
  const b = (await S.find(forward ? NEXT : /^(back|previous)\b/i)).find((c) => !c.disabled);
  if (!b) return false;
  await S.click(b); await sleep(700);
  return true;
}
/** Bring the step holding what `finder` finds into view: here, then back, then forward. */
async function reach(S, finder, what) {
  let got = await finder();
  if (got) return got;
  for (let i = 0; i < 5 && !got; i++) { if (!(await step(S, false))) break; got = await finder(); }
  for (let i = 0; i < 6 && !got; i++) { if (!(await step(S, true))) break; got = await finder(); }
  return must(got, what);
}

async function openSheet(S, subject) {
  S.run('study.newPlan', subject);
  must(await until(async () => (await S.sb('formOpen')) && ((await S.field(PF.name)) || (await S.field(PF.exam))), 10_000, 80), `the New Plan sheet after study.newPlan "${subject}"`);
  await sleep(500);
}
/** Fill the sheet as a person: each field typed (or its date set), going on a step when a field is not on this one. */
async function fillSheet(S) {
  const specs = [
    { re: PF.name, v: PLAN, what: 'the Name field' }, { re: PF.exam, v: D.EXAM, what: 'the Exam date field' }, { re: PF.start, v: D.START, what: 'the Start date field' },
    { re: PF.goal, v: GOAL, what: 'the Hours goal field' }, { re: PF.off, v: OFF, what: 'the Days off before the exam field' },
    ...WEEKDAYS.flatMap((d) => [{ re: PF.day(d, 'Personal'), v: PERSONAL[d], what: `the personal hours of ${d}` }, { re: PF.day(d, 'Work'), v: WORK[d], what: `the work hours of ${d}` }]),
  ];
  const left = [...specs];
  for (let s = 0; s < 6 && left.length; s++) {
    for (const sp of [...left]) {
      const f = await S.field(sp.re);
      if (!f) continue;
      if (isDateCtl(f)) { const got = await setDate(S, f.k, String(sp.v)); if (got !== sp.v) throw new Error(`${sp.what}: set to ${sp.v}, it says ${got}`); } else await typeInto(S, f, sp.v);
      left.splice(left.indexOf(sp), 1);
    }
    if (left.length && !(await step(S, true))) break;
  }
  if (left.length) throw new Error(`could not find ${left.map((x) => x.what).join(', ')}`);
  await S.key('Tab');
  await sleep(400);
}
async function standardSaid(S) {
  const m = /Standard\s+(\d+(?:\.\d+)?)\s*h\b/i.exec(await S.sb('text'));
  return m ? Number(m[1]) : null;
}

// ── The phase blocks, read ───────────────────────────────────────────────────
const NUM = '(\\d+(?:\\.\\d+)?)';
const H = '\\s*(?:h|hrs?|hours?)\\b';
const NEED_RES = [new RegExp(`\\bneeds?\\s*:?\\s*${NUM}${H}`, 'i'), new RegExp(`${NUM}${H}\\s*needed\\b`, 'i'), new RegExp(`\\bneeded\\s*:?\\s*${NUM}${H}`, 'i')];
const HAS_RES = [new RegExp(`\\bha(?:s|ve)\\s*:?\\s*${NUM}${H}`, 'i'), new RegExp(`${NUM}${H}\\s*available\\b`, 'i'), new RegExp(`\\bavailable\\s*:?\\s*${NUM}${H}`, 'i')];
const SHORT_RE = new RegExp(`${NUM}${H}\\s*short\\b`, 'i');
const first = (res, t) => { for (const re of res) { const m = re.exec(t); if (m) return Number(m[1]); } return null; };
const ctlIso = (c) => (c ? isoIn(c.value) || isoIn(c.name) : '');
/** A phase block as the sheet shows it. */
function readBlock(b) {
  const text = b.lines.join(' · ');
  const startCtl = b.dates.find((c) => /\b(first|start|from|begin)/i.test(c.name)) || b.dates[0];
  const endCtl = b.dates.find((c) => c !== startCtl && /\b(last|end|until|to|through)\b/i.test(c.name)) || b.dates.find((c) => c !== startCtl);
  let items = null;
  if (b.items && /^\s*\d+(\.\d+)?\s*$/.test(b.items.value)) items = Number(b.items.value);
  else if (b.work) {
    const word = UNIT_WORD[b.work];
    const re = word === 'pages' ? /(\d+)\s*(?:guide\s+)?pages?\b/i : word === 'problems' ? /(\d+)\s*(?:hard\s+|mixed\s+)?problems?\b/i : /(\d+)\s*(?:practice\s+)?exams?\b/i;
    const m = re.exec(text); items = m ? Number(m[1]) : null;
  }
  const minutes = b.minutes && /^\s*\d+(\.\d+)?\s*$/.test(b.minutes.value) ? Number(b.minutes.value) : null;
  const shortM = SHORT_RE.exec(text);
  return {
    name: b.name, work: b.work, first: ctlIso(startCtl), last: ctlIso(endCtl), items, minutes,
    need: first(NEED_RES, text), has: first(HAS_RES, text), fits: /\bfits\b/i.test(text), short: shortM ? Number(shortM[1]) : null,
    keys: { work: b.workCtl?.k, first: startCtl?.k, last: endCtl?.k, minutes: b.minutes?.k, remove: b.remove?.k, name: b.nameCtl?.k },
    spoken: { work: b.workCtl?.spoken, first: startCtl?.spoken, last: endCtl?.spoken, minutes: b.minutes?.spoken, remove: b.remove?.spoken, name: b.nameCtl?.spoken },
    broken: b.broken || '', text: text.slice(0, 300),
  };
}
async function blocks(S) { return (await S.sb('phases')).map(readBlock); }
const brief = (r) => `${r.name || '?'} [${r.work || '?'}] ${r.first || '?'}..${r.last || '?'} items ${r.items} x ${r.minutes} min; needs ${r.need} h, has ${r.has} h, ${r.fits ? 'Fits' : r.short !== null ? `${r.short} h short` : 'no fit said'}`;
/** Wait for the phase blocks to be on the sheet and settle (each with its numbers); reach them by Back or Next. */
async function settledBlocks(S, ms = 25_000) {
  await reach(S, async () => ((await S.sb('phases')).length ? true : null), 'any phase block on the sheet (a Work control with two date fields)').catch(() => null);
  let last = ''; let lastChange = Date.now(); const end = Date.now() + ms;
  for (;;) {
    const rows = await blocks(S);
    const now = JSON.stringify(rows.map(brief));
    if (now !== last) { last = now; lastChange = Date.now(); }
    const complete = rows.length && rows.every((r) => r.need !== null && r.has !== null);
    if ((complete && Date.now() - lastChange > 1500) || Date.now() > end) return rows;
    await sleep(250);
  }
}
/** What is wrong with a phase's numbers, against the material and the plan's days. */
function judgeBlock(r, breakDates = []) {
  const out = [];
  if (r.broken) return [r.broken];
  if (!WORKS.includes(r.work)) out.push(`Work "${r.work}"`);
  if (!r.name) out.push('no name');
  if (!r.first || !r.last || r.last < r.first) out.push(`dates ${r.first}..${r.last}`);
  const want = HOLDS[r.work];
  if (r.items !== want) out.push(`holds ${r.items}, the subject has ${want} ${UNIT_WORD[r.work] || ''}`);
  if (!(r.minutes > 0)) out.push(`minutes ${r.minutes}`);
  const need = (want || 0) * (r.minutes || 0) / 60;
  const has = r.first && r.last ? hasOf(r.first, r.last, breakDates) : null;
  if (r.need === null || Math.abs(r.need - need) > 0.5) out.push(`needs ${r.need} h, ${want} x ${r.minutes} / 60 = ${Math.round(need * 100) / 100}`);
  if (r.has === null || has === null || Math.abs(r.has - has) > 0.5) out.push(`has ${r.has} h, its days have ${has}`);
  if (has !== null) {
    const close = Math.abs(need - has) <= 0.5;
    if (need <= has && !close && (!r.fits || r.short !== null)) out.push(`needs ${need} <= has ${has}, not "Fits" alone`);
    if (need > has && !close && (r.fits || r.short === null || Math.abs(r.short - (need - has)) > 1)) out.push(`${r.short === null ? 'no' : r.short} h short said, ${Math.round((need - has) * 100) / 100} short`);
    if (close && !r.fits && r.short === null) out.push('neither Fits nor short');
  }
  return out;
}
const judgeAll = (rows, breakDates = []) => rows.flatMap((r, i) => judgeBlock(r, breakDates).map((p) => `${i + 1} ${r.name || r.work}: ${p}`));
const needOf = (r) => (HOLDS[r.work] || 0) * (r.minutes || 0) / 60;

/** Pick a Work in a phase block's Work control, as a person: a select's option, or the dropdown opened and its option clicked. */
async function setWork(S, k, work) {
  const c = must(await S.sb('at', k), 'the phase\'s Work control');
  if (c.tag === 'SELECT') { await S.page.locator(`[data-pk="${k}"]`).selectOption({ label: work }); await sleep(500); return; }
  if (c.tag === 'INPUT') { await typeInto(S, c, work); await S.key('Tab'); await sleep(500); return; }
  // Reading the control's point can scroll the sheet to bring it into view; the scroll
  // event is dispatched a frame later, and a kit dropdown closes its list on a scroll
  // that moves it. Let that scroll land before the click, then read the point again,
  // so the click does not open a list the probe's own scroll then shuts.
  await S.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
  await sleep(100);
  const at = must(await S.sb('at', k), 'the phase\'s Work control');
  await S.click(at);
  const opt = must(await until(async () => (await S.sb('options')).find((o) => o.name.toLowerCase() === work.toLowerCase()), 3000, 80), `the option ${work} of the Work control`);
  await S.click(opt);
  await sleep(600);
}
async function setMinutes(S, k, v) {
  await typeInto(S, must(await S.sb('at', k), 'the phase\'s minutes field'), v);
  await S.key('Tab');
  await sleep(600);
}
async function openCheck(S) {
  const showing = async () => (await S.sb('dayRows')).filter((t) => datesIn(t).length === 1).length > 0;
  if (await showing()) return true;
  const c = await reach(S, async () => ((await S.find(/^check every day\b/i)).find((x) => !x.disabled) || ((await showing()) ? 'shown' : null)), 'the Check Every Day control').catch(() => null);
  if (c && c !== 'shown') { await S.click(c); await sleep(900); }
  return showing();
}
/** The day list against the phases: each study day inside a phase names it and has its hours; off days rest; break days their break. */
async function dayListAgainst(S, rows, breaks) {
  const lines = (await S.sb('dayRows')).filter((t) => datesIn(t).length === 1);
  const problems = [];
  let checked = 0;
  const breakOf = (d) => breaks.find((b) => d >= b.start && d <= b.end);
  for (const d of D.PLAN_DAYS) {
    const mine = lines.filter((t) => datesIn(t)[0] === d);
    if (mine.length !== 1) { problems.push(`${d}: ${mine.length} lines`); continue; }
    const t = mine[0];
    const br = breakOf(d);
    if (br) { if (!new RegExp(`\\b${esc(br.name)}\\b`, 'i').test(t) || hoursIn(t).some((h) => h > 0)) problems.push(`${d} (${br.name}): "${t.slice(0, 80)}"`); continue; }
    if (D.OFF_DAYS.includes(d)) { if (!/\b(rest|off)\b/i.test(t) || hoursIn(t).some((h) => h > 0)) problems.push(`${d} (a day off): "${t.slice(0, 80)}"`); continue; }
    const ph = rows.find((r) => r.first && r.last && d >= r.first && d <= r.last);
    if (!ph) continue;
    checked++;
    if (!ph.name || !t.toLowerCase().includes(ph.name.toLowerCase()) || !hoursIn(t).includes(hoursOf(d))) problems.push(`${d} (${ph.name || '?'}, ${hoursOf(d)} h): "${t.slice(0, 80)}"`);
  }
  return { ok: problems.length === 0 && checked > 0, checked, lines: lines.length, problems };
}
/** Create: on the sheet, or after steps. */
async function pressCreate(S) {
  const pressed = [];
  for (let i = 0; i < 4; i++) {
    const create = (await S.find(/^create( plan)?$/i)).find((c) => !c.disabled);
    if (create) { await S.click(create); pressed.push('Create'); return pressed; }
    const nx = (await S.find(/^(check every day|next|continue|review)\b/i)).find((c) => !c.disabled);
    if (!nx) { pressed.push('no Create'); return pressed; }
    await S.click(nx); pressed.push(nx.name); await sleep(700);
  }
  return pressed;
}
async function waitMade(S, subject = SUBJECT) {
  return until(() => { const p = planOf(S.workspace, subject); return wholePlan(p) && daysIn(S.workspace, p).length >= D.PLAN_DAYS.length ? p : null; }, 40_000, 200);
}
/** Add a break with its name and dates (the Add a Break control, as the breaks piece made it). */
async function addBreak(S, b) {
  const add = await reach(S, async () => (await S.find(/^add (a )?break\b/i)).find((c) => !c.disabled), 'the Add a Break control');
  const before = new Set((await S.sb('controls')).map((c) => c.k));
  await S.click(add);
  await sleep(500);
  const fresh = (await S.sb('controls')).filter((c) => !before.has(c.k));
  const text = must(fresh.find(isTextField), 'the new break\'s name field');
  const dates = fresh.filter(isDateCtl);
  if (dates.length < 2) throw new Error(`the new break has ${dates.length} date fields`);
  await typeInto(S, must(await S.sb('at', text.k), 'the break\'s name field'), b.name);
  const s1 = await setDate(S, dates[0].k, b.start);
  const s2 = await setDate(S, dates[1].k, b.end);
  return [s1, s2];
}
/** The chat's tool that sets one cell of a row. */
async function setProp(S, pageId, propertyName, value) {
  const out = await S.tool('canvas_set_page_property', { pageId, propertyName, value });
  if (/not set|not found|threw|no tool|cannot|is required|not in any database|no property|unknown|invalid/i.test(out)) throw new Error(`canvas_set_page_property ${propertyName} = ${JSON.stringify(value)}: ${out.slice(0, 160)}`);
}
/** Wait until `ok()` holds and the Tasks have not changed for 2.5 s. */
async function settledTasks(S, p, ok, ms = 30_000) {
  const end = Date.now() + ms;
  let last = ''; let lastChange = Date.now();
  for (;;) {
    const now = JSON.stringify(tasksByDate(S.workspace, p));
    if (now !== last) { last = now; lastChange = Date.now(); }
    let good = false;
    try { good = !!ok(); } catch { good = false; }
    if (good && Date.now() - lastChange >= 2500) return true;
    if (Date.now() >= end) return good;
    await sleep(250);
  }
}

// ── The phases of this probe ─────────────────────────────────────────────────
const PHASES = [];
const phase = (n, title, checks, fn) => PHASES.push({ n, title, checks, fn });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}
const standardAll = () => D.STUDY_DAYS.reduce((n, d) => n + hoursOf(d), 0);

phase(0, 'The ground the checks stand on (the app as it is today; none of it is new)', {
  '0.1': `the base made by the app: Units Mack (1994), Venter, Clark, Goldfarb (2010) in order, each holding its guide PDF; Materials holding the 3 practice exams; Worksheets' bank ${PROBLEMS} problems (Mack1994 6, Venter 4, Clark 5), ${HARD} rated Hard; the subject "${BARE}" made`,
  '0.2': 'the New Plan sheet opens on the subject; filled, its totals say Standard N h, N the week over the plan less the 3 days off',
  '0.3': 'Create makes the plan: a Days row a date, a Study phase from the start, and "Days off" Rest',
  '0.4': `with one Study phase (today "Start to exam"; once phases are proposed, the longest, the others made Rest) set to Work Read by the chat's tool, Days' Tasks read every guide: Mack 12, Venter 8, Clark 10, Goldfarb 6 pages (${PAGES}): Study finds these page counts`,
  '0.5': 'Work Problems: Tasks give Mack (1994) 6, Venter 4, Clark 5 problems: Study sees the bank\'s problems as the units\'',
  '0.6': `Work Hard Ones: Tasks add to ${HARD} hard problems`,
  '0.7': 'Work Practice Exams: each of the 3 practice exams on one day',
}, async (S, c) => {
  const ws = S.workspace;
  await check(c, '0.1', async () => {
    const s = subjectOf(ws);
    const units = s.units ? rowsOf(ws, s.units.id).sort((a, b) => num(a.values.Order) - num(b.values.Order)) : [];
    const guidesIn = units.map((u, i) => !!PAPERS[i] && fold(JSON.stringify(u.values)).includes(fold(noExt(base(PAPERS[i].guide)))));
    const mats = s.materials ? rowsOf(ws, s.materials.id) : [];
    const exams = EXAMS.map((f) => mats.some((r) => fold(JSON.stringify(r)).includes(fold(noExt(base(f))))));
    const bank = bankOf(ws);
    const by = Object.fromEntries(PAPERS.filter((p) => p.bank).map((p) => [p.bank, bank.filter((b) => fold(b.paper) === fold(p.bank)).length]));
    const ok = units.length === PAPERS.length && units.every((u, i) => norm(u.title) === PAPERS[i].name) && guidesIn.every(Boolean) && exams.every(Boolean)
      && bank.length === PROBLEMS && PAPERS.filter((p) => p.bank).every((p) => by[p.bank] === p.problems) && hardOf(ws).length === HARD && !!subjectOf(ws, BARE).page;
    return [ok, { units: units.map((u) => u.title), guidesIn, exams, bank: by, hard: hardOf(ws).length, bare: !!subjectOf(ws, BARE).page }];
  });
  await openSheet(S, SUBJECT);
  await fillSheet(S);
  await check(c, '0.2', async () => {
    const said = await standardSaid(S);
    await S.shot('ground-sheet');
    return [said === standardAll(), { said, want: standardAll() }];
  });
  let p = null;
  await check(c, '0.3', async () => {
    const pressed = await pressCreate(S);
    p = must(await waitMade(S), `the plan made by Create (${pressed.join(' > ')})`);
    await sleep(2000);
    const ph = phasesIn(ws, p);
    const first = ph.find((x) => x.kind === 'Study' && x.start === D.START);
    const off = ph.find((x) => x.title === 'Days off');
    const d = daysIn(ws, p);
    return [d.length === D.PLAN_DAYS.length && !!first && !!off && off.kind === 'Rest', { days: d.length, phases: ph.map((x) => `${x.title} ${x.kind} ${x.start}..${x.end}`) }];
  });
  // The one Study phase the ground places through: today "Start to exam"; with several, the longest, the others made Rest (once).
  let kept = null;
  const whole = async () => {
    if (kept) return kept;
    const st = must(p, 'the plan').phases && phasesIn(ws, p).filter((x) => x.kind === 'Study');
    must(st.length, 'a Study phase');
    kept = [...st].sort((a, b) => daysFrom(b.start, b.end) - daysFrom(a.start, a.end))[0];
    for (const x of st) if (x !== kept) await setProp(S, x.pageId, 'Kind', 'Rest');
    return kept;
  };
  const study = () => daysIn(ws, p).filter((d) => d.type === 'Study');
  await check(c, '0.4', async () => {
    await setProp(S, (await whole()).pageId, 'Work', 'Read');
    const want = Object.fromEntries(PAPERS.map((x) => [x.name, x.pages]));
    await settledTasks(S, p, () => sameCounts(readPages(study()), want));
    return [sameCounts(readPages(study()), want), { pages: readPages(study()), sample: study().slice(0, 3).map((d) => d.tasks) }];
  });
  await check(c, '0.5', async () => {
    await setProp(S, (await whole()).pageId, 'Work', 'Problems');
    const want = Object.fromEntries(PAPERS.filter((x) => x.problems).map((x) => [x.name, x.problems]));
    await settledTasks(S, p, () => sameCounts(problemCounts(study()), want));
    return [sameCounts(problemCounts(study()), want), { problems: problemCounts(study()), sample: study().slice(0, 3).map((d) => d.tasks) }];
  });
  await check(c, '0.6', async () => {
    await setProp(S, (await whole()).pageId, 'Work', 'Hard Ones');
    await settledTasks(S, p, () => hardCount(study()) === HARD);
    return [hardCount(study()) === HARD, { hard: hardCount(study()), sample: study().slice(0, 3).map((d) => d.tasks) }];
  });
  await check(c, '0.7', async () => {
    await setProp(S, (await whole()).pageId, 'Work', 'Practice Exams');
    const ok = () => Object.values(examPlaces(study())).every((x) => x.length === 1);
    await settledTasks(S, p, ok);
    return [ok(), examPlaces(study())];
  });
});

phase(1, 'The phases proposed, changed, checked every day and made (1, 2, 3, 4, 5, 7)', {
  P1: 'once the dates are given the sheet proposes phases: their Works distinct, in study order (Read, Notes, Problems, Mixed, Hard Ones, Practice Exams), Read, Problems and Practice Exams among them, each with a name',
  P2: `each proposed phase holds what the subject has for its Work: ${PAGES} pages (Read, Notes), ${PROBLEMS} problems (Problems, Mixed), ${HARD} (Hard Ones), ${EXAMS.length} exams (Practice Exams)`,
  P3: 'each proposed phase shows its first and last day, its minutes, needs = items x minutes / 60, has = its study days\' Standard hours, and Fits or N h short as those give',
  P4: 'the proposed phases run one after another without gap or overlap from the plan\'s start to the last study day before the days off',
  P5: 'each proposed phase is sized in proportion to what it needs: at every boundary the hours before it are within 4 h of the whole\'s hours times the share the phases before it need',
  P6: 'the sheet cancelled makes nothing, and opened again it proposes the same phases (Work, items, dates)',
  A1: 'every phase control (Work, first day, last day, minutes, Remove; the name field if any) and the Add Phase control take the focus by Tab and have names; the phases\' names differ and each kind of control is named apart in each phase',
  C1: 'Check Every Day shows each study day with its phase\'s name and its hours; the days off as rest',
  E1: 'the Read phase\'s minutes raised by 7: its needs follow (items x new minutes / 60), and its fit; every phase\'s numbers hold',
  E2: 'the longest phase ends 3 days earlier (its last day set in its date field): its has follows (the hours of its new days), and its fit',
  E6: 'Add Phase adds a phase; set to Mixed, the 3 freed days, 10 minutes: it holds the subject\'s problems, needs and has follow, and the fit',
  E3: 'the Problems phase\'s Work set to Hard Ones holds the hard problems and its needs follow; set back to Problems it holds every problem again',
  E4: 'the Practice Exams phase\'s minutes set so it needs 10 h more than it has: it says "N h short" with N its needs less its has',
  E5: 'Remove takes a phase off the sheet; the others stay with their dates and numbers',
  E7: 'a break "Dentist" on the Problems phase\'s 2nd and 3rd days lowers that phase\'s has by those days\' hours; every phase\'s numbers hold',
  C2: 'after the changes, Check Every Day shows each study day with the name of the phase that now holds it; the break\'s days as Dentist with no hours',
  N1: 'nothing is made before Create: no plan in Study\'s database, no new canvas page',
  K1: 'after Create, Phases has a Study row for each phase on the sheet: titled with its name, Start, End, Work, Items and Minutes per Item as shown; no other Study row',
  K2: 'there is no "Start to exam" phase',
  K3: 'Days: each study day inside a phase is Study with that phase\'s name; the break\'s days Rest',
  K4: `Days' Tasks come from the phases: the Read phase's days read every unit's guide pages (${PAGES} in all, "Read <unit>, pages a to b"), the Practice Exams phase holds each exam once, every Study phase has a day with tasks`,
}, async (S, c) => {
  const ws = S.workspace;
  const pages0 = pageCount(ws);
  // Twice: opened, read, cancelled; opened again.
  await openSheet(S, SUBJECT);
  await fillSheet(S);
  const firstLook = await settledBlocks(S);
  await S.shot('proposed-first');
  const cancel = await reach(S, async () => (await S.find(/^cancel$/i)).find((x) => !x.disabled), 'the Cancel button').catch(() => null);
  if (cancel) { await S.click(cancel); await until(async () => !(await S.sb('formOpen')), 5000); }
  await sleep(1500);
  const madeAfterCancel = { plans: studyPlans(ws), pages: [pages0, pageCount(ws)] };
  await openSheet(S, SUBJECT);
  await fillSheet(S);
  let rows = await settledBlocks(S);
  await S.shot('proposed');
  console.log(`[probe] proposed: ${rows.length ? rows.map(brief).join(' | ') : 'none'}`);
  const show = () => rows.map(brief);
  c('P6', firstLook.length > 0 && !!cancel && madeAfterCancel.plans === 0 && madeAfterCancel.pages[1] === pages0
    && JSON.stringify(firstLook.map((r) => [r.work, r.items, r.first, r.last])) === JSON.stringify(rows.map((r) => [r.work, r.items, r.first, r.last])),
  { first: firstLook.map(brief), again: show(), cancelled: !!cancel, madeAfterCancel });
  await check(c, 'P1', async () => {
    const works = rows.map((r) => r.work);
    const idx = works.map((w) => WORKS.indexOf(w));
    const ordered = idx.every((v, i) => v >= 0 && (i === 0 || v > idx[i - 1]));
    const sorted = [...rows].sort((a, b) => (a.first < b.first ? -1 : 1)).map((r) => r.work);
    return [rows.length > 0 && ordered && JSON.stringify(sorted) === JSON.stringify(works) && ['Read', 'Problems', 'Practice Exams'].every((w) => works.includes(w)) && rows.every((r) => r.name && !r.broken), { works, byDate: sorted, names: rows.map((r) => r.name), broken: rows.filter((r) => r.broken).map((r) => r.broken) }];
  });
  c('P2', rows.length > 0 && rows.every((r) => r.items === HOLDS[r.work]), rows.map((r) => `${r.work}: ${r.items} (want ${HOLDS[r.work]})`));
  c('P3', rows.length > 0 && judgeAll(rows).length === 0, { problems: judgeAll(rows).slice(0, 8), rows: show() });
  await check(c, 'P4', async () => {
    const s = [...rows].sort((a, b) => (a.first < b.first ? -1 : 1));
    const out = [];
    if (!s.length) out.push('no phases');
    else {
      if (s[0].first !== D.START) out.push(`the first starts ${s[0].first}, the plan ${D.START}`);
      if (s[s.length - 1].last !== D.LAST_STUDY) out.push(`the last ends ${s[s.length - 1].last}, the last study day is ${D.LAST_STUDY}`);
      for (let i = 1; i < s.length; i++) if (s[i].first !== addDays(s[i - 1].last, 1)) out.push(`${s[i].name} starts ${s[i].first}, ${s[i - 1].name} ends ${s[i - 1].last}`);
      for (const r of s) if (!r.first || !r.last || r.last < r.first) out.push(`${r.name}: ${r.first}..${r.last}`);
    }
    return [out.length === 0, { problems: out, rows: s.map((r) => `${r.name} ${r.first}..${r.last}`), start: D.START, lastStudy: D.LAST_STUDY }];
  });
  await check(c, 'P5', async () => {
    const s = [...rows].sort((a, b) => (a.first < b.first ? -1 : 1));
    const needs = s.map(needOf);
    const total = needs.reduce((a, b) => a + b, 0);
    const whole = standardAll();
    const out = [];
    let cumNeed = 0;
    for (let i = 0; i < s.length - 1; i++) {
      cumNeed += needs[i];
      const ideal = total ? (whole * cumNeed) / total : 0;
      const before = hasOf(D.START, s[i].last);
      if (Math.abs(before - ideal) > LONGEST_DAY + 0.01) out.push(`after ${s[i].name}: ${before} h, in proportion ${Math.round(ideal * 10) / 10} h`);
    }
    return [s.length > 1 && total > 0 && out.length === 0, { problems: out, needs: s.map((r, i) => `${r.name} ${Math.round(needs[i] * 10) / 10} h needed, ${r.first ? hasOf(r.first, r.last) : '?'} h had`), whole }];
  });
  await check(c, 'A1', async () => {
    must(rows.length, 'the proposed phases');
    const add = (await S.find(/^add (a )?(study )?phase\b/i)).find((x) => !x.disabled);
    const keys = []; const missingCtl = [];
    rows.forEach((r, i) => { for (const kind of ['work', 'first', 'last', 'minutes', 'remove']) { if (r.keys[kind]) keys.push({ k: r.keys[kind], what: `${i + 1} ${kind}`, spoken: r.spoken[kind] }); else missingCtl.push(`${i + 1} ${kind}`); } if (r.keys.name) keys.push({ k: r.keys.name, what: `${i + 1} name`, spoken: r.spoken.name }); });
    if (add) keys.push({ k: add.k, what: 'Add Phase', spoken: add.name }); else missingCtl.push('Add Phase');
    const unnamed = keys.filter((x) => !norm(x.spoken)).map((x) => x.what);
    await S.sb('focusFirstField');
    const reached = new Set();
    for (let i = 0; i < 260; i++) { await S.key('Tab'); const f = await S.sb('focusKey'); if (f?.k) reached.add(f.k); }
    const missed = keys.filter((x) => !reached.has(x.k)).map((x) => x.what);
    const apart = [];
    for (const kind of ['work', 'first', 'last', 'minutes', 'remove']) {
      const names = rows.map((r) => norm(r.spoken[kind]).toLowerCase()).filter(Boolean);
      if (new Set(names).size !== names.length) apart.push(`${kind}: ${names.join(' / ')}`);
    }
    const phaseNames = rows.map((r) => r.name.toLowerCase());
    if (new Set(phaseNames).size !== phaseNames.length) apart.push(`phase names: ${phaseNames.join(' / ')}`);
    return [missingCtl.length === 0 && unnamed.length === 0 && missed.length === 0 && apart.length === 0, { missingControls: missingCtl, unnamed, notReachedByTab: missed, notToldApart: apart }];
  }).catch(() => {});
  if (!(await S.sb('formOpen'))) { await openSheet(S, SUBJECT); await fillSheet(S); }
  await check(c, 'C1', async () => {
    rows = await settledBlocks(S, 8000);
    const shownList = await openCheck(S);
    await S.shot('check-every-day');
    const l = await dayListAgainst(S, rows, []);
    return [shownList && rows.length > 0 && l.ok, { listShown: shownList, phases: rows.length, checked: l.checked, lines: l.lines, problems: l.problems.slice(0, 6) }];
  });
  rows = await settledBlocks(S, 8000);
  const find = (work) => rows.findIndex((r) => r.work === work);
  const breaks = [];
  const breakDates = () => breaks.flatMap((b) => range(b.start, b.end));
  // E1: the Read phase's minutes.
  await check(c, 'E1', async () => {
    const i = must(find('Read') >= 0 ? String(find('Read')) : '', 'the Read phase'); const r = rows[Number(i)];
    const to = (r.minutes || 0) + 7;
    await setMinutes(S, must(r.keys.minutes, 'the Read phase\'s minutes field'), to);
    rows = await settledBlocks(S, 8000);
    const now = rows[Number(i)];
    return [now && now.minutes === to && now.work === 'Read' && judgeAll(rows).length === 0, { typed: to, now: now && brief(now), problems: judgeAll(rows).slice(0, 6) }];
  });
  // E2: the longest phase ends 3 days earlier.
  let gap = null;
  await check(c, 'E2', async () => {
    must(rows.length, 'the phases');
    const i = rows.map((r, j) => [j, r.first && r.last ? daysFrom(r.first, r.last) : -1]).sort((a, b) => b[1] - a[1])[0][0];
    const r = rows[i];
    if (daysFrom(r.first, r.last) < 4) throw new Error(`the longest phase has ${daysFrom(r.first, r.last) + 1} days`);
    const to = addDays(r.last, -3);
    const said = await setDate(S, must(r.keys.last, 'its last day field'), to);
    rows = await settledBlocks(S, 8000);
    const now = rows.find((x) => x.first === r.first && x.work === r.work);
    gap = { start: addDays(to, 1), end: r.last };
    return [said === to && !!now && now.last === to && judgeAll(rows).length === 0 && now.has === hasOf(now.first, to), { set: to, fieldSays: said, now: now && brief(now), problems: judgeAll(rows).slice(0, 6) }];
  });
  // E6: a phase added in the freed days.
  let addedAt = null;
  await check(c, 'E6', async () => {
    must(gap, 'the days E2 freed');
    const before = rows.map((r) => `${r.work}|${r.first}|${r.last}`);
    const n0 = rows.length;
    const add = must((await S.find(/^add (a )?(study )?phase\b/i)).find((x) => !x.disabled), 'the Add Phase control');
    await S.click(add);
    await sleep(800);
    rows = await settledBlocks(S, 8000);
    let i = rows.findIndex((r) => !before.includes(`${r.work}|${r.first}|${r.last}`));
    if (rows.length !== n0 + 1 || i < 0) throw new Error(`Add Phase gave ${rows.length} phases, ${n0} before`);
    if (rows[i].work !== 'Mixed') { await setWork(S, rows[i].keys.work, 'Mixed'); rows = await settledBlocks(S, 8000); i = rows.findIndex((r) => !before.includes(`${r.work}|${r.first}|${r.last}`)); }
    const fresh = () => rows[rows.findIndex((r) => !before.includes(`${r.work}|${r.first}|${r.last}`))] || rows[i];
    const s1 = await setDate(S, fresh().keys.first, gap.start); rows = await settledBlocks(S, 8000);
    const s2 = await setDate(S, fresh().keys.last, gap.end); rows = await settledBlocks(S, 8000);
    if (fresh().first !== gap.start) { await setDate(S, fresh().keys.first, gap.start); rows = await settledBlocks(S, 8000); }
    await setMinutes(S, fresh().keys.minutes, 10);
    rows = await settledBlocks(S, 8000);
    const now = rows.find((r) => r.work === 'Mixed' && r.first === gap.start && r.last === gap.end);
    addedAt = now ? `${now.work}|${now.first}|${now.last}` : null;
    await S.shot('phase-added');
    return [!!now && now.minutes === 10 && now.items === PROBLEMS && judgeAll(rows).length === 0, { set: [s1, s2], now: now ? brief(now) : rows.map(brief), problems: judgeAll(rows).slice(0, 6) }];
  });
  // E3: Work changed and back.
  await check(c, 'E3', async () => {
    const i = find('Problems');
    if (i < 0) throw new Error('no Problems phase');
    const at = `${rows[i].first}|${rows[i].last}`;
    await setWork(S, rows[i].keys.work, 'Hard Ones');
    rows = await settledBlocks(S, 8000);
    const hard = rows.find((r) => `${r.first}|${r.last}` === at && r.work === 'Hard Ones');
    const okHard = !!hard && hard.items === HARD && judgeBlock(hard, breakDates()).length === 0;
    if (hard) await setWork(S, hard.keys.work, 'Problems');
    rows = await settledBlocks(S, 8000);
    const back = rows.find((r) => `${r.first}|${r.last}` === at && r.work === 'Problems');
    return [okHard && !!back && back.items === PROBLEMS && judgeAll(rows, breakDates()).length === 0, { asHardOnes: hard ? brief(hard) : 'not found', back: back ? brief(back) : 'not found', problems: judgeAll(rows, breakDates()).slice(0, 6) }];
  });
  // E4: the Practice Exams phase made short.
  await check(c, 'E4', async () => {
    const i = find('Practice Exams');
    if (i < 0) throw new Error('no Practice Exams phase');
    const r = rows[i];
    const has = hasOf(r.first, r.last, breakDates());
    const minutes = Math.ceil(((has + 10) * 60) / EXAMS.length);
    await setMinutes(S, r.keys.minutes, minutes);
    rows = await settledBlocks(S, 8000);
    const now = rows.find((x) => x.work === 'Practice Exams');
    const want = (EXAMS.length * minutes) / 60 - has;
    await S.shot('phase-short');
    return [!!now && now.minutes === minutes && now.short !== null && Math.abs(now.short - want) <= 1 && !now.fits && judgeAll(rows, breakDates()).length === 0, { minutes, now: now ? brief(now) : 'not found', wantShort: Math.round(want * 10) / 10, problems: judgeAll(rows, breakDates()).slice(0, 6) }];
  });
  // E5: a phase removed.
  await check(c, 'E5', async () => {
    let i = rows.findIndex((r) => ['Notes', 'Mixed', 'Hard Ones'].includes(r.work) && `${r.work}|${r.first}|${r.last}` !== addedAt);
    if (i < 0) i = rows.findIndex((r) => `${r.work}|${r.first}|${r.last}` === addedAt);
    if (i < 0) throw new Error('no phase to remove');
    const gone = `${rows[i].work}|${rows[i].first}|${rows[i].last}`;
    const stay = rows.filter((_, j) => j !== i).map((r) => `${r.work}|${r.first}|${r.last}`);
    await S.click(must(await S.sb('at', must(rows[i].keys.remove, 'its Remove button')), 'its Remove button on screen'));
    await sleep(700);
    rows = await settledBlocks(S, 8000);
    const now = rows.map((r) => `${r.work}|${r.first}|${r.last}`);
    if (gone === addedAt) addedAt = null;
    return [rows.length === stay.length && !now.includes(gone) && stay.every((x) => now.includes(x)) && judgeAll(rows, breakDates()).length === 0, { removed: gone, now, problems: judgeAll(rows, breakDates()).slice(0, 6) }];
  });
  // E7: a break inside the Problems phase.
  await check(c, 'E7', async () => {
    const i = find('Problems');
    if (i < 0) throw new Error('no Problems phase');
    const r = rows[i];
    const b = { name: 'Dentist', start: addDays(r.first, 1), end: addDays(r.first, Math.min(2, Math.max(1, daysFrom(r.first, r.last)))) };
    const before = r.has;
    const set = await addBreak(S, b);
    breaks.push(b);
    rows = await settledBlocks(S, 8000);
    const now = rows.find((x) => x.work === 'Problems' && x.first === r.first);
    const want = hasOf(r.first, r.last, breakDates());
    return [set[0] === b.start && set[1] === b.end && !!now && now.has === want && want < (before ?? Infinity) && judgeAll(rows, breakDates()).length === 0, { break: b, set, hasBefore: before, now: now ? brief(now) : 'not found', want, problems: judgeAll(rows, breakDates()).slice(0, 6) }];
  });
  rows = await settledBlocks(S, 8000);
  await S.shot('phases-changed');
  await check(c, 'C2', async () => {
    const shownList = await openCheck(S);
    const l = await dayListAgainst(S, rows, breaks);
    return [shownList && rows.length > 0 && l.ok, { listShown: shownList, checked: l.checked, problems: l.problems.slice(0, 6) }];
  });
  rows = await settledBlocks(S, 8000);
  const atCreate = rows.map((r) => ({ ...r }));
  console.log(`[probe] at Create: ${atCreate.length ? atCreate.map(brief).join(' | ') : 'no phases'}`);
  await check(c, 'N1', async () => {
    await sleep(1000);
    return [atCreate.length > 0 && studyPlans(ws) === 0 && pageCount(ws) === pages0 && (await S.sb('formOpen')), { phases: atCreate.length, plans: studyPlans(ws), pages: [pages0, pageCount(ws)] }];
  });
  const pressed = await pressCreate(S);
  const p = await waitMade(S);
  if (p) await sleep(2500);
  await check(c, 'K1', async () => {
    must(p, `the plan made by Create (${pressed.join(' > ')})`);
    const ph = phasesIn(ws, p);
    const studyRows = ph.filter((x) => x.kind === 'Study');
    const out = [];
    for (const r of atCreate) {
      const row = studyRows.find((x) => x.title === r.name);
      if (!row) { out.push(`no Study row "${r.name}"`); continue; }
      if (row.start !== r.first || row.end !== r.last) out.push(`${r.name}: ${row.start}..${row.end}, the sheet ${r.first}..${r.last}`);
      if (row.work !== r.work) out.push(`${r.name}: Work ${row.work}, the sheet ${r.work}`);
      if (num(row.items) !== HOLDS[r.work]) out.push(`${r.name}: Items ${row.items}, the sheet holds ${HOLDS[r.work]}`);
      if (num(row.minutes) !== r.minutes) out.push(`${r.name}: Minutes per Item ${row.minutes}, the sheet ${r.minutes}`);
    }
    if (studyRows.length !== atCreate.length) out.push(`${studyRows.length} Study rows, ${atCreate.length} phases on the sheet`);
    return [atCreate.length > 0 && out.length === 0, { problems: out, phases: ph.map((x) => `${x.title} ${x.kind} ${x.start}..${x.end} ${x.work} ${x.items}x${x.minutes}`) }];
  });
  await check(c, 'K2', async () => {
    must(p, 'the plan made by Create');
    const ph = phasesIn(ws, p);
    return [atCreate.length > 0 && !ph.some((x) => x.title === 'Start to exam'), ph.map((x) => x.title)];
  });
  await check(c, 'K3', async () => {
    must(p, 'the plan made by Create');
    const days = daysIn(ws, p);
    const out = [];
    const bd = new Set(breakDates());
    for (const d of days) {
      if (bd.has(d.date)) { if (d.type !== 'Rest' || d.planned > 0) out.push(`${d.date} (Dentist): ${d.type} ${d.planned}`); continue; }
      if (D.OFF_DAYS.includes(d.date)) continue;
      const r = atCreate.find((x) => d.date >= x.first && d.date <= x.last);
      if (r && (d.type !== 'Study' || d.phase !== r.name)) out.push(`${d.date}: ${d.type} "${d.phase}", want Study "${r.name}"`);
    }
    return [atCreate.length > 0 && days.length === D.PLAN_DAYS.length && out.length === 0, { days: days.length, problems: out.slice(0, 8) }];
  });
  await check(c, 'K4', async () => {
    must(p, 'the plan made by Create');
    const read = atCreate.find((r) => r.work === 'Read');
    const exams = atCreate.find((r) => r.work === 'Practice Exams');
    const of = (r) => (r ? daysIn(ws, p).filter((d) => d.type === 'Study' && d.date >= r.first && d.date <= r.last) : []);
    const want = Object.fromEntries(PAPERS.map((x) => [x.name, x.pages]));
    await settledTasks(S, p, () => !!read && sameCounts(readPages(of(read)), want));
    const pages = readPages(of(read));
    const placed = examPlaces(of(exams));
    const empty = atCreate.filter((r) => !of(r).some((d) => norm(d.tasks))).map((r) => r.name);
    return [!!read && !!exams && sameCounts(pages, want) && Object.values(placed).every((x) => x.length === 1) && empty.length === 0, { readPages: pages, exams: placed, phasesWithNoTasks: empty, sample: of(read).slice(0, 2).map((d) => d.tasks) }];
  });
});

phase(2, 'A subject with no material (6)', {
  Z1: `New Plan on "${BARE}", the dates given, says on the sheet that no material was found`,
  '0.8': `Create keeps today's single phase: "${BARE}"'s plan has one Study phase "Start to exam" from the plan's start`,
}, async (S, c) => {
  const ws = S.workspace;
  await openSheet(S, BARE);
  await fillSheet(S);
  await sleep(2500);
  await check(c, 'Z1', async () => {
    const said = [...(await S.sb('lines')), ...(await S.sb('alerts'))].find((l) => /\b(no|nothing|none)\b.{0,40}\b(material|found|guides?|pages|problems)\b|\bfound no(thing)?\b/i.test(l)) || '';
    await S.shot('bare-subject');
    return [!!said, { said: said || (await S.sb('lines')).slice(-8) }];
  });
  await check(c, '0.8', async () => {
    const pressed = await pressCreate(S);
    const p = must(await waitMade(S, BARE), `the plan made by Create (${pressed.join(' > ')})`);
    await sleep(1500);
    const study = phasesIn(ws, p).filter((x) => x.kind === 'Study');
    return [study.length === 1 && study[0].title === 'Start to exam' && study[0].start === D.START, study.map((x) => `${x.title} ${x.start}..${x.end}`)];
  });
});

// ── The workspace the phases start from: made by the app, once ──────────────
const BASE_WORKSPACE = path.join(OUT, 'runs', 'workspace');
async function makeBase(fixtures) {
  const S = makeSession(await newRoot('base-made', fixtures, BASE_WORKSPACE));
  let B = '';
  try {
    await S.open();
    B = await S.today();
    await importBank(S);
    await makeSubject(S);
    const r = await S.cmd('study.newSubject', { name: BARE });
    if (!r.ok) throw new Error(`study.newSubject ${BARE}: ${r.e}`);
    must(await until(() => pagesTitled(S.workspace, BARE).length && studyHasFile(S.workspace), 15_000, 200), `the subject "${BARE}" made`);
    console.log(`[probe] the base workspace was made by the app: the bank (${bankOf(S.workspace).length} problems), "${SUBJECT}" from the syllabus, "${BARE}" (zone ${ZONE}, today B = ${B})`);
    await sleep(2000);
  } finally {
    await S.close();
  }
  const snapshot = path.join(OUT, 'runs', 'base-snapshot');
  await fs.rm(snapshot, { recursive: true, force: true });
  await fs.cp(BASE_WORKSPACE, snapshot, { recursive: true });
  await fs.rename(BASE_WORKSPACE, path.join(OUT, 'runs', 'base-made', 'workspace-after')).catch(() => {});
  return { snapshot, B };
}

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  const fixtures = await makeFixtures();
  let snapshot = null; let baseFailed = '';
  try { const b = await makeBase(fixtures); snapshot = b.snapshot; setDates(b.B); } catch (err) { baseFailed = String((err && err.message) || err).split('\n')[0].slice(0, 300); console.log(`[probe] the base workspace could not be made: ${baseFailed}`); }
  for (const p of PHASES) {
    if (ONLY && !ONLY.has(p.n)) continue;
    console.log(`\n── ${p.n}. ${p.title}`);
    const tp = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, p.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = baseFailed ? `the base workspace: ${baseFailed}` : '';
    if (snapshot) {
      try {
        S = makeSession(await newRoot(`phase-${p.n}`, snapshot, BASE_WORKSPACE));
        await S.open();
        await p.fn(S, c);
      } catch (err) {
        stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
        if (S && S.page) await S.shot(`${p.n}-stopped`);
      } finally {
        if (S) await S.close();
        if (S) await fs.rename(BASE_WORKSPACE, path.join(S.dir, 'workspace-after')).catch(() => {});
      }
    }
    for (const id of Object.keys(p.checks)) if (!done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
    console.log(`   (${Math.round((Date.now() - tp) / 1000)} s)`);
  }
  console.log('\n── H. Over the whole run');
  const reached = results.some((r) => !r.id.startsWith('0.') && r.ok);
  record('H1', 'no page errors, over a run that reached the piece (a check of it passed)', pageErrors.length === 0 && reached, pageErrors.length ? [...new Set(pageErrors)].slice(0, 6) : reached ? 'none' : 'none, but no check of the piece passed');
  const failed = results.filter((r) => !r.ok);
  const ground = results.filter((r) => r.id.startsWith('0.'));
  console.log(`\n[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((r) => r.id).join(' ')})` : ''}`);
  console.log(`[probe] of them the ground: ${ground.filter((r) => r.ok).length} of ${ground.length} ok; the piece: ${results.filter((r) => !r.id.startsWith('0.') && r.ok).length} of ${results.length - ground.length} ok`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
