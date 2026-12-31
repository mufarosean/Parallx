// What the app writes down when part of it dies, so a crash can be read
// afterwards instead of guessed at.
//
// - Minidumps: Chromium's crash reporter, never uploaded, into
//   <APP_ROOT>/data/crash-dumps (main.cjs points app 'crashDumps' there).
// - A line per death in <APP_ROOT>/data/logs/crashes.log: any child process
//   (GPU, utility, ...) with its type, reason and exit code, and any page
//   renderer (the app window or a Browser tab) with its URL. Written
//   synchronously: the next thing to die may be this process.
'use strict';

const path = require('path');
const fs = require('fs');

const LOG_NAME = 'crashes.log';
const MAX_BYTES = 1024 * 1024;

/** One log line: ISO time, the event, then its details as JSON. */
function formatCrashLine(event, details, now = new Date()) {
  return `${now.toISOString()} ${event} ${JSON.stringify(details || {})}\n`;
}

function appendLine(file, line) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Keep one previous log; never let the log grow without end.
    try { if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, file + '.1'); } catch { /* no log yet */ }
    fs.appendFileSync(file, line);
  } catch { /* nowhere to write: nothing else to do */ }
}

/**
 * Start recording. `app` and `crashReporter` are Electron's; `logsDir` is
 * where crashes.log goes. Call before app 'ready' so the crash reporter
 * covers every child process from its launch. `proc` is this process (a
 * stand-in in tests). Returns the log's path.
 */
function setupCrashRecording({ app, crashReporter, logsDir, proc = process }) {
  const file = path.join(logsDir, LOG_NAME);
  try { crashReporter.start({ uploadToServer: false, compress: true }); } catch (err) { appendLine(file, formatCrashLine('crash-reporter-failed', { message: String(err && err.message) })); }
  app.on('child-process-gone', (_e, d) => {
    appendLine(file, formatCrashLine('child-process-gone', { type: d.type, reason: d.reason, exitCode: d.exitCode, serviceName: d.serviceName, name: d.name }));
  });
  app.on('render-process-gone', (_e, wc, d) => {
    if (d && d.reason === 'clean-exit') return;
    let url = '';
    try { url = wc.getURL(); } catch { /* gone */ }
    // A Browser tab's address is cut to its origin: the log says where, not what was read.
    try { if (/^https?:/i.test(url)) url = new URL(url).origin; } catch { /* keep as is */ }
    appendLine(file, formatCrashLine('render-process-gone', { reason: d && d.reason, exitCode: d && d.exitCode, url }));
  });
  // How the app itself ended: a quit leaves these lines; a crash of this
  // process leaves none, only a minidump. So the log tells the two apart.
  app.on('before-quit', () => appendLine(file, formatCrashLine('before-quit', {})));
  proc.on('exit', (code) => appendLine(file, formatCrashLine('main-exit', { code })));
  // A monitor only: Electron's own handling of the error is unchanged.
  proc.on('uncaughtExceptionMonitor', (err) => {
    appendLine(file, formatCrashLine('main-uncaught', { message: String(err && err.message), stack: String(err && err.stack).slice(0, 2000) }));
  });
  return file;
}

module.exports = { setupCrashRecording, formatCrashLine, appendLine, LOG_NAME };
