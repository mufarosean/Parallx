// Worksheets' place (services/places.ts): Home, in one tab, with an address
// (parallx://place/worksheet/home). A sheet file and the scratch sheet each
// keep a tab of their own.

import type { PlacesContribution } from '../../services/places.js';
import { createHomePane } from './panes/homePane.js';
import { sheetFilePathOf } from './sheetFile.js';
import { WS_PLACES_ID } from './worksheetConstants.js';

/** Worksheets' registration with the core's places. */
export function worksheetPlacesContribution(): PlacesContribution {
  return {
    id: WS_PLACES_ID,
    title: 'Worksheets',
    icon: 'calculator',
    editorType: 'worksheet.place',
    places: [{ id: 'home', title: 'Home' }],
    titleOf: () => 'Worksheets',
    trailOf: () => [],
    // An older build had more screens, each a 'worksheet' editor named by its screen: whichever it was, it comes back as Home.
    formerTabs: { editorType: 'worksheet', placeOf: (instanceId) => (instanceId === 'scratch' || sheetFilePathOf(instanceId) ? undefined : { place: 'home' }) },
    createView: (container) => {
      let pane: { dispose(): void } | undefined;
      return { show: () => { pane ??= createHomePane(container); }, dispose: () => { pane?.dispose(); pane = undefined; } };
    },
  };
}
