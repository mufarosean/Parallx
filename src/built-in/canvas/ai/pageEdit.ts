// pageEdit.ts — what an AI's page edit does to the page's blocks, worked out before anything is written
//
// A model tends to send back only the blocks it changed. Taken for the whole
// page, that erases the rest while the model believes it is done. So:
//   • `update` (the default) touches only the blocks the markdown names by id;
//   • a block, or lines inside one (a list is ONE block), goes only when it is
//     named as going; otherwise the edit is refused with what would be lost;
//   • every result says what changed, what went and how the page now stands, so
//     the model checks its work by reading the answer.
// Pure functions over the page's JSON: no database, no editor.

import type { DocNode } from './blockApi.js';
import { isStandIn } from '../../../services/standInText.js';

type Block = DocNode;

export interface PageEditAsk {
  /** Top-level blocks from the model's markdown; only those it marked carry an id. */
  readonly incoming: Block[];
  /** Blocks it says should go, whole. */
  readonly removeIds: ReadonlySet<string>;
  /** Blocks it says may lose lines. */
  readonly shortenIds: ReadonlySet<string>;
}

export type PagePlan = { readonly content: Block[]; readonly notes: string[] } | { readonly refused: string };

/** More than this many lines gone from a block that stays needs the block named in `shortenBlockIds`. */
const LINES_MAY_GO = 1;
/** Losing more than this many characters, and more than half of the text, needs it too. */
const TEXT_MAY_GO = 200;
const EXCERPT = 60;

export const blockId = (n: Block): string | null => (typeof n.attrs?.['id'] === 'string' && n.attrs['id'] ? n.attrs['id'] as string : null);

/** The lines of text in a block: each paragraph, heading, list row or line of code. */
export function linesOf(node: Block): string[] {
  const out: string[] = [];
  const walk = (n: Block): void => {
    const kids = n.content ?? [];
    if (kids.some((k) => k.type === 'text' || k.type === 'hardBreak') || kids.some((k) => typeof k.text === 'string')) {
      const text = kids.map((k) => (k.type === 'hardBreak' ? '\n' : typeof k.text === 'string' ? k.text : linesOf(k).join(' '))).join('');
      for (const line of text.split('\n')) if (line.trim()) out.push(line.trim());
      return;
    }
    kids.forEach(walk);
  };
  walk(node);
  return out;
}

const textOf = (n: Block): string => linesOf(n).join(' ');

/** A block that only holds an empty line: nothing is lost with it. */
export const isBlankBlock = (n: Block): boolean => n.type === 'paragraph' && !(n.content?.length);

/** The same content, whatever the ids. */
function sameContent(a: Block, b: Block): boolean {
  const bare = (n: Block): unknown => {
    const attrs = Object.entries(n.attrs ?? {}).filter(([k, v]) => k !== 'id' && v !== null && v !== undefined).sort(([x], [y]) => (x < y ? -1 : 1));
    return [n.type, attrs, n.text ?? null, (n as { marks?: unknown }).marks ?? null, (n.content ?? []).map(bare)];
  };
  return JSON.stringify(bare(a)) === JSON.stringify(bare(b));
}

export function excerpt(n: Block): string {
  const lines = linesOf(n);
  const text = lines.join(' / ');
  const short = text.length > EXCERPT ? `${text.slice(0, EXCERPT - 1).trimEnd()}…` : text;
  const many = lines.length > 1 ? `, ${lines.length} lines` : '';
  return `${n.type}${many}${short ? ` "${short}"` : ''}`;
}

const nameBlock = (n: Block): string => `${blockId(n) ?? '(no id)'}: ${excerpt(n)}`;

function list(items: readonly string[], most: number): string {
  const shown = items.slice(0, most).map((s) => `- ${s}`);
  if (items.length > most) shown.push(`- and ${items.length - most} more`);
  return shown.join('\n');
}

const CARRIED = new Set(['columnList', 'details', 'toggleHeading', 'toolBlock', 'pageBlock', 'image', 'video', 'audio', 'fileAttachment', 'bookmark', 'embed', 'conceptMap', 'mathBlock', 'mermaidDiagram', 'tableOfContents', 'subpageList', 'linkedDatabase', 'dataview', 'syncedRef', 'buttonBlock']);

/** Things in a block that text cannot stand in for (a card, a picture, columns) and `after` no longer has. */
export function partsGone(before: Block, after: readonly Block[]): string[] {
  const count = (nodes: readonly Block[]): Map<string, number> => {
    const out = new Map<string, number>();
    const walk = (n: Block): void => { if (CARRIED.has(n.type)) out.set(n.type, (out.get(n.type) ?? 0) + 1); (n.content ?? []).forEach(walk); };
    nodes.forEach(walk);
    return out;
  };
  const now = count(after);
  return [...count([before])].filter(([type, n]) => (now.get(type) ?? 0) < n).map(([type]) => type);
}

/** Lines of `before` that `after` no longer has (each copy counted). */
export function linesGone(before: Block, after: readonly Block[]): string[] {
  const left = after.flatMap(linesOf);
  return linesOf(before).filter((line) => { const i = left.indexOf(line); if (i < 0) return true; left.splice(i, 1); return false; });
}

/** Why a block may not become these blocks: more lines would go than come, and nobody said so. */
export function shrinkRefusal(before: Block, after: readonly Block[], how: string): string | null {
  const parts = partsGone(before, after);
  if (parts.length > 0) {
    return `Nothing was changed. Your new version of block ${nameBlock(before)} no longer holds its ${parts.join(', ')}. Read the block again and keep its \`<!-- parallx:… -->\` lines. ${how}`;
  }
  const gone = linesGone(before, after);
  // New lines make up for lost ones only in the block itself or more of its kind: loose text after a list is not its rows.
  const had = linesOf(before);
  const like = after.filter((b, i) => i === 0 || b.type === before.type).flatMap(linesOf).filter((l) => !had.includes(l));
  const net = gone.length - like.length;
  const size = (lines: readonly string[]): number => lines.join(' ').length;
  const lostText = size(had) - size(after.flatMap(linesOf));
  if (net <= LINES_MAY_GO && lostText > TEXT_MAY_GO && lostText > size(had) / 2) {
    return `Nothing was changed. Your new version of block ${nameBlock(before)} has ${size(after.flatMap(linesOf))} characters; the block has ${size(had)} now, so most of its text would be lost. `
      + `Send the whole block again with the text that stays. ${how}`;
  }
  if (net <= LINES_MAY_GO) return null;
  return `Nothing was changed. Your new version of block ${nameBlock(before)} has ${net} lines fewer than the block has now. These lines would be lost:\n${list(gone, 12)}\n`
    + `Send the whole block again with those lines in it. ${how}`;
}

/** A stand-in the model wrote in place of content, or null. */
export function standInIn(blocks: readonly Block[], existing: readonly Block[]): string | null {
  const own = new Set(existing.flatMap(linesOf));
  for (const line of blocks.flatMap(linesOf)) {
    if (own.has(line)) continue;
    if (isStandIn(line)) return line;
  }
  return null;
}

const standInRefusal = (line: string): string =>
  `Nothing was changed. The text "${line}" stands in for content instead of being it, and would have been written on the page. `
  + 'Leave out the blocks you do not change (in `update` mode they stay as they are), and send the blocks you do change in full.';

/** Every block of the page with its id, for a model that no longer has the read in view. */
export function pageOutline(blocks: readonly Block[]): string {
  return list(blocks.map(nameBlock), 80);
}

function badIds(ask: PageEditAsk, existing: readonly Block[]): string | null {
  const known = new Set(existing.map(blockId).filter(Boolean) as string[]);
  const wrong = [...new Set([...ask.incoming.map(blockId).filter(Boolean) as string[], ...ask.removeIds, ...ask.shortenIds])].filter((id) => !known.has(id));
  if (wrong.length > 0) return `Nothing was changed. The page has no top-level block with id ${wrong.map((w) => `"${w}"`).join(', ')}. The blocks it has:\n${pageOutline(existing)}`;
  const both = ask.incoming.map(blockId).filter((id): id is string => !!id && ask.removeIds.has(id));
  if (both.length > 0) return `Nothing was changed. Block ${both.join(', ')} is both rewritten in \`markdown\` and named in \`removeBlockIds\`. Say one or the other.`;
  return null;
}

/**
 * Only what the markdown names. A marked block takes that block's place;
 * unmarked blocks after it are added after it (before the first marked block:
 * before that one). Every other block stays exactly where and as it is.
 */
export function planUpdate(existing: readonly Block[], ask: PageEditAsk): PagePlan {
  const bad = badIds(ask, existing);
  if (bad) return { refused: bad };
  const standIn = standInIn(ask.incoming, existing);
  if (standIn) return { refused: standInRefusal(standIn) };

  // Where each sent block belongs, by its place on the page. An unmarked block that is word for word the page's
  // next one was sent as context and stands for it. The same words anywhere else are new text: the second "Tasks"
  // of a page is not the first.
  const indexOf = new Map(existing.map((b, i) => [blockId(b), i] as const).filter(([id]) => id));
  const taken = new Set(ask.incoming.map(blockId).filter(Boolean).map((id) => indexOf.get(id)!));
  const gone = (i: number): boolean => ask.removeIds.has(blockId(existing[i]!) ?? '');
  const free = (i: number): boolean => i < existing.length && !taken.has(i) && !gone(i);
  const notes: string[] = [];
  let at = -1;
  const twinOf = (block: Block): number => {
    if (at < 0) {
      const same = existing.flatMap((e, i) => (free(i) && sameContent(e, block) ? [i] : []));
      return textOf(block) !== '' ? (same.length === 1 ? same[0]! : -1) : (same[0] === 0 ? 0 : -1);
    }
    let next = at + 1;
    while (next < existing.length && isBlankBlock(existing[next]!) && !isBlankBlock(block)) next++;
    return free(next) && sameContent(existing[next]!, block) ? next : -1;
  };
  const steps = ask.incoming.map((block) => {
    const id = blockId(block);
    if (id) { at = indexOf.get(id)!; return { at, block }; }
    const twin = twinOf(block);
    if (twin >= 0) { taken.add(twin); at = twin; return { at: twin, block: null }; }
    const elsewhere = textOf(block) !== '' ? existing.find((e, i) => !gone(i) && !taken.has(i) && sameContent(e, block)) : undefined;
    if (elsewhere) notes.push(`The page now has this text twice, since it was sent without an id in another place: ${nameBlock(elsewhere)}. If you meant the one already there, remove the new one.`);
    return { at: null, block };
  });

  const blank = existing.every(isBlankBlock);
  const anchored = steps.some((s) => s.at !== null);
  if (!anchored && steps.length > 0 && !blank) {
    return { refused: 'Nothing was changed. The markdown names no block of the page, so it is not clear what it replaces or where it goes. '
      + 'To change a block, put its `<!-- block:ID -->` line above the new text. To add at the end or the start, use mode `append` or `prepend`. '
      + `The page has these blocks:\n${pageOutline(existing)}` };
  }
  if (!anchored && blank) return { content: [...existing.filter((b) => !isBlankBlock(b)), ...steps.map((s) => s.block!)], notes };

  const before = new Map<number, Block[]>();
  const after = new Map<number, Block[]>();
  const instead = new Map<number, Block>();
  let last: number | null = null;
  const lead: Block[] = [];
  for (const s of steps) {
    if (s.at !== null) {
      if (last === null && lead.length > 0) before.set(s.at, lead);
      last = s.at;
      if (s.block) instead.set(s.at, s.block);
    } else if (last === null) lead.push(s.block!);
    else after.set(last, [...(after.get(last) ?? []), s.block!]);
  }

  const content: Block[] = [];
  for (const [i, block] of existing.entries()) {
    if (gone(i)) continue;
    const id = blockId(block);
    const now = instead.get(i);
    if (now && id && !ask.shortenIds.has(id)) {
      const short = shrinkRefusal(block, [now, ...(after.get(i) ?? [])], `If the user wants them gone, name "${id}" in \`shortenBlockIds\`.`);
      if (short) return { refused: short };
    }
    content.push(...(before.get(i) ?? []), now ?? block, ...(after.get(i) ?? []));
  }
  const asked = steps.map((s) => s.at).filter((i): i is number => i !== null);
  if (asked.some((i, n) => n > 0 && i < asked[n - 1]!)) notes.push('The blocks you sent were in another order than on the page; they kept their places. To move blocks, use mode `replace` with every block of the page.');
  return { content, notes };
}

/** The markdown is the whole page. Refused while it leaves out a block nobody said should go. */
export function planReplace(existing: readonly Block[], ask: PageEditAsk, removeAll: boolean): PagePlan {
  if (removeAll) return { content: [...ask.incoming], notes: [] };
  const bad = badIds(ask, existing);
  if (bad) return { refused: bad };
  const standIn = standInIn(ask.incoming, existing);
  if (standIn) return { refused: standInRefusal(standIn) };
  const free = ask.incoming.filter((b) => !blockId(b));
  const lost: Block[] = [];
  for (const block of existing) {
    const id = blockId(block);
    if (isBlankBlock(block) || block.type === 'pageBlock' || (id && ask.removeIds.has(id))) continue;
    const kept = id ? ask.incoming.find((b) => blockId(b) === id) : undefined;
    if (kept) {
      const at = ask.incoming.indexOf(kept);
      let end = at + 1;
      while (end < ask.incoming.length && !blockId(ask.incoming[end]!)) end++;
      const short = ask.shortenIds.has(id!) ? null : shrinkRefusal(block, [kept, ...ask.incoming.slice(at + 1, end).filter((b) => !existing.some((e) => sameContent(e, b)))], `If the user wants them gone, name "${id}" in \`shortenBlockIds\`.`);
      if (short) return { refused: short };
      continue;
    }
    const twin = free.findIndex((b) => sameContent(b, block));
    if (twin >= 0) { free.splice(twin, 1); continue; }
    lost.push(block);
  }
  if (lost.length > 0) {
    return { refused: `Nothing was changed. This would delete ${lost.length} of the page's ${existing.length} blocks, which your markdown leaves out:\n${list(lost.map(nameBlock), 40)}\n`
      + 'To change only some blocks, call again with mode `update` and just those blocks, each under its `<!-- block:ID -->` line. If the user wants these blocks gone, name them in `removeBlockIds`.' };
  }
  return { content: [...ask.incoming], notes: [] };
}

const SHOWN_AROUND = 1;
const MOST_CHANGES = 12;

/** What an edit did, from the page before and the page as it was read back after. */
export function reportEdit(title: string, before: readonly Block[], after: readonly Block[], notes: readonly string[] = []): string {
  const was = new Map(before.map((b) => [blockId(b), b] as const).filter(([id]) => id));
  const is = new Map(after.map((b) => [blockId(b), b] as const).filter(([id]) => id));
  const touched = new Set<Block>();
  const changed: string[] = [], added: string[] = [], removed: string[] = [];
  const idless = before.filter((b) => !blockId(b));
  for (const b of after) {
    const old = was.get(blockId(b));
    if (!old) {
      const twin = idless.findIndex((x) => sameContent(x, b));
      if (twin >= 0) { idless.splice(twin, 1); continue; }
      touched.add(b); added.push(nameBlock(b)); continue;
    }
    if (sameContent(old, b)) continue;
    touched.add(b);
    const gone = linesGone(old, [b]);
    changed.push(`${blockId(b)}: ${excerpt(old)} is now ${excerpt(b)}${gone.length > 0 ? `. Text no longer in it: ${gone.slice(0, 4).map((g) => `"${g.length > EXCERPT ? `${g.slice(0, EXCERPT - 1)}…` : g}"`).join(', ')}${gone.length > 4 ? ` and ${gone.length - 4} more lines` : ''}` : ''}`);
  }
  for (const b of before) if (blockId(b) && !is.has(blockId(b)) && !isBlankBlock(b)) removed.push(nameBlock(b));
  removed.push(...idless.filter((b) => !isBlankBlock(b)).map(nameBlock));

  const same = after.length - touched.size;
  const lines = [`Page "${title}" is saved. Blocks: ${changed.length} changed, ${added.length} added, ${removed.length} removed, ${same} left as they were.`];
  if (changed.length + added.length + removed.length === 0) lines[0] = `Page "${title}" already read that way: no block was changed.`;
  if (changed.length) lines.push('', 'Changed:', list(changed, MOST_CHANGES));
  if (added.length) lines.push('', 'Added:', list(added, MOST_CHANGES));
  if (removed.length) lines.push('', 'REMOVED:', list(removed, 40), 'If the user did not ask for these to go, put them back now.');
  if (notes.length) lines.push('', ...notes);

  // The page as it stands, with the untouched stretches folded.
  const near = after.map((_, i) => after.slice(Math.max(0, i - SHOWN_AROUND), i + SHOWN_AROUND + 1).some((b) => touched.has(b)));
  const map: string[] = [];
  let folded = 0;
  const fold = (): void => { if (folded > 0) map.push(`(${folded} block${folded === 1 ? '' : 's'} unchanged)`); folded = 0; };
  after.forEach((b, i) => { if (near[i] && map.length < 40) { fold(); map.push(`${i + 1}. ${nameBlock(b)}`); } else folded++; });
  fold();
  lines.push('', `The page now, ${after.length} block${after.length === 1 ? '' : 's'} in order:`, ...map);
  return lines.join('\n');
}
