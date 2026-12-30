// mathValues.ts — the values given after a formula: "where n = 5, x = 1, 3, 2"
//
// They are kept as he wrote them, beside the formula and not in it. This reads
// that text into named numbers, lists and tables, changes one number in it
// where it stands, and works the formula out. Pure.

import { readMath } from './mathWords.js';
import { computeFormula, symbolKey, type Cell, type MathAnswer, type MathValue } from './mathCompute.js';

/** A symbol's name as it is typed: `n`, `hat f_k`, `C_i,k`, `\sigma_{ult}`. */
const NAME = String.raw`(?:(?:hat|bar|tilde|dot|vec)\s+)?(?:\\[A-Za-z]+(?:\{[^{}]*\}|\s+\\?[A-Za-z]+)?|[A-Za-z]+)(?:_(?:\([^()]*\)|\{[^{}]*\}|\\?[A-Za-z0-9]+(?:,[A-Za-z0-9]+)*))?'?`;
const STARTS = new RegExp(String.raw`^${NAME}\s*=(?!=)`);

export interface WhereParts {
  readonly formula: string;
  /** The text after "where", or '' when it gives no values. */
  readonly values: string;
  /** "where" is there and its first value is still being typed. */
  readonly half: boolean;
}

/** Cut "… where n = 5" in two. A "where" that gives no value (`where x > 0`) is part of the formula. */
export function splitWhere(text: string): WhereParts {
  let at = -1;
  for (const m of text.matchAll(/\bwhere\b/gi)) if (STARTS.test(text.slice(m.index + 5).trim())) { at = m.index; break; }
  if (at >= 0) return { formula: text.slice(0, at).replace(/[\s,;]+$/, ''), values: text.slice(at + 5).trim(), half: false };
  const half = /[\s,;]*\bwhere(?:\s+[\w\s,'{}()\\]*)?$/i.exec(text);
  return half ? { formula: text.slice(0, half.index), values: '', half: true } : { formula: text, values: '', half: false };
}

export const joinWhere = (formula: string, values: string): string => (values ? `${formula} where ${values}` : formula);

export interface NumberText { readonly value: number; readonly decimals: number; readonly commas: boolean; readonly before: string; readonly after: string }

/** `5,340`, `-0.25`, `80%`, `$12`, `(3)`: the number, and how it was written. */
export function readNumber(text: string): NumberText | null {
  const t = text.trim().replace(/−/g, '-');
  const m = /^(\()?([-+]?)([$€£]?)([-+]?)(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?\s*(%?)(\))?$/i.exec(t);
  if (!m || !!m[1] !== !!m[8] || (m[2] && m[4])) return null;
  const n = Number(m[5].replace(/,/g, '') + (m[6] ?? ''));
  if (!Number.isFinite(n)) return null;
  const sign = m[1] || m[2] === '-' || m[4] === '-' ? -1 : 1;
  return { value: (sign * n) / (m[7] ? 100 : 1), decimals: (/\.(\d*)/.exec(m[5])?.[1] ?? '').length, commas: m[5].includes(','), before: m[3], after: m[7] };
}

/** The same number `steps` further on, written as it was. A step is one in its last place, or with `coarse` about a hundredth of it. */
export function stepNumber(text: string, steps: number, coarse: boolean): string {
  const read = readNumber(text);
  if (!read) return text;
  const shown = read.after ? read.value * 100 : read.value;
  const last = 10 ** -read.decimals;
  const size = Math.abs(shown);
  const step = coarse && size > 0 ? Math.max(last, 10 ** (Math.floor(Math.log10(size)) - 2)) : last;
  const next = Math.round((shown + steps * step) / last) * last;
  const fixed = next.toFixed(read.decimals);
  const [whole, part] = fixed.replace('-', '').split('.');
  const digits = (read.commas ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole) + (part ? `.${part}` : '');
  return `${Number(fixed) < 0 ? '-' : ''}${read.before}${digits}${read.after}`;
}

/** Tables of the page as numbers; the host finds them (valueTables.ts). */
export type FindTable = (name: string) => { readonly rows: readonly (readonly Cell[])[]; readonly name: string } | { readonly problem: string };

export interface ValueEntry {
  /** The name as typed, and as LaTeX to draw. */
  readonly name: string;
  readonly latex: string;
  /** Where the value stands in the text. */
  readonly from: number;
  readonly to: number;
  readonly text: string;
  readonly kind: 'number' | 'list' | 'table';
  readonly key?: string;
  readonly value?: MathValue;
  /** What a table was read as: "4 by 4 from Paid". */
  readonly shown?: string;
  readonly problem?: string;
}

const NO_TABLES: FindTable = (name) => ({ problem: `There is no table called ${name} on this page` });
const TABLE = /^(?:the\s+)?table\s+(.+)$/i;

export function readValues(text: string, findTable: FindTable = NO_TABLES): ValueEntry[] {
  const heads = [...text.matchAll(new RegExp(String.raw`(^\s*|[,;]\s*|\s+and\s+)(${NAME})\s*=\s*`, 'g'))];
  return heads.map((m, i) => {
    const from = m.index + m[0].length;
    const raw = text.slice(from, heads[i + 1]?.index ?? text.length).replace(/[\s,;.]+$/, (end) => (/^\.\d/.test(end) ? end : ''));
    const base = { name: m[2], latex: readMath(m[2]).latex, from, to: from + raw.length, text: raw };
    const symbol = symbolKey(base.latex);
    const problem = (sentence: string, kind: ValueEntry['kind'] = 'number'): ValueEntry => ({ ...base, kind, problem: sentence });
    if (!symbol) return problem(`${m[2]} is not a symbol that can take a value`);
    if (!raw) return problem(`${m[2]} has no value`);
    // Numbers in a row belong to the letter: `x_i = 1, 2` and `x = 1, 2` are one list.
    const many = symbol.indexed ? symbol.base : symbol.key;
    const table = TABLE.exec(raw);
    if (table) {
      const name = table[1].replace(/^["“'](.*)["”']$/, '$1').trim();
      const found = findTable(name);
      if ('problem' in found) return problem(found.problem, 'table');
      const wide = Math.max(0, ...found.rows.map((r) => r.length));
      return { ...base, kind: 'table', key: many, value: { kind: 'table', rows: found.rows }, shown: `${found.rows.length} by ${wide} from ${found.name}` };
    }
    const one = readNumber(raw);
    if (one) return { ...base, kind: 'number', key: symbol.key, value: { kind: 'number', value: one.value } };
    const rows = raw.split(';').map((row) => (/,\s|\s/.test(row.trim()) ? row.trim().split(/,\s+|\s+/) : row.trim().split(',')).filter(Boolean));
    const bad = rows.flat().find((t) => !readNumber(t));
    if (bad !== undefined) return problem(`${m[2]}: “${bad}” is not a number`);
    const numbers = rows.map((r) => r.map((t) => readNumber(t)!.value));
    if (rows.length > 1) return { ...base, kind: 'table', key: many, value: { kind: 'table', rows: numbers }, shown: `${numbers.length} by ${Math.max(...numbers.map((r) => r.length))}` };
    return { ...base, kind: 'list', key: many, value: { kind: 'list', items: numbers[0] }, shown: `${numbers[0].length} numbers` };
  });
}

/** The formula worked out, or why it cannot be. */
export function answerFor(latex: string, entries: readonly ValueEntry[]): MathAnswer {
  const wrong = entries.find((e) => e.problem);
  if (wrong) return { problem: wrong.problem! };
  return computeFormula(latex, new Map(entries.map((e) => [e.key!, e.value!])));
}
