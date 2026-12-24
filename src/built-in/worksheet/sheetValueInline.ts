// sheetValueInline.ts — Worksheets' Sheet Value: one cell of a sheet inside a line of a page
//
// A number from a sheet, in a sentence: what the cell shows (a formula's
// result, a number in its format), with the cell it comes from beside it,
// read from the file's saved values and read again when the file changes.
// The page keeps where the cell is (file, sheet, cell), never its value.
// Put in from the / menu, it asks for the sheet file and the cell; the cell
// selected in that sheet's tab is offered. A double-click opens the sheet at
// the cell.
//
// Worksheets brings it to the canvas while it runs (api.canvas.registerInline);
// turned off, a page's values say Worksheets is needed. Reading a cell is
// sheetRange.ts; the files are reached as the Sheet Range block reaches them.

import type { CanvasInlineRegistration } from '../../api/bridges/canvasInlinesBridge.js';
import { createBlock } from '../../ui/kit.js';
import type { SheetRangeData } from './sheetRangeBlock.js';
import { RANGE_LOOK_MS } from './sheetRangeBlock.js';

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const fileName = (path: string): string => path.split('/').pop() || path;

/** "Budget!E7" or "E7" as a sheet (''; the first) and one cell; null when it names no cell. */
export function parseCellText(text: string): { sheet: string; cell: string } | null {
  const m = /^\s*(?:'?([^'!]+?)'?\s*!)?\s*\$?([A-Za-z]{1,3})\$?(\d{1,7})\s*$/.exec(String(text ?? ''));
  return m && Number(m[3]) > 0 ? { sheet: (m[1] ?? '').trim(), cell: `${m[2].toUpperCase()}${m[3]}` } : null;
}

/** Where a value comes from, as written beside it: "Budget!E7", or "E7" for the first sheet. */
export function cellReference(config: { sheet?: unknown; cell?: unknown }): string {
  return [str(config.sheet), str(config.cell)].filter(Boolean).join('!');
}

// ── One look at each file, however many values of it a page shows ──────────

interface FileWatch { stamp: string; readonly listeners: Set<() => void>; timer: ReturnType<typeof setInterval> }
const watches = new Map<string, FileWatch>();

/** Call `changed` when the file looks different from outside; returns the way to stop. The file is looked at only while something of it is shown. */
export function watchSheetFile(data: Pick<SheetRangeData, 'stamp'>, path: string, changed: () => void): { dispose(): void } {
  let w = watches.get(path);
  if (!w) {
    const made: FileWatch = { stamp: '', listeners: new Set(), timer: setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void data.stamp(path).catch(() => '').then((now) => {
        if (now === made.stamp) return;
        const first = made.stamp === '';
        made.stamp = now;
        if (!first) for (const l of [...made.listeners]) l();
      });
    }, RANGE_LOOK_MS) };
    void data.stamp(path).catch(() => '').then((now) => { if (made.stamp === '') made.stamp = now; });
    watches.set(path, made);
    w = made;
  }
  const watch = w;
  watch.listeners.add(changed);
  return { dispose: () => { watch.listeners.delete(changed); if (!watch.listeners.size) { clearInterval(watch.timer); watches.delete(path); } } };
}

/** The values read this session, by where they come from: what a reader of the page (search, the AI) is told. */
const lastShown = new Map<string, string>();
const keyOf = (config: { file?: unknown; sheet?: unknown; cell?: unknown }): string => `${str(config.file)}\u0000${str(config.sheet)}\u0000${str(config.cell)}`;

/** What the / menu asks for a new value: the sheet file, then the cell. */
export interface SheetValueAsk {
  /** Ask for a line of text (the cell); undefined when he gave none. */
  askCell(fileLabel: string, offered: string): Promise<string | undefined>;
}

/** The registration Worksheets hands to `api.canvas.registerInline`. */
export function sheetValueInline(data: SheetRangeData & SheetValueAsk): CanvasInlineRegistration {
  return {
    typeId: 'parallx.worksheet.value',
    label: 'Sheet Value',
    description: 'One cell of a sheet, inside the line, kept up to date',
    aliases: ['cell', 'sheet', 'number', 'value', '='],
    icon: 'table',
    async pick() {
      const file = await data.choose();
      if (!file) return undefined;
      // The cell selected in that sheet's tab is offered: chosen by looking, then confirmed.
      const selected = await data.selection(file).catch(() => null);
      const offered = selected ? `${selected.sheet}!${selected.range.split(':')[0]}` : '';
      for (;;) {
        const typed = await data.askCell(fileName(file), offered);
        if (typed === undefined) return undefined;
        const at = parseCellText(typed);
        if (at) return { file, sheet: at.sheet, cell: at.cell };
        data.say(`"${typed}" is not a cell. Write it as E7, or with its sheet as Budget!E7.`);
      }
    },
    readable(config) {
      const where = `${cellReference(config)}, ${fileName(str(config.file))}`;
      const value = lastShown.get(keyOf(config));
      return value ? `${value} (${where})` : `(${where})`;
    },
    render(element, ctx) {
      let config = ctx.config;
      let seq = 0;
      let disposed = false;
      let watch: { dispose(): void } | null = null;
      let watched = '';
      element.classList.add('ws-value');
      const value = createBlock(element, 'span', { className: 'ws-value__value' });
      const from = createBlock(element, 'span', { className: 'ws-value__from' });
      const open = (): void => { if (str(config.file)) data.open(str(config.file), str(config.sheet), str(config.cell)); };
      element.addEventListener('dblclick', open);

      const show = (text: string, title: string, problem: boolean): void => {
        value.textContent = text;
        from.textContent = cellReference(config);
        element.classList.toggle('ws-value--problem', problem);
        element.title = title;
        element.setAttribute('aria-label', problem ? title : `${text}, from ${cellReference(config)} in ${fileName(str(config.file))}`);
      };
      const refresh = async (): Promise<void> => {
        const mine = ++seq;
        const file = str(config.file);
        if (file !== watched) { watch?.dispose(); watched = file; watch = file ? watchSheetFile(data, file, () => void refresh()) : null; }
        const got = await data.read(file, str(config.sheet), str(config.cell)).catch((err: unknown) => ({ error: err instanceof Error ? err.message : String(err) }));
        if (disposed || mine !== seq) return;
        if ('missing' in got) { lastShown.delete(keyOf(config)); show('?', `"${file}" is not in the workspace: it was moved, renamed or deleted.`, true); return; }
        if (got.error !== undefined || !got.view) { lastShown.delete(keyOf(config)); show('?', String(got.error ?? 'The cell could not be read.'), true); return; }
        const cell = got.view.rows[0]?.cells[0];
        const text = cell && cell.text ? cell.text : '';
        if (text) lastShown.set(keyOf(config), text); else lastShown.delete(keyOf(config));
        show(text || '(empty)', `${got.view.sheet}!${got.view.first} in ${fileName(file)}. Double-click to open the sheet there.`, !text);
        from.textContent = str(config.sheet) ? cellReference(config) : `${got.view.sheet}!${got.view.first}`;
      };
      void refresh();
      return {
        update(next) { config = next; void refresh(); },
        dispose() { disposed = true; watch?.dispose(); element.removeEventListener('dblclick', open); },
      };
    },
  };
}
