// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 18b: HOME — what the page says, worked out (pure)
// ═══════════════════════════════════════════════════════════════════════════════
//
// The words and figures Home draws (61-home.js), from the record as
// 21-record.js hands it over and the day arithmetic of 18-day-model.js:
// the exam line, the line of weeks, the week as seven days, a day's line,
// its tasks as rows, the row a carried task is, the closed day, "So far".
// Nothing here reads a table, the clock or the screen: `today` is handed in.

const ST_HOME_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A date as it is said: "5 December", with `year` "5 December 2026", with `weekday` "Saturday 5 December". */
function stHomeDate(iso, { year = false, weekday = false } = {}) {
  if (!stPlanDateOf(iso)) return '';
  const words = `${Number(iso.slice(8, 10))} ${ST_HOME_MONTHS[Number(iso.slice(5, 7)) - 1]}${year ? ` ${iso.slice(0, 4)}` : ''}`;
  return weekday ? `${ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(iso)]} ${words}` : words;
}

/** What a day is called from today: "Today", "Tomorrow", "Yesterday", its weekday inside a week either way, else its date. */
function stHomeDayName(date, today) {
  const by = stPlanDaysBetween(today, date);
  if (by === 0) return 'Today';
  if (by === 1) return 'Tomorrow';
  if (by === -1) return 'Yesterday';
  return Math.abs(by) < 7 ? ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(date)] : stHomeDate(date);
}

/** Hours as a figure: "3 h", "1.5 h". */
const stHomeHours = (h) => `${stPlanH(Number(h) || 0)} h`;

/** A number of hours to two places with no trailing zeros: 0, 0.5, 9, 71.25. */
const stHomeNum = (n) => String(stPlanRound(Number(n) || 0));

/** The paper a day is on: the one he put on it, else the paper most of its tasks are of (the first of them on a tie); 0 for none. */
function stHomePaperOfDay(eff, tasks) {
  if (eff && eff.paperId) return Number(eff.paperId);
  return stHomePapersOfDay(eff, tasks)[0] || 0;
}

/** Every paper of a day, the day's own first, then by how many of its tasks are of each (the earlier task first on a tie). */
function stHomePapersOfDay(eff, tasks) {
  const count = new Map();
  for (const t of stDayOrdered(tasks || [])) { const id = Number(t.paperId) || 0; if (id) count.set(id, (count.get(id) || 0) + 1); }
  const own = eff && eff.paperId ? Number(eff.paperId) : 0;
  const rest = [...count.keys()].filter((id) => id !== own).sort((a, b) => count.get(b) - count.get(a));
  return own ? [own, ...rest] : rest;
}

/**
 * The exam line: { date ("30 April 2027"), week: { n, of }, phase (today's,
 * '' for none), daysToGo, done, planned (hours this week), before (the plan
 * has not started), over (the exam is past) }.
 */
function stHomeExamLine(plan, today, hoursWeek) {
  const week = stDayWeekOf(plan.start, plan.exam, today);
  const phase = stDayPhaseOn(plan.phases, today);
  return {
    date: stHomeDate(plan.exam, { year: true }),
    week,
    phase: phase ? String(phase.name || '') : '',
    daysToGo: stDayDaysToGo(plan.exam, today),
    done: stHomeNum(hoursWeek ? hoursWeek.done : 0),
    planned: stHomeNum(hoursWeek ? hoursWeek.planned : 0),
    before: today < plan.start,
    over: today >= plan.exam,
  };
}

/** The hours of this week as the page says them: "50 min of 12 h", "1 h 30 min of 12 h", "0 h of 12 h" (`hoursWeek`: { done, planned } in hours, and `minutes` done when known: hours rounded to hundredths lose a minute, 8.52 min read "8 min"). */
function stHomeWeekHours(hoursWeek) {
  const exact = hoursWeek ? Number(hoursWeek.minutes) : NaN;
  const minutes = Math.round(Number.isFinite(exact) ? exact : (Number(hoursWeek && hoursWeek.done) || 0) * 60);
  return `${minutes > 0 ? stWorkTimeWords(minutes) : '0 h'} of ${stHomeNum(hoursWeek ? hoursWeek.planned : 0)} h`;
}

/** A task's minutes as its row says them: { text ("45 min"), label (what the button is called: "45 minutes, change") }. */
function stHomeMinutesWords(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  return { text: `${m} min`, label: `${m} ${m === 1 ? 'minute' : 'minutes'}, change` };
}

/**
 * Where the phases' names go under the line of weeks (`w`: what stHomeWeeks
 * gives): [{ from (the first week, 1 first), span (how many weeks), now (the
 * current phase is one of them), phases: [{ name, now }] }] in the order of
 * the weeks, so a name sits under its own weeks. A phase that is no week's
 * own (shorter than a week, inside another's) is named beside the phase of
 * the week `fallback(name)` says it starts in, under that week when it is
 * nobody's.
 */
function stHomePhaseSpans(w, fallback = () => 1) {
  const weeks = w.weeks || [];
  const cells = [];
  const late = [];
  for (const p of w.phases || []) {
    const mine = weeks.map((wk, i) => (wk.phase === p.name ? i + 1 : 0)).filter(Boolean);
    if (mine.length) cells.push({ from: mine[0], span: mine[mine.length - 1] - mine[0] + 1, now: !!p.now, phases: [{ name: p.name, now: !!p.now }] });
    else late.push(p);
  }
  for (const p of late) {
    const at = Math.max(1, Math.min(weeks.length || 1, Number(fallback(p.name)) || 1));
    let cell = cells.find((c) => at >= c.from && at < c.from + c.span);
    if (!cell) { cell = { from: at, span: 1, now: false, phases: [] }; cells.push(cell); }
    cell.phases.push({ name: p.name, now: !!p.now });
    cell.now = cell.now || !!p.now;
  }
  return cells.sort((x, y) => x.from - y.from);
}

/**
 * The line of weeks to the exam: { label (for a screen reader), weeks: [{ n,
 * state: 'past' | 'now' | 'next', phase, rest (no day of it has hours) }],
 * phases: [{ name, weeks (how many weeks it is the phase of, at least one),
 * now }] } with every phase of the plan named once, in the plan's order.
 */
function stHomeWeeks(plan, today) {
  const at = stDayWeekOf(plan.start, plan.exam, today);
  const weeks = stDayWeeks(plan.start, plan.exam, plan.phases).map((w) => {
    let hours = 0;
    for (let d = w.monday; d <= w.sunday; d = stPlanAddDays(d, 1)) hours += stDayEffective(plan, d).hours;
    return { n: w.n, state: w.n < at.n ? 'past' : w.n === at.n ? 'now' : 'next', phase: w.phase, rest: !(hours > 0) };
  });
  const nowPhase = stDayPhaseOn(plan.phases, today);
  const phases = (plan.phases || []).slice().sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : (Number(a.ord) || 0) - (Number(b.ord) || 0)))
    .map((p) => ({ name: String(p.name || ''), weeks: Math.max(1, weeks.filter((w) => w.phase === p.name).length), now: !!nowPhase && nowPhase === p }))
    .filter((p) => p.name);
  const where = at.n > 0 ? `week ${at.n} of ${at.of}` : `${at.of} ${at.of === 1 ? 'week' : 'weeks'}`;
  return { label: `Weeks to the exam: ${where}${nowPhase ? `, ${nowPhase.name}` : ''}`, weeks, phases };
}

/**
 * The week as the day strip takes it: seven days, Monday to Sunday, each {
 * value (its date), name ("Sat"), figure ("3 h" or "Off"), sub (its paper),
 * progress (the ticked minutes of its hours, 0 to 1; none for a day off),
 * off, today, pinned (he set the day: its hours, off, or a paper on it),
 * label ("Saturday 5 December, today, 3 h, hours set by you, Mack (1994)") }.
 * `tasksByDate` is a Map of date → tasks, `paperName` gives a paper's name.
 * The exam's day is named so.
 */
function stHomeStrip(plan, today, tasksByDate, paperName, { of = today, numbered = false } = {}) {
  return stDayWeek(plan, of).map((eff) => {
    const tasks = tasksByDate.get(eff.date) || [];
    const paper = paperName(stHomePaperOfDay(eff, tasks)) || '';
    const done = tasks.filter(stDayTaskDone).reduce((a, t) => a + stDayMinutesOf(t), 0);
    const figure = eff.off ? 'Off' : stHomeHours(eff.hours);
    const isExam = eff.date === plan.exam;
    const sub = isExam ? 'Exam' : eff.off ? (eff.breakName || (tasks.length ? paper : '')) : paper;
    const own = plan.days && typeof plan.days.get === 'function' ? plan.days.get(eff.date) : null;
    // What he set on the day, in words: its hours or its day off, and a paper he put on it.
    const set = eff.inPlan && own ? [own.off ? 'off by you' : own.hours !== null && own.hours !== undefined ? 'hours set by you' : ''].filter(Boolean) : [];
    const paperWords = paper && eff.paperId && Number(eff.paperId) === stHomePaperOfDay(eff, tasks) ? `${paper}, put there by you` : paper;
    return {
      value: eff.date,
      name: `${ST_PLAN_WEEKDAYS[stPlanWeekdayIndex(eff.date)]}${numbered ? ` ${Number(eff.date.slice(8))}` : ''}`,
      figure, sub,
      ...(eff.off ? {} : { progress: Math.min(1, done / (eff.hours * 60)) }),
      off: eff.off, today: eff.date === today, pinned: !!(eff.inPlan && own),
      label: [stHomeDate(eff.date, { weekday: true }), eff.date === today ? 'today' : '', isExam ? 'exam day' : '', eff.off ? (set[0] === 'off by you' ? '' : 'off') : figure, ...set, isExam ? '' : eff.off ? sub : paperWords].filter(Boolean).join(', '),
    };
  });
}

/** A day's line under its name: "Saturday · 3 h planned · 50 min done", a day off said so. */
function stHomeDayLine(eff, tasks, today) {
  const parts = [];
  if (Math.abs(stPlanDaysBetween(today, eff.date)) < 2) parts.push(ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(eff.date)]);
  else parts.push(stHomeDate(eff.date));
  if (eff.off) parts.push(eff.breakName ? `Day off, ${eff.breakName}` : 'Day off');
  else parts.push(`${stHomeHours(eff.hours)} planned`);
  const done = (tasks || []).filter(stDayTaskDone).reduce((a, t) => a + stDayMinutesOf(t), 0);
  if (done > 0) parts.push(`${stWorkTimeWords(done)} done`);
  return parts.join(' · ');
}

/**
 * A day's tasks as rows, in their order: [{ task, done, minutes (what the
 * field holds: what it took once ticked, else what it is planned at), next
 * (the first one not ticked) }].
 */
function stHomeRows(tasks) {
  const list = stDayOrdered(tasks || []);
  const next = list.find((t) => !stDayTaskDone(t)) || null;
  return list.map((task) => ({ task, done: stDayTaskDone(task), minutes: Math.round(stDayMinutesOf(task)), next: task === next }));
}

/**
 * A row's Start ('primary', 'secondary' or ''): every task not ticked whose
 * work can be opened has one, so a later task (the day's cards after its
 * reading) is started where it is; the next one's is the day's main action.
 */
function stHomeStartKind(row, canOpen) {
  if (!row || row.done || !canOpen) return '';
  return row.next ? 'primary' : 'secondary';
}

/** The mark of a carried task: "From yesterday", "From Friday", "From 27 November". */
function stHomeFrom(date, today) {
  const name = stHomeDayName(date, today);
  return `From ${name === 'Yesterday' ? 'yesterday' : name}`;
}

/**
 * The closed day: { done ("3 tasks, 1 h 15 min"), tomorrow ("Tomorrow: Mack
 * (1994), 3 h planned") }. Tomorrow is the day after today; when it is off
 * the line says so and names the next day with hours.
 */
function stHomeClosed(plan, today, tasksToday, tasksByDate, paperName) {
  const minutes = (tasksToday || []).reduce((a, t) => a + (stDayTaskDone(t) ? stDayMinutesOf(t) : 0), 0);
  const n = (tasksToday || []).length;
  const done = `${n} ${n === 1 ? 'task' : 'tasks'}${minutes > 0 ? `, ${stWorkTimeWords(minutes)}` : ''}`;
  const dayWords = (date) => {
    const eff = stDayEffective(plan, date);
    const paper = paperName(stHomePaperOfDay(eff, tasksByDate.get(date) || []));
    return [paper, `${stHomeHours(eff.hours)} planned`].filter(Boolean).join(', ');
  };
  const next = stPlanAddDays(today, 1);
  if (next >= plan.exam) return { done, tomorrow: next === plan.exam ? 'Tomorrow: the exam.' : '' };
  if (stDayEffective(plan, next).hours > 0) return { done, tomorrow: `Tomorrow: ${dayWords(next)}` };
  const after = stDayNextStudyDay(plan, next);
  return { done, tomorrow: `Tomorrow: a day off.${after ? ` Next: ${stHomeDayName(after, today)}, ${dayWords(after)}` : ''}` };
}

/**
 * "So far" as rows: [{ label, figure, part (0 to 1) }]: the papers done of
 * the subject's, the hours done of the plan's, a row for each tool that
 * reports work on the subject's papers (`tools`: [{ name, good, tried }]),
 * and the level his XP has reached once any is earned.
 */
function stHomeSoFar(soFar, tools = []) {
  if (!soFar) return [];
  const part = (a, b) => (b > 0 ? Math.min(1, a / b) : 0);
  return [
    { label: 'Papers', figure: `${soFar.papersDone} of ${soFar.papers} papers`, part: part(soFar.papersDone, soFar.papers) },
    { label: 'Hours', figure: `${stHomeNum(soFar.hoursDone)} of ${stHomeNum(soFar.hours)}`, part: part(soFar.hoursDone, soFar.hours) },
    ...tools.filter((t) => t && t.tried > 0).map((t) => ({ label: `${t.name} right`, figure: `${t.good} of ${t.tried} tried`, part: part(t.good, t.tried) })),
    ...[stXpRow(soFar.xp)].filter(Boolean),
  ];
}

/** What a kind of task is called where he picks one. */
const ST_HOME_KIND_WORDS = { read: 'Reading', notes: 'Notes', problems: 'Problems', mixed: 'Mixed problems', hard: 'Hard problems', new: 'New problems', starred: 'Starred problems', due: 'Problems due again', cards: 'Cards', quiz: 'Quiz', exam: 'Practice exam', other: 'Other' };

/**
 * Add Task's form as a task for the record, or null when it has no title: {
 * title, kind, paperId, minutes, count, tag }. A kind not known is 'other';
 * minutes not a number, or below none, are none. A task whose problems a tool
 * chooses needs no title: its count, tag and paper (`paperName`) say it, and
 * its minutes come from its count until he gives them.
 */
function stHomeDraftTask(draft) {
  const d = draft || {};
  const kind = ST_TASK_KINDS.includes(String(d.kind)) ? String(d.kind) : 'other';
  const pick = stIsPick(kind);
  const count = pick ? Math.max(0, Math.floor(Number(d.count) || 0)) : 0;
  const tag = pick ? String(d.tag || '').replace(/[\s,]+/g, ' ').trim().replace(/^#/, '') : '';
  const title = String(d.title || '').replace(/\s+/g, ' ').trim() || stPickWords(kind, { count, tag, paper: String(d.paperName || '') });
  if (!title) return null;
  const minutes = Number(d.minutes);
  return { title, kind, paperId: Number(d.paperId) || 0, minutes: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : stPickMinutes(kind, count), ...(pick ? { count, tag } : {}) };
}

/**
 * Study's card on the app's Home, from the record: the model stHomeCard
 * reads. `plans` are [{ subject: { id, name, bankId }, eff (today), phase,
 * tasks (today's), carried, doneHours }].
 */
function stHomeCardModel(plans) {
  return {
    subjects: (plans || []).map((p) => ({
      id: p.subject.id, name: p.subject.name, bankId: p.subject.bankId,
      plan: { today: { planned: p.eff.hours, done: p.doneHours, phase: p.phase }, tasks: p.tasks, carry: p.carried },
    })),
  };
}

/**
 * What Study has for the app's Home: one card for today. The number is the
 * hours the plans give today (every subject's together), the line says the
 * phase and what is done, and the action opens Study's Home when the day has
 * tasks, a session on the subject with the most hours when it has none.
 * Null when no plan gives today any hours.
 */
function stHomeCard(model) {
  const withToday = model.subjects.filter((s) => s.plan && s.plan.today && s.plan.today.planned > 0);
  if (!withToday.length) return null;
  const planned = stPlanRound(withToday.reduce((sum, s) => sum + s.plan.today.planned, 0));
  const done = stPlanRound(withToday.reduce((sum, s) => sum + (s.plan.today.done || 0), 0));
  const lead = withToday.slice().sort((a, b) => b.plan.today.planned - a.plan.today.planned)[0];
  const doneWords = done > 0 ? `${done < 0.1 ? `${Math.max(1, Math.round(done * 60))} min` : stHomeHours(done)} done.` : 'Not started.';
  const where = withToday.length === 1
    ? `${lead.name}${lead.plan.today.phase ? `, ${lead.plan.today.phase}` : ''}.`
    : `${withToday.length} subjects.`;
  return {
    id: 'today', icon: 'px-study', number: String(planned), unit: planned === 1 ? 'hour planned' : 'hours planned',
    line: `${where} ${doneWords}`,
    // Today's tasks when the plan placed any, a session when not.
    action: withToday.some((s) => (s.plan.tasks || []).length || (s.plan.carry || []).length)
      ? { label: 'Open Today', icon: 'calendar-check', command: 'study.openHome' }
      : { label: 'Start Session', icon: 'play', command: 'study.open', args: [{ bankIds: [lead.bankId] }] },
  };
}

/** Study's first step on the app's Home, when there is no subject yet: a card with no number. */
const ST_HOME_FIRST_STEP = {
  id: 'today', icon: 'px-study', line: 'A subject: an exam\'s papers, their files and your notes, with a plan to the exam.',
  action: { label: 'New Subject…', icon: 'plus', command: 'study.newSubject' },
};

/**
 * The subjects as things for the app's Home, the one last worked on first.
 * `rows`: { id, name, created_at, papers, last_day } (last_day: the last day
 * with work logged, 'YYYY-MM-DD' or null). The work log keeps days, not
 * hours: a subject worked on today is put at noon or now, whichever is
 * earlier; on an earlier day, at that day's end.
 */
function stHomeSubjectItems(rows, now, open) {
  const at = (r) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(r.last_day || ''));
    if (!m) return Number(r.created_at) || 0;
    const noon = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).getTime();
    const end = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59).getTime();
    return Math.max(Number(r.created_at) || 0, end <= now ? end : Math.min(now, noon));
  };
  return (rows || []).map((r) => {
    const papers = Number(r.papers) || 0;
    return {
      id: String(r.id), title: r.name || 'Untitled', kind: 'Subject', icon: 'px-study',
      summary: r.last_day ? `Last worked on ${r.last_day}.` : 'No work logged yet.',
      stat: { value: String(papers), unit: papers === 1 ? 'paper' : 'papers' },
      touchedAt: at(r), open: () => open(Number(r.id)),
    };
  }).sort((a, b) => b.touchedAt - a.touchedAt);
}

/**
 * Has the old plan stopped changing? True once it is read, not waiting to be
 * read again, and nothing touched it for `quiet` ms: its tasks are placed
 * again when the tools' counts arrive, and the record takes them once, so it
 * waits for the last of that. `live` is 29-plans.js's state of the plan.
 */
function stHomePlanSettled(live, now, quiet = 2500) {
  if (!live || !live.synced) return false;
  if (live.problem) return true;
  if (live.dirty) return false;
  return now - Math.max(Number(live.touchedAt) || 0, Number(live.readAt) || 0) >= quiet;
}
