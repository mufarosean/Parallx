// canvasEditorProvider.ts — Canvas editor pane with Tiptap rich text editor
//
// Provides the editor provider registered via api.editors.registerEditorProvider.
// Each editor pane hosts a Tiptap instance, loads page content from
// CanvasDataService, and auto-saves content changes.
//
// Extensions loaded (Notion-parity):
//
// Tier 1 (core Notion feel):
//   • StarterKit (headings, bold, italic, strike, code, blockquote, lists,
//     hr, link, underline — all bundled in StarterKit v3)
//   • Placeholder, TaskList, TaskItem
//   • TextStyle, Color, Highlight, Image
//   • BlockHandlesController (native drag handle — block drag-reorder)
//   • Custom BubbleMenu (floating toolbar on text selection)
//
// Tier 2 (power-user Notion features):
//   • Callout — custom Node.create() with emoji + colored background
//   • Details / DetailsContent / DetailsSummary (toggle list / collapsible)
//   • TableKit (Table + TableRow + TableCell + TableHeader, resizable)
//   • CodeBlockLowlight (syntax-highlighted code blocks via lowlight/highlight.js)
//   • CharacterCount (word/char counter)
//   • AutoJoiner (companion to drag handle — joins same-type adjacent blocks)
//   • MathExtension + InlineMathNode (@aarkue/tiptap-math-extension — inline LaTeX via $...$)
//   • MathBlock (custom block-level equation node with click-to-edit + KaTeX)
//   • Column + ColumnList (spatial partitions — not blocks; created via slash menu or drag-and-drop)
//   • ColumnDrop plugin (drag block to side of another to create/modify columns)

import { clearRibbons, nearest, paneOf } from './ribbonPlace.js';
import { DisposableStore, type IDisposable } from '../../platform/lifecycle.js';
import { escapeHtml } from '../../ui/format.js';
import { parsePageLink } from './pageLinks.js';
import type { IEditorInput } from '../../editor/editorInput.js';
import type { ICanvasDataService } from './canvasTypes.js';
import { diffTopLevel, classifySpan, type ISpanClassification } from './canvasDocDiff.js';
import { applyExternalDoc } from './externalDocApply.js';
import { setAiEditMarks, getAiEditSpan, type IAiEditMark } from './plugins/aiEditMarks.js';
import { createButton } from '../../ui/kit.js';
import { Editor, getSchema } from '@tiptap/core';
import { common, createLowlight } from 'lowlight';
import { $ } from '../../ui/dom.js'; import { mountPageStarts } from './canvasTemplatePicker.js';
import { createEditorExtensions, PageChromeController, renderPageIconHtml, askAndMoveBlocksIntoPage } from './config/blockRegistry.js';
import { BlockHandlesController, BlockSelectionController, BlockMarqueeController, BlockClipboardController, TableControlsController, createBlockSelectionPlugin } from './handles/handleRegistry.js';
import { CanvasMenuRegistry, type IBlockActionMenu } from './menus/canvasMenuRegistry.js';
import type { SendChatRequestFn, RetrieveContextFn } from './menus/canvasMenuRegistry.js';
import { motionReduced } from '../../ui/motionPreference.js';
import { editorContentForStorage, wrapUnknownContent } from './unknownContent.js';
import { watchReading } from './pageReading.js';
import { asEditorWouldStore, commitOpenEditors, linkedPageIds } from './openPageState.js';
import { pageEditChange } from './pageEditChange.js';
import { joinPaneMirror, broadcastPaneDoc, type PaneMirrorTarget, paneMirrorSize } from './paneMirror.js';
import { mergeLocalEdits } from './reloadMerge.js';
import { setBlockDocValidator } from './ai/blockApi.js';
import { decodeCanvasContent } from './contentSchema.js';
import type { LiveBlockServices } from './config/blockRegistry.js';
import { DatabaseEditorPane } from './database/databaseEditorPane.js';
import { CanvasEditorView } from './canvasEditorView.js';

// Create lowlight instance with common language set (JS, TS, CSS, HTML, Python, etc.)
const lowlight = createLowlight(common);

// The AI block tools write page JSON directly; they check every result
// against the editor's own schema first, so an invalid page is never
// written (C13).  Built lazily, once.
{
  let schema: ReturnType<typeof getSchema> | null = null;
  setBlockDocValidator((doc) => {
    schema ??= getSchema(createEditorExtensions(lowlight, {}));
    try {
      schema.nodeFromJSON(wrapUnknownContent(doc, schema)).check();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  });
}

/** Height of `.canvas-top-ribbon` (canvas.css). Reserved on the ribbon
 *  container before the pane mounts so the first layout is already right. */
const CANVAS_RIBBON_HEIGHT = 26;
// ─── Canvas Editor Provider ─────────────────────────────────────────────────

export type OpenEditorFn = (options: { typeId: string; title: string; icon?: string; iconHtml?: string; instanceId?: string; side?: boolean; replace?: string }) => Promise<void>;

interface CanvasWindowApi {
  showInformationMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
  showWarningMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
  showErrorMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
  showQuickPick?(items: readonly { label: string; description?: string }[], options?: { placeholder?: string }): Promise<{ label: string } | undefined>;
}

interface ElectronLinkBridge {
  shell?: {
    openExternal?: (url: string) => Promise<{ ok?: boolean; error?: string } | void>;
  };
  clipboard?: {
    writeText?: (text: string) => void;
  };
}

function getElectronLinkBridge(): ElectronLinkBridge | undefined {
  return (globalThis as unknown as { parallxElectron?: ElectronLinkBridge }).parallxElectron;
}

function normalizeExternalWebLink(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function writeClipboardText(text: string): Promise<boolean> {
  const bridge = getElectronLinkBridge();
  if (bridge?.clipboard?.writeText) {
    try {
      bridge.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the browser clipboard API.
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export class CanvasEditorProvider {
  private _openEditor: OpenEditorFn | undefined;

  /**
   * External ribbon containers for editor-group-level rendering.
   * Keyed by pageId; populated by createRibbon(), consumed by pane init().
   */
  private readonly _ribbonContainers = new Map<string, Set<HTMLElement>>(); // a page open in two groups has a ribbon in each
  private readonly _bars = new Set<HTMLElement>(); // every group's bar a ribbon was given, to pair a ribbon with its own group's pane

  /**
   * Page-menu handlers registered by initialised panes.
   * The ribbon's ⋯ button invokes these to show the full PageChromeController menu.
   */
  private readonly _pageMenuHandlers = new Map<string, () => void>();
  /** A kept page's way to put its ribbon back in the bar under the tabs when its tab returns. */
  private readonly _ribbonMounts = new Map<string, Map<HTMLElement, (container: HTMLElement) => void>>(); // by the pane's element
  /** pageId → commit hook (flush + persist the editor's getJSON + checkpoint).
   *  Panes register these so a workspace switch / app close can save open pages
   *  even though the panes are never disposed on those paths (the renderer just
   *  reloads, so their dispose→commitPageClose never runs). */
  private readonly _commitHandlers = new Map<string, () => Promise<void>>();

  /** Who is told that a page was read, when it leaves the screen (pageReading.ts). */
  readingNotes: ((pageId: string, title: string, detail: string) => void) | undefined;

  /** Inline AI provider functions (set after chat tool activation). */
  private _inlineAISendChat: SendChatRequestFn | undefined;
  private _inlineAIRetrieveContext: RetrieveContextFn | undefined;

  /** Database data service (set from main.ts) — drives the row-page
   *  properties section when an opened page is a database row. */
  private _databaseService: import('./database/databaseDataService.js').DatabaseDataService | undefined;
  setDatabaseService(db: import('./database/databaseDataService.js').DatabaseDataService): void {
    this._databaseService = db;
  }
  get databaseService(): import('./database/databaseDataService.js').DatabaseDataService | undefined {
    return this._databaseService;
  }

  constructor(
    private readonly _dataService: ICanvasDataService,
    private readonly _window: CanvasWindowApi | undefined,
  ) {}

  /**
   * Set the openEditor callback so panes can navigate to other pages.
   */
  setOpenEditor(fn: OpenEditorFn): void {
    this._openEditor = fn;
  }

  /** Run a command (the page menu's Move To…, Save as Template, Duplicate). */
  setExecuteCommand(fn: (id: string, ...args: unknown[]) => Promise<unknown>): void {
    this._executeCommand = fn;
  }
  private _executeCommand: ((id: string, ...args: unknown[]) => Promise<unknown>) | undefined;
  get executeCommand(): ((id: string, ...args: unknown[]) => Promise<unknown>) | undefined { return this._executeCommand; }

  /**
   * Set the inline AI provider so canvas panes can create inline AI menus.
   * Called from canvas main.ts after the chat tool registers its provider.
   */
  setInlineAIProvider(sendChat: SendChatRequestFn, retrieveContext?: RetrieveContextFn): void {
    this._inlineAISendChat = sendChat;
    this._inlineAIRetrieveContext = retrieveContext;
  }


  /** Whether the inline AI provider has been configured. */
  get hasInlineAI(): boolean { return !!this._inlineAISendChat; }
  get inlineAISendChat(): SendChatRequestFn | undefined { return this._inlineAISendChat; }
  get inlineAIRetrieveContext(): RetrieveContextFn | undefined { return this._inlineAIRetrieveContext; }

  /**
   * Create an editor pane for a Canvas page.
   *
   * @param container — DOM element to render into
   * @param input — the ToolEditorInput. The pageId is the DOMAIN id the
   * canvas passed as `instanceId`; `input.id` is that value namespaced by
   * the editors bridge (tool:type:pageId) and must never be parsed. The
   * `?? input.id` fallback only serves inputs from before instanceId was
   * carried separately.
   */
  createEditorPane(container: HTMLElement, input?: IEditorInput): IDisposable {
    const pageId = (input as { instanceId?: string } | undefined)?.instanceId ?? input?.id ?? '';
    const pane = new CanvasEditorPane(container, pageId, this._dataService, input, this._openEditor, this);
    pane.init().catch(err => {
      console.error('[CanvasEditorProvider] Editor pane initialization failed:', err);
    });
    return pane;
  }

  /**
   * Provide custom ribbon content for the editor group ribbon slot.
   *
   * Called by EditorGroupView before the pane has finished initializing.
   * We store the container reference so the pane's PageChromeController can
   * render into it once async init completes.
   */
  createRibbon(container: HTMLElement, input?: IEditorInput): IDisposable {
    const pageId = (input as { instanceId?: string } | undefined)?.instanceId ?? input?.id ?? '';
    this._ribbonContainers.set(pageId, (this._ribbonContainers.get(pageId) ?? new Set()).add(container)); this._bars.add(container);

    // Reserve the ribbon's FINAL height before the pane fills it. The group
    // seeds its cached ribbon height from this box on the first layout; the
    // real `.canvas-top-ribbon` is 26px (canvas.css), and a shorter placeholder
    // laid the pane out 4px too tall so its first rows slid under the sticky
    // ribbon until the ResizeObserver re-measured a frame later.
    container.style.minHeight = `${CANVAS_RIBBON_HEIGHT}px`;
    clearRibbons(container); const mounts = this._ribbonMounts.get(pageId); mounts?.get(paneOf(container, [...(mounts?.keys() ?? [])], [...this._bars].filter((b) => b.isConnected)) as HTMLElement)?.(container); // one page's ribbon in a bar, never two; a kept page's tab is back: its ribbon, its group's pane's

    return {
      dispose: () => {
        this._ribbonContainers.get(pageId)?.delete(container); // the page's menu handler stays with its pane (it goes when the pane does)
        container.style.minHeight = '';
        container.innerHTML = '';
      },
    };
  }

  /** Get the external ribbon container stored by createRibbon(). */
  getRibbonContainer(pageId: string, pane: HTMLElement): HTMLElement | undefined {
    return nearest(pane, [...(this._ribbonContainers.get(pageId) ?? [])]); // the one in this pane's group
  }

  /** Register a page-menu handler (called by pane after init). */
  registerPageMenuHandler(pageId: string, handler: () => void, ribbon?: { pane: HTMLElement; mount: (container: HTMLElement) => void }): IDisposable {
    this._pageMenuHandlers.set(pageId, handler);
    if (ribbon) this._ribbonMounts.set(pageId, (this._ribbonMounts.get(pageId) ?? new Map()).set(ribbon.pane, ribbon.mount));
    return { dispose: () => { if (this._pageMenuHandlers.get(pageId) === handler) this._pageMenuHandlers.delete(pageId); if (ribbon) this._ribbonMounts.get(pageId)?.delete(ribbon.pane); } };
  }

  /** pageId → open the PDF-export dialog for that pane's live editor.
   *  Registered by panes on init; invoked by the `canvas.exportPdf` command
   *  (Ctrl+Alt+P) for whichever canvas editor is active. */
  private readonly _pdfExportHandlers = new Map<string, () => void>();

  registerPdfExportHandler(pageId: string, handler: () => void): IDisposable {
    this._pdfExportHandlers.set(pageId, handler);
    return { dispose: () => { this._pdfExportHandlers.delete(pageId); } };
  }

  getPdfExportHandler(pageId: string): (() => void) | undefined {
    return this._pdfExportHandlers.get(pageId);
  }

  /** Panes register a commit hook so a workspace switch or app close can save
   *  open pages — those paths reload the renderer WITHOUT disposing the panes,
   *  so their dispose→commitPageClose never fires. */
  registerCommitHandler(pageId: string, handler: () => Promise<void>): IDisposable {
    this._commitHandlers.set(pageId, handler);
    return { dispose: () => { this._commitHandlers.delete(pageId); } };
  }

  /** Commit every open canvas page (flush pending save, persist the editor's
   *  current content blank-guarded, checkpoint). Awaited on workspace switch /
   *  app close so open pages — including a just-restored version — survive. */
  async commitAllOpenPages(): Promise<void> {
    await Promise.all(
      [...this._commitHandlers.values()].map((fn) =>
        fn().catch((err) => console.warn('[CanvasEditorProvider] commitAllOpenPages: a page failed:', err)),
      ),
    );
  }

  /** Get the page-menu handler (called by ribbon ⋯ button). */
  getPageMenuHandler(pageId: string): (() => void) | undefined {
    return this._pageMenuHandlers.get(pageId);
  }

  /** Whether a live editor pane exists for this page (panes register their
   *  page-menu handler on init and remove it on dispose). Used to skip the
   *  redundant focus-steal when an AI edit targets an already-open page. */
  isPageOpen(pageId: string): boolean {
    return this._pageMenuHandlers.has(pageId);
  }

  /** Show a block once its page is open (an in-app link to a block). */
  private readonly _revealers = new Map<string, (blockId: string) => void>();
  private readonly _pendingReveal = new Map<string, string>();
  requestReveal(pageId: string, blockId: string): void {
    const reveal = this._revealers.get(pageId);
    if (reveal) reveal(blockId);
    else this._pendingReveal.set(pageId, blockId);
  }
  registerRevealer(pageId: string, reveal: (blockId: string) => void): IDisposable {
    this._revealers.set(pageId, reveal);
    return { dispose: () => { if (this._revealers.get(pageId) === reveal) this._revealers.delete(pageId); } };
  }
  takePendingReveal(pageId: string): string | undefined {
    const blockId = this._pendingReveal.get(pageId);
    this._pendingReveal.delete(pageId);
    return blockId;
  }

  /** Pages Chat's page tools just wrote, so the open pane's next reload shows
   *  the edit with margin marks and a Keep/Undo bar (see _animateExternalDoc). */
  private readonly _aiEditPending = new Map<string, number>();
  markAiEdit(pageId: string): void {
    this._aiEditPending.set(pageId, Date.now() + 10_000);
  }
  takeAiEdit(pageId: string): boolean {
    const until = this._aiEditPending.get(pageId);
    this._aiEditPending.delete(pageId);
    return until !== undefined && until > Date.now();
  }

  get window(): CanvasWindowApi | undefined {
    return this._window;
  }

}

// ─── Canvas Editor Pane ─────────────────────────────────────────────────────

class CanvasEditorPane implements IDisposable, PaneMirrorTarget {
  private _editor: Editor | null = null;
  /** Leaves the page's pane mirror (see paneMirror.ts). */
  private _leaveMirror: (() => void) | null = null;
  /**
   * The stored doc this editor last matched (loaded, reloaded, or saved by
   * it).  A reload merges against it so edits not yet saved survive (C16).
   */
  private _syncedBase: { type: string; content?: unknown[] } | null = null;
  private _editorContainer: HTMLElement | null = null;
  private _menuRegistry!: CanvasMenuRegistry;
  private _disposed = false;
  private _initComplete = false;
  private _suppressUpdate = false;

  /**
   * Snapshot of pageBlock pageIds present in the editor doc, kept in sync
   * by `onTransaction`.  When the user deletes or pastes a pageBlock card,
   * the diff against this snapshot tells us to archive/restore the linked
   * page (single source of truth: pages.parent_id mirrors what the user sees).
   */
  private _pageBlockIds = new Set<string>();

  /**
   * Monotonic generation counter for `_loadContent` calls.
   * Each call increments and captures the new value; before applying its
   * result it checks the captured value still matches `_loadGeneration`.
   * A later call invalidates earlier in-flight loads so a slow reload
   * can't overwrite a newer one (the bug: open editor receives two
   * onRequestContentReload events; the older's `setContent` lands after
   * the newer's, reverting the editor to stale content).
   */
  private _loadGeneration = 0;

  /**
   * Set true after the first `_loadContent()` finishes seeding `_pageBlockIds`
   * from the freshly loaded doc.  Until then any `docChanged` transaction
   * (e.g. UniqueID's `appendTransaction` adding ids to legacy nodes, or any
   * plugin firing during editor construction) would be diffed against an
   * EMPTY snapshot and incorrectly conclude every existing pageBlock had
   * been “removed” — triggering archivePage cascades that walk every page
   * and prune referenced pageBlock cards.  Gating the reconciler on this
   * flag prevents that whole class of false-positive archive cascades.
   */
  private _initialContentLoaded = false;
  /** This page's content as this editor last showed it and the store held it: what the user's edits are measured from. */
  private _shown: string | undefined;
  private readonly _saveDisposables = new DisposableStore();

  /** What blocks that show live data get (extensions/liveBlock.ts): one
   *  debounced "workspace changed" signal for page and database changes,
   *  page opening, and the app's commands. */
  private _liveBlockServices(): LiveBlockServices {
    const listeners = new Set<() => void>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fire = (): void => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; for (const l of [...listeners]) { try { l(); } catch { /* one block's error stays its own */ } } }, 300);
    };
    this._saveDisposables.add(this._dataService.onDidChangePage(fire));
    const db = this._provider.databaseService;
    if (db) {
      this._saveDisposables.add(db.onDidChangeRows(fire));
      this._saveDisposables.add(db.onDidChangeStructure(fire));
    }
    this._saveDisposables.add({ dispose: () => { if (timer) clearTimeout(timer); listeners.clear(); } });
    const summary = (p: { id: string; title: string; icon: string | null }) => ({ id: p.id, title: p.title || 'Untitled', icon: p.icon ?? null });
    const services: LiveBlockServices = {
      pageId: this._pageId,
      pages: {
        getAncestors: async (id) => (await this._dataService.getAncestors(id)).map(summary),
        getChildren: async (id) => (await this._dataService.getChildren(id)).map(summary),
        getPage: async (id) => { const p = await this._dataService.getPage(id); return p && !p.isArchived ? summary(p) : null; },
        listAll: async () => {
          const out: { id: string; title: string; icon: string | null }[] = [];
          const walk = (nodes: readonly { id: string; title: string; icon: string | null; children: readonly any[] }[]) => {
            for (const n of nodes) { out.push(summary(n)); walk(n.children); }
          };
          walk(await this._dataService.getPageSummaryTree());
          return out;
        },
      },
      synced: this._dataService.createSyncedContent ? {
        create: (doc) => this._dataService.createSyncedContent!(doc),
        countCopies: (id) => this._dataService.countSyncedCopies?.(id) ?? Promise.resolve(0),
        readDoc: async (id) => {
          const page = await this._dataService.getPage(id);
          if (!page) return null;
          const decoded = decodeCanvasContent(page.content);
          return decoded.unreadable ? null : decoded.doc as { type: string; content?: unknown[] };
        },
        mount: (container, syncId) => {
          // Blocks inside the synced content know they are inside it.
          const inner: LiveBlockServices = { ...services, syncChain: [...(services.syncChain ?? []), syncId] };
          const view = new CanvasEditorView(container, syncId, this._dataService, {
            databaseService: db,
            openEditor: this._openEditor,
            window: this._provider.window,
            live: inner,
          });
          void view.init();
          return { dispose: () => view.dispose() };
        },
      } : undefined,
      mountDatabaseView: db ? (container, databaseId, options) => {
        const pane = new DatabaseEditorPane(container, databaseId, {
          db,
          openPage: (id) => services.openPage(id), openPageBeside: (id) => services.openPage(id, { side: true }),
          renamePage: async (id, title) => { await this._dataService.updatePage(id, { title }); }, getPage: (id) => this._dataService.getPage(id), updatePage: async (id, patch) => { await this._dataService.updatePage(id, patch); }, createPage: async (parent, title) => (await this._dataService.createPage(parent, title)).id, onDidChangePage: (l) => this._dataService.onDidChangePage((e) => l(e.pageId)),
        }, options);
        return { dispose: () => pane.dispose() };
      } : undefined,
      databases: db ? {
        list: () => db.listDatabases(),
        addRow: async (databaseId, title) => (await db.addRow(databaseId, title)).pageId, views: async (databaseId) => (await db.listViews(databaseId)).map((v) => ({ id: v.id, name: v.name, type: v.type })),
      } : undefined,
      onDidChangeWorkspace: (listener) => { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
      openPage: (pageId, opts) => {
        void (async () => {
          const page = await this._dataService.getPage(pageId).catch(() => null);
          await this._openEditor?.({
            typeId: this._provider.databaseService?.isDatabase(pageId) ? 'database' : 'canvas',
            title: page?.title || 'Untitled',
            icon: page?.icon ?? undefined,
            iconHtml: renderPageIconHtml(page?.icon ?? null),
            instanceId: pageId, side: opts?.side,
          });
        })();
      },
      executeCommand: (id, ...args) => this._provider.executeCommand?.(id, ...args) ?? Promise.resolve(undefined),
    };
    return services;
  }

  // ── Page chrome controller ──
  private _pageChrome!: PageChromeController;

  // ── Block handles controller ──
  private _blockHandles!: BlockHandlesController;

  // ── Block action menu (handle returned by registry factory) ──
  private _blockActionMenu!: IBlockActionMenu;

  // ── Block selection controller ──
  private _blockSelection!: BlockSelectionController;

  // ── Block marquee (box-drag lasso selection) ──
  private _blockMarquee!: BlockMarqueeController;
  private _tableControls: TableControlsController | null = null;
  private _blockClipboard!: BlockClipboardController;

  // ── Property bar ──


  private readonly _handleEditorLinkClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0) return;

    const target = event.target as HTMLElement | null;
    if (!target?.closest('.canvas-tiptap-editor')) return;

    const link = target.closest<HTMLAnchorElement>('a[href]');
    if (!link || !this._editorContainer?.contains(link)) return;

    const href = link.getAttribute('href') ?? '';
    if (!href.trim()) return;

    event.preventDefault();
    event.stopPropagation();
    void this.openLinkInExternalBrowser(href);
  };

  /** PageChromeHost: the same question the sidebar and canvas.deletePage ask. */
  async confirmMoveToTrash(title: string): Promise<boolean> {
    const answer = await this._provider.window?.showWarningMessage(
      `Move "${title}" to the Trash?`,
      { title: 'Move to Trash' },
      { title: 'Cancel' },
    );
    return answer?.title === 'Move to Trash';
  }

  /** Open an in-app link: the page in its editor, then the block in view. */
  private async _openPageLink(pageId: string, blockId?: string): Promise<void> {
    if (pageId === this._pageId) {
      if (blockId) this._revealBlock(blockId);
      return;
    }
    const page = await this._dataService.getPage(pageId);
    if (!page || page.isArchived) {
      await this._provider.window?.showWarningMessage(page ? 'That page is in the Trash.' : 'That page no longer exists.');
      return;
    }
    if (blockId) this._provider.requestReveal(pageId, blockId);
    await this._openEditor?.({
      typeId: this._provider.databaseService?.isDatabase(pageId) ? 'database' : 'canvas',
      title: page.title || 'Untitled',
      icon: page.icon ?? undefined,
      iconHtml: renderPageIconHtml(page.icon),
      instanceId: pageId,
    });
  }

  /** Scroll a block into view, put the caret in it and mark it briefly. */
  private _revealBlock(blockId: string): void {
    const editor = this._editor;
    if (!editor) return;
    let at = -1;
    editor.state.doc.descendants((node, pos) => {
      if (at >= 0) return false;
      if (node.attrs?.id === blockId) { at = pos; return false; }
      return true;
    });
    if (at < 0) return;
    const node = editor.state.doc.nodeAt(at);
    const caret = node?.isTextblock ? at + 1 : at;
    try { editor.chain().focus().setTextSelection(caret).scrollIntoView().run(); } catch { /* an atom: just scroll */ }
    const dom = editor.view.nodeDOM(at);
    if (dom instanceof HTMLElement) {
      dom.scrollIntoView({ block: 'center' });
      dom.classList.add('canvas-block--revealed');
      setTimeout(() => dom.classList.remove('canvas-block--revealed'), 1600);
    }
  }

  constructor(
    private readonly _container: HTMLElement,
    private readonly _pageId: string,
    private readonly _dataService: ICanvasDataService,
    private readonly _input: IEditorInput | undefined,
    private readonly _openEditor: OpenEditorFn | undefined,
    private readonly _provider: CanvasEditorProvider,
  ) {}

  // ── Public accessors for controller hosts ──
  get editor(): Editor | null { return this._editor; }
  get container(): HTMLElement { return this._container; }
  get editorContainer(): HTMLElement | null { return this._editorContainer; }
  get dataService(): ICanvasDataService { return this._dataService; }
  get databaseService(): import('./database/databaseDataService.js').DatabaseDataService | undefined { return this._provider.databaseService; }
  get pageId(): string { return this._pageId; }
  get suppressUpdate(): boolean { return this._suppressUpdate; }
  set suppressUpdate(v: boolean) { this._suppressUpdate = v; }
  get input(): IEditorInput | undefined { return this._input; }
  get openEditor(): OpenEditorFn | undefined { return this._openEditor; }
  /** PageChromeHost: run a command through the app's command service. */
  executeCommand(id: string, ...args: unknown[]): Promise<unknown> {
    return this._provider.executeCommand?.(id, ...args) ?? Promise.resolve(undefined);
  }
  get blockSelection(): BlockSelectionController { return this._blockSelection; }

  /** BubbleMenuHost: page identity for selection-action provenance. */
  getPageContext(): { pageId: string; pageTitle: string } {
    return { pageId: this._pageId, pageTitle: this._input?.name || '' };
  }

  async copyLinkToClipboard(href: string): Promise<void> {
    const text = href.trim();
    if (!text) return;

    const copied = await writeClipboardText(text);
    if (copied) {
      await this._provider.window?.showInformationMessage('Link copied.');
    } else {
      await this._provider.window?.showWarningMessage('Could not copy link.');
    }
  }

  /** BlockActionMenuHost: Move Into Page…, the keyboard's drop on a sub-page card. */
  async moveIntoPage(positions: number[]): Promise<void> {
    const editor = this._editor, w = this._provider.window;
    if (editor?.isEditable && w?.showQuickPick) await askAndMoveBlocksIntoPage(editor, positions, this._pageId, this._dataService, (items) => w.showQuickPick!(items, { placeholder: 'Move into which page?' }), (m) => void w.showInformationMessage(m));
  }

  /** BlockActionMenuHost: these blocks become one synced block in their place (cards stay out: their pages belong here). */
  async makeSyncedBlock(positions: number[]): Promise<void> {
    const editor = this._editor;
    const create = this._dataService.createSyncedContent;
    if (!editor || !create || !editor.isEditable) return;
    const doc = editor.state.doc;
    const blocks = [...new Set(positions)].sort((a, b) => a - b)
      .map((pos) => ({ pos, node: doc.nodeAt(pos) }))
      .filter((b): b is { pos: number; node: NonNullable<typeof b.node> } => !!b.node);
    if (blocks.length === 0) return;
    let hasCard = false;
    for (const b of blocks) {
      if (b.node.type.name === 'pageBlock') hasCard = true;
      b.node.descendants((n) => { if (n.type.name === 'pageBlock') hasCard = true; });
    }
    if (hasCard) {
      await this._provider.window?.showWarningMessage('Page and database cards cannot go into a synced block. Leave them out of the selection.');
      return;
    }
    let syncId: string;
    try {
      syncId = await create.call(this._dataService, { type: 'doc', content: blocks.map((b) => b.node.toJSON()) });
    } catch (err) {
      await this._provider.window?.showErrorMessage(`Could not make a synced block. ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    // The document may have changed while the content was saved: only
    // replace blocks that are still the same ones.
    const now = editor.state.doc;
    if (blocks.some((b) => now.nodeAt(b.pos) !== b.node)) {
      await this._provider.window?.showWarningMessage('The page changed meanwhile; the synced block was not placed.');
      return;
    }
    const type = editor.schema.nodes.syncedRef;
    if (!type) return;
    const tr = editor.state.tr;
    for (const b of [...blocks].reverse()) tr.delete(b.pos, b.pos + b.node.nodeSize);
    tr.insert(blocks[0]!.pos, type.create({ syncId }));
    editor.view.dispatch(tr);
  }

  /** BlockActionMenuHost: a link pasted into a page keeps its label (HTML);
   *  anywhere else it is the plain link. */
  async copyLabelledLink(href: string, label: string): Promise<void> {
    const html = `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
    let copied = false;
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([href], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })]);
      copied = true;
    } catch {
      copied = await writeClipboardText(href);
    }
    await (copied
      ? this._provider.window?.showInformationMessage('Link copied.')
      : this._provider.window?.showWarningMessage('Could not copy link.'));
  }

  async openLinkInExternalBrowser(href: string): Promise<void> {
    // In-app links open here, from a click or the bubble menu's open button alike.
    const pageLink = parsePageLink(href);
    if (pageLink) return this._openPageLink(pageLink.pageId, pageLink.blockId);
    if (href.startsWith('parallx://')) { await this._provider.executeCommand?.('canvas.openAppLink', href); return; } // a citation: a spot in a file, and the like
    const url = normalizeExternalWebLink(href);
    if (!url) {
      await this._provider.window?.showWarningMessage('Only http:// and https:// links can be opened.');
      return;
    }

    const confirmation = await this._provider.window?.showWarningMessage(
      'Open link in external browser?',
      { title: 'Open' },
      { title: 'Cancel' },
    );
    if (confirmation?.title !== 'Open') return;

    try {
      const shell = getElectronLinkBridge()?.shell;
      if (shell?.openExternal) {
        const result = await shell.openExternal(url);
        if (result && typeof result === 'object' && result.ok === false) {
          throw new Error(result.error || 'openExternal failed');
        }
        return;
      }

      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error('[CanvasEditorPane] Failed to open external link:', err);
      await this._provider.window?.showErrorMessage('Failed to open link.');
    }
  }

  /** Registry-managed icon picker delegate — lazy because registry is created after pageChrome. */
  get showIconPicker(): (opts: {
    anchor: HTMLElement;
    showSearch?: boolean;
    showRemove?: boolean;
    iconSize?: number;
    onSelect: (iconId: string) => void;
    onRemove?: () => void;
  }) => void {
    return (opts) => this._menuRegistry?.showIconMenu(opts);
  }

  /** Registry-managed cover picker delegate — lazy because registry is created after pageChrome. */
  get showCoverPicker(): (opts: {
    editorContainer: HTMLElement | null;
    coverEl?: HTMLElement | null;
    pageHeader?: HTMLElement | null;
    onSelectCover: (coverUrl: string) => void;
  }) => void {
    return (opts) => this._menuRegistry?.showCoverMenu(opts);
  }

  requestSave(_reason: string): void {
    if (!this._editor || !this._pageId || !this._initComplete) return;
    const json = editorContentForStorage(this._editor);
    this._dataService.scheduleContentSave(this._pageId, json, this._shown);
  }

  async init(): Promise<void> {
    // Create editor wrapper
    this._editorContainer = $('div.canvas-editor-wrapper');
    const pageId = this._pageId;
    this._saveDisposables.add(watchReading(this._editorContainer, (detail) => void this._dataService.getPage(pageId).then((p) => { if (p) this._provider.readingNotes?.(pageId, p.title?.trim() || 'Untitled', detail); })));
    this._container.appendChild(this._editorContainer);

    // ── Load page data for header rendering ──
    this._pageChrome = new PageChromeController(this);
    try {
      this._pageChrome.currentPage = await this._dataService.getPage(this._pageId) ?? null;
    } catch {
      this._pageChrome.currentPage = null;
    }

    // A page that cannot be resolved must FAIL LOUDLY, never render as an
    // innocent empty editor. The 2026-08-06 id-namespacing bug taught the
    // lesson: a blank editable page bound to a phantom id is
    // indistinguishable from data loss (the user's real row was intact the
    // whole time) and invites typing into a key nothing will ever read.
    // No editor is created here, so nothing can write.
    if (!this._pageChrome.currentPage) {
      const missing = $('div.canvas-page-missing');
      const title = $('div.canvas-page-missing__title');
      title.textContent = 'This page could not be found';
      missing.appendChild(title);
      const hint = $('div.canvas-page-missing__hint');
      hint.textContent =
        'The page may have been deleted, or this tab references an id the canvas cannot resolve. '
        + 'Nothing has been changed: if the page exists, opening it from the sidebar will show it intact.';
      missing.appendChild(hint);
      const idLine = $('div.canvas-page-missing__id');
      idLine.textContent = `page id: ${this._pageId || '(empty)'}`;
      missing.appendChild(idLine);
      this._editorContainer.appendChild(missing);
      return;
    }

    // ── Restore tab label + icon on the input ──
    // On workspace restore the deserializer intentionally omits iconHtml
    // (it's a view artefact, not persisted). Re-seed it now from the loaded
    // page so Open Editors / tab bar show the user-chosen icon immediately
    // rather than falling back to the generic filetype icon until the next
    // page edit triggers syncPageChange.
    const restoredPage = this._pageChrome.currentPage;
    if (this._input && restoredPage) {
      if (typeof (this._input as any).setName === 'function') {
        (this._input as any).setName(restoredPage.title || 'Untitled');
      }
      if (typeof (this._input as any).setIconHtml === 'function') {
        (this._input as any).setIconHtml(renderPageIconHtml(restoredPage.icon));
      }
    }

    // ── Apply page display settings CSS classes ──
    this._pageChrome.applyPageSettings();

    // ── Create page chrome (ribbon, cover, header) ──
    // If an external ribbon container was provided by createRibbon(),
    // PageChromeController renders the ribbon there (editor-group level).
    const externalRibbon = this._provider.getRibbonContainer(this._pageId, this._container);
    if (externalRibbon) clearRibbons(externalRibbon); this._pageChrome.createChrome(externalRibbon); // one page's ribbon in a bar, never two

    // NOTE: the legacy per-page PropertyBar is retired — properties live in
    // DATABASES (Notion model). Database-row pages get their properties via
    // mountRowPropertiesSection (mounted after init, below).

    // Create Tiptap editor with Notion-parity extensions
    this._editor = new Editor({
      element: this._editorContainer,
      extensions: createEditorExtensions(lowlight, {
        dataService: this._dataService,
        pageId: this._pageId,
        openEditor: this._openEditor,
        showIconPicker: (opts) => this._menuRegistry?.showIconMenu(opts),
        resolveEditorTypeId: (id) =>
          this._provider.databaseService?.isDatabase(id) ? 'database' : 'canvas',
        live: this._liveBlockServices(), say: (m) => { void this._provider.window?.showErrorMessage(m); },
      }),
      content: '',
      editorProps: {
        attributes: {
          class: 'canvas-tiptap-editor', 'aria-label': 'Page content', role: 'textbox', 'aria-multiline': 'true',
          spellcheck: 'true', 'data-px-owns-keys': 'ctrl+b ctrl+i ctrl+u', // bold, italic and underline are the page's here (keybindingService.ts)
        },
        handleDOMEvents: {
          mousedown: (_view, event) => {
            if (event.button === 2) {
              this._menuRegistry?.markContextMenuGesture();
            } else if (event.button === 0) {
              this._menuRegistry?.clearContextMenuGesture();
            }
            return false;
          },
          contextmenu: () => {
            this._menuRegistry?.markContextMenuGesture();
            return false;
          },
        },
        handleKeyDown: (_view, event) => {
          this._menuRegistry?.clearContextMenuGesture();
          // Prevent Parallx keybinding system from capturing editor shortcuts
          if (event.ctrlKey || event.metaKey || event.altKey) {
            event.stopPropagation();
          }
          return false;
        },
      },
      onUpdate: ({ editor, transaction }) => {
        if (this._suppressUpdate) return;
        // Only a change to the document is an edit.  Tiptap also emits
        // `update` from setEditable(); saving then queued the doc on screen
        // as an edit, and when a page update (an AI write, a rename) had just
        // landed and the reload had not applied it yet, that old doc was
        // saved over the new content.
        if (!transaction.docChanged) return;
        // Critical: do NOT auto-save until the initial content load has
        // populated the editor.  Plugins (notably UniqueID's
        // appendTransaction) fire `docChanged` transactions during Editor
        // construction \u2014 BEFORE _loadContent runs setContent under
        // _suppressUpdate.  Without this guard, scheduleContentSave would
        // queue the empty default doc; the debounced timer would then
        // overwrite the page's stored content with the empty doc, causing
        // permanent data loss.
        if (!this._initialContentLoaded) return;
        const json = editorContentForStorage(editor);
        this._dataService.scheduleContentSave(this._pageId, json, this._shown);
        // Other editors showing this page take the edit too. Serializing a
        // second time is only worth it when there is one.
        if (paneMirrorSize(this._pageId) > 1) broadcastPaneDoc(this, editor.getJSON());
      },
      onTransaction: ({ editor, transaction }) => {
        if (this._suppressUpdate) return;
        this._menuRegistry?.notifyTransaction(editor);
        // Invalidate cached DOM refs in the handle layer when the document
        // structure changes — prevents stale _lastHoverElement from causing
        // _resolveBlockFromHandle() to target the wrong block.
        if (transaction.docChanged) {
          this._blockHandles?.notifyDocChanged();
          this._tableControls?.notifyDocChanged();
          // Only reconcile after the initial content load has seeded the
          // pageBlock snapshot.  Otherwise an early docChanged transaction
          // (UniqueID id assignment, etc.) would diff against an empty set
          // and erroneously archive every existing pageBlock target.
          if (this._initialContentLoaded) {
            this._reconcilePageBlockHierarchy(editor, transaction);
          }
        }
      },
      onSelectionUpdate: ({ editor }) => {
        this._menuRegistry?.notifySelectionUpdate(editor);
      },
      onBlur: () => {
        // Small delay so clicking menu buttons doesn't dismiss them.
        // Also skip if the blur was caused by a handle interaction
        // (mousedown on drag handle transfers focus away from PM).
        setTimeout(() => {
          if (this._menuRegistry.isInteractionLocked()) return;
          // Focus came back (a handle click refocuses the editor so block
          // shortcuts work): the menu it just opened stays.
          if (this._editor?.view.hasFocus()) return;
          if (
            !this._menuRegistry.containsFocusedElement()
          ) {
            this._menuRegistry.hideAll();
          }
        }, 150);
      },
    });

    // Register the block-selection decoration plugin so that .block-selected
    // classes are applied via PM decorations (survives DOM reconciliation).
    this._editor.registerPlugin(createBlockSelectionPlugin());

    // Load content (skip corrupted content gracefully)
    try {
      await this._loadContent(); if (this._editor) this._pageChrome.words.follow(this._editor);
    } catch (err) {
      console.warn('[CanvasEditorPane] Content loading failed, starting with empty editor:', err);
    }

    // Bail out if disposed during async content load
    if (this._disposed) return;

    // One document across every editor of this page (split panes): see
    // applyMirroredDoc.
    if (this._pageId) this._leaveMirror = joinPaneMirror(this._pageId, this);

    // Expose editor for E2E tests (test mode only)
    if ((window as any).parallxElectron?.testMode) {
      (window as any).__tiptapEditor = this._editor;
    }

    // ── Create menu registry and all menus ──
    this._menuRegistry = new CanvasMenuRegistry(() => this._editor);
    this._blockActionMenu = this._menuRegistry.createStandardMenus(this);

    // ── Create inline AI chat if chat tool has registered its provider ──
    if (this._provider.hasInlineAI) {
      this._menuRegistry.createAIChat(
        this,
        this._provider.inlineAISendChat!,
        this._provider.inlineAIRetrieveContext,
      );
    }

    // Setup block handles (+ button, drag-handle click menu)
    this._blockHandles = new BlockHandlesController(this, this._blockActionMenu);
    this._blockHandles.setup();

    // Setup block selection model
    this._blockSelection = new BlockSelectionController(this);
    this._blockSelection.setup();

    // Setup block marquee (box-drag selection)
    this._blockMarquee = new BlockMarqueeController(this);
    this._blockMarquee.setup();
    this._blockClipboard = new BlockClipboardController(this);
    this._blockClipboard.setup();

    // Setup table row/column grips (+ ✛ add bars, drag-to-reorder).
    const tableMenu = this._menuRegistry.tableActionMenu;
    if (tableMenu) {
      this._tableControls = new TableControlsController(this, tableMenu);
      this._tableControls.setup();
    }

    // Wire block-selection callbacks into the extension storage. The keymap
    // reads `editor.storage.blockKeyboardShortcuts.<fn>`, so mutate THAT
    // object: `extensionManager.extensions[i].storage` is the descriptor's,
    // a distinct instance the keymap never reads (2026-05-27: every storage
    // function was null at runtime, breaking Mod-Shift-Arrow movement).
    const kbStorage = (this._editor.storage as any).blockKeyboardShortcuts;
    if (kbStorage) {
      kbStorage.selectAtCursor = () => this._blockSelection.selectAtCursor();
      kbStorage.extendSelectionUp = () => this._blockSelection.extendSelectionUp();
      kbStorage.extendSelectionDown = () => this._blockSelection.extendSelectionDown();
      kbStorage.deleteSelected = () => this._blockSelection.deleteSelected();
      kbStorage.duplicateSelected = () => this._blockSelection.duplicateSelected();
      kbStorage.moveSelectedUp = () => this._blockSelection.moveSelectedUp();
      kbStorage.moveSelectedDown = () => this._blockSelection.moveSelectedDown();
      kbStorage.enterEditFirstSelected = () => this._blockSelection.enterEditFirstSelected();
      kbStorage.hasSelection = () => this._blockSelection.hasSelection;
    }

    // ── Click handler for inline math nodes (click-to-edit) ──
    // Link clicks prompt before leaving Parallx for the external browser.
    this._editorContainer.addEventListener('click', this._handleEditorLinkClick);
    this._saveDisposables.add({
      dispose: () => this._editorContainer?.removeEventListener('click', this._handleEditorLinkClick),
    });

    // Inline math nodes open their in-place editor on click.
    this._editorContainer.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest('.tiptap-math.latex');
      if (!target || !this._editor) return;
      e.preventDefault();
      e.stopPropagation();
      // Find ProseMirror position of the clicked node
      const pos = this._editor.view.posAtDOM(target, 0);
      const node = this._editor.state.doc.nodeAt(pos);
      if (node && node.type.name === 'inlineMath') {
        this._menuRegistry.showInlineMathEditor(pos, node.attrs.latex || '', target as HTMLElement);
      }
    });

    // Subscribe to save completion (Task 6.1)
    this._saveDisposables.add(
      this._dataService.onDidSavePage((event) => {
        if (event.pageId === this._pageId) {
          // Auto-save completed — no dirty tracking needed for canvas
        }
      }),
    );

    // Subscribe to page changes for bidirectional sync (Task 7.2)
    this._saveDisposables.add(
      this._dataService.onDidChangePage((event) => {
        this._pageChrome.syncBreadcrumbs(event);
        this._pageChrome.syncBacklinks(event);
        if (event.pageId !== this._pageId || !event.page) return;
        this._pageChrome.syncPageChange(event.page, event.changedFields);
        this._pageChrome.applyPageSettings();
      }),
    );

    // Reload editor content when an external consumer (sidebar) changed it
    this._saveDisposables.add(
      this._dataService.onRequestContentReload((reloadPageId) => {
        if (reloadPageId !== this._pageId) return;
        this._loadContent();
      }),
    );
    // A save of this page landed: that stored doc is now what the editor
    // matches, the base for merging the next reload (C16).
    this._saveDisposables.add(
      this._dataService.onDidSavePage((e) => {
        if (e.pageId !== this._pageId || !e.page?.content || !this._editor) return;
        if (this._initialContentLoaded) this._shown = e.page.content;
        const decoded = decodeCanvasContent(e.page.content);
        if (!decoded.unreadable) this._syncedBase = wrapUnknownContent(decoded.doc, this._editor.schema);
      }),
    );

    // A link to a block on this page, followed while it is open, shows it.
    this._saveDisposables.add(
      this._provider.registerRevealer(this._pageId, (blockId) => this._revealBlock(blockId)),
    );
    // The external ribbon's ⋯ opens the page menu (PageChromeController's); the ribbon goes back in the bar when the tab returns.
    this._saveDisposables.add(this._provider.registerPageMenuHandler(this._pageId, () => this._pageChrome.showPageMenu(), { pane: this._container, mount: (c) => this._pageChrome.mountRibbon(c) }));
    // Ctrl+Alt+P / command-driven PDF export routes to the active pane.
    this._saveDisposables.add(
      this._provider.registerPdfExportHandler(this._pageId, () => {
        void this._pageChrome.exportPdf();
      }),
    );
    // Commit-on-teardown: workspace switch / app close reloads the renderer
    // without disposing this pane, so register a commit the provider can await.
    this._saveDisposables.add(
      this._provider.registerCommitHandler(this._pageId, () => this._commitNow()),
    );

    this._initComplete = true;
    this._saveDisposables.add(mountPageStarts(this._editorContainer, { isEmpty: () => !!this._editor?.isEmpty, onChange: (fn) => { this._editor?.on('update', fn); return { dispose: () => { this._editor?.off('update', fn); } }; }, fill: (t) => { this._editor?.commands.setContent(t.buildDoc() as Parameters<Editor['commands']['setContent']>[0], { emitUpdate: true }); const now = (this._pageChrome?.currentPage?.title ?? '').trim(); if (!now || now === 'Untitled') void this._dataService.updatePage(this._pageId, { title: t.defaultTitle }); } })); // the row of starts under an empty page
    // Database-row pages show their database properties between the title and
    // the content (Notion parity: title → properties → body). Best-effort.
    const dbService = this._provider.databaseService;
    if (dbService && this._editorContainer && this._editor) {
      const editorDom = this._editor.view.dom as HTMLElement;
      const openMemberPage = (id: string): void => {
        void this._dataService.getPage(id).then((page) => {
          if (!page) return;
          void this._openEditor?.({
            typeId: dbService.isDatabase(id) ? 'database' : 'canvas',
            title: page.title || 'Untitled',
            icon: page.icon ?? undefined,
            instanceId: id,
          });
        });
      };
      const getPageMeta = async (): Promise<{ createdAt: string; updatedAt: string } | null> => {
        const page = await this._dataService.getPage(this._pageId);
        return page ? { createdAt: page.createdAt, updatedAt: page.updatedAt } : null;
      };
      // A page in no database hides its panel; the header then offers Add
      // Properties, which reveals it.
      let section: { reveal(): void } | null = null;
      const onHiddenChange = (hidden: boolean): void => {
        this._pageChrome?.setPropertiesReveal(hidden ? () => section?.reveal() : null);
      };
      import('./database/rowPropertiesSection.js')
        .then((m) => m.mountRowPropertiesSection(this._editorContainer!, this._pageId, dbService, editorDom, openMemberPage, getPageMeta, onHiddenChange))
        .then((d) => { if (d) { section = d; this._saveDisposables.add(d); } })
        .catch((err) => console.warn('[CanvasEditorPane] Row-properties section failed:', err));
    }

    // M66 Iter B — Listen for `parallx:canvas-reveal-block` events emitted
    // by the canvas link contract's open() handler. The contract dispatches
    // the event after openPageInEditor(); the pane filters by pageId so
    // only the right tab scrolls. Best-effort, non-fatal: a missing block
    // simply no-ops.
    const revealHandler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ pageId?: string; blockId?: string }>).detail;
      if (!detail || detail.pageId !== this._pageId || !detail.blockId) return;
      const wrapper = this._editorContainer;
      if (!wrapper) return;
      const el = wrapper.querySelector<HTMLElement>(`[data-id="${CSS.escape(detail.blockId)}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('parallx-link-highlight');
      window.setTimeout(() => el.classList.remove('parallx-link-highlight'), 2000);
    };
    window.addEventListener('parallx:canvas-reveal-block', revealHandler);
    this._saveDisposables.add({
      dispose: () => window.removeEventListener('parallx:canvas-reveal-block', revealHandler),
    });
  }

  // ══════════════════════════════════════════════════════════════════════════  // Content Loading
  // ══════════════════════════════════════════════════════════════════════════════

  // ══════════════════════════════════════════════════════════════════════════  // PageBlock <-> hierarchy reconciliation
  // ══════════════════════════════════════════════════════════════════════════════

  /**
   * Diff the current pageBlock set against the previous snapshot.  When the
   * user deletes a pageBlock, archive the linked page so it disappears from
   * the sidebar.  When the user undoes that or pastes the card back, restore
   * the page.  Keeps the visual layer (pageBlock cards) and the authoritative
   * layer (pages.parent_id + is_archived) coherent.
   */
  private _reconcilePageBlockHierarchy(editor: Editor, transaction?: { getMeta(key: string): unknown }): void {
    const current = linkedPageIds(editor.state.doc);
    const previous = this._pageBlockIds;

    const removed: string[] = [];
    for (const id of previous) if (!current.has(id)) removed.push(id);
    const added: string[] = [];
    for (const id of current) if (!previous.has(id)) added.push(id);

    // ALWAYS update the snapshot so future diffs are correct, even when
    // we skip the archive/restore side effects below. Without this, a
    // suppressed transaction would leave the snapshot stale and the
    // next legitimate edit would diff against a phantom baseline.
    this._pageBlockIds = current;

    // Cross-page move escape hatch. crossPageMovement sets this meta on
    // its mirror-delete dispatch so we don't archive a page that was
    // just relocated to another canvas — without this, dragging a
    // pageBlock between pages would silently archive the child page.
    if (transaction?.getMeta('canvas-cross-page-move')) return;

    for (const id of removed) {
      void this._dataService.archivePage(id).catch((err) => {
        console.warn(`[CanvasEditorPane] Failed to archive removed pageBlock target "${id}":`, err);
      });
    }

    for (const id of added) {
      void this._dataService.getPage(id).then((page) => {
        if (page?.isArchived) {
          return this._dataService.restorePage(id);
        }
        return undefined;
      }).catch((err) => {
        console.warn(`[CanvasEditorPane] Failed to restore re-added pageBlock target "${id}":`, err);
      });
    }
  }

  private async _loadContent(): Promise<void> {
    if (!this._editor || !this._pageId) return;

    // capture this call's generation. Each async await
    // below re-checks against `_loadGeneration` and bails if a newer
    // call has started, preventing a slow load from clobbering a fast
    // subsequent one.
    const generation = ++this._loadGeneration;
    const isCurrent = (): boolean =>
      !this._disposed && this._loadGeneration === generation && !!this._editor;

    // repair any pageBlock drift before loading content.
    // No-op when no orphan blocks exist (just one DB read + content scan).
    // Reconciliation does NOT fire its own reload event so we don't
    // re-enter this method; we're about to read the (now-repaired) page
    // below.
    try {
      const repaired = await this._dataService.reconcileParentBlockState(this._pageId);
      if (!isCurrent()) return;
      if (repaired > 0) {
        console.log(`[CanvasEditorPane] Reconciled ${repaired} orphan pageBlock(s) on page "${this._pageId}"`);
      }
    } catch (err) {
      console.warn('[CanvasEditorPane] reconcileParentBlockState failed:', err);
      if (!isCurrent()) return;
    }

    try {
      const page = await this._dataService.getPage(this._pageId);
      if (!isCurrent()) return;
      if (page && page.content) {
        this._suppressUpdate = true;
        try {
          const decoded = await this._dataService.decodePageContentForEditor(page);
          if (!isCurrent()) return;
          // Unreadable stored content: show the notice, read-only; the
          // service keeps the stored text untouched (C6).
          if (decoded.unreadable) this._editor!.setEditable(false, false);
          // Blocks and marks this build doesn't know load as placeholders and
          // save back as they were (C1) — instead of an empty page.
          const storedDoc = wrapUnknownContent(decoded.doc, this._editor!.schema);
          // A reload while edits still wait to save: keep the blocks the user
          // changed since the doc this editor last matched, take the rest
          // from storage, and save the merge (C16).
          let docForEditor = storedDoc;
          let mergedLocalEdits = false;
          // Only when the user did change something: the editor's own blank first line is no edit to keep.
          if (this._initialContentLoaded && this._syncedBase && !decoded.unreadable && pageEditChange(this._shown, editorContentForStorage(this._editor!))) {
            const merged = mergeLocalEdits(
              this._syncedBase as never,
              this._editor!.getJSON() as never,
              storedDoc as never,
            );
            docForEditor = merged.doc as typeof storedDoc;
            mergedLocalEdits = merged.changed;
          }
          this._syncedBase = decoded.unreadable ? null : storedDoc;
          // Reloads (external writers — AI tools, sidebar ops) apply SURGICALLY:
          // only the changed top-level blocks are replaced, so the user's
          // cursor/scroll/selection survive and nothing flickers. The changed
          // span is STREAMED in block-by-block (the live-typing effect) unless
          // the user is editing inside it. The full setContent rebuild is
          // reserved for the initial open and as the fallback when the surgical
          // path can't represent the change.
          const surgical = this._initialContentLoaded && !decoded.unreadable
            && await this._animateExternalDoc(docForEditor as { type: string; content?: unknown[] }, isCurrent);
          if (!isCurrent()) return;
          if (!surgical) {
            this._editor!.commands.setContent(docForEditor);
          }
          this._shown = mergedLocalEdits ? asEditorWouldStore(storedDoc, this._editor!.schema) : editorContentForStorage(this._editor!);
          if (mergedLocalEdits) {
            this._dataService.scheduleContentSave(this._pageId, editorContentForStorage(this._editor!), this._shown);
          }
          if (decoded.recovered) {
            console.warn(`[CanvasEditorPane] Recovered and normalized content for page "${this._pageId}"`);
          }
          // Seed the pageBlock snapshot so onTransaction diffs against the
          // freshly loaded doc, not whatever was there before. M77 Phase
          // 8.4 — assigned together with the load completion so no
          // transaction observes an empty snapshot.
          this._pageBlockIds = linkedPageIds(this._editor!.state.doc);
        } finally {
          // Only the current generation clears suppress — otherwise a superseded
          // reload's finally could un-suppress mid-animation of a newer reload,
          // letting a PARTIAL doc auto-save (DB corruption).
          if (this._loadGeneration === generation) this._suppressUpdate = false;
        }
      } else {
        // New / empty page: the editor doc is whatever TipTap created by
        // default (an empty paragraph).  Seed the snapshot from that doc so
        // any subsequent docChanged diff is well-defined.
        this._pageBlockIds = linkedPageIds(this._editor.state.doc);
        this._shown = editorContentForStorage(this._editor!);
      }
      // Mark that the snapshot is now valid (regardless of whether content
      // existed) — safe to enable reconciler.
      this._initialContentLoaded = true;
      // Opened from a link to a block: show that block.
      const reveal = this._provider.takePendingReveal(this._pageId);
      if (reveal) requestAnimationFrame(() => this._revealBlock(reveal));
    } catch (err) {
      if (this._loadGeneration === generation) this._suppressUpdate = false;
      if (!isCurrent()) return;
      console.error(`[CanvasEditorPane] Failed to load page "${this._pageId}":`, err);
    }
  }

  /**
   * Surgically reconcile the live editor with an externally written doc (AI
   * tools, sidebar ops) — the live co-authoring core. Instead of rebuilding the
   * whole document (which resets cursor/scroll/selection and flickers), diff the
   * top-level blocks by content/UniqueID, and replace only the changed span in
   * ONE history-free transaction, mapping the user's selection through it.
   *
   * Focused-block protection: when the user's cursor sits INSIDE the changed
   * span and the editor has focus, their block is kept verbatim while the
   * incoming doc still has it; everything around it still updates (see
   * externalDocApply.ts).
   *
   * Returns false when the change can't be applied surgically (schema mismatch,
   * unexpected shape) — the caller falls back to a full setContent.
   */
  private _applyExternalDoc(newDocJson: { type: string; content?: unknown[] }): boolean {
    const editor = this._editor;
    if (!editor) return false;
    try {
      return applyExternalDoc(editor.view, newDocJson);
    } catch (err) {
      // Schema mismatch / unexpected shape — let the caller do a full reload.
      console.warn(`[CanvasEditorPane] Surgical apply failed for "${this._pageId}", falling back to full reload:`, err);
      return false;
    }
  }

  /**
   * Live-typing variant of _applyExternalDoc: STREAMS the changed top-level span
   * in block-by-block so the user watches the AI write — this is what makes every
   * content edit (create/edit_page in any mode, edit_block, insert_block) appear
   * to type itself, since they all flow through here on reload.
   *
   * Falls back to the instant _applyExternalDoc when the user's cursor is inside
   * the changed span (never type over them), when the shape is unexpected, or
   * when a newer reload supersedes this one. Runs under the caller's
   * _suppressUpdate, so the per-block transactions never trigger a save — the DB
   * already holds the final content; this only animates the reveal.
   */
  private async _animateExternalDoc(
    newDocJson: { type: string; content?: unknown[] },
    isCurrent: () => boolean,
  ): Promise<boolean> {
    const editor = this._editor;
    if (!editor) return false;
    // Was this reload Chat's page tool? Only then do the marks and the
    // Keep/Undo bar appear; sidebar ops and other writers just stream in.
    const aiEdit = this._provider.takeAiEdit(this._pageId);
    try {
      const view = editor.view;
      const state = view.state;
      const oldChildren = ((state.doc.toJSON() as { content?: unknown[] }).content ?? []);
      const newChildren = (newDocJson.content ?? []);
      if (newChildren.length === 0) return false; // empty doc → let setContent normalize
      const diff = diffTopLevel(oldChildren, newChildren);
      if (!diff) return true; // identical — nothing to apply

      // Don't type over the user: if their cursor is inside the changed span,
      // apply instantly with the focus-protected path instead of animating.
      const sel = state.selection;
      const cursorBlock = sel.$from.depth > 0 ? sel.$from.index(0) : -1;
      if (view.hasFocus() && cursorBlock >= diff.start && cursorBlock < diff.oldEnd) {
        if (aiEdit) this._endAiReview();
        return this._applyExternalDoc(newDocJson);
      }

      const posOf = (doc: typeof state.doc, index: number): number => {
        let p = 0; for (let i = 0; i < index; i++) p += doc.child(i).nodeSize; return p;
      };
      let from = posOf(state.doc, diff.start);
      let to = posOf(state.doc, Math.min(diff.oldEnd, state.doc.childCount));

      const oldSpan = oldChildren.slice(diff.start, diff.oldEnd);
      const newSpan = newChildren.slice(diff.start, diff.newEnd);
      const parsed = newSpan.map((j) => { try { return view.state.schema.nodeFromJSON(j); } catch { return null; } });
      // Compare schema-normalized JSON: the stored doc can omit default attrs
      // the editor fills in, which would make every block look rewritten.
      const marks = aiEdit
        ? classifySpan(oldSpan, parsed.map((n, i) => (n ? n.toJSON() : newSpan[i])))
        : null;
      const items = parsed
        .map((node, i) => ({ node, kind: marks?.kinds[i] ?? null, before: marks?.before[i] }))
        .filter((it): it is { node: NonNullable<typeof it.node>; kind: 'added' | 'changed' | null; before: string | undefined } => !!it.node);
      const still = typeof window.matchMedia !== 'function' || motionReduced();

      if (aiEdit) {
        this._endAiReview();
        this._showAiStatus('writing');
        this._setTabAiWriting(true);
      }
      this._editorContainer?.classList.add('canvas-ai-writing');
      try {
        // Blocks on their way out are struck through for a moment first, so a
        // removal is something you see rather than something you notice later.
        if (marks && marks.removed.length && !still) {
          const out: IAiEditMark[] = [];
          let firstAt = -1;
          for (const i of marks.removed) {
            const child = state.doc.child(diff.start + i);
            const id = (child.attrs as { id?: unknown }).id;
            if (typeof id !== 'string' || !id) continue;
            out.push({ id, kind: 'removing' });
            if (firstAt < 0) firstAt = posOf(state.doc, diff.start + i);
          }
          view.dispatch(setAiEditMarks(state.tr, { add: out }).setMeta('addToHistory', false));
          try {
            const dom = firstAt >= 0 ? view.nodeDOM(firstAt) : null;
            if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'nearest' });
          } catch { /* best effort */ }
          await new Promise((r) => setTimeout(r, 560));
          if (this._disposed || !isCurrent()) return false;
          // The user typed meanwhile: the doc no longer matches the diff.
          if (!view.state.doc.eq(state.doc)) {
            view.dispatch(setAiEditMarks(view.state.tr, { clear: true }).setMeta('addToHistory', false));
            return this._applyExternalDoc(newDocJson);
          }
          from = posOf(view.state.doc, diff.start);
          to = posOf(view.state.doc, Math.min(diff.oldEnd, view.state.doc.childCount));
        }

        const markOf = (it: typeof items[number]): IAiEditMark[] => {
          const id = (it.node.attrs as { id?: unknown }).id;
          return it.kind && typeof id === 'string' && id ? [{ id, kind: it.kind, before: it.before }] : [];
        };

        // Pure removal (no new blocks): just delete the span.
        if (items.length === 0) {
          if (to > from) {
            const del = view.state.tr.delete(from, to);
            del.setMeta('addToHistory', false).setMeta('canvasExternalApply', true);
            if (marks) setAiEditMarks(del, { add: [], span: { from, to: from } });
            view.dispatch(del);
          }
          if (marks) this._openAiReview(oldSpan, marks);
          return true;
        }

        // Swap the whole old span for the FIRST new block in one transaction (so
        // the doc is never momentarily empty — ProseMirror's schema requires ≥1
        // block), then TYPE the remaining blocks in one at a time. ProseMirror
        // maps a selection outside the span through each transaction, so a cursor
        // elsewhere stays put.
        const first = view.state.tr.replaceWith(from, to, items[0].node);
        first.setMeta('addToHistory', false).setMeta('canvasExternalApply', true);
        let insertPos = from + items[0].node.nodeSize;
        if (marks) setAiEditMarks(first, { add: markOf(items[0]), span: { from, to: insertPos } });
        view.dispatch(first);
        const per = Math.max(18, Math.min(80, Math.floor(1900 / Math.max(1, items.length))));
        for (let i = 1; i < items.length; i++) {
          await new Promise((r) => setTimeout(r, per));
          if (this._disposed || !isCurrent()) return false;
          const it = items[i];
          const tr = view.state.tr.insert(insertPos, it.node);
          tr.setMeta('addToHistory', false).setMeta('canvasExternalApply', true);
          if (marks) setAiEditMarks(tr, { add: markOf(it), span: { from, to: insertPos + it.node.nodeSize } });
          view.dispatch(tr);
          insertPos += it.node.nodeSize;
          // Keep the growing edit in view without disturbing the user's selection.
          try {
            const at = view.domAtPos(Math.min(insertPos, view.state.doc.content.size));
            const el = (at.node.nodeType === 1 ? at.node : at.node.parentElement) as HTMLElement | null;
            el?.scrollIntoView({ block: 'nearest' });
          } catch { /* best effort */ }
        }
        if (marks) this._openAiReview(oldSpan, marks);
        return true;
      } finally {
        this._editorContainer?.classList.remove('canvas-ai-writing');
        if (aiEdit && !this._aiReview) this._hideAiStatus();
        if (aiEdit) this._setTabAiWriting(false);
      }
    } catch (err) {
      console.warn(`[CanvasEditorPane] Stream-apply failed for "${this._pageId}", falling back:`, err);
      if (aiEdit) this._endAiReview();
      try { return this._applyExternalDoc(newDocJson); } catch { return false; }
    }
  }

  // ── Reviewing an AI edit: Keep or Undo ──
  //
  // One floating element at the foot of the page. While Chat writes it reads
  // "Chat is editing this page"; when the edit lands it grows into the review
  // bar with what changed and Undo / Keep. Undo puts the old blocks back as an
  // ordinary edit (saved, and itself undoable); Ctrl+Z does the same while
  // the page is still exactly as Chat left it.

  private _aiStatusEl: HTMLElement | null = null;
  private _tabAiTimer: ReturnType<typeof setTimeout> | null = null;

  /** The tab's AI dot: on while Chat writes, lingering a moment after. */
  private _setTabAiWriting(on: boolean): void {
    const input = this._input as { setAiWriting?(on: boolean): void } | undefined;
    if (this._tabAiTimer) { clearTimeout(this._tabAiTimer); this._tabAiTimer = null; }
    if (on) { input?.setAiWriting?.(true); return; }
    this._tabAiTimer = setTimeout(() => { this._tabAiTimer = null; input?.setAiWriting?.(false); }, 1200);
  }
  private _aiReview: { oldSpan: readonly unknown[]; doc: import('@tiptap/pm/model').Node; onKey: (e: KeyboardEvent) => void } | null = null;

  private _showAiStatus(mode: 'writing' | 'review', title = '', hint = ''): HTMLElement {
    let root = this._aiStatusEl;
    if (!root) {
      if (getComputedStyle(this._container).position === 'static') this._container.style.position = 'relative';
      root = $('div.canvas-ai-review');
      root.setAttribute('role', 'status');
      this._container.appendChild(root);
      this._aiStatusEl = root;
    }
    root.classList.remove('canvas-ai-review--leaving');
    root.classList.toggle('canvas-ai-review--writing', mode === 'writing');
    root.replaceChildren();
    if (mode === 'writing') {
      root.appendChild($('span.canvas-ai-review__dot'));
      root.appendChild(document.createTextNode('Chat is editing this page'));
      return root;
    }
    const text = $('div.canvas-ai-review__text');
    const t = $('div.canvas-ai-review__title'); t.textContent = title;
    const h = $('div.canvas-ai-review__hint'); h.textContent = hint;
    text.append(t, h);
    root.appendChild(text);
    return root;
  }

  private _hideAiStatus(): void {
    const root = this._aiStatusEl;
    if (!root) return;
    this._aiStatusEl = null;
    root.classList.add('canvas-ai-review--leaving');
    setTimeout(() => root.remove(), 200);
  }

  private _openAiReview(oldSpan: readonly unknown[], marks: ISpanClassification): void {
    const view = this._editor?.view;
    if (!view || this._disposed) return;
    const added = marks.kinds.filter((k) => k === 'added').length;
    const changed = marks.kinds.filter((k) => k === 'changed').length;
    const removed = marks.removed.length;
    const total = added + changed + removed;
    if (total === 0) { this._hideAiStatus(); return; }
    const parts: string[] = [];
    if (added) parts.push(`${added} added`);
    if (changed) parts.push(`${changed} rewritten`);
    if (removed) parts.push(`${removed} removed`);
    const hint = `${parts.join(' · ')}.${changed ? ' Hover a blue mark for the old text.' : ''}`;
    const root = this._showAiStatus('review', `Chat changed ${total} block${total === 1 ? '' : 's'}`, hint);
    createButton(root, { id: 'canvas.aiReview.undo', label: 'Undo', icon: 'undo-2', kind: 'secondary', size: 'sm', title: 'Put the page back the way it was (Ctrl+Z)', onClick: () => this._undoAiEdit() });
    createButton(root, { id: 'canvas.aiReview.keep', label: 'Keep', icon: 'check', kind: 'primary', size: 'sm', onClick: () => this._endAiReview() });

    const onKey = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      const v = this._editor?.view;
      if (!v || !this._aiReview || !v.state.doc.eq(this._aiReview.doc)) return;
      e.preventDefault();
      e.stopPropagation();
      this._undoAiEdit();
    };
    this._editorContainer?.addEventListener('keydown', onKey, true);
    this._aiReview = { oldSpan, doc: view.state.doc, onKey };
  }

  /** Keep: the marks go, the bar goes. Also how a review ends when anything
   *  supersedes it (a newer edit, closing the page). */
  private _endAiReview(): void {
    const review = this._aiReview;
    this._aiReview = null;
    if (review) this._editorContainer?.removeEventListener('keydown', review.onKey, true);
    const view = this._editor?.view;
    if (view && !view.isDestroyed && getAiEditSpan(view.state)) {
      view.dispatch(setAiEditMarks(view.state.tr, { clear: true }).setMeta('addToHistory', false));
    }
    this._hideAiStatus();
  }

  private _undoAiEdit(): void {
    const review = this._aiReview;
    const view = this._editor?.view;
    if (!review || !view) return;
    const span = getAiEditSpan(view.state);
    if (span) {
      try {
        const schema = view.state.schema;
        const nodes = review.oldSpan.map((j) => schema.nodeFromJSON(j));
        // When the edit ran to the end of the page, take the end with it, so
        // the empty line the editor keeps at the foot isn't doubled.
        const doc = view.state.doc;
        let onlyEmptyAfter = true;
        doc.forEach((child, offset) => {
          if (offset >= span.to && (child.type.name !== 'paragraph' || child.content.size > 0)) onlyEmptyAfter = false;
        });
        const to = onlyEmptyAfter ? doc.content.size : span.to;
        // A page is never left with no blocks at all.
        if (nodes.length === 0 && span.from === 0 && to >= doc.content.size) {
          nodes.push(schema.nodes['paragraph'].create());
        }
        const tr = view.state.tr.replaceWith(span.from, to, nodes);
        view.dispatch(setAiEditMarks(tr, { clear: true }));
      } catch (err) {
        console.warn(`[CanvasEditorPane] Undo of the AI edit failed for "${this._pageId}":`, err);
      }
    }
    this._endAiReview();
  }

  // ══════════════════════════════════════════════════════════════════════════════  // Dispose
  // ══════════════════════════════════════════════════════════════════════════

  /** Flush + persist the editor's CURRENT content as the page's latest version
   *  and checkpoint it — the same guarantee dispose() gives on page close, but
   *  callable on teardown (workspace switch / app close) while the editor is
   *  still alive. The blank-guard in commitPageClose protects a never-loaded
   *  pane from wiping a populated page. */
  private async _commitNow(): Promise<void> {
    if (!this._pageId) return;
    commitOpenEditors(this._editor);
    const finalJson = (this._editor && this._initialContentLoaded)
      ? editorContentForStorage(this._editor)
      : undefined;
    await this._dataService.commitPageClose(this._pageId, finalJson, this._shown);
  }

  get mirrorPageId(): string | null { return this._pageId || null; }

  /**
   * Another editor of this page changed it: apply the same doc here, history
   * free and without saving it again (that editor saves).  Without this, two
   * panes on one page were two documents, and the later save erased the other
   * pane's edits (C5).
   */
  applyMirroredDoc(docJson: unknown): void {
    if (this._disposed || !this._editor || !this._initialContentLoaded) return;
    const json = docJson as { type: string; content?: unknown[] };
    this._suppressUpdate = true;
    try {
      if (!this._applyExternalDoc(json)) this._editor.commands.setContent(json as any);
      this._pageBlockIds = linkedPageIds(this._editor.state.doc);
    } finally {
      this._suppressUpdate = false;
    }
  }

  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this._leaveMirror?.();
    this._leaveMirror = null;

    this._aiStatusEl?.remove();
    this._aiStatusEl = null;
    if (this._tabAiTimer) clearTimeout(this._tabAiTimer);
    (this._input as { setAiWriting?(on: boolean): void } | undefined)?.setAiWriting?.(false);
    if (this._aiReview) this._editorContainer?.removeEventListener('keydown', this._aiReview.onKey, true);
    this._aiReview = null;
    this._menuRegistry?.hideAll();
    this._blockHandles?.hide();
    this._blockSelection?.clear();
    this._pageChrome?.dismissPopups();

    // on close, commit the editor's final content as the page's LATEST
    // version and snapshot it into version history ("what you closed with is
    // saved"). getJSON is captured synchronously here, before the editor is
    // destroyed below; commitPageClose then flushes any pending debounced save,
    // persists this doc (blank-guarded so a stale/never-loaded pane can't blank
    // a populated page), and checkpoints it. _initialContentLoaded gates the
    // doc so a pane that never loaded content hands over nothing to persist.
    if (this._pageId) {
      commitOpenEditors(this._editor);
      const finalJson = (this._editor && this._initialContentLoaded)
        ? editorContentForStorage(this._editor)
        : undefined;
      void this._dataService.commitPageClose(this._pageId, finalJson, this._shown).catch((err) => {
        console.warn(`[CanvasEditorPane] Failed to commit page close for "${this._pageId}":`, err);
      });
    }

    this._blockHandles?.dispose();
    this._blockSelection?.dispose();
    this._blockMarquee?.dispose();
    this._blockClipboard?.dispose();
    this._tableControls?.dispose();


    // Dispose save-state subscriptions
    this._saveDisposables.dispose();

    if (this._editor) {
      this._editor.destroy();
      this._editor = null;
    }

    if (this._editorContainer) {
      this._editorContainer.remove();
      this._editorContainer = null;
    }

    this._menuRegistry?.dispose(); // disposes all menus (slash, bubble, blockAction, inlineMath, etc.)
    this._pageChrome?.dispose();
  }
}
