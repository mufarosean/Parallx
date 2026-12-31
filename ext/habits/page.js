// page.js — the Habits page: the balance, the period and the switch above,
// and one of four views below. Day: rings on a sky that brightens. Week: a
// square a day. Month: the colors done each day. Year: a wall a habit.
//
// The Day view is changed in place, so its rings and its sun glide; the other
// views are drawn again. The keys stay on the control they were on.

import { VIEWS, dayOf, doneInWeek, doneShare, hasLater, isDay, isoOf, longDay, monthSpan, moveBy, partsOf, periodName, say, weekDays, weekOf, worth, yearSpan } from './model.js';
import { burst, colorOf, flyTo, icon, nameButton, paint, tickButton, withMenu } from './parts.js';

const RADIUS = 47.5, ROUND = 2 * Math.PI * RADIUS;
let count = 0;
/** The pages on screen by number: the header's buttons run `habits.page` with theirs. */
export const pages = new Map();

/** `deps`: { store, opener, settings (), today (), edit (habit), remove (habit), failed (error) }. `host`: the place's. */
export function createPage(api, container, host, deps) {
  const { store, opener, settings } = deps;
  const make = (parent, tag, className, text) => api.ui.createBlock(parent, tag, { className, text });
  const me = ++count;
  let view = 'day', chosen = null, built = '', off = null; // chosen: the day shown, null for today
  let page, body, money, when, cash, next, now, views, dusk, daylight, sun;
  // Today as the page shows it: it turns when the page is drawn for the new day, never under a press.
  let day = deps.today();
  const today = () => day;
  const at = () => Math.min(chosen ?? day, day);
  const location = () => ({ place: 'habits', params: { ...(view === 'day' ? {} : { view }), ...(at() === today() ? {} : { date: isoOf(at()) }) } });

  // Another view of a period that holds today opens on today: Year, then Day, is today and not the day last looked at.
  function header() {
    const bar = make(page, 'div', 'hb-bar'), top = make(bar, 'div', 'hb-row'), row = make(bar, 'div', 'hb-row hb-row-when');
    money = make(top, 'div', 'hb-money');
    money.setAttribute('role', 'status');
    cash = api.ui.createButton(top, { id: 'habits.cashOut', label: 'Cash Out…', icon: 'coins', command: 'habits.cashOut' });
    make(top, 'span', 'hb-space');
    api.ui.createButton(top, { id: 'habits.addHabit', label: 'Add Habit…', icon: 'plus', command: 'habits.addHabit' });
    api.ui.createIconButton(top, { id: 'habits.settings', icon: 'settings', title: 'Settings', command: 'habits.settings' });
    api.ui.createIconButton(row, { id: 'habits.earlier', icon: 'chevron-left', title: 'Earlier', command: 'habits.page', args: [me, 'earlier'] });
    when = api.ui.createBlock(row, 'div', { className: 'hb-when px-page-header__title', attrs: { role: 'heading', 'aria-level': '1', tabindex: '-1' } });
    next = api.ui.createIconButton(row, { id: 'habits.later', icon: 'chevron-right', title: 'Later', command: 'habits.page', args: [me, 'later'] });
    now = api.ui.createButton(row, { id: 'habits.today', label: 'Today', icon: 'calendar-check', command: 'habits.page', args: [me, 'today'] });
    make(row, 'span', 'hb-space');
    views = api.ui.createSegmented(row, { id: 'habits.view', ariaLabel: 'View', items: VIEWS, value: view, onChange: (to) => { if (!hasLater(view, at(), today(), settings().start)) chosen = null; view = to; moved(); } });
  }

  function sky() {
    const s = make(page, 'div', 'hb-sky');
    s.setAttribute('aria-hidden', 'true');
    make(s, 'div', 'hb-sky-layer hb-sky-night');
    dusk = make(s, 'div', 'hb-sky-layer hb-sky-dusk');
    daylight = make(s, 'div', 'hb-sky-layer hb-sky-day');
    sun = make(s, 'div', 'hb-sun');
    make(s, 'div', 'hb-hill hb-hill-far');
    make(s, 'div', 'hb-hill hb-hill-near');
  }

  // ── The views ────────────────────────────────────────────────────────────

  /** A habit's tick for a day. The Day view's rings stay while the day moves and the habit is edited, so both are read when pressed. */
  function tick(parent, { id: habitId, ...habit }, className, id, dayNow, label) {
    const now = () => store.habits.find((h) => h.id === habitId);
    const btn = paint(tickButton(api, parent, { id, label, className, on: habit.days.has(dayNow()), onPress: () => void press(now(), dayNow(), btn) }), habit);
    withMenu(api, btn, { id: habitId }, deps, () => {
      const words = dayNow() <= today() && opener.label(now(), dayNow(), today());
      return words ? [{ label: words, icon: 'external-link', onSelect: () => void opener.open(now(), dayNow()).catch(deps.failed) }] : [];
    });
    return btn;
  }

  const draws = {
    day() {
      const n = store.habits.length, across = n < 4 ? n : n < 7 ? 3 : n < 9 ? 4 : 5;
      const rings = make(body, 'div', 'hb-rings');
      rings.style.setProperty('--hb-across', across);
      rings.style.setProperty('--hb-ring', `clamp(76px, min(${66 / across}cqw, ${44 / Math.ceil(n / across)}cqh), 152px)`);
      for (const habit of store.habits) {
        const btn = tick(rings, habit, 'hb-ring-button', `habits.ring.${habit.id}`, at, habit.name);
        const ring = make(btn, 'span', 'hb-ring');
        icon(api, ring, habit.icon, 48);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('class', 'hb-arc'); svg.setAttribute('aria-hidden', 'true');
        for (let k = 0; k < 2; k++) {
          const c = document.createElementNS(svg.namespaceURI, 'circle');
          for (const [a, v] of [['cx', 50], ['cy', 50], ['r', RADIUS]]) c.setAttribute(a, v);
          if (k) c.setAttribute('stroke-dasharray', ROUND);
          svg.appendChild(c);
        }
        ring.appendChild(svg);
        make(btn, 'span', 'hb-ring-name', habit.name);
        btn.dataset.habit = habit.id;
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

  /** Words and marks that change without a drawing: the balance, the period, and the Day view's rings and sun. */
  function sync() {
    const { rate, start } = settings(), n = at(), later = hasLater(view, n, today(), start);
    money.textContent = worth(store.balance, rate);
    cash.hidden = !(rate > 0);
    cash.disabled = store.balance <= 0;
    when.textContent = periodName(view, n, start);
    next.disabled = !later; now.disabled = !later;
    views.value = view;
    if (view !== 'day' || !store.habits.length) return;
    const share = doneShare(store.habits, n, start);
    dusk.style.opacity = Math.min(1, share * 2); daylight.style.opacity = Math.max(0, share * 2 - 1);
    sun.style.top = `${94 - share * 78}%`;
    for (const btn of body.querySelectorAll('.hb-ring-button')) {
      const habit = store.habits.find((h) => h.id === Number(btn.dataset.habit));
      btn.setAttribute('aria-pressed', String(habit.days.has(n)));
      btn.querySelector('.hb-arc circle + circle').style.strokeDashoffset = ROUND * (1 - Math.min(1, doneInWeek(habit, n, start) / habit.perWeek));
    }
  }

  function draw() {
    if (!store.ready) return;
    const shape = JSON.stringify([view, store.habits.map((h) => [h.id, h.name, h.icon, h.color])]);
    if (view === 'day' && built === shape) return sync();
    const held = container.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : null, sameView = built.startsWith(`["${view}"`), scroll = sameView && body ? body.scrollTop : 0;
    built = shape;
    page?.remove();
    page = make(container, 'div', `hb-page${view === 'day' && store.habits.length ? ' is-day' : ''}`);
    if (view === 'day' && store.habits.length) sky();
    header();
    body = make(page, 'div', 'hb-body');
    if (store.habits.length) draws[view]();
    else api.ui.createEmptyState(body, { icon: 'check-check', headline: 'No habits yet.', hint: 'Add one, and tick it off each day you do it.', action: { label: 'Add Habit…', icon: 'plus', command: 'habits.addHabit' } });
    sync();
    body.scrollTop = scroll;
    if (held) (page.querySelector(`[data-px-id="${CSS.escape(held)}"]:not(:disabled)`) ?? when).focus({ preventScroll: true });
  }

  function moved() { host.replace(location()); draw(); }

  /** A press on a ring or a square. */
  async function press(habit, n, btn) {
    const id = btn.getAttribute('data-px-id');
    try {
      if (!habit) return;
      const on = !habit.days.has(n);
      if (on && opener.ticksItself(habit)) return void await opener.open(habit, n);
      const { bonus } = await store.setTick(habit.id, n, on);
      if (on && habit.opens) void opener.open(habit, n).catch(deps.failed);
      if (on) cheer(id, habit, bonus);
    } catch (err) { deps.failed(err); }
  }

  function cheer(id, habit, bonus) {
    const btn = page.querySelector(`[data-px-id="${CSS.escape(id)}"]`);
    if (!btn) return;
    const mark = btn.querySelector('.hb-ring') ?? btn, color = `rgb(${colorOf(habit)})`;
    burst(api, page, mark, color, bonus > 0 ? 90 : 16);
    flyTo(api, page, mark, money, `+${habit.xp} XP`);
    if (bonus > 0) flyTo(api, page, mark, money, `Full day +${bonus} XP`, 600);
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
    const { habit, n, bonus } = waiting;
    waiting = null;
    cheer(view === 'day' && n === at() ? `habits.ring.${habit.id}` : `habits.square.${habit.id}.${isoOf(n)}`, habit, bonus);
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
