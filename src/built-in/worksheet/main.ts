// Worksheets — a spreadsheet tool.
//
// Sheets are files (`.sheet`) of the workspace, edited here; Excel files open
// beside them, and one can be made into a sheet. The same spreadsheet can be
// shown inside another tool's screen (sheetSurface.ts), and part of a sheet
// inside a page (sheetRangeBlock.ts, sheetValueInline.ts).
//
// The Univer engine ships as a SEPARATE lazily-imported bundle
// (dist/renderer/worksheet-univer.js, built from ./univerHost.ts) so the main
// bundle never pays for it. Only univerHost.ts imports it; state.ts loads it.
//
// Panes are destroyed and rebuilt on every tab switch in a group: a sheet
// file saves to its file, the scratch sheet to a cache in memory.

import { attachWorksheetDatabase, hasPracticeTables } from './worksheetData.js';
import { IDatabaseService } from '../../services/serviceTypes.js';
import { registerSheetSurface } from '../../services/sheetSurfaces.js';
import { offerPracticeRecord } from '../../services/practiceRecords.js';
import { worksheetSheetSurface } from './sheetSurface.js';
import { registerWorkProvider } from '../../services/workProviders.js';
import { practiceWorkProvider, worksheetPracticeRecord } from './practiceRecord.js';
import { SHEET_FILE_EXTENSION, sheetFilePathOf } from './sheetFile.js';
import { bringSheetForward, createSheetFilePane, exportOpenSheetFile, selectedCellsOfSheet, settleSheetFiles } from './panes/sheetFilePane.js';
import { ASK_COMMAND, FORMAT_COMMAND, MENU_COMMAND, RESET_COMMAND, askAboutSelection, formatCells, resetSheet, showSheetMenu } from './panes/sheetToolbar.js';
import { editAsSheet, newSheet, openAnySheet, openHome, openScratch, sheetFileIconHtml, sheetRangeData, showSelectedCellsInPage } from './actions.js';
import { RANGE_CHOOSE_COMMAND, RANGE_OPEN_COMMAND, chooseForDrawnRange, openDrawnRange, sheetRangeBlock } from './sheetRangeBlock.js';
import { sheetValueInline } from './sheetValueInline.js';
import { worksheetPlacesContribution } from './worksheetPlaces.js';
import { RETIRED_COMMANDS } from './worksheetConstants.js';
import { createHomePane } from './panes/homePane.js';
import { EXPORT_SCRATCH_COMMAND, createScratchPane, exportScratch } from './panes/scratchPane.js';
import { FLIP_THEME_COMMAND, flipSheetTheme } from './widgets.js';
import { createSidebarView } from './panes/sidebarView.js';
import { carryIdleMinutes, scratchCache, settingsChanged, state, type ParallxApiLike, type ToolContextLike } from './state.js';
import './worksheet.css';

// ── Activation ──────────────────────────────────────────────────────────────

/** Bring the kept record of practice to its last shape, so all of it can be read. A workspace without one gets none of its tables. */
async function runMigrations(): Promise<void> {
  const electron = (window as {
    parallxElectron?: {
      database?: { isOpen(): Promise<{ isOpen: boolean }>; migrate(dir: string): Promise<{ error: { message: string } | null }> };
      appPath?: string; platform?: string;
    };
  }).parallxElectron;
  if (!electron?.database || !electron.appPath) {
    console.warn('[Worksheet] Cannot run migrations — database or appPath not available');
    return;
  }
  const status = await electron.database.isOpen();
  if (!status.isOpen) {
    console.warn('[Worksheet] Database not open — skipping migrations');
    return;
  }
  const sep = electron.platform === 'win32' ? '\\' : '/';
  const migrationsDir = [electron.appPath, 'src', 'built-in', 'worksheet', 'migrations'].join(sep);
  const result = await electron.database.migrate(migrationsDir);
  if (result.error) console.error('[Worksheet] Migration failed:', result.error.message);
}

export async function activate(api: ParallxApiLike, context: ToolContextLike): Promise<void> {
  state.api = api;
  // Route SQL through the IDatabaseService tool bridge so worksheet writes
  // land on the unified data stream (STANDARDIZATION.md P2).
  if (api.services?.has(IDatabaseService)) {
    attachWorksheetDatabase(
      api.services.get<import('../../services/serviceTypes.js').IDatabaseService>(IDatabaseService).asBridge(),
    );
  }
  context.subscriptions.push(
    api.editors.registerEditorProvider('worksheet', {
      createEditorPane: (container: HTMLElement, input?: { id?: string; instanceId?: string }) => {
        // Provenance contract: key on instanceId, never parse
        // the namespaced input.id.
        const instanceId = input?.instanceId ?? input?.id ?? 'home';
        const sheetFile = sheetFilePathOf(instanceId);
        if (sheetFile) return createSheetFilePane(container, sheetFile);
        return instanceId === 'scratch' ? createScratchPane(container) : createHomePane(container);
      },
    }),
  );

  // Home is a place: one tab, an address (parallx://place/worksheet/home). Every tab an older build saved comes back as it.
  if (api.places) context.subscriptions.push(api.places.register(worksheetPlacesContribution()));

  // A `.sheet` file in the workspace opens as a sheet of one's own, while this tool runs.
  if (api.editors.registerFileEditor) {
    context.subscriptions.push(api.editors.registerFileEditor('worksheet', { extensions: [SHEET_FILE_EXTENSION], iconHtml: sheetFileIconHtml() }));
  }
  // ...and reads as its cells to Find in Files, the knowledge index and the chat, not as the JSON it is kept in.
  if (api.editors.registerFileTextReader) {
    context.subscriptions.push(api.editors.registerFileTextReader({
      extensions: [SHEET_FILE_EXTENSION],
      read: async (content, path) => (await import('./sheetText.js')).sheetFileText(content, path),
    }));
  }
  context.subscriptions.push(
    api.commands.registerCommand('worksheet.newSheet', (name?: unknown, folder?: unknown) => newSheet(name, folder)),
  );
  context.subscriptions.push(
    api.commands.registerCommand('worksheet.exportSheet', () => exportOpenSheetFile()),
  );
  context.subscriptions.push(
    api.commands.registerCommand('worksheet.editAsSheet', (target?: unknown) => editAsSheet(target)),
  );
  context.subscriptions.push(
    api.commands.registerCommand('worksheet.bringSheetForward', (paneId?: unknown) => bringSheetForward(paneId)),
  );
  // The sheet's toolbar (panes/sheetToolbar.ts): each of its controls runs one of these three.
  context.subscriptions.push(api.commands.registerCommand(FORMAT_COMMAND, (action?: unknown) => formatCells(action)));
  context.subscriptions.push(api.commands.registerCommand(MENU_COMMAND, (name?: unknown) => showSheetMenu(name)));
  context.subscriptions.push(api.commands.registerCommand(ASK_COMMAND, () => askAboutSelection()));
  context.subscriptions.push(api.commands.registerCommand(RESET_COMMAND, () => resetSheet()));

  context.subscriptions.push(
    api.views.registerViewProvider('view.worksheet', {
      createView: (container: HTMLElement) => createSidebarView(container),
    }),
  );

  // Its icon opens Home, but not over a sheet being worked on: the column's menu acts on that one.
  if (api.views.onDidPressContainer) context.subscriptions.push(api.views.onDidPressContainer('worksheet-container', () => { if (!selectedCellsOfSheet()) void openHome(); }));
  context.subscriptions.push(api.commands.registerCommand('worksheet.open', () => openHome()));
  context.subscriptions.push(api.commands.registerCommand('worksheet.openSheet', () => openAnySheet()));
  context.subscriptions.push(api.commands.registerCommand('worksheet.openScratch', () => openScratch()));
  // The scratch sheet's bar.
  context.subscriptions.push(api.commands.registerCommand(EXPORT_SCRATCH_COMMAND, () => exportScratch()));
  context.subscriptions.push(api.commands.registerCommand(FLIP_THEME_COMMAND, () => flipSheetTheme()));
  // Commands that are gone open Home, so a key still bound to one says nothing wrong. With no title they are in no list.
  for (const id of RETIRED_COMMANDS) context.subscriptions.push(api.commands.registerCommand(id, () => openHome()));
  if (api.workspace?.onDidChangeConfiguration) context.subscriptions.push(api.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('worksheet')) settingsChanged(); }));

  // The Sheet Range block: part of a sheet file in a page, following the file.
  if (api.canvas) {
    const sheetFiles = sheetRangeData(api);
    context.subscriptions.push(api.canvas.registerBlock(sheetRangeBlock(sheetFiles)));
    // Sheet Value: one cell of a sheet inside a line of a page.
    if (api.canvas.registerInline) context.subscriptions.push(api.canvas.registerInline(sheetValueInline(sheetFiles)));
    context.subscriptions.push(api.commands.registerCommand(RANGE_OPEN_COMMAND, (key?: unknown) => openDrawnRange(key)));
    context.subscriptions.push(api.commands.registerCommand(RANGE_CHOOSE_COMMAND, (key?: unknown) => chooseForDrawnRange(key)));
    context.subscriptions.push(api.commands.registerCommand('worksheet.showCellsInPage', () => showSelectedCellsInPage(api)));
  }

  // A sheet inside another tool's pane (the core's sheet-surface point); it goes with the tool when Worksheets is off.
  context.subscriptions.push(registerSheetSurface(worksheetSheetSurface()));
  // The record of practice kept here, read only, for the tool that keeps one now.
  if (await hasPracticeTables().catch(() => false)) {
    await runMigrations();
    context.subscriptions.push(offerPracticeRecord(worksheetPracticeRecord()));
    context.subscriptions.push(registerWorkProvider(practiceWorkProvider()));
  }
  void carryIdleMinutes();
}

export async function deactivate(): Promise<void> {
  // Sheet files first, while the tool can still write: each live sheet saves, and every write on its way lands.
  await settleSheetFiles().catch(() => undefined);
  state.api = null;
  scratchCache.clear();
}
