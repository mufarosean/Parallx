// pageCounts.ts — how long a page is: one count for the ribbon and for the AI
//
// Prose only. Tables, code and formulas are left out, and both places say so.

export interface PageCounts {
  readonly words: number;
  /** Letters, marks and spaces within lines. */
  readonly characters: number;
  readonly withoutSpaces: number;
  readonly sentences: number;
  /** Silent reading, at the average pace of an adult for non-fiction. */
  readonly seconds: number;
}

interface CountNode { readonly type?: string; readonly text?: string; readonly content?: readonly CountNode[] }

const WORDS_A_MINUTE = 238;
const NOT_PROSE = new Set(['table', 'codeBlock', 'mathBlock', 'inlineMath', 'mermaidDiagram', 'toolBlock', 'toolInline', 'conceptMap', 'pageBlock', 'bookmark', 'embed', 'linkedDatabase', 'dataview', 'buttonBlock', 'tableOfContents']);

/** The lines of prose under a node: one per text block. */
function lines(node: CountNode, out: string[]): void {
  if (NOT_PROSE.has(node.type ?? '')) return;
  const kids = node.content ?? [];
  if (kids.some((k) => typeof k.text === 'string')) {
    out.push(kids.map((k) => (k.type === 'hardBreak' ? '\n' : NOT_PROSE.has(k.type ?? '') ? ' ' : k.text ?? '')).join(''));
    return;
  }
  for (const k of kids) lines(k, out);
}

export function countProse(doc: CountNode | null | undefined): PageCounts {
  const all: string[] = [];
  if (doc) lines(doc, all);
  let words = 0, characters = 0, withoutSpaces = 0, sentences = 0;
  for (const block of all) for (const line of block.split('\n')) {
    const text = line.trim();
    if (!text) continue;
    words += text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    characters += [...text].length;
    withoutSpaces += [...text.replace(/\s+/g, '')].length;
    sentences += (text.match(/[.!?…]+["')\]”’]*(?=\s|$)/g) ?? []).length;
  }
  return { words, characters, withoutSpaces, sentences, seconds: Math.round((words / WORDS_A_MINUTE) * 60) };
}

export function readingTime(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const min = Math.round(seconds / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

const plural = (n: number, what: string): string => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`;

/** The line the AI reads. */
export function countsForModel(c: PageCounts): string {
  return `${plural(c.words, 'word')}, ${plural(c.characters, 'character')} (${c.withoutSpaces.toLocaleString('en-US')} without spaces), ${plural(c.sentences, 'sentence')}, about ${readingTime(c.seconds)} to read. Tables, code and formulas are not counted.`;
}
