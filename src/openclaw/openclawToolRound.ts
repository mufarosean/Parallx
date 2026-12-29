// openclawToolRound.ts: the tool calls of one model reply, run in order.
//
// Split from openclawAttempt.ts, whose loop asks the model, runs the round,
// and asks again with the results.

import type { IChatMessage, IChatResponseStream, ICancellationToken, IToolCall, IToolDefinition, IToolResult } from '../services/chatTypes.js';
import type { IChatRuntimeToolInvocationObserver } from './openclawTypes.js';
import { meansAgain, toolWrites } from '../services/toolWrites.js';
import { noteReadResult, watchReads } from '../services/toolResourceRegistry.js';
import { ROUND_RESULT_FLOOR_CHARS, capToolResultRound, elideLongToolCallArgs, normalizeToolResultContent, withoutToolImages } from './openclawToolResultCaps.js';
import { TOOL_SEARCH_NAME, runToolSearch, type IToolSurface } from './openclawToolDeferral.js';
import { readToolCall, runTool, toolResultForModel, type ToolInvoker } from './openclawToolCall.js';
import { noteToolLinks } from './openclawToolLinks.js';
import type { TurnProgress } from './openclawTurnProgress.js';

export interface IToolRoundResult { readonly name: string; readonly content: string; readonly isError: boolean; readonly images?: IToolResult['images'] }

export interface IToolRound {
  readonly results: readonly IToolRoundResult[];
  /** The results as they go to the model, cut to fit the round. */
  readonly messages: IChatMessage[];
  /** The loop guard stopped the turn: the same call kept coming back. */
  readonly loopBlocked: boolean;
}

export async function runToolRound(calls: readonly IToolCall[], round: {
  readonly progress: TurnProgress;
  readonly offered: readonly IToolDefinition[];
  readonly surface: IToolSurface;
  readonly loaded: Set<string>;
  readonly invoke: ToolInvoker;
  readonly observer?: IChatRuntimeToolInvocationObserver;
  readonly sessionId: string;
  readonly supportsVision: boolean;
  readonly resultCharCap: number;
  readonly response: IChatResponseStream;
  readonly token: ICancellationToken;
}): Promise<IToolRound> {
  const { progress, offered, surface, loaded, sessionId, resultCharCap, response, token } = round;
  const results: IToolRoundResult[] = [];
  let loopBlocked = false;
  // Each call's share of the round cap (as capToolResultRound splits it),
  // with room for the error marker: a tool that returns JSON fits itself to
  // this instead of being cut mid-object below.
  const perCallResultBudget = Math.max(ROUND_RESULT_FLOOR_CHARS, Math.floor(resultCharCap / Math.max(1, calls.length))) - 600;
  const elided = elideLongToolCallArgs(calls);

  for (const [i, { function: { name, arguments: given } }] of calls.entries()) {
    if (token.isCancellationRequested) break;

    const safety = progress.loopSafety.record(name, given);
    if (safety.blocked) {
      loopBlocked = true;
      if (safety.note) { try { response.warning(safety.note); } catch { /* a closed stream */ } }
      break;
    }

    const callId = `${name}-${progress.toolCallCount++}`;
    response.beginToolInvocation(callId, name, given);
    response.updateToolInvocation(callId, { status: 'running' });

    // Only tools this turn offered may run: a reader subagent, a read-only
    // participant or a profile filtered the list, and a model that knows a
    // write tool's name from training must not walk past that. An empty list
    // withheld nothing, so there the permission service alone decides.
    // tool_search is answered here: it loads deferred tools for the next call.
    const searching = name === TOOL_SEARCH_NAME && surface.deferred.length > 0;
    const definition = (searching ? surface.send : offered).find((d) => d.name === name);
    // A deferred tool called by name without a search is loaded by the call.
    if (definition && !searching) loaded.add(name);
    const writes = toolWrites(definition);
    // Refused before approval, so the user is never asked to approve a call that would not run as it reads.
    const read = readToolCall(name, given, definition, sessionId, offered.length === 0);

    let result: IToolResult;
    if ('refused' in read) {
      result = read.refused;
      progress.ledger.record({ tool: name, args: given ?? {}, writes, ok: false, result: String(result.content) });
    } else if (searching) {
      result = { content: runToolSearch(read.args, surface.deferred, loaded).content };
      progress.ledger.record({ tool: name, args: read.args, writes: false, ok: true, result: 'tools loaded' });
    } else {
      const done = meansAgain(definition, read.args) ? undefined : progress.ledger.alreadyDone(name, read.args);
      if (done !== undefined) {
        result = { content: `Already done: this same call ran just before this one and worked, so nothing was repeated. If a second one is really wanted, say what is different about it in the arguments. Its result was:\n${done}` };
      } else {
        const readKeys = watchReads(sessionId);
        result = await runTool(() => round.invoke(name, read.args, token, round.observer, sessionId, {
          // This loop hands tool images to a model that can see, so only then may a tool make an image for it.
          resultCharBudget: perCallResultBudget, ...(round.supportsVision ? { acceptsImages: true } : {}),
        }), name);
        const keys = readKeys();
        const text = normalizeToolResultContent(result.content, name);
        // What the model wrote itself counts as seen only while its words are replayed whole.
        if (!result.isError) noteReadResult(sessionId, keys, elided[i] === calls[i] ? text : null, writes);
        progress.ledger.record({ tool: name, args: read.args, writes, ok: !result.isError, result: text });
      }
    }

    response.updateToolInvocation(callId, {
      status: result.isError ? (String(result.content).includes('rejected by user') ? 'rejected' : 'error') : 'completed',
      isComplete: true,
      isError: result.isError,
      result: withoutToolImages(result),
    });
    results.push({
      name,
      // Normalized: an extension may return MCP's list of parts, which Ollama refuses with an HTTP 400.
      content: normalizeToolResultContent(result.content, name),
      isError: !!result.isError,
      ...(round.supportsVision && result.images?.length ? { images: result.images } : {}),
    });
    if (!searching) noteToolLinks(sessionId, results[results.length - 1]);
  }

  // The round is capped as a whole, not just each result: the per-result cap
  // is a share of the window, and three parallel calls at that cap sum past it.
  const messages = capToolResultRound(results, resultCharCap, resultCharCap)
    .map((r): IChatMessage => ({ role: 'tool', content: toolResultForModel(r), toolName: r.name }));
  return { results, messages, loopBlocked };
}
