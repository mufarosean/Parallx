// plannerToolArgs.ts — how Planner's chat tools read what a model sent
//
// A status or a date the tool cannot read is an error that names the accepted
// forms: dropped, it left the model saying "done" about a task still open, and
// a due date became five days from now. An empty value is one not given.

import { addAppDays, appTime, startOfAppDay } from '../../services/localTime.js';
import type { TaskStatus } from './plannerTypes.js';

/** An argument the tool cannot use; its message goes to the model. */
export class PlannerArgError extends Error {}

type Args = Record<string, unknown>;

export const TASK_STATUSES: readonly TaskStatus[] = ['reviewing', 'planned', 'done', 'cancelled'];
const DATE_FORMS = '"2026-07-20" (a day), "2026-07-20T15:00" (the user\'s own time) or "+5d" / "+3h" / "+30m" from now';

const show = (v: unknown): string => { const s = JSON.stringify(v) ?? String(v); return s.length > 80 ? `${s.slice(0, 79)}…` : s; };

/** Whether an argument says anything: not given, null, "" and [] mean "leave it". */
export const given = (v: unknown): boolean => v !== undefined && v !== null && !(typeof v === 'string' && !v.trim()) && !(Array.isArray(v) && v.length === 0);

export function text(args: Args, key: string): string | undefined {
  const v = args[key];
  if (!given(v)) return undefined;
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number') return String(v);
  throw new PlannerArgError(`\`${key}\` must be text, not ${show(v)}.`);
}

export function flag(args: Args, key: string): boolean | undefined {
  const v = args[key];
  if (!given(v)) return undefined;
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 'false') return v === 'true';
  throw new PlannerArgError(`\`${key}\` must be true or false, not ${show(v)}.`);
}

export function number(args: Args, key: string, min: number, max: number): number | undefined {
  const v = args[key];
  if (!given(v)) return undefined;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) throw new PlannerArgError(`\`${key}\` must be a number from ${min} to ${max}, not ${show(v)}.`);
  return n;
}

/** One of a few words. */
export function word<T extends string>(args: Args, key: string, known: readonly T[]): T | undefined {
  const v = text(args, key);
  if (v === undefined) return undefined;
  const hit = known.find((k) => k === v.toLowerCase());
  if (!hit) throw new PlannerArgError(`"${v}" is not a ${key}. Use one of: ${known.join(', ')}.`);
  return hit;
}

/** A list of names, also when it came as a JSON string or as the one name. */
export function names(args: Args, key: string): string[] | undefined {
  let v = args[key];
  if (!given(v)) return undefined;
  if (typeof v === 'string' && v.trim().startsWith('[')) { try { v = JSON.parse(v); } catch { /* refused below */ } }
  if (typeof v === 'string' && !/[,[]/.test(v)) v = [v];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw new PlannerArgError(`\`${key}\` must be a list of texts like ["money", "home"], not ${show(args[key])}.`);
  const out = (v as string[]).map((x) => x.trim()).filter(Boolean);
  return out.length > 0 ? out : undefined;
}

/** Midnight or a wall-clock time in the user's zone; undefined for a day or time that does not exist. */
function wallTime(y: number, m: number, d: number, h = 0, min = 0, s = 0): number | undefined {
  const day = new Date(Date.UTC(y, m - 1, d));
  if (day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d || h > 23 || min > 59 || s > 59) return undefined;
  return appTime(y, m - 1, d, h, min, s);
}

/** A time in ms. A day alone is its midnight; a time with no zone is the user's (the app's Time Zone). */
export function when(args: Args, key: string): number | undefined {
  const v = args[key];
  if (!given(v)) return undefined;
  const bad = (): never => { throw new PlannerArgError(`\`${key}\` is not a time I can read: ${show(v)}. Write it as ${DATE_FORMS}.`); };
  // Epoch milliseconds, as planner.read gives them. Smaller numbers are seconds, or a day count.
  if (typeof v === 'number') return Number.isFinite(v) && v > 1e11 ? v : bad();
  if (typeof v !== 'string') return bad();
  const s = v.trim();
  const rel = /^\+(\d+)\s*([dhm])$/i.exec(s);
  if (rel) return Date.now() + Number(rel[1]) * { d: 86_400_000, h: 3_600_000, m: 60_000 }[rel[2]!.toLowerCase() as 'd' | 'h' | 'm'];
  const wall = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/.exec(s);
  if (wall) return wallTime(+wall[1]!, +wall[2]!, +wall[3]!, +(wall[4] ?? 0), +(wall[5] ?? 0), +(wall[6] ?? 0)) ?? bad();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(s)) { const ts = Date.parse(s); if (Number.isFinite(ts)) return ts; }
  return bad();
}

/** The last millisecond of the day `days` after today, in the user's zone. */
export function endOfDayAfter(days: number): number {
  return addAppDays(startOfAppDay(Date.now()), days + 1) - 1;
}

/**
 * The tags a task has after the call. Tags already on it go only when they
 * are named in `removeTags`; a list that leaves one out is refused.
 */
export function nextTags(has: readonly string[], sent: readonly string[] | undefined, removing: readonly string[] | undefined): string[] | undefined {
  if (!sent && !removing) return undefined;
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const strange = (removing ?? []).filter((r) => !has.some((t) => same(t, r)));
  if (strange.length > 0) throw new PlannerArgError(`The task has no tag ${strange.map((t) => `"${t}"`).join(', ')}. Its tags: ${has.join(', ') || 'none'}.`);
  const off = (t: string): boolean => (removing ?? []).some((r) => same(r, t));
  if (!sent) return has.filter((t) => !off(t));
  const lost = has.filter((t) => !sent.some((s) => same(s, t)) && !off(t));
  if (lost.length > 0) throw new PlannerArgError(`That would take ${lost.map((t) => `"${t}"`).join(', ')} off the task. Its tags are: ${has.join(', ')}. Send all the tags that stay, and name the ones the user wants off in \`removeTags\`.`);
  return sent.filter((t) => !off(t));
}
