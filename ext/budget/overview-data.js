// What the Overview shows, read from the ledger: the balances of the
// checking and savings accounts first, then the month's spending against the
// plan. Pure reads; the drawing is overview-view.js.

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

/**
 * The balances of the checking accounts together, and of the savings accounts,
 * as the bank last stated them: `cents` on `asOf`, and `line`, each day in
 * [from, asOf] a balance was stated ({ date, cents }), opening with what was
 * held as `from` began. A kind with no account, or no balance yet, is left
 * out. Credit cards are not balances.
 */
export async function readBalances(db, { from, asOf }) {
  const rows = await db.all(
    `SELECT a.id, a.kind, s.balance_cents AS cents, s.snapshot_date AS date FROM accounts a
       JOIN balance_snapshots s ON s.account_id = a.id OR (s.account_id IS NULL AND s.account_last_four = a.last_four)
      WHERE COALESCE(a.archived, 0) = 0 AND a.kind IN ('checking', 'savings') AND s.snapshot_date <= ?
      ORDER BY s.snapshot_date, s.created_at`, [asOf]);
  const out = {};
  for (const kind of ['checking', 'savings']) {
    const held = new Map(); // account → its last stated balance
    const days = new Map();
    const total = () => [...held.values()].reduce((a, c) => a + c, 0);
    for (const r of rows) {
      if (r.kind !== kind) continue;
      held.set(r.id, Number(r.cents));
      days.set(r.date < from ? from : r.date, total());
    }
    if (held.size) out[kind] = { cents: total(), line: [...days].map(([date, cents]) => ({ date, cents })) };
  }
  return out;
}

/** What was spent and what was kept (money in less spending; a transfer is neither), month by month. `months`: [{ key, start, end }]. */
export async function readMonths(db, months) {
  if (!months.length) return [];
  const rows = await db.all(
    `SELECT substr(transaction_date, 1, 7) AS k,
            SUM(CASE WHEN tx_type IN ('purchase', 'fee') THEN amount_cents ELSE 0 END) AS spent,
            SUM(CASE WHEN tx_type = 'deposit' THEN ABS(amount_cents) ELSE 0 END) AS came
       FROM transactions WHERE status = 'confirmed' AND transaction_date >= ? AND transaction_date <= ? GROUP BY k`,
    [months[0].start, months[months.length - 1].end]);
  const by = new Map(rows.map((r) => [r.k, r]));
  return months.map((m) => {
    const r = by.get(m.key);
    const spentCents = Number(r?.spent) || 0;
    return { key: m.key, spentCents, netCents: (Number(r?.came) || 0) - spentCents };
  });
}

/** The categories the Overview shows, always in the Categories page's order: the ones chosen (`chosen`, ids), or until any are, the eight with the largest budget. */
export function shownCategories(categories, chosen, most = 8) {
  const ids = new Set(Array.isArray(chosen) ? chosen : [...categories].filter((c) => c.planCents > 0 || c.spentCents > 0)
    .sort((a, b) => b.planCents - a.planCents || b.spentCents - a.spentCents).slice(0, most).map((c) => c.id));
  return categories.filter((c) => ids.has(c.id));
}

/** Every spending category, in the Categories page's order, with its budget and spending this month (`plan` from readPlanProgress). */
export async function readCategories(db, plan) {
  const rows = await db.all(`SELECT id, name FROM categories WHERE COALESCE(archived, 0) = 0 AND kind = 'expense' ORDER BY sort_order, name`);
  return rows.map((c) => ({ id: c.id, name: c.name, planCents: plan.byCategory.get(c.id)?.planCents ?? 0, spentCents: plan.byCategory.get(c.id)?.spentCents ?? 0 }));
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
