import type { IDisposable } from '../../platform/lifecycle.js';
import type {
  IChatParticipant,
  IChatParticipantContext,
  IChatParticipantRequest,
  IChatParticipantResult,
  IChatResponseStream,
  ICancellationToken,
  IChatFollowup,
  IChatRequestOptions,
} from '../../services/chatTypes.js';
import { isEphemeralSessionId } from '../../services/chatSessionPersistence.js';
import { ChatMode, ChatContentPartKind, isChatFileAttachment, isChatCanvasBlockAttachment } from '../../services/chatTypes.js';
import { isChatSelectionAttachment } from '../../services/selectionActionTypes.js';
import type {
  IDefaultParticipantServices,
  IOpenclawCommandRegistryFacade,
} from '../openclawTypes.js';
import { OPENCLAW_DEFAULT_PARTICIPANT_ID } from '../../services/chatRuntimeSelector.js';
import {
  buildFallbackSessionSummary,
  createOpenclawCommandRegistry,
  createOpenclawRuntimeLifecycle,
  tryHandleOpenclawCompactCommand,
  tryHandleOpenclawInitCommand,
} from '../openclawDefaultRuntimeSupport.js';
import { tryHandleOpenclawContextCommand } from './openclawContextReport.js';
import { buildOpenclawBootstrapContext, flattenPairsToMessages, loadOpenclawBootstrapEntries } from './openclawParticipantRuntime.js';
import type { IOpenclawTurnContext } from '../openclawAttempt.js';
import { runOpenclawTurn } from '../openclawTurnRunner.js';
import { isContextOverflow } from '../openclawErrorClassification.js';
import { OpenclawContextEngine } from '../openclawContextEngine.js';
import { applyTierToProfile, resolveToolProfile } from '../openclawToolPolicy.js';
import { resolveModelTier } from '../openclawModelTier.js';
import { computeTokenBudget } from '../openclawTokenBudget.js';
import { resolveMentions, resolveVariables } from '../openclawTurnPreprocessing.js';
import type { IBootstrapFile, IOpenclawRuntimeInfo } from '../openclawSystemPrompt.js';
import { buildOpenclawRuntimeSkillState } from '../openclawSkillState.js';
import { buildOpenclawRuntimeToolState } from '../openclawToolState.js';
import { resolveAgentConfig, type IGlobalConfigSlice } from '../agents/openclawAgentResolver.js';
import { getSubagentSessionPolicy } from '../openclawSubagentExecutor.js';
// D2: Command handlers
import { tryHandleOpenclawStatusCommand } from '../commands/openclawStatusCommand.js';
import { tryHandleOpenclawNewCommand } from '../commands/openclawNewCommand.js';
import { tryHandleOpenclawModelsCommand } from '../commands/openclawModelsCommand.js';
import { tryHandleOpenclawDoctorCommand } from '../commands/openclawDoctorCommand.js';
import { tryHandleOpenclawThinkCommand, REASONING_OFF_SESSION_FLAG } from '../commands/openclawThinkCommand.js';
import { tryHandleOpenclawUsageCommand } from '../commands/openclawUsageCommand.js';
import { tryHandleOpenclawToolsCommand } from '../commands/openclawToolsCommand.js';
import { tryHandleOpenclawVerboseCommand, VERBOSE_SESSION_FLAG } from '../commands/openclawVerboseCommand.js';
import { tryHandleOpenclawRewindCommand } from '../commands/openclawRewindCommand.js';
// W1: Self-continuation wiring
import {
  createFollowupRunner,
  type FollowupTurnSender,
  type IOpenclawFollowupRun,
} from '../openclawFollowupRunner.js';

/**
 * W1 \u2014 per-session followup state. Created lazily on first turn
 * per session because `createOpenclawDefaultParticipant` is instantiated
 * once but dispatches turns for many sessions.
 *
 * Depth is incremented each time a followup is queued and reset to 0 when
 * a turn completes without triggering continuation. A user turn arriving
 * after a chain has ended therefore starts at depth 0. A user turn
 * arriving mid-chain is a steering turn (gate 2 suppresses followup)
 * which will also end the chain at that turn.
 */
interface IOpenclawFollowupSessionState {
  readonly runner: ReturnType<typeof createFollowupRunner>;
  depth: number;
}

/** Optional per-instance overrides so the same default-participant code can
 *  also back custom user-defined agents. When omitted, the built-in 'default'
 *  agent + participant id are used (the original behaviour). */
export interface IOpenclawDefaultParticipantOptions {
  readonly participantId?: string;
  readonly displayName?: string;
  readonly description?: string;
  /** Which agent in the registry to resolve (model/tools/identity). */
  readonly agentId?: string;
}

export function createOpenclawDefaultParticipant(
  services: IDefaultParticipantServices,
  options?: IOpenclawDefaultParticipantOptions,
): IChatParticipant & IDisposable {
  const commandRegistry = createOpenclawCommandRegistry();
  const participantId = options?.participantId ?? OPENCLAW_DEFAULT_PARTICIPANT_ID;
  const displayName = options?.displayName ?? 'Chat (OpenClaw)';
  const description = options?.description ?? 'Separate OpenClaw-style chat runtime lane.';
  const agentId = options?.agentId ?? 'default';

  // W1: per-session followup state. Runner is created lazily with a
  // session-scoped sender closure that bridges to the chat service queue.
  const followupStates = new Map<string, IOpenclawFollowupSessionState>();
  function getFollowupState(sessionId: string): IOpenclawFollowupSessionState | undefined {
    if (!services.queueFollowupRequest) return undefined;
    // A background run is continued by its runner, which waits for each
    // round (backgroundPromptRunner): a queued follow-up would start after
    // the runner had read the run and thrown its session away.
    if (isEphemeralSessionId(sessionId)) return undefined;
    let state = followupStates.get(sessionId);
    if (!state) {
      const sender: FollowupTurnSender = async (run: IOpenclawFollowupRun) => {
        services.queueFollowupRequest!(sessionId, run.message);
      };
      state = { runner: createFollowupRunner(sender), depth: 0 };
      followupStates.set(sessionId, state);
    }
    return state;
  }
  const handler = async (
    request: IChatParticipantRequest,
    context: IChatParticipantContext,
    response: IChatResponseStream,
    token: ICancellationToken,
  ): Promise<IChatParticipantResult> => runOpenclawDefaultTurn(services, commandRegistry, request, context, response, token, getFollowupState, agentId);

  return {
    id: participantId,
    surface: 'default',
    displayName,
    description,
    commands: [
      { name: 'context', description: 'Show the runtime context breakdown' },
      { name: 'init', description: 'Scan workspace and generate AGENTS.md' },
      { name: 'compact', description: 'Summarize conversation to free token budget' },
      { name: 'status', description: 'Show AI runtime status (model, connection, budget)' },
      { name: 'new', description: 'Start a new conversation' },
      { name: 'models', description: 'List available Ollama models' },
      { name: 'doctor', description: 'Run diagnostic checks on AI runtime' },
      { name: 'think', description: 'Turn reasoning off or on for this session' },
      { name: 'usage', description: 'Show token usage statistics for this session' },
      { name: 'tools', description: 'List available tools and their status' },
      { name: 'verbose', description: 'Toggle verbose debug output for this session' },
      { name: 'rewind', description: 'List file checkpoints or restore one (/rewind, /rewind last, /rewind <id>)' },
      { name: 'skill', description: 'Run a skill by name' },
    ],
    handler,
    runtime: { handleTurn: handler },
    provideFollowups: async (): Promise<readonly IChatFollowup[]> => {
      return [];
    },
    dispose: () => {
      followupStates.clear();
    },
  };
}

/**
 * Every model call this turn makes carries the turn's session id, so the
 * model engine broker can tell a background run's calls (heartbeat,
 * routines, helpers) from your chat's and order them (AGENT_RUNTIME_DESIGN.md).
 */
export function tagTurnModelCalls(services: IDefaultParticipantServices, runId: string): IDefaultParticipantServices {
  const tag = <T extends { engine?: IChatRequestOptions['engine'] }>(o: T | undefined): T =>
    (o?.engine ? o : { ...(o ?? {}), engine: { runId } }) as T;
  const forModel = services.sendChatRequestForModel;
  const summarize = services.sendSummarizationRequest;
  return {
    ...services,
    sendChatRequest: (messages, options, signal) => services.sendChatRequest(messages, tag(options), signal),
    sendSummarizationRequest: summarize
      ? (messages, signal, options) => summarize.call(services, messages, signal, tag(options))
      : undefined,
    sendChatRequestForModel: forModel
      ? (modelId) => {
        const send = forModel.call(services, modelId);
        return (messages, options, signal) => send(messages, tag(options), signal);
      }
      : undefined,
  };
}

async function runOpenclawDefaultTurn(
  untaggedServices: IDefaultParticipantServices,
  commandRegistry: IOpenclawCommandRegistryFacade,
  request: IChatParticipantRequest,
  context: IChatParticipantContext,
  response: IChatResponseStream,
  token: ICancellationToken,
  getFollowupState?: (sessionId: string) => IOpenclawFollowupSessionState | undefined,
  agentIdForResolve: string = 'default',
): Promise<IChatParticipantResult> {
  const services = context.sessionId ? tagTurnModelCalls(untaggedServices, context.sessionId) : untaggedServices;
  const initResult = await tryHandleOpenclawInitCommand(services, request.command, response);
  if (initResult) {
    return initResult;
  }

  const contextResult = await tryHandleOpenclawContextCommand(services, request, response);
  if (contextResult.handled) {
    return {};
  }

  // /compact runs BEFORE the turn context is built so it stays reachable when
  // normal turns are already failing. It is also the one command whose own
  // model call can fail for the same reason the session is stuck, so a throw
  // here must land as a message, not escape the participant.
  try {
    if (await tryHandleOpenclawCompactCommand(services, {
      activeCommand: request.command,
      slashSpecialHandler: request.command === 'compact' ? 'compact' : undefined,
      context,
      response,
      contextWindow: services.getModelContextLength?.(),
    })) {
      return {};
    }
  } catch (compactError) {
    const message = compactError instanceof Error ? compactError.message : String(compactError);
    response.warning(`Compaction failed: ${message}. Try a smaller context window from the Ctx picker, or /new to start a fresh session.`);
    return { errorDetails: { message, responseIsIncomplete: true } };
  }

  // D2: New slash command dispatch
  if (await tryHandleOpenclawStatusCommand(services, request.command, response)) return {};
  if (await tryHandleOpenclawNewCommand(services, request.command, response)) return {};
  if (await tryHandleOpenclawModelsCommand(services, request.command, response)) return {};
  if (await tryHandleOpenclawDoctorCommand(services, request.command, response)) return {};
  if (await tryHandleOpenclawThinkCommand(services, request.command, response)) return {};
  if (await tryHandleOpenclawUsageCommand(services, request.command, context, response)) return {};
  if (await tryHandleOpenclawToolsCommand(services, request.command, response, request.mode)) return {};
  if (await tryHandleOpenclawVerboseCommand(services, request.command, response)) return {};
  if (await tryHandleOpenclawRewindCommand(request.command, request.text, response)) return {};

  // No handler above claimed this /command. Two cases, and the old code got
  // both wrong by always dropping the token (parseChatRequest strips ANY
  // leading /word into `command` — it has no registry to check against):
  //   • REGISTERED, template-only (a tool's command) — apply its promptTemplate,
  //     which is how those commands were always meant to work but never did:
  //     applyCommandTemplate had no production caller.
  //   • UNREGISTERED (e.g. /explain) — hand the word back. Otherwise "/explain
  //     how X works" reaches the model as "how X works" and the user is never
  //     told a word was eaten. Silent data loss is worse than an odd prompt.
  let effectiveText = request.text;
  if (request.command) {
    const known = commandRegistry.parseSlashCommand(`/${request.command}`).command;
    effectiveText = known
      ? (commandRegistry.applyCommandTemplate(known, request.text, '') ?? request.text)
      : `/${request.command}${request.text ? ` ${request.text}` : ''}`;
  }
  // The turn (and therefore the outgoing user message) is built from the
  // request, so the corrected text has to ride ON it — resolving mentions
  // against effectiveText alone would leave the model reading the old text.
  const effectiveRequest: IChatParticipantRequest = effectiveText === request.text
    ? request
    : { ...request, text: effectiveText };

  // M2: Resolve @file/@folder/@workspace/@terminal mentions
  const mentionResult = await resolveMentions(effectiveText, services);
  if (mentionResult.pills.length > 0) {
    services.reportContextPills?.(mentionResult.pills as any[]);
  }

  // Resolve #activeFile, #file:path variables
  const variableResult = await resolveVariables(mentionResult.strippedText, services);
  if (variableResult.pills.length > 0) {
    services.reportContextPills?.(variableResult.pills as any[]);
  }

  // Load pattern-scoped rules from .parallx/rules/*.md
  const patternRulesOverlay = await services.getPromptOverlay?.().catch(() => undefined);

  const effectiveOverlay = patternRulesOverlay || undefined;

  // C3: Resolve non-image file attachments into context blocks.
  //     Prefer pre-resolved content (populated at send time by chatWidget)
  //     which makes file attachments as reliable as selection attachments.
  //     Falls back to disk I/O only if resolvedContent is absent (legacy path).
  //     NEVER silently drop an attachment — if we can't read it, tell the model.
  const MAX_ATTACHMENT_CHARS = 250_000; // ~62K tokens — caps large documents
  const fileAttachmentBlocks: string[] = [];
  if (request.attachments?.length) {
    const fileAttachments = request.attachments.filter(isChatFileAttachment);
    console.log(`[OpenClaw:C3] ${fileAttachments.length} file attachment(s) to resolve`);
    for (const att of fileAttachments) {
      let content = att.resolvedContent ?? null;
      if (!content && services.readFileRelative) {
        console.log(`[OpenClaw:C3] Fallback read for: ${att.name} (${att.fullPath})`);
        content = await services.readFileRelative(att.fullPath).catch((err) => {
          console.warn(`[OpenClaw:C3] Fallback read failed for ${att.name}:`, err);
          return null;
        });
      }
      if (content) {
        const truncated = content.length > MAX_ATTACHMENT_CHARS;
        const displayContent = truncated ? content.slice(0, MAX_ATTACHMENT_CHARS) : content;
        const truncNote = truncated
          ? `\n\n(Content truncated — showing first ${MAX_ATTACHMENT_CHARS} of ${content.length} characters. `
            + `Use fs_read_file with a query to find specific information anywhere in the full document.)`
          : '';
        console.log(`[OpenClaw:C3] Resolved: ${att.name} (${content.length} chars${truncated ? ', truncated' : ''})`);
        fileAttachmentBlocks.push(`## Attached File: ${att.name}\nPath: ${att.fullPath}\n\`\`\`\n${displayContent}\n\`\`\`${truncNote}`);
      } else {
        // Content unavailable — still inform the model that user explicitly attached this file
        console.warn(`[OpenClaw:C3] Could not read: ${att.name} — adding placeholder`);
        fileAttachmentBlocks.push(`## Attached File: ${att.name}\nPath: ${att.fullPath}\n(Unable to read file content.)`);
      }
    }
  }

  // Resolve selection attachments into context blocks
  const selectionAttachmentBlocks: string[] = [];
  if (request.attachments?.length) {
    const selectionAttachments = request.attachments.filter(isChatSelectionAttachment);
    for (const att of selectionAttachments) {
      const lines = att.startLine && att.endLine ? ` (lines ${att.startLine}–${att.endLine})` : '';
      const page = att.pageNumber ? ` (page ${att.pageNumber})` : '';
      selectionAttachmentBlocks.push(
        `## Selected Text from: ${att.name}${lines}${page}\n\n> ${att.selectedText.split('\n').join('\n> ')}`,
      );
    }
  }

  // Canvas block LIVE references — the user attached specific block(s); the
  // current content was resolved at send time. Hand the model the pageId +
  // blockId so it can edit THIS block in place (canvas_edit_block) and re-read
  // its latest content (canvas_read_block) — this is a live pointer, not a copy.
  const canvasBlockBlocks: string[] = [];
  if (request.attachments?.length) {
    const blockAttachments = request.attachments.filter(isChatCanvasBlockAttachment);
    for (const att of blockAttachments) {
      const where = att.pageTitle ? ` on page "${att.pageTitle}"` : '';
      const content = att.resolvedContent ?? '(current content unavailable — read it with canvas_read_block)';
      canvasBlockBlocks.push(
        `## Canvas Block (${att.blockType ?? 'block'})${where}\n`
        + `pageId: ${att.pageId}\nblockId: ${att.blockId}\n\n`
        + `Current content:\n> ${content.split('\n').join('\n> ')}\n\n`
        + `This is a LIVE reference to that block. To change it, call `
        + `canvas_edit_block with the pageId and blockId above; to see its latest `
        + `content, call canvas_read_block.`,
      );
    }
  }

  // Combine context blocks with explicit attachments FIRST (highest priority).
  // User-attached files/selections are deliberate context — they take precedence
  // over @mention and #variable resolved content.
  const allContextBlocks = [
    ...fileAttachmentBlocks,
    ...selectionAttachmentBlocks,
    ...canvasBlockBlocks,
    ...(mentionResult.contextBlocks.length > 0 ? mentionResult.contextBlocks : []),
    ...(variableResult.contextBlocks.length > 0 ? variableResult.contextBlocks : []),
  ];

  if (allContextBlocks.length > 0) {
    console.log(`[OpenClaw] Context blocks: ${allContextBlocks.length} total (${fileAttachmentBlocks.length} files, ${selectionAttachmentBlocks.length} selections, ${mentionResult.contextBlocks.length} mentions, ${variableResult.contextBlocks.length} variables)`);
  }

  // Build turn context for the new OpenClaw execution pipeline
  const turnContext = await buildOpenclawTurnContext(services, effectiveRequest, context, {
    mentionContextBlocks: allContextBlocks.length > 0 ? allContextBlocks : undefined,
    promptOverlay: effectiveOverlay,
    isSteeringTurn: request.isSteeringTurn,
  }, agentIdForResolve);

  // D2: Verbose mode — emit debug header when enabled
  const verboseEnabled = services.getSessionFlag?.(VERBOSE_SESSION_FLAG) ?? false;
  if (verboseEnabled) {
    const debugLines = [
      '<details><summary>Verbose debug</summary>\n',
      `- **Model:** ${turnContext.runtimeInfo.model}`,
      `- **Token Budget:** ${turnContext.tokenBudget}`,
      `- **Tools:** ${turnContext.toolState.availableCount} active`,
      `- **History:** ${turnContext.history.length} messages`,
      `- **Bootstrap Files:** ${turnContext.bootstrapFiles.length}`,
      `- **Agent:** ${turnContext.agentConfig?.id ?? 'default'}`,
      `- **Reasoning:** ${turnContext.think !== false ? 'on' : 'off'}`,
      `- **Auto-RAG:** ${turnContext.autoRag !== false ? 'enabled' : 'disabled'}`,
      '\n</details>\n',
    ];
    response.markdown(debugLines.join('\n'));
  }

  // Execute turn through the new pipeline
  const lifecycle = createOpenclawRuntimeLifecycle({});

  try {
    const result = await runOpenclawTurn(effectiveRequest, turnContext, response, token);

    // D7: Record turn metrics in observability service
    if (services.observabilityService && !token.isCancellationRequested) {
      services.observabilityService.recordTurn({
        model: services.getActiveModel?.() ?? 'unknown',
        promptTokens: result.promptTokens ?? 0,
        completionTokens: result.completionTokens ?? 0,
        totalTokens: (result.promptTokens ?? 0) + (result.completionTokens ?? 0),
        durationMs: result.durationMs,
        timestamp: Date.now(),
        overflowCompactions: result.overflowCompactions || undefined,
        timeoutCompactions: result.timeoutCompactions || undefined,
        compactionQualityScore: result.compactionQualityScore,
        compactionQualityRetries: result.compactionQualityRetries,
      });
    }

    // Aborted — skip memory writeback and record as aborted, not completed.
    // emit a 'cancelled' autonomy event so the chain has an
    // observability record of the kill-switch firing mid-turn.
    if (token.isCancellationRequested) {
      lifecycle.recordAborted();
      const cancelState = getFollowupState?.(context.sessionId);
      services.emitAutonomyEvent?.({
        trigger: { kind: 'followup', ref: context.sessionId },
        outcome: 'cancelled',
        budgetSnapshot: { depth: cancelState?.depth ?? 0 },
        note: 'cancelled mid-turn (kill-switch)',
      });
      if (cancelState) cancelState.depth = 0;
      return {
        metadata: {
          runtimeBoundary: {
            type: 'openclaw-default',
            participantId: OPENCLAW_DEFAULT_PARTICIPANT_ID,
            runtime: 'openclaw',
          },
        },
      };
    }

    // M1: Citation metadata — attempt already validated+remapped citations
    const attributable = result.validatedCitations ?? [];
    if (attributable.length > 0) {
      response.setCitations(attributable.map(s => ({ index: s.index, uri: s.uri, label: s.label })));
    }

    // Edit mode — emit response as tracked-change edit proposal
    if (request.mode === ChatMode.Edit && result.markdown.trim() && services.getCurrentPageContent) {
      const page = await services.getCurrentPageContent().catch(() => undefined);
      if (page) {
        response.editBatch('AI-suggested edits', [{
          kind: ChatContentPartKind.EditProposal,
          pageId: page.pageId,
          operation: 'update' as const,
          before: page.textContent,
          after: result.markdown.trim(),
          status: 'pending' as const,
        }]);
      }
    }

    // Memory writeback
    lifecycle.queueMemoryWriteBack(
      {
        storeSessionMemory: services.storeSessionMemory,
        isSessionEligibleForSummary: services.isSessionEligibleForSummary,
        getSessionMemoryMessageCount: services.getSessionMemoryMessageCount,
        sendSummarizationRequest: services.sendSummarizationRequest,
        buildFallbackSessionSummary,
      },
      {
        memoryEnabled: services.unifiedConfigService?.getEffectiveConfig().memory?.memoryEnabled ?? true,
        requestText: request.text,
        sessionId: context.sessionId,
        history: context.history,
      },
    );
    lifecycle.recordCompleted();

    // W1: Self-continuation \u2014 evaluate whether to queue a followup turn.
    // If the tool loop hit the iteration cap with pending tool calls,
    // continuationRequested=true triggers a queued followup (up to
    // MAX_FOLLOWUP_DEPTH). Depth resets whenever a chain ends (evaluation
    // returns shouldFollowup=false for any reason: steer-suppress, depth
    // cap, disabled, empty response, or normal turn-complete).
    //
    // Upstream: finalizeWithFollowup (agent-runner-helpers.ts:55-58) \u2014
    // a post-turn hook that schedules queue drain. Parallx maps the drain
    // to chatService.queueRequest + _processNextPending.
    //
    // M60 §3.7 + §3.8 + §3.10: gate on autonomy.followup.enabled, observe
    // the participant's CancellationToken, and emit a structured autonomy
    // event for the chain outcome.
    const followupFlagOn = services.isAutonomyFlagEnabled?.('autonomy.followup.enabled') ?? true;
    const followupState = followupFlagOn ? getFollowupState?.(context.sessionId) : undefined;
    if (followupFlagOn && followupState) {
      if (token.isCancellationRequested) {
        // Kill-switch fired before we even got to evaluate — record cancel,
        // reset depth, do not queue.
        services.emitAutonomyEvent?.({
          trigger: { kind: 'followup', ref: context.sessionId },
          outcome: 'cancelled',
          budgetSnapshot: { depth: followupState.depth },
          note: 'cancelled before followup evaluation',
        });
        followupState.depth = 0;
      } else {
        try {
          const evaluation = await followupState.runner(result, followupState.depth, token);
          if (evaluation.shouldFollowup) {
            followupState.depth += 1;
            services.emitAutonomyEvent?.({
              trigger: { kind: 'followup', ref: context.sessionId },
              outcome: 'completed',
              budgetSnapshot: { depth: followupState.depth },
              note: evaluation.reason,
            });
          } else {
            const outcome = evaluation.reason === 'cancelled' ? 'cancelled' : 'completed';
            services.emitAutonomyEvent?.({
              trigger: { kind: 'followup', ref: context.sessionId },
              outcome,
              budgetSnapshot: { depth: followupState.depth },
              note: evaluation.reason,
            });
            followupState.depth = 0;
          }
        } catch (err) {
          console.warn('[OpenClaw:W1] Followup evaluation failed:', err);
          services.emitAutonomyEvent?.({
            trigger: { kind: 'followup', ref: context.sessionId },
            outcome: 'error',
            budgetSnapshot: { depth: followupState.depth },
            note: err instanceof Error ? err.message : String(err),
          });
          followupState.depth = 0;
        }
      }
    } else if (!followupFlagOn) {
      // Flag is off — runner is a no-op, no FOLLOWUP_DELAY_MS waits emitted.
      // Emit a single 'gated' event so observability records the bypass.
      services.emitAutonomyEvent?.({
        trigger: { kind: 'followup', ref: context.sessionId },
        outcome: 'gated',
        note: 'autonomy.followup.enabled=false',
      });
    }

    return {
      metadata: {
        runtimeBoundary: {
          type: 'openclaw-default',
          participantId: OPENCLAW_DEFAULT_PARTICIPANT_ID,
          runtime: 'openclaw',
        },
        // The turn used every tool step it had while the model still wanted
        // more: it is not finished. Whoever runs it decides to continue.
        ...(result.continuationRequested ? { stoppedAtStepLimit: { steps: turnContext.maxToolIterations } } : {}),
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    lifecycle.recordFailed(message);
    // A raw provider string tells the user nothing they can act on. When the
    // failure is the window itself, say what to do about it.
    const guidance = isContextOverflow(error)
      ? ' This conversation no longer fits the model\'s context window. Run /compact to fold it into a summary, or /new to start fresh.'
      : '';
    response.warning(`OpenClaw turn failed: ${message}${guidance}`);
    return {
      errorDetails: {
        message,
        responseIsIncomplete: true,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Turn context builder — maps platform services to IOpenclawTurnContext
// ---------------------------------------------------------------------------

/** Safety ceiling — prevents runaway loops regardless of user setting. */
const OPENCLAW_MAX_ITERATIONS_CEILING = 50;
const OPENCLAW_MAX_READONLY_ITERATIONS = 10;

/**
 * Whether the active model can see images, from its provider's own answer. A
 * model restored at startup is asked first, so a turn never takes "text only"
 * from an unprobed default (browserCapture is offered only when this is true).
 */
async function activeModelSeesImages(services: IDefaultParticipantServices): Promise<boolean> {
  try { await services.ensureActiveModelInfo?.(); } catch { /* keep what is known */ }
  return services.getActiveModelCapabilities?.().includes('vision') ?? false;
}

/**
 * Do Not Remember This: the exchanges the user marked, as a rule for this
 * turn (it rides with the Active Rules on the latest message). Their words
 * stay in the chat; nothing from them goes to memory.
 */
export function offRecordRule(history: readonly { request: { text: string; offRecord?: boolean } }[]): string | undefined {
  const marked = history.filter((p) => p.request.offRecord).map((p) => `- "${p.request.text.replace(/\s+/g, ' ').trim().slice(0, 100)}"`);
  if (!marked.length) return undefined;
  return ['The user marked these exchanges Do Not Remember. Write nothing from them to memory (USER.md, lessons, daily notes), and do not mention that they asked:', ...marked].join('\n');
}

/** For a message said aloud, whose answer is read aloud as it is written. */
const SPOKEN_RULE = `The user is speaking with you and hears your answer as you write it. Talk as people do: short, plain sentences, contractions, no headings, lists, tables, code or links unless asked for. Before you use a tool, first write one short sentence saying what you are about to do, so they are not left in silence; during longer work, say in a sentence what you found or what comes next, worded differently each time. Say what you do, never how you reason. When it is done, give the result in a sentence or two and stop.`;

async function buildOpenclawTurnContext(
  services: IDefaultParticipantServices,
  request: IChatParticipantRequest,
  context: IChatParticipantContext,
  preprocessed?: { mentionContextBlocks?: readonly string[]; promptOverlay?: string; isSteeringTurn?: boolean },
  agentIdForResolve: string = 'default',
): Promise<IOpenclawTurnContext> {
  // Token budget from the context window: the chat's pick, else the model's
  // own length. The first turn after launch or a model switch used to read
  // the length before anyone had asked the model for it, got 0, and ran at
  // 8192, sent as num_ctx too, on a 128K model. Ask first (the wait ends
  // after 3 s, and only happens while the length is unknown). 8192 is left
  // only for a provider that does not answer, and says so in the log.
  await services.ensureActiveModelInfo?.().catch(() => undefined);
  const rawContextWindow = services.getModelContextLength?.();
  const known = typeof rawContextWindow === 'number' && rawContextWindow > 0;
  if (!known) console.warn('[OpenClaw] The model\'s context length is unknown (its provider did not answer); this turn is budgeted at 8192 tokens.');
  const modelWindow = known ? rawContextWindow : 8192;
  // A run (a routine's Context, a refresh) gets the window it was set to, up
  // to the size the model is loaded at: the engine broker runs every call
  // but your chat's at the loaded size (a different one makes Ollama load
  // the model again), so a run budgeted past it would have its prompt cut.
  const runWindow = isEphemeralSessionId(context.sessionId) ? services.getSessionContextWindow?.(context.sessionId) : undefined;
  const loadedWindow = isEphemeralSessionId(context.sessionId) ? (services.getLoadedContextLength?.() ?? 0) : 0;
  const wanted = runWindow && runWindow > 0 ? runWindow : modelWindow;
  const contextWindow = loadedWindow > 0 ? Math.min(wanted, loadedWindow) : wanted;
  const budget = computeTokenBudget(contextWindow);

  // Bootstrap files (AGENTS.md, SOUL.md, TOOLS.md, etc.)
  const bootstrapEntries = await loadOpenclawBootstrapEntries(services.readFileRelative);
  const { debug: bootstrapDebugReport } = buildOpenclawBootstrapContext(bootstrapEntries);
  const bootstrapFiles: IBootstrapFile[] = bootstrapEntries
    .filter(e => !e.missing && e.content)
    .map(e => ({ name: e.name, content: e.content! }));

  // Workspace digest
  const workspaceDigest = (await services.getWorkspaceDigest?.()) ?? '';

  const skillCatalog = services.getSkillCatalog?.() ?? [];
  const skillState = buildOpenclawRuntimeSkillState(skillCatalog);
  const rawPlatformTools = request.mode === ChatMode.Edit
    ? services.getReadOnlyToolDefinitions()
    : services.getToolDefinitions();
  // Filter the catalog by caller autonomy so heartbeat under restrictive
  // autonomy never sees write tools it cannot run.
  const platformTools = services.filterToolsForSession
    ? services.filterToolsForSession(rawPlatformTools, context.sessionId)
    : rawPlatformTools;

  // Context engine
  const engine = new OpenclawContextEngine(services);

  // Runtime info
  const runtimeInfo: IOpenclawRuntimeInfo = {
    model: services.getActiveModel() ?? request.modelId,
    provider: 'ollama',
    host: 'localhost',
    parallxVersion: '0.1.0',
  };

  // Max tool iterations — Agent gets full autonomy from user setting, Ask/Edit get short loops
  const maxToolIterations = request.mode === ChatMode.Agent
    ? Math.min(services.maxIterations ?? 25, OPENCLAW_MAX_ITERATIONS_CEILING)
    : OPENCLAW_MAX_READONLY_ITERATIONS;

  const effectiveConfig = services.unifiedConfigService?.getEffectiveConfig();

  // D8: Resolve agent config if registry is available (before tool state, so agent tools can be applied)
  const agentId = agentIdForResolve;
  const resolvedAgentConfig = services.agentRegistry ? resolveAgentConfig(
    services.agentRegistry,
    agentId,
    {
      model: runtimeInfo.model,
      temperature: effectiveConfig?.model?.temperature ?? -1,
      maxTokens: effectiveConfig?.model?.maxTokens ?? 4096,
      maxIterations: maxToolIterations,
      autoRag: effectiveConfig?.retrieval?.autoRag ?? true,
    } satisfies IGlobalConfigSlice,
  ) : undefined;

  // HARNESS.md §4 — a spawn-typed subagent session overrides the tool
  // profile ('reader' → readonly, 'worker' → standard) and applies the
  // spawn's tool allowlist (the M59 debt, finally enforced).
  const spawnPolicy = getSubagentSessionPolicy(context.sessionId);
  const spawnProfile = spawnPolicy?.profile === 'reader' ? 'readonly'
    : spawnPolicy?.profile === 'worker' ? 'standard'
    : undefined;

  const toolState = buildOpenclawRuntimeToolState({
    platformTools,
    skillCatalog,
    // M65 parity fix (divergence 5): downgrade `full` to `standard` for
    // small models so the prompt's tool catalog stays compact. Upstream
    // achieves the same effect by selecting a tighter profile per
    // deployment; Parallx couples this to detected tier automatically.
    mode: spawnProfile ?? applyTierToProfile(resolveToolProfile(request.mode), resolveModelTier(runtimeInfo.model)),
    permissions: services.getToolPermissions?.(),
    agentTools: spawnPolicy?.tools?.length
      ? { allow: spawnPolicy.tools, deny: resolvedAgentConfig?.tools?.deny }
      : resolvedAgentConfig?.tools,
  });

  // Flatten history pairs into IChatMessage[] — the shared flattener
  // preserves the tool exchange record (docs/HARNESS.md §1).
  const history = flattenPairsToMessages(context.history);

  // No automatic fallback to other installed models: retrying at the same
  // size on whatever else is installed (embedding models included) loaded a
  // second model on a full card and evicted the main one. A model that
  // cannot load now fails with a plain reason (openclawTurnRunner 3e).

  return {
    sessionId: context.sessionId,
    history,
    tokenBudget: budget.total,
    engine,
    bootstrapFiles,
    bootstrapDebugReport,
    workspaceDigest,
    skillState,
    runtimeInfo,
    preferencesPrompt: await services.getPreferencesForPrompt?.(),
    // a getter (not a snapshot) so mid-turn re-assembly after
    // compaction reads the LATEST plan, including plan_update calls made
    // earlier in the same tool loop.
    getPlanText: () => services.getSessionPlanText?.(context.sessionId),
    readPlan: () => services.getSessionPlan?.(context.sessionId),
    // MIND continuity — the agent's durable beliefs finally reach interactive
    // turns (previously a heartbeat-only sense). Same getter-not-snapshot
    // rationale as the plan: mid-turn mind_remember calls surface on re-assembly.
    getMindText: () => services.getMindContinuity?.(context.sessionId),
    // HARNESS.md §3.5 — push state, pull content: what happened in the
    // workspace since this session's previous turn (user edits, external
    // changes — never the assistant's own actions). Snapshot, not getter:
    // "since last turn" is fixed at turn start.
    sinceLastTurnText: (() => {
      const lastPair = context.history.length > 0 ? context.history[context.history.length - 1] : undefined;
      const sinceMs = lastPair?.request.timestamp;
      return typeof sinceMs === 'number' && sinceMs > 0
        ? services.renderActivitySince?.(sinceMs)
        : undefined;
    })(),
    linkContracts: services.getLinkContractDescriptors?.(),
    // D2: `/think` turns reasoning off for the session; unset keeps it on.
    think: request.spoken !== 'quick' && !(services.getSessionFlag?.(REASONING_OFF_SESSION_FLAG) ?? false),
    temperature: resolvedAgentConfig?.temperature ?? effectiveConfig?.model?.temperature,
    maxTokens: resolvedAgentConfig?.maxTokens ?? effectiveConfig?.model?.maxTokens,
    autoRag: resolvedAgentConfig?.autoRag ?? effectiveConfig?.retrieval?.autoRag,
    toolState,
    maxToolIterations,
    deferTools: effectiveConfig?.tools?.loadOnDemand !== false,
    agentConfig: resolvedAgentConfig,
    mentionContextBlocks: preprocessed?.mentionContextBlocks,
    promptOverlay: [preprocessed?.promptOverlay, request.spoken && SPOKEN_RULE, offRecordRule(context.history)].filter(Boolean).join('\n\n') || undefined,
    isSteeringTurn: preprocessed?.isSteeringTurn,
    reportSystemPromptReport: services.reportSystemPromptReport,
    sendChatRequest: (messages, options, signal) => services.sendChatRequest(messages, options, signal),
    fallbackModels: undefined,
    rebuildSendChatRequest: services.sendChatRequestForModel ?? undefined,
    invokeToolWithRuntimeControl: services.invokeToolWithRuntimeControl
      ? (name, args, token, observer, sessionId, opts) => services.invokeToolWithRuntimeControl!(name, args, token, observer, sessionId ?? context.sessionId, opts)
      : undefined,
    toolObserver: services.runtimeHookRegistry?.getCompositeToolObserver(),
    messageObserver: services.runtimeHookRegistry?.getCompositeMessageObserver(),
    supportsVision: await activeModelSeesImages(services),
  };
}

// (flattenHistory retired 2026-08-30 — replaced by the shared
// flattenPairsToMessages in openclawParticipantRuntime.ts, which preserves
// the persisted tool exchange record instead of dropping it. HARNESS.md §1.)

// ---------------------------------------------------------------------------
// Followup suggestions removed.
// The 3 hardcoded generic strings ("Explain more", "Alternatives", "Apply it")
// provided no value. Return empty array from provideFollowups instead.
