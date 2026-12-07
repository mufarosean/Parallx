// quickPickOne.ts — the keys of the quick pick of one (showQuickPickModal in
// notificationService.ts builds it; the pick of several is quickPickMany.ts)
//
// The filter field and the list are the two Tab stops, and Tab stays between
// them, as in Quick Open. The list is one stop: only its current row is in
// the Tab order (roving tabindex), the arrows move the focus from row to
// row, and the row with the focus wears the focus ring
// (notificationService.css). In the field the arrows move the current row
// too, named by aria-activedescendant. Enter picks the current row and is
// spent there (focus goes back to the control that opened the pick, which
// the same Enter would press again). Escape closes the pick wherever the
// focus is while it is open, the page behind included, and the focus goes
// back to the control that opened it.

import { addDisposableListener } from '../ui/dom.js';
import type { IDisposable } from '../platform/lifecycle.js';

/** The picks of one open now, the latest last: Escape from the page closes the top one only. */
const _open: HTMLElement[] = [];

export interface IQuickPickOneParts {
  readonly overlay: HTMLElement;
  readonly box: HTMLElement;
  readonly input: HTMLInputElement;
  readonly list: HTMLElement;
  /** The rows drawn now (role option, data-index the item's index). */
  readonly rows: () => HTMLElement[];
  readonly returnFocus: HTMLElement | null;
  /** The item of index `i` was picked; the pick is closed. */
  readonly pick: (i: number) => void;
  /** Closed with nothing picked. */
  readonly cancel: () => void;
}

export interface IQuickPickOneKeys {
  /** The current row's place among the rows drawn. */
  current(): number;
  /** Make the row at `at` current (and give it the focus with `moveFocus`). */
  highlight(at: number, moveFocus: boolean): void;
  /** Close the pick with item `i`, or with nothing for -1. */
  finish(i: number): void;
}

export function wireQuickPickOne(parts: IQuickPickOneParts): IQuickPickOneKeys {
  const { overlay, box, input, list, rows, returnFocus } = parts;
  let index = 0;
  let done = false;
  const subs: IDisposable[] = [];

  const highlight = (at: number, moveFocus: boolean) => {
    const all = rows();
    index = Math.max(0, Math.min(at, all.length - 1));
    if (!all.length) { input.removeAttribute('aria-activedescendant'); return; }
    all.forEach((row, i) => {
      const on = i === index;
      row.classList.toggle('parallx-quickpick-row--active', on);
      row.setAttribute('aria-selected', String(on));
      row.tabIndex = on ? 0 : -1;
    });
    const row = all[index]!;
    input.setAttribute('aria-activedescendant', row.id);
    row.scrollIntoView?.({ block: 'nearest' });
    if (moveFocus) row.focus();
  };

  const finish = (i: number) => {
    if (done) return;
    done = true;
    const at = _open.indexOf(box);
    if (at >= 0) _open.splice(at, 1);
    for (const d of subs) d.dispose();
    overlay.remove();
    if (returnFocus?.isConnected) returnFocus.focus();
    if (i >= 0) parts.pick(i); else parts.cancel();
  };

  const onKey = (e: KeyboardEvent) => {
    const inList = (e.target as HTMLElement | null)?.getAttribute?.('role') === 'option';
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      finish(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault(); // spent here: focus goes back to the control that opened the pick, which the same Enter would press again
      const row = rows()[index];
      if (row) finish(Number(row.dataset.index));
    } else if (e.key === 'Tab') {
      // Two stops, the field and the list, and Tab stays between them.
      e.preventDefault();
      const row = rows()[index];
      if (inList || !row) input.focus(); else row.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(index + (e.key === 'ArrowDown' ? 1 : -1), inList);
    } else if (inList && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      highlight(e.key === 'Home' ? 0 : rows().length - 1, true);
    } else if (inList && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      input.focus(); // a letter typed in the list goes on the filter
    }
  };
  // The field's own keys, and the rows' (they reach the list).
  subs.push(addDisposableListener(input, 'keydown', onKey));
  subs.push(addDisposableListener(list, 'keydown', onKey));
  // A modal: while it is open, Escape closes it wherever the focus is (it can fall to the page).
  subs.push(addDisposableListener(document, 'keydown', (e) => {
    if (e.key !== 'Escape' || box.contains(document.activeElement) || _open[_open.length - 1] !== box) return;
    e.preventDefault(); e.stopPropagation();
    finish(-1);
  }));
  subs.push(addDisposableListener(overlay, 'click', (e) => { if (e.target === overlay) finish(-1); }));
  _open.push(box);

  return { current: () => index, highlight, finish };
}
