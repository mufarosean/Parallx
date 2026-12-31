/**
 * Context engine for the OpenClaw execution pipeline.
 *
 * Upstream evidence:
 *   - context-engine/types.ts:104-230 — ContextEngine interface with lifecycle methods
 *   - attempt.context-engine-helpers.ts:52-73 — tokenBudget passed to assemble()
 *   - agent-runner-execution.ts — compactEmbeddedPiSession called on overflow
 *
 * Parallx adaptation:
 *   - Uses platform services: retrieveContext (RAG), recallMemories
 *   - M11 token budget: System 10%, RAG 30%, History 30%, User 30%
 *   - M9: Token estimation chars / 4
 *   - History from IChatParticipantContext (VS Code chat participant model)
 */

import type { IChatMessage } from '../services/chatTypes.js';
import { cutNote } from '../services/cutMark.js';
import type { IDefaultParticipantServices } from './openclawTypes.js';
import { computeElasticBudget, estimateTokens, estimateMessagesTokens } from './openclawTokenBudget.js';
import { dropOrphanedToolHead, trimHistoryToBudget } from './openclawHistoryTrim.js';
import { forgetSent, newSections, type SentHeads } from './openclawSentPrompt.js';

export { dropOrphanedToolHead };


// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Parallx adaptation of upstream ContextEngine (context-engine/types.ts:104-230).
 *
 * Upstream methods mapped:
 *   bootstrap → bootstrap (one-time per-turn initialization)
 *   assemble → assemble  (build context under budget)
 *   compact  → compact   (reduce context on overflow)
 *   maintain → maintain   (proactive transcript cleanup)
 *   afterTurn → afterTurn (post-turn persistence)
 *   prepareSubagentSpawn → prepareSubagentSpawn (D8-8: extract context for subagent)
 *   onSubagentEnded → onSubagentEnded (D8-8: incorporate subagent result into context)
 *
 * Upstream methods NOT adopted (with reason):
 *   ingest/ingestBatch — Platform handles message persistence
 *   dispose — Engine is per-turn, not long-lived
 */
export interface IOpenclawContextEngine {
  bootstrap?(params: IOpenclawBootstrapParams): Promise<IOpenclawBootstrapResult>;
  assemble(params: IOpenclawAssembleParams): Promise<IOpenclawAssembleResult>;
  compact(params: IOpenclawCompactParams): Promise<IOpenclawCompactResult>;
  afterTurn?(params: IOpenclawAfterTurnParams): Promise<void>;
  maintain?(params: IOpenclawMaintainParams): Promise<IOpenclawMaintainResult>;
  /** D8-8: Prepare a context snapshot for a subagent spawn (upstream: prepareSubagentSpawn). */
  prepareSubagentSpawn?(params: IOpenclawSubagentSpawnContextParams): Promise<IOpenclawSubagentSpawnContext>;
  /** D8-8: Incorporate subagent result back into the parent context (upstream: onSubagentEnded). */
  onSubagentEnded?(params: IOpenclawSubagentEndedParams): Promise<void>;
}

export interface IOpenclawBootstrapParams {
  readonly sessionId: string;
  readonly tokenBudget: number;
  /** When false, skip workspace retrieval (RAG) even if the service is available. */
  readonly autoRag?: boolean;
}

/**
 * Result from bootstrap — reports service readiness so assemble()
 * can skip unavailable services instead of calling them and failing.
 */
export interface IOpenclawBootstrapResult {
  readonly ragReady: boolean;
  readonly memoryReady: boolean;
}

export interface IOpenclawAssembleParams {
  readonly sessionId: string;
  readonly history: readonly IChatMessage[];
  readonly tokenBudget: number;
  readonly prompt: string;
  /**
   * the session's durable plan, pre-formatted for the prompt.
   * Injected as a GUARANTEED section outside history and outside the RAG
   * budget lanes (the plan_update tool hard-caps its size), so the mission
   * survives compaction and history trimming by construction.
   */
  readonly planText?: string;
  /**
   * MIND continuity (durable beliefs/threads) for interactive turns —
   * injected as a guaranteed section beside the plan. Autonomous sessions
   * pass nothing here: the heartbeat rail carries beliefs in its seed;
   * cron/subagent/dashboard rails intentionally run without continuity.
   */
  readonly mindText?: string;
  /**
   * HARNESS.md §3.5 — workspace activity since the session's previous turn
   * (assistant's own actions excluded). Push state, pull content: the agent
   * is TOLD what changed; it pulls the content itself if it matters.
   */
  readonly sinceLastTurnText?: string;
  /** What changed in the memory index since the system prompt was fixed (holdMemoryIndex). */
  readonly memoryNote?: string;
  /** Earlier messages as they were sent (openclawSentPrompt.ts); absent, the history goes as saved. */
  readonly sentHeads?: SentHeads;
}

/**
 * Mirrors upstream AssembleResult from context-engine/types.ts.
 *
 * The engine builds the message array to fit within the provided budget.
 * The pipeline uses messages directly — no further transformation needed.
 */
export interface IOpenclawAssembleResult {
  readonly messages: IChatMessage[];
  readonly estimatedTokens: number;
  readonly systemPromptAddition?: string;
  readonly ragSources: readonly { uri: string; label: string; index: number }[];
  readonly retrievedContextText: string;
  /** This message's own standing context, the last of `messages`; absent when there is none. */
  readonly contextMessage?: IChatMessage;
  readonly contextSections?: readonly string[];
  readonly memoryChars?: { readonly continuity: number; readonly recalled: number }; // memory that rode in (the context meter)
}
export interface IOpenclawCompactParams {
  readonly sessionId: string;
  readonly tokenBudget: number;
  readonly force?: boolean;
}

/**
 * Mirrors upstream CompactResult from context-engine/types.ts.
 */
export interface IOpenclawCompactResult {
  readonly compacted: boolean;
  readonly tokensBefore: number;
  readonly tokensAfter: number;
  /** D6-2: Identifier coverage score (0-1). Present when quality audit ran. */
  readonly qualityScore?: number;
  /** D6-3: Number of quality-based retries attempted. */
  readonly qualityRetries?: number;
}

export interface IOpenclawAfterTurnParams {
  readonly sessionId: string;
  readonly messages: readonly IChatMessage[];
}

export interface IOpenclawMaintainParams {
  readonly sessionId: string;
  readonly tokenBudget: number;
  /** History to maintain — passed from the turn context so maintain()
   *  can operate before the first assemble() populates _lastHistory. */
  readonly history: readonly IChatMessage[];
}

export interface IOpenclawMaintainResult {
  readonly rewrites: number;
  readonly tokensBefore: number;
  readonly tokensAfter: number;
}

// ---------------------------------------------------------------------------
// D8-8: Subagent context types
// Upstream: context-engine/types.ts:194-210 (prepareSubagentSpawn, onSubagentEnded)
// ---------------------------------------------------------------------------

/**
 * Parameters for preparing subagent context.
 * Upstream: PrepareSubagentSpawnParams — task description + budget for the subagent.
 */
export interface IOpenclawSubagentSpawnContextParams {
  readonly task: string;
  readonly tokenBudget: number;
  readonly parentSessionId: string;
}

/**
 * Context snapshot passed to a subagent spawn.
 * Upstream: SubagentSpawnContext — workspace overview + relevant history subset.
 */
export interface IOpenclawSubagentSpawnContext {
  /** Summary of parent context for subagent's system prompt. */
  readonly contextSummary: string;
  /** Token estimate of the context snapshot. */
  readonly estimatedTokens: number;
}

/**
 * Parameters for subagent completion callback.
 * Upstream: OnSubagentEndedParams — run result + completion status.
 */
export interface IOpenclawSubagentEndedParams {
  readonly runId: string;
  readonly parentSessionId: string;
  readonly result: string | null;
  readonly status: 'completed' | 'failed' | 'timeout';
}

// ---------------------------------------------------------------------------
// Services subset needed by the context engine
// ---------------------------------------------------------------------------

/** The minimum set of platform services the context engine needs. */
export type IOpenclawContextEngineServices = Pick<
  IDefaultParticipantServices,
  | 'retrieveContext'
  | 'recallMemories'
  | 'recallTranscripts'
  | 'storeSessionMemory'
  | 'sendSummarizationRequest'
  | 'readCompactionCache'
  | 'writeCompactionCache'
  | 'getStandingContextLate'
>;

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

/** Past this share of the window, earlier messages go without their material (the turn runner compacts at 0.8). */
const SENT_CROWDS_AT = 0.7;

/**
 * Context engine implementation for Parallx.
 *
 * Uses platform retrieval services for RAG, and the M11 token budget
 * to fit context within the model's window.
 */
export class OpenclawContextEngine implements IOpenclawContextEngine {
  /** Cached history from the most recent `assemble()` call (used by `compact()`). */
  private _lastHistory: readonly IChatMessage[] = [];
  /** Incremented on every compact() so assemble() can detect compaction regardless of length. */
  private _compactGeneration = 0;
  /** The generation seen by the last assemble() call. */
  private _lastAssembleGeneration = 0;
  /** maintain() ran this turn: assemble() applies the clean-up after the saved summary. */
  private _maintainThisTurn = false;
  /** Service readiness state set by bootstrap(). */
  private _ragReady = true;
  private _memoryReady = true;
  private _transcriptsReady = true;

  constructor(private readonly services: IOpenclawContextEngineServices) {}

  /**
   * One-time per-turn initialization.
   *
   * Upstream: runAttemptContextEngineBootstrap (attempt.context-engine-helpers.ts)
   * Checks which services are available so assemble() can skip unavailable ones
   * rather than making calls that will fail.
   */
  async bootstrap(_params: IOpenclawBootstrapParams): Promise<IOpenclawBootstrapResult> {
    this._ragReady = !!this.services.retrieveContext && (_params.autoRag !== false);
    this._memoryReady = !!this.services.recallMemories;
    this._transcriptsReady = !!this.services.recallTranscripts;

    return {
      ragReady: this._ragReady,
      memoryReady: this._memoryReady,
    };
  }

  async assemble(params: IOpenclawAssembleParams): Promise<IOpenclawAssembleResult> {
    // Use compacted/maintained history if available.
    // Upstream pattern: compact() mutates the engine's internal state, and the next
    // assemble() uses the compacted version — not the original from the participant.
    // We use a generation counter instead of length comparison because compact()
    // may produce the same number of messages (e.g., 2 summary + 2 last exchange).
    const usedMidTurnState = this._compactGeneration > this._lastAssembleGeneration;
    let effectiveHistory = usedMidTurnState ? this._lastHistory : params.history;
    this._lastAssembleGeneration = this._compactGeneration;

    // ── M85 Slice B: boundary continuation cache ──
    // The engine is per-turn, so a compaction done last turn is gone by now —
    // without this cache, history over budget would be re-summarized EVERY
    // turn (or, before Slice B, silently dropped oldest-first). Substitute
    // the cached summary for the prefix it covers; the fingerprint guards
    // against replay/regenerate splices rewriting the covered past.
    let compactionApplied = usedMidTurnState;
    let foldedNow = usedMidTurnState;
    if (!usedMidTurnState && this.services.readCompactionCache) {
      const cache = this.services.readCompactionCache(params.sessionId);
      if (cache
          && cache.coveredCount > 0
          && cache.coveredCount <= effectiveHistory.length
          && historyFingerprint(effectiveHistory, cache.coveredCount) === cache.fingerprint) {
        effectiveHistory = [
          { role: 'user' as const, content: `[Context summary]\n${cache.summaryText}` },
          { role: 'assistant' as const, content: 'Understood, I have the conversation context.' },
          ...dropOrphanedToolHead(effectiveHistory.slice(cache.coveredCount)),
        ];
        compactionApplied = true;
      }
    }

    // The pre-turn clean-up (maintain): applied after the saved summary is
    // substituted, so the summary is matched against the untrimmed history it
    // was fingerprinted on, and long tool results are still trimmed in what
    // is sent. A compaction earlier in this turn already shrank its history.
    if (!usedMidTurnState && this._maintainThisTurn) {
      effectiveHistory = maintainHistory(effectiveHistory).history;
    }

    // Cache for compact() — always the history we're actually using
    this._lastHistory = effectiveHistory;

    let historyTokenEstimate = estimateMessagesTokens(effectiveHistory);
    const userTokenEstimate = estimateTokens(params.prompt);
    let budget = computeElasticBudget({
      contextWindow: params.tokenBudget,
      historyActual: historyTokenEstimate,
      userActual: userTokenEstimate,
      capRagAtBase: compactionApplied,
    });

    // ── M85 Slice B: summarize-then-fit at the trim boundary ──
    // trimHistoryToBudget below silently drops oldest messages — a data-loss
    // path. When history exceeds its lane and a summarizer is available, fold
    // the overflow into a continuation summary FIRST, and cache it for
    // subsequent turns (keyed to the session, fingerprinted against splices).
    if (historyTokenEstimate > budget.history
        && this.services.sendSummarizationRequest
        && effectiveHistory.length > 2) {
      const originalLength = params.history.length;
      try {
        const compactResult = await this.compact({ sessionId: params.sessionId, tokenBudget: params.tokenBudget });
        if (compactResult.compacted) {
          foldedNow = true;
          effectiveHistory = [...this._lastHistory];
          const summaryMsg = effectiveHistory[0];
          if (!usedMidTurnState
              && this.services.writeCompactionCache
              && summaryMsg?.content.startsWith('[Context summary]\n')) {
            // The compacted shape is [summary, ack, ...keptTail]; the tail
            // messages align 1:1 with the END of the session history, so the
            // covered prefix is everything before them.
            const keptTail = effectiveHistory.length - 2;
            const coveredCount = originalLength - keptTail;
            if (coveredCount > 0 && coveredCount <= originalLength) {
              this.services.writeCompactionCache(params.sessionId, {
                coveredCount,
                summaryText: summaryMsg.content.slice('[Context summary]\n'.length),
                fingerprint: historyFingerprint(params.history, coveredCount),
              });
            }
          }
          historyTokenEstimate = estimateMessagesTokens(effectiveHistory);
          budget = computeElasticBudget({
            contextWindow: params.tokenBudget,
            historyActual: historyTokenEstimate,
            userActual: userTokenEstimate,
            capRagAtBase: true,
          });
        }
      } catch {
        // Boundary compaction is best-effort — trimHistoryToBudget below
        // still guarantees the assembled context fits.
      }
    }
    let ragSources: { uri: string; label: string; index: number }[] = [];
    let systemPromptAddition: string | undefined;
    let retrievedContextText = '';

    // ── Sub-lane budget allocation (normalized to 100% of RAG budget) ──
    // Upstream: context engine assembles content UNDER the token budget.
    // Sub-lanes must sum to ≤ 100% to prevent over-allocation.
    // M81 Phase 3 Stage 2: the concept retrieval lane was removed — its 5%
    // moved to RAG, which now also picks up agent-curated MEMORY.md content
    // via the standard vector index.
    // the "currently open page" lane was removed — passively injecting the
    // open editor page every turn spent budget on content the user often didn't
    // mean to include. To bring a page/file into context, attach it explicitly;
    // the agent can also pull any page on demand via the canvas read tools. Its
    // 15% folded back into RAG.
    const ragLaneBudget = Math.floor(budget.rag * 0.75);     // 75% — primary retrieval
    const memoryLaneBudget = Math.floor(budget.rag * 0.15);  // 15% — recalled memories
    const transcriptLaneBudget = Math.floor(budget.rag * 0.10); // 10% — transcripts

    // ── C1: Parallel loading — fire all retrieval services concurrently ──
    const [ragResult, memoryResult, transcriptResult] = await Promise.all([
      (this._ragReady && this.services.retrieveContext)
        ? this.services.retrieveContext(params.prompt).catch(() => undefined)
        : Promise.resolve(undefined),
      (this._memoryReady && this.services.recallMemories)
        ? this.services.recallMemories(params.prompt, params.sessionId).catch(() => undefined)
        : Promise.resolve(undefined),
      (this._transcriptsReady && this.services.recallTranscripts)
        ? this.services.recallTranscripts(params.prompt).catch(() => undefined)
        : Promise.resolve(undefined),
    ]);

    // ── Build retrieval context sections (delivered via messages, not systemPromptAddition) ──
    // Upstream pattern (context-engine/types.ts): AssembleResult.messages is the primary delivery channel for context; systemPromptAddition is for lightweight metadata only.
    const contextSections: string[] = [];
    let usedRagTokens = 0; const memoryChars = { continuity: params.mindText?.length ?? 0, recalled: 0 };

    // ── M85: Active plan — GUARANTEED first section, outside the RAG lanes ──
    // The plan is the agent's durable mission anchor. It is deliberately NOT
    // budget-competed (plan_update hard-caps its size) and NOT part of
    // history, so compaction and history trimming can never eat it.
    if (params.planText) {
      contextSections.push(
        '## Active Plan\n'
        + 'This is YOUR durable working plan for this session (maintain it with plan_update; it survives context compaction).\n\n'
        + params.planText,
      );
    }

    // ── MIND continuity — guaranteed like the plan, for the same reason ──
    // The agent's durable beliefs about the user and their work. Tiny by
    // construction (summarizeMind caps at 12 lines behind a confidence floor),
    // so it is not budget-competed: continuity that only shows up when the
    // context is roomy isn't continuity.
    if (params.mindText) {
      contextSections.push(
        '## Continuity\n'
        + 'What you (the assistant) durably believe from earlier sessions and reviews — reaffirm with mind_remember when confirmed, and treat as beliefs, not facts.\n\n'
        + params.mindText,
      );
    }

    if (params.memoryNote) contextSections.push(`## Memory Changes\n${params.memoryNote}`);

    // ── Since last turn — push state, not content (HARNESS.md §3.5) ──
    // Small by construction (journal-rendered, ≤12 lines, assistant's own
    // actions excluded), so not budget-competed. Frontier pattern: the
    // environment tells the agent what changed; the agent pulls detail.
    if (params.sinceLastTurnText) {
      contextSections.push(
        '## Since Your Last Turn\n'
        + 'Workspace activity since this session\'s previous turn. Pull details with the read/search tools if relevant.\n\n'
        + params.sinceLastTurnText,
      );
    }

    // ── RAG: retrieve workspace context relevant to prompt ──
    if (ragResult?.text) {
      const ragTokens = estimateTokens(ragResult.text);
      const maxChars = ragLaneBudget * 4;
      const contextText = ragTokens <= ragLaneBudget
        ? ragResult.text
        : ragResult.text.slice(0, maxChars);
      if (contextText) {
        retrievedContextText = ragResult.text;
        contextSections.push(`## Retrieved Context\n${contextText}`);
        usedRagTokens += Math.min(ragTokens, ragLaneBudget);
      }
      ragSources = ragResult.sources.map((s, i) => ({
        uri: s.uri,
        label: s.label,
        index: s.index ?? i,
      }));
    }

    // ── Memory: recall relevant memories ──
    if (memoryResult) {
      const memoryTokens = estimateTokens(memoryResult);
      if (memoryTokens <= memoryLaneBudget && usedRagTokens + memoryTokens <= budget.rag) {
        contextSections.push(`## Recalled Memories\n${memoryResult}`);
        usedRagTokens += memoryTokens; memoryChars.recalled = memoryResult.length;
      }
    }

    // ── C4: Transcript recall ──
    if (transcriptResult) {
      const transcriptTokens = estimateTokens(transcriptResult);
      if (transcriptTokens <= transcriptLaneBudget && usedRagTokens + transcriptTokens <= budget.rag) {
        contextSections.push(`## Recalled Transcripts\n${transcriptResult}`);
        usedRagTokens += transcriptTokens;
      }
    }

    // ── Deliver retrieval content via messages (upstream pattern) ──
    // Upstream: AssembleResult.messages is the primary delivery channel.
    //
    // HARNESS.md §3.4 — position. Default is LATE: history first, standing
    // context just before the user's message. The block changes every turn
    // (fresh retrieval, plan updates), so placing it first invalidated the
    // KV-cache/prompt-cache prefix for the entire history on every message —
    // the mechanism behind "long chats get slower with every message" (and
    // for cloud models, re-billing the whole history). Late placement keeps
    // the prefix stable AND puts retrieved content closest to the question.
    // `retrieval.standingContextLate = false` restores the old order.
    const late = this.services.getStandingContextLate?.() !== false;
    const historyMessages = trimHistoryToBudget(effectiveHistory, budget.history);
    const compose = (sent: SentHeads | undefined): { messages: IChatMessage[]; contextMessage?: IChatMessage; sections: readonly string[] } => {
      const kept = sent ? historyMessages.flatMap((m) => { const head = sent.get(m); return head ? [head] : []; }) : [];
      const sections = kept.length > 0 ? newSections(contextSections, kept) : contextSections;
      const contextMessage: IChatMessage | undefined = sections.length > 0
        ? {
          role: 'user' as const,
          // §3.2 — the citation rule rides only when there is something to cite.
          content: 'The following is standing context for this conversation (your plan, retrieved workspace content, recalled memories). Use it to inform your responses.'
            + (kept.length > 0 ? ' Earlier messages carry blocks like this one: the newest of each section is the current one, and [n] labels mean the sources of the newest Retrieved Context.' : '')
            + (retrievedContextText
              ? ' When you state a fact drawn from Retrieved Context, name its source ([n] label); each chunk carries a relevance score — treat low-relevance chunks as leads to verify with a read or search, never as answers.'
              : '')
            + `\n\n${sections.join('\n\n---\n\n')}`,
        }
        : undefined;
      const history = sent ? historyMessages.flatMap((m) => sent.get(m)?.messages ?? [m]) : historyMessages;
      const context = contextMessage ? [contextMessage] : [];
      return { messages: late ? [...history, ...context] : [...context, ...history], contextMessage, sections };
    };

    // Earlier messages go as they were sent, so the engine reuses what it has
    // read. Not after a compaction (it is all read again, and room is the
    // point), nor when that would crowd the window.
    const reuse = late && !foldedNow && params.sentHeads?.size ? params.sentHeads : undefined;
    let built = compose(reuse);
    if (foldedNow || (reuse && estimateMessagesTokens(built.messages) > params.tokenBudget * SENT_CROWDS_AT)) {
      forgetSent(params.sessionId);
      if (reuse) built = compose(undefined);
    }
    const { messages, contextMessage, sections: sentSections } = built;

    const estimatedTokens = estimateMessagesTokens(messages) +
      (systemPromptAddition ? estimateTokens(systemPromptAddition) : 0);

    return {
      messages,
      contextMessage,
      contextSections: sentSections,
      estimatedTokens,
      systemPromptAddition: systemPromptAddition || undefined,
      ragSources,
      retrievedContextText,
      memoryChars,
    };
  }

  async compact(params: IOpenclawCompactParams): Promise<IOpenclawCompactResult> {
    // Upstream pattern (agent-runner-execution.ts): context overflow triggers
    // summarization of older turns into a compact summary, then re-assemble
    // uses the trimmed history for the next model call.
    //
    // CRITICAL: upstream compaction is an INTERNAL context-assembly operation.
    // It trims the messages sent to the model, NOT the visible UI conversation.
    // Calling compactSession() here would destroy the user's visible chat —
    // that's only for the explicit /compact slash command.

    const history = this._lastHistory;
    const historyTokens = estimateMessagesTokens([...history]);

    if (history.length < 2 && !params.force) {
      return { compacted: false, tokensBefore: historyTokens, tokensAfter: historyTokens };
    }

    // Build a transcript of history for summarization (shared serializer —
    // the /compact command uses the same one). Capped: the summarizer runs
    // in the same window the conversation just outgrew.
    const transcript = capTranscriptForSummarizer(serializeHistoryTranscript(history), params.tokenBudget);

    let summaryText = '';
    let qualityScore: number | undefined;
    let qualityRetries = 0;

    // Only attempt summarization when history is long enough to benefit (>2 messages).
    // With ≤2 messages, summarizer prepends summary + ack to the existing messages,
    // which INCREASES context size rather than reducing it (F2-R2-04).
    if (this.services.sendSummarizationRequest && transcript.length > 0 && history.length > 2) {
      const identifiers = extractIdentifiers(transcript);
      let bestSummary = '';
      let bestScore = 0;

      // D6-1: Identifier-aware summarization prompt
      const basePromptContent = COMPACTION_SUMMARIZATION_PROMPT;

      // D6-3: Quality-gated retry loop (upstream: MAX_OVERFLOW_COMPACTION_ATTEMPTS)
      for (let attempt = 0; attempt <= MAX_QUALITY_RETRIES; attempt++) {
        let promptContent = basePromptContent;
        if (attempt > 0 && identifiers.length > 0) {
          // Stronger retry prompt that explicitly lists missing identifiers
          const audit = auditCompactionQuality(identifiers, bestSummary);
          if (audit.missingIdentifiers.length > 0) {
            promptContent = `${basePromptContent}\n\nCRITICAL: Your previous summary DROPPED these identifiers — you MUST include them verbatim:\n${audit.missingIdentifiers.join(', ')}`;
          }
        }

        const summaryPrompt: IChatMessage[] = [
          { role: 'system', content: promptContent },
          { role: 'user', content: transcript },
        ];

        let candidateSummary = '';
        try {
          for await (const chunk of this.services.sendSummarizationRequest(summaryPrompt, undefined, { numCtx: params.tokenBudget, think: true })) {
            if (chunk.content) {
              candidateSummary += chunk.content;
            }
          }
          candidateSummary = candidateSummary.trim();
        } catch {
          break; // Summarization failed — use what we have
        }

        if (!candidateSummary) { break; }

        // D6-2: Quality audit — check identifier coverage
        const audit = auditCompactionQuality(identifiers, candidateSummary);
        if (audit.score > bestScore) {
          bestSummary = candidateSummary;
          bestScore = audit.score;
        }

        if (audit.passed || identifiers.length === 0) {
          break; // Quality sufficient
        }
        qualityRetries++;
      }

      summaryText = bestSummary;
      qualityScore = identifiers.length > 0 ? bestScore : undefined;
    }

    if (!summaryText) {
      // Without a summarizer, do a simple trim: keep the most recent half of history
      const keepCount = Math.max(2, Math.floor(history.length / 2));
      if (keepCount >= history.length) {
        // No actual reduction possible — report honestly (F2-R2-03)
        return { compacted: false, tokensBefore: historyTokens, tokensAfter: historyTokens };
      }
      this._lastHistory = history.slice(history.length - keepCount).map(shrinkForRetention);
      this._compactGeneration++;
      const afterTokens = estimateMessagesTokens([...this._lastHistory]);
      return { compacted: true, tokensBefore: historyTokens, tokensAfter: afterTokens };
    }

    // Replace internal history with a single summary message + keep the last
    // exchange. Round-boundary guard: slice(-2) can land between an assistant
    // tool-call message and its results now that history preserves them.
    // The kept exchange is SHRUNK, not verbatim: a 40k-char tool result or a
    // whole-file write argument in the last round used to ride through every
    // compaction untouched, which is how compaction converged on a floor the
    // window could not hold.
    const lastExchange = dropOrphanedToolHead(
      (history.length >= 2 ? history.slice(-2) : [...history]).map(shrinkForRetention),
    );
    this._lastHistory = [
      { role: 'user' as const, content: `[Context summary]\n${summaryText}` },
      { role: 'assistant' as const, content: 'Understood, I have the conversation context.' },
      ...lastExchange,
    ];
    this._compactGeneration++;

    const afterTokens = estimateMessagesTokens([...this._lastHistory]);

    // Auto-flush summary to long-term memory (upstream pattern: compaction → memory flush)
    if (this.services.storeSessionMemory && summaryText.length > 0) {
      const messageCount = history.length;
      try {
        await this.services.storeSessionMemory(params.sessionId, summaryText, messageCount);
      } catch {
        // Memory flush failure is non-fatal
      }
    }

    return {
      compacted: true,
      tokensBefore: historyTokens,
      tokensAfter: afterTokens,
      qualityScore,
      qualityRetries: qualityRetries > 0 ? qualityRetries : undefined,
    };
  }

  async afterTurn(_params: IOpenclawAfterTurnParams): Promise<void> {
    // M81 Phase 3 Stage 2 — the regex-based concept extraction that used to
    // run here was removed. Agent-curated memory writes happen via the
    // `memory_write` tool during the turn itself, which is higher-signal
    // and avoids unconditional writes that compete with the agent for
    // MEMORY.md's bounded space.
  }

  /**
   * Proactive context maintenance — trims and cleans cached history
   * before the retry loop to keep context lean.
   *
   * Upstream evidence:
   *   - context-engine-maintenance.ts — rule-based transcript maintenance
   *
   * Rules applied (no model calls):
   *   1. Trim verbose tool results (>2000 chars → first 1500 + truncation marker)
   *   2. Remove redundant acknowledgment pairs (<20 chars, e.g. "Understood")
   *   3. Collapse duplicate [Context summary] messages — keep only the latest
   */
  async maintain(params: IOpenclawMaintainParams): Promise<IOpenclawMaintainResult> {
    // Reports the pre-turn clean-up and asks assemble() to apply it, after the
    // saved summary is substituted. It must NOT bump _compactGeneration: that
    // counter means "a compaction ran this turn", and assemble() skips the
    // saved summary (neither reads nor writes it) when it moved. Bumping it
    // here whenever a tool result was trimmed (almost every turn once tool
    // results joined the history, 2026-08-30) made every message re-summarize
    // the whole conversation once a chat passed its history share: 2-5 minutes
    // of GPU work per message on a 160K chat (2026-09-11).
    const { history, rewrites } = maintainHistory(params.history);
    this._maintainThisTurn = true;
    // For a compact() before any assemble(); assemble() replaces it.
    this._lastHistory = history;
    return {
      rewrites,
      tokensBefore: estimateMessagesTokens([...params.history]),
      tokensAfter: estimateMessagesTokens(history),
    };
  }

  /**
   * D8-8: Prepare a context snapshot for a subagent spawn.
   * Upstream: prepareSubagentSpawn in context-engine/types.ts:194-200.
   *
   * Extracts a summary of the current context (available history + last RAG results)
   * for the subagent to use as its starting context.
   */
  async prepareSubagentSpawn(params: IOpenclawSubagentSpawnContextParams): Promise<IOpenclawSubagentSpawnContext> {
    const history = this._lastHistory;
    const recentMessages = history.slice(-4); // Last 2 exchanges max
    const contextParts: string[] = [];

    if (recentMessages.length > 0) {
      contextParts.push('Parent conversation context:');
      for (const msg of recentMessages) {
        contextParts.push(`${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content.slice(0, 500)}`);
      }
    }

    contextParts.push(`\nSubagent task: ${params.task}`);

    const contextSummary = contextParts.join('\n');
    const estimatedTokens = estimateTokens(contextSummary);

    return { contextSummary, estimatedTokens };
  }

  /**
   * D8-8: Incorporate subagent result into parent context.
   * Upstream: onSubagentEnded in context-engine/types.ts:206-210.
   *
   * Appends the subagent's result as a context message so subsequent
   * assemble() calls include it in the conversation history.
   */
  async onSubagentEnded(params: IOpenclawSubagentEndedParams): Promise<void> {
    if (params.status !== 'completed' || !params.result) {
      return; // Only incorporate successful results
    }

    // Append subagent result as a context note in the cached history
    const resultMessage: IChatMessage = {
      role: 'assistant' as const,
      content: `[Subagent ${params.runId} result]\n${params.result}`,
    };
    this._lastHistory = [...this._lastHistory, resultMessage];
    this._compactGeneration++;
  }
}

// ---------------------------------------------------------------------------
// D6: Compaction constants and helpers
// ---------------------------------------------------------------------------

/** Maximum quality-based retries for compaction (upstream: MAX_OVERFLOW_COMPACTION_ATTEMPTS). */
export const MAX_QUALITY_RETRIES = 2;

/** Quality threshold — 60% identifier survival required to pass. */
export const QUALITY_THRESHOLD = 0.6;

/**
 * D6-1: Identifier-aware summarization prompt.
 * Enumerates explicit identifier classes to preserve during compaction.
 */
/**
 * M85 Slice B — the compaction prompt is a CONTINUATION CONTRACT, not an
 * information digest. The summary's consumer is the same agent continuing the
 * same work with less context, so it is optimized for "what would change what
 * I do next": mission, state, failures, and the immediate next step — plus
 * verbatim identifiers (the quality audit in auditCompactionQuality scores
 * identifier coverage, so the Key Facts requirements must stay).
 */
export const COMPACTION_SUMMARIZATION_PROMPT = [
  // Off the record stays off the record: this summary is stored as session
  // memory and in the daily log, so it must carry nothing the user excluded.
  'If the user asked for something not to be recorded, said it is off the record, or said it belongs to another workspace, leave it out entirely and do not mention that they asked.',
  'You are compacting an agent conversation so the SAME agent can seamlessly continue the work with less context. Write a continuation summary with EXACTLY these sections:',
  '',
  '## Mission',
  "What the user is trying to achieve overall, in their words where possible. If the user gave constraints or preferences about HOW to work, restate them.",
  '',
  '## State',
  'What has been done so far and the current state: decisions made (and why), approaches chosen, things created or changed.',
  '',
  '## Key Facts',
  'Concrete identifiers that MUST appear verbatim:',
  '- Document titles and page names',
  '- File paths, URIs, and code references',
  '- Dates, timestamps, and version numbers',
  '- Proper names (people, systems, organizations, entities)',
  '- Numeric values (amounts, IDs, policy numbers, thresholds)',
  '- Key technical terms and domain-specific identifiers',
  '',
  '## Failures',
  "Errors hit and how they were (or weren't) resolved, so they are not repeated. Omit the section if there were none.",
  '',
  '## Next',
  'What remains to be done, in order, then the single immediate next action.',
  '',
  'Be concise, but lose NOTHING that would change what the continuing agent does next. Output ONLY the summary.',
].join('\n');

/**
 * D6-2: Extract identifiers from a transcript for quality auditing.
 * Returns a deduplicated list of identifiable strings.
 */
export function extractIdentifiers(text: string): string[] {
  const identifiers = new Set<string>();
  const add = (re: RegExp, s: string) => { for (const m of s.matchAll(re)) identifiers.add(m[0]); };

  // Policy numbers can span a space ("policy 12345"); the pattern is linear.
  add(/(?:#|policy\s*)\d{4,}/gi, text);

  // Everything else lives inside one word. Matching word by word, and
  // skipping "words" no identifier is that long (minified code, base64, a
  // long run of one character), keeps this linear: run over the whole text,
  // `\S+@\S+` backtracked quadratically and froze a turn for seconds on a
  // 60 KB file read.
  for (const word of text.split(/\s+/)) {
    if (!word || word.length > MAX_IDENTIFIER_WORD) continue;
    // File paths (forward and backslash)
    add(/(?:\/[\w.-]+)+\.\w+/g, word);
    add(/(?:\\[\w.-]+)+\.\w+/g, word);
    // URIs
    add(/https?:\/\/\S+/g, word);
    // Dates (ISO and common formats)
    add(/\d{4}-\d{2}-\d{2}/g, word);
    add(/\d{1,2}\/\d{1,2}\/\d{4}/g, word);
    // Dollar amounts
    add(/\$[\d,]+(?:\.\d{2})?/g, word);
    // Email addresses (no overlapping repeats, so no backtracking blow-up)
    add(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, word);
    // Version numbers (e.g., v1.2.3, 2.0.0)
    add(/\bv?\d+\.\d+\.\d+\b/g, word);
    // CamelCase/PascalCase identifiers (e.g., MyClass, handleClick)
    add(/\b[A-Z][a-z]+(?:[A-Z][a-z]+)+\b/g, word);
    // ALL_CAPS constants (e.g., MAX_RETRIES, API_KEY) — minimum 3 chars
    add(/\b[A-Z][A-Z_]{2,}\b/g, word);
  }

  return [...identifiers];
}

/** No path, address or name is longer; longer "words" are data, not identifiers. */
const MAX_IDENTIFIER_WORD = 300;

/**
 * D6-2: Audit compaction quality — check identifier survival in the summary.
 */
export function auditCompactionQuality(
  identifiers: string[],
  summary: string,
): { passed: boolean; score: number; missingIdentifiers: string[] } {
  if (identifiers.length === 0) {
    return { passed: true, score: 1.0, missingIdentifiers: [] };
  }

  const lowerSummary = summary.toLowerCase();
  const missing: string[] = [];
  for (const id of identifiers) {
    if (!lowerSummary.includes(id.toLowerCase())) {
      missing.push(id);
    }
  }

  const found = identifiers.length - missing.length;
  const score = found / identifiers.length;
  return { passed: score >= QUALITY_THRESHOLD, score, missingIdentifiers: missing };
}

// M81 Phase 3 Stage 2 — extractConceptsFromTranscript was a regex-based pull
// of file paths, URIs, and capitalized multi-word terms from chat transcripts.
// It auto-wrote these to MEMORY.md's `## Concepts` section, competing with
// agent-driven `memory_write` writes for the bounded curation surface. Removed
// in favor of agent-authored curation via `memory_write`.

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * The pre-turn clean-up as a pure function (maintain() reports it; assemble()
 * applies it after substituting the saved summary):
 * 1. tool results over 2000 chars keep their first 1500 and a marker;
 * 2. bare acknowledgements ("ok.", "got it") are dropped, except in the last
 *    two messages, which compaction keeps as its verbatim tail (dropping one
 *    there would misalign the saved summary's covered prefix);
 * 3. only the latest [Context summary] survives.
 */
export function maintainHistory(input: readonly IChatMessage[]): { history: IChatMessage[]; rewrites: number } {
  let history = [...input] as IChatMessage[];
  let rewrites = 0;

  for (let i = 0; i < history.length; i++) {
    const msg = history[i];
    const isToolResult = msg.role === 'tool' || msg.content.includes('```tool-result') || msg.content.includes('[tool-result]');
    if (isToolResult && msg.content.length > 2000) {
      history[i] = { ...msg, content: msg.content.slice(0, 1500) + `\n${cutNote(`truncated, ${msg.content.length} chars total; read it again if you need it`)}` };
      rewrites++;
    }
  }

  const ackPattern = /^(understood|got it|sure|ok|okay|alright|noted|yes|right)\.?$/i;
  const protectedFrom = history.length - 2;
  const beforeAcks = history.length;
  history = history.filter((msg, i) => !(i < protectedFrom && msg.role === 'assistant' && msg.content.length < 20 && ackPattern.test(msg.content.trim())));
  rewrites += beforeAcks - history.length;

  let lastSummaryIdx = -1;
  for (let i = 0; i < history.length; i++) {
    if (history[i].content.startsWith('[Context summary]')) {
      lastSummaryIdx = i;
    }
  }
  if (lastSummaryIdx > 0) {
    const beforeSummaries = history.length;
    history = history.filter((msg, i) => i >= lastSummaryIdx || !msg.content.startsWith('[Context summary]'));
    rewrites += beforeSummaries - history.length;
  }

  return { history, rewrites };
}

/**
 * M85 Slice B — cheap shape check of the first `count` history messages, used
 * to validate the boundary compaction cache. Replay/regenerate splices change
 * message content in place; a stale summary of a rewritten past would poison
 * every later turn, so any prefix change must invalidate the cache.
 */
export function historyFingerprint(history: readonly IChatMessage[], count: number): string {
  const covered = history.slice(0, count);
  let chars = 0;
  for (const m of covered) { chars += m.content.length; }
  const first = covered[0]?.content ?? '';
  const last = covered[covered.length - 1]?.content ?? '';
  return `${count}:${chars}:${first.slice(0, 24)}:${last.length}`;
}

/**
 * HARNESS.md §1.2 — the ONE serializer of history into a summarization
 * transcript. History carries the tool exchange record; the summarizer must
 * see what ran and what came back, or the Failures/State sections of the
 * continuation contract have nothing to draw on. Used by engine compact()
 * and the user-facing /compact command.
 */
export function serializeHistoryTranscript(history: readonly IChatMessage[]): string {
  return history
    .map((msg) => {
      if (msg.role === 'tool') {
        return `Tool result (${msg.toolName ?? 'unknown'}): ${msg.content}`;
      }
      let line = `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`;
      if (msg.role === 'assistant' && msg.toolCalls?.length) {
        const calls = msg.toolCalls
          .map((tc) => {
            try {
              return `${tc.function.name}(${JSON.stringify(tc.function.arguments)})`;
            } catch {
              return tc.function.name;
            }
          })
          .join(', ');
        line += `\n[called: ${calls}]`;
      }
      if (msg.role === 'user' && msg.images?.length) {
        line += ` [attached ${msg.images.length} image(s)]`;
      }
      return line;
    })
    .join('\n\n');
}

// ─── Retention helpers ────────────────────────────────────────────────────────

/** Chars per estimated token, matching estimateTokens' chars/4 rule. */
const CHARS_PER_TOKEN = 4;
/** Share of the window a summarizer transcript may take; the rest is the
 *  summarizer's own prompt and its output. */
const SUMMARIZER_TRANSCRIPT_SHARE = 0.5;
const SUMMARIZER_TRANSCRIPT_FLOOR_CHARS = 8_000;
/** What a tool result keeps once it is retained across a compaction. */
const RETAINED_TOOL_RESULT_CHARS = 1_500;
/** What a string tool argument keeps once retained across a compaction. */
const RETAINED_ARG_VALUE_CHARS = 400;

/**
 * Fit a transcript into the summarizer's share of the window. Keeps the head
 * (where an earlier [Context summary] lives) and the tail (the live state),
 * and says what was cut, so the summary never silently loses either end.
 */
export function capTranscriptForSummarizer(transcript: string, tokenBudget: number): string {
  if (!(tokenBudget > 0)) return transcript;
  const cap = Math.max(SUMMARIZER_TRANSCRIPT_FLOOR_CHARS, Math.floor(tokenBudget * SUMMARIZER_TRANSCRIPT_SHARE) * CHARS_PER_TOKEN);
  if (transcript.length <= cap) return transcript;
  const headChars = Math.floor(cap * 0.3);
  const tailChars = cap - headChars;
  const omitted = transcript.length - headChars - tailChars;
  return transcript.slice(0, headChars)
    + `\n\n[… ${omitted} chars from the middle of this transcript omitted so it fits the summarizer's window …]\n\n`
    + transcript.slice(transcript.length - tailChars);
}

/**
 * Shrink a message that compaction keeps verbatim. Long tool results keep a
 * head and a re-run marker; long string arguments (a file body, a page's
 * markdown) keep a preview. The model already acted on the full payload; what
 * it needs later is what was asked and roughly what came back.
 */
export function shrinkForRetention(msg: IChatMessage): IChatMessage {
  let out = msg;
  if (msg.role === 'tool' && msg.content.length > RETAINED_TOOL_RESULT_CHARS + 500) {
    out = {
      ...out,
      content: `${msg.content.slice(0, RETAINED_TOOL_RESULT_CHARS)}\n${cutNote(`result truncated at compaction, ${msg.content.length} chars total; re-run ${msg.toolName ?? 'the tool'} if the full output is needed`)}`,
    };
  }
  if (msg.toolCalls && msg.toolCalls.length > 0) {
    let changed = false;
    const toolCalls = msg.toolCalls.map((call) => {
      const args = call.function?.arguments as unknown;
      if (!args || typeof args !== 'object') return call;
      const next: Record<string, unknown> = {};
      let callChanged = false;
      for (const [key, value] of Object.entries(args as Record<string, unknown>)) {
        if (typeof value === 'string' && value.length > RETAINED_ARG_VALUE_CHARS) {
          next[key] = `${value.slice(0, RETAINED_ARG_VALUE_CHARS)}${cutNote(`+${value.length - RETAINED_ARG_VALUE_CHARS} chars elided at compaction`)}`;
          callChanged = true;
        } else {
          next[key] = value;
        }
      }
      if (!callChanged) return call;
      changed = true;
      return { ...call, function: { ...call.function, arguments: next as typeof call.function.arguments } };
    });
    if (changed) out = { ...out, toolCalls };
  }
  return out;
}
