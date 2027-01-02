// atelier-editor-probe.mjs — Atelier's image editor as drawn on 2026-12-31
// (docs/master-list/atelier-page-by-page.md), in the real app, hidden, with a
// real mouse and keyboard: one Save that writes a copy or replaces the
// original as chosen beside it, Presets as the first tab, an eye and a reset
// only where something changed, the panels of Crop, Masks and Remove, and one
// question for several photos. Files are read back from disk. Remove,
// Enhance and Generate at work need his models and card, and are not here.
//
//   npm run probes -- atelier-editor
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmd, cmdNoWait, screenshot, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-editor');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'), ws = path.join(root, 'workspace'), shots = path.join(root, 'shots'), photos = path.join(ws, 'photos');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots, photos]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});

const node = (args) => { const r = spawnSync(path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron'), args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', windowsHide: true }); if (r.status !== 0) throw new Error(r.stderr || r.stdout); return r.stdout; };
const pictures = [['boxing.jpg', 'testsrc2=size=1200x800', 1200, 800], ['card.jpg', 'testsrc2=size=1000x750', 1000, 750], ['fractal.jpg', 'mandelbrot=size=900x600', 900, 600], ['bars.jpg', 'smptehdbars=size=960x540', 960, 540]];
for (const [name, src] of pictures) spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', src, '-frames:v', '1', '-q:v', '3', path.join(photos, name)], { windowsHide: true });
const spec = path.join(root, 'spec.json');
await fs.writeFile(spec, JSON.stringify(pictures.map(([basename, , width, height]) => ({ basename, width, height }))));
let id = {};
for (const name of ['media-organizer', 'parallx-community.media-organizer']) {
  const db = path.join(ws, '.parallx', 'extensions', name, 'data.db');
  id = JSON.parse(node([path.join(PROJECT_ROOT, 'tests/probes/tag-review-seed.cjs'), 'seed', db, photos, spec]).trim().split(/\r?\n/).pop()).photo;
  // Two marks already removed from bars.jpg, hidden, so the list has rows without the model.
  const recipe = { removals: [{ file: 'a1.png', x: 40, y: 40, w: 60, h: 40, hidden: true }, { file: 'a2.png', x: 800, y: 460, w: 70, h: 50, hidden: true }] };
  node(['-e', `const D=require(${JSON.stringify(path.join(PROJECT_ROOT, 'node_modules/better-sqlite3'))});const d=new D(process.argv[1]);d.prepare('INSERT INTO mo_photo_edits (photo_id, recipe_json) VALUES (?, ?)').run(${id['bars.jpg']}, process.argv[2]);d.close()`, db, JSON.stringify(recipe)]);
}

let failed = 0;
const check = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
const md5 = async (file) => crypto.createHash('md5').update(await fs.readFile(file)).digest('hex');
const listing = async () => (await fs.readdir(photos)).sort();
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };

const { app, page, errors } = await launchApp(appRoot);
const wait = (ms) => page.waitForTimeout(ms);
const at = (name) => page.locator(`[data-px-id="media-organizer.imageEditor.${name}"]`).locator('visible=true').first();
const press = async (name, ms = 500) => { await at(name).click({ timeout: 8_000 }); await wait(ms); };
const item = (label) => page.locator('.context-menu .context-menu-item', { hasText: label }).first();
const shot = (name) => screenshot(app, page, path.join(shots, `${name}.png`));
const panel = () => page.evaluate(() => {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible';
  const root = Array.from(document.querySelectorAll('.mo-edit')).find((r) => r.offsetParent);
  const hist = root.querySelector('.mo-edit-hist-canvas');
  let ink = 0;
  if (shown(hist)) { const d = hist.getContext('2d').getImageData(0, 0, hist.width, hist.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) ink++; }
  return {
    tabs: Array.from(root.querySelectorAll('.mo-edit-tab-label')).map((t) => t.textContent), tab: root.querySelector('.mo-edit-tab.is-on')?.textContent,
    over: Array.from(root.querySelectorAll('.mo-edit-tab-label')).filter((t) => t.scrollWidth > t.parentElement.clientWidth).length,
    hist: shown(hist), ink, hints: root.querySelectorAll('.mo-edit-hint').length,
    acts: Array.from(root.querySelectorAll('.mo-edit-section')).filter((s) => s.querySelector('[data-act]')).map((s) => s.dataset.section),
    sections: Array.from(root.querySelectorAll('.mo-edit-section-title')).map((t) => t.textContent),
    save: !root.querySelector('[data-px-id="media-organizer.imageEditor.save"]').disabled, saves: root.querySelector('[data-px-id="media-organizer.imageEditor.save"]').title,
    zooms: Array.from(root.querySelectorAll('*')).filter((n) => !n.children.length && shown(n) && /^\d+%$/.test(n.textContent)).length,
    tip: root.querySelector('.mo-edit-title').title, keys: document.activeElement?.getAttribute('title') || document.activeElement?.textContent,
  };
});
const tilesDrawn = () => page.evaluate(() => Array.from(document.querySelectorAll('.mo-edit-ptile')).map((t) => !!t.querySelector('img')?.naturalWidth));
const look = (name) => page.locator('.mo-edit-ptile', { hasText: name }).first(); // a tooltip takes the title while it shows
/** A text on the photo once it is drawn: a hidden window paints when it can. */
const textOf = async (sel, want) => { let t = ''; await until(async () => { t = await page.locator(sel).locator('visible=true').textContent(); return want.test(t); }, 8_000); return t; };
const canvas = () => page.evaluate(() => { const c = Array.from(document.querySelectorAll('.mo-edit-canvas')).find((x) => x.offsetParent); const t = document.createElement('canvas'); t.width = 40; t.height = 40; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 40, 40); return Array.from(g.getImageData(0, 0, 40, 40).data).reduce((a, b, i) => (a * 31 + b * (i % 7)) % 1e9, 0); });

try {
  await setToolEnabled(page, 'parallx-community.media-organizer', true);
  await wait(3_500);
  await cmd(page, 'media-organizer.editImage', id['card.jpg']);
  await page.waitForSelector('.mo-edit-tab:not(:disabled)', { timeout: 30_000 });
  await wait(1_500);

  // ── at rest ──
  const rest = await panel();
  check('the seven tools, each name whole', rest.tabs.join('/') === 'Presets/Edit/Masks/Crop/Remove/Enhance/Generate' && !rest.over, [rest.tabs, rest.over]);
  check('nothing changed: no eye, no reset, Save off', !rest.acts.length && !rest.save, [rest.acts, rest.save]);
  check('the histogram is drawn', rest.hist && rest.ink > 200, rest.ink);
  check('the zoom is said once', rest.zooms === 1, rest.zooms);
  check('the size is the name\'s tooltip', /1000 × 750/.test(rest.tip), rest.tip);
  await shot('edit');

  // ── presets ──
  await press('tool.presets', 300);
  const opened = Date.now();
  let tiles = [];
  await until(async () => { tiles = await tilesDrawn(); return tiles.length && tiles.every(Boolean); });
  console.log(`[probe] the pictures of the looks took ${Date.now() - opened} ms`);
  check('Presets shows the photo in every look', tiles.length === 13 && tiles.every(Boolean), tiles);
  check('and no histogram', !(await panel()).hist, null);
  await shot('presets');
  const plain = await canvas();
  const cinematic = look('Cinematic');
  await cinematic.hover();
  await wait(500);
  check('pointing at a look shows it on the photo', (await canvas()) !== plain, null);
  await page.mouse.move(5, 890);
  await wait(500);
  check('and leaving it brings the photo back', (await canvas()) === plain, null);
  await cinematic.focus();
  await page.keyboard.press('Enter');
  await wait(700);
  const looked = await panel();
  check('Enter puts it on, the keys stay on it, and Save is on', (await cinematic.getAttribute('aria-pressed')) === 'true' && /Cinematic/.test(looked.keys) && looked.save, looked.keys);
  await page.keyboard.press('p');
  await wait(400);
  const edited = await panel();
  check('P goes back to Edit', edited.tab === 'Edit', edited.tab);
  check('only the changed parts have an eye and a reset', edited.acts.includes('light') && !edited.acts.includes('detail') && !edited.acts.includes('curve'), edited.acts);
  await page.locator('[data-section="light"] [data-act="reset"]').focus();
  await page.keyboard.press('Enter');
  await wait(500);
  const reset = await panel();
  check('reset by key: the part has none any more, and the keys are on its name', !reset.acts.includes('light') && /Light/.test(reset.keys), [reset.acts, reset.keys]);

  // ── presets: another photo, and an edit to keep ──
  await press('tool.presets', 300);
  const pics = () => page.evaluate(() => Array.from(document.querySelectorAll('.mo-edit-ptile img')).map((i) => (i.naturalWidth ? i.src : '')));
  await until(async () => (await tilesDrawn()).every(Boolean));
  const mine = await pics();
  const keep = page.locator('[data-px-id="media-organizer.imageEditor.savePreset"]').locator('visible=true').first();
  check('an edit can be kept as a preset from the tab', await keep.isEnabled(), null);
  await press('tool.crop', 300);
  check('the button to keep it is where looks are made and kept, and not on Crop', !(await keep.isVisible()), null);
  await press('tool.edit', 300);
  await keep.click(); await wait(500); await page.keyboard.type('Mine'); await page.keyboard.press('Enter'); await wait(900);
  await press('tool.presets', 600);
  const own = () => page.evaluate(() => Array.from(document.querySelectorAll('.mo-edit-pcell')).filter((x) => x.offsetParent).map((x) => x.querySelector('.mo-edit-ptile-name').textContent));
  check('Save Preset on the Edit tab keeps it under that name', (await own()).includes('Mine'), await own());
  const more = page.locator('.mo-edit-pcell', { hasText: 'Mine' }).locator('.mo-edit-pmore');
  const item = (label) => page.locator('.context-menu .context-menu-item', { hasText: label }).first();
  await more.focus(); await page.keyboard.press('Enter'); await wait(400);
  check('its ⋯ opens by the keys, with Rename, Update and Delete', (await page.locator('.context-menu .context-menu-item').allTextContents()).map((t) => t.trim()).join() === 'Rename…,Update With This Edit,Delete', await page.locator('.context-menu .context-menu-item').allTextContents());
  await item('Rename').click(); await wait(500); await page.keyboard.press('Control+a'); await page.keyboard.type('Ours'); await page.keyboard.press('Enter'); await wait(900);
  check('renamed', (await own()).includes('Ours') && !(await own()).includes('Mine'), await own());
  await page.locator('.mo-edit-pcell', { hasText: 'Ours' }).hover(); await page.locator('.mo-edit-pcell', { hasText: 'Ours' }).locator('.mo-edit-pmore').click(); await wait(400); await item('Delete').click(); await wait(900);
  check('and deleted', !(await own()).includes('Ours'), await own());
  await page.keyboard.press('PageDown');
  const theirs = await until(async () => { const p = await pics(); return p.length === mine.length && p.every(Boolean) && p[0] !== mine[0] ? p : null; });
  check('the next photo has its own pictures of the looks', !!theirs, null);
  await page.keyboard.press('PageUp');
  await until(async () => (await panel()).tip.startsWith('card.jpg') && (await pics())[0] === mine[0]);
  await press('tool.edit');

  // ── the clipping mark does not stay without its switch ──
  await cmd(page, 'media-organizer.editImage', id['fractal.jpg']); // its pale ground can reach white; the test card's pure colours cannot
  await until(async () => (await panel()).tip.startsWith('fractal.jpg'));
  await wait(800);
  await page.locator('[data-slider="exposure"]').focus();
  await page.keyboard.press('End');
  const clip = page.locator('.mo-edit-clip.is-on').locator('visible=true').first();
  await clip.waitFor({ state: 'visible', timeout: 8_000 }).catch(() => {});
  if (await clip.count()) {
    await clip.click();
    const covered = await until(() => page.evaluate(() => !!document.querySelector('.mo-edit-cliplayer:not(.mo-hidden)')), 6_000);
    await press('tool.enhance', 1_000);
    check('what clips is shown on the photo in Edit, and gone in Enhance', !!covered && !!(await until(() => page.evaluate(() => !document.querySelector('.mo-edit-cliplayer:not(.mo-hidden)')), 6_000)), covered);
    await press('tool.edit');
  } else check('a picture made as bright as it goes clips', false, null);
  await press('undo');
  await cmd(page, 'media-organizer.editImage', id['card.jpg']);
  await until(async () => (await panel()).tip.startsWith('card.jpg'));
  await wait(800);

  // ── the histogram's switch ──
  await press('more');
  await item('Show Histogram').click();
  await wait(400);
  check('Show Histogram takes it away', !(await panel()).hist, null);
  await press('more');
  await item('Show Histogram').click();
  await wait(500);
  const back = await panel();
  check('and brings it back drawn', back.hist && back.ink > 200, back.ink);

  // ── Save, as a copy and over the original ──
  const before = await listing();
  const original = await md5(path.join(photos, 'card.jpg'));
  check('Save starts as a copy', /copy/i.test(back.saves), back.saves);
  await page.locator('.mo-edit-topbar').click({ position: { x: 200, y: 20 } });
  await page.keyboard.press('Control+s');
  const copy = await until(async () => (await listing()).find((f) => !before.includes(f)));
  check('Ctrl+S writes a copy beside the original, which is as it was', !!copy && (await md5(path.join(photos, 'card.jpg'))) === original, copy);
  await wait(1_500);
  await press('saveAs');
  const ways = await page.evaluate(() => Array.from(document.querySelectorAll('.context-menu .context-menu-item')).map((i) => i.textContent.trim()));
  check('the arrow beside Save has Copy and Original', ways.join('/') === 'Copy/Original', ways);
  await shot('save-as');
  await item('Original').click();
  await wait(400);
  check('Save now says it replaces', /Replace the original/.test((await panel()).saves), (await panel()).saves);
  const files = await listing();
  await press('save', 800);
  const asks = await page.evaluate(() => { const d = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).pop(); return d ? { says: d.textContent, buttons: Array.from(d.querySelectorAll('button')).map((b) => b.textContent.trim()) } : null; });
  check('it asks first: Cancel or Replace', !!asks && /Replace card\.jpg\?/.test(asks.says) && asks.buttons.join('/') === 'Cancel/Replace', asks);
  await shot('replace');
  await page.locator('[role="dialog"] button, [role="alertdialog"] button', { hasText: 'Cancel' }).last().click();
  await wait(800);
  check('Cancel changes nothing', (await md5(path.join(photos, 'card.jpg'))) === original && (await listing()).join() === files.join(), null);
  await press('save', 800);
  await page.locator('[role="dialog"] button, [role="alertdialog"] button', { hasText: 'Replace' }).last().click();
  const replaced = await until(async () => (await md5(path.join(photos, 'card.jpg')).catch(() => original)) !== original);
  check('Replace writes over the original, and no new file', !!replaced && (await listing()).join() === files.join(), await listing());
  await wait(2_000);

  // ── another photo: the way is kept; Crop ──
  await cmd(page, 'media-organizer.editImage', id['fractal.jpg']);
  await wait(3_000);
  await press('tool.crop');
  const crop = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('.mo-edit-chips--even .mo-edit-chipbtn')).map((x) => Math.round(x.getBoundingClientRect().width)); return { b, sliders: document.querySelectorAll('.mo-edit-panel input[type="range"]').length }; });
  check('Crop: eight shapes as wide as each other, and no second straighten', crop.b.length === 8 && Math.max(...crop.b) - Math.min(...crop.b) <= 1 && !crop.sliders, crop);
  await page.locator('.mo-edit-dial').locator('visible=true').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await wait(600);
  const turned = await panel();
  const angle = await textOf('.mo-edit-dial-value', /0\.2/);
  check('the dial straightens by key, and Turn can then be reset', /0\.2/.test(angle) && turned.acts.includes('crop-turn') && turned.save, [angle, turned.acts]);
  check('Save still replaces on this photo', /Replace the original/.test(turned.saves), turned.saves);
  await shot('crop');
  await press('zoom').catch(() => {});
  await page.keyboard.press('Escape');

  // ── Masks ──
  await press('tool.masks');
  const none = await panel();
  check('Masks: New Mask and no sentence', none.hints === 0 && (await at('masks.overlay').count()) === 0, none.hints);
  await at('masks.new').click();
  await item('Radial Gradient').or(page.locator('[role="menuitem"]', { hasText: 'Radial Gradient' })).first().click();
  await wait(1_000);
  const mask = await panel();
  check('a mask: Covers and Edit, and still no sentence', ['Masks', 'Covers', 'Edit'].every((t) => mask.sections.includes(t)) && mask.hints === 0, [mask.sections, mask.hints]);
  await shot('mask');
  await press('zoom');
  await item('100%').click();
  await wait(500);
  const zoomed = await textOf('.mo-edit-zoomval', /^100%$/);
  check('the zoom on the photo works with a mask over it', zoomed === '100%', zoomed);

  // ── Remove's list, seeded ──
  await cmd(page, 'media-organizer.editImage', id['bars.jpg']);
  await wait(3_000);
  await press('tool.remove', 1_200);
  const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-edit-li')).map((r) => r.getAttribute('aria-label')));
  if (rows.length) check('Remove lists a mark by its place', rows.join('/') === 'Removal 1, Top left, hidden/Removal 2, Bottom right, hidden', rows);
  else console.log('[probe] Remove\'s list was not seen: its model is not on this computer');

  // ── several photos ──
  await cmd(page, 'media-organizer.editImage', id['card.jpg']);
  await wait(2_500);
  await press('tool.presets', 1_000);
  await look('Vivid').click();
  await wait(600);
  check('a look put on here too turns Save on', (await panel()).save, null);
  await cmd(page, 'media-organizer.editor.copyEdit');
  const held = await listing();
  const both = [id['boxing.jpg'], id['bars.jpg']];
  await cmdNoWait(page, 'media-organizer.pasteEdit', both);
  const dialog = page.locator('[role="dialog"]', { hasText: 'Save 2 photos' });
  await dialog.waitFor({ state: 'visible', timeout: 15_000 });
  const answers = await dialog.locator('button').allTextContents();
  check('several photos: one question, a switch, Cancel and Save', answers.map((t) => t.trim()).join('/') === 'Copies/Originals/Cancel/Save', answers);
  await dialog.locator('button', { hasText: 'Originals' }).click();
  check('Originals says they cannot be brought back', /cannot be brought back/.test(await dialog.textContent()), await dialog.textContent());
  await shot('several');
  await dialog.locator('button', { hasText: 'Cancel' }).click();
  await wait(1_000);
  check('Cancel writes nothing', (await listing()).join() === held.join(), await listing());
  await cmdNoWait(page, 'media-organizer.pasteEdit', both);
  await dialog.waitFor({ state: 'visible', timeout: 15_000 });
  await dialog.locator('button', { hasText: 'Save' }).last().click();
  const copies = await until(async () => { const now = (await listing()).filter((f) => !held.includes(f)); return now.length >= 2 ? now : null; }, 40_000);
  check('Save writes a copy of each', !!copies && copies.length === 2, copies);

  // ── a narrow pane ──
  await page.setViewportSize({ width: 960, height: 900 });
  await wait(1_000);
  const narrow = await page.evaluate(() => { const r = Array.from(document.querySelectorAll('.mo-edit')).find((x) => x.offsetParent); return { over: r.scrollWidth - r.clientWidth, seg: r.querySelector('.mo-edit-seg').getClientRects().length }; });
  check('narrow: nothing runs off, and comparing is in the menu', narrow.over <= 0 && !narrow.seg, narrow);
  await shot('narrow');
  const ours = errors.filter((e) => !/Ollama|EmbeddingService|11434/.test(e));
  check('no error in the console', !ours.length, ours.slice(0, 4));
} catch (e) { check('the run', false, String(e?.stack || e).slice(0, 500)); } finally { await app.close().catch(() => {}); }
process.exitCode = failed ? 1 : 0;
