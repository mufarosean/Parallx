// Canvas Built-In Tool — main activation entry point
//
// Implements:
//   • CanvasDataService creation and migration (Task 3.2)
//   • Sidebar view provider registration for page tree (deferred to Cap 4)
//   • Editor provider registration for Canvas panes (deferred to Cap 5)
//   • Command handlers for page CRUD
//
// Follows the same pattern as src/built-in/explorer/main.ts.

import { isDevMode } from '../../platform/devMode.js';

import './canvas.css';
import './database/database.css';
import 'katex/dist/katex.min.css';
import type { ToolContext } from '../../tools/toolModuleLoader.js';
import type { IDisposable } from '../../platform/lifecycle.js';
import type { LinksApi } from '../../links/linksApi.js';
import { IIndexingPipelineService, IVectorStoreService, IDatabaseService, IEditorService, ISettingsRegistryService } from '../../services/serviceTypes.js';
import { ILanguageModelToolsService } from '../../services/chatTypes.js';
import { IActivityJournalService } from '../../services/activityJournalService.js';
import { registerCanvasAITools, canvasPageIdFromEditorId } from './ai/canvasAITools.js'; import { registerRowAddedCheck } from './ai/databaseTools.js'; import { ICompanionService } from '../../services/companion/companionService.js';
import { CANVAS_AI_PAGE_FULL_WIDTH_KEY, CANVAS_AI_PAGE_SMALL_TEXT_KEY, createEditPageTool } from './ai/pageTools.js';
import { dataServicePageWriter } from './ai/pageWriter.js';
import { getGlobalSettingsRegistry } from '../../services/settingsRegistryService.js';
import { CANVAS_DEFAULT_FONT_KEY, CANVAS_CUSTOM_FONTS_KEY, FALLBACK_FONT_ID, loadCustomFonts } from './config/fontRegistry.js';
import { markdownToTiptapJson } from './markdownImport.js';
import { tiptapJsonToMarkdown } from './markdownExport.js';
import { buildPageEmbedWidget } from './dashboardWidgets.js';
import { decodeCanvasContent, encodeCanvasContentFromDoc } from './contentSchema.js';
import { CanvasDataService } from './canvasDataService.js';
import { ICanvasDataService, PageChangeKind } from './canvasTypes.js';
import { getContributedBlock } from '../../api/bridges/canvasBlocksBridge.js';
import { openDatabaseDoor } from './database/databaseDoor.js';
import { toolBlockContent } from './extensions/toolBlockNode.js';
import type { IPageSummary, IPageSummaryTreeNode, PageChangeEvent, PageMutationField } from './canvasTypes.js';
import { CanvasSidebar } from './canvasSidebar.js';
import { CanvasEditorProvider } from './canvasEditorProvider.js';
import { DatabaseDataService } from './database/databaseDataService.js';
import { DatabaseEditorPane } from './database/databaseEditorPane.js'; import { registerDatabaseCommands } from './database/databaseCommands.js';
import { setOnLinkedPageBlockDeleted, renderPageIconHtml } from './config/blockRegistry.js';
import { pageMoveTargets } from './pageMoveTargets.js'; import { registerPageBundleCommands } from './export/pageBundle.js'; import { electronImageStoreHost, setImageStoreHost } from './imageStore.js'; import { registerPageEditSignals } from './pageEditSignals.js'; import { registerPageRecents } from './pageRecents.js'; import { IRecentsService, type IRecentsServiceShape } from '../../services/recentsService.js'; import { storePicturesAsFiles } from './imageMigration.js'; import { registerScanPages } from './scanPage.js'; import { URI } from '../../platform/uri.js'; import { showUndoToast } from '../../ui/kit.js';
import type { SendChatRequestFn } from './menus/inlineAIChat.js';
import { registerCanvasPageSources } from './pageSources.js';
import { registerTrashCommands } from './canvasTrashPanel.js'; import { registerDatabaseCsvCommands } from './database/databaseCsvActions.js';

// ─── Types ───────────────────────────────────────────────────────────────────

interface ParallxApi {
  views: {
    registerViewProvider(viewId: string, provider: { createView(container: HTMLElement): IDisposable }, options?: Record<string, unknown>): IDisposable;
    setBadge(containerId: string, badge: { count?: number; dot?: boolean } | undefined): void;
  };
  commands: {
    registerCommand(id: string, handler: (...args: unknown[]) => unknown): IDisposable;
    executeCommand<T = unknown>(id: string, ...args: unknown[]): Promise<T>;
  };
  workspace: {
    readonly workspaceFolders: readonly { uri: string; name: string; index: number }[] | undefined;
    getWorkspaceFolder(uri: string): { uri: string; name: string; index: number } | undefined;
    readonly name: string | undefined;
    getConfiguration(section?: string): { get<T>(key: string, defaultValue?: T): T | undefined; has(key: string): boolean };
    readonly onDidChangeWorkspaceFolders: (listener: (e: { added: readonly { uri: string; name: string; index: number }[]; removed: readonly { uri: string; name: string; index: number }[] }) => void) => IDisposable;
    readonly fs?: {
      readFile(uri: string): Promise<{ content: string; encoding: string }>;
      writeFile(uri: string, content: string): Promise<void>;
      readdir(uri: string): Promise<{ name: string; type: number }[]>;
      exists(uri: string): Promise<boolean>;
      mkdir(uri: string): Promise<void>;
      delete(uri: string, options?: { useTrash?: boolean; recursive?: boolean }): Promise<void>;
    };
  };
  window: {
    showInformationMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showWarningMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showErrorMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showInputBox(options?: { prompt?: string; value?: string; placeholder?: string }): Promise<string | undefined>;
    showQuickPick(items: readonly { label: string; description?: string; detail?: string }[], options?: { placeholder?: string; canPickMany?: boolean }): Promise<{ label: string; description?: string; detail?: string } | undefined>;
    showConfirmModal(options: { message: string; detail?: string; confirmLabel?: string; cancelLabel?: string | null; danger?: boolean }): Promise<boolean>;
  };
  context: {
    createContextKey<T extends string | number | boolean | undefined>(name: string, defaultValue: T): { key: string; get(): T; set(value: T): void; reset(): void };
  };
  editors: {
    registerEditorProvider(typeId: string, provider: { createEditorPane(container: HTMLElement): IDisposable; createRibbon?(container: HTMLElement, input?: any): IDisposable }): IDisposable;
    openEditor(options: { typeId: string; title: string; icon?: string; iconHtml?: string; instanceId?: string; side?: boolean }): Promise<void>;
    closeEditor(editorId: string): Promise<boolean>;
    readonly openEditors: readonly { id: string; name: string; description: string; isDirty: boolean; isActive: boolean; groupId: string }[];
    onDidChangeOpenEditors(listener: () => void): IDisposable;
  };
  keybindings?: {
    register(key: string, commandId: string, when?: string): IDisposable;
  };
  links: LinksApi;
  tools?: { getById(id: string): { readonly name: string } | undefined };
  services: {
    get<T>(id: { readonly id: string }): T;
    has(id: { readonly id: string }): boolean;
    registerInstance<T>(id: { readonly id: string }, instance: T): void;
  };
}

const CANVAS_PAGE_REINDEX_DEBOUNCE_MS = 3_000;

function buildIndexedPagePayloadKey(page: { title: string; content: string }): string {
  return JSON.stringify({ title: page.title, content: page.content });
}

const INDEX_METADATA_PAGE_FIELDS: ReadonlySet<PageMutationField> = new Set<PageMutationField>([
  'title',
]);

function doesPageChangeAffectIndexMetadata(event: PageChangeEvent): boolean {
  if (event.kind === PageChangeKind.Created || event.kind === PageChangeKind.Deleted) {
    return true;
  }

  if (event.kind !== PageChangeKind.Updated) {
    return false;
  }

  if (!event.changedFields || event.changedFields.length === 0) {
    return true;
  }

  return event.changedFields.some((field) => INDEX_METADATA_PAGE_FIELDS.has(field));
}

// ─── Module State ────────────────────────────────────────────────────────────

/** Payload for capturing a PDF/other-surface selection into a canvas page. */
interface CaptureDetail {
  text?: string;
  imageDataUrl?: string;
  fileName?: string;
  page?: number;
  sourceUri?: string;
}

let _api: ParallxApi;
let _dataService: CanvasDataService | null = null;
let _sidebar: CanvasSidebar | null = null;
let _editorProvider: CanvasEditorProvider | null = null;
let _databaseService: DatabaseDataService | null = null;
// The editor-door AI draft: fed by the chat tool's inline provider when it
// arrives (activation order is not guaranteed); panes read it lazily.
/** Pages the AI just mutated via the page tools (pageMutationNotifier) — the
 *  signal actor stamp reads this so agent work never counts as the user's. */
const _aiMutatedPageIds = new Set<string>();

// ─── Activation ──────────────────────────────────────────────────────────────

export async function activate(api: ParallxApi, context: ToolContext): Promise<void> {
  _api = api;
  setImageStoreHost(electronImageStoreHost(() => { const u = api.workspace.workspaceFolders?.[0]?.uri; return u ? URI.parse(u).fsPath : undefined; })); context.subscriptions.push({ dispose: () => setImageStoreHost(null) }); // pictures as files
  // ── Fonts ──────────────────────────────────────────────────────────────────
  // Register the workspace-default and custom-font-library settings, then load
  // the persisted custom fonts (injects their @font-face rules) so uploaded
  // fonts are available for rendering and previews immediately on activation.
  const settingsRegistry = getGlobalSettingsRegistry();
  if (settingsRegistry) {
    if (!settingsRegistry.getSchema(CANVAS_DEFAULT_FONT_KEY)) {
      settingsRegistry.register({
        key: CANVAS_DEFAULT_FONT_KEY,
        type: 'string',
        default: FALLBACK_FONT_ID,
        scope: 'workspace',
        label: 'Default Font',
        description: 'Font a newly created canvas page starts with. Change per-page fonts and set this default from a page’s ••• menu → Font.',
        category: 'Canvas',
      });
    }
    if (!settingsRegistry.getSchema(CANVAS_CUSTOM_FONTS_KEY)) {
      settingsRegistry.register({
        key: CANVAS_CUSTOM_FONTS_KEY,
        type: 'object',
        default: { fonts: [] },
        scope: 'workspace',
        label: 'Custom Fonts',
        description: 'Fonts uploaded for canvas pages (managed from a page’s Font menu).',
        category: 'Canvas',
      });
    }
  }
  loadCustomFonts();

  const getIndexingPipeline = () => api.services.has(IIndexingPipelineService)
    ? api.services.get<import('../../services/serviceTypes.js').IIndexingPipelineService>(IIndexingPipelineService)
    : undefined;
  const getVectorStore = () => api.services.has(IVectorStoreService)
    ? api.services.get<import('../../services/serviceTypes.js').IVectorStoreService>(IVectorStoreService)
    : undefined;
  const pendingPageReindexes = new Map<string, ReturnType<typeof setTimeout>>();
  const queuedPagePayloads = new Map<string, string>();
  const runningPagePayloads = new Map<string, string>();

  const cancelPendingPageReindex = (pageId: string): void => {
    const timer = pendingPageReindexes.get(pageId);
    if (timer) {
      clearTimeout(timer);
      pendingPageReindexes.delete(pageId);
    }
  };

  const schedulePageReindexForPayload = (page: { id: string; title: string; content: string } | null | undefined): void => {
    if (!page) {
      return;
    }

    const nextPayloadKey = buildIndexedPagePayloadKey(page);
    const currentPayloadKey = queuedPagePayloads.get(page.id);
    const runningPayloadKey = runningPagePayloads.get(page.id);
    if (currentPayloadKey === nextPayloadKey || runningPayloadKey === nextPayloadKey) {
      return;
    }

    queuedPagePayloads.set(page.id, nextPayloadKey);
    if (pendingPageReindexes.has(page.id)) {
      return;
    }

    const timer = setTimeout(() => {
      pendingPageReindexes.delete(page.id);

      const latestPayloadKey = queuedPagePayloads.get(page.id);
      if (!latestPayloadKey) {
        return;
      }

      runningPagePayloads.set(page.id, latestPayloadKey);

      const indexingPipeline = getIndexingPipeline();
      if (!indexingPipeline) {
        return;
      }

      void indexingPipeline.reindexPage(page.id).catch((err) => {
        console.warn('[Canvas] Failed to re-index saved page:', page.id, err);
      }).finally(() => {
        const finishedPayloadKey = runningPagePayloads.get(page.id);
        if (finishedPayloadKey === latestPayloadKey) {
          runningPagePayloads.delete(page.id);
        }

        if (queuedPagePayloads.get(page.id) !== latestPayloadKey) {
          const latestPage = _dataService?.getPage(page.id);
          void latestPage?.then((resolvedPage) => {
            schedulePageReindexForPayload(resolvedPage ?? undefined);
          }).catch((err) => {
            console.warn('[Canvas] Failed to reload page after re-index scheduling drift:', page.id, err);
          });
        }
      });
    }, CANVAS_PAGE_REINDEX_DEBOUNCE_MS);

    pendingPageReindexes.set(page.id, timer);
  };

  context.subscriptions.push({
    dispose() {
      for (const timer of pendingPageReindexes.values()) {
        clearTimeout(timer);
      }
      pendingPageReindexes.clear();
      queuedPagePayloads.clear();
      runningPagePayloads.clear();
    },
  });

  // 1. The workspace-DB schema is CORE's now (Phase D step 3): the workbench
  //    applies src/services/db-migrations when it opens the database, before
  //    any tool activates. Canvas just uses the tables.

  // 1a. Canvas's own settings schemas (Phase D step 4). These lived in chat's
  //     activate "to avoid a chat→canvas import cycle" — with the registry
  //     constructed by CORE, canvas registers its own keys like every other
  //     tool. Keys match ai/pageTools.ts CANVAS_AI_PAGE_*_KEY and
  //     canvasDataService.ts VERSION_HISTORY_*. The sentinel guards
  //     reactivation (register throws on duplicates).
  if (api.services.has(ISettingsRegistryService)) {
    const settingsRegistry = api.services.get<import('../../services/settingsRegistryService.js').ISettingsRegistryService>(ISettingsRegistryService);
    if (!settingsRegistry.getSchema('canvas.aiPages.fullWidth')) {
      settingsRegistry.register({
        key: 'canvas.aiPages.fullWidth',
        type: 'boolean',
        default: true,
        scope: 'user',
        description: 'New pages the AI creates use the full canvas width.',
        category: 'Canvas',
      });
      settingsRegistry.register({
        key: 'canvas.aiPages.smallText',
        type: 'boolean',
        default: true,
        scope: 'user',
        description: 'New pages the AI creates use the smaller text size.',
        category: 'Canvas',
      });
      settingsRegistry.register({
        key: 'canvas.versionHistory.maxPerPage',
        type: 'number',
        default: 50,
        min: 1,
        scope: 'user',
        description: 'How many version-history checkpoints to keep per canvas page (older ones are pruned).',
        category: 'Canvas',
      });
      settingsRegistry.register({
        key: 'canvas.versionHistory.intervalMinutes',
        type: 'number',
        default: 5,
        min: 1,
        scope: 'user',
        description: 'How often (minutes) to checkpoint a changed canvas page for version history. Applies after restart.',
        category: 'Canvas',
      });
    }
  }

  // 2. Create CanvasDataService
  _dataService = new CanvasDataService();
  // A window reload (View > Reload, Ctrl+R) unloads the renderer without
  // waiting for the async shutdown: send every pending save while the page
  // can still send (C16).
  {
    const onUnload = () => { _dataService?.flushPendingSavesForUnload(); };
    window.addEventListener('beforeunload', onUnload);
    context.subscriptions.push({ dispose: () => window.removeEventListener('beforeunload', onUnload) });
  }
  context.subscriptions.push(_dataService);

  // Route SQL through the IDatabaseService tool bridge so canvas writes
  // land on the unified data stream (STANDARDIZATION.md P2).
  if (api.services.has(IDatabaseService)) {
    _dataService.attachDatabase(
      api.services.get<import('../../services/serviceTypes.js').IDatabaseService>(IDatabaseService).asBridge(),
    );
  }

  // 2z. Database engine (Notion-style databases over migrations 006/007).
  // Created before the AI tools registration so the database tools get a live
  // service reference.
  _databaseService = new DatabaseDataService(_dataService);
  context.subscriptions.push(_databaseService, openDatabaseDoor(_databaseService, _dataService, openPageInEditor, (toolId) => api.tools?.getById(toolId)?.name)); // api.canvas.databases: the door other tools have to databases, open while the canvas runs
  if (api.services.has(IDatabaseService)) {
    _databaseService.attachDatabase(api.services.get<import('../../services/serviceTypes.js').IDatabaseService>(IDatabaseService).asBridge());
  }
  void _databaseService.ensureIdsLoaded();

  // Single-home invariant: collapse any multi-membership left by earlier
  // versions (values merge into the surviving home). Idempotent + cheap
  // (no-op unless some page has >1 membership), so it runs every activation.
  void _databaseService.reconcileSingleHome().then((n) => {
    if (n > 0) console.log(`[Canvas] Single-home reconciliation: merged ${n} multi-membership page(s).`);
  }).catch((err) => console.warn('[Canvas] Single-home reconciliation failed:', err));

  // 2a. What other tools and Quick Open see of the pages (no bodies).
  registerCanvasPageSources(api, context.subscriptions, _dataService, openPageInEditor, api.services.has(IRecentsService) ? api.services.get<IRecentsServiceShape>(IRecentsService) : undefined); registerScanPages(api, context, _dataService, () => _editorProvider, openPageInEditor); // Open As Page: a document the reader read, as a page beside it
  // Publish the FULL data service too, so the dashboard's notes widget can host
  // a real canvas page (create/get/save + live reload) via the shared editor view.
  api.services.registerInstance(ICanvasDataService, _dataService);

  // 2a1. M86 — canvas contributes the page-embed dashboard widget (the canvas
  // owns page data, so it owns the widget). Activation-order independent.
  if ((api as unknown as { dashboard?: { registerWidgetType(reg: unknown): IDisposable } }).dashboard) {
    context.subscriptions.push(
      (api as unknown as { dashboard: { registerWidgetType(reg: unknown): IDisposable } }).dashboard
        .registerWidgetType(buildPageEmbedWidget(() => _dataService)),
    );
  }

  // 2a2. M84 — register canvas's AI tools. Canvas owns the page/block tools it
  // exposes to the chat agent (they were previously created inside the chat
  // module). The tools service is a core boot service, so it is always present.
  if (api.services.has(ILanguageModelToolsService)) {
    const toolsService = api.services.get<import('../../services/chatTypes.js').ILanguageModelToolsService>(ILanguageModelToolsService);
    const db = api.services.has(IDatabaseService)
      ? api.services.get<import('../../services/serviceTypes.js').IDatabaseService>(IDatabaseService)
      : undefined;
    if (db && api.services.has(ICompanionService)) context.subscriptions.push(registerRowAddedCheck(api.services.get(ICompanionService), db, _dataService ?? undefined)); // how the app tells a row was added; and pages are saved before a call's changes are counted
    const editorService = api.services.has(IEditorService)
      ? api.services.get<import('../../services/serviceTypes.js').IEditorService>(IEditorService)
      : undefined;
    const pageMutationNotifier = async (pageId: string, kind: 'created' | 'updated' | 'deleted'): Promise<void> => {
      // This notifier is the SOLE path by which AI page tools announce their
      // mutations — mark the page so downstream signal consumers (habit
      // detection, the capability meter's HUMAN denominator) don't count the
      // agent's own work as the user's. Timed removal covers deferred events.
      _aiMutatedPageIds.add(pageId);
      setTimeout(() => _aiMutatedPageIds.delete(pageId), 5_000);
      // The AI's writes went through the data service (pageWriter below): the
      // pending auto-save was written first, and one queued during the write
      // is recognised as stale there. Cancelling it here used to drop what the
      // user typed in the last half second.
      if (kind === 'updated') _editorProvider?.markAiEdit(pageId);
      // Deterministic ordering: AWAIT the mutation notification (which drives
      // the open editor's surgical reload) before any focus side-effect. The
      // old fire-and-forget raced openPageInEditor on the same tick — the
      // open-editor path could re-read + focus mid-reload and the update never
      // visibly landed.
      try { await _dataService?.notifyExternalPageMutation(pageId, kind); }
      catch (err) { console.warn('[Canvas] notifyExternalPageMutation failed for', pageId, err); }
      // Surface what the AI did: open the page — but DON'T re-open/steal focus
      // when it's already open; the surgical reload above has updated it live.
      if (kind !== 'deleted' && !_editorProvider?.isPageOpen(pageId)) {
        void openPageInEditor(pageId);
      }
    };

    // The one way the AI tools write pages: through the data service's write
    // queue, after the page's pending editor save.
    const pageWriter = dataServicePageWriter(_dataService);
    const canvasToolDisposables = registerCanvasAITools({
      toolsService,
      db,
      pageWriter,
      getCurrentPageId: () => canvasPageIdFromEditorId(editorService?.activeEditor?.id),
      workspaceRoot: ((u) => (u ? URI.parse(u).fsPath : undefined))(api.workspace.workspaceFolders?.[0]?.uri), // a path: the cover tool joins file names onto it
      templateApi: api,
      pageMutationNotifier,
      // Capture a revert point BEFORE a destructive AI edit lands (canvas_edit_page
      // replace), so wiping a page is always recoverable from version history.
      pageCheckpoint: (pageId) => _dataService?.checkpointPageNow(pageId, 'ai'),
      // canvas_relate_pages — nest related pages (by title) under a hub page via
      // the integrity-preserving movePageWithBlocks. Makes the agent's most common
      // useful review intent ("link these related pages") an actual, reversible op.
      relatePages: async (hubTitle, relatedTitles) => {
        const ds = _dataService;
        if (!ds) return { linked: [], missing: [...relatedTitles] };
        const flat: { id: string; title: string }[] = [];
        const walk = (nodes: readonly IPageSummaryTreeNode[]) => {
          for (const n of nodes) {
            flat.push({ id: n.id, title: n.title });
            if (n.children?.length) walk(n.children);
          }
        };
        try { walk(await ds.getPageSummaryTree()); } catch { return { linked: [], missing: [...relatedTitles] }; }
        const norm = (s: string) => s.trim().toLowerCase();
        const find = (t: string) => flat.find((p) => norm(p.title) === norm(t));
        const hub = find(hubTitle);
        if (!hub) return { linked: [], missing: [...relatedTitles] };
        const linked: string[] = [];
        const missing: string[] = [];
        for (const rt of relatedTitles) {
          const r = find(rt);
          if (!r) { missing.push(rt); continue; }
          if (r.id === hub.id) continue; // never nest the hub under itself
          try { await ds.movePageWithBlocks({ pageId: r.id, newParentId: hub.id }); linked.push(r.title); }
          catch { missing.push(rt); }
        }
        return { hub: hub.title, linked, missing };
      },
      // Database AI tools (create / add row / query).
      databaseService: _databaseService ?? undefined,
      // canvas_create_page parentId support — atomic sub-page creation (page
      // row + the parent's sub-page card in one transaction).
      createChildPage: async (parentId, title) => {
        if (!_dataService) throw new Error('Canvas data service unavailable.');
        const page = await _dataService.createChildPageWithBlock({ parentId, title });
        return page.id;
      },
      // canvas_move_page — re-parent an existing page via the atomic
      // movePageWithBlocks (keeps the parent's sub-page card in sync).
      movePage: async (pageId, newParentId, afterSiblingId) => {
        if (!_dataService) throw new Error('Canvas data service unavailable.');
        await _dataService.movePageWithBlocks({ pageId, newParentId, afterSiblingId });
      },
      // Layout defaults for AI-created pages, read live from the settings
      // registry (both default ON; the user can toggle them in Settings →
      // Canvas). Falls back to ON when the registry isn't wired yet.
      getNewPageDefaults: () => {
        const read = (key: string): boolean => {
          try {
            const reg = getGlobalSettingsRegistry();
            if (reg?.getSchema(key)) return reg.getValue<boolean>(key) !== false;
          } catch { /* registry not ready — use the default */ }
          return true;
        };
        return {
          fullWidth: read(CANVAS_AI_PAGE_FULL_WIDTH_KEY),
          smallText: read(CANVAS_AI_PAGE_SMALL_TEXT_KEY),
        };
      },
      // canvas_create_page writes its (already-known) body into a freshly-opened
      // empty page via the SAME path as every edit: write the content, then fire
      // a content reload — the pane animates it in block-by-block. Returns true
      // once written + reloaded; false (page never opened) → caller writes direct.
      streamPageBody: async (pageId: string, markdown: string, waitMs = 2500): Promise<boolean> => {
        // The pane's initial load + reload listener are live by the time it
        // reports open (init awaits _loadContent before registering the menu
        // handler), so isPageOpen is a safe "ready to animate a reload" signal.
        const deadline = Date.now() + waitMs;
        while (!_editorProvider?.isPageOpen(pageId) && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 40));
        }
        if (!_editorProvider?.isPageOpen(pageId) || !_dataService) return false;
        try {
          const doc = markdownToTiptapJson(markdown);
          const encoded = encodeCanvasContentFromDoc(doc as Parameters<typeof encodeCanvasContentFromDoc>[0]);
          await _dataService.updatePage(pageId, { content: encoded.storedContent, contentSchemaVersion: encoded.schemaVersion });
          _dataService.fireContentReload(pageId); // → pane reload → _animateExternalDoc types it in
          return true;
        } catch (err) {
          console.warn('[Canvas] streamPageBody failed for', pageId, err);
          return false;
        }
      },
    });
    // Edit mode's Accept: apply an accepted page proposal through the same
    // path canvas_edit_page takes (checkpoint first, then the write, then the
    // live reload), so an accepted edit lands and can be undone from history.
    const applyEditTool = createEditPageTool(db, pageMutationNotifier, (pageId) => _dataService?.checkpointPageNow(pageId, 'ai'), pageWriter);
    context.subscriptions.push(api.commands.registerCommand('canvas.applyEditProposal', async (...args: unknown[]) => {
      const pageId = String(args[0] ?? '');
      const markdown = String(args[1] ?? '');
      if (!pageId || !markdown.trim()) return false;
      const res = await applyEditTool.handler({ pageId, markdown, mode: 'replace' }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() { /* none */ } }) } as never);
      return !res.isError;
    }));
    for (const d of canvasToolDisposables) context.subscriptions.push(d);
  }

  const dataServiceRef = _dataService;

  // 2b. The LEGACY per-page property system (PropertyDataService + property
  //     bar + page_properties/property_definitions tables) is RETIRED:
  //     properties live in DATABASES (Notion model). The legacy tables stay
  //     on disk untouched as an archive (the migration that moved them is
  //     retired). created/modified come from pages.created_at/updated_at.
  context.subscriptions.push(
    dataServiceRef.onDidChangePage((event) => {
      if (event.kind !== PageChangeKind.Created) return;
      // Feed canvas activity into the agent's perception, so autonomy can actually
      // SEE you create pages (the core surface) instead of being blind to it.
      // Routed via the autonomy-signal command (the API the news widget uses too).
      // actor distinguishes the user's creations from the AI's own (pageTools →
      // pageMutationNotifier marks the id) — consumers that measure the HUMAN
      // (habits, capability meter) must not learn from agent-created pages.
      const pageTitle = event.page?.title?.trim() || 'Untitled';
      void api.commands?.executeCommand?.('parallx.autonomy.signal', {
        source: 'canvas', title: `created page "${pageTitle}"`, severity: 'info',
        actor: _aiMutatedPageIds.has(event.pageId) ? 'agent' : 'user',
      }).catch(() => { /* perception is best-effort; never block page creation */ });
    }),
    registerPageEditSignals((fn) => dataServiceRef.onDidSavePage(fn), (p) => { void api.commands?.executeCommand?.('parallx.autonomy.signal', p)?.catch?.(() => undefined); }), registerPageRecents(dataServiceRef.onDidChangePage, api.services.has(IRecentsService) ? api.services.get<IRecentsServiceShape>(IRecentsService) : undefined), // edits wake the heartbeat too (pageEditSignals.ts); renames and Trash reach Start's list (pageRecents.ts)
  );

  // Canvas typing → the activity journal. onDidSavePage fires ONLY from the
  // editor's save pipeline (debounce/flush/retry) — AI page tools go through
  // updatePage/notifyExternalPageMutation and never reach it — so these are
  // the user's own keystrokes, already debounced into save-sized bites. The
  // journal's 90s coalescing folds a typing session into one "×N" line. ref
  // carries the page id so a reader (human or model) can tell two same-titled
  // pages apart and act on the exact one.
  if (api.services.has(IActivityJournalService)) {
    const journal = api.services.get<import('../../services/activityJournalService.js').IActivityJournalService>(IActivityJournalService);
    context.subscriptions.push(
      dataServiceRef.onDidSavePage(({ pageId, page }) => {
        const title = page?.title?.trim() || 'Untitled';
        const chars = typeof page?.content === 'string' ? page.content.length : 0;
        journal.note({
          actor: 'user', source: 'canvas', verb: 'edited',
          object: `page "${title}"`,
          detail: chars > 0 ? `~${chars} chars` : undefined,
          ref: `page:${pageId}`,
        });
      }),
    );
  }

  // 2a. parentId is the source of truth for hierarchy — no content reconciliation needed.

  // 3. Register sidebar view provider for page tree (Cap 4)
  _sidebar = new CanvasSidebar(
    _dataService,
    api,
    (id) => _databaseService?.isDatabase(id) ?? false,
  );
  context.subscriptions.push(
    api.views.registerViewProvider('view.canvas', {
      createView(container: HTMLElement): IDisposable {
        return _sidebar!.createView(container);
      },
    }),
  );

  // 3a. Restore expanded state from workspace memento (Task 6.2)
  const savedExpandedIds = context.workspaceState.get<string[]>('canvas.expandedPages', []);
  if (savedExpandedIds.length > 0) {
    _sidebar.setExpandedIds(savedExpandedIds);
  }

  // 3b. Persist expanded state on change (Task 6.2)
  _sidebar.onExpandStateChanged = (expandedIds) => { context.workspaceState.update('canvas.expandedPages', [...expandedIds]); };

  // 4. Register editor provider for Canvas panes (Cap 5)
  const editorProvider = new CanvasEditorProvider(_dataService, api.window);
  _editorProvider = editorProvider;
  editorProvider.setDatabaseService(_databaseService);
  editorProvider.setOpenEditor((opts) => api.editors.openEditor(opts));
  editorProvider.setExecuteCommand((id, ...args) => Promise.resolve(api.commands.executeCommand(id, ...args)));
  context.subscriptions.push(api.commands.registerCommand('canvas.openAppLink', (uri: unknown) => typeof uri === 'string' && uri.startsWith('parallx://') ? api.links.open(uri) : false)); // a parallx:// link clicked in a page
  context.subscriptions.push(
    api.editors.registerEditorProvider('canvas', {
      createEditorPane: (container: HTMLElement, input?: any): IDisposable => editorProvider.createEditorPane(container, input),
      createRibbon: (container: HTMLElement, input?: any) => editorProvider.createRibbon(container, input), // its ribbon in the bar under the tabs, after Back and Forward
    }),
  );

  // 4a. Database editor — full-page Notion-style database views, and its
  // commands (docs/DATABASES.md): the pane the user is in answers them.
  context.subscriptions.push(
    registerDatabaseCommands((id, handler) => api.commands.registerCommand(id, handler)),
    api.editors.registerEditorProvider('database', {
      createEditorPane(container: HTMLElement, input?: any): IDisposable {
        const pageId = (input?.instanceId as string) ?? (input?.id as string) ?? '';
        return new DatabaseEditorPane(container, pageId, {
          db: _databaseService!,
          openPage: (id) => void openPageInEditor(id), openPageBeside: (id) => void openPageInEditor(id, { side: true }),
          renamePage: async (id, title) => { await _dataService?.updatePage(id, { title }); }, getPage: (id) => _dataService!.getPage(id), updatePage: async (id, patch) => { await _dataService?.updatePage(id, patch); }, createPage: async (parent, title) => (await _dataService!.createPage(parent, title)).id, onDidChangePage: (l) => _dataService!.onDidChangePage((e) => l(e.pageId)),
          confirm: (o) => api.window.showConfirmModal(o),
        });
      },
    }),
  );

  // 4b. Inline AI from the chat tool (M10 Phase 7 — Task 7.3). The provider
  //     is asked for at each request, not once here: chat and canvas start in
  //     either order, and a provider asked for before chat registered it left
  //     the selection's AI button dead for the whole session.
  const resolveInlineAI = () => api.commands.executeCommand<{
    sendChatRequest: SendChatRequestFn;
    retrieveContext?: (query: string) => Promise<string | undefined>;
  }>('chat.getInlineAIProvider').catch(() => undefined);
  editorProvider.setInlineAIProvider(
    (messages, options, signal) => (async function* () {
      const provider = await resolveInlineAI();
      if (!provider?.sendChatRequest) throw new Error('The AI is not ready yet. Open the Chat panel and pick a model.');
      yield* provider.sendChatRequest(messages, options, signal);
    })(),
    async (query) => (await resolveInlineAI())?.retrieveContext?.(query),
  );

  // 5. Register command handlers
  _registerCommands(api, context);

  // 5z. Capture-to-canvas. Other surfaces (e.g. the PDF viewer's selection
  //     actions) send a passage of text or a cropped image; we append it to a
  //     chosen/new page. Two entry points share one implementation:
  //       • window event `parallx:capture-to-canvas` — fire-and-forget, and
  //       • command `canvas.captureSelection` — awaitable, returns the target
  //         page so the caller can record a bidirectional link.
  const onCaptureToCanvas = (ev: Event): void => {
    const detail = (ev as CustomEvent).detail as CaptureDetail | undefined;
    if (!detail?.text && !detail?.imageDataUrl) return;
    void captureNoteToCanvas(api, detail);
  };
  window.addEventListener('parallx:capture-to-canvas', onCaptureToCanvas);
  context.subscriptions.push({
    dispose: () => window.removeEventListener('parallx:capture-to-canvas', onCaptureToCanvas),
  });
  context.subscriptions.push(
    api.commands.registerCommand('canvas.captureSelection', (...args: unknown[]) =>
      captureNoteToCanvas(api, (args[0] ?? {}) as CaptureDetail),
    ),
  );
  // A fresh page holding one block, opened: a concept map from its outline, or (newPageWithBlock:
  // typeId, config, title?, { fill }? to fill the pane) a block a running tool contributed through api.canvas.registerBlock.
  const newPageWith = async (title: string, node: { type: string; attrs: Record<string, unknown> }): Promise<string | null> => {
    if (!_dataService) return null;
    try {
      const page = await _dataService.createPage(null, title);
      await _dataService.flushContentSave(page.id, { type: 'doc', content: [node] });
      await openPageInEditor(page.id);
      return page.id;
    } catch (err) { console.error('[Canvas] Saving to a new page failed:', err); return null; }
  };
  context.subscriptions.push(api.commands.registerCommand('canvas.saveConceptMap', async (...args: unknown[]) => {
    const src = typeof args[0] === 'string' ? args[0].trim() : '';
    if (!src) return null;
    const { parseMindMap, coerceMindMapDirection } = await import('../../ui/conceptMap.js');
    return newPageWith(parseMindMap(src)[0]?.label || 'Concept Map', { type: 'conceptMap', attrs: { src, dir: coerceMindMapDirection(args[1]) } });
  }));
  context.subscriptions.push(api.commands.registerCommand('canvas.newPageWithBlock', async (...args: unknown[]) => {
    const c = getContributedBlock(String(args[0] ?? ''));
    if (!c) return null;
    const node = toolBlockContent(c);
    const config = args[1] && typeof args[1] === 'object' ? args[1] as Record<string, unknown> : {};
    return newPageWith(String(args[2] ?? '') || c.registration.label, { ...node, attrs: { ...node.attrs, ...((args[3] as { fill?: unknown } | undefined)?.fill === true ? { fill: true } : {}), config: { ...(node.attrs.config as object), ...config } } });
  }));
  context.subscriptions.push(
    api.commands.registerCommand('canvas.openPage', async (...args: unknown[]) => {
      const pageId = typeof args[0] === 'string' ? args[0] : '';
      if (!pageId) return false;
      await openPageInEditor(pageId);
      return true;
    }),
  );

  // The embedded-note seam (PHASE_D_BRIEF.md): canvas offers embedding
  // through this getter command (the getWorkbenchWidgetHost pattern), so a
  // widget that shows a note holds only structural types and never loads
  // canvas code; the editor module loads lazily, on the first embed.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.getEmbeddedNoteHost', () => {
      const data = _dataService;
      if (!data) return undefined;
      return {
        getPage: (id: string) => data.getPage(id),
        createPage: (parentId: string | null, title: string) => data.createPage(parentId, title),
        mount: async (host: HTMLElement, pageId: string) => {
          const { CanvasEditorView } = await import('./canvasEditorView.js');
          const view = new CanvasEditorView(host, pageId, data, {});
          await view.init();
          return {
            setContent: (content: unknown): void => {
              try { view.editor?.commands.setContent(content as never); } catch { /* non-fatal */ }
            },
            dispose: (): void => view.dispose(),
          };
        },
      };
    }),
  );

  // 5a. When a page-linked block (pageBlock, databaseInline) is deleted from
  //     editor content, run the normal page deletion process (same as sidebar).
  setOnLinkedPageBlockDeleted((pageId) => {
    if (!_dataService) return;
    // The block was removed from the parent's editor content; the child
    // page must be archived to keep the two layers consistent. If the
    // archive fails (DB error, fk conflict, etc.) we surface a visible
    // error instead of swallowing it — silent failure here is what
    // produced "subpage still in sidebar but no parent block" reports.
    _dataService.archivePage(pageId).catch(err => {
      console.error(`[Canvas] Failed to archive child page ${pageId} after block deletion:`, err);
      const msg = err instanceof Error ? err.message : String(err);
      void api.window.showErrorMessage(
        `Failed to archive removed subpage (${msg}). The subpage may now be visible in the sidebar without a parent reference. Please refresh or restore manually.`,
      );
    });
  });

  // 5b. M77 Phase 2 + Phase 11.5 — surface auto-save failures. Without
  // this listener the SaveStateKind.Failed event fired by the data service
  // went nowhere; users lost work silently if the DB write failed (full
  // disk, schema drift, etc.). Throttle to one notification per page per
  // second so a stuck save loop doesn't spam notifications.
  //
  // Phase 11.5 — replace the raw error message with a user-friendly
  // translation and an actionable Reload button for the common "Revision
  // conflict" case (someone else / another writer modified the page
  // while we were typing). Other failures get a generic message plus
  // the raw error in parens for debugability.
  {
    const lastNotifiedAt = new Map<string, number>();
    context.subscriptions.push(
      _dataService.onDidChangeSaveState((e) => {
        if (e.kind !== 'Failed') return;
        const now = Date.now();
        const last = lastNotifiedAt.get(e.pageId) ?? 0;
        if (now - last < 1000) return;
        lastNotifiedAt.set(e.pageId, now);

        const isConflict = !!e.error && /revision conflict/i.test(e.error);
        if (isConflict) {
          void api.window.showWarningMessage(
            'This page was changed elsewhere. Reload to see the latest version (your unsaved local edits will be replaced).',
            { title: 'Reload page' },
            { title: 'Ignore' },
          ).then((choice) => {
            if (choice?.title === 'Reload page') {
              _dataService?.fireContentReload(e.pageId);
            }
          });
        } else {
          const detail = e.error ? ` (${e.error})` : '';
          void api.window.showErrorMessage(
            `Couldn't save this page${detail}. Check your disk space and try editing again.`,
          );
        }
      }),
    );
  }

  // 5c. Auto-close editor tabs when their page is deleted or archived.
  // Canvas opens page editors with `instanceId: pageId`, and EditorsBridge
  // NAMESPACES that into the descriptor id ("<toolId>:canvas:<pageId>") so
  // ids can never collide across tools. Match by exact suffix (":<pageId>"),
  // with the bare-id equality kept for tabs restored from pre-namespacing
  // layouts, scoped to canvas/database tool editors either way.
  context.subscriptions.push(
    _dataService.onDidChangePage(async (e) => {
      if (e.kind !== PageChangeKind.Deleted) return;
      const editors = api.editors.openEditors;
      for (const ed of editors) {
        if (ed.id !== e.pageId && !ed.id.endsWith(`:${e.pageId}`)) continue;
        if (
          ed.description === 'Tool editor: canvas'
          || ed.description === 'Tool editor: database'
        ) {
          await api.editors.closeEditor(ed.id);
        }
      }
    }),
  );

  // 5d. M66 — register the canvas link contract. Makes
  // `parallx://canvas/page/<pageId>` clickable from anywhere in the app
  // (chat markdown, canvas link chips, future link_create AI tool).
  context.subscriptions.push(
    api.links.register({
      segment: 'canvas',
      displayName: 'Canvas',
      kinds: {
        page: {
          uriTemplate: 'parallx://canvas/page/<pageId>',
          description: 'Open a canvas page by id. Optional ?block=<blockId> param to scroll to a specific block.',
          examples: ['parallx://canvas/page/01HZX7...'],
          async open(parsed) {
            const pageId = parsed.pathSegments[1];
            if (!pageId) return false;
            // Verify the page exists before opening so missing targets
            // return false (renderers can show a "(missing)" state).
            try {
              const page = await _dataService?.getPage(pageId);
              if (!page) return false;
            } catch {
              return false;
            }
            await openPageInEditor(pageId);
            // M66 Iter B — Optional `?block=<blockId>` deep-link anchor.
            // The editor pane is already initialized after openPageInEditor
            // resolves, but the DOM may still be laying out — yield once
            // before dispatching so the wrapper has its blocks mounted.
            const blockId = parsed.params['block'];
            if (blockId) {
              window.setTimeout(() => {
                window.dispatchEvent(new CustomEvent('parallx:canvas-reveal-block', {
                  detail: { pageId, blockId },
                }));
              }, 50);
            }
            return true;
          },
          async resolveMetadata(parsed) {
            const pageId = parsed.pathSegments[1];
            if (!pageId || !_dataService) return null;
            try {
              const page = await _dataService.getPage(pageId);
              if (!page) return null;
              // LinkMetadata.icon carries a registry icon id (never emoji).
              return { title: page.title || 'Untitled', icon: page.icon ?? 'file-text' };
            } catch {
              return null;
            }
          },
        },
      },
    }),
  );

  // 5c. Keep the knowledge index in sync with page lifecycle changes.
  context.subscriptions.push(
    _dataService.onDidSavePage((event) => {
      // onDidSavePage now carries the saved page object,
      // so we skip the redundant getPage IPC that previously fired on
      // every autosave. The reindex scheduler reads only id/title/
      // content from the page, which the carried IPage already provides.
      schedulePageReindexForPayload(event.page);
    }),
  );

  context.subscriptions.push(
    _dataService.onDidChangePage((event) => {
      if (!doesPageChangeAffectIndexMetadata(event)) {
        return;
      }

      if (event.kind === PageChangeKind.Deleted) {
        cancelPendingPageReindex(event.pageId);
        queuedPagePayloads.delete(event.pageId);
        runningPagePayloads.delete(event.pageId);
        const vectorStore = getVectorStore();
        if (!vectorStore) {
          return;
        }
        void vectorStore.deleteSource('page_block', event.pageId).catch((err) => {
          console.warn('[Canvas] Failed to remove deleted page from knowledge index:', event.pageId, err);
        });
        return;
      }

      const indexingPipeline = getIndexingPipeline();
      if (!indexingPipeline) {
        return;
      }

      schedulePageReindexForPayload(event.page);
    }),
  );

  // 5d. Re-index when a page's database properties change (tags, dates, etc.)
  context.subscriptions.push(
    _databaseService.onDidChangeCell((event) => {
      // Invalidate dedup keys so the pipeline picks up the property change
      // (buildIndexedPagePayloadKey only hashes title+content, not properties)
      queuedPagePayloads.delete(event.pageId);
      runningPagePayloads.delete(event.pageId);

      void _dataService?.getPage(event.pageId).then((page) => {
        schedulePageReindexForPayload(page ?? undefined);
      }).catch((err) => {
        console.warn('[Canvas] Failed to load page for property re-index:', event.pageId, err);
      });
    }),
  );

  // 6. Open pages come back with the workbench's editor restore, in the
  //    group they were in. The tool's own "reopen the last page" (Task 6.3)
  //    is gone: it opened that page into the ACTIVE group a second time
  //    whenever the workbench had restored it into another one.

  // 7. Listen for workspace folder changes — the workbench opens the database
  //    and applies the core migration chain; canvas only refreshes its sidebar
  //    once that has had a moment to land.
  context.subscriptions.push(
    api.workspace.onDidChangeWorkspaceFolders(async (e) => {
      if (e.added.length > 0) {
        await new Promise(r => setTimeout(r, 500));
        _sidebar?.refresh();
      }
    }),
  );

  if (isDevMode) console.log('[Canvas] Tool activated');
}

export async function deactivate(): Promise<void> {
  // Commit every OPEN canvas page (flush + persist the editor's current content
  // + checkpoint), then flush any other pending saves — so a workspace switch or
  // app close saves open pages the same way closing a single page does.
  try { await _editorProvider?.commitAllOpenPages(); }
  catch (err) { console.warn('[Canvas] commitAllOpenPages on deactivate failed:', err); }
  // Flush any remaining pending auto-saves before teardown
  if (_dataService) {
    await _dataService.flushPendingSaves();
  }

  // Clear module-level state
  _dataService = null;
  _sidebar = null;
  _databaseService = null;
  _api = undefined!;

  if (isDevMode) console.log('[Canvas] Tool deactivated');
}

// ─── Commands ────────────────────────────────────────────────────────────────

function _registerCommands(api: ParallxApi, context: ToolContext): void {
  // canvas.resolveBlockForChat — resolve a single block's CURRENT markdown for a
  // LIVE block-reference chat attachment. Returns null when the page/block is
  // gone (the block may have been deleted/merged since it was referenced).
  context.subscriptions.push(
    api.commands.registerCommand('canvas.resolveBlockForChat', async (...args: unknown[]) => {
      const pageId = String(args[0] ?? '');
      const blockId = String(args[1] ?? '');
      if (!pageId || !blockId || !_dataService) return null;
      const page = await _dataService.getPage(pageId);
      if (!page) return null;
      let doc: { type?: string; content?: unknown[] };
      try { doc = decodeCanvasContent(page.content).doc as { type?: string; content?: unknown[] }; }
      catch { return null; }
      const find = (node: unknown): { type?: string; attrs?: Record<string, unknown>; content?: unknown[] } | null => {
        if (!node || typeof node !== 'object') return null;
        const n = node as { attrs?: Record<string, unknown>; content?: unknown[] };
        if (n.attrs && n.attrs['id'] === blockId) return n;
        if (Array.isArray(n.content)) {
          for (const child of n.content) { const hit = find(child); if (hit) return hit; }
        }
        return null;
      };
      const block = find(doc);
      if (!block) return null;
      let markdown = '';
      try { markdown = tiptapJsonToMarkdown({ type: 'doc', content: [block] }, undefined, { forReading: true }).trim(); } catch { markdown = ''; }
      return { markdown, blockType: block.type, pageTitle: page.title };
    }),
  );
  // canvas.newPage — Create a new page at root level
  context.subscriptions.push(
    api.commands.registerCommand('canvas.newDatabase', async () => {
      if (!_databaseService) return;
      try {
        const db = await _databaseService.createDatabase({ title: 'Untitled' });
        await openPageInEditor(db.id);
      } catch (err) {
        console.error('[Canvas] Failed to create database:', err);
        await api.window.showErrorMessage('Failed to create database.');
      }
    }),
    api.commands.registerCommand('canvas.newPage', async () => {
      if (!_dataService) return;
      try {
        const page = await _dataService.createPage();
        // Open the new page in the editor
        await api.editors.openEditor({
          typeId: 'canvas',
          title: page.title,
          icon: page.icon ?? undefined,
          iconHtml: renderPageIconHtml(page.icon),
          instanceId: page.id,
        });
      } catch (err) {
        console.error('[Canvas] Failed to create page:', err);
        await api.window.showErrorMessage('Failed to create page.');
      }
    }),
  );

  // canvas.showKeyboardShortcuts — Open the keyboard shortcut cheatsheet
  //. Bound from the editor via Mod+/ and from the empty
  // state hint.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.showKeyboardShortcuts', async () => {
      try {
        const mod = await import('./canvasShortcutsOverlay.js');
        await mod.showCanvasShortcutsOverlay();
      } catch (err) {
        console.error('[Canvas] Failed to open shortcuts overlay:', err);
      }
    }),
  );

  // canvas.getPageMarkdown — cross-extension read surface: return a
  // page's content as markdown. Built for the flashcards extension (generate
  // cards from a canvas page) but generic: anything that can execute commands
  // can read a page without touching canvas internals.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.getPageMarkdown', async (...args: unknown[]) => {
      const pageId = typeof args[0] === 'string' ? args[0] : null;
      if (!pageId || !_dataService) return null;
      try {
        const page = await _dataService.getPage(pageId);
        if (!page) return null;
        // Stored content is the versioned envelope {schemaVersion, doc} —
        // decode through the canonical schema helper, never raw JSON.parse
        // (the raw wrapper fails the converter's doc-shape guard and
        // silently yields title-only markdown).
        const { doc } = decodeCanvasContent(page.content);
        return {
          id: page.id,
          title: page.title,
          markdown: tiptapJsonToMarkdown(doc, page.title, { forReading: true }),
        };
      } catch (err) {
        console.warn('[Canvas] getPageMarkdown failed:', err);
        return null;
      }
    }),
  );

  // canvas.listTemplates / canvas.getTemplateMarkdown — the workflow
  // editor's format picker and the mission compiler's exemplar fetch.
  // Same cross-extension read-surface discipline as getPageMarkdown.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.listTemplates', async () => {
      try {
        const { getAllCanvasTemplates } = await import('./canvasTemplates.js');
        const templates = await getAllCanvasTemplates(api as never);
        return templates.map((t) => ({ id: t.id, name: t.name, description: t.description }));
      } catch (err) {
        console.warn('[Canvas] listTemplates failed:', err);
        return [];
      }
    }),
  );
  context.subscriptions.push(
    api.commands.registerCommand('canvas.getTemplateMarkdown', async (...args: unknown[]) => {
      const templateId = typeof args[0] === 'string' ? args[0] : null;
      if (!templateId) return null;
      try {
        const { getAllCanvasTemplates } = await import('./canvasTemplates.js');
        const t = (await getAllCanvasTemplates(api as never)).find((x) => x.id === templateId);
        if (!t) return null;
        return { id: t.id, name: t.name, markdown: tiptapJsonToMarkdown(t.buildDoc(), t.name, { forReading: true }) };
      } catch (err) {
        console.warn('[Canvas] getTemplateMarkdown failed:', err);
        return null;
      }
    }),
  );

  // canvas.exportPdf — open the print-style PDF export dialog for the
  // ACTIVE canvas editor. Ctrl+Alt+P: on Ctrl+P it shadowed Go to File on
  // every canvas page, where finding a page matters most.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.exportPdf', () => {
      const active = api.editors.openEditors.find((e) => e.isActive);
      if (!active || !_editorProvider) return;
      // Handlers are kept by page id; the editor id carries a prefix
      // (`…:canvas:<pageId>`), so looking up the raw id never found one and
      // the shortcut did nothing.
      const handler = _editorProvider.getPdfExportHandler(canvasPageIdFromEditorId(active.id) ?? active.id);
      if (handler) handler();
    }),
  );
  if (api.keybindings) {
    context.subscriptions.push(
      api.keybindings.register('Ctrl+Alt+P', 'canvas.exportPdf', "activeEditor == 'canvas'"),
    );
  }

  // canvas.showTemplatePicker — Open the template picker modal.
  // Creates a new root-level page seeded with the chosen template,
  // a blank page if the user picks the escape hatch, or opens the
  // template manager if the user clicks "Manage templates…". Cancel /
  // Esc / backdrop click → no-op.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.showTemplatePicker', async () => {
      if (!_dataService) return;
      try {
        const mod = await import('./canvasTemplatePicker.js');
        const result = await mod.showCanvasTemplatePicker(api);

        if (result.openedManager) {
          await api.commands.executeCommand('canvas.manageTemplates');
          return;
        }

        // "Start with a blank page" makes a plain page; Cancel makes nothing.
        if (result.blank) {
          await api.commands.executeCommand('canvas.newPage');
          return;
        }
        if (!result.template) return;

        const page = await _dataService.createPage(null, result.template.defaultTitle);
        await _dataService.flushContentSave(page.id, result.template.buildDoc());
        await api.editors.openEditor({
          typeId: 'canvas',
          title: page.title,
          icon: page.icon ?? undefined,
          iconHtml: renderPageIconHtml(page.icon),
          instanceId: page.id,
        });
      } catch (err) {
        console.error('[Canvas] Failed to open template picker:', err);
        await api.window.showErrorMessage('Failed to open the template picker.');
      }
    }),
  );

  // canvas.saveAsTemplate — Snapshot an existing page as a user template.
  // Prompts for a template name + icon, writes the result to
  // `.parallx/canvas-templates/<id>.json`. The source page is unchanged.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.saveAsTemplate', async (...args: unknown[]) => {
      if (!_dataService) return;
      const pageId = args[0] as string | undefined;
      if (!pageId) {
        await api.window.showWarningMessage('No page selected to save as a template.');
        return;
      }
      try {
        const page = await _dataService.getPage(pageId);
        if (!page) {
          await api.window.showErrorMessage('That page no longer exists.');
          return;
        }
        const name = await api.window.showInputBox({
          prompt: 'Template name',
          value: page.title,
          placeholder: 'Daily standup, Bug report, etc.',
        });
        if (!name) return;
        // The page's body as a doc (stored content is the versioned
        // envelope; saving the envelope made every template empty).
        const mod = await import('./canvasTemplates.js');
        const doc = mod.templateDocFromPage(page.content);
        if (!doc) {
          await api.window.showWarningMessage('This page has no content to make a template from.');
          return;
        }
        const saved = await mod.saveUserCanvasTemplate(api, {
          name,
          description: `Created from "${page.title}"`,
          icon: page.icon || 'file-text',
          defaultTitle: page.title,
          doc,
        });
        await api.window.showInformationMessage(`Saved as template "${name}".`);
        void saved; // path is logged for debug; nothing needs it here
      } catch (err) {
        console.error('[Canvas] Failed to save page as template:', err);
        await api.window.showErrorMessage(
          `Failed to save template: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }),
  );

  // canvas.manageTemplates — List user templates with delete affordance.
  // Quick-pick implementation keeps the surface lightweight; rename /
  // edit-doc happens by hand-editing the JSON for now, which is fine
  // because the file lives in workspace and survives version control.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.manageTemplates', async () => {
      if (!_dataService) return;
      try {
        const mod = await import('./canvasTemplates.js');
        const templates = await mod.loadUserCanvasTemplates(api);
        if (templates.length === 0) {
          const choice = await api.window.showInformationMessage(
            'You have no custom templates yet. Right-click a page and choose "Save as template" to create one.',
            { title: 'OK' },
          );
          void choice;
          return;
        }
        const items = templates.map((t) => ({
          label: t.name,
          description: t.description || '',
          detail: t.filePath ?? '',
        }));
        const picked = await api.window.showQuickPick(items, {
          placeholder: 'Pick a template to delete (Esc to cancel)',
        });
        if (!picked) return;
        const target = templates.find((t) => t.name === picked.label);
        if (!target || !target.filePath) return;
        const confirm = await api.window.showWarningMessage(
          `Delete the "${target.name}" template? This cannot be undone.`,
          { title: 'Delete' },
          { title: 'Cancel' },
        );
        if (confirm?.title !== 'Delete') return;
        await mod.deleteUserCanvasTemplate(api, target.filePath);
        await api.window.showInformationMessage(`Deleted template "${target.name}".`);
      } catch (err) {
        console.error('[Canvas] Manage templates failed:', err);
        await api.window.showErrorMessage(
          `Failed to manage templates: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }),
  );

  context.subscriptions.push(...registerTrashCommands(api, () => _dataService ?? undefined), ...registerDatabaseCsvCommands(api, () => _databaseService)); // Trash; a database's CSV import and export
  // canvas.deletePage — Delete the selected page (requires pageId argument)
  context.subscriptions.push(
    api.commands.registerCommand('canvas.deletePage', async (...args: unknown[]) => {
      if (!_dataService) return;
      const pageId = args[0] as string | undefined;
      if (!pageId) {
        console.warn('[Canvas] canvas.deletePage called without pageId');
        return;
      }

      const page = await _dataService.getPage(pageId);
      if (!page) return;

      // "Delete" means Move to Trash everywhere (sidebar, page menu, this
      // command), after the same question; deleting for good is the Trash's.
      const confirmation = await api.window.showWarningMessage(
        `Move "${page.title || 'Untitled'}" to the Trash?`,
        { title: 'Move to Trash' },
        { title: 'Cancel' },
      );
      if (confirmation?.title !== 'Move to Trash') return;

      try {
        await _dataService.archivePage(pageId); const ds = _dataService; showUndoToast({ message: `"${page.title || 'Untitled'}" moved to Trash`, undo: async () => { await ds.restorePage(pageId); } });
      } catch (err) {
        console.error('[Canvas] Failed to move page to Trash:', err);
        await api.window.showErrorMessage('Could not move the page to the Trash.');
      }
    }),
  );

  // canvas.renamePage — Rename a page (requires pageId argument)
  context.subscriptions.push(
    api.commands.registerCommand('canvas.renamePage', async (...args: unknown[]) => {
      if (!_dataService) return;
      const pageId = args[0] as string | undefined;
      if (!pageId) return;

      const page = await _dataService.getPage(pageId);
      if (!page) return;

      const newTitle = await api.window.showInputBox({
        prompt: 'Enter new page title',
        value: page.title,
      });
      if (newTitle === undefined || newTitle === page.title) return;

      try {
        await _dataService.updatePage(pageId, { title: newTitle || 'Untitled' });
      } catch (err) {
        console.error('[Canvas] Failed to rename page:', err);
        await api.window.showErrorMessage('Failed to rename page.');
      }
    }),
  );

  // canvas.duplicatePage — Duplicate a page (requires pageId argument).
  // Delegates to the data service's deep-recursive duplicate so the new
  // page (a) gets a pageBlock on its parent and (b) recursively copies
  // descendants with pageBlock pageIds remapped. The earlier shallow
  // path called `createPage` directly and left both contracts broken:
  // the duplicate was orphaned visually (no parent block) and any
  // embedded pageBlocks still referenced the original's children.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.duplicatePage', async (...args: unknown[]) => {
      if (!_dataService) return;
      const pageId = args[0] as string | undefined;
      if (!pageId) return;

      try {
        const copy = await _dataService.duplicatePage(pageId);
        await api.editors.openEditor({
          typeId: 'canvas',
          title: copy.title,
          icon: copy.icon ?? undefined,
          iconHtml: renderPageIconHtml(copy.icon),
          instanceId: copy.id,
        });
      } catch (err) {
        console.error('[Canvas] Failed to duplicate page:', err);
        await api.window.showErrorMessage('Failed to duplicate page.');
      }
    }),
  );

  context.subscriptions.push(...registerPageBundleCommands(api, () => _dataService, () => { const u = api.workspace.workspaceFolders?.[0]?.uri; return u ? URI.parse(u).fsPath : undefined; }), api.commands.registerCommand('canvas.storePicturesAsFiles', async () => { if (!_dataService) return; if (!api.workspace.workspaceFolders?.length) { await api.window.showErrorMessage('Pictures are stored in the workspace folder, and none is open.'); return; } const ds = _dataService; const r = await storePicturesAsFiles({ getPageTree: () => ds.getPageTree(), getArchivedPages: () => ds.getArchivedPages(), getPage: (id) => ds.getPage(id), rewritePageContent: (id, b, o) => ds.rewritePageContent(id, b, o), updatePage: (id, u) => ds.updatePage(id, u), notifyExternalPageMutation: (id, k) => ds.notifyExternalPageMutation(id, k), decode: (c) => decodeCanvasContent(c).doc }); await api.window.showInformationMessage(r.pictures ? `Moved ${r.pictures} ${r.pictures === 1 ? 'picture' : 'pictures'} from ${r.pages} ${r.pages === 1 ? 'page' : 'pages'} into .parallx/media.` : 'No page holds a picture inside it.'); })); // Export With Sub-Pages, Export All Pages; old pictures out of the pages (imageMigration.ts)
  // canvas.movePageTo — Move To…: pick a new parent (or the top level) for a
  // page. Used by the page ⋯ menu and the sidebar's page menu.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.movePageTo', async (...args: unknown[]) => {
      const pageId = args[0] as string | undefined;
      if (!_dataService || !pageId) return;
      try {
        const [page, tree] = await Promise.all([_dataService.getPage(pageId), _dataService.getPageSummaryTree()]);
        if (!page) return;
        const targets = pageMoveTargets(tree, pageId, (id) => _databaseService?.isDatabase(id) ?? false);
        const items = [
          { label: 'Top Level', description: page.parentId === null ? 'Current' : 'No parent page', _id: null as string | null },
          ...targets.map((t) => ({
            label: `${'\u2003'.repeat(t.depth)}${t.title}`,
            description: t.id === page.parentId ? 'Current' : undefined,
            _id: t.id as string | null,
          })),
        ];
        const picked = await api.window.showQuickPick(items, { placeholder: `Move "${page.title || 'Untitled'}" to…` }) as (typeof items)[number] | undefined;
        if (!picked || picked._id === page.parentId) return;
        await _dataService.movePage(pageId, picked._id);
        const where = picked._id ? `"${targets.find((t) => t.id === picked._id)?.title ?? 'page'}"` : 'the top level';
        await api.window.showInformationMessage(`Moved to ${where}.`);
      } catch (err) {
        console.error('[Canvas] Move failed:', err);
        await api.window.showErrorMessage(`Could not move the page. ${err instanceof Error ? err.message : String(err)}`);
      }
    }),
  );

  // canvas.pickPageLink — open a quick pick of all pages and return a
  // `parallx://canvas/page/<id>` link for the chosen one. Used by other
  // surfaces (the Planner notes field) to attach a canvas page without
  // coupling them to the canvas schema. Returns null if cancelled/empty.
  context.subscriptions.push(
    api.commands.registerCommand('canvas.pickPageLink', async (): Promise<{ uri: string; title: string; icon: string | null } | null> => {
      if (!_dataService) return null;
      let tree: IPageSummaryTreeNode[];
      try {
        tree = await _dataService.getPageSummaryTree();
      } catch (err) {
        console.error('[Canvas] pickPageLink: getPageTree failed:', err);
        return null;
      }

      // Flatten the tree depth-first, indenting nested pages so the
      // hierarchy reads naturally in the flat quick-pick list.
      const flat: { page: IPageSummary; depth: number }[] = [];
      const walk = (nodes: readonly IPageSummaryTreeNode[], depth: number): void => {
        for (const node of nodes) {
          flat.push({ page: node, depth });
          if (node.children.length) walk(node.children, depth + 1);
        }
      };
      walk(tree, 0);

      if (flat.length === 0) {
        await api.window.showInformationMessage('No canvas pages yet. Create one first.');
        return null;
      }

      const items = flat.map(({ page, depth }) => ({
        label: `${'\u2003'.repeat(depth)}${page.icon ? page.icon + ' ' : ''}${page.title || 'Untitled'}`,
        _pageId: page.id,
        _title: page.title || 'Untitled',
        _icon: page.icon,
      }));

      const picked = await api.window.showQuickPick(items, { placeholder: 'Link a canvas page\u2026' }) as (typeof items)[number] | undefined;
      if (!picked) return null;

      return {
        uri: api.links.mint('canvas', ['page', picked._pageId]),
        title: picked._title,
        icon: picked._icon,
      };
    }),
  );
}

/**
 * Append a captured selection (from the PDF viewer or other surfaces) to a
 * canvas page as text or an image block, then open the page. Lets the user
 * pick an existing page or create a fresh "Study Notes" page.
 *
 * returns the target page `{ pageId, title }` so callers (the PDF reader)
 * can record a bidirectional link back to the highlight. Returns null if the
 * user cancelled or the capture was empty.
 */
async function captureNoteToCanvas(
  api: ParallxApi,
  detail: CaptureDetail,
): Promise<{ pageId: string; title: string } | null> {
  if (!_dataService) return null;
  const text = (detail.text ?? '').trim();
  const imageDataUrl = detail.imageDataUrl ?? '';
  if (!text && !imageDataUrl) return null;

  // Build the target picker: a "new page" option plus every existing page.
  let tree: IPageSummaryTreeNode[] = [];
  try {
    tree = await _dataService.getPageSummaryTree();
  } catch (err) {
    console.error('[Canvas] captureNote: getPageTree failed:', err);
  }
  const flat: { page: IPageSummary; depth: number }[] = [];
  const walk = (nodes: readonly IPageSummaryTreeNode[], depth: number): void => {
    for (const node of nodes) {
      flat.push({ page: node, depth });
      if (node.children.length) walk(node.children, depth + 1);
    }
  };
  walk(tree, 0);

  const NEW_PAGE = '\u0000new-page';
  const items = [
    { label: '\u2795  New study-notes page', _pageId: NEW_PAGE },
    ...flat.map(({ page, depth }) => ({
      label: `${'\u2003'.repeat(depth)}${page.icon ? page.icon + ' ' : ''}${page.title || 'Untitled'}`,
      _pageId: page.id,
    })),
  ];

  const picked = await api.window.showQuickPick(items, {
    placeholder: 'Add selection to a canvas page\u2026',
  }) as (typeof items)[number] | undefined;
  if (!picked) return null;

  let targetId: string;
  let targetTitle: string;
  if (picked._pageId === NEW_PAGE) {
    const page = await _dataService.createPage(null, 'Study Notes');
    targetId = page.id;
    targetTitle = page.title || 'Study Notes';
  } else {
    targetId = picked._pageId;
    targetTitle = flat.find((f) => f.page.id === targetId)?.page.title || 'Untitled';
  }

  const attribution = `\u2014 ${detail.fileName ?? 'Source'}${detail.page ? `, page ${detail.page}` : ''}`;
  const appendedNodes = [
    imageDataUrl
      ? { type: 'image', attrs: { src: imageDataUrl } }
      : { type: 'paragraph', content: [{ type: 'text', text }] },
    { type: 'paragraph', content: [{ type: 'text', text: attribution, marks: [{ type: 'italic' }] }] },
  ];

  try {
    await _dataService.appendBlocksToPage(targetId, appendedNodes);
    _dataService.fireContentReload(targetId);
  } catch (err) {
    console.error('[Canvas] captureNote: append failed:', err);
    await api.window.showErrorMessage('Could not add the note to the canvas page.');
    return null;
  }

  await openPageInEditor(targetId);
  return { pageId: targetId, title: targetTitle };
}

/**
 * Open (or focus, if already open) a page in the canvas editor by id.
 * Used by external writers — primarily the chat extension's page tools —
 * to surface the page they just created or edited into the user's view.
 *
 * Same `instanceId` semantics as `api.editors.openEditor`: if a canvas
 * editor tab with this pageId is already open, it gets focused (no
 * duplicate tab). If not, a new tab opens.
 *
 * Silently no-ops if the canvas extension hasn't activated yet, the API
 * isn't bound, or the page doesn't exist.
 */
export async function openPageInEditor(pageId: string, opts?: { side?: boolean }): Promise<void> {
  if (!_api || !_dataService) return;
  let page;
  try {
    page = await _dataService.getPage(pageId);
  } catch (err) {
    console.warn('[Canvas] openPageInEditor: getPage failed for', pageId, err);
    return;
  }
  if (!page) return;
  try {
    await _api.editors.openEditor({
      // Database pages open in the database editor (table/board views);
      // regular pages open in the canvas editor.
      typeId: _databaseService?.isDatabase(pageId) ? 'database' : 'canvas',
      title: page.title,
      icon: page.icon ?? undefined,
      iconHtml: renderPageIconHtml(page.icon),
      instanceId: pageId, side: opts?.side,
    });
  } catch (err) {
    console.warn('[Canvas] openPageInEditor: openEditor failed for', pageId, err);
  }
}
