// Subscriptions the user set: added by hand, or found and then edited. What
// they said (the name, how often, the next date) holds over what the charges
// say. A charge that arrives moves the next date on and is the price from
// then on. Kept in `subscriptions_set`; the ledger is never changed.

import { findSubscriptions, readSubscriptionRows, readDismissed, undismissPayee, payeeKey, samePayee, isoOf, dayNum, addMonthsIso, STOPPED_SHOWN_DAYS } from './subscriptions-find.js';

/** How often one can be charged, in the form's order. */
export const HOW_OFTEN = [
  { id: 'weekly', label: 'Weekly', days: 7, months: 0, slack: 2, perMonth: 52 / 12 },
  { id: 'monthly', label: 'Monthly', days: 30.4, months: 1, slack: 6, perMonth: 1 },
  { id: 'quarterly', label: 'Every 3 Months', days: 91, months: 3, slack: 12, perMonth: 1 / 3 },
  { id: 'halfyearly', label: 'Every 6 Months', days: 182, months: 6, slack: 15, perMonth: 1 / 6 },
  { id: 'yearly', label: 'Yearly', days: 365, months: 12, slack: 20, perMonth: 1 / 12 },
];
const NEAR_PRICE = 0.25;
const near = (cents, price) => Math.abs(cents - price) <= price * NEAR_PRICE;
// A name typed by hand ("Netflix") is also the bank's longer one ("NETFLIX.COM 866"); its price must be near too.
const isPayee = (key, other, byHand) => samePayee(key, other) || (!!byHand && key.length >= 4 && other.includes(key));

/** One the user set, as Subscriptions shows it today, from the payee's charges (oldest first). */
function shownAs(set, charges, today) {
  const often = HOW_OFTEN.find((o) => o.id === set.cadence);
  const day = Number(set.next_date.slice(8, 10));
  // The nth charge from the date that was set, so the 31st stays the 31st after a short month.
  const date = (n) => (often.months ? addMonthsIso(set.next_date, n * often.months, day) : isoOf(dayNum(set.next_date) + n * often.days));
  const mine = charges.filter((c) => set.plan_cents == null || near(c.cents, set.amount_cents));
  let n = 0, cents = set.amount_cents;
  for (const c of mine) {
    const at = dayNum(c.date);
    if (c.date < set.set_on || at < dayNum(date(n)) - often.slack) continue;
    if (!near(c.cents, cents) && at > dayNum(date(n)) + often.slack) continue; // another purchase from the same payee
    cents = c.cents;
    do n++; while (dayNum(date(n)) - often.slack <= at);
  }
  const late = Math.max(often.slack * 2, often.days * 0.5);
  const overdue = () => dayNum(today) - dayNum(date(n)) > late;
  // One whose charges never reach the ledger goes on by the calendar; it cannot be seen to stop.
  if (!mine.length) while (overdue()) n++;
  return {
    key: mine.length ? payeeKey(mine.at(-1).merchant) : set.payee_key, setId: set.id, plan: set.plan_cents, name: set.name, spellings: [...new Set(charges.map((c) => c.merchant))],
    cents, cadence: often.label, cadenceId: often.id, next: date(n), last: mine.at(-1)?.date ?? null,
    perMonthCents: Math.round(cents * often.perMonth), stopped: overdue(),
  };
}

/** What the charges say (findSubscriptions), with what the user set laid over it. */
export function withSets(found, sets, rows, { dismissed = new Set(), today }) {
  const shown = [], covered = new Set(), all = [...found.active, ...found.lessOften, ...found.stopped];
  for (const set of sets) {
    const charges = rows.filter((r) => r.merchant && r.date && Number(r.cents) > 0 && isPayee(set.payee_key, payeeKey(r.merchant), set.by_hand))
      .map((r) => ({ merchant: String(r.merchant).trim(), date: r.date, cents: Number(r.cents) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const s = shownAs(set, charges, today);
    if ([...dismissed].some((d) => samePayee(d, set.payee_key) || samePayee(d, s.key))) continue;
    for (const f of all) if (isPayee(set.payee_key, f.key, set.by_hand) && (set.plan_cents == null || f.plan === set.plan_cents || near(f.cents, s.cents))) covered.add(f);
    if (!s.stopped || dayNum(today) - dayNum(s.last) <= STOPPED_SHOWN_DAYS) shown.push(s);
  }
  const of = (list, mine) => [...list.filter((f) => !covered.has(f)), ...shown.filter(mine)];
  return {
    active: of(found.active, (s) => !s.stopped && (s.cadenceId === 'monthly' || s.cadenceId === 'weekly')),
    lessOften: of(found.lessOften, (s) => !s.stopped && s.cadenceId !== 'monthly' && s.cadenceId !== 'weekly'),
    stopped: of(found.stopped, (s) => s.stopped),
  };
}

/** The subscriptions as they stand: { active, lessOften, stopped }. */
export async function readSubscriptions(db, today) {
  const [rows, dismissed, sets] = await Promise.all([readSubscriptionRows(db, today), readDismissed(db), db.all('SELECT * FROM subscriptions_set')]);
  return withSets(findSubscriptions(rows, { dismissed, today }), sets, rows, { dismissed, today });
}

/** Keeps what the form says: of `s` (a row of Subscriptions), or a new one. `said`: { name, cents, cadence, next }. */
export async function saveSubscription(db, s, { name, cents, cadence, next }, today) {
  const was = s?.setId ? await db.get('SELECT * FROM subscriptions_set WHERE id = ?', [s.setId]) : null;
  if (was) {
    // One added by hand is known only by what was typed, until a charge of it is seen.
    const retyped = was.by_hand && !s.last;
    await db.run('UPDATE subscriptions_set SET payee_key = ?, plan_cents = ?, name = ?, amount_cents = ?, cadence = ?, next_date = ?, set_on = ? WHERE id = ?',
      [retyped ? payeeKey(name) : was.payee_key, was.by_hand ? cents : was.plan_cents, name, cents, cadence, next, today, was.id]);
    return;
  }
  const key = s ? s.key : payeeKey(name);
  // Adding one says it is a subscription, whatever was said before.
  if (!s) for (const d of await readDismissed(db)) if (isPayee(key, d, true)) await undismissPayee(db, d);
  await db.run('INSERT INTO subscriptions_set (id, payee_key, plan_cents, by_hand, name, amount_cents, cadence, next_date, set_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), key, s ? s.plan ?? null : cents, s ? 0 : 1, name, cents, cadence, next, today]);
}
