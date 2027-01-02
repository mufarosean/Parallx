// page.js — the Habits page: the balance, the period and the switch above,
// and one of four views below. Day: a tile a habit. Week: a
// square a day. Month: the colors done each day. Year: a wall a habit.
//
// The Day view is changed in place, so a tile's color floods it; the other
// views are drawn again. The keys stay on the control they were on.

import { VIEWS, dayOf, hasLater, isDay, isoOf, longDay, monthSpan, moveBy, partsOf, periodName, say, weekDays, weekOf, yearSpan } from './model.js';
import { burst, cheerGoal, colorOf, flyTo, icon, nameButton, paint, tickButton, topRow, withMenu } from './parts.js';
import { askNumber } from './goal-form.js';

let count = 0;
export const pageNumber = () => ++count;
/** The pages on screen by number: the header's buttons run `habits.page` with theirs. */
export const pages = new Map();

/** `deps`: { store, opener, settings (), today (), edit (habit), remove (habit), failed (error) }. `host`: the place's. */
export function createPage(api, container, host, deps) {
  const { store, opener, settings } = deps;
  const make = (parent, tag, className, text) => api.ui.createBlock(parent, tag, { className, text });
  const me = pageNumber();
  let view = 'day', chosen = null, built = '', off = null; // chosen: the day shown, null for today
  let page, body, top, when, next, now, views;
  // Today as the page shows it: it turns when the page is drawn for the new day, never under a press.
  let day = deps.today();
  const today = () => day;
  const at = () => Math.min(chosen ?? day, day);
  const location = () => ({ place: 'habits', params: { ...(view === 'day' ? {} : { view }), ...(at() === today() ? {} : { date: isoOf(at()) }) } });

  // Another view of a period that holds today opens on today: Year, then Day, is today and not the day last looked at.
  function header() {
    const bar = make(page, 'div', 'hb-bar');
    top = topRow(api, bar, host, 'habits', (host) => api.ui.createButton(host, { id: 'habits.addHabit', label: 'Add Habit…', icon: 'plus', command: 'habits.addHabit' }));
    const row = make(bar, 'div', 'hb-row hb-row-when');
    api.ui.createIconButton(row, { id: 'habits.earlier', icon: 'chevron-left', title: 'Earlier', command: 'habits.page', args: [me, 'earlier'] });
    when = api.ui.createBlock(row, 'div', { className: 'hb-when px-page-header__title', attrs: { role: 'heading', 'aria-level': '1', tabindex: '-1' } });
    next = api.ui.createIconButton(row, { id: 'habits.later', icon: 'chevron-right', title: 'Later', command: 'habits.page', args: [me, 'later'] });
    now = api.ui.createButton(row, { id: 'habits.today', label: 'Today', icon: 'calendar-check', command: 'habits.page', args: [me, 'today'] });
    make(row, 'span', 'hb-space');
    views = api.ui.createSegmented(row, { id: 'habits.view', ariaLabel: 'View', items: VIEWS, value: view, onChange: (to) => { if (!hasLater(view, at(), today(), settings().start)) chosen = null; view = to; moved(); } });
  }

  // ── The views ────────────────────────────────────────────────────────────

  /** A habit's tick for a day. The Day view's tiles stay while the day moves and the habit is edited, so both are read when pressed. */
  function tick(parent, { id: habitId, ...habit }, className, id, dayNow, label) {
    const now = () => store.habits.find((h) => h.id === habitId);
    const btn = paint(tickButton(api, parent, { id, label, className, on: habit.days.has(dayNow()), onPress: () => void press(now(), dayNow(), btn) }), habit);
    withMenu(api, btn, { id: habitId }, deps, () => {
      const words = dayNow() <= today() && opener.label(now(), dayNow(), today());
      return words ? [{ label: words, icon: 'external-link', onSelect: () => void opener.open(now(), dayNow()).catch(deps.failed) }] : [];
    });
    return btn;
  }

  /** The goal a habit keeps up to date. */
  const goalOf = (habit) => store.goals.find((g) => g.id === habit.goal?.id);

  const draws = {
    day() {
      const n = store.habits.length, across = n < 4 ? n : n === 4 ? 2 : n < 10 ? 3 : 4;
      const grid = make(body, 'div', 'hb-tiles');
      grid.style.setProperty('--hb-across', across);
      grid.style.setProperty('--hb-down', Math.ceil(n / across));
      for (const habit of store.habits) {
        const btn = tick(grid, habit, 'hb-tile', `habits.tile.${habit.id}`, at, habit.name);
        btn.dataset.habit = habit.id;
        // The color floods from where it is pressed; from the middle by a key.
        btn.addEventListener('pointerdown', (e) => { const r = btn.getBoundingClientRect(); btn.style.setProperty('--hb-x', `${e.clientX - r.x}px`); btn.style.setProperty('--hb-y', `${e.clientY - r.y}px`); });
        btn.addEventListener('keydown', () => { btn.style.removeProperty('--hb-x'); btn.style.removeProperty('--hb-y'); });
        const head = make(btn, 'span', 'hb-tile-top');
        icon(api, head, habit.icon, 38);
        make(head, 'span', 'hb-tile-xp', `+${habit.xp} XP`);
        const foot = make(btn, 'span', 'hb-tile-foot');
        make(foot, 'span', 'hb-tile-name', habit.name);
        const goal = goalOf(habit);
        if (goal) { const line = make(foot, 'span', 'hb-tile-goal'); icon(api, line, 'target', 14); make(line, 'span', '', goal.name); }
        const week = make(foot, 'span', 'hb-tile-week');
        for (let k = 0; k < 7; k++) make(week, 'span');
      }
    },
    week() {
      const grid = make(body, 'div', 'hb-week'), days = weekDays(at(), settings().start);
      make(grid, 'span');
      for (const n of days) make(make(grid, 'div', `hb-head${n === today() ? ' is-today' : ''}`, say(n, { weekday: 'short' })), 'strong', '', String(partsOf(n).day));
      for (const habit of store.habits) {
        withMenu(api, nameButton(api, grid, habit, 'habits.name', deps), habit, deps);
        for (const n of days) {
          const square = tick(grid, habit, 'hb-square', `habits.square.${habit.id}.${isoOf(n)}`, () => n, `${habit.name}, ${longDay(n)}`);
          square.disabled = n > today();
          icon(api, square, 'check', 22);
        }
      }
    },
    month() {
      const grid = make(body, 'div', 'hb-month'), { start } = settings(), [first, last] = monthSpan(at());
      for (const n of weekDays(at(), start)) make(grid, 'div', 'hb-head', say(n, { weekday: 'short' }));
      for (let n = weekOf(first, start); n <= last; n++) {
        if (n < first) { make(grid, 'span'); continue; }
        const done = store.habits.filter((h) => h.days.has(n)), label = `${longDay(n)}: ${done.map((h) => h.name).join(', ') || 'nothing done'}`;
        const btn = api.ui.createRecord(grid, { id: `habits.date.${isoOf(n)}`, label, className: `hb-date${n === today() ? ' is-today' : ''}`, onOpen: () => host.go({ place: 'habits', params: n === today() ? {} : { date: isoOf(n) } }) });
        btn.setAttribute('aria-label', label);
        btn.disabled = n > today();
        make(btn, 'span', '', String(partsOf(n).day));
        const dots = make(btn, 'span', 'hb-dots');
        for (const h of done) paint(make(dots, 'span'), h);
      }
    },
    year() {
      const grid = make(body, 'div', 'hb-year'), [first, last] = yearSpan(at()), from = weekOf(first, settings().start);
      for (const habit of store.habits) {
        const card = paint(make(grid, 'div', 'hb-card'), habit), head = make(card, 'div', 'hb-card-head');
        withMenu(api, card, habit, deps);
        nameButton(api, head, habit, 'habits.name', deps);
        const wall = make(card, 'div', 'hb-wall');
        let done = 0;
        for (let n = from; n <= last; n++) { const on = n >= first && habit.days.has(n); done += on; make(wall, 'span', n < first ? 'is-out' : on ? 'is-done' : ''); }
        make(head, 'span', '', String(done));
        wall.setAttribute('role', 'img');
        wall.setAttribute('aria-label', `${habit.name}: ${done} ${done === 1 ? 'day' : 'days'} in ${partsOf(first).year}`);
      }
    },
  };

  /** Words and marks that change without a drawing: the balance, the period, and the Day view's tiles. */
  function sync() {
    const { rate, start } = settings(), n = at(), later = hasLater(view, n, today(), start);
    top.sync(store.balance, rate);
    when.textContent = periodName(view, n, start);
    next.disabled = !later; now.disabled = !later;
    views.value = view;
    if (view !== 'day' || !store.habits.length) return;
    const days = weekDays(n, start);
    for (const btn of body.querySelectorAll('.hb-tile')) {
      const habit = store.habits.find((h) => h.id === Number(btn.dataset.habit));
      btn.setAttribute('aria-pressed', String(habit.days.has(n)));
      btn.querySelectorAll('.hb-tile-week > span').forEach((bar, k) => { bar.className = `${habit.days.has(days[k]) ? 'is-done' : ''}${days[k] === n ? ' is-shown' : ''}`.trim(); });
    }
  }

  function draw() {
    if (!store.ready) return;
    const shape = JSON.stringify([view, store.habits.map((h) => [h.id, h.name, h.icon, h.color, h.xp, goalOf(h)?.name])]);
    if (view === 'day' && built === shape) return sync();
    const held = container.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : null, sameView = built.startsWith(`["${view}"`), scroll = sameView && body ? body.scrollTop : 0;
    built = shape;
    page?.remove();
    page = make(container, 'div', 'hb-page');
    header();
    body = make(page, 'div', 'hb-body');
    if (store.habits.length) draws[view]();
    else api.ui.createEmptyState(body, { icon: 'check-check', headline: 'No habits yet.', hint: 'Add one, and tick it off each day you do it.', action: { label: 'Add Habit…', icon: 'plus', command: 'habits.addHabit' } });
    sync();
    body.scrollTop = scroll;
    if (held) (page.querySelector(`[data-px-id="${CSS.escape(held)}"]:not(:disabled)`) ?? when).focus({ preventScroll: true });
  }

  function moved() { host.replace(location()); draw(); }

  /** A press on a tile or a square. */
  async function press(habit, n, btn) {
    const id = btn.getAttribute('data-px-id');
    try {
      if (!habit) return;
      const on = !habit.days.has(n);
      if (on && opener.ticksItself(habit)) return void await opener.open(habit, n);
      const goal = goalOf(habit);
      let value;
      if (on && goal && habit.goal.each === 'ask') { value = await askNumber(api, goal, habit.name); if (value === null) return; }
      const { bonus, goal: moved } = await store.setTick(habit.id, n, on, value);
      if (on && habit.opens) void opener.open(habit, n).catch(deps.failed);
      if (on) cheer(id, habit, bonus, goal, moved);
    } catch (err) { deps.failed(err); }
  }

  function cheer(id, habit, bonus, goal = null, moved = null) {
    const btn = page.querySelector(`[data-px-id="${CSS.escape(id)}"]`);
    if (!btn) return;
    const color = `rgb(${colorOf(habit)})`;
    burst(api, page, btn, color, bonus > 0 ? 90 : 16);
    flyTo(api, page, btn, top.money, `+${habit.xp} XP`);
    if (goal && moved) cheerGoal(api, page, btn, top.money, goal, moved, 600);
    if (bonus > 0) flyTo(api, page, btn, top.money, `Full day +${bonus} XP`, moved?.xp > 0 ? 1200 : 600);
    btn.classList.remove('is-done-now'); void btn.offsetWidth; btn.classList.add('is-done-now');
  }

  pages.set(me, {
    earlier() { chosen = moveBy(view, at(), -1); moved(); },
    later() { const to = moveBy(view, at(), 1); chosen = to >= today() ? null : to; moved(); },
    today() { chosen = null; moved(); },
    tickedItself: (ticked) => { waiting = ticked; },
    redraw() { built = ''; draw(); },
  });
  // The day turns when the person comes to the page, or moves over it, a minute apart at most: not on a press, whose button it would take away.
  let waiting = null, looked = 0;
  const turn = () => {
    if (Date.now() - looked < 60_000) return;
    looked = Date.now();
    if (deps.today() !== day) { day = deps.today(); built = ''; draw(); }
  };
  // A journal that ticked itself meanwhile is cheered once he is back.
  const back = () => {
    if (!waiting) return;
    const { habit, n, bonus, goal } = waiting;
    waiting = null;
    cheer(view === 'day' && n === at() ? `habits.tile.${habit.id}` : `habits.square.${habit.id}.${isoOf(n)}`, habit, bonus, goalOf(habit), goal);
  };
  const heard = [[container, 'pointerenter', back], [container, 'focusin', back], [container, 'pointermove', turn], [window, 'focus', turn]];
  for (const [on, type, run] of heard) on.addEventListener(type, run);

  return {
    show({ params = {} } = {}) {
      off ??= store.onChange(draw);
      day = deps.today();
      view = VIEWS.some((v) => v.value === params.view) ? params.view : 'day';
      chosen = isDay(params.date) && dayOf(params.date) < today() ? dayOf(params.date) : null;
      built = '';
      draw();
    },
    dispose() {
      off?.dispose();
      for (const [on, type, run] of heard) on.removeEventListener(type, run);
      page?.remove(); pages.delete(me);
    },
  };
}
