// Local models that take pictures in and give pictures back (ONNX).
//
// Chat models answer in text and the upscaler is a sealed program with one
// job, so nothing in Parallx could run a model like LaMa (the image editor's
// Remove, docs/IMAGE_EDITOR.md). This bridge can, for any extension:
//
//   models:status    is the runtime here, and is this model on disk?
//   models:download  fetch a model once, from an allowed host, and keep it
//                    only if its SHA-256 is the one that was asked for
//   models:run       run it in a worker thread (electron/modelWorker.cjs)
//
// What keeps it safe:
//   - A model is named by the SHA-256 of its file. The file on disk is
//     <models>/<sha256>.onnx, so a caller cannot point the runner at any
//     other path, and cannot replace one model with another.
//   - A model whose weights sit in a file of their own (external data, as
//     large exports ship) names that file the same way: it is fetched with
//     kind 'data', kept as <models>/<sha256>.onnx_data, and handed to a run
//     with the name the model refers to it by.
//   - Downloads are https, from ALLOWED_HOSTS only, refused while the
//     workspace is sealed, written to a .part file and renamed only after the
//     size and the hash both match.
//   - The download goes through Chromium's network stack (net.fetch), which
//     trusts what Windows trusts. Node's own TLS does not, and fails behind
//     antivirus that inspects connections.
//   - The model leaves memory after IDLE_MS without a run, so it does not sit
//     on graphics memory a chat model needs.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');
const { Worker } = require('node:worker_threads');

const ALLOWED_HOSTS = new Set(['huggingface.co']);
const MAX_MODEL_BYTES = 4 * 1024 * 1024 * 1024;
const MAX_INPUT_BYTES = 256 * 1024 * 1024;
const IDLE_MS = 120_000;
const SHA_RE = /^[0-9a-f]{64}$/;
const DATA_NAME_RE = /^[A-Za-z0-9._-]{1,128}$/;
// What a run's inputs may be: the typed array each tensor type arrives as.
const INPUT_TYPES = [[Float32Array, 'float32'], [BigInt64Array, 'int64'], [Int32Array, 'int32'], [Uint8Array, 'bool']];

function runtimePresent() {
  try { require.resolve('onnxruntime-node'); return true; } catch { return false; }
}

/**
 * @param {import('electron').IpcMain} ipcMain
 * @param {{ appRoot: string, getMainWindow: () => any, isSealed: () => boolean, fetch?: Function }} opts
 */
function setupModelBridge(ipcMain, opts) {
  const modelsDir = process.env.PARALLX_MODELS_DIR || path.join(opts.appRoot, 'data', 'models');
  const fileFor = (sha, kind) => path.join(modelsDir, `${sha}.${kind === 'data' ? 'onnx_data' : 'onnx'}`);
  const send = (payload) => { try { const w = opts.getMainWindow(); if (w && !w.isDestroyed()) w.webContents.send('models:progress', payload); } catch { /* window gone */ } };
  const checkDesc = (desc) => {
    const d = desc && typeof desc === 'object' ? desc : {};
    const sha = String(d.sha256 || '').toLowerCase();
    if (!SHA_RE.test(sha)) return { error: 'A model is named by the SHA-256 of its file.' };
    const bytes = Number(d.bytes);
    if (!(bytes > 0 && bytes <= MAX_MODEL_BYTES)) return { error: 'The model needs a size in bytes.' };
    return { sha, bytes, url: typeof d.url === 'string' ? d.url : '', kind: d.kind === 'data' ? 'data' : 'model' };
  };
  const present = async (sha, bytes, kind) => {
    try { const st = await fsp.stat(fileFor(sha, kind)); return st.isFile() && st.size === bytes; } catch { return false; }
  };

  ipcMain.handle('models:status', async (_event, desc) => {
    const d = checkDesc(desc);
    if (d.error) return { ok: false, error: d.error };
    return { ok: true, runtime: runtimePresent(), present: await present(d.sha, d.bytes, d.kind), downloading: downloads.has(d.sha) };
  });

  // A data file a tool fetched (a voice), whole, for the tool to read: small ones only.
  ipcMain.handle('models:read', async (_event, desc) => {
    const d = checkDesc(desc);
    if (d.error) return { ok: false, error: d.error };
    if (d.kind !== 'data' || d.bytes > 32 * 1024 * 1024) return { ok: false, error: 'Only a data file of up to 32 MB is read this way.' };
    if (!(await present(d.sha, d.bytes, 'data'))) return { ok: false, code: 'NO_MODEL', error: 'The file has not been fetched yet.' };
    const b = await fsp.readFile(fileFor(d.sha, 'data')); return { ok: true, data: new Uint8Array(b.buffer, b.byteOffset, b.length) };
  });

  // ── download ──
  const downloads = new Map();   // sha -> AbortController
  ipcMain.handle('models:download', async (_event, desc) => {
    const d = checkDesc(desc);
    if (d.error) return { ok: false, error: d.error };
    if (await present(d.sha, d.bytes, d.kind)) return { ok: true, already: true };
    if (downloads.has(d.sha)) return { ok: false, error: 'This model is already being fetched.' };
    if (opts.isSealed && opts.isSealed()) return { ok: false, code: 'SEALED', error: 'This workspace is sealed: nothing is fetched.' };
    let url;
    try { url = new URL(d.url); } catch { return { ok: false, error: 'The model has no usable address.' }; }
    if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) return { ok: false, error: `Models are fetched from ${[...ALLOWED_HOSTS].join(', ')} only.` };

    const controller = new AbortController();
    downloads.set(d.sha, controller);
    const part = `${fileFor(d.sha, d.kind)}.part`;
    let handle = null;
    try {
      await fsp.mkdir(modelsDir, { recursive: true });
      const doFetch = opts.fetch || require('electron').net.fetch;
      const res = await doFetch(url.toString(), { signal: controller.signal, redirect: 'follow' });
      if (!res.ok || !res.body) throw new Error(`The server answered ${res.status}.`);
      handle = await fsp.open(part, 'w');
      const hash = crypto.createHash('sha256');
      let received = 0; let lastSent = 0;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > d.bytes) throw new Error('The file is larger than the model that was asked for.');
        hash.update(value);
        await handle.write(value);
        const now = Date.now();
        if (now - lastSent > 200) { lastSent = now; send({ sha256: d.sha, received, total: d.bytes }); }
      }
      await handle.close(); handle = null;
      if (received !== d.bytes) throw new Error(`The file is ${received} bytes; the model is ${d.bytes}.`);
      if (hash.digest('hex') !== d.sha) throw new Error('The file is not the model that was asked for (its SHA-256 differs). It was not kept.');
      await fsp.rename(part, fileFor(d.sha, d.kind));
      send({ sha256: d.sha, received, total: d.bytes, done: true });
      return { ok: true };
    } catch (err) {
      if (handle) { try { await handle.close(); } catch { /* closed */ } }
      try { await fsp.rm(part, { force: true }); } catch { /* nothing to remove */ }
      const stopped = controller.signal.aborted;
      send({ sha256: d.sha, received: 0, total: d.bytes, done: true, error: stopped ? 'Stopped.' : (err && err.message) || String(err) });
      return { ok: false, stopped, error: stopped ? 'Stopped.' : (err && err.message) || String(err) };
    } finally {
      downloads.delete(d.sha);
    }
  });
  ipcMain.handle('models:cancelDownload', (_event, sha) => {
    const c = downloads.get(String(sha || '').toLowerCase());
    if (c) c.abort();
    return { ok: !!c };
  });

  // ── run ──
  // Each lane is a worker of its own, so one tool's long run never holds up another's (a voice
  // being made, while someone speaks). No lane given: the one everybody shares.
  let nextId = 1;
  const lanes = new Map();   // name -> { worker, idle, pending: Map }
  const laneFor = (name) => { let l = lanes.get(name); if (!l) lanes.set(name, l = { worker: null, idle: null, pending: new Map() }); return l; };
  const failAll = (lane, message) => { for (const job of lane.pending.values()) job({ ok: false, error: message }); lane.pending.clear(); };
  const ensureWorker = (lane) => {
    if (lane.worker) return lane.worker;
    const worker = lane.worker = new Worker(path.join(__dirname, 'modelWorker.cjs'));
    const gone = (message) => { if (lane.worker === worker) { lane.worker = null; failAll(lane, message); } };
    worker.on('message', (msg) => { const job = lane.pending.get(msg.id); if (job) { lane.pending.delete(msg.id); job(msg); } });
    worker.on('error', (err) => gone((err && err.message) || 'The model runner stopped.'));
    worker.on('exit', () => gone('The model runner stopped.'));
    worker.unref();
    return worker;
  };
  const call = (lane, msg) => new Promise((resolve) => {
    const id = nextId++;
    lane.pending.set(id, resolve);
    ensureWorker(lane).postMessage({ id, ...msg });
  });
  const rest = (lane, ms) => {
    if (lane.idle) clearTimeout(lane.idle);
    lane.idle = setTimeout(() => { lane.idle = null; if (lane.worker && lane.pending.size === 0) void call(lane, { op: 'release' }); }, ms);
    if (typeof lane.idle.unref === 'function') lane.idle.unref();
  };
  /** What a run may ask for beyond its inputs; anything malformed is refused, never guessed at. */
  const runOptions = (opts) => {
    const o = opts && typeof opts === 'object' ? opts : {};
    if (o.lane !== undefined && !/^[a-z]{1,16}$/.test(String(o.lane))) return { error: 'A lane is named in lower-case letters.' };
    let keep = null;
    if (o.keep !== undefined) {
      const pairs = Object.entries(o.keep && typeof o.keep === 'object' ? o.keep : {});
      if (!/^[\w-]{1,40}$/.test(String(o.stream || '')) || !pairs.length || pairs.length > 128 || pairs.some(([a, b]) => typeof b !== 'string' || a.length > 80 || b.length > 80)) return { error: 'To keep outputs for the next run, name the stream and, for each output, the input it becomes.' };
      keep = Object.fromEntries(pairs);
      if (o.from !== undefined && !/^[\w-]{1,40}$/.test(String(o.from))) return { error: 'A stream begins from another by its name.' };
    }
    return { lane: String(o.lane || ''), keep, stream: keep || o.hold ? String(o.stream) : '', fresh: !!o.fresh, hold: !!o.hold && !!o.stream && /^[\w-]{1,40}$/.test(String(o.stream)), from: keep && o.from !== undefined ? String(o.from) : '', onProcessor: !!o.onProcessor, threads: Math.min(Math.max(Math.round(Number(o.threads) || 0), 0), 16), restMs: Math.min(Math.max(Number(o.restMs) || IDLE_MS, 1_000), 3_600_000) };
  };

  // opts.data: the model's weights files, [{ sha256, name }], name being what the model calls the file.
  // opts.onProcessor: leave the graphics card to the chat model. opts.lane: a worker of its own.
  // opts.threads: how many processor cores it may use (a small step made often is slower on all of them).
  // opts.restMs: how long the model stays loaded once idle (up to an hour).
  // opts.stream and opts.keep ({ output: input }): those outputs stay in the worker and are the
  // next run's inputs, for a model that carries a large state from step to step; opts.fresh begins again;
  // opts.hold runs nothing: the inputs become what the stream remembers. opts.from begins where another stream of the model stands, and leaves that one as it is (code NO_STREAM: it is gone).
  ipcMain.handle('models:run', async (_event, sha256, inputs, opts) => {
    const sha = String(sha256 || '').toLowerCase();
    if (!SHA_RE.test(sha)) return { ok: false, error: 'A model is named by the SHA-256 of its file.' };
    const o = runOptions(opts); if (o.error) return { ok: false, error: o.error };
    if (!runtimePresent()) return { ok: false, code: 'NO_RUNTIME', error: 'The model runtime is not installed.' };
    if (!fs.existsSync(fileFor(sha))) return { ok: false, code: 'NO_MODEL', error: 'The model has not been fetched yet.' };
    const data = [];
    for (const x of (opts && Array.isArray(opts.data) ? opts.data : []).slice(0, 4)) {
      const ds = String((x && x.sha256) || '').toLowerCase(), name = String((x && x.name) || '');
      if (!SHA_RE.test(ds) || !DATA_NAME_RE.test(name)) return { ok: false, error: 'A weights file is named by its SHA-256 and the name the model gives it.' };
      if (!fs.existsSync(fileFor(ds, 'data'))) return { ok: false, code: 'NO_MODEL', error: 'The model\'s weights have not been fetched yet.' };
      data.push({ path: fileFor(ds, 'data'), name });
    }
    const clean = {}; let total = 0;
    for (const [name, v] of Object.entries(inputs && typeof inputs === 'object' ? inputs : {})) {
      const type = v && Array.isArray(v.dims) && (INPUT_TYPES.find(([T]) => v.data instanceof T) || [])[1];
      if (!type) return { ok: false, error: `Input "${name}" needs Float32Array, BigInt64Array or Int32Array data and dims.` };
      const dims = v.dims.map((n) => Math.round(Number(n)));
      if (dims.some((n) => !(n >= 0)) || dims.reduce((a, b) => a * b, 1) !== v.data.length) return { ok: false, error: `Input "${name}" does not have the size its dims say.` };
      total += v.data.byteLength;
      clean[name] = { data: v.data, dims, type };
    }
    if (!Object.keys(clean).length) return { ok: false, error: 'There is nothing to run the model on.' };
    if (total > MAX_INPUT_BYTES) return { ok: false, error: 'The input is too large.' };
    const lane = laneFor(o.lane);
    const r = await call(lane, { op: 'run', model: fileFor(sha), data, inputs: clean, onProcessor: o.onProcessor, keep: o.keep, stream: o.stream, fresh: o.fresh, from: o.from, hold: o.hold, threads: o.threads });
    rest(lane, o.restMs);
    return r;
  });

  return {
    modelsDir,
    /** Let go of the worker (app quit). */
    dispose() { for (const c of downloads.values()) c.abort(); for (const l of lanes.values()) { if (l.idle) clearTimeout(l.idle); if (l.worker) { void l.worker.terminate(); l.worker = null; } } lanes.clear(); },
  };
}

module.exports = { setupModelBridge, _internals: { ALLOWED_HOSTS, SHA_RE, DATA_NAME_RE, runtimePresent } };
