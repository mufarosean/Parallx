// @acceptance: Today: Study's Home says the week and the day of the plan, lists the day's Tasks one to a line, each ticked done (kept), each opening its tool at the right place; tasks left undone on a day gone by stay on Today until ticked; a rest day says so
// Written from the request (piece 4 of the Study core, the owner's words
// 2026-12-01) before the build, by a verifier that did not build it, and seen
// to fail on the app as it was (71749f9f). The builder does not edit this
// file: a check that is wrong is reported, not changed.
//
// The request: "Imagine, I log in, and it says Week 1, Day 1 and it shows the
// things I have for that day, it may be phase 1 and I just have a reading and
// maybe some practice problems, or maybe reading and flashcards. These become
// tasks we track and use to track progress." "We simplify things for the
// user." Piece 4, as agreed: "Today. The tasks, each opening its tool at the
// right place; done writes back." Of a task left undone, to the proposal that a
// task left from yesterday sits at the top of Today marked with its day:
// "Sure task whatever".
//
// What a person must find when the piece is done (the letter is the
// statement; PARALLX_PROBE_ONLY=1,2 takes the runs of this file):
//
//   A  Study's Home (study.openHome; Study opens on it), for a subject whose
//      plan has today as a study day with Tasks, says "Week N, Day M": N
//      counts the plan's weeks from its start (week 1 is the week, Monday to
//      Sunday, of the start date; every week counts), M is today's place among
//      that week's study days (Days rows of Type Study), from 1. It names
//      today's phase. Each task of today's Tasks (the parts between "; ") is a
//      line of its own, in order, with its words.
//   B  Each task line has a control that ticks it done: reached by Tab, named
//      with the task's words, toggled by Space, Enter or a click, showing its
//      state (aria-checked or aria-pressed true, or a checked box), and a
//      count "k of n done" follows. Unticking works. The ticks survive the tab
//      being left and come back to, the app closed and opened, and Study
//      turned off and on.
//   C  A task that opens something has a control on its line, named with the
//      task, that opens it: a Read task the unit's guide PDF (its file in the
//      active editor) at the task's first page (the PDF's "Page number"); a
//      Notes task the unit's page in the subject's Notes database; a Practice
//      exam task that exam's PDF.
//   D  Tasks left undone on a study day before today show on Today, above
//      today's, marked with their day, each tickable; a task ticked on its
//      day does not come back; a carried task ticked leaves Today.
//   E  On a day that is not a study day (here: a Rest phase put on today), the
//      day's task lines go and Today says in words that it is a rest day.
//   F  No page errors; every control on Today has a name a screen reader reads.
//    0  is not in the request: the ground the other checks stand on (the app
//       as it is makes the subject, the plan and today's Tasks as the probe
//       needs them). Its checks pass before the build and must go on passing;
//       every other check fails before it.
//
// How it runs. Each run gets its own app and profile and a copy of one
// workspace in which the app itself, through its sheets, made the subject
// "CAS Exam 7 (2027)" from a syllabus with a folder of Rising Fellow files
// (New Subject…) and the plan "Spring Block" (New Plan…), as
// study-placing-acceptance.mjs makes them (its setup is copied here). A
// scripted model stands in for the owner's to read the syllabus: it proves
// the plumbing, never a real model's reading. No model places the work.
// Phases are written with the chat's tools canvas_set_page_property and
// canvas_add_database_row, as the placing probe writes them; everything on
// Home is done with the real mouse and keys.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-today-acceptance.mjs [outDir]
//
// The plan, counted from B (the app's local date when the base was made):
// start B-10, exam B+25 (35 days, so "Week N" is not always 1). Personal hours
// 3 a day, except the weekday of B-2, which has none (a Rest day in the plan):
// so in most weeks today's place among the week's study days is not its
// weekday, and "Day M" must count study days.
//
// Run 1 (America/Chicago, today B). "Start to exam" (Read) ends B+1, so the
// 44 guide pages fall on B and B+1 and today's Tasks hold three Read tasks
// (Mack, Venter, Clark). Then "Notes Pass" is moved onto today (a Notes task),
// then "Exams" (Practice Exams) onto B..B+2 (a Practice exam task), then a
// Rest phase onto today. The days before B hold no Tasks (a plan places none
// on a day gone by), so nothing is carried in this run.
//
// Run 2 (D). The app runs in Pacific/Pago_Pago (UTC-11), today E: "Start to
// exam" ends E+2, so E holds at least two Read tasks; the first is ticked on
// Home, the others left. The app is opened again in Pacific/Kiritimati
// (UTC+14), 25 hours later in local dates: E is now a day gone by. (Linux and
// macOS: Windows keeps its own zone.)
//
// Where a result is read from. Today's Tasks from the workspace's database
// file (<workspace>/.parallx/data.db), as Study wrote them; what Home shows
// from the page (the controls' accessible names and states, their order in
// the document, the words shown outside the calendar grid); what opened from
// the editor service and the tabs; the page of a PDF from its toolbar's
// "Page number" field.
//
// What the probe holds on to (the builder keeps these, or the check fails):
//   - the command study.openHome opens Home in an editor tab; Home's calendar,
//     if it stays, is a [role="grid"] (its words are not counted as Today's)
//   - "Week N, Day M" in those words (N and M as numbers, a comma or a few
//     characters between)
//   - a tick control is a [role="checkbox"], input[type="checkbox"],
//     [role="switch"] or an element with aria-pressed, its accessible name
//     holding the task's words (letters and digits, case and punctuation
//     aside); its state aria-checked / aria-pressed "true" or checked
//   - an open control is a button, [role="button"] or link, not a tick
//     control, its name holding the task's words (one with "open" in its name
//     is taken first)
//   - the count: "k of n" (or "k/n") with done, complete or finished within a
//     few words
//   - a carried task is marked with its day: the weekday's name, "yesterday"
//     when it was yesterday, or its date (ISO, "Dec 2", "December 2",
//     "2 December", "12/2"), in its line or in a group around it holding none
//     of today's tasks
//   - a rest day in words: rest, day off, free day, no study, nothing planned
//   - as they are today: New Subject (syllabus and materials folder), New Plan
//     (the sheet's fields), the Phases row "Start to exam", the Days columns
//     Date, Type, Phase, Planned, Tasks and their words ("Read <unit>, pages
//     a to b", "Notes on <unit>, …", "Practice exam: <file name>"), the
//     subject's Notes database with a page per unit, the PDF toolbar's "Page
//     number" field
//
// How the request is read where it leaves room (told to the builder):
//   - "the week of the plan": Monday-based weeks from the week of the plan's
//     start date; "the day": today's place among that week's Days rows of Type
//     Study, dates up to today, from 1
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
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-today-acceptance'));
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

// ── Today on Home: what the page shows, read as a person and a screen reader would ──
function installTodayHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const TICK = '[role="checkbox"], input[type="checkbox"], [role="switch"], [role="menuitemcheckbox"], [aria-pressed]';
  const CLICK = 'button, [role="button"], a[href], [role="link"]';
  const CONTROLS = 'button, [role="button"], a[href], [role="link"], [role="checkbox"], input, select, textarea, [role="switch"], [role="tab"], [role="menuitem"], [aria-pressed], [tabindex]:not([tabindex="-1"])';
  const accName = (n) => {
    const by = n.getAttribute('aria-labelledby');
    if (by) { const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')); if (t) return t; }
    const al = norm(n.getAttribute('aria-label')); if (al) return al;
    if (n.tagName === 'INPUT' || n.tagName === 'SELECT' || n.tagName === 'TEXTAREA') {
      if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l && norm(l.textContent)) return norm(l.textContent); }
      const w = n.closest('label'); if (w && norm(w.textContent)) return norm(w.textContent);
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
  /** The best control of `nodes` whose name holds the task's words: the shortest such name. */
  const best = (nodes, task, prefer) => {
    const f = fold(task);
    const hits = nodes.map((n) => ({ n, name: accName(n) })).filter((h) => f && fold(h.name).includes(f));
    if (prefer) { const p = hits.filter((h) => prefer.test(h.name)); if (p.length) return p.sort((a, b) => a.name.length - b.name.length)[0]; }
    return hits.sort((a, b) => a.name.length - b.name.length)[0] || null;
  };
  const docIndex = (n) => { let i = 0; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT); while (w.nextNode()) { i++; if (w.currentNode === n) return i; } return -1; };
  window.__td = {
    /** The tick control of each task (marked data-td-tick=i), its name, state and place. */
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
    /** The open control of each task. */
    opens(tasks) {
      const nodes = Array.from(scope().querySelectorAll(CLICK)).filter((n) => shown(n) && outsideGrid(n) && !isTick(n));
      return tasks.map((t) => { const h = best(nodes, t, /\bopen\b/i); return h ? { name: h.name, ...centre(h.n) } : null; });
    },
    /** The line each task is on: the deepest shown element holding its words and no other task's. */
    lines(tasks) {
      const fs = tasks.map(fold);
      const all = Array.from(scope().querySelectorAll('*')).filter((n) => outsideGrid(n) && shown(n));
      return tasks.map((t, i) => {
        const holds = all.filter((n) => { const x = fold(n.textContent); return x.includes(fs[i]) && fs.every((g, j) => j === i || !g || g === fs[i] || !x.includes(g)); });
        const deepest = holds.filter((n) => !holds.some((m) => m !== n && n.contains(m)));
        const n = deepest[0];
        return n ? { text: norm(n.textContent).slice(0, 160), order: docIndex(n), y: Math.round(n.getBoundingClientRect().y) } : null;
      });
    },
    /** The words a person sees on the open editor, the calendar grid aside. */
    text() {
      const out = [];
      const walk = (n) => {
        if (n.nodeType === 3) { out.push(n.nodeValue); return; }
        if (n.nodeType !== 1 || !shown(n) || n.getAttribute('role') === 'grid') return;
        const block = !/^inline/.test(getComputedStyle(n).display);
        if (block) out.push('\n');
        if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `); else for (const c of n.childNodes) walk(c);
        if (block) out.push('\n');
      };
      walk(scope());
      return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
    },
    /** The text around a tick: its line, and the largest group around it that holds none of `others`' ticks. */
    around(i, otherIdx) {
      const n = document.querySelector(`[data-td-tick="${i}"]`);
      if (!n) return null;
      const others = otherIdx.map((j) => document.querySelector(`[data-td-tick="${j}"]`)).filter(Boolean);
      const allT = tickNodes();
      let line = n; while (line.parentElement && line.parentElement !== scope() && allT.filter((t) => line.parentElement.contains(t)).length === 1) line = line.parentElement;
      let group = n; while (group.parentElement && group.parentElement !== scope() && !others.some((o) => group.parentElement.contains(o))) group = group.parentElement;
      return { name: accName(n), line: norm(line.textContent), group: norm(group.textContent).slice(0, 600), groupHasOthers: others.some((o) => group.contains(o)) };
    },
    activeTick() { const a = document.activeElement; if (!a) return { tick: null, name: '' }; const t = a.closest('[data-td-tick]'); return { tick: t ? t.getAttribute('data-td-tick') : null, name: accName(a), tag: a.tagName }; },
    /** Where to click so that Tab starts on Today: a heading of the open editor, outside the grid. */
    start() {
      const h = Array.from(scope().querySelectorAll('h1, h2, h3, [role="heading"]')).find((n) => shown(n) && outsideGrid(n) && !n.closest(CLICK));
      if (!h) return null;
      const r = h.getBoundingClientRect();
      return { x: r.x + Math.min(8, r.width / 2), y: r.y + r.height / 2, text: norm(h.textContent).slice(0, 80) };
    },
    /** Controls on Today with no name a screen reader reads. */
    unnamed() {
      return Array.from(scope().querySelectorAll(CONTROLS)).filter((n) => seenOf(n) && outsideGrid(n) && !n.closest('[aria-hidden="true"]') && !accName(n)).map((n) => `${n.tagName.toLowerCase()}.${String(n.className || '').split(' ')[0]}`).slice(0, 12);
    },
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
  };
  return true;
}

// ── The plan the base workspace holds ───────────────────────────────────────
const PLAN = 'Spring Block';
let PERSONAL = {};
const PH = { read: 'Start to exam', notes: 'Notes Pass', exams: 'Exams', off: 'Day Off' };
const parts = (t) => String(t || '').split('; ').map(norm).filter(Boolean);
const dayRow = (ws, p, date) => daysIn(ws, p).find((d) => d.date === date) || null;
const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const mondayOf = (s) => addDays(s, -((new Date(utc(s)).getUTCDay() + 6) % 7));
/** "Week N, Day M" as the request reads it, from the Days as Study wrote them. */
function weekDayOf(ws, p, today, start) {
  const N = Math.round((utc(mondayOf(today)) - utc(mondayOf(start))) / (7 * DAY_MS)) + 1;
  const mon = mondayOf(today);
  const M = daysIn(ws, p).filter((d) => d.date >= mon && d.date <= today && d.type === 'Study').length;
  return { N, M };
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
const countRe = (k, n) => new RegExp(`\\b${k}\\s*(?:of|/)\\s*${n}\\b[^\\n]{0,24}\\b(done|complete|completed|finished|ticked)\\b|\\b(done|complete|completed|finished)\\b[^\\n]{0,14}\\b${k}\\s*(?:of|/)\\s*${n}\\b`, 'i');
const REST_WORDS = /\brest\b|\bday off\b|\bfree day\b|\bno study\b|\bnothing (?:is )?(?:planned|to do)\b/i;
/** The unit a Read or Notes task names, and its first page. */
function taskUnit(task) {
  const m = /^(?:Read|Notes on) (.+?)(?:, (?:pages (\d+) to \d+|p\. (\d+)))?$/.exec(task);
  return m ? { unit: m[1], first: Number(m[2] || m[3] || 1) } : null;
}

// ── Steps on Home ────────────────────────────────────────────────────────────
const td = {
  ticks: (S, tasks) => S.page.evaluate((t) => window.__td.ticks(t), tasks),
  allTicks: (S) => S.page.evaluate(() => window.__td.allTicks()),
  opens: (S, tasks) => S.page.evaluate((t) => window.__td.opens(t), tasks),
  lines: (S, tasks) => S.page.evaluate((t) => window.__td.lines(t), tasks),
  text: (S) => S.page.evaluate(() => window.__td.text()),
  around: (S, i, others) => S.page.evaluate(({ i, others }) => window.__td.around(i, others), { i, others }),
  active: (S) => S.page.evaluate(() => window.__td.active()),
  unnamed: (S) => S.page.evaluate(() => window.__td.unnamed()),
  pdfPage: (S) => S.page.evaluate(() => window.__td.pdfPage()),
};
async function openApp(S) {
  await S.open();
  await S.page.evaluate(installTodayHelpers);
}
/** Study's Home, opened by its command; true once it shows `tasks` (each with a tick), within `ms`. */
async function openHome(S, tasks = [], ms = 10_000) {
  const r = await S.cmd('study.openHome');
  if (!r.ok) throw new Error(`study.openHome: ${r.e}`);
  await sleep(800);
  if (!tasks.length) return true;
  return !!(await until(async () => (await td.ticks(S, tasks)).every(Boolean), ms, 200));
}
/** Tab from Today's heading until the tick of task `i` has focus. */
async function tabTo(S, tasks, i, max = 60) {
  await td.ticks(S, tasks);
  const st = await S.page.evaluate(() => window.__td.start());
  if (!st) return { reached: false, why: 'no heading on Home to start from' };
  await S.page.mouse.click(st.x, st.y);
  const passed = [];
  for (let k = 0; k < max; k++) {
    await S.page.keyboard.press('Tab');
    await sleep(40);
    await td.ticks(S, tasks);
    const a = await td.active(S).catch(() => null);
    const at = await S.page.evaluate(() => window.__td.activeTick());
    if (at.tick === String(i)) return { reached: true, presses: k + 1 };
    passed.push(at.name.slice(0, 30));
  }
  return { reached: false, from: st.text, passed: passed.slice(0, 20) };
}
const ticked = async (S, tasks) => (await td.ticks(S, tasks)).map((t) => (t ? t.checked : null));
async function waitTicked(S, tasks, i, want, ms = 4000) { return !!(await until(async () => (await td.ticks(S, tasks))[i]?.checked === want, ms, 100)); }
async function hasCount(S, k, n, ms = 4000) { return !!(await until(async () => countRe(k, n).test(await td.text(S)), ms, 150)); }
async function clickTick(S, tasks, i) {
  const t = (await td.ticks(S, tasks))[i];
  if (!t) return false;
  await S.page.mouse.click(t.x, t.y);
  return true;
}
/** Wait until today's Tasks hold `ok` and have not changed for `quiet` ms. */
async function settledDay(S, p, date, ok, ms = 20_000, quiet = 2000) {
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

// ── The runs ─────────────────────────────────────────────────────────────────
const PHASES = [];
const phase = (n, title, checks, fn, zone = null) => PHASES.push({ n, title, checks, fn, zone });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}

phase(1, 'Today on a study day: the title, the task lines, the ticks, what each opens, a rest day (A, B, C, E, F)', {
  '0.1': 'ground: the app made the subject (Units, a Notes database with a page per unit, Materials with the practice exams) and the plan "Spring Block" of 35 days',
  '0.2': 'ground: with "Start to exam" (Read) ending B+1, today\'s Days row is a study day of "Start to exam" whose Tasks hold three Read tasks; no day before today holds Tasks',
  A1: 'Home says "Week N, Day M" (N the plan\'s week from its start, M today\'s place among the week\'s study days) and names today\'s phase',
  A2: 'each of today\'s tasks is a line of its own, in order, with its words',
  F2: 'every control on Today has a name a screen reader reads, and the tasks have their tick controls',
  B1: 'each task has a tick control named with its words, not ticked at first, and Tab from Today\'s heading reaches the first',
  B2: 'Space on the first task\'s tick ticks it, and Today counts "1 of 3 done"',
  B3: 'Tab to the second task\'s tick and Enter ticks it: "2 of 3 done"',
  B4: 'a click ticks the third ("3 of 3 done"); a second click unticks it ("2 of 3 done")',
  C1: 'the first Read task\'s Open control opens its unit\'s guide PDF (Mack 1994 Study Guide.pdf) in the editor',
  B5: 'the ticks survive: back on Home after another tab, and after the app is closed and opened (first two ticked, third not, "2 of 3 done")',
  B6: 'the ticks survive Study turned off and on',
  '0.3': 'ground: "Notes Pass" moved onto today makes today\'s Tasks Notes tasks',
  C2: 'a Notes task\'s Open control opens the unit\'s page in the subject\'s Notes database',
  '0.4': 'ground: "Exams" moved onto B..B+2 puts a practice exam on today',
  C3: 'a Practice exam task\'s Open control opens that exam\'s PDF',
  '0.5': 'ground: a Rest phase on today makes today a Rest day with no Tasks',
  E1: 'today made a rest day: its task lines and ticks go from Today (nothing is carried in this run) and Today says in words that it is a rest day',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const p = mustPlan(ws);
  const B = (await S.today()).date;
  if (B !== ctx.B) console.log(`   note: today is ${B}, the base was made on ${ctx.B}`);
  await check(c, '0.1', async () => {
    const s = subjectOf(ws);
    const notes = s.page ? databases(ws, s.page.id).find((d) => norm(d.title) === 'Notes') : null;
    const notePages = notes ? rowsOf(ws, notes.id).map((r) => r.title) : [];
    const units = unitsIn(ws, p).map((u) => u.name);
    const mats = rowsOf(ws, s.materials.id).map((r) => r.title);
    const d = daysIn(ws, p);
    const ok = same(units, PAPERS.map((x) => x.name)) && PAPERS.every((x) => notePages.includes(x.name)) && EXAMS.every((f) => mats.some((m) => fold(m).includes(fold(noExt(base(f)))))) && d.length === 35;
    return [ok, { units, notePages, materials: mats, days: d.length }];
  });
  // The phases: "Start to exam" reads on B and B+1; Notes after; Exams after that.
  const whole = must(phaseRow(ws, p, PH.read), `the Phases row "${PH.read}"`);
  await setProp(S, whole.pageId, 'End', addDays(B, 1));
  await setProp(S, whole.pageId, 'Work', 'Read');
  const notesRow = (await addRow(S, p.phases.id, PH.notes, { Kind: 'Study', Start: addDays(B, 2), End: addDays(B, 4), Work: 'Notes' })).pageId;
  const examsRow = (await addRow(S, p.phases.id, PH.exams, { Kind: 'Study', Start: addDays(B, 6), End: addDays(B, 12), Work: 'Practice Exams' })).pageId;
  const readT = await settledDay(S, p, B, (t) => parts(t).length === 3 && parts(t).every((x) => /^Read /.test(x)), 25_000);
  const tasks = parts(readT || dayRow(ws, p, B)?.tasks);
  await check(c, '0.2', async () => {
    const r = dayRow(ws, p, B);
    const before = daysIn(ws, p).filter((d) => d.date < B && !blank(d.tasks)).map((d) => d.date);
    return [!!readT && r.type === 'Study' && r.phase === PH.read && before.length === 0, { today: B, type: r?.type, phase: r?.phase, tasks, daysBeforeWithTasks: before }];
  });
  if (!readT) throw new Error('today has not the three Read tasks the run stands on');

  const shown = await openHome(S, tasks, 12_000);
  await S.shot('home-today');
  await check(c, 'A1', async () => {
    const { N, M } = weekDayOf(ws, p, B, addDays(ctx.B, -10));
    const t = await td.text(S);
    const re = new RegExp(`\\bweek\\s*${N}\\b[^\\n\\d]{0,6}\\bday\\s*${M}\\b`, 'i');
    const wrong = /\bweek\s*\d+\b[^\n\d]{0,6}\bday\s*\d+\b/i.exec(t);
    return [re.test(t) && t.includes(PH.read), { want: `Week ${N}, Day ${M}`, shown: wrong ? wrong[0] : 'no "Week N, Day M"', phaseNamed: t.includes(PH.read), weekdayOfToday: weekdayOf(B) }];
  });
  await check(c, 'A2', async () => {
    const l = await td.lines(S, tasks);
    const inOrder = l.every(Boolean) && l.every((x, i) => i === 0 || x.order > l[i - 1].order);
    return [inOrder, { tasks, lines: l }];
  });
  await check(c, 'F2', async () => {
    const un = await td.unnamed(S);
    const ticks = (await td.ticks(S, tasks)).filter(Boolean).length;
    return [un.length === 0 && ticks === tasks.length, { unnamed: un, ticksFound: ticks, of: tasks.length }];
  });
  await check(c, 'B1', async () => {
    const t = await td.ticks(S, tasks);
    const reach = await tabTo(S, tasks, 0);
    return [shown && t.every((x) => x && !x.checked) && reach.reached, { ticks: t.map((x) => (x ? `${x.name} (${x.checked ? 'ticked' : 'not ticked'})` : 'none')), tab: reach }];
  });
  await check(c, 'B2', async () => {
    const reach = await tabTo(S, tasks, 0);
    if (!reach.reached) return [false, { tab: reach }];
    await S.page.keyboard.press('Space');
    const on = await waitTicked(S, tasks, 0, true);
    const count = await hasCount(S, 1, 3);
    return [on && count, { ticked: on, count1of3: count, ticks: await ticked(S, tasks) }];
  });
  await check(c, 'B3', async () => {
    const reach = await tabTo(S, tasks, 1);
    if (!reach.reached) return [false, { tab: reach }];
    await S.page.keyboard.press('Enter');
    const on = await waitTicked(S, tasks, 1, true);
    const count = await hasCount(S, 2, 3);
    return [on && count, { ticked: on, count2of3: count, ticks: await ticked(S, tasks) }];
  });
  await check(c, 'B4', async () => {
    if (!(await clickTick(S, tasks, 2))) return [false, 'no tick control for the third task'];
    const on = await waitTicked(S, tasks, 2, true);
    const c3 = await hasCount(S, 3, 3);
    await sleep(300);
    await clickTick(S, tasks, 2);
    const off = await waitTicked(S, tasks, 2, false);
    const c2 = await hasCount(S, 2, 3);
    return [on && c3 && off && c2, { tickedByClick: on, count3of3: c3, untickedByClick: off, count2of3: c2, ticks: await ticked(S, tasks) }];
  });
  await S.shot('home-ticked');
  await check(c, 'C1', async () => {
    const o = (await td.opens(S, tasks))[0];
    if (!o) return [false, `no open control named with "${tasks[0]}"`];
    await S.page.mouse.click(o.x, o.y);
    const guide = noExt(base(PAPERS[0].guide));
    const a = await until(async () => { const x = await td.active(S); return x && fold(x.all + x.tabs.join(' ')).includes(fold(guide)) ? x : null; }, 8000, 150);
    await S.shot('opened-guide');
    return [!!a, { control: o.name, active: a || (await td.active(S)) }];
  });
  const want2 = [true, true, false];
  await check(c, 'B5', async () => {
    await openHome(S, tasks);
    const back = await ticked(S, tasks);
    const backCount = await hasCount(S, 2, 3, 1500);
    await S.close();
    await openApp(S);
    await openHome(S, tasks, 12_000);
    const again = await ticked(S, tasks);
    const count = await hasCount(S, 2, 3);
    return [same(back, want2) && backCount && same(again, want2) && count, { afterTabSwitch: back, countThen: backCount, afterReopen: again, countNow: count }];
  });
  await check(c, 'B6', async () => {
    await S.setStudy(false);
    await sleep(1000);
    await S.setStudy(true);
    await openHome(S, tasks, 12_000);
    const t = await ticked(S, tasks);
    return [same(t, want2) && (await hasCount(S, 2, 3)), { afterStudyOffOn: t }];
  });

  // A Notes task today.
  await setProp(S, whole.pageId, 'End', addDays(B, -1));
  await setProp(S, notesRow, 'Start', B);
  const notesT = await settledDay(S, p, B, (t) => parts(t).length > 0 && parts(t).every((x) => /^Notes on /.test(x)), 20_000);
  await check(c, '0.3', async () => [!!notesT, { today: dayRow(ws, p, B)?.tasks, phase: dayRow(ws, p, B)?.phase }]);
  await check(c, 'C2', async () => {
    const nt = parts(notesT);
    if (!nt.length) return [false, 'no Notes task today (ground 0.3)'];
    await openHome(S, nt, 10_000);
    const o = (await td.opens(S, nt))[0];
    if (!o) return [false, `no open control named with "${nt[0]}"`];
    const unit = taskUnit(nt[0]).unit;
    const s = subjectOf(ws);
    const notesDb = databases(ws, s.page.id).find((d) => norm(d.title) === 'Notes');
    const pageRow = notesDb ? rowsOf(ws, notesDb.id).find((r) => r.title === unit) : null;
    await S.page.mouse.click(o.x, o.y);
    const a = await until(async () => { const x = await td.active(S); return x && pageRow && x.all.includes(pageRow.pageId) ? x : null; }, 8000, 150);
    await S.shot('opened-notes');
    return [!!a, { control: o.name, unit, notesPage: pageRow ? pageRow.pageId : 'none', active: a || (await td.active(S)) }];
  });

  // A practice exam today.
  await setProp(S, notesRow, 'Start', addDays(B, 3));
  await setProp(S, examsRow, 'End', addDays(B, 2));
  await setProp(S, examsRow, 'Start', B);
  const examT = await settledDay(S, p, B, (t) => parts(t).some((x) => /^Practice exam: /.test(x)), 20_000);
  await check(c, '0.4', async () => [!!examT, { today: dayRow(ws, p, B)?.tasks, phase: dayRow(ws, p, B)?.phase }]);
  await check(c, 'C3', async () => {
    const et = parts(examT).filter((x) => /^Practice exam: /.test(x));
    if (!et.length) return [false, 'no Practice exam task today (ground 0.4)'];
    const name = et[0].replace(/^Practice exam: /, '');
    await openHome(S, et, 10_000);
    const o = (await td.opens(S, et))[0];
    if (!o) return [false, `no open control named with "${et[0]}"`];
    await S.page.mouse.click(o.x, o.y);
    const a = await until(async () => { const x = await td.active(S); return x && new RegExp(`${esc(name)}(?!\\d)`, 'i').test(`${x.all} ${x.tabs.join(' ')}`) && /\.pdf\b/i.test(`${x.all} ${x.tabs.join(' ')}`) ? x : null; }, 8000, 150);
    return [!!a, { control: o.name, exam: name, active: a || (await td.active(S)) }];
  });

  // A rest day today.
  const et = parts(examT);
  const hadTicks = et.length ? await openHome(S, et, 10_000) : false;
  await addRow(S, p.phases.id, PH.off, { Kind: 'Rest', Start: B, End: B });
  const restT = await until(() => { const r = dayRow(ws, p, B); return r && r.type === 'Rest' && blank(r.tasks) ? r : null; }, 15_000, 200);
  await check(c, '0.5', async () => [!!restT, { type: dayRow(ws, p, B)?.type, tasks: dayRow(ws, p, B)?.tasks }]);
  await check(c, 'E1', async () => {
    await S.cmd('study.openHome');
    const gone = await until(async () => { const all = await td.allTicks(S); const t = await td.text(S); return all.length === 0 && REST_WORDS.test(t) && !et.some((x) => fold(t).includes(fold(x))) ? { all, t } : null; }, 10_000, 200);
    await S.shot('home-rest-day');
    const t = await td.text(S);
    return [hadTicks && !!gone, { tasksShownBefore: hadTicks, ticksNow: (await td.allTicks(S)).map((x) => x.name), restWords: (REST_WORDS.exec(t) || ['none'])[0], formerTasksStillShown: et.filter((x) => fold(t).includes(fold(x))) }];
  });
});

phase(2, 'Tasks left undone on a day gone by stay on Today (D); a Read task opens at its first page (C)', {
  '0.6': 'ground: in Pacific/Pago_Pago today (E) holds two or more Read tasks; in Pacific/Kiritimati today (L) is after E, E kept its Tasks, and today holds a Read task starting after page 1',
  D0: 'on E, the first task ticked on Home (a click) shows ticked',
  D1: 'on L, E\'s tasks left undone are on Today, each with a tick control (not ticked), above today\'s tasks, marked with E\'s day; the task ticked on E is not',
  D2: 'a carried task ticked (a click) leaves Today within 5 s; today\'s tasks stay',
  C4: 'a Read task starting after page 1 opens its guide PDF at that page (the PDF\'s Page number)',
}, async (S, c, ctx) => {
  const ws = S.workspace;
  const p = mustPlan(ws);
  const E = (await S.today()).date;
  const whole = must(phaseRow(ws, p, PH.read), `the Phases row "${PH.read}"`);
  await setProp(S, whole.pageId, 'End', addDays(E, 2));
  await setProp(S, whole.pageId, 'Work', 'Read');
  const eT = await settledDay(S, p, E, (t) => parts(t).length >= 2 && parts(t).every((x) => /^Read /.test(x)), 25_000);
  const eTasks = parts(eT);
  await check(c, 'D0', async () => {
    if (eTasks.length < 2) return [false, `today (${E}) has not two Read tasks: "${dayRow(ws, p, E)?.tasks}"`];
    const shown = await openHome(S, eTasks, 12_000);
    if (!shown) return [false, { E, tasks: eTasks, ticks: 'none on Home' }];
    await clickTick(S, eTasks, 0);
    const on = await waitTicked(S, eTasks, 0, true);
    await sleep(1500);
    return [on, { E, tasks: eTasks, ticks: await ticked(S, eTasks) }];
  });
  await S.close();
  S.zone = 'Pacific/Kiritimati';
  await openApp(S);
  const L = (await S.today()).date;
  console.log(`   note: today was ${E} (Pacific/Pago_Pago) and is ${L} (Pacific/Kiritimati)`);
  await sleep(4000);
  const lT = await settledDay(S, p, L, (t) => parts(t).length > 0, 15_000);
  const lTasks = parts(lT);
  const pageTask = lTasks.map((t) => ({ t, u: taskUnit(t) })).find((x) => x.u && /^Read /.test(x.t) && x.u.first > 1 && x.u.first <= (PAPERS.find((q) => q.name === x.u.unit)?.pages ?? 0) - 1) || null;
  await check(c, '0.6', async () => {
    const kept = dayRow(ws, p, E)?.tasks === eT;
    return [eTasks.length >= 2 && L > E && kept && !!pageTask, { E, L, eTasks, eKept: kept, lTasks, readTaskAfterPage1: pageTask ? pageTask.t : 'none' }];
  });
  const carried = eTasks.slice(1);
  const all = [...carried, ...lTasks];
  await openHome(S, lTasks, 12_000);
  await td.ticks(S, all);
  await S.shot('home-carried');
  await check(c, 'D1', async () => {
    const t = await td.ticks(S, all);
    const firstGone = !(await td.ticks(S, [eTasks[0]]))[0];
    await td.ticks(S, all);
    const lIdx = lTasks.map((_, j) => carried.length + j);
    const carriedState = [];
    for (let i = 0; i < carried.length; i++) {
      const a = t[i] ? await td.around(S, i, lIdx) : null;
      const marks = dayMarks(E, L);
      const marked = !!a && marks.some((re) => re.test(a.line) || re.test(a.name) || (!a.groupHasOthers && re.test(a.group)));
      const above = !!t[i] && lIdx.every((j) => t[j] && t[i].order < t[j].order);
      carriedState.push({ task: carried[i], shown: !!t[i], notTicked: !!t[i] && !t[i].checked, marked, above, line: a ? a.line.slice(0, 100) : '' });
    }
    const ok = carried.length > 0 && carriedState.every((x) => x.shown && x.notTicked && x.marked && x.above) && firstGone;
    return [ok, { carried: carriedState, tickedOnEGone: firstGone, ticked: eTasks[0] }];
  });
  await check(c, 'D2', async () => {
    if (!carried.length) return [false, 'nothing carried'];
    await td.ticks(S, all);
    if (!(await clickTick(S, all, 0))) return [false, `no tick control for the carried "${carried[0]}"`];
    const gone = await until(async () => !(await td.ticks(S, [carried[0]]))[0], 5000, 150);
    const todayStill = (await td.ticks(S, lTasks)).every(Boolean);
    return [!!gone && todayStill, { carriedLeft: !!gone, todaysTasksStillShown: todayStill }];
  });
  await check(c, 'C4', async () => {
    if (!pageTask) return [false, `no Read task today starting after page 1 (ground 0.6): ${JSON.stringify(lTasks)}`];
    await openHome(S, [pageTask.t], 8000);
    const o = (await td.opens(S, [pageTask.t]))[0];
    if (!o) return [false, `no open control named with "${pageTask.t}"`];
    await S.page.mouse.click(o.x, o.y);
    const guide = noExt(base(PAPERS.find((q) => q.name === pageTask.u.unit).guide));
    const a = await until(async () => { const x = await td.active(S); return x && fold(x.all + x.tabs.join(' ')).includes(fold(guide)) ? x : null; }, 8000, 150);
    const pg = await until(async () => { const v = await td.pdfPage(S); return v === String(pageTask.u.first) ? v : null; }, 8000, 200);
    await S.shot('opened-guide-at-page');
    return [!!a && !!pg, { task: pageTask.t, guide, opened: !!a, page: (await td.pdfPage(S)) ?? 'no Page number field', want: pageTask.u.first }];
  });
}, 'Pacific/Pago_Pago');

// ── The workspace the runs start from: made by the app, once ────────────────
const BASE_WORKSPACE = path.join(OUT, 'runs', 'workspace');
async function makeBase(fixtures) {
  const S = makeSession(await newRoot('base-made', fixtures, BASE_WORKSPACE));
  let B = '';
  try {
    await S.open();
    B = (await S.today()).date;
    // Three hours a day, none on the weekday of B-2 (a Rest day), so "Day M" counts study days.
    const off = weekdayOf(addDays(B, -2));
    PERSONAL = Object.fromEntries(WEEKDAYS.map((d) => [d, d === off ? 0 : 3]));
    await makeSubject(S);
    await makePlan(S, { start: addDays(B, -10), exam: addDays(B, 25) });
    must(await until(() => { const p = planOf(S.workspace); return wholePlan(p) && daysIn(S.workspace, p).length === 35 ? p : null; }, 30_000, 150), `the plan "${PLAN}" with its 35 days`);
    console.log(`[probe] the base workspace was made by the app: the subject "${SUBJECT}" from the syllabus, the plan "${PLAN}" (zone ${ZONE}, today B = ${B}, no hours on ${off})`);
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
        S = makeSession(await newRoot(`run-${p.n}`, ctx.snapshot, BASE_WORKSPACE), p.zone || ZONE);
        await openApp(S);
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
  console.log('\n── F. Over the whole run');
  const reached = results.some((r) => !r.id.startsWith('0.') && r.ok);
  record('F1', 'no page errors, over a run that reached the piece (a check of it passed)', pageErrors.length === 0 && reached, pageErrors.length ? [...new Set(pageErrors)].slice(0, 6) : reached ? 'none' : 'none, but no check of the piece passed');
  const failed = results.filter((r) => !r.ok);
  const ground = results.filter((r) => r.id.startsWith('0.'));
  console.log(`\n[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((r) => r.id).join(' ')})` : ''}`);
  console.log(`[probe] of them the ground: ${ground.filter((r) => r.ok).length} of ${ground.length} ok; the piece: ${results.filter((r) => !r.id.startsWith('0.') && r.ok).length} of ${results.length - ground.length} ok`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
