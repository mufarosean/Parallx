// worksheet-home-probe.mjs — Worksheets is a spreadsheet tool with one place, in the real app, hidden
// Run: npm run build, then xvfb-run -a node tests/probes/worksheet-home-probe.mjs <new folder>
//
//   A  Home lists the workspace's sheets and Excel files, last changed first; a press opens one, an Excel file in
//      its viewer; New Sheet… makes one that takes its place at the top; a row's menu by mouse and by the keys.
//   B  The addresses, tabs and commands of the screens that are gone open Home, and nothing complains. A workspace
//      that never held practice gets none of its tables.
//   C  The scratch sheet keeps what is on it when its tab is left; its settings act on it at once.
//   D  A page that holds the Practice Problems block of an older build still shows it, by the tool that has it now.
import fs from 'node:fs/promises'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { boot, repo } from './mockup-app.mjs';
const XLSX = createRequire(import.meta.url)('xlsx');

const root = path.resolve(process.argv[2] || `test-results/probe-worksheet-home-${Date.now()}`);
const ws = path.join(root, 'workspace');
await fs.mkdir(path.join(root, 'app', 'ext'), { recursive: true });
await fs.mkdir(path.join(ws, 'Exam'), { recursive: true });
await fs.cp(path.join(repo, 'ext', 'study'), path.join(root, 'app', 'ext', 'study'), { recursive: true });
const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Year', 'Loss'], [2021, 80]]), 'Data');
await fs.writeFile(path.join(ws, 'Exam', 'Losses.xlsx'), XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));
await fs.utimes(path.join(ws, 'Exam', 'Losses.xlsx'), Date.now() / 1000 - 90000, Date.now() / 1000 - 90000);

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const { app, page, wait, run, shot } = await boot(root);
page.on('pageerror', (e) => errors.push(String(e)));
const seen = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()), sel);
const press = async (sel, text = '', button = 'left') => {
  const at = await page.evaluate(({ sel, text }) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length && x.textContent.includes(text)); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + Math.min(60, r.width / 2), y: r.top + r.height / 2 }; }, { sel, text });
  if (at) await page.mouse.click(at.x, at.y, { button });
  return !!at;
};
const tab = () => page.evaluate(() => (document.querySelector('.editor-tab-bar [role=tab][aria-selected=true]')?.textContent ?? '').replace('×', '').trim());
const notes = () => seen('.parallx-notification-message');
const until = async (fn, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(250)) { const v = await fn(); if (v) return v; } return null; };
const named = () => seen('.ws-home__name');

try {
  // ── A ──
  await press('button.activity-bar-item[data-icon-id="worksheet-container"]');
  check('A1 the icon opens Home, listing the Excel file with its folder and when it changed', !!(await until(async () => (await named()).includes('Losses.xlsx'))) && (await tab()) === 'Worksheets', { names: await named(), tab: await tab() });
  check('A2 its folder and day', (await seen('.ws-home__folder')).includes('Exam') && /yesterday|day/.test((await seen('.ws-home__when'))[0] ?? ''), [await seen('.ws-home__folder'), await seen('.ws-home__when')]);
  await run('worksheet.newSheet', 'Budget'); await wait(3000);
  check('A3 a new sheet opens', /Budget/.test(await tab()), await tab());
  await run('worksheet.open'); await wait(800);
  check('A4 and stands first in the list', !!(await until(async () => { const n = await named(); return n[0] === 'Budget.sheet' && n[1] === 'Losses.xlsx'; })), await named());
  await shot('home');
  await press('.ws-home__row', 'Losses.xlsx'); await wait(2500);
  check('A5 a press on the Excel file opens it in its viewer', /Losses\.xlsx/.test(await tab()) && !(await seen('.ws-ribbon')).length, await tab());
  await run('worksheet.open'); await wait(800);
  await press('.ws-home__row', 'Losses.xlsx', 'right'); await wait(500);
  check('A6 its menu', JSON.stringify(await seen('.context-menu-item-label')) === '["Open","Reveal in Explorer","Edit As Sheet"]', await seen('.context-menu-item-label'));
  await press('.context-menu-item', 'Edit As Sheet');
  check('A7 Edit As Sheet makes a sheet beside it and opens it', !!(await until(async () => /Losses\.sheet|Losses$/.test(await tab()) && (await seen('.ws-ribbon')).length)), await tab());
  await run('worksheet.open'); await wait(1200);
  await page.evaluate(() => { [...document.querySelectorAll('.ws-home__row')].find((r) => r.textContent.includes('Budget'))?.focus(); });
  await page.keyboard.press('Shift+F10'); await wait(400);
  check('A8 the keys open the menu of the row they are on', JSON.stringify(await seen('.context-menu-item-label')) === '["Open","Reveal in Explorer"]', await seen('.context-menu-item-label'));
  await page.keyboard.press('Enter'); await wait(2500);
  check('A9 and Enter takes its first entry', /Budget/.test(await tab()), await tab());

  // ── B ──
  const before = await notes(); const wrong = [];
  for (const place of ['bank', 'dashboard', 'plan', 'quizzes', 'practice', 'excel-import', 'create', 'settings']) {
    await run('canvas.openAppLink', `parallx://place/worksheet/${place}`); await wait(500);
    if ((await tab()) !== 'Worksheets' || !(await seen('.ws-home__row')).length) wrong.push([place, await tab()]);
  }
  check('B1 the addresses of the screens that are gone open Home', wrong.length === 0, wrong);
  let bad = '';
  for (const id of ['worksheet.bank', 'worksheet.practice', 'worksheet.dashboard', 'worksheet.plan', 'worksheet.quizzes', 'worksheet.importExcel', 'worksheet.generate', 'worksheet.settings', 'worksheet.openQuiz']) await run(id).catch((e) => { bad += `${id}: ${e}`; });
  await wait(600);
  check('B2 so do their commands, and nothing is said', !bad && (await tab()) === 'Worksheets' && (await notes()).every((n) => before.includes(n)), { bad, notes: await notes() });
  const db = new DatabaseSync(path.join(ws, '.parallx', 'data.db'), { readOnly: true });
  check('B3 a workspace that never held practice has none of its tables', db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'ws!_%' ESCAPE '!'").get().n === 0, 'tables');
  db.close();
  check('B4 its column has Home alone', JSON.stringify(await seen('[data-px-id="worksheet.side.home"]')) === '["Home"]', await seen('[data-px-id^="worksheet.side."]'));

  // ── C ──
  await run('worksheet.openScratch');
  const host = (fn, ...a) => page.evaluate(({ fn, a }) => { const e = [...document.querySelectorAll('.ws-pane__sheet')].find((x) => x.getClientRects().length && x.__wsHost); return e ? e.__wsHost[fn](...a) : null; }, { fn, a });
  await until(() => page.evaluate(() => [...document.querySelectorAll('.ws-pane__sheet')].some((x) => x.getClientRects().length && x.__wsHost)), 30000); await wait(2500);
  await host('setCellText', 1, 1, 'kept');
  await run('worksheet.open'); await wait(1200); await run('worksheet.openScratch'); await wait(4000);
  const snap = await host('getSnapshot'); const cells = snap?.sheets?.[snap.sheetOrder[0]]?.cellData;
  check('C1 the scratch sheet still holds what was typed after its tab was left', JSON.stringify(cells ?? {}).includes('kept'), cells);
  await shot('scratch');
  const dark = () => page.evaluate(() => document.documentElement.classList.contains('univer-dark'));
  const was = await dark();
  await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ISettingsRegistryService' }).setValue('worksheet.sheetAppearance', 'dark')); await wait(1200);
  check('C2 the appearance setting acts on the open sheet at once', !was && (await dark()), { was, now: await dark() });
  await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ISettingsRegistryService' }).setValue('worksheet.sheetAppearance', 'light'));

  // ── D ──
  await page.evaluate(async () => { const s = window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }); if (!s.isEnabled('parallx-community.study')) await s.setEnablement('parallx-community.study', true); });
  await wait(4000);
  await run('canvas.newPageWithBlock', 'parallx.worksheet.practice', { show: 'needsWork', paper: 'mack1994', tag: '', limit: 5 }, 'Old page'); await wait(3000);
  const block = await seen('.canvas-toolblock');
  await shot('old-block');
  check('D1 the block of an older build is drawn, by the tool that has it now', block.length === 1 && /Needs work/.test(block[0]) && !/turned off/.test(block[0]), block);
  const errs = errors.filter((e) => !/favicon|ResizeObserver|Ollama|Failed to fetch/.test(e));
  check('E  no page errors', errs.length === 0, errs.slice(0, 4));
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems.push('the probe stopped'); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
console.log(`[probe] ${problems.length} problems`);
process.exitCode = problems.length ? 1 : 0;
