// drawing.ts — what a surface that paints its own content has painted.
//
// A spreadsheet's grid, a graph and a picture are pixels: nothing on the page
// says what is in them, so nothing that works the app for a person can read
// or use them. A surface that paints describes itself here, when asked and
// only then: its content in words, and the things in it with what they do.

import type { IDisposable } from '../platform/lifecycle.js';

export interface IDrawnThing {
  readonly name: string;
  /** 'cells', 'node', 'picture': what it is, in a word. */
  readonly kind: string;
  /** What `run` takes beyond 'click': 'type', 'double-click'. */
  readonly does: readonly string[];
  readonly state?: readonly string[];
  /** Do it. True when it was done, or why it could not be. */
  run(action: string, text: string): true | string | Promise<true | string>;
}
export interface IDrawing {
  /** Its content, a line at a time, as it would be read out. */
  readonly words: readonly string[];
  readonly things: readonly IDrawnThing[];
}

// One for the window: the sheet engine is a bundle of its own and has its own copy of this module.
const KEY = Symbol.for('parallx.drawings');
const drawings = ((globalThis as Record<symbol, unknown>)[KEY] ??= new WeakMap()) as WeakMap<Element, () => IDrawing>;

/** `el` (the canvas, or the box round it) can say what it draws. Asked each time, so it is always what is there now. */
export function describeDrawing(el: Element, read: () => IDrawing): IDisposable {
  drawings.set(el, read);
  return { dispose: () => { if (drawings.get(el) === read) drawings.delete(el); } };
}

/** The drawing `el` belongs to: its own or that of the box round it. `of` is the element that described it. */
export function drawingOf(el: Element): { readonly of: Element; readonly drawing: IDrawing } | null {
  for (let n: Element | null = el, up = 0; n && up < 40; n = n.parentElement, up++) {
    const read = drawings.get(n);
    if (read) { try { return { of: n, drawing: read() }; } catch (err) { console.warn('[drawing] could not say what it draws:', err); return null; } }
  }
  return null;
}
