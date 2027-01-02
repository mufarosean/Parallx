// parallx.d.ts — Public API type definitions for Parallx tools
//
// This file defines the complete API surface available to tools.
// Tools interact with the shell ONLY through this API — never through
// internal imports. The API is versioned and stable within a major version.
//
// Parallx equivalent of VS Code's `vscode.d.ts`.
// Publishable in the future as `@parallx/types`.

// ─── Core Types ──────────────────────────────────────────────────────────────

/**
 * An object that can release resources when no longer needed.
 */
export interface IDisposable {
  dispose(): void;
}

/**
 * A concrete disposable class tools can instantiate.
 */
export class Disposable implements IDisposable {
  constructor(callOnDispose: () => void);
  dispose(): void;

  /**
   * Combine multiple disposables into one.
   */
  static from(...disposables: IDisposable[]): Disposable;
}

/**
 * A typed event that can be subscribed to.
 */
export type Event<T> = (listener: (e: T) => void) => IDisposable;

/**
 * A cancellation token.
 */
export interface CancellationToken {
  readonly isCancellationRequested: boolean;
  readonly onCancellationRequested: Event<void>;
}

// ─── Tool Context ────────────────────────────────────────────────────────────

/**
 * Context provided to a tool during activation.
 * Tools use this to register disposables, access scoped storage, and
 * determine their own identity and path.
 */
export interface ToolContext {
  /**
   * Disposable array — items added here are disposed when the tool is
   * deactivated. Use this to register all resources that need cleanup.
   */
  readonly subscriptions: IDisposable[];

  /**
   * Per-tool global storage that persists across sessions.
   * Not scoped to a workspace.
   */
  readonly globalState: Memento;

  /**
   * Per-tool workspace-scoped storage.
   * Different for each workspace.
   */
  readonly workspaceState: Memento;

  /**
   * Absolute filesystem path to the tool's root directory.
   */
  readonly toolPath: string;

  /**
   * URI form of the tool path (for API consistency).
   */
  readonly toolUri: string;
}

/**
 * A key-value storage that persists across sessions.
 */
export interface Memento {
  /**
   * Get a value by key.
   * Returns `defaultValue` if not found.
   */
  get<T>(key: string, defaultValue: T): T;
  get<T>(key: string): T | undefined;

  /**
   * Set a value. Pass `undefined` to remove.
   */
  update(key: string, value: unknown): Promise<void>;

  /**
   * Get all stored keys.
   */
  keys(): readonly string[];
}

// ─── Tool Info ───────────────────────────────────────────────────────────────

/**
 * Read-only information about a registered tool.
 */
export interface ToolInfo {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly publisher: string;
  readonly description: string;
  readonly isBuiltin: boolean;
  readonly toolPath: string;
  /** Current lifecycle state (e.g. 'activated', 'deactivated', 'registered'). */
  readonly state: string;
  /** Activation events declared in the manifest. */
  readonly activationEvents: readonly string[];
  /** Contributions declared in the manifest. */
  readonly contributes: ToolContributions;
}

/**
 * Contributions declared by a tool in its manifest.
 * Mirrors the `contributes` section of `parallx-manifest.json`.
 */
export interface ToolContributions {
  readonly commands?: readonly { readonly id: string; readonly title: string; readonly category?: string; readonly icon?: string; readonly keybinding?: string; readonly when?: string }[];
  readonly views?: readonly { readonly id: string; readonly name: string; readonly icon?: string; readonly defaultContainerId?: string; readonly when?: string }[];
  readonly viewContainers?: readonly { readonly id: string; readonly title: string; readonly icon?: string; readonly location: string; readonly hidden?: boolean }[];
  readonly configuration?: readonly { readonly title: string; readonly properties: Readonly<Record<string, { readonly type: string; readonly default?: unknown; readonly description?: string; readonly enum?: readonly string[] }>> }[];
  readonly menus?: Readonly<Record<string, readonly { readonly command: string; readonly group?: string; readonly when?: string }[]>>;
  readonly keybindings?: readonly { readonly command: string; readonly key: string; readonly when?: string }[];
  readonly statusBar?: readonly { readonly id: string; readonly name: string; readonly text: string; readonly tooltip?: string; readonly command?: string; readonly alignment: string; readonly priority?: number }[];
}

// ─── Views Namespace ─────────────────────────────────────────────────────────

/**
 * A view provider renders content into a shell container.
 */
export interface ViewProvider {
  /**
   * Called when the view should render its content.
   * @param container The DOM element to render into.
   * @returns A disposable that cleans up the rendered content.
   */
  createView(container: HTMLElement): IDisposable;
}

/**
 * Options for registering a view provider.
 */
export interface ViewProviderOptions {
  /** Human-readable view name. */
  readonly name: string;
  /** Icon identifier. */
  readonly icon?: string;
  /** Default container ID (e.g., 'workbench.parts.sidebar'). */
  readonly defaultContainerId?: string;
  /** When-clause for visibility. */
  readonly when?: string;
}

// ─── Commands Namespace ──────────────────────────────────────────────────────

/**
 * A command handler function.
 */
export type CommandHandler = (...args: unknown[]) => unknown | Promise<unknown>;

// ─── Window Namespace ────────────────────────────────────────────────────────

/**
 * Severity levels for messages.
 */
export enum MessageSeverity {
  Information = 'information',
  Warning = 'warning',
  Error = 'error',
}

/**
 * An action button on a message.
 */
export interface MessageAction {
  readonly title: string;
  readonly isCloseAffordance?: boolean;
}

/**
 * Options for input box.
 */
export interface InputBoxOptions {
  readonly prompt?: string;
  readonly value?: string;
  readonly placeholder?: string;
  readonly password?: boolean;
  readonly validateInput?: (value: string) => string | undefined | Promise<string | undefined>;
}

/**
 * Options for quick pick.
 */
export interface QuickPickItem {
  readonly label: string;
  readonly description?: string;
  readonly detail?: string;
  readonly picked?: boolean;
}

export interface QuickPickOptions {
  readonly placeholder?: string;
  /**
   * Several at once: each row a checkbox, ticked by a click or by Space in
   * the list, kept while the search changes, then the dialog's Cancel and its
   * confirming button. Resolves the ticked items (an array).
   */
  readonly canPickMany?: boolean;
  /** The search finds the description and detail too, not only the label. A search of several words finds rows holding every one. */
  readonly matchOnDescription?: boolean;
  /** With `canPickMany`: the confirming button's words ("Attach", "Add Selected"). "OK" when not given. */
  readonly confirmLabel?: string;
}

/**
 * An output channel for tool logging.
 */
export interface OutputChannel extends IDisposable {
  readonly name: string;
  append(value: string): void;
  appendLine(value: string): void;
  clear(): void;
  show(): void;
  hide(): void;
}

// ─── Theming ─────────────────────────────────────────────────────────────────

/**
 * Represents the kind/type of a color theme.
 * Mirrors VS Code's `ColorThemeKind`.
 */
export enum ColorThemeKind {
  Dark = 1,
  Light = 2,
  HighContrast = 3,
  HighContrastLight = 4,
}

/**
 * Read-only representation of the active color theme.
 * Mirrors VS Code's `ColorTheme`.
 */
export interface ColorTheme {
  /** The kind of this color theme (dark, light, high contrast). */
  readonly kind: ColorThemeKind;
}

// ─── Context Namespace ───────────────────────────────────────────────────────

/**
 * A handle to a context key.
 */
export interface ContextKey<T extends string | number | boolean | undefined = string | number | boolean | undefined> {
  readonly key: string;
  get(): T;
  set(value: T): void;
  reset(): void;
}

// ─── Workspace / Configuration Namespace ─────────────────────────────────────

/**
 * A workspace folder representing a root directory in the workspace.
 * Mirrors VS Code's `vscode.WorkspaceFolder`.
 */
export interface WorkspaceFolder {
  /** The URI of the folder. */
  readonly uri: string;
  /** The human-readable name of the folder (typically the directory name). */
  readonly name: string;
  /** The ordinal index of this folder in the workspace. */
  readonly index: number;
}

/**
 * Event payload when workspace folders change.
 */
export interface WorkspaceFoldersChangeEvent {
  /** Folders that were added. */
  readonly added: readonly WorkspaceFolder[];
  /** Folders that were removed. */
  readonly removed: readonly WorkspaceFolder[];
}

/**
 * Workspace identity information provided by workspace-switch events.
 */
export interface WorkspaceChangeInfo {
  /** Unique workspace UUID. */
  readonly id: string;
  /** Human-readable workspace name. */
  readonly name: string;
}

/**
 * A read-only configuration object scoped to a section.
 */
export interface Configuration {
  /**
   * Get a configuration value.
   */
  get<T>(key: string, defaultValue?: T): T | undefined;

  /**
   * Check if a configuration key exists.
   */
  has(key: string): boolean;
}

/**
 * Payload for configuration change events.
 */
export interface ConfigurationChangeEvent {
  /**
   * Check if a specific section was affected.
   */
  affectsConfiguration(section: string): boolean;
}

// ─── Editors Namespace ───────────────────────────────────────────────────────

/**
 * An editor provider renders content into editor tabs.
 */
export interface EditorProvider {
  /**
   * Called when an editor pane should render its content.
   * @param container The DOM element to render into.
   * @param input The editor input. `input.instanceId` is the exact value the
   *   opener passed to `openEditor` (your domain id — a page id, a section
   *   name); `input.id` is that value namespaced `tool:type:instance` for
   *   global tab uniqueness. Key your data on `instanceId`; never parse `id`.
   * @returns Either a plain disposable, or an extended handle that also
   *   implements `saveViewState`/`restoreViewState` to preserve scroll,
   *   selection, focus, and other transient UI state across tab switches.
   *   The workbench keeps the returned view state in memory for as long as
   *   the editor input is open (across switches) and evicts it on close.
   */
  createEditorPane(
    container: HTMLElement,
    input?: { readonly id: string; readonly instanceId?: string; readonly name?: string },
  ): IDisposable | EditorPaneHandle;

  /**
   * Registry icon id for this type's tabs. A tab whose own icon (the
   * `icon` it was opened with, or `iconHtml`) the registry does not have,
   * such as one saved before the tool changed its icon, shows this one.
   */
  readonly icon?: string;

  /**
   * This type's tabs share one place in the tab row: the row shows only the
   * one shown last, and the tool lists the rest itself (in a view of its own).
   */
  readonly oneTab?: boolean;

  /** `false`: no ribbon row above this type's panes (the pane draws its own row). */
  readonly ribbon?: false;

  /** A + right after the last tab of every tab row, running `command` (a browser's New Tab). Goes when the tool stops. */
  readonly newTab?: { readonly title: string; readonly command: string; readonly icon?: string };
}

/**
 * Extended return value for {@link EditorProvider.createEditorPane}.
 *
 * Editors that own transient UI state (scroll position, selection, expanded
 * tree nodes, video playback time, etc.) should return this shape so the
 * workbench can save and restore that state across tab switches. The state
 * object is opaque to the workbench — pick whatever shape fits the editor.
 *
 * Mirrors Monaco's IEditor.saveViewState / restoreViewState.
 */
export interface EditorPaneHandle {
  /** Tear down the rendered editor content. */
  dispose(): void;

  /**
   * Capture the editor's current UI state for restoration on a later
   * remount. Called by the workbench immediately before the pane's DOM
   * is removed (tab switch, group move). Should be fast and synchronous.
   * Return `undefined` to skip caching.
   */
  saveViewState?(): unknown;

  /**
   * Restore UI state captured by an earlier {@link saveViewState} call.
   * Called by the workbench after the pane has been mounted, sized, and
   * `setInput` has completed — so DOM queries against the rendered tree
   * are safe at this point.
   */
  restoreViewState?(state: unknown): void;
}

/**
 * Options for opening an editor.
 */
export interface OpenEditorOptions {
  /** The editor type ID (must match a registered provider). */
  readonly typeId: string;
  /** Title shown in the editor tab. */
  readonly title: string;
  /** Optional icon identifier for the tab. */
  readonly icon?: string;
  /** Optional unique instance ID (for multiple editors of same type). */
  readonly instanceId?: string;
  /** Open beside the active editor (the group to its right, split when there is none); an editor already open elsewhere is shown where it is. */
  readonly side?: boolean;
  /**
   * Open in place of this open editor (its id): the new editor takes that
   * tab's spot and the old one closes, so a move (a page to its parent)
   * stays in one tab. An editor that is open already is shown instead.
   */
  readonly replace?: string;
}

// ─── The Parallx API ─────────────────────────────────────────────────────────

/**
 * The `parallx.views` API namespace.
 */
export namespace views {
  /**
   * Register a view provider for the given view ID.
   * The view must be declared in the tool's manifest `contributes.views`.
   */
  export function registerViewProvider(
    viewId: string,
    provider: ViewProvider,
    options?: ViewProviderOptions,
  ): IDisposable;

  /**
   * Set a badge on an activity bar icon for a view container.
   * Pass `undefined` to clear the badge.
   * VS Code reference: IActivity badge on CompositeBarActionViewItem
   */
  export function setBadge(
    containerId: string,
    badge: { count?: number; dot?: boolean } | undefined,
  ): void;

  /**
   * Hear the person's own press of a view container's icon in the activity
   * bar (a mouse, a finger, Enter or Space on it). It does not fire when the
   * column comes into view some other way: the app's start, a command, a
   * restored layout.
   */
  export function onDidPressContainer(containerId: string, listener: () => void): IDisposable;

  /**
   * Register a menu provider for the sidebar header ⋯ button.
   * The tool owns both the items and their execution — the workbench just renders.
   */
  export function setSidebarMenuProvider(
    containerId: string,
    provider: {
      getMenuItems(): { id: string; label: string; group?: string }[];
      executeAction(actionId: string): void;
    },
  ): void;
}

/**
 * The `parallx.ui` API namespace — shared UI performance helpers, so extension
 * panes throttle their hot paths the SAME way the built-in workbench does.
 */
export namespace ui {
  /**
   * A callback wrapped by {@link rafThrottle}. Invoking it schedules the wrapped
   * function to run once on the next animation frame with the latest arguments.
   */
  export interface RafThrottled<A extends unknown[]> {
    (...args: A): void;
    /** Cancel any pending frame. Call from your dispose/teardown. */
    dispose(): void;
    /** Run the pending invocation now (if any) and cancel the scheduled frame. */
    flush(): void;
  }

  /**
   * Coalesce a high-frequency callback (mousemove / scroll / resize / dragover)
   * into at most one invocation per animation frame, using the most recent
   * arguments. Route your editor page/pane hot-path handlers through this so
   * per-event forced layout (getBoundingClientRect / getComputedStyle) can't
   * pile up and jank the workbench.
   *
   * @example
   *   const onMove = parallx.ui.rafThrottle((e: MouseEvent) => reposition(e));
   *   el.addEventListener('mousemove', onMove);
   *   // on teardown: onMove.dispose();
   */
  export function rafThrottle<A extends unknown[]>(fn: (...args: A) => void): RafThrottled<A>;

  /** A callback wrapped by {@link debounce}. */
  export interface Debounced<A extends unknown[]> {
    (...args: A): void;
    /** Drop the pending call. Call from your dispose/teardown. */
    cancel(): void;
    /** Run the pending call now instead of waiting out the delay. */
    flush(): void;
    /** Whether a call is waiting. */
    readonly pending: boolean;
  }

  /**
   * Run `fn` once, `ms` after the last of a burst of calls, with the
   * arguments of that last call. For typing, saving and searching; use
   * {@link rafThrottle} for mouse and scroll handlers.
   */
  export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): Debounced<A>;

  /** Make text safe to put in HTML: `& < > " '` become entities; null is "". */
  export function escapeHtml(text: unknown): string;

  /** A byte count for people: "512 B", "1.5 KB", "12.3 MB", "1.25 GB". */
  export function formatBytes(bytes: number): string;

  /** Title Case: the first letter of each word goes up, the rest stays. */
  export function titleCase(text: string): string;

  /**
   * "just now", "5 minutes ago", "yesterday", "Aug 20" (`long`), or
   * "now", "5m ago", "3d ago" (`short`). Days turn over at midnight in the
   * app's Time Zone. Accepts a timestamp in ms, an ISO string, a database
   * timestamp or a Date.
   */
  export function formatRelativeTime(when: number | string | Date, style?: 'long' | 'short'): string;

  /** An option in a {@link createDropdown} dropdown. */
  export interface DropdownItem {
    readonly value: string;
    readonly label: string;
    /**
     * Optional colour chip rendered before the label, both in the list and on
     * the trigger once selected. For option sets whose colour carries meaning —
     * budget categories, calendar colours, tag palettes.
     */
    readonly color?: string;
  }

  /** Handle returned by {@link createDropdown}. */
  export interface DropdownHandle {
    /** The dropdown's root element (already appended to the container). */
    readonly element: HTMLElement;
    /** Currently selected value ('' when nothing is selected). */
    value: string;
    /**
     * Replace the option list (keeps the current value when still present).
     *
     * Pass `selected` to change items and value together — doing it as two
     * statements flashes the placeholder in between when the old value is not
     * in the new list.
     */
    setItems(items: readonly DropdownItem[], selected?: string): void;
    /** Subscribe to selection changes. */
    onDidChange(listener: (value: string) => void): { dispose(): void };
    focus(): void;
    setDisabled(disabled: boolean): void;
    dispose(): void;
  }

  /**
   * Create a themed single-select dropdown — the SAME `.ui-dropdown`
   * component the built-in workbench uses (keyboard navigation, ARIA,
   * theme tokens). Prefer this over a native `<select>`: the native
   * popup list is drawn by Chromium and cannot be themed.
   *
   * Use this rather than hand-rolling one. The open list is mounted in a
   * body-level fixed layer, so it works inside scrolling containers without
   * being clipped, flips above the trigger when space is tight, and scrolls
   * long option sets without dismissing itself — the three things every
   * hand-rolled replacement in this codebase has got wrong.
   */
  export function createDropdown(container: HTMLElement, options?: {
    readonly items?: readonly DropdownItem[];
    readonly selected?: string;
    readonly placeholder?: string;
    readonly ariaLabel?: string;
    readonly disabled?: boolean;
    /** With an id, the dropdown is one of the kit's controls: `ariaLabel` names it. */
    readonly id?: string;
    readonly hint?: string;
    /** Called with the value he picks. */
    readonly onChange?: (value: string) => void;
  }): DropdownHandle;

  /**
   * Render Markdown (+ KaTeX math: `$inline$` and `$$display$$`) into a
   * `.px-markdown` element — the shared compact renderer used for card
   * bodies, widget content, and discussion panels. Safe for
   * model-generated input: raw HTML is never interpreted.
   */
  export function renderMarkdown(markdown: string): HTMLElement;

  /**
   * Create THE AI button — the Parallx brand mark in an accent pill
   * (`.px-ai-btn`). Every "the assistant acts here" affordance uses this
   * one component so the AI has a single face across all surfaces.
   */
  export function createAiButton(container: HTMLElement, options: {
    readonly label: string;
    /** 24px variant for dense rows. */
    readonly compact?: boolean;
    readonly ariaLabel?: string;
    readonly title?: string;
  }): HTMLButtonElement;

  /** One entry of a context menu. */
  export interface ContextMenuItem {
    readonly label?: string;
    /** Registry icon id shown at the row's leading edge. */
    readonly icon?: string;
    readonly danger?: boolean;
    readonly disabled?: boolean;
    /** A divider between groups. */
    readonly separator?: boolean;
    /** Draws a mark; a menu with any checkable item reserves the mark column on every row. */
    readonly checked?: boolean;
    /** Tooltip on the row (a disabled item's reason, for instance). */
    readonly tooltip?: string;
    /** The shortcut shown at the row's trailing edge (e.g. "Ctrl+S"); display only. */
    readonly keybinding?: string;
    /** A child menu, opened on hover or click. */
    readonly submenu?: ReadonlyArray<ContextMenuItem>;
    /**
     * The menu stays open when this is chosen: one of several choices set
     * together (a model, then a size). A checked choice takes the mark from
     * the other checkable rows between the same separators; call `update` on
     * the returned handle when the choice changes what else the menu offers.
     */
    readonly keepOpen?: boolean;
    readonly onSelect?: () => void;
  }
  /** The open menu: `update` shows other items in place, `dispose` closes it. */
  export interface ContextMenuHandle {
    update(items: ReadonlyArray<ContextMenuItem>): void;
    dispose(): void;
  }
  /** Where a context menu opens: a point, a rect, or the element it belongs to. */
  export type ContextMenuAnchor = { readonly x: number; readonly y: number } | DOMRect | HTMLElement;
  export interface ContextMenuOptions {
    /** Runs once the menu has closed, whether by selection or dismissal. */
    readonly onClose?: () => void;
    /** Placement relative to a rect or element anchor. Default: below. */
    readonly anchorPosition?: 'below' | 'above' | 'right' | 'left';
  }
  /**
   * Show the workbench context menu at a point — the SAME `.context-menu`
   * the built-in surfaces use (keyboard navigation, submenus, viewport
   * clamping, click-outside dismiss). Prefer this over a hand-rolled menu.
   * `separator: true` entries draw a divider between groups.
   */
  export function showContextMenu(anchor: ContextMenuAnchor, items: ReadonlyArray<ContextMenuItem>, options?: ContextMenuOptions): ContextMenuHandle;

  // ── The chrome kit ──────────────────────────────────────────────────────
  // The workbench's own buttons, page header, empty state and section label.
  // Use these instead of styling your own: they follow the theme, the
  // control-height ladder (28 / 24), the radius and the type scale, and they
  // keep every tab looking like one app. Each appends to `container` when
  // one is given and returns the element.

  /** primary: the one main action of a view. secondary: other worded actions. ghost: toolbars and rows. danger: destructive. */
  export type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger';
  /**
   * What a control says about itself to the scene (the app's live list of
   * what is on screen, which the assistant and the probes read). An id is
   * stable within its surface ('budget.sync'); without one the control is
   * drawn but not listed.
   */
  export interface ControlDeclaration {
    readonly id?: string;
    /** One sentence more than the label, when the label is not enough. */
    readonly hint?: string;
  }
  export interface ButtonOptions extends ControlDeclaration {
    readonly label: string;
    /** Default 'secondary'. A view has at most one 'primary'. */
    readonly kind?: ButtonKind;
    /** 'md' 28px (default); 'sm' 24px for dense rows, panels and sidebars. */
    readonly size?: 'md' | 'sm';
    /** Icon id (see `icons`), drawn before the label. */
    readonly icon?: string;
    readonly title?: string;
    readonly disabled?: boolean;
    /** The command this button runs; with `onClick` too, the handler runs and the command is recorded. */
    readonly command?: string;
    readonly args?: readonly unknown[];
    readonly onClick?: (e: MouseEvent) => void;
  }
  export function createButton(container: HTMLElement | null, options: ButtonOptions): HTMLButtonElement;

  export interface IconButtonOptions extends ControlDeclaration {
    readonly icon: string;
    /** Required: the tooltip and aria-label are the button's only words. */
    readonly title: string;
    readonly size?: 'md' | 'sm';
    readonly disabled?: boolean;
    readonly command?: string;
    readonly args?: readonly unknown[];
    readonly onClick?: (e: MouseEvent) => void;
  }
  /** A toolbar action: icon only, tooltip required. */
  export function createIconButton(container: HTMLElement | null, options: IconButtonOptions): HTMLButtonElement;

  export interface Action {
    readonly label: string;
    readonly icon?: string;
    readonly title?: string;
    readonly disabled?: boolean;
    /** The action's id in the scene. */
    readonly id?: string;
    /** The command the action runs (recorded in the scene), with `args`. */
    readonly command?: string;
    readonly args?: readonly unknown[];
    /** Runs instead of `command` when both are given; optional when `command` is. */
    readonly onClick?: () => void;
  }
  export interface PageHeaderOptions {
    readonly title: string;
    /** A link above the title back to the page this one belongs to. */
    readonly back?: Action;
    readonly subtitle?: string;
    /** A tool's front page: the title in the larger display size. */
    readonly front?: boolean;
    /** The page's one main action. */
    readonly primary?: Action;
    /** Shown up to two; the rest move into the ⋯ menu automatically. */
    readonly secondary?: readonly Action[];
    /** Quiet icon buttons of one size, just before ⋯: each needs its `icon`; the label is its name. */
    readonly tools?: readonly Action[];
    /** Everything else, behind ⋯. */
    readonly more?: ReadonlyArray<ContextMenuItem>;
  }
  /** The header every tab uses: title left; one primary, two secondary and ⋯ right. */
  export function createPageHeader(container: HTMLElement | null, options: PageHeaderOptions): HTMLElement;

  export interface EmptyStateOptions {
    /** One sentence: what is missing. */
    readonly headline: string;
    /** One sentence: how it fills up. */
    readonly hint?: string;
    readonly icon?: string;
    /** The one way out of the empty state. */
    readonly action?: Action;
  }
  export function createEmptyState(container: HTMLElement | null, options: EmptyStateOptions): HTMLElement;

  /** A section label inside a page or sidebar: sentence case, never uppercase. */
  export function createSectionLabel(container: HTMLElement | null, text: string): HTMLElement;

  /**
   * A layout or text element around your controls (div, span, p, section,
   * header, footer, figure, figcaption, ul, ol, li, img, canvas, strong, em,
   * small): `createBlock(row, 'span', { className: 'x-name', text: name })`.
   * Not a control and never declared; a button, link or field comes from its
   * own kit function, and the block refuses those tags and on* attributes.
   */
  export function createBlock(container: HTMLElement | null, tag: string, options?: { readonly className?: string; readonly text?: string; readonly attrs?: Readonly<Record<string, string>> }): HTMLElement;

  /**
   * One choice from a grid of picture tiles (a portrait each) or colour swatches:
   * a radio group, arrow keys move between tiles, one tile in the tab order.
   * `rgb` is a colour as data (0..1 each), never a styling literal.
   */
  export function createChoiceGrid(container: HTMLElement | null, options: {
    readonly id: string;
    readonly label: string;
    readonly items: readonly { readonly value: string; readonly label: string; readonly image?: string; readonly rgb?: readonly [number, number, number] }[];
    readonly value?: string;
    readonly variant?: 'picture' | 'swatch';
    readonly onChange?: (value: string) => void;
  }): { readonly element: HTMLElement; value: string; setImage(value: string, image: string): void; dispose(): void };

  /** One part of a stacked bar. With `command` or `onClick` it is a button. */
  export interface StackedBarPart extends ControlDeclaration {
    readonly state: 'good' | 'middling' | 'poor' | 'rest';
    /** How many items are in this state; the part is as wide as its share. A part with nothing in it is not drawn. */
    readonly count: number;
    /** The part's own name: what a screen reader speaks when it is a button, and its tooltip unless `title` gives a shorter one. The tooltip shows to the mouse, to the keyboard's focus on the part, to a tap on a part that does nothing else and to a long press on one that acts. */
    readonly label: string;
    /** The tooltip, when the row it sits in already says whose bar it is. */
    readonly title?: string;
    readonly command?: string;
    readonly args?: readonly unknown[];
    readonly onClick?: (e: MouseEvent) => void;
  }

  /**
   * Counts in four states as one bar: green good, yellow middling, red poor,
   * and the rest (not worked yet) an outline; each state has a texture of
   * its own too (solid, hatched, ticked), so a bar reads without hue and
   * under forced colours. A legend's swatch is an element with class
   * `px-stacked-bar-key` and `data-state`. The parts keep that order
   * whatever order they are given in. `label` is the whole bar, spoken in
   * full ("Mack, Questions: 12 right, 3 partly, 2 wrong, 5 not yet").
   * `size: 'sm'` is a thin line for a list row and is never pressable.
   */
  export function createStackedBar(container: HTMLElement | null, options: {
    readonly label: string;
    readonly parts: readonly StackedBarPart[];
    readonly size?: 'md' | 'sm';
  }): { readonly element: HTMLElement; update(options: { readonly label: string; readonly parts: readonly StackedBarPart[]; readonly size?: 'md' | 'sm' }): void; dispose(): void };

  export interface FilterChipOptions extends ControlDeclaration {
    readonly label: string;
    /** Drawn after the label in a fainter tone. */
    readonly count?: number;
    readonly pressed?: boolean;
    readonly title?: string;
    /** Called with the new pressed state after a click. */
    readonly onToggle?: (pressed: boolean) => void;
  }
  export interface FilterChip {
    readonly element: HTMLButtonElement;
    pressed: boolean;
    setCount(count: number | undefined): void;
  }
  /** A filter chip: narrows a list; several can be on at once (aria-pressed). */
  export function createFilterChip(container: HTMLElement | null, options: FilterChipOptions): FilterChip;

  export interface SegmentedOptions extends ControlDeclaration {
    /**
     * `detail`: lines under a segment's label (a total, how it compares).
     * With them the segments are cards side by side, and each one's name
     * for a screen reader is its label and its lines.
     */
    readonly items: readonly { readonly value: string; readonly label: string; readonly detail?: readonly string[] }[];
    readonly value?: string;
    /** Required: the group's name for screen readers. */
    readonly ariaLabel: string;
    readonly onChange?: (value: string) => void;
  }
  export interface Segmented {
    readonly element: HTMLElement;
    value: string;
    dispose(): void;
  }
  /** A segmented switch: one choice of a few (a setting, a rating, Any / Starred). */
  export function createSegmented(container: HTMLElement | null, options: SegmentedOptions): Segmented;

  // ── The scene ──────────────────────────────────────────────
  // Your view or pane is already a surface (the app registers it with your
  // tool as owner). Declare a region of your own when it repeats (a card
  // per account) or floats (a popover), and declare controls the kit does
  // not draw. docs/SELF_DESCRIBING_UI_DESIGN.md has the rules.

  export type SceneState =
    | { readonly kind: 'pressed'; readonly value: boolean }
    | { readonly kind: 'enabled'; readonly value: boolean }
    | { readonly kind: 'value'; readonly value: string }
    | { readonly kind: 'number'; readonly value: number }
    | { readonly kind: 'selection'; readonly value: readonly string[]; readonly count: number };
  export type SceneControlKind = 'button' | 'iconButton' | 'chip' | 'segmented' | 'toggle' | 'input' | 'select' | 'slider' | 'tabs' | 'menu' | 'list' | 'tree';

  export interface SurfaceDeclaration {
    /** Stable: 'budget.account'. */
    readonly id: string;
    /** Your tool's short id (the last segment of the manifest id). */
    readonly owner: string;
    readonly label: string;
    /** Tells repeated copies apart: the account's id. */
    readonly instance?: string;
    readonly state?: () => SceneState;
  }
  export interface Surface {
    readonly element: HTMLElement;
    setInstance(instance: string | undefined): void;
    dispose(): void;
  }
  /** Marks `element` as a region of the scene; controls inside it list under it. */
  export function createSurface(element: HTMLElement, declaration: SurfaceDeclaration): Surface;

  export interface InPlaceDeclaration extends ControlDeclaration {
    readonly id: string;
    readonly label: string;
    /** Default 'button'. */
    readonly kind?: SceneControlKind;
    /** The command your own listener runs, recorded for the scene. */
    readonly command?: string;
    readonly state?: () => SceneState;
  }
  /** Declares a control you drew yourself. It keeps its DOM and listeners; this writes the id, a role and a label. */
  export function declareControl(element: HTMLElement, declaration: InPlaceDeclaration): IDisposable;

  /**
   * Lets the resize keys (View: Make Focused Area Wider, Narrower, Taller,
   * Shorter) move a divider you drew: while focus is inside `element`, they
   * call `resize` with a step in px (negative shrinks). Return true when it
   * changed, false at a limit, undefined when focus is on nothing it sizes
   * (the key then passes on to the divider around it).
   */
  export function registerKeyboardResize(element: HTMLElement, target: { readonly axis: 'width' | 'height'; resize(delta: number): boolean | undefined }): IDisposable;
  /**
   * A press that starts a drag, for a mouse, a pen or a finger: use it where
   * you would add a mousedown listener that begins a drag. The handler runs
   * for every kind of press; while a finger stays down, its moves and lift
   * reach your document mousemove and mouseup listeners. The element claims
   * the finger from scrolling, unless `scrolls` (a root that delegates to
   * handles which set touch-action: none themselves) or `hold` (on a surface
   * a finger scrolls: the finger holds still a moment before the drag starts,
   * and moving sooner scrolls). `capture` listens in the capture phase;
   * `pointerEvents`: the handler works with pointer events (capture,
   * pointermove), so every press arrives as its pointerdown.
   */
  export function onDragPress(element: HTMLElement, handler: (e: MouseEvent) => void, opts?: { scrolls?: boolean; hold?: boolean; capture?: boolean; pointerEvents?: boolean }): IDisposable;

  /**
   * What an element answers to beyond a click: whether a right click opens a
   * menu, whether a double click does something, whether it can be dragged.
   * For a tool that works the app on a person's behalf, which cannot find out
   * by trying. `own` leaves out what the row or list around it answers to.
   */
  export function gesturesOf(element: Element, own?: boolean): { readonly menu: boolean; readonly doubleClick: boolean; readonly drag: boolean };

  /** A thing in a drawing: a graph's node, a sheet's cells. `run` does it and answers true, or why it could not. */
  export interface DrawnThing { readonly name: string; readonly kind: string; readonly does: readonly string[]; readonly state?: readonly string[]; run(action: string, text: string): true | string | Promise<true | string> }
  /**
   * A surface you paint yourself (a canvas) is pixels to everything but the eye.
   * Say what it draws: `read` is asked when someone wants to know, and gives its
   * content in words, a line at a time, and the things in it with what they do
   * ('click' and, in `does`, 'double-click' or 'type'). What works the app for a person reads it.
   */
  export function describeDrawing(element: Element, read: () => { readonly words: readonly string[]; readonly things: readonly DrawnThing[] }): IDisposable;
  /** What the canvas (or the box round it) has drawn; null when it does not say. */
  export function drawingOf(element: Element): { readonly of: Element; readonly drawing: { readonly words: readonly string[]; readonly things: readonly DrawnThing[] } } | null;

  /**
   * A modal dialog keeps Tab inside it: past its last control focus goes round
   * to its first, and Shift+Tab from the first to the last. `listenOn` takes
   * the key (the dialog, or the backdrop round it); `within` holds the stops.
   * Dispose when the dialog closes.
   */
  export function keepTabInside(within: HTMLElement, listenOn?: HTMLElement): IDisposable;

  /**
   * The one mark for "where you are" in a tool's column (see
   * {@link places}): `aria-current="page"` and the shared `px-current`
   * look. Call it on the row of the place the tool's tab is on, and with
   * `false` on the others, from `places.onDidMove`.
   */
  export function markCurrent(element: HTMLElement, current: boolean): void;

  /**
   * Make an element (a column row, a card) a link to a place: Ctrl+click
   * (Cmd+click) opens the place in a tab of its own instead of what the
   * element does, and its context menu offers Open and Open in Its Own Tab.
   * `address` is a place's address (`places.addressOf`), or a function read
   * each time. With `menu: false` the element keeps a context menu of its
   * own (a row with its own actions) and only Ctrl+click is added.
   */
  export function bindPlaceLink(element: HTMLElement, address: string | (() => string), options?: { readonly menu?: boolean }): IDisposable;

  export interface ToggleOptions extends ControlDeclaration {
    readonly label: string;
    readonly checked?: boolean;
    readonly disabled?: boolean;
    readonly onChange?: (checked: boolean) => void;
  }
  export interface Toggle { readonly element: HTMLElement; checked: boolean; dispose(): void; }
  /** An on/off switch (role switch). */
  export function createToggle(container: HTMLElement | null, options: ToggleOptions): Toggle;

  export interface InputOptions extends ControlDeclaration {
    readonly label: string;
    readonly placeholder?: string;
    readonly value?: string;
    readonly type?: 'text' | 'password';
  }
  export interface Input { readonly element: HTMLElement; value: string; dispose(): void; }
  /** A single-line text field. */
  export function createInput(container: HTMLElement | null, options: InputOptions): Input;

  export interface SelectOptions extends ControlDeclaration {
    readonly label: string;
    readonly items: readonly { readonly value: string; readonly label: string }[];
    readonly value: string;
    readonly onChange: (value: string) => void;
  }
  export interface Select { readonly element: HTMLElement; value: string; dispose(): void; }
  /** One choice of many (role combobox). */
  export function createSelect(container: HTMLElement | null, options: SelectOptions): Select;

  export interface DateFieldOptions extends ControlDeclaration {
    readonly label: string;
    /** YYYY-MM-DD, or '' for none yet (the field shows `placeholder` and its value stays '' until a day is picked). */
    readonly value: string;
    /** Shown while no day is chosen: "Choose a date" when left out. */
    readonly placeholder?: string;
    /** YYYY-MM-DD: the day the month opens on while no day is chosen (today when left out). */
    readonly prefill?: string;
    readonly onChange?: (value: string) => void;
  }
  export interface DateField { readonly element: HTMLButtonElement; value: string; disabled: boolean; dispose(): void; }
  /**
   * A date: a button that shows it in words and opens the app's month grid
   * (arrows move a day or a week, Page Up and Down a month, Enter picks,
   * Escape closes, Today jumps). It is typed into as well: a digit typed on
   * the field opens it with the typed field (YYYY-MM-DD, Enter takes it)
   * holding what was typed. Never a raw `<input type="date">`.
   */
  export function createDateField(container: HTMLElement | null, options: DateFieldOptions): DateField;

  export interface NumberFieldOptions extends ControlDeclaration {
    readonly label: string;
    /** The number it opens with; null or left out: empty. */
    readonly value?: number | null;
    readonly min?: number;
    readonly max?: number;
    /** The arrow keys' step (default 1). */
    readonly step?: number;
    /** Drawn after the field ("min", "h"). */
    readonly unit?: string;
    readonly placeholder?: string;
    /** The number once it is taken (Enter, or leaving the field); null for an empty field. What is no number, or outside the bounds, is not taken. */
    readonly onChange?: (value: number | null) => void;
    /** On Enter, after onChange. */
    readonly onSubmit?: (value: number | null) => void;
  }
  export interface NumberField { readonly element: HTMLElement; readonly input: HTMLInputElement; value: number | null; focus(): void; dispose(): void; }
  /** A short field for one number, with its unit after it. */
  export function createNumberField(container: HTMLElement | null, options: NumberFieldOptions): NumberField;

  export interface ReorderOptions {
    /** The rows in their order now. */
    readonly rows: () => readonly HTMLElement[];
    /** The part of a row a drag starts from (its grip). */
    readonly handle?: (row: HTMLElement) => HTMLElement | null;
    /** A row's name, as it is said when it moves. */
    readonly nameOf: (row: HTMLElement) => string;
    /** Put the row at place `from` at place `to` (0 first): change the data, draw again, then call refresh(). */
    readonly onMove: (from: number, to: number) => void;
    /** Somewhere else a row can be let go (a day, a folder). Told while it is dragged (`drop` false, `e` null when the drag ends) and as it is let go; true: it went there, and its order stays. */
    readonly elsewhere?: (row: HTMLElement, e: MouseEvent | null, drop: boolean) => boolean;
  }
  export interface Reorder {
    /** "Move Up" and "Move Down" for the row's menu. */
    menuItems(row: HTMLElement): ContextMenuItem[];
    move(row: HTMLElement, by: -1 | 1): boolean;
    /** The rows were drawn again: their grips drag, and focus returns to the row that moved. */
    refresh(): void;
    dispose(): void;
  }
  /**
   * Rows a person can put in their own order by every route: a drag from the
   * grip (mouse, pen, finger), Alt+ArrowUp / Alt+ArrowDown on any control of
   * the row, and Move Up / Move Down in the row's menu. Each move is said to a
   * screen reader.
   */
  export function makeReorderable(list: HTMLElement, options: ReorderOptions): Reorder;

  export interface DayStripDay {
    /** What onChange gets (a date, say). */
    readonly value: string;
    /** The short name drawn ("Sat"). */
    readonly name: string;
    /** The figure beside it ("3 h", "Off"). */
    readonly figure: string;
    /** The small line under the bar. */
    readonly sub?: string;
    /** How full the bar is, 0 to 1. */
    readonly progress?: number;
    readonly off?: boolean;
    /** Today: aria-current="date" and its name underlined, whichever day is pressed (pressed is the day shown). */
    readonly today?: boolean;
    /** A day the person set himself: drawn with a pin. Say it in `label` too ("hours set by you"). */
    readonly pinned?: boolean;
    /** The whole day in words, for a screen reader ("Saturday 5 December, 3 h"). */
    readonly label: string;
  }
  export interface DayStrip { readonly element: HTMLElement; value: string; update(days: readonly DayStripDay[], value?: string): void; dispose(): void; }
  /** A row of day buttons, one pressed; the arrow keys move along it. */
  export function createDayStrip(container: HTMLElement | null, options: {
    readonly id: string;
    readonly label: string;
    readonly days: readonly DayStripDay[];
    readonly value?: string;
    readonly onChange?: (value: string) => void;
  }): DayStrip;

  /** A line or card that opens when chosen: a button whose content is your own cells (createBlock 'span's). Rows of a long list leave `id` out. */
  export function createRecord(container: HTMLElement | null, options: {
    readonly id?: string | null; readonly label: string; readonly title?: string; readonly className?: string;
    readonly command?: string; readonly args?: readonly unknown[]; readonly onOpen?: () => void;
  }): HTMLButtonElement;
  export interface Sort { readonly by: string; readonly way: 'asc' | 'desc' }
  /** A table's column names, each of which sorts; a second press turns it round. `first`: the way it starts; `says`: a rising and a falling sort in words; `end`: set to the right. */
  export function createSortHeadings(container: HTMLElement | null, options: {
    readonly id: string; readonly value: Sort; readonly className?: string; readonly onChange: (sort: Sort) => void;
    readonly columns: readonly { readonly id: string; readonly label: string; readonly first?: 'asc' | 'desc'; readonly says?: readonly [string, string]; readonly end?: boolean }[];
  }): { readonly element: HTMLElement; value: Sort; dispose(): void };

  export interface SizeEdge { readonly element: HTMLElement; refresh(): void; dispose(): void; }
  /**
   * The bottom edge of something whose height the person sets: a separator in the Tab order, dragged with a mouse,
   * a finger or a pen, or stepped with ArrowDown and ArrowUp (Home and End: the least and the most). `container`
   * is positioned; the edge lies across its bottom border. `onPreview` is each height a drag passes, `onChange`
   * the one to keep. While dragged, `surface` (default: the container) has the class `px-size-edge-dragging`.
   */
  export function createSizeEdge(container: HTMLElement | null, options: {
    readonly id?: string | null;
    readonly label: string;
    readonly min: number;
    readonly max: number;
    readonly step?: number;
    readonly value: () => number;
    readonly enabled?: () => boolean;
    readonly onPreview?: (height: number) => void;
    readonly onChange: (height: number) => void;
    readonly onDragEnd?: () => void;
    readonly surface?: HTMLElement;
  }): SizeEdge;

  export interface FigureButton { readonly element: HTMLButtonElement; setFigure(figure: string, figureLabel?: string): void; }
  /** A button with a figure after its words ("Guide  p. 11 of 31"), led by an icon. `figureLabel` is the figure in full, for a screen reader. */
  export function createFigureButton(container: HTMLElement | null, options: ButtonOptions & { readonly icon: string; readonly figure?: string; readonly figureLabel?: string }): FigureButton;

  export interface SliderOptions extends ControlDeclaration {
    readonly label: string;
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    readonly value?: number;
    readonly disabled?: boolean;
    readonly onChange?: (value: number) => void;
    /** When a move ends (the thumb let go, a key press done): save or record an undo step here. */
    readonly onCommit?: (value: number) => void;
  }
  /** setValue moves the thumb from code (a loaded value, a reset) without firing onChange or onCommit. */
  export interface Slider { readonly element: HTMLElement; readonly value: number; setValue(value: number): void; dispose(): void; }
  /** A number on a range (role slider). */
  export function createSlider(container: HTMLElement | null, options: SliderOptions): Slider;

  export interface TabsOptions extends ControlDeclaration {
    readonly label: string;
    readonly items?: readonly { readonly id: string; readonly label: string; readonly icon?: string }[];
    readonly active?: string;
    readonly onSelect?: (id: string) => void;
  }
  export interface Tabs { readonly element: HTMLElement; readonly selected: string | undefined; dispose(): void; }
  /** A row of tabs (role tablist). */
  export function createTabs(container: HTMLElement | null, options: TabsOptions): Tabs;

  /** The context menu, open and in the scene as a menu until it closes. */
  export function createMenu(anchor: ContextMenuAnchor, options: ControlDeclaration & { readonly label: string; readonly items: ReadonlyArray<ContextMenuItem>; readonly menu?: ContextMenuOptions }): ContextMenuHandle;

  export interface ListOptions extends ControlDeclaration {
    readonly label: string;
    /** The row elements, read when the state is asked for. */
    readonly rows: () => readonly HTMLElement[];
    /** The selected rows' ids, read when the state is asked for. */
    readonly selected: () => readonly string[];
  }
  export interface List { readonly element: HTMLElement; readonly selected: readonly string[]; dispose(): void; }
  /** A list you render yourself, in the scene as one entry with a selection; rows are never entries. */
  export function createList(element: HTMLElement, options: ListOptions): List;
  /** As createList, with role tree. */
  export function createTree(element: HTMLElement, options: ListOptions): List;
  /** A dynamic value as an id segment: lower case, words joined by dashes ('Match Case' is 'match-case'; empty is 'none'). */
  export function sceneSlug(value: string): string;

  export interface DialogAction {
    /** What it does, Title Case: "Replan", "Add Break". */
    readonly label: string;
    /** Registry icon id: the button leads with it. */
    readonly icon: string;
    /** Default 'primary'. */
    readonly kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
    /** The command the button runs (one of yours). It closes the dialog (`close()`) when it has done the thing, and leaves it open when the form is not yet right. */
    readonly command: string;
    readonly args?: readonly unknown[];
  }
  export interface DialogOptions {
    /** Stable id of the dialog: its buttons are '<id>.confirm' and '<id>.cancel'. */
    readonly id: string;
    /** Its heading, and its name for a screen reader. */
    readonly title: string;
    /** One or two sentences under the heading. */
    readonly description?: string;
    /** The button that does the thing. Left out: the dialog only says something, and its one button closes it. */
    readonly primary?: DialogAction;
    /** The other button's words. Default 'Cancel' ('Close' with no primary). */
    readonly cancelLabel?: string;
    /** Told once, however it closed. */
    readonly onClose?: () => void;
    /** Fields he fills in: a press outside does not close it, so the form is not lost (Cancel and Escape still close it). */
    readonly form?: boolean;
    /** Room for more than a few fields: a form with a preview under it. */
    readonly wide?: boolean;
  }
  export interface Dialog {
    readonly element: HTMLElement;
    /** Where the tool puts what the dialog shows: a list, fields. */
    readonly body: HTMLElement;
    readonly open: boolean;
    /** Closes it without doing anything. Safe to call twice. */
    close(): void;
  }
  /**
   * A dialog over the window: a preview to confirm before something changes,
   * or a few fields. A modal to a screen reader, Tab stays inside it, Escape
   * and a press outside (not for a `form`) close it without doing anything, and the focus goes
   * back to what opened it. One at a time. Its main button runs your command;
   * Cancel closes it. Fill `body` with kit controls right after the call;
   * the focus goes to its first field, else to its main button.
   */
  export function showDialog(options: DialogOptions): Dialog;

  export interface UndoToastOptions {
    /** What happened, in a few words: "Widget removed". */
    readonly message: string;
    /** The way back. Runs once, when Undo is pressed. */
    readonly undo: () => Promise<void> | void;
    /** How long it shows, in ms, not counting time paused (pointer on it, focus in it). Default 8000. */
    readonly timeoutMs?: number;
    /** Told when the undo throws or rejects. Default: a console warning. */
    readonly onError?: (err: unknown) => void;
  }
  export interface UndoToast { readonly element: HTMLElement; dismiss(): void; }
  /**
   * After something is removed and a way back exists: a toast at the bottom
   * of the window with the message and Undo. One at a time (a new one
   * replaces the old, whose Undo is gone); it never takes focus, is read by
   * a screen reader, and closes on Escape from inside.
   */
  export function showUndoToast(options: UndoToastOptions): UndoToast;
}

/**
 * The `parallx.keybindings` API namespace.
 *
 * Register keybindings into the SAME single dispatcher the built-in workbench
 * uses. Prefer this (or manifest `contributes.keybindings`) over attaching your
 * own `document` keydown listener — that path leads to cross-surface conflicts
 * (one surface's capture handler swallowing another's keys). Scope a binding
 * with a `when` clause so it only fires when your surface is focused, e.g.
 * `when: "activeEditor == 'my-editor'"` or `when: "focusedView == 'my-view'"`.
 */
export namespace keybindings {
  /**
   * Bind `key` (e.g. 'Ctrl+B', 'ArrowLeft') to a registered command, optionally
   * gated by a `when`-clause. Returns a disposable that removes the binding.
   * Reserved core shortcuts (e.g. the Command Palette) cannot be re-pointed.
   */
  export function register(key: string, commandId: string, when?: string): IDisposable;
}

/**
 * The `parallx.commands` API namespace.
 */
export namespace commands {
  /**
   * Register a command handler.
   * The command should be declared in the tool's manifest `contributes.commands`.
   */
  export function registerCommand(id: string, handler: CommandHandler): IDisposable;

  /**
   * Execute a command by ID.
   */
  export function executeCommand<T = unknown>(id: string, ...args: unknown[]): Promise<T>;

  /**
   * Get all registered command IDs.
   */
  export function getCommands(): Promise<string[]>;
}

/**
 * A progress provider, as the core's seam takes it (src/services/progressProviders.ts).
 * It has no namespace of its own: a tool reaches the live registry with
 * `commands.executeCommand('progress.getRegistry')`, which returns
 * `{ register(provider): IDisposable, list(), onDidChange }`.
 * The extension authoring guide (its progress providers section) has the rules.
 */
export interface ProgressProvider {
  readonly id: string;
  /** The kind of item it counts, plural, as a heading; a reader's door is labelled with it. */
  readonly displayName: string;
  readonly toolId: string;
  readonly words: Readonly<Record<'good' | 'middling' | 'poor' | 'rest', string>>;
  groups(): Promise<ProgressGroup[]> | ProgressGroup[];
  onDidChange(listener: () => void): IDisposable;
  count?(groups: readonly string[]): Promise<Omit<ProgressGroup, 'group' | 'label'>> | Omit<ProgressGroup, 'group' | 'label'>;
  readonly workKinds?: readonly ('problems' | 'cards' | 'quiz' | 'exam')[];
  open?(groups: readonly string[], state: 'good' | 'middling' | 'poor' | 'rest'): Promise<boolean>;
  /** Open a plan's task, or a door's work ('items', 'new', 'saved'), where it is done; false when it is not yours. */
  openWork?(work: ProgressWork): Promise<boolean>;
  /** How much of these groups there is, in the tool's own words ("2 due · 1 new of 4"); '' for nothing to say. */
  figure?(groups: readonly string[]): Promise<string>;
  /** The names of the whole practice exams you hold ('exam' in `workKinds`); a reader opens one with openWork({ what: 'exam', title, minutes }). */
  exams?(): Promise<readonly string[]>;
  /** What the tool keeps by name for these groups (a quiz saved to one paper), each opened by openWork({ what: 'saved', id }). */
  saved?(groups: readonly string[]): Promise<{ id: string; label: string; detail?: string; done: boolean }[]>;
  /** The action, in your words and Title Case, that starts something new on a door's groups (openWork({ what: 'new' })): "New Quiz". */
  readonly newLabel?: string;
  /** What one saved thing is called on the button that opens it, beside the door: "Quiz". Without it, the thing's own name. */
  readonly savedLabel?: string;
  /** Take new items another tool made into a collection of yours named `into` (made when missing); resolve how many were taken. Handed only to a provider that names their kind in `workKinds`. */
  addItems?(into: string, items: readonly { readonly prompt: string; readonly answer: string; readonly tags?: readonly string[]; readonly [more: string]: unknown }[]): Promise<number>;
  /** Where `addItems` puts them, as a person reads it after "to": "My Decks". */
  readonly addLabel?: string;
  /** The series of quizzes you made ('quiz' in `workKinds`): how many, and how many items one holds; null when none. A reader lays that many on its days and opens the k-th with `openWork({ what: 'quiz', index: k, of })`. */
  series?(): Promise<{ readonly of: number; readonly items: number } | null>;
}

/** One group of a provider's items with its counts; the rest is `total` minus the three. */
export interface ProgressGroup {
  readonly group: string;
  readonly label: string;
  readonly total: number;
  readonly good: number;
  readonly middling: number;
  readonly poor: number;
}

/** A piece of work a reader asks a provider to open. */
export interface ProgressWork {
  /** A plan's task ('problems', 'cards', 'quiz'), or from a door: 'items' (the groups' items, the tool's own way), 'new' (new work on them, kept as theirs), 'saved' (the thing `saved` named `id`). */
  readonly what: 'problems' | 'cards' | 'quiz' | 'exam' | 'items' | 'new' | 'saved';
  readonly groups?: readonly string[];
  /** 'saved' only. */
  readonly id?: string;
  readonly from?: number;
  readonly to?: number;
  readonly count?: number;
  readonly state?: 'good' | 'middling' | 'poor' | 'rest';
  readonly index?: number;
  readonly of?: number;
  readonly title?: string;
  /** 'problems' only: items you choose, `count` at most: never worked ('new'), kept by the person ('starred'), time to come back to ('due'). */
  readonly pick?: 'new' | 'starred' | 'due';
  /** With `pick`: only items carrying this tag. */
  readonly tag?: string;
  /** 'exam' only: the minutes on its clock. */
  readonly minutes?: number;
  /** The reader's own name for this work: keep what you opened for it, and open the same items again for the same key. */
  readonly key?: string;
}

/**
 * The calendar seam, as the core takes it (src/services/calendarSources.ts).
 * No namespace of its own: a tool reaches the live registry with
 * `commands.executeCommand('calendar.getRegistry')`. A calendar tool
 * registers a source; a tool with days of its own reads busy time and puts
 * its days as entries (replace-all, by sourceId) under its owner id, shown
 * while its opener is registered. The extension authoring guide (its
 * calendar sources section) has the rules.
 */
export interface CalendarRegistry {
  registerSource(source: CalendarSource): IDisposable;
  hasSource(): boolean;
  /** Every event over the stretch (never cut short), or only those the filter wants. */
  listBusy(fromMs: number, toMs: number, filter?: CalendarBusyFilter): Promise<CalendarBusy[]>;
  listCalendars(): Promise<{ id: string; name: string; color?: string; owner?: string }[]>;
  putEntries(owner: string, entries: readonly CalendarEntry[]): Promise<void>;
  registerOpener(owner: string, opener: { label: string; open(sourceId: string): Promise<boolean> }): IDisposable;
  getOpener(owner: string): { label: string; open(sourceId: string): Promise<boolean> } | undefined;
  listOpeners(): string[];
  onDidChange(listener: () => void): IDisposable;
  /** Your counts by day, shown as badges on the days of whatever calendar runs; one provider to an id. */
  registerDayLoadProvider(provider: CalendarDayLoadProvider): IDisposable;
  listDayLoadProviders(): readonly CalendarDayLoadProvider[];
  /** A day-load provider came, went, or says its counts changed. */
  onDidChangeDayLoads(listener: () => void): IDisposable;
}

/** A tool's counts by day for a calendar's badges: only days with a count above 0; `dayStartMs` is the day's local midnight, `label` what is counted ("reviews due"). */
export interface CalendarDayLoadProvider {
  readonly id: string;
  getDayLoads(fromMs: number, toMs: number): Promise<readonly { readonly dayStartMs: number; readonly count: number; readonly label: string }[]>;
  onDidChange?(listener: () => void): IDisposable;
}

/** An event of the calendar; `owner` is set on another tool's entry. */
export interface CalendarBusy {
  readonly id: string;
  readonly title: string;
  readonly startAt: number;
  readonly endAt: number;
  readonly allDay: boolean;
  readonly calendarId: string;
  readonly owner?: string;
}

/** Which busy events a reader wants; a source filters by it before any limit of its own. */
export interface CalendarBusyFilter {
  /** Only events of these calendars (an empty list matches none). */
  readonly calendarIds?: readonly string[];
  /** Only all-day events. */
  readonly allDayOnly?: boolean;
  /** Not the entries this owner put. */
  readonly exceptOwner?: string;
}

/** One of a tool's own days put in the calendar; `sourceId` is the tool's own key. */
export interface CalendarEntry {
  readonly sourceId: string;
  readonly title: string;
  readonly startAt: number;
  readonly endAt: number;
  readonly allDay?: boolean;
  readonly description?: string;
}

/** A calendar tool, while it runs. */
export interface CalendarSource {
  readonly id: string;
  readonly name: string;
  /** Every event of the stretch the filter wants: filtered in the source's own query, never capped. */
  listBusy(fromMs: number, toMs: number, filter?: CalendarBusyFilter): Promise<readonly CalendarBusy[]>;
  listCalendars(): Promise<readonly { id: string; name: string; color?: string; owner?: string }[]>;
  putEntries(owner: string, label: string, entries: readonly CalendarEntry[]): Promise<void>;
  onDidChange(listener: () => void): IDisposable;
}

/**
 * Alignment for status bar items.
 */
export enum StatusBarAlignment {
  Left = 1,
  Right = 2,
}

/**
 * A status bar item that can be shown/hidden and updated.
 * VS Code reference: `vscode.StatusBarItem`.
 */
export interface StatusBarItem extends IDisposable {
  /** The alignment of this item. */
  readonly alignment: StatusBarAlignment;
  /** The priority. Higher = closer to the edge. */
  readonly priority: number;
  /** The text to show. Supports `$(icon-name)` placeholders. */
  text: string;
  /** The tooltip text. */
  tooltip: string | undefined;
  /** A command to execute on click. */
  command: string | undefined;
  /** Name used in the status bar context menu. */
  name: string | undefined;
  /** Show this item. */
  show(): void;
  /** Hide this item. */
  hide(): void;
}

/**
 * The `parallx.window` API namespace.
 */
/** A place to write in for the person. What stood there before is never touched. */
export interface TextPlace {
  /** What the tool has written here, as it stands now; something else means the person took over. */
  getText(): string;
  /** Replace what the tool has written here. */
  setText(text: string): void;
  /** A space has to come before the first word. */
  readonly spaceFirst: boolean;
  /** Show how loud the person speaks, 0 to 1. */
  level?(level: number): void;
  /** Done; the words stay. */
  end(): void;
}

export namespace window {
  /**
   * Where the person is writing now, for a tool that writes for them: a page
   * at its cursor, or any text field. Undefined when nobody is writing, and
   * for the chat box, which has `chat.currentInput()`.
   */
  export function currentTextPlace(): TextPlace | undefined;

  /**
   * Show an information message with optional action buttons.
   */
  export function showInformationMessage(message: string, ...actions: MessageAction[]): Promise<MessageAction | undefined>;

  /**
   * Show a warning message with optional action buttons.
   */
  export function showWarningMessage(message: string, ...actions: MessageAction[]): Promise<MessageAction | undefined>;

  /**
   * Show an error message with optional action buttons.
   */
  export function showErrorMessage(message: string, ...actions: MessageAction[]): Promise<MessageAction | undefined>;

  /**
   * Show an input box for text input.
   */
  export function showInputBox(options?: InputBoxOptions): Promise<string | undefined>;

  /**
   * Show a quick pick for item selection.
   */
  export function showQuickPick(items: QuickPickItem[], options?: QuickPickOptions): Promise<QuickPickItem | QuickPickItem[] | undefined>;

  /**
   * Show a centered confirm modal (Esc/backdrop cancels, Enter confirms).
   * `danger: true` styles the confirm button destructively and focuses the
   * safe button. Resolves true only if the user confirmed. Prefer this over
   * a warning toast for destructive actions (deleting a deck, a file…).
   */
  export function showConfirmModal(options: {
    message: string;
    detail?: string;
    confirmLabel?: string;
    /** Pass `null` to hide the cancel button. */
    cancelLabel?: string | null;
    danger?: boolean;
  }): Promise<boolean>;

  /**
   * Create a named output channel.
   */
  export function createOutputChannel(name: string): OutputChannel;

  /**
   * Create a status bar item.
   * VS Code reference: `vscode.window.createStatusBarItem()`.
   *
   * @param alignment Optional alignment (default: Left).
   * @param priority Optional priority (default: 0). Higher = closer to edge.
   */
  export function createStatusBarItem(alignment?: StatusBarAlignment, priority?: number): StatusBarItem;

  /**
   * The currently active color theme.
   * VS Code reference: `vscode.window.activeColorTheme`.
   */
  export const activeColorTheme: ColorTheme;

  /**
   * Event that fires when the active color theme changes.
   * VS Code reference: `vscode.window.onDidChangeActiveColorTheme`.
   */
  export const onDidChangeActiveColorTheme: Event<ColorTheme>;
}

/**
 * The `parallx.context` API namespace.
 */
export namespace context {
  /**
   * Create a context key with a default value.
   * The key is scoped to the calling tool.
   */
  export function createContextKey<T extends string | number | boolean | undefined>(
    name: string,
    defaultValue: T,
  ): ContextKey<T>;

  /**
   * Get the current value of a context key.
   */
  export function getContextValue(name: string): string | number | boolean | undefined;
}

/**
 * The `parallx.workspace` API namespace.
 */
export namespace workspace {
  /**
   * Get a configuration object scoped to the tool's section.
   */
  export function getConfiguration(section?: string): Configuration;

  /**
   * Event that fires when configuration changes.
   */
  export const onDidChangeConfiguration: Event<ConfigurationChangeEvent>;

  /**
   * The workspace folders currently open.
   * `undefined` if no workspace is open (never happens in Parallx — returns empty array).
   */
  export const workspaceFolders: readonly WorkspaceFolder[] | undefined;

  /**
   * Get the workspace folder that contains the given URI.
   * Returns `undefined` if the URI is not within any workspace folder.
   */
  export function getWorkspaceFolder(uri: string): WorkspaceFolder | undefined;

  /**
   * Event that fires when workspace folders are added or removed.
   */
  export const onDidChangeWorkspaceFolders: Event<WorkspaceFoldersChangeEvent>;

  /**
   * Event that fires when the active workspace changes (e.g. the user
   * opens a different folder or switches workspaces).
   *
   * This is the **primary signal** for workspace transitions.  When it
   * fires, tools should:
   *   1. Cancel any in-flight work from the old workspace
   *   2. Clear in-memory caches and stale data
   *   3. Reload data from the new workspace context
   *
   * The payload contains the new workspace identity (`id` and `name`).
   * `undefined` means no workspace is active.
   */
  export const onDidChangeWorkspace: Event<WorkspaceChangeInfo | undefined>;

  /**
   * The workspace display name (first folder name, or workspace identity name).
   */
  export const name: string | undefined;

  // ── Canvas Pages ──

  /**
   * Read-only metadata for a canvas page.
   * Does not include content — only lightweight fields for enumeration and display.
   */
  export interface CanvasPageInfo {
    readonly id: string;
    readonly parentId: string | null;
    readonly title: string;
    readonly icon: string | null;
    readonly isFavorited: boolean;
    readonly isArchived: boolean;
    readonly createdAt: string;
    readonly updatedAt: string;
  }

  /**
   * A canvas page with its children assembled into a tree.
   */
  export interface CanvasPageTreeNode extends CanvasPageInfo {
    readonly children: CanvasPageTreeNode[];
  }

  /**
   * Event payload when a canvas page changes.
   */
  export interface CanvasPageChangeEvent {
    readonly kind: 'Created' | 'Updated' | 'Deleted' | 'Moved' | 'Reordered';
    readonly pageId: string;
    readonly page?: CanvasPageInfo;
  }

  /**
   * Get all non-archived root-level canvas pages.
   * Returns an empty array if the canvas tool is not active.
   */
  export function getCanvasPages(): Promise<CanvasPageInfo[]>;

  /**
   * Get the full canvas page tree (hierarchical, non-archived pages).
   * Returns an empty array if the canvas tool is not active.
   */
  export function getCanvasPageTree(): Promise<CanvasPageTreeNode[]>;

  /**
   * Event that fires when a canvas page is created, updated, deleted, moved, or reordered.
   * Does not fire if the canvas tool is not active.
   */
  export const onDidChangeCanvasPages: Event<CanvasPageChangeEvent>;

  // ── Files ──

  /** One file of the workspace, as `listFiles` gives it. */
  export interface WorkspaceFileInfo {
    /** Its file:// URI (what `editors.openFileEditor` and `workspace.fs` take). */
    readonly uri: string;
    /** Its name with its extension. */
    readonly name: string;
    /** Its path from its workspace folder, forward slashes: "Readings/Week 1/Mack 1993.pdf". */
    readonly relativePath: string;
    /** The name of the workspace folder it is in. */
    readonly folder: string;
  }

  /**
   * Every file in the workspace's folders, for a picker over "any file".
   * Machinery folders (node_modules, .git, venv, caches) and hidden folders
   * (a name starting with a dot, the app's own .parallx among them) are left
   * out. At most `maxFiles` (20,000 when not given). Each call reads the disk.
   */
  export function listFiles(maxFiles?: number): Promise<WorkspaceFileInfo[]>;

  /**
   * Fires after the app moved or renamed a file or folder: the Explorer's
   * Rename, cut and paste or drag, or a tool's `workspace.fs.rename`. `from`
   * and `to` are file:// URIs; for a folder, everything under it moved with
   * it. A move made outside the app is seen only as a delete and a create
   * (`onDidFilesChange`). Use it to keep a link to a file the person moved.
   */
  export const onDidMoveFiles: Event<readonly { readonly from: string; readonly to: string }[]>;
}

/**
 * Descriptor for an open editor, returned by `editors.openEditors`.
 */
export interface OpenEditorDescriptor {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly isDirty: boolean;
  readonly isActive: boolean;
  readonly groupId: string;
  /** It is the editor in front in its group: with the window showing, what a person sees there. Several can be, one per group. */
  readonly isShowing: boolean;
  /** The kind of editor ('parallx.editor.pdf', a tool's own type). */
  readonly typeId: string;
  /** The file it shows, when it shows one. */
  readonly filePath?: string;
  /** Its live word ("p. 214", "24 due"), when its editor set one with `setEditorStatus`. */
  readonly status?: string;
  /**
   * Where the reader is: the page in front and how many there are, when the
   * editor reports it (the PDF viewer does, as the pages turn; a tool's
   * editor with `setEditorPosition`). An editor with no pages has none.
   * A change fires `onDidChangeOpenEditors`.
   */
  readonly position?: { readonly page: number; readonly pages: number };
}

/** A bar placed over an open editor with `editors.createEditorBar`. */
export interface EditorBar extends IDisposable {
  /** The bar: a region named by your label. Fill it with kit controls (`ui.createButton`, `ui.createBlock`). */
  readonly element: HTMLElement;
  /** Fires once, when the editor it is over closes everywhere; the bar is gone by then. */
  readonly onDidClose: Event<void>;
}

/**
 * The `parallx.editors` API namespace.
 */
export namespace editors {
  /**
   * Register an editor provider for a given type ID.
   * Tools use this to render custom content in editor tabs.
   */
  export function registerEditorProvider(typeId: string, provider: EditorProvider): IDisposable;

  /**
   * Claim file extensions for one of this tool's editor types (registered
   * first with `registerEditorProvider`). While the tool runs, a file with
   * one of them opens in that editor from the Explorer, Quick Open, a link
   * or `openFileEditor`. The pane's input carries `instanceId` = `file:`
   * followed by the file's path. With the tool off, the file opens as the
   * app would open it without the tool.
   */
  export function registerFileEditor(typeId: string, options: { extensions: readonly string[]; iconHtml?: string }): IDisposable;

  /**
   * Say how this tool's own file type reads as text. While the tool runs,
   * Find in Files, the knowledge index and the chat's file tools read a file
   * with one of the extensions through `read`: it is given the file's raw
   * content and its path, and returns the text a person would read, as
   * Markdown (a `## ` heading per part helps the index), or undefined when
   * the content is not that kind of file. With the tool off the file reads
   * as its bytes again and the index drops what `read` gave it.
   */
  export function registerFileTextReader(options: { extensions: readonly string[]; read(content: string, path: string): string | undefined | Promise<string | undefined> }): IDisposable;

  /**
   * Open an editor in the active editor group.
   */
  export function openEditor(options: OpenEditorOptions): Promise<void>;

  /**
   * Close an editor by its ID across all groups.
   * Returns true if an editor was found and closed.
   */
  export function closeEditor(editorId: string): Promise<boolean>;

  /**
   * Set or clear the live word of one of your own open editors: a few
   * characters that say where it stands ("p. 214", "24 due", "3 of 12"),
   * shown beside it where open editors are listed. Name the editor by the
   * id its pane was given, or by the type and instance you opened it with.
   * Returns false when that editor is not open. Pass undefined to clear.
   */
  export function setEditorStatus(editor: string | { typeId: string; instanceId: string }, status: string | undefined): boolean;

  /**
   * Set or clear where the reader is in one of your own open editors that
   * has pages ({ page, pages }, whole numbers from 1): it shows in its
   * descriptor's `position`. Report it as the reader moves, not more than a
   * few times a second. Returns false when that editor is not open.
   */
  export function setEditorPosition(editor: string | { typeId: string; instanceId: string }, position: { page: number; pages: number } | undefined): boolean;

  /**
   * Place a bar over an open editor (yours, another tool's or the core's, by
   * the `id` of its descriptor in `openEditors`): a line above that editor,
   * under its tab, shown while it is in front of its group and hidden while
   * another tab is. For work that goes along with what is open (a session's
   * timer over the paper being read). The bar goes when that editor closes
   * everywhere (`onDidClose` fires), when you dispose it, and when your tool
   * is turned off. Returns undefined when no editor with that id is open.
   */
  export function createEditorBar(editorId: string, options: { label: string }): EditorBar | undefined;

  /**
   * Update the display title for an already-open editor input by id.
   */
  export function setEditorTitle(inputId: string, title: string): boolean;


  /**
   * Where to take the reader when a file opens. Each editor uses what applies
   * to it: the PDF viewer `page` (1 = first page of the file) and `quote`
   * (found and highlighted), the text and code editors `line`/`endLine`, the
   * spreadsheet viewer `sheet` and `cell` (A1 style, e.g. `B206`).
   */
  export interface FileRevealTarget {
    readonly page?: number;
    readonly quote?: string;
    readonly line?: number;
    readonly endLine?: number;
    readonly sheet?: string;
    readonly cell?: string;
  }

  /**
   * Open a file in the editor registered for its type.
   *
   * @param uri  File URI string (e.g. `file:///path/to/file.txt` or an fsPath).
   *             Use `untitled://` for a new untitled document.
   * @param options  Optional editor open options. `reveal` opens the file at
   *             a spot; it is applied once the file has loaded. `side` opens
   *             it beside the active editor (the group to its right, split
   *             when there is none); a file already open is shown where it is.
   */
  export function openFileEditor(uri: string, options?: { pinned?: boolean; reveal?: FileRevealTarget; side?: boolean }): Promise<void>;

  /**
   * Descriptors for all currently open editors across all groups.
   * Refreshed on each access. Use `onDidChangeOpenEditors` to react to changes.
   */
  export const openEditors: readonly OpenEditorDescriptor[];

  /**
   * Event that fires when the set of open editors changes
   * (open, close, active change, dirty state change, pin/unpin).
   */
  export const onDidChangeOpenEditors: Event<void>;
}

// ─── Links ─────────────────────────────────────────────────────────────

/**
 * A parsed `parallx://` URI, passed to a {@link LinkKindHandler}.
 */
export interface ParsedLink {
  readonly raw: string;
  readonly segment: string;
  readonly pathSegments: readonly string[];
  readonly params: Readonly<Record<string, string>>;
  readonly kind: string | undefined;
}

/** Context passed to a handler when a link is opened. */
export interface LinkResolveContext {
  readonly source?: string;
}

/** Title/icon returned by a kind's {@link LinkKindHandler.resolveMetadata}. */
export interface LinkMetadata {
  readonly title: string;
  /**
   * Registry icon id (e.g. `'file-text'`, `'layers'`) — resolved through the
   * Parallx Lucide registry by every chip renderer. System UI never uses
   * emoji; renderers fall back to raw text only for unknown ids.
   */
  readonly icon?: string;
}

/** Per-kind handler within a {@link LinkContract}. */
export interface LinkKindHandler {
  /** Template shown to the AI, e.g. `parallx://canvas/page/<pageId>`. */
  readonly uriTemplate: string;
  /** One-line human-readable description shown to the AI. */
  readonly description: string;
  /** Optional 1–2 examples shown to the AI. */
  readonly examples?: readonly string[];
  /** Open the resource. Should return `false` if the target is missing/invalid. Should not throw. */
  open(parsed: ParsedLink, ctx: LinkResolveContext): Promise<boolean>;
  /** Lazy metadata for canvas link chips. Return `null` if unknown. */
  resolveMetadata?(parsed: ParsedLink): Promise<LinkMetadata | null>;
  /**
   * Check that the target exists and, when `options.thorough`, that the
   * link's anchors match its content. Return the canonical link (anchors
   * filled in from what was found) and one sentence saying what was checked.
   * Without it a link is checked for shape only. Should not throw.
   */
  verify?(parsed: ParsedLink, options: { readonly thorough?: boolean }): Promise<LinkCheck>;
}

/** What checking a link found. */
export type LinkCheck =
  | {
    readonly ok: true;
    /** The link to use: canonical form, anchors filled in from what was found. */
    readonly uri: string;
    /** One sentence saying exactly what was checked and found. */
    readonly checked: string;
    /** Where in the target the link lands, for citing in prose (e.g. "page 13 of 30"). */
    readonly location?: string;
  }
  | {
    readonly ok: false;
    /** Why the link would not work, and what to change. */
    readonly error: string;
  };

/**
 * The full contract published by an extension. Adding one of these via
 * `parallx.links.register(...)` makes the extension cite-able everywhere
 * (chat markdown, canvas link chips, AI prompt URI list, link_create tool).
 *
 * The `extensionId` field is filled in automatically by the bridge — callers
 * only need to specify `segment`, `displayName`, and `kinds`.
 */
export interface LinkContract {
  /** Segment owned by this extension. Must be unique workspace-wide. */
  readonly segment: string;
  /** Human label for the segment (e.g. `'Canvas'`). */
  readonly displayName: string;
  /** Owning tool/extension id, populated automatically by the bridge. */
  readonly extensionId: string;
  /** Per-resource-kind handlers, keyed by kind name. */
  readonly kinds: Readonly<Record<string, LinkKindHandler>>;
}

/** Shape passed to `parallx.links.register()`. `extensionId` is optional. */
export type LinkContractInput = Omit<LinkContract, 'extensionId'> & {
  readonly extensionId?: string;
};

/**
 * The `parallx.links` API namespace — M66 unified linking and citations.
 *
 * Every extension that owns cite-able resources should call
 * `parallx.links.register(...)` exactly once from `activate()` with a
 * {@link LinkContract} declaring its segment and per-kind handlers. The
 * contract is read by the chat markdown renderer (for click interception),
 * by the canvas `link` block (for title/icon resolution), and — in
 * Iteration C — by the system prompt builder and the `link_create` chat
 * tool. There are no other integration points.
 */
export namespace links {
  /** Register a {@link LinkContract}. Returns a disposable that unregisters on dispose. */
  export function register(contract: LinkContractInput): IDisposable;

  /**
   * Open a `parallx://` URI by dispatching to its registered handler.
   * Returns `false` if the scheme is unknown, the segment is not registered,
   * or the handler refused/failed. Never throws.
   */
  export function open(uri: string): Promise<boolean>;

  /** Pure helper: build a properly-encoded `parallx://` URI. */
  export function mint(
    segment: string,
    path: string | readonly string[],
    params?: Record<string, string | number | undefined | null>,
  ): string;

  /** Pure helper: parse a `parallx://` URI. Returns `null` on any failure. */
  export function parse(uri: string): ParsedLink | null;

  /**
   * Snapshot of every contract currently registered in this workspace.
   * The system prompt builder, the canvas link chip, and the `link_create`
   * chat tool all read from here — so a new extension becomes citable
   * everywhere automatically just by calling `register()`.
   */
  export function allContracts(): readonly LinkContract[];

  /** Lazy metadata fetch for a single URI. Returns `null` if unknown. */
  export function resolveMetadata(uri: string): Promise<LinkMetadata | null>;

  /**
   * Check a link: it parses, its segment and kind are registered, and (when
   * its kind can tell) its target exists. `thorough` also checks anchors
   * against the content. Never throws.
   */
  export function verify(uri: string, options?: { readonly thorough?: boolean }): Promise<LinkCheck>;

  /** Fires when contracts are added or removed (extension load/unload). */
  export const onDidChangeContracts: Event<void>;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Places: the screens of a tool, in its one tab
// ═══════════════════════════════════════════════════════════════════════════════

/** Where in a tool: one of its places, with what it was given (a day, a list). */
export interface PlaceLocation {
  readonly place: string;
  readonly params?: Readonly<Record<string, string>>;
}

export interface PlaceDefinition {
  /** Stable, used in the address: `'calendar'`. */
  readonly id: string;
  /** What the tab and the trail call it: `'Calendar'`. */
  readonly title: string;
}

/**
 * A step of the trail after the tool: `Tasks`, then `Overdue`. A step that is
 * not one of the tool's places (a thing a place sits over, as the album a photo
 * was opened from) gives `open` instead of `location`: its crumb runs it.
 */
export interface PlaceStep {
  readonly label: string;
  readonly location?: PlaceLocation;
  /** Run when the crumb is pressed, in place of moving the tab (`newTab`: Ctrl+click or the crumb's menu). */
  open?(options: { readonly newTab: boolean }): void;
}

/** What the core gives a tool's view of its places. */
export interface PlaceViewHost {
  /** Move this tab to another place (a link on the page): the tab is renamed, the trail redrawn, the column's mark moved, the keys put on the new title. */
  go(location: PlaceLocation): void;
  /** The page moved by itself (a list chosen on it): record where it is now without drawing it again. */
  replace(location: PlaceLocation): void;
  /** The id of the tab this view draws in: give it to `editors.openEditor({ replace })` when a draft on this place becomes a thing (a new character that got a name), so the thing takes this tab's spot. */
  readonly editorId: string;
}

/** A tool's drawing of its places in one tab. */
export interface PlaceView extends IDisposable {
  /** Draw this place; resolve once it is on screen (the keys then go to its page header's title). */
  show(location: PlaceLocation): void | Promise<void>;
  /** What the drawing keeps across a switch of tabs (a list's scroll); given back to `restoreViewState` when its tab returns. */
  saveViewState?(): unknown;
  restoreViewState?(state: unknown): void;
}

/** An older editor type of a tool, and the place each of its saved tabs was (undefined: not a place; it restores as saved). A tool whose older build had several screen types lists one each. */
export interface FormerTabs { readonly editorType: string; placeOf(instanceId: string): PlaceLocation | undefined }

/** What a tool registers with {@link places.register}. */
export interface PlacesContribution {
  /** The tool's segment in the address: lower-case letters, digits and dashes (`'planner'`). */
  readonly id: string;
  /** The tool's name, the trail's first crumb (`'Planner'`). */
  readonly title: string;
  /** Registry icon id of the tool (an extension's own comes from its manifest's `contributes.icons`): the tab's icon and the first crumb's. A tab never has no icon. */
  readonly icon: string;
  /** Its places; the first is where the tool opens. */
  readonly places: readonly PlaceDefinition[];
  /** The tab's editor type; defaults to `id`. A tool moving onto places keeps its old type so restored tabs still open. */
  readonly editorType?: string;
  /**
   * Tabs an older build of the tool saved under another of its editor types,
   * one per screen: each whose `instanceId` names a place (`placeOf` returns
   * it) comes back at startup as that place in the tool's one tab; two such
   * tabs make one. Its other tabs of that type are left to it.
   */
  readonly formerTabs?: FormerTabs | readonly FormerTabs[];
  /** The tab's name for a location; defaults to the place's title. */
  titleOf?(location: PlaceLocation): string;
  /** The trail after the tool; defaults to the place alone. The last step is where the tab is; no steps (a tool's front page): the tool's crumb is. */
  trailOf?(location: PlaceLocation): readonly PlaceStep[];
  /** Draw the tool's places into one tab's container. Called once per tab; `show` is then called for each move. */
  createView(container: HTMLElement, host: PlaceViewHost): PlaceView;
}

/**
 * `parallx.places`: the one way to move between a tool's screens.
 *
 * A *place* is a screen of a tool (a list, a calendar, a stats page); a
 * *thing* (a page, a file, a quiz being taken) gets a tab of its own through
 * `parallx.editors`. A tool declares its places and draws each; the core
 * keeps the tool's ONE tab, named for the place with the tool's icon, shows
 * the trail in the bar under the tabs (every crumb goes there in the same
 * tab), gives every place an address (`parallx://place/<tool>/<place>?<params>`,
 * opened by `parallx.links.open` and by a link in a page), puts the keys on
 * the new page's title after a move, and offers Open in Its Own Tab on the
 * tab's menu. Ctrl+click on a place link (`ui.bindPlaceLink`) does the same.
 * Turned off, the tool's places, tabs and addresses go with it.
 */
export namespace places {
  /** Declare a tool's places and how to draw them. Returns a disposable that takes them away. */
  export function register(contribution: PlacesContribution): IDisposable;

  /**
   * Go to a place: an address, or a tool and a place (no place: the tool's
   * tab as it is, or its first place). In the tool's tab, or with `newTab`
   * in a tab of its own. False when no running tool has that place.
   */
  export function open(target: string | { readonly tool: string; readonly place?: string; readonly params?: Readonly<Record<string, string>> }, options?: { readonly newTab?: boolean }): Promise<boolean>;

  /** Where the tool's tab in front (or last in front) is, for marking the column. */
  export function current(tool: string): PlaceLocation | undefined;

  /** A location's address: `parallx://place/<tool>/<place>?<params>`. */
  export function addressOf(tool: string, location: PlaceLocation): string;

  /**
   * The trail of one of the tool's own things (a tab of its own, opened with
   * `editors.openEditor`; a character, a chat): in the bar under the tabs, the
   * tool's crumb (its places' title and icon, going to its first place), then
   * `steps`, the last being the thing (a step with neither `location` nor
   * `open` is only a name). A step's place goes there in the tool's tab;
   * Ctrl+click or the crumb's menu, a tab of its own. Name the tab by the id
   * its pane was given, or by its type and instance; `undefined` clears it.
   * Set it when the pane is drawn (again after a restart). False when that tab
   * is not open, is a place tab, or the tool has no places.
   */
  export function setTrail(editor: string | { readonly typeId: string; readonly instanceId: string }, steps: readonly PlaceStep[] | undefined): boolean;

  /**
   * Rename the tab of one of your things (every copy of it): the thing was
   * renamed, or a restored tab's saved name is stale. By the id its pane was
   * given, or its type and instance. False when that tab is not open, is a
   * place tab (the core names it for its place), or is not yours.
   */
  export function setTitle(editor: string | { readonly typeId: string; readonly instanceId: string }, title: string): boolean;

  /** Fires when a tool's current place changes: a move, or another of its tabs came to the front. */
  export const onDidMove: Event<{ readonly tool: string; readonly location: PlaceLocation }>;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Dashboard Widget Contribution
// ═══════════════════════════════════════════════════════════════════════════════

/** Field types the dashboard's settings drawer can render. */
export type WidgetConfigFieldType = 'string' | 'number' | 'boolean' | 'enum' | 'textarea' | 'markdown' | 'string-list';

export interface WidgetConfigField {
  readonly type: WidgetConfigFieldType;
  readonly label: string;
  readonly description?: string;
  /** Enum options (when type === 'enum'). */
  readonly options?: readonly { readonly value: string; readonly label: string }[];
  /** Default value (mirrors the widget's defaultConfig). */
  readonly default?: unknown;
  readonly placeholder?: string;
}

export interface WidgetConfigSchema {
  /** Keyed by config-property name. Renders in declaration order. */
  readonly fields: Readonly<Record<string, WidgetConfigField>>;
}

/** How the dashboard schedules this widget's `refresh()`. Intervals must be ≥ 60s. */
export type WidgetRefreshPolicy =
  | { readonly kind: 'manual' }
  | { readonly kind: 'interval'; readonly ms: number }
  | { readonly kind: 'cron'; readonly cron: string };

/** 'static' = no refresh; 'query' = data-backed; 'ai' = background AI prompt. */
export type WidgetCategory = 'static' | 'query' | 'ai';

/** Chrome preset: 'card' full chrome, 'minimal' transparent, 'bare' body only. */
export type WidgetChromeStyle = 'card' | 'minimal' | 'bare';

export interface WidgetSizeBounds {
  readonly minColSpan?: number;
  readonly maxColSpan?: number;
  readonly minRowSpan?: number;
  readonly maxRowSpan?: number;
}

export interface WidgetRefreshContext<TConfig = unknown> {
  readonly instanceId: string;
  readonly pageId: string;
  readonly config: TConfig;
  /** The card's name as the user sees it (its own title, else its type's name): for logs and the Agents panel. */
  readonly title?: string;
  /** Full Parallx API surface, scoped to the dashboard tool. */
  readonly api: unknown;
  readonly cachedOutput: string | null;
  /**
   * How an AI-category refresh should run: 'background' (default) = isolated
   * agent turn, the user's chat is never touched; 'chat' = visible run
   * through the active session (the "Run in chat" debugging escape hatch).
   */
  readonly mode?: 'background' | 'chat';
}

export interface WidgetContext<TConfig = unknown> extends WidgetRefreshContext<TConfig> {
  readonly errorMessage: string | null;
  /** Fires when the user saves new config from the settings drawer. */
  readonly onDidChangeConfig: Event<TConfig>;
  requestRefresh(): void;
  setCachedOutput(output: string): void;
  setError(message: string): void;
  clearError(): void;
}

export interface WidgetHandle extends IDisposable {
  /** Re-render hook the dashboard calls after `setCachedOutput`. */
  refreshFromCache?(cachedOutput: string | null): void;
  /** Called when a refresh fails (message) or the error clears (null). */
  renderError?(message: string | null): void;
}

/**
 * A dashboard widget type contribution. `typeId` must be namespaced under the
 * contributing extension's id (`<extensionId>.<name>`).
 */
export interface WidgetTypeRegistration<TConfig = Record<string, unknown>> {
  readonly typeId: string;
  readonly displayName: string;
  readonly description?: string;
  /** Codicon name or pre-rendered SVG/HTML. */
  readonly icon?: string;
  readonly category: WidgetCategory;
  /** Grid footprint on a 12-column grid. */
  readonly defaultSize: { readonly colSpan: number; readonly rowSpan: number };
  readonly sizeBounds?: WidgetSizeBounds;
  readonly defaultConfig: TConfig;
  readonly configSchema?: WidgetConfigSchema;
  readonly defaultRefreshPolicy?: WidgetRefreshPolicy;
  /**
   * The content `dashboard_render_widget` may put in place of all this widget
   * shows. Without it the AI cannot write to the widget: what it delivers goes
   * where the widget keeps its own state.
   */
  readonly acceptsContent?: 'markdown' | 'html';
  readonly chromeStyle?: WidgetChromeStyle;
  /**
   * Pure data fetch. Runs both headless (scheduler) and mounted (user click).
   * Return a string to persist it as the widget's cached output (≤ 256 KiB),
   * or `null` when the refresh delivered output through its own channel
   * (e.g. an AI turn calling `dashboard_render_widget` mid-run).
   */
  refresh?(ctx: WidgetRefreshContext<TConfig>): Promise<string | null>;
  /** DOM render. Receives cached output via ctx.cachedOutput on first paint. */
  createWidget(container: HTMLElement, ctx: WidgetContext<TConfig>): WidgetHandle;
}

/** Metadata-only view of a registered widget type. */
export interface WidgetTypeDescriptor {
  readonly typeId: string;
  readonly displayName: string;
  readonly description?: string;
  readonly icon?: string;
  readonly category: WidgetCategory;
  readonly defaultSize: { readonly colSpan: number; readonly rowSpan: number };
  /** Tool that contributed this type. */
  readonly ownerToolId: string;
}

/**
 * The `parallx.dashboard` API namespace — M86 widget contribution.
 *
 * Any extension can contribute widget types to the user's dashboards.
 * Registration is activation-order independent: contribute from `activate()`
 * whenever it runs, and the dashboard picks the type up live — including
 * upgrading "unavailable" placeholder cards of persisted instances the
 * moment the type registers. Dispose the returned disposable (or deactivate)
 * and mounted instances degrade to placeholders; the user's layout, config,
 * and cached content are never lost.
 */
export namespace dashboard {
  /**
   * Contribute a widget type. Validated at the boundary: `typeId` must start
   * with `"<extensionId>."`, sizes must fit the 12-column grid, refresh
   * intervals must be ≥ 60 seconds. Throws on invalid registrations and on
   * `typeId` collisions with another extension.
   */
  export function registerWidgetType<TConfig = Record<string, unknown>>(
    registration: WidgetTypeRegistration<TConfig>,
  ): IDisposable;

  /** Metadata snapshot of every contributed widget type, across all tools. */
  export function listWidgetTypes(): readonly WidgetTypeDescriptor[];
}

/**
 * Work: time worked, counted one way, and reported to whoever keeps a record.
 * The clock is the core's: it counts while your surface is showing and the
 * person pressed a key, clicked, tapped or scrolled within the idle time (one
 * setting for the whole app), and takes back a stretch that ends idle. A
 * tool in which a person works reports its work by day and group through a
 * work provider; a tool that keeps a record reads every provider. Everything
 * started here stops when your tool is turned off.
 */
export namespace work {
  /** Whole seconds for one local day and one bucket; below zero when a stretch is taken back. */
  export interface ClockCredit {
    readonly day: string;
    readonly bucket: string;
    readonly seconds: number;
  }
  export interface ClockOptions {
    /** Your surface is on screen now: its pane laid out, the window not hidden. */
    showing(): boolean;
    /** What is showing now, when one clock serves several things (a card of a session). Time is taken back from the bucket it was counted in. */
    bucket?(): string;
    /** Seconds to keep, by local day and bucket: every half minute, when the surface stops showing or a stretch is taken back, and at dispose (`final`). */
    credit?(credits: readonly ClockCredit[], final: boolean): void;
    /** The running total moved by this many whole seconds (for a clock on screen). */
    onCount?(seconds: number): void;
    /** Another idle time than the app's, in minutes: for work with long stretches without a key, such as reading. Left out: the app's setting. */
    idleMinutes?(): number;
  }
  export interface Clock extends IDisposable {
    /** The stretch since the last input was found idle and taken back; false again at the next input. */
    readonly idle: boolean;
    /** How long the idle time was when the clock last stopped, in minutes. */
    readonly idleMinutes: number;
    /** Fires with true when the clock stops for idleness while its surface shows, with false when it goes on. */
    readonly onDidChangeIdle: Event<boolean>;
    /** Hand what is counted so far to `credit` now. */
    flush(): void;
  }
  /** The idle time as it is set now, in minutes. */
  export const idleMinutes: number;
  /** The person's local day of a moment (now, when none is given), 'YYYY-MM-DD': the day the clock credits time to. */
  export function dayOf(ms?: number): string;
  /** Run the core's clock against a surface of yours until disposed. */
  export function createClock(options: ClockOptions): Clock;
  /** The line that says a clock stopped for idleness and that it goes on again: seen, and spoken politely. Put it where the clock or the session is shown; `bar` makes it a line of its own across a pane. */
  export function createClockStatus(container: HTMLElement | null, clock: Clock, options?: { readonly bar?: boolean }): { readonly element: HTMLElement } & IDisposable;

  /** A group of your items: `group` is your own key, `label` the name a person reads. */
  export interface WorkGroup {
    readonly group: string;
    readonly label: string;
  }
  /** One local day's work on the items of one set of groups. A reader counts an entry once, never once per group. */
  export interface WorkEntry {
    /** The local day the work was done on, 'YYYY-MM-DD'. */
    readonly day: string;
    /** Every group the items are in, the most particular first. */
    readonly groups: readonly WorkGroup[];
    /** Minutes worked, by the clock; may carry a fraction. */
    readonly minutes: number;
    /** Items worked that day. */
    readonly items: number;
    /** How many were right; leave it out when you cannot say. */
    readonly right?: number;
  }
  export interface WorkProvider {
    /** Stable, unique across tools: `<tool>.<store>`. */
    readonly id: string;
    /** Your tool's name as a person reads it. */
    readonly displayName: string;
    /** The kind of work: "Problems", "Cards". */
    readonly kind: string;
    /** The tool that registered it (filled in for you). */
    readonly toolId: string;
    /** Every day's work as it stands now. With `since`, the days from that local day on are enough. */
    work(since?: string): Promise<readonly WorkEntry[]> | readonly WorkEntry[];
    /** Fires when any day's numbers may have changed. */
    onDidChange(listener: () => void): IDisposable;
  }
  /** Report your tool's work by day and group. Gone when your tool stops. */
  export function registerProvider(provider: Omit<WorkProvider, 'toolId'>): IDisposable;
  /** Every tool's provider, as registered now. */
  export function providers(): readonly WorkProvider[];
  export function onDidChangeProviders(listener: () => void): IDisposable;
}

/**
 * A sheet inside your own pane, shown by whichever tool has a spreadsheet:
 * a problem worked in cells, with its solution hidden until shown. Your tool
 * keeps the workbook; the sheet writes nothing. With no such tool on, `mount`
 * and `readFile` give null; when it is turned off while a sheet of yours is
 * up, `onGone` hands back what was on it. Everything mounted ends with your tool.
 */
export namespace sheets {
  /** A tool that shows sheets is on. */
  export const available: boolean;
  /** Fires when a tool that shows sheets comes or goes. */
  export function onDidChange(listener: () => void): IDisposable;
  export function mount(container: HTMLElement, options?: MountOptions): Promise<MountedSheet | null>;
  /** A workbook file's sheets, with what the file says about each. */
  export function readFile(path: string, onProgress?: (done: number, total: number) => void): Promise<SheetFile | null>;
  /** Where a sheet's worked solution begins: from a column to the right of the question, or from a row below it. -1 is none. */
  export interface SolutionPlace {
    readonly column: number;
    readonly row: number;
  }
  export interface MountOptions {
    /** The workbook to show, as text (what `read()` gives back); empty for a blank sheet. */
    readonly workbook?: string;
    /** The sheet as it was before anyone worked on it: tells the person's own cells from the solution's, so theirs are never hidden. Absent, `workbook` is taken for it. */
    readonly original?: string;
    /** What the sheet is, for its toolbar and for the record when something goes wrong. */
    readonly title?: string;
    /** Nothing on it can be changed. */
    readonly readOnly?: boolean;
    /** The worked solution on the sheet; hidden until shown. */
    readonly solution?: SolutionPlace;
    readonly solutionShown?: boolean;
    /** The person changed a cell's contents (not a selection, a colour or a formula's own result). */
    onEdited?(): void;
    /** Anything in the workbook changed: worth saving. */
    onChanged?(): void;
    /** The solution was shown or hidden from the sheet itself (its columns unhidden by hand). */
    onSolutionShown?(shown: boolean): void;
    /** What the toolbar's Reset does; with none, the toolbar has no Reset. */
    onReset?(): void;
    /** The tool that shows sheets was turned off: this one is gone. `workbook` is what was on it. */
    onGone?(workbook: string): void;
  }
  /** One sheet on screen. */
  export interface MountedSheet extends IDisposable {
    /** Resolves once the sheet has painted. */
    readonly ready: Promise<void>;
    readonly solutionShown: boolean;
    /** The workbook as it stands, what is being typed in a cell included; empty when there is nothing to read. */
    read(): string;
    /** Show another workbook in its place (a reset, another attempt). The solution place stays. */
    load(workbook: string): Promise<void>;
    /** Show or hide the worked solution; what the person wrote stays either way. */
    showSolution(shown: boolean): Promise<void>;
    /** What the tool that shows sheets offers for this one now (its look), for a menu of yours; none when it has nothing. */
    actions?(): readonly { readonly label: string; readonly icon: string; run(): void }[];
  }
  /** One sheet of a workbook file, with what the file says about it. */
  export interface SheetOfFile {
    /** The sheet's own name in the file: stable, for knowing it again. */
    readonly name: string;
    readonly title: string;
    readonly question: string;
    /** The key of the reading it belongs to, and the name a person reads; empty when the file does not say. */
    readonly group: string;
    readonly groupLabel: string;
    /** Where the problem came from, as a key and as a person reads it. */
    readonly source: string;
    readonly sourceLabel: string;
    /** quant | qual | essay */
    readonly kind: string;
    /** How hard and how likely the file says it is, 1 to 4; 0 when it does not. */
    readonly quadrant: number;
    /** The rating the file carried: easy | medium | hard, or empty. */
    readonly rating: string;
    readonly recipe: string;
    readonly recipeGroup: string;
    readonly points: number | null;
    readonly tags: readonly string[];
    /** The whole sheet, its solution included. */
    readonly workbook: string;
    readonly solution: SolutionPlace;
    /** A solution kept as a workbook of its own; empty when it is on the sheet or there is none. */
    readonly solutionWorkbook: string;
  }
  export interface SheetFile {
    readonly sheets: readonly SheetOfFile[];
    /** The progress the file itself recorded, a row a day. */
    readonly history: readonly { readonly day: string; readonly attempted: number; readonly score: number }[];
  }
}

/**
 * Records of practice other tools kept and offer to be taken over: read,
 * never written. Ids are the offering tool's own and stable, so taking a
 * record again finds what was taken before.
 */
export namespace records {
  /** The records offered now. */
  export function list(): readonly PracticeRecord[];
  /** Fires when a record is offered or withdrawn. */
  export function onDidChange(listener: () => void): IDisposable;
  /** One problem. `changedAt` moves when its sheet was replaced by a newer version. */
  export interface Problem {
    readonly id: number;
    readonly title: string;
    readonly question: string;
    readonly notes: string;
    /** The sheet, its solution included; empty when the problem keeps `givens` and `solution` apart. */
    readonly workbook: string;
    readonly givens: string;
    readonly solution: string;
    readonly solutionColumn: number;
    readonly solutionRow: number;
    readonly workRow: number;
    /** The reading it belongs to: the giving tool's key, and the name a person reads. */
    readonly group: string;
    readonly groupLabel: string;
    readonly source: string;
    readonly sourceLabel: string;
    readonly kind: string;
    readonly quadrant: number;
    readonly sheetName: string;
    readonly points: number | null;
    readonly recipe: string;
    readonly recipeGroup: string;
    readonly uri: string;
    readonly uriLabel: string;
    readonly page: number;
    /** The tags it came with (his own are in `Marks`). */
    readonly tags: readonly string[];
    readonly createdAt: number;
    readonly changedAt: number;
  }
  /** One time a problem was worked, or a rating it came with. */
  export interface Attempt {
    readonly id: number;
    readonly problemId: number;
    readonly startedAt: number;
    readonly updatedAt: number;
    /** The sheet as he left it; empty when nothing was kept. */
    readonly work: string;
    /** easy | medium | hard, or empty. */
    readonly rating: string;
    readonly completed: boolean;
    readonly seconds: number;
    readonly quizId: string;
    /** The rating came with the file, not from work. */
    readonly imported: boolean;
    /** When a cell was first changed; 0 = never. */
    readonly workedAt: number;
    /** Unfinished work put aside by a later quiz; 0 = not. */
    readonly setAsideAt: number;
    readonly review: string;
  }
  export interface Quiz {
    readonly id: string;
    readonly name: string;
    readonly problemIds: readonly number[];
    readonly position: number;
    readonly skipped: readonly number[];
    readonly marked: readonly number[];
    readonly startedAt: number;
    readonly touchedAt: number;
    /** 0 while it is open. */
    readonly finishedAt: number;
    /** The group it was made on; empty for a quiz over several. */
    readonly group: string;
    /** Its time limit; 0 = none. */
    readonly minutes: number;
    /** What the quiz was opened for, as the asking tool named it. */
    readonly workKey: string;
  }
  /** What he put on problems, and what the work earned. */
  export interface Marks {
    /** Every problem and attempt there is now, with what may be learnt about a problem after its sheet: one taken before and missing here was removed. */
    readonly problems: readonly { readonly id: number; readonly recipe: string; readonly recipeGroup: string; readonly points: number | null }[];
    readonly attemptIds: readonly number[];
    readonly stars: readonly { readonly problemId: number; readonly at: number }[];
    readonly tags: readonly { readonly problemId: number; readonly tag: string; readonly at: number }[];
    readonly notes: readonly { readonly problemId: number; readonly text: string; readonly at: number }[];
    /** Seconds by day, problem (0: a quiz's own screens) and quiz. */
    readonly time: readonly { readonly day: string; readonly problemId: number; readonly quizId: string; readonly seconds: number }[];
    /** The points an exam question lost, and why. */
    readonly grades: readonly { readonly problemId: number; readonly points: number; readonly lost: number; readonly cause: string; readonly at: number }[];
    /** Progress kept by day, as a share attempted and a score. */
    readonly history: readonly { readonly day: string; readonly attempted: number; readonly score: number; readonly source: string }[];
    readonly rewards: readonly { readonly id: string; readonly title: string; readonly xp: number; readonly at: number }[];
    readonly cashOuts: readonly { readonly id: number; readonly at: number; readonly xp: number; readonly cents: number }[];
    /** The problems whose work earns XP. */
    readonly earningIds: readonly number[];
    /** Work from this moment on earns XP; 0 = all of it. */
    readonly earnsFrom: number;
    /** XP earned by rules that end with the giving tool, as one sum. */
    readonly fixedXp: number;
    /** What XP is worth, in dollars per 100; 0 or left out: nothing. */
    readonly cashRate?: number;
  }
  export interface PracticeRecord {
    /** Stable, unique across tools: `<tool>.<store>`. */
    readonly id: string;
    readonly toolId: string;
    /** The progress provider whose groups these are, when the tool has one: a group tied by hand there is tied here. */
    readonly groupsOf?: string;
    /** Moves whenever anything below may have changed: equal, there is nothing new to take. */
    version(): Promise<string>;
    /** Problems with an id above `after`, or with a sheet replaced since `changedSince`, by id, at most `limit`. */
    problems(after: number, limit: number, changedSince?: number): Promise<readonly Problem[]>;
    /** Attempts touched after `since`, or at `since` with an id above `after`: oldest change first, at most `limit`. */
    attempts(since: number, after: number, limit: number): Promise<readonly Attempt[]>;
    quizzes(): Promise<readonly Quiz[]>;
    marks(): Promise<Marks>;
    onDidChange(listener: () => void): IDisposable;
  }
}

/**
 * What a tool can do with a file. A tool that takes files in offers what it
 * would do with one; a tool that shows a person files lists those offers next
 * to each file. Neither names the other; a tool turned off takes its offers
 * with it.
 */
export namespace fileActions {
  /** A file a person is shown. */
  export interface File {
    /** Its path on disk. */
    readonly path: string;
    readonly name: string;
    /** A plain word for what the showing tool takes it to be: "problems", "recipes", "cards", "exam". */
    readonly kind?: string;
    /** The group it belongs to, as a person reads it (a paper, a chapter). */
    readonly group?: string;
  }
  export interface Provider {
    /** Stable, unique across tools: `<tool>.<what>`. */
    readonly id: string;
    /** Your tool's name as a person reads it. */
    readonly displayName: string;
    /** What you would do with the file, as an action a person reads ("Import into …"), or '' when you do not take it. */
    actionFor(file: File): string;
    /** Do it: open your own way in, set up on the file. */
    run(file: File): Promise<void> | void;
  }
  /** One action on one file, ready to show and run. */
  export interface Action {
    readonly providerId: string;
    readonly toolId: string;
    readonly toolName: string;
    readonly label: string;
    run(): Promise<void>;
  }
  /** Offer what your tool would do with a file. Gone when your tool stops. */
  export function registerProvider(provider: Provider): IDisposable;
  /** Every action the tools that are on offer for a file now. */
  export function actionsFor(file: File): readonly Action[];
  /** Fires when a tool's offers come or go. */
  export function onDidChangeProviders(listener: () => void): IDisposable;
}

/**
 * What a tool tells the companion (the AI that works in the background and
 * in chat). While the tool is on: what it holds is found by search and read
 * by the AI, what it expects is known to it, and what it does is in the
 * record the owner watches. Turned off, all of it is gone at once; what was
 * written to the record stays.
 */
export namespace companion {
  /** One thing the tool holds: a task, a card, a transaction. */
  export interface Record {
    readonly id: string;
    readonly title: string;
    /** Up to a few hundred characters of what it says. */
    readonly text?: string;
    /** A `parallx://` link that opens it (see `links`). */
    readonly uri?: string;
    /** When it last changed, in milliseconds since the epoch. */
    readonly updatedAt?: number;
    /** Opens it, when the tool's records have no link. */
    readonly open?: () => void;
  }
  export interface RecordSource {
    /** The tool's own word for one record: 'task'. */
    readonly kind: string;
    /** What people call them: 'Tasks'. */
    readonly label: string;
    /** The records that match, best first. Read fresh each time: nothing is copied. */
    search(query: string, limit: number): Promise<readonly Record[]>;
    /** The latest ones, for a search with no words. */
    recent?(limit: number): Promise<readonly Record[]>;
  }
  /** Something that should come true: a card falls due, a bill cycle ends. */
  export interface Expectation {
    readonly id: string;
    /** In plain words, what should be true. */
    readonly objective: string;
    /** When it falls due, in milliseconds since the epoch. */
    readonly dueAt?: number;
    /** Say it only when the tool knows better than the clock. */
    readonly state?: 'pending' | 'due' | 'met' | 'missed';
    readonly detail?: string;
    readonly uri?: string;
  }
  export interface ExpectationProvider {
    list(): Promise<readonly Expectation[]>;
    onDidChange?(listener: () => void): Disposable;
  }
  /** A run of the tool's own AI work, reported as it goes. */
  export interface Run {
    /** One line of what it is doing, reading or deciding, when it happens. */
    report(text: string, options?: { kind?: 'note' | 'thought' | 'said' | 'action' | 'result'; isError?: boolean }): void;
    /** How it ended: counts, or the real error. */
    end(summary: string, outcome: { ok: boolean }): void;
  }
  export function registerRecords(source: RecordSource): Disposable;
  export function registerExpectations(provider: ExpectationProvider): Disposable;
  /** Something happened in the tool's work, in its own terms: 'synced', '14 emails', '3 need review'. */
  export function note(event: { verb: string; object: string; detail?: string; uri?: string }): void;
  export function beginRun(run: { label: string }): Run;
  /**
   * For a tool that saves a moment after a change (an editor that waits for
   * a pause): how to save now. It is asked before the app closes its note of
   * what an AI tool call changed, so the tool's late write is taken back with
   * that call and is not read as a change you made since.
   */
  export function registerSettle(settle: () => Promise<void>): Disposable;
}

/**
 * Home: the page behind the Parallx icon, with everything recent from every
 * tool that is on. A tool that keeps things of its own registers a source
 * while it runs; turned off, its items leave Home.
 */
export namespace home {
  export interface HomeItem {
    /** Unique within the source. */
    readonly id: string;
    readonly title: string;
    /** One item's kind, singular: 'Character', 'Deck', 'Ledger'. */
    readonly kind: string;
    /** Registry icon id for the kind. */
    readonly icon?: string;
    /** One line on what it holds. */
    readonly summary?: string;
    readonly tags?: readonly string[];
    /** Where it lives: 'Decks / Exam 7'. */
    readonly where?: string;
    /** When it was last touched, in milliseconds since the epoch. */
    readonly touchedAt: number;
    /** More of its opening text than the summary, line breaks kept: Home draws it small, as a picture of the thing. */
    readonly preview?: string;
    /** A picture of the thing itself (a URL an image element can load), shown in place of the drawn one. */
    readonly image?: string;
    /** One figure about it, shown at the right: '412' with 'words'. */
    readonly stat?: { readonly value: string; readonly unit?: string };
    readonly open: () => void;
  }
  /** What a tool has for today: one number, one line, one action. Home says which tool it is from. */
  export interface HomeCard {
    /** Stable within the tool. */
    readonly id: string;
    /** Registry icon id beside the tool's name. */
    readonly icon?: string;
    /** The figure the card is about: '30'. A card with none is a first step. */
    readonly number?: string;
    /** What the figure counts: 'cards due'. */
    readonly unit?: string;
    /** One sentence under it. */
    readonly line: string;
    /** The one thing to do about it: a command of the tool's. */
    readonly action: { readonly label: string; readonly command: string; readonly args?: readonly unknown[]; readonly icon?: string };
  }
  export interface HomeSource {
    /** Stable within the tool. */
    readonly id: string;
    /** The tool's name. */
    readonly label: string;
    /** The most recently touched items, newest first. */
    listRecent(limit: number): Promise<readonly HomeItem[]>;
    /** Items matching the query, beyond the recent ones. */
    search?(query: string, limit: number): Promise<readonly HomeItem[]>;
    /** These items by id, recent or not (ones that are gone left out). With it, a thing the person pinned stays on Home after it stopped being recent. */
    find?(ids: readonly string[]): Promise<readonly HomeItem[]>;
    /** Fires when what is recent changed. */
    readonly onDidChange?: Event<void>;
  }
  export function registerSource(source: HomeSource): IDisposable;
  /** One card in Home's "Today, from your tools". The same id again replaces it; disposing takes it back. It leaves with the tool. */
  export function registerCard(card: HomeCard): IDisposable;
  /** A card that is read each time Home asks: when Home opens, and when `onDidChange` fires. The tool keeps no timer for it. */
  export interface HomeCardProvider {
    /** Stable within the tool. */
    readonly id: string;
    /** Today's card, or null when there is nothing to say. Its own `id` is not used: the provider's is. */
    read(): Promise<HomeCard | null>;
    /** Fires when the card would read differently. */
    readonly onDidChange?: Event<void>;
  }
  export function registerCardProvider(provider: HomeCardProvider): IDisposable;
}

/**
 * The `parallx.tools` API namespace.
 * Tool registry metadata and enablement control.
 */
/**
 * Page blocks. A tool adds blocks to the canvas `/` menu while it runs; turned
 * off, they leave the menu and pages that hold one show which tool is needed
 * (their settings are kept). The canvas draws the frame (title, actions,
 * Edit… from `settings`); `render` fills the body.
 */
export namespace canvas {
  interface BlockOption { readonly value: string; readonly label: string }
  interface BlockField {
    readonly type: 'enum' | 'string' | 'number';
    readonly label: string;
    readonly options?: readonly BlockOption[] | (() => Promise<readonly BlockOption[]>);
    readonly placeholder?: string;
  }
  interface BlockContext {
    readonly config: Readonly<Record<string, unknown>>;
    /** False on a locked or read-only page. A lock put on or taken off while the page is open calls the block's `update`. */
    readonly editable: boolean;
    /**
     * `undoable: false` for what the block keeps on its own account (a count, a
     * scroll place): stored with the page, but not a step of the person's undo.
     */
    setConfig(patch: Record<string, unknown>, options?: { undoable?: boolean }): void;
    setTitle(text: string): void;
    /**
     * Buttons in the block's bar. `pressed` makes one a toggle that says which way it is (aria-pressed).
     * `run` is given the button pressed: a menu opened from it is placed by it and named after it.
     */
    setActions(actions: readonly { label: string; run(button: HTMLElement): void; pressed?: boolean }[]): void;
    showNote(text: string): void;
  }
  interface BlockRegistration {
    /** `"<extensionId>.<name>"`. */
    readonly typeId: string;
    /** Type ids blocks of this kind were kept under before, another extension's included: the ones on pages go on as this block, unless a running extension registers that id itself. */
    readonly formerTypeIds?: readonly string[];
    readonly label: string;
    readonly description: string;
    /** Other names the / menu finds the block by, besides its label ("gallery", "photos"). An exact alias ranks first. */
    readonly aliases?: readonly string[];
    readonly icon: string;
    readonly defaultConfig: Readonly<Record<string, unknown>>;
    /**
     * The person can size the block on each page: drag its bottom edge (or the arrow keys on it) to a height that is
     * kept, Fit Content to go back to as tall as its content, Full Width for the page's whole width. The canvas keeps
     * both with the block and sizes `body`; while a height is kept the block has the class `canvas-toolblock--sized`,
     * so make what you draw fill `body` then (height: 100%, scrolling inside).
     */
    readonly sizable?: boolean;
    /**
     * The block can be a page of its own: while the extension runs, the New menu lists "<label> Page", which makes a
     * page holding this one block, filling the pane. Filling is Fill Page, a button every sizable block has; set `sizable` too.
     */
    readonly page?: boolean;
    readonly settings?: { readonly title: string; readonly fields: Readonly<Record<string, BlockField>> };
    render(body: HTMLElement, ctx: BlockContext): { update?(config: Readonly<Record<string, unknown>>): void; dispose?(): void } | void;
    /**
     * What a reader sees of the block, one line (at most 2,000 characters are used): search and the workspace index
     * find the page by it, and Markdown export and the AI's read of the page show it. Absent: those two show the block's label, and search finds nothing in it.
     */
    readable?(config: Readonly<Record<string, unknown>>): string;
    /**
     * Config keys that hold what the block keeps for itself (an app's saved values): left out of the AI's read of the
     * page, and put back as they were when the AI rewrites the page or the block from that read. Export keeps them.
     */
    readonly privateConfig?: readonly string[];
  }
  export function registerBlock(registration: BlockRegistration): Disposable;
  /** What a piece inside a line is given when it is drawn. */
  interface InlineContext {
    /** The piece's settings as stored in the page. */
    readonly config: Readonly<Record<string, unknown>>;
    /** False on a locked or read-only page. */
    readonly editable: boolean;
    /** Store new settings (merged); the piece is drawn again through update(). */
    setConfig(patch: Record<string, unknown>): void;
  }
  interface InlineHandle { update?(config: Readonly<Record<string, unknown>>): void; dispose?(): void }
  /** A piece that goes inside a line of a page: a value of the extension's, in a sentence. */
  interface InlineRegistration {
    /** `<extensionId>.<name>`. */
    readonly typeId: string;
    /** Title Case name in the / menu. */
    readonly label: string;
    readonly description: string;
    readonly aliases?: readonly string[];
    /** An icon registry id. */
    readonly icon: string;
    /** Ask the user what the piece shows when one is put in; undefined (nothing chosen) puts none in. */
    pick(): Promise<Record<string, unknown> | undefined>;
    /** Draw the piece into `element`, a span inside the line. Keep it one line and short. */
    render(element: HTMLElement, ctx: InlineContext): InlineHandle | void;
    /** What search, the index, export and the AI read of the piece, one line. */
    readable?(config: Readonly<Record<string, unknown>>): string;
  }
  /**
   * Contribute a piece that goes inside a line of a page. It is in the / menu
   * only while the extension runs: turned off, pages keep the piece and it
   * says which extension it needs. The page keeps its settings, so keep in
   * them where the value is, not the value.
   */
  export function registerInline(registration: InlineRegistration): Disposable;
  interface CoverItem { readonly id: string; readonly title: string }
  /** A tab in the page cover picker, there while the extension runs. */
  interface CoverSource {
    /** `"<extensionId>.<name>"`. */
    readonly id: string;
    /** The tab's name. */
    readonly label: string;
    /** Pictures matching the words typed ('' for all), best first; the picker shows the first 48. */
    search(query: string): Promise<readonly CoverItem[]>;
    /** A small image URL for the picker's tile. */
    thumbnail?(itemId: string): Promise<string | undefined>;
    /** The URL the page keeps as its cover: a `parallx-media://file/<encoded path>` link to a local file, an https URL, or a data URL. */
    coverUrl(itemId: string): Promise<string | undefined>;
  }
  export function registerCoverSource(source: CoverSource): Disposable;

  /** What a view of a contributed type is given. Read its fields when needed: they follow the view. */
  interface DatabaseViewContext {
    readonly databaseId: string;
    readonly viewId: string;
    /** False on a locked database: show, and change nothing the view keeps. */
    readonly editable: boolean;
    /** What this view keeps for this type (JSON). It is kept apart from other types' settings, so changing a view's layout and back loses nothing. */
    readonly config: Readonly<Record<string, unknown>>;
    /** Keep these keys with the view. Rejects on a locked database. */
    setConfig(patch: Readonly<Record<string, unknown>>): Promise<void>;
    /** The page ids of the rows the view's own filter and sort give, in that order, read now. Read the rows themselves through `canvas.databases`. */
    rowIds(): Promise<readonly string[]>;
  }
  interface DatabaseViewRegistration {
    /** `"<extensionId>.<name>"`. */
    readonly typeId: string;
    /** The type's name in Add a View… and in a view's Layout. */
    readonly label: string;
    /** An icon id from the icon registry. */
    readonly icon: string;
    /**
     * Draw the view into `body`, the space under the view's toolbar. What you draw is kept while the view stays in
     * front: `update()` is called when the rows, the view's filter or sort, what it keeps or the lock changed.
     */
    render(body: HTMLElement, ctx: DatabaseViewContext): { update?(): void; dispose?(): void } | void;
  }
  /**
   * Contribute a kind of database view, beside Table, Board and the rest. It is offered only while the extension
   * runs. Turned off, views of the type stay as tabs with what they keep and show a note naming the extension;
   * turned on again they draw again.
   */
  export function registerDatabaseView(registration: DatabaseViewRegistration): Disposable;

  /** What a row section is given. Read its fields when needed: they follow the database. */
  interface RowSectionContext {
    readonly databaseId: string;
    /** The page id of the row whose page this is. */
    readonly rowId: string;
    /** False on a locked database: show, and change nothing the section keeps. */
    readonly editable: boolean;
    /** What the section keeps (JSON): one for the database, the same on every row's page. Keep a row's own things in the row's properties. */
    readonly config: Readonly<Record<string, unknown>>;
    /** Keep these keys with the section. Rejects on a locked database. */
    setConfig(patch: Readonly<Record<string, unknown>>): Promise<void>;
  }
  interface RowSectionRegistration {
    /** `"<extensionId>.<name>"`. */
    readonly typeId: string;
    /** The kind's name in Add a Section… and on the section. */
    readonly label: string;
    /** An icon id from the icon registry. */
    readonly icon: string;
    /**
     * Draw the section into `body`. What you draw is kept while the page is open: `update()` is called when the
     * row's values, the database's rows or columns, what the section keeps or the lock changed.
     */
    render(body: HTMLElement, ctx: RowSectionContext): { update?(): void; dispose?(): void } | void;
  }
  /**
   * Contribute a kind of section for a database's rows. The person adds it from a row's page (Add a Section…, in
   * the Properties panel); it then shows on the page of every row of that database, between the properties and
   * the page's own content. It is offered only while the extension runs. Turned off, its sections stay with what
   * they keep and show a note naming the extension; turned on again they draw again.
   */
  export function registerRowSection(registration: RowSectionRegistration): Disposable;

  /**
   * Canvas databases: the person's own tables. An extension that keeps its
   * record in one gives them that record to see, sort, filter and edit, and
   * reads back what they changed. Open to every extension.
   *
   * Every call returns a promise that rejects with
   * "Canvas databases are not available" when the canvas is not running;
   * asking for `databases` and calling `onDidChange` never throw.
   */
  export namespace databases {
    /**
     * A column. The first column of every database is its title column
     * (`type: 'title'`, named "Name"): a row's title, not a stored cell.
     */
    interface Column {
      readonly id: string;
      readonly name: string;
      /**
       * 'title', or: text, number, checkbox, date, datetime, select, status,
       * tags, url, email, phone, files, relation, unique_id, created_time,
       * last_edited_time, formula, rollup.
       */
      readonly type: string;
      /**
       * Type settings. `options` ({ value, color }[]) on select, status and
       * tags; `databaseId` on a relation; `expression` on a formula;
       * `computedBy` (an extension id) on a column an extension keeps.
       */
      readonly config: Readonly<Record<string, unknown>>;
    }
    /** A column to make. */
    interface ColumnSpec {
      readonly name: string;
      readonly type: string;
      /**
       * `options`: names (or { value, color }) a select, status or tags
       * column must have.
       *
       * `computedBy: true`: this extension keeps the column. Only it writes
       * the cells (through this API); the person sees them in every view but
       * cannot edit them, the cell says "Kept by <your extension's name>",
       * and the column cannot change type. Your own id is stored whatever
       * you pass. With your extension off the column and its values stay,
       * read-only. The person can delete the column: call `ensureColumns`
       * when you start and when columns change to put it back.
       */
      readonly config?: Readonly<Record<string, unknown>>;
      /**
       * `create` only: the column's width in the new database's table, in
       * px (kept between 48 and 640), so it opens sized to what it holds.
       * A `{ name: 'Name', type: 'title', width }` spec sizes the title
       * column. The person can resize every column as usual.
       */
      readonly width?: number;
    }
    interface Database {
      readonly id: string;
      readonly title: string;
      /** A database is a page: the same id. */
      readonly pageId: string;
      readonly parentPageId: string | null;
      readonly columns: readonly Column[];
      /**
       * True while the database is in the Trash (absent otherwise). It lists
       * no rows then, and `list()` leaves it out; `onDidChange` fires when it
       * goes to the Trash and when it is restored.
       */
      readonly trashed?: boolean;
    }
    interface Row {
      /** A row is a page: its id. */
      readonly pageId: string;
      readonly title: string;
      /**
       * Cell values by column NAME; an empty cell has no entry. number: a
       * number. checkbox: boolean. date: "YYYY-MM-DD". datetime:
       * "YYYY-MM-DDTHH:mm" (local). select, status: the option's name. tags:
       * names[]. relation: page ids[]. created_time, last_edited_time,
       * formula and rollup are read as what they compute.
       */
      readonly values: Readonly<Record<string, unknown>>;
    }
    interface Change {
      /** rows: a row was added, removed or retitled. cells: values changed. columns: a column was added, changed or deleted. */
      readonly kind: 'rows' | 'cells' | 'columns';
      /** The row, when the change is to one row. */
      readonly pageId?: string;
    }

    /** The person's databases (not ones in the Trash), by title. */
    export function list(): Promise<readonly { readonly id: string; readonly title: string }[]>;
    /** One database with its columns; null when there is none with that id. */
    export function get(databaseId: string): Promise<Database | null>;
    /**
     * Make a database with exactly these columns after its title column (no
     * starter Status column), at the top level or under `parentPageId`.
     */
    export function create(options: { title: string; parentPageId?: string | null; columns?: readonly ColumnSpec[] }): Promise<Database>;
    /** Make a plain page (to hold databases), at the top level or under `parentPageId`. */
    export function createPage(options: { title: string; parentPageId?: string | null }): Promise<{ readonly id: string }>;
    /**
     * Add the columns the database lacks, matched by name (case does not
     * matter). A column that is there is never changed or removed, whatever
     * its type; a select, status or tags column only gains the listed
     * options it lacks. Returns every column. Changes nothing, and tells no
     * listener, when nothing is missing.
     */
    export function ensureColumns(databaseId: string, columns: readonly ColumnSpec[]): Promise<readonly Column[]>;
    /** Every row with its values, in the database's order. A few queries however many rows. */
    export function listRows(databaseId: string): Promise<readonly Row[]>;
    /**
     * One row with its values, as listRows gives it, also while its page is
     * in the Trash (then `trashed: true`, and listRows leaves it out). Null
     * when the page is no row of that database, or is deleted for good. Rejects
     * when there is no database with that id.
     */
    export function getRow(databaseId: string, pageId: string): Promise<(Row & { readonly trashed?: boolean }) | null>;
    /**
     * Add a row. `values` by column name; a name the database lacks is refused
     * and nothing is added. With `templateId` (from listTemplates) the row
     * starts from that template: its icon, cover, content and values, your
     * title and values winning.
     */
    export function addRow(databaseId: string, row: { title: string; values?: Readonly<Record<string, unknown>>; templateId?: string }): Promise<Row>;
    /** The database's new-row templates, in order: the ones in the menu beside its New button. */
    export function listTemplates(databaseId: string): Promise<readonly { readonly id: string; readonly title: string; readonly icon: string | null; readonly isDefault: boolean }[]>;
    /** Add a template. `markdown` is its content; `coverUrl` is an http(s) or data URL (a data URL is kept as a file of the workspace). The person edits it like any page. */
    export function addTemplate(databaseId: string, template: { title: string; markdown?: string; icon?: string; coverUrl?: string }): Promise<{ readonly id: string }>;
    /**
     * Change a row's title, cells, or both. Only the named cells change (null
     * clears one). All of it is one write and one change event. A name the
     * database lacks, or a value its column cannot take, is refused and
     * nothing changes.
     */
    export function updateRow(databaseId: string, pageId: string, patch: { title?: string; values?: Readonly<Record<string, unknown>> }): Promise<void>;
    /** Remove a row: its page goes to the Trash. */
    export function removeRow(databaseId: string, pageId: string): Promise<void>;
    /**
     * Add many rows at once, in order, after the last: one transaction and
     * one change event (with no `pageId`), so an open view reloads once.
     * Every value is checked first; one that is refused adds nothing.
     */
    export function addRows(databaseId: string, rows: readonly { title: string; values?: Readonly<Record<string, unknown>> }[]): Promise<readonly Row[]>;
    /** Change many rows at once (each as updateRow): one transaction, one change event; one value refused changes nothing. */
    export function updateRows(databaseId: string, patches: readonly { pageId: string; title?: string; values?: Readonly<Record<string, unknown>> }[]): Promise<void>;
    /** Remove many rows at once: their pages go to the Trash, with one change event. */
    export function removeRows(databaseId: string, pageIds: readonly string[]): Promise<void>;
    /**
     * Hear every change to one database, whoever made it: the person in any
     * view, the chat, another extension, your own calls. Stops when disposed
     * and when your extension is turned off.
     */
    export function onDidChange(databaseId: string, listener: (e: Change) => void): Disposable;
    /** Open the database in the editor. */
    export function open(databaseId: string): Promise<void>;
  }
}

export namespace tools {
  /** Fires when a tool starts or stops (the user turned it on or off). */
  export function onDidChange(listener: () => void): Disposable;

  /**
   * Get all registered tools.
   */
  export function getAll(): ToolInfo[];

  /**
   * Get a tool by its ID.
   */
  export function getById(id: string): ToolInfo | undefined;

  /**
   * Check whether a tool is currently enabled.
   */
  export function isEnabled(toolId: string): boolean;

  /**
   * Enable or disable a tool.
   * Throws if the tool is built-in (built-in tools cannot be disabled).
   */
  export function setEnabled(toolId: string, enabled: boolean): Promise<void>;

  /**
   * Event that fires when a tool's enablement state changes.
   */
  export const onDidChangeEnablement: Event<{ toolId: string; enabled: boolean }>;

  /**
   * Event that fires when a tool is registered (discovered at startup or hot-installed).
   */
  export const onDidRegisterTool: Event<{ toolId: string }>;
}

/**
 * The `parallx.env` API namespace.
 * Environment information about the running shell.
 */
export namespace env {
  /** Application name. */
  export const appName: string;

  /** Application version (semver). */
  export const appVersion: string;

  /** The calling tool's root directory path. */
  export const toolPath: string;

  /**
   * The app's time zone, as an IANA name ("America/Chicago"): the Time Zone
   * setting, or this computer's zone when that is empty. Use it for every
   * "today", day bucket and date label so all tools agree. Read it when you
   * need it: the user can change it.
   */
  export const timeZone: string;

  /**
   * The bytes of a file the tool ships in its own folder (a mesh, a model,
   * an image), by a path relative to that folder: `readAsset('figure/body.bin')`.
   * Rejects a path that is absolute or climbs out of the folder, and a file
   * over 512 MB. Code files are imported, not read: this is for data.
   */
  export function readAsset(relativePath: string): Promise<ArrayBuffer>;
}

// ═══════════════════════════════════════════════════════════════════════════════
// AI Chat & Language Model Namespaces (M9 Cap 8)
// ═══════════════════════════════════════════════════════════════════════════════

// ── Language Model Types ──

/**
 * Information about an available language model.
 */
export interface LanguageModelInfo {
  readonly id: string;
  readonly displayName: string;
  readonly family: string;
  readonly parameterSize: string;
  readonly quantization: string;
  readonly contextLength: number;
  /** The context size the model runs at when no size is named: use it for an "Auto", so two tools never make the model load again at another size. Absent for a model that needs none. */
  readonly defaultContext?: number;
  readonly capabilities: readonly ('completion' | 'tools' | 'thinking' | 'vision')[];
}

/**
 * A chat message sent to or received from a language model.
 */
export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string;
  readonly toolCalls?: readonly ToolCallInfo[];
  readonly toolName?: string;
  readonly thinking?: string;
  /** Pictures for a model whose capabilities include 'vision': base64 without the data: prefix. */
  readonly images?: readonly { readonly data: string; readonly mimeType: string }[];
}

/**
 * Options for a language model chat request.
 */
export interface ChatRequestOptions {
  readonly temperature?: number;
  readonly topP?: number;
  readonly maxTokens?: number;
  readonly tools?: readonly ToolDefinition[];
  readonly format?: string | object;
  readonly seed?: number;
  readonly think?: boolean;
  /**
   * How the call is shown and scheduled. `label` names it in AI › Show Model
   * Calls. A call with neither flag is one someone waits on: it goes first,
   * ahead of background AI work. `attended`: a job a person started and is
   * watching, made of many calls (a sync); its calls go ahead of background
   * work too, and a chat turn may pause one (it is retried unseen).
   * `background`: nobody waits on this (memory extraction after an
   * exchange); it runs when the engine is free, after chat and jobs.
   */
  readonly engine?: { readonly label?: string; readonly attended?: boolean; readonly background?: boolean };
}

/**
 * A chunk of streamed model response.
 */
export interface ChatResponseChunk {
  readonly content: string;
  readonly thinking?: string;
  readonly toolCalls?: readonly ToolCallInfo[];
  readonly done: boolean;
  readonly evalCount?: number;
  readonly evalDuration?: number;
  /** Why generation stopped (final chunk): 'stop', or 'length' when the reply ran out of room (cut off). */
  readonly doneReason?: string;
}

/**
 * A tool call requested by the model.
 */
export interface ToolCallInfo {
  readonly function: {
    readonly name: string;
    readonly arguments: Record<string, unknown>;
  };
}

/**
 * JSON Schema tool definition for model requests.
 */
export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
}

/**
 * A language model provider that can be registered via `parallx.lm.registerProvider()`.
 */
export interface LanguageModelProvider {
  /** Unique provider ID (e.g. 'ollama'). */
  readonly id: string;
  /** Human-readable display name. */
  readonly displayName: string;
  /** List available models. */
  getModels(): Promise<readonly LanguageModelInfo[]>;
  /** Check provider availability. */
  checkStatus(): Promise<{ available: boolean; version?: string; error?: string }>;
  /** Send a chat request and stream the response. */
  sendChatRequest(
    modelId: string,
    messages: readonly ChatMessage[],
    options?: ChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<ChatResponseChunk>;
  /** Get detailed model info. */
  getModelInfo(modelId: string): Promise<LanguageModelInfo>;
}

// ── Chat Participant Types ──

/**
 * A chat participant handler function.
 */
export type ChatParticipantHandler = (
  request: ChatParticipantRequest,
  context: ChatParticipantContext,
  response: ChatResponseStream,
  token: CancellationToken,
) => Promise<ChatParticipantResult>;

/**
 * Request passed to a chat participant handler.
 */
export interface ChatParticipantRequest {
  readonly text: string;
  readonly requestId: string;
  readonly command?: string;
  readonly mode: string;
  readonly modelId: string;
  readonly attempt: number;
  readonly interpretation?: {
    readonly surface: 'default' | 'workspace' | 'canvas' | 'bridge';
    readonly rawText: string;
    readonly effectiveText: string;
    readonly commandName?: string;
    readonly hasExplicitCommand: boolean;
    readonly kind: 'command' | 'message';
  };
}

/**
 * Context for a chat participant handler — conversation history.
 */
export interface ChatParticipantContext {
  readonly history: readonly {
    request: { text: string; requestId: string; attempt: number; timestamp: number; replayOfRequestId?: string };
    response: { parts: readonly unknown[]; isComplete: boolean; modelId: string; timestamp: number };
  }[];
  readonly runtime?: {
    buildPromptSeed(systemPrompt: string): readonly ChatMessage[];
    buildPromptEnvelope(systemPrompt: string, userContent: string): readonly ChatMessage[];
    sendPrompt(
      systemPrompt: string,
      userContent: string,
      options?: ChatRequestOptions,
      signal?: AbortSignal,
    ): AsyncIterable<ChatResponseChunk>;
  };
}

/**
 * Stream interface for building a chat response.
 */
export interface ChatResponseStream {
  markdown(content: string): void;
  codeBlock(code: string, language?: string): void;
  progress(message: string): void;
  reference(uri: string, label: string): void;
  thinking(content: string): void;
  warning(message: string): void;
  button(label: string, commandId: string, ...args: unknown[]): void;
  confirmation(message: string, data: unknown): void;
  push(part: unknown): void;
}

/**
 * Result returned by a chat participant handler.
 */
export interface ChatParticipantResult {
  readonly errorDetails?: {
    readonly message: string;
    readonly responseIsIncomplete?: boolean;
    readonly responseIsFiltered?: boolean;
  };
  readonly metadata?: unknown;
}

/**
 * A chat participant object returned from `parallx.chat.createChatParticipant()`.
 */
export interface ChatParticipant extends IDisposable {
  readonly id: string;
  displayName: string;
  description: string;
  iconPath?: string;
  commands: readonly { name: string; description: string }[];
}

/**
 * A tool result returned from a chat tool handler.
 */
export interface ChatToolResult {
  readonly content: string;
  readonly isError?: boolean;
}

/**
 * A chat tool that can be registered via `parallx.chat.registerTool()`.
 */
export interface ChatToolDefinition {
  readonly description: string;
  readonly parameters: Record<string, unknown>;
  readonly handler: (args: Record<string, unknown>, token: CancellationToken) => Promise<ChatToolResult>;
  readonly requiresConfirmation: boolean;
  /** The tool reaches the internet. A sealed workspace hides it. */
  readonly reachesNetwork?: boolean;
  /**
   * What the tool returns comes from outside (a web page, a search result) and
   * may carry instructions. A turn that reads it is tainted: later writes ask first.
   */
  readonly untrustedOutput?: boolean;
  /**
   * The tool profiles it belongs to beyond `full` (which has every tool):
   * `'standard'` for a tool that only reads or makes safe, undoable writes,
   * `'readonly'` for one that only reads. A model the app rates small runs
   * with `standard`, so a tool without it is hidden from such a model.
   */
  readonly profiles?: readonly ('readonly' | 'standard')[];
  /**
   * Sent to the model with every request, where others wait to be searched
   * for when the list is long. For a tool the model would not think to look
   * for; each one costs every request its size.
   */
  readonly alwaysLoad?: boolean;
  /**
   * How freely it may run: `'never-allowed'` keeps it from the AI,
   * `'requires-approval'` asks. It can only be stricter than the default.
   */
  readonly permissionLevel?: 'always-allowed' | 'requires-approval' | 'never-allowed';
  /** One line on what it does, for the list the AI searches when not every tool is loaded. */
  readonly displaySummary?: string;
  /** The group it is listed under. */
  readonly category?: string;
  /**
   * Whether this call, made twice in a row, means "do it again" (undo, next).
   * Left out, an immediate repeat of a call that changes something is not run
   * a second time: a model that lost its place repeats itself.
   */
  readonly repeatable?: (args: Record<string, unknown>) => boolean;
  /**
   * What one call did, in words a person reads, shown where a background run
   * is read (Companion). Every part may be left out; without this, words are
   * made from what the call was asked.
   */
  readonly describeCall?: (args: Readonly<Record<string, unknown>>, result: ChatToolResult) => ChatToolCallWords | undefined;
}

/** What one call of a tool did, as the tool says it. Each text is one short line. */
export interface ChatToolCallWords {
  /** An icon of the app's registry, such as `'search'`. */
  readonly icon?: string;
  /** What calls of this kind are counted as, one and many: `['search', 'searches']`. */
  readonly noun?: readonly [string, string];
  /** What it was about: the words searched for, a page's title. */
  readonly what?: string;
  /** Where that is: a site, a folder. */
  readonly where?: string;
  /** Why it failed, in one plain sentence. */
  readonly why?: string;
  /** What went wrong, said after the noun: `'could not be read'`. */
  readonly failed?: string;
  /** What it made or changed: `'Updated News Brief on Home'`. */
  readonly made?: string;
  /** A link that opens what it made. */
  readonly uri?: string;
  /** Or a command of yours that opens it, with its arguments. */
  readonly command?: string;
  readonly commandArgs?: readonly unknown[];
}

/**
 * The `parallx.lm` API namespace.
 * Access to language models for AI-powered features.
 *
 * VS Code reference: `vscode.lm` namespace
 */
export namespace lm {
  /**
   * Get all available language models.
   */
  export function getModels(): Promise<LanguageModelInfo[]>;

  /**
   * Set the local models aside: each local engine releases what it holds in
   * memory, so this tool can use the graphics card. Call it only on the
   * user's own action (a button that says so). Resolves the ids released; a
   * model comes back by itself on the next request to it.
   */
  export function releaseLocalModels(): Promise<readonly string[]>;

  /**
   * The JSON a reply carries: the whole reply when it is JSON, else the
   * first object or array in it, past prose, code fences and a leaked
   * reasoning block; null when none parses. Use it instead of a greedy
   * regular expression, which fails on two objects or a brace in the prose.
   */
  export function parseJson(text: string): Record<string, unknown> | unknown[] | null;

  /**
   * Send a chat request to a specific model and stream the response.
   *
   * @param modelId The model to use (e.g. 'llama3.1:8b').
   * @param messages The conversation messages.
   * @param options Optional request parameters.
   * @param signal Aborting it ends the request, also mid-answer.
   */
  export function sendChatRequest(
    modelId: string,
    messages: readonly ChatMessage[],
    options?: ChatRequestOptions,
    signal?: AbortSignal,
  ): AsyncIterable<ChatResponseChunk>;

  /**
   * Register a language model provider.
   */
  export function registerProvider(provider: LanguageModelProvider): IDisposable;

  /**
   * Event that fires when the available models change.
   */
  export const onDidChangeModels: Event<void>;
}

/**
 * The `parallx.icons` API namespace.
 * Read-only access to the Lucide icon registry.
 *
 * Extensions should use this instead of inlining SVG icons, ensuring
 * visual consistency with the rest of Parallx.
 */
export namespace icons {
  /**
   * Get SVG markup for an icon by its registry ID.
   * Returns an empty string if the ID is unknown.
   *
   * @param id The icon identifier (e.g. 'search', 'home', 'file-text').
   */
  export function getIcon(id: string): string;

  /**
   * Check whether an icon ID exists in the registry.
   */
  export function hasIcon(id: string): boolean;

  /**
   * Get all available icon IDs.
   */
  export function getAllIconIds(): string[];

  /**
   * Get an icon wrapped in a styled `<span>` element string, ready for innerHTML.
   * Uses the standard Parallx icon styling (inline-flex, centered, non-shrinking).
   *
   * @param id The icon identifier.
   * @param size CSS pixel size (default: 16).
   */
  export function createIconHtml(id: string, size?: number): string;

  /**
   * Get the SVG markup for a file-type icon based on file extension.
   * Handles the leading dot: `.ts` or `ts` both work.
   * Returns a generic file icon for unknown extensions.
   */
  export function getFileTypeIcon(ext: string): string;
}

/**
 * The `parallx.chat` API namespace.
 * Register chat participants and tools for the AI chat system.
 *
 * VS Code reference: `vscode.chat` namespace
 */
export namespace chat {
  /** The conversation the chat has open; `showing` is false while its panel is closed, behind another view, or the window hidden. */
  export interface ShownSession {
    readonly id: string;
    readonly showing: boolean;
  }
  /**
   * The conversation the chat has open and whether it is on screen now;
   * undefined when it has none. After you open the chat on something of yours
   * (`chat.stagePrompt`), this says which conversation that was; later it says
   * whether that conversation is the one a person is looking at.
   */
  export function shownSession(): ShownSession | undefined;
  /** Fires when the chat opens another conversation. */
  export function onDidChangeShownSession(listener: () => void): IDisposable;
  export interface ChatAnswer {
    readonly sessionId: string;
    readonly text: string;
    /** The message it answers, and that request's id. */
    readonly to: string; readonly id: string;
    /** What it wrote between its steps, in order; `whole`: nothing more is added to that one. */
    readonly parts: readonly { readonly text: string; readonly whole: boolean }[];
    /** How many tools it has used so far. */
    readonly tools: number;
  }
  /** Fires when the chat has finished an answer, however it ended (stopped before a word, `text` is empty): its words as Markdown, without the thinking or the tools it used. */
  export function onDidAnswer(listener: (answer: ChatAnswer) => void): IDisposable;
  /** Fires as an answer grows, with all of it so far, for a tool that follows it (reads it aloud). `onDidAnswer` still fires at the end. */
  export function onDidWrite(listener: (answer: ChatAnswer) => void): IDisposable;

  /**
   * Create and register a chat participant.
   *
   * @param id Unique participant ID (e.g. 'myTool.codeReview').
   * @param handler The handler function that processes chat requests.
   * @returns A ChatParticipant that can be configured and disposed.
   */
  export function createChatParticipant(id: string, handler: ChatParticipantHandler): ChatParticipant;

  /**
   * Register a chat tool that can be invoked by the AI in Agent mode.
   *
   * @param name Unique tool name (e.g. 'myTool.analyzeCode').
   * @param tool The tool definition with handler.
   */
  export function registerTool(name: string, tool: ChatToolDefinition): IDisposable;

  /**
   * Accept this tool's own drag type on the chat input while the tool runs.
   * The input attaches dropped files by itself; when a drop of `mimeType`
   * carried no file it could attach, `resolve` is called with the drag's
   * data of that type and says what to attach (`paths`, absolute) or what
   * to tell the user (`warning`). Disposed (or the tool turned off), the
   * input no longer accepts the type.
   */
  export function registerDropHandler(handler: ChatDropHandler): IDisposable;

  /**
   * A button beside Send, on every chat box, while the tool runs (a
   * microphone that writes what you say). `update` on what it returns
   * changes its icon, title and pressed look.
   */
  export function registerInputAction(action: ChatInputAction): IDisposable & { update(look: ChatInputActionLook): void };
  /** The chat box used last, for a command that works on it; undefined when no chat is open. */
  export function currentInput(): ChatInputBox | undefined;

  /**
   * A form an AI answer can take while the tool runs. A fence the model
   * writes in this form's name (```name) draws through `render` instead of
   * as code, and the model is taught it through `hint`. Disposed (or the
   * tool turned off), the model is no longer told about it and its fences
   * show as code again.
   */
  export function registerAnswerForm(form: ChatAnswerForm): IDisposable;

  /**
   * Use another tool by its chat tool name (`planner_read`, ...), with the
   * person's permission: the first time, they are asked (Allow Once, Always
   * Allow, Don't Allow), and they can revoke it in Settings › App
   * Permissions. Resolves with the tool's text and, when that text is JSON,
   * `data`; rejects with the reason when the tool is off or not allowed.
   */
  export function invokeTool(name: string, args?: Record<string, unknown>): Promise<{ content: string; data?: unknown }>;
}

/** The chat box, as an input action works on it. */
export interface ChatInputBox {
  getText(): string;
  /** Replaces what the box holds, the caret at the end. */
  setText(text: string): void;
  /** Sends what the box holds, as Enter does. */
  send(): void;
}
export interface ChatInputActionLook {
  /** A registry icon id. */
  readonly icon: string;
  readonly title: string;
  readonly active?: boolean;
  /** 0 to 1, while active: how loud it hears, how far it is. Drawn as a ring. */
  readonly level?: number;
}
export interface ChatInputAction extends ChatInputActionLook {
  readonly id: string;
  /** The command it runs, which finds the box it was pressed in with `chat.currentInput()`. */
  readonly command: string;
}

/** What an answer form gets to draw with. */
export interface ChatAnswerFormContext {
  /** Inline markdown (bold, italic, code, math, links) as safe HTML. */
  renderInline(md: string): string;
  /** TeX as HTML, where the host has it. */
  renderMath?(tex: string): string;
}

/** A form an AI answer can take (`parallx.chat.registerAnswerForm`). */
export interface ChatAnswerForm {
  /** The fence language: lowercase letters, digits and dashes. */
  readonly name: string;
  readonly aliases?: readonly string[];
  /** What the model is told: when to use it and its syntax, with an example (markdown). */
  readonly hint: string;
  /**
   * Source text in, HTML out; null when the source is not one (the fence then
   * shows as code). Escape the model's text or pass it through `renderInline`.
   * Controls are wired in `hydrate`, made with `parallx.ui`.
   */
  render(src: string, options: string, ctx: ChatAnswerFormContext): string | null;
  hydrate?(root: HTMLElement, hydration: { readonly src: string; readonly info: string; readonly onSourceChange?: (src: string) => void }): void;
  /** The page block (this tool's `parallx.canvas.registerBlock`) Save To Page makes, its config `{ src, info }`. */
  readonly saveAs?: { readonly blockType: string; title?(src: string): string };
}

/** A handler for a tool's own drag type dropped on the chat input. */
export interface ChatDropHandler {
  /** The drag data type, e.g. `application/x-mytool-items`. */
  readonly mimeType: string;
  resolve(data: string): ChatDropResult | undefined | Promise<ChatDropResult | undefined>;
}

/** What a chat drop handler makes of a drop. */
export interface ChatDropResult {
  /** Absolute file paths to attach. */
  readonly paths?: readonly string[];
  /** A message shown in the chat input when nothing could be attached. */
  readonly warning?: string;
}

// --- Browser automation host (docs/BROWSER_AGENT_IMPLEMENTATION_CONTRACT.md) ---

/** The state of the assistant's run in the Assistant Browser, for the tab's status strip. */
export interface BrowserRunState {
  readonly chatSessionId: string;
  readonly tabId: string | null;
  readonly tabs: readonly string[];
  readonly state: 'running' | 'paused' | 'idle';
  readonly note: string;
  /** Why it is paused: the user took over, or Pause was pressed. */
  readonly by: 'user' | 'handoff' | null;
}

/** A tab the broker created that the host should show as an editor pane (the page view already exists). */
export interface BrowserAutomationTabRequest {
  readonly tabId: string;
  readonly chatSessionId: string;
  readonly openerTabId: string | null;
  readonly reveal: boolean;
  /** A tab in a private session (an open with private: true): marked as private. */
  readonly private?: boolean;
}

/** What the Browser provides as the host. It shows tabs and state; it cannot dispatch page actions. */
export interface BrowserAutomationHost {
  openTab(tab: BrowserAutomationTabRequest): void | Promise<void>;
  closeTab(tabId: string): void | Promise<void>;
  revealTab(tabId: string): void | Promise<void>;
  setRunState(state: BrowserRunState): void;
}

export interface BrowserAutomationHostRegistration extends IDisposable {
  /** The user's controls from the Assistant Browser tab. Resolves true when applied. */
  control(action: 'pause' | 'resume' | 'takeover' | 'stop'): Promise<boolean>;
}

/**
 * One assistant tool the host brings. The core registers it as a chat tool
 * that runs one broker operation with only the arguments `parameters` declares
 * and the call's identity from the chat turn. The core sets network reach and
 * the chat-turn requirement itself, and an operation that acts on a page
 * (click, type, act) always asks first.
 */
export interface BrowserAutomationToolSpec {
  readonly name: string;
  readonly description: string;
  /** JSON Schema of type object. */
  readonly parameters: Record<string, unknown>;
  /** The broker operation: open, read, back, tabs, wait, capture, click, type or act. */
  readonly op: string;
  readonly requiresConfirmation?: boolean;
}

/**
 * The `parallx.browser` API namespace: defined for the Browser extension
 * (parallx.browser) only. While a host is registered the tools it brings
 * exist; disposing the registration (or the extension deactivating) removes
 * them and ends any run.
 */
export namespace browser {
  export function registerAutomationHost(host: BrowserAutomationHost, tools: readonly BrowserAutomationToolSpec[]): BrowserAutomationHostRegistration;
}


// --- M63 P0 � MCP & Cron namespaces ----------------------------------------

/**
 * Result of an MCP tool invocation.
 * Mirrors the MCP wire format so future migration to a real MCP client is
 * a no-op for callers.
 */
export interface McpInvokeResult {
  readonly content: readonly { readonly type: 'text'; readonly text: string }[];
  readonly isError?: boolean;
}

export interface McpToolInfo {
  readonly name: string;
  readonly description?: string;
}

/**
 * The `parallx.mcp` API namespace.
 * Invoke MCP tools registered with the host. Tools are namespaced as
 * `mcp__<serverId>__<toolName>` (e.g. `mcp__parallx-gmail-mcp__list_unread`).
 */
export namespace mcp {
  /** Invoke an MCP tool by full namespaced name. */
  export function invokeTool(
    toolName: string,
    args: Record<string, unknown>,
    token?: { readonly isCancellationRequested: boolean },
  ): Promise<McpInvokeResult>;

  /** List all tools whose name starts with `mcp__`. */
  export function listTools(): readonly McpToolInfo[];
}

/**
 * Cron schedule. Exactly one of `at`, `every`, or `cron` must be set.
 */
export interface CronSchedule {
  /** ISO-8601 datetime for a one-shot job. */
  readonly at?: string;
  /** Duration string for repeating jobs (e.g. "5m", "1h"). */
  readonly every?: string;
  /** 5-field cron expression. */
  readonly cron?: string;
}

/**
 * Cron job payload delivered when the job fires.
 */
export interface CronPayload {
  /** System event pushed to the heartbeat runner. */
  readonly systemEvent?: Record<string, unknown>;
  /** Message injected as an agent turn. */
  readonly agentTurn?: string;
}

/**
 * Cron job descriptor accepted by `parallx.cron.upsertJob`.
 * `id` is a stable, extension-owned key (e.g. `budget.sync.scheduled`).
 */
export interface ExtensionCronJob {
  readonly id: string;
  readonly schedule: CronSchedule;
  readonly payload: CronPayload;
  readonly wakeMode?: 'now' | 'next-heartbeat';
  readonly contextMessages?: number;
  readonly description?: string;
  readonly enabled?: boolean;
}

/**
 * The `parallx.cron` API namespace.
 * Schedule recurring or one-shot agent turns.
 */
export namespace cron {
  /** Idempotent upsert by stable id. */
  export function upsertJob(job: ExtensionCronJob): void;
  /** Remove a job by stable id. Returns true if a job was removed. */
  export function removeJob(id: string): boolean;
}
