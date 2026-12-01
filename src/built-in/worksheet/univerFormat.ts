// univerFormat.ts — the engine's side of the sheet's toolbar (sheetFormat.ts).
//
// Part of the engine bundle (see univerHost.ts): it reads how the active cell
// is formatted and runs one act on the selection. Wherever the engine has a
// command for an act, the command is used, so an act here is the same act the
// engine's own ribbon did (the whole selection, one undo step).

import { BorderStyleTypes, BorderType, ICommandService, IUndoRedoService } from '@univerjs/core';
import type { Univer } from '@univerjs/core';
import type { FUniver } from '@univerjs/core/lib/facade';
import { FormatPainterStatus, IFormatPainterService, SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import { IRenderManagerService } from '@univerjs/engine-render';
import { expandToContinuousRange } from '@univerjs/sheets';
import { ILayoutService } from '@univerjs/ui';
import { UniverSheetsSortPreset } from '@univerjs/presets/preset-sheets-sort';
import UniverPresetSheetsSortEnUS from '@univerjs/presets/preset-sheets-sort/locales/en-US';
import { UniverSheetsFilterPreset } from '@univerjs/presets/preset-sheets-filter';
import UniverPresetSheetsFilterEnUS from '@univerjs/presets/preset-sheets-filter/locales/en-US';
import { UniverSheetsFindReplacePreset } from '@univerjs/presets/preset-sheets-find-replace';
import UniverPresetSheetsFindReplaceEnUS from '@univerjs/presets/preset-sheets-find-replace/locales/en-US';
import '@univerjs/presets/lib/styles/preset-sheets-find-replace.css';
import '@univerjs/presets/lib/styles/preset-sheets-sort.css';
import '@univerjs/presets/lib/styles/preset-sheets-filter.css';
import { UniverSheetsConditionalFormattingPreset } from '@univerjs/presets/preset-sheets-conditional-formatting';
import UniverPresetSheetsConditionalFormattingEnUS from '@univerjs/presets/preset-sheets-conditional-formatting/locales/en-US';
import { UniverSheetsTablePreset } from '@univerjs/presets/preset-sheets-table';
import UniverPresetSheetsTableEnUS from '@univerjs/presets/preset-sheets-table/locales/en-US';
import '@univerjs/presets/lib/styles/preset-sheets-conditional-formatting.css';
import '@univerjs/presets/lib/styles/preset-sheets-table.css';
import { IDescriptionService } from '@univerjs/sheets-formula';
import { INTERCEPTOR_POINT, SheetInterceptorService, SheetsSelectionsService } from '@univerjs/sheets';
import { SHEET_BORDER_BLACK, SHEET_CELL_STYLES } from './sheetFormat.js';
import { referencedRanges } from './formulaRefs.js';
import type { ISheetFormat, SheetAlign, SheetBorderLine, SheetBorders, SheetFormatAction, SheetFormatState, SheetFunctionKind, SheetInsert, SheetOverflow, SheetRule, SheetVAlign } from './sheetFormat.js';

/** The engine's commands for the acts that are one command each. */
const COMMANDS: Partial<Record<SheetFormatAction['do'], string>> = {
  undo: 'univer.command.undo',
  redo: 'univer.command.redo',
  bold: 'sheet.command.set-range-bold',
  italic: 'sheet.command.set-range-italic',
  underline: 'sheet.command.set-range-underline',
  strike: 'sheet.command.set-range-stroke',
  percent: 'sheet.command.numfmt.set.percent',
  currency: 'sheet.command.numfmt.set.currency',
  moreDecimals: 'sheet.command.numfmt.add.decimal.command',
  fewerDecimals: 'sheet.command.numfmt.subtract.decimal.command',
  painter: 'sheet.command.set-once-format-painter',
  textToNumber: 'sheet.command.text-to-number',
  insertImage: 'sheet.command.insert-float-image',
  functions: 'formula-ui.operation.more-functions',
  numberFormats: 'sheet.operation.open.numfmt.panel',
  protect: 'sheet.command.add-range-protection-from-toolbar',
  clearFormat: 'sheet.command.clear-selection-format',
  clearAll: 'sheet.command.clear-selection-all',
  largerText: 'sheet.command.set-range-font-increase',
  smallerText: 'sheet.command.set-range-font-decrease',
  mergeAcross: 'sheet.command.add-worksheet-merge-horizontal',
  mergeDown: 'sheet.command.add-worksheet-merge-vertical',
  unmerge: 'sheet.command.remove-worksheet-merge',
  insertCellImage: 'sheet.command.insert-cell-image',
  customSort: 'sheet.command.sort-range-custom',
  clearFilter: 'sheet.command.clear-filter-criteria',
  reapplyFilter: 'sheet.command.re-calc-filter',
  find: 'ui.operation.open-find-dialog',
  replace: 'ui.operation.open-replace-dialog',
  cut: 'univer.command.cut',
  copy: 'univer.command.copy',
  table: 'sheet.operation.open-table-selector',
  clearContents: 'sheet.command.clear-selection-content',
};

/** The engine's numbers for the kinds of rule its conditional formatting panel opens on (CF_MENU_OPERATION). */
const RULES: Record<SheetRule, number> = { new: 1, manage: 2, highlight: 3, rank: 4, formula: 5, colorScale: 6, dataBar: 7, icons: 8, clearSelection: 9, clearSheet: 10 };
/** The engine's numbers for the function library's kinds (FunctionType). */
const FUNCTION_KINDS: Record<SheetFunctionKind, number> = {
  'Financial': 0, 'Date & Time': 1, 'Math & Trig': 2, 'Statistical': 3, 'Lookup & Reference': 4, 'Database': 5, 'Logical': 7, 'Information': 8, 'Engineering': 9,
};
/** A double underline, in the engine's numbers (TextDecoration.DOUBLE). */
const DOUBLE_LINE = 10;
/** One step of indent, in pixels of padding at the cell's left. */
const INDENT_STEP = 10;

// The engine's numbers for alignment and wrapping (HorizontalAlign, VerticalAlign, WrapStrategy).
const H_ALIGN: Record<SheetAlign, number> = { left: 1, center: 2, right: 3 };
const V_ALIGN: Record<SheetVAlign, number> = { top: 1, middle: 2, bottom: 3 };
const WRAP_ON = 3;
const WRAP_OFF = 1;
const INSERTS: Record<SheetInsert, string> = {
  rowAbove: 'sheet.command.insert-row-before', rowBelow: 'sheet.command.insert-row-after',
  columnLeft: 'sheet.command.insert-col-before', columnRight: 'sheet.command.insert-col-after',
  cellsRight: 'sheet.command.insert-range-move-right', cellsDown: 'sheet.command.insert-range-move-down',
};
const OVERFLOW: Record<SheetOverflow, number> = { overflow: 1, clip: 2, wrap: 3 };
const LINES: Record<SheetBorderLine, BorderStyleTypes> = {
  thin: BorderStyleTypes.THIN, medium: BorderStyleTypes.MEDIUM, thick: BorderStyleTypes.THICK,
  dashed: BorderStyleTypes.DASHED, dotted: BorderStyleTypes.DOTTED, double: BorderStyleTypes.DOUBLE,
};

const BORDERS: Record<SheetBorders, BorderType> = {
  all: BorderType.ALL, outside: BorderType.OUTSIDE, inside: BorderType.INSIDE, top: BorderType.TOP,
  bottom: BorderType.BOTTOM, left: BorderType.LEFT, right: BorderType.RIGHT, none: BorderType.NONE,
};

/**
 * The engine parts that are switched on beside its core, for every sheet:
 * find and replace, sort, filter, conditional formatting and tables. The
 * exam's sheet has all of them on its ribbon, so a practice sheet does too.
 */
export function freeSheetParts(_free: boolean): { presets: unknown[]; locales: Record<string, unknown>[] } {
  const presets: unknown[] = [UniverSheetsFindReplacePreset(), UniverSheetsSortPreset(), UniverSheetsFilterPreset(), UniverSheetsConditionalFormattingPreset(), UniverSheetsTablePreset()];
  const locales = [UniverPresetSheetsFindReplaceEnUS, UniverPresetSheetsSortEnUS, UniverPresetSheetsFilterEnUS, UniverPresetSheetsConditionalFormattingEnUS, UniverPresetSheetsTableEnUS] as Record<string, unknown>[];
  return { presets, locales };
}

interface CellStyle {
  bl?: number; it?: number; ul?: { s?: number; t?: number }; st?: { s?: number }; ff?: string | null; fs?: number;
  pd?: { l?: number } | null; ht?: number | null; vt?: number | null; tb?: number | null; tr?: { a?: number } | null; n?: { pattern?: string } | null;
}

export function createSheetFormat(univer: Univer, univerAPI: FUniver, isDisposed: () => boolean): ISheetFormat & { dispose(): void } {
  const injector = univer.__getInjector();
  const commands = injector.get(ICommandService);
  const listeners = new Set<() => void>();
  const subs: { dispose(): void }[] = [];
  let undoStatus = { undos: 0, redos: 0 };
  // One telling for a burst of commands. A timer, not a paint frame: a window that is not painting
  // (minimised, behind another) still has a sheet whose toolbar must be right when it is seen again.
  let pending: ReturnType<typeof setTimeout> | null = null;
  const tell = (): void => {
    if (pending || isDisposed()) return;
    pending = setTimeout(() => { pending = null; if (!isDisposed()) for (const l of [...listeners]) { try { l(); } catch (err) { console.warn('[SheetFormat] listener threw:', err); } } }, 16);
  };
  subs.push(commands.onCommandExecuted(tell));
  try {
    const sub = injector.get(IUndoRedoService).undoRedoStatus$.subscribe((s) => { undoStatus = s; tell(); });
    subs.push({ dispose: () => sub.unsubscribe() });
  } catch { /* no undo service: the two buttons stay off */ }

  const sheet = () => univerAPI.getActiveWorkbook()?.getActiveSheet() ?? null;

  // Show Formulas: while it is on, a cell with a formula is drawn as its formula. Nothing in the sheet changes.
  let showFormulas = false;
  try {
    subs.push(injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
      priority: 5,
      handler: (cell, _location, next) => next(showFormulas && cell?.f ? { ...cell, v: cell.f, t: 1, p: null } : cell),
    }));
  } catch { /* no interceptors: Show Formulas does nothing */ }
  /** Has the grid drawn again after something that is not a cell changed. */
  const redraw = (): void => {
    try {
      const book = univerAPI.getActiveWorkbook();
      const render = book ? injector.get(IRenderManagerService).getRenderById(book.getId()) : null;
      // The engine keeps what each cell shows; told it is stale, it reads every cell again, then paints.
      const skeleton = render?.with(SheetSkeletonManagerService).getCurrentSkeleton();
      skeleton?.makeDirty(true);
      skeleton?.calculate();
      (render?.mainComponent as { makeForceDirty?: (state?: boolean) => void } | undefined)?.makeForceDirty?.(true);
      render?.mainComponent?.makeDirty(true);
    } catch { /* engine going */ }
  };

  function state(): SheetFormatState | null {
    if (isDisposed()) return null;
    try {
      const s = sheet();
      const cell = s?.getSelection()?.getCurrentCell();
      const range = s?.getActiveRange();
      if (!s || !cell || !range) return null;
      const at = s.getRange(cell.actualRow, cell.actualColumn);
      const style = (at.getCellStyleData() ?? {}) as CellStyle;
      const freeze = s.getFreeze();
      let painter = false;
      try { painter = injector.get(IFormatPainterService).getStatus() !== FormatPainterStatus.OFF; } catch { /* not there */ }
      let filter = false;
      try { filter = !!s.getFilter(); } catch { /* the filter part is not on for this sheet */ }
      const alignOf = <T extends string>(map: Record<T, number>, v: number | null | undefined): T | '' => (Object.keys(map) as T[]).find((k) => map[k] === v) ?? '';
      return {
        range: range.getA1Notation(),
        bold: style.bl === 1, italic: style.it === 1, underline: style.ul?.s === 1, strike: style.st?.s === 1,
        wrap: style.tb === WRAP_ON,
        overflow: style.tb === WRAP_ON ? 'wrap' : style.tb === OVERFLOW.clip ? 'clip' : 'overflow',
        merged: at.isPartOfMerge(),
        align: alignOf(H_ALIGN, style.ht), valign: alignOf(V_ALIGN, style.vt),
        numberFormat: style.n?.pattern && style.n.pattern !== 'General' ? style.n.pattern : '',
        fontFamily: style.ff ?? '', fontSize: style.fs ?? 0, rotation: style.tr?.a ?? 0,
        frozenRows: Math.max(0, freeze?.ySplit ?? 0), frozenColumns: Math.max(0, freeze?.xSplit ?? 0),
        filter, painter,
        canUndo: undoStatus.undos > 0, canRedo: undoStatus.redos > 0,
        doubleUnderline: style.ul?.s === 1 && style.ul.t === DOUBLE_LINE,
        gridlines: !s.hasHiddenGridLines(),
        headings: !headingsHidden(),
        showFormulas,
        zoom: Math.round(s.getZoom() * 100),
      };
    } catch {
      return null;
    }
  }

  /** The cells an act with no selection of its own works on: the selection, or the block of data around a single cell. */
  function workingRange() {
    const s = sheet();
    const range = s?.getActiveRange();
    if (!s || !range) return null;
    if (range.getWidth() * range.getHeight() > 1) return range;
    // The whole block the cell is in, out to the first empty row and column on each side (the
    // engine's own getDataRegion reaches one row and one column out, no further).
    const at = { startRow: range.getRow(), endRow: range.getRow(), startColumn: range.getColumn(), endColumn: range.getColumn() };
    const block = expandToContinuousRange(at, { left: true, right: true, up: true, down: true }, s.getSheet());
    return s.getRange(block.startRow, block.startColumn, block.endRow - block.startRow + 1, block.endColumn - block.startColumn + 1);
  }

  function sort(ascending: boolean): boolean {
    const s = sheet();
    const cell = s?.getSelection()?.getCurrentCell();
    let region = workingRange();
    if (!s || !cell || !region) return false;
    const column = Math.min(Math.max(cell.actualColumn - region.getColumn(), 0), region.getWidth() - 1);
    // A heading stays where it is: words over a number in the column sorted by is a heading row, as Excel reads it.
    if (region.getHeight() > 2) {
      // What the cells hold, not how they are shown: 1850 shown as "1,850.00" is still a number.
      const values = region.getCellDatas().map((row) => row.map((c) => c?.v));
      const isNumber = (v: unknown): boolean => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
      const top = values[0]?.[column];
      if (typeof top === 'string' && top.trim() !== '' && !isNumber(top) && isNumber(values[1]?.[column])) {
        region = s.getRange(region.getRow() + 1, region.getColumn(), region.getHeight() - 1, region.getWidth());
      }
    }
    region.sort({ column, ascending });
    return true;
  }

  function toggleFilter(): boolean {
    const s = sheet();
    if (!s) return false;
    const on = s.getFilter();
    if (on) return on.remove();
    return !!workingRange()?.createFilter();
  }

  function freeze(what: 'row' | 'column' | 'here' | 'none'): boolean {
    const s = sheet();
    const cell = s?.getSelection()?.getCurrentCell();
    if (!s) return false;
    if (what === 'none') s.cancelFreeze();
    else if (what === 'row') s.setFrozenRows(1);
    else if (what === 'column') s.setFrozenColumns(1);
    else {
      if (!cell || (cell.actualRow === 0 && cell.actualColumn === 0)) return false;
      s.setFreeze({ xSplit: cell.actualColumn, ySplit: cell.actualRow, startRow: cell.actualRow, startColumn: cell.actualColumn });
    }
    return true;
  }

  // Headings: the engine draws a sheet's row and column headings at a size, kept with the sheet; with no height
  // they are gone. Whether they are away is read from the sheet, so a sheet saved with them away opens saying so.
  const HEADING_SIZES = { width: 46, height: 20 };
  const headingsWere = new Map<string, { width: number; height: number }>();
  const headingSkeleton = () => {
    const book = univerAPI.getActiveWorkbook();
    return book ? injector.get(IRenderManagerService).getRenderById(book.getId())?.with(SheetSkeletonManagerService).getCurrentSkeleton() ?? null : null;
  };
  const headingsHidden = (): boolean => headingSkeleton()?.columnHeaderHeight === 0;
  function toggleHeadings(): boolean {
    const book = univerAPI.getActiveWorkbook();
    const s = book?.getActiveSheet();
    const skeleton = headingSkeleton();
    if (!book || !s || !skeleton) return false;
    const ids = { unitId: book.getId(), subUnitId: s.getSheetId() };
    const away = skeleton.columnHeaderHeight === 0;
    // Back to the sizes they had, or the engine's own for a sheet that was opened with them away.
    // Away is one pixel wide, not none: the engine reads a width of 0 as "not set" when they come back, and puts the grid in the wrong place.
    const to = away ? headingsWere.get(ids.subUnitId) ?? HEADING_SIZES : { width: 1, height: 0 };
    if (!away) headingsWere.set(ids.subUnitId, { width: skeleton.rowHeaderWidth, height: skeleton.columnHeaderHeight });
    void commands.executeCommand('sheet.command.set-row-header-width', { ...ids, size: to.width });
    void commands.executeCommand('sheet.command.set-col-header-height', { ...ids, size: to.height });
    return true;
  }

  /** The rows and columns the selection spans. */
  const span = () => {
    const range = sheet()?.getActiveRange();
    return range ? { row: range.getRow(), rows: range.getHeight(), column: range.getColumn(), columns: range.getWidth() } : null;
  };

  /** Selects the cells a formula reads (precedents) or the cells whose formulas read the active cell (dependents). */
  function trace(what: 'precedents' | 'dependents'): boolean {
    const s = sheet();
    const cell = s?.getSelection()?.getCurrentCell();
    if (!s || !cell) return false;
    const found: { startRow: number; endRow: number; startColumn: number; endColumn: number }[] = [];
    if (what === 'precedents') {
      const formula = s.getRange(cell.actualRow, cell.actualColumn).getFormula();
      if (formula) found.push(...referencedRanges(formula));
    } else {
      const data = s.getSheet().getCellMatrix();
      data.forValue((row, column, value) => {
        const f = (value as { f?: string } | null)?.f;
        if (!f) return;
        if (referencedRanges(f).some((r) => cell.actualRow >= r.startRow && cell.actualRow <= r.endRow && cell.actualColumn >= r.startColumn && cell.actualColumn <= r.endColumn)) {
          found.push({ startRow: row, endRow: row, startColumn: column, endColumn: column });
        }
      });
    }
    if (!found.length) return false;
    const book = univerAPI.getActiveWorkbook();
    if (!book) return false;
    injector.get(SheetsSelectionsService).setSelections(book.getId(), s.getSheetId(), found.map((range, i) => ({
      range: { ...range, rangeType: 0 },
      primary: i === found.length - 1 ? { ...range, actualRow: range.startRow, actualColumn: range.startColumn, isMerged: false, isMergedMainCell: false } : null,
      style: null,
    })));
    return true;
  }

  /** Rows of the working range that repeat an earlier row go; the rows under them move up. */
  function removeDuplicates(): boolean {
    const region = workingRange();
    if (!region) return false;
    const rows = region.getCellDatas();
    const seen = new Set<string>();
    const kept = rows.filter((row) => {
      const key = JSON.stringify(row.map((c) => c?.f ?? c?.v ?? ''));
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (kept.length === rows.length) return false;
    const width = region.getWidth();
    while (kept.length < rows.length) kept.push(Array.from({ length: width }, () => ({ v: '', f: null, si: null, p: null })) as never);
    region.setValues(kept as never);
    return true;
  }

  function fillTo(to: 'down' | 'right' | 'up' | 'left'): boolean {
    const s = sheet();
    const at = span();
    if (!s || !at) return false;
    const down = to === 'down' || to === 'up';
    // One row (or column) selected: it is filled from the one before it, as Ctrl+D does.
    const alone = down ? at.rows === 1 : at.columns === 1;
    const first = to === 'down' ? at.row - (alone ? 1 : 0) : to === 'up' ? at.row + at.rows - 1 + (alone ? 1 : 0) : to === 'right' ? at.column - (alone ? 1 : 0) : at.column + at.columns - 1 + (alone ? 1 : 0);
    if (first < 0) return false;
    const source = down ? s.getRange(first, at.column, 1, at.columns) : s.getRange(at.row, first, at.rows, 1);
    const top = Math.min(at.row, down ? first : at.row);
    const left = Math.min(at.column, down ? at.column : first);
    const target = down ? s.getRange(top, at.column, at.rows + (alone ? 1 : 0), at.columns) : s.getRange(at.row, left, at.rows, at.columns + (alone ? 1 : 0));
    return !!source.autoFill(target, 'COPY' as never);
  }

  function cellStyle(id: string): boolean {
    const range = sheet()?.getActiveRange();
    const style = SHEET_CELL_STYLES.find((c) => c.id === id);
    if (!range || !style) return false;
    void commands.executeCommand('sheet.command.clear-selection-format');
    if (style.text) range.setFontColor(style.text);
    if (style.fill) range.setBackground(style.fill);
    if (style.bold) range.setFontWeight('bold');
    if (style.italic) range.setFontStyle('italic');
    if (style.size) range.setFontSize(style.size);
    if (style.border) range.setBorder(style.border === 'top' ? BorderType.TOP : BorderType.BOTTOM, BorderStyleTypes.MEDIUM, style.text ?? SHEET_BORDER_BLACK);
    return true;
  }

  function functionsOf(kind: SheetFunctionKind): readonly string[] {
    if (isDisposed()) return [];
    try {
      return injector.get(IDescriptionService).getSearchListByType(FUNCTION_KINDS[kind]).map((f) => f.name).sort();
    } catch {
      return [];
    }
  }

  function run(action: SheetFormatAction): boolean {
    if (isDisposed()) return false;
    try {
      const s = sheet();
      const range = s?.getActiveRange();
      const exec = (id: string, params?: object): boolean => { void commands.executeCommand(id, params); return true; };
      switch (action.do) {
        case 'numberFormat': if (!range) return false; range.setNumberFormat(action.pattern || 'General'); return true;
        case 'textColor': return action.color ? exec('sheet.command.set-range-text-color', { value: action.color }) : exec('sheet.command.reset-range-text-color');
        case 'fill': return action.color ? exec('sheet.command.set-background-color', { value: action.color }) : exec('sheet.command.reset-background-color');
        case 'borders': if (!range) return false; range.setBorder(BORDERS[action.kind], LINES[action.line ?? 'thin'], action.color ?? SHEET_BORDER_BLACK); return true;
        case 'insert': {
          if (!range) return false;
          // As many rows or columns as are selected, as Excel does; cells shift by the selection itself.
          const count = action.what === 'rowAbove' || action.what === 'rowBelow' ? range.getHeight() : action.what === 'columnLeft' || action.what === 'columnRight' ? range.getWidth() : 0;
          return exec(INSERTS[action.what], count ? { value: count } : undefined);
        }
        case 'overflow': return exec('sheet.command.set-text-wrap', { value: OVERFLOW[action.to] });
        case 'stackText': return exec('sheet.command.set-text-rotation', { value: 'v' });
        case 'align': return exec('sheet.command.set-horizontal-text-align', { value: H_ALIGN[action.to] });
        case 'valign': return exec('sheet.command.set-vertical-text-align', { value: V_ALIGN[action.to] });
        case 'rotate': return exec('sheet.command.set-text-rotation', { value: action.degrees });
        case 'font': return exec('sheet.command.set-range-font-family', { value: action.family });
        case 'fontSize': return exec('sheet.command.set-range-fontsize', { value: action.size });
        case 'wrap': return exec('sheet.command.set-text-wrap', { value: state()?.wrap ? WRAP_OFF : WRAP_ON });
        case 'merge': return exec(state()?.merged ? 'sheet.command.remove-worksheet-merge' : 'sheet.command.add-worksheet-merge-all');
        case 'sum': return exec('formula-ui.operation.insert-function', { value: action.fn });
        case 'sort': return sort(action.ascending);
        case 'filter': return toggleFilter();
        case 'freeze': return freeze(action.what);
        case 'doubleUnderline': return exec('sheet.command.set-style', { style: { type: 'ul', value: state()?.doubleUnderline ? { s: 0 } : { s: 1, t: DOUBLE_LINE } } });
        case 'indent': case 'outdent': {
          if (!s || !range) return false;
          const cell = s.getSelection()?.getCurrentCell();
          const now = cell ? ((s.getRange(cell.actualRow, cell.actualColumn).getCellStyleData() ?? {}) as CellStyle).pd?.l ?? 0 : 0;
          const next = Math.max(0, now + (action.do === 'indent' ? INDENT_STEP : -INDENT_STEP));
          return exec('sheet.command.set-style', { style: { type: 'pd', value: next > 0 ? { l: next } : null } });
        }
        // The engine's paste is one command that is told which paste it is.
        case 'paste': return exec('univer.command.paste', { value: 'default-paste' });
        case 'pasteValues': return exec('univer.command.paste', { value: 'special-paste-value' });
        case 'pasteFormat': return exec('univer.command.paste', { value: 'special-paste-format' });
        case 'comma': if (!range) return false; range.setNumberFormat('#,##0.00'); return true;
        case 'rule': return exec('sheet.operation.open.conditional.formatting.panel', { value: RULES[action.kind] });
        case 'gridlines': if (!s) return false; s.setHiddenGridlines(!s.hasHiddenGridLines()); return true;
        case 'headings': return toggleHeadings();
        case 'showFormulas': showFormulas = !showFormulas; redraw(); return true;
        case 'tracePrecedents': return trace('precedents');
        case 'traceDependents': return trace('dependents');
        case 'removeDuplicates': return removeDuplicates();
        case 'textToColumns': {
          // The column the cell is in, over the rows of its block (or the selection's first column, when several cells are selected).
          const region = workingRange();
          const cell = s?.getSelection()?.getCurrentCell();
          if (!s || !region || !range) return false;
          const column = range.getWidth() * range.getHeight() > 1 ? range.getColumn() : cell?.actualColumn ?? region.getColumn();
          s.getRange(region.getRow(), column, region.getHeight(), 1).splitTextToColumns(true);
          return true;
        }
        case 'delete': {
          const at = span();
          if (!s || !range || !at) return false;
          if (action.what === 'rows') s.deleteRows(at.row, at.rows);
          else if (action.what === 'columns') s.deleteColumns(at.column, at.columns);
          else range.deleteCells((action.what === 'cellsLeft' ? univerAPI.Enum.Dimension.COLUMNS : univerAPI.Enum.Dimension.ROWS));
          return true;
        }
        case 'fillTo': return fillTo(action.to);
        case 'zoom': if (!s) return false; s.zoom(Math.min(4, Math.max(0.1, action.percent / 100))); return true;
        case 'rowHeight': { const at = span(); if (!s || !at || !(action.px > 0)) return false; s.setRowHeights(at.row, at.rows, action.px); return true; }
        case 'columnWidth': { const at = span(); if (!s || !at || !(action.px > 0)) return false; s.setColumnWidths(at.column, at.columns, action.px); return true; }
        case 'autoFitRows': { const at = span(); if (!s || !at) return false; s.autoResizeRows(at.row, at.rows); return true; }
        case 'autoFitColumns': { const at = span(); if (!s || !at) return false; s.autoResizeColumns(at.column, at.columns); return true; }
        case 'hideRows': { const at = span(); if (!s || !at) return false; s.hideRows(at.row, at.rows); return true; }
        case 'hideColumns': { const at = span(); if (!s || !at) return false; s.hideColumns(at.column, at.columns); return true; }
        case 'unhideRows': { const at = span(); if (!s || !at) return false; s.showRows(Math.max(0, at.row - 1), at.rows + 2); return true; }
        case 'unhideColumns': { const at = span(); if (!s || !at) return false; s.showColumns(Math.max(0, at.column - 1), at.columns + 2); return true; }
        case 'insertFunction': return exec('formula-ui.operation.insert-function', { value: action.name });
        case 'cellStyle': return cellStyle(action.id);
        default: {
          const id = COMMANDS[action.do];
          return id ? exec(id) : false;
        }
      }
    } catch (err) {
      console.warn('[SheetFormat] could not', action.do, err);
      return false;
    } finally {
      tell();
    }
  }

  function selectionText(maxCells = 2000): { range: string; text: string; cells: number } | null {
    if (isDisposed()) return null;
    try {
      const range = sheet()?.getActiveRange();
      if (!range) return null;
      const cells = range.getWidth() * range.getHeight();
      const rows = range.getDisplayValues();
      let left = maxCells;
      const lines: string[] = [];
      for (const row of rows) {
        if (left <= 0) break;
        lines.push(row.slice(0, left).join('\t'));
        left -= row.length;
      }
      return { range: range.getA1Notation(), text: lines.join('\n'), cells };
    } catch {
      return null;
    }
  }

  /**
   * Where the selection's first cell is in the window. The engine gives a cell's place on the whole
   * sheet; what is on screen is that, less what has scrolled away (frozen rows and columns do not
   * scroll), times the zoom, from the canvas's corner. The same sum the engine does for its own popups.
   */
  function selectionRect(): { left: number; top: number; right: number; bottom: number } | null {
    if (isDisposed()) return null;
    try {
      const book = univerAPI.getActiveWorkbook();
      const s = book?.getActiveSheet();
      const range = s?.getActiveRange();
      const render = book ? injector.get(IRenderManagerService).getRenderById(book.getId()) : null;
      const scene = render?.scene;
      const skeleton = render?.with(SheetSkeletonManagerService).getCurrentSkeleton();
      const view = scene?.getViewport('viewMain');
      const canvas = render?.engine.getCanvasElement();
      if (!s || !range || !scene || !skeleton || !view || !canvas) return null;
      const cell = skeleton.getCellWithCoordByIndex(range.getRow(), range.getColumn());
      const { scaleX, scaleY } = scene.getAncestorScale();
      const freeze = s.getFreeze();
      // How wide and tall the frozen part is: nothing when nothing is frozen (the engine then has no cell to measure from).
      const frozen = freeze.xSplit > 0 || freeze.ySplit > 0;
      const from = frozen ? skeleton.getNoMergeCellWithCoordByIndex(Math.max(0, freeze.startRow - freeze.ySplit), Math.max(0, freeze.startColumn - freeze.xSplit), false) : null;
      const to = frozen ? skeleton.getNoMergeCellWithCoordByIndex(Math.max(0, freeze.startRow), Math.max(0, freeze.startColumn), false) : null;
      const frozenWidth = from && to ? to.startX - from.startX : 0;
      const frozenHeight = from && to ? to.startY - from.startY : 0;
      const x = (v: number): number => (v > view.left ? v - view.viewportScrollX : frozenWidth + skeleton.rowHeaderWidth - (view.left - v)) * scaleX;
      const y = (v: number): number => (v > view.top ? v - view.viewportScrollY : frozenHeight + skeleton.columnHeaderHeight - (view.top - v)) * scaleY;
      const box = canvas.getBoundingClientRect();
      const cssWidth = Number.parseInt(canvas.style.width, 10);
      const k = cssWidth > 0 ? box.width / cssWidth : 1;
      const rect = { left: box.left + x(cell.startX) * k, top: box.top + y(cell.startY) * k, right: box.left + x(cell.endX) * k, bottom: box.top + y(cell.endY) * k };
      return rect.right > rect.left && rect.bottom > rect.top ? rect : null;
    } catch (err) {
      console.warn('[SheetFormat] the selection\'s place was not found:', err);
      return null;
    }
  }

  return {
    state,
    run,
    selectionText,
    selectionRect,
    functionsOf,
    focusGrid: () => { if (!isDisposed()) { try { injector.get(ILayoutService).focus(); } catch { /* engine going */ } } },
    onChange: (listener) => { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
    dispose: () => { if (pending) clearTimeout(pending); listeners.clear(); for (const d of subs) { try { d.dispose(); } catch { /* engine gone */ } } },
  };
}
