// frame-tab-drag-probe.mjs: dragging an editor tab, with the real mouse. The
// split preview shows over the pane only: none over the row of bars under the
// tabs, none left behind when the drag goes back up to the tabs, a full-size
// one over the pane, and none after the drop.
//
// xvfb-run -a node tests/probes/frame-tab-drag-probe.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { launchApp, cmd, PROJECT_ROOT } from './scene.mjs';

const outDir = path.resolve(process.argv[2] ?? path.join(PROJECT_ROOT, 'test-results', 'frame-tab-drag'));
const appRoot = path.join(outDir, 'app');
const ws = path.join(outDir, 'workspace');
for (const d of [path.join(appRoot, 'data'), ws]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
try { await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction'); } catch { /* there */ }
const { app, page, errors } = await launchApp(appRoot);
let fails = 0; let n = 0;
const check = (ok, what, got) => { n++; if (!ok) fails++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${got !== undefined ? ` :: ${JSON.stringify(got)}` : ''}`); };

const box = (sel) => page.evaluate((s) => {
  const el = [...document.querySelectorAll(s)].find((e) => e.getBoundingClientRect().height > 0);
  const r = el?.getBoundingClientRect();
  return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
}, sel);
const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
const preview = () => box('.editor-drop-overlay-indicator');
const groups = () => page.evaluate(() => document.querySelectorAll('.editor-group').length);
const moveTo = async (at) => { await page.mouse.move(at[0], at[1], { steps: 8 }); await page.waitForTimeout(400); };

try {
  for (const id of ['parallx.planner', 'parallx.worksheet']) {
    await cmd(page, 'canvas.openAppLink', `parallx://place/tools/tool?id=${id}`);
    await page.waitForTimeout(1200);
  }
  const tabCount = await page.evaluate(() => document.querySelectorAll('.editor-tab-bar .ui-tab').length);
  check(tabCount >= 2, 'two tabs are open', tabCount);
  const tab = await box('.editor-tab-bar .ui-tab');
  const row = await box('.editor-group > .editor-ribbon');
  const pane = await box('.editor-pane-container');
  check(!!row && row.y >= tab.y + tab.h - 2 && row.y < pane.y, 'a bar row lies between the tabs and the pane', { tab, row, pane });

  const tabAt = mid(tab);
  await page.mouse.move(...tabAt);
  await page.mouse.down();
  await moveTo([tabAt[0] + 40, tabAt[1]]);
  check(await page.evaluate(() => !!document.querySelector('.ui-tab--dragging')), 'the tab is being dragged');
  await moveTo(mid(row));
  check(await preview() === null, 'no preview over the bar row', await preview());
  await moveTo([tabAt[0] + 40, tabAt[1]]);
  check(await preview() === null, 'no preview back over the tabs', await preview());
  const right = [pane.x + pane.w * 0.9, pane.y + pane.h / 2];
  await moveTo(right);
  const shown = await preview();
  check(!!shown && Math.abs(shown.w - pane.w / 2) < 3 && Math.abs(shown.h - pane.h) < 3, 'over the pane the preview fills the right half', shown);
  await moveTo(mid(row));
  check(await preview() === null, 'the preview goes when the drag leaves the pane upward', await preview());
  await moveTo(right);
  const before = await groups();
  await page.mouse.up();
  await page.waitForTimeout(1000);
  check(await groups() === before + 1, 'the drop still splits the editor', { before, after: await groups() });
  check(await preview() === null, 'no preview left after the drop');
  const real = errors.filter((e) => !/Ollama|11434|ERR_CONNECTION_REFUSED/.test(e)); // no model runs in a check
  check(real.length === 0, 'no errors', real.slice(0, 3));
} finally {
  await app.close().catch(() => {});
}
console.log(`${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
