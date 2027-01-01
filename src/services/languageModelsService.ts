// languageModelsService.ts — ILanguageModelsService implementation (M9 Task 1.1)
//
// Manages language model providers, aggregates models, tracks active model
// selection, and delegates chat requests to the appropriate provider.
//
// Active model persistence:
//   The user's last-selected model is persisted to IStorage so it survives
//   app restarts. On refresh, the persisted ID is validated against available
//   models. If the model is gone, the service falls back to:
//     1. A configured default model from AI Settings  (defaultModel field)
//     2. The first non-embedding model from the provider
//
// VS Code reference:
//   src/vs/workbench/contrib/chat/common/languageModels.ts

import { Disposable } from '../platform/lifecycle.js';
import { Emitter } from '../platform/events.js';
import { toDisposable } from '../platform/lifecycle.js';
import type { IDisposable } from '../platform/lifecycle.js';
import type { Event } from '../platform/events.js';
import type { IStorage } from '../platform/storage.js';
import { ModelEngineBroker } from './modelEngineBroker.js';
import type { IModelEngineBroker } from './modelEngineBroker.js';
import { ModelCallLedger } from './modelCallLedger.js';
import type { IModelCallLedger } from './modelCallLedger.js';
import type {
  ILanguageModelsService,
  ILanguageModelProvider,
  ILanguageModelInfo,
  IProviderStatus,
  IChatMessage,
  IChatRequestOptions,
  IChatResponseChunk,
  ModelCapability,
} from './chatTypes.js';

/** Storage key for the persisted active model ID. */
const ACTIVE_MODEL_STORAGE_KEY = 'languageModels.activeModelId';
/** How long a background run waits for its model when none is known yet (Ollama still starting). */
const MODEL_WAIT_BACKGROUND_MS = 180_000;
const MODEL_WAIT_STEP_MS = 5_000;

/**
 * Singleton service managing language model providers.
 *
 * Providers register themselves (e.g. OllamaProvider) and the service
 * aggregates their models, tracks the user's active model selection,
 * and delegates `sendChatRequest()` to the correct provider.
 */
/** Follows the model calls of the runs it is bound to, by run id. */
export interface IModelCallTap {
  isBound(runId: string | undefined): boolean;
  /** The messages to send: these, with anything the owner said to the run. */
  messagesFor(runId: string, messages: readonly IChatMessage[]): readonly IChatMessage[];
  onModelDelta(runId: string, delta: { content?: string; thinking?: string }): void;
  /** `cut` when the reply was stopped before it finished (it gave way, or was cancelled). */
  onModelCallEnd(runId: string, cut?: boolean): void;
}

async function* followCall(stream: AsyncIterable<IChatResponseChunk>, tap: IModelCallTap, runId: string): AsyncIterable<IChatResponseChunk> {
  let finished = false;
  try {
    for await (const chunk of stream) {
      if (chunk.content || chunk.thinking) {
        try { tap.onModelDelta(runId, { content: chunk.content, thinking: chunk.thinking }); } catch { /* a tap never breaks a call */ }
      }
      if (chunk.done) finished = true;
      yield chunk;
    }
  } finally {
    try { tap.onModelCallEnd(runId, !finished); } catch { /* a tap never breaks a call */ }
  }
}

export class LanguageModelsService extends Disposable implements ILanguageModelsService {

  // ── Provider registry ──

  private readonly _providers = new Map<string, ILanguageModelProvider>();

  /** Maps model ID → provider ID for fast lookup during chat requests. */
  private _modelToProvider = new Map<string, string>();

  /** Cached model list from the last aggregation. */
  private _cachedModels: readonly ILanguageModelInfo[] = [];

  // ── Model intelligence cache ──

  /** Model ID → detected context length from /api/show. */
  private readonly _modelContextLengths = new Map<string, number>();

  /** Model ID → detected capabilities from /api/show. */
  private readonly _modelCapabilities = new Map<string, readonly ModelCapability[]>();

  /** Model ID → parameter size string (e.g. '8.0B'). */
  private readonly _modelParameterSizes = new Map<string, string>();

  // ── Active model ──

  private _activeModelId: string | undefined;
  /** Every model call this session, without its text (AI: Show Model Calls). */
  private readonly _callLedger = this._register(new ModelCallLedger());
  private readonly _broker = this._register(new ModelEngineBroker(undefined, undefined, this._callLedger));

  // ── Storage (optional — late-bound via setStorage) ──

  private _storage: IStorage | undefined;

  /**
   * Configured default model from AI Settings.
   * Used as fallback when no persisted model exists or persisted model is gone.
   */
  private _defaultModelId: string | undefined;

  // ── Events ──

  private readonly _onDidChangeProviders = this._register(new Emitter<void>());
  readonly onDidChangeProviders: Event<void> = this._onDidChangeProviders.event;

  private readonly _onDidChangeModels = this._register(new Emitter<void>());
  readonly onDidChangeModels: Event<void> = this._onDidChangeModels.event;

  // ── Provider Registration ──

  registerProvider(provider: ILanguageModelProvider): IDisposable {
    if (this._providers.has(provider.id)) {
      throw new Error(`Language model provider '${provider.id}' is already registered.`);
    }

    this._providers.set(provider.id, provider);
    this._onDidChangeProviders.fire();

    // Refresh model list asynchronously after provider registration
    this._refreshModels();

    // When the provider's status changes (e.g. Ollama comes online after
    // Parallx is already running), refresh the model list so the UI
    // picks up newly available models without requiring a click.
    let statusSub: IDisposable | undefined;
    if (provider.onDidChangeStatus) {
      statusSub = provider.onDidChangeStatus((status) => {
        if (status.available) {
          this._refreshModels();
        }
      });
    }

    return toDisposable(() => {
      statusSub?.dispose();
      this._providers.delete(provider.id);

      // BUG FIX: Check whether the active model belongs to this provider
      // BEFORE deleting its mappings.  Previously the check ran after the
      // delete loop, so .get() always returned undefined and _activeModelId
      // was never cleared — leaving a stale ghost model ID.
      if (this._activeModelId && this._modelToProvider.get(this._activeModelId) === provider.id) {
        this._activeModelId = undefined;
        this._persistActiveModel();
      }

      // Now safe to remove the mappings
      for (const [modelId, providerId] of this._modelToProvider) {
        if (providerId === provider.id) {
          this._modelToProvider.delete(modelId);
        }
      }

      this._onDidChangeProviders.fire();
      this._onDidChangeModels.fire();
    });
  }

  getProviders(): readonly ILanguageModelProvider[] {
    return [...this._providers.values()];
  }

  /**
   * Set the local models aside: every local provider releases what it holds
   * in memory, so a tool can use the graphics card. Asked for by the user (a
   * tool that needs the card offers it); never done on the app's own
   * initiative. A model comes back by itself on the next request to it.
   */
  async releaseLocalModels(): Promise<readonly string[]> {
    const released: string[] = [];
    for (const provider of this._providers.values()) {
      if (!provider.local || !provider.releaseLoaded) continue;
      // One provider that cannot answer (its engine is not running) holds nothing to release.
      try { released.push(...await provider.releaseLoaded()); } catch { /* nothing held */ }
    }
    return released;
  }

  // ── Model Enumeration ──

  async getModels(): Promise<readonly ILanguageModelInfo[]> {
    if (this._cachedModels.length === 0) {
      // First call ever — must await to populate
      await this._refreshModels();
    }
    return this._cachedModels;
  }

  async getModelInfo(modelId: string): Promise<ILanguageModelInfo> {
    if (this._cachedModels.length === 0) {
      await this._refreshModels();
    }
    const providerId = this._modelToProvider.get(modelId);
    if (!providerId) {
      throw new Error(`No provider found for model '${modelId}'.`);
    }
    const provider = this._providers.get(providerId);
    if (!provider) {
      throw new Error(`Provider '${providerId}' is no longer registered.`);
    }
    const info = await provider.getModelInfo(modelId);
    // Feed the same caches the active-model probe fills, so the token bar
    // and capability checks benefit from any caller's lookup.
    if (info.contextLength > 0) {
      this._modelContextLengths.set(modelId, info.contextLength);
    }
    if (info.capabilities.length > 0) {
      this._modelCapabilities.set(modelId, info.capabilities);
    }
    if (info.parameterSize) {
      this._modelParameterSizes.set(modelId, info.parameterSize);
    }
    return info;
  }

  // ── Active Model ──

  getActiveModel(): string | undefined {
    return this._activeModelId;
  }

  setActiveModel(modelId: string): void {
    if (this._activeModelId === modelId) {
      return;
    }
    this._activeModelId = modelId;
    this._persistActiveModel();
    this._probeActiveModel(modelId);
    // Reset provider streaming state to avoid stale parser artifacts
    // across model switches (e.g. thinking tag tracker, no-think cache)
    this._resetProviderStreamState();
    this._onDidChangeModels.fire();
  }

  // ── Storage (late-bound) ──

  /**
   * Bind persistent storage.  Called after Phase 1 when IStorage becomes
   * available.  Restores the persisted active model ID (if still valid).
   */
  async setStorage(storage: IStorage): Promise<void> {
    this._storage = storage;
    const persisted = await storage.get(ACTIVE_MODEL_STORAGE_KEY);
    if (persisted && !this._activeModelId) {
      // Don't validate yet — providers may not have registered.
      // _refreshModels() will validate when providers fire.
      this._activeModelId = persisted;
    }
  }

  /**
   * Set the default model from AI Settings.  Used as fallback when the
   * persisted model is unavailable.
   *
   * When the new default is a valid, available model, it also becomes
   * the active model immediately — so newly created chat sessions use it.
   */
  setDefaultModel(modelId: string | undefined): void {
    this._defaultModelId = modelId;

    // If the model is currently available, switch to it right away so
    // new chat sessions pick it up via getActiveModel().
    if (modelId && this._modelToProvider.has(modelId) && this._activeModelId !== modelId) {
      this._activeModelId = modelId;
      this._persistActiveModel();
      this._probeActiveModel(modelId);
      this._onDidChangeModels.fire();
    }
  }

  /** Fire-and-forget persist of the active model ID. */
  private _persistActiveModel(): void {
    if (!this._storage) { return; }
    if (this._activeModelId) {
      this._storage.set(ACTIVE_MODEL_STORAGE_KEY, this._activeModelId);
    } else {
      this._storage.delete(ACTIVE_MODEL_STORAGE_KEY);
    }
  }

  /** Reset streaming state on all providers (thinking tag parser, no-think cache). */
  private _resetProviderStreamState(): void {
    for (const provider of this._providers.values()) {
      if (typeof (provider as any).resetStreamState === 'function') {
        (provider as any).resetStreamState();
      }
    }
  }

  // ── Model Intelligence ──

  /**
   * Probe a model via getModelInfo and cache context length + capabilities.
   * Retries up to 3× with exponential backoff on failure.
   * Fire-and-forget — does not block model switch.
   */
  private _probeActiveModel(modelId: string): void {
    if (this._modelContextLengths.has(modelId)) {
      return; // Already cached
    }
    const providerId = this._modelToProvider.get(modelId);
    if (!providerId) { return; }
    const provider = this._providers.get(providerId);
    if (!provider) { return; }

    const MAX_RETRIES = 3;
    const attempt = (retry: number): void => {
      provider.getModelInfo(modelId).then(info => {
        if (info.contextLength > 0) {
          this._modelContextLengths.set(modelId, info.contextLength);
        }
        if (info.capabilities.length > 0) {
          this._modelCapabilities.set(modelId, info.capabilities);
        }
        if (info.parameterSize) {
          this._modelParameterSizes.set(modelId, info.parameterSize);
        }
        this._onDidChangeModels.fire();
      }).catch((err) => {
        if (retry < MAX_RETRIES) {
          const delay = 1000 * Math.pow(2, retry); // 1s, 2s, 4s
          setTimeout(() => attempt(retry + 1), delay);
        } else {
          console.warn(`[LanguageModelsService] Model probe failed for "${modelId}" after ${MAX_RETRIES} retries:`, err);
        }
      });
    };
    attempt(0);
  }

  /**
   * The active model's context length as its provider reported it; 0 while
   * unknown. Never a guess: a guessed 4096 used as a window would cap it.
   */
  getActiveModelContextLength(): number {
    if (!this._activeModelId) { return 0; }
    return this._modelContextLengths.get(this._activeModelId) ?? 0;
  }

  /**
   * Get the detected capabilities for the active model.
   * Returns ['completion'] if not probed yet.
   */
  getActiveModelCapabilities(): readonly ModelCapability[] {
    if (!this._activeModelId) { return ['completion']; }
    return this._modelCapabilities.get(this._activeModelId) ?? ['completion'];
  }

  /**
   * The active model's capabilities and context length from its provider, not
   * the defaults: a turn about to decide whether the model can see images
   * waits for this (the probe is fire-and-forget, and a message sent right
   * after launch can beat it). Asks only while nothing is known; gives up
   * after a few seconds and keeps the defaults if the provider is away.
   */
  async ensureActiveModelInfo(): Promise<void> {
    const id = this._activeModelId;
    if (!id || this._modelCapabilities.has(id)) { return; }
    const ask = this.getModelInfo(id).then(() => undefined, () => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([ask, new Promise<void>((r) => { timer = setTimeout(r, 3000); })]);
    clearTimeout(timer);
  }

  /**
   * Derive a model tier from parameter size.
   * small: ≤8B, medium: 9-30B, large: >30B
   */
  getActiveModelTier(): 'small' | 'medium' | 'large' {
    if (!this._activeModelId) { return 'medium'; }
    const sizeStr = this._modelParameterSizes.get(this._activeModelId);
    if (!sizeStr) { return 'medium'; }
    const match = sizeStr.match(/([\d.]+)B/i);
    if (!match) { return 'medium'; }
    const sizeB = parseFloat(match[1]);
    if (sizeB <= 8) { return 'small'; }
    if (sizeB <= 30) { return 'medium'; }
    return 'large';
  }

  // ── Chat Request Delegation ──

  async *sendChatRequest(
    messages: readonly IChatMessage[],
    options?: IChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<IChatResponseChunk> {
    // A background run keeps the model it started with, whatever the
    // visible chat switches to meanwhile (AGENT_RUNTIME_DESIGN.md §5).
    const runId = options?.engine?.runId;
    const pinned = runId ? this._runModelResolver?.(runId) : undefined;
    // The model not known yet (the app has just started and Ollama has not
    // answered): a background run waits for it, a chat asks once more, before
    // either fails. A routine at 7 a.m. must not fail because it ran first.
    const known = (): boolean => { const id = pinned || this._activeModelId; return !!id && this._modelToProvider.has(id); };
    if (!known()) await this._awaitModels(runId ? MODEL_WAIT_BACKGROUND_MS : 0, known, signal);
    // A run set to a model that is not installed fails and says why; it used
    // to run on whatever model the chat had, without a word.
    if (pinned && !this._modelToProvider.has(pinned)) {
      throw new Error(`This run is set to the model '${pinned}', which is not installed. Install it, or choose another model for the run.`);
    }
    const modelId = pinned || this._activeModelId;
    if (!modelId) {
      throw new Error('No active model selected. Please select a model before sending a request.');
    }

    const providerId = this._modelToProvider.get(modelId);
    if (!providerId) {
      throw new Error(`No provider found for model '${modelId}'. The model may no longer be available.`);
    }

    const provider = this._providers.get(providerId);
    if (!provider) {
      throw new Error(`Provider '${providerId}' is no longer registered.`);
    }

    try {
      yield* this._viaBroker(provider, modelId, messages, options, signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // Request was cancelled — not an error
        return;
      }
      throw new Error(
        `Chat request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Send a chat request to a **specific model** without mutating the global
   * active-model state.
   *
   * This is the isolation-safe entry point used by the extension API bridge
   * (`parallx.lm.sendChatRequest`).  It resolves the provider for `modelId`
   * directly — no call to `setActiveModel`, no storage write, no streaming-
   * state reset, no `onDidChangeModels` event.  Multiple concurrent callers
   * (the chat runtime, extensions, inline AI) can therefore dispatch requests to
   * different models without interfering with each other.
   *
   * The existing `sendChatRequest(messages)` (no modelId) is preserved for
   * internal callers that operate on the UI-selected active model.
   */
  async *sendChatRequestForModel(
    modelId: string,
    messages: readonly IChatMessage[],
    options?: IChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<IChatResponseChunk> {
    if (!modelId) {
      throw new Error('No model ID provided.');
    }

    const providerId = this._modelToProvider.get(modelId);
    if (!providerId) {
      throw new Error(`No provider found for model '${modelId}'. The model may no longer be available.`);
    }

    const provider = this._providers.get(providerId);
    if (!provider) {
      throw new Error(`Provider '${providerId}' is no longer registered.`);
    }

    try {
      yield* this._viaBroker(provider, modelId, messages, options, signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      throw new Error(
        `Chat request failed for model '${modelId}': ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // ── Engine broker ──

  /** Every model call: the broker orders it (chat first) and may pause it. */
  private _viaBroker(
    provider: ILanguageModelProvider,
    modelId: string,
    messages: readonly IChatMessage[],
    options: IChatRequestOptions | undefined,
    signal: AbortSignal | undefined,
  ): AsyncIterable<IChatResponseChunk> {
    const runId = options?.engine?.runId;
    const tap = runId && this._callTap?.isBound(runId) ? this._callTap : undefined;
    // What the owner said to this run since its last call goes in as his.
    const sent = tap ? tap.messagesFor(runId!, messages) : messages;
    // Followed at the provider, ahead of the broker: a background call's
    // output is held back there until it is whole, and the words are wanted
    // as they come.
    return this._broker.request(
      { engine: provider.id, gated: provider.local === true, modelId, options, signal },
      (opts, sig) => tap
        ? followCall(provider.sendChatRequest(modelId, sent, opts, sig), tap, runId!)
        : provider.sendChatRequest(modelId, sent, opts, sig),
    );
  }

  private _callTap: IModelCallTap | undefined;

  /**
   * Whoever follows the model calls of the runs it is bound to (the
   * companion's Record): it may add the owner's words to a call, and is
   * handed the model's words as they stream.
   */
  setCallTap(tap: IModelCallTap | undefined): void { this._callTap = tap; }

  private _runModelResolver: ((runId: string) => string | undefined) | undefined;

  /** The model a run is pinned to (the chat service answers for its sessions). */
  setRunModelResolver(fn: ((runId: string) => string | undefined) | undefined): void {
    this._runModelResolver = fn;
  }

  getEngineBroker(): IModelEngineBroker {
    return this._broker;
  }

  /** The record of every model call (who, model, tokens, timings, outcome). */
  getCallLedger(): IModelCallLedger {
    return this._callLedger;
  }

  getEngineForModel(modelId: string): string | undefined {
    return this._modelToProvider.get(modelId);
  }

  /** Whether the model runs on this machine. */
  isModelLocal(modelId: string): boolean {
    return this._providers.get(this._modelToProvider.get(modelId) ?? '')?.local === true;
  }

  /** Route a provider call made outside this service (a pane holding the provider). */
  sendViaBroker(
    provider: ILanguageModelProvider,
    modelId: string,
    messages: readonly IChatMessage[],
    options?: IChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<IChatResponseChunk> {
    return this._viaBroker(provider, modelId, messages, options, signal);
  }

  // ── Provider Status ──

  async checkStatus(): Promise<IProviderStatus> {
    // Use the first provider (Ollama) for status check
    const provider = this._providers.values().next().value;
    if (!provider) {
      return { available: false, error: 'No language model provider registered.' };
    }
    try {
      return await provider.checkAvailability();
    } catch (err) {
      return {
        available: false,
        error: `Status check failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // ── Internal ──

  /** Ask the providers again, and keep asking every few seconds until `ready`, `waitMs` is up or `signal` aborts. */
  /** Whether the last listing lacked a provider's answer (Ollama still starting, or no provider yet). */
  private _unanswered = true;

  private async _awaitModels(waitMs: number, ready: () => boolean, signal?: AbortSignal): Promise<void> {
    const end = Date.now() + waitMs;
    for (;;) {
      if (this._providers.size) await this._refreshModels();
      // Every provider has answered: what is missing is not installed, and waiting will not bring it.
      if (ready() || !this._unanswered || Date.now() >= end || signal?.aborted) return;
      await new Promise((r) => setTimeout(r, MODEL_WAIT_STEP_MS));
    }
  }

  /** What the last refresh told: the models, the one in use, and whether a provider has yet to answer. */
  private _toldModels: string | undefined;

  /**
   * Tell of a refresh that changed something. One that found what the last one
   * found says nothing: a listener that asks for a model while there are none
   * starts a refresh itself, and the two would call each other without end.
   */
  private _tellModels(): void {
    const now = JSON.stringify([this._activeModelId ?? '', this._unanswered, this._cachedModels]);
    if (now === this._toldModels) return;
    this._toldModels = now;
    this._onDidChangeModels.fire();
  }

  private async _refreshModels(): Promise<void> {
    // Build the new list aside and swap it in at the end. Clearing the live
    // map first left it empty across the awaits below: a chat or background
    // request in that window found no provider for its model, and a pinned
    // run could be switched to another model.
    const allModels: ILanguageModelInfo[] = [];
    const modelToProvider = new Map<string, string>();
    let unanswered = false;

    for (const [providerId, provider] of this._providers) {
      try {
        const models = await provider.listModels();
        for (const model of models) {
          allModels.push(model);
          modelToProvider.set(model.id, providerId);
        }
      } catch {
        // A provider that fails to list this time keeps what it listed last
        // time: one dropped request must not make its models (and the active
        // model) vanish.
        unanswered = true;
        console.warn(`[LanguageModelsService] Failed to list models from provider '${providerId}'; keeping its previous list.`);
        for (const model of this._cachedModels) {
          if (this._modelToProvider.get(model.id) === providerId) {
            allModels.push(model);
            modelToProvider.set(model.id, providerId);
          }
        }
      }
    }

    this._modelToProvider = modelToProvider;
    this._cachedModels = allModels;
    this._unanswered = unanswered || this._providers.size === 0;

    // ── Active model fallback chain ──
    // 1. Keep current active model if it's still available
    if (this._activeModelId && this._modelToProvider.has(this._activeModelId)) {
      // Still valid. A model restored from storage was never probed (only
      // setActiveModel probes), so its capabilities and context length would
      // stay at the defaults ('completion', 4096): ask it now.
      this._probeActiveModel(this._activeModelId);
      this._tellModels();
      return;
    }

    // 2. Try the configured default model from AI Settings
    if (this._defaultModelId && this._modelToProvider.has(this._defaultModelId)) {
      this._activeModelId = this._defaultModelId;
      this._persistActiveModel();
      this._probeActiveModel(this._activeModelId);
      this._tellModels();
      return;
    }

    // 3. Fall back to first non-embedding model, or first model available
    if (allModels.length > 0) {
      const chatModel = allModels.find(m => !this._isEmbeddingModel(m));
      this._activeModelId = chatModel?.id ?? allModels[0].id;
      this._persistActiveModel();
      this._probeActiveModel(this._activeModelId);
    } else if (!unanswered) {
      // No models available — clear
      this._activeModelId = undefined;
      this._persistActiveModel();
    }
    // A provider that has not answered yet (Ollama still starting) leaves the
    // chosen model as it is: it is not forgotten, and comes back when it answers.

    this._tellModels();
  }

  /**
   * Heuristic: embedding models have 'embed' in their name or belong to
   * embedding-only model families (e.g. nomic-bert).
   */
  private _isEmbeddingModel(model: ILanguageModelInfo): boolean {
    const id = model.id.toLowerCase();
    const family = model.family.toLowerCase();
    return id.includes('embed') || family.includes('bert');
  }
}
