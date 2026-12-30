// budgetOverviewData.test.ts: the Overview's numbers. The checking and savings
// balances (never a credit card) with the line of each over the months shown;
// what was spent and kept a month; the categories chosen, and their budgets,
// where a category with no limit is planned at its three-month average.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { spansOf, readSpans, heldAt, firstDay } from '../../ext/budget/overview-time.js';
// @ts-expect-error plain JS module
import { readBalances, readCategories, shownCategories, readPlanProgress, seedPlanCents } from '../../ext/budget/overview-data.js';

function ledgerDb() {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const sdb = new DatabaseSync(':memory:');
  const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
  for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
  const db = { get: async (q: string, p: any[] = []) => sdb.prepare(q).get(...p), all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p) };
  return { sdb, db };
}

describe('Overview balances', () => {
  it('checking and savings, each its accounts together, on the day asked for, with the line from the first month', async () => {
    const { sdb, db } = ledgerDb();
    const acc = sdb.prepare(`INSERT INTO accounts (id, last_four, kind, display_name) VALUES (?,?,?,?)`);
    acc.run('chk', '1111', 'checking', 'Checking');
    acc.run('chk2', '4444', 'checking', 'Second');
    acc.run('sav', '2222', 'savings', 'Savings');
    acc.run('cc', '3333', 'credit_card', 'Card');
    const snap = sdb.prepare(`INSERT INTO balance_snapshots (id, account_id, account_last_four, balance_cents, snapshot_date) VALUES (?,?,?,?,?)`);
    let n = 0;
    for (const [d, c] of [['2026-06-30', 100000], ['2026-10-31', 120000], ['2026-11-30', 90000], ['2026-12-05', 95000], ['2026-12-20', 1]] as const) snap.run('c' + n++, 'chk', '1111', c, d);
    snap.run('k1', 'chk2', '4444', 5000, '2026-11-15');
    snap.run('s1', 'sav', '2222', 500000, '2026-11-30');
    snap.run('x1', 'cc', '3333', -40000, '2026-12-05');
    const b = await readBalances(db, { from: '2026-07-01', asOf: '2026-12-08' });
    expect(Object.keys(b)).toEqual(['checking', 'savings']);
    expect(b.checking.cents).toBe(100000);
    // What was held as the line begins stands on its first day; the second account joins when it is first stated.
    expect(b.checking.line).toEqual([
      { date: '2026-07-01', cents: 100000 }, { date: '2026-10-31', cents: 120000 }, { date: '2026-11-15', cents: 125000 },
      { date: '2026-11-30', cents: 95000 }, { date: '2026-12-05', cents: 100000 },
    ]);
    expect(b.savings).toEqual({ cents: 500000, accounts: ['sav'], line: [{ date: '2026-11-30', cents: 500000 }] });
    sdb.exec(`UPDATE accounts SET archived = 1 WHERE kind = 'savings'`);
    expect((await readBalances(db, { from: '2026-07-01', asOf: '2026-12-08' })).savings).toBeUndefined();
  });
});

describe('Overview months', () => {
  it('spending is confirmed purchases and fees less refunds; net income is money in less that; transfers are neither', async () => {
    const { sdb, db } = ledgerDb();
    const add = (id: string, d: string, type: string, cents: number, status = 'confirmed') => sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, source, created_at, updated_at) VALUES (?,?,?,?,?,?,'manual',?,?)`).run(id, id, cents, d, status, type, d, d);
    add('a', '2026-11-03', 'purchase', 5000); add('b', '2026-11-30', 'fee', 300); add('c', '2026-11-12', 'purchase', -1000);
    add('d', '2026-11-15', 'deposit', -200000); add('e', '2026-11-16', 'transfer', 90000); add('f', '2026-11-17', 'purchase', 7777, 'review');
    add('g', '2026-12-01', 'purchase', 2500);
    add('z', '2026-10-31', 'transfer', 100);
    expect(await firstDay(db)).toBe('2026-10-31');
    const spans = async (frame: string, asOf = '2026-12-31') => (await readSpans(db, spansOf(frame, { month: { start: '2026-11-01', end: '2026-11-30' }, first: '2026-10-31', asOf }))).map((s: any) => [s.tick, s.spentCents, s.netCents]);
    expect(await spans('months')).toEqual([['Oct', 0, 0], ['Nov', 4300, 195700]]);
    expect(await spans('weeks')).toEqual([['Nov 1–7', 5000, -5000], ['Nov 8–14', -1000, 1000], ['Nov 15–21', 0, 200000], ['Nov 22–28', 0, 0], ['Nov 29–30', 300, -300]]);
    const days = await spans('days', '2026-11-12');
    expect([days.length, days[2], days[11]]).toEqual([12, ['Nov 3', 5000, -5000], ['Nov 12', -1000, 1000]]);
  });
  it('months go back to the first day anything is known, each with its year when they cross one', () => {
    const m = spansOf('months', { month: { start: '2027-01-01', end: '2027-01-31' }, first: '2025-11-20', asOf: '2027-01-09' });
    expect(m).toHaveLength(15);
    expect([m[0].tick, m[0].start, m[14].tick, m[14].end]).toEqual(['Nov ’25', '2025-11-01', 'Jan ’27', '2027-01-31']);
  });
  it('a balance is what was held as each span ended; before the first there is none', () => {
    const spans = spansOf('weeks', { month: { start: '2026-11-01', end: '2026-11-30' }, asOf: '2026-11-30' });
    expect(heldAt([{ date: '2026-11-09', cents: 5 }, { date: '2026-11-12', cents: 7 }, { date: '2026-11-25', cents: 9 }], spans).map((s: any) => [s.tick, s.cents])).toEqual([['Nov 8–14', 7], ['Nov 15–21', 7], ['Nov 22–28', 9], ['Nov 29–30', 9]]);
  });
});

describe('Overview categories', () => {
  const cats = [{ id: 'a', planCents: 100, spentCents: 5 }, { id: 'b', planCents: 900, spentCents: 0 }, { id: 'c', planCents: 0, spentCents: 0 }];
  it('shows the chosen ones, none when none; before any choice, the largest budgets; always in the Categories page\u2019s order', () => {
    expect(shownCategories(cats, ['c', 'a', 'gone']).map((c: any) => c.id)).toEqual(['a', 'c']);
    expect(shownCategories(cats, [])).toEqual([]);
    expect(shownCategories(cats, undefined, 1).map((c: any) => c.id)).toEqual(['b']);
    expect(shownCategories(cats, undefined).map((c: any) => c.id)).toEqual(['a', 'b']);
  });
  it('reads each with its budget and what was spent, in that order', async () => {
    const { sdb, db } = ledgerDb();
    sdb.exec(`DELETE FROM categories; INSERT INTO categories (id, name, kind, monthly_limit_cents, sort_order) VALUES ('g', 'Groceries', 'expense', 65000, 2), ('d', 'Dining', 'expense', NULL, 1), ('i', 'Pay', 'income', NULL, 0)`);
    const plan = await readPlanProgress(db, { start: '2026-12-01', end: '2026-12-31' });
    expect(await readCategories(db, plan)).toEqual([{ id: 'd', name: 'Dining', planCents: 0, spentCents: 0 }, { id: 'g', name: 'Groceries', planCents: 65000, spentCents: 0 }]);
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

});
