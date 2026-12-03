// browser-video-crash-acceptance.mjs: @acceptance for the Browser video crash fix.
//
// Written from the owner's report before the fix was built, by its verifier;
// the builder does not edit it. The report: opening a YouTube video in the
// Browser extension kills the whole app. The ad before it plays; the app dies
// the moment the main video starts. The same when chat's browser tools open it.
//
// The fix is said to:
//  (a) record crashes: Electron's crashReporter started (no upload) with dumps
//      in <appRoot>/data/crash-dumps, and app 'child-process-gone' (type,
//      reason, exitCode) plus the main window's 'render-process-gone' written
//      to a log file under <appRoot>/data/logs/;
//  (b) keep the app alive through the main video in a user's Browser tab;
//  (c) load tabs the assistant opens (browserOpen) with media paused and muted.
//
// Checks, each read back from the running app or from disk:
//  1. User tab: browser.openUrl on the video, past the ad, watched for 3 min.
//     The app is alive, the main video played >= 30 s, no GPU process died.
//     (Not 60 s: on a fresh signed-out profile YouTube stops this video at
//     about 44 s with its own error, on any build; the app must survive that.)
//  2. Crash recording: crashpad's database exists under data/crash-dumps (it is
//     only made once crashReporter.start ran), getPath('crashDumps') points
//     there, and killing a throwaway utility process leaves a
//     'child-process-gone' line naming it in a log file under data/logs.
//  3. Assistant tab: browserOpen through the real tool handler. Over 15 s the
//     video does not advance (paused or never started) and the tab is muted.
//
// Needs the real graphics card (no --disable-gpu: the bug is in video decode)
// and the network (YouTube). Ollama is blocked. Hidden window, audio muted.
//
//   node tests/probes/browser-video-crash-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { _electron as electron } from 'playwright';

// --skip-user-tab: checks 2 and 3 only, for a quick look; the run then reports a problem.
const SKIP_USER = process.argv.includes('--skip-user-tab');
const VIDEO = 'https://www.youtube.com/watch?v=I9BDywiLEQc';
const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] && !process.argv[2].startsWith('--') ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'video-crash-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
try { await fs.symlink(path.join(repo, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
// A utility process for check 2 to kill: it only idles.
const canary = path.join(root, 'canary.cjs');
await fs.writeFile(canary, 'setInterval(() => {}, 1000);\n');
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_HIDDEN_PROBE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;

const t0 = Date.now();
const note = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`);
const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (ms, label, p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms} ms: ${label}`)), ms))]);
const electronLog = path.join(root, 'electron.log');

let app; let page; let exited = null;
const alive = () => !!app && exited === null;
async function launch() {
  exited = null;
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox'], cwd: repo, env, timeout: 90000 });
  for (const s of [app.process().stdout, app.process().stderr]) s?.on('data', (c) => appendFileSync(electronLog, c));
  app.process().on('exit', (code, signal) => { exited = { code, signal, atS: Math.round((Date.now() - t0) / 1000) }; note(`Electron exited: ${JSON.stringify(exited)}`); });
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (r) => r.abort('connectionrefused'));
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  // The probe's own record of every child process that dies, kept in main and echoed to electron.log (which survives the app).
  await app.evaluate(({ app: a, webContents }) => {
    globalThis.__probeGone = [];
    a.on('child-process-gone', (_e, d) => { globalThis.__probeGone.push({ ...d, at: Date.now() }); console.error('[probe child-process-gone]', JSON.stringify(d)); });
    const watch = (wc) => wc.on('render-process-gone', (_e, d) => console.error('[probe render-process-gone]', wc.id, wc.getURL().slice(0, 80), JSON.stringify(d)));
    webContents.getAllWebContents().forEach(watch);
    a.on('web-contents-created', (_e, wc) => watch(wc));
  });
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(async () => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.browser', true); });
  for (let i = 0; i < 100; i++) {
    if (await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' })._tools.has('browserOpen'))) break;
    await sleep(100);
  }
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const views = () => within(10000, 'view list', page.evaluate(() => window.parallxElectron.browser.view('list', null)));
// A hidden window lays out no pane, so the probe gives the page view a visible size, as the regression probe does.
const showView = (tabId) => page.evaluate((t) => { if (document.hidden) return window.parallxElectron.browser.view('bounds', t, { x: 0, y: 40, width: 1280, height: 720, visible: true }).catch(() => {}); }, tabId).catch(() => {});
// mainFrame.executeJavaScript: webContents.executeJavaScript waits for the load to finish, which a YouTube page may never do.
const js = (wcId, code) => within(10000, 'page script', app.evaluate(({ webContents }, a) => { const wc = webContents.fromId(a.id); return wc && !wc.isDestroyed() ? wc.mainFrame.executeJavaScript(a.code, true) : 'no webContents'; }, { id: wcId, code }));
const VIDEO_STATE = `(() => {
  const v = document.querySelector('#movie_player video') || document.querySelector('video');
  const mp = document.querySelector('#movie_player');
  const skip = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern');
  let skipped = false;
  if (skip && skip.offsetParent !== null) { skip.click(); skipped = true; }
  const err = document.querySelector('.ytp-error');
  return v ? { errorOverlay: err && err.offsetParent !== null ? err.innerText.slice(0, 120) : null, t: v.currentTime, paused: v.paused, muted: v.muted, ended: v.ended, ad: !!(mp && mp.classList.contains('ad-showing')), dur: v.duration, skipped, url: location.href } : { none: true, url: location.href };
})()`;
const probeGone = () => within(5000, 'gone list', app.evaluate(() => globalThis.__probeGone || []));
async function logsMatching(re) {
  const dir = path.join(appRoot, 'data/logs');
  const hits = [];
  let names = [];
  try { names = await fs.readdir(dir, { recursive: true }); } catch { return { dirExists: false, hits }; }
  for (const n of names) {
    const p = path.join(dir, n);
    try { if (!(await fs.stat(p)).isFile()) continue; } catch { continue; }
    const text = await fs.readFile(p, 'utf8').catch(() => '');
    for (const line of text.split(/\r?\n/)) if (re.test(line)) hits.push(`${n}: ${line.slice(0, 240)}`);
  }
  return { dirExists: true, hits };
}
async function capture(wcId, name) {
  try {
    const b64 = await within(10000, 'capture', app.evaluate(async ({ webContents }, id) => (await webContents.fromId(id).capturePage()).toPNG().toString('base64'), wcId));
    await fs.writeFile(path.join(shots, name), Buffer.from(b64, 'base64'));
  } catch (e) { note(`capture ${name} failed: ${e.message}`); }
}

try {
  await launch();

  // ── 1. The user's tab plays the main video and the app lives ──
  if (SKIP_USER) note('check 1 skipped (--skip-user-tab): it counts as a problem');
  else {
  note('check 1: user tab');
  const r1 = { opened: false };
  try {
    const before = new Set((await views()).map((v) => v.tabId));
    await within(20000, 'browser.openUrl', run('browser.openUrl', VIDEO));
    let view = null;
    for (let i = 0; i < 60 && !view; i++) {
      view = (await views()).find((v) => !before.has(v.tabId) && v.kind === 'user') || null;
      if (!view) await sleep(500);
    }
    if (!view) throw new Error('no user tab appeared for the video');
    r1.opened = true;
    await showView(view.tabId);
    // Past the ad: at most 4 minutes of ads and loading.
    let mainStart = null; let mainStartWall = null; let last = null; let adSeen = false; let maxT = null;
    const adDeadline = Date.now() + 240000;
    while (alive() && mainStart === null && Date.now() < adDeadline) {
      await showView(view.tabId);
      last = await js(view.webContentsId, VIDEO_STATE).catch((e) => ({ error: e.message }));
      if (last && last.ad) adSeen = true;
      if (last && !last.none && !last.error && !last.ad && last.t > 0 && !last.paused) { mainStart = last.t; maxT = last.t; mainStartWall = Date.now(); }
      else await sleep(2000);
    }
    r1.adSeen = adSeen; r1.lastBeforeMain = last;
    if (mainStart === null) note(`main video never seen playing: ${JSON.stringify(last)}`);
    else {
      note(`main video playing at ${mainStart.toFixed(1)} s (ad seen: ${adSeen})`);
      // Three minutes of the main video.
      while (alive() && Date.now() - mainStartWall < 180000) {
        await sleep(5000);
        await showView(view.tabId);
        const s = await js(view.webContentsId, VIDEO_STATE).catch((e) => ({ error: e.message }));
        if (s && !s.error && !s.none && !s.ad) { last = s; if (typeof s.t === 'number' && s.t > maxT) maxT = s.t; }
        if (s?.error) note(`read failed: ${s.error}`);
      }
      r1.lastMain = last;
      // The furthest the main video got: on a fresh signed-out profile YouTube itself stops this video at about 44 s ("Something went wrong"), with or without the fix.
      r1.advanced = maxT - mainStart;
      if (alive()) await capture(view.webContentsId, '1-user-tab-main-video.png');
    }
  } catch (e) { r1.error = e.message; }
  const aliveAfter1 = alive();
  let gpuGone = [];
  if (aliveAfter1) gpuGone = (await probeGone().catch(() => [])).filter((d) => d.type === 'GPU');
  const echoed = (await fs.readFile(electronLog, 'utf8').catch(() => '')).split(/\r?\n/).filter((l) => l.includes('[probe child-process-gone]') && l.includes('"GPU"'));
  const appLoggedGpu = (await logsMatching(/child-process-gone.*GPU|GPU.*child-process-gone/)).hits;
  check('1. the app is still running after 3 min of the main video', aliveAfter1 && r1.opened, { alive: aliveAfter1, exited, error: r1.error });
  check('1. the main video played >= 30 s past the ad', typeof r1.advanced === 'number' && r1.advanced >= 30, { advanced: r1.advanced, adSeen: r1.adSeen, last: r1.lastMain || r1.lastBeforeMain, error: r1.error });
  check('1. no GPU process died during playback', gpuGone.length === 0 && echoed.length === 0 && appLoggedGpu.length === 0, { gpuGone, echoed: echoed.slice(0, 3), appLoggedGpu: appLoggedGpu.slice(0, 3) });

  }
  if (SKIP_USER) problems.push('check 1 not run');
  if (!alive()) { note('relaunching for checks 2 and 3'); await launch(); }

  // ── 2. Crashes are recorded ──
  note('check 2: crash recording');
  const dumpsWant = path.join(appRoot, 'data', 'crash-dumps');
  const dumpsPath = await within(5000, 'crashDumps path', app.evaluate(({ app: a }) => a.getPath('crashDumps'))).catch((e) => `error: ${e.message}`);
  const uploads = await within(5000, 'getUploadToServer', app.evaluate(({ crashReporter }) => { try { return crashReporter.getUploadToServer(); } catch (e) { return `error: ${e.message}`; } })).catch((e) => `error: ${e.message}`);
  // Crashpad makes its database (settings.dat, reports/) when crashReporter.start runs; nothing else creates it.
  const dumpEntries = await fs.readdir(dumpsWant).catch(() => null);
  check('2. crash dumps go to <appRoot>/data/crash-dumps', path.resolve(String(dumpsPath)).toLowerCase() === dumpsWant.toLowerCase(), dumpsPath);
  check('2. the crash reporter is started there, uploading nothing', !!dumpEntries && dumpEntries.some((n) => /settings\.dat|reports|attachments/i.test(n)) && uploads === false, { dumpEntries, uploads });

  const logBefore = (await logsMatching(/child-process-gone/)).hits.length;
  let killed = null;
  try {
    const pid = await within(10000, 'fork canary', app.evaluate(async ({ utilityProcess }, file) => {
      const c = utilityProcess.fork(file, [], { serviceName: 'probe-crash-canary', stdio: 'ignore' });
      globalThis.__probeCanary = c;
      await new Promise((r) => { c.once('spawn', r); setTimeout(r, 5000); });
      return c.pid;
    }, canary));
    if (!pid) throw new Error('the canary utility process did not start');
    process.kill(pid);
    killed = pid;
  } catch (e) { note(`canary: ${e.message}`); }
  let probeSaw = []; let logAfter = { hits: [] };
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    probeSaw = (await probeGone().catch(() => [])).filter((d) => d.type === 'Utility');
    logAfter = await logsMatching(/child-process-gone/);
    if (probeSaw.length && logAfter.hits.length > logBefore) break;
  }
  const newLines = logAfter.hits.slice(logBefore);
  check('2. a killed child process is seen by Electron (the probe\'s own listener)', !!killed && probeSaw.length > 0 && alive(), { killed, probeSaw, alive: alive() });
  check('2. the app logs it under data/logs with its type and reason', newLines.some((l) => /Utility/.test(l) && /(killed|crashed|abnormal)/i.test(l)), { dirExists: logAfter.dirExists, newLines: newLines.slice(0, 3) });

  // ── 3. The assistant's tab loads with media paused and muted ──
  note('check 3: assistant tab');
  const r3 = {};
  try {
    const res = await within(60000, 'browserOpen', page.evaluate(async (url) => {
      const svc = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
      const tool = svc._tools.get('browserOpen');
      if (!tool) return { missing: true };
      const tok = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }), turnId: 'turn-1' };
      const r = await tool.handler({ url }, tok, { sessionId: 'chat-video' });
      try { return JSON.parse(r.content); } catch { return { raw: String(r.content).slice(0, 300) }; }
    }, VIDEO));
    r3.open = { status: res.status, tabId: res.tabId, missing: res.missing, error: res.error, raw: res.raw };
    const view = (await views()).find((v) => v.tabId === res.tabId && v.kind === 'agent');
    if (!view) throw new Error('no assistant tab for the video');
    await showView(view.tabId);
    // Wait for the player to exist, then watch 15 s.
    let first = null;
    let seen = null;
    for (let i = 0; i < 60 && !first; i++) { const s = await js(view.webContentsId, VIDEO_STATE).catch((e) => ({ error: e.message })); seen = s; if (s && !s.none && !s.error) first = s; else await sleep(1000); }
    r3.beforePlayer = first ? undefined : { seen, title: await js(view.webContentsId, 'document.title + " | " + document.readyState + " | " + (document.body ? document.body.innerText.slice(0, 160) : "")').catch((e) => e.message) };
    r3.first = first;
    await sleep(15000);
    await showView(view.tabId);
    r3.last = await js(view.webContentsId, VIDEO_STATE).catch((e) => ({ error: e.message }));
    r3.wcMuted = await within(5000, 'isAudioMuted', app.evaluate(({ webContents }, id) => webContents.fromId(id).isAudioMuted(), view.webContentsId)).catch((e) => `error: ${e.message}`);
    await capture(view.webContentsId, '3-assistant-tab.png');
  } catch (e) { r3.error = e.message; }
  const adv3 = r3.first && r3.last && typeof r3.last.t === 'number' ? r3.last.t - r3.first.t : null;
  // The tool's own status may be NAVIGATION_TIMEOUT: a YouTube page keeps loading. What counts is a tab with the player in it.
  check('3. the assistant tab opened the video (its player is there)', !!r3.open?.tabId && !!r3.first, r3);
  check('3. its video does not play (paused, or currentTime still over 15 s)', !!r3.first && !!r3.last && !r3.last.error && (r3.last.paused === true || (adv3 !== null && adv3 < 0.5 && r3.last.t < 1)), { adv3, first: r3.first, last: r3.last });
  check('3. it is muted (webContents or the video element)', r3.wcMuted === true || r3.last?.muted === true, { wcMuted: r3.wcMuted, videoMuted: r3.last?.muted });
  check('3. the app is still running', alive(), exited);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
} finally {
  if (alive()) await within(20000, 'close', app.close()).catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] evidence: ${root}`);
process.exitCode = problems.length ? 1 : 0;
