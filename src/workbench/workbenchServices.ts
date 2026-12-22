// workbenchServices.ts — service registration and initialization

import { installKitCommands } from '../ui/kit.js';
import { installPlaceOpener } from '../ui/link.js';
import { places } from '../services/places.js';
export { wireNavigation } from './navigationWiring.js'; // Back and Forward, wired once the editor area exists
import { IFindService } from '../services/findService.js';
import { FindSurface } from './findSurface.js';
import { setAssistantTimeZone } from '../services/localTime.js';
import { setChatThinkingView } from '../services/chatThinkingView.js';
import { ServiceCollection } from '../services/serviceCollection.js';
import { IAgentApprovalService, IAgentTaskStore, ILifecycleService, ICommandService, IContextKeyService, IToolRegistryService, INotificationService, IActivationEventService, IToolErrorService, IConfigurationService, ICommandContributionService, IKeybindingContributionService, IMenuContributionService, IViewContributionService, IKeybindingService, IFileService, ITextFileModelManager, IDatabaseService, IWorkspaceService, ISessionManager, ISettingsRegistryService, IToolEnablementService, IWorkspaceMemoryService, ICanonicalMemorySearchService } from '../services/serviceTypes.js';
import { CanonicalMemorySearchService } from '../services/canonicalMemorySearchService.js';

import { isWorkspaceSealed } from '../services/sealedWorkspace.js';
import { createSecretStorageService } from '../services/secretStorageService.js';
import { ILanguageModelsService, IChatService, IChatAgentService, IChatModeService, IChatWidgetService, ILanguageModelToolsService } from '../services/chatTypes.js';
import { IEmbeddingService, IChunkingService, IVectorStoreService, IIndexingPipelineService, IRetrievalService, IMemoryService, IAISettingsService, IUnifiedAIConfigService, IDocumentExtractionService, IDiagnosticsService, IObservabilityService, IRuntimeHookRegistry, IMcpClientService, IAutonomyLogService, ISemanticGraphService, IMindMapRefreshOrchestrator } from '../services/serviceTypes.js';
import { LifecycleService } from './lifecycle.js';
import { CommandService } from '../services/commandService.js';
import { ContextKeyService } from '../services/contextKeyService.js';
import { ToolRegistry } from '../tools/toolRegistry.js';
import { NotificationService } from '../api/notificationService.js';
import { ActivationEventService } from '../tools/activationEventService.js';
import { LanguageModelsService } from '../services/languageModelsService.js';
import { ChatService } from '../services/chatService.js';
import { ChatAgentService } from '../services/chatAgentService.js';
import { ChatModeService } from '../services/chatModeService.js';
import { ChatWidgetService } from '../services/chatWidgetService.js';
import { LanguageModelToolsService } from '../services/languageModelToolsService.js';
import { BrowserAutomationService } from '../services/browserAutomationService.js';
import { IBrowserAutomationService } from '../services/browserAutomationTypes.js';
import { ToolErrorService } from '../tools/toolErrorIsolation.js';
import { SessionManager } from '../workspace/sessionManager.js';
import { ConfigurationRegistry } from '../configuration/configurationRegistry.js';
import { ConfigurationService } from '../configuration/configurationService.js';
import { CommandContributionProcessor } from '../contributions/commandContribution.js';
import { KeybindingContributionProcessor } from '../contributions/keybindingContribution.js';
import { MenuContributionProcessor } from '../contributions/menuContribution.js';
import { ViewContributionProcessor } from '../contributions/viewContribution.js';
import { KeybindingService } from '../services/keybindingService.js';
import { FileService } from '../services/fileService.js';
import { TextFileModelManager } from '../services/textFileModelManager.js';
import { AgentTaskStore } from '../services/agentTaskStore.js';
import { AgentApprovalService } from '../services/agentApprovalService.js';
import { EmbeddingService } from '../services/embeddingService.js';
import { ChunkingService } from '../services/chunkingService.js';
import { VectorStoreService } from '../services/vectorStoreService.js';
import { IndexingPipelineService } from '../services/indexingPipeline.js';
import { RetrievalService } from '../services/retrievalService.js';
import { MemoryService } from '../services/memoryService.js';
import { SemanticGraphService } from '../services/semanticGraphService.js';
import { MindMapRefreshOrchestrator } from '../services/mindMapRefreshOrchestrator.js';
import { LineageClassifierService } from '../services/lineageClassifierService.js';
import { ConceptNodeService } from '../services/conceptNodeService.js';
import { DocumentExtractionService } from '../services/documentExtractionService.js';
import { UnifiedAIConfigService } from '../aiSettings/unifiedAIConfigService.js';
import { DiagnosticsService } from '../services/diagnosticsService.js';
import { AutonomySignalService, IAutonomySignalService } from '../services/autonomySignalService.js';
import { ActivityJournalService, IActivityJournalService } from '../services/activityJournalService.js';
import { PythonEnvService, IPythonEnvService } from '../services/pythonEnvService.js';
import { NotebookKernelService, INotebookKernelService } from '../services/notebookKernelService.js';
import { ObservabilityService } from '../services/observabilityService.js';
import { RuntimeHookRegistry } from '../services/runtimeHookRegistry.js';
import { McpClientService } from '../openclaw/mcp/mcpClientService.js';
import { AutonomyLogService } from '../services/autonomyLogService.js';
import { McpToolBridge } from '../openclaw/mcp/mcpToolBridge.js';
import { ALL_DIAGNOSTIC_CHECKS } from '../services/diagnosticChecks.js';
import type { IStorage } from '../platform/storage.js';
import type { ViewManager } from '../views/viewManager.js';

/**
 * Registers all core services into the service collection.
 *
 * This is the composition root: it wires concrete implementations
 * to their service identifiers. Called once during workbench startup.
 *
 * As capabilities are implemented, their services are added here.
 */
export function registerWorkbenchServices(services: ServiceCollection): void {
  // ── Lifecycle ──
  services.registerInstance(ILifecycleService, new LifecycleService());

  // ── Session Manager ── workspace session identity
  services.registerInstance(ISessionManager, new SessionManager());

  // ── Context Key (Capability 8) ──
  services.registerInstance(IContextKeyService, new ContextKeyService());

  // ── Command (Capability 7) ──
  services.registerInstance(ICommandService, new CommandService(services));
  // A kit control that declares a command runs it through this service.
  installKitCommands(services.get(ICommandService));
  installPlaceOpener((address, options) => places.openAddress(address, options)); // a place link opens through the core's places
  // Find (Ctrl+F): one surface over the editor in front; tools add wider scopes.
  services.registerInstance(IFindService, new FindSurface(services));

  // ── Tool Registry (M2 Capability 1) ──
  services.registerInstance(IToolRegistryService, new ToolRegistry());

  // ── Notification Service (M2 Capability 2) ──
  services.registerInstance(INotificationService, new NotificationService());

  // ── Activation Event Service (M2 Capability 3) ──
  services.registerInstance(IActivationEventService, new ActivationEventService());

  // ── Tool Error Service (M2 Capability 3) ──
  services.registerInstance(IToolErrorService, new ToolErrorService());

  // ── Activity journal (the app's common activity language) ──
  // Dep-free, so it registers in the FIRST composition pass — the taps wiring
  // and the Activity panel both resolve it later in boot, and registering it
  // in a later pass (e.g. beside the autonomy bus in registerIndexingServices)
  // silently no-ops the taps' has() check. Ordering verified by e2e 93.
  services.registerInstance(IActivityJournalService, new ActivityJournalService());

  // ── Diagnostics (RETIREMENT.md Part 3.1) ──
  // Constructed UNCONDITIONALLY in the first pass. It used to be built
  // inside registerIndexingServices, which only runs once a workspace DB
  // opens — so /doctor on the welcome screen fell back to a duplicated
  // 49-line inline copy of nine checks that drifted from the real ones.
  // Every dep except getWorkspaceName is optional and the checks degrade
  // honestly; registerIndexingServices patches the richer deps in later.
  services.registerInstance(IDiagnosticsService, new DiagnosticsService(
    { getWorkspaceName: () => services.tryGet(IWorkspaceService)?.workspaceName ?? '' },
    ALL_DIAGNOSTIC_CHECKS,
  ));

  // ── Per-workspace Python runtime ──
  // Dep-free like the journal: it registers its settings schemas at
  // construction (so Settings can render the Python category even before a
  // workspace is open) and is pointed at the workspace + journal later in boot.
  services.registerInstance(IPythonEnvService, new PythonEnvService());

  // ── Notebook kernel ──
  // Dep-free at construction like the Python service; the workspace root, the
  // journal, and the Python consent gate are attached later in boot.
  services.registerInstance(INotebookKernelService, new NotebookKernelService());

  // ── File Service (M4 Capability 1) ──
  const fileService = new FileService();
  services.registerInstance(IFileService, fileService);

  // ── Text File Model Manager (M4 Capability 1) ──
  const textFileModelManager = new TextFileModelManager(fileService);
  services.registerInstance(ITextFileModelManager, textFileModelManager);

  // ── Agent task persistence + approvals ──
  const agentTaskStore = new AgentTaskStore();
  services.registerInstance(IAgentTaskStore, agentTaskStore);
  services.registerInstance(IAgentApprovalService, new AgentApprovalService(agentTaskStore));

  // Note: IToolActivatorService is registered in the workbench after
  // all dependencies (API factory deps) are available.

  // Note: IConfigurationService is registered in the workbench after
  // storage is initialized (requires IStorage from Phase 1).

  // Note: Contribution processors (ICommandContributionService,
  // IKeybindingContributionService, IMenuContributionService) are
  // registered in the workbench during Phase 5 after CommandService
  // and ActivationEventService are available.
}

/**
 * Creates and registers the ConfigurationService.
 * Called after storage is available (Phase 1).
 *
 * @returns The ConfigurationService and ConfigurationRegistry instances.
 */
export function registerConfigurationServices(
  services: ServiceCollection,
  storage: IStorage,
): { configService: ConfigurationService; configRegistry: ConfigurationRegistry } {
  const configRegistry = new ConfigurationRegistry();
  const configService = new ConfigurationService(storage, configRegistry);

  services.registerInstance(IConfigurationService, configService);

  return { configService, configRegistry };
}

/**
 * Creates and registers the contribution processors (M2 Capability 5)
 * and the centralized KeybindingService (M3 Capability 0.3).
 * Called during Phase 5 after CommandService and ActivationEventService are available.
 *
 * @returns The three contribution processor instances and the KeybindingService.
 */
export function registerContributionProcessors(
  services: ServiceCollection,
): {
  commandContribution: CommandContributionProcessor;
  keybindingContribution: KeybindingContributionProcessor;
  menuContribution: MenuContributionProcessor;
  keybindingService: KeybindingService;
} {
  const commandService = services.get(ICommandService) as unknown as import('../commands/commandRegistry.js').CommandService;
  const activationEvents = services.get(IActivationEventService) as unknown as ActivationEventService;

  const commandContribution = new CommandContributionProcessor(commandService, activationEvents);
  const keybindingContribution = new KeybindingContributionProcessor();
  const menuContribution = new MenuContributionProcessor(commandService);

  // Create the centralized KeybindingService (M3 Capability 0.3)
  const keybindingService = new KeybindingService(commandService);

  // Wire context key service if available
  if (services.has(IContextKeyService)) {
    const contextKeyService = services.get(IContextKeyService);
    menuContribution.setContextKeyService(contextKeyService);
    keybindingService.setContextKeyService(contextKeyService);
  }

  // Tell the keybinding contribution processor to delegate dispatch
  // to the centralized service instead of its own listener
  keybindingContribution.setKeybindingService(keybindingService);

  services.registerInstance(ICommandContributionService, commandContribution);
  services.registerInstance(IKeybindingContributionService, keybindingContribution);
  services.registerInstance(IMenuContributionService, menuContribution);
  services.registerInstance(IKeybindingService, keybindingService);

  return { commandContribution, keybindingContribution, menuContribution, keybindingService };
}

/**
 * Creates and registers the ViewContributionProcessor (M2 Capability 6).
 * Called during Phase 5 after ViewManager is available.
 */
export function registerViewContributionProcessor(
  services: ServiceCollection,
  viewManager: ViewManager,
): ViewContributionProcessor {
  const viewContribution = new ViewContributionProcessor(viewManager);
  services.registerInstance(IViewContributionService, viewContribution);
  return viewContribution;
}

/**
 * Creates and registers the AI chat services (M9 Capability 0–2).
 * Called during Phase 5 after core services are available.
 *
 * @returns The service instances for further wiring.
 */
export function registerChatServices(
  services: ServiceCollection,
): {
  languageModelsService: LanguageModelsService;
  chatService: ChatService;
  chatAgentService: ChatAgentService;
  chatModeService: ChatModeService;
  chatWidgetService: ChatWidgetService;
  languageModelToolsService: LanguageModelToolsService;
} {
  const languageModelsService = new LanguageModelsService();
  const chatAgentService = new ChatAgentService();
  const chatModeService = new ChatModeService();
  const chatWidgetService = new ChatWidgetService();
  const languageModelToolsService = new LanguageModelToolsService();
  // Sealed workspace (docs/BROWSER.md phase 2): the tools service asks on
  // every enablement check, so the flag applies the moment it flips.
  languageModelToolsService.setSealedProvider(() => {
    try { return isWorkspaceSealed(services.get(ISettingsRegistryService)); } catch { return false; }
  });
  const chatService = new ChatService(
    chatAgentService,
    chatModeService,
    languageModelsService,
    undefined, // database is late-bound via setDatabase() after Phase 5 opens it
  );

  services.registerInstance(ILanguageModelsService, languageModelsService);
  services.registerInstance(IChatService, chatService);
  services.registerInstance(IChatAgentService, chatAgentService);
  services.registerInstance(IChatModeService, chatModeService);
  services.registerInstance(IChatWidgetService, chatWidgetService);
  services.registerInstance(ILanguageModelToolsService, languageModelToolsService);

  // The assistant's browser tools (docs/BROWSER_AGENT_IMPLEMENTATION_CONTRACT.md).
  // They exist only while the Browser extension hosts them.
  services.registerInstance(IBrowserAutomationService, new BrowserAutomationService({
    tools: languageModelToolsService,
    chat: chatService,
    sessions: () => (services.has(ISessionManager) ? services.get(ISessionManager) : undefined),
    settings: () => (services.has(ISettingsRegistryService) ? services.get(ISettingsRegistryService) : undefined),
  }));

  return { languageModelsService, chatService, chatAgentService, chatModeService, chatWidgetService, languageModelToolsService };
}

/**
 * Creates and registers the RAG / indexing services (M10 Phase 1–2).
 * Called during Phase 5 after DatabaseService and FileService are available.
 *
 * Returns the IndexingPipelineService — the caller should call `.start()`
 * after the database is fully open and canvas migrations have run.
 */
export function registerIndexingServices(
  services: ServiceCollection,
  storage: IStorage,
): {
  embeddingService: EmbeddingService;
  chunkingService: ChunkingService;
  vectorStoreService: VectorStoreService;
  indexingPipeline: IndexingPipelineService;
  retrievalService: RetrievalService;
  memoryService: MemoryService;
  semanticGraphService: SemanticGraphService;
  mindMapRefreshOrchestrator: MindMapRefreshOrchestrator;
} {
  const databaseService = services.get(IDatabaseService);
  const fileService = services.get(IFileService);
  const workspaceService = services.get(IWorkspaceService);
  const sessionManager = services.has(ISessionManager) ? services.get(ISessionManager) : undefined;

  const embeddingService = new EmbeddingService();
  // Indexing yields to chat: batches wait while a chat turn holds the local
  // engine, at most a minute (so nothing can wait on it forever).
  if (services.has(ILanguageModelsService)) {
    const broker = services.get(ILanguageModelsService).getEngineBroker?.();
    if (broker) {
      embeddingService.setYieldToChat(async (signal) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            broker.whenIdle('ollama', signal),
            new Promise<void>((resolve) => { timer = setTimeout(resolve, 60_000); }),
          ]);
        } finally {
          if (timer) clearTimeout(timer);
        }
      });
    }
  }
  const chunkingService = new ChunkingService();
  const vectorStoreService = new VectorStoreService(databaseService);
  const documentExtractionService = new DocumentExtractionService();
  // Kick off Docling bridge detection in the background.
  // This is fire-and-forget — the pipeline will use legacy extractors
  // until Docling becomes available, then auto-reindex rich documents.
  documentExtractionService.initialize().catch((err) => {
    console.warn('[WorkbenchServices] DocumentExtractionService.initialize() failed:', err);
  });
  const indexingPipeline = new IndexingPipelineService(
    databaseService,
    fileService,
    embeddingService,
    chunkingService,
    vectorStoreService,
    workspaceService,
    sessionManager,
    documentExtractionService,
  );
  // What a tool's file reader put in the index goes when that tool is turned off.
  if (services.has(IToolEnablementService)) {
    const enablement = services.get(IToolEnablementService);
    indexingPipeline.setToolEnabledCheck((toolId) => enablement.isEnabled(toolId));
  }
  const retrievalService = new RetrievalService(embeddingService, vectorStoreService);
  const memoryService = new MemoryService(databaseService, embeddingService, vectorStoreService);

  services.registerInstance(IEmbeddingService, embeddingService);
  services.registerInstance(IChunkingService, chunkingService);
  services.registerInstance(IVectorStoreService, vectorStoreService);
  services.registerInstance(IDocumentExtractionService, documentExtractionService);
  services.registerInstance(IIndexingPipelineService, indexingPipeline);
  services.registerInstance(IRetrievalService, retrievalService);
  services.registerInstance(IMemoryService, memoryService);
  // Search over `.parallx/memory/` (the chat's memory_search). Made here, with the retrieval it reads through:
  // made where the workspace's other services are, it was never made at all (retrieval does not exist yet there).
  if (services.has(IWorkspaceMemoryService)) {
    services.registerInstance(ICanonicalMemorySearchService, new CanonicalMemorySearchService(retrievalService, indexingPipeline, services.get(IWorkspaceMemoryService)));
  }

  // ── Phase 7: Advanced Feature Services ──

  const semanticGraphService = new SemanticGraphService(databaseService, vectorStoreService, indexingPipeline, workspaceService);
  // user-initiated mind-map refresh. Phase 4 (lineage) and
  // Phase 5 (concept clustering) register their RefreshPass with this
  // orchestrator during their own service construction below.
  const mindMapRefreshOrchestrator = new MindMapRefreshOrchestrator(databaseService);

  // lineage classifier. Self-registers a RefreshPass with the
  // orchestrator. Requires ILanguageModelsService, which registerChatServices
  // has already added to the DI container by the time this runs.
  const languageModelsService = services.has(ILanguageModelsService)
    ? services.get(ILanguageModelsService)
    : undefined;
  if (languageModelsService) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const _lineageClassifier = new LineageClassifierService(
      databaseService,
      vectorStoreService,
      languageModelsService,
      workspaceService,
      mindMapRefreshOrchestrator,
    );
    // The classifier registers its pass in its constructor and is otherwise
    // stateless from the outside — no separate DI registration needed.
    // Suppress the unused-variable warning above; the constructor side
    // effect (pass registration) is the point of the assignment.
    void _lineageClassifier;

    // concept clustering. Same self-registration pattern.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const _conceptNodeService = new ConceptNodeService(
      databaseService,
      vectorStoreService,
      languageModelsService,
      workspaceService,
      mindMapRefreshOrchestrator,
    );
    void _conceptNodeService;
  }

  // Proactive suggestions read thresholds from unified effective config.
  const unifiedConfigService = services.has(IUnifiedAIConfigService) ? services.get(IUnifiedAIConfigService) : undefined;

  services.registerInstance(ISemanticGraphService, semanticGraphService);
  services.registerInstance(IMindMapRefreshOrchestrator, mindMapRefreshOrchestrator);

  // ── D3: Diagnostics — patch the indexing-stack deps into the service the
  // first pass registered unconditionally (RETIREMENT.md Part 3.1). ──
  const diagnosticsService = services.get(IDiagnosticsService);
  diagnosticsService.updateDeps({
    getWorkspaceName: () => workspaceService.workspaceName ?? '',
    getEffectiveConfig: () => unifiedConfigService?.getEffectiveConfig(),
    checkEmbedding: async () => { try { const r = await embeddingService.embedQuery('test'); return r.length > 0; } catch { return false; } },
    getEmbeddingModelInfo: () => embeddingService.getModelInfo(),
    checkVectorStore: async () => { try { const s = await vectorStoreService.getStats(); return s.totalChunks >= 0; } catch { return false; } },
    checkMemoryService: async () => { try { await memoryService.getAllMemories(); return true; } catch { return false; } },
  });

  // ── Autonomy signal bus (heartbeat senses) ──
  const autonomySignalService = new AutonomySignalService();
  services.registerInstance(IAutonomySignalService, autonomySignalService);

  // ── D7: Observability Service ──
  const observabilityService = new ObservabilityService();
  services.registerInstance(IObservabilityService, observabilityService);

  // ── D4: Runtime Hook Registry ──
  const runtimeHookRegistry = new RuntimeHookRegistry();
  services.registerInstance(IRuntimeHookRegistry, runtimeHookRegistry);

  // ── D1: MCP Client Service ──
  const mcpClientService = new McpClientService();
  services.registerInstance(IMcpClientService, mcpClientService);
  mcpClientService.setWorkspaceRootProvider(() => (services.has(IWorkspaceService) ? services.get(IWorkspaceService).folders[0]?.uri.fsPath : undefined));

  // ── M58-real post-ship UX reshape: Autonomy Log Service ──
  const autonomyLogService = new AutonomyLogService();
  services.registerInstance(IAutonomyLogService, autonomyLogService);

  // ── D1: MCP Tool Bridge — auto-registers MCP tools into tool system ──
  const languageModelToolsService = services.get(ILanguageModelToolsService);
  const mcpToolBridge = new McpToolBridge(mcpClientService, languageModelToolsService);
  mcpClientService.onDidChangeStatus(({ serverId, status }) => {
    if (status === 'connected') {
      mcpToolBridge.refreshTools(serverId).catch((err) => {
        console.warn(`[MCP] Failed to refresh tools for ${serverId}:`, err);
      });
    }
  });

  // Initialize MCP server config persistence + auto-connect. Env values
  // (tokens) live in the OS-encrypted secret store; a sealed workspace
  // starts no server.
  mcpClientService.initStorage(storage, createSecretStorageService()).then(async () => {
    await mcpClientService.setSealed(isWorkspaceSealed(services.has(ISettingsRegistryService) ? services.get(ISettingsRegistryService) : undefined));
    if (mcpClientService.isSealed) return;
    const servers = mcpClientService.getConfiguredServers();
    for (const server of servers) {
      if (server.enabled) {
        mcpClientService.connectServer(server).catch((err) => {
          console.warn(`[MCP] Auto-connect failed for ${server.id}:`, err);
        });
      }
    }
  }).catch((err) => {
    console.warn('[MCP] Failed to initialize MCP storage:', err);
  });

  // Wire observability into diagnostics (deferred — observability needs to exist first)
  diagnosticsService.updateDeps({
    getObservabilityMetrics: () => observabilityService.getSessionMetrics(),
  });

  return { embeddingService, chunkingService, vectorStoreService, indexingPipeline, retrievalService, memoryService, semanticGraphService, mindMapRefreshOrchestrator };
}

/**
 * Creates and registers the Unified AI Config service.
 * Called after storage and chat services are available.
 *
 * @returns The UnifiedAIConfigService instance for further wiring.
 */
export async function registerUnifiedAIConfigService(
  services: ServiceCollection,
  storage: IStorage,
): Promise<UnifiedAIConfigService> {
  const unifiedConfigService = new UnifiedAIConfigService(storage);
  await unifiedConfigService.initialize();
  services.registerInstance(IUnifiedAIConfigService, unifiedConfigService);
  // The app's one time zone (api.env.timeZone) holds from boot, before any tool starts.
  setAssistantTimeZone(unifiedConfigService.getEffectiveConfig().chat?.timeZone ?? '');
  unifiedConfigService.onDidChangeConfig((c) => setAssistantTimeZone(c.chat?.timeZone ?? ''));
  // How a reply's Thinking section shows (chat.thinkingView), kept current the same way.
  setChatThinkingView(unifiedConfigService.getEffectiveConfig().chat?.thinkingView);
  unifiedConfigService.onDidChangeConfig((c) => setChatThinkingView(c.chat?.thinkingView));

  // Also register as IAISettingsService for backward compatibility.
  // Consumers that resolve IAISettingsService get the unified service,
  // which implements the full IAISettingsService interface.
  services.registerInstance(IAISettingsService, unifiedConfigService);

  return unifiedConfigService;
}
