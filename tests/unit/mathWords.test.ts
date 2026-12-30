// mathWords.test.ts — plain math to LaTeX, back again, and what the field offers.
import { describe, it, expect } from 'vitest';
import katex from 'katex';
import { latexToWords, readMath, sameFormula, textToMath, typedMath, usedSymbols } from '../../src/built-in/canvas/math/mathWords';
import { emptyPlace, halfTyped, offersAt } from '../../src/built-in/canvas/math/mathCompletions';
import { CONSTANTS, FUNCTIONS, GREEK, BIG, OPERATORS } from '../../src/built-in/canvas/math/mathVocabulary';

const draws = (tex: string) => { katex.renderToString(tex, { throwOnError: true, strict: false }); return true; };

const READS: Array<[string, string]> = [
  ['sum', '\\sum'], ['hat f', '\\hat{f}'], ['sigma^2', '\\sigma^2'], ['C_ik', 'C_{ik}'], ['C i k', 'C_{ik}'], ['C sub i k', 'C_{ik}'], ['a/b', '\\frac{a}{b}'],
  ['sqrt(x+1)/2', '\\frac{\\sqrt{x + 1}}{2}'], ['square root of n', '\\sqrt{n}'], ['f hat k', '\\hat{f}_k'], ['sigma hat squared', '\\hat{\\sigma}^2'],
  ['x >= 0', 'x \\ge 0'], ['x -> 0', 'x \\to 0'], ['x greater than or equal to 2', 'x \\ge 2'],
  ['sum_(i=1)^(n-k) C_i,k', '\\sum_{i = 1}^{n - k} C_{i,k}'], ['sum from i=1 to n of C_ik', '\\sum_{i = 1}^n C_{ik}'], ['sum over i of C_i', '\\sum_i C_i'],
  ['n(n+1)/2', '\\frac{n(n + 1)}{2}'], ['1/(n-k-1)', '\\frac{1}{n - k - 1}'], ['a + b, over n - 1', '\\frac{a + b}{n - 1}'], ['f(x_1,x_2)', 'f(x_1, x_2)'],
  ['P(A|B)', 'P(A \\mid B)'], ['|x|/2', '\\frac{|x|}{2}'], ['[1, 2; 3, 4]', '\\begin{bmatrix}1 & 2 \\\\ 3 & 4\\end{bmatrix}'], ['[0, 1)', '[0, 1)'],
  ['e^rt', 'e^{rt}'], ['x^2y', 'x^2y'], ['C_ult', 'C_{\\mathrm{ult}}'], ['5,340 * 95%', '5{,}340 \\cdot 95\\%'], ['n choose k', '\\binom{n}{k}'],
  ['IBNR = "paid losses" + x', '\\mathrm{IBNR} = \\text{paid losses} + x'], ['Var(X) = sigma^2/n', '\\operatorname{Var}(X) = \\frac{\\sigma^2}{n}'],
  ['a=', 'a ='], ["f'(x)", "f'(x)"], ['a = b\n= c', '\\begin{aligned}a &= b \\\\ &= c\\end{aligned}'], ['\\sigma^2 = sum C_ik', '\\sigma^2 = \\sum C_{ik}'], ['(a+b', '(a + b)'],
];

describe('words to LaTeX', () => {
  it.each(READS)('%s', (typed, latex) => {
    const r = readMath(typed);
    expect(r.latex).toBe(latex);
    expect(r.unread).toEqual([]);
    expect(draws(r.latex)).toBe(true);
  });

  it('LaTeX typed directly passes through, with or without its signs', () => {
    const tex = '\\frac{1}{n}\\sum_{i=1}^{n} x_i^{2} \\le C_{ik}';
    for (const typed of [tex, `$${tex}$`, `$$${tex}$$`, `\\[${tex}\\]`]) expect(readMath(typed)).toMatchObject({ latex: tex, asLatex: true });
  });

  it('names what it cannot read and keeps it as a word', () => {
    const r = readMath('sum of C i k times (factor minus f hat k) squared, over n - k - 1');
    expect(r.unread).toEqual(['factor']);
    expect(r.latex).toBe('\\frac{\\sum C_{ik} \\times (\\text{factor} - \\hat{f}_k)^2}{n - k - 1}');
    expect(readMath('paid losses / 2').latex).toContain('\\text{');
  });

  it('counts empty places, draws a box there, and keeps no empty index', () => {
    expect(readMath('a/')).toMatchObject({ holes: 1, latex: '\\frac{a}{}' });
    expect(readMath('sum_()^() x')).toMatchObject({ holes: 2, latex: '\\sum x' });
    expect(readMath('sum_()^()').preview).toContain('\\square');
  });

  it('every word in the tables can be drawn, and nothing half typed throws', () => {
    for (const w of [...GREEK, ...Object.keys({ ...CONSTANTS, ...FUNCTIONS, ...BIG, ...OPERATORS })]) if (w !== 'degrees') expect(draws(readMath(`${w} x`).latex), w).toBe(true);
    const long = '1/(n-k-1) sum_(i=1)^(n-k) C_i,k (C_(i,k+1)/C_i,k - hat f_k)^2 + "a b" [1;2] |x| \\frac{a}{b}';
    for (let i = 0; i <= long.length; i++) expect(typeof readMath(long.slice(0, i)).latex).toBe('string');
  });
});

describe('LaTeX to words', () => {
  it.each([
    ['\\hat{\\sigma}_k^2 = \\frac{1}{n-k-1}\\sum_{i=1}^{n-k} C_{i,k}\\left(\\frac{C_{i,k+1}}{C_{i,k}} - \\hat{f}_k\\right)^2', 'hat sigma_k^2 = 1/(n - k - 1) sum_(i=1)^(n-k) C_i,k (C_(i,k+1)/C_i,k - hat f_k)^2'],
    ['E = mc^2', 'E = mc^2'], ['\\sqrt{2\\pi}', 'sqrt(2 pi)'], ['P(A \\mid B)', 'P(A|B)'], ['\\text{Paid} = 3', '"Paid" = 3'],
  ])('%s', (tex, words) => { expect(latexToWords(tex)).toBe(words); });

  it('answers only when its words read back as the same formula', () => {
    expect(latexToWords('\\int_0^\\infty e^{-x}\\,dx')).toBeNull();
    for (const [, tex] of READS) { const w = latexToWords(tex); if (w) expect(sameFormula(readMath(w).latex, tex), w).toBe(true); }
  });

  it('text of the page and text between $ become formulas only when read whole', () => {
    expect(textToMath('sigma^2')).toBe('\\sigma^2');
    expect(textToMath('the paid losses')).toBe('the paid losses');
    expect(typedMath('a=')).toBe('a=');
    expect(typedMath('sigma^2')).toBe('\\sigma^2');
    expect(typedMath('C_ik')).toBe('C_ik');
  });
});

describe('what the field offers', () => {
  const used = usedSymbols(['\\hat{f}_k = C_{i,k} + C_{i,k}', 'x + y']);
  const labels = (text: string, at = text.length) => offersAt(text, at, used).offers.map((o) => o.label);

  it('the page’s own symbols first, most used first', () => {
    expect(used.map((u) => u.words)).toEqual(['C_i,k', 'hat f_k']);
    expect(labels('1/C')).toEqual(['C_i,k']);
    expect(labels('hat f')).toEqual(['hat f_k']);
  });

  it('half a word may be taken by Enter; a word that means something waits for Tab', () => {
    expect(offersAt('sig', 3, used)).toMatchObject({ complete: false });
    expect(labels('sig')).toEqual(['sigma']);
    expect(offersAt('C', 1, used).complete).toBe(true);
    expect(offersAt('sum', 3, used)).toMatchObject({ complete: true, offers: [{ place: 'sum_()^() ' }] });
    expect(labels('\\sig')).toEqual(['sigma']);
    expect(offersAt('\\sig', 4, used).offers[0].place).toBe('\\sigma');
  });

  it('nothing for an index, a finished symbol or the middle of a word', () => {
    expect(labels('x_al')).toEqual([]);
    expect(labels('sigma')).toEqual([]);
    expect(labels('sigma', 3)).toEqual([]);
  });

  it('a longer word on its way keeps the formula drawn before it', () => {
    expect(halfTyped('x + sig', 7)).toBe(true);
    expect(halfTyped('x + sigma', 9)).toBe(false);
    expect(halfTyped('xy', 2)).toBe(false);
  });

  it('finds the empty places both ways', () => {
    expect(emptyPlace('sum_()^()', 0, false)).toBe(5);
    expect(emptyPlace('sum_(a)^()', 7, false)).toBe(9);
    expect(emptyPlace('sum_()^()', 8, true)).toBe(5);
    expect(emptyPlace('a', 1, true)).toBe(-1);
  });
});
