// The three forms of Net Worth and Goals: a bank account (its name and kind),
// something owned or owed that is added by hand, and a goal. Notes written
// before these forms were made short stay saved.

import { openDrawer } from './drawer.js';

export const ACCOUNT_KINDS = [{ id: 'checking', label: 'Checking' }, { id: 'savings', label: 'Savings' }, { id: 'credit_card', label: 'Credit Card' }, { id: 'other', label: 'Other' }];
/** What can be added by hand: what is owned, then what is owed. */
export const HOLDING_KINDS = [
  { id: 'cash', label: 'Cash' }, { id: 'investment', label: 'Investments' }, { id: 'real_estate', label: 'Real Estate' }, { id: 'vehicle', label: 'Vehicle' }, { id: 'other_asset', label: 'Other Asset' },
  { id: 'credit', label: 'Credit Card', owed: true }, { id: 'loan', label: 'Loan', owed: true }, { id: 'other_liability', label: 'Other Debt', owed: true },
];
const options = (kinds) => kinds.map((k) => ({ value: k.id, label: k.label }));
const dollars = (cents) => (Math.abs(cents) / 100).toFixed(2);
const centsIn = (input) => Math.round(parseFloat(input.value) * 100);
const MONEY = { type: 'number', step: '0.01', min: '0', placeholder: '0.00' };

/** Opens a form whose `save` returns the field that is missing something, or saves and returns null. */
function form(api, deps, { id, title, add }, build) {
  const drawer = openDrawer(api, { id, title });
  const save = build(drawer);
  let saving = false;
  drawer.answers(add ? title : 'Save', add ? 'plus' : 'check', async () => {
    if (saving) return; // a double click saves once
    saving = true;
    try {
      const missing = await save(new Date().toISOString());
      if (missing) { missing.setAttribute('aria-invalid', 'true'); missing.focus(); return; }
      drawer.close();
      deps.changed();
    } catch (e) { void api.window?.showErrorMessage?.('Could not save: ' + (e instanceof Error ? e.message : String(e))); }
    finally { saving = false; }
  });
}

/**
 * `deps`: { db, dropdown (options, value) => element with `value`, today () =>
 * ISO date, changed (), accountName (kind, last four), isDefaultName (name,
 * last four) }. A name that only says the kind follows it when the kind changes.
 */
export function openAccountForm(api, deps, row) {
  form(api, deps, { id: 'budget.accountEditor', title: 'Edit Account' }, (drawer) => {
    const name = drawer.input('Name', { type: 'text', value: row.name });
    const kind = drawer.field('Kind', deps.dropdown(options(ACCOUNT_KINDS), row.kindId));
    name.focus();
    return async (now) => {
      const was = await deps.db.get('SELECT last_four, kind, display_name FROM accounts WHERE id = ?', [row.id]);
      const typed = name.value.trim(), same = typed === row.name || !typed;
      const next = !same ? typed : !typed || deps.isDefaultName(was.display_name, was.last_four) ? deps.accountName(kind.value, was.last_four) : was.display_name;
      // The kind chosen here is final: the bank's emails do not change it back.
      await deps.db.run(`UPDATE accounts SET display_name = ?, kind = ?${kind.value === was.kind ? '' : ', kind_chosen = 1'}, updated_at = ? WHERE id = ?`, [next, kind.value, now, row.id]);
      return null;
    };
  });
}

export function openHoldingForm(api, deps, row = null) {
  form(api, deps, { id: 'budget.holdingEditor', title: row ? 'Edit Asset or Debt' : 'Add Asset or Debt', add: !row }, (drawer) => {
    const name = drawer.input('Name', { type: 'text', value: row?.name ?? '' });
    const line = drawer.row();
    const kind = drawer.field('Kind', deps.dropdown(options(HOLDING_KINDS), row?.kindId ?? 'cash'), line);
    const amount = drawer.input('Amount', { ...MONEY, value: row ? dollars(row.cents) : '' }, line);
    const asOf = drawer.input('As of', { type: 'date', value: row ? row.asOf ?? '' : deps.today() });
    name.focus();
    return async (now) => {
      const cents = centsIn(amount);
      if (!name.value.trim()) return name;
      if (!(cents >= 0)) return amount;
      const said = [name.value.trim(), HOLDING_KINDS.find((k) => k.id === kind.value).owed ? 'liability' : 'asset', kind.value, cents, asOf.value || null, now];
      if (row) await deps.db.run('UPDATE manual_balances SET name = ?, kind = ?, asset_class = ?, value_cents = ?, as_of_date = ?, updated_at = ? WHERE id = ?', [...said, row.id]);
      else await deps.db.run('INSERT INTO manual_balances (name, kind, asset_class, value_cents, as_of_date, updated_at, id) VALUES (?, ?, ?, ?, ?, ?, ?)', [...said, crypto.randomUUID()]);
      return null;
    };
  });
}

export function openGoalForm(api, deps, row = null) {
  form(api, deps, { id: 'budget.goalEditor', title: row ? 'Edit Goal' : 'Add Goal', add: !row }, (drawer) => {
    const name = drawer.input('Name', { type: 'text', value: row?.name ?? '' });
    const line = drawer.row();
    const saved = drawer.input('Saved so far', { ...MONEY, value: row ? dollars(row.saved) : '' }, line);
    const target = drawer.input('Target', { ...MONEY, value: row ? dollars(row.target) : '' }, line);
    const by = drawer.input('By', { type: 'date', value: row?.by ?? '' });
    name.focus();
    return async (now) => {
      const has = saved.value.trim() ? centsIn(saved) : 0, wants = centsIn(target);
      if (!name.value.trim()) return name;
      if (!(has >= 0)) return saved;
      if (!(wants > 0)) return target;
      const said = [name.value.trim(), has, wants, by.value || null, now];
      if (row) await deps.db.run('UPDATE goals SET name = ?, current_cents = ?, target_cents = ?, target_date = ?, updated_at = ? WHERE id = ?', [...said, row.id]);
      else await deps.db.run('INSERT INTO goals (name, current_cents, target_cents, target_date, updated_at, id) VALUES (?, ?, ?, ?, ?, ?)', [...said, crypto.randomUUID()]);
      return null;
    };
  });
}
