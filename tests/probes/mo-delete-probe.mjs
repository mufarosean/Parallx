// mo-delete-probe.mjs: Delete in Atelier's library (and Save Over in its editor, and Optimize GIF), in the real app, hidden: the
// photo's file is erased from disk and its row goes; the photo beside it stays.
//
// Usage: node tests/probes/mo-delete-probe.mjs   (after `npm run build`)
import fs from 'node:fs/promises';
import { existsSync, readdirSync, watch } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, setToolEnabled, cmd } from './scene.mjs';

const ELECTRON = path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const asNode = (args) => {
  const r = spawnSync(ELECTRON, args, { cwd: PROJECT_ROOT, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return r.stdout.trim().split(/\r?\n/).pop();
};
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'parallx-modelete-'));
const appRoot = path.join(root, 'app'); const workspace = path.join(root, 'ws'); const photos = path.join(workspace, 'photos');
await fs.mkdir(path.join(appRoot, 'data'), { recursive: true });
await fs.mkdir(photos, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction');
const names = ['boxing.jpg', 'card.jpg', 'fractal.jpg', 'bars.jpg', 'moving.gif'];
for (const n of names) { // each its own picture: two alike share a preview
  const r = spawnSync(path.join(PROJECT_ROOT, 'data', 'programs', 'ffmpeg', 'ffmpeg.exe'), ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=800x600,hue=h=${40 * names.indexOf(n)}`, ...(n.endsWith('.gif') ? ['-t', '5'] : ['-frames:v', '1']), path.join(photos, n)], { windowsHide: true });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`);
}
const spec = path.join(appRoot, 'spec.json');
await fs.writeFile(spec, JSON.stringify(names.map((basename) => ({ basename, width: 800, height: 600 }))));
const dbs = ['media-organizer', 'parallx-community.media-organizer'].map((id) => path.join(workspace, '.parallx', 'extensions', id, 'data.db'));
let ids = {};
for (const db of dbs) ids = JSON.parse(asNode([path.join(PROJECT_ROOT, 'tests/probes/tag-review-seed.cjs'), 'seed', db, photos, spec])).photo;
const rows = () => dbs.map((db) => JSON.parse(asNode(['-e', `const d=new(require('better-sqlite3'))(${JSON.stringify(db)},{readonly:true});console.log(JSON.stringify(d.prepare('SELECT id FROM mo_photos').all().map(r=>r.id)))`])));

// Pieces of edits, as Remove leaves them: of the photo to delete, of one that keeps its edit, of one whose edit was saved over, and of a photo long gone.
const edits = path.join(workspace, '.parallx/extensions/media-organizer/edits');
const piece = (id) => path.join(edits, String(id), 'r1.png');
for (const id of [ids['card.jpg'], ids['boxing.jpg'], ids['bars.jpg'], 9999]) { await fs.mkdir(path.dirname(piece(id)), { recursive: true }); await fs.writeFile(piece(id), 'a piece of the picture'); }
for (const db of dbs) asNode(['-e', `const d=new(require('better-sqlite3'))(${JSON.stringify(db)});for(const id of [${ids['card.jpg']},${ids['boxing.jpg']},${ids['fractal.jpg']}])d.prepare('INSERT OR REPLACE INTO mo_photo_edits (photo_id, recipe_json) VALUES (?, ?)').run(id,'{"light":{"exposure":40},"exposure":0.6}');console.log('ok')`]);

const results = [];
const check = (name, ok, got = '') => { results.push(!!ok); console.log(`[probe] ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (${JSON.stringify(got)})`}`); };
const until = async (test, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await test()) return true; await new Promise((r) => setTimeout(r, 250)); } return !!(await test()); };
const { app, page } = await launchApp(appRoot);
try {
  await setToolEnabled(page, 'parallx-community.media-organizer', true);
  await page.waitForTimeout(2_000);
  check('at start, pieces no edit needs are erased', await until(() => !existsSync(piece(9999)) && !existsSync(piece(ids['bars.jpg'])), 15_000));
  check('and the pieces of kept edits stay', existsSync(piece(ids['card.jpg'])) && existsSync(piece(ids['boxing.jpg'])));
  await cmd(page, 'media-organizer.openGrid');
  const card = page.locator('.mo-feed-card', { has: page.locator('[aria-label*="card"], [title*="card"], img[alt*="card"]') }).or(page.locator('.mo-feed-card').filter({ hasText: 'card' })).first();
  await card.waitFor({ timeout: 8_000 }).catch(async (e) => { console.log('[probe] on screen:', JSON.stringify(await page.evaluate(() => ({ keys: [...document.querySelectorAll('[data-key]')].map((x) => x.dataset.key + (x.getClientRects().length ? '' : ' hidden')), text: document.body.innerText.slice(0, 900) })))); throw e; });
  await card.click({ modifiers: ['Control'] });
  // Its preview, where the library keeps them: named after the photo's checksum.
  const store = path.join(workspace, '.parallx');
  const previews = () => readdirSync(store, { recursive: true }).map(String).filter((n) => /_1536\.jpg$/.test(n));
  const sum = dbs.map((db) => asNode(['-e', `const d=new(require('better-sqlite3'))(${JSON.stringify(db)},{readonly:true});const r=d.prepare("SELECT f.value v FROM mo_fingerprints f JOIN mo_photos_files p ON p.file_id=f.file_id WHERE f.type='md5' AND p.photo_id=?").get(${ids['card.jpg']});console.log(r?r.v:'')`])).find(Boolean) || '';
  const shelf = path.join(workspace, '.parallx/extensions/media-organizer/thumbnails', sum.slice(0, 2), sum.slice(2, 4));
  await fs.mkdir(shelf, { recursive: true });
  await fs.copyFile(path.join(photos, 'card.jpg'), path.join(shelf, `${sum}_1536.jpg`));
  const mine = () => previews().filter((n) => sum && path.basename(n).startsWith(sum));
  check('the photo has a preview on disk', await until(() => mine().length > 0, 15_000), { sum, previews: previews() });
  const erased = []; const watcher = watch(store, { recursive: true }, (_e, n) => { if (/\.erasing$/.test(String(n))) erased.push(String(n)); });
  await page.keyboard.press('Delete');
  const confirm = page.locator('[data-px-id="media-organizer.bulkDelete.confirm"]');
  await confirm.waitFor({ timeout: 10_000 });
  check('the dialog promises no Recycle Bin', /not moved to the Recycle Bin/.test(await page.locator('.mo-bulk-dialog').innerText()));
  await confirm.click();
  const gone = path.join(photos, 'card.jpg');
  check('the file leaves the disk', await until(() => !existsSync(gone), 30_000));
  check('its photo leaves the library view', await until(async () => await card.count() === 0, 10_000));
  check('its row goes once the file has', await until(() => rows().some((r) => r.length === names.length - 1 && !r.includes(ids['card.jpg'])), 20_000), rows());
  check('its preview is erased too, not just deleted', await until(() => mine().length === 0 && erased.length > 0, 10_000), { mine: mine(), erased });
  check('the pieces of its edit go with it, another photo\'s stay', await until(() => !existsSync(piece(ids['card.jpg'])), 10_000) && existsSync(piece(ids['boxing.jpg'])));
  check('and nothing half erased is left', await until(() => !readdirSync(store, { recursive: true }).some((n) => /\.erasing$/.test(String(n))), 15_000));
  watcher.close();

  // Save, as Original: the file holds the edit now, so its pieces go.
  await cmd(page, 'media-organizer.editImage', ids['fractal.jpg']);
  await page.waitForSelector('.mo-edit-stage', { timeout: 20_000 });
  await page.waitForTimeout(2_500);
  await fs.mkdir(path.dirname(piece(ids['fractal.jpg'])), { recursive: true });
  await fs.writeFile(piece(ids['fractal.jpg']), 'a piece of the picture');
  const before = await fs.readFile(path.join(photos, 'fractal.jpg'));
  const oldOnes = new Set(); const beside = watch(photos, (_e, n) => { if (/\.erasing$/.test(String(n))) oldOnes.add(String(n)); });
  await page.locator('[data-px-id="media-organizer.imageEditor.saveAs"]').locator('visible=true').click();
  await page.locator('.context-menu .context-menu-item', { hasText: 'Original' }).click();
  void cmd(page, 'media-organizer.editor.save');
  const over = page.getByRole('button', { name: 'Replace', exact: true }).last();
  await over.waitFor({ timeout: 10_000 });
  await over.click();
  check('Save Over writes the edit into the photo', await until(async () => !before.equals(await fs.readFile(path.join(photos, 'fractal.jpg')).catch(() => before)), 20_000));
  check('and the pieces of the edit are erased', await until(() => !existsSync(piece(ids['fractal.jpg'])), 10_000));
  check('and what the original held is overwritten and gone', await until(() => oldOnes.size === 1 && !readdirSync(photos).some((n) => /\.(erasing|saving-)/.test(n)), 20_000), [...oldOnes].join());
  beside.close();

  // Optimize GIF, with no backup asked for: the old GIF and every try on the way are erased.
  const gif = path.join(photos, 'moving.gif');
  const was = await fs.readFile(gif);
  await cmd(page, 'media-organizer.openGrid');
  const moving = page.locator('.mo-feed-card').filter({ hasText: 'moving' }).or(page.locator('.mo-feed-card', { has: page.locator('[aria-label*="moving"], [title*="moving"], img[alt*="moving"]') })).first();
  await moving.click({ button: 'right' });
  await page.getByText('Optimize GIF…', { exact: true }).last().click();
  const dialog = page.getByRole('dialog', { name: 'Optimize GIFs' });
  await dialog.locator('input[type=number]').fill('0.1');
  await dialog.locator('input[type=checkbox]').first().uncheck();
  const renamed = new Set(); const tries = new Set();
  const folder = watch(photos, (_e, n) => { n = String(n); if (/\.erasing$/.test(n)) renamed.add(n); else if (/^\.mo_opt/.test(n)) tries.add(n); });
  await dialog.locator('[data-px-id="media-organizer.optimizeGif.optimize"]').click({ timeout: 15_000 });
  check('Optimize replaces the GIF with a smaller one', await until(async () => (await fs.stat(gif).catch(() => ({ size: was.length }))).size < was.length, 40_000), { was: was.length, said: await dialog.innerText().catch(() => '') });
  // a GIF this long is tried on a short slice first: that slice and the old GIF, each under a name of its own
  check('what the old GIF held, and the tries, are overwritten and gone', await until(() => renamed.size >= 2 && !readdirSync(photos).some((n) => /\.erasing$|^\.mo_opt/.test(n)), 30_000), { renamed: [...renamed], tries: [...tries], left: readdirSync(photos) });
  folder.close();
  check('the photos beside it stay', names.filter((n) => n !== 'card.jpg').every((n) => existsSync(path.join(photos, n))));
} catch (err) { check('the run', false, String(err).slice(0, 600)); } finally {
  await app.close().catch(() => {});
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
}
process.exit(results.every(Boolean) ? 0 : 1);
