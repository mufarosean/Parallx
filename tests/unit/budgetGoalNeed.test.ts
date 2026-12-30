// What a goal needs a month to make its date.
import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/budget/main.js';

const { goalMonthlyNeed } = __testables;

describe('a goal', () => {
  it('spreads what a goal still needs over the months to its date', () => {
    const now = new Date('2026-10-02T12:00:00Z').getTime();
    const need = goalMonthlyNeed({ target_cents: 1000000, current_cents: 400000, target_date: '2027-04-02' }, now);
    expect(need).toBeGreaterThan(95000);
    expect(need).toBeLessThan(105000);
    expect(goalMonthlyNeed({ target_cents: 1000, current_cents: 1000, target_date: '2027-01-01' }, now)).toBeNull();
    expect(goalMonthlyNeed({ target_cents: 1000, current_cents: 0, target_date: null }, now)).toBeNull();
    expect(goalMonthlyNeed({ target_cents: 1000, current_cents: 0, target_date: '2026-01-01' }, now)).toBeNull();
    // Due within a month, or today: what is left, never twice it.
    expect(goalMonthlyNeed({ target_cents: 30000, current_cents: 0, target_date: '2026-10-12' }, '2026-10-02')).toBe(30000);
    expect(goalMonthlyNeed({ target_cents: 10000, current_cents: 0, target_date: '2026-10-02' }, '2026-10-02')).toBe(10000);
  });
});
