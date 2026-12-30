// inputModality.ts — whether the person is moving through the app by
// keyboard, mouse or touch, as `data-input-modality` on the root element.
//
// A focus ring is a keyboard user's cursor, but on a rich text field
// (a page title, a page body) Chromium matches :focus-visible on a click
// too, so a ring there would frame every paragraph clicked into. The
// stylesheet asks this instead: a key press (Tab, F6, an arrow) makes it
// "keyboard", a mouse press "pointer", a finger or pen "touch". A finger
// never hovers, so what a stylesheet reveals on :hover (a widget's resize
// handles) it also reveals under [data-input-modality="touch"].

import type { IDisposable } from '../platform/lifecycle.js';

export function installInputModality(doc: Document = document): IDisposable {
  const root = doc.documentElement;
  const set = (m: 'keyboard' | 'pointer' | 'touch'): void => { if (root.dataset.inputModality !== m) root.dataset.inputModality = m; };
  const MOVES = new Set(['Tab', 'F6', 'Escape', 'Home', 'End']);
  const onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || !(MOVES.has(e.key) || e.key.startsWith('Arrow'))) return;
    // Inside a rich text field these keys write or move the caret. The person is moving
    // through the app only when the focus goes somewhere else.
    const from = e.target instanceof HTMLElement && e.target.closest('[contenteditable="true"]') ? doc.activeElement : null;
    if (!from) return set('keyboard');
    setTimeout(() => { if (doc.activeElement !== from) set('keyboard'); }, 0);
  };
  const onPointer = (e: PointerEvent): void => set(e.pointerType === 'mouse' ? 'pointer' : 'touch');
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('pointerdown', onPointer, true);
  return {
    dispose: () => {
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('pointerdown', onPointer, true);
      delete root.dataset.inputModality;
    },
  };
}
