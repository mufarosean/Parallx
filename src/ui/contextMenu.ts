// contextMenu.ts — reusable context-menu / dropdown component
//
// Shows a positioned overlay with menu items, optional keybinding labels,
// group separators, keyboard navigation, and click-outside-to-dismiss.
// Follows VS Code's ContextMenuHandler / Menu pattern adapted for Parallx.
//
// VS Code reference:
//   - src/vs/platform/contextview/browser/contextMenuHandler.ts
//   - src/vs/base/browser/ui/menu/menu.ts
//   - src/vs/base/browser/ui/contextview/contextview.ts

import { Disposable, toDisposable } from '../platform/lifecycle.js';
import { Emitter, Event } from '../platform/events.js';
import { layoutPopup } from './dom.js';
import { createIconElement } from './iconRegistry.js';
import { scene } from './scene.js';
import { enterMode, type ModeHandle } from './interactionMode.js';

// ─── Types ───────────────────────────────────────────────────────────────────

/** A single menu entry. */
export interface IContextMenuItem {
  /** Unique identifier for this item (e.g. command ID). */
  readonly id: string;
  /** Display label shown in the menu. */
  readonly label: string;
  /** Optional keybinding display string (e.g. "Ctrl+B"). */
  readonly keybinding?: string;
  /** Optional group key for visual separation. */
  readonly group?: string;
  /** Optional sort order within a group. */
  readonly order?: number;
  /** Whether this item is disabled (grayed out, not clickable). */
  readonly disabled?: boolean;
  /** Optional submenu items — renders an arrow indicator and opens a child menu on hover. */
  readonly submenu?: readonly IContextMenuItem[];
  /** Optional icon renderer — appends an icon element into the provided container span. */
  readonly renderIcon?: (container: HTMLElement) => void;
  /** Optional extra CSS class(es) added to the row element (e.g. for danger styling). */
  readonly className?: string;
  /**
   * Checked state. A menu with any checkable item reserves a mark column on
   * EVERY row, so labels line up whether or not a given row is checked.
   */
  readonly checked?: boolean;
  /** Tooltip on the row: a disabled item's reason, a longer explanation. */
  readonly tooltip?: string;
  /**
   * A choice among several the menu sets together (a model and a size): it
   * stays open on select. A checkable one takes the mark from the other
   * checkable rows of its group; `setItems` redraws when more changes.
   */
  readonly keepOpen?: boolean;
}

/** Anchor specification for positioning the menu. */
export interface IContextMenuAnchor {
  readonly x: number;
  readonly y: number;
}

/** Options for the context menu. */
export interface IContextMenuOptions {
  /** Items to show. */
  readonly items: readonly IContextMenuItem[];
  /** Where to position the menu — a point `{x, y}` or a `DOMRect`. */
  readonly anchor: IContextMenuAnchor | DOMRect;
  /**
   * Preferred placement relative to a DOMRect anchor.
   * Ignored for point anchors. Default: `'below'`.
   * Passed through to `layoutPopup`.
   */
  readonly anchorPosition?: 'below' | 'above' | 'right' | 'right-end' | 'left';
  /** Whether to auto-select the first item. Default false. */
  readonly autoSelectFirst?: boolean;
  /**
   * False: focus still moves into the menu, but no row is armed until an arrow key
   * (a menu opened by the mouse over a web page, as a browser's is: Enter runs nothing). Default true.
   */
  readonly armFirst?: boolean;
  /** The menu's name in the scene (docs/SELF_DESCRIBING_UI_DESIGN.md); 'Menu' when absent. */
  readonly label?: string;
  /** Additional CSS class(es) for the root element. */
  readonly className?: string;
  /**
   * One of the three menu sizes (px-tokens.css): its least width and its
   * height cap. Without it a menu is as wide as its items, from small to
   * large, and as tall as the large cap.
   */
  readonly size?: 'sm' | 'md' | 'lg';
}

/** Fired when an item is selected. */
export interface IContextMenuSelectEvent {
  readonly item: IContextMenuItem;
}

// ─── ContextMenu ─────────────────────────────────────────────────────────────

/**
 * A floating menu positioned at an anchor point.
 *
 * Usage:
 * ```ts
 * const ctxMenu = ContextMenu.show({
 *   items: [{ id: 'copy', label: 'Copy', keybinding: 'Ctrl+C' }],
 *   anchor: { x: event.clientX, y: event.clientY },
 * });
 * ctxMenu.onDidSelect(e => console.log('selected', e.item.id));
 * // ctxMenu auto-disposes when dismissed, or call ctxMenu.dispose() manually.
 * ```
 */
export class ContextMenu extends Disposable {

  // ── Events ──

  private readonly _onDidSelect = this._register(new Emitter<IContextMenuSelectEvent>());
  readonly onDidSelect: Event<IContextMenuSelectEvent> = this._onDidSelect.event;

  // App-wide selection tap: ContextMenu is the ONE menu component, so a single
  // static subscription observes every menu choice in the workbench and in
  // extensions (activity journal). Fired alongside each instance's onDidSelect.
  private static readonly _onDidSelectAny = new Emitter<IContextMenuSelectEvent>();
  static readonly onDidSelectAny: Event<IContextMenuSelectEvent> = ContextMenu._onDidSelectAny.event;

  private readonly _onDidDismiss = this._register(new Emitter<void>());
  readonly onDidDismiss: Event<void> = this._onDidDismiss.event;

  // ── DOM ──

  private readonly _el: HTMLElement;
  private readonly _itemEls: HTMLElement[] = [];
  /** The items shown now: the options' at first, then each setItems(). */
  private _items: readonly IContextMenuItem[];
  private _highlightIndex = -1;
  /** Opened from a button or another menu, not while typing: the highlighted row has focus. */
  private _focusRows = false;

  // ── Submenus ──

  private _activeSubmenu: ContextMenu | null = null;
  private _submenuTimer: ReturnType<typeof setTimeout> | null = null;

  // ── Lifecycle ──

  private _dismissed = false;
  private _mode: ModeHandle | undefined;

  private _scrollAnchor: Element | null = null;

  private constructor(private readonly _options: IContextMenuOptions) {
    super();

    // Build root element
    this._el = document.createElement('div');
    this._el.classList.add('context-menu');
    if (_options.size) this._el.classList.add(`context-menu--${_options.size}`);
    if (_options.className) {
      this._el.classList.add(_options.className);
    }
    this._el.setAttribute('role', 'menu');
    this._items = _options.items;

    // An open menu is a surface of the scene while it is open; its rows are
    // its controls. Both leave with the menu.
    this._register(scene.register({ id: 'contextMenu', kind: 'surface', owner: 'core', label: _options.label ?? 'Menu', element: this._el }));

    // Render items
    this._renderItems(_options.items);

    // Mount (must be in DOM before layoutPopup can measure)
    // What the menu hangs from, read before the menu covers the spot: a scroll that moves it closes the menu.
    const anchorAt = { x: _options.anchor.x + 1, y: _options.anchor.y + 1 }; // a point, or a rect's corner
    this._scrollAnchor = (document.activeElement && document.activeElement !== document.body ? document.activeElement : null) ?? document.elementFromPoint?.(anchorAt.x, anchorAt.y) ?? null;
    document.body.appendChild(this._el);

    // Position via universal viewport-aware utility
    layoutPopup(this._el, _options.anchor, {
      position: _options.anchorPosition,
      gap: 2,
    });

    // Auto-select first if requested
    if (_options.autoSelectFirst && this._itemEls.length > 0) {
      this._highlight(0);
    }

    // The menu is an INTERACTION MODE (interactionMode.ts): the subsystem
    // owns Escape, outside-press, window-blur and anchored-scroll exits,
    // the mode stack (a menu over the palette no longer grabs the
    // palette's keys), and focus return. This replaced a hand-rolled
    // document-capture keyboard grab that preventDefaulted Enter and
    // arrows UNCONDITIONALLY while focus stayed in the underlying
    // editable — the engine of the eaten-keystrokes bug class.
    this._mode = enterMode({
      id: 'context-menu',
      ownedRoots: () => [this._el],
      exitOnScroll: true,
      scrollAnchor: () => this._scrollAnchor,
      onExit: () => this._completeDismiss(),
      onKeydown: (e) => this._handleKeydown(e),
    });

    // Opened from a button or from another menu, focus moves into the menu,
    // so a screen reader reads each row as the arrows move and Escape hands
    // focus back (the mode's focus return). Opened while typing in a field
    // or a page, or with nothing focused, focus stays where it is, as before.
    const opener = document.activeElement;
    this._focusRows = opener instanceof HTMLElement && opener !== document.body && !opener.isContentEditable && !/^(INPUT|TEXTAREA|SELECT)$/.test(opener.tagName);
    // A screen reader names the menu: by the control that opened it ("More Actions"), else "Menu".
    this._el.setAttribute('aria-label', (this._focusRows && ((opener as HTMLElement).getAttribute('aria-label') || (opener as HTMLElement).title || (opener as HTMLElement).textContent || '').trim().replace(/\s+/g, ' ').replace(/…$/, '').slice(0, 60)) || 'Menu');
    if (this._focusRows) {
      const first = this._getEnabledIndices()[0];
      if (this._highlightIndex >= 0) this._itemEls[this._highlightIndex]?.focus({ preventScroll: true });
      else if (first !== undefined && _options.armFirst !== false) this._highlight(first);
    }

    // A pointer that LEAVES the menu un-arms it: merely grazing a row on
    // the way elsewhere must not leave that row primed for Enter.
    this._el.addEventListener('mouseleave', () => {
      if (!this._activeSubmenu) this._highlight(-1);
    });

    // Clean up DOM, submenus, and the mode on dispose — including the
    // direct-dispose path some callers use instead of dismiss().
    this._register(toDisposable(() => {
      this._mode?.exit();
      this._cancelSubmenu();
      if (this._el.parentNode) this._el.remove();
    }));
  }

  /** Static factory — creates and returns a new ContextMenu. */
  static show(options: IContextMenuOptions): ContextMenu {
    return new ContextMenu(options);
  }

  override dispose(): void {
    // Exit the mode BEFORE the registered disposables run: dismissal must
    // fire while the emitters are still alive, whichever path got here —
    // including callers that dispose() directly instead of dismiss().
    this._mode?.exit();
    super.dispose();
  }

  /** Programmatically dismiss the menu. */
  dismiss(): void {
    if (this._mode?.isActive) {
      this._mode.exit();
    } else {
      this._completeDismiss();
    }
  }

  /** The ONE dismissal path — reached from every exit route. */
  private _completeDismiss(): void {
    if (this._dismissed) return;
    this._dismissed = true;
    this._onDidDismiss.fire();
    this.dispose();
  }

  /**
   * Keyboard while this menu is the TOPMOST mode. The contract that
   * fixes the eaten-keystrokes class: navigation keys are consumed only
   * when they MEAN navigation — Enter fires only an ARMED row (and when
   * nothing is armed, the menu gets out of the way and lets the key
   * reach its real target); Home/End stay with the editable unless a row
   * is armed.
   */
  private _handleKeydown(e: KeyboardEvent): boolean {
    const enabledIndices = this._getEnabledIndices();
    switch (e.key) {
      case 'ArrowDown': {
        const next = this._nextEnabled(this._highlightIndex, 1, enabledIndices);
        if (next >= 0) this._highlight(next);
        return true;
      }
      case 'ArrowUp': {
        const prev = this._nextEnabled(this._highlightIndex, -1, enabledIndices);
        if (prev >= 0) this._highlight(prev);
        return true;
      }
      case 'Home': {
        if (this._highlightIndex < 0) return false;
        if (enabledIndices.length) this._highlight(enabledIndices[0]);
        return true;
      }
      case 'End': {
        if (this._highlightIndex < 0) return false;
        if (enabledIndices.length) this._highlight(enabledIndices[enabledIndices.length - 1]);
        return true;
      }
      // A row with a submenu opens it (its first row armed, because the
      // focused row opened it); Left in a submenu closes it, back to its row.
      case 'ArrowRight': {
        const armed = this._items[this._highlightIndex];
        if (!armed?.submenu?.length || armed.disabled) return false;
        this._cancelSubmenu();
        this._showSubmenu(armed, this._itemEls[this._highlightIndex]);
        return true;
      }
      case 'ArrowLeft': {
        if (!this._el.classList.contains('context-menu--submenu')) return false;
        this.dismiss();
        return true;
      }
      case 'Enter': {
        const armed = this._items[this._highlightIndex];
        if (armed?.submenu?.length && !armed.disabled) {
          this._cancelSubmenu();
          this._showSubmenu(armed, this._itemEls[this._highlightIndex]);
          return true;
        }
        if (this._highlightIndex >= 0) {
          const items = this._items.filter(i => !i.disabled);
          const pos = enabledIndices.indexOf(this._highlightIndex);
          if (pos >= 0 && pos < items.length) this._select(items[pos]);
          return true;
        }
        // Nothing armed: the user is typing. Step aside, pass the key.
        this._mode?.exit();
        return false;
      }
      // Tab leaves a menu: it closes, and focus goes back to its opener.
      case 'Tab': {
        this.dismiss();
        return true;
      }
      default:
        return false;
    }
  }

  // ── Rendering ──────────────────────────────────────────────────────────

  /**
   * Show other items in the open menu, in place (a keepOpen choice that
   * changes what else is offered). The armed row stays armed when it is
   * still there; the menu is laid out again against its anchor.
   */
  setItems(items: readonly IContextMenuItem[]): void {
    if (this._dismissed) return;
    this._cancelSubmenu();
    const armed = this._highlightIndex;
    this._items = items;
    this._itemEls.length = 0;
    this._el.replaceChildren();
    this._renderItems(items);
    layoutPopup(this._el, this._options.anchor, { position: this._options.anchorPosition, gap: 2 });
    if (armed >= 0 && armed < this._itemEls.length && !items[armed]?.disabled) this._highlight(armed);
    else this._highlightIndex = -1;
  }

  private _renderItems(items: readonly IContextMenuItem[]): void {
    let lastGroup: string | undefined;
    this._el.classList.toggle('context-menu--has-checks', items.some((it) => it.checked !== undefined));

    for (const item of items) {
      // Group separator
      if (lastGroup !== undefined && item.group !== lastGroup) {
        const sep = document.createElement('div');
        sep.classList.add('context-menu-separator');
        sep.setAttribute('role', 'separator');
        this._el.appendChild(sep);
      }
      lastGroup = item.group;

      const row = document.createElement('div');
      row.classList.add('context-menu-item');
      if (item.disabled) {
        row.classList.add('context-menu-item--disabled');
        // Said as unavailable to a screen reader too, not only drawn gray.
        row.setAttribute('aria-disabled', 'true');
      }
      if (item.className) {
        row.classList.add(item.className);
      }
      row.setAttribute('role', item.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
      row.tabIndex = -1;
      if (item.checked !== undefined) row.setAttribute('aria-checked', String(!!item.checked));
      if (item.tooltip) row.title = item.tooltip;
      this._register(scene.register({
        id: `contextMenu.${item.id}`, kind: item.checked === undefined ? 'button' : 'toggle', owner: '', label: item.label, element: row,
        hint: item.tooltip,
        state: () => (item.checked === undefined ? { kind: 'enabled', value: !item.disabled } : { kind: 'pressed', value: row.getAttribute('aria-checked') === 'true' }),
      }));

      // Mark column (present on every row once any item in this menu is checkable)
      if (this._el.classList.contains('context-menu--has-checks')) {
        const check = document.createElement('span');
        check.classList.add('context-menu-item-check');
        if (item.checked) check.textContent = '\u2713';
        row.appendChild(check);
      }

      // Icon (optional)
      if (item.renderIcon) {
        const iconSpan = document.createElement('span');
        iconSpan.classList.add('context-menu-item-icon');
        item.renderIcon(iconSpan);
        row.appendChild(iconSpan);
      }

      // Label
      const label = document.createElement('span');
      label.classList.add('context-menu-item-label');
      label.textContent = item.label;
      row.appendChild(label);

      // Submenu arrow indicator
      if (item.submenu && item.submenu.length > 0) {
        row.classList.add('context-menu-item--has-submenu');
        row.setAttribute('aria-haspopup', 'menu');
        const arrow = document.createElement('span');
        arrow.classList.add('context-menu-submenu-arrow');
        arrow.appendChild(createIconElement('chevron-right', 12)); // the app's chevron, not a text arrow
        row.appendChild(arrow);
      } else if (item.keybinding) {
        // Keybinding (only when no submenu)
        const kb = document.createElement('span');
        kb.classList.add('context-menu-item-keybinding');
        kb.textContent = item.keybinding;
        row.appendChild(kb);
      }

      // Click
      if (!item.disabled) {
        if (item.submenu && item.submenu.length > 0) {
          // Submenu items open on click too
          row.addEventListener('click', (e) => {
            e.stopPropagation();
            this._showSubmenu(item, row);
          });
        } else {
          row.addEventListener('click', (e) => {
            e.stopPropagation();
            this._select(item);
          });
        }
      }

      // Hover highlight + submenu management. A pointer that only sat still
      // while the menu appeared under it (Chromium sends that a hover with no
      // movement) does not take the highlight from the keyboard.
      row.addEventListener('mousemove', (e) => {
        if ((e.movementX === 0 && e.movementY === 0) || this._highlightIndex === this._itemEls.indexOf(row)) return;
        if (!item.disabled) {
          this._highlight(this._itemEls.indexOf(row));
        }
        if (item.submenu && item.submenu.length > 0 && !item.disabled) {
          this._scheduleSubmenu(item, row);
        } else {
          this._cancelSubmenu();
        }
      });

      this._itemEls.push(row);
      this._el.appendChild(row);
    }
  }

  // ── Highlight / selection ──────────────────────────────────────────────

  private _highlight(index: number): void {
    for (let i = 0; i < this._itemEls.length; i++) {
      this._itemEls[i].classList.toggle('context-menu-item--selected', i === index);
    }
    this._highlightIndex = index;
    this._itemEls[index]?.scrollIntoView?.({ block: 'nearest' });
    if (this._focusRows) this._itemEls[index]?.focus({ preventScroll: true });
  }

  private _select(item: IContextMenuItem): void {
    if (item.keepOpen && item.checked !== undefined && this._items.some((it) => it.id === item.id)) {
      // The mark moves first, so a handler that redraws (setItems) wins.
      this._items = this._items.map((it) => (it.group === item.group && it.checked !== undefined && !it.submenu)
        ? { ...it, checked: it.id === item.id }
        : it);
      this._itemEls.forEach((row, i) => {
        const it = this._items[i];
        if (!it || it.group !== item.group || it.checked === undefined) return;
        row.setAttribute('aria-checked', String(!!it.checked));
        const mark = row.querySelector('.context-menu-item-check');
        if (mark) mark.textContent = it.checked ? '\u2713' : '';
      });
    }
    this._onDidSelect.fire({ item });
    // Fired here (not in the submenu-forward path) so every selection —
    // including submenu items — reaches the static tap exactly once.
    ContextMenu._onDidSelectAny.fire({ item });
    if (!item.keepOpen) this.dismiss();
  }

  // ── Submenu management ─────────────────────────────────────────────────

  private _scheduleSubmenu(item: IContextMenuItem, row: HTMLElement): void {
    this._cancelSubmenu();
    this._submenuTimer = setTimeout(() => {
      this._showSubmenu(item, row);
    }, 200);
  }

  private _cancelSubmenu(): void {
    if (this._submenuTimer) {
      clearTimeout(this._submenuTimer);
      this._submenuTimer = null;
    }
    if (this._activeSubmenu) {
      this._activeSubmenu.dismiss();
      this._activeSubmenu = null;
    }
  }

  private _showSubmenu(item: IContextMenuItem, row: HTMLElement): void {
    if (!item.submenu || item.submenu.length === 0) return;

    // Dismiss any existing submenu
    if (this._activeSubmenu) {
      this._activeSubmenu.dismiss();
      this._activeSubmenu = null;
    }

    // Position to the right of the parent row (layoutPopup handles flipping)
    const rowRect = row.getBoundingClientRect();
    const sub = ContextMenu.show({
      items: item.submenu,
      anchor: rowRect,
      anchorPosition: 'right',
      className: 'context-menu--submenu',
    });

    // Forward submenu selections to the parent menu's onDidSelect
    sub.onDidSelect((e) => {
      this._onDidSelect.fire(e);
      this.dismiss();
    });

    sub.onDidDismiss(() => {
      if (this._activeSubmenu === sub) {
        this._activeSubmenu = null;
      }
    });

    this._activeSubmenu = sub;
  }

  // ── Keyboard ───────────────────────────────────────────────────────────

  private _getEnabledIndices(): number[] {
    const result: number[] = [];
    for (let i = 0; i < this._itemEls.length; i++) {
      if (!this._itemEls[i].classList.contains('context-menu-item--disabled')) {
        result.push(i);
      }
    }
    return result;
  }

  private _nextEnabled(from: number, direction: 1 | -1, enabled: number[]): number {
    if (enabled.length === 0) return -1;
    const currentPos = enabled.indexOf(from);
    if (currentPos < 0) {
      return direction === 1 ? enabled[0] : enabled[enabled.length - 1];
    }
    const nextPos = currentPos + direction;
    if (nextPos < 0 || nextPos >= enabled.length) return from;
    return enabled[nextPos];
  }

  // ── Outside click ──────────────────────────────────────────────────────

}

// ─── Extension-facing surface ────────────────────────────────────────────────
// `api.ui.showContextMenu` maps the flat shape extensions build (separator as
// an item, handlers on the items, nested submenus) onto the core model above.
// It lives here, beside the component, so a test exercises exactly what an
// extension gets rather than a stand-in.

/** One entry of an extension context menu (`api.ui.showContextMenu`). */
export interface IExtensionMenuItem {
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
  readonly submenu?: ReadonlyArray<IExtensionMenuItem>;
  /**
   * The menu stays open when this is chosen: one of several choices set
   * together (a model, then a size). A checked choice takes the mark from the
   * other checkable rows between the same separators; call `update` on the
   * returned handle when the choice changes what else the menu offers.
   */
  readonly keepOpen?: boolean;
  readonly onSelect?: () => void;
}

/** The open menu: `update` shows other items in place, `dispose` closes it. */
export interface IExtensionMenuHandle {
  update(items: ReadonlyArray<IExtensionMenuItem>): void;
  dispose(): void;
}

/** Where an extension context menu opens: a point, a rect, or the element it belongs to. */
export type ExtensionMenuAnchor = IContextMenuAnchor | DOMRect | HTMLElement;

export interface IExtensionMenuOptions {
  /** Runs once the menu has closed, whether by selection or dismissal. */
  readonly onClose?: () => void;
  /** Placement relative to a rect or element anchor. Default: below. */
  readonly anchorPosition?: 'below' | 'above' | 'right' | 'right-end' | 'left';
  /** The first entry is highlighted as the menu opens: for a menu opened by a key, so Enter takes it. */
  readonly autoSelectFirst?: boolean;
}

export function showExtensionContextMenu(
  anchor: ExtensionMenuAnchor,
  items: ReadonlyArray<IExtensionMenuItem>,
  options?: IExtensionMenuOptions,
  renderIcon?: (icon: string, container: HTMLElement) => void,
): IExtensionMenuHandle {
  // Separators become group boundaries, which the core draws as dividers.
  // Submenus map recursively, and every row gets a unique id: the core
  // forwards a submenu selection to the parent menu, which must still find
  // the handler.
  const handlers = new Map<string, () => void>();
  let seq = 0;
  const toCore = (list: ReadonlyArray<IExtensionMenuItem>): IContextMenuItem[] => {
    let group = 0;
    const out: IContextMenuItem[] = [];
    for (const it of list) {
      if (it.separator) { group++; continue; }
      const id = `ext-ctx-${seq++}`;
      if (it.onSelect) handlers.set(id, it.onSelect);
      const icon = it.icon;
      out.push({
        id,
        label: it.label ?? '',
        group: String(group),
        disabled: it.disabled,
        checked: it.checked,
        tooltip: it.tooltip,
        keybinding: it.keybinding,
        keepOpen: it.keepOpen,
        className: it.danger ? 'context-menu-item--danger' : undefined,
        renderIcon: icon && renderIcon ? (c: HTMLElement) => renderIcon(icon, c) : undefined,
        submenu: it.submenu && it.submenu.length > 0 ? toCore(it.submenu) : undefined,
      });
    }
    return out;
  };
  const rect: IContextMenuAnchor | DOMRect = 'getBoundingClientRect' in anchor ? (anchor as HTMLElement).getBoundingClientRect() : anchor;
  const menu = ContextMenu.show({ items: toCore(items), anchor: rect, anchorPosition: options?.anchorPosition, autoSelectFirst: options?.autoSelectFirst });
  menu.onDidSelect((e) => { handlers.get(e.item.id)?.(); });
  if (options?.onClose) menu.onDidDismiss(options.onClose);
  return {
    update: (next) => { handlers.clear(); menu.setItems(toCore(next)); },
    dispose: () => menu.dismiss(),
  };
}
