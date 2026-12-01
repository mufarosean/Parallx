// @vitest-environment jsdom
// sheetToolbar.test.ts — the sheet's ribbon (the exam's layout, his 1A 2A 3A of
// 2026-12-01): its tabs, groups and controls in the exam's order, what it shows
// read from the sheet, what it does sent to the sheet as one act, and the
// commands doing nothing when no sheet is live.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { formatCells, mountSheetToolbar, resetSheet, showSheetMenu } from '../../src/built-in/worksheet/panes/sheetToolbar';
import { NUMBER_FORMATS, SHEET_FUNCTION_KINDS, numberFormatLabel, type ISheetFormat, type SheetFormatAction, type SheetFormatState } from '../../src/built-in/worksheet/sheetFormat';
import { hasIcon } from '../../src/ui/iconRegistry';

const BLANK: SheetFormatState = {
  range: 'A1', bold: false, italic: false, underline: false, strike: false, wrap: false, overflow: 'overflow', merged: false, align: '', valign: '',
  numberFormat: '', fontFamily: '', fontSize: 0, rotation: 0, frozenRows: 0, frozenColumns: 0, filter: false, painter: false, canUndo: false, canRedo: false,
  doubleUnderline: false, gridlines: true, headings: true, showFormulas: false, zoom: 100,
};

function fakeSheet(start: Partial<SheetFormatState> = {}) {
  let state: SheetFormatState = { ...BLANK, ...start };
  const ran: SheetFormatAction[] = [];
  const listeners = new Set<() => void>();
  const focused = { n: 0 };
  const format: ISheetFormat = {
    state: () => state,
    run: (action) => { ran.push(action); return true; },
    onChange: (l) => { listeners.add(l); return { dispose: () => { listeners.delete(l); } }; },
    selectionText: () => ({ range: state.range, text: '1\t2', cells: 2 }),
    selectionRect: () => null,
    focusGrid: () => { focused.n++; },
    functionsOf: (kind) => (kind === 'Financial' ? ['NPV', 'PMT'] : []),
  };
  return { format, ran, focused, set: (next: Partial<SheetFormatState>) => { state = { ...state, ...next }; for (const l of [...listeners]) l(); }, listeners };
}

function mount(reset: (() => void) | undefined, start: Partial<SheetFormatState> = {}) {
  const pane = document.createElement('div');
  const sheetEl = document.createElement('div');
  pane.appendChild(sheetEl);
  document.body.appendChild(pane);
  const sheet = fakeSheet(start);
  const toolbar = mountSheetToolbar(sheetEl, sheet.format, { free: !reset, title: 'Budget', reset });
  const row = pane.querySelector<HTMLElement>('.ws-ribbon')!;
  const ids = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('button')].filter((b) => b.dataset.pxId).map((b) => b.dataset.pxId!.split('.').pop());
  const button = (id: string) => row.querySelector<HTMLButtonElement>(`[data-px-id="worksheet.toolbar.${id}"]`)!;
  const tab = (name: string) => [...row.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) => t.textContent === name)!;
  const panel = (name: string) => document.getElementById(tab(name).getAttribute('aria-controls')!)!;
  const groups = (name: string) => [...panel(name).querySelectorAll<HTMLElement>('[role="group"]')].map((g) => g.getAttribute('aria-label'));
  const group = (tabName: string, name: string) => [...panel(tabName).querySelectorAll<HTMLElement>('[role="group"]')].find((g) => g.getAttribute('aria-label') === name)!;
  const names = (el: HTMLElement) => [...el.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim());
  return { pane, sheetEl, sheet, toolbar, row, ids, button, tab, panel, groups, group, names };
}

describe('the sheet ribbon', () => {
  let open: ReturnType<typeof mount> | null = null;
  afterEach(() => { open?.toolbar.dispose(); open?.pane.remove(); open = null; document.body.innerHTML = ''; });

  it('sits before the sheet with the exam\'s five tabs, Home open', () => {
    open = mount(undefined);
    expect(open.row.nextElementSibling).toBe(open.sheetEl);
    const tabs = [...open.row.querySelectorAll<HTMLElement>('[role="tablist"] [role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(['Home', 'Insert', 'Formulas', 'Data', 'View']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false', 'false']);
    expect(open.panel('Home').hidden).toBe(false);
    expect(open.panel('Data').hidden).toBe(true);
    open.tab('Data').click();
    expect(open.panel('Home').hidden).toBe(true);
    expect(open.panel('Data').hidden).toBe(false);
    for (const t of tabs) expect((t as HTMLButtonElement).disabled).toBe(false);
  });

  it('Home has the exam\'s groups in the exam\'s order; Reset sheet only where there is something to reset', () => {
    open = mount(() => undefined);
    expect(open.groups('Home')).toEqual(['Reset sheet', 'Undo', 'Clipboard', 'Fonts', 'Alignment', 'Numbers', 'Styles', 'Cells', 'Editing']);
    open.toolbar.dispose(); open.pane.remove();
    open = mount(undefined);
    expect(open.groups('Home')).toEqual(['Undo', 'Clipboard', 'Fonts', 'Alignment', 'Numbers', 'Styles', 'Cells', 'Editing']);
  });

  it('each Home group has the exam\'s controls in order, Wrap Text and Merge & Center in words', () => {
    open = mount(() => undefined);
    expect(open.names(open.group('Home', 'Reset sheet'))).toEqual(['Reset']);
    expect(open.names(open.group('Home', 'Undo'))).toEqual(['Undo', 'Redo']);
    expect(open.names(open.group('Home', 'Clipboard'))).toEqual(['Paste', 'Cut', 'Copy', 'Format Painter', 'Paste Options']);
    expect(open.names(open.group('Home', 'Fonts'))).toEqual(['Font, Aptos Narrow', 'Font Size, 11', 'Increase Font Size', 'Decrease Font Size', 'Bold', 'Italic', 'Underline', 'Double Underline', 'Borders', 'Fill Colour', 'Font Colour']);
    expect(open.names(open.group('Home', 'Alignment'))).toEqual(['Top Align', 'Middle Align', 'Bottom Align', 'Orientation', 'Align Left', 'Center', 'Align Right', 'Decrease Indent', 'Increase Indent', 'Wrap Text', 'Merge & Center', 'Merge Options']);
    expect(open.names(open.group('Home', 'Numbers'))).toEqual(['Number Format, General', 'Percent Style', 'Comma Style', 'Increase Decimal', 'Decrease Decimal']);
    expect(open.names(open.group('Home', 'Styles'))).toEqual(['Conditional Format', 'Format Table', 'Cell Styles']);
    expect(open.names(open.group('Home', 'Cells'))).toEqual(['Insert', 'Delete', 'Format']);
    expect(open.names(open.group('Home', 'Editing'))).toEqual(['Sum', 'Fill', 'Sort & Filter', 'Find', 'Clear']);
    expect(open.button('wrap').querySelector('.px-btn__label')!.textContent).toBe('Wrap Text');
    expect(open.button('merge').textContent).toContain('Merge & Center');
  });

  it('the other four tabs have the exam\'s groups, none of them off', () => {
    open = mount(undefined);
    expect(open.groups('Insert')).toEqual(['Tables', 'Charts', 'Illustrations']);
    expect(open.names(open.group('Insert', 'Charts'))).toEqual(['Column', 'Line', 'Pie', 'Bar', 'Scatter', 'More Charts…']);
    expect(open.groups('Formulas')).toEqual(['Function library', 'Formula auditing']);
    expect(open.groups('Data')).toEqual(['Sort and filter', 'Data tools', 'Outline']);
    expect(open.groups('View')).toEqual(['Show', 'Zoom', 'Window']);
    expect(open.names(open.group('Formulas', 'Function library'))).toEqual(['AutoSum', 'Insert Function', ...SHEET_FUNCTION_KINDS.map((k) => `${k}`)]);
    expect(open.names(open.group('Formulas', 'Formula auditing'))).toEqual(['Trace Precedents', 'Trace Dependents', 'Show Formulas']);
    expect(open.names(open.group('Data', 'Outline'))).toEqual(['Group', 'Ungroup']);
    expect(open.names(open.group('View', 'Show'))).toEqual(['Headings', 'Gridlines']);
  });

  it('nothing is behind a More button, and Ask is at the end of the tab row on every tab', () => {
    open = mount(undefined);
    for (const b of open.row.querySelectorAll('button')) expect((b.getAttribute('aria-label') || b.textContent || '').trim()).not.toMatch(/^More Actions$|^…$/);
    expect(open.ids(open.row)).not.toContain('more');
    const ask = open.button('ask');
    expect(ask.closest('[role="tabpanel"]')).toBeNull();
    expect(ask.closest('.px-ribbon__tabrow')).not.toBeNull();
    expect(ask.textContent).toContain('Ask');
  });

  it('every control has a name, and a control that opens a menu says so', () => {
    open = mount(() => undefined);
    for (const b of open.row.querySelectorAll('button')) expect((b.getAttribute('aria-label') || b.textContent || '').trim()).not.toBe('');
    for (const id of ['number', 'textColor', 'fill', 'borders', 'font', 'fontSize', 'rotate', 'conditional', 'cellStyles', 'insert', 'delete', 'format', 'fillTo', 'clear', 'sortFilter', 'find', 'zoom', 'freeze']) expect(open.button(id).getAttribute('aria-haspopup')).toBe('menu');
    expect(open.button('bold').getAttribute('aria-haspopup')).toBeNull();
  });

  it('a menu opens for each name the ribbon has, a function kind lists the engine\'s functions, and no menu opens for a name it has not', () => {
    open = mount(undefined);
    const rects = vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    for (const name of ['font', 'fontSize', 'pasteOptions', 'rotate', 'merge', 'conditional', 'cellStyles', 'delete', 'format', 'fillTo', 'clear', 'sortFilter', 'find', 'fn:Financial']) expect(showSheetMenu(name), name).toBe(true);
    expect(document.body.textContent).toContain('NPV');
    expect(showSheetMenu('more')).toBe(false);
    expect(showSheetMenu('align')).toBe(false);
    rects.mockRestore();
  });

  it('a practice sheet has Sort on the Data tab too, and a tab pressed with the mouse gives the keys back to the grid', () => {
    open = mount(() => undefined);
    const rects = vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    expect(showSheetMenu('sort')).toBe(true);
    rects.mockRestore();
    document.documentElement.dataset.inputModality = 'pointer';
    const before = open.sheet.focused.n;
    open.tab('Data').focus();
    open.tab('Data').click();
    expect(open.sheet.focused.n).toBe(before + 1);
    // On the keys, the tab keeps them.
    document.documentElement.dataset.inputModality = 'keyboard';
    open.tab('View').focus();
    open.tab('View').click();
    expect(open.sheet.focused.n).toBe(before + 1);
    delete document.documentElement.dataset.inputModality;
  });

  it('shows what the active cell has: the marks that are on, the font, the size, the number format, Undo and Redo', () => {
    open = mount(undefined, { bold: true, wrap: true, numberFormat: '0.00%', canUndo: true, align: 'center', valign: 'top', fontFamily: 'Georgia', fontSize: 14 });
    expect(open.button('bold').getAttribute('aria-pressed')).toBe('true');
    expect(open.button('italic').getAttribute('aria-pressed')).toBe('false');
    expect(open.button('wrap').getAttribute('aria-pressed')).toBe('true');
    expect(open.button('alignCenter').getAttribute('aria-pressed')).toBe('true');
    expect(open.button('alignLeft').getAttribute('aria-pressed')).toBe('false');
    expect(open.button('valignTop').getAttribute('aria-pressed')).toBe('true');
    expect(open.button('number').textContent).toContain('Percent');
    expect(open.button('number').getAttribute('aria-label')).toBe('Number Format, Percent');
    expect(open.button('font').getAttribute('aria-label')).toBe('Font, Georgia');
    expect(open.button('fontSize').getAttribute('aria-label')).toBe('Font Size, 14');
    expect(open.button('undo').disabled).toBe(false);
    expect(open.button('redo').disabled).toBe(true);
    expect(open.button('gridlines').getAttribute('aria-pressed')).toBe('true');
    // The selection moves to a plain cell: the ribbon follows.
    open.sheet.set({ bold: false, wrap: false, numberFormat: '', merged: true, filter: true, canRedo: true, underline: true, doubleUnderline: true, showFormulas: true, gridlines: false, fontFamily: '', fontSize: 0 });
    expect(open.button('bold').getAttribute('aria-pressed')).toBe('false');
    expect(open.button('merge').getAttribute('aria-pressed')).toBe('true');
    expect(open.button('filter').getAttribute('aria-pressed')).toBe('true');
    expect(open.button('doubleUnderline').getAttribute('aria-pressed')).toBe('true');
    expect(open.button('underline').getAttribute('aria-pressed')).toBe('false');
    expect(open.button('showFormulas').getAttribute('aria-pressed')).toBe('true');
    expect(open.button('gridlines').getAttribute('aria-pressed')).toBe('false');
    expect(open.button('number').textContent).toContain('General');
    expect(open.button('font').getAttribute('aria-label')).toBe('Font, Aptos Narrow');
    expect(open.button('redo').disabled).toBe(false);
  });

  it('the command does one act on the live sheet, and nothing without one; Merge & Center merges and centres', () => {
    expect(formatCells({ do: 'bold' })).toBe(false);
    open = mount(undefined);
    expect(formatCells({ do: 'bold' })).toBe(true);
    expect(formatCells({ do: 'numberFormat', pattern: '0.00%' })).toBe(true);
    expect(open.sheet.ran).toEqual([{ do: 'bold' }, { do: 'numberFormat', pattern: '0.00%' }]);
    // Not an act: refused, and the sheet is not asked.
    expect(formatCells(undefined)).toBe(false);
    expect(formatCells('bold')).toBe(false);
    expect(formatCells({ what: 'bold' })).toBe(false);
    expect(open.sheet.ran).toHaveLength(2);
    expect(formatCells({ do: 'merge' })).toBe(true);
    expect(open.sheet.ran.slice(2)).toEqual([{ do: 'merge' }, { do: 'align', to: 'center' }]);
    open.sheet.set({ merged: true });
    expect(formatCells({ do: 'merge' })).toBe(true);
    expect(open.sheet.ran.slice(4)).toEqual([{ do: 'merge' }]);
    open.toolbar.dispose();
    expect(formatCells({ do: 'bold' })).toBe(false);
  });

  it('Reset runs the sheet\'s own reset', () => {
    const reset = vi.fn();
    open = mount(reset);
    expect(open.row.querySelector<HTMLButtonElement>('[data-px-id="worksheet.sheet.reset"]')).not.toBeNull();
    expect(resetSheet()).toBe(true);
    expect(reset).toHaveBeenCalledTimes(1);
    open.toolbar.dispose(); open.pane.remove();
    // A sheet of one's own has nothing to go back to.
    open = mount(undefined);
    expect(resetSheet()).toBe(false);
  });

  it('after a press with the mouse the keys go back to the grid; a person on the keys stays on the ribbon', () => {
    open = mount(undefined);
    document.documentElement.dataset.inputModality = 'pointer';
    open.button('bold').focus();
    formatCells({ do: 'bold' });
    expect(open.sheet.focused.n).toBe(1);
    document.documentElement.dataset.inputModality = 'keyboard';
    open.button('bold').focus();
    formatCells({ do: 'bold' });
    expect(open.sheet.focused.n).toBe(1);
    delete document.documentElement.dataset.inputModality;
  });

  it('taken down, it leaves nothing: no ribbon, no bar at the selection, no listener, no icons of its own', () => {
    open = mount(undefined);
    expect(hasIcon('ws-swatch-fill-yellow')).toBe(true);
    expect(hasIcon('ws-double-underline')).toBe(true);
    expect(open.sheet.listeners.size).toBe(1);
    open.toolbar.dispose();
    expect(open.pane.querySelector('.ws-ribbon')).toBeNull();
    expect(open.pane.querySelector('.ws-touchbar')).toBeNull();
    expect(open.sheet.listeners.size).toBe(0);
    expect(hasIcon('ws-swatch-fill-yellow')).toBe(false);
    expect(hasIcon('ws-double-underline')).toBe(false);
  });

  it('the bar at the selection is hidden until a finger is used, and has the short set', () => {
    open = mount(undefined);
    const bar = open.pane.querySelector<HTMLElement>('.ws-touchbar')!;
    expect(bar.hidden).toBe(true);
    expect(bar.getAttribute('aria-label')).toBe('Selection toolbar');
    expect(open.ids(bar)).toEqual(['number', 'bold', 'italic', 'fill', 'sum', 'sortFilter', 'ask']);
  });

  it('each tab\'s controls are one Tab stop: the first that can take it, then the one last used', () => {
    open = mount(undefined, { canUndo: false, canRedo: false });
    const stops = () => [...open!.panel('Home').querySelectorAll<HTMLButtonElement>('button')].filter((b) => b.tabIndex === 0).map((b) => b.dataset.pxId!.split('.').pop());
    // Undo and Redo are off: the stop is the first control that is on.
    expect(stops()).toEqual(['paste']);
    open.button('bold').focus();
    expect(stops()).toEqual(['bold']);
    // The control holding the stop goes off: the stop moves to one that can take it.
    open.button('bold').disabled = true;
    open.sheet.set({});
    expect(stops()).toEqual(['paste']);
    expect([...open.panel('View').querySelectorAll<HTMLButtonElement>('button')].filter((b) => b.tabIndex === 0)).toHaveLength(1);
  });

  it('Left and Right move between the tabs and walk a tab\'s controls; Home and End go to the ends', () => {
    open = mount(undefined, { canUndo: true, canRedo: true });
    // jsdom lays nothing out: every button counts as drawn.
    const rects = vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    const key = (k: string) => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    open.tab('Home').focus();
    key('ArrowRight');
    expect(document.activeElement).toBe(open.tab('Insert'));
    expect(open.tab('Insert').getAttribute('aria-selected')).toBe('true');
    key('End');
    expect(document.activeElement).toBe(open.tab('View'));
    key('ArrowRight');
    expect(document.activeElement).toBe(open.tab('Home'));
    open.button('bold').focus();
    key('ArrowRight');
    expect(document.activeElement).toBe(open.button('italic'));
    key('ArrowLeft'); key('ArrowLeft');
    expect(document.activeElement).toBe(open.button('smallerText'));
    key('Home');
    expect(document.activeElement).toBe(open.button('undo'));
    key('End');
    expect(document.activeElement).toBe(open.button('clear'));
    rects.mockRestore();
  });
});

describe('number formats', () => {
  it('a pattern is named as the menu names it, General for none, Custom for one not on the list', () => {
    expect(numberFormatLabel('')).toBe('General');
    expect(numberFormatLabel('General')).toBe('General');
    expect(numberFormatLabel('0.00%')).toBe('Percent');
    expect(numberFormatLabel('$#,##0.00')).toBe('Currency');
    expect(numberFormatLabel('0.000')).toBe('Custom');
    expect(new Set(NUMBER_FORMATS.map((f) => f.pattern)).size).toBe(NUMBER_FORMATS.length);
  });
});
