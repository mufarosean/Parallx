// conceptLabPlaces.test.ts — Concept Lab's places (ext/concept-lab/places.js):
// All Modules and each module are places of ONE tab, named for the place; the
// address names the module only; an older build's tab comes back on the
// module it showed; the page's moves go through the core.

import { describe, expect, it, vi } from 'vitest';

// @ts-expect-error — plain-JS extension module with no types
import { conceptLabPlacesActivate, openConceptLab, conceptLabAddress, placeOfModule, moduleOfPlace, onConceptLabMove, CL_EDITOR_TYPE } from '../../ext/concept-lab/places.js';

const MODULES = [
  { id: 'mcmc-watch', title: 'MCMC Sampling' },
  { id: 'random-variable', title: 'Random Variables' },
];
const getModule = (id: string) => MODULES.find((m) => m.id === id) ?? null;

function setup() {
  let contribution: any;
  const moved: any[] = [];
  const listeners: ((e: any) => void)[] = [];
  const api: any = {
    places: {
      register: vi.fn((c: any) => { contribution = c; return { dispose: vi.fn() }; }),
      open: vi.fn(async () => true),
      addressOf: (tool: string, loc: any) => `parallx://place/${tool}/${loc.place}`,
      current: vi.fn(() => undefined),
      onDidMove: (l: (e: any) => void) => { listeners.push(l); return { dispose() {} }; },
    },
    ui: { bindPlaceLink: vi.fn(() => ({ dispose() {} })) },
  };
  const shown: (string | null)[] = [];
  const page = {
    show: (id: string | null) => { shown.push(id); },
    saveScroll: () => 40,
    restoreScroll: vi.fn(),
    dispose: vi.fn(),
  };
  let nav: any;
  const reg = conceptLabPlacesActivate(api, { modules: MODULES, getModule, createPage: (_c: HTMLElement, n: any) => { nav = n; return page; } });
  const host = { go: vi.fn((l: any) => moved.push(['go', l])), replace: vi.fn((l: any) => moved.push(['replace', l])) };
  const view = contribution.createView({} as HTMLElement, host);
  return { api, contribution, view, host, page, shown, moved, nav: () => nav, reg, listeners };
}

describe('Concept Lab places', () => {
  it('declares All Modules first, then each module, on the older editor type', () => {
    const { contribution } = setup();
    expect(contribution.id).toBe('concept-lab');
    expect(contribution.icon).toBe('line-chart');
    expect(contribution.editorType).toBe(CL_EDITOR_TYPE);
    expect(CL_EDITOR_TYPE).toBe('conceptLab');
    expect(contribution.places.map((p: any) => p.id)).toEqual(['modules', 'mcmc-watch', 'random-variable']);
    expect(contribution.titleOf({ place: 'modules' })).toBe('All Modules');
    expect(contribution.titleOf({ place: 'mcmc-watch' })).toBe('MCMC Sampling');
  });

  it('names a module by its id alone; an unknown id is All Modules', () => {
    setup();
    expect(placeOfModule('mcmc-watch')).toEqual({ place: 'mcmc-watch' });
    expect(placeOfModule('nope')).toEqual({ place: 'modules' });
    expect(placeOfModule(null)).toEqual({ place: 'modules' });
    expect(moduleOfPlace({ place: 'modules' })).toBeNull();
    expect(moduleOfPlace({ place: 'random-variable', params: { step: '3' } })).toBe('random-variable');
    expect(conceptLabAddress('mcmc-watch')).toBe('parallx://place/concept-lab/mcmc-watch');
  });

  it('opens a module, All Modules, or the tab as it is', async () => {
    const { api } = setup();
    await openConceptLab('mcmc-watch');
    await openConceptLab(null);
    await openConceptLab(undefined);
    await openConceptLab('random-variable', { newTab: true });
    expect(api.places.open.mock.calls).toEqual([
      [{ tool: 'concept-lab', place: 'mcmc-watch' }, undefined],
      [{ tool: 'concept-lab', place: 'modules' }, undefined],
      [{ tool: 'concept-lab' }, undefined],
      [{ tool: 'concept-lab', place: 'random-variable' }, { newTab: true }],
    ]);
  });

  it('draws a place, and the page moves through the core', () => {
    const { view, shown, nav, host } = setup();
    view.show({ place: 'modules' });
    view.show({ place: 'mcmc-watch' });
    expect(shown).toEqual([null, 'mcmc-watch']);
    nav().go('random-variable');
    expect(host.go).toHaveBeenCalledWith({ place: 'random-variable' });
  });

  it('an older build\'s tab on a module comes back on it, recorded without a move of the keys', () => {
    const { view, shown, host } = setup();
    view.show({ place: 'modules' });
    view.restoreViewState({ route: { view: 'module', moduleId: 'mcmc-watch' } });
    expect(shown).toEqual([null, 'mcmc-watch']);
    expect(host.replace).toHaveBeenCalledWith({ place: 'mcmc-watch' });
    expect(host.go).not.toHaveBeenCalled();
  });

  it('an older tab on the home, or on a module gone, stays on All Modules', () => {
    const { view, shown, host } = setup();
    view.show({ place: 'modules' });
    view.restoreViewState({ route: { view: 'home', moduleId: null } });
    view.restoreViewState({ route: { view: 'module', moduleId: 'gone' } });
    expect(shown).toEqual([null]);
    expect(host.replace).not.toHaveBeenCalled();
  });

  it('a place moved to by the core is not undone by the view state the tab kept', () => {
    const { view, shown, host, page } = setup();
    view.show({ place: 'random-variable' });
    expect(view.saveViewState()).toEqual({ scroll: 40 });
    view.restoreViewState({ route: { view: 'module', moduleId: 'mcmc-watch' } });
    view.restoreViewState({ scroll: 12 });
    expect(shown).toEqual(['random-variable']);
    expect(host.replace).not.toHaveBeenCalled();
    expect(page.restoreScroll).toHaveBeenCalledWith(12);
  });

  it('tells the column where the tab is, and every move after', () => {
    const { api, listeners } = setup();
    api.places.current.mockReturnValue({ place: 'mcmc-watch' });
    const seen: (string | null)[] = [];
    onConceptLabMove((at: string | null) => seen.push(at));
    listeners.forEach((l) => l({ tool: 'concept-lab', location: { place: 'modules' } }));
    listeners.forEach((l) => l({ tool: 'budget', location: { place: 'plan' } }));
    expect(seen).toEqual(['mcmc-watch', 'modules']);
  });
});
