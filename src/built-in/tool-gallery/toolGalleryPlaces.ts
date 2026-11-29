// toolGalleryPlaces.ts — Tools and Extensions' places (services/places.ts):
// the list and a tool's page share ONE tab, named for the place (the tool's
// name on its page); the core keeps the tab, the trail under the tabs
// ("Tools and Extensions › Planner"), the address
// (parallx://place/tools/tool?id=parallx.planner), Back and Forward, and the
// keys on the page's title after a move. Tabs the older build saved (the
// list as a 'tool-gallery' tab, a tool's page as a 'tool-detail' tab named
// by the tool's id) come back as these places in the one tab.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { PlaceLocation, PlaceView, PlaceViewHost, PlacesContribution, PlaceStep } from '../../services/places.js';

export const TOOLS_PLACES_ID = 'tools';
export const TOOLS_TITLE = 'Tools and Extensions';
/** The one tab's editor type. */
export const TOOLS_PLACE_EDITOR = 'tools.place';
/** The editor types the older build opened: the list, and a tab per tool's page. */
export const FORMER_LIST_EDITOR = 'tool-gallery';
export const FORMER_TOOL_EDITOR = 'tool-detail';

/** Where a tool's page is. */
export function toolPageLocation(toolId: string): PlaceLocation {
  return { place: 'tool', params: { id: toolId } };
}

/** What the places need from the gallery: a tool's name, and how to draw each place. */
export interface ToolGalleryPlacesHost {
  toolName(toolId: string): string | undefined;
  /** Draw the list; a row pressed goes to its tool's page in the same tab. */
  renderList(container: HTMLElement, nav: ToolGalleryNav): IDisposable;
  /** Draw a tool's page. */
  renderTool(container: HTMLElement, toolId: string): IDisposable;
}

/** How a place moves its tab, the address a tool's page has (for a row's Ctrl+click), and the list's state kept across a move. */
export interface ToolGalleryNav {
  openTool(toolId: string): void;
  addressOfTool(toolId: string): string;
  /** What the list was left with: its search, the groups closed, how far it was scrolled. The list reads it when drawn and writes it when it goes. */
  readonly state: ToolGalleryListState;
}

export interface ToolGalleryListState { search: string; scrollTop: number; readonly collapsed: Set<string> }

class ToolGalleryPlaceView implements PlaceView {
  private _pane: IDisposable | undefined;
  private _shown: string | undefined;
  /** The list's search, closed groups and scroll, kept while the tab shows a tool's page. */
  private readonly _listState: ToolGalleryListState = { search: '', scrollTop: 0, collapsed: new Set() };

  constructor(
    private readonly _container: HTMLElement,
    private readonly _placeHost: PlaceViewHost,
    private readonly _host: ToolGalleryPlacesHost,
    private readonly _addressOf: (location: PlaceLocation) => string,
  ) {
    _container.classList.add('tool-gallery-place');
  }

  show(location: PlaceLocation): void {
    const toolId = location.place === 'tool' ? location.params?.id : undefined;
    const key = toolId ? `tool:${toolId}` : 'list';
    if (key === this._shown && this._pane) return;
    this._pane?.dispose();
    this._container.replaceChildren();
    this._container.classList.remove('tool-gallery-page', 'tool-gallery-container', 'tool-editor');
    this._shown = key;
    if (toolId) {
      this._pane = this._host.renderTool(this._container, toolId);
    } else {
      this._container.classList.add('tool-gallery-page');
      this._pane = this._host.renderList(this._container, {
        openTool: (id) => this._placeHost.go(toolPageLocation(id)),
        addressOfTool: (id) => this._addressOf(toolPageLocation(id)),
        state: this._listState,
      });
    }
  }

  dispose(): void {
    this._pane?.dispose();
    this._pane = undefined;
    this._shown = undefined;
  }
}

/** Tools and Extensions' registration with the core's places. */
export function toolGalleryPlacesContribution(host: ToolGalleryPlacesHost, addressOf: (location: PlaceLocation) => string): PlacesContribution {
  const toolTitle = (location: PlaceLocation): string => {
    const id = location.params?.id;
    return (id && host.toolName(id)) || id || 'Tool';
  };
  return {
    id: TOOLS_PLACES_ID,
    title: TOOLS_TITLE,
    icon: 'px-tools',
    editorType: TOOLS_PLACE_EDITOR,
    places: [
      { id: 'list', title: TOOLS_TITLE },
      { id: 'tool', title: 'Tool' },
    ],
    formerTabs: [
      { editorType: FORMER_LIST_EDITOR, placeOf: () => ({ place: 'list' }) },
      { editorType: FORMER_TOOL_EDITOR, placeOf: (instanceId) => (instanceId ? toolPageLocation(instanceId) : undefined) },
    ],
    titleOf: (location) => (location.place === 'tool' && location.params?.id ? toolTitle(location) : TOOLS_TITLE),
    // The list is the tool's front page: its trail is the tool's crumb alone. A tool's page sits under it.
    trailOf: (location): readonly PlaceStep[] =>
      location.place === 'tool' && location.params?.id ? [{ label: toolTitle(location), location }] : [],
    createView: (container, placeHost) => new ToolGalleryPlaceView(container, placeHost, host, addressOf),
  };
}

/** What the older tabs' fallback needs of the editors API. */
export interface FormerToolTabsEditors {
  registerEditorProvider(typeId: string, provider: { createEditorPane(container: HTMLElement, input?: { id: string; name: string; instanceId?: string }): IDisposable }): IDisposable;
  readonly openEditors?: readonly { readonly id: string }[];
  closeEditor?(id: string): Promise<unknown>;
}

/**
 * The older editor types stay registered, so a tab saved under one is read
 * (the core then brings it back as its place in the one tab). One that still
 * opens there (an old way in) goes to its place and closes.
 */
export function registerFormerToolTabs(editors: FormerToolTabsEditors, openPlace: (location: PlaceLocation) => Promise<unknown>): IDisposable[] {
  const fold = (typeId: string, placeOf: (instanceId: string | undefined) => PlaceLocation) =>
    editors.registerEditorProvider(typeId, {
      createEditorPane(container, input) {
        container.textContent = `${TOOLS_TITLE} now opens in one tab.`;
        const timer = setTimeout(async () => {
          try {
            await openPlace(placeOf(input?.instanceId ?? input?.id));
            const old = (editors.openEditors ?? []).find((e) => e.id === input?.id);
            if (old) await editors.closeEditor?.(old.id);
          } catch (err) { console.warn('[ToolGallery] could not fold an older tab into the one tab:', err); }
        }, 0);
        return { dispose() { clearTimeout(timer); container.replaceChildren(); } };
      },
    });
  return [
    fold(FORMER_LIST_EDITOR, () => ({ place: 'list' })),
    fold(FORMER_TOOL_EDITOR, (id) => (id ? toolPageLocation(id) : { place: 'list' })),
  ];
}
