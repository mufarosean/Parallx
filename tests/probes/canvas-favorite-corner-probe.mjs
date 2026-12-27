// canvas-favorite-corner-probe.mjs — a favorite page has its corner folded.
//
// Real app, hidden, real clicks and keys: the button in the page's bar folds and unfolds, says so to
// a screen reader, the page's own top corner shows the fold exactly in the corner and takes no
// click, Enter works as the click does, and the sidebar's Favorites list follows.
//
//   npm run probes -- canvas-favorite-corner
import path from 'node:path';
import { boot } from './mockup-app.mjs';
const { app, page, wait, run, shot, shots } = await boot(path.resolve(process.argv[2] || `test-results/probe-canvas-favorite-corner-${Date.now()}`), { args: ['--force-device-scale-factor=2'] });
const problems = []; const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got).slice(0, 500)}`}`); if (!ok) problems.push(name); };
const look = () => page.evaluate(() => {
  const vis = (s) => [...document.querySelectorAll(s)].find((n) => n.getClientRects().length); const b = vis('.canvas-top-ribbon-favorite'); const f = vis('.canvas-page-fold'); const pane = b && document.querySelector('.editor-pane-container').getBoundingClientRect();
  const r = f?.getBoundingClientRect(); const under = pane && document.elementFromPoint(pane.right - 12, pane.top + 14);
  return { pressed: b?.getAttribute('aria-pressed'), title: b?.title, at: b && (({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))(b.getBoundingClientRect()), size: r ? Math.round(r.width) : 0, inCorner: !!r && Math.abs(r.right - pane.right) <= 1 && Math.abs(r.top - pane.top) <= 1, takesClick: under === f, folds: document.querySelectorAll('.canvas-page-fold').length, listed: document.querySelectorAll('.canvas-sidebar-favorites .canvas-favorite-node').length };
});
/** Until the fold has come to rest at this width and the sidebar has its list. */
const settled = async (w) => { await page.waitForFunction((w) => [...document.querySelectorAll('.canvas-page-fold')].some((f) => Math.round(f.getBoundingClientRect().width) === w) && (document.querySelectorAll('.canvas-favorite-node').length > 0) === (w > 0), w, { timeout: 8000 }).catch(() => {}); await wait(150); };
try {
  await run('canvas.newPage'); await wait(1800);
  await page.evaluate(() => document.querySelector('.sidebar-tools [data-px-id*="canvas"]')?.click()); await wait(1200);
  let s = await look(); check('off: not pressed, no fold on the page', s.pressed === 'false' && s.size === 0 && s.title === 'Add to Favorites', s);
  await shot('off'); await page.mouse.click(s.at.x, s.at.y); await settled(18); await page.mouse.move(700, 500);
  s = await look(); check('a click folds it: pressed, and 18 px of the page’s own corner is folded', s.pressed === 'true' && s.size === 18 && s.inCorner && s.folds === 1, s);
  check('the fold takes no click', !s.takesClick, s); check('the page is in the sidebar’s Favorites', s.listed === 1, s);
  await shot('on-dark');
  await run('settings.openAppearance'); await wait(900); await page.evaluate(() => document.querySelector('.px-mode-btn[data-mode="light"]')?.click()); await wait(600); await page.keyboard.press('Escape'); await wait(700); await shot('on-light');
  await page.focus('.canvas-top-ribbon-favorite'); await page.keyboard.press('Enter'); await settled(0);
  s = await look(); check('Enter unfolds it', s.pressed === 'false' && s.size === 0 && s.listed === 0, s);
  await page.click('.canvas-top-ribbon-menu'); await wait(500); await page.click('.context-menu-item:has-text("Move To")'); await wait(900);
  check('Move To… in the page’s menu still opens its list', await page.evaluate(() => /Top Level/.test(document.querySelector('.parallx-quickpick-box, [class*="quickpick"]')?.textContent ?? '')), 'no list'); await page.keyboard.press('Escape'); await wait(300);
  await run('canvas.newPage'); await wait(1500); await run('workbench.action.closeActiveEditor'); await wait(1000);
  s = await look(); check('a closed page leaves no fold behind', s.folds <= 1, s);
  check('no error in the page', errors.length === 0, errors);
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems.push('the probe stopped'); } finally { await app.close().catch(() => {}); }
console.log(`[probe] ${problems.length} problems${problems.length ? ': ' + problems.join('; ') : ''}\n[probe] shots: ${shots}`);
process.exitCode = problems.length ? 1 : 0;
