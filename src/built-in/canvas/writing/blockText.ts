// blockText.ts — which blocks the writing helpers read: prose, not code.

import type { Node as PMNode } from '@tiptap/pm/model';

/** Whether a block's own text is prose: not code, and not something a tool draws. */
export function isProse(node: PMNode): boolean {
  return node.isTextblock && !node.type.spec.code && !node.isAtom;
}
