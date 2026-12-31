// @vitest-environment jsdom
// Net Worth and Goals: what is read, and how an account is named.
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { readWorth, plainNames } from '../../ext/budget/worth-view.js';

const nameOf = (kind: string, four: string) => `${kind === 'savings' ? 'Savings' : 'Checking'} ••${four}`;
let db: any;
beforeEach(() => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const sdb = new DatabaseSync(':memory:');
  const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
  for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
  sdb.exec(`INSERT INTO accounts (id, last_four, kind, display_name, archived) VALUES ('a', '1111', 'checking', 'Checking ••1111', 0), ('b', '2222', 'credit_card', 'Freedom', 0), ('c', '3333', 'savings', NULL, 0), ('d', '4444', 'checking', 'Old', 1);
    INSERT INTO balance_snapshots (id, account_id, account_last_four, kind, balance_cents, snapshot_date) VALUES ('1', 'a', '1111', 'checking', 100, '2026-10-01'), ('2', 'a', '1111', 'checking', 50000, '2026-11-01'), ('3', 'c', '3333', 'savings', 90000, '2026-11-02'), ('4', 'd', '4444', 'checking', 777, '2026-01-01');
    INSERT INTO manual_balances (id, name, kind, asset_class, value_cents, as_of_date) VALUES ('h', 'House', 'asset', 'real_estate', 1000000, '2026-10-10'), ('l', 'Car Loan', 'liability', 'loan', 20000, NULL);
    INSERT INTO goals (id, name, kind, target_cents, current_cents, target_date) VALUES ('g', 'Trip', 'savings', 5000, 1200, '2027-06-01')`);
  db = { all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p) };
});

describe('Net Worth and Goals', () => {
  it('every account is one row with its latest balance; a debt is below zero; no balance is null, not zero', async () => {
    const { worth } = await readWorth(db, nameOf);
    expect(Object.fromEntries(worth.map((r: any) => [r.name, r.cents]))).toEqual({ Checking: 50000, Freedom: null, Savings: 90000, House: 1000000, 'Car Loan': -20000 });
    expect(worth.find((r: any) => r.name === 'Checking')).toMatchObject({ from: 'bank', kind: 'Checking', asOf: '2026-11-01' });
    expect(worth.find((r: any) => r.name === 'House')).toMatchObject({ from: 'hand', kind: 'Real Estate' });
  });
  it('a hidden account is only under Hidden; goals are their own list', async () => {
    const { goals, hidden } = await readWorth(db, nameOf);
    expect(hidden.map((r: any) => r.name)).toEqual(['Old']);
    expect(goals).toMatchObject([{ name: 'Trip', saved: 1200, target: 5000, by: '2027-06-01' }]);
  });
  it('the last four digits show only when two accounts share a name', () => {
    const of = (...a: [string, string][]) => plainNames(a.map(([n, last_four]) => ({ n, last_four })), (x: any) => x.n);
    expect(of(['Checking ••1111', '1111'], ['Savings ••2222', '2222'])).toEqual(['Checking', 'Savings']);
    expect(of(['Checking ••1111', '1111'], ['Checking', '2222'])).toEqual(['Checking ••1111', 'Checking ••2222']);
  });
});
