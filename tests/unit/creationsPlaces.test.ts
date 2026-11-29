// @vitest-environment jsdom
// creationsPlaces.test.ts — Creations' places (ext/creations-ai/places.js):
// Home, Characters, the Studio for a new character, Stories, New Story,
// Tables, Settings and Chat Settings share ONE tab; a character, a chat, a
// story and a table keep a tab each, with a trail; the older build's screen
// tabs come back as their place; the open commands land on the place.

import { describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain-JS extension module with no types
import { creationsPlacesActivate, trailOf, thingTrail, columnKeyOf, columnKeyOfThing, FORMER, CREATIONS_PLACE_TYPE, openStudioWith } from '../../ext/creations-ai/places.js';

function setup() {
  let contribution: any;
  const providers = new Map<string, any>();
  const commands = new Map<string, () => unknown>();
  const opened: any[] = [];
  const trails: any[] = [];
  const ui = {
    createBlock: (c: HTMLElement | null, tag: string, o: any = {}) => { const e = document.createElement(tag); if (o.className) e.className = o.className; c?.appendChild(e); return e; },
    createPageHeader: (c: HTMLElement | null, o: any) => { const h = document.createElement('div'); h.className = 'px-page-header'; const t = document.createElement('h1'); t.className = 'px-page-header__title'; t.textContent = o.title; h.appendChild(t); c?.appendChild(h); return h; },
    createEmptyState: vi.fn(),
    bindPlaceLink: vi.fn(() => ({ dispose() {} })),
  };
  const api: any = {
    ui,
    places: {
      register: vi.fn((c: any) => { contribution = c; return { dispose: vi.fn() }; }),
      open: vi.fn(async (t: any) => { opened.push(['place', t]); return true; }),
      addressOf: (tool: string, loc: any) => `parallx://place/${tool}/${loc.place}`,
      current: vi.fn(() => undefined),
      onDidMove: () => ({ dispose() {} }),
      setTrail: vi.fn((id: string, steps: any) => { trails.push([id, steps]); return true; }),
      setTitle: vi.fn(() => true),
    },
    editors: {
      registerEditorProvider: (t: string, p: any) => { providers.set(t, p); return { dispose() {} }; },
      openEditor: vi.fn(async (o: any) => { opened.push(['editor', o]); }),
      closeEditor: vi.fn(async () => true),
      openEditors: [] as any[],
      onDidChangeOpenEditors: () => ({ dispose() {} }),
    },
    commands: { registerCommand: (id: string, run: () => unknown) => { commands.set(id, run); return { dispose() {} }; } },
  };
  const drawn: any[] = [];
  const page = (what: string) => (_c: HTMLElement, ...rest: any[]) => { drawn.push([what, ...rest]); return { dispose: vi.fn() }; };
  const h = {
    home: page('home'), cast: page('cast'), settings: page('settings'), chatSettings: page('chatSettings'), chat: page('chat'),
    stories: page('stories'), tables: page('tables'), story: page('story'), table: page('table'),
    newTable: vi.fn(async () => 'names'),
    names: { character: vi.fn(async (f: string) => (f === 'character-1.json' ? 'Morwen' : 'Ada')), chat: vi.fn(async () => 'Tea With Ada'), story: vi.fn(async () => 'The Engine') },
    refreshSidebar: vi.fn(),
  };
  const out = creationsPlacesActivate(api, h);
  return { api, contribution, providers, commands, opened, trails, drawn, out };
}

describe('Creations places', () => {
  it('declares its places in one tab of its own type, with its icon, and the older screen types', () => {
    const { contribution } = setup();
    expect(contribution.id).toBe('creations');
    expect(contribution.title).toBe('Creations');
    expect(contribution.icon).toBe('px-storybook');
    expect(contribution.editorType).toBe(CREATIONS_PLACE_TYPE);
    expect(contribution.places.map((p: any) => p.id)).toEqual(['home', 'characters', 'studio', 'stories', 'new-story', 'tables', 'settings', 'chat-settings']);
    expect(contribution.formerTabs).toBe(FORMER);
  });

  it('the older build\'s screen tabs are their places; its things are left to restore as they were', () => {
    const of = (type: string, id: string) => FORMER.find((f: any) => f.editorType === type)?.placeOf(id);
    expect(of('text-generator-home', 'home')).toEqual({ place: 'home' });
    expect(of('text-generator-characters', 'characters')).toEqual({ place: 'characters' });
    expect(of('text-generator-settings', 'settings')).toEqual({ place: 'settings' });
    expect(of('text-generator-chat-settings', 't1')).toEqual({ place: 'chat-settings', params: { chat: 't1' } });
    expect(of('text-generator-character-editor', 'new')).toEqual({ place: 'studio' });
    expect(of('text-generator-character-editor', 'character-ab.json')).toBeUndefined();
    expect(of('text-generator-story', 'stories')).toEqual({ place: 'stories' });
    expect(of('text-generator-story', 'new')).toEqual({ place: 'new-story' });
    expect(of('text-generator-story', 'story-1.json')).toBeUndefined();
    expect(of('text-generator-tables', 'tables')).toEqual({ place: 'tables' });
    expect(of('text-generator-tables', 'names')).toBeUndefined();
  });

  it('trails: a place, the Studio under Characters, New Story under Stories, Chat Settings over its chat', () => {
    expect(trailOf({ place: 'characters' }).map((s: any) => s.label)).toEqual(['Characters']);
    const studio = trailOf({ place: 'studio' });
    expect(studio.map((s: any) => s.label)).toEqual(['Characters', 'Character Studio']);
    expect(studio[0].location).toEqual({ place: 'characters' });
    expect(trailOf({ place: 'new-story' }).map((s: any) => s.label)).toEqual(['Stories', 'New Story']);
    const cs = trailOf({ place: 'chat-settings', params: { chat: 't1' } });
    expect(cs.map((s: any) => s.label)).toEqual(['Chat', 'Chat Settings']);
    expect(typeof cs[0].open).toBe('function');
    expect(cs[0].location).toBeUndefined();
  });

  it('things\' trails: a character under Characters (and its Chat Behaviour), a story, a table, a chat', () => {
    expect(thingTrail('text-generator-character-editor', 'Ada').map((s: any) => s.label)).toEqual(['Characters', 'Ada']);
    let back = 0;
    const b = thingTrail('text-generator-character-editor', 'Ada', 'behaviour', () => back++);
    expect(b.map((s: any) => s.label)).toEqual(['Characters', 'Ada', 'Chat Behaviour']);
    b[1].open({ newTab: false });
    expect(back).toBe(1);
    expect(thingTrail('text-generator-story', 'The Engine').map((s: any) => s.label)).toEqual(['Stories', 'The Engine']);
    expect(thingTrail('text-generator-tables', 'names').map((s: any) => s.label)).toEqual(['Tables', 'names']);
    expect(thingTrail('text-generator-chat', 'Tea With Ada').map((s: any) => s.label)).toEqual(['Tea With Ada']);
  });

  it('the column marks the place, the place a draft sits under, or the chat', () => {
    expect(columnKeyOf({ place: 'characters', params: { view: 'lorebooks' } })).toBe('characters');
    expect(columnKeyOf({ place: 'studio' })).toBe('characters');
    expect(columnKeyOf({ place: 'new-story' })).toBe('stories');
    expect(columnKeyOf({ place: 'chat-settings', params: { chat: 't1' } })).toBe('chat:t1');
    expect(columnKeyOfThing('text-generator-character-editor', 'a.json')).toBe('characters');
    expect(columnKeyOfThing('text-generator-chat', 't1')).toBe('chat:t1');
  });

  it('the open commands land on the place in the one tab; New Table on the new table\'s own tab', async () => {
    const { commands, opened } = setup();
    const want: Record<string, string> = {
      'textGenerator.openHome': 'home', 'textGenerator.openCharacters': 'characters', 'textGenerator.newCharacter': 'studio',
      'textGenerator.openStories': 'stories', 'textGenerator.newStory': 'new-story', 'textGenerator.openTables': 'tables', 'textGenerator.openSettings': 'settings',
    };
    for (const [id, place] of Object.entries(want)) {
      opened.length = 0;
      await commands.get(id)!();
      expect(opened[0][1].place, id).toBe(place);
      expect(opened[0][1].tool).toBe('creations');
    }
    opened.length = 0;
    await commands.get('textGenerator.newTable')!();
    expect(opened[0][1]).toMatchObject({ typeId: 'text-generator-tables', instanceId: 'names', title: 'names' });
  });

  it('the gallery\'s view and a settled search ride in the address, recorded without a move', () => {
    vi.useFakeTimers();
    try {
      const { contribution, drawn } = setup();
      const host = { go: vi.fn(), replace: vi.fn(), editorId: 'x:creations.place:main' };
      const view = contribution.createView(document.createElement('div'), host);
      view.show({ place: 'characters' });
      const nav = drawn.find((d) => d[0] === 'cast')[1];
      expect(nav.mode).toBe('gallery');
      nav.onParams({ view: 'lorebooks', q: '' }, false);
      expect(host.replace).toHaveBeenLastCalledWith({ place: 'characters', params: { view: 'lorebooks' } });
      nav.onParams({ view: 'characters', q: 'ad' }, true);
      nav.onParams({ view: 'characters', q: 'ada' }, true);
      expect(host.replace).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(800);
      expect(host.replace).toHaveBeenCalledTimes(2);
      expect(host.replace).toHaveBeenLastCalledWith({ place: 'characters', params: { q: 'ada' } });
      expect(host.go).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it('a draft Studio that got a name becomes the character\'s own tab in the place tab\'s spot, drawn once', async () => {
    const { contribution, drawn, api, providers } = setup();
    const host = { go: vi.fn(), replace: vi.fn(), editorId: 'x:creations.place:main' };
    const view = contribution.createView(document.createElement('div'), host);
    await openStudioWith({ concept: 'a lighthouse keeper' });
    view.show({ place: 'studio' });
    const nav = drawn.find((d) => d[0] === 'cast')[1];
    expect(nav.mode).toBe('studio');
    expect(nav.pending).toEqual({ concept: 'a lighthouse keeper' });
    let thingDrawn: HTMLElement | null = null;
    api.editors.openEditor.mockImplementation(async (o: any) => {
      const c = document.createElement('div');
      providers.get(o.typeId).createEditorPane(c, { id: `x:${o.typeId}:${o.instanceId}`, instanceId: o.instanceId, name: o.title });
      thingDrawn = c;
    });
    nav.onCreated('character-1.json', 'Morwen');
    await new Promise((r) => setTimeout(r, 0));
    expect(api.editors.openEditor).toHaveBeenCalledWith(expect.objectContaining({ typeId: 'text-generator-character-editor', instanceId: 'character-1.json', title: 'Morwen', replace: 'x:creations.place:main' }));
    expect(drawn.filter((d) => d[0] === 'cast')).toHaveLength(1); // not drawn again
    expect(thingDrawn!.querySelector('.px-page-header__title')!.textContent).toBe('Morwen');
  });

  it('the field he was typing in keeps the keys when the draft moves to its own tab', async () => {
    const { contribution, api, providers, drawn } = setup();
    const placeC = document.createElement('div');
    document.body.appendChild(placeC);
    const view = contribution.createView(placeC, { go: vi.fn(), replace: vi.fn(), editorId: 'x:creations.place:main' });
    view.show({ place: 'studio' });
    const field = document.createElement('input');
    placeC.querySelector('.cr-thing-body')!.appendChild(field);
    field.value = 'Morw';
    field.focus();
    field.setSelectionRange(4, 4);
    api.editors.openEditor.mockImplementation(async (o: any) => {
      const c = document.createElement('div');
      document.body.appendChild(c);
      providers.get(o.typeId).createEditorPane(c, { id: `x:${o.typeId}:${o.instanceId}`, instanceId: o.instanceId, name: o.title });
    });
    drawn.find((d) => d[0] === 'cast')[1].onCreated('character-1.json', 'Morw');
    await new Promise((r) => setTimeout(r, 0));
    expect(placeC.contains(field)).toBe(false);
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(4);
  });

  it('New Table refreshes the Tables list that is showing', async () => {
    const { contribution, commands, drawn } = setup();
    const view = contribution.createView(document.createElement('div'), { go: vi.fn(), replace: vi.fn(), editorId: 'x' });
    const refresh = vi.fn();
    view.show({ place: 'stories' });
    view.show({ place: 'tables' });
    expect(drawn.some((d) => d[0] === 'tables')).toBe(true);
    (view as any)._page.refresh = refresh;
    await commands.get('textGenerator.newTable')!();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('a story renamed in its own tab renames the tab, its header and its trail', async () => {
    const { api, providers, drawn, trails } = setup();
    const c = document.createElement('div');
    providers.get('text-generator-story').createEditorPane(c, { id: 'x:text-generator-story:s1.json', instanceId: 's1.json', name: 'The Engine' });
    const ctx = drawn.find((d) => d[0] === 'story')[1];
    expect(typeof ctx.onSaved).toBe('function');
    ctx.onSaved('s1.json', 'The Engine Saga');
    expect(api.places.setTitle).toHaveBeenCalledWith('x:text-generator-story:s1.json', 'The Engine Saga');
    expect(c.querySelector('.px-page-header__title')!.textContent).toBe('The Engine Saga');
    expect(trails.at(-1)[1].at(-1).label).toBe('The Engine Saga');
  });
});
