// keyboardReach.ts — every pressable control answers the keyboard, whatever element it is made of

import type { SceneKind } from './scene.js';

export const NATIVE_FOCUS = 'button, input, select, textarea, a[href], [contenteditable="true"], [tabindex]';

/**
 * A pressable control the keyboard cannot reach is not a control to a
 * keyboard user. An element that is not natively focusable, has no
 * tabindex of its own and holds nothing focusable (a div or span with a
 * click listener) joins the Tab order and answers Enter and Space with a
 * click: the WAI-ARIA button pattern. An element that already set a
 * tabindex handles its own keys and is left alone. docs/ACCESSIBILITY.md.
 */
export function makeKeyboardReachable(element: HTMLElement, kind: SceneKind): void {
  if (kind !== 'button' && kind !== 'iconButton' && kind !== 'chip' && kind !== 'toggle') return;
  if (element.matches(NATIVE_FOCUS) || element.querySelector(NATIVE_FOCUS)) return;
  element.tabIndex = 0;
  element.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === element) { e.preventDefault(); element.click(); }
  });
}
