// budgetOverviewData.test.ts: the Overview's numbers. Balances first, one
// card per checking or savings account (never a credit card), with the
// change since the month began and the month-end line; then the month's
// spending against the plan, where a category with no limit is planned at
// its three-month average rounded to $10.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { readBalanceCards, readPlanProgress, monthShare, seedPlanCents } from '../../ext/budget/overview-data.js';

function ledgerDb() {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const sdb = new DatabaseSync(':memory:');
  const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
  for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
  const db = { get: async (q: string, p: any[] = []) => sdb.prepare(q).get(...p), all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p) };
  return { sdb, db };
}

describe('Overview balances', () => {
  it('one card per checking and savings account, latest balance, change since the month began, month-end line', async () => {
    const { sdb, db } = ledgerDb();
    const acc = sdb.prepare(`INSERT INTO accounts (id, last_four, kind, display_name) VALUES (?,?,?,?)`);
    acc.run('chk', '1111', 'checking', 'Checking');
    acc.run('sav', '2222', 'savings', 'Savings');
    acc.run('cc', '3333', 'credit_card', 'Card');
    const snap = sdb.prepare(`INSERT INTO balance_snapshots (id, account_id, account_last_four, balance_cents, snapshot_date) VALUES (?,?,?,?,?)`);
    let n = 0;
    for (const [d, c] of [['2026-09-30', 100000], ['2026-10-31', 120000], ['2026-11-30', 90000], ['2026-12-05', 95000]] as const) snap.run('c' + n++, 'chk', '1111', c, d);
    snap.run('s1', 'sav', '2222', 500000, '2026-11-30');
    snap.run('s2', 'sav', '2222', 500300, '2026-12-01');
    snap.run('x1', 'cc', '3333', -40000, '2026-12-05');
    const cards = await readBalanceCards(db, { monthStart: '2026-12-01', asOf: '2026-12-08' });
    expect(cards.map((c: any) => c.accountId)).toEqual(['chk', 'sav']);
    expect(cards[0]).toMatchObject({ balanceCents: 95000, asOf: '2026-12-05', changeCents: 5000, sinceDate: '2026-11-30', line: [100000, 120000, 90000, 95000] });
    expect(cards[1]).toMatchObject({ balanceCents: 500300, changeCents: 300 });
  });
});

describe('Overview spending plan', () => {
  it('a limit is the plan; with none, the three-month average rounded to $10; busiest by share used', async () => {
    const { sdb, db } = ledgerDb();
    const cat = sdb.prepare(`INSERT INTO categories (id, name, kind, monthly_limit_cents) VALUES (?,?,?,?)`);
    cat.run('din', 'Dining', 'expense', 40000);
    cat.run('gro', 'Groceries', 'expense', null);
    cat.run('fun', 'Fun', 'expense', 10000);
    cat.run('pay', 'Paycheck', 'income', null);
    let n = 0;
    const tx = (c: string, cents: number, d: string, type = 'purchase') =>
      sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, category_id) VALUES (?,?,?,?,?,?,?)`).run('t' + n++, 'M', cents, d, 'confirmed', type, c);
    tx('gro', 30000, '2026-09-10'); tx('gro', 31000, '2026-10-10'); tx('gro', 32400, '2026-11-10');
    tx('gro', 10000, '2026-12-03');
    tx('din', 30000, '2026-12-04');
    tx('din', 5000, '2026-11-04');
    tx('din', 999, '2026-12-05', 'transfer');
    const p = await readPlanProgress(db, { start: '2026-12-01', end: '2026-12-31' });
    // Groceries: (30000+31000+32400)/3 = 31133 -> $310.
    expect(p.busy.map((r: any) => [r.name, r.planCents, r.spentCents, r.seeded])).toEqual([
      ['Dining', 40000, 30000, false],
      ['Groceries', 31000, 10000, true],
    ]);
    expect(p).toMatchObject({ planCents: 81000, spentCents: 40000, leftCents: 41000, quiet: 1, anySeeded: true });
  });

  it('a limit Plan set for this month wins, with its rollover; a month set to 0 is planned at 0', async () => {
    const { sdb, db } = ledgerDb();
    const cat = sdb.prepare(`INSERT INTO categories (id, name, kind, monthly_limit_cents) VALUES (?,?,?,?)`);
    cat.run('gro', 'Groceries', 'expense', null);
    cat.run('din', 'Dining', 'expense', 30000);
    const bud = sdb.prepare(`INSERT INTO budgets (id, category_id, month_key, limit_cents, rollover_cents) VALUES (?,?,?,?,?)`);
    bud.run('b1', 'gro', '2026-12', 50000, 2500);
    bud.run('b2', 'din', '2026-12', 0, 0);
    sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, category_id) VALUES ('t','M',1000,'2026-12-02','confirmed','purchase','gro')`).run();
    const p = await readPlanProgress(db, { start: '2026-12-01', end: '2026-12-31' });
    expect(p.busy.map((r: any) => [r.name, r.planCents, r.seeded])).toEqual([['Groceries', 52500, false]]);
    expect(p.planCents).toBe(52500);
  });

  it('one rule seeds a plan from three months: the average rounded to $10', () => {
    expect(seedPlanCents(4100 + 5200 + 6300)).toBe(5000);
    expect(seedPlanCents(0)).toBe(0);
    expect(seedPlanCents(-500)).toBe(0);
  });

  it('the share of the month gone', () => {
    const m = { start: '2026-12-01', end: '2026-12-31' };
    expect(monthShare(m, '2026-11-30')).toBe(0);
    expect(monthShare(m, '2026-12-08')).toBeCloseTo(8 / 31);
    expect(monthShare(m, '2026-12-31')).toBe(1);
  });
});
