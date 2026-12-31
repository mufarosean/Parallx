// electron/programs.cjs: a tool's own copy of a program (ffmpeg), fetched once
// from a pinned address, kept only when it is the file that was asked for.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { createPrograms, checkProgram } = createRequire(import.meta.url)('../../electron/programs.cjs');
const hosts = new Set(['github.com']);
const spec = { id: 'ffmpeg', url: 'https://github.com/x/y.zip', bytes: 5, sha256: 'a'.repeat(64), files: { 'ffmpeg.exe': 'build/bin/ffmpeg.exe' } };
let base = '';
beforeEach(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'programs-')); });
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

const unpack = async (_f: string, args: string[]) => {
  const to = args[args.indexOf('-C') + 1];
  fs.mkdirSync(path.join(to, 'build/bin'), { recursive: true });
  fs.writeFileSync(path.join(to, 'build/bin/ffmpeg.exe'), 'program');
  return { code: 0 };
};
const make = (over: Record<string, unknown> = {}) => createPrograms({ base, hosts, download: vi.fn(async (_u: string, to: string) => fs.writeFileSync(to, 'zip')), run: vi.fn(unpack), ...over });

describe('a tool\'s own program', () => {
  it('refuses what is not pinned, not from an allowed host, or reaches outside', () => {
    expect(checkProgram(spec, hosts).error).toBeUndefined();
    for (const bad of [{ url: 'http://github.com/x' }, { url: 'https://evil.example/x' }, { sha256: '' }, { bytes: 0 }, { id: '../x' }, { files: {} }, { files: { 'a.exe': '../a.exe' } }, { files: { '../a.exe': 'a.exe' } }]) {
      expect(checkProgram({ ...spec, ...bad }, hosts).error, JSON.stringify(bad)).toBeTruthy();
    }
  });

  it('is fetched once, however many ask, and again only for another release', async () => {
    const download = vi.fn(async (_u: string, to: string) => fs.writeFileSync(to, 'zip'));
    const ensure = make({ download });
    const [a] = await Promise.all([ensure(spec), ensure(spec)]);
    expect(a).toEqual({ ok: true, dir: path.join(base, 'ffmpeg') });
    expect(fs.readFileSync(path.join(base, 'ffmpeg', 'ffmpeg.exe'), 'utf8')).toBe('program');
    await ensure(spec);
    expect(download).toHaveBeenCalledTimes(1);
    await ensure({ ...spec, sha256: 'b'.repeat(64) });
    expect(download).toHaveBeenCalledTimes(2);
  });

  it('leaves nothing behind when the download is not the right file', async () => {
    const r = await make({ download: async () => { throw new Error('its SHA-256 differs'); } })(spec);
    expect(r).toEqual({ ok: false, error: 'its SHA-256 differs' });
    expect(fs.existsSync(path.join(base, 'ffmpeg'))).toBe(false);
    expect(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('program-'))).toEqual([]);
  });

  it('fetches nothing in a sealed workspace or a test run', async () => {
    const download = vi.fn();
    expect((await make({ download, isSealed: () => true })(spec)).ok).toBe(false);
    expect((await make({ download, mayFetch: false })(spec)).ok).toBe(false);
    expect(download).not.toHaveBeenCalled();
  });
});
