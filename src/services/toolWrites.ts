// toolWrites.ts: which tools change the user's data.
//
// The turn loop treats these differently: the same change asked for twice in
// a row is done once, and an answer may not call a failed change done.

import type { IChatTool, IToolDefinition } from './chatTypes.js';

/**
 * What a tool may add to its registration when the same call twice in a row
 * is two changes: undo, step on. It is asked with the call's arguments. A
 * tool that says nothing is taken not to mean it twice.
 */
export interface IRepeatableTool {
  readonly repeatable?: (args: Readonly<Record<string, unknown>>) => boolean;
}

/** A definition as the tools service offers it, marked when the tool changes data. */
export interface IOfferedToolDefinition extends IToolDefinition, IRepeatableTool {
  readonly writes?: boolean;
}

/** Words in a tool's name that say it changes something, for tools that run without asking. */
const WRITE_WORDS = new Set(['add', 'capture', 'change', 'create', 'delete', 'edit', 'insert', 'merge', 'move', 'new', 'remember', 'remove', 'rename', 'replace', 'save', 'set', 'update', 'write']);

const wordsOf = (name: string): string[] => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/);

/**
 * Whether a tool changes stored data.
 *
 * Not counted, because the same call twice is two different things there: a
 * run (a command, a script, a notebook), and an action on something outside
 * (a click on a web page, a call to an MCP server). Nor what only serves the
 * model: its own plan, and the links it makes.
 */
export function changesData(tool: IChatTool): boolean {
  if (tool.source === 'mcp' || tool.reachesNetwork) return false;
  if (tool.category === 'terminal' || tool.category === 'python' || tool.category === 'plan' || tool.category === 'linking') return false;
  const words = wordsOf(tool.name);
  if (words.includes('run')) return false;
  const asks = tool.permissionLevel ? tool.permissionLevel === 'requires-approval' : tool.requiresConfirmation;
  return asks || words.some((w) => WRITE_WORDS.has(w));
}

export function toolWrites(definition: IToolDefinition | undefined): boolean {
  return (definition as IOfferedToolDefinition | undefined)?.writes === true;
}

/** Whether this very call, made again, asks for one more of the same. */
export function meansAgain(definition: IToolDefinition | undefined, args: Readonly<Record<string, unknown>>): boolean {
  try { return (definition as IOfferedToolDefinition | undefined)?.repeatable?.(args) === true; } catch { return false; }
}

/** The declaration of a registered tool, to carry on; nothing when it made none. */
export function repeatableOf(tool: object): IRepeatableTool {
  const { repeatable } = tool as IRepeatableTool;
  return typeof repeatable === 'function' ? { repeatable } : {};
}
