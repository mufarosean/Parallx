// chatTypes.ts — Chat & Language Model type definitions and service interfaces
//
// Single file containing all shared types for the AI chat system (M9).
// Pure data types — no runtime dependencies beyond platform primitives.
//
// Layout:
//   1. Provider & Message Types       (Task 0.1)
//   2. Session & Content Part Types   (Task 0.2)
//   3. Participant & Tool Types       (Task 0.3)
//   4. Service Interfaces & DI IDs    (Task 0.4)
//
// VS Code references:
//   src/vs/workbench/contrib/chat/common/languageModels.ts
//   src/vs/workbench/contrib/chat/common/model/chatModel.ts
//   src/vs/workbench/contrib/chat/common/chatAgents.ts
//   src/vs/workbench/contrib/chat/common/chatModes.ts
//   src/vs/workbench/contrib/chat/common/chatService/chatService.ts
//   src/vs/workbench/contrib/chat/common/tools/languageModelToolsService.ts

import { createServiceIdentifier } from '../platform/types.js'; import type { ISpokenTurn } from './spokenTurn.js'; import type { DescribeToolCall } from './toolCallWords.js';
import type { IDisposable } from '../platform/lifecycle.js';
import type { Event } from '../platform/events.js';
import type { URI } from '../platform/uri.js';
import type { IStorage } from '../platform/storage.js';
import type { IChatResponseTiming, IModelCallTiming } from './chatResponseTiming.js';

// ═══════════════════════════════════════════════════════════════════════════════
// 1. Provider & Message Types (Task 0.1)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Metadata describing a single language model available from a provider.
 *
 * Maps to Ollama's `/api/tags` response entries + `/api/show` enrichment.
 * VS Code reference: ILanguageModelChatMetadata
 */
export interface ILanguageModelInfo {
  /** Unique model identifier (e.g. 'llama3.2:latest'). */
  readonly id: string;
  /** Human-readable display name (e.g. 'Llama 3.2'). */
  readonly displayName: string;
  /** Model family (e.g. 'llama', 'gemma', 'qwen'). */
  readonly family: string;
  /** Model parameter size string (e.g. '3.2B', '8.0B'). */
  readonly parameterSize: string;
  /** Quantization level (e.g. 'Q4_K_M', 'Q4_0'). */
  readonly quantization: string;
  /** Context window length in tokens, and the size it runs at when nobody picks one (Ollama). */
  readonly contextLength: number; readonly defaultContext?: number;
  /** Capabilities this model supports. */
  readonly capabilities: readonly ModelCapability[];
}

/**
 * Model capabilities — derived from Ollama's model info.
 */
export type ModelCapability = 'completion' | 'tools' | 'thinking' | 'vision';

/**
 * Provider connection/availability status.
 *
 * Returned by `ILanguageModelProvider.checkAvailability()`.
 */
export interface IProviderStatus {
  /** Whether the provider backend is reachable. */
  readonly available: boolean;
  /** Backend version string when available (e.g. '0.5.4'). */
  readonly version?: string;
  /** Error description when unavailable. */
  readonly error?: string;
}

/**
 * A single message in a chat conversation.
 *
 * Matches Ollama's message format (4 roles: system, user, assistant, tool).
 * VS Code reference: ILanguageModelChatMessage
 */
export interface IChatMessage {
  /** Message role — matches Ollama's 4 roles. */
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  /** Message text content. */
  readonly content: string;
  /** Inline image attachments for multimodal user turns. */
  readonly images?: readonly IChatImageAttachment[];
  /** Tool calls requested by assistant (present when role === 'assistant'). */
  readonly toolCalls?: readonly IToolCall[];
  /** Tool name for tool results (present when role === 'tool'). */
  readonly toolName?: string;
  /** Thinking/reasoning content for thinking models (e.g. DeepSeek-R1). */
  readonly thinking?: string;
}

/**
 * Options for a chat completion request.
 *
 * Maps to Ollama's request body options.
 */
export interface IChatRequestOptions {
  /** Sampling temperature (0.0 = deterministic, higher = more creative). */
  readonly temperature?: number;
  /** Top-p (nucleus) sampling threshold. */
  readonly topP?: number;
  /** Maximum tokens to generate. */
  readonly maxTokens?: number;
  /** Tool definitions the model can invoke. */
  readonly tools?: readonly IToolDefinition[];
  /** Response format constraint (e.g. 'json' for structured output). */
  readonly format?: string | object;
  /** Random seed for reproducibility. */
  readonly seed?: number;
  /** Enable thinking/reasoning mode for supported models. */
  readonly think?: boolean;
  /**
   * Context window size (num_ctx) to send to the provider for this request.
   * When set, overrides the provider-level default for this single request.
   * Upstream: wrapOllamaCompatNumCtx injects num_ctx matching the token budget.
   */
  readonly numCtx?: number;
  /**
   * Who is asking, for the model engine broker (docs/AGENT_RUNTIME_DESIGN.md):
   * the run this call belongs to and, optionally, its priority class. Not
   * sent to the provider. Untagged calls count as interactive.
   */
  readonly engine?: import('./modelEngineBroker.js').IEngineCallTag;
}

/**
 * A single streaming response chunk from the language model.
 *
 * Maps 1:1 to Ollama's streaming JSON objects from POST /api/chat. The final
 * chunk carries the engine's token counts and durations (IModelCallTiming).
 */
export interface IChatResponseChunk extends IModelCallTiming {
  /** Incremental text content. */
  readonly content: string;
  /** Incremental thinking/reasoning content. */
  readonly thinking?: string;
  /** Tool calls in this chunk (when model requests tool invocation). */
  readonly toolCalls?: readonly IToolCall[];
  /** Whether this is the final chunk. */
  readonly done: boolean;
  /**
   * Why generation stopped (final chunk): 'stop' (finished, or a stop
   * sequence), 'length' (ran out of room: the token limit or the context
   * window). A reply that ends with 'length' was cut off.
   */
  readonly doneReason?: string;
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. Session & Content Part Types (Task 0.2)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Chat mode determines per-request capabilities.
 *
 * VS Code reference: ChatModeKind enum (constants.ts)
 */
export enum ChatMode {
  /** Edit mode — canvas page/block editing with accept/reject. */
  Edit = 'edit',
  /** Agent mode — autonomous with tool invocation and confirmation gates. */
  Agent = 'agent',
}

/**
 * A chat session — one conversation thread.
 *
 * VS Code reference: IChatModel (model/chatModel.ts)
 */
/** One step of a session's active plan. */
export interface IChatSessionPlanStep {
  readonly text: string;
  readonly status: 'pending' | 'active' | 'done';
}

/**
 * The agent's durable working plan for a session (M85 — the planning organ).
 *
 * Written by the `plan_update` tool, persisted with the session, re-injected
 * into EVERY context assembly as its own section OUTSIDE conversation history
 * — so it survives compaction and history trimming by construction. Hard caps
 * (enforced by the tool) keep it a mission statement, not a scratchpad.
 */
export interface IChatSessionPlan {
  /** One-line mission statement. */
  readonly goal: string;
  readonly steps: readonly IChatSessionPlanStep[];
  /** Current-state note: what's in flight, what's next. */
  readonly note?: string;
  readonly updatedAt: number;
  /**
   * Session message count at the last plan_update. The context engine
   * compares it against the live count to detect a DRIFTING plan — models
   * (especially small local ones) reliably forget bookkeeping tool calls, so
   * a staleness nudge is appended to the Active Plan section when the plan
   * hasn't been touched for several messages.
   */
  readonly atMessageCount?: number;
}

export interface IChatSession {
  /** Unique session identifier (UUID). */
  readonly id: string;
  /** Session URI: parallx-chat-session:///<uuid>. */
  readonly sessionResource: URI;
  /** Timestamp when the session was created. */
  readonly createdAt: number;
  /** Session title (auto-generated from first user message). */
  title: string;
  /** Current chat mode for this session. */
  mode: ChatMode;
  /** Active model ID for this session. */
  modelId: string;
  /**
   * Autonomous-run origin ('heartbeat' | 'cron' | 'dashboard' | 'subagent' |
   * …), set on ephemeral sessions at creation. Undefined = an interactive
   * user session. Consumers: the activity journal's actor attribution (an
   * origin-tagged turn is the ASSISTANT acting, not the user) and M91
   * archive filtering. This field was read in several places but never SET
   * anywhere before 2026-07-28 — every background turn misattributed.
   */
  origin?: string;
  /**
   * Per-session context window override in tokens.
   *
   * When > 0, this value is sent to Ollama as `num_ctx` and used as the
   * orchestration token budget. When 0 / undefined, the model's reported
   * context length is used instead.
   *
   * Lets the user pair a heavy model with a smaller window so the KV cache
   * fits in VRAM (avoiding CPU offload).
   */
  contextWindowOverride?: number;
  /** Ordered list of request/response pairs. */
  readonly messages: IChatRequestResponsePair[];
  /**
   * Deferred hydration marker. True when the session was restored from
   * SQLite as metadata only (startup fast path) — `messages` is an empty
   * placeholder and the DATABASE is the truth until
   * `IChatService.ensureSessionHydrated` loads it. While set, persistence
   * writes the session row only and never rewrites chat_messages.
   */
  messagesPendingLoad?: boolean;
  /**
   * First user message snippet (≤200 chars) captured at metadata-only
   * restore, so list UIs (sidebar titles/filter) work before hydration.
   */
  previewText?: string;
  /** Whether a request is currently being processed. */
  requestInProgress: boolean;
  /** Pending messages queued while a request is in progress. */
  readonly pendingRequests: IChatPendingRequest[];
  /** the agent's durable working plan (undefined until first plan_update). */
  plan?: IChatSessionPlan;
}

// ── Queued / Pending Requests ──

/**
 * A message queued while the AI is still responding.
 *
 * VS Code reference: IChatPendingRequest (model/chatModel.ts)
 */
export interface IChatPendingRequest {
  /** Unique identifier for this pending request. */
  readonly id: string;
  /** The user's message text. */
  readonly text: string;
  /** Queue behavior: wait or steer. */
  readonly kind: ChatRequestQueueKind;
  /** Original request options that must survive queueing. */
  readonly options?: IChatSendRequestOptions;
  /** Timestamp when the message was queued. */
  readonly timestamp: number;
}

/**
 * How a queued message interacts with the active request.
 *
 * VS Code reference: ChatRequestQueueKind (chatService.ts)
 */
export const enum ChatRequestQueueKind {
  /** Wait until the active request finishes, then send. */
  Queued = 0,
  /** Signal the active request to yield, then send immediately. */
  Steering = 1,
}

/**
 * A paired user request and assistant response.
 *
 * VS Code reference: IChatRequestModel + IChatResponseModel pair
 */
export interface IChatRequestResponsePair {
  readonly request: IChatUserMessage;
  readonly response: IChatAssistantResponse;
}

/**
 * A user's chat message.
 */
export interface IChatUserMessage {
  /** Raw input text. */
  readonly text: string;
  /** Unique request ID for this turn. */
  readonly requestId: string;
  /** Resolved participant ID (from @mention or default). */
  readonly participantId?: string;
  /** Slash command (e.g. '/search'). */
  readonly command?: string;
  /** Variable references (e.g. #currentPage). */
  readonly variables?: readonly IChatVariable[];
  /** Files attached as explicit context by the user. */
  readonly attachments?: readonly IChatAttachment[];
  /** Retry attempt count (0 = first attempt). */
  readonly attempt: number;
  /** Original request ID when this message is a replay/regenerate. */
  readonly replayOfRequestId?: string;
  /** Timestamp when the message was sent. */
  readonly timestamp: number;
  readonly offRecord?: boolean; // Do Not Remember This: the exchange stays in the chat, out of memory
}

/**
 * A variable reference extracted from user input.
 */
export interface IChatVariable {
  /** Variable name (e.g. 'currentPage', 'selection'). */
  readonly name: string;
  /** Resolved value (populated at request time by participant handler). */
  value?: string;
}

// ── Chat Attachments ──

export interface IChatAttachmentBase {
  /** Unique identifier (typically a file path or URI string). */
  readonly id: string;
  /** Display name (e.g. 'chatWidget.ts'). */
  readonly name: string;
  /** Full path or URI for content retrieval. */
  readonly fullPath: string;
  /** Whether this is an implicit suggestion (from open editor) vs explicitly added. */
  readonly isImplicit: boolean;
}

/**
 * A file attached as explicit context by the user (via "Add Context" button).
 *
 * VS Code reference: IChatRequestVariableEntry (chatModel.ts)
 */
export interface IChatFileAttachment extends IChatAttachmentBase {
  readonly kind: 'file';
  /**
   * Pre-resolved text content, populated at send time before reaching the participant.
   * When present, the participant uses this directly (no I/O needed).
   * When absent, falls back to reading from disk (legacy path).
   */
  readonly resolvedContent?: string;
}

/** A pasted or uploaded image attachment for multimodal chat turns. */
export interface IChatImageAttachment extends IChatAttachmentBase {
  readonly kind: 'image';
  /** MIME type used to reconstruct a preview and send to Ollama. */
  readonly mimeType: string;
  /** Base64-encoded image payload without a data URI prefix. */
  readonly data: string;
  /** Source hint shown in the UI (for example, clipboard). */
  readonly origin?: 'clipboard' | 'file';
}

/** A text selection attached as context to a chat message. */
export interface IChatSelectionAttachment extends IChatAttachmentBase {
  readonly kind: 'selection';
  /** The selected text content. */
  readonly selectedText: string;
  /** Source surface identifier (e.g. 'pdf', 'text', 'markdown', 'canvas'). */
  readonly surface: string;
  /** 1-based start line (text/markdown editors). */
  readonly startLine?: number;
  /** 1-based end line (text/markdown editors). */
  readonly endLine?: number;
  /** PDF page number (1-based). */
  readonly pageNumber?: number;
}

/**
 * A LIVE reference to a single canvas block. Unlike a selection attachment
 * (which freezes the text at click time), this stores only the block's identity
 * — the current content is resolved at SEND time, so the model always sees the
 * latest version and can edit the block in place via `canvas_edit_block`.
 */
export interface IChatCanvasBlockAttachment extends IChatAttachmentBase {
  readonly kind: 'canvas-block';
  /** UUID of the page the block lives on. */
  readonly pageId: string;
  /** Stable block id (Tiptap UniqueID attr) within the page doc. */
  readonly blockId: string;
  /** Page title, for the chip label and the resolved context heading. */
  readonly pageTitle?: string;
  /** Block node type (paragraph, heading, …) for the chip glyph/label. */
  readonly blockType?: string;
  /** Current block markdown, resolved live at send time (absent until then). */
  readonly resolvedContent?: string;
}

export type IChatAttachment = IChatFileAttachment | IChatImageAttachment | IChatSelectionAttachment | IChatCanvasBlockAttachment;

export function isChatImageAttachment(attachment: IChatAttachment): attachment is IChatImageAttachment {
  return attachment.kind === 'image';
}

export function isChatFileAttachment(attachment: IChatAttachment): attachment is IChatFileAttachment {
  return attachment.kind === 'file';
}

export function isChatSelectionAttachment(attachment: IChatAttachment): attachment is IChatSelectionAttachment {
  return attachment.kind === 'selection';
}

export function isChatCanvasBlockAttachment(attachment: IChatAttachment): attachment is IChatCanvasBlockAttachment {
  return attachment.kind === 'canvas-block';
}

/**
 * The assistant's response to a user message.
 */
export interface IChatAssistantResponse {
  /** Ordered content parts composing the response. */
  readonly parts: IChatContentPart[];
  /** Whether the response is complete (no more streaming). */
  isComplete: boolean;
  /** Model that generated this response. */
  readonly modelId: string;
  /** Timestamp when the response started. */
  readonly timestamp: number;
  /** Follow-up suggestion chips (populated after response completes). */
  followups?: readonly IChatFollowup[];
  /** Actual prompt tokens reported by Ollama (set after response completes). */
  promptTokens?: number;
  /** Actual completion tokens reported by Ollama (set after response completes). */
  completionTokens?: number;
  /** When its first word came, when it was finished, and what the engine reported of its speed. */
  timing?: IChatResponseTiming;
}

// ── Context Pills ──

/**
 * A context pill — represents a single context source visible to the LLM.
 * Displayed as visual chips above the chat input for transparency.
 */
export interface IContextPill {
  /** Unique ID (file path, page URI, or synthetic like 'system'). */
  readonly id: string;
  /** Display label (filename or source description). */
  readonly label: string;
  /** Context source type. */
  readonly type: 'attachment' | 'rag' | 'system' | 'rule' | 'memory' | 'transcript' | 'concept';
  /** Estimated token count for this source. */
  readonly tokens: number;
  /** Whether the user can remove this pill (false for system). */
  readonly removable: boolean;
  /** Citation index from the retrieval pipeline (1-based). RAG pills only. */
  readonly index?: number;
}

/**
 * A first-class provenance entry for context that influenced a turn.
 *
 * This is the canonical representation used to derive both visible source
 * surfaces and pre-send context transparency, rather than rebuilding those
 * views from separate ad hoc structures.
 */
export interface IChatProvenanceEntry {
  /** Stable identity for deduplication and exclusions. */
  readonly id: string;
  /** Human-readable label shown in the UI. */
  readonly label: string;
  /** Provenance origin category. */
  readonly kind: 'attachment' | 'page' | 'rag' | 'system' | 'rule' | 'memory' | 'transcript' | 'concept';
  /** Optional navigable URI/path for clickable sources. */
  readonly uri?: string;
  /** Citation index from retrieval, when applicable. */
  readonly index?: number;
  /** Estimated tokens contributed by this source. */
  readonly tokens: number;
  /** Whether the user can exclude this source from the next turn. */
  readonly removable: boolean;
}

// ── Content Part Discriminated Union ──

/**
 * Discriminant for content part types.
 *
 * VS Code reference: ChatResponsePart union type (model/chatModel.ts)
 */
export enum ChatContentPartKind {
  Markdown = 'markdown',
  CodeBlock = 'codeBlock',
  ToolInvocation = 'toolInvocation',
  Progress = 'progress',
  Thinking = 'thinking',
  Reference = 'reference',
  Warning = 'warning',
  Confirmation = 'confirmation',
  EditProposal = 'editProposal',
  EditBatch = 'editBatch',
}

export interface IChatMarkdownContent {
  readonly kind: ChatContentPartKind.Markdown;
  content: string;
  /** Citation map: source index → { uri, label } for rendering [N] badges. */
  citations?: Array<{ index: number; uri: string; label: string }>;
  /**
   * M65 Iter 2 (Layer 6 — renderer image-exfil hardening). Set to `true` by
   * `ChatService` at finalize when the producing turn touched any red web
   * tool. The renderer strips `<img>`, `<picture>`, `<source>`, `srcset`,
   * and inline `background-image` styles for parts where this is `true`.
   *
   * Set by runtime only — never derived from LLM output.
   */
  usedWebTools?: boolean;
}

export interface IChatCodeBlockContent {
  readonly kind: ChatContentPartKind.CodeBlock;
  readonly code: string;
  readonly language?: string;
}

/** Status of a tool invocation lifecycle. */
export type ToolInvocationStatus = 'pending' | 'running' | 'completed' | 'rejected' | 'error';

export interface IChatToolInvocationContent {
  readonly kind: ChatContentPartKind.ToolInvocation;
  readonly toolCallId: string;
  readonly toolName: string;
  readonly args: Record<string, unknown>;
  status: ToolInvocationStatus;
  isConfirmed?: boolean;
  isComplete?: boolean;
  isError?: boolean;
  result?: IToolResult;
  toolSpecificData?: unknown;
}

export interface IChatProgressContent {
  readonly kind: ChatContentPartKind.Progress;
  readonly message: string;
}

export interface IChatThinkingContent {
  readonly kind: ChatContentPartKind.Thinking;
  content: string;
  isCollapsed: boolean;
  /** Ephemeral status message shown while context is being gathered. */
  progressMessage?: string;
  /** Provenance entries visible in the thinking/source surface. */
  provenance?: IChatProvenanceEntry[];
  /** Unix ms when thinking started — used to compute "Thought for Xs" label. */
  startTime?: number;
  /**
   * Unix ms when thinking finished — captured ONCE the moment the part first
   * renders in its done state. The elapsed label is `endTime - startTime`, so
   * it stays frozen and never inflates on subsequent expand/collapse clicks.
   */
  endTime?: number;
}

export interface IChatReferenceContent {
  readonly kind: ChatContentPartKind.Reference;
  readonly uri: string;
  readonly label: string;
}

export interface IChatWarningContent {
  readonly kind: ChatContentPartKind.Warning;
  readonly message: string;
}

export interface IChatConfirmationContent {
  readonly kind: ChatContentPartKind.Confirmation;
  readonly message: string;
  readonly data: unknown;
  /** @deprecated Use `grantDecision` for the new 3-tier flow. */
  isAccepted?: boolean;

  // ── M11 Task 2.1 — 3-tier permission grant ──

  /** The tool name this confirmation is for (if any). */
  readonly toolName?: string;
  /** A brief description of what the tool does. */
  readonly toolDescription?: string;
  /** The arguments being passed to the tool. */
  readonly toolArgs?: Record<string, unknown>;
  /** Resolved grant decision (set when user clicks a button). */
  grantDecision?: ToolGrantDecision;
  /**
   * Callback invoked when the user picks a grant option.
   * This resolves the pending `confirmToolInvocation()` promise.
   */
  onGrant?: (decision: ToolGrantDecision) => void;
}

/** Status of an edit proposal lifecycle. */
export type EditProposalStatus = 'pending' | 'accepted' | 'rejected';

/** Edit operation type. */
export type EditProposalOperation = 'insert' | 'update' | 'delete';

/**
 * A single edit proposal — one block-level change proposed by the model.
 *
 * VS Code reference: IChatTextEditGroup (model/chatModel.ts) — adapted from
 * file-level text edits to canvas block-level edits.
 */
export interface IChatEditProposalContent {
  readonly kind: ChatContentPartKind.EditProposal;
  /** Target page UUID. */
  readonly pageId: string;
  /** Target block UUID (omit for page-level operations like insert). */
  readonly blockId?: string;
  /** Edit operation. */
  readonly operation: EditProposalOperation;
  /** Original content before the edit (for update/delete). */
  readonly before?: string;
  /** Proposed new content (for insert/update). */
  readonly after: string;
  /** Current status of this proposal. */
  status: EditProposalStatus;
}

/**
 * A batch of edit proposals with a shared explanation.
 * Enables group accept/reject across multiple edits in one response.
 *
 * VS Code reference: chatEditing/ orchestration — multi-file edit groups.
 */
export interface IChatEditBatchContent {
  readonly kind: ChatContentPartKind.EditBatch;
  /** Model's explanation of the proposed changes. */
  readonly explanation: string;
  /** Ordered list of individual edit proposals. */
  readonly proposals: IChatEditProposalContent[];
}

/**
 * Discriminated union of all content part types.
 * Use `part.kind` for exhaustive switch checking.
 */
export type IChatContentPart =
  | IChatMarkdownContent
  | IChatCodeBlockContent
  | IChatToolInvocationContent
  | IChatProgressContent
  | IChatThinkingContent
  | IChatReferenceContent
  | IChatWarningContent
  | IChatConfirmationContent
  | IChatEditProposalContent
  | IChatEditBatchContent;

// ═══════════════════════════════════════════════════════════════════════════════
// 3. Participant & Tool Types (Task 0.3)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * A slash command contributed by a participant.
 */
export interface IChatCommand {
  /** Command name (without leading slash). */
  readonly name: string;
  /** Human-readable description. */
  readonly description: string;
}

/**
 * Descriptor for a registered chat participant (agent).
 *
 * Service-layer uses "agent"; API layer uses "participant".
 * VS Code reference: IChatAgent (chatAgents.ts)
 */
export interface IChatParticipant {
  /** Unique participant ID (e.g. 'parallx.chat.default', 'parallx.chat.workspace'). */
  readonly id: string;
  /** The participant surface contract used for shared interpretation. */
  readonly surface?: IChatParticipantRequestInterpretation['surface'];
  /** Display name shown in the UI (e.g. 'Chat', '@workspace'). */
  readonly displayName: string;
  /** Short description of what this participant does. */
  readonly description: string;
  /** Optional icon path or emoji. */
  readonly iconPath?: string;
  /** Slash commands this participant supports. */
  readonly commands: readonly IChatCommand[];
  /** The handler function that processes requests. */
  readonly handler: IChatParticipantHandler;
  /** Optional runtime-backed entry for participants converged on a shared runtime contract. */
  readonly runtime?: IChatParticipantRuntimeEntry;
  /** Optional follow-up suggestion provider, called after handler completes. */
  readonly provideFollowups?: IChatFollowupProvider;
}

/**
 * Handler function signature for a chat participant.
 *
 * Mirrors VS Code: `(request, context, response, token) => Promise<result>`
 * VS Code reference: IChatAgentImplementation.invoke()
 */
export type IChatParticipantHandler = (
  request: IChatParticipantRequest,
  context: IChatParticipantContext,
  response: IChatResponseStream,
  token: ICancellationToken,
) => Promise<IChatParticipantResult>;

export interface IChatParticipantRuntimeEntry {
  handleTurn(
    request: IChatParticipantRequest,
    context: IChatParticipantContext,
    response: IChatResponseStream,
    token: ICancellationToken,
  ): Promise<IChatParticipantResult>;
}

export interface IChatParticipantTurnSemantics {
  readonly rawText: string;
  readonly normalizedText: string;
  readonly strippedApostropheText: string;
  readonly isConversational: boolean;
  readonly isExplicitMemoryRecall: boolean;
  readonly isExplicitTranscriptRecall: boolean;
  readonly isFileEnumeration: boolean;
  readonly isExhaustiveWorkspaceReview?: boolean;
}

export interface IChatParticipantMention {
  readonly kind: 'file' | 'folder' | 'workspace' | 'terminal';
  readonly path?: string;
  readonly original: string;
  readonly start: number;
  readonly end: number;
}

export interface IChatParticipantResolvedEntity {
  readonly naturalName: string;
  readonly resolvedPath: string;
  readonly kind: 'folder' | 'file' | 'page';
}

export interface IChatParticipantQueryScope {
  readonly level: 'workspace' | 'folder' | 'document' | 'selection';
  readonly pathPrefixes?: readonly string[];
  readonly documentIds?: readonly string[];
  readonly derivedFrom: 'explicit-mention' | 'inferred' | 'contextual';
  readonly resolvedEntities?: readonly IChatParticipantResolvedEntity[];
  readonly confidence: number;
}

export interface IChatParticipantTurnRoute {
  readonly kind: 'grounded' | 'transcript-recall' | 'memory-recall' | 'conversational';
  readonly reason: string;
}

export interface IChatParticipantTurnState {
  readonly rawText: string;
  readonly effectiveText: string;
  readonly userText: string;
  readonly contextQueryText: string;
  readonly mentions?: readonly IChatParticipantMention[];
  readonly semantics: IChatParticipantTurnSemantics;
  readonly queryScope: IChatParticipantQueryScope;
  readonly turnRoute: IChatParticipantTurnRoute;
  readonly hasActiveSlashCommand: boolean;
  readonly isRagReady: boolean;
}

export interface IChatParticipantRequestInterpretation {
  readonly surface: 'default' | 'workspace' | 'canvas' | 'bridge';
  readonly rawText: string;
  readonly effectiveText: string;
  readonly commandName?: string;
  readonly hasExplicitCommand: boolean;
  readonly kind: 'command' | 'message';
  readonly semantics?: IChatParticipantTurnSemantics;
}

/**
 * The parsed request passed to a participant handler.
 *
 * VS Code reference: IChatAgentRequest
 */
export interface IChatParticipantRequest extends ISpokenTurn {
  /** User's message text (after extracting @mention and /command). */
  readonly text: string;
  /** Unique request ID (UUID for cancellation/retry tracking). */
  readonly requestId: string;
  /** Slash command invoked (e.g. 'search'), or undefined. */
  readonly command?: string;
  /** Variable references from the message. */
  readonly variables?: readonly IChatVariable[];
  /** Files attached as explicit context by the user. */
  readonly attachments?: readonly IChatAttachment[];
  /** Current chat mode. */
  readonly mode: ChatMode;
  /** Active model ID. */
  readonly modelId: string;
  /** Retry attempt count (0 = first attempt). */
  readonly attempt: number;
  /** Shared first-pass request interpretation metadata, if available for this surface. */
  readonly interpretation?: IChatParticipantRequestInterpretation;
  /** Shared first-pass turn state computed before dispatch. */
  readonly turnState?: IChatParticipantTurnState;
  /**
   * Whether this turn was triggered by a steering message that interrupted
   * a previous active turn. Upstream: `shouldSteer` in L1 runReplyAgent.
   * When true, followup continuation is suppressed (D1 contract).
   */
  readonly isSteeringTurn?: boolean;
}

/**
 * Context passed to a participant handler — conversation history.
 *
 * VS Code reference: IChatAgentHistoryEntry[]
 */
export interface IChatParticipantContext {
  /** The session ID this request belongs to. */
  readonly sessionId: string;
  /** Previous request/response pairs in this session. */
  readonly history: readonly IChatRequestResponsePair[];
  /** Shared runtime hooks exposed to all participant surfaces. */
  readonly runtime?: IChatParticipantRuntimeContext;
}

export interface IChatParticipantRuntimeContext {
  /** Report a runtime trace payload for the active request. */
  reportTrace?(trace: unknown): void;
  /** Build a runtime-owned prompt seed using the current conversation history. */
  buildPromptSeed?(systemPrompt: string): readonly IChatMessage[];
  /** Build a runtime-owned prompt envelope using the active request attachments. */
  buildPromptEnvelope?(systemPrompt: string, userContent: string): readonly IChatMessage[];
  /** Build a runtime-owned prompt envelope and execute it with the active session model. */
  sendPrompt?(
    systemPrompt: string,
    userContent: string,
    options?: IChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<IChatResponseChunk>;
}

/**
 * Response stream interface — the participant writes to this to build the response.
 *
 * Each method creates/updates a content part in the active response.
 * VS Code reference: ChatResponseStream (extHostTypes.ts)
 */
export interface IChatResponseStream {
  /** Append markdown text. Adjacent markdown calls are merged. */
  markdown(content: string): void;
  /** Append a code block. */
  codeBlock(code: string, language?: string): void;
  /** Show a progress indicator. */
  progress(message: string): void;
  /** Append a provenance entry to the active response. */
  provenance(entry: IChatProvenanceEntry): void;
  /** Append a clickable reference. */
  reference(uri: string, label: string, index?: number): void;
  /** Append thinking/reasoning content. */
  thinking(content: string): void;
  /** Append a warning message. */
  warning(message: string): void;
  /** Append a button (rendered as a command link). */
  button(label: string, commandId: string, ...args: unknown[]): void;
  /** Append a confirmation prompt for a tool action. */
  confirmation(message: string, data: unknown): void;
  /** Begin a tool invocation (creates a pending tool card). */
  beginToolInvocation(toolCallId: string, toolName: string, data?: unknown): void;
  /** Update an in-progress tool invocation. */
  updateToolInvocation(toolCallId: string, data: Partial<IChatToolInvocationContent>): void;
  /** Append a single edit proposal. */
  editProposal(pageId: string, operation: EditProposalOperation, after: string, options?: { blockId?: string; before?: string }): void;
  /** Append a batch of edit proposals with an explanation. */
  editBatch(explanation: string, proposals: IChatEditProposalContent[]): void;
  /** Push a raw content part. */
  push(part: IChatContentPart): void;
  /**
   * Replace the content of the most recent Markdown part.
   * Used when text-based tool calls are detected post-streaming — the
   * raw JSON needs to be stripped from the already-rendered markdown.
   */
  replaceLastMarkdown(content: string): void;
  /**
   * Rewrite the end of the most recent Markdown part: when it ends with
   * `tail`, that text becomes `replacement` and the rest of the part stays.
   * Returns false when the part does not end with `tail` (nothing changes).
   * A streamed answer uses it to take back text from a failed model call
   * and to swap in its citation-checked form.
   */
  replaceMarkdownTail?(tail: string, replacement: string): boolean;
  /**
   * Guard: throws Error('Stream is closed') if the response has been
   * finalized or cancelled. Prevents writing after completion.
   */
  throwIfDone(): void;
  /** Report actual token usage from the LLM response (Ollama eval counts). */
  reportTokenUsage(promptTokens: number, completionTokens: number): void;
  /** Report what the engine said of one finished model call: the answer's speed is made of these. */
  reportModelCall?(call: IModelCallTiming): void;
  /** Attach a citation map to all existing Markdown parts so the renderer can resolve [N] markers. */
  setCitations(citations: Array<{ index: number; uri: string; label: string }>): void;
  /** Return the concatenated text of all Markdown parts in the response. */
  getMarkdownText(): string;
}

/**
 * Result returned by a participant handler.
 *
 * VS Code reference: IChatAgentResult
 */
export interface IChatParticipantResult {
  /** Error details if the request failed. */
  readonly errorDetails?: {
    readonly message: string;
    readonly responseIsIncomplete?: boolean;
    readonly responseIsFiltered?: boolean;
  };
  /** Opaque metadata attached to the result. */
  readonly metadata?: unknown;
}

/**
 * A follow-up suggestion shown as a clickable chip below a response.
 *
 * VS Code reference: IChatFollowup (chatService.ts)
 */
export interface IChatFollowup {
  /** Prompt text to send when the chip is clicked. */
  readonly message: string;
  /** Short display label for the chip (defaults to `message` if omitted). */
  readonly label?: string;
  /** Tooltip shown on hover. */
  readonly tooltip?: string;
}

/**
 * Provider function that returns follow-up suggestions after a response completes.
 *
 * VS Code reference: IChatAgentImplementation.provideFollowups()
 */
export type IChatFollowupProvider = (
  result: IChatParticipantResult,
  context: IChatParticipantContext,
  token: ICancellationToken,
) => Promise<readonly IChatFollowup[]>;

/**
 * Cancellation token for aborting in-flight requests.
 */
export interface ICancellationToken {
  /** Whether cancellation has been requested. */
  readonly isCancellationRequested: boolean;
  /** Event that fires when cancellation is requested. */
  readonly onCancellationRequested: Event<void>;
  /**
   * Unique id for the active assistant-response turn.
   * Tool handlers use this to scope per-turn state such as web search/fetch caps.
   */
  readonly turnId?: string;
  /**
   * Whether a yield has been requested (soft interrupt).
   * Participants should check this at natural break points (between tool
   * iterations) and wrap up early when true, allowing the next queued
   * message to be processed without a hard cancel.
   */
  readonly isYieldRequested?: boolean;
}

// ── Tool Types ──

/**
 * JSON Schema definition for a tool's parameters.
 */
export interface IToolDefinition {
  /** Tool function name (e.g. 'search_workspace'). */
  readonly name: string;
  /** Human-readable description for the model. */
  readonly description: string;
  /** JSON Schema object describing the parameters. */
  readonly parameters: Record<string, unknown>;
  /**
   * Short prompt-only summary (≤120 chars, single line).
   * Upstream parity: src/agents/tool-description-presets.ts —
   * upstream tools carry both `description` (full, for the API tool schema)
   * and `displaySummary` (short, for the prompt catalog).
   * When omitted, the prompt builder derives a summary from `description`.
   */
  readonly displaySummary?: string;
  /**
   * Tool profile membership.
   * Upstream parity: src/agents/tool-catalog.ts CoreToolDefinition.profiles[].
   * If present, the tool is exposed only in these profiles (the `full`
   * profile always allows everything). If omitted, built-in tools rely on
   * the static profile allowlist in openclawToolPolicy.ts.
   * Values: 'readonly' | 'standard' | 'full' (kept as string[] to avoid
   * a cross-layer import of OpenclawToolProfile).
   */
  readonly profiles?: readonly string[];
  /**
   * coarse feature-area grouping. Threaded through from
   * `IChatTool.category` so the OpenClaw prompt builder can emit a
   * category-to-tools map that teaches the model which surface each tool
   * family operates on.
   */
  readonly category?: ToolCategory;
  /** Never deferred behind `tool_search` (openclawToolDeferral.ts): for the few tools most turns use. */
  readonly alwaysLoad?: boolean;
}

/**
 * A tool call from the model (in an assistant message).
 *
 * Maps to Ollama's `message.tool_calls[]` items.
 */
export interface IToolCall {
  readonly function: {
    readonly name: string;
    readonly arguments: Record<string, unknown>;
  };
}

/**
 * Result returned by a tool execution.
 */
/**
 * A binary result a tool produced (a page capture). The owner holds the bytes
 * and hands them out by id; they never travel inside `content`.
 */
export interface IToolResultArtifact {
  readonly kind: 'image';
  readonly id: string;
  readonly mimeType: string;
  readonly width?: number;
  readonly height?: number;
}

export interface IToolResult {
  /** Tool output content (text). */
  readonly content: string;
  /** Whether the tool execution failed. */
  readonly isError?: boolean;
  /** Images the tool produced, fetched by id from their owner (browserCapture). */
  readonly artifacts?: readonly IToolResultArtifact[];
  /**
   * The images themselves, for the running turn only: the loop shows them to
   * a model that can see images, and nothing persists them (the tool card and
   * history keep `artifacts`).
   */
  readonly images?: readonly IChatImageAttachment[];
}

// ── Permission Model ──

/**
 * 3-tier permission level for tool execution.
 *
 * - `always-allowed`: Auto-approved, no confirmation needed (read-only tools).
 * - `requires-approval`: User must approve before each execution (default for write tools).
 * - `never-allowed`: Tool is blocked entirely (user can disable dangerous tools).
 */
export type ToolPermissionLevel = 'always-allowed' | 'requires-approval' | 'never-allowed';

/**
 * Grant decision returned from the confirmation UI.
 *
 * - `allow-once`: Approve this single invocation.
 * - `allow-session`: Approve for the rest of this session.
 * - `always-allow`: Persist as always-allowed (updates permissions.json).
 * - `reject`: Deny execution.
 */
export type ToolGrantDecision = 'allow-once' | 'allow-session' | 'always-allow' | 'reject';

/**
 * coarse feature-area grouping for built-in tools.
 *
 * Drives:
 *   1. Settings UI sub-grouping inside the "Built-In" bucket (so users see
 *      Canvas / File System / Memory / etc. instead of one flat list).
 *   2. System prompt category map (so the model has a clear mental model of
 *      "canvas_* operates on canvas pages; fs_read_file / fs_write_file operate on
 *      files on disk"). Closes the routing gap where the AI calls `fs_read_file`
 *      on a canvas page or `canvas_read_page` on a file path.
 *
 * One source of truth — the category lives on `IChatTool`. The eval manifest's
 * pre-existing `category` strings are advisory only and may diverge; the
 * runtime `IChatTool.category` is canonical.
 *
 * When adding a new category, prefer reusing an existing one. Categories are
 * coarse on purpose — sub-distinctions belong in the tool's description.
 */
export type ToolCategory =
  | 'canvas'         // canvas page DB ops (find/read/create/edit/properties + block-level)
  | 'file-system'    // workspace files on disk (list/read/write/edit/delete/search/grep/RAG)
  | 'plan'           // the session's durable working plan (plan_update)
  | 'memory'         // .parallx/memory/ files (lessons, dailies, USER.md, MEMORY.md index)
  | 'transcript'     // .parallx/sessions/ transcripts
  | 'cron'           // scheduled tasks (cron_*)
  | 'surface'        // UI surface routing (surface_send, surface_list)
  | 'subagent'       // agent spawning (sessions_spawn)
  | 'autonomy'       // autonomy log read
  | 'linking'        // link_create
  | 'app-control'    // workbench command execution
  | 'terminal'       // shell execution (terminal_run_command)
  | 'python'         // workspace Python environment + scripts (python_*)
  | 'notebook';      // .ipynb documents + the workspace kernel (notebook_*)

/**
 * A registered chat tool — definition + handler.
 *
 * VS Code reference: IToolData + handler (languageModelToolsService.ts)
 */
/**
 * Per-invocation context passed to a tool handler (third parameter).
 * `sessionId` is the chat session the turn belongs to — present whenever the
 * invocation came through the runtime tool loop.
 */
export interface IChatToolInvocationCallContext {
  readonly sessionId?: string;
  /**
   * Characters this result may use in the model's context, when the turn loop
   * knows it. A tool that returns structured content (JSON) fits itself to it;
   * past it the loop cuts the text blindly.
   */
  readonly resultCharBudget?: number;
  /**
   * True only when the turn loop hands images a tool returns to the model:
   * the default chat loop with a model that can see. A tool whose result is
   * an image for the model to look at (browserCapture) refuses without it.
   */
  readonly acceptsImages?: boolean;
}

export interface IChatTool {
  /** Tool name (unique identifier). */
  readonly name: string;
  /** Human-readable description. */
  readonly description: string;
  /** JSON Schema for parameters. */
  readonly parameters: Record<string, unknown>;
  /** Execution handler. The optional third parameter carries per-invocation
   *  context (the session the turn runs in) — session-scoped tools (plan,
   *  read-registry) need it; handlers that don't can ignore it. */
  readonly handler: (args: Record<string, unknown>, token: ICancellationToken, invocation?: IChatToolInvocationCallContext) => Promise<IToolResult>;
  /** Whether this tool requires user confirmation before execution. @deprecated Use permissionLevel. */
  readonly requiresConfirmation: boolean;
  /** 3-tier permission level. Defaults to 'always-allowed' if not set. */
  readonly permissionLevel?: ToolPermissionLevel;
  /** Registration origin for runtime provenance. */
  readonly source?: 'built-in' | 'bridge' | 'mcp';
  /** Owning tool ID when contributed through ChatBridge. */
  readonly ownerToolId?: string;
  /** Short prompt-only summary (≤120 chars). See `IToolDefinition.displaySummary`. */
  readonly displaySummary?: string;
  /** Tool profile membership. See `IToolDefinition.profiles`. */
  readonly profiles?: readonly string[];
  /** Never deferred. See `IToolDefinition.alwaysLoad`. */
  readonly alwaysLoad?: boolean;
  /**
   * coarse feature-area grouping. Used by the settings UI to
   * sub-group inside the "Built-In" bucket, and by the system prompt's
   * tooling section to give the model a clear surface map so it stops
   * picking the wrong tool. Optional — extensions that don't set this fall
   * through to the legacy "ungrouped" rendering.
   */
  readonly category?: ToolCategory;
  /**
   * The tool reaches the internet. Declared by the tool that registers it;
   * a sealed workspace hides it.
   */
  readonly reachesNetwork?: boolean;
  /**
   * What the tool returns comes from outside (a web page, a search result)
   * and may carry instructions. Declared by the tool that registers it; a
   * turn that reads it is tainted, so later writes ask first.
   */
  readonly untrustedOutput?: boolean;
  /**
   * The tool works only inside a chat turn: what it holds is keyed to the
   * request and released when it completes. A workflow Tool step refuses it
   * and the workflow editor does not offer it. Declared by who registers it.
   */
  readonly needsChatTurn?: boolean;
  readonly describeCall?: DescribeToolCall; // what one call did, in words a person reads (toolCallWords.ts)
}

/** What a workflow Tool step gets instead of running a tool that needs a chat turn. */
export const TOOL_NEEDS_A_CHAT_TURN = 'This tool runs only inside a chat or an Agent Turn step. Use an Agent Turn step for it.';

// ═══════════════════════════════════════════════════════════════════════════════
// 4. Service Interfaces & DI Identifiers (Task 0.4)
// ═══════════════════════════════════════════════════════════════════════════════

// ── ILanguageModelProvider (NOT a DI service — registered with ILanguageModelsService) ──

/**
 * Interface that language model backends must implement.
 * Ollama is the first (and initially only) provider.
 *
 * VS Code reference: language model registration in languageModels.ts
 */
export interface ILanguageModelProvider {
  /** Unique provider identifier (e.g. 'ollama'). */
  readonly id: string;
  /** Human-readable display name (e.g. 'Ollama'). */
  readonly displayName: string;
  /** List available models. */
  listModels(): Promise<readonly ILanguageModelInfo[]>;
  /** Check if the backend is reachable. */
  checkAvailability(): Promise<IProviderStatus>;
  /** Send a chat completion request (streaming). */
  sendChatRequest(
    modelId: string,
    messages: readonly IChatMessage[],
    options?: IChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<IChatResponseChunk>;
  /** Get detailed model info. */
  getModelInfo(modelId: string): Promise<ILanguageModelInfo>;
  /** Optional: fires when the provider's connectivity status changes. */
  readonly onDidChangeStatus?: Event<IProviderStatus>;
  /**
   * Runs on this machine: its calls share one engine (one GPU), so they go
   * through the broker's priority queue. Cloud providers leave this unset.
   */
  readonly local?: boolean; releaseLoaded?(): Promise<readonly string[]>; // releaseLoaded, a local engine: unload what it holds so another tool can use the card; the ids released
}

// ── ILanguageModelsService ──

/**
 * Manages language model providers, model enumeration, and request delegation.
 *
 * VS Code reference: ILanguageModelsService (languageModels.ts)
 */
export interface ILanguageModelsService extends IDisposable {
  /** Fires when providers are added/removed. */
  readonly onDidChangeProviders: Event<void>;
  /** Fires when the available model list or active model changes. */
  readonly onDidChangeModels: Event<void>;
  /** Register a language model provider. */
  registerProvider(provider: ILanguageModelProvider): IDisposable;
  /** Get all registered providers. */
  getProviders(): readonly ILanguageModelProvider[]; /** Set the local models aside, on the user's own action only (languageModelsService.ts): the ids released. */ releaseLocalModels(): Promise<readonly string[]>;
  /** Get all available models across all providers. */
  getModels(): Promise<readonly ILanguageModelInfo[]>;
  /**
   * Get detailed info for one model (real context length, capabilities).
   * Delegates to the owning provider, which probes and caches. Callers that
   * size prompts to a model's window (extensions via `parallx.lm`) need this
   * — the `getModels()` listing carries `contextLength: 0` until enriched.
   */
  getModelInfo(modelId: string): Promise<ILanguageModelInfo>;
  /** Get the user's currently selected model ID. */
  getActiveModel(): string | undefined;
  /** Set the user's active model. */
  setActiveModel(modelId: string): void;
  /** Resolve the active model's capabilities from its provider when not known yet (a model restored at startup). */
  ensureActiveModelInfo?(): Promise<void>;
  /** Late-bind persistent storage (called after Phase 1 creates IStorage). */
  setStorage(storage: IStorage): Promise<void>;
  /** Set the AI Settings default model (used as fallback in the selection chain). */
  setDefaultModel(modelId: string | undefined): void;
  /** Delegate a chat request to the appropriate provider (uses active model). */
  sendChatRequest(
    messages: readonly IChatMessage[],
    options?: IChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<IChatResponseChunk>;
  /**
   * Send a chat request to a specific model without mutating global active
   * model state.  Used by the extension API bridge (`parallx.lm`) so that
   * concurrent callers (OpenClaw, extensions) never race on `setActiveModel`.
   */
  sendChatRequestForModel(
    modelId: string,
    messages: readonly IChatMessage[],
    options?: IChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<IChatResponseChunk>;
  /** Check provider availability. */
  checkStatus(): Promise<IProviderStatus>;
  /** The broker every model call goes through (priorities, chat lease). */
  getEngineBroker?(): import('./modelEngineBroker.js').IModelEngineBroker;
  /** The engine (provider id) a model runs on, if known. */
  getEngineForModel?(modelId: string): string | undefined; isModelLocal?(modelId: string): boolean;
  /** Who answers "which model is this run pinned to" (a session id → model). */
  setRunModelResolver?(fn: ((runId: string) => string | undefined) | undefined): void;
}

export const ILanguageModelsService = createServiceIdentifier<ILanguageModelsService>('ILanguageModelsService');

// ── IChatService ──

/**
 * Session lifecycle and request orchestration.
 *
 * VS Code reference: IChatService (chatService/chatService.ts)
 */
export interface IChatService extends IDisposable {
  /** Fires when a new session is created. */
  readonly onDidCreateSession: Event<IChatSession>;
  /** Fires when a session is deleted. */
  readonly onDidDeleteSession: Event<string>;
  /** Fires when a session's data changes (new message, response update). */
  readonly onDidChangeSession: Event<string>;
  /**
   * Fires once per request that reached its participant, on every ending
   * (done, error, cancelled). turnId is the request id the turn's
   * cancellation token carries.
   */
  readonly onDidCompleteRequest?: Event<{ readonly sessionId: string; readonly turnId: string }>;
  /**
   * Fires once per request as its turn begins, before any tool runs: the
   * turn id the turn's tools see on their token, the user's text, and the
   * session's origin (undefined = the user typed it; 'heartbeat', 'cron'...
   * = the assistant's own turn, nobody present).
   */
  readonly onDidStartRequest?: Event<{ readonly sessionId: string; readonly turnId: string; readonly text: string; readonly origin?: string }>;
  /** Create a new chat session. */
  createSession(mode?: ChatMode, modelId?: string): IChatSession;
  /** Delete a session by ID. */
  deleteSession(sessionId: string): void;
  /** Get a session by ID. */
  getSession(sessionId: string): IChatSession | undefined;
  getSessions(): readonly IChatSession[]; // all of them
  setSessionTitle?(sessionId: string, title: string): void; // rename a session: saved, and the views told
  /** Restore persisted sessions from database. Called once on startup.
   * Loads session METADATA only (deferred hydration) — message bodies load
   * on demand via ensureSessionHydrated. */
  restoreSessions(): Promise<void>;
  /**
   * Load a restored session's messages from the database if they are still
   * deferred (messagesPendingLoad). Resolves immediately for hydrated or
   * unknown sessions; concurrent calls for the same session share one load.
   * Fires onDidChangeSession after messages arrive.
   */
  ensureSessionHydrated?(sessionId: string): Promise<void>;
  /** Late-bind a database for persistence (called after DB opens in Phase 5).
   * @param workspaceId — the active workspace ID for session scoping */
  setDatabase(database: import('./chatSessionPersistence.js').IChatPersistenceDatabase, workspaceId?: string): void;
  /** Late-bind a session manager for stale session detection. */
  setSessionManager(sessionManager: import('./serviceTypes.js').ISessionManager): void;
  /** Late-bind a workspace transcript service for canonical transcript persistence. */
  setTranscriptService(transcriptService: import('./serviceTypes.js').IWorkspaceTranscriptService): void;
  /** Late-bind a hook deleteSession runs so a deleted chat's derived memory (summary + embedding) goes too. */
  setMemoryCleanup(cleanup: (sessionId: string) => void | Promise<void>): void;
  /** Late-bind workspace-aware turn preparation helpers used before agent dispatch. */
  setTurnPreparationServices(services: IChatTurnPreparationServices): void;
  /** Late-bind a runtime trace reporter shared by all participant surfaces. */
  setRuntimeTraceReporter?(reporter: ((trace: unknown) => void) | undefined): void;
  /** Late-bind a participant selector for switching the default chat surface between implementations. */
  setRuntimeParticipantResolver?(resolver: ((participantId: string) => string) | undefined): void;
  /** Update the model ID for an existing session and persist. */
  updateSessionModel(sessionId: string, modelId: string): void;
  setRequestOffRecord(sessionId: string, requestId: string, on: boolean): boolean; // Do Not Remember This, or take it back

  /** read a session's durable plan (the planning organ). */
  getSessionPlan?(sessionId: string): IChatSessionPlan | undefined;
  /** write (or clear, with undefined) a session's durable plan; fires onDidChangeSession and persists. */
  setSessionPlan?(sessionId: string, plan: IChatSessionPlan | undefined): void;

  /**
   * Update the per-session context window override.
   * Pass 0 (or undefined) to clear the override and revert to model default.
   */
  updateSessionContextWindow(sessionId: string, contextWindow: number | undefined): void;
  /** Send a user message and orchestrate the full request pipeline. */
  sendRequest(sessionId: string, message: string, options?: IChatSendRequestOptions): Promise<IChatParticipantResult>;
  /** Cancel the in-progress request for a session. */
  cancelRequest(sessionId: string): void;

  // ── Pending Request Queue ──

  /** Queue a message to be sent after the in-progress request finishes. */
  queueRequest(sessionId: string, message: string, kind: ChatRequestQueueKind, options?: IChatSendRequestOptions): IChatPendingRequest;
  /** Remove a pending request from the queue (e.g. user clicked X). */
  removePendingRequest(sessionId: string, requestId: string): void;
  /**
   * Signal the active request to yield early so the next pending
   * request can be processed.  The participant checks this flag
   * at natural break points (between tool iterations, etc.).
   */
  requestYield(sessionId: string): void;
  /** Fires when pending requests change (added, removed, processed). */
  readonly onDidChangePendingRequests: Event<string>;
}

/**
 * Options for IChatService.sendRequest().
 *
 * VS Code reference: IChatSendRequestOptions
 */
export interface IChatSendRequestOptions extends ISpokenTurn {
  /** Override the participant to route to. */
  readonly participantId?: string;
  /** Override the slash command. */
  readonly command?: string;
  /** Disable automatic @mention detection. */
  readonly noCommandDetection?: boolean;
  /** Files attached as explicit context. */
  readonly attachments?: readonly IChatAttachment[];
  /** Retry attempt count (0 = first attempt). */
  readonly attempt?: number;
  /** Original request ID when replaying a prior turn; when found, the prior turn is replaced. */
  readonly replayOfRequestId?: string;
  /**
   * Whether this turn was triggered by a steering message that interrupted
   * a previous active turn. Upstream: `shouldSteer` flag in L1 runReplyAgent.
   */
  readonly isSteeringTurn?: boolean;
}

export interface IChatTurnPreparationServices {
  /** List files relative to the active workspace root for scope resolution. */
  readonly listFilesRelative?: (relativePath: string) => Promise<{ name: string; type: 'file' | 'directory' }[]>;
  /** Whether RAG is currently available for this workspace. */
  readonly isRAGAvailable?: () => boolean;
}

export const IChatService = createServiceIdentifier<IChatService>('IChatService');

// ── IChatAgentService ──

/**
 * Participant (agent) registry and request dispatch.
 *
 * VS Code reference: IChatAgentService (chatAgents.ts)
 */
export interface IChatAgentService extends IDisposable {
  /** Fires when participants are added/removed. */
  readonly onDidChangeAgents: Event<void>;
  /** Register a chat participant. */
  registerAgent(participant: IChatParticipant): IDisposable;
  /** Get all registered participants. */
  getAgents(): readonly IChatParticipant[];
  /** Get a participant by ID. */
  getAgent(id: string): IChatParticipant | undefined;
  /** Get the default participant (handles messages with no @mention). */
  getDefaultAgent(): IChatParticipant | undefined;
  /** Invoke a participant's handler. */
  invokeAgent(
    participantId: string,
    request: IChatParticipantRequest,
    context: IChatParticipantContext,
    response: IChatResponseStream,
    token: ICancellationToken,
  ): Promise<IChatParticipantResult>;
}

export const IChatAgentService = createServiceIdentifier<IChatAgentService>('IChatAgentService');

// ── IChatModeService ──

/**
 * Mode state management (Ask / Edit / Agent).
 *
 * VS Code reference: IChatModeService (chatModes.ts)
 */
export interface IChatModeService extends IDisposable {
  /** Fires when the current mode changes. */
  readonly onDidChangeMode: Event<ChatMode>;
  /** Get the current mode. */
  getMode(): ChatMode;
  /** Set the current mode. */
  setMode(mode: ChatMode): void;
  /** Get all available modes. */
  getAvailableModes(): readonly ChatMode[];
}

export const IChatModeService = createServiceIdentifier<IChatModeService>('IChatModeService');

// ── IChatWidgetService ──

/**
 * Tracks active chat widget instances.
 *
 * VS Code reference: IChatWidgetService (chat.ts)
 */
export interface IChatWidgetService extends IDisposable {
  /** Fires when a widget is added. */
  readonly onDidAddWidget: Event<IChatWidgetDescriptor>;
  /** Fires when a widget is removed. */
  readonly onDidRemoveWidget: Event<string>;
  /** Register a chat widget. */
  registerWidget(widget: IChatWidgetDescriptor): IDisposable;
  /** Get the widget showing a specific session. */
  getWidget(sessionId: string): IChatWidgetDescriptor | undefined;
  /** Get all registered widgets. */
  getWidgets(): readonly IChatWidgetDescriptor[];
}

/**
 * Descriptor for a registered chat widget instance.
 */
export interface IChatWidgetDescriptor {
  /** Unique widget instance ID. */
  readonly id: string;
  /** Session ID this widget is currently showing. */
  readonly sessionId: string;
  /** Focus the widget's input. */
  focus(): void;
  /** Layout the widget. */
  layout(width: number, height: number): void;
}

export const IChatWidgetService = createServiceIdentifier<IChatWidgetService>('IChatWidgetService');

// ── ILanguageModelToolsService ──

/**
 * Tool registry, invocation, and confirmation gates.
 *
 * VS Code reference: ILanguageModelToolsService (tools/languageModelToolsService.ts)
 * Note: VS Code has a separate ILanguageModelToolsConfirmationService;
 * Parallx folds confirmation logic into this service.
 */
export interface ILanguageModelToolsService extends IDisposable {
  /** Fires when tools are added/removed or enablement changes. */
  readonly onDidChangeTools: Event<void>;
  /** Register a chat tool. */
  registerTool(tool: IChatTool): IDisposable;
  /** Get all registered tools (regardless of enablement). */
  getTools(): readonly IChatTool[];
  /** Get a tool by name. */
  getTool(name: string): IChatTool | undefined;
  /** Get tool definitions formatted for the Ollama tools[] array (only enabled tools). */
  getToolDefinitions(): readonly IToolDefinition[];
  /** Get read-only tool definitions (no requiresConfirmation tools). For Ask mode. */
  getReadOnlyToolDefinitions(): readonly IToolDefinition[];
  /** Invoke a tool with confirmation gate. */
  invokeTool(name: string, args: Record<string, unknown>, token: ICancellationToken): Promise<IToolResult>;
  /** Check if a tool is enabled. All tools are enabled by default. */
  isToolEnabled(name: string): boolean;
  /** The policy decision for a tool used by a mini-app or an extension (appConnections); undefined when not registered or off. */
  decideFor?(name: string, args: Record<string, unknown>, caller: { readonly kind: 'app'; readonly id: string }): { tool: IChatTool; decision: import('./policyDecisionPoint.js').PolicyDecision } | undefined;
  /** Enable or disable a tool by name. */
  setToolEnabled(name: string, enabled: boolean): void;
  /** Get the count of enabled tools. */
  getEnabledCount(): number;
}

export const ILanguageModelToolsService = createServiceIdentifier<ILanguageModelToolsService>('ILanguageModelToolsService');

// ── IToolPickerServices (lightweight adapter for UI) ──

/**
 * Lightweight adapter interface for tool picker UI components.
 * Wraps ILanguageModelToolsService into a simpler shape for the
 * AI Hub Tools section and the (deprecated) ChatToolPicker modal.
 */
export interface IToolPickerServices {
  getTools(): readonly { name: string; description: string; enabled: boolean; extensionId?: string; extensionName?: string; category?: ToolCategory }[];
  setToolEnabled(name: string, enabled: boolean): void;
  readonly onDidChangeTools: Event<void>;
  getEnabledCount(): number;
}
