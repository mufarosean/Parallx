// contentLoss.ts — what a rewrite would take away, worked out before it is written.
//
// A model that is asked for one change often sends back only the part it
// changed, or a line saying the rest is the same. Written over the whole, that
// erases the rest while the model reports success. A rewrite that loses much
// is refused with what would go, unless the model says the loss is meant.

import { isStandIn } from '../../../services/standInText.js';

/** Lines with something on them. */
export const filledLines = (text: string): string[] => text.split('\n').map((l) => l.trim()).filter(Boolean);

/** Items of `before` that `after` no longer has (each copy counted). */
export function itemsGone(before: readonly string[], after: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const a of after) left.set(a, (left.get(a) ?? 0) + 1);
  return before.filter((b) => { const n = left.get(b) ?? 0; if (n > 0) left.set(b, n - 1); return n === 0; });
}

export function bulletList(items: readonly string[], most = 12): string {
  const rows = items.slice(0, most).map((s) => `- ${s.length > 100 ? `${s.slice(0, 99)}…` : s}`);
  if (items.length > most) rows.push(`- and ${items.length - most} more`);
  return rows.join('\n');
}

/** A fifth of it, or ten of its lines, is more than an edit takes out by the way. */
const SMALL_SHARE = 0.2;
const MANY_ITEMS = 10;

/** What a rewrite would lose when that is a lot: the items that go. Null when it is not. */
export function bigLoss(before: readonly string[], after: readonly string[]): string[] | null {
  const net = before.length - after.length;
  if (before.length > 0 && after.length === 0) return itemsGone(before, after);
  if (net > 1 && (net >= MANY_ITEMS || net / before.length >= SMALL_SHARE)) return itemsGone(before, after);
  // Text on a line or two (a data file on one line): counted by its length.
  const size = (items: readonly string[]): number => items.reduce((n, i) => n + i.length, 0);
  if (before.length <= 3 && size(before) > 200 && size(after) < size(before) / 2) return itemsGone(before, after);
  return null;
}

/** A line that stands in for content instead of being it, and was not there before. */
export function standInLine(before: string, after: string): string | null {
  const had = new Set(filledLines(before));
  return filledLines(after).find((line) => !had.has(line) && isStandIn(line)) ?? null;
}

export const standInRefusal = (line: string): string =>
  `Nothing was changed. The line "${line.length > 120 ? `${line.slice(0, 119)}…` : line}" stands in for content instead of being it, and would have been written as it is. Send the real text.`;
