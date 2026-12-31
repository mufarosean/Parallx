// ═════════════════════════════════════════════════════════════════════════════
// SECTION 23b: TAKING A RECORD OVER — problems and their work kept by another tool
// ═════════════════════════════════════════════════════════════════════════════
//
// A tool that kept problems and the work on them offers that record
// (api.records); Study takes it, by itself, and never writes to it. Each page
// lands in one write together with how far it got (st_takeover), so a
// take-over cut short goes on where it stopped. Taken again while the other
// tool is still used, it adds what is newer and leaves alone what Study
// changed since: a row taken over keeps the moment it was taken with
// (src_at), and one Study has touched is Study's.

const ST_TAKE_PAGE = 20;
const ST_TAKE_WAIT = 4000;
let _stTake = { timer: 0, chain: Promise.resolve(), heard: [] };

async function stTakeState(src) {
  return (await db.get('SELECT * FROM st_takeover WHERE src = ?', [src])) || { src, version: '', problem_after: 0, sheet_since: 0, work_since: 0, work_after: 0 };
}

/** The statement that keeps some columns of how far a take-over got. */
function stTakeKeep(src, change) {
  const cols = Object.keys(change);
  return { sql: `INSERT INTO st_takeover (src, ${cols.join(', ')}) VALUES (?, ${stPlaceholders(cols)}) ON CONFLICT(src) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}`, params: [src, ...cols.map((c) => change[c])] };
}

const stTakeProblem = (src, p) => ({
  ...p, solutionCol: p.solutionColumn, sheetAt: p.changedAt, sourceUri: p.uri, sourcePage: p.page, src, srcId: p.id,
});

/** Their ids -> Study's: Map, of problems and of quizzes. */
const stTakeQuestions = async (src) => new Map((await db.all('SELECT question_id, src_id FROM st_sheets WHERE src = ?', [src])).map((r) => [r.src_id, r.question_id]));
const stTakeSessions = async (src) => new Map((await db.all('SELECT id, src_key FROM st_sessions WHERE src = ?', [src])).map((r) => [r.src_key, r.id]));

async function stTakeProblems(record, state, live) {
  const src = record.id;
  let after = Number(state.problem_after) || 0;
  // A sheet replaced since: the problem stays, its sheet is the new one.
  for (let at = 0; after > 0;) {
    const page = await record.problems(at, ST_TAKE_PAGE, Number(state.sheet_since) || 0);
    if (!live() || !page.length) break;
    at = page[page.length - 1].id;
    await db.runAll(page.flatMap((p) => [
      { sql: 'UPDATE st_questions SET stem = ? WHERE id = (SELECT question_id FROM st_sheets WHERE src = ? AND src_id = ?)', params: [p.title, src, p.id] },
      { sql: 'UPDATE st_sheets SET question = ?, workbook = ?, solution_col = ?, solution_row = ?, work_row = ?, sheet_at = ? WHERE src = ? AND src_id = ? AND sheet_at < ?', params: [p.question, p.workbook, p.solutionColumn, p.solutionRow, p.workRow, p.changedAt, src, p.id, p.changedAt] },
    ]));
  }
  for (;;) {
    const page = await record.problems(after, ST_TAKE_PAGE);
    if (!live() || !page.length) return;
    const ids = page.map((p) => p.id);
    const have = new Set((await db.all(`SELECT src_id FROM st_sheets WHERE src = ? AND src_id IN (${stPlaceholders(ids)})`, [src, ...ids])).map((r) => r.src_id));
    after = ids[ids.length - 1];
    const now = stNow();
    await db.runAll([...page.filter((p) => !have.has(p.id)).flatMap((p) => stProblemInsertOps(stTakeProblem(src, p), now)), stTakeKeep(src, { problem_after: after })]);
  }
}

async function stTakeQuizzes(record, live) {
  const src = record.id;
  const quizzes = await record.quizzes();
  if (!live()) return;
  const questions = await stTakeQuestions(src);
  const have = new Map((await db.all('SELECT id, src_key, src_at, touched_at, paper_id FROM st_sessions WHERE src = ?', [src])).map((r) => [r.src_key, r]));
  const here = (ids) => ids.map((id) => questions.get(id)).filter(Boolean);
  const ops = [];
  const drop = (id) => ops.push({ sql: 'DELETE FROM st_session_items WHERE session_id = ?', params: [id] }, { sql: 'DELETE FROM st_sessions WHERE id = ?', params: [id] });
  for (const q of quizzes) {
    const was = have.get(q.id);
    have.delete(q.id);
    // Not newer, or Study's by now.
    if (was && (q.touchedAt <= was.src_at || was.touched_at !== was.src_at)) continue;
    if (was) drop(was.id);
    const ids = here(q.problemIds);
    const row = {
      ...(was ? { id: was.id, paper_id: was.paper_id } : {}),
      name: q.name || 'Quiz', scope_json: stJsonCol({ kind: 'problems', materialIds: [], label: q.name || 'Quiz', group: q.group || '' }, '{}'), mode: 'practice', answer_format: 'sheet',
      size: ids.length || 1, started_at: q.startedAt, finished_at: q.finishedAt, position: q.position, minutes_limit: q.minutes, later_json: stJsonCol(here(q.marked), '[]'), work_key: q.workKey,
      touched_at: q.touchedAt, src, src_key: q.id, src_at: q.touchedAt,
    };
    const cols = Object.keys(row);
    ops.push({ sql: `INSERT INTO st_sessions (${cols.join(', ')}) VALUES (${stPlaceholders(cols)})`, params: cols.map((c) => row[c]) });
    const skipped = new Set(here(q.skipped));
    ids.forEach((id, i) => ops.push({
      sql: "INSERT INTO st_session_items (session_id, question_id, draw, ord, format_used, status) VALUES ((SELECT id FROM st_sessions WHERE src = ? AND src_key = ?), ?, 0, ?, 'sheet', ?)",
      params: [src, q.id, id, i, skipped.has(id) ? 'skipped' : 'pending'],
    }));
  }
  // A quiz deleted there goes here too, unless Study has touched it. What was rated in it stays.
  for (const gone of have.values()) if (gone.touched_at === gone.src_at) drop(gone.id);
  if (ops.length) await db.runAll(ops);
}

async function stTakeWork(record, state, live) {
  const src = record.id;
  let since = Number(state.work_since) || 0;
  let after = Number(state.work_after) || 0;
  const questions = await stTakeQuestions(src);
  const sessions = await stTakeSessions(src);
  const kept = ['session_id', 'updated_at', 'work', 'rating', 'completed', 'seconds', 'worked_at', 'set_aside_at', 'review', 'src_at'].map((c) => `${c} = excluded.${c}`).join(', ');
  for (;;) {
    const page = await record.attempts(since, after, ST_TAKE_PAGE);
    if (!live() || !page.length) return;
    ({ updatedAt: since, id: after } = page[page.length - 1]);
    await db.runAll([
      ...page.filter((a) => questions.has(a.problemId)).map((a) => ({
        sql: `INSERT INTO st_sheet_work (question_id, session_id, started_at, updated_at, work, rating, completed, seconds, imported, worked_at, set_aside_at, review, src, src_id, src_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(src, src_id) WHERE src <> '' DO UPDATE SET ${kept} WHERE st_sheet_work.updated_at = st_sheet_work.src_at`,
        params: [questions.get(a.problemId), sessions.get(a.quizId) || 0, a.startedAt, a.updatedAt, a.work, a.rating, a.completed ? 1 : 0, a.seconds, a.imported ? 1 : 0, a.workedAt, a.setAsideAt, a.review, src, a.id, a.updatedAt],
      })),
      stTakeKeep(src, { work_since: since, work_after: after }),
    ]);
  }
}

/** The statements that bring one problem's star, note, recipe, points and earning up to what they are there. */
function stTakeProblemMarks(row, there, star, note) {
  const id = row.question_id;
  if (!there) return row.hidden ? [] : [{ sql: 'UPDATE st_questions SET hidden = 1 WHERE id = ?', params: [id] }];
  const ops = [];
  const set = {};
  if (there.recipe && !row.recipe) { set.recipe = there.recipe; set.recipe_grp = there.recipeGroup; }
  if (there.points != null && row.points == null) set.points = there.points;
  if (there.earns !== row.earns) set.earns = there.earns;
  // A star that changed there since it was last taken changes here; his own change here stands otherwise.
  if (star !== row.src_star) { set.src_star = star; ops.push({ sql: 'UPDATE st_questions SET marked = ? WHERE id = ?', params: [star, id] }); }
  // Of two notes the later one stands.
  if (note && note.at > row.src_note_at) {
    set.src_note_at = note.at;
    ops.push({ sql: 'INSERT INTO st_question_notes (question_id, note, updated_at) VALUES (?, ?, ?) ON CONFLICT(question_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at WHERE excluded.updated_at > st_question_notes.updated_at', params: [id, note.text, note.at] });
  } else if (!note && row.src_note_at) {
    set.src_note_at = 0;
    ops.push({ sql: 'DELETE FROM st_question_notes WHERE question_id = ? AND updated_at = ?', params: [id, row.src_note_at] });
  }
  const cols = Object.keys(set);
  if (cols.length) ops.push({ sql: `UPDATE st_sheets SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE question_id = ?`, params: [...cols.map((c) => set[c]), id] });
  return ops;
}

/** Stars, tags, notes, time, exam marks, progress by day, rewards, cash-outs, and what was removed there. */
async function stTakeMarks(record, live) {
  const src = record.id;
  const m = await record.marks();
  if (!live()) return null;
  const questions = await stTakeQuestions(src);
  const sessions = await stTakeSessions(src);
  const ops = [];
  const earning = new Set(m.earningIds);
  const there = new Map(m.problems.map((p) => [p.id, { ...p, earns: earning.has(p.id) ? 1 : 0 }]));
  const starred = new Set(m.stars.map((s) => s.problemId));
  const notes = new Map(m.notes.map((n) => [n.problemId, n]));
  for (const row of await db.all('SELECT s.question_id, s.src_id, s.src_star, s.src_note_at, s.recipe, s.points, s.earns, q.hidden FROM st_sheets s JOIN st_questions q ON q.id = s.question_id WHERE s.src = ?', [src])) {
    ops.push(...stTakeProblemMarks(row, there.get(row.src_id), starred.has(row.src_id) ? 1 : 0, notes.get(row.src_id)));
  }
  // An attempt reset there goes, unless Study has touched it.
  const attempts = new Set(m.attemptIds);
  for (const w of await db.all('SELECT id, src_id FROM st_sheet_work WHERE src = ? AND updated_at = src_at', [src])) if (!attempts.has(w.src_id)) ops.push({ sql: 'DELETE FROM st_sheet_work WHERE id = ?', params: [w.id] });
  // His tags, as they stand there; one he put on here is not touched.
  const tags = m.tags.filter((t) => questions.has(t.problemId)).map((t) => ({ id: questions.get(t.problemId), tag: t.tag, at: t.at }));
  const tagged = new Set(tags.map((t) => `${t.id}|${t.tag}`));
  for (const t of await db.all('SELECT question_id, tag FROM st_question_tags WHERE src = ? AND his = 1', [src])) if (!tagged.has(`${t.question_id}|${t.tag}`)) ops.push({ sql: 'DELETE FROM st_question_tags WHERE question_id = ? AND tag = ? AND src = ?', params: [t.question_id, t.tag, src] });
  for (const t of tags) ops.push({ sql: 'INSERT OR IGNORE INTO st_question_tags (question_id, tag, his, at, src) VALUES (?, ?, 1, ?, ?)', params: [t.id, t.tag, t.at, src] });
  // Time: theirs is replaced whole, Study's own is beside it.
  const time = new Map();
  for (const t of m.time) {
    const key = JSON.stringify([t.day, questions.get(t.problemId) || 0, sessions.get(t.quizId) || 0]);
    time.set(key, (time.get(key) || 0) + t.seconds);
  }
  ops.push({ sql: 'DELETE FROM st_sheet_time WHERE src = ?', params: [src] });
  for (const [key, seconds] of time) ops.push({ sql: 'INSERT INTO st_sheet_time (day, question_id, session_id, src, seconds) VALUES (?, ?, ?, ?, ?)', params: [...JSON.parse(key), src, seconds] });
  for (const g of m.grades) if (questions.has(g.problemId)) ops.push({ sql: 'INSERT INTO st_exam_marks (question_id, points, lost, cause, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(question_id) DO UPDATE SET points = excluded.points, lost = excluded.lost, cause = excluded.cause, at = excluded.at WHERE excluded.at > st_exam_marks.at', params: [questions.get(g.problemId), g.points, g.lost, g.cause, g.at] });
  for (const d of m.history) ops.push({ sql: 'INSERT OR REPLACE INTO st_progress_days (day, attempted, score, source) VALUES (?, ?, ?, ?)', params: [d.day, d.attempted, d.score, d.source] });
  for (const r of m.rewards) ops.push({ sql: 'INSERT OR IGNORE INTO st_rewards (id, title, xp, at) VALUES (?, ?, ?, ?)', params: [r.id, r.title, r.xp, r.at] });
  for (const c of m.cashOuts) ops.push({ sql: 'INSERT OR IGNORE INTO st_cashouts (at, xp, cents, src, src_id) VALUES (?, ?, ?, ?, ?)', params: [c.at, c.xp, c.cents, src, c.id] });
  return { ops, earnsFrom: m.earnsFrom, fixedXp: m.fixedXp, cashRate: Number(m.cashRate) || 0 };
}

/**
 * Put problems and quizzes on their papers: by a group tied by hand, else by
 * its name (stPaperGroups, as the doors match them), the newest subject
 * first. Only one with no paper, or whose paper is gone, is put; a tie
 * always decides. Returns whether anything moved.
 */
async function stSheetsPlace(record) {
  const tied = record.groupsOf || '';
  const ties = tied ? (await stRecTies()).filter((t) => t.providerId === tied) : [];
  const lost = 'NOT IN (SELECT id FROM st_papers WHERE removed = 0)';
  const groups = (await db.all(`SELECT s.grp AS grp, MAX(s.grp_label) AS label, SUM(q.paper_id ${lost}) AS loose FROM st_sheets s JOIN st_questions q ON q.id = s.question_id WHERE s.grp <> '' GROUP BY s.grp`))
    .filter((g) => Number(g.loose) > 0 || ties.some((t) => t.groupKey === g.grp)).map((g) => ({ group: g.grp, label: g.label }));
  if (!groups.length) return false;
  const paperOf = new Map();
  for (const { id } of await db.all('SELECT id FROM st_subjects ORDER BY id DESC')) {
    for (const paper of await stRecPapers(id)) {
      for (const g of stPaperGroups(paper, groups, tied, ties)) if (!paperOf.has(g.group)) paperOf.set(g.group, paper.id);
    }
  }
  let moved = 0;
  for (const [grp, paperId] of paperOf) {
    const which = ties.some((t) => t.groupKey === grp) ? '<> ?' : `${lost} AND paper_id <> ?`;
    moved += Number((await db.run(`UPDATE st_questions SET paper_id = ? WHERE paper_id ${which} AND id IN (SELECT question_id FROM st_sheets WHERE grp = ?)`, [paperId, paperId, grp])).changes) || 0;
    moved += Number((await db.run(`UPDATE st_sessions SET paper_id = ? WHERE paper_id ${which} AND src <> '' AND json_extract(scope_json, '$.group') = ?`, [paperId, paperId, grp])).changes) || 0;
  }
  return moved > 0;
}

/** What XP is worth, taken over once, and only where he has not set it here: from then on the setting is Study's. */
async function stTakeCashRate(rate) {
  if (!(rate > 0) || (await db.get("SELECT key FROM st_import WHERE key = 'xpCashRate'"))) return;
  if (!(Number(cfg('xpCashRate', 0)) > 0)) await _api.workspace.getConfiguration('study').update('xpCashRate', rate);
  await db.run("INSERT OR IGNORE INTO st_import (key, state, note, at) VALUES ('xpCashRate', 'done', '', ?)", [stNow()]);
}

/** Take over what is new in a record. Returns whether anything changed. */
async function stTakeOver(record, token = stActivation()) {
  _stTake.running = (_stTake.running || 0) + 1;
  try { return await stTakeOverNow(record, token); } finally { _stTake.running -= 1; }
}

async function stTakeOverNow(record, token) {
  const live = () => stIsCurrent(token);
  const state = await stTakeState(record.id);
  // Read before the pages: what is saved while they are read makes another version, and is taken then.
  const version = await record.version();
  let changed = false;
  if (version !== state.version && live()) {
    await stTakeProblems(record, state, live);
    if (live()) await stTakeQuizzes(record, live);
    if (live()) await stTakeWork(record, state, live);
    const marks = live() ? await stTakeMarks(record, live) : null;
    if (!marks || !live()) return false;
    const sheets = await db.get('SELECT COALESCE(MAX(sheet_at), 0) AS n FROM st_sheets WHERE src = ?', [record.id]);
    await stTakeCashRate(marks.cashRate);
    if (!live()) return false;
    await db.runAll([...marks.ops, stTakeKeep(record.id, { version, sheet_since: Number(sheets.n) || 0, earns_from: marks.earnsFrom, fixed_xp: marks.fixedXp, at: stNow() })]);
    changed = true;
  }
  if (live() && await stSheetsPlace(record)) changed = true;
  if (changed) _emitDataChanged();
  return changed;
}

/** Take over every record offered, once a flurry of changes has passed. */
function stTakeOverSoon(token = stActivation(), wait = ST_TAKE_WAIT) {
  if (!stIsCurrent(token) || !_api.records) return;
  clearTimeout(_stTake.timer);
  _stTake.timer = setTimeout(() => {
    _stTake.chain = _stTake.chain.then(async () => {
      for (const record of stIsCurrent(token) ? _api.records.list() : []) if (stIsCurrent(token)) await stTakeOver(record, token);
    }).catch((err) => { if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] a record could not be taken over; it goes on next time:', err && err.message); });
  }, wait);
}

function stTakeUnhear() {
  for (const d of _stTake.heard) d.dispose();
  _stTake.heard = [];
}

function registerTakeOver(context, token = stActivation()) {
  if (!_api.records) return;
  const hear = () => {
    stTakeUnhear();
    _stTake.heard = _api.records.list().map((r) => r.onDidChange(() => stTakeOverSoon(token)));
    stTakeOverSoon(token, 0);
  };
  // A paper added, named or tied may be the one its problems were waiting for.
  context.subscriptions.push(_api.records.onDidChange(hear), stTakeUnhear, onRecordChanged(() => stTakeOverSoon(token)));
  hear();
}

function stTakeOverReset() {
  clearTimeout(_stTake.timer);
  stTakeUnhear();
  _stTake = { timer: 0, chain: Promise.resolve(), heard: [] };
}
