// toolBlockReading.ts — what a tool's page block says to readers that cannot run it
//
// Search, the workspace index, export and the AI's read of a page meet a
// tool's block as stored JSON. While the tool runs, its registration says
// what the block reads as (`readable`) and which of its settings it keeps to
// itself (`privateConfig`). Turned off, it says nothing: the block reads as
// the note the canvas gives it, and nothing is held back.
//
// The AI reads a page or a selection with each tool block's private keys left
// out (markdownExport `withoutPrivate`, withoutPrivateConfig), so what it
// writes back lacks them: keepPrivateConfig gives each block it kept its keys
// back from the block it was, so what the AI never saw it cannot lose.

import { getContributedBlock } from './canvasBlocksBridge.js';

/** The most of a block's readable line a reader is given. */
export const READABLE_MAX = 2000;

/** One line, without comment marks (it sits beside carried HTML comments), and at most READABLE_MAX characters. */
function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, ' ').replace(/<!--/g, '<! --').replace(/--!?>/g, '-- >').trim();
  return flat.length > READABLE_MAX ? `${flat.slice(0, READABLE_MAX - 1).trimEnd()}…` : flat;
}

function configOf(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
}

/** The block's readable line from its running tool: '' when the tool is off, gives none, or fails. */
export function toolBlockReadable(blockType: unknown, config: unknown): string {
  const c = getContributedBlock(String(blockType ?? ''));
  if (!c?.registration.readable) return '';
  try { return oneLine(String(c.registration.readable(configOf(config)) ?? '')); } catch { return ''; }
}

/** The config keys the block keeps to itself, as its running tool says; none when the tool is off. */
export function privateConfigKeys(blockType: unknown): readonly string[] {
  const keys = getContributedBlock(String(blockType ?? ''))?.registration.privateConfig;
  return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : [];
}

/** The config without the keys the block keeps to itself (the same object when there are none). */
export function publicConfig(blockType: unknown, config: unknown): Record<string, unknown> {
  const all = configOf(config);
  const hidden = privateConfigKeys(blockType).filter((k) => k in all);
  if (hidden.length === 0) return all;
  const out = { ...all };
  for (const k of hidden) delete out[k];
  return out;
}

type JsonNode = { type?: unknown; attrs?: Record<string, unknown>; content?: unknown[] };

/** The tool blocks under `nodes`, in document order. */
function toolBlocksIn(nodes: readonly unknown[]): JsonNode[] {
  const out: JsonNode[] = [];
  const walk = (list: readonly unknown[]): void => {
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const n = raw as JsonNode;
      if (n.type === 'toolBlock' && n.attrs) out.push(n);
      if (Array.isArray(n.content)) walk(n.content);
    }
  };
  walk(nodes);
  return out;
}

/**
 * Give each tool block in `incoming` (changed in place) the private config
 * keys it lacks, from the block it was in `existing`: the one with its id and
 * type, else the next unmatched one of its type in document order (a block
 * the AI read inside a column or a selection comes back with a new id).
 */
export function keepPrivateConfig(incoming: readonly unknown[], existing: readonly unknown[]): void {
  const before = toolBlocksIn(existing);
  if (before.length === 0) return;
  const after = toolBlocksIn(incoming);
  const used = new Set<JsonNode>();
  const pairs = new Map<JsonNode, JsonNode>();
  for (const n of after) {
    const id = n.attrs!.id;
    const was = typeof id === 'string' ? before.find((b) => !used.has(b) && b.attrs!.id === id && b.attrs!.blockType === n.attrs!.blockType) : undefined;
    if (was) { used.add(was); pairs.set(n, was); }
  }
  for (const n of after) {
    if (pairs.has(n)) continue;
    const was = before.find((b) => !used.has(b) && b.attrs!.blockType === n.attrs!.blockType && !after.some((a) => a !== n && a.attrs!.id === b.attrs!.id && typeof b.attrs!.id === 'string'));
    if (was) { used.add(was); pairs.set(n, was); }
  }
  for (const [n, was] of pairs) {
    const old = configOf(was.attrs!.config);
    const now = configOf(n.attrs!.config);
    const missing = privateConfigKeys(n.attrs!.blockType).filter((k) => k in old && !(k in now));
    if (missing.length === 0) continue;
    const config = { ...now };
    for (const k of missing) config[k] = old[k];
    n.attrs = { ...n.attrs, config };
  }
}

/** A copy of `node` with every tool block's private config left out, for the AI to read. */
export function withoutPrivateConfig<T>(node: T): T {
  const copy = structuredClone(node);
  for (const n of toolBlocksIn([copy])) n.attrs = { ...n.attrs, config: publicConfig(n.attrs!.blockType, n.attrs!.config) };
  return copy;
}

/** The readable lines of every tool block in a page's stored content, one per line ('' when none says anything). */
export function toolBlockLinesOf(content: string): string {
  if (!content || !content.includes('"toolBlock"')) return '';
  try {
    const parsed = JSON.parse(content) as { doc?: unknown };
    const root = parsed && typeof parsed === 'object' && parsed.doc ? parsed.doc : parsed;
    return toolBlocksIn([root]).map((n) => toolBlockReadable(n.attrs!.blockType, n.attrs!.config)).filter(Boolean).join('\n');
  } catch { return ''; }
}
