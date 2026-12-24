// sheet-range-block-probe.mjs — a live piece of a sheet inside a page: the Sheet Range block
// draws a range of a sheet file from its saved values and follows the file.
//
// Boots the built app hidden with a new profile and a workspace that holds one sheet file,
// puts the block on pages (the / menu, Choose Sheet…, and the command that makes a page with a
// block), changes the sheet in its own tab and from outside the app, and reads the block.
//
//   npm run probes -- sheet-range-block
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import { screenshot, openBlockList } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
const shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), path.join(workspace, 'Money'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 10000, step = 200) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const must = (v, what) => { if (!v) throw new Error(`not found: ${what}`); return v; };

// The sheet of the drawing he picked: a budget, A1:E7, amounts in a money format, a total row in bold.
const FILE = 'Money/Budget 2026.sheet';
const sheetPath = path.join(workspace, FILE);
const ROWS = [['Rent', 1450, 1450, 1450], ['Groceries', 612.4, 580.15, 655.02], ['Transport', 148, 152.5, 139.9], ['Utilities', 210.31, 198.77, 221.25], ['Studying', 489, 495, 615]];
function workbook(rows) {
  const cellData = { 0: Object.fromEntries(['Category', 'Jan', 'Feb', 'Mar', 'Quarter'].map((v, c) => [c, { v, s: 'bold' }])) };
  rows.forEach((r, i) => { cellData[i + 1] = { 0: { v: r[0] }, 1: { v: r[1], t: 2, s: 'money' }, 2: { v: r[2], t: 2, s: 'money' }, 3: { v: r[3], t: 2, s: 'money' }, 4: { v: Math.round((r[1] + r[2] + r[3]) * 100) / 100, t: 2, s: 'money', f: `=SUM(B${i + 2}:D${i + 2})` } }; });
  const n = rows.length + 1;
  const sum = (c) => Math.round(rows.reduce((a, r) => a + (c < 4 ? r[c] : r[1] + r[2] + r[3]), 0) * 100) / 100;
  cellData[n] = { 0: { v: 'Total', s: 'bold' }, ...Object.fromEntries([1, 2, 3, 4].map((c) => [c, { v: sum(c), t: 2, s: 'boldmoney', f: `=SUM(${'ABCDE'[c]}2:${'ABCDE'[c]}${n})` }])) };
  return { format: 'parallx-sheet', version: 1, workbook: { id: 'budget', name: 'Budget 2026', appVersion: '0.0.0', locale: 'enUS', styles: { bold: { bl: 1 }, money: { n: { pattern: '#,##0.00' } }, boldmoney: { bl: 1, n: { pattern: '#,##0.00' } } }, sheetOrder: ['a', 'b'], sheets: { a: { id: 'a', name: 'Budget', rowCount: 100, columnCount: 26, cellData }, b: { id: 'b', name: 'Notes', rowCount: 100, columnCount: 26, cellData: {} } } } };
}
await fs.writeFile(sheetPath, `${JSON.stringify(workbook(ROWS))}\n`);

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
const close = async () => { await app?.close().catch(() => {}); app = null; };
const run = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const hasCommand = (id) => page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id);
const setWorksheets = async (on) => {
  await page.evaluate(async (on) => { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.worksheet', on); }, on);
  must(await until(async () => (await hasCommand('worksheet.newSheet')) === on, 30000), `Worksheets turned ${on ? 'on' : 'off'}`);
  await sleep(1200);
};
// Taken twice: the hidden window's first capture after a change can be the frame before it.
const shot = async (name) => { const file = path.join(shots, `${name}.png`); await screenshot(app, page, file, { keepFocus: true }); await sleep(300); if (!(await screenshot(app, page, file, { keepFocus: true }))) console.log(`   note: no screenshot ${name}`); };
/** The Sheet Range block on the page in front: its bar's title and buttons, its table, its note, how its numbers are set. */
const block = () => page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('.canvas-toolblock[data-block-type="parallx.worksheet.range"]')).filter((n) => n.getClientRects().length).pop();
  if (!b) return null;
  const cells = b.querySelector('.ws-range__scroll');
  const num = b.querySelector('.ws-range__cell--number'); const bold = b.querySelector('.ws-range__cell--bold');
  return {
    title: (b.querySelector('.canvas-toolblock__title')?.textContent || '').trim(),
    letters: Array.from(b.querySelectorAll('thead th')).map((n) => n.textContent),
    rows: Array.from(b.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.children).map((c) => c.textContent)),
    note: (b.querySelector('.canvas-toolblock__note')?.textContent || '').trim(),
    text: (b.innerText || '').replace(/\s+/g, ' '),
    buttons: Array.from(b.querySelectorAll('button')).filter((n) => n.getClientRects().length).map((n) => (n.textContent || n.getAttribute('aria-label') || '').trim()),
    name: cells?.getAttribute('aria-label') || '', tab: cells ? cells.tabIndex : null,
    numberAlign: num ? getComputedStyle(num).textAlign : '', boldWeight: bold ? Number(getComputedStyle(bold).fontWeight) : 0,
  };
});
async function press(label, scope = '.canvas-toolblock[data-block-type="parallx.worksheet.range"]') {
  const pt = must(await until(() => page.evaluate(({ label, scope }) => {
    const b = Array.from(document.querySelectorAll(`${scope} button`)).find((n) => n.getClientRects().length && !n.disabled && (n.textContent || '').trim() === label);
    if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, { label, scope }), 8000), `the button ${label}`);
  await page.mouse.click(pt.x, pt.y);
}
const sheetInFront = () => page.evaluate(() => { const el = Array.from(document.querySelectorAll('.ws-pane__sheet')).find((n) => n.getClientRects().length); return !!(el && el.__wsHost); });
const pagesHolding = (what) => { const d = new DatabaseSync(path.join(workspace, '.parallx', 'data.db'), { readOnly: true }); try { return d.prepare('SELECT title, content FROM pages WHERE content LIKE ?').all(`%${what}%`); } catch { return []; } finally { d.close(); } };

const WANT = [['1', 'Category', 'Jan', 'Feb', 'Mar', 'Quarter'], ['2', 'Rent', '1,450.00', '1,450.00', '1,450.00', '4,350.00'], ['3', 'Groceries', '612.40', '580.15', '655.02', '1,847.57'], ['4', 'Transport', '148.00', '152.50', '139.90', '440.40'], ['5', 'Utilities', '210.31', '198.77', '221.25', '630.33'], ['6', 'Studying', '489.00', '495.00', '615.00', '1,599.00'], ['7', 'Total', '2,909.71', '2,876.42', '3,081.17', '8,867.30']];

try {
  await launch();
  await setWorksheets(true);

  // 1. From the / menu, on a new page.
  await run('canvas.newPage');
  const line = page.locator('.canvas-tiptap-editor > p').last();
  await line.waitFor({ state: 'visible', timeout: 15000 });
  await line.click();
  await page.keyboard.type('/sheet range', { delay: 30 });
  await sleep(900);
  const offered = await page.evaluate(() => Array.from(document.querySelectorAll('[role="option"], [role="menuitem"], .canvas-slash-item, .slash-menu-item')).filter((n) => n.getClientRects().length).map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()));
  await page.keyboard.press('Enter');
  const empty = must(await until(async () => { const b = await block(); return b && b.buttons.includes('Choose Sheet…') ? b : null; }, 10000), 'the Sheet Range block with Choose Sheet…');
  await shot('1-block-empty');
  check('1.1 the / menu offers Sheet Range, and the block it makes says what it is and offers Choose Sheet…', offered.some((t) => /Sheet Range/.test(t)) && /part of a sheet/.test(empty.text) && empty.rows.length === 0, { offered: offered.slice(0, 6), text: empty.text });
  await press('Choose Sheet…');
  await sleep(900);
  await page.keyboard.press('Enter');
  const whole = must(await until(async () => { const b = await block(); return b && b.rows.length ? b : null; }, 10000), 'the range drawn after a sheet is chosen');
  await sleep(400);
  await shot('2-whole-sheet');
  check('1.2 the sheet chosen: everything it holds is drawn, as the sheet shows it (money format, the formulas\' results)', JSON.stringify(whole.rows) === JSON.stringify(WANT) && JSON.stringify(whole.letters) === JSON.stringify(['', 'A', 'B', 'C', 'D', 'E']), whole.rows);
  check('1.3 its bar names the file, the sheet and the range, and offers Open Sheet', whole.title === 'Budget 2026.sheet · Budget · A1:E7' && whole.buttons.includes('Open Sheet'), { title: whole.title, buttons: whole.buttons });
  check('1.4 numbers are set to the right, the bold row is bold, and the cells are one thing the keys reach, with a name', whole.numberAlign === 'right' && whole.boldWeight >= 600 && whole.tab === 0 && whole.name === 'Budget 2026.sheet, sheet Budget, cells A1 to E7. Enter makes them the sheet itself, to work in.', { align: whole.numberAlign, weight: whole.boldWeight, tab: whole.tab, name: whole.name });
  await sleep(1500);
  const kept = pagesHolding('parallx.worksheet.range');
  check('1.5 the page keeps where the range is, never its numbers', kept.length === 1 && kept[0].content.includes('Money/Budget 2026.sheet') && !kept[0].content.includes('8,867.30') && !kept[0].content.includes('8867.3'), kept.map((p) => p.content.slice(0, 300)));

  // 2. A part of it, on a page made with the block.
  await run('canvas.newPageWithBlock', 'parallx.worksheet.range', { file: FILE, sheet: 'Budget', range: 'A1:B3' }, 'October Review');
  const part = must(await until(async () => { const b = await block(); return b && b.title.endsWith('A1:B3') && b.rows.length ? b : null; }, 15000), 'the block for A1:B3');
  check('2.1 a range asked for is the only part drawn', JSON.stringify(part.rows) === JSON.stringify(WANT.slice(0, 3).map((r) => r.slice(0, 3))), part.rows);

  // 3. The file changed from outside the app: the page follows without being opened again.
  const dearer = ROWS.map((r) => (r[0] === 'Rent' ? ['Rent', 1600, 1450, 1450] : r));
  await fs.writeFile(sheetPath, `${JSON.stringify(workbook(dearer))}\n`);
  const followed = await until(async () => { const b = await block(); return b && b.rows[1] && b.rows[1][2] === '1,600.00' ? b : null; }, 12000);
  await shot('3-followed-outside-change');
  check('3.1 the sheet saved by another program: the page shows the new value within a few seconds', !!followed, (await block())?.rows);

  // 4. Open Sheet, a cell changed in the sheet's own tab, back to the page.
  await press('Open Sheet');
  must(await until(sheetInFront, 60000), 'the sheet in its own tab');
  await sleep(2500);
  const typed = await page.evaluate(() => { const el = Array.from(document.querySelectorAll('.ws-pane__sheet')).find((n) => n.getClientRects().length); const cv = Array.from(el.querySelectorAll('canvas')).find((k) => k.id.startsWith('univer-sheet-main-canvas')); const b = cv.getBoundingClientRect(); return { x: b.x + 46 + 40, y: b.y + 20 + 10 + 20 }; });
  // A2 ("Rent"): clicked, typed over, Enter.
  await page.mouse.click(typed.x, typed.y);
  await sleep(300);
  await page.keyboard.type('Housing', { delay: 30 });
  await page.keyboard.press('Enter');
  const saved = await until(async () => (await fs.readFile(sheetPath, 'utf8')).includes('Housing'), 15000);
  await shot('4-sheet-edited');
  check('4.1 Open Sheet opens the sheet in its tab, and a cell typed there is saved to the file', !!saved, { saved: !!saved });
  await run('canvas.newPageWithBlock', 'parallx.worksheet.range', { file: FILE, sheet: '', range: '' }, 'After The Edit');
  const after = await until(async () => { const b = await block(); return b && b.rows.some((r) => r.includes('Housing')) ? b : null; }, 15000);
  await shot('5-page-after-edit');
  check('4.2 a page shows what was typed in the sheet', !!after, (await block())?.rows);

  // 4b. The range chosen by selecting cells in the sheet.
  // After the Enter the sheet's keys are on A3: up and right to B2, then Shift with the arrows to C3.
  const sheetTab = await page.evaluate(() => { const t = Array.from(document.querySelectorAll('[role="tab"]')).find((n) => n.getClientRects().length && /Budget 2026/.test(n.textContent || '')); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (sheetTab) { await page.mouse.click(sheetTab.x, sheetTab.y); await sleep(1500); }
  await page.mouse.click(typed.x, typed.y);
  await sleep(300);
  for (const k of ['ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowDown']) { await page.keyboard.press(k); await sleep(200); }
  const pagesBefore = pagesHolding('parallx.worksheet.range').length;
  const shown = await run('worksheet.showCellsInPage');
  const fromCells = await until(async () => { const b = await block(); return b && b.title.endsWith('B2:C3') && b.rows.length === 2 ? b : null; }, 15000);
  await shot('5b-page-from-selected-cells');
  check('4.3 Show Selected Cells in a New Page: a page is made with those cells only, and it follows the sheet', shown === true && !!fromCells && JSON.stringify(fromCells.rows) === JSON.stringify([['2', '1,600.00', '1,450.00'], ['3', '612.40', '580.15']]) && fromCells.title === 'Budget 2026.sheet · Budget · B2:C3', { shown, block: await block() });
  await sleep(1500);
  check('4.4 that page is a new one, and keeps the file, the sheet and the range', pagesHolding('parallx.worksheet.range').length === pagesBefore + 1 && pagesHolding('"range":"B2:C3"').length === 1, { before: pagesBefore, now: pagesHolding('parallx.worksheet.range').length });
  // The same on a block already on a page: its menu takes the cells selected in the sheet's tab.
  await run('canvas.newPageWithBlock', 'parallx.worksheet.range', { file: FILE, sheet: '', range: '' }, 'Take The Selection');
  must(await until(async () => { const b = await block(); return b && b.rows.length === 7 ? b : null; }, 15000), 'the whole sheet on a page, before the selection is taken');
  await openBlockList(page.locator('.canvas-toolblock[data-block-type="parallx.worksheet.range"]').last());
  await press('Use Selected Cells');
  const took = await until(async () => { const b = await block(); return b && b.title.endsWith('B2:C3') && b.rows.length === 2 ? b : null; }, 10000);
  check('4.5 Use Selected Cells in the block\'s menu: the block shows the cells selected in the sheet', !!took, await block());

  // 4c. One cell's value inside a sentence.
  const inline = () => page.evaluate(() => { const n = Array.from(document.querySelectorAll('.canvas-toolinline')).filter((x) => x.getClientRects().length).pop(); if (!n) return null; const line = n.closest('p'); return { value: n.querySelector('.ws-value__value')?.textContent || '', from: n.querySelector('.ws-value__from')?.textContent || '', text: (n.textContent || '').trim(), title: n.getAttribute('title') || n.querySelector('.ws-value')?.getAttribute('title') || '', name: n.querySelector('.ws-value')?.getAttribute('aria-label') || '', line: (line?.textContent || '').trim(), off: n.classList.contains('canvas-toolinline--off') }; });
  await run('canvas.newPage');
  const sentence = page.locator('.canvas-tiptap-editor > p').last();
  await sentence.waitFor({ state: 'visible', timeout: 15000 });
  await sentence.click();
  await page.keyboard.type('The quarter came to /sheet value', { delay: 25 });
  await sleep(900);
  const offeredValue = await page.evaluate(() => Array.from(document.querySelectorAll('[role="option"], [role="menuitem"], .canvas-slash-item, .slash-menu-item')).filter((n) => n.getClientRects().length).map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()));
  await page.keyboard.press('Enter');
  await sleep(1200);
  await page.keyboard.press('Enter'); // the sheet file, the only one
  const box = must(await until(() => page.evaluate(() => { const i = Array.from(document.querySelectorAll('.parallx-modal-box input, .parallx-quickpick input, [role="dialog"] input')).find((n) => n.getClientRects().length); return i ? { value: i.value } : null; }), 8000), 'the question for the cell');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Budget!E7', { delay: 25 });
  await page.keyboard.press('Enter');
  const placed = must(await until(async () => { const v = await inline(); return v && v.value ? v : null; }, 10000), 'the value in the line');
  await page.keyboard.type(' in all.', { delay: 25 });
  await sleep(700);
  await shot('5c-value-in-a-sentence');
  const lineNow = await inline();
  check('4.6 /sheet value asks for the sheet and the cell (offering the cell selected in the sheet), and puts the value in the line with where it is from', offeredValue.some((t) => /Sheet Value/.test(t)) && box.value === 'Budget!B2' && placed.value === '9,017.30' && placed.from === 'Budget!E7' && /^The quarter came to\s*9,017.30\s*Budget!E7\s*in all\.$/.test(lineNow.line), { offered: offeredValue.slice(0, 5), offeredCell: box.value, placed, line: lineNow.line });
  check('4.7 it has a name a screen reader reads, and says where it is from', placed.name === '9,017.30, from Budget!E7 in Budget 2026.sheet' && /Budget!E7 in Budget 2026.sheet/.test(placed.title), placed);
  await sleep(1500);
  const keptValue = pagesHolding('parallx.worksheet.value');
  check('4.8 the page keeps the file, the sheet and the cell, never the number', keptValue.length === 1 && keptValue[0].content.includes('"cell":"E7"') && !keptValue[0].content.includes('9,017.30') && !keptValue[0].content.includes('9017.3'), keptValue.map((p) => p.content.slice(0, 400)));
  // Undo and redo across the piece: it goes and comes back whole, and no question is asked again.
  const asked = () => page.evaluate(() => Array.from(document.querySelectorAll('.parallx-modal-box input, .parallx-quickpick input, .parallx-quickpick-row')).some((n) => n.getClientRects().length));
  let askedOnUndo = false;
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Control+z'); await sleep(250); askedOnUndo = askedOnUndo || await asked(); }
  const undone = { piece: await inline(), text: await page.evaluate(() => (Array.from(document.querySelectorAll('.canvas-tiptap-editor')).find((n) => n.getClientRects().length)?.textContent || '').trim()) };
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Control+Shift+z'); await sleep(250); askedOnUndo = askedOnUndo || await asked(); }
  const redone = await until(async () => { const v = await inline(); return v && v.value === '9,017.30' ? v : null; }, 6000);
  check('4.8b undone all the way and redone: the piece goes and comes back whole with its value, the typing can be undone, and nothing is asked again', !askedOnUndo && !undone.piece && undone.text === '' && !!redone && /^The quarter came to\s*9,017.30\s*Budget!E7\s*in all\.$/.test(redone.line), { askedOnUndo, undone, redone });
  const cheaper = dearer.map((r) => (r[0] === 'Rent' ? ['Housing', 1000, 1000, 1000] : r));
  await fs.writeFile(sheetPath, `${JSON.stringify(workbook(cheaper))}\n`);
  const followedValue = await until(async () => { const v = await inline(); return v && v.value === '7,517.30' ? v : null; }, 12000);
  check('4.9 the sheet changed: the value in the sentence follows within a few seconds', !!followedValue, await inline());
  await setWorksheets(false);
  const valueOff = await until(async () => { const v = await inline(); return v && v.off ? v : null; }, 10000);
  await shot('5d-value-worksheets-off');
  check('4.10 Worksheets turned off: the sentence shows no number, the piece names Worksheets and says how to see it', !!valueOff && valueOff.text === 'Worksheets' && /Worksheets, which is turned off/.test(valueOff.title) && !/7,517/.test(valueOff.line), valueOff);
  await setWorksheets(true);
  const valueOn = await until(async () => { const v = await inline(); return v && v.value === '7,517.30' ? v : null; }, 15000);
  check('4.11 turned on again: the value is back', !!valueOn, await inline());

  // 5. Enter on the cells makes the range the sheet itself, in the page.
  await run('canvas.newPageWithBlock', 'parallx.worksheet.range', { file: FILE, sheet: '', range: '' }, 'Edit It Here');
  must(await until(async () => { const b = await block(); return b && b.rows.length === 7 ? b : null; }, 15000), 'a block to press Enter on');
  await page.evaluate(() => { const c = Array.from(document.querySelectorAll('.ws-range__scroll')).find((n) => n.getClientRects().length); c.focus(); });
  const ring = await page.evaluate(() => document.activeElement?.classList.contains('ws-range__scroll'));
  const pageTab = await page.evaluate(() => (Array.from(document.querySelectorAll('[role="tab"][aria-selected="true"]')).map((t) => (t.textContent || '').trim()).filter((t) => /Edit It Here/.test(t))[0] || ''));
  await page.keyboard.press('Enter');
  const liveIn = await until(() => page.evaluate(() => { const b = Array.from(document.querySelectorAll('.canvas-toolblock[data-block-type="parallx.worksheet.range"]')).filter((n) => n.getClientRects().length).pop(); const el = b && b.querySelector('.ws-range__live .ws-pane__sheet'); if (!el || !el.__wsHost) return null; const cv = Array.from(el.querySelectorAll('canvas')).find((k) => k.id.startsWith('univer-sheet-main-canvas')); if (!cv) return null; const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, tab: (Array.from(document.querySelectorAll('[role="tab"][aria-selected="true"]')).map((t) => (t.textContent || '').trim()).filter((t) => /Edit It Here/.test(t))[0] || ''), buttons: Array.from(b.querySelectorAll('.canvas-toolblock__bar button')).filter((n) => n.getClientRects().length).map((n) => (n.textContent || '').trim()) }; }), 60000);
  await sleep(2500);
  await shot('8-live-in-the-page');
  check('5.1 with the keys on the cells, Enter makes the range the live sheet inside the page (the page stays in front), with Done on the block', ring && !!liveIn && /^Edit It Here/.test(pageTab) && liveIn.tab === pageTab && liveIn.w > 300 && liveIn.h > 150 && liveIn.buttons.includes('Done'), { ring, liveIn, pageTab });
  // A3 ("Groceries"): clicked in the live sheet, typed over, Enter; then Done.
  if (liveIn) { await page.mouse.click(liveIn.x + 46 + 40, liveIn.y + 20 + 10 + 40); await sleep(300); await page.keyboard.type('Food', { delay: 30 }); await page.keyboard.press('Enter'); await sleep(400); await press('Done'); }
  const afterLive = await until(async () => { const b = await block(); return b && b.rows.some((r) => r.includes('Food')) ? b : null; }, 20000);
  await shot('9-after-done');
  const savedLive = (await fs.readFile(sheetPath, 'utf8')).includes('Food');
  check('5.2 a cell typed there and Done pressed: it is saved to the sheet\'s file, and the page shows the table again with the new value', !!afterLive && savedLive && afterLive.rows.length === 7 && afterLive.buttons.includes('Open Sheet'), { saved: savedLive, block: await block() });

  // 6. The file taken away, then Worksheets turned off and on.
  await run('canvas.newPageWithBlock', 'parallx.worksheet.range', { file: FILE, sheet: 'Budget', range: 'A1:B2' }, 'Gone And Back');
  must(await until(async () => { const b = await block(); return b && b.rows.length === 2 ? b : null; }, 15000), 'the block before its file is moved');
  await fs.rename(sheetPath, path.join(workspace, 'Money', 'Old Budget.sheet'));
  const gone = await until(async () => { const b = await block(); return b && /is not in the workspace/.test(b.text) ? b : null; }, 12000);
  await shot('6-file-gone');
  check('6.1 the file renamed outside: the block says it is not in the workspace and what to do, and draws no stale numbers', !!gone && gone.rows.length === 0, (await block())?.text);
  await fs.rename(path.join(workspace, 'Money', 'Old Budget.sheet'), sheetPath);
  const backAgain = await until(async () => { const b = await block(); return b && b.rows.length === 2 ? b : null; }, 12000);
  check('6.2 the file back in its place: the range is drawn again', !!backAgain, (await block())?.text);
  await setWorksheets(false);
  const off = await until(async () => { const b = await block(); return b && b.rows.length === 0 ? b : null; }, 10000);
  await shot('7-worksheets-off');
  check('6.3 Worksheets turned off: the block draws nothing of the sheet and says what it needs', !!off && /Worksheets/.test(off.text), off?.text);
  await setWorksheets(true);
  const on = await until(async () => { const b = await block(); return b && b.rows.length === 2 ? b : null; }, 15000);
  check('6.4 turned on again: the block is as it was', !!on && on.title.endsWith('A1:B2'), (await block())?.text);
} catch (err) {
  console.log(`[probe] stopped: ${err?.stack ?? err}`);
  problems.push('the probe stopped');
  try { await shot('stopped'); } catch { /* no window */ }
} finally {
  await close();
}
console.log(`\n[probe] page errors: ${errors.length}`);
for (const e of errors.slice(0, 8)) console.log('  ' + e);
if (errors.length) problems.push('page errors');
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}`);
console.log(`[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
