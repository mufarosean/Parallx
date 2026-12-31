// ═══════════════════════════════════════════════════════════════════════════
// SECTION 67a: PROGRESS — read from the record, and Cash Out
// ═══════════════════════════════════════════════════════════════════════════

/** Keep the rewards earned and not kept yet (ST_REWARDS): each is dated once and pays once. */
async function stRewardsEarned() {
  const have = new Set((await db.all('SELECT id FROM st_rewards')).map((r) => String(r.id)));
  if (ST_REWARDS.every((r) => have.has(r.id))) return;
  // A record still being taken over says last from when its work earns: until then nothing is judged by it.
  if (_stTake.running) return;
  const offered = _api && _api.records ? _api.records.list() : [];
  if (offered.length) { const whole = new Set((await db.all('SELECT * FROM st_takeover WHERE at > 0')).map((r) => String(r.src))); if (offered.some((r) => !whole.has(String(r.id)))) return; }
  const [problems, work, taken, quizzes] = await Promise.all([
    db.all('SELECT q.id, q.paper_id, s.grp, s.earns FROM st_questions q JOIN st_sheets s ON s.question_id = q.id WHERE q.hidden = 0'),
    db.all('SELECT question_id, rating, updated_at, worked_at, imported, completed FROM st_sheet_work'),
    db.get('SELECT COALESCE(MAX(earns_from), 0) AS f FROM st_takeover'),
    db.get("SELECT COUNT(*) AS n FROM st_sessions WHERE finished_at > 0 AND (src <> '' OR json_extract(scope_json, '$.kind') = 'quiz')"),
  ]);
  const facts = stRewardFacts({
    problems: problems.map((p) => ({ id: p.id, group: Number(p.paper_id) || p.grp || '', earns: !!p.earns })),
    work: work.map((w) => ({ questionId: w.question_id, rating: w.completed ? w.rating : '', updatedAt: w.updated_at, workedAt: w.worked_at, imported: !!w.imported })),
    from: Number(taken && taken.f) || 0, quizzes: Number(quizzes && quizzes.n) || 0,
  });
  for (const r of ST_REWARDS) if (!have.has(r.id) && r.earned(facts)) await db.run('INSERT OR IGNORE INTO st_rewards (id, title, xp, at) VALUES (?, ?, ?, ?)', [r.id, r.title, r.xp, stNow()]);
}

/** Dollars per 100 XP; 0: XP is not cash. */
const stXpRate = () => Math.max(0, Number(cfg('xpCashRate', 0)) || 0);

/** Cash Out…: what is left, at the rate set, paid by him to himself and noted. */
async function stCmdCashOut() {
  const xp = await stRecXp();
  const cents = xp ? stXpCents(xp.left, stXpRate()) : 0;
  if (!cents) return false;
  const ok = await _api.window.showConfirmModal({
    message: `Cash out ${xp.left} XP for ${stXpDollars(cents)}?`,
    detail: 'Pay yourself, then this notes it. The XP stays on your level; only what is left to cash out goes down.',
    confirmLabel: 'Cash Out',
  });
  if (!ok) return false;
  await stCashOut(xp.left, cents);
  return true;
}

/** Every quiz with a question of `ids` in it, as stProgressQuizzes takes them. */
async function stProgressSessions(ids) {
  const [rows, items, ratings, points] = await Promise.all([
    db.all("SELECT id, name, started_at, finished_at FROM st_sessions ORDER BY id"),
    db.all("SELECT i.session_id, i.question_id, i.status, q.format FROM st_session_items i JOIN st_questions q ON q.id = i.question_id ORDER BY i.id"),
    db.all("SELECT session_id, question_id, rating FROM st_sheet_work WHERE completed = 1 AND rating <> '' ORDER BY updated_at"),
    db.all('SELECT m.question_id, m.points, m.lost FROM st_exam_marks m JOIN st_sheets s ON s.question_id = m.question_id'),
  ]);
  const rated = new Map(ratings.map((r) => [`${r.session_id}|${r.question_id}`, r.rating]));
  const marked = new Map(points.map((m) => [m.question_id, m]));
  const by = new Map();
  for (const i of items) { if (!by.has(i.session_id)) by.set(i.session_id, []); by.get(i.session_id).push(i); }
  return rows.filter((s) => (by.get(s.id) || []).some((i) => ids.has(i.question_id))).map((s) => {
    const mine = by.get(s.id);
    // A question asked again in the session counts as it stands last.
    const last = new Map(mine.map((i) => [i.question_id, i]));
    const of = [...last.values()].map((i) => ({ id: i.question_id, rating: rated.get(`${s.id}|${i.question_id}`) || '', status: i.status }));
    const all = of.every((x) => marked.has(x.id));
    return {
      id: s.id, name: s.name, startedAt: s.started_at, finishedAt: s.finished_at, total: of.length,
      done: of.filter((x) => x.rating || x.status === 'right' || x.status === 'wrong').length,
      good: of.filter((x) => (x.rating ? x.rating === 'easy' : x.status === 'right')).length,
      points: all ? of.reduce((a, x) => a + marked.get(x.id).points, 0) : null, lost: all ? of.reduce((a, x) => a + marked.get(x.id).lost, 0) : null,
    };
  });
}

/** Everything Progress draws, read now: what Papers reads, with { weeks, rows, quizzes, due, xp }. */
async function stProgressLoad(subjectId, today) {
  const data = await stPapersLoad(subjectId, today);
  if (data.state !== 'papers') return data;
  const { subject, plan, papers } = data;
  const rows = await stBankRows(subject.id);
  const ids = new Set(rows.map((r) => r.id));
  const day = (ms) => stPlanLocalDate(Number(ms));
  const [work, marks, xp, sessions] = await Promise.all([
    db.all("SELECT question_id, updated_at, worked_at, completed, rating FROM st_sheet_work WHERE imported = 0"),
    db.all("SELECT i.question_id, i.answered_at FROM st_subject_marks m JOIN st_session_items i ON i.id = m.item_id JOIN st_questions q ON q.id = i.question_id WHERE m.subject_id = ? AND q.format <> 'sheet' AND i.answered_at > 0", [subject.id]),
    stRecXp(), stProgressSessions(ids),
  ]);
  // A problem counts once on a day, on the day it was rated or, not rated, first worked.
  const solved = new Map();
  for (const w of work) { const at = w.completed && w.rating ? w.updated_at : w.worked_at; if (at && ids.has(w.question_id)) solved.set(`${w.question_id}|${day(at)}`, day(at)); }
  const studied = plan ? await stRecStudied(plan) : stStudiedByDay(await stRecLog(subject.id), { exam: today });
  return {
    ...data, rows, xp,
    weeks: stProgressWeeks({ plan, studied, problems: [...solved.values()], questions: marks.map((m) => day(m.answered_at)), today }),
    quizzes: stProgressQuizzes(sessions),
    papers, due: stBankFilter(rows, { result: 'due' }, stNow()),
    rate: stXpRate(),
  };
}

/** Quiz what is due again, the longest waiting and weakest first. */
async function stCmdQuizDue(subjectId) {
  const rows = stBankFilter(await stBankRows(subjectId), { result: 'due' }, stNow());
  if (!rows.length) return null;
  const count = Math.min(rows.length, Math.max(1, Number(cfg('sessionSize', 20)) || 20));
  return stStartQuiz({ subjectId, questionIds: stBankPick(rows, { count, order: 'weak' }), name: 'Due again' });
}
