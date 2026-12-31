// sheetSurfaces.test.ts — a sheet one tool shows inside another's pane, and a record offered to be taken over: the core's two points.
import { describe, expect, it, vi } from 'vitest';
import { createRecordsApi, createSheetsApi } from '../../src/api/bridges/sheetsBridge';
import { registerSheetSurface, type ISheetMountOptions, type ISheetSurface } from '../../src/services/sheetSurfaces';
import { offerPracticeRecord, type IPracticeRecord } from '../../src/services/practiceRecords';
import type { IDisposable } from '../../src/platform/lifecycle';

function surface(delay?: Promise<void>) {
  const up: { text: string; gone: boolean; options: ISheetMountOptions }[] = [];
  const s: ISheetSurface = {
    id: 'a.sheet', toolId: 'a',
    mount: async (_c, options) => {
      await delay;
      const one = { text: options.workbook ?? '', gone: false, options };
      up.push(one);
      let shown = false;
      return { ready: Promise.resolve(), get solutionShown() { return shown; }, read: () => one.text, load: async (w) => { one.text = w; }, showSolution: async (v) => { shown = v; }, dispose: () => { one.gone = true; } };
    },
    readFile: async (path) => ({ sheets: [], history: [{ day: path, attempted: 0, score: 0 }] }),
  };
  return { s, up };
}
const at = {} as HTMLElement;

describe('api.sheets', () => {
  it('has nothing to give while no tool shows sheets, and says when one comes and goes', async () => {
    const api = createSheetsApi([]);
    const heard = vi.fn();
    api.onDidChange(heard);
    expect(api.available).toBe(false);
    expect(await api.mount(at)).toBeNull();
    expect(await api.readFile('x.xlsx')).toBeNull();
    const reg = registerSheetSurface(surface().s);
    expect(api.available).toBe(true);
    expect((await api.readFile('x.xlsx'))!.history[0].day).toBe('x.xlsx');
    reg.dispose();
    expect(api.available).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('reads, loads and shows the solution of a mounted sheet, and nothing once it is disposed', async () => {
    const { s, up } = surface();
    const reg = registerSheetSurface(s);
    const sheet = (await createSheetsApi([]).mount(at, { workbook: 'one' }))!;
    await sheet.load('two');
    await sheet.showSolution(true);
    expect([sheet.read(), sheet.solutionShown]).toEqual(['two', true]);
    sheet.dispose();
    await sheet.load('three');
    expect([up[0].text, up[0].gone, sheet.read(), sheet.solutionShown]).toEqual(['two', true, '', false]);
    reg.dispose();
  });

  it('hands back what was on a sheet when the tool that shows it is turned off', async () => {
    const { s, up } = surface();
    const reg = registerSheetSurface(s);
    const onGone = vi.fn();
    await createSheetsApi([]).mount(at, { workbook: 'his work', onGone });
    const closed = vi.fn();
    (await createSheetsApi([]).mount(at, { onGone: closed }))!.dispose();
    reg.dispose();
    expect(onGone).toHaveBeenCalledExactlyOnceWith('his work');
    expect(closed).not.toHaveBeenCalled();
    expect(up.every((u) => u.gone)).toBe(true);
  });

  it('takes down a sheet whose tool, or whose owner, was turned off while it was on its way', async () => {
    let go = () => {};
    const { s, up } = surface(new Promise<void>((r) => { go = r; }));
    const reg = registerSheetSurface(s);
    const subs: IDisposable[] = [];
    const [first, second] = [createSheetsApi([]).mount(at), createSheetsApi(subs).mount(at)];
    for (const d of subs) d.dispose();
    go();
    expect(await second).toBeNull();
    expect((await first) === null).toBe(false);
    reg.dispose();
    expect(up.every((u) => u.gone)).toBe(true);
  });
});

describe('api.records', () => {
  it('lists a record while it is offered', () => {
    const api = createRecordsApi([]);
    const heard = vi.fn();
    api.onDidChange(heard);
    const offer = offerPracticeRecord({ id: 'a.practice' } as IPracticeRecord);
    expect(api.list().map((r) => r.id)).toEqual(['a.practice']);
    offer.dispose();
    expect(api.list()).toEqual([]);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
