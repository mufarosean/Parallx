// toolArgs.ts — how the canvas AI tools read what a model sent
//
// A small model sends a list as a JSON string, one filter instead of a list
// of one, "done" for the option "Done". What can be read one way only is read;
// anything else is an error naming what is accepted. Nothing is dropped, and
// nothing turns into a default the model did not ask for.

import { coerceCellValue, normalizeDateValue, toNumber } from '../database/cellValues.js';
import type { FilterOp } from '../database/databaseTypes.js';
import type { PropertyType } from '../properties/propertyTypes.js';

export type Read<T> = { readonly value: T } | { readonly error: string };

/** Whether an argument says anything: not given, null, "" and [] all mean "leave it". */
export function given(v: unknown): boolean {
  return v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === '') && !(Array.isArray(v) && v.length === 0);
}

function parsed(raw: unknown): unknown {
  if (typeof raw !== 'string' || !/^\s*[[{]/.test(raw)) return raw;
  try { return JSON.parse(raw); } catch { return raw; }
}

const show = (v: unknown): string => { const s = JSON.stringify(v) ?? String(v); return s.length > 80 ? `${s.slice(0, 79)}…` : s; };

/** An object argument, also when it came as a JSON string. Undefined when not given. */
export function readObject(raw: unknown, name: string, shape: string): Read<Record<string, unknown> | undefined> {
  if (!given(raw)) return { value: undefined };
  const v = parsed(raw);
  if (v && typeof v === 'object' && !Array.isArray(v)) return { value: v as Record<string, unknown> };
  return { error: `\`${name}\` must be an object like ${shape}, not ${show(raw)}.` };
}

/** A list of objects, also when it came as a JSON string or as the one object. */
export function readObjects(raw: unknown, name: string, shape: string): Read<Record<string, unknown>[]> {
  if (!given(raw)) return { value: [] };
  const v = parsed(raw);
  const list = Array.isArray(v) ? v : [v];
  const bad = list.find((x) => !x || typeof x !== 'object' || Array.isArray(x));
  if (bad !== undefined || list.length === 0) return { error: `\`${name}\` must be a list of objects like ${shape}, not ${show(raw)}.` };
  return { value: list as Record<string, unknown>[] };
}

/** A list of names, also when it came as a JSON string or as one name. */
export function readNames(raw: unknown, name: string): Read<string[]> {
  if (!given(raw)) return { value: [] };
  const v = parsed(raw);
  const list = Array.isArray(v) ? v : [v];
  if (list.some((x) => typeof x !== 'string' && typeof x !== 'number')) return { error: `\`${name}\` must be a list of names, not ${show(raw)}.` };
  return { value: list.map((x) => String(x).trim()).filter(Boolean) };
}

/** true / false, also as the words. Undefined when not given. */
export function readFlag(raw: unknown, name: string): Read<boolean | undefined> {
  if (!given(raw)) return { value: undefined };
  if (typeof raw === 'boolean') return { value: raw };
  const word = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (word === 'true' || word === 'false') return { value: word === 'true' };
  return { error: `\`${name}\` must be true or false, not ${show(raw)}.` };
}

/** A whole number of at least `min`, or `fallback` when not given. */
export function readCount(raw: unknown, name: string, min: number, fallback: number): Read<number> {
  if (!given(raw)) return { value: fallback };
  const n = toNumber(raw);
  if (n === null || !Number.isInteger(n) || n < min) return { error: `\`${name}\` must be a whole number of at least ${min}, not ${show(raw)}.` };
  return { value: n };
}

/** The keys of `obj` that are none of `known`. */
export function unknownKeys(obj: Record<string, unknown>, known: readonly string[]): string[] {
  return Object.keys(obj).filter((k) => !known.includes(k));
}

// ── Filters and sorting, the same for pages and for database rows ───────────

export const FILTER_OPS: readonly FilterOp[] = ['equals', 'not_equals', 'contains', 'is_empty', 'is_not_empty', 'greater_than', 'less_than'];
const FILTER_SHAPE = '{"property": "Status", "op": "equals", "value": "Done"}';

export interface AskedRule { readonly name: string; readonly op: FilterOp; readonly value: unknown }

/** The filter rules a call asked for. `prop` and `property` are the same key. */
export function readRules(raw: unknown): Read<AskedRule[]> {
  const list = readObjects(raw, 'filter', FILTER_SHAPE);
  if ('error' in list) return list;
  const out: AskedRule[] = [];
  for (const f of list.value) {
    const extra = unknownKeys(f, ['prop', 'property', 'op', 'value']);
    if (extra.length > 0) return { error: `A filter has no key ${extra.map((k) => `"${k}"`).join(', ')}. Each is ${FILTER_SHAPE}.` };
    const name = String(f['property'] ?? f['prop'] ?? '').trim();
    const op = String(f['op'] ?? '').trim();
    if (!name || !op) return { error: `Each filter requires prop and op, like ${FILTER_SHAPE}.` };
    if (!FILTER_OPS.includes(op as FilterOp)) return { error: `"${op}" is not a filter op. Use one of: ${FILTER_OPS.join(', ')}.` };
    if (op !== 'is_empty' && op !== 'is_not_empty' && !given(f['value'])) return { error: `The filter on "${name}" has no \`value\` to compare with. For cells with nothing in them use op is_empty.` };
    out.push({ name, op: op as FilterOp, value: f['value'] });
  }
  return { value: out };
}

/** Why a rule cannot be answered for a column of this type, or null. */
export function ruleProblem(rule: AskedRule, type: PropertyType | 'title'): string | null {
  if (rule.op === 'is_empty' || rule.op === 'is_not_empty') return null;
  const isDate = type === 'date' || type === 'datetime' || type === 'created_time' || type === 'last_edited_time';
  if (rule.op !== 'contains' && isDate && normalizeDateValue(rule.value) === null) return `"${rule.name}" is a date: give YYYY-MM-DD, not ${show(rule.value)}.`;
  if (rule.op !== 'contains' && (type === 'number' || type === 'unique_id') && toNumber(rule.value) === null) return `"${rule.name}" is a number: ${show(rule.value)} is not one.`;
  if (type === 'checkbox') {
    if (rule.op !== 'equals' && rule.op !== 'not_equals') return `"${rule.name}" is a checkbox: use op equals with true or false.`;
    const c = coerceCellValue('checkbox', rule.value);
    if (!c.ok) return `"${rule.name}": ${c.reason}.`;
  }
  if (typeof rule.value === 'object') return `The filter on "${rule.name}" compares with one value, not ${show(rule.value)}. For several, use one filter each.`;
  return null;
}

/** For a rule on a column with options: the option it means, whatever its case. */
export function optionMeant(value: unknown, options: readonly string[]): unknown {
  if (typeof value !== 'string' || options.includes(value)) return value;
  const same = options.filter((o) => o.toLowerCase() === value.trim().toLowerCase());
  return same.length === 1 ? same[0] : value;
}

/** What to sort by. Undefined when not given. */
export function readSort(raw: unknown): Read<{ readonly by: string; readonly dir: 'asc' | 'desc' | null } | undefined> {
  const shape = '{"by": "title", "dir": "asc"}';
  const v = parsed(raw);
  const obj = readObject(Array.isArray(v) && v.length === 1 ? v[0] : raw, 'sort', shape);
  if ('error' in obj) return obj;
  if (!obj.value) return { value: undefined };
  const extra = unknownKeys(obj.value, ['by', 'property', 'dir']);
  if (extra.length > 0) return { error: `\`sort\` has no key ${extra.map((k) => `"${k}"`).join(', ')}. It is ${shape}.` };
  const by = String(obj.value['by'] ?? obj.value['property'] ?? '').trim();
  if (!by) return { error: `\`sort\` does not say what to sort by. It is ${shape}.` };
  const dir = given(obj.value['dir']) ? String(obj.value['dir']).trim().toLowerCase() : null;
  if (dir !== null && dir !== 'asc' && dir !== 'desc') return { error: `"${dir}" is not a sort direction. Use asc or desc.` };
  return { value: { by, dir } };
}

// ── Values ──────────────────────────────────────────────────────────────────

const itemText = (x: unknown): string => {
  if (x && typeof x === 'object') { const o = x as { title?: unknown; name?: unknown; src?: unknown; id?: unknown }; return String(o.title ?? o.name ?? o.src ?? o.id ?? JSON.stringify(x)); }
  return String(x);
};

/** A cell's value in words: a related page by its title, a file by its name. */
export function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(itemText).join(', ');
  if (typeof v === 'object') return itemText(v);
  return String(v);
}

export interface ColumnForWrite { readonly name: string; readonly type: PropertyType; readonly config: Record<string, unknown> }

export const optionNames = (config: Record<string, unknown>): string[] =>
  (Array.isArray(config['options']) ? config['options'] as { value?: unknown }[] : []).map((o) => String(o?.value ?? '')).filter(Boolean);

/**
 * The value to store in a column, or why not. An option is found whatever its
 * case; a name that is no option yet comes back in `newOptions`, to be told.
 */
export function valueForColumn(column: ColumnForWrite, raw: unknown): Read<{ readonly stored: unknown; readonly newOptions: string[] }> {
  const options = optionNames(column.config);
  let value = ['tags', 'relation', 'files', 'select', 'status'].includes(column.type) ? parsed(raw) : raw;
  if (column.type === 'tags' && typeof value === 'string' && value.includes(',') && !options.includes(value.trim())) {
    return { error: `"${column.name}" holds tags: send them as a list, ${JSON.stringify(value.split(',').map((s) => s.trim()).filter(Boolean))}, not as one text.` };
  }
  if (column.type === 'select' || column.type === 'status') value = optionMeant(value, options);
  if (column.type === 'tags') value = Array.isArray(value) ? value.map((x) => optionMeant(x, options)) : optionMeant(value, options);
  const c = coerceCellValue(column.type, value);
  if (!c.ok) return { error: `"${column.name}": ${c.reason}.` };
  const hasOptions = column.type === 'select' || column.type === 'status' || column.type === 'tags';
  const names = !hasOptions ? [] : Array.isArray(c.value) ? c.value.map(String) : c.value ? [String(c.value)] : [];
  return { value: { stored: c.value, newOptions: names.filter((n) => !options.includes(n)) } };
}
