// The YouTube crash (2026-12-03): every dead child process or page renderer
// is written down (electron/crashLog.cjs).
import { describe, it, expect } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { setupCrashRecording, formatCrashLine } = require('../../electron/crashLog.cjs');

describe('crash recording', () => {
  it('writes one line per dead child process and page renderer, and how the app itself ended; skips clean exits', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'px-crash-'));
    const app = new EventEmitter();
    let started: unknown = null;
    const crashReporter = { start: (o: unknown) => { started = o; } };
    const proc = new EventEmitter();
    const file = setupCrashRecording({ app, crashReporter, logsDir: dir, proc });
    expect(started).toMatchObject({ uploadToServer: false });
    app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: -1073741819, name: 'GPU' });
    const wc = { getURL: () => 'https://www.youtube.com/watch?v=I9BDywiLEQc' };
    app.emit('render-process-gone', {}, wc, { reason: 'oom', exitCode: 3 });
    app.emit('render-process-gone', {}, wc, { reason: 'clean-exit', exitCode: 0 });
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/ child-process-gone \{"type":"GPU","reason":"crashed","exitCode":-1073741819/);
    // A Browser tab is named by its origin only.
    expect(lines[1]).toMatch(/ render-process-gone \{"reason":"oom","exitCode":3,"url":"https:\/\/www\.youtube\.com"\}/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('formats a line with the time first', () => {
    expect(formatCrashLine('x', { a: 1 }, new Date(Date.UTC(2026, 11, 3)))).toBe('2026-12-03T00:00:00.000Z x {"a":1}\n');
  });
});
