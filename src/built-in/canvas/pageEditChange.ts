// pageEditChange.ts — whether a save of a page changed anything a person would call an edit
//
// An editor saves its page for reasons of its own: it gives new blocks their
// ids, fills in defaults, follows a renamed page. Counting every save as the
// user's edit put the AI's changes, and mere openings, in the user's name. An
// edit is a difference between what the editor was given to show and what it
// saves, leaving out what the app fills in by itself.

import { decodeCanvasContent } from './contentSchema.js';
import { nodeText, summarize, type DocNode } from './canvasVersionDiff.js';

export interface PageEditChange {
  readonly wordsAdded: number;
  readonly wordsRemoved: number;
  readonly blocksAdded: number;
  readonly blocksChanged: number;
  readonly blocksRemoved: number;
}

/** Attributes the app keeps in step by itself: a linked page's name and icon follow that page. */
const OWN_KEEPING: Readonly<Record<string, readonly string[]>> = { pageBlock: ['title', 'icon'] };

/** The document without ids, empty attributes and trailing blank lines: what "the same" compares. */
function bare(node: DocNode, top = false): unknown {
  const skip = OWN_KEEPING[node.type ?? ''] ?? [];
  const attrs = Object.entries(node.attrs ?? {}).filter(([k, v]) => k !== 'id' && v !== null && v !== undefined && !skip.includes(k)).sort(([a], [b]) => (a < b ? -1 : 1));
  let kids = node.content ?? [];
  if (top) { let end = kids.length; while (end > 0 && kids[end - 1]!.type === 'paragraph' && !kids[end - 1]!.content?.length) end--; kids = kids.slice(0, end); }
  return [node.type ?? '', attrs, node.text ?? '', (node as { marks?: unknown }).marks ?? [], kids.map((k) => bare(k))];
}

function docOf(stored: string | undefined): DocNode | null {
  if (!stored) return { type: 'doc', content: [] };
  try { const d = decodeCanvasContent(stored); return d.unreadable ? null : d.doc as DocNode; } catch { return null; }
}

function wordsOf(doc: DocNode): Map<string, number> {
  const out = new Map<string, number>();
  for (const w of nodeText(doc).split(/\s+/)) if (w) out.set(w, (out.get(w) ?? 0) + 1);
  return out;
}

/** Words `a` has more of than `b`, each copy counted. */
function more(a: Map<string, number>, b: Map<string, number>): number {
  let n = 0;
  for (const [w, count] of a) n += Math.max(0, count - (b.get(w) ?? 0));
  return n;
}

/** The two hold the same page but for what the app fills in. Content that cannot be read is never called the same. */
export function samePage(before: string | undefined, after: string): boolean {
  if (before === after) return true;
  const a = docOf(before), b = docOf(after);
  return !!a && !!b && JSON.stringify(bare(a, true)) === JSON.stringify(bare(b, true));
}

/** What changed from `before` to `after` (stored content), or null when nothing a person would call an edit did. */
export function pageEditChange(before: string | undefined, after: string): PageEditChange | null {
  if (samePage(before, after)) return null;
  const a = docOf(before), b = docOf(after);
  if (!a || !b) return null;
  const s = summarize(a, b);
  const was = wordsOf(a), is = wordsOf(b);
  return { wordsAdded: more(is, was), wordsRemoved: more(was, is), blocksAdded: s.added, blocksChanged: s.changed, blocksRemoved: s.removed };
}

export const addChanges = (a: PageEditChange, b: PageEditChange): PageEditChange => ({
  wordsAdded: a.wordsAdded + b.wordsAdded, wordsRemoved: a.wordsRemoved + b.wordsRemoved,
  blocksAdded: a.blocksAdded + b.blocksAdded, blocksChanged: Math.max(a.blocksChanged, b.blocksChanged), blocksRemoved: a.blocksRemoved + b.blocksRemoved,
});

const count = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`;

/** "12 words added, 3 removed", or the blocks when no word changed. */
export function editChangeText(c: PageEditChange): string {
  const say = (added: number, removed: number, what: string): string =>
    [added ? `${count(added, what)} added` : '', removed ? (added ? `${removed} removed` : `${count(removed, what)} removed`) : ''].filter(Boolean).join(', ');
  const words = say(c.wordsAdded, c.wordsRemoved, 'word');
  if (words) return words;
  return [say(c.blocksAdded, c.blocksRemoved, 'block'), c.blocksChanged ? `${count(c.blocksChanged, 'block')} changed` : ''].filter(Boolean).join(', ') || 'moved or reformatted';
}
