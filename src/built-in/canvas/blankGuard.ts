// blankGuard.ts — a save the app makes by itself never blanks a page that holds something
//
// A stale editor (one that never loaded what was streamed into the page, or
// one still on its empty placeholder) would save its emptiness over the page.
// A person who deletes everything is the opposite case: their editor showed
// the content and is now empty. What the editor last showed tells them apart.

import { decodeCanvasContent } from './contentSchema.js';

/** Only blank lines, or nothing. Content that cannot be parsed is not called empty. */
export function isBlankStored(stored: string | undefined): boolean {
  if (!stored) return true;
  try {
    const { doc } = decodeCanvasContent(stored);
    const blocks: { type?: string; content?: unknown[] }[] = Array.isArray(doc?.content) ? doc.content : [];
    return !blocks.some((b) => b && typeof b === 'object' && ((b.type && b.type !== 'paragraph') || (Array.isArray(b.content) && b.content.length > 0)));
  } catch { return false; }
}

/** Whether saving `target` over `known` loses a page nobody emptied. `shown`: what the saving editor last showed that the store held. */
export function wouldBlank(target: string, known: string | undefined, shown?: string): boolean {
  return isBlankStored(target) && !isBlankStored(known) && isBlankStored(shown);
}
