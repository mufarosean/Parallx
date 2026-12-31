// canvasBlocksBridge.ts — bridges `parallx.canvas.registerBlock` (and
// `registerCoverSource`) to shared in-process hubs of page contributions.
//
// A block that shows one tool's data (the planner's agenda, an Atelier
// album, Worksheets problems) belongs to that tool, not to the canvas: the
// tool registers it when it starts and it goes away when the tool is turned
// off, so a user who never enabled the tool never sees it. The canvas only
// knows the contract below and draws the frame (title, actions, Edit…).
//
// Stored pages keep such a block as one generic node (`toolBlock`, see
// canvas/extensions/toolBlockNode.ts) holding the block type and its
// settings, so turning a tool off never loses a block: it shows a note
// naming the tool, and comes back as it was when the tool is turned on.
//
// Same architecture as dashboardBridge: module-global hub (contributions
// survive activation order) + per-tool bridges cleaned up on deactivation.

import { type IDisposable, toDisposable } from '../../platform/lifecycle.js';
import type { CanvasDatabasesApi } from './canvasDatabasesBridge.js';
import { CanvasDatabaseViewsBridge, type CanvasDatabaseViewRegistration } from './canvasDatabaseViewsBridge.js';
import { CanvasRowSectionsBridge, type CanvasRowSectionRegistration } from './canvasRowSectionsBridge.js';
import { CanvasInlinesBridge, getContributedInline, getContributedInlines, type CanvasInlineRegistration } from './canvasInlinesBridge.js';

// ─── Contract ────────────────────────────────────────────────────────────────

export interface CanvasBlockOption { readonly value: string; readonly label: string }

/** One setting in the block's Edit… menu. */
export interface CanvasBlockField {
  readonly type: 'enum' | 'string' | 'number';
  readonly label: string;
  /** enum: fixed choices, or read when the menu opens (an album list). */
  readonly options?: readonly CanvasBlockOption[] | (() => Promise<readonly CanvasBlockOption[]>);
  readonly placeholder?: string;
}

export interface CanvasBlockAction {
  readonly label: string;
  /** A toggle: which way it is now (aria-pressed). Left out, an ordinary button. */
  readonly pressed?: boolean;
  /** Shown on the block beside its ••• (Done while a source is open), not only in the menu. */
  readonly prominent?: boolean;
  /** Given the button pressed: a menu opened from it is placed by it and named after it. */
  run(button: HTMLElement): void;
}

/** What the canvas hands a block when it draws it. */
export interface CanvasBlockContext {
  /** The block's settings as stored in the page. */
  readonly config: Readonly<Record<string, unknown>>;
  /** False on a locked or read-only page. */
  readonly editable: boolean;
  /** Store new settings (merged); the block is drawn again through update(). */
  setConfig(patch: Record<string, unknown>, options?: { undoable?: boolean }): void;
  /** The title in the block's bar. */
  setTitle(text: string): void;
  /** Buttons in the block's bar, shown on hover, before Edit…. */
  setActions(actions: readonly CanvasBlockAction[]): void;
  /** Replace the body with a quiet one-line message. */
  showNote(text: string): void;
}

export interface CanvasBlockHandle {
  /** The settings changed (Edit…, undo, another copy of the page), or the page was locked or unlocked (`editable`). */
  update?(config: Readonly<Record<string, unknown>>): void;
  dispose?(): void;
}

export interface CanvasBlockRegistration {
  /** `${toolId}.${name}`: namespaced under the contributing tool. */
  readonly typeId: string;
  /**
   * Type ids blocks of this kind were kept under before, another tool's
   * included: the ones on his pages go on as this block, with the settings
   * they have, unless a running tool registers that id itself.
   */
  readonly formerTypeIds?: readonly string[];
  /** Title Case name in the / menu ("Media Gallery"). */
  readonly label: string;
  /** One line under the name in the / menu. */
  readonly description: string;
  /** Other names the / menu finds the block by ("gallery", "photos"). */
  readonly aliases?: readonly string[];
  /** An icon registry id. */
  readonly icon: string;
  readonly defaultConfig: Readonly<Record<string, unknown>>;
  /**
   * He can size the block on each page: drag its bottom edge (or the arrow
   * keys on it) to a height that is kept, Fit Content to go back to as tall
   * as its content, Full Width for the page's whole width. The canvas keeps
   * both with the block and sizes the body; while a height is kept the block
   * has the class `canvas-toolblock--sized` and what the tool drew fills the body.
   */
  readonly sizable?: boolean;
  /**
   * The block can be a page of its own: while the tool runs the New menu
   * lists "<label> Page", which makes a page holding this one block,
   * filling the pane (Fill Page, which a sizable block has). Set `sizable` too.
   */
  readonly page?: boolean;
  /** The Edit… menu; no Edit… button when absent. */
  readonly settings?: { readonly title: string; readonly fields: Readonly<Record<string, CanvasBlockField>> };
  /** Draw the block into `body`. */
  render(body: HTMLElement, ctx: CanvasBlockContext): CanvasBlockHandle | void;
  /**
   * What a reader sees of the block, one line: search and the workspace index
   * find the page by it, and export and the AI's read of the page show it.
   */
  readable?(config: Readonly<Record<string, unknown>>): string;
  /**
   * Config keys that hold what the block keeps for itself (an app's saved
   * values): left out of the AI's read of the page, and put back as they were
   * when the AI rewrites the page from that read. Export keeps them.
   */
  readonly privateConfig?: readonly string[];
}

/** One picture a cover source offers. */
export interface CanvasCoverItem {
  readonly id: string;
  readonly title: string;
}

/**
 * Somewhere a page cover can come from besides the canvas's own gallery,
 * upload and link: a tab in the cover picker, there while its tool runs.
 */
export interface CanvasCoverSource {
  /** `${toolId}.${name}`: namespaced under the contributing tool. */
  readonly id: string;
  /** The tab's name ("Atelier"). */
  readonly label: string;
  /** Pictures matching the words typed (all of them for ''), best first; the picker shows the first 48. */
  search(query: string): Promise<readonly CanvasCoverItem[]>;
  /** A small image URL for the picker's tile. */
  thumbnail?(itemId: string): Promise<string | undefined>;
  /** The image URL the page keeps as its cover (a link, not a copy, where the source can serve one). */
  coverUrl(itemId: string): Promise<string | undefined>;
}

export interface ContributedCoverSource {
  readonly ownerToolId: string;
  readonly source: CanvasCoverSource;
}

export interface ContributedCanvasBlock {
  readonly ownerToolId: string;
  /** The tool's name as the user knows it ("Atelier"). */
  readonly ownerName: string;
  readonly registration: CanvasBlockRegistration;
}

// ─── Hub ─────────────────────────────────────────────────────────────────────

const _contributions = new Map<string, ContributedCanvasBlock>();
const _listeners = new Set<() => void>();

function _fireChange(): void {
  for (const l of [..._listeners]) { try { l(); } catch (err) { console.error('[api.canvas] listener failed:', err); } }
}

/** Every block contributed by a running tool. */
export function getContributedBlocks(): readonly ContributedCanvasBlock[] {
  return [..._contributions.values()];
}

export function getContributedBlock(typeId: string): ContributedCanvasBlock | undefined {
  return _contributions.get(typeId) ?? [..._contributions.values()].find((c) => c.registration.formerTypeIds?.includes(typeId));
}

/** What the / menu lists of a running tool: a block, or (`inline`) a piece that goes inside a line. */
export interface SlashContribution {
  readonly ownerName: string;
  readonly inline?: true;
  readonly registration: { readonly typeId: string; readonly label: string; readonly description: string; readonly icon: string; readonly aliases?: readonly string[]; readonly defaultConfig?: Readonly<Record<string, unknown>> };
}

/** Everything running tools bring to the / menu: their blocks, then their inline pieces. */
export function getSlashContributions(): readonly SlashContribution[] {
  return [...getContributedBlocks(), ...getContributedInlines().map((c) => ({ ...c, inline: true as const }))];
}

export function getSlashContribution(typeId: string): SlashContribution | undefined {
  const inline = getContributedInline(typeId);
  return getContributedBlock(typeId) ?? (inline ? { ...inline, inline: true as const } : undefined);
}

/** Fires when a tool adds or removes a block (it was turned on or off). */
export function onDidChangeContributedBlocks(listener: () => void): IDisposable {
  _listeners.add(listener);
  return toDisposable(() => { _listeners.delete(listener); });
}

const _coverSources = new Map<string, ContributedCoverSource>();

/** Every cover source a running tool contributed, in the order they came. */
export function getCoverSources(): readonly ContributedCoverSource[] {
  return [..._coverSources.values()];
}

function validateCoverSource(toolId: string, src: CanvasCoverSource): void {
  if (!src || typeof src !== 'object') throw new Error('[api.canvas] registerCoverSource needs a source object.');
  if (typeof src.id !== 'string' || !src.id.startsWith(`${toolId}.`) || src.id.length <= toolId.length + 1) {
    throw new Error(`[api.canvas] Cover source id "${String(src.id)}" must start with "${toolId}.".`);
  }
  if (typeof src.label !== 'string' || !src.label) throw new Error(`[api.canvas] Cover source "${src.id}" needs a label.`);
  if (typeof src.search !== 'function' || typeof src.coverUrl !== 'function') {
    throw new Error(`[api.canvas] Cover source "${src.id}" needs search and coverUrl functions.`);
  }
}

function validate(toolId: string, reg: CanvasBlockRegistration): void {
  if (!reg || typeof reg !== 'object') throw new Error('[api.canvas] registerBlock needs a registration object.');
  if (typeof reg.typeId !== 'string' || !reg.typeId.startsWith(`${toolId}.`) || reg.typeId.length <= toolId.length + 1) {
    throw new Error(`[api.canvas] Block typeId "${String(reg.typeId)}" must start with "${toolId}.".`);
  }
  for (const key of ['label', 'description', 'icon'] as const) {
    if (typeof reg[key] !== 'string' || !reg[key]) throw new Error(`[api.canvas] Block "${reg.typeId}" needs a ${key}.`);
  }
  if (typeof reg.render !== 'function') throw new Error(`[api.canvas] Block "${reg.typeId}" needs a render function.`);
  if (reg.aliases !== undefined && (!Array.isArray(reg.aliases) || reg.aliases.some((x) => typeof x !== 'string'))) {
    throw new Error(`[api.canvas] Block "${reg.typeId}" aliases must be a list of strings.`);
  }
  if (reg.formerTypeIds !== undefined && (!Array.isArray(reg.formerTypeIds) || reg.formerTypeIds.some((x) => typeof x !== 'string' || !x))) {
    throw new Error(`[api.canvas] Block "${reg.typeId}" formerTypeIds must be a list of type ids.`);
  }
  if (!reg.defaultConfig || typeof reg.defaultConfig !== 'object') throw new Error(`[api.canvas] Block "${reg.typeId}" needs a defaultConfig object.`);
}

// ─── The blocks already on pages ─────────────────────────────────────────────

/** One block of a tool's type, where it is on his pages. */
export interface PlacedCanvasBlock {
  readonly pageId: string;
  readonly pageTitle: string;
  readonly blockId: string;
  readonly typeId: string;
  readonly config: Readonly<Record<string, unknown>>;
}

/** What the canvas offers while it runs (canvas/ai/blockStore.ts): find blocks of a type, change one's config. */
export interface CanvasBlockStore {
  find(typeIds: readonly string[]): Promise<readonly PlacedCanvasBlock[]>;
  /** Merge `patch` into the block's config; the reason when it could not (null when done). */
  update(pageId: string, blockId: string, typeIds: readonly string[], patch: Record<string, unknown>): Promise<string | null>;
}

let _store: CanvasBlockStore | null = null;
/** The canvas sets this while it runs. */
export function setCanvasBlockStore(store: CanvasBlockStore): IDisposable {
  _store = store;
  return toDisposable(() => { if (_store === store) _store = null; });
}

// ─── Per-tool bridge ─────────────────────────────────────────────────────────

export class CanvasBlocksBridge {
  private _disposed = false;
  private readonly _mine = new Map<string, ContributedCanvasBlock>();
  private readonly _myCovers = new Set<string>();
  /** The kinds of database view this tool adds (canvasDatabaseViewsBridge.ts). */
  readonly databaseViews: CanvasDatabaseViewsBridge;
  /** The kinds of row section this tool adds (canvasRowSectionsBridge.ts). */
  readonly rowSections: CanvasRowSectionsBridge;
  /** The tool's pieces that go inside a line (canvasInlinesBridge.ts). */
  readonly inlines: CanvasInlinesBridge;

  constructor(
    private readonly _toolId: string,
    private readonly _toolName: string,
    private readonly _subscriptions: IDisposable[],
  ) {
    this.databaseViews = new CanvasDatabaseViewsBridge(_toolId, _toolName, _subscriptions);
    this.rowSections = new CanvasRowSectionsBridge(_toolId, _toolName, _subscriptions);
    this.inlines = new CanvasInlinesBridge(_toolId, _toolName);
  }

  registerBlock(registration: CanvasBlockRegistration): IDisposable {
    if (this._disposed) throw new Error('[api.canvas] Tool was deactivated.');
    validate(this._toolId, registration);
    const existing = _contributions.get(registration.typeId);
    if (existing && existing.ownerToolId !== this._toolId) {
      throw new Error(`[api.canvas] Block "${registration.typeId}" is already registered by "${existing.ownerToolId}".`);
    }
    const entry: ContributedCanvasBlock = { ownerToolId: this._toolId, ownerName: this._toolName, registration };
    _contributions.set(registration.typeId, entry);
    this._mine.set(registration.typeId, entry);
    _fireChange();
    const d = toDisposable(() => this._remove(registration.typeId, entry));
    this._subscriptions.push(d);
    return d;
  }

  registerCoverSource(source: CanvasCoverSource): IDisposable {
    if (this._disposed) throw new Error('[api.canvas] Tool was deactivated.');
    validateCoverSource(this._toolId, source);
    const existing = _coverSources.get(source.id);
    if (existing && existing.ownerToolId !== this._toolId) {
      throw new Error(`[api.canvas] Cover source "${source.id}" is already registered by "${existing.ownerToolId}".`);
    }
    const entry: ContributedCoverSource = { ownerToolId: this._toolId, source };
    _coverSources.set(source.id, entry);
    this._myCovers.add(source.id);
    const d = toDisposable(() => {
      if (_coverSources.get(source.id) === entry) _coverSources.delete(source.id);
      this._myCovers.delete(source.id);
    });
    this._subscriptions.push(d);
    return d;
  }

  /** The type ids the tool's blocks are kept under (one type's, or all), the former ones that are its now included. */
  private _typesOf(typeId?: string): string[] {
    const mine = [...this._mine.values()].filter((c) => !typeId || c.registration.typeId === typeId);
    return mine.flatMap((c) => [c.registration.typeId, ...(c.registration.formerTypeIds ?? []).filter((t) => getContributedBlock(t) === c)]);
  }

  /** The tool's own blocks on his pages (only types it registered). */
  async findPlaced(typeId?: string): Promise<readonly PlacedCanvasBlock[]> {
    const types = this._typesOf(typeId);
    if (!types.length || !_store) return [];
    return _store.find(types);
  }

  /** Change one of the tool's own blocks on a page: `patch` is merged into its config. */
  async updatePlaced(pageId: string, blockId: string, patch: Record<string, unknown>): Promise<void> {
    if (!_store) throw new Error('Pages are not available right now.');
    if (!patch || typeof patch !== 'object') throw new Error('[api.canvas] A block update needs a patch object.');
    const refused = await _store.update(pageId, blockId, this._typesOf(), patch);
    if (refused) throw new Error(refused);
  }

  private _remove(typeId: string, entry: ContributedCanvasBlock): void {
    if (_contributions.get(typeId) !== entry) return;
    _contributions.delete(typeId);
    this._mine.delete(typeId);
    _fireChange();
  }

  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    for (const [typeId, entry] of [...this._mine]) this._remove(typeId, entry);
    for (const id of this._myCovers) if (_coverSources.get(id)?.ownerToolId === this._toolId) _coverSources.delete(id);
    this._myCovers.clear();
    this.databaseViews.dispose();
    this.rowSections.dispose();
    this.inlines.dispose();
  }
}

/** `api.canvas`: what a tool may add to pages. */
export interface CanvasApi {
  /**
   * Contribute a page block (the / menu and pages). typeIds are namespaced
   * under the contributing tool's id (`<toolId>.<name>`). The block exists
   * only while the tool runs: turned off, pages keep it and show a note.
   */
  registerBlock(registration: CanvasBlockRegistration): IDisposable;
  /**
   * Contribute a tab to the page cover picker: pictures to search and pick
   * from (`id` is `<toolId>.<name>`). The tab is there only while the tool runs.
   */
  registerCoverSource(source: CanvasCoverSource): IDisposable;
  /**
   * Contribute a piece that goes inside a line of a page (the / menu and
   * pages): a value from the tool, shown in a sentence. typeIds are
   * namespaced as a block's. It exists only while the tool runs: turned
   * off, pages keep it and it says which tool it needs.
   */
  registerInline(registration: CanvasInlineRegistration): IDisposable;
  /**
   * Contribute a kind of database view, beside Table, Board and the rest
   * (`typeId` is `<toolId>.<name>`). It is in Add a View… only while the tool
   * runs: turned off, its views stay as tabs and show a note.
   */
  registerDatabaseView(registration: CanvasDatabaseViewRegistration): IDisposable;
  /**
   * Contribute a kind of section for the page of every row of a database
   * (`typeId` is `<toolId>.<name>`). It is in Add a Section… only while the
   * tool runs: turned off, its sections stay and show a note.
   */
  registerRowSection(registration: CanvasRowSectionRegistration): IDisposable;
  /** The door to canvas databases: make, read, write and hear them (canvasDatabasesBridge.ts). */
  readonly databases: CanvasDatabasesApi;
  /**
   * This tool's own blocks already on his pages: `find` them (one type, or
   * all the tool registers), and `update` one's config in place (merged; a
   * page open in an editor shows the change). Only blocks of types this tool
   * registered.
   */
  readonly blocks: {
    find(typeId?: string): Promise<readonly PlacedCanvasBlock[]>;
    update(pageId: string, blockId: string, patch: Record<string, unknown>): Promise<void>;
  };
}

export function createCanvasApi(bridge: CanvasBlocksBridge, databases: CanvasDatabasesApi): CanvasApi {
  return Object.freeze({
    databases,
    registerDatabaseView: (registration: CanvasDatabaseViewRegistration) => bridge.databaseViews.registerDatabaseView(registration),
    registerRowSection: (registration: CanvasRowSectionRegistration) => bridge.rowSections.registerRowSection(registration),
    registerBlock: (registration: CanvasBlockRegistration) => bridge.registerBlock(registration),
    registerCoverSource: (source: CanvasCoverSource) => bridge.registerCoverSource(source),
    registerInline: (registration: CanvasInlineRegistration) => {
      if (getContributedBlock(registration?.typeId)) throw new Error(`[api.canvas] "${registration.typeId}" is already a block: an inline piece needs a typeId of its own.`);
      return bridge.inlines.registerInline(registration);
    },
    blocks: Object.freeze({
      find: (typeId?: string) => bridge.findPlaced(typeId),
      update: (pageId: string, blockId: string, patch: Record<string, unknown>) => bridge.updatePlaced(pageId, blockId, patch),
    }),
  });
}
