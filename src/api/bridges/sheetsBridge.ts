// sheetsBridge.ts — `parallx.sheets` and `parallx.records` for tools
//
// `sheets`: a sheet inside a tool's own pane, shown by whichever tool has a
// spreadsheet (services/sheetSurfaces.ts). `records`: a record of practice
// another tool offers to be taken over (services/practiceRecords.ts).
// Everything a tool mounts or listens to here ends when the tool does.

import type { IDisposable } from '../../platform/lifecycle.js';
import { currentSheetSurface, mountSheet, onDidChangeSheetSurfaces, readSheetFile, type IMountedSheet, type ISheetFile, type ISheetMountOptions } from '../../services/sheetSurfaces.js';
import { listPracticeRecords, onDidChangePracticeRecords, type IPracticeRecord } from '../../services/practiceRecords.js';

export type SheetsApi = ReturnType<typeof createSheetsApi>;
export type RecordsApi = ReturnType<typeof createRecordsApi>;

export function createSheetsApi(subscriptions: IDisposable[]) {
  let over = false;
  subscriptions.push({ dispose: () => { over = true; } });
  return Object.freeze({
    /** A tool that shows sheets is on. */
    get available(): boolean { return !!currentSheetSurface(); },
    /** A tool that shows sheets came or went. */
    onDidChange: (listener: () => void): IDisposable => { const d = onDidChangeSheetSurfaces(() => listener()); subscriptions.push(d); return d; },
    /** A sheet in `container`; null when no tool that shows sheets is on. */
    mount: async (container: HTMLElement, options?: ISheetMountOptions): Promise<IMountedSheet | null> => {
      const sheet = await mountSheet(container, options);
      if (sheet && over) { sheet.dispose(); return null; }
      if (sheet) subscriptions.push(sheet);
      return sheet;
    },
    /** A workbook file's sheets, with what the file says about each; null when no tool that reads them is on. */
    readFile: (path: string, onProgress?: (done: number, total: number) => void): Promise<ISheetFile | null> => readSheetFile(path, onProgress),
  });
}

export function createRecordsApi(subscriptions: IDisposable[]) {
  return Object.freeze({
    /** The records offered now. */
    list: (): readonly IPracticeRecord[] => listPracticeRecords(),
    onDidChange: (listener: () => void): IDisposable => { const d = onDidChangePracticeRecords(() => listener()); subscriptions.push(d); return d; },
  });
}
