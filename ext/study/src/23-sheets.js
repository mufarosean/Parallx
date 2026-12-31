// ═════════════════════════════════════════════════════════════════════════════
// SECTION 23: PROBLEMS — a question whose answer is a sheet, and the work on it
// ═════════════════════════════════════════════════════════════════════════════
//
// A problem is a row of st_questions (format 'sheet', its title in `stem`,
// its paper in paper_id, his star in `marked`) with its sheet in st_sheets
// (study_020). The work on it is st_sheet_work, one row an attempt; time is
// st_sheet_time by day. Readers of questions leave problems out unless they
// ask for them (stListQuestions with formats ['sheet']).

/** A problem as a list shows it: the question and what is known of its work, without its sheet. */
const ST_PROBLEM_SQL = `SELECT q.id, q.stem, q.paper_id, q.marked, q.hidden, q.source_uri, q.source_page, q.created_at,
    s.question, s.solution_col, s.solution_row, s.work_row, s.kind, s.source, s.source_label, s.quadrant, s.points, s.recipe, s.recipe_grp, s.grp, s.grp_label, s.sheet_name, s.sheet_at, s.earns,
    (s.workbook <> '') AS has_sheet, n.note AS note, n.updated_at AS note_at,
    (SELECT group_concat(t.tag) FROM st_question_tags t WHERE t.question_id = q.id) AS tags,
    (SELECT group_concat(t.tag) FROM st_question_tags t WHERE t.question_id = q.id AND t.his = 1) AS his_tags,
    (SELECT COUNT(*) FROM st_sheet_work w WHERE w.question_id = q.id AND w.completed = 1) AS done_n,
    (SELECT w.rating FROM st_sheet_work w WHERE w.question_id = q.id AND w.completed = 1 ORDER BY w.updated_at DESC, w.id DESC LIMIT 1) AS rating,
    (SELECT w.imported FROM st_sheet_work w WHERE w.question_id = q.id AND w.completed = 1 ORDER BY w.updated_at DESC, w.id DESC LIMIT 1) AS rating_imported,
    (SELECT MAX(w.updated_at) FROM st_sheet_work w WHERE w.question_id = q.id AND w.completed = 1) AS rated_at,
    (SELECT MAX(w.worked_at) FROM st_sheet_work w WHERE w.question_id = q.id) AS worked_at,
    EXISTS (SELECT 1 FROM st_sheet_work w WHERE w.question_id = q.id AND w.completed = 0 AND w.work <> '') AS is_open,
    (SELECT COALESCE(SUM(t.seconds), 0) FROM st_sheet_time t WHERE t.question_id = q.id) AS seconds
  FROM st_questions q JOIN st_sheets s ON s.question_id = q.id LEFT JOIN st_question_notes n ON n.question_id = q.id`;

const stTagsOf = (joined) => String(joined || '').split(',').filter(Boolean);

function stProblemOf(r) {
  return {
    id: r.id, title: r.stem, question: r.question || '', paperId: Number(r.paper_id) || 0, starred: !!r.marked, hidden: !!r.hidden,
    sourceUri: r.source_uri || '', sourcePage: Number(r.source_page) || 0, createdAt: Number(r.created_at) || 0,
    solutionCol: Number(r.solution_col), solutionRow: Number(r.solution_row), workRow: Number(r.work_row), kind: r.kind, source: r.source, sourceLabel: r.source_label,
    quadrant: Number(r.quadrant) || 0, points: r.points == null ? null : Number(r.points), recipe: r.recipe, recipeGroup: r.recipe_grp,
    group: r.grp, groupLabel: r.grp_label, sheetName: r.sheet_name, sheetAt: Number(r.sheet_at) || 0, earns: !!r.earns, hasSheet: !!r.has_sheet,
    note: r.note || '', noteAt: Number(r.note_at) || 0, tags: stTagsOf(r.tags), hisTags: stTagsOf(r.his_tags),
    attempts: Number(r.done_n) || 0, rating: r.rating || '', ratingImported: !!r.rating_imported, ratedAt: Number(r.rated_at) || 0,
    worked: Number(r.worked_at) > 0, open: !!r.is_open, seconds: Number(r.seconds) || 0,
  };
}

/** Problems, in their papers' own order: every one not removed, or those of `ids` or `paperId`. */
async function stListProblems({ ids, paperId, includeHidden = false } = {}) {
  const where = [];
  const params = [];
  if (Array.isArray(ids)) {
    const list = stIdList(ids);
    if (!list.length) return [];
    where.push(`q.id IN (${stPlaceholders(list)})`);
    params.push(...list);
  }
  if (paperId) { where.push('q.paper_id = ?'); params.push(Number(paperId)); }
  if (!includeHidden) where.push('q.hidden = 0');
  return (await db.all(`${ST_PROBLEM_SQL}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY s.grp, s.sheet_name, q.id`, params)).map(stProblemOf);
}

/** A problem's sheet as api.sheets.mount wants it: { workbook, givens, solution, solutionCol, solutionRow, sheetAt }, or null. */
async function stProblemSheet(id) {
  const r = await db.get('SELECT * FROM st_sheets WHERE question_id = ?', [Number(id) || 0]);
  return r ? { workbook: r.workbook, givens: r.givens, solution: r.solution, solutionCol: Number(r.solution_col), solutionRow: Number(r.solution_row), sheetAt: Number(r.sheet_at) || 0 } : null;
}

const ST_SHEET_COLS = ['question', 'workbook', 'givens', 'solution', 'solution_col', 'solution_row', 'work_row', 'kind', 'source', 'source_label', 'quadrant', 'points', 'recipe', 'recipe_grp', 'grp', 'grp_label', 'sheet_name', 'sheet_at', 'earns', 'src', 'src_id'];
const stWhole = (v, none = 0) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.trunc(Number(v)) : none);

function stSheetParams(p) {
  return [
    String(p.question || ''), String(p.workbook || ''), String(p.givens || ''), String(p.solution || ''), stWhole(p.solutionCol, -1), stWhole(p.solutionRow, -1), stWhole(p.workRow, -1),
    String(p.kind || ''), String(p.source || ''), String(p.sourceLabel || ''), stWhole(p.quadrant), p.points == null ? null : Number(p.points), String(p.recipe || ''), String(p.recipeGroup || ''),
    String(p.group || ''), String(p.groupLabel || ''), String(p.sheetName || ''), stWhole(p.sheetAt), p.earns === false ? 0 : 1, String(p.src || ''), stWhole(p.srcId),
  ];
}

/** The statements that add one problem ({ title, question, workbook, …, tags, paperId }), in the order they must run, in one write. */
function stProblemInsertOps(p, now) {
  const question = { format: 'sheet', stem: p.title || p.sheetName || 'Problem', explanation: p.notes || '', origin: 'sheet', originLabel: [p.groupLabel, p.sourceLabel].filter(Boolean).join(' · '), sourceUri: p.sourceUri || '', sourcePage: p.sourcePage || 0, createdAt: p.createdAt || now };
  return [
    { sql: `INSERT INTO st_questions (${ST_QUESTION_COLS.join(', ')}, paper_id) VALUES (${stPlaceholders(ST_QUESTION_COLS)}, ?)`, params: [...stQuestionParams(question, now), Number(p.paperId) || 0] },
    { sql: `INSERT INTO st_sheets (question_id, ${ST_SHEET_COLS.join(', ')}) VALUES ((SELECT MAX(id) FROM st_questions), ${stPlaceholders(ST_SHEET_COLS)})`, params: stSheetParams(p) },
    ...(p.tags || []).map((t) => ({ sql: 'INSERT OR IGNORE INTO st_question_tags (question_id, tag, his, at, src) VALUES ((SELECT MAX(question_id) FROM st_sheets), ?, 0, ?, ?)', params: [String(t), now, String(p.src || '')] })),
  ];
}

/** Add problems (stProblemInsertOps' shape), several in one write. Returns how many. */
async function stAddProblems(problems) {
  const list = problems || [];
  const now = stNow();
  if (!list.length) return 0;
  await db.runAll(list.flatMap((p) => stProblemInsertOps(p, now)));
  _emitDataChanged();
  return list.length;
}

// ── The work on a problem ───────────────────────────────────────────────────

function stSheetWorkOf(r) {
  return { id: r.id, questionId: r.question_id, sessionId: r.session_id, startedAt: r.started_at, updatedAt: r.updated_at, work: r.work || '', rating: r.rating || '', completed: !!r.completed, seconds: r.seconds || 0, imported: !!r.imported, workedAt: r.worked_at || 0, setAsideAt: r.set_aside_at || 0, review: r.review || '' };
}

/** The attempt in progress on a problem, or null. */
async function stOpenSheetWork(questionId) {
  const r = await db.get('SELECT * FROM st_sheet_work WHERE question_id = ? AND completed = 0 AND set_aside_at = 0 ORDER BY started_at DESC LIMIT 1', [Number(questionId) || 0]);
  return r ? stSheetWorkOf(r) : null;
}

/** The newest attempt that holds work, in progress or rated; with `since`, only one saved from then on. */
async function stLatestSheetWork(questionId, since = 0) {
  const r = await db.get("SELECT * FROM st_sheet_work WHERE question_id = ? AND imported = 0 AND work <> '' AND updated_at >= ? ORDER BY updated_at DESC LIMIT 1", [Number(questionId) || 0, Number(since) || 0]);
  return r ? stSheetWorkOf(r) : null;
}

/**
 * Keep the work on a problem: on the attempt in progress, or a new one.
 * `work` the sheet, `worked` true once he changed a cell, `rating` closes
 * the attempt. Returns the attempt's id. Quiet unless it was rated or worked
 * for the first time: an autosave repaints nothing.
 */
async function stSaveSheetWork(questionId, { work, seconds, worked = false, rating = '', sessionId = 0 } = {}) {
  const now = stNow();
  const qid = Number(questionId) || 0;
  const sid = Number(sessionId) || 0;
  const rated = ST_SHEET_RATINGS.includes(rating) ? rating : '';
  let open = await stOpenSheetWork(qid);
  if (!open) {
    const res = await db.run('INSERT INTO st_sheet_work (question_id, session_id, started_at, updated_at) VALUES (?, ?, ?, ?)', [qid, sid, now, now]);
    open = { id: Number(res.lastInsertRowid), workedAt: 0 };
  }
  const first = worked && !open.workedAt;
  const set = { updated_at: now };
  if (work !== undefined) set.work = String(work);
  if (seconds !== undefined) set.seconds = Math.max(0, Math.round(Number(seconds) || 0));
  if (first) set.worked_at = now;
  if (rated) { set.rating = rated; set.completed = 1; }
  if (sid) set.session_id = sid;
  const cols = Object.keys(set);
  await db.run(`UPDATE st_sheet_work SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => set[c]), open.id]);
  if (rated || first) _emitDataChanged();
  return open.id;
}

/** Reset: the attempt in progress goes, its work with it. Ratings and time stay. */
async function stDiscardSheetWork(questionId) {
  await db.run('DELETE FROM st_sheet_work WHERE question_id = ? AND completed = 0 AND set_aside_at = 0', [Number(questionId) || 0]);
  _emitDataChanged();
}

/** Unfinished work from before a quiz, put aside: kept, no longer the attempt in progress. */
async function stSetSheetWorkAside(workId) {
  const now = stNow();
  await db.run('UPDATE st_sheet_work SET set_aside_at = ?, updated_at = ? WHERE id = ? AND completed = 0', [now, now, Number(workId) || 0]);
}

/** Seconds on a problem (question 0: a quiz's own screens) for a local day; below zero takes an idle stretch back. */
async function stAddSheetSeconds(day, questionId, sessionId, seconds) {
  const d = Math.round(Number(seconds) || 0);
  if (!d) return;
  await db.run(
    "INSERT INTO st_sheet_time (day, question_id, session_id, src, seconds) VALUES (?, ?, ?, '', MAX(0, ?)) ON CONFLICT(day, question_id, session_id, src) DO UPDATE SET seconds = MAX(0, seconds + ?)",
    [String(day), Number(questionId) || 0, Number(sessionId) || 0, d, d],
  );
}

/** Seconds on problems by day: Map('YYYY-MM-DD' -> seconds). */
async function stSheetSecondsByDay() {
  return new Map((await db.all('SELECT day, SUM(seconds) AS s FROM st_sheet_time GROUP BY day')).map((r) => [String(r.day), Number(r.s) || 0]));
}

// ── Tags and notes ──────────────────────────────────────────────────────────

/** One way to write a tag: lower case, words joined by hyphens, no commas. */
function stTagName(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[,\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

async function stSetTag(questionId, raw, on) {
  const tag = stTagName(raw);
  if (!tag) return;
  if (on) await db.run('INSERT OR IGNORE INTO st_question_tags (question_id, tag, his, at) VALUES (?, ?, 1, ?)', [Number(questionId) || 0, tag, stNow()]);
  else await db.run('DELETE FROM st_question_tags WHERE question_id = ? AND tag = ?', [Number(questionId) || 0, tag]);
  _emitDataChanged();
}

async function stSetQuestionNote(questionId, text) {
  const note = String(text || '').trim();
  if (note) await db.run('INSERT INTO st_question_notes (question_id, note, updated_at) VALUES (?, ?, ?) ON CONFLICT(question_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at', [Number(questionId) || 0, note, stNow()]);
  else await db.run('DELETE FROM st_question_notes WHERE question_id = ?', [Number(questionId) || 0]);
  _emitDataChanged();
}

// ── What it earned ──────────────────────────────────────────────────────────

/** The XP of every problem, with rewards, the sum of earlier rules, and cash-outs (stSheetXpOf). */
async function stSheetXp() {
  const [work, taken, rewards, cashOuts] = await Promise.all([
    db.all('SELECT w.question_id, w.rating, w.updated_at, w.worked_at, w.imported, w.completed, s.earns FROM st_sheet_work w JOIN st_sheets s ON s.question_id = w.question_id JOIN st_questions q ON q.id = w.question_id WHERE q.hidden = 0'),
    db.get('SELECT COALESCE(MAX(earns_from), 0) AS f, COALESCE(SUM(fixed_xp), 0) AS x FROM st_takeover'),
    db.all('SELECT xp FROM st_rewards'),
    db.all('SELECT at, xp FROM st_cashouts'),
  ]);
  return stSheetXpOf({
    work: work.map((w) => ({ questionId: w.question_id, rating: w.completed ? w.rating : '', updatedAt: w.updated_at, workedAt: w.worked_at, imported: !!w.imported, earns: !!w.earns })),
    from: Number(taken && taken.f) || 0, fixed: Number(taken && taken.x) || 0, rewards, cashOuts,
  });
}

async function stCashOut(xp, cents) {
  await db.run('INSERT INTO st_cashouts (at, xp, cents) VALUES (?, ?, ?)', [stNow(), Math.max(0, Math.round(Number(xp) || 0)), Math.max(0, Math.round(Number(cents) || 0))]);
  _emitDataChanged();
}
