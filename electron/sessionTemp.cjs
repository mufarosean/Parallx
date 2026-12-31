// sessionTemp.cjs — the one place Parallx's temporary files go.
//
// Each run of the app has a folder of its own, <app data>/tmp/session-…, and
// this process's TEMP points at it. Everything the app writes to "the temp
// folder" lands there, and so does everything written by a program it starts
// (ImageMagick, ffmpeg, Python, PowerShell), since a child inherits TEMP.
//
// Cleaning up after each job is not enough: a program that is killed or
// crashes never reaches its own clean-up. So the folder goes as a whole when
// the app closes, and a run that never got to close is cleared by the next
// start. What is in it is overwritten first (secureErase.cjs).
//
// A folder per run, not one shared folder: the erase goes on after the app has
// closed, and must never be working in a folder a new run is writing to.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const KEYS = ['TEMP', 'TMP', 'TMPDIR'];
const NAME_RE = /^session-(\d+)-(\d+)$/;

/** Is the run that made this folder still going? A process number can be reused, never across a restart of the computer. */
function isLive(name, { alive, bootedAt }) {
  const m = NAME_RE.exec(name);
  return !!m && Number(m[2]) > bootedAt && alive(Number(m[1]));
}

/** Is there a file in here, at any depth? Security software leaves empty folders in every temp folder: nothing to erase. */
function hasFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory() ? hasFiles(path.join(dir, e.name)) : true));
}

function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (err) { return !!err && err.code === 'EPERM'; }
}

/**
 * @param {{ appRoot: string, env?: Record<string, string | undefined>, erase?: (p: string, isDir: boolean) => Promise<boolean>,
 *           alive?: (pid: number) => boolean, bootedAt?: number, now?: number, pid?: number }} opts
 *   erase: hands a path to secureErase.cjs and says whether it took it; without it the path is deleted.
 */
function setupSessionTemp(opts) {
  const env = opts.env || process.env;
  const erase = opts.erase || (async () => false);
  const live = { alive: opts.alive || processAlive, bootedAt: opts.bootedAt ?? Date.now() - os.uptime() * 1000 };
  const base = path.join(opts.appRoot, 'data', 'tmp');
  const dir = path.join(base, `session-${opts.pid ?? process.pid}-${opts.now ?? Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  // Started by a Parallx that was closing (app.relaunch), TEMP is that run's folder, which is going: Windows' own instead.
  const ours = (v) => !!v && path.resolve(v).toLowerCase().startsWith(base.toLowerCase() + path.sep);
  const usual = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Temp') : undefined;
  const system = Object.fromEntries(KEYS.map((k) => [k, ours(env[k]) ? (k === 'TMPDIR' ? undefined : usual) : env[k]]));
  const point = (to) => { for (const k of KEYS) { const v = typeof to === 'string' ? to : to[k]; if (v === undefined) delete env[k]; else env[k] = v; } };
  point(dir);

  let outside = 0;
  return {
    dir,
    /** The environment for something that is the user's own, not ours (their terminal): the system's temp folder. */
    systemEnv(from = env) {
      const out = { ...from };
      for (const k of KEYS) { if (system[k] === undefined) delete out[k]; else out[k] = system[k]; }
      return out;
    },
    /**
     * Whatever opens something in another program (Word, the browser). It
     * inherits this process's environment and outlives it, so for that moment
     * TEMP is the system's: its working files must not go when Parallx closes.
     */
    wrapShell(shell) {
      for (const name of ['openPath', 'openExternal']) {
        const open = shell[name].bind(shell);
        shell[name] = async (...args) => {
          if (outside++ === 0) point(system);
          try { return await open(...args); } finally { if (--outside === 0) point(dir); }
        };
      }
    },
    /** Clear what earlier runs left: every folder but this run's and any run still going. */
    async sweep() {
      let names = [];
      try { names = await fs.promises.readdir(base); } catch { return 0; }
      let cleared = 0;
      for (const name of names) {
        const full = path.join(base, name);
        if (full === dir || isLive(name, live)) continue;
        try {
          const stat = await fs.promises.lstat(full);
          const holds = stat.isDirectory() ? hasFiles(full) : stat.size > 0;
          if (!(holds && await erase(full, stat.isDirectory()))) await fs.promises.rm(full, { recursive: true, force: true });
          cleared++;
        } catch { /* still held by a program that is closing: the next start has it */ }
      }
      return cleared;
    },
    /**
     * The app is closing. Synchronous: Electron does not wait. Each thing goes by
     * itself, so one still in use does not keep the rest: Chromium holds a file
     * of its own until the process ends, when it goes too. The folder left empty
     * is cleared by the next start.
     */
    close() {
      try {
        if (hasFiles(dir) && opts.eraseAtClose && opts.eraseAtClose(dir)) return;
        for (const name of fs.readdirSync(dir)) {
          try { fs.rmSync(path.join(dir, name), { recursive: true, force: true }); } catch { /* in use: the next start has it */ }
        }
        fs.rmdirSync(dir);
      } catch { /* the next start clears it */ }
    },
  };
}

module.exports = { setupSessionTemp };
