// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 27: SUBJECTS — on Study's own record
// ═══════════════════════════════════════════════════════════════════════════════
//
// A subject is a row of st_subjects with its papers and their files in
// st_papers and st_paper_files (21-record.js). New Subject… writes them here
// and makes no canvas page and no database: a canvas database is made only
// when he asks for one (Export to a Database…, 27-export.js). A subject an
// older build kept in canvas databases is carried into the record once by
// 21-record-import.js, through the canvas's door, and is the record's from
// then on.
//
// Its questions are rows of st_questions (its bank, kind 'subject'): what a
// session's answers come to (attempts, right, the last result) is written on
// the question's own row (migration study_015), and the session's time to
// the work log (st_work_log). Nothing here runs while Study is off.

/** The canvas's door to its databases, or null on a host without one. */
function stSubjectDoor() {
  return _api && _api.canvas && _api.canvas.databases ? _api.canvas.databases : null;
}

const stSubjectProviderId = (id) => `subject:${Number(id) || 0}`;

function stRowToSubject(row) {
  return {
    id: row.id,
    name: row.name,
    pageId: row.page_id || '',
    unitsDb: row.units_db || '',
    questionsDb: row.questions_db || '',
    logDb: row.log_db || '',
    notesDb: row.notes_db || '',
    materialsDb: row.materials_db || '',
    exportDb: row.export_db || '',
    syllabusPath: row.syllabus_path || '',
    sourcesFolder: row.sources_folder || '',
    mapping: stParseJson(row.mapping_json, {}) || {},
    bankId: row.bank_id || 0,
    createdAt: row.created_at || 0,
  };
}

async function stListSubjects() {
  return (await db.all('SELECT * FROM st_subjects ORDER BY created_at, id')).map(stRowToSubject);
}

/** The subjects as last read, for what is asked without waiting (a tab's name, the column, a pick). */
let _stSubjectList = [];

/** Read the subjects again; resolves whether anything differs. */
async function stSubjectsLoad() {
  const next = await stListSubjects();
  const same = JSON.stringify(next) === JSON.stringify(_stSubjectList);
  _stSubjectList = next;
  return !same;
}

/** The subjects as the column and the picks show them: [{ id, name, subject }]. */
function stSubjectsShown() {
  return _stSubjectList.map((subject) => ({ id: subject.id, name: subject.name, subject }));
}

/** Is this bank a subject's (shown under its subject, not under Question banks)? */
function stIsSubjectBank(bank) {
  return !!bank && bank.kind === 'subject';
}

/** The scope of a session over a subject, or over one of its papers. */
function stSubjectScope(subject, unit = '') {
  const scope = { kind: 'bank', bankIds: [subject.bankId], materialIds: [], label: unit ? `${subject.name} · ${unit}` : subject.name };
  if (unit) scope.unit = unit;
  return scope;
}

/**
 * A fixed scope's questions narrowed to its paper, when it names one, and to
 * one state of their last result (`scope.result`, one of the four progress
 * states), as the questions' own rows hold it now. The paper is its id
 * (`scope.paperId`): a question tied to it is its, whatever the paper is
 * called now; a question tied to none counts by the paper name it asks
 * under. A scope saved with a name alone (`scope.unit`) goes by the name.
 */
function stScopeUnitFilter(scope, questions) {
  const unit = scope && scope.unit ? String(scope.unit) : '';
  const paperId = Number(scope && scope.paperId) || 0;
  const named = (q) => !!unit && stSubjectSameName(stQuestionMeta(q).paper, unit);
  const ofUnit = paperId ? (questions || []).filter((q) => (Number(q.paperId) ? Number(q.paperId) === paperId : named(q)))
    : unit ? (questions || []).filter(named) : (questions || []);
  const result = scope && scope.result ? String(scope.result) : '';
  if (!result) return ofUnit;
  if (!ST_PROGRESS_STATES.includes(result)) return [];
  return ofUnit.filter((q) => stProgressQuestionState(q.lastResult || '', (Number(q.attempts) || 0) > 0) === result);
}

/** A folder named for a subject as a whole path (one inside the workspace is read from its root). */
function stSubjectFolderPath(folder) {
  let p = String(folder || '').trim();
  if (!p) return '';
  if (!/^([a-zA-Z]:[\\/]|[\\/]|file:)/.test(p)) p = `${stWorkspaceRoot().replace(/[\\/]$/, '')}/${p}`;
  return stFsPathOf(p);
}

/** The entries of a folder (an absolute path, or one inside the workspace), [] when it cannot be read. */
async function stSubjectFolderListing(folder) {
  const fs = _api.workspace && _api.workspace.fs;
  const p = stSubjectFolderPath(folder);
  if (!p || !fs || typeof fs.readdir !== 'function') return [];
  try { return (await fs.readdir(stUriOf(p))) || []; } catch { return []; }
}

/** What a file of the whole exam is in the record, by the kind the sheet placed it as. */
const ST_SUBJECT_WHOLE_KIND = { workbook: 'problems', cookbook: 'recipes', cards: 'cards', exam: 'exam' };

/**
 * New Subject on the record: the subject, its papers in the syllabus's order
 * with their sections, each paper's files as the sheet placed them, and the
 * whole exam's files (paper 0). Without a syllabus, a paper per subfolder or
 * file of the first materials folder. No canvas page and no database is made.
 * Given `questionsDb` (one of his databases, a row a question) with
 * `mapping` (its column for each role, by name; null to guess), its questions
 * come from there, one way in (stAttachQuestionsTo). Returns the subject.
 */
async function stCreateSubjectRecord({ name, folder = '', syllabus = null, syllabusPath = '', placed = null, questionsDb = '', mapping = null, dirs = null }) {
  const title = String(name || '').trim();
  if (!title) throw new Error('Give the subject a name.');
  // A database that cannot be read stops it before anything is made.
  const qdb = String(questionsDb || '');
  const problem = qdb ? await stQuestionsDbProblem(qdb) : '';
  if (problem) throw new Error(problem);
  const bank = await stInsertBank({ name: title, kind: 'subject', providerId: '', count: 0 });
  const now = stNow();
  const res = await db.run('INSERT INTO st_subjects (name, sources_folder, bank_id, created_at, syllabus_path, imported_at, guides_folder, source_folder) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [title, String(folder || '').trim(), bank.id, now, String(syllabusPath || ''), now || 1, (dirs && dirs.guides) || '', (dirs && dirs.source) || '']);
  const sid = Number(res.lastInsertRowid);
  await db.run('UPDATE st_banks SET provider_id = ? WHERE id = ?', [stSubjectProviderId(sid), bank.id]);
  const guides = [];
  const papers = syllabus ? stSyllabusPapers(syllabus) : [];
  if (papers.length) {
    for (let i = 0; i < papers.length; i++) {
      const p = papers[i];
      const up = await stRecPaperUpsert(sid, { name: p.name, section: p.section || '', ord: i + 1, sourceUrl: p.source || '' });
      const mine = placed && placed.papers[p.name] ? placed.papers[p.name] : null;
      const files = mine ? ST_MATERIAL_PAPER_KINDS.flatMap((k) => mine[k].map((f) => ({ kind: k, path: f.rel, label: f.name }))) : [];
      if (files.length) await stRecPaperFilesSet(sid, up.id, files);
      for (const f of files) if (f.kind === 'guide' && stMaterialExt(f.label) === 'pdf') guides.push({ paperId: up.id, path: f.path });
    }
    const whole = placed ? ST_MATERIAL_WHOLE_KINDS.flatMap((k) => placed.whole[k].map((f) => ({ kind: ST_SUBJECT_WHOLE_KIND[k] || 'other', path: f.rel, label: f.name }))) : [];
    // One he left without a paper is the whole exam's, not lost.
    for (const f of (placed && placed.loose) || []) whole.push({ kind: 'other', path: f.rel, label: f.name });
    if (whole.length) await stRecPaperFilesSet(sid, 0, whole);
  } else if (folder) {
    const proposed = stSubjectUnitsFromFolder(await stSubjectFolderListing(folder), []);
    const dir = stUnitSlashes(String(folder).trim()).replace(/\/+$/, '');
    for (let i = 0; i < proposed.length; i++) {
      const u = proposed[i];
      const up = await stRecPaperUpsert(sid, { name: u.name, ord: i + 1, alsoCalled: u.also.join(', ') });
      const files = u.files.map((f) => ({ kind: stMaterialPaperKind(f), path: `${dir}/${f}`, label: f }));
      if (files.length) await stRecPaperFilesSet(sid, up.id, files);
    }
  }
  // The import has nothing to carry for a subject made here.
  await db.run("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)", [`subject:${sid}`, now]);
  await stSubjectsLoad();
  stRecordChanged('papers');
  _emitDataChanged();
  // Each guide's pages, read from the PDF behind this (the Guide door says "p. 4 of 30").
  void stSubjectGuidePages(sid, guides);
  if (qdb) {
    const got = await stAttachQuestionsTo(sid, qdb, mapping && typeof mapping === 'object' ? mapping : null);
    if (got.error) throw new Error(got.error);
  }
  return stRowToSubject(await db.get('SELECT * FROM st_subjects WHERE id = ?', [sid]));
}

/** Fill the pages of guides that have none, from their PDFs. */
async function stSubjectGuidePages(subjectId, guides, token = stActivation()) {
  let changed = false;
  for (const g of guides || []) {
    if (!stIsCurrent(token)) return;
    const pages = await stGuidePagesOf(stSubjectFolderPath(g.path)).catch(() => 0);
    if (!pages || !stIsCurrent(token)) continue;
    const r = await db.run("UPDATE st_paper_files SET pages = ? WHERE subject_id = ? AND paper_id = ? AND kind = 'guide' AND path = ? AND pages = 0", [pages, Number(subjectId) || 0, g.paperId, g.path]);
    if (r.changes) changed = true;
  }
  if (changed && stIsCurrent(token)) stRecordChanged('files');
}

/** Remove Subject: Study forgets it (its papers, its bank and the sessions over it, its plans). A database he exported stays. */
async function stRemoveSubject(id) {
  const row = await db.get('SELECT * FROM st_subjects WHERE id = ?', [id]);
  if (!row) return;
  await db.run('DELETE FROM st_subject_marks WHERE subject_id = ?', [id]);
  await db.run('DELETE FROM st_subject_logs WHERE subject_id = ?', [id]);
  await db.run('DELETE FROM st_questions WHERE provider_id IN (?, ?)', [stSubjectProviderId(id), `${stSubjectProviderId(id)}:gone`]);
  if (row.bank_id) await stDeleteBank(row.bank_id);
  await stForgetSubjectPlans(id);
  await db.run('DELETE FROM st_plans WHERE subject_id = ?', [id]);
  await db.run('DELETE FROM st_subjects WHERE id = ?', [id]);
  await stRecSweep();
  await stSubjectsLoad();
  stRecordChanged('papers');
  _emitDataChanged();
}

// ── A session's answers, on the questions' own rows ─────────────────────────

/** The subject a question belongs to (its bank's provider id), or 0. */
const stSubjectOfQuestionRow = (q) => { const m = /^subject:(\d+)(?::gone)?$/.exec(String((q && q.provider_id) || '')); return m ? Number(m[1]) : 0; };

/**
 * Make the questions' rows say what a session's items say: every item with a
 * final verdict has added one attempt to its question, and Correct and Last
 * Result follow the verdict as it stands now (the grader's, or his over it):
 * a verdict changed later corrects the row (st_subject_marks holds what each
 * item added). Then the session's row of each subject's work log. `seconds`
 * is the session's own time when the caller knows it better than the row.
 */
async function stQuestionsReconcile(sessionId, { seconds = 0 } = {}) {
  const session = await stGetSession(sessionId);
  if (!session) return false;
  session.seconds = Math.max(Number(session.seconds) || 0, Number(seconds) || 0);
  // Its time on problems is on the log already, by day and paper (stSheetWorkReport): here it would count twice.
  const onSheets = await db.get('SELECT COALESCE(SUM(seconds), 0) AS s FROM st_sheet_time WHERE session_id = ?', [session.id]);
  session.seconds = Math.max(0, session.seconds - (Number(onSheets && onSheets.s) || 0));
  const ofPaper = session.scope && session.scope.kind === 'quiz' ? Number(session.scope.paperId) || 0 : 0;
  const all = await stListSessionItems(sessionId);
  const qids = [...new Set(all.map((i) => Number(i.questionId)).filter((n) => n > 0))];
  if (!qids.length) return false;
  const byId = new Map((await db.all(`SELECT id, provider_id, provider_ref, paper_id FROM st_questions WHERE id IN (${stPlaceholders(qids)})`, qids)).map((q) => [q.id, q]));
  const marks = new Map((await db.all('SELECT * FROM st_subject_marks WHERE session_id = ?', [sessionId])).map((m) => [m.item_id, m]));
  const subjects = new Map();
  const ops = [];
  for (const item of all) {
    const q = byId.get(item.questionId);
    const sid = q ? stSubjectOfQuestionRow(q) : 0;
    if (!sid) continue;
    if (!subjects.has(sid)) subjects.set(sid, []);
    subjects.get(sid).push(item);
    const result = stSubjectResultOfItem(item);
    const mark = marks.get(item.id);
    if (!result || (mark && mark.result === result)) continue;
    const correct = result === 'right' ? 1 : 0;
    const addCorrect = correct - (mark ? Number(mark.correct) || 0 : 0);
    ops.push({ sql: 'UPDATE st_questions SET attempts = attempts + ?, correct = MAX(0, correct + ?), last_result = ?, last_answered_at = ? WHERE id = ?', params: [mark ? 0 : 1, addCorrect, result, Number(item.answeredAt) || stNow(), q.id] });
    ops.push({ sql: 'INSERT OR REPLACE INTO st_subject_marks (item_id, session_id, subject_id, row_id, correct, result) VALUES (?, ?, ?, ?, ?, ?)', params: [item.id, sessionId, sid, '', correct, result] });
  }
  if (ops.length) await db.runAll(ops);
  for (const [sid, items] of subjects) {
    if (!(await db.get('SELECT id FROM st_subjects WHERE id = ?', [sid]))) continue;
    const want = stSubjectLogValues(session, items, []);
    if (!want) continue;
    await stRecLogUpsert({ subjectId: sid, paperId: ofPaper, day: String(want.values.Date || '').slice(0, 10), source: 'study:session', slot: `session:${session.id}`, kind: 'Questions', tool: 'Study', minutes: want.values.Minutes, items: want.values.Items, right: want.values.Right, origin: 'App' });
  }
  if (ops.length) _emitDataChanged();
  return ops.length > 0;
}

/** The questions of a subject's papers tied to their paper by its name, where they are not yet (a question asks under a paper's name). */
async function stQuestionsTiePapers() {
  const rows = await db.all("SELECT id, provider_id, provider_ref FROM st_questions WHERE paper_id = 0 AND provider_id LIKE 'subject:%'");
  if (!rows.length) return;
  const papers = new Map();
  const ops = [];
  for (const q of rows) {
    const sid = stSubjectOfQuestionRow(q);
    if (!sid) continue;
    if (!papers.has(sid)) papers.set(sid, await stRecPapers(sid, { removed: true }));
    const name = String(stQuestionMeta({ providerRef: q.provider_ref }).paper || '');
    const p = name ? papers.get(sid)[stProgressMatch(papers.get(sid).map((x) => ({ name: x.name, also: x.alsoCalled })), [{ label: name }]).matched.findIndex((m) => m.length)] : null;
    if (p) ops.push({ sql: 'UPDATE st_questions SET paper_id = ? WHERE id = ?', params: [p.id, q.id] });
  }
  if (ops.length) await db.runAll(ops);
}

/** An answer whose write was cut short (the app closed): every session with a final verdict on a subject's question not marked yet. */
async function stQuestionsRecover(token = stActivation()) {
  for (const r of await db.all("SELECT DISTINCT i.session_id AS id FROM st_session_items i JOIN st_questions q ON q.id = i.question_id LEFT JOIN st_subject_marks m ON m.item_id = i.id WHERE q.provider_id LIKE 'subject:%' AND i.status IN ('right', 'wrong') AND m.item_id IS NULL")) {
    if (!stIsCurrent(token)) return;
    await stQuestionsReconcile(r.id);
  }
}

/** Read the subjects, and write each session's answers to its questions as sessions report them, for this activation. */
function registerSubjects(context, token = stActivation()) {
  if (!stIsCurrent(token)) return;
  context.subscriptions.push(bus.on('session', (e) => {
    const sessionId = e && Number(e.sessionId);
    if (!sessionId) return;
    setTimeout(() => {
      if (!stIsCurrent(token)) return;
      stQuestionsReconcile(sessionId, { seconds: e.seconds }).catch((err) => { if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] results could not be kept:', err && err.message); });
    }, 0);
  }));
  context.subscriptions.push(onRecordChanged(() => { stSubjectsLoad().then((changed) => { if (changed && stIsCurrent(token)) _emitDataChanged(); }).catch(() => {}); }));
  stSubjectsLoad()
    .then(async () => {
      if (!stIsCurrent(token)) return;
      _emitDataChanged();
      await stQuestionsTiePapers();
      await stQuestionsRecover(token);
    })
    .catch((err) => { if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] subjects could not be loaded:', err); });
}

/** Forget the subjects as read (deactivate). */
function stSubjectsReset() {
  _stSubjectList = [];
}
