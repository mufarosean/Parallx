// ═══════════════════════════════════════════════════════════════════════════
// SECTION 62f: FOLDERS… — where a subject's study guides and sources are
// ═══════════════════════════════════════════════════════════════════════════
//
// He points at two folders. What is in the first is a study guide, what is in
// the second a source paper, whatever the files are called
// (stMaterialKindIn, 11-syllabus-model.js). New Subject asks the same two; for
// a subject he has, Papers' More Actions does.

/** A drop-down of the workspace's folders; '' goes by the file's name. */
function stFolderChoice(host, { id, label, value, folders, onChange }) {
  const list = value && !folders.includes(value) ? [...folders, value] : folders;
  return _api.ui.createDropdown(host, { id, ariaLabel: label, selected: value || '', items: [{ value: '', label: 'By file name' }, ...list.map((f) => ({ value: f, label: f }))], onChange });
}

const stSamePath = (path) => stFsPathOf(stSubjectFolderPath(String(path || ''))).replace(/\\/g, '/').toLowerCase();

/**
 * Point a subject at its two folders. A file of theirs a paper holds already
 * becomes what its folder says; one not held goes on the paper its name says;
 * a file elsewhere stays as it is. Returns { guides, source (how many files of
 * each are on papers), loose (names of those of no paper), undo }.
 */
async function stSubjectFoldersSet(subjectId, { guides = '', source = '' }) {
  const sid = Number(subjectId) || 0;
  const was = await db.get('SELECT guides_folder, source_folder FROM st_subjects WHERE id = ?', [sid]);
  if (!was) return null;
  const papers = await stRecPapers(sid);
  const held = await db.all('SELECT * FROM st_paper_files WHERE subject_id = ?', [sid]);
  const byPath = new Map(held.filter((f) => f.path).map((f) => [stSamePath(f.path), f]));
  const dirs = { guides, source };
  const roots = [guides, source].filter(Boolean);
  const files = (roots.length ? await stWorkspaceFilesUnder(roots) : []).filter((f) => ['pdf', 'md', 'markdown', 'docx', 'txt'].includes(stMaterialExt(f.name)) && !stMaterialWholeKind(f.name));
  const ops = [{ sql: 'UPDATE st_subjects SET guides_folder = ?, source_folder = ? WHERE id = ?', params: [guides, source, sid] }];
  const back = []; const loose = []; const count = { guide: 0, source: 0 }; const fresh = [];
  for (const f of files) {
    const kind = stMaterialKindIn(f, dirs);
    const have = byPath.get(stSamePath(f.rel));
    if (have) {
      if (!Number(have.paper_id)) continue;
      if (kind in count) count[kind] += 1;
      if (have.kind !== kind) { ops.push({ sql: 'UPDATE st_paper_files SET kind = ? WHERE id = ?', params: [kind, have.id] }); back.push({ sql: 'UPDATE st_paper_files SET kind = ? WHERE id = ?', params: [have.kind, have.id] }); }
      if (kind === 'guide' && !Number(have.pages)) fresh.push({ paperId: have.paper_id, path: have.path, name: f.name });
      continue;
    }
    const name = stMaterialPaperOf(f.name, papers);
    const paper = name ? papers.find((p) => p.name === name) : null;
    if (!paper) { loose.push(f.name); continue; }
    if (kind in count) count[kind] += 1;
    ops.push({ sql: "INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (?, ?, ?, ?, '', ?, 0, (SELECT COALESCE(MAX(ord), -1) + 1 FROM st_paper_files WHERE subject_id = ? AND paper_id = ?))", params: [sid, paper.id, kind, f.rel, f.name, sid, paper.id] });
    back.push({ sql: 'DELETE FROM st_paper_files WHERE subject_id = ? AND paper_id = ? AND path = ?', params: [sid, paper.id, f.rel] });
    if (kind === 'guide') fresh.push({ paperId: paper.id, path: f.rel, name: f.name });
  }
  await db.runAll(ops);
  await stSubjectsLoad();
  stRecordChanged('files');
  void stSubjectGuidePages(sid, fresh.filter((f) => stMaterialExt(f.name) === 'pdf').map((f) => ({ paperId: f.paperId, path: f.path }))).catch(() => {});
  return {
    guides: count.guide, source: count.source, loose,
    undo: async () => {
      await db.runAll([{ sql: 'UPDATE st_subjects SET guides_folder = ?, source_folder = ? WHERE id = ?', params: [was.guides_folder, was.source_folder, sid] }, ...back]);
      await stSubjectsLoad();
      stRecordChanged('files');
    },
  };
}

let _stFoldersAsk = null;

/** Folders…: the two folders of a subject; 'confirm' is the dialog's own Save. */
async function stCmdFolders(arg) {
  if (arg === 'confirm') {
    const ask = _stFoldersAsk;
    if (!ask || ask.busy) return false;
    if (ask.guides && ask.guides === ask.source) { ask.why.textContent = 'Choose two different folders.'; return false; }
    ask.busy = true;
    try {
      const r = await stSubjectFoldersSet(ask.subjectId, ask);
      ask.dialog.close();
      if (!r) return false;
      const words = `${stLayN(r.guides, 'study guide')} and ${stLayN(r.source, 'source')} on the papers.`;
      stSay(words);
      _api.ui.showUndoToast({ message: words, undo: r.undo });
      if (r.loose.length) void _api.window.showInformationMessage(`On no paper, by name: ${r.loose.slice(0, 5).join(', ')}${r.loose.length > 5 ? ` and ${r.loose.length - 5} more` : ''}. Attach Guide… and Attach Source… are in a paper's More Actions.`);
      return true;
    } catch (err) {
      ask.busy = false;
      if (!stIsStopped(err)) ask.why.textContent = stSentence(stErrText(err));
      return false;
    }
  }
  const subject = await stPickSubject(arg, 'The folders of which subject?');
  if (!subject) return false;
  const [row, folders] = await Promise.all([db.get('SELECT guides_folder, source_folder, sources_folder FROM st_subjects WHERE id = ?', [subject.id]), stWorkspaceFolders()]);
  // Where nothing is said yet, the folders his files are in say it.
  const found = row.guides_folder || row.source_folder ? null : stSetupDirsOf(await stWorkspaceFilesUnder([row.sources_folder && !/^([A-Za-z]:|[\\/])/.test(row.sources_folder) ? row.sources_folder : '']));
  const ui = _api.ui;
  const own = [];
  if (_stFoldersAsk) _stFoldersAsk.dialog.close();
  const ask = { subjectId: subject.id, guides: found ? found.guides : row.guides_folder, source: found ? found.source : row.source_folder, busy: false, dialog: null, why: null };
  ask.dialog = ui.showDialog({
    id: 'study.folders', title: 'Folders', form: true, primary: { label: 'Save', command: 'study.folders', args: ['confirm'] },
    onClose: () => { if (_stFoldersAsk === ask) _stFoldersAsk = null; for (const d of own) d.dispose(); },
  });
  _stFoldersAsk = ask;
  const form = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__form' });
  for (const [key, label] of [['guides', 'Study guides'], ['source', 'Source papers']]) {
    const line = ui.createBlock(form, 'div', { className: 'st-camp__row' });
    ui.createBlock(line, 'span', { className: 'st-ask__label', text: label, attrs: { 'aria-hidden': 'true' } });
    own.push(stFolderChoice(ui.createBlock(line, 'div', { className: 'st-camp__cell' }), { id: `study.folders.${key}`, label, value: ask[key], folders, onChange: (v) => { ask[key] = v; ask.why.textContent = ''; } }));
  }
  ask.why = ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  const first = own[0].element; (first.querySelector('button') || first).focus();
  return true;
}
