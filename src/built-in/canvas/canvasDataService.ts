// canvasDataService.ts — renderer-side page CRUD + auto-save for Canvas
//
// Wraps window.parallxElectron.database.* IPC calls into a typed,
// event-driven API. Provides page CRUD, tree assembly, move/reorder,
// debounced content auto-save, and change notifications.
//
// No direct IPC calls from UI components — everything goes through
// this service.

import { Disposable } from '../../platform/lifecycle.js';
import { Emitter, Event } from '../../platform/events.js';
import {
  type IPage,
  type IPageTreeNode,
  type ICanvasDataService,
  type PageChangeEvent,
  type PageUpdateField,
  type PageMutationField,
  type PageUpdateData,
  type CrossPageMoveParams,
  type SaveStateEvent,
  type IPageRevision,
  type IPageRevisionContent,
  type RevisionSource,
  type IPageSummary,
  type IPageSummaryTreeNode,
  PageChangeKind,
  SaveStateKind,
} from './canvasTypes.js';
import { getGlobalSettingsRegistry } from '../../services/settingsRegistryService.js';
import { getWorkspaceDefaultFontId } from './config/fontRegistry.js';
import {
  CURRENT_CANVAS_CONTENT_SCHEMA_VERSION,
  decodeCanvasContent,
  encodeCanvasContentFromDoc,
  normalizeCanvasContentForStorage,
  isUnreadableCanvasContent,
} from './contentSchema.js';
import { pageEditChange, samePage } from './pageEditChange.js';
import { wouldBlank } from './blankGuard.js';
import { unwrapUnknownContent } from './unknownContent.js'; import { pageLinkForms } from './pageLinks.js';

// SaveStateKind / SaveStateEvent moved to canvasTypes.ts
// so consumers can subscribe via ICanvasDataService without coupling to
// this concrete class. Re-exported for backwards compatibility with
// existing imports (main.ts, tests).
export { SaveStateKind } from './canvasTypes.js';
export type { SaveStateEvent } from './canvasTypes.js';

// ─── Version-history settings (registered in chat/main.ts — keep keys in sync) ──
const VERSION_HISTORY_MAX_KEY = 'canvas.versionHistory.maxPerPage';
const VERSION_HISTORY_INTERVAL_KEY = 'canvas.versionHistory.intervalMinutes';
const DEFAULT_VERSION_HISTORY_MAX = 50;
const DEFAULT_VERSION_HISTORY_INTERVAL_MIN = 5;

// ─── Database Bridge Type ────────────────────────────────────────────────────

interface DatabaseBridge {
  run(sql: string, params?: unknown[]): Promise<{ error: { code: string; message: string } | null; changes?: number; lastInsertRowid?: number }>;
  get(sql: string, params?: unknown[]): Promise<{ error: { code: string; message: string } | null; row?: Record<string, unknown> | null }>;
  all(sql: string, params?: unknown[]): Promise<{ error: { code: string; message: string } | null; rows?: Record<string, unknown>[] }>;
  runTransaction(operations: { type: 'run' | 'get' | 'all'; sql: string; params?: unknown[]; expectChanges?: boolean }[]): Promise<{ error: { code: string; message: string } | null; results?: unknown[] }>;
}

// ─── Row → IPage mapping ────────────────────────────────────────────────────

/** @internal Exported for testing — converts a raw database row to an IPage. */
/** Pages that hold synced-block content: never listed as pages. */
const SYNCED_CONTENT_PAGES = 'SELECT page_id FROM synced_blocks';

/**
 * The page columns a list or tree needs: every column but `content`, named
 * one by one so a `SELECT` with them never drags page bodies through IPC.
 */
export const PAGE_SUMMARY_COLUMNS =
  'id, parent_id, title, icon, content_schema_version, revision, sort_order, is_archived, '
  + 'cover_url, cover_y_offset, font_family, full_width, small_text, is_locked, is_favorited, '
  + 'created_at, updated_at';

/** Convert a row read with `PAGE_SUMMARY_COLUMNS` to a page without its body. */
export function rowToPageSummary(row: Record<string, unknown>): IPageSummary {
  return {
    id: row.id as string,
    parentId: (row.parent_id as string) ?? null,
    title: row.title as string,
    icon: (row.icon as string) ?? null,
    contentSchemaVersion: (row.content_schema_version as number) ?? CURRENT_CANVAS_CONTENT_SCHEMA_VERSION,
    revision: (row.revision as number) ?? 1,
    sortOrder: row.sort_order as number,
    isArchived: !!(row.is_archived as number),
    coverUrl: (row.cover_url as string) ?? null,
    coverYOffset: (row.cover_y_offset as number) ?? 0.5,
    fontFamily: (row.font_family as string) ?? 'default',
    fullWidth: !!(row.full_width as number),
    smallText: !!(row.small_text as number),
    isLocked: !!(row.is_locked as number),
    isFavorited: !!(row.is_favorited as number),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

/** Convert a full row (`SELECT *`) to a page with its body. */
export function rowToPage(row: Record<string, unknown>): IPage {
  return { ...rowToPageSummary(row), content: row.content as string };
}

/** A page of either shape with its children, as `_assembleTree` builds it. */
type TreeNodeOf<T extends IPageSummary> = T & { children: TreeNodeOf<T>[] };

// ─── CanvasDataService ───────────────────────────────────────────────────────

/**
 * Renderer-side data service for Canvas pages.
 *
 * All database access goes through IPC to the main process. This service
 * provides typed methods, change events, and debounced auto-save.
 */
export class CanvasDataService extends Disposable implements ICanvasDataService {

  // ── Events ──

  private readonly _onDidChangePage = this._register(new Emitter<PageChangeEvent>());
  readonly onDidChangePage: Event<PageChangeEvent> = this._onDidChangePage.event;

  /** Fires after an auto-save flush completes for a specific page. */
  // onDidSavePage now carries the saved page object so
  // listeners (indexing scheduler etc.) don't need to redo a getPage.
  private readonly _onDidSavePage = this._register(new Emitter<import('./canvasTypes.js').PageSaveEvent>());
  readonly onDidSavePage: Event<import('./canvasTypes.js').PageSaveEvent> = this._onDidSavePage.event;

  /** A page's content changed in a way a person would call an edit, and who did it. */
  private readonly _onDidEditPage = this._register(new Emitter<import('./canvasTypes.js').PageEditEvent>());
  readonly onDidEditPage: Event<import('./canvasTypes.js').PageEditEvent> = this._onDidEditPage.event;

  /** Fires when save lifecycle state changes (pending/flushing/saved/failed). */
  private readonly _onDidChangeSaveState = this._register(new Emitter<SaveStateEvent>());
  readonly onDidChangeSaveState: Event<SaveStateEvent> = this._onDidChangeSaveState.event;

  /** Fires when an external consumer changed a page's content and open editors should reload. */
  private readonly _onRequestContentReload = this._register(new Emitter<string>());
  readonly onRequestContentReload: Event<string> = this._onRequestContentReload.event;

  fireContentReload(pageId: string): void {
    this._onRequestContentReload.fire(pageId);
  }

  /**
   * Notify the service that an external writer (e.g. AI chat tools writing
   * directly via raw SQL) mutated a page. Re-reads the page and fires
   * `onDidChangePage` so the sidebar / index / other listeners refresh.
   * For `kind === 'updated'` also signals open editors to reload content.
   */
  async notifyExternalPageMutation(pageId: string, kind: 'created' | 'updated' | 'deleted'): Promise<void> {
    if (kind === 'deleted') {
      this._onDidChangePage.fire({ kind: PageChangeKind.Deleted, pageId });
      return;
    }
    let page: IPage | null = null;
    try {
      page = await this.getPage(pageId);
    } catch (err) {
      console.warn('[CanvasDataService] notifyExternalPageMutation: getPage failed for', pageId, err);
    }
    if (!page) return;
    this._onDidChangePage.fire({
      kind: kind === 'created' ? PageChangeKind.Created : PageChangeKind.Updated,
      pageId,
      page,
    });
    if (kind === 'updated') {
      // Version history: AI tools write content via raw SQL (bypassing
      // updatePage) and announce it here. Checkpoint the AI's result
      // immediately so it always lands in history — not only on the interval
      // tick, which a quick page close would miss. _captureRevision dedupes,
      // so a repeat with identical content is a no-op.
      this._dirtyPages.set(pageId, 'ai');
      try {
        await this._captureRevision(pageId, 'ai', this._maxRevisionsPerPage());
        this._dirtyPages.delete(pageId);
      } catch (err) {
        console.warn('[CanvasDataService] AI-edit checkpoint failed for', pageId, err);
      }
      this._onRequestContentReload.fire(pageId);
    }
  }

  // ── Auto-save debounce state ──

  /** Per-page debounce timers for content auto-save.
   * `schemaVersion` is captured alongside the content so the coalesce-by-equality
   * check (scheduleContentSave) doesn't drop a schedule that differs only in
   * schema version.
   * `baseContent` is the last-known stored content at schedule time — the state
   * the editor's edit is based on. If a DIFFERENT writer (an AI tool streaming a
   * page, a sidebar merge) commits new content before this debounce fires, the
   * queued doc is stale and must not clobber the newer content (_pendingSaveIsStale). */
  private readonly _pendingSaves = new Map<string, { timer: ReturnType<typeof setTimeout>; content: string; schemaVersion: number; expectedRevision?: number; baseContent?: string; shown?: string }>();

  /** Per-page retry state for failed auto-saves (exponential backoff). */
  private readonly _retryQueue = new Map<string, { timer: ReturnType<typeof setTimeout>; content: string; retries: number; expectedRevision?: number }>();

  /** Max retry attempts before giving up. */
  private static readonly MAX_RETRIES = 3;
  /** Base delay for retry backoff in ms (doubles each retry: 1s, 2s, 4s). */
  private static readonly RETRY_BASE_MS = 1000;

  /** Last known committed revision per page. */
  private readonly _knownRevisions = new Map<string, number>();

  /**
   * One in-flight write per page. Title (300 ms debounce), body (500 ms),
   * icon, cover and settings writes all bump the row's revision, and two of
   * them overlapping used to read the same revision, race, and have the
   * loser fail its optimistic check. That surfaced as "This page was changed
   * elsewhere" while the user was the only writer, with a Reload button that
   * would have discarded their own keystrokes.
   */
  private readonly _pageWriteChain = new Map<string, Promise<unknown>>();

  private _enqueuePageWrite<T>(pageId: string, write: () => Promise<T>): Promise<T> {
    const prev = this._pageWriteChain.get(pageId) ?? Promise.resolve();
    const next = prev.then(write, write);
    this._pageWriteChain.set(pageId, next);
    const settle = () => {
      if (this._pageWriteChain.get(pageId) === next) this._pageWriteChain.delete(pageId);
    };
    next.then(settle, settle);
    return next;
  }

  /** Last known committed stored content per page. */
  private readonly _knownStoredContent = new Map<string, string>();

  /** Debounce interval in ms. */
  private readonly _autoSaveMs: number;

  // ── Version-history checkpoint state ──
  /** Pages edited since their last checkpoint → captured on the interval tick.
   *  Value is the source to attribute the next checkpoint to. */
  private readonly _dirtyPages = new Map<string, RevisionSource>();
  private _checkpointTimer: ReturnType<typeof setInterval> | null = null;

  constructor(autoSaveMs = 500) {
    super();
    this._autoSaveMs = autoSaveMs;

    // Version history: checkpoint changed pages on a fixed interval (read from
    // settings with a fallback; registry may not be wired yet at construct).
    const intervalMs = Math.max(1, this._readSettingNumber(VERSION_HISTORY_INTERVAL_KEY, DEFAULT_VERSION_HISTORY_INTERVAL_MIN)) * 60_000;
    this._checkpointTimer = setInterval(() => { void this._checkpointDirtyPages(); }, intervalMs);
  }

  // ── Bridge accessor ──

  /** Injected at activation: the IDatabaseService tool bridge, so writes
   *  land on the unified data stream. Raw preload bridge stays as the
   *  fallback (tests, pre-DI construction). */
  private _attachedDb: DatabaseBridge | undefined;
  attachDatabase(bridge: DatabaseBridge): void { this._attachedDb = bridge; }

  private get _db(): DatabaseBridge {
    if (this._attachedDb) return this._attachedDb;
    const electron = (window as any).parallxElectron;
    if (!electron?.database) {
      throw new Error('[CanvasDataService] window.parallxElectron.database not available');
    }
    return electron.database;
  }

  private _rememberPageState(page: IPage): IPage {
    this._knownRevisions.set(page.id, page.revision);
    this._knownStoredContent.set(page.id, page.content);
    return page;
  }

  private _getChangedFields(updates: PageUpdateData): PageUpdateField[] {
    const changedFields: PageUpdateField[] = [];

    if (updates.title !== undefined) changedFields.push('title');
    if (updates.icon !== undefined) changedFields.push('icon');
    if (updates.content !== undefined) changedFields.push('content', 'contentSchemaVersion');
    if (updates.contentSchemaVersion !== undefined && updates.content === undefined) changedFields.push('contentSchemaVersion');
    if (updates.coverUrl !== undefined) changedFields.push('coverUrl');
    if (updates.coverYOffset !== undefined) changedFields.push('coverYOffset');
    if (updates.fontFamily !== undefined) changedFields.push('fontFamily');
    if (updates.fullWidth !== undefined) changedFields.push('fullWidth');
    if (updates.smallText !== undefined) changedFields.push('smallText');
    if (updates.isLocked !== undefined) changedFields.push('isLocked');
    if (updates.isFavorited !== undefined) changedFields.push('isFavorited');

    return changedFields;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Page CRUD
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Create a new page.
   *
   * @param parentId — parent page ID, or undefined/null for root level
   * @param title — page title (defaults to 'Untitled')
   * @returns the created page
   */
  async createPage(parentId?: string | null, title?: string): Promise<IPage> {
    const id = crypto.randomUUID();
    const parent = parentId ?? null;
    const pageTitle = title || 'Untitled';

    // Calculate sort order: max sibling sort_order + 1
    const maxResult = await this._db.get(
      parent === null
        ? 'SELECT MAX(sort_order) as max_sort FROM pages WHERE parent_id IS NULL'
        : 'SELECT MAX(sort_order) as max_sort FROM pages WHERE parent_id = ?',
      parent === null ? [] : [parent],
    );
    if (maxResult.error) throw new Error(maxResult.error.message);
    const sortOrder = ((maxResult.row?.max_sort as number) ?? 0) + 1;

    const initialContent = encodeCanvasContentFromDoc({ type: 'doc', content: [{ type: 'paragraph' }] });

    const fontFamily = getWorkspaceDefaultFontId();
    const result = await this._db.run(
      `INSERT INTO pages (id, parent_id, title, content, content_schema_version, sort_order, font_family) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, parent, pageTitle, initialContent.storedContent, initialContent.schemaVersion, sortOrder, fontFamily],
    );
    if (result.error) throw new Error(result.error.message);

    const page = await this.getPage(id);
    if (!page) throw new Error(`[CanvasDataService] Created page "${id}" not found after insert`);

    this._onDidChangePage.fire({ kind: PageChangeKind.Created, pageId: id, page });
    return page;
  }

  /**
   * Fetch a single page by ID. Returns null if not found.
   */
  async getPage(pageId: string): Promise<IPage | null> {
    const result = await this._db.get('SELECT * FROM pages WHERE id = ?', [pageId]);
    if (result.error) throw new Error(result.error.message);
    const page = result.row ? rowToPage(result.row) : null;
    if (page) {
      this._rememberPageState(page);
    }
    return page;
  }

  /**
   * Get all root-level pages (parent_id IS NULL), ordered by sort_order.
   */
  async getRootPages(): Promise<IPage[]> {
    const result = await this._db.all(
      'SELECT * FROM pages WHERE parent_id IS NULL AND is_archived = 0 ORDER BY sort_order',
    );
    if (result.error) throw new Error(result.error.message);
    return (result.rows ?? []).map(rowToPage);
  }

  /**
   * Get child pages of a parent, ordered by sort_order.
   */
  async getChildren(parentId: string): Promise<IPage[]> {
    const result = await this._db.all(
      'SELECT * FROM pages WHERE parent_id = ? AND is_archived = 0 ORDER BY sort_order',
      [parentId],
    );
    if (result.error) throw new Error(result.error.message);
    return (result.rows ?? []).map(rowToPage);
  }

  /**
   * Get the full page tree assembled from flat rows.
   * Returns root-level nodes with children recursively populated.
   */
  async getPageTree(): Promise<IPageTreeNode[]> {
    const result = await this._db.all(
      'SELECT * FROM pages WHERE is_archived = 0 ORDER BY sort_order',
    );
    if (result.error) throw new Error(result.error.message);
    return this._treeWithoutInternalPages((result.rows ?? []).map(rowToPage));
  }

  async getPageSummaryTree(): Promise<IPageSummaryTreeNode[]> {
    const result = await this._db.all(
      `SELECT ${PAGE_SUMMARY_COLUMNS} FROM pages WHERE is_archived = 0 ORDER BY sort_order`,
    );
    if (result.error) throw new Error(result.error.message);
    return this._treeWithoutInternalPages((result.rows ?? []).map(rowToPageSummary));
  }

  /**
   * Assemble flat rows into a tree and drop the pages the app keeps for its
   * own bookkeeping ("Page properties" databases, synced-block sources): they
   * are not pages the user made, and showed up as stray root pages. Tags
   * stays: it lists the tagged pages.
   */
  private async _treeWithoutInternalPages<T extends IPageSummary>(pages: T[]): Promise<TreeNodeOf<T>[]> {
    const tree = this._assembleTree(pages);
    let hidden: Set<string>;
    try {
      const internal = await this._db.all(
        `SELECT page_id FROM databases WHERE role IN ('page-properties', 'migrated-properties')
         UNION SELECT page_id FROM synced_blocks`,
      );
      hidden = new Set((internal.rows ?? []).map((r) => String((r as { page_id: unknown }).page_id)));
    } catch {
      hidden = new Set();
    }
    if (hidden.size === 0) return tree;
    const prune = (nodes: TreeNodeOf<T>[]): TreeNodeOf<T>[] => nodes
      .filter((n) => !hidden.has(n.id))
      .map((n) => ({ ...n, children: prune(n.children) }));
    return prune(tree);
  }

  /**
   * Update a page's mutable fields (title, icon, content).
   * Sets updated_at to the current timestamp.
   */
  async updatePage(
    pageId: string,
    updates: PageUpdateData,
  ): Promise<IPage> {
    return this._enqueuePageWrite(pageId, () => this._updatePageNow(pageId, updates));
  }

  private async _updatePageNow(
    pageId: string,
    updates: PageUpdateData,
  ): Promise<IPage> {
    const before = this._knownStoredContent.get(pageId);
    const changedFields = this._getChangedFields(updates);
    // Writes to a page are serialized (see _pageWriteChain), so by the time
    // this one runs, every earlier write from THIS service has committed and
    // `_knownRevisions` holds the revision it produced. A caller's captured
    // expectedRevision that trails it only trails because of our own writes;
    // that is not a conflict. Content staleness is guarded separately, on the
    // content axis (_pendingSaveIsStale). What remains for the row-level
    // check is a writer this service never saw: another window or process.
    const expectedRevision = updates.expectedRevision === undefined
      ? undefined
      : (this._knownRevisions.get(pageId) ?? updates.expectedRevision);
    const sets: string[] = [];
    const params: unknown[] = [];

    if (updates.title !== undefined) {
      sets.push('title = ?');
      params.push(updates.title);
    }
    if (updates.icon !== undefined) {
      sets.push('icon = ?');
      params.push(updates.icon);
    }
    if (updates.content !== undefined) {
      // A page whose stored content can't be read keeps it: any write would
      // replace text that might still be recovered (C6).
      if (!updates.replaceUnreadable) {
        const current = this._knownStoredContent.has(pageId)
          ? this._knownStoredContent.get(pageId)
          : (await this.getPage(pageId))?.content;
        if (isUnreadableCanvasContent(current)) {
          throw new Error(`[CanvasDataService] Page "${pageId}" content cannot be read; refusing to write over it`);
        }
      }
      const normalized = normalizeCanvasContentForStorage(updates.content);
      // DIAGNOSTIC (canvas content-loss hunt): flag any write that blanks a page
      // that currently holds real content, with the caller stack. The auto-save
      // paths are already guarded; this catches a blanking write arriving through
      // any OTHER path (streamPageBody, reconcile, restore, raw editor flush).
      if (
        wouldBlank(normalized.storedContent, this._knownStoredContent.get(pageId))
      ) {
        console.warn(`[canvas-diag] content-blanking write to populated page "${pageId}" editSource=${updates.editSource ?? 'user'} expRev=${expectedRevision ?? 'none'}. Caller: ${this._shortStack()}`);
      }
      sets.push('content = ?');
      params.push(normalized.storedContent);
      sets.push('content_schema_version = ?');
      params.push(normalized.schemaVersion);
    }
    if (updates.contentSchemaVersion !== undefined && updates.content === undefined) {
      sets.push('content_schema_version = ?');
      params.push(updates.contentSchemaVersion);
    }
    if (updates.coverUrl !== undefined) {
      sets.push('cover_url = ?');
      params.push(updates.coverUrl);
    }
    if (updates.coverYOffset !== undefined) {
      sets.push('cover_y_offset = ?');
      params.push(updates.coverYOffset);
    }
    if (updates.fontFamily !== undefined) {
      sets.push('font_family = ?');
      params.push(updates.fontFamily);
    }
    if (updates.fullWidth !== undefined) {
      sets.push('full_width = ?');
      params.push(updates.fullWidth ? 1 : 0);
    }
    if (updates.smallText !== undefined) {
      sets.push('small_text = ?');
      params.push(updates.smallText ? 1 : 0);
    }
    if (updates.isLocked !== undefined) {
      sets.push('is_locked = ?');
      params.push(updates.isLocked ? 1 : 0);
    }
    if (updates.isFavorited !== undefined) {
      sets.push('is_favorited = ?');
      params.push(updates.isFavorited ? 1 : 0);
    }

    if (sets.length === 0) {
      const page = await this.getPage(pageId);
      if (!page) throw new Error(`[CanvasDataService] Page "${pageId}" not found`);
      return page;
    }

    sets.push("updated_at = datetime('now')");
    sets.push('revision = revision + 1');
    params.push(pageId);

    const whereClause = expectedRevision === undefined
      ? 'id = ?'
      : 'id = ? AND revision = ?';
    if (expectedRevision !== undefined) {
      params.push(expectedRevision);
    }

    const result = await this._db.run(
      `UPDATE pages SET ${sets.join(', ')} WHERE ${whereClause}`,
      params,
    );
    if (result.error) throw new Error(result.error.message);
    if ((result.changes ?? 0) === 0 && expectedRevision !== undefined) {
      throw new Error(`[CanvasDataService] Revision conflict for page "${pageId}"`);
    }

    const page = await this.getPage(pageId);
    if (!page) throw new Error(`[CanvasDataService] Page "${pageId}" not found after update`);

    this._rememberPageState(page);
    // Version history: mark the page dirty so the next interval tick checkpoints
    // its new content. Covers user auto-save (→ updatePage) and streamed writes.
    // An editor saving what someone else wrote, with ids filled in, does not
    // make it the user's version.
    if (updates.content !== undefined && (updates.editSource || !before || !samePage(before, page.content))) {
      this._dirtyPages.set(pageId, updates.editSource ?? 'user');
    }
    this._onDidChangePage.fire({ kind: PageChangeKind.Updated, pageId, page, changedFields });

    // ── Reconcile denormalized pageBlock attrs ─────────────────────────────
    // Title/icon are cached in every parent's stored content as pageBlock
    // attrs.  Propagate the change so on-disk content does not drift, even
    // when the parent editor is closed.
    if (changedFields.includes('title') || changedFields.includes('icon')) {
      void this._updateLinkedBlocksForPageId(pageId, {
        title: page.title,
        icon: page.icon,
      }).catch(err => {
        console.warn(`[CanvasDataService] Failed to reconcile pageBlock attrs for "${pageId}":`, err);
      });
    }

    return page;
  }

  /**
   * The door for every writer outside the editor (AI tools, Edit mode's
   * Accept): read the page, change it, write it, with nothing landing in
   * between.  The page's pending editor save is written first, so `build`
   * sees the user's latest typing; the read and the write then run in the
   * page's write queue, so no other save of this service can slip between
   * them.  A page whose content cannot be read is refused (C6).  The write is
   * remembered as the page's known state, so an editor save queued against
   * the older content is recognised as stale and does not overwrite it.
   *
   * `build` gets a copy of the current doc and returns the new doc, or a
   * sentence saying why it will not change the page.
   */
  async rewritePageContent(
    pageId: string,
    build: (doc: any, page: IPage) => any | string,
    opts: { source?: RevisionSource; checkpointBefore?: boolean } = {},
  ): Promise<{ ok: true; page: IPage; doc: any } | { ok: false; reason: string; notFound?: boolean }> {
    await this.flushPendingSaveNow(pageId);
    // A revert point holding the user's content as it was before this write.
    if (opts.checkpointBefore) await this.checkpointPageNow(pageId, opts.source ?? 'ai');
    return this._enqueuePageWrite(pageId, async () => {
      const page = await this.getPage(pageId);
      if (!page) return { ok: false as const, reason: `Page "${pageId}" not found.`, notFound: true };
      const decoded = decodeCanvasContent(page.content);
      if (decoded.unreadable) {
        return { ok: false as const, reason: `The content of page "${page.title}" cannot be read, so it is kept as is.` };
      }
      const next = build(structuredClone(decoded.doc), page);
      if (typeof next === 'string') return { ok: false as const, reason: next };
      const encoded = encodeCanvasContentFromDoc(next);
      if (encoded.storedContent === page.content) return { ok: true as const, page, doc: next };
      const updated = await this._updatePageNow(pageId, {
        content: encoded.storedContent,
        contentSchemaVersion: encoded.schemaVersion,
        editSource: opts.source ?? 'ai',
      });
      if ((opts.source ?? 'ai') === 'ai') {
        const change = pageEditChange(page.content, updated.content);
        if (change) this._onDidEditPage.fire({ pageId, page: updated, by: 'ai', change });
      }
      return { ok: true as const, page: updated, doc: next };
    });
  }

  /**
   * Encode a raw TipTap doc JSON via the content schema and immediately
   * persist it for the given page, cancelling any pending debounced save.
   *
   * This is the single entry point for "encode-and-save" — consumers
   * never import contentSchema directly.
   */
  async flushContentSave(pageId: string, docJson: any): Promise<void> {
    // Callers hand over the editor's doc: placeholders go back to what they held.
    docJson = unwrapUnknownContent(docJson);
    // Cancel any stale pending/retry saves — this content supersedes them.
    this._cancelPendingSave(pageId);
    this._cancelRetry(pageId);

    const encoded = encodeCanvasContentFromDoc(docJson);
    const expectedRevision = this._knownRevisions.get(pageId);

    this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Flushing, source: 'flush' });
    try {
      const page = await this.updatePage(pageId, {
        content: encoded.storedContent,
        contentSchemaVersion: encoded.schemaVersion,
        expectedRevision,
      });
      this._knownRevisions.set(pageId, page.revision);
      this._onDidSavePage.fire({ pageId, page });
      this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'flush' });
    } catch (err) {
      this._onDidChangeSaveState.fire({
        pageId,
        kind: SaveStateKind.Failed,
        source: 'flush',
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  /**
   * Append block JSON nodes to the end of a page document.
   * Used for copy-style drops where source content is unchanged.
   */
  async appendBlocksToPage(targetPageId: string, appendedNodes: any[]): Promise<IPage> {
    // Guard: pageBlock cards are NOT content — appending one here would put a
    // card on this page while the child's parent_id points elsewhere (the
    // sidebar/page desync). Cards must go through movePageWithBlocks /
    // createChildPageWithBlock. Filter them out and proceed with the rest.
    if (Array.isArray(appendedNodes)) {
      const cards = appendedNodes.filter((n) => n?.type === 'pageBlock');
      if (cards.length > 0) {
        console.warn(
          `[CanvasDataService] appendBlocksToPage: filtered ${cards.length} pageBlock card(s) — reparent pages via movePageWithBlocks instead.`,
        );
        appendedNodes = appendedNodes.filter((n) => n?.type !== 'pageBlock');
      }
    }
    if (!Array.isArray(appendedNodes) || appendedNodes.length === 0) {
      const existing = await this.getPage(targetPageId);
      if (!existing) throw new Error(`[CanvasDataService] Page "${targetPageId}" not found`);
      return existing;
    }

    // Flush (not cancel) the target's pending save so the merge lands on the
    // user's latest content instead of dropping their in-flight edits.
    await this.flushPendingSaveNow(targetPageId);

    const target = await this.getPage(targetPageId);
    if (!target) throw new Error(`[CanvasDataService] Page "${targetPageId}" not found`);

    const decodedTarget = decodeCanvasContent(target.content);
    const targetContent = Array.isArray(decodedTarget.doc?.content) ? decodedTarget.doc.content : [];
    const mergedDoc = {
      type: 'doc',
      content: [...targetContent, ...appendedNodes],
    };

    return this.updatePage(targetPageId, {
      content: encodeCanvasContentFromDoc(mergedDoc).storedContent,
      contentSchemaVersion: CURRENT_CANVAS_CONTENT_SCHEMA_VERSION,
      expectedRevision: this._knownRevisions.get(targetPageId),
    });
  }

  /**
   * Idempotently ensure `parentPageId`'s stored content contains a pageBlock
   * card for `childPageId`.  Called by sidebar code paths that move pages
   * between parents \u2014 the parent's editor may be closed, so we mutate
   * persisted content directly.
   */
  async ensurePageBlockOnParent(parentPageId: string, childPageId: string): Promise<void> {
    // retry on revision conflict. Legacy API kept for
    // external callers; internal sidebar/editor flows use the atomic
    // movePageWithBlocks / createChildPageWithBlock helpers.
    await this._retryOnRevisionConflict(async () => {
      // Flush-before-merge: land the user's in-flight edits before merging
      // into the parent's stored content (see flushPendingSaveNow).
      await this.flushPendingSaveNow(parentPageId);
      const [parent, child] = await Promise.all([
        this.getPage(parentPageId),
        this.getPage(childPageId),
      ]);
      if (!parent) throw new Error(`[CanvasDataService] Parent page "${parentPageId}" not found`);
      if (!child) throw new Error(`[CanvasDataService] Child page "${childPageId}" not found`);
      await this._ensureLinkedBlockOnParent(parent, child);
    }, 'ensurePageBlockOnParent');
  }

  /**
   * Recursively remove every pageBlock referencing `childPageId` from
   * `parentPageId`'s stored content.  Walks the full doc tree (columns,
   * callouts, details, etc.) so embedded cards never get stranded.
   */
  async removePageBlockFromParent(parentPageId: string, childPageId: string): Promise<void> {
    // retry on revision conflict. If the parent is being
    // auto-saved while we're computing the pruned content, our flush
    // hits a revision conflict; re-read and re-prune from the new
    // revision instead of failing the operation.
    await this._retryOnRevisionConflict(async () => {
      // Flush-before-merge: land the user's in-flight edits before pruning
      // from the parent's stored content (see flushPendingSaveNow).
      await this.flushPendingSaveNow(parentPageId);
      const parent = await this.getPage(parentPageId);
      if (!parent) return;

      const decoded = decodeCanvasContent(parent.content);
      const pruned = this._pruneLinkedBlocks(decoded.doc, childPageId);
      if (!pruned.changed) return;

      await this.flushContentSave(parentPageId, pruned.node);
      this._onRequestContentReload.fire(parentPageId);
    }, 'removePageBlockFromParent');
  }

  /**
   * Atomically move blocks across pages by persisting source and target updates
   * in a single database transaction via a single IPC round-trip.
   */
  async moveBlocksBetweenPagesAtomic(params: CrossPageMoveParams): Promise<{ sourcePage: IPage; targetPage: IPage }> {
    const {
      sourcePageId,
      targetPageId,
      sourceDoc,
      appendedNodes,
      expectedSourceRevision,
      expectedTargetRevision,
    } = params;

    if (!sourcePageId || !targetPageId) {
      throw new Error('[CanvasDataService] Source and target page IDs are required');
    }
    if (sourcePageId === targetPageId) {
      throw new Error('[CanvasDataService] Cross-page move requires different source and target pages');
    }
    if (!Array.isArray(appendedNodes) || appendedNodes.length === 0) {
      throw new Error('[CanvasDataService] Cannot move empty block set');
    }

    // FLUSH pending saves BEFORE resolving expected revisions: the flush bumps
    // the revision, so resolving first would guarantee a spurious conflict —
    // and cancelling (the old behaviour) dropped the user's in-flight edits.
    await this.flushPendingSaveNow(sourcePageId);
    await this.flushPendingSaveNow(targetPageId);

    const resolvedExpectedSource = expectedSourceRevision ?? this._knownRevisions.get(sourcePageId);
    const resolvedExpectedTarget = expectedTargetRevision ?? this._knownRevisions.get(targetPageId);

    // ── Phase 1: Pre-read pages (parallel IPC) ──
    const [sourceRowResult, targetRowResult] = await Promise.all([
      this._db.get('SELECT * FROM pages WHERE id = ?', [sourcePageId]),
      this._db.get('SELECT * FROM pages WHERE id = ?', [targetPageId]),
    ]);

    if (sourceRowResult.error) throw new Error(sourceRowResult.error.message);
    if (!sourceRowResult.row) throw new Error(`[CanvasDataService] Source page "${sourcePageId}" not found`);
    if (targetRowResult.error) throw new Error(targetRowResult.error.message);
    if (!targetRowResult.row) throw new Error(`[CanvasDataService] Target page "${targetPageId}" not found`);

    const sourcePageBefore = rowToPage(sourceRowResult.row);
    const targetPageBefore = rowToPage(targetRowResult.row);

    if (resolvedExpectedSource !== undefined && sourcePageBefore.revision !== resolvedExpectedSource) {
      throw new Error(`[CanvasDataService] Revision conflict for source page "${sourcePageId}"`);
    }
    if (resolvedExpectedTarget !== undefined && targetPageBefore.revision !== resolvedExpectedTarget) {
      throw new Error(`[CanvasDataService] Revision conflict for target page "${targetPageId}"`);
    }

    // ── Phase 2: Compute content in renderer ──
    const sourceEncoded = encodeCanvasContentFromDoc(sourceDoc);
    const decodedTarget = decodeCanvasContent(targetPageBefore.content);
    const targetContent = Array.isArray(decodedTarget.doc?.content) ? decodedTarget.doc.content : [];
    const mergedTargetDoc = {
      type: 'doc',
      content: [...targetContent, ...appendedNodes],
    };
    const targetEncoded = encodeCanvasContentFromDoc(mergedTargetDoc);

    // ── Phase 3: Bundled transaction (single IPC round-trip) ──
    // Operations: UPDATE source, UPDATE target, SELECT source (after), SELECT target (after)
    const txnResult = await this._db.runTransaction([
      {
        type: 'run',
        sql: `UPDATE pages
              SET content = ?, content_schema_version = ?, revision = revision + 1, updated_at = datetime('now')
              WHERE id = ? AND revision = ?`,
        params: [sourceEncoded.storedContent, sourceEncoded.schemaVersion, sourcePageId, sourcePageBefore.revision],
      },
      {
        type: 'run',
        sql: `UPDATE pages
              SET content = ?, content_schema_version = ?, revision = revision + 1, updated_at = datetime('now')
              WHERE id = ? AND revision = ?`,
        params: [targetEncoded.storedContent, targetEncoded.schemaVersion, targetPageId, targetPageBefore.revision],
      },
      { type: 'get', sql: 'SELECT * FROM pages WHERE id = ?', params: [sourcePageId] },
      { type: 'get', sql: 'SELECT * FROM pages WHERE id = ?', params: [targetPageId] },
    ]);

    if (txnResult.error) {
      throw new Error(`[CanvasDataService] Transaction failed: ${txnResult.error.message}`);
    }

    const results = txnResult.results!;
    const updateSourceRes = results[0] as { changes: number };
    const updateTargetRes = results[1] as { changes: number };
    const sourceAfterRow = (results[2] as { row: Record<string, unknown> | null }).row;
    const targetAfterRow = (results[3] as { row: Record<string, unknown> | null }).row;

    if ((updateSourceRes.changes ?? 0) === 0) {
      throw new Error(`[CanvasDataService] Revision conflict while updating source page "${sourcePageId}"`);
    }
    if ((updateTargetRes.changes ?? 0) === 0) {
      throw new Error(`[CanvasDataService] Revision conflict while updating target page "${targetPageId}"`);
    }
    if (!sourceAfterRow) throw new Error(`[CanvasDataService] Source page "${sourcePageId}" missing after move`);
    if (!targetAfterRow) throw new Error(`[CanvasDataService] Target page "${targetPageId}" missing after move`);

    const sourcePage = rowToPage(sourceAfterRow);
    const targetPage = rowToPage(targetAfterRow);

    this._knownRevisions.set(sourcePageId, sourcePage.revision);
    this._knownRevisions.set(targetPageId, targetPage.revision);

    this._onDidChangePage.fire({
      kind: PageChangeKind.Updated,
      pageId: sourcePageId,
      page: sourcePage,
      changedFields: ['content', 'contentSchemaVersion'],
    });
    this._onDidChangePage.fire({
      kind: PageChangeKind.Updated,
      pageId: targetPageId,
      page: targetPage,
      changedFields: ['content', 'contentSchemaVersion'],
    });

    return { sourcePage, targetPage };
  }

  /**
   * Delete a page. Cascading delete removes all descendants (FK ON DELETE CASCADE).
   */
  async deletePage(pageId: string): Promise<void> {
    const deletedIds = await this._getPageSubtreeIds(pageId);

    // Cancel any pending/retry saves for the entire subtree BEFORE delete,
    // so debounced timers can't fire against rows that are about to vanish.
    for (const id of deletedIds.length > 0 ? deletedIds : [pageId]) {
      this._cancelPendingSave(id);
      this._cancelRetry(id);
    }

    const result = await this._db.run('DELETE FROM pages WHERE id = ?', [pageId]);
    if (result.error) throw new Error(result.error.message);

    for (const deletedId of deletedIds) {
      await this._removeLinkedBlocksForPageId(deletedId);
      this._knownRevisions.delete(deletedId);
      this._knownStoredContent.delete(deletedId);
      if (deletedId !== pageId) {
        this._onDidChangePage.fire({ kind: PageChangeKind.Deleted, pageId: deletedId });
      }
    }

    this._onDidChangePage.fire({ kind: PageChangeKind.Deleted, pageId });
    this._knownRevisions.delete(pageId);
    this._knownStoredContent.delete(pageId);
  }

  /**
   * Move a page to a new parent and/or position.
   *
   * @param pageId — page to move
   * @param newParentId — new parent (null = root level)
   * @param afterSiblingId — insert after this sibling (undefined = end)
   */
  async movePage(
    pageId: string,
    newParentId: string | null,
    afterSiblingId?: string,
  ): Promise<void> {
    // ── Cycle prevention ────────────────────────────────────────────────────
    // Reject moves where the target parent is the page itself or any of its
    // descendants.  Without this guard, a cycle would (a) hide both pages
    // from the assembled tree (neither reaches a null-parent root) and (b)
    // make subtree traversal vulnerable to non-termination.
    if (newParentId !== null) {
      if (newParentId === pageId) {
        throw new Error(`[CanvasDataService] Cannot move page "${pageId}" into itself`);
      }
      const subtreeIds = new Set(await this._getPageSubtreeIds(pageId));
      if (subtreeIds.has(newParentId)) {
        throw new Error(`[CanvasDataService] Cannot move page "${pageId}" into its own descendant "${newParentId}"`);
      }
    }

    // Get the target sibling list to calculate sort_order
    const siblings = newParentId === null
      ? await this.getRootPages()
      : await this.getChildren(newParentId);

    const newSortOrder = await this._sortOrderAfter(siblings, pageId, afterSiblingId);

    const result = await this._db.run(
      `UPDATE pages SET parent_id = ?, sort_order = ?, updated_at = datetime('now') WHERE id = ?`,
      [newParentId, newSortOrder, pageId],
    );
    if (result.error) throw new Error(result.error.message);

    const page = await this.getPage(pageId);
    this._onDidChangePage.fire({ kind: PageChangeKind.Moved, pageId, page: page ?? undefined });
  }

  /**
   * Atomic move that keeps the embedded pageBlock cards in sync with the
   * hierarchy in a single transaction.
   *
   * The legacy combination of `movePage` + `removePageBlockFromParent` +
   * `ensurePageBlockOnParent` was three separate transactions with no
   * cross-cutting guarantee, so any partial failure left one parent's
   * content out of sync with the DB hierarchy — the "page blocks
   * disappear" bug. This method bundles the page row update and both
   * parent content updates into one `runTransaction` call so either every
   * write lands or none of them do.
   *
   * Behaviour:
   *   - Computes the new sort_order using the same logic as `movePage`.
   *   - Reads both affected parents (with revision checks) before the
   *     transaction so we know the content base state.
   *   - In the transaction: page row UPDATE, old parent content UPDATE
   *     (block removed), new parent content UPDATE (block appended).
   *   - Fires `Moved` for the page + `Updated` for both parents +
   *     `onRequestContentReload` for both parents so open editors refresh.
   *
   * Reorder-within-same-parent: the old/new parent are the same, so we
   * skip the content rewrites entirely (the page block doesn't need to
   * move within the parent for a sort_order change).
   */
  async movePageWithBlocks(opts: {
    pageId: string;
    newParentId: string | null;
    afterSiblingId?: string;
  }): Promise<void> {
    // retry on transient revision conflicts. A revision
    // conflict means another writer committed between our read and our
    // transaction; the right response is to re-read and try again.
    // Cap at 3 attempts so a genuinely-stuck contention doesn't loop
    // forever — pathological contention will surface as a thrown error
    // the sidebar's _surfaceError handler reports.
    return this._retryOnRevisionConflict(
      () => this._movePageWithBlocksOnce(opts),
      'movePageWithBlocks',
    );
  }

  private async _movePageWithBlocksOnce(opts: {
    pageId: string;
    newParentId: string | null;
    afterSiblingId?: string;
  }): Promise<void> {
    const { pageId, newParentId, afterSiblingId } = opts;

    // Cycle prevention (same as movePage).
    if (newParentId !== null) {
      if (newParentId === pageId) {
        throw new Error(`[CanvasDataService] Cannot move page "${pageId}" into itself`);
      }
      const subtreeIds = new Set(await this._getPageSubtreeIds(pageId));
      if (subtreeIds.has(newParentId)) {
        throw new Error(`[CanvasDataService] Cannot move page "${pageId}" into its own descendant "${newParentId}"`);
      }
    }

    // Snapshot the moved page so we know its old parent id BEFORE the
    // transaction. We can't trust the caller's `oldParentId` because the
    // sidebar tree may be stale.
    const pageBefore = await this.getPage(pageId);
    if (!pageBefore) throw new Error(`[CanvasDataService] Page "${pageId}" not found`);
    const oldParentId = pageBefore.parentId ?? null;

    // Compute new sort_order using sibling list (same logic as movePage).
    const siblings = newParentId === null
      ? await this.getRootPages()
      : await this.getChildren(newParentId);
    const newSortOrder = await this._sortOrderAfter(siblings, pageId, afterSiblingId);

    // Reorder-only (same parent): defer to the simpler movePage path and
    // skip content rewrites entirely.
    if (oldParentId === newParentId) {
      const result = await this._db.run(
        `UPDATE pages SET sort_order = ?, updated_at = datetime('now') WHERE id = ?`,
        [newSortOrder, pageId],
      );
      if (result.error) throw new Error(result.error.message);
      const refreshed = await this.getPage(pageId);
      this._onDidChangePage.fire({ kind: PageChangeKind.Moved, pageId, page: refreshed ?? undefined });
      return;
    }

    // FLUSH pending saves on both parents (and the moved page) so the
    // content merge happens on the user's latest edits — cancelling
    // dropped in-flight edits and let a stale open editor save over the
    // merged content afterwards.
    if (oldParentId) await this.flushPendingSaveNow(oldParentId);
    if (newParentId) await this.flushPendingSaveNow(newParentId);
    await this.flushPendingSaveNow(pageId);

    // Read both parents in parallel with their current revisions. Either
    // can be null (root-level moves).
    const [oldParent, newParent] = await Promise.all([
      oldParentId ? this.getPage(oldParentId) : Promise.resolve(null),
      newParentId ? this.getPage(newParentId) : Promise.resolve(null),
    ]);

    // Compute content for old parent (block removed) and new parent
    // (block appended). Both branches gate on whether anything actually
    // changes so we don't issue redundant updates.
    let oldParentUpdate: { storedContent: string; schemaVersion: number; revision: number } | null = null;
    if (oldParent && oldParentId) {
      const decoded = decodeCanvasContent(oldParent.content);
      const pruned = this._pruneLinkedBlocks(decoded.doc, pageId);
      if (pruned.changed) {
        const encoded = encodeCanvasContentFromDoc(pruned.node);
        oldParentUpdate = {
          storedContent: encoded.storedContent,
          schemaVersion: encoded.schemaVersion,
          revision: oldParent.revision,
        };
      }
    }

    let newParentUpdate: { storedContent: string; schemaVersion: number; revision: number } | null = null;
    if (newParent && newParentId) {
      const decoded = decodeCanvasContent(newParent.content);
      if (!this._docContainsPageBlock(decoded.doc, pageId)) {
        const content = Array.isArray(decoded.doc?.content) ? decoded.doc.content : [];
        const nextDoc = {
          type: 'doc',
          content: [
            ...content,
            {
              type: 'pageBlock',
              attrs: { pageId, title: pageBefore.title, icon: pageBefore.icon },
            },
          ],
        };
        const encoded = encodeCanvasContentFromDoc(nextDoc);
        newParentUpdate = {
          storedContent: encoded.storedContent,
          schemaVersion: encoded.schemaVersion,
          revision: newParent.revision,
        };
      }
    }

    // Build the transaction: page row update, then any parent content
    // updates. Each parent update has a revision check so a concurrent
    // save during our read-compute window will surface as 0 changes
    // and abort the transaction.
    const ops: { type: 'run'; sql: string; params?: unknown[]; expectChanges?: boolean }[] = [
      {
        type: 'run',
        sql: `UPDATE pages SET parent_id = ?, sort_order = ?, updated_at = datetime('now') WHERE id = ?`,
        params: [newParentId, newSortOrder, pageId],
      },
    ];
    if (oldParentUpdate && oldParentId) {
      ops.push({
        type: 'run',
        sql: `UPDATE pages
                SET content = ?, content_schema_version = ?, revision = revision + 1, updated_at = datetime('now')
              WHERE id = ? AND revision = ?`,
        params: [oldParentUpdate.storedContent, oldParentUpdate.schemaVersion, oldParentId, oldParentUpdate.revision],
        // expectChanges: a 0-row match = revision conflict → roll back the whole
        // move (incl. the parent_id change above) instead of half-applying.
        expectChanges: true,
      });
    }
    if (newParentUpdate && newParentId) {
      ops.push({
        type: 'run',
        sql: `UPDATE pages
                SET content = ?, content_schema_version = ?, revision = revision + 1, updated_at = datetime('now')
              WHERE id = ? AND revision = ?`,
        params: [newParentUpdate.storedContent, newParentUpdate.schemaVersion, newParentId, newParentUpdate.revision],
        expectChanges: true,
      });
    }

    const txn = await this._db.runTransaction(ops);
    if (txn.error) {
      throw new Error(`[CanvasDataService] movePageWithBlocks transaction failed: ${txn.error.message}`);
    }

    // Verify the parent updates landed (revision conflict shows as 0
    // changes). The page row update doesn't have a revision check so
    // it's checked separately.
    const results = txn.results ?? [];
    let resultIndex = 0;
    const pageUpdateRes = results[resultIndex++] as { changes: number };
    if ((pageUpdateRes?.changes ?? 0) === 0) {
      throw new Error(`[CanvasDataService] movePageWithBlocks: page "${pageId}" row update affected 0 rows`);
    }
    if (oldParentUpdate) {
      const r = results[resultIndex++] as { changes: number };
      if ((r?.changes ?? 0) === 0) {
        throw new Error(`[CanvasDataService] movePageWithBlocks: revision conflict on old parent "${oldParentId}"`);
      }
    }
    if (newParentUpdate) {
      const r = results[resultIndex++] as { changes: number };
      if ((r?.changes ?? 0) === 0) {
        throw new Error(`[CanvasDataService] movePageWithBlocks: revision conflict on new parent "${newParentId}"`);
      }
    }

    // Update known revisions and fire all events. Fire AFTER the
    // transaction succeeds so listeners never see a half-applied state.
    if (oldParentUpdate) this._knownRevisions.set(oldParentId!, oldParentUpdate.revision + 1);
    if (newParentUpdate) this._knownRevisions.set(newParentId!, newParentUpdate.revision + 1);

    const movedPage = await this.getPage(pageId);
    this._onDidChangePage.fire({
      kind: PageChangeKind.Moved,
      pageId,
      page: movedPage ?? undefined,
    });
    if (oldParentUpdate && oldParentId) {
      const refreshed = await this.getPage(oldParentId);
      if (refreshed) {
        this._onDidChangePage.fire({
          kind: PageChangeKind.Updated,
          pageId: oldParentId,
          page: refreshed,
          changedFields: ['content', 'contentSchemaVersion'],
        });
      }
    }
    if (newParentUpdate && newParentId) {
      const refreshed = await this.getPage(newParentId);
      if (refreshed) {
        this._onDidChangePage.fire({
          kind: PageChangeKind.Updated,
          pageId: newParentId,
          page: refreshed,
          changedFields: ['content', 'contentSchemaVersion'],
        });
      }
    }
    // Fire content reloads for BOTH parents UNCONDITIONALLY (not only when
    // their stored content changed). If a parent's content was already
    // desynced (e.g. the card was missing before the move), the conditional
    // reload left any open editor permanently stale; an unconditional reload
    // self-heals — and is cheap, since reloads now apply as a surgical diff
    // (no-op when nothing differs).
    if (oldParentId) this._onRequestContentReload.fire(oldParentId);
    if (newParentId && newParentId !== oldParentId) this._onRequestContentReload.fire(newParentId);
  }

  /**
   * Atomic page creation with optional parent page block.
   *
   * Replaces the unsafe combination of `createPage` + `ensurePageBlockOnParent`
   * in the sidebar's create flow. The page INSERT and the parent's
   * content UPDATE go in a single transaction so a failure on either
   * side rolls back cleanly — no orphan pages, no parent saying it has
   * a child it doesn't.
   *
   * Behaviour matches `createPage` (UUID, sort_order = max + 1, initial
   * paragraph) plus appends a pageBlock attribute to the parent's
   * content if `parentId` is non-null.
   */
  async createChildPageWithBlock(opts: {
    parentId: string | null;
    title?: string;
  }): Promise<IPage> {
    // retry on revision conflict so a burst of auto-saves
    // on the parent can't make page creation fail spuriously. Mints a
    // fresh UUID inside each attempt so a partially-applied attempt
    // (which can't actually happen with runTransaction, but defensive)
    // never leaks an id.
    return this._retryOnRevisionConflict(
      () => this._createChildPageWithBlockOnce(opts),
      'createChildPageWithBlock',
    );
  }

  private async _createChildPageWithBlockOnce(opts: {
    parentId: string | null;
    title?: string;
  }): Promise<IPage> {
    const { parentId, title } = opts;
    const id = crypto.randomUUID();
    const pageTitle = title || 'Untitled';

    // Sort order — same as createPage.
    const maxResult = await this._db.get(
      parentId === null
        ? 'SELECT MAX(sort_order) as max_sort FROM pages WHERE parent_id IS NULL'
        : 'SELECT MAX(sort_order) as max_sort FROM pages WHERE parent_id = ?',
      parentId === null ? [] : [parentId],
    );
    if (maxResult.error) throw new Error(maxResult.error.message);
    const sortOrder = ((maxResult.row?.max_sort as number) ?? 0) + 1;

    const initialContent = encodeCanvasContentFromDoc({ type: 'doc', content: [{ type: 'paragraph' }] });

    // Read parent (if any) so we can compute the updated content with
    // the new page block appended. FLUSH its pending save first so the
    // merge happens on the user's latest content — cancelling here dropped
    // their in-flight edits, and an open parent editor's stale doc would
    // later save over the merge and wipe the new card.
    let parentUpdate: { storedContent: string; schemaVersion: number; revision: number } | null = null;
    if (parentId !== null) {
      await this.flushPendingSaveNow(parentId);
      const parent = await this.getPage(parentId);
      if (!parent) {
        throw new Error(`[CanvasDataService] Parent page "${parentId}" not found`);
      }
      const decoded = decodeCanvasContent(parent.content);
      if (!this._docContainsPageBlock(decoded.doc, id)) {
        const content = Array.isArray(decoded.doc?.content) ? decoded.doc.content : [];
        const nextDoc = {
          type: 'doc',
          content: [
            ...content,
            { type: 'pageBlock', attrs: { pageId: id, title: pageTitle, icon: null } },
          ],
        };
        const encoded = encodeCanvasContentFromDoc(nextDoc);
        parentUpdate = {
          storedContent: encoded.storedContent,
          schemaVersion: encoded.schemaVersion,
          revision: parent.revision,
        };
      }
    }

    const ops: { type: 'run'; sql: string; params?: unknown[]; expectChanges?: boolean }[] = [
      {
        type: 'run',
        sql: `INSERT INTO pages (id, parent_id, title, content, content_schema_version, sort_order, font_family) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [id, parentId, pageTitle, initialContent.storedContent, initialContent.schemaVersion, sortOrder, getWorkspaceDefaultFontId()],
      },
    ];
    if (parentUpdate && parentId !== null) {
      ops.push({
        type: 'run',
        sql: `UPDATE pages
                SET content = ?, content_schema_version = ?, revision = revision + 1, updated_at = datetime('now')
              WHERE id = ? AND revision = ?`,
        params: [parentUpdate.storedContent, parentUpdate.schemaVersion, parentId, parentUpdate.revision],
        // expectChanges: a 0-row match = revision conflict on the parent → roll
        // back the child INSERT too, so we never leave a sub-page nested in the
        // sidebar with no card in the parent. The caller retries cleanly.
        expectChanges: true,
      });
    }

    const txn = await this._db.runTransaction(ops);
    if (txn.error) {
      throw new Error(`[CanvasDataService] createChildPageWithBlock transaction failed: ${txn.error.message}`);
    }
    const results = txn.results ?? [];
    if (parentUpdate) {
      const r = results[1] as { changes: number };
      if ((r?.changes ?? 0) === 0) {
        throw new Error(`[CanvasDataService] createChildPageWithBlock: revision conflict on parent "${parentId}"`);
      }
      this._knownRevisions.set(parentId!, parentUpdate.revision + 1);
    }

    const page = await this.getPage(id);
    if (!page) {
      throw new Error(`[CanvasDataService] Created page "${id}" not found after insert`);
    }

    this._onDidChangePage.fire({ kind: PageChangeKind.Created, pageId: id, page });
    if (parentUpdate && parentId !== null) {
      const refreshed = await this.getPage(parentId);
      if (refreshed) {
        this._onDidChangePage.fire({
          kind: PageChangeKind.Updated,
          pageId: parentId,
          page: refreshed,
          changedFields: ['content', 'contentSchemaVersion'],
        });
        this._onRequestContentReload.fire(parentId);
      }
    }
    return page;
  }

  /**
   * Repair drift between DB parent_id and embedded pageBlock nodes in a
   * parent's content.
   *
   * Walks the page's content looking for pageBlock nodes; for each, checks
   * the referenced child page exists AND has this page as its parent. If
   * the reference is broken (child deleted, child moved away, etc.) the
   * pageBlock is removed. Returns the number of removed orphan blocks so
   * callers can log/surface repair activity.
   *
   * NOTE: We deliberately do NOT auto-add pageBlock for every direct child.
   * A page can legitimately have children without an embedded block (the
   * sidebar shows the children regardless). We only remove orphans —
   * blocks pointing at pages that aren't actually our children.
   */
  async reconcileParentBlockState(parentPageId: string): Promise<number> {
    const parent = await this.getPage(parentPageId);
    if (!parent) return 0;

    const decoded = decodeCanvasContent(parent.content);
    const orphanIds = await this._findOrphanPageBlocks(decoded.doc, parentPageId);
    if (orphanIds.length === 0) return 0;

    let nextDoc: any = decoded.doc;
    for (const orphanId of orphanIds) {
      const pruned = this._pruneLinkedBlocks(nextDoc, orphanId);
      if (pruned.changed) nextDoc = pruned.node;
    }

    await this.flushContentSave(parentPageId, nextDoc);
    // Deliberately NOT firing onRequestContentReload here — the caller
    // (typically _loadContent at editor load time) is about to read the
    // updated page itself. Firing reload would re-enter the load path.
    // Callers that want the reload event can fire it themselves via
    // fireContentReload(parentPageId).
    return orphanIds.length;
  }

  /**
   * Recursively collect pageIds of pageBlock nodes whose referenced page
   * either doesn't exist or no longer has `parentPageId` as its parent.
   */
  private async _findOrphanPageBlocks(node: any, parentPageId: string): Promise<string[]> {
    const referencedIds = new Set<string>();
    this._collectPageBlockIds(node, referencedIds);
    if (referencedIds.size === 0) return [];

    const orphans: string[] = [];
    for (const childId of referencedIds) {
      const child = await this.getPage(childId);
      if (!child || (child.parentId ?? null) !== parentPageId) {
        orphans.push(childId);
      }
    }
    return orphans;
  }

  private _collectPageBlockIds(node: any, into: Set<string>): void {
    if (!node || typeof node !== 'object') return;
    const t = typeof node.type === 'string' ? node.type : '';
    // Text nodes are the bulk of a document and never hold a block.
    if (t === 'text') return;
    const attrs = node.attrs as Record<string, unknown> | undefined;
    if (t === 'pageBlock' && typeof attrs?.pageId === 'string') {
      into.add(attrs.pageId as string);
    }
    const content = Array.isArray(node.content) ? node.content : null;
    if (content) for (const c of content) this._collectPageBlockIds(c, into);
  }

  /**
   * The sort_order that puts `movingId` right after `afterSiblingId` (at the
   * end when that is missing or last).  Placing between two siblings takes
   * the midpoint; once a gap is too small to halve, the siblings are
   * re-spaced to 1…n first (about fifty moves into one gap used to exhaust
   * the number's precision, and then two pages shared a position).
   */
  private async _sortOrderAfter(siblingsAll: readonly IPage[], movingId: string, afterSiblingId?: string): Promise<number> {
    const siblings = siblingsAll.filter((s) => s.id !== movingId).sort((a, b) => a.sortOrder - b.sortOrder);
    const maxSort = siblings.length > 0 ? siblings[siblings.length - 1]!.sortOrder : 0;
    const afterIdx = afterSiblingId ? siblings.findIndex((s) => s.id === afterSiblingId) : -1;
    if (afterIdx === -1 || afterIdx === siblings.length - 1) return maxSort + 1;
    const lo = siblings[afterIdx]!.sortOrder;
    const hi = siblings[afterIdx + 1]!.sortOrder;
    const mid = (lo + hi) / 2;
    if (hi - lo > 1e-6 && mid > lo && mid < hi) return mid;
    const res = await this._db.runTransaction(siblings.map((sib, i) => ({
      type: 'run' as const,
      sql: 'UPDATE pages SET sort_order = ? WHERE id = ?',
      params: [i + 1, sib.id],
    })));
    if (res.error) throw new Error(res.error.message);
    return afterIdx + 1.5;
  }

  /**
   * Reorder pages within a parent by assigning sequential sort_order values.
   *
   * @param parentId — parent page ID (null for root level)
   * @param orderedIds — page IDs in desired order
   */
  async reorderPages(_parentId: string | null, orderedIds: string[]): Promise<void> {
    // FLUSH pending content saves for all affected pages (belt-and-suspenders:
    // reorder only writes sort_order, not content). The old CANCEL here
    // silently dropped a page's in-flight content edits whenever the user
    // reordered the sidebar while typing.
    for (const id of orderedIds) {
      await this.flushPendingSaveNow(id);
    }

    for (let i = 0; i < orderedIds.length; i++) {
      const result = await this._db.run(
        `UPDATE pages SET sort_order = ?, updated_at = datetime('now') WHERE id = ?`,
        [i + 1, orderedIds[i]],
      );
      if (result.error) throw new Error(result.error.message);
    }

    this._onDidChangePage.fire({
      kind: PageChangeKind.Reordered,
      pageId: orderedIds[0] ?? '',
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Auto-Save Debounce (Task 2.3)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Schedule a debounced content save for a page.
   * Multiple rapid calls for the same page coalesce into a single write.
   * Different pages have independent debounce timers.
   *
   * @param pageId — page to save
   * @param content — stringified Tiptap JSON content
   */
  /**
   * True when a DIFFERENT writer committed new content to this page after the
   * debounced save was queued — so writing the queued (now stale) editor doc
   * would clobber it. This is the "AI streams a page / sidebar merges a card →
   * the editor's older doc saves over it" data-loss class.
   *
   * Detected on CONTENT, not revision: the title/icon reconciler bumps revision
   * without touching content, and must NOT be mistaken for a competing edit
   * (that would resurrect the M77 Phase 9.1 spurious-conflict problem).
   */
  private _pendingSaveIsStale(pageId: string, baseContent: string | undefined, targetStored: string): boolean {
    if (baseContent === undefined) return false;
    const currentStored = this._knownStoredContent.get(pageId);
    return currentStored !== undefined
      && currentStored !== baseContent    // committed content moved since we queued
      && currentStored !== targetStored;  // and it isn't already what we're about to write
  }

  /** A background save that would silently blank a page (blankGuard.ts). `shown` is what the saving editor last showed. */
  private _autoSaveWouldBlankPopulated(pageId: string, targetStored: string, shown?: string): boolean {
    return wouldBlank(targetStored, this._knownStoredContent.get(pageId), shown);
  }

  /** A few frames of the current call stack, for diagnostics. */
  private _shortStack(): string {
    return (new Error().stack ?? '').split('\n').slice(3, 8).map((s) => s.trim()).join(' <- ');
  }

  /** After an editor's save landed: tell who listens for edits, when the content really changed. */
  private _reportUserEdit(pageId: string, page: IPage, before: string | undefined): void {
    const change = pageEditChange(before, page.content);
    if (change) this._onDidEditPage.fire({ pageId, page, by: 'user', change });
  }

  /** `shown`: the content the editor last showed that matched the store (what an edit is measured from). */
  scheduleContentSave(pageId: string, content: string, shown?: string): void {
    const knownContent = this._knownStoredContent.get(pageId);
    // The editor shows unreadable pages read-only; this is the backstop.
    if (isUnreadableCanvasContent(knownContent)) {
      console.warn(`[CanvasDataService] Not saving page "${pageId}": its stored content cannot be read and is kept as is.`);
      return;
    }
    const normalized = normalizeCanvasContentForStorage(content);
    const pendingSave = this._pendingSaves.get(pageId);
    const retrySave = this._retryQueue.get(pageId);

    // equality must compare BOTH stored content and schema
    // version. Content equal but schemaVersion changed = the schema-migrate
    // hot-path; coalescing it away would silently drop the version bump.
    if (
      pendingSave?.content === normalized.storedContent &&
      pendingSave.schemaVersion === normalized.schemaVersion
    ) {
      return;
    }

    if (retrySave?.content === normalized.storedContent) {
      return;
    }

    if (!pendingSave && !retrySave && knownContent === normalized.storedContent) {
      return;
    }

    // Cancel existing timer for this page
    this._cancelPendingSave(pageId);
    // New content supersedes any pending retry (newer content wins)
    this._cancelRetry(pageId);

    // The stored state this edit is based on — used to detect a competing
    // external write (AI stream, sidebar merge) that landed before we fire.
    const scheduleBase = knownContent;

    const timer = setTimeout(async () => {
      this._pendingSaves.delete(pageId);
      // Drop the write if a different writer committed new content while this
      // save sat in the debounce window — otherwise the editor's stale doc
      // (e.g. the empty placeholder of a page the AI is still streaming into)
      // clobbers the freshly-written content. The reload re-seeds the editor.
      if (this._pendingSaveIsStale(pageId, scheduleBase, normalized.storedContent)) {
        this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'debounce' });
        return;
      }
      if (this._autoSaveWouldBlankPopulated(pageId, normalized.storedContent, shown)) {
        console.warn(`[CanvasDataService] Blocked auto-save that would blank populated page "${pageId}" (stale/never-loaded editor doc). Caller: ${this._shortStack()}`);
        this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'debounce' });
        return;
      }
      // capture `expectedRevision` at FIRE TIME, not at
      // schedule time. Between schedule and fire (up to `_autoSaveMs`),
      // another writer (title/icon reconciler, AI page tool, etc.) may
      // have bumped the revision; using the stale capture forces a
      // spurious revision-conflict error. Reading from `_knownRevisions`
      // here picks up the latest committed revision the service knows
      // about.
      const expectedRevision = this._knownRevisions.get(pageId);
      this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Flushing, source: 'debounce' });
      try {
        const was = shown ?? this._knownStoredContent.get(pageId);
        const page = await this.updatePage(pageId, {
          content: normalized.storedContent,
          contentSchemaVersion: normalized.schemaVersion,
          expectedRevision,
        });
        this._knownRevisions.set(pageId, page.revision);
        this._onDidSavePage.fire({ pageId, page });
        this._reportUserEdit(pageId, page, was);
        this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'debounce' });
      } catch (err) {
        console.error(`[CanvasDataService] Auto-save failed for page "${pageId}":`, err);
        if (err instanceof Error && err.message.includes('Revision conflict')) {
          // Revision conflicts need fresh revision — don't retry with stale data
          try {
            const latest = await this.getPage(pageId);
            if (latest) this._knownRevisions.set(pageId, latest.revision);
          } catch {
            // ignore refresh failure
          }
          this._onDidChangeSaveState.fire({
            pageId,
            kind: SaveStateKind.Failed,
            source: 'debounce',
            error: err instanceof Error ? err.message : String(err),
          });
        } else {
          // Non-revision-conflict failure — schedule retry with backoff
          this._scheduleRetry(pageId, normalized.storedContent, normalized.schemaVersion, 0, scheduleBase, shown);
        }
      }
    }, this._autoSaveMs);

    this._pendingSaves.set(pageId, {
      timer,
      content: normalized.storedContent,
      schemaVersion: normalized.schemaVersion,
      expectedRevision: this._knownRevisions.get(pageId),
      baseContent: scheduleBase,
      shown,
    });
    this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Pending, source: 'debounce' });
  }

  /**
   * Force-save all pending auto-saves immediately.
   * Used before shutdown, workspace change, or tool deactivation.
   */
  async flushPendingSaves(): Promise<void> {
    const pending = [...this._pendingSaves.entries()];
    this._pendingSaves.clear();

    for (const [pageId, entry] of pending) {
      await this._flushPendingEntry(pageId, entry);
    }
  }

  /**
   * Start every pending save at once, for the page being unloaded (a window
   * reload).  Nothing after an unload gets an answer, so a flush that waits
   * for one page before writing the next only ever sent the first; started
   * together, each write's request is out before the page goes (C16).
   */
  flushPendingSavesForUnload(): void {
    const pending = [...this._pendingSaves.entries()];
    this._pendingSaves.clear();
    for (const [pageId, entry] of pending) {
      void this._flushPendingEntry(pageId, entry).catch(() => { /* unloading */ });
    }
  }

  /**
   * Force-save ONE page's pending auto-save immediately (no-op when none).
   *
   * This is the flush-before-merge invariant: every operation that MERGES into
   * a page's STORED content (appending/pruning pageBlock cards on a parent,
   * moving blocks between pages, …) must flush that page's pending debounced
   * save FIRST. The old behaviour was to CANCEL the pending save, which
   * silently dropped the user's in-flight edits — and worse, when the parent
   * was open in an editor, the editor's stale doc would later save over the
   * merged content and wipe the freshly-appended card (the "subpage created
   * from the sidebar loses its card" bug).
   */
  async flushPendingSaveNow(pageId: string): Promise<void> {
    const entry = this._pendingSaves.get(pageId);
    if (!entry) return;
    this._pendingSaves.delete(pageId);
    clearTimeout(entry.timer);
    await this._flushPendingEntry(pageId, entry);
  }

  private async _flushPendingEntry(
    pageId: string,
    { timer, content, baseContent, shown }: { timer: ReturnType<typeof setTimeout>; content: string; baseContent?: string; shown?: string },
  ): Promise<void> {
    clearTimeout(timer);
    const normalized = normalizeCanvasContentForStorage(content);
    // Same stale-write guard as the debounce timer: if another writer committed
    // new content since this save was queued, flushing the editor's older doc
    // would clobber it. (A flush-before-merge runs BEFORE the merge writes, so
    // its base still matches and it proceeds normally.)
    if (this._pendingSaveIsStale(pageId, baseContent, normalized.storedContent)) {
      this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'flush' });
      return;
    }
    if (this._autoSaveWouldBlankPopulated(pageId, normalized.storedContent, shown)) {
      console.warn(`[CanvasDataService] Blocked flush that would blank populated page "${pageId}" (stale/never-loaded editor doc). Caller: ${this._shortStack()}`);
      this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'flush' });
      return;
    }
    // refresh expectedRevision at flush time instead of
    // trusting the value captured at schedule time. The pending entry's
    // captured revision could be stale by the time flush runs.
    const expectedRevision = this._knownRevisions.get(pageId);
    this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Flushing, source: 'flush' });
    try {
      const was = shown ?? this._knownStoredContent.get(pageId);
      const page = await this.updatePage(pageId, {
        content: normalized.storedContent,
        contentSchemaVersion: normalized.schemaVersion,
        expectedRevision,
      });
      this._knownRevisions.set(pageId, page.revision);
      this._onDidSavePage.fire({ pageId, page });
      this._reportUserEdit(pageId, page, was);
      this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'flush' });
    } catch (err) {
      console.error(`[CanvasDataService] Flush failed for page "${pageId}":`, err);
      this._onDidChangeSaveState.fire({
        pageId,
        kind: SaveStateKind.Failed,
        source: 'flush',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Decode page content for editor usage and auto-heal malformed/legacy storage.
   * Returns a valid TipTap document object in all cases.
   */
  async decodePageContentForEditor(page: IPage): Promise<{ doc: any; recovered: boolean; unreadable?: boolean }> {
    const decoded = decodeCanvasContent(page.content);

    // Unreadable content is shown as a notice, read-only, and left untouched
    // in storage.  (It used to be "repaired" to an empty page on open.)
    if (decoded.unreadable) {
      console.error(`[CanvasDataService] Page "${page.id}" content cannot be read (${decoded.reason}); left unchanged.`);
      return {
        doc: {
          type: 'doc',
          content: [{
            type: 'paragraph',
            content: [{ type: 'text', text: 'This page\'s content could not be read. It is shown read-only and kept exactly as stored, so it can still be recovered from version history or a backup.' }],
          }],
        },
        recovered: false,
        unreadable: true,
      };
    }

    if (decoded.needsRepair) {
      console.warn(
        `[CanvasDataService] Content repair for page "${page.id}" (${decoded.reason ?? 'normalization'})`,
      );
      try {
        await this.updatePage(page.id, {
          content: decoded.repairedStoredContent,
          contentSchemaVersion: decoded.schemaVersion,
        });
        this._onDidChangeSaveState.fire({ pageId: page.id, kind: SaveStateKind.Saved, source: 'repair' });
      } catch (err) {
        console.error(`[CanvasDataService] Content repair write failed for page "${page.id}":`, err);
        this._onDidChangeSaveState.fire({
          pageId: page.id,
          kind: SaveStateKind.Failed,
          source: 'repair',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return { doc: decoded.doc, recovered: decoded.needsRepair };
  }

  /**
   * Number of pages with pending (unsaved) content changes.
   */
  get pendingSaveCount(): number {
    return this._pendingSaves.size;
  }

  /**
   * Whether a specific page has a pending auto-save.
   */
  hasPendingSave(pageId: string): boolean {
    return this._pendingSaves.has(pageId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Favorites (Capability 10)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Toggle the favorite state of a page.
   */
  async toggleFavorite(pageId: string): Promise<IPage> {
    const page = await this.getPage(pageId);
    if (!page) throw new Error(`[CanvasDataService] Page "${pageId}" not found`);
    return this.updatePage(pageId, { isFavorited: !page.isFavorited });
  }

  /**
   * Get the most-recently-updated non-archived pages. M77 Phase 11.3 —
   * powers the sidebar Recents section. Defaults to 5 entries; sidebar
   * tunes the limit.
   */
  async getRecentPages(limit: number = 5): Promise<IPageSummary[]> {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    const result = await this._db.all(
      `SELECT ${PAGE_SUMMARY_COLUMNS} FROM pages WHERE is_archived = 0 AND id NOT IN (${SYNCED_CONTENT_PAGES})
        ORDER BY updated_at DESC LIMIT ?`,
      [safeLimit],
    );
    if (result.error) throw new Error(result.error.message);
    return (result.rows ?? []).map(rowToPageSummary);
  }

  /**
   * Get all favorited (non-archived) pages, ordered by title.
   */
  async getFavoritedPages(): Promise<IPageSummary[]> {
    const result = await this._db.all(
      `SELECT ${PAGE_SUMMARY_COLUMNS} FROM pages WHERE is_favorited = 1 AND is_archived = 0 AND id NOT IN (${SYNCED_CONTENT_PAGES}) ORDER BY title`,
    );
    if (result.error) throw new Error(result.error.message);
    return (result.rows ?? []).map(rowToPageSummary);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Archive / Trash (Capability 10)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Soft-delete a page by setting is_archived = 1.
   */
  async archivePage(pageId: string): Promise<void> {
    // Remember where the page's card sits in its parent, so Restore puts it
    // back there and not at the end.
    const page = await this.getPage(pageId);
    if (page?.parentId) {
      const parent = await this.getPage(page.parentId);
      const decoded = parent ? decodeCanvasContent(parent.content) : null;
      const anchor = decoded && !decoded.unreadable ? this._locateCard(decoded.doc, pageId) : null;
      if (anchor) {
        await this._db.run('UPDATE pages SET trashed_card_anchor = ? WHERE id = ?', [JSON.stringify(anchor), pageId]);
      }
    }
    const archivedIds = await this._archivePageSubtree(pageId);
    for (const archivedId of archivedIds) {
      await this._removeLinkedBlocksForPageId(archivedId);
    }
  }

  /** Where a page's card is: the block it is inside (null = the page) and the block before it. */
  private _locateCard(doc: any, childId: string): { container: string | null; after: string | null } | null {
    // `parentId`: the immediate parent's own id; null for the page itself;
    // undefined when that block has none (then the place cannot be named and
    // Restore uses the end of the page rather than guess a level).
    const walk = (node: any, parentId: string | null | undefined): { container: string | null; after: string | null } | null => {
      const children: any[] = Array.isArray(node?.content) ? node.content : [];
      for (let i = 0; i < children.length; i++) {
        const c = children[i];
        if (c?.type === 'pageBlock' && c.attrs?.pageId === childId) {
          if (parentId === undefined) return null;
          const prev = children[i - 1];
          return { container: parentId, after: typeof prev?.attrs?.id === 'string' ? prev.attrs.id : null };
        }
        const found = walk(c, typeof c?.attrs?.id === 'string' ? c.attrs.id : undefined);
        if (found) return found;
      }
      return null;
    };
    return walk(doc, null);
  }

  /** `doc` with `card` put back at `anchor` (the end of the page when the anchor is gone). */
  private _insertCardAt(doc: any, card: any, anchor: { container: string | null; after: string | null } | null): any {
    const insertInto = (node: any): any | null => {
      const children: any[] = Array.isArray(node.content) ? node.content : [];
      const at = anchor?.after ? children.findIndex((c) => c?.attrs?.id === anchor.after) : -1;
      if (anchor?.after && at < 0) return null;
      const next = [...children];
      next.splice(anchor?.after ? at + 1 : 0, 0, card);
      return { ...node, content: next };
    };
    if (anchor) {
      if (anchor.container === null) {
        const placed = insertInto(doc);
        if (placed) return placed;
      } else {
        let placed = false;
        const visit = (node: any): any => {
          if (placed || !node || typeof node !== 'object') return node;
          if (node.attrs?.id === anchor.container && Array.isArray(node.content)) {
            const done = insertInto(node);
            if (done) { placed = true; return done; }
          }
          if (Array.isArray(node.content)) return { ...node, content: node.content.map(visit) };
          return node;
        };
        const result = visit(doc);
        if (placed) return result;
      }
    }
    return { ...doc, content: [...(Array.isArray(doc.content) ? doc.content : []), card] };
  }

  /**
   * Restore an archived page and its entire subtree.
   *
   * Symmetric to `archivePage` — flips `is_archived = 0` for every descendant
   * and re-attaches a `pageBlock` card to each restored child's parent doc
   * (idempotently — skipped if the parent is itself archived or already
   * contains a card for the child).
   */
  async restorePage(pageId: string): Promise<IPage> {
    const subtreeIds = await this._getPageSubtreeIds(pageId);
    if (subtreeIds.length === 0) {
      throw new Error(`[CanvasDataService] Page "${pageId}" not found for restore`);
    }

    const restoreResult = await this._db.run(
      `WITH RECURSIVE subtree(id) AS (
         SELECT id FROM pages WHERE id = ?
         UNION ALL
         SELECT p.id FROM pages p JOIN subtree s ON p.parent_id = s.id
       )
       UPDATE pages
       SET is_archived = 0,
           updated_at = datetime('now')
       WHERE id IN (SELECT id FROM subtree)`,
      [pageId],
    );
    if (restoreResult.error) throw new Error(restoreResult.error.message);

    // A page restored out of a parent that is still in the Trash (or gone)
    // moves to the top level (Notion).  Left under the trashed parent, it was
    // invisible in the tree and Empty Trash deleted it with the parent (C3).
    await this._rerootIfParentGone(pageId);

    // fetch the entire restored subtree + every parent we
    // might re-attach a pageBlock card to in TWO queries instead of N
    // sequential getPage() round-trips. For a subtree of K pages the old
    // path issued ~3K IPC calls (Updated emit, child fetch, parent
    // fetch); this issues 2 (subtree + parents).
    const subtreeRowsResult = await this._db.all(
      `SELECT * FROM pages WHERE id IN (${subtreeIds.map(() => '?').join(',')})`,
      subtreeIds,
    );
    if (subtreeRowsResult.error) throw new Error(subtreeRowsResult.error.message);
    const subtreePages = (subtreeRowsResult.rows ?? []).map(rowToPage);
    const subtreeById = new Map(subtreePages.map((p) => [p.id, p] as const));

    // Collect distinct parent ids that aren't already inside the subtree
    // (a parent inside the subtree was also restored; its archival state
    // is already known).
    const subtreeIdSet = new Set(subtreeIds);
    const externalParentIds = new Set<string>();
    for (const p of subtreePages) {
      if (p.parentId && !subtreeIdSet.has(p.parentId)) {
        externalParentIds.add(p.parentId);
      }
    }

    const parentById = new Map<string, IPage>();
    for (const p of subtreePages) parentById.set(p.id, p); // self can be a parent of children
    if (externalParentIds.size > 0) {
      const externalIds = [...externalParentIds];
      const parentRows = await this._db.all(
        `SELECT * FROM pages WHERE id IN (${externalIds.map(() => '?').join(',')})`,
        externalIds,
      );
      if (parentRows.error) throw new Error(parentRows.error.message);
      for (const row of parentRows.rows ?? []) {
        const parent = rowToPage(row);
        parentById.set(parent.id, parent);
      }
    }

    // Fire Updated events for the whole subtree so the sidebar refreshes.
    for (const id of subtreeIds) {
      const page = subtreeById.get(id);
      if (page) {
        this._onDidChangePage.fire({
          kind: PageChangeKind.Updated,
          pageId: id,
          page,
          changedFields: ['isArchived'] as PageMutationField[],
        });
      }
    }

    // Re-append pageBlock cards to non-archived parents.
    // Collect per-child failures instead of throwing on the first one so
    // a single bad child can't strand the rest of the cascade. The first
    // failure is rethrown at the end carrying all failed ids so the
    // caller can surface them.
    const restoreFailures: { childId: string; error: Error }[] = [];
    for (const id of subtreeIds) {
      const child = subtreeById.get(id);
      if (!child || !child.parentId) continue;
      const parent = parentById.get(child.parentId);
      if (!parent || parent.isArchived) continue;
      try {
        await this._ensureLinkedBlockOnParent(parent, child);
      } catch (err) {
        restoreFailures.push({
          childId: id,
          error: err instanceof Error ? err : new Error(String(err)),
        });
      }
    }

    const root = subtreeById.get(pageId) ?? await this.getPage(pageId);
    if (!root) throw new Error(`[CanvasDataService] Page "${pageId}" not found after restore`);

    if (restoreFailures.length > 0) {
      const ids = restoreFailures.map((f) => f.childId).join(', ');
      const first = restoreFailures[0].error.message;
      throw new Error(
        `[CanvasDataService] restorePage("${pageId}") partial failure — ${restoreFailures.length} child(ren) failed to re-attach: ${ids}. First error: ${first}`,
      );
    }

    return root;
  }

  /**
   * Move a page to the top level when its parent is archived or missing.
   * @returns true when the page was moved.
   */
  private async _rerootIfParentGone(pageId: string): Promise<boolean> {
    const row = await this._db.get(
      `SELECT p.parent_id AS parent_id, parent.is_archived AS parent_archived, parent.id AS parent_exists
         FROM pages p LEFT JOIN pages parent ON parent.id = p.parent_id
        WHERE p.id = ?`,
      [pageId],
    );
    if (row.error) throw new Error(row.error.message);
    const r = row.row as { parent_id?: string | null; parent_archived?: number | null; parent_exists?: string | null } | null;
    if (!r || !r.parent_id) return false;
    if (r.parent_exists && !r.parent_archived) return false;
    const max = await this._db.get('SELECT MAX(sort_order) as max_sort FROM pages WHERE parent_id IS NULL');
    const sortOrder = ((max.row?.max_sort as number | null) ?? 0) + 1;
    const moved = await this._db.run(
      `UPDATE pages SET parent_id = NULL, sort_order = ?, updated_at = datetime('now') WHERE id = ?`,
      [sortOrder, pageId],
    );
    if (moved.error) throw new Error(moved.error.message);
    const page = await this.getPage(pageId);
    this._onDidChangePage.fire({ kind: PageChangeKind.Moved, pageId, page: page ?? undefined });
    return true;
  }

  /**
   * Empty the Trash: permanently delete every page in it, read at the time
   * this runs (a list captured earlier may hold pages restored since).
   */
  async emptyTrash(): Promise<void> {
    // Roots of the Trash: archived pages whose parent is not also archived.
    // Deleting a root takes its archived descendants with it.
    for (let guard = 0; guard < 1000; guard++) {
      const roots = await this._db.all(
        `SELECT p.id FROM pages p LEFT JOIN pages parent ON parent.id = p.parent_id
          WHERE p.is_archived = 1 AND (parent.id IS NULL OR parent.is_archived = 0)`,
      );
      if (roots.error) throw new Error(roots.error.message);
      const ids = (roots.rows ?? []).map((r) => r.id as string);
      if (ids.length === 0) return;
      for (const id of ids) await this.permanentlyDeletePage(id);
    }
  }

  /**
   * Permanently delete a page that is in the Trash (true delete, not soft),
   * with its archived descendants.  A page not in the Trash is refused, and a
   * live page still nested under the deleted one is first moved to the top
   * level — the cascade must only ever take pages the user trashed (C3).
   */
  async permanentlyDeletePage(pageId: string): Promise<void> {
    const rootRow = await this._db.get('SELECT is_archived FROM pages WHERE id = ?', [pageId]);
    if (rootRow.error) throw new Error(rootRow.error.message);
    if (!rootRow.row) return; // already gone
    if (!rootRow.row.is_archived) {
      throw new Error(`[CanvasDataService] Page "${pageId}" is not in the Trash; refusing to delete it permanently`);
    }
    // Live pages inside the subtree whose parent is archived: lift them out.
    const live = await this._db.all(
      `WITH RECURSIVE subtree(id) AS (
         SELECT id FROM pages WHERE id = ?
         UNION ALL
         SELECT p.id FROM pages p JOIN subtree s ON p.parent_id = s.id
       )
       SELECT p.id FROM pages p JOIN pages parent ON parent.id = p.parent_id
        WHERE p.id IN (SELECT id FROM subtree) AND p.is_archived = 0 AND parent.is_archived = 1`,
      [pageId],
    );
    if (live.error) throw new Error(live.error.message);
    for (const r of live.rows ?? []) await this._rerootIfParentGone(r.id as string);

    const deletedIds = await this._getPageSubtreeIds(pageId);

    for (const id of deletedIds.length > 0 ? deletedIds : [pageId]) {
      this._cancelPendingSave(id);
      this._cancelRetry(id);
    }

    const result = await this._db.run('DELETE FROM pages WHERE id = ?', [pageId]);
    if (result.error) throw new Error(result.error.message);

    for (const deletedId of deletedIds) {
      await this._removeLinkedBlocksForPageId(deletedId);
      this._knownRevisions.delete(deletedId);
      this._knownStoredContent.delete(deletedId);
      if (deletedId !== pageId) {
        this._onDidChangePage.fire({ kind: PageChangeKind.Deleted, pageId: deletedId });
      }
    }

    this._knownRevisions.delete(pageId);
    this._knownStoredContent.delete(pageId);
    this._onDidChangePage.fire({ kind: PageChangeKind.Deleted, pageId });
  }

  /**
   * Get all archived pages, ordered by most recently deleted.
   */
  async getArchivedPages(): Promise<IPageSummary[]> {
    const result = await this._db.all(
      `SELECT ${PAGE_SUMMARY_COLUMNS} FROM pages WHERE is_archived = 1 ORDER BY updated_at DESC`,
    );
    if (result.error) throw new Error(result.error.message);
    return (result.rows ?? []).map(rowToPageSummary);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Breadcrumb Ancestors (Capability 10)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Walk up the parent chain to build a breadcrumb list.
   * Returns ancestors from root → immediate parent (excludes the page itself).
   */
  /** Make the content page for a new synced block, holding `doc` (or one
   *  empty line). Returns its id, which every copy of the block carries. */
  async createSyncedContent(doc?: unknown): Promise<string> {
    const page = await this.createPage(null, 'Synced block');
    const res = await this._db.run('INSERT INTO synced_blocks (page_id) VALUES (?)', [page.id]);
    if (res.error) {
      try { await this.deletePage(page.id); } catch { /* best effort */ }
      throw new Error(res.error.message);
    }
    // createPage announced it as a new page, and the sidebar may have listed
    // it before it was marked; announce it again now it is hidden.
    this._onDidChangePage.fire({ kind: PageChangeKind.Moved, pageId: page.id });
    const content = doc ?? { type: 'doc', content: [{ type: 'paragraph' }] };
    await this.updatePage(page.id, { content: JSON.stringify(content) });
    return page.id;
  }

  /** Whether `pageId` is the content of a synced block (never shown as a page). */
  async isSyncedContent(pageId: string): Promise<boolean> {
    const res = await this._db.get('SELECT 1 AS yes FROM synced_blocks WHERE page_id = ?', [pageId]);
    return !!res.row;
  }

  /** How many live pages hold a copy of the synced block `syncId`. */
  async countSyncedCopies(syncId: string): Promise<number> {
    const res = await this._db.get(
      `SELECT COUNT(*) AS n FROM pages WHERE is_archived = 0 AND id != ? AND instr(content, ?) > 0`,
      [syncId, `"syncId":"${syncId}"`],
    );
    return Number(res.row?.n ?? 0);
  }

  /** Live pages whose body links to `pageId`: an `@` link, Link to Page, a
   *  copied block link. A page's own card for a child is not a link. */
  async getBacklinks(pageId: string): Promise<IPage[]> {
    const result = await this._db.all(
      `SELECT * FROM pages
        WHERE is_archived = 0 AND id != ? AND (instr(content, ?) > 0 OR instr(content, ?) > 0)
        ORDER BY title COLLATE NOCASE`,
      [pageId, ...pageLinkForms(pageId)],
    );
    if (result.error) throw new Error(result.error.message);
    return (result.rows ?? []).map(rowToPage);
  }

  async getAncestors(pageId: string): Promise<IPage[]> {
    const ancestors: IPage[] = [];
    let currentId: string | null = pageId;

    // Visited set prevents infinite loops from circular parentId chains
    const visited = new Set<string>();
    const MAX_DEPTH = 30;
    let depth = 0;

    while (currentId && depth < MAX_DEPTH) {
      if (visited.has(currentId)) break; // cycle detected
      visited.add(currentId);

      const page = await this.getPage(currentId);
      if (!page) break;
      if (currentId !== pageId) {
        ancestors.unshift(page); // prepend so order is root→parent
      }
      currentId = page.parentId;
      depth++;
    }

    return ancestors;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Page Duplication (Capability 10 — Task 10.4)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Deep-copy a page and all its descendants.
   *
   * Two contracts that the original implementation violated and this
   * version restores:
   *   1. The duplicated root must appear as a pageBlock in its new
   *      parent's content (when parent is non-null). Otherwise the
   *      sidebar shows the new page but the parent's canvas doesn't.
   *   2. Embedded pageBlock references inside the duplicated subtree
   *      must be remapped from old child IDs to the newly-minted IDs.
   *      Otherwise the duplicated parents' pageBlocks still point at
   *      the original children — clicking them navigates back to the
   *      source tree.
   *
   * Implementation: pre-walk the source subtree to mint every new ID
   * upfront, then insert each duplicate with its content rewritten via
   * the id map, then atomically append the root's pageBlock to its new
   * parent's content.
   */
  async duplicatePage(pageId: string): Promise<IPage> {
    const source = await this.getPage(pageId);
    if (!source) throw new Error(`[CanvasDataService] Page "${pageId}" not found for duplication`);

    // Pre-mint new IDs for every page in the source subtree. Doing this
    // before any INSERT lets us remap pageBlock references inside cloned
    // content (a parent's content references its children's old IDs;
    // those references must point at the *new* children, not the source).
    const idMap = new Map<string, string>();
    await this._buildSubtreeIdMap(source.id, idMap, new Set(), 0);

    // Calculate sort order: place after original among its siblings
    const siblings = source.parentId === null
      ? await this.getRootPages()
      : await this.getChildren(source.parentId);
    const maxSort = siblings.length > 0
      ? Math.max(...siblings.map(s => s.sortOrder))
      : 0;

    const rootCopy = await this._duplicateRecursive(source, source.parentId, maxSort + 1, true, new Set(), 0, idMap);

    // Append the root copy's pageBlock to the new parent's content. The
    // recursive insert handles each duplicated *parent's* internal
    // pageBlocks (via idMap remap), but the root's *outer* parent is
    // outside the duplicated subtree, so it needs an explicit ensure.
    // Mirrors the contract movePageWithBlocks / createChildPageWithBlock
    // honour for their respective hierarchy mutations.
    if (rootCopy.parentId !== null) {
      try {
        await this.ensurePageBlockOnParent(rootCopy.parentId, rootCopy.id);
      } catch (err) {
        // The duplicate exists in the DB at this point; surfacing the
        // failure rather than silently leaving the parent block missing
        // is the right move. Caller will see the error and can retry.
        console.error('[CanvasDataService] duplicatePage: failed to add pageBlock to new parent:', err);
        throw err;
      }
    }
    return rootCopy;
  }

  /** Hard cap to keep recursion bounded even if data is corrupt. */
  private static readonly MAX_TREE_DEPTH = 64;

  /**
   * Walk the source subtree assigning a fresh UUID to every page. Used
   * by duplicatePage to build the old→new map before any INSERTs run,
   * so cloned content can have its pageBlock pageId references remapped
   * in a single pass.
   */
  private async _buildSubtreeIdMap(
    sourceId: string,
    into: Map<string, string>,
    visited: Set<string>,
    depth: number,
  ): Promise<void> {
    if (depth > CanvasDataService.MAX_TREE_DEPTH) return;
    if (visited.has(sourceId)) return;
    visited.add(sourceId);
    into.set(sourceId, crypto.randomUUID());
    const children = await this.getChildren(sourceId);
    for (const child of children) {
      await this._buildSubtreeIdMap(child.id, into, visited, depth + 1);
    }
  }

  /**
   * Rewrite a stored-content string so every pageBlock pageId that
   * appears in the id map gets replaced with the mapped value. Returns
   * the original string unchanged if nothing in the doc references a
   * mapped id (cheap no-op for content with no pageBlocks).
   */
  private _remapContentPageBlockIds(storedContent: string | null | undefined, idMap: Map<string, string>): string | null | undefined {
    if (!storedContent || idMap.size === 0) return storedContent;
    try {
      const decoded = decodeCanvasContent(storedContent);
      const remapped = this._remapPageBlockIdsInNode(decoded.doc, idMap);
      if (!remapped.changed) return storedContent;
      return encodeCanvasContentFromDoc(remapped.node).storedContent;
    } catch {
      // If decode fails the content is malformed; let the duplicate
      // proceed with the raw bytes so we don't drop the user's data.
      return storedContent;
    }
  }

  private _remapPageBlockIdsInNode(node: any, idMap: Map<string, string>): { node: any; changed: boolean } {
    if (!node || typeof node !== 'object') return { node, changed: false };
    let changed = false;
    let result: any = node;

    if (node.type === 'pageBlock' && typeof node.attrs?.pageId === 'string') {
      const mapped = idMap.get(node.attrs.pageId);
      if (mapped && mapped !== node.attrs.pageId) {
        result = { ...node, attrs: { ...node.attrs, pageId: mapped } };
        changed = true;
      }
    }

    if (Array.isArray(node.content)) {
      const newContent: any[] = [];
      let childrenChanged = false;
      for (const child of node.content) {
        const r = this._remapPageBlockIdsInNode(child, idMap);
        if (r.changed) childrenChanged = true;
        newContent.push(r.node);
      }
      if (childrenChanged) {
        result = { ...result, content: newContent };
        changed = true;
      }
    }

    return { node: result, changed };
  }

  private async _duplicateRecursive(
    source: IPage,
    newParentId: string | null,
    sortOrder: number,
    isRoot: boolean,
    visited: Set<string>,
    depth: number,
    idMap: Map<string, string>,
  ): Promise<IPage> {
    if (depth > CanvasDataService.MAX_TREE_DEPTH) {
      throw new Error(`[CanvasDataService] Duplicate aborted — max depth ${CanvasDataService.MAX_TREE_DEPTH} exceeded`);
    }
    if (visited.has(source.id)) {
      throw new Error(`[CanvasDataService] Duplicate aborted — cycle detected at "${source.id}"`);
    }
    visited.add(source.id);
    // Use the pre-minted ID from the subtree map so embedded pageBlocks
    // in the duplicated content can resolve to it. Fall back to a fresh
    // UUID if the source was created mid-walk (defensive).
    const newId = idMap.get(source.id) ?? crypto.randomUUID();
    const title = isRoot ? `Copy of ${source.title}` : source.title;

    // Remap pageBlock pageIds inside the cloned content so a duplicated
    // parent's blocks point at the duplicated children, not the source.
    const rewrittenContent = this._remapContentPageBlockIds(source.content, idMap);

    // Insert duplicated page (copy content, icon, cover, font, width, text — NOT favorite, locked)
    const result = await this._db.run(
      `INSERT INTO pages (id, parent_id, title, icon, content, content_schema_version, sort_order, cover_url, cover_y_offset, font_family, full_width, small_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId,
        newParentId,
        title,
        source.icon,
        rewrittenContent,
        source.contentSchemaVersion,
        sortOrder,
        source.coverUrl,
        source.coverYOffset,
        source.fontFamily,
        source.fullWidth ? 1 : 0,
        source.smallText ? 1 : 0,
      ],
    );
    if (result.error) throw new Error(result.error.message);

    const newPage = await this.getPage(newId);
    if (!newPage) throw new Error(`[CanvasDataService] Duplicated page "${newId}" not found after insert`);

    this._onDidChangePage.fire({ kind: PageChangeKind.Created, pageId: newId, page: newPage });

    // Recursively duplicate children
    const children = await this.getChildren(source.id);
    for (let i = 0; i < children.length; i++) {
      await this._duplicateRecursive(children[i], newId, i + 1, false, visited, depth + 1, idMap);
    }

    return newPage;
  }

  // ── Internal ──

  /**
   * retry a transactional operation on revision conflict.
   *
   * Atomic helpers (movePageWithBlocks, createChildPageWithBlock) include
   * `revision = ?` guards in their UPDATE clauses so a write that races
   * with our read fails as 0 changes. The helper throws a revision-
   * conflict error which we catch here, re-read, and retry. Three
   * attempts cover the realistic contention window; beyond that, the
   * conflict is structural and should surface to the user.
   *
   * Errors that don't match the revision-conflict pattern propagate
   * immediately — no retrying e.g. cycle-prevention rejections.
   */
  private async _retryOnRevisionConflict<T>(
    operation: () => Promise<T>,
    label: string,
    maxAttempts: number = 3,
  ): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await operation();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/revision conflict/i.test(msg)) {
          throw err;
        }
        lastErr = err;
        if (attempt < maxAttempts) {
          // Tiny back-off so a save burst can clear before we retry.
          await new Promise((resolve) => setTimeout(resolve, 10 * attempt));
        }
      }
    }
    throw lastErr instanceof Error
      ? new Error(`[CanvasDataService] ${label} failed after ${maxAttempts} attempts: ${lastErr.message}`)
      : new Error(`[CanvasDataService] ${label} failed after ${maxAttempts} attempts`);
  }

  private _cancelPendingSave(pageId: string): void {
    const pending = this._pendingSaves.get(pageId);
    if (pending) {
      clearTimeout(pending.timer);
      this._pendingSaves.delete(pageId);
    }
  }

  /** Public passthrough for callers about to mutate a page through a
   *  non-debounced path. See ICanvasDataService.cancelPendingSave. */
  cancelPendingSave(pageId: string): void {
    this._cancelPendingSave(pageId);
  }

  /**
   * Cancel a pending retry for a page.
   */
  private _cancelRetry(pageId: string): void {
    const retry = this._retryQueue.get(pageId);
    if (retry) {
      clearTimeout(retry.timer);
      this._retryQueue.delete(pageId);
    }
  }

  /**
   * Schedule a retry for a failed auto-save with exponential backoff.
   * Delays: 1s, 2s, 4s. After MAX_RETRIES failures, fires SaveStateKind.Failed.
   */
  private _scheduleRetry(
    pageId: string,
    storedContent: string,
    schemaVersion: number,
    attempt: number,
    baseContent?: string,
    shown?: string,
  ): void {
    if (attempt >= CanvasDataService.MAX_RETRIES) {
      console.error(`[CanvasDataService] Auto-save retry exhausted for page "${pageId}" after ${attempt} attempts`);
      this._retryQueue.delete(pageId);
      this._onDidChangeSaveState.fire({
        pageId,
        kind: SaveStateKind.Failed,
        source: 'debounce',
        error: `Auto-save failed after ${attempt} retry attempts`,
      });
      return;
    }

    const delayMs = CanvasDataService.RETRY_BASE_MS * Math.pow(2, attempt);
    this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Retrying, source: 'debounce' });

    const timer = setTimeout(async () => {
      this._retryQueue.delete(pageId);
      // The same checks as the first attempt: another writer's content that
      // landed meanwhile is not overwritten with this older doc (the reload
      // merge keeps the typing), and a populated page is not blanked.
      if (this._pendingSaveIsStale(pageId, baseContent, storedContent)) {
        this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'debounce' });
        return;
      }
      if (this._autoSaveWouldBlankPopulated(pageId, storedContent, shown)) {
        console.warn(`[CanvasDataService] Blocked retry that would blank populated page "${pageId}".`);
        this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'debounce' });
        return;
      }
      this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Flushing, source: 'debounce' });
      try {
        // Re-fetch latest revision for the retry attempt
        const freshRevision = this._knownRevisions.get(pageId);
        const was = shown ?? this._knownStoredContent.get(pageId);
        const page = await this.updatePage(pageId, {
          content: storedContent,
          contentSchemaVersion: schemaVersion,
          expectedRevision: freshRevision,
        });
        this._knownRevisions.set(pageId, page.revision);
        this._onDidSavePage.fire({ pageId, page });
        this._reportUserEdit(pageId, page, was);
        this._onDidChangeSaveState.fire({ pageId, kind: SaveStateKind.Saved, source: 'debounce' });
      } catch (retryErr) {
        console.error(`[CanvasDataService] Retry ${attempt + 1}/${CanvasDataService.MAX_RETRIES} failed for page "${pageId}":`, retryErr);
        if (retryErr instanceof Error && retryErr.message.includes('Revision conflict')) {
          // Revision conflict during retry — refresh revision and try again
          try {
            const latest = await this.getPage(pageId);
            if (latest) this._knownRevisions.set(pageId, latest.revision);
          } catch {
            // ignore
          }
        }
        // After a revision conflict the refreshed page is the known state, so
        // the next attempt sees the other writer's content and stands down.
        this._scheduleRetry(pageId, storedContent, schemaVersion, attempt + 1, baseContent, shown);
      }
    }, delayMs);

    this._retryQueue.set(pageId, { timer, content: storedContent, retries: attempt, expectedRevision: this._knownRevisions.get(pageId) });
  }

  /**
   * Assemble a flat list of pages into a tree structure.
   */
  private _assembleTree<T extends IPageSummary>(pages: T[]): TreeNodeOf<T>[] {
    const nodeMap = new Map<string, TreeNodeOf<T>>();
    const roots: TreeNodeOf<T>[] = [];

    // Create mutable nodes
    for (const page of pages) {
      nodeMap.set(page.id, { ...page, children: [] });
    }

    // Link children to parents
    for (const page of pages) {
      const node = nodeMap.get(page.id)!;
      if (page.parentId === null) {
        roots.push(node);
      } else {
        const parent = nodeMap.get(page.parentId);
        if (parent) {
          parent.children.push(node);
        } else {
          // Orphan — treat as root, but log so corruption is visible.
          console.warn(`[CanvasDataService] Orphan page "${page.id}" — parent "${page.parentId}" missing; promoting to root`);
          roots.push(node);
        }
      }
    }

    return roots;
  }

  /**
   * True if the doc tree contains a `pageBlock` referencing `targetPageId`
   * anywhere (top-level, in columns, callouts, details, etc.).
   */
  private _docContainsPageBlock(node: any, targetPageId: string): boolean {
    if (!node || typeof node !== 'object') return false;
    if (node.type === 'pageBlock' && node.attrs?.pageId === targetPageId) return true;
    const content = Array.isArray(node.content) ? node.content : [];
    for (const child of content) {
      if (this._docContainsPageBlock(child, targetPageId)) return true;
    }
    return false;
  }

  /**
   * Walk a doc tree and update every `pageBlock` whose `pageId` matches
   * `targetPageId` to carry the supplied title/icon attrs.
   * Returns a new tree if anything changed, otherwise the original.
   */
  private _retitleLinkedBlocks(
    node: any,
    targetPageId: string,
    next: { title: string; icon: string | null },
  ): { node: any; changed: boolean } {
    if (!node || typeof node !== 'object') return { node, changed: false };

    if (node.type === 'pageBlock' && node.attrs?.pageId === targetPageId) {
      const currentTitle = node.attrs.title ?? null;
      const currentIcon = node.attrs.icon ?? null;
      if (currentTitle === next.title && currentIcon === next.icon) {
        return { node, changed: false };
      }
      return {
        node: {
          ...node,
          attrs: {
            ...node.attrs,
            title: next.title,
            icon: next.icon,
          },
        },
        changed: true,
      };
    }

    const content = Array.isArray(node.content) ? node.content : null;
    if (!content) return { node, changed: false };

    let changed = false;
    const nextContent: any[] = [];
    for (const child of content) {
      const r = this._retitleLinkedBlocks(child, targetPageId, next);
      if (r.changed) changed = true;
      nextContent.push(r.node);
    }
    if (!changed) return { node, changed: false };
    return { node: { ...node, content: nextContent }, changed: true };
  }

  /**
   * Reconcile every stored page's content so that pageBlocks linking to
   * `targetPageId` carry the latest title/icon.  Walks all rows (incl.
   * archived) so closed parents don't drift.
   */
  private async _updateLinkedBlocksForPageId(
    targetPageId: string,
    next: { title: string; icon: string | null },
  ): Promise<void> {
    // Only pages whose content mentions the id can hold its card (a title
    // change used to parse every page in the workspace).
    const result = await this._db.all(
      'SELECT id FROM pages WHERE id != ? AND instr(content, ?) > 0',
      [targetPageId, targetPageId],
    );
    if (result.error) throw new Error(result.error.message);

    for (const row of result.rows ?? []) {
      const pageId = row.id;
      if (typeof pageId !== 'string') continue;
      // Through the one door: the parent's pending editor save is written
      // first and the card is retitled inside the parent's write queue, so
      // neither overwrites the other.  Unreadable parents are left alone.
      let changed = false;
      const res = await this.rewritePageContent(pageId, (doc) => {
        const retitled = this._retitleLinkedBlocks(doc, targetPageId, next);
        changed = retitled.changed;
        return retitled.changed ? retitled.node : doc;
      }, { source: 'user' });
      // Open editors of the parent reload the card text.
      if (res.ok && changed) this._onRequestContentReload.fire(pageId);
    }
  }

  /**
   * Idempotently append a `pageBlock` card for `child` to `parent`'s stored
   * content if one is not already present anywhere in the tree.
   */
  private async _ensureLinkedBlockOnParent(parent: IPage, child: IPage): Promise<void> {
    // Where the card was before the page went to the Trash, if known.
    const anchorRow = await this._db.get('SELECT trashed_card_anchor FROM pages WHERE id = ?', [child.id]);
    let anchor: { container: string | null; after: string | null } | null = null;
    try { anchor = anchorRow.row?.trashed_card_anchor ? JSON.parse(anchorRow.row.trashed_card_anchor as string) : null; } catch { anchor = null; }
    const card = { type: 'pageBlock', attrs: { pageId: child.id, title: child.title, icon: child.icon } };
    let added = false;
    const res = await this.rewritePageContent(parent.id, (doc) => {
      if (this._docContainsPageBlock(doc, child.id)) return doc;
      added = true;
      return this._insertCardAt(doc, card, anchor);
    }, { source: 'user' });
    if (!res.ok) throw new Error(res.reason);
    if (anchorRow.row?.trashed_card_anchor) await this._db.run('UPDATE pages SET trashed_card_anchor = NULL WHERE id = ?', [child.id]);
    if (added) this._onRequestContentReload.fire(parent.id);
  }

  private _pruneLinkedBlocks(node: any, targetPageId: string): { node: any; changed: boolean } {
    if (!node || typeof node !== 'object') {
      return { node, changed: false };
    }

    const attrs = (node.attrs && typeof node.attrs === 'object') ? node.attrs as Record<string, unknown> : undefined;
    const nodeType = typeof node.type === 'string' ? node.type : '';
    const isTargetPageBlock = nodeType === 'pageBlock' && attrs?.pageId === targetPageId;
    const isTargetDatabaseInline = nodeType === 'databaseInline' && attrs?.databaseId === targetPageId;
    const isTargetDatabaseFullPage = nodeType === 'databaseFullPage' && attrs?.databaseId === targetPageId;

    if (isTargetPageBlock || isTargetDatabaseInline || isTargetDatabaseFullPage) {
      return { node: null, changed: true };
    }

    const content = Array.isArray((node as any).content) ? (node as any).content : null;
    if (!content) {
      return { node, changed: false };
    }

    const nextContent: any[] = [];
    let changed = false;
    for (const child of content) {
      const pruned = this._pruneLinkedBlocks(child, targetPageId);
      if (pruned.changed) changed = true;
      if (pruned.node != null) {
        nextContent.push(pruned.node);
      }
    }

    if (!changed) {
      return { node, changed: false };
    }

    return {
      node: {
        ...node,
        content: nextContent,
      },
      changed: true,
    };
  }

  private async _removeLinkedBlocksForPageId(targetPageId: string): Promise<void> {
    // Every page that mentions it, archived ones too (a stale card in an
    // archived parent would surface as a broken card on restore).  Through
    // the one door: a pending editor save on that page is written first and
    // the card is removed inside its write queue.  Unreadable pages are kept.
    const result = await this._db.all(
      'SELECT id FROM pages WHERE id != ? AND instr(content, ?) > 0',
      [targetPageId, targetPageId],
    );
    if (result.error) throw new Error(result.error.message);
    for (const row of result.rows ?? []) {
      const pageId = row.id;
      if (typeof pageId !== 'string') continue;
      let changed = false;
      const res = await this.rewritePageContent(pageId, (doc) => {
        const pruned = this._pruneLinkedBlocks(doc, targetPageId);
        changed = pruned.changed;
        return pruned.changed ? pruned.node : doc;
      }, { source: 'user' });
      if (res.ok && changed) this._onRequestContentReload.fire(pageId);
    }
  }

  private async _getPageSubtreeIds(rootPageId: string): Promise<string[]> {
    const idsResult = await this._db.all(
      `WITH RECURSIVE subtree(id) AS (
         SELECT id FROM pages WHERE id = ?
         UNION ALL
         SELECT p.id FROM pages p JOIN subtree s ON p.parent_id = s.id
       )
       SELECT id FROM subtree`,
      [rootPageId],
    );
    if (idsResult.error) throw new Error(idsResult.error.message);

    return (idsResult.rows ?? [])
      .map(row => row.id)
      .filter((id): id is string => typeof id === 'string');
  }

  private async _archivePageSubtree(rootPageId: string): Promise<string[]> {
    const ids = await this._getPageSubtreeIds(rootPageId);

    if (ids.length === 0) return [];

    const archiveResult = await this._db.run(
      `WITH RECURSIVE subtree(id) AS (
         SELECT id FROM pages WHERE id = ?
         UNION ALL
         SELECT p.id FROM pages p JOIN subtree s ON p.parent_id = s.id
       )
       UPDATE pages
       SET is_archived = 1,
           updated_at = datetime('now')
       WHERE id IN (SELECT id FROM subtree)`,
      [rootPageId],
    );
    if (archiveResult.error) throw new Error(archiveResult.error.message);

    for (const id of ids) {
      this._cancelPendingSave(id);
      this._cancelRetry(id);
      this._knownRevisions.delete(id);
      // archived: Trash, not delete — the page and its data come back on restore.
      this._onDidChangePage.fire({ kind: PageChangeKind.Deleted, pageId: id, archived: true });
    }

    return ids;
  }



  // ══════════════════════════════════════════════════════════════════════════
  // Version history
  // ══════════════════════════════════════════════════════════════════════════

  /** Read a positive-number setting with a fallback (registry may be unwired). */
  private _readSettingNumber(key: string, fallback: number): number {
    try {
      const reg = getGlobalSettingsRegistry();
      if (reg?.getSchema(key)) {
        const v = reg.getValue<number>(key);
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
      }
    } catch { /* registry not ready — use the fallback */ }
    return fallback;
  }

  private _maxRevisionsPerPage(): number {
    return Math.floor(this._readSettingNumber(VERSION_HISTORY_MAX_KEY, DEFAULT_VERSION_HISTORY_MAX));
  }

  /** Capture the dirty set as version-history checkpoints. Runs on the interval. */
  private async _checkpointDirtyPages(): Promise<void> {
    if (this._dirtyPages.size === 0) return;
    // Bail quietly if the DB bridge is gone (e.g. teardown) so we don't log on
    // a fire-and-forget flush after the renderer has torn down.
    if (!(window as { parallxElectron?: { database?: unknown } }).parallxElectron?.database) {
      this._dirtyPages.clear();
      return;
    }
    const entries = [...this._dirtyPages.entries()];
    this._dirtyPages.clear();
    const maxPerPage = this._maxRevisionsPerPage();
    for (const [pageId, source] of entries) {
      try {
        await this._captureRevision(pageId, source, maxPerPage);
      } catch (err) {
        console.warn('[CanvasDataService] version checkpoint failed for', pageId, err);
      }
    }
  }

  /** Flush pending checkpoints immediately (e.g. on dispose / app close). */
  async flushCheckpoints(): Promise<void> {
    await this._checkpointDirtyPages();
  }

  /**
   * Commit a page's final state when its editor closes: flush any pending
   * save, persist the editor's last content as the latest version (blank-
   * guarded, so a stale/never-loaded doc can't blank a populated page), then
   * snapshot it into version history. This is the single "what you closed with
   * is the truth" guarantee — restored and AI-authored content both survive a
   * close instead of relying on the interval checkpoint firing first.
   */
  async commitPageClose(pageId: string, editorContent?: string, shown?: string): Promise<void> {
    // 1. Land any debounced keystrokes still in flight (its own guards apply).
    await this.flushPendingSaveNow(pageId);

    // 2. Persist the editor's final doc as the latest version — unless it would
    //    blank a populated page (never-loaded / stale pane) or it already IS the
    //    committed content. A revision conflict means a newer external write has
    //    won; keep that, don't clobber it.
    if (editorContent !== undefined) {
      const normalized = normalizeCanvasContentForStorage(editorContent);
      if (
        this._knownStoredContent.get(pageId) !== normalized.storedContent &&
        !this._autoSaveWouldBlankPopulated(pageId, normalized.storedContent, shown)
      ) {
        try {
          const was = shown ?? this._knownStoredContent.get(pageId);
          const page = await this.updatePage(pageId, {
            content: normalized.storedContent,
            contentSchemaVersion: normalized.schemaVersion,
            expectedRevision: this._knownRevisions.get(pageId),
          });
          this._knownRevisions.set(pageId, page.revision);
          this._reportUserEdit(pageId, page, was);
        } catch (err) {
          console.warn(`[CanvasDataService] commitPageClose persist skipped for "${pageId}":`, err);
        }
      }
    }

    // 3. Snapshot the final persisted state into version history (deduped).
    const source = this._dirtyPages.get(pageId) ?? 'user';
    this._dirtyPages.delete(pageId);
    try {
      await this._captureRevision(pageId, source, this._maxRevisionsPerPage());
    } catch (err) {
      // Leave it dirty so the interval checkpoint retries if close-time capture
      // fails.
      this._dirtyPages.set(pageId, source);
      console.warn(`[CanvasDataService] commitPageClose checkpoint failed for "${pageId}":`, err);
    }
  }

  /** Snapshot a page's CURRENT content into version history now, with no UI
   *  side effects. Called BEFORE a destructive AI edit (e.g. canvas_edit_page
   *  `replace`) so the pre-edit content is always a recoverable revision — the
   *  post-edit checkpoint alone would leave nothing to revert to. Deduped +
   *  pruned like any checkpoint. */
  async checkpointPageNow(pageId: string, source: RevisionSource = 'ai'): Promise<void> {
    try {
      await this._captureRevision(pageId, source, this._maxRevisionsPerPage());
    } catch (err) {
      console.warn('[CanvasDataService] checkpointPageNow failed for', pageId, err);
    }
  }

  /** Insert a checkpoint of the page's CURRENT content, deduped + pruned. */
  private async _captureRevision(pageId: string, source: RevisionSource, maxPerPage: number): Promise<void> {
    const page = await this.getPage(pageId);
    if (!page) return;
    // Dedupe: skip when the newest revision already holds this exact content.
    const last = await this._db.get(
      'SELECT content FROM page_revisions WHERE page_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
      [pageId],
    );
    if (!last.error && last.row && (last.row.content as string) === page.content) return;

    const res = await this._db.run(
      `INSERT INTO page_revisions (id, page_id, content, content_schema_version, title, source)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), pageId, page.content, page.contentSchemaVersion, page.title, source],
    );
    if (res.error) throw new Error(res.error.message);
    await this._pruneRevisions(pageId, maxPerPage);
  }

  /** Keep only the newest `maxPerPage` revisions for a page. */
  private async _pruneRevisions(pageId: string, maxPerPage: number): Promise<void> {
    await this._db.run(
      `DELETE FROM page_revisions
        WHERE page_id = ?
          AND id NOT IN (
            SELECT id FROM page_revisions WHERE page_id = ?
            ORDER BY created_at DESC, rowid DESC LIMIT ?
          )`,
      [pageId, pageId, Math.max(1, maxPerPage)],
    );
  }

  async listPageRevisions(pageId: string): Promise<IPageRevision[]> {
    const res = await this._db.all(
      'SELECT id, page_id, title, source, created_at FROM page_revisions WHERE page_id = ? ORDER BY created_at DESC, rowid DESC',
      [pageId],
    );
    if (res.error) {
      console.error('[CanvasDataService] listPageRevisions failed:', res.error.message);
      return [];
    }
    return (res.rows ?? []).map((r) => ({
      id: r.id as string,
      pageId: r.page_id as string,
      title: (r.title as string) ?? null,
      source: ((r.source as string) ?? 'user') as RevisionSource,
      createdAt: r.created_at as string,
    }));
  }

  async getPageRevision(revisionId: string): Promise<IPageRevisionContent | null> {
    const res = await this._db.get(
      'SELECT id, page_id, content, content_schema_version, title, source, created_at FROM page_revisions WHERE id = ?',
      [revisionId],
    );
    if (res.error || !res.row) return null;
    const r = res.row;
    return {
      id: r.id as string,
      pageId: r.page_id as string,
      content: r.content as string,
      contentSchemaVersion: (r.content_schema_version as number) ?? CURRENT_CANVAS_CONTENT_SCHEMA_VERSION,
      title: (r.title as string) ?? null,
      source: ((r.source as string) ?? 'user') as RevisionSource,
      createdAt: r.created_at as string,
    };
  }

  async restorePageRevision(pageId: string, revisionId: string): Promise<void> {
    const rev = await this.getPageRevision(revisionId);
    if (!rev || rev.pageId !== pageId) {
      throw new Error(`[CanvasDataService] Revision "${revisionId}" not found for page "${pageId}"`);
    }
    // The user's pending typing is part of the state the restore replaces:
    // save it first, then snapshot that state so the restore is undoable.
    await this.flushPendingSaveNow(pageId);
    await this._captureRevision(pageId, 'restore', this._maxRevisionsPerPage());
    await this._enqueuePageWrite(pageId, async () => {
      const current = await this.getPage(pageId);
      let content = rev.content;
      const restored = decodeCanvasContent(rev.content);
      if (!restored.unreadable) {
        // Sub-page cards follow the page's children as they are NOW: a card
        // for a page that has since moved or gone is dropped (it would pull
        // that page back here), and a card the page has now for a child the
        // old version did not list is kept, at the end.
        let doc: any = restored.doc;
        for (const orphanId of await this._findOrphanPageBlocks(doc, pageId)) {
          const pruned = this._pruneLinkedBlocks(doc, orphanId);
          if (pruned.changed) doc = pruned.node;
        }
        const listed = new Set<string>();
        this._collectPageBlockIds(doc, listed);
        const now = current ? decodeCanvasContent(current.content) : null;
        const kept = now && !now.unreadable
          ? this._cardNodes(now.doc).filter((c) => !listed.has(c.attrs.pageId as string))
          : [];
        if (kept.length > 0) doc = { ...doc, content: [...(doc.content ?? []), ...kept] };
        content = encodeCanvasContentFromDoc(doc).storedContent;
      }
      // The version's title comes back with its content (and retitles the
      // page's cards in its parents).
      await this._updatePageNow(pageId, {
        content,
        contentSchemaVersion: rev.contentSchemaVersion,
        ...(rev.title && rev.title !== current?.title ? { title: rev.title } : {}),
        editSource: 'restore',
        replaceUnreadable: true,
      });
    });
    // Reload any open editor so the restored content animates in.
    this.fireContentReload(pageId);
  }

  /** Every sub-page card in a doc, in document order. */
  private _cardNodes(node: any, out: any[] = []): any[] {
    if (!node || typeof node !== 'object') return out;
    if (node.type === 'pageBlock' && typeof node.attrs?.pageId === 'string') out.push(node);
    if (Array.isArray(node.content)) for (const c of node.content) this._cardNodes(c, out);
    return out;
  }

  override dispose(): void {
    // Version history: stop the interval and flush any pending checkpoints.
    if (this._checkpointTimer) {
      clearInterval(this._checkpointTimer);
      this._checkpointTimer = null;
    }
    void this.flushCheckpoints().catch(() => { /* best-effort on teardown */ });

    // Cancel all pending debounce timers
    for (const { timer } of this._pendingSaves.values()) {
      clearTimeout(timer);
    }
    this._pendingSaves.clear();

    // Cancel all pending retry timers
    for (const { timer } of this._retryQueue.values()) {
      clearTimeout(timer);
    }
    this._retryQueue.clear();

    super.dispose();
  }
}
