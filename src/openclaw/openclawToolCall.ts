// openclawToolCall.ts: one tool call a model made, from its words to a result.
//
// Every turn runner sends its calls through here, so the same rules hold in
// each: only a tool the turn offered runs, only with arguments that read as
// the tool declares them, and a failure reaches the model marked as one.

import type { ICancellationToken, IToolDefinition, IToolResult } from '../services/chatTypes.js';
import type { IChatRuntimeToolInvocationObserver } from './openclawTypes.js';
import { checkToolArguments } from '../services/toolArgumentCheck.js';
import { refuseUnoffered, reportRefused } from './openclawUnofferedTool.js';

export type ToolInvoker = (
  name: string,
  args: Record<string, unknown>,
  token: ICancellationToken,
  observer?: IChatRuntimeToolInvocationObserver,
  sessionId?: string,
  callOptions?: { readonly resultCharBudget?: number; readonly acceptsImages?: boolean },
) => Promise<IToolResult>;

/**
 * The arguments to run a call with, or the result it gets instead.
 * `definition` is what the turn offered under that name; without one the call
 * is refused, unless `unfiltered` says the turn's list withheld nothing.
 */
export function readToolCall(
  name: string,
  given: Record<string, unknown>,
  definition: IToolDefinition | undefined,
  sessionId: string,
  unfiltered = false,
): { readonly args: Record<string, unknown> } | { readonly refused: IToolResult } {
  if (!definition && !unfiltered) return { refused: refuseUnoffered(name, given ?? {}, sessionId) };
  const read = checkToolArguments(name, definition?.parameters, given, name.startsWith('mcp__'));
  if (read.problem === undefined) return { args: read.args };
  const refused: IToolResult = { content: read.problem, isError: true };
  reportRefused(name, given ?? {}, sessionId, refused);
  return { refused };
}

/** Run a tool; a runner's own failure is a failed call, never the end of a turn whose other calls already ran. */
export async function runTool(invoke: () => Promise<IToolResult>, name: string): Promise<IToolResult> {
  try {
    return await invoke();
  } catch (err) {
    return { content: `Tool "${name}" failed: ${err instanceof Error ? err.message : String(err)}`, isError: true };
  }
}

/**
 * A result as the model reads it. Ollama's tool messages carry no error flag,
 * so a failure is said in the text, with a mark no result makes by itself:
 * without it small models read "File not found" as an answer and call the
 * work done.
 */
export function toolResultForModel(result: { readonly name: string; readonly content: string; readonly isError: boolean }): string {
  if (!result.isError) return result.content;
  return `[TOOL ERROR] The "${result.name}" tool FAILED. `
    + 'Do not claim this action succeeded. State to the user that the call failed and '
    + `(when reasonable) what went wrong.\n\nFailure detail:\n${result.content}`;
}
