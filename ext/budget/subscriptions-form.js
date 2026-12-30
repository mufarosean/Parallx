// The form of one subscription: merchant, amount, how often, next charge.
// Adding one and editing any row, found or added, are the same form.

import { openDrawer } from './drawer.js';
import { HOW_OFTEN, saveSubscription } from './subscriptions-set.js';

/** `deps`: { db, dropdown (options, value) => element with `value`, today () => ISO date, changed () }. `s`: the row to edit, or none to add. */
export function openSubscriptionForm(api, deps, s = null) {
  const drawer = openDrawer(api, { id: 'budget.subscriptionEditor', title: s ? 'Edit Subscription' : 'Add Subscription' });
  const merchant = drawer.input('Merchant', { type: 'text', value: s?.name ?? '' });
  const row = drawer.row();
  const amount = drawer.input('Amount', { type: 'number', step: '0.01', min: '0', placeholder: '0.00', value: s ? (s.cents / 100).toFixed(2) : '' }, row);
  const often = drawer.field('How often', deps.dropdown(HOW_OFTEN.map((o) => ({ value: o.id, label: o.label })), s?.cadenceId ?? 'monthly'), row);
  const next = drawer.input('Next charge', { type: 'date', value: s?.next ?? '' });
  let saving = false;
  async function save() {
    if (saving) return; // a double click saves once
    const name = merchant.value.trim(), cents = Math.round(parseFloat(amount.value) * 100);
    const missing = !name ? merchant : !(cents > 0) ? amount : !next.value ? next : null;
    if (missing) { missing.setAttribute('aria-invalid', 'true'); missing.focus(); return; }
    saving = true;
    try {
      await saveSubscription(deps.db, s, { name, cents, cadence: often.value, next: next.value }, deps.today());
      drawer.close();
      deps.changed();
    } catch (e) {
      saving = false;
      void api.window?.showErrorMessage?.('Could not save: ' + (e instanceof Error ? e.message : String(e)));
    }
  }
  drawer.answers(s ? 'Save' : 'Add Subscription', s ? 'check' : 'plus', () => void save());
  merchant.focus();
}
