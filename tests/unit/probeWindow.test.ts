// probeWindow.test.ts — a test run of the app shows no window unless it was
// asked for with his word (PARALLX_SHOW_WINDOW=1); his own runs always show.

import { describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

type Env = Record<string, string | undefined>;
const { hiddenRun, keepHidden } = createRequire(import.meta.url)('../../electron/probeWindow.cjs') as { hiddenRun(env: Env): boolean; keepHidden(app: EventEmitter, env: Env): void };

describe('a run of the app that may not show a window', () => {
  it('is every test run, unless it is asked to show', () => {
    expect(hiddenRun({ PARALLX_TEST_MODE: '1' })).toBe(true);
    expect(hiddenRun({ PARALLX_TEST_MODE: '1', PARALLX_SHOW_WINDOW: '1' })).toBe(false);
  });
  it('is never his own run, and is any run that asks to be hidden', () => {
    expect(hiddenRun({})).toBe(false);
    expect(hiddenRun({ PARALLX_HIDDEN_PROBE: '1' })).toBe(true);
  });
  it('refuses what would show one, full screen included, and leaves his own runs alone', () => {
    const asked = (env: Env) => {
      const calls: string[] = [];
      const win = Object.assign(new EventEmitter(), Object.fromEntries(['show', 'showInactive', 'maximize', 'setFullScreen', 'hide'].map((n) => [n, () => { calls.push(n); }])), { setFullScreenable: (on: boolean) => { calls.push(`fullScreenable ${on}`); } }) as EventEmitter & Record<string, () => void>;
      const app = new EventEmitter();
      keepHidden(app, env);
      app.emit('browser-window-created', {}, win);
      win.show(); win.showInactive(); win.maximize(); win.setFullScreen();
      win.emit('show');
      return calls;
    };
    expect(asked({ PARALLX_TEST_MODE: '1' })).toEqual(['fullScreenable false', 'hide']);
    expect(asked({})).toEqual(['show', 'showInactive', 'maximize', 'setFullScreen']);
  });
});
