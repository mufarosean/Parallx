// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 74: START — the Study bar over the material, the timer, a task finishing by itself
// ═══════════════════════════════════════════════════════════════════════════════
//
// Start on a task opens its material (61-home.js) and puts a Study bar over
// that editor (the core's api.editors.createEditorBar, which names no tool):
// Pause, the timer, the task, the page reached or the problems done, Stop and
// Done. One session at a time.
//
//   the timer   the core's clock (api.work.createClock): it counts while the
//               material is in front, the window shows, the bar is not paused
//               and he pressed a key, clicked, tapped or scrolled within the
//               idle time. A stretch that ends idle is taken back, and the bar
//               says so (api.work.createClockStatus). Another tab in front
//               stops it; nothing else does.
//   the page    the editor's position (OpenEditorDescriptor.position), which
//               any editor may report; one that reports none shows none.
//   the items   problems (or cards) worked on the task's papers since the
//               session began (past midnight too), as the tools report work
//               (api.work providers), less what was done that day before it
//               began; nothing is counted until that is known. Which tool did
//               it is never asked.
//   Done        ticks the task with the timer's minutes (stRecTaskTick: its
//               one row in the work log; the sources' rows of the same kind
//               of work, 32-work.js, take those minutes off their own, so
//               they are counted once), keeps the page reached on the file
//               read (the furthest), and the bar goes. Undo is on screen for
//               a moment.
//   again       Start on a reading opens at the page reached when it lies
//               within the task's pages, else at its first (stStartPage).
//   by itself   reaching the reading's last page, or the task's count of
//               problems, does what Done does, with the same Undo.
//   Stop        ends the session: nothing is ticked and the task stays on its
//               day (an unfinished task carries as the record carries it;
//               Study moves nothing). Closing the material's tab does the same.
//
// Everything here belongs to the activation: Study off, the session ends at
// once without writing, and its bar goes with Study's api.

/** The session running, or null. */
let _stBar = null;

/** The open editors as the api lists them now. */
function stBarEditors() {
  try { return Array.from((_api && _api.editors && _api.editors.openEditors) || []); } catch { return []; }
}

const stBarSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The editor Start opened, once it is open: the one showing the file when
 * the material is a file, else the editor in front once it is another than
 * the one in front before (a tool's work in its own tab). Null when none
 * came within a few seconds.
 */
async function stBarFindEditor(filePath, beforeId, token) {
  for (let i = 0; i < 50; i++) {
    if (!stIsCurrent(token)) return null;
    const list = stBarEditors();
    if (filePath) {
      const hit = list.find((e) => e && e.filePath && stWorkSamePath(filePath, e.filePath));
      if (hit) return hit;
    } else {
      const front = list.find((e) => e && e.isActive);
      if (front && front.id !== beforeId) return front;
    }
    await stBarSleep(100);
  }
  return null;
}

/** The file of a paper a task reads, and its path on disk: the guide of a Read task. */
async function stBarFileOf(task, plan) {
  if (task.kind !== 'read') return null;
  let paper = task.paperId ? await stRecPaper(task.paperId) : null;
  const named = stTodayTarget(task.title);
  if (!paper && named && named.unit && plan) paper = await stRecPaperByName(plan.subjectId, named.unit);
  if (!paper) return null;
  const file = (await stRecPaperFiles(paper.subjectId, paper.id)).find((f) => f.kind === (task.tag === 'source' ? 'source' : 'guide') && f.path);
  return file ? { id: file.id, abs: stSubjectFolderPath(file.path) } : null;
}

/** The tools' reports of work from the day `since` on, read now: [{ kind, entries }]; a tool that cannot say is left out. */
async function stBarReports(since) {
  const work = stWorkApi();
  if (!work) return [];
  let providers = [];
  try { providers = (work.providers() || []).filter((p) => p && typeof p.work === 'function'); } catch { providers = []; }
  const out = [];
  for (const p of providers) {
    try { out.push({ kind: String(p.kind || ''), entries: (await p.work(since)) || [] }); } catch { /* the tool's own */ }
  }
  return out;
}

/** Items worked on the session's papers from the day it began to today, as the tools report them now: a session past midnight still counts. */
async function stBarItemsNow(s) {
  const today = stPlanToday();
  const days = [];
  for (let d = s.day; d && d <= today && days.length < 7; d = stPlanAddDays(d, 1)) days.push(d);
  const reports = await stBarReports(s.day);
  const kind = ST_REC_KIND_WORDS[s.task.kind] || '';
  return days.reduce((n, d) => n + stBarItems(reports, s.units, d, kind), 0);
}

/** The session running now, or null. */
function stBarOver() {
  return _stBar && !_stBar.ended ? _stBar : null;
}

/**
 * Where the bar's own seconds are kept ('subjectId|paperId'), or '' when they
 * are not: a task of a paper whose work nothing else measures. A reading of a
 * paper's guide is counted by the reading clock, problems and cards by the
 * tools that hold them.
 */
function stBarBucket(task, file, subjectId) {
  return !file && !ST_BAR_ITEMS[task.kind] && Number(task.paperId) > 0 && Number(subjectId) > 0 ? `${Number(subjectId)}|${Number(task.paperId)}` : '';
}

/** The session's material is a paper's PDF, which the reading clock counts already. */
function stBarReadByClock(s) {
  return !!_stReadingEditorId && String(s.editorId) === _stReadingEditorId;
}

/** The descriptor of the session's editor now, or null when it is not open. */
function stBarEditorNow(s) {
  return stBarEditors().find((e) => e && e.id === s.editorId) || null;
}

/** Draw what changes on the bar: the timer, Pause or Resume, how far he is. */
function stBarDraw(s) {
  if (!s || s.ended) return;
  s.els.time.textContent = stBarTimerWords(s.seconds, s.task.minutesPlanned);
  s.els.time.setAttribute('aria-label', `Time counted: ${stBarClockWords(s.seconds)}${s.paused ? ', paused' : ''}`);
  const words = stBarProgressWords(s.task, { page: s.page, done: s.items === null ? null : Math.max(0, s.items - s.itemsBefore) });
  s.els.progress.textContent = words;
  s.els.progress.style.display = words ? '' : 'none';
  const hadFocus = document.activeElement === s.els.pause || document.activeElement === s.els.resume;
  s.els.pause.style.display = s.paused ? 'none' : '';
  s.els.resume.style.display = s.paused ? '' : 'none';
  s.els.paused.textContent = s.paused ? 'Paused' : '';
  if (hadFocus) (s.paused ? s.els.resume : s.els.pause).focus();
}

/** The part of a reading's time that must have gone by before its last page finishes it. */
const ST_BAR_READ_LEAST = 0.4;

/** The closing of the tab Done leaves behind, while it goes on. */
let _stBarClosing = null;

/** Start on a task: its material opens, with the Study bar over it. Resolves whether the material opened. */
async function stBarSession(taskId, token = stActivation()) {
  // The tab of the one just done is closing: the same file opened now would close with it.
  await _stBarClosing;
  const task = await stRecTask(taskId);
  if (!task || !stIsCurrent(token)) return false;
  // One session at a time: the one running stops where it is.
  await stBarEnd('stop');
  const plan = await stRecPlan(task.planId);
  // A quiz keeps its own time and ticks its task by itself: no bar over it.
  if (stIsQuizTask(task.kind) && plan && (await stTaskQuizOpen(task, plan))) { await stCloseDoneQuizzes(token); return true; }
  const file = await stBarFileOf(task, plan);
  const front = stBarEditors().find((e) => e && e.isActive);
  const there = new Set(stBarEditors().map((e) => e && e.id));
  const opened = await stHomeOpenTaskNow(task).catch(() => false);
  if (!opened || !stIsCurrent(token)) return opened;
  if (!_api.editors || typeof _api.editors.createEditorBar !== 'function' || !stWorkApi()) return opened;
  // The work is open whatever happens to the bar: a bar that cannot be placed is said in the log, not as "nothing to open".
  try {
    const editor = await stBarFindEditor(file ? file.abs : '', front ? front.id : '', token);
    if (!editor || !stIsCurrent(token)) return opened;
    const papers = plan ? await stRecPapers(plan.subjectId, { removed: true }) : [];
    if (_stBar || !stIsCurrent(token)) return opened; // another Start came in meanwhile: it has the bar
    stBarBegin(task, editor, { file, subjectId: plan ? plan.subjectId : 0, units: stHomeUnitsOf(task, papers).map((u) => ({ name: u.name, also: u.also })), own: !there.has(editor.id) }, token);
  } catch (err) {
    if (!stIsStopped(err)) console.warn('[Study] the Study bar could not be placed:', err && err.message);
  }
  return opened;
}

/** The tabs of tasks' quizzes that are finished, rated and ticked go as the next task begins: a day's work leaves no row of them behind. The one in front stays. */
async function stCloseDoneQuizzes(token = stActivation()) {
  const tabs = stBarEditors().map((e) => ({ e, id: Number((/:study:session-(\d+)$/.exec(String((e && e.id) || '')) || [])[1]) || 0 })).filter((x) => x.id && !x.e.isActive);
  if (!tabs.length) return;
  const ids = tabs.map((x) => x.id);
  const done = new Set((await db.all(`SELECT s.id FROM st_sessions s JOIN st_tasks t ON s.work_key = 'task:' || t.id WHERE s.id IN (${stPlaceholders(ids)}) AND s.finished_at > 0 AND t.done_at > 0 AND NOT EXISTS (SELECT 1 FROM st_session_items i WHERE i.session_id = s.id AND i.status = 'answered')`, ids)).map((r) => Number(r.id)));
  for (const { e, id } of tabs) if (done.has(id) && stIsCurrent(token)) await Promise.resolve(_api.editors.closeEditor(e.id)).catch(() => {});
}

/** Put the bar over `editor` and start the clock. */
function stBarBegin(task, editor, { file = null, units = [], subjectId = 0, own = false } = {}, token = stActivation()) {
  const bar = _api.editors.createEditorBar(editor.id, { label: `Study session: ${task.title}` });
  if (!bar) return null;
  const ui = _api.ui;
  const el = bar.element;
  el.classList.add('st-start');
  const s = {
    // `own`: Start opened this tab, so Done closes it.
    own, token, task, file, units, editorId: editor.id, bar, clock: null, status: null, subs: [],
    // itemsBefore: what was done on the day it began before it began, null until read (nothing is counted before then).
    day: stPlanToday(), seconds: 0, paused: false, ended: false, page: 0, seenBefore: false, items: null, itemsBefore: null, countLater: false, reachedAt: 0, keptPage: 0, keepTimer: 0, countTimer: 0,
    els: {},
  };
  s.els.pause = ui.createButton(el, { id: 'study.start.pause', label: 'Pause', icon: 'pause', size: 'sm', kind: 'ghost', title: 'Pause the timer. Resume carries on.', command: 'study.start.pause' });
  s.els.resume = ui.createButton(el, { id: 'study.start.resume', label: 'Resume', icon: 'play', size: 'sm', kind: 'ghost', title: 'Carry on counting.', command: 'study.start.resume' });
  s.els.time = ui.createBlock(el, 'span', { className: 'st-start__time', attrs: { role: 'timer' } });
  s.els.paused = ui.createBlock(el, 'span', { className: 'st-start__paused' });
  s.els.title = ui.createBlock(el, 'span', { className: 'st-start__task', text: task.title });
  s.els.progress = ui.createBlock(el, 'span', { className: 'st-start__progress', attrs: { 'aria-live': 'polite' } });
  s.els.idle = ui.createBlock(el, 'span', { className: 'st-start__idle' });
  ui.createBlock(el, 'span', { className: 'st-start__gap', attrs: { 'aria-hidden': 'true' } });
  s.els.stop = ui.createButton(el, { id: 'study.start.stop', label: 'Stop', icon: 'square', size: 'sm', title: 'End the session here. The task stays on its day.', command: 'study.start.stop' });
  s.els.done = ui.createButton(el, { id: 'study.start.done', label: 'Done', icon: 'check', size: 'sm', kind: 'primary', title: 'Tick the task with the time counted.', command: 'study.start.done' });
  _stBar = s;
  const keep = stBarBucket(task, file, subjectId);
  // The reading clock follows the session: this task's paper, and not while paused.
  stReadingBarChanged(token);

  s.clock = _api.work.createClock({
    showing: () => {
      if (s.ended || s.paused || !stWindowShown()) return false;
      const d = stBarEditorNow(s);
      return !!d && d.isShowing === true;
    },
    onCount: (seconds) => { s.seconds = Math.max(0, s.seconds + seconds); stBarDraw(s); },
    // Stop keeps the time too: the bar's seconds are the paper's work of the task's kind when nothing else measures it.
    bucket: () => (keep && !stBarReadByClock(s) ? keep : ''),
    ...(task.kind === 'read' ? { idleMinutes: stReadingIdle } : {}),
    credit: (credits) => { if (keep && stIsCurrent(token)) stWorkKeep(ST_REC_KIND_WORDS[task.kind] || 'Tasks', credits, token); },
  });
  if (typeof _api.work.createClockStatus === 'function') s.status = _api.work.createClockStatus(s.els.idle, s.clock);

  // The page in front, as the editor reports it; the bar goes when the editor closes.
  s.subs.push(_api.editors.onDidChangeOpenEditors(() => stBarHearEditor(s)));
  s.subs.push(bar.onDidClose(() => { void stBarEnd('closed', s); }));
  // Work in items: what was done today before the session is not this session's.
  if (ST_BAR_ITEMS[task.kind]) {
    const work = stWorkApi();
    const hear = () => {
      let listed = [];
      try { listed = (work.providers() || []).filter((p) => p && typeof p.onDidChange === 'function'); } catch { listed = []; }
      for (const sub of s.providerSubs || []) { try { sub.dispose(); } catch { /* the tool's own */ } }
      s.providerSubs = [];
      for (const p of listed) { try { s.providerSubs.push(p.onDidChange(() => stBarCountSoon(s))); } catch { /* the tool's own */ } }
    };
    s.providerSubs = [];
    hear();
    s.subs.push(work.onDidChangeProviders(() => { hear(); stBarCountSoon(s); }));
    s.subs.push({ dispose: () => { for (const sub of s.providerSubs || []) { try { sub.dispose(); } catch { /* the tool's own */ } } s.providerSubs = []; } });
    void stBarItemsNow(s).then((n) => {
      if (s.ended || !stIsCurrent(token)) return;
      s.itemsBefore = n;
      s.items = n;
      stBarDraw(s);
      // The tools spoke while the baseline was read: count again now that it is known.
      if (s.countLater) stBarCountSoon(s);
    }).catch(() => { /* the tools' own: nothing is counted */ });
  }
  stBarHearEditor(s);
  stBarDraw(s);
  return s;
}

/** The editors changed: the page in front moves the bar's page, and the last page finishes a reading. */
function stBarHearEditor(s) {
  if (!s || s.ended) return;
  const d = stBarEditorNow(s);
  if (!d) return; // closed: the bar's onDidClose ends the session
  const pos = d.position;
  const page = pos && Number(pos.page) > 0 ? Math.floor(Number(pos.page)) : 0;
  if (!page || page === s.page) return;
  s.page = page;
  stBarDraw(s);
  // Leafing to the end to see how long it is reads nothing: the time of it must be there too.
  if (stBarReached(s.task, s.seenBefore, page) && s.seconds >= (Number(s.task.minutesPlanned) || 0) * 60 * ST_BAR_READ_LEAST) { void stBarEnd('done', s, { byItself: true }); return; }
  if (stBarSeenBefore(s.task, page)) s.seenBefore = true;
  // The page reached is kept as he goes, a few seconds after he stops turning.
  clearTimeout(s.keepTimer);
  s.keepTimer = setTimeout(() => { void stBarKeepPage(s); }, 3000);
}

/** The tools said their work changed: count the items again, shortly. */
function stBarCountSoon(s) {
  if (!s || s.ended) return;
  // Before what was done before the session is known, nothing is this session's yet.
  if (s.itemsBefore === null) { s.countLater = true; return; }
  clearTimeout(s.countTimer);
  s.countTimer = setTimeout(async () => {
    if (s.ended) return;
    const n = await stBarItemsNow(s).catch(() => null);
    if (n === null || s.ended || !stIsCurrent(s.token)) return;
    s.items = n;
    stBarDraw(s);
    if (stBarCounted(s.task, s.items - s.itemsBefore)) void stBarEnd('done', s, { byItself: true });
  }, 250);
}

/** Keep the page in front as the page reached of the file he reads. */
async function stBarKeepPage(s) {
  if (!s.file || !s.page || s.page === s.keptPage || !stIsCurrent(s.token)) return;
  s.keptPage = s.page;
  await stRecFileReached(s.file.id, s.page).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the page reached was not kept:', err && err.message); });
}

/**
 * End the session (`s`, the one running when none is named): 'done' ticks
 * the task with the timer's minutes and offers Undo; 'stop' and 'closed'
 * tick nothing. The page reached is kept, the clock stops, the bar goes.
 * Resolves the task as it is after.
 */
async function stBarEnd(how, s = _stBar, { byItself = false } = {}) {
  if (!s || s.ended) return null;
  s.ended = true;
  // Its question goes with it: a dialog about a reading that is over would take the next press.
  if (s.asking && _stAnswer) _stAnswer('');
  if (_stBar === s) _stBar = null;
  clearTimeout(s.keepTimer);
  clearTimeout(s.countTimer);
  // The clock's last look first, so the minutes are what the bar showed.
  try { s.clock.flush(); } catch { /* gone with the host */ }
  const minutes = s.seconds / 60;
  stBarDispose(s);
  if (!stIsCurrent(s.token)) return null;
  stReadingBarChanged(s.token);
  await stBarKeepPage(s);
  if (how !== 'done') return stRecTask(s.task.id);
  const was = await stRecTask(s.task.id);
  if (!was) return null;
  if (was.doneAt) return was;
  // Undo is on screen by the time the tick is in the record: it waits for the tick, then takes it back.
  const ticking = stRecTaskTick(was.id, { minutes });
  const words = `${was.title}: done, ${stWorkTimeWords(minutes)}`;
  stSay(words);
  _api.ui.showUndoToast({ message: byItself ? `${words}. Ticked when you reached the end.` : `${words}.`, undo: async () => { const t = await ticking; if (t) await stRecTaskUntick(t.id); if (s.part) await stRecReadJoin(s.part); stSay(`${was.title} not ticked.`); } });
  const now = await ticking;
  return now;
}

/** The session's clock, bar and listeners go (Study off, or the session ended). Writes nothing. */
function stBarDispose(s) {
  if (!s) return;
  s.ended = true;
  for (const d of [s.status, s.clock, ...s.subs, s.bar]) { try { if (d) d.dispose(); } catch { /* gone with the host */ } }
  s.subs = [];
}

/** Study off: the session ends where it is, writing nothing. */
function stBarReset() {
  const s = _stBar;
  _stBar = null;
  if (s) { clearTimeout(s.keepTimer); clearTimeout(s.countTimer); stBarDispose(s); }
}

/** Pause or carry on counting. */
function stBarPause(paused) {
  const s = _stBar;
  if (!s) return false;
  if (s.paused === paused) return true;
  try { s.clock.flush(); } catch { /* gone with the host */ }
  // What was read up to here is kept before the reading clock stops or goes on with the bar.
  try { if (_stReadingClock) _stReadingClock.flush(); } catch { /* gone with the host */ }
  s.paused = paused;
  stBarDraw(s);
  stSay(paused ? 'Timer paused.' : 'Timer counting again.');
  return true;
}

/** The bar's Done: ticks the task and goes back to Home; short of the last page it asks what of the pages left. */
async function stBarDone() {
  const s = _stBar;
  const planId = s ? s.task.planId : 0;
  // Done short of the last page: the pages not reached would be gone from the plan without a word. Asked once.
  if (s) stBarHearEditor(s); // the page as it is now; being at the end, that alone finishes it
  if (s && !s.ended && s.task.kind === 'read' && s.page >= s.task.from && s.task.from > 0 && s.task.to - s.page >= 2) {
    const at = s.page; s.asking = true;
    const how = await stAskTwo({
      id: 'study.start.short', title: `Read up to page ${at}?`, description: `You are on page ${at} of ${s.task.from} to ${s.task.to}. The rest can stay to read.`,
      main: { id: 'part', label: 'Keep the Rest', icon: 'bookmark' }, other: { id: 'all', label: 'All Read', icon: 'check' },
    });
    s.asking = false;
    if (!how && !s.ended) return false;
    if (how === 'part' && !s.ended) s.part = await stRecReadPart(s.task.id, at);
  }
  const done = !!(s && s.ended) || !!(await stBarEnd('done'));
  if (!done) return false;
  await stOpenHome(planId);
  // The file Start opened is done with; one he had open already stays.
  if (s && s.own && stBarEditors().some((e) => e && e.id === s.editorId && !e.isActive)) { _stBarClosing = Promise.resolve(_api.editors.closeEditor(s.editorId)).catch(() => {}); await _stBarClosing; }
  return true;
}

function registerStart(context, token = stActivation()) {
  for (const [name, handler] of [
    ['study.start.pause', () => stBarPause(true)],
    ['study.start.resume', () => stBarPause(false)],
    ['study.start.stop', async () => {
      const s = _stBar; const at = s ? { page: s.page, minutes: s.seconds / 60 } : null;
      const ok = !!(await stBarEnd('stop'));
      if (ok && at) void _api.window.showInformationMessage(`Stopped${at.page ? ` at page ${at.page}` : ''}. ${stHoursFigure(at.minutes)} kept; Start goes on from here.`);
      if (ok) await stOpenHome(s.task.planId);
      return ok;
    }],
    // Done brings him back to the day's list, where the next task is.
    ['study.start.done', () => stBarDone()],
  ]) context.subscriptions.push(_api.commands.registerCommand(name, handler));
  // Study off: the session goes with it.
  stOwn(context, token, { dispose: () => stBarReset() });
}
