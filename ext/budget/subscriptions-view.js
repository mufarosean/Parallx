// Subscriptions: one table, found from the charges (subscriptions-find.js)
// with what the user set laid over it (subscriptions-set.js). A row has no
// buttons: its menu (right-click, press and hold, or Enter on the merchant)
// opens its transactions, edits it, or says it is not a subscription.

import { subscriptionTotals, dismissPayee, undismissPayee } from './subscriptions-find.js';
import { readSubscriptions, HOW_OFTEN } from './subscriptions-set.js';
import { sortRows } from './plan-view.js';

const LISTS = [{ value: 'active', label: 'Active' }, { value: 'stopped', label: 'Stopped' }, { value: 'hidden', label: 'Hidden' }];
const EMPTY = { active: 'No subscriptions yet.', stopped: 'Nothing has stopped.', hidden: 'Nothing is hidden.' };
const NEXT = { id: 'next', label: 'Next', says: ['soonest first', 'latest first'] };
const LAST = { id: 'last', label: 'Last', first: 'desc', says: ['oldest first', 'newest first'] };
const MERCHANT = { id: 'merchant', label: 'Merchant' };
const REST = [MERCHANT, { id: 'often', label: 'How Often', says: ['most often first', 'least often first'] }, { id: 'amount', label: 'Amount', first: 'desc', says: ['smallest first', 'largest first'], end: true }];
const COLUMNS = { active: [NEXT, ...REST], stopped: [LAST, ...REST], hidden: [MERCHANT] };

/**
 * `deps`: { db, money, day (short date), today () => ISO date, setActions (the
 * header's), openTransactions (filter), form (row), onChange (fn) =>
 * unsubscribe, serial (fn) => fn }. Returns the cleanup.
 */
export function renderSubscriptionsSection(body, api, deps) {
  const { db, money, day, today, onChange, serial } = deps;
  deps.setActions({ tools: [{ id: 'budget.addSubscription', label: 'Add Subscription…', icon: 'plus', command: 'budget.addSubscription' }] });
  const root = api.ui.createBlock(body, 'div', { className: 'budget-sub' });
  let which = 'active', alive = true, found = { active: [], stopped: [], hidden: [] };
  const sorts = { active: { by: 'next', way: 'asc' }, stopped: { by: 'last', way: 'desc' }, hidden: { by: 'merchant', way: 'asc' } };
  let keysAt = null; // the row an answer took away: the keys go to the one in its place
  api.ui.createSegmented(root, { id: 'budget.subscriptions.view', ariaLabel: 'Subscriptions shown', items: LISTS, value: which, onChange: (v) => { which = v; paint(); } });
  const table = api.ui.createBlock(root, 'div');
  const value = (s, by) => ({ next: s.next, last: s.last, merchant: s.name.toLowerCase(), often: HOW_OFTEN.findIndex((o) => o.id === s.cadenceId), amount: s.cents })[by];

  function paint() {
    const list0 = table.querySelector('ul');
    const now = list0?.contains(document.activeElement) ? document.activeElement : null;
    const held = now?.getAttribute('data-px-id'), at = now ? [...list0.children].findIndex((li) => li.contains(now)) : keysAt;
    keysAt = null;
    table.replaceChildren();
    const items = sortRows(found[which], sorts[which], value);
    if (!items.length) { api.ui.createBlock(table, 'p', { className: 'budget-ov-muted', text: EMPTY[which] }); if (at != null) root.querySelector('.ui-segmented-control [aria-checked="true"]')?.focus(); return; }
    const cls = `budget-pl-row budget-sub-row${which === 'hidden' ? ' is-hidden' : ''}`;
    api.ui.createSortHeadings(table, { id: 'budget.subscriptions.sort', className: cls, columns: COLUMNS[which], value: sorts[which], onChange: (to) => { sorts[which] = to; rows(); } });
    const list = api.ui.createBlock(table, 'ul', { className: 'budget-pl-rows', attrs: { 'aria-label': LISTS.find((l) => l.value === which).label } });
    const rows = () => { list.replaceChildren(); for (const s of sortRows(found[which], sorts[which], value)) drawRow(list, cls, s); };
    rows();
    if (which === 'active') {
      const total = api.ui.createBlock(table, 'div', { className: `${cls} budget-pl-total` });
      api.ui.createBlock(total, 'span');
      api.ui.createBlock(total, 'span', { text: 'Per Month' });
      api.ui.createBlock(total, 'span');
      api.ui.createBlock(total, 'span', { className: 'budget-pl-end budget-num', text: money(subscriptionTotals({ active: found.active, lessOften: [] }).monthCents) });
    }
    if (at == null) return;
    ((held && list.querySelector(`[data-px-id="${CSS.escape(held)}"]`)) || list.children[Math.min(at, list.children.length - 1)]?.querySelector('.px-record'))?.focus();
  }

  function drawRow(list, cls, s) {
    const li = api.ui.createBlock(list, 'li', { className: cls });
    const cell = (className, text) => api.ui.createBlock(li, 'span', { className, text });
    if (which !== 'hidden') cell('budget-ov-muted budget-num', day(which === 'stopped' ? s.last : s.next));
    const open = (anchor) => menu(li, s, anchor);
    const who = api.ui.createRecord(li, { id: `budget.subscription.${s.key}.${s.setId || s.plan || 'all'}`, label: s.name, className: 'budget-sub-who budget-ov-grow', onOpen: () => open(who) });
    who.setAttribute('aria-haspopup', 'menu');
    api.ui.createBlock(who, 'span', { text: s.name });
    if (which !== 'hidden') { cell('budget-ov-muted', s.cadence); cell('budget-pl-end budget-num', money(s.cents)); }
    li.addEventListener('contextmenu', (e) => { e.preventDefault(); open(e.button === 2 ? { x: e.clientX, y: e.clientY } : who); });
  }

  function menu(li, s, anchor) {
    li.classList.add('is-open');
    // The answer's own row is drawn again: the keys are remembered by place.
    const answer = (run) => () => { keysAt = [...li.parentElement.children].indexOf(li); void run(); };
    const command = (id, ...args) => answer(() => api.commands.executeCommand(id, ...args));
    api.ui.showContextMenu(anchor, which === 'hidden' ? [{ label: 'Show Again', onSelect: command('budget.showSubscriptionAgain', s.key) }] : [
      { label: 'See Transactions', onSelect: () => deps.openTransactions({ merchant: [...s.spellings].sort((a, b) => a.length - b.length)[0] || s.name, everyMonth: true, type: 'all' }) },
      { label: 'Edit…', onSelect: () => { li.querySelector('.px-record')?.focus(); deps.form(s); } },
      { label: 'Not a Subscription', onSelect: command('budget.notSubscription', s.key, s.name) },
    ], { onClose: () => li.classList.remove('is-open') });
  }

  async function draw() {
    if (!alive) return;
    let subs, hidden;
    try { [subs, hidden] = await Promise.all([readSubscriptions(db, today()), db.all('SELECT payee_key AS key, name FROM subscription_dismissals')]); }
    catch (err) {
      if (alive) table.replaceChildren(api.ui.createBlock(null, 'p', { className: 'budget-ov-muted', text: `Subscriptions could not be read: ${err instanceof Error ? err.message : String(err)}` }));
      return;
    }
    if (!alive) return;
    found = { active: [...subs.active, ...subs.lessOften], stopped: subs.stopped, hidden };
    paint();
  }

  const redraw = serial(draw);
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
