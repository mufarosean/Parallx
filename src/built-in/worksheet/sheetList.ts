// sheetList.ts — which files are spreadsheets, and Home's list of them.
//
// PURE (tests/unit/worksheetHome.test.ts).
import { SHEET_FILE_EXTENSION } from './sheetFile.js';

const SPREADSHEET = new RegExp(`(\\${SHEET_FILE_EXTENSION}|\\.xlsx|\\.xlsm|\\.xls)$`, 'i');

/** A `.sheet` file or an Excel one. */
export function isSpreadsheet(name: string): boolean { return SPREADSHEET.test(name) && !name.startsWith('~$'); }
/** An Excel file a sheet can be made from (the older .xls is only read by the viewer). */
export function isExcelFile(name: string): boolean { return /\.(xlsx|xlsm)$/i.test(name); }

export interface SheetEntry {
  readonly uri: string;
  readonly name: string;
  readonly path: string;
  /** The folder it is in, from the workspace's; the workspace folder's own name at its top. */
  readonly folder: string;
  /** When it was last written (ms); 0 when that could not be read. */
  readonly changedAt: number;
}

export interface ListedFile { readonly uri: string; readonly name: string; readonly relativePath: string; readonly folder: string }

/** The workspace's spreadsheets, last changed first; two of one moment by path. */
export function sheetEntries(files: readonly ListedFile[], changedAt: (uri: string) => number): SheetEntry[] {
  return files.filter((f) => isSpreadsheet(f.name)).map((f) => {
    const path = f.relativePath.replace(/\\/g, '/');
    const cut = path.lastIndexOf('/');
    return { uri: f.uri, name: f.name, path, folder: cut > 0 ? path.slice(0, cut) : f.folder, changedAt: changedAt(f.uri) };
  }).sort((a, b) => b.changedAt - a.changedAt || a.path.localeCompare(b.path));
}
