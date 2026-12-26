// sheetDrawing.test.ts — a sheet's cells named and written by what they are called (src/built-in/worksheet/sheetDrawing.ts).
import { describe, expect, it } from 'vitest';
import { cellAt, columnName, writeCells, type IDrawnSheet } from '../../src/built-in/worksheet/sheetDrawing';

describe('cells by name', () => {
  it.each([['A1', [0, 0]], ['b3', [2, 1]], ['$AA$10', [9, 26]], ['A0', null], ['Total', null]] as const)('%s', (n, at) => { expect(cellAt(n)).toEqual(at); });
  it('names columns both ways', () => { for (const i of [0, 25, 26, 701, 702]) expect(cellAt(`${columnName(i)}1`)).toEqual([0, i]); });
});
describe('writeCells', () => {
  const sheet = () => { const did: unknown[] = []; return { did, s: { getRange: (r: number, c: number) => ({ setValue: (v: string) => did.push([r, c, v]), setFormula: (v: string) => did.push([r, c, 'formula', v]) }) } as unknown as IDrawnSheet }; };
  it('writes each cell, and a formula as one', () => { const { s, did } = sheet(); expect(writeCells(s, 'A1: Rent\nB1: 1200; B2: =SUM(B1)')).toBe(true); expect(did).toEqual([[0, 0, 'Rent'], [0, 1, '1200'], [1, 1, 'formula', '=SUM(B1)']]); });
  it('writes nothing when one line does not say which cell', () => { const { s, did } = sheet(); expect(writeCells(s, 'A1: Rent\nand 1200')).toMatch(/does not say which cell/); expect(did).toEqual([]); });
});
