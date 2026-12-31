// apiFactory.ts — creates a per-tool, scoped API object
//
// The API factory is the composition root of the tool API boundary.
// It creates a fresh, frozen API object for each tool upon activation,
// wiring bridge implementations to internal shell services.
//
// Tools call `parallx.commands.registerCommand(...)` etc. — the factory
// ensures all such calls are scoped to the calling tool and tracked
// for cleanup.

import { IDisposable, toDisposable } from '../platform/lifecycle.js';
import { Emitter } from '../platform/events.js';
import { createUiApi, type UiApi } from './bridges/uiBridge.js';
import { createLmApi } from './bridges/languageModelBridge.js';
import { URI } from '../platform/uri.js';
import { ServiceCollection } from '../services/serviceCollection.js';
import {
  ICommandService,
  IContextKeyService,
  IKeybindingService,
  IEditorService,
  IEditorGroupService,
  IWorkspaceService,
  IWorkspaceBoundaryService,
  IFileService,
} from '../services/serviceTypes.js';
import { reservedKeyOwner } from '../services/keybindingUtils.js';
import type { ContextKeyValue } from '../context/contextKey.js';
import type { IToolDescription } from '../tools/toolManifest.js';
import type { ToolRegistry, IToolEntry } from '../tools/toolRegistry.js';
import type { StatusBarEntryAccessor } from '../services/serviceTypes.js';
import { StatusBarAlignment } from '../services/serviceTypes.js';
import { IAutonomySignalService } from '../services/autonomySignalService.js';
import { IActivityJournalService } from '../services/activityJournalService.js';
import type { INotificationService } from '../services/serviceTypes.js';
import { CommandsBridge } from './bridges/commandsBridge.js';
import { ViewsBridge } from './bridges/viewsBridge.js';
import { WindowBridge } from './bridges/windowBridge.js';
import { ContextBridge } from './bridges/contextBridge.js';
import { WorkspaceBridge } from './bridges/workspaceBridge.js';
import { FileSystemBridge } from './bridges/fileSystemBridge.js';
import { CapabilityFsBridge, type FsCapabilityMode } from './bridges/capabilityFsBridge.js';
import { EditorsBridge } from './bridges/editorsBridge.js';
import { createPlacesApi, type PlacesApi } from './bridges/placesBridge.js';
import { LanguageModelBridge } from './bridges/languageModelBridge.js';
import { ChatBridge } from './bridges/chatBridge.js';
import { IconsBridge } from './bridges/iconsBridge.js';
import { McpBridge, type IMcpInvokeToken, type IMcpInvokeResult, type IMcpToolInfo } from './bridges/mcpBridge.js';
import { BrowserAutomationBridge } from './bridges/browserAutomationBridge.js';
import { IBrowserAutomationService, type IBrowserAutomationHost, type IBrowserAutomationHostRegistration, type IBrowserAutomationToolSpec } from '../services/browserAutomationTypes.js';
import { CronBridge, type IExtensionCronJob } from './bridges/cronBridge.js';
import { ICronService } from '../openclaw/openclawCronService.js';
import { LinksBridge, type LinkContractInput } from './bridges/linksBridge.js';
import {
  WorkspaceGraphBridge,
  type GraphProvider,
} from './bridges/workspaceGraphBridge.js';
import { DashboardBridge, type WidgetTypeRegistration } from './bridges/dashboardBridge.js';
import { createHomeApi } from './homeApi.js';
import { createCompanionApi } from './companionApi.js';
import { CanvasBlocksBridge, createCanvasApi, type CanvasApi } from './bridges/canvasBlocksBridge.js';
import { createWorkApi, type WorkApi } from './bridges/workBridge.js'; import { createRecordsApi, createSheetsApi, type RecordsApi, type SheetsApi } from './bridges/sheetsBridge.js';
import { createFileActionsApi, type FileActionsApi } from './bridges/fileActionsBridge.js';
import { shownChatApi, type ShownChatApi } from '../services/shownChat.js';
import { createCanvasDatabasesApi } from './bridges/canvasDatabasesBridge.js';
import { registerContributedSlashCommand, registerContributedSkill, registerChatDropHandler, registerChatInputAction, currentChatInput, type ChatDropResult, type ChatInputBox, type ChatInputActionLook, type ContributedChatInputAction } from '../services/chatContributions.js'; import { registerAnswerForm, type AnswerForm } from '../ui/answerForms.js'; import { callToolAsApp } from '../services/appConnections.js';
import { parseSkillFrontmatter } from '../services/skillLoaderService.js';
import { ILinkResolverService, type LinkCheck, type LinkCheckOptions, type LinkContract, type LinkMetadata } from '../links/linkResolverService.js';
import type { ParsedLink } from '../links/parallxUri.js';
import type { IFileLocateResult } from '../services/fileLocator.js';
import type { IThemeService } from '../services/serviceTypes.js';
import { ThemeType } from '../theme/colorRegistry.js';
import type { ViewManager } from '../views/viewManager.js';
import type { ConfigurationService } from '../configuration/configurationService.js';
import type { CommandContributionProcessor } from '../contributions/commandContribution.js';
import type { ViewContributionProcessor } from '../contributions/viewContribution.js';
import {
  ILanguageModelsService,
  IChatAgentService,
  ILanguageModelToolsService,
} from '../services/chatTypes.js';
import { ICanvasPageQueryService } from '../services/serviceTypes.js';
import { createToolEnv, type ToolEnv } from './envApi.js'; import { currentTextPlace, type ITextPlace } from '../ui/textPlace.js';

// ─── API Dependencies ────────────────────────────────────────────────────────

/**
 * Dependencies the factory needs to wire all bridges.
 * Gathered from the DI container and passed in.
 */
export interface ApiFactoryDependencies {
  readonly services: ServiceCollection;
  readonly viewManager: ViewManager;
  readonly toolRegistry: ToolRegistry;
  readonly notificationService: INotificationService;
  readonly workbenchContainer: HTMLElement | undefined;
  readonly configurationService?: ConfigurationService;
  readonly commandContributionProcessor?: CommandContributionProcessor;
  readonly viewContributionProcessor?: ViewContributionProcessor;
  /** ActivityBarPart badge host for parallx.views.setBadge(). */
  readonly badgeHost?: { setBadge(iconId: string, badge: { count?: number; dot?: boolean } | undefined): void };
  /** StatusBarPart for parallx.window.createStatusBarItem(). */
  readonly statusBarPart?: import('../services/serviceTypes.js').IStatusBarPart;
  /** ThemeService for parallx.window.activeColorTheme / onDidChangeActiveColorTheme. */
  readonly themeService?: IThemeService;
  /** ToolEnablementService for parallx.tools.isEnabled/setEnabled/onDidChangeEnablement. */
  readonly toolEnablementService?: import('../tools/toolEnablement.js').IToolEnablementService;
  /**
   * Late-bound callback: handle tool installation from .plx file.
   * Set by the workbench after all services are wired.
   */
  onToolInstalled?: (toolPath: string, manifest: any) => Promise<{ toolId: string }>;
  /**
   * Late-bound callback: handle tool uninstallation.
   * Set by the workbench after all services are wired.
   */
  onToolUninstalled?: (toolId: string) => Promise<void>;
}

// ─── API Shape ───────────────────────────────────────────────────────────────

/**
 * The shape of the frozen API object given to each tool.
 * Matches the public `parallx` namespace from parallx.d.ts.
 */
export interface ParallxApiObject {
  readonly views: {
    registerViewProvider(viewId: string, provider: { createView(container: HTMLElement): IDisposable }, options?: { name?: string; icon?: string; defaultContainerId?: string; when?: string }): IDisposable;
    setBadge(containerId: string, badge: { count?: number; dot?: boolean } | undefined): void;
    onDidPressContainer(containerId: string, listener: () => void): IDisposable;
  };
  /** The app's widgets, formatters and the scene, for extensions (see parallx.d.ts `ui` namespace). */
  readonly ui: UiApi;
  /** Register keybindings into the single workbench dispatcher (see `keybindings` namespace). */
  readonly keybindings: {
    register(key: string, commandId: string, when?: string): IDisposable;
  };
  readonly commands: {
    registerCommand(id: string, handler: (...args: unknown[]) => unknown | Promise<unknown>): IDisposable;
    executeCommand<T = unknown>(id: string, ...args: unknown[]): Promise<T>;
    getCommands(): Promise<string[]>;
  };
  /**
   * Autonomy surface. `signal(...)` lets an extension surface something it
   * noticed in the data it processes (a budget exceeded, a sync failed) to the
   * heartbeat, which folds it into its next app-awareness review. Returns true
   * if the signal was accepted, false if it was malformed/empty (dropped).
   */
  readonly autonomy: {
    signal(signal: { source?: string; kind?: string; title: string; detail?: string; severity?: 'info' | 'warn' | 'urgent' }): boolean;
  };
  /** The app's common activity language — narrate user actions in your UI. */
  readonly activity: {
    note(verb: string, object: string, detail?: string): boolean;
  };
  readonly window: { currentTextPlace(): ITextPlace | undefined;
    showInformationMessage(message: string, ...actions: { title: string; isCloseAffordance?: boolean }[]): Promise<{ title: string } | undefined>;
    showWarningMessage(message: string, ...actions: { title: string; isCloseAffordance?: boolean }[]): Promise<{ title: string } | undefined>;
    showErrorMessage(message: string, ...actions: { title: string; isCloseAffordance?: boolean }[]): Promise<{ title: string } | undefined>;
    showInputBox(options?: { prompt?: string; value?: string; placeholder?: string; password?: boolean }): Promise<string | undefined>;
    showQuickPick(items: readonly { label: string; description?: string; detail?: string; picked?: boolean }[], options?: { placeholder?: string; canPickMany?: boolean; matchOnDescription?: boolean; confirmLabel?: string }): Promise<any>;
    showConfirmModal(options: { message: string; detail?: string; confirmLabel?: string; cancelLabel?: string | null; danger?: boolean }): Promise<boolean>;
    createOutputChannel(name: string): IDisposable & { name: string; append(v: string): void; appendLine(v: string): void; clear(): void; show(): void; hide(): void };
    createStatusBarItem(alignment?: number, priority?: number): {
      alignment: number; priority: number;
      text: string; tooltip: string | undefined; command: string | undefined; name: string | undefined;
      show(): void; hide(): void; dispose(): void;
    };
    readonly activeColorTheme: { kind: number };
    readonly onDidChangeActiveColorTheme: (listener: (e: { kind: number }) => void) => IDisposable;
    /**
     * Initiate a native OS drag-and-drop so the user can drop files
     * into external apps (Discord, browser, file managers, etc.).
     * Must be called synchronously from a `dragstart` event handler.
     * Resolves once the drag has been handed off to the OS; the promise
     * does NOT track drop success.
     *
     * @param filePaths Absolute path(s) to the file(s) being dragged.
     * @param iconDataUrl Optional data URL (PNG/JPEG) used as the drag image.
     */
    startDrag(filePaths: string | readonly string[], iconDataUrl?: string): Promise<void>;
  };
  readonly context: {
    createContextKey<T extends ContextKeyValue>(name: string, defaultValue: T): { key: string; get(): T; set(value: T): void; reset(): void };
    getContextValue(name: string): ContextKeyValue;
  };
  readonly workspace: {
    getConfiguration(section?: string): { get<T>(key: string, defaultValue?: T): T | undefined; has(key: string): boolean };
    readonly onDidChangeConfiguration: (listener: (e: { affectsConfiguration(section: string): boolean }) => void) => IDisposable;
    readonly workspaceFolders: readonly { uri: string; name: string; index: number }[] | undefined;
    getWorkspaceFolder(uri: string): { uri: string; name: string; index: number } | undefined;
    readonly onDidChangeWorkspaceFolders: (listener: (e: { added: readonly { uri: string; name: string; index: number }[]; removed: readonly { uri: string; name: string; index: number }[] }) => void) => IDisposable;
    readonly onDidChangeWorkspace: (listener: (e: { id: string; name: string } | undefined) => void) => IDisposable;
    readonly onDidRename: (listener: (name: string) => void) => IDisposable;
    readonly onDidFilesChange: (listener: (events: { type: number; uri: string }[]) => void) => IDisposable;
    readonly name: string | undefined;
    getCanvasPages(): Promise<{ id: string; parentId: string | null; title: string; icon: string | null; isFavorited: boolean; isArchived: boolean; createdAt: string; updatedAt: string }[]>;
    getCanvasPageTree(): Promise<{ id: string; parentId: string | null; title: string; icon: string | null; isFavorited: boolean; isArchived: boolean; createdAt: string; updatedAt: string; children: any[] }[]>;
    readonly onDidChangeCanvasPages: (listener: (e: { kind: string; pageId: string; page?: { id: string; parentId: string | null; title: string; icon: string | null; isFavorited: boolean; isArchived: boolean; createdAt: string; updatedAt: string } }) => void) => IDisposable;
    readonly onDidMoveFiles: (listener: (moves: readonly { readonly from: string; readonly to: string }[]) => void) => IDisposable;
    listFiles(maxFiles?: number): Promise<{ uri: string; name: string; relativePath: string; folder: string }[]>;
    readonly fs: {
      readFile(uri: string): Promise<{ content: string; encoding: string }>;
      writeFile(uri: string, content: string): Promise<void>;
      stat(uri: string): Promise<{ type: number; size: number; mtime: number }>;
      readdir(uri: string): Promise<{ name: string; type: number }[]>;
      exists(uri: string): Promise<boolean>;
      rename(source: string, target: string): Promise<void>;
      delete(uri: string, options?: { recursive?: boolean; useTrash?: boolean }): Promise<void>;
      mkdir(uri: string): Promise<void>;
      /** How a file is addressed and, given a quote, every spot it occurs (PDF page, text line, spreadsheet cell). */
      locate(uri: string, quote?: string): Promise<IFileLocateResult>;
    } | undefined;
  };
  readonly editors: ReturnType<EditorsBridge['api']>; // the bridge's own shape, declared once
  readonly places: PlacesApi; // a tool's screens in its one tab (bridges/placesBridge.ts)
  readonly links: {
    register(contract: LinkContractInput): IDisposable;
    open(uri: string): Promise<boolean>;
    mint(segment: string, path: string | readonly string[], params?: Record<string, string | number | undefined | null>): string;
    parse(uri: string): ParsedLink | null;
    allContracts(): readonly LinkContract[];
    resolveMetadata(uri: string): Promise<LinkMetadata | null>;
    verify(uri: string, options?: LinkCheckOptions): Promise<LinkCheck>;
    onDidChangeContracts(listener: () => void): IDisposable;
  };
  readonly workspaceGraph: {
    /** Register a data provider that contributes nodes/edges to the workspace graph. */
    registerProvider(provider: GraphProvider): IDisposable;
    /** Signal that one of this tool's providers has updated data. */
    notifyChange(): void;
    /** Subscribe to global graph-data changes (any provider added/removed/changed). */
    onDidChange(listener: () => void): IDisposable;
    /** Return all currently-registered providers across every tool. */
    getAll(): readonly GraphProvider[];
  };
  readonly dashboard: {
    /**
     * Contribute a dashboard widget type. typeIds are namespaced under the
     * contributing tool's id (`<toolId>.<name>`). Registration is
     * activation-order independent — the dashboard picks up contributions
     * whenever it activates. Returns a disposable that deregisters.
     */
    registerWidgetType<TConfig = Record<string, unknown>>(registration: WidgetTypeRegistration<TConfig>): IDisposable;
    /** Metadata snapshot of every contributed widget type, across all tools. */
    listWidgetTypes(): readonly import('./bridges/dashboardBridge.js').WidgetTypeDescriptor[];
  };
  /** Home: a tool's recent items and how to search and open them (services/homeSources.ts). Gone when the tool stops. */
  readonly home: ReturnType<typeof createHomeApi>;
  readonly companion: ReturnType<typeof createCompanionApi>;
  readonly canvas: CanvasApi;
  /** Time worked: the core's clock, and the providers that report work by day and group (bridges/workBridge.ts). */
  readonly work: WorkApi; readonly sheets: SheetsApi; readonly records: RecordsApi; // a sheet in a tool's own pane, a practice record to take over (bridges/sheetsBridge.ts)
  /** What a tool can do with a file: offered by the tools that take files in, asked by the tools that show files (bridges/fileActionsBridge.ts). */
  readonly fileActions: FileActionsApi;
  readonly tools: {
    /** Fires when a tool starts or stops (turned on or off). */
    onDidChange(listener: () => void): IDisposable;
    getAll(): { id: string; name: string; version: string; publisher: string; description: string; isBuiltin: boolean; toolPath: string; state: string; activationEvents: readonly string[]; contributes: Record<string, unknown> }[];
    getById(id: string): { id: string; name: string; version: string; publisher: string; description: string; isBuiltin: boolean; toolPath: string; state: string; activationEvents: readonly string[]; contributes: Record<string, unknown> } | undefined;
    isEnabled(toolId: string): boolean;
    setEnabled(toolId: string, enabled: boolean): Promise<void>;
    onDidChangeEnablement: (listener: (e: { toolId: string; enabled: boolean }) => void) => IDisposable;
    /** Install a tool from a .plx package file. Opens a native file dialog. */
    installFromFile(): Promise<{ toolId: string } | { error: string } | { canceled: true }>;
    /** Install an extension from its manifest and files (an assistant-written draft the person reviewed). */
    installFromDraft(draft: { manifest: Record<string, unknown>; files: Record<string, string> }): Promise<{ toolId: string } | { error: string }>;
    /** Uninstall an external tool by ID. */
    uninstall(toolId: string): Promise<void>;
    /** Fires when a tool is installed. */
    onDidInstallTool: (listener: (e: { toolId: string }) => void) => IDisposable;
    /** Fires when a tool is uninstalled. */
    onDidUninstallTool: (listener: (e: { toolId: string }) => void) => IDisposable;
    /** Fires when the set of registered tools changes (registration or unregistration). */
    onDidChangeTools: (listener: () => void) => IDisposable;
  };
  readonly env: ToolEnv;
  readonly services: {
    /**
     * Get a DI service instance by its ServiceIdentifier.
     * Throws if the service is not registered.
     */
    get<T>(id: { readonly id: string }): T;
    /** Check if a DI service is registered. */
    has(id: { readonly id: string }): boolean;
    /**
     * Register a pre-built service instance.
     *
     * BUILT-IN PRIVILEGE (Phase D Decision 1, 2026-08-29): external tools
     * may read services but not register them — an external write here
     * could silently overwrite a core service. Throws for external tools.
     */
    registerInstance<T>(id: { readonly id: string }, instance: T): void;
  };
  readonly icons: {
    getIcon(id: string): string;
    hasIcon(id: string): boolean;
    getAllIconIds(): string[];
    createIconHtml(id: string, size?: number): string;
    getFileTypeIcon(ext: string): string;
  };
  readonly lm: {
    getModels(): Promise<readonly { id: string; displayName: string; family: string; parameterSize: string; quantization: string; contextLength: number; capabilities: readonly string[] }[]>;
    getModelInfo(modelId: string): Promise<{ id: string; displayName: string; family: string; parameterSize: string; quantization: string; contextLength: number; defaultContext?: number; capabilities: readonly string[] }>;
    getActiveModel(): string | undefined; releaseLocalModels(): Promise<readonly string[]>;
    sendChatRequest(modelId: string, messages: readonly { role: string; content: string }[], options?: Record<string, unknown>, signal?: AbortSignal): AsyncIterable<{ content: string; done: boolean }>;
    registerProvider(provider: { id: string; displayName: string; getModels(): Promise<unknown[]>; checkStatus(): Promise<unknown>; sendChatRequest(...args: unknown[]): AsyncIterable<unknown>; getModelInfo(id: string): Promise<unknown> }): IDisposable;
    onDidChangeModels: (listener: () => void) => IDisposable;
    parseJson(text: string): Record<string, unknown> | unknown[] | null;
  } | undefined;
  readonly chat: {
    createChatParticipant(id: string, handler: (...args: unknown[]) => Promise<unknown>): IDisposable & { id: string; displayName: string; description: string; iconPath?: string; commands: { name: string; description: string }[] };
    registerTool(name: string, tool: { description: string; parameters: Record<string, unknown>; handler: (args: Record<string, unknown>, token: unknown) => Promise<{ content: string; isError?: boolean }>; requiresConfirmation: boolean; reachesNetwork?: boolean; untrustedOutput?: boolean; profiles?: readonly ('readonly' | 'standard')[] }): IDisposable;
    /** A chat slash command (`/name <input>` sends promptTemplate with {input} filled). */
    registerSlashCommand(cmd: { name: string; description: string; promptTemplate: string }): IDisposable;
    /** A skill (SKILL.md content), offered beside the workspace's own skills. */
    registerSkill(content: string): IDisposable;
    /**
     * A handler for this tool's own drag type dropped on the chat input: the
     * input accepts the drag, and when the drop carried no file it could
     * attach, `resolve` says what to attach (`paths`) or what to tell the user.
     */
    registerDropHandler(handler: { mimeType: string; resolve(data: string): ChatDropResult | undefined | Promise<ChatDropResult | undefined> }): IDisposable;
    registerInputAction(action: Omit<ContributedChatInputAction, 'ownerToolId'>): IDisposable & { update(look: ChatInputActionLook): void }; currentInput(): ChatInputBox | undefined; // a button beside Send, and the chat box used last
    registerAnswerForm(form: Omit<AnswerForm, 'ownerToolId'>): IDisposable;
    /** Use another tool (its chat tool name), with the person's permission: resolves { content, data } or rejects with why not. */
    invokeTool(name: string, args?: Record<string, unknown>): Promise<{ content: string; data?: unknown }>;
  } & ShownChatApi | undefined;
  /** Per-extension isolated database (external extensions only). */
  readonly database: {
    open(): Promise<{ error: null; dbPath: string } | { error: { code: string; message: string } }>;
    close(): Promise<{ error: null } | { error: { code: string; message: string } }>;
    migrate(migrationsDir: string): Promise<{ error: null } | { error: { code: string; message: string } }>;
    run(sql: string, params?: unknown[]): Promise<{ error: null; changes: number; lastInsertRowid: number } | { error: { code: string; message: string } }>;
    get(sql: string, params?: unknown[]): Promise<{ error: null; row: Record<string, unknown> | null } | { error: { code: string; message: string } }>;
    all(sql: string, params?: unknown[]): Promise<{ error: null; rows: Record<string, unknown>[] } | { error: { code: string; message: string } }>;
    isOpen(): Promise<{ isOpen: boolean }>;
    runTransaction(operations: { type: 'run' | 'get' | 'all'; sql: string; params?: unknown[] }[]): Promise<{ error: null; results: unknown[] } | { error: { code: string; message: string } }>;
  } | undefined;
  /**
   * MCP tool invocation surface.
   * Wraps {@link ILanguageModelToolsService} to invoke MCP-namespaced tools
   * (`mcp__<serverId>__<toolName>`). Undefined when the service is unavailable.
   */
  readonly mcp: {
    invokeTool(toolName: string, args: Record<string, unknown>, token?: IMcpInvokeToken): Promise<IMcpInvokeResult>;
    listTools(): readonly IMcpToolInfo[];
  } | undefined;
  /** Browser automation host (docs/BROWSER_AGENT_IMPLEMENTATION_CONTRACT.md). The Browser extension only. */
  readonly browser: {
    registerAutomationHost(host: IBrowserAutomationHost, tools: readonly IBrowserAutomationToolSpec[]): IBrowserAutomationHostRegistration;
  } | undefined;
  /**
   * Cron scheduling surface.
   * Idempotent upsert by stable extension-owned id. Undefined when
   * {@link ICronService} is not registered.
   */
  readonly cron: {
    upsertJob(job: IExtensionCronJob): void;
    removeJob(id: string): boolean;
  } | undefined;

  /**
   * Request a scoped capability handle.
   * Extensions must declare the capability in their manifest under `capabilities`.
   *
   * Currently only `'fs'` is supported.
   *
   * @param capability  The capability to request (currently only `'fs'`).
   * @param opts        Scope/mode options (must match or be a subset of manifest declaration).
   * @returns A scoped handle with the same interface as `api.workspace.fs`.
   */
  requestCapability(
    capability: 'fs',
    opts?: { scope?: 'extension-data' | 'workspace-read' | 'workspace-files'; modes?: readonly ('read' | 'write')[] },
  ): {
    readFile(uri: string): Promise<{ content: string; encoding: string }>;
    writeFile(uri: string, content: string): Promise<void>;
    stat(uri: string): Promise<{ type: number; size: number; mtime: number }>;
    readdir(uri: string): Promise<{ name: string; type: number }[]>;
    exists(uri: string): Promise<boolean>;
    rename(source: string, target: string): Promise<void>;
    delete(uri: string): Promise<void>;
    mkdir(uri: string): Promise<void>;
  };
}

// ─── Global Tool Lifecycle Emitters ──────────────────────────────────────────
// These are module-level singletons so every tool's API shares the same
// emitters.  When any tool installs/uninstalls, ALL subscribers are notified.
const _globalToolInstallEmitter = new Emitter<{ toolId: string }>();
const _globalToolUninstallEmitter = new Emitter<{ toolId: string }>();

// ─── API Factory ─────────────────────────────────────────────────────────────

/**
 * Create a fresh, scoped, frozen API object for a tool.
 *
 * Every method is bound to the tool's ID and tracked for cleanup.
 * The returned object is `Object.freeze()`d to prevent monkey-patching.
 *
 * @param toolDescription The validated tool description.
 * @param deps Shell service dependencies.
 * @returns The frozen API object and a dispose function that cleans up all bridges.
 */
export function createToolApi(
  toolDescription: IToolDescription,
  deps: ApiFactoryDependencies,
): { api: ParallxApiObject; dispose: () => void } {
  const toolId = toolDescription.manifest.id;
  const subscriptions: IDisposable[] = [];
  const keep = <T extends IDisposable>(d: T): T => { subscriptions.push(d); return d; };
  // An extension the main process unpacked (a .plx or a reviewed draft): the workbench registers it.
  const registerInstalled = async (result: { error?: string | null; toolId?: string; toolPath?: string; manifest?: unknown }): Promise<{ toolId: string } | { error: string }> => {
    if (result?.error || !result?.toolId) return { error: result?.error || 'The extension could not be installed.' };
    if (!deps.onToolInstalled) return { error: 'Tool install handler not wired' };
    try {
      await deps.onToolInstalled(result.toolPath as string, result.manifest as never);
      _globalToolInstallEmitter.fire({ toolId: result.toolId });
      return { toolId: result.toolId };
    } catch (err: unknown) {
      return { error: `Registration failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  };

  // Per-tool subscriptions to global emitters are tracked for cleanup.
  // The emitters themselves are module-level singletons (see above).

  // ── Resolve services ──
  const commandService = deps.services.has(ICommandService)
    ? deps.services.get(ICommandService)
    : undefined;

  const contextKeyService = deps.services.has(IContextKeyService)
    ? deps.services.get(IContextKeyService)
    : undefined;

  const keybindingService = deps.services.has(IKeybindingService)
    ? deps.services.get(IKeybindingService)
    : undefined;

  const editorService = deps.services.has(IEditorService)
    ? deps.services.get(IEditorService)
    : undefined;

  const workspaceService = deps.services.has(IWorkspaceService)
    ? deps.services.get(IWorkspaceService)
    : undefined;

  const fileService = deps.services.has(IFileService)
    ? deps.services.get(IFileService)
    : undefined;

  const workspaceBoundaryService = deps.services.has(IWorkspaceBoundaryService)
    ? deps.services.get(IWorkspaceBoundaryService)
    : undefined;

  const activityJournal = deps.services.has(IActivityJournalService)
    ? deps.services.get(IActivityJournalService)
    : undefined;
  const autonomySignalService = deps.services.has(IAutonomySignalService)
    ? deps.services.get(IAutonomySignalService)
    : undefined;

  // ── Create bridges ──
  const commandsBridge = commandService
    ? new CommandsBridge(toolId, commandService as any, subscriptions, deps.commandContributionProcessor)
    : undefined;

  const viewsBridge = new ViewsBridge(toolId, deps.viewManager, subscriptions, deps.viewContributionProcessor, deps.badgeHost);

  const windowBridge = new WindowBridge(
    toolId,
    deps.notificationService,
    deps.workbenchContainer,
    subscriptions,
  );

  const contextBridge = contextKeyService
    ? new ContextBridge(toolId, contextKeyService, subscriptions)
    : undefined;

  const workspaceBridge = new WorkspaceBridge(
    toolId,
    subscriptions,
    deps.configurationService,
    workspaceService as any,
    fileService as any,
    () => deps.services.has(ICanvasPageQueryService)
      ? deps.services.get<ICanvasPageQueryService>(ICanvasPageQueryService)
      : undefined,
  );

  // FileSystemBridge — scoped filesystem access for workspace.fs
  const fileSystemBridge = (fileService && workspaceService)
    ? new FileSystemBridge(
        toolId,
        fileService as any,
        () => (workspaceService as any).folders.map((f: { uri: import('../platform/uri.js').URI }) => f.uri),
        workspaceBoundaryService as any,
      )
    : undefined;

  const editorGroupService = deps.services.has(IEditorGroupService)
    ? deps.services.get(IEditorGroupService)
    : undefined;
  const editorsBridge = new EditorsBridge(toolId, editorService, subscriptions, editorGroupService);

  // AI chat bridges (M9 Cap 8)
  const languageModelsService = deps.services.has(ILanguageModelsService)
    ? deps.services.get<import('../services/chatTypes.js').ILanguageModelsService>(ILanguageModelsService)
    : undefined;

  const chatAgentService = deps.services.has(IChatAgentService)
    ? deps.services.get<import('../services/chatTypes.js').IChatAgentService>(IChatAgentService)
    : undefined;

  const languageModelToolsService = deps.services.has(ILanguageModelToolsService)
    ? deps.services.get<import('../services/chatTypes.js').ILanguageModelToolsService>(ILanguageModelToolsService)
    : undefined;

  const iconsBridge = new IconsBridge();

  const languageModelBridge = languageModelsService
    ? new LanguageModelBridge(toolId, languageModelsService, subscriptions)
    : undefined;

  const chatBridge = chatAgentService
    ? new ChatBridge(toolId, chatAgentService, languageModelToolsService, subscriptions)
    : undefined;

  // MCP & Cron bridges. Undefined when underlying services absent.
  const mcpBridge = languageModelToolsService
    ? new McpBridge(toolId, languageModelToolsService)
    : undefined;

  // Browser automation host: parallx.browser only; tied to its subscriptions.
  const browserAutomationBridge = BrowserAutomationBridge.isHostTool(toolId) && deps.services.has(IBrowserAutomationService)
    ? new BrowserAutomationBridge(toolId, deps.services.get<import('../services/browserAutomationTypes.js').IBrowserAutomationService>(IBrowserAutomationService), subscriptions)
    : undefined;

  const cronBridge = deps.services.has(ICronService)
    ? new CronBridge(toolId, deps.services.get<import('../openclaw/openclawCronService.js').CronService>(ICronService))
    : undefined;

  // Links / unified citation linking. Shared workbench service.
  const linkResolverService = deps.services.has(ILinkResolverService)
    ? deps.services.get<ILinkResolverService>(ILinkResolverService)
    : undefined;
  const linksBridge = new LinksBridge(toolId, linkResolverService, subscriptions);

  // M66+ — Workspace graph contributor API. Pure registry; no service needed.
  const workspaceGraphBridge = new WorkspaceGraphBridge(toolId, subscriptions);
  subscriptions.push(workspaceGraphBridge);

  // Dashboard widget contribution API. Pure hub; the dashboard tool
  // mirrors it into its registry, so registration order doesn't matter.
  const dashboardBridge = new DashboardBridge(toolId, subscriptions);
  subscriptions.push(dashboardBridge);

  // Page blocks a tool brings to the canvas while it runs. Pure hub.
  const canvasBlocksBridge = new CanvasBlocksBridge(toolId, toolDescription.manifest.name || toolId, subscriptions);
  subscriptions.push(canvasBlocksBridge);

  // ── Build API object ──
  const api: ParallxApiObject = {
    views: Object.freeze({
      registerViewProvider: (viewId, provider, options) =>
        viewsBridge.registerViewProvider(viewId, provider, options),
      setBadge: (containerId, badge) =>
        viewsBridge.setBadge(containerId, badge),
      onDidPressContainer: (containerId, listener) => viewsBridge.onDidPressContainer(containerId, listener),
    }),

    ui: createUiApi(),

    // Keybindings feed the SAME single dispatcher the built-in workbench uses.
    // Prefer this (or manifest `contributes.keybindings`) over attaching your own
    // document keydown listener — scope with a `when` clause (e.g.
    // `activeEditor == 'my-editor'`, `focusedView == 'my-view'`) so keys route to
    // your surface only when it's focused, with no cross-surface conflicts.
    keybindings: Object.freeze({
      register: (key: string, commandId: string, when?: string): IDisposable => {
        if (!keybindingService) return { dispose() { /* no service */ } };
        // Same reserved-key guard as the manifest path: a core shortcut can't be
        // silently shadowed by an extension pointing it at another command.
        const owner = reservedKeyOwner(key);
        if (owner && owner !== commandId) {
          console.warn(`[api.keybindings] "${key}" from "${toolId}" → "${commandId}" ignored: reserved for "${owner}".`);
          return { dispose() { /* rejected */ } };
        }
        return keybindingService.registerKeybinding(key, commandId, when, `ext:${toolId}`);
      },
    }),

    commands: Object.freeze({
      registerCommand: (id, handler) => {
        if (!commandsBridge) throw new Error('CommandService not available');
        return commandsBridge.registerCommand(id, handler);
      },
      executeCommand: <T = unknown>(id: string, ...args: unknown[]) => {
        if (!commandsBridge) throw new Error('CommandService not available');
        return commandsBridge.executeCommand<T>(id, ...args);
      },
      getCommands: () => {
        if (!commandsBridge) throw new Error('CommandService not available');
        return commandsBridge.getCommands();
      },
    }),

    autonomy: Object.freeze({
      // Drops cleanly (returns false) when the autonomy bus isn't present, so
      // extensions can call this unconditionally.
      signal: (signal) => autonomySignalService?.signal(signal) ?? false,
    }),

    activity: Object.freeze({
      // The app's common activity language. Extensions narrate their own UI
      // ("selected 12 photos", "started GIF export") here — the actor is
      // STAMPED with this tool's id by the closure, never self-reported, so
      // journal attribution can't be spoofed. No-op when the journal is absent.
      note: (verb: string, object: string, detail?: string) => {
        try {
          activityJournal?.note({
            actor: `ext:${toolId}`,
            source: `ext:${toolId}`,
            verb,
            object,
            detail,
          });
          return true;
        } catch { return false; }
      },
    }),

    window: Object.freeze({
      showInformationMessage: (msg, ...actions) => windowBridge.showInformationMessage(msg, ...actions),
      showWarningMessage: (msg, ...actions) => windowBridge.showWarningMessage(msg, ...actions),
      showErrorMessage: (msg, ...actions) => windowBridge.showErrorMessage(msg, ...actions),
      showInputBox: (options) => windowBridge.showInputBox(options),
      showQuickPick: (items, options) => windowBridge.showQuickPick(items, options), currentTextPlace: () => currentTextPlace() ?? undefined,
      showConfirmModal: (options) => windowBridge.showConfirmModal(options),
      createOutputChannel: (name) => windowBridge.createOutputChannel(name),
      createStatusBarItem: (alignment?: number, priority?: number) => {
        const sbPart = deps.statusBarPart;
        // Map public enum (1=Left, 2=Right) to internal enum.
        const internalAlignment = alignment === 2
          ? StatusBarAlignment.Right
          : StatusBarAlignment.Left;
        const prio = priority ?? 0;
        const itemId = `${toolId}.statusbar.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;

        let _text = '';
        let _tooltip: string | undefined;
        let _command: string | undefined;
        let _name: string | undefined;
        let _iconSvg: string | undefined;
        let _htmlElement: HTMLElement | undefined;
        let _visible = false;
        let _accessor: StatusBarEntryAccessor | undefined;

        const item = {
          get alignment() { return alignment === 2 ? 2 : 1; },
          get priority() { return prio; },
          get text() { return _text; },
          set text(v: string) {
            _text = v;
            if (_visible && _accessor) _accessor.update({ text: v });
          },
          get tooltip() { return _tooltip; },
          set tooltip(v: string | undefined) {
            _tooltip = v;
            if (_visible && _accessor) _accessor.update({ tooltip: v });
          },
          get command() { return _command; },
          set command(v: string | undefined) {
            _command = v;
            if (_visible && _accessor) _accessor.update({ command: v });
          },
          get name() { return _name; },
          set name(v: string | undefined) { _name = v; },
          get iconSvg() { return _iconSvg; },
          set iconSvg(v: string | undefined) {
            _iconSvg = v;
            if (_visible && _accessor) _accessor.update({ iconSvg: v });
          },
          get htmlElement() { return _htmlElement; },
          set htmlElement(v: HTMLElement | undefined) { _htmlElement = v; },
          show() {
            if (_visible || !sbPart) return;
            _visible = true;
            _accessor = sbPart.addEntry({
              id: itemId,
              text: _text,
              alignment: internalAlignment,
              priority: prio,
              tooltip: _tooltip,
              command: _command,
              name: _name,
              iconSvg: _iconSvg,
              htmlElement: _htmlElement,
            });
            // NOT pushed to subscriptions — lifecycle is managed by show/hide/dispose
          },
          hide() {
            if (!_visible || !_accessor) return;
            _visible = false;
            _accessor.dispose();
            _accessor = undefined;
          },
          dispose() {
            item.hide();
          },
        };
        return item;
      },
      get activeColorTheme() {
        const ts = deps.themeService;
        if (!ts) return { kind: 1 }; // fallback: Dark
        return { kind: _themeTypeToKind(ts.activeTheme.type) };
      },
      onDidChangeActiveColorTheme: (listener: (e: { kind: number }) => void) => {
        const ts = deps.themeService;
        if (!ts) return { dispose() {} };
        return ts.onDidChangeTheme((theme) => {
          listener({ kind: _themeTypeToKind(theme.type) });
        });
      },
      startDrag: async (filePaths, iconDataUrl) => {
        const bridge = (globalThis as any).parallxElectron;
        if (!bridge || typeof bridge.startDrag !== 'function') {
          throw new Error('[parallx.window.startDrag] Electron bridge not available');
        }
        const res = await bridge.startDrag({ filePaths, iconDataUrl });
        if (res && res.error) throw new Error(`[parallx.window.startDrag] ${res.error}`);
      },
    }),

    context: Object.freeze({
      createContextKey: (name, defaultValue) => {
        if (!contextBridge) throw new Error('ContextKeyService not available');
        return contextBridge.createContextKey(name, defaultValue);
      },
      getContextValue: (name) => {
        if (!contextBridge) throw new Error('ContextKeyService not available');
        return contextBridge.getContextValue(name);
      },
    }),

    workspace: Object.freeze({
      getConfiguration: (section) => workspaceBridge.getConfiguration(section),
      onDidChangeConfiguration: workspaceBridge.onDidChangeConfiguration,
      get workspaceFolders() { return workspaceBridge.workspaceFolders; },
      getWorkspaceFolder: (uri: string) => workspaceBridge.getWorkspaceFolder(uri),
      onDidChangeWorkspaceFolders: workspaceBridge.onDidChangeWorkspaceFolders,
      onDidChangeWorkspace: workspaceBridge.onDidChangeWorkspace,
      onDidRename: workspaceBridge.onDidRename,
      onDidFilesChange: workspaceBridge.onDidFilesChange,
      get name() { return workspaceBridge.name; },
      getCanvasPages: () => workspaceBridge.getCanvasPages(),
      getCanvasPageTree: () => workspaceBridge.getCanvasPageTree(),
      onDidChangeCanvasPages: workspaceBridge.onDidChangeCanvasPages,
      onDidMoveFiles: workspaceBridge.onDidMoveFiles,
      listFiles: (maxFiles?: number) => workspaceBridge.listFiles(maxFiles),
      get fs() {
        if (!fileSystemBridge) return undefined;
        const manifest = toolDescription.manifest;
        // Extensions declaring capabilities.fs get a scoped handle via requestCapability().
        // Withdraw the workspace-wide fs surface to enforce the capability boundary.
        if (manifest.capabilities?.fs) return undefined;
        // Log a deprecation warning for extensions that use api.workspace.fs without
        // declaring it in their manifest or opting in to legacy mode.
        if (!manifest.legacy && !toolDescription.isBuiltin) {
          console.warn(
            `[M67] Tool "${toolId}" uses api.workspace.fs without declaring capabilities.fs or legacy:true in its manifest.`,
          );
        }
        return {
          readFile: async (uriStr: string) => {
            const file = await fileSystemBridge.read(URI.parse(uriStr));
            return { content: file.content, encoding: file.encoding };
          },
          writeFile: async (uriStr: string, content: string) => {
            await fileSystemBridge.writeFile(URI.parse(uriStr), content);
          },
          stat: async (uriStr: string) => {
            const s = await fileSystemBridge.stat(URI.parse(uriStr));
            return { type: s.type as number, size: s.size, mtime: s.mtime };
          },
          readdir: async (uriStr: string) => {
            const entries = await fileSystemBridge.readdir(URI.parse(uriStr));
            return entries.map(e => ({ name: e.name, type: e.type as number }));
          },
          exists: (uriStr: string) => fileSystemBridge.exists(URI.parse(uriStr)),
          locate: (uriStr: string, quote?: string) => fileSystemBridge.locate(URI.parse(uriStr), quote),
          rename: async (src: string, tgt: string) => {
            await fileSystemBridge.rename(URI.parse(src), URI.parse(tgt));
          },
          delete: async (uriStr: string) => {
            await fileSystemBridge.delete(URI.parse(uriStr));
          },
          mkdir: async (uriStr: string) => {
            await fileSystemBridge.createDirectory(URI.parse(uriStr));
          },
        };
      },
    }),

    editors: editorsBridge.api(),
    places: createPlacesApi(toolId, editorsBridge, editorService, linkResolverService, subscriptions),

    links: Object.freeze({
      register: (contract: LinkContractInput) => linksBridge.register(contract),
      open: (uri: string) => linksBridge.open(uri),
      mint: (segment: string, path: string | readonly string[], params?: Record<string, string | number | undefined | null>) =>
        linksBridge.mint(segment, path, params),
      parse: (uri: string) => linksBridge.parse(uri),
      allContracts: () => linksBridge.allContracts(),
      resolveMetadata: (uri: string) => linksBridge.resolveMetadata(uri),
      verify: (uri: string, options?: LinkCheckOptions) => linksBridge.verify(uri, options),
      onDidChangeContracts: (listener: () => void) => linksBridge.onDidChangeContracts(listener),
    }),

    workspaceGraph: Object.freeze({
      registerProvider: (provider: GraphProvider) => workspaceGraphBridge.registerProvider(provider),
      notifyChange: () => workspaceGraphBridge.notifyChange(),
      onDidChange: (listener: () => void) => workspaceGraphBridge.onDidChange(listener),
      getAll: () => workspaceGraphBridge.getAll(),
    }),

    home: createHomeApi(toolId, toolDescription.manifest.name || toolId, subscriptions),
    companion: createCompanionApi(toolId, toolDescription.manifest.name || toolId, deps.services, subscriptions),
    dashboard: dashboardBridge.api(),
    work: createWorkApi(toolId, subscriptions), sheets: createSheetsApi(subscriptions), records: createRecordsApi(subscriptions),
    fileActions: createFileActionsApi(toolId, subscriptions),

    canvas: createCanvasApi(canvasBlocksBridge, createCanvasDatabasesApi(toolId, subscriptions)),

    tools: Object.freeze({
      onDidChange: (listener: () => void) => deps.toolRegistry.onDidChangeToolState(() => listener()),
      getAll: () => _toolEntriesToInfo(deps.toolRegistry.getAll()),
      getById: (id) => {
        const entry = deps.toolRegistry.getById(id);
        return entry ? _toolEntryToInfo(entry) : undefined;
      },
      isEnabled: (id: string) => {
        const es = deps.toolEnablementService;
        return es ? es.isEnabled(id) : true;
      },
      canChangeEnablement: (id: string) => {
        const es = deps.toolEnablementService;
        return es ? es.canChangeEnablement(id) : false;
      },
      setEnabled: async (id: string, enabled: boolean) => {
        const es = deps.toolEnablementService;
        if (!es) throw new Error('ToolEnablementService not available');
        if (!es.canChangeEnablement(id)) {
          throw new Error(`Cannot change enablement for tool "${id}" (required by the app, or not registered)`);
        }
        await es.setEnablement(id, enabled);
      },
      onDidChangeEnablement: (listener: (e: { toolId: string; enabled: boolean }) => void) => {
        const es = deps.toolEnablementService;
        if (!es) return { dispose() {} };
        return es.onDidChangeEnablement((e) => {
          listener({ toolId: e.toolId, enabled: e.newState === 'EnabledGlobally' });
        });
      },
      installFromFile: async (): Promise<{ toolId: string } | { error: string } | { canceled: true }> => {
        // Call Electron bridge to open file dialog and extract .plx package
        const bridge = (globalThis as any).parallxElectron;
        if (!bridge?.installToolFromFile) {
          return { error: 'Tool installation not available (no Electron bridge)' };
        }

        const result = await bridge.installToolFromFile();
        if (result.canceled) return { canceled: true as const };
        return registerInstalled(result);
      },
      installFromDraft: async (draft: { manifest: Record<string, unknown>; files: Record<string, string> }) => {
        const bridge = (globalThis as any).parallxElectron;
        if (!bridge?.installToolFromDraft) return { error: 'Tool installation not available (no Electron bridge)' };
        return registerInstalled(await bridge.installToolFromDraft(draft));
      },
      uninstall: async (id: string): Promise<void> => {
        const entry = deps.toolRegistry.getById(id);
        if (!entry) throw new Error(`Tool "${id}" not found`);
        if (entry.description.isBuiltin) throw new Error(`Cannot uninstall built-in tool "${id}"`);

        // Delegate deactivation + unregistration to the workbench callback
        const handler = deps.onToolUninstalled;
        if (handler) {
          await handler(id);
        }

        // Call Electron bridge to remove the tool directory
        const bridge = (globalThis as any).parallxElectron;
        if (bridge?.uninstallTool) {
          const result = await bridge.uninstallTool(id);
          if (result.error) throw new Error(result.error);
        }

        _globalToolUninstallEmitter.fire({ toolId: id });
      },
      onDidInstallTool: (listener: (e: { toolId: string }) => void) => {
        const sub = _globalToolInstallEmitter.event(listener);
        subscriptions.push(sub);
        return sub;
      },
      onDidUninstallTool: (listener: (e: { toolId: string }) => void) => {
        const sub = _globalToolUninstallEmitter.event(listener);
        subscriptions.push(sub);
        return sub;
      },
      onDidChangeTools: (listener: () => void) => {
        const sub = deps.toolRegistry.onDidRegisterTool(() => listener());
        subscriptions.push(sub);
        return sub;
      },
    }),

    env: createToolEnv(toolDescription.toolPath),

    // Per-extension isolated database — only available for external (non-builtin) tools.
    // Built-in tools use the shared workspace database via the DatabaseService.
    database: (() => {
      if (toolDescription.isBuiltin) return undefined;
      const bridge = (globalThis as any).parallxElectron?.extensionDatabase;
      if (!bridge) return undefined;
      // Derive extension name from tool ID: "publisher.tool-name" → "tool-name"
      const extName = toolId.includes('.') ? toolId.split('.').slice(1).join('.') : toolId;
      const getWorkspacePath = (): string | null => {
        const ws = workspaceBridge?.workspaceFolders;
        if (!ws || ws.length === 0) return null;
        const uri = ws[0].uri;
        // Convert file:///path to /path (or drive letter path on Windows)
        if (uri.startsWith('file:///')) {
          const decoded = decodeURIComponent(uri.slice(8));
          // On Windows file:///D:/path → D:/path
          if (/^[a-zA-Z]:/.test(decoded)) return decoded.replace(/\//g, '\\');
          return '/' + decoded;
        }
        return uri;
      };
      return Object.freeze({
        open: async () => {
          const wsPath = getWorkspacePath();
          if (!wsPath) return { error: { code: 'NO_WORKSPACE', message: 'No workspace folder open' } };
          return bridge.open(extName, wsPath);
        },
        close: async () => bridge.close(extName),
        migrate: async (migrationsDir: string) => bridge.migrate(extName, migrationsDir),
        run: async (sql: string, params?: unknown[]) => bridge.run(extName, sql, params),
        get: async (sql: string, params?: unknown[]) => bridge.get(extName, sql, params),
        all: async (sql: string, params?: unknown[]) => bridge.all(extName, sql, params),
        isOpen: async () => bridge.isOpen(extName),
        runTransaction: async (operations: { type: string; sql: string; params?: unknown[] }[]) =>
          bridge.runTransaction(extName, operations),
      });
    })(),

    services: Object.freeze({
      get: <T>(id: { readonly id: string }) => deps.services.get(id as any) as T,
      has: (id: { readonly id: string }) => deps.services.has(id as any),
      registerInstance: <T>(id: { readonly id: string }, instance: T) => {
        // Phase D Decision 1: reads are how the sandbox composes; WRITES are
        // how a core service gets silently overwritten. Built-ins only.
        if (!toolDescription.isBuiltin) {
          throw new Error(
            `[parallx.services] External tool "${toolId}" may read services but not register them ` +
            `(attempted "${id.id}"). Service registration is a built-in privilege.`,
          );
        }
        deps.services.registerInstance(id as any, instance);
        // Gone with the tool: turned off, nothing keeps calling into it.
        subscriptions.push(toDisposable(() => {
          const svc = deps.services as { unregisterInstance?: (i: unknown, v: unknown) => void };
          svc.unregisterInstance?.(id, instance);
        }));
      },
    }),

    icons: Object.freeze({
      getIcon: (id: string) => iconsBridge.getIcon(id),
      hasIcon: (id: string) => iconsBridge.hasIcon(id),
      getAllIconIds: () => iconsBridge.getAllIconIds(),
      createIconHtml: (id: string, size?: number) => iconsBridge.createIconHtml(id, size),
      getFileTypeIcon: (ext: string) => iconsBridge.getFileTypeIcon(ext),
    }),

    // AI chat namespaces (M9 Cap 8) — undefined if services not available
    lm: languageModelBridge ? createLmApi(languageModelBridge) : undefined,

    chat: chatBridge
      ? Object.freeze({
          createChatParticipant: (id: string, handler: any) => chatBridge.createChatParticipant(id, handler),
          registerTool: (name: string, tool: any) => chatBridge.registerTool(name, tool),
          // What this tool brings to the chat while it runs; deactivation removes it (subscriptions).
          registerSlashCommand: (cmd: { name: string; description: string; promptTemplate: string }) => keep(registerContributedSlashCommand({ ...cmd, ownerToolId: toolId })),
          registerSkill: (content: string) => keep(registerContributedSkill(String(parseSkillFrontmatter(String(content ?? ''))?.frontmatter?.name ?? ''), { content: String(content), ownerToolId: toolId })),
          registerAnswerForm: (form: Omit<AnswerForm, 'ownerToolId'>) => keep(registerAnswerForm({ ...form, ownerToolId: toolId })),
          registerInputAction: (action: Omit<ContributedChatInputAction, 'ownerToolId'>) => keep(registerChatInputAction({ ...action, ownerToolId: toolId })), currentInput: () => currentChatInput(),
          registerDropHandler: (handler: { mimeType: string; resolve(data: string): ChatDropResult | undefined | Promise<ChatDropResult | undefined> }) =>
            keep(registerChatDropHandler({ mimeType: handler?.mimeType, resolve: (data: string) => handler.resolve(data), ownerToolId: toolId })),
          // Another tool, used with the person's permission (services/appConnections; chat asks them).
          invokeTool: (name: string, args?: Record<string, unknown>) => callToolAsApp({ id: toolId, title: toolDescription.manifest.name, kind: 'extension' }, String(name), args ?? {}),
          ...shownChatApi(keep),
        })
      : undefined,

    // MCP tool invocation surface.
    mcp: mcpBridge
      ? Object.freeze({
          invokeTool: (toolName: string, args: Record<string, unknown>, token?: IMcpInvokeToken) =>
            mcpBridge.invokeTool(toolName, args, token),
          listTools: () => mcpBridge.listTools(),
        })
      : undefined,

    browser: browserAutomationBridge
      ? Object.freeze({
          registerAutomationHost: (host: IBrowserAutomationHost, tools: readonly IBrowserAutomationToolSpec[]) => browserAutomationBridge.registerAutomationHost(host, tools),
        })
      : undefined,

    // Cron scheduling surface.
    cron: cronBridge
      ? Object.freeze({
          upsertJob: (job: IExtensionCronJob) => cronBridge.upsertJob(job),
          removeJob: (id: string) => cronBridge.removeJob(id),
        })
      : undefined,

    // Capability IPC.
    requestCapability(
      capability: 'fs',
      opts?: { scope?: 'extension-data' | 'workspace-read' | 'workspace-files'; modes?: readonly FsCapabilityMode[] },
    ) {
      if (capability !== 'fs') {
        throw new Error(`[M67] Unknown capability: "${capability as string}"`);
      }
      if (!fileService || !workspaceService) {
        throw new Error(`[M67] FileService or WorkspaceService not available`);
      }
      const manifestFsCap = toolDescription.manifest.capabilities?.fs;
      if (!manifestFsCap) {
        throw new Error(
          `[M67] Tool "${toolId}" must declare capabilities.fs in its manifest before calling api.requestCapability('fs', ...)`,
        );
      }

      // clamp opts against the manifest declaration. The manifest is the
      // security contract; runtime opts may only narrow it, never expand.
      const manifestScope = manifestFsCap.scope ?? 'workspace-read';
      const manifestModes: readonly FsCapabilityMode[] = manifestFsCap.modes ?? ['read'];

      if (opts?.scope !== undefined && opts.scope !== manifestScope) {
        throw new Error(
          `[M67] Tool "${toolId}" requested fs scope "${opts.scope}" but manifest declares "${manifestScope}". Scope must match the manifest declaration.`,
        );
      }
      if (opts?.modes !== undefined) {
        for (const m of opts.modes) {
          if (!manifestModes.includes(m)) {
            throw new Error(
              `[M67] Tool "${toolId}" requested fs mode "${m}" but manifest declares only [${manifestModes.join(', ')}]. Modes may only narrow the manifest declaration.`,
            );
          }
        }
      }

      const scope = opts?.scope ?? manifestScope;
      const modes: readonly FsCapabilityMode[] = opts?.modes ?? manifestModes;
      const getWsFolderUris = () =>
        (workspaceService as any).folders.map((f: { uri: URI }) => f.uri) as URI[];

      return new CapabilityFsBridge(toolId, scope, modes, fileService as any, getWsFolderUris);
    },
  };

  // Freeze the top-level API object
  Object.freeze(api);

  // ── Dispose function ──
  const dispose = (): void => {
    commandsBridge?.dispose();
    viewsBridge.dispose();
    windowBridge.dispose();
    contextBridge?.dispose();
    workspaceBridge.dispose();
    fileSystemBridge?.dispose();
    editorsBridge.dispose();
    languageModelBridge?.dispose();
    chatBridge?.dispose();

    // Dispose all tracked subscriptions
    for (const s of subscriptions) {
      try { s.dispose(); } catch { /* best-effort */ }
    }
    subscriptions.length = 0;
  };

  return { api, dispose };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Map internal ThemeType enum to public ColorThemeKind numbers.
 * Matches parallx.d.ts: Dark=1, Light=2, HighContrast=3, HighContrastLight=4.
 */
function _themeTypeToKind(type: ThemeType): number {
  switch (type) {
    case ThemeType.DARK: return 1;
    case ThemeType.LIGHT: return 2;
    case ThemeType.HIGH_CONTRAST_DARK: return 3;
    case ThemeType.HIGH_CONTRAST_LIGHT: return 4;
    default: return 1;
  }
}

function _toolEntriesToInfo(entries: readonly IToolEntry[]): Array<{
  id: string; name: string; version: string; publisher: string;
  description: string; isBuiltin: boolean; toolPath: string;
  state: string; activationEvents: readonly string[]; contributes: Record<string, unknown>;
}> {
  return entries.map(_toolEntryToInfo);
}

function _toolEntryToInfo(entry: IToolEntry): {
  id: string; name: string; version: string; publisher: string;
  description: string; isBuiltin: boolean; toolPath: string;
  state: string; activationEvents: readonly string[]; contributes: Record<string, unknown>;
} {
  const m = entry.description.manifest;
  return {
    id: m.id,
    name: m.name,
    version: m.version,
    publisher: m.publisher,
    description: m.description ?? '',
    isBuiltin: entry.description.isBuiltin,
    toolPath: entry.description.toolPath,
    state: entry.state,
    activationEvents: m.activationEvents ?? [],
    contributes: (m.contributes ?? {}) as Record<string, unknown>,
  };
}
