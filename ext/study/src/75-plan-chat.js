// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 75: THE PLAN IN CHAT — the assistant reads a plan and asks for
// changes to it; every change is shown to him first, in Plan's own dialogs
// ═══════════════════════════════════════════════════════════════════════════════
//
// A plan is changed in the views and through these tools, the same change
// behind both. So the tools here write nothing. Each
// change opens the dialog the views open for it (Replan…, Add Break…, New
// Plan…), filled in with what the assistant asked, or, for a setting that
// moves no task (a day's hours, a weekday's hours, the exam date), a small
// dialog that says what it would be and what it does to the hours to spare.
// He presses its button, or closes it; Undo is offered after, as in the
// views. The tool's answer tells the assistant what he is being shown and
// that nothing has changed yet. Only Undo acts at once: it puts back.
//
// Dates come from a model that counts days badly, so a day may be named
// 'today', 'tomorrow' or by its weekday (stPlanDayOfWords), and every answer
// gives the date it took, with its weekday.

const ST_PLAN_CHAT_LINES = 25;

/** A date for the assistant to read and hand back: its weekday and date in words, then the date as the tools take it, in brackets. */
const stChatDate = (iso) => `${stHomeDate(iso, { weekday: true, year: true })} (${iso})`;

/** The plan a tool call is about: the one named (its own name or its subject's), else the one in front, else the soonest. null when there is none. */
async function stChatPlan(name) {
  const all = await stRecPlans();
  if (!all.length) return null;
  const want = String(name ?? '').trim();
  if (want) {
    const subjects = new Map(stSubjectsShown().map((s) => [Number(s.id), s.name]));
    const today = stPlanToday();
    const hits = all.filter((p) => stSubjectSameName(p.name, want) || stSubjectSameName(subjects.get(Number(p.subjectId)) || '', want));
    const hit = hits.find((p) => p.exam >= today) || hits[hits.length - 1];
    return hit ? stRecPlan(hit.id) : null;
  }
  return stRecPlan(await stPlanIdFor({}));
}

/** The answer when no plan fits: the plans there are, or how one is made. */
async function stChatNoPlan(name) {
  const all = await stRecPlans();
  if (all.length) return { content: `No plan is named "${name}". Plans: ${all.map((p) => p.name).join(', ')}.`, isError: true };
  const subjects = stSubjectsShown().map((s) => s.name);
  return { content: subjects.length ? `Study has no plan yet. study_plan_new makes one for a subject: ${subjects.join(', ')}.` : 'Study has no plan and no subject yet. He makes a subject first, with New Subject… in Study.', isError: true };
}

/** A change the assistant asked for is being worked out and opened: a second asked in the same breath waits its turn. */
let _stChatOpening = false;

/** A dialog of Plan's that is open and waiting for him (or being opened), in words; '' when none is. One change is shown at a time: a second would take the first off the screen unanswered. */
function stChatWaiting() {
  if (_stChatOpening) return 'Another change to the plan is being opened in Study for him. One change at a time: wait for him to press its button or close it, then call this again.';
  const open = _stNewPlanAsk ? 'New Plan' : _stPlanAsk ? ({ replan: 'Replan', break: 'Add Time Off', breakMoves: 'Move Its Tasks', settings: 'Plan Settings', change: 'Change the Plan' })[_stPlanAsk.kind] || 'a plan dialog' : '';
  return open ? `${open} is already open in Study and waiting for him. One change at a time: ask him to press its button or close it, then call this again.` : '';
}

/** A replan's moves for the assistant, a line a task, the first of a long list. */
function stChatMoves(moves) {
  const lines = stReplanLines(moves).map((l) => `- ${l.title}: ${l.from} to ${l.to}`);
  return lines.length > ST_PLAN_CHAT_LINES ? [...lines.slice(0, ST_PLAN_CHAT_LINES), `and ${lines.length - ST_PLAN_CHAT_LINES} more, all in the dialog`].join('\n') : lines.join('\n');
}

const stChatShown = (button) => `Nothing has changed yet: it happens only when he presses ${button} in the dialog now open in Study, and he can close it instead. Tell him to check it.`;

/** A week's hours as the assistant gave them ({ Mon: 2, monday: 2, … }), by weekday. */
function stChatWeek(hours) {
  const out = {};
  for (const [k, v] of Object.entries(hours && typeof hours === 'object' ? hours : {})) {
    const d = ST_PLAN_WEEKDAYS.find((x) => x.toLowerCase() === String(k).trim().slice(0, 3).toLowerCase());
    if (d) out[d] = v;
  }
  return stNewPlanWeek(out);
}

const stChatWeekWords = (week) => ST_PLAN_WEEKDAYS.filter((d) => stPlanHours((week || {})[d]) > 0).map((d) => `${d} ${stPlanH(stPlanHours(week[d]))}`).join(', ') || 'none';

// ── Reading a plan ──────────────────────────────────────────────────────────

/** The plan as the assistant reads it: its dates, hours, spare hours, time off, what Undo holds, and the days asked for with their tasks. */
async function stChatPlanText(plan, args) {
  const today = stPlanToday();
  const a = args || {};
  let from = stPlanDayOfWords(a.from, today) || (today > plan.start ? today : plan.start);
  let to = stPlanDayOfWords(a.to, today) || stPlanAddDays(from, 13);
  if (to < from) to = from;
  if (stPlanDaysBetween(from, to) > 41) to = stPlanAddDays(from, 41);
  const [tasks, papers, undo, all] = await Promise.all([stRecAllTasks(plan.id), stRecPapers(plan.subjectId, { removed: true }), stRecUndoOf(plan.id), stRecPlans()]);
  const paperName = new Map(papers.map((p) => [Number(p.id), p.name]));
  const subject = stSubjectsShown().find((s) => Number(s.id) === Number(plan.subjectId));
  const toGo = stPlanDaysBetween(today, plan.exam);
  const out = [
    `Plan "${plan.name}"${subject && !stSubjectSameName(subject.name, plan.name) ? ` for ${subject.name}` : ''}. Today is ${stChatDate(today)}.`,
    `It runs from ${stChatDate(plan.start)} to the exam on ${stChatDate(plan.exam)}${toGo >= 0 ? `, ${toGo} ${toGo === 1 ? 'day' : 'days'} from today` : ', which has gone by'}.`,
    `Hours by day of the week: ${stChatWeekWords(plan.studyDays)}.`,
    `Hours to spare: ${stPlanSpareWords(stPlanSpare(plan, tasks, today))}`,
    `Time off: ${plan.breaks.length ? plan.breaks.map((b) => `${b.name || 'Time off'}, ${stBreakSpanWords(b.start, b.end)}`).join('; ') : 'none'}.`,
  ];
  const waits = tasks.filter((t) => !t.date && !stDayTaskDone(t));
  if (waits.length) out.push(`${stPhaseWaitWords(waits)} They are: ${waits.slice(0, 20).map((t) => t.title).join('; ')}${waits.length > 20 ? `; and ${waits.length - 20} more` : ''}.`);
  if (undo) out.push(`Undo can still put back: ${undo.label} (${undo.tasks} ${undo.tasks === 1 ? 'task' : 'tasks'}).`);
  if (all.length > 1) out.push(`Other plans: ${all.filter((p) => p.id !== plan.id).map((p) => p.name).join(', ')}.`);
  out.push(`Days ${from} to ${to} (a task is Study's, which Replan may move, or his, which nothing moves):`);
  const byDay = new Map();
  for (const t of tasks) { if (t.date < from || t.date > to) continue; if (!byDay.has(t.date)) byDay.set(t.date, []); byDay.get(t.date).push(t); }
  for (let d = from; d <= to; d = stPlanAddDays(d, 1)) {
    const on = stDayOrdered(byDay.get(d) || []);
    if (d === plan.exam) { out.push(`${d} ${ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(d)]}: the exam`); continue; }
    const eff = stDayEffective(plan, d);
    if (!eff.inPlan && !on.length) continue;
    const hours = !eff.inPlan ? 'outside the plan' : eff.breakName ? `time off (${eff.breakName})` : eff.off ? (eff.set ? 'day off, set by him' : 'no hours') : `${stHomeHours(eff.hours)}${eff.set ? ', set by him' : ''}`;
    const open = on.filter((t) => !stDayTaskDone(t)).reduce((n, t) => n + Math.max(0, Number(t.minutesPlanned) || 0), 0);
    out.push(`${d} ${ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(d)]}: ${hours}${open ? `, ${stHoursFigure(open)} of work to do` : ''}`);
    for (const t of on) {
      const paper = paperName.get(Number(t.paperId)) || '';
      out.push(`  - ${stDayTaskDone(t) ? '[done] ' : ''}${t.title}${paper && !String(t.title).includes(paper) ? ` (${paper})` : ''}, ${stHoursFigure(Math.max(0, Number(t.minutesPlanned) || 0))}, ${stTaskMine(t) ? 'his' : "Study's"}`);
    }
  }
  return out.join('\n');
}

// ── A setting changed: shown first ──────────────────────────────────────────

/**
 * What a change of a setting would be ({ kind: 'day', date, hours } (0
 * hours: a day off), { kind: 'weekday', day, hours }, { kind: 'exam', exam
 * }): { problem } in words when it cannot be, else { words (what it would
 * be, what it is now, and the hours to spare before and after), button,
 * same (nothing would change) }. Nothing is written.
 */
function stPlanChangeOf(plan, tasks, change, today) {
  const c = change || {};
  let after = null; let words = ''; let button = 'Set Hours'; let same = false;
  // A new exam date or week lays a plan of Study's again (stPlanLayAgain); a day's own hours move nothing.
  const relaid = (p) => c.kind !== 'day' && !!p && stPhasesCan(p, today) && today < p.exam;
  if (c.kind === 'exam') {
    const exam = stPlanDateOf(c.exam);
    if (!exam) return { problem: 'Give the exam date as a date, for example 2027-04-20.' };
    const problem = stPlanSettingsProblem(plan, { exam });
    if (problem) return { problem };
    after = { ...plan, exam };
    same = exam === plan.exam;
    button = 'Set Exam Date';
    const late = (tasks || []).filter((t) => !stDayTaskDone(t) && t.date >= exam).length;
    words = `The exam would be on ${stHomeDate(exam, { weekday: true, year: true })}; it is on ${stHomeDate(plan.exam, { weekday: true, year: true })} now.${late && !relaid(after) ? ` ${late} ${late === 1 ? 'task' : 'tasks'} would then be on the exam's day or after it; Replan… moves Study's own.` : ''}`;
  } else {
    const h = c.hours === '' || c.hours == null ? NaN : Number(c.hours);
    if (!Number.isFinite(h) || h < 0 || h > 24) return { problem: 'Give the hours as a number from 0 to 24.' };
    if (c.kind === 'weekday') {
      const i = ST_PLAN_WEEKDAYS.findIndex((d) => d.toLowerCase() === String(c.day || '').trim().slice(0, 3).toLowerCase());
      if (i < 0) return { problem: 'Give a day of the week, for example Thursday.' };
      const was = stPlanHours((plan.studyDays || {})[ST_PLAN_WEEKDAYS[i]]);
      after = { ...plan, studyDays: { ...plan.studyDays, [ST_PLAN_WEEKDAYS[i]]: h } };
      same = was === stPlanHours(h);
      words = `${ST_PLAN_WEEKDAY_NAMES[i]}s would have ${h > 0 ? stHomeHours(h) : 'no hours'}; they have ${was > 0 ? stHomeHours(was) : 'none'} now. A day you set yourself keeps its hours.`;
    } else {
      const date = stPlanDateOf(c.date);
      if (!date) return { problem: 'Give the day as a date, for example 2027-01-14.' };
      const refused = stDayRefusal(plan, date, '', { past: false });
      if (refused) return { problem: refused };
      const was = stDayEffective(plan, date);
      const own = plan.days.get(date) || { hours: null, off: false, paperId: 0, pinned: true };
      after = { ...plan, days: new Map([...plan.days, [date, h > 0 ? { ...own, hours: h, off: false } : { ...own, off: true }]]) };
      // A day that has no hours already (the week gives it none, or it is in time off) is off as it is.
      same = h > 0 ? !was.off && was.hours === stPlanHours(h) : was.off;
      const open = (tasks || []).filter((t) => t.date === date && !stDayTaskDone(t)).length;
      const name = stHomeDate(date, { weekday: true });
      words = `${name} would ${h > 0 ? `have ${stHomeHours(h)}` : 'be a day off'}, set by you; it has ${was.hours > 0 ? stHomeHours(was.hours) : 'no hours'} now.${open ? ` Its ${open === 1 ? 'task' : `${open} tasks`} not ticked ${open === 1 ? 'stays' : 'stay'} on it until you move ${open === 1 ? 'it' : 'them'}.` : ''}`;
      if (!(h > 0)) button = 'Take Day Off';
    }
  }
  const spare = `${relaid(after) ? 'The plan is laid again for it.' : 'No task moves.'} Now: ${stPlanSpareWords(stPlanSpare(plan, tasks, today))} After: ${stPlanSpareWords(stPlanSpare(after, tasks, today))}`;
  return { problem: '', words: `${words} ${spare}`, button, same };
}

/** Put a setting back as it was before a change from chat (the toast's Undo). */
async function stPlanChangeUndo(planId, change, before) {
  if (change.kind === 'exam') return stPlanSetting({ planId, exam: before.exam }, 'exam');
  if (change.kind === 'weekday') return stPlanSetting({ planId, day: change.day, hours: before.hours }, 'weekday');
  const now = await stRecPlan(planId);
  if (!now) return false;
  const own = now.days.get(change.date) || null;
  // The day as he had it: his own hours and off again; with nothing of his on it before (and no paper put there since), the week rule has it back.
  if (before.own) await stRecDaySet(planId, change.date, { hours: before.own.hours, off: before.own.off });
  else if (own && own.paperId) await stRecDaySet(planId, change.date, { hours: null, off: false });
  else await stRecDayClear(planId, change.date);
  stSay(`${stHomeDate(change.date, { weekday: true })} is as it was.`);
  return true;
}

/**
 * Change the Plan: a setting the assistant asked to change ({ planId, kind,
 * … } as stPlanChangeOf reads it), said in a dialog before it is saved, with
 * what it does to the hours to spare. 'confirm' is its own button: the
 * change is made as Plan and Plan Settings… make it, and Undo is offered.
 * Returns what was shown ({ words, button }), { problem } when it cannot be,
 * { same: true } when the plan already is so.
 */
async function stPlanChange(arg) {
  if (arg === 'confirm') {
    const ask = _stPlanAsk && _stPlanAsk.kind === 'change' ? _stPlanAsk : null;
    if (!ask || ask.busy) return false;
    ask.busy = true;
    const c = ask.change;
    const plan = await stRecPlan(ask.planId);
    const before = plan ? { exam: plan.exam, hours: c.kind === 'weekday' ? stPlanHours((plan.studyDays || {})[c.day]) : 0, own: c.kind === 'day' ? plan.days.get(c.date) || null : null } : null;
    stPlanAskClose();
    if (!plan) return false;
    let done = false;
    try {
      done = c.kind === 'exam' ? await stPlanSetting({ planId: plan.id, exam: c.exam }, 'exam')
        : c.kind === 'weekday' ? await stPlanSetting({ planId: plan.id, day: c.day, hours: c.hours }, 'weekday')
          : await stPlanSetDay(Number(c.hours) > 0 ? { planId: plan.id, date: c.date, hours: c.hours } : { planId: plan.id, date: c.date, off: true });
    } catch (err) { done = false; void _api.window.showInformationMessage(`The plan could not be changed: ${stSentence(stErrText(err))} Nothing changed.`); }
    // Laid again for it, that said so and offers the Undo of both.
    if (done && done !== 'laid') _api.ui.showUndoToast({ message: ask.done, undo: async () => { await stPlanChangeUndo(plan.id, c, before); } });
    return !!done;
  }
  const a = arg && typeof arg === 'object' ? arg : {};
  const plan = await stRecPlan(await stPlanIdFor(a));
  if (!plan) return { problem: 'There is no plan.' };
  const weekday = a.kind === 'weekday' ? ST_PLAN_WEEKDAYS.find((d) => d.toLowerCase() === String(a.day || '').trim().slice(0, 3).toLowerCase()) || '' : '';
  const change = a.kind === 'exam' ? { kind: 'exam', exam: stPlanDateOf(a.exam) } : a.kind === 'weekday' ? { kind: 'weekday', day: weekday, hours: a.hours } : { kind: 'day', date: stPlanDateOf(a.date), hours: a.hours };
  const v = stPlanChangeOf(plan, await stRecAllTasks(plan.id), change, stPlanToday());
  if (v.problem) return { problem: v.problem };
  if (v.same) return { same: true, words: v.words };
  stPlanAskClose();
  const done = change.kind === 'exam' ? 'The exam date changed.' : change.kind === 'weekday' ? `${ST_PLAN_WEEKDAY_NAMES[ST_PLAN_WEEKDAYS.indexOf(weekday)]}s changed.` : `${stHomeDate(change.date, { weekday: true })} changed.`;
  const ask = { kind: 'change', planId: plan.id, change, done, dialog: null, busy: false, why: null };
  ask.dialog = _api.ui.showDialog({
    id: 'study.plan.change', title: 'Change the Plan',
    description: `${v.words} Nothing changes until you press ${v.button}.`,
    primary: { label: v.button, icon: 'check', command: 'study.plan.change', args: ['confirm'] },
    onClose: () => { if (_stPlanAsk === ask) _stPlanAsk = null; },
  });
  _stPlanAsk = ask;
  stAskKeysOnCancel(ask.dialog, 'study.plan.change');
  return { words: v.words, button: v.button };
}

// ── The tools ───────────────────────────────────────────────────────────────

const ST_PLAN_CHAT_DAY = 'A day: a date as YYYY-MM-DD, or "today", "tomorrow", or a weekday name such as "Thursday" for the coming one.';

/** One change opened at a time: `fn` runs with the others held off from its first step to its dialog on screen. */
async function stChatOne(fn, args) {
  _stChatOpening = true;
  try { return await fn(args); } finally { _stChatOpening = false; }
}

/** study_plan_change, one action: what it showed him, for the assistant. */
async function stChatPlanChange(args) {
  const a = args || {};
  const action = String(a.action || '');
  const plan = await stChatPlan(a.plan);
  if (!plan) return stChatNoPlan(a.plan);
  const today = stPlanToday();
  const day = (words, what) => {
    const d = stPlanDayOfWords(words, today);
    return d ? { date: d } : { error: { content: `Could not read ${what} "${words ?? ''}". ${ST_PLAN_CHAT_DAY} Today is ${stChatDate(today)}.`, isError: true } };
  };
  if (action === 'undo') {
    const kept = await stRecUndoOf(plan.id);
    if (!kept) return { content: 'Nothing to undo: no replan, move or break of this plan is kept.' };
    const n = await stPlanUndo({ planId: plan.id });
    return { content: `Undone: ${kept.label}. ${n || 0} ${n === 1 ? 'task is' : 'tasks are'} back where ${n === 1 ? 'it was' : 'they were'}${n < kept.tasks ? `; ${kept.tasks - n} he has moved or changed since ${kept.tasks - n === 1 ? 'stays his' : 'stay his'}` : ''}.` };
  }
  const waiting = stChatWaiting();
  if (waiting) return { content: waiting, isError: true };
  return stChatOne(() => stChatPlanAsk(plan, a, action, today, day));
}

/** The actions of study_plan_change that open a dialog. */
async function stChatPlanAsk(plan, a, action, today, day) {
  if (action === 'replan') {
    let from = '';
    if (a.date != null && a.date !== '') { const d = day(a.date, 'the day'); if (d.error) return d.error; from = d.date > today ? d.date : ''; }
    const scope = from ? { from } : null;
    const p = await stRecReplanPreview(plan.id, today, scope);
    await stPlanReplan({ planId: plan.id, from: 'chat', ...(from ? { fromDate: from } : {}) });
    if (p.relay) return { content: `Replan is open in Study for him to check: what is left of each of his phases is laid again over its days${p.relay.missed ? `, with ${stLayN(p.relay.missed, 'task')} he missed` : ''}, every day inside its hours. ${stPhaseWaitWords(p.relay.waiting)} What he placed, pinned or ticked stays. ${stChatShown('Replan')} Undo puts the plan back after.`.replace(/  +/g, ' ') };
    const n = p.moves.length;
    if (!n) return { content: `Replan is open in Study, and it has nothing to move${from ? ` from ${stChatDate(from)} on` : ''}: every task Study placed is on a day with room for it, and what he placed stays his.${p.noHours ? ` ${stReplanLeftWords(p)}` : ''}` };
    return { content: `Replan is open in Study for him to check. It would move ${n} of Study's own ${n === 1 ? 'task' : 'tasks'}${from ? `, of ${stChatDate(from)} and after,` : ''} to days with room, in plan order; nothing he placed, pinned or ticked moves. ${stChatShown('Replan')} Undo puts them back after.\n${stChatMoves(p.moves)}` };
  }
  if (action === 'move_day') {
    const d = day(a.date, 'the day to move'); if (d.error) return d.error;
    const t = day(a.to, 'the day to move to'); if (t.error) return t.error;
    if (d.date === t.date) return { content: 'The day to move and the day to move to are the same day.', isError: true };
    const refused = stDayRefusal(plan, d.date, today) || stDayRefusal(plan, t.date, today);
    if (refused) return { content: refused, isError: true };
    if (!(stDayEffective(plan, t.date).hours > 0)) return { content: `${stChatDate(t.date)} has no hours of study. Give it hours first (action day_hours), or choose another day.`, isError: true };
    const scope = { day: d.date, to: t.date };
    const p = await stRecReplanPreview(plan.id, today, scope);
    const n = p.moves.length;
    if (!n) return { content: `Nothing to move: no task Study placed on ${stChatDate(d.date)} is still to do. A task he placed himself is his and stays; he moves it in Study.` };
    await stPlanReplan({ planId: plan.id, from: 'chat', ...scope });
    return { content: `Move Tasks is open in Study for him to check. It would move ${n} of Study's own ${n === 1 ? 'task' : 'tasks'} from ${stChatDate(d.date)} to ${stChatDate(t.date)}${p.over > 0 ? `, which would then hold ${stHoursFigure(p.over)} more than its hours` : ''}; nothing he placed, pinned or ticked moves. ${stChatShown('Move Tasks')} Undo puts them back after.\n${stChatMoves(p.moves)}` };
  }
  if (action === 'time_off') {
    const s = day(a.date, 'the first day off'); if (s.error) return s.error;
    let end = s.date;
    if (a.to != null && a.to !== '') { const e = day(a.to, 'the last day off'); if (e.error) return e.error; end = e.date; }
    const draft = { name: String(a.name || '').trim(), start: s.date, end };
    const problem = stBreakProblem(draft, plan).words;
    if (problem) return { content: problem, isError: true };
    const before = await stRecTasksBetween(plan.id);
    const r = stBreakMoves(plan, before, draft, today);
    const relay = await stBreakRelay(plan, before, stBreakOf(draft), today);
    await stPlanAddBreak({ planId: plan.id, ask: true, from: 'chat', ...draft });
    const n = r.moves.length;
    return { content: `Add Time Off is open in Study for him to check: ${stBreakOf(draft).name}, ${stBreakSpanWords(s.date, end)} (${s.date} to ${end}). Those days would have no hours${relay ? `, and the plan is laid again around them${relay.waiting.length ? `. ${stPhaseWaitWords(relay.waiting).replace(/\.$/, '')}` : ''}` : n ? `, and ${n} of Study's own ${n === 1 ? 'task' : 'tasks'} on them would go to days with room` : '; no task of Study\'s is on them'}. ${stBreakStayWords(r.stay)} ${stChatShown('Add')}${n ? ` Undo takes the time off away and puts them back.\n${stChatMoves(r.moves)}` : ''}`.replace(/\s+\n/g, '\n').replace(/ {2,}/g, ' ') };
  }
  if (action === 'day_hours' || action === 'weekday_hours' || action === 'exam_date') {
    let ask;
    if (action === 'day_hours') { const d = day(a.date, 'the day'); if (d.error) return d.error; ask = { kind: 'day', date: d.date, hours: a.hours }; }
    else if (action === 'weekday_hours') ask = { kind: 'weekday', day: a.weekday ?? a.date, hours: a.hours };
    else { const d = day(a.date, 'the exam date'); if (d.error) return d.error; ask = { kind: 'exam', exam: d.date }; }
    const v = await stPlanChange({ planId: plan.id, ...ask });
    if (v.problem) return { content: v.problem, isError: true };
    if (v.same) return { content: `The plan already is so; nothing to change. ${v.words}` };
    return { content: `Change the Plan is open in Study for him to check. ${v.words} ${stChatShown(v.button)}` };
  }
  return { content: 'Give an action: replan, move_day, time_off, day_hours, weekday_hours, exam_date or undo.', isError: true };
}

/** study_plan_new: New Plan… opened with what he described filled in. */
async function stChatPlanNew(args) {
  const a = args || {};
  const subjects = stSubjectsShown();
  if (!subjects.length) return { content: 'Study has no subject yet. He makes one first, with New Subject… in Study; a plan is for a subject.', isError: true };
  const want = String(a.subject ?? '').trim();
  const s = want ? subjects.find((x) => stSubjectSameName(x.name, want)) : subjects.length === 1 ? subjects[0] : null;
  if (!s) return { content: `${want ? `No subject is named "${want}". ` : ''}Which subject is the plan for? Subjects: ${subjects.map((x) => x.name).join(', ')}.`, isError: true };
  const waiting = stChatWaiting();
  if (waiting) return { content: waiting, isError: true };
  return stChatOne(() => stChatPlanNewAsk(a, s));
}

async function stChatPlanNewAsk(a, s) {
  const today = stPlanToday();
  const off = Array.isArray(a.time_off) ? a.time_off : [];
  const unread = off.find((r) => !stPlanDayOfWords(r && r.start, today) || !stPlanDayOfWords(r && (r.end || r.start), today));
  if (unread) return { content: `Could not read the time off ${JSON.stringify(unread)}: give its first and last day as YYYY-MM-DD. Today is ${stChatDate(today)}. Nothing was opened.`, isError: true };
  // His phases as he said them, in the words of a plan file.
  const said = stPlanFileRead(JSON.stringify({ phases: Array.isArray(a.phases) ? a.phases : [], catchUp: a.catch_up || [], start: a.start }), await stRecPapers(s.id));
  const phased = said.form ? { phases: said.form.phases.map((p) => ({ ...p, id: 0 })), catchUp: said.form.catchUp } : {};
  const form = {
    subjectId: s.id, name: String(a.name || '').trim() || s.name,
    exam: stPlanDayOfWords(a.exam, today), start: a.start == null || a.start === '' ? today : stPlanDayOfWords(a.start, today),
    studyDays: stChatWeek(a.hours), paperOrder: [], ...phased,
    timeOff: off.map((r) => ({ name: 'Time off', start: stPlanDayOfWords(r && r.start, today), end: stPlanDayOfWords(r && (r.end || r.start), today) })),
  };
  const problem = stNewPlanProblem(form).words;
  if (problem) return { content: `${problem} Today is ${stChatDate(today)}. Ask him for what is missing, then call this again; nothing was opened.`, isError: true };
  await stProgressReady(5000).catch(() => false);
  const v = stNewPlanPreview(form, await stNewPlanMaterial(s.id).catch(() => ({ units: [], rows: [], exams: [] })));
  await stCmdNewPlan({ subject: s.id, ask: true, from: 'chat', name: form.name, exam: form.exam, start: form.start, studyDays: form.studyDays, timeOff: form.timeOff, ...phased });
  const weeks = v.weeks.length;
  const has = (await stRecPlans()).filter((p) => Number(p.subjectId) === Number(s.id) && p.exam >= today);
  return { content: [
    `New Plan is open in Study for ${s.name}, filled in for him to check: "${form.name}", from ${stChatDate(form.start)} to the exam on ${stChatDate(form.exam)}; hours ${stChatWeekWords(form.studyDays)}; time off ${v.plan.breaks.length ? v.plan.breaks.map((b) => stBreakSpanWords(b.start, b.end)).join('; ') : 'none'}.`,
    `As it would be made: ${weeks} ${weeks === 1 ? 'week' : 'weeks'}${v.phases.length ? `, in phases ${v.phases.map((p) => `${p.name} (to ${stHomeDate(p.end)})`).join(', ')}` : ', with no phases yet: he adds them in the form, or tell them to you'}. ${v.words}${said.notes.length ? ` ${said.notes.join(' ')}` : ''}`,
    has.length ? `${s.name} already has a plan (${has.map((p) => p.name).join(', ')}); this would be another.` : '',
    'Nothing is made yet: he can change any field, set the order of the papers, and it is made only when he presses Create in the dialog. Tell him to check it.',
  ].filter(Boolean).join('\n') };
}

function registerPlanChat(context) {
  context.subscriptions.push(_api.commands.registerCommand('study.plan.change', (arg) => stPlanChange(arg)));
  if (!_api.chat?.registerTool) return;
  const guard = (fn, what) => async (args) => { try { return await fn(args); } catch (err) { return { content: `${what}: ${stSentence(stErrText(err))}`, isError: true }; } };

  context.subscriptions.push(_api.chat.registerTool('study_plan', {
    description:
      'Read the user\'s study plan in Study: today\'s date, the exam date, hours on each day of the week, hours to spare, time off, '
      + 'and each day of a span with its hours and tasks (Study\'s own or his). Read it before asking for a change, to get the dates right. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        plan: { type: 'string', description: 'The plan or its subject by name. Omit for the plan in front, else the soonest exam.' },
        from: { type: 'string', description: `First day to list. ${ST_PLAN_CHAT_DAY} Default today.` },
        to: { type: 'string', description: 'Last day to list (at most six weeks from the first). Default two weeks.' },
      },
      required: [],
    },
    requiresConfirmation: false,
    handler: guard(async (args) => {
      const plan = await stChatPlan(args?.plan);
      return plan ? { content: await stChatPlanText(plan, args) } : stChatNoPlan(args?.plan);
    }, 'Could not read the plan'),
  }));

  context.subscriptions.push(_api.chat.registerTool('study_plan_change', {
    description:
      'Ask for a change to the user\'s study plan. It never changes the plan itself: it opens the change in Study for him to check, showing what would move, '
      + 'and it happens only when he presses its button (undo alone acts at once). Actions: replan (Study\'s own tasks go to days with room; "date" starts it from a later day), '
      + 'move_day (Study\'s tasks of "date" go to the day "to"), time_off ("date" to "to" have no study, their tasks move; one day when "to" is left out), '
      + 'day_hours (the hours of one day; 0 is a day off), weekday_hours (the hours of every such weekday), exam_date ("date" is the new exam date), '
      + 'undo (put back the last replan, move or break). One change a call; say what it showed and that he must press the button.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['replan', 'move_day', 'time_off', 'day_hours', 'weekday_hours', 'exam_date', 'undo'] },
        plan: { type: 'string', description: 'The plan or its subject by name. Omit for the plan in front, else the soonest exam.' },
        date: { type: 'string', description: ST_PLAN_CHAT_DAY },
        to: { type: 'string', description: 'move_day: the day the tasks go to. time_off: its last day. Same forms as "date".' },
        hours: { type: 'number', description: 'day_hours and weekday_hours: hours of study, 0 to 24.' },
        weekday: { type: 'string', description: 'weekday_hours: the day of the week, such as "Saturday".' },
        name: { type: 'string', description: 'time_off: what it is, such as "Trip".' },
      },
      required: ['action'],
    },
    requiresConfirmation: false,
    repeatable: (args) => args?.action === 'undo', // each undo takes back one more
    handler: guard(stChatPlanChange, 'Could not open the change'),
  }));

  context.subscriptions.push(_api.chat.registerTool('study_plan_new', {
    description:
      'Start a new study plan from what the user described: opens New Plan in Study for one of his subjects with the exam date, start, hours on each day of the week and time off filled in, and his phases, '
      + 'and the plan drawn under it as it would be made. The phases are his: pass the ones he named, with their dates and work, and never invent any. Nothing is made until he presses Create. '
      + 'Ask him for the exam date and the hours if he did not give them; do not guess them.',
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'The subject by name, as Study lists it. May be omitted when there is only one.' },
        exam: { type: 'string', description: 'The exam date as YYYY-MM-DD.' },
        start: { type: 'string', description: 'The day he starts, as YYYY-MM-DD or "today" or "tomorrow". Default today.' },
        hours: { type: 'object', description: 'Hours of study on each day of the week, such as {"Mon":2,"Tue":2,"Sat":4}. A day left out has none.', properties: Object.fromEntries(ST_PLAN_WEEKDAYS.map((d) => [d, { type: 'number' }])) },
        time_off: { type: 'array', description: 'Days with no study: trips, holidays.', items: { type: 'object', properties: { start: { type: 'string', description: 'First day, YYYY-MM-DD.' }, end: { type: 'string', description: 'Last day, YYYY-MM-DD.' } }, required: ['start'] } },
        phases: { type: 'array', description: 'His phases in order, only as he described them.', items: { type: 'object', properties: {
          name: { type: 'string' }, from: { type: 'string', description: 'First day, YYYY-MM-DD.' }, to: { type: 'string', description: 'Last day, YYYY-MM-DD.' }, how: { type: 'string', enum: ['paper by paper', 'mixed'] },
          work: { type: 'array', description: `What he works on: ${ST_PHASE_WORK.map((w) => `"${w.what}" (${w.label.toLowerCase()})`).join(', ')}. For a part of the problems or questions, an object such as {"do":"problems","from":"cookbook"}; from is a workbook's name, "hard", "new", "starred" or "tag: name".`, items: {} },
        }, required: ['name', 'from', 'to', 'work'] } },
        catch_up: { type: 'array', description: 'Study days kept empty for catching up, each YYYY-MM-DD.', items: { type: 'string' } },
        name: { type: 'string', description: 'The plan\'s name. Default the subject\'s name.' },
      },
      required: ['exam', 'hours'],
    },
    requiresConfirmation: false,
    handler: guard(stChatPlanNew, 'Could not open New Plan'),
  }));
}
