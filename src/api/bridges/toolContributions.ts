// toolContributions.ts — one hub for a kind of thing tools add to the canvas
// by a typeId (a kind of database view, a kind of row section).
//
// The canvas knows no tool: it reads a hub. An entry is there only while its
// tool runs; what was made with it stays where it is kept.

import type { IDisposable } from '../../platform/lifecycle.js';
import { toDisposable } from '../../platform/lifecycle.js';

/** What every such registration has. */
export interface ToolContribution {
  /** `<toolId>.<name>`. */
  readonly typeId: string;
  readonly label: string;
  /** An icon id from the icon registry. */
  readonly icon: string;
  readonly render: unknown;
}

export interface Contributed<R extends ToolContribution> {
  readonly ownerToolId: string;
  readonly ownerName: string;
  readonly registration: R;
}

/** One tool's entries in a hub: gone when the tool is. */
export interface ToolContributions<R extends ToolContribution> {
  register(registration: R): IDisposable;
  dispose(): void;
}

export interface ContributionHub<R extends ToolContribution> {
  /** Every entry a running tool contributed, in the order they came. */
  all(): readonly Contributed<R>[];
  get(typeId: string): Contributed<R> | undefined;
  /** Fires when a tool adds or removes an entry (it was turned on or off). */
  onDidChange(listener: () => void): IDisposable;
  forTool(toolId: string, toolName: string, subscriptions: IDisposable[]): ToolContributions<R>;
}

/** `what` names the thing in errors ("Database view"); `method` is the API method ("registerDatabaseView"). */
export function createContributionHub<R extends ToolContribution>(what: string, method: string): ContributionHub<R> {
  const entries = new Map<string, Contributed<R>>();
  const listeners = new Set<() => void>();
  const fire = (): void => {
    for (const l of [...listeners]) { try { l(); } catch (err) { console.warn(`[api.canvas] ${what} listener failed:`, err); } }
  };
  const validate = (toolId: string, reg: R): void => {
    if (!reg || typeof reg !== 'object') throw new Error(`[api.canvas] ${method} needs a registration object.`);
    if (typeof reg.typeId !== 'string' || !reg.typeId.startsWith(`${toolId}.`) || reg.typeId.length <= toolId.length + 1) {
      throw new Error(`[api.canvas] ${what} typeId "${String(reg.typeId)}" must start with "${toolId}.".`);
    }
    for (const key of ['label', 'icon'] as const) {
      if (typeof reg[key] !== 'string' || !reg[key]) throw new Error(`[api.canvas] ${what} "${reg.typeId}" needs a ${key}.`);
    }
    if (typeof reg.render !== 'function') throw new Error(`[api.canvas] ${what} "${reg.typeId}" needs a render function.`);
  };
  return {
    all: () => [...entries.values()],
    get: (typeId) => entries.get(typeId),
    onDidChange(listener) {
      listeners.add(listener);
      return toDisposable(() => { listeners.delete(listener); });
    },
    forTool(toolId, toolName, subscriptions) {
      let disposed = false;
      const mine = new Map<string, Contributed<R>>();
      const remove = (typeId: string, entry: Contributed<R>): void => {
        mine.delete(typeId);
        if (entries.get(typeId) !== entry) return;
        entries.delete(typeId);
        fire();
      };
      return {
        register(registration) {
          if (disposed) throw new Error('[api.canvas] Tool was deactivated.');
          validate(toolId, registration);
          const existing = entries.get(registration.typeId);
          if (existing && existing.ownerToolId !== toolId) {
            throw new Error(`[api.canvas] ${what} "${registration.typeId}" is already registered by "${existing.ownerToolId}".`);
          }
          const entry: Contributed<R> = { ownerToolId: toolId, ownerName: toolName, registration };
          entries.set(registration.typeId, entry);
          mine.set(registration.typeId, entry);
          fire();
          const d = toDisposable(() => remove(registration.typeId, entry));
          subscriptions.push(d);
          return d;
        },
        dispose() {
          if (disposed) return;
          disposed = true;
          for (const [typeId, entry] of [...mine]) remove(typeId, entry);
        },
      };
    },
  };
}
