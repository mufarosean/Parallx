// @acceptance: A Mini-App page block's size (fit to content, a kept height, Fit Content, Full Width)
// Written from the request alone, before the build, by a verifier that builds
// none of it. The builder does not edit this file: a wrong check is reported.
//
//   1  With no kept height the block is as tall as its content, follows it up
//      and down, shows 3,000 px whole with no scrollbar inside, and stops at a
//      limit past which the content scrolls inside.
//   2  A handle on the bottom edge (role="separator", horizontal, named, value
//      now/min/max, reached by Tab, shows focus). Arrows, a mouse, a finger
//      and a pen set the height. It is kept: over a reopen and a relaunch,
//      each placement its own, a copy starts with the original's. Content
//      taller than it scrolls inside; the app is not restarted; one drag is
//      one Ctrl+Z (on a page of its own); on a locked page nothing changes.
//   3  "Fit Content" is in the block only while a height is kept, and clears it.
//   4  "Full Width" is a pressed/unpressed toggle, kept with the block.
//   5  The app's own `height:` line stays a starting height only: the block
//      follows its content whatever it says; a kept height wins over it.
//   6  No page errors.
// Lines marked (holds today) are the ground: true before the build as well.
// Heights are read from the block and its frame on screen, and inside the frame.
//
//   xvfb-run -a node tests/probes/mini-app-size-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { screenshot, openBlockList } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-size-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

// The app under test: #fill is `h` px tall and the three buttons change it;
// #o counts presses and #boot is drawn once, so both show a restart.
const sizer = (h, head = '') => `title: Sizer
${head}<button id="b" type="button">Add One</button> <output id="o">0</output> <button id="s200" type="button">200</button> <button id="s3000" type="button">3000</button> <button id="s40000" type="button">40000</button> <i id="boot"></i>
<div id="fill" style="height:${h}px;background:linear-gradient(#9bd,#fc9)"></div><p id="end">end</p>
<script>
boot.textContent = Math.random().toString(36).slice(2);
b.onclick = () => { o.textContent = +o.textContent + 1; };
for (const n of [200, 3000, 40000]) document.getElementById('s' + n).onclick = () => { fill.style.height = n + 'px'; };
</script>`;

const problems = []; const errors = []; const retried = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 700)}`}`); if (!ok) problems.push(name.split(':')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
const near = (a, b, by = 4) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= by;

let app; let page; let cdp;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' }).hasCommand?.('canvas.newPageWithBlock')), 60000);
  await sleep(2500);
  cdp = await page.context().newCDPSession(page);
}
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const blocks = () => page.locator('.canvas-toolblock[data-block-type="parallx.chat.app"]');
const block = (i) => blocks().nth(i);
const inApp = (i) => block(i).frameLocator('iframe');
const read = (i, sel) => inApp(i).locator(sel).textContent({ timeout: 6000 }).then((s) => s.trim(), () => null);
/** Block i on screen and inside: the block's and the frame's height, the width, and in the frame its view, its scroll height and where the content ends. */
async function size(i) {
  const out = await block(i).evaluate((el) => { const b = el.getBoundingClientRect(), f = el.querySelector('iframe').getBoundingClientRect(); return { block: Math.round(b.height), frame: Math.round(f.height), width: Math.round(b.width) }; });
  const inner = await inApp(i).locator('body').evaluate(() => ({ view: innerHeight, scroll: document.documentElement.scrollHeight, end: Math.ceil(document.getElementById('end').getBoundingClientRect().bottom + scrollY) })).catch(() => ({}));
  return { ...out, ...inner };
}
/** size(i), the block brought into view, once it has stopped changing (three readings alike). */
async function settle(i) { await block(i).locator('.canvas-toolblock__bar').evaluate((el) => el.scrollIntoView({ block: 'center' })); let was = ''; let same = 0; let s; const end = Date.now() + 9000; while (Date.now() < end) { await sleep(250); s = await size(i); const now = JSON.stringify(s); same = now === was ? same + 1 : 0; was = now; if (same >= 2 && s.end) break; } return s; }
/** A real mouse click on `sel` of the app in block i, made again until the frame saw it (see mini-app-state-acceptance.mjs). */
async function tap(i, sel) {
  await block(i).locator('.canvas-toolblock__bar').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  let was = null;
  const box = await until(async () => { const b = await inApp(i).locator(sel).boundingBox().catch(() => null); const still = was && b && was.x === b.x && was.y === b.y; was = b; return still ? b : null; }, 10000, 200);
  if (!box) throw new Error(`not found in block ${i}: ${sel}`);
  const landed = () => inApp(i).locator('body').evaluate(() => { if (window.__probeDowns === undefined) { window.__probeDowns = 0; addEventListener('mousedown', () => { window.__probeDowns++; }, true); } return window.__probeDowns; });
  for (let go = 0; go < 8; go++) {
    const before = await landed();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if (await until(async () => (await landed()) > before, 800, 100)) { if (go) retried.push(`block ${i} ${sel}: ${go}`); return; }
  }
  throw new Error(`a click never reached the app in block ${i}: ${sel}`);
}
/** Content of block i made `n` px tall by the app's own button; the size it came to. */
async function fill(i, n) { await tap(i, `#s${n}`); await until(() => inApp(i).locator('#fill').evaluate((el, n) => el.offsetHeight === n, n).catch(() => false), 3000); return settle(i); }

// ── The handle: found by its role, nothing else ─────────────────────────────
const handle = (i) => block(i).locator('[role="separator"]').last();
const hasHandle = async (i) => (await block(i).locator('[role="separator"]').count()) > 0;
const NONE = 'no element with role="separator" in the block';
const handleInfo = async (i) => (await hasHandle(i)) ? handle(i).evaluate((h) => {
  const r = h.getBoundingClientRect(); const b = h.closest('.canvas-toolblock').getBoundingClientRect(); const n = (a) => (h.hasAttribute(a) ? Number(h.getAttribute(a)) : NaN);
  const name = h.getAttribute('aria-label') || (h.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim() || h.getAttribute('title') || '';
  return { orientation: h.getAttribute('aria-orientation'), name, now: n('aria-valuenow'), min: n('aria-valuemin'), max: n('aria-valuemax'), fromBottomEdge: Math.round(b.bottom - (r.top + r.height / 2)), width: Math.round(r.width), focused: document.activeElement === h };
}) : null;
/** How the handle and everything around it up to the block is drawn, as text: two of these differ when focus shows. */
const look = (i) => handle(i).evaluate((h) => {
  const one = (el, ps) => { const s = getComputedStyle(el, ps); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.backgroundColor, s.borderTopColor, s.borderBottomColor, s.opacity, s.visibility, s.display].join('|'); };
  const els = [h, ...h.querySelectorAll('*')]; let seen = 1;
  for (let p = h; p; p = p.parentElement) { if (p !== h) els.push(p); const s = getComputedStyle(p); seen *= s.visibility === 'hidden' || s.display === 'none' ? 0 : Number(s.opacity); if (p.matches('.canvas-toolblock')) break; }
  const r = h.getBoundingClientRect();
  return { drawn: els.flatMap((el) => [one(el), one(el, '::before'), one(el, '::after')]).join('\n'), seen: seen > 0 && r.width > 0 && r.height > 0, ring: h.matches(':focus-visible') };
});
/** Tab from the block's first button until the handle has focus: how many presses, 0 when 40 were not enough. */
async function tabTo(i) {
  await block(i).locator('button:visible').first().focus();
  for (let n = 1; n <= 40; n++) { await page.keyboard.press('Tab'); if (await handle(i).evaluate((h) => document.activeElement === h)) return n; }
  return 0;
}
/** Keys pressed with the handle focused (focus is given once; the keys go wherever it then is). */
async function keys(i, ...names) { if (!(await hasHandle(i))) return false; await handle(i).evaluate((h) => { h.scrollIntoView({ block: 'center' }); h.focus(); }); for (const k of names) { await page.keyboard.press(k); await sleep(250); } return true; }
/** The middle of the handle, brought to the middle of the window; null when it has no box. */
async function grip(i) {
  if (!(await hasHandle(i))) return null;
  await handle(i).evaluate((h) => h.scrollIntoView({ block: 'center' })); await sleep(300);
  const b = await handle(i).boundingBox();
  return b && b.width && b.height ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null;
}
/** The handle of block i moved by `dy` px with a mouse, a finger or a pen, in eight moves. False when there is nothing to take hold of. */
async function drag(i, dy, how) {
  const at = await grip(i); if (!at) return false;
  const stops = Array.from({ length: 8 }, (_, k) => at.y + (dy * (k + 1)) / 8);
  if (how === 'mouse') { await page.mouse.move(at.x, at.y); await page.mouse.down(); for (const y of stops) { await page.mouse.move(at.x, y); await sleep(25); } await page.mouse.up(); }
  if (how === 'finger') { const t = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: at.x, y }] }); await t('touchStart', at.y); for (const y of stops) { await t('touchMove', y); await sleep(25); } await t('touchEnd'); }
  if (how === 'pen') { const m = (type, y, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x: at.x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: 1, pointerType: 'pen' }); await m('mousePressed', at.y, 1); for (const y of stops) { await m('mouseMoved', y, 1); await sleep(25); } await m('mouseReleased', at.y + dy, 0); }
  await sleep(500); return true;
}
/** A button of block i by its exact name, only when it is shown. */
const action = (i, name) => block(i).getByRole('button', { name, exact: true }).and(block(i).locator(':visible'));
const shown = async (i, name) => { await openBlockList(block(i)); return action(i, name).count(); };
const pressed = async (i) => { await openBlockList(block(i)); return action(i, 'Full Width').first().getAttribute('aria-pressed', { timeout: 2000 }).catch(() => null); };
async function click(i, name) { if (!(await shown(i, name))) return false; await action(i, name).first().click(); await sleep(400); return true; }

const shot = (name) => screenshot(app, page, path.join(root, `${name}.png`), { keepFocus: true });
const lastLine = () => page.locator('.canvas-tiptap-editor > p').last();
async function closePage() { await sleep(1200); await cmd('workbench.action.closeActiveEditor'); await until(async () => (await blocks().count()) === 0, 8000); }
async function openPage(id, n) { await cmd('canvas.openPage', id); await until(async () => (await blocks().count()) === n, 15000); for (let i = 0; i < n; i++) await until(() => read(i, '#boot'), 10000); }
async function newPage(title, src) { const id = await cmd('canvas.newPageWithBlock', 'parallx.chat.app', { src }, title); await until(async () => (await blocks().count()) === 1, 15000); await until(() => read(0, '#boot'), 10000); return id; }
/** The empty line under the last block. */
const lineUnder = () => page.locator('.canvas-toolblock[data-block-type="parallx.chat.app"] + p').last();
/** Thirty empty lines at the page's end, so a handle can be brought to the middle of the window and a block made shorter does not move the page. */
async function room() { await lastLine().click(); for (let k = 0; k < 30; k++) await page.keyboard.press('Enter'); await sleep(300); }
/** The last block of the page, selected by a click on its title, copied and pasted on the empty line under it. */
async function copyLast(n) { await blocks().last().click({ position: { x: 3, y: 3 } }); await page.keyboard.press('Control+C'); await sleep(200); await lineUnder().click(); await page.keyboard.press('Control+V'); await until(async () => (await blocks().count()) === n, 10000); await until(() => read(n - 1, '#boot'), 10000); }
/** Block i beside the page's content area (the editor's parent) as it is now: both widths, the room left between them, and the text column (block 1). */
const across = (i) => page.evaluate((i) => { const b = document.querySelectorAll('.canvas-toolblock[data-block-type="parallx.chat.app"]'); const area = b[i].closest('.canvas-tiptap-editor').parentElement.clientWidth; const width = Math.round(b[i].getBoundingClientRect().width); return { width, area, room: area - width, column: Math.round(b[1].getBoundingClientRect().width) }; }, i);
const heights = async (n) => { const out = []; for (let i = 0; i < n; i++) out.push((await settle(i)).block); return out; };
const fits = (s) => s.frame >= s.end && s.frame <= s.end + 60 && s.scroll <= s.view + 1;

try {
  await launch();

  // ── 1: fit to content ─────────────────────────────────────────────────────
  await newPage('Fit', sizer(200));
  const small = await settle(0);
  check('1 a block with no kept height is as tall as its 200 px of content, nothing scrolls inside (holds today)', fits(small), small);
  const tall = await fill(0, 3000);
  check('1 the content grown to 3,000 px: the frame follows and shows it whole, no scrollbar inside', fits(tall) && tall.end >= 3000, tall);
  await shot('1-fit-3000');
  const huge = await fill(0, 40000);
  check('1 there is a limit well above today\'s: 40,000 px of content gets a frame of 3,000 px or more, less than the content, and scrolls inside', huge.frame >= 3000 && huge.frame < huge.end && huge.scroll > huge.view, huge);
  const back = await fill(0, 200);
  check('1 the content shrunk to 200 px again: the frame follows down (holds today)', fits(back) && near(back.frame, small.frame), { small, back });
  await closePage();
  await newPage('Fit From The Start', sizer(3000));
  const born = await settle(0);
  check('1 an app that starts with 3,000 px of content shows whole, no scrollbar inside', fits(born) && born.end >= 3000, born);
  await closePage();

  // ── 2, 3, 4: a kept height, Fit Content, Full Width ───────────────────────
  // Block 0 and its copy, block 1, made before any height is set.
  const pageId = await newPage('Kept', sizer(200));
  await room();
  await copyLast(2);
  const fit0 = await settle(0); const fit1 = await settle(1);
  const noAction = await shown(0, 'Fit Content');
  const info = await handleInfo(1);
  check('2 the handle: role="separator", horizontal, named, aria-valuenow within min and max, on the block\'s bottom edge',
    !!info && info.orientation === 'horizontal' && info.name.length > 0 && info.min < info.max && info.min <= info.now && info.now <= info.max && Math.abs(info.fromBottomEdge) <= 24 && info.width > 0, info ?? NONE);
  const tabs = info ? await tabTo(1) : 0;
  check('2 Tab from the block\'s first button reaches the handle', tabs > 0, info ? { pressesTried: 40, focusIsOn: await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)) } : NONE);
  let focus = null;
  if (tabs) { await page.mouse.move(5, 5); await sleep(400); const on = await look(1); await handle(1).evaluate((h) => h.blur()); await sleep(400); const off = await look(1); focus = { seen: on.seen, ring: on.ring, differs: on.drawn !== off.drawn }; }
  check('2 the handle shows when it has focus from the keyboard (drawn, and drawn differently from when it has none)', !!focus && focus.seen && focus.ring && focus.differs, focus ?? (info ? 'Tab never reached it' : NONE));

  await tap(1, '#b'); await tap(1, '#b');
  const boot = await read(1, '#boot');
  await block(1).locator('iframe').evaluate((el) => { el.__probeSame = true; });
  // Arrows: three down, one up.
  const steps = [fit1.block]; const nows = [info?.now];
  for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) { if (!(await keys(1, k))) break; steps.push((await settle(1)).block); nows.push((await handleInfo(1))?.now); }
  const d = steps.slice(1).map((h, k) => h - steps[k]);
  check('2 ArrowDown makes the block taller by one step each time, ArrowUp shorter by the same; aria-valuenow follows',
    d.length === 4 && d[0] > 0 && near(d[1], d[0], 2) && near(d[2], d[0], 2) && near(d[3], -d[0], 2) && nows[3] > nows[0] && nows[4] < nows[3], info ? { heights: steps, valuenow: nows } : NONE);
  const A = (await settle(1)).block;
  const dragged = await drag(1, 180, 'mouse'); const B = (await settle(1)).block;
  check('2 the handle dragged 180 px down with the mouse: the block is 180 px taller', dragged && near(B, A + 180, 10), dragged ? { before: A, after: B } : NONE);
  const up = await drag(1, -80, 'mouse'); const C = (await settle(1)).block;
  check('2 dragged 80 px up, over the frame: the block is 80 px shorter', up && near(C, B - 80, 10), up ? { before: B, after: C } : NONE);
  const same = { count: await read(1, '#o'), boot: (await read(1, '#boot')) === boot, frame: await block(1).locator('iframe').evaluate((el) => el.__probeSame === true) };
  check('2 the app was not restarted by any of it: its counter still says 2, the frame is the same one', dragged && same.count === '2' && same.boot && same.frame, dragged ? same : NONE);
  const over = await fill(1, 3000);
  check('2 content grown to 3,000 px under a kept height: the height stays and the content scrolls inside', dragged && near(over.block, C, 3) && over.scroll > over.view, dragged ? { kept: C, now: over } : NONE);

  const finger = await drag(0, 120, 'finger'); const F = (await settle(0)).block;
  check('2 the handle dragged 120 px down with a finger: the block is 120 px taller', finger && near(F, fit0.block + 120, 10), finger ? { before: fit0.block, after: F } : NONE);
  const pen = await drag(0, -40, 'pen'); const P = (await settle(0)).block;
  check('2 dragged 40 px up with a pen: the block is 40 px shorter', pen && near(P, F - 40, 10), pen ? { before: F, after: P } : NONE);
  check('2 each placement has its own height: block 1 is as it was after block 0 was dragged', finger && near((await settle(1)).block, C, 3) && !near(P, C, 10), finger ? { block0: P, block1: (await settle(1)).block } : NONE);
  check('3 "Fit Content" is in a block with a kept height and was in none before a height was set', noAction === 0 && (await shown(0, 'Fit Content')) === 1 && (await shown(1, 'Fit Content')) === 1, { before: noAction, block0: await shown(0, 'Fit Content'), block1: await shown(1, 'Fit Content') });

  await copyLast(3);
  const copy = (await settle(2)).block;
  check('2 a copy of a block with a kept height starts with that height', dragged && near(copy, C, 4) && !near(C, fit1.block, 10), dragged ? { original: C, copy, unsized: fit1.block } : NONE);
  await keys(2, 'ArrowDown'); await sleep(300);
  const own = await heights(3);
  check('2 the copy then goes its own way: one ArrowDown on it changes it alone', dragged && own[2] > copy && near(own[1], C, 3) && near(own[0], P, 3), dragged ? { before: [P, C, copy], after: own } : NONE);
  await hasHandle(2) && await handle(2).evaluate((h) => h.focus());
  await shot('2-three-heights');

  // 4: Full Width on block 0.
  const w0 = (await size(0)).width; const p0 = await pressed(0);
  const on1 = await click(0, 'Full Width'); const w1 = (await settle(0)).width; const p1 = await pressed(0); const full = await across(0); const other = (await size(1)).width;
  check('4 "Full Width" is an unpressed toggle in the block; pressed, the block is wider and the next block is not', p0 === 'false' && on1 && p1 === 'true' && w1 >= w0 + 100 && near(other, w0, 2), on1 ? { pressed: [p0, p1], width: [w0, w1], nextBlock: other } : 'no button named "Full Width" shown in the block');
  await shot('4-full-width');
  const off = await click(0, 'Full Width'); const w2 = (await settle(0)).width; const p2 = await pressed(0);
  check('4 pressed again it is unpressed and the block is back in the text column', off && p2 === 'false' && near(w2, w0, 2), off ? { pressed: p2, width: [w0, w1, w2] } : 'no button named "Full Width" shown in the block');
  await click(0, 'Full Width');

  await closePage(); await openPage(pageId, 3);
  const re = { heights: await heights(3), ...(await across(0)), pressed: await pressed(0) };
  check('2 after the page is closed and reopened each block has its height', dragged && re.heights.every((h, k) => near(h, own[k], 3)) && !near(own[0], fit0.block, 10), dragged ? { before: own, after: re.heights } : NONE);
  // Held to the page's content area as it is at that moment: the workbench may give the page another width after a relaunch.
  const stillFull = (now) => now.pressed === 'true' && now.width >= now.column + 100 && near(now.room, full.room, 2);
  check('4 after the reopen the block is still as wide as the page\'s content area and its toggle pressed', stillFull(re), { whenPressed: full, now: re });
  await sleep(1500); await app.close(); app = null;
  await launch(); await openPage(pageId, 3);
  const again = { heights: await heights(3), ...(await across(0)), pressed: await pressed(0) };
  check('2 after the app is quit and launched again each block has its height', dragged && again.heights.every((h, k) => near(h, own[k], 3)) && !near(own[0], fit0.block, 10), dragged ? { before: own, after: again.heights } : NONE);
  check('4 after the relaunch the block is still as wide as the page\'s content area and its toggle pressed', stillFull(again), { whenPressed: full, now: again });
  console.log(`   note: the page's content area and block 0, when pressed / after the reopen / after the relaunch: ${[full, re, again].map((x) => `${x.area} and ${x.width}`).join(' / ')}`);

  // 3: Fit Content on block 1.
  const cleared = await click(1, 'Fit Content'); const freed = await settle(1); const gone = await shown(1, 'Fit Content');
  check('3 "Fit Content" clears the kept height: the block is as tall as its content again and the action is gone', cleared && fits(freed) && gone === 0 && !near(C, fit1.block, 10), cleared ? { freed, stillShown: gone } : 'no button named "Fit Content" shown in the block');
  const follows = await fill(1, 3000);
  check('3 and it follows its content again: grown to 3,000 px it shows whole', cleared && fits(follows) && follows.end >= 3000, cleared ? follows : 'no button named "Fit Content" shown in the block');
  await closePage(); await openPage(pageId, 3);
  const after = { heights: await heights(3), fitContent: [await shown(0, 'Fit Content'), await shown(1, 'Fit Content'), await shown(2, 'Fit Content')] };
  check('3 after a reopen the cleared block still fits its content, the other two keep their heights', cleared && near(after.heights[1], fit1.block, 3) && near(after.heights[0], own[0], 3) && near(after.heights[2], own[2], 3) && after.fitContent.join() === '1,0,1', cleared ? { ...after, fit: fit1.block, kept: own } : 'no button named "Fit Content" shown in the block');

  // 2: a locked page. Block 2 has a kept height (after the build).
  await page.getByRole('button', { name: 'Page settings' }).click(); await page.getByRole('menuitemcheckbox', { name: 'Lock Page' }).click();
  const locked = await until(() => page.evaluate(() => !!document.querySelector('.canvas-locked')), 5000);
  const before = (await settle(2)).block;
  await drag(2, 100, 'mouse'); await drag(2, 60, 'finger'); await keys(2, 'ArrowDown', 'ArrowDown');
  const lockedNow = (await settle(2)).block;
  check('2 on a locked page the handle is not there or does nothing: mouse, finger and arrows leave the height (holds today)', !!locked && near(lockedNow, before, 1), { locked, before, after: lockedNow });
  await shot('2-locked');
  await closePage(); await openPage(pageId, 3);
  check('2 and the height is the same after a reopen (holds today)', near((await settle(2)).block, before, 3), { before, after: (await size(2)).block });
  await closePage();

  // ── 5: the app's own height: line ─────────────────────────────────────────
  const headId = await newPage('Own Height', sizer(3000, 'height: 420\n'));
  const fixed = await settle(0);
  check('5 `height: 420` is a starting height only: with 3,000 px of content and no kept height the block shows it whole, no scrollbar inside', fits(fixed) && fixed.end >= 3000, fixed);
  const short = await fill(0, 200);
  check('5 and with the content down to 200 px the frame is as short as the content, whatever the line says (holds today)', fits(short) && short.frame < 400, short);
  const set = await keys(0, 'ArrowDown', 'ArrowDown', 'ArrowDown'); const won = await settle(0);
  check('5 a height set by the handle wins over the line and the content', set && won.frame > short.frame + 2 && !near(won.frame, 420, 2), set ? { before: short.frame, after: won } : NONE);
  await closePage(); await openPage(headId, 1);
  const wonAgain = await settle(0);
  check('5 and is still there after a reopen, with the 3,000 px of content scrolling inside', set && near(wonAgain.frame, won.frame, 3) && won.frame > short.frame + 2 && wonAgain.scroll > wonAgain.view, set ? { before: won.frame, after: wonAgain } : NONE);
  const unset = await click(0, 'Fit Content'); const lineAgain = await settle(0);
  check('5 "Fit Content" there: the block follows its content again and shows the 3,000 px whole', unset && fits(lineAgain) && lineAgain.end >= 3000, unset ? lineAgain : 'no button named "Fit Content" shown in the block');
  await shot('5-own-height');

  // ── 2: undo, on a page of its own. The step before the drags is a typed line. ──
  await closePage(); await newPage('Undo', sizer(200)); await room();
  await lineUnder().click(); await page.keyboard.type('typed before the drags'); await sleep(900);
  const u0 = (await settle(0)).block;
  const ud = (await drag(0, 120, 'mouse')) && (await drag(0, -50, 'mouse')); const u2 = (await settle(0)).block;
  const text = () => page.locator('.canvas-tiptap-editor').textContent().then((t) => t.includes('typed before the drags'));
  /** One Ctrl+Z, made again from the page's text when the first changed nothing at all (the keys had no home). */
  const undo = async () => { const was = (await settle(0)).block; await page.keyboard.press('Control+Z'); await sleep(400); if (near((await settle(0)).block, was, 1) && (await text())) { await lineUnder().click(); await page.keyboard.press('Control+Z'); } return { height: (await settle(0)).block, line: await text() }; };
  const z1 = ud ? await undo() : null;
  check('2 one Ctrl+Z after two drags (120 px down, 50 px up) puts back the height before the second, no further back', ud && near(u2, u0 + 70, 12) && near(z1.height, u0 + 120, 12) && z1.line, ud ? { start: u0, afterBoth: u2, afterUndo: z1 } : NONE);
  const z2 = ud ? await undo() : null;
  check('2 a second Ctrl+Z puts back the height from before the first; the line typed earlier is still there', ud && near(z2.height, u0, 3) && z2.line && !near(u2, u0, 10), ud ? { start: u0, afterBoth: u2, afterSecondUndo: z2 } : NONE);
  check('6 no page errors (holds today)', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await app?.close().catch(() => {});
}
if (retried.length) console.log(`   note: clicks that first went to the page, not the frame (place: times made again): ${retried.join('; ')}`);
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
