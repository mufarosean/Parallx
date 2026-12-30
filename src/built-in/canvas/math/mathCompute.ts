// mathCompute.ts — the arithmetic of a formula
//
// Reads the LaTeX a formula is kept in and works it out with the values given
// for its symbols. It answers with a number, or with one plain sentence saying
// what is missing: never a part of an answer, and never one of two readings
// when the formula can be read two ways. Pure; nothing of it is run as code.

import { latexToWords } from './mathWords.js';
import { ACCENTS, GREEK } from './mathVocabulary.js';

/** A cell of a table: its number, empty (null), or the text that is not one. */
export type Cell = number | null | string;
export type MathValue =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'list'; readonly items: readonly number[] }
  | { readonly kind: 'table'; readonly rows: readonly (readonly Cell[])[] };
/** Values by the symbol's key (`symbolKey`). */
export type MathValues = ReadonlyMap<string, MathValue>;
export type MathAnswer = { readonly value: number; readonly note?: string } | { readonly problem: string };

/** More steps than this in one formula's sums are refused, so the page never waits. */
const MOST_TERMS = 1e6;

class Problem extends Error {}
const fail = (sentence: string): never => { throw new Problem(sentence); };

// ── Tokens ──────────────────────────────────────────────────────────────────

const IGNORED = /^(?:\s+|~|\\[,;:!> ]|\\(?:quad|qquad|displaystyle|textstyle|limits|nolimits|big|Big|bigg|Bigg|bigl|bigr|Bigl|Bigr)(?![a-zA-Z]))/;

function tokenize(latex: string): string[] {
  const out: string[] = [];
  for (let s = latex; s;) {
    const skip = IGNORED.exec(s);
    if (skip) { s = s.slice(skip[0].length); continue; }
    // The two bars of |x| are told apart when they are written \left| and \right|.
    const bar = /^\\(left|right)\s*(\||\\[lr]?vert(?![a-zA-Z]))/.exec(s) ?? /^\\([lr])vert(?![a-zA-Z])/.exec(s);
    if (bar) { out.push(bar[1][0] === 'l' ? '\\lvert' : '\\rvert'); s = s.slice(bar[0].length); continue; }
    const size = /^\\(?:left|right)(?![a-zA-Z])\s*\.?/.exec(s);
    if (size) { s = s.slice(size[0].length); continue; }
    const t = /^(?:\\[a-zA-Z]+\*?|\\[\s\S]|\{,\}|[\s\S])/.exec(s)![0];
    out.push(t); s = s.slice(t.length);
  }
  return out;
}

const OPENS = '({['; const CLOSES = ')}]';
/** Cut a row of tokens at every `mark` that is outside brackets. */
function cut(tokens: readonly string[], mark: (t: string) => boolean): string[][] {
  const out: string[][] = [[]]; let depth = 0;
  for (const t of tokens) {
    if (OPENS.includes(t)) depth++; else if (CLOSES.includes(t)) depth--;
    if (depth === 0 && mark(t)) out.push([]); else out[out.length - 1].push(t);
  }
  return out;
}

const written = (tokens: readonly string[]): string => tokens.reduce((s, t) => s + (/\\[a-zA-Z]+$/.test(s) && /^[a-zA-Z]/.test(t) ? ' ' : '') + t, '');

// ── Symbols ─────────────────────────────────────────────────────────────────

interface Symbol { readonly base: string; readonly sub: readonly string[]; readonly key: string }

const ACCENT_COMMANDS: ReadonlyMap<string, string> = new Map(Object.values(ACCENTS).flatMap(([one, wide]) => [[one, one], [wide, one]] as Array<[string, string]>));
const NAMING = new Set(['\\mathrm', '\\text', '\\operatorname', '\\mathbf', '\\mathbb', '\\mathcal', '\\mathit', '\\boldsymbol', '\\textbf']);
const isSymbol = (t: string | undefined): boolean => !!t && (/^[A-Za-z]$/.test(t) || GREEK.has(t.slice(1)) || ['\\ell', '\\hbar', '\\varrho', '\\varsigma', '\\varpi'].includes(t) || ACCENT_COMMANDS.has(t) || NAMING.has(t));
const keyOf = (base: string, sub: readonly string[]): string => (sub.length ? `${base}_{${written(sub)}}` : base);
/** The symbol as he would say it. */
const said = (latex: string): string => (latexToWords(latex) ?? latex.replace(/\\(?:text|mathrm|operatorname)\{([^{}]*)\}/g, '$1').replace(/\\/g, '')).replace(/^"(.*)"$/, '$1');

type Env = { readonly bound: Record<string, number>; terms: number };
type Work = (env: Env) => number;

const FUNCTIONS: Readonly<Record<string, (x: number, name: string) => number>> = {
  '\\ln': (x) => (x > 0 ? Math.log(x) : fail(`ln needs a number above zero, and this is ${showNumber(x)}`)),
  '\\log': (x) => (x > 0 ? Math.log(x) : fail(`log needs a number above zero, and this is ${showNumber(x)}`)),
  '\\exp': Math.exp, '\\sin': Math.sin, '\\cos': Math.cos, '\\tan': Math.tan,
  '\\arcsin': (x) => (Math.abs(x) <= 1 ? Math.asin(x) : fail('arcsin needs a number from -1 to 1')), '\\arccos': (x) => (Math.abs(x) <= 1 ? Math.acos(x) : fail('arccos needs a number from -1 to 1')), '\\arctan': Math.atan,
  '\\sinh': Math.sinh, '\\cosh': Math.cosh, '\\tanh': Math.tanh,
};
const TIMES = new Set(['*', '\\cdot', '\\times', '\\ast']);
const CANNOT: Readonly<Record<string, string>> = {
  '\\int': 'An integral is not worked out here', '\\lim': 'A limit is not worked out here', '\\partial': 'A derivative is not worked out here', '\\nabla': 'A derivative is not worked out here',
  '\\infty': 'Infinity is not a number to work with', '\\begin': 'A formula of several lines, or a matrix, is not worked out here', '\\pm': 'A plus or minus has two answers', '\\mp': 'A plus or minus has two answers',
};

class Parser {
  private _i = 0;
  private _bars = 0;
  usedLog = false;
  constructor(private readonly _t: readonly string[], private readonly _values: MathValues, private readonly _parent?: Parser) {}

  whole(): Work {
    if (!this._t.length) fail('One place is still empty');
    const w = this._sum();
    if (this._i < this._t.length) this._cannot(this._t[this._i]);
    return w;
  }

  /** The whole row as one symbol, or null. */
  symbolOnly(): Symbol | null {
    if (!isSymbol(this._peek())) return null;
    const s = this._symbol();
    return this._i === this._t.length ? s : null;
  }

  private _peek(): string | undefined { return this._t[this._i]; }
  private _take(t: string): boolean { if (this._peek() !== t) return false; this._i++; return true; }
  private _cannot(t: string | undefined): never {
    if (t === undefined) return fail('One place is still empty');
    if (t === ',') return fail('A list between brackets is not one number');
    return fail(CANNOT[t] ?? `“${t.replace(/^\\/, '')}” is not something this can work out`);
  }
  private _inside(tokens: readonly string[]): Work {
    const p = new Parser(tokens, this._values, this);
    return p.whole();
  }
  private _noteLog(): void { this.usedLog = true; this._parent?._noteLog(); }

  /** `{…}`, or the one thing that stands without braces. */
  private _arg(): string[] {
    const t = this._t[this._i++];
    if (t === undefined) return [];
    if (t !== '{') return ACCENT_COMMANDS.has(t) || NAMING.has(t) ? [t, '{', ...this._arg(), '}'] : [t];
    return this._until('}');
  }
  private _until(close: string): string[] {
    const from = this._i;
    for (let depth = 0; this._i < this._t.length; this._i++) {
      const t = this._t[this._i];
      if (depth === 0 && (t === close || (close !== '}' && CLOSES.includes(t)))) return this._t.slice(from, this._i++);
      if (OPENS.includes(t)) depth++; else if (CLOSES.includes(t)) depth--;
    }
    return fail('A bracket is still open');
  }

  private _sum(): Work {
    let left = this._product();
    for (;;) {
      const minus = this._peek() === '-';
      if (!minus && this._peek() !== '+') return left;
      this._i++;
      const a = left; const b = this._product();
      left = minus ? (e) => a(e) - b(e) : (e) => a(e) + b(e);
    }
  }

  private _product(): Work {
    if (this._take('-')) { const a = this._product(); return (e) => -a(e); }
    this._take('+');
    let left = this._factor();
    let slash = false;
    for (let t = this._peek(); t !== undefined; t = this._peek()) {
      const a = left;
      if (TIMES.has(t) || t === '/' || t === '\\div') {
        this._i++;
        slash = t === '/';
        const minus = this._take('-'); const b = this._factor();
        const right: Work = minus ? (e) => -b(e) : b;
        left = t === '/' || t === '\\div' ? divide(a, right) : (e) => a(e) * right(e);
      } else if (this._starts(t)) {
        // 1/2x: is the x below the line?
        if (slash) fail('What is after “/” can be read two ways: write a fraction');
        const b = this._factor();
        left = (e) => a(e) * b(e);
      } else break;
    }
    return left;
  }

  private _starts(t: string): boolean {
    return /^[0-9.([{]$/.test(t) || (t === '|' && this._bars === 0) || t === '\\lvert' || t === '\\frac' || t === '\\dfrac' || t === '\\tfrac' || t === '\\binom' || t === '\\sqrt' || t === '\\{'
      || t === '\\sum' || t === '\\prod' || t === '\\max' || t === '\\min' || t in FUNCTIONS || t === '\\pi' || isSymbol(t);
  }

  /** One quantity with its exponent. */
  private _factor(): Work {
    const t = this._peek();
    if (t === undefined || !this._starts(t)) return this._cannot(t);
    if (t === '\\sum' || t === '\\prod') { this._i++; return this._big(t === '\\sum'); }
    if (t in FUNCTIONS) { this._i++; return this._function(t); }
    if (t === '\\max' || t === '\\min') { this._i++; return this._extreme(t === '\\max' ? 'max' : 'min'); }
    return this._raised(this._quantity(t));
  }

  private _raised(base: Work): Work {
    let w = base;
    for (;;) {
      if (this._take('!')) { const a = w; w = (e) => factorial(a(e)); }
      else if (this._take('\\%')) { const a = w; w = (e) => a(e) / 100; }
      else if (this._take('^')) {
        const up = this._arg();
        if (this._peek() === '^') fail('One symbol has two exponents');
        const a = w; const b = this._inside(up);
        w = (e) => power(a(e), b(e));
      } else return w;
    }
  }

  private _quantity(t: string): Work {
    if (/^[0-9.]$/.test(t)) return this._number();
    if (isSymbol(t)) return this._read(this._symbol());
    this._i++;
    if (t === '\\{') return fail('A set is not one number');
    if (OPENS.includes(t)) return this._inside(this._until(t === '{' ? '}' : t === '(' ? ')' : ']'));
    if (t === '|') {
      this._bars++; const a = this._sum(); this._bars--;
      if (!this._take('|')) fail('A bar is still open');
      return (e) => Math.abs(a(e));
    }
    if (t === '\\lvert') {
      const a = this._sum();
      if (!this._take('\\rvert')) fail('A bar is still open');
      return (e) => Math.abs(a(e));
    }
    if (t === '\\sqrt') {
      let n: Work | null = null;
      if (this._take('[')) n = this._inside(this._until(']'));
      const under = this._inside(this._arg());
      return (e) => root(under(e), n ? n(e) : 2);
    }
    if (t === '\\binom') { const n = this._inside(this._arg()); const k = this._inside(this._arg()); return (e) => choose(n(e), k(e)); }
    // A fraction
    const top = this._arg(); const bottom = this._arg();
    return divide(this._inside(top), this._inside(bottom));
  }

  private _number(): Work {
    let text = '';
    for (let t = this._peek(); t !== undefined && (/^[0-9]$/.test(t) || t === '{,}' || (t === '.' && !text.includes('.'))); t = this._peek()) { text += t === '{,}' ? '' : t; this._i++; }
    const n = Number(text);
    if (text === '.' || !Number.isFinite(n)) fail(`“${text}” is not a number`);
    return () => n;
  }

  private _symbol(): Symbol {
    const t = this._t[this._i++];
    let base = t;
    if (ACCENT_COMMANDS.has(t)) base = `${ACCENT_COMMANDS.get(t)}{${written(this._arg())}}`;
    else if (NAMING.has(t)) base = `${t}{${written(this._arg())}}`;
    while (this._peek() === '\'' || (this._peek() === '^' && this._t[this._i + 1] === '\\prime')) { this._i += this._peek() === '^' ? 2 : 1; base += '\''; }
    let sub: string[] = [];
    // An index may be written after the exponent: x^2_i.
    if (this._peek() === '^') {
      const at = this._i; this._i++; this._arg();
      if (this._peek() === '_') { const mark = this._i; this._i++; sub = this._arg(); const after = this._i; (this._t as string[]).splice(mark, after - mark); }
      this._i = at;
    } else if (this._take('_')) sub = this._arg();
    return { base, sub, key: keyOf(base, sub) };
  }

  private _read(s: Symbol): Work {
    const exact = this._values.get(s.key);
    if (exact?.kind === 'number') return () => exact.value;
    const many = this._values.get(s.base);
    if (!s.sub.length) {
      const own = s.base;
      if (many && many.kind !== 'number') { const text = many.kind === 'list' ? `${said(own)} is ${many.items.length} numbers: say which one, as ${said(own)}_i` : `${said(own)} is a table: it needs a row and a column, as ${said(own)}_i,k`; return () => fail(text); }
      return (e) => {
        if (own in e.bound) return e.bound[own];
        if (own === 'e') return Math.E;
        if (own === '\\pi') return Math.PI;
        return fail(`${said(own)} has no value`);
      };
    }
    if (!many || many.kind === 'number') {
      const counted = s.sub.every((t) => /^[a-z,]$/i.test(t));
      const text = `${said(counted ? s.base : `${s.base}_{${written(s.sub)}}`)} has no value`;
      return () => fail(text);
    }
    const name = said(s.base);
    if (many.kind === 'list') {
      const at = this._index(s.sub, name);
      return (e) => many.items[at(e) - 1] ?? fail(`${name} has ${many.items.length} numbers, and number ${at(e)} is asked for`);
    }
    const parts = cut(s.sub, (t) => t === ',');
    const both = parts.length === 1 && s.sub.length === 2 && s.sub.every((t) => /^\w$/.test(t)) ? [[s.sub[0]], [s.sub[1]]] : parts;
    const { rows } = many; const wide = Math.max(0, ...rows.map((r) => r.length));
    if (both.length === 1 && (wide === 1 || rows.length === 1)) both.splice(wide === 1 ? 1 : 0, 0, ['1']);
    if (both.length !== 2) return fail(`${name} is a table: it needs a row and a column, as ${name}_i,k`);
    const row = this._index(both[0], name); const column = this._index(both[1], name);
    return (e) => {
      const i = row(e); const k = column(e);
      if (i < 1 || i > rows.length) return fail(`${name} has ${rows.length} rows, and row ${i} is asked for`);
      if (k < 1 || k > wide) return fail(`${name} has ${wide} columns, and column ${k} is asked for`);
      const cell = rows[i - 1][k - 1] ?? null;
      if (cell === null) return fail(`${name} is empty in row ${i}, column ${k}`);
      return typeof cell === 'number' ? cell : fail(`${name} has “${cell}” in row ${i}, column ${k}, which is not a number`);
    };
  }

  private _index(tokens: readonly string[], name: string): Work {
    const w = this._inside(tokens);
    return (e) => { const n = w(e); return Number.isInteger(n) ? n : fail(`${name} is counted in whole numbers, and ${showNumber(n)} is asked for`); };
  }

  private _function(name: string): Work {
    if (this._peek() === '^') {
      this._i++; const up = this._arg();
      if (up[0] === '-') fail(`${name.slice(1)} with a power below zero can be read two ways`);
      const p = this._inside(up);
      const a = this._function(name);
      return (e) => power(a(e), p(e));
    }
    let base: Work | null = null;
    if (name === '\\log' && this._take('_')) base = this._inside(this._arg());
    else if (name === '\\log') this._noteLog();
    const f = FUNCTIONS[name];
    let of: Work;
    if (this._peek() === '(' || this._peek() === '[' || this._peek() === '{') {
      const close = { '(': ')', '[': ']', '{': '}' }[this._t[this._i++] as '(']!;
      of = this._inside(this._until(close));
      if (this._peek() === '^') fail(`${name.slice(1)} of a bracket with a power can be read two ways: put the power inside or around it`);
    } else {
      of = this._factor();
      for (let t = this._peek(); t !== undefined && this._starts(t) && !(t in FUNCTIONS) && !['\\sum', '\\prod', '\\max', '\\min'].includes(t); t = this._peek()) { const a = of; const b = this._factor(); of = (e) => a(e) * b(e); }
    }
    return base ? (e) => { const b = base!(e); return b > 0 && b !== 1 ? f(of(e), name) / Math.log(b) : fail('The base of a log is above zero and not 1'); } : (e) => f(of(e), name);
  }

  private _extreme(which: 'max' | 'min'): Work {
    if (this._peek() === '_') fail(`${which} over an index is not worked out here`);
    const open = this._t[this._i++];
    if (open !== '(' && open !== '\\{' && open !== '[') return fail(`${which} needs its numbers between brackets`);
    let inside: string[];
    if (open === '\\{') { const end = this._t.indexOf('\\}', this._i); if (end < 0) fail('A bracket is still open'); inside = this._t.slice(this._i, end); this._i = end + 1; } else inside = this._until(open === '(' ? ')' : ']');
    const parts = cut(inside, (t) => t === ',');
    const alone = parts.length === 1 ? new Parser(parts[0], this._values).symbolOnly() : null;
    const list = alone && this._values.get(alone.key);
    if (list?.kind === 'list') { const n = list.items.reduce((a, b) => Math[which](a, b)); return this._raised(() => n); }
    const all = parts.map((p) => this._inside(p));
    return this._raised((e) => all.map((w) => w(e)).reduce((a, b) => Math[which](a, b)));
  }

  /** A sum or product: its index, its two ends, and the term after it. */
  private _big(adds: boolean): Work {
    const word = adds ? 'sum' : 'product';
    let low: string[] = []; let high: string[] = [];
    for (;;) { if (this._take('_')) low = this._arg(); else if (this._take('^')) high = this._arg(); else break; }
    const [index, start, more] = cut(low, (t) => t === '=');
    if (!start || more || !high.length || cut(low, (t) => t === ',').length > 1) return fail(`The ${word} does not say where it starts and ends, as ${word}_(i=1)^n`);
    const name = new Parser(index, new Map()).symbolOnly()?.key;
    if (!name) return fail(`The ${word} does not say what it counts, as ${word}_(i=1)^n`);
    const from = this._inside(start); const to = this._inside(high);
    // The index is the sum's own, whatever value its letter has outside.
    const outside = this._values.has(name) ? new Map([...this._values].filter(([k]) => k !== name)) : this._values;
    const rest = new Parser(this._t.slice(this._i), outside, this);
    rest._bars = this._bars;
    const term = rest._product(); this._i += rest._i;
    return (e) => {
      const a = from(e); const b = to(e);
      if (!Number.isInteger(a) || !Number.isInteger(b)) return fail(`The ${word} counts in whole numbers, and it goes from ${showNumber(a)} to ${showNumber(b)}`);
      e.terms += Math.max(0, b - a + 1);
      if (e.terms > MOST_TERMS) return fail(`The ${word} has more than a million terms`);
      const was = e.bound[name]; const had = name in e.bound;
      let total = adds ? 0 : 1;
      for (let i = a; i <= b; i++) { e.bound[name] = i; const v = term(e); total = adds ? total + v : total * v; }
      if (had) e.bound[name] = was; else delete e.bound[name];
      return total;
    };
  }
}

const divide = (a: Work, b: Work): Work => (e) => { const over = b(e); return over === 0 ? fail('This divides by zero') : a(e) / over; };
function power(a: number, b: number): number {
  if (a === 0 && b < 0) return fail('This divides by zero');
  const n = a ** b;
  return Number.isNaN(n) ? fail(`${showNumber(a)} cannot be raised to ${showNumber(b)}`) : n;
}
function root(x: number, n: number): number {
  if (n === 0) return fail('A root of order zero has no value');
  if (x < 0) return Number.isInteger(n) && Math.abs(n % 2) === 1 ? -power(-x, 1 / n) : fail(`This takes a root of ${showNumber(x)}, a number below zero`);
  return n === 2 ? Math.sqrt(x) : n === 3 ? Math.cbrt(x) : power(x, 1 / n);
}
function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) return fail('A factorial needs a whole number, zero or more');
  let f = 1; for (let i = 2; i <= n && f < Infinity; i++) f *= i;
  return f;
}
function choose(n: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0) return fail('A choice counts in whole numbers, zero or more');
  if (k > n) return 0;
  const m = Math.min(k, n - k);
  if (m > MOST_TERMS) return fail('This choice has more than a million steps');
  let c = 1; for (let i = 1; i <= m; i++) c = (c * (n - m + i)) / i;
  return Math.round(c) === c || c > 2 ** 53 ? c : Math.round(c);
}

// ── A formula and its values ────────────────────────────────────────────────

/** The name a value is kept under: `\hat{f}_{k}` however it is written. */
export function symbolKey(latex: string): { readonly key: string; readonly base: string; readonly indexed: boolean } | null {
  try {
    const s = new Parser(tokenize(latex), new Map()).symbolOnly();
    return s && { key: s.key, base: s.base, indexed: s.sub.length > 0 && s.sub.every((t) => /^[a-zA-Z,]$/.test(t)) };
  } catch { return null; }
}

/** Is this side only a name? */
function symbolAlone(side: readonly string[]): boolean {
  try {
    const p = new Parser([...side], new Map());
    if (p.symbolOnly()) return true;
    // A name with a power (sigma^2) is what a formula is often for.
    const at = side.lastIndexOf('^');
    if (at < 0) return false;
    const up = side.slice(at + 1); const down = side.slice(0, at);
    const one = up.length === 1 || (up[0] === '{' && up.indexOf('}') === up.length - 1);
    return one && !!new Parser([...down], new Map()).symbolOnly();
  } catch { return false; }
}

const EQUALS = new Set(['=', '\\coloneqq', '\\approx', '\\equiv']);
const COMPARES = new Set(['<', '>', '\\le', '\\leq', '\\ge', '\\geq', '\\ne', '\\neq', '\\to', '\\sim', '\\propto', '\\in', '\\Rightarrow', '\\Leftrightarrow', '\\ll', '\\gg', '\\mid']);

/** Work the formula out. Of `a = b`, the side that says how: a symbol standing alone is only its name. */
export function computeFormula(latex: string, values: MathValues): MathAnswer {
  try {
    const tokens = tokenize(latex);
    if (tokens.includes('\\begin')) fail(CANNOT['\\begin']);
    if (cut(tokens, (t) => COMPARES.has(t)).length > 1) fail('This compares two sides, so it has no one answer');
    const sides = cut(tokens, (t) => EQUALS.has(t)).filter((s) => s.length);
    if (!sides.length) fail('There is no formula yet');
    const says = sides.length > 1 ? sides.filter((s) => !symbolAlone(s)) : sides;
    let note: string | undefined; let first: string | null = null;
    const got: number[] = [];
    for (const side of (says.length ? says : sides).reverse()) {
      try {
        const p = new Parser([...side], values);
        const n = p.whole()({ bound: {}, terms: 0 });
        if (!Number.isFinite(n)) fail('The answer is too large to work out');
        if (p.usedLog) note = 'log is the natural log';
        got.push(n);
      } catch (err) { if (!(err instanceof Problem)) throw err; first ??= err.message; }
    }
    if (!got.length) return { problem: first! };
    const other = got.find((n) => Math.abs(n - got[0]) > 1e-9 * Math.max(Math.abs(n), Math.abs(got[0])));
    if (other !== undefined) return { problem: `The two sides differ: ${showNumber(other)} and ${showNumber(got[0])}` };
    return note ? { value: got[0], note } : { value: got[0] };
  } catch (err) {
    if (err instanceof Problem) return { problem: err.message };
    return { problem: 'This formula is too deep to work out' };
  }
}

/** A number as a person reads it: 1,234.57, 0.333333, 1.2 × 10^-7. */
export function showNumber(n: number): string {
  if (n === 0 || Object.is(n, -0)) return '0';
  const size = Math.abs(n);
  if (size >= 1e15 || size < 1e-6) {
    const [m, e] = n.toExponential(5).split('e');
    return `${Number(m)} × 10^${Number(e)}`;
  }
  const format = size >= 1000 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 6 };
  return new Intl.NumberFormat('en-US', format).format(n);
}

/** Does the number shown stand for a longer one? */
export function isRounded(n: number): boolean {
  if (n === 0) return false;
  const m = /^(-?[\d.,]+)(?: × 10\^(-?\d+))?$/.exec(showNumber(n));
  return !m || Math.abs(Number(m[1].replace(/,/g, '')) * 10 ** Number(m[2] ?? 0) - n) > Math.abs(n) * 1e-12;
}
