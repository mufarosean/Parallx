// editorsBridge.ts — bridges parallx.editors to internal editor system
//
// Allows tools to register editor providers and open editors in the
// editor area using M1's EditorInput + EditorPane system.
// Also provides openFileEditor(uri) for opening files via the
// workbench-level file editor resolver.

import { IDisposable, toDisposable } from '../../platform/lifecycle.js';
import { EditorInput, type IEditorInput } from '../../editor/editorInput.js';
import { GroupDirection, type SerializedEditorEntry } from '../../editor/editorTypes.js';
import type { IEditorService, IEditorGroupService, OpenEditorDescriptor } from '../../services/serviceTypes.js';
import {
  registerEditorInputDeserializer,
  notifyEditorTypeLiveChanged,
  hasEditorInputDeserializer,
} from '../../editor/editorInputDeserializer.js';
import { requestFileReveal, hasRevealTarget, type IFileRevealTarget } from '../../editor/fileReveal.js';
import { URI } from '../../platform/uri.js';
import { getIcon, hasIcon } from '../../ui/iconRegistry.js';
import { createToolEditorPane, whenClosedPanesSettle } from '../../editor/editorPane.js';
import { EditorResolverPriority, type EditorResolverRegistration } from '../../services/editorResolverService.js';
import { Emitter, type Event } from '../../platform/events.js';
import type { IEditorTrailCrumb, IEditorTrailSource } from '../../editor/editorTrail.js';
import { addEditorBar } from '../../editor/editorBars.js';
import { createBlock } from '../../ui/block.js';

/** A bar a tool placed over an open editor (`createEditorBar`). */
export interface ToolEditorBar extends IDisposable {
  /** The bar: a named region the tool fills with kit controls. */
  readonly element: HTMLElement;
  /** Fires once, when the editor the bar is over closes everywhere; the bar is gone by then. */
  readonly onDidClose: Event<void>;
}

// ─── File Editor Resolver ────────────────────────────────────────────────────

/**
 * A function that creates an EditorInput from a URI string.
 * Registered at the workbench level (not per-tool).
 */
export type FileEditorResolverFn = (uri: string) => Promise<IEditorInput | undefined>;

/**
 * Global file editor resolver. Set by the workbench during initialisation.
 * When a tool calls `editors.openFileEditor(uri)`, this resolver creates
 * the appropriate EditorInput (FileEditorInput, UntitledEditorInput, etc.).
 */
let _fileEditorResolver: FileEditorResolverFn | undefined;

/**
 * Set the global file editor resolver. Called once during workbench init.
 */
export function setFileEditorResolver(resolver: FileEditorResolverFn): void {
  _fileEditorResolver = resolver;
}

/** The editor input for a file URI or path, through the same resolver tools use; undefined before it is set. */
export function resolveFileEditorInput(uri: string): Promise<IEditorInput | undefined> {
  return _fileEditorResolver ? _fileEditorResolver(uri) : Promise.resolve(undefined);
}

// ─── Tool Editor Provider Registry (module-global) ───────────────────────────
//
// Tool-backed editors share a single editor input class (`ToolEditorInput`) but
// each has its own `typeId` (e.g. 'canvas', 'budget.editor'). On workspace
// restore, the workbench needs to (a) know which tool owns a given typeId so it
// can activate that tool, and (b) look up the live provider to reconstruct the
// input. Both pieces live here so they survive across bridge instances and are
// reachable from the static deserializer.

interface ToolEditorProviderEntry {
  readonly toolId: string;
  readonly provider: ToolEditorProvider;
}

const _toolEditorProviders = new Map<string, ToolEditorProviderEntry>();

/** Where a tab saved under one editor type comes back instead: another type of the same tool, at an instance and a place. */
export interface ToolEditorRestoreTarget {
  readonly typeId: string;
  readonly instanceId: string;
  readonly name: string;
  readonly iconHtml?: string;
  /** The place's address the tab comes back at (read by the core's places). */
  readonly place?: string;
}

/**
 * Restore redirects, by the saved editor type: a tool that moved some of its
 * tabs to another editor type (a screen per tab, now places in one tab) says
 * where each saved one comes back. Undefined from the function: as saved.
 */
const _restoreRedirects = new Map<string, { readonly toolId: string; readonly redirect: (instanceId: string) => ToolEditorRestoreTarget | undefined }>();

export function registerToolEditorRestoreRedirect(typeId: string, toolId: string, redirect: (instanceId: string) => ToolEditorRestoreTarget | undefined): IDisposable {
  const holder = { toolId, redirect };
  _restoreRedirects.set(typeId, holder);
  return toDisposable(() => { if (_restoreRedirects.get(typeId) === holder) _restoreRedirects.delete(typeId); });
}

/** A saved tab's input as its tool now restores it elsewhere, or undefined to restore it as saved. */
function redirectedRestore(typeId: string, toolId: string, instanceId: string | undefined, iconHtml: string | undefined): ToolEditorInput | undefined {
  const holder = _restoreRedirects.get(typeId);
  if (!holder || holder.toolId !== toolId || !instanceId) return undefined;
  let target: ToolEditorRestoreTarget | undefined;
  try { target = holder.redirect(instanceId); } catch { return undefined; }
  const entry = target ? _toolEditorProviders.get(target.typeId) : undefined;
  if (!target || !entry || entry.toolId !== toolId) return undefined;
  const input = new ToolEditorInput(target.typeId, target.name, undefined, target.iconHtml ?? iconHtml, entry.provider, `${toolId}:${target.typeId}:${target.instanceId}`, toolId, target.instanceId);
  if (target.place) input.place = target.place;
  return input;
}

// ─── Tool File Editors ───────────────────────────────────────────────────────
//
// A running tool may claim file extensions for one of its editor types
// (`editors.registerFileEditor`): a file with that extension then opens in
// the tool's editor instead of a core reader, from the Explorer, Quick Open,
// a link or `openFileEditor`. The claim is an entry in the core's one
// registry of file types (EditorResolverService), above the core's readers.
// The core names no tool and no extension: the entry exists only while the
// tool runs, and with the tool off the file opens in whatever the core
// would have opened it in.

/** The core's registry of file types, as far as a claim needs it. */
export interface FileEditorRegistry { registerEditor(registration: EditorResolverRegistration): IDisposable }

interface ToolFileClaim {
  readonly toolId: string;
  readonly registration: EditorResolverRegistration;
  /** The claim's entry in the registry; undefined until there is one. */
  entry: IDisposable | undefined;
}

/** The claims of running tools: what is entered again when the registry is made anew. */
const _toolFileClaims: ToolFileClaim[] = [];
let _fileEditorRegistry: FileEditorRegistry | undefined;

/** Give the bridge the core's registry of file types (the workbench does, when it makes it). */
export function setFileEditorRegistry(registry: FileEditorRegistry | undefined): void {
  _fileEditorRegistry = registry;
  for (const claim of _toolFileClaims) {
    claim.entry?.dispose();
    claim.entry = registry?.registerEditor(claim.registration);
  }
}

/** The prefix of a file-backed tool editor's `instanceId`; the file's path follows it. */
export const FILE_INSTANCE_PREFIX = 'file:';

function normalizeFileExtension(extension: string): string {
  const ext = extension.trim().toLowerCase();
  return ext.startsWith('.') ? ext : `.${ext}`;
}

/**
 * The tool editor for a file a tool has claimed. The input's `instanceId` is
 * `file:` followed by the file's path, which is what the tool's pane reads
 * to know its file.
 */
function toolFileEditorInput(toolId: string, typeId: string, iconHtml: string | undefined, uri: URI): IEditorInput {
  const entry = _toolEditorProviders.get(typeId);
  if (!entry || entry.toolId !== toolId) throw new Error(`tool "${toolId}" no longer provides the editor "${typeId}"`);
  const fsPath = uri.fsPath;
  const instanceId = `${FILE_INSTANCE_PREFIX}${fsPath}`;
  return new ToolEditorInput(typeId, uri.basename, undefined, iconHtml, entry.provider, `${toolId}:${typeId}:${instanceId}`, toolId, instanceId);
}

// ─── Types ───────────────────────────────────────────────────────────────────

/**
 * A tool-provided editor provider that renders content into editor tabs.
 */
export interface ToolEditorProvider {
  createEditorPane(container: HTMLElement, input?: IEditorInput): IDisposable | ToolEditorPaneHandle;

  /** Registry icon id of this type's tabs: shown on one whose own icon the registry lacks (a tab saved before its icon changed), so a tab is never without one. */
  readonly icon?: string;

  /**
   * Optional: provide custom ribbon content for the editor group ribbon slot.
   *
   * When implemented, the editor group shows this instead of the default
   * file-path breadcrumbs bar. For example, canvas pages use this to show
   * page-hierarchy breadcrumbs, "Edited X ago", favorite star, and ⋯ menu.
   *
   * The returned IDisposable should clean up all DOM and subscriptions.
   */
  createRibbon?(container: HTMLElement, input?: IEditorInput): IDisposable;
}

/**
 * Optional extended return value for {@link ToolEditorProvider.createEditorPane}.
 * Providers that own scroll position, selection, or other transient UI state
 * should return this shape so the workbench can preserve that state across
 * tab switches. Plain `IDisposable` returns continue to work — they just
 * don't get scroll/selection restored.
 */
export interface ToolEditorPaneHandle {
  dispose(): void;
  saveViewState?(): unknown;
  restoreViewState?(state: unknown): void;
}

export interface OpenEditorOptions {
  readonly typeId: string;
  readonly title: string;
  readonly icon?: string;
  /**
   * Pre-rendered SVG/HTML markup for the editor's icon. When provided,
   * Open Editors / other resource-listing surfaces use this instead of
   * deriving an icon from the filename extension. Use this for editors
   * whose icon is user-chosen (canvas pages) or resource-specific
   * (databases, embeds).
   */
  readonly iconHtml?: string;
  readonly instanceId?: string;
  /** Open beside the active editor (the group to its right, split when there is none). */
  readonly side?: boolean;
  /**
   * Open in place of this open editor (its id): the new one takes that tab's
   * spot and the old one closes, so a move (a page to its parent) stays in
   * one tab. When the new editor is open already, it is shown instead.
   */
  readonly replace?: string;
}

// ─── Editors Bridge ──────────────────────────────────────────────────────────

/**
 * Bridge for the `parallx.editors` API namespace.
 */
export class EditorsBridge {
  private readonly _providers = new Map<string, ToolEditorProvider>();
  private readonly _registrations: IDisposable[] = [];
  private _disposed = false;

  constructor(
    private readonly _toolId: string,
    private readonly _editorService: IEditorService | undefined,
    private readonly _subscriptions: IDisposable[],
    private readonly _editorGroupService?: IEditorGroupService,
  ) {}

  /**
   * Register an editor provider for a type ID.
   */
  registerEditorProvider(typeId: string, provider: ToolEditorProvider): IDisposable {
    this._throwIfDisposed();

    if (this._providers.has(typeId)) {
      throw new Error(`[EditorsBridge] Editor provider for type "${typeId}" is already registered by tool "${this._toolId}".`);
    }

    this._providers.set(typeId, provider);
    _toolEditorProviders.set(typeId, { toolId: this._toolId, provider });

    // Register a workspace-restore deserializer for this typeId. The factory
    // reads the live provider entry so it picks up the current registration
    // even if the tool is deactivated+reactivated. Registration is idempotent
    // across reloads (registerEditorInputDeserializer warns + overwrites).
    if (!hasEditorInputDeserializer(typeId)) {
      registerEditorInputDeserializer(typeId, (data) => {
        const entry = _toolEditorProviders.get(typeId);
        if (!entry) return null;
        // Migrate layouts persisted before instanceIds were namespaced: a
        // bare id like 'main' gets the same prefix openEditor now applies,
        // so a restored tab and a fresh open dedupe to ONE editor instead of
        // colliding across tools (or duplicating within one).
        const rawId = typeof data?.inputId === 'string' ? (data.inputId as string) : '';
        const inputId = rawId
          ? (rawId.includes(':') ? rawId : `${entry.toolId}:${typeId}:${rawId}`)
          : `${entry.toolId}:${typeId}:${Date.now()}`;
        // Domain id: prefer the persisted field; older layouts derive it.
        // A bare pre-namespacing id IS the instanceId, and a namespaced one
        // strips this tool's prefix when it matches.
        const prefix = `${entry.toolId}:${typeId}:`;
        const instanceId = typeof data?.instanceId === 'string'
          ? (data.instanceId as string)
          : (rawId
            ? (rawId.startsWith(prefix)
              ? rawId.slice(prefix.length)
              : (rawId.includes(':') ? undefined : rawId))
            : undefined);
        const name = typeof data?.name === 'string' ? (data.name as string) : typeId;
        const icon = typeof data?.icon === 'string' ? (data.icon as string) : undefined;
        const iconHtml = typeof data?.iconHtml === 'string' ? (data.iconHtml as string) : undefined;
        const moved = redirectedRestore(typeId, entry.toolId, instanceId, iconHtml);
        if (moved) return moved;
        const restored = new ToolEditorInput(typeId, name, icon, iconHtml, entry.provider, inputId, entry.toolId, instanceId);
        if (typeof data?.place === 'string') restored.place = data.place as string;
        return restored;
      }, () => _toolEditorProviders.has(typeId)); // live while its tool runs
    }

    console.log(`[EditorsBridge] Tool "${this._toolId}" registered editor provider: ${typeId}`);

    const disposable = toDisposable(() => {
      this._providers.delete(typeId);
      // Only clear the global entry if it still points at this bridge's provider.
      const current = _toolEditorProviders.get(typeId);
      if (current && current.provider === provider) {
        _toolEditorProviders.delete(typeId);
        notifyEditorTypeLiveChanged(); // its closed tabs can no longer be opened again (Back drops them)
      }
    });

    this._registrations.push(disposable);
    this._subscriptions.push(disposable);

    return disposable;
  }

  /**
   * Claim file extensions for one of this tool's editor types. While the
   * tool runs, a file with one of them opens in that editor; the pane's
   * input carries `instanceId` = `file:` + the file's path.
   */
  registerFileEditor(typeId: string, options: { extensions: readonly string[]; iconHtml?: string }): IDisposable {
    this._throwIfDisposed();
    if (!this._providers.has(typeId)) {
      throw new Error(`[EditorsBridge] registerFileEditor: tool "${this._toolId}" has no editor provider for type "${typeId}". Register the provider first.`);
    }
    const toolId = this._toolId;
    const extensions: string[] = [];
    for (const raw of options.extensions) {
      const ext = normalizeFileExtension(raw);
      if (ext === '.' || ext === '.*' || extensions.includes(ext)) continue;
      const holder = _toolFileClaims.find((c) => c.toolId !== toolId && c.registration.extensions.includes(ext));
      if (holder) {
        console.warn(`[EditorsBridge] "${ext}" files already open in tool "${holder.toolId}"; "${toolId}" does not take them.`);
        continue;
      }
      extensions.push(ext);
    }
    const iconHtml = options.iconHtml;
    const claim: ToolFileClaim = {
      toolId,
      registration: {
        id: `${toolId}:${typeId}`,
        name: typeId,
        extensions,
        // Above the core's readers: a running tool that claims a type opens it.
        priority: EditorResolverPriority.Option,
        createInput: (uri) => toolFileEditorInput(toolId, typeId, iconHtml, uri),
        createPane: () => createToolEditorPane(),
      },
      entry: undefined,
    };
    if (extensions.length) {
      _toolFileClaims.push(claim);
      claim.entry = _fileEditorRegistry?.registerEditor(claim.registration);
    }
    const disposable = toDisposable(() => {
      const at = _toolFileClaims.indexOf(claim);
      if (at >= 0) _toolFileClaims.splice(at, 1);
      claim.entry?.dispose();
      claim.entry = undefined;
    });
    this._registrations.push(disposable);
    this._subscriptions.push(disposable);
    return disposable;
  }

  /**
   * Open an editor in the active editor group.
   */
  async openEditor(options: OpenEditorOptions): Promise<void> {
    this._throwIfDisposed();

    const provider = this._providers.get(options.typeId);
    if (!provider) {
      throw new Error(
        `[EditorsBridge] No editor provider registered for type "${options.typeId}". ` +
        `Register one first with parallx.editors.registerEditorProvider().`
      );
    }

    // Create a ToolEditorInput backed by the tool's provider.
    //
    // instanceId is NAMESPACED, never used verbatim: EditorInput.matches()
    // compares by id alone, so two tools both passing 'main' (the pattern the
    // authoring doc long suggested) would collide — the group treats the
    // second tool's editor as "already open" and silently re-activates the
    // first tool's tab instead of opening anything. Namespacing keeps the
    // id deterministic per (tool, type, instance), so single-instance
    // dedupe still works within each tool.
    const inputId = options.instanceId
      ? `${this._toolId}:${options.typeId}:${options.instanceId}`
      : `${this._toolId}:${options.typeId}:${Date.now()}`;
    const input = new ToolEditorInput(
      options.typeId,
      options.title,
      options.icon,
      options.iconHtml,
      provider,
      inputId,
      this._toolId,
      options.instanceId,
    );

    if (this._editorService && options.replace && options.replace !== inputId && await this._replaceEditor(options.replace, input)) return;

    if (this._editorService) {
      const sideGroup = options.side ? this._sideGroupFor(input) : undefined;
      await this._editorService.openEditor(input, { pinned: true }, sideGroup);
      if (sideGroup) this._editorGroupService?.activateGroup(sideGroup);
    } else {
      console.warn(`[EditorsBridge] No editor service available — cannot open editor "${options.title}"`);
    }
  }

  /**
   * Put `input` in the tab of the open editor `oldId` and close that one.
   * False when `oldId` is not open (the caller then opens as usual). When
   * `input` is open already, it is shown and the old tab is left as it is.
   */
  private async _replaceEditor(oldId: string, input: IEditorInput): Promise<boolean> {
    const service = this._editorService;
    if (!service) return false;
    const open = service.getOpenEditors();
    if (open.some((d) => d.id === input.id)) return service.focusEditor(input.id);
    const old = open.find((d) => d.id === oldId);
    const group = old ? this._editorGroupService?.getGroup(old.groupId) : undefined;
    if (!old || !group) return false;
    const at = group.model.editors.findIndex((e) => e.id === oldId);
    if (at < 0) return false;
    await service.openEditor(input, { pinned: true, index: at + 1 }, group.id);
    const oldInput = group.model.editors.find((e) => e.id === oldId);
    if (oldInput) await group.closeEditor(oldInput);
    return true;
  }

  /** The `parallx.editors` namespace this bridge backs, as a tool receives it. */
  api() {
    const bridge = this;
    return Object.freeze({
      registerEditorProvider: (typeId: string, provider: ToolEditorProvider) => bridge.registerEditorProvider(typeId, provider),
      registerFileEditor: (typeId: string, options: { extensions: readonly string[]; iconHtml?: string }) => bridge.registerFileEditor(typeId, options),
      openEditor: (options: OpenEditorOptions) => bridge.openEditor(options),
      closeEditor: (editorId: string) => bridge.closeEditor(editorId),
      focusEditor: (editorId: string) => bridge.focusEditor(editorId),
      setEditorStatus: (editor: string | { typeId: string; instanceId: string }, status: string | undefined) => bridge.setEditorStatus(editor, status),
      setEditorPosition: (editor: string | { typeId: string; instanceId: string }, position: { page: number; pages: number } | undefined) => bridge.setEditorPosition(editor, position),
      createEditorBar: (editorId: string, options: { label: string }) => bridge.createEditorBar(editorId, options),
      openFileEditor: (uri: string, options?: { pinned?: boolean; reveal?: IFileRevealTarget; side?: boolean }) => bridge.openFileEditor(uri, options),
      get openEditors() { return bridge.getOpenEditors(); },
      onDidChangeOpenEditors: (listener: () => void) => bridge.onDidChangeOpenEditors(listener),
    });
  }

  /**
   * Get provider for a type ID (used internally by the pane system).
   */
  getProvider(typeId: string): ToolEditorProvider | undefined {
    return this._providers.get(typeId);
  }

  /**
   * Event that fires when the set of open editors changes.
   * Delegates to EditorService.onDidChangeOpenEditors.
   */
  get onDidChangeOpenEditors(): (listener: () => void) => IDisposable {
    return (listener: () => void) => {
      if (!this._editorService) {
        console.warn('[EditorsBridge] No editor service — onDidChangeOpenEditors is a no-op');
        return toDisposable(() => {});
      }
      const d = this._editorService.onDidChangeOpenEditors(listener);
      this._subscriptions.push(d);
      return d;
    };
  }

  /**
   * Get descriptors for all open editors across all groups.
   */
  getOpenEditors(): OpenEditorDescriptor[] {
    if (!this._editorService) return [];
    return this._editorService.getOpenEditors();
  }

  /**
   * Focus an already-open editor by its id. Activates the owning group
   * and selects the editor within that group. Returns false if no editor
   * with the given id is currently open. Use this to refocus an existing
   * tab rather than recreating its EditorInput.
   */
  async focusEditor(editorId: string): Promise<boolean> {
    this._throwIfDisposed();
    if (!this._editorService) return false;
    return this._editorService.focusEditor(editorId);
  }

  /**
   * Set or clear the live word of one of this tool's own open editors: by
   * the id its pane was given, or by the type and instance it opened with.
   */
  setEditorStatus(editor: string | { typeId: string; instanceId: string }, status: string | undefined): boolean {
    this._throwIfDisposed();
    const id = typeof editor === 'string' ? editor : `${this._toolId}:${editor.typeId}:${editor.instanceId}`;
    if (!id.startsWith(`${this._toolId}:`)) return false; // a tool speaks for its own editors only
    return this._editorService?.setEditorStatus?.(id, status) ?? false;
  }

  /**
   * Set or clear where the reader is in one of this tool's own open editors
   * ({ page, pages }): any editor with pages may report it, as the PDF viewer
   * does. False when that editor is not open.
   */
  setEditorPosition(editor: string | { typeId: string; instanceId: string }, position: { page: number; pages: number } | undefined): boolean {
    this._throwIfDisposed();
    const id = typeof editor === 'string' ? editor : `${this._toolId}:${editor.typeId}:${editor.instanceId}`;
    if (!id.startsWith(`${this._toolId}:`)) return false; // a tool speaks for its own editors only
    return this._editorService?.setEditorPosition?.(id, position) ?? false;
  }

  /**
   * Place a bar over an open editor (any tool's or the core's, by the id its
   * descriptor gives): shown above that editor while it is in front, hidden
   * while another tab is. It goes when the editor closes everywhere
   * (`onDidClose` fires), when disposed, and when this tool is turned off.
   * Undefined when no editor with that id is open.
   */
  createEditorBar(editorId: string, options: { label: string }): ToolEditorBar | undefined {
    this._throwIfDisposed();
    const service = this._editorService;
    const isOpen = () => !!service && service.getOpenEditors().some((d) => d.id === editorId);
    if (!isOpen()) return undefined;
    const element = createBlock(null, 'div', { className: 'px-editor-bar', attrs: { role: 'region', 'aria-label': String(options?.label || 'Bar') } });
    const placed = addEditorBar(editorId, element);
    const closed = new Emitter<void>();
    let done = false;
    let watch: IDisposable | undefined;
    const bar: ToolEditorBar = {
      element,
      onDidClose: closed.event,
      dispose: () => {
        if (done) return;
        done = true;
        watch?.dispose();
        placed.dispose();
        closed.dispose();
        const at = this._registrations.indexOf(bar);
        if (at >= 0) this._registrations.splice(at, 1);
      },
    };
    watch = service!.onDidChangeOpenEditors(() => {
      if (done || isOpen()) return;
      // Gone first, then told: whoever hears it finds no bar left.
      const fire = closed;
      done = true;
      watch?.dispose();
      placed.dispose();
      try { fire.fire(); } finally { fire.dispose(); }
      const at = this._registrations.indexOf(bar);
      if (at >= 0) this._registrations.splice(at, 1);
    });
    this._registrations.push(bar);
    return bar;
  }

  /** Rename one of this tool's own open tabs (every copy of it): the thing it shows was renamed. False when none is open. Reached through `places.setTitle`. */
  setEditorTitle(editor: string | { typeId: string; instanceId: string }, title: string): boolean {
    this._throwIfDisposed();
    const id = typeof editor === 'string' ? editor : `${this._toolId}:${editor.typeId}:${editor.instanceId}`;
    if (!id.startsWith(`${this._toolId}:`) || !title) return false;
    let found = false;
    for (const group of this._editorGroupService?.groups ?? []) {
      for (const e of group.model.editors) if (e.id === id && e instanceof ToolEditorInput) { e.setName(title); found = true; }
    }
    return found;
  }

  /**
   * Set or clear the trail of one of this tool's own open tabs (every copy of
   * it, in any group). False when none is open.
   */
  setOwnEditorTrail(editorId: string, trail: readonly IEditorTrailCrumb[] | undefined): boolean {
    if (!editorId.startsWith(`${this._toolId}:`)) return false; // a tool speaks for its own tabs only
    let found = false;
    for (const group of this._editorGroupService?.groups ?? []) {
      for (const editor of group.model.editors) {
        if (editor.id === editorId && editor instanceof ToolEditorInput) { editor.setTrail(trail); found = true; }
      }
    }
    return found;
  }

  /**
   * Close an editor by its ID across all groups.
   * Returns true if an editor was found and closed.
   */
  async closeEditor(editorId: string): Promise<boolean> {
    this._throwIfDisposed();
    if (!this._editorService) return false;

    const openEditors = this._editorService.getOpenEditors();
    for (const descriptor of openEditors) {
      if (descriptor.id === editorId) {
        // Create a minimal input-like object so EditorService can match by id
        const closed = await this._editorService.closeEditor(
          { id: editorId } as any,
          descriptor.groupId,
          true,
        );
        // The closed pane's last save, if it had one: done before the caller goes on.
        await whenClosedPanesSettle();
        return closed;
      }
    }
    return false;
  }

  /**
   * Open a file in the text editor using the workbench-level file-editor resolver.
   *
   * The resolver creates the appropriate `EditorInput` (FileEditorInput for
   * `file://` URIs, UntitledEditorInput for `untitled://`, etc.).
   *
   * @param uri  File URI string (e.g. `file:///C:/project/readme.md` or an fsPath).
   * @param options  Optional editor open options. `side` opens the file in the
   *   group to the right of the active one, splitting when there is none (the
   *   `markdown.showPreviewToSide` pattern); a file already open somewhere is
   *   shown there instead. The reveal applies either way.
   */
  async openFileEditor(uri: string, options?: { pinned?: boolean; reveal?: IFileRevealTarget; side?: boolean }): Promise<void> {
    this._throwIfDisposed();

    if (!_fileEditorResolver) {
      throw new Error('[EditorsBridge] No file editor resolver registered. The file editor may not be initialised yet.');
    }

    // Filed before opening: the pane takes it once it is shown and settled.
    if (hasRevealTarget(options?.reveal)) {
      const fsPath = revealPathOf(uri);
      if (fsPath) requestFileReveal(fsPath, options!.reveal!);
    }

    const input = await _fileEditorResolver(uri);
    if (!input) {
      console.warn(`[EditorsBridge] File editor resolver returned undefined for URI: ${uri}`);
      return;
    }

    if (!this._editorService) {
      console.warn(`[EditorsBridge] No editor service available — cannot open file editor.`);
      return;
    }

    const openOptions = { pinned: options?.pinned ?? true };
    if (options?.side) {
      const groupId = this._sideGroupFor(input);
      if (groupId) {
        await this._editorService.openEditor(input, openOptions, groupId);
        this._editorGroupService?.activateGroup(groupId);
        return;
      }
    }
    await this._editorService.openEditor(input, openOptions);
  }

  /**
   * The group a `side` open lands in: a group other than the active one that
   * already shows the file (opened again there, the group re-shows it and
   * the reveal applies), else the group to the right of the active one, else
   * a new split to its right. A file open only in the active group is opened
   * beside it too: re-showing it there would cover the editor that asked to
   * keep it in view (a study session opened from that PDF's own group).
   * Undefined without a group service, so the open falls back to the active
   * group.
   */
  private _sideGroupFor(input: IEditorInput): string | undefined {
    const groups = this._editorGroupService;
    const active = groups?.activeGroup;
    const open = this._editorService!.getOpenEditors().find((d) => d.id === input.id && d.groupId !== active?.id);
    if (open) return open.groupId;

    if (!groups || !active) return undefined;

    const right = groups.findGroup(GroupDirection.Right, active.id);
    if (right) return right.id;

    const split = groups.splitGroup(active.id, GroupDirection.Right);
    if (!split) return undefined;
    // The split copies the active editor into the new group; the file takes
    // its place (as markdown.showPreviewToSide does for its preview).
    if (split.model.count > 0) split.model.closeEditor(0, true);
    return split.id;
  }

  dispose(): void {
    this._disposed = true;
    this._providers.clear();
    // Taken out first: a bar's dispose takes itself out of the list too.
    for (const d of this._registrations.splice(0)) {
      d.dispose();
    }
  }

  private _throwIfDisposed(): void {
    if (this._disposed) {
      throw new Error(`[EditorsBridge] Tool "${this._toolId}" has been deactivated; API access is no longer allowed.`);
    }
  }
}

/** The file path a reveal is keyed by, from a file URI or a plain path. */
function revealPathOf(uri: string): string | undefined {
  try {
    if (uri.startsWith('file:')) return URI.parse(uri).fsPath;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(uri) && !/^[a-zA-Z]:[\\/]/.test(uri)) return undefined;
    return uri;
  } catch {
    return undefined;
  }
}

// ─── Tool Editor Input ───────────────────────────────────────────────────────

/**
 * An EditorInput backed by a tool's editor provider.
 */
export class ToolEditorInput extends EditorInput implements IEditorTrailSource {
  readonly typeId: string;
  /** Where in its tool the tab is (a place's address), kept across a restart. Set by the core's places. */
  place: string | undefined;
  /** Open what the tab shows in a tab of its own (the tab's menu offers it). Set by the core's places. */
  openInOwnTab: (() => void) | undefined;
  private _trail: readonly IEditorTrailCrumb[] | undefined;
  private readonly _onDidChangeTrail = this._register(new Emitter<void>());
  /** Fires when the tab's trail changes; the bar under the tabs redraws it. */
  readonly onDidChangeTrail: Event<void> = this._onDidChangeTrail.event;
  private _name: string;
  private readonly _icon: string | undefined;
  private _iconHtml: string | undefined;
  readonly provider: ToolEditorProvider;
  /** The tool ID that created this editor input (for cleanup on deactivation). */
  readonly ownerToolId: string;
  /**
   * The DOMAIN id the tool passed as `instanceId` (e.g. a canvas pageId).
   * `id` is this value namespaced `tool:type:instance` for global tab
   * uniqueness — a tool that keys its own data on what it gave openEditor
   * must read THIS and never parse `id` (canvas resolving pages by input.id
   * is exactly the bug that rule exists to prevent).
   */
  readonly instanceId: string | undefined;

  constructor(
    typeId: string,
    name: string,
    icon: string | undefined,
    iconHtml: string | undefined,
    provider: ToolEditorProvider,
    id: string,
    ownerToolId: string,
    instanceId?: string,
  ) {
    super(id);
    this.typeId = typeId;
    this._name = name;
    this._icon = icon;
    this._iconHtml = iconHtml;
    this.provider = provider;
    this.ownerToolId = ownerToolId;
    this.instanceId = instanceId;
  }

  get name(): string { return this._name; }

  /** The tab's own trail for the bar under the tabs, when it has one. */
  get trail(): readonly IEditorTrailCrumb[] | undefined { return this._trail; }

  /** Set or clear the tab's trail. */
  setTrail(trail: readonly IEditorTrailCrumb[] | undefined): void {
    this._trail = trail;
    this._onDidChangeTrail.fire();
  }

  /**
   * Update the display name and notify listeners (tab bar, etc.).
   */
  setName(name: string): void {
    if (this._name === name) return;
    this._name = name;
    this.fireLabelChange();
  }
  /** A file-backed editor is described by its file's path, as every file editor is (the Explorer finds an open file's tab by it). */
  get description(): string {
    return this.instanceId?.startsWith(FILE_INSTANCE_PREFIX) ? this.instanceId.slice(FILE_INSTANCE_PREFIX.length) : `Tool editor: ${this.typeId}`;
  }

  /** The editor's own drawing, or the registry icon it named when it opened, else its type's (the provider's `icon`). */
  get iconHtml(): string | undefined {
    const own = this._iconHtml ?? (this._icon && hasIcon(this._icon) ? getIcon(this._icon) : undefined);
    const typeIcon = this.provider.icon;
    return own ?? (typeIcon && hasIcon(typeIcon) ? getIcon(typeIcon) : undefined);
  }

  /**
   * Update the editor's pre-rendered icon HTML and notify listeners
   * (tab bar, Open Editors view). Use when the underlying resource's
   * icon changes — e.g. a canvas page's icon edited via the picker.
   */
  setIconHtml(iconHtml: string | undefined): void {
    if (this._iconHtml === iconHtml) return;
    this._iconHtml = iconHtml;
    this.fireLabelChange();
  }

  /**
   * Widen access from protected → public so tool providers can control
   * dirty state from their editor panes.
   */
  override setDirty(dirty: boolean): void {
    super.setDirty(dirty);
  }

  serialize(): SerializedEditorEntry {
    return {
      inputId: this.id,
      typeId: this.typeId,
      name: this._name,
      pinned: true,
      sticky: false,
      // Mirror inputId/name/ownerToolId into `data` so the deserializer (which
      // only receives `data`) can fully reconstruct the input on restore.
      data: {
        inputId: this.id,
        instanceId: this.instanceId,
        name: this._name,
        icon: this._icon,
        // Persisted since the Open Editors icon fix (2026-07-20): the old
        // "view artefact, re-resolved after restore" contract was only
        // honored by canvas — planner/dashboard editors never re-seeded, so
        // every tool editor lost its icon on restart. Providers that DO
        // re-resolve (canvas) still overwrite via setIconHtml, so stale
        // user-chosen icons self-correct.
        iconHtml: this._iconHtml,
        ownerToolId: this.ownerToolId,
        ...(this.place ? { place: this.place } : {}),
      },
    };
  }
}
