// @acceptance: Study's journey: a subject made with its plan in one go, Week N, Day M with the day's tasks and their minutes, each task opened in its tool at the right place and ticked, the tick logged to the Work Log and counted in the plan and Progress, an undone task kept on Today until he moves it, the plan changed in Study with its checks and a guide, a sidebar of places that reuse their tab, and the words Paper and Break
// Written from the request alone, before anything of it is built, by a
// verifier that builds nothing (dev at 789eca69, the build current). The
// builder does not edit this file: a check that is wrong is reported, not
// changed. From now on every piece of Study keeps this probe passing.
//
// The request (docs/MASTER_LIST.md, "Study redesigned around the day", the
// owner's words of 2026-12-01; the agreed core's item 4 "Today. The tasks,
// each opening its tool at the right place; done writes back to the plan and
// the Work Log"; "The rest, in the order it is built", items A to D; "His
// decisions (2026-12-04)"): "Imagine, I log in, and it says Week 1, Day 1 and
// it shows the things I have for that day ... These become tasks we track and
// use to track progress." "Adding a new subject and adding a new plan should
// be synonymous." "There will also be a need for us to allow edits to be made
// to plan ... we need a written guide." "The sidebar for the study tool is too
// busy. We need a clear navigation." His decisions: "a tick logs the task's
// planned minutes to the Work Log, the number his to change on the task";
// "the sidebar shows places, not lists"; "the words are Paper ..., File ...
// and Break".
//
// What a person must find (the id is the statement; PARALLX_PROBE_ONLY=0..4
// takes the runs of this file):
//
//   A  the day loop
//   A1 Study's Home (Today) says "Week N, Day M" (for a plan starting today:
//      Week 1, Day 1), names the day's phase, and shows the day's tasks as
//      separate items, in order, each with its minutes.
//   A2 A tick on a task marks it done and adds a Work Log row: its date that
//      day, its paper, its minutes the minutes the task showed; the plan's
//      Done hours for that day (Days' Done) and the paper's Progress follow.
//   A3 (past the stated case) Unticked, the task's Work Log row goes; ticked
//      again, there is exactly one row for it.
//   A4 The minutes of a ticked task can be changed on the task; its Work Log
//      row and the day's Done follow, and there is still one row.
//   A5 Study's main button on a reading day leads to today's tasks (Today's
//      tasks in front, or the first undone task opened in its tool), not an
//      empty question session.
//   A6 The app Home's Study card leads to today's tasks the same way.
//   A7 The next day (the clock moved a day) a task left unticked is still on
//      Today, marked with its day, with a control to move it; moved to today,
//      it shows among today's tasks without its old day's mark, also after
//      Home is opened again.
//   A8 Each task's Open lands in the right place: a Read task its paper's
//      guide PDF at the task's first page; a problems task Worksheets showing
//      that paper's problems (and no other paper's); a practice exam task that
//      exam's PDF; a coverage quiz task Worksheets serving that quiz.
//   B  a subject in one go (a fresh workspace: the syllabus and a folder with
//      the guides, the Problems Workbook and three practice exams; no bank)
//   B1 New Subject ends with a plan made: a plan step in the same flow (or the
//      plan made by it); the probe never runs New Plan itself.
//   B2 When the flow ends, Study is in front on the subject.
//   B3 The papers are in the syllabus's order (here not alphabetical, not by
//      year, not the folder's order): in Study's sidebar and in the plan's
//      Read tasks.
//   B4 The workbook's problems reach Worksheets by paper (6, 4, 5) and each
//      practice exam is placed in the plan once, without the probe importing
//      anything itself (an Import button the flow puts before him is pressed:
//      choosing is his).
//   C  changing the plan in Study
//   C1 From the Plan view a control (Change Plan…, Edit Plan…) reopens the
//      plan's sheet on the existing plan: its name, exam and start dates, its
//      break PTO with its dates, its phases with their Work and dates.
//   C2 There, the break moved and a phase's first day changed, then saved:
//      Days show the break on its new days (rest, no hours) and not on the old
//      ones, the phase on its new days and not on the two it gave up; no second
//      plan is made; the sheet reopened shows the moved break.
//   C3 A weekday of 56 h is asked about before it is taken: after Save a
//      question with a way to say no and a way to say yes; no keeps the plan
//      as it was; yes takes it (that weekday's days have 56 h).
//   C4 A break longer than a week is asked about the same way: no keeps it,
//      yes takes it (its days rest).
//   C5 A guide to changing the plan is reachable from the plan: a control
//      (Guide, How to Change the Plan, Help) opens words about changing the
//      plan that speak of breaks and phases.
//   D  places and words
//   D1 Study's sidebar shows places: Today, Plan, Progress and the papers;
//      the older lists (Materials, Sessions, Question Banks, Weak Spots,
//      Marked, Units) are not places of their own beside them (under a paper
//      they may be).
//   D2 Opening the same place twice reuses its tab: Today, Plan, Progress and
//      a paper, each pressed twice in the sidebar, leave the tabs as the first
//      press left them; a task's Open pressed twice leaves one tab of it.
//   D3 The words: no "unit" and no "Materials" on Study's screens (its
//      sidebar, Home, the Plan view, Progress, a paper's place, the New
//      Subject and plan sheets); "Paper" is used; the plan view calls PTO a
//      Break.
//   H1 No page errors over a run that reached the piece.
//    0  is not in the request: the ground the other checks stand on (the app
//       starts, Study and Worksheets turn on, the app makes the bank, the
//       subject, the plan with its break, and the tasks of each kind). Its
//       checks pass on the app as it is and must go on passing; every check of
//       A to D fails on it.
//
// How it runs. Each run gets its own app, profile and workspace; one app at a
// time. Run 0 makes the base, through the app's own screens: Worksheets'
// Problem Bank from the workbook (worksheet.importExcel and its Import N
// Problems button), the subject from the syllabus and the Rising Fellow folder
// (New Subject…; a scripted model stands in for the owner's to read the
// syllabus: the plumbing only, no model does anything the piece does), the
// plan "Journey Block" (New Plan…, the phases as proposed, a break "PTO" added
// on the sheet). Runs 1, 3 and 4 start from a copy of it; run 2 from the bare
// fixtures. Phases are changed with the chat's tool canvas_set_page_property,
// as the sibling probes do; everything of the piece is done with the real
// mouse and keys.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-journey-acceptance.mjs [outDir]
//
// The clock. The app runs in Pacific/Pago_Pago (UTC-11); today there is B,
// the plan's start, so today is Week 1, Day 1. For "the next day" run 1 is
// opened again in Pacific/Kiritimati (UTC+14), 25 hours on in local dates
// (Linux and macOS; Windows keeps its own zone). The plan: start B, exam B+30,
// 2 days off before the exam, 3 personal hours every day, goal 80; break PTO
// B+12 to B+14. The phase holding B (the first proposed, Read) is made to end
// B+2, so B holds two Read tasks or more; for A8 its Work is then set to
// Problems, Practice Exams and Quizzes in turn.
//
// The material (guide pages; problems by paper as Worksheets labels them):
// Venter 8 pages, 4 problems; Mack (1994) 12, 6; Clark 10, 5; Goldfarb
// (2010) 6, none. The syllabus lists them in that order (section A Venter,
// Mack, Clark; section B Goldfarb). Practice Exam 1 to 3.
//
// Where a result is read from. Never from what the probe typed alone: the
// workspace's database file (<workspace>/.parallx/data.db: pages, databases,
// rows; ws_items, ws_quiz_session; Study's own file for its plans), what the
// page shows (words, controls' spoken names and states, the active editor and
// its tabs, the PDF toolbar's "Page number").
//
// What the probe holds on to (the builder keeps these, or the check fails):
//   - as today: study.newSubject, study.newPlan <subject>, study.openHome,
//     study.openPlan <subject>, study.openProgress <subject>, home.open; the
//     New Subject and New Plan sheets' fields as the sibling probes find them;
//     the Phases columns Kind, Start, End, Work; Days' Date, Type, Phase,
//     Planned, Standard, Done, Tasks; Tasks' words ("Read <paper>, pages a to
//     b", "<paper>, problems a to b", "Practice exam: <file>", "Coverage quiz
//     k of N"); the subject's Work Log database (a number column Minutes, or
//     Hours); Worksheets' quiz bar .ws-sessionbar and problem title
//     .ws-item__title; the activity bar item "Study"
//   - a tick control and an Open control as study-today-acceptance.mjs finds
//     them (named with the task's words)
//   - minutes in words: "N min", "N minutes", "N h", "N h M min" (h, hr,
//     hours), on the task's line (its words, or a field's value on it)
//   - the task's minutes changed through a field on its line named with
//     "min"/"minutes", or one a control on its line (named minutes, time or
//     edit) brings up
//   - a carried task's mark: its weekday, "yesterday" or its date; its move
//     control named Move (Move to…, Reschedule, Later); today offered as an
//     item named Today or as the calendar's day
//   - the main button: on Study's Home (else its sidebar), a button named
//     Study, Start, Start Session, Study Now, Begin, Continue or Resume; the
//     app Home's Study card: a card holding the word Study and a button
//   - the Plan view's control named Change or Edit with Plan (or Plan
//     Settings), directly or in its More Actions; the sheet's Save (Save,
//     Update, Apply, Done or Create, with Changes or Plan); a question's yes
//     (Yes, Keep, Continue, Confirm, Use, Take, Save Anyway, OK) and no (No,
//     Cancel, Back, Change, Go Back, Edit)
//   - sidebar places named Today, Plan (or the plan's name), Progress and
//     each paper's name
//
// How the request is read where it leaves room:
//   - "each with its minutes": a positive number of minutes on the task's
//     line; which number is the builder's (the probe holds the Work Log to the
//     number shown)
//   - "Progress follows": the paper's part of Study's Progress shows the
//     logged time (its minutes or hours) after the tick and did not before
//   - "until he moves it": moved to today (the request's own example); a
//     task moved to a later day is not checked
//   - "lands in Study on the subject": the active editor is Study's (its
//     id/type says study) and shows the subject's name
//   - "the practice exams reach their places": placed once each in the plan
//     the flow made (the request's "placed nowhere")
//   - "asked about": a new control to say yes appears after Save with words
//     naming the hours (56, hours) or the break's length (week, days, PTO)
//   - "Study's screens": Study's own editors, its sidebar and its sheets; the
//     canvas databases Study made (Units, Materials) are not judged here
//
// Not checked here: the Cookbook and the flashcards PDF; coverage quizzes
// joining through a contribution point (B's second sentence); the Study AI
// tool in chat (C's last clause, it needs a model); a task moved to a later
// day; a task carried more than seven days; Worksheets turned off; light and
// dark (screenshots in the theme the app opens in, for a person to look at);
// a real model; Windows.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-journey-acceptance'));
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
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 1400)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${label}${ok && !detail ? '' : detail}`);
  results.push({ id, label, ok: !!ok });
}

// ── Dates ────────────────────────────────────────────────────────────────────
const DAY_MS = 86400000;
const utc = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const addDays = (s, n) => new Date(utc(s) + n * DAY_MS).toISOString().slice(0, 10);
const daysFrom = (a, b) => Math.round((utc(b) - utc(a)) / DAY_MS);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const weekdayOf = (s) => WEEKDAYS[(new Date(utc(s)).getUTCDay() + 6) % 7];
const range = (a, b) => { const out = []; if (!a || !b) return out; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const mondayOf = (s) => addDays(s, -((new Date(utc(s)).getUTCDay() + 6) % 7));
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
/** A moment the app wrote, as the local date in `zone`. */
function localDate(v, zone) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'object') v = v.start ?? v.date ?? v.value ?? '';
  const s = String(v);
  if (/^\d{4}-\d\d-\d\d$/.test(s)) return s;
  if (/[zZ]|[+-]\d\d:?\d\d$/.test(s) || /^\d{10,}$/.test(s)) {
    const t = /^\d{10,}$/.test(s) ? new Date(Number(s)) : new Date(s);
    if (Number.isNaN(t.getTime())) return s.slice(0, 10);
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  }
  return s.slice(0, 10);
}
/** The words that mark a carried task with its day. */
function dayMarks(date, today) {
  const wd = (new Date(utc(date)).getUTCDay() + 6) % 7;
  const m = Number(date.slice(5, 7)); const d = Number(date.slice(8, 10));
  const mon = MONTHS[m - 1];
  const out = [new RegExp(`\\b${WEEKDAY_LONG[wd]}\\b`, 'i'), new RegExp(`\\b${WEEKDAY_LONG[wd].slice(0, 3)}\\b`, 'i'), new RegExp(date), new RegExp(`\\b${mon.slice(0, 3)}[a-z]*\\.?\\s+${d}\\b`, 'i'), new RegExp(`\\b${d}\\s+${mon.slice(0, 3)}`, 'i'), new RegExp(`\\b${m}/${d}\\b`)];
  if (addDays(date, 1) === today) out.push(/\byesterday\b/i);
  return out;
}
/** Minutes said in words: "40 min", "1 h 20 min", "1.5 h", "2 hours". */
function minutesIn(t) {
  const s = String(t || '');
  const out = [];
  const hm = /(?<![\d.])(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b\s*(\d+)\s*(?:m|min|mins|minutes?)\b/gi;
  let m;
  const used = [];
  while ((m = hm.exec(s))) { out.push({ v: Number(m[1]) * 60 + Number(m[2]), byHours: false }); used.push([m.index, m.index + m[0].length]); }
  const inUsed = (i) => used.some(([a, b]) => i >= a && i < b);
  const h = /(?<![\d.])(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/gi;
  while ((m = h.exec(s))) if (!inUsed(m.index)) out.push({ v: Number(m[1]) * 60, byHours: true });
  const mi = /(?<![\d.])(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutes?)\b/gi;
  while ((m = mi.exec(s))) if (!inUsed(m.index)) out.push({ v: Number(m[1]), byHours: false });
  return out;
}
const near = (a, b, byHours) => Math.abs(a - b) <= (byHours ? 3 : 0.51);

// ── The material ─────────────────────────────────────────────────────────────
const SUBJECT = 'CAS Exam 7 (2027)';
const PLAN = 'Journey Block';
const RF = 'Exam 7/Rising Fellow';
const SECTIONS = ['Estimation of Policy Liabilities', 'Insurance Company Valuation'];
// In the syllabus's order: not alphabetical (Clark first), not by year (Mack 1994 first), not the folder's order.
const PAPERS = [
  { name: 'Venter', title: 'Testing the Assumptions of Age-to-Age Factors', authors: 'Venter', year: 1998, section: 0, guide: `${RF}/Study Guides/Venter Study Guide.pdf`, pages: 8, bank: 'Venter', problems: 4, hard: 1 },
  { name: 'Mack (1994)', title: 'Measuring the Variability of Chain Ladder Reserve Estimates', authors: 'Mack', year: 1994, section: 0, guide: `${RF}/Study Guides/Mack 1994 Study Guide.pdf`, pages: 12, bank: 'Mack1994', problems: 6, hard: 2 },
  { name: 'Clark', title: 'LDF Curve-Fitting and Stochastic Reserving: A Maximum Likelihood Approach', authors: 'Clark', year: 2003, section: 0, guide: `${RF}/Study Guides/Clark Summary.pdf`, pages: 10, bank: 'Clark', problems: 5, hard: 2 },
  { name: 'Goldfarb (2010)', title: 'P&C Insurance Company Valuation', authors: 'Goldfarb', year: 2010, section: 1, guide: `${RF}/Study Guides/Goldfarb Study Guide.pdf`, pages: 6, bank: '', problems: 0, hard: 0 },
];
const EXAMS = [`${RF}/Practice Exams/Practice Exam 1.pdf`, `${RF}/Practice Exams/Practice Exam 2.pdf`, `${RF}/Practice Exams/Practice Exam 3.pdf`];
const WORKBOOK = `${RF}/Exam 7 Problems Workbook.xlsx`;
const PROBLEMS = PAPERS.reduce((n, p) => n + p.problems, 0);
const MARKER = 'Spring 2027 sitting';
const SYLLABUS_FILE = 'Exam 7 Syllabus 2027.md';
const paperOfBank = (bank) => PAPERS.find((p) => p.bank && fold(p.bank) === fold(bank)) || null;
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
const problemTitle = (bank, n) => `${bank} journey problem ${String(n).padStart(2, '0')}`;
/** The Problems Workbook: sheets named Paper.RF_NN as Worksheets' import reads them, the first `hard` of a paper rated Hard. */
function writeBank(file) {
  const wb = XLSX.utils.book_new();
  for (const p of PAPERS.filter((x) => x.problems)) {
    for (let n = 1; n <= p.problems; n++) {
      const nn = String(n).padStart(2, '0');
      const ws = XLSX.utils.aoa_to_sheet([
        [problemTitle(p.bank, n), '', '', '', 'SOLUTION'],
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
  await fs.mkdir(path.join(dir, path.dirname(WORKBOOK)), { recursive: true });
  writeBank(path.join(dir, WORKBOOK));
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
const pagesTitled = (ws, title) => coreAll(ws, 'SELECT id, title, parent_id FROM pages WHERE title = ? AND is_archived = 0 AND id NOT IN (SELECT id FROM databases)', [title]);
const childPages = (ws, parentId) => coreAll(ws, 'SELECT id, title FROM pages WHERE parent_id = ? AND is_archived = 0 AND id NOT IN (SELECT id FROM databases)', [parentId]);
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
function studyPlans(ws) {
  const dir = path.join(ws, '.parallx', 'extensions');
  let n = 0;
  for (const e of readdir(dir)) n += Number((sqlAll(path.join(dir, e, 'data.db'), 'SELECT COUNT(*) AS n FROM st_plans')[0] || {}).n || 0);
  return n;
}
const bankOf = (ws) => coreAll(ws, 'SELECT id, title, paper FROM ws_items ORDER BY id');
const bankByPaper = (ws) => { const by = {}; for (const b of bankOf(ws)) { const p = paperOfBank(b.paper); const k = p ? p.name : String(b.paper); by[k] = (by[k] || 0) + 1; } return by; };
function quizzes(ws) {
  return coreAll(ws, 'SELECT id, name, item_ids, started_at FROM ws_quiz_session').map((r) => {
    const m = /^Coverage (\d+) of (\d+)$/.exec(norm(r.name));
    let ids = []; try { ids = JSON.parse(String(r.item_ids)).map(Number); } catch { ids = []; }
    return m ? { id: r.id, name: norm(r.name), k: Number(m[1]), N: Number(m[2]), ids } : null;
  }).filter(Boolean);
}
function subjectOf(ws, name = SUBJECT) {
  const page = pagesTitled(ws, name)[0] || null;
  const under = page ? databases(ws, page.id) : [];
  const named = (t) => under.find((d) => norm(d.title) === t) || null;
  return { page, units: named('Units') || named('Papers'), materials: named('Materials') || named('Files'), log: named('Work Log'), notes: named('Notes') };
}
/** The subject's plan: a page under the subject holding the databases Plan, Week, Phases and Days (by name `planName`, or any). */
function planOf(ws, planName = PLAN) {
  const s = subjectOf(ws);
  const kids = s.page ? childPages(ws, s.page.id) : [];
  const cands = kids.map((k) => ({ page: k, under: databases(ws, k.id) })).filter((x) => ['Plan', 'Days'].every((t) => x.under.some((d) => norm(d.title) === t)));
  const pick = cands.find((x) => x.page.title === planName) || cands[0] || null;
  const named = (t) => (pick ? pick.under.find((d) => norm(d.title) === t) || null : null);
  return { subject: s, page: pick ? pick.page : null, plan: named('Plan'), week: named('Week'), phases: named('Phases'), days: named('Days'), count: cands.length };
}
const wholePlan = (p) => !!(p.page && p.plan && p.week && p.phases && p.days);
const cellText = (v) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') : typeof v === 'object' ? (v.text ?? v.value ?? JSON.stringify(v)) : String(v));
const dateOf = (v) => (typeof v === 'string' ? v.slice(0, 10) : typeof v === 'object' && v ? String(v.start ?? v.date ?? '').slice(0, 10) : '');
function daysIn(ws, p) {
  if (!p.days) return [];
  return rowsOf(ws, p.days.id).map((r) => ({
    pageId: r.pageId, title: r.title, date: dateOf(r.values.Date), type: cellText(r.values.Type), planned: num(r.values.Planned), standard: num(r.values.Standard), done: num(r.values.Done),
    phase: norm(Array.isArray(r.values.Phase) ? r.values.Phase.join(', ') : cellText(r.values.Phase)), tasks: cellText(r.values.Tasks), note: cellText(r.values.Note),
  })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
const phasesIn = (ws, p) => (p.phases ? rowsOf(ws, p.phases.id).map((r) => ({ pageId: r.pageId, title: norm(r.title), kind: cellText(r.values.Kind), start: dateOf(r.values.Start), end: dateOf(r.values.End), work: cellText(r.values.Work) })) : []);
const dayRow = (ws, p, date) => daysIn(ws, p).find((d) => d.date === date) || null;
const parts = (t) => String(t || '').split(/;|\n/).map(norm).filter(Boolean);
/** The Work Log's rows, each with its local date, minutes and the words it holds. */
function logRows(ws, zone) {
  const s = subjectOf(ws);
  if (!s.log) return [];
  return rowsOf(ws, s.log.id).map((r) => {
    const v = r.values;
    const key = Object.keys(v).find((k) => /^minutes$/i.test(k)) || Object.keys(v).find((k) => /min/i.test(k));
    const hk = Object.keys(v).find((k) => /^hours?$/i.test(k));
    const minutes = key ? num(v[key]) : hk ? num(v[hk]) * 60 : null;
    const dk = Object.keys(v).find((k) => /^date$/i.test(k)) || Object.keys(v).find((k) => /date|when|day/i.test(k));
    return { pageId: r.pageId, title: r.title, minutes, date: localDate(v[dk], zone), raw: JSON.stringify(v), all: `${r.title} ${JSON.stringify(v)}` };
  });
}
/** Whether a Work Log row is about `paper` (its name in it, or its row of the subject's papers related). */
function rowOfPaper(ws, row, paper) {
  const s = subjectOf(ws);
  const unitRow = s.units ? rowsOf(ws, s.units.id).find((u) => norm(u.title) === paper.name) : null;
  return fold(row.all).includes(fold(paper.name)) || (!!unitRow && row.raw.includes(unitRow.pageId));
}

// ── The page: helpers installed in the window ────────────────────────────────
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

/** Finding controls by name anywhere (sidebar, editor, a sheet), as a person reads them. */
function installPageHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const CLICKABLE = 'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="radio"], [role="tab"], [role="treeitem"], [role="checkbox"], [role="switch"], [role="link"], a[href], summary, input[type="checkbox"], input[type="radio"]';
  const FIELDS = 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), textarea, select, [role="combobox"], [role="radiogroup"], [role="listbox"], [role="group"], button[aria-haspopup]';
  const form = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box, .st-sheet')).filter((n) => shown(n) && !n.closest('.px-picker')); return all.length ? all[all.length - 1] : null; };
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
  // Where to click: a person scrolls to what they click, past a sheet's fixed footer.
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
  let nextK = Number(window.__jkNext || 1);
  const keyOf = (n) => { if (!n.dataset.jk) { n.dataset.jk = String(nextK++); window.__jkNext = nextK; } return n.dataset.jk; };
  const levelOf = (n) => { const l = n.closest('[aria-level]'); return l ? Number(l.getAttribute('aria-level')) : 0; };
  window.__ap = {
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
        out.push({ ...point(n), name, k: keyOf(n), level: levelOf(n), disabled: !!n.disabled || n.getAttribute('aria-disabled') === 'true', tag: n.tagName, cls: String(n.className || '') });
      }
      return out;
    },
    at: (k) => { const n = document.querySelector(`[data-jk="${k}"]`); return n && shown(n) ? { ...point(n), name: namesOf(n)[0] || '', k } : null; },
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
    tabs: () => Array.from(document.querySelectorAll('.ui-tab')).filter(shown).map((t) => ({ active: t.classList.contains('ui-tab--active'), label: norm(t.querySelector('.ui-tab-label')?.textContent || t.textContent) })),
    /** Visible buttons' keys, to tell a control that appeared after an action. */
    buttonKeys: () => Array.from(document.querySelectorAll('button, [role="button"]')).filter(shown).map(keyOf),
    /**
     * A question that appeared: a visible button named like `yes` not among `before`, the
     * smallest dialog or alert around it, its words, and its no-button.
     */
    question(before, yesSource, noSource) {
      const yes = new RegExp(yesSource, 'i'); const no = new RegExp(noSource, 'i');
      const was = new Set(before);
      for (const b of Array.from(document.querySelectorAll('button, [role="button"]')).filter(shown)) {
        const k = keyOf(b);
        if (was.has(k)) continue;
        const nm = namesOf(b)[0] || '';
        if (!yes.test(nm)) continue;
        const box = b.closest('[role="alertdialog"], [role="dialog"], [role="alert"], .parallx-modal-box, [role="group"], section, form') || b.parentElement;
        const noBtn = Array.from(box.querySelectorAll('button, [role="button"]')).filter(shown).find((x) => no.test(namesOf(x)[0] || ''));
        return { yes: { ...point(b), name: nm, k }, no: noBtn ? { ...point(noBtn), name: namesOf(noBtn)[0], k: keyOf(noBtn) } : null, text: norm(box.innerText || box.textContent).slice(0, 400) };
      }
      return null;
    },
    /** Whether a sidebar item `k` sits under one of the items `paperKeys` (by aria-level, or inside its row). */
    under(k, paperKeys) {
      const n = document.querySelector(`[data-jk="${k}"]`);
      if (!n) return false;
      const ps = paperKeys.map((x) => document.querySelector(`[data-jk="${x}"]`)).filter(Boolean);
      const lv = levelOf(n);
      const pl = ps.map(levelOf).filter(Boolean);
      if (lv && pl.length && lv > Math.min(...pl)) return true;
      return ps.some((p) => { const row = p.closest('li, [role="treeitem"]') || p.parentElement; return row && row !== n && row.contains(n); });
    },
    /** The editor shows Worksheets: an element of its own (class ws-…) is visible there. */
    worksheetsShown: () => { const e = scopeEl('editor'); return !!e && Array.from(e.querySelectorAll('[class*="ws-"]')).some(shown); },
    quizShown: () => { const bar = Array.from(document.querySelectorAll('.ws-sessionbar')).find(shown); const t = Array.from(document.querySelectorAll('.ws-item__title')).find(shown); return { bar: !!bar, pos: bar ? norm(bar.querySelector('.ws-sessionbar__pos')?.textContent || bar.textContent).slice(0, 80) : '', title: t ? norm(t.textContent) : '' }; },
  };
  return true;
}

/** The New Plan sheet's helpers (as study-phases-acceptance.mjs has them). */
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
  const WORKS = ['Practice Exams', 'Hard Ones', 'Problems', 'Mixed', 'Notes', 'Read', 'Quizzes'];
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
  const phases = () => {
    const f = form(); if (!f) return [];
    const out = [];
    for (const w of worksIn(f)) {
      const row = blockOf(w, f);
      if (!row) continue;
      const dates = ctlsIn(row).filter(isDate);
      const nameField = ctlsIn(row).find((n) => n.tagName === 'INPUT' && /^(|text)$/.test(n.type) && /\bname\b/i.test(nameOf(n)));
      out.push({ k: keyOf(row), name: nameField ? norm(nameField.value) : '', work: workWord(valueOf(w)), dates: dates.map((n) => info(n, false)) });
    }
    return out;
  };
  /** A break's block: the text field holding `name`, inside the smallest block with two date fields and no Work control. */
  const breakBlock = (name) => {
    const f = form(); if (!f) return null;
    const field = ctlsIn(f).find((n) => (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') && norm(n.value).toLowerCase() === String(name).toLowerCase());
    if (!field) return null;
    for (let a = field.parentElement; a && a !== f.parentElement; a = a.parentElement) {
      if (worksIn(a).length) return null;
      const ds = ctlsIn(a).filter(isDate);
      if (ds.length >= 2) return { name: field.value, field: info(field, false), dates: ds.slice(0, 2).map((n) => info(n, false)) };
    }
    return null;
  };
  window.__sb = {
    formOpen: () => !!form(),
    text: () => { const f = form(); return f ? String(f.innerText || '') : ''; },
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
    options: () => Array.from(document.querySelectorAll('[role="option"]')).filter(shown).map((n) => ({ name: norm(n.textContent), ...point(n) })),
    phases,
    breakBlock,
  };
  return true;
}

/** Today on Home, read as a person and a screen reader would (as study-today-acceptance.mjs reads it, with each task's line). */
function installTodayHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const TICK = '[role="checkbox"], input[type="checkbox"], [role="switch"], [role="menuitemcheckbox"], [aria-pressed]';
  const CLICK = 'button, [role="button"], a[href], [role="link"]';
  const accName = (n) => {
    const by = n.getAttribute('aria-labelledby');
    if (by) { const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')); if (t) return t; }
    const al = norm(n.getAttribute('aria-label')); if (al) return al;
    if (n.tagName === 'INPUT' || n.tagName === 'SELECT' || n.tagName === 'TEXTAREA') {
      if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l && norm(l.textContent)) return norm(l.textContent); }
      const w = n.closest('label'); if (w && norm(w.textContent)) return norm(w.textContent);
      return norm(n.getAttribute('placeholder') || n.getAttribute('title'));
    } else if (norm(n.textContent)) return norm(n.textContent);
    return norm(n.getAttribute('title'));
  };
  const scope = () => document.querySelector('[data-part-id="workbench.parts.editor"]') || document.body;
  const seenOf = (n) => shown(n) || (n.tagName === 'INPUT' && !!n.closest('label') && shown(n.closest('label')));
  const outsideGrid = (n) => !n.closest('[role="grid"]');
  const isTick = (n) => n.matches(TICK);
  const checked = (n) => n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-pressed') === 'true' || (n.tagName === 'INPUT' && n.checked === true);
  const centre = (n) => {
    let t = n;
    const r0 = n.getBoundingClientRect();
    if ((r0.width < 4 || r0.height < 4 || !shown(n)) && n.closest('label')) t = n.closest('label');
    let r = t.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { t.scrollIntoView({ block: 'center' }); r = t.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const tickNodes = () => Array.from(scope().querySelectorAll(TICK)).filter((n) => seenOf(n) && outsideGrid(n));
  const best = (nodes, task, prefer) => {
    const f = fold(task);
    const hits = nodes.map((n) => ({ n, name: accName(n) })).filter((h) => f && fold(h.name).includes(f));
    if (prefer) { const p = hits.filter((h) => prefer.test(h.name)); if (p.length) return p.sort((a, b) => a.name.length - b.name.length)[0]; }
    return hits.sort((a, b) => a.name.length - b.name.length)[0] || null;
  };
  const docIndex = (n) => { let i = 0; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT); while (w.nextNode()) { i++; if (w.currentNode === n) return i; } return -1; };
  const seenText = (root) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !shown(n) || n.getAttribute('role') === 'grid') return;
      const block = !/^inline/.test(getComputedStyle(n).display);
      if (block) out.push('\n');
      if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `); else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
  };
  let nextK = Number(window.__tdNext || 1);
  const keyOf = (n) => { if (!n.dataset.tk) { n.dataset.tk = String(nextK++); window.__tdNext = nextK; } return n.dataset.tk; };
  /** The line of a tick: the largest element around it that holds no other tick. */
  const lineEl = (n) => { const allT = tickNodes(); let line = n; while (line.parentElement && line.parentElement !== scope() && allT.filter((t) => line.parentElement.contains(t)).length === 1) line = line.parentElement; return line; };
  window.__td = {
    ticks(tasks) {
      document.querySelectorAll('[data-td-tick]').forEach((x) => x.removeAttribute('data-td-tick'));
      const nodes = tickNodes();
      return tasks.map((t, i) => {
        const h = best(nodes, t);
        if (!h) return null;
        h.n.setAttribute('data-td-tick', String(i));
        return { i, name: h.name, checked: checked(h.n), order: docIndex(h.n), ...centre(h.n) };
      });
    },
    allTicks: () => tickNodes().map((n) => ({ name: accName(n), checked: checked(n) })),
    opens(tasks) {
      const nodes = Array.from(scope().querySelectorAll(CLICK)).filter((n) => shown(n) && outsideGrid(n) && !isTick(n));
      return tasks.map((t) => { const h = best(nodes, t, /\bopen\b/i); return h ? { name: h.name, ...centre(h.n) } : null; });
    },
    lines(tasks) {
      const fs = tasks.map(fold);
      const all = Array.from(scope().querySelectorAll('*')).filter((n) => outsideGrid(n) && shown(n));
      return tasks.map((t, i) => {
        const holds = all.filter((n) => { const x = fold(n.textContent); return x.includes(fs[i]) && fs.every((g, j) => j === i || !g || g === fs[i] || !x.includes(g)); });
        const deepest = holds.filter((n) => !holds.some((m) => m !== n && n.contains(m)));
        const n = deepest[0];
        return n ? { text: norm(n.textContent).slice(0, 160), order: docIndex(n) } : null;
      });
    },
    /** A task's line (run ticks() first): its words with fields' values, and the controls on it. */
    line(i) {
      const n = document.querySelector(`[data-td-tick="${i}"]`);
      if (!n) return null;
      const line = lineEl(n);
      const ctls = Array.from(line.querySelectorAll('input:not([type="checkbox"]):not([type="hidden"]), textarea, [role="spinbutton"], button, [role="button"], a[href], [role="link"]')).filter((c) => shown(c) && !isTick(c));
      return { text: seenText(line), name: accName(n), controls: ctls.map((c) => ({ k: keyOf(c), tag: c.tagName, type: (c.getAttribute('type') || '').toLowerCase(), name: accName(c), value: c.value ?? '', ...centre(c) })) };
    },
    /** The text around a tick: its line, and the largest group around it that holds none of `others`' ticks. */
    around(i, otherIdx) {
      const n = document.querySelector(`[data-td-tick="${i}"]`);
      if (!n) return null;
      const others = otherIdx.map((j) => document.querySelector(`[data-td-tick="${j}"]`)).filter(Boolean);
      const line = lineEl(n);
      let group = n; while (group.parentElement && group.parentElement !== scope() && !others.some((o) => group.parentElement.contains(o))) group = group.parentElement;
      return { name: accName(n), line: norm(line.textContent), group: norm(group.textContent).slice(0, 600), groupHasOthers: others.some((o) => group.contains(o)) };
    },
    at: (k) => { const n = document.querySelector(`[data-tk="${k}"]`); return n && shown(n) ? { k, name: accName(n), value: n.value ?? '', ...centre(n) } : null; },
    text: () => seenText(scope()),
    pdfPage() {
      const i = Array.from(scope().querySelectorAll('input[aria-label="Page number"]')).find(shown);
      return i ? i.value : null;
    },
    active() {
      const es = window.__parallx_workbench__._services.get({ id: 'IEditorService' });
      const e = es.activeEditor;
      if (!e) return null;
      const bits = [e.id, e.name, e.pageId, e.typeId, e.description, e.resource && String(e.resource), e.uri && String(e.uri), e.filePath, e.path].filter(Boolean).map(String);
      const tab = Array.from(document.querySelectorAll('.ui-tab.ui-tab--active .ui-tab-label')).map((x) => norm(x.textContent)).filter(Boolean);
      return { id: String(e.id || ''), name: String(e.name || ''), all: bits.join(' | '), tabs: tab };
    },
    /** Buttons of the editor, with their names, keys and classes (the main button is among them). */
    buttons: () => Array.from(scope().querySelectorAll('button, [role="button"], a[href]')).filter((n) => shown(n) && outsideGrid(n) && !isTick(n)).map((n) => ({ k: keyOf(n), name: accName(n), cls: String(n.className || ''), ...centre(n) })),
    /** The app Home's Study card: the smallest block around a button whose words begin with Study. */
    studyCard() {
      const btns = Array.from(scope().querySelectorAll('button, [role="button"], a[href]')).filter((b) => shown(b) && !/\b(remove|close|hide|more|dismiss)\b/i.test(accName(b)));
      for (const b of btns) {
        for (let a = b.parentElement, i = 0; a && a !== scope() && i < 6; a = a.parentElement, i++) {
          if (a.getBoundingClientRect().height > 500) break;
          if (/^\s*study(?![a-z])/i.test(a.textContent || '')) return { text: norm(a.textContent).slice(0, 200), buttons: [{ k: keyOf(b), name: accName(b), ...centre(b) }] };
        }
      }
      return null;
    },
  };
  return true;
}

/** The Worksheets asking for a coverage series (as coverage-quizzes-acceptance.mjs answers it). */
function installAskHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const dialog = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box, .st-sheet')).filter(shown); return all.length ? all[all.length - 1] : null; };
  const labelOf = (n, box) => {
    const out = [n.getAttribute('aria-label'), n.getAttribute('placeholder'), n.getAttribute('title')];
    const by = n.getAttribute('aria-labelledby');
    if (by) out.push(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '));
    if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l) out.push(l.textContent); }
    const w = n.closest('label'); if (w) out.push(w.textContent);
    const prev = n.previousElementSibling; if (prev) out.push(prev.textContent);
    if (box && box.classList.contains('parallx-modal-box')) out.push(box.querySelector('.parallx-modal-label')?.textContent);
    if (box) out.push(box.getAttribute('aria-label'));
    return norm(out.filter(Boolean).join(' | ')).slice(0, 200);
  };
  const kindOf = (l) => (/problem|question|item|each|per |size|length/i.test(l) ? 'size' : /quiz|how many|count|number/i.test(l) ? 'count' : null);
  window.__ask = {
    fields() {
      const box = dialog();
      const scope = box || document.querySelector('[data-part-id="workbench.parts.editor"]');
      if (!scope) return { where: null, fields: [] };
      document.querySelectorAll('[data-ask]').forEach((x) => x.removeAttribute('data-ask'));
      const fields = [];
      Array.from(scope.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), [role="spinbutton"]')).filter(shown).forEach((n, i) => {
        const label = labelOf(n, box);
        const kind = kindOf(label);
        if (!kind) return;
        if (!box && !/coverage|quizzes/i.test(norm(n.closest('section, form, .ws-pane, [role="group"]')?.textContent || label))) return;
        n.setAttribute('data-ask', String(i));
        const r = n.getBoundingClientRect();
        fields.push({ i, label, kind, value: n.value ?? '', x: r.x + r.width / 2, y: r.y + r.height / 2 });
      });
      return { where: box ? (box.classList.contains('parallx-modal-box') && box.querySelectorAll('input').length === 1 ? 'inputbox' : 'dialog') : 'pane', fields };
    },
    submit() {
      const box = dialog();
      const scope = box || document.querySelector('[data-part-id="workbench.parts.editor"]');
      if (!scope) return null;
      const btn = Array.from(scope.querySelectorAll('button, [role="button"]')).filter((b) => shown(b) && !b.disabled).find((b) => { const n = norm(b.getAttribute('aria-label') || b.textContent); return /^(ok|make|create|generate|build|start)\b/i.test(n) && !/…$/.test(n); });
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { name: norm(btn.getAttribute('aria-label') || btn.textContent), x: r.x + r.width / 2, y: r.y + r.height / 2 };
    },
    open: () => !!dialog(),
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
const STUDY = 'parallx-community.study';
const WS_TOOL = 'parallx.worksheet';
const ZONE = 'Pacific/Pago_Pago';
const LATE_ZONE = 'Pacific/Kiritimati';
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
  await page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 });
  await page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('worksheet.importExcel'); } catch { return false; } }, null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(installPageHelpers);
  await page.evaluate(installSheetHelpers);
  await page.evaluate(installTodayHelpers);
  const r = await page.evaluate(installProbeModel, { good: GOOD_REPLY, marker: MARKER });
  if (r !== 'ok') throw new Error(`scripted model not registered: ${r}`);
  return { app, page };
}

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
    tool: (name, args) => S.page.evaluate(async ({ name, args }) => {
      const t = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool(name);
      if (!t) return `no tool ${name}`;
      try { const r = await t.handler(args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }); return String((r && r.content) || ''); } catch (e) { return `threw: ${e && e.message}`; }
    }, { name, args }),
    today: () => S.page.evaluate(() => { const n = new Date(); const p = (v) => String(v).padStart(2, '0'); return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`; }),
    shot: async (name) => { try { const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    ap: (name, ...a) => S.page.evaluate(({ name, a }) => window.__ap[name](...a), { name, a }),
    apFind: (scope, re, sel) => S.page.evaluate(({ scope, source, flags, sel }) => window.__ap.find(scope, source, flags, sel), { scope, source: re.source, flags: re.flags, sel }),
    apControl: (re, not = null) => S.page.evaluate(({ source, flags, notSource }) => window.__ap.control(source, flags, notSource), { source: re.source, flags: re.flags, notSource: not ? not.source : null }),
    async apPress(scope, re, sel) { const hit = (await S.apFind(scope, re, sel)).find((h) => !h.disabled); if (!hit) return null; await S.page.mouse.click(hit.x, hit.y); return hit; },
    answerSystemDialog: (paths) => S.app.evaluate(({ dialog }, paths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths }); dialog.showOpenDialogSync = () => paths; }, paths),
    sb: (name, ...a) => S.page.evaluate(({ name, a }) => window.__sb[name](...a), { name, a }),
    find: (re) => S.sb('find', re.source, re.flags),
    field: (re) => S.sb('field', re.source, re.flags),
    td: (name, ...a) => S.page.evaluate(({ name, a }) => window.__td[name](...a), { name, a }),
    click: (pt) => S.page.mouse.click(pt.x, pt.y),
    key: (k) => S.page.keyboard.press(k),
    tabs: () => S.ap('tabs'),
  };
  return S;
}

// ── Steps a person takes (Study as the pieces before left it) ───────────────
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
  const inside = path.join(S.workspace, WORKBOOK);
  S.run('worksheet.importExcel', inside);
  const btn = must(await until(async () => (await S.apFind('editor', /^Import \d+ Problems?$/, 'button')).find((h) => !h.disabled), 60_000, 300), 'the picker\'s Import N Problems button');
  await S.click(btn);
  must(await until(() => bankOf(S.workspace).length === PROBLEMS, 60_000, 300), `${PROBLEMS} problems in the bank (it has ${bankOf(S.workspace).length})`);
  await sleep(1000);
}
/** New Subject up to the point before Create: the syllabus read, the folder placed. */
async function startSubject(S) {
  S.run('study.newSubject');
  must(await until(() => S.ap('formOpen'), 8000), 'the New Subject sheet after study.newSubject');
  await sleep(500);
  const abs = path.join(S.workspace, 'Exam 7', SYLLABUS_FILE);
  const chosen = await findOrAdvance(S, async () => { const ctl = await S.apControl(/syllabus/i); return ctl ? pointAt(S, ctl, abs, new RegExp(esc(noExt(SYLLABUS_FILE)), 'i'), [abs]) : null; });
  must(chosen && !/^not offered/.test(chosen), `the syllabus chosen in New Subject (${chosen || 'no Syllabus control'})`);
  must(await until(async () => { const t = (await S.ap('seen', 'form')).toLowerCase(); return [PAPERS[0], PAPERS[PAPERS.length - 1]].every((p) => t.includes(p.name.toLowerCase())); }, 20_000, 200), 'the papers read from the syllabus in New Subject');
  const mat = must(await findOrAdvance(S, () => S.apControl(/material|folder|files?\b/i, /syllabus/i)), 'the folder control in New Subject');
  const absRF = path.join(S.workspace, RF);
  const how = await pointAt(S, mat, absRF, new RegExp(`${esc(RF)}$|^Rising Fellow$`, 'i'), [absRF]);
  must(await until(async () => fold(await S.ap('seen', 'form')).includes(fold(noExt(base(EXAMS[0])))), 10_000, 200), `the files placed in New Subject (${how})`);
}
async function makeSubject(S) {
  await startSubject(S);
  for (let step = 0; step < 4 && (await S.ap('formOpen')); step++) {
    const create = (await S.apFind('form', /^create( subject)?\b/i, 'button')).find((h) => !h.disabled) || (await S.apFind('form', NEXT, 'button')).find((h) => !h.disabled);
    must(create, `Create in New Subject (it shows: ${norm(await S.ap('formText')).slice(0, 160)})`);
    await S.click(create);
    await until(async () => !(await S.ap('formOpen')), 8000);
    await sleep(400);
  }
  must(await until(() => { const s = subjectOf(S.workspace); return s.page && s.units && s.materials ? s : null; }, 20_000, 200), 'the subject page with its papers and files made by Create');
  await sleep(1500);
  await S.cmd('workbench.action.closeAllEditors').catch(() => {});
}

// The plan sheet (as study-phases-acceptance.mjs fills it).
const PF = {
  name: /^(plan )?name\b/i, exam: /^exam( date)?\b/i, start: /^start( date)?\b/i, goal: /^hours goal\b/i, off: /^days off\b/i,
  day: (d, account) => new RegExp(`^(?=.*\\b${d}(?:${{ Mon: 'day', Tue: 'sday', Wed: 'nesday', Thu: 'rsday', Fri: 'day', Sat: 'urday', Sun: 'day' }[d]})?\\b)(?=.*\\b${account}\\b)`, 'i'),
};
const isDateCtl = (c) => /\bpx-pickfield\b/.test(c.cls) || (c.tag === 'BUTTON' && /dialog|grid/.test(c.haspopup)) || (c.tag === 'INPUT' && c.type === 'date');
const isTextField = (c) => (c.tag === 'INPUT' && /^(|text|search)$/.test(c.type) && !/\bpx-pickfield\b/.test(c.cls)) || c.tag === 'TEXTAREA';
const ctlIso = (c) => (c ? isoIn(c.value) || isoIn(c.name) : '');
async function typeInto(S, ctl, value) {
  await S.click(ctl);
  await S.key('Control+A');
  await S.page.keyboard.type(String(value));
  await sleep(60);
}
/** Set a date field to `iso` as a person does (typed, or walked to in its calendar); returns what it now says. */
async function setDate(S, k, iso) {
  let c = must(await S.sb('at', k), `the date field ${k}`);
  if (c.tag === 'INPUT' && c.type === 'date') { await S.page.locator(`[data-pk="${k}"]`).fill(iso); await sleep(150); return iso; }
  if (c.tag === 'INPUT' || c.tag === 'TEXTAREA') { await typeInto(S, c, iso); await S.key('Tab'); await sleep(250); c = await S.sb('at', k); return c ? isoIn(c.value) || isoIn(c.name) : ''; }
  await S.click(c);
  must(await until(() => S.sb('pickerOpen'), 3000, 60), `the calendar of the date field "${c.name}"`);
  await sleep(150);
  await walkCalendar(S, iso);
  await S.key('Enter');
  await until(async () => !(await S.sb('pickerOpen')), 2000, 50);
  await sleep(300);
  c = await S.sb('at', k);
  return c ? isoIn(c.name) || isoIn(c.value) : '';
}
/** In an open calendar, move the focus to `iso` with the arrow and page keys. */
async function walkCalendar(S, iso) {
  for (let i = 0; i < 400; i++) {
    const f = await S.sb('focusKey');
    const at = isoIn(f?.label || f?.name);
    if (!at) throw new Error(`the calendar's focus is not on a day (${JSON.stringify(f)})`);
    if (at === iso) return;
    const gap = daysFrom(at, iso);
    await S.key(gap > 40 ? 'PageDown' : gap < -40 ? 'PageUp' : gap >= 7 ? 'ArrowDown' : gap <= -7 ? 'ArrowUp' : gap > 0 ? 'ArrowRight' : 'ArrowLeft');
    await sleep(25);
  }
}
async function step(S, forward) {
  const b = (await S.find(forward ? NEXT : /^(back|previous)\b/i)).find((c) => !c.disabled);
  if (!b) return false;
  await S.click(b); await sleep(700);
  return true;
}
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
const planSpecs = () => [
  { re: PF.name, v: PLAN, what: 'the Name field' }, { re: PF.exam, v: D.EXAM, what: 'the Exam date field' }, { re: PF.start, v: D.START, what: 'the Start date field' },
  { re: PF.goal, v: GOAL, what: 'the Hours goal field' }, { re: PF.off, v: OFF, what: 'the Days off before the exam field' },
  ...WEEKDAYS.flatMap((d) => [{ re: PF.day(d, 'Personal'), v: PERSONAL, what: `the personal hours of ${d}` }, { re: PF.day(d, 'Work'), v: 0, what: `the work hours of ${d}` }]),
];
/** Fill the plan's fields as a person; `strict` throws on a field not found. Returns the fields filled. */
async function fillPlan(S, strict = true) {
  const left = [...planSpecs()];
  const filled = [];
  for (let s = 0; s < 6 && left.length; s++) {
    for (const sp of [...left]) {
      const f = await S.field(sp.re);
      if (!f) continue;
      if (isDateCtl(f)) { const got = await setDate(S, f.k, String(sp.v)); if (got !== sp.v && strict) throw new Error(`${sp.what}: set to ${sp.v}, it says ${got}`); } else await typeInto(S, f, sp.v);
      left.splice(left.indexOf(sp), 1);
      filled.push(sp.what);
    }
    if (left.length && !(await step(S, true))) break;
  }
  if (left.length && strict) throw new Error(`could not find ${left.map((x) => x.what).join(', ')}`);
  await S.key('Tab');
  await sleep(400);
  return filled;
}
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
  return [await setDate(S, dates[0].k, b.start), await setDate(S, dates[1].k, b.end)];
}
async function setProp(S, pageId, propertyName, value) {
  const out = await S.tool('canvas_set_page_property', { pageId, propertyName, value });
  if (/not set|not found|threw|no tool|cannot|is required|not in any database|no property|unknown|invalid/i.test(out)) throw new Error(`canvas_set_page_property ${propertyName} = ${JSON.stringify(value)}: ${out.slice(0, 160)}`);
}
/** Wait until today's Tasks hold `ok` and have not changed for `quiet` ms. */
async function settledDay(S, p, date, ok, ms = 25_000, quiet = 2000) {
  const end = Date.now() + ms;
  let last = null; let since = Date.now();
  for (;;) {
    const t = dayRow(S.workspace, p, date)?.tasks ?? '';
    if (t !== last) { last = t; since = Date.now(); }
    let good = false; try { good = !!ok(t); } catch { good = false; }
    if (good && Date.now() - since >= quiet) return t;
    if (Date.now() >= end) return good ? t : null;
    await sleep(200);
  }
}

// ── The plan's dates (set when the base is made) ────────────────────────────
const OFF = 2;
const GOAL = 80;
const PERSONAL = 3;
const D = { B: '', START: '', EXAM: '', LAST_STUDY: '', PTO: null };
function setDates(B) {
  D.B = B; D.START = B; D.EXAM = addDays(B, 30); D.LAST_STUDY = addDays(D.EXAM, -OFF - 1);
  D.PTO = { name: 'PTO', start: addDays(B, 12), end: addDays(B, 14) };
}

// ── On Home ──────────────────────────────────────────────────────────────────
async function openHome(S, tasks = [], ms = 10_000) {
  const r = await S.cmd('study.openHome');
  if (!r.ok) throw new Error(`study.openHome: ${r.e}`);
  await sleep(800);
  if (!tasks.length) return true;
  return !!(await until(async () => (await S.td('ticks', tasks)).every(Boolean), ms, 200));
}
async function clickTick(S, tasks, i) {
  const t = (await S.td('ticks', tasks))[i];
  if (!t) return false;
  await S.page.mouse.click(t.x, t.y);
  return true;
}
const waitTicked = async (S, tasks, i, want, ms = 4000) => !!(await until(async () => (await S.td('ticks', tasks))[i]?.checked === want, ms, 100));
/** The minutes a task's line shows: a field named with min(utes), else words. */
async function lineMinutes(S, tasks, i) {
  await S.td('ticks', tasks);
  const l = await S.td('line', i);
  if (!l) return { minutes: null, line: null };
  const field = l.controls.find((c) => (c.tag === 'INPUT' || c.tag === 'TEXTAREA') && /\bmin(ute)?s?\b/i.test(c.name) && /^\s*\d+(\.\d+)?\s*$/.test(c.value));
  if (field) return { minutes: Number(field.value), byHours: false, line: l };
  const fold1 = fold(tasks[i]);
  // The task's own words carry no time; the rest of the line is read.
  const rest = l.text.split('\n').filter((x) => !fold(x).includes(fold1) || minutesIn(x).length).join(' ');
  const m = minutesIn(rest).filter((x) => x.v > 0);
  return { minutes: m.length ? m[0].v : null, byHours: m.length ? m[0].byHours : false, line: l };
}
/** The text of the editor's front, the paper's part of it (from its name to the next paper's). */
function paperPart(text, paper) {
  const t = String(text || '');
  const i = t.toLowerCase().indexOf(paper.name.toLowerCase());
  if (i < 0) return '';
  const rest = t.slice(i + paper.name.length);
  const nexts = PAPERS.filter((p) => p !== paper).map((p) => rest.toLowerCase().indexOf(p.name.toLowerCase())).filter((x) => x >= 0);
  return t.slice(i, i + paper.name.length + (nexts.length ? Math.min(...nexts) : Math.min(rest.length, 300)));
}
const QUESTION_SESSION = /\bquestion\s+\d+\s+of\s+\d+\b|\bno questions\b|\bnothing to (?:study|review|ask)\b|\b0 questions\b/i;
/** After a press meant to lead to today's tasks: what is in front. */
async function landedOnToday(S, tasks, firstGuide) {
  const r = await until(async () => {
    const tk = await S.td('ticks', tasks);
    const a = await S.td('active');
    const t = await S.td('text');
    const ticks = tk.filter(Boolean).length;
    const guide = !!a && fold(`${a.all} ${a.tabs.join(' ')}`).includes(fold(firstGuide));
    return (ticks === tasks.length || guide) && !QUESTION_SESSION.test(t) ? { ticks, guide, active: a && `${a.name} | ${a.tabs.join(',')}` } : null;
  }, 6000, 250);
  if (r) return { ok: true, ...r };
  const a = await S.td('active');
  const t = await S.td('text');
  return { ok: false, ticksShown: (await S.td('ticks', tasks)).filter(Boolean).length, of: tasks.length, active: a && `${a.name} | ${a.tabs.join(',')}`, questionSession: (QUESTION_SESSION.exec(t) || [''])[0], front: t.slice(0, 200) };
}

// ── The runs ─────────────────────────────────────────────────────────────────
const RUNS = [];
const runOf = (n, title, checks, fn, opts = {}) => RUNS.push({ n, title, checks, fn, ...opts });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}
const BASE_WS = path.join(OUT, 'runs', 'workspace');
const CTX = { snapshot: '', fixtures: '' };

runOf(0, 'The ground: the app makes the bank, the subject and the plan with its break (as it does today)', {
  '0.1': 'the app starts, Worksheets and Study turn on (study.newSubject, study.openHome and worksheet.importExcel are there)',
  '0.2': `Worksheets' Import Workbook brings the Problems Workbook in: ${PROBLEMS} problems, Venter 4, Mack (1994) 6, Clark 5`,
  '0.3': 'New Subject from the syllabus and the folder makes the subject: its papers Venter, Mack (1994), Clark, Goldfarb (2010) in that order, each holding its guide, and the three practice exams among its files',
  '0.4': `New Plan (the phases as proposed, a break "PTO" added on the sheet) makes "${PLAN}": its 30 days, the start today, the break's days rest`,
}, async (S, c) => {
  const ws = S.workspace;
  setDates(await S.today());
  await check(c, '0.1', async () => {
    const has = { newSubject: await S.hasCommand('study.newSubject'), openHome: await S.hasCommand('study.openHome'), importExcel: await S.hasCommand('worksheet.importExcel') };
    return [Object.values(has).every(Boolean), has];
  });
  await check(c, '0.2', async () => {
    await importBank(S);
    const by = bankByPaper(ws);
    return [PAPERS.filter((p) => p.bank).every((p) => by[p.name] === p.problems), by];
  });
  await check(c, '0.3', async () => {
    await makeSubject(S);
    const s = subjectOf(ws);
    const units = rowsOf(ws, s.units.id).sort((a, b) => num(a.values.Order) - num(b.values.Order));
    const guides = units.map((u, i) => !!PAPERS[i] && fold(JSON.stringify(u.values)).includes(fold(noExt(base(PAPERS[i].guide)))));
    const mats = rowsOf(ws, s.materials.id);
    const exams = EXAMS.map((f) => mats.some((r) => fold(JSON.stringify(r)).includes(fold(noExt(base(f))))));
    return [same(units.map((u) => norm(u.title)), PAPERS.map((p) => p.name)) && guides.every(Boolean) && exams.every(Boolean), { papers: units.map((u) => u.title), guides, exams }];
  });
  await check(c, '0.4', async () => {
    await openSheet(S, SUBJECT);
    await fillPlan(S);
    const set = await addBreak(S, D.PTO);
    await sleep(1500);
    const pressed = await pressCreate(S);
    const p = must(await until(() => { const x = planOf(ws); return wholePlan(x) && daysIn(ws, x).length >= 30 ? x : null; }, 40_000, 200), `the plan made by Create (${pressed.join(' > ')})`);
    await sleep(2500);
    const days = daysIn(ws, p);
    const pto = range(D.PTO.start, D.PTO.end).map((d) => days.find((x) => x.date === d));
    return [days.length === 30 && days[0].date === D.START && set[0] === D.PTO.start && set[1] === D.PTO.end && pto.every((d) => d && d.type === 'Rest' && d.planned === 0), { days: days.length, first: days[0]?.date, breakSet: set, pto: pto.map((d) => d && `${d.date} ${d.type} ${d.planned}`), phases: phasesIn(ws, p).map((x) => `${x.title} ${x.kind} ${x.work} ${x.start}..${x.end}`) }];
  });
  await S.shot('base-made');
}, { base: true });

/** The Study phase holding `date`: its row. */
function phaseOn(ws, p, date) {
  return phasesIn(ws, p).filter((x) => x.kind === 'Study' && x.start <= date && x.end >= date).sort((a, b) => (a.start < b.start ? 1 : -1))[0] || null;
}

runOf(1, 'A, the day loop: Today, the ticks and the Work Log, the main button and the Home card, the next day, each task opened', {
  '0.5': 'ground: the phase holding today made Read and ending two days on, today\'s Tasks hold two Read tasks or more',
  A1: 'Study\'s Home says "Week N, Day M" (a plan started today: Week 1, Day 1), names today\'s phase, and shows today\'s tasks as separate items in order, each with its minutes',
  A2: 'a click on the first task\'s tick marks it done and adds one Work Log row: dated today, of its paper, its minutes the minutes the task shows; Days\' Done for today follows (minutes / 60) and the paper\'s part of Progress shows the time',
  A3: 'unticked, the task\'s Work Log row goes; ticked again, there is exactly one row for it',
  A4: 'the ticked task\'s minutes changed on the task: its Work Log row and Days\' Done follow, still one row',
  A5: 'Study\'s main button, on this reading day, leads to today\'s tasks (or the first undone task in its tool), not an empty question session',
  A6: 'the app Home\'s Study card leads to today\'s tasks the same way',
  '0.6': 'ground: the clock moved on (Pacific/Kiritimati): today is after the day before, which kept its Tasks; today holds a Read task starting after page 1',
  A7: 'the next day the task left unticked is on Today marked with its day, with a control to move it; moved to today, it shows among today\'s tasks without the mark, also after Home is opened again',
  '0.7': 'ground: the phase\'s Work set to Problems, then Practice Exams, then (after Worksheets made a coverage series) Quizzes, today holds a task of each',
  A8: 'each task\'s Open lands in its place: a Read task the guide at its first page; a problems task Worksheets with that paper\'s problems only; a practice exam its PDF; a coverage quiz Worksheets serving that quiz',
}, async (S, c) => {
  const ws = S.workspace;
  const p = planOf(ws);
  if (!wholePlan(p)) throw new Error('no plan in the base workspace');
  const E = await S.today();
  const ph = must(phaseOn(ws, p, E), `a Study phase holding today ${E}`);
  await setProp(S, ph.pageId, 'Work', 'Read');
  await setProp(S, ph.pageId, 'End', addDays(E, 2));
  const eT = await settledDay(S, p, E, (t) => parts(t).length >= 2 && parts(t).every((x) => /^Read /.test(x)));
  const tasks = parts(eT);
  await check(c, '0.5', async () => [tasks.length >= 2, { today: E, phase: ph.title, tasks: dayRow(ws, p, E)?.tasks }]);
  if (tasks.length < 2) throw new Error('today has not the two Read tasks the run stands on');
  const paperOfTask = (t) => PAPERS.find((x) => new RegExp(`^(?:Read |Notes on )?${esc(x.name)}(?:,|$)`).test(t)) || null;
  const shownOk = await openHome(S, tasks, 12_000);
  await S.shot('A-today');

  await check(c, 'A1', async () => {
    const mon = mondayOf(E);
    const N = Math.round((utc(mon) - utc(mondayOf(D.START))) / (7 * DAY_MS)) + 1;
    const M = daysIn(ws, p).filter((d) => d.date >= mon && d.date <= E && d.date >= D.START && d.type === 'Study').length;
    const t = await S.td('text');
    const wd = new RegExp(`\\bweek\\s*${N}\\b[^\\n\\d]{0,6}\\bday\\s*${M}\\b`, 'i').test(t);
    const lines = await S.td('lines', tasks);
    const inOrder = lines.every(Boolean) && lines.every((x, i) => i === 0 || x.order > lines[i - 1].order);
    const mins = [];
    for (let i = 0; i < tasks.length; i++) mins.push((await lineMinutes(S, tasks, i)).minutes);
    return [shownOk && wd && t.includes(ph.title) && inOrder && mins.every((m) => m > 0), { want: `Week ${N}, Day ${M}`, said: (/\bweek\s*\d+\b[^\n\d]{0,6}\bday\s*\d+\b/i.exec(t) || ['none'])[0], phaseNamed: t.includes(ph.title), separateInOrder: inOrder, minutesPerTask: tasks.map((x, i) => `${x}: ${mins[i] ?? 'none'}`) }];
  });

  const first = tasks[0];
  const paper = paperOfTask(first);
  const mine = () => logRows(ws, S.zone).filter((r) => paper && rowOfPaper(ws, r, paper) && r.date === E);
  const logBefore = new Set(logRows(ws, S.zone).map((r) => r.pageId));
  let shownMin = null;
  await check(c, 'A2', async () => {
    must(paper, `the paper of "${first}"`);
    await S.cmd('study.openProgress', SUBJECT); await sleep(1800);
    const progBefore = paperPart(await S.td('text'), paper);
    await openHome(S, tasks, 8000);
    const lm = await lineMinutes(S, tasks, 0);
    shownMin = lm.minutes;
    must(await clickTick(S, tasks, 0), `a tick for "${first}"`);
    const on = await waitTicked(S, tasks, 0, true);
    const added = await until(() => { const n = logRows(ws, S.zone).filter((r) => !logBefore.has(r.pageId)); return n.length ? n : null; }, 6000, 200) || [];
    await sleep(1500);
    const row = added[0] || null;
    const rowOk = added.length === 1 && row.date === E && rowOfPaper(ws, row, paper) && shownMin > 0 && row.minutes !== null && near(row.minutes, shownMin, lm.byHours);
    const done = await until(() => { const d = dayRow(ws, p, E); return d && row && Math.abs(d.done - row.minutes / 60) <= 0.02 ? d.done : null; }, 6000, 200);
    await S.cmd('study.openProgress', SUBJECT); await sleep(1800);
    const progAfter = paperPart(await S.td('text'), paper);
    const progOk = !!row && progAfter !== progBefore && minutesIn(progAfter).some((x) => near(x.v, row.minutes, x.byHours));
    await S.shot('A-progress-after-tick');
    await openHome(S, tasks, 8000);
    return [on && rowOk && done !== null && progOk, { ticked: on, shownMinutes: shownMin, rowsAdded: added.map((r) => `${r.date} ${r.minutes} min ${r.raw.slice(0, 160)}`), daysDone: dayRow(ws, p, E)?.done, progressBefore: progBefore.slice(0, 120), progressAfter: progAfter.slice(0, 120) }];
  });

  await check(c, 'A3', async () => {
    await openHome(S, tasks, 8000);
    await clickTick(S, tasks, 0);
    const off = await waitTicked(S, tasks, 0, false);
    const gone = await until(() => mine().length === 0, 6000, 200);
    const whenOff = mine().length;
    await clickTick(S, tasks, 0);
    const on = await waitTicked(S, tasks, 0, true);
    await until(() => mine().length === 1, 6000, 200);
    await sleep(1500);
    return [off && !!gone && on && mine().length === 1, { unticked: off, rowsWhenUnticked: whenOff, tickedAgain: on, rowsNow: mine().length }];
  });

  await check(c, 'A4', async () => {
    await openHome(S, tasks, 8000);
    await S.td('ticks', tasks);
    let l = must(await S.td('line', 0), `the line of "${first}"`);
    const to = Math.max(5, Math.round((shownMin || 30) + 17));
    let field = l.controls.find((x) => (x.tag === 'INPUT' || x.tag === 'TEXTAREA') && /\bmin(ute)?s?\b/i.test(x.name));
    let how = 'a minutes field on the line';
    if (!field) {
      const btn = l.controls.find((x) => /\bmin(ute)?s?\b|\btime\b|\bedit\b/i.test(x.name) && !/\bopen\b/i.test(x.name));
      if (btn) {
        await S.click(btn); await sleep(600); how = `pressed "${btn.name}"`;
        const f = await until(async () => (await S.apFind('body', /\bmin(ute)?s?\b/i, 'input:not([type="checkbox"]), [role="spinbutton"], textarea')).find((h) => !h.disabled), 3000, 150);
        if (f) field = f;
      }
    }
    if (!field) return [false, { found: 'no way to change the minutes on the task\'s line', controls: l.controls.map((x) => x.name) }];
    await S.click(field); await S.key('Control+A'); await S.page.keyboard.type(String(to)); await S.key('Enter'); await sleep(300); await S.key('Tab');
    const followed = await until(() => { const r = mine(); return r.length === 1 && near(r[0].minutes, to, false) ? r : null; }, 6000, 200);
    const done = await until(() => { const d = dayRow(ws, p, E); return d && Math.abs(d.done - to / 60) <= 0.02 ? d.done : null; }, 6000, 200);
    return [!!followed && done !== null, { how, typed: to, rows: mine().map((r) => `${r.minutes} min`), daysDone: dayRow(ws, p, E)?.done }];
  });

  const firstGuide = noExt(base(must(paperOfTask(tasks[1]) || paper, 'a paper').guide));
  const MAIN = /^(study|start|start session|start studying|study now|begin|continue|resume|start (?:the )?day)\b/i;
  await check(c, 'A5', async () => {
    await openHome(S, tasks, 8000);
    const fold0 = tasks.map(fold);
    const pick = (bs) => { const m = bs.filter((b) => MAIN.test(b.name) && !fold0.some((f) => fold(b.name).includes(f))); return m.find((b) => /primary/i.test(b.cls)) || m[0] || null; };
    let btn = pick(await S.td('buttons'));
    let where = 'Study\'s Home';
    if (!btn) { await S.apPress('body', /^Study$/, '.activity-bar-item'); await sleep(800); const sb = (await S.apFind('sidebar', MAIN, 'button, [role="button"]')).filter((b) => !b.disabled); btn = sb[0] || null; where = 'Study\'s sidebar'; }
    if (!btn) return [false, { found: 'no main button on Study\'s Home or sidebar', buttons: (await S.td('buttons')).map((b) => b.name).slice(0, 20) }];
    await S.click(btn);
    const land = await landedOnToday(S, tasks.slice(1), firstGuide);
    await S.shot('A-main-button');
    return [land.ok, { pressed: `${btn.name} (${where})`, ...land }];
  });

  await check(c, 'A6', async () => {
    await S.cmd('home.open'); await sleep(2000);
    await S.shot('A-app-home');
    const card = await S.td('studyCard');
    if (!card || !card.buttons.length) return [false, { found: 'no Study card with a button on the app Home', card }];
    await S.click(card.buttons[0]);
    const land = await landedOnToday(S, tasks.slice(1), firstGuide);
    await S.shot('A-home-card');
    return [land.ok, { card: card.text.slice(0, 100), pressed: card.buttons[0].name, ...land }];
  });

  // The next day.
  await S.close();
  S.zone = LATE_ZONE;
  await S.open();
  const L = await S.today();
  console.log(`   note: today was ${E} (${ZONE}) and is ${L} (${LATE_ZONE})`);
  await sleep(4000);
  const lT = await settledDay(S, p, L, (t) => parts(t).length > 0, 15_000);
  const lTasks = parts(lT);
  const readAfter1 = lTasks.find((t) => { const m = /^Read (.+?), (?:pages (\d+) to \d+|p\. (\d+))$/.exec(t); return m && Number(m[2] || m[3]) > 1; }) || null;
  await check(c, '0.6', async () => [L > E && dayRow(ws, p, E)?.tasks === eT && !!readAfter1, { E, L, eKept: dayRow(ws, p, E)?.tasks === eT, lTasks }]);

  const carried = tasks.slice(1);
  await check(c, 'A7', async () => {
    if (!carried.length) return [false, 'nothing left unticked'];
    const all = [...carried, ...lTasks];
    await openHome(S, lTasks, 12_000);
    const t = await S.td('ticks', all);
    const others = lTasks.map((_, j) => carried.length + j);
    const a = t[0] ? await S.td('around', 0, others) : null;
    const marked = !!a && dayMarks(E, L).some((re) => re.test(a.line) || re.test(a.name) || (!a.groupHasOthers && re.test(a.group)));
    await S.shot('A-next-day');
    const l = t[0] ? await S.td('line', 0) : null;
    const mv = l ? l.controls.find((x) => /\b(move|reschedule|later|another day)\b/i.test(x.name)) : null;
    const state = { carried: carried[0], shown: !!t[0], notTicked: !!t[0] && !t[0].checked, marked, line: a ? a.line.slice(0, 120) : '', moveControl: mv ? mv.name : 'none' };
    if (!t[0] || !mv) return [false, state];
    await S.click(mv); await sleep(700);
    let how = '';
    const item = (await S.apFind('body', /\btoday\b/i, MENU_ITEMS + ', button, [role="button"]')).find((h) => !h.disabled && !/\bweek\b/i.test(h.name));
    if (item) { await S.click(item); how = `picked ${item.name}`; } else if (await S.sb('pickerOpen')) { await walkCalendar(S, L); await S.key('Enter'); how = 'calendar set to today'; } else how = 'nothing offered today';
    await sleep(1500);
    const moved = async () => {
      const tk = await S.td('ticks', [carried[0]]);
      if (!tk[0]) return null;
      const ar = await S.td('around', 0, []);
      const still = dayMarks(E, L).some((re) => re.test(ar.line) || re.test(ar.name));
      return still ? null : ar.line.slice(0, 120);
    };
    const now = await until(moved, 5000, 250);
    await openHome(S, lTasks, 8000);
    const again = await until(moved, 5000, 250);
    return [marked && state.notTicked && !!now && !!again, { ...state, how, afterMove: now || 'still marked or gone', afterHomeAgain: again || 'still marked or gone' }];
  });

  // Each kind of task, opened.
  const opened = {};
  const openTask = async (task) => {
    await openHome(S, [task], 10_000);
    const o = (await S.td('opens', [task]))[0];
    if (!o) return null;
    await S.click(o);
    await sleep(500);
    return o.name;
  };
  if (readAfter1) {
    const m = /^Read (.+?), (?:pages (\d+) to \d+|p\. (\d+))$/.exec(readAfter1);
    const pp = PAPERS.find((x) => x.name === m[1]);
    const at = Number(m[2] || m[3]);
    const name = await openTask(readAfter1);
    const a = name && await until(async () => { const x = await S.td('active'); return x && fold(x.all + x.tabs.join(' ')).includes(fold(noExt(base(pp.guide)))) ? x : null; }, 8000, 150);
    const pg = a && await until(async () => { const v = await S.td('pdfPage'); return v === String(at) ? v : null; }, 8000, 200);
    opened.read = { ok: !!a && !!pg, task: readAfter1, control: name || 'none', page: await S.td('pdfPage'), want: at };
  } else opened.read = { ok: false, task: 'no Read task after page 1 today' };
  const setWork = async (work, ok) => { await setProp(S, ph.pageId, 'Work', work); return settledDay(S, p, L, ok, 25_000); };
  const probT = await setWork('Problems', (t) => parts(t).some((x) => /, problems? \d+/.test(x)));
  const probTask = parts(probT).find((x) => /, problems? \d+/.test(x)) || null;
  if (probTask) {
    const pp = PAPERS.find((x) => probTask.startsWith(`${x.name},`));
    const name = await openTask(probTask);
    const titles = bankOf(ws);
    const r = name && await until(async () => {
      if (!(await S.ap('worksheetsShown'))) return null;
      const t = await S.td('text');
      const mineT = titles.filter((b) => paperOfBank(b.paper) === pp && t.includes(b.title)).length;
      const others = titles.filter((b) => paperOfBank(b.paper) !== pp && t.includes(b.title)).length;
      return mineT > 0 && others === 0 ? { mineT, others } : null;
    }, 8000, 250);
    const t = await S.td('text');
    opened.problems = { ok: !!r, task: probTask, control: name || 'none', worksheets: await S.ap('worksheetsShown'), ofPaper: titles.filter((b) => paperOfBank(b.paper) === pp && t.includes(b.title)).length, ofOthers: titles.filter((b) => paperOfBank(b.paper) !== pp && t.includes(b.title)).length };
    await S.shot('A-open-problems');
  } else opened.problems = { ok: false, task: 'no problems task today' };
  const examT = await setWork('Practice Exams', (t) => parts(t).some((x) => /^Practice exam: /i.test(x)));
  const examTask = parts(examT).find((x) => /^Practice exam: /i.test(x)) || null;
  if (examTask) {
    const nm = examTask.replace(/^Practice exam: /i, '');
    const name = await openTask(examTask);
    const a = name && await until(async () => { const x = await S.td('active'); return x && new RegExp(`${esc(nm)}(?!\\d)`, 'i').test(`${x.all} ${x.tabs.join(' ')}`) && /\.pdf\b/i.test(`${x.all} ${x.tabs.join(' ')}`) ? x : null; }, 8000, 150);
    opened.exam = { ok: !!a, task: examTask, control: name || 'none' };
  } else opened.exam = { ok: false, task: 'no practice exam task today' };
  // A coverage series in Worksheets (defaults), then Quizzes.
  await S.page.evaluate(installAskHelpers);
  S.run('worksheet.newCoverageQuizzes');
  for (let i = 0, end = Date.now() + 12_000; Date.now() < end && i < 20; i++) {
    const f = await S.page.evaluate(() => window.__ask.fields());
    if (f.where === 'inputbox') { await S.key('Enter'); await sleep(500); continue; }
    if (f.where === 'dialog' && f.fields.length) { const b = await S.page.evaluate(() => window.__ask.submit()); if (b) await S.click(b); else await S.key('Enter'); break; }
    if (quizzes(ws).length) break;
    await sleep(300);
  }
  await until(() => quizzes(ws).length >= 2, 15_000, 250);
  const series = quizzes(ws);
  const quizT = await setWork('Quizzes', (t) => parts(t).some((x) => /^Coverage quiz \d+ of \d+/i.test(x)));
  const quizTask = parts(quizT).find((x) => /^Coverage quiz \d+ of \d+/i.test(x)) || null;
  if (quizTask) {
    const [, k, N] = /^Coverage quiz (\d+) of (\d+)/i.exec(quizTask).map(Number);
    const q = series.find((x) => x.k === k && x.N === N) || series.find((x) => x.k === k) || null;
    const titlesOfQ = q ? bankOf(ws).filter((b) => q.ids.includes(Number(b.id))).map((b) => b.title) : [];
    const name = await openTask(quizTask);
    const r = name && await until(async () => {
      const s = await S.ap('quizShown');
      const t = await S.td('text');
      return s.bar && (t.includes(`Coverage ${k} of ${N}`) || titlesOfQ.includes(s.title)) ? s : null;
    }, 8000, 250);
    opened.quiz = { ok: !!r, task: quizTask, control: name || 'none', series: series.length, shown: await S.ap('quizShown') };
    await S.shot('A-open-quiz');
  } else opened.quiz = { ok: false, task: 'no coverage quiz task today', series: series.length };
  await check(c, '0.7', async () => [!!probTask && !!examTask && !!quizTask && series.length > 0, { probTask, examTask, quizTask, quizzesMade: series.length }]);
  await check(c, 'A8', async () => [['read', 'problems', 'exam', 'quiz'].every((k) => opened[k] && opened[k].ok), opened]);
});

runOf(2, 'B, a subject in one go: New Subject ends with its plan, in Study, papers in the syllabus\'s order, the workbook and the exams placed', {
  '0.8': 'ground: New Subject reads the syllabus and places the folder\'s files (the practice exams among them), as today',
  B1: 'New Subject ends with a plan made under the subject (a plan step in the same flow, or made by it); the probe never runs New Plan',
  B2: 'when the flow ends, Study is in front, on the subject (its name shown)',
  B3: 'the papers are in the syllabus\'s order (Venter, Mack (1994), Clark, Goldfarb (2010)): in Study\'s sidebar, and in the plan\'s Read tasks',
  B4: 'Worksheets holds the workbook\'s problems by paper (Venter 4, Mack (1994) 6, Clark 5) and each practice exam is placed once in the plan, the probe importing nothing itself',
}, async (S, c) => {
  const ws = S.workspace;
  setDates(await S.today());
  await check(c, '0.8', async () => { await startSubject(S); return [true, 'syllabus read, files placed']; });
  const flow = [];
  let planFilled = false;
  for (let i = 0; i < 14; i++) {
    const imp = (await S.apFind('body', /^Import \d+ Problems?$/, 'button')).find((h) => !h.disabled);
    if (imp) { await S.click(imp); flow.push(imp.name); await sleep(1500); continue; }
    if (await S.ap('formOpen')) {
      if (!planFilled && (await S.field(PF.day('Mon', 'Personal')))) { const f = await fillPlan(S, false); planFilled = true; flow.push(`plan step: ${f.length} fields`); continue; }
      const fwd = (await S.apFind('form', /^(create( subject| plan)?|next|continue|done|finish|make (the )?plan)\b/i, 'button')).find((h) => !h.disabled);
      if (!fwd) { flow.push(`stuck: ${norm(await S.ap('formText')).slice(0, 120)}`); break; }
      await S.click(fwd); flow.push(fwd.name); await sleep(1500);
      continue;
    }
    // The sheet closed: wait a moment for a next step of the same flow.
    const more = await until(async () => (await S.ap('formOpen')) || (await S.apFind('body', /^Import \d+ Problems?$/, 'button')).length > 0, 4000, 200);
    if (!more) break;
  }
  await sleep(3000);
  console.log(`   flow: ${flow.join(' > ')}`);
  const p = planOf(ws);
  await S.shot('B-flow-ended');
  await check(c, 'B1', async () => [wholePlan(p) && daysIn(ws, p).length > 0, { flow, plan: p.page ? p.page.title : 'none', days: daysIn(ws, p).length }]);
  await check(c, 'B2', async () => {
    const a = await S.td('active');
    const t = await S.td('text');
    return [!!a && /study/i.test(a.all) && t.includes(SUBJECT), { active: a && a.all.slice(0, 160), tabs: a && a.tabs, subjectShown: t.includes(SUBJECT) }];
  });
  await check(c, 'B3', async () => {
    await S.apPress('body', /^Study$/, '.activity-bar-item'); await sleep(1200);
    const side = await S.ap('seen', 'sidebar');
    const at = PAPERS.map((x) => fold(side).indexOf(fold(x.name)));
    const sideOk = at.every((x) => x >= 0) && at.every((x, i) => i === 0 || x > at[i - 1]);
    const order = [];
    for (const d of daysIn(ws, p)) for (const t of parts(d.tasks)) { const m = /^Read (.+?)(?:,|$)/.exec(t); if (m && !order.includes(m[1])) order.push(m[1]); }
    const planOk = same(order, PAPERS.map((x) => x.name));
    return [sideOk && planOk, { sidebarPositions: Object.fromEntries(PAPERS.map((x, i) => [x.name, at[i]])), readOrder: order }];
  });
  await check(c, 'B4', async () => {
    const by = bankByPaper(ws);
    const exams = EXAMS.map((f) => { const n = noExt(base(f)); return daysIn(ws, p).reduce((k, d) => k + (String(d.tasks).match(new RegExp(`${esc(n)}(?!\\d)`, 'gi')) || []).length, 0); });
    return [PAPERS.filter((x) => x.bank).every((x) => by[x.name] === x.problems) && exams.every((n) => n === 1), { bank: by, examsPlaced: Object.fromEntries(EXAMS.map((f, i) => [noExt(base(f)), exams[i]])) }];
  });
}, { fresh: true });

/** The Plan view: Study's sidebar place Plan if there is one, else study.openPlan. */
async function openPlanView(S) {
  await S.apPress('body', /^Study$/, '.activity-bar-item'); await sleep(800);
  const place = (await S.apFind('sidebar', new RegExp(`^(plan|${esc(PLAN)})$`, 'i'))).find((h) => !h.disabled);
  if (place) { await S.click(place); await sleep(1500); return 'the sidebar\'s Plan'; }
  const r = await S.cmd('study.openPlan', SUBJECT);
  await sleep(1500);
  return r.ok ? 'study.openPlan' : `study.openPlan failed: ${r.e}`;
}
const CHANGE = /\b(change|edit|adjust)\b.*\bplan\b|^(change|edit)\b.*…$/i;
/** From the Plan view, the control that reopens the plan's sheet; pressed. */
async function reopenSheet(S) {
  const how = await openPlanView(S);
  let ctl = (await S.apFind('editor', CHANGE, 'button, [role="button"], a[href], [role="link"]')).find((h) => !h.disabled);
  if (!ctl) {
    const more = (await S.apFind('editor', /^more( actions)?\b/i, 'button, [role="button"]')).find((h) => !h.disabled);
    if (more) { await S.click(more); await sleep(600); ctl = (await S.apFind('body', CHANGE, MENU_ITEMS)).find((h) => !h.disabled); }
  }
  if (!ctl) return { ok: false, how, why: 'no Change Plan / Edit Plan control on the Plan view' };
  await S.click(ctl);
  const open = await until(async () => (await S.sb('formOpen')) && ((await S.field(PF.exam)) || (await S.field(PF.name))), 8000, 100);
  return { ok: !!open, how, control: ctl.name };
}
const SAVE = /^(save|update|apply|done|create)( changes| plan)?$/i;
const YES = '^(yes|keep|continue|confirm|use|take|save anyway|ok|i\'?m sure)\\b';
const NO = '^(no|cancel|back|change|go back|edit)\\b';
/** Press Save; returns the question asked after it (or null) within `ms`. */
async function saveAndAsk(S, ms = 4000) {
  const before = await S.ap('buttonKeys');
  const save = (await S.find(SAVE)).find((x) => !x.disabled);
  if (!save) return { pressed: false };
  await S.click(save);
  const q = await until(() => S.ap('question', before, YES, NO), ms, 150);
  return { pressed: save.name, q };
}

runOf(3, 'C, changing the plan in Study: the sheet reopened on the plan, a break and a phase moved, the checks asked, the guide', {
  C1: 'from the Plan view a control reopens the plan\'s sheet on the plan: its name, exam and start dates, the break PTO with its dates, its phases with their Work and dates',
  C2: 'the break moved and a phase\'s first day moved two days later, saved: Days show the break on its new days (rest, no hours) and not on the old, the phase not on the two days it gave up; one plan only; reopened, the sheet shows the moved break',
  C3: 'a weekday of 56 h: after Save a question with yes and no; no keeps the plan as it was; yes takes it (that weekday\'s days have 56 h)',
  C4: 'a break longer than a week: after Save a question with yes and no; no keeps the break as it was; yes takes it (its days rest)',
  C5: 'a control on the Plan view (Guide, How to Change the Plan, Help) opens words about changing the plan that speak of breaks and phases',
}, async (S, c) => {
  const ws = S.workspace;
  const p = planOf(ws);
  if (!wholePlan(p)) throw new Error('no plan in the base workspace');
  const studyPhases = () => phasesIn(ws, p).filter((x) => x.kind === 'Study');
  let opened = null;
  await check(c, 'C1', async () => {
    opened = await reopenSheet(S);
    await S.shot('C-reopened');
    if (!opened.ok) return [false, opened];
    const name = (await S.field(PF.name))?.value ?? '';
    const exam = ctlIso(await S.field(PF.exam));
    const start = ctlIso(await S.field(PF.start));
    const br = await S.sb('breakBlock', D.PTO.name);
    const brDates = br ? br.dates.map(ctlIso) : [];
    const blocks = await S.sb('phases');
    const want = studyPhases();
    const phasesOk = want.length > 0 && want.every((w) => blocks.some((b) => b.work.toLowerCase() === w.work.toLowerCase() && b.dates.map(ctlIso).includes(w.start) && b.dates.map(ctlIso).includes(w.end)));
    return [name === PLAN && exam === D.EXAM && start === D.START && same(brDates, [D.PTO.start, D.PTO.end]) && phasesOk, { ...opened, name, exam, start, break: brDates, phasesOnSheet: blocks.map((b) => `${b.name || '?'} [${b.work}] ${b.dates.map(ctlIso).join('..')}`), phasesOfPlan: want.map((w) => `${w.title} [${w.work}] ${w.start}..${w.end}`) }];
  });
  const NEW_PTO = { start: addDays(D.B, 16), end: addDays(D.B, 18) };
  await check(c, 'C2', async () => {
    must(opened && opened.ok, 'the reopened sheet');
    const br = must(await S.sb('breakBlock', D.PTO.name), 'the break PTO on the sheet');
    const e1 = await setDate(S, br.dates[1].k, NEW_PTO.end);
    const s1 = await setDate(S, br.dates[0].k, NEW_PTO.start);
    const target = studyPhases().filter((x) => daysFrom(x.start, x.end) >= 4 && x.start > D.START).sort((a, b) => (a.start < b.start ? 1 : -1))[0];
    must(target, 'a Study phase of five days or more after the start');
    const blocks = await S.sb('phases');
    const blk = must(blocks.find((b) => b.dates.map(ctlIso).includes(target.start) && b.work.toLowerCase() === target.work.toLowerCase()), `the phase ${target.title} on the sheet`);
    const firstK = blk.dates.find((d) => ctlIso(d) === target.start).k;
    const newStart = addDays(target.start, 2);
    const ps = await setDate(S, firstK, newStart);
    await sleep(800);
    const sv = await saveAndAsk(S, 2500);
    if (sv.q) { await S.click(sv.q.yes); }
    await sleep(500);
    const days = () => daysIn(ws, p);
    const ok = () => {
      const d = days();
      const at = (x) => d.find((r) => r.date === x);
      return range(NEW_PTO.start, NEW_PTO.end).every((x) => at(x)?.type === 'Rest' && at(x)?.planned === 0)
        && range(D.PTO.start, D.PTO.end).every((x) => at(x)?.type === 'Study' && at(x)?.planned > 0)
        && [target.start, addDays(target.start, 1)].every((x) => at(x) && at(x).phase !== target.title)
        && at(newStart)?.phase === target.title;
    };
    const took = await until(ok, 10_000, 250);
    const d = days();
    const plans = planOf(ws).count;
    const again = await reopenSheet(S);
    const br2 = again.ok ? await S.sb('breakBlock', D.PTO.name) : null;
    const shownAgain = br2 ? br2.dates.map(ctlIso) : [];
    await S.shot('C-after-save');
    return [!!took && plans === 1 && studyPlans(ws) === 1 && same(shownAgain, [NEW_PTO.start, NEW_PTO.end]), { set: { breakEnd: e1, breakStart: s1, phaseStart: ps }, saved: sv.pressed || 'no Save', askedOnSave: sv.q ? sv.q.text.slice(0, 80) : 'no', phase: `${target.title} ${target.start} → ${newStart}`, days: [...range(D.PTO.start, D.PTO.end), ...range(NEW_PTO.start, NEW_PTO.end), target.start, addDays(target.start, 1), newStart].map((x) => { const r = d.find((y) => y.date === x); return r ? `${x} ${r.type} ${r.planned}h ${r.phase}` : `${x} none`; }), plans, reopenedBreak: shownAgain }];
  });
  const mondays = () => daysIn(ws, p).filter((d) => weekdayOf(d.date) === 'Mon' && d.type === 'Study');
  const has56 = () => mondays().some((d) => d.standard === 56 || d.planned === 56);
  const ensureOpen = async () => { if (!(await S.sb('formOpen'))) { const r = await reopenSheet(S); must(r.ok, 'the plan\'s sheet reopened'); } };
  await check(c, 'C3', async () => {
    await ensureOpen();
    const f = must(await S.field(PF.day('Mon', 'Personal')), 'Monday\'s personal hours on the sheet');
    await typeInto(S, f, 56); await S.key('Tab'); await sleep(400);
    const sv = await saveAndAsk(S);
    const q1 = sv.q;
    const topical = !!q1 && /\b56\b|\bhours?\b|\bh\b/i.test(q1.text);
    if (q1 && q1.no) await S.click(q1.no); else await S.key('Escape');
    await sleep(2500);
    const keptOnNo = !has56();
    await ensureOpen();
    const f2 = await S.field(PF.day('Mon', 'Personal'));
    if (f2 && f2.value !== '56') { await typeInto(S, f2, 56); await S.key('Tab'); await sleep(400); }
    const sv2 = await saveAndAsk(S);
    if (sv2.q) await S.click(sv2.q.yes);
    const took = await until(has56, 10_000, 250);
    await S.shot('C-56h');
    return [!!q1 && !!q1.no && topical && keptOnNo && !!sv2.q && !!took, { saved: sv.pressed || 'no Save', question: q1 ? q1.text.slice(0, 160) : 'none asked', yes: q1?.yes?.name, no: q1?.no?.name || 'none', keptOnNo, takenOnYes: !!took, mondays: mondays().slice(0, 3).map((d) => `${d.date} ${d.standard}`) }];
  });
  const LONG = { start: NEW_PTO.start, end: addDays(NEW_PTO.start, 9) };
  const longTaken = () => range(LONG.start, LONG.end).every((x) => { const r = daysIn(ws, p).find((y) => y.date === x); return r && r.type === 'Rest'; });
  await check(c, 'C4', async () => {
    await ensureOpen();
    const br = must(await S.sb('breakBlock', D.PTO.name), 'the break PTO on the sheet');
    await setDate(S, br.dates[1].k, LONG.end);
    const sv = await saveAndAsk(S);
    const q1 = sv.q;
    const topical = !!q1 && /\bweeks?\b|\bdays?\b|\blong\b|\bPTO\b|\bbreak\b/i.test(q1.text);
    if (q1 && q1.no) await S.click(q1.no); else await S.key('Escape');
    await sleep(2500);
    const keptOnNo = !longTaken();
    await ensureOpen();
    const br2 = must(await S.sb('breakBlock', D.PTO.name), 'the break PTO on the sheet, again');
    if (ctlIso(br2.dates[1]) !== LONG.end) await setDate(S, br2.dates[1].k, LONG.end);
    const sv2 = await saveAndAsk(S);
    if (sv2.q) await S.click(sv2.q.yes);
    const took = await until(longTaken, 10_000, 250);
    return [!!q1 && !!q1.no && topical && keptOnNo && !!sv2.q && !!took, { saved: sv.pressed || 'no Save', question: q1 ? q1.text.slice(0, 160) : 'none asked', no: q1?.no?.name || 'none', keptOnNo, takenOnYes: !!took }];
  });
  await check(c, 'C5', async () => {
    if (await S.sb('formOpen')) { const cancel = (await S.find(/^cancel$/i))[0]; if (cancel) await S.click(cancel); else await S.key('Escape'); await sleep(800); }
    await openPlanView(S);
    const before = await S.td('active');
    const g = (await S.apFind('editor', /\bguide\b|\bhow to (change|edit)\b|\bhelp\b/i, 'button, [role="button"], a[href], [role="link"]')).find((h) => !h.disabled);
    if (!g) return [false, { found: 'no Guide / How to Change the Plan / Help control on the Plan view' }];
    const keys = await S.ap('buttonKeys');
    await S.click(g); await sleep(2000);
    const after = await S.td('active');
    const form = (await S.ap('formOpen')) ? await S.ap('formText') : '';
    const text = form || (after && before && after.all !== before.all ? await S.td('text') : '');
    const about = /\bbreaks?\b/i.test(text) && /\bphases?\b/i.test(text) && /\b(change|edit|move)\b/i.test(text);
    await S.shot('C-guide');
    return [!!text && about, { control: g.name, opened: form ? 'a sheet or dialog' : after && before && after.all !== before.all ? `a tab: ${after.tabs.join(',')}` : 'nothing new', words: text.slice(0, 200), newButtons: (await S.ap('buttonKeys')).filter((k) => !keys.includes(k)).length }];
  });
});

const PLACE_RE = (name) => new RegExp(`(?:^|\\s)${esc(name)}(?![A-Za-z])`, 'i');
const SIDE_ITEMS = 'button, [role="button"], [role="treeitem"], a[href], [role="link"], [role="tab"]';
const OLD_LISTS = /^(materials|sessions|question banks|banks|weak spots|marked|units|chapters)\b/i;

runOf(4, 'D, places and words: the sidebar of places, a place reusing its tab, the words Paper and Break', {
  D1: 'Study\'s sidebar shows the places Today, Plan, Progress and the four papers; Materials, Sessions, Question Banks, Weak Spots, Marked and Units are not places of their own beside them',
  D2: 'Today, Plan, Progress and a paper, each pressed twice in the sidebar, leave the tabs as the first press left them; a task\'s Open pressed twice leaves one tab of it',
  D3: 'no "unit" and no "Materials" on Study\'s screens (sidebar, Home, Plan view, Progress, a paper, New Subject, the plan\'s sheet); "Paper" is used; the plan view calls PTO a Break',
}, async (S, c) => {
  const ws = S.workspace;
  await S.apPress('body', /^Study$/, '.activity-bar-item'); await sleep(1200);
  await S.shot('D-sidebar');
  const placeOf = async (name) => (await S.apFind('sidebar', PLACE_RE(name), SIDE_ITEMS)).find((h) => !h.disabled) || null;
  await check(c, 'D1', async () => {
    const want = ['Today', 'Progress', ...PAPERS.map((x) => x.name)];
    const found = {};
    for (const n of want) found[n] = !!(await placeOf(n));
    found.Plan = !!((await placeOf('Plan')) || (await placeOf(PLAN)));
    const papers = (await Promise.all(PAPERS.map((x) => placeOf(x.name)))).filter(Boolean).map((h) => h.k);
    const lists = (await S.apFind('sidebar', OLD_LISTS, SIDE_ITEMS));
    const beside = [];
    for (const l of lists) if (!(await S.ap('under', l.k, papers))) beside.push(l.name.slice(0, 40));
    return [Object.values(found).every(Boolean) && beside.length === 0, { places: found, oldListsBesideThePlaces: beside }];
  });
  await check(c, 'D2', async () => {
    const out = {};
    const twice = async (label, find) => {
      const a = await find();
      if (!a) { out[label] = 'no such place'; return false; }
      await S.click(a); await sleep(1500);
      const t1 = (await S.tabs()).map((t) => `${t.active ? '*' : ''}${t.label}`);
      const b = await find();
      if (!b) { out[label] = 'gone after the first press'; return false; }
      await S.click(b); await sleep(1500);
      const t2 = (await S.tabs()).map((t) => `${t.active ? '*' : ''}${t.label}`);
      out[label] = same(t1, t2) ? `same tabs: ${t2.join(', ')}` : `${t1.join(', ')} → ${t2.join(', ')}`;
      return same(t1, t2);
    };
    const oks = [];
    oks.push(await twice('Today', () => placeOf('Today')));
    oks.push(await twice('Plan', async () => (await placeOf('Plan')) || placeOf(PLAN)));
    oks.push(await twice('Progress', () => placeOf('Progress')));
    oks.push(await twice(PAPERS[0].name, () => placeOf(PAPERS[0].name)));
    // A task's Open pressed twice.
    const p = planOf(ws);
    const E = await S.today();
    const tasks = parts(dayRow(ws, p, E)?.tasks).filter((t) => /^Read /.test(t));
    if (tasks.length) {
      await openHome(S, tasks, 10_000);
      const o = (await S.td('opens', [tasks[0]]))[0];
      if (o) {
        await S.click(o); await sleep(1500);
        const n1 = (await S.tabs()).length;
        await openHome(S, tasks, 8000);
        const o2 = (await S.td('opens', [tasks[0]]))[0];
        if (o2) { await S.click(o2); await sleep(1500); }
        const n2 = (await S.tabs()).length;
        out.open = `${n1} tabs, then ${n2}`;
        oks.push(!!o2 && n1 === n2);
      } else { out.open = 'no Open'; oks.push(false); }
    } else { out.open = 'no Read task today'; oks.push(false); }
    return [oks.every(Boolean), out];
  });
  await check(c, 'D3', async () => {
    const screens = {};
    await S.cmd('workbench.action.closeAllEditors').catch(() => {});
    await S.apPress('body', /^Study$/, '.activity-bar-item'); await sleep(1000);
    screens.sidebar = await S.ap('seen', 'sidebar');
    await openHome(S); await sleep(1200); screens.home = await S.td('text');
    await S.cmd('study.openPlan', SUBJECT); await sleep(1800); screens.plan = await S.td('text');
    await S.cmd('study.openProgress', SUBJECT); await sleep(1800); screens.progress = await S.td('text');
    const pp = await placeOf(PAPERS[0].name);
    if (pp) { await S.click(pp); await sleep(1800); } else { await S.cmd('study.openUnit', SUBJECT, PAPERS[0].name); await sleep(1800); }
    screens.paper = await S.td('text');
    S.run('study.newSubject'); await until(() => S.ap('formOpen'), 6000); await sleep(800);
    screens.newSubject = await S.ap('seen', 'form');
    await S.key('Escape'); await sleep(600);
    if (await S.ap('formOpen')) { const x = (await S.apFind('form', /^cancel$/i, 'button'))[0]; if (x) await S.click(x); await sleep(600); }
    S.run('study.newPlan', SUBJECT); await until(() => S.sb('formOpen'), 6000); await sleep(800);
    screens.planSheet = await S.ap('seen', 'form');
    await S.key('Escape'); await sleep(600);
    if (await S.ap('formOpen')) { const x = (await S.apFind('form', /^cancel$/i, 'button'))[0]; if (x) await S.click(x); await sleep(600); }
    const bad = {};
    for (const [k, t] of Object.entries(screens)) {
      const u = String(t).match(/\bunits?\b/gi) || [];
      const m = String(t).match(/\bmaterials?\b/gi) || [];
      if (u.length || m.length) bad[k] = [...new Set([...u, ...m])].join(', ');
    }
    const paperWord = Object.values(screens).some((t) => /\bpapers?\b/i.test(t));
    const breakWord = /\bbreaks?\b/i.test(screens.plan) && screens.plan.includes(D.PTO?.name || 'PTO');
    return [Object.keys(bad).length === 0 && paperWord && breakWord, { forbiddenWords: bad, paperUsed: paperWord, planViewCallsPTOABreak: breakWord, empty: Object.entries(screens).filter(([, t]) => !norm(t)).map(([k]) => k) }];
  });
});

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  CTX.fixtures = await makeFixtures();
  let baseFailed = '';
  for (const r of RUNS) {
    if (ONLY && !ONLY.has(r.n) && !r.base) continue;
    console.log(`\n── ${r.n}. ${r.title}`);
    const tp = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, r.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = !r.base && !r.fresh && baseFailed ? `the base workspace: ${baseFailed}` : '';
    if (r.base || r.fresh || CTX.snapshot) {
      try {
        S = makeSession(await newRoot(r.base ? 'base-made' : `run-${r.n}`, r.base || r.fresh ? CTX.fixtures : CTX.snapshot, BASE_WS));
        await S.open();
        if (!D.B) setDates(await S.today());
        await r.fn(S, c);
      } catch (err) {
        stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
        if (S && S.page) await S.shot(`${r.n}-stopped`);
      } finally {
        if (S) await S.close();
      }
      if (r.base) {
        if (results.filter((x) => x.id.startsWith('0.')).every((x) => x.ok) && !stopped) {
          const snap = path.join(OUT, 'runs', 'base-snapshot');
          await fs.rm(snap, { recursive: true, force: true });
          await fs.cp(BASE_WS, snap, { recursive: true });
          CTX.snapshot = snap;
        } else baseFailed = stopped || 'a ground check failed';
      }
      if (S) await fs.rename(BASE_WS, path.join(S.dir, 'workspace-after')).catch(() => {});
    }
    for (const id of Object.keys(r.checks)) if (!done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
    console.log(`   (${Math.round((Date.now() - tp) / 1000)} s)`);
  }
  console.log('\n── H. Over the whole run');
  const reached = results.some((x) => !x.id.startsWith('0.') && x.ok);
  record('H1', 'no page errors, over a run that reached the piece (a check of it passed)', pageErrors.length === 0 && reached, pageErrors.length ? [...new Set(pageErrors)].slice(0, 6) : reached ? 'none' : 'none, but no check of the piece passed');
  const failed = results.filter((x) => !x.ok);
  const ground = results.filter((x) => x.id.startsWith('0.'));
  console.log(`\n[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((x) => x.id).join(' ')})` : ''}`);
  console.log(`[probe] of them the ground: ${ground.filter((x) => x.ok).length} of ${ground.length} ok; the piece: ${results.filter((x) => !x.id.startsWith('0.') && x.ok).length} of ${results.length - ground.length} ok`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
