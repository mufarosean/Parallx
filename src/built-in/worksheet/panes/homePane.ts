// Worksheets: Home. The workspace's spreadsheets, last changed first.

import { URI } from '../../../platform/uri.js';
import { showExtensionContextMenu, type ExtensionMenuAnchor, type IExtensionMenuItem } from '../../../ui/contextMenu.js';
import { createIconElement } from '../../../ui/iconRegistry.js';
import { createBlock, createEmptyState, createPageHeader } from '../../../ui/kit.js';
import { createRecord } from '../../../ui/records.js';
import { formatRelativeTime } from '../../../ui/relativeTime.js';
import { editAsSheet } from '../actions.js';
import { isExcelFile, isSpreadsheet, sheetEntries, type SheetEntry } from '../sheetList.js';
import { state } from '../state.js';

/** How long after a file changes the list is read again: a sheet being worked on saves often. */
const RELOAD_MS = 400;

async function readEntries(): Promise<SheetEntry[]> {
  const workspace = state.api?.workspace;
  const files = ((await workspace?.listFiles?.()) ?? []).filter((f) => isSpreadsheet(f.name));
  const at = new Map<string, number>();
  await Promise.all(files.map(async (f) => { at.set(f.uri, (await workspace?.fs?.stat?.(f.uri).catch(() => undefined))?.mtime ?? 0); }));
  return sheetEntries(files, (uri) => at.get(uri) ?? 0);
}

function rowMenu(entry: SheetEntry, at: ExtensionMenuAnchor): void {
  const api = state.api;
  const items: IExtensionMenuItem[] = [
    { label: 'Open', icon: 'file-spreadsheet', onSelect: () => void api?.editors.openFileEditor?.(entry.uri) },
    { label: 'Reveal in Explorer', icon: 'folder-open', onSelect: () => void api?.commands.executeCommand?.('explorer.revealInExplorer', entry.uri) },
    ...(isExcelFile(entry.name) ? [{ label: 'Edit As Sheet', icon: 'table', onSelect: () => void editAsSheet(URI.parse(entry.uri).fsPath) }] : []),
  ];
  showExtensionContextMenu(at, items, { autoSelectFirst: 'getBoundingClientRect' in at }, (icon, c) => c.appendChild(createIconElement(icon, 14)));
}

export function createHomePane(container: HTMLElement): { dispose(): void } {
  const root = createBlock(container, 'div', { className: 'ws-home' });
  const col = createBlock(root, 'div', { className: 'ws-home__col' });
  createPageHeader(col, {
    front: true, title: 'Worksheets',
    primary: { id: 'worksheet.home.new', label: 'New Sheet…', command: 'worksheet.newSheet' },
    secondary: [{ id: 'worksheet.home.open', label: 'Open…', command: 'worksheet.openSheet' }],
  });
  const body = createBlock(col, 'div', { className: 'ws-home__body' });
  let disposed = false;
  let seq = 0;
  let drawn = '';

  const render = async (): Promise<void> => {
    const mine = ++seq;
    const entries = await readEntries().catch(() => [] as SheetEntry[]);
    if (disposed || mine !== seq) return;
    const now = entries.map((e) => `${e.uri}|${formatRelativeTime(e.changedAt)}`).join('\n') || 'none';
    // The same list is left as it is, so the keyboard keeps its place in it.
    if (now === drawn) return;
    drawn = now;
    const rows = [...body.querySelectorAll<HTMLElement>('.ws-home__row')];
    const held = rows.find((r) => r === document.activeElement)?.dataset.uri;
    body.replaceChildren();
    if (!entries.length) { createEmptyState(body, { icon: 'table', headline: 'No sheets yet' }); return; }
    const list = createBlock(body, 'div', { className: 'ws-home__list', attrs: { role: 'list', 'aria-label': 'Sheets' } });
    for (const entry of entries) {
      const item = createBlock(list, 'div', { attrs: { role: 'listitem' } });
      const row = createRecord(item, { id: null, label: entry.name, title: entry.path, className: 'ws-home__row', onOpen: () => void state.api?.editors.openFileEditor?.(entry.uri) });
      row.dataset.uri = entry.uri;
      const icon = createBlock(row, 'span', { className: 'ws-home__icon' });
      icon.appendChild(createIconElement(isExcelFile(entry.name) || /\.xls$/i.test(entry.name) ? 'file-spreadsheet' : 'table', 16));
      createBlock(row, 'span', { className: 'ws-home__name', text: entry.name });
      createBlock(row, 'span', { className: 'ws-home__folder', text: entry.folder });
      createBlock(row, 'span', { className: 'ws-home__when', text: entry.changedAt ? formatRelativeTime(entry.changedAt) : '' });
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        // The Menu key gives no place of its own: the menu then opens under the row.
        rowMenu(entry, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : row);
      });
      if (entry.uri === held) row.focus({ preventScroll: true });
    }
  };

  void render();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const changed = state.api?.workspace?.onDidFilesChange?.((events) => {
    if (!events.some((e) => isSpreadsheet(e.uri) || !/\.[a-z0-9]+$/i.test(e.uri))) return; // a folder moved carries its sheets
    clearTimeout(timer);
    timer = setTimeout(() => void render(), RELOAD_MS);
  });
  return { dispose: () => { disposed = true; clearTimeout(timer); changed?.dispose(); root.remove(); } };
}
