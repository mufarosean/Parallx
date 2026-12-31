// Subscriptions: one table, found from the charges (subscriptions-find.js)
// with what the user set laid over it (subscriptions-set.js). A row has no
// buttons: its menu (right-click, press and hold, or Enter on the merchant)
// opens its transactions, edits it, or says it is not a subscription.

import { subscriptionTotals, dismissPayee, undismissPayee } from './subscriptions-find.js';
import { readSubscriptions, HOW_OFTEN } from './subscriptions-set.js';
import { menuTables } from './menu-table.js';

const NEXT = { id: 'next', label: 'Next', says: ['soonest first', 'latest first'] };
const LAST = { id: 'last', label: 'Last', first: 'desc', says: ['oldest first', 'newest first'] };
const MERCHANT = { id: 'merchant', label: 'Merchant' };
const REST = [MERCHANT, { id: 'often', label: 'How Often', says: ['most often first', 'least often first'] }, { id: 'amount', label: 'Amount', first: 'desc', says: ['smallest first', 'largest first'], end: true }];
const AMOUNT = 'budget-pl-end budget-num';

/**
 * `deps`: { db, money, day (short date), today () => ISO date, setActions (the
 * header's), openTransactions (filter), form (row), onChange (fn) =>
 * unsubscribe, serial (fn) => fn }. Returns the cleanup.
 */
export function renderSubscriptionsSection(body, api, deps) {
  const { db, money, day, today, onChange, serial } = deps;
  deps.setActions({ tools: [{ id: 'budget.addSubscription', label: 'Add Subscription…', icon: 'plus', command: 'budget.addSubscription' }] });
  const command = (id, ...args) => () => api.commands.executeCommand(id, ...args);
  const cells = (date) => (s) => [{ className: 'budget-ov-muted budget-num', text: day(date(s)) }, { name: true, text: s.name }, { className: 'budget-ov-muted', text: s.cadence }, { className: AMOUNT, text: money(s.cents) }];
  const menu = (s) => [
    { label: 'See Transactions', run: () => deps.openTransactions({ merchant: [...s.spellings].sort((a, b) => a.length - b.length)[0] || s.name, everyMonth: true, type: 'all' }) },
    { label: 'Edit…', run: () => deps.form(s) },
    { label: 'Not a Subscription', leaves: true, run: command('budget.notSubscription', s.key, s.name) },
  ];
  const key = (s) => `${s.key}.${s.setId || s.plan || 'all'}`;
  const tables = menuTables(api.ui.createBlock(body, 'div'), api, {
    id: 'budget.subscriptions', label: 'Subscriptions shown',
    lists: [
      { value: 'active', label: 'Active', empty: 'No subscriptions yet.', className: 'budget-sub-row', columns: [NEXT, ...REST], sort: { by: 'next', way: 'asc' }, cells: cells((s) => s.next), key, menu,
        total: (rows) => [{}, { text: 'Per Month' }, {}, { className: AMOUNT, text: money(subscriptionTotals({ active: rows, lessOften: [] }).monthCents) }] },
      { value: 'stopped', label: 'Stopped', empty: 'Nothing has stopped.', className: 'budget-sub-row', columns: [LAST, ...REST], sort: { by: 'last', way: 'desc' }, cells: cells((s) => s.last), key, menu },
      { value: 'hidden', label: 'Hidden', empty: 'Nothing is hidden.', columns: [MERCHANT], sort: { by: 'merchant', way: 'asc' }, cells: (s) => [{ name: true, text: s.name }], key: (s) => s.key,
        menu: (s) => [{ label: 'Show Again', leaves: true, run: command('budget.showSubscriptionAgain', s.key) }] },
    ],
    value: (s, by) => ({ next: s.next, last: s.last, merchant: s.name.toLowerCase(), often: HOW_OFTEN.findIndex((o) => o.id === s.cadenceId), amount: s.cents })[by],
  });

  let alive = true;
  const redraw = serial(async () => {
    if (!alive) return;
    try {
      const [subs, hidden] = await Promise.all([readSubscriptions(db, today()), db.all('SELECT payee_key AS key, name FROM subscription_dismissals')]);
      if (alive) tables.show({ active: [...subs.active, ...subs.lessOften], stopped: subs.stopped, hidden });
    } catch (err) { if (alive) tables.fail(`Subscriptions could not be read: ${err instanceof Error ? err.message : String(err)}`); }
  });
  const off = onChange(() => void redraw());
  void redraw();
  return () => { alive = false; off(); };
}

/**
 * What a row's menu and the header do, as commands (so they are in the scene
 * and the model's reach): add one, "Not a Subscription" with Undo, and "Show
 * Again". `changed` tells the open views to read again.
 */
export function registerSubscriptionCommands(api, { db, changed, form }) {
  return [
    api.commands.registerCommand('budget.addSubscription', () => form()),
    api.commands.registerCommand('budget.notSubscription', async (key, name) => {
      if (typeof key !== 'string' || !key) return;
      const label = typeof name === 'string' && name ? name : key;
      await dismissPayee(db, key, label);
      changed();
      api.ui.showUndoToast({ message: `${label}: Hidden`, undo: async () => { await undismissPayee(db, key); changed(); } });
    }),
    api.commands.registerCommand('budget.showSubscriptionAgain', async (key) => {
      if (typeof key !== 'string' || !key) return;
      await undismissPayee(db, key);
      changed();
    }),
  ];
}
