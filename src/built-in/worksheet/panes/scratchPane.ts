// Worksheets: the scratch sheet. A blank sheet to work something out on, kept
// while the app is open and never a file.

import { createBlock } from '../../../ui/kit.js';
import type { SheetViewState } from '../univerHost.js';
import { mountSheet, type MountedSheet } from '../sheetSurface.js';
import { appearanceListeners, scratchCache, state } from '../state.js';
import { iconBtn, makeSheetThemeButton, paintSheetThemeButton } from '../widgets.js';

const SCRATCH = 'scratch';
export const EXPORT_SCRATCH_COMMAND = 'worksheet.exportScratch';
/** The scratch sheet on screen, for its bar's command. */
let live: MountedSheet | null = null;

/** Its bar's Export to Excel. */
export function exportScratch(): void {
  if (!live?.engine()?.exportToXlsx('scratch-sheet')) void state.api?.window?.showInformationMessage?.('Nothing on the sheet to export yet.');
}

export function createScratchPane(container: HTMLElement) {
  const root = createBlock(container, 'div', { className: 'ws-pane' });
  const bar = createBlock(root, 'div', { className: 'ws-pane__headerhost ws-scratchbar' });
  createBlock(bar, 'span', { className: 'ws-scratchbar__label', text: 'Scratch Sheet' });
  const theme = makeSheetThemeButton();
  const paintTheme = (): void => paintSheetThemeButton(theme);
  appearanceListeners.add(paintTheme);
  const mode = new MutationObserver(paintTheme);
  mode.observe(document.documentElement, { attributes: true, attributeFilter: ['data-px-mode'] });
  bar.appendChild(theme);
  bar.appendChild(iconBtn('file-spreadsheet', 'Export to Excel', {
    id: 'worksheet.sheet.export',
    hint: 'Saves this sheet as a real .xlsx, values and formulas, in your Downloads folder.',
    command: EXPORT_SCRATCH_COMMAND,
  }));
  const sheet = mountSheet(createBlock(root, 'div', { className: 'ws-scratch' }), { workbook: scratchCache.get(SCRATCH) ?? '', title: 'Scratch Sheet' });

  live = sheet;
  const keep = (): void => { const now = sheet.read(); if (now) scratchCache.set(SCRATCH, now); };
  return {
    // One live engine per window: the sheet is taken down when its tab is left and drawn again on return.
    retainOnHide: false,
    ready: sheet.ready,
    saveViewState: () => { keep(); return { view: sheet.engine()?.getViewState() ?? null }; },
    restoreViewState: (kept: unknown) => {
      const view = (kept as { view?: SheetViewState | null } | null)?.view;
      if (view) void sheet.ready.then(() => sheet.engine()?.restoreViewState(view));
    },
    dispose: () => {
      keep();
      appearanceListeners.delete(paintTheme);
      mode.disconnect();
      if (live === sheet) live = null;
      sheet.dispose();
      root.remove();
    },
  };
}
