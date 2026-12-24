// sheetRangeBlock.ts — Worksheets' Sheet Range block for pages
//
// A range of a sheet file, drawn in a page from the file's saved values and
// drawn again when the file changes: the numbers in a page of notes are the
// sheet's own, never a copy. The bar names the file, the sheet and the
// range; Open Sheet (also Enter or a double-click on the cells) opens the
// sheet at that range. The file, the sheet and the range are chosen in
// Edit…; a block with no file yet offers Choose Sheet….
//
// Worksheets brings this block to the canvas while it runs
// (api.canvas.registerBlock); with Worksheets turned off the block is not
// offered, and pages that have one say Worksheets is needed. Reading a
// range is sheetRange.ts (pure, tested alone).

import type { CanvasBlockRegistration } from '../../api/bridges/canvasBlocksBridge.js';
import { createBlock, createButton } from '../../ui/kit.js';
import { createIconElement } from '../../ui/iconRegistry.js';
import type { SheetRangeResult, SheetRangeView } from './sheetRange.js';

/** A sheet file of the workspace: its path from the workspace folder, which the block keeps. */
export interface SheetFileChoice { readonly path: string; readonly name: string }

export interface SheetRangeData {
  /** The workspace's sheet files. */
  listSheets(): Promise<readonly SheetFileChoice[]>;
  /** A range of one of them, read now; `missing` when the file is not there. */
  read(path: string, sheet: string, range: string): Promise<SheetRangeResult | { missing: true }>;
  /** What the file looks like from outside (changes when it is saved); '' when that cannot be told. */
  stamp(path: string): Promise<string>;
  /** The cells selected now in the sheet's own tab, when the file is open there; null when it is not, or nothing is selected. */
  selection(path: string): Promise<{ sheet: string; range: string } | null>;
  /**
   * Make the sheet live inside `host`, on the cell given: the sheet itself, to work in. Returns the way to end it
   * (what was typed is saved first), or null when the sheet cannot be made live here.
   */
  live(host: HTMLElement, path: string, cell: string): Promise<{ end(): Promise<void> } | null>;
  /** Say a line to him (a message of the app). */
  say(words: string): void;
  /** Let him choose one of the sheet files; undefined when he chose none. */
  choose(): Promise<string | undefined>;
  open(path: string, sheet: string, cell: string): void;
}

/** The commands the block's two buttons run: each is given the block it was pressed in. */
export const RANGE_OPEN_COMMAND = 'worksheet.openSheetRange';
export const RANGE_CHOOSE_COMMAND = 'worksheet.chooseRangeSheet';

/** The blocks drawn now, by a key their buttons carry: what Open Sheet and Choose Sheet… do for each. */
const drawn = new Map<string, { open(): void; choose(): Promise<void> }>();
let drawnSeq = 0;
/** Open Sheet, pressed in the block with this key. */
export const openDrawnRange = (key: unknown): void => { drawn.get(String(key))?.open(); };
/** Choose Sheet…, pressed in the block with this key. */
export const chooseForDrawnRange = (key: unknown): Promise<void> | undefined => drawn.get(String(key))?.choose();

/** How often a block on screen looks at whether its file changed. A sheet saves itself about every second and a half. */
export const RANGE_LOOK_MS = 2000;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const fileName = (path: string): string => path.split('/').pop() || path;

/** The block's one line: the file, the sheet and the range, as its bar says them. */
export function describeRange(config: { file?: unknown; sheet?: unknown; range?: unknown }, view?: SheetRangeView): string {
  const file = str(config.file);
  if (!file) return 'Sheet Range';
  return [fileName(file), view ? view.sheet : str(config.sheet), view ? view.range : str(config.range)].filter(Boolean).join(' · ');
}

/** Draw a range as a table: column letters over it, row numbers beside it. */
export function drawRange(host: HTMLElement, view: SheetRangeView): void {
  const table = createBlock(host, 'table', { className: 'ws-range__table' });
  const head = createBlock(createBlock(table, 'thead'), 'tr');
  createBlock(head, 'th', { className: 'ws-range__corner' });
  for (const letter of view.columns) createBlock(head, 'th', { className: 'ws-range__letter', text: letter, attrs: { scope: 'col' } });
  const body = createBlock(table, 'tbody');
  for (const row of view.rows) {
    const tr = createBlock(body, 'tr');
    createBlock(tr, 'th', { className: 'ws-range__number', text: String(row.n), attrs: { scope: 'row' } });
    for (const cell of row.cells) createBlock(tr, 'td', { className: `ws-range__cell${cell.numeric ? ' ws-range__cell--number' : ''}${cell.bold ? ' ws-range__cell--bold' : ''}`, text: cell.text });
  }
}

/** The registration Worksheets hands to `api.canvas.registerBlock`. */
export function sheetRangeBlock(data: SheetRangeData): CanvasBlockRegistration {
  return {
    typeId: 'parallx.worksheet.range',
    label: 'Sheet Range',
    description: 'Part of a sheet, kept up to date with it',
    aliases: ['sheet', 'spreadsheet', 'range', 'table', 'cells'],
    icon: 'table',
    defaultConfig: { file: '', sheet: '', range: '' },
    settings: {
      title: 'Sheet range',
      fields: {
        file: { type: 'enum', label: 'Sheet file', options: async () => (await data.listSheets().catch(() => [])).map((f) => ({ value: f.path, label: f.path })) },
        sheet: { type: 'string', label: 'Sheet', placeholder: 'The first sheet' },
        range: { type: 'string', label: 'Range', placeholder: 'A1:E7, or empty for all of it' },
      },
    },
    readable: (config) => `[Sheet range: ${describeRange(config)}]`,
    render(body, ctx) {
      body.classList.add('ws-range');
      let config = ctx.config;
      let seq = 0;
      let disposed = false;
      let stamp = '';
      let shown: SheetRangeView | null = null;
      /** The sheet live in place of the table, while he works in it. */
      let live: { end(): Promise<void> } | null = null;
      const key = `range-${++drawnSeq}`;

      const open = (): void => {
        const file = str(config.file);
        if (file) data.open(file, shown ? shown.sheet : str(config.sheet), shown ? shown.first : '');
      };
      const choose = async (): Promise<void> => {
        const path = await data.choose();
        if (path && !disposed) ctx.setConfig({ file: path, sheet: '', range: '' });
      };

      /** The range becomes the cells selected in the sheet's own tab: chosen by looking, not typed. */
      const useSelection = async (): Promise<void> => {
        const file = str(config.file);
        const cells = file ? await data.selection(file).catch(() => null) : null;
        if (disposed) return;
        if (!cells) { data.say(`Open ${fileName(file)} with Open Sheet, select the cells to show, then choose Use Selected Cells again.`); return; }
        ctx.setConfig({ sheet: cells.sheet, range: cells.range }, { undoable: true });
      };

      const setBar = (): void => {
        const file = str(config.file);
        ctx.setActions(!file ? [] : live ? [{ label: 'Done', prominent: true, run: () => void endLive() }]
          : [{ label: 'Open Sheet', run: () => open() }, ...(ctx.editable ? [{ label: 'Edit Here', run: () => void goLive() }, { label: 'Use Selected Cells', run: () => void useSelection() }] : [])]);
      };
      /** Enter on the cells: the range becomes the sheet itself, where it stands. Done, or the page left, hands the page back and the table is drawn from what was saved. */
      const goLive = async (): Promise<void> => {
        const file = str(config.file);
        if (!file || live || disposed || !ctx.editable) { if (!ctx.editable) open(); return; }
        const first = shown ? shown.first : '';
        body.replaceChildren();
        const host = createBlock(body, 'div', { className: 'ws-range__live' });
        const made = await data.live(host, file, first).catch(() => null);
        if (disposed) { void made?.end(); return; }
        if (!made) { void refresh(); open(); return; }
        live = made;
        setBar();
      };
      const endLive = async (): Promise<void> => {
        const was = live;
        if (!was) return;
        live = null;
        await was.end().catch(() => undefined);
        if (!disposed) void refresh();
      };

      const paint = (view: SheetRangeView): void => {
        shown = view;
        body.replaceChildren();
        ctx.setTitle(describeRange(config, view));
        // Its own strip, always there: where the numbers come from, and the way to the sheet.
        const frame = createBlock(body, 'div', { className: 'ws-range__frame' });
        const head = createBlock(frame, 'div', { className: 'ws-range__head' });
        head.appendChild(createIconElement('table', 13));
        createBlock(head, 'span', { className: 'ws-range__name', text: describeRange(config, view) });
        createButton(head, { id: 'worksheet.range.open', label: 'Open Sheet', icon: 'external-link', kind: 'ghost', size: 'sm', title: 'Open the sheet at these cells', command: RANGE_OPEN_COMMAND, args: [key] });
        // The cells take the keys as one thing: Enter opens the sheet there, and a wide range scrolls with the arrows.
        const scroll = createBlock(frame, 'div', { className: 'ws-range__scroll', attrs: { tabindex: '0', role: 'group', 'aria-label': `${fileName(str(config.file))}, sheet ${view.sheet}, cells ${view.range.replace(':', ' to ')}. Enter makes them the sheet itself, to work in.` } });
        scroll.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === scroll) { e.preventDefault(); void goLive(); } });
        scroll.addEventListener('dblclick', () => void goLive());
        drawRange(scroll, view);
        const left = [view.moreRows ? `${view.moreRows} more ${view.moreRows === 1 ? 'row' : 'rows'}` : '', view.moreColumns ? `${view.moreColumns} more ${view.moreColumns === 1 ? 'column' : 'columns'}` : ''].filter(Boolean);
        if (left.length) createBlock(frame, 'div', { className: 'ws-range__more', text: `${left.join(' and ')} in the sheet.` });
      };

      const refresh = async (): Promise<void> => {
        const mine = ++seq;
        const file = str(config.file);
        setBar();
        if (live) return;
        if (!file) {
          shown = null;
          ctx.setTitle('Sheet Range');
          body.replaceChildren();
          const empty = createBlock(body, 'div', { className: 'ws-range__empty' });
          createBlock(empty, 'span', { text: 'Shows part of a sheet here, and keeps it up to date with the sheet.' });
          if (ctx.editable) createButton(empty, { id: 'worksheet.range.choose', label: 'Choose Sheet…', icon: 'table', kind: 'secondary', size: 'sm', command: RANGE_CHOOSE_COMMAND, args: [key] });
          return;
        }
        const at = await data.stamp(file).catch(() => '');
        const got = await data.read(file, str(config.sheet), str(config.range)).catch((err: unknown) => ({ error: `The sheet could not be read: ${err instanceof Error ? err.message : String(err)}` }) as SheetRangeResult);
        if (disposed || mine !== seq) return;
        stamp = at;
        if ('missing' in got) { shown = null; ctx.setTitle(describeRange(config)); ctx.showNote(`"${file}" is not in the workspace. It was moved, renamed or deleted; choose the sheet again in Edit….`); return; }
        if (got.error !== undefined) { shown = null; ctx.setTitle(describeRange(config)); ctx.showNote(got.error); return; }
        paint(got.view);
      };

      /** The file looked at: read again only when it changed (or came back). */
      const look = async (): Promise<void> => {
        const file = str(config.file);
        // With the window out of sight nothing is read; coming back to it looks at once.
        if (!file || live || disposed || !body.isConnected || document.hidden) return;
        const now = await data.stamp(file).catch(() => '');
        if (!disposed && now !== stamp) void refresh();
      };
      const timer = setInterval(() => void look(), RANGE_LOOK_MS);
      const onFocus = (): void => void look();
      window.addEventListener('focus', onFocus);

      drawn.set(key, { open, choose });
      void refresh();
      return {
        update(next) { config = next; if (!live) void refresh(); },
        dispose() { disposed = true; void live?.end(); live = null; drawn.delete(key); clearInterval(timer); window.removeEventListener('focus', onFocus); },
      };
    },
  };
}
