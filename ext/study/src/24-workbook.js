// ═══════════════════════════════════════════════════════════════════════════
// SECTION 24c: A WORKBOOK OF PROBLEMS — read into the bank
// ═══════════════════════════════════════════════════════════════════════════
//
// The tool that shows sheets reads the file (api.sheets.readFile); each of
// its sheets is a problem here, on the paper its group names. A problem is
// known again by the file's name and the sheet's: read a second time, a sheet
// that changed takes the place of the old one and everything he did on the
// problem stays. The file itself is only read.

const ST_WORKBOOK_EXTS = ['.xlsx', '.xlsm', '.xls'];
/** Problems written at a time: a sheet is large. */
const ST_WORKBOOK_PAGE = 20;

const stWorkbookKey = (file, sheet) => `${stFileNameOf(stFsPathOf(String(file || ''))).toLowerCase()}|${sheet}`;

/** PURE. A sheet's workbook without the id the reader gives it each time it reads the file: two readings of one sheet are the same. */
const stSheetBare = (text) => String(text || '').replace(/\bws-(?:xlsx|xl)-\d+-\d+\b/g, '');

/** PURE. Is a problem here (from another path) this sheet of the file: the same words, or the same cells. Two files with a sheet of one name are two problems. */
const stSameSheet = (have, p) => (stSubjectFold(have.stem) === stSubjectFold(p.title) && String(have.question || '').trim() !== '' && String(have.question).trim() === String(p.question || '').trim())
  || (stSheetBare(have.workbook) === stSheetBare(p.workbook) && stSheetBare(have.givens) === stSheetBare(p.givens));

/** The papers of a subject each group of a file belongs to: Map(group -> paper id). A group tied by hand to a paper decides. */
async function stWorkbookPapers(subjectId, sheets) {
  const groups = [...new Map(sheets.filter((s) => s.group).map((s) => [s.group, { group: s.group, label: s.groupLabel || s.group }])).values()];
  const papers = await stRecPapers(Number(subjectId) || 0);
  const out = new Map();
  const { matched } = stProgressMatch(papers.map((p) => ({ name: p.name, also: p.alsoCalled })), groups);
  matched.forEach((list, i) => { for (const g of list) out.set(g.group, papers[i].id); });
  for (const t of await stRecTies()) if (papers.some((p) => p.id === Number(t.paperId)) && groups.some((g) => g.group === t.groupKey)) out.set(t.groupKey, Number(t.paperId));
  return out;
}

/** A sheet of a file as stAddProblems takes a problem. A solution of its own workbook leaves the sheet as the givens. */
function stWorkbookProblem(path, s, paperId) {
  const apart = !!s.solutionWorkbook;
  return {
    title: s.title || s.name, question: s.question, workbook: apart ? '' : s.workbook, givens: apart ? s.workbook : '', solution: s.solutionWorkbook || '',
    solutionCol: s.solution ? s.solution.column : -1, solutionRow: s.solution ? s.solution.row : -1, kind: s.kind, source: s.source, sourceLabel: s.sourceLabel, quadrant: s.quadrant,
    points: s.points, recipe: s.recipe, recipeGroup: s.recipeGroup, group: s.group, groupLabel: s.groupLabel, sheetName: s.name, tags: s.tags, paperId, sourceUri: path,
    // An essay and a practice exam's questions earn nothing by themselves.
    earns: s.kind !== 'essay' && s.source !== 'exam',
  };
}

/** The statements that bring a problem already here up to its sheet in the file; none when nothing changed. */
function stWorkbookUpdateOps(have, s, paperId, now) {
  const p = stWorkbookProblem('', s, 0);
  const ops = [];
  if (['workbook', 'givens', 'solution'].some((k) => stSheetBare(have[k]) !== stSheetBare(p[k]))) {
    ops.push({ sql: 'UPDATE st_sheets SET question = ?, workbook = ?, givens = ?, solution = ?, solution_col = ?, solution_row = ?, sheet_at = ? WHERE question_id = ?', params: [p.question || '', p.workbook, p.givens, p.solution, p.solutionCol, p.solutionRow, now, have.id] });
  }
  if (p.points != null && have.points == null) ops.push({ sql: 'UPDATE st_sheets SET points = ? WHERE question_id = ?', params: [p.points, have.id] });
  if (p.recipe && !have.recipe) ops.push({ sql: 'UPDATE st_sheets SET recipe = ?, recipe_grp = ? WHERE question_id = ?', params: [p.recipe, p.recipeGroup || '', have.id] });
  if (paperId && !Number(have.paper_id)) ops.push({ sql: 'UPDATE st_questions SET paper_id = ? WHERE id = ?', params: [paperId, have.id] });
  return ops;
}

/** Workbooks read a moment ago, by path: what New Subject counts is what Create then keeps, read once. */
const _stWorkbooksRead = new Map();
function stWorkbookRead(path, onProgress) {
  const key = stFsPathOf(path);
  if (!_stWorkbooksRead.has(key)) {
    const read = _api.sheets.readFile(key, onProgress);
    _stWorkbooksRead.set(key, read);
    // A file can change: it is read again after a while, and at once when reading failed.
    const drop = () => { if (_stWorkbooksRead.get(key) === read) _stWorkbooksRead.delete(key); };
    Promise.resolve(read).then(() => setTimeout(drop, 120000), drop);
  }
  return _stWorkbooksRead.get(key);
}

/** The sheets of a workbook of problems, or none when no tool that shows sheets is on. */
async function stWorkbookSheets(path) {
  if (!_api.sheets || !_api.sheets.available) return [];
  return ((await stWorkbookRead(path)) || {}).sheets || [];
}

/**
 * Read a workbook's problems into a subject: { added, updated, byPaper
 * (Map: paper id -> how many of the file's problems are on it), unplaced (how
 * many are on no paper and of no practice exam) }. A rating the file carries
 * counts for a problem he has not rated; the days of progress it recorded are
 * kept. Throws in words when the file cannot be read.
 */
async function stImportWorkbook(path, { subjectId = 0, onProgress, counted = false } = {}) {
  if (!_api.sheets || !_api.sheets.available) throw new Error('A workbook needs a tool that shows sheets, and none is on.');
  // Only New Subject keeps what it has just counted; asked for by itself, the file is read as it is now.
  if (!counted) _stWorkbooksRead.delete(stFsPathOf(path));
  const file = await stWorkbookRead(path, onProgress);
  const sheets = (file && file.sheets) || [];
  if (!sheets.length) throw new Error('No problems were found in that workbook.');
  const papers = await stWorkbookPapers(subjectId, sheets);
  const here = new Map(); const exact = new Map(); const taken = new Set();
  const keep = (key, r) => { if (!here.has(key)) here.set(key, []); here.get(key).push(r); };
  const pathOf = (uri, sheet) => `${stFsPathOf(String(uri || '')).replace(/\\/g, '/').toLowerCase()}|${sheet}`;
  for (const r of await db.all('SELECT q.id, q.paper_id, q.source_uri, s.sheet_name, s.grp, s.points, s.recipe FROM st_questions q JOIN st_sheets s ON s.question_id = q.id')) {
    exact.set(pathOf(r.source_uri, r.sheet_name), r);
    keep(stWorkbookKey(r.source_uri, r.sheet_name), r);
    // The file under another name: the same sheet of the same reading is the same problem.
    if (r.grp && r.sheet_name) keep(`${r.grp}|${r.sheet_name}`, r);
  }
  const cells = (id) => db.get('SELECT s.workbook, s.givens, s.solution, s.question, q.stem FROM st_sheets s JOIN st_questions q ON q.id = s.question_id WHERE s.question_id = ?', [id]);
  /** The problem a sheet of the file is, as it is here: by the file's path, else the same sheet of a file moved or renamed. */
  const find = async (s) => {
    const own = exact.get(pathOf(path, s.name));
    if (own && !taken.has(own.id)) return { ...own, ...(await cells(own.id)) };
    const p = stWorkbookProblem('', s, 0);
    for (const r of new Set([...(here.get(stWorkbookKey(path, s.name)) || []), ...(here.get(`${s.group}|${s.name}`) || [])])) {
      if (taken.has(r.id)) continue;
      const full = { ...r, ...(await cells(r.id)) };
      if (stSameSheet(full, p)) return full;
    }
    return null;
  };
  const rated = new Set((await db.all('SELECT DISTINCT question_id FROM st_sheet_work WHERE completed = 1')).map((r) => r.question_id));
  const byPaper = new Map();
  let added = 0; let updated = 0; let unplaced = 0;
  const count = (paperId, s) => { if (paperId) byPaper.set(paperId, (byPaper.get(paperId) || 0) + 1); else if (s.source !== 'exam') unplaced += 1; };
  for (let at = 0; at < sheets.length; at += ST_WORKBOOK_PAGE) {
    const now = stNow();
    const ops = [];
    for (const s of sheets.slice(at, at + ST_WORKBOOK_PAGE)) {
      const known = await find(s);
      const paperId = papers.get(s.group) || 0;
      if (known) {
        taken.add(known.id);
        const changes = stWorkbookUpdateOps(known, s, paperId, now);
        if (changes.length) { updated += 1; ops.push(...changes); }
        if (s.rating && !rated.has(known.id)) ops.push(stWorkbookRating('?', [known.id], s.rating, now));
        count(Number(known.paper_id) || paperId, s);
      } else {
        added += 1;
        ops.push(...stProblemInsertOps(stWorkbookProblem(path, s, paperId), now));
        if (s.rating) ops.push(stWorkbookRating('(SELECT MAX(question_id) FROM st_sheets)', [], s.rating, now));
        count(paperId, s);
      }
    }
    if (ops.length) await db.runAll(ops);
  }
  const days = (file.history || []).map((d) => ({ sql: "INSERT OR IGNORE INTO st_progress_days (day, attempted, score, source) VALUES (?, ?, ?, 'workbook')", params: [d.day, d.attempted, d.score] }));
  if (days.length) await db.runAll(days);
  _emitDataChanged();
  return { added, updated, byPaper, unplaced };
}

/** The statement that keeps a rating the file came with, on the problem `which` names. */
function stWorkbookRating(which, params, rating, now) {
  return { sql: `INSERT INTO st_sheet_work (question_id, started_at, updated_at, rating, completed, imported) VALUES (${which}, ?, ?, ?, 1, 1)`, params: [...params, now, now, rating] };
}

/** Import Workbook…: a file of the workspace picked, read into the subject, and what came in said. */
async function stCmdImportWorkbook(arg) {
  const a = arg && typeof arg === 'object' ? arg : {};
  const subject = await stPickSubject(a.subjectId || null, 'Import into which subject?');
  if (!subject) return null;
  const path = a.path || await stPickWorkspaceFile(ST_WORKBOOK_EXTS, 'Import problems from which workbook?');
  if (!path) return null;
  try {
    const r = await stImportWorkbook(path, { subjectId: subject.id });
    const n = (k, word) => `${k} ${word}`;
    void _api.window.showInformationMessage([`${stFileNameOf(path)}:`, [n(r.added, 'new'), r.updated ? n(r.updated, 'changed') : '', r.unplaced ? n(r.unplaced, 'on no paper') : ''].filter(Boolean).join(', ') + '.'].join(' '));
    return r;
  } catch (err) {
    await _api.window.showInformationMessage(stErrText(err));
    return null;
  }
}

/** Put a bank's questions on the papers their file names. Returns how many were put. */
async function stPlaceBankQuestions(bankId, subjectId) {
  const rows = (await db.all('SELECT id, provider_ref, paper_id FROM st_questions WHERE bank_id = ? AND paper_id = 0', [Number(bankId) || 0]))
    .map((r) => ({ id: r.id, label: String(stQuestionMeta({ providerRef: r.provider_ref }).paper || '') })).filter((r) => r.label);
  const papers = await stRecPapers(Number(subjectId) || 0);
  const { matched } = stProgressMatch(papers.map((p) => ({ name: p.name, also: p.alsoCalled })), rows);
  let n = 0;
  for (let i = 0; i < papers.length; i++) if (matched[i].length) { await stBankSetPaper(matched[i].map((r) => r.id), papers[i].id); n += matched[i].length; }
  return n;
}

/** Import Questions… into a subject: the file's questions, on the papers it names. */
async function stCmdImportQuestionsInto(subjectId) {
  const r = await stCmdImportQuestions();
  if (r && r.bank) await stPlaceBankQuestions(r.bank.id, subjectId);
  return r;
}
