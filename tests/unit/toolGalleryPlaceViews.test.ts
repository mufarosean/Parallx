// @vitest-environment jsdom
// toolGalleryPlaceViews.test.ts — Tools and Extensions' list and a tool's
// page share one container in one tab (getting around, piece 11), so:
//   - a tool's page drawn again (the tool turned off or on) goes with the
//     page: going to the list, a later switch does not draw the page over it;
//   - the list keeps its search across a move to a tool's page and back.

import { afterEach, describe, expect, it } from 'vitest';
import { Emitter } from '../../src/platform/events.js';
import { activate } from '../../src/built-in/tool-gallery/main.js';
import type { PlacesContribution, PlaceViewHost } from '../../src/services/places.js';

function fakeGallery() {
  const enabled: Record<string, boolean> = { 'parallx.planner': true };
  const onEnable = new Emitter<{ toolId: string; enabled: boolean }>();
  const never = () => ({ dispose() {} });
  const tool = { id: 'parallx.planner', name: 'Planner', version: '1.0.0', publisher: 'parallx', description: 'Plans', isBuiltin: true, toolPath: '', state: 'activated', activationEvents: [], contributes: {} };
  let contribution: PlacesContribution | undefined;
  const api = {
    views: { registerViewProvider: never },
    commands: { registerCommand: never, executeCommand: async () => undefined },
    editors: { registerEditorProvider: never, openEditors: [], closeEditor: async () => undefined },
    window: { showInformationMessage: async () => undefined, showWarningMessage: async () => undefined, showErrorMessage: async () => undefined },
    tools: {
      getAll: () => [tool], getById: (id: string) => (id === tool.id ? tool : undefined),
      isEnabled: (id: string) => !!enabled[id], canChangeEnablement: () => true,
      setEnabled: async (id: string, on: boolean) => { enabled[id] = on; onEnable.fire({ toolId: id, enabled: on }); },
      onDidChangeEnablement: (l: (e: { toolId: string; enabled: boolean }) => void) => onEnable.event(l),
      installFromFile: async () => ({ canceled: true as const }), uninstall: async () => {},
      onDidInstallTool: never, onDidUninstallTool: never, onDidChangeTools: never,
    },
    workspace: {},
    services: { has: () => false, get: () => undefined as never },
    places: {
      register: (c: PlacesContribution) => { contribution = c; return { dispose() {} }; },
      open: async () => true, current: () => undefined, addressOf: () => 'parallx://place/tools/x',
      setTrail: () => false, setTitle: () => false, onDidMove: never,
    },
  };
  activate(api as never, { subscriptions: [] } as never);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const host: PlaceViewHost = { go: () => {}, replace: () => {}, editorId: 'parallx.tool-gallery:tools.place:main' };
  const view = contribution!.createView(container, host);
  return { view, container, setEnabled: api.tools.setEnabled };
}

describe('Tools and Extensions\' places in one container', () => {
  afterEach(() => { document.body.replaceChildren(); });
  it('a tool\'s page drawn again after a switch does not come back over the list', async () => {
    const g = fakeGallery();
    await g.view.show({ place: 'tool', params: { id: 'parallx.planner' } });
    await g.setEnabled('parallx.planner', false); // the page draws itself again
    await g.view.show({ place: 'list' });
    expect(g.container.querySelectorAll('.tool-gallery-row').length).toBe(1);
    await g.setEnabled('parallx.planner', true); // from the list's switch
    expect(g.container.querySelector('.tool-editor-header')).toBeNull();
    expect(g.container.querySelectorAll('.tool-gallery-row').length).toBe(1);
  });

  it('the list keeps its search across a tool\'s page and back', async () => {
    const g = fakeGallery();
    await g.view.show({ place: 'list' });
    const search = () => g.container.querySelector<HTMLInputElement>('.tool-gallery-search-input')!;
    search().value = 'zzz';
    search().dispatchEvent(new Event('input'));
    expect(g.container.querySelectorAll('.tool-gallery-row').length).toBe(0);
    await g.view.show({ place: 'tool', params: { id: 'parallx.planner' } });
    await g.view.show({ place: 'list' });
    expect(search().value).toBe('zzz');
    expect(g.container.querySelectorAll('.tool-gallery-row').length).toBe(0);
  });

  it('a tool\'s page tabs are kit tabs, reached by keys and named', async () => {
    const g = fakeGallery();
    await g.view.show({ place: 'tool', params: { id: 'parallx.planner' } });
    const bar = g.container.querySelector<HTMLElement>('[role="tablist"]')!;
    expect(bar.getAttribute('aria-label')).toBe('About this tool');
    const tabs = [...bar.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Details', 'Feature Contributions', 'Runtime Status']);
    expect(tabs.filter((t) => t.tabIndex === 0)).toHaveLength(1);
  });
});
