// goals-page.js — a year's goals, a tile each that fills with its color as it
// comes closer; one goal opened (its number, its tenths, the year's line, every
// entry, or its steps); and a new one being said (goal-new.js).

import { partsOf, say } from './model.js';
import { byText, gotText, numberOf, ofText, partOf, tenthsOf, yearOf } from './goals.js';
import { createNewGoal } from './goal-new.js';
import { askNumber } from './goal-form.js';
import { cheerGoal, icon, paint, tickButton, topRow, withMenu } from './parts.js';
import { pageNumber, pages } from './page.js';

const CHART = { height: 250, left: 46, right: 14, top: 14, bottom: 36 };

/** The goal's line from the day it was added to the day it is due, as SVG. */
function chartSvg(goal, width) {
  const { height, left, right, top, bottom } = CHART;
  let sum = 0;
  const points = goal.kind === 'add' ? goal.entries.map((e) => [e.day, (sum += e.value)]) : goal.entries.map((e) => [e.day, e.value]);
  const from = goal.kind === 'add' ? 0 : goal.start;
  points.unshift([Math.min(goal.addedOn, points[0]?.[0] ?? goal.addedOn), from]);
  const first = points[0][0], last = Math.max(goal.by, points.at(-1)[0], first + 1);
  const values = [from, goal.target, ...points.map((p) => p[1])], low = Math.min(...values), high = Math.max(...values);
  const x = (day) => left + ((day - first) / (last - first)) * (width - left - right);
  const y = (value) => top + ((high - value) / (high - low)) * (height - top - bottom);
  const rule = (value, cls) => `<text x="${left - 10}" y="${y(value) + 4}" text-anchor="end">${numberOf(value)}</text><path class="${cls}" d="M${left} ${y(value)}H${width - right}"/>`;
  const days = Array.from({ length: 6 }, (_, k) => Math.round(first + ((last - first) * k) / 6)), months = last - first > 150;
  return rule(from, 'is-rule') + rule((from + goal.target) / 2, 'is-rule') + rule(goal.target, 'is-target')
    + [...new Set(days)].map((d) => `<text x="${x(d)}" y="${height - 8}">${say(d, months ? { month: 'short' } : { month: 'short', day: 'numeric' })}</text>`).join('')
    + `<path class="is-line" d="${points.map(([d, v], k) => `${k ? 'L' : 'M'}${x(d).toFixed(1)} ${y(v).toFixed(1)}`).join('')}"/>`
    + `<circle cx="${x(points.at(-1)[0])}" cy="${y(points.at(-1)[1])}" r="7"/>`;
}

/** `deps`: as the Habits page's, with { editGoal (goal), removeGoal (goal) }. */
export function createGoalsPage(api, container, host, deps) {
  const { store, settings } = deps;
  const make = (parent, tag, className, text) => api.ui.createBlock(parent, tag, { className, text });
  const me = pageNumber(), run = (what, ...rest) => ({ command: 'habits.page', args: [me, what, ...rest] });
  const menu = { edit: deps.editGoal, remove: deps.removeGoal };
  const thisYear = () => partsOf(deps.today()).year;
  const filled = new Map(); // how far each tile was when last drawn: it moves on from there
  let year = thisYear(), goalId = null, adding = null, named = null, page = null, body, top, title, off = null, drawn = '', wide = null;
  const opened = () => store.goals.find((g) => g.id === goalId) ?? null;
  const go = (params) => host.go({ place: 'goals', params });
  const yearParams = (y) => (y === thisYear() ? {} : { year: String(y) });

  function got(parent, goal) { const line = make(parent, 'span', 'hb-goal-got'); make(line, 'strong', '', gotText(goal)); make(line, 'span', '', ofText(goal)); }

  function drawTiles(goals) {
    const grid = make(body, 'div', 'hb-goals');
    for (const goal of goals) {
      const name = `${goal.name}: ${gotText(goal)} ${ofText(goal)}, ${byText(goal)}`;
      const tile = paint(api.ui.createRecord(grid, { id: `habits.goal.${goal.id}`, label: name, className: 'hb-goal', onOpen: () => go({ ...yearParams(year), goal: String(goal.id) }) }), goal);
      tile.setAttribute('aria-label', name);
      withMenu(api, tile, goal, menu);
      const part = partOf(goal), share = (p) => tile.style.setProperty('--hb-part', `${p * 100}%`);
      // The same face twice: the colored one is cut where the goal is.
      for (const cls of ['', ' is-filled']) {
        const face = make(tile, 'span', `hb-goal-face${cls}`), head = make(face, 'span', 'hb-goal-top');
        if (cls) face.setAttribute('aria-hidden', 'true');
        icon(api, head, goal.icon, 26);
        make(head, 'span', '', goal.name);
        make(head, 'span', 'hb-goal-by', byText(goal));
        got(face, goal);
      }
      share(filled.get(goal.id) ?? part);
      if ((filled.get(goal.id) ?? part) !== part) { void tile.offsetWidth; requestAnimationFrame(() => share(part)); }
      filled.set(goal.id, part);
    }
  }

  function drawGoal(goal) {
    const grid = paint(make(body, 'div', `hb-goal-page${goal.kind === 'steps' ? ' is-steps' : ''}`), goal), main = make(grid, 'div', 'hb-goal-side');
    got(main, goal);
    const tenths = make(main, 'div', 'hb-tenths'), done = tenthsOf(goal);
    tenths.setAttribute('role', 'img');
    tenths.setAttribute('aria-label', `${done} of 10 milestones`);
    for (let k = 1; k <= 10; k++) make(tenths, 'span', k <= done ? 'is-done' : '');
    if (goal.kind === 'steps') {
      const list = make(main, 'div');
      for (const step of goal.steps) {
        const btn = tickButton(api, list, { id: `habits.step.${step.id}`, label: step.name, className: 'hb-step', on: step.doneOn !== null, onPress: () => void change(store.setStep(goal.id, step.id, step.doneOn === null), `habits.step.${step.id}`) });
        icon(api, make(btn, 'span', 'hb-step-mark'), 'check', 16);
        make(btn, 'span', '', step.name);
      }
      return;
    }
    const chart = make(main, 'div');
    const draw = () => {
      const width = Math.max(240, chart.clientWidth);
      chart.replaceChildren();
      chart.insertAdjacentHTML('beforeend', `<svg class="hb-chart" viewBox="0 0 ${width} ${CHART.height}" aria-hidden="true">${chartSvg(goal, width)}</svg>`);
    };
    wide = new ResizeObserver(draw);
    wide.observe(chart);
    draw();
    const side = make(grid, 'div');
    api.ui.createButton(make(side, 'div', 'hb-goal-log'), { id: 'habits.goal.log', label: goal.kind === 'add' ? 'Add…' : 'Log…', icon: 'plus', ...run('log') });
    const list = make(side, 'ul', 'hb-entries');
    for (const entry of [...goal.entries].reverse()) {
      const row = make(list, 'li'), when = say(entry.day, { month: 'short', day: 'numeric' });
      make(row, 'span', '', when);
      make(row, 'strong', '', `${goal.kind === 'add' ? '+' : ''}${numberOf(entry.value)}`);
      api.ui.createIconButton(row, { id: `habits.entry.${entry.id}`, icon: 'trash-2', title: `Delete ${when}`, ...run('removeEntry', entry.id) });
    }
  }

  function draw() {
    if (!store.ready || adding) return;
    const goal = opened();
    // The trail and the address follow a goal renamed, deleted, or read after the page was there.
    if (goalId !== null && (goal?.name ?? null) !== named) { if (!goal) goalId = null; named = goal?.name ?? null; host.replace({ place: 'goals', params: { ...yearParams(year), ...(goal ? { goal: String(goal.id) } : {}) } }); }
    const key = JSON.stringify([year, goal?.id]);
    const held = container.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : null, scroll = key === drawn && body ? body.scrollTop : 0;
    drawn = key;
    frame();
    const row = make(page.querySelector('.hb-bar'), 'div', 'hb-row hb-row-when');
    if (goal) api.ui.createIconButton(row, { id: 'habits.goals.back', icon: 'chevron-left', title: 'All Goals', ...run('back') });
    else api.ui.createIconButton(row, { id: 'habits.goals.earlier', icon: 'chevron-left', title: 'Earlier', ...run('turn', -1) });
    title = api.ui.createBlock(row, 'div', { className: `px-page-header__title ${goal ? 'hb-goal-title' : 'hb-when'}`, text: goal ? goal.name : `${year} Goals`, attrs: { role: 'heading', 'aria-level': '1', tabindex: '-1' } });
    if (!goal) api.ui.createIconButton(row, { id: 'habits.goals.later', icon: 'chevron-right', title: 'Later', ...run('turn', 1) });
    make(row, 'span', 'hb-space');
    if (goal) api.ui.createButton(row, { id: 'habits.goal.edit', label: 'Edit…', icon: 'pencil', ...run('edit') });
    else api.ui.createButton(row, { id: 'habits.addGoal', label: 'Add Goal…', icon: 'plus', ...run('add') });
    const goals = store.goals.filter((g) => yearOf(g) === year);
    if (goal) drawGoal(goal);
    else if (goals.length) drawTiles(goals);
    else api.ui.createEmptyState(body, { icon: 'target', headline: `No goals for ${year} yet.`, action: { label: 'Add Goal…', icon: 'plus', ...run('add') } });
    body.scrollTop = scroll;
    if (held) (page.querySelector(`[data-px-id="${CSS.escape(held)}"]:not(:disabled)`) ?? title).focus({ preventScroll: true });
  }

  function frame() {
    wide?.disconnect(); wide = null;
    page?.remove();
    page = make(container, 'div', 'hb-page');
    top = topRow(api, make(page, 'div', 'hb-bar'), host, 'goals');
    top.sync(store.balance, settings().rate);
    body = make(page, 'div', 'hb-body');
  }

  /** A change to the goal on screen; what it paid flies off the control by `id`. */
  async function change(work, id) {
    const goal = opened();
    try {
      const paid = await work;
      const from = page.querySelector(`[data-px-id="${CSS.escape(id)}"]`);
      if (goal && from) cheerGoal(api, page, from, top.money, goal, paid);
    } catch (err) { deps.failed(err); }
  }

  pages.set(me, {
    turn: (by) => go(yearParams(year + by)),
    back: () => go(yearParams(year)),
    add: () => go({ ...yearParams(year), add: 'new' }),
    edit: () => { const goal = opened(); if (goal) deps.editGoal(goal); },
    async log() {
      const goal = opened(), value = goal && await askNumber(api, goal, goal.name);
      if (goal && value !== null) await change(store.log(goal.id, value), 'habits.goal.log');
    },
    removeEntry: (entryId) => void change(store.removeEntry(goalId, entryId), 'habits.goal.log'),
    fresh: (what, ...rest) => adding?.[what]?.(...rest),
    redraw: () => { if (adding) top.sync(store.balance, settings().rate); else draw(); },
  });

  return {
    show({ params = {} } = {}) {
      off ??= store.onChange(draw);
      adding?.dispose(); adding = null;
      year = /^\d{4}$/.test(params.year ?? '') ? Number(params.year) : thisYear();
      goalId = params.goal ? Number(params.goal) : null;
      named = opened()?.name ?? null;
      if (params.add !== 'new') return draw();
      frame(); drawn = '';
      adding = createNewGoal(api, body, deps, {
        year, run: (what, ...rest) => run('fresh', what, ...rest), cancel: () => go(yearParams(year)),
        // The goal is there now: its year is shown, and Back does not go to the sentence again.
        done: (id, by) => { const to = { place: 'goals', params: yearParams(partsOf(by).year) }; adding?.dispose(); adding = null; host.replace(to); this.show(to); page.querySelector(`[data-px-id="habits.goal.${id}"]`)?.focus({ preventScroll: true }); },
      });
    },
    dispose() { adding?.dispose(); off?.dispose(); wide?.disconnect(); page?.remove(); pages.delete(me); },
  };
}
