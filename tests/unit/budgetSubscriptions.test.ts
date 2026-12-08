// budgetSubscriptions.test.ts: Subscriptions are found from the charges.
// Only a steady price at a steady gap counts; a grocery store, a bill
// (utilities, mortgage, insurance) and a payee he dismissed never do; one
// payee's spellings are one row; a price rise is named; a plan that stopped
// charging moves to Stopped.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { findSubscriptions, subscriptionTotals, payeeKey, readSubscriptionRows, readDismissed, dismissPayee, undismissPayee, billCadence, isBillLike, billOf, hasSteadyPrice } from '../../ext/budget/subscriptions-find.js';

const TODAY = '2026-12-08';
// One charge a month on `day`, from `from` (YYYY-MM) for `n` months, at `cents` (or cents(i)).
function monthly(merchant: string, from: string, n: number, day: number, cents: number | ((i: number) => number), category: string | null = null) {
  const out = [];
  const [y0, m0] = from.split('-').map(Number);
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(y0, m0 - 1 + i, day));
    out.push({ merchant, date: d.toISOString().slice(0, 10), cents: typeof cents === 'function' ? cents(i) : cents, category });
  }
  return out;
}

describe('findSubscriptions', () => {
  it('a steady monthly charge is active, with its next date and price', () => {
    const r = findSubscriptions(monthly('Spotify USA', '2026-06', 7, 5, 1406), { today: TODAY });
    expect(r.active).toHaveLength(1);
    expect(r.active[0]).toMatchObject({ name: 'Spotify USA', cents: 1406, cadence: 'Monthly', last: '2026-12-05', next: '2027-01-05' });
    expect(subscriptionTotals(r)).toEqual({ monthCents: 1406, yearCents: 1406 * 12 });
  });

  it('a grocery store with varying amounts and uneven gaps is not a subscription', () => {
    const rows = [3, 9, 11, 20, 27, 33, 41, 44, 58, 70].map((d, i) => ({
      merchant: 'H-E-B #123', date: new Date(Date.UTC(2026, 8, d)).toISOString().slice(0, 10), cents: 2000 + i * 731, category: 'Groceries',
    }));
    const r = findSubscriptions(rows, { today: TODAY });
    expect([...r.active, ...r.lessOften, ...r.stopped]).toEqual([]);
  });

  it('utilities, a mortgage and insurance are bills, never subscriptions, by category or by name', () => {
    const rows = [
      ...monthly('City Power', '2026-05', 7, 12, 9000, 'Utilities'),
      ...monthly('LOAN SERVICER', '2026-05', 7, 1, 150000, 'Mortgage'),
      ...monthly('ACME INSURANCE CO', '2026-05', 7, 20, 12000, null),
    ];
    const r = findSubscriptions(rows, { today: TODAY });
    expect([...r.active, ...r.lessOften, ...r.stopped]).toEqual([]);
  });

  it('a name that only contains "rent" is not a bill', () => {
    const r = findSubscriptions(monthly('Parentsquare Plus', '2026-06', 6, 3, 500), { today: TODAY });
    expect(r.active.map((s: any) => s.name)).toEqual(['Parentsquare Plus']);
  });

  it('one payee under two spellings is one row that names both', () => {
    const rows = [...monthly('Netflix.com', '2026-04', 4, 9, 2164), ...monthly('NETFLIX.COM', '2026-08', 4, 9, 2164)];
    const r = findSubscriptions(rows, { today: TODAY });
    expect(r.active).toHaveLength(1);
    expect(r.active[0].spellings.sort()).toEqual(['NETFLIX.COM', 'Netflix.com']);
  });

  it('a short spelling at the end of a longer one is the same payee', () => {
    const rows = [...monthly('PROTON AG', '2026-03', 4, 23, 1299), ...monthly('PROTON* PROTON AG', '2026-07', 5, 23, 1299)];
    const r = findSubscriptions(rows, { today: TODAY });
    expect(r.active).toHaveLength(1);
    expect(r.stopped).toEqual([]);
  });

  it('a price rise after a steady price is named with the old price and the month it rose', () => {
    const rows = monthly('Disney Plus', '2026-05', 8, 1, (i) => (i < 5 ? 864 : 1026));
    const r = findSubscriptions(rows, { today: TODAY });
    expect(r.active[0]).toMatchObject({ cents: 1026, rise: { fromCents: 864 } });
    expect(r.active[0].rise.month).toBe('September');
  });

  it('two plans from one payee at their own prices are two rows', () => {
    const rows = [...monthly('APPLE.COM/BILL', '2026-05', 7, 3, 215), ...monthly('APPLE.COM/BILL', '2026-05', 7, 24, 1514)];
    const r = findSubscriptions(rows, { today: '2026-11-30' });
    expect(r.active.map((s: any) => s.cents).sort((a: number, b: number) => a - b)).toEqual([215, 1514]);
  });

  it('a yearly charge is less often; a plan that stopped charging is stopped', () => {
    const rows = [
      { merchant: 'PlayStation Network', date: '2025-01-15', cents: 8659, category: null },
      { merchant: 'PlayStation Network', date: '2026-01-14', cents: 8659, category: null },
      ...monthly('OPENAI *CHATGPT', '2026-03', 6, 6, 2128),
    ];
    const r = findSubscriptions(rows, { today: TODAY });
    expect(r.lessOften.map((s: any) => s.cadence)).toEqual(['Yearly']);
    expect(r.stopped.map((s: any) => s.name)).toEqual(['OPENAI *CHATGPT']);
    expect(r.active).toEqual([]);
    expect(subscriptionTotals(r).monthCents).toBe(Math.round(8659 / 12));
  });

  it('a dismissed payee is never shown', () => {
    const rows = monthly('EA Points', '2026-06', 6, 10, 5411);
    expect(findSubscriptions(rows, { today: TODAY }).active).toHaveLength(1);
    expect(findSubscriptions(rows, { today: TODAY, dismissed: new Set([payeeKey('EA Points')]) }).active).toEqual([]);
  });

  it('a dismissed payee stays hidden under a longer spelling of it', () => {
    const rows = [...monthly('PROTON AG', '2026-06', 3, 5, 999), ...monthly('Proton Proton AG', '2026-09', 4, 5, 999)];
    const r = findSubscriptions(rows, { today: TODAY, dismissed: new Set([payeeKey('PROTON AG')]) });
    expect([...r.active, ...r.lessOften, ...r.stopped]).toEqual([]);
  });

  it('store numbers and punctuation do not split a payee key', () => {
    expect(payeeKey('H-E-B #1234')).toBe(payeeKey('HEB 5678'));
  });
});

describe('the next charge date', () => {
  it('a charge posted late into the next month still belongs to its own month', () => {
    const rows = ['2025-10-31', '2025-12-01', '2025-12-31', '2026-01-31', '2026-03-02'].map((date) => ({ merchant: 'SEED PLAN', date, cents: 999, category: null }));
    const r = findSubscriptions(rows, { today: '2026-03-05' });
    expect(r.active[0].next).toBe('2026-03-31');
  });
  it('a plan on the 31st that February cut short is next charged on the 31st', () => {
    const rows = ['2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28'].map((date) => ({ merchant: 'SEED PLAN', date, cents: 999, category: null }));
    const r = findSubscriptions(rows, { today: '2027-03-05' });
    expect(r.active[0].next).toBe('2027-03-31');
  });
});

describe('billCadence: what Plan counts as a bill', () => {
  const at = (dates: string[], cents: number | ((i: number) => number)) => dates.map((date, i) => ({ date, cents: typeof cents === 'function' ? cents(i) : cents }));
  const weekly = Array.from({ length: 10 }, (_, i) => new Date(Date.UTC(2026, 8, 1 + i * 7)).toISOString().slice(0, 10));
  const monthly = ['2026-06-15', '2026-07-15', '2026-08-14', '2026-09-15', '2026-10-15', '2026-11-16'];
  it('a store visited weekly at whatever it costs that day is not a bill', () => {
    expect(billCadence(at(weekly, (i) => 2000 + ((i * 3731) % 9000)))).toBeNull();
  });
  it('a store visited at uneven gaps is not a bill', () => {
    expect(billCadence(at(['2026-09-01', '2026-09-03', '2026-09-20', '2026-10-02', '2026-10-05', '2026-11-11'], 500))).toBeNull();
  });
  it('a steady weekly charge is a bill', () => {
    expect(billCadence(at(weekly, 6000))).toBe('weekly');
  });
  it('a power bill varies but is a bill because it is a utility; a varying monthly store charge is not', () => {
    const varying = at(monthly, (i) => 8000 + i * 2500);
    expect(billCadence(varying, { billLike: isBillLike('Utilities', 'CITY POWER') })).toBe('monthly');
    expect(billCadence(varying, { billLike: isBillLike('Shopping', 'SOME STORE') })).toBeNull();
  });
  it('a payee with two plans costs the sum of the plans', () => {
    const two = [...at(monthly, 215), ...at(monthly.map((d) => d.slice(0, 8) + '24'), 1514)];
    expect(billOf(two)).toEqual({ cadence: 'monthly', cents: 1729 });
  });
  it('Housing is a bill category; a fixed rent paid on uneven days holds a steady price', () => {
    expect(isBillLike('Housing', 'ZELLE TO J SMITH')).toBe(true);
    expect(hasSteadyPrice(at(['2026-06-01', '2026-07-01', '2026-08-08', '2026-09-01', '2026-10-04'], 180000))).toBe(true);
  });
  it('a steady monthly charge is a bill', () => {
    expect(billCadence(at(monthly, 1549))).toBe('monthly');
  });
});

describe('subscriptions in the ledger', () => {
  it('a yearly plan stays listed between renewals, not only for a month after one', async () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const sdb = new DatabaseSync(':memory:');
    const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
    for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
    const db = { all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p) };
    const add = (id: string, date: string) =>
      sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type) VALUES (?,?,?,?,?,?)`).run(id, 'PlayStation Network', 8659, date, 'confirmed', 'purchase');
    add('p1', '2025-01-10'); add('p2', '2026-01-10');
    for (const today of ['2026-02-20', '2026-06-01', '2026-12-08']) {
      const r = findSubscriptions(await readSubscriptionRows(db, today), { today });
      expect(r.lessOften.map((s: any) => s.name)).toEqual(['PlayStation Network']);
    }
  });

  it('the loader leaves out bank summary lines and the dismissal sticks until undone', async () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const sdb = new DatabaseSync(':memory:');
    const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
    for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
    const db = { get: async (q: string, p: any[] = []) => sdb.prepare(q).get(...p), all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p), run: async (q: string, p: any[] = []) => sdb.prepare(q).run(...p) };
    const add = (id: string, merchant: string, date: string) =>
      sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type) VALUES (?,?,?,?,?,?)`).run(id, merchant, 999, date, 'confirmed', 'purchase');
    add('a', 'Audible', '2026-11-30');
    add('line:x', 'Withdrawal', '2026-11-30');
    add('old', 'Audible', '2023-01-01');
    const rows = await readSubscriptionRows(db, TODAY);
    expect(rows.map((r: any) => r.merchant)).toEqual(['Audible']);
    await dismissPayee(db, payeeKey('Audible'), 'Audible');
    expect([...(await readDismissed(db))]).toEqual(['audible']);
    await undismissPayee(db, 'audible');
    expect([...(await readDismissed(db))]).toEqual([]);
  });
});
