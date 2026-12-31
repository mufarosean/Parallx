// programs.cjs — ready-made programs a tool needs (ffmpeg), kept by Parallx.
//
// A tool names the exact download, its size and its SHA-256, and the files it
// wants out of it. They are kept in <app data>/programs/<id>, so the tool
// never depends on whichever copy another program happened to put on the
// system's path (Atelier was using the one in HP's display software). Nothing
// is installed: no registry, no path, no shortcut. Loaded by runtimeBridge.cjs,
// whose download and allowed hosts it uses.
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');

const ID_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/;
const MEMBER_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$/;

/** Check a declaration: { id, url, bytes, sha256, files: { name: path in the archive } }. Returns { spec } or { error }. */
function checkProgram(raw, hosts) {
  const s = raw && typeof raw === 'object' ? raw : {};
  if (!ID_RE.test(String(s.id || ''))) return { error: 'A program needs an id of lowercase letters, digits and dashes.' };
  let host = '';
  try { const u = new URL(String(s.url)); if (u.protocol === 'https:') host = u.hostname; } catch { /* no host */ }
  if (!hosts.has(host)) return { error: `Programs come from ${[...hosts].join(' or ')} over https only.` };
  if (!/^[0-9a-f]{64}$/.test(String(s.sha256 || ''))) return { error: 'A program needs its SHA-256.' };
  if (!(Number(s.bytes) > 0 && Number(s.bytes) < 1024 ** 3)) return { error: 'A program needs its size in bytes.' };
  const files = Object.entries(s.files && typeof s.files === 'object' ? s.files : {});
  if (!files.length || files.some(([n, m]) => !NAME_RE.test(n) || !MEMBER_RE.test(String(m)) || String(m).includes('..'))) return { error: 'A program needs the files to take from its archive.' };
  return { spec: { id: String(s.id), url: String(s.url), bytes: Number(s.bytes), sha256: String(s.sha256), files } };
}

/**
 * @param {{ base: string, hosts: Set<string>, download: Function, run: Function, isSealed?: () => boolean, mayFetch?: boolean }} opts
 * @returns {(raw: any) => Promise<{ ok: boolean, dir?: string, error?: string }>}
 */
function createPrograms(opts) {
  const inHand = new Map();
  async function ensureNow(spec) {
    const dir = path.join(opts.base, spec.id);
    const stamp = path.join(dir, 'version.json');
    const complete = async () => {
      try { return JSON.parse(await fsp.readFile(stamp, 'utf8')).sha256 === spec.sha256 && spec.files.every(([n]) => fs.existsSync(path.join(dir, n))); } catch { return false; }
    };
    if (await complete()) return { ok: true, dir };
    if (opts.mayFetch === false) return { ok: false, error: 'It is not here, and a test run fetches nothing.' };
    if (opts.isSealed && opts.isSealed()) return { ok: false, code: 'SEALED', error: 'This workspace is sealed: nothing is fetched.' };
    const work = await fsp.mkdtemp(path.join(os.tmpdir(), `program-${spec.id}-`));
    try {
      const archive = path.join(work, 'archive.zip');
      await opts.download(spec.url, archive, spec.bytes, spec.sha256);
      const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
      const r = await opts.run(tar, ['-xf', archive, '-C', work, ...spec.files.map(([, member]) => String(member))], {});
      if (r.code !== 0) throw new Error('It could not be unpacked.');
      await fsp.mkdir(dir, { recursive: true });
      await fsp.rm(stamp, { force: true }); // until every file is in place, it is not here
      for (const [name, member] of spec.files) await fsp.copyFile(path.join(work, ...String(member).split('/')), path.join(dir, name));
      await fsp.writeFile(stamp, JSON.stringify({ sha256: spec.sha256, url: spec.url }));
      return { ok: true, dir };
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    } finally {
      await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
    }
  }
  return async (raw) => {
    const c = checkProgram(raw, opts.hosts);
    if (c.error) return { ok: false, error: c.error };
    if (!inHand.has(c.spec.id)) inHand.set(c.spec.id, ensureNow(c.spec).finally(() => inHand.delete(c.spec.id)));
    return inHand.get(c.spec.id);
  };
}

module.exports = { createPrograms, checkProgram };
