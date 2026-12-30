// Transactions: one table, a line each, sorted by any column. The page's
// controls are four icons of one size in its header: search, filter, add and
// more. A filter a link brought (a category, a day) shows beside the month
// until it is let go.

import { TX_VIEWS, TX_SORTS, txViewFor, txParamsOf, txFilterOf, txSortOf } from './places.js';

const MOST = 500;

// What the Category column says of a row, and so what sorting by it orders.
export const CATEGORY_SAID = `CASE WHEN t.status = 'review' THEN 'Needs Review' WHEN t.tx_type = 'transfer' THEN 'Transfer'
  WHEN c.name IS NOT NULL THEN c.name WHEN t.tx_type = 'deposit' THEN 'Income' ELSE NULL END`;
const ACCOUNT_SAID = "COALESCE(NULLIF(a.display_name, ''), a.last_four, t.card_last_four)";

/** ORDER BY for a sort: what has no value comes last either way round, and ties keep the newest first. */
export function txOrderSql({ by, way }) {
  const dir = way === 'asc' ? 'ASC' : 'DESC';
  const text = (sql) => `(${sql}) IS NULL OR (${sql}) = '', LOWER(${sql}) ${dir}`;
  const first = {
    date: `t.transaction_date ${dir}, t.created_at ${dir}`,
    merchant: text('t.merchant'), category: text(CATEGORY_SAID), account: text(ACCOUNT_SAID),
    amount: `ABS(t.amount_cents) ${dir}`,
  }[by];
  return by === 'date' ? first : `${first}, t.transaction_date DESC, t.created_at DESC`;
}

/**
 * `deps`: { db, params, report, setActions (the header's), monthRange,
 * drawMonth (host, key, go), day (short date), amount (row) => { text, tone },
 * accountName (kind, last four), reviewTag (row), openEditor (opts),
 * emptyState (text), onChange (fn) => unsubscribe }. Returns the cleanup.
 */
export function renderTransactions(body, api, deps) {
  const { db, report, monthRange, day } = deps;
  const incoming = txFilterOf(deps.params);
  let view = txViewFor(incoming);
  let monthKey = incoming.monthKey || monthRange().key;
  let categoryId = incoming.categoryId || null;
  let accountId = incoming.accountId || null;
  let dayYmd = incoming.dayYmd || null, toYmd = incoming.toYmd || null;
  let search = incoming.merchant || '';
  // A link for fees only, or purchases only, narrows Spending further.
  let typeOnly = incoming.type === 'purchase' || incoming.type === 'fee' ? incoming.type : null;
  let aiTyped = !!incoming.aiTyped, every = !!incoming.everyMonth;
  let sort = txSortOf(incoming.sort);
  let accounts = [];
  let categoryNames = new Map();
  let alive = true, seq = 0, searchTimer = null, addressTimer = null;
  // The list follows each keystroke; the address takes the search once typing settles, so a search is one step of Back, not one per pause.
  let searchShown = search;

  const root = api.ui.createBlock(body, 'div', { className: 'budget-tx' });

  // ── The header's icons ──
  const header = deps.setActions({ tools: [
    { id: 'budget.tx.search', label: 'Search', icon: 'search', command: 'budget.searchTransactions' },
    { id: 'budget.tx.filter', label: 'Filter', icon: 'list-filter', command: 'budget.filterTransactions' },
    { id: 'budget.addTransaction', label: 'Add Transaction…', icon: 'plus', command: 'budget.addTransaction' },
  ] });
  const tool = (id) => header?.querySelector(`[data-px-id="${id}"]`);
  let field = null;
  function openSearch(focus) {
    const button = tool('budget.tx.search');
    if (!button || field) return;
    const slot = api.ui.createBlock(null, 'span', { className: 'budget-tx-search' });
    button.before(slot);
    button.hidden = true;
    field = api.ui.createInput(slot, { id: 'budget.tx.searchField', label: 'Search merchants', placeholder: 'Search Merchants', value: search });
    const input = slot.querySelector('input');
    input.addEventListener('input', () => {
      search = input.value;
      clearTimeout(searchTimer); searchTimer = setTimeout(() => void refresh(), 150);
      clearTimeout(addressTimer); addressTimer = setTimeout(() => { searchShown = search; report({ q: search.trim() || undefined }); }, 700);
    });
    const close = (keys) => {
      if (!field) return;
      field.dispose(); field = null; slot.remove(); button.hidden = false;
      if (keys) button.focus();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      clearTimeout(searchTimer); clearTimeout(addressTimer);
      search = ''; searchShown = '';
      close(true); void refresh();
    });
    input.addEventListener('blur', () => { if (!input.value.trim()) close(false); });
    if (focus) input.focus();
  }
  function openFilter() {
    const items = () => [
      ...TX_VIEWS.map((v) => ({ label: v.id === 'all' ? 'All Types' : v.label, checked: view === v.id, keepOpen: true, onSelect: () => { view = v.id; typeOnly = null; aiTyped = false; again(); } })),
      { separator: true },
      { label: 'All Accounts', checked: !accountId, keepOpen: true, onSelect: () => { accountId = null; again(); } },
      ...accounts.map((a) => ({ label: a.name, checked: accountId === a.id, keepOpen: true, onSelect: () => { accountId = a.id; again(); } })),
    ];
    const menu = api.ui.createMenu(tool('budget.tx.filter'), { id: 'budget.tx.filterMenu', label: 'Filter', items: items(), menu: { anchorPosition: 'below' } });
    const again = () => { menu.update(items()); void refresh(); };
  }

  // ── The month, and what a link narrowed to ──
  const top = api.ui.createBlock(root, 'div', { className: 'budget-tx-top' });
  const monthHost = api.ui.createBlock(top, 'div', { className: 'budget-ov-month' });
  const everyMonth = api.ui.createBlock(top, 'span', { className: 'budget-ov-month-label budget-tx-allmonths', text: 'Every Month' });
  const narrowed = api.ui.createBlock(top, 'span', { className: 'budget-tx-narrow' });
  const drawMonth = () => deps.drawMonth(monthHost, monthKey, (k) => { monthKey = k; dayYmd = toYmd = null; drawMonth(); void refresh(); });
  function drawNarrowed() {
    narrowed.replaceChildren();
    const chip = (key, label, clear) => api.ui.createFilterChip(narrowed, { id: `budget.tx.narrow.${key}`, label, pressed: true, title: 'Remove This Filter', onToggle: () => { clear(); void refresh(); } });
    if (categoryId) chip('category', categoryNames.get(categoryId) || 'One Category', () => { categoryId = null; });
    if (dayYmd) chip('day', toYmd ? `${day(dayYmd)} to ${day(toYmd)}` : day(dayYmd), () => { dayYmd = toYmd = null; });
    if (typeOnly) chip('type', typeOnly === 'fee' ? 'Fees Only' : 'Purchases Only', () => { typeOnly = null; });
    if (every && view !== 'review') chip('everyMonth', 'Every Month', () => { every = false; });
    if (aiTyped) chip('aiTyped', 'Typed by the AI', () => { aiTyped = false; });
  }

  api.ui.createSortHeadings(root, { id: 'budget.tx.sort', className: 'budget-tx-row', columns: TX_SORTS, value: sort, onChange: (to) => { sort = to; void refresh(); } });
  const list = api.ui.createBlock(root, 'div', { className: 'budget-tx-list' });
  api.ui.createList(list, { id: 'budget.tx.list', label: 'Transactions', rows: () => [...list.children], selected: () => [] });

  async function refresh() {
    if (!alive) return;
    const mine = ++seq;
    const v = TX_VIEWS.find((x) => x.id === view) || TX_VIEWS[0];
    const sortText = `${sort.by}-${sort.way}`;
    report({ view: undefined, month: undefined, category: undefined, account: undefined, day: undefined, to: undefined, q: undefined, only: undefined, every: undefined, ai: undefined, sort: undefined,
      ...txParamsOf({ view, monthKey, categoryId, accountId, dayYmd, toYmd, merchant: searchShown, only: typeOnly, everyMonth: every, aiTyped, sort: sortText }) });
    const range = monthRange(monthKey);
    // Needs Review spans every month, the same rows the sidebar counts.
    const allMonths = every || v.id === 'review';
    monthHost.hidden = allMonths;
    everyMonth.hidden = v.id !== 'review';
    const where = [], params = [];
    const on = (sql, ...values) => { where.push(sql); params.push(...values); };
    if (!allMonths) on('t.transaction_date >= ? AND t.transaction_date <= ?', range.start, range.end);
    if (dayYmd && !allMonths) on('t.transaction_date >= ? AND t.transaction_date <= ?', dayYmd, toYmd || dayYmd);
    if (v.status === 'live') on("t.status IN ('confirmed','review')"); else on('t.status = ?', v.status);
    if (typeOnly) on('t.tx_type = ?', typeOnly);
    if (aiTyped) on("t.tx_type_source = 'ai'");
    else if (v.type === 'spend') on("t.tx_type IN ('purchase','fee')");
    else if (v.type !== 'all') on('t.tx_type = ?', v.type);
    if (categoryId) on('t.category_id = ?', categoryId);
    // A transfer belongs to both its accounts: the one it left and the one it went into.
    if (accountId) on('(t.account_id = ? OR t.counter_account_id = ?)', accountId, accountId);
    // What is typed is matched literally: % and _ are not wildcards.
    if (search.trim()) on("LOWER(t.merchant) LIKE ? ESCAPE '\\'", `%${search.trim().toLowerCase().replace(/[\\%_]/g, (c) => '\\' + c)}%`);
    let rows;
    try {
      const [cats, accs, found] = await Promise.all([
        db.all('SELECT id, name FROM categories'),
        db.all('SELECT id, last_four, kind, display_name FROM accounts WHERE archived = 0 ORDER BY kind, last_four'),
        db.all(`SELECT t.id, t.merchant, t.amount_cents, t.transaction_date, t.status, t.tx_type, t.notes, t.ai_confidence, t.card_last_four,
                       ${CATEGORY_SAID} AS category_said, c.name AS category_name, c.color AS category_color, ${ACCOUNT_SAID} AS account_said, a.last_four AS account_last_four
                  FROM transactions t LEFT JOIN categories c ON c.id = t.category_id LEFT JOIN accounts a ON a.id = t.account_id
                 WHERE ${where.join(' AND ')} ORDER BY ${txOrderSql(sort)} LIMIT ${MOST}`, params)]);
      categoryNames = new Map(cats.map((c) => [c.id, c.name]));
      // An account's last four digits only when its name is not its own.
      const named = accs.map((a) => ({ id: a.id, four: a.last_four, name: a.display_name || deps.accountName(a.kind, a.last_four) }));
      accounts = named.map((a) => ({ id: a.id, name: named.filter((b) => b.name === a.name).length > 1 ? `${a.name} ••${a.four}` : a.name }));
      const twice = new Set(accounts.filter((a) => /••/.test(a.name)).map((a) => named.find((b) => b.id === a.id).name));
      rows = found.map((r) => ({ ...r, account: r.account_said && twice.has(r.account_said) ? `${r.account_said} ••${r.account_last_four}` : r.account_said || '' }));
    } catch (e) {
      if (mine === seq) list.replaceChildren(deps.emptyState('The ledger could not be read: ' + (e instanceof Error ? e.message : String(e))));
      return;
    }
    if (!alive || mine !== seq) return;
    const filtered = view !== 'all' || !!accountId;
    const button = tool('budget.tx.filter');
    if (button) {
      button.classList.toggle('is-on', filtered);
      const words = [view !== 'all' ? v.label : '', accountId ? accounts.find((a) => a.id === accountId)?.name : ''].filter(Boolean).join(', ');
      button.title = words ? `Filter: ${words}` : 'Filter';
      button.setAttribute('aria-label', button.title);
    }
    drawNarrowed();
    drawRows(rows, allMonths, range);
  }

  function drawRows(rows, allMonths, range) {
    // A row with the keys keeps them; one gone from the list (confirmed, deleted) gives them to its neighbour.
    const items = () => [...list.querySelectorAll('[data-tx-id]')];
    const held = list.contains(document.activeElement) ? document.activeElement.dataset.txId : null;
    const heldAt = held ? items().findIndex((b) => b.dataset.txId === held) : -1;
    list.replaceChildren();
    if (!rows.length) {
      const narrow = search.trim() || categoryId || accountId || dayYmd;
      list.appendChild(deps.emptyState(view === 'review' ? 'Nothing is waiting for review.' : `Nothing in ${allMonths ? 'any month' : range.label} ${narrow ? 'matches these filters' : 'here'}.`));
      return;
    }
    for (const r of rows) drawRow(r);
    if (held) (list.querySelector(`[data-tx-id="${CSS.escape(held)}"]`) || items()[Math.min(heldAt, items().length - 1)])?.focus();
    if (rows.length === MOST) api.ui.createBlock(list, 'div', { className: 'budget-ov-faint budget-tx-more', text: `Showing the first ${MOST}. Search or filter to find the others.` });
  }

  function drawRow(r) {
    const review = r.status === 'review';
    const b = api.ui.createRecord(list, { label: r.merchant || 'No Payee', className: 'budget-tx-row budget-tx-item', onOpen: () => void deps.openEditor({ id: r.id, onSaved: refresh }) });
    b.dataset.txId = r.id;
    const cell = (cls, text) => api.ui.createBlock(b, 'span', { className: cls, text });
    cell('budget-ov-muted budget-num', day(r.transaction_date));
    cell('budget-ov-grow', r.merchant || 'No Payee');
    const cat = cell('budget-tx-cat' + (review ? ' budget-tx-warn' : r.tx_type === 'transfer' ? ' budget-ov-muted' : ''));
    if (review) cat.title = deps.reviewTag(r);
    const dot = api.ui.createBlock(cat, 'span', { className: 'budget-dot' + (r.category_said ? '' : ' budget-dot-empty') });
    dot.style.background = review ? 'var(--px-warning)' : !r.category_said ? 'transparent' : (r.tx_type !== 'transfer' && r.category_color) || 'var(--px-text-faint)';
    api.ui.createBlock(cat, 'span', { className: 'budget-ov-grow' + (r.category_said ? '' : ' budget-ov-muted'), text: r.category_said || 'No Category' });
    cell('budget-ov-muted budget-ov-grow', r.account);
    const a = deps.amount(r);
    cell(`budget-num budget-tx-amt is-${a.tone}`, a.text);
  }

  if (search) openSearch(false);
  drawMonth();
  void refresh();
  const off = deps.onChange(() => void refresh());
  const page = { holds: (el) => !!el && (root.contains(el) || !!header?.contains(el)), search: () => (field ? root.ownerDocument.querySelector('.budget-tx-search input')?.focus() : openSearch(true)), filter: openFilter, add: () => void deps.openEditor({ onSaved: refresh }) };
  _pages.push(page);
  return () => { alive = false; _pages.splice(_pages.indexOf(page), 1); clearTimeout(searchTimer); clearTimeout(addressTimer); field?.dispose(); off(); };
}

// The Transactions pages open now, the last one drawn last: a command acts on the one with the keys, else on that one.
const _pages = [];

/** Search, Filter and Add: the header's icons and the command palette run these. `open` shows Transactions first when it is not. */
export function registerTransactionCommands(api, open) {
  const act = (what) => async () => {
    if (!_pages.length) { await open(); for (let i = 0; i < 20 && !_pages.length; i++) await new Promise((r) => setTimeout(r, 50)); }
    (_pages.find((p) => p.holds(document.activeElement)) || _pages[_pages.length - 1])?.[what]();
  };
  return [['searchTransactions', 'search'], ['filterTransactions', 'filter'], ['addTransaction', 'add']].map(([id, what]) => api.commands.registerCommand(`budget.${id}`, act(what)));
}
