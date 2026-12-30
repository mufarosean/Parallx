// Subscriptions the user set: added by hand, or found and then edited. What they said holds; a charge moves
// the next date on.
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { readSubscriptions, saveSubscription } from '../../ext/budget/subscriptions-set.js';
// @ts-expect-error plain JS module
import { dismissPayee, undismissPayee, subscriptionTotals, readDismissed } from '../../ext/budget/subscriptions-find.js';

let db: any, n = 0;
const charge = (merchant: string, date: string, cents: number) => db.run('INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type) VALUES (?,?,?,?,?,?)', [`t${n++}`, merchant, cents, date, 'confirmed', 'purchase']);
const names = (r: any) => [...r.active, ...r.lessOften].map((s: any) => s.name).sort();
const one = (r: any, name: string) => [...r.active, ...r.lessOften, ...r.stopped].filter((s: any) => s.name === name);
const gym = { name: 'Planet Fitness', cents: 2499, cadence: 'monthly', next: '2026-07-05' };

beforeEach(() => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const sdb = new DatabaseSync(':memory:');
  const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
  for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
  db = { get: async (q: string, p: any[] = []) => sdb.prepare(q).get(...p), all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p), run: async (q: string, p: any[] = []) => sdb.prepare(q).run(...p) };
});

describe('a subscription added by hand', () => {
  it('shows with no charge at all, and goes on by the calendar', async () => {
    await saveSubscription(db, null, gym, '2026-06-20');
    expect((await readSubscriptions(db, '2026-06-20')).active).toMatchObject([{ name: 'Planet Fitness', cents: 2499, cadence: 'Monthly', next: '2026-07-05' }]);
    const later = await readSubscriptions(db, '2026-10-01');
    expect(later.active[0].next).toBe('2026-10-05');
    expect(later.stopped).toEqual([]);
  });
  it('its charge moves the next date on and gives the price, under the bank\'s longer name', async () => {
    await saveSubscription(db, null, gym, '2026-06-20');
    await charge('PLANET FITNESS CLUB', '2026-07-06', 2699);
    await charge('PLANET FITNESS SHOP', '2026-07-09', 9900); // not near its price
    expect((await readSubscriptions(db, '2026-07-10')).active).toMatchObject([{ name: 'Planet Fitness', cents: 2699, next: '2026-08-05' }]);
  });
  it('once its charges were seen and stop, it is stopped', async () => {
    await saveSubscription(db, null, gym, '2026-06-20');
    await charge('Planet Fitness', '2026-07-05', 2499);
    const r = await readSubscriptions(db, '2026-10-01');
    expect(r.active).toEqual([]);
    expect(r.stopped).toMatchObject([{ name: 'Planet Fitness', last: '2026-07-05' }]);
  });
  it('is one row with the plan the app finds later', async () => {
    await saveSubscription(db, null, { ...gym, name: 'Netflix', cents: 1549 }, '2026-06-20');
    for (const m of ['07', '08', '09', '10']) await charge('NETFLIX.COM', `2026-${m}-05`, 1549);
    expect(one(await readSubscriptions(db, '2026-10-10'), 'Netflix')).toHaveLength(1);
    expect(names(await readSubscriptions(db, '2026-10-10'))).toEqual(['Netflix']);
  });
  it('a second plan of a payee does not take the place of the first', async () => {
    for (const m of ['07', '08', '09', '10']) await charge('Apple', `2026-${m}-03`, 299);
    await saveSubscription(db, null, { ...gym, name: 'Apple', cents: 1099 }, '2026-10-10');
    expect((await readSubscriptions(db, '2026-10-10')).active.map((s: any) => s.cents).sort()).toEqual([1099, 299]);
  });
  it('every way of charging counts its share of a month', async () => {
    for (const [i, cadence] of ['weekly', 'monthly', 'quarterly', 'halfyearly', 'yearly'].entries()) await saveSubscription(db, null, { name: `Plan ${'abcde'[i]}${'abcde'[i]}${'abcde'[i]}`, cents: 1200, cadence, next: '2026-07-31' }, '2026-07-20');
    const r = await readSubscriptions(db, '2026-07-20');
    expect(subscriptionTotals(r).monthCents).toBe(5200 + 1200 + 400 + 200 + 100);
    // The 31st stays the 31st after a short month.
    expect((await readSubscriptions(db, '2026-12-20')).active.find((s: any) => s.cadenceId === 'monthly').next).toBe('2026-12-31');
  });
  it('hidden under the bank\'s name stays hidden; added again, it is back', async () => {
    for (const m of ['07', '08', '09', '10']) await charge('NETFLIX.COM', `2026-${m}-05`, 1549);
    await saveSubscription(db, null, { ...gym, name: 'Netflix', cents: 1549, next: '2026-11-05' }, '2026-10-10');
    const s = one(await readSubscriptions(db, '2026-10-10'), 'Netflix')[0];
    await dismissPayee(db, s.key, s.name);
    expect(names(await readSubscriptions(db, '2026-10-10'))).toEqual([]);
    await undismissPayee(db, s.key);
    expect(names(await readSubscriptions(db, '2026-10-10'))).toEqual(['Netflix']);
    await dismissPayee(db, s.key, s.name);
    await saveSubscription(db, null, { ...gym, name: 'Netflix', cents: 1549 }, '2026-10-10');
    expect([...(await readDismissed(db))]).toEqual([]);
  });
});

describe('one the app found, edited', () => {
  beforeEach(async () => { for (const m of ['07', '08', '09', '10']) await charge('NETFLIX.COM', `2026-${m}-05`, 1549); });
  it('keeps what was said over what the charges say, in one row', async () => {
    const [found] = (await readSubscriptions(db, '2026-10-10')).active;
    await saveSubscription(db, found, { name: 'Netflix', cents: 1799, cadence: 'yearly', next: '2027-02-01' }, '2026-10-10');
    const r = await readSubscriptions(db, '2026-10-10');
    expect(r.active).toEqual([]);
    expect(r.lessOften).toMatchObject([{ name: 'Netflix', cents: 1799, cadence: 'Yearly', next: '2027-02-01' }]);
    await saveSubscription(db, r.lessOften[0], { name: 'Netflix', cents: 1799, cadence: 'monthly', next: '2026-11-05' }, '2026-10-11');
    await charge('NETFLIX.COM', '2026-11-05', 1799);
    expect((await readSubscriptions(db, '2026-11-06')).active).toMatchObject([{ name: 'Netflix', cents: 1799, next: '2026-12-05' }]);
    expect((await db.all('SELECT id FROM subscriptions_set')).length).toBe(1);
  });
  it('one of several plans of a payee is edited alone', async () => {
    for (const m of ['07', '08', '09', '10']) { await charge('APPLE.COM/BILL', `2026-${m}-03`, 215); await charge('APPLE.COM/BILL', `2026-${m}-24`, 1514); }
    const apple = one(await readSubscriptions(db, '2026-10-26'), 'APPLE.COM/BILL');
    expect(apple).toHaveLength(2);
    await saveSubscription(db, apple.find((s: any) => s.cents === 1514), { name: 'Apple One', cents: 1514, cadence: 'monthly', next: '2026-11-24' }, '2026-10-26');
    expect(names(await readSubscriptions(db, '2026-10-26'))).toEqual(['APPLE.COM/BILL', 'Apple One', 'NETFLIX.COM']);
  });
});
