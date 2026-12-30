// The Overview: checking, savings and the month's budget; one chart, switched;
// the categories chosen. Each is a block on one grid, and they stack in a
// narrow page. A page shows where things stand (CLAUDE.md): an amount stands
// alone, each fact is here once, in whole dollars. The numbers come from
// overview-data.js; main.js places them.

import { drawChart } from './overview-chart.js';
import { readBalances, readMonths, readPlanProgress, readCategories, shownCategories } from './overview-data.js';

export const CHART_MONTHS = 6;
const CHARTS = [
  { value: 'checking', label: 'Checking' },
  { value: 'savings', label: 'Savings' },
  { value: 'spending', label: 'Spending' },
  { value: 'net', label: 'Net Income' },
];

/** Whole dollars: "$2,147", "-$87". */
export function wholeDollars(cents) {
  const d = Math.round(Math.abs(Number(cents) || 0) / 100);
  return `${cents < 0 && d ? '-' : ''}$${d.toLocaleString('en-US')}`;
}

const dayMs = (iso) => Date.parse(`${iso}T00:00:00Z`);
const monthShort = (key) => new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });

/** What the chosen chart draws, from the Overview's numbers. */
export function chartSpec(which, { balances, months, from, asOf }, day) {
  const name = CHARTS.find((c) => c.value === which).label;
  if (which === 'spending' || which === 'net') {
    const some = months.some((m) => m.spentCents || m.netCents);
    return { name, kind: 'bars', ticks: [], points: some ? months.map((m) => ({ label: monthShort(m.key), tick: monthShort(m.key), cents: which === 'net' ? m.netCents : m.spentCents })) : [] };
  }
  const whole = Math.max(1, dayMs(asOf) - dayMs(from));
  const at = (iso) => (dayMs(iso) - dayMs(from)) / whole;
  return {
    name, kind: 'line',
    points: (balances[which]?.line || []).map((p) => ({ label: day(p.date), cents: p.cents, at: at(p.date) })),
    ticks: months.map((m) => ({ label: monthShort(m.key), at: at(m.start) })).filter((t) => t.at < 0.97),
  };
}

export function bar(api, host, spent, plan) {
  const track = api.ui.createBlock(host, 'span', { className: 'budget-ov-bar', attrs: { 'aria-hidden': 'true' } });
  const fill = api.ui.createBlock(track, 'span', { className: 'budget-ov-fill' + (spent > plan ? ' is-over' : '') });
  fill.style.width = `${plan > 0 ? Math.min(100, Math.max(0, (spent / plan) * 100)) : spent > 0 ? 100 : 0}%`;
}

/**
 * Draws the Overview for a month into `root` and returns its cleanup.
 * `deps`: { db, day (short date), months ([{ key, start, end }], the shown one
 * last), asOf, spendingOf (id) => Transactions' filter, get/set (what the
 * Overview was left on), changed () draw again, link (host, text, onClick) => a text button }.
 */
export async function drawOverview(api, root, deps) {
  const { db, day, months, asOf, spendingOf, get, set, changed, link } = deps;
  const month = months[months.length - 1];
  const from = months[0].start;
  const plan = await readPlanProgress(db, { start: month.start, end: month.end });
  const [balances, monthly, categories, chosen, left] = await Promise.all([
    readBalances(db, { from, asOf }), readMonths(db, months), readCategories(db, plan), get('overview_categories'), get('overview_chart')]);
  const data = { balances, months: monthly.map((m, i) => ({ ...m, start: months[i].start })), from, asOf };

  return () => {
    root.replaceChildren();
    const grid = api.ui.createBlock(root, 'div', { className: 'budget-ov-grid' });
    const block = (cls, label) => api.ui.createBlock(grid, 'section', { className: `budget-ov-block ${cls}`, attrs: { 'aria-label': label } });
    const figure = (cls, label, cents) => {
      const b = block(cls, label);
      api.ui.createBlock(b, 'div', { className: 'budget-ov-name', text: label });
      return [b, api.ui.createBlock(b, 'div', { className: 'budget-ov-amount budget-num', text: wholeDollars(cents) })];
    };
    for (const [kind, label] of [['checking', 'Checking'], ['savings', 'Savings']]) if (balances[kind]) figure('budget-ov-balance', label, balances[kind].cents);

    // The month: all that was spent, the same amount its bar in the chart shows.
    const spent = monthly[monthly.length - 1].spentCents;
    const [monthBlock, amount] = figure('budget-ov-monthly', 'Monthly Budget', spent);
    if (plan.planCents > 0) {
      api.ui.createBlock(amount, 'small', { text: ` of ${wholeDollars(plan.planCents)}` });
      bar(api, monthBlock, spent, plan.planCents);
    }

    // One chart, switched; it opens on the one it was left on.
    const chart = block('budget-ov-chart', 'Chart');
    const top = api.ui.createBlock(chart, 'div', { className: 'budget-ov-head' });
    const plot = api.ui.createBlock(chart, 'div', { className: 'budget-ch' });
    let which = CHARTS.some((c) => c.value === left) ? left : 'checking';
    let clear = () => {};
    const show = () => { clear(); plot.replaceChildren(); clear = drawChart(api, plot, chartSpec(which, data, day), { money: wholeDollars, read }); };
    api.ui.createSegmented(top, { id: 'budget.overview.chart', items: CHARTS, value: which, ariaLabel: 'Chart', onChange: (v) => { which = v; void set('overview_chart', v); show(); } });
    const read = api.ui.createBlock(top, 'span', { className: 'budget-ch-read budget-num', attrs: { 'aria-hidden': 'true' } });
    show();

    // The chosen categories, spent of planned.
    const cats = block('budget-ov-cats', 'Categories');
    const head = api.ui.createBlock(cats, 'div', { className: 'budget-ov-head' });
    api.ui.createBlock(head, 'span', { className: 'budget-ov-title', text: 'Categories' });
    const edit = link(head, 'Edit', () => chooseShown(api, root, edit, { categories, shown, set, changed }));
    edit.classList.add('budget-ov-edit');
    edit.setAttribute('aria-label', 'Choose Categories');
    api.ui.declareControl(edit, { id: 'budget.overview.categories', label: 'Choose Categories' });
    const shown = shownCategories(categories, chosen);
    for (const c of shown) {
      const row = api.ui.createRecord(cats, { id: `budget.overview.category.${c.id}`, label: c.name, className: 'budget-ov-cat', command: 'budget.openTransactions', args: [spendingOf(c.id)] });
      const line = api.ui.createBlock(row, 'span', { className: 'budget-ov-cat-line' });
      api.ui.createBlock(line, 'span', { className: 'budget-ov-grow', text: c.name });
      const amt = api.ui.createBlock(line, 'span', { className: 'budget-num', text: wholeDollars(c.spentCents) });
      if (c.planCents > 0) api.ui.createBlock(amt, 'small', { text: ` of ${wholeDollars(c.planCents)}` });
      bar(api, row, c.spentCents, c.planCents);
    }
    if (!shown.length) api.ui.createBlock(cats, 'p', { className: 'budget-ov-faint', text: 'No categories shown.' });
    return () => clear();
  };
}

// Which categories show, and only that: a box and a name each. It stays open
// while the page behind follows; Escape or a press outside closes it.
function chooseShown(api, root, opener, { categories, shown, set, changed }) {
  const page = root.closest('.budget-editor'); // not in what is drawn again behind it
  page.querySelector('.budget-ov-pop')?.remove();
  const pop = api.ui.createBlock(page, 'div', { className: 'budget-ov-pop', attrs: { popover: 'auto', role: 'dialog', 'aria-label': 'Choose Categories' } });
  api.ui.createSurface(pop, { id: 'budget.overview.choose', owner: 'budget', label: 'Choose Categories' });
  const ids = new Set(shown.map((c) => c.id));
  for (const c of [...shown, ...categories.filter((x) => !ids.has(x.id))]) {
    const tick = api.ui.createFilterChip(pop, {
      id: `budget.overview.show.${c.id}`, label: c.name, pressed: ids.has(c.id),
      onToggle: (on) => { if (on) ids.add(c.id); else ids.delete(c.id); void set('overview_categories', [...ids]).then(changed); },
    });
    tick.element.classList.add('budget-ov-tick'); // drawn as a box, so every name lines up
    tick.element.querySelector('.px-chip__tick')?.remove();
  }
  const r = opener.getBoundingClientRect();
  pop.style.top = `${Math.round(r.bottom + 6)}px`;
  pop.style.right = `${Math.round(Math.max(8, window.innerWidth - r.right))}px`;
  pop.style.maxHeight = `${Math.round(Math.max(200, window.innerHeight - r.bottom - 16))}px`;
  pop.addEventListener('toggle', (e) => {
    if (e.newState !== 'closed') return;
    pop.remove();
    // The page behind was drawn again: the keys go to the Edit there now.
    const now = document.activeElement;
    if (!now || now === document.body) root.querySelector('.budget-ov-edit')?.focus();
  });
  pop.showPopover();
  pop.querySelector('button')?.focus();
}
