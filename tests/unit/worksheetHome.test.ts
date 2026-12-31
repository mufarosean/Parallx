// @vitest-environment jsdom
// worksheetHome.test.ts — Worksheets is a spreadsheet tool with one place, its
// Home: the workspace's sheets, last changed first, each opened by a press.
// Links, tabs and commands of the screens it once had lead there.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isExcelFile, isSpreadsheet, sheetEntries } from '../../src/built-in/worksheet/sheetList';
import { worksheetPlacesContribution } from '../../src/built-in/worksheet/worksheetPlaces';
import { createHomePane } from '../../src/built-in/worksheet/panes/homePane';
import { createSidebarView } from '../../src/built-in/worksheet/panes/sidebarView';
import { RETIRED_COMMANDS } from '../../src/built-in/worksheet/worksheetConstants';
import { WORKSHEET_MANIFEST } from '../../src/built-in/worksheet/manifest';
import { state, type ParallxApiLike } from '../../src/built-in/worksheet/state';

const file = (path: string, folder = 'Work') => ({ uri: `file:///w/${path}`, name: path.split('/').pop()!, relativePath: path, folder });
const settle = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => { state.api = null; document.body.replaceChildren(); vi.useRealTimers(); });

describe('which files are spreadsheets', () => {
  it('sheets and Excel files, not the lock file Excel leaves beside an open one', () => {
    expect(['a.sheet', 'B.XLSX', 'c.xlsm', 'd.xls', 'e.csv', 'f.md', '~$B.xlsx'].filter(isSpreadsheet)).toEqual(['a.sheet', 'B.XLSX', 'c.xlsm', 'd.xls']);
  });
  it('a sheet is made from the newer Excel kinds only', () => {
    expect(['a.xlsx', 'a.xlsm', 'a.xls', 'a.sheet'].filter(isExcelFile)).toEqual(['a.xlsx', 'a.xlsm']);
  });
});

describe('Home\'s list', () => {
  it('last changed first, each with the folder it is in; one at the top says the workspace folder', () => {
    const at: Record<string, number> = { 'file:///w/old.sheet': 1, 'file:///w/a/b/new.xlsx': 9, 'file:///w/z.sheet': 1 };
    const list = sheetEntries([file('z.sheet'), file('old.sheet'), file('notes.md'), file('a/b/new.xlsx')], (uri) => at[uri]);
    expect(list.map((e) => [e.name, e.folder])).toEqual([['new.xlsx', 'a/b'], ['old.sheet', 'Work'], ['z.sheet', 'Work']]);
  });

  function api(files: ReturnType<typeof file>[], times: Record<string, number>) {
    const opened: string[] = [];
    let changed: (e: { type: number; uri: string }[]) => void = () => {};
    state.api = {
      editors: { openFileEditor: async (uri: string) => { opened.push(uri); } }, commands: {},
      workspace: { listFiles: async () => files, onDidFilesChange: (l: typeof changed) => { changed = l; return { dispose() {} }; }, fs: { stat: async (uri: string) => ({ size: 1, mtime: times[uri] }) } },
    } as unknown as ParallxApiLike;
    return { opened, change: (uri: string) => changed([{ type: 1, uri }]) };
  }

  it('draws a row for each, a press opens it, and a file changed moves up', async () => {
    const files = [file('Budget.sheet'), file('exam/Mack.xlsx')];
    const times: Record<string, number> = { 'file:///w/Budget.sheet': Date.now() - 86400000, 'file:///w/exam/Mack.xlsx': Date.now() - 3600000 };
    const h = api(files, times);
    const pane = createHomePane(document.body);
    await settle(); await settle();
    const names = () => [...document.querySelectorAll('.ws-home__name')].map((n) => n.textContent);
    expect(names()).toEqual(['Mack.xlsx', 'Budget.sheet']);
    expect(document.querySelector('.ws-home__folder')!.textContent).toBe('exam');
    expect(document.querySelector('.ws-home__when')!.textContent).toBe('1 hour ago');
    const row = document.querySelectorAll<HTMLButtonElement>('.ws-home__row')[1];
    row.click();
    expect(h.opened).toEqual(['file:///w/Budget.sheet']);
    row.focus();
    times['file:///w/Budget.sheet'] = Date.now();
    h.change('file:///w/Budget.sheet');
    await new Promise((r) => setTimeout(r, 450));
    expect(names()).toEqual(['Budget.sheet', 'Mack.xlsx']);
    // The keyboard stays on the sheet it was on.
    expect((document.activeElement as HTMLElement).dataset.uri).toBe('file:///w/Budget.sheet');
    pane.dispose();
    expect(document.querySelector('.ws-home')).toBeNull();
  });

  it('with none, says so, under the two ways to have one', async () => {
    api([file('notes.md')], {});
    createHomePane(document.body);
    await settle(); await settle();
    expect(document.querySelector('.px-empty__headline')!.textContent).toBe('No sheets yet');
    expect([...document.querySelectorAll('.px-page-header button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Open…', 'New Sheet…']));
  });

  it('a row\'s menu opens it, shows it in the Explorer, and makes a sheet of an Excel file only', async () => {
    api([file('a.xlsx'), file('b.sheet')], {});
    createHomePane(document.body);
    await settle(); await settle();
    const labels = (i: number) => {
      document.querySelectorAll('.ws-home__row')[i].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }));
      const menus = document.querySelectorAll('.context-menu');
      return [...menus[menus.length - 1].querySelectorAll('.context-menu-item-label')].map((n) => n.textContent);
    };
    expect(labels(0)).toEqual(['Open', 'Reveal in Explorer', 'Edit As Sheet']);
    expect(labels(1)).toEqual(['Open', 'Reveal in Explorer']);
  });
});

describe('one place', () => {
  const places = worksheetPlacesContribution();
  const old = Array.isArray(places.formerTabs) ? places.formerTabs[0] : places.formerTabs as { placeOf(id: string): unknown };

  it('is Home, so an address of a place that is gone opens it (the core takes the first place)', () => {
    expect(places.places.map((p) => p.id)).toEqual(['home']);
    expect(places.titleOf!({ place: 'home' })).toBe('Worksheets');
  });

  it('every tab of an older build comes back as Home, but a sheet file\'s and the scratch sheet\'s stay theirs', () => {
    for (const id of ['home', 'bank', 'dashboard', 'plan', 'quizzes', 'practice', 'excel-import', 'create', 'settings', 'item:12', 'practice-run', 'review']) expect(old.placeOf(id)).toEqual({ place: 'home' });
    expect(old.placeOf('scratch')).toBeUndefined();
    expect(old.placeOf('file:C:\\w\\Budget.sheet')).toBeUndefined();
  });

  it('its column has Home alone', () => {
    const view = createSidebarView(document.body);
    expect([...document.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Home']);
    view.dispose();
  });
});

describe('what it says it is', () => {
  const said = JSON.stringify(WORKSHEET_MANIFEST);
  it('a spreadsheet tool: no word of practice in its name, commands, menus or settings', () => {
    expect(said).not.toMatch(/practi[cs]e|quiz|exam|problem|campaign|roster|\bXP\b/i);
  });
  it('a command that is gone is declared nowhere, so nothing lists it', () => {
    for (const id of RETIRED_COMMANDS) expect(said).not.toContain(`"${id}"`);
  });
});
