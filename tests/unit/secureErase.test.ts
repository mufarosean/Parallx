/**
 * The app's one line of erasing: what is erased is overwritten first, only the
 * file that was meant goes, and nothing waiting is forgotten.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require_ = createRequire(import.meta.url);
const cjsFs: typeof fs = require_('fs');
const { createSecureErase, overwriteTree, PASSES } = require_('../../electron/secureErase.cjs');
/** Something has this folder open: it cannot be renamed. */
function inUse(p: string) {
  const real = cjsFs.renameSync;
  vi.spyOn(cjsFs, 'renameSync').mockImplementation((a, b) => { if (a === p) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); real(a, b); });
}

let dir: string;
let journal: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erase-')); journal = path.join(dir, 'state', 'queue.json'); });
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });
const file = (name: string, text = 'SECRET') => { const p = path.join(dir, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };

/** What is in the folder, the line's own file apart. */
const left = (d = dir) => fs.readdirSync(d).filter((n) => n !== 'state').sort();

/** A stand-in for SDelete: always says it went well, as SDelete does. */
function program(act: (p: string) => void) {
  const calls: string[][] = [];
  const spawn = (_exe: string, args: string[]) => {
    calls.push(args);
    const child = Object.assign(new EventEmitter(), { pid: 1, unref() {} });
    setImmediate(() => { act(args[args.length - 1]); child.emit('exit', 0); });
    return child;
  };
  return { calls, spawn };
}
const OWN = /[0-9a-f]{12}\.erasing$/;
const make = (o: object = {}) => createSecureErase({ journal, program: () => null, passes: 2, retryMs: 20, ...o });

describe('secureErase', () => {
  it('overwrites as many times as Eraser did by default', () => { expect(PASSES).toBe(35); });

  it('changes the contents before the file goes', async () => {
    const p = file('a.txt', 'SECRET'.repeat(1000));
    let seen: Buffer | null = null;
    const real = cjsFs.promises.unlink;
    vi.spyOn(cjsFs.promises, 'unlink').mockImplementation(async (q) => { seen = fs.readFileSync(q); await real(q); });
    await overwriteTree(p, 1);
    expect(fs.existsSync(p)).toBe(false);
    expect([seen!.length, seen!.includes('SECRET')]).toEqual([6000, false]);
  });

  it('takes a folder whole, and never what a link in it leads to', async () => {
    file('gone/deep/a.txt'); file('gone/b.txt', '');
    const keep = file('outside/keep.txt', 'keep');
    fs.symlinkSync(path.dirname(keep), path.join(dir, 'gone', 'link'), 'junction');
    const e = make();
    expect(e.add(path.join(dir, 'gone'))).toBe(true);
    await e.settled();
    expect(fs.existsSync(path.join(dir, 'gone'))).toBe(false);
    expect(fs.readFileSync(keep, 'utf8')).toBe('keep');
  });

  it('frees the name at once: what is saved there next is another file', async () => {
    const p = file('a.txt');
    const e = make(); e.add(p);
    expect(fs.existsSync(p)).toBe(false);
    fs.writeFileSync(p, 'new work');
    await e.settled();
    expect([fs.readFileSync(p, 'utf8'), left()]).toEqual(['new work', ['a.txt']]);
  });

  it('gives SDelete one path, with -s only for a folder: -s with a file takes every file of that name below it', async () => {
    const sd = program((p) => fs.rmSync(p, { recursive: true }));
    const e = make({ program: () => 'sdelete64.exe', spawn: sd.spawn });
    const a = file('a.txt'); file('d/x.txt');
    e.add(a); e.add(path.join(dir, 'd'));
    await e.settled();
    expect(sd.calls.map((c) => [c.includes('-s'), c[c.indexOf('-p') + 1], c[c.length - 1]])).toEqual([[false, '2', expect.stringMatching(OWN)], [true, '2', expect.stringMatching(OWN)]]);
    expect(left()).toEqual([]);
  });

  it('does not believe SDelete: what is still on disk is overwritten here', async () => {
    const sd = program(() => { /* could not open it, and said it went well */ });
    const e = make({ program: () => 'sdelete64.exe', spawn: sd.spawn });
    const p = file('a.txt');
    e.add(p);
    await e.settled();
    expect([sd.calls.length, fs.existsSync(p), e.waiting()]).toEqual([1, false, 0]);
  });

  it('leaves another name of the same file whole, by itself and in a folder', async () => {
    const p = file('a.txt'); const q = file('d/b.txt', 'ALSO');
    fs.linkSync(p, path.join(dir, 'kept.txt')); fs.linkSync(q, path.join(dir, 'kept too.txt'));
    const e = make(); e.add(p); e.add(path.join(dir, 'd')); await e.settled();
    expect(left()).toEqual(['kept too.txt', 'kept.txt']);
    expect(['kept.txt', 'kept too.txt'].map((n) => fs.readFileSync(path.join(dir, n), 'utf8'))).toEqual(['SECRET', 'ALSO']);
  });

  it('keeps a job whose folder is away, and does it when it is back', async () => {
    const p = file('drive/a.txt');
    const first = make({ program: () => 'sdelete64.exe', spawn: () => Object.assign(new EventEmitter(), { pid: 1, unref() {} }) }); // never ends
    first.add(p); first.close();
    fs.mkdirSync(path.join(dir, 'else', 'where'), { recursive: true });
    const away = path.join(dir, 'else', 'where', 'drive');
    fs.renameSync(path.join(dir, 'drive'), away);
    const e = make(); e.resume(); await e.settled();
    expect([e.waiting(), fs.existsSync(journal)]).toEqual([1, true]);
    fs.renameSync(away, path.join(dir, 'drive'));
    for (let i = 0; i < 200 && e.waiting(); i++) await new Promise((r) => setTimeout(r, 10));
    expect(fs.readdirSync(path.join(dir, 'drive'))).toEqual([]);
  });

  it('takes what is in a folder it cannot rename, and never what is saved there afterwards', async () => {
    file('d/old.txt'); file('d/sub/older.txt');
    const d = path.join(dir, 'd');
    inUse(d);
    const e = make(); expect(e.add(d)).toBe(true);
    file('d/new.txt', 'new work');
    vi.restoreAllMocks();
    await e.settled();
    expect(left(d)).toEqual(['new.txt']);
  });

  it('holds a folder back while a link in it cannot be taken out', async () => {
    const kept = file('kept.txt'); file('d/x.txt');
    fs.linkSync(kept, path.join(dir, 'd', 'link.txt'));
    const real = cjsFs.unlinkSync;
    vi.spyOn(cjsFs, 'unlinkSync').mockImplementation((p) => { if (String(p).endsWith('link.txt')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); real(p); });
    const e = make({ retryMs: 60_000 }); e.add(path.join(dir, 'd')); await e.settled();
    expect([e.waiting(), fs.readFileSync(kept, 'utf8')]).toEqual([1, 'SECRET']);
    await new Promise((r) => setImmediate(r));
    vi.restoreAllMocks();
    const again = make(); again.resume(); await again.settled();
    expect([left(), fs.readFileSync(kept, 'utf8')]).toEqual([['kept.txt'], 'SECRET']);
  });

  it('erases a file whose id changes with its name, as on a camera card', async () => {
    const p = file('a.txt');
    const real = cjsFs.lstatSync;
    vi.spyOn(cjsFs, 'lstatSync').mockImplementation(((q: string, o: object) => { const st = real(q, o) as unknown as { ino: bigint }; if (o && String(q).endsWith('.erasing')) st.ino += 1n; return st; }) as never);
    const e = make(); e.add(p); await e.settled();
    expect(left()).toEqual([]);
  });

  it('waits for its own drive when another has the letter', async () => {
    file('card/a.txt');
    const first = make({ program: () => 'sdelete64.exe', spawn: () => Object.assign(new EventEmitter(), { pid: 1, unref() {} }) }); // never ends
    first.add(path.join(dir, 'card', 'a.txt')); first.close();
    const held = JSON.parse(fs.readFileSync(journal, 'utf8'));
    held.jobs[0].id = held.jobs[0].id.replace(/^\d+/, '1'); held.jobs[0].path = path.join(dir, 'card', 'other.erasing');
    fs.writeFileSync(journal, JSON.stringify(held));
    const e = make({ retryMs: 60_000 }); e.resume(); await e.settled();
    expect(e.waiting()).toBe(1);
  });

  it('finds a file again when its folder was renamed while it waited', async () => {
    file('trip/a.txt');
    const first = make({ program: () => 'sdelete64.exe', spawn: () => Object.assign(new EventEmitter(), { pid: 1, unref() {} }) }); // never ends
    first.add(path.join(dir, 'trip', 'a.txt')); first.close();
    fs.renameSync(path.join(dir, 'trip'), path.join(dir, 'Trip 2026'));
    const e = make(); e.resume(); await e.settled();
    expect([e.waiting(), left(path.join(dir, 'Trip 2026'))]).toEqual([0, []]);
  });

  it.each([['', false], [' on a drive without second names', true]])('replaces a file and erases what it held%s', async (_n, fat) => {
    if (fat) vi.spyOn(cjsFs, 'linkSync').mockImplementation(() => { throw Object.assign(new Error('no links'), { code: 'EPERM' }); });
    const old = file('photo.jpg', 'THE ORIGINAL'); const next = file('photo.saving-1.jpg', 'the edit');
    const seen: string[] = [];
    const real = cjsFs.promises.unlink;
    vi.spyOn(cjsFs.promises, 'unlink').mockImplementation(async (q) => { seen.push(fs.readFileSync(q, 'latin1')); await real(q); });
    const e = make(); e.replace(next, old);
    expect(fs.readFileSync(old, 'utf8')).toBe('the edit');
    await e.settled();
    expect([seen.length, seen[0].length, seen[0].includes('ORIGINAL')]).toEqual([1, 12, false]);
    expect([fs.readFileSync(old, 'utf8'), left()]).toEqual(['the edit', ['photo.jpg']]);
  });

  it.each([[false], [true]])('leaves the original whole when it cannot be replaced (no second names: %s)', async (fat) => {
    if (fat) vi.spyOn(cjsFs, 'linkSync').mockImplementation(() => { throw new Error('no links'); });
    const old = file('photo.jpg', 'THE ORIGINAL'); const next = file('photo.saving-1.jpg', 'the edit');
    inUse(next);
    const e = make();
    expect(() => e.replace(next, old)).toThrow('busy');
    await e.settled();
    expect([fs.readFileSync(old, 'utf8'), left()]).toEqual(['THE ORIGINAL', ['photo.jpg', 'photo.saving-1.jpg']]);
  });

  it('refuses a whole drive and a path with nothing there', () => {
    const e = make();
    expect(e.add(path.parse(dir).root)).toBe(false);
    expect(e.add(path.join(dir, 'nope'))).toBe(false);
  });

  it('finishes at a later start what was cut off, whatever happens in between', async () => {
    const a = file('a.txt'); const b = file('b.txt'); const c = file('c.txt');
    const first = make({ program: () => 'sdelete64.exe', spawn: () => Object.assign(new EventEmitter(), { pid: 1, unref() {} }) }); // never ends
    first.add(a); first.add(b); first.close();
    expect(JSON.parse(fs.readFileSync(journal, 'utf8')).jobs).toHaveLength(2);
    make().close();                    // started and closed at once
    const second = make(); second.add(c); // erases something before it looks at what was left
    await second.settled();
    await new Promise((r) => setImmediate(r));
    expect(left()).toEqual([]);
    expect(fs.existsSync(journal)).toBe(false);
  });

  it('hands over everything waiting when the app closes, and the last folder with it', () => {
    const calls: string[][] = [];
    const spawn = (_e: string, args: string[]) => { calls.push(args.slice(args.indexOf('-p') + 2)); return Object.assign(new EventEmitter(), { pid: 1, unref() {} }); };
    const e = make({ program: () => 'sdelete64.exe', spawn });
    const a = file('a.txt'); const b = file('b.txt'); file('last/x');
    e.add(a); e.add(b);
    expect(calls).toEqual([[expect.stringMatching(OWN)]]);
    const onIt = calls.pop()![0];
    e.close(path.join(dir, 'last'));
    // Not the one it is on already.
    expect(calls).toEqual([[expect.stringMatching(OWN)], ['-s', path.join(dir, 'last')]]);
    expect(calls[0][0]).not.toBe(onIt);
  });
});
