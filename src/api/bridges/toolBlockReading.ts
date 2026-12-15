// toolBlockReading.ts — what a tool's page block says to readers that cannot run it
//
// Search, the workspace index, export and the AI's read of a page meet a
// tool's block as stored JSON. While the tool runs, its registration says
// what the block reads as (`readable`) and which of its settings it keeps to
// itself (`privateConfig`). Turned off, it says nothing: the block reads as
// the note the canvas gives it, and nothing is held back.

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
