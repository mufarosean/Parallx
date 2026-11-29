// @vitest-environment jsdom
// placesThingTrail.test.ts — what the core's places give a tool's things and
// its older tabs (piece 10 of getting around, generic):
//   - a thing's tab (a tab of its own, not a place) can carry a trail the tool
//     sets: the tool's crumb, then its steps, a step's place going there in
//     the tool's tab; only for the tool's own tabs, never a place tab;
//   - a place view knows its tab's id (so a draft that became a thing can take
//     the tab's spot);
//   - `formerTabs` may name several older editor types, each brought back as
//     its place in the one tab.

import { describe, expect, it } from 'vitest';
import { EditorsBridge, ToolEditorInput } from '../../src/api/bridges/editorsBridge';
import { createPlacesApi } from '../../src/api/bridges/placesBridge';
import { deserializeEditorInput } from '../../src/editor/editorInputDeserializer';
import { places, type PlaceViewHost } from '../../src/services/places';
import type { IEditorGroupService } from '../../src/services/types/editors';

const provider = { createEditorPane: () => ({ dispose() {} }) };

/** An editor area of one group holding these inputs. */
function groupsOf(inputs: ToolEditorInput[]): IEditorGroupService {
  return { groups: [{ model: { editors: inputs } }] } as unknown as IEditorGroupService;
}

describe('a thing\'s tab carries the trail its tool sets', () => {
  const toolId = 'test.thingtrail';
  const subscriptions: { dispose(): void }[] = [];
  const thing = new ToolEditorInput('thingtrail-item', 'Ada', 'user', undefined, provider, `${toolId}:thingtrail-item:ada.json`, toolId, 'ada.json');
  const other = new ToolEditorInput('else-item', 'Else', 'user', undefined, provider, 'test.other:else-item:x', 'test.other', 'x');
  const editors = new EditorsBridge(toolId, undefined, subscriptions, groupsOf([thing, other]));
  editors.registerEditorProvider('thingtrail-item', provider);
  const api = createPlacesApi(toolId, editors, undefined, undefined, subscriptions);

  it('without places the tool cannot name its trail', () => {
    expect(api.setTrail({ typeId: 'thingtrail-item', instanceId: 'ada.json' }, [{ label: 'Ada' }])).toBe(false);
    expect(thing.trail).toBeUndefined();
  });

  it('with places: the tool\'s crumb, then the steps; the last is the thing and goes nowhere', () => {
    api.register({
      id: 'thingtrail', title: 'Thing Trail', icon: 'table',
      places: [{ id: 'home', title: 'Home' }, { id: 'cast', title: 'Characters' }],
      createView: () => ({ show() {}, dispose() {} }),
    });
    let changed = 0;
    thing.onDidChangeTrail(() => { changed++; });
    expect(api.setTrail({ typeId: 'thingtrail-item', instanceId: 'ada.json' }, [{ label: 'Characters', location: { place: 'cast' } }, { label: 'Ada' }])).toBe(true);
    expect(changed).toBe(1);
    const trail = thing.trail!;
    expect(trail.map((c) => c.label)).toEqual(['Thing Trail', 'Characters', 'Ada']);
    expect(trail[0].address).toBe('parallx://place/thingtrail/home');
    expect(trail[0].icon).toBe('table');
    expect(trail[1].address).toBe('parallx://place/thingtrail/cast');
    expect(typeof trail[1].open).toBe('function');
    expect(trail[1].current).toBeFalsy();
    expect(trail[2].current).toBe(true);
    expect(trail[2].open).toBeUndefined();
    expect(trail[2].address).toBeUndefined();
  });

  it('a step that is not a place runs its own open', () => {
    let opened: boolean | undefined;
    api.setTrail(thing.id, [{ label: 'Ada', open: (o) => { opened = o.newTab; } }, { label: 'Chat Behaviour' }]);
    thing.trail![1].open!({ newTab: true });
    expect(opened).toBe(true);
    expect(thing.trail![2].current).toBe(true);
  });

  it('a tool renames its own thing\'s tab, never another tool\'s, nor a place tab', () => {
    expect(api.setTitle(thing.id, 'Ada Lovelace')).toBe(true);
    expect(thing.name).toBe('Ada Lovelace');
    expect(api.setTitle(other.id, 'Mine')).toBe(false);
    expect(other.name).toBe('Else');
  });

  it('cleared with undefined; never another tool\'s tab, nor a tab that is not open', () => {
    expect(api.setTrail(thing.id, undefined)).toBe(true);
    expect(thing.trail).toBeUndefined();
    expect(api.setTrail(other.id, [{ label: 'Else' }])).toBe(false);
    expect(other.trail).toBeUndefined();
    expect(api.setTrail({ typeId: 'thingtrail-item', instanceId: 'gone.json' }, [{ label: 'Gone' }])).toBe(false);
  });
});

describe('a place tab\'s trail stays the core\'s', () => {
  const toolId = 'test.placetrail';
  const subscriptions: { dispose(): void }[] = [];
  const placeTab = new ToolEditorInput('placetrail', 'Home', undefined, undefined, provider, `${toolId}:placetrail:main`, toolId, 'main');
  const editors = new EditorsBridge(toolId, undefined, subscriptions, groupsOf([placeTab]));
  const api = createPlacesApi(toolId, editors, undefined, undefined, subscriptions);
  let host: PlaceViewHost | undefined;
  api.register({
    id: 'placetrail', title: 'Place Trail', icon: 'table',
    places: [{ id: 'home', title: 'Home' }],
    createView: (_c, h) => { host = h; return { show() {}, dispose() {} }; },
  });

  it('the view is told its tab\'s id, and a tool cannot set a place tab\'s trail or name', () => {
    places.createPane('placetrail', document.createElement('div'), placeTab);
    expect(host?.editorId).toBe(placeTab.id);
    const coreTrail = placeTab.trail;
    expect(coreTrail?.map((c) => c.label)).toEqual(['Place Trail', 'Home']);
    expect(api.setTrail(placeTab.id, [{ label: 'Elsewhere' }])).toBe(false);
    expect(placeTab.trail).toBe(coreTrail);
    expect(api.setTitle(placeTab.id, 'Elsewhere')).toBe(false);
    expect(placeTab.name).toBe('Home');
  });
});

describe('older tabs of several types come back as places', () => {
  const toolId = 'test.manyformer';
  const subscriptions: { dispose(): void }[] = [];
  const editors = new EditorsBridge(toolId, undefined, subscriptions);
  for (const t of ['manyformer-home', 'manyformer-story']) editors.registerEditorProvider(t, provider);
  createPlacesApi(toolId, editors, undefined, undefined, subscriptions).register({
    id: 'manyformer', title: 'Many', icon: 'table', editorType: 'manyformer.place',
    places: [{ id: 'home', title: 'Home' }, { id: 'stories', title: 'Stories' }],
    formerTabs: [
      { editorType: 'manyformer-home', placeOf: () => ({ place: 'home' }) },
      { editorType: 'manyformer-story', placeOf: (id) => (id === 'stories' ? { place: 'stories' } : undefined) },
    ],
    createView: () => ({ show() {}, dispose() {} }),
  });
  const saved = (typeId: string, instanceId: string) => deserializeEditorInput(typeId, { inputId: `${toolId}:${typeId}:${instanceId}`, instanceId, name: instanceId, ownerToolId: toolId }) as ToolEditorInput;

  it('each older type\'s screen tab is the place in the one tab; two of them are one tab', () => {
    const home = saved('manyformer-home', 'home');
    const stories = saved('manyformer-story', 'stories');
    expect(home.typeId).toBe('manyformer.place');
    expect(stories.typeId).toBe('manyformer.place');
    expect(stories.place).toBe('parallx://place/manyformer/stories');
    expect(home.matches(stories)).toBe(true);
  });

  it('a tab of an older type that is a thing restores as saved', () => {
    const story = saved('manyformer-story', 'tale.json');
    expect(story.typeId).toBe('manyformer-story');
    expect(story.instanceId).toBe('tale.json');
  });
});
