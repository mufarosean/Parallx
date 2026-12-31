// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 71: THE CALENDAR — Study's side of the core's calendar seam
// ═══════════════════════════════════════════════════════════════════════════════
//
// Through the core command `calendar.getRegistry` (src/services/calendarSources.ts),
// whatever calendar tool runs, Study names none. While a calendar is there:
// the calendars he has are offered on Plan Settings… (stCalendarChoices); the
// all-day events of the one he chose for a plan are its time off, read here
// and joined to the plan's breaks where the record is read (stRecPlan): never
// written, so a calendar gone leaves no trace, and no task moves for them
// (Plan shows the day off with its tasks, and Move Its Tasks… shows where
// they would go first). Study writes one entry a study day (19-calendar-model.js),
// put again when the plan changes, and registers an opener: "Open in Study"
// on an entry opens Plan on that day. With no calendar tool on, nothing here
// reads or writes anything; one that comes later is given the days at once,
// and what Study reads follows the registry's onDidChange.

/** Study's owner id in the calendar: its own entries carry it, and are never read back as time off. */
const ST_CAL_OWNER = 'parallx-community.study';

/** The live registry once `calendar.getRegistry` answers; null before and after. */
let _stCalRegistry = null;
/** The all-day events of the calendars plans read, as last read. */
let _stCalBusy = [];
/** Calendar id → name, as last read. */
let _stCalNames = new Map();
/** The calendars he can choose ([{ id, name }]), or null while no calendar tool runs. */
let _stCalChoices = null;
let _stCalReadKey = '';
let _stCalPutKey = '';
let _stCalTimers = { read: 0, write: 0 };
let _stCalChain = Promise.resolve();

/** The breaks the calendar `source` gives a plan from `start` to `exam`, as last read. */
function stCalBreaksOf(source, start, exam) {
  if (!source || !_stCalRegistry) return [];
  return stCalBreaksFrom(_stCalBusy, source, _stCalNames.get(String(source)) || '', ST_CAL_OWNER)
    .filter((b) => (!start || b.end >= start) && (!exam || b.start < exam));
}

/** The calendars he can choose as time off, or null while no calendar tool runs (the choice is then not shown). */
function stCalendarChoices() {
  return _stCalChoices ? _stCalChoices.slice() : null;
}

/** One at a time: a read or a write waits for the one before. */
function stCalQueue(fn) {
  const run = _stCalChain.then(fn);
  _stCalChain = run.catch(() => undefined);
  return run;
}

/** Read the calendars and the time off now; the record is said changed when what was read differs. */
function stCalRead() {
  return stCalQueue(async () => {
    const reg = _stCalRegistry;
    let busy = [];
    let choices = null;
    const names = new Map();
    if (reg && reg.hasSource()) {
      const cals = await reg.listCalendars().catch(() => []);
      for (const c of cals || []) names.set(String(c.id), String(c.name || ''));
      choices = (cals || []).filter((c) => c && c.owner !== ST_CAL_OWNER).map((c) => ({ id: String(c.id), name: String(c.name || '') }));
      const plans = await db.all("SELECT start_date, exam_date, timeoff_source FROM st_plans WHERE timeoff_source <> '' AND start_date <> '' AND exam_date <> ''");
      if (plans.length) {
        const from = plans.map((p) => p.start_date).sort()[0];
        const to = plans.map((p) => p.exam_date).sort().pop();
        const wanted = new Set(plans.map((p) => String(p.timeoff_source)));
        // Asked for only what is read, so the calendar filters before any limit of its own: a day off near the exam is never cut.
        const filter = { calendarIds: [...wanted], allDayOnly: true, exceptOwner: ST_CAL_OWNER };
        busy = ((await reg.listBusy(stCalMs(from), stCalMs(to, 23, 59), filter).catch(() => [])) || [])
          .filter((e) => e && e.allDay && e.owner !== ST_CAL_OWNER && wanted.has(String(e.calendarId)))
          .map((e) => ({ id: String(e.id), title: String(e.title || ''), startAt: Number(e.startAt), endAt: Number(e.endAt), allDay: true, calendarId: String(e.calendarId) }));
      }
    }
    if (reg !== _stCalRegistry) return false;
    const key = JSON.stringify([choices, busy, [...names]]);
    if (key === _stCalReadKey) return false;
    _stCalReadKey = key;
    _stCalBusy = busy;
    _stCalNames = names;
    _stCalChoices = choices;
    stRecordChanged('calendar');
    return true;
  });
}

/** Put Study's days in the calendar now, when they differ from what was put last. */
function stCalWrite() {
  return stCalQueue(async () => {
    const reg = _stCalRegistry;
    if (!reg) return false;
    // No calendar tool on: nothing is worked out or put; the next one to come gets the days afresh.
    if (!reg.hasSource()) { _stCalPutKey = ''; return false; }
    const plans = (await stRecPlans()).filter((p) => !p.replaced);
    const tasksByPlan = {};
    const papers = [];
    const subjects = new Set();
    for (const p of plans) {
      tasksByPlan[p.id] = await stRecTasksBetween(p.id);
      if (subjects.has(Number(p.subjectId))) continue;
      subjects.add(Number(p.subjectId));
      papers.push(...(await stRecPapers(p.subjectId, { removed: true })));
    }
    const entries = stCalStudyEntries(plans, tasksByPlan, papers);
    const key = JSON.stringify(entries);
    if (reg !== _stCalRegistry || key === _stCalPutKey) return false;
    _stCalPutKey = key;
    await reg.putEntries(ST_CAL_OWNER, entries);
    return true;
  });
}

/** A read or a write soon, once however often it is asked. */
function stCalSchedule(kind) {
  clearTimeout(_stCalTimers[kind]);
  _stCalTimers[kind] = setTimeout(() => {
    _stCalTimers[kind] = 0;
    if (!_stCalRegistry) return;
    (kind === 'read' ? stCalRead() : stCalWrite()).catch((err) => console.warn(`[Study] the calendar could not be ${kind === 'read' ? 'read' : 'written'}:`, err && err.message));
  }, kind === 'read' ? 200 : 350);
}

/** Open a study day put in the calendar (its date): Plan of the plan with work that day, on that day. */
async function stCalOpenDay(sourceId) {
  const date = stPlanDateOf(String(sourceId || ''));
  if (!date || !_api) return false;
  const plans = (await stRecPlans()).filter((p) => !p.replaced);
  let plan = null;
  for (const p of plans) if ((await stRecTasks(p.id, date)).length) { plan = p; break; }
  plan = plan || plans.find((p) => p.start <= date && date < p.exam) || null;
  if (!plan) return false;
  await stOpenPane({ view: 'plan', planId: plan.id, date });
  // A Plan page that was already open on this address may show another day by now: it is asked for the day again.
  for (const v of _stPlanPanes.values()) if (v.pane.isConnected && v.planId() === plan.id) v.showDay(date);
  return true;
}

/** Hear a calendar registry: Study's opener, its days put, the time off read; returns what to dispose. */
function stCalAttach(registry) {
  _stCalRegistry = registry;
  _stCalReadKey = '';
  _stCalPutKey = '';
  const subs = [registry.registerOpener(ST_CAL_OWNER, { label: 'Study', open: (sourceId) => stCalOpenDay(sourceId) })];
  // A calendar that comes (turned on after Study) is given the days at once.
  let had = registry.hasSource();
  if (typeof registry.onDidChange === 'function') subs.push(registry.onDidChange(() => {
    stCalSchedule('read');
    const has = registry.hasSource();
    if (has && !had) stCalSchedule('write');
    had = has;
  }));
  const off = onRecordChanged((what) => {
    if (what !== 'calendar') stCalSchedule('read');
    stCalSchedule('write');
  });
  subs.push({ dispose: () => stOff(off) });
  subs.push({ dispose: () => { if (_stCalRegistry === registry) stCalReset(); } });
  stCalSchedule('read');
  stCalSchedule('write');
  return subs;
}

/** Forget the calendar (deactivate): no timer left, nothing read or put. */
function stCalReset() {
  for (const k of Object.keys(_stCalTimers)) { clearTimeout(_stCalTimers[k]); _stCalTimers[k] = 0; }
  _stCalRegistry = null;
  _stCalBusy = [];
  _stCalNames = new Map();
  _stCalChoices = null;
  _stCalReadKey = '';
  _stCalPutKey = '';
}

/**
 * Hear the calendar for this activation. Retries while the core command is
 * not there yet (an older host never has it: Study then has no calendar).
 */
function registerCalendar(context, attempt = 0, token = stActivation()) {
  const live = () => stIsCurrent(token);
  if (!live()) return;
  _api.commands.executeCommand('calendar.getRegistry')
    .then((registry) => {
      if (!live()) return;
      if (!registry || typeof registry.putEntries !== 'function' || typeof registry.registerOpener !== 'function') throw new Error('no registry');
      for (const d of stCalAttach(registry)) context.subscriptions.push(d);
    })
    .catch(() => {
      if (attempt < 5 && live()) stRetryLater(() => registerCalendar(context, attempt + 1, token), 2000, token);
    });
}
