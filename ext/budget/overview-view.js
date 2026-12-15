// The Overview's two parts, drawn with the kit: the checking and savings
// balances first (each with its change this month, a three-month line and
// whether the ledger matches the bank), then the month's spending against
// the plan. The numbers come from overview-data.js; main.js places them.

const SVG = 'http://www.w3.org/2000/svg';
const BUSY_SHOWN = 6;

function svgEl(tag, attrs) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

// A small line of month-end balances ending at the balance now.
function drawLine(api, host, points, label) {
  if (points.length < 2) return;
  const W = 120, H = 32, pad = 3;
  const lo = Math.min(...points), hi = Math.max(...points);
  const span = hi - lo || 1;
  const xy = points.map((p, i) => `${(i / (points.length - 1)) * W},${H - pad - ((p - lo) / span) * (H - pad * 2)}`);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'budget-bal-line', role: 'img', 'aria-label': label });
  svg.appendChild(svgEl('polyline', { points: xy.join(' '), class: 'budget-bal-path' }));
  host.appendChild(svg);
}

/**
 * The balance cards. `cards` from readBalanceCards, `days` from
 * readBankDaysOff; `fmt` money, `day` a short date.
 */
export function drawBalances(api, root, cards, days, { fmt, day }) {
  if (!cards.length) return;
  const sec = api.ui.createBlock(root, 'section', { className: 'budget-bal', attrs: { 'aria-label': 'Balances' } });
  api.ui.createSectionLabel(sec, 'Balances');
  const grid = api.ui.createBlock(sec, 'div', { className: 'budget-bal-grid' });
  for (const c of cards) {
    const card = api.ui.createBlock(grid, 'div', { className: 'budget-ov-card budget-bal-card' });
    const head = api.ui.createBlock(card, 'div', { className: 'budget-bal-head' });
    api.ui.createBlock(head, 'span', { className: 'budget-bal-name', text: c.name });
    if (c.lastFour && c.lastFour !== c.name && !String(c.name).includes(c.lastFour)) api.ui.createBlock(head, 'span', { className: 'budget-ov-faint', text: `••${c.lastFour}` });
    api.ui.createBlock(card, 'div', { className: 'budget-bal-amount budget-num', text: fmt(c.balanceCents), attrs: c.asOf ? { title: `As of ${day(c.asOf)}` } : {} });
    const foot = api.ui.createBlock(card, 'div', { className: 'budget-bal-foot' });
    const words = api.ui.createBlock(foot, 'div', { className: 'budget-bal-words' });
    if (c.changeCents) {
      const up = c.changeCents > 0;
      api.ui.createBlock(words, 'span', { className: 'budget-num ' + (up ? 'budget-bal-up' : 'budget-bal-down'), text: `${up ? '+' : '-'}${fmt(Math.abs(c.changeCents))} since ${day(c.sinceDate)}` });
    }
    drawLine(api, foot, c.line, `${c.name}, as of ${day(c.asOf)}: ${c.line.map((p) => fmt(p)).join(', then ')}, over the last ${c.line.length - 1} month ends and now`);
  }
  if (days.checked > 0 && days.off.length) {
    const row = api.ui.createBlock(sec, 'div', { className: 'budget-bal-check' });
    if (days.off.length) {
      const named = days.off.slice(0, 3).map((d) => day(d)).join(', ') + (days.off.length > 3 ? ` and ${days.off.length - 3} more` : '');
      api.ui.createBlock(row, 'span', { className: 'budget-bal-down', text: `Off from the bank on ${named}` });
      const offAcc = cards.find((c) => days.offBy?.[c.accountId]?.length) || cards[0];
      api.ui.createButton(row, { id: 'budget.overview.reconcile', label: 'Reconcile', icon: 'scale', kind: 'ghost', size: 'sm', command: 'budget.openReconcile', args: [{ account: offAcc.accountId }] });
    }
  }
}

function pct(x) { return `${Math.round(x * 100)}%`; }

// The sentence under the bar: spending against today's share of the plan.
function paceWords(p, share, ended, fmt) {
  if (p.planCents <= 0) return 'Set a plan to see what is left.';
  if (ended) return p.leftCents >= 0 ? `The month ended ${fmt(p.leftCents)} under plan.` : `The month ended ${fmt(-p.leftCents)} over plan.`;
  const due = Math.round(p.planCents * share);
  const diff = p.spentCents - due;
  const gone = `${pct(share)} of the month gone`;
  if (Math.abs(diff) < 100) return `${gone}, spending is right on today's share of the plan.`;
  return diff > 0 ? `${gone}, spending is ${fmt(diff)} ahead of today's share of the plan.` : `${gone}, spending is ${fmt(-diff)} under today's share of the plan.`;
}

/**
 * Spending this month against the plan. `plan` from readPlanProgress,
 * `share` from monthShare; `ended` once the month is over (its last day
 * still runs); `spendingOf(id)` the Transactions filter of a category's
 * spending this month.
 */
export function drawSpendingPlan(api, root, plan, share, { fmt, spendingOf, ended = share >= 1 }) {
  const sec = api.ui.createBlock(root, 'section', { className: 'budget-ov-card budget-sp', attrs: { 'aria-label': 'Spending this month' } });
  const head = api.ui.createBlock(sec, 'div', { className: 'budget-ov-head' });
  api.ui.createSectionLabel(head, 'Spending this month');
  api.ui.createButton(head, { id: 'budget.overview.editPlan', label: 'Edit Plan', icon: 'pencil', kind: 'ghost', size: 'sm', command: 'budget.openBudgets' });

  const top = api.ui.createBlock(sec, 'div', { className: 'budget-ov-left' });
  const over = plan.leftCents < 0;
  api.ui.createBlock(top, 'span', { className: 'budget-ov-big budget-num' + (over ? ' budget-bal-down' : ''), text: fmt(Math.abs(plan.leftCents)) });
  api.ui.createBlock(top, 'span', { className: 'budget-ov-muted', text: over ? `over the ${fmt(plan.planCents)} planned` : `left of ${fmt(plan.planCents)} planned` });

  if (plan.planCents > 0) {
    const used = plan.spentCents / plan.planCents;
    const ahead = !ended && used > share + 0.02;
    const bar = api.ui.createBlock(sec, 'div', {
      className: 'budget-sp-bar',
      attrs: { role: 'img', 'aria-label': `${fmt(plan.spentCents)} spent. ${paceWords(plan, share, ended, fmt)}`, title: `${fmt(plan.spentCents)} spent. ${paceWords(plan, share, ended, fmt)}` },
    });
    const fill = api.ui.createBlock(bar, 'span', { className: 'budget-sp-fill' + (used > 1 ? ' is-over' : ahead ? ' is-ahead' : '') });
    fill.style.width = pct(Math.min(1, used));
    if (!ended && share > 0) {
      const mark = api.ui.createBlock(bar, 'span', { className: 'budget-sp-today', attrs: { title: 'Today' } });
      mark.style.left = pct(share);
    }
  }
  if (plan.planCents <= 0) api.ui.createBlock(sec, 'div', { className: 'budget-ov-note', text: paceWords(plan, share, ended, fmt) });

  const rows = api.ui.createBlock(sec, 'div', { className: 'budget-sp-rows' });
  for (const r of plan.busy.slice(0, BUSY_SHOWN)) {
    const row = api.ui.createBlock(rows, 'div', { className: 'budget-sp-row' });
    api.ui.createSurface(row, { id: 'budget.overview.category', owner: 'budget', label: r.name, instance: String(r.categoryId) });
    api.ui.createButton(row, { id: 'budget.overview.category.open', label: r.name, icon: 'list', kind: 'ghost', size: 'sm', title: `Open ${r.name} spending this month` + (r.seeded ? '. Planned from your average of the last three months' : ''), command: 'budget.openTransactions', args: [spendingOf(r.categoryId)] });
    const track = api.ui.createBlock(row, 'span', { className: 'budget-ov-bar', attrs: { 'aria-hidden': 'true' } });
    const usedR = r.planCents > 0 ? r.spentCents / r.planCents : 1;
    const f = api.ui.createBlock(track, 'span', { className: 'budget-ov-fill' + (usedR > 1 ? ' is-over' : '') });
    f.style.width = pct(Math.min(1, usedR));
    const amt = api.ui.createBlock(row, 'span', { className: 'budget-ov-cat-amt budget-num' });
    api.ui.createBlock(amt, 'strong', { text: fmt(r.spentCents) });
    api.ui.createBlock(amt, 'span', {
      className: 'budget-ov-faint',
      text: r.planCents > 0 ? ` of ${fmt(r.planCents)}` : ' · not planned',
      attrs: r.seeded ? { title: 'Planned from your average of the last three months' } : {},
    });
  }
  const more = plan.busy.length - BUSY_SHOWN;
  if (more > 0) api.ui.createBlock(sec, 'div', { className: 'budget-ov-faint', text: `${more} more with spending` });
  if (!plan.busy.length && plan.planCents <= 0) api.ui.createBlock(sec, 'div', { className: 'budget-ov-faint', text: 'Nothing spent yet this month.' });
}
