// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 21c: HIS QUESTIONS DATABASE — a source, one way in
// ═══════════════════════════════════════════════════════════════════════════════
//
// Study is a harness over what he has. A subject's Questions database (the
// one an older build made with it, or one of his he attached with Attach
// Questions Database…) stays where his questions come from: on each run of
// the import, a row with a title is a question of the subject's bank (by the
// row it is, st_questions.provider_ref), its words and answer as the row
// says them, its paper as the row's paper column names it (a relation to the
// Units rows a paper came from, or the paper's name). Nothing is ever written
// back: what he answers is counted on the question's own row in Study's file.
//
//   new row        a question, tied to its paper by id (stQuestionsTiePapers)
//   changed row    its words and answer follow, unless he edited the question
//                  in Study (his edit stays); a paper changed re-ties it
//   row gone       no longer asked (put aside as `subject:<id>:gone`): it
//                  comes back as itself, with its answers, if the row does
//   in the Trash   nothing is read or put aside until it is back
//
// Its counts (Attempts, Correct, Last Result) are carried once by
// stRecImportQuestions (21-record-import.js); a row's counts are not followed.

/**
 * A subject's mapping against its Questions database's columns as they are
 * now (`columns`, as the door gives them): { names, gone, next }. `names`:
 * the column each role is read from by the name it has now, '' for none. A
 * mapped column is found by its id (a column he renamed is still his
 * answer), by its name only when the mapping has no id. A role he set to Not
 * used (null) reads nothing. A mapping with no role at all (an older
 * subject's) reads each role from the column with its usual name. `gone`:
 * the roles whose column is no longer there; what Study holds for them is
 * left as it was, never blanked. `next`: the mapping with each name as the
 * column has it now, when one changed; else null.
 */
function stRecQuestionColumns(subject, columns) {
  const cols = (columns || []).filter((c) => c && c.type !== 'title' && c.name);
  const m = subject.mapping && typeof subject.mapping === 'object' ? subject.mapping : {};
  const legacy = !ST_SUBJECT_ROLES.some((role) => role in m);
  const names = {};
  const gone = {};
  let next = null;
  for (const role of ST_SUBJECT_ROLES) {
    names[role] = '';
    gone[role] = false;
    const raw = legacy ? { name: ST_SUBJECT_ROLE_LABELS[role] } : typeof m[role] === 'string' ? { name: m[role] } : m[role];
    if (!raw || typeof raw !== 'object' || (!raw.id && !raw.name)) continue;
    const c = raw.id ? cols.find((x) => String(x.id) === String(raw.id)) : cols.find((x) => stSubjectSameName(x.name, raw.name));
    if (!c) { gone[role] = true; continue; }
    names[role] = String(c.name);
    if (!legacy && (raw.name !== c.name || (c.id && raw.id !== c.id))) { next = next || { ...m }; next[role] = { id: c.id, name: c.name }; }
  }
  return { names, gone, next };
}

/**
 * Bring the subject's questions in from its Questions database. Returns
 * { changed, partial } (partial: why the database could not be read).
 */
async function stRecQuestionsFollow(subject, token) {
  const none = { changed: false, partial: '' };
  if (!subject.questionsDb) return none;
  const door = stSubjectDoor();
  const there = await stRecImportDb(door, subject.questionsDb, 'Questions database');
  if (there.reason) return { changed: false, partial: there.reason };
  const rows = await door.listRows(subject.questionsDb).catch(() => null);
  if (!stIsCurrent(token)) throw stStoppedError();
  if (!rows) return none;
  const columns = (there.info && there.info.columns) || [];
  const { names, gone, next } = stRecQuestionColumns(subject, columns);
  // A column he renamed: the mapping keeps its name now.
  if (next) { await db.run('UPDATE st_subjects SET mapping_json = ? WHERE id = ?', [stJsonCol(next, '{}'), subject.id]); subject.mapping = next; }
  const unitColumn = names.unit ? columns.find((c) => c.name === names.unit && c.type !== 'title') || null : null;
  const relation = !!unitColumn && unitColumn.type === 'relation';
  // A relation names rows: the paper that came from a row goes by the name it has now on the record, another row by its title.
  const titleById = new Map();
  if (relation) {
    const linked = String((unitColumn.config || {}).databaseId || subject.unitsDb || '');
    if (linked) { try { for (const r of (await door.listRows(linked)) || []) titleById.set(String(r.pageId), String(r.title || '')); } catch { /* gone: its rows name no paper */ } }
    for (const p of await stRecPapers(subject.id, { removed: true })) if (p.srcRow) titleById.set(p.srcRow, p.name);
  }
  const items = stSubjectItems(rows, names, titleById, relation);
  // A paper cell that names rows no longer read (Units in the Trash): the question keeps the paper it had.
  const cellOf = new Map(rows.map((r) => [String(r.pageId), unitColumn ? (r.values || {})[unitColumn.name] : null]));
  for (const it of items) {
    const cell = cellOf.get(it.ref);
    if (!it.unit && cell !== null && cell !== undefined && cell !== '' && !(Array.isArray(cell) && !cell.length)) it.keepPaper = true;
    // A mapped column he deleted: the answer and the paper Study holds stay.
    if (gone.unit) it.keepPaper = true;
    if (gone.answer) it.keepAnswer = true;
  }
  return { changed: await stRecQuestionsIngest(subject, items), partial: '' };
}

/** The questions of a subject follow its rows (stSubjectItems): returns whether anything changed. */
async function stRecQuestionsIngest(subject, items) {
  const pid = stSubjectProviderId(subject.id);
  const existing = await db.all('SELECT id, stem, answer, format, provider_id, provider_ref, rubric_origin, bank_id, edited FROM st_questions WHERE provider_id IN (?, ?) ORDER BY id', [pid, `${pid}:gone`]);
  const byRef = new Map();
  const goneByRef = new Map();
  for (const r of existing) {
    const ref = stProviderRefOf({ providerRef: r.provider_ref });
    if (r.provider_id === pid) byRef.set(ref, r);
    else if (!goneByRef.has(ref)) goneByRef.set(ref, r);
  }
  const now = stNow();
  const ops = [];
  const insertSql = `INSERT INTO st_questions (${ST_QUESTION_COLS.join(', ')}) VALUES (${stPlaceholders(ST_QUESTION_COLS)})`;
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.ref)) continue;
    seen.add(item.ref);
    const live = byRef.get(item.ref);
    const prior = live || goneByRef.get(item.ref);
    const paper = item.keepPaper && prior ? String(stQuestionMeta({ providerRef: prior.provider_ref }).paper || '') : item.unit;
    const answer = item.keepAnswer && prior ? String(prior.answer || '') : item.answer;
    const mapped = stImportedToQuestion({ kind: item.kind, question: item.question, answer, paper }, { origin: 'provider', bankId: subject.bankId, providerId: pid, ref: item.ref });
    if (!prior) { ops.push({ sql: insertSql, params: stQuestionParams(mapped, now) }); continue; }
    const paperMoved = String(stQuestionMeta({ providerRef: prior.provider_ref }).paper || '') !== String(stQuestionMeta({ providerRef: mapped.providerRef }).paper || '');
    const sets = [];
    const params = [];
    // His edit in Study stays: only a question he left as it came follows its row's words.
    const words = !prior.edited && (prior.stem !== mapped.stem || String(prior.answer || '') !== mapped.answer || prior.format !== mapped.format);
    if (words) {
      sets.push('stem = ?', 'answer = ?', 'format = ?', 'origin_label = ?');
      params.push(mapped.stem, mapped.answer, mapped.format, mapped.originLabel);
      // A changed answer drops a rubric made from the old one (an examiner's report keeps its own).
      if (String(prior.answer || '') !== mapped.answer && prior.rubric_origin !== 'report') {
        sets.push("rubric_json = '[]'", "rubric_origin = ''");
        if (typeof _stTypedRubrics !== 'undefined') _stTypedRubrics.delete(prior.id);
      }
    }
    if (prior.provider_ref !== mapped.providerRef) { sets.push('provider_ref = ?'); params.push(mapped.providerRef); }
    if (paperMoved) sets.push('paper_id = 0');
    if (Number(prior.bank_id) !== Number(subject.bankId) || !live) { sets.push('bank_id = ?'); params.push(subject.bankId); }
    if (!live) { sets.push('provider_id = ?', 'hidden = 0'); params.push(pid); }
    if (sets.length) ops.push({ sql: `UPDATE st_questions SET ${sets.join(', ')} WHERE id = ?`, params: [...params, prior.id] });
  }
  // A row that is gone is no longer asked; its question stays for the sessions that asked it.
  for (const [ref, r] of byRef) if (!seen.has(ref)) ops.push({ sql: 'UPDATE st_questions SET provider_id = ?, bank_id = 0, hidden = 1 WHERE id = ?', params: [`${pid}:gone`, r.id] });
  if (!ops.length) return false;
  await db.runAll(ops);
  await db.run('UPDATE st_banks SET count = (SELECT COUNT(*) FROM st_questions WHERE provider_id = ?) WHERE id = ?', [pid, subject.bankId]);
  await stQuestionsTiePapers();
  return true;
}

/**
 * The papers a subject's questions name (its database's Paper column, as
 * stRecQuestionsFollow read it) that the subject has under no name: each made
 * once, in the order the questions first name them, after the papers it has
 * (a syllabus's come first), and the questions tied to them by name. A paper
 * of that name already there, removed ones too, is left as it is: never made
 * twice, never put back. Run when a database is attached (New Subject, Attach
 * Questions Database…). Returns whether any was made.
 */
async function stRecPapersFromQuestionNames(subject) {
  const have = await stRecPapers(subject.id, { removed: true });
  const names = [];
  for (const q of await db.all('SELECT provider_ref FROM st_questions WHERE provider_id = ? ORDER BY id', [stSubjectProviderId(subject.id)])) {
    const name = String(stQuestionMeta({ providerRef: q.provider_ref }).paper || '').trim();
    if (!name || names.some((n) => stSubjectSameName(n, name)) || stProgressMatch(have.map((p) => ({ name: p.name, also: p.alsoCalled })), [{ label: name }]).matched.some((m) => m.length)) continue;
    names.push(name);
  }
  if (!names.length) return false;
  const last = have.reduce((m, p) => Math.max(m, Number(p.ord) || 0), 0);
  for (let i = 0; i < names.length; i++) await stRecPaperUpsert(subject.id, { name: names[i], ord: last + i + 1 });
  await stQuestionsTiePapers();
  stRecordChanged('papers');
  return true;
}

/** The Questions databases heard, by database id: a change there asks for an import run. */
const _stRecQuestionWatch = new Map();

/** Hear each subject's Questions database (and stop hearing one no subject names now). */
async function stRecQuestionsHear(token) {
  const door = stSubjectDoor();
  if (!door || typeof door.onDidChange !== 'function' || !stIsCurrent(token)) return;
  const want = new Set((await db.all("SELECT questions_db FROM st_subjects WHERE questions_db <> ''")).map((r) => String(r.questions_db)));
  for (const [id, sub] of [..._stRecQuestionWatch]) if (!want.has(id)) { try { sub.dispose(); } catch { /* the door's own */ } _stRecQuestionWatch.delete(id); }
  for (const id of want) {
    if (_stRecQuestionWatch.has(id)) continue;
    let sub = null;
    try { sub = door.onDidChange(id, () => stRecordImportSoon(token)); } catch { sub = null; }
    if (sub) _stRecQuestionWatch.set(id, sub);
  }
}

function stRecQuestionsUnhear() {
  for (const sub of _stRecQuestionWatch.values()) { try { sub.dispose(); } catch { /* the door's own */ } }
  _stRecQuestionWatch.clear();
}

/**
 * Attach Questions Database…: one of his databases becomes where the
 * subject's questions come from (the subject's id; else the one Papers
 * shows, else the only one, else his pick; the database's id, else his
 * pick). Its columns are read as New Subject read them (the answer, the
 * paper, his counts), and its counts are carried once. Returns whether one
 * was attached.
 */
async function stCmdAttachQuestions(arg, dbId) {
  const s = arg != null && arg !== '' ? await stPickSubject(arg) : await stPickSubject(null, 'Attach questions to which subject?');
  if (!s) return false;
  const door = stSubjectDoor();
  if (!door) { await _api.window.showInformationMessage('Databases cannot be read here: the canvas is not running.'); return false; }
  let id = String(dbId || '');
  if (!id) {
    const list = ((await door.list()) || []).filter((d) => d && d.id);
    if (!list.length) { await _api.window.showInformationMessage('No databases in your pages yet.'); return false; }
    const pick = await _api.window.showQuickPick(list.map((d) => ({ label: String(d.title || 'Untitled'), id: String(d.id) })), { placeholder: `The database of ${s.name}'s questions: a row a question` });
    if (!pick) return false;
    id = pick.id;
  }
  const got = await stAttachQuestionsTo(s.id, id, null);
  if (got.error) { await _api.window.showInformationMessage(got.error); return false; }
  await _api.window.showInformationMessage(`${got.title} attached to ${s.name}: ${got.n} ${got.n === 1 ? 'question' : 'questions'}${got.read.length ? `, ${got.read.join(', ')}` : ''}. New rows come in as questions; nothing is written to it.`);
  return true;
}

/** Whether database `id` can be read as a subject's questions: '' when it can, else why not. */
async function stQuestionsDbProblem(id) {
  const door = stSubjectDoor();
  if (!door) return 'Databases cannot be read here: the canvas is not running.';
  const info = await door.get(String(id)).catch(() => null);
  return !info || info.trashed ? 'That database cannot be read: it is gone or in the Trash.' : '';
}

/**
 * Database `id` becomes where subject `subjectId`'s questions come from
 * (Attach Questions Database…, and New Subject given one). `names`: the
 * column standing for each role, by name, as New Subject's sheet mapped them
 * ('' for one not used); null to read them as the sheet would guess. Its rows
 * come in, its counts are carried once, and it is heard from now on.
 * Returns { title, n, read } (read: "answer from Model Answer", …), or { error }.
 */
async function stAttachQuestionsTo(subjectId, id, names) {
  const door = stSubjectDoor();
  const problem = await stQuestionsDbProblem(id);
  if (problem) return { error: problem };
  const info = await door.get(String(id));
  const columns = info.columns || [];
  const chosen = names && typeof names === 'object' ? names : stSubjectGuessMapping(columns);
  const mapping = {};
  for (const role of ST_SUBJECT_ROLES) {
    const c = chosen[role] ? columns.find((x) => x.name === chosen[role] && x.type !== 'title') : null;
    // Not used is kept as null, so it is never read from a column with the role's usual name.
    mapping[role] = c ? { id: c.id, name: c.name } : null;
  }
  await db.run('UPDATE st_subjects SET questions_db = ?, mapping_json = ?, questions_at = 0 WHERE id = ?', [String(id), stJsonCol(mapping, '{}'), Number(subjectId)]);
  await stSubjectsLoad();
  const subject = (_stSubjectList.find((x) => x.id === Number(subjectId))) || null;
  if (!subject) return { error: 'That subject is no longer in Study.' };
  const token = stActivation();
  await stRecQuestionsFollow(subject, token);
  await stRecPapersFromQuestionNames(subject);
  await stRecImportQuestions(subject, token);
  await stRecQuestionsHear(token);
  const n = Number((await db.get('SELECT COUNT(*) AS n FROM st_questions WHERE provider_id = ?', [stSubjectProviderId(subject.id)])).n) || 0;
  _emitDataChanged();
  stRecordChanged('questions');
  return { title: String(info.title || 'The database'), n, read: ST_SUBJECT_ROLES.filter((r) => mapping[r]).map((r) => `${ST_SUBJECT_ROLE_LABELS[r].toLowerCase()} from ${mapping[r].name}`) };
}
