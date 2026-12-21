// Edit As Sheet's reader (xlsxToSheet.ts): an Excel workbook becomes one
// sheet file's workbook, every sheet in its order, formulas kept as formulas.
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { xlsxToWorkbook } from '../../src/built-in/worksheet/xlsxToSheet.js';
import { parseSheetFile, serializeSheetFile } from '../../src/built-in/worksheet/sheetFile.js';

function book(hide: number[] = []): Uint8Array {
  const wb = XLSX.utils.book_new();
  const costs = XLSX.utils.aoa_to_sheet([['Item', 'Cost'], ['Rent', 2000], ['Food', 462.4]]);
  costs['B4'] = { t: 'n', f: 'SUM(B2:B3)', v: 2462.4 };
  costs['!ref'] = 'A1:B4';
  XLSX.utils.book_append_sheet(wb, costs, 'Costs');
  const summary = XLSX.utils.aoa_to_sheet([['Total']]);
  summary['B1'] = { t: 'n', f: 'Costs!B4', v: 2462.4 };
  summary['!ref'] = 'A1:B1';
  XLSX.utils.book_append_sheet(wb, summary, 'Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['rates', 0.05]]), 'Lookup');
  wb.Workbook = { Sheets: wb.SheetNames.map((_n, i) => ({ Hidden: (hide.includes(i) ? 1 : 0) as 0 | 1 })) };
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}
type Cells = Record<number, Record<number, { v?: unknown; f?: string }>>;
const cells = (wb: { sheets: Record<string, unknown> }, id: string): Cells => (wb.sheets[id] as { cellData: Cells }).cellData;

describe('an Excel workbook read into a sheet file', () => {
  it('brings every sheet in its order, with names, values and formulas', async () => {
    const { workbook, stats } = await xlsxToWorkbook(book(), 'Budget');
    expect(workbook.sheetOrder).toEqual(['s0', 's1', 's2']);
    expect(workbook.sheetOrder.map((id) => (workbook.sheets[id] as { name: string }).name)).toEqual(['Costs', 'Summary', 'Lookup']);
    expect(workbook.name).toBe('Budget');
    expect(cells(workbook, 's0')[1][0].v).toBe('Rent');
    expect(cells(workbook, 's0')[2][1].v).toBe(462.4);
    expect(cells(workbook, 's0')[3][1].f).toBe('=SUM(B2:B3)');
    expect(cells(workbook, 's1')[0][1].f).toBe('=Costs!B4');
    expect(stats).toMatchObject({ sheets: 3, hiddenSheets: 0, formulas: 2 });
  });

  it('gives each sheet room to work in', async () => {
    const { workbook } = await xlsxToWorkbook(book(), 'Budget');
    const s = workbook.sheets.s0 as { rowCount: number; columnCount: number };
    expect(s.rowCount).toBeGreaterThanOrEqual(1000);
    expect(s.columnCount).toBeGreaterThanOrEqual(52);
  });

  it('keeps a sheet hidden in Excel, hidden, so what reads it still computes', async () => {
    const { workbook, stats } = await xlsxToWorkbook(book([2]), 'Budget');
    expect((workbook.sheets.s2 as { hidden?: number }).hidden).toBe(1);
    expect((workbook.sheets.s0 as { hidden?: number }).hidden).toBeUndefined();
    expect(stats.hiddenSheets).toBe(1);
  });

  it('is a workbook a sheet file can hold and read back', async () => {
    const { workbook } = await xlsxToWorkbook(book(), 'Budget');
    const back = parseSheetFile(serializeSheetFile(workbook));
    expect(back.error).toBeUndefined();
    expect(back.workbook?.sheetOrder).toEqual(['s0', 's1', 's2']);
  });

  it('refuses what is not a workbook, and a workbook with nothing to show', async () => {
    await expect(xlsxToWorkbook(new TextEncoder().encode('not a zip'), 'x')).rejects.toThrow();
    await expect(xlsxToWorkbook(book([0, 1, 2]), 'x')).rejects.toThrow('no sheet to show');
  });
});
