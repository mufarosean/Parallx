// tag-review-probe.mjs: Tag Review in the real app, never on screen (docs/AI_TAGGING.md).
//
// Seeds a throwaway workspace with four real images and a Media Organizer
// database holding a tag tree and one review row in each state (pending,
// No Match, Failed, queued), launches the app HIDDEN (PARALLX_HIDDEN_PROBE),
// and drives Tag Review: add a tag through the suggestion list, remove a
// chip, Approve, Resume (a real run when the chat model can see images; its
// error otherwise), the sidebar count, the grid menu and the selection bar.
// After the app closes it reads the database back. The page is held to the
// drawing (docs/master-list/atelier-page-by-page.md): one `ok`/`FAIL` a check.
//
// Usage: node tests/probes/tag-review-probe.mjs <outDir>
// Requires `npm run build` first (the app loads dist/).

import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const outDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'parallx-tag-review-shots'));
const ELECTRON = path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const SEED = path.join(__dirname, 'tag-review-seed.cjs');
const BOXING = path.join(PROJECT_ROOT, 'data', 'dashboard-assets', 'aa21bc3e-d260-41ac-8bcf-ab5efe10d0cb.jpg');

let APP = null;
let failedChecks = 0;
const check = (name, ok, got) => { if (!ok) failedChecks += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };

function nodeEnv() { return { ...process.env, ELECTRON_RUN_AS_NODE: '1' }; }

function launchEnv(appRoot) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  env.PARALLX_TEST_MODE = '1';
  env.PARALLX_RENDERER_PORT = '0';
  env.PARALLX_HIDDEN_PROBE = '1';
  env.PARALLX_APP_ROOT = appRoot;
  env.PARALLX_USER_DATA = path.join(appRoot, 'data', 'chromium-cache');
  return env;
}

// The extension's database folder is named after the extension; seed both
// spellings so the one the app opens is the seeded one.
const dbPaths = (ws) => ['media-organizer', 'parallx-community.media-organizer']
  .map((id) => path.join(ws, '.parallx', 'extensions', id, 'data.db'));

async function makeRoots() {
  const stamp = Date.now();
  const appRoot = path.join(os.tmpdir(), `parallx-tagreview-root-${stamp}`);
  const workspace = path.join(os.tmpdir(), `parallx-tagreview-ws-${stamp}`);
  const photos = path.join(workspace, 'photos');
  await fs.mkdir(path.join(appRoot, 'data'), { recursive: true });
  await fs.mkdir(photos, { recursive: true });
  await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: workspace }));
  await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction');

  // His photo when this computer has it; elsewhere a picture of the same size.
  const own = await fs.copyFile(BOXING, path.join(photos, 'boxing.jpg')).then(() => true, () => false);
  const gen = [...(own ? [] : [['boxing.jpg', 'testsrc2=size=564x846', 564, 846]]), ['card.jpg', 'testsrc2=size=2400x1600', 2400, 1600], ['fractal.jpg', 'mandelbrot=size=1800x1200', 1800, 1200], ['bars.jpg', 'smptehdbars=size=1920x1080', 1920, 1080]];
  for (const [name, src] of gen) {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', src, '-frames:v', '1', '-q:v', '3', path.join(photos, name)], { windowsHide: true });
    if (r.status !== 0) throw new Error(`ffmpeg ${name}: ${String(r.stderr).slice(0, 200)}`);
  }
  const spec = [...(own ? [{ basename: 'boxing.jpg', width: 564, height: 846 }] : []), ...gen.map(([basename, , width, height]) => ({ basename, width, height }))];
  const specPath = path.join(appRoot, 'spec.json');
  await fs.writeFile(specPath, JSON.stringify(spec));
  for (const db of dbPaths(workspace)) {
    const r = spawnSync(ELECTRON, [SEED, 'seed', db, photos, specPath], { env: nodeEnv(), encoding: 'utf8', windowsHide: true });
    if (r.status !== 0) throw new Error(`seed failed: ${r.stderr || r.stdout}`);
  }
  return { appRoot, workspace };
}

async function runCommand(page, entries) {
  for (const entry of entries) {
    const [id, ...args] = Array.isArray(entry) ? entry : [entry];
    const ok = await page.evaluate(async ({ commandId, args }) => {
      const svc = window.__parallx_workbench__?._services?.get?.({ id: 'ICommandService' });
      if (!svc?.executeCommand) return false;
      try { await svc.executeCommand(commandId, ...args); return true; } catch { return false; }
    }, { commandId: id, args });
    if (ok) return id;
  }
  return null;
}

async function shot(page, name) {
  await page.waitForTimeout(500);
  const file = path.join(outDir, `${name}.png`);
  let how = 'playwright';
  try {
    await page.screenshot({ path: file, timeout: 8_000 });
  } catch {
    // A hidden window may never hand Playwright a new frame; ask Electron for one.
    how = 'capturePage';
    const out = await APP.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed());
      if (!w) return null;
      const img = await w.webContents.capturePage();
      return { b64: img.toPNG().toString('base64'), size: img.getSize() };
    });
    if (!out || !out.b64) { console.log(`[probe] ${name}: no frame`); return; }
    await fs.writeFile(file, Buffer.from(out.b64, 'base64'));
    how += ` ${out.size.width}x${out.size.height}`;
  }
  console.log(`[probe] ${name} -> ${file} (${how})`);
}

async function reviewState(page, label) {
  const d = await page.evaluate(() => {
    const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible';
    const text = (n) => (n ? n.textContent.trim() : '');
    const sub = document.querySelector('.mo-tr-review .px-page-header__subtitle');
    return {
      line: shown(sub) ? text(sub) : '',
      head: Array.from(document.querySelectorAll('.mo-tr-top button')).filter(shown).map((b) => text(b) || b.getAttribute('aria-label')),
      rows: Array.from(document.querySelectorAll('.mo-tr-row')).map((r) => ({
        name: r.querySelector('.mo-tr-thumb').title, status: (r.className.match(/is-(pending|nomatch|failed|queued|running)/) || [])[1], current: r.classList.contains('is-current'),
        chips: Array.from(r.querySelectorAll('.mo-tr-chip')).map((c) => c.textContent.trim()), has: Array.from(r.querySelectorAll('.mo-tr-has-tag')).map(text), says: text(r.querySelector('.mo-tr-says')),
        thumb: !!r.querySelector('img')?.naturalWidth, buttons: Array.from(r.querySelectorAll('.mo-tr-row-actions button')).filter(shown).map((b) => text(b) + (b.disabled ? '(off)' : '')), field: shown(r.querySelector('.mo-tr-add-input')), crosses: Array.from(r.querySelectorAll('.mo-tr-chip button')).filter(shown).length,
      })),
      edges: (() => { const x = (q, k) => Math.round(document.querySelector(q).getBoundingClientRect()[k]); return { left: [x('.mo-tr-review .px-page-header__title', 'left'), x('.mo-tr-row', 'left')], right: [x('.mo-tr-review .px-page-header__actions', 'right'), x('.mo-tr-row', 'right')] }; })(),
      keys: document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName,
    };
  }).catch((e) => ({ line: String(e), head: [], rows: [], edges: null }));
  console.log(`[probe] tag review @${label}: ${JSON.stringify(d)}`);
  return d;
}
const named = (d, name) => d.rows.find((r) => r.name === name);

const rowOf = (page, basename) => page.locator('.mo-tr-row', { has: page.locator(`.mo-tr-thumb[title="${basename}"]`) }).first();

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const { appRoot, workspace } = await makeRoots();
  console.log(`[probe] app root ${appRoot}\n[probe] workspace ${workspace}`);
  const app = await electron.launch({ args: ['.', '--mute-audio'], cwd: PROJECT_ROOT, env: launchEnv(appRoot) });
  APP = app;
  const errors = [];
  try {
    const page = await app.firstWindow();
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`); });
    await page.setViewportSize({ width: 1400, height: 900 }).catch(() => {});
    await page.waitForSelector('[data-part-id="workbench.parts.titlebar"]', { state: 'attached', timeout: 90_000 });
    await page.waitForTimeout(3_000);

    // A fresh app root has the Media Organizer disabled (a newly found
    // external extension), and a disabled extension does not run. Enable it
    // the way the Tools view does; that activates it.
    await page.evaluate(async () => {
      await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx-community.media-organizer', true);
    });
    await page.waitForTimeout(3_000);

    if (!(await runCommand(page, ['media-organizer.openTagReview']))) throw new Error('media-organizer.openTagReview not available');
    await page.waitForSelector('.mo-tr-row', { timeout: 20_000 });
    await page.waitForTimeout(2_500);   // thumbnails
    await page.mouse.move(700, 890);
    await page.waitForTimeout(300);
    const first = await reviewState(page, 'open');
    check('nothing is said under the title at rest', first.line === '', first.line);
    check('the top has Resume, Approve All and the menu', first.head.join('/') === 'Resume/Approve All/More Actions', first.head);
    check('four rows, each with its picture', first.rows.length === 4 && first.rows.every((r) => r.thumb), first.rows);
    check('the first to review is in use, and only it shows its buttons, its field and its ×', first.rows.every((r) => r.current === (r.name === 'boxing.jpg') && (r.current ? r.buttons.join('/') === 'Skip/Approve' && r.field && r.crosses === 3 : !r.buttons.length && !r.field && !r.crosses)), first.rows);
    check('a tag says its name, not its path', named(first, 'boxing.jpg').chips.join('/') === 'BOXING/CROWD/CAMERA', named(first, 'boxing.jpg').chips);
    check('each row says its own state', named(first, 'card.jpg').says === 'No match' && named(first, 'fractal.jpg').says === 'The model did not reply with a tag list.' && named(first, 'bars.jpg').says === 'Waiting', first.rows);
    check('a tag the photo has is shown', named(first, 'fractal.jpg').has.join() === 'PATTERNS', named(first, 'fractal.jpg').has);
    check('one left edge and one right edge', first.edges.left[0] === first.edges.left[1] && Math.abs(first.edges.right[0] - first.edges.right[1]) <= 1, first.edges);

    // The page's menu: the rules in a dialog, Detail Crops as a tick that stays.
    const menuItem = (label) => page.locator('.context-menu .context-menu-item', { hasText: label }).first();
    const more = page.locator('[data-px-id="media-organizer.tagReview.more"]');
    await more.click();
    await menuItem('Tagging Rules…').click();
    const box = page.locator('.mo-tr-rules-box');
    await box.waitFor({ state: 'visible', timeout: 5_000 });
    check('the rules open with the keys in the field', await box.evaluate((n) => n === document.activeElement), null);
    await page.keyboard.type('Never tag people by name.');
    await shot(page, 'tag-review-rules');
    await page.locator('[data-px-id="media-organizer.tagRules.confirm"]').click();
    await box.waitFor({ state: 'detached', timeout: 5_000 });
    await more.click();
    await menuItem('Tagging Rules…').click();
    await box.waitFor({ state: 'visible', timeout: 5_000 });
    check('Save keeps the rules', (await box.inputValue()) === 'Never tag people by name.', await box.inputValue());
    await page.keyboard.type(' And more.');
    await page.keyboard.press('Escape');
    await box.waitFor({ state: 'detached', timeout: 5_000 });
    await more.click();
    const ticked = () => menuItem('Detail Crops').evaluate((n) => n.getAttribute('aria-checked'));
    const before = await ticked();
    await menuItem('Detail Crops').click();
    await page.waitForTimeout(400);
    await more.click();
    await menuItem('Detail Crops').waitFor({ state: 'visible' });
    check('Detail Crops is a tick that stays', before !== 'true' && (await ticked()) === 'true', [before, await ticked()]);
    await menuItem('Tagging Rules…').click();
    await box.waitFor({ state: 'visible', timeout: 5_000 });
    check('Escape leaves the rules as saved', (await box.inputValue()) === 'Never tag people by name.', await box.inputValue());
    await page.keyboard.press('Escape');

    // A row's own menu, and a press that puts another row in use.
    await rowOf(page, 'card.jpg').locator('.mo-tr-says').click({ button: 'right' });
    await page.waitForSelector('.context-menu', { timeout: 5_000 });
    const rowMenu = await page.evaluate(() => Array.from(document.querySelectorAll('.context-menu .context-menu-item')).map((i) => i.textContent.trim()));
    check('a right-click has what the row can do', rowMenu.join('/') === 'Retry/Skip/View Full Size', rowMenu);
    await page.keyboard.press('Escape');
    const chosen = await reviewState(page, 'chosen');
    check('the row pressed is the one in use', chosen.rows.filter((r) => r.current).map((r) => r.name).join() === 'card.jpg', chosen.rows);
    await shot(page, 'tag-review');

    // Add a tag to the No Match photo through the suggestion list.
    const input = rowOf(page, 'card.jpg').locator('.mo-tr-add-input');
    await rowOf(page, 'card.jpg').hover();
    await input.click();
    await input.pressSequentially('test', { delay: 30 });
    await page.waitForSelector('.mo-tr-suggest', { timeout: 5_000 });
    const pop = await page.evaluate(() => {
      const p = document.querySelector('.mo-tr-suggest');
      const r = p.getBoundingClientRect();
      const typed = document.activeElement;
      return `items=[${Array.from(p.children).map((c) => c.textContent).join(' | ')}] z=${getComputedStyle(p).zIndex} parent=${p.parentElement.tagName} ` +
        `rect=${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} ` +
        `input value="${typed && typed.value}" shown as ${typed ? getComputedStyle(typed).textTransform : '?'}`;
    });
    console.log(`[probe] suggestions: ${pop}`);
    const said = await page.evaluate(() => { const f = document.activeElement; const e = document.getElementById(f.getAttribute('aria-activedescendant') || ''); return [f.getAttribute('role'), f.getAttribute('aria-expanded'), document.getElementById(f.getAttribute('aria-controls') || '')?.getAttribute('role'), e?.getAttribute('aria-selected'), e?.textContent]; });
    check('the list and the entry Enter takes are said to a screen reader', said.join('/') === 'combobox/true/listbox/true/PATTERNS › TEST CARD', said);
    await shot(page, 'tag-review-suggest');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(900);

    const added = await reviewState(page, 'added');
    check('Enter adds the tag, the photo can be approved, and the keys stay in the field', named(added, 'card.jpg').chips.join() === 'TEST CARD' && named(added, 'card.jpg').status === 'pending' && added.keys === 'Add one of your tags', [named(added, 'card.jpg'), added.keys]);

    // The same with the mouse: a press on the list's row.
    await page.keyboard.press('ArrowDown');
    await page.locator('.mo-tr-suggest-item', { hasText: 'BEACH' }).first().click();
    await page.waitForTimeout(900);
    const pressed = await reviewState(page, 'pressed');
    check('a press on the list adds the tag and keeps the keys in the field', named(pressed, 'card.jpg').chips.join('/') === 'TEST CARD/BEACH' && pressed.keys === 'Add one of your tags', [named(pressed, 'card.jpg').chips, pressed.keys]);

    // Remove CROWD from the boxing photo.
    await rowOf(page, 'boxing.jpg').hover();
    await rowOf(page, 'boxing.jpg').locator('.mo-tr-chip', { hasText: 'CROWD' }).locator('button').click();
    await page.waitForTimeout(900);
    const edited = await reviewState(page, 'edited');
    check('the × takes the tag off', named(edited, 'boxing.jpg').chips.join('/') === 'BOXING/CAMERA', named(edited, 'boxing.jpg').chips);
    await shot(page, 'tag-review-edited');

    // Approve the boxing photo.
    await rowOf(page, 'boxing.jpg').locator('.mo-tr-row-actions button', { hasText: 'Approve' }).click();
    await page.waitForTimeout(1_200);
    const approved = await reviewState(page, 'approved');
    check('Approve takes the photo off the list; the next one is in use, with the keys on its Approve', !named(approved, 'boxing.jpg') && named(approved, 'card.jpg').current && approved.keys === 'Approve card.jpg', [approved.rows.map((r) => [r.name, r.current]), approved.keys]);
    await page.keyboard.press('Tab');
    const tabbed = await reviewState(page, 'tabbed');
    check('Tab goes on to the next row, which is then in use', named(tabbed, 'fractal.jpg').current && tabbed.keys === 'View fractal.jpg full size', tabbed.keys);

    // Resume the queued photo.
    const resume = page.locator('[data-px-id="media-organizer.tagReview.resume"]');
    if (await resume.isVisible()) {
      await resume.click();
      const t0 = Date.now();
      let res = 'timeout';
      while (Date.now() - t0 < 150_000) {
        const s = await page.evaluate(() => {
          const bars = Array.from(document.querySelectorAll('.mo-tr-row')).find((r) => r.querySelector('.mo-tr-thumb').title === 'bars.jpg');
          return { sub: document.querySelector('.mo-tr-review .px-page-header__subtitle')?.textContent || '', cls: bars ? bars.className : 'gone' };
        });
        if (!/is-queued|is-running/.test(s.cls)) { res = `bars row now "${s.cls}" | ${s.sub}`; break; }
        if (/cannot see|No chat model|not available|Stopped/i.test(s.sub)) { res = `refused: ${s.sub}`; break; }
        await page.waitForTimeout(1_000);
      }
      console.log(`[probe] resume: ${res} (${Math.round((Date.now() - t0) / 1000)}s)`);
    } else console.log('[probe] resume: button not shown');
    await reviewState(page, 'after-resume');
    await shot(page, 'tag-review-after');
    // A narrow pane: the buttons go under the tags of the row in use, and nothing is cut.
    await page.setViewportSize({ width: 760, height: 900 });
    await rowOf(page, 'card.jpg').locator('.mo-tr-chips').click({ position: { x: 1, y: 1 } });
    await page.waitForTimeout(500);
    const narrow = await page.evaluate(() => { const r = document.querySelector('.mo-tr-row.is-current'); const t = r.querySelector('.mo-tr-chips').getBoundingClientRect(); const b = r.querySelector('.mo-tr-row-actions').getBoundingClientRect(); const s = document.querySelector('.mo-tr-review .mo-tr-scroll'); return { under: b.width > 0 && b.top >= t.bottom - 1, wide: s.scrollWidth - s.clientWidth }; });
    check('narrow: the buttons are under the tags and nothing runs off', narrow.under && narrow.wide <= 0, narrow);
    await shot(page, 'tag-review-narrow');
    // A finger's press chooses a row, and what can be done with it shows.
    await page.mouse.move(5, 895);
    const cdp = await page.context().newCDPSession(page);
    const spot = await rowOf(page, 'bars.jpg').locator('.mo-tr-says').boundingBox();
    const point = [{ x: spot.x + 5, y: spot.y + 5 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
    const tapped = named(await reviewState(page, 'tapped'), 'bars.jpg');
    check('a finger\'s press puts a row in use', tapped.current && tapped.buttons.join() === 'Skip', tapped);
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.waitForTimeout(500);
    // Skip what is left, by its button: the page is then empty.
    for (let i = 0; i < 4 && (await page.locator('.mo-tr-row').count()); i++) { await page.locator('.mo-tr-row').first().hover(); await page.locator('.mo-tr-row').first().locator('button', { hasText: 'Skip' }).click(); await page.waitForTimeout(500); }
    const done = await page.evaluate(() => { const e = document.querySelector('.mo-tr-empty'); return { rows: document.querySelectorAll('.mo-tr-row').length, says: e.getClientRects().length ? e.textContent : '', head: Array.from(document.querySelectorAll('.mo-tr-top button')).filter((b) => b.getClientRects().length).map((b) => b.getAttribute('aria-label') || b.textContent) }; });
    check('with nothing left it says so, and only the menu is at the top', done.rows === 0 && done.says === 'Nothing to review' && done.head.join() === 'More Actions', done);
    await shot(page, 'tag-review-empty');

    // Sidebar: Library > Tag Review with its count. The Media Organizer
    // opens from its activity bar button (labelled with the container title).
    // A fresh app root treats a newly found external extension as disabled:
    // it still activates, but its manifest contributions (the sidebar
    // container among them) wait until it is enabled. Enable it the way the
    // Tools view does, which re-processes the manifest.
    const enabled = await page.evaluate(async () => {
      const svc = window.__parallx_workbench__?._services?.get?.({ id: 'IToolEnablementService' });
      if (!svc?.setEnablement) return 'no enablement service';
      try { await svc.setEnablement('parallx-community.media-organizer', true); } catch (e) { return 'enable failed: ' + e.message; }
      return `enabled=${svc.isEnabled('parallx-community.media-organizer')}`;
    });
    await page.waitForSelector('.activity-bar-item[data-icon-id="media-organizer-container"]', { timeout: 10_000 }).catch(() => {});
    console.log(`[probe] media organizer tool: ${enabled}`);
    const rail = await page.evaluate(() => Array.from(document.querySelectorAll('.activity-bar-item')).map((b, i) =>
      `#${i} ${Array.from(b.attributes).filter((a) => a.name !== 'class' && a.name !== 'style').map((a) => `${a.name}="${a.value.slice(0, 40)}"`).join(' ')} visible=${b.offsetParent !== null}`).join('\n      '));
    console.log(`[probe] activity bar:\n      ${rail}`);
    const opened = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('.activity-bar-item'))
        .find((b) => Array.from(b.attributes).some((a) => /media.?organizer/i.test(a.value)));
      if (btn) { btn.click(); return `clicked ${btn.getAttribute('aria-label') || '(no label)'}`; }
      const wb = window.__parallx_workbench__;
      for (const id of ['mediaOrganizer.browser', 'media-organizer-container']) {
        try { wb?.showSidebarView?.(id); } catch { /* next */ }
        if (document.querySelector('.mo-sidebar-item')) return `showSidebarView(${id})`;
      }
      return 'no way in';
    });
    await page.waitForSelector('.mo-sidebar-item', { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(1_200);
    console.log(`[probe] sidebar opened via: ${opened}; .mo-sidebar-item rows: ${await page.locator('.mo-sidebar-item').count()}`);
    const side = await page.evaluate(() => {
      const item = Array.from(document.querySelectorAll('.mo-sidebar-item')).find((el) => (el.querySelector('.mo-sidebar-item-label')?.textContent || '') === 'Tag Review');
      if (!item) return 'no Tag Review item';
      const count = item.querySelector('.mo-sidebar-item-count');
      return `count="${count ? count.textContent : ''}" countDisplay=${count ? getComputedStyle(count).display : '-'} icon=${item.querySelector('.mo-icon-wrap svg') ? 'svg' : 'none'}`;
    });
    console.log(`[probe] sidebar Tag Review: ${side}`);
    await shot(page, 'tag-review-sidebar');

    // The grid: right-click menu and selection bar.
    await runCommand(page, ['media-organizer.openGrid']);
    await page.waitForSelector('.mo-card, .mo-feed-card', { timeout: 15_000 });
    await page.waitForTimeout(1_200);
    const card = page.locator('.mo-card, .mo-feed-card').first();
    await card.click({ button: 'right' });
    await page.waitForSelector('.context-menu', { timeout: 5_000 });
    const menu = await page.evaluate(() => Array.from(document.querySelectorAll('.context-menu .context-menu-item')).map((i) => i.textContent).join(' | '));
    console.log(`[probe] grid menu: ${menu}`);
    await shot(page, 'tag-review-grid-menu');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await card.click({ modifiers: ['Control'] });
    await page.waitForTimeout(700);
    const bar = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-selection-bar button')).map((b) => b.textContent).join(' | '));
    console.log(`[probe] selection bar: ${bar}`);
    await shot(page, 'tag-review-selection');
  } finally {
    if (errors.length) {
      console.log(`[probe] ${errors.length} renderer error(s):`);
      for (const e of errors) console.log(`  ${e}`);
    }
    await app.close().catch(() => {});
    for (const db of dbPaths(workspace)) {
      const r = spawnSync(ELECTRON, [SEED, 'verify', db], { env: nodeEnv(), encoding: 'utf8', windowsHide: true });
      if (r.status === 0 && path.basename(path.dirname(db)) === 'media-organizer') { const t = JSON.parse(r.stdout.trim().split(/\r?\n/).pop()).tagsOf; check('the approved photo has its two tags and their parents in the library, a skipped one is as it was', (t['boxing.jpg'] || []).join() === 'BOXING,CAMERA,EQUIPMENT,SPORTS' && (t['fractal.jpg'] || []).join() === 'PATTERNS' && !t['card.jpg'], t); }
      console.log(`[probe] db ${path.basename(path.dirname(db))}: ${(r.stdout || r.stderr || '').trim()}`);
    }
    await fs.rm(appRoot, { recursive: true, force: true }).catch(() => {});
    await fs.rm(workspace, { recursive: true, force: true }).catch(() => {});
  }
}

main().then(() => { if (failedChecks) process.exitCode = 1; }).catch((err) => { console.error('[probe] failed:', err); process.exit(1); });
