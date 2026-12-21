// sheet-outside-change-probe.mjs — a sheet file another program writes while its tab is open.
//
// Boots the built app hidden with a new profile and workspace, works on a
// sheet with real keys, writes its file from outside as a sync or a script
// would, and reads back the engine, the files on disk and what the app said.
//
//   npm run probes -- sheet-outside-change
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
// No background indexing, suggestions or heartbeat: the probe is the only thing acting.
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
// Hidden is the default in test mode (electron/main.cjs). Never set PARALLX_SHOW_WINDOW without his word.

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
}
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const wait = (ms) => page.waitForTimeout(ms);

const sheetUp = async () => { await page.waitForFunction(() => !!document.querySelector('.ws-pane__sheet')?.__wsHost, null, { timeout: 60000 }); await wait(2500); };
const cell = (r, c) => page.evaluate(({ r, c }) => document.querySelector('.ws-pane__sheet')?.__wsHost?.probeReadValue(r, c) ?? null, { r, c });
const key = async (k) => { await page.keyboard.press(k); await wait(160); };
const type = async (t) => { await page.keyboard.type(t, { delay: 25 }); await wait(200); };
const clickCell = async (r, c) => {
  const g = await page.evaluate(() => { const el = document.querySelector('.ws-pane__sheet'); const cv = [...el.querySelectorAll('canvas')].find((k) => k.id.startsWith('univer-sheet-main-canvas')); const b = cv.getBoundingClientRect(); const snap = el.__wsHost.getSnapshot(); const s = snap.sheets[snap.sheetOrder[0]]; return { x: b.left, y: b.top, rh: s.rowHeader.width, ch: s.columnHeader.height, cw: s.defaultColumnWidth, rw: s.defaultRowHeight }; });
  await page.mouse.click(g.x + g.rh + c * g.cw + g.cw / 2, g.y + g.ch + r * g.rw + g.rw / 2); await wait(200);
};
const said = () => page.evaluate(() => { const svc = window.__parallx_workbench__._services.get({ id: 'INotificationService' }); const out = (svc?.history ?? []).map((n) => n.message); svc?.clearHistory?.(); return out; });
const activeTab = () => page.evaluate(() => (document.querySelector('.editor-tab-bar .ui-tab[aria-selected="true"]')?.textContent ?? '').trim());
const sheets = async () => (await fs.readdir(workspace)).filter((n) => n.endsWith('.sheet')).sort();
/** The file as another program would write it: the same workbook with one cell given another value. */
const writeOutside = async (file, r, c, value) => {
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  const sheet = data.workbook.sheets[data.workbook.sheetOrder[0]];
  ((sheet.cellData ??= {})[r] ??= {})[c] = { v: value, t: 1 };
  await fs.writeFile(file, `${JSON.stringify(data)}\n`);
};
const cellInFile = async (file, r, c) => { const d = JSON.parse(await fs.readFile(file, 'utf8')); return d.workbook.sheets[d.workbook.sheetOrder[0]].cellData?.[r]?.[c]?.v ?? null; };
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(400); } return got; };

try {
  await launch();
  const file = await run('worksheet.newSheet', 'Ledger');
  await sheetUp();
  await clickCell(0, 0); await type('Rent'); await key('Enter');
  await until(async () => (await cellInFile(file, 0, 0).catch(() => null)) === 'Rent');
  check('what is typed is in the file', (await cellInFile(file, 0, 0)) === 'Rent', await cellInFile(file, 0, 0));
  await said();

  // 1. Nothing unsaved: the tab shows the other program's version, without a word and without a copy.
  await wait(1200);
  await writeOutside(file, 0, 0, 'Changed outside');
  const shown = await until(async () => (await cell(0, 0)) === 'Changed outside');
  check('a tab with nothing unsaved shows the version another program wrote', shown === true, await cell(0, 0));
  check('and says nothing about it', (await said()).length === 0, await said());
  check('and makes no copy', (await sheets()).join() === 'Ledger.sheet', await sheets());
  check('and leaves the file as the other program wrote it', (await cellInFile(file, 0, 0)) === 'Changed outside', await cellInFile(file, 0, 0));
  await screenshot(app, page, path.join(shots, '1-reloaded.png'), { keepFocus: true });

  // 2. The tab still saves its own work afterwards.
  await sheetUp();
  await clickCell(1, 0); await type('Food'); await key('Enter');
  const kept = await until(async () => (await cellInFile(file, 1, 0)) === 'Food');
  check('after that, the tab saves its own changes into the file again', kept === true && (await cellInFile(file, 0, 0)) === 'Changed outside', [await cellInFile(file, 0, 0), await cellInFile(file, 1, 0)]);
  check('and no copy was made for that', (await sheets()).join() === 'Ledger.sheet', await sheets());

  // 3. The same text written again by something else (a sync touching the file): nothing happens.
  await wait(1200);
  await fs.writeFile(file, await fs.readFile(file, 'utf8'));
  await wait(8000);
  check('a file written again with the same contents changes nothing', (await cell(1, 0)) === 'Food' && (await sheets()).join() === 'Ledger.sheet' && (await said()).length === 0, [await cell(1, 0), await sheets()]);

  // 4. Unsaved work on screen when the other program writes: neither version is lost.
  await writeOutside(file, 0, 0, 'Theirs');
  await clickCell(2, 0); await type('Mine'); await key('Enter');
  const copyName = await until(async () => (await sheets()).find((n) => n !== 'Ledger.sheet'));
  check('with unsaved work on screen, that work is kept as a copy beside the file', !!copyName, await sheets());
  const copy = copyName ? path.join(workspace, copyName) : '';
  check('the copy holds what was on screen', !!copy && (await cellInFile(copy, 2, 0)) === 'Mine' && (await cellInFile(copy, 1, 0)) === 'Food', copy ? [await cellInFile(copy, 1, 0), await cellInFile(copy, 2, 0)] : null);
  check("the file keeps the other program's version, without this tab's entry", (await cellInFile(file, 0, 0)) === 'Theirs' && (await cellInFile(file, 2, 0)) === null, [await cellInFile(file, 0, 0), await cellInFile(file, 2, 0)]);
  const words = await until(async () => { const m = await said(); return m.length ? m : null; });
  check('the person is told, naming the copy', !!words?.some((m) => m.includes('changed outside Parallx') && m.includes(copyName)), words);
  await sheetUp();
  check('the copy is the tab now open, showing the work', (await activeTab()).includes(copyName.replace('.sheet', '')) && (await cell(2, 0)) === 'Mine', [await activeTab(), await cell(2, 0)]);
  await screenshot(app, page, path.join(shots, '4-copy-open.png'), { keepFocus: true });
  await wait(4000);
  check('and nothing wrote the tab over the file afterwards', (await cellInFile(file, 0, 0)) === 'Theirs' && (await cellInFile(file, 2, 0)) === null, [await cellInFile(file, 0, 0), await cellInFile(file, 2, 0)]);
  await run('file.openFile', file);
  await until(async () => (await activeTab()).startsWith('Ledger') && !(await activeTab()).includes('2') && (await cell(0, 0)) === 'Theirs');
  check("the file's own tab shows the other program's version", (await cell(0, 0)) === 'Theirs' && (await cell(2, 0)) === null, [await activeTab(), await cell(0, 0), await cell(2, 0)]);

  // 5. Another program leaves something that is not a sheet: said in words, the file left alone.
  await sheetUp();
  await said();
  await wait(1200);
  await fs.writeFile(file, 'not a sheet at all');
  const refused = await until(() => page.evaluate(() => /could not be opened as a sheet/.test(document.querySelector('.ws-pane')?.textContent ?? '')));
  check('a file another program left unreadable is refused in words', refused === true, await page.evaluate(() => (document.querySelector('.ws-pane')?.textContent ?? '').slice(0, 160)));
  await wait(3000);
  check('and is left as it was written', (await fs.readFile(file, 'utf8')) === 'not a sheet at all', (await fs.readFile(file, 'utf8')).slice(0, 60));
  await screenshot(app, page, path.join(shots, '5-refused.png'), { keepFocus: true });
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await screenshot(app, page, path.join(shots, 'stopped.png'), { keepFocus: true }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
