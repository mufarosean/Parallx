// A full-screen page moved out of sight for something of the workbench: its picture can still be
// taken (so it stays live), and the keyboard goes to the workbench only when the workbench asks.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createPageActions } = require('../../electron/browserPageActions.cjs');
const { createFullscreen } = require('../../electron/browserFullscreen.cjs');

function world() {
  const log: string[] = [];
  const state = { main: false, page: true };
  const win = { isDestroyed: () => false, webContents: { focus: () => { log.push('main'); state.main = true; state.page = false; }, isFocused: () => state.main } };
  const fsc = createFullscreen({ BrowserWindow: null, getMainWindow: () => win, applyBounds() {}, emitView() {}, worldId: 1 });
  const rec = (o: Record<string, unknown>) => ({ wc: { isDestroyed: () => false, isFocused: () => state.page, focus: () => { log.push('page'); state.page = true; state.main = false; } }, visible: true, fullscreen: true, fsMode: 'window', parked: false, keys: false, ...o });
  return { log, state, fsc, rec };
}

describe('the picture of a parked page', () => {
  const actions = createPageActions({ dialog: {}, policy: {}, getMainWindow: () => null, downloadDir: () => '', liveView: () => null, BRIDGE_WORLD_ID: 1 });
  const img = { isEmpty: () => false, getSize: () => ({ width: 1, height: 1 }), toBitmap: () => Buffer.from([1, 2, 3, 255]) };
  const rec = (o: Record<string, unknown>) => ({ wc: { capturePage: async () => img }, ...o });

  it('is taken while the page is out of sight but still in the window, and not for a page that is not shown at all', async () => {
    expect(await actions.snapshot(rec({ attached: true, added: true, parked: false }))).toMatchObject({ width: 1, height: 1 });
    expect(await actions.snapshot(rec({ attached: false, added: true, parked: true }))).toMatchObject({ width: 1, height: 1 });
    expect(await actions.snapshot(rec({ attached: false, added: false, parked: true }))).toBeNull();
    expect(await actions.snapshot(rec({ attached: false, added: true, parked: false }))).toBeNull();
  });
});

describe('the keyboard while a full-screen page is out of sight', () => {
  it('stays with the page under something that asks for no keys (a toast)', () => {
    const { log, fsc, rec } = world();
    const r = rec({ parked: true, keys: false });
    fsc.parkedChanged(r);
    r.parked = false; fsc.parkedChanged(r);
    expect(log).toEqual([]);
  });

  it('goes to the workbench when it asks (the palette), and back to the page when that is over', () => {
    const { log, fsc, rec } = world();
    const r = rec({ parked: true, keys: true });
    fsc.parkedChanged(r);
    expect(log).toEqual(['main']);
    fsc.parkedChanged(r);
    expect(log).toEqual(['main']);
    r.parked = false; r.keys = false; fsc.parkedChanged(r);
    expect(log).toEqual(['main', 'page']);
  });

  it('asked for only after the page was parked, it still goes', () => {
    const { log, fsc, rec } = world();
    const r = rec({ parked: true, keys: false });
    fsc.parkedChanged(r);
    r.keys = true; fsc.parkedChanged(r);
    expect(log).toEqual(['main']);
  });

  it('is not pulled back to the page from a control he moved to', () => {
    const { log, fsc, rec } = world();
    const r = rec({ parked: true, keys: true });
    fsc.parkedChanged(r);
    r.parked = false; r.keys = true; fsc.parkedChanged(r);
    expect(log).toEqual(['main']);
  });

  it('is never taken from a page in a window of its own', () => {
    const { log, fsc, rec } = world();
    fsc.parkedChanged(rec({ fsMode: 'separate', parked: true, keys: true }));
    expect(log).toEqual([]);
  });
});
