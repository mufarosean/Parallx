// Plan's four views, each one job: Budgets (what each category gets a month),
// Bills (what is due), Trends (where the money went) and Reconcile (the days
// the ledger and the bank differ). main.js draws the switch between them.

import { readPlanProgress } from './overview-data.js';
import { bar, wholeDollars } from './overview-view.js';
import { setBudgetFrom } from './budgets.js';
import { bankDaysForAccount } from './bank-ledger.js';
import { findSubscriptions, readSubscriptionRows, readDismissed, payeeKey } from './subscriptions-find.js';

const rowsIn = (api, host, label, cls) => api.ui.createBlock(host, 'ul', { className: `budget-pl-rows ${cls}`, attrs: { 'aria-label': label } });
const cell = (api, row, text, cls = '') => api.ui.createBlock(row, 'span', { className: cls, text });
function category(api, row, name, color) {
  const c = cell(api, row, undefined, 'budget-tx-cat');
  api.ui.createBlock(c, 'span', { className: 'budget-dot' }).style.background = color || 'var(--px-text-faint)';
  cell(api, c, name, 'budget-ov-grow');
}
/** Rows by one of their values, what has none last. */
export function sortRows(rows, { by, way }, valueOf) {
  const turn = way === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = valueOf(a, by), y = valueOf(b, by);
    if (x == null || y == null) return (x == null) - (y == null);
    return turn * (typeof x === 'number' ? x - y : String(x).localeCompare(String(y)));
  });
}

// ─── Budgets ───────────────────────────────────────────────────────────────

/** Every spending category and its budget in a month, in the Categories page's order; one never set has its three-month average. */
export async function readBudgets(db, { key, start, end }) {
  const plan = await readPlanProgress(db, { start, end });
  const cats = await db.all(`SELECT id, name, color FROM categories WHERE COALESCE(archived, 0) = 0 AND kind = 'expense' ORDER BY sort_order, name`);
  return { key, totalCents: plan.planCents, rows: cats.map((c) => ({ ...c, cents: plan.byCategory.get(c.id)?.planCents ?? 0 })) };
}

/** `deps`: { db, month () => { key, start, end }, drawMonth (host), changed () the ledger changed }. Returns what draws it again. */
export function renderBudgets(host, api, { db, month, drawMonth, changed }) {
  drawMonth(api.ui.createBlock(host, 'div'));
  const table = api.ui.createBlock(host, 'div');
  const head = api.ui.createBlock(table, 'div', { className: 'budget-pl-row budget-pl-budget budget-pl-head' });
  cell(api, head, 'Category'); cell(api, head, 'Budget', 'budget-pl-end');
  const list = rowsIn(api, table, 'Budgets', '');
  const total = api.ui.createBlock(table, 'div', { className: 'budget-pl-row budget-pl-budget budget-pl-total' });
  let editing = null;

  function amount(row, r, key) {
    const place = cell(api, row, undefined, 'budget-pl-end budget-num');
    const show = () => {
      place.replaceChildren();
      const b = api.ui.createRecord(place, { id: `budget.plan.amount.${r.id}`, label: `${r.name} budget, ${wholeDollars(r.cents)}`, className: 'budget-pl-amount', onOpen: () => edit() });
      b.setAttribute('aria-label', `${r.name} budget, ${wholeDollars(r.cents)}`);
      api.ui.createBlock(b, 'span', { text: wholeDollars(r.cents) });
      return b;
    };
    const edit = () => {
      place.replaceChildren();
      const was = Math.round(r.cents / 100);
      const box = api.ui.createBlock(place, 'span', { className: 'budget-pl-edit' });
      api.ui.createBlock(box, 'span', { text: '$', attrs: { 'aria-hidden': 'true' } });
      const field = api.ui.createNumberField(box, { id: `budget.plan.edit.${r.id}`, label: `${r.name} budget, in dollars`, min: 0, step: 1, value: was });
      editing = r.id;
      let over = false;
      // Enter or leaving the field keeps what was typed; Escape, or nothing typed, keeps what it was.
      const finish = async (keep, keys) => {
        if (over) return;
        over = true; editing = null;
        const text = field.input.value.trim();
        const n = Number(text);
        const to = keep && text !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
        if (to !== null && Math.round(n) !== was) r.cents = to;
        const b = show();
        if (keys) b.focus();
        if (to === null || Math.round(n) === was) { void draw(); return; }
        await setBudgetFrom(db, r.id, to, key);
        changed();
      };
      field.input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault(); e.stopPropagation();
        void finish(e.key === 'Enter', true);
      });
      field.input.addEventListener('blur', () => void finish(true, false));
      field.focus();
    };
    show();
  }

  async function draw() {
    const now = month();
    const { rows, totalCents } = await readBudgets(db, now);
    if (editing || month().key !== now.key) return; // a field with the keys is not drawn over
    const held = document.activeElement?.getAttribute?.('data-px-id');
    list.replaceChildren(); total.replaceChildren();
    for (const r of rows) {
      const row = api.ui.createBlock(list, 'li', { className: 'budget-pl-row budget-pl-budget' });
      category(api, row, r.name, r.color);
      amount(row, r, now.key);
    }
    if (held?.startsWith('budget.plan.amount.')) list.querySelector(`[data-px-id="${CSS.escape(held)}"]`)?.focus();
    cell(api, total, 'Total'); cell(api, total, wholeDollars(totalCents), 'budget-pl-end budget-num');
  }
  return draw;
}

// ─── Bills ─────────────────────────────────────────────────────────────────

const OFTEN = { weekly: 'Weekly', biweekly: 'Every 2 Weeks', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };
const BILL_SORTS = [
  { id: 'due', label: 'Due', says: ['soonest first', 'latest first'] }, { id: 'merchant', label: 'Merchant' }, { id: 'category', label: 'Category' },
  { id: 'often', label: 'How Often', says: ['most often first', 'least often first'] }, { id: 'amount', label: 'Amount', first: 'desc', says: ['smallest first', 'largest first'], end: true },
];

/** The bills Budget found, without the payees Subscriptions shows. */
export async function readBills(db, today) {
  const [rows, charges, dismissed] = await Promise.all([
    db.all(`SELECT r.id, COALESCE(NULLIF(r.display_name, ''), r.merchant_pattern) AS merchant, r.cadence, r.avg_amount_cents AS cents, r.next_due_date AS due, c.name AS category, c.color
              FROM recurring_series r LEFT JOIN categories c ON c.id = r.category_id WHERE r.cancelled = 0`),
    readSubscriptionRows(db, today), readDismissed(db)]);
  const subs = findSubscriptions(charges, { dismissed, today });
  const shown = new Set([...subs.active, ...subs.lessOften].flatMap((s) => [s.key, ...s.spellings.map(payeeKey)]));
  return rows.filter((r) => !shown.has(payeeKey(r.merchant)));
}

export function renderBills(host, api, { db, today, day, money }) {
  let sort = { by: 'due', way: 'asc' }, bills = [];
  const table = api.ui.createBlock(host, 'div');
  const heads = api.ui.createSortHeadings(table, { id: 'budget.bills.sort', className: 'budget-pl-row budget-pl-bill', columns: BILL_SORTS, value: sort, onChange: (to) => { sort = to; paint(); } });
  const list = rowsIn(api, table, 'Bills', '');
  const none = api.ui.createBlock(host, 'p', { className: 'budget-ov-faint', text: 'No bills found yet.' });
  const order = Object.keys(OFTEN);
  const value = (b, by) => ({ due: b.due, merchant: b.merchant, category: b.category, often: order.indexOf(b.cadence), amount: Number(b.cents) })[by];
  function paint() {
    list.replaceChildren();
    heads.element.hidden = !bills.length; none.hidden = !!bills.length;
    for (const b of sortRows(bills, sort, value)) {
      const row = api.ui.createBlock(list, 'li', { className: 'budget-pl-row budget-pl-bill' });
      cell(api, row, b.due ? day(b.due) : '', 'budget-ov-muted budget-num');
      cell(api, row, b.merchant, 'budget-ov-grow');
      category(api, row, b.category || 'No Category', b.color);
      cell(api, row, OFTEN[b.cadence] || '', 'budget-ov-muted');
      cell(api, row, money(Number(b.cents)), 'budget-pl-end budget-num');
    }
  }
  return async () => { bills = await readBills(db, today()); paint(); };
}

// ─── Trends ────────────────────────────────────────────────────────────────

/** What was spent from `start` to `end`, by category or by merchant, the most first. */
export async function readWhereItWent(db, by, { start, end }) {
  const name = by === 'merchants' ? "COALESCE(NULLIF(t.merchant, ''), 'No Payee')" : "COALESCE(c.name, 'No Category')";
  const rows = await db.all(
    `SELECT ${name} AS name, SUM(t.amount_cents) AS cents FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
      WHERE t.status = 'confirmed' AND t.tx_type IN ('purchase', 'fee') AND t.transaction_date >= ? AND t.transaction_date <= ?
      GROUP BY ${name} HAVING SUM(t.amount_cents) > 0 ORDER BY cents DESC, name LIMIT 20`, [start, end]);
  return rows.map((r) => ({ name: r.name, cents: Number(r.cents) }));
}

/** `deps.monthsBack(n)`: the last n months, this one last. */
export function renderTrends(host, api, { db, monthsBack }) {
  let by = 'categories', months = 3, seq = 0;
  const top = api.ui.createBlock(host, 'div', { className: 'budget-pl-top' });
  api.ui.createSegmented(top, { id: 'budget.trends.by', ariaLabel: 'Show', value: by, items: [{ value: 'categories', label: 'Categories' }, { value: 'merchants', label: 'Merchants' }], onChange: (v) => { by = v; void draw(); } });
  api.ui.createSegmented(top, { id: 'budget.trends.months', ariaLabel: 'Months', value: '3', items: [3, 6, 12].map((n) => ({ value: String(n), label: `${n} Months` })), onChange: (v) => { months = Number(v); void draw(); } });
  const list = rowsIn(api, host, 'Where the money went', 'budget-pl-first');
  async function draw() {
    const mine = ++seq;
    const span = monthsBack(months);
    const rows = await readWhereItWent(db, by, { start: span[0].start, end: span[span.length - 1].end });
    if (mine !== seq) return;
    list.replaceChildren();
    if (!rows.length) { api.ui.createBlock(list, 'li', { className: 'budget-ov-faint', text: 'Nothing spent in these months.' }); return; }
    for (const r of rows) {
      const row = api.ui.createBlock(list, 'li', { className: 'budget-pl-row budget-pl-trend' });
      cell(api, row, r.name, 'budget-ov-grow');
      bar(api, row, r.cents, rows[0].cents);
      cell(api, row, wholeDollars(r.cents), 'budget-pl-end budget-num');
    }
  }
  return draw;
}

// ─── Reconcile ─────────────────────────────────────────────────────────────

const DAY_SORTS = [
  { id: 'date', label: 'Date', first: 'desc', says: ['oldest first', 'newest first'] },
  ...[['bank', 'Bank'], ['recorded', 'Recorded'], ['difference', 'Difference']].map(([id, label]) => ({ id, label, first: 'desc', says: ['smallest first', 'largest first'], end: true })),
];

/** `deps`: { db, day, money, account (id or null: the first), chosen (id) => void, nameOf (account) }. */
export function renderReconcile(host, api, { db, day, money, account, chosen, nameOf }) {
  let id = account || null, sort = { by: 'date', way: 'desc' }, off = [], pick = null, known = '', seq = 0;
  const top = api.ui.createBlock(host, 'div', { className: 'budget-pl-top' });
  const table = api.ui.createBlock(host, 'div');
  const heads = api.ui.createSortHeadings(table, { id: 'budget.reconcile.sort', className: 'budget-pl-row budget-pl-day', columns: DAY_SORTS, value: sort, onChange: (to) => { sort = to; paint(); } });
  const list = rowsIn(api, table, 'Days that do not match the bank', '');
  const none = api.ui.createBlock(host, 'p', { className: 'budget-ov-faint' });
  const gap = (d) => Math.abs(d.bankCents - d.ledgerCents);
  const value = (d, by) => ({ date: d.date, bank: d.bankCents, recorded: d.ledgerCents, difference: gap(d) })[by];
  function paint() {
    list.replaceChildren();
    heads.element.hidden = !off.length; none.hidden = !!off.length;
    for (const d of sortRows(off, sort, value)) {
      const row = api.ui.createBlock(list, 'li', { className: 'budget-pl-row budget-pl-day' });
      cell(api, row, day(d.date), 'budget-ov-muted budget-num');
      cell(api, row, money(d.bankCents), 'budget-pl-end budget-num'); cell(api, row, money(d.ledgerCents), 'budget-pl-end budget-num');
      cell(api, row, money(gap(d)), 'budget-pl-end budget-num budget-ov-bad');
    }
  }
  async function draw() {
    const mine = ++seq;
    const accounts = await db.all(`SELECT id, last_four, kind, display_name FROM accounts WHERE COALESCE(archived, 0) = 0 AND kind IN ('checking', 'savings') ORDER BY kind, last_four`);
    if (!accounts.some((a) => a.id === id)) id = accounts[0]?.id ?? null;
    const days = id ? await bankDaysForAccount(db, id) : [];
    if (mine !== seq) return;
    const names = accounts.map(nameOf);
    const items = accounts.map((a, i) => ({ value: a.id, label: names.filter((n) => n === names[i]).length > 1 && !names[i].includes(a.last_four) ? `${names[i]} ••${a.last_four}` : names[i] }));
    if (JSON.stringify(items) !== known) {
      known = JSON.stringify(items); pick?.dispose(); pick = null;
      if (items.length) pick = api.ui.createSegmented(top, { id: 'budget.reconcile.account', ariaLabel: 'Account', items, value: id, onChange: (v) => { id = v; chosen(v); void draw(); } });
    }
    off = days.filter((d) => !d.matches);
    none.textContent = !accounts.length ? 'No checking or savings account yet.' : days.length ? 'Every day matches the bank.' : 'No daily summary from the bank yet.';
    paint();
  }
  return draw;
}
