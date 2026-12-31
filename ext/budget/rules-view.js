// Merchants and Rules: which category each merchant goes in, the merchants
// with no rule (the AI sorts them each time), and the rules turned off. Rows,
// menus and the switch are menu-table.js.

import { menuTables } from './menu-table.js';
import { headerSearch } from './header-search.js';
import { openForm } from './drawer.js';

const MATCH = [{ value: 'contains', label: 'Contains' }, { value: 'exact', label: 'Exactly' }, { value: 'regex', label: 'Pattern' }];
const PAST = `SELECT id, merchant, category_id, categorization_source FROM transactions WHERE status = 'confirmed' AND tx_type = 'purchase' AND merchant IS NOT NULL`;

/** { rules, none, off, categories }. `matches` (rule, merchant). A merchant in `none` has the category the AI gave it most. */
export async function readRules(db, matches) {
  const [categories, all, sorted] = await Promise.all([
    db.all('SELECT id, name, color, kind, archived FROM categories ORDER BY sort_order, name'),
    db.all('SELECT * FROM categorization_rules'),
    db.all(`SELECT merchant, category_id, COUNT(*) AS n FROM transactions
             WHERE status = 'confirmed' AND tx_type = 'purchase' AND categorization_source = 'ai' AND merchant IS NOT NULL GROUP BY merchant, category_id`),
  ]);
  const category = (id) => categories.find((c) => c.id === id) || null;
  const rows = all.map((r) => ({ ...r, name: r.pattern, category: category(r.category_id), by: r.auto_created ? 'Learned' : 'You' }));
  const active = rows.filter((r) => r.active), merchants = new Map();
  for (const x of sorted) {
    if (active.some((r) => matches(r, x.merchant))) continue;
    const key = x.merchant.toLowerCase(), m = merchants.get(key) || { id: key, name: x.merchant, said: new Map() };
    m.said.set(x.category_id, (m.said.get(x.category_id) || 0) + Number(x.n));
    merchants.set(key, m);
  }
  const none = [...merchants.values()].map(({ said, ...m }) => ({ ...m, category: category([...said].sort((a, b) => b[1] - a[1])[0][0]) }));
  return { rules: active, none, off: rows.filter((r) => !r.active), categories };
}

/**
 * `deps`: { db, setActions (the header's), matches (rule, merchant), form
 * (rule, or { pattern, category_id } to start one from), openTransactions
 * (filter), changed (), onChange (fn) => unsubscribe, serial (fn) => fn }.
 * Returns the cleanup.
 */
export function renderRules(body, api, deps) {
  const { db, changed } = deps;
  const header = deps.setActions({ tools: [
    { id: 'budget.rules.search', label: 'Search', icon: 'search', command: 'budget.searchRules' },
    { id: 'budget.addRule', label: 'Add Rule…', icon: 'plus', command: 'budget.addRule' },
  ] });
  let alive = true, data = { rules: [], none: [], off: [] }, typed = '';
  const show = () => {
    const want = typed.trim().toLowerCase(), has = (r) => !want || r.name.toLowerCase().includes(want) || !!r.category?.name.toLowerCase().includes(want);
    tables.show({ rules: data.rules.filter(has), none: data.none.filter(has), off: data.off.filter(has) }, want ? 'Nothing matches.' : undefined);
  };
  const search = headerSearch(api, { button: () => header?.querySelector('[data-px-id="budget.rules.search"]'), id: 'budget.rules.searchField', label: 'Search merchants', placeholder: 'Search Merchants',
    onType: (text) => { typed = text; show(); }, onClear: () => { typed = ''; show(); } });

  const quiet = 'budget-ov-muted', now = () => new Date().toISOString();
  const undoable = (message, run, back) => async () => {
    try { await run(); changed(); api.ui.showUndoToast({ message, undo: async () => { await back(); changed(); } }); }
    catch (e) { void api.window?.showErrorMessage?.('Could not save: ' + (e instanceof Error ? e.message : String(e))); }
  };
  const turn = (r, on) => db.run('UPDATE categorization_rules SET active = ?, updated_at = ? WHERE id = ?', [on ? 1 : 0, now(), r.id]);
  const see = (r) => ({ label: 'See Transactions', run: () => deps.openTransactions({ merchant: r.name, everyMonth: true, type: 'all' }) });
  function remove(r) {
    let was = null, carried = [];
    return { label: 'Delete', leaves: true, run: undoable(`${r.name}: Deleted`, async () => {
      was = await db.get('SELECT * FROM categorization_rules WHERE id = ?', [r.id]);
      carried = (await db.all('SELECT id FROM transactions WHERE matched_rule_id = ?', [r.id])).map((t) => t.id);
      await db.run('DELETE FROM categorization_rules WHERE id = ?', [r.id]);
    }, async () => {
      if (!was) return;
      await db.run(`INSERT INTO categorization_rules (${Object.keys(was).join(', ')}) VALUES (${Object.keys(was).map(() => '?').join(', ')})`, Object.values(was));
      await inBatches(carried, (ids, marks) => db.run(`UPDATE transactions SET matched_rule_id = ? WHERE id IN (${marks})`, [r.id, ...ids])); // which rule sorted them
    }) };
  }
  const ruleMenu = (r) => [
    ...(r.match_type === 'regex' ? [] : [see(r)]), // a pattern is not words to look for
    { label: 'Edit…', run: () => deps.form(r) },
    { label: r.active ? 'Turn Off' : 'Turn On', leaves: true, run: undoable(`${r.name}: ${r.active ? 'Off' : 'On'}`, () => turn(r, !r.active), () => turn(r, r.active)) },
    remove(r),
  ];
  const category = (r) => ({ className: 'budget-tx-cat', draw: (cell) => {
    api.ui.createBlock(cell, 'span', { className: 'budget-dot' }).style.background = r.category?.color || 'var(--px-text-faint)';
    api.ui.createBlock(cell, 'span', { className: 'budget-ov-grow', text: r.category?.name || 'No Category' });
  } });
  const columns = [{ id: 'merchant', label: 'Merchant' }, { id: 'category', label: 'Category' }], sort = { by: 'merchant', way: 'asc' }, key = (r) => r.id, className = 'budget-rule-row';
  const rules = { className, key, sort, columns: [...columns, { id: 'by', label: 'Made By' }], cells: (r) => [{ name: true, text: r.name }, category(r), { className: quiet, text: r.by }], menu: ruleMenu };
  const tables = menuTables(api.ui.createBlock(body, 'div'), api, {
    id: 'budget.rules', label: 'What is shown',
    lists: [
      { ...rules, value: 'rules', label: 'Rules', empty: 'No rules yet.' },
      { value: 'none', label: 'No Rule', empty: 'Every merchant has a rule.', className, key, sort, columns, cells: (r) => [{ name: true, text: r.name }, category(r), {}],
        menu: (r) => [see(r), { label: 'Make a Rule…', run: () => deps.form({ pattern: r.name, match_type: 'exact', category_id: r.category?.id ?? '' }) }] },
      { ...rules, value: 'off', label: 'Off', empty: 'No rule is off.' },
    ],
    value: (r, by) => ({ merchant: r.name.toLowerCase(), category: r.category?.name.toLowerCase() ?? null, by: r.by })[by],
  });

  const redraw = deps.serial(async () => {
    if (!alive) return;
    try { data = await readRules(db, deps.matches); if (alive) show(); }
    catch (err) { if (alive) tables.fail(`The rules could not be read: ${err instanceof Error ? err.message : String(err)}`); }
  });
  const page = { search: () => { if (!search.focus()) search.open(typed); } };
  _pages.push(page);
  const off = deps.onChange(() => void redraw());
  void redraw();
  return () => { alive = false; _pages.splice(_pages.indexOf(page), 1); search.dispose(); off(); };
}

/** Runs `run` (ids, their placeholders) over many ids, a few hundred at a time. */
async function inBatches(ids, run) {
  for (let i = 0; i < ids.length; i += 500) { const some = ids.slice(i, i + 500); await run(some, some.map(() => '?').join(',')); }
}

/**
 * The form of a rule: `rule` has an id (edit it) or not (add one, starting from
 * it). `deps`: { db, dropdown (options, value, onChange) => element with
 * `value`, dryRun (probe, purchases, category id, other rules), changed () }.
 */
export async function openRuleForm(api, deps, rule = null) {
  const { db } = deps, edit = !!rule?.id;
  const [categories, all] = await Promise.all([db.all('SELECT id, name, color, kind FROM categories WHERE archived = 0 ORDER BY sort_order, name'), db.all('SELECT * FROM categorization_rules WHERE active = 1')]);
  const others = all.filter((r) => r.id !== rule?.id);
  openForm(api, deps, { id: 'budget.ruleEditor', title: edit ? 'Edit Rule' : 'Add Rule', add: !edit }, (drawer) => {
    const merchant = drawer.input('Merchant', { type: 'text', value: rule?.pattern ?? '' });
    const line = drawer.row();
    const count = () => { clearTimeout(timer); timer = setTimeout(() => void look(), 200); };
    const match = drawer.field('Match', deps.dropdown(MATCH, rule?.match_type ?? 'contains', count), line);
    // A rule sorts what is spent; one that already has another category keeps it to choose.
    const fits = categories.filter((c) => c.kind === 'expense' || c.id === rule?.category_id);
    const category = drawer.field('Category', deps.dropdown([{ value: '', label: 'Choose…' }, ...fits.map((c) => ({ value: c.id, label: c.name, color: c.color }))], rule?.category_id ?? '', count), line);
    let timer = null, past = null, seq = 0;
    const probe = () => ({ pattern: merchant.value.trim(), match_type: match.value });
    const valid = () => { const p = probe(); if (!p.pattern) return false; if (p.match_type !== 'regex') return true; try { new RegExp(p.pattern, 'i'); return true; } catch { return false; } };
    const wouldChange = async () => (valid() && category.value ? deps.dryRun(probe(), await db.all(PAST), category.value, others).ids : []);
    async function look() {
      const mine = ++seq, n = (await wouldChange()).length;
      if (mine !== seq) return;
      const on = !!past?.checked;
      past?.dispose(); past = null; toggleLine.replaceChildren(); toggleLine.hidden = !n;
      if (!n) return;
      const text = `Change ${n} past purchase${n === 1 ? '' : 's'} too`;
      api.ui.createBlock(toggleLine, 'span', { text });
      past = api.ui.createToggle(toggleLine, { id: 'budget.ruleEditor.past', label: text, checked: on });
    }
    const toggleLine = drawer.row();
    toggleLine.className = 'budget-rule-past';
    toggleLine.hidden = true;
    merchant.addEventListener('input', count);
    void look();
    merchant.focus();
    return async (now) => {
      if (!valid()) return merchant;
      if (!category.value) return category;
      const p = probe(), id = rule?.id ?? crypto.randomUUID(), ids = past?.checked ? await wouldChange() : [];
      // One you save is yours: a learned rule no longer gives way.
      if (edit) await db.run('UPDATE categorization_rules SET pattern = ?, match_type = ?, category_id = ?, priority = 100, auto_created = 0, updated_at = ? WHERE id = ?', [p.pattern, p.match_type, category.value, now, id]);
      else await db.run('INSERT INTO categorization_rules (id, pattern, match_type, category_id, priority, auto_created, active, created_at, updated_at) VALUES (?, ?, ?, ?, 100, 0, 1, ?, ?)', [id, p.pattern, p.match_type, category.value, now, now]);
      await inBatches(ids, (some, marks) => db.run(`UPDATE transactions SET category_id = ?, categorization_source = 'rule', matched_rule_id = ?, updated_at = ? WHERE id IN (${marks})`, [category.value, id, now, ...some]));
      return null;
    };
  });
}

// The pages open now, the last one drawn last. Search acts on it; `open` shows the page first when none is.
const _pages = [];
export function registerRuleCommands(api, { open, form }) {
  return [
    api.commands.registerCommand('budget.addRule', () => form(null)),
    api.commands.registerCommand('budget.searchRules', async () => {
      if (!_pages.length) { await open(); for (let i = 0; i < 20 && !_pages.length; i++) await new Promise((r) => setTimeout(r, 50)); }
      _pages[_pages.length - 1]?.search();
    }),
  ];
}
