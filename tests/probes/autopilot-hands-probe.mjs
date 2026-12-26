// autopilot-hands-probe.mjs: does each thing Autopilot can do really happen?
// One check for each action (ext/autopilot/hands.js), on the seeded app, with
// the result read from the app and not from what the action answered.
//
// Usage: npm run probes -- autopilot-hands

import { launchApp, setToolEnabled, cmd } from './scene.mjs';
import { seedAfterLaunch } from './audit-seed.mjs';
import { auditWorkspace, openScreen, stubNativeDialogs } from './audit-screens.mjs';

const { appRoot, seedPre } = await auditWorkspace('hands');
const { app, page } = await launchApp(appRoot);
const check = (name, ok, detail = '') => { console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? `  (${detail})` : ''}`); if (!ok) process.exitCode = 1; };
/** The number of the first control that fits, on the screen as Autopilot reads it now. */
const find = (kind, name) => page.evaluate(async ({ kind, name }) => { const s = await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('autopilot.readScreen'); const re = new RegExp(name, 'i'); return s.items.find((i) => (!kind || i.kind === kind) && re.test(i.name))?.n ?? null; }, { kind, name });
const act = (step) => page.evaluate((step) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('autopilot.act', step), step);
const does = async (action, kind, name, more = {}) => { const target = await find(kind, name); return target ? act({ action, target, ...more }) : { ok: false, why: `no ${kind} "${name}" on screen` }; };
const text = () => page.evaluate(async () => (await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('autopilot.readScreen')).text);
let r;
try {
  await stubNativeDialogs(app);
  await setToolEnabled(page, 'parallx.autopilot', true); await page.waitForTimeout(1500);
  const screens = await seedAfterLaunch(page, seedPre);
  const open = (...a) => openScreen(page, a[0], a.slice(1), { seedScreens: screens });

  await open('home.open'); await page.waitForTimeout(800);
  r = await does('click', 'tab', '^Planner$'); check('press: a tool opens', r.ok && await page.evaluate(() => /planner/i.test(document.querySelector('.sidebar-header')?.textContent ?? '')), JSON.stringify(r));
  await does('click', 'tab', '^Explorer$');
  r = await does('right-click', 'row', 'alpha\\.md'); const menu = await text(); check('menu: a right-click menu opens and is read', r.ok && /^MENU/m.test(menu) && /menu item "Rename/.test(menu), `${JSON.stringify(r)} ${menu.slice(0, 120)}`);
  r = await act({ action: 'key', text: 'Escape' }); check('key: Escape closes it', r.ok && !/^MENU/m.test(await text()));

  await cmd(page, 'canvas.newPage'); await page.waitForTimeout(1200);
  r = await does('type', 'text field', 'title', { text: 'Groceries' }); check('type: a page gets its title', r.ok && await page.evaluate(() => [...document.querySelectorAll('.editor-tab-bar .ui-tab')].some((t) => /Groceries/.test(t.textContent))), JSON.stringify(r));

  await cmd(page, 'planner.newTask'); await page.waitForTimeout(900);
  r = await does('type', 'text field', '^Title', { text: 'Call the dentist' }); const day = await does('click', 'button', '^Due date'); const next = await does('click', 'button', 'next month'); const pick = await does('click', null, '(^| )15(,| |$)');
  const form = await text(); check('type: a task\'s title and its date', r.ok && day.ok && /Call the dentist/.test(form) && /Due date, \w+ 15 Jan/.test(form), `${JSON.stringify([r, day, next, pick])} ${form.slice(0, 700)}`);
  r = await does('click', 'button', '^Create Task$'); await page.waitForTimeout(500); check('press: the task is made and the dialog closes', r.ok && !/^DIALOG/m.test(await text()), JSON.stringify(r));

  await open('seed:database'); await page.waitForTimeout(1200);
  await page.evaluate(() => { for (const e of document.querySelectorAll('.canvas-db-scroll')) e.style.maxWidth = '240px'; }); // the seeded table is short: a narrow page, as a big one meets
  const wide = () => page.evaluate(async () => { const s = await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('autopilot.readScreen'); const a = s.areas.find((x) => x.more.includes('right') && x.el.clientHeight > 40) ?? s.areas.find((x) => x.more.includes('left') && x.el.clientHeight > 40); return a && { id: a.id, left: a.el.scrollLeft, more: a.more }; });
  const w0 = await wide(); r = w0 ? await act({ action: 'scroll', target: w0.id, text: 'right' }) : { why: 'no wide area' }; const w1 = await wide();
  check('scroll: a wide database goes sideways', r.ok && w1?.left > w0.left, `${JSON.stringify([r, w0, w1])}`);
  if (w0) await act({ action: 'scroll', target: w0.id, text: 'left' }); r = w0 ? await act({ action: 'scroll', target: w0.id, text: 'left' }) : r; check('scroll: at the end it says there is no more', !!w0 && r.ok === false && /no more left/.test(r.why ?? ''), JSON.stringify(r));

  const order = () => page.evaluate(() => [...document.querySelectorAll('.sidebar-tools [role=tab]')].map((t) => (t.getAttribute('aria-label') || t.textContent).trim()));
  const o0 = await order(); r = await does('drag', 'tab', '^Planner$', { to: await find('tab', '^Canvas$') }); await page.waitForTimeout(500); const o1 = await order();
  check('move: a tool is dragged to another place', r.ok && o1.indexOf('Planner') < o0.indexOf('Planner'), `${JSON.stringify(r)} ${o0} -> ${o1}`);

  // What is painted: a sheet's cells, and a graph's nodes.
  await cmd(page, 'worksheet.openScratch'); await page.waitForTimeout(4_000);
  r = await does('type', 'cells', '^the cells of', { text: 'A1: Rent\nB1: 1200\nB2: =B1*12' }); await page.waitForTimeout(900); const cells = await text();
  check('type: a sheet\'s cells, by name, and their formula\'s answer is read', r.ok && /A1 "Rent", B1 "1200"/.test(cells) && /B2 "14400"/.test(cells), `${JSON.stringify(r)} ${cells.slice(cells.indexOf('cells of') - 300, cells.indexOf('cells of') + 80)}`);
  await setToolEnabled(page, 'parallx.workspace-graph', true); await page.waitForTimeout(800); await cmd(page, 'workspaceGraph.open'); await page.waitForTimeout(3_500);
  r = await does('click', 'node', '.'); const graph = await text(); check('press: a node of the graph is picked', r.ok && /node "[^"]+" \([^)]*selected/.test(graph), `${JSON.stringify(r)} ${graph.slice(0, 500)}`);

  await open('settings.open'); await page.waitForTimeout(900); await does('click', 'button', '^Appearance$'); await page.waitForTimeout(500);
  r = await does('click', 'button', '^Light$'); check('press: the app turns light', r.ok && /"Light" \(.*on/.test(await text()), JSON.stringify(r)); await does('click', 'button', '^Dark$');
  await act({ action: 'key', text: 'Escape' });
  r = await act({ action: 'click', target: 9999 }); check('a number that is not on screen is refused', r.ok === false && /there is no/.test(r.why));
} catch (e) { check('the run', false, String(e?.message ?? e).slice(0, 400)); }
await app.close().catch(() => {});
process.exit(process.exitCode ?? 0);
