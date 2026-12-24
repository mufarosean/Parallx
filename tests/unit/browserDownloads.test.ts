// @vitest-environment jsdom
// The Browser's download list (ext/browser/downloads.js): what each row offers by where its
// download stands, and what it says of it.
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain JS module of the Browser extension
import { downloadRowActions, downloadStateWords, keepFocus, pressHeld } from '../../ext/browser/downloads.js';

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

  it('is not drawn again while a press is down in the list: the redraw waits for the press to end', () => {
    vi.useFakeTimers();
    const body = document.createElement('div');
    document.body.appendChild(body);
    let redrawn = 0;
    const redraw = () => { redrawn++; };
    expect(pressHeld(body, redraw)).toBe(false);
    body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(pressHeld(body, redraw)).toBe(true);
    expect(pressHeld(body, redraw)).toBe(true);
    window.dispatchEvent(new Event('pointerup'));
    expect(redrawn).toBe(0);
    vi.advanceTimersByTime(100);
    expect(redrawn).toBe(1);
    expect(pressHeld(body, redraw)).toBe(false);
    // A press that ends with nothing asked for meanwhile draws nothing.
    body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    window.dispatchEvent(new Event('pointerup'));
    vi.advanceTimersByTime(100);
    expect(redrawn).toBe(1);
    vi.useRealTimers();
  });

  it('a redraw leaves the keyboard on the same button of the same download', () => {
    const body = document.createElement('div');
    document.body.appendChild(body);
    const draw = (rows: [string, string[]][]) => {
      body.replaceChildren();
      for (const [name, titles] of rows) {
        const r = document.createElement('div'); r.className = 'br-item';
        const t = document.createElement('span'); t.className = 'br-item-title'; t.textContent = name; r.appendChild(t);
        for (const title of titles) { const b = document.createElement('button'); b.title = title; r.appendChild(b); }
        body.appendChild(r);
      }
    };
    const focused = () => { const a = document.activeElement as HTMLElement; return `${a.closest('.br-item')?.querySelector('.br-item-title')?.textContent}: ${a.title}`; };
    draw([['a.bin', ['Pause', 'Cancel']], ['b.bin', ['Pause', 'Cancel']]]);
    (body.querySelectorAll('button')[3] as HTMLElement).focus();
    let back = keepFocus(body);
    draw([['a.bin', ['Pause', 'Cancel']], ['b.bin', ['Pause', 'Cancel']]]);
    back();
    expect(focused()).toBe('b.bin: Cancel');
    // Its name changed (Pause became Resume): the button at the same place.
    (body.querySelectorAll('button')[2] as HTMLElement).focus();
    back = keepFocus(body);
    draw([['a.bin', ['Pause', 'Cancel']], ['b.bin', ['Resume', 'Cancel']]]);
    back();
    expect(focused()).toBe('b.bin: Resume');
    // Focus somewhere else is left alone.
    (document.activeElement as HTMLElement).blur();
    back = keepFocus(body);
    draw([['a.bin', ['Pause']]]);
    back();
    expect(body.contains(document.activeElement)).toBe(false);
  });
});
