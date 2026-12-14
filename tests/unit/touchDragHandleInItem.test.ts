// @vitest-environment jsdom
// touchDrag.ts: a finger on a handle inside a draggable item drags the
// handle, not the item; a finger on an item inside a surface that listens
// for presses of its own (a grid's root, a list) still lifts the item.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { installTouchDragAndDrop, onDragPress, TOUCH_HOLD_MS } from '../../src/ui/touchDrag';

class FakeTransfer { dropEffect = 'none'; effectAllowed = 'all'; types: string[] = []; setData(): void { /* */ } getData(): string { return ''; } setDragImage(): void { /* */ } }
if (!(globalThis as any).DataTransfer) (globalThis as any).DataTransfer = FakeTransfer;
// Here `window` is not the Window jsdom's own events ask of `view`: the events are made without it.
const RealMouseEvent = MouseEvent;
class ViewlessMouseEvent extends RealMouseEvent { constructor(type: string, init: any = {}) { const { view: _view, ...rest } = init; super(type, rest); } }
(globalThis as any).MouseEvent = ViewlessMouseEvent;
(globalThis as any).DragEvent = class extends ViewlessMouseEvent { dataTransfer: unknown; constructor(type: string, init: any = {}) { super(type, init); this.dataTransfer = init.dataTransfer ?? null; } };

function event(type: string, target: Element, more: Record<string, unknown>): void {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, more);
  target.dispatchEvent(e);
}
const finger = (_target: Element, y: number) => ({ pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: 10, clientY: y });
const touch = (target: Element, y: number) => { const t = { clientX: 10, clientY: y, target }; return { touches: [t], changedTouches: [t] }; };

afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

/** A finger down on `on`, held past the hold, then moved: how many times `item` was lifted (dragstart). */
function heldThenMoved(on: Element, item: Element): number {
  let lifted = 0;
  item.addEventListener('dragstart', () => { lifted++; });
  event('pointerdown', on, finger(on, 100));
  event('touchstart', on, touch(on, 100));
  vi.advanceTimersByTime(TOUCH_HOLD_MS + 50);
  event('pointermove', on, finger(on, 130));
  event('touchmove', on, touch(on, 130));
  event('pointerup', on, finger(on, 130));
  event('touchend', on, { touches: [], changedTouches: [{ clientX: 10, clientY: 130, target: on }] });
  return lifted;
}

function scene() {
  vi.useFakeTimers();
  document.elementFromPoint = () => document.body;
  const surface = document.createElement('div');
  const item = document.createElement('div');
  item.setAttribute('draggable', 'true');
  const handle = document.createElement('div');
  item.appendChild(handle); surface.appendChild(item); document.body.appendChild(surface);
  const dnd = installTouchDragAndDrop(document);
  return { surface, item, handle, dnd };
}

describe('a finger, a handle and a draggable item', () => {
  it('on a handle inside the item: the handle is dragged and the item is not lifted', () => {
    const { item, handle, dnd } = scene();
    let pressed = 0;
    const press = onDragPress(handle, () => { pressed++; });
    expect([heldThenMoved(handle, item), pressed]).toEqual([0, 1]);
    // The finger is up: the item itself lifts as before.
    expect(heldThenMoved(item, item)).toBe(1);
    press.dispose(); dnd.dispose();
  });

  it('on the item, inside a surface that listens for presses of its own: the item is lifted', () => {
    const { surface, item, dnd } = scene();
    const press = onDragPress(surface, () => { /* not on one of its handles */ }, { scrolls: true });
    expect(heldThenMoved(item, item)).toBe(1);
    press.dispose(); dnd.dispose();
  });

  it('with no handle and no surface: the item is lifted', () => {
    const { item, dnd } = scene();
    expect(heldThenMoved(item, item)).toBe(1);
    dnd.dispose();
  });
});
