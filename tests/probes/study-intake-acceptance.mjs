// @acceptance: Study brings a subject's whole-exam files into the tools that are on: Worksheets imports the problems workbook and the cookbook, Flashcards the cards PDF, each through a contribution point the tool registers
// Written from the request (piece 2 of the Study core, the owner's words
// 2026-12-01) before the build, by a verifier that did not build it, and seen
// to fail on the app as it was (dd5beadb). The builder does not edit this
// file: a check that is wrong is reported, not changed.
//
// The request: "Study connects the materials in Explorer, the notes in
// Canvas, the problems in Worksheets, the word problems in canvas databases,
// and the flashcards." "If the user then shows us the link to the master
// cookbook then we can upload the questions, etc, same thing with the master
// problem file with all problems, we can upload that too." "The idea is to
// frontload a lot of the set-up work." Piece 2, as agreed: "the materials
// brought into the tools, by paper, through a contribution point each tool
// registers (Worksheets: the Problems Workbook and the Cookbook through its
// existing import; Flashcards: the cards PDF through its existing import). A
// tool that is off adds nothing."
//
// What a person must be able to do when the piece is done:
//
//   A  A subject made from the syllabus with its materials (piece 1, made
//      here through New Subject exactly as he would) shows its whole-exam
//      files, each by name, in Study's own view of the subject (the tab or
//      place its row in Study's sidebar opens).
//   B  Next to a file, Study offers what the tools that are on offer for that
//      kind of file: Worksheets' import next to the .xlsx problems workbook
//      and the .xlsx cookbook, Flashcards' import next to the flashcards PDF.
//   C  Choosing Worksheets' action opens Worksheets' own import (Import
//      Workbook) with that workbook already read: its name and what Worksheets
//      found in it (or Worksheets' own message about it). Choosing Flashcards'
//      action opens Flashcards' own import (Deck File) with that PDF already
//      loaded: its name and its pages (or Flashcards' own message).
//   D  A tool that is off adds nothing, seen in the app without a restart:
//      Worksheets off, its actions go and Flashcards' stay; on, they come
//      back; the same for Flashcards. Study off: nothing of Study shows, and
//      Worksheets' and Flashcards' imports still work on their own; on again,
//      the files and both tools' actions are back. And in the code: the core
//      (src/, Worksheets' own folder aside) gains a registry for these
//      actions, and none of the core's new code names Worksheets, Flashcards
//      or Study.
//   E  Each action is reached by Tab, has a name a screen reader reads, and
//      Enter on it does what a click does.
//   F  The files and their actions are still there after the app is closed
//      and opened; no page errors.
//
// How it runs. One app, profile and workspace (a copy of the fixtures below),
// closed and opened once. Study, Worksheets and Flashcards are turned on
// through IToolEnablementService (ids parallx-community.study,
// parallx.worksheet, parallx-community.flashcards). A scripted model stands in
// for the owner's to read the syllabus (the one request whose text holds the
// fixture's marker line gets the JSON reply below; any other "Understood.").
// It proves the plumbing, never a real model's reading. The mouse and the keys
// are real. The workbook and the cookbook are real .xlsx files (one Item and
// one Answer sheet) and the flashcards PDF a real two-page PDF with text, so
// the tools' imports can read them.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-intake-acceptance.mjs [outDir]
//
// Where a result is read from. Study's view is the visible part of the editor
// drawn by Study (elements whose class starts "st-", Study's own prefix).
// Worksheets' import is the visible Worksheets pane (.ws-pane) whose words
// hold "Import Workbook"; Flashcards' import the visible Flashcards view
// (.fc-view) whose words hold "Deck File". The registry in the code is read
// from git: what src/ gained since the commit before this file was added.
//
// How the request is read where it leaves room (told to the builder):
//   - a file is shown "by name" when its name, with or without its extension,
//     is in the words of Study's view
//   - a file's row is the largest part of Study's view around its name that
//     names no other file; an action "next to" the file is a button or link
//     on that row, or an item of a menu that a button on that row opens
//   - an action's name is its aria-label, words and title, the file's own
//     name taken out. Worksheets' import: holds "Import" (or "Bring in") and
//     Worksheets, Problem Bank, Problems or Practice items, and not
//     Flashcards. Flashcards' import: holds "Import" (or "Bring in") and
//     Flashcards, Cards or Deck, and not Worksheets or Problem Bank
//   - "without a restart": within 8 seconds of the tool being turned off or on,
//     with Study's view of the subject opened again from its sidebar row
//
// Retired with piece 3 (2026-12-06, Papers on Study's record; the Retires
// list of study-papers-record-acceptance.mjs): A1, the whole exam's files in
// the subject's own view, which was the old subject page; Papers' W1 holds
// that they are named on Papers and open. B to F stay and run on what the
// subject's row in Study's sidebar opens now (Papers). The subject made by
// New Subject is waited for in Study's record (st_subjects), where it was
// waited for as a canvas page, which New Subject no longer makes.
//
// Not checked here: a real model's reading of the syllabus, a real Rising
// Fellow workbook's problems or the owner's real cards PDF (the stand-ins
// prove the files reach the tools' imports, not what the imports make of
// his files), what each import then makes (that is the tools' own, unchanged),
// the papers' own files (piece 3 on), Windows.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-intake-acceptance'));
const ELECTRON = path.join(REPO, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const PROBE_FILE = 'tests/probes/study-intake-acceptance.mjs';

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
const CHECKS = {
  B1: 'next to the .xlsx problems workbook and the .xlsx cookbook, Study offers Worksheets\' import',
  B2: 'next to the flashcards PDF, Study offers Flashcards\' import',
  C1: 'choosing Worksheets\' action next to the problems workbook opens Worksheets\' Import Workbook with that workbook read (its name and what was found, or Worksheets\' own message)',
  C2: 'choosing Flashcards\' action next to the flashcards PDF opens Flashcards\' import with that PDF loaded (its name and its pages, or Flashcards\' own message)',
  E1: 'each action is reached by Tab from the start of Study\'s view',
  E2: 'each action has a name a screen reader reads',
  E3: 'Enter on the cookbook\'s Worksheets action opens Worksheets\' import with the cookbook read (and not the workbook read before)',
  D1: 'Worksheets off: its actions leave Study\'s view without a restart, Flashcards\' stay',
  D2: 'Worksheets on again: its actions are back',
  D3: 'Flashcards off: its action leaves Study\'s view without a restart, Worksheets\' stay; on again, it is back',
  D4: 'Study off: nothing of Study shows and its commands are gone; Worksheets\' import and Flashcards still work; Study on again: the files and both tools\' actions are back',
  D5: 'in the code: the core (src/, Worksheets\' folder aside) gains a registry for these actions, and its new code names no Worksheets, Flashcards or Study',
  F1: 'after the app is closed and opened, Study\'s view still shows the files with Worksheets\' and Flashcards\' actions',
  F2: 'no page errors',
};
const results = [];
const done = new Set();
function c(id, ok, got) {
  if (done.has(id)) return;
  done.add(id);
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 700)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${CHECKS[id] ?? '(unnamed check)'}${ok && !detail ? '' : detail}`);
  results.push({ id, ok: !!ok });
}

// ── The syllabus, the reply, the materials ───────────────────────────────────
const SUBJECT_FROM_SYLLABUS = 'CAS Exam 7 (2027)';
const SECTIONS = ['Estimation of Policy Liabilities', 'Insurance Company Valuation', 'Enterprise Risk Management'];
const PAPERS = [
  { name: 'Mack (1994)', title: 'Measuring the Variability of Chain Ladder Reserve Estimates', authors: 'Mack', year: 1994, section: 0, link: 'https://www.casact.org/sites/default/files/old/pcas94_mack.pdf' },
  { name: 'Venter (1998)', title: 'Testing the Assumptions of Age-to-Age Factors', authors: 'Venter', year: 1998, section: 0, link: 'https://www.casact.org/sites/default/files/old/pcas98_venter.pdf' },
  { name: 'Clark (2003)', title: 'LDF Curve-Fitting and Stochastic Reserving: A Maximum Likelihood Approach', authors: 'Clark', year: 2003, section: 0, link: 'https://www.casact.org/sites/default/files/old/forum03ffclark.pdf' },
  { name: 'Goldfarb (2010)', title: 'P&C Insurance Company Valuation', authors: 'Goldfarb', year: 2010, section: 1, link: '' },
  { name: 'Brehm et al. (2007)', title: 'Enterprise Risk Analysis for Property and Liability Insurance Companies', authors: 'Brehm', year: 2007, section: 2, link: '' },
];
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
  name: SUBJECT_FROM_SYLLABUS, subject: SUBJECT_FROM_SYLLABUS, exam: SUBJECT_FROM_SYLLABUS,
  sections: SECTIONS.map((s, i) => ({ title: s, name: s, papers: PAPERS.filter((p) => p.section === i).map(asReply) })),
  papers: PAPERS.map((p) => ({ ...asReply(p), section: SECTIONS[p.section] })),
});
const BAD_REPLY = 'I am sorry, I could not make anything of that file.';

const RF = 'Exam 7/Rising Fellow';
const PAPER_FILES = [
  `${RF}/Study Guides/Mack 1994 Study Guide.pdf`, `${RF}/Recipes/Mack 1994 Recipe.pdf`,
  `${RF}/Study Guides/Venter Study Guide.pdf`, `${RF}/Study Guides/Clark Summary.pdf`,
  `${RF}/Study Guides/Goldfarb Study Guide.pdf`, `${RF}/Study Guides/Brehm Study Guide.pdf`,
];
const F = {
  workbook: `${RF}/Exam 7 Problems Workbook.xlsx`,
  cookbook: `${RF}/Exam 7 Cookbook.xlsx`,
  cookbookPdf: `${RF}/Exam 7 Cookbook.pdf`,
  cards: `${RF}/Exam 7 Flashcards.pdf`,
  exam1: `${RF}/Practice Exams/Practice Exam 1.pdf`,
  exam2: `${RF}/Practice Exams/Practice Exam 2.pdf`,
  exam3: `${RF}/Practice Exams/Practice Exam 3.pdf`,
};
const WHOLE = Object.values(F);
const ALL_FILES = [...PAPER_FILES, ...WHOLE];
const base = (rel) => path.basename(rel);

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
/** A real workbook: an Item sheet and its Answer sheet. */
function makeXlsx(question, answer) {
  const XLSX = createRequire(import.meta.url)('xlsx');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[question], ['Loss', 100], ['Factor', 1.25]]), 'Item 1');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[answer], ['Ultimate', { f: 'B2*B3', v: 125 }]]), 'Answer 1');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

async function makeFixtures() {
  const dir = path.join(OUT, 'fixtures');
  await fs.rm(dir, { recursive: true, force: true });
  const put = async (rel, body) => { const f = path.join(dir, rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); };
  await put(`Exam 7/${SYLLABUS_FILE}`, syllabusText());
  for (const f of PAPER_FILES) await put(f, makePdf([noExt(base(f))]));
  await put(F.workbook, makeXlsx('Mack 1994: project the ultimate loss.', 'Ultimate = Loss x Factor'));
  await put(F.cookbook, makeXlsx('Clark 2003: the LDF method by recipe.', 'Apply the growth curve'));
  await put(F.cookbookPdf, makePdf(['Exam 7 Cookbook', 'Recipes by paper']));
  await put(F.cards, makePdf(['What does Mack 1994 estimate?', 'The standard error of the chain ladder reserve.']));
  for (const f of [F.exam1, F.exam2, F.exam3]) await put(f, makePdf([noExt(base(f)), 'Question 1']));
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

// ── The workspace's database file (to know the subject was made) ─────────────
function coreAll(workspace, sql, params = []) {
  const file = path.join(workspace, '.parallx', 'data.db');
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
/** The subject in Study's record (st_subjects), where New Subject writes it since piece 3; null while it is not there. */
function subjectInRecord(ws, name) {
  const file = path.join(ws, '.parallx', 'extensions', 'study', 'data.db');
  if (!existsSync(file)) return null;
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare('SELECT id FROM st_subjects WHERE name = ?').get(name) || null; } catch { return null; } finally { d.close(); }
}

// The scripted model and the page helpers, as the piece-1 probe (study-syllabus-acceptance.mjs) has them.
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
const TOOL = { study: 'parallx-community.study', worksheets: 'parallx.worksheet', flashcards: 'parallx-community.flashcards' };
const pageErrors = [];
let shotN = 0;
const setTool = (page, id, on) => page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
const hasCmd = (page, id) => page.evaluate((id) => { try { return !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id); } catch { return false; } }, id);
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
  // The three tools on, as he would have them.
  for (const [name, id] of Object.entries(TOOL)) {
    const on = await setTool(page, id, true);
    if (on !== true) throw new Error(`${name} (${id}) could not be turned on: ${on}`);
  }
  await waitStudy(page);
  await waitTools(page);
  await page.evaluate(installPageHelpers);
  await page.evaluate(installIntakeHelpers);
  const r = await page.evaluate(installProbeModel, { good: GOOD_REPLY, bad: BAD_REPLY, marker: MARKER });
  if (r !== 'ok') throw new Error(`scripted model not registered: ${r}`);
  return { app, page };
}
/** Study has finished starting once its last registration (the chat tools) is in. */
const waitStudy = (page) => page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 }).then(() => page.waitForTimeout(600));
/** Worksheets and Flashcards have started once their commands are in. */
async function waitTools(page) {
  must(await until(() => hasCmd(page, 'worksheet.importExcel'), 30_000, 200), 'Worksheets\' command worksheet.importExcel after turning it on');
  must(await until(() => hasCmd(page, 'flashcards.open'), 30_000, 200), 'Flashcards\' command flashcards.open after turning it on');
  await page.waitForTimeout(400);
}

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
/** The sheet's words once the papers are shown (the first paper's and the last's), or null. */
const papersShown = async (S, ms) => until(async () => { const t = await S.seen('form'); return [PAPERS[0], PAPERS[PAPERS.length - 1]].every((p) => labelIn(t, p)) ? t : null; }, ms, 200);
/** How a paper is named in `text`: its name when shown, else its title. */
function labelIn(text, p) {
  const t = text.toLowerCase();
  if (t.includes(p.name.toLowerCase())) return p.name;
  if (t.includes(p.title.toLowerCase())) return p.title;
  return null;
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

// ── Study's view, the tools' imports, the actions on a file's row ────────────
function installIntakeHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const editor = () => document.querySelector('[data-part-id="workbench.parts.editor"]');
  const isSt = (n) => n.nodeType === 1 && typeof n.className === 'string' && n.className.split(/\s+/).some((x) => /^st-/.test(x));
  const topOf = (list) => list.filter((n) => !list.some((m) => m !== n && m.contains(n)));
  /** Study's part of the editor: the visible elements Study drew (its classes start "st-"), outermost. */
  const studyRoots = () => { const ed = editor(); return ed ? topOf(Array.from(ed.querySelectorAll('[class*="st-"]')).filter((n) => isSt(n) && shown(n))) : []; };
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
    if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) { n.scrollIntoView({ block: 'center', inline: 'center' }); r = n.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const CONTROLS = 'button, [role="button"], a[href], [role="link"]';
  const MENU = '[role="menuitem"], [role="menuitemradio"], [role="option"], .parallx-quickpick-row';
  const nameOf = (n) => norm([n.getAttribute('aria-label'), n.textContent, n.getAttribute('title')].filter(Boolean).join(' | '));
  const own = (n) => norm([n.textContent, n.getAttribute('title'), n.getAttribute('aria-label')].filter(Boolean).join(' ')).toLowerCase();
  const last = new Map();
  window.__ai = {
    studyText: () => studyRoots().map((r) => r.innerText).join('\n'),
    /** Anything of Study on screen, anywhere. */
    studyShown: () => Array.from(document.querySelectorAll('[class*="st-"]')).filter((n) => isSt(n) && shown(n)).length,
    /** The words of the visible `sel` parts of the editor whose words hold `words`. */
    paneText: (sel, words) => { const ed = editor(); return ed ? Array.from(ed.querySelectorAll(sel)).filter(shown).map((n) => n.innerText).filter((t) => !words || t.toLowerCase().includes(words.toLowerCase())).join('\n') : ''; },
    focusStudyStart() { const r = studyRoots()[0]; if (!r) return false; if (!r.hasAttribute('tabindex')) r.setAttribute('tabindex', '-1'); r.focus(); return r.contains(document.activeElement); },
    /** The controls on the row of a file in Study's view: around the first place its name is, the largest part naming no other file. */
    row(key, names, others) {
      for (const root of studyRoots()) {
        for (const w of names) {
          const all = Array.from(root.querySelectorAll('*')).filter((n) => shown(n) && own(n).includes(w));
          const deepest = all.filter((n) => !all.some((m) => m !== n && n.contains(m)));
          if (!deepest.length) continue;
          let row = deepest[0];
          for (let a = row.parentElement; a && root.contains(a); a = a.parentElement) {
            if (others.some((o) => norm(a.textContent).toLowerCase().includes(o))) break;
            row = a;
            if (a === root) break;
          }
          const ctls = Array.from(row.querySelectorAll(CONTROLS)).filter(shown);
          if (row.matches(CONTROLS)) ctls.unshift(row);
          last.set(key, ctls);
          return { found: true, by: w, controls: ctls.map((n, i) => ({ i, name: nameOf(n), popup: !!n.getAttribute('aria-haspopup'), ...point(n) })) };
        }
      }
      last.set(key, []);
      return { found: false, controls: [] };
    },
    mark(key, i, as) { const n = (last.get(key) || [])[i]; if (!n) return false; n.setAttribute('data-probe-mark', [n.getAttribute('data-probe-mark'), as].filter(Boolean).join(' ')); return true; },
    /** The items of the menus on screen (the menu bar's aside). */
    menuItems: () => Array.from(document.querySelectorAll(MENU)).filter((n) => shown(n) && !n.closest('[role="menubar"]')).map((n) => ({ name: nameOf(n), ...point(n) })),
    activeName: () => { const a = document.activeElement; return a && a !== document.body ? nameOf(a) : ''; },
  };
  return true;
}

const IMPORT = /\bimport|\bbring\b.*\bin\b/i;
const WS_WORDS = /\bworksheets?\b|problem bank|\bproblems?\b|practice items?/i;
const FC_WORDS = /flash ?cards?|\bcards?\b|\bdecks?\b/i;
const WS_TOOL = /\bworksheets?\b|problem bank/i;
const FC_TOOL = /flash ?cards?/i;
const FILE_WORDS = [...new Set(ALL_FILES.flatMap((f) => [f, base(f), noExt(base(f))]))].sort((a, b) => b.length - a.length);
/** An action's name with the files' own names taken out. */
const strip = (s) => { let x = String(s || ''); for (const w of FILE_WORDS) x = x.replace(new RegExp(esc(w), 'gi'), ' '); return norm(x); };
const isWs = (name) => { const s = strip(name); return IMPORT.test(s) && WS_WORDS.test(s) && !FC_TOOL.test(s); };
const isFc = (name) => { const s = strip(name); return IMPORT.test(s) && FC_WORDS.test(s) && !WS_TOOL.test(s); };
const holdsName = (text, rel) => fold(text).includes(fold(noExt(base(rel))));

const studyText = (S) => S.page.evaluate(() => window.__ai.studyText());
const wsImport = (S) => S.page.evaluate(() => window.__ai.paneText('.ws-pane', 'Import Workbook'));
const fcImport = (S) => S.page.evaluate(() => window.__ai.paneText('.fc-view', 'Deck File'));
/** Worksheets' import has read the file: its name, and what it found or its own message. */
const wsRead = (t, rel) => fold(t).includes(fold(base(rel))) && /\b\d+\s+(sheets?|problems?|items?)\b|could not|needs the desktop/i.test(strip(t));
/** Flashcards' import has loaded the PDF: its name and its pages (or cards). */
const fcRead = (t, rel) => fold(t).includes(fold(base(rel))) && /\b\d+\s+(pages?|cards?)\b/i.test(strip(t));

const rowArgs = (rel) => ({
  key: rel,
  names: [base(rel).toLowerCase(), noExt(base(rel)).toLowerCase()],
  others: ALL_FILES.filter((f) => f !== rel).flatMap((f) => [base(f).toLowerCase(), ...(noExt(base(f)) !== noExt(base(rel)) ? [noExt(base(f)).toLowerCase()] : [])]),
});
const readRow = (S, rel) => S.page.evaluate((a) => window.__ai.row(a.key, a.names, a.others), rowArgs(rel));
/** The actions on a file's row: its buttons and links, and the items of the menus its menu buttons open. */
async function rowActions(S, rel) {
  const r = await readRow(S, rel);
  const actions = r.controls.map((x) => ({ via: 'direct', i: x.i, name: x.name }));
  for (const x of r.controls.filter((y) => y.popup).slice(0, 3)) {
    const cur = (await readRow(S, rel)).controls[x.i];
    if (!cur) continue;
    const before = new Set((await S.page.evaluate(() => window.__ai.menuItems())).map((it) => it.name));
    await S.click(cur); await sleep(500);
    for (const it of await S.page.evaluate(() => window.__ai.menuItems())) if (!before.has(it.name)) actions.push({ via: 'menu', i: x.i, name: it.name });
    await S.page.keyboard.press('Escape'); await sleep(300);
  }
  return { found: r.found, actions };
}
/** Every whole-exam file's row: found, and its Worksheets and Flashcards actions. */
async function allActions(S) {
  const out = {};
  for (const rel of WHOLE) {
    const r = await rowActions(S, rel);
    out[rel] = { found: r.found, ws: r.actions.filter((a) => isWs(a.name)), fc: r.actions.filter((a) => isFc(a.name)), all: r.actions.map((a) => a.name) };
  }
  return out;
}
const sayActs = (acts, rels = WHOLE) => Object.fromEntries(rels.map((r) => [base(r), acts[r] ? (acts[r].found ? acts[r].all.map((n) => n.slice(0, 80)) : 'not on the view') : '?']));
/** Choose an action as a person does: click it, or open its menu and click the item. */
async function invoke(S, rel, action) {
  const cur = (await readRow(S, rel)).controls[action.i];
  if (!cur) return false;
  await S.click(cur);
  if (action.via === 'direct') return true;
  await sleep(500);
  const item = (await S.page.evaluate(() => window.__ai.menuItems())).find((it) => it.name === action.name);
  if (!item) { await S.page.keyboard.press('Escape'); return false; }
  await S.click(item);
  return true;
}
/** Mark the control that carries an action (itself, or the menu button that opens it) for the keyboard checks. */
const markAction = (S, rel, action, as) => S.page.evaluate(({ a, i, as }) => { window.__ai.row(a.key, a.names, a.others); return window.__ai.mark(a.key, i, as); }, { a: rowArgs(rel), i: action.i, as });

/** The subject's own view in Study: its row in Study's sidebar, pressed. */
async function openSubjectView(S) {
  await showStudySidebar(S);
  const hit = (await S.find('sidebar', new RegExp(`^${esc(SUBJECT_FROM_SYLLABUS)}`, 'i'), 'button, [role="button"], [role="treeitem"]')).sort((a, b) => a.y - b.y)[0];
  if (!hit) return false;
  await S.click(hit);
  return !!(await until(async () => (await studyText(S)).includes(SUBJECT_FROM_SYLLABUS), 8000, 200));
}
/** Poll Study's view (opened again from its row each time) until `ok(acts, text)`; the last reading either way. */
async function pollView(S, ok, ms = 8000) {
  const end = Date.now() + ms;
  let acts = null; let text = '';
  for (;;) {
    await openSubjectView(S);
    text = await studyText(S);
    acts = await allActions(S);
    if (ok(acts, text) || Date.now() >= end) return { acts, text, ok: ok(acts, text) };
    await sleep(800);
  }
}
const wsOn = (acts) => [F.workbook, F.cookbook].every((f) => acts[f].ws.length > 0);
const wsNone = (acts) => WHOLE.every((f) => acts[f].ws.length === 0);
const fcOn = (acts) => acts[F.cards].fc.length > 0;
const fcNone = (acts) => WHOLE.every((f) => acts[f].fc.length === 0);
const filesShown = (text) => WHOLE.every((f) => holdsName(text, f));

// ── Making the subject, as piece 1 does it ───────────────────────────────────
async function makeSubject(S) {
  await openNewSubject(S);
  const chosen = await findOrAdvance(S, async () => ((await S.control(SYLLABUS)) ? chooseSyllabus(S) : null));
  must(chosen && chosen.ok, `the syllabus chosen in New Subject (${chosen ? chosen.how : 'no Syllabus control'})`);
  must(await papersShown(S, 20_000), 'the papers read from the syllabus in New Subject');
  const mat = must(await findOrAdvance(S, () => S.control(MATERIALS, SYLLABUS, 'materials')), 'the materials folder control in New Subject');
  const absRF = path.join(S.workspace, RF);
  const how = await pointAt(S, mat, absRF, new RegExp(`${esc(RF)}$|^Rising Fellow$`, 'i'), [absRF]);
  must(await until(async () => holdsName(await S.seen('form'), F.workbook), 10_000, 200), `the materials placed in New Subject (${how})`);
  await S.shot('new-subject');
  must(await pressCreate(S), 'Create in New Subject');
  must(await until(() => subjectInRecord(S.workspace, SUBJECT_FROM_SYLLABUS), 20_000, 200), 'the subject in Study\'s record made by Create');
  await sleep(1500);
}

// ── The checks in the app ────────────────────────────────────────────────────
async function inTheApp(S) {
  // A (the files shown in the subject's own view) is retired with piece 3: see the top. The view its row opens is read.
  await openSubjectView(S);
  await until(async () => filesShown(await studyText(S)), 8000, 250);
  await S.shot('A-subject-view');

  // B. The tools' actions next to the files.
  const acts = await allActions(S);
  await S.shot('B-actions');
  c('B1', wsOn(acts), sayActs(acts, [F.workbook, F.cookbook]));
  c('B2', fcOn(acts), sayActs(acts, [F.cards]));

  // C. Each action opens its tool's own import with the file.
  if (acts[F.workbook].ws.length) {
    await invoke(S, F.workbook, acts[F.workbook].ws[0]);
    const t = (await until(async () => { const x = await wsImport(S); return wsRead(x, F.workbook) ? x : null; }, 15_000, 250)) || (await wsImport(S));
    await S.shot('C-worksheets-import');
    c('C1', wsRead(t, F.workbook), { action: acts[F.workbook].ws[0].name, importView: norm(t).slice(0, 400) || 'Worksheets\' Import Workbook not on screen' });
  } else c('C1', false, 'no Worksheets action next to the workbook');
  if (acts[F.cards].fc.length) {
    await openSubjectView(S);
    await invoke(S, F.cards, acts[F.cards].fc[0]);
    const t = (await until(async () => { const x = await fcImport(S); return fcRead(x, F.cards) ? x : null; }, 15_000, 250)) || (await fcImport(S));
    await S.shot('C-flashcards-import');
    c('C2', fcRead(t, F.cards), { action: acts[F.cards].fc[0].name, importView: norm(t).slice(0, 400) || 'Flashcards\' import not on screen' });
  } else c('C2', false, 'no Flashcards action next to the flashcards PDF');

  // E. Keyboard and names.
  await openSubjectView(S);
  const want = [];
  for (const [rel, kind] of [[F.workbook, 'ws'], [F.cookbook, 'ws'], [F.cards, 'fc']]) {
    const a = (await rowActions(S, rel)).actions.find((x) => (kind === 'ws' ? isWs(x.name) : isFc(x.name)));
    const as = `${kind}:${fold(base(rel))}`;
    if (a && (await markAction(S, rel, a, as))) want.push({ rel, as, a });
  }
  const reached = new Set();
  if (want.length && (await S.page.evaluate(() => window.__ai.focusStudyStart()))) {
    for (let i = 0; i < 300 && !want.every((w) => reached.has(w.as)); i++) {
      await S.page.keyboard.press('Tab');
      const f = await S.page.evaluate(() => window.__ap.focused());
      for (const m of f.marks.split(' ').filter(Boolean)) reached.add(m);
    }
  }
  c('E1', want.length === 3 && want.every((w) => reached.has(w.as)), { marked: want.map((w) => w.as), notReached: want.filter((w) => !reached.has(w.as)).map((w) => w.as) });
  const marked = (await S.page.evaluate(() => window.__ap.marked())).filter((m) => /\b(ws|fc):/.test(m.marks));
  c('E2', want.length === 3 && marked.length >= 3 && marked.every((m) => !!m.name && m.tabbable), marked.map((m) => ({ mark: m.marks, name: m.name, tabbable: m.tabbable })));
  const ck = want.find((w) => w.rel === F.cookbook);
  if (ck) {
    await openSubjectView(S);
    await markAction(S, F.cookbook, ck.a, 'enter-cookbook');
    let on = false;
    if (await S.page.evaluate(() => window.__ai.focusStudyStart())) {
      for (let i = 0; i < 300 && !on; i++) {
        await S.page.keyboard.press('Tab');
        on = (await S.page.evaluate(() => window.__ap.focused())).marks.split(' ').includes('enter-cookbook');
      }
    }
    let how = on ? 'Enter' : 'not reached by Tab';
    if (on) {
      await S.page.keyboard.press('Enter');
      if (ck.a.via === 'menu') {
        await sleep(500);
        let hit = false;
        for (let k = 0; k < 15 && !hit; k++) {
          hit = isWs(await S.page.evaluate(() => window.__ai.activeName()));
          if (!hit) await S.page.keyboard.press('ArrowDown');
        }
        how = hit ? 'Enter, the menu item, Enter' : 'Enter: the menu item was not reached by the arrows';
        if (hit) await S.page.keyboard.press('Enter');
      }
    }
    const t = (await until(async () => { const x = await wsImport(S); return wsRead(x, F.cookbook) && !holdsName(x, F.workbook) ? x : null; }, 15_000, 250)) || (await wsImport(S));
    await S.shot('E-enter-cookbook');
    c('E3', on && wsRead(t, F.cookbook) && !holdsName(t, F.workbook), { how, importView: norm(t).slice(0, 300) || 'Worksheets\' Import Workbook not on screen' });
  } else c('E3', false, 'no Worksheets action next to the cookbook');

  // D. A tool that is off adds nothing.
  must((await setTool(S.page, TOOL.worksheets, false)) === true, 'Worksheets turned off');
  await sleep(600);
  const wsOff = await pollView(S, (a, t) => wsNone(a) && fcOn(a) && filesShown(t));
  await S.shot('D-worksheets-off');
  c('D1', wsOff.ok, { worksheetsActionsLeft: sayActs(wsOff.acts, WHOLE.filter((f) => wsOff.acts[f].ws.length)), flashcardsStays: fcOn(wsOff.acts), filesShown: filesShown(wsOff.text) });
  must((await setTool(S.page, TOOL.worksheets, true)) === true, 'Worksheets turned on again');
  await until(() => hasCmd(S.page, 'worksheet.importExcel'), 20_000, 200);
  const wsBack = await pollView(S, (a) => wsOn(a) && fcOn(a));
  c('D2', wsBack.ok, sayActs(wsBack.acts, [F.workbook, F.cookbook, F.cards]));

  must((await setTool(S.page, TOOL.flashcards, false)) === true, 'Flashcards turned off');
  await sleep(600);
  const fcOff = await pollView(S, (a, t) => fcNone(a) && wsOn(a) && filesShown(t));
  await S.shot('D-flashcards-off');
  must((await setTool(S.page, TOOL.flashcards, true)) === true, 'Flashcards turned on again');
  await until(() => hasCmd(S.page, 'flashcards.open'), 20_000, 200);
  const fcBack = await pollView(S, (a) => fcOn(a) && wsOn(a));
  c('D3', fcOff.ok && fcBack.ok, { off: { flashcardsActionsLeft: sayActs(fcOff.acts, WHOLE.filter((f) => fcOff.acts[f].fc.length)), worksheetsStay: wsOn(fcOff.acts), filesShown: filesShown(fcOff.text) }, back: fcOn(fcBack.acts) });

  must((await setTool(S.page, TOOL.study, false)) === true, 'Study turned off');
  await sleep(2500);
  const studyLeft = await S.page.evaluate(() => window.__ai.studyShown());
  const studyCmd = await hasCmd(S.page, 'study.openSubject');
  S.run('worksheet.importExcel', path.join(S.workspace, F.workbook));
  const wsAlone = (await until(async () => { const x = await wsImport(S); return wsRead(x, F.workbook) ? x : null; }, 15_000, 250)) || '';
  S.run('flashcards.open');
  const fcAlone = !!(await until(async () => (await S.page.evaluate(() => window.__ai.paneText('.fc-view', ''))).trim().length > 0, 10_000, 250));
  await S.shot('D-study-off');
  must((await setTool(S.page, TOOL.study, true)) === true, 'Study turned on again');
  await waitStudy(S.page);
  const studyBack = await pollView(S, (a, t) => filesShown(t) && wsOn(a) && fcOn(a), 12_000);
  c('D4', studyLeft === 0 && !studyCmd && !!wsAlone && fcAlone && studyBack.ok, { studyStillShown: studyLeft, studyCommandsLeft: studyCmd, worksheetsImportAlone: !!wsAlone, flashcardsAlone: fcAlone, back: { files: filesShown(studyBack.text), ...sayActs(studyBack.acts, [F.workbook, F.cookbook, F.cards]) } });

  // F. Closed and opened.
  await S.relaunch();
  const again = await pollView(S, (a, t) => filesShown(t) && wsOn(a) && fcOn(a), 12_000);
  await S.shot('F-after-relaunch');
  c('F1', again.ok, { files: filesShown(again.text), ...sayActs(again.acts, [F.workbook, F.cookbook, F.cards]) });
}

// ── D5: the registry, in the code ────────────────────────────────────────────
function inTheCode() {
  const git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).trim();
  let from = 'HEAD';
  try { const added = git('log', '--diff-filter=A', '--format=%H', '--', PROBE_FILE).split('\n').filter(Boolean).pop(); if (added) from = `${added}^`; } catch { /* untracked: compare with HEAD */ }
  /** The lines src/ gained since `from` (the working tree, new files included), by file. */
  const gained = new Map();
  let file = '';
  for (const line of git('diff', '--unified=0', from, '--', 'src/').split('\n')) {
    if (line.startsWith('+++ ')) { file = line.replace(/^\+\+\+ (b\/)?/, ''); continue; }
    if (line.startsWith('+') && file && file !== '/dev/null') { if (!gained.has(file)) gained.set(file, []); gained.get(file).push(line.slice(1)); }
  }
  for (const l of git('status', '--porcelain', '--untracked-files=all', '--', 'src/').split('\n')) {
    const m = l.match(/^\?\? (.+)$/);
    if (m) { try { gained.set(m[1], execFileSync('cat', [path.join(REPO, m[1])], { encoding: 'utf8' }).split('\n')); } catch { /* gone */ } }
  }
  const isCode = (l) => !/^\s*(\/\/|\/\*|\*)/.test(l) && l.trim().length > 0;
  const core = [...gained.entries()].filter(([f]) => !f.startsWith('src/built-in/worksheet/'));
  const registry = core.filter(([, lines]) => lines.some((l) => isCode(l) && /\bregister[A-Z]\w*/.test(l)));
  const named = registry.flatMap(([f, lines]) => lines.filter((l) => isCode(l) && /worksheet|flash ?cards?|\bstud(y|ies)\b/i.test(l)).map((l) => `${f}: ${norm(l).slice(0, 120)}`));
  c('D5', registry.length > 0 && named.length === 0, { since: from, coreFilesChanged: core.map(([f]) => f).slice(0, 12), registryIn: registry.map(([f]) => f), namesATool: named.slice(0, 6) });
}

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  try { inTheCode(); } catch (err) { c('D5', false, `git could not be read: ${String((err && err.message) || err).slice(0, 200)}`); }
  const fixtures = await makeFixtures();
  let S = null; let stopped = '';
  try {
    S = makeSession(await newRoot('intake', fixtures));
    await S.open();
    await makeSubject(S);
    await inTheApp(S);
  } catch (err) {
    stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
    if (S && S.page) await S.shot('stopped');
  } finally {
    if (S) await S.close();
  }
  for (const id of Object.keys(CHECKS)) if (id !== 'F2' && !done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
  c('F2', pageErrors.length === 0, pageErrors.length ? [...new Set(pageErrors)].slice(0, 5) : undefined);
  const failed = results.filter((r) => !r.ok);
  console.log(`\n[probe] page errors: ${pageErrors.length}`);
  console.log(`[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((r) => r.id).join(' ')})` : ''}`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
