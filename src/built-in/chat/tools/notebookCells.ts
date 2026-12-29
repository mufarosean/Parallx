// notebookCells.ts — a notebook's cells as a model reads, writes and names them.
//
// A model counts cells from an older read, sends cells in the file format's
// own shape, or as JSON text. Everything here either takes what it sent as
// what it can only mean, or refuses it: a cell is never made empty, retyped
// or picked by a number that has moved.

import { createEmptyCell, type CellType, type NotebookCell, type NotebookDocument } from '../../../editor/panes/notebook/notebookModel.js';
import { BadArgument, listArg, oneOfArg } from './toolArgs.js';
import { bigLoss, bulletList } from './contentLoss.js';

export const CELL_TYPES: readonly CellType[] = ['code', 'markdown', 'raw'];

/** A cell's text. The file format's list of lines is joined as the file format joins it. */
export function sourceArg(args: Record<string, unknown>, key = 'source'): string | undefined {
  const v = args[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'string') return v;
  if (Array.isArray(v) && v.every((l) => typeof l === 'string')) return v.join('');
  throw new BadArgument(`\`${key}\` must be the cell's text. Nothing was done.`);
}

/** The cells of a new notebook, each one readable or the whole call refused. */
export function cellsArg(args: Record<string, unknown>): NotebookCell[] {
  return (listArg(args, 'cells') ?? []).map((raw, i) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new BadArgument(`cells[${i}] must be an object like {"type": "code", "source": "…"}. Nothing was done.`);
    // `cell_type` is the file format's name for `type`; its other fields hold nothing a new notebook needs.
    const spec = { ...raw } as Record<string, unknown>;
    if (spec['type'] === undefined && spec['cell_type'] !== undefined) spec['type'] = spec['cell_type'];
    const source = sourceArg(spec);
    if (source === undefined) throw new BadArgument(`cells[${i}] has no \`source\` (its text). Nothing was done.`);
    const cell = createEmptyCell(oneOfArg(spec, 'type', CELL_TYPES) ?? 'code');
    cell.source = source;
    return cell;
  });
}

/** What the cells say, for telling whether the notebook changed since a read. Outputs and ids do not count. */
export const cellsMark = (doc: NotebookDocument): string => JSON.stringify(doc.cells.map((c) => [c.cellType, c.source]));

const oneLine = (text: string): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat || '(empty)';
};
export const nameCell = (cell: NotebookCell, i: number): string => `cell ${i} (${cell.cellType}): ${oneLine(cell.source)}`;

/** The cells around an index as they stand now, so the next index is counted from these. */
export function cellsAround(cells: readonly NotebookCell[], index: number, reach = 2): string {
  const from = Math.max(0, index - reach), to = Math.min(cells.length, index + reach + 1);
  return [...(from > 0 ? [`- (${from} before)`] : []), ...cells.slice(from, to).map((c, i) => `- ${nameCell(c, from + i)}`), ...(to < cells.length ? [`- (${cells.length - to} after)`] : [])].join('\n');
}

/**
 * The model says what the cell it means begins with. Numbers move with every
 * insert and delete, so a number alone can name a cell nobody meant.
 */
export function checkMeantCell(cells: readonly NotebookCell[], index: number, begins: string | undefined, operation: string): string | null {
  const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();
  const holds = flat(cells[index].source);
  const said = flat((begins ?? '').replace(/(?:\.{3}|…)\s*$/, ''));
  if (said ? holds.startsWith(said) : holds === '') return null;
  return `Nothing was changed. ${said ? `Cell ${index} does not begin with "${oneLine(said)}".` : `Say which cell you mean: send \`cell_begins\`, the first words of the cell to ${operation}.`}`
    + ` The cells around it now:\n${cellsAround(cells, index)}`;
}

/** Why a notebook may not be written over by these cells: many would go, and nobody said so. */
export function overwriteLoss(before: readonly NotebookCell[], after: readonly NotebookCell[]): string | null {
  const said = (cells: readonly NotebookCell[]): string[] => cells.map((c) => c.source.trim()).filter(Boolean);
  const gone = bigLoss(said(before), said(after));
  return gone ? `Nothing was changed. The notebook has ${before.length} cells and yours has ${after.length}. These would be lost:\n${bulletList(gone.map(oneLine))}\n`
    + 'To change some cells use notebook_edit_cell. If the user wants all of these gone, send it again with allow_shrink: true.' : null;
}
