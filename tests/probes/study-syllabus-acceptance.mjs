// @acceptance: New Subject starts from the syllabus: Study reads it, places the materials by paper, and Create makes Units, Notes, Questions and Work Log
// Written from the request (piece 1 of 5 of "adding a subject is adding a
// plan", the owner's words 2026-12-01) before the build, by a verifier that
// did not build it, and seen to fail on the app as it was (f384c7c7). The
// builder does not edit this file: a check that is wrong is reported, not
// changed.
//
// What a person must be able to do when the piece is done (the letter is the
// request's statement; PARALLX_PROBE_ONLY=1,2,3 takes the phases):
//
//   A  New Subject (study.newSubject) lets him choose the syllabus, a file of
//      the workspace (.pdf, .md, .txt). Study reads it with the model and
//      shows, before anything is made: the subject's name from the syllabus
//      in an editable name field, and its papers grouped by section in the
//      syllabus's order, each with the source link the syllabus gives. A
//      reply that cannot be used: a plain sentence and Try Again; nothing is
//      made. No syllabus still works as today.
//   B  He points Study at one or more folders. Study places each file by its
//      name: per paper its Guide, Recipes and Source paper; for the whole
//      exam a Problems Workbook, Cookbook, Flashcards and Practice exams. The
//      sheet shows what was placed, and lists the files it could not place,
//      each of which he can assign or leave out.
//   C  Create makes the subject page with Units (one row per paper, syllabus
//      order, Section and Source from the syllabus, Material holding the
//      paper's files), a Notes database with one page per paper titled with
//      its name, Questions and Work Log as today; the whole-exam files are
//      kept with the subject where he can see them by name.
//   D  Nothing breaks: no syllabus works as today; Study off and on keeps the
//      page and databases; no page errors.
//   E  Every new control is reached by Tab, has a name, and Escape closes
//      the sheet.
//
// How it runs. Each phase gets its own app, profile and workspace (a copy of
// the fixtures below). A scripted model stands in for the owner's (there is
// none here): it answers the one request whose text holds the syllabus
// fixture's marker line ("Spring 2027 sitting") with the JSON below, and any
// other request with "Understood.". It proves the plumbing, never the quality
// of a real model's reading. The mouse and the keys are real.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-syllabus-acceptance.mjs [outDir]
//
// The scripted reply (the builder's reader accepts it as it is; it carries
// the same papers twice, nested under sections and flat with their section,
// with the common spellings of each key, so either reading works):
//   { "name": "CAS Exam 7 (2027)", "subject": …, "exam": …,
//     "sections": [ { "title": "Estimation of Policy Liabilities", "name": …,
//                     "papers": [ { "name": "Mack (1994)", "title": "Measuring …",
//                                   "authors": "Mack", "author": "Mack", "year": 1994,
//                                   "link": "https://…", "url": …, "source": … } ] } ],
//     "papers": [ { …the same, plus "section": "Estimation of Policy Liabilities" } ] }
// The name "CAS Exam 7 (2027)" and the papers' names ("Mack (1994)") are not
// in the syllabus file: the sheet showing them shows the model's reply. A
// paper without a link in the syllabus has none in the reply.
//
// Where a result is read from. What the sheet shows (its visible words,
// a field's value, a link's href), the workspace's own database file
// (<workspace>/.parallx/data.db), the canvas page and table on screen, and
// Study's sidebar. Never from what the probe typed.
//
// What the probe holds on to (the builder keeps these, or the check fails):
//   - the sheet is the one New Subject opens today ([role=dialog],
//     .parallx-modal-box or .st-sheet); it may be one step or several: a
//     Next / Continue button is pressed to reach a control not yet shown
//   - the syllabus control is the one whose name (label, aria-label, text,
//     title) holds "Syllabus": a text field (the absolute path is typed), a
//     select of the workspace's files (the option holding the file's name is
//     picked), or a button that opens a menu (same) or the system's file
//     dialog (answered here by a stand-in with the file's path)
//   - the materials control is the one whose name holds "Material" or
//     "Folder" (not "Syllabus"), taking a folder the same three ways; a
//     second folder is given through the same control (a dialog may return
//     both at once) or a control named Add … Folder / Another / More
//   - a paper is found in the sheet's words by its name ("Mack (1994)"), or
//     its title when the name is not shown; the words from one paper's name
//     to the next are that paper's. A file is shown when its name (with or
//     without its extension) is in those words; its kind is the kind word
//     (Guide, Recipe, Source or Paper; Problems/Workbook, Cookbook,
//     Flashcards/Cards, Practice) on its own line, or else the nearest one
//     before it, file names aside
//   - a file that could not be placed is shown by name with a control on its
//     row (a select, a menu button, or a button); assigning it is choosing
//     the option holding the paper's name
//   - Create is a button named Create (or Create Subject); Try Again a
//     button named Try Again
//   - the made databases are found by title under the subject's page: Units,
//     Questions, Work Log, and one whose title holds "Notes". In Units the
//     columns Section and Source (url or text) and Material (Study's files
//     column, as today); a row is a paper when its title holds the paper's
//     name or title (case, spaces and punctuation aside)
//   - the whole-exam files are "visible by name" when their names are in the
//     words of the subject's canvas page (opened with canvas.openPage), of
//     Study's sidebar with the subject open, or of any database under the
//     subject's page opened on screen
//
// How the request is read where it leaves room (told to the builder):
//   - the name field is any text field of the sheet whose label starts with
//     Name (or Subject name); editing it changes the page's title
//   - "grouped by section, in order": each section's title is shown, and
//     each paper's name comes after its section's title and before the next
//     section's, in the reply's order
//   - a link "kept" in the sheet: a link whose href is the URL, or the URL in
//     the sheet's words
//   - the error sentence is "plain" when it has words, ends in . ! or ?, and
//     holds no "{", "JSON", "Error:", "undefined" or stack line
//   - "nothing is made": no page and no database more than before
//   - Escape closes the sheet with the focus in a new control (the syllabus
//     control) once the papers are shown
//
// Not checked here: a PDF syllabus read through Docling, a real model's
// reading, piece 2-5 of the request (importing problems and cards, the plan).
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-syllabus-acceptance'));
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
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 600)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${label}${ok && !detail ? '' : detail}`);
  results.push({ id, label, ok: !!ok });
}

// ── The syllabus, the reply, the materials ───────────────────────────────────
const SUBJECT_FROM_SYLLABUS = 'CAS Exam 7 (2027)';
const SUBJECT = 'Exam 7';
const SECTIONS = ['Estimation of Policy Liabilities', 'Insurance Company Valuation', 'Enterprise Risk Management'];
// In the syllabus's order (not alphabetical within a section, on purpose).
const PAPERS = [
  { name: 'Mack (1994)', title: 'Measuring the Variability of Chain Ladder Reserve Estimates', authors: 'Mack', year: 1994, section: 0, link: 'https://www.casact.org/sites/default/files/old/pcas94_mack.pdf' },
  { name: 'Venter (1998)', title: 'Testing the Assumptions of Age-to-Age Factors', authors: 'Venter', year: 1998, section: 0, link: 'https://www.casact.org/sites/default/files/old/pcas98_venter.pdf' },
  { name: 'Clark (2003)', title: 'LDF Curve-Fitting and Stochastic Reserving: A Maximum Likelihood Approach', authors: 'Clark', year: 2003, section: 0, link: 'https://www.casact.org/sites/default/files/old/forum03ffclark.pdf' },
  { name: 'Siewert (1996)', title: 'A Model for Reserving Workers Compensation High Deductibles', authors: 'Siewert', year: 1996, section: 0, link: '' },
  { name: 'Goldfarb (2010)', title: 'P&C Insurance Company Valuation', authors: 'Goldfarb', year: 2010, section: 1, link: '' },
  { name: 'Brehm et al. (2007)', title: 'Enterprise Risk Analysis for Property and Liability Insurance Companies', authors: 'Brehm', year: 2007, section: 2, link: '' },
  { name: 'Teng and Perkins (1996)', title: 'Estimating the Premium Asset on Retrospectively Rated Policies', authors: 'Teng and Perkins', year: 1996, section: 2, link: 'https://www.casact.org/sites/default/files/old/pcas96_teng.pdf' },
];
const MARKER = 'Spring 2027 sitting';
const SYLLABUS_FILE = 'Exam 7 Syllabus 2027.md';
function syllabusText() {
  const lines = [`# Exam 7 Syllabus`, '', `Content outline for the ${MARKER}. Candidates are responsible for the readings below.`, ''];
  SECTIONS.forEach((s, i) => {
    lines.push(`## Section ${'ABC'[i]}: ${s}`, '');
    for (const p of PAPERS.filter((x) => x.section === i)) {
      lines.push(`- ${p.authors}, "${p.title}," ${p.year}.${p.link ? ` Available at ${p.link}` : ' Available from the CAS online library.'}`);
    }
    lines.push('');
  });
  return lines.join('\n');
}
const asReply = (p) => ({ name: p.name, title: p.title, authors: p.authors, author: p.authors, year: p.year, ...(p.link ? { link: p.link, url: p.link, source: p.link } : {}) });
const GOOD_REPLY = JSON.stringify({
  name: SUBJECT_FROM_SYLLABUS, subject: SUBJECT_FROM_SYLLABUS, exam: SUBJECT_FROM_SYLLABUS,
  sections: SECTIONS.map((s, i) => ({ title: s, name: s, papers: PAPERS.filter((p) => p.section === i).map(asReply) })),
  papers: PAPERS.map((p) => ({ ...asReply(p), section: SECTIONS[p.section] })),
});
const BAD_REPLY = 'I am sorry, I could not make anything of that file.';

const RF = 'Exam 7/Rising Fellow';
const SP = 'Exam 7/Source Papers';
// Per paper, by kind: what Study must place there.
const PLACED = {
  'Mack (1994)': { Guide: `${RF}/Study Guides/Mack 1994 Study Guide.pdf`, Recipes: `${RF}/Recipes/Mack 1994 Recipe.pdf`, Source: `${SP}/Mack 1994 - Chain Ladder Variability.pdf` },
  'Venter (1998)': { Guide: `${RF}/Study Guides/Venter Study Guide.pdf`, Source: `${SP}/Venter 1998 - Age-to-Age Factors.pdf` },
  'Clark (2003)': { Guide: `${RF}/Study Guides/Clark Summary.pdf`, Recipes: `${RF}/Recipes/Clark Recipes.pdf`, Source: `${SP}/Clark 2003 - LDF Fits.pdf` },
  'Siewert (1996)': { Guide: `${RF}/Study Guides/Siewert Guide.pdf`, Source: `${SP}/Siewert - High Deductibles.pdf` },
  'Goldfarb (2010)': { Guide: `${RF}/Study Guides/Goldfarb Study Guide.pdf`, Recipes: `${RF}/Recipes/Goldfarb Recipe.pdf`, Source: `${SP}/Goldfarb - Company Valuation.pdf` },
  'Brehm et al. (2007)': { Guide: `${RF}/Study Guides/Brehm Study Guide.pdf` },
  'Teng and Perkins (1996)': { Guide: `${RF}/Study Guides/Teng and Perkins Study Guide.pdf`, Recipes: `${RF}/Recipes/Teng and Perkins Recipe.pdf`, Source: `${SP}/Teng and Perkins - Retro Premium Asset.pdf` },
};
const WHOLE = [
  { kind: 'Problems Workbook', re: /\b(problems?|workbook)\b/i, file: `${RF}/Exam 7 Problems Workbook.xlsx` },
  { kind: 'Cookbook', re: /\bcookbooks?\b/i, file: `${RF}/Exam 7 Cookbook.xlsx` },
  { kind: 'Cookbook', re: /\bcookbooks?\b/i, file: `${RF}/Exam 7 Cookbook.pdf` },
  { kind: 'Flashcards', re: /\b(flash ?cards?|cards)\b/i, file: `${RF}/Exam 7 Flashcards.pdf` },
  { kind: 'Practice exams', re: /\bpractice\b/i, file: `${RF}/Practice Exams/Practice Exam 1.pdf` },
  { kind: 'Practice exams', re: /\bpractice\b/i, file: `${RF}/Practice Exams/Practice Exam 2.pdf` },
  { kind: 'Practice exams', re: /\bpractice\b/i, file: `${RF}/Practice Exams/Practice Exam 3.pdf` },
];
// Not placeable by name: one is Brehm's source (he assigns it), one he leaves out.
const ASSIGN = { file: `${SP}/Enterprise Risk Analysis - ERA 2.2.pdf`, to: 'Brehm et al. (2007)' };
const LEAVE = `${RF}/Welcome to Rising Fellow.pdf`;
const KIND_RE = { Guide: /\bguides?\b/i, Recipes: /\brecipes?\b/i, Source: /\b(source|paper)s?\b/i };
const ALL_KIND_WORDS = /\b(guides?|recipes?|sources?|papers?|problems?|workbooks?|cookbooks?|flash ?cards?|cards|practice)\b/gi;

// The old way, no syllabus.
const FLAT = 'GLM Readings';
const FLAT_UNITS = ['01 Introduction', '02 Link Functions', '03 Deviance'];

async function makeFixtures() {
  const dir = path.join(OUT, 'fixtures');
  await fs.rm(dir, { recursive: true, force: true });
  const put = async (rel, body) => { const f = path.join(dir, rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };
  const pdf = '%PDF-1.4\n% a stand-in, never opened\n';
  await put(`Exam 7/${SYLLABUS_FILE}`, syllabusText());
  for (const kinds of Object.values(PLACED)) for (const f of Object.values(kinds)) await put(f, pdf);
  for (const w of WHOLE) await put(w.file, w.file.endsWith('.pdf') ? pdf : 'PK\u0003\u0004 a stand-in workbook\n');
  await put(ASSIGN.file, pdf);
  await put(LEAVE, pdf);
  await put(`${FLAT}/01 Introduction.md`, '# Introduction\n');
  await put(`${FLAT}/02 Link Functions.md`, '# Link functions\n');
  await put(`${FLAT}/03 Deviance.txt`, 'Deviance.\n');
  return dir;
}

async function newRoot(name, from) {
  const dir = path.join(OUT, 'runs', name);
  const workspace = path.join(dir, 'workspace');
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(path.join(dir, 'app', 'data'), { recursive: true });
  await fs.cp(from, workspace, { recursive: true });
  await fs.mkdir(path.join(workspace, '.parallx'), { recursive: true });
  await fs.writeFile(path.join(workspace, '.parallx', 'ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  return { dir, workspace };
}

// ── The workspace's database file ────────────────────────────────────────────
function coreAll(workspace, sql, params = []) {
  const file = path.join(workspace, '.parallx', 'data.db');
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const parse = (s) => { try { return JSON.parse(s); } catch { return s; } };
const pagesTitled = (ws, title) => coreAll(ws, 'SELECT id, title, parent_id FROM pages WHERE title = ? AND is_archived = 0 AND id NOT IN (SELECT id FROM databases)', [title]);
const databases = (ws, parentId = undefined) => coreAll(ws, `SELECT d.id, p.title, p.parent_id FROM databases d JOIN pages p ON p.id = d.id WHERE p.is_archived = 0 ${parentId === undefined ? '' : 'AND p.parent_id = ?'} ORDER BY p.sort_order`, parentId === undefined ? [] : [parentId]);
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
const counts = (ws) => ({ pages: coreAll(ws, 'SELECT COUNT(*) AS n FROM pages WHERE is_archived = 0')[0]?.n ?? 0, databases: databases(ws).length });
const col = (cols, ...names) => cols.find((c) => names.some((n) => norm(c.name).toLowerCase() === n.toLowerCase())) || null;
/** A cell's words: text, an option, a link, or a list of them. */
function cellWords(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(cellWords).join(' | ');
  if (typeof v === 'object') return [v.name, v.title, v.value, v.label, v.url, v.href, v.src].filter(Boolean).map(String).join(' ');
  return String(v);
}
/** A Material cell's entries as words: each entry's name and its src (decoded). */
function materialWords(v) {
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return list.map((e) => (typeof e === 'string' ? safeDecode(e) : `${e?.name ?? ''} ${safeDecode(String(e?.src ?? ''))}`)).join(' | ');
}
function safeDecode(s) { try { return decodeURIComponent(s); } catch { return s; } }
const isPaper = (title, p) => fold(title).includes(fold(p.name)) || fold(title).includes(fold(p.title));
const holdsFile = (words, rel) => fold(words).includes(fold(noExt(path.basename(rel))));
function fingerprint(ws, ids) {
  return JSON.stringify(ids.filter(Boolean).map((id) => ({ page: coreAll(ws, 'SELECT title, parent_id, is_archived FROM pages WHERE id = ?', [id])[0] ?? null, cols: columns(ws, id).map((c) => [c.id, c.name, c.type]), rows: rowsOf(ws, id).map((r) => [r.pageId, r.title, r.sort, Object.entries(r.values).sort().map(([k, v]) => [k, JSON.stringify(v)])]) })));
}

// <model>
// The scripted model: provider "probe", model "probe-model". The syllabus
// request (any message holding the marker line) gets GOOD_REPLY, or BAD_REPLY
// while window.__probeModel.mode is 'bad'. Every request is noted.
function installProbeModel({ good, bad, marker }) {
  const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ILanguageModelsService' });
  if (!svc?.registerProvider) return 'no models service';
  const M = (window.__probeModel = window.__probeModel || { calls: [], mode: 'good' });
  const info = { id: 'probe-model', displayName: 'Probe Model', family: 'probe', parameterSize: '1B', quantization: 'none', contextLength: 32768, capabilities: ['completion'] };
  svc.registerProvider({
    id: 'probe', displayName: 'Probe', local: true,
    async listModels() { return [info]; }, async checkAvailability() { return { available: true }; }, async getModelInfo() { return info; },
    async *sendChatRequest(modelId, messages, options, signal) {
      const text = (m) => (typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content ?? ''));
      const all = messages.map(text).join('\n');
      const kind = all.includes(marker) ? 'syllabus' : 'other';
      M.calls.push({ kind, mode: M.mode, chars: all.length });
      const out = kind === 'syllabus' ? (M.mode === 'bad' ? bad : good) : 'Understood.';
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
  const FIELDS = 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), textarea, select, [role="combobox"], [role="radiogroup"], [role="listbox"], button[aria-haspopup]';
  const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="button"], [role="combobox"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [contenteditable="true"]';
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
  /** The name a screen reader reads (roughly): aria-labelledby, aria-label, a label, the words, the title. */
  const accName = (n) => {
    const by = n.getAttribute('aria-labelledby');
    if (by) { const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')); if (t) return t; }
    const a = norm(n.getAttribute('aria-label')); if (a) return a;
    if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l && norm(l.textContent)) return norm(l.textContent); }
    const wrap = n.closest('label'); if (wrap && norm(wrap.textContent)) return norm(wrap.textContent);
    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)) { const t = norm(n.textContent); if (t) return t; }
    return norm(n.getAttribute('title')) || '';
  };
  // Where to click: a person scrolls to what they click, so an element clipped by a scrolling part of the page
  // (the sheet's own list) is scrolled into that part's view first, and one out of the window as before.
  const point = (n) => {
    for (let a = n.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const sy = /(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight;
      const sx = /(auto|scroll)/.test(cs.overflowX) && a.scrollWidth > a.clientWidth;
      if (!sy && !sx) continue;
      const r = n.getBoundingClientRect(); const b = a.getBoundingClientRect();
      const cy = r.y + r.height / 2; const cx = r.x + r.width / 2;
      if (sy && (cy < b.top || cy > b.bottom)) a.scrollTop += cy - (b.top + b.height / 2);
      if (sx && (cx < b.left || cx > b.right)) a.scrollLeft += cx - (b.left + b.width / 2);
    }
    let r = n.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) { n.scrollIntoView({ block: 'center', inline: 'center' }); r = n.getBoundingClientRect(); }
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
      if (n.nodeType !== 1) return;
      if (!shown(n)) return;
      const cs = getComputedStyle(n);
      const block = !/^inline/.test(cs.display) || n.tagName === 'BR';
      if (block) out.push('\n');
      if (n.tagName === 'SELECT') out.push(` ${norm(n.selectedOptions[0]?.textContent)} `);
      else if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `);
      else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    if (root) walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
  };
  const mark = (n, key) => { n.setAttribute('data-probe-mark', [n.getAttribute('data-probe-mark'), key].filter(Boolean).join(' ')); };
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
    /** A control of the dialog whose label or name matches (and does not match `notSource`): field, menu button or button. */
    control(source, flags, notSource, markAs) {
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
          if (markAs) mark(n, markAs);
          document.querySelectorAll('[data-probe-field]').forEach((x) => x.removeAttribute('data-probe-field'));
          n.setAttribute('data-probe-field', '1');
          return { ...point(n), label, tag: n.tagName, role: n.getAttribute('role') || '', type: n.getAttribute('type') || '', popup: !!n.getAttribute('aria-haspopup'), value: fieldValue(n), disabled: !!n.disabled || n.getAttribute('aria-disabled') === 'true', options: n.tagName === 'SELECT' ? Array.from(n.options).map((o) => norm(o.textContent)) : null };
        }
        return null;
      };
      return pick(FIELDS, labelsOf) || pick('button, [role="button"]', (n) => [...namesOf(n), ...labelsOf(n)]);
    },
    /** The control on the row of the sheet that shows `fileWords`: the nearest ancestor that holds a control and no other listed file. */
    rowControl(fileWords, otherWords, markAs) {
      const f = form();
      if (!f) return null;
      const fw = norm(fileWords).toLowerCase();
      const others = otherWords.map((w) => norm(w).toLowerCase());
      const holders = Array.from(f.querySelectorAll('*')).filter((n) => shown(n) && norm(n.textContent + ' ' + (n.getAttribute('title') || '') + ' ' + (n.getAttribute('aria-label') || '')).toLowerCase().includes(fw));
      const deepest = holders.filter((n) => !holders.some((m) => m !== n && n.contains(m)));
      for (const start of deepest) {
        let a = start;
        for (let up = 0; up < 6 && a && a !== f; up++) {
          const ctl = Array.from(a.querySelectorAll('select, [role="combobox"], button[aria-haspopup], button, [role="button"], [role="radiogroup"]')).filter(shown)
            .sort((x, y) => (/^SELECT$/.test(x.tagName) || x.getAttribute('aria-haspopup') || x.getAttribute('role') === 'combobox' ? 0 : 1) - (/^SELECT$/.test(y.tagName) || y.getAttribute('aria-haspopup') || y.getAttribute('role') === 'combobox' ? 0 : 1))[0];
          const txt = norm(a.textContent).toLowerCase();
          if (ctl && !others.some((o) => txt.includes(o))) {
            if (markAs) mark(ctl, markAs);
            document.querySelectorAll('[data-probe-field]').forEach((x) => x.removeAttribute('data-probe-field'));
            ctl.setAttribute('data-probe-field', '1');
            return { ...point(ctl), tag: ctl.tagName, popup: !!ctl.getAttribute('aria-haspopup'), name: accName(ctl), value: fieldValue(ctl), options: ctl.tagName === 'SELECT' ? Array.from(ctl.options).map((o) => norm(o.textContent)) : null };
          }
          a = a.parentElement;
        }
      }
      return null;
    },
    /** The links of the dialog. */
    links: () => { const f = form(); return f ? Array.from(f.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')) : []; },
    formOpen: () => !!form(),
    /** The marked controls: still there, named, focusable. */
    marked() {
      return Array.from(document.querySelectorAll('[data-probe-mark]')).map((n) => ({ marks: n.getAttribute('data-probe-mark'), tag: n.tagName, name: accName(n), shown: shown(n), tabbable: n.tabIndex >= 0 && !n.disabled }));
    },
    /** Every focusable control of the dialog without a name. */
    unnamed() {
      const f = form();
      if (!f) return null;
      return Array.from(f.querySelectorAll(FOCUSABLE)).filter((n) => shown(n) && n !== f && !accName(n)).map((n) => `${n.tagName.toLowerCase()}${n.className ? '.' + String(n.className).split(/\s+/).slice(0, 2).join('.') : ''}`);
    },
    focusSheetStart() { const f = form(); if (!f) return false; f.setAttribute('tabindex', f.getAttribute('tabindex') ?? '-1'); f.focus(); return document.activeElement === f || f.contains(document.activeElement); },
    /** Focus the marked control: itself, or (a wrapper such as the kit's select, not focusable) its first focusable part. True when the focus is on it or in it. */
    focusMarked(key) {
      const n = Array.from(document.querySelectorAll('[data-probe-mark]')).find((x) => x.getAttribute('data-probe-mark').split(' ').includes(key));
      if (!n) return false;
      n.focus();
      if (!n.contains(document.activeElement)) { const inner = Array.from(n.querySelectorAll(FOCUSABLE)).find((x) => shown(x) && !x.disabled); if (inner) inner.focus(); }
      return n.contains(document.activeElement);
    },
    /** The marks of the focused element (or its nearest marked ancestor), and where the focus is. */
    focused() {
      const a = document.activeElement;
      const m = a && a.closest ? a.closest('[data-probe-mark]') : null;
      return { marks: m ? m.getAttribute('data-probe-mark') : '', inForm: !!(form() && form().contains(a)), tag: a ? a.tagName : '' };
    },
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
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
  Object.assign(env, { PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data', 'chromium-cache') });
  const args = process.getuid?.() === 0 ? ['--no-sandbox', '.', '--mute-audio', '--disable-gpu'] : ['.', '--mute-audio', '--disable-gpu'];
  const app = await electron.launch({ executablePath: ELECTRON, args, cwd: REPO, env, timeout: 90_000 });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await page.waitForTimeout(1_200);
  const on = await page.evaluate(async () => {
    try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx-community.study', true); return true; } catch (e) { return String(e); }
  });
  if (on !== true) throw new Error(`Study could not be turned on: ${on}`);
  await waitStudy(page);
  await page.evaluate(installPageHelpers);
  const r = await page.evaluate(installProbeModel, { good: GOOD_REPLY, bad: BAD_REPLY, marker: MARKER });
  if (r !== 'ok') throw new Error(`scripted model not registered: ${r}`);
  return { app, page };
}
/** Study has finished starting once its last registration (the chat tools) is in. */
const waitStudy = (page) => page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 }).then(() => page.waitForTimeout(600));

function makeSession({ dir, workspace }) {
  const S = {
    dir, workspace, app: null, page: null,
    async open() { const a = await launch(dir, workspace); S.app = a.app; S.page = a.page; },
    async close() { try { await S.app?.close(); } catch { /* gone */ } S.app = null; S.page = null; },
    async relaunch() { await S.close(); await S.open(); },
    cmd: (id, ...args) => S.page.evaluate(async ({ id, args }) => {
      const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
      try { const r = await svc.executeCommand(id, ...args); return { ok: true, r: r === undefined ? null : (typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r) }; } catch (e) { return { ok: false, e: String((e && e.message) || e) }; }
    }, { id, args }),
    hasCommand: (id) => S.page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id),
    run: (id, ...args) => { void S.page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); },
    shot: async (name) => { try { const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    seen: (scope = 'form') => S.page.evaluate((scope) => window.__ap.seen(scope), scope),
    text: (scope) => S.page.evaluate((scope) => window.__ap.text(scope), scope),
    find: (scope, re, sel) => S.page.evaluate(({ scope, source, flags, sel }) => window.__ap.find(scope, source, flags, sel), { scope, source: re.source, flags: re.flags, sel }),
    control: (re, not = null, markAs = '') => S.page.evaluate(({ source, flags, notSource, markAs }) => window.__ap.control(source, flags, notSource, markAs), { source: re.source, flags: re.flags, notSource: not ? not.source : null, markAs }),
    rowControl: (words, others, markAs = '') => S.page.evaluate(({ words, others, markAs }) => window.__ap.rowControl(words, others, markAs), { words, others, markAs }),
    formOpen: () => S.page.evaluate(() => window.__ap.formOpen()),
    calls: () => S.page.evaluate(() => (window.__probeModel?.calls || []).slice()),
    setMode: (mode) => S.page.evaluate((mode) => { window.__probeModel.mode = mode; }, mode),
    async press(scope, re, sel) {
      const hit = (await S.find(scope, re, sel)).find((h) => !h.disabled);
      if (!hit) return null;
      await S.page.mouse.click(hit.x, hit.y);
      return hit;
    },
    click: (pt, opts) => S.page.mouse.click(pt.x, pt.y, opts),
    answerSystemDialog: (paths) => S.app.evaluate(({ dialog }, paths) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths }); dialog.showOpenDialogSync = () => paths; }, paths),
  };
  return S;
}

// ── Steps a person takes ─────────────────────────────────────────────────────
const MENU_ITEMS = '[role="menuitem"], [role="menuitemradio"], [role="option"], .parallx-quickpick-row';
/** Point `ctl` (from S.control) at `abs`: type it, pick the option named like `option`, or answer the system dialog with `dialogPaths`. */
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
    // A menu with a Browse / Choose entry goes to the system dialog.
    const browse = await S.press('body', /browse|choose|other|folder…|file…|\.\.\.|…/i, MENU_ITEMS);
    if (browse) { await sleep(600); return `menu: ${browse.name}`; }
    await S.page.keyboard.press('Escape');
    return `not offered: ${items.map((i) => i.name).slice(0, 12).join(' / ')}`;
  }
  return 'clicked (system dialog)';
}
const NEXT = /^(next|continue)\b/i;
/** Find a control; when the sheet has another step, press Next / Continue (at most twice) and look again. */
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
async function openNewSubject(S) {
  if (!(await S.hasCommand('study.newSubject'))) throw new Error('there is no command study.newSubject');
  S.run('study.newSubject');
  must(await until(() => S.formOpen(), 8000), 'the New Subject sheet after study.newSubject');
  await sleep(500);
}
const SYLLABUS = /syllabus/i;
const MATERIALS = /material|folder/i;
async function chooseSyllabus(S) {
  const ctl = await S.control(SYLLABUS, null, 'syllabus');
  if (!ctl) return { ok: false, why: 'no control named Syllabus in the sheet' };
  const how = await pointAt(S, ctl, path.join(S.workspace, 'Exam 7', SYLLABUS_FILE), new RegExp(esc(noExt(SYLLABUS_FILE)), 'i'), [path.join(S.workspace, 'Exam 7', SYLLABUS_FILE)]);
  return { ok: !/^not offered/.test(how), how, ctl };
}
const syllabusCalls = async (S) => (await S.calls()).filter((c) => c.kind === 'syllabus');
/** The sheet's words once the papers are shown (the first paper's and the last's), or null. */
const papersShown = async (S, ms) => until(async () => { const t = await S.seen('form'); return [PAPERS[0], PAPERS[PAPERS.length - 1]].every((p) => labelIn(t, p)) ? t : null; }, ms, 200);
/** How a paper is named in `text`: its name when shown, else its title. */
function labelIn(text, p) {
  const t = text.toLowerCase();
  if (t.includes(p.name.toLowerCase())) return p.name;
  if (t.includes(p.title.toLowerCase())) return p.title;
  return null;
}
/** Each paper's words in the sheet: from each place its label is to the next label of any paper. */
function segmentsOf(text) {
  const t = text.toLowerCase();
  const hits = [];
  for (const p of PAPERS) {
    const label = labelIn(text, p);
    if (!label) continue;
    let i = -1;
    while ((i = t.indexOf(label.toLowerCase(), i + 1)) >= 0) hits.push({ p: p.name, at: i });
  }
  hits.sort((a, b) => a.at - b.at);
  const out = Object.fromEntries(PAPERS.map((p) => [p.name, []]));
  hits.forEach((h, k) => out[h.p].push(text.slice(h.at, k + 1 < hits.length ? hits[k + 1].at : text.length)));
  return out;
}
const ALL_FILES = [...Object.values(PLACED).flatMap((k) => Object.values(k)), ...WHOLE.map((w) => w.file), ASSIGN.file, LEAVE];
/** The kind word shown for `rel` in `text`: on its line, else the nearest before it; file names aside. */
function kindShown(text, rel) {
  const lower = text.toLowerCase();
  const names = ALL_FILES.flatMap((f) => [path.basename(f), noExt(path.basename(f))]).sort((a, b) => b.length - a.length);
  const strip = (s) => { let x = s.toLowerCase(); for (const n of names) x = x.split(n.toLowerCase()).join(' '); return x; };
  const want = noExt(path.basename(rel)).toLowerCase();
  const at = lower.indexOf(want);
  if (at < 0) return null;
  const lineStart = text.lastIndexOf('\n', at) + 1;
  const lineEnd = text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at);
  const line = strip(text.slice(lineStart, lineEnd));
  const onLine = line.match(ALL_KIND_WORDS);
  if (onLine) return onLine.join(' ');
  const before = strip(text.slice(0, lineStart)).match(ALL_KIND_WORDS);
  return before ? before[before.length - 1] : '';
}
async function pressCreate(S) {
  for (let step = 0; step < 4; step++) {
    if (!(await S.formOpen())) return true;
    const create = (await S.find('form', /^create( subject)?\b/i, 'button')).find((h) => !h.disabled) || (await S.find('form', NEXT, 'button')).find((h) => !h.disabled);
    if (!create) return false;
    await S.click(create);
    await until(async () => !(await S.formOpen()), 8000);
    await sleep(400);
  }
  return !(await S.formOpen());
}
const sidebarShown = (S) => S.page.evaluate(() => { const sb = window.__ap.scopeEl('sidebar'); return !!sb && window.__ap.shown(sb) && /(^|\n)\s*Subjects\b/.test(sb.innerText); });
async function showStudySidebar(S) {
  if (await sidebarShown(S)) return true;
  await S.press('body', /^Study$/, '.activity-bar-item');
  return !!(await until(() => sidebarShown(S), 5000));
}
async function subjectsText(S) {
  const lines = (await S.text('sidebar')).split('\n').map(norm).filter(Boolean);
  const i = lines.findIndex((l) => /^Subjects\b/i.test(l));
  if (i < 0) return null;
  const j = lines.findIndex((l, k) => k > i && /^(Materials|Review|Sessions|Question banks|Plans)\b/i.test(l));
  return lines.slice(i + 1, j < 0 ? undefined : j).join('\n');
}
/** The subject's rows under Subjects, opened once when folded. */
async function subjectUnitsText(S, name) {
  await showStudySidebar(S);
  let t = (await subjectsText(S)) || '';
  if (PAPERS.every((p) => fold(t).includes(fold(p.authors)))) return t;
  const hit = (await S.find('sidebar', new RegExp(`^${esc(name)}\\b`), '*')).sort((a, b) => a.y - b.y)[0];
  if (hit) { await S.click(hit); await sleep(800); t = (await subjectsText(S)) || ''; }
  return t;
}
const setStudy = (S, on) => S.page.evaluate(async (on) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx-community.study', on); return true; } catch (e) { return String(e); } }, on);
function subjectOf(ws, name) {
  const page = pagesTitled(ws, name)[0] || null;
  const under = page ? databases(ws, page.id) : [];
  const named = (re) => under.find((d) => re.test(norm(d.title))) || null;
  return { page, under, units: named(/^units$/i), questions: named(/^questions$/i), log: named(/^work log$/i), notes: named(/notes/i) };
}

// ── The phases ───────────────────────────────────────────────────────────────
const PHASES = [];
const phase = (n, title, checks, fn) => PHASES.push({ n, title, checks, fn });

phase(1, 'From the syllabus to the subject', {
  A1: 'New Subject has a control named Syllabus that takes a file of the workspace',
  A2: 'choosing the syllabus sends its text to the model',
  A3: 'the name field shows the subject\'s name from the model\'s reading, and can be edited',
  A4: 'the papers are shown grouped by section, every section and paper in the syllabus\'s order, before anything is made',
  A5: 'each paper with a link in the syllabus shows that link',
  B1: 'given two folders, each paper shows its Guide, Recipes and Source file, under its own name and kind, and no other paper\'s',
  B2: 'the whole exam shows its Problems Workbook, Cookbooks, Flashcards and three Practice exams, each under its kind',
  B3: 'the files it could not place are listed, each with a control to assign it',
  B4: 'a file assigned to a paper is shown with that paper',
  E1: 'Tab from the sheet\'s start reaches the name field, the syllabus and materials controls, each unplaced file\'s control and Create',
  E2: 'every control of the sheet has a name a screen reader reads',
  C1: 'Create makes a page with the edited name, and under it Units, a Notes database, Questions and Work Log',
  C2: 'Units has one row per paper, in the syllabus\'s order',
  C3: 'each unit\'s Section is its section and its Source is the syllabus\'s link (empty where there is none)',
  C4: 'each unit\'s Material holds its placed files and only those; the assigned file is with its paper; the left-out file is nowhere',
  C5: 'the Notes database has one page per paper titled with its name, in order',
  C6: 'the whole-exam files are kept with the subject, shown by name where he can see them',
  C7: 'Questions and Work Log have the columns they have today',
  C8: 'Study\'s sidebar lists the subject with its seven units',
  D2: 'Study off: the page and its databases stay as they are and still open; on again, the subject is back',
  C9: 'after the app is closed and opened, the subject, its units and its whole-exam files are still there',
}, async (S, c) => {
  const ws = S.workspace;
  await openNewSubject(S);
  // A. The syllabus.
  const before = counts(ws);
  const chosen = await findOrAdvance(S, async () => ((await S.control(SYLLABUS)) ? chooseSyllabus(S) : null));
  c('A1', !!chosen && chosen.ok, chosen ? { how: chosen.how, control: chosen.ctl && { tag: chosen.ctl.tag, label: chosen.ctl.label } } : { sheet: norm(await S.seen('form')).slice(0, 300) });
  if (!chosen || !chosen.ok) { await S.shot('A-no-syllabus-control'); return; }
  const called = await until(async () => (await syllabusCalls(S)).length > 0, 20_000);
  c('A2', !!called, { calls: await S.calls() });
  const shownText = await papersShown(S, 20_000);
  await S.shot('A-syllabus-read');
  const nameField = await S.control(/^(subject )?name\b/i, SYLLABUS, 'name');
  c('A3', !!nameField && nameField.value === SUBJECT_FROM_SYLLABUS && !nameField.disabled && (nameField.tag === 'INPUT' || nameField.tag === 'TEXTAREA'), nameField ? { value: nameField.value, tag: nameField.tag, disabled: nameField.disabled } : 'no Name field');
  const text = shownText || (await S.seen('form'));
  const lower = text.toLowerCase();
  const secAt = SECTIONS.map((s) => lower.indexOf(s.toLowerCase()));
  const orderBad = [];
  if (secAt.some((x) => x < 0)) orderBad.push(`sections missing: ${SECTIONS.filter((s, i) => secAt[i] < 0).join(', ')}`);
  if (!secAt.every((x, i) => i === 0 || x > secAt[i - 1])) orderBad.push(`sections out of order: ${secAt}`);
  let last = -1;
  for (const p of PAPERS) {
    const label = labelIn(text, p);
    const at = label ? lower.indexOf(label.toLowerCase(), secAt[p.section]) : -1;
    const end = p.section + 1 < SECTIONS.length ? secAt[p.section + 1] : Infinity;
    if (at < 0) orderBad.push(`${p.name}: not shown`);
    else if (at < secAt[p.section] || at > end) orderBad.push(`${p.name}: not under ${SECTIONS[p.section]}`);
    else if (at < last) orderBad.push(`${p.name}: out of order`);
    if (at >= 0) last = at;
  }
  const madeEarly = counts(ws);
  c('A4', !!shownText && orderBad.length === 0 && madeEarly.pages === before.pages && madeEarly.databases === before.databases, { problems: orderBad, before, now: madeEarly, sheet: shownText ? undefined : norm(text).slice(0, 300) });
  const hrefs = await S.page.evaluate(() => window.__ap.links());
  const linkBad = PAPERS.filter((p) => p.link && !hrefs.includes(p.link) && !text.includes(p.link)).map((p) => p.name);
  c('A5', !!shownText && linkBad.length === 0, { missing: linkBad, links: hrefs });
  if (!shownText) return;

  // B. The materials: two folders.
  const absRF = path.join(ws, RF); const absSP = path.join(ws, SP);
  const mat = must(await findOrAdvance(S, () => S.control(MATERIALS, SYLLABUS, 'materials')), 'a control named Material or Folder in the sheet');
  const how1 = await pointAt(S, mat, absRF, new RegExp(`${esc(RF)}$|^Rising Fellow$`, 'i'), [absRF, absSP]);
  await sleep(1500);
  let how2 = 'one dialog gave both';
  const sourceShown = async () => holdsFile(await S.seen('form'), PLACED['Mack (1994)'].Source);
  if (!(await sourceShown())) {
    const more = (await S.find('form', /\b(add|another|more)\b.*\b(folder|material)s?|\b(folder|material)s?\b.*\b(add|another|more)\b/i, 'button')).find((h) => !h.disabled);
    if (more) {
      await S.answerSystemDialog([absSP]);
      await S.click(more); await sleep(700);
      const menu = await S.find('body', new RegExp(`${esc(SP)}$|^Source Papers$`, 'i'), MENU_ITEMS);
      if (menu.length) { await S.click(menu[0]); how2 = `add: ${more.name} → ${menu[0].name}`; } else {
        const empty = await S.page.evaluate(() => Array.from(document.querySelectorAll('[data-probe-field]')).length);
        const second = await S.control(MATERIALS, SYLLABUS, 'materials2');
        how2 = second && empty ? `add: ${more.name} → ${await pointAt(S, second, absSP, new RegExp(`${esc(SP)}$|^Source Papers$`, 'i'), [absSP])}` : `add: ${more.name} (system dialog)`;
      }
    } else {
      how2 = `no second folder control; the same control again: ${await pointAt(S, await S.control(MATERIALS, SYLLABUS, 'materials'), absSP, new RegExp(`${esc(SP)}$|^Source Papers$`, 'i'), [absSP])}`;
    }
  }
  await until(sourceShown, 8000, 200);
  await sleep(600);
  const mText = await S.seen('form');
  await S.shot('B-materials-placed');
  console.log(`   materials: ${how1}; ${how2}`);
  const segs = segmentsOf(mText);
  const placedBad = [];
  for (const [paper, kinds] of Object.entries(PLACED)) {
    for (const [kind, rel] of Object.entries(kinds)) {
      const mine = segs[paper].find((s) => holdsFile(s, rel));
      if (!mine) { placedBad.push(`${paper}: ${path.basename(rel)} not shown with it`); continue; }
      const k = kindShown(mine, rel);
      if (!KIND_RE[kind].test(k || '')) placedBad.push(`${paper}: ${path.basename(rel)} shown as "${k}", not ${kind}`);
      for (const [other, os] of Object.entries(segs)) if (other !== paper && os.some((s) => holdsFile(s, rel))) placedBad.push(`${path.basename(rel)} also shown with ${other}`);
    }
  }
  c('B1', placedBad.length === 0, placedBad.length ? placedBad : undefined);
  const wholeBad = WHOLE.map((w) => { if (!holdsFile(mText, w.file)) return `${path.basename(w.file)} not shown`; const k = kindShown(mText, w.file); return w.re.test(k || '') ? null : `${path.basename(w.file)} shown as "${k}", not ${w.kind}`; }).filter(Boolean);
  c('B2', wholeBad.length === 0, wholeBad.length ? wholeBad : undefined);
  const unplaced = [ASSIGN.file, LEAVE].map((f) => noExt(path.basename(f)));
  const aCtl = holdsFile(mText, ASSIGN.file) ? await S.rowControl(unplaced[0], [unplaced[1], ...PAPERS.map((p) => p.name)], 'assign-era') : null;
  const lCtl = holdsFile(mText, LEAVE) ? await S.rowControl(unplaced[1], [unplaced[0], ...PAPERS.map((p) => p.name)], 'assign-welcome') : null;
  c('B3', !!aCtl && !!lCtl, { era: holdsFile(mText, ASSIGN.file) ? (aCtl ? aCtl.name || aCtl.tag : 'shown, no control on its row') : 'not shown', welcome: holdsFile(mText, LEAVE) ? (lCtl ? lCtl.name || lCtl.tag : 'shown, no control on its row') : 'not shown' });

  // E. Keyboard and names, on the sheet as it is now.
  const createBtn = await S.control(/^create( subject)?$/i, null, 'create');
  const marks = await S.page.evaluate(() => window.__ap.marked());
  await S.page.evaluate(() => window.__ap.focusSheetStart());
  const reached = new Set();
  for (let i = 0; i < 160; i++) {
    await S.page.keyboard.press('Tab');
    const f = await S.page.evaluate(() => window.__ap.focused());
    for (const m of f.marks.split(' ').filter(Boolean)) reached.add(m);
    if (!f.inForm) break;
  }
  const wantReach = ['name', 'syllabus', 'materials', 'assign-era', 'assign-welcome', 'create'];
  c('E1', wantReach.every((m) => reached.has(m)) && !!createBtn, { notReached: wantReach.filter((m) => !reached.has(m)), marked: marks.map((m) => m.marks) });
  const unnamed = await S.page.evaluate(() => window.__ap.unnamed());
  const namelessNew = marks.filter((m) => !m.name).map((m) => m.marks);
  c('E2', Array.isArray(unnamed) && unnamed.length === 0 && namelessNew.length === 0 && marks.length >= 5, { unnamed, namelessNew, marked: marks.length });

  // Assign the left-over source to Brehm; leave the welcome letter out.
  let assigned = 'no control';
  if (aCtl) {
    const ctl = must(await S.rowControl(unplaced[0], [unplaced[1], ...PAPERS.map((p) => p.name)]), 'the control on the unplaced file\'s row');
    if (ctl.tag === 'SELECT') {
      const label = (ctl.options || []).find((o) => /brehm/i.test(o));
      if (label) { await S.page.selectOption('[data-probe-field]', { label }); assigned = `selected ${label}`; } else assigned = `not offered: ${ctl.options}`;
    } else {
      await S.click(ctl); await sleep(600);
      const hit = (await S.press('body', /brehm/i, MENU_ITEMS)) || (await S.press('form', /brehm/i, '[role="radio"], [role="option"], input[type="radio"], label, button'));
      assigned = hit ? `picked ${hit.name}` : 'Brehm not offered';
      if (!hit) await S.page.keyboard.press('Escape');
    }
    await sleep(800);
  }
  const aText = await S.seen('form');
  const brehmSeg = segmentsOf(aText)[ASSIGN.to];
  const nowCtl = aCtl ? await S.rowControl(unplaced[0], [unplaced[1]]) : null;
  c('B4', brehmSeg.some((s) => holdsFile(s, ASSIGN.file)) || (!!nowCtl && /brehm/i.test(nowCtl.value || '')), { assigned, rowShows: nowCtl ? nowCtl.value : null });
  await S.shot('B-assigned');

  // The name, edited by keys; then Create.
  if (nameField) {
    const nf = await S.control(/^(subject )?name\b/i, SYLLABUS);
    await S.click(nf); await S.page.keyboard.press('Control+A'); await S.page.keyboard.type(SUBJECT);
  }
  const closed = await pressCreate(S);
  const s = await until(() => { const x = subjectOf(ws, SUBJECT); return x.page && x.units && x.log && rowsOf(ws, x.units.id).length >= PAPERS.length ? x : null; }, 20_000, 200) || subjectOf(ws, SUBJECT);
  await sleep(1200);
  await S.shot('C-after-create');
  c('C1', closed && !!s.page && !!s.units && !!s.notes && !!s.questions && !!s.log, { sheetClosed: closed, page: !!s.page, under: s.under.map((d) => d.title), pagesNamedFromSyllabus: pagesTitled(ws, SUBJECT_FROM_SYLLABUS).length });
  if (!s.page || !s.units) return;
  const units = rowsOf(ws, s.units.id);
  const inOrder = [...units].sort((a, b) => (Number(a.values.Order) || 0) - (Number(b.values.Order) || 0) || a.sort - b.sort);
  const unitOf = (p) => units.find((r) => isPaper(r.title, p));
  c('C2', units.length === PAPERS.length && PAPERS.every((p, i) => isPaper(units[i].title, p) && isPaper(inOrder[i].title, p)), { units: units.map((r) => [r.title, r.values.Order]) });
  const ucols = columns(ws, s.units.id);
  const secCol = col(ucols, 'Section'); const srcCol = col(ucols, 'Source', 'Link', 'Source Link');
  const secBad = PAPERS.map((p) => { const r = unitOf(p); if (!r) return `${p.name}: no unit`; const sec = cellWords(secCol ? r.values[secCol.name] : null); const src = cellWords(srcCol ? r.values[srcCol.name] : null); const b = []; if (!fold(sec).includes(fold(SECTIONS[p.section]))) b.push(`Section "${sec}"`); if (p.link ? !src.includes(p.link) : /https?:/.test(src)) b.push(`Source "${src}"`); return b.length ? `${p.name}: ${b.join(', ')}` : null; }).filter(Boolean);
  c('C3', !!secCol && !!srcCol && secBad.length === 0, { columns: ucols.map((x) => `${x.name}:${x.type}`), problems: secBad });
  const matCol = col(ucols, 'Material');
  const matBad = [];
  for (const p of PAPERS) {
    const r = unitOf(p);
    if (!r) { matBad.push(`${p.name}: no unit`); continue; }
    const words = materialWords(matCol ? r.values[matCol.name] : null);
    const mine = [...Object.values(PLACED[p.name]), ...(p.name === ASSIGN.to ? [ASSIGN.file] : [])];
    for (const f of mine) if (!holdsFile(words, f)) matBad.push(`${p.name} lacks ${path.basename(f)}`);
    for (const f of ALL_FILES) if (!mine.includes(f) && holdsFile(words, f)) matBad.push(`${p.name} holds ${path.basename(f)}`);
  }
  c('C4', !!matCol && matBad.length === 0, matBad);
  const notes = s.notes ? rowsOf(ws, s.notes.id) : [];
  c('C5', notes.length === PAPERS.length && PAPERS.every((p, i) => isPaper(notes[i].title, p)), { notes: s.notes ? s.notes.title : null, pages: notes.map((r) => r.title) });
  // Where he can see the whole-exam files: the subject's page, Study's sidebar, the databases under the page.
  const visibleWords = async () => {
    const parts = [];
    await S.cmd('canvas.openPage', s.page.id); await sleep(1500);
    parts.push(await S.text('editor'));
    parts.push((await subjectUnitsText(S, SUBJECT)) || '');
    for (const d of databases(ws, s.page.id)) { await S.cmd('canvas.openPage', d.id); await sleep(1000); parts.push(await S.text('editor')); }
    await S.cmd('canvas.openPage', s.page.id); await sleep(800);
    return parts.join('\n');
  };
  const vw = await visibleWords();
  await S.shot('C-subject-page');
  const wholeMissing = WHOLE.filter((w) => !holdsFile(vw, w.file)).map((w) => path.basename(w.file));
  c('C6', wholeMissing.length === 0 && !holdsFile(vw, LEAVE), { missing: wholeMissing, leftOutShown: holdsFile(vw, LEAVE) });
  const qc = s.questions ? columns(ws, s.questions.id).map((x) => x.name) : []; const lc = columns(ws, s.log.id).map((x) => x.name);
  const qWant = ['Answer', 'Unit', 'Kind', 'Source', 'Attempts', 'Correct', 'Last Result', 'Last Answered']; const lWant = ['Date', 'Minutes', 'Unit', 'Tool', 'Kind', 'Items', 'Right', 'Confirmed', 'Origin'];
  c('C7', !!s.questions && qWant.every((n) => qc.includes(n)) && lWant.every((n) => lc.includes(n)), { questions: qc, log: lc });
  const sb = (await subjectUnitsText(S, SUBJECT)) || '';
  await S.shot('C-sidebar');
  c('C8', sb.includes(SUBJECT) && PAPERS.every((p) => fold(sb).includes(fold(p.authors))), norm(sb).slice(0, 400) || 'no Subjects section');

  // D. Study off and on.
  const ids = [s.page.id, s.units.id, s.notes?.id, s.questions?.id, s.log.id];
  const fp = fingerprint(ws, ids);
  must((await setStudy(S, false)) === true, 'Study turned off');
  await sleep(2500);
  const offSame = fingerprint(ws, ids) === fp; const gone = !(await S.hasCommand('study.newSubject'));
  await S.cmd('canvas.openPage', s.units.id); await sleep(1500);
  const offTable = await S.text('editor');
  const offRows = PAPERS.every((p) => fold(offTable).includes(fold(p.authors)));
  await S.shot('D-study-off-units');
  must((await setStudy(S, true)) === true, 'Study turned on again');
  await waitStudy(S.page);
  const back = await until(async () => { await showStudySidebar(S); const t = await subjectsText(S); return t && t.includes(SUBJECT) ? t : null; }, 10_000);
  c('D2', offSame && gone && offRows && !!back && fingerprint(ws, ids) === fp, { unchangedOff: offSame, commandsGone: gone, unitsOpenOff: offRows, backInSidebar: !!back, unchangedOn: fingerprint(ws, ids) === fp });

  // Closed and opened.
  await S.relaunch();
  const sb2 = (await subjectUnitsText(S, SUBJECT)) || '';
  const vw2 = await visibleWords();
  c('C9', sb2.includes(SUBJECT) && rowsOf(ws, s.units.id).length === PAPERS.length && WHOLE.every((w) => holdsFile(vw2, w.file)), { sidebar: sb2.includes(SUBJECT), units: rowsOf(ws, s.units.id).length, wholeMissing: WHOLE.filter((w) => !holdsFile(vw2, w.file)).map((w) => path.basename(w.file)) });
});

phase(2, 'A reply that cannot be used, Try Again, and Escape', {
  A6: 'a reply that cannot be used: a plain sentence and a Try Again button, and nothing is made',
  A7: 'Try Again reads the syllabus again and shows its papers',
  E3: 'Escape, with the focus in the syllabus control, closes the sheet and makes nothing',
}, async (S, c) => {
  const ws = S.workspace;
  await S.setMode('bad');
  await openNewSubject(S);
  const before = counts(ws);
  const sheetBefore = await S.seen('form');
  const chosen = await findOrAdvance(S, async () => ((await S.control(SYLLABUS)) ? chooseSyllabus(S) : null));
  must(chosen && chosen.ok, 'a control named Syllabus that takes the file');
  const called = await until(async () => (await syllabusCalls(S)).length > 0, 20_000);
  const retry = await until(async () => (await S.find('form', /^try again$/i, 'button')).find((h) => !h.disabled), 15_000);
  await sleep(500);
  const after = await S.seen('form');
  const oldLines = new Set(sheetBefore.split('\n'));
  const sentence = after.split('\n').filter((l) => !oldLines.has(l) && /[a-z]{3,}.*[.!?]$/i.test(l) && l.split(' ').length >= 4).find((l) => !/[{}]|json|error:|undefined|\bat\s+\S+\s*\(/i.test(l));
  const made = counts(ws);
  await S.shot('A-reply-unusable');
  c('A6', !!called && !!retry && !!sentence && made.pages === before.pages && made.databases === before.databases && !after.includes(BAD_REPLY), { modelCalled: !!called, tryAgain: !!retry, sentence: sentence || null, rawReplyShown: after.includes(BAD_REPLY), before, now: made });
  if (!retry) return;
  await S.setMode('good');
  const n0 = (await syllabusCalls(S)).length;
  await S.click(retry);
  const again = await until(async () => (await syllabusCalls(S)).length > n0, 20_000);
  const shown = await papersShown(S, 20_000);
  const nameField = await S.control(/^(subject )?name\b/i, SYLLABUS);
  c('A7', !!again && !!shown && !!nameField && nameField.value === SUBJECT_FROM_SYLLABUS, { calledAgain: !!again, papersShown: !!shown, name: nameField ? nameField.value : null });
  const focused = await S.page.evaluate(() => window.__ap.focusMarked('syllabus')) || (await (async () => { await S.control(SYLLABUS, null, 'syllabus-2'); return S.page.evaluate(() => window.__ap.focusMarked('syllabus-2')); })());
  await S.page.keyboard.press('Escape');
  const gone = await until(async () => !(await S.formOpen()), 3000);
  await sleep(800);
  const end = counts(ws);
  c('E3', !!focused && !!gone && end.pages === before.pages && end.databases === before.databases, { focusedSyllabus: !!focused, closed: !!gone, before, now: end });
});

phase(3, 'No syllabus, as today', {
  D1: 'with no syllabus, a name and a sources folder still make a subject with one unit per file, in name order',
}, async (S, c) => {
  const ws = S.workspace;
  await openNewSubject(S);
  const nameField = must(await S.control(/^(subject )?name\b/i, SYLLABUS), 'the Name field');
  await S.click(nameField); await S.page.keyboard.press('Control+A'); await S.page.keyboard.type('GLMs');
  const folder = must(await S.control(/sources?\b|folder|material/i, SYLLABUS), 'a sources folder control');
  const how = await pointAt(S, folder, path.join(ws, FLAT), new RegExp(`^${esc(FLAT)}$`, 'i'), [path.join(ws, FLAT)]);
  await sleep(800);
  const closed = await pressCreate(S);
  const s = await until(() => { const x = subjectOf(ws, 'GLMs'); return x.page && x.units && x.log && rowsOf(ws, x.units.id).length >= FLAT_UNITS.length ? x : null; }, 15_000, 200) || subjectOf(ws, 'GLMs');
  const units = s.units ? rowsOf(ws, s.units.id).map((r) => r.title) : [];
  await S.shot('D-no-syllabus');
  c('D1', closed && JSON.stringify(units) === JSON.stringify(FLAT_UNITS) && (await syllabusCalls(S)).length === 0, { how, closed, units, syllabusCalls: (await syllabusCalls(S)).length });
});

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const fixtures = await makeFixtures();
  const t0 = Date.now();
  for (const p of PHASES) {
    if (ONLY && !ONLY.has(p.n)) continue;
    console.log(`\n── ${p.n}. ${p.title}`);
    const tp = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, p.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = '';
    try {
      S = makeSession(await newRoot(`phase-${p.n}`, fixtures));
      await S.open();
      await p.fn(S, c);
    } catch (err) {
      stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
      if (S && S.page) await S.shot(`${p.n}-stopped`);
    } finally {
      if (S) await S.close();
    }
    for (const id of Object.keys(p.checks)) if (!done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
    console.log(`   (${Math.round((Date.now() - tp) / 1000)} s)`);
  }
  record('D3', 'no page errors in any phase', pageErrors.length === 0, pageErrors.length ? [...new Set(pageErrors)].slice(0, 5) : undefined);
  const failed = results.filter((r) => !r.ok);
  console.log(`\n[probe] page errors: ${pageErrors.length}`);
  for (const e of [...new Set(pageErrors)].slice(0, 8)) console.log(`   ${e}`);
  console.log(`[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((r) => r.id).join(' ')})` : ''}`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
