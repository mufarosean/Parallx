// Worksheets: what the panes, the commands and the pages do with sheets. Make
// one, open one, make one from an Excel file, read part of one for a page.

import { URI } from '../../platform/uri.js';
import { isExcelFile } from './sheetList.js';
import { SHEET_FILE_EXTENSION, serializeSheetFile, sheetTitle, uniqueSheetFileName } from './sheetFile.js';
import type { SheetRangeData } from './sheetRangeBlock.js';
import type { SheetValueAsk } from './sheetValueInline.js';
import { WS_PLACES_ID } from './worksheetConstants.js';
import { sheetsToFocus, state, type ParallxApiLike } from './state.js';
import { WS_ICON_SVG } from './widgets.js';

function iconHtml(id: string): string {
  try { return state.api?.icons?.createIconHtml?.(id, 14) || WS_ICON_SVG; } catch { return WS_ICON_SVG; }
}
/** The tab icon of a sheet file. */
export function sheetFileIconHtml(): string { return iconHtml('table'); }

const fileUriOf = (filePath: string): string => URI.file(filePath).toString();

export async function readSheetText(filePath: string): Promise<string> {
  const fs = state.api?.workspace?.fs;
  if (!fs) throw new Error('No workspace folder is open.');
  return (await fs.readFile(fileUriOf(filePath))).content ?? '';
}

export async function writeSheetText(filePath: string, text: string): Promise<void> {
  const fs = state.api?.workspace?.fs;
  if (!fs) throw new Error('No workspace folder is open.');
  await fs.writeFile(fileUriOf(filePath), text);
}

/**
 * What the file looks like from outside (when it was last written, how big it is): null when
 * it is not there, '' when that could not be asked. A change of this is the cheap sign that
 * something wrote the file; whether it was this tab is then settled by reading it.
 */
export async function sheetFileStamp(filePath: string): Promise<string | null> {
  const fs = state.api?.workspace?.fs;
  try {
    if ((await fs?.exists(fileUriOf(filePath))) === false) return null;
    const stat = await fs?.stat?.(fileUriOf(filePath));
    return stat ? `${stat.mtime}:${stat.size}` : '';
  } catch { return ''; }
}

/** Write a sheet's text to a new file beside where it was, then open it (after `beforeOpening`, when given): where the work goes when its own file is gone. Returns the copy's file name. */
export async function saveSheetCopy(filePath: string, text: string, beforeOpening?: () => Promise<void>): Promise<string | undefined> {
  const api = state.api;
  const fs = api?.workspace?.fs;
  if (!api || !fs) return undefined;
  try {
    const folder = URI.file(filePath).dirname ?? URI.file(filePath);
    const taken = (await fs.readdir(folder.toString()).catch(() => [] as { name: string }[])).map((entry) => entry.name);
    const target = folder.joinPath(uniqueSheetFileName(sheetTitle(filePath), taken));
    await fs.writeFile(target.toString(), text);
    // The copy is on disk before anything is closed or opened.
    await beforeOpening?.();
    await api.editors.openFileEditor?.(target.fsPath);
    return target.basename;
  } catch (err) {
    void api.window?.showErrorMessage?.(`The copy could not be saved: ${(err as Error).message}`);
    return undefined;
  }
}

/**
 * Edit As Sheet: make a sheet file from an Excel workbook, beside it, and open
 * it. The Excel file is only read. `target` is what an editor's More Actions
 * passes (`{ fsPath }`) or a path. Returns the new file's path.
 */
export async function editAsSheet(target?: unknown): Promise<string | undefined> {
  const api = state.api;
  const fs = api?.workspace?.fs;
  const filePath = typeof target === 'string' ? target : (target as { fsPath?: unknown } | null)?.fsPath;
  if (!api || !fs || typeof filePath !== 'string' || !isExcelFile(filePath)) {
    void api?.window?.showInformationMessage?.('Open an Excel file (.xlsx) first, then choose Edit As Sheet from its More Actions.');
    return undefined;
  }
  const source = URI.file(filePath);
  try {
    const read = await fs.readFile(source.toString());
    if (read.encoding !== 'base64' || !read.content) throw new Error('the file could not be read');
    const bin = atob(read.content);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const title = source.basename.replace(/\.[^.]+$/, '');
    const { xlsxToWorkbook } = await import('./xlsxToSheet.js');
    const { workbook, stats } = await xlsxToWorkbook(bytes, title);
    const folder = source.dirname ?? source;
    const taken = (await fs.readdir(folder.toString()).catch(() => [] as { name: string }[])).map((entry) => entry.name);
    const made = folder.joinPath(uniqueSheetFileName(title, taken));
    await fs.writeFile(made.toString(), serializeSheetFile(workbook));
    sheetsToFocus.add(made.fsPath);
    await api.editors.openFileEditor?.(made.fsPath);
    const left = [
      stats.imagesSkipped ? `${stats.imagesSkipped} picture${stats.imagesSkipped === 1 ? '' : 's'} in a format the app cannot show` : '',
      stats.textBoxesDropped ? `${stats.textBoxesDropped} text box${stats.textBoxesDropped === 1 ? '' : 'es'}` : '',
    ].filter(Boolean);
    void api.window?.showInformationMessage?.(`"${made.basename}" was made from "${source.basename}", which is unchanged. Charts and macros do not come across${left.length ? `; nor did ${left.join(' and ')}` : ''}.`);
    return made.fsPath;
  } catch (err) {
    void api.window?.showErrorMessage?.(`"${source.basename}" could not be made into a sheet: ${(err as Error).message}`);
    return undefined;
  }
}

/**
 * Make a new sheet file and open it. The name is asked for unless one is
 * given; the file goes in the given folder, else the workspace's first
 * folder. Returns the file's path, or undefined when nothing was made.
 */
export async function newSheet(name?: unknown, folder?: unknown): Promise<string | undefined> {
  const api = state.api;
  const fs = api?.workspace?.fs;
  const folderUri = typeof folder === 'string' && folder ? folder : api?.workspace?.workspaceFolders?.[0]?.uri;
  if (!api || !fs || !folderUri) {
    void api?.window?.showInformationMessage?.('Open a folder first: a sheet is a file in the workspace.');
    return undefined;
  }
  let wanted = typeof name === 'string' ? name : undefined;
  if (wanted === undefined) {
    wanted = await api.window?.showInputBox?.({ prompt: 'Name the sheet', value: 'Untitled', placeholder: 'Budget 2026' });
    if (wanted === undefined) return undefined;
  }
  const parent = /^[a-z][a-z0-9+.-]*:\/\//i.test(folderUri) ? URI.parse(folderUri) : URI.file(folderUri);
  const taken = (await fs.readdir(parent.toString()).catch(() => [] as { name: string }[])).map((entry) => entry.name);
  const target = parent.joinPath(uniqueSheetFileName(wanted, taken));
  try {
    await fs.writeFile(target.toString(), serializeSheetFile(null));
  } catch (err) {
    void api.window?.showErrorMessage?.(`The sheet could not be made: ${(err as Error).message}`);
    return undefined;
  }
  // A sheet just made is made to be typed into: it takes the keyboard when it opens.
  sheetsToFocus.add(target.fsPath);
  await api.editors.openFileEditor?.(target.fsPath);
  return target.fsPath;
}

/** Open… : a sheet or an Excel file from the system's picker, the workspace's or not. */
export async function openAnySheet(): Promise<void> {
  const dialog = (window as { parallxElectron?: { dialog?: { openFile?(opts: unknown): Promise<string[] | null> } } }).parallxElectron?.dialog;
  const folder = state.api?.workspace?.workspaceFolders?.[0]?.uri;
  const picked = await dialog?.openFile?.({ filters: [{ name: 'Spreadsheets', extensions: ['sheet', 'xlsx', 'xlsm', 'xls'] }], ...(folder ? { defaultPath: /^[a-z][a-z0-9+.-]*:\/\//i.test(folder) ? URI.parse(folder).fsPath : folder } : {}) });
  if (picked?.[0]) await state.api?.editors.openFileEditor?.(picked[0]);
}

/** Home, in Worksheets' one tab. */
export async function openHome(): Promise<void> {
  if (state.api?.places) await state.api.places.open({ tool: WS_PLACES_ID, place: 'home' });
  else await state.api?.editors.openEditor({ typeId: 'worksheet', title: 'Worksheets', iconHtml: iconHtml('table'), instanceId: 'home' });
}

/** The scratch sheet, in a tab of its own. */
export async function openScratch(): Promise<void> {
  await state.api?.editors.openEditor({ typeId: 'worksheet', title: 'Scratch Sheet', iconHtml: iconHtml('table-2'), instanceId: 'scratch' });
}

/** What the Sheet Range block (sheetRangeBlock.ts) needs of the workspace: its sheet files, a range of one read now, how a file looks from outside, and the sheet opened at a cell. A file is kept by its path from the workspace folder. */
export function sheetRangeData(api: ParallxApiLike): SheetRangeData & SheetValueAsk {
  const sheets = async (): Promise<{ uri: string; path: string; name: string }[]> =>
    ((await api.workspace?.listFiles?.()) ?? []).filter((f) => f.name.toLowerCase().endsWith(SHEET_FILE_EXTENSION)).map((f) => ({ uri: f.uri, path: f.relativePath, name: f.name }));
  // A file is found by reading the folders, which is not done on every look: the place it was found at is kept until it is gone from there.
  const found = new Map<string, string>();
  const missed = new Map<string, number>();
  const uriOf = async (path: string): Promise<string | undefined> => {
    const fs = api.workspace?.fs;
    const known = found.get(path);
    if (known && (await fs?.exists(known).catch(() => false))) return known;
    found.delete(path);
    // A file that was not there is looked for again only after a while: finding it reads every folder.
    if (Date.now() - (missed.get(path) ?? 0) < 4_000) return undefined;
    const uri = (await sheets()).find((f) => f.path === path)?.uri;
    if (uri) { found.set(path, uri); missed.delete(path); } else missed.set(path, Date.now());
    return uri;
  };
  return {
    listSheets: async () => (await sheets()).map((f) => ({ path: f.path, name: f.name })).sort((a, b) => a.path.localeCompare(b.path)),
    read: async (path, sheet, range) => {
      const uri = await uriOf(path);
      const fs = api.workspace?.fs;
      if (!uri || !fs) return { missing: true };
      const content = (await fs.readFile(uri)).content ?? '';
      return (await import('./sheetRange.js')).readSheetRange(content, sheet, range);
    },
    stamp: async (path) => {
      const uri = await uriOf(path);
      if (!uri) return 'missing';
      const stat = await api.workspace?.fs?.stat?.(uri).catch(() => undefined);
      return stat ? `${stat.mtime}:${stat.size}` : '';
    },
    selection: async (path) => {
      const uri = await uriOf(path);
      const cells = uri ? (await import('./panes/sheetFilePane.js')).selectedCellsOfSheet(URI.parse(uri).fsPath) : null;
      return cells ? { sheet: cells.sheet, range: cells.range } : null;
    },
    say: (words) => { void api.window?.showInformationMessage?.(words); },
    live: async (host, path, cell) => {
      const uri = await uriOf(path);
      if (!uri) return null;
      const { createSheetFilePane } = await import('./panes/sheetFilePane.js');
      const { parseRangeText } = await import('./sheetRange.js');
      const pane = createSheetFilePane(host, URI.parse(uri).fsPath);
      const at = parseRangeText(cell);
      if (at) pane.restoreViewState({ view: { row: at.r0, col: at.c0, scrollRow: Math.max(0, at.r0 - 1), scrollCol: at.c0 } });
      await pane.ready;
      return { end: async () => { await pane.dispose(); } };
    },
    askCell: (fileLabel, offered) => api.window?.showInputBox?.({ prompt: `Which cell of ${fileLabel}?`, value: offered, placeholder: 'E7, or with its sheet: Budget!E7' }) ?? Promise.resolve(undefined),
    choose: async () => {
      const all = await sheets();
      if (!all.length) { void api.window?.showInformationMessage?.('The workspace has no sheet yet. New Sheet makes one.'); return undefined; }
      const pick = await api.window?.showQuickPick?.(all.map((f) => ({ label: f.name, description: f.path })), { placeholder: 'Show part of which sheet?' }) as { description?: string } | undefined;
      return pick && !Array.isArray(pick) ? pick.description : undefined;
    },
    open: (path, sheet, cell) => { void uriOf(path).then((uri) => (uri ? api.editors.openFileEditor?.(uri, { reveal: { ...(sheet ? { sheet } : {}), ...(cell ? { cell } : {}) } }) : undefined)); },
  };
}

/**
 * Show the Selected Cells in a New Page: the cells selected in the sheet on
 * screen become a Sheet Range block on a page made for it, which follows the
 * sheet from then on. The sheet is saved first, so the page reads what he sees.
 */
export async function showSelectedCellsInPage(api: ParallxApiLike): Promise<boolean> {
  const { selectedCellsOfSheet, settleSheetFiles } = await import('./panes/sheetFilePane.js');
  const cells = selectedCellsOfSheet();
  if (!cells) { void api.window?.showInformationMessage?.('Open a sheet and select the cells to show first.'); return false; }
  const key = (p: string): string => p.replace(/\\/g, '/').toLowerCase();
  const file = ((await api.workspace?.listFiles?.()) ?? []).find((f) => key(URI.parse(f.uri).fsPath) === key(cells.filePath));
  if (!file) { void api.window?.showInformationMessage?.('The sheet is not a file of the workspace, so a page cannot follow it.'); return false; }
  await settleSheetFiles();
  const title = `${sheetTitle(cells.filePath)} ${cells.range}`;
  const made = await api.commands.executeCommand?.('canvas.newPageWithBlock', 'parallx.worksheet.range', { file: file.relativePath, sheet: cells.sheet, range: cells.range }, title);
  if (!made) { void api.window?.showInformationMessage?.('The page could not be made.'); return false; }
  return true;
}
