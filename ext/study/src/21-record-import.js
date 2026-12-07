// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 21b: THE RECORD'S IMPORT — what was kept before, carried over
// ═══════════════════════════════════════════════════════════════════════════════
//
// Fills Study's own record (21-record.js) from where things were kept: a
// subject's Units, Notes, Materials and Work Log databases and a plan's four
// (read through the door, by way of what 27-subjects.js and 29-plans.js have
// read), and Study's own st_task_marks, st_task_moves, st_work_rows and
// st_subject_logs. It only reads the canvas: no page or database is made,
// written or deleted here.
//
//   papers   once (st_subjects.papers_at), whatever the state of the other
//            databases: a Units row is a paper (by src_row), its Material
//            cell the paper's files, its Notes row the notes page. While Units
//            is gone or in the Trash, the papers its questions name, once.
//            From then on the papers are his to change on Papers; nothing is
//            pulled over them again.
//   files    the whole exam's files from Materials, once (files_at).
//   log      the Work Log's rows, by the row they came from (src_row). A row
//            of a ticked task comes over once: from then on a tick's row is
//            the record's own.
//   plans    once each, when 29-plans.js has read the plan and nothing is
//            waiting to be read again: its dates, the week rule, its phases
//            and breaks, the days that differ from the rule, and every day's
//            Tasks, one row a task (stTodayParts, stTodayTarget,
//            stTodayMinutes), with the ticks and the moves kept the old way.
//            All of it in one batch that sets imported_at, keyed by
//            legacy_key: a second run changes nothing.
//
// A database missing or in the Trash: what Study's own tables hold comes over
// (ticks with their words, moves, the log values Study last wrote, paper
// names from the questions), st_import says 'partial' with the reason, and
// the import runs again when anything changes, for the parts not carried yet.

/** The import's run in order, its timer and how often it has waited for a plan to be read. */
const _stRecImport = { chain: Promise.resolve(), timer: 0, waits: 0 };

const ST_REC_IMPORT_WAITS = 80;
/** How long an old plan must have been left alone before the record takes it, when the import runs by itself (ms): its tasks are placed again as the tools' counts arrive. */
const ST_REC_IMPORT_QUIET = 2500;

async function stRecImportNote(key, state, note = '') {
  const was = await db.get('SELECT state, note FROM st_import WHERE key = ?', [key]);
  if (was && was.state === state && was.note === note) return false;
  await db.run('INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, ?, ?, ?)', [key, state, note, stNow()]);
  return true;
}

/** A database through the door: { info, reason } ('' when it can be read). */
async function stRecImportDb(door, id, what) {
  if (!door) return { info: null, reason: 'This version of Parallx has no canvas databases to read.' };
  if (!id) return { info: null, reason: `It has no ${what}.` };
  let info = null;
  try { info = await door.get(id); } catch { info = null; }
  if (!info) return { info: null, reason: `Its ${what} is gone.` };
  if (info.trashed) return { info, reason: `Its ${what} is in the Trash.` };
  return { info, reason: '' };
}

/** The slot of a ticked task's log row kept the old way ('task:<plan>|<date>|<task id>'): the task's own once it is in the record. */
async function stRecImportTaskSlot(legacySlot) {
  const legacy = String(legacySlot).replace(/^task:/, '');
  const planId = Number(legacy.split('|')[0]) || 0;
  const t = await db.get('SELECT id FROM st_tasks WHERE plan_id = ? AND legacy_key = ?', [planId, legacy]);
  return t ? `task:${t.id}` : `task:${legacy}`;
}

/** One Work Log row (its cells by name) as a row of st_work_log, or null when it has no day. */
function stRecImportLogEntry(values, paperBySrc) {
  const raw = stPlanCell(values, 'Date');
  const zoned = typeof raw === 'string' && /T.*(Z|[+-]\d{2}:?\d{2})$/.test(raw);
  const day = zoned ? stPlanLocalDate(raw) : stPlanDateOf(raw);
  if (!day) return null;
  const units = stWorkCellKey('Unit', stPlanCell(values, 'Unit'));
  const right = stPlanCell(values, 'Right');
  return {
    day, paperId: units.map((u) => paperBySrc.get(u)).find(Boolean) || 0,
    minutes: stPlanHours(stPlanCell(values, 'Minutes')), items: Math.max(0, Math.floor(Number(stPlanCell(values, 'Items')) || 0)),
    right: right === null || right === undefined || right === '' ? null : Math.max(0, Math.floor(Number(right) || 0)),
    kind: stSubjectText(stPlanCell(values, 'Kind')), tool: stSubjectText(stPlanCell(values, 'Tool')), origin: stSubjectText(stPlanCell(values, 'Origin')) || 'App',
  };
}

/**
 * One subject an older build kept in canvas databases: its papers and their
 * files pulled from the canvas, its Work Log carried over, once. Returns { changed, partial (the reason, '' when whole),
 * waiting (its databases are not read yet) }.
 */
async function stRecImportSubject(row, token) {
  const subject = stRowToSubject(row);
  // His Questions database is where its questions come from: new rows in, each run (21-record-questions.js).
  const f = await stRecQuestionsFollow(subject, token);
  // What the subject's questions came to, as its Questions database held it (his own counts with Study's): once.
  const q = await stRecImportQuestions(subject, token);
  const asked = { changed: f.changed || q.changed, partial: f.partial || q.partial };
  if (!subject.unitsDb) return { ...asked, waiting: false };
  const p = await stRecImportPapers(row, subject, token);
  // Questions that came in before their papers did: tied now.
  if (p.changed) await stQuestionsTiePapers();
  return { changed: asked.changed || p.changed, partial: [p.partial, asked.partial].filter(Boolean).join(' '), waiting: false };
}

/**
 * A question's attempts, correct answers and last result as its row of the
 * subject's Questions database says them (the columns the subject mapped,
 * else their usual names), onto the question's own row in Study's file;
 * once (st_subjects.questions_at). A row with nothing in those columns leaves
 * what Study's own answers came to (study_015). The canvas held his counts
 * with every answer Study wrote there (a mark with its row); the answers
 * Study counted only on the record (a mark with no row: each one since the
 * switch) are added to it, never lost, so the carry may come late (the
 * database in the Trash, then restored) and in any order with
 * stQuestionsRecover. Returns { changed, partial }.
 */
async function stRecImportQuestions(subject, token) {
  const none = { changed: false, partial: '' };
  if (!subject.questionsDb) return none;
  const was = await db.get('SELECT questions_at FROM st_subjects WHERE id = ?', [subject.id]);
  if (!was || Number(was.questions_at)) return none;
  const door = stSubjectDoor();
  const there = await stRecImportDb(door, subject.questionsDb, 'Questions database');
  if (there.reason) return { changed: false, partial: there.reason };
  const rows = (await door.listRows(subject.questionsDb).catch(() => null)) || null;
  if (!stIsCurrent(token)) throw stStoppedError();
  if (!rows) return none;
  const byRow = new Map(rows.map((r) => [String(r.pageId), r.values || {}]));
  // Each role by its column's id (a renamed one is still his); one Not used or deleted reads nothing, so what Study holds stays.
  const { names } = stRecQuestionColumns(subject, (there.info && there.info.columns) || []);
  const cell = (v, role) => { const k = names[role] ? Object.keys(v).find((c) => stSubjectSameName(c, names[role])) : undefined; return k ? v[k] : undefined; };
  const empty = (x) => x === undefined || x === null || x === '';
  const pid = stSubjectProviderId(subject.id);
  // What Study counted that the canvas never held: its marks with no row.
  const own = new Map((await db.all("SELECT i.question_id AS qid, COUNT(*) AS n, COALESCE(SUM(m.correct), 0) AS c FROM st_subject_marks m JOIN st_session_items i ON i.id = m.item_id WHERE m.subject_id = ? AND m.row_id = '' GROUP BY i.question_id", [subject.id])).map((r) => [Number(r.qid), { n: Number(r.n) || 0, c: Number(r.c) || 0 }]));
  const ops = [];
  for (const qr of await db.all('SELECT id, provider_ref, attempts, correct, last_result, last_answered_at FROM st_questions WHERE provider_id IN (?, ?)', [pid, `${pid}:gone`])) {
    const v = byRow.get(stProviderRefOf({ providerRef: qr.provider_ref }));
    if (!v) continue;
    const a = cell(v, 'attempts'); const c = cell(v, 'correct'); const r = cell(v, 'lastResult'); const t = cell(v, 'lastAnswered');
    const mine = own.get(Number(qr.id)) || { n: 0, c: 0 };
    // His last answer counted only here is newer than anything the canvas says: it stays the last.
    const lastHere = mine.n > 0;
    const want = {
      attempts: empty(a) ? Number(qr.attempts) : Math.max(0, Math.floor(Number(a) || 0)) + mine.n,
      correct: empty(c) ? Number(qr.correct) : Math.max(0, Math.floor(Number(c) || 0)) + mine.c,
      last_result: lastHere ? String(qr.last_result) : ST_REC_IMPORT_RESULT[stProgressQuestionState(r, !empty(a) && Number(a) > 0)] ?? String(qr.last_result),
      last_answered_at: lastHere || empty(t) || !Number.isFinite(Date.parse(String(t))) ? Number(qr.last_answered_at) : Date.parse(String(t).length === 10 ? `${t}T12:00:00` : String(t)),
    };
    const cols = Object.keys(want).filter((k) => String(qr[k]) !== String(want[k]));
    if (cols.length) ops.push({ sql: `UPDATE st_questions SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, params: [...cols.map((k) => want[k]), qr.id] });
  }
  ops.push({ sql: 'UPDATE st_subjects SET questions_at = ? WHERE id = ? AND questions_at = 0', params: [stNow() || 1, subject.id] });
  await db.runAll(ops);
  return { changed: ops.length > 1, partial: '' };
}

/** A Last Result cell's state (14-progress-model.js) as a result on the question's row; 'rest' (nothing said) leaves the row's own. */
const ST_REC_IMPORT_RESULT = { good: 'right', middling: 'partly', poor: 'wrong' };

/**
 * The papers a subject's questions name, when its Units database cannot be
 * read and the record has no paper of it at all (removed ones count): made
 * once, each name once, and the questions tied to them by id. After that a
 * paper is known by its id, so one he renames or removes is not made again
 * from its questions' old name. Returns whether any was made.
 */
async function stRecImportPapersFromQuestions(subject) {
  if ((await stRecPapers(subject.id, { removed: true })).length) return false;
  const names = [];
  for (const q of await db.all('SELECT provider_ref FROM st_questions WHERE provider_id = ? ORDER BY id', [stSubjectProviderId(subject.id)])) {
    const name = String(stQuestionMeta({ providerRef: q.provider_ref }).paper || '').trim();
    if (name && !names.some((n) => stSubjectSameName(n, name))) names.push(name);
  }
  let changed = false;
  for (let i = 0; i < names.length; i++) changed = (await stRecPaperUpsert(subject.id, { name: names[i], ord: i + 1 })).changed || changed;
  if (changed) await stQuestionsTiePapers();
  return changed;
}

/** The papers and the Work Log of a subject kept in canvas databases. */
async function stRecImportPapers(row, subject, token) {
  // A subject whose every part was carried: nothing more to read.
  const was = await db.get('SELECT state FROM st_import WHERE key = ?', [`subject:${subject.id}`]);
  if (was && was.state === 'done' && Number(row.imported_at)) return { changed: false, partial: '', waiting: false };
  const door = stSubjectDoor();
  const live2 = () => { if (!stIsCurrent(token)) throw stStoppedError(); };
  let changed = false;
  const reasons = [];
  const root = stWorkspaceRoot();
  const at = (await db.get('SELECT papers_at, files_at FROM st_subjects WHERE id = ?', [subject.id])) || { papers_at: 0, files_at: 0 };
  const done = [];

  // ── Papers: once, whatever the state of the other databases. From then on the record is his to change on Papers
  // (a paper renamed, removed, moved, a file attached), and nothing is pulled from the canvas over it. ──
  const units = Number(at.papers_at) ? { reason: '' } : await stRecImportDb(door, subject.unitsDb, 'Units database');
  live2();
  if (Number(at.papers_at)) { /* carried before */ } else if (!units.reason) {
    const rows = ((await door.listRows(subject.unitsDb)) || []).filter((r) => String(r.title || '').trim());
    const notes = await stRecImportDb(door, subject.notesDb, 'Notes database');
    const noteRows = !notes.reason ? (await door.listRows(subject.notesDb).catch(() => null)) : null;
    live2();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]; const v = r.values || {};
      const order = stPlanCell(v, 'Order');
      const pages = Math.floor(Number(stPlanCell(v, 'Guide Pages')) || 0);
      const note = noteRows ? noteRows.find((n) => stSubjectSameName(String(n.title || ''), r.title)) : null;
      const paper = {
        srcRow: r.pageId, name: String(r.title).trim(), section: stSubjectText(stPlanCell(v, 'Section')),
        ord: order !== undefined && order !== null && order !== '' && Number.isFinite(Number(order)) ? Number(order) : 100000 + i,
        weight: Number(stPlanCell(v, 'Weight')) || 0, guidePages: pages, alsoCalled: stSubjectText(stPlanCell(v, ST_PROGRESS_ALSO)), sourceUrl: stSubjectText(stPlanCell(v, 'Source')),
        ...(noteRows ? { notesPageId: note ? note.pageId : '' } : {}),
      };
      const up = await stRecPaperUpsert(subject.id, paper);
      changed = up.changed || changed;
      const files = stUnitItems(stUnitCell(r), root).map((it) => (it.kind === 'page'
        ? { kind: 'notes', pageId: it.id, label: it.name }
        : { kind: stMaterialPaperKind(it.name), path: it.rel || it.abs, label: it.name, pages: stMaterialPaperKind(it.name) === 'guide' && stMaterialExt(it.name) === 'pdf' ? pages : 0 }));
      changed = (await stRecPaperFilesSet(subject.id, up.id, files)) || changed;
      live2();
    }
    changed = (await stRecPapersRemovedExcept(subject.id, rows.map((r) => r.pageId))) > 0 || changed;
    done.push('papers_at');
  } else {
    reasons.push(units.reason);
    // Meanwhile the papers Study's own tables name (once); Units restored is carried then, once.
    if (door) changed = (await stRecImportPapersFromQuestions(subject)) || changed;
  }
  live2();

  // ── The whole exam's files: once, while its Materials database can be read (a subject without one has none). ──
  if (subject.materialsDb && !Number(at.files_at)) {
    const mats = await stRecImportDb(door, subject.materialsDb, 'Materials database');
    if (!mats.reason) {
      changed = (await stRecPaperFilesSet(subject.id, 0, (await stSubjectWholeFiles(subject)).map((f) => ({ kind: f.kind || 'other', path: f.rel || f.path, label: f.name })))) || changed;
      done.push('files_at');
    } else reasons.push(mats.reason);
  }
  if (done.length) await db.run(`UPDATE st_subjects SET ${done.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...done.map(() => stNow() || 1), subject.id]);
  live2();

  // ── The Work Log ──
  const paperBySrc = new Map((await stRecPapers(subject.id, { removed: true })).filter((p) => p.srcRow).map((p) => [p.srcRow, p.id]));
  const recs = await db.all('SELECT * FROM st_work_rows WHERE subject_id = ?', [subject.id]);
  const sessions = await db.all('SELECT * FROM st_subject_logs WHERE subject_id = ?', [subject.id]);
  const recByRow = new Map(recs.filter((r) => r.row_id).map((r) => [r.row_id, r]));
  const sessionByRow = new Map(sessions.filter((r) => r.row_id).map((r) => [r.row_id, r]));
  const first = !Number(row.imported_at);
  const has = new Map((await db.all("SELECT * FROM st_work_log WHERE subject_id = ? AND src_row <> ''", [subject.id])).map((r) => [r.src_row, r]));
  const ops = [];
  /** One row from the canvas (or from what Study last wrote of it), keyed by the row it came from. */
  const take = async (srcRow, values, { fromRecordOnly = false } = {}) => {
    const e = stRecImportLogEntry(values, paperBySrc);
    if (!e) return;
    const rec = recByRow.get(srcRow) || null;
    const ses = sessionByRow.get(srcRow) || null;
    const tasks = !!rec && rec.source === ST_WORK_TASKS;
    // A ticked task's row comes over once; after that the record's own tick writes it.
    if (tasks && !first) return;
    const source = rec ? rec.source : ses ? 'study:session' : 'manual';
    let slot = tasks ? await stRecImportTaskSlot(rec.unit_row) : ses ? `session:${ses.session_id}` : !rec ? `row:${srcRow}` : '';
    if (!slot && !e.paperId) slot = `row:${srcRow}`;
    const his = rec ? (rec.his ? 1 : 0) : ses ? 0 : 1;
    const was = has.get(srcRow);
    if (!was) {
      ops.push({ sql: 'INSERT OR IGNORE INTO st_work_log (subject_id, paper_id, day, source, slot, kind, tool, minutes, items, right_n, origin, his, src_row) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', params: [subject.id, e.paperId, e.day, source, slot, e.kind, e.tool, e.minutes, e.items, e.right, e.origin, his, srcRow] });
      return;
    }
    // A row the record already has: followed while it is the canvas's to say (never a task's, never from memory alone).
    if (fromRecordOnly || was.source === ST_WORK_TASKS) return;
    const want = { paper_id: e.paperId, day: e.day, kind: e.kind, tool: e.tool, minutes: e.minutes, items: e.items, right_n: e.right, origin: e.origin, his };
    const cols = Object.keys(want).filter((k) => String(was[k]) !== String(want[k]));
    if (cols.length) ops.push({ sql: `UPDATE OR IGNORE st_work_log SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, params: [...cols.map((k) => want[k]), was.id] });
  };
  let logWhole = !subject.logDb;
  if (subject.logDb) {
    const log = await stRecImportDb(door, subject.logDb, 'Work Log');
    if (!log.reason) {
      const rows = (await door.listRows(subject.logDb)) || [];
      live2();
      for (const r of rows) await take(r.pageId, r.values || {});
      // A row he took out of the Work Log leaves the record too (a tick's row is the record's own and stays).
      const there = new Set(rows.map((r) => r.pageId));
      for (const [src, was] of has) if (!there.has(src) && was.source !== ST_WORK_TASKS) ops.push({ sql: 'DELETE FROM st_work_log WHERE id = ?', params: [was.id] });
      logWhole = true;
    } else {
      reasons.push(log.reason);
      // What Study last wrote there, from its own tables.
      for (const r of [...recs, ...sessions]) if (r.row_id) await take(r.row_id, stParseJson(r.written_json, {}) || {}, { fromRecordOnly: true });
    }
  }
  if (logWhole && first) ops.push({ sql: 'UPDATE st_subjects SET imported_at = ? WHERE id = ? AND imported_at = 0', params: [stNow() || 1, subject.id] });
  live2();
  if (ops.length) { await db.runAll(ops); changed = true; }
  const partial = reasons.join(' ');
  await stRecImportNote(`subject:${subject.id}`, partial ? 'partial' : 'done', partial);
  return { changed, partial, waiting: false };
}

/**
 * Study's own clocks (st_work_time) and the chats tied to a paper
 * (st_unit_chats) were kept by the Units row a paper came from; from the
 * record on, by the paper's id. study_015 re-keyed what was carried when it
 * ran; this does it for papers carried after (his first start runs the
 * migration before the import has made a paper). Each Units row's seconds
 * are added to the paper's of the same day and kind, then that row goes: a
 * second run finds nothing to do. Returns whether anything moved.
 */
async function stRecRekeyClocks(subjectId) {
  const sid = Number(subjectId) || 0;
  const papers = (await db.all("SELECT id, src_row FROM st_papers WHERE subject_id = ? AND src_row <> ''", [sid])).filter((p) => String(p.src_row) !== String(p.id));
  if (!papers.length) return false;
  const ops = [];
  for (const p of papers) {
    const [time] = await db.all('SELECT COUNT(*) AS n FROM st_work_time WHERE subject_id = ? AND unit_row = ?', [sid, p.src_row]);
    const [chats] = await db.all('SELECT COUNT(*) AS n FROM st_unit_chats WHERE subject_id = ? AND unit_row = ?', [sid, p.src_row]);
    if (Number(time.n)) {
      ops.push({ sql: 'INSERT INTO st_work_time (day, subject_id, unit_row, kind, seconds) SELECT day, subject_id, ?, kind, seconds FROM st_work_time WHERE subject_id = ? AND unit_row = ? ON CONFLICT(day, subject_id, unit_row, kind) DO UPDATE SET seconds = seconds + excluded.seconds', params: [String(p.id), sid, p.src_row] });
      ops.push({ sql: 'DELETE FROM st_work_time WHERE subject_id = ? AND unit_row = ?', params: [sid, p.src_row] });
    }
    if (Number(chats.n)) ops.push({ sql: 'UPDATE st_unit_chats SET unit_row = ? WHERE subject_id = ? AND unit_row = ?', params: [String(p.id), sid, p.src_row] });
  }
  if (ops.length) await db.runAll(ops);
  return ops.length > 0;
}

/** The statements that put one task in the record, by its legacy key (a second run adds nothing). */
function stRecImportTaskOp(planId, t) {
  return {
    sql: 'INSERT OR IGNORE INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, target_count, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, carried_from, phase_id, legacy_key, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT id FROM st_plan_phases WHERE plan_id = ? AND name = ? ORDER BY ord, id LIMIT 1), 0), ?, ?)',
    params: [planId, t.date, t.paperId, t.kind, t.title, t.from, t.to, t.count, t.minutes, t.minutesDone, t.doneAt, t.doneOn, t.ord, t.moved ? 'user' : 'study', t.moved ? 1 : 0, t.carriedFrom, planId, t.phase || '', t.legacy, stNow()],
  };
}

/**
 * The statement that brings a task taken from its tick or move alone
 * (`stub`: what that run wrote) up to what the plan says of it (`full`), or
 * null when nothing is to change. Only its words, kind, paper, range,
 * planned minutes and phase, and each only while the row (`was`) still holds
 * what the stub gave it: his day, his order, his tick and its minutes, and
 * anything he changed since are not touched.
 */
function stRecImportUpgradeOp(planId, was, stub, full) {
  const want = { title: [stub.title, full.title], kind: [stub.kind, full.kind], target_from: [stub.from, full.from], target_to: [stub.to, full.to], target_count: [stub.count, full.count], minutes_planned: [stub.minutes, full.minutes] };
  const cols = Object.keys(want).filter((k) => String(was[k]) === String(want[k][0]) && String(want[k][0]) !== String(want[k][1]));
  const sets = cols.map((k) => `${k} = ?`);
  const params = cols.map((k) => want[k][1]);
  // The paper and the phase the stub could not name.
  if (!Number(was.paper_id) && full.paperId) { sets.push('paper_id = ?'); params.push(full.paperId); }
  if (!Number(was.phase_id) && full.phase) { sets.push('phase_id = COALESCE((SELECT id FROM st_plan_phases WHERE plan_id = ? AND name = ? ORDER BY ord, id LIMIT 1), 0)'); params.push(planId, full.phase); }
  if (!sets.length) return null;
  return { sql: `UPDATE st_tasks SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, params: [...params, stNow(), was.id] };
}

/** A ticked task's row in the work log, for a task just imported: the row carried from the Work Log when there is one (given the task's slot), else one made from the tick. */
function stRecImportTickOps(planId, subjectId, t) {
  const slot = `task:${t.legacy}`;
  return [
    { sql: "UPDATE OR IGNORE st_work_log SET slot = 'task:' || (SELECT id FROM st_tasks WHERE plan_id = ? AND legacy_key = ?) WHERE subject_id = ? AND source = ? AND slot = ? AND EXISTS (SELECT 1 FROM st_tasks WHERE plan_id = ? AND legacy_key = ?)", params: [planId, t.legacy, subjectId, ST_REC_TASKS, slot, planId, t.legacy] },
    {
      sql: "INSERT INTO st_work_log (subject_id, paper_id, day, source, slot, kind, tool, minutes, items, origin) SELECT ?, t.paper_id, ?, ?, 'task:' || t.id, ?, 'Study', ?, 0, 'App' FROM st_tasks t WHERE t.plan_id = ? AND t.legacy_key = ? AND t.done_at > 0 AND NOT EXISTS (SELECT 1 FROM st_work_log w WHERE w.subject_id = ? AND w.source = ? AND w.slot = 'task:' || t.id)",
      params: [subjectId, t.doneOn || t.date, ST_REC_TASKS, ST_REC_KIND_WORDS[t.kind] || 'Tasks', t.minutesDone === null ? t.minutes : t.minutesDone, planId, t.legacy, subjectId, ST_REC_TASKS],
    },
  ];
}

/**
 * One plan, once. Returns 'done' (it was imported before, or is now),
 * 'waiting' (29-plans.js has not read it yet, or is about to read it again)
 * or 'partial' (its databases cannot be read: the ticks and moves Study
 * holds came over, the rest waits).
 */
async function stRecImportPlan(row, token, today = stPlanToday(), quiet = 0) {
  if (Number(row.imported_at)) return 'done';
  const planId = Number(row.id);
  const subjectId = Number(row.subject_id) || 0;
  const door = stSubjectDoor();
  const live = _stPlans.get(planId) || null;
  // The old plan places its tasks again when the tools' counts arrive: it is taken once it is still.
  if (door && (!live || !stHomePlanSettled(live, Date.now(), quiet))) return 'waiting';
  const papers = await stRecPapers(subjectId, { removed: true });
  const paperOf = (name) => { const p = name ? papers.find((x) => stSubjectSameName(x.name, name)) : null; return p ? p.id : 0; };
  const marks = new Map((await db.all('SELECT * FROM st_task_marks WHERE plan_id = ?', [planId])).map((m) => [stTodayMarkKey(planId, m.date, m.task), m]));
  const moves = new Map((await db.all('SELECT * FROM st_task_moves WHERE plan_id = ?', [planId])).map((m) => [stTodayMoveKey(planId, m.date, m.task), m]));
  const taskOf = (words, date, legacy, minutes, ord, phase) => {
    const w = stDayTaskFromWords(words);
    const mark = marks.get(legacy) || null;
    const move = moves.get(legacy) || null;
    const to = move && stPlanDateOf(move.to_date) && move.to_date !== date ? move.to_date : '';
    return {
      legacy, date: to || date, carriedFrom: to ? date : '', moved: !!to, kind: w.kind, title: w.title, paperId: paperOf(w.paper), from: w.from, to: w.to, count: w.count,
      minutes, minutesDone: mark ? (mark.minutes === null || mark.minutes === undefined ? minutes : Number(mark.minutes) || 0) : null,
      doneAt: mark ? Number(mark.done_at) || stNow() || 1 : 0, doneOn: mark ? String(mark.on_day || mark.date || date) : '',
      // A task moved to a day comes after that day's own, in the order it was moved from.
      ord: to ? 1000 + ord : ord, phase,
    };
  };
  const ok = !!door && !!live && !live.problem && !!live.rules && stPlanHasStretch(live.rules) && Array.isArray(live.days);
  const tasks = [];
  const used = new Set();
  let moved = 0;
  if (ok) {
    for (const d of live.days) {
      const parts = stTodayParts(live.tasks && live.tasks.get(d.date));
      const ids = stTodayIdsOf(parts);
      const mins = stTodayMinutes(parts, d.planned);
      parts.forEach((words, i) => {
        const legacy = stTodayMarkKey(planId, d.date, ids[i]);
        used.add(legacy);
        const t = taskOf(words, d.date, legacy, mins[i], i + 1, d.phase || '');
        if (t.moved) { moved += 1; t.ord = 1000 + moved; }
        tasks.push(t);
      });
    }
  }
  // A tick whose task the plan no longer holds (or cannot say): the tick's own words, done on its day. Nothing is dropped.
  for (const [legacy, m] of marks) {
    if (used.has(legacy)) continue;
    used.add(legacy);
    tasks.push(taskOf(String(m.words || '') || stDayWordsOfId(m.task), m.date, legacy, Number(m.minutes) || 0, 500 + tasks.length, ''));
  }
  // A move whose task cannot be read from the plan: known by what it was, on the day he sent it to.
  if (!ok) for (const [legacy, m] of moves) {
    if (used.has(legacy)) continue;
    used.add(legacy);
    tasks.push(taskOf(stDayWordsOfId(m.task), m.date, legacy, 0, 500 + tasks.length, ''));
  }
  const ops = tasks.map((t) => stRecImportTaskOp(planId, t));
  // A task an earlier, partial run took from its tick or its move alone (the plan could not be read then): what the plan
  // says of it now is filled in where the row still says what that run wrote. His tick, his day and anything changed since stay.
  if (ok) {
    const have = new Map((await db.all("SELECT * FROM st_tasks WHERE plan_id = ? AND legacy_key <> ''", [planId])).map((r) => [r.legacy_key, r]));
    for (const t of tasks) {
      const was = have.get(t.legacy);
      const mark = marks.get(t.legacy) || null;
      const move = moves.get(t.legacy) || null;
      if (!was || (!mark && !move)) continue;
      const stub = mark ? taskOf(String(mark.words || '') || stDayWordsOfId(mark.task), mark.date, t.legacy, Number(mark.minutes) || 0, 0, '') : taskOf(stDayWordsOfId(move.task), move.date, t.legacy, 0, 0, '');
      const op = stRecImportUpgradeOp(planId, was, stub, t);
      if (op) ops.push(op);
    }
  }
  for (const t of tasks) if (t.doneAt && subjectId) ops.push(...stRecImportTickOps(planId, subjectId, t));
  if (!ok) {
    const reason = !door ? 'This version of Parallx has no canvas databases to read.' : live.problem || 'Its dates make no plan yet.';
    if (!stIsCurrent(token)) throw stStoppedError();
    if (ops.length) await db.runAll(ops);
    await stRecImportNote(`plan:${planId}`, 'partial', reason);
    return 'partial';
  }
  const rules = live.rules;
  const spans = rules.phases.filter(stPlanSpanValid);
  const breaks = spans.filter((s) => s.kind === 'Rest' || s.kind === 'Holiday').map((s) => ({ name: s.name, start: s.start, end: s.end }));
  const on = today >= rules.start && today < rules.exam ? today : rules.start;
  const studyDays = stDayRuleFromBlocks(rules.week, rules.following, on);
  const rule = { start: rules.start, exam: rules.exam, studyDays, breaks, days: new Map() };
  const head = [
    { sql: 'DELETE FROM st_plan_phases WHERE plan_id = ?', params: [planId] },
    { sql: "DELETE FROM st_plan_breaks WHERE plan_id = ? AND source = 'user'", params: [planId] },
    ...spans.filter((s) => s.kind === 'Study').sort(stPlanByStart).map((s, i) => ({ sql: 'INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, ?, ?, ?, ?, ?, ?)', params: [planId, s.name, s.work || '', s.start, s.end, Math.floor(Number(s.items) || 0), i + 1] })),
    ...breaks.map((b) => ({ sql: "INSERT INTO st_plan_breaks (plan_id, name, start_date, end_date, source) VALUES (?, ?, ?, ?, 'user')", params: [planId, b.name, b.start, b.end] })),
  ];
  // A day that is not what the rule gives: one he changed (pinned), or one the old plan had otherwise (a dated block, a day gone by).
  for (const d of live.days) {
    const eff = stDayEffective(rule, d.date).hours;
    const planned = stPlanHours(d.planned);
    if (!d.kept && Math.abs(eff - planned) < 0.005) continue;
    head.push({ sql: 'INSERT OR IGNORE INTO st_plan_days (plan_id, date, hours, off, paper_id, pinned) VALUES (?, ?, ?, ?, 0, ?)', params: [planId, d.date, planned, planned > 0 ? 0 : 1, d.kept ? 1 : 0] });
  }
  const order = papers.filter((p) => !p.removed).map((p) => p.id);
  const hoursWeek = stPlanRound(Object.values(studyDays).reduce((a, h) => a + h, 0));
  const tail = [
    { sql: 'UPDATE st_plans SET start_date = ?, exam_date = ?, hours_week = ?, study_days_json = ?, paper_order_json = ?, imported_at = ? WHERE id = ? AND imported_at = 0', params: [rules.start, rules.exam, hoursWeek, stJsonCol(studyDays, '{}'), stJsonCol(order, '[]'), stNow() || 1, planId] },
    { sql: "INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)", params: [`plan:${planId}`, stNow()] },
  ];
  if (!stIsCurrent(token)) throw stStoppedError();
  // Not imported meanwhile by another run.
  const again = await db.get('SELECT imported_at FROM st_plans WHERE id = ?', [planId]);
  if (!again || Number(again.imported_at)) return 'done';
  await db.runAll([...head, ...ops, ...tail]);
  // The record's from here on: the old plan is no longer followed, so nothing writes its databases again.
  await stRecKeptRead();
  if (_stPlans.get(planId) === live) { stPlanForget(live); _emitDataChanged(); }
  return 'imported';
}

/**
 * Carry everything over that is not carried yet, and pull the papers again.
 * Safe to run as often as it is asked: a subject or a plan already in the
 * record is not imported again. Returns { changed, partial: [keys], waiting
 * }. Runs one at a time (stRecordImportSoon is the way to ask from an event).
 */
async function stRecordImport(token = stActivation(), { today = stPlanToday(), quiet = 0 } = {}) {
  if (!stIsCurrent(token)) return { changed: false, partial: [], waiting: false };
  let changed = await stRecSweep();
  const partial = [];
  let waiting = false;
  for (const row of await db.all('SELECT * FROM st_subjects ORDER BY created_at, id')) {
    if (!stIsCurrent(token)) return { changed, partial, waiting };
    const r = await stRecImportSubject(row, token);
    changed = r.changed || changed;
    // Its clocks and chats, by the papers' ids now there are papers.
    if (await stRecRekeyClocks(row.id)) { changed = true; stWorkTouch(token); }
    waiting = r.waiting || waiting;
    if (r.partial) partial.push(`subject:${row.id}`);
  }
  for (const row of await db.all('SELECT * FROM st_plans ORDER BY created_at, id')) {
    if (!stIsCurrent(token)) return { changed, partial, waiting };
    const state = await stRecImportPlan(row, token, today, quiet);
    if (state === 'imported') changed = true;
    if (state === 'waiting') waiting = true;
    if (state === 'partial') { partial.push(`plan:${row.id}`); changed = true; }
  }
  // A change in a subject's Questions database asks for a run.
  await stRecQuestionsHear(token);
  // The plans the record holds, for the column and the menus (read at the app's start too, when nothing is imported).
  if ((await stRecKeptRead()) && stIsCurrent(token)) _emitDataChanged();
  if (changed && stIsCurrent(token)) stRecordChanged('import');
  return { changed, partial, waiting };
}

/** Ask for an import run shortly, after the one in flight: many asks come to one run. While a plan is not read yet it looks again by itself, a bounded number of times. */
function stRecordImportSoon(token = stActivation(), delay = 250) {
  if (!stIsCurrent(token)) return;
  clearTimeout(_stRecImport.timer);
  _stRecImport.timer = setTimeout(() => {
    const run = async () => {
      if (!stIsCurrent(token)) return;
      try {
        const r = await stRecordImport(token, { quiet: ST_REC_IMPORT_QUIET });
        if (!r.waiting) _stRecImport.waits = 0;
        else if (_stRecImport.waits < ST_REC_IMPORT_WAITS) { _stRecImport.waits += 1; stRecordImportSoon(token, 750); }
      } catch (err) {
        if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] the record could not be carried over:', err && err.message);
      }
    };
    _stRecImport.chain = _stRecImport.chain.then(run, run);
  }, delay);
}

/** Carry the record over for this activation, and again whenever a subject's or a plan's databases were read anew (and when an old-way plan is made). */
function registerRecordImport(context, token = stActivation()) {
  if (!stIsCurrent(token)) return;
  context.subscriptions.push(onDataChanged(() => stRecordImportSoon(token)));
  stRecordImportSoon(token, 0);
}

/** Stop (deactivate): no run waits, nothing more is written. */
function stRecordImportReset() {
  clearTimeout(_stRecImport.timer);
  _stRecImport.timer = 0;
  _stRecImport.waits = 0;
  _stRecImport.chain = Promise.resolve();
  _stRecKept.clear();
  stRecQuestionsUnhear();
}
