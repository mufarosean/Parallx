// formulaReferencedRanges.test.ts — the cells of its own sheet a formula reads
// (Trace Precedents and Trace Dependents on the sheet's ribbon stand on it).
import { describe, it, expect } from 'vitest';
import { referencedRanges } from '../../src/built-in/worksheet/formulaRefs';

const block = (startRow: number, startColumn: number, endRow = startRow, endColumn = startColumn) => ({ startRow, endRow, startColumn, endColumn });

describe('referencedRanges', () => {
  it('reads single cells and ranges, with or without dollar signs', () => {
    expect(referencedRanges('=G2+F2*28')).toEqual([block(1, 6), block(1, 5)]);
    expect(referencedRanges('=SUM($B$2:C6)')).toEqual([block(1, 1, 5, 2)]);
    expect(referencedRanges('=A1,B1')).toEqual([block(0, 0), block(0, 1)]);
    expect(referencedRanges('=IF(AA10>0,B$3,$C4)')).toEqual([block(9, 26), block(2, 1), block(3, 2)]);
  });

  it('a range written backwards is the same block', () => {
    expect(referencedRanges('=SUM(C6:B2)')).toEqual([block(1, 1, 5, 2)]);
  });

  it('does not read text in quotes, another sheet\'s cells, or a function named like a cell', () => {
    expect(referencedRanges('="A1 and B2"')).toEqual([]);
    expect(referencedRanges('=Sheet2!A1+B2')).toEqual([block(1, 1)]);
    expect(referencedRanges("='My Sheet'!C3")).toEqual([]);
    expect(referencedRanges('=LOG10(A1)')).toEqual([block(0, 0)]);
    expect(referencedRanges('=ATAN2(1,2)')).toEqual([]);
  });

  it('a formula that reads no cell gives nothing', () => {
    expect(referencedRanges('=1+2')).toEqual([]);
    expect(referencedRanges('')).toEqual([]);
  });
});
