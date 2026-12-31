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
  const papers = new Set((await stRecPapers(subject.id)).map((p) => p.id));
  const others = new Set((await db.all('SELECT id FROM st_papers WHERE subject_id <> ? AND removed = 0', [subject.id])).map((r) => Number(r.id)));
  const [questions, problems, work, tags] = await Promise.all([
    db.all("SELECT id, stem, paper_id, attempts, last_result, last_answered_at, marked FROM st_questions WHERE bank_id = ? AND bank_id > 0 AND format <> 'sheet' AND hidden = 0 AND answer <> '' ORDER BY id", [Number(subject.bank_id) || 0]),
    db.all("SELECT q.id, q.stem, q.paper_id, q.marked, s.source, s.source_label, s.recipe, s.grp, s.grp_label, s.points, s.sheet_name, s.kind FROM st_questions q JOIN st_sheets s ON s.question_id = q.id WHERE q.format = 'sheet' AND q.hidden = 0 ORDER BY s.grp, q.id"),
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
  const base = (r) => ({ id: r.id, title: r.stem, paperId: paperOf(r.paper_id), starred: !!r.marked, tags: tagsOf.get(r.id) || [] });
  return [
    ...questions.map((r) => ({ ...base(r), kind: 'question', state: stProgressQuestionState(r.last_result || '', Number(r.attempts) > 0), at: Number(r.last_answered_at) || 0,
      started: Number(r.attempts) > 0, source: 'conceptual', sourceLabel: '', recipe: '', exam: '', points: null, order: '' })),
    ...problems.filter((r) => !others.has(Number(r.paper_id))).map((r) => {
      const w = last.get(r.id);
      return { ...base(r), kind: 'problem', state: w ? RATED[w.rating] || 'rest' : 'rest', at: w ? Number(w.updated_at) || 0 : 0,
        started: started.has(r.id), source: r.source || '', sourceLabel: r.source_label || '', recipe: r.recipe || '', exam: r.source === 'exam' ? r.grp_label || r.grp || 'Practice Exam' : '', points: r.points, order: r.sheet_name || '' };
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
 * quiz exists, that one opens. Returns the session, or null with nothing to ask.
 */
async function stStartQuiz({ subjectId = 0, questionIds = [], name = '', exam = false, minutes = 0, paperId = 0, key = '' } = {}, { open = true } = {}) {
  let session = await stQuizOfKey(key);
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
