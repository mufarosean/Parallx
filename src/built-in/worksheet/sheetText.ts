// sheetText.ts — a sheet file as text a person, a search and a model can read.
//
// A `.sheet` file is a workbook as JSON: searched as it is, a match is one
// endless line of braces, and a model handed it sees styles and ids, not a
// spreadsheet. This writes the workbook out as Markdown: a heading per
// sheet, a line per row, each cell as its address, what it shows and, in
// brackets, what is behind it (the number under a format, the formula).
// Worksheets gives it to the core as the reader of its file type
// (`api.editors.registerFileTextReader`). Pure: no engine, no DOM.

import * as XLSX from 'xlsx';
import { parseSheetFile, sheetTitle } from './sheetFile.js';

export interface TextCell { v?: unknown; t?: unknown; f?: unknown; si?: unknown; s?: unknown; p?: { body?: { dataStream?: unknown } } | null }
export interface TextSheet { name?: unknown; hidden?: unknown; cellData?: Record<string, Record<string, TextCell | null> | null> }
export interface TextStyle { bl?: unknown; n?: { pattern?: unknown } | null }

/** The engine's cell type for TRUE and FALSE. */
const BOOLEAN_CELL = 3;

/** A column's letters: 0 is A, 26 is AA. */
export function columnLetters(index: number): string {
  let n = index;
  let out = '';
  do { out = String.fromCharCode(65 + (n % 26)) + out; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return out;
}

/** A number as a person writes it: no binary tail (0.1 + 0.2 reads 0.3). */
function plainNumber(v: number): string {
  return Number.isFinite(v) ? String(Number(v.toPrecision(12))) : String(v);
}

/** One line of text: a cell's line breaks and the row's own separator must not split a row. */
function oneLine(text: string): string {
  return text.replace(/\r?\n|\r/g, ' ').replace(/\|/g, '/').trim();
}

/** What a cell shows, what is behind it when that differs (the number under a format), its formula, and whether it is a number. */
export function cellParts(cell: TextCell, styles: Record<string, TextStyle | null | undefined>): { shown: string; behind: string; formula: string; numeric: boolean } {
  const formula = typeof cell.f === 'string' && cell.f.trim() ? (cell.f.startsWith('=') ? cell.f : `=${cell.f}`) : '';
  const rich = typeof cell.p?.body?.dataStream === 'string' ? cell.p.body.dataStream.replace(/[\r\n]+$/, '') : '';
  let shown = '';
  let behind = '';
  let numeric = false;
  const v = cell.v;
  if (rich) {
    shown = rich;
  } else if (cell.t === BOOLEAN_CELL || typeof v === 'boolean') {
    shown = v === true || v === 1 || v === '1' || String(v).toUpperCase() === 'TRUE' ? 'TRUE' : 'FALSE';
  } else if (typeof v === 'number') {
    numeric = true;
    const plain = plainNumber(v);
    const style = typeof cell.s === 'string' ? styles[cell.s] : (cell.s as TextStyle | null | undefined);
    const pattern = typeof style?.n?.pattern === 'string' ? style.n.pattern : '';
    shown = plain;
    if (pattern && pattern.toLowerCase() !== 'general') {
      try {
        const formatted = String(XLSX.SSF.format(pattern, v)).trim();
        if (formatted) {
          shown = formatted;
          // A date's serial number says nothing; a formatted amount's plain number is what gets typed into a search.
          if (formatted !== plain && !XLSX.SSF.is_date(pattern)) behind = plain;
        }
      } catch { /* a pattern the formatter does not know: the plain number */ }
    }
  } else if (v !== undefined && v !== null) {
    shown = String(v);
  }
  return { shown: oneLine(shown), behind, formula, numeric };
}

/** A cell as a line of text: what it shows and, in brackets, what is behind it. */
function cellText(cell: TextCell, styles: Record<string, TextStyle | null | undefined>): string {
  const { shown: text, behind, formula } = cellParts(cell, styles);
  const notes = [behind, formula].filter(Boolean).join('; ');
  if (!text && !notes) return '';
  return notes ? `${text} (${oneLine(notes)})`.trim() : text;
}

/**
 * A sheet file's text. Undefined when the content is not a sheet file, so
 * the caller reads it as whatever it is.
 */
export function sheetFileText(content: string, path: string): string | undefined {
  const parsed = parseSheetFile(content);
  if (parsed.error) return undefined;
  const name = (path.split(/[/\\]/).pop() ?? path) || 'Sheet';
  const workbook = parsed.workbook as unknown as { sheetOrder: string[]; sheets: Record<string, TextSheet>; styles?: Record<string, TextStyle | null> } | null;
  if (!workbook) return `# ${name}\n\nA spreadsheet (${sheetTitle(path)}) with nothing in it yet.\n`;

  const styles = workbook.styles ?? {};
  const parts: string[] = [];
  const sheetNames: string[] = [];
  for (const id of workbook.sheetOrder) {
    const sheet = workbook.sheets[id];
    const sheetName = oneLine(String(sheet.name ?? id)) || id;
    sheetNames.push(sheetName);
    const lines: string[] = [];
    let lastRow = -1;
    let lastCol = -1;
    const rows = Object.keys(sheet.cellData ?? {}).map(Number).filter(Number.isInteger).sort((a, b) => a - b);
    for (const r of rows) {
      const row = sheet.cellData?.[String(r)];
      if (!row) continue;
      const cells: string[] = [];
      for (const c of Object.keys(row).map(Number).filter(Number.isInteger).sort((a, b) => a - b)) {
        const cell = row[String(c)];
        if (!cell) continue;
        const text = cellText(cell, styles);
        if (!text) continue;
        cells.push(`${columnLetters(c)}${r + 1}: ${text}`);
        if (c > lastCol) lastCol = c;
      }
      if (cells.length) { lines.push(cells.join(' | ')); lastRow = r; }
    }
    const hidden = sheet.hidden === 1 || sheet.hidden === true ? ', hidden' : '';
    const extent = lines.length ? `to row ${lastRow + 1}, column ${columnLetters(lastCol)}` : 'empty';
    parts.push(`## Sheet "${sheetName}" (${extent}${hidden})\n\n${lines.length ? lines.join('\n') : 'Nothing in this sheet.'}`);
  }

  const count = sheetNames.length;
  const intro = `A spreadsheet with ${count} sheet${count === 1 ? '' : 's'}: ${sheetNames.join(', ')}. `
    + 'Each line below is one row. A cell is written as its address, then what it shows; in brackets, the number under its format and its formula.';
  return `# ${name}\n\n${intro}\n\n${parts.join('\n\n')}\n`;
}
