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

/** Can this plan be laid again: it learns its papers by amounts, and its practice exams' weeks have not begun. */
function stCanRelay(plan, today) {
  const phases = (plan && plan.phases) || [];
  const exams = phases.find((p) => p.work === 'Practice Exams');
  return phases.some((p) => p.work === 'Learn') && today < plan.exam && (!exams || today < exams.start);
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
    return { ...u, pages: u.ranges.reduce((a, r) => a + r.to - r.from + 1, 0) };
  }).filter((u) => u.pages || u.whole || u.questions || u.problems || u.cards);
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
  // The kinds of work there is no day left for: their tasks stay where they are.
  const stay = new Set(material.stay || []);
  // Practice of what is learned gives its days to learning and the quizzes, when there are not days for all of it.
  const give = new Set(material.give || []);
  const moved = [];
  const list = (tasks || []).map((t) => {
    if (!begun.has(t.id) || stDayTaskDone(t) || t.date >= today) return t;
    moved.push({ id: t.id, to: today });
    return { ...t, date: today };
  });
  const phaseOf = new Map(plan.phases.map((p) => [p.id, p]));
  const exams = plan.phases.find((p) => p.work === 'Practice Exams') || null;
  const isFree = (t) => !begun.has(t.id) && !stDayTaskDone(t) && t.placedBy === 'study' && !t.pinned;
  const drop = list.filter((t) => isFree(t) && ST_RELAY_WORKS.includes((phaseOf.get(t.phaseId) || {}).work) && !stay.has((phaseOf.get(t.phaseId) || {}).work));
  // The practice exams' weeks end the day before the exam, on days with hours; else they are laid again, as long as they were.
  const examTasks = exams ? list.filter((t) => t.phaseId === exams.id && isFree(t)) : [];
  const examsAgain = !!exams && (exams.end !== stPlanAddDays(plan.exam, -1) || examTasks.some((t) => !(stDayEffective(plan, t.date).hours > 0)));
  let until = exams ? exams.start : plan.exam;
  if (examsAgain) {
    const from = stPlanAddDays(plan.exam, -(stPlanDaysBetween(exams.start, exams.end) + 1));
    until = from > today ? from : stPlanAddDays(today, 1);
    if (until >= plan.exam) until = stPlanAddDays(plan.exam, -1);
    drop.push(...examTasks);
  }
  const gone = new Set(drop.map((t) => t.id));

  // A campaign's missed days, shared by its days ahead; one that is over keeps what it left undone.
  const campaigns = []; const campaignDrop = [];
  for (const p of plan.phases.filter((x) => x.pick)) {
    const own = list.filter((t) => t.phaseId === p.id && t.kind === 'campaign' && !stDayTaskDone(t));
    const late = own.filter((t) => t.date < today); const ahead = own.filter((t) => t.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!late.length || !ahead.length) continue;
    const share = stPlanSpread([late.reduce((a, t) => a + t.count, 0)], ahead.map(() => 1));
    campaignDrop.push(...late.map((t) => t.id));
    ahead.forEach((t, i) => { const more = share[i][0] ? share[i][0].to - share[i][0].from + 1 : 0; if (more) campaigns.push({ id: t.id, count: t.count + more, title: stCampaignWords(p.pick, t.count + more, p.name), minutes: stLayMinutes((t.minutesPlanned / Math.max(1, t.count)) * (t.count + more)) }); });
  }
  const larger = new Map(campaigns.map((c) => [c.id, c.minutes]));

  // Each day ahead has its hours less what stays on it, and less what he has done today.
  const days = new Map();
  for (let d = today; d < (examsAgain ? plan.exam : until); d = stPlanAddDays(d, 1)) {
    const eff = stDayEffective(plan, d);
    const taken = list.filter((t) => !gone.has(t.id) && t.date === d && !campaignDrop.includes(t.id)).reduce((a, t) => a + (larger.get(t.id) ?? (stDayTaskDone(t) ? Number(t.minutesDone) || 0 : Number(t.minutesPlanned) || 0)), 0);
    days.set(d, { hours: Math.max(0, eff.hours - taken / 60), off: false, paperId: 0, pinned: false });
  }
  const left = { start: today, exam: until, studyDays: plan.studyDays, breaks: [], days, phases: [] };
  // A quarter of an hour is no study day.
  for (const [d, x] of days) if (x.hours < 0.25) days.set(d, { ...x, hours: 0, off: true });

  const units = stRelayUnits(drop, material.units);
  const works = new Set(drop.map((t) => phaseOf.get(t.phaseId).work));
  // Problems a campaign goes through are seen again there.
  const inCampaigns = list.filter((t) => t.kind === 'campaign' && !stDayTaskDone(t) && ['problem', ''].includes(((phaseOf.get(t.phaseId) || {}).pick || {}).kind)).reduce((a, t) => a + t.count, 0);
  const open = (work) => plan.phases.some((p) => p.work === work && !p.pick && p.end >= today) || works.has(work);
  const sums = { pages: units.reduce((a, u) => a + u.pages, 0), learnQuestions: units.reduce((a, u) => a + u.questions, 0), learnProblems: units.reduce((a, u) => a + u.problems, 0) };
  const whole = stLayCounts({ units: material.units, loose: material.loose });
  const again = Math.max(0, whole.problems - inCampaigns);
  // A coverage quiz takes what its problems take; the minutes it stood at were fitted to a day.
  const series = drop.filter((t) => t.kind === 'quiz').sort((a, b) => a.from - b.from);
  const quizMinutes = (of) => Math.ceil(whole.problems / Math.max(1, of)) * ST_LAY_MIN.again;
  const minutes = {
    Learn: units.length ? sums.pages * ST_LAY_MIN.page + sums.learnQuestions * ST_LAY_MIN.question + sums.learnProblems * ST_LAY_MIN.problem + units.filter((u) => u.whole).length * 60 + units.filter((u) => u.cards).length * ST_LAY_CARDS : 0,
    Mixed: open('Mixed') ? again * ST_LAY_MIN.again + whole.questions * ST_LAY_MIN.question : 0,
    'Hard Ones': open('Hard Ones') ? whole.hard * ST_LAY_MIN.problem : 0,
    Quizzes: open('Quizzes') ? series.reduce((a, t) => a + quizMinutes(t.to), 0) * ST_LAY_WHOLE : 0,
  };
  const free = stNewPlanStudyDays(left);
  const phases = []; const out = [];
  const have = free.reduce((a, d) => a + d.hours * 60, 0);
  const want = ST_RELAY_WORKS.filter((w) => minutes[w] > 0 && !stay.has(w) && !give.has(w)).map((work) => ({ work, minutes: minutes[work] }));
  const need = want.reduce((a, w) => a + w.minutes, 0);
  const mixed = want.find((w) => w.work === 'Mixed'); const learn = want.find((w) => w.work === 'Learn');
  let times = 1;
  if (mixed && have > need) { const more = learn ? Math.min(have - need, learn.minutes * (ST_LAY_STRETCH - 1)) : 0; if (learn) learn.minutes += more; const once = mixed.minutes; mixed.minutes += have - need - more; times = Math.max(1, Math.floor(mixed.minutes / once)); }
  // Too few hours: seeing everything again gives way before learning it does, down to a third.
  else if (mixed && have < need) mixed.minutes = Math.max(mixed.minutes / 3, mixed.minutes - (need - have));
  const short = mixed && mixed.minutes < minutes.Mixed ? mixed.minutes / minutes.Mixed : 1;
  const runs = free.length && want.length ? stPlanRunsByShare(free, want.map((w) => w.minutes / 60)) : [];
  const without = want.slice(runs.length).map((w) => w.work);
  const gives = ['Mixed', 'Hard Ones'].filter((w) => want.some((x) => x.work === w));
  if (without.length && free.length && gives.length && want.length > gives.length) return stRelay(plan, tasks, today, { ...material, give: [...give, gives[0]] });
  if (without.length) return stRelay(plan, tasks, today, { ...material, stay: [...stay, ...without] });
  runs.forEach((r, i) => {
    const w = want[i].work; const span = free.slice(r.from, r.to + 1);
    const row = plan.phases.find((p) => p.work === w && !p.pick) || null;
    if (!row) return;
    const end = i === runs.length - 1 ? stPlanAddDays(until, -1) : stPlanAddDays(free[runs[i + 1].from].date, -1);
    phases.push({ id: row.id, start: row.start < today ? row.start : i === 0 ? today : span[0].date, end });
    const byDay = new Map();
    const put = (t) => { if (!byDay.has(t.date)) byDay.set(t.date, []); byDay.get(t.date).push(t); };
    if (w === 'Learn') {
      for (const t of stLayLearn(units, span)) put(t);
    } else if (w === 'Quizzes') {
      // None of the series sat yet: it is sized for the days it has now. Else what is left of it keeps its numbers.
      const fresh = series.length && series.length === series[0].to;
      const of = fresh ? stLaySeries(whole.problems, span) : series[0].to;
      const quizzes = fresh ? Array.from({ length: of }, (_, k) => k + 1) : series.map((t) => t.from);
      const each = quizMinutes(of);
      let q = 0;
      stCampaignDays(span.map((d) => Math.floor((d.hours * 60 + 4) / each)), 1, quizzes.length).forEach((n, k) => { for (let c = 0; c < n; c++) { const at = quizzes[q++]; put({ date: span[k].date, kind: 'quiz', title: `Coverage quiz ${at} of ${of}`, paperId: 0, from: at, to: of, count: 0, minutes: each }); } });
    } else {
      const cut = (n) => Math.round(n * short);
      const m = { units: [{ id: 0, name: '', pages: 0, questions: w === 'Mixed' ? cut(whole.questions) : 0, problems: w === 'Mixed' ? cut(again) : whole.problems, hard: whole.hard }], loose: 0 };
      for (const t of stLayPhaseTasks({ work: w, items: w === 'Mixed' ? times * (m.units[0].questions + m.units[0].problems) : whole.hard }, span, m)) put(t);
    }
    for (const [date, l] of [...byDay].sort((a, b) => (a[0] < b[0] ? -1 : 1))) stLayFit(l, days.get(date).hours).forEach((t, k) => out.push({ ...t, ord: k + 1, phaseId: row.id }));
  });
  if (examsAgain) {
    phases.push({ id: exams.id, start: until, end: stPlanAddDays(plan.exam, -1) });
    const span = stNewPlanStudyDays({ ...left, start: until, exam: plan.exam });
    const kept = new Set(list.filter((t) => t.kind === 'exam' && !gone.has(t.id)).map((t) => t.title));
    const names = (material.exams || []).filter((n) => !kept.has(`Practice exam: ${n}`));
    const byDay = new Map();
    for (const t of stLayPhaseTasks({ work: 'Practice Exams' }, span, { units: material.units, exams: names, loose: material.loose })) byDay.set(t.date, [...(byDay.get(t.date) || []), t]);
    for (const [date, l] of byDay) stLayFit(l, days.get(date).hours).forEach((t, k) => out.push({ ...t, ord: k + 1, phaseId: exams.id }));
  }
  // Every phase of these with no run of its own is over, or has nothing left.
  for (const p of plan.phases) if (ST_RELAY_WORKS.includes(p.work) && !stay.has(p.work) && !p.pick && !phases.some((x) => x.id === p.id)) phases.push(p.start < today ? { id: p.id, start: p.start, end: p.end < today ? p.end : stPlanAddDays(today, -1) } : { id: p.id, gone: true });
  return {
    drop: [...drop.map((t) => t.id), ...campaignDrop], tasks: out, phases, campaigns, moved, none: !runs.length,
    missed: moved.length + list.filter((t) => t.date < today && (gone.has(t.id) || campaignDrop.includes(t.id))).length,
    over: Math.max(0, minutes.Learn + minutes.Quizzes + minutes['Hard Ones'] + minutes.Mixed / 3 - have),
  };
}
