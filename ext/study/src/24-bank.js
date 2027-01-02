// ═══════════════════════════════════════════════════════════════════════════
// SECTION 24b: THE BANK AND ITS QUIZZES — read and started
// ═══════════════════════════════════════════════════════════════════════════
//
// stBankRows reads every question of a subject as the rows of 18-bank-model.js
// (no sheet is read: those are large). stStartQuiz is the one way a quiz of
// chosen questions starts, from the Questions place, a task of the plan, a
// paper's door or a chart: it makes the session and opens it, and a `key`
// (a task's) opens the same quiz again where it was left.

/** Every question of a subject, problems of no paper of it included (nobody else has them). */
async function stBankRows(subjectId) {
  const subject = await db.get('SELECT id, bank_id FROM st_subjects WHERE id = ?', [Number(subjectId) || 0]);
  if (!subject) return [];
  const live = await stRecPapers(subject.id);
  const papers = new Set(live.map((p) => p.id));
  // A question not put on a paper is on the one its own row names, the name or an Also Called.
  const named = new Map(live.flatMap((p) => stProgressAliases(p.alsoCalled).map((a) => [stProgressFold(a), p.id])).concat(live.map((p) => [stProgressFold(p.name), p.id])));
  // A problem is one thing whatever the sitting: on another subject's paper of the same name, it is on this one's too. On any other paper of theirs it is not here.
  const others = new Map((await db.all('SELECT id, name FROM st_papers WHERE subject_id <> ? AND removed = 0', [subject.id])).map((r) => [Number(r.id), named.get(stProgressFold(r.name)) || 0]));
  const [questions, problems, work, tags] = await Promise.all([
    // The subject's own, and those of a file he imported (their bank belongs to no subject), with how the last answer went when the question keeps no count itself.
    db.all(`SELECT q.id, q.stem, q.paper_id, q.attempts, q.last_result, q.last_answered_at, q.marked, q.provider_ref,
        (SELECT a.correct FROM st_answers a WHERE a.question_id = q.id ORDER BY a.at DESC, a.id DESC LIMIT 1) AS said, (SELECT MAX(a.at) FROM st_answers a WHERE a.question_id = q.id) AS said_at
      FROM st_questions q LEFT JOIN st_banks b ON b.id = q.bank_id
      WHERE q.bank_id > 0 AND (q.bank_id = ? OR b.kind IN ('file', 'report')) AND q.format <> 'sheet' AND q.hidden = 0 AND q.answer <> '' ORDER BY q.id`, [Number(subject.bank_id) || 0]),
    db.all("SELECT q.id, q.stem, q.paper_id, q.marked, q.source_uri, s.source, s.source_label, s.recipe, s.grp, s.grp_label, s.points, s.sheet_name, s.kind FROM st_questions q JOIN st_sheets s ON s.question_id = q.id WHERE q.format = 'sheet' AND q.hidden = 0 ORDER BY s.grp, q.id"),
    db.all('SELECT question_id, rating, completed, updated_at, worked_at, set_aside_at FROM st_sheet_work ORDER BY updated_at'),
    db.all('SELECT question_id, tag FROM st_question_tags ORDER BY tag'),
  ]);
  const tagsOf = new Map();
  for (const t of tags) { if (!tagsOf.has(t.question_id)) tagsOf.set(t.question_id, []); tagsOf.get(t.question_id).push(t.tag); }
  const last = new Map(); const started = new Set();
  for (const w of work) {
    if (w.completed && w.rating) last.set(w.question_id, w);
    else if (w.worked_at && !w.set_aside_at) started.add(w.question_id);
  }
  const RATED = { easy: 'good', medium: 'middling', hard: 'poor' };
  const paperOf = (id) => (papers.has(Number(id)) ? Number(id) : 0);
  // Many problems share a label: each is matched once (stProgressMatch, a missing year forgiven).
  const labels = new Map();
  const byLabel = (label) => { const k = String(label || ''); if (!labels.has(k)) { const at = stProgressMatch(live.map((p) => ({ name: p.name, also: p.alsoCalled })), [{ label: k }]).matched.findIndex((m) => m.length); labels.set(k, at < 0 ? 0 : live[at].id); } return labels.get(k); };
  const saysPaper = (r) => (r.provider_ref && !Number(r.paper_id) ? byLabel(stQuestionMeta({ providerRef: r.provider_ref }).paper) : 0);
  const base = (r) => ({ id: r.id, title: r.stem, paperId: paperOf(r.paper_id) || saysPaper(r), starred: !!r.marked, tags: tagsOf.get(r.id) || [] });
  return [
    ...questions.filter((r) => !others.has(Number(r.paper_id))).map((r) => ({ ...base(r), kind: 'question',
      state: Number(r.attempts) > 0 || r.said == null ? stProgressQuestionState(r.last_result || '', Number(r.attempts) > 0) : r.said ? 'good' : 'poor',
      at: Number(r.last_answered_at) || Number(r.said_at) || 0, started: Number(r.attempts) > 0 || r.said != null, source: 'conceptual', sourceLabel: '', recipe: '', exam: '', points: null, order: '' })),
    ...problems.filter((r) => others.get(Number(r.paper_id)) !== 0).map((r) => {
      const w = last.get(r.id);
      // Its own paper, the same paper of another subject, else the paper its workbook's group names.
      const paperId = paperOf(r.paper_id) || others.get(Number(r.paper_id)) || (r.source === 'exam' ? 0 : byLabel(r.grp_label));
      return { ...base(r), paperId, kind: 'problem', state: w ? RATED[w.rating] || 'rest' : 'rest', at: w ? Number(w.updated_at) || 0 : 0,
        started: started.has(r.id), source: r.source || '', sourceLabel: r.source_label || '', book: stUnitStem(String(r.source_uri || '').split(/[\\/]/).pop() || ''), recipe: r.recipe || '', exam: r.source === 'exam' ? r.grp_label || r.grp || 'Practice Exam' : '', points: r.points, order: r.sheet_name || '' };
    }),
  ];
}

/** The unfinished session made for a key, or the finished one; null when none was. */
async function stQuizOfKey(key) {
  const r = key ? await db.get('SELECT id FROM st_sessions WHERE work_key = ? ORDER BY finished_at > 0, started_at DESC LIMIT 1', [String(key)]) : null;
  return r ? stGetSession(r.id) : null;
}

/** The questions unfinished quizzes hold and he has not answered there. */
async function stHeldByQuizzes() {
  const rows = await db.all("SELECT i.question_id FROM st_session_items i JOIN st_sessions s ON s.id = i.session_id WHERE s.finished_at = 0 AND i.answered_at = 0 AND json_extract(s.scope_json, '$.kind') = 'quiz'");
  return new Set(rows.map((r) => Number(r.question_id)));
}

/**
 * Start a quiz of these questions, in this order, and open it: { subjectId,
 * questionIds, name, exam (true: no solution, rating or verdict until the
 * end), minutes (the time limit, 0 none), paperId, key }. With a key whose
 * quiz exists, that one opens (`fresh`: only while it is unfinished, else a
 * new one). Returns the session, or null with nothing to ask.
 */
async function stStartQuiz({ subjectId = 0, questionIds = [], name = '', exam = false, minutes = 0, paperId = 0, key = '' } = {}, { open = true, fresh = false } = {}) {
  let session = await stQuizOfKey(key);
  if (fresh && session && session.finishedAt) session = null;
  if (!session) {
    const ids = stIdList(questionIds);
    if (!ids.length) return null;
    session = await stCreateSession({
      name: name || 'Quiz', mode: exam ? 'test' : 'practice', answerFormat: 'type', size: ids.length,
      scope: { kind: 'quiz', materialIds: [], questionIds: ids, subjectId: Number(subjectId) || 0, paperId: Number(paperId) || 0, label: name || 'Quiz' },
    });
    await db.run('UPDATE st_sessions SET paper_id = ?, minutes_limit = ?, work_key = ?, touched_at = ? WHERE id = ?', [Number(paperId) || 0, Math.max(0, Math.round(Number(minutes) || 0)), String(key || ''), stNow(), session.id]);
    await stAddSessionItems(session.id, 0, ids);
    session = await stGetSession(session.id);
  }
  if (open) await stOpenPane({ view: session.finishedAt ? 'results' : 'session', sessionId: session.id });
  return session;
}

/** The minutes a question takes to begin with, by kind: what a quiz put on a day asks of it. */
const ST_BANK_MINUTES = { problem: 15, question: 3 };

/**
 * Put a quiz of these rows on a day of the plan: a task that opens it, made
 * now and waiting. `o` as stStartQuiz takes it, with { planId, date, rows }.
 * Returns the task's id.
 */
async function stQuizOnDay({ planId, date, rows = [], ...o }) {
  const planned = Number(o.minutes) || rows.reduce((a, r) => a + (ST_BANK_MINUTES[r.kind] || 5), 0);
  const task = await stRecTaskAdd(planId, date, { kind: 'quiz', title: o.name || stQuizName({ rows }), count: rows.length, paperId: Number(o.paperId) || 0, minutes: planned });
  const id = Number(task && typeof task === 'object' ? task.id : task);
  await stStartQuiz({ ...o, questionIds: rows.map((r) => r.id), key: `task:${id}` }, { open: false });
  return id;
}

/** The quizzes made for a day, or a question opened, that hold no answer yet: they are waiting, not going on. */
async function stWaitingQuizzes() {
  const rows = await db.all("SELECT s.id FROM st_sessions s WHERE s.finished_at = 0 AND s.work_key <> '' AND NOT EXISTS (SELECT 1 FROM st_session_items i WHERE i.session_id = s.id AND i.answered_at > 0) AND NOT EXISTS (SELECT 1 FROM st_sheet_work w WHERE w.session_id = s.id AND w.worked_at > 0)");
  return new Set(rows.map((r) => Number(r.id)));
}

// ── What he does to questions ───────────────────────────────────────────────

/** Move questions to a paper (0: to none). Returns { id: the paper each was on }, to put back. */
async function stBankSetPaper(ids, paperId) {
  const list = stIdList(ids);
  if (!list.length) return {};
  const was = Object.fromEntries((await db.all(`SELECT id, paper_id FROM st_questions WHERE id IN (${stPlaceholders(list)})`, list)).map((r) => [r.id, Number(r.paper_id) || 0]));
  await db.run(`UPDATE st_questions SET paper_id = ? WHERE id IN (${stPlaceholders(list)})`, [Number(paperId) || 0, ...list]);
  _emitDataChanged();
  return was;
}

/** Put on and take off tags, over several questions in one write. */
async function stBankSetTags(ids, add = [], remove = []) {
  const now = stNow();
  const on = [...new Set(add.map(stTagName).filter(Boolean))];
  const off = [...new Set(remove.map(stTagName).filter(Boolean))].filter((t) => !on.includes(t));
  const ops = stIdList(ids).flatMap((id) => [
    ...on.map((t) => ({ sql: 'INSERT OR IGNORE INTO st_question_tags (question_id, tag, his, at) VALUES (?, ?, 1, ?)', params: [id, t, now] })),
    ...off.map((t) => ({ sql: 'DELETE FROM st_question_tags WHERE question_id = ? AND tag = ?', params: [id, t] })),
  ]);
  if (ops.length) await db.runAll(ops);
  _emitDataChanged();
}

/** Take questions out of the lists, or put them back; what was answered stays. */
async function stBankHide(ids, hidden = true) {
  const list = stIdList(ids);
  if (!list.length) return;
  await db.run(`UPDATE st_questions SET hidden = ? WHERE id IN (${stPlaceholders(list)})`, [hidden ? 1 : 0, ...list]);
  _emitDataChanged();
}
