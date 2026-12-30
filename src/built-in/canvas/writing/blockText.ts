// blockText.ts — a block's words as the writing helpers read them.
//
// The string has exactly one unit for each position inside the block, so an
// offset in it is an offset in the page. What is not prose (code, a formula,
// a link's address or a path written out) is filled with letters of the same
// length: the sentence keeps its shape and nothing in there is questioned.

import type { Node as PMNode } from '@tiptap/pm/model';

export interface BlockText {
  readonly text: string;
  /** The filled stretches, in order. */
  readonly filled: readonly (readonly [number, number])[];
}

/** Addresses, paths, file names and e-mail: right as they are. */
const NOT_PROSE = /(?:[a-z][a-z\d+.-]*:\/\/|www\.)\S+|\S+@\S+\.\S+|(?:[A-Za-z]:)?(?:[\\/][\w.-]+){2,}|\b[\w-]+\.(?:[a-z]{2,4}\d?|[A-Z]{2,4})\b(?=[^\w]|$)/g;

/** Whether a block's own text is prose: not code, and not something a tool draws. */
export function isProse(node: PMNode): boolean {
  return node.isTextblock && !node.type.spec.code && !node.isAtom;
}

export function blockText(node: PMNode): BlockText {
  let text = '';
  const filled: [number, number][] = [];
  const fill = (length: number): void => { filled.push([text.length, text.length + length]); text += 'x'.repeat(length); };
  node.forEach((child) => {
    if (child.type.name === 'hardBreak') text += '\n';
    else if (!child.isText || child.marks.some((m) => m.type.spec.code || m.type.name === 'code')) fill(child.nodeSize);
    else text += child.text ?? '';
  });
  for (const m of text.matchAll(NOT_PROSE)) {
    const end = m.index + m[0].length;
    if (filled.some(([a, b]) => a < end && m.index < b)) continue;
    filled.push([m.index, end]);
  }
  if (filled.length === 0) return { text, filled };
  filled.sort((a, b) => a[0] - b[0]);
  let out = '';
  let at = 0;
  for (const [a, b] of filled) { out += text.slice(at, a) + 'x'.repeat(b - a); at = b; }
  return { text: out + text.slice(at), filled };
}

/** Does [from, to) touch something filled in, or stand right beside it? */
export function besideFilled(block: BlockText, from: number, to: number): boolean {
  return block.filled.some(([a, b]) => a <= to + 1 && from <= b + 1);
}
