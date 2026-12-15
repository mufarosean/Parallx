// toolBlockPrivate.ts — what a tool's block keeps for itself, kept out of the AI's read and kept through its rewrites
//
// The AI reads a page with each tool block's `privateConfig` keys left out
// (markdownExport `withoutPrivate`), so a rewrite from that read brings the
// block back without them. Matched by block id and type, the block on the
// page gives them back: what the AI never saw it cannot lose or change.

import { privateConfigKeys, publicConfig } from '../../../api/bridges/toolBlockReading.js';

type JsonNode = { type?: unknown; attrs?: Record<string, unknown>; content?: unknown[] };

function each(nodes: readonly unknown[], visit: (n: JsonNode) => void): void {
  for (const raw of nodes) {
    if (!raw || typeof raw !== 'object') continue;
    const n = raw as JsonNode;
    visit(n);
    if (Array.isArray(n.content)) each(n.content, visit);
  }
}

const isToolBlock = (n: JsonNode): boolean => n.type === 'toolBlock' && typeof n.attrs?.id === 'string';
const configOf = (n: JsonNode): Record<string, unknown> => {
  const c = n.attrs?.config;
  return c && typeof c === 'object' && !Array.isArray(c) ? c as Record<string, unknown> : {};
};

/**
 * Give each tool block in `incoming` (changed in place) the private config
 * keys it lacks from the block with its id and type in `existing`.
 */
export function keepPrivateConfig(incoming: readonly unknown[], existing: readonly unknown[]): void {
  const before = new Map<string, JsonNode>();
  each(existing, (n) => { if (isToolBlock(n)) before.set(String(n.attrs!.id), n); });
  if (before.size === 0) return;
  each(incoming, (n) => {
    if (!isToolBlock(n)) return;
    const was = before.get(String(n.attrs!.id));
    if (!was || was.attrs?.blockType !== n.attrs!.blockType) return;
    const old = configOf(was);
    const now = configOf(n);
    const missing = privateConfigKeys(n.attrs!.blockType).filter((k) => k in old && !(k in now));
    if (missing.length === 0) return;
    const config = { ...now };
    for (const k of missing) config[k] = old[k];
    n.attrs = { ...n.attrs, config };
  });
}

/** A copy of `node` with every tool block's private config left out, for the AI to read. */
export function withoutPrivateConfig<T>(node: T): T {
  const copy = structuredClone(node);
  each([copy], (n) => {
    if (n.type === 'toolBlock' && n.attrs) n.attrs = { ...n.attrs, config: publicConfig(n.attrs.blockType, n.attrs.config) };
  });
  return copy;
}
