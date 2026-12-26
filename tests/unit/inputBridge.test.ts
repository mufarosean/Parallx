// inputBridge.test.ts — real input goes to the window that asked, and nowhere else (electron/inputBridge.cjs).
import { describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
const { setupInputBridge } = createRequire(import.meta.url)('../../electron/inputBridge.cjs');

function rig() {
  const mainFrame = {}; const sent: Record<string, unknown>[] = [];
  const wc = { mainFrame, focus: vi.fn(), getZoomFactor: () => 1.5, sendInputEvent: (e: Record<string, unknown>) => sent.push(e), insertText: vi.fn(async () => {}) };
  const handlers = new Map<string, (...a: unknown[]) => Promise<unknown>>();
  setupInputBridge({ handle: (c: string, f: never) => handlers.set(c, f) }, { getMainWindow: () => ({ isDestroyed: () => false, webContents: wc }) });
  return { wc, sent, mine: { sender: wc, senderFrame: mainFrame }, call: (c: string, ...a: unknown[]) => handlers.get(c)!(...a) };
}

describe('inputBridge', () => {
  it('presses where the page says, at the page\'s zoom', async () => {
    const r = rig(); await r.call('input:press', r.mine, { x: 10, y: 20 }, { button: 'right' });
    expect(r.sent.map((e) => [e.type, e.x, e.y, e.button])).toEqual([['mouseMove', 15, 30, undefined], ['mouseDown', 15, 30, 'right'], ['mouseUp', 15, 30, 'right']]);
  });
  it('refuses another window, and a page inside the window', async () => {
    const r = rig();
    await expect(r.call('input:press', { sender: {}, senderFrame: {} }, { x: 1, y: 1 })).rejects.toThrow(/only to the window/);
    await expect(r.call('input:text', { sender: r.wc, senderFrame: {} }, 'x')).rejects.toThrow(/only to the window/);
    expect(r.sent).toEqual([]); expect(r.wc.insertText).not.toHaveBeenCalled();
  });
  it('refuses a key it does not know and a place that is none', async () => {
    const r = rig();
    await expect(r.call('input:key', r.mine, 'F12')).rejects.toThrow(/Not a key/);
    await expect(r.call('input:press', r.mine, { x: NaN, y: 1 })).rejects.toThrow(/needs a place/);
    expect(r.sent).toEqual([]);
  });
});
