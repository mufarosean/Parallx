// sheetRange.ts — a range of a sheet file as rows to draw in a page.
//
// The Sheet Range block (sheetRangeBlock.ts) shows part of a `.sheet` file
// in a page. This reads the file's saved text and gives the cells of one
// range as a person sees them in the sheet: what each shows (a formula's
// result, a number in its format), whether it is a number, whether it is
// bold. The file is read, never copied: the block asks again when the file
// changes. Pure: no engine, no DOM.

import { parseSheetFile } from './sheetFile.js';
import { cellParts, columnLetters, type TextCell, type TextSheet, type TextStyle } from './sheetText.js';

/** The most a block draws; a longer range says how many rows it left out. */
export const RANGE_MAX_ROWS = 60;
export const RANGE_MAX_COLUMNS = 26;

/** A range by its corners, rows and columns counted from 0. */
export interface RangeBox { readonly r0: number; readonly c0: number; readonly r1: number; readonly c1: number }

export interface RangeCell { readonly text: string; readonly numeric: boolean; readonly bold: boolean }

export interface SheetRangeView {
  /** The sheet's name as the workbook has it. */
  readonly sheet: string;
  /** The range drawn, as "A1:E7". */
  readonly range: string;
  /** The first cell, to open the sheet at. */
  readonly first: string;
  /** The letters over its columns. */
  readonly columns: readonly string[];
  readonly rows: readonly { readonly n: number; readonly cells: readonly RangeCell[] }[];
  /** Rows and columns of the range that were left out (past the most a block draws). */
  readonly moreRows: number;
  readonly moreColumns: number;
}

export type SheetRangeResult = { readonly view: SheetRangeView; readonly error?: undefined } | { readonly view?: undefined; readonly error: string };

function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** "A1:E7" (or one cell, "B2") as a box, corners in either order; null when it is not a range. */
export function parseRangeText(text: string): RangeBox | null {
  const m = /^\s*\$?([A-Za-z]{1,3})\$?(\d{1,7})\s*(?::\s*\$?([A-Za-z]{1,3})\$?(\d{1,7}))?\s*$/.exec(String(text ?? ''));
  if (!m) return null;
  const c0 = columnIndex(m[1]); const r0 = Number(m[2]) - 1;
  const c1 = m[3] ? columnIndex(m[3]) : c0; const r1 = m[4] ? Number(m[4]) - 1 : r0;
  if (r0 < 0 || r1 < 0) return null;
  return { r0: Math.min(r0, r1), c0: Math.min(c0, c1), r1: Math.max(r0, r1), c1: Math.max(c0, c1) };
}

export const rangeText = (box: RangeBox): string => {
  const a = `${columnLetters(box.c0)}${box.r0 + 1}`; const b = `${columnLetters(box.c1)}${box.r1 + 1}`;
  return a === b ? a : `${a}:${b}`;
};

const hasContent = (cell: TextCell | null | undefined, styles: Record<string, TextStyle | null | undefined>): boolean => !!cell && cellParts(cell, styles).shown !== '';

/** The box around every cell of a sheet that shows something; null for an empty sheet. */
function usedBox(sheet: TextSheet, styles: Record<string, TextStyle | null | undefined>): RangeBox | null {
  let r0 = Infinity; let c0 = Infinity; let r1 = -1; let c1 = -1;
  for (const [rk, row] of Object.entries(sheet.cellData ?? {})) {
    const r = Number(rk);
    if (!Number.isInteger(r) || !row) continue;
    for (const [ck, cell] of Object.entries(row)) {
      const c = Number(ck);
      if (!Number.isInteger(c) || !hasContent(cell, styles)) continue;
      if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c;
    }
  }
  return r1 < 0 ? null : { r0, c0, r1, c1 };
}

/** The names of a sheet file's sheets, in their order ([] when the text is not a sheet file or holds none). */
export function sheetNamesOf(content: string): string[] {
  const workbook = parseSheetFile(content).workbook as unknown as { sheetOrder: string[]; sheets: Record<string, TextSheet> } | null;
  return workbook ? workbook.sheetOrder.map((id) => String(workbook.sheets[id]?.name ?? id)) : [];
}

/**
 * One range of a sheet file's saved text. `sheetName` '' is the first sheet;
 * `range` '' is everything the sheet holds. What cannot be shown is said in
 * words a person can act on.
 */
export function readSheetRange(content: string, sheetName: string, range: string): SheetRangeResult {
  const parsed = parseSheetFile(content);
  if (parsed.error) return { error: `The file cannot be read as a sheet. ${parsed.error}` };
  const workbook = parsed.workbook as unknown as { sheetOrder: string[]; sheets: Record<string, TextSheet>; styles?: Record<string, TextStyle | null> } | null;
  if (!workbook) return { error: 'The sheet has nothing in it yet.' };
  const styles = workbook.styles ?? {};
  const want = String(sheetName ?? '').trim();
  const names = workbook.sheetOrder.map((id) => String(workbook.sheets[id]?.name ?? id));
  const at = want ? names.findIndex((n) => n.trim().toLowerCase() === want.toLowerCase()) : 0;
  if (at < 0) return { error: `The file has no sheet named "${want}". Its sheets: ${names.join(', ')}.` };
  const sheet = workbook.sheets[workbook.sheetOrder[at]];
  const asked = String(range ?? '').trim();
  const box = asked ? parseRangeText(asked) : usedBox(sheet, styles);
  if (asked && !box) return { error: `"${asked}" is not a range. Write it as A1:E7.` };
  if (!box) return { error: `The sheet "${names[at]}" has nothing in it yet.` };
  const r1 = Math.min(box.r1, box.r0 + RANGE_MAX_ROWS - 1);
  const c1 = Math.min(box.c1, box.c0 + RANGE_MAX_COLUMNS - 1);
  const columns: string[] = [];
  for (let c = box.c0; c <= c1; c++) columns.push(columnLetters(c));
  const rows: { n: number; cells: RangeCell[] }[] = [];
  for (let r = box.r0; r <= r1; r++) {
    const row = sheet.cellData?.[String(r)] ?? null;
    const cells: RangeCell[] = [];
    for (let c = box.c0; c <= c1; c++) {
      const cell = row?.[String(c)] ?? null;
      if (!cell) { cells.push({ text: '', numeric: false, bold: false }); continue; }
      const parts = cellParts(cell, styles);
      const style = typeof cell.s === 'string' ? styles[cell.s] : (cell.s as TextStyle | null | undefined);
      cells.push({ text: parts.shown, numeric: parts.numeric, bold: style?.bl === 1 || style?.bl === true });
    }
    rows.push({ n: r + 1, cells });
  }
  return { view: { sheet: names[at], range: rangeText(box), first: `${columnLetters(box.c0)}${box.r0 + 1}`, columns, rows, moreRows: box.r1 - r1, moreColumns: box.c1 - c1 } };
}
