import type { Event } from '../platform/events.js';
import type {
  ChatMode,
  ICancellationToken,
  IChatMessage,
  IChatRequestOptions,
  IChatRequestResponsePair,
  IChatResponseChunk,
  IChatSendRequestOptions,
  IChatSession,
  IContextPill,
  IToolDefinition,
  IToolResult,
  ToolPermissionLevel,
} from '../services/chatTypes.js';
import type { AgentApprovalResolution } from '../agent/agentTypes.js';
import type { IUnifiedAIConfigService } from '../aiSettings/unifiedConfigTypes.js';
import type { ISessionManager } from '../services/serviceTypes.js';
import type { IAgentRegistry } from './agents/openclawAgentRegistry.js';
import type { IOpenclawLinkContractDescriptor } from './openclawSystemPrompt.js';

// ── Shared runtime types (canonical source: services/chatRuntimeTypes.ts) ──
export type {
  ChatRuntimeKind,
  ChatRuntimeRunState,
  ChatRuntimeApprovalState,
  IPageSummary,
  IBlockSummary,
  IPageStructure,
  IOpenclawBootstrapDebugFile,
  IOpenclawBootstrapDebugReport,
  IOpenclawSkillCatalogReportEntry,
  IOpenclawSkillPromptEntry,
  IOpenclawToolPromptEntry,
  IOpenclawSystemPromptReport,
  IChatRuntimeToolMetadata,
  IChatRuntimeToolInvocationObserver,
  IChatRuntimeAutonomyMirror,
  IChatRuntimeMemoryCheckpoint,
  IChatSlashCommand,
  IParsedSlashCommand,
  IChatParticipantRuntime,
  IChatAgentTaskViewModel,
} from '../services/chatRuntimeTypes.js';

import type {
  ChatRuntimeKind,
  ChatRuntimeRunState,
  ChatRuntimeApprovalState,
  IPageSummary,
  IPageStructure,
  IOpenclawBootstrapDebugReport,
  IOpenclawSystemPromptReport,
  IChatRuntimeToolInvocationObserver,
  IChatRuntimeAutonomyMirror,
  IChatSlashCommand,
  IParsedSlashCommand,
  IChatAgentTaskViewModel,
} from '../services/chatRuntimeTypes.js';

// ── OpenClaw-only types ──

/**
 * M85 Slice B — one session's cached boundary compaction. Covers the first
 * `coveredCount` messages of the session's flattened history with
 * `summaryText`. `fingerprint` is a cheap shape check of the covered prefix —
 * replay/regenerate splices change history in place, and a stale summary of a
 * rewritten past silently poisons every later turn, so on mismatch the cache
 * is dropped and the boundary re-summarizes.
 */
export interface IOpenclawCompactionCacheEntry {
  readonly coveredCount: number;
  readonly summaryText: string;
  readonly fingerprint: string;
}

export type WorkflowType =
  | 'generic-grounded'
  | 'scoped-topic'
  | 'folder-summary'
  | 'document-summary'
  | 'comparative'
  | 'exhaustive-extraction'
  | 'mixed';


export interface IRetrievalPlan {
  readonly intent: 'question' | 'situation' | 'task' | 'exploration' | string;
  readonly reasoning: string;
  readonly needsRetrieval: boolean;
  readonly queries: readonly string[];
  readonly coverageMode?: 'representative' | 'exhaustive' | 'enumeration';
}

export interface IQueryScope {
  readonly level: 'workspace' | 'folder' | 'document' | 'selection' | string;
  readonly pathPrefixes?: readonly string[];
  readonly documentIds?: readonly string[];
  readonly derivedFrom: 'explicit-mention' | 'inferred' | 'contextual' | string;
  readonly confidence: number;
  readonly resolvedEntities?: readonly unknown[];
}

export interface IChatTurnRoute {
  readonly kind: 'memory-recall' | 'transcript-recall' | 'grounded' | string;
  readonly reason: string;
  readonly directAnswer?: string;
  readonly coverageMode?: 'representative' | 'exhaustive' | 'enumeration';
  readonly workflowType?: WorkflowType | string;
}

export interface IChatContextPlan {
  readonly route: IChatTurnRoute['kind'];
  readonly intent: IRetrievalPlan['intent'];
  readonly useRetrieval: boolean;
  readonly useMemoryRecall: boolean;
  readonly useTranscriptRecall: boolean;
  readonly useConceptRecall: boolean;
  readonly useCurrentPage: boolean;
  readonly citationMode: 'required' | 'disabled';
  readonly reasoning: string;
  readonly retrievalPlan: IRetrievalPlan;
}

export interface IChatRuntimeTrace {
  readonly route: IChatTurnRoute;
  readonly contextPlan: IChatContextPlan;
  readonly queryScope?: IQueryScope;
  readonly routeAuthority?: unknown;
  readonly sessionId?: string;
  readonly hasActiveSlashCommand: boolean;
  readonly isRagReady: boolean;
  readonly runtime?: ChatRuntimeKind;
  readonly runId?: string;
  readonly phase?: 'interpretation' | 'context' | 'execution';
  readonly checkpoint?: string;
  readonly runState?: ChatRuntimeRunState;
  readonly toolName?: string;
  readonly approvalState?: ChatRuntimeApprovalState;
  readonly note?: string;
}




export interface IOpenclawCommandRegistryFacade {
  readonly parseSlashCommand: (text: string) => IParsedSlashCommand;
  readonly applyCommandTemplate: (command: IChatSlashCommand, input: string, contextContent: string) => string | undefined;
  readonly registerCommand?: (command: IChatSlashCommand) => { dispose(): void };
  readonly getRegisteredCommands?: () => readonly IChatSlashCommand[];
}

export interface IOpenclawRuntimeLifecycle {
  queueMemoryWriteBack(
    deps: {
      storeSessionMemory?: (sessionId: string, summary: string, messageCount: number) => Promise<void>;
      isSessionEligibleForSummary?: (messageCount: number) => boolean;
      getSessionMemoryMessageCount?: (sessionId: string) => Promise<number | null>;
      sendSummarizationRequest?: (messages: readonly IChatMessage[], signal?: AbortSignal, options?: { readonly engine?: import('../services/modelEngineBroker.js').IEngineCallTag; readonly think?: boolean }) => AsyncIterable<IChatResponseChunk>;
      buildFallbackSessionSummary: (history: readonly { request: { text: string } }[], currentRequestText: string) => string;
    },
    options: {
      memoryEnabled: boolean;
      requestText: string;
      sessionId: string;
      history: readonly IChatRequestResponsePair[];
    },
  ): void;
  recordCompleted(note?: string): void;
  recordAborted(note?: string): void;
  recordFailed(note?: string): void;
}

export interface IUserCommandFileSystem {
  listCommandFiles(): Promise<string[]>;
  readCommandFile(relativePath: string): Promise<string>;
}

export interface ISkillCatalogEntry {
  readonly name: string;
  readonly description: string;
  readonly kind: string;
  readonly tags: readonly string[];
  readonly location?: string;
  readonly disableModelInvocation?: boolean;
  readonly userInvocable?: boolean;
  readonly permissionLevel?: ToolPermissionLevel;
  readonly parameters?: readonly {
    readonly name: string;
    readonly type: string;
    readonly description: string;
    readonly required: boolean;
  }[];
  readonly body?: string;
  /**
   * workspace-relative paths of bundled scripts/references/
   * assets discovered under the skill folder. Optional for backward
   * compatibility.
   */
  readonly bundledFiles?: readonly string[];
}

/**
 * narrow accessor for the workspace memory service exposed to
 * `/init`. Only the methods needed for the legacy-concept archive migration
 * and the lessons-consolidation pass are surfaced here; this keeps the
 * init command decoupled from the full `IWorkspaceMemoryService` interface
 * (which lives in `services/serviceTypes.ts`) and avoids importing chat
 * package types from the openclaw layer.
 *
 * Wired by `chat/main.ts` from the same `WorkspaceMemoryService` instance
 * that backs `memory_write`. Optional — when undefined (workspace closed,
 * tests), `/init` skips the new Phase 8 steps and runs the existing
 * AGENTS.md generation only.
 */
export interface IInitWorkspaceMemoryAccessor {
  /** Idempotent migration: archive pre-M81 regex-extracted `## Concepts`. */
  archiveLegacyConceptSection(): Promise<{ archived: boolean; movedChars: number }>;
  /** Slugs of lesson files currently on disk. Used to gate the consolidation pass. */
  listLessons(): Promise<readonly string[]>;
  /** Write a new lesson body to `.parallx/memory/lessons/<slug>.md`. */
  writeLessonFile(slug: string, content: string): Promise<void>;
  /** Append (or replace) an index line in MEMORY.md for a slug + description. */
  addMemoryIndexEntry(slug: string, description: string): Promise<void>;
}

export interface IDefaultParticipantServices {
  sendChatRequest(messages: readonly IChatMessage[], options?: IChatRequestOptions, signal?: AbortSignal): AsyncIterable<IChatResponseChunk>;
  getActiveModel(): string | undefined;
  getWorkspaceName(): string;
  getPageCount(): Promise<number>;
  getCurrentPageTitle(): string | undefined;
  getToolDefinitions(): readonly IToolDefinition[];
  getReadOnlyToolDefinitions(): readonly IToolDefinition[];
  /**
   * Narrow a tool catalog according to caller autonomy. Used by participants to
   * suppress tools the caller (e.g. heartbeat under restrictive autonomy) cannot
   * actually run, so the model never sees them and never wastes a round-trip.
   * Returns the input list unchanged when the session is not subject to a
   * restrictive caller policy.
   */
  filterToolsForSession?<T extends IToolDefinition>(tools: readonly T[], sessionId: string | undefined): readonly T[];
  invokeToolWithRuntimeControl?(
    name: string,
    args: Record<string, unknown>,
    token: ICancellationToken,
    observer?: IChatRuntimeToolInvocationObserver,
    sessionId?: string,
    callOptions?: { readonly resultCharBudget?: number; readonly acceptsImages?: boolean },
  ): Promise<IToolResult>;
  maxIterations?: number;
  networkTimeout?: number;
  getModelContextLength?(): number;
  /** The context size the active model is loaded at on its engine, or 0 (the broker's loaded shape). */
  getLoadedContextLength?(): number;
  /** A run's own context window, when it names one (a routine's "Context"). Background runs size their prompt to it. */
  getSessionContextWindow?(sessionId: string): number | undefined;
  sendSummarizationRequest?(messages: readonly IChatMessage[], signal?: AbortSignal, options?: { readonly numCtx?: number; readonly engine?: IChatRequestOptions['engine']; readonly think?: boolean }): AsyncIterable<IChatResponseChunk>;
  getFileCount?(): Promise<number>;
  isRAGAvailable?(): boolean;
  isIndexing?(): boolean;
  readFileContent?(fullPath: string): Promise<string>;
  getCurrentPageContent?(): Promise<{ title: string; pageId: string; textContent: string } | undefined>;
  retrieveContext?(query: string, pathPrefixes?: string[]): Promise<{ text: string; sources: Array<{ uri: string; label: string; index: number }> } | undefined>;
  recallMemories?(query: string, sessionId?: string): Promise<string | undefined>;
  recallTranscripts?(query: string): Promise<string | undefined>;
  storeSessionMemory?(sessionId: string, summary: string, messageCount: number): Promise<void>;
  /**
   * M85 Slice B — session-keyed compaction cache. The context engine is
   * per-turn, so without this the boundary compaction would re-summarize the
   * same history EVERY turn once it exceeds budget. The cache lives in the
   * long-lived services layer (in-memory; app restart costs at most one
   * re-summarization per session).
   */
  readCompactionCache?(sessionId: string): IOpenclawCompactionCacheEntry | undefined;
  writeCompactionCache?(sessionId: string, entry: IOpenclawCompactionCacheEntry | undefined): void;
  /**
   * HARNESS.md §3.4 — when true (default), the standing-context block rides
   * AFTER history, just before the user message: stable cache prefix,
   * retrieved content closest to the question. Wired from
   * `retrieval.standingContextLate` in AI settings.
   */
  getStandingContextLate?(): boolean;
  /**
   * HARNESS.md §3.5 — one-line-per-event narrative of workspace activity
   * since the given timestamp, EXCLUDING the assistant's own actions (the
   * preserved transcript already carries those). Backed by the activity
   * journal's renderRecent.
   */
  renderActivitySince?(sinceMs: number): string | undefined;
  isSessionEligibleForSummary?(messageCount: number): boolean;

  hasSessionMemory?(sessionId: string): Promise<boolean>;
  getSessionMemoryMessageCount?(sessionId: string): Promise<number | null>;
  getPreferencesForPrompt?(): Promise<string | undefined>;
  /** the session's durable plan, formatted for prompt injection.
   *  Read fresh on every context assembly (mid-turn plan_update included). */
  getSessionPlanText?(sessionId: string): string | undefined;
  /** The session's plan itself, for the turn's plan check-ins (openclawPlanCheckIn). */
  getSessionPlan?(sessionId: string): { readonly goal: string; readonly steps: readonly { readonly text: string; readonly status: string }[] } | undefined;
  /** MIND continuity for INTERACTIVE turns — the agent's durable beliefs,
   *  previously visible only to heartbeat reviews. Returns undefined for
   *  autonomous (origin-tagged) sessions: heartbeat turns carry beliefs in
   *  their seed already (never inject twice); cron/subagent/dashboard turns
   *  deliberately run without continuity (scoped task runs). */
  getMindContinuity?(sessionId: string): string | undefined;
  getPromptOverlay?(activeFilePath?: string): Promise<string | undefined>;
  listFilesRelative?(relativePath: string): Promise<{ name: string; type: 'file' | 'directory' }[]>;
  readFileRelative?(relativePath: string): Promise<string | null>;
  writeFileRelative?(relativePath: string, content: string): Promise<void>;
  existsRelative?(relativePath: string): Promise<boolean>;
  invalidatePromptFiles?(): void;
  /**
   * workspace memory accessor used by `/init` for the legacy
   * concept archive migration and the lessons-consolidation pass. Wired by
   * `chat/main.ts` from the same WorkspaceMemoryService instance that backs
   * the `memory_write` tool. Undefined when no workspace is open or in tests
   * that don't exercise memory.
   */
  workspaceMemory?: IInitWorkspaceMemoryAccessor;
  reportContextPills?(pills: IContextPill[]): void;
  reportRetrievalDebug?(debug: {
    hasActiveSlashCommand: boolean;
    isRagReady: boolean;
    needsRetrieval: boolean;
    attempted: boolean;
    returnedSources?: number;
  }): void;
  reportResponseDebug?(debug: {
    phase: string;
    markdownLength: number;
    yielded: boolean;
    cancelled: boolean;
    retrievedContextLength: number;
    note?: string;
  }): void;
  reportRuntimeTrace?(trace: IChatRuntimeTrace): void;
  reportBootstrapDebug?(debug: IOpenclawBootstrapDebugReport): void;
  reportSystemPromptReport?(report: IOpenclawSystemPromptReport): void;
  reportBudget?(slots: ReadonlyArray<{ label: string; used: number; allocated: number; color: string }>): void;
  listFolderFiles?(folderPath: string): Promise<Array<{ relativePath: string; content: string }>>;
  getTerminalOutput?(): Promise<string | undefined>;
  userCommandFileSystem?: IUserCommandFileSystem;
  compactSession?(sessionId: string, summaryText: string): void;
  getExcludedContextIds?(): ReadonlySet<string>;
  getWorkspaceDigest?(): Promise<string | undefined>;
  /**
   * mind-map diagnostics for the /context report (edge
   * counts by kind, concept node counts, last refresh). Returning
   * undefined skips the section cleanly.
   */
  getMindMapDiagnostics?(): Promise<{
    readonly edgeCountsByKind: ReadonlyArray<{ kind: string; count: number }>;
    readonly totalEdges: number;
    readonly conceptCount: number;
    readonly conceptDeletedCount: number;
    readonly conceptRenamedCount: number;
    readonly sourcesWithDistinctiveTerms: number;
    readonly lastRefreshAt: string | null;
    readonly lastRefreshStatus: string | null;
  } | undefined>;
  /**
   * Snapshot of registered `parallx://` link contracts for prompt
   * auto-injection. Returning `undefined` (or an empty array) suppresses
   * the `## Linking` section. Implementations should call
   * `LinkResolverService.allContracts()` and flatten to descriptor shape.
   */
  getLinkContractDescriptors?(): readonly IOpenclawLinkContractDescriptor[] | undefined;
  getLastSystemPromptReport?(): IOpenclawSystemPromptReport | undefined;
  sessionManager?: ISessionManager;
  unifiedConfigService?: IUnifiedAIConfigService;
  /**
   * W1 — Self-continuation: queue a followup turn for this session
   * via the chat service's pending-request queue. Maps to
   * chatService.queueRequest(sessionId, message, ChatRequestQueueKind.Queued).
   * When undefined (e.g. isolated unit tests), followup evaluation runs but
   * no followup turn is dispatched.
   *
   * Upstream: scheduleFollowupDrain (queue/drain.ts:67) +
   * enqueueFollowupRun (queue/enqueue.ts:44).
   */
  queueFollowupRequest?(sessionId: string, message: string): void;
  /**
   * read an autonomy feature flag. Used at the participant
   * post-turn hook to gate followup evaluation. When undefined, callers
   * default to "on" (legacy behavior).
   */
  isAutonomyFlagEnabled?(flagId: string): boolean;
  /**
   * emit a structured autonomy event record. Used at the
   * post-turn hook to record followup outcomes (completed / cancelled /
   * gated). When undefined, the runtime is observability-blind and
   * proceeds without logging.
   */
  emitAutonomyEvent?(input: import('../services/autonomyEventLog.js').IAutonomyEventInput): void;
  createAutonomyMirror?(input: { sessionId: string; requestText: string; mode: ChatMode; runtime: 'claw' | 'openclaw' }): Promise<IChatRuntimeAutonomyMirror | undefined>;
  getSkillCatalog?(): ISkillCatalogEntry[];
  getToolPermissions?(): Record<string, ToolPermissionLevel>;
  /** Get IDs of all available models (for model fallback). */
  getAvailableModelIds?(): Promise<readonly string[]>;
  /** Build a sendChatRequest function targeting a specific model (for model fallback). */
  sendChatRequestForModel?(modelId: string): (
    messages: readonly IChatMessage[],
    options?: IChatRequestOptions,
    signal?: AbortSignal,
  ) => AsyncIterable<IChatResponseChunk>;
  /** D8: Agent registry for per-agent configuration. */
  agentRegistry?: IAgentRegistry;
  /** D2: List available models from provider (for /models command). */
  listModels?(): Promise<readonly { id: string; name: string; parameterSize?: string; quantization?: string; contextLength?: number }[]>;
  /** D2: Check provider connection status (for /status, /doctor commands). */
  checkProviderStatus?(): Promise<{ available: boolean; version?: string; error?: string }>;
  /** D2: Session-scoped flags for /think, /verbose toggles. */
  getSessionFlag?(key: string): boolean;
  /** D2: Set a session-scoped flag. */
  setSessionFlag?(key: string, value: boolean): void;
  /** D2: Execute a UI command by ID (for /new → chat.newSession bridge). */
  executeCommand?(commandId: string, ...args: unknown[]): void;
  /** D3: Diagnostics service for /doctor delegation. */
  diagnosticsService?: import('../services/serviceTypes.js').IDiagnosticsService;
  /** D7: Observability service for turn metric recording. */
  observabilityService?: import('../services/serviceTypes.js').IObservabilityService;
  /** D4: Runtime hook registry for tool and message observers. */
  runtimeHookRegistry?: import('../services/serviceTypes.js').IRuntimeHookRegistry;
  /** D5: Get active model capabilities (cached from Ollama probe). */
  getActiveModelCapabilities?(): readonly import('../services/chatTypes.js').ModelCapability[];
  /** Resolve the active model's capabilities first when they are not known yet (see ILanguageModelsService). */
  ensureActiveModelInfo?(): Promise<void>;
}

export interface IWorkspaceParticipantServices {
  sendChatRequest(messages: readonly IChatMessage[], options?: IChatRequestOptions, signal?: AbortSignal): AsyncIterable<IChatResponseChunk>;
  getActiveModel(): string | undefined;
  listPages(): Promise<readonly IPageSummary[]>;
  searchPages(query: string): Promise<readonly IPageSummary[]>;
  getPageContent(pageId: string): Promise<string | null>;
  getPageTitle(pageId: string): Promise<string | null>;
  getWorkspaceName(): string;
  getReadOnlyToolDefinitions?(): readonly IToolDefinition[];
  /** Narrow a tool catalog according to caller autonomy (see IDefaultParticipantServices). */
  filterToolsForSession?<T extends IToolDefinition>(tools: readonly T[], sessionId: string | undefined): readonly T[];
  invokeToolWithRuntimeControl?(
    name: string,
    args: Record<string, unknown>,
    token: ICancellationToken,
    observer?: IChatRuntimeToolInvocationObserver,
    sessionId?: string,
    callOptions?: { readonly resultCharBudget?: number; readonly acceptsImages?: boolean },
  ): Promise<IToolResult>;
  listFiles?(relativePath: string): Promise<readonly { name: string; type: 'file' | 'directory'; size: number }[]>;
  readFileContent?(relativePath: string): Promise<string>;
  reportParticipantDebug?(debug: {
    surface: 'workspace' | 'canvas';
    usedSharedTurnState: boolean;
    attachmentCount: number;
    fileAttachmentCount: number;
    imageAttachmentCount: number;
    queryScopeLevel?: string;
  }): void;
  reportRetrievalDebug?(debug: {
    hasActiveSlashCommand: boolean;
    isRagReady: boolean;
    needsRetrieval: boolean;
    attempted: boolean;
    returnedSources?: number;
  }): void;
  reportRuntimeTrace?(trace: IChatRuntimeTrace): void;
  reportBootstrapDebug?(debug: IOpenclawBootstrapDebugReport): void;
  unifiedConfigService?: IUnifiedAIConfigService;
  /** D8: Agent registry for per-agent configuration. */
  agentRegistry?: IAgentRegistry;
  /** D7: Observability service for turn metric recording. */
  observabilityService?: import('../services/serviceTypes.js').IObservabilityService;
  /** D4: Runtime hook registry for tool and message observers. */
  runtimeHookRegistry?: import('../services/serviceTypes.js').IRuntimeHookRegistry;
}

export interface ICanvasParticipantServices {
  sendChatRequest(messages: readonly IChatMessage[], options?: IChatRequestOptions, signal?: AbortSignal): AsyncIterable<IChatResponseChunk>;
  getActiveModel(): string | undefined;
  getCurrentPageId(): string | undefined;
  getCurrentPageTitle(): string | undefined;
  getPageStructure(pageId: string): Promise<IPageStructure | null>;
  getWorkspaceName(): string;
  getReadOnlyToolDefinitions?(): readonly IToolDefinition[];
  /** Narrow a tool catalog according to caller autonomy (see IDefaultParticipantServices). */
  filterToolsForSession?<T extends IToolDefinition>(tools: readonly T[], sessionId: string | undefined): readonly T[];
  invokeToolWithRuntimeControl?(
    name: string,
    args: Record<string, unknown>,
    token: ICancellationToken,
    observer?: IChatRuntimeToolInvocationObserver,
    sessionId?: string,
    callOptions?: { readonly resultCharBudget?: number; readonly acceptsImages?: boolean },
  ): Promise<IToolResult>;
  readFileContent?(relativePath: string): Promise<string>;
  reportParticipantDebug?(debug: {
    surface: 'workspace' | 'canvas';
    usedSharedTurnState: boolean;
    attachmentCount: number;
    fileAttachmentCount: number;
    imageAttachmentCount: number;
    queryScopeLevel?: string;
  }): void;
  reportRetrievalDebug?(debug: {
    hasActiveSlashCommand: boolean;
    isRagReady: boolean;
    needsRetrieval: boolean;
    attempted: boolean;
    returnedSources?: number;
  }): void;
  reportRuntimeTrace?(trace: IChatRuntimeTrace): void;
  reportBootstrapDebug?(debug: IOpenclawBootstrapDebugReport): void;
  unifiedConfigService?: IUnifiedAIConfigService;
  /** D8: Agent registry for per-agent configuration. */
  agentRegistry?: IAgentRegistry;
  /** D7: Observability service for turn metric recording. */
  observabilityService?: import('../services/serviceTypes.js').IObservabilityService;
  /** D4: Runtime hook registry for tool and message observers. */
  runtimeHookRegistry?: import('../services/serviceTypes.js').IRuntimeHookRegistry;
}


export interface IChatWidgetServices {
  readonly sendRequest: (sessionId: string, message: string, options?: IChatSendRequestOptions) => Promise<void>;
  readonly cancelRequest: (sessionId: string) => void;
  readonly createSession: () => IChatSession;
  readonly onDidChangeSession: Event<string>;
  readonly getProviderStatus: () => { available: boolean };
  readonly onDidChangeProviderStatus: Event<void>;
  readonly getAgentTasks?: () => readonly IChatAgentTaskViewModel[];
  readonly resolveAgentApproval?: (taskId: string, requestId: string, resolution: AgentApprovalResolution) => Promise<void>;
}