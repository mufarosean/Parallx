// ═══════════════════════════════════════════════════════════════════════════
// SECTION 19e: WHEN THERE IS MORE WORK THAN TIME (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// A day holds what its hours hold, and a task takes what it takes. So when
// the work left is more than the hours left, not all of it is laid: learning
// the papers comes first, in his order, then the practice exams there is
// room for, and the repeats (mixed practice, coverage quizzes) give way.
// What has no room is a task with no day (`date` ''): Plan lists it under
// Did Not Fit, he can put it on a day, and the next Replan lays it as soon as
// there is room again. The same while the practice exams' weeks run, where
// what was missed is learned between the exams.

/** How much faster than the guess a day may go before some of its learning waits instead. */
const ST_TIGHT_PACE = 1.25;
/** Of a paper's practice, the least that is laid with its reading when there is not time for all. */
const ST_TIGHT_PRACTICE = 1 / 3;

const stTightMinutes = (days) => days.reduce((a, d) => a + d.hours * 60, 0);
const stTightReading = (u) => (u.pages ? u.pages * ST_LAY_MIN.page : u.whole === false ? 0 : 60);
const stTightPractice = (u) => (u.questions || 0) * ST_LAY_MIN.question + (u.problems || 0) * ST_LAY_MIN.problem + (u.cards > 0 ? ST_LAY_CARDS : 0);

/** What a learning task takes, from what is in it. */
const stTightMinutesOf = (t) => (t.kind === 'read' && t.from ? stLayMinutes((t.to - t.from + 1) * ST_LAY_MIN.page) : t.kind === 'questions' ? stLayMinutes(t.count * ST_LAY_MIN.question) : t.kind === 'problems' ? stLayMinutes(t.count * ST_LAY_MIN.problem) : t.minutes);

/** Practice exams as tasks with no day. */
const stTightExams = (names) => names.map((name) => ({ kind: 'exam', title: `Practice exam: ${name}`, date: '', paperId: 0, from: 0, to: 0, count: 0, minutes: ST_LAY_MIN.exam }));
/** Of these exams, those no task of `tasks` sits. */
const stTightUnsat = (names, tasks) => names.filter((n) => !tasks.some((t) => t.kind === 'exam' && t.title === `Practice exam: ${n}`));

/** A part of a paper as tasks with no day. */
function stTightWait(u) {
  if (!u.pages && u.whole === false && !u.questions && !u.problems && !(u.cards > 0)) return [];
  return stLayPaper(u, [{ date: '', hours: 1 }]).map((t) => ({ ...t, minutes: stLayMinutes(t.minutes) }));
}

/**
 * The papers cut to `room` minutes: { units (what is laid), waiting (tasks
 * with no day) }. All of them lose practice alike while every page can still
 * be read with a third of it; past that the first papers are kept and the
 * last ones wait.
 */
function stTightCut(units, room) {
  const list = units.map((u) => ({ whole: !u.pages, questions: 0, problems: 0, cards: 0, ...u }));
  const reading = list.reduce((a, u) => a + stTightReading(u), 0); const practice = list.reduce((a, u) => a + stTightPractice(u), 0);
  if (reading + practice <= room) return { units: list, waiting: [] };
  const share = practice ? Math.max(ST_TIGHT_PRACTICE, Math.min(1, (room - reading) / practice)) : 1;
  const out = []; const waiting = []; let left = room;
  for (const u of list) {
    const q = Math.floor(u.questions * share); const p = Math.floor(u.problems * share);
    const want = { ...u, questions: q, problems: p };
    const rest = { ...u, ranges: [], pages: 0, whole: false, cards: 0, questions: u.questions - q, problems: u.problems - p };
    const need = stTightReading(want) + stTightPractice(want);
    if (need <= left + 5) { out.push(want); waiting.push(...stTightWait(rest)); left -= need; continue; }
    // The first pages of the paper the time ends in, with their share of its practice.
    const n = u.pages ? Math.floor(u.pages * Math.max(0, left / need)) : 0;
    if (n > 0 && left >= 30) {
      const [head, tail] = stRelayCut(want, n, n / u.pages);
      out.push(head); waiting.push(...stTightWait({ ...tail, questions: u.questions - head.questions, problems: u.problems - head.problems }));
    } else if (!u.pages && u.whole === false && left >= 15) {
      // Nothing left to read in it: as much of the practice as there is time for.
      const by = left / Math.max(1, stTightPractice(u)); const q2 = Math.floor(u.questions * by); const p2 = Math.floor(u.problems * by);
      if (q2 + p2) out.push({ ...u, questions: q2, problems: p2, cards: 0 });
      waiting.push(...stTightWait({ ...u, questions: u.questions - q2, problems: u.problems - p2 }));
    } else waiting.push(...stTightWait(u));
    left = 0;
  }
  return { units: out, waiting };
}

/** The most of its hours a day is ever asked for, whatever he has put where. */
const ST_TIGHT_MOST = 1.5;
/** Is a day of these learning tasks asked for more than that. */
function stTightHurried(tasks, days) {
  const by = new Map(); for (const t of tasks) by.set(t.date, (by.get(t.date) || 0) + t.minutes);
  return days.some((d) => (by.get(d.date) || 0) > Math.max(25, d.hours * 60 * ST_TIGHT_MOST));
}
/** Learning tasks with what is past that taken off their days, problems first, the last pages last: { tasks, waiting }. */
function stTightSpill(tasks, days) {
  const out = []; const waiting = [];
  for (const d of days) {
    const list = tasks.filter((t) => t.date === d.date); const most = Math.max(25, d.hours * 60 * ST_TIGHT_MOST);
    for (const kind of ['problems', 'questions', 'cards', 'read']) for (let i = list.length - 1; i >= 0; i--) {
      const over = list.reduce((a, t) => a + t.minutes, 0) - most; const t = list[i];
      if (over <= 0) break;
      if (t.kind !== kind) continue;
      const size = kind === 'read' ? (t.from ? t.to - t.from + 1 : 1) : t.count || 1; const n = Math.min(size, Math.ceil(over / (t.minutes / size)));
      if (n >= size) { waiting.push(t); list.splice(i, 1); } else { const [stays, goes] = stLaySplit(t, size - n); list[i] = stays; waiting.push(goes); }
    }
    out.push(...list);
  }
  // Practice has the days after the paper's first reading that are not full yet.
  const rest = waiting.flatMap((w) => {
    if (!['problems', 'questions'].includes(w.kind)) return [w];
    let t = w; const begun = out.filter((x) => x.kind === 'read' && x.paperId === w.paperId).map((x) => x.date).sort()[0] || '';
    for (const d of days) {
      if (d.date < begun) continue;
      const room = d.hours * 60 - out.filter((x) => x.date === d.date).reduce((a, x) => a + x.minutes, 0);
      const n = Math.min(t.count, Math.floor(room / (t.minutes / t.count)));
      if (n < 1) continue;
      if (n === t.count) { out.push({ ...t, date: d.date }); return []; }
      const [goes, stays] = stLaySplit(t, n); out.push({ ...goes, date: d.date }); t = stays;
    }
    return [t];
  });
  return { tasks: out, waiting: rest.map((t) => ({ ...t, date: '', minutes: stLayMinutes(t.minutes) })) };
}

/**
 * The days from now to the exam when not everything fits: { runs: [{ work,
 * start, end, tasks }] one after another ('Learn', then 'Practice Exams'),
 * waiting (tasks with no day), over (the minutes of them) }. `units` as
 * stLayPaper takes them (with `after`, 19-relay-model.js), `exams` the names
 * of those not sat, `material` the whole bank's for the days between them.
 */
function stTightLay(days, units, exams, material) {
  const total = stTightMinutes(days);
  const need = units.reduce((a, u) => a + stLayNeed(u), 0);
  const sit = Math.min(ST_LAY_MIN.exam, Math.max(0, ...days.map((d) => d.hours * 60)));
  // Only on days with the hours for one.
  const holds = days.filter((d) => d.hours * 60 >= Math.min(ST_LAY_MIN.exam, (material.longest || 0) * 60 || ST_LAY_MIN.exam) - 5).length;
  // As many exams as leave the papers their time; one, when it cannot be had otherwise and there are two days' hours for it.
  let k = Math.min(exams.length, holds);
  while (k > 0 && total - k * sit < need / ST_TIGHT_PACE) k -= 1;
  if (!k && exams.length && holds && days.length > 1 && total >= 480) k = 1;
  const back = { waiting: stTightExams(exams.slice(k)) };
  const sitting = exams.slice(0, k);
  const hours = new Map(days.map((d) => [d.date, d.hours]));
  const settle = (tasks) => stRelaySettle(tasks, (d) => hours.get(d) || 0, 0);
  // The papers have the first days, as many as they need; the exams and what is between them the rest.
  let at = 0; let sum = 0;
  while (at < days.length - k && sum < need - 5) { sum += days[at].hours * 60; at += 1; }
  // Where he has put a reading late, its paper takes days on from there.
  while (at > 0 && at < days.length - k && stTightHurried(stRelayLearn(units, days.slice(0, at)), days.slice(0, at))) { sum += days[at].hours * 60; at += 1; }
  // The exams want days that hold one behind the papers; when those are all before, they stand among them.
  // Or only on the exam's eve: a practice exam there when a day before it holds one is no help.
  const clear = (l) => l.filter((d) => d.hours * 60 >= sit - 5 && d.date < stPlanAddDays(days[days.length - 1].date, -1)).length;
  const short = (at > 0 && clear(days.slice(at)) < k && clear(days) >= k) || sum * ST_TIGHT_PACE < need || days.slice(at).filter((d) => d.hours * 60 >= sit - 5).length < k;
  const runs = []; let first = days.slice(0, at); let then = days.slice(at);
  if (short) {
    // Short of time: the exams have a day each in the last weeks, and every other day is the papers'.
    const sat = new Map(stLayPhaseTasks({ work: 'Practice Exams' }, days.slice(-Math.max(k * 4, Math.ceil(days.length / 3))), { units: [], exams: sitting, longest: material.longest }).filter((t) => t.kind === 'exam').map((t) => [t.date, t]));
    first = days.filter((d) => !sat.has(d.date));
    then = [...sat.values()];
  }
  const cut = first.length ? stTightCut(units, stTightMinutes(first) * ST_TIGHT_PACE) : { units: [], waiting: units.flatMap(stTightWait) };
  const { tasks: learned, waiting: late } = stTightSpill(cut.units.length ? stRelayLearn(cut.units, first) : [], first);
  back.waiting.unshift(...late);
  if (short) { if (days.length) runs.push({ work: units.length ? 'Learn' : 'Practice Exams', start: days[0].date, end: days[days.length - 1].date, tasks: settle([...learned, ...then]) }); }
  else {
    if (first.length) runs.push({ work: 'Learn', start: first[0].date, end: first[first.length - 1].date, tasks: settle(learned) });
    if (then.length) runs.push({ work: 'Practice Exams', start: then[0].date, end: then[then.length - 1].date, tasks: settle(stLayPhaseTasks({ work: 'Practice Exams' }, then, { ...material, exams: sitting })) });
  }
  back.waiting.push(...stTightExams(stTightUnsat(sitting, runs.flatMap((r) => r.tasks))));
  const waiting = stRelayJoin([...cut.waiting, ...back.waiting].sort((a, b) => (a.kind === 'read' && b.kind === 'read' && a.paperId === b.paperId ? a.from - b.from : 0))).map((t, i) => ({ ...t, minutes: stTightMinutesOf(t), date: '', ord: i + 1 }));
  return { runs, waiting, over: waiting.reduce((a, t) => a + t.minutes, 0) };
}

/** That some of the work has no room, in words; '' when all of it has. */
const stTightWords = (waiting) => (waiting && waiting.length ? `${stLayN(waiting.length, 'task')} ${waiting.length === 1 ? 'does' : 'do'} not fit before the exam, about ${Math.max(1, Math.round(waiting.reduce((a, t) => a + (Number(t.minutes ?? t.minutesPlanned) || 0), 0) / 60))} h of work. ${waiting.length === 1 ? 'It waits' : 'They wait'} at the end of the plan under Did Not Fit.` : '');

/**
 * A plan's phases made to say what was laid: `runs` [{ work, start, end }]
 * one after another from today on. The weeks gone by keep the phase they
 * had; nothing overlaps. Returns
 * ops: { id, start, end } (changed; dates '' put it away until there is
 * room for it again) | { key, name, work, start, end } (a new part of it).
 * `handled`: the kinds of work laid; the phases of others stay. `owed`: the
 * kinds there were tasks of still to do. And `idOf`:
 * run → the phase's id, or its key.
 */
function stTightPhases(plan, runs, today, handled, owed = []) {
  const yesterday = stPlanAddDays(today, -1);
  const own = [...plan.phases.filter((p) => !p.pick), ...(plan.parked || [])].filter((p) => handled.includes(p.work));
  const began = (p) => p.start && p.start < today;
  const past = own.filter(began).sort((a, b) => (a.start < b.start ? -1 : 1));
  const all = past.slice();
  const free = own.filter((p) => !began(p));
  const ops = []; const idOf = [];
  const last = past[past.length - 1] || null;
  runs.forEach((run, i) => {
    if (i === 0 && last && last.work === run.work) { ops.push({ id: last.id, start: last.start, end: run.end }); idOf.push(last.id); past.pop(); return; }
    const at = free.findIndex((p) => p.work === run.work);
    // The first phase of a plan goes back to its first day when nothing was done on the days before.
    const start = i === 0 && !last && plan.start < run.start ? plan.start : run.start;
    if (at >= 0) { const [p] = free.splice(at, 1); ops.push({ id: p.id, start, end: run.end }); idOf.push(p.id); return; }
    const like = own.find((p) => p.work === run.work); const named = ST_LAY_WORKS.find((w) => w.work === run.work);
    ops.push({ key: `new:${i}`, name: like ? like.name : named ? named.name : run.work, work: run.work, start, end: run.end }); idOf.push(`new:${i}`);
  });
  past.forEach((p, i) => { const next = all[i + 1]; const end = [p.end, yesterday, next ? stPlanAddDays(next.start, -1) : yesterday].sort()[0]; if (end !== p.end) ops.push({ id: p.id, start: p.start, end }); });
  for (const p of free) if (p.start || p.end) ops.push({ id: p.id, start: '', end: '' });
  // Work there was still some of and no time for: kept, put away, so that it can come back.
  for (const work of new Set(owed)) {
    if (!handled.includes(work) || runs.some((r) => r.work === work) || free.some((p) => p.work === work)) continue;
    const like = own.find((p) => p.work === work);
    if (like) ops.push({ key: `away:${work}`, name: like.name, work, start: '', end: '' });
  }
  return { ops, idOf };
}
