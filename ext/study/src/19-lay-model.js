// ═══════════════════════════════════════════════════════════════════════════
// SECTION 19b: LAYING THE WORK ON THE DAYS — a new plan's phases and tasks,
// a campaign's days, and what a task's quiz is made of (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// A plan opens with learning the papers: each paper has its own run of days,
// and on them its reading, its conceptual questions, its problems and its
// cards together, the reading heavier at first and the practice heavier after.
// Then all of it again, mixed; the hard ones; coverage quizzes; the practice
// exams. A campaign is a phase he names, dates and shapes: so many a study
// day of what he chose. Nothing here reads a table, a clock or the screen.

/** The minutes one of each takes to begin with. */
const ST_LAY_MIN = { page: 8, question: 3, problem: 15, again: 10, card: 0.5, exam: 240 };

/** The minutes a paper's cards take at the end of it, at most. */
const ST_LAY_CARDS = 20;

/** The kinds of phase a new plan can have, in order. `need(c)`: the minutes of it, from stLayCounts. */
const ST_LAY_WORKS = [
  { work: 'Learn', name: 'Learn the papers', need: (all) => { const c = all.learn || all; return c.pages * ST_LAY_MIN.page + c.questions * ST_LAY_MIN.question + c.problems * ST_LAY_MIN.problem + (c.cards || 0) * ST_LAY_CARDS; } },
  { work: 'Mixed', name: 'Everything, mixed', need: (c) => c.problems * ST_LAY_MIN.again + c.questions * ST_LAY_MIN.question },
  { work: 'Hard Ones', name: 'The hard ones', need: (c) => c.hard * ST_LAY_MIN.problem },
  { work: 'Quizzes', name: 'Coverage quizzes', need: (c) => (c.problems >= ST_LAY_COVERAGE_FROM ? c.problems * ST_LAY_MIN.again * ST_LAY_WHOLE : 0) },
  { work: 'Practice Exams', name: 'Practice exams', need: (c) => c.exams * ST_LAY_MIN.exam },
];
/** A quiz is sat whole, so its days are never filled to the last minute: the series is given a quarter more. */
const ST_LAY_WHOLE = 1.25;
/** Fewer problems than this make no series of coverage quizzes: they are one quiz. */
const ST_LAY_COVERAGE_FROM = 30;
/** How many problems a coverage quiz holds, at most. */
const ST_LAY_COVERAGE_SIZE = 20;

/** How many quizzes a series over `problems` has on these days: each short enough for the shortest of them. */
function stLaySeries(problems, days) {
  // A day a campaign or his own tasks leave less than an hour of sizes no quiz.
  const whole = days.filter((d) => d.hours >= 1);
  const least = Math.min(...(whole.length ? whole : days).map((d) => d.hours * 60));
  const size = Math.max(8, Math.min(ST_LAY_COVERAGE_SIZE, Math.floor(least / ST_LAY_MIN.again)));
  return Math.max(1, Math.ceil(problems / size));
}

/** What a subject holds to lay: its papers' pages, questions, problems, those rated hard (a quarter stands for them before he has rated), and practice exams. */
function stLayCounts({ units = [], exams = [], loose = 0 } = {}) {
  const sum = (k) => units.reduce((a, u) => a + Math.max(0, Math.floor(Number(u[k]) || 0)), 0);
  const extra = Math.max(0, Math.floor(Number(loose) || 0));
  const problems = sum('problems') + extra;
  const mine = stLayLearnUnits(units); const of = (k) => mine.reduce((a, u) => a + Math.max(0, Math.floor(Number(u[k]) || 0)), 0);
  const learn = { pages: of('pages'), questions: of('questions'), problems: of('problems') + extra, cards: mine.filter((u) => u.cards > 0).length };
  return { learn, cards: units.some((u) => Number(u.cards) > 0), pages: sum('pages'), questions: sum('questions'), problems, hard: problems ? Math.max(sum('hard'), Math.ceil(problems / 4)) : 0, exams: exams.length, bare: mine.filter((u) => u.whole !== false && !u.pages).length };
}

/** The papers there is still something of to learn, each with what is left of it (`left`, stLayLeft) in place of the whole. */
function stLayLearnUnits(units) {
  return units.map((u) => (u.left ? { ...u, ...u.left } : u)).filter((u) => !u.left || u.pages || u.questions || u.problems || u.cards || u.whole);
}

/** What is left of a paper once these tasks of it are ticked: { ranges (the pages not read), pages, questions, problems, cards, whole (it has no pages to count and is not read) }. */
function stLayLeft(unit, done) {
  const read = done.filter((t) => t.kind === 'read');
  const seen = new Set(read.filter((t) => t.from).flatMap((t) => Array.from({ length: Math.max(1, t.to - t.from + 1) }, (_, i) => t.from + i)));
  const ranges = [];
  for (let p = 1; p <= (unit.pages || 0); p++) if (!seen.has(p)) { const last = ranges[ranges.length - 1]; if (last && last.to === p - 1) last.to = p; else ranges.push({ from: p, to: p }); }
  const count = (kind) => done.filter((t) => t.kind === kind).reduce((a, t) => a + (Number(t.count) || 0), 0);
  return {
    ranges, pages: ranges.reduce((a, r) => a + r.to - r.from + 1, 0), whole: !unit.pages && !read.length,
    questions: Math.max(0, (unit.questions || 0) - count('questions')), problems: Math.max(0, (unit.problems || 0) - count('problems')),
    cards: done.some((t) => t.kind === 'cards') ? 0 : unit.cards || 0,
  };
}

/** The pages `from` to `to` of what is left of a paper, as its guide numbers them: a range for each stretch, since what he has read may lie between. */
function stLayRanges(unit, from, to) {
  if (!unit.ranges) return [{ from, to }];
  const out = []; let at = 1;
  for (const r of unit.ranges) {
    const size = r.to - r.from + 1; const a = Math.max(from, at); const b = Math.min(to, at + size - 1);
    if (a <= b) out.push({ from: r.from + a - at, to: r.from + b - at });
    at += size;
  }
  return out;
}

/** How far learning the papers may stretch when there are more hours than work: past it, the hours go to seeing everything again. */
const ST_LAY_STRETCH = 1.25;

/** The first day of the practice exams' weeks: a week for each exam, never more than a third of the plan. */
function stLayExamsFrom(plan, exams) {
  const days = stPlanDaysBetween(plan.start, plan.exam);
  const weeks = Math.min(exams, Math.max(1, Math.floor(days / 21)));
  const from = stPlanAddDays(plan.exam, -Math.min(7 * weeks, Math.max(1, Math.floor(days / 3))));
  return from <= plan.start ? stPlanAddDays(plan.start, Math.floor(days / 2)) : from;
}

/**
 * The phases of a new plan, one after another from its start to the day
 * before the exam: [{ name, work, items, start, end }]. The practice exams
 * have the last weeks, one a week, the hard ones on the days between. The
 * phases before them share their days by what each needs; hours past the
 * work go to going through everything again (`items` of Mixed counts every
 * time through). One phase "Study" when there is nothing to count; none when
 * no day has hours.
 */
function stLayPhases(plan, counts) {
  const all = stNewPlanStudyDays(plan);
  if (!all.length) return [];
  const last = stPlanAddDays(plan.exam, -1);
  const c = counts;
  const cut = c.exams > 0 ? stLayExamsFrom(plan, c.exams) : '';
  let days = cut ? all.filter((d) => d.date < cut) : all;
  if (!days.length) days = all;
  const examDays = cut ? all.filter((d) => d.date >= cut) : [];
  // Papers with nothing to count yet are still learned: an hour each stands for them. The hard ones have the exams' weeks when there are any.
  const want = ST_LAY_WORKS.filter((p) => p.work !== 'Practice Exams' && !(p.work === 'Hard Ones' && examDays.length))
    .map((p) => ({ name: p.name, work: p.work, minutes: p.need(c) + (p.work === 'Learn' ? c.bare * 60 : 0) })).filter((p) => p.minutes > 0);
  const exams = examDays.length ? [{ name: 'Practice exams', work: 'Practice Exams', items: c.exams, start: cut, end: last }] : [];
  if (!want.length) return exams.length && cut > plan.start ? [{ name: 'Study', work: '', items: 0, start: plan.start, end: stPlanAddDays(cut, -1) }, ...exams] : [{ name: 'Study', work: '', items: 0, start: plan.start, end: last }];
  const items = { Learn: 0, Mixed: c.problems + c.questions, 'Hard Ones': c.hard };
  const have = days.reduce((a, d) => a + d.hours * 60, 0);
  const mixed = want.find((p) => p.work === 'Mixed'); const learn = want.find((p) => p.work === 'Learn');
  const spare = have - want.reduce((a, p) => a + p.minutes, 0);
  if (mixed && spare > 0) {
    const once = mixed.minutes;
    if (learn) { const more = Math.min(spare, learn.minutes * (ST_LAY_STRETCH - 1)); learn.minutes += more; mixed.minutes += spare - more; } else mixed.minutes += spare;
    items.Mixed *= Math.max(1, Math.floor(mixed.minutes / once));
  }
  const runs = stPlanRunsByShare(days, want.map((p) => p.minutes / 60));
  const end = exams.length ? stPlanAddDays(cut, -1) : last;
  return [...runs.map((r, i) => ({ name: want[i].name, work: want[i].work, items: want[i].work === 'Quizzes' ? stLaySeries(c.problems, days.slice(r.from, r.to + 1)) : items[want[i].work], start: i === 0 ? plan.start : days[r.from].date, end: i === runs.length - 1 ? end : stPlanAddDays(days[runs[i + 1].from].date, -1) })), ...exams];
}

const stLayN = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Minutes as a plan says them: to the five, never none. */
const stLayMinutes = (m) => Math.max(5, Math.round(m / 5) * 5);

/** What a mixed task holds, in words: "4 problems and 6 questions". */
function stLayMixWords(problems, questions) {
  return [problems ? stLayN(problems, 'problem') : '', questions ? stLayN(questions, 'question') : ''].filter(Boolean).join(' and ');
}

/**
 * The minutes of reading and of practice on each of a paper's days: every day
 * has its part of the whole by its hours, no day more than another; within
 * that the first days read and the last practise. { read: [], work: [] }.
 */
function stLayShares(unit, days) {
  const n = days.length;
  const all = days.reduce((a, d) => a + d.hours, 0) || 1;
  const pages = (Number(unit.pages) || 0) * ST_LAY_MIN.page || (unit.whole !== false ? 60 : 0);
  const practice = (Number(unit.questions) || 0) * ST_LAY_MIN.question + (Number(unit.problems) || 0) * ST_LAY_MIN.problem;
  const room = days.map((d) => ((pages + practice) * d.hours) / all);
  const read = days.map(() => 0);
  // Reading falls day by day, never past four fifths of a day while there is practice to do beside it; what that leaves goes on the first days with room.
  const weight = days.reduce((a, d, i) => a + d.hours * (n - i), 0) || 1;
  let left = pages;
  days.forEach((d, i) => { read[i] = Math.min(practice ? room[i] * 0.8 : room[i], (pages * d.hours * (n - i)) / weight); left -= read[i]; });
  for (let i = 0; i < n && left > 0.01; i++) { const more = Math.min(left, room[i] - read[i]); read[i] += more; left -= more; }
  return { read, work: room.map((r, i) => Math.max(0, r - read[i])) };
}

/**
 * The tasks of a paper over its days ([{ date, hours }]): its reading, then
 * its questions, problems and cards. The first days are mostly reading and
 * the last mostly practice; everything of the paper is on one of its days.
 */
function stLayPaper(unit, days) {
  const n = days.length;
  const { read, work } = stLayShares(unit, days);
  const cut = (count, weights) => stPlanSpread([Math.max(0, Math.floor(Number(count) || 0))], weights).map((x) => x[0] || null);
  // One or two questions are no quiz: they wait for the next of the paper's days.
  const least = (pieces, n) => {
    let from = 0; let at = -1;
    pieces.forEach((p, i) => { if (!p) return; if (!from) from = p.from; if (p.to - from + 1 >= n) { pieces[i] = { ...p, from }; from = 0; at = i; } else pieces[i] = null; });
    // What is left at the end goes with the last quiz there was.
    if (from) { const to = Math.max(0, Math.floor(Number(unit.questions) || 0)); if (at >= 0) pieces[at] = { ...pieces[at], to }; else pieces[pieces.length - 1] = { item: 0, from, to }; }
    return pieces;
  };
  const pages = cut(unit.pages, read); const questions = least(cut(unit.questions, work), 3); const problems = cut(unit.problems, work);
  return days.flatMap((d, i) => {
    const out = [];
    const put = (t) => out.push({ date: d.date, paperId: Number(unit.id) || 0, from: 0, to: 0, count: 0, ...t });
    const of = (p) => (p ? p.to - p.from + 1 : 0);
    if (pages[i]) for (const r of stLayRanges(unit, pages[i].from, pages[i].to)) put({ kind: 'read', title: stPlanTaskWords('Read', unit.name, r, false), from: r.from, to: r.to, minutes: of(r) * ST_LAY_MIN.page });
    // One with no pages to count is read whole; one whose reading is over is not read again.
    if (!unit.pages && unit.whole !== false && i === 0) put({ kind: 'read', title: `Read ${unit.name}`, minutes: 60 });
    if (questions[i]) put({ kind: 'questions', title: `${stLayN(of(questions[i]), 'question')} on ${unit.name}`, count: of(questions[i]), minutes: of(questions[i]) * ST_LAY_MIN.question });
    if (problems[i]) put({ kind: 'problems', title: `${stLayN(of(problems[i]), 'problem')} on ${unit.name}`, count: of(problems[i]), minutes: of(problems[i]) * ST_LAY_MIN.problem });
    if (unit.cards > 0 && i === n - 1) put({ kind: 'cards', title: `Cards on ${unit.name}`, minutes: Math.min(20, unit.cards * ST_LAY_MIN.card) });
    return out;
  });
}

/** The study days of a phase, in order: [{ date, hours }]. */
const stLayDaysOf = (plan, phase, from = '') => stNewPlanStudyDays(plan).filter((d) => d.date >= phase.start && d.date <= phase.end && (!from || d.date >= from));

/** How long the cards take on a day of the last weeks, when the subject has cards. */
const ST_LAY_CARDS_DUE = 10;

/**
 * For the time a day of the last weeks has left ([] when that is less than two
 * problems' time): the cards that are due, then what is due again. That task
 * has no count: its quiz holds what its minutes do, problems and questions as
 * long as each takes (stBankFill).
 */
function stLayDue(day, taken, counts) {
  const room = day.hours * 60 - taken;
  if (room < ST_LAY_MIN.again * 2) return [];
  const cards = counts.cards && room >= ST_LAY_CARDS_DUE + ST_LAY_MIN.again * 2 ? [{ kind: 'cards', title: 'Cards', minutes: ST_LAY_CARDS_DUE }] : [];
  const left = Math.min(120, Math.floor((room - (cards.length ? ST_LAY_CARDS_DUE : 0)) / 5) * 5);
  return [...cards, ...(counts.problems + counts.questions ? [{ kind: 'due', title: 'Due again', count: 0, minutes: left }] : [])];
}

/** So many of these ids, in their order, as the minutes hold: a problem seen again and a question each take their own time. One at least. */
function stBankFill(ids, rows, minutes) {
  const kind = new Map(rows.map((r) => [r.id, r.kind])); const out = []; let left = minutes;
  for (const id of ids) {
    const takes = kind.get(id) === 'question' ? ST_LAY_MIN.question : ST_LAY_MIN.again;
    if (out.length && takes > left + 4) continue;
    out.push(id); left -= takes;
    if (left < ST_LAY_MIN.question) break;
  }
  return out;
}

/** The minutes a paper takes to learn; an hour stands for one with nothing to count. */
const stLayNeed = (u) => Math.max(1, (u.pages ? u.pages * ST_LAY_MIN.page : u.whole === false ? 0 : 60) + (u.questions || 0) * ST_LAY_MIN.question + (u.problems || 0) * ST_LAY_MIN.problem + (u.cards > 0 ? ST_LAY_CARDS : 0));

/** How much of a day a paper may leave over at its edge before the next one begins in it. */
const ST_LAY_EDGE = 0.25;

/** The papers over the days that learn them. */
function stLayLearn(units, days) {
  if (!units.length || !days.length) return [];
  const needs = units.map(stLayNeed);
  const total = needs.reduce((a, b) => a + b, 0);
  const hours = days.reduce((a, d) => a + d.hours, 0) || 1;
  // The papers one after another over the hours there are, each its part of them: where one ends in a day the next begins,
  // so every day holds as much as the others. A meeting close to the edge of a day is put on the edge: that day is one paper's.
  const edges = [0]; for (const d of days) edges.push(edges[edges.length - 1] + d.hours);
  const meet = []; let cum = 0;
  units.forEach((u, i) => {
    cum += needs[i];
    const at = (hours * cum) / total;
    const k = Math.max(1, edges.findIndex((e) => e >= at - 1e-9));
    const size = edges[k] - edges[k - 1];
    const near = Math.max(0.5, size * ST_LAY_EDGE);
    const snapped = at - edges[k - 1] < near ? edges[k - 1] : edges[k] - at < near ? edges[k] : at;
    const from = meet.length ? meet[meet.length - 1] : 0;
    // A paper is never left without time.
    meet.push(i === units.length - 1 ? hours : snapped > from + 1e-9 ? snapped : at > from ? at : from);
  });
  return stLayLevel(units.flatMap((u, i) => {
    const from = i ? meet[i - 1] : 0; const to = meet[i];
    const mine = days.map((d, k) => ({ date: d.date, hours: Math.min(to, edges[k + 1]) - Math.max(from, edges[k]) })).filter((d) => d.hours > 1e-6);
    return stLayPaper(u, mine.length ? mine : [days[Math.min(days.length - 1, Math.max(0, edges.findIndex((e) => e >= to) - 1))]]);
  }), days);
}

/** How much more than its part of the work a day may hold before some of it goes to the day beside it. */
const ST_LAY_LEVEL = 1.1;

/** A task in two: the first `n` of its pages, questions or problems, and the rest. */
function stLaySplit(t, n) {
  const name = stLayNameOf(t);
  if (t.kind === 'read') {
    const a = { ...t, to: t.from + n - 1 }; const b = { ...t, from: t.from + n };
    return [a, b].map((x) => ({ ...x, title: stPlanTaskWords('Read', name, x, false), minutes: (x.to - x.from + 1) * ST_LAY_MIN.page }));
  }
  const one = t.kind.slice(0, -1);
  return [n, t.count - n].map((c) => ({ ...t, count: c, title: `${stLayN(c, one)} on ${name}`, minutes: c * ST_LAY_MIN[one] }));
}
/** The paper in a learning task's words. */
const stLayNameOf = (t) => String(t.title).replace(/^Read /, '').replace(/, p(ages)?\.? [\d to]+$/, '').replace(/^\d+ (question|problem)s? on /, '');

/**
 * The learning made level: a day with much more than its part gives the end
 * of it (problems, questions, then pages) to the next day, and what is still
 * too much at the end goes back to the days before. Nothing on a paper comes
 * before its first reading.
 */
function stLayLevel(tasks, days) {
  const all = tasks.reduce((a, t) => a + t.minutes, 0); const have = days.reduce((a, d) => a + d.hours * 60, 0);
  const by = new Map(days.map((d) => [d.date, []])); for (const t of tasks) if (by.has(t.date)) by.get(t.date).push(t);
  const list = days.map((d) => by.get(d.date));
  const load = (i) => list[i].reduce((a, t) => a + t.minutes, 0);
  const cap = days.map((d) => Math.max(20, d.hours * 60 * Math.max(1, all / Math.max(1, have)) * ST_LAY_LEVEL));
  const firstRead = (paperId) => list.findIndex((l) => l.some((t) => t.kind === 'read' && t.paperId === paperId));
  let free = false; // the last pass back: a full day takes it too, and hands its own on to the day before
  const give = (i, to) => { for (let n = 0; n < 12 && load(i) > cap[i]; n++) { const was = load(i); giveOnce(i, to); if (load(i) === was) return; } };
  const giveOnce = (i, to) => {
    const back = to < i;
    for (const kind of back ? ['questions', 'problems', 'read'] : ['problems', 'questions', 'read']) {
      const over = load(i) - cap[i]; const spare = cap[to] - load(to);
      if (over <= 0) return;
      const mine = list[i].filter((t) => t.kind === kind && (kind !== 'read' || t.from) && (!back || kind === 'read' || (firstRead(t.paperId) >= 0 && firstRead(t.paperId) <= to)));
      const t = back ? mine[0] : mine[mine.length - 1];
      if (!t) continue;
      // Pages go on with the paper's practice behind them: never past it, never before the pages ahead of them.
      if (kind === 'read' && (back ? list[i].some((x) => x !== t && x.kind === 'read' && list[i].indexOf(x) < list[i].indexOf(t)) : list[i].some((x) => list[i].indexOf(x) > list[i].indexOf(t) && x.kind === 'read'))) continue;
      const size = kind === 'read' ? t.to - t.from + 1 : t.count; const each = t.minutes / size;
      const n = Math.min(size, Math.max(1, Math.round((back ? free ? over : Math.min(over, Math.max(0, spare)) : over) / each)));
      if (back && !free && spare < each) continue;
      const at = list[i].indexOf(t);
      const [a, b] = n === size ? [back ? t : null, back ? null : t] : stLaySplit(t, back ? n : size - n);
      const stays = back ? b : a; const goes = back ? a : b;
      list[i].splice(at, 1, ...(stays ? [stays] : []));
      if (back) list[to].push({ ...goes, date: days[to].date }); else list[to].unshift({ ...goes, date: days[to].date });
    }
  };
  for (let round = 0; round < 12 && days.some((_, i) => load(i) > cap[i] + 1); round++) {
    for (let i = 0; i < days.length - 1; i++) give(i, i + 1);
    for (let i = days.length - 1; i > 0; i--) give(i, i - 1);
  }
  free = true;
  for (let i = days.length - 1; i > 0; i--) give(i, i - 1);
  // In a day: paper by paper, its reading first.
  const order = new Map(); for (const t of tasks) if (!order.has(t.paperId)) order.set(t.paperId, order.size);
  const rank = { read: 0, questions: 1, problems: 2, cards: 3 };
  return list.flatMap((l, i) => stRelayJoin([...l].sort((a, b) => order.get(a.paperId) - order.get(b.paperId) || rank[a.kind] - rank[b.kind] || (a.from || 0) - (b.from || 0))).map((t) => ({ ...t, date: days[i].date })));
}

/** The hours of a plan's longest day of the week: what a practice exam gets when no day has the time for a whole one. */
const stLayLongest = (plan) => Math.max(0, ...Object.values(plan.studyDays || {}).map(Number).filter(Number.isFinite));

/** One phase's tasks over its days, each with the minutes it takes by itself (stLayFit fits a day's to its hours). */
function stLayPhaseTasks(phase, days, { units = [], exams = [], loose = 0, longest = 0 } = {}) {
  if (!days.length) return [];
  const weights = days.map((d) => d.hours);
  const task = (d, t) => ({ date: d.date, paperId: 0, from: 0, to: 0, count: 0, ...t });
  const counts = stLayCounts({ units, exams, loose });
  if (phase.work === 'Learn') return stLayLearn(stLayLearnUnits(units), days);
  if (phase.work === 'Mixed') {
    const times = Math.max(1, Math.round((Number(phase.items) || 0) / Math.max(1, counts.problems + counts.questions)));
    const p = stPlanSpread([counts.problems * times], weights); const q = stPlanSpread([counts.questions * times], weights);
    return days.flatMap((d, k) => {
      const a = p[k][0] ? p[k][0].to - p[k][0].from + 1 : 0; const b = q[k][0] ? q[k][0].to - q[k][0].from + 1 : 0;
      return a + b ? [task(d, { kind: 'mixed', title: `${stLayMixWords(a, b)}, mixed`, from: a, to: b, count: a + b, minutes: a * ST_LAY_MIN.again + b * ST_LAY_MIN.question })] : [];
    });
  }
  if (phase.work === 'Hard Ones') {
    return stPlanSpread([counts.hard], weights).flatMap((x, k) => { const n = x[0] ? x[0].to - x[0].from + 1 : 0; return n ? [task(days[k], { kind: 'hard', title: `${stLayN(n, 'hard problem')}`, count: n, minutes: n * ST_LAY_MIN.problem })] : []; });
  }
  if (phase.work === 'Quizzes') {
    const of = Math.max(1, Number(phase.items) || 1);
    const each = Math.ceil(counts.problems / of) * ST_LAY_MIN.again;
    // One a day; more only on a day with the time for them.
    let next = 1;
    return stCampaignDays(days.map((d) => Math.floor((d.hours * 60 + 4) / each)), 1, of).flatMap((n, k) => {
      const quizzes = Array.from({ length: n }, () => { const i = next++; return task(days[k], { kind: 'quiz', title: `Coverage quiz ${i} of ${of}`, from: i, to: of, minutes: each }); });
      return [...quizzes, ...stLayDue(days[k], quizzes.length * each, counts).map((t) => task(days[k], t))];
    });
  }
  if (phase.work === 'Practice Exams') {
    // One a week, on its longest day (never the last two before the exam while there is another), the hard ones and what is due again on the days between.
    // It is sat whole: only on a day with the hours for it, or as long as any day of the plan (`longest`, when he has no such day at all).
    const n = exams.length; const sat = new Map(); const fits = days.filter((d) => d.hours * 60 >= Math.min(ST_LAY_MIN.exam, (longest || 0) * 60 || ST_LAY_MIN.exam) - 5);
    const end = days[days.length - 1].date; const first = days[0].date;
    const span = stPlanDaysBetween(first, end) + 1;
    exams.forEach((name, j) => {
      // More weeks than exams (the date moved later): counted back from two days before the exam, so the last one is never long before it nor on its eve.
      const over = span >= 7 * n + 2; const from = over ? stPlanAddDays(end, -1 - 7 * (n - j)) : stPlanAddDays(first, Math.floor((j * span) / n));
      const to = over ? stPlanAddDays(from, 6) : stPlanAddDays(first, Math.floor(((j + 1) * span) / n) - 1);
      const free = fits.filter((d) => !sat.has(d.date));
      const near = free.filter((d) => d.date >= from && d.date <= to); const early = near.filter((d) => d.date < stPlanAddDays(end, -1));
      const pick = (early.length ? early : near.length ? near : free).reduce((a, d) => (!a || d.hours > a.hours ? d : a), null);
      if (pick) sat.set(pick.date, name);
    });
    const between = days.filter((d) => !sat.has(d.date));
    const hard = new Map(stPlanSpread([counts.hard], between.map((d) => d.hours)).map((x, k) => [between[k].date, x[0] ? x[0].to - x[0].from + 1 : 0]));
    return days.flatMap((d) => {
      if (sat.has(d.date)) return [task(d, { kind: 'exam', title: `Practice exam: ${sat.get(d.date)}`, minutes: ST_LAY_MIN.exam })];
      const h = hard.get(d.date) || 0;
      return [...(h ? [task(d, { kind: 'hard', title: stLayN(h, 'hard problem'), count: h, minutes: h * ST_LAY_MIN.problem })] : []), ...stLayDue(d, h * ST_LAY_MIN.problem, counts).map((t) => task(d, t))];
    });
  }
  return [];
}

/** The kinds of task that are as long as there is time for. */
const ST_LAY_GIVES = ['mixed', 'hard'];

/** A day's tasks with their minutes fitted to its hours: as they are when they fit, in proportion when they are more (an exam keeps its sitting). */
function stLayFit(given, hours) {
  const room = hours * 60; const all = given.reduce((a, t) => a + t.minutes, 0);
  // Practice of what is learned is as much as there is time for: it is made shorter, not hurried.
  let left = room - given.filter((t) => !ST_LAY_GIVES.includes(t.kind)).reduce((a, t) => a + t.minutes, 0);
  const tasks = all <= room + 5 ? given : given.flatMap((t) => {
    if (!ST_LAY_GIVES.includes(t.kind)) return [t];
    const fit = stLayTrim({ ...t, minutesPlanned: t.minutes }, Math.max(0, left));
    if (!fit) return [];
    left -= fit.minutes;
    return [{ ...t, ...fit }];
  });
  const sum = tasks.reduce((a, t) => a + t.minutes, 0);
  const by = sum > hours * 60 && sum > 0 ? (hours * 60) / sum : 1;
  return tasks.map((t) => ({ ...t, minutes: t.kind === 'exam' ? t.minutes : by < 1 ? Math.max(5, Math.floor((t.minutes * by) / 5) * 5) : stLayMinutes(t.minutes) }));
}

/**
 * Every task of a new plan: { tasks: [{ date, ord, kind, title, paperId,
 * from, to, count, minutes, phase (its place in `phases`) }], need (the
 * minutes the work takes by itself, before it is fitted to the days) }.
 */
function stLayTasks(plan, phases, material = {}) {
  const out = []; let need = 0;
  const hours = new Map(stNewPlanStudyDays(plan).map((d) => [d.date, d.hours]));
  (phases || []).forEach((phase, at) => {
    const byDay = new Map();
    for (const t of stLayPhaseTasks(phase, stLayDaysOf(plan, phase), { longest: stLayLongest(plan), ...material })) { need += t.minutes; if (!byDay.has(t.date)) byDay.set(t.date, []); byDay.get(t.date).push(t); }
    for (const [date, list] of [...byDay].sort((a, b) => (a[0] < b[0] ? -1 : 1))) stLayFit(list, hours.get(date) || 0).forEach((t, i) => out.push({ ...t, ord: i + 1, phase: at }));
  });
  return { tasks: out, need };
}

// ── A campaign ──────────────────────────────────────────────────────────────

/** Where a campaign can draw from beside a source or a tag of his: value and words. */
const ST_CAMPAIGN_FROM = [
  { value: '', label: 'Everything' }, { value: 'starred', label: 'Starred' }, { value: 'result:rest', label: 'Never tried' },
  { value: 'result:poor', label: 'Hard or wrong' }, { value: 'result:due', label: 'Due again' },
];
const ST_CAMPAIGN_KINDS = [{ value: 'problem', label: 'Problems' }, { value: 'question', label: 'Conceptual questions' }, { value: '', label: 'Both' }];

/** What a campaign draws from, as a filter of the bank (stBankFilter): { kind, from, paperId } as the form holds it. */
function stCampaignFilter({ kind = '', from = '', paperId = 0 } = {}) {
  const [what, ...rest] = String(from || '').split(':'); const value = rest.join(':');
  return { ...(kind ? { kind } : {}), ...(Number(paperId) ? { paperId: Number(paperId) } : {}),
    ...(what === 'starred' ? { starred: true } : what === 'result' ? { result: value } : what === 'tag' ? { tag: value } : what === 'source' ? { source: value } : {}) };
}

/** A pool that fills again as he works (what is due, what he gets wrong): its campaign goes on to its last day. */
const stCampaignRefills = (pick) => /^(?:starred$|result:(?:due|poor))/.test(String((pick && pick.from) || ''));

/** A day of a campaign as a task's words. */
function stCampaignWords(pick, n, name) {
  const what = pick.kind === 'problem' ? stLayN(n, 'problem') : pick.kind === 'question' ? stLayN(n, 'question') : stLayN(n, 'question or problem', 'questions and problems');
  return `${what}, ${name}`;
}

/** `amount` over days that each hold `room` of it: `per` a day where it fits, the rest where there is still room, and only past that over what a day holds. */
function stCampaignDays(room, per, amount) {
  const out = []; let left = amount;
  for (const r of room) { const n = Math.min(per, Math.max(0, r), left); out.push(n); left -= n; }
  while (left > 0 && room.length) {
    let to = -1;
    room.forEach((r, i) => { const free = r - out[i]; if (free > 0 && (to < 0 || free > room[to] - out[to])) to = i; });
    if (to < 0) to = out.indexOf(Math.min(...out));
    out[to]++; left--;
  }
  return out;
}

/**
 * A campaign's tasks: `phase` { name, start, end, pick, perDay } over the
 * plan's study days from `from` on, so many a day until the pool (`total`)
 * has been gone through once; what a short day has no time for goes to the
 * longer ones. [{ date, kind: 'campaign', title, paperId,
 * count, minutes }].
 */
function stLayCampaign(plan, phase, total, from = '') {
  const per = Math.max(1, Math.floor(Number(phase.perDay) || 1));
  const each = phase.pick.kind === 'question' ? ST_LAY_MIN.question : phase.pick.kind === 'problem' ? ST_LAY_MIN.problem : (ST_LAY_MIN.question + ST_LAY_MIN.problem) / 2;
  const days = stLayDaysOf(plan, phase, from);
  const pool = stCampaignRefills(phase.pick) ? Infinity : Math.max(0, Math.floor(Number(total) || 0));
  const counts = stCampaignDays(days.map((d) => Math.floor((d.hours * 60 + 4) / each)), per, Math.min(pool, per * days.length));
  const out = [];
  days.forEach((d, i) => {
    const n = counts[i];
    if (n) out.push({ date: d.date, kind: 'campaign', title: stCampaignWords(phase.pick, n, phase.name), paperId: Number(phase.pick.paperId) || 0, from: 0, to: 0, count: n, minutes: stLayMinutes(n * each) });
  });
  return out;
}

/** What the campaign's form says beside "A day": how much of the pool it covers. */
function stCampaignCover(plan, phase, total, from = '') {
  const days = stLayDaysOf(plan, phase, from).length;
  if (!days) return 'No study days between these dates';
  if (!total) return 'Nothing matches';
  const what = phase.pick.kind === 'problem' ? 'problems' : phase.pick.kind === 'question' ? 'questions' : 'questions and problems';
  const over = `over ${stLayN(days, 'study day')}`;
  if (stCampaignRefills(phase.pick)) return `${total} now, ${over}`;
  const n = Math.min(total, days * Math.max(1, Math.floor(Number(phase.perDay) || 1)));
  return n >= total ? `All ${total} ${what}, ${over}` : `${n} of ${total} ${what}, ${over}`;
}
/** How many a day go through the pool once by the last day: what the form begins with. */
function stCampaignPerDay(plan, phase, total, from = '') {
  const days = stLayDaysOf(plan, phase, from).length;
  return days && total ? Math.max(1, Math.ceil(total / days)) : 1;
}

/** The least time a trimmed task is worth keeping for. */
const ST_LAY_LEAST = 20;

/** A task of mixed or hard practice made to fit `room` minutes: { from, to, count, title, minutes }, or null when too little is left for one. */
function stLayTrim(task, room) {
  const by = Number(task.minutesPlanned) > 0 ? room / Number(task.minutesPlanned) : 0;
  if (by >= 1) return { from: task.from, to: task.to, count: task.count, title: task.title, minutes: task.minutesPlanned };
  if (room < ST_LAY_LEAST) return null;
  if (task.kind === 'mixed' && (task.from || task.to)) {
    const from = Math.floor(task.from * by); const to = Math.floor(task.to * by);
    return from + to ? { from, to, count: from + to, title: `${stLayMixWords(from, to)}, mixed`, minutes: stLayMinutes(room) } : null;
  }
  const count = Math.floor(task.count * by);
  return count ? { from: 0, to: 0, count, title: task.kind === 'hard' ? stLayN(count, 'hard problem') : task.title, minutes: stLayMinutes(room) } : null;
}

// ── A task's quiz ───────────────────────────────────────────────────────────

/** The kinds of task whose work is a quiz in Study itself. */
const ST_QUIZ_TASKS = ['questions', 'problems', 'mixed', 'hard', 'new', 'starred', 'due', 'quiz', 'exam', 'campaign'];
const stIsQuizTask = (kind) => ST_QUIZ_TASKS.includes(String(kind));

/**
 * What a task's quiz holds, from the bank as it is now: { ids, exam (its
 * conditions), minutes (its limit) }; no ids when nothing matches. `phase` is
 * the task's own (a campaign's pick), `held` what other open quizzes have.
 */
function stTaskQuizOf(task, { rows = [], phase = null, held = new Set(), now = 0 } = {}) {
  const seed = `task:${task.id}`;
  const pick = (list, count, order = 'mixed') => stBankPick(list, { count, order, seed, held });
  const of = (f) => stBankFilter(rows, { ...f, ...(Number(task.paperId) ? { paperId: Number(task.paperId) } : {}), ...(task.tag ? { tag: task.tag } : {}) }, now);
  const n = Math.max(0, Math.floor(Number(task.count) || 0));
  switch (task.kind) {
    case 'questions': return { ids: pick(of({ kind: 'question' }), n || 10, task.paperId ? 'next' : 'mixed') };
    case 'problems': return { ids: pick(of({ kind: 'problem' }), n || (Number(task.to) >= Number(task.from) && Number(task.from) ? task.to - task.from + 1 : 0), task.paperId ? 'next' : 'mixed') };
    case 'mixed': {
      // "4 problems and 6 questions": so many of each, dealt together.
      if (!Number(task.from) && !Number(task.to)) return { ids: pick(of({ kind: 'problem' }), n) };
      const a = pick(of({ kind: 'problem' }), Number(task.from) || 0); const b = pick(of({ kind: 'question' }), Number(task.to) || 0);
      const ids = [...(Number(task.from) ? a : []), ...(Number(task.to) ? b : [])];
      return { ids: ids.sort((x, y) => stBankHash(`${seed}:${x}`) - stBankHash(`${seed}:${y}`)) };
    }
    // The hard ones; when there are fewer than the day has time for, the weakest of the rest after them.
    case 'hard': return { ids: pick(of({ kind: 'problem' }), n, 'weak') };
    case 'new': return { ids: pick(of({ kind: 'problem', result: 'rest' }), n) };
    case 'starred': return { ids: pick(of({ starred: true }), n) };
    case 'due': { const due = of({ result: 'due' }); return { ids: n ? pick(due, n, 'weak') : stBankFill(pick(due, 0, 'weak'), rows, Number(task.minutesPlanned) || 60) }; }
    case 'campaign': return phase && phase.pick ? { ids: pick(stBankFilter(rows, stCampaignFilter(phase.pick), now), n, stCampaignRefills(phase.pick) ? 'weak' : 'mixed') } : { ids: [] };
    case 'quiz': {
      // One of a series over every problem: the k-th hand of one deal, the same however often it is asked.
      const k = Number(task.from) || 0; const total = Number(task.to) || 0;
      if (!k || !total) return { ids: pick(of({ kind: 'problem' }), n || ST_LAY_COVERAGE_SIZE) };
      const all = stBankPick(of({ kind: 'problem' }), { order: 'mixed', seed: `series:${task.planId}:${total}` }).sort((a, b) => stBankHash(`${task.planId}:${a}`) - stBankHash(`${task.planId}:${b}`));
      const hand = all.filter((_, i) => i % total === (k - 1) % total);
      // With a count, no more than it: a campaign goes through the rest.
      return { ids: Number(task.count) > 0 ? hand.slice(0, Number(task.count)) : hand, exam: true };
    }
    case 'exam': {
      const name = stSubjectFold(String(task.title || '').replace(/^Practice exam:\s*/i, ''));
      const exams = [...new Set(rows.map((r) => r.exam).filter(Boolean))];
      const exam = exams.find((x) => stSubjectFold(x) === name) || '';
      const num = (r) => { const m = /q\s*#?\s*(\d+)/i.exec(r.title); return m ? Number(m[1]) : 1e9; };
      return { ids: exam ? stBankFilter(rows, { exam }).sort((a, b) => num(a) - num(b) || a.id - b.id).map((r) => r.id) : [], exam: true, minutes: Math.round(Number(task.minutesPlanned) || 0) };
    }
    default: return { ids: [] };
  }
}
