// @acceptance: The plan places the work: Phases say what kind of work (Work), Units know their guide's pages (Guide Pages), and Days carry each day's Tasks, read, noted or examined, sized from what was brought in
// Written from the request (piece 3 of the Study core, the owner's words
// 2026-12-01) before the build, by a verifier that did not build it, and seen
// to fail on the app as it was (290170fc). The builder does not edit this
// file: a check that is wrong is reported, not changed.
//
// The request: "What the user needs is a daily task list that is based on the
// plan. Imagine, I log in, and it says Week 1, Day 1 and it shows the things I
// have for that day, it may be phase 1 and I just have a reading and maybe
// some practice problems, or maybe reading and flashcards. These become tasks
// we track and use to track progress." "Have the user set a robust plan ...
// and then they do not have to think about it and they can just execute."
// Piece 3, as agreed: "The plan places the work. Phases as rules over each
// paper's material (read the guide, notes, recipes and problems, everything
// mixed, the hard ones, practice exams where he puts them), sized from what
// was brought in, making each day's tasks." (Piece 4, Today, shows them; not
// here.)
//
// What a person must find when the piece is done (the letter is the
// statement; PARALLX_PROBE_ONLY=1,2 takes the phases of this file):
//
//   A  Phases has a column Work, a select of Read, Notes, Problems, Mixed,
//      Hard Ones, Practice Exams. A new plan has it; a plan made before (here:
//      the column taken out of the file while the app is closed) gets it back
//      when the app opens, and no row is lost.
//   B  Units has a column Guide Pages (a number). For a unit whose Material
//      holds a guide PDF (Guide or Summary in its name) Study fills it with
//      that PDF's page count while it is empty; a number he types is kept.
//   C  Days has a column Tasks (text) that Study keeps and he cannot type into
//      (like Planned). On each study day of a Study phase whose Work is Read,
//      Tasks lists that day's reading: every unit's guide pages are covered
//      exactly once over the phase's study days, as page ranges, in Units
//      order, each day's share in proportion to its planned hours (the plan
//      he follows: Standard unless he chose another), a unit split across days
//      where its pages run over. Rest and holiday days have no Tasks.
//   D  Work = Notes: the same placing, worded as notes, not as reading.
//   E  Work = Practice Exams: each practice exam of the subject's Materials
//      database is placed on exactly one study day of that phase, at most one
//      a day, the first on or near the phase's first study day and the last on
//      or near its last.
//   F  A rule changed (a phase's dates or its Work, a Week block's hours, the
//      plan he follows) places the Tasks again within 8 s, without a restart,
//      from today on: days before today keep theirs; a day he changed (one of
//      its rule cells) keeps its Tasks.
//   G  Study off: nothing is written to Days or Units while it is off; on
//      again, the Tasks catch up. A phase with Work = Problems does not break
//      the plan (its days get some Tasks or none; nothing else changes).
//   H  No page errors.
//    0  is not in the request: the ground the other checks stand on (the app
//       as it is today makes the subject from the syllabus with its files, and
//       the plan, and follows the probe's rules). Its checks pass before the
//       build and must go on passing; every other check fails before it.
//
// How it runs. Each phase gets its own app, profile and workspace, a copy of
// one in which the app itself made, through its sheets, the subject "CAS Exam
// 7 (2027)" from a syllabus with a folder of Rising Fellow files (New
// Subject…, piece 1 and 2) and then the plan "Spring Block" (New Plan…). A
// scripted model stands in for the owner's to read the syllabus (it answers
// the one request holding the syllabus's marker line with the papers as JSON,
// and anything else with "Understood."): it proves the plumbing, never a real
// model's reading. No model is used for the placing. The mouse and the keys
// are real where a person types (the Units table); the rules are written with
// the chat's own tools canvas_set_page_property and canvas_add_database_row,
// as the plan's own acceptance probe writes them.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-placing-acceptance.mjs [outDir]
//
// The fixtures. Guide PDFs with a set number of pages (real PDFs, one line of
// text a page): Mack 1994 Study Guide 12, Venter Study Guide 7, Clark Summary
// 9, Goldfarb Study Guide 6, Brehm Study Guide 10; Mack 1994 Recipe (3 pages)
// is not a guide. Whole-exam files: Practice Exam 1, 2, 3 and a Flashcards PDF.
//
// The dates are counted from today (B, the app's local date when the base
// workspace was made), so "from today on" can be tested. The plan: start B-3,
// exam B+25 (28 days); the usual week, personal Standard hours Mon 2, Tue 3,
// Wed 2, Thu 1, Fri 2, Sat 4, Sun 1, no work hours (every day has hours, so a
// day without Tasks is one the rules empty). The probe then writes the phases:
//   "Start to exam" (the sheet's Study phase)  B-3 .. B+6   Work Read
//   "Notes Pass"    Study                      B+7 .. B+13  Work Notes
//   "Exams"         Study                      B+14 .. B+24 Work Practice Exams
//   "Rest Day"      Rest                       B+4
//   "Holiday"       Holiday                    B+18
// Days before today are never worked out again (the plan as it is), so the
// reading of "Start to exam" may sit only on its days from today on; the
// coverage check counts every study day of the phase, and the proportion
// check is made over the days from today on with the pages they hold.
//
// "Days before today keep theirs" needs days that got Tasks and are now past.
// Phase 2 does that with the clock's zone: the app first runs in
// Pacific/Pago_Pago (UTC-11), the Tasks are placed, and it is opened again in
// Pacific/Kiritimati (UTC+14), 25 hours later in local dates, so a day or two
// that was today is now before today. (Linux and macOS: Windows keeps its own
// zone.)
//
// Where a result is read from. Never from what the probe typed: from the
// workspace's own database file (<workspace>/.parallx/data.db: the databases,
// their columns and rows as the app wrote them), and the canvas table on
// screen (whether a cell opens an editor).
//
// What the probe holds on to (the builder keeps these, or the check fails):
//   - the column names Work (Phases, a select with the six option words),
//     Guide Pages (Units, a number), Tasks (Days, text: a string)
//   - a Days row's Tasks names each unit it reads by the unit's name as Units
//     has it ("Mack (1994)") or by its guide's file name without the
//     extension ("Mack 1994 Study Guide"), each followed (before the next
//     unit's name) by its pages: a range "1-7" ("1–7", "1 to 7", "pp. 1–7")
//     or one page ("p. 8", "page 8")
//   - the wording: a Read day's Tasks hold "read" (Read, reading) and not the
//     word "note(s)"; a Notes day's Tasks hold "note(s)" and not the word
//     "read"
//   - a practice exam is named in Tasks by its file name without the
//     extension ("Practice Exam 2")
//   - Tasks is not typed into: its cell in the canvas table opens no editor,
//     as Planned's does not
//   - as they are today: New Subject (syllabus and materials folder), New Plan
//     (the sheet's fields), the Phases row "Start to exam", the Days columns
//     Date, Type, Phase, Planned, Edited, the Week rows "Personal, <days>",
//     the Plan row's Following, canvas tables ([data-px-surface="database"],
//     .canvas-db-th__name, tr.canvas-db-row, .canvas-db-cell__titletext)
//
// How the request is read where it leaves room (told to the builder):
//   - "a study day": a Days row whose Type is Study and whose Phase is the
//     phase's name; its hours are Planned (work and the personal hours of the
//     plan he follows)
//   - "in proportion": over the days counted, with P pages and H hours in
//     all, a day of h hours holds P*h/H pages, give or take one
//   - "covered exactly once": for each unit, its ranges in date order (and in
//     a day, in the order written) run 1 to N with no gap or overlap, N its
//     guide's pages (the number he typed when he typed one); "in Units order":
//     reading the phase's days in date order, a unit never comes after a later
//     unit of Units (Order)
//   - "on or near": among the phase's study days, the first exam on the first
//     or second, the last on the last or the one before
//   - "within a few seconds": 8 s from the moment the tool answered; "catch
//     up" after Study is turned on: 15 s; a plan made before: 15 s from the
//     app being ready
//   - "keeps its Tasks": the Tasks text is the same, character for character
//
// Not checked here: Problems, Mixed and Hard Ones placing (they rest on
// Worksheets' problems per paper: unit tests); Today (piece 4); a real
// model's reading of the syllabus; the look of the column.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-placing-acceptance'));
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
// Each paper, its guide (the file whose name holds Guide or Summary) and that guide's pages.
const PAPERS = [
  { name: 'Mack (1994)', title: 'Measuring the Variability of Chain Ladder Reserve Estimates', authors: 'Mack', year: 1994, section: 0, link: 'https://www.casact.org/sites/default/files/old/pcas94_mack.pdf', guide: `${RF}/Study Guides/Mack 1994 Study Guide.pdf`, pages: 12 },
  { name: 'Venter (1998)', title: 'Testing the Assumptions of Age-to-Age Factors', authors: 'Venter', year: 1998, section: 0, link: 'https://www.casact.org/sites/default/files/old/pcas98_venter.pdf', guide: `${RF}/Study Guides/Venter Study Guide.pdf`, pages: 7 },
  { name: 'Clark (2003)', title: 'LDF Curve-Fitting and Stochastic Reserving: A Maximum Likelihood Approach', authors: 'Clark', year: 2003, section: 0, link: 'https://www.casact.org/sites/default/files/old/forum03ffclark.pdf', guide: `${RF}/Study Guides/Clark Summary.pdf`, pages: 9 },
  { name: 'Goldfarb (2010)', title: 'P&C Insurance Company Valuation', authors: 'Goldfarb', year: 2010, section: 1, link: '', guide: `${RF}/Study Guides/Goldfarb Study Guide.pdf`, pages: 6 },
  { name: 'Brehm et al. (2007)', title: 'Enterprise Risk Analysis for Property and Liability Insurance Companies', authors: 'Brehm', year: 2007, section: 2, link: '', guide: `${RF}/Study Guides/Brehm Study Guide.pdf`, pages: 10 },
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
    for (const p of PAPERS.filter((x) => x.section === i)) lines.push(`- ${p.authors}, "${p.title}," ${p.year}.${p.link ? ` Available at ${p.link}` : ' Available from the CAS online library.'}`);
    lines.push('');
  });
  return lines.join('\n');
}
const asReply = (p) => ({ name: p.name, title: p.title, authors: p.authors, author: p.authors, year: p.year, ...(p.link ? { link: p.link, url: p.link, source: p.link } : {}) });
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
async function makeFixtures() {
  const dir = path.join(OUT, 'fixtures');
  await fs.rm(dir, { recursive: true, force: true });
  const put = async (rel, body) => { const f = path.join(dir, rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };
  await put(`Exam 7/${SYLLABUS_FILE}`, syllabusText());
  for (const p of PAPERS) await put(p.guide, makePdf(pagesOfText(noExt(base(p.guide)), p.pages)));
  await put(RECIPE.file, makePdf(pagesOfText(noExt(base(RECIPE.file)), RECIPE.pages)));
  for (const f of EXAMS) await put(f, makePdf(pagesOfText(noExt(base(f)), 2)));
  await put(CARDS, makePdf(['What does Mack 1994 estimate?', 'The standard error of the chain ladder reserve.']));
  return dir;
}
/** The page counts of the fixture PDFs, read back from the files (the reference the app is held to). */
async function fixturePageCounts(dir) {
  const out = {};
  for (const p of PAPERS) {
    const body = await fs.readFile(path.join(dir, p.guide), 'latin1');
    out[p.name] = Number((/\/Type \/Pages [^>]*\/Count (\d+)/.exec(body) || [])[1] || 0);
  }
  return out;
}

// ── The plan the base workspace holds ───────────────────────────────────────
const PLAN = 'Spring Block';
const PERSONAL = { Mon: 2, Tue: 3, Wed: 2, Thu: 1, Fri: 2, Sat: 4, Sun: 1 };
const PH = { read: 'Start to exam', notes: 'Notes Pass', exams: 'Exams', rest: 'Rest Day', holiday: 'Holiday' };
const WORKS = ['Read', 'Notes', 'Problems', 'Mixed', 'Hard Ones', 'Practice Exams'];
/** The phases the probe writes, counted from B. */
const spans = (B) => ({
  read: { start: addDays(B, -3), end: addDays(B, 6) },
  notes: { start: addDays(B, 7), end: addDays(B, 13) },
  exams: { start: addDays(B, 14), end: addDays(B, 24) },
  rest: { start: addDays(B, 4), end: addDays(B, 4) },
  holiday: { start: addDays(B, 18), end: addDays(B, 18) },
});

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
function subjectOf(ws) {
  const page = pagesTitled(ws, SUBJECT)[0] || null;
  const under = page ? databases(ws, page.id) : [];
  const named = (t) => under.find((d) => norm(d.title) === t) || null;
  return { page, units: named('Units'), materials: named('Materials'), log: named('Work Log') };
}
function planOf(ws) {
  const s = subjectOf(ws);
  const page = s.page ? pagesTitled(ws, PLAN).find((p) => p.parent_id === s.page.id) || null : null;
  const under = page ? databases(ws, page.id) : [];
  const named = (t) => under.find((d) => norm(d.title) === t) || null;
  return { subject: s, page, plan: named('Plan'), week: named('Week'), phases: named('Phases'), days: named('Days') };
}
const wholePlan = (p) => !!(p.page && p.plan && p.week && p.phases && p.days);
const mustPlan = (ws) => { const p = planOf(ws); if (!wholePlan(p) || !p.subject.units) throw new Error(`no plan "${PLAN}" with Plan, Week, Phases and Days under the subject "${SUBJECT}"`); return p; };
const text = (v) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') : typeof v === 'object' ? (v.text ?? v.value ?? JSON.stringify(v)) : String(v));
/** The Days rows in date order, with their Tasks. */
function daysIn(ws, p) {
  return rowsOf(ws, p.days.id).map((r) => ({
    pageId: r.pageId, title: r.title, date: dateOf(r.values.Date), type: r.values.Type ?? '', phase: norm(Array.isArray(r.values.Phase) ? r.values.Phase.join(', ') : r.values.Phase),
    planned: num(r.values.Planned), edited: r.values.Edited === true || r.values.Edited === 1, tasks: text(r.values.Tasks), has: Object.prototype.hasOwnProperty.call(r.values, 'Tasks'),
  })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
/** The units in Units order, with what they go by in Tasks. */
function unitsIn(ws, p) {
  return rowsOf(ws, p.subject.units.id).map((r) => {
    const paper = PAPERS.find((x) => norm(x.name) === norm(r.title)) || null;
    return { pageId: r.pageId, name: r.title, order: num(r.values.Order), guidePages: r.values['Guide Pages'], material: JSON.stringify(r.values.Material ?? ''), aliases: [r.title, ...(paper ? [noExt(base(paper.guide))] : [])] };
  }).sort((a, b) => a.order - b.order);
}
const tasksByDate = (ws, p) => Object.fromEntries(daysIn(ws, p).map((d) => [d.date, d.tasks]));
const phaseRow = (ws, p, name) => rowsOf(ws, p.phases.id).find((r) => norm(r.title) === name) || null;

// ── Reading Tasks ────────────────────────────────────────────────────────────
/**
 * The page ranges a day's Tasks give: [{ u (index in Units order), a, b }] in
 * the order written. A unit is found by its name or its guide's file name; its
 * pages are the first range (or single page) after it, before the next unit.
 */
function readRanges(taskText, units) {
  const t = String(taskText || '');
  const low = t.toLowerCase();
  const hits = [];
  units.forEach((u, ui) => {
    for (const alias of u.aliases) {
      const a = alias.toLowerCase();
      for (let i = low.indexOf(a); i >= 0; i = low.indexOf(a, i + 1)) hits.push({ i, end: i + a.length, u: ui });
    }
  });
  hits.sort((x, y) => x.i - y.i || (y.end - y.i) - (x.end - x.i));
  const kept = [];
  for (const h of hits) if (!kept.length || h.i >= kept[kept.length - 1].end) kept.push(h);
  const out = [];
  kept.forEach((h, k) => {
    const seg = t.slice(h.end, k + 1 < kept.length ? kept[k + 1].i : t.length);
    let m = /(\d+)\s*(?:-|–|—|to|through)\s*(\d+)/i.exec(seg);
    if (m) { out.push({ u: h.u, a: Number(m[1]), b: Number(m[2]) }); return; }
    m = /\b(?:pp?|pg|pgs|pages?)\.?\s*(\d+)\b/i.exec(seg);
    if (m) out.push({ u: h.u, a: Number(m[1]), b: Number(m[1]) });
  });
  return out;
}
const pagesIn = (ranges) => ranges.reduce((n, r) => n + Math.max(0, r.b - r.a + 1), 0);
const READ_WORDS = (t) => /\bread(ing|s)?\b/i.test(t) && !/\bnotes?\b/i.test(t);
const NOTE_WORDS = (t) => /\bnotes?\b/i.test(t) && !/\bread\b/i.test(t);
const blank = (t) => !norm(t);
/**
 * The placing of a reading phase as the file has it: whether every unit is
 * covered once in Units order, whether the wording holds, whether the days
 * from `today` on share the pages by their hours, and whether its days with
 * no hours, rest or holiday are empty.
 */
function readingOf(ws, p, phaseName, want, { today, wording, keptDates = [] }) {
  const units = unitsIn(ws, p);
  const all = daysIn(ws, p).filter((d) => d.phase === phaseName);
  const study = all.filter((d) => d.type === 'Study' && d.planned > 0);
  const problems = [];
  const seq = [];
  const perUnit = units.map(() => []);
  const perDay = [];
  for (const d of study) {
    const ranges = readRanges(d.tasks, units);
    perDay.push({ date: d.date, planned: d.planned, pages: pagesIn(ranges), tasks: d.tasks });
    for (const r of ranges) { perUnit[r.u].push(r); seq.push(r.u); }
    if (!blank(d.tasks) && wording && !wording(d.tasks)) problems.push(`${d.date}: the wording "${norm(d.tasks).slice(0, 90)}"`);
    if (!blank(d.tasks) && !ranges.length) problems.push(`${d.date}: no unit and pages read in "${norm(d.tasks).slice(0, 90)}"`);
  }
  units.forEach((u, i) => {
    const N = want[u.name];
    let next = 1; let bad = '';
    for (const r of perUnit[i]) { if (r.a !== next || r.b < r.a) { bad = `${r.a}-${r.b} where ${next} was next`; break; } next = r.b + 1; }
    if (!bad && next !== N + 1) bad = perUnit[i].length ? `ends at page ${next - 1} of ${N}` : `none of its ${N} pages placed`;
    if (bad) problems.push(`${u.name}: ${bad}`);
  });
  for (let k = 1; k < seq.length; k++) if (seq[k] < seq[k - 1]) { problems.push(`out of Units order: ${units[seq[k]].name} after ${units[seq[k - 1]].name}`); break; }
  for (const d of all) if ((d.type !== 'Study' || d.planned <= 0) && !blank(d.tasks)) problems.push(`${d.date} (${d.type}, ${d.planned} h): Tasks "${norm(d.tasks).slice(0, 60)}"`);
  // The share by hours, over the days from today on that Study works out again (a kept day aside).
  const counted = perDay.filter((d) => d.date >= today && !keptDates.includes(d.date));
  const P = counted.reduce((n, d) => n + d.pages, 0); const H = counted.reduce((n, d) => n + d.planned, 0);
  const share = counted.map((d) => ({ date: d.date, h: d.planned, pages: d.pages, ideal: H ? Math.round((P * d.planned / H) * 10) / 10 : 0 }));
  const offShare = share.filter((d) => Math.abs(d.pages - d.ideal) > 1.05);
  return { problems, ok: problems.length === 0 && study.length > 0, shareOk: counted.length > 1 && P > 0 && offShare.length === 0, share, offShare, perDay, days: study.length };
}
/** The practice exams of a phase: which day each is on. */
function examsOf(ws, p, phaseName) {
  const days = daysIn(ws, p);
  const study = days.filter((d) => d.phase === phaseName && d.type === 'Study' && d.planned > 0);
  const names = EXAMS.map((f) => noExt(base(f)));
  const re = (n) => new RegExp(`${esc(n)}(?!\\d)`, 'gi');
  const where = Object.fromEntries(names.map((n) => [n, days.filter((d) => re(n).test(d.tasks)).map((d) => ({ date: d.date, count: (d.tasks.match(re(n)) || []).length, inPhase: study.some((s) => s.date === d.date) }))]));
  const problems = [];
  for (const n of names) {
    const w = where[n];
    if (w.length !== 1 || w[0].count !== 1) problems.push(`${n}: on ${w.length ? w.map((x) => `${x.date}${x.count > 1 ? ` (${x.count} times)` : ''}`).join(', ') : 'no day'}`);
    else if (!w[0].inPhase) problems.push(`${n}: on ${w[0].date}, not a study day of ${phaseName}`);
  }
  const placedDays = names.map((n) => (where[n][0] || {}).date).filter(Boolean);
  if (new Set(placedDays).size !== placedDays.length) problems.push(`two exams on one day: ${placedDays.join(', ')}`);
  const idx = placedDays.map((d) => study.findIndex((s) => s.date === d)).filter((i) => i >= 0).sort((a, b) => a - b);
  if (idx.length === names.length) {
    if (idx[0] > 1) problems.push(`the first exam on study day ${idx[0] + 1} of ${study.length}, not on or near the first`);
    if (idx[idx.length - 1] < study.length - 2) problems.push(`the last exam on study day ${idx[idx.length - 1] + 1} of ${study.length}, not on or near the last`);
  }
  for (const d of days.filter((x) => x.phase === phaseName && (x.type !== 'Study' || x.planned <= 0))) if (!blank(d.tasks)) problems.push(`${d.date} (${d.type}): Tasks "${norm(d.tasks).slice(0, 60)}"`);
  return { ok: problems.length === 0, problems, where, studyDays: study.map((s) => s.date) };
}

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
  const on = await page.evaluate(async (id) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true); return true; } catch (e) { return String(e); } }, STUDY);
  if (on !== true) throw new Error(`Study could not be turned on: ${on}`);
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
  must(await until(() => { const s = subjectOf(S.workspace); return s.page && s.units && s.materials ? s : null; }, 20_000, 200), 'the subject page with Units and Materials made by Create');
  await sleep(1500);
}
// New Plan…, as the plan's piece made it.
const PF = {
  name: /^(plan )?name\b/i, exam: /^exam( date)?\b/i, start: /^start( date)?\b/i, goal: /^hours goal\b/i,
  day: (d, account) => new RegExp(`^(?=.*\\b${d}(?:${{ Mon: 'day', Tue: 'sday', Wed: 'nesday', Thu: 'rsday', Fri: 'day', Sat: 'urday', Sun: 'day' }[d]})?\\b)(?=.*\\b${account}\\b)`, 'i'),
};
async function fillField(S, re, value, what) {
  const f = must(await S.field(re), what);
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
  must(await until(async () => (await S.formOpen()) && (await S.field(PF.exam)), 8000, 80), 'the New Plan sheet');
  await sleep(400);
  await fillField(S, PF.name, PLAN, 'the Name field of the New Plan sheet');
  await fillField(S, PF.exam, exam, 'the Exam date field');
  await fillField(S, PF.start, start, 'the Start date field');
  await fillField(S, PF.goal, 100, 'the Hours goal field');
  for (const d of WEEKDAYS) {
    await fillField(S, PF.day(d, 'Personal'), PERSONAL[d], `the personal hours field of ${d}`);
    await fillField(S, PF.day(d, 'Work'), 0, `the work hours field of ${d}`);
  }
  must(await S.press('form', /^create( plan)?$/i, 'button'), 'the Create button of the New Plan sheet');
  must(await until(async () => (await S.tabs()).some((t) => t.active && t.label === PLAN), 40_000, 50), `a tab titled "${PLAN}" after Create`);
}

// The canvas table, with the mouse and the keys.
async function openDb(S, dbId) {
  await S.cmd('canvas.openPage', dbId);
  return !!(await until(() => S.page.evaluate((dbId) => !!window.__ap.tableState(dbId)?.heads?.length, dbId), 8000));
}
async function revealCell(S, dbId, rowTitle, column) {
  for (let i = 0; i < 6; i++) {
    const c = await S.cell(dbId, rowTitle, column);
    if (!c || !c.dx || !c.over) return c;
    await S.page.mouse.move(c.over.x, c.over.y);
    await S.page.mouse.wheel(c.dx, 0);
    await sleep(200);
  }
  return S.cell(dbId, rowTitle, column);
}
/** Click a cell; true when that opened an editor in the table. */
async function clickOpens(S, dbId, rowTitle, column) {
  const cell = must(await until(() => S.cell(dbId, rowTitle, column), 4000), `the cell ${column} of "${rowTitle}" in the table`);
  await sleep(250);
  await S.click((await revealCell(S, dbId, rowTitle, column)) || cell);
  const open = !!(await until(() => S.page.evaluate(() => window.__ap.editorOpen()), 1200, 60));
  if (open) await S.page.keyboard.press('Escape');
  await sleep(200);
  return open;
}
/** Type `value` into a cell and press Enter. Returns the moment Enter was pressed, or null when no editor opened. */
async function typeCell(S, dbId, rowTitle, column, value) {
  const cell = must(await until(() => S.cell(dbId, rowTitle, column), 4000), `the cell ${column} of "${rowTitle}" in the table`);
  await sleep(250);
  await S.click((await revealCell(S, dbId, rowTitle, column)) || cell);
  if (!(await until(() => S.page.evaluate(() => window.__ap.editorOpen()), 1500, 60))) return null;
  await S.page.keyboard.press('Control+A');
  await S.page.keyboard.type(String(value));
  await S.page.keyboard.press('Enter');
  return Date.now();
}

/** The chat's tool that sets one cell of a row. Returns the moment it answered; throws when it refused. */
async function setProp(S, pageId, propertyName, value) {
  const out = await S.tool('canvas_set_page_property', { pageId, propertyName, value });
  if (/not set|not found|threw|no tool|cannot|is required|not in any database|no property|unknown|invalid/i.test(out)) throw new Error(`canvas_set_page_property ${propertyName} = ${JSON.stringify(value)}: ${out.slice(0, 160)}`);
  return Date.now();
}
async function addRow(S, dbId, title, values) {
  const out = await S.tool('canvas_add_database_row', { databaseId: dbId, title, values });
  const pageId = (/page id: ([0-9a-f-]{20,})/i.exec(out) || [])[1];
  if (!pageId || /skipped|not set/i.test(out)) throw new Error(`canvas_add_database_row "${title}": ${out.slice(0, 200)}`);
  return { at: Date.now(), pageId };
}

/**
 * The phases of the plan as the probe writes them (see the header). With
 * `work` false no Work is written (the app as it is today has no such column).
 */
async function writePhases(S, p, B, { work = true } = {}) {
  const sp = spans(B);
  const whole = must(phaseRow(S.workspace, p, PH.read), `the Phases row "${PH.read}" New Plan made`);
  await setProp(S, whole.pageId, 'End', sp.read.end);
  if (work) await setProp(S, whole.pageId, 'Work', 'Read');
  await addRow(S, p.phases.id, PH.notes, { Kind: 'Study', Start: sp.notes.start, End: sp.notes.end, ...(work ? { Work: 'Notes' } : {}) });
  await addRow(S, p.phases.id, PH.exams, { Kind: 'Study', Start: sp.exams.start, End: sp.exams.end, ...(work ? { Work: 'Practice Exams' } : {}) });
  await addRow(S, p.phases.id, PH.rest, { Kind: 'Rest', Start: sp.rest.start, End: sp.rest.end });
  await addRow(S, p.phases.id, PH.holiday, { Kind: 'Holiday', Start: sp.holiday.start, End: sp.holiday.end });
  // The Days follow the phases (the plan as it is): wait until they have.
  must(await until(() => { const d = daysIn(S.workspace, p); const at = (n) => d.find((x) => x.date === addDays(B, n)); return at(8)?.phase === PH.notes && at(20)?.phase === PH.exams && at(4)?.type === 'Rest' && at(18)?.type === 'Holiday' ? d : null; }, 15_000, 150), 'the Days following the phases written');
}
/** Wait until `ok()` holds and the Tasks have not changed for `quiet` ms; the moment it first held, or null. */
async function settled(S, p, ok, ms = 20_000, quiet = 2500) {
  const end = Date.now() + ms;
  let first = null; let last = ''; let lastChange = Date.now();
  for (;;) {
    const now = JSON.stringify(tasksByDate(S.workspace, p));
    if (now !== last) { last = now; lastChange = Date.now(); }
    let good = false;
    try { good = !!ok(); } catch { good = false; }
    if (good && first === null) first = Date.now();
    if (!good) first = null;
    if (good && Date.now() - lastChange >= quiet) return first;
    if (Date.now() >= end) return good ? first : null;
    await sleep(200);
  }
}

// ── The phases ───────────────────────────────────────────────────────────────
const PHASES = [];
const phase = (n, title, checks, fn, zone = null) => PHASES.push({ n, title, checks, fn, zone });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}
const want0 = () => Object.fromEntries(PAPERS.map((p) => [p.name, p.pages]));
const allPlaced = (ws, p, B, want) => {
  const today = B;
  return readingOf(ws, p, PH.read, want, { today, wording: READ_WORDS }).ok && readingOf(ws, p, PH.notes, want, { today, wording: NOTE_WORDS }).ok && examsOf(ws, p, PH.exams).ok;
};

phase(0, 'The ground the checks stand on (the app as it is today; none of it is new)', {
  '0.1': 'New Subject from the syllabus with the Rising Fellow folder made Units, one row per paper in order, each holding its guide PDF in Material, and a Materials database holding the three practice exams',
  '0.2': 'New Plan made "Spring Block" under the subject: 28 Days rows from B-3 to B+24, and the Study phase "Start to exam"',
  '0.3': 'the phases written with the chat\'s tools (dates, a new Study phase, a Rest and a Holiday) are followed by Days\' Phase and Type',
  '0.4': 'the fixture guides have the page counts the probe holds the app to (12, 7, 9, 6, 10), read from the files',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  await check(c, '0.1', async () => {
    const p = mustPlan(ws);
    const units = unitsIn(ws, p);
    const mats = rowsOf(ws, p.subject.materials.id);
    const guidesIn = units.map((u, i) => fold(u.material).includes(fold(noExt(base(PAPERS[i].guide)))));
    const exams = EXAMS.map((f) => mats.some((r) => fold(JSON.stringify(r)).includes(fold(noExt(base(f))))));
    return [units.length === PAPERS.length && units.every((u, i) => u.name === PAPERS[i].name) && guidesIn.every(Boolean) && exams.every(Boolean),
      { units: units.map((u) => u.name), guidesInMaterial: guidesIn, examsInMaterials: exams, materials: mats.map((r) => r.title) }];
  });
  await check(c, '0.2', async () => {
    const p = mustPlan(ws);
    const d = daysIn(ws, p);
    return [d.length === 28 && d[0].date === addDays(ctx.B, -3) && d[27].date === addDays(ctx.B, 24) && !!phaseRow(ws, p, PH.read), { days: d.length, first: d[0]?.date, last: d[d.length - 1]?.date, B: ctx.B }];
  });
  await check(c, '0.3', async () => {
    const p = mustPlan(ws);
    await writePhases(S, p, ctx.B, { work: false });
    const d = daysIn(ws, p);
    const at = (n) => d.find((x) => x.date === addDays(ctx.B, n)) || {};
    return [at(0).phase === PH.read && at(8).phase === PH.notes && at(15).phase === PH.exams && at(4).type === 'Rest' && at(18).type === 'Holiday', { B: at(0).phase, 'B+8': at(8).phase, 'B+15': at(15).phase, 'B+4': at(4).type, 'B+18': at(18).type }];
  });
  await check(c, '0.4', async () => {
    const got = await fixturePageCounts(ctx.fixtures);
    return [same(got, want0()), got];
  });
});

phase(1, 'The columns, the guide pages, and the work placed (A, B, C, D, E)', {
  A1: 'a new plan\'s Phases has the column Work, a select offering Read, Notes, Problems, Mixed, Hard Ones and Practice Exams',
  B1: 'Units has the column Guide Pages, a number, and Study filled it with each unit\'s guide PDF page count (12, 7, 9, 6, 10; not the Mack recipe\'s 3)',
  B2: 'a number he types into Guide Pages (Goldfarb: 15) is kept: still 15 once the work is placed, and Goldfarb\'s reading runs to page 15',
  C1: 'Days has the column Tasks, text, and its cell in the table opens no editor (like Planned)',
  C2: 'Work = Read ("Start to exam"): every unit\'s guide pages covered once, as ranges, in Units order, worded as reading; its rest day and the days outside study have no Tasks',
  C3: 'the reading is shared by planned hours: each day from today on holds its share of the pages, give or take one',
  C4: 'rest and holiday days have no Tasks: the Rest Day (B+4) and the Holiday (B+18)',
  D1: 'Work = Notes ("Notes Pass"): every unit\'s pages covered once in Units order, worded as notes and not as reading',
  D2: 'the notes are shared by planned hours, give or take one page a day',
  E1: 'Work = Practice Exams ("Exams"): each practice exam on exactly one study day of the phase, at most one a day, the first on or near its first study day, the last on or near its last, none elsewhere',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const p = mustPlan(ws);
  const B = ctx.B;
  const today = (await S.today()).date;
  await check(c, 'A1', async () => {
    const col = colNamed(ws, p.phases.id, 'Work');
    const opts = col ? (col.config?.options || []).map((o) => (typeof o === 'string' ? o : o.name ?? o.label ?? o.value)) : [];
    return [!!col && col.type === 'select' && WORKS.every((w) => opts.includes(w)), col ? { type: col.type, options: opts } : `Phases has no Work column (it has ${columns(ws, p.phases.id).map((x) => x.name).join(', ')})`];
  });
  await check(c, 'B1', async () => {
    const col = colNamed(ws, p.subject.units.id, 'Guide Pages');
    if (!col) return [false, `Units has no Guide Pages column (it has ${columns(ws, p.subject.units.id).map((x) => x.name).join(', ')})`];
    const got = await until(() => { const u = unitsIn(ws, p); return u.every((x, i) => num(x.guidePages) === PAPERS[i].pages) ? u : null; }, 20_000, 200);
    return [col.type === 'number' && !!got, { type: col.type, guidePages: Object.fromEntries(unitsIn(ws, p).map((u) => [u.name, u.guidePages ?? 'empty'])) }];
  });
  // He types 15 into Goldfarb's Guide Pages, in the table, with the keys.
  const want = { ...want0(), 'Goldfarb (2010)': 15 };
  let typedAt = null;
  if (colNamed(ws, p.subject.units.id, 'Guide Pages')) {
    must(await openDb(S, p.subject.units.id), 'the Units table open in the app');
    typedAt = await typeCell(S, p.subject.units.id, 'Goldfarb (2010)', 'Guide Pages', 15);
    await until(() => num(unitsIn(ws, p).find((u) => u.name === 'Goldfarb (2010)')?.guidePages) === 15, 4000, 50);
    await S.shot('units-guide-pages');
  }
  await writePhases(S, p, B);
  await settled(S, p, () => allPlaced(ws, p, B, want), 25_000);
  await check(c, 'B2', async () => {
    const g = unitsIn(ws, p).find((u) => u.name === 'Goldfarb (2010)');
    const r = readingOf(ws, p, PH.read, want, { today, wording: READ_WORDS });
    const gold = r.problems.filter((x) => x.startsWith('Goldfarb'));
    return [!!typedAt && num(g?.guidePages) === 15 && r.days > 0 && gold.length === 0 && r.perDay.some((d) => /goldfarb/i.test(d.tasks)), { typed: !!typedAt, guidePages: g?.guidePages ?? 'empty', goldfarb: gold.length ? gold : 'covered 1-15' }];
  });
  await check(c, 'C1', async () => {
    const col = colNamed(ws, p.days.id, 'Tasks');
    if (!col) return [false, `Days has no Tasks column (it has ${columns(ws, p.days.id).map((x) => x.name).join(', ')})`];
    must(await openDb(S, p.days.id), 'the Days table open in the app');
    const row = daysIn(ws, p).find((d) => d.date === addDays(B, 1));
    const tasksOpens = await clickOpens(S, p.days.id, row.title, 'Tasks');
    const plannedOpens = await clickOpens(S, p.days.id, row.title, 'Planned');
    await S.shot('days-tasks');
    return [col.type === 'text' && !tasksOpens && !plannedOpens, { type: col.type, tasksOpensEditor: tasksOpens, plannedOpensEditor: plannedOpens }];
  });
  const read = readingOf(ws, p, PH.read, want, { today, wording: READ_WORDS });
  c('C2', read.ok, read.ok ? read.perDay.map((d) => `${d.date}: ${norm(d.tasks).slice(0, 70)}`) : { problems: read.problems.slice(0, 8), days: read.perDay.map((d) => `${d.date} ${d.planned}h: ${norm(d.tasks).slice(0, 60) || '-'}`) });
  c('C3', read.ok && read.shareOk, { share: read.share, off: read.offShare });
  await check(c, 'C4', async () => {
    const d = daysIn(ws, p);
    const rest = d.find((x) => x.date === addDays(B, 4)); const hol = d.find((x) => x.date === addDays(B, 18));
    const placedAny = d.some((x) => !blank(x.tasks));
    return [placedAny && rest?.type === 'Rest' && blank(rest.tasks) && hol?.type === 'Holiday' && blank(hol.tasks) && !!colNamed(ws, p.days.id, 'Tasks'), { tasksAnywhere: placedAny, rest: rest ? `${rest.type}: "${rest.tasks}"` : null, holiday: hol ? `${hol.type}: "${hol.tasks}"` : null }];
  });
  const notes = readingOf(ws, p, PH.notes, want, { today, wording: NOTE_WORDS });
  c('D1', notes.ok, notes.ok ? notes.perDay.map((d) => `${d.date}: ${norm(d.tasks).slice(0, 70)}`) : { problems: notes.problems.slice(0, 8), days: notes.perDay.map((d) => `${d.date} ${d.planned}h: ${norm(d.tasks).slice(0, 60) || '-'}`) });
  c('D2', notes.ok && notes.shareOk, { share: notes.share, off: notes.offShare });
  const ex = examsOf(ws, p, PH.exams);
  c('E1', ex.ok, ex.ok ? ex.where : { problems: ex.problems, studyDays: ex.studyDays.length });
});

phase(2, 'A rule changed places the work again, from today on; a day he changed keeps its Tasks (F)', {
  F1: 'after the clock moves on a day, the days now before today keep the Tasks they had; then "Start to exam" ends earlier (B+3): within 8 s its pages are all covered again over its study days, the days before today unchanged, the days from today on sharing the rest by hours, the days it gave up (B+4 to B+6) without Tasks',
  F2: '"Notes Pass" changed from Notes to Read: within 8 s its days are worded as reading and still cover every unit once',
  F3: 'a Week block\'s hours changed (Saturday\'s Standard 4 to 8): within 8 s "Notes Pass" shares its pages by the new hours',
  F4: 'the plan he follows changed to Floor: within 8 s the shares follow Floor\'s hours and a day Floor leaves without hours has no Tasks',
  F5: 'a day he changed (its Work hours) keeps its Tasks when "Notes Pass" is changed back to Notes, while its other days follow within 8 s',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const p = mustPlan(ws);
  const B = ctx.B;
  const want = want0();
  // First in Pago Pago (UTC-11): the work placed.
  const early = (await S.today()).date;
  await writePhases(S, p, B);
  await settled(S, p, () => allPlaced(ws, p, B, want), 25_000);
  const placedEarly = tasksByDate(ws, p);
  await S.close();
  // Then in Kiritimati (UTC+14): a day or two that was today is now before it.
  S.zone = 'Pacific/Kiritimati';
  await S.open();
  const late = (await S.today()).date;
  if (!(late > early)) throw new Error(`the clock's zone did not move the date (today was ${early}, is ${late})`);
  console.log(`   note: today was ${early} (Pacific/Pago_Pago) and is ${late} (Pacific/Kiritimati); B is ${B}`);
  await sleep(4000);
  const sp = spans(B);
  const past = daysIn(ws, p).filter((d) => d.date >= early && d.date < late && d.phase === PH.read && d.type === 'Study').map((d) => d.date);
  await check(c, 'F1', async () => {
    const before = tasksByDate(ws, p);
    const pastHad = past.filter((d) => !blank(placedEarly[d]));
    const whole = must(phaseRow(ws, p, PH.read), `the Phases row "${PH.read}"`);
    const t0 = await setProp(S, whole.pageId, 'End', addDays(B, 3));
    const pastKept = () => daysIn(ws, p).filter((d) => d.date < late).every((d) => d.tasks === before[d.date]);
    const gaveUp = () => [4, 5, 6].every((n) => blank(daysIn(ws, p).find((d) => d.date === addDays(B, n))?.tasks));
    const ok = () => { const r = readingOf(ws, p, PH.read, want, { today: late, wording: READ_WORDS }); return r.ok && r.shareOk && pastKept() && gaveUp(); };
    const at = await settled(S, p, ok, 12_000, 1500);
    const r = readingOf(ws, p, PH.read, want, { today: late, wording: READ_WORDS });
    const keptOverRelaunch = past.every((d) => before[d] === placedEarly[d]);
    return [!!at && at - t0 <= 8000 && pastHad.length > 0 && keptOverRelaunch, { ms: at ? at - t0 : null, pastDaysWithTasks: pastHad, keptOverRelaunch, pastKept: pastKept(), gaveUpEmpty: gaveUp(), problems: r.problems.slice(0, 5), shareOff: r.offShare }];
  });
  await check(c, 'F2', async () => {
    const notesRow = must(phaseRow(ws, p, PH.notes), `the Phases row "${PH.notes}"`);
    const t0 = await setProp(S, notesRow.pageId, 'Work', 'Read');
    const at = await settled(S, p, () => readingOf(ws, p, PH.notes, want, { today: late, wording: READ_WORDS }).ok, 12_000, 1500);
    const r = readingOf(ws, p, PH.notes, want, { today: late, wording: READ_WORDS });
    return [!!at && at - t0 <= 8000, { ms: at ? at - t0 : null, problems: r.problems.slice(0, 5) }];
  });
  await check(c, 'F3', async () => {
    const sat = must(rowsOf(ws, p.week.id).find((r) => Array.isArray(r.values.Days) && same(r.values.Days, ['Sat']) && r.values.Account === 'Personal'), 'the Week row of Saturday\'s personal hours');
    const satDate = daysIn(ws, p).find((d) => d.phase === PH.notes && weekdayOf(d.date) === 'Sat').date;
    const t0 = await setProp(S, sat.pageId, 'Standard', 8);
    const ok = () => { const d = daysIn(ws, p).find((x) => x.date === satDate); const r = readingOf(ws, p, PH.notes, want, { today: late, wording: READ_WORDS }); return d.planned === 8 && r.ok && r.shareOk; };
    const at = await settled(S, p, ok, 12_000, 1500);
    const r = readingOf(ws, p, PH.notes, want, { today: late, wording: READ_WORDS });
    return [!!at && at - t0 <= 8000, { ms: at ? at - t0 : null, saturday: satDate, share: r.share, problems: r.problems.slice(0, 4) }];
  });
  await check(c, 'F4', async () => {
    const planRow = must(rowsOf(ws, p.plan.id)[0], 'the Plan row');
    const t0 = await setProp(S, planRow.pageId, 'Following', 'Floor');
    // Floor: Thursday and Sunday have no hours, so they are not study days and hold nothing.
    const ok = () => { const r = readingOf(ws, p, PH.notes, want, { today: late, wording: READ_WORDS }); const d = daysIn(ws, p).filter((x) => x.phase === PH.notes); return d.some((x) => x.planned === 0) && r.ok && r.shareOk; };
    const at = await settled(S, p, ok, 12_000, 1500);
    const r = readingOf(ws, p, PH.notes, want, { today: late, wording: READ_WORDS });
    return [!!at && at - t0 <= 8000, { ms: at ? at - t0 : null, share: r.share, problems: r.problems.slice(0, 4) }];
  });
  await check(c, 'F5', async () => {
    const days = daysIn(ws, p).filter((d) => d.phase === PH.notes && d.type === 'Study' && d.planned > 0 && !blank(d.tasks));
    const mine = must(days[Math.floor(days.length / 2)], 'a study day of "Notes Pass" with Tasks');
    await setProp(S, mine.pageId, 'Work', 1);
    must(await until(() => daysIn(ws, p).find((d) => d.date === mine.date)?.edited, 8000, 100), `Edited ticked by Study on ${mine.date} after its Work hours were changed`);
    await sleep(3000);
    const kept = daysIn(ws, p).find((d) => d.date === mine.date).tasks;
    const notesRow = must(phaseRow(ws, p, PH.notes), `the Phases row "${PH.notes}"`);
    const t0 = await setProp(S, notesRow.pageId, 'Work', 'Notes');
    const others = () => daysIn(ws, p).filter((d) => d.phase === PH.notes && d.date !== mine.date && d.date >= late && d.type === 'Study' && d.planned > 0);
    const ok = () => others().length > 0 && others().every((d) => !blank(d.tasks) ? NOTE_WORDS(d.tasks) : true) && others().some((d) => NOTE_WORDS(d.tasks)) && daysIn(ws, p).find((d) => d.date === mine.date).tasks === kept;
    const at = await settled(S, p, ok, 12_000, 1500);
    const now = daysIn(ws, p).find((d) => d.date === mine.date).tasks;
    return [!!at && at - t0 <= 8000 && !blank(kept), { ms: at ? at - t0 : null, day: mine.date, keptTasks: norm(kept).slice(0, 80), now: norm(now).slice(0, 80), others: others().map((d) => `${d.date}: ${norm(d.tasks).slice(0, 50)}`) }];
  });
}, 'Pacific/Pago_Pago');

phase(3, 'Study off and on; a phase with Work = Problems (G)', {
  G1: 'Study off: a rule changed meanwhile ("Notes Pass" to Read) writes nothing to Days or Units for 5 s',
  G2: 'Study on again: within 15 s the Tasks catch up ("Notes Pass" worded as reading, every unit covered once)',
  G3: '"Notes Pass" set to Problems: the plan is not broken: within 8 s the other phases\' Tasks and every day\'s Type, Phase and hours are as before, and "Notes Pass" days hold some Tasks or none',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const p = mustPlan(ws);
  const B = ctx.B;
  const want = want0();
  const today = (await S.today()).date;
  await writePhases(S, p, B);
  await settled(S, p, () => allPlaced(ws, p, B, want), 25_000);
  const snap = () => JSON.stringify({ days: rowsOf(ws, p.days.id).map((r) => [r.title, r.values]), units: rowsOf(ws, p.subject.units.id).map((r) => [r.title, r.values]) });
  await check(c, 'G1', async () => {
    const placed = daysIn(ws, p).filter((d) => d.phase === PH.notes && !blank(d.tasks)).length;
    await S.setStudy(false);
    await sleep(800);
    const before = snap();
    const notesRow = must(phaseRow(ws, p, PH.notes), `the Phases row "${PH.notes}"`);
    await setProp(S, notesRow.pageId, 'Work', 'Read');
    await sleep(5000);
    const after = snap();
    return [placed > 0 && before === after, { notesDaysWithTasksBeforeOff: placed, unchanged: before === after }];
  });
  await check(c, 'G2', async () => {
    const t0 = await S.setStudy(true);
    const at = await settled(S, p, () => readingOf(ws, p, PH.notes, want, { today, wording: READ_WORDS }).ok, 20_000, 1500);
    const r = readingOf(ws, p, PH.notes, want, { today, wording: READ_WORDS });
    return [!!at && at - t0 <= 15_000, { ms: at ? at - t0 : null, problems: r.problems.slice(0, 5) }];
  });
  await check(c, 'G3', async () => {
    const shape = () => daysIn(ws, p).map((d) => [d.date, d.type, d.phase, d.planned, d.phase === PH.notes ? '' : d.tasks]);
    const before = JSON.stringify(shape());
    const placed = daysIn(ws, p).some((d) => d.phase === PH.read && !blank(d.tasks));
    const notesRow = must(phaseRow(ws, p, PH.notes), `the Phases row "${PH.notes}"`);
    await setProp(S, notesRow.pageId, 'Work', 'Problems');
    await sleep(8000);
    const after = JSON.stringify(shape());
    const notesNow = daysIn(ws, p).filter((d) => d.phase === PH.notes).map((d) => `${d.date}: ${norm(d.tasks).slice(0, 50) || '-'}`);
    const stillRead = daysIn(ws, p).filter((d) => d.phase === PH.notes && READ_WORDS(d.tasks) && readRanges(d.tasks, unitsIn(ws, p)).length);
    return [placed && before === after && stillRead.length === 0 && !!colNamed(ws, p.phases.id, 'Work'), { otherPhasesAndHoursUnchanged: before === after, readingLeftOnProblemDays: stillRead.map((d) => d.date), notesPass: notesNow }];
  });
});

phase(4, 'A plan and a subject made before the columns (A, B, C)', {
  A2: 'a plan made before (Phases without Work, Days without Tasks, Units without Guide Pages, taken out of the file while the app was closed) gets the three columns back within 15 s of the app opening, and no row of Phases, Days or Units is lost or emptied',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const p = mustPlan(ws);
  await writePhases(S, p, ctx.B, { work: false });
  await sleep(1500);
  const keep = () => ({
    phases: rowsOf(ws, p.phases.id).map((r) => [r.title, r.values.Kind, r.values.Start, r.values.End]),
    days: rowsOf(ws, p.days.id).map((r) => [r.title, r.values.Date, r.values.Type, r.values.Planned]),
    units: rowsOf(ws, p.subject.units.id).map((r) => [r.title, r.values.Order, JSON.stringify(r.values.Material ?? null)]),
  });
  await S.close();
  // A plan made before: the three columns taken out of the file, as the app as it was made them.
  const d = new DatabaseSync(coreFile(ws));
  const removed = [];
  try {
    for (const [dbId, name] of [[p.phases.id, 'Work'], [p.days.id, 'Tasks'], [p.subject.units.id, 'Guide Pages']]) {
      const prop = d.prepare('SELECT id FROM database_properties WHERE database_id = ? AND name = ?').get(dbId, name);
      if (!prop) continue;
      d.prepare('DELETE FROM page_property_values WHERE database_id = ? AND property_id = ?').run(dbId, prop.id);
      d.prepare('DELETE FROM database_properties WHERE id = ?').run(prop.id);
      removed.push(name);
    }
  } finally { d.close(); }
  const before = JSON.stringify(keep());
  await S.open();
  await check(c, 'A2', async () => {
    const back = () => colNamed(ws, p.phases.id, 'Work') && colNamed(ws, p.days.id, 'Tasks') && colNamed(ws, p.subject.units.id, 'Guide Pages');
    const at = await until(() => (back() ? Date.now() : null), 15_000, 200);
    await sleep(1500);
    const after = JSON.stringify(keep());
    const k = keep();
    return [!!at && after === before, { ms: at ? at - S.readyAt : null, removedBeforeOpen: removed, back: { Work: !!colNamed(ws, p.phases.id, 'Work'), Tasks: !!colNamed(ws, p.days.id, 'Tasks'), 'Guide Pages': !!colNamed(ws, p.subject.units.id, 'Guide Pages') }, rowsKept: after === before, rows: { phases: k.phases.length, days: k.days.length, units: k.units.length } }];
  });
});

// ── The workspace the phases start from: made by the app, once ──────────────
// Study may know a subject by its workspace, so the phases all run on the one
// workspace path it was made in, put back from a snapshot before each.
const BASE_WORKSPACE = path.join(OUT, 'runs', 'workspace');
async function makeBase(fixtures) {
  const S = makeSession(await newRoot('base-made', fixtures, BASE_WORKSPACE));
  let B = '';
  try {
    await S.open();
    B = (await S.today()).date;
    await makeSubject(S);
    await makePlan(S, { start: addDays(B, -3), exam: addDays(B, 25) });
    must(await until(() => { const p = planOf(S.workspace); return wholePlan(p) && daysIn(S.workspace, p).length === 28 ? p : null; }, 30_000, 150), `the plan "${PLAN}" with its 28 days`);
    console.log(`[probe] the base workspace was made by the app: the subject "${SUBJECT}" from the syllabus, the plan "${PLAN}" (zone ${ZONE}, today B = ${B})`);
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
  let ctx = null; let baseFailed = '';
  try { const b = await makeBase(fixtures); ctx = { B: b.B, snapshot: b.snapshot, fixtures }; } catch (err) { baseFailed = String((err && err.message) || err).split('\n')[0].slice(0, 300); console.log(`[probe] the base workspace could not be made: ${baseFailed}`); }
  for (const p of PHASES) {
    if (ONLY && !ONLY.has(p.n)) continue;
    console.log(`\n── ${p.n}. ${p.title}`);
    const tp = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, p.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = baseFailed ? `the base workspace: ${baseFailed}` : '';
    if (ctx) {
      try {
        S = makeSession(await newRoot(`phase-${p.n}`, ctx.snapshot, BASE_WORKSPACE), p.zone || ZONE);
        await S.open();
        await p.fn(S, c, ctx);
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
  // A run that never reached the piece shows nothing of its errors: it counts only once a check of the piece has passed.
  const reached = results.some((r) => !r.id.startsWith('0.') && r.ok);
  record('H1', 'no page errors, over a run that reached the piece (a check of it passed)', pageErrors.length === 0 && reached, pageErrors.length ? [...new Set(pageErrors)].slice(0, 6) : reached ? 'none' : 'none, but no check of the piece passed');
  const failed = results.filter((r) => !r.ok);
  const ground = results.filter((r) => r.id.startsWith('0.'));
  console.log(`\n[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((r) => r.id).join(' ')})` : ''}`);
  console.log(`[probe] of them the ground (phase 0): ${ground.filter((r) => r.ok).length} of ${ground.length} ok; the piece: ${results.filter((r) => !r.id.startsWith('0.') && r.ok).length} of ${results.length - ground.length} ok`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
