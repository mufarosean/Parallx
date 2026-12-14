// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 31: WHAT A PAPER CAN BE GIVEN — the canvas's pages and the
// workspace's files, and a file followed when the app moves it
// ═══════════════════════════════════════════════════════════════════════════════
//
// Papers (62-papers.js) attaches a file to a paper (its guide, its source)
// and a page as its notes: the pickers offer every file of the workspace and
// every canvas page, read here. A file the app moves (the Explorer's Rename,
// its cut and paste or drag) is followed in the record (st_paper_files), so a
// door keeps leading to it. The files and pages themselves are never touched.
// A Units row's Material cell (15-unit-model.js says how it is written) is
// read only by the import of a subject an older build kept in canvas
// databases (21-record-import.js). Everything here belongs to the activation:
// Study off, nothing is heard or read.

/** The canvas's pages as Study last read them: id → { id, parentId, title }, or null until read. */
let _stUnitPages = null;
/** The read in flight, so callers share it. */
let _stUnitPagesAsk = null;
/** Bumped when the pages change, so a read that started before it is not kept. */
let _stUnitPagesSeq = 0;
/** Has a picker asked for the pages in this activation? */
let _stUnitWanted = false;
let _stUnitPagesTimer = 0;

const stUnitRoot = () => stWorkspaceRoot();

/** The Material cell of a Units row (whatever the case of the column's name). */
function stUnitCell(row) {
  const values = (row && row.values) || {};
  const key = Object.keys(values).find((k) => stSubjectSameName(k, ST_UNIT_MATERIAL));
  return key ? values[key] : undefined;
}

/** The canvas's pages, read now if they never were (or changed since). */
function stUnitPages() {
  _stUnitWanted = true;
  if (_stUnitPages) return Promise.resolve(_stUnitPages);
  if (_stUnitPagesAsk) return _stUnitPagesAsk;
  const seq = _stUnitPagesSeq;
  const token = stActivation();
  const read = async () => {
    const tree = await _api.workspace.getCanvasPageTree();
    const byId = new Map();
    const walk = (nodes) => { for (const n of nodes || []) { byId.set(n.id, { id: n.id, parentId: n.parentId || null, title: String(n.title || '').trim() || 'Untitled' }); walk(n.children); } };
    walk(tree);
    return byId;
  };
  _stUnitPagesAsk = read().then((byId) => {
    _stUnitPagesAsk = null;
    if (!stIsCurrent(token)) return byId;
    if (seq === _stUnitPagesSeq) _stUnitPages = byId;
    return byId;
  }, (err) => { _stUnitPagesAsk = null; console.warn('[Study] the canvas pages could not be read:', err && err.message); return new Map(); });
  return _stUnitPagesAsk;
}

/** The pages as last read, without asking (null until they are). */
const stUnitPagesNow = () => _stUnitPages;

/** A page changed somewhere: read them again shortly, if a tab or a picker shows them. */
function stUnitPagesTouched(token) {
  _stUnitPagesSeq += 1;
  _stUnitPages = null;
  if (!_stUnitWanted || !stIsCurrent(token)) return;
  clearTimeout(_stUnitPagesTimer);
  _stUnitPagesTimer = setTimeout(() => {
    if (!stIsCurrent(token)) return;
    void stUnitPages().then(() => { if (stIsCurrent(token)) bus.emit('unit'); });
  }, 120);
}

/** A file's whole path, from an item. */
function stUnitAbs(item) {
  if (item.abs) return item.abs;
  const root = stUnitRoot().replace(/[\\/]+$/, '');
  return root ? `${root}/${item.rel}` : item.rel;
}

/** The pages and databases Study made or kept a subject in (an export, an older build's Units, Questions and Work Log): not a paper's notes. */
async function stUnitInternalIds() {
  const out = new Set();
  for (const r of await db.all('SELECT page_id, units_db, questions_db, log_db, notes_db, materials_db, export_db, export_plan_db FROM st_subjects')) {
    for (const id of Object.values(r)) if (id) out.add(String(id));
  }
  return out;
}

/**
 * Everything that can be attached: every canvas page (a subject's own
 * databases and their rows aside) and every file of the workspace, each
 * { key, kind, label, where, item }.
 */
async function stUnitCandidates() {
  const [pages, files] = await Promise.all([
    stUnitPages(),
    typeof _api.workspace.listFiles === 'function' ? _api.workspace.listFiles().catch(() => []) : Promise.resolve([]),
  ]);
  const internal = await stUnitInternalIds();
  // The rows of an exported plan are its tasks (some hundred of them), never a paper's notes.
  const taskRows = new Set((await db.all("SELECT export_plan_db FROM st_subjects WHERE export_plan_db <> ''")).map((r) => String(r.export_plan_db)));
  const out = [];
  for (const p of pages.values()) {
    if (internal.has(p.id) || (p.parentId && taskRows.has(String(p.parentId)))) continue;
    const item = { kind: 'page', id: p.id, name: p.title };
    out.push({ key: stUnitKey(item), kind: 'page', label: p.title, where: stUnitPageWhere(p.id, pages), item });
  }
  const root = stUnitRoot();
  const single = ((_api.workspace && _api.workspace.workspaceFolders) || []).length <= 1;
  for (const f of files || []) {
    const abs = stFsPathOf(f.uri);
    const rel = stUnitRelative(abs, root) || (single ? f.relativePath : '');
    const item = { kind: 'file', rel, abs: rel ? '' : abs, name: f.name };
    out.push({ key: stUnitKey(item), kind: stUnitKindOf(item), label: f.name, where: stUnitFileWhere(item), item });
  }
  return out;
}

/** The app moved a file or a folder: every paper's file at it, or under it, follows (st_paper_files). */
async function stUnitFollowMoves(moves, token) {
  if (!stIsCurrent(token)) return;
  const root = stUnitRoot();
  const ops = [];
  const files = await db.all("SELECT id, path FROM st_paper_files WHERE path <> ''");
  for (const m of moves || []) {
    const fromAbs = stUnitSlashes(stFsPathOf(m && m.from)).replace(/\/+$/, '');
    const toAbs = stUnitSlashes(stFsPathOf(m && m.to)).replace(/\/+$/, '');
    if (!fromAbs || !toAbs) continue;
    const from = stUnitRelative(fromAbs, root) || fromAbs;
    const to = stUnitRelative(toAbs, root) || toAbs;
    for (const f of files) {
      const p = stUnitSlashes(f.path);
      const next = p === from ? to : p.startsWith(`${from}/`) ? `${to}${p.slice(from.length)}` : p === fromAbs ? toAbs : p.startsWith(`${fromAbs}/`) ? `${toAbs}${p.slice(fromAbs.length)}` : '';
      if (next && next !== p) { ops.push({ sql: 'UPDATE OR IGNORE st_paper_files SET path = ? WHERE id = ?', params: [next, f.id] }); f.path = next; }
    }
  }
  if (!ops.length || !stIsCurrent(token)) return;
  await db.runAll(ops);
  stRecordChanged('files');
}

/** Hear the pages and the moves for this activation. */
function registerUnits(context, token = stActivation()) {
  const ws = _api.workspace;
  if (!ws) return;
  if (typeof ws.onDidChangeCanvasPages === 'function') context.subscriptions.push(ws.onDidChangeCanvasPages(() => stUnitPagesTouched(token)));
  if (typeof ws.onDidMoveFiles === 'function') context.subscriptions.push(ws.onDidMoveFiles((moves) => { void stUnitFollowMoves(moves, token); }));
}

/** Forget it all (deactivate). */
function stUnitsReset() {
  clearTimeout(_stUnitPagesTimer);
  _stUnitPages = null;
  _stUnitPagesAsk = null;
  _stUnitPagesSeq += 1;
  _stUnitWanted = false;
}
