// @acceptance: Coverage quizzes: Worksheets makes a series of about 15 quizzes of randomized problems that together cover the whole bank (every paper in each, no repeats until the bank is used), and Study places "Coverage quiz k of N" on the study days of a phase whose Work is Quizzes
// Written from the request (piece 5, the owner's words 2026-12-01) before the
// build, by a verifier that did not build it, and seen to fail on the app as
// it was (afedb7cb). The builder does not edit this file: a check that is
// wrong is reported, not changed.
//
// The request: "One of the things I did for Exam 7 was generate 15 or so
// quizzes with randomized questions aimed at full exam coverage, these were
// super helpful in the second to last phase of study." Piece 5, as agreed:
// "About 15 quizzes of randomized problems that together cover the whole
// bank, every paper in each, drawn without repeats until the bank is used;
// placed in the second-to-last phase and worked in Worksheets' quizzes."
//
// What a person must find when the piece is done (the letter is the
// statement; PARALLX_PROBE_ONLY=1,2 takes the runs of this file):
//
//   A  Worksheets offers "New Coverage Quizzes…": the command
//      worksheet.newCoverageQuizzes, and a control of that name on its
//      Quizzes place. It asks how many quizzes (default 15) and how many
//      problems each (default: the bank's problems divided by the count,
//      rounded up), then makes that many quizzes named "Coverage 1 of N" …
//      "Coverage N of N", listed in Quizzes. With an empty bank it makes
//      nothing and nothing errors.
//   B  Together the quizzes use every problem of the bank exactly once when
//      count x size equals the bank; with count x size larger, every problem
//      is used once before any is used again (quizzes 1..k whose sizes sum to
//      no more than the bank hold no problem twice; no problem is used more
//      than ceil(count x size / bank) times); no quiz holds a problem twice;
//      each quiz holds the size asked.
//   C  Every quiz holds at least one problem of every paper when its size is
//      at least the number of papers; each paper's count in a quiz is within
//      one problem of size x (its problems / the bank's).
//   D  Making the series again gives different quizzes (another order or
//      split), still meeting B and C.
//   E  A coverage quiz opened from Quizzes (a click on its row) serves its
//      first problem like any quiz ("1 of <size>" in the quiz bar, the
//      problem's title shown); after the app is closed and opened the series
//      is still listed.
//   F  Study: Phases' Work offers "Quizzes". A Study phase whose Work is
//      Quizzes places "Coverage quiz k of N" on its study days, k from 1 to
//      N, each once, in order, spread from the phase's first study day to its
//      last (N = the phase's Items when set, else 15): one a day where the
//      days are enough, more than one a day where they are not (then every
//      day holds one or more and no day two more than another). A quiz task
//      is ticked on Today like any task, and the tick survives leaving Home.
//   G  Worksheets off: Study still places its quiz tasks (a changed Items
//      re-places them); Worksheets' command goes while off and comes back on,
//      with the quizzes kept.
//   H  No page errors.
//    0  is not in the request: the ground the other checks stand on (the app
//       as it is imports the workbooks into the bank and makes the subject
//       and the plan). Its checks pass before the build and must go on
//       passing; every other check fails before it.
//
// How it runs. Run 1 (Worksheets): a fresh profile and an empty workspace.
// The probe writes two problem workbooks with the repo's xlsx package, sheets
// named Paper.RF_NN as problemImport.ts reads them (a title in A1, SOLUTION
// in E1, the question in A3, SHOW ALL WORK in A5):
//   bank-1.xlsx  24 problems: Mack1994, Venter, Clark, Brosius, 6 each
//   bank-2.xlsx  12 more: Mack1994 6, Venter 3, Clark 3 (bank 36: 12/9/9/6)
// Each is brought in through Worksheets' own Import Workbook
// (worksheet.importExcel <path>, the file inside the workspace; the picker's
// Import N Problems button pressed with the mouse). Then the series:
//   S0  the empty bank, before any import (A: nothing made, no error)
//   S1  24-problem bank, the defaults accepted (15 x 2 = 30 > 24)
//   S2  6 x 4 from the Quizzes place's control (each problem once, one of
//       each paper a quiz)
//   S3  6 x 4 again, from the command (D)
//   S4  36-problem bank: the defaults read (15, 3), then 3 x 12 (papers in
//       proportion 4/3/3/2)
// Run 2 (Study): the subject "CAS Exam 7 (2027)" from a syllabus with a folder
// of Rising Fellow files (New Subject…) and the plan "Spring Block" (New
// Plan…), made through the app as study-placing-acceptance.mjs makes them
// (its setup is copied here; a scripted model stands in for the owner's to
// read the syllabus, the plumbing only). Start B-3, exam B+20 (23 days), 2
// personal hours every day, no work hours. Phases, written with the chat's
// tools canvas_add_database_row / canvas_set_page_property:
//   "Start to exam"  ends B-1 (its days are before today: never placed again)
//   "Coverage"       Study  B .. B+9    Items 6   Work Quizzes  (6 over 10 days)
//   "Final"          Study  B+10..B+14  no Items  Work Quizzes  (15 over 5 days)
// then Worksheets is turned off and Final's Items set to 4 (4 over 5 days).
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/coverage-quizzes-acceptance.mjs [outDir]
//
// Where a result is read from. Never from what the probe typed: Worksheets'
// quizzes and bank from the workspace's database file
// (<workspace>/.parallx/data.db: ws_quiz_session name, item_ids, started_at;
// ws_items id, title, paper), Study's Days and Phases from the same file;
// what the asking shows (its fields' values before the probe types), the
// Quizzes list, the quiz bar and Today's tick from the page.
//
// What the probe holds on to (the builder keeps these, or the check fails):
//   - the command id worksheet.newCoverageQuizzes; a control on the Quizzes
//     place (worksheet.quizzes) whose name holds "New Coverage Quizzes"
//   - the asking: one form (a dialog, or the pane) with two fields, or two
//     input boxes one after the other; the quizzes field labelled with
//     quiz/quizzes/how many/count (and not problem), the size field with
//     problem/question/item/each/per/size; the values they show first are
//     the defaults; OK / Enter, or a Make/Create/Generate/Build/Start button,
//     makes the series
//   - quiz names exactly "Coverage k of N"; a series is the quizzes of one
//     N whose started_at is from the moment the probe asked on
//   - the quiz bar .ws-sessionbar, its position .ws-sessionbar__pos, the
//     problem's title .ws-item__title; Quizzes rows .ws-quizrow__info with
//     .ws-list__title
//   - Study's words "Coverage quiz k of N" in Days' Tasks (case aside); Work
//     option "Quizzes"; the Phases column Items (a number)
//   - Today's tick as study-today-acceptance.mjs finds it ([aria-pressed],
//     [role="checkbox"]…, named with the task's words)
//
// How the request is read where it leaves room (told to the builder):
//   - "the bank": every problem in Worksheets' Problem Bank (ws_items)
//   - "within one problem": |count - size x n_paper / n_bank| <= 1
//   - "different": the series' item lists, quiz by quiz in order, are not
//     all the same as the series before
//   - "spread": the first on the phase's first study day, the last on its
//     last; "one a day": no day two
//   - Today's tick is pressed with the mouse; "survives": still pressed when
//     Home is opened again after another tab
//
// Not checked here: the look of the asking (a screenshot is taken); a real
// model; Windows; the owner's own bank.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'coverage-quizzes-acceptance'));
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

// ── The plan run 2 makes ─────────────────────────────────────────────────────
const PLAN = 'Spring Block';
const PERSONAL = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
const PH = { read: 'Start to exam', cover: 'Coverage', final: 'Final' };
const WORKS = ['Read', 'Notes', 'Problems', 'Mixed', 'Hard Ones', 'Practice Exams'];

// ── The problem workbooks ────────────────────────────────────────────────────
const BOOK1 = { file: 'bank-1.xlsx', papers: { Mack1994: [1, 6], Venter: [1, 6], Clark: [1, 6], Brosius: [1, 6] } };
const BOOK2 = { file: 'bank-2.xlsx', papers: { Mack1994: [7, 12], Venter: [7, 9], Clark: [7, 9] } };
const PAPER_KEY = { Mack1994: 'mack1994', Venter: 'venter', Clark: 'clark', Brosius: 'brosius' };
function writeBook(dir, book) {
  const wb = XLSX.utils.book_new();
  for (const [paper, [a, b]] of Object.entries(book.papers)) {
    for (let n = a; n <= b; n++) {
      const nn = String(n).padStart(2, '0');
      const ws = XLSX.utils.aoa_to_sheet([
        [`${paper} coverage problem ${nn}`, '', '', '', 'SOLUTION'],
        [],
        [`Question ${nn} on ${paper}: estimate the reserve for accident year ${2010 + n}.`, '', '', '', 100 + n],
        [],
        ['SHOW ALL WORK'],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, `${paper}.RF_${nn}`);
    }
  }
  const file = path.join(dir, book.file);
  XLSX.writeFile(wb, file);
  return file;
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
async function launch(dir, workspace, zone, tools) {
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
  for (const id of tools) {
    const on = await page.evaluate(async (id) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true); return true; } catch (e) { return String(e); } }, id);
    if (on !== true) throw new Error(`${id} could not be turned on: ${on}`);
  }
  if (tools.includes(STUDY)) await waitStudy(page); else await page.waitForTimeout(1500);
  await page.evaluate(installPageHelpers);
  const r = await page.evaluate(installProbeModel, { good: GOOD_REPLY, marker: MARKER });
  if (r !== 'ok') throw new Error(`scripted model not registered: ${r}`);
  return { app, page };
}
/** Study has finished starting once its last registration (the chat tools) is in. */
const waitStudy = (page) => page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 }).then(() => page.waitForTimeout(600));

function makeSession({ dir, workspace }, zone = ZONE, tools = [STUDY]) {
  const S = {
    dir, workspace, zone, app: null, page: null, readyAt: 0,
    async open() { const a = await launch(dir, workspace, S.zone, tools); S.app = a.app; S.page = a.page; S.readyAt = Date.now(); },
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

// ── Worksheets' quizzes and bank, read from the database file ───────────────
const WS_TOOL = 'parallx.worksheet';
const COMMAND = 'worksheet.newCoverageQuizzes';
const bankOf = (ws) => coreAll(ws, 'SELECT id, title, paper FROM ws_items ORDER BY id');
const NAME_RE = /^Coverage (\d+) of (\d+)$/;
function coverageAll(ws) {
  return coreAll(ws, 'SELECT id, name, item_ids, started_at FROM ws_quiz_session').map((r) => {
    const m = NAME_RE.exec(norm(r.name));
    let ids = [];
    try { ids = JSON.parse(String(r.item_ids)).map(Number); } catch { ids = []; }
    return m ? { id: r.id, name: norm(r.name), k: Number(m[1]), N: Number(m[2]), ids, at: Number(r.started_at) } : null;
  }).filter(Boolean);
}
/** The series of N made from `since` on, in k order. */
const seriesOf = (ws, N, since) => coverageAll(ws).filter((q) => q.N === N && q.at >= since - 2000).sort((a, b) => a.k - b.k || a.at - b.at);
/** B and C over one series. */
function judge(series, bank, count, size) {
  const problems = [];
  const ks = series.map((q) => q.k);
  if (series.length !== count || !ks.every((k, i) => k === i + 1)) problems.push(`names: ${series.map((q) => q.name).join(', ') || 'none'} (want Coverage 1..${count} of ${count})`);
  const inBank = new Set(bank.map((b) => b.id));
  const paperOf = new Map(bank.map((b) => [b.id, b.paper]));
  const papers = [...new Set(bank.map((b) => b.paper))];
  const nPaper = Object.fromEntries(papers.map((p) => [p, bank.filter((b) => b.paper === p).length]));
  for (const q of series) {
    if (q.ids.length !== size) problems.push(`${q.name}: ${q.ids.length} problems, not ${size}`);
    if (new Set(q.ids).size !== q.ids.length) problems.push(`${q.name}: a problem twice`);
    const out = q.ids.filter((id) => !inBank.has(id));
    if (out.length) problems.push(`${q.name}: not in the bank ${out.join(',')}`);
  }
  const uses = new Map();
  for (const q of series) for (const id of q.ids) uses.set(id, (uses.get(id) || 0) + 1);
  const total = count * size;
  const unused = bank.filter((b) => !uses.has(b.id)).map((b) => b.id);
  if (total >= bank.length && unused.length) problems.push(`${unused.length} problems of the bank in no quiz`);
  const cap = Math.ceil(total / bank.length);
  const over = [...uses.entries()].filter(([, n]) => n > cap);
  if (over.length) problems.push(`${over.length} problems used more than ${cap} times`);
  // Once before again: the quizzes whose sizes together fit in the bank hold no problem twice.
  let run = 0; const seen = new Set(); let before = '';
  for (const q of series) {
    run += q.ids.length;
    if (run > bank.length) break;
    for (const id of q.ids) { if (seen.has(id)) { before = before || `problem ${id} again in ${q.name} before the bank was used`; } seen.add(id); }
  }
  if (before) problems.push(before);
  // Papers: every one in each quiz when the size allows; each within one of its share.
  const share = [];
  for (const q of series) {
    const c = Object.fromEntries(papers.map((p) => [p, q.ids.filter((id) => paperOf.get(id) === p).length]));
    share.push(papers.map((p) => c[p]).join('/'));
    if (size >= papers.length) { const missing = papers.filter((p) => !c[p]); if (missing.length) problems.push(`${q.name}: no problem of ${missing.join(', ')}`); }
    for (const p of papers) { const want = (size * nPaper[p]) / bank.length; if (Math.abs(c[p] - want) > 1.0001) problems.push(`${q.name}: ${c[p]} of ${p}, its share is ${want.toFixed(2)}`); }
  }
  const bc = problems.filter((x) => !/: no problem of |its share is/.test(x));
  const cc = problems.filter((x) => /: no problem of |its share is/.test(x));
  return { ok: problems.length === 0, bOk: bc.length === 0 && series.length === count, cOk: cc.length === 0 && series.length === count, problems: problems.slice(0, 8), perQuiz: `papers ${papers.join('/')}: ${share.join(' ')}`, maxUse: Math.max(0, ...uses.values()), used: uses.size };
}

// ── The asking, on the page ──────────────────────────────────────────────────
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
        fields.push({ i, label, kind, value: n.value ?? n.getAttribute('aria-valuenow') ?? '', x: r.x + r.width / 2, y: r.y + r.height / 2 });
      });
      return { where: box ? (box.classList.contains('parallx-modal-box') && box.querySelectorAll('input').length === 1 ? 'inputbox' : 'dialog') : 'pane', fields, text: norm((box || scope).innerText).slice(0, 300) };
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
/**
 * Answer the asking: `want` { count, size } (null keeps what is shown).
 * Returns what the fields showed first, by kind, and how it went.
 */
async function answerAsk(S, want, ms = 12_000) {
  await S.page.evaluate(installAskHelpers);
  const shownFirst = {}; const shownIn = {}; const steps = [];
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const f = await S.page.evaluate(() => window.__ask.fields());
    const fresh = f.fields.filter((x) => !(x.kind in shownFirst));
    if (!fresh.length) {
      if (Object.keys(shownFirst).length && !(await S.page.evaluate(() => window.__ask.open()))) break;
      await sleep(250); continue;
    }
    for (const x of fresh) {
      shownFirst[x.kind] = x.value; shownIn[x.kind] = f.where;
      steps.push(`${f.where}: "${x.label.slice(0, 60)}" showed ${JSON.stringify(x.value)}`);
      const v = want[x.kind];
      if (v !== null && v !== undefined) {
        await S.page.mouse.click(x.x, x.y);
        await S.page.keyboard.press('Control+A');
        await S.page.keyboard.type(String(v));
      }
    }
    if (f.where === 'inputbox') { await S.page.keyboard.press('Enter'); await sleep(500); continue; }
    if ('count' in shownFirst && 'size' in shownFirst) {
      const b = await S.page.evaluate(() => window.__ask.submit());
      if (b) { await S.page.mouse.click(b.x, b.y); steps.push(`pressed ${b.name}`); } else { await S.page.keyboard.press('Enter'); steps.push('pressed Enter'); }
      break;
    }
    await sleep(250);
  }
  return { shownFirst, shownIn, steps };
}
/** Ask for a series (by the command, or by a click already made) and wait for it. */
async function makeSeries(S, want, { by = 'command', expect } = {}) {
  const t0 = Date.now();
  if (by === 'command') S.run(COMMAND);
  const ask = await answerAsk(S, want);
  const N = expect.count;
  const done = await until(() => { const s = seriesOf(S.workspace, N, t0); return s.length >= N ? s : null; }, 25_000, 250);
  await sleep(500);
  return { ask, series: seriesOf(S.workspace, N, t0), t0, made: !!done };
}

// ── Worksheets on the page ───────────────────────────────────────────────────
async function importBook(S, file, total) {
  const inside = path.join(S.workspace, 'imports', path.basename(file));
  await fs.mkdir(path.dirname(inside), { recursive: true });
  await fs.copyFile(file, inside);
  S.run('worksheet.importExcel', inside);
  const btn = must(await until(async () => (await S.find('editor', /^Import \d+ Problems?$/, 'button')).find((h) => !h.disabled), 60_000, 300), `the picker's Import N Problems button for ${path.basename(file)}`);
  await S.click(btn);
  must(await until(() => bankOf(S.workspace).length === total, 60_000, 300), `${total} problems in the bank after importing ${path.basename(file)} (it has ${bankOf(S.workspace).length})`);
  await sleep(800);
}
const quizzesText = async (S) => { await S.cmd('worksheet.quizzes'); await sleep(1200); return S.page.evaluate(() => Array.from(document.querySelectorAll('.ws-quizrow__info .ws-list__title')).map((e) => e.textContent.trim())); };
async function setTool(S, id, on) {
  return S.page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
}

// ── Study: the quiz tasks of a phase ────────────────────────────────────────
const QUIZ_RE = /coverage quiz (\d+) of (\d+)/gi;
function quizTasksOf(ws, p, phaseName, N) {
  const days = daysIn(ws, p);
  const study = days.filter((d) => d.phase === phaseName && d.type === 'Study' && d.planned > 0);
  const per = study.map((d) => ({ date: d.date, ks: [...d.tasks.matchAll(QUIZ_RE)].filter((m) => Number(m[2]) === N).map((m) => Number(m[1])), other: [...d.tasks.matchAll(QUIZ_RE)].filter((m) => Number(m[2]) !== N).map((m) => m[0]) }));
  const problems = [];
  const all = per.flatMap((d) => d.ks);
  const want = Array.from({ length: N }, (_, i) => i + 1);
  if (!same([...all].sort((a, b) => a - b), want)) problems.push(`quizzes placed: ${all.join(',') || 'none'} (want 1..${N} once each)`);
  if (!same(all, [...all].sort((a, b) => a - b))) problems.push(`not in order by date: ${all.join(',')}`);
  for (const d of per) if (d.other.length) problems.push(`${d.date}: ${d.other.join(', ')} (another N)`);
  if (study.length) {
    if (!per[0].ks.includes(1)) problems.push(`the first study day ${per[0].date} has not quiz 1 (${per[0].ks.join(',') || 'none'})`);
    if (!per[per.length - 1].ks.includes(N)) problems.push(`the last study day ${per[per.length - 1].date} has not quiz ${N} (${per[per.length - 1].ks.join(',') || 'none'})`);
    const counts = per.map((d) => d.ks.length);
    if (N <= study.length) { if (Math.max(...counts) > 1) problems.push(`two on a day: ${counts.join(' ')}`); }
    else if (Math.min(...counts) < 1 || Math.max(...counts) - Math.min(...counts) > 1) problems.push(`not spread: ${counts.join(' ')}`);
  }
  // Nowhere else: no day outside the phase holds a quiz of this N.
  const outside = days.filter((d) => !study.some((s) => s.date === d.date) && [...d.tasks.matchAll(QUIZ_RE)].some((m) => Number(m[2]) === N)).map((d) => d.date);
  if (outside.length) problems.push(`quizzes of ${N} outside the phase: ${outside.join(', ')}`);
  return { ok: problems.length === 0 && study.length > 0, problems, per: per.map((d) => `${d.date.slice(5)}:${d.ks.join('+') || '-'}`).join(' '), days: study.length };
}
async function settledQuiz(S, p, ok, ms = 20_000, quiet = 2500) {
  const end = Date.now() + ms;
  let last = ''; let lastChange = Date.now(); let first = null;
  for (;;) {
    const now = JSON.stringify(tasksByDate(S.workspace, p));
    if (now !== last) { last = now; lastChange = Date.now(); }
    let good = false; try { good = !!ok(); } catch { good = false; }
    if (good && first === null) first = Date.now();
    if (!good) first = null;
    if (good && Date.now() - lastChange >= quiet) return first;
    if (Date.now() >= end) return good ? first : null;
    await sleep(200);
  }
}
/** Today's tick of a task: its name, state and centre; null when Home has none. */
const tickOf = (S, task) => S.page.evaluate((task) => {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0;
  const scope = document.querySelector('[data-part-id="workbench.parts.editor"]') || document.body;
  const name = (n) => norm(n.getAttribute('aria-label')) || norm(n.closest('label')?.textContent) || norm(n.textContent) || norm(n.getAttribute('title'));
  const f = fold(task);
  const hits = Array.from(scope.querySelectorAll('[role="checkbox"], input[type="checkbox"], [role="switch"], [aria-pressed]')).filter((n) => !n.closest('[role="grid"]') && (shown(n) || shown(n.closest('label')))).map((n) => ({ n, nm: name(n) })).filter((h) => fold(h.nm).includes(f)).sort((a, b) => a.nm.length - b.nm.length);
  if (!hits.length) return null;
  const n = hits[0].n; const t = shown(n) ? n : n.closest('label');
  t.scrollIntoView({ block: 'center' });
  const r = t.getBoundingClientRect();
  return { name: hits[0].nm, checked: n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-pressed') === 'true' || n.checked === true, x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, task);

// ── The runs ─────────────────────────────────────────────────────────────────
const RUNS = [];
const runOf = (n, title, checks, fn) => RUNS.push({ n, title, checks, fn });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}

runOf(1, 'Worksheets: the asking, the series, a quiz opened (A, B, C, D, E, G)', {
  '0.1': 'ground: the app imports bank-1.xlsx through Import Workbook: 24 problems, 6 each of mack1994, venter, clark, brosius',
  '0.2': 'ground: bank-2.xlsx brings 12 more: 36 problems, 12/9/9/6',
  A0: 'with an empty bank the command worksheet.newCoverageQuizzes exists, makes no quiz, and nothing errors',
  A1: 'Worksheets has the command worksheet.newCoverageQuizzes and its Quizzes place a control "New Coverage Quizzes…"',
  A2: 'the asking shows 15 quizzes and 2 problems each (24 / 15 rounded up) at first',
  A3: 'the defaults accepted make 15 quizzes "Coverage 1 of 15" … "Coverage 15 of 15", 2 problems each, listed in Quizzes',
  B1: '15 x 2 = 30 over a bank of 24: every problem used, none before the bank is used once, none more than twice, no quiz holding a problem twice',
  C1: '15 x 2: no quiz holds two problems of one paper (each paper within one of its share, 0.5)',
  A4: 'the Quizzes place\'s control asks too, and 6 x 4 makes "Coverage 1 of 6" … "Coverage 6 of 6"',
  B2: '6 x 4 = 24: each problem of the bank in exactly one quiz, 4 to a quiz',
  C2: '6 x 4: every quiz holds one problem of each of the 4 papers',
  D1: 'the series made again (6 x 4) differs from the one before, and still uses each problem once with every paper in each quiz',
  E1: 'a click on "Coverage 1 of 6" in Quizzes opens it like any quiz: the quiz bar says 1 of 4 and the problem shown is its first',
  A5: 'with 36 problems the asking shows 15 quizzes at first, and as the size 36 divided by the count rounded up: 3 when both fields show together (count 15), 12 when the size is asked after the count 3 was given',
  C3: '3 x 12 over 12/9/9/6: every problem once, every paper in each quiz, each paper within one of its share (4/3/3/2)',
  G2: 'Worksheets off: the command is gone; on again: it is back and the coverage quizzes are kept',
  E2: 'after the app is closed and opened, Quizzes still lists the series (Coverage 1 of 3 … 3 of 3)',
}, async (S, c) => {
  const ws = S.workspace;
  const books = path.join(OUT, 'books');
  await fs.mkdir(books, { recursive: true });
  const f1 = writeBook(books, BOOK1); const f2 = writeBook(books, BOOK2);
  await check(c, 'A0', async () => {
    const has = await S.hasCommand(COMMAND);
    const errs = pageErrors.length;
    if (has) { S.run(COMMAND); await answerAsk(S, { count: null, size: null }, 4000); await sleep(2000); await S.page.keyboard.press('Escape'); }
    return [has && coverageAll(ws).length === 0 && pageErrors.length === errs, { command: has, coverageQuizzes: coverageAll(ws).length, newErrors: pageErrors.slice(errs) }];
  });
  await importBook(S, f1, 24);
  const bank1 = bankOf(ws);
  await check(c, '0.1', async () => {
    const by = Object.fromEntries(Object.values(PAPER_KEY).map((k) => [k, bank1.filter((b) => b.paper === k).length]));
    return [bank1.length === 24 && Object.values(by).every((n) => n === 6), by];
  });
  await check(c, 'A1', async () => {
    const has = await S.hasCommand(COMMAND);
    await S.cmd('worksheet.quizzes'); await sleep(1500);
    const ctl = await S.find('editor', /new coverage quizzes/i);
    await S.shot('quizzes-place');
    return [has && ctl.length > 0, { command: has, control: ctl.map((h) => h.name) }];
  });
  // S1: the defaults.
  const s1 = await makeSeries(S, { count: null, size: null }, { expect: { count: 15 } });
  await S.shot('s1-made');
  await check(c, 'A2', async () => [Number(s1.ask.shownFirst.count) === 15 && Number(s1.ask.shownFirst.size) === 2, s1.ask]);
  const j1 = judge(s1.series, bank1, 15, 2);
  await check(c, 'A3', async () => {
    const listed = await quizzesText(S);
    const want = Array.from({ length: 15 }, (_, i) => `Coverage ${i + 1} of 15`);
    return [s1.series.length === 15 && s1.series.every((q, i) => q.k === i + 1 && q.ids.length === 2) && want.every((w) => listed.includes(w)), { made: s1.series.map((q) => `${q.name}:${q.ids.length}`), listedMissing: want.filter((w) => !listed.includes(w)) }];
  });
  c('B1', j1.bOk, j1);
  c('C1', j1.cOk, j1);
  // S2: from the Quizzes place's control.
  let s2 = { series: [] };
  await check(c, 'A4', async () => {
    await S.cmd('worksheet.quizzes'); await sleep(1200);
    const hit = await S.press('editor', /new coverage quizzes/i);
    if (!hit) return [false, 'no "New Coverage Quizzes" control on Quizzes'];
    await sleep(400);
    await S.shot('asking');
    s2 = await makeSeries(S, { count: 6, size: 4 }, { by: 'click', expect: { count: 6 } });
    return [s2.series.length === 6 && s2.series.every((q, i) => q.k === i + 1), { made: s2.series.map((q) => q.name), ask: s2.ask }];
  });
  const j2 = judge(s2.series, bank1, 6, 4);
  c('B2', j2.bOk, j2);
  c('C2', j2.cOk, j2);
  // S3: again.
  const s3 = await makeSeries(S, { count: 6, size: 4 }, { expect: { count: 6 } });
  await check(c, 'D1', async () => {
    const j3 = judge(s3.series, bank1, 6, 4);
    const differs = s3.series.length === 6 && s2.series.length === 6 && JSON.stringify(s3.series.map((q) => q.ids)) !== JSON.stringify(s2.series.map((q) => q.ids));
    return [differs && j3.ok, { differs, before: s2.series.map((q) => q.ids.join(',')).join(' | '), again: s3.series.map((q) => q.ids.join(',')).join(' | '), judged: j3 }];
  });
  await check(c, 'E1', async () => {
    await S.cmd('worksheet.quizzes'); await sleep(1500);
    await S.shot('quizzes-listed');
    const row = must((await S.find('editor', /^Coverage 1 of 6\b/, '.ws-quizrow__info'))[0], 'the row "Coverage 1 of 6" in Quizzes');
    await S.click(row);
    const bar = await until(() => S.page.evaluate(() => { const b = document.querySelector('.ws-sessionbar'); return b && b.getClientRects().length ? { pos: b.querySelector('.ws-sessionbar__pos')?.textContent?.trim() || '' } : null; }), 30_000, 300);
    const title = await until(() => S.page.evaluate(() => Array.from(document.querySelectorAll('.ws-item__title')).map((e) => e.textContent.trim()).filter(Boolean).pop() || null), 15_000, 300);
    await sleep(1500);
    await S.shot('coverage-quiz-open');
    const firsts = coverageAll(ws).filter((q) => q.name === 'Coverage 1 of 6').map((q) => bank1.find((b) => b.id === q.ids[0])?.title);
    return [!!bar && /\b1\s*of\s*4\b/.test(bar.pos) && firsts.includes(title), { bar, title, firstProblems: firsts }];
  });
  await importBook(S, f2, 36);
  const bank2 = bankOf(ws);
  await check(c, '0.2', async () => {
    const by = Object.fromEntries(Object.values(PAPER_KEY).map((k) => [k, bank2.filter((b) => b.paper === k).length]));
    return [bank2.length === 36 && same(by, { mack1994: 12, venter: 9, clark: 9, brosius: 6 }), by];
  });
  const s4 = await makeSeries(S, { count: 3, size: 12 }, { expect: { count: 3 } });
  // The size's default follows the count it is shown with: the default 15 when both
  // fields show together, the 3 given when the size is asked after the count.
  await check(c, 'A5', async () => {
    const inTurn = s4.ask.shownIn?.count === 'inputbox' && s4.ask.shownIn?.size === 'inputbox';
    const wantSize = Math.ceil(36 / (inTurn ? 3 : 15));
    return [Number(s4.ask.shownFirst.count) === 15 && Number(s4.ask.shownFirst.size) === wantSize, { ...s4.ask, wantSize, inTurn }];
  });
  const j4 = judge(s4.series, bank2, 3, 12);
  c('C3', j4.ok, j4);
  await check(c, 'G2', async () => {
    const before = coverageAll(ws).length;
    const off = await setTool(S, WS_TOOL, false);
    const gone = !!(await until(async () => !(await S.hasCommand(COMMAND)) && !(await S.hasCommand('worksheet.quizzes')), 15_000, 100));
    const on = await setTool(S, WS_TOOL, true);
    const back = !!(await until(() => S.hasCommand(COMMAND), 20_000, 100));
    return [off === true && on === true && gone && back && before > 0 && coverageAll(ws).length === before, { off, gone, on, back, kept: `${coverageAll(ws).length} of ${before}` }];
  });
  await S.close();
  await S.open();
  await check(c, 'E2', async () => {
    const listed = await until(async () => { const l = await quizzesText(S); return l.length ? l : null; }, 20_000, 500) || [];
    const want = ['Coverage 1 of 3', 'Coverage 2 of 3', 'Coverage 3 of 3'];
    return [want.every((w) => listed.includes(w)), { listed: listed.filter((x) => /coverage/i.test(x)).slice(0, 12) }];
  });
});

runOf(2, 'Study: quiz tasks placed and ticked (F, G)', {
  '0.3': 'ground: the app made the subject and the plan "Spring Block" of 23 days (B-3 .. B+19), and Days follow the phases written (Coverage B..B+9, Final B+10..B+14)',
  F1: 'Phases\' Work offers Quizzes beside Read, Notes, Problems, Mixed, Hard Ones and Practice Exams',
  F2: 'Coverage (Work Quizzes, Items 6, 10 study days): "Coverage quiz k of 6", k 1..6, each once, one a day at most, in order, the first on its first study day and the last on its last',
  F3: 'Final (Work Quizzes, no Items, 5 study days): "Coverage quiz k of 15", k 1..15, each once, in order, every day one or more and no day two more than another, 1 on the first day and 15 on the last',
  F4: 'Today (B, Coverage\'s first day) has "Coverage quiz 1 of 6" with a tick: a click ticks it; leaving Home and coming back it is still ticked, and Days\' Tasks did not change',
  G1: 'Worksheets off: Final\'s Items set to 4 places "Coverage quiz k of 4", k 1..4, once each over its 5 days within 10 s, Coverage\'s quizzes untouched, no page error',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const B = (await S.today()).date;
  await makeSubject(S);
  await makePlan(S, { start: addDays(B, -3), exam: addDays(B, 20) });
  const p = must(await until(() => { const x = planOf(ws); return wholePlan(x) && daysIn(ws, x).length === 23 ? x : null; }, 30_000, 150), `the plan "${PLAN}" with its 23 days`);
  const whole = must(phaseRow(ws, p, PH.read), `the Phases row "${PH.read}"`);
  await setProp(S, whole.pageId, 'End', addDays(B, -1));
  const cover = (await addRow(S, p.phases.id, PH.cover, { Kind: 'Study', Start: B, End: addDays(B, 9), Items: 6 })).pageId;
  const fin = (await addRow(S, p.phases.id, PH.final, { Kind: 'Study', Start: addDays(B, 10), End: addDays(B, 14) })).pageId;
  await check(c, '0.3', async () => {
    const d = await until(() => { const d = daysIn(ws, p); const at = (n) => d.find((x) => x.date === addDays(B, n)) || {}; return at(0).phase === PH.cover && at(9).phase === PH.cover && at(10).phase === PH.final && at(14).phase === PH.final ? d : null; }, 15_000, 150);
    const all = daysIn(ws, p);
    return [!!d && all.length === 23 && all[0].date === addDays(B, -3), { days: all.length, first: all[0]?.date, B, cover: all.filter((x) => x.phase === PH.cover).length, final: all.filter((x) => x.phase === PH.final).length }];
  });
  await check(c, 'F1', async () => {
    const col = colNamed(ws, p.phases.id, 'Work');
    const opts = col ? (col.config?.options || []).map((o) => (typeof o === 'string' ? o : o.name ?? o.label ?? o.value)) : [];
    return [!!col && [...WORKS, 'Quizzes'].every((w) => opts.includes(w)), { options: opts }];
  });
  let workErr = '';
  try { await setProp(S, cover, 'Work', 'Quizzes'); await setProp(S, fin, 'Work', 'Quizzes'); } catch (err) { workErr = String(err.message || err).slice(0, 200); }
  await settledQuiz(S, p, () => quizTasksOf(ws, p, PH.cover, 6).ok && quizTasksOf(ws, p, PH.final, 15).ok, 20_000);
  await check(c, 'F2', async () => { const r = quizTasksOf(ws, p, PH.cover, 6); return [!workErr && r.ok, workErr ? { workErr, ...r } : r]; });
  await check(c, 'F3', async () => { const r = quizTasksOf(ws, p, PH.final, 15); return [!workErr && r.ok, workErr ? { workErr, ...r } : r]; });
  await check(c, 'F4', async () => {
    const task = 'Coverage quiz 1 of 6';
    const before = daysIn(ws, p).find((d) => d.date === B)?.tasks ?? '';
    await S.cmd('study.openHome');
    const t = await until(() => tickOf(S, task), 12_000, 200);
    await S.shot('today');
    if (!t) return [false, { today: before, tick: 'none on Home' }];
    await S.click(t);
    const on = !!(await until(async () => (await tickOf(S, task))?.checked === true, 4000, 100));
    await S.cmd('canvas.openPage', p.days.id); await sleep(1200);
    await S.cmd('study.openHome');
    const back = await until(async () => { const x = await tickOf(S, task); return x && x.checked ? x : null; }, 8000, 200);
    const after = daysIn(ws, p).find((d) => d.date === B)?.tasks ?? '';
    await S.shot('today-ticked');
    return [!t.checked && on && !!back && after === before, { name: t.name, before: t.checked, ticked: on, afterLeaving: !!back, tasksSame: after === before }];
  });
  await check(c, 'G1', async () => {
    const errs = pageErrors.length;
    const off = await setTool(S, WS_TOOL, false);
    must(await until(async () => !(await S.hasCommand('worksheet.quizzes')), 15_000, 100), 'Worksheets turned off (worksheet.quizzes gone)');
    const coverBefore = quizTasksOf(ws, p, PH.cover, 6).per;
    await setProp(S, fin, 'Items', 4);
    const at = await settledQuiz(S, p, () => quizTasksOf(ws, p, PH.final, 4).ok, 12_000, 1500);
    const r = quizTasksOf(ws, p, PH.final, 4);
    const coverAfter = quizTasksOf(ws, p, PH.cover, 6).per;
    return [off === true && !!at && r.ok && coverAfter === coverBefore && pageErrors.length === errs, { final: r, coverSame: coverAfter === coverBefore, newErrors: pageErrors.slice(errs) }];
  });
});

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  const empty = path.join(OUT, 'empty'); await fs.rm(empty, { recursive: true, force: true }); await fs.mkdir(empty, { recursive: true });
  await fs.writeFile(path.join(empty, 'README.md'), '# Coverage quizzes probe\n');
  for (const r of RUNS) {
    if (ONLY && !ONLY.has(r.n)) continue;
    console.log(`\n── Run ${r.n}. ${r.title}`);
    const tr = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, r.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = '';
    try {
      const from = r.n === 2 ? await makeFixtures() : empty;
      S = makeSession(await newRoot(`run-${r.n}`, from), ZONE, r.n === 2 ? [STUDY, WS_TOOL] : [WS_TOOL]);
      await S.open();
      await r.fn(S, c, {});
    } catch (err) {
      stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
      if (S && S.page) await S.shot(`run-${r.n}-stopped`);
    } finally {
      if (S) await S.close();
    }
    for (const id of Object.keys(r.checks)) if (!done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
    console.log(`   (${Math.round((Date.now() - tr) / 1000)} s)`);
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
