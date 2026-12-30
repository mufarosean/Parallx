// @vitest-environment jsdom
// The Overview's chart and whole dollars, and how Transactions sorts.
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
// @ts-expect-error plain JS module
import { wholeDollars, chartSpec, filterOf } from '../../ext/budget/overview-view.js';
// @ts-expect-error plain JS module
import { scaleMarks } from '../../ext/budget/overview-chart.js';
// @ts-expect-error plain JS module
import { txOrderSql, CATEGORY_SAID } from '../../ext/budget/transactions-view.js';
// @ts-expect-error plain JS module
import { txSortOf, txParamsOf, txFilterOf } from '../../ext/budget/places.js';
import { createRecord, createSortHeadings } from '../../src/ui/records';

describe('the Overview', () => {
  it('whole dollars, no cents, no minus nothing', () => {
    expect([214703, 0, -8700, -20, 99950].map(wholeDollars)).toEqual(['$2,147', '$0', '-$87', '$0', '$1,000']);
  });
  it('the chart\u2019s scale is whole steps round every amount, from zero for bars', () => {
    expect(scaleMarks([521040, 620040], false)).toEqual([500000, 550000, 600000, 650000]);
    const net = scaleMarks([73500, 81300, -8700, 35300], true);
    expect(net).toContain(0); expect(net[0]).toBeLessThanOrEqual(-8700); expect(net.at(-1)).toBeGreaterThanOrEqual(81300);
    expect(scaleMarks([5000, 5000], false).length).toBeGreaterThan(1);
  });
  it('a balance is a line of what was held, spending and net income bars; nothing to draw is no points', () => {
    const spans = [{ tick: 'Nov', start: '2026-11-01', end: '2026-11-30', spentCents: 10, netCents: -4 }, { tick: 'Dec', start: '2026-12-01', end: '2026-12-31', spentCents: 20, netCents: 6 }];
    const balances = { checking: { line: [{ date: '2026-07-01', cents: 5 }, { date: '2026-12-30', cents: 9 }] } };
    expect(chartSpec('checking', spans, balances)).toMatchObject({ name: 'Checking', kind: 'line', points: [{ tick: 'Nov', cents: 5 }, { tick: 'Dec', cents: 9 }] });
    expect(chartSpec('net', spans, balances)).toMatchObject({ kind: 'bars', points: [{ cents: -4 }, { cents: 6 }] });
    expect(chartSpec('savings', spans, balances).points).toEqual([]);
    const empty = { tick: 'Oct', key: '2026-10', spentCents: 0, netCents: 0 };
    expect(chartSpec('spending', [empty, { ...spans[0], key: '2026-11' }, { ...empty, tick: 'Dec', key: '2026-12' }], balances).points.map((p: any) => p.tick)).toEqual(['Nov', 'Dec']);
  });
});

describe('pressing the chart', () => {
  it('opens what is behind it: a month\u2019s spending, all of a month, the account\u2019s day', () => {
    const b = { checking: { accounts: ['c'] }, savings: { accounts: ['s1', 's2'] } };
    const day = { start: '2026-10-05', end: '2026-10-05' }, week = { start: '2026-10-04', end: '2026-10-10' };
    expect(filterOf('spending', { key: '2026-07' }, b)).toEqual({ monthKey: '2026-07', type: 'spend' });
    expect(filterOf('net', { key: '2026-07' }, b)).toEqual({ monthKey: '2026-07', type: 'all' });
    expect(filterOf('checking', day, b)).toEqual({ monthKey: '2026-10', dayYmd: '2026-10-05', type: 'all', accountId: 'c' });
    expect(filterOf('spending', week, b)).toEqual({ monthKey: '2026-10', dayYmd: '2026-10-04', toYmd: '2026-10-10', type: 'spend' });
    expect(txFilterOf(txParamsOf(filterOf('spending', week, b)))).toMatchObject({ dayYmd: '2026-10-04', toYmd: '2026-10-10' });
    expect(filterOf('savings', day, b)).not.toHaveProperty('accountId');
  });
});

describe('Transactions sorts by every column', () => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE transactions (id, merchant, amount_cents, transaction_date, created_at, status, tx_type, category_id, account_id, card_last_four);
    CREATE TABLE categories (id, name); CREATE TABLE accounts (id, display_name, last_four);
    INSERT INTO categories VALUES ('g', 'Groceries'), ('d', 'dining'); INSERT INTO accounts VALUES ('c', 'Checking', '1'), ('f', 'Freedom', '2');
    INSERT INTO transactions VALUES ('shop', 'kroger', 6000, '2026-12-03', '1', 'confirmed', 'purchase', 'g', 'f', NULL), ('pay', 'Employer', -125000, '2026-12-01', '1', 'confirmed', 'deposit', NULL, 'c', NULL),
      ('eat', 'Thai Basil', 3000, '2026-12-09', '1', 'confirmed', 'purchase', 'd', 'f', NULL), ('odd', NULL, 100, '2026-12-05', '1', 'confirmed', 'purchase', NULL, NULL, NULL), ('check', 'SQ', 1800, '2026-12-07', '1', 'review', 'purchase', 'g', 'f', NULL)`);
  const ids = (by: string, way: string) => db.prepare(`SELECT t.id, ${CATEGORY_SAID} AS said FROM transactions t LEFT JOIN categories c ON c.id = t.category_id LEFT JOIN accounts a ON a.id = t.account_id ORDER BY ${txOrderSql({ by, way })}`).all().map((r: any) => r.id).join(' ');
  it('each both ways round; what has no value comes last, ties keep the newest first', () => {
    expect(ids('date', 'desc')).toBe('eat check odd shop pay');
    expect(ids('date', 'asc')).toBe('pay shop odd check eat');
    expect(ids('amount', 'desc')).toBe('pay shop eat check odd');
    expect(ids('merchant', 'asc')).toBe('pay shop check eat odd');
    expect(ids('merchant', 'desc')).toBe('eat check shop pay odd');
    expect(ids('category', 'asc')).toBe('eat shop pay check odd');
    expect(ids('account', 'asc')).toBe('pay eat check shop odd');
  });
  it('the sort rides in the address; newest first needs none; nonsense is newest first', () => {
    expect(txParamsOf({ sort: 'amount-asc' })).toEqual({ sort: 'amount-asc' });
    expect(txParamsOf({ sort: 'date-desc' })).toEqual({});
    expect(txFilterOf({ sort: 'amount-asc' }).sort).toBe('amount-asc');
    expect(txSortOf('amount;DROP-asc')).toEqual({ by: 'date', way: 'desc' });
  });
});

describe('the kit\u2019s record and sort headings', () => {
  it('a heading sorts, a second press turns it round, and each says how it runs', () => {
    const seen: string[] = [];
    const h = createSortHeadings(document.body, { id: 'x.sort', value: { by: 'date', way: 'desc' }, onChange: (s) => seen.push(`${s.by} ${s.way}`), columns: [{ id: 'date', label: 'Date', first: 'desc', says: ['oldest first', 'newest first'] }, { id: 'name', label: 'Name' }] });
    const [date, name] = [...h.element.querySelectorAll('button')];
    expect([date.getAttribute('aria-pressed'), date.getAttribute('aria-label'), name.getAttribute('aria-label')]).toEqual(['true', 'Date, newest first', 'Sort by Name']);
    name.click(); name.click(); date.click();
    expect(seen).toEqual(['name asc', 'name desc', 'date desc']);
    expect(name.getAttribute('aria-pressed')).toBe('false');
    h.dispose();
  });
  it('a record is a button that opens', () => {
    const open = vi.fn();
    const r = createRecord(document.body, { label: 'Kroger', className: 'row', onOpen: open });
    r.click();
    expect(open).toHaveBeenCalledOnce();
    expect(r.className).toBe('px-record row');
  });
});
