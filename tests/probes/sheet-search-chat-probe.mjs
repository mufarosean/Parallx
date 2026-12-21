// sheet-search-chat-probe.mjs — a sheet file's cells are found by Find in Files, are in the
// knowledge index, and are what the chat's file tools read; with Worksheets off, none of it.
//
// Boots the built app hidden with a new profile and workspace, makes a sheet
// by keyboard, and reads back what a search, the index and the chat's tools
// (called as the model would call them) get from it.
//
// No language model here. A stand-in answers the embedding calls (a vector
// made from the words of the text), so this proves the plumbing: the text
// that is made, that it is chunked, stored and found again by its words and
// numbers. It does not prove what his embedding model ranks first for a
// question in other words (the app's relevance floor is lifted for the
// stand-in), nor what a model then answers.
//
//   npm run probes -- sheet-search-chat
import fs from 'node:fs/promises';
import http from 'node:http';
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
// Indexing stays on (it is what is probed); suggestions and the heartbeat are off.
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
// Hidden is the default in test mode (electron/main.cjs). Never set PARALLX_SHOW_WINDOW without his word.

const problems = [];
const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };

// ── The stand-in for the embedding model ──
// Ollama's /api/embed on its own port: each text becomes 768 numbers, one
// bucket per word, so texts that share words are near each other.
function standInVector(text) {
  const v = new Array(768).fill(0);
  for (const word of String(text).toLowerCase().match(/[a-z0-9.]+/g) ?? []) {
    let h = 2166136261;
    for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619);
    v[(h >>> 0) % 768] += 1;
  }
  const size = Math.hypot(...v) || 1;
  return v.map((x) => x / size);
}
let embedded = 0;
const standIn = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    if (req.url === '/api/embed') {
      let input = [];
      try { const parsed = JSON.parse(body).input; input = Array.isArray(parsed) ? parsed : [parsed]; } catch { /* an empty answer */ }
      embedded += input.length;
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ model: 'stand-in', embeddings: input.map(standInVector) }));
    } else if (req.url === '/api/tags' || req.url === '/api/ps') {
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [] }));
    } else {
      res.writeHead(404, cors); res.end('{}');
    }
  });
});
const standInUp = await new Promise((resolve) => { standIn.once('error', () => resolve(false)); standIn.listen(11434, '127.0.0.1', () => resolve(true)); });
if (!standInUp) {
  console.log(' FAIL port 11434 is taken (a real Ollama, or another run of this probe): the stand-in for the embedding model cannot start');
  console.log('[probe] 1 problems: the stand-in could not start');
  process.exit(1);
}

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
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(400); } return got; };
const sheetUp = async () => { await page.waitForFunction(() => !!document.querySelector('.ws-pane__sheet')?.__wsHost, null, { timeout: 60000 }); await wait(2500); };
const key = async (k) => { await page.keyboard.press(k); await wait(160); };
const type = async (t) => { await page.keyboard.type(t, { delay: 25 }); await wait(200); };
const clickCell = async (r, c) => {
  const g = await page.evaluate(() => { const el = document.querySelector('.ws-pane__sheet'); const cv = [...el.querySelectorAll('canvas')].find((k) => k.id.startsWith('univer-sheet-main-canvas')); const b = cv.getBoundingClientRect(); const snap = el.__wsHost.getSnapshot(); const s = snap.sheets[snap.sheetOrder[0]]; return { x: b.left, y: b.top, rh: s.rowHeader.width, ch: s.columnHeader.height, cw: s.defaultColumnWidth, rw: s.defaultRowHeight }; });
  await page.mouse.click(g.x + g.rh + c * g.cw + g.cw / 2, g.y + g.ch + r * g.rw + g.rw / 2); await wait(200);
};

// The chat's tools, called as the model calls them.
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const svc = window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' });
  const result = await svc.invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return { content: String(result?.content ?? ''), isError: !!result?.isError };
}, { name, args });
// The knowledge index: which sheet files it holds, and what a question brings back.
const indexedSheets = () => page.evaluate(async () => {
  const store = window.__parallx_workbench__._services.get({ id: 'IVectorStoreService' });
  return [...(await store.getIndexedAtMap('file_chunk')).keys()].filter((k) => k.endsWith('.sheet')).sort();
});
const retrieve = (query) => page.evaluate(async (query) => {
  const svc = window.__parallx_workbench__._services.get({ id: 'IRetrievalService' });
  // The app keeps only passages at least 0.5 alike to the question, a floor set for his embedding
  // model. The stand-in's likeness means nothing, so the floor is lifted here: what is checked is
  // that the rows are in the index and come back, not how a model ranks them.
  const found = await svc.retrieve(query, { minRelevance: 0 });
  return found.map((r) => ({ source: r.sourceId, text: r.text }));
}, query);
const indexDone = () => page.evaluate(() => window.__parallx_workbench__._indexingPipeline?.isInitialIndexComplete === true);
// Find in Files, typed into as a person types.
async function findInFiles(words) {
  await run('search.findInFiles');
  await wait(600);
  await page.keyboard.press('Control+a');
  await page.keyboard.type(words, { delay: 20 });
  await page.keyboard.press('Enter');
  await wait(2500);
  return page.evaluate(() => [...document.querySelectorAll('.search-file-group')].map((g) => ({
    file: (g.querySelector('.search-file-name')?.textContent ?? '').trim(),
    lines: [...g.querySelectorAll('.search-match-item')].map((m) => (m.textContent ?? '').trim()),
  })));
}
const setWorksheets = (on) => page.evaluate(async (on) => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.worksheet', on); }, on);

// A sheet file that is there before the app starts, as one written on another day: found by the first pass.
const older = {
  format: 'parallx-sheet', version: 1,
  workbook: {
    id: 'older', name: 'Trip', appVersion: '0.0.0', locale: 'enUS', styles: { money: { n: { pattern: '$#,##0.00' } } }, sheetOrder: ['a', 'b'],
    sheets: {
      a: { id: 'a', name: 'Flights', rowCount: 100, columnCount: 26, cellData: { 0: { 0: { v: 'Leg' }, 1: { v: 'Fare' } }, 1: { 0: { v: 'Harare to Kigali' }, 1: { v: 318.75, s: 'money', t: 2 } } } },
      b: { id: 'b', name: 'Packing', rowCount: 100, columnCount: 26, cellData: { 0: { 0: { v: 'Binoculars' }, 1: { v: 1, t: 2 } } } },
    },
  },
};
await fs.writeFile(path.join(workspace, 'Trip.sheet'), `${JSON.stringify(older)}\n`);
await fs.writeFile(path.join(workspace, 'notes.md'), '# Notes\n\nNothing about money here.\n');

try {
  await launch();

  // ── A sheet made by hand ──
  await run('worksheet.newSheet', 'Ledger');
  await sheetUp();
  await clickCell(0, 0);
  for (const [a, b] of [['Item', 'Cost'], ['Rent', '1850'], ['Wombat feed', '462.4']]) { await type(a); await key('Tab'); await type(b); await key('Enter'); }
  await clickCell(3, 0); await type('Total'); await key('Tab'); await type('=SUM(B2:B3)'); await key('Enter');
  const ledger = path.join(workspace, 'Ledger.sheet');
  const saved = await until(async () => { try { return JSON.parse(await fs.readFile(ledger, 'utf8')).workbook?.sheets && (await fs.readFile(ledger, 'utf8')).includes('SUM'); } catch { return false; } });
  check('the sheet typed by hand is saved as a sheet file', saved === true, saved);
  await screenshot(app, page, path.join(shots, '1-the-sheet.png'), { keepFocus: true });

  // ── What the chat's read tool is handed ──
  const read = await tool('fs_read_file', { path: 'Ledger.sheet' });
  await fs.writeFile(path.join(root, 'fs_read_file-Ledger.txt'), read.content);
  check('the chat reads the sheet as rows of cells', !read.isError && read.content.includes('A2: Rent | B2: 1850') && read.content.includes('A3: Wombat feed | B3: 462.4'), read.content.slice(-600));
  check('a formula cell reads as its result, with the formula', read.content.includes('B4: 2312.4 (=SUM(B2:B3))'), read.content.slice(-300));
  check('the read names the file as a spreadsheet and its sheet', read.content.includes('# Ledger.sheet') && /A spreadsheet with 1 sheet/.test(read.content) && /## Sheet "/.test(read.content), read.content.slice(0, 900));
  check('none of the file\'s JSON reaches the model', !read.content.includes('cellData') && !read.content.includes('parallx-sheet'), null);
  const trip = await tool('fs_read_file', { path: 'Trip.sheet' });
  check('a formatted amount reads as shown, with the plain number; every sheet is there', trip.content.includes('B2: $318.75 (318.75)') && trip.content.includes('## Sheet "Packing"') && trip.content.includes('A1: Binoculars'), trip.content.slice(-500));
  const grep = await tool('fs_grep_search', { pattern: 'Wombat' });
  check('the chat\'s search finds a label inside a sheet, as its row', !grep.isError && /Ledger\.sheet:\d+/.test(grep.content) && grep.content.includes('A3: Wombat feed | B3: 462.4') && !grep.content.includes('cellData'), grep.content.slice(0, 600));
  const grepNumber = await tool('fs_grep_search', { pattern: '2312.4' });
  check('and a number a formula worked out', grepNumber.content.includes('Ledger.sheet') && grepNumber.content.includes('B4: 2312.4'), grepNumber.content.slice(0, 400));
  const write = await tool('fs_write_file', { path: 'Ledger.sheet', content: 'A1: overwritten' });
  check('the chat cannot write text over a sheet file', write.isError && (await fs.readFile(ledger, 'utf8')).includes('parallx-sheet'), write.content.slice(0, 300));

  // ── Find in Files ──
  const found = await findInFiles('Wombat');
  check('Find in Files finds the label, in the sheet file', found.length === 1 && found[0].file === 'Ledger.sheet', found);
  check('and shows the row it is in, not JSON', found[0]?.lines.some((l) => l.includes('A3: Wombat feed | B3: 462.4')) && !found[0]?.lines.some((l) => l.includes('cellData')), found);
  await screenshot(app, page, path.join(shots, '2-find-a-label.png'), { keepFocus: true });
  const foundNumber = await findInFiles('318.75');
  check('Find in Files finds a number, in the sheet that was already there', foundNumber.some((f) => f.file === 'Trip.sheet' && f.lines.some((l) => l.includes('A2: Harare to Kigali | B2: $318.75 (318.75)'))), foundNumber);
  await screenshot(app, page, path.join(shots, '3-find-a-number.png'), { keepFocus: true });
  await key('Escape');

  // ── The knowledge index (what the chat is given before it answers) ──
  check('the first pass of the index ends (embedding by the stand-in)', (await until(indexDone, 90000)) === true, null);
  const inIndex = await until(async () => { const s = await indexedSheets(); return s.includes('Ledger.sheet') && s.includes('Trip.sheet') ? s : null; }, 45000);
  check('both sheet files are in the index: the one already there, and the one made while the app ran', !!inIndex, await indexedSheets());
  const wombat = await retrieve('Wombat feed');
  check('a question about a label brings back the sheet\'s row', wombat.some((r) => r.source === 'Ledger.sheet' && r.text.includes('A3: Wombat feed | B3: 462.4')), [wombat.map((r) => [r.source, r.text.slice(0, 120)]), await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IRetrievalService' }).getLastTrace?.())]);
  const fare = await retrieve('Harare to Kigali fare');
  check('and one about the other file brings back its row', fare.some((r) => r.source === 'Trip.sheet' && r.text.includes('$318.75')), fare.map((r) => [r.source, r.text.slice(0, 120)]));
  check('what the index holds is the cells, not JSON', ![...wombat, ...fare].some((r) => r.source.endsWith('.sheet') && r.text.includes('cellData')), null);
  check('the stand-in was asked for embeddings (no model answered)', embedded > 0, embedded);

  // An edit is followed: the new label is found once the file is saved and read again.
  await run('file.openFile', ledger); await sheetUp();
  await clickCell(5, 0); await type('Quokka insurance'); await key('Tab'); await type('77'); await key('Enter');
  const edited = await until(async () => { const r = await retrieve('Quokka insurance'); return r.some((x) => x.source === 'Ledger.sheet' && x.text.includes('A6: Quokka insurance | B6: 77')); }, 45000);
  check('a cell typed later is in the index without being asked for', edited === true, (await retrieve('Quokka insurance')).map((r) => [r.source, r.text.slice(0, 160)]));

  // ── Worksheets turned off: nothing of it remains ──
  await setWorksheets(false);
  const gone = await until(async () => (await indexedSheets()).length === 0, 30000);
  check('with Worksheets off, the sheets leave the index', gone === true, await indexedSheets());
  const afterOff = await retrieve('Wombat feed');
  check('and a question no longer brings their cells back', !afterOff.some((r) => r.source.endsWith('.sheet')), afterOff.map((r) => r.source));
  const raw = await tool('fs_read_file', { path: 'Ledger.sheet' });
  check('the file reads as what it is kept as, as any file the app has no reader for', raw.content.includes('parallx-sheet') && !raw.content.includes('A2: Rent | B2: 1850'), raw.content.slice(-300));
  check('the note is still in the index (only the tool\'s files went)', await page.evaluate(async () => (await window.__parallx_workbench__._services.get({ id: 'IVectorStoreService' }).getIndexedAtMap('file_chunk')).has('notes.md')), null);

  // ── And on again ──
  await setWorksheets(true);
  const back = await until(async () => { const s = await indexedSheets(); return s.includes('Ledger.sheet') && s.includes('Trip.sheet'); }, 45000);
  check('turned on again, the sheets are read into the index again', back === true, await indexedSheets());
  const again = await tool('fs_read_file', { path: 'Ledger.sheet' });
  check('and the chat reads cells again', again.content.includes('A6: Quokka insurance | B6: 77'), again.content.slice(-300));
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await screenshot(app, page, path.join(shots, 'stopped.png'), { keepFocus: true }); } catch { /* no window */ }
} finally {
  await app?.close().catch(() => {});
  standIn.close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
