// Categories: each with its color and kind, and the ones hidden. What each
// gets a month is set in Plan. Rows, menus and the switch are menu-table.js.

import { menuTables } from './menu-table.js';
import { openForm } from './drawer.js';

const KINDS = [{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }];
/** The order the colors are offered in. They are the ones a new ledger's categories have (`deps.colors`). */
const HUES = ['Green', 'Teal', 'Blue', 'Violet', 'Purple', 'Pink', 'Red', 'Orange', 'Yellow', 'Brown', 'Gray'];
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * `deps`: { db, setActions (the header's), form (category), openTransactions
 * (filter), changed (), onChange (fn) => unsubscribe, serial (fn) => fn }.
 * Returns the cleanup.
 */
export function renderCategories(body, api, deps) {
  const { db, changed } = deps;
  deps.setActions({ tools: [{ id: 'budget.addCategory', label: 'Add Category…', icon: 'plus', command: 'budget.addCategory' }] });
  const setHidden = async (c, on) => { await db.run('UPDATE categories SET archived = ? WHERE id = ?', [on ? 1 : 0, c.id]); changed(); };
  const failed = (e) => void api.window?.showErrorMessage?.('Could not save: ' + (e instanceof Error ? e.message : String(e)));
  const hide = async (c) => {
    try { await setHidden(c, true); api.ui.showUndoToast({ message: `${c.name}: Hidden`, undo: () => setHidden(c, false) }); } catch (e) { failed(e); }
  };
  const list = {
    key: (c) => c.id, className: 'budget-cat-row', sort: { by: 'name', way: 'asc' }, columns: [{ id: 'name', label: 'Name' }, { id: 'kind', label: 'Kind' }],
    cells: (c) => [{ name: true, text: c.name, color: c.color || 'var(--px-text-faint)' }, { className: 'budget-ov-muted', text: KINDS.find((k) => k.value === c.kind)?.label ?? '' }],
  };
  const tables = menuTables(api.ui.createBlock(body, 'div'), api, {
    id: 'budget.categories', label: 'Categories shown',
    lists: [
      { ...list, value: 'active', label: 'Active', empty: 'No categories yet.', menu: (c) => [
        { label: 'See Transactions', run: () => deps.openTransactions({ categoryId: c.id, everyMonth: true, type: 'all' }) },
        { label: 'Edit…', run: () => deps.form(c) },
        { label: 'Hide', leaves: true, run: () => hide(c) }] },
      { ...list, value: 'hidden', label: 'Hidden', empty: 'Nothing is hidden.', menu: (c) => [{ label: 'Show Again', leaves: true, run: () => setHidden(c, false).catch(failed) }] },
    ],
    value: (c, by) => c[by].toLowerCase(),
  });

  let alive = true;
  const redraw = deps.serial(async () => {
    if (!alive) return;
    try {
      const all = await db.all('SELECT id, name, color, kind, archived FROM categories');
      if (alive) tables.show({ active: all.filter((c) => !c.archived), hidden: all.filter((c) => c.archived) });
    } catch (err) { if (alive) tables.fail(`The categories could not be read: ${err instanceof Error ? err.message : String(err)}`); }
  });
  const off = deps.onChange(() => void redraw());
  void redraw();
  return () => { alive = false; off(); };
}

/** The form of a category, or of a new one. `deps`: { db, dropdown (options, value) => element with `value`, colors ([{ hue, color }]), changed () }. */
export function openCategoryForm(api, deps, c = null) {
  openForm(api, deps, { id: 'budget.categoryEditor', title: c ? 'Edit Category' : 'Add Category', add: !c }, (drawer) => {
    const name = drawer.input('Name', { type: 'text', value: c?.name ?? '' });
    const kind = drawer.field('Kind', deps.dropdown(KINDS, c?.kind ?? 'expense'));
    // Not a <label>: a press on its word would choose the first color.
    const part = api.ui.createBlock(drawer.form, 'div', { className: 'budget-field' });
    api.ui.createBlock(part, 'span', { className: 'budget-field-label', text: 'Color' });
    const own = /^#[0-9a-f]{6}$/i.test(c?.color ?? '') ? c.color.toLowerCase() : null;
    const offered = HUES.map((hue) => [hue, deps.colors.find((c) => c.hue === hue).color]);
    const colors = own && !offered.some(([, hex]) => hex === own) ? [...offered, ['Its Own Color', own]] : offered;
    const color = api.ui.createChoiceGrid(part, { id: 'budget.categoryEditor.color', label: 'Color', variant: 'swatch', items: colors.map(([label, hex]) => ({ value: hex, label, rgb: rgbOf(hex) })), value: own ?? offered[0][1] });
    name.focus();
    return async () => {
      const said = name.value.trim();
      if (!said) return name;
      const same = await deps.db.get('SELECT archived FROM categories WHERE LOWER(name) = LOWER(?) AND id <> ?', [said, c?.id ?? '']);
      if (same) throw new Error(`there is already a category named “${said}”${same.archived ? ', under Hidden' : ''}.`);
      if (c) await deps.db.run('UPDATE categories SET name = ?, kind = ?, color = ? WHERE id = ?', [said, kind.value, color.value, c.id]);
      else await deps.db.run("INSERT INTO categories (id, name, color, icon, kind, sort_order) SELECT ?, ?, ?, 'circle', ?, COALESCE(MAX(sort_order), 0) + 10 FROM categories", [crypto.randomUUID(), said, color.value, kind.value]);
      return null;
    };
  });
}
