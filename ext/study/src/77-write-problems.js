// ═════════════════════════════════════════════════════════════════════
// SECTION 77: PROBLEMS WRITTEN FROM A DOCUMENT — sheets by his model
// ═════════════════════════════════════════════════════════════════════
//
// study.writeProblems: a document he has in Study, how many and what on, and
// his model writes problems with their givens on a sheet and a worked
// solution. They join the bank on the document's paper, tagged 'written', so
// one that is no good is hidden from Questions as any other. The model's
// answer becomes a workbook as the sheet surface takes one: the question in
// the first four rows, cells from the sixth on.

const ST_WRITE_ROWS = 150, ST_WRITE_COLS = 40, ST_WRITE_FIRST = 5;
const ST_WRITE_MAX = 6;
const ST_WRITE_CHARS = 60000;
/** The fill of a given cell, as the workbook keeps one. */
const ST_WRITE_GIVEN_BG = `rgb(${[244, 241, 232].join(',')})`;

const ST_WRITE_SYSTEM = [
  'You create spreadsheet problems for exam study, like the constructed-response items of a professional exam worked on a spreadsheet.',
  'Each problem has one or more parts (a, b, c...), each on its own sheet with GIVEN data already there and a fully WORKED solution. A single task has exactly one part.',
  'Rules:',
  '- Base every problem strictly on the material. Never invent facts, methods or numbers it does not support.',
  '- Each part has "name" ("a", "b"...; "" for a single part), "question", "givens" and "solution".',
  '- "question" is PLAIN TEXT (no markdown, no LaTeX) stating the task as the exam would.',
  `- The grid is ${ST_WRITE_COLS} columns (A..AN) by ${ST_WRITE_ROWS} rows. Rows 1 to 5 are RESERVED for the question. Place ALL cells at row 6 or below, roughly within A6:H30.`,
  '- "givens" hold ONLY input data and labels (values, no formulas). Bold the labels.',
  '- "solution" shows the complete worked answer: the steps as formulas on the given cells (such as "=B8*C8"), with labels. Every formula refers to cells ON THE SAME PART that hold values.',
  '- "solution_notes" explains the method for every part, step by step, in Markdown.',
  '- When the material carries [Page N] markers, add "page": N, the page the problem comes from. Never invent one.',
  '- Never use em dashes.',
  'Output ONLY JSON in this exact shape:',
  '{"problems": [{"title": "...", "tags": ["topic"], "solution_notes": "...", "page": 1, "parts": [{"name": "a", "question": "Calculate the loss ratio for accident year 2021.", "givens": [{"cell": "B6", "value": "Earned Premium", "bold": true}, {"cell": "C6", "value": 1250.5}, {"cell": "B7", "value": "Losses", "bold": true}, {"cell": "C7", "value": 800}], "solution": [{"cell": "B9", "value": "Loss Ratio", "bold": true}, {"cell": "C9", "formula": "=C7/C6"}]}]}]}',
].join('\n');

/** PURE. "C6" as { row, col } from 0, or null off the grid. */
function stCellAt(ref) {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,4})$/.exec(String(ref || '').trim().toUpperCase());
  if (!m) return null;
  const col = [...m[1]].reduce((c, ch) => c * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const row = Number(m[2]) - 1;
  return row >= 0 && row < ST_WRITE_ROWS && col < ST_WRITE_COLS ? { row, col } : null;
}

/** PURE. The cells a model named that can be used: on the grid, below the question, holding a value or a formula. */
function stWrittenCells(list, { formulas = true } = {}) {
  return (Array.isArray(list) ? list : []).slice(0, 400).flatMap((c) => {
    const at = stCellAt(c && c.cell);
    if (!at || at.row < ST_WRITE_FIRST) return [];
    const f = formulas && typeof c.formula === 'string' && c.formula.trim().startsWith('=') ? c.formula.trim() : '';
    const v = typeof c.value === 'number' ? c.value : typeof c.value === 'string' ? c.value.trim() : '';
    return f || v !== '' ? [{ ...at, ...(v !== '' ? { v } : {}), ...(f ? { f } : {}), bold: !!c.bold }] : [];
  });
}

/** PURE. The model's problems, each part with a question and work in its solution; [] when none can be used. */
function stWrittenProblems(list, { pages = 0 } = {}) {
  return (Array.isArray(list) ? list : []).slice(0, 10).flatMap((e) => {
    const title = String((e && e.title) || '').trim();
    const raw = e && Array.isArray(e.parts) && e.parts.length ? e.parts : [e || {}];
    const parts = raw.slice(0, 8).map((p) => ({ name: String((p && p.name) || '').trim().slice(0, 24), question: String((p && p.question) || '').trim(), givens: stWrittenCells(p && p.givens, { formulas: false }), solution: stWrittenCells(p && p.solution) }))
      .filter((p) => p.question && p.solution.length);
    if (!title || !parts.length) return [];
    const page = Number(e.page);
    return [{ title, parts, notes: String(e.solution_notes || '').trim(), tags: (Array.isArray(e.tags) ? e.tags : []).map(stTagName).filter(Boolean).slice(0, 8), page: Number.isInteger(page) && page > 0 && page <= pages ? page : 0 }];
  });
}

/** PURE. A problem's workbook as text: a sheet a part, the question on it, the givens tinted, and with `solved` the work over them. */
function stWrittenWorkbook(problem, solved) {
  const sheets = {};
  problem.parts.forEach((p, i) => {
    const cells = {};
    const put = (c, tint) => { (cells[c.row] = cells[c.row] || {})[c.col] = { ...(c.v !== undefined ? { v: c.v } : {}), ...(c.f ? { f: c.f } : {}), ...(c.bold || tint ? { s: { ...(c.bold ? { bl: 1 } : {}), ...(tint ? { bg: { rgb: ST_WRITE_GIVEN_BG } } : {}) } } : {}) }; };
    for (const c of p.givens) put(c, true);
    if (solved) for (const c of p.solution) put(c, false);
    cells[0] = { 0: { v: p.question, s: { tb: 3, vt: 1 } } };
    const lines = p.question.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 90)), 0);
    const h = Math.ceil(Math.min(400, Math.max(76, lines * 20 + 16)) / 4);
    const bare = p.name.replace(/^[([]|[)\]]$/g, '');
    sheets[`p${i}`] = {
      id: `p${i}`, name: bare ? (bare.length <= 3 ? `(${bare})` : bare) : problem.parts.length === 1 ? 'Sheet' : `Part ${i + 1}`,
      rowCount: ST_WRITE_ROWS, columnCount: ST_WRITE_COLS, cellData: cells,
      mergeData: [{ startRow: 0, startColumn: 0, endRow: 3, endColumn: 7 }], rowData: { 0: { h }, 1: { h }, 2: { h }, 3: { h } },
    };
  });
  return JSON.stringify({ id: `st-written-${stBankHash(problem.title)}`, name: 'Problem', sheetOrder: Object.keys(sheets), sheets });
}

/** PURE. The material as the model reads it: pages marked, as many as fit. */
function stWriteMaterial({ pageTexts = [], text = '' }, max = ST_WRITE_CHARS) {
  if (pageTexts.length < 2) return { text: String(text || pageTexts[0] || '').slice(0, max), pages: 0 };
  let out = '';
  for (let i = 0; i < pageTexts.length; i++) {
    const t = String(pageTexts[i] || '').trim();
    if (!t) continue;
    const next = `${out ? '\n\n' : ''}[Page ${i + 1}]\n${t}`;
    if (out.length + next.length > max) break;
    out += next;
  }
  return out ? { text: out, pages: pageTexts.length } : { text: String(text || pageTexts.join('\n')).slice(0, max), pages: 0 };
}

/** Have the model write `count` problems from a material and add them. Returns how many. */
async function stWriteProblems(material, { count = 3, focus = '', paperId = 0 } = {}) {
  const activation = stActivation();
  const token = { get cancelled() { return !stIsCurrent(activation); } };
  const read = stWriteMaterial(await stMaterialText(material));
  if (read.text.trim().length < 200) throw new Error(`Almost no text could be read from ${material.label}.`);
  const model = await stRequireModel('', { materialIds: [material.id] });
  const user = [`Create ${Math.min(ST_WRITE_MAX, Math.max(1, count))} problem(s) from the material below.`, focus ? `Guidance from the learner (follow it): ${focus}` : '', '--- MATERIAL ---', read.text].filter(Boolean).join('\n');
  const { numCtx } = await stPlanFor(model, material, 0);
  const made = stWrittenProblems(stJsonArrayFrom(await stChat(model, ST_WRITE_SYSTEM, user, { temperature: 0.3, numCtx, json: true, token })), read);
  if (!made.length) throw new Error('The model wrote no problem that can be used. Try again, or ask for fewer.');
  return stAddProblems(made.map((p) => ({
    title: p.title, question: p.parts.map((x) => (x.name ? `(${x.name}) ${x.question}` : x.question)).join('\n\n'), notes: p.notes,
    givens: stWrittenWorkbook(p, false), solution: stWrittenWorkbook(p, true), kind: 'quant', source: 'written', sourceLabel: `Written from ${material.label}`,
    sourceUri: material.uri || '', sourcePage: p.page, tags: [...new Set(['written', ...p.tags])], paperId,
  })));
}

/** The documents to write from: those of the subject's papers, then every other one in Study: [{ label, where, paperId, material | path | pageId }]. */
async function stWriteSources(subjectId) {
  const same = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
  const materials = await stListMaterials();
  const byPath = new Map(materials.map((m) => [m.kind === 'canvas' ? m.uri : same(stFsPathOf(m.uri)), m]));
  const out = [];
  const used = new Set();
  for (const paper of subjectId ? await stRecPapers(subjectId) : []) {
    for (const f of await stRecPaperFiles(subjectId, paper.id)) {
      const path = f.path ? stSubjectFolderPath(f.path) : '';
      // A workbook is not read: problems come from what is written.
      if (!f.pageId && !(/\.pdf$/i.test(path) || stIsTextPath(path))) continue;
      const material = path ? byPath.get(same(path)) : materials.find((m) => m.kind === 'canvas' && String(m.uri).includes(f.pageId));
      if (material) used.add(material.id);
      out.push({ label: f.label || path.split(/[\\/]/).pop() || 'Page', where: paper.name, paperId: paper.id, ...(material ? { material } : path ? { path } : { pageId: f.pageId }) });
    }
  }
  return [...out, ...materials.filter((m) => !used.has(m.id)).map((m) => ({ label: m.label, where: '', paperId: 0, material: m }))];
}

/** The command: ask which document, then how many and what on. `o` may give { subjectId, materialId, ask }. */
async function stWriteProblemsAsk(o = {}) {
  const win = _api.window;
  const subjectId = Number(o && o.subjectId) || 0;
  const list = await stWriteSources(subjectId);
  if (!list.length) { await win.showInformationMessage('Study has no document to write from yet.'); return 0; }
  const wanted = Number(o && o.materialId) || 0;
  const pick = wanted ? list.find((x) => x.material && x.material.id === wanted) : await win.showQuickPick(list.map((x, i) => ({ label: x.label, description: x.where, i })), { placeholder: 'Write problems from which document?', matchOnDescription: true });
  const source = pick && (wanted ? pick : list[pick.i]);
  if (!source) return 0;
  const said = o && typeof o.ask === 'string' ? o.ask : await win.showInputBox({ prompt: `How many (up to ${ST_WRITE_MAX}), and what on?`, value: '3', placeholder: '3 on least squares' });
  if (said === undefined || said === null) return 0;
  const m = /^\s*(\d+)?\s*(?:on\b|about\b|,|:)?\s*(.*)$/i.exec(said) || [];
  const status = typeof win.createStatusBarItem === 'function' ? win.createStatusBarItem() : null;
  if (status) { status.text = `Writing problems from ${source.label}…`; status.show(); }
  try {
    const material = source.material || (source.pageId ? await stIngestCanvasPage(source.pageId) : await stIngestDocument(source.path));
    const n = await stWriteProblems(material, { count: Number(m[1]) || 3, focus: (m[2] || '').trim(), paperId: source.paperId });
    const words = `${n} ${n === 1 ? 'problem' : 'problems'} written from ${source.label}.`;
    void win.showInformationMessage(words, { title: 'Show' }).then((a) => { if (a && a.title === 'Show') void stOpenPane({ view: 'questions', ...(subjectId ? { subjectId } : {}), tag: 'written' }); });
    return n;
  } catch (err) {
    if (stIsStopped(err)) return 0;
    void win.showErrorMessage(`No problems were written: ${stSentence(stErrText(err))}`);
    return 0;
  } finally { if (status) status.dispose(); }
}

function registerWriteProblems(context) {
  context.subscriptions.push(_api.commands.registerCommand('study.writeProblems', (o) => stWriteProblemsAsk(o && typeof o === 'object' ? o : { subjectId: o })));
}

/** What Study gives the rest of the app of its questions: chat tools, the page block, Home, and problems written from a document. */
function registerBank(context) {
  registerBankChat(context);
  registerBankBlock(context);
  registerHomeQuizzes(context);
  registerWriteProblems(context);
}
