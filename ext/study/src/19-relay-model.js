// ═══════════════════════════════════════════════════════════════════════════
// SECTION 19c: REPLAN — the work that is left, laid again (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// A plan that learns the papers is made of amounts (pages, questions,
// problems), not of fixed pieces: so what he missed, and all that is still
// ahead, is laid again over the days that are left as a new plan lays it
// (19-lay-model.js), every day inside its hours. What he ticked, what he
// placed or pinned and his campaigns stay where they are, and take their time
// from their days; so do the weeks of the practice exams, unless the exam's
// date has changed or one of their days has lost its hours. A campaign's missed
// days are shared by its days to come.

/** The phases a relay lays again. */
const ST_RELAY_WORKS = ['Learn', 'Mixed', 'Hard Ones', 'Quizzes'];

/** Can this plan be laid again: its phases are kinds of work Study lays by amounts (a plan carried over from the old record names others), and its exam is ahead. */
function stCanRelay(plan, today) {
  if (!plan || !(today < plan.exam)) return false;
  const works = [...(plan.phases || []), ...(plan.parked || [])].filter((p) => !p.pick).map((p) => p.work);
  return plan.waits > 0 || works.includes('Learn') || (works.length > 0 && works.every((w) => w === 'Practice Exams' || ST_RELAY_WORKS.includes(w)));
}

/** What is left of each paper from its tasks not ticked: units as stLayPaper takes them, `ranges` the pages not read ([{ from, to }], in order). */
function stRelayUnits(open, order) {
  const by = new Map(order.map((u) => [u.id, { id: u.id, name: u.name, ranges: [], whole: false, questions: 0, problems: 0, cards: 0 }]));
  for (const t of open) {
    const u = by.get(Number(t.paperId));
    if (!u) continue;
    if (t.kind === 'read') { if (t.from) u.ranges.push({ from: t.from, to: Math.max(t.from, t.to) }); else u.whole = true; }
    else if (t.kind === 'questions') u.questions += t.count;
    else if (t.kind === 'problems') u.problems += t.count;
    else if (t.kind === 'cards') u.cards = 40;
  }
  return [...by.values()].map((u) => {
    u.ranges.sort((a, b) => a.from - b.from);
    // Pages that follow on are one run, however the last plan had cut them: the next one is cut from what there is, not from that.
    u.ranges = u.ranges.reduce((out, r) => { const last = out[out.length - 1]; if (last && r.from <= last.to + 1) last.to = Math.max(last.to, r.to); else out.push({ ...r }); return out; }, []);
    return { ...u, pages: u.ranges.reduce((a, r) => a + r.to - r.from + 1, 0) };
  }).filter((u) => u.pages || u.whole || u.questions || u.problems || u.cards);
}

/** The first pages of a part of a paper (`n` of them) with this share of its practice, and the rest: [head, tail]. The cards are at its end. */
function stRelayCut(unit, n, share) {
  const ranges = (from, to) => (to >= from ? stLayRanges(unit, from, to) : []);
  const q = Math.floor(unit.questions * share); const p = Math.floor(unit.problems * share);
  return [
    { ...unit, ranges: ranges(1, n), pages: n, whole: false, questions: q, problems: p, cards: 0 },
    { ...unit, ranges: ranges(n + 1, unit.pages), pages: unit.pages - n, questions: unit.questions - q, problems: unit.problems - p },
  ];
}

const stRelayHolds = (u) => u.pages > 0 || u.whole || u.questions > 0 || u.problems > 0 || u.cards > 0;

/**
 * The papers in parts, each no earlier than the reading it follows
 * (`after`): where he has put a reading of a paper on a day himself
 * (`pins`: [{ paperId, date, from, to }], `from` 0 the whole paper), the
 * pages after it come after that day, and of the practice only the share of
 * what is read before it can come before.
 */
function stRelayParts(units, pins, material) {
  return units.flatMap((u) => {
    const mine = pins.filter((p) => p.paperId === u.id).sort((a, b) => a.from - b.from);
    if (!mine.length) return [u];
    const all = Number((material.find((m) => m.id === u.id) || {}).pages) || 0;
    const out = []; let rest = u; let after = ''; const practice = { questions: u.questions, problems: u.problems };
    for (const p of mine) {
      const n = rest.ranges.reduce((a, r) => a + Math.max(0, Math.min(r.to, p.from - 1) - r.from + 1), 0);
      // Of all its pages, how many are read by the day before this one: the ticked, and those laid ahead of it.
      const pending = rest.pages - n + mine.filter((x) => x.from >= p.from && x.from).reduce((a, x) => a + Math.max(0, x.to - x.from + 1), 0);
      const known = p.from && all ? Math.max(0, Math.min(1, (all - pending) / all)) : 0;
      const left = { q: rest.questions, p: rest.problems };
      const want = { q: Math.floor(practice.questions * known) - (practice.questions - left.q), p: Math.floor(practice.problems * known) - (practice.problems - left.p) };
      const [head, tail] = stRelayCut({ ...rest, questions: 0, problems: 0 }, n, 0);
      head.questions = Math.max(0, Math.min(left.q, want.q)); head.problems = Math.max(0, Math.min(left.p, want.p));
      tail.questions = left.q - head.questions; tail.problems = left.p - head.problems;
      if (stRelayHolds(head)) out.push({ ...head, after });
      rest = tail; after = p.date > after ? p.date : after;
    }
    if (stRelayHolds(rest)) out.push({ ...rest, after });
    return out;
  });
}

/** The parts over the days that learn them: one that waits for a day (`after`) is not laid before it, and the papers behind it in the order use the days ahead of it meanwhile. */
function stRelayLearn(parts, days) {
  const first = days.length ? days[0].date : '';
  const turns = [...new Set(parts.map((u) => u.after || '').filter((d) => d > first && days.some((x) => x.date >= d)))].sort();
  if (!turns.length) return stLayLearn(parts, days);
  const hours = (list) => list.reduce((a, d) => a + d.hours * 60, 0);
  const ratio = parts.reduce((a, u) => a + stLayNeed(u), 0) / Math.max(1, hours(days));
  let queue = [...parts]; const out = [];
  turns.forEach((turn, i) => {
    const from = i ? turns[i - 1] : first;
    const span = days.filter((d) => d.date >= from && d.date < turn);
    let room = hours(span) * ratio; const now = []; const later = [];
    for (const u of queue) {
      const need = stLayNeed(u);
      if ((u.after || '') > from || room < 15) { later.push(u); continue; }
      if (need <= room + 10) { now.push(u); room -= need; continue; }
      // Part of a paper fits: its first pages, with their share of the practice.
      const n = Math.floor(u.pages * (room / need));
      if (n > 0 && !u.whole) { const [head, tail] = stRelayCut(u, n, n / u.pages); now.push(head); later.push(tail); } else later.push(u);
      room = 0;
    }
    out.push(...stLayLearn(now, span));
    queue = later;
  });
  const end = days.filter((d) => d.date >= turns[turns.length - 1]);
  return [...out, ...stLayLearn(queue, end)];
}

/** Learning runs on until what waits for a day has the hours it takes after it: days are taken from the kinds of work behind it, each keeping one. Changes `runs`. */
function stRelayRoom(runs, at, free, parts) {
  const waits = parts.filter((u) => u.after);
  if (at < 0 || !waits.length) return;
  const short = () => waits.some((w) => free.slice(runs[at].from, runs[at].to + 1).filter((d) => d.date >= w.after).reduce((a, d) => a + d.hours * 60, 0) < waits.filter((x) => x.after >= w.after).reduce((a, x) => a + stLayNeed(x), 0));
  while (short()) {
    const k = runs.findIndex((r, i) => i > at && r.to > r.from);
    if (k < 0) return;
    runs[at].to += 1;
    for (let i = at + 1; i < k; i++) { runs[i].from += 1; runs[i].to += 1; }
    runs[k].from += 1;
  }
}

/**
 * The campaigns' days to come made to hold what was missed, all of them up to
 * the last, and never more than their hours: { campaigns: [{ id, count,
 * title, minutes }], campaignDrop (ids that go: the days missed, and days with
 * no hours now), campaignAdd (tasks for days of it that had none; they are put
 * in `list` too, as his) }. What no day holds waits as one task with
 * no day, and so does what a campaign that is over left undone.
 */
function stRelayCampaigns(plan, list, today) {
  const campaigns = []; const campaignDrop = []; const campaignAdd = [];
  for (const p of plan.phases.filter((x) => x.pick)) {
    const own = list.filter((t) => t.phaseId === p.id && t.kind === 'campaign' && !stDayTaskDone(t));
    const late = own.filter((t) => t.date < today); const ahead = own.filter((t) => t.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!own.length) continue;
    // What one takes, to the minute, from all of it: a day's minutes are rounded, and must not change it at each Replan.
    const sized = own.filter((t) => t.count > 0 && t.minutesPlanned > 0); const sum = (k) => sized.reduce((a, t) => a + t[k], 0);
    const each = sized.length ? Math.max(ST_LAY_MIN.question, Math.round(sum('minutesPlanned') / sum('count'))) : ST_LAY_MIN.problem;
    const his = (d, id) => list.filter((x) => x.date === d && x.id !== id && !(x.phaseId === p.id && x.kind === 'campaign' && !stDayTaskDone(x)) && (stDayTaskDone(x) || x.placedBy === 'user' || x.pinned || x.kind === 'exam')).reduce((a, x) => a + (stDayTaskDone(x) ? Number(x.minutesDone) || 0 : Number(x.minutesPlanned) || 0), 0);
    const roomOf = (d, id = 0) => Math.max(0, Math.floor((stDayEffective(plan, d).hours * 60 - his(d, id) + 4) / each));
    const slots = ahead.map((t) => ({ t, date: t.date, n: 0, room: roomOf(t.date, t.id) }));
    // Over, with work left: that waits with what did not fit, as one task. Waiting so already, there is nothing to do.
    const over = p.end < today || !(p.start < plan.exam);
    if ((!late.length && slots.every((x) => x.t.count <= x.room)) || (over && late.length === 1 && own.length === 1 && !late[0].date)) continue;
    let left = own.reduce((a, t) => a + t.count, 0);
    for (const x of slots) { x.n = Math.min(x.t.count, x.room); left -= x.n; }
    // Its days with none of it: not one he has done his part on, nor today when it is closed.
    const taken = new Set([...ahead.map((t) => t.date), ...list.filter((t) => t.phaseId === p.id && stDayTaskDone(t)).map((t) => t.date), ...(stRelayClosed(list, today) ? [today] : [])]);
    if (left > 0) for (let d = p.start > today ? p.start : today; d <= p.end && d < plan.exam; d = stPlanAddDays(d, 1)) if (!taken.has(d)) { const room = roomOf(d); if (room) slots.push({ t: null, date: d, n: 0, room }); }
    const per = Math.max(1, Number(p.perDay) || 1);
    // So many a day first, then as much as the days hold.
    for (const top of [(x) => Math.min(per, x.room), (x) => x.room]) while (left > 0 && slots.some((x) => x.n < top(x))) for (const x of slots) if (left > 0 && x.n < top(x)) { x.n += 1; left -= 1; }
    campaignDrop.push(...late.map((t) => t.id));
    if (left > 0) campaignAdd.push({ date: '', kind: 'campaign', paperId: Number(p.pick.paperId) || 0, from: 0, to: 0, phaseId: p.id, by: 'user', count: left, title: stCampaignWords(p.pick, left, p.name), minutes: stLayMinutes(left * each) });
    for (const x of slots) {
      const say = { count: x.n, title: stCampaignWords(p.pick, x.n, p.name), minutes: stLayMinutes(x.n * each) };
      if (x.t && !x.n) campaignDrop.push(x.t.id);
      else if (x.t && x.n !== x.t.count) campaigns.push({ id: x.t.id, ...say });
      else if (!x.t && x.n) campaignAdd.push({ date: x.date, kind: 'campaign', paperId: Number(p.pick.paperId) || 0, from: 0, to: 0, phaseId: p.id, by: 'user', ...say });
    }
  }
  campaignAdd.forEach((t, i) => list.push({ ...t, id: -1 - i, minutesPlanned: t.minutes, doneAt: 0, placedBy: 'user', pinned: true }));
  return { campaigns, campaignDrop, campaignAdd };
}


/**
 * The plan laid again from `today`: { drop: [ids of the tasks it replaces],
 * tasks (as stLayTasks, `phaseId` their phase's), phases: [{ id, start, end
 * } | { id, gone }], campaigns: [{ id, count, minutes }] (their days made
 * larger by what was missed), missed (how many tasks of days gone by came
 * back), over (minutes the work is more than the hours, 0 when it fits) }.
 * `material`: { units (every paper in the plan's order), loose, questions,
 * problems (of the whole bank, for the mixed practice), exams (their names),
 * begun (ids of the tasks whose quiz is going on) }. `moved`: those of them
 * from days gone by, each to today.
 */
function stRelay(plan, tasks, now, material) {
  // A plan not begun is laid from its first day.
  const today = now < plan.start ? plan.start : now;
  // A quiz of his that is going on stays his to finish: one of a day gone by is today's.
  const begun = new Set(material.begun || []);
  // Practice of what is learned gives its days to learning and the quizzes, when there are not days for all of it.
  const give = new Set(material.give || []);
  const moved = [];
  // Those with no day (19-tight-model.js) are laid with the rest.
  const waits = new Set((material.waiting || []).map((t) => t.id));
  const list = [...(tasks || []), ...(material.waiting || [])].map((t) => {
    if (!begun.has(t.id) || stDayTaskDone(t) || t.date >= today) return t;
    moved.push({ id: t.id, to: today });
    return { ...t, date: today };
  });
  const phaseOf = new Map([...plan.phases, ...(plan.parked || [])].map((p) => [p.id, p]));
  const isFree = (t) => !begun.has(t.id) && !stDayTaskDone(t) && t.placedBy === 'study' && !t.pinned && !stRelaySitsToday(plan, t, today);
  const workOf = (t) => (phaseOf.get(t.phaseId) || {}).work;
  const drop = list.filter((t) => isFree(t) && (waits.has(t.id) || ST_RELAY_WORKS.includes(workOf(t))));
  // The practice exams' weeks: to come, going on, or put away while there was no time for them.
  const rows = [...phaseOf.values()].filter((p) => p.work === 'Practice Exams');
  const sit = list.filter((t) => t.kind === 'exam' && isFree(t) && (waits.has(t.id) || [...ST_RELAY_WORKS, 'Practice Exams'].includes(workOf(t))));
  const going = rows.some((p) => p.start && p.start <= today);
  // The exam moved well away while they were going on: there is a plan to lay before them again.
  const far = stPlanDaysBetween(today, plan.exam) > 7 * sit.length + 14;
  if (material.tight || (going && (!far || !sit.length))) return stRelayTight(plan, list, today, { ...material, begun, waits, moved, phaseOf });
  const live = rows.find((p) => p.start > today) || null;
  const again0 = !live && sit.length > 0;
  // Their weeks are where a new plan has them, whatever the plan went through since: the same exam date gives the same weeks. Longer when they have too few days that hold one.
  const sat = list.filter((t) => t.kind === 'exam' && stDayTaskDone(t)).length;
  const longest = Math.min(ST_LAY_MIN.exam, stLayLongest(plan) * 60) - 5;
  const weeksFrom = () => {
    let from = stLayExamsFrom(far && going ? { start: today, exam: plan.exam } : plan, Math.max(1, sit.length + sat));
    const held = (d) => list.filter((t) => t.date === d && !stDayTaskDone(t) && (t.placedBy === 'user' || t.pinned) && t.kind !== 'exam').reduce((a, t) => a + (Number(t.minutesPlanned) || 0), 0);
    const holds = () => { let n = 0; for (let d = from > today ? from : today; d < plan.exam; d = stPlanAddDays(d, 1)) if (stDayEffective(plan, d).hours * 60 - held(d) >= longest) n += 1; return n; };
    for (let i = 0; i < 6 && holds() < sit.length && from > today; i++) from = stPlanAddDays(from, -7);
    return from;
  };
  const exams = live || (again0 ? { id: 0, start: weeksFrom(), end: stPlanAddDays(plan.exam, -1) } : null);
  const examTasks = list.filter((t) => workOf(t) === 'Practice Exams' && isFree(t) && !waits.has(t.id));
  const { campaigns, campaignDrop, campaignAdd } = stRelayCampaigns(plan, list, today);
  const larger = new Map(campaigns.map((c) => [c.id, c.minutes]));
  // They end the day before the exam, on days with hours, with every exam in them; else they are laid again, as long as they were.
  const examsAgain = !!exams;
  let until = exams ? exams.start : plan.exam;
  if (examsAgain) {
    until = weeksFrom();
    // They would begin today or before: learning what is left comes first, every day to the exam.
    if (until <= today) return stRelay(plan, tasks, now, { ...material, tight: true });
  }
  drop.push(...examTasks);
  const gone = new Set(drop.map((t) => t.id));

  // Each day ahead has its hours less what stays on it, and less what he has done today. A day whose work is all ticked is done: it gets no more.
  const closed = stRelayClosed(list, today);
  const days = new Map();
  for (let d = today; d < (examsAgain ? plan.exam : until); d = stPlanAddDays(d, 1)) {
    const eff = stDayEffective(plan, d);
    const taken = list.filter((t) => !gone.has(t.id) && t.date === d && !campaignDrop.includes(t.id)).reduce((a, t) => a + (larger.get(t.id) ?? (stDayTaskDone(t) ? Number(t.minutesDone) || 0 : Number(t.minutesPlanned) || 0)), 0);
    days.set(d, { hours: d === today && closed ? 0 : Math.max(0, eff.hours - taken / 60), off: false, paperId: 0, pinned: false });
  }
  const left = { start: today, exam: until, studyDays: plan.studyDays, breaks: [], days, phases: [] };
  // A quarter of an hour is no study day.
  for (const [d, x] of days) if (x.hours < 0.25) days.set(d, { ...x, hours: 0, off: true });

  const units = stRelayUnits(drop, material.units);
  // A reading he has put on a day to come holds the rest of its paper to its place after it.
  const pins = list.filter((t) => t.kind === 'read' && !stDayTaskDone(t) && !gone.has(t.id) && t.date >= today && t.paperId).map((t) => ({ paperId: Number(t.paperId), date: t.date, from: Number(t.from) || 0, to: Number(t.to) || 0 }));
  const parts = stRelayParts(units, pins, material.units);
  const works = new Set(drop.map(workOf));
  // Problems a campaign goes through are seen again there.
  const inCampaigns = list.filter((t) => t.kind === 'campaign' && !stDayTaskDone(t) && ['problem', ''].includes(((phaseOf.get(t.phaseId) || {}).pick || {}).kind)).reduce((a, t) => a + t.count, 0);
  const away = (work) => (plan.parked || []).some((p) => p.work === work);
  const open = (work) => plan.phases.some((p) => p.work === work && !p.pick && p.end >= today) || works.has(work) || away(work);
  const sums = { pages: units.reduce((a, u) => a + u.pages, 0), learnQuestions: units.reduce((a, u) => a + u.questions, 0), learnProblems: units.reduce((a, u) => a + u.problems, 0) };
  const whole = stLayCounts({ units: material.units, loose: material.loose });
  const again = Math.max(0, whole.problems - inCampaigns);
  // A coverage quiz takes what its problems take; the minutes it stood at were fitted to a day.
  const series = drop.filter((t) => t.kind === 'quiz').sort((a, b) => a.from - b.from);
  const quizMinutes = (of, count = 0) => (count || Math.ceil(whole.problems / Math.max(1, of))) * ST_LAY_MIN.again;
  const minutes = {
    Learn: units.length ? sums.pages * ST_LAY_MIN.page + sums.learnQuestions * ST_LAY_MIN.question + sums.learnProblems * ST_LAY_MIN.problem + units.filter((u) => u.whole).length * 60 + units.filter((u) => u.cards).length * ST_LAY_CARDS : 0,
    Mixed: open('Mixed') ? again * ST_LAY_MIN.again + whole.questions * ST_LAY_MIN.question : 0,
    'Hard Ones': open('Hard Ones') ? whole.hard * ST_LAY_MIN.problem : 0,
    // None of the series sat: what a whole one takes, never what the last Replan had made of it.
    Quizzes: !open('Quizzes') ? 0 : series.length && series.length !== series[0].to ? series.reduce((a, t) => a + quizMinutes(t.to, t.count), 0) * ST_LAY_WHOLE : (series.length || away('Quizzes')) && whole.problems >= ST_LAY_COVERAGE_FROM ? whole.problems * ST_LAY_MIN.again * ST_LAY_WHOLE : 0,
  };
  const tight = () => stRelay(plan, tasks, now, { ...material, tight: true });
  let free = stNewPlanStudyDays(left);
  const phases = []; const out = []; const waiting = [];
  let have = free.reduce((a, d) => a + d.hours * 60, 0);
  const want = ST_RELAY_WORKS.filter((w) => minutes[w] > 0 && !give.has(w)).map((work) => ({ work, minutes: minutes[work] }));
  const need = want.reduce((a, w) => a + w.minutes, 0);
  const mixed = want.find((w) => w.work === 'Mixed'); const learn = want.find((w) => w.work === 'Learn');
  // Only quizzes or hard ones are left, and days to spare: the weeks between the practice exams begin sooner, rather than these days standing half empty.
  if (examsAgain && want.length && !learn && !mixed && have > need * ST_LAY_STRETCH) {
    let sum = 0; const cut = free.findIndex((d) => { sum += d.hours * 60; return sum >= need; });
    if (cut >= 0 && free[cut + 1]) { until = free[cut + 1].date; left.exam = until; free = free.slice(0, cut + 1); have = sum; }
  }
  let times = 1;
  if (mixed && have > need) { const more = learn ? Math.min(have - need, learn.minutes * (ST_LAY_STRETCH - 1)) : 0; if (learn) learn.minutes += more; const once = mixed.minutes; mixed.minutes += have - need - more; times = Math.max(1, Math.floor(mixed.minutes / once)); }
  // Too few hours: seeing everything again gives way before learning it does, down to a third.
  else if (mixed && have < need) mixed.minutes = Math.max(mixed.minutes / 3, mixed.minutes - (need - have));
  const short = mixed && mixed.minutes < minutes.Mixed ? mixed.minutes / minutes.Mixed : 1;
  const runs = free.length && want.length ? stPlanRunsByShare(free, want.map((w) => w.minutes / 60)) : [];
  const without = want.slice(runs.length).map((w) => w.work);
  const gives = ['Mixed', 'Hard Ones'].filter((w) => want.some((x) => x.work === w));
  if (without.length && free.length && gives.length && want.length > gives.length) return stRelay(plan, tasks, today, { ...material, give: [...give, gives[0]] });
  // No day for it, or the papers' days too short by more than a day can go faster.
  if (without.length || (!runs.length && want.length)) return tight();
  stRelayRoom(runs, want.findIndex((w) => w.work === 'Learn'), free, parts);
  const learnAt = want.findIndex((w) => w.work === 'Learn');
  const learn0 = () => { const span = learnAt < 0 || !runs[learnAt] ? [] : free.slice(runs[learnAt].from, runs[learnAt].to + 1); return { span, tasks: span.length ? stRelayLearn(parts, span) : [] }; };
  let learnedNow = learn0();
  // A day asked for too much, by where he has put a reading: the learning runs on, the work behind it gives a day at a time.
  while (stTightHurried(learnedNow.tasks, learnedNow.span)) {
    const k = runs.findIndex((r, i) => i > learnAt && r.to > r.from);
    if (k < 0) break;
    runs[learnAt].to += 1;
    for (let i = learnAt + 1; i < k; i++) { runs[i].from += 1; runs[i].to += 1; }
    runs[k].from += 1;
    learnedNow = learn0();
  }
  const spans = runs.map((r, i) => ({ work: want[i].work, start: i === 0 ? today : free[r.from].date, end: i === runs.length - 1 ? stPlanAddDays(until, -1) : stPlanAddDays(free[runs[i + 1].from].date, -1) }));
  const room = (w) => { const r = runs[want.findIndex((x) => x.work === w)]; return r ? stTightMinutes(free.slice(r.from, r.to + 1)) : 0; };
  const learned = learnedNow.tasks; const learnSpan = learnedNow.span;
  if (minutes.Learn > room('Learn') * ST_TIGHT_PACE || stTightHurried(learned, learnSpan)) return tight();
  // The exams' weeks with them, when those are laid again or over.
  const withExams = examsAgain || going || (!live && rows.length > 0);
  if (examsAgain) spans.push({ work: 'Practice Exams', start: spans.length ? until : today, end: stPlanAddDays(plan.exam, -1) });
  else if (withExams && live) spans.push({ work: 'Practice Exams', start: live.start, end: live.end });
  const named = stTightPhases(plan, spans, today, withExams ? [...ST_RELAY_WORKS, 'Practice Exams'] : ST_RELAY_WORKS, drop.map(workOf));
  phases.push(...named.ops);
  runs.forEach((r, i) => {
    const w = want[i].work; const span = free.slice(r.from, r.to + 1);
    const row = { id: named.idOf[i] };
    const byDay = new Map();
    const put = (t) => { if (!byDay.has(t.date)) byDay.set(t.date, []); byDay.get(t.date).push(t); };
    if (w === 'Learn') {
      for (const t of learned) put(t);
    } else if (w === 'Quizzes') {
      // None of the series sat yet: it is sized for the days it has now. Else what is left of it keeps its numbers.
      const fresh = !series.length || series.length === series[0].to;
      const full = fresh ? stLaySeries(whole.problems, span) : series[0].to;
      // On days shorter than such a quiz, one as long as the longest of them.
      const longest = Math.floor(Math.max(...span.map((d) => d.hours)) * 60 / ST_LAY_MIN.again) * ST_LAY_MIN.again;
      const each = fresh ? Math.min(quizMinutes(full), Math.max(ST_LAY_MIN.again * 2, longest)) : quizMinutes(full, series[0].count);
      const holds = (d) => Math.floor((d.hours * 60 + 4) / each);
      // A quiz is sat whole: a day with no time for one gets none, while there are others.
      const on = span.filter((d) => holds(d) > 0);
      const room = on.reduce((a, d) => a + holds(d), 0);
      // More quizzes than the days hold: the series is as many as fit, each as long as it was.
      const fewer = fresh && (room < full || each < quizMinutes(full));
      const of = fewer ? Math.min(room, Math.ceil((whole.problems * ST_LAY_MIN.again) / each)) : full;
      if (fewer) minutes.Quizzes = of * each;
      const count = fewer ? each / ST_LAY_MIN.again : fresh ? 0 : series[0].count;
      const quizzes = fresh ? Array.from({ length: of }, (_, k) => k + 1) : series.map((t) => t.from).slice(0, room);
      if (!fresh) waiting.push(...series.slice(quizzes.length).map((t) => ({ kind: 'quiz', title: `Coverage quiz ${t.from} of ${of}`, date: '', paperId: 0, from: t.from, to: of, count, minutes: each, phaseId: 0 })));
      let q = 0; const sat = new Map();
      stCampaignDays(on.map(holds), 1, quizzes.length).forEach((n, k) => { sat.set(on[k].date, n * each); for (let c = 0; c < n; c++) { const at = quizzes[q++]; put({ date: on[k].date, kind: 'quiz', title: `Coverage quiz ${at} of ${of}`, paperId: 0, from: at, to: of, count, minutes: each }); } });
      // The time that leaves is for what is due again, as in a new plan.
      for (const d of span) for (const t of stLayDue(d, sat.get(d.date) || 0, whole)) put({ date: d.date, paperId: 0, from: 0, to: 0, ...t });
    } else {
      const cut = (n) => Math.round(n * short);
      const m = { units: [{ id: 0, name: '', pages: 0, questions: w === 'Mixed' ? cut(whole.questions) : 0, problems: w === 'Mixed' ? cut(again) : whole.problems, hard: whole.hard }], loose: 0 };
      for (const t of stLayPhaseTasks({ work: w, items: w === 'Mixed' ? times * (m.units[0].questions + m.units[0].problems) : whole.hard }, span, m)) put(t);
    }
    for (const [date, l] of [...byDay].sort((a, b) => (a[0] < b[0] ? -1 : 1))) stLayFit(w === 'Learn' ? stRelayJoin(l) : l, days.get(date).hours).forEach((t, k) => out.push({ ...t, ord: k + 1, phaseId: row.id }));
  });
  if (examsAgain) {
    const examsId = examsAgain ? named.idOf[spans.length - 1] : exams.id;
    const span = stNewPlanStudyDays({ ...left, start: until, exam: plan.exam });
    // Those still to sit, by name: one he has sat or taken off the plan is not laid again.
    const names = examsAgain ? stRelayExamNames(sit.filter((t) => gone.has(t.id)), material.exams) : [];
    const byDay = new Map();
    for (const t of stLayPhaseTasks({ work: 'Practice Exams' }, span, { units: material.units, exams: names, loose: material.loose, longest: stLayLongest(plan) })) byDay.set(t.date, [...(byDay.get(t.date) || []), t]);
    for (const [date, l] of byDay) stLayFit(l, days.get(date).hours).forEach((t, k) => out.push({ ...t, ord: k + 1, phaseId: examsId }));
    waiting.push(...stTightExams(stTightUnsat(names, out)).map((t) => ({ ...t, phaseId: 0 })));
  }
  return {
    drop: [...drop.map((t) => t.id), ...campaignDrop], tasks: [...out, ...waiting, ...campaignAdd], phases, campaigns, moved, none: !runs.length && !examsAgain, waiting: [...waiting, ...campaignAdd.filter((t) => !t.date)],
    missed: stRelayMissed(list, today, gone, campaignDrop, moved, (t) => t.kind === 'exam' || workOf(t) === 'Learn' || want.some((w) => w.work === workOf(t))),
    over: Math.max(0, minutes.Learn + minutes.Quizzes + minutes['Hard Ones'] + minutes.Mixed / 3 - have),
  };
}

/** Is this the practice exam he sits today: it stays his morning, whatever is laid behind it, while the day has its hours. */
const stRelaySitsToday = (plan, t, today) => t.kind === 'exam' && t.date === today && stDayEffective(plan, today).hours * 60 >= Math.min(ST_LAY_MIN.exam, stLayLongest(plan) * 60) - 5;
/** The names of the exams these tasks sit, in the exams' own order (`every`), whatever order the tasks are in. */
function stRelayExamNames(tasks, every) {
  const at = (n) => { const i = (every || []).indexOf(n); return i < 0 ? 1e6 : i; };
  return [...new Set(tasks.map((t) => String(t.title).replace(/^Practice exam:\s*/i, '')))].sort((a, b) => at(a) - at(b) || a.localeCompare(b, undefined, { numeric: true }));
}
/** Is today done: it had work, and all of it is ticked. */
const stRelayClosed = (list, today) => { const on = list.filter((t) => t.date === today); return on.length > 0 && on.every(stDayTaskDone); };
/** How many tasks of days gone by came back: not the repeats there is no time for now (`laid`: the kinds of work that are). */
const stRelayMissed = (list, today, gone, campaignDrop, moved, back) => moved.length + list.filter((t) => t.date && t.date < today && (campaignDrop.includes(t.id) || (gone.has(t.id) && back(t)))).length;

/** stRelay when there is more work than time, or the practice exams' weeks have begun: every day to the exam is laid (stTightLay). */
function stRelayTight(plan, list, today, { units: known, loose, waits, begun, moved, phaseOf, exams: every = [] }) {
  const works = [...ST_RELAY_WORKS, 'Practice Exams'];
  const drop = list.filter((t) => !begun.has(t.id) && !stDayTaskDone(t) && t.placedBy === 'study' && !t.pinned && !stRelaySitsToday(plan, t, today) && (waits.has(t.id) || works.includes((phaseOf.get(t.phaseId) || {}).work)));
  const gone = new Set(drop.map((t) => t.id));
  const { campaigns, campaignDrop, campaignAdd } = stRelayCampaigns(plan, list, today);
  const larger = new Map(campaigns.map((c) => [c.id, c.minutes]));
  const days = []; const closed = stRelayClosed(list, today);
  for (let d = closed ? stPlanAddDays(today, 1) : today; d < plan.exam; d = stPlanAddDays(d, 1)) {
    const taken = list.filter((t) => t.date === d && !gone.has(t.id) && !campaignDrop.includes(t.id)).reduce((a, t) => a + (larger.get(t.id) ?? (stDayTaskDone(t) ? Number(t.minutesDone) || 0 : Number(t.minutesPlanned) || 0)), 0);
    const hours = stDayEffective(plan, d).hours - taken / 60;
    if (hours >= 0.25) days.push({ date: d, hours });
  }
  const pins = list.filter((t) => t.kind === 'read' && !stDayTaskDone(t) && !gone.has(t.id) && t.date >= today && t.paperId).map((t) => ({ paperId: Number(t.paperId), date: t.date, from: Number(t.from) || 0, to: Number(t.to) || 0 }));
  const parts = stRelayParts(stRelayUnits(drop, known), pins, known);
  const exams = stRelayExamNames(drop.filter((t) => t.kind === 'exam'), every);
  const laid = stTightLay(days, parts, exams, { units: known, loose, longest: stLayLongest(plan) });
  // What is laid runs on to the day before the exam.
  const runs = laid.runs.map((r, i) => ({ work: r.work, start: i === 0 ? today : r.start, end: laid.runs[i + 1] ? stPlanAddDays(laid.runs[i + 1].start, -1) : stPlanAddDays(plan.exam, -1) }));
  const { ops, idOf } = stTightPhases(plan, runs, today, works, drop.filter((t) => t.kind !== 'hard' && t.kind !== 'due').map((t) => (phaseOf.get(t.phaseId) || {}).work));
  return {
    drop: [...drop.map((t) => t.id), ...campaignDrop], campaigns, moved, none: !days.length, phases: ops,
    tasks: [...laid.runs.flatMap((r, i) => r.tasks.map((t) => ({ ...t, phaseId: idOf[i] }))), ...laid.waiting.map((t) => ({ ...t, phaseId: 0 })), ...campaignAdd],
    waiting: [...laid.waiting, ...campaignAdd.filter((t) => !t.date)], missed: stRelayMissed(list, today, gone, campaignDrop, moved, (t) => t.kind === 'exam' || ST_LEARN_KINDS.includes(t.kind)), over: laid.over,
  };
}
