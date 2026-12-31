// workbookFile.ts — Worksheets: an Excel practice workbook read from disk into its problems.
//
// One reader for every way in: the import screen and the core's sheet surface
// (sheetSurface.ts). An .xlsx or .xlsm goes through the app's own reader,
// which keeps the formatting (ooxml.ts, problemImport.ts); an .xls, or a
// workbook with no sheet named as a problem, through the document extractor's
// grid (excelImport.ts). The file is only read.
import { openXlsx } from './ooxml.js';
import { SOURCE_LABELS, detectProblems, paperLabel, readWorkbookTimeline, type ProblemImport, type WorkbookSnapshot } from './problemImport.js';
import { detectExcelItems, type ExcelItem, type GridSheet } from './excelImport.js';
import { recipeOfSheet } from './recipes.js';
import type { ISheetFile, ISheetOfFile } from '../../services/sheetSurfaces.js';

export interface WorkbookRead {
  readonly label: string;
  /** Problems with their whole sheet; empty when the file names none. */
  readonly problems: readonly ProblemImport[];
  readonly timeline: readonly WorkbookSnapshot[];
  /** Read the older way, when there are no `problems`. */
  readonly items: readonly ExcelItem[];
  /** The other sheets, offered whole. */
  readonly leftovers: readonly GridSheet[];
  readonly sheetCount: number;
}

interface Bridge {
  document?: { extractWorkbookGrid?(p: string): Promise<{ error?: { message: string }; sheets?: GridSheet[] }> };
  fs?: { readFile?(p: string): Promise<{ error?: { message: string }; content?: string; encoding?: string }> };
}

const NOTHING = { problems: [], timeline: [], items: [], leftovers: [], sheetCount: 0 } as const;
const isOoxml = (path: string): boolean => /\.(xlsx|xlsm)$/i.test(path);

/** Read a workbook file; throws in words when it cannot be read. */
export async function readWorkbookFile(filePath: string, onProgress?: (done: number, total: number) => void): Promise<WorkbookRead> {
  const electron = (window as { parallxElectron?: Bridge }).parallxElectron;
  // An .xlsx/.xlsm goes through the app's own reader (fs.readFile); only
  // the legacy .xls path needs the document extractor.
  if (!electron || (isOoxml(filePath) ? !electron.fs?.readFile : !electron.document?.extractWorkbookGrid)) throw new Error('Excel import needs the desktop app.');
  const label = filePath.split(/[\\/]/).pop() || 'Workbook';
  if (electron.fs?.readFile && isOoxml(filePath)) {
    try {
      const read = await electron.fs.readFile(filePath);
      if (read?.error) throw new Error(read.error.message);
      if (read?.encoding === 'base64' && read.content) {
        const book = await openXlsx(Uint8Array.from(atob(read.content), (c) => c.charCodeAt(0)));
        const { problems } = await detectProblems(book, onProgress);
        if (problems.length > 0) return { ...NOTHING, label, problems, timeline: await readWorkbookTimeline(book).catch(() => []), sheetCount: book.sheetNames.length };
      }
    } catch (e) {
      console.warn('[Worksheet] problem-bank import fell back to sheet detection:', e);
    }
  }
  if (!electron.document?.extractWorkbookGrid) throw new Error('Could not read the workbook: the document extractor is not available');
  const grid = await electron.document.extractWorkbookGrid(filePath);
  if (grid?.error) throw new Error(`Could not read the workbook: ${grid.error.message}`);
  const sheets = grid?.sheets ?? [];
  const { items, leftovers } = detectExcelItems(sheets, label.replace(/\.(xlsx|xlsm|xls)$/i, ''));
  return { ...NOTHING, label, items, leftovers: sheets.filter((s) => leftovers.includes(s.name)), sheetCount: sheets.length };
}

export const tagList = (tags: string): string[] => tags.split(',').map((t) => t.trim()).filter(Boolean);

function sheetOfProblem(p: ProblemImport): ISheetOfFile {
  const recipe = recipeOfSheet(p.sheetJson, p.paper);
  return {
    name: p.sheetName, title: p.title, question: p.questionMd, group: p.paper, groupLabel: paperLabel(p.paper),
    source: p.source, sourceLabel: SOURCE_LABELS[p.source] ?? p.source, kind: p.kind, quadrant: p.quadrant, rating: p.rating,
    recipe: recipe?.name ?? '', recipeGroup: recipe?.paper ?? '', points: p.points ?? null, tags: tagList(p.tags),
    workbook: p.sheetJson, solution: { column: p.solutionCol, row: p.solutionRow }, solutionWorkbook: '',
  };
}

function sheetOfItem(i: ExcelItem): ISheetOfFile {
  const group = i.tags === 'imported' ? '' : i.tags;
  return {
    name: i.sheetNames[0] ?? i.title, title: i.title, question: i.questionMd, group, groupLabel: paperLabel(group),
    source: 'other', sourceLabel: SOURCE_LABELS.other, kind: 'quant', quadrant: 0, rating: '', recipe: '', recipeGroup: '',
    points: i.points || null, tags: tagList(i.tags), workbook: i.givensJson, solution: { column: -1, row: -1 }, solutionWorkbook: i.solutionJson,
  };
}

/** The same, as the core's sheet surface hands it to any tool. */
export async function readSheetsOfFile(filePath: string, onProgress?: (done: number, total: number) => void): Promise<ISheetFile> {
  const read = await readWorkbookFile(filePath, onProgress);
  return {
    sheets: read.problems.length ? read.problems.map(sheetOfProblem) : read.items.map(sheetOfItem),
    history: read.timeline.map((t) => ({ day: t.day, attempted: t.attempted, score: t.score })),
  };
}
