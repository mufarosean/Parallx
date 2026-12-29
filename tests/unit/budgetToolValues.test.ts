// tool-values.js: how Budget's AI tools read what a model sent. What cannot
// be read is refused with the accepted form named; not given, null and ""
// all leave a thing as it is; the ledger's cents never reach the model.
import { describe, it, expect } from 'vitest';
import {
  checkNames, checkRulePattern, checkSpan, isRealDay, pageText, readCents, readChoice, readClear, readCount, readDay, readFlag, readMonth,
  readText, storedCents, txForModel,
  // @ts-expect-error plain JS module
} from '../../ext/budget/tool-values.js';

describe('reading what a model sent', () => {
  it('null, "" and nothing are "not given", for every reader', () => {
    for (const v of [undefined, null, '', '  ']) {
      expect(readCents(v)).toBeUndefined();
      expect(readText(v, 'x')).toBeUndefined();
      expect(readDay(v, 'x')).toBeUndefined();
      expect(readMonth(v, 'x')).toBeUndefined();
      expect(readFlag(v, 'x')).toBeUndefined();
      expect(readChoice(v, 'x', ['a'])).toBeUndefined();
      expect(readClear(v, ['a'])).toEqual([]);
    }
  });

  it('money is dollars to whole cents, and nothing else', () => {
    expect([45, '45', 45.5, '-12.34', 0, 0.1 + 0.2, 1234567.89].map((v) => readCents(v))).toEqual([4500, 4500, 4550, -1234, 0, 30, 123456789]);
    for (const v of ['$45.00', '45,00', '1,200', 'forty', NaN, Infinity, true, [45], { a: 1 }, 45.678, '1e3']) expect(() => readCents(v), String(v)).toThrow(/amount/);
  });

  it('days and months are of the calendar', () => {
    expect(readDay('2026-02-28', 'from')).toBe('2026-02-28');
    expect(isRealDay('2028-02-29')).toBe(true);
    for (const v of ['2026-02-30', '2026-13-01', '2026/12/01', 'last month', 20261201]) expect(() => readDay(v, 'from')).toThrow(/from must be a real date/);
    expect(readMonth('2027-01', 'month')).toBe('2027-01');
    for (const v of ['January 2027', '2027-13', '2027-00', '2027-1']) expect(() => readMonth(v, 'month')).toThrow(/YYYY-MM/);
    expect(() => checkSpan('2026-12-02', '2026-12-01')).toThrow(/after/);
  });

  it('unknown words, flags, counts and names are refused, naming the accepted ones', () => {
    expect(readChoice(' Purchase ', 'tx_type', ['purchase', 'fee'])).toBe('purchase');
    expect(() => readChoice('expense', 'tx_type', ['purchase', 'fee'])).toThrow(/one of purchase, fee/);
    expect(readFlag('false', 'remember')).toBe(false);
    expect(() => readFlag('no', 'remember')).toThrow(/true or false/);
    expect(readCount('20', 'limit', { fallback: 5, max: 10 })).toBe(10);
    for (const v of ['many', 0, 2.5]) expect(() => readCount(v, 'limit', { fallback: 5, max: 10 })).toThrow(/limit/);
    expect(() => checkNames({ id: 'a', categoryId: 'c' }, ['id', 'category'])).toThrow(/"categoryId".*Accepted: id, category/);
    expect(() => readClear(['amount'], ['notes'])).toThrow(/clear must be one of notes/);
  });

  it('a rule text that would match everything or nothing is refused', () => {
    expect(() => checkRulePattern('A', 'contains')).toThrow(/2 characters/);
    expect(() => checkRulePattern('Sho(p', 'regex')).toThrow(/not a valid regex/);
    expect(() => checkRulePattern('.*', 'regex')).toThrow(/every payee/);
    expect(() => checkRulePattern('Sho(p', 'contains')).not.toThrow();
  });
});

describe('money, stored and shown', () => {
  it('income is stored negative, a transfer keeps its side, a purchase its sign', () => {
    expect(storedCents(310000, 'deposit', -300000)).toBe(-310000);
    expect(storedCents(-310000, 'deposit', -300000)).toBe(-310000);
    expect(storedCents(5000, 'transfer', -2500)).toBe(-5000);
    expect(storedCents(-5000, 'transfer', 2500)).toBe(5000);
    expect(storedCents(-1200, 'purchase', 1200)).toBe(-1200);
    expect(Object.is(storedCents(0, 'deposit', 0), 0)).toBe(true);
  });

  it('a row is shown in dollars, every cents column too, under the names the write tools take', () => {
    const row = { id: 't', merchant: 'Cafe', amount_cents: 4500, transaction_date: '2026-12-05', tx_type: 'purchase', status: 'confirmed', category_id: 'c1', category_name: 'Dining', currency: 'USD', balance_after_cents: 1005, source: 'manual' };
    expect(txForModel(row)).toEqual({ id: 't', transaction_date: '2026-12-05', merchant: 'Cafe', amount: 45, direction: 'money out', tx_type: 'purchase', category: 'Dining', status: 'confirmed' });
    const full = txForModel(row, { full: true });
    expect(full).toMatchObject({ amount: 45, balance_after: 10.05, source: 'manual' });
    expect(JSON.stringify(full)).not.toMatch(/cents/);
    expect(txForModel({ ...row, amount_cents: -4500 }).direction).toBe('money in (a refund)');
    expect(txForModel({ ...row, amount_cents: -4500, tx_type: 'deposit' })).toMatchObject({ amount: -45, direction: 'money in' });
  });

  it('a page says the total and how to read on, before its rows, and fits the room given', () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, note: 'x'.repeat(80) }));
    const whole = JSON.parse(pageText({ key: 'rows', rows, total: 50 }));
    expect(whole).toMatchObject({ total: 50, shown: 50 });
    expect(whole.more).toBeUndefined();
    const text = pageText({ key: 'rows', rows, total: 130, offset: 50, room: 2000 });
    const page = JSON.parse(text);
    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text.indexOf('"more"')).toBeLessThan(text.indexOf('"rows"'));
    expect(page.rows).toHaveLength(page.shown);
    expect(page.more).toContain(`${130 - 50 - page.shown} more not shown. Call again with offset ${50 + page.shown}`);
  });
});
