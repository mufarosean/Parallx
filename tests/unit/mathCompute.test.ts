// mathCompute.test.ts — a formula worked out: right answers, or one sentence saying why not.
import { describe, it, expect } from 'vitest';
import { computeFormula, isRounded, showNumber } from '../../src/built-in/canvas/math/mathCompute';
import { answerFor, joinWhere, readNumber, readValues, splitWhere, stepNumber, type FindTable } from '../../src/built-in/canvas/math/mathValues';
import { readMath } from '../../src/built-in/canvas/math/mathWords';

/** Worked out as the page does it: from what is typed. */
const work = (typed: string, tables?: FindTable) => {
  const { formula, values } = splitWhere(typed);
  return answerFor(readMath(formula).latex, readValues(values, tables));
};
const value = (typed: string, tables?: FindTable): number => { const a = work(typed, tables); if ('problem' in a) throw new Error(a.problem); return a.value; };
const problem = (typed: string, tables?: FindTable): string => { const a = work(typed, tables); return 'problem' in a ? a.problem : `answered ${a.value}`; };

describe('right answers', () => {
  it.each<[string, number]>([
    // By hand: (1 + 1 + 0 + 4 + 9) / 4
    ['sigma^2 = 1/(n-1) sum_(i=1)^n (x_i - m)^2 where n = 5, m = 2, x = 1, 3, 2, 4, 5', 3.75],
    ['2 + 3 * 4 - 6/3', 12], ['-2^2', -4], ['(-2)^2', 4], ['2^3', 8], ['x^2 y where x = 3, y = 2', 18], ['a - b - c where a = 9, b = 2, c = 3', 4],
    ['n(n+1)/2 where n = 10', 55], ['sqrt(16) + |3 - 5|', 6], ['|a - b| c where a = 1, b = 4, c = 2', 6], ['\\sqrt[3]{-27}', -3], ['n! / 2 where n = 5', 60], ['n choose k where n = 5, k = 2', 10],
    ['product_(i=1)^5 i', 120], ['sum_(i=1)^3 sum_(j=1)^2 i j', 18], ['sum_(i=1)^3 i + 10', 16], ['sum_(i=1)^3 2 i', 12], ['sum_(i=1)^0 i', 0],
    ['exp(0) + ln(1)', 1], ['\\log_{10}{1000}', 3], ['sin 0 + cos 0', 1], ['sin(pi/2)', 1], ['\\sin^2 x + \\cos^2 x where x = 0.7', 1], ['max(1, 7, 3) - min(4, 2)', 5], ['max(x) where x = 4, 9, 2', 9],
    ['5,340 * 95%', 5073], ['hat f_k + x_1 where hat f_k = 1.5, x_1 = 2', 3.5], ['C_ult - C where C_ult = 9, C = 4', 5], ['x_(k+1) where x = 5, 6, 7, k = 2', 7],
    ['x_2 where x = 1, 5, x_2 = 8', 8], ['C_2,1 where C = 1, 2; 3, 4', 3], ['C_12 where C = 1, 2; 3, 4', 2], ['e^x where x = 0', 1], ['i + sum_(i=1)^3 i where i = 10', 16],
    ['factor * 2 where factor = 3', 6], ['IBNR / 2 where IBNR = 10', 5], ['x_i^2 where x = 3, 4, i = 2', 16], ['\\frac12 + \\frac{a}{b} where a = 1, b = 2', 1],
    ['a = b + 1 = c where b = 1, c = 2', 2], ['sum_(i=1)^2 |x_i| where x = -1, -2', 3],
  ])('%s', (typed, answer) => { expect(value(typed)).toBeCloseTo(answer, 10); });

  it('is exact enough for a number that has no short form', () => {
    expect(value('e^-x where x = 1')).toBeCloseTo(0.36787944117144233, 14);
    expect(value('2 pi r where r = 1.5')).toBeCloseTo(9.42477796076938, 12);
  });

  it('Mack’s factor and variance on a small triangle', () => {
    const C = [[100, 150, 165], [110, 170, null], [120, 174, null]] as const;
    const table: FindTable = () => ({ rows: C, name: 'Paid' });
    // Worked out here without the formula: k = 1, n = 4 accident years less one, three pairs.
    const from = [100, 110, 120]; const to = [150, 170, 174];
    const f = to.reduce((a, b) => a + b) / from.reduce((a, b) => a + b);
    const s2 = from.reduce((sum, c, i) => sum + c * (to[i] / c - f) ** 2, 0) / (4 - 1 - 1);
    expect(f).toBeCloseTo(494 / 330, 12);
    expect(value('hat f_k = (sum_(i=1)^(n-k) C_(i,k+1))/(sum_(i=1)^(n-k) C_i,k) where n = 4, k = 1, C = the table Paid', table)).toBeCloseTo(f, 12);
    expect(value(`hat sigma_k^2 = 1/(n-k-1) sum_(i=1)^(n-k) C_i,k (C_(i,k+1)/C_i,k - hat f_k)^2 where n = 4, k = 1, hat f_k = ${f}, C = the table Paid`, table)).toBeCloseTo(s2, 10);
    expect(problem('sum_(i=1)^3 C_i,3 where C = the table Paid', table)).toBe('C is empty in row 2, column 3');
  });
});

describe('what it cannot answer, it says', () => {
  it.each<[string, string]>([
    ['sigma = a/k where a = 1', 'k has no value'], ['x_i where i = 1', 'x has no value'], ['x_3 where i = 1', 'x_3 has no value'],
    ['a/b where a = 1, b = 0', 'This divides by zero'], ['0^-1', 'This divides by zero'],
    ['sum_(i=1)^3 x_i where x = 1, 2', 'x has 2 numbers, and number 3 is asked for'], ['x_0 where x = 1, 2', 'x has 2 numbers, and number 0 is asked for'], ['x_i where x = 1, 2, i = 1.5', 'x is counted in whole numbers, and 1.5 is asked for'],
    ['x + 1 where x = 1, 2', 'x is 2 numbers: say which one, as x_i'], ['C_1 where C = 1, 2; 3, 4', 'C is a table: it needs a row and a column, as C_i,k'],
    ['C_3,1 where C = 1, 2; 3, 4', 'C has 2 rows, and row 3 is asked for'], ['a where a = many', 'a: “many” is not a number'], ['a where a = 1, two', 'a: “two” is not a number'],
    ['C_1,1 where C = the table Paid', 'There is no table called Paid on this page'],
    ['sum_(i=1)^n i where n = 2000000', 'The sum has more than a million terms'], ['sum_(i=1)^2000 sum_(j=1)^2000 i j', 'The sum has more than a million terms'],
    ['sum x', 'The sum does not say where it starts and ends, as sum_(i=1)^n'], ['sqrt(x) where x = -4', 'This takes a root of -4, a number below zero'], ['ln(x) where x = 0', 'ln needs a number above zero, and this is 0'],
    ['x >= 2', 'This compares two sides, so it has no one answer'], ['integral_0^1 x', 'An integral is not worked out here'], ['a = ', 'a has no value'],
    ['x + 1 = 2 x where x = 3', 'The two sides differ: 4 and 6'], ['10^x where x = 400', 'The answer is too large to work out'], ['f(x) where x = 2', 'f has no value'],
    ['1, 2', 'A list between brackets is not one number'], ['a/ where a = 1', 'One place is still empty'],
  ])('%s', (typed, sentence) => { expect(problem(typed)).toBe(sentence); });

  it('does not choose between two readings', () => {
    expect(computeFormula('1/2x', new Map([['x', { kind: 'number', value: 4 }]]))).toHaveProperty('problem');
    expect(computeFormula('\\ln(x)^2', new Map([['x', { kind: 'number', value: 4 }]]))).toHaveProperty('problem');
    expect(work('log(100)')).toMatchObject({ value: Math.log(100), note: 'log is the natural log' });
  });

  it('never throws, whatever half of a formula it is given', () => {
    const long = '\\hat{\\sigma}_k^2 = \\frac{1}{n-k-1}\\sum_{i=1}^{n-k} C_{i,k}\\left(\\frac{C_{i,k+1}}{C_{i,k}} - \\hat{f}_k\\right)^2 + \\sqrt[3]{x}|y|\\max(1,2)';
    for (let i = 0; i <= long.length; i++) { const a = computeFormula(long.slice(0, i), new Map()); expect('problem' in a ? a.problem : a.value).toBeDefined(); }
    expect(computeFormula('('.repeat(50000), new Map())).toHaveProperty('problem');
  });
});

describe('the words after “where”', () => {
  it('go apart and come back the same', () => {
    const typed = 'a/n where a = 12, n = 5';
    expect(splitWhere(typed)).toEqual({ formula: 'a/n', values: 'a = 12, n = 5', half: false });
    expect(joinWhere('a/n', 'a = 12, n = 5')).toBe(typed);
    expect(splitWhere('a/n, where C_i,k = the table Paid').values).toBe('C_i,k = the table Paid');
    expect(splitWhere('\\frac{a}{n} where \\hat{f}_k = 1').formula).toBe('\\frac{a}{n}');
  });
  it('a “where” with no value in it is part of the formula', () => {
    expect(splitWhere('y = x where x > 0')).toEqual({ formula: 'y = x where x > 0', values: '', half: false });
    expect(splitWhere('a/n where n')).toMatchObject({ formula: 'a/n', half: true });
    expect(joinWhere('a/n', '')).toBe('a/n');
  });
  it('are read as numbers, lists and tables', () => {
    const e = readValues('n = 5, x_i = 1, 3, 2 and y = 1,2,3, p = 5,340, r = 80%, C_i,k = 1, 2; 3, 4');
    expect(e.map((v) => [v.name, v.kind, v.text])).toEqual([['n', 'number', '5'], ['x_i', 'list', '1, 3, 2'], ['y', 'list', '1,2,3'], ['p', 'number', '5,340'], ['r', 'number', '80%'], ['C_i,k', 'table', '1, 2; 3, 4']]);
    expect(e[1].key).toBe('x');
    expect(e[3].value).toEqual({ kind: 'number', value: 5340 });
    expect(e[4].value).toEqual({ kind: 'number', value: 0.8 });
  });
  it('a number is read and stepped the way it is written', () => {
    expect(readNumber('(1,234.5)')?.value).toBe(-1234.5);
    for (const no of ['', 'abc', '1 2', '1,23', '--1', '(3', '1.2.3']) expect(readNumber(no), no).toBeNull();
    expect(stepNumber('5', 1, false)).toBe('6');
    expect(stepNumber('0.30', -4, false)).toBe('0.26');
    expect(stepNumber('80%', 1, false)).toBe('81%');
    expect(stepNumber('5,340', 1, true)).toBe('5,350');
    expect(stepNumber('995', 10, true)).toBe('1005');
    expect(stepNumber('$1,000', -1, false)).toBe('$999');
    expect(stepNumber('1', -3, true)).toBe('-2');
  });
  it('an answer is shown short, and says when it is rounded', () => {
    expect([1 / 3, 1234567.891, 0.1 + 0.2, 1.5e-9, -0, 3e20, 42].map(showNumber)).toEqual(['0.333333', '1,234,567.89', '0.3', '1.5 × 10^-9', '0', '3 × 10^20', '42']);
    expect([1 / 3, 0.1 + 0.2, 42, 3.75, 0].map(isRounded)).toEqual([true, false, false, false, false]);
  });
});
