// @vitest-environment jsdom
// Plan: a budget holds from the month it is set in until it is changed, for
// every reader; and what Budgets, Bills and Trends show.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { budgetOfMonth, setBudgetFrom } from '../../ext/budget/budgets.js';
// @ts-expect-error plain JS module
import { readBudgets, readBills, readWhereItWent, sortRows } from '../../ext/budget/plan-view.js';

function ledger() {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const sdb = new DatabaseSync(':memory:');
  const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
  for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
  sdb.exec(`DELETE FROM categories; INSERT INTO categories (id, name, kind, monthly_limit_cents, sort_order) VALUES ('d', 'Dining', 'expense', 30000, 1), ('u', 'Utilities', 'expense', NULL, 2), ('p', 'Pay', 'income', NULL, 0)`);
  const db = { get: async (q: string, p: any[] = []) => sdb.prepare(q).get(...p), all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p), run: async (q: string, p: any[] = []) => sdb.prepare(q).run(...p) };
  let n = 0;
  const spend = (merchant: string, cents: number, date: string, cat: string | null = null, type = 'purchase', status = 'confirmed') =>
    sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, source, category_id, created_at, updated_at) VALUES (?,?,?,?,?,?,'manual',?,?,?)`).run(`t${n++}`, merchant, cents, date, status, type, cat, date, date);
  return { sdb, db, spend };
}
const month = (key: string) => ({ key, start: `${key}-01`, end: `${key}-31` });

describe('a budget', () => {
  it('holds from its month on until changed; earlier months stay; a later change stays', async () => {
    const { db } = ledger();
    const over = async () => Promise.all(['2026-10', '2026-11', '2026-12', '2027-01', '2027-06'].map((m) => budgetOfMonth(db, 'd', m)));
    expect(await over()).toEqual([30000, 30000, 30000, 30000, 30000]);
    await setBudgetFrom(db, 'd', 35000, '2026-12');
    expect(await over()).toEqual([30000, 30000, 35000, 35000, 35000]);
    await setBudgetFrom(db, 'd', 20000, '2026-11');
    expect(await over()).toEqual([30000, 20000, 35000, 35000, 35000]);
    await setBudgetFrom(db, 'd', 0, '2027-01');
    expect(await over()).toEqual([30000, 20000, 35000, 0, 0]);
    expect(await budgetOfMonth(db, 'u', '2026-12')).toBeNull();
  });
  it('Budgets lists every spending category and their total; one never set shows its average', async () => {
    const { db, spend } = ledger();
    for (const m of ['09', '10', '11']) spend('Duke Energy', 12000, `2026-${m}-07`, 'u');
    await setBudgetFrom(db, 'd', 35000, '2026-12');
    const b = await readBudgets(db, month('2026-12'));
    expect(b.rows.map((r: any) => [r.name, r.cents])).toEqual([['Dining', 35000], ['Utilities', 12000]]);
    expect(b.totalCents).toBe(47000);
  });
});

describe('Bills', () => {
  it('a payee Subscriptions shows is not a bill too; a cancelled one is left out', async () => {
    const { sdb, db, spend } = ledger();
    for (const m of ['08', '09', '10', '11', '12']) { spend('Netflix.com', 1549, `2026-${m}-03`); spend('Duke Energy', 11000 + Number(m) * 300, `2026-${m}-07`, 'u'); }
    const add = sdb.prepare(`INSERT INTO recurring_series (id, merchant_pattern, category_id, cadence, avg_amount_cents, next_due_date, cancelled) VALUES (?,?,?,'monthly',?,?,?)`);
    add.run('n', 'Netflix.com', null, 1549, '2027-01-03', 0); add.run('e', 'Duke Energy', 'u', 13000, '2027-01-07', 0); add.run('g', 'Old Gym', null, 4000, '2027-01-09', 1);
    expect((await readBills(db, '2026-12-30')).map((r: any) => [r.merchant, r.category, r.due])).toEqual([['Duke Energy', 'Utilities', '2027-01-07']]);
  });
});

describe('Trends', () => {
  it('where the money went, the most first: spending only, unfiled spending too', async () => {
    const { db, spend } = ledger();
    spend('Thai Basil', 3000, '2026-12-01', 'd'); spend('Chipotle', 5000, '2026-11-02', 'd'); spend('Kroger', 9000, '2026-12-03'); spend('Employer', -90000, '2026-12-01', 'p', 'deposit'); spend('Shop', 7000, '2026-12-01', 'd', 'purchase', 'review'); spend('Old', 99900, '2026-08-01', 'd');
    const span = { start: '2026-10-01', end: '2026-12-31' };
    expect(await readWhereItWent(db, 'categories', span)).toEqual([{ name: 'No Category', cents: 9000 }, { name: 'Dining', cents: 8000 }]);
    expect((await readWhereItWent(db, 'merchants', span)).map((r: any) => r.name)).toEqual(['Kroger', 'Chipotle', 'Thai Basil']);
  });
  it('rows sort both ways, what has no value last', () => {
    const rows = [{ v: 2 }, { v: null }, { v: 10 }];
    expect(sortRows(rows, { by: 'v', way: 'asc' }, (r: any, k: string) => r[k]).map((r: any) => r.v)).toEqual([2, 10, null]);
    expect(sortRows(rows, { by: 'v', way: 'desc' }, (r: any, k: string) => r[k]).map((r: any) => r.v)).toEqual([10, 2, null]);
  });
});
