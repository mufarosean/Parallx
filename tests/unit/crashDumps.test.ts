// electron/crashDumps.cjs: Windows' memory copies of a crash are erased when
// the program was Parallx's, and left alone when it was anyone else's.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { setupCrashDumps } = createRequire(import.meta.url)('../../electron/crashDumps.cjs');
let root = '';
let dir = '';
let app = '';
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'crash-copies-'));
  dir = path.join(root, 'CrashDumps'); app = path.join(root, 'App');
  fs.mkdirSync(dir); fs.mkdirSync(path.join(app, 'data', 'crash-dumps', 'reports'), { recursive: true });
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

/** A small minidump: one module, an access violation inside it, then `memory`. */
function dump(program: string, memory = Buffer.alloc(0)): Buffer {
  const name = Buffer.from(program, 'utf16le');
  const b = Buffer.alloc(400);
  b.write('MDMP', 0, 'latin1'); b.writeUInt32LE(2, 8); b.writeUInt32LE(32, 12);
  b.writeUInt32LE(4, 32); b.writeUInt32LE(112, 36); b.writeUInt32LE(100, 40);     // modules at 100
  b.writeUInt32LE(6, 44); b.writeUInt32LE(168, 48); b.writeUInt32LE(220, 52);     // exception at 220
  b.writeUInt32LE(1, 100); b.writeBigUInt64LE(0x7ff0n, 104); b.writeUInt32LE(0x1000, 112); b.writeUInt32LE(400, 124);
  b.writeUInt32LE(0xc0000005, 228); b.writeBigUInt64LE(0x7ff8n, 244);
  const len = Buffer.alloc(4); len.writeUInt32LE(name.length);
  return Buffer.concat([b, len, name, memory]);
}
const put = (name: string, body: Buffer | string) => fs.writeFileSync(path.join(dir, name), body);
const sweep = async (erase = async () => false) => {
  const log: unknown[] = [];
  await setupCrashDumps({ dir, ownDir: path.join(app, 'data', 'crash-dumps'), roots: [app], erase, log: (event: string, d: object) => log.push([event, d]) }).sweep();
  return log;
};

describe('memory copies of a crash', () => {
  it('erases ours and writes the cause down', async () => {
    put('python.exe.12.dmp', dump(path.join(app, 'data', 'python.exe')));
    expect(await sweep()).toEqual([['crash-copy-erased', { program: 'python.exe', code: '0xc0000005', where: 'python.exe', file: 'python.exe.12.dmp' }]]);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('knows a workspace\'s Python by what only Parallx puts in its environment, wherever in the file that is', async () => {
    const mark = Buffer.from('PARALLX_WORKSPACE=A:\\w', 'utf16le');
    const at = 4 * 1024 * 1024 - 430; // across the edge of two reads
    put('python.exe(1).13.dmp', dump('C:\\Python\\python.exe', Buffer.concat([Buffer.alloc(at), mark])));
    await sweep();
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('never touches another program\'s, one still being written, or a file it cannot read', async () => {
    put('python.exe.14.dmp', dump('C:\\Python\\python.exe'));
    put('python.exe.15.dmp', dump(`${app}-other\\python.exe`));
    put('StreamDeck.exe.16.dmp', dump(path.join(app, 'python.exe')));
    put('python.exe.17.dmp', '');
    expect(await sweep()).toEqual([]);
    expect(fs.readdirSync(dir)).toHaveLength(4);
  });

  it('hands it over to be erased once', async () => {
    put('electron.exe.18.dmp', dump(path.join(app, 'electron.exe')));
    const handed: string[] = [];
    const copies = setupCrashDumps({ dir, ownDir: app, roots: [app], erase: async (p: string) => { handed.push(path.basename(p)); return true; }, log: () => {} });
    await copies.sweep(); await copies.sweep();
    expect(handed).toEqual(['electron.exe.18.dmp']);
  });

  it('keeps the app\'s own small records for two weeks', async () => {
    const reports = path.join(app, 'data', 'crash-dumps', 'reports');
    fs.writeFileSync(path.join(reports, 'new.dmp'), 'x'); fs.writeFileSync(path.join(reports, 'old.dmp'), 'x');
    const old = Date.now() / 1000 - 15 * 86_400;
    fs.utimesSync(path.join(reports, 'old.dmp'), old, old);
    await sweep();
    expect(fs.readdirSync(reports)).toEqual(['new.dmp']);
  });
});
