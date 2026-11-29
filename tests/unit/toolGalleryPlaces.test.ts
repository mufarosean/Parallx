// @vitest-environment jsdom
// toolGalleryPlaces.test.ts — getting around, piece 11: Tools and Extensions'
// list and a tool's page are places in ONE tab (toolGalleryPlaces.ts), and
// the core's generic part it needs: a place whose trail has no steps (a
// tool's front page) has the tool's crumb alone, marked as where the tab is.

import { describe, expect, it } from 'vitest';
import { Emitter } from '../../src/platform/events.js';
import { PlacesService, type PlaceTabInput, type PlacesEditorHost } from '../../src/services/places.js';
import type { IEditorTrailCrumb } from '../../src/editor/editorTrail.js';
import { FORMER_LIST_EDITOR, FORMER_TOOL_EDITOR, TOOLS_PLACES_ID, registerFormerToolTabs, toolGalleryPlacesContribution, toolPageLocation, type ToolGalleryNav } from '../../src/built-in/tool-gallery/toolGalleryPlaces.js';

/** One place tab, drawn when opened. */
function oneTab(svc: () => PlacesService) {
  const state = { name: '', trail: undefined as readonly IEditorTrailCrumb[] | undefined, opened: 0, container: document.createElement('div') };
  const willDispose = new Emitter<void>();
  const input: PlaceTabInput = {
    id: 'parallx.tool-gallery:tools.place:main', place: undefined, openInOwnTab: undefined,
    setName: (n) => { state.name = n; }, setIconHtml: () => {}, setTrail: (t) => { state.trail = t; }, onWillDispose: willDispose.event,
  };
  document.body.appendChild(state.container);
  const host: PlacesEditorHost = {
    async openEditor() { if (state.opened++ === 0) svc().createPane(TOOLS_PLACES_ID, state.container, input); },
    async focusEditor() { return state.opened > 0; },
    openEditorIds: () => (state.opened ? [{ id: input.id, isActive: true }] : []),
    editorIdOf: (type, instance) => `parallx.tool-gallery:${type}:${instance}`,
  };
  return { state, input, host };
}

function gallery() {
  const drawn: string[] = [];
  let nav: ToolGalleryNav | undefined;
  const svc = new PlacesService();
  const t = oneTab(() => svc);
  const names: Record<string, string> = { 'parallx.planner': 'Planner' };
  svc.register('parallx.tool-gallery', toolGalleryPlacesContribution({
    toolName: (id) => names[id],
    renderList: (c, n) => { nav = n; drawn.push('list'); c.innerHTML = '<h1 class="px-page-header__title">Tools and Extensions</h1>'; return { dispose() {} }; },
    renderTool: (c, id) => { drawn.push(id); c.innerHTML = `<h1 class="px-page-header__title">${names[id] ?? id}</h1>`; return { dispose() {} }; },
  }, (loc) => svc.addressOf(TOOLS_PLACES_ID, loc)), t.host);
  return { svc, t, drawn, nav: () => nav! };
}

describe('Tools and Extensions: one tab for the list and every tool\'s page', () => {
  it('the list: named "Tools and Extensions", its trail the tool\'s crumb alone and current', async () => {
    const g = gallery();
    await g.svc.open(TOOLS_PLACES_ID);
    expect(g.drawn).toEqual(['list']);
    expect(g.t.state.name).toBe('Tools and Extensions');
    expect(g.t.state.trail!.map((c) => c.label)).toEqual(['Tools and Extensions']);
    expect(g.t.state.trail![0].current).toBe(true);
    expect(g.t.state.trail![0].address).toBe('parallx://place/tools/list');
    expect(g.t.input.place).toBe('parallx://place/tools/list');
  });

  it('a row goes to its tool\'s page in the same tab: named for the tool, the trail under the list, its id in the address', async () => {
    const g = gallery();
    await g.svc.open(TOOLS_PLACES_ID);
    g.nav().openTool('parallx.planner');
    await new Promise((r) => setTimeout(r, 0));
    expect(g.t.state.opened).toBe(1);
    expect(g.drawn).toEqual(['list', 'parallx.planner']);
    expect(g.t.state.name).toBe('Planner');
    expect(g.t.state.trail!.map((c) => [c.label, !!c.current])).toEqual([['Tools and Extensions', false], ['Planner', true]]);
    expect(g.t.input.place).toBe('parallx://place/tools/tool?id=parallx.planner');
    expect(g.nav().addressOfTool('parallx.planner')).toBe('parallx://place/tools/tool?id=parallx.planner');
    // The first crumb goes back to the list, in the same tab.
    g.t.state.trail![0].open!({ newTab: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(g.drawn.at(-1)).toBe('list');
    expect(g.t.state.name).toBe('Tools and Extensions');
  });

  it('a tool not known by name is named by its id; the address opens its page', async () => {
    const g = gallery();
    expect(await g.svc.openAddress('parallx://place/tools/tool?id=ext.unknown')).toBe(true);
    expect(g.drawn).toEqual(['ext.unknown']);
    expect(g.t.state.name).toBe('ext.unknown');
  });

  it('tabs the older build saved map to their places', () => {
    const c = toolGalleryPlacesContribution({ toolName: () => undefined, renderList: () => ({ dispose() {} }), renderTool: () => ({ dispose() {} }) }, () => '');
    const formers = c.formerTabs as readonly { editorType: string; placeOf(id: string): unknown }[];
    expect(formers.find((f) => f.editorType === FORMER_LIST_EDITOR)!.placeOf('tool-gallery')).toEqual({ place: 'list' });
    expect(formers.find((f) => f.editorType === FORMER_TOOL_EDITOR)!.placeOf('parallx.planner')).toEqual(toolPageLocation('parallx.planner'));
  });

  it('an older tab that still opens goes to its place and closes', async () => {
    const providers = new Map<string, (c: HTMLElement, i?: { id: string; name: string; instanceId?: string }) => { dispose(): void }>();
    const closed: string[] = [];
    const went: unknown[] = [];
    const editors = {
      registerEditorProvider: (typeId: string, p: { createEditorPane: (c: HTMLElement, i?: { id: string; name: string; instanceId?: string }) => { dispose(): void } }) => { providers.set(typeId, p.createEditorPane); return { dispose() {} }; },
      openEditors: [{ id: 'parallx.tool-gallery:tool-detail:parallx.planner' }],
      closeEditor: async (id: string) => { closed.push(id); },
    };
    registerFormerToolTabs(editors, async (loc) => { went.push(loc); });
    providers.get(FORMER_TOOL_EDITOR)!(document.createElement('div'), { id: 'parallx.tool-gallery:tool-detail:parallx.planner', name: 'Planner', instanceId: 'parallx.planner' });
    await new Promise((r) => setTimeout(r, 5));
    expect(went).toEqual([toolPageLocation('parallx.planner')]);
    expect(closed).toEqual(['parallx.tool-gallery:tool-detail:parallx.planner']);
  });
});
