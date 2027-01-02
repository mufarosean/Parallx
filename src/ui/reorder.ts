// reorder.ts — the kit's reorderable rows (api.ui.makeReorderable; its own
// file because kit.ts is at its size budget): one helper that lets a person
// put the rows of a list in their own order, by every route (docs/ACCESSIBILITY.md, section 8):
//
// - a drag from the row's grip, started with onDragPress, so a mouse, a pen
//   and a finger all carry it;
// - Alt+ArrowUp and Alt+ArrowDown with the focus on any control of the row;
// - "Move Up" and "Move Down" for the row's menu (menuItems).
//
// Each move is said to a screen reader ("… moved up, now 2 of 5"). The helper
// keeps no order of its own: it calls onMove(from, to) and the caller changes
// its data and draws the rows again, then calls refresh() so the new grips
// drag and the focus is back on the row that moved.

import { createBlock } from './block.js';
import { onDragPress } from './touchDrag.js';
import type { IExtensionMenuItem } from './contextMenu.js';
import type { IDisposable } from '../platform/lifecycle.js';
import './reorder.css';

export interface IKitReorderOptions {
  /** The rows in their order now, read whenever they are needed. */
  readonly rows: () => readonly HTMLElement[];
  /** The part of a row a drag starts from (its grip). Left out, or null for a row: that row moves by keys and menu only. */
  readonly handle?: (row: HTMLElement) => HTMLElement | null;
  /** A row's name, as it is said when it moves. */
  readonly nameOf: (row: HTMLElement) => string;
  /** Put the row at place `from` at place `to` (0 first). The caller changes its data and draws again. */
  readonly onMove: (from: number, to: number) => void;
  /** Somewhere else a row can be let go (a day, a folder). Told while it is dragged (`drop` false, `e` null when the drag ends) and as it is let go; true: it went there, and its order stays. */
  readonly elsewhere?: (row: HTMLElement, e: MouseEvent | null, drop: boolean) => boolean;
}

export interface IKitReorder {
  /** "Move Up" and "Move Down" for this row's menu; one that cannot be done is disabled. */
  menuItems(row: HTMLElement): IExtensionMenuItem[];
  /** Move a row one place up (-1) or down (1); false at the end of the list. */
  move(row: HTMLElement, by: -1 | 1): boolean;
  /** The rows were drawn again: their grips drag, and the focus returns to the row that just moved. */
  refresh(): void;
  dispose(): void;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export function makeReorderable(list: HTMLElement, options: IKitReorderOptions): IKitReorder {
  const say = createBlock(null, 'div', { className: 'px-visually-hidden', attrs: { role: 'status', 'aria-live': 'polite' } });
  list.after(say);
  list.classList.add('px-reorder');
  let grips: IDisposable[] = [];
  /** The row that just moved and the control of it that had the focus, until the rows are drawn again. */
  let pending: { to: number; stop: number; id: string } | null = null;

  /** Where a control is among its row's: its place, and its kit id when it has one (a row drawn again may hold one control more or fewer). */
  const stopOf = (row: HTMLElement, node: Element | null): { stop: number; id: string } => {
    const stop = node && row.contains(node) ? Array.from(row.querySelectorAll(FOCUSABLE)).indexOf(node) : -1;
    return { stop, id: stop >= 0 ? node!.getAttribute('data-px-id') ?? '' : '' };
  };

  const rowOf = (node: Element | null): HTMLElement | null => {
    const rows = options.rows();
    for (let n: Element | null = node; n && n !== list.parentElement; n = n.parentElement) if (rows.includes(n as HTMLElement)) return n as HTMLElement;
    return null;
  };

  const moveTo = (from: number, to: number, keepFocus: boolean, back?: { stop: number; id: string }): boolean => {
    const rows = options.rows();
    if (from < 0 || to < 0 || to >= rows.length || from === to) return false;
    const row = rows[from];
    // The focus goes back to the control it was on; from the row's menu, to the control that opened the menu.
    pending = keepFocus ? { to, ...(back ?? stopOf(row, document.activeElement)) } : null;
    const name = options.nameOf(row);
    options.onMove(from, to);
    say.textContent = '';
    say.textContent = `${name} moved ${to < from ? 'up' : 'down'}, now ${to + 1} of ${rows.length}.`;
    return true;
  };

  const move = (row: HTMLElement, by: -1 | 1, back?: { stop: number; id: string }): boolean => {
    const from = options.rows().indexOf(row);
    return moveTo(from, from + by, true, back);
  };

  const onKey = (e: KeyboardEvent): void => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const row = rowOf(e.target as Element | null);
    if (!row) return;
    e.preventDefault();
    e.stopPropagation();
    if (!move(row, e.key === 'ArrowUp' ? -1 : 1)) {
      say.textContent = '';
      say.textContent = `${options.nameOf(row)} is ${e.key === 'ArrowUp' ? 'first' : 'last'}.`;
    }
  };
  list.addEventListener('keydown', onKey);

  /** A drag from a row's grip: the row follows as a mark between the rows, and lands where the pointer is let go. */
  const startDrag = (row: HTMLElement, down: MouseEvent): void => {
    if (down.button) return;
    const rows = options.rows();
    const from = rows.indexOf(row);
    if (from < 0 || (rows.length < 2 && !options.elsewhere)) return;
    down.preventDefault();
    let to = from;
    let moving = false;
    const x0 = down.clientX;
    const y0 = down.clientY;
    const clear = (): void => { for (const r of rows) r.classList.remove('px-reorder__row--before', 'px-reorder__row--after'); };
    const onMoveEvent = (e: MouseEvent): void => {
      if (!moving && Math.abs(e.clientY - y0) < 4 && (!options.elsewhere || Math.abs(e.clientX - x0) < 4)) return;
      moving = true;
      row.classList.add('px-reorder__row--dragging');
      list.classList.add('px-reorder--dragging');
      if (options.elsewhere?.(row, e, false)) { to = from; clear(); return; }
      // The place the row would take: before the first row whose middle is under the pointer.
      let at = rows.length - 1;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { at = i > from ? i - 1 : i; break; }
      }
      to = at;
      clear();
      if (to < from) rows[to].classList.add('px-reorder__row--before');
      else if (to > from) rows[to].classList.add('px-reorder__row--after');
    };
    const end = (e?: MouseEvent): void => {
      document.removeEventListener('mousemove', onMoveEvent, true);
      document.removeEventListener('mouseup', end, true);
      clear();
      row.classList.remove('px-reorder__row--dragging');
      list.classList.remove('px-reorder--dragging');
      const gone = moving && !!e && !!options.elsewhere?.(row, e, true);
      options.elsewhere?.(row, null, false);
      if (moving && !gone) moveTo(from, to, false);
    };
    document.addEventListener('mousemove', onMoveEvent, true);
    document.addEventListener('mouseup', end, true);
  };

  const bind = (): void => {
    for (const g of grips) g.dispose();
    grips = [];
    if (!options.handle) return;
    for (const row of options.rows()) {
      const grip = options.handle(row);
      if (!grip) continue;
      grip.classList.add('px-reorder__grip');
      grips.push(onDragPress(grip, (e) => startDrag(row, e)));
    }
  };
  bind();

  return {
    menuItems(row) {
      const rows = options.rows();
      const i = rows.indexOf(row);
      // The control that opened the menu: the one the focus is on as the menu is asked for, else the row's menu button.
      let back = stopOf(row, document.activeElement);
      if (back.stop < 0) back = stopOf(row, row.querySelector('[aria-haspopup="menu"]'));
      return [
        { label: 'Move Up', icon: 'arrow-up', keybinding: 'Alt+Up', disabled: i <= 0, onSelect: () => { move(row, -1, back); } },
        { label: 'Move Down', icon: 'arrow-down', keybinding: 'Alt+Down', disabled: i < 0 || i >= rows.length - 1, onSelect: () => { move(row, 1, back); } },
      ];
    },
    move: (row, by) => move(row, by),
    refresh() {
      bind();
      const p = pending;
      pending = null;
      if (!p) return;
      const row = options.rows()[p.to];
      if (!row) return;
      const stops = Array.from(row.querySelectorAll<HTMLElement>(FOCUSABLE));
      ((p.id ? stops.find((s) => s.getAttribute('data-px-id') === p.id) : undefined) ?? stops[p.stop] ?? stops[0])?.focus();
    },
    dispose() {
      for (const g of grips) g.dispose();
      grips = [];
      list.removeEventListener('keydown', onKey);
      list.classList.remove('px-reorder');
      say.remove();
    },
  };
}
