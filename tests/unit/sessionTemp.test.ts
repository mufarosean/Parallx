// electron/sessionTemp.cjs: a run's temporary files are in one folder of the
// app's, gone when it closes, and what a crashed run left goes at the next start.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cjsFs = createRequire(import.meta.url)('node:fs') as typeof fs;
const { setupSessionTemp } = createRequire(import.meta.url)('../../electron/sessionTemp.cjs');
let appRoot = '';
let base = '';
const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
beforeEach(() => { appRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'session-temp-')); base = path.join(appRoot, 'data', 'tmp'); });
afterEach(() => fs.rmSync(appRoot, { recursive: true, force: true }));

const start = (over: Record<string, unknown> = {}) => {
  const env: Record<string, string | undefined> = { TEMP: 'C:\\sys', TMP: 'C:\\sys', PATH: 'p' };
  return { env, temp: setupSessionTemp({ appRoot, env, now: NOW, pid: 10, bootedAt: NOW - DAY, alive: (p: number) => p === 77, ...over }) };
};
const leave = (name: string, text = 'fragment') => { fs.mkdirSync(path.join(base, name), { recursive: true }); if (text) fs.writeFileSync(path.join(base, name, 'a.tmp'), text); };

describe('the run\'s temp folder', () => {
  it('is where TEMP points, for the app and what it starts', () => {
    const { env, temp } = start();
    expect(temp.dir).toBe(path.join(base, `session-10-${NOW}`));
    expect([env.TEMP, env.TMP, env.TMPDIR]).toEqual([temp.dir, temp.dir, temp.dir]);
    expect(temp.systemEnv()).toEqual({ TEMP: 'C:\\sys', TMP: 'C:\\sys', PATH: 'p' });
  });

  it('goes with everything in it when the app closes', () => {
    const { temp } = start();
    fs.writeFileSync(path.join(temp.dir, 'half a picture.tmp'), 'x');
    temp.close();
    expect(fs.existsSync(temp.dir)).toBe(false);
  });

  it('goes at close but for a file still in use, which does not keep the rest', () => {
    const { temp } = start();
    for (const n of ['a.tmp', 'busy.tmp', 'z.tmp']) fs.writeFileSync(path.join(temp.dir, n), 'x');
    const real = fs.rmSync;
    const spy = vi.spyOn(cjsFs, 'rmSync').mockImplementation((p: fs.PathLike, o?: fs.RmOptions) => { if (String(p).endsWith('busy.tmp')) throw new Error('EPERM'); real(p, o); });
    temp.close();
    spy.mockRestore();
    expect(fs.readdirSync(temp.dir)).toEqual(['busy.tmp']);
  });

  it('is handed to Eraser at close, but an empty one is simply removed', () => {
    const handed: string[] = [];
    const eraseAtClose = (p: string) => { handed.push(p); return true; };
    const a = start({ eraseAtClose }).temp;
    fs.mkdirSync(path.join(a.dir, '_norton_')); // security software leaves an empty folder in it
    a.close();
    expect([handed, fs.existsSync(a.dir)]).toEqual([[], false]);
    const b = start({ eraseAtClose }).temp;
    fs.writeFileSync(path.join(b.dir, 'x'), 'x');
    b.close();
    expect(handed).toEqual([b.dir]);
  });

  it('clears what a crashed run left, and never a run still going', async () => {
    leave(`session-5-${NOW - 1000}`);            // its program is gone
    leave(`session-77-${NOW - 1000}`);           // still going
    leave(`session-77-${NOW - 2 * DAY}`);        // the number was reused after a restart
    leave('node-compile-cache');                 // from before there were session folders
    const { temp } = start();
    expect(await temp.sweep()).toBe(3);
    expect(fs.readdirSync(base).sort()).toEqual([path.basename(temp.dir), `session-77-${NOW - 1000}`].sort());
  });

  it('hands leftovers to Eraser when there is one, and deletes them when it does not take them', async () => {
    leave('session-5-1'); leave('session-6-1', '');
    const handed: string[] = [];
    await start({ erase: async (p: string) => { handed.push(path.basename(p)); return true; } }).temp.sweep();
    expect(handed).toEqual(['session-5-1']);
    expect(fs.existsSync(path.join(base, 'session-6-1'))).toBe(false);
  });

  it('does not take the folder of the run that restarted it for the system\'s', () => {
    const old = path.join(base, 'session-9-1');
    const env: Record<string, string | undefined> = { TEMP: old, TMP: old, TMPDIR: old, LOCALAPPDATA: path.join(appRoot, 'local') };
    const { temp } = start({ env });
    const usual = path.join(appRoot, 'local', 'Temp');
    expect(temp.systemEnv()).toEqual({ TEMP: usual, TMP: usual, LOCALAPPDATA: path.join(appRoot, 'local') });
  });

  it('gives another program the system\'s temp folder, and takes it back even when opening fails', async () => {
    const { env, temp } = start();
    const seen: unknown[] = [];
    const shell = { openPath: async () => { seen.push(env.TEMP, env.TMPDIR); return ''; }, openExternal: async () => { seen.push(env.TEMP); throw new Error('no'); } };
    temp.wrapShell(shell);
    await Promise.all([shell.openPath(), shell.openExternal().catch(() => {})]);
    expect(seen).toEqual(['C:\\sys', undefined, 'C:\\sys']);
    expect(env.TEMP).toBe(temp.dir);
  });
});
