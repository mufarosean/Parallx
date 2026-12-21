// edit-as-sheet-probe.mjs — Edit As Sheet on an Excel file, from the viewer's More Actions.
//
// Boots the built app hidden with a new profile and workspace holding a real
// .xlsx, opens it, picks Edit As Sheet with the mouse, and reads back the
// engine, the files on disk and what the app said.
//
//   npm run probes -- edit-as-sheet
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot } from './scene.mjs';
import * as XLSX from 'xlsx';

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
const names = async () => (await fs.readdir(workspace)).filter((n) => /\.(sheet|xlsx)$/.test(n)).sort();
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(400); } return got; };
const centre = (sel, text) => page.evaluate(({ sel, text }) => { const el = [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length && (!text || (e.textContent ?? '').trim().startsWith(text))); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, { sel, text });
const snapshot = () => page.evaluate(() => document.querySelector('.ws-pane__sheet').__wsHost.getSnapshot());

// A real workbook: two sheets, a sum, a formula across sheets, and a sheet hidden in Excel.
const wb = XLSX.utils.book_new();
const costs = XLSX.utils.aoa_to_sheet([['Item', 'Cost'], ['Rent', 2000], ['Food', 462.4]]);
costs.B4 = { t: 'n', f: 'SUM(B2:B3)', v: 2462.4 }; costs['!ref'] = 'A1:B4';
XLSX.utils.book_append_sheet(wb, costs, 'Costs');
const summary = XLSX.utils.aoa_to_sheet([['Total']]);
summary.B1 = { t: 'n', f: 'Costs!B4*2', v: 4924.8 }; summary['!ref'] = 'A1:B1';
XLSX.utils.book_append_sheet(wb, summary, 'Summary');
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['rate', 0.05]]), 'Lookup');
wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 0 }, { Hidden: 1 }] };
const xlsx = path.join(workspace, 'Budget.xlsx');
await fs.writeFile(xlsx, Buffer.from(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
const before = await fs.readFile(xlsx);

try {
  await launch();
  await run('file.openFile', xlsx);
  await until(() => page.evaluate(() => !!document.querySelector('.excel-toolbar')));
  const more = await until(() => centre('.excel-toolbar .editor-more-actions'));
  check("the Excel viewer has a More Actions button", !!more, more);
  await page.mouse.click(more.x, more.y); await wait(400);
  await screenshot(app, page, path.join(shots, '1-more-actions.png'), { keepFocus: true });
  const entry = await until(() => centre('.context-menu-item, [role="menuitem"]', 'Edit As Sheet'), 5000);
  check('it offers Edit As Sheet', !!entry, await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"], .context-menu-item')].map((e) => e.textContent.trim())));
  await page.mouse.click(entry.x, entry.y);
  await sheetUp();
  check('a sheet file is made beside the Excel file', (await names()).join() === 'Budget.sheet,Budget.xlsx', await names());
  check('and it is the tab now open', (await activeTab()).startsWith('Budget.sheet'), await activeTab());
  check('the values came across', (await cell(1, 0)) === 'Rent' && (await cell(2, 1)) === 462.4, [await cell(1, 0), await cell(2, 1)]);
  check('a formula is still a formula, and computes', (await cell(3, 1)) === 2462.4, await cell(3, 1));
  const snap = await snapshot();
  check('every sheet came, in order, the hidden one still hidden', snap.sheetOrder.map((id) => `${snap.sheets[id].name}${snap.sheets[id].hidden ? ' (hidden)' : ''}`).join() === 'Costs,Summary,Lookup (hidden)', snap.sheetOrder.map((id) => [snap.sheets[id].name, snap.sheets[id].hidden]));
  const words = await said();
  check('the person is told the Excel file is unchanged and what does not come across', words.some((m) => m.includes('Budget.xlsx') && m.includes('unchanged') && m.includes('Charts')), words);
  await screenshot(app, page, path.join(shots, '2-sheet-made.png'), { keepFocus: true });

  // The sheet is a working one: an edit recomputes, here and on the sheet that reads it, and is saved.
  await clickCell(1, 1); await type('3000'); await key('Enter');
  check('an edit recomputes the sum', (await until(async () => (await cell(3, 1)) === 3462.4)) === true, await cell(3, 1));
  const file = path.join(workspace, 'Budget.sheet');
  const savedRent = await until(async () => { const d = JSON.parse(await fs.readFile(file, 'utf8')); return d.workbook.sheets.s0.cellData[1][1].v === 3000; });
  check('the edit is saved in the sheet file', savedRent === true, null);
  const across = await page.evaluate(() => { const h = document.querySelector('.ws-pane__sheet').__wsHost; const s = h.getSnapshot(); return s.sheets.s1.cellData[0][1]; });
  check('the formula on the other sheet reads the new sum', across?.v === 6924.8, across);
  check('the Excel file is byte for byte as it was', Buffer.compare(before, await fs.readFile(xlsx)) === 0, null);

  // Again: a second sheet file, never over the first.
  await said();
  const second = await run('worksheet.editAsSheet', xlsx);
  await until(async () => (await names()).length === 3);
  check('asked again, it makes a second file and leaves the first', (await names()).join() === 'Budget 2.sheet,Budget.sheet,Budget.xlsx' && String(second).endsWith('Budget 2.sheet'), [await names(), second]);

  // Not a workbook: said in words, nothing made.
  const bad = path.join(workspace, 'Broken.xlsx');
  await fs.writeFile(bad, 'this is not a workbook');
  await said();
  const none = await run('worksheet.editAsSheet', bad);
  const sorry = await until(async () => { const m = await said(); return m.length ? m : null; }, 6000);
  check('a file that is not a workbook is refused in words and nothing is made', none == null && !!sorry?.some((m) => m.includes('Broken.xlsx') && m.includes('could not be made')) && !(await names()).includes('Broken.sheet'), [none, sorry, await names()]);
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
