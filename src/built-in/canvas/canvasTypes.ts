// canvasTypes.ts — data model types for the Canvas note-taking tool
//
// Defines the page model, tree node shape, change event types, and the
// ICanvasDataService interface consumed by all canvas components.
// All database rows map to IPage. Tree assembly produces IPageTreeNode.

import type { PageEditChange } from './pageEditChange.js';
import type { Event } from '../../platform/events.js';
import { createServiceIdentifier } from '../../platform/types.js';

// Service identifier for the FULL canvas data service, so other tools (e.g. the
// dashboard's notes widget hosting a canvas page) can resolve it via
// `api.services.get(ICanvasDataService)`. Value+type merge with the interface
// below — same pattern as ILifecycleService et al.
export const ICanvasDataService = createServiceIdentifier<ICanvasDataService>('ICanvasDataService');

// ─── Page Model ──────────────────────────────────────────────────────────────

/**
 * A single Canvas page as stored in the database.
 */
export interface IPage {
  /** Unique page identifier (UUID). */
  readonly id: string;
  /** Parent page ID, or null for root-level pages. */
  readonly parentId: string | null;
  /** Page title. */
  readonly title: string;
  /** Emoji icon, or null for default icon. */
  readonly icon: string | null;
  /** Page content as stringified Tiptap JSON. */
  readonly content: string;
  /** Stored content schema version for migration/recovery logic. */
  readonly contentSchemaVersion: number;
  /** Monotonic page revision used for optimistic concurrency control. */
  readonly revision: number;
  /** Sort position among siblings (REAL for O(1) insertion). */
  readonly sortOrder: number;
  /** Whether the page is archived (soft-deleted). */
  readonly isArchived: boolean;
  /** Cover image — base64 data URL or CSS gradient string, or null. */
  readonly coverUrl: string | null;
  /** Cover vertical crop offset (0.0 = top, 1.0 = bottom). */
  readonly coverYOffset: number;
  /** Font family id from the canvas font registry (built-in id or 'custom:<uuid>'). */
  readonly fontFamily: string;
  /** Whether the page is displayed in full-width mode. */
  readonly fullWidth: boolean;
  /** Whether small text mode is enabled. */
  readonly smallText: boolean;
  /** Whether the page is locked (read-only). */
  readonly isLocked: boolean;
  /** Whether the page is pinned to the Favorites section. */
  readonly isFavorited: boolean;
  /** ISO-8601 creation timestamp. */
  readonly createdAt: string;
  /** ISO-8601 last-modified timestamp. */
  readonly updatedAt: string;
}

/**
 * A page without its body. Lists, trees and pickers show titles and places,
 * never content, so they read this and the query behind it never loads the
 * body. Anything that needs the body reads `IPage` through `getPage`.
 */
export type IPageSummary = Omit<IPage, 'content'>;

// ─── Tree Node ───────────────────────────────────────────────────────────────

/**
 * A page with its children assembled into a tree structure.
 */
export interface IPageTreeNode extends IPage {
  /** Child pages, ordered by sortOrder. */
  readonly children: IPageTreeNode[];
}

/** The page tree with no bodies: what the sidebar, Quick Open and pickers walk. */
export interface IPageSummaryTreeNode extends IPageSummary {
  readonly children: IPageSummaryTreeNode[];
}

// ─── Change Events ───────────────────────────────────────────────────────────

/**
 * Kinds of page mutations that fire change events.
 */
export const enum PageChangeKind {
  Created = 'Created',
  Updated = 'Updated',
  Deleted = 'Deleted',
  Moved = 'Moved',
  Reordered = 'Reordered',
}

/**
 * Event payload fired when a page is created, updated, deleted, moved, or reordered.
 */
export interface PageChangeEvent {
  /** What kind of change occurred. */
  readonly kind: PageChangeKind;
  /** The page that was affected. */
  readonly pageId: string;
  /** The page data after the change (undefined for Deleted). */
  readonly page?: IPage;
  /** The mutable fields that changed for Updated events when known. */
  readonly changedFields?: readonly PageMutationField[];
  /**
   * Deleted events only: true when the page went to Trash (it can be
   * restored), absent for a permanent delete.  Listeners that destroy data
   * tied to the page (database rows, columns, views) must act only on a
   * permanent delete.
   */
  readonly archived?: boolean;
}

// ─── Page Update Data ────────────────────────────────────────────────────────

/**
 * Mutable fields accepted by `ICanvasDataService.updatePage()`.
 * Extracted so consumers can reference the type without importing the
 * concrete `CanvasDataService` class.
 */
export type PageUpdateData = Partial<Pick<IPage,
  'title' | 'icon' | 'content' | 'coverUrl' | 'coverYOffset' |
  'fontFamily' | 'fullWidth' | 'smallText' | 'isLocked' | 'isFavorited' |
  'contentSchemaVersion'
>> & {
  expectedRevision?: number;
  /** Tags the version-history checkpoint produced by this write. Not persisted
   *  to the page row. Defaults to 'user'. */
  editSource?: RevisionSource;
  /** Write content over a page whose stored content cannot be read. Only a
   *  deliberate user action (restore a version, start over) sets this; every
   *  other content write to such a page is refused so its text survives. */
  replaceUnreadable?: boolean;
};

// ─── Version history ─────────────────────────────────────────────────────────

export type RevisionSource = 'user' | 'ai' | 'restore';

/** A page version-history entry (metadata only — content fetched on demand). */
export interface IPageRevision {
  readonly id: string;
  readonly pageId: string;
  readonly title: string | null;
  readonly source: RevisionSource;
  readonly createdAt: string;
}

/** A version-history entry with its stored content (for preview / restore). */
export interface IPageRevisionContent extends IPageRevision {
  readonly content: string;
  readonly contentSchemaVersion: number;
}

export type PageUpdateField = Exclude<keyof PageUpdateData, 'expectedRevision' | 'replaceUnreadable'>;

/**
 * Fields that can change on a page during its lifetime.  Wider than
 * `PageUpdateField` because lifecycle transitions like archive/restore
 * mutate columns that aren't accepted by `updatePage()`.
 */
export type PageMutationField = PageUpdateField | 'isArchived';

const SIDEBAR_RELEVANT_PAGE_FIELDS: ReadonlySet<PageMutationField> = new Set<PageMutationField>([
  'title',
  'icon',
  'isFavorited',
  'isArchived',
]);

export function doesPageChangeAffectSidebar(event: PageChangeEvent): boolean {
  if (event.kind !== PageChangeKind.Updated) {
    return true;
  }

  if (!event.changedFields || event.changedFields.length === 0) {
    return true;
  }

  return event.changedFields.some((field) => SIDEBAR_RELEVANT_PAGE_FIELDS.has(field));
}

// ─── Page Save Event ────────────────────────────────────────────────────────
//
// Payload for `onDidSavePage`. M78 Phase 8 — carries the saved page so
// listeners don't have to issue a redundant `getPage` IPC just to know
// what was saved.

export interface PageSaveEvent {
  readonly pageId: string;
  readonly page: IPage;
}

/** A change to a page's content a person would call an edit, whose it is, and how much (pageEditChange.ts). */
export interface PageEditEvent {
  readonly pageId: string;
  readonly page: IPage;
  readonly by: 'user' | 'ai';
  readonly change: PageEditChange;
}

// ─── Save State Events ──────────────────────────────────────────────────────
//
// Lifecycle states fired by the auto-save pipeline. M77 Phase 11.1 — moved
// here from canvasDataService.ts so the page chrome can subscribe through
// the interface instead of importing the concrete class.

export const enum SaveStateKind {
  Pending = 'Pending',
  Flushing = 'Flushing',
  Saved = 'Saved',
  Failed = 'Failed',
  Retrying = 'Retrying',
}

export interface SaveStateEvent {
  readonly pageId: string;
  readonly kind: SaveStateKind;
  readonly source: 'debounce' | 'flush' | 'repair';
  readonly error?: string;
}

// ─── Cross-Page Move Params ─────────────────────────────────────────────────

/**
 * Parameters for an atomic cross-page block move.
 */
export interface CrossPageMoveParams {
  readonly sourcePageId: string;
  readonly targetPageId: string;
  readonly sourceDoc: any;
  readonly appendedNodes: any[];
  readonly expectedSourceRevision?: number;
  readonly expectedTargetRevision?: number;
}

// ─── ICanvasDataService ─────────────────────────────────────────────────────

/**
 * Public interface for the Canvas page data service.
 *
 * All canvas components depend on this interface — only the composition
 * root (`main.ts`) imports the concrete `CanvasDataService` class.
 * This mirrors VS Code's service interface pattern (e.g. `IEditorService`).
 */
export interface ICanvasDataService {

  // ── Events ──

  /** Fires when a page is created, updated, deleted, moved, or reordered. */
  readonly onDidChangePage: Event<PageChangeEvent>;

  /** Fires after an auto-save flush completes for a specific page.
   *  the event payload now carries the saved IPage so
   *  listeners that need it (indexing scheduler, etc.) don't have to
   *  re-fetch via getPage, saving one IPC round-trip per save.
   *  Legacy listeners can still ignore the second argument; the event
   *  emitter passes only the first positional value to handlers. */
  readonly onDidSavePage: Event<PageSaveEvent>;

  /** A real edit, the user's or the AI's: never a save the app made for itself. */
  readonly onDidEditPage: Event<PageEditEvent>;

  /** Fires every time the save pipeline transitions state for a page
   *  (Pending → Flushing → Saved, or Retrying / Failed). M77 Phase 11.1 —
   *  added so the page chrome can render a save indicator. */
  readonly onDidChangeSaveState: Event<SaveStateEvent>;

  /** Fires when an external consumer (e.g. sidebar) changed a page's content and open editors should reload. */
  readonly onRequestContentReload: Event<string>;

  /** Signal that a page's stored content was changed externally and open editors should reload. */
  fireContentReload(pageId: string): void;

  /**
   * Notify the service that a page was mutated via raw SQL by an external
   * writer (e.g. AI chat tools) that bypassed `createPage` / `updatePage`.
   * Re-reads the page (when applicable) and fires `onDidChangePage` so the
   * sidebar and other listeners refresh promptly.
   */
  notifyExternalPageMutation(pageId: string, kind: 'created' | 'updated' | 'deleted'): Promise<void>;

  /**
   * Snapshot a page's CURRENT content into version history immediately, with no
   * UI side effects. Used to capture a revert point BEFORE a destructive AI edit
   * (e.g. `canvas_edit_page` replace) so the pre-edit content is always
   * recoverable. Deduped + pruned like any checkpoint.
   */
  checkpointPageNow(pageId: string, source?: RevisionSource): Promise<void>;

  // ── Page CRUD ──

  createPage(parentId?: string | null, title?: string): Promise<IPage>;
  getPage(pageId: string): Promise<IPage | null>;
  getRootPages(): Promise<IPage[]>;
  getChildren(parentId: string): Promise<IPage[]>;
  getPageTree(): Promise<IPageTreeNode[]>;
  /** The same tree as `getPageTree`, without page bodies: cheap enough to call per keystroke. */
  getPageSummaryTree(): Promise<IPageSummaryTreeNode[]>;
  updatePage(pageId: string, updates: PageUpdateData): Promise<IPage>;
  deletePage(pageId: string): Promise<void>;

  // ── Version history ──

  /** Newest-first list of a page's version-history checkpoints (metadata only). */
  listPageRevisions(pageId: string): Promise<IPageRevision[]>;
  /** Fetch one revision including its stored content. */
  getPageRevision(revisionId: string): Promise<IPageRevisionContent | null>;
  /** Restore a page to a prior revision. Snapshots the current state first
   *  (so the restore is itself undoable) and reloads any open editor. */
  restorePageRevision(pageId: string, revisionId: string): Promise<void>;

  // ── Content operations ──

  appendBlocksToPage(targetPageId: string, appendedNodes: any[]): Promise<IPage>;
  moveBlocksBetweenPagesAtomic(params: CrossPageMoveParams): Promise<{ sourcePage: IPage; targetPage: IPage }>;
  decodePageContentForEditor(page: IPage): Promise<{ doc: any; recovered: boolean; unreadable?: boolean }>;

  /**
   * Encode a raw TipTap doc JSON via the content schema and immediately
   * persist it for the given page, cancelling any pending debounced save.
   *
   * This is the single entry point for "encode‑and‑save" — consumers
   * never import contentSchema directly.
   */
  flushContentSave(pageId: string, docJson: any): Promise<void>;

  // ── Embedded pageBlock graph (visual layer keyed off parentId) ──

  /**
   * Idempotently append a pageBlock card for `childPageId` to `parentPageId`'s
   * stored content. No-op if a card for that child already exists anywhere
   * in the parent's document tree.
   */
  ensurePageBlockOnParent(parentPageId: string, childPageId: string): Promise<void>;

  /**
   * Recursively remove every pageBlock referencing `childPageId` from
   * `parentPageId`'s stored content. Walks columns, callouts, details, etc.
   */
  removePageBlockFromParent(parentPageId: string, childPageId: string): Promise<void>;

  /**
   * atomic page-hierarchy operations. Bundle the page row
   * update and the affected parents' content updates in one transaction
   * so partial failures can't leave embedded pageBlock cards out of
   * sync with the DB hierarchy.
   */
  movePageWithBlocks(opts: {
    pageId: string;
    newParentId: string | null;
    afterSiblingId?: string;
  }): Promise<void>;

  createChildPageWithBlock(opts: {
    parentId: string | null;
    title?: string;
  }): Promise<IPage>;

  /**
   * Repair drift between DB parent_id and embedded pageBlock nodes.
   * Removes pageBlock entries whose referenced child no longer has this
   * page as parent. Returns the count of orphans removed. Does NOT fire
   * `onRequestContentReload` — callers that need that should fire it
   * themselves via `fireContentReload`.
   */
  reconcileParentBlockState(parentPageId: string): Promise<number>;

  // ── Tree / hierarchy ──

  movePage(pageId: string, newParentId: string | null, afterSiblingId?: string): Promise<void>;
  reorderPages(parentId: string | null, orderedIds: string[]): Promise<void>;
  getAncestors(pageId: string): Promise<IPage[]>;
  /** Live pages whose body links to `pageId` (a `parallx-page:` link), by title. */
  getBacklinks?(pageId: string): Promise<IPage[]>;
  /** Synced blocks: make the shared content page (see migration 018). */
  createSyncedContent?(doc?: unknown): Promise<string>;
  isSyncedContent?(pageId: string): Promise<boolean>;
  countSyncedCopies?(syncId: string): Promise<number>;

  // ── Auto-save ──

  scheduleContentSave(pageId: string, content: string, shown?: string): void;
  flushPendingSaves(): Promise<void>;
  hasPendingSave(pageId: string): boolean;
  /**
   * Commit a page's final state when its editor closes: flush any pending
   * save, persist the editor's last content as the latest version (blank-
   * guarded), then snapshot it into version history. `editorContent` is the
   * pane's final serialized doc; omit it to only flush + checkpoint the DB.
   */
  commitPageClose(pageId: string, editorContent?: string, shown?: string): Promise<void>;
  /**
   * Cancel any pending debounced auto-save for a page. Used by callers
   * that are about to mutate that page's content through a non-debounced
   * path (atomic helpers, externally-orchestrated transactions) so a
   * stale debounced save can't clobber the fresh write.
   */
  cancelPendingSave(pageId: string): void;
  readonly pendingSaveCount: number;

  // ── Favorites / Archive ──

  toggleFavorite(pageId: string): Promise<IPage>;
  getFavoritedPages(): Promise<IPageSummary[]>;
  /**
   * Most-recently-updated non-archived pages, ordered newest first.
   * Bounded by `limit` (defaults to 5). M77 Phase 11.3 — surfaces a
   * "Recents" section in the sidebar.
   */
  getRecentPages(limit?: number): Promise<IPageSummary[]>;
  archivePage(pageId: string): Promise<void>;
  restorePage(pageId: string): Promise<IPage>;
  permanentlyDeletePage(pageId: string): Promise<void>;
  /** Permanently delete every page in the Trash, read when it runs. */
  emptyTrash(): Promise<void>;
  getArchivedPages(): Promise<IPageSummary[]>;

  // ── Duplication ──

  duplicatePage(pageId: string): Promise<IPage>;
}
