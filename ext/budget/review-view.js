// Review: the rows the sync was not sure of, as one table with one question a
// row: what is it? The Category cell holds the app's guess. The check accepts
// it; choosing anything else settles the row at once. Settled, the row leaves,
// with Undo. A category given to a merchant is remembered as a rule.

import { TX_SORTS } from './places.js';
import { sortRows } from './plan-view.js';

const NONE = '__none';

/**
 * What a row is taken for: { verdict, categoryId, label, color }, or null when
 * the app cannot say. `duplicate`: it is flagged as a copy of a row that still
 * counts. `categories`: the active ones.
 */
export function guessOf(r, categories, duplicate) {
  if (duplicate) return { verdict: 'duplicate', categoryId: null, label: 'Duplicate' };
  if (r.tx_type === 'transfer') return { verdict: 'transfer', categoryId: null, label: 'Transfer' };
  const kind = r.tx_type === 'deposit' ? 'income' : 'expense';
  const fits = categories.filter((c) => c.kind === kind);
  const cat = fits.find((c) => c.id === r.category_id) || (kind === 'income' && fits.length === 1 ? fits[0] : null);
  return cat ? { verdict: r.tx_type === 'fee' ? 'fee' : kind === 'income' ? 'deposit' : 'purchase', categoryId: cat.id, label: cat.name, color: cat.color } : null;
}

/** What a row can be, in the list's order; a `group` starts after a line. */
export function choicesFor(r, categories) {
  const of = (kind, verdict) => categories.filter((c) => c.kind === kind).map((c) => ({ verdict, categoryId: c.id, label: c.name }));
  return [
    ...of('expense', r.tx_type === 'fee' ? 'fee' : 'purchase'),
    ...of('income', 'deposit').map((c, i) => ({ ...c, group: i === 0 })),
    { verdict: 'transfer', categoryId: null, label: 'Transfer', group: !categories.some((c) => c.kind === 'income') },
    { verdict: 'ignore', categoryId: null, label: 'Don’t Count It', group: true },
  ];
}

/**
 * `deps`: { db, day (short date), money, reason (row) => words, duplicateOf
 * (notes) => id or null, noAmount (notes), settle (row, choice) => undo (),
 * openEditor (opts), onChange (fn) => unsubscribe, error (text) }.
 */
export function renderReview(body, api, deps) {
  const { db } = deps;
  const root = api.ui.createBlock(body, 'div');
  let sort = { by: 'date', way: 'desc' }, rows = [], categories = [], alive = true, seq = 0;
  const settling = new Set(); // a second press on a row already answered does nothing
  const heads = api.ui.createSortHeadings(root, { id: 'budget.review.sort', className: 'budget-tx-row budget-rv-row', columns: TX_SORTS, value: sort, onChange: (to) => { sort = to; paint(); } });
  const list = api.ui.createBlock(root, 'ul', { className: 'budget-pl-rows', attrs: { 'aria-label': 'To review' } });
  const none = api.ui.createBlock(root, 'p', { className: 'budget-ov-muted', text: 'Nothing to review.' });
  none.hidden = true;
  const value = (r, by) => ({ date: `${r.transaction_date} ${r.created_at || ''}`, merchant: r.merchant?.toLowerCase() || null, category: r.guess?.label.toLowerCase() || null, account: r.account?.toLowerCase() || null, amount: Math.abs(Number(r.amount_cents)) })[by];

  async function load() {
    const [cats, found] = await Promise.all([
      db.all('SELECT id, name, color, kind FROM categories WHERE archived = 0 ORDER BY sort_order, name'),
      db.all(`SELECT t.id, t.merchant, t.amount_cents, t.transaction_date, t.created_at, t.category_id, t.tx_type, t.notes, t.ai_confidence,
                     COALESCE(NULLIF(a.display_name, ''), a.last_four, t.card_last_four) AS account
                FROM transactions t LEFT JOIN accounts a ON a.id = t.account_id WHERE t.status = 'review'`)]);
    const flagged = [...new Set(found.map((r) => deps.duplicateOf(r.notes)).filter(Boolean))];
    // A copy can be hidden only while the row it copies still counts.
    const counts = new Set(flagged.length ? (await db.all(`SELECT id FROM transactions WHERE status IN ('confirmed', 'review') AND id IN (${flagged.map(() => '?').join(',')})`, flagged)).map((r) => r.id) : []);
    return { cats, rows: found.map((r) => ({ ...r, noAmount: deps.noAmount(r.notes), guess: guessOf(r, cats, counts.has(deps.duplicateOf(r.notes))) })) };
  }

  async function draw() {
    if (!alive) return;
    const mine = ++seq;
    let data;
    try { data = await load(); }
    catch (e) { if (alive && mine === seq) { list.replaceChildren(); none.hidden = false; none.textContent = `The ledger could not be read: ${e instanceof Error ? e.message : String(e)}`; } return; }
    if (!alive || mine !== seq) return;
    ({ cats: categories, rows } = data);
    for (const id of [...settling]) if (!rows.some((r) => r.id === id)) settling.delete(id);
    none.textContent = 'Nothing to review.';
    paint();
  }

  function paint() {
    // The keys stay in the same column: on the same row, or the one that took its place.
    const now = list.contains(document.activeElement) ? document.activeElement : null;
    const part = now?.dataset.part, at = now ? [...list.children].findIndex((li) => li.contains(now)) : -1, id = now?.closest('li')?.dataset.txId;
    list.replaceChildren();
    heads.element.hidden = !rows.length; none.hidden = !!rows.length;
    for (const r of sortRows(rows, sort, value)) drawRow(r);
    if (!part) return;
    const li = [...list.children].find((x) => x.dataset.txId === id) || list.children[Math.min(at, list.children.length - 1)];
    const to = li?.querySelector(`[data-part="${part}"]`) || li?.querySelector('[data-part="category"]');
    if (to) to.focus(); else { const title = body.closest('.budget-editor')?.querySelector('.px-page-header__title'); if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); } }
  }

  function drawRow(r) {
    const li = api.ui.createBlock(list, 'li', { className: 'budget-tx-row budget-rv-row budget-pl-row' });
    li.dataset.txId = r.id;
    const name = r.merchant || 'No Payee';
    const edit = () => void deps.openEditor({ id: r.id, onSaved: draw });
    const cell = (cls, text) => api.ui.createBlock(li, 'span', { className: cls, text });
    const press = (cls, part, label, onOpen) => { const b = api.ui.createRecord(li, { id: `budget.review.${part}.${r.id}`, label, className: cls, onOpen }); b.dataset.part = part; b.setAttribute('aria-label', label); return b; };
    cell('budget-ov-muted budget-num', deps.day(r.transaction_date));
    const who = press('budget-rv-who budget-ov-grow', 'merchant', `${name}: open`, edit);
    api.ui.createBlock(who, 'span', { text: name });
    const cat = press('budget-rv-cat', 'category', `${name}: ${r.guess ? r.guess.label : 'choose a category'}`, () => (r.noAmount ? edit() : choose(r, cat)));
    cat.title = deps.reason(r);
    cat.setAttribute('aria-haspopup', r.noAmount ? 'dialog' : 'menu');
    if (r.guess) api.ui.createBlock(cat, 'span', { className: 'budget-dot' }).style.background = r.guess.color || 'var(--px-text-faint)';
    api.ui.createBlock(cat, 'span', { className: 'budget-ov-grow' + (r.guess ? '' : ' budget-ov-muted'), text: r.guess ? r.guess.label : 'Choose…' });
    cell('budget-ov-muted budget-ov-grow', r.account || '');
    // The bank's alert named no amount: it is typed in the transaction itself.
    if (r.noAmount) { const a = press('budget-rv-amount', 'amount', `${name}: enter the amount`, edit); api.ui.createBlock(a, 'span', { className: 'budget-ov-muted', text: 'Enter…' }); }
    else cell('budget-num budget-tx-amt', deps.money(Math.abs(Number(r.amount_cents))));
    if (r.guess && !r.noAmount) {
      const ok = api.ui.createIconButton(li, { id: `budget.review.accept.${r.id}`, icon: 'check', title: `Accept ${r.guess.label}`, command: 'budget.acceptReview', args: [r.id] });
      ok.dataset.part = 'accept';
      ok.setAttribute('aria-label', `Accept ${r.guess.label} for ${name}`);
    }
  }

  function choose(r, anchor) {
    const is = (c) => !!r.guess && r.guess.verdict === c.verdict && (r.guess.categoryId || NONE) === (c.categoryId || NONE);
    const items = choicesFor(r, categories).flatMap((c) => [...(c.group ? [{ separator: true }] : []), { label: c.label, checked: is(c), onSelect: () => void settle(r, c) }]);
    api.ui.createMenu(anchor, { id: 'budget.review.choose', label: `What is ${r.merchant || 'this'}?`, items, menu: { anchorPosition: 'below' } });
  }

  async function settle(r, choice) {
    if (!r || !choice || settling.has(r.id)) return;
    settling.add(r.id);
    try {
      const undo = await deps.settle(r, choice);
      api.ui.showUndoToast({ message: `${r.merchant || 'No Payee'}: ${choice.verdict === 'ignore' ? 'Not Counted' : choice.label}`, undo: async () => { settling.delete(r.id); await undo(); } });
    } catch (e) {
      settling.delete(r.id);
      deps.error('Could not save: ' + (e instanceof Error ? e.message : String(e)));
    }
  }

  const page = { accept: (id) => { const r = rows.find((x) => x.id === id); if (r?.guess && !r.noAmount) void settle(r, r.guess); }, has: (id) => rows.some((x) => x.id === id) };
  _pages.push(page);
  void draw();
  const off = deps.onChange(() => void draw());
  return () => { alive = false; _pages.splice(_pages.indexOf(page), 1); off(); };
}

// The Review pages open now. The check runs a command, on a page that shows the row.
const _pages = [];
export function registerReviewCommands(api) {
  return [api.commands.registerCommand('budget.acceptReview', (id) => _pages.find((p) => p.has(id))?.accept(id))];
}
