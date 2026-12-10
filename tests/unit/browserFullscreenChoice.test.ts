// browserFullscreenChoice.test.ts — the menu a page's full screen request opens, and the setting that skips it.
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error: a plain JS module of the Browser extension
import { askFullScreen, FULL_SCREEN_CHOICES } from '../../ext/browser/fullscreen.js';

type Item = { label: string; handler: () => void };
const tick = () => new Promise((r) => setTimeout(r, 1));

describe('where a page goes full screen', () => {
  it('asks with five named places, in order, and the pick goes to the bridge', async () => {
    const choose = vi.fn();
    let items: Item[] = []; let opts: { onClose?: () => void; label?: string } = {};
    askFullScreen({ setting: 'ask', choose, showMenu: (_a: unknown, i: Item[], o: typeof opts) => { items = i; opts = o; }, anchor: { x: 0, y: 0 }, menuOpts: {} });
    expect(items.map((i) => i.label)).toEqual(['Picture in Picture', 'Separate Window', 'In the Pane', 'Parallx Window', 'Full Screen']);
    expect(opts.label).toBe('Show Full Screen');
    items[3].handler(); opts.onClose!();
    await tick();
    expect(choose.mock.calls).toEqual([['window']]);
  });

  it('closed with no pick (Esc, a click away), the page leaves full screen', async () => {
    const choose = vi.fn();
    let opts: { onClose?: () => void } = {};
    askFullScreen({ setting: 'ask', choose, showMenu: (_a: unknown, _i: Item[], o: typeof opts) => { opts = o; }, anchor: { x: 0, y: 0 }, menuOpts: {} });
    opts.onClose!();
    await tick();
    expect(choose.mock.calls).toEqual([['cancel']]);
  });

  it('with a place set, goes straight there with no menu; an unknown value asks', () => {
    for (const [place] of FULL_SCREEN_CHOICES as [string, string][]) {
      const choose = vi.fn(); const showMenu = vi.fn();
      askFullScreen({ setting: place, choose, showMenu, anchor: {}, menuOpts: {} });
      expect(showMenu).not.toHaveBeenCalled();
      expect(choose).toHaveBeenCalledWith(place);
    }
    const showMenu = vi.fn();
    askFullScreen({ setting: 'nonsense', choose: vi.fn(), showMenu, anchor: {}, menuOpts: {} });
    expect(showMenu).toHaveBeenCalledTimes(1);
  });

  it('the picture fallback closing with no pick also leaves full screen', async () => {
    const choose = vi.fn(); const close = vi.fn();
    let opts: { picture?: { close: () => void } } = {};
    askFullScreen({ setting: 'ask', choose, showMenu: (_a: unknown, _i: Item[], o: typeof opts) => { opts = o; }, anchor: {}, menuOpts: { picture: { open: vi.fn(), close } } });
    opts.picture!.close();
    await tick();
    expect(close).toHaveBeenCalled();
    expect(choose.mock.calls).toEqual([['cancel']]);
  });
});
