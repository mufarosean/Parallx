// sheetRange.test.ts — a range of a sheet file as the Sheet Range block draws it
// (src/built-in/worksheet/sheetRange.ts, pure) and the block itself in jsdom
// (sheetRangeBlock.ts) over a stand-in for the workspace's files.
// @vitest-environment jsdom

import { describe, it, expect, vi, afterEach } from 'vitest';
import { serializeSheetFile } from '../../src/built-in/worksheet/sheetFile';
import { parseRangeText, rangeText, readSheetRange, sheetNamesOf, RANGE_MAX_ROWS } from '../../src/built-in/worksheet/sheetRange';
import { sheetRangeBlock, describeRange, chooseForDrawnRange, openDrawnRange, RANGE_LOOK_MS, type SheetRangeData } from '../../src/built-in/worksheet/sheetRangeBlock';

type Cells = Record<string, Record<string, Record<string, unknown>>>;
const file = (sheets: { name: string; cells: Cells }[], styles: Record<string, unknown> = {}): string => serializeSheetFile({
  id: 'wb', appVersion: '0.1', sheetOrder: sheets.map((_, i) => `s${i}`), styles,
  sheets: Object.fromEntries(sheets.map((s, i) => [`s${i}`, { id: `s${i}`, name: s.name, cellData: s.cells }])),
} as never);

// A1:C3: a header row, a row of numbers (one a formula's result under a format), a bold total.
const BUDGET: Cells = {
  0: { 0: { v: 'Category' }, 1: { v: 'Jan' }, 2: { v: 'Feb' } },
  1: { 0: { v: 'Rent' }, 1: { v: 1450, t: 2 }, 2: { v: 1450.5, t: 2, s: 'money' } },
  2: { 0: { v: 'Total', s: 'bold' }, 1: { v: 2909.71, t: 2, f: '=SUM(B2:B2)', s: 'bold' }, 2: { v: true, t: 3 } },
};
const STYLES = { money: { n: { pattern: '#,##0.00' } }, bold: { bl: 1 } };
const text = file([{ name: 'Budget', cells: BUDGET }, { name: 'Notes', cells: {} }], STYLES);

describe('a range written as text', () => {
  it('reads A1:E7, one cell, either order, dollar signs and lower case', () => {
    expect(parseRangeText('A1:E7')).toEqual({ r0: 0, c0: 0, r1: 6, c1: 4 });
    expect(parseRangeText(' b2 ')).toEqual({ r0: 1, c0: 1, r1: 1, c1: 1 });
    expect(parseRangeText('E7:A1')).toEqual({ r0: 0, c0: 0, r1: 6, c1: 4 });
    expect(parseRangeText('$AA$10:$AB$12')).toEqual({ r0: 9, c0: 26, r1: 11, c1: 27 });
    expect(rangeText({ r0: 0, c0: 0, r1: 6, c1: 4 })).toBe('A1:E7');
    expect(rangeText({ r0: 1, c0: 1, r1: 1, c1: 1 })).toBe('B2');
  });

  it('is nothing for what is not a range', () => {
    for (const t of ['', 'A', '12', 'A0', 'A1:', 'Budget!A1', 'A1:B2:C3']) expect(parseRangeText(t)).toBeNull();
  });
});

describe('a range of a sheet file', () => {
  it('gives what each cell shows: a formula\'s result, a number in its format, TRUE, and which are numbers or bold', () => {
    const got = readSheetRange(text, 'Budget', 'A1:C3');
    expect(got.error).toBeUndefined();
    const v = got.view!;
    expect([v.sheet, v.range, v.first, v.columns]).toEqual(['Budget', 'A1:C3', 'A1', ['A', 'B', 'C']]);
    expect(v.rows.map((r) => [r.n, ...r.cells.map((c) => c.text)])).toEqual([[1, 'Category', 'Jan', 'Feb'], [2, 'Rent', '1450', '1,450.50'], [3, 'Total', '2909.71', 'TRUE']]);
    expect(v.rows[1].cells.map((c) => c.numeric)).toEqual([false, true, true]);
    expect(v.rows[2].cells.map((c) => c.bold)).toEqual([true, true, false]);
  });

  it('with no sheet named takes the first, and with no range everything the sheet holds', () => {
    const v = readSheetRange(text, '', '').view!;
    expect([v.sheet, v.range]).toEqual(['Budget', 'A1:C3']);
    expect(readSheetRange(text, ' budget ', 'B2').view!.rows).toEqual([{ n: 2, cells: [{ text: '1450', numeric: true, bold: false }] }]);
    expect(sheetNamesOf(text)).toEqual(['Budget', 'Notes']);
  });

  it('a cell of the range with nothing in it is drawn empty', () => {
    const v = readSheetRange(text, 'Budget', 'C3:D4').view!;
    expect(v.rows.map((r) => r.cells.map((c) => c.text))).toEqual([['TRUE', ''], ['', '']]);
  });

  it('says in words what cannot be shown', () => {
    expect(readSheetRange('{"nope":1}', '', '').error).toMatch(/cannot be read as a sheet/);
    expect(readSheetRange('', '', '').error).toBe('The sheet has nothing in it yet.');
    expect(readSheetRange(text, 'Plan', '').error).toBe('The file has no sheet named "Plan". Its sheets: Budget, Notes.');
    expect(readSheetRange(text, 'Budget', 'first rows').error).toBe('"first rows" is not a range. Write it as A1:E7.');
    expect(readSheetRange(text, 'Notes', '').error).toBe('The sheet "Notes" has nothing in it yet.');
  });

  it('draws at most its limit of rows and says how many it left out', () => {
    const cells: Cells = {};
    for (let r = 0; r < RANGE_MAX_ROWS + 15; r++) cells[r] = { 0: { v: r + 1, t: 2 } };
    const v = readSheetRange(file([{ name: 'Long', cells }]), '', '').view!;
    expect([v.rows.length, v.moreRows, v.moreColumns, v.range]).toEqual([RANGE_MAX_ROWS, 15, 0, `A1:A${RANGE_MAX_ROWS + 15}`]);
  });
});

describe('the Sheet Range block', () => {
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

  function mount(config: Record<string, unknown>, files: Record<string, string>) {
    const calls = { open: [] as unknown[][], titles: [] as string[], notes: [] as string[], actions: [] as string[][], set: [] as Record<string, unknown>[], said: [] as string[], run: new Map<string, () => void>() };
    const selected: { now: { sheet: string; range: string } | null } = { now: null };
    const stamps: Record<string, number> = {};
    const data: SheetRangeData = {
      listSheets: async () => Object.keys(files).map((path) => ({ path, name: path.split('/').pop()! })),
      read: async (path, sheet, range) => (path in files ? readSheetRange(files[path], sheet, range) : { missing: true }),
      stamp: async (path) => (path in files ? String(stamps[path] ?? 0) : 'missing'),
      choose: async () => Object.keys(files)[0],
      selection: async () => selected.now,
      say: (w) => { calls.said.push(w); },
      open: (...a) => { calls.open.push(a); },
    };
    const body = document.createElement('div');
    document.body.appendChild(body);
    const handle = sheetRangeBlock(data).render(body, {
      config, editable: true,
      setConfig: (patch) => { calls.set.push(patch); },
      setTitle: (t) => { calls.titles.push(t); },
      setActions: (a) => { calls.actions.push(a.map((x) => x.label)); for (const x of a) calls.run.set(x.label, () => x.run(document.body)); },
      showNote: (t) => { calls.notes.push(t); body.textContent = t; },
    })!;
    const change = (path: string, content: string) => { files[path] = content; stamps[path] = (stamps[path] ?? 0) + 1; };
    return { body, handle, calls, change, selected };
  }
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  const grid = (body: HTMLElement) => [...body.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent));

  it('draws the range as a table with letters over it and numbers beside it, names itself, and offers Open Sheet', async () => {
    const m = mount({ file: 'Money/Budget 2026.sheet', sheet: 'Budget', range: 'A1:C3' }, { 'Money/Budget 2026.sheet': text });
    await flush();
    expect([...m.body.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['', 'A', 'B', 'C']);
    expect(grid(m.body)).toEqual([['1', 'Category', 'Jan', 'Feb'], ['2', 'Rent', '1450', '1,450.50'], ['3', 'Total', '2909.71', 'TRUE']]);
    expect(m.body.querySelectorAll('th[scope="col"]').length).toBe(3);
    expect(m.body.querySelectorAll('th[scope="row"]').length).toBe(3);
    expect(m.body.querySelector('.ws-range__cell--number')!.textContent).toBe('1450');
    expect(m.calls.titles.at(-1)).toBe('Budget 2026.sheet · Budget · A1:C3');
    expect(m.calls.actions.at(-1)).toEqual(['Open Sheet', 'Use Selected Cells']);
    const cells = m.body.querySelector<HTMLElement>('.ws-range__scroll')!;
    expect(cells.tabIndex).toBe(0);
    expect(cells.getAttribute('aria-label')).toBe('Budget 2026.sheet, sheet Budget, cells A1 to C3. Enter opens the sheet.');
    cells.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(m.calls.open).toEqual([['Money/Budget 2026.sheet', 'Budget', 'A1']]);
    // Open Sheet in its strip runs the command with the block's key; taken off the page, the key opens nothing.
    expect([...m.body.querySelectorAll('button')].map((b) => b.textContent!.trim())).toEqual(['Open Sheet']);
    for (let i = 1; i < 200 && m.calls.open.length < 2; i++) openDrawnRange(`range-${i}`);
    expect(m.calls.open.length).toBe(2);
    m.handle.dispose!();
    for (let i = 1; i < 200; i++) openDrawnRange(`range-${i}`);
    expect(m.calls.open.length).toBe(2);
  });

  it('follows the file: a look that finds it changed draws the new values, one that finds it the same reads nothing', async () => {
    vi.useFakeTimers();
    const files = { 'Budget.sheet': text };
    const m = mount({ file: 'Budget.sheet', sheet: '', range: 'B2' }, files);
    await flush();
    expect(grid(m.body)).toEqual([['2', '1450']]);
    const first = m.body.querySelector('table');
    await vi.advanceTimersByTimeAsync(RANGE_LOOK_MS);
    expect(m.body.querySelector('table')).toBe(first);
    const cells: Cells = JSON.parse(JSON.stringify(BUDGET));
    cells[1][1].v = 1500;
    m.change('Budget.sheet', file([{ name: 'Budget', cells }], STYLES));
    await vi.advanceTimersByTimeAsync(RANGE_LOOK_MS);
    await flush();
    expect(grid(m.body)).toEqual([['2', '1500']]);
    // Taken off the page, it looks no more.
    m.handle.dispose!();
    cells[1][1].v = 1;
    m.change('Budget.sheet', file([{ name: 'Budget', cells }], STYLES));
    await vi.advanceTimersByTimeAsync(RANGE_LOOK_MS * 3);
    expect(grid(m.body)).toEqual([['2', '1500']]);
  });

  it('with no file offers Choose Sheet…, and keeps the one chosen', async () => {
    const m = mount({ file: '', sheet: '', range: '' }, { 'Budget.sheet': text });
    await flush();
    const button = [...m.body.querySelectorAll('button')].find((b) => b.textContent!.includes('Choose Sheet…'))!;
    expect(button).toBeTruthy();
    expect(m.calls.actions.at(-1)).toEqual([]);
    // The button runs Worksheets' command with its block's key (the kit's way); the command is run here as the app runs it.
    for (let i = 1; i < 200 && !m.calls.set.length; i++) { await chooseForDrawnRange(`range-${i}`); }
    await flush();
    expect(m.calls.set).toEqual([{ file: 'Budget.sheet', sheet: '', range: '' }]);
    m.handle.dispose!();
  });

  it('says so when the file is gone or the range cannot be read, and draws again when the settings change', async () => {
    const m = mount({ file: 'Gone.sheet', sheet: '', range: '' }, { 'Budget.sheet': text });
    await flush();
    expect(m.calls.notes.at(-1)).toMatch(/"Gone.sheet" is not in the workspace/);
    m.handle.update!({ file: 'Budget.sheet', sheet: 'Plan', range: '' });
    await flush();
    expect(m.calls.notes.at(-1)).toBe('The file has no sheet named "Plan". Its sheets: Budget, Notes.');
    m.handle.update!({ file: 'Budget.sheet', sheet: '', range: 'A3:B3' });
    await flush();
    expect(grid(m.body)).toEqual([['3', 'Total', '2909.71']]);
    m.handle.dispose!();
  });

  it('Use Selected Cells takes the range from the cells selected in the sheet\'s tab, and says what to do when there are none', async () => {
    const m = mount({ file: 'Budget.sheet', sheet: '', range: '' }, { 'Budget.sheet': text });
    await flush();
    m.calls.run.get('Use Selected Cells')!();
    await flush();
    expect(m.calls.set).toEqual([]);
    expect(m.calls.said).toEqual(['Open Budget.sheet with Open Sheet, select the cells to show, then choose Use Selected Cells again.']);
    m.selected.now = { sheet: 'Budget', range: 'B2:C3' };
    m.calls.run.get('Use Selected Cells')!();
    await flush();
    expect(m.calls.set).toEqual([{ sheet: 'Budget', range: 'B2:C3' }]);
    m.handle.dispose!();
  });

  it('reads as one line for search and the AI', () => {
    expect(describeRange({ file: 'Money/Budget 2026.sheet', sheet: 'Budget', range: 'A1:E7' })).toBe('Budget 2026.sheet · Budget · A1:E7');
    expect(sheetRangeBlock({} as SheetRangeData).readable!({ file: '', sheet: '', range: '' })).toBe('[Sheet range: Sheet Range]');
  });
});
