// xlsxToSheet.ts — an Excel workbook read into one sheet file's workbook.
//
// Edit As Sheet makes a `.sheet` beside an .xlsx: every sheet of the workbook
// that is not very hidden, in its order, with its values, formulas, formats,
// sizes, merges and pictures (what `ooxml.ts` reads). The Excel file is only
// read. Pure apart from the reader, so it is tested without the engine.

import type { IWorkbookData } from '@univerjs/core';
import { openXlsx, sheetToSnapshot } from './ooxml.js';

/** A sheet file's first size: an imported sheet gets at least this much room, and grows as any sheet does. */
const MIN_ROWS = 1000;
const MIN_COLUMNS = 52;
const DRAWINGS = 'SHEET_DRAWING_PLUGIN';

export interface XlsxToSheetResult {
  readonly workbook: IWorkbookData;
  /** What came across, and what the reader had to leave: said to the person afterwards. */
  readonly stats: { sheets: number; hiddenSheets: number; formulas: number; images: number; imagesSkipped: number; textBoxesDropped: number };
}

/** Read an .xlsx or .xlsm into one workbook. Throws when the bytes are not a workbook or it holds no sheet to show. */
export async function xlsxToWorkbook(bytes: Uint8Array | ArrayBuffer, name: string): Promise<XlsxToSheetResult> {
  const book = await openXlsx(bytes);
  const unitId = `sheet-from-xlsx-${Date.now()}`;
  const stats = { sheets: 0, hiddenSheets: 0, formulas: 0, images: 0, imagesSkipped: 0, textBoxesDropped: 0 };
  const sheets: Record<string, unknown> = {};
  const styles: Record<string, unknown> = {};
  const drawings: Record<string, unknown> = {};
  const sheetOrder: string[] = [];
  let first: IWorkbookData | null = null;
  for (const sheetName of book.sheetNames) {
    const state = book.sheetState(sheetName);
    if (state === 'veryHidden') continue;
    const sheetId = `s${sheetOrder.length}`;
    const snap = sheetToSnapshot(await book.readSheet(sheetName), book, { unitId, sheetId });
    first ??= snap.workbook;
    const sheet = { ...(snap.workbook.sheets[sheetId] as unknown as Record<string, unknown>) };
    sheet.rowCount = Math.max(Number(sheet.rowCount) || 0, MIN_ROWS);
    sheet.columnCount = Math.max(Number(sheet.columnCount) || 0, MIN_COLUMNS);
    // A sheet hidden in Excel stays in the file, hidden, so a formula that reads it still computes.
    if (state === 'hidden') { sheet.hidden = 1; stats.hiddenSheets++; }
    sheets[sheetId] = sheet;
    sheetOrder.push(sheetId);
    // Style keys come from the workbook's own style table, so the same key is the same style on every sheet.
    Object.assign(styles, snap.workbook.styles);
    const drawn = (snap.workbook.resources ?? []).find((r) => r.name === DRAWINGS);
    if (drawn) Object.assign(drawings, JSON.parse(drawn.data) as Record<string, unknown>);
    stats.sheets++;
    stats.formulas += snap.stats.formulas;
    stats.images += snap.stats.images;
    stats.imagesSkipped += snap.stats.imagesSkipped;
    stats.textBoxesDropped += snap.stats.textBoxesDropped;
  }
  if (!first || sheetOrder.every((id) => (sheets[id] as { hidden?: number }).hidden === 1)) throw new Error('The workbook has no sheet to show.');
  const workbook = {
    ...first,
    id: unitId,
    name,
    sheetOrder,
    styles,
    sheets,
    resources: Object.keys(drawings).length ? [{ name: DRAWINGS, data: JSON.stringify(drawings) }] : undefined,
  } as unknown as IWorkbookData;
  if (!workbook.resources) delete (workbook as { resources?: unknown }).resources;
  return { workbook, stats };
}
