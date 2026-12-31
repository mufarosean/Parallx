// Worksheets: its column. Home is its one place.

import { createButton } from '../../../ui/kit.js';
import { bindPlaceLink, markCurrent } from '../../../ui/link.js';
import { WS_PLACES_ID } from '../worksheetConstants.js';
import { state } from '../state.js';

export function createSidebarView(container: HTMLElement): { dispose(): void } {
  const places = state.api?.places;
  const home = createButton(container, { id: 'worksheet.side.home', label: 'Home', icon: 'home', kind: 'ghost', command: 'worksheet.open' });
  home.classList.add('ws-side__home');
  const mark = (place: string | undefined): void => markCurrent(home, place === 'home');
  mark(places?.current(WS_PLACES_ID)?.place);
  const moved = places?.onDidMove((e) => { if (e.tool === WS_PLACES_ID) mark(e.location.place); });
  const link = places ? bindPlaceLink(home, () => places.addressOf(WS_PLACES_ID, { place: 'home' })) : undefined;
  return { dispose: () => { moved?.dispose(); link?.dispose(); home.remove(); } };
}
