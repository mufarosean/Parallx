// editorInput.ts — abstract editor input
//
// Represents a document or resource that can be opened in an editor.
// EditorInput is the "model identity" of an editor — it carries metadata
// (name, description, type, dirty state) and can serialize itself for
// persistence. Concrete inputs extend this class for specific resource
// types (files, diffs, etc.).

import { Disposable, IDisposable } from '../platform/lifecycle.js';
import { Emitter, Event } from '../platform/events.js';
import type { SerializedEditorEntry } from './editorTypes.js';

// ─── IEditorInput ────────────────────────────────────────────────────────────

/** Where the reader is in an editor with pages: `page` of `pages`, both whole and from 1. */
export interface IEditorPosition {
  readonly page: number;
  readonly pages: number;
}

/** A position as it is kept: whole numbers, the page held to the pages; undefined for anything that is not one. */
export function editorPositionOf(p: { page?: unknown; pages?: unknown } | undefined | null): IEditorPosition | undefined {
  if (!p || typeof p !== 'object') return undefined;
  const pages = Math.floor(Number(p.pages));
  const page = Math.floor(Number(p.page));
  if (!Number.isFinite(pages) || !Number.isFinite(page) || pages < 1 || page < 1) return undefined;
  return Object.freeze({ page: Math.min(page, pages), pages });
}

/**
 * Public contract for editor inputs.
 */
export interface IEditorInput extends IDisposable {
  /** Globally unique identifier for this input instance. */
  readonly id: string;

  /** Type identifier for editor resolution (e.g. 'text', 'diff', 'welcome'). */
  readonly typeId: string;

  /** Optional resource URI (set by file-backed inputs like FileEditorInput). */
  readonly uri?: import('../platform/uri.js').URI;

  /** Display name shown in the editor tab. */
  readonly name: string;

  /** Optional description (e.g. file path) shown in tooltip. */
  readonly description: string;

  /**
   * Optional pre-rendered SVG/HTML markup for the editor's icon. Surfaces
   * (e.g. the Open Editors view) use this when present to display a
   * resource-specific icon instead of falling back to extension-derived
   * defaults. Set by inputs whose icon doesn't map to a filename extension
   * (canvas pages with user-chosen icons, databases, etc.).
   */
  readonly iconHtml?: string;

  /**
   * A live word about what is open, shown where open editors are listed
   * ("p. 214", "24 due"). Set by the editor itself; nothing by default.
   */
  readonly status?: string;

  /**
   * Where the reader is in what is open: the page in front and how many
   * there are. Set by an editor that has pages (the PDF viewer); any editor
   * may, none must.
   */
  readonly position?: IEditorPosition;

  /** Whether this input has unsaved changes. */
  readonly isDirty: boolean;
  /** The AI is writing into this editor right now (tab shows a dot). */
  readonly isAiWriting?: boolean;

  /** Fires when the dirty state changes. */
  readonly onDidChangeDirty: Event<boolean>;

  /** Fires when display properties (name, description) change. */
  readonly onDidChangeLabel: Event<void>;

  /** Fires when this input is about to be disposed. */
  readonly onWillDispose: Event<void>;

  /**
   * Whether two inputs represent the same resource.
   * Default: compare by id.
   */
  matches(other: IEditorInput): boolean;

  /**
   * Attempt to confirm close when dirty.
   * Return true to allow close, false to veto.
   */
  confirmClose(): Promise<boolean>;

  /**
   * Serialize this input for persistence.
   */
  serialize(): SerializedEditorEntry;
}

// ─── EditorInput (abstract base) ─────────────────────────────────────────────

let _nextInputId = 1;

/**
 * Abstract base class for editor inputs.
 *
 * Subclasses must implement `typeId`, `name`, `description`, and `serialize()`.
 * They may also override `confirmClose()` to add save prompts.
 */
export abstract class EditorInput extends Disposable implements IEditorInput {
  readonly id: string;

  // ── Dirty state ──

  private _isDirty = false;

  private readonly _onDidChangeDirty = this._register(new Emitter<boolean>());
  readonly onDidChangeDirty: Event<boolean> = this._onDidChangeDirty.event;

  private readonly _onDidChangeLabel = this._register(new Emitter<void>());
  readonly onDidChangeLabel: Event<void> = this._onDidChangeLabel.event;

  private readonly _onWillDispose = this._register(new Emitter<void>());
  readonly onWillDispose: Event<void> = this._onWillDispose.event;

  constructor(id?: string) {
    super();
    this.id = id ?? `editor-input-${_nextInputId++}`;
  }

  // ── Abstract ──

  abstract get typeId(): string;
  abstract get name(): string;
  abstract get description(): string;
  abstract serialize(): SerializedEditorEntry;

  // ── Dirty ──

  get isDirty(): boolean {
    return this._isDirty;
  }

  protected setDirty(dirty: boolean): void {
    if (this._isDirty === dirty) return;
    this._isDirty = dirty;
    this._onDidChangeDirty.fire(dirty);
  }

  // ── AI writing ──
  // True while the AI writes into this editor's content (a live canvas edit);
  // the tab shows a quiet breathing dot. Re-renders through the label event.

  private _isAiWriting = false;

  get isAiWriting(): boolean {
    return this._isAiWriting;
  }

  setAiWriting(on: boolean): void {
    if (this._isAiWriting === on) return;
    this._isAiWriting = on;
    this._onDidChangeLabel.fire();
  }

  // ── Status: the live word beside this editor where open editors are listed ──

  private _status: string | undefined;

  get status(): string | undefined {
    return this._status;
  }

  setStatus(status: string | undefined): void {
    const next = status?.trim() ? status.trim().slice(0, 24) : undefined;
    if (this._status === next) return;
    this._status = next;
    this._onDidChangeLabel.fire();
  }

  // ── Position: where the reader is, for an editor with pages ──

  private _position: IEditorPosition | undefined;

  get position(): IEditorPosition | undefined {
    return this._position;
  }

  /** Set or clear where the reader is; heard by whoever lists open editors. The same place again is no change. */
  setPosition(position: { page: number; pages: number } | undefined): void {
    const next = editorPositionOf(position);
    if (this._position?.page === next?.page && this._position?.pages === next?.pages) return;
    this._position = next;
    this._onDidChangeLabel.fire();
  }

  // ── Label change ──

  protected fireLabelChange(): void {
    this._onDidChangeLabel.fire();
  }

  // ── Identity ──

  matches(other: IEditorInput): boolean {
    return this.id === other.id;
  }

  // ── Close confirmation ──

  async confirmClose(): Promise<boolean> {
    // Default: always allow close (no dirty veto).
    // Concrete inputs override this to show save dialogs.
    return true;
  }

  // ── Dispose ──

  override dispose(): void {
    this._onWillDispose.fire();
    super.dispose();
  }
}

// ─── PlaceholderEditorInput ──────────────────────────────────────────────────

/**
 * Simple concrete editor input for development and testing.
 * Represents a named placeholder document.
 */
export class PlaceholderEditorInput extends EditorInput {
  readonly typeId = 'placeholder';

  constructor(
    private readonly _name: string,
    private readonly _description: string = '',
    id?: string,
  ) {
    super(id);
  }

  get name(): string { return this._name; }
  get description(): string { return this._description; }

  serialize(): SerializedEditorEntry {
    return {
      inputId: this.id,
      typeId: this.typeId,
      name: this._name,
      description: this._description,
      pinned: false,
      sticky: false,
    };
  }
}
