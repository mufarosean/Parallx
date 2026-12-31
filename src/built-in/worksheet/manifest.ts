// manifest.ts — the Worksheets tool's manifest: its identity, activation events
// and the contributions it declares. The workbench pairs it with ./main.ts
// at registration.

import type { IToolManifest } from '../../tools/toolManifest.js';
import { SHEET_ON_SCREEN_WHEN } from './worksheetConstants.js';

export const WORKSHEET_MANIFEST: IToolManifest = {
  manifestVersion: 1,
  id: 'parallx.worksheet',
  name: 'Worksheets',
  version: '0.1.0',
  publisher: 'parallx',
  description: 'Spreadsheets in the workspace: sheet files with every function, Excel files made into sheets and back, and parts of a sheet shown in pages.',
  main: './main.js',
  engines: { parallx: '^0.1.0' },
  activationEvents: ['onStartupFinished'],
  contributes: {
    // In the Tools menu while Worksheets runs.
    menus: {
      'menubar/tools': [{ command: 'worksheet.open', title: 'Worksheets' }],
      // The palette offers the export only while there is a sheet file to export.
      commandPalette: [
        { command: 'worksheet.exportSheet', when: SHEET_ON_SCREEN_WHEN }, { command: 'worksheet.showCellsInPage', when: SHEET_ON_SCREEN_WHEN }, { command: 'worksheet.bringSheetForward', when: 'false' },
        // The toolbar's own: each needs the control it was pressed from (which act, which menu), so the palette does not list them.
        { command: 'worksheet.formatCells', when: 'false' }, { command: 'worksheet.showSheetMenu', when: 'false' },
        // The Sheet Range block's own: each needs the block it was pressed in.
        { command: 'worksheet.openSheetRange', when: 'false' }, { command: 'worksheet.chooseRangeSheet', when: 'false' },
      ],
      // An Excel file open in the app's viewer: its More Actions offers a sheet made from it.
      'editor/title': [{ command: 'worksheet.showCellsInPage', title: 'Show Selected Cells in a New Page', when: SHEET_ON_SCREEN_WHEN }, { command: 'worksheet.editAsSheet', title: 'Edit As Sheet', when: "activeEditor == 'parallx.editor.excel' && (resourceExtname == '.xlsx' || resourceExtname == '.xlsm')" }],
      // Its sidebar's More Actions menu.
      'viewContainer/title': [
        { command: 'worksheet.newSheet', title: 'New Sheet…', group: '0_sheet', when: "activeViewContainer == 'worksheet-container'" },
        { command: 'worksheet.openScratch', title: 'Scratch Sheet', group: '0_sheet', when: "activeViewContainer == 'worksheet-container'" },
        // Only while a sheet file is on screen (the key is the pane's): never an entry that answers "open one first".
        { command: 'worksheet.exportSheet', title: 'Export Sheet to Excel', group: '0_sheet', when: `activeViewContainer == 'worksheet-container' && ${SHEET_ON_SCREEN_WHEN}` },
        { command: 'worksheet.showCellsInPage', title: 'Show Selected Cells in a New Page', group: '0_sheet', when: `activeViewContainer == 'worksheet-container' && ${SHEET_ON_SCREEN_WHEN}` },
      ],
    },
    commands: [
      { id: 'worksheet.open', title: 'Worksheets: Open Home',
        aiInvocable: true, aiDescription: 'Open the list of the workspace\'s spreadsheets, sheet files and Excel files, last changed first.' },
      { id: 'worksheet.openSheet', title: 'Worksheets: Open Spreadsheet…',
        aiInvocable: false, aiDescription: 'Choose a sheet file or an Excel file in the system file picker and open it.' },
      { id: 'worksheet.openScratch', title: 'Worksheets: Open Scratch Sheet',
        aiInvocable: true, aiDescription: 'Open a blank spreadsheet to work something out on. It is not a file: its content is kept only while the app is open.' },
      { id: 'worksheet.newSheet', title: 'Worksheets: New Sheet…',
        aiInvocable: true, aiDescription: 'Make a new spreadsheet file (.sheet) in the workspace and open it: every function, no size limit, saved as you work. Arguments: an optional name.' },
      { id: 'worksheet.editAsSheet', title: 'Worksheets: Edit As Sheet',
        aiInvocable: true, aiDescription: 'Make an editable spreadsheet file (.sheet) from an Excel workbook (.xlsx or .xlsm), beside it, and open it: every sheet, values, formulas and formats. The Excel file is left unchanged. Argument: the path of the Excel file.' },
      { id: 'worksheet.bringSheetForward', title: 'Worksheets: Work on This Sheet',
        aiInvocable: false, aiDescription: 'The button on a sheet file that is waiting for another sheet: the other saves and waits, and this one becomes the live sheet. Not run by hand.' },
      { id: 'worksheet.exportSheet', title: 'Worksheets: Export Sheet to Excel',
        aiInvocable: false, aiDescription: 'Save a copy of the sheet file on screen as .xlsx, values and formulas. The system asks where to save it.' },
      { id: 'worksheet.showCellsInPage', title: 'Worksheets: Show Selected Cells in a New Page',
        aiInvocable: false, aiDescription: 'Makes a page holding a Sheet Range block of the cells selected in the sheet file on screen; the page follows the sheet from then on.' },
      { id: 'worksheet.openSheetRange', title: 'Worksheets: Open the Sheet of a Sheet Range' },
      { id: 'worksheet.chooseRangeSheet', title: 'Worksheets: Choose the Sheet of a Sheet Range…' },
      { id: 'worksheet.formatCells', title: 'Worksheets: Format the Selected Cells',
        aiInvocable: false, aiDescription: 'One act on the selected cells of the sheet on screen, as its toolbar does it. Argument: an object naming the act, such as { do: "bold" }, { do: "numberFormat", pattern: "0.00%" }, { do: "fill", color: "#fcf3bf" }, { do: "sort", ascending: true } or { do: "freeze", what: "row" }.' },
      { id: 'worksheet.showSheetMenu', title: 'Worksheets: Open a Toolbar Menu',
        aiInvocable: false, aiDescription: 'Opens one of the sheet ribbon\'s menus under its button. Argument: number, textColor, fill, borders, font, fontSize, rotate, merge, conditional, cellStyles, insert, delete, format, sum, fillTo, clear, sortFilter, find, sort, charts, freeze, zoom, or fn: followed by a function kind (fn:Financial).' },
      { id: 'worksheet.resetSheet', title: 'Worksheets: Reset Sheet',
        aiInvocable: false, aiDescription: 'Returns the sheet on screen to how it was before it was worked on, where the tool showing it offers that. Does nothing on a sheet of one\'s own.' },
      { id: 'worksheet.askAboutSelection', title: 'Worksheets: Ask About the Selected Cells',
        aiInvocable: false, aiDescription: 'Attaches the selected cells of the sheet on screen to the chat, with nothing sent, so a question can be asked about them.' },
    ],
    viewContainers: [
      { id: 'worksheet-container', title: 'Worksheets', icon: 'calculator', location: 'sidebar' as const },
    ],
    views: [
      { id: 'view.worksheet', name: 'Worksheets', defaultContainerId: 'worksheet-container' },
    ],
    editors: [{ typeId: 'worksheet', displayName: 'Sheet' }],
    configuration: [
      {
        title: 'Worksheets',
        properties: {
          'worksheet.sheetAppearance': {
            type: 'string',
            enum: ['light', 'dark', 'app'],
            default: 'light',
            description: 'How the scratch sheet and a sheet shown inside another tool look, whatever the app wears: "light" is always white, "dark" always dark, "app" follows the app. A sheet file always follows the app.',
          },
          'worksheet.displayDecimals': {
            type: 'string',
            enum: ['2', '4', '6', '8', 'full'],
            default: '4',
            description: 'How many decimals a cell without a number format shows. The stored value and the cell editor keep full precision, and a number format set on a cell always wins. "full" shows everything the engine keeps.',
          },
        },
      },
    ],
  },
};
