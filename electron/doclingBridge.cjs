// electron/doclingBridge.cjs — Manages the Docling Python bridge service
//
// Responsibilities:
//   - Detect Python 3.10+ availability
//   - Check if `docling` package is installed
//   - Start/stop the FastAPI bridge server (tools/docling-bridge/)
//   - Health check polling
//   - Convert documents via HTTP calls to the bridge
//   - Graceful shutdown on app exit
//
// Design:
//   - Runs in Electron main process (CommonJS)
//   - The Python service binds to 127.0.0.1 only
//   - Emits status events via callbacks (no Node EventEmitter — keep it simple)
//   - Falls back silently when Python/Docling unavailable

const { spawn, exec, execSync } = require('child_process');
const { promisify } = require('util');

/** A shell command's stdout, off the main thread; rejects when it fails or times out. */
const run = promisify(exec);
const { localRequest } = require('./localRequest.cjs');
const net = require('net');
const path = require('path');
const fs = require('fs');

// ─── Constants ──────────────────────────────────────────────────────────────

/** Default port for the Docling bridge. Will auto-increment if busy. */
const DEFAULT_PORT = 7779;

/** Maximum port attempts before giving up. */
const MAX_PORT_ATTEMPTS = 10;

/** Health check polling interval (ms). */
const HEALTH_POLL_INTERVAL = 1000;

/** Maximum time to wait for the service to become healthy (ms). */
const HEALTH_TIMEOUT = 60_000;

/**
 * HTTP request timeout for one document (ms). The reader works on the
 * processor, a second or so a page, and gives a document up itself after 25
 * minutes; this waits a little longer than that.
 */
const CONVERT_TIMEOUT = 27 * 60_000;

/** Time to wait for graceful shutdown before SIGKILL (ms). */
const SHUTDOWN_GRACE_MS = 5000;

// ─── State ──────────────────────────────────────────────────────────────────

/**
 * @typedef {'unavailable' | 'starting' | 'available' | 'downloading-models' | 'error'} DoclingStatus
 */

/**
 * @typedef {Object} DoclingConvertResult
 * @property {string} markdown
 * @property {number} page_count
 * @property {number} tables_found
 * @property {number} elapsed_ms
 * @property {string[]} diagnostics
 */

/** @type {import('child_process').ChildProcess | null} */
let _process = null;

/** @type {number | null} */
let _port = null;

/** @type {DoclingStatus} */
let _status = 'unavailable';

/** @type {string | null} */
let _pythonPath = null;

/** @type {boolean} */
let _doclingInstalled = false;

/** @type {((status: DoclingStatus) => void) | null} */

/** @type {boolean} */
let _shutdownRequested = false;

/** @type {string | null} App root passed from main.cjs. */
let _appRoot = null;

/**
 * Where the reader runs. 'managed': the engine Parallx set up itself, in a
 * tool runtime (electron/runtimeBridge.cjs, declared in doclingRuntime.cjs).
 * 'system': a Docling someone installed into their own Python, as before.
 * @type {'managed' | 'system' | null}
 */
let _engine = null;

/** @type {(() => any) | null} The runtime bridge's main-process API, loaded on first use. */
let _runtimeApi = null;

/** The managed engine's declaration, or null before the app root is known. */
function engineSpec() {
  const root = _appRoot || path.join(__dirname, '..');
  return require('./doclingRuntime.cjs').doclingRuntimeSpec(root);
}

/** The managed engine's Python and environment when it is set up; null otherwise. */
async function managedLaunch() {
  if (!_runtimeApi) return null;
  try { return await _runtimeApi().launch(engineSpec()); } catch { return null; }
}

/**
 * The same, for starting it. An engine set up from an older package list is
 * brought to this one first: the user set the reader up once and is not asked
 * again because a package was fixed. When that cannot be done now (no
 * network, a sealed workspace), the engine runs as it was.
 */
async function managedLaunchUpdated() {
  let ready = await managedLaunch();
  if (!_runtimeApi) return ready;
  try {
    const api = _runtimeApi();
    const spec = engineSpec();
    if (!ready && !(await api.isOutdated(spec))) return null;
    if (ready) { _engineSince = await api.readyAt(spec); return ready; }
    console.log('[DoclingBridge] Updating the document reader');
    await api.install(spec);
    ready = await api.launch(spec, { orOlder: true });
    _engineSince = await api.readyAt(spec);
    return ready;
  } catch { return ready; }
}

/** @type {number} */
let _restartCount = 0;

/** How many times the reader has died by itself: a document in hand then is read again (convertDocument). */
let _crashCount = 0;

/** @type {string | null} When the managed engine last became ready: what an older one could not read is worth another try. */
let _engineSince = null;

/** @type {(event: string, details: object) => void} */
let _crashLog = () => {};

/** Maximum automatic restarts. */
const MAX_RESTARTS = 1;

// ─── Python Detection ───────────────────────────────────────────────────────

/**
 * Find a Python 3.10+ executable on the system. Asynchronous: each probe
 * used to run with execSync and held the main process (every IPC handler
 * with it) for up to five seconds per candidate.
 * @returns {Promise<string | null>} Path to Python executable, or null if not found.
 */
async function detectPython() {
  if (_pythonPath) return _pythonPath;

  const candidates = process.platform === 'win32'
    ? ['python', 'python3', 'py -3']
    : ['python3', 'python'];

  for (const cmd of candidates) {
    try {
      const { stdout } = await run(`${cmd} --version 2>&1`, {
        encoding: 'utf-8',
        timeout: 5000,
        windowsHide: true,
      });
      const version = stdout.trim();

      // Parse "Python 3.x.y"
      const match = version.match(/Python\s+(\d+)\.(\d+)/);
      if (match) {
        const major = parseInt(match[1], 10);
        const minor = parseInt(match[2], 10);
        if (major >= 3 && minor >= 10) {
          _pythonPath = cmd;
          return _pythonPath;
        }
      }
    } catch {
      // Command not found or errored — try next
    }
  }

  return null;
}

/**
 * Check if the `docling` Python package is installed.
 * @returns {Promise<boolean>}
 */
async function checkDoclingInstalled() {
  if (await managedLaunch()) { _doclingInstalled = true; return true; }
  return checkSystemDocling();
}

/** Is Docling importable from the system's own Python? */
async function checkSystemDocling() {
  const python = await detectPython();
  if (!python) return false;

  try {
    await run(`${python} -c "import docling; print(docling.__version__)"`, {
      encoding: 'utf-8',
      timeout: 10000,
      windowsHide: true,
    });
    _doclingInstalled = true;
    return true;
  } catch {
    _doclingInstalled = false;
    return false;
  }
}

// ─── Port Detection ─────────────────────────────────────────────────────────

/**
 * Find an available port starting from `startPort`.
 * @param {number} startPort
 * @returns {Promise<number>}
 */
function findAvailablePort(startPort) {
  return new Promise((resolve, reject) => {
    let attempt = 0;

    function tryPort(port) {
      if (attempt >= MAX_PORT_ATTEMPTS) {
        reject(new Error(`No available port found after ${MAX_PORT_ATTEMPTS} attempts`));
        return;
      }

      const server = net.createServer();
      server.once('error', () => {
        attempt++;
        tryPort(port + 1);
      });
      server.once('listening', () => {
        server.close(() => resolve(port));
      });
      server.listen(port, '127.0.0.1');
    }

    tryPort(startPort);
  });
}

// ─── Service Lifecycle ──────────────────────────────────────────────────────

/**
 * Set status and notify listener.
 * @param {DoclingStatus} status
 */
function _setStatus(status) {
  if (_status === status) return;
  _status = status;
}

/** @type {Promise<boolean> | null} */
let _startInHand = null;

/**
 * Start the Docling bridge service. Asked twice, it starts once: bringing the
 * engine up to date first can take a minute.
 * @returns {Promise<boolean>} true if service started successfully.
 */
function startService() {
  return (_startInHand ??= startNow().finally(() => { _startInHand = null; }));
}

async function startNow() {
  if (_process) return true; // Already running

  // The engine Parallx set up comes first; a Docling in the system's own
  // Python is used only when there is none.
  _setStatus('starting');
  const managed = await managedLaunchUpdated();
  let python = managed ? managed.python : null;
  if (!managed) {
    python = await detectPython();
    if (!python) {
      console.log('[DoclingBridge] No document reader is set up and Python 3.10+ was not found');
      _setStatus('unavailable');
      return false;
    }
    if (!(await checkSystemDocling())) {
      console.log('[DoclingBridge] No document reader is set up');
      _setStatus('unavailable');
      return false;
    }
  }
  _engine = managed ? 'managed' : 'system';
  _doclingInstalled = true;

  try {
    _setStatus('starting');
    _port = await findAvailablePort(DEFAULT_PORT);

    const bridgePath = path.join(__dirname, '..', 'tools', 'docling-bridge');
    const serverModule = path.join(bridgePath, 'parallx_docling', 'server.py');

    // Verify the server module exists
    if (!fs.existsSync(serverModule)) {
      console.error('[DoclingBridge] Server module not found:', serverModule);
      _setStatus('error');
      return false;
    }

    _shutdownRequested = false;

    // The managed engine gets the runtime's own rebuilt environment: its
    // caches stay inside the runtime, and nothing is fetched. Either way its
    // temp files go to this run's temp folder (sessionTemp.cjs).
    const spawnEnv = managed ? managed.env : process.env;
    _process = spawn(python, [serverModule, '--port', String(_port)], {
      cwd: bridgePath,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: spawnEnv,
      windowsHide: true,
    });

    // Capture stdout for PORT: line
    let portDetected = false;
    _process.stdout.on('data', (data) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        if (line.startsWith('PORT:') && !portDetected) {
          portDetected = true;
          const reportedPort = parseInt(line.slice(5).trim(), 10);
          if (reportedPort && reportedPort !== _port) {
            _port = reportedPort;
          }
        }
      }
    });

    // Log stderr from Python process
    _process.stderr.on('data', (data) => {
      const msg = data.toString().trim();
      if (msg) {
        console.log('[DoclingBridge:py]', msg);
      }
    });

    // Handle process exit
    _process.on('exit', (code, signal) => {
      console.log('[DoclingBridge] Python process exited (code=%s, signal=%s)', code, signal);
      _process = null;
      if (!_shutdownRequested) {
        _crashCount++;
        _crashLog('document-reader-gone', { code, signal, restarting: _restartCount < MAX_RESTARTS });
      }

      if (!_shutdownRequested && _restartCount < MAX_RESTARTS) {
        _restartCount++;
        console.log('[DoclingBridge] Attempting restart (%d/%d)', _restartCount, MAX_RESTARTS);
        _setStatus('starting');
        startNow().catch((err) => {
          console.error('[DoclingBridge] Restart failed:', err);
          _setStatus('error');
        });
      } else if (!_shutdownRequested) {
        _setStatus('error');
      }
    });

    _process.on('error', (err) => {
      console.error('[DoclingBridge] Failed to start Python process:', err);
      _process = null;
      _setStatus('error');
    });

    // Wait for service to become healthy
    const healthy = await _waitForHealth();
    if (healthy) {
      _setStatus('available');
      _restartCount = 0; // Reset on successful start
      return true;
    } else {
      _setStatus('error');
      await stopService();
      return false;
    }

  } catch (err) {
    console.error('[DoclingBridge] Start failed:', err);
    _setStatus('error');
    return false;
  }
}

/**
 * Poll /health until the service responds or timeout.
 * @returns {Promise<boolean>}
 */
async function _waitForHealth() {
  const start = Date.now();

  while (Date.now() - start < HEALTH_TIMEOUT) {
    try {
      const health = await localRequest(_port, 'GET', '/health', null, 3000);
      if (health && health.status === 'ok') {
        if (health.models_loading) {
          _setStatus('downloading-models');
        }
        return true;
      }
    } catch {
      // Service not ready yet
    }

    // Check if process died
    if (!_process) return false;

    await new Promise((r) => setTimeout(r, HEALTH_POLL_INTERVAL));
  }

  console.error('[DoclingBridge] Health check timed out after %dms', HEALTH_TIMEOUT);
  return false;
}

/**
 * Stop the Docling bridge service gracefully.
 */
async function stopService() {
  _shutdownRequested = true;

  if (!_process) {
    _setStatus('unavailable');
    return;
  }

  const proc = _process;
  _process = null;

  // Try graceful shutdown first
  try {
    if (process.platform === 'win32') {
      // Windows: taskkill the process tree
      try {
        execSync(`taskkill /pid ${proc.pid} /T /F`, { windowsHide: true, timeout: SHUTDOWN_GRACE_MS });
      } catch {
        // Best effort
      }
    } else {
      proc.kill('SIGTERM');

      // Wait for graceful exit
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try { proc.kill('SIGKILL'); } catch { /* already dead */ }
          resolve(undefined);
        }, SHUTDOWN_GRACE_MS);

        proc.once('exit', () => {
          clearTimeout(timer);
          resolve(undefined);
        });
      });
    }
  } catch {
    // Process already dead
  }

  _port = null;
  _setStatus('unavailable');
}

// ─── Document Conversion ────────────────────────────────────────────────────

/**
 * Convert a document to structured Markdown via Docling.
 *
 * @param {string} filePath — Absolute path to the document
 * @param {{ ocr?: boolean, card?: boolean, formulas?: boolean }} [options]
 * @returns {Promise<DoclingConvertResult>}
 */
async function convertDocument(filePath, options = {}) {
  const before = _crashCount;
  try {
    return await convertOnce(filePath, options);
  } catch (err) {
    // The reader died with this document in hand. Without a second try the
    // basic reader takes it, and its tables and layout are lost for good.
    await new Promise((r) => setTimeout(r, 500)); // the lost connection is seen before the exit
    if (_crashCount === before || !(await waitUntilBack())) throw err;
    return convertOnce(filePath, options);
  }
}

/** Wait for a restart in progress. False when the reader is not coming back. */
async function waitUntilBack(timeout = HEALTH_TIMEOUT) {
  const end = Date.now() + timeout;
  while (_status === 'starting' || _status === 'downloading-models') {
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
  return _status === 'available';
}

async function convertOnce(filePath, options) {
  if (!(await waitUntilBack())) {
    throw new Error(`Docling bridge not available (status: ${_status})`);
  }

  const body = {
    path: filePath,
    ocr: options.ocr ?? false,
    // Off the graphics card and without formula decoding unless asked: reading in
    // the background must never crowd a chat model on the card.
    card: options.card === true,
    formulas: options.formulas === true,
  };

  const result = await localRequest(_port, 'POST', '/convert', body, CONVERT_TIMEOUT);

  if (result?.detail) {
    throw new Error(`Docling conversion failed: ${result.detail}`);
  }

  return keepReading(filePath, result);
}

// ─── Readings ───────────────────────────────────────────────────────────────
// Where everything on a document's pages is, kept per document (doclingReadings.cjs).

const readings = require('./doclingReadings.cjs');
const readingsRoot = () => _appRoot || path.join(__dirname, '..');
const keepReading = (filePath, result) => readings.keep(readingsRoot(), filePath, result);
const getReading = (filePath) => readings.get(readingsRoot(), filePath);

/**
 * Convert multiple documents in a batch.
 *
 * @param {{ path: string; ocr?: boolean }[]} files
 * @returns {Promise<DoclingConvertResult[]>}
 */
async function convertBatch(files) {
  if (_status !== 'available') {
    throw new Error(`Docling bridge not available (status: ${_status})`);
  }

  // One document per call, one after another: each gets its own time limit
  // and its own reading, and one document that fails does not take the rest
  // with it. (The reader takes one at a time anyway.)
  const results = [];
  for (const f of files) {
    try {
      results.push(await convertDocument(f.path, f));
    } catch (err) {
      const message = (err && err.message) || String(err);
      results.push({ error: message, path: f.path, markdown: '', page_count: 0, tables_found: 0, elapsed_ms: 0, diagnostics: [`Error: ${message}`] });
    }
  }
  return results;
}

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Get current bridge status.
 * @returns {{ status: DoclingStatus, port: number | null, pythonPath: string | null, doclingInstalled: boolean }}
 */
function getStatus() {
  return {
    status: _status,
    port: _port,
    pythonPath: _pythonPath,
    doclingInstalled: _doclingInstalled,
    engine: _engine,
    engineSince: _engineSince,
  };
}

/**
 * Check if the bridge is available and ready for conversions.
 * @returns {boolean}
 */
function isAvailable() {
  return _status === 'available';
}

/**
 * Install the `docling` Python package via pip.
 *
 * Returns a result object with install output and whether it succeeded.
 * Does NOT start the service — caller can do that after a successful install.
 *
 * @returns {Promise<{ ok: boolean, pythonPath: string | null, output: string, alreadyInstalled: boolean }>}
 */
async function installDocling() {
  if (await managedLaunch()) {
    return { ok: true, pythonPath: null, output: 'The document reader is already set up.', alreadyInstalled: true };
  }
  if (!_runtimeApi) {
    return { ok: false, pythonPath: null, output: 'The document reader can only be set up in the desktop app.', alreadyInstalled: false };
  }
  // Set up in a tool runtime: its own Python, packages from the lock file by
  // hash, the reader's models by hash. Progress goes out on runtimes:progress
  // under the engine's id. A stopped or failed set-up carries on where it was.
  const r = await _runtimeApi().install(engineSpec());
  return {
    ok: !!(r && r.ok),
    pythonPath: null,
    output: r && r.ok ? 'The document reader is set up.' : (r && r.error) || 'Setting up stopped.',
    alreadyInstalled: false,
    stopped: !!(r && r.stopped),
  };
}

/** The managed engine: where it stands, what this computer has, how much it fetches. */
async function engineStatus(withSize) {
  if (!_runtimeApi) return { state: 'absent', installing: false, machine: { ok: false, problems: ['The document reader needs the desktop app.'] } };
  const api = _runtimeApi();
  const spec = engineSpec();
  const [st, machine] = await Promise.all([api.status(spec, withSize === true), api.check(spec)]);
  return { ...st, machine, engine: _engine, running: _status === 'available', packageBytes: require('./doclingRuntime.cjs').PACKAGE_BYTES };
}

/** Stop a set-up in progress. */
function cancelInstall() {
  return _runtimeApi ? _runtimeApi().cancel(engineSpec().id) : false;
}

/** Remove the managed engine from this computer (the service is stopped first). */
async function removeEngine() {
  if (!_runtimeApi) return { ok: false, error: 'The document reader needs the desktop app.' };
  if (_engine === 'managed') await stopService();
  const r = await _runtimeApi().remove(engineSpec());
  if (r && r.ok) { _engine = null; _doclingInstalled = false; }
  return r;
}

/** Give the bridge the runtime bridge's main-process API (main.cjs, loaded on first use). */
function setRuntimeApi(getApi) {
  _runtimeApi = getApi;
}

/**
 * Synchronous shutdown for use in before-quit handlers where async isn't awaited.
 * On Windows uses execSync(taskkill); on other platforms sends SIGKILL.
 */
function stopServiceSync() {
  _shutdownRequested = true;
  if (!_process) return;
  const proc = _process;
  _process = null;
  try {
    if (process.platform === 'win32' && proc.pid) {
      // Fire-and-forget tree kill — taskkill outlives us and finishes the
      // job; execSync here used to block quit teardown for up to 3s.
      try {
        require('child_process')
          .spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, detached: true, stdio: 'ignore' })
          .unref();
      } catch { /* best-effort */ }
    } else {
      try { proc.kill('SIGKILL'); } catch { /* already dead */ }
    }
  } catch { /* ignore */ }
  _port = null;
  _setStatus('unavailable');
}

/** Where the reader's own exits are written down: (event, details). */
function setCrashLog(log) { _crashLog = log; }

/** Set the app root: the engine and the readings are kept under it. */
function setAppRoot(appRoot) {
  _appRoot = appRoot;
}

// ─── IPC ────────────────────────────────────────────────────────────────────
//
// Manages the Docling Python bridge for intelligent document extraction.
// The renderer falls back to the legacy extractors when it is unavailable.

/**
 * @param {import('electron').IpcMain} ipcMain
 * @param {{ isAllowedReadPath: (p: string) => boolean }} opts  the same boundary as every file read
 */
function registerIpc(ipcMain, opts) {
  const allowed = opts.isAllowedReadPath;

  // ── docling:status ──
  ipcMain.handle('docling:status', () => {
    return getStatus();
  });

  // ── docling:start ──
  // Explicitly request the bridge to start (e.g. after workspace open).
  ipcMain.handle('docling:start', async () => {
    try {
      const started = await startService();
      return { ok: started, ...getStatus() };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  // ── docling:convert ──
  // Convert a single rich document to structured Markdown via Docling.
  ipcMain.handle('docling:convert', async (_event, filePath, options) => {
    try {
      const result = await convertDocument(filePath, options || {});
      return { ok: true, ...result };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  // ── docling:convertBatch ──
  // Convert multiple documents in a single batch call.
  ipcMain.handle('docling:convertBatch', async (_event, files) => {
    try {
      const results = await convertBatch(files || []);
      return { ok: true, results };
    } catch (err) {
      return { ok: false, error: err.message || String(err), results: [] };
    }
  });

  // ── docling:install ──
  // Install the Docling Python package via pip. Returns { ok, pythonPath, output, alreadyInstalled }.
  ipcMain.handle('docling:install', async () => {
    try {
      return await installDocling();
    } catch (err) {
      return { ok: false, pythonPath: null, output: err.message || String(err), alreadyInstalled: false };
    }
  });

  // ── docling:reading ──
  // Where everything on a document's pages is, as the reader last found it;
  // null when it has not been read or has changed since. Paths go through the
  // same boundary as every file read.
  ipcMain.handle('docling:reading', async (_event, filePath) => {
    try {
      if (typeof filePath !== 'string' || !allowed(filePath)) return null;
      return await getReading(filePath);
    } catch { return null; }
  });

  // ── docling:engine ──
  // The reader's own engine: where it stands, stop a set-up, remove it.
  ipcMain.handle('docling:engineStatus', async (_event, withSize) => {
    try { return await engineStatus(withSize === true); }
    catch (err) { return { state: 'absent', installing: false, error: (err && err.message) || String(err) }; }
  });
  ipcMain.handle('docling:cancelInstall', () => cancelInstall());
  ipcMain.handle('docling:removeEngine', async () => {
    try { return await removeEngine(); }
    catch (err) { return { ok: false, error: (err && err.message) || String(err) }; }
  });
}

module.exports = {
  detectPython,
  checkDoclingInstalled,
  startService,
  stopService,
  stopServiceSync,
  convertDocument,
  convertBatch,
  getReading,
  getStatus,
  isAvailable,
  installDocling,
  engineStatus,
  cancelInstall,
  removeEngine,
  setRuntimeApi,
  setCrashLog,
  registerIpc,
  setAppRoot,
};
