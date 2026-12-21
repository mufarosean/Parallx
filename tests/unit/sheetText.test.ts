// sheetText.test.ts — a sheet file read as text: what a search finds in it
// and what a model is handed.

import { describe, expect, it } from 'vitest';
import { serializeSheetFile } from '../../src/built-in/worksheet/sheetFile';
import { columnLetters, sheetFileText } from '../../src/built-in/worksheet/sheetText';

const workbook = {
  id: 'wb1', name: 'Budget', sheetOrder: ['s1', 's2', 's3'],
  styles: { money: { n: { pattern: '$#,##0.00' } }, day: { n: { pattern: 'yyyy-mm-dd' } }, pct: { n: { pattern: '0%' } } },
  sheets: {
    s1: { id: 's1', name: 'Costs', cellData: {
      0: { 0: { v: 'Item' }, 1: { v: 'Monthly' }, 2: { v: 'Yearly' } },
      1: { 0: { v: 'Rent' }, 1: { v: 1850.5, s: 'money' }, 2: { v: 22206, f: '=B2*12' } },
      3: { 0: { v: 'Paid' }, 1: { v: 1, t: 3 }, 2: { v: 46012, s: 'day' }, 27: { v: 0.1 + 0.2 } },
      4: { 0: { v: 'Share' }, 1: { v: 0.25, s: { n: { pattern: '0%' } } }, 2: { v: 'two\nlines | here' } },
      5: { 0: { p: { body: { dataStream: 'Rich words\r\n' } } }, 1: {}, 2: null },
    } },
    s2: { id: 's2', name: 'Lookup', hidden: 1, cellData: { 0: { 0: { v: 'Code' } } } },
    s3: { id: 's3', name: 'Blank', cellData: {} },
  },
} as never;

describe('a sheet file as text', () => {
  const text = sheetFileText(serializeSheetFile(workbook), 'money/Budget.sheet')!;

  it('names the file and its sheets, a heading per sheet', () => {
    expect(text.startsWith('# Budget.sheet\n')).toBe(true);
    expect(text).toContain('A spreadsheet with 3 sheets: Costs, Lookup, Blank.');
    expect(text).toContain('## Sheet "Costs" (to row 6, column AB)');
    expect(text).toContain('## Sheet "Lookup" (to row 1, column A, hidden)');
    expect(text).toContain('## Sheet "Blank" (empty)\n\nNothing in this sheet.');
  });

  it('writes a row as a line, a cell as its address and what it shows', () => {
    expect(text).toContain('A1: Item | B1: Monthly | C1: Yearly');
  });

  it('shows a formatted number as it shows, with the plain number and the formula behind it', () => {
    expect(text).toContain('A2: Rent | B2: $1,850.50 (1850.5) | C2: 22206 (=B2*12)');
    expect(text).toContain('B5: 25% (0.25)');
  });

  it('reads TRUE, a date as a date, and a fraction without its binary tail', () => {
    expect(text).toContain('A4: Paid | B4: TRUE | C4: 2025-12-21 | AB4: 0.3');
  });

  it('keeps a row on one line and reads rich text', () => {
    expect(text).toContain('C5: two lines / here');
    expect(text).toContain('\nA6: Rich words\n');
  });

  it('gives nothing for what is not a sheet file, and words for an empty one', () => {
    expect(sheetFileText('{"hello":1}', 'x.sheet')).toBeUndefined();
    expect(sheetFileText('not json', 'x.sheet')).toBeUndefined();
    expect(sheetFileText('', 'New.sheet')).toContain('nothing in it yet');
  });

  it('letters columns as a spreadsheet does', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnLetters)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });
});
