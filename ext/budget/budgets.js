// What a category's budget is in a month: the last one set for that month or
// an earlier one, so a budget holds until it is changed and the months before
// stay as they were; else the category's own (Categories); else none (null).
// One rule, read by the Overview, Plan, Categories and the chat tools.

/** SQL for the budget (cents) of category `c` in a month; it takes the month's key twice. What rolled over counts in its own month only. */
export const BUDGET_OF_MONTH = `COALESCE((SELECT b.limit_cents + CASE WHEN b.month_key = ? THEN COALESCE(b.rollover_cents, 0) ELSE 0 END
  FROM budgets b WHERE b.category_id = c.id AND b.month_key <= ? ORDER BY b.month_key DESC LIMIT 1), c.monthly_limit_cents)`;

/** A category's budget in a month, in cents, or null for none. */
export async function budgetOfMonth(db, categoryId, monthKey) {
  const r = await db.get(`SELECT ${BUDGET_OF_MONTH} AS cents FROM categories c WHERE c.id = ?`, [monthKey, monthKey, categoryId]);
  return r?.cents == null ? null : Number(r.cents);
}

/** Sets a category's budget from a month on, until one set for a later month. */
export async function setBudgetFrom(db, categoryId, cents, monthKey) {
  const at = new Date().toISOString();
  await db.run(
    `INSERT INTO budgets (id, category_id, month_key, limit_cents, rollover_cents, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(category_id, month_key) DO UPDATE SET limit_cents = excluded.limit_cents, updated_at = excluded.updated_at`,
    [crypto.randomUUID(), categoryId, monthKey, cents, at, at]);
}
