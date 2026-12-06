// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 61a: WHAT HOME AND PLAN SHARE — a page of the record, its header and
// Study's views as a set
// ═══════════════════════════════════════════════════════════════════════════════
//
// Home (61-home.js) and Plan (66-plan.js) are two views of one plan, drawn
// the same way: a page whose parts are drawn only when what they show
// changed, a live region that stands before any words are said into it, the
// one header (the subject, the exam, the week of how many, the days to go,
// the hours this week) with the views as a set beside it (the one shown
// marked as current; the arrow keys walk them), and the same words for a
// page with no plan yet or a day with nothing on it.

/** Study's views as a set, in their order. A view is one line here. */
const ST_VIEWS = [
  { view: 'home', label: 'Home', icon: 'house', command: 'study.openHome', args: (planId) => [planId] },
  { view: 'plan', label: 'Plan', icon: 'calendar-days', command: 'study.openPlan', args: (planId) => [{ planId }] },
  { view: 'papers', label: 'Papers', icon: 'files', command: 'study.openPapers', args: (planId, subjectId) => [subjectId ? { subjectId } : {}] },
];

/** The pages of Study on screen that can say something: { pane, say }. */
const _stSayers = new Set();

/** Say words to a screen reader on the Study page in front (the one with the focus, else the last on screen, else the last made); false when none is. */
function stSay(words) {
  const live = [..._stSayers].filter((s) => s.pane.isConnected);
  const at = live.find((s) => s.pane.contains(document.activeElement)) || live.filter((s) => s.pane.getClientRects().length > 0).pop() || live.pop() || null;
  if (!at) return false;
  at.say(words);
  return true;
}

/**
 * The parts a page of the record is drawn with, made in `inner` (the page's
 * column; `pane` its root). Returns { ui, block, part, keys, say, run,
 * paperName }: `part(name, key, draw)` draws only when `key` changed (the
 * focus and the scroll stay), `say(words)` speaks into the page's live
 * region (made here, so it stands before anything is said), `paperName(id)`
 * reads `data().papers`.
 */
function stPageParts(ctx, pane, inner, data) {
  const ui = _api.ui;
  const block = (parent, className, more = {}) => ui.createBlock(parent, more.tag || 'div', { className, ...(more.text !== undefined ? { text: more.text } : {}), ...(more.attrs ? { attrs: more.attrs } : {}) });
  const keys = new Map();
  const part = (name, key, draw) => { const k = JSON.stringify(key); if (keys.get(name) === k) return; keys.set(name, k); draw(); };
  const said = block(inner, 'st-sr', { attrs: { role: 'status', 'aria-live': 'polite' } });
  let timer = 0;
  // Emptied, then filled a beat later: the same words said twice are heard twice.
  const say = (words) => { clearTimeout(timer); said.textContent = ''; timer = setTimeout(() => { said.textContent = String(words || ''); }, 30); };
  const run = (command, ...args) => void _api.commands.executeCommand(command, ...args);
  const paperName = (id) => { const d = data(); const p = d && d.papers ? d.papers.find((x) => x.id === Number(id)) : null; return p ? p.name : ''; };
  const sayer = { pane, say };
  _stSayers.add(sayer);
  ctx.add({ dispose: () => { clearTimeout(timer); _stSayers.delete(sayer); } });
  return { ui, block, part, keys, say, run, paperName };
}

/** Study's views as a set, the one shown marked as current (aria-current="page"); Left and Right walk them. */
function stViewNav(host, p, view, planId, subjectId = 0) {
  const nav = p.block(host, 'st-views', { attrs: { role: 'navigation', 'aria-label': 'Study views' } });
  const buttons = ST_VIEWS.map((v) => {
    const on = v.view === view;
    const b = p.ui.createButton(nav, { id: `study.view.${v.view}`, label: v.label, icon: v.icon, kind: on ? 'secondary' : 'ghost', size: 'sm', title: on ? `${v.label}, shown now.` : `Show ${v.label}.`, command: v.command, args: v.args(planId, subjectId) });
    b.classList.add('st-views__item');
    if (on) b.setAttribute('aria-current', 'page');
    return b;
  });
  nav.addEventListener('keydown', (e) => {
    const i = buttons.indexOf(document.activeElement);
    if (i < 0 || e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    e.preventDefault();
    buttons[(i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length].focus();
  });
  return nav;
}

/**
 * The one header of Home and Plan, drawn again in `head`: the subject, the
 * plan and its exam, the week of how many and its phase, the days to go,
 * the hours done this week of planned, and the views. `o`: { view, plan,
 * subject, hoursWeek, today, secondary, more, title }; with no plan, only the
 * views under `title` (Study's name when none is given).
 */
function stStudyHead(head, p, o) {
  stHeadRedraw(head, () => {
    // The title block holds the title and the line under it, never cut; the figures, the views and the actions (Replan…, ⋯)
    // are one group beside it that goes under it as a whole in a narrow pane.
    const header = (opts) => {
      const h = p.ui.createPageHeader(head, { ...opts, front: true });
      const side = p.block(head, 'st-home__side');
      return { side, actions: h.querySelector('.px-page-header__actions') };
    };
    if (!o.plan) {
      const { side, actions } = header({ title: o.title || 'Study', more: o.more || [] });
      stViewNav(side, p, o.view, 0, o.subject ? o.subject.id : 0);
      if (actions) side.appendChild(actions);
      return;
    }
    const line = stHomeExamLine(o.plan, o.today, o.hoursWeek);
    const { side, actions } = header({ title: o.subject.name, subtitle: `Exam on ${line.date}`, secondary: o.secondary || [], more: o.more || [] });
    const stats = p.block(side, 'st-home__stats');
    const stat = (figure, label) => { const s = p.block(stats, 'st-home__stat'); p.block(s, 'st-home__statn', { text: figure }); p.block(s, 'st-home__statw', { text: label }); };
    if (line.over) stat('Exam day', 'has come');
    else {
      if (line.before) stat(`${line.week.of} ${line.week.of === 1 ? 'week' : 'weeks'}`, `from ${stHomeDate(o.plan.start)}`);
      else stat(`Week ${line.week.n} of ${line.week.of}`, line.phase || 'no phase');
      stat(String(line.daysToGo), line.daysToGo === 1 ? 'day to go' : 'days to go');
    }
    stat(stHomeWeekHours(o.hoursWeek), 'this week');
    stViewNav(side, p, o.view, o.plan.id, o.subject ? o.subject.id : 0);
    if (actions) side.appendChild(actions);
  });
}

/** A page with no plan to show: the words for it, and the one way on (New Subject…, New Plan…). `prefix` names its buttons ('study.home', 'study.plan'). */
function stPageEmpty(empty, p, state, prefix) {
  empty.replaceChildren();
  const words = state === 'noSubject' ? 'No subject yet. A subject holds an exam\'s papers and your work on them.'
    : state === 'waiting' ? 'Reading the plan…'
    : state === 'partial' ? 'The plan is not on Home yet.'
    : 'No plan yet. A plan gives each day its hours and its tasks, from the day you start to the exam.';
  p.block(empty, 'st-home__emptywords', { text: words, attrs: { role: 'status' } });
  if (state === 'noSubject') p.ui.createButton(empty, { id: `${prefix}.newSubject`, label: 'New Subject…', icon: 'plus', title: 'A subject: its papers, their files and your notes.', command: 'study.newSubject' });
  else if (state === 'noPlan') p.ui.createButton(empty, { id: `${prefix}.newPlan`, label: 'New Plan…', icon: 'calendar-plus', title: 'A plan: the exam\'s date, when you start, the hours of your week and your time off.', command: 'study.newPlan' });
}

/** What a day with nothing to do says under its name ('' when it has tasks). */
function stHomeNoneWords(eff, tasks, plan) {
  if ((tasks || []).length) return '';
  if (plan && eff.date === plan.exam) return 'The exam. Nothing else is planned.';
  if (!eff.inPlan) return 'Not a day of the plan. Nothing is planned.';
  if (eff.off) return eff.breakName ? `A day off: ${eff.breakName}. Nothing is planned.` : 'A day off. Nothing is planned.';
  return 'No tasks on this day yet.';
}
