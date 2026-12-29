// toolArgs.ts — reading a tool's arguments so that nothing a model sent is
// dropped or guessed at.
//
// A model writes numbers as text, objects where text belongs, and words the
// tool does not know. A handler that quietly takes a default for those runs a
// different call from the one the model wrote, and says it worked. These
// readers take what can only mean one thing ("12" for 12) and refuse the rest
// by name, with what is accepted. Not given and null both read as undefined.

import type { IChatTool, IChatToolInvocationCallContext, IToolResult } from '../../../services/chatTypes.js';

/** An argument the tool cannot use. `answering` turns it into the tool's error result. */
export class BadArgument extends Error {}

type Args = Record<string, unknown>;
type Handler = IChatTool['handler'];

const shown = (v: unknown): string => {
  const text = typeof v === 'string' ? `"${v}"` : JSON.stringify(v) ?? String(v);
  return text.length > 60 ? `${text.slice(0, 59)}…` : text;
};
const given = (args: Args, key: string): boolean => args[key] !== undefined && args[key] !== null;

/** Run a handler; an argument it could not use becomes an error result, with nothing done. */
export function answering(handler: Handler, as: (message: string) => IToolResult = (content) => ({ content, isError: true })): Handler {
  return async (args, token, invocation) => {
    try {
      return await handler(args ?? {}, token, invocation);
    } catch (err) {
      if (err instanceof BadArgument) return as(err.message);
      throw err;
    }
  };
}

/** Text exactly as sent ("" included). A number is its digits; an object or list is refused. */
export function textArg(args: Args, key: string): string | undefined {
  if (!given(args, key)) return undefined;
  const v = args[key];
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  throw new BadArgument(`\`${key}\` must be text, not ${Array.isArray(v) ? 'a list' : 'an object'}. Nothing was done. If it is JSON, send it as one string.`);
}

/** Text with content, trimmed; "" reads as not given. */
export const wordsArg = (args: Args, key: string): string | undefined => textArg(args, key)?.trim() || undefined;

export function numberArg(args: Args, key: string, range: { min?: number; max?: number } = {}): number | undefined {
  if (!given(args, key) || args[key] === '') return undefined;
  const v = args[key];
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new BadArgument(`\`${key}\` must be a number, not ${shown(v)}. Nothing was done.`);
  if ((range.min !== undefined && n < range.min) || (range.max !== undefined && n > range.max)) {
    const span = range.max === undefined ? `${range.min} or more` : range.min === undefined ? `${range.max} or less` : `from ${range.min} to ${range.max}`;
    throw new BadArgument(`\`${key}\` must be ${span}, not ${n}. Nothing was done.`);
  }
  return n;
}

export function flagArg(args: Args, key: string): boolean | undefined {
  if (!given(args, key) || args[key] === '') return undefined;
  const v = args[key];
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string' && /^(true|false)$/i.test(v.trim())) return v.trim().toLowerCase() === 'true';
  throw new BadArgument(`\`${key}\` must be true or false, not ${shown(v)}. Nothing was done.`);
}

/** One of the words the tool knows, whatever its capitals. */
export function oneOfArg<T extends string>(args: Args, key: string, accepted: readonly T[]): T | undefined {
  if (!given(args, key) || args[key] === '') return undefined;
  const v = args[key];
  const hit = typeof v === 'string' ? accepted.find((a) => a.toLowerCase() === v.trim().toLowerCase()) : undefined;
  if (hit === undefined) throw new BadArgument(`\`${key}\` must be one of ${accepted.join(', ')}, not ${shown(v)}. Nothing was done.`);
  return hit;
}

/** A list, also when the model wrote it as JSON text. */
export function listArg(args: Args, key: string): unknown[] | undefined {
  if (!given(args, key) || args[key] === '') return undefined;
  let v = args[key];
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* refused below */ } }
  if (!Array.isArray(v)) throw new BadArgument(`\`${key}\` must be a list, not ${shown(args[key])}. Nothing was done.`);
  return v;
}

/** A list of non-empty texts. */
export function textListArg(args: Args, key: string): string[] | undefined {
  return listArg(args, key)?.map((v) => {
    if (typeof v !== 'string' || !v.trim()) throw new BadArgument(`Each item of \`${key}\` must be text, not ${shown(v)}. Nothing was done.`);
    return v.trim();
  });
}

/** An object holding only the keys the tool knows, also when written as JSON text. */
export function objectArg(args: Args, key: string, accepted?: readonly string[]): Args | undefined {
  if (!given(args, key) || args[key] === '') return undefined;
  let v = args[key];
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* refused below */ } }
  const keys = accepted ? ` with ${accepted.join(', ')}` : '';
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new BadArgument(`\`${key}\` must be an object${keys}, not ${shown(args[key])}. Nothing was done.`);
  const unknown = accepted ? Object.keys(v).filter((k) => !accepted.includes(k)) : [];
  if (unknown.length > 0) throw new BadArgument(`\`${key}\` has no ${unknown.map((k) => `"${k}"`).join(', ')}. It accepts ${accepted!.join(', ')}. Nothing was done.`);
  return v as Args;
}

/** A YYYY-MM-DD that is a day of the calendar. */
export function dayArg(args: Args, key: string): string | undefined {
  const day = wordsArg(args, key);
  if (day === undefined) return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const at = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : undefined;
  if (!at || at.getUTCMonth() !== +m![2] - 1 || at.getUTCDate() !== +m![3]) {
    throw new BadArgument(`\`${key}\` must be a real date in YYYY-MM-DD format, not "${day}". Nothing was done.`);
  }
  return day;
}

/** The longest document text one read ever returns. */
export const MAX_DOC_TEXT_CHARS = 50_000;

/** The most text one read returns: what the call may use of the model's window, less room for the header and notes. */
export function readRoom(invocation?: IChatToolInvocationCallContext): number {
  return invocation?.resultCharBudget ? Math.max(4_000, Math.min(MAX_DOC_TEXT_CHARS, invocation.resultCharBudget - 3_000)) : MAX_DOC_TEXT_CHARS;
}
