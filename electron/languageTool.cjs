// languageTool.cjs — LanguageTool, the fuller grammar checker, run on this computer
//
// An open-source program (languagetool.org) that knows some five thousand kinds
// of mistakes. It needs Java, so it gets a copy of its own: nothing is installed
// on the computer. Both are fetched once, on the person's click, and kept only
// when their SHA-256 is the one written here.
//
// It runs as a server that only this computer can reach, starts with the first
// question and stops after a while without one. What is written goes to it and
// nowhere else.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');

const PROGRAM = { name: 'languagetool', folder: 'LanguageTool-6.6', url: 'https://languagetool.org/download/LanguageTool-6.6.zip', bytes: 251998221, sha256: '53600506b399bb5ffe1e4c8dec794fd378212f14aaf38ccef9b6f89314d11631' };
const JAVA = { 'win32-x64': { name: 'java', folder: 'jdk-21.0.12+8-jre', url: 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.12%2B8/OpenJDK21U-jre_x64_windows_hotspot_21.0.12_8.zip', bytes: 48993215, sha256: 'b8aa18fef5edb69bee8618f99677d66d0873d22cb40d974c15ac9ffcdecf73ba' } };
const IDLE_MS = 10 * 60_000;
const START_MS = 60_000;
const ANSWER_MS = 20_000;
const LONGEST = 60_000;

/** @param {{ appRoot: string, getMainWindow: () => any, isSealed: () => boolean, fetch?: Function, platform?: string }} opts */
function setupLanguageTool(ipcMain, opts) {
  const home = process.env.PARALLX_GRAMMAR_DIR || path.join(opts.appRoot, 'data', 'grammar');
  const java = JAVA[opts.platform || `${process.platform}-${process.arch}`];
  // Where no Java is offered, the computer's own is used when it has one.
  const parts = java ? [PROGRAM, java] : [PROGRAM];
  const jar = path.join(home, PROGRAM.folder, 'languagetool-server.jar');
  const javaPath = java ? path.join(home, java.folder, 'bin', 'java.exe') : 'java';
  const has = (part) => fs.existsSync(path.join(home, part.folder, '.whole'));
  const ready = () => parts.every(has);
  const missing = () => parts.filter((p) => !has(p)).reduce((n, p) => n + p.bytes, 0);
  const tell = (p) => { try { const w = opts.getMainWindow(); if (w && !w.isDestroyed()) w.webContents.send('grammar:progress', p); } catch { /* window gone */ } };

  // ── Set up ──
  let settingUp = null;
  let stopFetch = null;
  async function fetchPart(part, before, total) {
    const zip = path.join(home, `${part.name}.zip.part`);
    const unpacked = path.join(home, `${part.name}.part`);
    await fsp.mkdir(home, { recursive: true });
    let file = null;
    try {
      const res = await (opts.fetch || require('electron').net.fetch)(part.url, { signal: stopFetch.signal, redirect: 'follow' });
      if (!res.ok || !res.body) throw new Error(`The server answered ${res.status}.`);
      file = await fsp.open(zip, 'w');
      const hash = crypto.createHash('sha256');
      let got = 0, said = 0;
      for (const reader = res.body.getReader(); ;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.byteLength;
        if (got > part.bytes) throw new Error('The file is not the one that was asked for.');
        hash.update(value);
        await file.write(value);
        if (Date.now() - said > 250) { said = Date.now(); tell({ received: before + got, total }); }
      }
      await file.close(); file = null;
      if (got !== part.bytes || hash.digest('hex') !== part.sha256) throw new Error('The file is not the one that was asked for. It was not kept.');
      await fsp.rm(unpacked, { recursive: true, force: true });
      await fsp.mkdir(unpacked, { recursive: true });
      await new Promise((ok, no) => {
        const [tool, args] = process.platform === 'win32' ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', unpacked]] : ['unzip', ['-q', zip, '-d', unpacked]];
        execFile(tool, args, { windowsHide: true, maxBuffer: 1e7 }, (err) => (err ? no(new Error(`It could not be unpacked: ${err.message}`)) : ok()));
      });
      await fsp.rm(path.join(home, part.folder), { recursive: true, force: true });
      await fsp.rename(path.join(unpacked, part.folder), path.join(home, part.folder));
      await fsp.writeFile(path.join(home, part.folder, '.whole'), part.sha256);
    } finally {
      if (file) await file.close().catch(() => {});
      await fsp.rm(zip, { force: true }).catch(() => {});
      await fsp.rm(unpacked, { recursive: true, force: true }).catch(() => {});
    }
  }
  function setUp() {
    if (settingUp) return settingUp;
    if (opts.isSealed && opts.isSealed()) return Promise.resolve({ ok: false, error: 'This workspace is sealed: nothing is fetched.' });
    stopFetch = new AbortController();
    settingUp = (async () => {
      const total = missing();
      let before = 0;
      try {
        for (const part of parts) if (!has(part)) { await fetchPart(part, before, total); before += part.bytes; }
        tell({ received: total, total, done: true });
        return { ok: true };
      } catch (err) {
        const error = stopFetch.signal.aborted ? 'Stopped.' : (err && err.message) || String(err);
        tell({ received: 0, total, done: true, error });
        return { ok: false, error };
      } finally { settingUp = null; stopFetch = null; }
    })();
    return settingUp;
  }

  // ── Run ──
  let server = null; // { proc, port, up: Promise }
  let idle = null;
  const stop = () => { clearTimeout(idle); const s = server; server = null; if (s) try { s.proc.kill(); } catch { /* gone */ } };
  const ask = (port, method, where, body, ms) => new Promise((ok, no) => {
    // A connection of its own each time: on a kept one its server holds every answer back 40 ms.
    const req = http.request({ agent: false, host: '127.0.0.1', port, method, path: where, timeout: ms, headers: body ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body) } : {} }, (res) => {
      const got = [];
      res.on('data', (c) => got.push(c)); res.on('error', no);
      res.on('end', () => { const text = Buffer.concat(got).toString('utf8'); if (res.statusCode === 200) ok(text); else no(new Error(`${res.statusCode} ${text.slice(0, 200)}`)); });
    });
    req.on('timeout', () => req.destroy(new Error('It took too long to answer.')));
    req.on('error', no);
    req.end(body);
  });
  const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
  function start() {
    if (server) return server.up;
    const me = server = { proc: null, port: 0, up: null };
    me.up = (async () => {
      me.port = await freePort();
      if (server !== me) throw new Error('Stopped.');
      // Kept ready between questions: made anew for each, one answer takes many times as long.
      const config = path.join(home, 'server.properties');
      await fsp.writeFile(config, 'pipelineCaching=true\nmaxPipelinePoolSize=2\npipelineExpireTimeInSeconds=3600\ncacheSize=0\n');
      // Without --public it listens to this computer only.
      me.proc = spawn(javaPath, ['-Xmx768m', '-cp', jar, 'org.languagetool.server.HTTPServer', '--port', String(me.port), '--config', config], { cwd: path.dirname(jar), windowsHide: true, stdio: 'ignore' });
      let gone = null;
      me.proc.on('error', (err) => { gone = err; });
      me.proc.on('exit', (code) => { gone = gone || new Error(`It stopped (${code}).`); if (server === me) server = null; });
      for (const until = Date.now() + START_MS; Date.now() < until;) {
        if (gone) throw gone;
        try { await ask(me.port, 'GET', '/v2/healthcheck', null, 2_000); return me.port; } catch { await new Promise((r) => setTimeout(r, 200)); }
      }
      throw new Error('It did not start.');
    })();
    me.up.catch(() => { if (server === me) stop(); });
    return me.up;
  }

  ipcMain.handle('grammar:status', () => ({ ready: ready(), bytes: missing(), settingUp: !!settingUp }));
  ipcMain.handle('grammar:setUp', () => setUp());
  ipcMain.handle('grammar:cancel', () => { if (stopFetch) stopFetch.abort(); return { ok: true }; });
  ipcMain.handle('grammar:check', async (_event, asked) => {
    const texts = Array.isArray(asked && asked.texts) ? asked.texts.filter((t) => typeof t === 'string').slice(0, 64) : [];
    const off = Array.isArray(asked && asked.off) ? asked.off.filter((r) => /^[A-Z0-9_]+$/.test(r)) : [];
    if (!ready()) return { ok: false, error: 'It is not set up.' };
    try {
      const port = await start();
      clearTimeout(idle); idle = setTimeout(stop, IDLE_MS); if (idle.unref) idle.unref();
      const matches = [];
      for (const text of texts) {
        if (!text.trim() || text.length > LONGEST) { matches.push([]); continue; }
        const answer = JSON.parse(await ask(port, 'POST', '/v2/check', new URLSearchParams({ language: 'en-US', text, ...(off.length ? { disabledRules: off.join(',') } : {}) }).toString(), ANSWER_MS));
        matches.push(answer.matches.map((m) => ({ from: m.offset, to: m.offset + m.length, rule: m.rule.id, type: m.rule.issueType, category: m.rule.category.id, why: m.message || m.shortMessage || '', fixes: m.replacements.slice(0, 5).map((r) => r.value) })));
      }
      return { ok: true, matches };
    } catch (err) {
      stop(); // the next question starts a new one
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });
  return { stop: () => { if (stopFetch) stopFetch.abort(); stop(); } };
}

/** What the renderer gets as `parallxElectron.grammar` (preload.cjs). */
function grammarPreloadApi(ipcRenderer) {
  return {
    status: () => ipcRenderer.invoke('grammar:status'),
    setUp: () => ipcRenderer.invoke('grammar:setUp'),
    cancel: () => ipcRenderer.invoke('grammar:cancel'),
    check: (asked) => ipcRenderer.invoke('grammar:check', asked),
    onProgress: (fn) => { const hear = (_e, p) => fn(p); ipcRenderer.on('grammar:progress', hear); return () => ipcRenderer.removeListener('grammar:progress', hear); },
  };
}

module.exports = { setupLanguageTool, grammarPreloadApi, PROGRAM, JAVA };
