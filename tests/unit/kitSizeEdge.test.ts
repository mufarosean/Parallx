// @vitest-environment jsdom
// The kit's size edge (src/ui/sizeEdge.ts, api.ui.createSizeEdge): a named
// separator in the Tab order that a drag or the arrow keys set a height with.
import { describe, it, expect, afterEach } from 'vitest';
import { createSizeEdge } from '../../src/ui/sizeEdge';

afterEach(() => { document.body.replaceChildren(); });
const key = (el: Element, k: string): boolean => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const mouse = (target: EventTarget, type: string, y: number): boolean => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y, button: 0 }));

function make(over: { enabled?: () => boolean } = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  let height = 300;
  const seen: number[] = [], kept: number[] = [];
  let ended = 0;
  const edge = createSizeEdge(host, { label: 'Notes height', min: 120, max: 400, value: () => height, onPreview: (h) => seen.push(h), onChange: (h) => { height = h; kept.push(h); }, onDragEnd: () => { ended++; }, ...over });
  return { host, edge, seen, kept, get ended() { return ended; } };
}

describe('the size edge', () => {
  it('is a named horizontal separator in the Tab order that says its value, the least and the most', () => {
    const { edge } = make();
    const el = edge.element;
    expect([el.getAttribute('role'), el.getAttribute('aria-orientation'), el.getAttribute('aria-label'), el.tabIndex]).toEqual(['separator', 'horizontal', 'Notes height', 0]);
    expect([el.getAttribute('aria-valuenow'), el.getAttribute('aria-valuemin'), el.getAttribute('aria-valuemax')]).toEqual(['300', '120', '400']);
  });

  it('the arrow keys step it, Home and End go to the least and the most, and it stops at both', () => {
    const { edge, kept } = make();
    key(edge.element, 'ArrowDown'); key(edge.element, 'ArrowUp'); key(edge.element, 'ArrowUp');
    expect(kept).toEqual([316, 300, 284]);
    key(edge.element, 'End'); key(edge.element, 'ArrowDown'); key(edge.element, 'Home'); key(edge.element, 'ArrowUp');
    expect(kept.slice(3)).toEqual([400, 400, 120, 120]);
    expect(edge.element.getAttribute('aria-valuenow')).toBe('120');
    // Another key is not its own.
    expect(key(edge.element, 'a')).toBe(true);
  });

  it('a key that moved it keeps the focused edge in view', () => {
    const { edge } = make();
    const seen: unknown[] = [];
    edge.element.scrollIntoView = (o?: unknown) => { seen.push(o); };
    edge.element.focus();
    key(edge.element, 'End');
    expect(seen[0]).toEqual({ block: 'nearest' });
    // Not when the keyboard is elsewhere.
    edge.element.blur(); seen.length = 0;
    key(edge.element, 'Home');
    expect(seen).toEqual([]);
  });

  it('a drag shows each height as it goes and keeps the last one on release; the surface is marked meanwhile', () => {
    const t = make();
    mouse(t.edge.element, 'mousedown', 500);
    expect(t.host.classList.contains('px-size-edge-dragging')).toBe(true);
    mouse(document, 'mousemove', 530); mouse(document, 'mousemove', 560);
    expect([t.seen, t.kept]).toEqual([[330, 360], []]);
    // The release is read from the last move, wherever the pointer says it lifted.
    mouse(document, 'mouseup', 0);
    expect([t.kept, t.ended, t.host.classList.contains('px-size-edge-dragging')]).toEqual([[360], 1, false]);
    // A press and release with no move keeps nothing.
    mouse(t.edge.element, 'mousedown', 500); mouse(document, 'mouseup', 500);
    expect(t.kept).toEqual([360]);
  });

  it('does nothing while it is not enabled', () => {
    const t = make({ enabled: () => false });
    key(t.edge.element, 'ArrowDown');
    mouse(t.edge.element, 'mousedown', 500); mouse(document, 'mousemove', 560); mouse(document, 'mouseup', 560);
    expect([t.seen, t.kept]).toEqual([[], []]);
  });
});
