// mathWords.ts — plain math to LaTeX, and LaTeX back to plain math
//
// `readMath` turns what a person types (`sum C_ik/n`, `hat f`, `sigma^2 >= 0`)
// into LaTeX, the same way every time and with no AI. LaTeX typed directly
// passes through. `latexToWords` is the way back, so a formula opened again
// shows what a person would type; it answers only when reading its answer
// gives the very same formula, so nothing is changed by opening one.
//
// Pure: no DOM and no renderer. Whether LaTeX can be drawn is mathRender.ts.

import {
  ACCENTS, BIG, CONSTANTS, FUNCTIONS, GREEK, JOINING, OPERATORS, PHRASES, RELATIONS, SIGNS, SILENT, STRUCTURE, knownWord,
} from './mathVocabulary.js';

export interface MathReading {
  /** What to keep. Words that could not be read are in it as words. */
  readonly latex: string;
  /** The same with a box at every empty place, to draw while typing. */
  readonly preview: string;
  /** Words that are not math the reader knows. */
  readonly unread: readonly string[];
  /** Empty places: a fraction with no bottom, a bare exponent. */
  readonly holes: number;
  /** True when the text was LaTeX and was passed through as it is. */
  readonly asLatex: boolean;
}

/** Stands for an empty place until the reading is finished. */
const HOLE = '\uE000';
/** Letters that count things: after a capital they are its index (`C i k`). */
const INDEX = /^[ijklmntIJ]$/;

interface Token {
  readonly kind: 'num' | 'word' | 'sign' | 'raw' | 'quote' | 'char';
  readonly text: string;
  /** A space came before it. */
  readonly sp: boolean;
}

interface Item {
  tex: string;
  readonly kind: 'factor' | 'op' | 'big' | 'text' | 'punct';
  readonly sp: boolean;
  /** What a bracketed group holds: a fraction or an exponent drops the brackets. */
  readonly inner?: string;
  /** One symbol with nothing on it yet: takes a spoken index or accent. */
  readonly symbol?: 'plain' | 'accented' | undefined;
  readonly unread?: boolean;
}

// ── Tokens ──────────────────────────────────────────────────────────────────

/** The end of the balanced `{…}` or `[…]` that starts at `at`. */
function closingBrace(s: string, at: number): number {
  const open = s[at]; const close = open === '{' ? '}' : ']';
  let depth = 0;
  for (let i = at; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === open) depth++;
    else if (s[i] === close && --depth === 0) return i;
  }
  return s.length - 1;
}

/** A LaTeX command with everything that belongs to it, taken as it is. */
function rawCommand(s: string, at: number): string {
  const env = /^\\begin\{([^}]*)\}/.exec(s.slice(at));
  if (env) {
    const end = s.indexOf(`\\end{${env[1]}}`, at);
    return end < 0 ? s.slice(at) : s.slice(at, end + `\\end{${env[1]}}`.length);
  }
  if (s.startsWith('\\left', at) && !/[a-zA-Z]/.test(s[at + 5] ?? '')) {
    let depth = 0;
    const re = /\\(left|right)(?![a-zA-Z])\s*(\\[a-zA-Z{}|]+|.)/g;
    re.lastIndex = at;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      depth += m[1] === 'left' ? 1 : -1;
      if (depth === 0) return s.slice(at, m.index + m[0].length);
    }
    return s.slice(at);
  }
  const name = /^\\([a-zA-Z]+\*?|.)/.exec(s.slice(at));
  let end = at + (name?.[0].length ?? 1);
  while (s[end] === '{' || (s[end] === '[' && end > at + 1 && name?.[1] === 'sqrt')) end = closingBrace(s, end) + 1;
  return s.slice(at, end);
}

function tokenize(input: string): Token[] {
  const s = input.split(/("[^"]*"?)/).map((part, i) => (i % 2 ? part : PHRASES.reduce((t, [re, to]) => t.replace(re, to), part))).join('');
  const out: Token[] = [];
  let sp = false;
  const push = (kind: Token['kind'], text: string): void => { out.push({ kind, text, sp }); sp = false; };
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (/\s/.test(c)) { sp = true; i++; continue; }
    if (c === '"') { const end = s.indexOf('"', i + 1); push('quote', s.slice(i + 1, end < 0 ? s.length : end)); i = end < 0 ? s.length : end + 1; continue; }
    if (c === '\\') {
      const raw = rawCommand(s, i);
      const name = raw.slice(1);
      // `\sum` or `\hat` with nothing attached means the word it is.
      push(knownWord(name) ? 'word' : 'raw', knownWord(name) ? name : raw);
      i += raw.length || 1; continue;
    }
    const num = /^(\d{1,3}(?:,\d{3})+(?!\d)|\d+)(\.\d+)?|^\.\d+/.exec(s.slice(i));
    if (num) { push('num', num[0].replace(/,/g, '{,}')); i += num[0].length; continue; }
    const word = /^[A-Za-z]+/.exec(s.slice(i));
    if (word) { splitWord(word[0]).forEach((w) => push('word', w)); i += word[0].length; continue; }
    const sign = SIGNS.find(([typed]) => s.startsWith(typed, i));
    if (sign) { push('sign', sign[1]); i += sign[0].length; continue; }
    if (c === '√' || c === '∑') { push('word', c === '√' ? 'sqrt' : 'sum'); i++; continue; }
    if (c === '∞') { push('word', 'infinity'); i++; continue; }
    push('char', c); i++;
  }
  return out;
}

/** The word as the tables spell it: `Sum` at the start of a sentence is `sum`. */
function spelled(word: string): string {
  if (knownWord(word)) return word;
  const lower = word.toLowerCase();
  return word.length > 2 && word !== word.toUpperCase() && knownWord(lower) ? lower : word;
}

/** `xy` is two letters side by side; a longer run is a word. */
function splitWord(run: string): string[] {
  const word = spelled(run);
  return knownWord(word) || run.length > 2 ? [word] : [...run];
}

// ── Reading ─────────────────────────────────────────────────────────────────

const braced = (tex: string): string => (/^(?:[^\\{}\s]|\\[a-zA-Z]+)$/.test(tex) ? tex : `{${tex}}`);
const isTall = (tex: string): boolean => /\\(frac|binom|sum|prod|int|left)(?![a-zA-Z])|matrix/.test(tex);
const escapeText = (s: string): string => s.replace(/[\\{}$&#^_%~]/g, (c) => (c === '\\' ? '\\backslash ' : c === '^' || c === '~' ? '' : `\\${c}`));

class Reader {
  private _i = 0;
  readonly unread: string[] = [];
  constructor(private readonly _t: readonly Token[]) {}

  read(): string { return join(this._seq(() => false)); }

  private _peek(ahead = 0): Token | undefined { return this._t[this._i + ahead]; }
  private _isWord(t: Token | undefined, word: string): boolean { return t?.kind === 'word' && t.text === word; }
  private _isChar(t: Token | undefined, chars: string): boolean { return t?.kind === 'char' && chars.includes(t.text); }

  /** Everything up to `stop` (or the end), as a row of parts. */
  private _seq(stop: (t: Token) => boolean): Item[] {
    const items: Item[] = [];
    for (let t = this._peek(); t && !stop(t); t = this._peek()) {
      const before = this._i;
      if (this._isChar(t, ',') && this._isWord(this._peek(1), 'over')) {
        // "…, over …": the pause makes the whole of each side the fraction's.
        this._i += 2;
        const from = lastIndexWhere(items, (it) => it.kind === 'op' && RELATIONS.has(it.tex)) + 1;
        const top = items.splice(from);
        items.push(fraction(join(top), join(this._seq(stop)), t.sp));
        continue;
      }
      if (this._isChar(t, '/') || this._isWord(t, 'over')) { this._i++; this._fraction(items, t); continue; }
      if (this._isWord(t, 'choose')) {
        this._i++;
        const top = takeTop(items, false); const bottom = this._factor();
        items.push({ tex: `\\binom{${top || HOLE}}{${bottom ? plain(bottom) : HOLE}}`, kind: 'factor', sp: t.sp });
        continue;
      }
      if (this._isChar(t, '!') && items[items.length - 1]?.kind === 'factor') { this._i++; items[items.length - 1].tex += '!'; continue; }
      if (t.kind === 'word' && t.text in ACCENTS && this._accentGoesBack(items[items.length - 1], t)) {
        this._i++;
        const last = items.pop()!;
        items.push(this._scripts({ tex: accent(t.text, last.tex), kind: 'factor', sp: last.sp, symbol: 'accented' }));
        continue;
      }
      const item = this._part(t);
      if (item) items.push(item);
      if (this._i === before) this._i++;
    }
    return items;
  }

  /** `f hat k`: the mark belongs to the symbol just said, not to the next one. */
  private _accentGoesBack(last: Item | undefined, t: Token): boolean {
    if (last?.symbol !== 'plain' || !t.sp) return false;
    const next = this._peek(1);
    if (!next || next.kind === 'sign') return true;
    if (next.kind === 'char') return !'([{|'.includes(next.text);
    return next.kind === 'word' && (INDEX.test(next.text) || STRUCTURE.has(next.text) || next.text in OPERATORS || JOINING.has(next.text));
  }

  private _fraction(items: Item[], slash: Token): void {
    const spoken = slash.kind === 'word';
    const sp = items[items.length - 1]?.sp ?? false;
    const top = takeTop(items, spoken);
    let bottom = '';
    const sign = this._peek()?.kind === 'sign' && this._peek()!.text === '-' ? '-' : '';
    if (sign) this._i++;
    const first = this._factor();
    if (first) {
      bottom = plain(first);
      if (first.inner === undefined) {
        for (let n = this._peek(); n && !n.sp && this._startsFactor(n); n = this._peek()) {
          const more = this._factor();
          if (!more) break;
          bottom = join([{ ...first, tex: bottom }, more]);
        }
      }
    }
    items.push(fraction(top, sign + bottom, sp));
  }

  private _startsFactor(t: Token): boolean {
    if (t.kind === 'num' || t.kind === 'raw' || t.kind === 'quote') return true;
    if (t.kind === 'char') return '([{|'.includes(t.text);
    return t.kind === 'word' && !(t.text in OPERATORS) && !SILENT.has(t.text) && !JOINING.has(t.text) && !(t.text in BIG)
      && (!STRUCTURE.has(t.text) || t.text === 'sqrt');
  }

  /** One part of the row: an operator, a large operator, plain words, or a quantity. */
  private _part(t: Token): Item | null {
    if (t.kind === 'sign') { this._i++; return { tex: t.text, kind: 'op', sp: t.sp }; }
    if (t.kind === 'word') {
      if (SILENT.has(t.text)) { this._i++; return null; }
      if (t.text in OPERATORS) { this._i++; return { tex: OPERATORS[t.text], kind: 'op', sp: t.sp }; }
      if (JOINING.has(t.text)) { this._i++; return { tex: `\\text{ ${t.text} }`, kind: 'text', sp: t.sp }; }
      if (t.text in BIG) { this._i++; return this._big(t); }
    }
    if (this._isChar(t, '|') && !this._hasClosingBar()) { this._i++; return { tex: '\\mid', kind: 'op', sp: t.sp }; }
    if (this._startsFactor(t) || this._isChar(t, '_^')) return this._factor();
    if (t.kind === 'char') {
      this._i++;
      const tex = t.text === '%' ? '\\%' : '#&$'.includes(t.text) ? `\\${t.text}` : t.text;
      return { tex, kind: ')]}'.includes(t.text) ? 'factor' : 'punct', sp: t.sp };
    }
    return null;
  }

  /** A sum, product, integral or limit, with its "from … to …" said or typed. */
  private _big(t: Token): Item {
    const item = this._scripts({ tex: BIG[t.text], kind: 'big', sp: t.sp });
    const says = this._peek();
    const over = this._isWord(says, 'over');
    if (!over && !this._isWord(says, 'from')) return item;
    this._i++;
    const ofAhead = (): boolean => {
      for (let k = this._i, depth = 0; k < this._t.length; k++) {
        const at = this._t[k];
        if (this._isChar(at, '([{')) depth++;
        else if (this._isChar(at, ')]}') && --depth < 0) return false;
        else if (depth === 0 && this._isWord(at, 'of')) return true;
      }
      return false;
    };
    /** Up to "of"; without one, only what is written with no space in it. */
    const bound = (first: boolean): string => {
      const all = ofAhead(); let n = 0;
      return join(this._seq((x) => this._isWord(x, 'to') || this._isWord(x, 'of') || (!all && !first && n++ > 0 && x.sp)));
    };
    const low = over && !ofAhead() ? (this._factor()?.tex ?? '') : bound(true);
    let tex = `${item.tex}_${braced(low || HOLE)}`;
    if (this._isWord(this._peek(), 'to')) { this._i++; tex += `^${braced(bound(false) || HOLE)}`; }
    return { tex, kind: 'big', sp: t.sp };
  }

  /** One quantity with its indices and exponents. */
  private _factor(): Item | null {
    const t = this._peek();
    if (!t) return null;
    if (this._isChar(t, '_^')) return this._scripts({ tex: HOLE, kind: 'factor', sp: t.sp });
    const atom = this._atom();
    return atom && this._scripts(atom);
  }

  private _atom(): Item | null {
    const t = this._peek();
    if (!t || !this._startsFactor(t)) return null;
    this._i++;
    const item = (tex: string, more: Partial<Item> = {}): Item => ({ tex, kind: 'factor', sp: t.sp, ...more });
    if (t.kind === 'num' || t.kind === 'raw') return item(t.text);
    if (t.kind === 'quote') return item(`\\text{${escapeText(t.text)}}`);
    if (t.kind === 'char') return t.text === '|' ? this._bars(t) : this._group(t);
    const w = t.text;
    if (w in ACCENTS) { const on = this._atom(); return item(on ? accent(w, plain(on)) : accent(w, HOLE), { symbol: 'accented' }); }
    if (w === 'sqrt') { const under = this._factor(); return item(`\\sqrt{${under ? plain(under) : HOLE}}`); }
    if (GREEK.has(w)) return item(`\\${w}`, { symbol: 'plain' });
    if (w in FUNCTIONS) return item(FUNCTIONS[w]);
    if (w in CONSTANTS) return item(CONSTANTS[w]);
    if (w.length === 1) return item(w, { symbol: 'plain' });
    if (w === w.toUpperCase()) return item(`\\mathrm{${w}}`);
    this.unread.push(w);
    return item(`\\text{${w}}`, { unread: true });
  }

  private _hasClosingBar(): boolean {
    for (let k = this._i + 1, depth = 0; k < this._t.length; k++) {
      const at = this._t[k];
      if (this._isChar(at, '([{')) depth++;
      else if (this._isChar(at, ')]}') && --depth < 0) return false;
      else if (depth === 0 && this._isChar(at, '|')) return true;
    }
    return false;
  }

  private _bars(t: Token): Item {
    const inner = join(this._seq((x) => this._isChar(x, '|')));
    this._i++;
    return { tex: isTall(inner) ? `\\left|${inner}\\right|` : `|${inner}|`, kind: 'factor', sp: t.sp };
  }

  /** `( … )`, `[ … ]`, `{ … }`. A bracket left open is closed at the end. */
  private _group(t: Token): Item {
    if (t.text === '[' && this._isMatrix()) return this._matrix(t);
    const inner = join(this._seq((x) => this._isChar(x, ')]}'))) || HOLE;
    const close = this._peek()?.text ?? { '(': ')', '[': ']', '{': '}' }[t.text]!;
    this._i++;
    const [l, r] = [t.text, close].map((c) => ('{}'.includes(c) ? `\\${c}` : c));
    return { tex: isTall(inner) ? `\\left${l}${inner}\\right${r}` : `${l}${inner}${r}`, kind: 'factor', sp: t.sp, inner };
  }

  /** `[1, 2; 3, 4]`: a semicolon between square brackets makes rows. */
  private _isMatrix(): boolean {
    for (let k = this._i, depth = 0; k < this._t.length; k++) {
      const at = this._t[k];
      if (this._isChar(at, '([{')) depth++;
      else if (this._isChar(at, ')]}') && --depth < 0) return false;
      else if (depth === 0 && this._isChar(at, ';')) return true;
    }
    return false;
  }

  private _matrix(t: Token): Item {
    const rows: string[][] = [[]];
    for (;;) {
      rows[rows.length - 1].push(join(this._seq((x) => this._isChar(x, ',;)]}'))) || HOLE);
      const end = this._peek();
      this._i++;
      if (!end || this._isChar(end, ')]}')) break;
      if (end.text === ';') rows.push([]);
    }
    return { tex: `\\begin{bmatrix}${rows.map((r) => r.join(' & ')).join(' \\\\ ')}\\end{bmatrix}`, kind: 'factor', sp: t.sp };
  }

  /** The indices and exponents after a quantity, typed (`_ik^2`) or said (`i k squared`). */
  private _scripts(base: Item): Item {
    let sub = ''; let sup = '';
    let takesIndex = base.symbol === 'accented' || (base.symbol === 'plain' && /^[A-Z]$/.test(base.tex));
    for (let t = this._peek(); t; t = this._peek()) {
      if (this._isChar(t, '_') || this._isWord(t, 'sub')) {
        this._i++;
        sub += this._scriptText(true);
        takesIndex = t.kind === 'word';
      } else if (this._isChar(t, '^')) { this._i++; sup += this._scriptText(false); takesIndex = false; }
      else if (this._isWord(t, 'squared') || this._isWord(t, 'cubed')) { this._i++; sup += t.text === 'squared' ? '2' : '3'; takesIndex = false; }
      else if (this._isChar(t, '\'') || this._isWord(t, 'prime')) { this._i++; sup += '\\prime '; }
      else if (takesIndex && t.sp && t.kind === 'word' && INDEX.test(t.text)) { this._i++; sub += t.text; }
      else break;
    }
    if (!sub && !sup) return base;
    const tex = base.tex + (sub ? `_${braced(sub.trim())}` : '') + (sup ? (sup.trim() === '\\prime' ? '\'' : `^${braced(sup.trim())}`) : '');
    return { tex, kind: base.kind, sp: base.sp };
  }

  private _scriptText(isIndex: boolean): string {
    const first = this._peek();
    if (!first) return HOLE;
    if (first.kind === 'sign' && '+-*'.includes(first.text === '\\cdot' ? '*' : first.text)) {
      this._i++;
      const next = this._peek();
      const sign = first.text === '\\cdot' ? '*' : first.text;
      return next && !next.sp && this._startsFactor(next) ? sign + this._scriptText(isIndex) : sign;
    }
    if (this._isChar(first, '([{')) { this._i++; return this._group(first).inner ?? HOLE; }
    if (!this._startsFactor(first) || first.kind === 'char') {
      // `x_in` or `x_to`: under a symbol these are letters, not math words.
      if (first.kind !== 'word') return HOLE;
    }
    let tex = '';
    for (let t = this._peek(); t; t = this._peek()) {
      if (tex && t.sp) break;
      if (t.kind === 'num') tex += t.text;
      else if (t.kind === 'word') tex += this._scriptWord(t.text);
      else if (t.kind === 'raw' && !tex) { this._i++; return t.text; }
      else if (t.kind === 'quote' && !tex) { this._i++; return `\\text{${escapeText(t.text)}}`; }
      else if (isIndex && tex && this._isChar(t, ',') && this._indexFollows()) tex += ',';
      else break;
      this._i++;
      // `x^2y` is x squared times y; `x_2k` is one index.
      if (!isIndex && t.kind === 'num') break;
    }
    return tex || HOLE;
  }

  /** `C_i,k`: the comma is part of the index when one more index letter ends it. */
  private _indexFollows(): boolean {
    const next = this._peek(1); const after = this._peek(2);
    return !!next && !next.sp && (next.kind === 'num' || INDEX.test(next.text)) && !(this._isChar(after, '_^(') && !after!.sp);
  }

  private _scriptWord(w: string): string {
    if (GREEK.has(w)) return `\\${w} `;
    if (w in CONSTANTS) return `${CONSTANTS[w]} `;
    if (w === 'max' || w === 'min') return `\\${w} `;
    return w.length < 3 || [...w].every((c) => INDEX.test(c)) ? w : `\\mathrm{${w}}`;
  }
}

function lastIndexWhere<T>(list: readonly T[], test: (item: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i])) return i;
  return -1;
}

const plain = (item: Item): string => item.inner ?? item.tex;

function accent(word: string, on: string): string {
  const [one, wide] = ACCENTS[word];
  return `${/^(?:[^\\]|\\[a-zA-Z]+)$/.test(on) ? one : wide}{${on}}`;
}

function fraction(top: string, bottom: string, sp: boolean): Item {
  return { tex: `\\frac{${top || HOLE}}{${bottom || HOLE}}`, kind: 'factor', sp };
}

/** What a fraction takes from the row for its top: the quantities written
 *  against each other (`n(n+1)/2`), or with "over" the whole term. */
function takeTop(items: Item[], wholeTerm: boolean): string {
  let from = items.length;
  while (from > 0 && items[from - 1].kind === 'factor' && (from === items.length || wholeTerm || !items[from].sp)) from--;
  const taken = items.splice(from);
  return taken.length === 1 ? plain(taken[0]) : join(taken);
}

/** Parts to LaTeX: a space only where LaTeX needs one; unread words said one after another are one text. */
function join(items: readonly Item[]): string {
  let out = '';
  items.forEach((it, i) => {
    const before = items[i - 1];
    if (before?.unread && it.unread) { out = `${out.slice(0, -1)} ${it.tex.slice('\\text{'.length)}`; return; }
    const spaced = it.kind === 'op' || before?.kind === 'op' || before?.kind === 'big' || before?.kind === 'punct' || (/\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z]/.test(it.tex));
    out += (out && spaced && it.kind !== 'punct' ? ' ' : '') + it.tex;
  });
  return out;
}

// ── The two ways ────────────────────────────────────────────────────────────

/** Pasted with its delimiters: the formula is what is between them. */
function withoutDelimiters(text: string): string {
  const t = text.trim();
  const m = /^(?:\$\$([\s\S]+)\$\$|\$([^$]+)\$|\\\[([\s\S]+)\\\]|\\\(([\s\S]+)\\\))$/.exec(t);
  return m ? (m[1] ?? m[2] ?? m[3] ?? m[4]).trim() : t;
}

/** LaTeX and nothing else: commands, and no word outside them that the reader knows. */
function isLatex(text: string): boolean {
  if (!/\\(?:[a-zA-Z]|[^\sa-zA-Z])/.test(text)) return false;
  const rest = text.replace(/\\(?:text|mathrm|operatorname\*?|begin|end|mathbf|textbf|tag)\s*\{[^{}]*\}/g, ' ').replace(/\\[a-zA-Z]+/g, ' ');
  if (/[<>!~:]=|->|<-|"/.test(rest)) return false;
  return !(rest.match(/[A-Za-z]{3,}/g) ?? []).some((w) => knownWord(spelled(w)));
}

export function readMath(input: string): MathReading {
  const text = withoutDelimiters(input);
  if (isLatex(text)) return { latex: text, preview: text, unread: [], holes: 0, asLatex: true };
  const unread: string[] = [];
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const reader = new Reader(tokenize(line));
    const tex = reader.read();
    unread.push(...reader.unread);
    return tex;
  });
  const raw = lines.length < 2 ? (lines[0] ?? '') : `\\begin{aligned}${lines.map(alignedLine).join(' \\\\ ')}\\end{aligned}`;
  const holes = raw.split(HOLE).length - 1;
  return {
    // An index or exponent left empty is not kept; any other empty place stays empty.
    latex: raw.replace(/[_^]\{?\uE000\}?/g, '').replace(/\{\uE000\}|\uE000/g, '{}').trim(),
    preview: raw.replace(/\uE000/g, '\\square '),
    unread, holes, asLatex: false,
  };
}

/** Text of the page made into a formula: read when all of it can be, kept as it is when not. */
export function textToMath(text: string): string {
  const read = readMath(text);
  return read.unread.length || read.holes ? text.trim() : read.latex;
}

/** What is between `$` signs is LaTeX, unless it names a symbol in words and
 *  reads whole that way (`$sigma^2$`). */
export function typedMath(text: string): string {
  const latex = text.trim();
  if (latex.includes('\\') || !(latex.match(/[A-Za-z]{3,}/g) ?? []).some((w) => GREEK.has(w) || w in BIG || w in ACCENTS || w === 'sqrt')) return latex;
  const read = readMath(latex);
  return read.unread.length || read.holes ? latex : read.latex;
}

/** The lines of a formula meet at their first sign. */
function alignedLine(tex: string): string {
  let depth = 0;
  for (let i = 0; i < tex.length; i++) {
    if ('{([' .includes(tex[i])) depth++;
    else if ('})]'.includes(tex[i])) depth--;
    else if (depth === 0) {
      const sign = /^(\\[a-zA-Z]+|[=<>])/.exec(tex.slice(i))?.[0];
      if (sign && RELATIONS.has(sign)) return `${tex.slice(0, i)}&${tex.slice(i)}`;
      if (sign && sign.length > 1) i += sign.length - 1;
    }
  }
  return tex;
}

/** The same formula written one way: no spaces, no braces around one symbol. */
export function sameFormula(a: string, b: string): boolean {
  const one = (s: string): string => {
    let t = s.replace(/(\\[a-zA-Z]+)\s+/g, '$1\u0001').replace(/\s+/g, '').replace(/\u0001(?![a-zA-Z])/g, '').replace(/\u0001/g, ' ');
    for (let prev = ''; prev !== t;) { prev = t; t = t.replace(/(\\[a-zA-Z]+)?\{(\\[a-zA-Z]+|[^\\{}])\}/g, (m, cmd: string | undefined, x: string) => (cmd && /^\\(text|mathrm|operatorname|begin|end)$/.test(cmd) ? m : `${cmd ?? ''}${cmd && /^[a-zA-Z]/.test(x) ? ' ' : ''}${x}${x.length > 1 ? '\u0002' : ''}`)); }
    return t.replace(/\u0002(?=[a-zA-Z])/g, ' ').replace(/\u0002/g, '').replace(/\s+/g, ' ');
  };
  return one(a) === one(b);
}

const SIGN_OF: Readonly<Record<string, string>> = {
  '\\le': '<=', '\\leq': '<=', '\\ge': '>=', '\\geq': '>=', '\\ne': '!=', '\\neq': '!=', '\\approx': '~=', '\\to': '->', '\\pm': '+-',
  '\\cdot': '*', '\\times': 'times', '\\Rightarrow': '=>', '\\Leftrightarrow': '<=>', '\\sim': '~', '\\in': 'in', '\\mid': '|', '\\propto': 'propto',
  '\\ll': '<<', '\\gg': '>>', '\\leftarrow': '<-',
};
const WORD_OF: ReadonlyMap<string, string> = new Map([
  ...[...GREEK].map((g) => [`\\${g}`, g] as const),
  ...Object.entries(CONSTANTS).reverse().map(([w, tex]) => [tex, w] as const),
  ...Object.entries(FUNCTIONS).reverse().map(([w, tex]) => [tex, w] as const),
  ...Object.entries(BIG).map(([w, tex]) => [tex, w] as const),
  ['\\sum', 'sum'], ['\\prod', 'product'], ['\\int', 'integral'], ['\\lim', 'limit'], ['\\infty', 'infinity'],
]);
const ACCENT_OF: ReadonlyMap<string, string> = new Map(Object.entries(ACCENTS).flatMap(([w, [one, wide]]) => [[wide, w], [one, w]] as Array<[string, string]>));

/** The formula as a person would type it, or null when it says something only LaTeX can. */
export function latexToWords(latex: string): string | null {
  const words = new Speller(latex.trim()).spell();
  if (!words) return null;
  const back = readMath(words);
  return back.unread.length === 0 && back.holes === 0 && sameFormula(back.latex, latex) ? words : null;
}

class Speller {
  private _i = 0;
  private _failed = false;
  constructor(private readonly _s: string) {}

  spell(): string | null {
    const out = this._row('');
    return this._failed || this._i < this._s.length ? null : out;
  }

  /** The next command, brace or character. */
  private _next(): string {
    while (/\s/.test(this._s[this._i] ?? '')) this._i++;
    const m = /^(\\[a-zA-Z]+|\\.|\d+(?:\{,\}\d{3})*(?:\.\d+)?|[\s\S])/.exec(this._s.slice(this._i));
    this._i += m?.[0].length ?? 0;
    return m?.[0] ?? '';
  }

  /** One argument: `{…}`, a command or a character. */
  private _arg(): string {
    const at = this._next();
    if (at === '{') return this._row('}');
    if (!at) { this._failed = true; return ''; }
    this._i -= at.length;
    return this._one(this._next()) ?? '';
  }

  /** The text of a `{…}` as it is. */
  private _braced(): string {
    const m = /^\s*\{([^{}]*)\}/.exec(this._s.slice(this._i));
    if (!m) { this._failed = true; return ''; }
    this._i += m[0].length;
    return m[1];
  }

  private _row(end: string): string {
    let out = '';
    for (;;) {
      const t = this._next();
      if (t === end || !t) { if (t !== end) this._failed = true; break; }
      if (t === '_' || t === '^') { out += t + script(this._arg(), t); continue; }
      const piece = this._one(t);
      if (piece === null) { this._failed = true; break; }
      const tight = !out || /[([|]$/.test(out) || /^[)\],'!|]/.test(piece) || (piece === '(' && /(^|[\s([])[A-Za-z]$|(?:log|ln|exp|Var|Cov|mse|sin|cos)$/.test(out)) || (/^[a-z]$/.test(piece) && /(^|[\s([])\d+$/.test(out))
        // Two letters side by side stay so, unless together they are a word (`pi`).
        || (/^[a-z]$/.test(piece) && /(^|[\s([])[A-Za-z]$/.test(out) && !knownWord(out.slice(-1) + piece));
      out += (tight ? '' : ' ') + piece;
    }
    return out;
  }

  private _one(t: string): string | null {
    if (/^[A-Za-z]$|^[-+=<>(),'!|/[\]]$/.test(t)) return t;
    if (/^\d/.test(t)) return t.replace(/\{,\}/g, ',');
    if (t === '\\left' || t === '\\right') { const d = this._next(); return /^[()[\]|]$/.test(d) ? d : null; }
    if (t === '\\{') return '{';
    if (t === '\\}') return '}';
    if (t === '\\frac' || t === '\\dfrac' || t === '\\tfrac') { const a = this._arg(); const b = this._arg(); return `${side(a)}/${side(b)}`; }
    if (t === '\\sqrt') return /^\s*\[/.test(this._s.slice(this._i)) ? null : `sqrt(${this._arg()})`;
    if (t === '\\text') { const w = this._braced(); return JOINING.has(w.trim()) ? w.trim() : `"${w}"`; }
    if (t === '\\mathrm') return this._braced();
    if (t === '\\operatorname') { const w = this._braced(); return FUNCTIONS[w] === `\\operatorname{${w}}` ? w : null; }
    const mark = ACCENT_OF.get(t);
    if (mark) { const on = this._arg(); return `${mark} ${/^\w+$/.test(on) ? on : `(${on})`}`; }
    return WORD_OF.get(t) ?? SIGN_OF[t] ?? null;
  }
}

/** Brackets around the top or bottom of a fraction, unless it is one plain thing. */
const side = (w: string): string => (/^(?:(?:hat|bar|tilde|dot|vec) )?[A-Za-z0-9.]+(?:[_^](?:[A-Za-z0-9,]+|\([^()]*\)))*$/.test(w) ? w : `(${w})`);
const script = (said: string, mark: string): string => {
  const w = said.replace(/ ?([-+=,]) ?/g, '$1');
  const letters = w.replace(/ /g, '');
  if (/^[a-zA-Z0-9]+$/.test(letters) && (letters === w || w.split(' ').every((x) => x.length === 1))) return letters;
  if (mark === '_' && /^[a-zA-Z0-9](,[ijklmntIJ0-9])+$/.test(w)) return w;
  return `(${w})`;
};

// ── Symbols already on the page ─────────────────────────────────────────────

/** The symbols with an index or a mark in these formulas, most used first:
 *  the ones worth offering again. */
export function usedSymbols(formulas: readonly string[]): Array<{ words: string; latex: string }> {
  const seen = new Map<string, { words: string; latex: string; count: number }>();
  const symbol = /(\\(?:hat|bar|tilde|vec|dot|widehat)\s*(?:\{\\?[a-zA-Z]+\}|\\[a-zA-Z]+|[a-zA-Z])|\\[a-zA-Z]+|[A-Za-z])(_(?:\{[^{}]*\}|\\[a-zA-Z]+|[A-Za-z0-9]))?/g;
  for (const formula of formulas) {
    for (const m of formula.replace(/\\(text|mathrm|operatorname\*?|begin|end)\{[^{}]*\}/g, ' ').matchAll(symbol)) {
      if (!m[2] && !/^\\(hat|bar|tilde|vec|dot|widehat)/.test(m[1])) continue;
      if (/^\\/.test(m[1]) && !ACCENT_OF.has(/^\\[a-zA-Z]+/.exec(m[1])![0]) && !GREEK.has(m[1].slice(1))) continue;
      const known = seen.get(m[0]);
      if (known) { known.count++; continue; }
      const words = latexToWords(m[0]);
      if (words) seen.set(m[0], { words, latex: m[0], count: 1 });
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count).map(({ words, latex }) => ({ words, latex }));
}
