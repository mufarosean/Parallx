// What the Overview shows, read from the ledger: the balances of the
// checking and savings accounts first, then the month's spending against the
// plan. Pure reads; the drawing is overview-view.js.

import { bankDaysForAccount } from './bank-ledger.js';

const PLAN_ROUND_CENTS = 1000; // a seeded plan line is rounded to $10
const PLAN_SEED_MONTHS = 3;

/** The plan a category gets from its spending in its last three full months: the average, rounded to $10. One rule for the Overview and Plan's suggestion. */
export function seedPlanCents(threeMonthsCents) {
  return Math.round(Math.max(0, Number(threeMonthsCents) || 0) / PLAN_SEED_MONTHS / PLAN_ROUND_CENTS) * PLAN_ROUND_CENTS;
}

function monthStartOf(iso) { return iso.slice(0, 7) + '-01'; }
function addMonths(monthStart, n) {
  const y = Number(monthStart.slice(0, 4)); const m = Number(monthStart.slice(5, 7)) - 1 + n;
  const d = new Date(Date.UTC(y, m, 1));
  return d.toISOString().slice(0, 10);
}

async function snapshotOnOrBefore(db, acc, iso, strict = false) {
  return db.get(
    `SELECT balance_cents, snapshot_date FROM balance_snapshots
      WHERE (account_id = ? OR (account_id IS NULL AND account_last_four = ?)) AND snapshot_date ${strict ? '<' : '<='} ?
      ORDER BY snapshot_date DESC, created_at DESC LIMIT 1`,
    [acc.id, acc.last_four, iso],
  );
}

/**
 * One card per checking or savings account: the balance the bank last
 * stated on or before `asOf`, the date it stated it, the change since the
 * last balance before the month began, and the month-end balances of the
 * three months before, for a small line. Credit cards are left out.
 */
export async function readBalanceCards(db, { monthStart, asOf }) {
  const accounts = await db.all(
    `SELECT id, last_four, display_name, kind FROM accounts
      WHERE COALESCE(archived, 0) = 0 AND kind IN ('checking', 'savings')
      ORDER BY CASE kind WHEN 'checking' THEN 0 ELSE 1 END, last_four`,
  );
  const cards = [];
  for (const acc of accounts) {
    const now = await snapshotOnOrBefore(db, acc, asOf);
    if (!now) continue;
    const before = await snapshotOnOrBefore(db, acc, monthStart, true);
    const line = [];
    for (let k = PLAN_SEED_MONTHS; k >= 1; k--) {
      const s = await snapshotOnOrBefore(db, acc, addMonths(monthStart, 1 - k), true);
      if (s) line.push(Number(s.balance_cents));
    }
    line.push(Number(now.balance_cents));
    cards.push({
      accountId: acc.id, name: acc.display_name || acc.last_four, lastFour: acc.last_four, kind: acc.kind,
      balanceCents: Number(now.balance_cents), asOf: now.snapshot_date,
      changeCents: before ? Number(now.balance_cents) - Number(before.balance_cents) : null,
      sinceDate: before ? before.snapshot_date : null,
      line,
    });
  }
  return cards;
}

/** The days in [start, end] whose ledger does not match the bank's summary, over the cards' accounts (`offBy`: per account). */
export async function readBankDaysOff(db, cards, { start, end }) {
  let checked = 0;
  const off = [];
  const offBy = {};
  for (const c of cards) {
    for (const d of await bankDaysForAccount(db, c.accountId)) {
      if (d.date < start || d.date > end) continue;
      checked++;
      if (!d.matches) { off.push(d.date); (offBy[c.accountId] ||= []).push(d.date); }
    }
  }
  return { checked, off: [...new Set(off)].sort(), offBy };
}

/**
 * The month's spending against the plan. A category's plan is the limit
 * Plan › Limits set for this month (with what rolled over), else its default
 * monthly limit, else the average of its last three full months of confirmed
 * spending rounded to $10 (`seeded`). A month set to 0 is planned at 0.
 * Spending is confirmed purchases and fees in the month.
 */
export async function readPlanProgress(db, { start, end }) {
  const seedFrom = addMonths(monthStartOf(start), -PLAN_SEED_MONTHS);
  const cats = await db.all(
    `SELECT c.id, c.name, COALESCE(b.limit_cents, c.monthly_limit_cents) AS limit_cents, COALESCE(b.rollover_cents, 0) AS rollover,
            COALESCE((SELECT SUM(t.amount_cents) FROM transactions t WHERE t.category_id = c.id AND t.status = 'confirmed'
                       AND t.tx_type IN ('purchase', 'fee') AND t.transaction_date >= ? AND t.transaction_date <= ?), 0) AS spent,
            COALESCE((SELECT SUM(t.amount_cents) FROM transactions t WHERE t.category_id = c.id AND t.status = 'confirmed'
                       AND t.tx_type IN ('purchase', 'fee') AND t.transaction_date >= ? AND t.transaction_date < ?), 0) AS past
       FROM categories c LEFT JOIN budgets b ON b.category_id = c.id AND b.month_key = ?
      WHERE COALESCE(c.archived, 0) = 0 AND c.kind = 'expense'`,
    [start, end, seedFrom, monthStartOf(start), start.slice(0, 7)],
  );
  const rows = [];
  for (const c of cats) {
    const seeded = c.limit_cents == null;
    const plan = seeded
      ? seedPlanCents(c.past)
      : Number(c.limit_cents) + (Number(c.rollover) || 0);
    const spent = Math.max(0, Number(c.spent));
    if (plan <= 0 && spent <= 0) continue;
    rows.push({ categoryId: c.id, name: c.name, planCents: plan, spentCents: spent, seeded });
  }
  const planCents = rows.reduce((a, r) => a + r.planCents, 0);
  const spentCents = rows.reduce((a, r) => a + r.spentCents, 0);
  const used = (r) => (r.planCents > 0 ? r.spentCents / r.planCents : Infinity);
  const busy = rows.filter((r) => r.spentCents > 0).sort((a, b) => used(b) - used(a) || b.spentCents - a.spentCents);
  return {
    planCents, spentCents, leftCents: planCents - spentCents,
    anySeeded: rows.some((r) => r.seeded),
    busy, quiet: rows.length - busy.length,
    byCategory: new Map(rows.map((r) => [r.categoryId, r])),
  };
}

/** The share of the month gone by `today` (1 on or after its last day, 0 before it starts). */
export function monthShare({ start, end }, today) {
  if (today < start) return 0;
  if (today >= end) return 1;
  const day = Number(today.slice(8, 10));
  const days = Number(end.slice(8, 10));
  return day / days;
}
