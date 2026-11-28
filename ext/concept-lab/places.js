// places.js — Concept Lab's places (the core's `api.places`): All Modules and
// each module share ONE tab, named for the place, with Concept Lab's icon; the
// core keeps the tab, the trail in the bar under the tabs (`Concept Lab › MCMC
// Sampling`), the address (parallx://place/concept-lab/mcmc-watch), Back and
// Forward, and where the keys land (the page header's title). Concept Lab has
// no things: a module is a place, read, not kept.
//
// The address names the module and nothing else. What a module holds (the
// step of its story, the predictions committed, the sliders, a preset, the
// pinned ghosts) is the view's own state: it is where he left it, not where a
// link sends him, so a link to a module opens on the step he left.

export const CL_PLACES_ID = 'concept-lab';
/** The one tab's editor type: the older build's, so its saved tab still opens (instance `main`). */
export const CL_EDITOR_TYPE = 'conceptLab';
export const HOME_PLACE = 'modules';
export const HOME_TITLE = 'All Modules';

let _api = null;
let _getModule = () => null;

/** The place a module is (All Modules for none, or one that does not exist). */
export function placeOfModule(moduleId) {
  return moduleId && moduleId !== HOME_PLACE && _getModule(moduleId) ? { place: moduleId } : { place: HOME_PLACE };
}

/** The module a place is, or null for All Modules. */
export function moduleOfPlace(location) {
  const id = location && location.place;
  return id && id !== HOME_PLACE && _getModule(id) ? id : null;
}

function titleOf(location) {
  const id = moduleOfPlace(location);
  return id ? _getModule(id).title : HOME_TITLE;
}

// ─── Going there ───────────────────────────────────────────────────────────

/**
 * Go to a module (null: All Modules) in Concept Lab's one tab; with `newTab`,
 * a tab of its own. `undefined`: the tab as it is, or All Modules with none.
 */
export function openConceptLab(moduleId, options) {
  if (!_api || !_api.places) return Promise.resolve(false);
  const newTab = options && options.newTab ? { newTab: true } : undefined;
  if (moduleId === undefined) return _api.places.open({ tool: CL_PLACES_ID }, newTab);
  return _api.places.open({ tool: CL_PLACES_ID, ...placeOfModule(moduleId) }, newTab);
}

/** A module's address (null: All Modules), for a place link. */
export function conceptLabAddress(moduleId) {
  return _api && _api.places ? _api.places.addressOf(CL_PLACES_ID, placeOfModule(moduleId)) : '';
}

/** Make an element a link to a module (Ctrl+click, its menu). Returns a disposable. */
export function bindModuleLink(element, moduleId, options) {
  if (!_api || !_api.ui || !_api.ui.bindPlaceLink) return { dispose() {} };
  return _api.ui.bindPlaceLink(element, () => conceptLabAddress(moduleId), options);
}

/** For the column: the module Concept Lab's tab shows now (HOME_PLACE on All Modules, null with no tab), and every move after. */
export function onConceptLabMove(listener) {
  const placeKey = (loc) => moduleOfPlace(loc) || HOME_PLACE;
  const at = _api && _api.places ? _api.places.current(CL_PLACES_ID) : undefined;
  listener(at ? placeKey(at) : null);
  if (!_api || !_api.places) return { dispose() {} };
  return _api.places.onDidMove((e) => { if (e.tool === CL_PLACES_ID) listener(placeKey(e.location)); });
}

// ─── The view ──────────────────────────────────────────────────────────────

class ConceptLabPlaceView {
  constructor(container, host, createPage) {
    this._host = host;
    this._location = { place: HOME_PLACE };
    // The page's own moves (a card, a connection) go through the core: a step of Back, the keys on the new title.
    this._page = createPage(container, { go: (moduleId) => host.go(placeOfModule(moduleId)) });
  }

  show(location) {
    this._location = location;
    return this._page.show(moduleOfPlace(location));
  }

  saveViewState() { try { return { scroll: this._page.saveScroll() }; } catch { return undefined; } }

  restoreViewState(state) {
    if (!state || typeof state !== 'object') return;
    // A tab saved by the older build kept its screen as { route: { view, moduleId } }; it opens with no
    // place of its own (All Modules), so it goes on to the module it showed, recorded, the keys left alone.
    const route = state.route;
    if (route && this._location.place === HOME_PLACE) {
      const id = route.view === 'module' ? moduleOfPlace({ place: route.moduleId }) : null;
      if (id) {
        const at = { place: id };
        this.show(at);
        this._host.replace(at);
      }
      return;
    }
    try { this._page.restoreScroll(state.scroll); } catch { /* drawn as it is */ }
  }

  dispose() {
    try { this._page.dispose(); } catch (err) { console.warn('[Concept Lab] a place failed to close:', err); }
  }
}

/**
 * Register Concept Lab's places. h: {
 *   modules: [{ id, title }] in the column's order;
 *   getModule(id) -> module or null;
 *   createPage(container, nav) -> page { show(moduleId|null), saveScroll(), restoreScroll(n), dispose() }:
 *     draws All Modules or a module in one tab; its own moves go to nav.go(moduleId).
 * }
 * Returns the disposable.
 */
export function conceptLabPlacesActivate(api, h) {
  _api = api;
  _getModule = h.getModule;
  const registration = api.places.register({
    id: CL_PLACES_ID,
    title: 'Concept Lab',
    icon: 'line-chart',
    editorType: CL_EDITOR_TYPE,
    places: [{ id: HOME_PLACE, title: HOME_TITLE }, ...h.modules.map((m) => ({ id: m.id, title: m.title }))],
    titleOf,
    createView: (container, host) => new ConceptLabPlaceView(container, host, h.createPage),
  });
  return { dispose() { registration.dispose(); if (_api === api) _api = null; } };
}
