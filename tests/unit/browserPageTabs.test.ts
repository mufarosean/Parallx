// The Browser's page list (ext/browser/page-tabs.js): the Browser is one
// editor tab, and its pages are an ordered list with one in front.
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain JS module of the Browser extension
import { createPageModel, pageTabMenu, registerPageCommands, PAGE_PLACE_KEYS } from '../../ext/browser/page-tabs.js';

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

  const ids = (m: { pages: { id: string }[] }) => m.pages.map((p) => p.id);

  it('a pinned page goes to the left, after the other pinned ones; unpinned, it is the first of the rest', () => {
    const m = createPageModel(memento());
    for (const id of ['a', 'b', 'c', 'd']) m.add({ id });
    m.pin('c', true);
    expect(ids(m)).toEqual(['c', 'a', 'b', 'd']);
    m.pin('d', true);
    expect(ids(m)).toEqual(['c', 'd', 'a', 'b']);
    expect(m.pinnedCount()).toBe(2);
    m.pin('c', false);
    expect(ids(m)).toEqual(['d', 'c', 'a', 'b']);
    expect(m.get('c').pinned).toBe(false);
    // Pinning what is pinned, or a page that is not there, changes nothing.
    m.pin('d', true); m.pin('zz', true);
    expect(ids(m)).toEqual(['d', 'c', 'a', 'b']);
  });

  it('a page moves only among its own kind, and a new page never lands among the pinned', () => {
    const m = createPageModel(memento());
    for (const id of ['a', 'b', 'c', 'd']) m.add({ id });
    m.pin('a', true); m.pin('b', true);
    m.move('c', 0);
    expect(ids(m)).toEqual(['a', 'b', 'c', 'd']);
    m.move('a', 3);
    expect(ids(m)).toEqual(['b', 'a', 'c', 'd']);
    m.move('d', 0);
    expect(ids(m)).toEqual(['b', 'a', 'd', 'c']);
    m.add({ id: 'e' }, { after: 'b' });
    expect(ids(m)).toEqual(['b', 'a', 'e', 'd', 'c']);
  });

  it('pins are kept for the next start, pinned pages first; a private page is never pinned', () => {
    const store = memento();
    const m = createPageModel(store);
    m.add({ id: 'a', title: 'A' }); m.add({ id: 'b', title: 'B' }); m.add({ id: 'p', title: 'P', private: true });
    m.pin('b', true);
    m.pin('p', true);
    expect(m.get('p').pinned).toBe(false);
    expect((store.data.get('browser.pageTabs') as { pages: unknown[] }).pages).toEqual([{ id: 'b', title: 'B', pinned: true }, { id: 'a', title: 'A' }]);
    const again = createPageModel(memento(store.data.get('browser.pageTabs')));
    expect(again.pages.map((p: { id: string; pinned: boolean }) => [p.id, p.pinned])).toEqual([['b', true], ['a', false]]);
    // A list saved before pinning existed, or with a pinned page out of place, comes back in order.
    const old = createPageModel(memento({ pages: [{ id: 'x', title: 'X' }, { id: 'y', title: 'Y', pinned: true }], active: 'x' }));
    expect(ids(old)).toEqual(['y', 'x']);
    expect(old.active).toBe('x');
  });

  it('the tab menu offers Pin Tab or Unpin Tab, and Close Other Tabs and Close Tabs to the Right leave pinned pages', () => {
    const m = createPageModel(memento());
    for (const id of ['a', 'b', 'c', 'd']) m.add({ id });
    m.add({ id: 'p', private: true });
    const closed: string[] = [];
    const menu = (id: string) => pageTabMenu({ model: m, id, openTab: () => {}, urlOf: () => 'https://example.org/', reload: () => {}, copy: () => {}, close: (x: string) => { closed.push(x); }, reopen: () => {}, canReopen: () => false }) as { label?: string; disabled?: boolean; handler?: () => void }[];
    const item = (id: string, label: string) => menu(id).find((i) => i.label === label)!;
    expect(item('b', 'Pin Tab').disabled).toBe(false);
    expect(item('p', 'Pin Tab').disabled).toBe(true);
    item('b', 'Pin Tab').handler!();
    expect(ids(m)).toEqual(['b', 'a', 'c', 'd', 'p']);
    expect(item('b', 'Unpin Tab')).toBeTruthy();
    // The pinned page is alone among the pinned: it cannot move; the first of the others cannot move left into them.
    expect([item('b', 'Move Left').disabled, item('b', 'Move Right').disabled, item('a', 'Move Left').disabled, item('a', 'Move Right').disabled]).toEqual([true, true, true, false]);
    item('c', 'Close Other Tabs').handler!();
    expect(closed).toEqual(['a', 'd', 'p']);
    closed.length = 0;
    item('b', 'Close Tabs to the Right').handler!();
    expect(closed).toEqual(['a', 'c', 'd', 'p']);
    m.pin('a', true);
    closed.length = 0;
    item('b', 'Close Tabs to the Right').handler!();
    expect(closed).toEqual(['c', 'd', 'p']);
  });

  it('a page opened behind the one in front does not come to the front, and is marked to load until it is shown', () => {
    const m = createPageModel(memento());
    m.add({ id: 'a' });
    m.add({ id: 'b' }, { after: 'a', activate: false });
    expect(m.active).toBe('a');
    expect(m.get('b').background).toBe(true);
    expect(m.get('a').background).toBe(false);
    m.activate('b');
    expect(m.get('b').background).toBe(false);
  });

  it('Ctrl+1 to Ctrl+8 go to a tab by its place and Ctrl+9 to the last; a place with no tab does nothing', () => {
    const m = createPageModel(memento());
    for (const id of ['a', 'b', 'c', 'd']) m.add({ id });
    const commands = new Map<string, (...a: unknown[]) => unknown>();
    registerPageCommands((id: string, fn: (...a: unknown[]) => unknown) => { commands.set(id, fn); }, m);
    expect(Object.keys(PAGE_PLACE_KEYS).length).toBe(9);
    expect(PAGE_PLACE_KEYS['Ctrl+3']).toBe('browser.goToTab3');
    expect(commands.get(PAGE_PLACE_KEYS['Ctrl+1'])!()).toBe(true);
    expect(m.active).toBe('a');
    commands.get('browser.goToTab3')!();
    expect(m.active).toBe('c');
    commands.get('browser.goToTab9')!();
    expect(m.active).toBe('d');
    expect(commands.get('browser.goToTab7')!()).toBe(false);
    expect(m.active).toBe('d');
  });

  it('the tab menu offers Mute Tab, then Unmute Tab once the page says it is muted', async () => {
    const m = createPageModel(memento());
    m.add({ id: 'a' });
    const asked: unknown[][] = [];
    const menu = () => pageTabMenu({ model: m, id: 'a', openTab: () => {}, urlOf: () => '', reload: () => {}, copy: () => {}, close: () => {}, reopen: () => {}, canReopen: () => false, mute: async (id: string, on: boolean) => { asked.push([id, on]); return on; } }) as { label?: string; handler?: () => void }[];
    menu().find((i) => i.label === 'Mute Tab')!.handler!();
    await new Promise((r) => setTimeout(r, 0));
    expect(asked).toEqual([['a', true]]);
    expect(m.get('a').muted).toBe(true);
    menu().find((i) => i.label === 'Unmute Tab')!.handler!();
    await new Promise((r) => setTimeout(r, 0));
    expect(asked).toEqual([['a', true], ['a', false]]);
    expect(m.get('a').muted).toBe(false);
  });
});
