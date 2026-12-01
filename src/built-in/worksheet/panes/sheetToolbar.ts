// sheetToolbar.ts — the sheet's ribbon: the exam's own layout (Pearson's Home,
// Insert, Formulas, Data and View tabs, group for group), built from the
// app's kit, with Ask at the end of the tab row, and a short bar that comes
// to the selection for a finger.
//
// Every control runs a command (worksheet.formatCells, worksheet.showSheetMenu,
// worksheet.askAboutSelection), so each is in reach of the keyboard, the
// palette's keybindings and the chat as well as the mouse. What the bar shows
// as on (Bold, Wrap, the number format's name) is read back from the engine
// after every change, never kept here.

import { createButton, createIconButton, createMenu } from '../../../ui/kit.js';
import { createRibbon, createToolbar, markRibbonLarge, markToolbarMenu, setToolbarPressed, type IKitRibbon, type IKitToolbar } from '../../../ui/toolbar.js';
import { registerIcon, unregisterIcon } from '../../../ui/iconRegistry.js';
import type { IExtensionMenuItem } from '../../../ui/contextMenu.js';
import {
  NUMBER_FORMATS, SHEET_BORDER_BLACK, SHEET_BORDER_LINES, SHEET_CELL_STYLES, SHEET_DEFAULT_FONT, SHEET_DEFAULT_FONT_SIZE, SHEET_FUNCTION_KINDS, SHEET_MENU_EVENT, SHEET_COLORS, SHEET_FONTS, SHEET_FONT_SIZES, SHEET_ROTATIONS, SHEET_ZOOMS, numberFormatLabel,
  type ISheetFormat, type SheetBorderLine, type SheetBorders, type SheetFormatAction, type SheetFormatState, type SheetFunctionKind,
} from '../sheetFormat.js';
import { state } from '../state.js';

export const FORMAT_COMMAND = 'worksheet.formatCells';
export const MENU_COMMAND = 'worksheet.showSheetMenu';
export const ASK_COMMAND = 'worksheet.askAboutSelection';
export const RESET_COMMAND = 'worksheet.resetSheet';

export type SheetMenuName =
  | 'number' | 'textColor' | 'fill' | 'borders' | 'sum' | 'sort' | 'freeze' | 'insert'
  | 'font' | 'fontSize' | 'pasteOptions' | 'rotate' | 'merge' | 'conditional' | 'cellStyles' | 'delete' | 'format' | 'fillTo' | 'clear' | 'sortFilter' | 'find' | 'charts' | 'zoom'
  | `fn:${SheetFunctionKind}`;

export interface ISheetToolbarOptions {
  /** A sheet of one's own: it has Sort and Filter. A sheet held to the exam's limits has neither, as the exam tool has neither. */
  readonly free: boolean;
  /** What the sheet is called, for the chat ("Budget 2026"). */
  readonly title: string;
  /** A practice sheet's Reset Sheet: the ribbon's first group, as on the exam. A sheet of one's own has none. */
  readonly reset?: () => void;
}

interface Bar {
  readonly kit: IKitToolbar;
  /** Buttons that show a state, by what they show. */
  readonly toggles: Map<ToggleName, HTMLElement>;
  readonly undo?: HTMLButtonElement;
  readonly redo?: HTMLButtonElement;
  readonly number?: HTMLElement;
  readonly font?: HTMLElement;
  readonly fontSize?: HTMLElement;
}

type ToggleName = 'bold' | 'italic' | 'underline' | 'doubleUnderline' | 'wrap' | 'merge' | 'filter' | 'painter' | 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'showFormulas' | 'headings' | 'gridlines';

interface Live {
  readonly format: ISheetFormat;
  readonly options: ISheetToolbarOptions;
  readonly bars: Bar[];
}

/** The line and colour the next border is drawn with: chosen in the Borders menu, kept while the app runs. */
let borderLine: SheetBorderLine = 'thin';
let borderColor = SHEET_BORDER_BLACK;

/** The sheet the commands act on. The engine is built for one live sheet a window, so there is one or none. */
let live: Live | null = null;

// ── Commands ─────────────────────────────────────────────────────────────────

/** worksheet.formatCells: one act on the live sheet's selection. False when no sheet is live or it was refused. */
export function formatCells(action: unknown): boolean {
  if (!live || !action || typeof action !== 'object' || typeof (action as { do?: unknown }).do !== 'string') return false;
  const done = runAct(live, action as SheetFormatAction);
  keysBackToGrid(live);
  return done;
}

/** The acts that open something of the engine's which takes the keys itself (a dialog, a panel, a file choice). */
const OPENS_ITS_OWN: ReadonlySet<SheetFormatAction['do']> = new Set(['find', 'replace', 'numberFormats', 'functions', 'protect', 'customSort', 'insertImage', 'insertCellImage']);
/** Set by such an act: the keys are not taken back to the grid after it. */
let keysAreElsewhere = false;

const OPENS_PANEL: ReadonlySet<SheetFormatAction['do']> = new Set(['rule', 'table']);

function runAct(on: Live, action: SheetFormatAction): boolean {
  if (OPENS_ITS_OWN.has(action.do) || OPENS_PANEL.has(action.do)) keysAreElsewhere = true;
  // Merge & Center is two acts, as on the exam: the cells become one and what is in it is centred.
  const centre = action.do === 'merge' && !on.format.state()?.merged;
  const done = on.format.run(action);
  if (done && centre) on.format.run({ do: 'align', to: 'center' });
  if (!done) {
    // Found nothing to act on: said in a dialog to dismiss, as Excel says it. Not there at all: a notice.
    const nothing = NOTHING_TO_DO[action.do];
    const missing = NOT_AVAILABLE[action.do];
    if (nothing) {
      keysAreElsewhere = true;
      void state.api?.window?.showConfirmModal?.({ message: nothing, confirmLabel: 'OK', cancelLabel: null }).then(() => { if (live === on) on.format.focusGrid(); });
    } else if (missing) void state.api?.window?.showInformationMessage?.(missing);
  }
  return done;
}

/** What is said when an act found nothing to act on. */
const NOTHING_TO_DO: Partial<Record<SheetFormatAction['do'], string>> = {
  tracePrecedents: 'This cell has no formula that reads other cells on this sheet.',
  traceDependents: 'No formula on this sheet reads this cell.',
  removeDuplicates: 'No duplicate rows found.',
};

/** What is said for an act the engine has no part for. The controls are where the exam has them. */
const NOT_AVAILABLE: Partial<Record<SheetFormatAction['do'], string>> = {
  chart: 'Charts are not available yet: the spreadsheet engine keeps them in a part Parallx does not have.',
  shapes: 'Shapes are not available yet: the spreadsheet engine keeps them in a part Parallx does not have.',
  group: 'Grouping rows and columns is not available yet: the spreadsheet engine keeps it in a part Parallx does not have.',
  ungroup: 'Grouping rows and columns is not available yet: the spreadsheet engine keeps it in a part Parallx does not have.',
};

/**
 * After a press on the toolbar with the mouse or a finger the keys go back to
 * the grid, so the next thing typed lands in the cell, as it did before the
 * press. A person working the toolbar by keys stays on it.
 */
function keysBackToGrid(on: Live, always = false): void {
  if (keysAreElsewhere) { keysAreElsewhere = false; return; }
  if (!always && document.documentElement.dataset.inputModality === 'keyboard') return;
  const within = document.activeElement?.closest?.('.px-toolbar, .px-ribbon, .context-menu');
  if (always || within || document.activeElement === document.body) on.format.focusGrid();
}

/** worksheet.resetSheet: the live practice sheet's Reset Sheet (it asks first). False when no sheet is live or it has nothing to go back to. */
export function resetSheet(): boolean {
  if (!live?.options.reset) return false;
  live.options.reset();
  return true;
}

/** worksheet.showSheetMenu: opens one of the toolbar's menus under its button. */
export function showSheetMenu(name: unknown): boolean {
  if (!live || typeof name !== 'string') return false;
  const items = menuItems(name as SheetMenuName, live);
  if (!items) return false;
  // Under the button that was pressed: the bar at the selection has the same menus as the row on top.
  const buttons = Array.from(document.querySelectorAll<HTMLElement>(`[data-ws-menu="${name}"]`)).filter((b) => b.getClientRects().length > 0);
  // A menu with no button of its own (Insert, asked for by its key) opens at the selection.
  const cell = buttons.length ? null : live.format.selectionRect();
  const anchor = buttons.find((b) => b === document.activeElement) ?? buttons[0] ?? (cell ? new DOMRect(cell.left, cell.top, cell.right - cell.left, cell.bottom - cell.top) : null);
  if (!anchor) return false;
  // Opened by a key (its own, or Enter on its button), the first entry is highlighted, so Enter takes it.
  const fromGrid = !buttons.length;
  const byKey = fromGrid || document.documentElement.dataset.inputModality === 'keyboard';
  // A menu that came to the selection takes the keys out of the grid while it is open (the grid would act on
  // each arrow and Enter as well), and gives them back when it closes.
  const on = live;
  if (fromGrid) on.bars[0]?.kit.element.focus({ preventScroll: true });
  createMenu(anchor, { id: `worksheet.toolbar.menu.${name}`, label: MENU_LABELS[name] ?? name.replace(/^fn:/, ''), items, menu: { anchorPosition: 'below', autoSelectFirst: byKey, onClose: () => { if (live === on) setTimeout(() => keysBackToGrid(on, fromGrid), 0); } } });
  return true;
}

/** worksheet.askAboutSelection: the selected cells go to the chat as an attachment, with nothing sent. */
export async function askAboutSelection(): Promise<boolean> {
  const cmds = state.api?.commands;
  const picked = live?.format.selectionText();
  if (!live || !picked || !cmds?.executeCommand) return false;
  if (!picked.text.trim()) {
    void state.api?.window?.showInformationMessage?.('The selected cells are empty. Select the cells to ask about first.');
    return false;
  }
  const name = `${live.options.title}: ${picked.range}`;
  try {
    // chat.show is the reveal that never toggles.
    await cmds.executeCommand('chat.show');
    await cmds.executeCommand('chat.addSelectionContext', {
      kind: 'selection', id: `worksheet:selection/${Date.now()}`, name, fullPath: `worksheet:selection/${picked.range}`,
      isImplicit: false, selectedText: `Cells ${picked.range} of the sheet "${live.options.title}" (tab-separated, a row a line):\n${picked.text}`, surface: 'worksheet',
    });
  } catch {
    return false;
  }
  return true;
}

// ── Menus ────────────────────────────────────────────────────────────────────

const MENU_LABELS: Record<string, string> = {
  number: 'Number Format', textColor: 'Text Colour', fill: 'Fill Colour', borders: 'Borders',
  sum: 'Functions', sort: 'Sort', freeze: 'Freeze Panes', insert: 'Insert',
  font: 'Font', fontSize: 'Font Size', pasteOptions: 'Paste Options', rotate: 'Orientation', merge: 'Merge Options', conditional: 'Conditional Format',
  cellStyles: 'Cell Styles', delete: 'Delete', format: 'Format', fillTo: 'Fill', clear: 'Clear', sortFilter: 'Sort & Filter', find: 'Find', charts: 'More Charts', zoom: 'Zoom',
};

const SEP: IExtensionMenuItem = { separator: true };

/** Asks for a size in pixels, then sets it. */
async function askSize(on: Live, what: 'rowHeight' | 'columnWidth'): Promise<void> {
  keysAreElsewhere = true;
  const text = await state.api?.window?.showInputBox?.({ prompt: what === 'rowHeight' ? 'Row height, in pixels' : 'Column width, in pixels', value: what === 'rowHeight' ? '24' : '88' });
  const px = Number(text);
  if (live === on && text && Number.isFinite(px) && px > 0) runAct(on, { do: what, px });
  if (live === on) on.format.focusGrid();
}

function menuItems(name: SheetMenuName, on: Live): IExtensionMenuItem[] | null {
  const s = on.format.state();
  const act = (action: SheetFormatAction) => () => { runAct(on, action); };
  if (name.startsWith('fn:')) {
    const names = on.format.functionsOf(name.slice(3) as SheetFunctionKind);
    return names.length ? names.map((fn) => ({ label: fn, onSelect: act({ do: 'insertFunction', name: fn }) })) : [{ label: 'No Functions of This Kind', disabled: true }];
  }
  switch (name) {
    case 'number': return [
      ...NUMBER_FORMATS.map((f) => ({ label: f.label, tooltip: `Shown as ${f.sample}`, checked: (s?.numberFormat ?? '') === f.pattern, onSelect: act({ do: 'numberFormat', pattern: f.pattern }) })),
      SEP,
      { label: 'More Decimals', icon: 'decimals-arrow-right', onSelect: act({ do: 'moreDecimals' }) },
      { label: 'Fewer Decimals', icon: 'decimals-arrow-left', onSelect: act({ do: 'fewerDecimals' }) },
      SEP,
      { label: 'More Number Formats…', icon: 'hash', onSelect: act({ do: 'numberFormats' }) },
    ];
    case 'textColor': return [
      { label: 'Automatic', icon: 'baseline', onSelect: act({ do: 'textColor', color: null }) },
      SEP,
      ...SHEET_COLORS.map((c) => ({ label: c.name, icon: swatchId('text', c.name), onSelect: act({ do: 'textColor', color: c.text }) })),
    ];
    case 'fill': return [
      { label: 'No Fill', icon: 'ban', onSelect: act({ do: 'fill', color: null }) },
      SEP,
      ...SHEET_COLORS.map((c) => ({ label: c.name, icon: swatchId('fill', c.name), onSelect: act({ do: 'fill', color: c.fill }) })),
    ];
    case 'borders': {
      const border = (kind: SheetBorders) => act({ do: 'borders', kind, line: borderLine, color: borderColor });
      return [
        { label: 'All Borders', icon: 'grid-3x3', onSelect: border('all') },
        { label: 'Outside Borders', icon: 'square', onSelect: border('outside') },
        { label: 'Inside Borders', icon: 'frame', onSelect: border('inside') },
        SEP,
        { label: 'Top Border', icon: 'panel-top', onSelect: border('top') },
        { label: 'Bottom Border', icon: 'panel-bottom', onSelect: border('bottom') },
        { label: 'Left Border', icon: 'panel-left', onSelect: border('left') },
        { label: 'Right Border', icon: 'panel-right', onSelect: border('right') },
        SEP,
        { label: 'No Borders', icon: 'square-dashed', onSelect: border('none') },
        SEP,
        // What the next border is drawn with.
        { label: 'Line', icon: 'minus', submenu: SHEET_BORDER_LINES.map((l) => ({ label: l.label, checked: borderLine === l.id, onSelect: () => { borderLine = l.id; } })) },
        { label: 'Line Colour', icon: 'palette', submenu: [
          { label: 'Black', icon: swatchId('text', 'Black'), checked: borderColor === SHEET_BORDER_BLACK, onSelect: () => { borderColor = SHEET_BORDER_BLACK; } },
          ...SHEET_COLORS.map((c) => ({ label: c.name, icon: swatchId('text', c.name), checked: borderColor === c.text, onSelect: () => { borderColor = c.text; } })),
        ] },
      ];
    }
    case 'sum': return [
      { label: 'Sum', icon: 'sigma', onSelect: act({ do: 'sum', fn: 'SUM' }) },
      { label: 'Average', onSelect: act({ do: 'sum', fn: 'AVERAGE' }) },
      { label: 'Count', onSelect: act({ do: 'sum', fn: 'COUNT' }) },
      { label: 'Largest', onSelect: act({ do: 'sum', fn: 'MAX' }) },
      { label: 'Smallest', onSelect: act({ do: 'sum', fn: 'MIN' }) },
      SEP,
      { label: 'All Functions…', icon: 'function-square', onSelect: act({ do: 'functions' }) },
    ];
    case 'sort': return [
      { label: 'Sort Smallest to Largest', icon: 'arrow-up-narrow-wide', tooltip: 'Sorts the selected cells, or the block of data around the cell, by the column the cell is in. A heading row stays on top.', onSelect: act({ do: 'sort', ascending: true }) },
      { label: 'Sort Largest to Smallest', icon: 'arrow-down-wide-narrow', onSelect: act({ do: 'sort', ascending: false }) },
      SEP,
      { label: 'Custom Sort…', icon: 'list-ordered', tooltip: 'Sort the selected cells by more than one column.', onSelect: act({ do: 'customSort' }) },
      SEP,
      { label: 'Clear Filter Conditions', icon: 'funnel-x', disabled: !s?.filter, onSelect: act({ do: 'clearFilter' }) },
      { label: 'Reapply Filter', icon: 'refresh-cw', disabled: !s?.filter, onSelect: act({ do: 'reapplyFilter' }) },
    ];
    case 'freeze': return [
      { label: 'Freeze Top Row', icon: 'table-rows-split', checked: !!s && s.frozenRows === 1 && s.frozenColumns === 0, onSelect: act({ do: 'freeze', what: 'row' }) },
      { label: 'Freeze First Column', icon: 'table-columns-split', checked: !!s && s.frozenColumns === 1 && s.frozenRows === 0, onSelect: act({ do: 'freeze', what: 'column' }) },
      { label: 'Freeze Above and Left of This Cell', icon: 'snowflake', tooltip: 'Rows above the selected cell and columns to its left stay in view.', onSelect: act({ do: 'freeze', what: 'here' }) },
      SEP,
      { label: 'Unfreeze', icon: 'x', disabled: !s || (s.frozenRows === 0 && s.frozenColumns === 0), onSelect: act({ do: 'freeze', what: 'none' }) },
    ];
    case 'insert': return [
      { label: 'Insert Row Above', icon: 'arrow-up-to-line', onSelect: act({ do: 'insert', what: 'rowAbove' }) },
      { label: 'Insert Row Below', icon: 'arrow-down-to-line', onSelect: act({ do: 'insert', what: 'rowBelow' }) },
      { label: 'Insert Column Left', icon: 'arrow-left-to-line', onSelect: act({ do: 'insert', what: 'columnLeft' }) },
      { label: 'Insert Column Right', icon: 'arrow-right-to-line', onSelect: act({ do: 'insert', what: 'columnRight' }) },
      SEP,
      { label: 'Insert Cells, Shifting Right', icon: 'move-right', onSelect: act({ do: 'insert', what: 'cellsRight' }) },
      { label: 'Insert Cells, Shifting Down', icon: 'move-down', onSelect: act({ do: 'insert', what: 'cellsDown' }) },
    ];
    case 'font': return SHEET_FONTS.map((family) => ({ label: family, checked: (s?.fontFamily || SHEET_DEFAULT_FONT) === family, onSelect: act({ do: 'font', family }) }));
    case 'fontSize': return SHEET_FONT_SIZES.map((size) => ({ label: String(size), checked: (s?.fontSize || SHEET_DEFAULT_FONT_SIZE) === size, onSelect: act({ do: 'fontSize', size }) }));
    case 'pasteOptions': return [
      { label: 'Paste', icon: 'clipboard-paste', keybinding: 'Ctrl+V', onSelect: act({ do: 'paste' }) },
      { label: 'Paste Values', icon: 'clipboard-list', onSelect: act({ do: 'pasteValues' }) },
      { label: 'Paste Formatting', icon: 'paintbrush', onSelect: act({ do: 'pasteFormat' }) },
    ];
    case 'rotate': return [
      ...SHEET_ROTATIONS.map((r) => ({ label: r.label, checked: (s?.rotation ?? 0) === r.degrees, onSelect: act({ do: 'rotate', degrees: r.degrees }) })),
      { label: 'Stacked', tooltip: 'One letter under another.', onSelect: act({ do: 'stackText' }) },
    ];
    case 'merge': return [
      { label: 'Merge & Center', icon: 'merge', onSelect: act({ do: 'merge' }), disabled: !!s?.merged },
      { label: 'Merge Across', onSelect: act({ do: 'mergeAcross' }) },
      { label: 'Merge Down', onSelect: act({ do: 'mergeDown' }) },
      SEP,
      { label: 'Unmerge Cells', onSelect: act({ do: 'unmerge' }) },
      SEP,
      { label: 'Long Text', icon: 'wrap-text', submenu: [
        { label: 'Overflow', tooltip: 'Runs on over the empty cells beside it.', checked: s?.overflow === 'overflow', onSelect: act({ do: 'overflow', to: 'overflow' }) },
        { label: 'Wrap', tooltip: 'Goes on to more lines inside the cell.', checked: s?.overflow === 'wrap', onSelect: act({ do: 'overflow', to: 'wrap' }) },
        { label: 'Clip', tooltip: 'Is cut at the cell\'s edge.', checked: s?.overflow === 'clip', onSelect: act({ do: 'overflow', to: 'clip' }) },
      ] },
    ];
    case 'conditional': return [
      { label: 'Highlight Cells Rules…', icon: 'highlighter', onSelect: act({ do: 'rule', kind: 'highlight' }) },
      { label: 'Top and Bottom Rules…', icon: 'arrow-up-narrow-wide', onSelect: act({ do: 'rule', kind: 'rank' }) },
      { label: 'Data Bars…', icon: 'chart-bar', onSelect: act({ do: 'rule', kind: 'dataBar' }) },
      { label: 'Colour Scales…', icon: 'palette', onSelect: act({ do: 'rule', kind: 'colorScale' }) },
      { label: 'Icon Sets…', icon: 'shapes', onSelect: act({ do: 'rule', kind: 'icons' }) },
      { label: 'Formula Rule…', icon: 'function-square', onSelect: act({ do: 'rule', kind: 'formula' }) },
      SEP,
      { label: 'New Rule…', icon: 'plus', onSelect: act({ do: 'rule', kind: 'new' }) },
      { label: 'Manage Rules…', icon: 'list', onSelect: act({ do: 'rule', kind: 'manage' }) },
      SEP,
      { label: 'Clear Rules From Selected Cells', onSelect: act({ do: 'rule', kind: 'clearSelection' }) },
      { label: 'Clear Rules From Entire Sheet', onSelect: act({ do: 'rule', kind: 'clearSheet' }) },
    ];
    case 'cellStyles': return SHEET_CELL_STYLES.map((c) => ({ label: c.label, onSelect: act({ do: 'cellStyle', id: c.id }) }));
    case 'delete': return [
      { label: 'Delete Sheet Rows', icon: 'rows-3', onSelect: act({ do: 'delete', what: 'rows' }) },
      { label: 'Delete Sheet Columns', icon: 'columns-3', onSelect: act({ do: 'delete', what: 'columns' }) },
      SEP,
      { label: 'Delete Cells, Shifting Left', icon: 'move-left', onSelect: act({ do: 'delete', what: 'cellsLeft' }) },
      { label: 'Delete Cells, Shifting Up', icon: 'move-up', onSelect: act({ do: 'delete', what: 'cellsUp' }) },
    ];
    case 'format': return [
      { label: 'Row Height…', icon: 'move-vertical', onSelect: () => { void askSize(on, 'rowHeight'); } },
      { label: 'AutoFit Row Height', onSelect: act({ do: 'autoFitRows' }) },
      { label: 'Column Width…', icon: 'move-horizontal', onSelect: () => { void askSize(on, 'columnWidth'); } },
      { label: 'AutoFit Column Width', onSelect: act({ do: 'autoFitColumns' }) },
      SEP,
      { label: 'Hide Rows', icon: 'eye-off', onSelect: act({ do: 'hideRows' }) },
      { label: 'Hide Columns', onSelect: act({ do: 'hideColumns' }) },
      { label: 'Unhide Rows', icon: 'eye', tooltip: 'Shows the hidden rows inside and beside the selection.', onSelect: act({ do: 'unhideRows' }) },
      { label: 'Unhide Columns', onSelect: act({ do: 'unhideColumns' }) },
      SEP,
      { label: 'Strikethrough', icon: 'strikethrough', checked: !!s?.strike, onSelect: act({ do: 'strike' }) },
      { label: 'Protect Cells…', icon: 'lock', onSelect: act({ do: 'protect' }) },
    ];
    case 'fillTo': return [
      { label: 'Down', icon: 'arrow-down-to-line', keybinding: 'Ctrl+D', onSelect: act({ do: 'fillTo', to: 'down' }) },
      { label: 'Right', icon: 'arrow-right-to-line', keybinding: 'Ctrl+R', onSelect: act({ do: 'fillTo', to: 'right' }) },
      { label: 'Up', icon: 'arrow-up-to-line', onSelect: act({ do: 'fillTo', to: 'up' }) },
      { label: 'Left', icon: 'arrow-left-to-line', onSelect: act({ do: 'fillTo', to: 'left' }) },
    ];
    case 'clear': return [
      { label: 'Clear All', icon: 'trash-2', onSelect: act({ do: 'clearAll' }) },
      { label: 'Clear Formats', icon: 'eraser', onSelect: act({ do: 'clearFormat' }) },
      { label: 'Clear Contents', keybinding: 'Delete', onSelect: act({ do: 'clearContents' }) },
    ];
    case 'sortFilter': return [
      { label: 'Sort Smallest to Largest', icon: 'arrow-up-narrow-wide', tooltip: 'Sorts the selected cells, or the block of data around the cell, by the column the cell is in. A heading row stays on top.', onSelect: act({ do: 'sort', ascending: true }) },
      { label: 'Sort Largest to Smallest', icon: 'arrow-down-wide-narrow', onSelect: act({ do: 'sort', ascending: false }) },
      { label: 'Custom Sort…', icon: 'list-ordered', onSelect: act({ do: 'customSort' }) },
      SEP,
      { label: 'Filter', icon: 'funnel', checked: !!s?.filter, onSelect: act({ do: 'filter' }) },
      { label: 'Clear', icon: 'funnel-x', disabled: !s?.filter, onSelect: act({ do: 'clearFilter' }) },
      { label: 'Reapply', icon: 'refresh-cw', disabled: !s?.filter, onSelect: act({ do: 'reapplyFilter' }) },
    ];
    case 'find': return [
      { label: 'Find…', icon: 'search', keybinding: 'Ctrl+F', onSelect: act({ do: 'find' }) },
      { label: 'Replace…', icon: 'replace', keybinding: 'Ctrl+H', onSelect: act({ do: 'replace' }) },
    ];
    case 'charts': return [
      { label: 'Area', icon: 'chart-area', onSelect: act({ do: 'chart', kind: 'area' }) },
      { label: 'Radar', icon: 'radar', onSelect: act({ do: 'chart', kind: 'radar' }) },
    ];
    case 'zoom': return SHEET_ZOOMS.map((percent) => ({ label: `${percent}%`, checked: s?.zoom === percent, onSelect: act({ do: 'zoom', percent }) }));
    default: return null;
  }
}

// ── Colour swatches ──────────────────────────────────────────────────────────
// A colour in a menu is shown as itself: a small filled square, registered as
// an icon while a toolbar is up.

const swatchId = (kind: 'text' | 'fill', name: string): string => `ws-swatch-${kind}-${name.toLowerCase()}`;
const swatchSvg = (colour: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4" fill="${colour}" stroke="currentColor" stroke-opacity="0.35" stroke-width="1"/></svg>`;
let swatchUsers = 0;
function useSwatches(): { dispose(): void } {
  const all = (each: (id: string, colour: string) => void): void => {
    each(swatchId('text', 'Black'), SHEET_BORDER_BLACK);
    for (const c of SHEET_COLORS) { each(swatchId('text', c.name), c.text); each(swatchId('fill', c.name), c.fill); }
  };
  if (swatchUsers++ === 0) all((id, colour) => registerIcon(id, swatchSvg(colour)));
  return { dispose: () => { if (--swatchUsers === 0) all((id) => { unregisterIcon(id); }); } };
}

// ── The bars ─────────────────────────────────────────────────────────────────

const act = (action: SheetFormatAction) => ({ command: FORMAT_COMMAND, args: [action] as const });

/** Makes one bar's controls into a place: each maker puts a control in `into`. */
function makers(p: string, toggles: Bar['toggles']) {
  const icon = (into: HTMLElement, id: string, glyph: string, title: string, action: SheetFormatAction, hint?: string): HTMLButtonElement =>
    createIconButton(into, { id: `${p}.${id}`, icon: glyph, title, size: 'sm', hint, ...act(action) });
  const text = (into: HTMLElement, id: string, glyph: string | undefined, label: string, action: SheetFormatAction, title?: string): HTMLButtonElement =>
    createButton(into, { id: `${p}.${id}`, label, icon: glyph, kind: 'ghost', size: 'sm', title, ...act(action) });
  const on = (name: ToggleName, b: HTMLButtonElement): HTMLButtonElement => { setToolbarPressed(b, false); toggles.set(name, b); return b; };
  const menu = (into: HTMLElement, name: SheetMenuName, glyph: string | undefined, title: string, label?: string, chevron = true, id: string = name): HTMLButtonElement => {
    const b = label !== undefined
      ? createButton(into, { id: `${p}.${id}`, label, icon: glyph, kind: 'ghost', size: 'sm', title, command: MENU_COMMAND, args: [name] })
      : createIconButton(into, { id: `${p}.${id}`, icon: glyph ?? 'chevron-down', title, size: 'sm', command: MENU_COMMAND, args: [name] });
    b.dataset.wsMenu = name;
    markToolbarMenu(b, chevron);
    return b;
  };
  /** A large control: its icon over its words. A line break in the label is kept. */
  const large = (b: HTMLButtonElement): HTMLButtonElement => { markRibbonLarge(b); return b; };
  return { icon, text, on, menu, large };
}

/** The bar that comes to the selection for a finger: the few acts a finger reaches for most. The ribbon has the rest. */
function fillTouchBar(kit: IKitToolbar, p: string): Bar {
  const bar = kit.element;
  const toggles: Bar['toggles'] = new Map();
  const m = makers(p, toggles);
  const number = m.menu(bar, 'number', 'hash', 'Number Format', 'General');
  number.setAttribute('aria-label', 'Number Format, General');
  kit.separator();
  m.on('bold', m.icon(bar, 'bold', 'bold', 'Bold', { do: 'bold' }));
  m.on('italic', m.icon(bar, 'italic', 'italic', 'Italic', { do: 'italic' }));
  m.menu(bar, 'fill', 'paint-bucket', 'Fill Colour');
  kit.separator();
  m.menu(bar, 'sum', 'sigma', 'Insert a Function');
  m.menu(bar, 'sortFilter', 'funnel', 'Sort & Filter');
  kit.separator();
  createIconButton(bar, { id: `${p}.ask`, icon: 'sparkles', title: 'Ask About the Selected Cells in Chat', size: 'sm', command: ASK_COMMAND });
  return { kit, toggles, number };
}

const RIBBON_TABS = ['Home', 'Insert', 'Formulas', 'Data', 'View'] as const;

/** The ribbon's controls, tab by tab and group by group, in the exam's order. */
function fillRibbon(ribbon: IKitRibbon, p: string, options: ISheetToolbarOptions): Bar {
  const toggles: Bar['toggles'] = new Map();
  const m = makers(p, toggles);

  // ── Home ──
  if (options.reset) {
    const g = ribbon.group('Home', 'Reset sheet');
    m.large(createButton(g.body, { id: 'worksheet.sheet.reset', label: 'Reset', icon: 'rotate-ccw', kind: 'ghost', size: 'sm', title: 'Reset Sheet', hint: 'Restores the item to its original state. Cannot be undone.', command: RESET_COMMAND }));
  }
  let g = ribbon.group('Home', 'Undo');
  let [r1, r2, r3] = g.rows(2);
  const undo = m.icon(r1, 'undo', 'undo-2', 'Undo', { do: 'undo' });
  const redo = m.icon(r2, 'redo', 'redo-2', 'Redo', { do: 'redo' });

  g = ribbon.group('Home', 'Clipboard');
  m.large(m.text(g.body, 'paste', 'clipboard-paste', 'Paste', { do: 'paste' }));
  [r1, r2] = g.rows(2);
  m.icon(r1, 'cut', 'scissors', 'Cut', { do: 'cut' });
  m.icon(r1, 'copy', 'copy', 'Copy', { do: 'copy' });
  m.on('painter', m.icon(r2, 'painter', 'paintbrush', 'Format Painter', { do: 'painter' }, 'Copies the selected cell\'s format; the next cells selected take it.'));
  m.menu(r2, 'pasteOptions', 'clipboard-list', 'Paste Options');

  g = ribbon.group('Home', 'Fonts');
  [r1, r2] = g.rows(2);
  const font = m.menu(r1, 'font', undefined, 'Font', SHEET_DEFAULT_FONT);
  font.classList.add('ws-ribbon__box', 'ws-ribbon__box--font');
  font.setAttribute('aria-label', `Font, ${SHEET_DEFAULT_FONT}`);
  const fontSize = m.menu(r1, 'fontSize', undefined, 'Font Size', String(SHEET_DEFAULT_FONT_SIZE));
  fontSize.classList.add('ws-ribbon__box');
  fontSize.setAttribute('aria-label', `Font Size, ${SHEET_DEFAULT_FONT_SIZE}`);
  m.icon(r1, 'largerText', 'a-arrow-up', 'Increase Font Size', { do: 'largerText' });
  m.icon(r1, 'smallerText', 'a-arrow-down', 'Decrease Font Size', { do: 'smallerText' });
  m.on('bold', m.icon(r2, 'bold', 'bold', 'Bold', { do: 'bold' }));
  m.on('italic', m.icon(r2, 'italic', 'italic', 'Italic', { do: 'italic' }));
  m.on('underline', m.icon(r2, 'underline', 'underline', 'Underline', { do: 'underline' }));
  m.on('doubleUnderline', m.icon(r2, 'doubleUnderline', 'ws-double-underline', 'Double Underline', { do: 'doubleUnderline' }));
  m.menu(r2, 'borders', 'grid-3x3', 'Borders');
  m.menu(r2, 'fill', 'paint-bucket', 'Fill Colour');
  m.menu(r2, 'textColor', 'baseline', 'Font Colour');

  g = ribbon.group('Home', 'Alignment');
  [r1, r2] = g.rows(2);
  m.on('top', m.icon(r1, 'valignTop', 'align-vertical-justify-start', 'Top Align', { do: 'valign', to: 'top' }));
  m.on('middle', m.icon(r1, 'valignMiddle', 'align-vertical-justify-center', 'Middle Align', { do: 'valign', to: 'middle' }));
  m.on('bottom', m.icon(r1, 'valignBottom', 'align-vertical-justify-end', 'Bottom Align', { do: 'valign', to: 'bottom' }));
  m.menu(r1, 'rotate', 'rotate-cw', 'Orientation');
  m.on('left', m.icon(r2, 'alignLeft', 'align-left', 'Align Left', { do: 'align', to: 'left' }));
  m.on('center', m.icon(r2, 'alignCenter', 'align-center', 'Center', { do: 'align', to: 'center' }));
  m.on('right', m.icon(r2, 'alignRight', 'align-right', 'Align Right', { do: 'align', to: 'right' }));
  m.icon(r2, 'outdent', 'indent-decrease', 'Decrease Indent', { do: 'outdent' });
  m.icon(r2, 'indent', 'indent-increase', 'Increase Indent', { do: 'indent' });
  [r1, r2] = g.rows(2);
  m.on('wrap', m.text(r1, 'wrap', 'wrap-text', 'Wrap Text', { do: 'wrap' }));
  m.on('merge', m.text(r2, 'merge', 'merge', 'Merge & Center', { do: 'merge' }));
  m.menu(r2, 'merge', undefined, 'Merge Options', undefined, false, 'mergeOptions');

  g = ribbon.group('Home', 'Numbers');
  [r1, r2] = g.rows(2);
  const number = m.menu(r1, 'number', undefined, 'Number Format', 'General');
  number.classList.add('ws-ribbon__box', 'ws-ribbon__box--font');
  number.setAttribute('aria-label', 'Number Format, General');
  m.icon(r2, 'percent', 'percent', 'Percent Style', { do: 'percent' });
  m.icon(r2, 'comma', 'ws-comma', 'Comma Style', { do: 'comma' });
  m.icon(r2, 'moreDecimals', 'decimals-arrow-right', 'Increase Decimal', { do: 'moreDecimals' });
  m.icon(r2, 'fewerDecimals', 'decimals-arrow-left', 'Decrease Decimal', { do: 'fewerDecimals' });

  g = ribbon.group('Home', 'Styles');
  m.large(m.menu(g.body, 'conditional', 'table-properties', 'Conditional Format', 'Conditional\nFormat'));
  m.large(m.text(g.body, 'formatTable', 'table-2', 'Format\nTable', { do: 'table' }, 'Format Table'));
  m.large(m.menu(g.body, 'cellStyles', 'palette', 'Cell Styles', 'Cell\nStyles'));

  g = ribbon.group('Home', 'Cells');
  m.large(m.menu(g.body, 'insert', 'list-plus', 'Insert', 'Insert'));
  m.large(m.menu(g.body, 'delete', 'list-minus', 'Delete', 'Delete'));
  m.large(m.menu(g.body, 'format', 'settings-2', 'Format', 'Format'));

  g = ribbon.group('Home', 'Editing');
  [r1, r2] = g.rows(2);
  m.menu(r1, 'sum', 'sigma', 'Sum', 'Sum');
  m.menu(r2, 'fillTo', 'arrow-down-to-line', 'Fill', 'Fill');
  [r1, r2, r3] = g.rows(3);
  m.menu(r1, 'sortFilter', 'funnel', 'Sort & Filter', 'Sort & Filter');
  m.menu(r2, 'find', 'search', 'Find', 'Find');
  m.menu(r3, 'clear', 'eraser', 'Clear', 'Clear');

  // ── Insert ──
  g = ribbon.group('Insert', 'Tables');
  m.large(m.text(g.body, 'table', 'table-2', 'Table', { do: 'table' }));
  g = ribbon.group('Insert', 'Charts');
  m.large(m.text(g.body, 'chartColumn', 'chart-column', 'Column', { do: 'chart', kind: 'column' }, 'Column Chart'));
  m.large(m.text(g.body, 'chartLine', 'chart-line', 'Line', { do: 'chart', kind: 'line' }, 'Line Chart'));
  m.large(m.text(g.body, 'chartPie', 'chart-pie', 'Pie', { do: 'chart', kind: 'pie' }, 'Pie Chart'));
  [r1, r2, r3] = g.rows(3);
  m.text(r1, 'chartBar', 'chart-bar', 'Bar', { do: 'chart', kind: 'bar' }, 'Bar Chart');
  m.text(r2, 'chartScatter', 'chart-scatter', 'Scatter', { do: 'chart', kind: 'scatter' }, 'Scatter Chart');
  m.menu(r3, 'charts', 'chart-area', 'More Charts', 'More Charts…');
  g = ribbon.group('Insert', 'Illustrations');
  m.large(m.text(g.body, 'shapes', 'shapes', 'Shapes', { do: 'shapes' }));
  m.large(m.text(g.body, 'picture', 'image', 'Picture', { do: 'insertImage' }, 'Insert a Picture Over the Cells'));
  m.large(m.text(g.body, 'cellPicture', 'image-plus', 'Picture\nin Cell', { do: 'insertCellImage' }, 'Insert a Picture in a Cell'));

  // ── Formulas ──
  g = ribbon.group('Formulas', 'Function library');
  m.large(m.menu(g.body, 'sum', 'sigma', 'AutoSum', 'AutoSum', true, 'autoSum'));
  m.large(m.text(g.body, 'functions', 'function-square', 'Insert\nFunction', { do: 'functions' }, 'Insert Function'));
  for (let i = 0; i < SHEET_FUNCTION_KINDS.length; i += 3) {
    const rows = g.rows(3);
    SHEET_FUNCTION_KINDS.slice(i, i + 3).forEach((kind, j) => { m.menu(rows[j], `fn:${kind}`, undefined, `${kind} Functions`, kind); });
  }
  g = ribbon.group('Formulas', 'Formula auditing');
  [r1, r2, r3] = g.rows(3);
  m.text(r1, 'tracePrecedents', 'arrow-up-left', 'Trace Precedents', { do: 'tracePrecedents' }, 'Selects the cells this cell\'s formula reads.');
  m.text(r2, 'traceDependents', 'arrow-down-right', 'Trace Dependents', { do: 'traceDependents' }, 'Selects the cells whose formulas read this cell.');
  m.on('showFormulas', m.text(r3, 'showFormulas', 'square-function', 'Show Formulas', { do: 'showFormulas' }));

  // ── Data ──
  g = ribbon.group('Data', 'Sort and filter');
  m.large(m.menu(g.body, 'sort', 'arrow-down-wide-narrow', 'Sort', 'Sort'));
  m.on('filter', m.large(m.text(g.body, 'filter', 'funnel', 'Filter', { do: 'filter' })));
  [r1, r2] = g.rows(2);
  m.text(r1, 'clearFilter', 'funnel-x', 'Clear', { do: 'clearFilter' }, 'Clear the Filter');
  m.text(r2, 'reapplyFilter', 'refresh-cw', 'Reapply', { do: 'reapplyFilter' }, 'Reapply the Filter');
  g = ribbon.group('Data', 'Data tools');
  m.large(m.text(g.body, 'textToColumns', 'columns-3', 'Text to\nColumns', { do: 'textToColumns' }, 'Text to Columns'));
  m.large(m.text(g.body, 'removeDuplicates', 'copy-minus', 'Remove\nDuplicates', { do: 'removeDuplicates' }, 'Remove Duplicates'));
  m.large(m.text(g.body, 'textToNumber', 'binary', 'Text to\nNumber', { do: 'textToNumber' }, 'Turns numbers kept as text in the selection into numbers.'));
  g = ribbon.group('Data', 'Outline');
  m.large(m.text(g.body, 'group', 'group', 'Group', { do: 'group' }));
  m.large(m.text(g.body, 'ungroup', 'ungroup', 'Ungroup', { do: 'ungroup' }));

  // ── View ──
  g = ribbon.group('View', 'Show');
  [r1, r2] = g.rows(2);
  m.on('headings', m.text(r1, 'headings', 'heading', 'Headings', { do: 'headings' }));
  m.on('gridlines', m.text(r2, 'gridlines', 'grid-3x3', 'Gridlines', { do: 'gridlines' }));
  g = ribbon.group('View', 'Zoom');
  m.large(m.menu(g.body, 'zoom', 'zoom-in', 'Zoom', 'Zoom'));
  m.large(m.text(g.body, 'zoom100', 'search', '100%', { do: 'zoom', percent: 100 }, 'Zoom to 100%'));
  g = ribbon.group('View', 'Window');
  m.large(m.menu(g.body, 'freeze', 'snowflake', 'Freeze Panes', 'Freeze\nPanes'));

  // Ask, at the end of the tab row, on every tab.
  createButton(ribbon.trailing, { id: `${p}.ask`, label: 'Ask', icon: 'sparkles', kind: 'ghost', size: 'sm', title: 'Ask About the Selected Cells in Chat', command: ASK_COMMAND });

  // A stand-in toolbar handle for the ribbon: what the bar list holds for every bar.
  const kit: IKitToolbar = { element: ribbon.element, separator: () => undefined, spacer: () => undefined, dispose: () => ribbon.dispose() };
  return { kit, toggles, undo, redo, number, font, fontSize };
}

/** Sets a box's words (the font's name, the size, the number format). */
function setBox(box: HTMLElement | undefined, text: string, name: string): void {
  const label = box?.querySelector('.px-btn__label');
  if (!box || !label || label.textContent === text) return;
  label.textContent = text;
  box.setAttribute('aria-label', `${name}, ${text}`);
}

function paint(bar: Bar, s: SheetFormatState | null): void {
  const on: Record<ToggleName, boolean> = {
    bold: !!s?.bold, italic: !!s?.italic, underline: !!s?.underline && !s.doubleUnderline, doubleUnderline: !!s?.doubleUnderline, wrap: !!s?.wrap, merge: !!s?.merged, filter: !!s?.filter, painter: !!s?.painter,
    left: s?.align === 'left', center: s?.align === 'center', right: s?.align === 'right', top: s?.valign === 'top', middle: s?.valign === 'middle', bottom: s?.valign === 'bottom',
    showFormulas: !!s?.showFormulas, headings: s?.headings ?? true, gridlines: s?.gridlines ?? true,
  };
  for (const [id, button] of bar.toggles) setToolbarPressed(button, on[id]);
  if (bar.undo) bar.undo.disabled = !s?.canUndo;
  if (bar.redo) bar.redo.disabled = !s?.canRedo;
  // A box is named for what the cell has; a screen reader hears what the box is, then that.
  setBox(bar.number, numberFormatLabel(s?.numberFormat ?? ''), 'Number Format');
  setBox(bar.font, s?.fontFamily || SHEET_DEFAULT_FONT, 'Font');
  setBox(bar.fontSize, String(s?.fontSize || SHEET_DEFAULT_FONT_SIZE), 'Font Size');
}

export interface ISheetToolbar {
  dispose(): void;
}

// Two glyphs the icon set has none for: a double underline and the comma of Comma Style.
const OWN_ICONS: Record<string, string> = {
  'ws-double-underline': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6a6 6 0 0 0 12 0V3"/><path d="M4 18h16"/><path d="M4 22h16"/></svg>',
  'ws-comma': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 13c0 3-1 5-3.5 6.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>',
};
let ownIconUsers = 0;
function useOwnIcons(): { dispose(): void } {
  if (ownIconUsers++ === 0) for (const [id, svg] of Object.entries(OWN_ICONS)) registerIcon(id, svg);
  return { dispose: () => { if (--ownIconUsers === 0) for (const id of Object.keys(OWN_ICONS)) unregisterIcon(id); } };
}

/**
 * Puts the ribbon over a mounted sheet: before `sheetEl` in its parent (a
 * column), and the bar that comes to the selection inside it.
 */
export function mountSheetToolbar(sheetEl: HTMLElement, format: ISheetFormat, options: ISheetToolbarOptions): ISheetToolbar {
  const parent = sheetEl.parentElement;
  const swatches = useSwatches();
  const ownIcons = useOwnIcons();
  const ribbon = createRibbon(null, { label: 'Sheet ribbon', tabs: RIBBON_TABS });
  ribbon.element.classList.add('ws-ribbon', 'ws-toolbar');
  parent?.insertBefore(ribbon.element, sheetEl);
  // Beside the sheet, never inside it: the engine owns what is in its own element.
  const touch = createToolbar(parent, { label: 'Selection toolbar', kind: 'float' });
  touch.element.classList.add('ws-touchbar');
  touch.element.hidden = true;
  const bars = [fillRibbon(ribbon, 'worksheet.toolbar', options), fillTouchBar(touch, 'worksheet.touchbar')];
  const mine: Live = { format, options, bars };
  live = mine;

  /** The bar at the selection: shown to a finger, just over the selection's first cell (under it when there is no room). */
  const placeTouchBar = (): void => {
    const el = touch.element;
    const byFinger = document.documentElement.dataset.inputModality === 'touch';
    const cell = byFinger ? format.selectionRect() : null;
    const sheet = sheetEl.getBoundingClientRect();
    const box = (parent ?? sheetEl).getBoundingClientRect();
    if (!cell || cell.bottom < sheet.top || cell.top > sheet.bottom) { el.hidden = true; return; }
    el.hidden = false;
    const h = el.offsetHeight;
    const w = el.offsetWidth;
    const gap = 8;
    // Over the cell while that keeps the bar on the sheet; else under it.
    const above = cell.top - h - gap;
    const top = (above >= sheet.top + gap ? above : Math.min(cell.bottom + gap, sheet.bottom - h - gap)) - box.top;
    const left = Math.min(Math.max(cell.left - box.left, gap), Math.max(gap, box.width - w - gap));
    el.style.top = `${Math.round(top)}px`;
    el.style.left = `${Math.round(left)}px`;
  };

  const refresh = (): void => {
    const s = format.state();
    for (const b of bars) paint(b, s);
    ribbon.settle();
    placeTouchBar();
  };
  const sub = format.onChange(refresh);
  // A key in the sheet that asks for one of these menus (Ctrl+Shift+Plus: Insert).
  // Opened once the key is done with: the engine takes the keys back to the grid as it finishes one, and the menu must have them after that.
  // A tab opened with the mouse or a finger: the keys go back to the grid, as after any press on the ribbon.
  const onTabPress = (e: Event): void => { if (live === mine && (e.target as HTMLElement | null)?.closest?.('[role="tab"]')) keysBackToGrid(mine); };
  ribbon.element.addEventListener('click', onTabPress);
  const onMenuKey = (e: Event): void => { const name = (e as CustomEvent).detail; setTimeout(() => { if (live === mine) showSheetMenu(name); }, 0); };
  sheetEl.addEventListener(SHEET_MENU_EVENT, onMenuKey);
  const modality = new MutationObserver(placeTouchBar);
  modality.observe(document.documentElement, { attributes: true, attributeFilter: ['data-input-modality'] });
  refresh();

  let gone = false;
  return {
    dispose: () => {
      if (gone) return;
      gone = true;
      sub.dispose();
      sheetEl.removeEventListener(SHEET_MENU_EVENT, onMenuKey);
      modality.disconnect();
      ribbon.element.removeEventListener('click', onTabPress);
      if (live === mine) live = null;
      ribbon.dispose();
      touch.dispose();
      swatches.dispose();
      ownIcons.dispose();
    },
  };
}
