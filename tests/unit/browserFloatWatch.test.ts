// @vitest-environment jsdom
// The Browser's watch for what floats over a page that fills the window (ext/browser/float-watch.js).
import { describe, it, expect, beforeEach } from 'vitest';
// @ts-expect-error plain JS module
import { createFloatWatch } from '../../ext/browser/float-watch.js';

type Rect = { left: number; top: number; width: number; height: number };
const rects = new Map<Element, Rect>();
const fixed = new Set<Element>();
/** Topmost first, as the page stacks them. */
let stack: Element[] = [];

function el(parent: Element, rect: Rect, attrs: Record<string, string> = {}) {
  const e = document.createElement('div');
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  rects.set(e, rect);
  e.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON() {} }) as DOMRect;
  return e;
}
const inside = (r: Rect, x: number, y: number) => x >= r.left && x < r.left + r.width && y >= r.top && y < r.top + r.height;

let workbench: HTMLElement; let content: HTMLElement;
const view = { innerWidth: 1600, innerHeight: 1000, getComputedStyle: (e: Element) => ({ position: fixed.has(e) ? 'fixed' : 'static' }) } as unknown as Window;
const doc = () => ({
  body: document.body, documentElement: document.documentElement,
  querySelectorAll: (s: string) => document.querySelectorAll(s),
  elementFromPoint: (x: number, y: number) => stack.find((e) => e.isConnected && inside(rects.get(e)!, x, y)) || null,
}) as unknown as Document;
const watch = (ignore?: (e: Element) => boolean) => createFloatWatch({ content, ignore, doc: doc(), view });

beforeEach(() => {
  document.body.innerHTML = ''; rects.clear(); fixed.clear();
  workbench = el(document.body, { left: 0, top: 0, width: 1600, height: 1000 });
  const part = el(workbench, { left: 0, top: 0, width: 1600, height: 1000 });
  content = el(part, { left: 300, top: 80, width: 1000, height: 800 });
  stack = [content, part, workbench];
});

describe('what floats over a page that fills the window', () => {
  it('counts nothing until the page fills the window, and nothing of the workbench as it stood', () => {
    const w = watch();
    expect(w.covered()).toBe(false);
    w.begin();
    expect(w.watching).toBe(true);
    expect(w.covered()).toBe(false);
  });

  it('a thing put on the body after the page went full screen covers it, and stops when it goes', () => {
    const w = watch(); w.begin();
    const dialog = el(document.body, { left: 400, top: 200, width: 800, height: 500 });
    stack.unshift(dialog);
    expect(w.covered()).toBe(true);
    dialog.remove();
    expect(w.covered()).toBe(false);
  });

  it('a toast too small to fall on a sampled point is found by its role', () => {
    const w = watch(); w.begin();
    // Between the sampled rows (every 100 px from 50) and columns (every 100 px from 50).
    const holder = el(document.body, { left: 0, top: 0, width: 0, height: 0 });
    const toast = el(holder, { left: 1455, top: 905, width: 90, height: 40 }, { role: 'status' });
    stack.unshift(toast);
    expect(w.covered()).toBe(true);
  });

  it('something position:fixed inside the workbench covers it; the workbench\'s own parts do not', () => {
    const w = watch(); w.begin();
    const layer = el(workbench, { left: 0, top: 0, width: 1600, height: 1000 });
    const input = el(layer, { left: 500, top: 100, width: 600, height: 40 });
    stack.unshift(input, layer);
    expect(w.covered()).toBe(false); // not fixed: a part of the workbench that was redrawn
    fixed.add(layer);
    expect(watch().covered()).toBe(false); // not watching
    const w2 = watch(); w2.begin();
    expect(w2.covered()).toBe(false); // there when the page went full screen: furniture
    const w3 = watch(); layer.remove(); w3.begin(); workbench.appendChild(layer);
    expect(w3.covered()).toBe(true);
  });

  it('what floated when the page went full screen never counts, what comes later does', () => {
    const old = el(document.body, { left: 0, top: 900, width: 1600, height: 100 });
    stack.unshift(old);
    const w = watch(); w.begin();
    expect(w.covered()).toBe(false);
    const menu = el(document.body, { left: 100, top: 100, width: 300, height: 300 }, { role: 'menu' });
    stack.unshift(menu);
    expect(w.covered()).toBe(true);
  });

  it('a toast showing when the page went full screen does not hide the ones that come after it', () => {
    const holder = el(document.body, { left: 12, top: 700, width: 380, height: 260 });
    fixed.add(holder);
    const first = el(holder, { left: 12, top: 900, width: 380, height: 60 }, { role: 'status' });
    stack.unshift(first);
    const w = watch(); w.begin();
    expect(w.covered()).toBe(false);
    const second = el(holder, { left: 12, top: 830, width: 380, height: 60 }, { role: 'status' });
    stack.unshift(second);
    expect(w.covered()).toBe(true);
    second.remove();
    expect(w.covered()).toBe(false);
  });

  it('the pane\'s own picture is not a float, and the watch ends with full screen', () => {
    const picture = el(document.body, { left: 0, top: 0, width: 1600, height: 1000 });
    const w = watch((e) => e === picture); w.begin();
    stack.unshift(picture);
    expect(w.covered()).toBe(false);
    const dialog = el(document.body, { left: 400, top: 200, width: 800, height: 500 });
    stack.unshift(dialog);
    expect(w.covered()).toBe(true);
    w.end();
    expect(w.watching).toBe(false);
    expect(w.covered()).toBe(false);
  });
});
