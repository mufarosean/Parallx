// atelier-plans-probe.mjs — Painting Plans as drawn on 2026-12-31
// (docs/master-list/atelier-page-by-page.md), in the real app, hidden, with a
// real mouse and keyboard: the list, New Plan's dialog, the five steps without
// headings said twice or explaining sentences, Export's one tick for the grid
// (files read back from disk), the variations strip that comes with the first,
// and progress photos added from Notes.
//
//   npm run probes -- atelier-plans
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmd, cmdNoWait, screenshot, setSetting, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-plans');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'), ws = path.join(root, 'workspace'), shots = path.join(root, 'shots'), pics = path.join(ws, 'Pictures');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots, pics]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});
const ffmpeg = (...args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 26 });
for (const [name, src] of [['Evening sea.jpg', 'mandelbrot=size=900x600'], ['Glow.jpg', 'gradients=s=900x600:speed=0.00001:nb_colors=3'], ['Easel.jpg', 'testsrc2=size=600x800']]) { const r = ffmpeg('-f', 'lavfi', '-i', src, '-frames:v', '1', '-q:v', '3', path.join(pics, name)); if (r.status !== 0) console.log(`FAIL make ${name}: ${r.stderr}`); }

let failed = 0;
const check = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };
const files = async () => (await fs.readdir(pics)).sort();

const { app, page, errors } = await launchApp(appRoot);
const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => screenshot(app, page, path.join(shots, `${name}.png`));
const at = (id) => page.locator(`[data-px-id="media-organizer.plan.${id}"]`).locator('visible=true').first();
const press = async (id, ms = 700) => { await at(id).click({ timeout: 8_000 }); await wait(ms); };
const has = async (id) => (await page.locator(`[data-px-id="media-organizer.plan.${id}"]`).locator('visible=true').count()) > 0;
const item = (label) => page.locator('.context-menu .context-menu-item', { hasText: label }).first();
const menu = async () => (await page.locator('.context-menu .context-menu-item').allTextContents()).map((t) => t.trim());
/** What a plan's panel says. */
const see = () => page.evaluate(() => {
  const vis = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible';
  const r = Array.from(document.querySelectorAll('.mo-plan')).find((x) => x.offsetParent);
  const p = r.querySelector('.mo-plan-panel');
  const texts = (s, n = p) => Array.from(n.querySelectorAll(s)).filter(vis).map((x) => x.textContent.trim());
  const rows = Array.from(p.querySelectorAll('.mo-plan-slider')).map((s) => { const [a, b, c] = [s.querySelector('.mo-plan-slider-head > :first-child'), s.querySelector('input'), s.querySelector('.mo-plan-slider-head > :last-child')].map((n) => n.getBoundingClientRect()); return Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)) < 4 && a.right <= b.left + 1 && b.right <= c.left + 1; });
  return {
    titles: texts('.mo-practice-section-title'), hints: texts('.mo-plan-hint'), sliders: texts('.mo-plan-slider-head > :first-child'), oneLine: rows.every(Boolean), switches: texts('.mo-plan-switch > span'), buttons: texts('button').filter(Boolean),
    top: texts('.mo-plan-topbar-left', r), hud: texts('.mo-plan-hud', r), corner: texts('.mo-plan-corner button', r), strip: Array.from(r.querySelectorAll('.mo-plan-variants')).some(vis), variants: texts('.mo-plan-variant .px-btn__label', r),
    stage: Math.round(r.querySelector('.mo-plan-stage').getBoundingClientRect().height), over: p.scrollWidth - p.clientWidth, on: document.activeElement?.dataset?.pxId || '',
  };
});
const list = () => page.evaluate(() => {
  const r = Array.from(document.querySelectorAll('.mo-plans')).find((x) => x.offsetParent); if (!r) return null;
  const vis = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible';
  return { cards: Array.from(r.querySelectorAll('.mo-plans-card')).map((c) => c.innerText.trim().replace(/\s+/g, ' ')), more: Array.from(r.querySelectorAll('.mo-plans-more')).filter(vis).length, sentences: r.querySelectorAll('.px-page-header__subtitle').length, left: [r.querySelector('.px-page-header__title'), r.querySelector('.mo-plans-card img')].map((n) => n && Math.round(n.getBoundingClientRect().left)), pics: Array.from(r.querySelectorAll('.mo-plans-card img')).map((i) => i.naturalWidth > 0) };
});
/** Whether a picture has the grid: numbers around it make it larger than the plain one. */
const size = (file) => { const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]); return String(r.stdout).trim(); };

try {
  await setToolEnabled(page, 'parallx-community.media-organizer', true);
  await wait(3_000);
  await setSetting(page, 'mediaOrganizer.enableArtTools', true);
  await page.setViewportSize({ width: 1400, height: 760 }); // low enough that the picture fills the height
  await app.evaluate(({ dialog: d }, p) => { d.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, pics);
  await cmd(page, 'media-organizer.scan');

  // ── the list and New Plan ──
  await cmdNoWait(page, 'media-organizer.paintingPlans'); await wait(2_000);
  await page.locator('[data-px-id="media-organizer.plans.newPlan"]').locator('visible=true').click();
  await until(() => page.evaluate(() => Array.from(document.querySelectorAll('.px-dialog .mo-plans-pick img')).filter((i) => i.naturalWidth > 0).length === 3));
  const dlg = await page.evaluate(() => ({ title: document.querySelector('.px-dialog__title').textContent, photos: document.querySelectorAll('.px-dialog .mo-plans-pick').length, at: document.activeElement.type }));
  check('New Plan is a dialog of the photos, the keys in its search', dlg.title === 'New Plan' && dlg.photos === 3 && dlg.at === 'search', dlg);
  await shot('new');
  await page.keyboard.type('evening');
  await until(() => page.evaluate(() => document.querySelectorAll('.px-dialog .mo-plans-pick').length === 1));
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  await until(() => page.evaluate(() => !!Array.from(document.querySelectorAll('.mo-plan')).find((x) => x.offsetParent)));
  await wait(2_500);
  let s = await see();
  check('the search and Enter open the plan, named without the file’s ending', String(s.top) === 'Evening sea', s.top);

  // ── the steps ──
  check('Compose: no heading over the canvas, Straighten one line, Guide; no sentence', String(s.titles) === 'Guide' && String(s.sliders) === 'Straighten' && s.oneLine && !s.hints.length && !s.hud.length, s);
  check('before a variation there is a button in the corner and no strip', String(s.corner[0]) === 'Variation' && !s.strip, s);
  const clear = await page.evaluate(() => { const r = Array.from(document.querySelectorAll('.mo-plan')).find((x) => x.offsetParent); return Math.round(r.querySelector('.mo-plan-corner').getBoundingClientRect().top - r.querySelector('.mo-plan-crophandle--sw').getBoundingClientRect().bottom); });
  check('the crop’s corner is clear of that button', clear >= 0, clear);
  const tall = s.stage;
  await shot('compose');
  await press('step.photo', 1_500);
  s = await see();
  check('Photo has the image editor’s tabs, Presets first', String(s.buttons.slice(0, 5)) === 'Presets,Edit,Masks,Remove,Enhance' && s.over <= 0, s.buttons);
  await press('photoTool.presets', 500);
  const tiles = await until(() => page.evaluate(() => { const t = Array.from(document.querySelectorAll('.mo-plan .mo-edit-ptile')); return t.length > 10 && t.every((x) => x.querySelector('img').naturalWidth > 0) ? { n: t.length, on: t.filter((x) => x.classList.contains('is-on')).map((x) => x.textContent) } : null; }));
  check('each preset is this picture in it, None marked', !!tiles && String(tiles.on) === 'None', tiles);
  await shot('presets');
  await press('photoPreset.vivid', 900);
  check('a preset goes on, and Undo takes it off', (await page.evaluate(() => document.querySelector('.mo-plan .mo-edit-ptile.is-on')?.textContent)) === 'Vivid', 0);
  await press('undo', 800);
  await page.locator('[data-px-id="media-organizer.plan.photoPreset.vintage"]').locator('visible=true').focus(); await wait(300);
  const scrolled = () => page.evaluate(() => Array.from(document.querySelectorAll('.mo-plan-panel')).find((x) => x.offsetParent).scrollTop);
  const down = await scrolled();
  await page.keyboard.press('Enter'); await wait(900);
  check('by the keys: the preset goes on, the keys and the scroll stay on it', (await see()).on.endsWith('photoPreset.vintage') && down > 0 && Math.abs((await scrolled()) - down) < 4, [(await see()).on, down, await scrolled()]);
  await page.keyboard.press('Control+z'); await wait(900);
  check('and Ctrl+Z takes it off', (await page.evaluate(() => document.querySelector('.mo-plan .mo-edit-ptile.is-on')?.textContent)) === 'None', 0);
  await press('step.values', 1_200);
  s = await see();
  check('Values: Underpainting and Stages, no sentence, no list of light and shadow', String(s.titles) === 'Underpainting,Stages' && !s.hints.length && s.oneLine, s);
  await press('lightShadow', 1_200);
  const fam = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-plan .mo-ps-row')).map((r) => r.textContent));
  check('light and shadow only brings what the two stand for', fam.length === 2 && /^Light/.test(fam[0]) && /^Shadow/.test(fam[1]) && (await see()).sliders.includes('Where light ends') && (await see()).oneLine, fam);
  await shot('values');
  await press('lightShadow', 600);
  await press('step.colour', 1_500);
  await until(async () => (await see()).buttons.some((b) => /\d+%$/.test(b)), 20_000);
  s = await see();
  check('Colour: Palette is its one heading, its sliders one line each, no sentence', String(s.titles) === 'Palette' && String(s.sliders) === 'Masses,Squint,Colour' && s.oneLine && !s.hints.length && !s.buttons.some((b) => /My Paints|^Pin /.test(b)), s);
  await shot('colour');
  await press('studyMenu', 400);
  check('the palette’s ⋯ has My Paints… and Pin to Board', String(await menu()) === 'My Paints…,Pin to Board', await menu());
  await page.keyboard.press('Escape'); await wait(300);
  await press('step.transfer', 1_200);
  s = await see();
  check('Transfer: the grid, Numbers, and what is under it; its export buttons are gone', String(s.titles) === 'Under the grid' && String(s.switches) === 'Numbers' && !s.hints.length && !s.buttons.some((b) => /Export|Print|Save/.test(b)), s);

  // ── Export ──
  await press('exportMenu', 400);
  check('Export is a tick and three ways out', String(await menu()) === 'With Grid,Save to Library,Export…,Print…', await menu());
  await shot('export');
  const tick = () => page.evaluate(() => Array.from(document.querySelectorAll('.context-menu .context-menu-item')).find((x) => /With Grid/.test(x.textContent))?.getAttribute('aria-checked'));
  const out = async (name) => { const f = path.join(root, name); await app.evaluate(({ dialog }, o) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: o }); }, f); await item('Export…').click(); await until(() => fs.stat(f).then((x) => x.size > 0, () => false), 30_000); await wait(400); return f; };
  check('With Grid is on', (await tick()) === 'true', await tick());
  const grid = await out('grid.png');
  await press('exportMenu', 400); await item('With Grid').click(); await wait(500);
  check('the tick goes and the menu stays', (await tick()) === 'false', await tick());
  const plain = await out('plain.png');
  check('the tick decides whether the file has the grid', size(grid) !== '' && Buffer.compare(await fs.readFile(grid), await fs.readFile(plain)) !== 0, [size(grid), size(plain)]);
  const before = (await files()).length;
  await press('exportMenu', 400); await item('Save to Library').click();
  check('Save to Library puts one beside the photo', !!(await until(async () => (await files()).length === before + 1, 30_000)), await files());

  // ── Notes ──
  await press('toggleNotes', 900);
  s = await see();
  check('Notes: Open Photo and Add…, no sentence', String(s.titles) === 'Process' && !s.hints.length && s.buttons.includes('Open Photo') && s.buttons.includes('Add…'), s);
  const shelf = () => page.evaluate(() => Array.from(document.querySelectorAll('.mo-plan .mo-plan-shelf-item')).map((x) => x.textContent));
  const had = (await shelf()).length;
  await press('addProcess', 800);
  await page.locator('.px-dialog .mo-plans-pick[aria-label^="Easel"]').click(); await wait(1_200);
  check('a progress photo is added there, and the keys come back to Add', (await shelf()).length === had + 1 && (await see()).on.endsWith('addProcess'), [await shelf(), (await see()).on]);
  await shot('notes');

  // ── variations and the view ──
  await press('step.colour', 1_500);
  await press('saveVariation', 1_500);
  s = await see();
  check('the first variation brings the strip', s.strip && !s.corner.length && String(s.variants) === 'Variation 1' && s.stage < tall, s);
  await shot('variation');
  const box = await page.locator('.mo-plan-stage').locator('visible=true').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.wheel(0, -400); await wait(500);
  check('zoomed, it says how far, with Fit', /^\d{3}%\s*Fit$/.test((await see()).hud.join('')), (await see()).hud);
  await press('fitView', 500);
  check('fitted, it says nothing', !(await see()).hud.length, (await see()).hud);

  // ── back to the list ──
  await cmdNoWait(page, 'media-organizer.paintingPlans'); await wait(1_500);
  await until(async () => (await list())?.pics.every(Boolean));
  await page.mouse.move(700, 880); await wait(300);
  let l = await list();
  check('a plan is its picture, its name and its canvas, on one left edge', l.cards.length === 1 && /^Evening sea 20 × 13\.3 in$/.test(l.cards[0]) && !l.sentences && l.left[0] === l.left[1], l);
  await page.locator('.mo-plans-card').hover(); await wait(300);
  check('its ⋯ shows on the one in use', (await list()).more === 1, await list());
  await shot('list');
  await page.locator('.mo-plans-more').click(); await wait(300);
  check('it has Open, Open Board, Rename… and Delete…', String(await menu()) === 'Open,Open Board,Rename…,Delete…', await menu());
  await page.keyboard.press('Escape'); await wait(200);
  await page.locator('.mo-plans-card').click({ button: 'right' }); await wait(300);
  check('and so has a right-click', (await menu()).length === 4, await menu());
  await page.keyboard.press('Escape');
  await page.mouse.move(700, 880); await page.locator('.mo-plans-more').focus(); await page.keyboard.press('Enter'); await wait(400);
  await page.keyboard.press('Escape'); await wait(400);
  check('closing its menu gives the ⋯ the keys back', await page.evaluate(() => document.activeElement.classList.contains('mo-plans-more')), 0);
  await page.setViewportSize({ width: 860, height: 900 }); await cmdNoWait(page, 'media-organizer.plans.open', 1); await wait(3_000);
  await shot('narrow');
  check('narrow: nothing runs off the panel', (await see()).over <= 0, await see());
  const ours = errors.filter((e) => !/Ollama|EmbeddingService|11434/.test(e));
  check('no error in the console', !ours.length, ours.slice(0, 4));
} catch (e) { check('the run', false, String(e?.stack || e).slice(0, 700)); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
process.exitCode = failed ? 1 : 0;
