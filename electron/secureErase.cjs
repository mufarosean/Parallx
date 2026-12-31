// secureErase.cjs: overwrite a file or folder, then remove it.
//
// One line of work for the whole app. Each path is overwritten PASSES times by
// Microsoft's SDelete, which has no window, no notification and no service. Two
// things about SDelete shape this file: it reports success also when it could
// not open a file, so the disk is asked afterwards; and it cannot open a path
// longer than Windows' old limit. What it leaves, and everything while it is
// not here, is overwritten by this file the same number of times.
//
// What joins the line gets a name of its own at once (<random>.erasing, beside
// where it was). So its old name is free, and whatever is saved there later is
// never touched. The line is kept on disk, so a job a shutdown cut off, or one
// on a drive that is not connected, is finished when it can be.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

/** As many as Gutmann's method, Eraser's default: his bar for how strong this has to be. */
const PASSES = 35;
const CHUNK = 4 * 1024 * 1024;
const RETRY_MS = 30_000;
/** Windows takes 32,767 characters of command line. */
const LINE_BUDGET = 30_000;

/** SDelete 2.06, from Microsoft. Kept in <app data>/programs/sdelete (programs.cjs). */
const SDELETE = Object.freeze({
  id: 'sdelete',
  url: 'https://download.sysinternals.com/files/SDelete.zip',
  bytes: 336182,
  sha256: 'c6b2518d217c8619f11543d59ed014d57c0afacafef453af56db9daf287edede',
  files: { 'sdelete64.exe': 'sdelete64.exe' },
});

const CLAIMED = '.erasing';

const keyOf = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
const isRoot = (p) => path.parse(path.resolve(p)).root === path.resolve(p);

const idOf = (st) => `${st.dev}:${st.ino}:${st.birthtimeNs}`;
const driveOf = (id) => id.slice(0, id.indexOf(':'));
/** The id of the folder something is in, or ''. */
function folderId(p) { try { return idOf(fs.statSync(path.dirname(p), { bigint: true })); } catch { return ''; } }

/**
 * What is at this path: the thing itself, 'gone', or 'unknown' when it cannot
 * be said (its drive is not connected or another has its letter, the folder is
 * away, no access). The id stays with a file through overwriting.
 */
function look(p, drive) {
  try {
    const st = fs.lstatSync(p, { bigint: true });
    if (drive && String(st.dev) !== drive) return 'unknown';
    return { id: idOf(st), isDir: st.isDirectory(), isLink: st.isSymbolicLink(), names: Number(st.nlink) };
  } catch (err) {
    const folder = folderId(p);
    return err.code === 'ENOENT' && folder && (!drive || driveOf(folder) === drive) ? 'gone' : 'unknown';
  }
}

/**
 * Take links out of a folder that is about to be erased. A file kept under
 * another name too would be ruined there by an overwrite, so only this name
 * goes; where both names are in the folder, the last one is overwritten.
 * False when one could not be taken out: the folder must wait.
 */
function dropLinks(dir) {
  let all = true;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    try {
      const st = fs.lstatSync(p);
      if (st.isSymbolicLink() || (st.isFile() && st.nlink > 1)) fs.unlinkSync(p);
      else if (st.isDirectory() && !dropLinks(p)) all = false;
    } catch (err) { if (err.code !== 'ENOENT') all = false; }
  }
  return all;
}
const freeOfLinks = (dir) => { try { return dropLinks(dir); } catch { return false; } };

/** Overwrite one file with random bytes, give it a name that says nothing, and remove it. Throws when it is in use. */
async function overwriteFile(file, passes) {
  await fsp.chmod(file, 0o666).catch(() => {});
  const fh = await fsp.open(file, 'r+');
  try {
    const { size, nlink } = await fh.stat();
    if (nlink > 1) passes = 0; // kept under another name too: only this one goes
    const chunk = Buffer.allocUnsafe(Math.max(1, Math.min(size, CHUNK)));
    for (let pass = 0; pass < passes; pass++) {
      for (let at = 0; at < size;) {
        crypto.randomFillSync(chunk);
        const { bytesWritten } = await fh.write(chunk, 0, Math.min(chunk.length, size - at), at);
        at += bytesWritten;
      }
      await fh.sync();
    }
  } finally { await fh.close(); }
  let last = file;
  const blank = path.join(path.dirname(file), crypto.randomBytes(6).toString('hex'));
  try { await fsp.rename(file, blank); last = blank; } catch { /* the name stays; the contents are gone */ }
  await fsp.unlink(last);
}

/** The same for everything under a path. A link is removed, never followed. What is in use is left, the rest goes. */
async function overwriteTree(target, passes) {
  const st = await fsp.lstat(target);
  if (st.isSymbolicLink()) { await fsp.unlink(target); return; }
  if (!st.isDirectory()) { await overwriteFile(target, passes); return; }
  let failed = null;
  for (const name of await fsp.readdir(target)) {
    try { await overwriteTree(path.join(target, name), passes); } catch (err) { failed = err; }
  }
  if (failed) throw failed;
  await fsp.rmdir(target);
}

/**
 * @param {{ journal: string, program: () => string | null, spawn?: Function, passes?: number, retryMs?: number }} opts
 *   journal: the file the line is kept in. program: SDelete's path when it is here.
 */
function createSecureErase(opts) {
  const passes = opts.passes || PASSES;
  const spawn = opts.spawn || require('child_process').spawn;
  /** @typedef {{ path: string, id: string, isDir: boolean, folder: string }} Job  folder: the id of the folder it is in */
  /** @type {Map<string, Job>} */
  const line = new Map();
  let loaded = false;
  let working = null;
  let withProgram = null; // the job SDelete is on now
  let retryTimer = null;
  let saveQueued = false;
  let closed = false;

  /** What earlier runs left waiting. Read before the first change, so nothing written there is lost. */
  function load() {
    if (loaded) return;
    loaded = true;
    let jobs = [];
    try { jobs = JSON.parse(fs.readFileSync(opts.journal, 'utf8')).jobs; } catch { return; }
    for (const j of Array.isArray(jobs) ? jobs : []) {
      if (!j || typeof j.path !== 'string' || typeof j.id !== 'string' || isRoot(j.path)) continue;
      line.set(keyOf(j.path), { path: j.path, id: j.id, isDir: j.isDir === true, folder: String(j.folder || '') });
    }
  }
  function save() {
    saveQueued = false;
    try {
      if (!line.size) { fs.rmSync(opts.journal, { force: true }); return; }
      fs.mkdirSync(path.dirname(opts.journal), { recursive: true });
      fs.writeFileSync(`${opts.journal}.new`, JSON.stringify({ version: 1, jobs: [...line.values()] }));
      fs.renameSync(`${opts.journal}.new`, opts.journal);
    } catch { /* the erase itself does not depend on it */ }
  }
  const saveSoon = () => { if (!saveQueued) { saveQueued = true; setImmediate(() => { if (saveQueued) save(); }); } };

  // Detached: it finishes what it is on when Parallx closes. No console, so no window.
  const start = (exe, paths, isDir) => spawn(exe, ['-accepteula', '-nobanner', '-q', '-r', '-p', String(passes), ...(isDir ? ['-s'] : []), ...paths], { detached: true, windowsHide: true, stdio: 'ignore' });
  const runProgram = (exe, job) => new Promise((resolve) => {
    let child;
    try { child = start(exe, [job.path], job.isDir); } catch { resolve(); return; }
    child.once('error', () => resolve());
    child.once('exit', () => resolve());
    if (child.unref) child.unref();
  });

  function moveJob(job, to) {
    if (line.get(keyOf(job.path)) === job) { line.delete(keyOf(job.path)); line.set(keyOf(to), job); }
    job.path = to;
    saveSoon();
  }
  /** Give the thing its own name. False when it is in use and cannot have one yet. */
  function claim(job) {
    if (job.path.endsWith(CLAIMED)) return true;
    const own = path.join(path.dirname(job.path), crypto.randomBytes(6).toString('hex') + CLAIMED);
    try { fs.renameSync(job.path, own); } catch { return false; }
    // On a camera card or a USB stick (FAT) a new name can give a file a new id.
    const at = look(own);
    if (typeof at !== 'string') job.id = at.id;
    moveJob(job, own);
    return true;
  }
  /** Its folder was renamed while it waited: find it again beside where it was. */
  function follow(job) {
    if (!job.folder || folderId(job.path) === job.folder) return;
    const beside = path.dirname(path.dirname(job.path));
    let names = [];
    try { names = fs.readdirSync(beside, { withFileTypes: true }).filter((e) => e.isDirectory()); } catch { return; }
    for (const { name } of names) {
      const p = path.join(beside, name, path.basename(job.path));
      if (folderId(p) === job.folder) { moveJob(job, p); return; }
    }
  }
  /** 'over': gone from where it was, or something else is there by now. 'away': it cannot be reached. Or 'here'. */
  function state(job) {
    let at = look(job.path, driveOf(job.id));
    if (at === 'unknown') { follow(job); at = look(job.path, driveOf(job.id)); }
    if (at === 'unknown') return 'away';
    return at === 'gone' || at.id !== job.id ? 'over' : 'here';
  }

  async function eraseOne(job) {
    let now = state(job);
    if (now !== 'here') return now === 'over';
    claim(job);
    if (job.isDir ? !freeOfLinks(job.path) : look(job.path).names > 1) {
      if (!job.isDir) await fsp.unlink(job.path).catch(() => {});
      return state(job) === 'over';
    }
    const exe = opts.program();
    if (exe) { withProgram = job; await runProgram(exe, job); withProgram = null; }
    if (closed) return false;
    now = state(job);
    if (now !== 'here') return now === 'over';
    try { await overwriteTree(job.path, passes); } catch { /* in use: tried again */ }
    return state(job) === 'over';
  }

  async function work() {
    const tried = new Set();
    for (;;) {
      const job = [...line.values()].find((j) => !tried.has(j));
      if (!job || closed) break;
      tried.add(job);
      if (!(await eraseOne(job)) || closed) continue;
      const inside = keyOf(job.path) + path.sep;
      for (const [k, j] of line) if (j === job || (job.isDir && k.startsWith(inside))) line.delete(k);
      saveSoon();
    }
  }
  function go() {
    if (closed || working) return;
    clearTimeout(retryTimer); retryTimer = null;
    working = work().finally(() => {
      working = null;
      if (!line.size || closed) return;
      retryTimer = setTimeout(go, opts.retryMs ?? RETRY_MS);
      if (retryTimer.unref) retryTimer.unref();
    });
  }

  /** Put a path in the line. False when there is nothing there to take, or it is a whole drive. */
  function add(p) {
    if (closed || !p || isRoot(p)) return false;
    load();
    const at = look(p);
    if (typeof at === 'string') return false;
    const held = line.get(keyOf(p));
    if (held && held.id === at.id) { go(); return true; }
    if (at.isLink || (!at.isDir && at.names > 1)) {
      try { fs.unlinkSync(p); return true; } catch { return false; }
    }
    const job = { path: path.resolve(p), id: at.id, isDir: at.isDir, folder: folderId(p) };
    if (!claim(job) && job.isDir) {
      // A folder in use keeps its name, and may be written to again: what is in it now is taken, not the folder.
      let all = true;
      try { for (const name of fs.readdirSync(job.path)) if (!add(path.join(job.path, name))) all = false; } catch { return false; }
      try { fs.rmdirSync(job.path); } catch { /* something in it is in use, or it is */ }
      return all;
    }
    line.set(keyOf(job.path), job);
    saveSoon();
    go();
    return true;
  }

  /**
   * Put the file `from` where the file `to` is, and erase what `to` held. The
   * old one is given a second name first, so there is a whole file under `to`
   * at every moment. Throws, with `to` as it was, when it cannot be replaced.
   */
  function replace(from, to) {
    const at = look(to);
    if (closed || typeof at === 'string' || at.isLink || at.isDir) { fs.renameSync(from, to); return; }
    const old = path.join(path.dirname(path.resolve(to)), crypto.randomBytes(6).toString('hex') + CLAIMED);
    let moved = false;
    // A camera card or a USB stick (FAT) has no second names: there the old one steps aside.
    try { fs.linkSync(to, old); } catch { fs.renameSync(to, old); moved = true; }
    try { fs.renameSync(from, to); } catch (err) {
      if (moved) fs.renameSync(old, to); else fs.unlinkSync(old);
      throw err;
    }
    add(old);
  }

  return {
    add,
    replace,
    /** Finish what an earlier run could not. */
    resume() { load(); if (line.size) go(); },
    /**
     * The app is closing: hand SDelete whatever is waiting, and the folder
     * `last` with it. Synchronous. Anything not handed over (SDelete is not
     * here, or it is in use) is done at the next start; `last` is then swept.
     */
    close(last) {
      if (closed) return;
      closed = true;
      clearTimeout(retryTimer);
      if (saveQueued) save();
      const exe = opts.program();
      if (!exe) return;
      // Only what has a name of its own: nothing else can be there when SDelete comes to it.
      const jobs = [...line.values()].filter((j) => j !== withProgram && j.path.endsWith(CLAIMED) && state(j) === 'here' && (!j.isDir || freeOfLinks(j.path)));
      const batches = jobs.filter((j) => j.isDir).map((j) => [[j.path], true]);
      let batch = []; let length = 0;
      for (const { path: f } of jobs.filter((j) => !j.isDir)) {
        if (batch.length && length + f.length + 3 > LINE_BUDGET) { batches.push([batch, false]); batch = []; length = 0; }
        batch.push(f); length += f.length + 3;
      }
      if (batch.length) batches.push([batch, false]);
      if (last && freeOfLinks(last)) batches.push([[path.resolve(last)], true]);
      for (const [paths, isDir] of batches) {
        try { const child = start(exe, paths, isDir); child.once('error', () => {}); if (child.unref) child.unref(); } catch { /* the next start */ }
      }
    },
    waiting: () => line.size,
    /** Resolves when nothing is being worked on. */
    settled: async () => { while (working) await working; },
  };
}

module.exports = { createSecureErase, overwriteTree, SDELETE, PASSES };
