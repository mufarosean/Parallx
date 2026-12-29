// openclawUnofferedTool.ts — the answer to a call for a tool this turn was
// not offered.
//
// Such a call never runs. What the model is told should be the real reason
// when there is one to give (the owner has set that tool to never run), and
// whoever keeps a record of the run should hear of the call and its answer.
// Both come from outside, through hooks the app sets once; nothing here can
// run a tool.

import type { IToolResult } from '../services/chatTypes.js';

export interface IUnofferedToolHooks {
  /** The real reason this tool is withheld, when one is known. */
  explain?(toolName: string): string | undefined;
  /** Told of the call and the answer given. */
  report?(sessionId: string, toolName: string, args: Readonly<Record<string, unknown>>, result: IToolResult): void;
}

let hooks: IUnofferedToolHooks = {};

export function setUnofferedToolHooks(next: IUnofferedToolHooks | undefined): void {
  hooks = next ?? {};
}

export function refuseUnoffered(toolName: string, args: Readonly<Record<string, unknown>>, sessionId: string): IToolResult {
  let why: string | undefined;
  try { why = hooks.explain?.(toolName); } catch { why = undefined; }
  const result: IToolResult = {
    content: why ?? `Tool "${toolName}" is not available in this session. Use only the tools offered to you.`,
    isError: true,
  };
  reportRefused(toolName, args, sessionId, result);
  return result;
}

/** Tell whoever keeps a record of the run about a call that was answered without running. */
export function reportRefused(toolName: string, args: Readonly<Record<string, unknown>>, sessionId: string, result: IToolResult): void {
  try { hooks.report?.(sessionId, toolName, args, result); } catch { /* a record never breaks a turn */ }
}
