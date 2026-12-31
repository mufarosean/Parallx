// sheetSolution.ts — Worksheets: the worked solution of a problem's sheet, hidden and shown.
//
// PURE. A solution sits in columns to the right of the question or in rows
// below it. The problem tab and the sheet other tools mount (sheetSurface.ts)
// hide it the same way: by its columns' content (solutionVisibility.ts), so a
// column the person wrote in stays, or by its rows.
import type { IWorkbookData } from '@univerjs/core';
import { applySolutionVisibility, indexPristine, solutionSegments, type ColumnSegment, type PristineIndex, type SheetLike } from './solutionVisibility.js';

export interface SolutionPlace { readonly solutionCol: number; readonly solutionRow: number }
type Rows = { rowData?: Record<number, { hd?: number }> };

export const firstSheet = (snap: IWorkbookData | null): SheetLike | null => (snap ? (snap.sheets[snap.sheetOrder[0]] as unknown as SheetLike) ?? null : null);

export const NOTHING_PRISTINE: PristineIndex = { content: new Set(), lastContentCol: -1 };
export function pristineOf(snap: IWorkbookData | null, place: SolutionPlace): PristineIndex {
  const sheet = firstSheet(snap);
  return sheet ? indexPristine(sheet, place.solutionCol) : NOTHING_PRISTINE;
}

/** The solution's columns to hide, as runs; the student's own columns are left out. */
export function solutionColumns(snap: IWorkbookData, place: SolutionPlace, pristine: PristineIndex): ColumnSegment[] {
  const sheet = firstSheet(snap);
  return sheet && place.solutionCol >= 0 ? solutionSegments(sheet, place.solutionCol, pristine) : [];
}

/** Rebuild visibility from the marker on: only the solution hides, never the
 *  student's columns, whatever an earlier snapshot had flagged. */
export function withSolution(snap: IWorkbookData, place: SolutionPlace, pristine: PristineIndex, show: boolean): IWorkbookData {
  const sheet = firstSheet(snap);
  if (sheet && place.solutionCol >= 0) applySolutionVisibility(sheet, place.solutionCol, pristine, show);
  // A solution below the question hides by rows, from its "SOLUTION" row to the last row with content.
  if (sheet && place.solutionRow >= 0) {
    const rows = ((sheet as unknown as Rows).rowData ??= {});
    const last = Math.max(place.solutionRow, ...Object.keys(sheet.cellData ?? {}).map(Number));
    for (let r = place.solutionRow; r <= last; r++) {
      if (!show) (rows[r] ??= {}).hd = 1;
      else if (rows[r]?.hd) delete rows[r].hd;
    }
  }
  return snap;
}
