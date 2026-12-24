// The Browser's download list (ext/browser/downloads.js): what each row offers by where its
// download stands, and what it says of it.
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain JS module of the Browser extension
import { downloadRowActions, downloadStateWords } from '../../ext/browser/downloads.js';

const fmt = (n: number) => `${n} B`;
const row = (state: string, more: Record<string, unknown> = {}) => ({ path: '/d/file.bin', filename: 'file.bin', state, received: 40, total: 100, ...more });

describe('a row of the Browser\'s downloads', () => {
  const offered = (state: string, more = {}) => {
    const done: unknown[][] = [];
    const actions = downloadRowActions(row(state, more), { show: (p: string) => done.push(['show', p]), remove: (d: { path: string }) => done.push(['remove', d.path]), control: async (p: string, a: string) => { done.push([a, p]); } }) as { title: string; icon: string; handler: () => void }[];
    return { titles: actions.map((a) => a.title), press: (t: string) => actions.find((a) => a.title === t)!.handler(), done, icons: actions.map((a) => a.icon) };
  };

  it('offers what fits where the download stands', () => {
    expect(offered('progressing').titles).toEqual(['Pause', 'Cancel', 'Show In Folder']);
    expect(offered('paused').titles).toEqual(['Resume', 'Cancel', 'Show In Folder']);
    expect(offered('interrupted').titles).toEqual(['Cancel', 'Show In Folder', 'Delete File']);
    expect(offered('cancelled').titles).toEqual(['Try Again', 'Show In Folder', 'Delete File']);
    expect(offered('failed').titles).toEqual(['Try Again', 'Show In Folder', 'Delete File']);
    expect(offered('completed').titles).toEqual(['Show In Folder', 'Delete File']);
    // Nothing to delete when no file was ever named.
    expect(offered('completed', { path: '' }).titles).toEqual(['Show In Folder']);
    // Each button leads with an icon.
    expect(offered('progressing').icons.every(Boolean)).toBe(true);
  });

  it('each button does its one thing to that download', () => {
    const a = offered('progressing');
    a.press('Pause'); a.press('Cancel'); a.press('Show In Folder');
    expect(a.done).toEqual([['pause', '/d/file.bin'], ['cancel', '/d/file.bin'], ['show', '/d/file.bin']]);
    const b = offered('paused'); b.press('Resume');
    const c = offered('cancelled'); c.press('Try Again'); c.press('Delete File');
    expect([...b.done, ...c.done]).toEqual([['resume', '/d/file.bin'], ['retry', '/d/file.bin'], ['remove', '/d/file.bin']]);
  });

  it('says its sizes while it runs, that it is paused, or how it ended', () => {
    expect(downloadStateWords(row('progressing'), fmt)).toBe('40 B of 100 B');
    expect(downloadStateWords(row('progressing', { total: 0 }), fmt)).toBe('40 B');
    expect(downloadStateWords(row('paused'), fmt)).toBe('Paused, 40 B of 100 B');
    expect(downloadStateWords(row('completed', { received: 100 }), fmt)).toBe('100 B');
    expect(downloadStateWords(row('cancelled'), fmt)).toBe('Cancelled');
    expect(downloadStateWords(row('failed'), fmt)).toBe('Failed');
  });
});
