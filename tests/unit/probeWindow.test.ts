// probeWindow.test.ts — a test run of the app shows no window unless it was
// asked for with his word (PARALLX_SHOW_WINDOW=1); his own runs always show.

import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const { hiddenRun } = createRequire(import.meta.url)('../../electron/probeWindow.cjs') as { hiddenRun(env: Record<string, string | undefined>): boolean };

describe('a run of the app that may not show a window', () => {
  it('is every test run, unless it is asked to show', () => {
    expect(hiddenRun({ PARALLX_TEST_MODE: '1' })).toBe(true);
    expect(hiddenRun({ PARALLX_TEST_MODE: '1', PARALLX_SHOW_WINDOW: '1' })).toBe(false);
  });
  it('is never his own run, and is any run that asks to be hidden', () => {
    expect(hiddenRun({})).toBe(false);
    expect(hiddenRun({ PARALLX_HIDDEN_PROBE: '1' })).toBe(true);
  });
});
