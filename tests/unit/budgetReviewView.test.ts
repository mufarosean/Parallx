// @vitest-environment jsdom
// Review: what a row is taken for, and what it can be said to be.
import { describe, it, expect } from 'vitest';
// @ts-expect-error plain JS module
import { guessOf, choicesFor } from '../../ext/budget/review-view.js';

const cats = [{ id: 'g', name: 'Groceries', kind: 'expense', color: '#1' }, { id: 's', name: 'Shopping', kind: 'expense', color: '#2' }, { id: 'p', name: 'Pay', kind: 'income', color: '#3' }];

describe('Review', () => {
  it('guesses the category it was given, a transfer, a duplicate, or nothing', () => {
    expect(guessOf({ tx_type: 'purchase', category_id: 's' }, cats, false)).toEqual({ verdict: 'purchase', categoryId: 's', label: 'Shopping', color: '#2' });
    expect(guessOf({ tx_type: 'purchase', category_id: null }, cats, false)).toBeNull();
    expect(guessOf({ tx_type: 'purchase', category_id: 'p' }, cats, false)).toBeNull(); // an income category does not fit an expense
    expect(guessOf({ tx_type: 'transfer', category_id: null }, cats, false)).toMatchObject({ verdict: 'transfer', label: 'Transfer' });
    expect(guessOf({ tx_type: 'purchase', category_id: 's' }, cats, true)).toMatchObject({ verdict: 'duplicate', label: 'Duplicate' });
    expect(guessOf({ tx_type: 'fee', category_id: 's' }, cats, false)).toMatchObject({ verdict: 'fee', label: 'Shopping' });
  });
  it('income falls to the only income category there is', () => {
    expect(guessOf({ tx_type: 'deposit', category_id: null }, cats, false)).toMatchObject({ verdict: 'deposit', categoryId: 'p' });
    expect(guessOf({ tx_type: 'deposit', category_id: null }, [...cats, { id: 'q', name: 'Gifts In', kind: 'income' }], false)).toBeNull();
  });
  it('offers the categories, then income, a transfer, and not counting it', () => {
    const c = choicesFor({ tx_type: 'purchase' }, cats);
    expect(c.map((x: any) => x.label)).toEqual(['Groceries', 'Shopping', 'Pay', 'Transfer', 'Don’t Count It']);
    expect(c.filter((x: any) => x.group).map((x: any) => x.label)).toEqual(['Pay', 'Don’t Count It']);
    expect(c.map((x: any) => x.verdict)).toEqual(['purchase', 'purchase', 'deposit', 'transfer', 'ignore']);
    expect(choicesFor({ tx_type: 'fee' }, cats)[0].verdict).toBe('fee');
  });
});
