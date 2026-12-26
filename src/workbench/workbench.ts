// workbench.ts — root shell orchestrator
//
// Single entry point for the Parallx workbench. Owns the DI container,
// lifecycle, and coordinates all subsystems through a 5-phase sequence:
//   1. Services — DI container populated, storage + persistence created
//   2. Layout — Grid system built, parts created, DOM assembled
//   3. Parts — Titlebar menus, sidebar views, panel views, DnD, status bar
//   4. WorkspaceRestore — Saved layout state loaded (exercised, applied later)
//   5. Ready — CSS ready class, log
// Teardown reverses (5→1).

import { createIconElement } from '../ui/iconRegistry.js';
import { wireRibbonMenu } from './ribbonMenu.js';
import type { SidebarPart } from '../parts/sidebarPart.js';
import { seatColumnChrome } from './columnChrome.js';
import { SECTION_BOX_PREFIX, dockSection, undockSection } from './columnSections.js';
import { DisposableStore, IDisposable, toDisposable } from '../platform/lifecycle.js';
import { appDateTimeString } from '../services/localTime.js';
import { addDisposableListener } from '../ui/dom.js';
import { Emitter, Event } from '../platform/events.js';
import { ServiceCollection } from '../services/serviceCollection.js';
import { URI } from '../platform/uri.js';
import { IAgentApprovalService, IAgentTaskStore, ILifecycleService, ICommandService, IContextKeyService, IEditorService, IEditorGroupService, INotificationService, IActivationEventService, IToolErrorService, IToolActivatorService, IToolRegistryService, IToolEnablementService, IWindowService, IFileService, ITextFileModelManager, IThemeService, IKeybindingService, ISessionManager, IAISettingsService, IUnifiedAIConfigService, IWorkspaceTranscriptService, IGlobalStorageService, IWorkspaceStorageService, ISurfaceRouterService, IDiagnosticsService } from '../services/serviceTypes.js';
import { SurfaceRouterService } from '../services/surfaceRouterService.js';
import { NotificationsSurfacePlugin } from './surfaces/notificationSurface.js';
import { StatusSurfacePlugin } from './surfaces/statusSurface.js';
import { LifecyclePhase, LifecycleService } from './lifecycle.js';
import { markStartupDone } from '../services/startupDone.js';
import { registerWorkbenchServices, registerConfigurationServices, registerChatServices, registerIndexingServices, registerUnifiedAIConfigService } from './workbenchServices.js';
import { IChatService, ILanguageModelsService, ILanguageModelToolsService } from '../services/chatTypes.js';
import { consolidateOrphanedSessions } from '../services/chatSessionPersistence.js';

// Layout base class (VS Code: Layout → Workbench extends Layout)
import {
  Layout,
  PART_HEADER_HEIGHT_PX,
  type BodyArea,
} from './layout.js';

// Parts
import { Part } from '../parts/part.js';
import { PartId } from '../parts/partTypes.js';
import { EditorPart } from '../parts/editorPart.js';
import { GroupDirection, EditorActivation } from '../editor/editorTypes.js';
import { admitRestoredEditor } from './restoreMerge.js';
import { StatusBarPart } from '../parts/statusBarPart.js';

// Layout
import { Orientation } from '../layout/layoutTypes.js';

// Storage + Persistence
import { IStorage, InMemoryStorage } from '../platform/storage.js';
import { FileBackedStorage } from '../platform/fileBackedStorage.js';

// Workspace
import { Workspace } from '../workspace/workspace.js';
import { RecentWorkspaces } from '../workspace/recentWorkspaces.js';
import { WorkspaceLoader } from '../workspace/workspaceLoader.js';
import { WorkspaceSaver } from '../workspace/workspaceSaver.js';
import { SavedLayoutStore, type SavedLayout } from './savedLayouts.js';
import { createLayoutsSettingsPanel } from './layoutsSettingsPanel.js';
import { settingsPanelRegistry } from '../services/settingsPanelRegistry.js';
import {
  WorkspaceState,
  createDefaultEditorSnapshot,
} from '../workspace/workspaceTypes.js';
import type { SerializedEditorSnapshot, SerializedEditorInputSnapshot } from '../workspace/workspaceTypes.js';
import { LAYOUT_SCHEMA_VERSION, SerializedNodeType, type SerializedGridNode } from '../layout/layoutModel.js';
import { IIntrospectionService, IntrospectionService } from '../services/introspectionService.js';
import { createWorkbenchDiagnosticChecks } from '../services/workbenchDiagnosticChecks.js';
import { bootstrapSettingsRegistry } from '../services/settingsRegistryBootstrap.js';
import { ISettingsRegistryService, IMcpClientService } from '../services/serviceTypes.js';
import { registerSealedSetting, applyWorkspaceSeal, SEALED_WORKSPACE_SETTING } from '../services/sealedWorkspace.js';
import { registerDeletePolicySettings, applyDeletePolicy, isDeletePolicySetting } from '../services/deletePolicy.js';
import { bootstrapAutonomyServices } from '../services/autonomyBootstrap.js';
import { CONTAINER_DRAG_TYPE } from '../platform/dragTypes.js';
import { registerBuiltinEditorDeserializers, deserializeEditorInput, hasEditorInputDeserializer } from '../editor/editorInputDeserializer.js';
import type { IEditorInput } from '../editor/editorInput.js';

// Commands
import { CommandService } from '../commands/commandRegistry.js';
import { registerBuiltinCommands, ALL_BUILTIN_COMMANDS } from '../commands/structuralCommands.js';
import { QuickAccessWidget } from '../commands/quickAccess.js';
import { RecentsService, IRecentsService } from '../services/recentsService.js';

// Context (Capability 8)
import { ContextKeyService } from '../context/contextKey.js';
import { declareControl } from '../ui/kit.js';
import { FocusTracker } from '../context/focusTracker.js';
import {
  WorkbenchContextManager,
  CTX_SIDEBAR_VISIBLE,
  CTX_PANEL_VISIBLE,
  CTX_AUXILIARY_BAR_VISIBLE,
  CTX_STATUS_BAR_VISIBLE,
} from '../context/workbenchContext.js';

// Editor services (Capability 9)
import { EditorService } from '../services/editorService.js';
import { EditorGroupService } from '../services/editorGroupService.js';

// Service facades (Capability 0 gap cleanup)
import { registerFacadeServices } from './workbenchFacadeFactory.js';
import type { FacadeFactoryHost } from './workbenchFacadeFactory.js';
import { WindowService } from '../services/windowService.js';
import { ContextMenu } from '../ui/contextMenu.js';
import { EditableContextMenu } from '../contributions/editableContextMenu.js';
import { installScrollbarReveal } from '../ui/scrollbarReveal.js';
import { installInputAccess } from '../ui/touchDrag.js';

// Views
import { ViewManager } from '../views/viewManager.js';
import { ViewContainer } from '../views/viewContainer.js';
import type { ViewContainerState } from '../views/viewTypes.js';
import { AuxiliaryBarPart } from '../parts/auxiliaryBarPart.js';

// DnD
import { DragAndDropController } from '../dnd/dragAndDrop.js';
import { DropResult } from '../dnd/dndTypes.js';

// Tool Lifecycle (M2 Capability 3)
import { ToolActivator, ToolStorageDependencies } from '../tools/toolActivator.js';
import { ToolRegistry } from '../tools/toolRegistry.js';
import { ActivationEventService } from '../tools/activationEventService.js';
import { ToolErrorService } from '../tools/toolErrorIsolation.js';

// Tool Scanner — external tool discovery (M6 Capability 0)
import { ToolScanner } from '../tools/toolScanner.js';

// Configuration (M2 Capability 4)
import type { ConfigurationService } from '../configuration/configurationService.js';
import type { ConfigurationRegistry } from '../configuration/configurationRegistry.js';

// Tool Enablement (M6 Capability 0)
import { ToolEnablementService } from '../tools/toolEnablementService.js';
import { ToolEnablementState } from '../tools/toolEnablement.js';

// Unified linking (link contracts registered per extension)
import { ILinkResolverService, LinkResolverService } from '../links/linkResolverService.js';

// Database Service (M6 Capability 1)
import { DatabaseService } from '../services/databaseService.js';
import { IDatabaseService } from '../services/serviceTypes.js';
import { IActivityJournalService } from '../services/activityJournalService.js';
import { WATCH_IGNORE_SEGMENTS } from '../services/parallxIgnore.js';
import { IPythonEnvService, type PythonEnvService } from '../services/pythonEnvService.js';
import { INotebookKernelService, type NotebookKernelService } from '../services/notebookKernelService.js';
import { wireActivityTaps } from './activityTaps.js';

// Contribution Processors (M2 Capability 5)
import { registerContributionProcessors, registerViewContributionProcessor, wireNavigation } from './workbenchServices.js';
import { formatKeybindingForDisplay } from '../services/keybindingUtils.js';
import type { MenuContributionProcessor } from '../contributions/menuContribution.js';

// Keybinding Service (M3 Capability 0.3)
import type { KeybindingService } from '../services/keybindingService.js';
import { applyKbOverrides } from '../services/keybindingOverrides.js';

// View Contribution (M2 Capability 6)
import { ViewContributionProcessor } from '../contributions/viewContribution.js';

// Contribution handler (D.1 extraction)
import { WorkbenchContributionHandler } from './workbenchContributionHandler.js';
import { ContainerBoxManager, containerBoxViewId } from './containerBox.js';
import { WidgetBoxManager, WIDGET_BOX_PREFIX, widgetBoxViewId } from './widgetBox.js';
import type { PartDropZone } from './partDrag.js';
import type { WorkbenchWidgetHost } from '../built-in/dashboard/dashboardTypes.js';

// Built-in Tools (M2 Capability 7)
import * as ExplorerTool from '../built-in/explorer/main.js';
import * as SearchTool from '../built-in/search/main.js';
import * as HomeTool from '../built-in/home/main.js';
import * as TerminalTool from '../built-in/terminal/main.js';
import * as OutputTool from '../built-in/output/main.js';
import * as IndexingLogTool from '../built-in/indexing-log/main.js';
import * as ActivityLogTool from '../built-in/activity-log/main.js';
import * as ToolGalleryTool from '../built-in/tool-gallery/main.js';
import * as CanvasTool from '../built-in/canvas/main.js';
import * as ChatTool from '../built-in/chat/main.js';
import * as AISettingsTool from '../built-in/ai-settings/main.js';
import * as DiagnosticsTool from '../built-in/diagnostics/main.js';
import * as AgentsTool from '../built-in/agents/main.js';
import * as ThemeEditorTool from '../built-in/theme-editor/main.js';
import * as SettingsTool from '../built-in/settings/main.js';
import * as DashboardTool from '../built-in/dashboard/main.js';
import * as PlannerTool from '../built-in/planner/main.js';
import * as WorksheetTool from '../built-in/worksheet/main.js';
import type { IToolManifest, IToolDescription } from '../tools/toolManifest.js';
import {
  EXPLORER_MANIFEST,
  SEARCH_MANIFEST,
  HOME_MANIFEST,
  TERMINAL_MANIFEST,
  OUTPUT_MANIFEST,
  INDEXING_LOG_MANIFEST,
  ACTIVITY_LOG_MANIFEST,
  DIAGNOSTICS_MANIFEST,
  AGENTS_MANIFEST,
  TOOL_GALLERY_MANIFEST,
  CHAT_MANIFEST,
  AI_SETTINGS_MANIFEST,
  CANVAS_MANIFEST,
  THEME_EDITOR_MANIFEST,
  PLANNER_MANIFEST,
  WORKSHEET_MANIFEST,
  DASHBOARD_MANIFEST,
  SETTINGS_MANIFEST,
} from './builtinManifests.js';

// File Editor Resolver (M4 Capability 4)
import { initFileEditorSetup } from './workbenchFileEditorSetup.js';


// Theme System (M5 Capability 1–3)
import { colorRegistry } from '../theme/colorRegistry.js';
import '../theme/workbenchColors.js'; // side-effect: registers all color tokens
import { designTokenRegistry } from '../theme/designTokenRegistry.js';
import '../theme/workbenchDesignTokens.js'; // side-effect: registers all design tokens
import { ThemeService } from '../services/themeService.js';
import {
  findThemeById,
  resolveTheme,
  DEFAULT_THEME_ID,
  THEME_STORAGE_KEY,
  initUserThemesCache,
} from '../theme/themeCatalog.js';
import { migrateRetiredTheme } from '../theme/themeApply.js';
import { watchSystemMode } from '../theme/systemMode.js';
import { TEXT_SIZE_EXTRA_KEYBINDINGS, TEXT_SIZE_KEYBINDING_WHEN } from '../commands/textSizeCommands.js';
import { setupEditorWatermark, updateWatermarkKeybindings, installEditorStart } from './workbenchWatermark.js';
import { $ } from '../ui/dom.js';

// Extracted modules (Fix 2.1 — decompose workbench.ts)
import { MenuBuilder } from './menuBuilder.js';
import { StatusBarController } from './statusBarController.js';

// ── Types ──

export enum WorkbenchState {
  Created = 'created',
  Initializing = 'initializing',
  Ready = 'ready',
  ShuttingDown = 'shuttingDown',
  Disposed = 'disposed',
}

// Part glyphs — shared by the titlebar area toggles and the ribbon icons
// a rail-stacked part earns (`part:` icon ids).
const ICON_SIDEBAR = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2.5" width="12" height="11" rx="1.6" stroke="currentColor" stroke-width="1.1"/><path d="M6 3v10" stroke="currentColor" stroke-width="1.1"/><rect class="titlebar-layout-fill" x="2.7" y="3.2" width="2.6" height="9.6" rx="0.6" fill="currentColor"/></svg>';
const ICON_PANEL = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2.5" width="12" height="11" rx="1.6" stroke="currentColor" stroke-width="1.1"/><path d="M2.5 9.8h11" stroke="currentColor" stroke-width="1.1"/><rect class="titlebar-layout-fill" x="2.7" y="10.2" width="10.6" height="2.5" rx="0.6" fill="currentColor"/></svg>';
const ICON_SEARCH = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="7" cy="7" r="4.3" stroke="currentColor" stroke-width="1.2"/><path d="M10.3 10.3 13.5 13.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>';
const ICON_AUX = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2.5" width="12" height="11" rx="1.6" stroke="currentColor" stroke-width="1.1"/><path d="M10 3v10" stroke="currentColor" stroke-width="1.1"/><rect class="titlebar-layout-fill" x="10.7" y="3.2" width="2.6" height="9.6" rx="0.6" fill="currentColor"/></svg>';

const PART_ICON_PREFIX = 'part:';

const PART_ICONS: Record<string, { svg: string; label: string }> = {
  'workbench.parts.sidebar': { svg: ICON_SIDEBAR, label: 'Side Bar' },
  'workbench.parts.panel': { svg: ICON_PANEL, label: 'Panel' },
  'workbench.parts.auxiliarybar': { svg: ICON_AUX, label: 'Secondary Side Bar' },
};

/**
 * Root workbench shell. Creates and owns all subsystems.
 *
 * VS Code alignment: extends Layout which owns the grid system, part
 * references, and layout-mutation methods (toggle sidebar/panel/etc).
 * Workbench adds service wiring, tool registration, and lifecycle.
 */
export class Workbench extends Layout {
  private _state: WorkbenchState = WorkbenchState.Created;
  private readonly _services: ServiceCollection;
  private _lifecycle: LifecycleService | undefined;

  // ── Subsystem instances ──

  // Extracted controllers (Fix 2.1)
  private _menuBuilder!: MenuBuilder;
  private _statusBarController!: StatusBarController;

  // Contribution handler (D.1 extraction — owns container maps, contribution events)
  private _contributionHandler!: WorkbenchContributionHandler;
  private _containerBoxes!: ContainerBoxManager;
  private _widgetBoxes!: WidgetBoxManager;

  private _viewManager!: ViewManager;
  private _dndController!: DragAndDropController;
  private _sidebarContainer!: ViewContainer;
  private _panelContainer!: ViewContainer;
  private _auxBarContainer!: ViewContainer;


  // Storage + Persistence
  private _storage!: IStorage;
  private _workspaceFolderPath: string | undefined;

  // Workspace
  private _workspace!: Workspace;
  private _switching = false;
  private _workspaceLoader!: WorkspaceLoader;
  private _workspaceSaver!: WorkspaceSaver;
  private _saverListeners = this._register(new DisposableStore());
  private _restoredState: WorkspaceState | undefined;

  // Context (Capability 8)
  private _contextKeyService!: ContextKeyService;
  private _focusTracker!: FocusTracker;
  private _workbenchContext!: WorkbenchContextManager;

  // Tool Lifecycle (M2 Capability 3)
  private _toolActivator!: ToolActivator;

  // Tool Enablement (M6 Capability 0)
  private _toolEnablementService!: ToolEnablementService;
  /** Cached built-in tool modules for re-activation after disable→enable. */
  private readonly _builtinModules = new Map<string, { activate: Function; deactivate?: Function }>();

  // Database Service (M6 Capability 1)
  private _databaseService!: DatabaseService;

  // Indexing pipeline — tracked for cancel/dispose on workspace switch
  private _indexingPipeline: import('../services/indexingPipeline.js').IndexingPipelineService | null = null;

  /** Disposable store for RAG services created by registerIndexingServices. */
  private _ragServiceStore = new DisposableStore();

  // Configuration (M2 Capability 4)
  private _configService!: ConfigurationService;
  private _configRegistry!: ConfigurationRegistry;
  private _globalStorage!: IStorage;
  private _recentsService!: RecentsService;

  /**
   * Container-state snapshots for containers that did not exist at restore
   * time (contributed sidebar containers arrive with tool activation);
   * applied when the handler seats them.
   */
  private readonly _pendingContainerStates = new Map<string, ViewContainerState>();
  /** LIVE array handed to the saver — contributed containers push into it. */
  private _saverViewContainers: ViewContainer[] | undefined;

  // Contribution Processors (M2 Capability 5)
  private _menuContribution!: MenuContributionProcessor;

  // View Contribution (M2 Capability 6)
  private _viewContribution!: ViewContributionProcessor;

  // ── Events ──

  private readonly _onDidChangeState = this._register(new Emitter<WorkbenchState>());
  readonly onDidChangeState: Event<WorkbenchState> = this._onDidChangeState.event;

  private readonly _onDidInitialize = this._register(new Emitter<void>());
  readonly onDidInitialize: Event<void> = this._onDidInitialize.event;

  private readonly _onWillShutdown = this._register(new Emitter<void>());
  readonly onWillShutdown: Event<void> = this._onWillShutdown.event;

  private readonly _onDidShutdown = this._register(new Emitter<void>());
  readonly onDidShutdown: Event<void> = this._onDidShutdown.event;

  private readonly _onDidSwitchWorkspace = this._register(new Emitter<Workspace>());
  readonly onDidSwitchWorkspace: Event<Workspace> = this._onDidSwitchWorkspace.event;

  // Recent workspaces manager (initialized in Phase 1)
  private _recentWorkspaces!: RecentWorkspaces;

  // Active file watchers for workspace folders (M4 — file watcher → tree refresh)
  private readonly _folderWatchers = new Map<string, IDisposable>();

  // Listeners bound to the *current* workspace object (onDidChangeFolders).
  // Cleared and re-registered on every workspace switch so they don't
  // become orphaned when `this._workspace` is replaced.
  private readonly _workspaceListeners = this._register(new DisposableStore());

  constructor(
    container: HTMLElement,
    services?: ServiceCollection,
  ) {
    super(container);
    this._services = services ?? new ServiceCollection();
    this._register(this._services);
  }

  // ── Public API ──

  get state(): WorkbenchState { return this._state; }
  get services(): ServiceCollection { return this._services; }

  /**
   * Toggle visibility of the auxiliary bar (secondary sidebar).
   * Overrides Layout to handle secondary activity bar element + content setup.
   */
  override toggleAuxiliaryBar(animate = true): void {
    super.toggleAuxiliaryBar(animate);

    // Ensure the aux bar content is populated on first open
    if (this._auxBarVisible && !this._auxBarContainer) {
      this._auxBarContainer = this._setupAuxBarViews();
    }
  }

  /**
   * Toggle the command palette overlay (M3 Capability 0.3).
   * Exposed as a public method so the 'workbench.action.showCommands' command handler can call it.
   */
  toggleCommandPalette(): void {
    if (this._commandPalette) {
      this._commandPalette.toggle();
    }
  }

  /**
   * Open Quick Access in general mode (no prefix).
   * VS Code parity: `workbench.action.quickOpen` (Ctrl+P).
   */
  showQuickOpen(): void {
    if (this._commandPalette) {
      this._commandPalette.show('');
    }
  }

  /**
   * Open Quick Access in go-to-line mode (':' prefix).
   * VS Code parity: `workbench.action.gotoLine` (Ctrl+G).
   */
  showGoToLine(): void {
    if (this._commandPalette) {
      this._commandPalette.show(':');
    }
  }

  /** Preferences: Color Theme… opens Settings › Appearance (the picker is retired). */
  selectColorTheme(): void {
    const commands = this._services.get(ICommandService) as { executeCommand(id: string): Promise<unknown> } | undefined;
    void commands?.executeCommand('settings.openAppearance');
  }

  // ── Focus Model (Cap 8) ────────────────────────────────────────────────

  /**
   * Programmatically move keyboard focus to a part.
   * VS Code parity: `layout.ts#focusPart()` dispatches to each part's focus method.
   * Parallx delegates to FocusTracker.focusPart() which finds the part's DOM element
   * via `data-part-id` and focuses the first focusable child or restores previous focus.
   */
  focusPart(partId: string): void {
    this._focusTracker?.focusPart(partId);
  }

  /**
   * Check whether a given part currently has keyboard focus.
   * VS Code parity: `layout.ts#hasFocus()` checks if activeElement is
   * an ancestor of the part container.
   */
  hasFocus(partId: string): boolean {
    const activeEl = document.activeElement as HTMLElement | null;
    if (!activeEl) return false;
    const partEl = this._container.querySelector(`[data-part-id="${partId}"]`) as HTMLElement | null;
    if (!partEl) return false;
    return partEl.contains(activeEl);
  }

  /**
   * The currently active workspace.
   */
  get workspace(): Workspace { return this._workspace; }

  /**
   * Create a brand-new workspace and optionally switch to it.
   *
   * @param cloneState  When provided, the new workspace is persisted with
   *                    this state (identity/metadata overwritten) instead of
   *                    a blank default.  Used by "Save As" and "Duplicate".
   */
  async createWorkspace(
    name: string,
    path?: string,
    switchTo = true,
    cloneState?: import('../workspace/workspaceTypes.js').WorkspaceState,
  ): Promise<Workspace> {
    const ws = Workspace.create(name, path);

    // Persist it immediately so it has an entry in storage.
    // If a cloneState was provided, stamp it with the new identity;
    // otherwise create a blank default state.
    let state: import('../workspace/workspaceTypes.js').WorkspaceState;
    if (cloneState) {
      state = {
        ...cloneState,
        identity: ws.identity,
        metadata: ws.metadata,
      };
    } else {
      state = ws.createDefaultState(
        this._container.clientWidth,
        this._container.clientHeight,
      );
    }
    // Write initial state to the new workspace's storage file via bridge
    if (path) {
      const bridge = window.parallxElectron!.storage;
      await bridge.writeJson(`${path}/.parallx/workspace-state.json`, { version: 1, workbench: JSON.stringify(state) });
    }

    // Add to recent list
    await this._recentWorkspaces.add(ws);

    if (switchTo && path) {
      await this.switchWorkspace(path);
    }

    return ws;
  }

  /**
   * Switch to a different workspace by ID.
   *
   * Follows the VS Code model: save current state, then reload the
   * renderer. On reload the normal startup path (`initialize()` →
   * `_restoreWorkspace()`) reads the new active workspace ID from
   * storage and bootstraps everything from scratch — fresh tool
   * activations, fresh services, fresh database, fresh indexing.
   *
   * This eliminates an entire class of stale-state bugs that plagued
   * the previous in-process switch (manual teardown/rebuild, service
   * re-fetching, event ordering races, session leaks, etc.).
   */
  /**
   * The ONE ordered teardown both workspace-transition paths run.
   *
   * switchWorkspace and openFolder previously each hand-rolled this and
   * drifted: the switch path never deactivated tools (canvas open-page
   * commits were skipped — the exact flush openFolder's comment said "a
   * workspace switch must too") and closed nothing, while the user watched
   * the old workspace's surfaces die piecemeal for a second before the
   * reload. Every step is time-budgeted like the app-close path: a
   * transition may lose a stray timed-out save, but it may never hang the
   * window.
   *
   * The veil goes up FIRST: everything after happens behind an intentional
   * "Switching workspace…" scrim instead of in front of the user.
   */
  private async _workspaceTransition(targetPath: string, reason: string, label: string): Promise<void> {
    this._showTransitionVeil(label);

    // Same quiesce signal the app-close path sends: extensions stop
    // background producers (scans, watchers) now, so deactivation below
    // is fast instead of fighting a busy DB worker.
    try { document.dispatchEvent(new CustomEvent('parallx:will-close')); } catch { /* ignore */ }

    const withBudget = async (step: string, ms: number, work: () => Promise<unknown>): Promise<void> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), ms); });
      try {
        const result = await Promise.race([work().then(() => 'done' as const), timedOut]);
        if (result === 'timeout') console.warn(`[Workbench] Workspace transition: "${step}" exceeded ${ms}ms budget — continuing`);
      } catch (err) {
        console.warn(`[Workbench] Workspace transition: "${step}" failed:`, err);
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    };

    // 1. End the session — aborts in-flight async work before anything saves.
    const sessionMgr = this._services.get(ISessionManager);
    if (sessionMgr) sessionMgr.endSession();

    // 2. Persist layout/view state of the workspace being left.
    await withBudget('save workspace state', 5000, () => this._workspaceSaver.save());

    // 3. Point the reload at the target.
    const bridge = window.parallxElectron!.storage;
    const dataRoot = window.parallxElectron!.dataRoot;
    await bridge.writeJson(`${dataRoot}/data/last-workspace.json`, { path: targetPath });

    // 4. Deactivate tools so they flush pending data (canvas open-page
    //    commit + auto-save) while the DB is still open.
    if (this._toolActivator) {
      await withBudget('deactivate tools', 8000, () => this._toolActivator!.deactivateAll());
    }

    // 5. Journal the transition, then close the DB cleanly.
    await withBudget('flush activity journal', 1500, () => this._flushActivityJournal(reason));
    if (this._databaseService?.isOpen) {
      await withBudget('close database', 3000, () => this._databaseService!.close());
    }

    // 6. Tear down workspace-scoped main-process state: MCP servers, file
    //    watchers, terminals, shared + extension databases.
    await withBudget('main-process teardown', 5000, async () => {
      await window.parallxElectron!.prepareWorkspaceSwitch?.();
    });

    // 7. Fresh start — the normal boot path restores the target workspace.
    window.location.reload();
  }

  /** Full-window scrim shown for the whole transition; the reload replaces it. */
  private _showTransitionVeil(label: string): void {
    const veil = document.createElement('div');
    veil.className = 'workbench-transition-veil';
    const spinner = document.createElement('div');
    spinner.className = 'workbench-transition-veil__spinner';
    veil.appendChild(spinner);
    const text = document.createElement('div');
    text.className = 'workbench-transition-veil__label';
    text.textContent = label;
    veil.appendChild(text);
    document.body.appendChild(veil);
  }

  async switchWorkspace(targetPath: string): Promise<void> {
    if (this._state !== WorkbenchState.Ready) {
      console.warn('[Workbench] Cannot switch workspace while in state:', this._state);
      return;
    }
    if (this._switching) {
      console.warn('[Workbench] Workspace switch already in progress — ignoring');
      return;
    }

    // Check if already on target workspace path — no-op
    const currentFolder = this._workspace.folders[0]?.uri.fsPath;
    if (currentFolder && currentFolder === targetPath) {
      console.log('[Workbench] Already on workspace at %s — no-op', targetPath);
      return;
    }

    this._switching = true;
    console.log('[Workbench] Switching workspace → %s (via reload)', targetPath);

    try {
      const name = targetPath.split(/[\\/]/).filter(Boolean).pop() ?? 'workspace';
      await this._workspaceTransition(targetPath, 'switched to another workspace', `Switching to ${name}…`);
      // Note: code below this line never runs — the page is unloading.
    } catch (err) {
      console.error('[Workbench] Workspace switch failed:', err);
      this._switching = false;
    }
  }

  /**
   * Open a folder in the current workspace (via full page reload).
   *
   * Mirrors VS Code: "Open Folder" replaces the workspace root and reloads
   * the entire window. On reload the normal startup path (`initialize()` →
   * `_restoreWorkspace()`) reads the saved state (now with the new folder)
   * and bootstraps everything from scratch — fresh tool activations, fresh
   * services, fresh database, fresh indexing.
   *
   * This eliminates the coordination burden of the previous in-place
   * approach where every subsystem (explorer, database, filesystem bridges,
   * indexing pipeline, etc.) had to correctly handle `onDidChangeFolders`.
   */
  async openFolder(folderPath: string): Promise<void> {
    if (this._state !== WorkbenchState.Ready) {
      console.warn('[Workbench] Cannot open folder while in state:', this._state);
      return;
    }
    if (this._switching) {
      console.warn('[Workbench] Workspace switch/open already in progress — ignoring');
      return;
    }

    this._switching = true;
    console.log('[Workbench] Opening folder "%s" (via reload)', folderPath);

    try {
      const name = folderPath.split(/[\\/]/).filter(Boolean).pop() ?? 'folder';
      await this._workspaceTransition(folderPath, 'opened another folder', `Opening ${name}…`);
      // Note: code below this line never runs — the page is unloading.
    } catch (err) {
      console.error('[Workbench] Open folder failed:', err);
      this._switching = false;
    }
  }

  /**
   * Get the recent workspaces list.
   */
  async getRecentWorkspaces(): Promise<readonly import('../workspace/workspaceTypes.js').RecentWorkspaceEntry[]> {
    return this._recentWorkspaces.getAll();
  }

  /**
   * Remove a workspace from the recent list.
   */
  async removeRecentWorkspace(workspaceId: string): Promise<void> {
    await this._recentWorkspaces.remove(workspaceId);
  }

  /**
   * Push current workspace folders to the editor part so breadcrumbs
   * can display workspace-relative paths.
   */
  private _updateEditorBreadcrumbs(): void {
    if (!this._editor || !this._workspace) return;
    const editorPart = this._editor as EditorPart;
    const folders = this._workspace.folders.map(f => ({ uri: f.uri, name: f.name }));
    editorPart.setWorkspaceFolders(folders);
  }

  /**
   * Register the workspace root with the main-process file-path gate.
   *
   * The gate (electron/main.cjs `_isAllowedReadPath` / `_isAllowedWritePath`)
   * answers EACCES for any fs:* IPC outside the registered root, and it lives
   * in the main process — which SURVIVES the reload that a workspace switch
   * performs. Until the new root is registered the gate is still enforcing the
   * old workspace's, so every read in the new one is denied.
   *
   * This used to be registered inside the chat tool's activate(). Chat is
   * twelfth in the built-in boot list and the explorer is first, so the
   * explorer read its new root, was denied, and rendered an empty tree that
   * only a manual refresh (by which time chat had activated) could fix. A
   * cold start hid it: no root is registered yet, and the gate is open until
   * one is. The boundary is workbench state, not a tool's.
   */
  private async _registerFsPathGateRoot(): Promise<void> {
    const fsBridge = (globalThis as {
      parallxElectron?: { fs?: { setWorkspaceRoot?(root: string | null): Promise<unknown> } };
    }).parallxElectron?.fs;
    if (typeof fsBridge?.setWorkspaceRoot !== 'function') return;
    const root = this._workspace.folders[0]?.uri.fsPath ?? null;
    try {
      await fsBridge.setWorkspaceRoot(root);
    } catch (err) {
      console.warn('[Workbench] Failed to register workspace root with the file-path gate:', err);
    }
  }

  /**
   * Start file watchers for all workspace folders.
   * When folders change (added/removed), update watchers accordingly.
   * File change events flow through IFileService.onDidFileChange.
   */
  private _startWorkspaceFolderWatchers(): void {
    if (!this._services.has(IFileService)) return;
    const fileService = this._services.get(IFileService);

    // Watch each current folder
    const watchFolder = async (folderUri: string) => {
      if (this._folderWatchers.has(folderUri)) return;
      try {
        const uri = URI.parse(folderUri);
        // Machinery subtrees (venv, node_modules, caches) are dropped in the
        // main process so an install storm never reaches the renderer.
        const disposable = await fileService.watch(uri, {
          ignoreSegments: WATCH_IGNORE_SEGMENTS,
        });
        this._folderWatchers.set(folderUri, disposable);
        console.log('[Workbench] Started file watcher for:', folderUri);
      } catch (err) {
        console.warn('[Workbench] Failed to start file watcher for:', folderUri, err);
      }
    };

    const unwatchFolder = (folderUri: string) => {
      const d = this._folderWatchers.get(folderUri);
      if (d) {
        d.dispose();
        this._folderWatchers.delete(folderUri);
      }
    };

    // Watch existing folders
    for (const folder of this._workspace.folders) {
      watchFolder(folder.uri.toString());
    }

    // React to folder additions/removals
    this._workspaceListeners.add(this._workspace.onDidChangeFolders((e: any) => {
      if (e.added) {
        for (const f of e.added) {
          watchFolder(typeof f.uri === 'string' ? f.uri : f.uri.toString());
        }
      }
      if (e.removed) {
        for (const f of e.removed) {
          unwatchFolder(typeof f.uri === 'string' ? f.uri : f.uri.toString());
        }
      }
    }));

    // Cleanup all watchers on dispose
    this._workspaceListeners.add({ dispose: () => {
      for (const d of this._folderWatchers.values()) {
        d.dispose();
      }
      this._folderWatchers.clear();
    }});
  }

  async initialize(): Promise<void> {
    if (this._state !== WorkbenchState.Created) {
      throw new Error(`Workbench cannot be initialized from state: ${this._state}`);
    }

    this._setState(WorkbenchState.Initializing);

    // Phase 1 prep: register all services into the DI container
    this._registerServices();

    // Retrieve lifecycle service for phased init
    this._lifecycle = this._services.get(ILifecycleService) as LifecycleService;

    // Register hooks for phases 1→5
    this._registerLifecycleHooks();

    // Execute all startup phases
    await this._lifecycle.startup();

    this._setState(WorkbenchState.Ready);
    this._onDidInitialize.fire();
  }

  async shutdown(): Promise<void> {
    if (this._state === WorkbenchState.Disposed || this._state === WorkbenchState.ShuttingDown) {
      return;
    }

    this._onWillShutdown.fire();
    this._setState(WorkbenchState.ShuttingDown);

    if (this._lifecycle) {
      await this._lifecycle.teardown();
    }

    // Window resize listener cleaned up by _register(addDisposableListener(...))

    // Fire onDidShutdown BEFORE dispose() so listeners can still receive it
    this._onDidShutdown.fire();

    this.dispose();
    this._setState(WorkbenchState.Disposed);
  }

  // ════════════════════════════════════════════════════════════════════════
  // Phase 1 — Services
  // ════════════════════════════════════════════════════════════════════════

  private _registerServices(): void {
    registerWorkbenchServices(this._services);
    registerChatServices(this._services);
  }

  // ════════════════════════════════════════════════════════════════════════
  // Lifecycle hook registration
  // ════════════════════════════════════════════════════════════════════════

  private _registerLifecycleHooks(): void {
    const lc = this._lifecycle!;

    // Phase 1: Services — create storage + persistence
    lc.onStartup(LifecyclePhase.Services, async () => {
      await this._initializeServices();
    });

    // Phase 2: Layout — build grids, assemble DOM
    lc.onStartup(LifecyclePhase.Layout, () => {
      this._initializeLayout();
    });

    // Phase 3: Parts — populate titlebar, views, status bar, DnD
    lc.onStartup(LifecyclePhase.Parts, () => {
      this._initializeParts();
    });

    // Phase 4: Workspace Restore — attempt to load saved state
    lc.onStartup(LifecyclePhase.WorkspaceRestore, async () => {
      await this._restoreWorkspace();
    });

    // Phase 5: Ready — CSS hooks + tool lifecycle initialization
    lc.onStartup(LifecyclePhase.Ready, async () => {
      this._container.classList.add('parallx-workbench');
      this._container.classList.add('parallx-ready');

      // Universal right-click context menu for all editable text surfaces
      this._register(new EditableContextMenu());

      // Scrollbar thumbs on hover or scroll; drag and drop by finger; keyboard-only rings on rich text.
      this._register(installScrollbarReveal(document));
      this._register(installInputAccess(document));

      // Initialize tool activator and fire startup finished
      await this._initializeToolLifecycle();
    });

    // ── Teardown (5→1) ──

    lc.onTeardown(LifecyclePhase.Ready, async () => {
      this._container.classList.remove('parallx-ready');
      // Async disposal: awaits all tool deactivations before synchronous cleanup
      if (this._toolActivator) {
        await this._toolActivator.disposeAsync();
      }
      // Close the database cleanly
      if (this._databaseService?.isOpen) {
        await this._databaseService.close();
      }
    });

    lc.onTeardown(LifecyclePhase.WorkspaceRestore, async () => {
      // Save current layout dimensions via persistence
      await this._saveLayoutState();
    });

    lc.onTeardown(LifecyclePhase.Parts, () => {
      this._dndController?.dispose();
      this._viewManager?.dispose();
      this._workspaceSaver?.dispose();
      this._focusTracker?.dispose();
      this._workbenchContext?.dispose();
    });

    lc.onTeardown(LifecyclePhase.Layout, () => {
      this._grid?.dispose();
      this._activityBarRight?.dispose();
      this._partRegistry?.dispose();
    });

    lc.onTeardown(LifecyclePhase.Services, () => {
      // Dispose configuration system (Cap 4)
      this._configService?.dispose();
      this._configRegistry?.dispose();
      // ServiceCollection.dispose() handled by Workbench.dispose()
    });
  }

  // ════════════════════════════════════════════════════════════════════════
  // Phase 1 — Initialize storage + persistence + layout renderer
  // ════════════════════════════════════════════════════════════════════════

  private async _initializeServices(): Promise<void> {
    // ── M53: File-backed storage ──
    const storageBridge = window.parallxElectron!.storage;
    // The DATA root (relocatable for probes and tests), not the code root.
    const dataRoot = window.parallxElectron!.dataRoot;

    // Global storage (settings, models, etc.) — app-level, persists across workspaces
    this._globalStorage = new FileBackedStorage(storageBridge, `${dataRoot}/data/global-storage.json`, { label: 'global' });

    // Read last workspace path (may not exist on first launch)
    const lastWsResult = await storageBridge.readJson(`${dataRoot}/data/last-workspace.json`);
    const wsPath = (lastWsResult.data as any)?.path as string | undefined;
    this._workspaceFolderPath = wsPath;

    if (wsPath) {
      this._storage = new FileBackedStorage(storageBridge, `${wsPath}/.parallx/workspace-state.json`, { label: 'workspace', envelope: true });
    } else {
      // First launch or no workspace — use in-memory storage
      this._storage = new InMemoryStorage();
    }
    // (The M53 localStorage migration window CLOSED in the Retirement phase:
    // the one-shot, sentinel-gated migrateFromLocalStorage ran on every
    // install long ago and its module is deleted.)

    // Layout persistence: save/load layout state via storage
    // (handled by WorkspaceSaver — LayoutPersistence not needed directly)

    // Workspace persistence
    this._workspaceLoader = new WorkspaceLoader(this._storage);
    this._workspaceSaver = this._register(new WorkspaceSaver(this._storage));

    // Saved layouts — named body shapes, switchable from Settings.
    this._savedLayouts = new SavedLayoutStore(this._storage);
    await this._savedLayouts.load();
    this._register(settingsPanelRegistry.register(createLayoutsSettingsPanel(this)));

    // The workspace object is a placeholder until Phase 4 restores the real workspace.
    // On first launch (no folders), the user sees the welcome screen.
    this._workspace = Workspace.create('Parallx');

    // Recent workspaces manager (stored in global storage — persists across workspaces)
    this._recentWorkspaces = new RecentWorkspaces(this._globalStorage);

    // Expose global storage via DI for built-in tools
    this._services.registerInstance(IGlobalStorageService, this._globalStorage);
    this._services.registerInstance(IWorkspaceStorageService, this._storage);

    // Retirement 3.7: ONE owner for per-workspace recency (opened items +
    // palette command MRU). The palette, the dashboard widget and Home all
    // read from here instead of keeping private lists.
    this._recentsService = new RecentsService(this._storage);
    this._services.registerInstance(IRecentsService, this._recentsService);

    // Configuration system (M2 Capability 4)
    const { configService, configRegistry } = registerConfigurationServices(
      this._services,
      this._storage,
    );
    this._configService = configService;
    this._configRegistry = configRegistry;

    // ── Settings registry (Phase D step 4): CORE constructs the one
    // schema-driven registry, before any tool activates — chat used to
    // build it in its own activate, which made the Settings hub's store
    // hostage to one tool and raced everything built earlier.
    for (const d of bootstrapSettingsRegistry(this._services)) this._register(d);
    // Sealed workspace (docs/BROWSER.md phase 2): register the flag and push
    // every change to the title bar and the main-process egress chokepoint.
    {
      const reg = this._services.get(ISettingsRegistryService);
      registerSealedSetting(reg);
      // Delete policy (Recycle Bin or not, Eraser path): same push, to fs:delete.
      registerDeletePolicySettings(reg);
      this._register(reg.onDidChange((c) => {
        if (c.key === SEALED_WORKSPACE_SETTING) this._pushWorkspaceSeal();
        if (isDeletePolicySetting(c.key)) applyDeletePolicy(reg);
      }));
    }

    // Window service — abstracts Electron IPC for window controls
    const windowService = this._register(new WindowService());
    this._services.registerInstance(IWindowService, windowService);

    // ── Theme Service (M5 Capability 3) ──
    // Must be applied before layout rendering to avoid flash of unstyled content.
    // workbenchColors.ts import above ensures all tokens are registered.
    // Init user themes cache from file-backed storage before theme lookup.
    await initUserThemesCache(this._globalStorage);
    // Restore persisted theme or fall back to Dark Modern.
    // A stored High Contrast theme (retired) becomes its mode with Increase
    // Contrast on, once, and the matching editor theme from then on.
    const persistedThemeId = migrateRetiredTheme(await this._globalStorage.get(THEME_STORAGE_KEY) ?? DEFAULT_THEME_ID, this._globalStorage);
    const themeEntry = findThemeById(persistedThemeId) ?? findThemeById(DEFAULT_THEME_ID)!;
    const themeData = resolveTheme(themeEntry, colorRegistry, designTokenRegistry);
    const themeService = this._register(new ThemeService(colorRegistry, themeData, designTokenRegistry));
    themeService.applyTheme(themeData);
    this._services.registerInstance(IThemeService, themeService);
    // Appearance › Mode › Match System: follow the computer's light or dark.
    this._register(watchSystemMode(themeService, this._globalStorage));

    // ── Unified AI Config Service ──
    // Replaces AISettingsService + ParallxConfigService as single source of truth.
    await registerUnifiedAIConfigService(this._services, this._storage);

    // ── Language Models Service: late-bind storage + default model ──
    // The service was created pre-Phase-1 (no-arg), so we inject storage now.
    const lms = this._services.get(ILanguageModelsService);
    if (lms) {
      await lms.setStorage(this._globalStorage);
      // Seed the default model from the AI Settings active profile
      const aiSettings = this._services.get(IAISettingsService);
      if (aiSettings) {
        const profile = aiSettings.getActiveProfile();
        lms.setDefaultModel(profile.model.defaultModel || undefined);
        // Keep in sync when AI Settings change
        aiSettings.onDidChange((p) => {
          lms.setDefaultModel(p.model.defaultModel || undefined);
        });
      }
    }

    // ── Language Model Tools Service: late-bind storage ──
    const lmts = this._services.tryGet(ILanguageModelToolsService);
    if (lmts && 'setStorage' in lmts) {
      await (lmts as any).setStorage(this._globalStorage);
    }

    const agentTaskStore = this._services.tryGet(IAgentTaskStore);
    if (agentTaskStore) {
      await agentTaskStore.setStorage(this._storage);
    }

    const agentApprovalService = this._services.tryGet(IAgentApprovalService);
    if (agentApprovalService) {
      await agentApprovalService.setStorage(this._storage);
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // Phase 2 — Layout: delegated to base class (Layout._initializeLayout)
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Hook called by Layout._initializeLayout() after parts are registered
   * but before Part.create().  Injects IWindowService into the titlebar.
   */
  protected override _onBeforePartsCreated(): void {
    this._titlebar.setWindowService(this._services.get(IWindowService));
  }

  // ════════════════════════════════════════════════════════════════════════
  // Phase 3 — Parts: populate content, views, DnD, status bar
  // ════════════════════════════════════════════════════════════════════════

  private _initializeParts(): void {
    // 0. Create extracted controllers
    this._menuBuilder = this._register(new MenuBuilder({
      titlebar: this._titlebar,
      services: this._services,
    }));
    this._statusBarController = this._register(new StatusBarController({
      statusBar: this._statusBar as unknown as StatusBarPart,
      editorPart: this._editor as EditorPart,
      services: this._services,
      keybindingHint: (cmd) => this._keybindingHint(cmd),
      toggleStatusBar: () => this.toggleStatusBar(),
      getWorkspace: () => this._workspace,
      getWorkbenchContext: () => this._workbenchContext,
    }));

    // Contribution handler (D.1 extraction — view container/contribution event management)
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const workbenchSelf = this;
    this._contributionHandler = this._register(new WorkbenchContributionHandler({
      sidebar: this._sidebar,
      panel: this._panel,
      auxiliaryBar: this._auxiliaryBar,
      activityBarPart: this._activityBarPart,
      get rightActivityBar() { return workbenchSelf._activityBarRight; },
      toggleSidebar: () => this.toggleSidebar(),
      togglePanel: () => this.togglePanel(),
      toggleAuxiliaryBar: () => this.toggleAuxiliaryBar(),
      layoutViewContainers: () => this._layoutViewContainers(),
      removeFloatingBox: (containerId) => { this._containerBoxes.remove(containerId); },
    }));
    this._contributionHandler.setWorkbenchContext(this._workbenchContext);

    // Floating container boxes: detach into the grid, waiting shells on
    // restore, dock back by drop or button. The layout learns to resolve
    // `container:` leaves through the manager, and container drops from the
    // grid's drop controller route here.
    this._containerBoxes = this._register(new ContainerBoxManager({
      // Detached PANEL TABS ride the same pipeline: a panel view floats
      // wrapped as panelview:<id>, and docking back means returning to the
      // panel, whichever rail the gesture named.
      undockContainer: (id) => {
        if (id.startsWith('panelview:')) {
          return this._undockPanelView(id.slice('panelview:'.length));
        }
        if (id.startsWith(SECTION_BOX_PREFIX)) return undockSection(this._sidebar as SidebarPart, id);
        return this._contributionHandler.undockContainer(id);
      },
      dockContainer: (id, vc, rail) => {
        if (id.startsWith('panelview:')) {
          this._redockPanelView(id.slice('panelview:'.length), vc);
          return;
        }
        if (id.startsWith(SECTION_BOX_PREFIX)) return dockSection(this._sidebar as SidebarPart, id, vc);
        this._contributionHandler.dockContainer(id, vc, rail);
      },
      addFloatingView: (view, zone) => this.addFloatingView(view, zone),
      removeFloatingView: (viewId) => this.removeFloatingView(viewId),
      moveFloating: (viewId, zone) => {
        if (zone.kind === 'beside') {
          this.movePartBeside(viewId, zone.targetId, zone.orientation, zone.before);
        } else if (zone.kind === 'edge') {
          this.movePartToEdge(viewId, zone.orientation, zone.before);
        }
      },
      moveFloatingToEdge: (viewId, orientation, before) =>
        this.movePartToEdge(viewId, orientation, before),
      requestSave: () => this._workspaceSaver?.requestSave(),
      executeCommandFrom: (origin, id, ...args) =>
        (this._services.get(ICommandService) as CommandService).executeCommandFrom(origin, id, ...args),
    }));
    // Widget seats: widgets standing alone in the grid, rendered through
    // the dashboard's widget system (one widget system, many hosts). Their
    // drags ride the container pipeline as `widget:` ids, routed here by
    // prefix; the system itself connects when the dashboard tool activates.
    this._widgetBoxes = this._register(new WidgetBoxManager({
      addFloatingView: (view, zone) => this.addFloatingView(view, zone),
      removeFloatingView: (viewId) => this.removeFloatingView(viewId),
      moveFloating: (viewId, zone) => {
        if (zone.kind === 'beside') {
          this.movePartBeside(viewId, zone.targetId, zone.orientation, zone.before);
        } else if (zone.kind === 'edge') {
          this.movePartToEdge(viewId, zone.orientation, zone.before);
        }
      },
      moveFloatingToEdge: (viewId, orientation, before) =>
        this.movePartToEdge(viewId, orientation, before),
      requestSave: () => this._workspaceSaver?.requestSave(),
      executeCommandFrom: (origin, id, ...args) =>
        (this._services.get(ICommandService) as CommandService).executeCommandFrom(origin, id, ...args),
    }));

    this._floatingViewFactory = (viewId) =>
      viewId.startsWith(WIDGET_BOX_PREFIX)
        ? this._widgetBoxes.resolveShell(viewId)
        : this._containerBoxes.resolveShell(viewId);
    this._onContainerDropped = (containerId, zone) => {
      if (containerId.startsWith(WIDGET_BOX_PREFIX)) {
        this._widgetBoxes.handleDrop(containerId, zone);
        return;
      }
      this._containerBoxes.handleContainerDrop(containerId, zone);
    };
    this._onContainerDockRequested = (containerId, rail) => {
      if (containerId.startsWith(WIDGET_BOX_PREFIX)) return; // widgets never dock rails
      if (this._containerBoxes.has(containerId)) {
        // A detached panel view's home is the panel whatever the target
        // said; the manager's dock path routes it there.
        this._containerBoxes.dock(containerId, rail === 'panel' ? 'left' : rail);
      } else if (rail !== 'panel') {
        this._contributionHandler.moveContainerToRail(containerId, rail);
      }
    };
    // Only detached panel views may JOIN the panel; anything else dropped
    // on the panel's centre lands beside it instead. Widgets join nothing —
    // their dock zones fall back to beside splits.
    this._canContainerDockInto = (containerId, rail) => {
      if (containerId.startsWith(WIDGET_BOX_PREFIX)) return false;
      return rail !== 'panel' || containerId.startsWith('panelview:');
    };
    // Grip right-click menus offer Add Widget; the picker seats the new
    // instance beside the part whose grip was asked.
    this._onAddWidgetRequested = (anchor, partId) => {
      this.showAddWidgetMenu(anchor, {
        kind: 'beside',
        targetId: partId,
        orientation: Orientation.Vertical,
        before: false,
      });
    };
    this._connectWidgetSystem();

    // 1. Titlebar: app icon + menu bar + window controls
    this._setupTitlebar();

    // 2. View system — descriptors arrive from tool manifests via the
    // contribution pipeline (Retirement 4a: no core placeholder views).
    this._viewManager = new ViewManager();

    this._sidebarContainer = this._setupSidebarViews();
    this._panelContainer = this._setupPanelViews();
    this._auxBarContainer = this._setupAuxBarViews();

    // Wire generic containers + view manager into contribution handler
    this._contributionHandler.setViewManager(this._viewManager);
    this._contributionHandler.setGenericContainers(this._sidebarContainer, this._panelContainer, this._auxBarContainer);
    this._contributionHandler.panelViewsSlot = this._panel.element.querySelector('.panel-views') as HTMLElement;



    // 3. Editor watermark
    this._setupEditorWatermark();

    // 3b. Register editor services (EditorPart exists after Phase 2)
    this._registerEditorServices();

    // 3c. Register facade services (grids, ViewManager, workspace exist)
    this._registerFacadeServices();

    // 4. Status bar entries
    this._statusBarController.setupStatusBar();

    // 4c. The bell in the title bar, and the column's last rows.
    const notificationCenter = this._statusBarController.notificationCenter;
    if (notificationCenter) this._menuBuilder.addNotificationsButton(notificationCenter);
    this._register(seatColumnChrome(this._sidebar as SidebarPart, this._services, () => this._workspaceSaver?.requestSave()));

    // 4d. The right rail's ribbon: clicks, cross-ribbon icon drops, and
    // visibility following the rail's population.
    this._setupRightRail();

    // 5. DnD between parts
    this._dndController = this._setupDragAndDrop();

    // 6. Layout view containers + wire grid sash handlers (from Layout base)
    this._layoutViewContainers();
    this._wireGridHandlers();

    // 7. Window resize handler
    this._register(addDisposableListener(window, 'resize', this._onWindowResize));

    // 8. Command system: wire up and register built-in commands
    this._initializeCommands();

    // 9. Context system (Capability 8): context keys, focus tracking, when-clause evaluation
    this._initializeContext();

    // 9b. Subscribe to Layout events for context key updates
    this._register(this.onDidChangeZenMode((active) => {
      this._workbenchContext.setZenMode(active);
    }));
    this._register(this.onDidChangePanelMaximized((maximized) => {
      this._workbenchContext.setPanelMaximized(maximized);
    }));
    this._register(this.onDidChangePartVisibility(({ partId }) => {
      if (partId === PartId.StatusBar) {
        this._workspaceSaver?.requestSave();
      }
    }));

    // 10. Wire per-container chrome as sidebar containers arrive (Retirement
    // 4a: every sidebar container is contributed, so the wiring the old
    // builtin boot loop did inline — section context menus, draggable tabs,
    // saver registration — happens on this event instead).
    this._register(this._contributionHandler.onDidAddSidebarContainer((vc) => {
      this._wireSectionMenus(vc);
      if (this._dndController) {
        this._makeTabsDraggable(this._dndController, vc, this._sidebar.id);
      }
      this._saverViewContainers?.push(vc);
      const pending = this._pendingContainerStates.get(vc.id);
      if (pending) {
        this._pendingContainerStates.delete(vc.id);
        vc.restoreContainerState(pending);
      }
    }));
  }

  /**
   * Initialize the command system: set workbench ref, register all builtin commands,
   * and create the command palette UI.
   */
  private _commandPalette: QuickAccessWidget | undefined;
  private _initializeCommands(): void {
    const cmdService = this._services.get(ICommandService) as CommandService;
    cmdService.setWorkbench(this);
    this._register(registerBuiltinCommands(cmdService));

    // The layout's placement menus can now speak command (Phase B).
    this._menuCommandExecutor = (origin, id, ...args) =>
      cmdService.executeCommandFrom(origin, id, ...args);

    // Quick Access — unified overlay for commands + workspace switching
    this._commandPalette = new QuickAccessWidget(cmdService, this._recentsService);
    this._register(this._commandPalette); this._register(installEditorStart(this._editor.element, { recentOpens: () => this._recentsService.getRecentOpens(), hasCommand: (id) => cmdService.hasCommand(id), onDidChange: this._recentsService.onDidChangeOpens, onDidChangeSides: (this._editor as EditorPart).onDidGroupCountChange, isOpen: (i) => (this._editor as EditorPart).groups.some((g) => g.model.editors.some((e) => (i.kind === 'page' ? e.id.endsWith(`:${i.target}`) : e.uri?.scheme === 'file' && e.uri.fsPath === i.target))), onDidChangeCommand: (l) => { const a = cmdService.onDidRegisterCommand(l), b = cmdService.onDidUnregisterCommand(l); return { dispose: () => { a.dispose(); b.dispose(); } }; } }));

    // Wire editor group service for Go to Line provider
    const editorGroupSvc = this._services.get(IEditorGroupService);
    if (editorGroupSvc && this._commandPalette) {
      this._commandPalette.setEditorGroupService(editorGroupSvc);
    }

    console.log(
      '[Workbench] Registered %d built-in commands, command palette ready',
      cmdService.getCommands().size,
    );
  }

  /**
   * Initialize the context key system (Capability 8):
   *  1. Retrieve ContextKeyService from DI
   *  2. Wire CommandService to use real when-clause evaluation
   *  3. Create FocusTracker
   *  4. Create WorkbenchContextManager and wire all part visibility + view tracking
   */
  private _initializeContext(): void {
    // 1. Get context key service from DI
    this._contextKeyService = this._services.get(IContextKeyService) as ContextKeyService;

    // 2. Wire the CommandService to evaluate when-clauses via the context key service
    const cmdService = this._services.get(ICommandService) as CommandService;
    cmdService.setContextKeyService(this._contextKeyService);

    // 3. Focus tracker — monitors DOM focusin/focusout and updates context
    this._focusTracker = this._register(new FocusTracker(this._container, this._contextKeyService));

    // 4. Workbench context manager — standard context keys for structure
    this._workbenchContext = this._register(
      new WorkbenchContextManager(this._contextKeyService, this._focusTracker),
    );

    // 5. Track part visibility
    this._workbenchContext.trackPartVisibility(this._sidebar, CTX_SIDEBAR_VISIBLE);
    this._workbenchContext.trackPartVisibility(this._panel, CTX_PANEL_VISIBLE);
    this._workbenchContext.trackPartVisibility(this._auxiliaryBar, CTX_AUXILIARY_BAR_VISIBLE);
    this._workbenchContext.trackPartVisibility(this._statusBar, CTX_STATUS_BAR_VISIBLE);

    // 6. Track view manager active view
    this._workbenchContext.trackViewManager(this._viewManager);

    // 7. Initial editor group state (Capability 9 will update these dynamically)
    this._workbenchContext.setEditorGroupCount(1);

    // 8. Wire the command palette's when-clause filtering & focus trapping
    if (this._commandPalette) {
      this._commandPalette.setContextKeyService(this._contextKeyService);
      if (this._focusTracker) {
        this._commandPalette.setFocusTracker(this._focusTracker);
      }
    }

    console.log('[Workbench] Context key system initialized (%d context keys)', this._contextKeyService.getAllContext().size);
  }

  // ════════════════════════════════════════════════════════════════════════
  // Phase 4 — Workspace Restore
  // ════════════════════════════════════════════════════════════════════════

  private async _restoreWorkspace(): Promise<void> {
    // Load workspace state from file-backed storage (already scoped to workspace path)
    const savedState = await this._workspaceLoader.load();

    // Detect contaminated state — if restored folders don't include the
    // workspace folder path, this state was written by a previous buggy seeding
    // pass and must be discarded.
    const stateIsValid = savedState && this._workspaceFolderPath
      ? this._validateRestoredFolders(savedState)
      : true; // no folder path to check against → trust the state

    if (savedState && stateIsValid) {
      this._workspace = Workspace.fromSerialized(savedState.identity, savedState.metadata);
      this._restoredState = savedState;
      console.log('[Workbench] Loaded workspace "%s" (v%d)', savedState.identity.name, savedState.version);
    } else if (this._workspaceFolderPath) {
      // No valid state but we have a folder path — either first time opening
      // this folder, or the stored state was contaminated and discarded.
      if (savedState && !stateIsValid) {
        console.warn('[Workbench] Discarded contaminated workspace state — folders did not match workspace path');
      }
      const folderUri = URI.file(this._workspaceFolderPath);
      const ws = Workspace.create(folderUri.basename, this._workspaceFolderPath);
      ws.setFolders([{ uri: folderUri, name: folderUri.basename, index: 0 }]);
      const defaultState = ws.createDefaultState(
        this._container.clientWidth,
        this._container.clientHeight,
      );
      this._workspace = ws;
      this._restoredState = defaultState;
      console.log('[Workbench] Initialized new workspace for folder "%s"', folderUri.basename);
    } else {
      console.log('[Workbench] No saved workspace state and no folder — using defaults');
    }

    // Apply restored state to live parts, views, and containers
    this._applyRestoredState();

    // The tree is settled. A widget instance with no seat in it (a save
    // from before hidden seats persisted, a preset that lacked it) gets one
    // back at the right edge instead of sitting unreachable in the database.
    this._widgetBoxes.settleTree();

    // Restore workspace folders from saved state
    if (this._restoredState?.folders) {
      this._workspace.restoreFolders(this._restoredState.folders);
    }

    // The folders are settled, so the main process can be told which root
    // this window is allowed to read and write. This happens HERE, in Phase
    // 4, because Phase 5 activates tools and the first of them reads files.
    await this._registerFsPathGateRoot();
    this._workspaceListeners.add(this._workspace.onDidChangeFolders(() => {
      void this._registerFsPathGateRoot();
    }));

    // ── Reconcile durable workspace identity BEFORE Phase 5 ──
    // The durable identity file (.parallx/workspace-identity.json) in the
    // first workspace folder is the authoritative source of truth for the
    // workspace UUID.  We must reconcile it here — after folders are
    // restored but before Phase 5 creates enablement storage, database,
    // chat service, or any other consumer that binds to workspace.id.
    // Previously this ran inside _openDatabaseForWorkspace (Phase 5),
    // which meant adoptId() could change the UUID *after* enablement
    // storage was already namespaced to the old ID.
    const restoredFolders = this._workspace.folders;
    if (restoredFolders.length > 0) {
      await this._reconcileDurableWorkspaceId(restoredFolders[0].uri.fsPath);
    }

    // Update the titlebar IMMEDIATELY after folder restore, before any
    // fallible async operations.  Phase 3 ran before folders were loaded,
    // so the label is still "Parallx".  Moving this here ensures
    // the correct name appears even if later operations throw (the
    // lifecycle catches & swallows errors, which would silently skip the
    // title update if it were at the end of this method).
    this._titlebar.setWorkspaceName(this._workspace.displayName);
    this._pushWorkspaceSeal(); applyDeletePolicy(this._services.get(ISettingsRegistryService));

    // Configure the saver with live sources so subsequent saves capture real state
    this._configureSaver();

    // Wire file editor resolver + pane factories BEFORE restoring editors.
    // The pane factory maps input types (PdfEditorInput, ImageEditorInput, etc.)
    // to their rendering panes. Without this, restored editors fall through to
    // PlaceholderEditorPane and render as plain text.
    this._initFileEditorResolver();

    // Register built-in editor deserializers (File, PDF, Image, Markdown
    // preview, Settings, Keybindings). Tool-backed editors register their
    // own deserializers during activation via EditorsBridge.
    // The actual editor restore is deferred to Phase 5 (after tools have
    // activated) so canvas/budget/media-organizer/workspace-graph/etc.
    // tabs can be reconstructed too.
    if (this._restoredState?.editors) {
      this._registerEditorDeserializers();
    }

    // Persist the initial state so there is always a storage entry for the
    // active workspace.
    await this._workspaceSaver.save();

    // Only add to recent list if workspace has actual folders (not first-launch placeholder)
    if (this._workspace.folders.length > 0) {
      await this._recentWorkspaces.add(this._workspace);
    }

    // Update context keys for workspace state
    if (this._workbenchContext) {
      this._workbenchContext.setWorkspaceLoaded(true);

      const folderCount = this._workspace.folders.length;
      this._workbenchContext.setWorkspaceFolderCount(folderCount);
      this._workbenchContext.setWorkbenchState(
        folderCount === 0 ? 'empty' : 'folder',
      );

      // Subscribe to folder changes for live context key updates
      this._workspaceListeners.add(this._workspace.onDidChangeFolders(() => {
        const count = this._workspace.folders.length;
        this._workbenchContext.setWorkspaceFolderCount(count);
        this._workbenchContext.setWorkbenchState(
          count === 0 ? 'empty' : 'folder',
        );
        this._statusBarController.updateWindowTitle();
        // Update breadcrumbs in editor groups
        this._updateEditorBreadcrumbs();
      }));
    }

    // Push workspace folders to editor part for breadcrumbs
    this._updateEditorBreadcrumbs();

    // Start file watchers for workspace folders (M4 — file watcher → tree refresh)
    this._startWorkspaceFolderWatchers();

    // Load persisted configuration values (Cap 4)
    if (this._configService) {
      await this._configService.load();
    }

    // Phase 4 may have replaced this._workspace with a deserialized object.
    // Fire onDidSwitchWorkspace so that the WorkspaceService (and any other
    // listener) re-binds its event subscriptions to the live workspace.
    this._onDidSwitchWorkspace.fire(this._workspace);

    // Safety-net: re-set the titlebar in case onDidSwitchWorkspace
    // handlers or folder changes altered the display name since the
    // early update above (after restoreFolders).
    this._titlebar.setWorkspaceName(this._workspace.displayName);
    this._pushWorkspaceSeal(); applyDeletePolicy(this._services.get(ISettingsRegistryService));

    // Begin the workspace session.
    // Services can now read sessionManager.activeContext for identity,
    // log prefix, and abort signal.
    const sessionMgr = this._services.get(ISessionManager);
    if (sessionMgr) {
      const roots = this._workspace.folders.map(f => f.uri);
      sessionMgr.beginSession(this._workspace.id, roots);
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // Teardown helper — save current layout
  // ════════════════════════════════════════════════════════════════════════

  private async _saveLayoutState(): Promise<void> {
    try {
      await this._workspaceSaver.save();
    } catch (err) {
      console.error('[Workbench] Failed to save workspace state:', err);
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // Validate restored workspace state
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Check that at least one folder in the restored state matches the
   * workspace folder path from last-workspace.json. If none match, the
   * state file was contaminated by a previous buggy seeding pass and
   * should be discarded.
   */
  private _validateRestoredFolders(
    state: WorkspaceState,
  ): boolean {
    if (!this._workspaceFolderPath || !state.folders?.length) return true;
    const expected = this._workspaceFolderPath.replace(/\\/g, '/').toLowerCase();
    return state.folders.some((f) => {
      // Serialized folder paths use URI format ("/C:/Users/…") while
      // _workspaceFolderPath is a native Windows path ("C:/Users/…").
      // Strip the leading "/" so the comparison matches.
      let folderPath = f.path.replace(/\\/g, '/').toLowerCase();
      if (folderPath.startsWith('/') && /^\/[a-z]:/i.test(folderPath)) {
        folderPath = folderPath.slice(1);
      }
      return folderPath === expected;
    });
  }

  // ════════════════════════════════════════════════════════════════════════
  // Apply restored workspace state to live subsystems
  // ════════════════════════════════════════════════════════════════════════

  private _applyRestoredState(): void {
    const state = this._restoredState;
    if (!state) return;

    // 0. Restore the saved body tree — part POSITIONS and sizes in one
    // step. Presence in the tree is visibility, so when this succeeds the
    // per-part visibility switches below are skipped for the body parts.
    // Saves from the old three-grid model fail its validation (their grid
    // carries titlebar/statusbar leaves) and take the legacy path instead.
    const treeRestored = this.restoreBodyTree(state.layout?.grid);

    // 0a1. Seats hidden with their area at save time are out of that tree.
    // Register their shells, and the memory that brings them back, BEFORE
    // the prune below reads them as dropped.
    if (treeRestored) this.restoreHiddenAreas(state.layout?.hiddenAreas);

    // 0a2. The restored tree may have replaced boxes wholesale; any box
    // whose leaf did not survive re-docks its container instead of losing
    // it.
    if (treeRestored) {
      this._containerBoxes.pruneAbsent(new Set(this.floatingViewIds()));
      this._widgetBoxes.pruneAbsent(new Set(this.floatingViewIds()));
    }

    // 0b. Restore container rails — where the user docked each container.
    // Docked placements go to the handler (applied now if the container
    // exists, pending otherwise); floating placements are realised by the
    // tree's box shells, seated as their containers arrive.
    if (state.containerRails?.length) {
      const docked = state.containerRails.filter(
        (e): e is { id: string; rail: 'left' | 'right' } => e.rail !== 'floating',
      );
      this._contributionHandler.setPendingRailAssignments(docked);
      for (const entry of docked) {
        this._contributionHandler.applyPendingRailAssignment(entry.id);
      }
      this._containerBoxes.seatWaiting();
    }

    // 1. Restore part visibility and sizes.
    // Parts that live in the grid (sidebar, panel, aux bar) must use
    // their toggle methods — not bare setVisible() — so the grid adds
    // or removes the view correctly. A bare setVisible() only flips the
    // CSS class and leaves the grid allocating space for a hidden part,
    // causing the editor not to fill the full height when the panel was
    // hidden at save-time.
    for (const partSnap of state.parts) {
      // The right ribbon is dynamic chrome outside the part registry, but
      // its icon order persists like any part's data.
      const part = (this._partRegistry.getPart(partSnap.partId) as Part | undefined)
        ?? (partSnap.partId === PartId.ActivityBarRight ? this._activityBarRight : undefined);
      if (!part) continue;

      // Restore visibility — use toggle methods for grid-managed parts
      if (part.visible !== partSnap.visible) {
        switch (partSnap.partId) {
          case PartId.AuxiliaryBar:
            if (!treeRestored) this.toggleAuxiliaryBar();
            break;
          case PartId.Panel:
            if (!treeRestored) this.togglePanel();
            break;
          case PartId.Sidebar:
            // Sidebar toggle has animation; skip it during restore.
            // Directly remove from grid + set invisible.
            if (treeRestored) break;
            if (part.visible && !partSnap.visible) {
              this._grid.removeView(this._sidebar.id);
              part.setVisible(false);
              this._grid.layout();
            } else if (!part.visible && partSnap.visible) {
              part.setVisible(true);
              this._grid.addView(this._sidebar, this._lastSidebarWidth);
              this._grid.moveViewToEdge(
                this._sidebar.id, Orientation.Horizontal, true, this._lastSidebarWidth,
              );
              this._grid.layout();
            }
            break;
          case PartId.StatusBar:
            this.toggleStatusBar();
            break;
          default:
            part.setVisible(partSnap.visible);
            break;
        }
      }

      // Restore part-specific data
      if (partSnap.data) {
        part.restoreState({
          id: partSnap.partId,
          visible: partSnap.visible,
          width: partSnap.width,
          height: partSnap.height,
          position: part.position,
          data: partSnap.data,
        });
      }
    }

    // 1b-1d. Restore companion strip sizes — always remember the saved size
    //        so the toggles use it on re-show; only resize the live grid
    //        when the part is currently visible. resizeView finds the part
    //        wherever it sits in the tree, so there is no sash index to get
    //        wrong here any more.
    const sidebarSnap = state.parts.find(p => p.partId === PartId.Sidebar);
    if (sidebarSnap?.width && sidebarSnap.width > 0) {
      this._lastSidebarWidth = sidebarSnap.width;
      if (!treeRestored && this._sidebar.visible) {
        this._grid.resizeView(this._sidebar.id, sidebarSnap.width);
      }
    }

    const panelSnap = state.parts.find(p => p.partId === PartId.Panel);
    if (panelSnap?.height && panelSnap.height > 0) {
      this._lastPanelHeight = panelSnap.height;
      if (!treeRestored && this._panel.visible) {
        this._grid.resizeView(this._panel.id, panelSnap.height);
      }
    }

    const auxBarSnap = state.parts.find(p => p.partId === PartId.AuxiliaryBar);
    if (auxBarSnap?.width && auxBarSnap.width > 0) {
      this._lastAuxBarWidth = auxBarSnap.width;
      if (!treeRestored && this._auxBarVisible) {
        this._grid.resizeView(this._auxiliaryBar.id, auxBarSnap.width);
      }
    }

    // 2. Restore view container states (tab order + active view). Generic
    // containers exist now and restore directly; contributed sidebar
    // containers arrive when their tools activate, so their snapshots wait
    // in _pendingContainerStates and apply on the handler's add event.
    // (The old builtin-map restore matched NOTHING: the saver stored those
    // containers under their ViewContainer ids — 'sidebar.view.explorer' —
    // while this map was keyed 'view.explorer'. Builtin container state
    // never actually restored; contributed state now does.)
    const containerMap = new Map<string, ViewContainer>([
      ['sidebar', this._sidebarContainer],
      ['panel', this._panelContainer],
    ]);
    if (this._auxBarContainer) {
      containerMap.set('auxiliaryBar', this._auxBarContainer);
    }

    for (const vcSnap of state.viewContainers) {
      const container = containerMap.get(vcSnap.containerId);
      if (!container) {
        this._pendingContainerStates.set(vcSnap.containerId, {
          activeViewId: vcSnap.activeViewId,
          tabOrder: vcSnap.tabOrder,
          hiddenTabs: vcSnap.hiddenTabs,
        });
        continue;
      }

      container.restoreContainerState({
        activeViewId: vcSnap.activeViewId,
        tabOrder: vcSnap.tabOrder,
        hiddenTabs: vcSnap.hiddenTabs,
      });
    }

    // 3. Restore per-view states
    for (const viewSnap of state.views) {
      const view = this._viewManager.getView(viewSnap.viewId);
      if (view && viewSnap.state) {
        view.restoreState(viewSnap.state);
      }
    }

    // 4. Restore context (active part / focused view)
    if (state.context.focusedView) {
      const view = this._viewManager.getView(state.context.focusedView);
      if (view) {
        try { view.focus(); } catch { /* best-effort */ }
      }
    }

    console.log('[Workbench] Restored workspace state for "%s"', state.identity.name);
  }

  // ════════════════════════════════════════════════════════════════════════
  // Build editor snapshot for workspace persistence
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Serialize all open editor groups and their editors into a snapshot.
   * Captures: typeId, inputId, pinned, reconstruction data, and active pane view state.
   */
  private _buildEditorSnapshot(): SerializedEditorSnapshot {
    try {
      const editorPart = this._editor as EditorPart;
      const groups = editorPart.groups;
      const activeGroup = editorPart.activeGroup;

      const serializedGroups = groups.map(group => {
        const serialized = group.model.serialize();
        const editors: SerializedEditorInputSnapshot[] = serialized.editors.map((entry, i) => {
          // Capture view state from the active pane of the active editor
          let state: Record<string, unknown> | undefined;
          if (i === serialized.activeEditorIndex && group.activePane) {
            try { state = group.activePane.saveViewState(); } catch { /* best-effort */ }
          }
          return {
            typeId: entry.typeId,
            inputId: entry.inputId,
            pinned: entry.pinned,
            data: entry.data,
            state,
          };
        });
        return { id: group.id, editors, activeEditorIndex: serialized.activeEditorIndex };
      });

      return {
        groups: serializedGroups,
        activeGroupIndex: activeGroup ? groups.indexOf(activeGroup) : 0,
        activeGroupId: activeGroup?.id,
      };
    } catch (err) {
      console.error('[Workbench] Failed to build editor snapshot:', err);
      return createDefaultEditorSnapshot();
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // Restore editor state from snapshot
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Reopen editors from a serialized snapshot.
   * Creates additional editor groups as needed.
   * Errors for individual editors are swallowed — partial restore is acceptable.
   *
   * Called in Phase 5 (after tool activation) so tool-backed editors
   * (canvas pages and every editor a tool registers) can be restored
   * alongside built-in editors (files, PDFs, images, etc.). For
   * editors whose owning tool has not yet activated (e.g. an external tool
   * with `onCommand` activation), the owning tool is activated on demand from
   * its manifest's `contributes.editors[].typeId` mapping.
   */
  private async _restoreEditors(snapshot: SerializedEditorSnapshot): Promise<void> {
    const editorPart = this._editor as EditorPart;

    // Filter out groups with no restorable editors
    const nonEmptyGroups = snapshot.groups.filter(g => g.editors.length > 0);
    if (nonEmptyGroups.length === 0) return;

    // Build typeId → toolId map from all registered tools' manifests so we can
    // proactively activate the owning tool for a tool-backed editor whose
    // deserializer isn't registered yet (lazy-activated tools).
    const editorTypeOwners = this._collectEditorTypeOwners();

    // ── Phase 1: activate all owning tools CONCURRENTLY (deduped) ──
    // The old per-editor `await activate()` serialized every lazy tool
    // activation into the boot path; unique tools can activate in parallel.
    const toolsToActivate = new Set<string>();
    for (const groupSnap of nonEmptyGroups) {
      for (const editorSnap of groupSnap.editors) {
        if (hasEditorInputDeserializer(editorSnap.typeId)) continue;
        const ownerToolId =
          (typeof editorSnap.data?.ownerToolId === 'string'
            ? (editorSnap.data.ownerToolId as string)
            : undefined)
          ?? editorTypeOwners.get(editorSnap.typeId);
        // A tab owned by a disabled extension does not bring it back to life.
        if (ownerToolId && this._toolActivator && !this._toolActivator.isActivated(ownerToolId)
            && (this._toolEnablementService?.isEnabled(ownerToolId) ?? true)) {
          toolsToActivate.add(ownerToolId);
        }
      }
    }
    if (toolsToActivate.size > 0 && this._toolActivator) {
      await Promise.allSettled([...toolsToActivate].map(async (toolId) => {
        try {
          await this._toolActivator!.activate(toolId);
        } catch (err) {
          console.warn('[Workbench] Failed to activate tool "%s" for editor restore:', toolId, err);
        }
      }));
    }

    // ── Phase 2: insert tabs synchronously, instantiate ONE pane per group ──
    // Background tabs go straight into the group MODEL (synchronous → tab
    // order is exactly snapshot order, and no pane work happens). The old
    // path awaited a full `openEditor` per tab, which rebuilt the group's
    // active pane once per background tab — N sequential pane setInput()s
    // of which only the last survived. Only the visible editor of each
    // group needs a pane; groups restore concurrently.
    // ── Phase 1b: the group grid — the splits' shape and sizes ──
    // Saved with the layout since 2026-09-15, keyed by the group ids the
    // snapshot carries. Earlier saves have neither and take the old route:
    // one more group to the right per snapshot group, split at the middle.
    const savedGrid = this._restoredState?.layout?.editorGrid;
    const leafGroups = savedGrid && nonEmptyGroups.every((g) => typeof g.id === 'string')
      ? editorPart.restoreGroupLayout(savedGrid)
      : undefined;

    const groupOpens: Promise<void>[] = [];
    const mergedRestores = new Map<string, string>(); // saved tabs a tool now brings back as one (restoreMerge.ts)

    for (let gi = 0; gi < nonEmptyGroups.length; gi++) {
      const groupSnap = nonEmptyGroups[gi];

      // The group this snapshot group's tabs belong in: the leaf saved under
      // its id, or (old saves) the gi-th group, created to the right.
      let group: ReturnType<EditorPart['getGroup']>;
      if (leafGroups) {
        group = groupSnap.id ? leafGroups.get(groupSnap.id) : undefined;
        if (!group) {
          const last = editorPart.groups[editorPart.groups.length - 1];
          group = last ? editorPart.addGroup(last.id, GroupDirection.Right) : undefined;
        }
      } else {
        group = editorPart.groups[gi];
        if (!group && gi > 0) {
          group = editorPart.addGroup(editorPart.groups[gi - 1].id, GroupDirection.Right);
        }
      }
      if (!group) continue;

      let activeRestore: { input: IEditorInput; pinned: boolean; state?: Record<string, unknown> } | undefined;
      let firstRestore: { input: IEditorInput; pinned: boolean } | undefined;

      for (let ei = 0; ei < groupSnap.editors.length; ei++) {
        const editorSnap = groupSnap.editors[ei];
        try {
          const input = deserializeEditorInput(editorSnap.typeId, editorSnap.data);
          if (!input) continue;

          if (!admitRestoredEditor(group.model, input, { typeId: editorSnap.typeId, pinned: editorSnap.pinned, wasShowing: ei === groupSnap.activeEditorIndex }, mergedRestores)) continue;

          if (ei === groupSnap.activeEditorIndex) {
            activeRestore = { input, pinned: editorSnap.pinned, state: editorSnap.state };
          }
          if (!firstRestore) {
            firstRestore = { input, pinned: editorSnap.pinned };
          }
        } catch (err) {
          console.warn('[Workbench] Failed to restore editor "%s":', editorSnap.typeId, err);
        }
      }

      // Show the group's visible editor (fall back to the first restorable
      // one when the recorded active editor failed to deserialize, so the
      // group never renders tabs over an empty pane).
      const toShow = activeRestore ?? firstRestore;
      if (toShow) {
        const groupId = group.id;
        groupOpens.push((async () => {
          try {
            await editorPart.openEditor(toShow.input, {
              pinned: toShow.pinned,
              activation: EditorActivation.Activate,
            }, groupId);

            // Apply view state to the active editor's pane
            const state = activeRestore?.state;
            if (state && group.activePane) {
              try {
                group.activePane.restoreViewState(state);
              } catch { /* best-effort — pane may not support view state */ }
            }
          } catch (err) {
            console.warn('[Workbench] Failed to show restored editor for group "%s":', groupId, err);
          }
        })());
      }
    }

    await Promise.allSettled(groupOpens);

    // A restored leaf whose tabs did not come back (a group empty at save
    // time, or whose every editor failed to deserialize) is not kept as an
    // empty pane.
    if (leafGroups) {
      for (const group of editorPart.groups) {
        if (group.isEmpty && editorPart.groupCount > 1) editorPart.removeGroup(group.id);
      }
    }

    // Activate the correct group: by id when the save carries one, by
    // index otherwise.
    const activeById = snapshot.activeGroupId ? leafGroups?.get(snapshot.activeGroupId) : undefined;
    if (activeById && editorPart.getGroup(activeById.id)) {
      editorPart.activateGroup(activeById.id);
    } else {
      const targetGroupIdx = Math.min(snapshot.activeGroupIndex, editorPart.groups.length - 1);
      if (targetGroupIdx >= 0 && editorPart.groups[targetGroupIdx]) {
        editorPart.activateGroup(editorPart.groups[targetGroupIdx].id);
      }
    }

    console.log('[Workbench] Restored %d editor group(s)', nonEmptyGroups.length);
  }

  /**
   * Scan the tool registry for `contributes.editors[].typeId` and build a
   * `typeId → toolId` map. Used during editor restore to look up the owning
   * tool for an editor that needs lazy activation.
   */
  private _collectEditorTypeOwners(): Map<string, string> {
    const map = new Map<string, string>();
    if (!this._services.has(IToolRegistryService)) return map;
    const registry = this._services.get(IToolRegistryService) as unknown as ToolRegistry;
    for (const entry of registry.getAll()) {
      const editors = entry.description.manifest.contributes?.editors;
      if (!editors) continue;
      for (const ed of editors) {
        if (ed.typeId && !map.has(ed.typeId)) {
          map.set(ed.typeId, entry.description.manifest.id);
        }
      }
    }
    return map;
  }

  // ════════════════════════════════════════════════════════════════════════
  // Configure the WorkspaceSaver with live sources
  // ════════════════════════════════════════════════════════════════════════

  private _configureSaver(): void {
    const allParts = [
      this._titlebar,
      this._activityBarPart,
      ...(this._activityBarRight ? [this._activityBarRight] : []),
      this._sidebar,
      this._editor,
      this._auxiliaryBar,
      this._panel,
      this._statusBar,
    ];

    // LIVE array: contributed sidebar containers push into it as they
    // arrive (the on-add subscription), so their state saves too — which
    // the builtin path never actually achieved (its ids never matched at
    // restore). Seeded with any that arrived before the saver wired up.
    const allContainers: ViewContainer[] = [this._panelContainer];
    for (const vc of this._contributionHandler.contributedSidebarContainers.values()) {
      allContainers.push(vc);
    }
    if (this._auxBarContainer) {
      allContainers.push(this._auxBarContainer);
    }
    this._saverViewContainers = allContainers;

    this._workspaceSaver.setSources({
      workspace: this._workspace,
      containerWidth: this._container.clientWidth,
      containerHeight: this._container.clientHeight,
      parts: allParts,
      viewContainers: allContainers,
      viewManager: this._viewManager,
      layoutSerializer: () => {
        // The REAL body tree — part positions included. The old model saved
        // a regenerated default here, which is why a relocated part never
        // survived a restart.
        return {
          version: LAYOUT_SCHEMA_VERSION,
          grid: this.serializeBodyTree(),
          hiddenAreas: this.serializeHiddenAreas(),
          // The editor group grid: the splits' shape and sizes, keyed by the
          // group ids the editor snapshot carries.
          editorGrid: (this._editor as EditorPart).serializeGroupLayout(),
          parts: [],
          views: [],
        };
      },
      railProvider: () => [
        ...this._contributionHandler.railAssignments(),
        ...this._containerBoxes.floatingContainerIds().map(
          (id) => ({ id, rail: 'floating' as const }),
        ),
      ],
      contextProvider: () => {
        return {
          activePart: undefined,
          focusedView: this._viewManager.activeViewId,
          activeEditor: undefined,
          activeEditorGroup: undefined,
        };
      },
      editorProvider: () => this._buildEditorSnapshot(),
    });

    // Wire auto-save on structural changes (dispose old listeners first)
    this._saverListeners.clear();
    this._saverListeners.add(this._grid.onDidChange(() => this._workspaceSaver.requestSave()));
    // The editor group grid too: a sash drag between groups is a layout
    // change like any other.
    const editorGrid = (this._editor as EditorPart).grid;
    if (editorGrid) {
      this._saverListeners.add(editorGrid.onDidChange(() => this._workspaceSaver.requestSave()));
    }
    this._saverListeners.add(this._activityBarPart.onDidChangeIconOrder(() => this._workspaceSaver.requestSave()));
    for (const bar of [this._activityBarPart, this._activityBarRight]) {
      if (bar) this._saverListeners.add(bar.onDidChangeHiddenIcons(() => this._workspaceSaver.requestSave()));
    }

    // Wire auto-save on editor changes (open, close, activate)
    const editorService = this._services.has(IEditorService) ? this._services.get(IEditorService) : undefined;
    const editorGroupService = this._services.has(IEditorGroupService) ? this._services.get(IEditorGroupService) : undefined;
    if (editorService) {
      this._saverListeners.add(editorService.onDidChangeOpenEditors(() => this._workspaceSaver.requestSave()));
      this._saverListeners.add(editorService.onDidActiveEditorChange(() => this._workspaceSaver.requestSave()));
    }
    if (editorGroupService) {
      this._saverListeners.add(editorGroupService.onDidGroupCountChange(() => this._workspaceSaver.requestSave()));
      this._saverListeners.add(editorGroupService.onDidActiveGroupChange(() => this._workspaceSaver.requestSave()));
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // Titlebar setup (M3 Capability 1 — service-wired, data-driven)
  // ════════════════════════════════════════════════════════════════════════

  private _setupTitlebar(): void {
    // Task 1.1: Wire workspace name reactively (VS Code style: folder name for single-root)
    this._titlebar.setWorkspaceName(this._workspace.displayName);
    this._pushWorkspaceSeal(); applyDeletePolicy(this._services.get(ISettingsRegistryService));

    // Track per-workspace subscriptions so they can be rebound when the
    // workspace object is replaced (Phase 4 replaces this._workspace).
    let wsFolderSub: IDisposable | undefined;
    let wsRenameSub: IDisposable | undefined;

    const bindWorkspaceEvents = (ws: Workspace) => {
      // Dispose old subscriptions (they point at the previous workspace object)
      wsFolderSub?.dispose();
      wsRenameSub?.dispose();

      // Update when folders change (add/remove folder changes the display name)
      wsFolderSub = ws.onDidChangeFolders(() => {
        this._titlebar.setWorkspaceName(this._workspace.displayName);
    this._pushWorkspaceSeal(); applyDeletePolicy(this._services.get(ISettingsRegistryService));
      });

      // A9: Update titlebar and window title when workspace is renamed
      wsRenameSub = ws.onDidRename(() => {
        this._titlebar.setWorkspaceName(this._workspace.displayName);
    this._pushWorkspaceSeal(); applyDeletePolicy(this._services.get(ISettingsRegistryService));
        this._statusBarController.updateWindowTitle();
      });
    };

    // Bind to the initial workspace
    bindWorkspaceEvents(this._workspace);

    // Subscribe to workspace switches so the label updates automatically
    // AND rebind per-workspace events to the new workspace object.
    this._register(this._onDidSwitchWorkspace.event((ws) => {
      this._titlebar.setWorkspaceName(ws.displayName);
      bindWorkspaceEvents(ws);
    }));

    // Clean up per-workspace subs when the workbench is disposed
    this._register({ dispose: () => { wsFolderSub?.dispose(); wsRenameSub?.dispose(); } });

    // Task 1.2: Register default menu bar items via contribution system
    this._menuBuilder.registerDefaultMenuBarItems();

    // Task 1.1: Clicking workspace name opens Quick Access in general mode
    this._register(this._titlebar.onDidClickWorkspaceName(() => {
      this.showQuickOpen();
    }));

    // ── Title-bar layout controls — toggle the side bars + bottom panel ──
    // The titlebar's right slot is created in TitlebarPart.createContent, which
    // can run AFTER this wiring — so wait (retry per frame) until the slot
    // exists, then prepend the three glyph buttons left of the window controls.
    // `is-on` (filled pane region) tracks live visibility.
    {
      const addLayoutControls = (attempt = 0): void => {
        const slot = this._titlebar.rightSlot;
        if (!slot) {
          if (attempt < 60) requestAnimationFrame(() => addLayoutControls(attempt + 1));
          return;
        }
        if (slot.querySelector('.titlebar-layout-controls')) return; // idempotent
        const layoutGroup = document.createElement('div');
        layoutGroup.className = 'titlebar-layout-controls';
        // The buttons address AREAS, not parts: each glyph is a region of
        // the window, and pressing it hides whatever occupies that region.
        // A panel exiled to the left edge belongs to the LEFT button now —
        // an icon that still claimed it while pointing at the bottom would
        // be lying about the layout. `is-on` = the area is occupied, synced
        // on every visibility change AND every tree change, since drags
        // move occupants between areas without any part toggling.
        const makeToggle = (svg: string, label: string, area: BodyArea): void => {
          const btn = document.createElement('button');
          btn.className = 'titlebar-layout-btn';
          btn.type = 'button';
          btn.title = label;
          btn.setAttribute('aria-label', label); this._register(declareControl(btn, { id: `titlebar.layout.${area}`, label, kind: 'toggle', state: () => ({ kind: 'pressed', value: btn.classList.contains('is-on') }) }));
          btn.innerHTML = svg;
          btn.addEventListener('click', (e) => { e.stopPropagation(); this.toggleArea(area); });
          const syncState = () => btn.classList.toggle('is-on', this.isAreaOccupied(area));
          syncState();
          this._register(this.onDidChangePartVisibility(() => syncState()));
          this._register(this._grid.onDidChange(() => syncState()));
          layoutGroup.appendChild(btn);
        };
        // Search Commands: an icon like its neighbours, not a field in the
        // middle of the bar. It is also on the gear menu and its shortcut.
        {
          const btn = document.createElement('button');
          btn.className = 'titlebar-layout-btn titlebar-search-btn';
          btn.type = 'button';
          const key = this._keybindingHint('workbench.action.showCommands') ?? formatKeybindingForDisplay('ctrl+shift+p');
          btn.title = `Search Commands (${key})`;
          btn.setAttribute('aria-label', 'Search Commands'); this._register(declareControl(btn, { id: 'titlebar.searchCommands', label: 'Search Commands', kind: 'iconButton' }));
          btn.innerHTML = ICON_SEARCH;
          btn.addEventListener('click', (e) => { e.stopPropagation(); this.toggleCommandPalette(); });
          layoutGroup.appendChild(btn);
          const gap = document.createElement('span');
          gap.className = 'titlebar-layout-gap';
          layoutGroup.appendChild(gap);
        }
        makeToggle(ICON_SIDEBAR, 'Toggle Left Area', 'left');
        makeToggle(ICON_PANEL, 'Toggle Bottom Area', 'bottom');
        makeToggle(ICON_AUX, 'Toggle Right Area', 'right');
        // Prepend so the toggles land to the LEFT of the min/max/close controls.
        slot.prepend(layoutGroup);
      };
      addLayoutControls();
    }

    // P1.5: Window inactive state — toggle `.inactive` on titlebar when window loses/gains focus
    // VS Code dims titlebar text and window controls when the window is not focused.
    const titlebarEl = this._titlebar.element;
    const onBlur = () => titlebarEl.classList.add('inactive');
    const onFocus = () => titlebarEl.classList.remove('inactive');
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    this._register(toDisposable(() => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    }));
    // Initialise: if window is already blurred (e.g. DevTools focused), set inactive
    if (!document.hasFocus()) {
      titlebarEl.classList.add('inactive');
    }

    console.log('[Workbench] Title bar wired to services');
  }

  // ════════════════════════════════════════════════════════════════════════
  // Sidebar views
  // ════════════════════════════════════════════════════════════════════════

  private _setupSidebarViews(): ViewContainer {
    // ── ONE sidebar path (Retirement 4a) ─────────────────────────────────
    // No containers are created here. Explorer and Search — like every
    // other sidebar container — are manifest contributions seated by the
    // contribution handler when their tools activate, exactly the journey
    // the panel made at M86 (eager core placeholders froze panel views as
    // empty voids). This method wires the sidebar CHROME: the slots, the
    // icon-click handler, the header label and its actions menu — and
    // returns the generic catch-all container for stray views that target
    // 'sidebar' (which is no longer an alias of Explorer).
    // ─────────────────────────────────────────────────────────────────────

    // Cache sidebar views slot in contribution handler
    this._contributionHandler.sidebarViewsSlot = this._sidebar.element.querySelector('.sidebar-views') as HTMLElement;
    const sidebarContent = this._contributionHandler.sidebarViewsSlot;

    const defaultContainer = new ViewContainer('sidebar');
    defaultContainer.setMode('stacked');
    defaultContainer.setVisible(false);
    if (sidebarContent) {
      sidebarContent.appendChild(defaultContainer.element);
    }

    this._register((this._sidebar as SidebarPart).onDidChangeChrome(() => this._layoutViewContainers())); // the open tool's list takes what the sections leave

    // Right-click on either ribbon: hide icons, or show them again.
    this._register(wireRibbonMenu(this._activityBarPart, PART_ICON_PREFIX));
    if (this._activityBarRight) this._register(wireRibbonMenu(this._activityBarRight, PART_ICON_PREFIX));

    // Wire icon click events — delegate container switching to handler
    this._register(this._activityBarPart.onDidClickIcon((event) => {
      // A rail-stacked part's icon toggles that part in place.
      if (event.iconId.startsWith(PART_ICON_PREFIX)) {
        this._togglePartById(event.iconId.slice(PART_ICON_PREFIX.length));
        return;
      }

      // A floating container's icon stays on the primary ribbon and acts
      // as reveal — clicking it flashes its box instead of driving the
      // sidebar.
      if (this._containerBoxes?.has(event.iconId)) {
        this._containerBoxes.reveal(event.iconId);
        return;
      }

      // The open tool's row sits in the column it would hide, so pressing
      // it again leaves the column as it is (the title bar's button and
      // its shortcut hide the column).
      if (event.iconId === this._activityBarPart.activeIconId && this._sidebar.visible) return;

      if (!this._sidebar.visible) {
        this.toggleSidebar();
      }

      this._contributionHandler.switchSidebarContainer(event.iconId);
    }));

    // No active-container seeding here: the first sidebar container to
    // arrive (Explorer — required, activates first) becomes active in the
    // handler, icon highlight and header label included.

    // Sidebar header label + toolbar
    this._contributionHandler.sidebarHeaderSlot = this._sidebar.element.querySelector('.sidebar-header') as HTMLElement;
    const headerSlot = this._contributionHandler.sidebarHeaderSlot;
    if (headerSlot) {
      const headerLabel = $('span');
      headerLabel.classList.add('sidebar-header-label');
      // Blank until the first container activates and names it.
      headerLabel.textContent = '';
      headerSlot.appendChild(headerLabel);

      const actionsContainer = $('div');
      actionsContainer.classList.add('sidebar-header-actions');

      const moreBtn = $('button');
      moreBtn.classList.add('sidebar-header-action-btn');
      moreBtn.title = 'More Actions…';
      moreBtn.setAttribute('aria-label', 'More Actions…'); moreBtn.setAttribute('aria-haspopup', 'menu'); this._register(declareControl(moreBtn, { id: 'sidebar.more', label: 'More Actions…', kind: 'iconButton' }));
      moreBtn.appendChild(createIconElement('ellipsis', 16));
      this._register(addDisposableListener(moreBtn, 'click', (_e) => {
        const rect = moreBtn.getBoundingClientRect();
        // Item ids ARE command ids (Phase B menu contract). Each container's
        // owner puts its own items here (contributes.menus
        // "viewContainer/title", when: activeViewContainer == '<id>') and
        // decides what they mean; the header names no tool. Items whose
        // command is gone are not offered; no dead rows.
        const activeId = this._contributionHandler.activeSidebarContainerId;
        // Read the when clauses against the container actually showing.
        this._workbenchContext?.setActiveViewContainer(activeId ?? 'sidebar');
        const cmdService = this._services.get(ICommandService) as CommandService;
        const items = (this._menuContribution?.getViewContainerTitleItems() ?? [])
          .filter((m) => cmdService.hasCommand(m.commandId))
          .map((m) => ({
            id: m.commandId,
            label: m.title ?? cmdService.getCommand(m.commandId)?.title ?? m.commandId,
            group: m.group ?? '1_actions',
            keybinding: this._keybindingHint(m.commandId),
          }));
        // Every container's menu ends with what the area itself can do, so
        // no tool's More Actions is ever a button that does nothing.
        items.push({ id: 'workbench.action.moveToolListSection', label: 'Move This Section…', group: '8_section', keybinding: undefined }, { id: 'workbench.action.toggleSidebar', label: 'Hide Left Area', group: '9_area', keybinding: this._keybindingHint('workbench.action.toggleSidebar') });
        const menu = ContextMenu.show({ items, anchor: { x: rect.left, y: rect.bottom + 2 } });
        // While its menu is open the button stays shown, and says so.
        moreBtn.setAttribute('aria-expanded', 'true'); menu.onDidDismiss(() => moreBtn.setAttribute('aria-expanded', 'false'));
        menu.onDidSelect(({ item }) => {
          cmdService.executeCommandFrom('menu', item.id).catch(err => {
            console.error(`[Workbench] Sidebar action "${item.id}" failed:`, err);
          });
        });
      }));
      actionsContainer.appendChild(moreBtn);
      headerSlot.appendChild(actionsContainer);

      this._contributionHandler.sidebarHeaderLabel = headerLabel;
    }

    return defaultContainer;
  }

  // ════════════════════════════════════════════════════════════════════════
  // Keybinding hint helper (QoL — keyboard shortcut hints in context menus)
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Look up the keybinding for a commandId and return a display-formatted
   * string, or undefined if no keybinding is registered.
   */
  private _keybindingHint(commandId: string): string | undefined {
    const kbService = this._services.has(IKeybindingService)
      ? (this._services.get(IKeybindingService) as unknown as KeybindingService)
      : undefined;
    if (!kbService) return undefined;
    const raw = kbService.lookupKeybinding(commandId);
    if (!raw) return undefined;
    return formatKeybindingForDisplay(raw);
  }

  // ════════════════════════════════════════════════════════════════════════
  // Unsaved changes guard (QoL — prompt before window close)
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Wire the Electron `lifecycle:beforeClose` IPC to check for dirty editors
   * and show a save dialog before allowing the window to close.
   */
  /** Best-effort: append a session-end line and drain the journal to SQLite. */
  private async _flushActivityJournal(reason: string): Promise<void> {
    try {
      if (!this._services.has(IActivityJournalService)) return;
      const journal = this._services.get(IActivityJournalService);
      journal.note({ actor: 'system', source: 'session', verb: 'ended', object: `session (${reason})` });
      await journal.flush();
    } catch { /* never block teardown */ }
  }

  private _wireUnsavedChangesGuard(): void {
    const electron = (window as any).parallxElectron as {
      onBeforeClose?: (cb: () => void) => void;
      confirmClose?: () => void;
      hideWindow?: () => void;
      notifyClosing?: () => void;
      dialog?: { showMessageBox: (opts: any) => Promise<{ response: number }> };
    } | undefined;

    if (!electron?.onBeforeClose || !electron?.confirmClose) return;

    /**
     * Committed-close teardown with a hard time budget.
     *
     * Once the user's decision to close is final, nothing here may hold the
     * window hostage: in large workspaces (heavy extensions mid-scan, busy
     * DB worker) an unbounded save/deactivate chain kept a hidden half-dead
     * process alive for many seconds — and relaunching during that window
     * hit the single-instance lock and silently failed.
     *
     * Order:
     *  1. `parallx:will-close` DOM event — extensions quiesce background
     *     producers (scans, watchers) NOW, so the event loop and DB worker
     *     free up for the actual teardown.
     *  2. Tell main close is committed (second-instance → auto-relaunch)
     *     and hide the window — perceived close is instant.
     *  3. Save workspace state, then deactivate tools, each under a timeout.
     *     WorkspaceSaver also auto-saves on structural changes, so a timed-out
     *     save loses at most the last few seconds of view-state.
     */
    const teardownAndClose = async (): Promise<void> => {
      try { document.dispatchEvent(new CustomEvent('parallx:will-close')); } catch { /* ignore */ }
      electron.notifyClosing?.();
      electron.hideWindow?.();

      const withBudget = async (label: string, ms: number, work: () => Promise<unknown>): Promise<void> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timedOut = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), ms); });
        try {
          const result = await Promise.race([work().then(() => 'done' as const), timedOut]);
          if (result === 'timeout') console.warn(`[Workbench] Close teardown: "${label}" exceeded ${ms}ms budget — closing anyway`);
        } catch (err) {
          console.warn(`[Workbench] Close teardown: "${label}" failed:`, err);
        } finally {
          if (timer !== undefined) clearTimeout(timer);
        }
      };

      await withBudget('save workspace state', 5000, () => this._workspaceSaver.save());
      // The session's last activity lines are exactly what diagnostics wants
      // after a bad shutdown — flush them while the DB is still open.
      await withBudget('flush activity journal', 1500, () => this._flushActivityJournal('closed the app'));
      if (this._toolActivator) {
        await withBudget('deactivate tools', 8000, () => this._toolActivator!.deactivateAll());
      }
      electron.confirmClose!();
    };

    electron.onBeforeClose(async () => {
      // Collect dirty models
      const tfm = this._services.has(ITextFileModelManager)
        ? this._services.get(ITextFileModelManager)
        : undefined;
      const dirtyModels: { name: string; isDirty: boolean; save: () => Promise<void> }[] = [];
      if (tfm?.models) {
        for (const model of tfm.models) {
          if (model.isDirty && !model.isDisposed) {
            dirtyModels.push({ name: model.uri.basename, isDirty: model.isDirty, save: () => model.save() });
          }
        }
      }

      if (dirtyModels.length === 0) {
        // No unsaved changes — close is committed. Quiesce, hide, save state,
        // deactivate tools (so they flush pending data, e.g. Canvas auto-save),
        // all under teardownAndClose's time budget.
        await teardownAndClose();
        return;
      }

      // Show native save dialog
      const fileList = dirtyModels.map((m) => m.name).join(', ');
      const result = await electron.dialog?.showMessageBox({
        type: 'warning',
        title: 'Unsaved Changes',
        message: `You have ${dirtyModels.length} unsaved file${dirtyModels.length > 1 ? 's' : ''}.`,
        detail: `${fileList}\n\nDo you want to save your changes before closing?`,
        buttons: ['Save All', "Don't Save", 'Cancel'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      });

      if (!result || result.response === 2) {
        // Cancel — veto close (do nothing)
        return;
      }

      if (result.response === 0) {
        // Save All
        try {
          await tfm!.saveAll();
        } catch (err) {
          console.error('[Workbench] Error saving files before close:', err);
          // If save fails, don't close — let user fix and try again
          return;
        }
      }

      // "Don't Save" (response === 1) or "Save All" succeeded — close is
      // committed; run the same budgeted teardown as the clean path.
      await teardownAndClose();
    });
  }

  // ════════════════════════════════════════════════════════════════════════
  // Wire view/title actions and context menus to stacked section headers
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Connect a ViewContainer's section events to the MenuContributionProcessor.
   * - `onDidCreateSection`: renders view/title action buttons into the header's actions slot.
   * - `onDidContextMenuSection`: shows a context menu populated from view/title items.
   */
  private _wireSectionMenus(container: ViewContainer): void {
    if (!this._menuContribution) return;

    // Render actions for any sections already created
    for (const viewId of container.getViews().map(v => v.id)) {
      const actionsSlot = container.getSectionActionsSlot(viewId);
      if (actionsSlot) {
        this._menuContribution.renderViewTitleActions(viewId, actionsSlot);
      }
    }

    // Render actions for future sections
    this._register(container.onDidCreateSection(({ viewId, actionsSlot }) => {
      this._menuContribution.renderViewTitleActions(viewId, actionsSlot);
    }));

    // Handle right-click context menu on section headers: the view's own
    // contributed actions, then Hide Section, then a way back for anything
    // hidden (every remaining header offers "Show Hidden Sections").
    this._register(container.onDidContextMenuSection(({ viewId, x, y }) => {
      const actions = this._menuContribution.getViewTitleActions(viewId);
      const cmdService = this._services.get(ICommandService) as CommandService;
      const items: import('../ui/contextMenu.js').IContextMenuItem[] = [];
      for (const action of actions) {
        const cmd = cmdService.getCommand(action.commandId);
        if (!cmd) continue;
        items.push({ id: action.commandId, label: cmd.title, keybinding: this._keybindingHint(action.commandId), group: '1' });
      }

      const HIDE = '__section.hide';
      const SHOW = '__section.show:';
      const visible = container.visibleViewIds;
      const viewName = container.getView(viewId)?.name ?? 'Section';
      items.push({
        id: HIDE,
        label: `Hide ${viewName}`,
        group: '2',
        order: 1,
        // The last visible section stays: a sidebar with nothing in it is a
        // trap with no header left to right-click.
        disabled: visible.length <= 1,
      });
      const hidden = [...container.hiddenTabs];
      if (hidden.length > 0) {
        items.push({
          id: '__section.showAll',
          label: 'Show Hidden Sections',
          group: '2',
          order: 2,
          submenu: hidden.map((id) => ({ id: SHOW + id, label: container.getView(id)?.name ?? id })),
        });
      }

      const ctxMenu = ContextMenu.show({
        items,
        anchor: { x, y },
      });
      ctxMenu.onDidSelect(({ item }) => {
        if (item.id === HIDE) {
          container.setTabHidden(viewId, true);
          return;
        }
        if (item.id.startsWith(SHOW)) {
          container.setTabHidden(item.id.slice(SHOW.length), false);
          return;
        }
        cmdService.executeCommandFrom('menu', item.id).catch(err => {
          console.error(`[Workbench] Context menu action error:`, err);
        });
      });
    }));
  }

  // ════════════════════════════════════════════════════════════════════════
  // Panel views
  // ════════════════════════════════════════════════════════════════════════

  private _setupPanelViews(): ViewContainer {
    const container = new ViewContainer('panel');

    // No eager view creation here: every panel view (Terminal, Output,
    // Indexing, Diagnostics, Autonomy Log) is a manifest contribution added
    // by the contribution handler when its tool activates. Eagerly creating
    // view.terminal / view.output from core placeholder descriptors froze
    // them as empty voids the tools' registerViewProvider could never fill.

    // Cache panel views slot (note: also set in _initializeParts via contributionHandler)
    const panelViewsSlot = this._panel.element.querySelector('.panel-views') as HTMLElement;
    const panelContent = panelViewsSlot;
    if (panelContent) {
      panelContent.appendChild(container.element);
    }

    // Double-click panel tab bar to maximize/restore
    // VS Code parity: double-clicking the panel title bar toggles maximized state.
    const tabBar = container.element.querySelector('.view-container-tabs') as HTMLElement;
    if (tabBar) {
      this._register(addDisposableListener(tabBar, 'dblclick', (e) => {
        // Only respond to clicks on the tab bar itself or its empty space,
        // not on individual tab buttons (which may have their own dblclick).
        const target = e.target as HTMLElement;
        if (target === tabBar || target.classList.contains('view-container-tabs')) {
          this.toggleMaximizedPanel();
        }
      }));
    }

    // NOTE: Do not call viewManager.showView() here — the container
    // already activated the first view (Terminal) via addView.

    return container;
  }

  // ════════════════════════════════════════════════════════════════════════
  // Auxiliary bar views
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Wire the right ribbon: rail switching on click, cross-ribbon icon drops
   * moving the container itself, visibility following the rail's population
   * (materialising as a drop strip during any container drag, so the FIRST
   * move to the right has somewhere to land).
   */
  private _setupRightRail(): void {
    const rightBar = this._activityBarRight;
    if (!rightBar) return;

    // Click: switch the right rail's container; clicking the active icon
    // toggles the rail — mirroring the left ribbon exactly.
    this._register(rightBar.onDidClickIcon((event) => {
      // A rail-stacked part's icon toggles that part in place.
      if (event.iconId.startsWith(PART_ICON_PREFIX)) {
        this._togglePartById(event.iconId.slice(PART_ICON_PREFIX.length));
        return;
      }

      // A floating box's reveal icon (living here because its box occupies
      // the right area) flashes the box, mirroring the left ribbon.
      if (this._containerBoxes?.has(event.iconId)) {
        this._containerBoxes.reveal(event.iconId);
        return;
      }

      const isActive = event.iconId === rightBar.activeIconId && this._auxiliaryBar.visible;
      if (isActive) {
        this.toggleAuxiliaryBar();
        return;
      }
      if (!this._auxiliaryBar.visible) this.toggleAuxiliaryBar();
      this._contributionHandler.switchAuxBarContainer(event.iconId);
    }));

    // The icon IS a handle: dropped on a ribbon, its container docks in
    // that ribbon's rail. A FLOATING container's icon routes through the
    // box manager — moveContainerToRail cannot take what no rail holds,
    // and silently doing nothing is how a gesture dies.
    const dockByIcon = (containerId: string, rail: 'left' | 'right'): void => {
      if (this._containerBoxes.has(containerId)) {
        this._containerBoxes.dock(containerId, rail);
        return;
      }
      this._contributionHandler.moveContainerToRail(containerId, rail);
    };
    this._register(rightBar.onDidDropContainerIcon(({ containerId }) => {
      dockByIcon(containerId, 'right');
    }));
    this._register(this._activityBarPart.onDidDropContainerIcon(({ containerId }) => {
      dockByIcon(containerId, 'left');
    }));

    const syncRibbon = (): void => {
      this.setRightActivityBarVisible(rightBar.getIcons().length > 0);
    };
    this._register(this._contributionHandler.onDidChangeRails(() => {
      syncRibbon();
      // A newly registered container may be what a waiting box shell from
      // the restored tree has been holding a spot for.
      this._containerBoxes.seatWaiting();
      // Seating a restored container into its box changes NO grid
      // structure, so the geometry icon sync must also run here — its
      // grid-change trigger alone left a restored floating container's
      // icon wherever the pre-seating pass put it.
      this._syncPartRailIcons();
      this._workspaceSaver?.requestSave();
    }));
    syncRibbon();

    // Parts stacked into a rail area announce themselves on that rail's
    // ribbon, exactly like docked containers do. Synced from geometry on
    // every tree change — a drag moves a part between areas without any
    // toggle firing.
    this._register(this._grid.onDidChange(() => this._syncPartRailIcons()));
    this._register(this.onDidChangePartVisibility(() => this._syncPartRailIcons()));
    this._syncPartRailIcons();

    const onDragStart = (e: DragEvent): void => {
      if (!e.dataTransfer?.types.includes(CONTAINER_DRAG_TYPE)) return;
      this.setRightActivityBarVisible(true);
    };
    // Defer past the drop handlers so a dock-to-right keeps its new ribbon.
    const settleRibbon = (): void => { setTimeout(syncRibbon, 0); };
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('dragend', settleRibbon);
    document.addEventListener('drop', settleRibbon, { capture: true });
    this._register(toDisposable(() => {
      document.removeEventListener('dragstart', onDragStart);
      document.removeEventListener('dragend', settleRibbon);
      document.removeEventListener('drop', settleRibbon, { capture: true });
    }));
  }

  /**
   * Detach a view from the panel container into a wrapper container a
   * floating box can seat. Undefined when the panel does not hold the view
   * (yet) — a waiting shell keeps the spot and retries as views arrive.
   */
  // ── Saved layouts ─────────────────────────────────────────────────────

  private _savedLayouts!: SavedLayoutStore;

  get savedLayouts(): SavedLayoutStore {
    return this._savedLayouts;
  }

  /**
   * Capture the live body shape — the tree with its boxes, plus the rail
   * assignments the tree does not carry — under a name.
   */
  async saveCurrentLayout(name: string): Promise<SavedLayout> {
    const layout: SavedLayout = {
      id: `layout-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim() || `Layout ${appDateTimeString(Date.now())}`,
      savedAt: new Date().toISOString(),
      tree: this.serializeBodyTree(),
      rails: [
        ...this._contributionHandler.railAssignments(),
        ...this._containerBoxes.floatingContainerIds().map(
          (id) => ({ id, rail: 'floating' as const }),
        ),
      ],
    };
    await this._savedLayouts.save(layout);
    return layout;
  }

  /**
   * Apply a saved layout to the LIVE workbench — the same sequence the
   * boot restore runs: tree first (box shells resolve through the
   * floating-view factory), then re-dock any box whose leaf did not
   * survive, then rail assignments, then seat the shells the tree
   * created for containers that should float.
   */
  applySavedLayout(id: string): boolean {
    const saved = this._savedLayouts.get(id);
    if (!saved) return false;
    if (!this.restoreBodyTree(saved.tree)) return false;

    this._containerBoxes.pruneAbsent(new Set(this.floatingViewIds()));
    this._widgetBoxes.pruneAbsent(new Set(this.floatingViewIds()));
    // A preset is a whole shape, but a widget it predates is not lost to
    // it: the seat comes back at the right edge.
    void this._widgetBoxes.seatOrphans();
    const docked = saved.rails.filter(
      (e): e is { id: string; rail: 'left' | 'right' } => e.rail !== 'floating',
    );
    this._contributionHandler.setPendingRailAssignments(docked);
    for (const entry of docked) {
      this._contributionHandler.applyPendingRailAssignment(entry.id);
    }
    this._containerBoxes.seatWaiting();
    this._syncPartRailIcons();
    this._workspaceSaver?.requestSave();
    return true;
  }

  /**
   * Route a chrome action through the command bus with its origin stamped
   * (SYSTEM_INTEGRITY.md Phase B) — the door workbench-owned panels and
   * hosts use instead of holding the command service themselves.
   */
  executeCommandFrom(origin: 'ui' | 'menu', id: string, ...args: unknown[]): Promise<unknown> {
    const commandService = this._services.get(ICommandService) as CommandService;
    return commandService.executeCommandFrom(origin, id, ...args);
  }

  // ── Workbench widgets ─────────────────────────────────────────────────

  /**
   * Resolve the widget system (the dashboard tool's host surface) with
   * patient retries — the tool activates on its own schedule, and every
   * widget seat is born waiting until this connects.
   */
  private _connectWidgetSystem(attempt = 0): void {
    if (this._widgetBoxes.system) return;
    const tryResolve = async (): Promise<boolean> => {
      try {
        const cmdService = this._services.get(ICommandService) as CommandService;
        const host = await cmdService.executeCommand<WorkbenchWidgetHost>(
          'dashboard.getWorkbenchWidgetHost',
        );
        if (host && typeof host.getWidgetType === 'function') {
          this._widgetBoxes.connectSystem(host);
          return true;
        }
      } catch {
        // Command not registered yet — the dashboard tool is still coming up.
      }
      return false;
    };
    void tryResolve().then((connected) => {
      if (connected || attempt >= 60) return;
      setTimeout(() => this._connectWidgetSystem(attempt + 1), 1000);
    });
  }

  /** Adopt a dashboard widget into the workbench (the Move To Workbench
   *  button on every dashboard card executes this command). */
  async adoptWidget(widgetId: string): Promise<boolean> {
    return this._widgetBoxes.adopt(widgetId);
  }

  /**
   * The type picker: a menu of every registered widget type; choosing one
   * creates a fresh instance seated at the zone (or at the bottom edge).
   * Serves all three creation routes — the palette command anchors it at
   * the window centre, grip menus anchor it at the cursor.
   */
  showAddWidgetMenu(anchor?: { x: number; y: number }, zone?: PartDropZone): void {
    const system = this._widgetBoxes.system;
    const at = anchor ?? {
      x: Math.round(window.innerWidth / 2) - 80,
      y: Math.round(window.innerHeight / 3),
    };
    if (!system) {
      ContextMenu.show({
        items: [{ id: 'none', label: 'Widget System Is Still Loading', group: '1' }],
        anchor: at,
      });
      return;
    }
    const types = [...system.listWidgetTypes()]
      .sort((a, b) => (a.displayName ?? a.typeId).localeCompare(b.displayName ?? b.typeId));
    if (types.length === 0) return;
    const menu = ContextMenu.show({
      items: types.map((t, i) => ({
        id: t.typeId,
        label: t.displayName ?? t.typeId,
        group: '1_types',
        order: i,
      })),
      anchor: at,
    });
    menu.onDidSelect(({ item }) => {
      void system.createInstance(item.id).then((row) => {
        this._widgetBoxes.place(row.id, zone);
        if (!zone) {
          this.movePartToEdge(widgetBoxViewId(row.id), Orientation.Vertical, false);
        }
      });
    });
  }

  /** Where each part's rail icon currently lives, for diffing. */
  private readonly _partRailIcons = new Map<string, 'left' | 'right'>();

  /**
   * Give each rail-stacked part its ribbon icon, and take back the icons
   * of parts that left. Idempotent; safe to run on every tree change.
   */
  private _syncPartRailIcons(): void {
    const rightBar = this._activityBarRight;
    const want = new Map(this.railIconPlacements().map((p) => [p.partId, p.rail]));

    for (const [partId, rail] of [...this._partRailIcons]) {
      if (want.get(partId) === rail) continue;
      const bar = rail === 'right' ? rightBar : this._activityBarPart;
      bar?.removeIcon(PART_ICON_PREFIX + partId);
      this._partRailIcons.delete(partId);
    }

    for (const [partId, rail] of want) {
      if (this._partRailIcons.get(partId) === rail) continue;
      const meta = PART_ICONS[partId];
      if (!meta) continue;
      const bar = rail === 'right' ? rightBar : this._activityBarPart;
      if (!bar) continue;
      bar.addIcon({
        id: PART_ICON_PREFIX + partId,
        icon: meta.svg,
        isSvg: true,
        label: meta.label,
        source: 'builtin',
        priority: 500,
      });
      this._partRailIcons.set(partId, rail);
    }

    // Floating container boxes follow the same geometry rule: the reveal
    // icon lives on the ribbon of the area the box occupies.
    for (const containerId of this._containerBoxes?.floatingContainerIds() ?? []) {
      const area = this.areaOf(containerBoxViewId(containerId));
      this._contributionHandler?.setFloatingIconRail(
        containerId, area === 'right' ? 'right' : 'left',
      );
    }

    // A part icon can be the only thing keeping the right ribbon alive.
    if (rightBar) this.setRightActivityBarVisible(rightBar.getIcons().length > 0);
  }

  private _togglePartById(partId: string): void {
    if (partId === this._sidebar.id) this.toggleSidebar();
    else if (partId === this._panel.id) this.togglePanel();
    else if (partId === this._auxiliaryBar.id) this.toggleAuxiliaryBar();
  }

  private _undockPanelView(viewId: string): { vc: ViewContainer; label: string } | undefined {
    const panel = this._panelContainer;
    if (!panel) return undefined;
    const view = panel.getView(viewId);
    if (!view) return undefined;

    panel.removeView(viewId);
    const wrapper = new ViewContainer(`panelview.${viewId}`);
    wrapper.hideTabBar();
    wrapper.addView(view);
    view.setVisible(true);
    return { vc: wrapper, label: view.name };
  }

  /** Return a detached panel view to the panel; its wrapper goes. */
  private _redockPanelView(viewId: string, wrapper: ViewContainer): void {
    const view = wrapper.getView(viewId) ?? this._viewManager.getView(viewId);
    wrapper.removeView(viewId);
    wrapper.dispose();

    const panel = this._panelContainer;
    if (view && panel && !panel.getView(viewId)) {
      panel.addView(view);
      panel.activateView(viewId);
    }
    if (!this._panel.visible) this.togglePanel();
  }

  private _setupAuxBarViews(): ViewContainer {
    const container = new ViewContainer('auxiliaryBar');
    // Hide the built-in tab bar — the Part already has its own title area.
    // Without this, a 35px empty tab bar renders below the header.
    container.hideTabBar();

    // Mount into aux bar's view slot
    const auxBarPart = this._auxiliaryBar as unknown as AuxiliaryBarPart;
    const viewSlot = auxBarPart.viewContainerSlot;
    if (viewSlot) {
      viewSlot.appendChild(container.element);
    }

    // Header label — updates when extensions register and activate views
    const headerSlot = auxBarPart.headerSlot;
    if (headerSlot) {
      const headerLabel = $('span');
      headerLabel.classList.add('auxiliary-bar-header-label');
      headerLabel.textContent = 'Secondary Side Bar';
      headerSlot.appendChild(headerLabel);

      container.onDidChangeActiveView((viewId) => {
        if (viewId) {
          const view = container.getView(viewId);
          headerLabel.textContent = (view?.name ?? 'SECONDARY SIDE BAR').toUpperCase();
        }
      });

      // Share with contribution handler so contributed aux bar containers
      // can update the same header label when their views activate.
      this._contributionHandler.auxBarHeaderLabel = headerLabel;
    }

    // No views registered yet — extensions will populate this in later milestones.

    return container;
  }



  // ════════════════════════════════════════════════════════════════════════
  // Editor input deserializer registration
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Register built-in editor input deserializers.
   * Called once before editor state restoration.
   */
  private _registerEditorDeserializers(): void {
    const textFileModelManager = this._services.has(ITextFileModelManager)
      ? this._services.get(ITextFileModelManager) : undefined;
    const fileService = this._services.has(IFileService)
      ? this._services.get(IFileService) : undefined;
    if (!textFileModelManager || !fileService) {
      console.warn('[Workbench] Cannot register editor deserializers — services not available');
      return;
    }
    registerBuiltinEditorDeserializers({ textFileModelManager, fileService });
  }

  // ════════════════════════════════════════════════════════════════════════
  // Editor watermark
  // ════════════════════════════════════════════════════════════════════════

  private _setupEditorWatermark(): void {
    setupEditorWatermark(this._editor.element);
  }

  /** Update watermark shortcuts from live keybinding service. */
  private _updateWatermarkKeybindings(keybindingService: { lookupKeybinding(commandId: string): string | undefined }): void {
    updateWatermarkKeybindings(this._editor.element, keybindingService);
  }

  /**
   * Register editor services (Capability 9).
   * Called in Phase 3 after EditorPart exists.
   */
  private _registerEditorServices(): void {
    const editorPart = this._editor as EditorPart;
    const editorGroupService = new EditorGroupService(editorPart);
    const editorService = new EditorService(editorPart);
    this._register(editorGroupService);
    this._register(editorService);
    this._services.registerInstance(IEditorGroupService, editorGroupService);
    this._services.registerInstance(IEditorService, editorService);
    this._register(wireNavigation(editorPart, editorService, () => this._services.tryGet(ICommandService), () => this._services.tryGet(IKeybindingService), () => this._services.tryGet(IFileService))); // Back and Forward

    // Update context key when group count changes
    editorGroupService.onDidGroupCountChange((count) => {
      this._workbenchContext?.setEditorGroupCount(count);
    });

    // Wire activeEditorGroup context key
    editorGroupService.onDidActiveGroupChange((group) => {
      this._workbenchContext?.setActiveEditorGroup(group.id);
    });

    // Wire activeEditor + activeEditorDirty context keys
    let activeEditorDirtyListener: { dispose(): void } | undefined;
    editorService.onDidActiveEditorChange((editor) => {
      // Update active editor type id
      this._workbenchContext?.setActiveEditor(editor?.typeId);

      // Track dirty state of the active editor
      activeEditorDirtyListener?.dispose();
      activeEditorDirtyListener = undefined;

      if (editor) {
        this._workbenchContext?.setActiveEditorDirty(editor.isDirty);
        activeEditorDirtyListener = editor.onDidChangeDirty((dirty) => {
          this._workbenchContext?.setActiveEditorDirty(dirty);
        });
      } else {
        this._workbenchContext?.setActiveEditorDirty(false);
      }

      // Update window title
      this._statusBarController.updateWindowTitle(editor);
    });

    console.log('[Workbench] Editor services registered (Capability 9)');
  }

  /**
   * Register facade services (Capability 0 gap cleanup).
   * Delegated to workbenchFacadeFactory.ts (D.2 extraction).
   */
  private _registerFacadeServices(): void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    const host: FacadeFactoryHost = {
      get container() { return self._container; },
      get _grid() { return self._grid; },
      get workspace() { return self._workspace; },
      get _workspaceSaver() { return self._workspaceSaver; },
      _layoutViewContainers: () => this._layoutViewContainers(),
      isPartVisible: (partId: string) => this.isPartVisible(partId),
      setPartHidden: (hidden: boolean, partId: string) => this.setPartHidden(hidden, partId),
      onDidChangePartVisibility: this.onDidChangePartVisibility,
      createWorkspace: (name, path, switchTo) => this.createWorkspace(name, path, switchTo),
      switchWorkspace: (id) => this.switchWorkspace(id),
      getRecentWorkspaces: () => this.getRecentWorkspaces(),
      removeRecentWorkspace: (id) => this.removeRecentWorkspace(id),
      onDidSwitchWorkspace: this.onDidSwitchWorkspace,
    };
    for (const d of registerFacadeServices({ services: this._services, host, commandPalette: this._commandPalette })) {
      this._register(d);
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // Tool Lifecycle (M2 Capability 3)
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Initialize tool activator, contribution processors, and fire startup-finished event.
   * Called in Phase 5 (Ready) after all services and UI are available.
   */
  /**
   * Push the workspace seal (docs/BROWSER.md phase 2) to everything that
   * enforces or shows it: the title bar, the main-process egress chokepoint,
   * and MCP, which runs no server while sealed.
   */
  private _pushWorkspaceSeal(): void {
    const sealed = applyWorkspaceSeal(this._services.get(ISettingsRegistryService), { titlebar: this._titlebar, egress: (globalThis as { parallxElectron?: { workspaceSeal?: { setSealed?(s: boolean): Promise<unknown> } } }).parallxElectron?.workspaceSeal });
    if (this._services.has(IMcpClientService)) {
      void this._services.get(IMcpClientService).setSealed(sealed).catch(() => { /* a server that will not stop is retried at the next push */ });
    }
  }

  private async _initializeToolLifecycle(): Promise<void> {
    // Resolve services
    const registry = this._services.get(IToolRegistryService) as unknown as ToolRegistry;
    const activationEvents = this._services.get(IActivationEventService) as unknown as ActivationEventService;
    const errorService = this._services.get(IToolErrorService) as unknown as ToolErrorService;
    const notificationService = this._services.has(INotificationService)
      ? this._services.get(INotificationService)
      : undefined;

    // ── Surface activation / module-load errors to the user ──
    // A throw inside an extension's activate() is caught by the tool
    // activator, which disposes everything the extension had registered
    // up to that point. Without a visible signal the extension appears
    // half-alive (sidebar painted, but every API call no-ops). Surface
    // these as error notifications so a single typo can't silently break
    // an extension for days. Non-activation errors (command handlers,
    // view callbacks, etc.) stay in the console to avoid notification
    // noise during normal use.
    if (notificationService) {
      this._register(errorService.onDidRecordError((evt) => {
        if (evt.context !== 'activation' && evt.context !== 'module-load') return;
        const label = evt.context === 'module-load' ? 'failed to load' : 'failed to activate';
        void notificationService.error(
          `Extension "${evt.toolId}" ${label}: ${evt.message}`,
        );
      }));
    }

    // ── Surface Router ──
    // Instantiate the workbench-owned SurfaceRouter + register the plugins
    // whose dependencies (status bar, notification service) are already
    // available here. Chat / filesystem / canvas plugins are registered by
    // the chat extension during its activation (it owns chatService /
    // fsAccessor / db). See src/built-in/chat/main.ts.
    const surfaceRouter = this._register(new SurfaceRouterService());
    this._services.registerInstance(ISurfaceRouterService, surfaceRouter);
    if (notificationService) {
      surfaceRouter.registerSurface(
        new NotificationsSurfacePlugin(notificationService),
      );
    }
    surfaceRouter.registerSurface(
      new StatusSurfacePlugin(this._statusBar as unknown as StatusBarPart),
    );

    // Register contribution processors (M2 Capability 5)
    const { commandContribution, keybindingContribution, menuContribution, keybindingService } =
      registerContributionProcessors(this._services);
    this._menuContribution = menuContribution;
    this._register(commandContribution);
    this._register(keybindingContribution);
    this._register(menuContribution);
    this._register(keybindingService);

    // Register structural keybindings through the centralized service (M3 Capability 0.3)
    this._registerStructuralKeybindings(keybindingService);

    // Update watermark shortcuts with actual keybinding labels (Phase 5 — service now available)
    this._updateWatermarkKeybindings(keybindingService);

    // Register view contribution processor (M2 Capability 6)
    this._viewContribution = registerViewContributionProcessor(this._services, this._viewManager);

    // Phase D step 9 post-mortem: there is deliberately NO fireView wiring.
    // Every workbench view still pre-materializes when its tool's manifest
    // processes (contributed views materialize in _addViewToContainer at
    // contribution time — Retirement 4a removed the even-earlier core boot
    // loop), so a view-lifecycle fire would only re-create eager activation
    // with extra steps and a replay-queue race. Until views materialize on
    // demand, `onView` stays inert and onCommand (the proven proxy path) is
    // the one real lazy trigger — a canary test pins built-in manifests to
    // that truth.
    this._register(this._viewContribution);
    this._contributionHandler.setViewContribution(this._viewContribution);
    this._contributionHandler.wireViewContributionEvents();

    // The Tools menu lists the running tools that put themselves there
    // (contributes.menus "menubar/tools"); a tool turned off leaves it.
    const syncToolsMenu = (): void => {
      this._menuBuilder?.setToolsMenuItems(menuContribution.getMenuItems('menubar/tools').map((m) => ({
        commandId: m.commandId, title: m.title,
        manifest: registry.getById(m.toolId)?.description.manifest,
      })));
    };
    this._register(menuContribution.onDidChangeMenu((loc) => { if (loc === 'menubar/tools') syncToolsMenu(); }));

    // Process contributions from already-registered tools
    for (const entry of registry.getAll()) {
      if (this._toolEnablementService && !this._toolEnablementService.isEnabled(entry.description.manifest.id)) continue;
      commandContribution.processContributions(entry.description);
      keybindingContribution.processContributions(entry.description);
      menuContribution.processContributions(entry.description);
      this._viewContribution.processContributions(entry.description);
    }

    // Process contributions for future tool registrations.
    // A disabled tool, built-in or external, contributes nothing until the
    // user enables it: no commands, keybindings, menus or sidebar views.
    // Built-ins used to be exempt here while their activation was skipped,
    // which left a disabled built-in's sidebar icon in place over a view
    // that waited forever for a provider its never-run activation could not
    // register. Enabling re-processes contributions and activates
    // (onDidChangeEnablement below); required built-ins are always enabled.
    this._register(registry.onDidRegisterTool((event) => {
      const desc = event.description;
      if (!this._toolEnablementService.isEnabled(desc.manifest.id)) {
        return; // a disabled tool has no surface until the user enables it
      }
      commandContribution.processContributions(desc);
      keybindingContribution.processContributions(desc);
      menuContribution.processContributions(desc);
      this._viewContribution.processContributions(desc);
    }));

    // Build API factory dependencies (includes ConfigurationService for Cap 4,
    // CommandContributionProcessor for Cap 5, ViewContributionProcessor for Cap 6)
    const apiFactoryDeps = {
      services: this._services,
      viewManager: this._viewManager,
      toolRegistry: registry,
      notificationService: notificationService!,
      workbenchContainer: this._container,
      configurationService: this._configService,
      commandContributionProcessor: commandContribution,
      viewContributionProcessor: this._viewContribution,
      // Badges land on whichever ribbon carries the icon (Agents lives on the right).
      badgeHost: {
        setBadge: (iconId: string, badge: { count?: number; dot?: boolean } | undefined): void => {
          const right = this._activityBarRight;
          if (right?.hasIcon(iconId)) right.setBadge(iconId, badge);
          else this._activityBarPart.setBadge(iconId, badge);
        },
      },
      statusBarPart: this._statusBar as unknown as StatusBarPart,
      themeService: this._services.has(IThemeService) ? this._services.get(IThemeService) : undefined,
      toolEnablementService: undefined as any, // Placeholder — set after enablement service is created
    };

    // Storage dependencies for persistent tool mementos (Cap 4)
    const storageDeps: ToolStorageDependencies = {
      globalStorage: this._globalStorage,
      workspaceStorage: this._storage,
      configRegistry: this._configRegistry,
      workspaceIdProvider: () => this._workspace?.id,
    };

    // ── Tool Enablement Service (M6 Capability 0) ──
    // Storage is already workspace-scoped, so no sub-namespacing needed.
    console.log(`[Workbench] Enablement storage for workspace: "${this._workspace.name}"`);
    this._toolEnablementService = this._register(
      new ToolEnablementService(this._storage, registry),
    );
    await this._toolEnablementService.load();
    this._services.registerInstance(IToolEnablementService, this._toolEnablementService);

    // Enablement flips are user decisions about the app's shape — journaled
    // (Phase C). The actor is 'user': the only doors are the Gallery toggles.
    if (this._services.has(IActivityJournalService)) {
      const enablementJournal = this._services.get(IActivityJournalService);
      this._register(this._toolEnablementService.onDidChangeEnablement((e) => {
        enablementJournal.note({
          actor: 'user', source: 'runtime',
          verb: e.newState === ToolEnablementState.EnabledGlobally ? 'enabled' : 'disabled',
          object: `tool ${e.toolId}`,
        });
      }));
    }

    // Wire enablement service into API factory deps (created before enablement service)
    (apiFactoryDeps as any).toolEnablementService = this._toolEnablementService;

    // ── Link Resolver Service ──
    // Shared workbench-wide registry of LinkContracts. Every extension's
    // `parallx.links.register(...)` call ultimately writes here. Has no
    // dependencies — safe to register before tool activation.
    const linkResolverService = this._register(new LinkResolverService());
    this._services.registerInstance(ILinkResolverService, linkResolverService);

    // workbench-wide click interceptor for `parallx://` anchors.
    // A single document-level listener routes every parallx:// click in
    // every surface (chat markdown, canvas content, panels, anywhere) into
    // the link resolver. Plain `http://` / `file://` / etc. links are
    // untouched. Capture phase is used so extensions inside iframes/
    // shadow-roots can still intercept locally before this fires.
    const onParallxClick = (e: MouseEvent) => {
      // Only handle primary-button clicks without modifier keys (let
      // Ctrl/Shift/Meta + click fall through for the rare case where a
      // user wants to copy the URI or open it in a new surface).
      if (e.defaultPrevented) return;
      if (e.button !== 0) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      if (!target || typeof (target as Element).closest !== 'function') return;
      const anchor = (target as Element).closest('a[href^="parallx://"]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href) return;
      e.preventDefault();
      void linkResolverService.open(href).then(async (opened) => {
        if (opened) return;
        // Say why instead of doing nothing: the link's own check knows
        // (file gone, wrong path, …).
        const check = await linkResolverService.verify(href);
        const reason = check.ok ? 'Its target could not be opened.' : check.error;
        void this._services.tryGet(INotificationService)?.warn(`This link does not work. ${reason}`);
      }).catch((err) => {
        console.warn('[Workbench] parallx:// link resolution failed:', err);
      });
    };
    document.addEventListener('click', onParallxClick);
    this._register(toDisposable(() => {
      document.removeEventListener('click', onParallxClick);
    }));

    // M62 follow-up: wire enablement into LanguageModelToolsService so that
    // chat tools registered by an extension's bridge are filtered out of the
    // LLM tool list when that extension is disabled in this workspace.
    // Without this, a workspace where the user never enabled e.g. media-
    // organizer would still see its 4 chat tools in the system prompt.
    const lmts = this._services.tryGet(ILanguageModelToolsService);
    if (lmts && typeof (lmts as any).setToolEnablementService === 'function') {
      (lmts as any).setToolEnablementService({
        isEnabled: (id: string) => this._toolEnablementService.isEnabled(id),
        has: (id: string) => registry.getById(id) !== undefined,
        canChangeEnablement: (id: string) => this._toolEnablementService.canChangeEnablement(id),
        setEnablement: (id: string, enabled: boolean) => this._toolEnablementService.setEnablement(id, enabled),
        onDidChangeEnablement: this._toolEnablementService.onDidChangeEnablement,
      });
    }

    // ── Database Service (M6 Capability 1) ──
    this._databaseService = this._register(new DatabaseService());
    this._services.registerInstance(IDatabaseService, this._databaseService);
    // Open database for current workspace if a folder is open
    await this._openDatabaseForWorkspace();

    // ── Activity journal: persistence + taps (the app's common language) ──
    // The journal itself was registered dep-free in registerWorkbenchServices;
    // now that the DB, focus tracker, and theme service exist, mirror it to
    // SQLite and subscribe it to every narratable seam.
    if (this._services.has(IActivityJournalService)) {
      const journal = this._services.get(IActivityJournalService);
      journal.attachDatabase(this._databaseService);
      this._register(wireActivityTaps({
        services: this._services,
        focusTracker: this._focusTracker,
        themeService: this._services.has(IThemeService) ? this._services.get(IThemeService) : undefined,
        workspaceName: this._workspace?.name,
        layout: this,
      }));

      // (The surface-activity narrator was retired with the unmounted
      // surfaces layer, Retirement Part 4b: the surface registry was empty
      // in production, so the tap subscribed to events that could never
      // fire and narrated nothing from the day it mounted. Editor and
      // window activity reach the journal through their own taps.)

      // ── Storage failures reach the person (SYSTEM_INTEGRITY.md Phase C).
      // A failed state read or write used to die in the console while the
      // app silently continued from an empty cache.
      const surfaceStorageErrors = (storage: { onDidError?: (l: (e: { kind: string; key: string; message: string }) => void) => IDisposable } | undefined, label: string): void => {
        if (!storage?.onDidError) return;
        this._register(storage.onDidError((e) => {
          journal.note({
            actor: 'system', source: 'storage', verb: 'storage failed', object: label,
            detail: `${e.kind}${e.key ? ` key=${e.key}` : ''}: ${e.message}`.slice(0, 200),
          });
          const notifications = this._services.tryGet(INotificationService);
          void notifications?.warn(`${label[0].toUpperCase()}${label.slice(1)} failed (${e.kind}). Recent changes may not persist.`);
        }));
      };
      surfaceStorageErrors(this._storage, 'workspace storage');
      surfaceStorageErrors(this._globalStorage, 'global storage');
    }

    // Python runs are consequential enough that they belong in the same
    // narrative as everything else the user and assistant did.
    if (this._services.has(IActivityJournalService) && this._services.has(IPythonEnvService)) {
      (this._services.get(IPythonEnvService) as PythonEnvService)
        .attachJournal(this._services.get(IActivityJournalService));
    }

    // ── Autonomy substrate (Phase D step 5a): flags, event log, task rail,
    // pattern memory — storage-shaped infrastructure whose modules always
    // lived in src/services but whose CONSTRUCTION lived in chat's activate.
    // Core builds them now, after folders are restored and before any tool
    // activates; chat resolves them like every other consumer.
    for (const d of await bootstrapAutonomyServices(this._services, this._workspace.folders[0]?.uri.fsPath)) {
      this._register(d);
    }

    // Point the Python service at this workspace. Every environment lives at
    // <workspace>/.parallx/venv, so switching workspaces switches runtimes.
    const workspaceFsPath = this._workspace?.folders?.[0]?.uri?.fsPath ?? null;
    if (this._services.has(IPythonEnvService)) {
      const pythonService = this._services.get(IPythonEnvService) as PythonEnvService;
      pythonService.setWorkspaceRoot(workspaceFsPath);

      // The notebook kernel runs in that same environment and sits behind the
      // same consent gate, so it is wired from the Python service rather than
      // carrying a second, weaker one of its own.
      if (this._services.has(INotebookKernelService)) {
        const kernelService = this._services.get(INotebookKernelService) as NotebookKernelService;
        kernelService.setWorkspaceRoot(workspaceFsPath);
        kernelService.attachPython(pythonService);
        if (this._services.has(IActivityJournalService)) {
          kernelService.attachJournal(this._services.get(IActivityJournalService));
        }
      }
    }

    // Late-bind the database into ChatService — it was created in Phase 1
    // before the DatabaseService existed. Now that the DB is open we can
    // hand it over and restore persisted sessions.
    if (this._databaseService.isOpen && this._services.has(IChatService)) {
      const chatService = this._services.get<IChatService>(IChatService);
      chatService.setDatabase(this._databaseService as any, this._workspace?.id ?? '');

      if (this._services.has(IWorkspaceTranscriptService)) {
        chatService.setTranscriptService(this._services.get(IWorkspaceTranscriptService));
      }

      // Late-bind session manager for stale session detection
      if (this._services.has(ISessionManager)) {
        chatService.setSessionManager(this._services.get(ISessionManager));
      }

      // Consolidate orphaned sessions from workspace ID drift, then restore.
      const wsId = this._workspace?.id ?? '';
      consolidateOrphanedSessions(this._databaseService as any, wsId)
        .then((migrated) => {
          if (migrated > 0) {
            console.log('[Workbench] Consolidated %d orphaned sessions to workspace %s', migrated, wsId);
          }
          return chatService.restoreSessions();
        })
        .catch(() => { /* best-effort */ });
    }

    // ── RAG Indexing Services (M10 Phase 1–2) ──
    // Register embedding, chunking, vector store, and indexing pipeline services.
    // Start() is fire-and-forget: it runs in the background after DB is open.
    if (this._databaseService.isOpen) {
      this._startIndexingPipeline();
    }

    // React to workspace folder changes (open/close database)
    this._workspaceListeners.add(this._workspace.onDidChangeFolders(() => {
      this._openDatabaseForWorkspace();
    }));

    // Create and register the activator
    this._toolActivator = this._register(
      new ToolActivator(registry, errorService, activationEvents, apiFactoryDeps, storageDeps),
    );
    this._services.registerInstance(IToolActivatorService, this._toolActivator);

    // ── Introspection (SYSTEM_INTEGRITY.md Phase C): the read-only join
    // over everything registered above — "what is running right now" as a
    // service. The workbench supplies only what DI cannot: the layout's
    // leaf/area/rail facts.
    this._services.registerInstance(IIntrospectionService, new IntrospectionService(this._services, {
      bodyLeafViewIds: () => {
        const leaves: string[] = [];
        const walk = (n: SerializedGridNode): void => {
          if (n.type === SerializedNodeType.Leaf) leaves.push(n.viewId);
          else for (const child of n.children) walk(child);
        };
        walk(this.serializeBodyTree().root);
        return leaves;
      },
      areaOf: (viewId) => this.areaOf(viewId),
      railIconPlacements: () => this.railIconPlacements(),
    }));

    // The workbench becomes a diagnostics category (Phase C): tool health,
    // keybinding conflicts, layout integrity, enablement — /doctor stops
    // being AI-stack-only.
    this._services.tryGet(IDiagnosticsService)?.addChecks(
      createWorkbenchDiagnosticChecks(this._services.get(IIntrospectionService)),
    );

    // ── Tool lifecycle in the journal (Phase C). Successful boot
    // activations stay quiet — nineteen "activated" lines would bury the
    // heartbeat's context, and introspection carries their timing — but a
    // failure, a deactivation, or a forced shutdown is a story the stream
    // must tell, and a forced shutdown must reach the person too.
    if (this._services.has(IActivityJournalService)) {
      const lifecycleJournal = this._services.get(IActivityJournalService);
      this._register(this._toolActivator.onDidActivate((e) => {
        if (e.success) return;
        lifecycleJournal.note({
          actor: 'system', source: 'runtime', verb: 'failed to activate', object: e.toolId,
          detail: e.error ? e.error.slice(0, 200) : undefined,
        });
      }));
      this._register(this._toolActivator.onDidDeactivate((e) => {
        lifecycleJournal.note({ actor: 'system', source: 'runtime', verb: 'deactivated', object: e.toolId });
      }));
      this._register(errorService.onWillForceDeactivate((toolId) => {
        lifecycleJournal.note({
          actor: 'system', source: 'runtime', verb: 'force-deactivated', object: toolId,
          detail: 'error threshold reached',
        });
        const notifications = this._services.tryGet(INotificationService);
        void notifications?.error(`Tool "${toolId}" was deactivated after repeated errors. Its views and commands are unavailable until the app restarts.`);
      }));
    }

    // Wire activation events to the activator. Built-ins are bundled —
    // their modules come from the boot cache, not the dynamic loader —
    // which is what lets a built-in be LAZY (Phase D step 9): a sleeping
    // one wakes here when its view mounts or its command proxy fires.
    this._register(activationEvents.onDidRequestActivation(async (request) => {
      // A disabled extension never runs. Its activation events stay
      // registered (so enabling needs no re-scan), but a `*` or
      // onStartupFinished request for it used to activate it anyway: its
      // code ran and its chat tools registered while the user had it off.
      // Enabling activates it directly (onDidChangeEnablement below).
      if (!this._toolEnablementService.isEnabled(request.toolId)) {
        console.log(`[Workbench] Activation of disabled tool "${request.toolId}" skipped (event: ${request.event.raw})`);
        return;
      }
      console.log(`[Workbench] Activation requested for tool "${request.toolId}" (event: ${request.event.raw})`);
      const builtinModule = this._builtinModules.get(request.toolId);
      if (builtinModule) {
        await this._toolActivator.activateBuiltin(request.toolId, builtinModule as { activate: Function; deactivate?: Function } as never);
      } else {
        await this._toolActivator.activate(request.toolId);
      }
    }));

    // Clean up contributions when tools are deactivated
    this._register(this._toolActivator.onDidDeactivate((event) => {
      commandContribution.removeContributions(event.toolId);
      keybindingContribution.removeContributions(event.toolId);
      menuContribution.removeContributions(event.toolId);
      this._viewContribution.removeContributions(event.toolId);
    }));

    // ── Tool Enable/Disable Orchestration (M6 Capability 0) ──
    this._register(this._toolEnablementService.onDidChangeEnablement(async (e) => {
      const { toolId, newState } = e;
      const entry = registry.getById(toolId);
      if (!entry) return;

      if (newState === 'EnabledGlobally') {
        // ── ENABLE: re-process contributions, then activate ──
        console.log(`[Workbench] Enabling tool "${toolId}" — re-processing contributions and activating`);
        commandContribution.processContributions(entry.description);
        keybindingContribution.processContributions(entry.description);
        menuContribution.processContributions(entry.description);
        this._viewContribution.processContributions(entry.description);

        // Re-register activation events
        activationEvents.registerToolEvents(toolId, entry.description.manifest.activationEvents);

        // Activate: use cached module for built-ins, otherwise standard activate
        const builtinModule = this._builtinModules.get(toolId);
        if (builtinModule) {
          await this._toolActivator.activateBuiltin(toolId, builtinModule as any);
        } else {
          await this._toolActivator.activate(toolId);
        }
      } else {
        // ── DISABLE: deactivate (contributions cleaned by onDidDeactivate) ──
        console.log(`[Workbench] Disabling tool "${toolId}" — deactivating`);
        // Close all editor tabs owned by this tool before deactivation
        await (this._editor as EditorPart).closeEditorsByOwner(toolId);
        await this._toolActivator.deactivate(toolId);
        // A tool whose activation failed or has not finished fires no
        // deactivate event, yet its ribbon icon and views are up (they come
        // with registration). Remove them here too; a second removal is a no-op.
        commandContribution.removeContributions(toolId);
        keybindingContribution.removeContributions(toolId);
        menuContribution.removeContributions(toolId);
        this._viewContribution.removeContributions(toolId);
        // Also clear activation tracking so re-enable starts fresh
        activationEvents.clearActivated(toolId);
      }
    }));

    // Wire contribution processors into the command palette for display.
    // Retirement 3.2: the keybinding display reads the DISPATCHER, not the
    // contribution map — the old wiring showed a stale original key after
    // a user rebind, because rebinds only update the service.
    if (this._commandPalette) {
      this._commandPalette.setMenuContribution(menuContribution);
      this._commandPalette.setKeybindingContribution({
        getKeybindingForCommand: (commandId: string) => {
          const key = keybindingService.lookupKeybinding(commandId);
          return key ? { key } : undefined;
        },
      });
    }

    // Wire keybinding lookup and command executor into TitlebarPart (M3 Capability 1)
    this._titlebar.setKeybindingLookup(keybindingService);
    this._titlebar.setCommandExecutor(this._services.get(ICommandService));

    // Wire context key evaluator for menu when-clause graying (M4)
    if (this._contextKeyService) {
      this._titlebar.setContextKeyEvaluator(this._contextKeyService);
    }

    // ── File editor resolver is wired in Phase 4 (_restoreWorkspace) ──
    // so that pane factories are available before editor state restoration.

    // ── Register and activate built-in tools (M2 Capability 7) ──
    await this._registerAndActivateBuiltinTools(registry, activationEvents);

    // ── Discover and register external tools (M6 Capability 0) ──
    // Scans data/extensions/ (the app's user tools folder) for installed tools with parallx-manifest.json.
    // External tools are registered in the ToolRegistry and their activation events
    // are wired up. Tools with `*` events are activated immediately. Tools with
    // `onStartupFinished` will activate when fireStartupFinished() is called below.
    // Tools with `onCommand:` / `onView:` activate lazily when those events fire.
    await this._discoverAndRegisterExternalTools(registry, activationEvents);

    // Every tool that is on has contributed its containers by now: a floating
    // box saved for a container nobody contributes (its tool is off) goes,
    // rather than waiting forever with "This view is loading".
    this._containerBoxes.dropOrphans((id) => id.startsWith(SECTION_BOX_PREFIX) || !!this._viewContribution.getContainer(id));

    // Fire startup finished — triggers * and onStartupFinished activation events
    activationEvents.fireStartupFinished();

    // ── Re-apply persisted keyboard-shortcut overrides ──
    // Tool keybindings have now registered (last-registered wins), so user
    // rebinds from the Keyboard Shortcuts editor are applied on top.
    if (this._services.has(IKeybindingService)) {
      await applyKbOverrides(this._globalStorage, this._services.get(IKeybindingService) as unknown as KeybindingService);
    }

    // ── Post-activation layout pass ──
    // Built-in tools (Chat, etc.) may have contributed new view containers
    // during activation that were appended to the DOM but never received a
    // layout pass. Re-layout all view containers so contributed views like
    // the chat aux bar panel render at correct dimensions immediately.
    this._layoutViewContainers();

    // ── Restore editor tabs (deferred from Phase 4) ──
    // We delay editor restore until after tool activation so that tool-backed
    // editors (canvas pages and every editor a tool registers) can be
    // reconstructed. _restoreEditors itself will
    // activate any owning tool that hasn't activated yet so editors backed by
    // lazy-activated tools also survive a relaunch.
    if (this._restoredState?.editors) await this._restoreEditors(this._restoredState.editors);
    markStartupDone(); // the tabs are back: a tool that opens its own page at startup does it now

    // ── Wire tool install/uninstall callbacks for the API (M6 Package Install) ──
    // These callbacks are invoked by api.tools.installFromFile() and api.tools.uninstall()
    // to handle registration, contribution processing, and activation without restart.
    (apiFactoryDeps as any).onToolInstalled = async (toolPath: string, manifest: any) => {
      const description: IToolDescription = {
        manifest,
        toolPath,
        isBuiltin: false,
      };

      // Register first so the tool exists in the registry.
      // onDidRegisterTool will skip contributions (tool is not yet enabled).
      registry.register(description);

      // Register activation events so the system knows when to activate later
      activationEvents.registerToolEvents(manifest.id, manifest.activationEvents);

      // External tools are installed disabled — the user must explicitly
      // enable per-workspace via the Tool Gallery.  Do NOT auto-enable.

      console.log(`[Workbench] Installed tool "${manifest.name}" (${manifest.id}) — disabled by default`);

      return { toolId: manifest.id };
    };

    (apiFactoryDeps as any).onToolUninstalled = async (toolId: string) => {
      // Close all editor tabs owned by this tool before deactivation
      await (this._editor as EditorPart).closeEditorsByOwner(toolId);
      // Deactivate the tool if active
      if (this._toolActivator.isActivated(toolId)) {
        await this._toolActivator.deactivate(toolId);
      }

      // Disable so it won't try to re-activate on next startup
      await this._toolEnablementService.setEnablement(toolId, false);

      // Clear activation tracking
      activationEvents.clearActivated(toolId);

      // Unregister from the ToolRegistry (cleans up contributions via onDidDeactivate)
      registry.unregister(toolId);

      console.log(`[Workbench] Uninstalled and unregistered tool "${toolId}"`);
    };

    // ── Unsaved changes guard (QoL) ──
    this._wireUnsavedChangesGuard();

    // Dismiss the loading overlay now that all tools are activated and views laid out
    const overlay = document.getElementById('parallx-loading-overlay');
    if (overlay) {
      overlay.classList.add('fade-out');
      overlay.addEventListener('transitionend', () => overlay.remove(), { once: true });
    }

    console.log('[Workbench] Tool lifecycle initialized (with contribution processors)');
  }

  /**
   * Open (or re-open) the database for the current workspace.
   * Uses the first folder's filesystem path as the workspace root.
   * If no folders are open, closes any open database.
   *
   * Migration files are resolved from the app's built-in canvas tool
   * directory. This is called during Phase 5 init and on folder changes.
   */
  /**
   * Start (or restart) the indexing pipeline for the current workspace.
   * Cancels and disposes any previously running pipeline first.
   */
  private _startIndexingPipeline(): void {
    // Dispose the old pipeline AND all RAG services (M14 Phase 4 — prevent leaks)
    if (this._indexingPipeline) {
      this._indexingPipeline.cancel();
      this._indexingPipeline.dispose();
      this._indexingPipeline = null;
    }
    this._ragServiceStore.dispose();
    this._ragServiceStore = new DisposableStore();

    if (!this._databaseService.isOpen) { return; }

    // Guard: skip pipeline start if session is ending
    if (this._services.has(ISessionManager)) {
      const ctx = this._services.get(ISessionManager).activeContext;
      if (ctx && !ctx.isActive()) {
        console.warn('[Workbench] Skipping pipeline start — session is ending');
        return;
      }
    }

    const result = registerIndexingServices(this._services, this._storage);

    // Wire retrieval service to read defaults from unified config
    if (this._services.has(IUnifiedAIConfigService)) {
      result.retrievalService.setConfigProvider(this._services.get(IUnifiedAIConfigService));
      result.indexingPipeline.setConfigProvider(this._services.get(IUnifiedAIConfigService));
    }

    // Track all new services for disposal on next restart
    this._ragServiceStore.add(result.embeddingService);
    this._ragServiceStore.add(result.chunkingService);
    this._ragServiceStore.add(result.vectorStoreService);
    this._ragServiceStore.add(result.retrievalService);
    this._ragServiceStore.add(result.memoryService);

    this._indexingPipeline = result.indexingPipeline;
    this._ragServiceStore.add(result.indexingPipeline);

    result.indexingPipeline.start().catch((err) => {
      console.error('[Workbench] Indexing pipeline failed to start:', err);
    });
  }

  private async _openDatabaseForWorkspace(): Promise<void> {
    const folders = this._workspace.folders;
    if (folders.length === 0) {
      // No folder open — close database if open
      if (this._databaseService.isOpen) {
        await this._databaseService.close();
        console.log('[Workbench] Database closed (no workspace folder)');
      }
      return;
    }

    // Use the first folder's path as the workspace root for the database
    const firstFolder = folders[0];
    const folderPath = firstFolder.uri.fsPath;

    // Open the base workspace database, then apply the workspace-DB schema.
    // Phase D step 3 (PHASE_D_BRIEF.md): CORE owns the one ordered migration
    // chain (src/services/db-migrations) — canvas used to run it from its own
    // activate, which made a "tool" load-bearing for tables that core
    // services (embeddings, retrieval, chat persistence, the journal) read.
    // The chain moved wholesale with filenames unchanged, so the _migrations
    // tracking table in existing databases continues seamlessly.
    try {
      await this._databaseService.openForWorkspace(folderPath);
      console.log('[Workbench] Database opened for workspace folder: %s', folderPath);
      const electron = (window as unknown as { parallxElectron?: { appPath?: string; platform?: string } }).parallxElectron;
      if (electron?.appPath) {
        const sep = electron.platform === 'win32' ? '\\' : '/';
        const migrationsDir = [electron.appPath, 'src', 'services', 'db-migrations'].join(sep);
        try {
          await this._databaseService.migrate(migrationsDir);
        } catch (err) {
          console.error('[Workbench] Workspace-DB migration failed:', err);
          this._services.tryGet(INotificationService)?.error(
            'The workspace database schema could not be updated. Some features may not work until the app restarts.',
          );
        }
      }
    } catch (err) {
      console.error('[Workbench] Failed to open database for workspace:', err);
    }

    // Note: durable workspace identity reconciliation now runs in
    // Phase 4 (_restoreWorkspace) so that workspace.id is final before
    // any Phase 5 service binds to it.  The call was moved from here to
    // ensure enablement storage, chat sessions, and tool mementos all
    // use the correct namespace from the start.
  }

  /**
   * Ensure the workspace UUID is consistent with the durable identity file
   * stored in `<folder>/.parallx/workspace-identity.json`.
   *
   * Called in Phase 4 (_restoreWorkspace) BEFORE the saver is configured.
   * Only performs adoptId() — does NOT call save() or setActiveWorkspaceId()
   * because the saver has no sources yet.  The caller (_restoreWorkspace)
   * handles both after _configureSaver() runs:
   *   - await this._workspaceSaver.save()
   *   - await this._workspaceLoader.setActiveWorkspaceId(this._workspace.id)
   *
   * - If the file exists and its ID differs → adopt the stored ID.
   * - If the file does not exist → write the current workspace ID.
   */
  private async _reconcileDurableWorkspaceId(folderPath: string): Promise<void> {
    const fs = (window as any).parallxElectron?.fs;
    if (!fs) { return; }

    const sep = folderPath.includes('/') ? '/' : '\\';
    const identityPath = folderPath + sep + '.parallx' + sep + 'workspace-identity.json';

    try {
      const exists: boolean = await fs.exists(identityPath);

      if (exists) {
        const result = await fs.readFile(identityPath, 'utf-8');
        if (result?.content) {
          const stored = JSON.parse(result.content);
          if (stored?.id && stored.id !== this._workspace.id) {
            console.log('[Workbench] Adopting durable workspace identity %s (was %s)', stored.id, this._workspace.id);
            this._workspace.adoptId(stored.id);
            // save() and setActiveWorkspaceId() are handled by _restoreWorkspace
            // after _configureSaver() — calling them here would crash because
            // the saver has no sources yet.
          }
        }
      } else {
        // First time — persist the current workspace identity for future recovery
        const payload = JSON.stringify({ id: this._workspace.id, createdAt: new Date().toISOString() }, null, 2);
        await fs.writeFile(identityPath, payload, 'utf-8');
        console.log('[Workbench] Persisted durable workspace identity to %s', identityPath);
      }
    } catch (err) {
      // Best-effort — do not block workspace startup
      console.warn('[Workbench] Failed to reconcile durable workspace identity:', err);
    }
  }

  /**
   * Register all structural (built-in) keybindings through the centralized
   * KeybindingService (M3 Capability 0.3). This replaces ad-hoc keydown
   * listeners scattered across CommandPalette and other modules.
   */
  private _registerStructuralKeybindings(keybindingService: KeybindingService): void {
    const bindings: { key: string; commandId: string; when?: string; source: string }[] = [];

    // 1. Structural command keybindings from command descriptors
    for (const cmd of ALL_BUILTIN_COMMANDS) {
      if (cmd.keybinding) {
        bindings.push({
          key: cmd.keybinding,
          commandId: cmd.id,
          when: cmd.when && cmd.keybindingWhen ? `(${cmd.when}) && (${cmd.keybindingWhen})` : (cmd.keybindingWhen ?? cmd.when),
          source: 'builtin',
        });
      }
    }

    // Text size's further keys ('+' with or without Shift, the number pad).
    for (const extra of TEXT_SIZE_EXTRA_KEYBINDINGS) {
      bindings.push({ ...extra, when: TEXT_SIZE_KEYBINDING_WHEN, source: 'builtin' });
    }

    // 2. F1 as secondary trigger for command palette (not in command descriptor)
    bindings.push(
      { key: 'F1', commandId: 'workbench.action.showCommands', source: 'builtin' },
    );

    this._register(keybindingService.registerKeybindings(bindings));

    console.log(
      '[Workbench] Registered %d structural keybinding(s) via KeybindingService',
      bindings.length,
    );
  }

  // ════════════════════════════════════════════════════════════════════════
  // Built-in Tools (M2 Capability 7)
  // ════════════════════════════════════════════════════════════════════════

  // ════════════════════════════════════════════════════════════════════════
  // File Editor Resolver (M4 Capability 4)
  // ════════════════════════════════════════════════════════════════════════

  /**
   * Wire the file editor resolver at the workbench level.
   *
   * This connects four things:
   *  1. An EditorResolverService with built-in format reader registrations
   *  2. A pane factory that routes inputs to the correct EditorPane
   *  3. A URI resolver that creates the correct EditorInput via the resolver
   *  4. Exposes the resolver via setFileEditorResolver() so EditorsBridge.openFileEditor() works
   *
   * Built-in format readers:
   *  - Markdown (.md, .markdown) → MarkdownEditorPane (rendered preview)
   *  - Images (.png, .jpg, .gif, .svg, .webp, .bmp, .ico, .avif) → ImageEditorPane
   *  - PDF (.pdf) → PdfEditorPane
   *  - Text (fallback .*) → TextEditorPane
   *
   * Must be called AFTER services are registered but BEFORE built-in tools activate.
   */
  /**
   * Wire the file editor resolver (D.3 — delegated to workbenchFileEditorSetup.ts).
   */
  private _initFileEditorResolver(): void {
    this._register(initFileEditorSetup({
      services: this._services,
      editorPart: this._editor as EditorPart,
      commandPalette: this._commandPalette,
    }));
  }

  /**
   * Register built-in tools in the registry and activate them using
   * pre-imported modules. Called before fireStartupFinished() so built-in
   * tools are ready when the workbench becomes interactive.
   */
  private async _registerAndActivateBuiltinTools(
    registry: ToolRegistry,
    activationEvents: ActivationEventService,
  ): Promise<void> {
    const builtins: { manifest: IToolManifest; module: { activate: Function; deactivate?: Function } }[] = [
      { manifest: EXPLORER_MANIFEST, module: ExplorerTool },
      { manifest: SEARCH_MANIFEST, module: SearchTool },
      { manifest: HOME_MANIFEST, module: HomeTool },
      // Terminal before Output so the panel tab order reads
      // Terminal · Output · Indexing · AI Diagnostics.
      { manifest: TERMINAL_MANIFEST, module: TerminalTool },
      { manifest: OUTPUT_MANIFEST, module: OutputTool },
      { manifest: INDEXING_LOG_MANIFEST, module: IndexingLogTool },
      { manifest: ACTIVITY_LOG_MANIFEST, module: ActivityLogTool },
      { manifest: DIAGNOSTICS_MANIFEST, module: DiagnosticsTool },
      { manifest: TOOL_GALLERY_MANIFEST, module: ToolGalleryTool },
      { manifest: CANVAS_MANIFEST, module: CanvasTool },
      { manifest: CHAT_MANIFEST, module: ChatTool },
      // After Chat: the second right-sidebar icon, under Chat, which stays default.
      { manifest: AGENTS_MANIFEST, module: AgentsTool },
      { manifest: AI_SETTINGS_MANIFEST, module: AISettingsTool },
      { manifest: THEME_EDITOR_MANIFEST, module: ThemeEditorTool },
      // Phase D step 8: activation-order CONSTRAINTS are declared as
      // manifest `dependencies` and honored by the activator — never as
      // comments here. This array's order still matters for UI seating
      // (panel tab order follows registration), nothing else. The old
      // "after ChatTool" notes died with the extractions: the settings
      // registry and the autonomy substrate are core-built before any
      // tool, and cross-tool resolution is lazy or bridge-queued.
      { manifest: SETTINGS_MANIFEST, module: SettingsTool },
      { manifest: DASHBOARD_MANIFEST, module: DashboardTool },
      { manifest: PLANNER_MANIFEST, module: PlannerTool },
      // Worksheets — exam-faithful practice sheets; the Univer engine
      // loads lazily from its own bundle when a sheet first opens.
      { manifest: WORKSHEET_MANIFEST, module: WorksheetTool },
    ];

    const activationPromises: Promise<void>[] = [];

    for (const { manifest, module } of builtins) {
      const description: IToolDescription = {
        manifest,
        toolPath: `built-in/${manifest.id}`,
        isBuiltin: true,
      };

      // Cache the module for re-activation after disable→enable (M6)
      this._builtinModules.set(manifest.id, module as { activate: Function; deactivate?: Function });

      try {
        registry.register(description);
        // Register activation events so the system knows about them
        activationEvents.registerToolEvents(manifest.id, manifest.activationEvents);

        // Check enablement — disabled tools are registered but NOT activated
        if (!this._toolEnablementService.isEnabled(manifest.id)) {
          console.log(`[Workbench] Skipping activation for disabled tool "${manifest.id}"`);
          continue;
        }

        // Lazy built-ins (Phase D step 9): a manifest that declares only
        // onCommand:/onView: events is registered, its events wired, its
        // module cached — and it sleeps until one of them fires. Only
        // '*' and onStartupFinished activate at boot.
        const eager = manifest.activationEvents.some((e) => e === '*' || e === 'onStartupFinished');
        if (!eager) {
          console.log(`[Workbench] Built-in "${manifest.id}" is lazy (${manifest.activationEvents.join(', ')})`);
          continue;
        }

        // Pre-mark as activated so fireStartupFinished() doesn't double-trigger
        // via the onStartupFinished event while activateBuiltin is still awaiting
        activationEvents.markActivated(manifest.id);
        // Activate immediately using the pre-imported module (no module loader)
        activationPromises.push(
          this._toolActivator.activateBuiltin(manifest.id, module as any).then(
            () => {},
            (err) => { console.error(`[Workbench] Failed to activate built-in tool "${manifest.id}":`, err); },
          ),
        );
      } catch (err) {
        console.error(`[Workbench] Failed to register built-in tool "${manifest.id}":`, err);
      }
    }

    // Wait for all built-in tools to finish activating before returning
    await Promise.allSettled(activationPromises);
  }

  /**
   * Discover external tools from the user's tools directory (data/extensions/ under the app root)
   * and register them in the ToolRegistry.
   *
   * This follows VS Code's extension discovery pattern:
   * 1. Scan directories for manifests (parallx-manifest.json)
   * 2. Validate each manifest
   * 3. Register in the registry (starts in Registered state)
   * 4. Wire activation events — lazy activation via onCommand:/onView:
   * 5. Tools with `*` activation events are activated eagerly
   *
   * Called after built-in tool registration and before fireStartupFinished().
   * The ActivationEventService handles `onStartupFinished` tools automatically
   * when fireStartupFinished() is called.
   *
   * VS Code reference: ExtensionService._scanAndHandleExtensions()
   */
  private async _discoverAndRegisterExternalTools(
    registry: ToolRegistry,
    activationEvents: ActivationEventService,
  ): Promise<void> {
    const scanner = new ToolScanner();

    let scanResult;
    try {
      scanResult = await scanner.scanDefaults();
    } catch (err) {
      console.error('[Workbench] External tool scanning failed:', err);
      return;
    }

    // Log directory-level errors (non-fatal — e.g. builtin dir doesn't exist in dev)
    for (const dirErr of scanResult.directoryErrors) {
      console.warn(`[Workbench] Tool scan directory error: ${dirErr.directory} — ${dirErr.error}`);
    }

    // Log individual tool scan failures
    for (const failure of scanResult.failures) {
      console.warn(
        `[Workbench] Tool scan failure at "${failure.toolPath}": ${failure.reason}`,
        failure.validationErrors?.map(e => `  ${e.path}: ${e.message}`).join('\n') ?? '',
      );
    }

    if (scanResult.tools.length === 0) {
      console.log('[Workbench] No external tools discovered');
      return;
    }

    console.log(`[Workbench] Discovered ${scanResult.tools.length} external tool(s)`);

    const eagerActivationPromises: Promise<void>[] = [];

    for (const toolDesc of scanResult.tools) {
      const toolId = toolDesc.manifest.id;

      // Skip tools already registered (prevents duplicates with built-ins)
      if (registry.getById(toolId)) {
        console.warn(`[Workbench] Skipping external tool "${toolId}" — already registered (duplicate ID)`);
        continue;
      }

      try {
        // Register the tool in the registry (Registered state)
        registry.register(toolDesc);

        // Register activation events so the system knows when to activate
        activationEvents.registerToolEvents(toolId, toolDesc.manifest.activationEvents);

        // Check enablement — disabled tools are registered but NOT activated
        if (!this._toolEnablementService.isEnabled(toolId)) {
          console.log(`[Workbench] External tool "${toolId}" registered but disabled — skipping activation`);
          continue;
        }

        // Eager activation for tools with `*` activation event
        // (onStartupFinished tools will be activated by fireStartupFinished() later)
        const hasEagerEvent = toolDesc.manifest.activationEvents.includes('*');
        if (hasEagerEvent) {
          activationEvents.markActivated(toolId);
          eagerActivationPromises.push(
            this._toolActivator.activate(toolId).then(
              (success) => {
                if (!success) {
                  console.error(`[Workbench] Failed to activate external tool "${toolId}"`);
                }
              },
              (err) => {
                console.error(`[Workbench] Error activating external tool "${toolId}":`, err);
              },
            ),
          );
        }

        console.log(`[Workbench] Registered external tool "${toolId}" (${toolDesc.manifest.name})`);
      } catch (err) {
        console.error(`[Workbench] Failed to register external tool "${toolId}":`, err);
      }
    }

    // Wait for eager activations to complete
    if (eagerActivationPromises.length > 0) {
      await Promise.allSettled(eagerActivationPromises);
      console.log(`[Workbench] ${eagerActivationPromises.length} eager external tool(s) activated`);
    }
  }

  /**
   * Programmatically switch to a specific sidebar view and ensure sidebar is visible.
   */
  showSidebarView(viewId: string): void {
    this._contributionHandler.showSidebarView(viewId);
  }

  // ════════════════════════════════════════════════════════════════════════
  // Layout view containers
  // ════════════════════════════════════════════════════════════════════════

  protected override _layoutViewContainers(): void {
    // Layout the builtin panel + aux bar containers (always)
    if (this._panel.visible && this._panel.height > 0) {
      this._panelContainer.layout(this._panel.width, this._panel.height, Orientation.Horizontal);
    }
    if (this._auxBarVisible && this._auxiliaryBar.width > 0) {
      // Only layout the generic aux bar container when no contributed containers
      // exist. Contributed containers are laid out by the contribution handler.
      // Both share the same parent slot — if both get full-size layout, the
      // generic one (empty) pushes the contributed one below overflow: hidden.
      if (this._contributionHandler.contributedAuxBarContainers.size === 0) {
        this._auxBarContainer?.layout(this._auxiliaryBar.width, this._auxiliaryBar.height - PART_HEADER_HEIGHT_PX, Orientation.Vertical);
      }
    }

    // Delegate sidebar switching + contributed container layout to handler
    this._contributionHandler.layoutContainers(
      { visible: this._sidebar.visible, width: this._sidebar.width, height: this._sidebar.height - (this._sidebar as SidebarPart).chromeBeyond(PART_HEADER_HEIGHT_PX) },
      { visible: this._panel.visible, width: this._panel.width, height: this._panel.height },
      { visible: this._auxBarVisible, width: this._auxiliaryBar.width, height: this._auxiliaryBar.height },
      PART_HEADER_HEIGHT_PX,
      { horizontal: Orientation.Horizontal, vertical: Orientation.Vertical },
      this._sidebarContainer,
    );
  }

  // ════════════════════════════════════════════════════════════════════════
  // Drag-and-Drop
  // ════════════════════════════════════════════════════════════════════════

  private _setupDragAndDrop(): DragAndDropController {
    const dnd = new DragAndDropController();

    dnd.registerTarget(this._sidebar.id, this._sidebar.element);
    dnd.registerTarget(this._editor.id, this._editor.element);
    dnd.registerTarget(this._panel.id, this._panel.element);
    dnd.registerTarget(this._auxiliaryBar.id, this._auxiliaryBar.element);

    // Sidebar containers are contributed and arrive later — their tabs are
    // made draggable by the onDidAddSidebarContainer subscription.
    this._makeTabsDraggable(dnd, this._panelContainer, this._panel.id);
    this._makeTabsDraggable(dnd, this._auxBarContainer, this._auxiliaryBar.id);

    dnd.onDidDropComplete((result: DropResult) => {
      console.log('Drop completed:', result);
    });

    return dnd;
  }

  private _makeTabsDraggable(dnd: DragAndDropController, container: ViewContainer, partId: string): void {
    const tabBar = container.element.querySelector('.view-container-tabs');
    if (!tabBar) return;

    const wireExisting = () => {
      const tabs = tabBar.querySelectorAll('.view-tab');
      tabs.forEach((tab) => {
        const el = tab as HTMLElement;
        if (el.draggable) return;
        const viewId = el.dataset.viewId;
        if (!viewId) return;
        dnd.makeDraggable(el, { viewId, sourcePartId: partId });
      });
    };

    const observer = new MutationObserver(() => wireExisting());
    observer.observe(tabBar, { childList: true });
    this._contributionHandler.tabObservers.push(observer);
    wireExisting();
  }

  // ── State helper ──

  private _setState(state: WorkbenchState): void {
    this._state = state;
    this._onDidChangeState.fire(state);
  }
}
