// Subscriptions: what charges a steady price on a steady schedule, found
// from the charges (subscriptions-find.js). The totals first, then Active,
// Less often and Stopped. "Not a Subscription" hides a payee for good (with
// Undo, and a list to bring it back); it is not the same as Stopped, which
// is a subscription that ended.

import { findSubscriptions, subscriptionTotals, readSubscriptionRows, readDismissed, dismissPayee, undismissPayee } from './subscriptions-find.js';

const TABS = [
  { value: 'active', label: 'Active' },
  { value: 'lessOften', label: 'Less often' },
  { value: 'stopped', label: 'Stopped' },
  { value: 'hidden', label: 'Not subscriptions' },
];

/**
 * `deps`: { db, fmt (money), day (short date), today () => ISO date,
 * onChange (fn) => unsubscribe, serial (fn) => fn }. Returns the cleanup.
 */
export function renderSubscriptionsSection(body, api, deps) {
  const { db, fmt, day, today, onChange, serial } = deps;
  const root = api.ui.createBlock(body, 'div', { className: 'budget-sub' });
  let tab = 'active';
  let alive = true;
  let found = null;
  let listHost = null;
  let redraw = () => {};

  function drawRow(list, s, stopped) {
    const row = api.ui.createBlock(list, 'li', { className: 'budget-sub-row' });
    api.ui.createSurface(row, { id: 'budget.subscription', owner: 'budget', label: s.name, instance: `${s.key}:${s.cents}` });
    const who = api.ui.createBlock(row, 'div', { className: 'budget-sub-who' });
    api.ui.createBlock(who, 'span', { className: 'budget-sub-name', text: s.name });
    const notes = [];
    if (s.spellings.length > 1) notes.push({ text: `Also charged as ${s.spellings.filter((x) => x !== s.name).join(', ')}` });
    if (s.rise) notes.push({ text: `Up from ${fmt(s.rise.fromCents)} in ${s.rise.month}`, cls: 'budget-sub-rise' });
    if (s.varies) notes.push({ text: `Varies ${fmt(s.varies.loCents)} to ${fmt(s.varies.hiCents)}` });
    for (const n of notes) api.ui.createBlock(who, 'span', { className: 'budget-ov-faint' + (n.cls ? ' ' + n.cls : ''), text: n.text });
    api.ui.createBlock(row, 'span', { className: 'budget-num budget-sub-price', text: fmt(s.cents) });
    api.ui.createBlock(row, 'span', { className: 'budget-ov-muted', text: s.cadence });
    api.ui.createBlock(row, 'span', { className: 'budget-ov-muted budget-num', text: stopped ? `Last ${day(s.last)}` : `Next ${day(s.next)}` });
    const not = api.ui.createButton(row, { id: 'budget.subscription.notSubscription', label: 'Not a Subscription', icon: 'eye-off', kind: 'ghost', size: 'sm', title: `Never show ${s.name} here again`, command: 'budget.notSubscription', args: [s.key, s.name] });
    not.setAttribute('aria-label', `Not a Subscription: ${s.name}`);
  }

  // The chosen tab's rows; switching tabs redraws only these, so focus stays on the tabs.
  function drawList() {
    if (!listHost || !found) return;
    listHost.replaceChildren();
    const items = found[tab];
    if (tab === 'hidden') {
      if (!items.length) { api.ui.createBlock(listHost, 'p', { className: 'budget-ov-faint', text: 'Nothing hidden. Not a Subscription on a row puts it here.' }); return; }
      const list = api.ui.createBlock(listHost, 'ul', { className: 'budget-sub-list', attrs: { 'aria-label': 'Not subscriptions' } });
      for (const h of items) {
        const row = api.ui.createBlock(list, 'li', { className: 'budget-sub-row is-hidden' });
        api.ui.createSurface(row, { id: 'budget.subscriptionHidden', owner: 'budget', label: h.name, instance: h.payee_key });
        api.ui.createBlock(row, 'span', { className: 'budget-sub-name', text: h.name });
        const back = api.ui.createButton(row, { id: 'budget.subscription.showAgain', label: 'Show Again', icon: 'eye', kind: 'ghost', size: 'sm', title: `Show ${h.name} on Subscriptions again`, command: 'budget.showSubscriptionAgain', args: [h.payee_key] });
        back.setAttribute('aria-label', `Show Again: ${h.name}`);
      }
      return;
    }
    if (!items.length) {
      api.ui.createBlock(listHost, 'p', {
        className: 'budget-ov-faint',
        text: tab === 'active' ? 'No monthly charge at a steady price yet. One shows after three months of it.'
          : tab === 'lessOften' ? 'Nothing charged every three months or yearly at a steady price.'
            : 'No subscription has stopped in the last year.',
      });
      return;
    }
    const list = api.ui.createBlock(listHost, 'ul', { className: 'budget-sub-list', attrs: { 'aria-label': TABS.find((t) => t.value === tab).label } });
    for (const s of items) drawRow(list, s, tab === 'stopped');
  }

  async function draw() {
    if (!alive) return;
    let hidden;
    try {
      const [rows, dismissed] = await Promise.all([readSubscriptionRows(db, today()), readDismissed(db)]);
      found = findSubscriptions(rows, { dismissed, today: today() });
      hidden = await db.all(`SELECT payee_key, name FROM subscription_dismissals ORDER BY name`);
      found.hidden = hidden;
    } catch (err) {
      root.replaceChildren();
      api.ui.createEmptyState(root, { icon: 'repeat', headline: 'Subscriptions could not be read.', hint: err instanceof Error ? err.message : String(err) });
      return;
    }
    if (!alive) return;
    root.replaceChildren();
    const totals = subscriptionTotals(found);
    const count = found.active.length + found.lessOften.length;
    const head = api.ui.createBlock(root, 'div', { className: 'budget-ov-card budget-sub-totals' });
    const top = api.ui.createBlock(head, 'div', { className: 'budget-ov-left' });
    api.ui.createBlock(top, 'span', { className: 'budget-ov-big budget-num', text: fmt(totals.monthCents) });
    api.ui.createBlock(top, 'span', { className: 'budget-ov-muted', text: 'a month' });
    api.ui.createBlock(top, 'span', { className: 'budget-ov-faint budget-num', text: `${fmt(totals.yearCents)} a year, ${count} subscription${count === 1 ? '' : 's'}` });

    api.ui.createSegmented(root, {
      id: 'budget.subscriptions.view', ariaLabel: 'Subscriptions shown',
      items: TABS.map((t) => ({ value: t.value, label: `${t.label} ${found[t.value].length}` })),
      value: tab, onChange: (v) => { tab = v; drawList(); },
    });
    listHost = api.ui.createBlock(root, 'div', { className: 'budget-sub-body' });
    drawList();
    api.ui.createBlock(root, 'p', { className: 'budget-ov-faint', text: 'Found from your charges: the same price on a steady schedule. Bills such as utilities, the mortgage and insurance are in Plan.' });
  }

  redraw = serial(draw);
  const off = onChange(() => void redraw());
  void redraw();
  return () => { alive = false; off(); };
}

/**
 * The row actions, as commands (so they are in the scene and the model's
 * reach, not only on the row): "Not a Subscription" with Undo, and "Show
 * Again". `changed` tells the open views to read again.
 */
export function registerSubscriptionCommands(api, { db, changed }) {
  return [
    api.commands.registerCommand('budget.notSubscription', async (key, name) => {
      if (typeof key !== 'string' || !key) return;
      const label = typeof name === 'string' && name ? name : key;
      await dismissPayee(db, key, label);
      changed();
      api.ui.showUndoToast({ message: `${label} is not shown as a subscription`, undo: async () => { await undismissPayee(db, key); changed(); } });
    }),
    api.commands.registerCommand('budget.showSubscriptionAgain', async (key) => {
      if (typeof key !== 'string' || !key) return;
      await undismissPayee(db, key);
      changed();
    }),
  ];
}
