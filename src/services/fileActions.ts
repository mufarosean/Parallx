// fileActions.ts — what a tool can do with a file, offered to any tool that shows files to a person
//
// A tool that takes files in (a workbook it turns into practice items, a
// deck it turns into cards) registers a provider while it runs; a tool that
// shows a person files (a subject's materials, a folder's list) asks every
// provider what it would do with each one and shows those actions next to
// it. Neither names the other: the core defines the shape and the tools
// fill it (CLAUDE.md, the first principle). Turned off, a tool's provider
// goes with its subscriptions and `onDidChangeFileActionProviders` fires, so
// its actions leave every list at once.
//
// The asking tool may say, in a plain word, what it takes the file to be
// (`kind`: "problems", "recipes", "cards", "exam") and the group it belongs
// to (`group`: a paper, a chapter). A provider may use both to offer itself
// only where it fits, and to set up its own way in on the file.
//
// Module-global registry (providers survive activation order). A tool
// reaches it through `api.fileActions` (src/api/bridges/fileActionsBridge.ts).

import { createRegistry } from '../platform/registry.js';
import type { Event } from '../platform/events.js';
import type { IDisposable } from '../platform/lifecycle.js';

/** A file a person is shown: its path on disk, its name, and what the showing tool takes it to be. */
export interface IFileActionFile {
  readonly path: string;
  readonly name: string;
  /** A plain word for what the file is, when the showing tool knows: "problems", "recipes", "cards", "exam". */
  readonly kind?: string;
  /** The group the file belongs to, as a person reads it (a paper, a chapter). */
  readonly group?: string;
}

export interface IFileActionProvider {
  /** Stable, unique across tools: `<tool>.<what>`. */
  readonly id: string;
  /** The tool's name as a person reads it. */
  readonly displayName: string;
  /** The tool that registered it. */
  readonly toolId: string;
  /** What this tool would do with the file, as an action a person reads ("Import into …"), or '' when it does not take it. */
  actionFor(file: IFileActionFile): string;
  /** Do it: open the tool's own way in, set up on the file. */
  run(file: IFileActionFile): Promise<void> | void;
}

/** One action on one file, ready to show and run. */
export interface IFileAction {
  readonly providerId: string;
  readonly toolId: string;
  readonly toolName: string;
  readonly label: string;
  run(): Promise<void>;
}

const registry = createRegistry<IFileActionProvider>();

/** Fires when a provider is registered, replaced or disposed. */
export const onDidChangeFileActionProviders: Event<void> = registry.onDidChange;

export function listFileActionProviders(): readonly IFileActionProvider[] {
  return registry.list();
}

/** Register a provider. The same id again replaces the earlier one (with a warning). */
export function registerFileActionProvider(provider: IFileActionProvider): IDisposable {
  if (!provider || typeof provider.id !== 'string' || !provider.id.trim()) throw new Error('[fileActions] A provider needs an id.');
  if (typeof provider.actionFor !== 'function' || typeof provider.run !== 'function') {
    throw new Error(`[fileActions] Provider "${provider.id}" needs actionFor() and run().`);
  }
  if (registry.get(provider.id)) console.warn(`[fileActions] Provider "${provider.id}" registered twice; the later one replaces the earlier.`);
  return registry.register(provider.id, provider);
}

/** Every action the providers offer for a file, in the order they registered. A provider that throws offers nothing. */
export function fileActionsFor(file: IFileActionFile): IFileAction[] {
  const clean: IFileActionFile = {
    path: String(file?.path ?? ''),
    name: String(file?.name ?? ''),
    ...(file?.kind ? { kind: String(file.kind) } : {}),
    ...(file?.group ? { group: String(file.group) } : {}),
  };
  if (!clean.path) return [];
  const out: IFileAction[] = [];
  for (const p of registry.list()) {
    let label = '';
    try { label = String(p.actionFor(clean) || '').trim(); } catch { label = ''; }
    if (!label) continue;
    out.push({ providerId: p.id, toolId: p.toolId, toolName: p.displayName, label, run: async () => { await p.run(clean); } });
  }
  return out;
}
