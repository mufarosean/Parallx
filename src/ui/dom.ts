// dom.ts — DOM helper utilities for UI components
//
// Lightweight DOM creation and event management utilities.
// Mirrors the subset of VS Code's `src/vs/base/browser/dom.ts` needed
// by the component library.

import './ui.css';

import { IDisposable, toDisposable } from '../platform/lifecycle.js';
import { enterMode } from './interactionMode.js';

// ─── Element Creation ────────────────────────────────────────────────────────

/**
 * Create an HTML element with optional CSS classes and children.
 *
 * Usage:
 *   $('div.my-class.another-class')          → <div class="my-class another-class">
 *   $('span.label', 'Hello')                 → <span class="label">Hello</span>
 *   $('div.parent', childElement, 'text')     → <div class="parent"><child/>text</div>
 *
 * VS Code reference: `src/vs/base/browser/dom.ts` → `$()` helper.
 */
export function $<K extends keyof HTMLElementTagNameMap>(
  descriptor: K,
  ...children: (HTMLElement | string)[]
): HTMLElementTagNameMap[K];
export function $(
  descriptor: string,
  ...children: (HTMLElement | string)[]
): HTMLElement;
export function $(
  descriptor: string,
  ...children: (HTMLElement | string)[]
): HTMLElement {
  const parts = descriptor.split('.');
  const tag = parts[0] || 'div';
  const el = document.createElement(tag);

  for (let i = 1; i < parts.length; i++) {
    if (parts[i]) {
      el.classList.add(parts[i]);
    }
  }

  for (const child of children) {
    if (typeof child === 'string') {
      el.appendChild(document.createTextNode(child));
    } else {
      el.appendChild(child);
    }
  }

  return el;
}

// ─── Tree Manipulation ───────────────────────────────────────────────────────

/**
 * Append one or more child elements to a parent. Returns the parent.
 */
export function append(parent: HTMLElement, ...children: HTMLElement[]): HTMLElement {
  for (const child of children) {
    parent.appendChild(child);
  }
  return parent;
}

/**
 * Remove all children from an element.
 */
export function clearNode(element: HTMLElement): void {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
}

// ─── Disposable Event Listeners ──────────────────────────────────────────────

/**
 * Add a DOM event listener that returns an IDisposable for cleanup.
 *
 * VS Code reference: `src/vs/base/browser/dom.ts` → `addDisposableListener()`.
 */
export function addDisposableListener<K extends keyof HTMLElementEventMap>(
  element: HTMLElement | Window | Document,
  type: K,
  handler: (event: HTMLElementEventMap[K]) => void,
  options?: boolean | AddEventListenerOptions,
): IDisposable {
  element.addEventListener(type, handler as EventListener, options);
  return toDisposable(() => {
    element.removeEventListener(type, handler as EventListener, options);
  });
}

// ─── Visibility ──────────────────────────────────────────────────────────────

/**
 * Hide an element via `display: none`.
 */
export function hide(element: HTMLElement): void {
  element.style.display = 'none';
}

/**
 * Show an element (removes inline `display: none`).
 * @param displayValue The CSS display value to restore (default: '').
 */
export function show(element: HTMLElement, displayValue = ''): void {
  element.style.display = displayValue;
}

// ─── Class Toggling ──────────────────────────────────────────────────────────

/**
 * Conditionally toggle a CSS class on an element.
 */
export function toggleClass(element: HTMLElement, className: string, condition: boolean): void {
  element.classList.toggle(className, condition);
}

// ─── Popup Viewport Layout ──────────────────────────────────────────────

/**
 * Options for {@link layoutPopup}.
 */
export interface IPopupLayoutOptions {
  /**
   * Preferred placement relative to a rect anchor. Ignored for point anchors.
   * - `'below'`  — below anchor, left-aligned  (dropdown / menu default)
   * - `'above'`  — above anchor, left-aligned
   * - `'right'`  — to the right, top-aligned    (submenu default)
   * - `'left'`   — to the left, top-aligned
   *
   * Default: `'below'`
   */
  /** `right-end`: beside the anchor, bottoms lined up, so it grows upward from the anchor (a menu on a bottom-docked icon). */
  readonly position?: 'below' | 'above' | 'right' | 'right-end' | 'left';

  /** Gap between anchor edge and popup edge (px). Default: 4 */
  readonly gap?: number;

  /** Minimum margin from every viewport edge (px). Default: 8 */
  readonly margin?: number;
}

/**
 * Position a `position: fixed` popup element within the viewport.
 *
 * Handles:
 * 1. **Smart flipping** — if the popup overflows in the preferred direction
 *    and there is more room on the opposite side, it flips.
 * 2. **Edge clamping** — the popup is nudged inward so at least `margin` px
 *    remain on every side.
 * 3. **Dynamic max-height** — when the popup is taller than the available
 *    vertical space, `max-height` and `overflow-y: auto` are set so the
 *    content scrolls instead of getting cut off.
 *
 * The element **must already be in the DOM** and visible (`display` not `none`)
 * so its dimensions can be measured.
 *
 * Sets `style.left`, `style.top`, and (when necessary) `style.maxHeight`.
 *
 * @param el      The popup element (`position: fixed` expected).
 * @param anchor  A point `{x, y}` or a `DOMRect` to position relative to.
 * @param options Placement preferences and margins.
 *
 * @example
 * // Context menu at cursor
 * layoutPopup(menuEl, { x: e.clientX, y: e.clientY });
 *
 * // Submenu to the right of a parent menu row
 * layoutPopup(subEl, parentRow.getBoundingClientRect(), { position: 'right', gap: 2 });
 *
 * // Dropdown below a button
 * layoutPopup(dropdown, btn.getBoundingClientRect(), { position: 'below' });
 */
export function layoutPopup(
  el: HTMLElement,
  anchor: { x: number; y: number } | DOMRect,
  options?: IPopupLayoutOptions,
): void {
  const margin = options?.margin ?? 8;
  const gap    = options?.gap ?? 4;
  const pos    = options?.position ?? 'below';

  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const elW = el.offsetWidth;
  const elH = el.offsetHeight;

  let left: number;
  let top: number;

  const isRect = 'width' in anchor;

  if (isRect) {
    const r = anchor as DOMRect;
    switch (pos) {
      case 'below':
        left = r.left;
        top  = r.bottom + gap;
        // Flip above if not enough space below AND more room above
        if (top + elH > vh - margin && r.top - gap - elH >= margin) {
          top = r.top - gap - elH;
        }
        break;

      case 'above':
        left = r.left;
        top  = r.top - gap - elH;
        // Flip below if not enough space above AND more room below
        if (top < margin && r.bottom + gap + elH <= vh - margin) {
          top = r.bottom + gap;
        }
        break;

      case 'right':
        left = r.right + gap;
        top  = r.top;
        // Flip left if not enough space right AND more room left
        if (left + elW > vw - margin && r.left - gap - elW >= margin) {
          left = r.left - gap - elW;
        }
        break;

      case 'right-end':
        left = r.right + gap;
        top  = r.bottom - elH;
        if (left + elW > vw - margin && r.left - gap - elW >= margin) {
          left = r.left - gap - elW;
        }
        break;

      case 'left':
        left = r.left - gap - elW;
        top  = r.top;
        // Flip right if not enough space left AND more room right
        if (left < margin && r.right + gap + elW <= vw - margin) {
          left = r.right + gap;
        }
        break;
    }
  } else {
    // Point anchor — place top-left at that point
    left = (anchor as { x: number; y: number }).x;
    top  = (anchor as { x: number; y: number }).y;
  }

  // ── Clamp horizontally ──
  if (left + elW > vw - margin) {
    left = Math.max(margin, vw - elW - margin);
  }
  if (left < margin) {
    left = margin;
  }

  // ── Clamp vertically ──
  if (top + elH > vh - margin) {
    top = Math.max(margin, vh - elH - margin);
  }
  if (top < margin) {
    top = margin;
  }

  // ── Dynamic max-height ──
  // If the popup is taller than the space from `top` to the viewport bottom,
  // constrain it so the content scrolls instead of getting clipped.
  const availableH = vh - top - margin;
  if (elH > availableH) {
    el.style.maxHeight = `${availableH}px`;
    el.style.overflowY = 'auto';
  }

  el.style.left = `${left}px`;
  el.style.top  = `${top}px`;
}

// ─── Popup dismissal ─────────────────────────────────────────────────────────

export interface IPopupDismissOptions {
  /**
   * Predicate evaluated on every outside-click. Return `false` to keep the
   * popup open even though the click was outside it (e.g. while a nested
   * sub-menu has its own outside-click handler attached, or the click landed
   * in a sibling popup that should be treated as "inside"). Defaults to a
   * predicate that always allows dismissal.
   */
  isDismissable?: (event: MouseEvent) => boolean;

  /** Whether the Escape key should also dismiss the popup. Default `true`. */
  escapeKey?: boolean;

  /**
   * Optional separate handler for the Escape key. When provided, Escape
   * calls this instead of `onDismiss` — useful for popups that distinguish
   * commit-on-outside-click from cancel-on-Escape semantics. Ignored when
   * `escapeKey` is `false`.
   */
  onEscape?: () => void;
}

/**
 * Attach the standard popup-dismissal contract to an element:
 *   • document `mousedown` outside the popup → calls `onDismiss`
 *   • document `Escape` keydown → calls `onDismiss`
 *
 * Listener attachment is deferred via `requestAnimationFrame` so the
 * click that opened the popup doesn't immediately dismiss it.  The
 * returned function detaches both listeners (and cancels the deferred
 * RAF if it hasn't fired yet) and is safe to call any number of times.
 *
 * Used by canvas insert popups (image, media, bookmark) and any other
 * lightweight popup that wants Notion/VS Code-style dismissal.  The
 * popup is responsible for its own DOM removal — this helper only
 * triggers the `onDismiss` callback.
 *
 * Pass an array of elements as `popup` to treat any of them as "inside"
 * for outside-click purposes (e.g. the popup itself plus the anchor
 * that opened it, so clicking the anchor doesn't immediately re-trigger
 * dismissal).
 */
export function attachPopupDismiss(
  popup: HTMLElement | readonly HTMLElement[],
  onDismiss: () => void,
  options: IPopupDismissOptions = {},
): () => void {
  const { isDismissable, escapeKey = true, onEscape } = options;
  const roots = Array.isArray(popup) ? [...popup] : [popup as HTMLElement];

  // Reimplemented over the interaction-mode subsystem (interactionMode.ts,
  // SYSTEM_INTEGRITY.md Phase A): every popup using this helper now gets
  // the COMPLETE dismissal contract — Escape, outside press, and window
  // blur — with stack semantics (Escape resolves topmost-first) instead of
  // each popup's Escape handler swallowing the key app-wide. A helper that
  // a caller forgets to detach can no longer arm forever: the mode exits
  // itself on blur or an outside press.
  let manual = false;
  const handle = enterMode({
    id: 'popup',
    ownedRoots: () => roots,
    exitOnEscape: escapeKey,
    canExitOnOutsidePointer: isDismissable,
    onExit: (reason) => {
      if (manual) return; // caller detached — the popup owns its own teardown
      if (reason === 'escape') (onEscape ?? onDismiss)();
      else onDismiss();
    },
  });

  return () => {
    manual = true;
    handle.exit();
  };
}
const TABBABLE = 'button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex], [contenteditable="true"]';

/**
 * A modal dialog keeps Tab inside it: past the last control focus goes
 * round to the first, and Shift+Tab from the first to the last. `listenOn`
 * takes the key (the dialog, or a wrapper round it); `within` holds the stops.
 */
export function keepTabInside(within: HTMLElement, listenOn: HTMLElement = within): IDisposable {
  return addDisposableListener(listenOn, 'keydown', (e) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
    const stops = Array.from(within.querySelectorAll<HTMLElement>(TABBABLE))
      .filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0 && !el.closest('[hidden], [inert]'));
    if (!stops.length) { e.preventDefault(); return; }
    const at = stops.indexOf(document.activeElement as HTMLElement);
    const inside = within.contains(document.activeElement);
    if (e.shiftKey ? (at === 0 || !inside) : (at === stops.length - 1 || !inside)) {
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    }
  });
}


/**
 * The keyboard never leaves an open dialog. When what had the focus is taken
 * away (a list redrawn under a press, a press on words that take no focus),
 * the focus falls to the window and the dialog's own listeners hear nothing:
 * Escape did not close it and Tab walked the page behind. A key pressed then,
 * while `dialog` is the one in front, goes to `home` (the dialog's field, or
 * the dialog) first; Escape runs `onEscape`.
 */
export function keysBackToModal(dialog: HTMLElement, home: () => HTMLElement | null | undefined, onEscape?: () => void): IDisposable {
  return addDisposableListener(document, 'keydown', (e) => {
    const a = document.activeElement;
    if (!dialog.isConnected || dialog.contains(a) || modalOnTop() !== dialog) return;
    // Something in front of the dialog has it (a menu, a picker): left alone. A page behind it that took it while it loaded (a sheet) gives it back.
    const part = a?.closest('[data-part-id]');
    if (a && a !== document.body && a !== document.documentElement && !(part && !part.contains(dialog))) return;
    home()?.focus();
    if (e.key === 'Escape' && onEscape) { e.preventDefault(); e.stopPropagation(); onEscape(); }
    else if (e.key === 'Tab') e.preventDefault(); // the focus is back in the dialog; Tab from there next
  }, true);
}

/**
 * The dialog that has the window: the last one open that stands in front of
 * everything else (Settings, a confirm, an input box). A notice with buttons
 * in the corner calls itself a dialog too, but the window behind it is still
 * in use, so it is not one of these. Null when none is open.
 */
export function modalOnTop(doc: Document = document): HTMLElement | null {
  const open = Array.from(doc.querySelectorAll<HTMLElement>('[aria-modal="true"]'))
    .filter((m) => m.isConnected && !m.classList.contains('parallx-notification') && !m.closest('[hidden], [inert]'));
  return open.length > 0 ? open[open.length - 1] : null;
}

/**
 * Keep the keyboard's focus in the dialog that has the window: when it is
 * somewhere behind it, it goes to the dialog's first control (the dialog
 * itself when it has none). True when a dialog is open, so the caller leaves
 * the focus there.
 */
export function keepFocusInModal(doc: Document = document): boolean {
  const dialog = modalOnTop(doc);
  if (!dialog) return false;
  if (!dialog.contains(doc.activeElement)) {
    // In the order they stand in the dialog, whatever order the selector's parts are listed in.
    const first = Array.from(dialog.querySelectorAll<HTMLElement>(TABBABLE))
      .filter((el) => el.tabIndex >= 0 && !el.closest('[hidden], [inert]'))
      .sort((x, y) => (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
    if (!first && !dialog.hasAttribute('tabindex')) dialog.tabIndex = -1;
    (first ?? dialog).focus();
  }
  return true;
}
