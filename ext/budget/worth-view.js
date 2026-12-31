// Net Worth and Goals: what you own and owe as one table (a bank account and
// something added by hand are both one row), the goals as another, and what
// was hidden. Rows, menus and the switch are menu-table.js.

import { menuTables } from './menu-table.js';
import { bar, wholeDollars } from './overview-view.js';
import { openAccountForm, openGoalForm, openHoldingForm, HOLDING_KINDS, ACCOUNT_KINDS } from './worth-forms.js';

const kindOf = (kinds, id) => kinds.find((k) => k.id === id)?.label ?? 'Other';

/** An account's name without its last four digits, which it carries only when another has the same name. */
export function plainNames(accounts, nameOf) {
  const plain = accounts.map((a) => nameOf(a).replace(a.last_four ? new RegExp(`\\s*••${a.last_four}$`) : /$^/, ''));
  return accounts.map((a, i) => (a.last_four && plain.filter((n) => n === plain[i]).length > 1 ? `${plain[i]} ••${a.last_four}` : plain[i]));
}

/** { worth, goals, hidden }: a row of `worth` has { from: 'bank' | 'hand', id, name, kind, asOf, cents (null: no balance known) }. */
export async function readWorth(db, accountName) {
  const latest = (column) => `(SELECT s.${column} FROM balance_snapshots s WHERE s.account_id = a.id ORDER BY s.snapshot_date DESC, s.created_at DESC LIMIT 1)`;
  const [accounts, hand, goals] = await Promise.all([
    db.all(`SELECT a.id, a.last_four, a.kind, a.display_name, a.archived, ${latest('balance_cents')} AS cents, ${latest('snapshot_date')} AS as_of FROM accounts a ORDER BY a.kind, a.last_four`),
    db.all('SELECT id, name, kind, asset_class, value_cents, as_of_date, archived FROM manual_balances'),
    db.all('SELECT id, name, target_cents, current_cents, target_date, archived FROM goals'),
  ]);
  const names = plainNames(accounts, (a) => a.display_name || accountName(a.kind, a.last_four));
  const rows = [
    ...accounts.map((a, i) => ({ from: 'bank', id: a.id, name: names[i], kindId: a.kind, kind: kindOf(ACCOUNT_KINDS, a.kind), asOf: a.as_of, cents: a.cents == null ? null : Number(a.cents), hidden: !!a.archived })),
    ...hand.map((h) => ({ from: 'hand', id: h.id, name: h.name, kindId: h.asset_class, kind: kindOf(HOLDING_KINDS, h.asset_class), asOf: h.as_of_date, cents: Number(h.value_cents) * (h.kind === 'liability' ? -1 : 1), hidden: !!h.archived })),
  ];
  const aims = goals.map((g) => ({ from: 'goal', id: g.id, name: g.name, kind: 'Goal', by: g.target_date, saved: Number(g.current_cents), target: Number(g.target_cents), hidden: !!g.archived }));
  return { worth: rows.filter((r) => !r.hidden), goals: aims.filter((g) => !g.hidden), hidden: [...rows, ...aims].filter((r) => r.hidden) };
}

const TABLE = { bank: 'accounts', hand: 'manual_balances', goal: 'goals' };

/**
 * `deps`: { db, money, day (short date), today () => ISO date, setActions (the
 * header's), accountName (kind, last four), form (row), openTransactions
 * (filter), changed (), onChange (fn) => unsubscribe, serial (fn) => fn }.
 * Returns the cleanup.
 */
export function renderWorth(body, api, deps) {
  const { db, money, changed } = deps;
  const actions = (list) => deps.setActions({ tools: [list === 'goals'
    ? { id: 'budget.addGoal', label: 'Add Goal…', icon: 'plus', command: 'budget.addGoal' }
    : { id: 'budget.addHolding', label: 'Add Asset or Debt…', icon: 'plus', command: 'budget.addHolding' }] });
  actions('worth');
  const day = (d) => (d ? deps.day(d) + (d.slice(0, 4) === deps.today().slice(0, 4) ? '' : `, ${d.slice(0, 4)}`) : '');
  const quiet = 'budget-ov-muted', end = 'budget-pl-end budget-num';
  const failed = (e) => void api.window?.showErrorMessage?.('Could not save: ' + (e instanceof Error ? e.message : String(e)));
  const undoable = (message, run, back) => async () => {
    try { await run(); changed(); api.ui.showUndoToast({ message, undo: async () => { await back(); changed(); } }); } catch (e) { failed(e); }
  };
  const setHidden = (r, on) => db.run(`UPDATE ${TABLE[r.from]} SET archived = ?, updated_at = ? WHERE id = ?`, [on ? 1 : 0, new Date().toISOString(), r.id]);
  const edit = (r) => ({ label: 'Edit…', run: () => deps.form(r) });
  const remove = (r) => {
    let was = null;
    return { label: 'Delete', leaves: true, run: undoable(`${r.name}: Deleted`,
      async () => { was = await db.get(`SELECT * FROM ${TABLE[r.from]} WHERE id = ?`, [r.id]); await db.run(`DELETE FROM ${TABLE[r.from]} WHERE id = ?`, [r.id]); },
      async () => { if (was) await db.run(`INSERT INTO ${TABLE[r.from]} (${Object.keys(was).join(', ')}) VALUES (${Object.keys(was).map(() => '?').join(', ')})`, Object.values(was)); }) };
  };
  const name = { id: 'name', label: 'Name' }, kind = { id: 'kind', label: 'Kind' };
  const key = (r) => `${r.from}.${r.id}`;
  const tables = menuTables(api.ui.createBlock(body, 'div'), api, {
    id: 'budget.worth', label: 'What is shown', onSwitch: actions,
    lists: [
      { value: 'worth', label: 'Net Worth', empty: 'No accounts yet.', className: 'budget-worth-row', key, sort: { by: 'amount', way: 'desc' },
        columns: [name, kind, { id: 'asOf', label: 'As Of', first: 'desc', says: ['oldest first', 'newest first'] }, { id: 'amount', label: 'Amount', first: 'desc', says: ['smallest first', 'largest first'], end: true }],
        cells: (r) => [{ name: true, text: r.name }, { className: quiet, text: r.kind }, { className: `${quiet} budget-num`, text: r.cents == null ? '' : day(r.asOf) }, r.cents == null ? { className: `budget-pl-end ${quiet}`, text: 'No Balance' } : { className: end, text: money(r.cents) }],
        menu: (r) => (r.from === 'hand' ? [edit(r), remove(r)] : [
          { label: 'See Transactions', run: () => deps.openTransactions({ accountId: r.id, everyMonth: true, type: 'all' }) }, edit(r),
          { label: 'Hide', leaves: true, run: undoable(`${r.name}: Hidden`, () => setHidden(r, true), () => setHidden(r, false)) }]),
        total: (rows) => [{ text: 'Net Worth' }, {}, {}, { className: end, text: money(rows.reduce((a, r) => a + (r.cents ?? 0), 0)) }] },
      { value: 'goals', label: 'Goals', empty: 'No goals yet.', className: 'budget-goal-row', key, sort: { by: 'name', way: 'asc' },
        columns: [{ ...name, label: 'Goal' }, { id: 'by', label: 'By', says: ['soonest first', 'latest first'] }, { id: 'saved', label: 'Saved', first: 'desc', says: ['least first', 'most first'], end: true }],
        cells: (g) => [{ name: true, text: g.name }, { draw: (cell) => bar(api, cell, Math.min(g.saved, g.target), g.target) }, { className: `${quiet} budget-num`, text: day(g.by) },
          { className: end, draw: (cell) => { api.ui.createBlock(cell, 'span', { text: `${wholeDollars(g.saved)} ` }); api.ui.createBlock(cell, 'span', { className: quiet, text: `of ${wholeDollars(g.target)}` }); } }],
        menu: (g) => [edit(g), remove(g)] },
      { value: 'hidden', label: 'Hidden', empty: 'Nothing is hidden.', className: 'budget-worth-hidden', key, sort: { by: 'name', way: 'asc' }, columns: [name, kind],
        cells: (r) => [{ name: true, text: r.name }, { className: quiet, text: r.kind }],
        menu: (r) => [{ label: 'Show Again', leaves: true, run: async () => { try { await setHidden(r, false); changed(); } catch (e) { failed(e); } } }] },
    ],
    value: (r, by) => ({ name: r.name.toLowerCase(), kind: r.kind.toLowerCase(), asOf: r.cents == null ? null : r.asOf, amount: r.cents, by: r.by, saved: r.saved })[by],
  });

  let alive = true;
  const redraw = deps.serial(async () => {
    if (!alive) return;
    try { const d = await readWorth(db, deps.accountName); if (alive) tables.show(d); }
    catch (err) { if (alive) tables.fail(`Your accounts could not be read: ${err instanceof Error ? err.message : String(err)}`); }
  });
  const off = deps.onChange(() => void redraw());
  void redraw();
  return () => { alive = false; off(); };
}

/** The form of a row, or of a new one (`add`: 'hand' or 'goal'). `deps`: worth-forms.js's. */
export function openWorthForm(api, deps, { row = null, add = null }) {
  const from = row?.from ?? add;
  return (from === 'bank' ? openAccountForm : from === 'goal' ? openGoalForm : openHoldingForm)(api, deps, row);
}
