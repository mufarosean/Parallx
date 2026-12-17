// The Browser's page list (ext/browser/page-tabs.js): the Browser is one
// editor tab, and its pages are an ordered list with one in front.
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain JS module of the Browser extension
import { createPageModel } from '../../ext/browser/page-tabs.js';

function memento(initial?: unknown) {
  const data = new Map<string, unknown>();
  if (initial !== undefined) data.set('browser.pageTabs', initial);
  return { get: (k: string) => data.get(k), update: async (k: string, v: unknown) => { data.set(k, v); }, data };
}

describe('Browser page list', () => {
  it('adds pages at the end and brings each to the front', () => {
    const m = createPageModel(memento());
    m.add({ id: 'a', title: 'A' });
    m.add({ id: 'b', title: 'B' });
    expect(m.pages.map((p: { id: string }) => p.id)).toEqual(['a', 'b']);
    expect(m.active).toBe('b');
  });

  it('opens a page right after the one that opened it', () => {
    const m = createPageModel(memento());
    m.add({ id: 'a' }); m.add({ id: 'b' }); m.add({ id: 'c' }, { after: 'a' });
    expect(m.pages.map((p: { id: string }) => p.id)).toEqual(['a', 'c', 'b']);
  });

  it('closing the page in front brings its right-hand neighbour, else its left', () => {
    const m = createPageModel(memento());
    m.add({ id: 'a' }); m.add({ id: 'b' }); m.add({ id: 'c' });
    m.activate('b'); m.remove('b');
    expect(m.active).toBe('c');
    m.remove('c');
    expect(m.active).toBe('a');
  });

  it('steps through the pages, wrapping round', () => {
    const m = createPageModel(memento());
    m.add({ id: 'a' }); m.add({ id: 'b' }); m.add({ id: 'c' });
    expect(m.neighbour(1)).toBe('a');
    expect(m.neighbour(-1)).toBe('b');
  });

  it('keeps the list for the next start, never a private page', () => {
    const store = memento();
    const m = createPageModel(store);
    m.add({ id: 'a', title: 'A' }); m.add({ id: 'p', title: 'Secret', private: true });
    expect(store.data.get('browser.pageTabs')).toEqual({ pages: [{ id: 'a', title: 'A' }], active: null });
    m.activate('a');
    const again = createPageModel(store);
    expect(again.pages.map((p: { id: string }) => p.id)).toEqual(['a']);
    expect(again.active).toBe('a');
    expect(again.hasPrivate()).toBe(false);
  });

  it('a private page title change is not written down', () => {
    const store = memento({ pages: [{ id: 'a', title: 'A' }], active: 'a' });
    const m = createPageModel(store);
    m.add({ id: 'p', private: true });
    const before = JSON.stringify(store.data.get('browser.pageTabs'));
    m.setTitle('p', 'Somewhere');
    expect(JSON.stringify(store.data.get('browser.pageTabs'))).toBe(before);
  });

  it('closing the Browser clears its pages', () => {
    const m = createPageModel(memento());
    m.add({ id: 'a' }); m.clear();
    expect(m.pages).toEqual([]);
    expect(m.active).toBeNull();
  });
});
