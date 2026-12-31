// crashDumps.cjs — the memory copies Windows makes when a program crashes.
//
// When any program crashes, Windows may save a copy of its memory to
// %LOCALAPPDATA%\CrashDumps: up to 700 MB for the document reader, with parts
// of the document it was reading. For Parallx and the
// programs it starts, the cause is written to crashes.log and the copy is
// erased, as soon as Windows has finished writing it. Another program's
// copies are never touched.
//
// Whose a copy is, is read from the copy: the program's own path is inside
// the app, or its environment carries the names only Parallx sets.
'use strict';
const fs = require('fs');
const path = require('path');

/** Programs Parallx runs. A name only makes a file worth looking into; what is inside decides. */
const NAME_RE = /^(python|pythonw|electron|parallx|ffmpeg|ffprobe|magick)\.exe(\(\d+\))?\.\d+\.dmp$/i;
const MARKERS = ['PARALLX_RUNTIME_FILES=', 'PARALLX_WORKSPACE='].map((s) => Buffer.from(s, 'utf16le'));
const CHUNK = 4 * 1024 * 1024;
const OWN_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const STREAM_MODULES = 4;
const STREAM_EXCEPTION = 6;

/** The program's path, the exception's code, and the module it happened in; null when the file is not a finished dump. */
async function readDump(file) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const at = async (pos, len) => { const b = Buffer.alloc(len); const { bytesRead } = await fh.read(b, 0, len, pos); return bytesRead === len ? b : null; };
    const head = await at(0, 32);
    if (!head || head.toString('latin1', 0, 4) !== 'MDMP') return null;
    const count = head.readUInt32LE(8);
    const dirs = await at(head.readUInt32LE(12), Math.min(count, 64) * 12);
    if (!dirs) return null;
    const streams = new Map();
    for (let i = 0; i + 12 <= dirs.length; i += 12) streams.set(dirs.readUInt32LE(i), dirs.readUInt32LE(i + 8));
    if (!streams.has(STREAM_MODULES)) return null;
    const modules = [];
    const n = await at(streams.get(STREAM_MODULES), 4);
    const table = n && await at(streams.get(STREAM_MODULES) + 4, Math.min(n.readUInt32LE(0), 2000) * 108);
    if (!table) return null;
    for (let i = 0; i < table.length; i += 108) modules.push({ base: table.readBigUInt64LE(i), size: BigInt(table.readUInt32LE(i + 8)), nameAt: table.readUInt32LE(i + 20) });
    const nameOf = async (m) => { const l = await at(m.nameAt, 4); const s = l && await at(m.nameAt + 4, Math.min(l.readUInt32LE(0), 4096)); return s ? s.toString('utf16le') : ''; };
    const out = { program: modules.length ? await nameOf(modules[0]) : '', code: '', where: '' };
    const ex = streams.has(STREAM_EXCEPTION) && await at(streams.get(STREAM_EXCEPTION), 32);
    if (ex) {
      out.code = `0x${ex.readUInt32LE(8).toString(16).padStart(8, '0')}`;
      const address = ex.readBigUInt64LE(24);
      const m = modules.find((x) => address >= x.base && address < x.base + x.size);
      if (m) out.where = path.win32.basename(await nameOf(m));
    }
    return out;
  } finally { await fh.close(); }
}

/** Does the file hold one of the names only Parallx puts in an environment? Read in pieces: a copy can be 700 MB. */
async function carriesOurMark(file) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const keep = Math.max(...MARKERS.map((m) => m.length));
    const buf = Buffer.alloc(CHUNK + keep);
    let held = 0;
    for (;;) {
      const { bytesRead } = await fh.read(buf, held, CHUNK, null);
      if (!bytesRead) return false;
      const seen = buf.subarray(0, held + bytesRead);
      if (MARKERS.some((m) => seen.includes(m))) return true;
      held = Math.min(keep, seen.length);
      buf.copy(buf, 0, seen.length - held, seen.length);
    }
  } finally { await fh.close(); }
}

const inside = (p, root) => path.resolve(p).toLowerCase().startsWith(path.resolve(root).toLowerCase() + path.sep);

/**
 * @param {{ dir: string, ownDir: string, roots: string[], erase: (p: string, isDir: boolean) => Promise<boolean>, log: (event: string, details: object) => void }} opts
 *   dir: where Windows writes them. ownDir: the app's own small crash records, kept 14 days.
 *   roots: the folders whose programs are Parallx's.
 */
function setupCrashDumps(opts) {
  const remove = async (file) => { if (!(await opts.erase(file, false))) await fs.promises.rm(file, { force: true }); };
  const handed = new Set(); // given to Eraser, which removes it in its own time
  let running = null;
  async function sweepOnce() {
    let names = [];
    try { names = (await fs.promises.readdir(opts.dir)).filter((n) => NAME_RE.test(n)); } catch { /* no folder: nothing has crashed */ }
    for (const name of names) {
      const file = path.join(opts.dir, name);
      if (handed.has(file)) continue;
      try {
        const dump = await readDump(file);
        if (!dump) continue; // still being written, or not a dump
        if (!(opts.roots.some((r) => dump.program && inside(dump.program, r)) || await carriesOurMark(file))) continue;
        opts.log('crash-copy-erased', { program: path.win32.basename(dump.program), code: dump.code, where: dump.where, file: name });
        handed.add(file);
        await remove(file);
      } catch { handed.delete(file); /* Windows still has it: the next look takes it */ }
    }
    const reports = path.join(opts.ownDir, 'reports');
    let own = [];
    try { own = await fs.promises.readdir(reports); } catch { /* none yet */ }
    for (const name of own) {
      const file = path.join(reports, name);
      try { if (name.endsWith('.dmp') && Date.now() - (await fs.promises.stat(file)).mtimeMs > OWN_KEEP_MS) await remove(file); } catch { /* gone */ }
    }
  }
  const sweep = () => (running ??= sweepOnce().finally(() => { running = null; }));
  return {
    sweep,
    /** Look again ten seconds after the folder last changed: a large copy takes a moment to write. */
    watch(settleMs = 10_000) {
      let timer = null;
      try {
        const w = fs.watch(opts.dir, { persistent: false }, () => {
          clearTimeout(timer);
          timer = setTimeout(() => { void sweep(); }, settleMs);
          if (timer.unref) timer.unref();
        });
        w.on('error', () => w.close());
        return () => { clearTimeout(timer); w.close(); };
      } catch { return () => {}; }
    },
  };
}

module.exports = { setupCrashDumps, _internals: { readDump, carriesOurMark, NAME_RE } };
