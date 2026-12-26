// sheetDrawing.ts — a sheet's grid in words (src/ui/drawing.ts): the engine
// paints its cells on a canvas, so what is in them is said here, and cells are
// written through the engine's own command, which Undo takes back.

import type { IDisposable } from '../../platform/lifecycle.js';
import { describeDrawing } from '../../ui/drawing.js';

/** The parts of the engine's sheet this reads and writes. */
export interface IDrawnSheet {
  getSheetName(): string;
  getDataRange(): { getHeight(): number; getWidth(): number };
  getRange(row: number, column: number, rows?: number, columns?: number): { getDisplayValues(): string[][]; setValue(v: string): unknown; setFormula(f: string): unknown; activate?(): unknown };
}

const ROWS = 40, COLUMNS = 14;
export const columnName = (i: number): string => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
/** "B3" → [2, 1], or null. */
export function cellAt(name: string): [number, number] | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(name.trim()); if (!m || +m[2] < 1) return null;
  return [+m[2] - 1, [...m[1].toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1];
}

/** "B3: 1200", one to a line. A formula begins with =. */
export function writeCells(sheet: IDrawnSheet, text: string): true | string {
  const jobs: [number, number, string][] = [];
  for (const line of text.split(/\n|;\s*(?=\$?[A-Z]{1,3}\$?\d+\s*[:=])/i).map((l) => l.trim()).filter(Boolean)) {
    const m = /^(\$?[A-Z]{1,3}\$?\d+)\s*[:=]\s*(.*)$/i.exec(line), at = m && cellAt(m[1]);
    if (!m || !at) return `"${line.slice(0, 40)}" does not say which cell. Write it as B3: 1200, one cell to a line`;
    jobs.push([...at, m[2]]);
  }
  if (!jobs.length) return 'say the cell and what to put in it, as B3: 1200';
  for (const [r, c, v] of jobs) { const cell = sheet.getRange(r, c); if (v.startsWith('=')) cell.setFormula(v); else cell.setValue(v); }
  return true;
}

export function describeSheet(container: Element, sheetNow: () => IDrawnSheet | null | undefined): IDisposable {
  return describeDrawing(container, () => {
    const sheet = sheetNow(); if (!sheet) return { words: [], things: [] };
    const all = sheet.getDataRange(), rows = Math.min(all.getHeight(), ROWS), columns = Math.min(all.getWidth(), COLUMNS);
    const words: string[] = [];
    sheet.getRange(0, 0, Math.max(rows, 1), Math.max(columns, 1)).getDisplayValues().forEach((row, r) => {
      const cells = row.map((v, c) => (v === '' || v == null ? '' : `${columnName(c)}${r + 1} "${String(v).slice(0, 60)}"`)).filter(Boolean);
      if (cells.length) words.push(cells.join(', '));
    });
    if (!words.length) words.push('every cell is empty');
    if (all.getHeight() > rows || all.getWidth() > columns) words.push(`the sheet goes on, to ${columnName(all.getWidth() - 1)}${all.getHeight()}`);
    return { words, things: [{ name: `the cells of ${sheet.getSheetName()}, written as B3: 1200`, kind: 'cells', does: ['type'], run: (action, text) => (action === 'type' || action === 'set' ? writeCells(sheet, text) : 'type into it, as B3: 1200') }] };
  });
}
