// ═══════════════════════════════════════════════════════════════════════════
// SECTION 18i: PROGRESS — what the page's charts and lists hold (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// The weeks with what was done in each, the papers with their results, the
// past quizzes. Nothing here reads a table, the clock or the screen.

/** The most weeks shown when no plan says which they are. */
const ST_PROGRESS_WEEKS = 12;

/**
 * The weeks up to this one: [{ label ('Week 3'; its Monday with no plan),
 * short ('3'), monday, sunday, hours, problems, questions }]. `studied` as
 * stStudiedByDay; `problems` and `questions` the day of each one done.
 */
function stProgressWeeks({ plan = null, studied = new Map(), problems = [], questions = [], today }) {
  const counted = (days, w) => days.filter((d) => d >= w.monday && d <= w.sunday).length;
  let weeks = plan ? stDayWeeks(plan.start, plan.exam, plan.phases).filter((w, i) => i === 0 || w.monday <= today)
    .map((w) => ({ label: `Week ${w.n}`, short: String(w.n), monday: w.monday, sunday: w.sunday })) : [];
  if (!plan) {
    const first = [...studied.keys(), ...problems, ...questions].sort()[0] || today;
    const last = stDayMonday(today);
    for (let m = stDayMonday(first); m <= last; m = stPlanAddDays(m, 7)) weeks.push({ label: stHomeDate(m), short: `${Number(m.slice(8))}/${Number(m.slice(5, 7))}`, monday: m, sunday: stPlanAddDays(m, 6) });
    weeks = weeks.slice(-ST_PROGRESS_WEEKS);
  }
  return weeks.map((w) => ({ ...w, hours: Math.round(stStudiedIn(studied, w.monday, w.sunday) / 6) / 10, problems: counted(problems, w), questions: counted(questions, w) }));
}

/**
 * The papers with the counts of one kind: [{ paperId, name, counts: [good,
 * middling, poor, rest], total }] in the papers' order, then what has no
 * paper. A paper with nothing of the kind is left out.
 */
function stProgressPapers(papers, rows, kind) {
  const by = stBankCounts((rows || []).filter((r) => r.kind === kind && !r.exam)).papers;
  const line = (paperId, name) => { const counts = by.get(paperId) || stProgressZero(); return { paperId, name, counts, total: counts.reduce((a, n) => a + n, 0) }; };
  return [...(papers || []).filter((p) => !p.removed).map((p) => line(p.id, p.name)), line(0, 'No paper')].filter((x) => x.total > 0);
}

/** The papers with what one tool reports of them, as stProgressPapers' rows, with the groups to open it on. */
function stProgressToolPapers(papers, groups) {
  const live = (papers || []).filter((p) => !p.removed);
  return stProgressMatch(live.map((p) => ({ name: p.name, also: p.alsoCalled })), groups || []).matched.map((mine, i) => {
    const counts = mine.reduce((a, g) => stProgressAdd(a, stProgressCountsOf(g)), stProgressZero());
    return { paperId: live[i].id, name: live[i].name, counts, total: counts.reduce((a, n) => a + n, 0), groups: mine.map((g) => g.group) };
  }).filter((x) => x.total > 0);
}

/**
 * The quizzes as listed: the open ones first (newest first), then the
 * finished: [{ id, name, open, figure }]. A finished one's figure is what
 * was right or Easy of what it asked; of an exam marked in points, the
 * points kept of the points there were; of an open one, how many are done.
 * `sessions` are [{ id, name, startedAt, finishedAt, total, done, good,
 * points, lost }] (points null when not every question of it is marked).
 */
function stProgressQuizzes(sessions) {
  const list = (sessions || []).filter((s) => s.total > 0).map((s) => {
    const marked = s.finishedAt && s.points !== null && s.points !== undefined;
    const figure = marked ? `${stHomeNum(s.points - s.lost)} of ${stHomeNum(s.points)} points` : `${s.finishedAt ? s.good : s.done} of ${s.total}`;
    return { id: s.id, name: s.name || 'Quiz', open: !s.finishedAt, at: s.finishedAt || s.startedAt, figure };
  });
  return list.sort((a, b) => Number(b.open) - Number(a.open) || b.at - a.at || b.id - a.id).map(({ at, ...x }) => x);
}
