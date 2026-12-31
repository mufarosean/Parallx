// atelier-duplicates-probe.mjs — Duplicates as drawn on 2026-12-31
// (docs/master-list/atelier-page-by-page.md), in the real app, hidden, on
// files the app scans itself: every copy on disk is found, the look-alikes are
// the right ones, and Keep leaves one file, with the tags, album, favourite
// and painting of the others. Files are read back from disk, rows from the
// database.
//
//   npm run probes -- atelier-duplicates
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmd, cmdNoWait, messages, screenshot, setSetting, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-duplicates');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'), ws = path.join(root, 'workspace'), shots = path.join(root, 'shots'), pics = path.join(ws, 'Pictures');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots, ...['Studio', 'Phone', 'Travel'].map((f) => path.join(pics, f))]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});

const at = (p) => path.join(pics, p);
const make = (out, input, vf = 'null') => { const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...input, '-frames:v', '1', '-vf', vf, '-q:v', '3', at(out)], { windowsHide: true }); if (r.status !== 0) console.log(`FAIL make ${out}: ${r.stderr}`); };
const lav = (src) => ['-f', 'lavfi', '-i', src];
make('Studio/cup.jpg', lav('mandelbrot=size=900x600'));
await fs.copyFile(at('Studio/cup.jpg'), at('Phone/cup.jpg')); await fs.copyFile(at('Studio/cup.jpg'), at('Travel/cup (1).jpg'));
// One picture three ways, and bright pictures with nothing in common: read as text, their fingerprints were nearly one.
make('Travel/sea.jpg', lav('testsrc2=size=900x600'), 'eq=brightness=0.2');
make('Travel/sea edited.jpg', ['-i', at('Travel/sea.jpg')], 'eq=saturation=1.4:contrast=1.05'); make('Phone/sea small.jpg', ['-i', at('Travel/sea.jpg')], 'scale=450:300');
make('Studio/glow.jpg', lav('gradients=size=700x500:x0=0:y0=0:x1=700:y1=500:c0=white:c1=0xA0A0A0:nb_colors=2:speed=0.00001')); make('Studio/snow.jpg', lav('smptehdbars=size=640x360'), 'eq=brightness=0.45');
make('Studio/rows.jpg', lav('yuvtestsrc=size=640x480'), 'eq=brightness=0.4');

const node = (args) => spawnSync(path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron'), args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' });
let dbFile = '';
const sql = (text, ...args) => { const r = node(['-e', `const D=require(${JSON.stringify(path.join(PROJECT_ROOT, 'node_modules/better-sqlite3'))});const d=new D(process.argv[1]);d.pragma('foreign_keys=ON');const s=d.prepare(${JSON.stringify(text)});const a=JSON.parse(process.argv[2]);console.log(JSON.stringify(s.reader?s.all(...a):s.run(...a)))`, dbFile, JSON.stringify(args)]); if (r.status !== 0) throw new Error(r.stderr.slice(0, 400)); return JSON.parse(r.stdout.trim().split(/\r?\n/).pop()); };
const photo = (name) => sql('SELECT p.id AS id, p.title AS title, p.rating AS rating, fo.path AS folder, f.basename AS name FROM mo_photos p JOIN mo_photos_files l ON l.photo_id = p.id JOIN mo_files f ON f.id = l.file_id JOIN mo_folders fo ON fo.id = f.folder_id WHERE f.basename = ?', name)[0];

let failed = 0;
const check = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };
const files = async () => (await fs.readdir(pics, { recursive: true })).filter((f) => /\.jpg$/.test(f)).map((f) => f.split(path.sep).join('/')).sort();

const { app, page, errors } = await launchApp(appRoot);
const wait = (ms) => page.waitForTimeout(ms);
const shot = (name) => screenshot(app, page, path.join(shots, `${name}.png`));
const see = () => page.evaluate(() => {
  const vis = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible';
  const r = Array.from(document.querySelectorAll('.mo-dupf')).find((x) => x.offsetParent);
  if (!r) return null;
  const text = (n) => n.textContent.trim();
  return {
    groups: Array.from(r.querySelectorAll('.mo-dupf-group')).map((g) => Array.from(g.querySelectorAll('[data-key]')).map((m) => [m.getAttribute('aria-label'), Array.from(m.querySelectorAll('span')).filter((x) => !x.closest('button')).map(text).join(' | ')])),
    keeps: Array.from(r.querySelectorAll('.mo-dupf-panel .px-btn')).filter(vis).map(text), run: vis(r.querySelector('.mo-dupf-run')), sentences: r.querySelectorAll('p, .px-page-header__subtitle').length,
    pics: Array.from(r.querySelectorAll('.mo-dupf-panel img')).map((i) => i.naturalWidth > 0), over: r.scrollWidth - r.clientWidth, on: document.activeElement?.getAttribute('data-key') || '', in: r.contains(document.activeElement),
    left: [r.querySelector('.px-page-header__title'), r.querySelector('.mo-dupf-pic, .mo-dupf-tile img')].map((n) => n && Math.round(n.getBoundingClientRect().left)),
  };
});
/** By its name, and its folder where two share one (`Studio/cup.jpg`); its tooltip takes the title while it shows. */
const member = (name) => { const [n, folder = ''] = name.split('/').reverse(); return page.locator(`.mo-dupf [data-key][aria-label^="${n},"]${folder ? `[aria-label*="${folder}"]` : ''}`).locator('visible=true').first(); };
const keep = async (name) => { await member(name).click({ position: { x: 20, y: 12 } }); await member(name).locator('button').click(); await wait(500); };
const dialog = () => page.evaluate(() => { const d = document.querySelector('.mo-bulk-dialog'); return d ? { title: d.querySelector('h3').textContent, text: d.querySelector('p').textContent, box: !!d.querySelector('input') } : null; });
const confirm = async () => { await page.locator('.mo-bulk-dialog button', { hasText: 'Delete' }).click(); await wait(600); };
const menu = () => page.locator('.context-menu .context-menu-item').allTextContents();

try {
  await setToolEnabled(page, 'parallx-community.media-organizer', true);
  await wait(3_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await app.evaluate(({ dialog: d }, p) => { d.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, pics);
  await cmd(page, 'media-organizer.scan');
  for (const name of ['media-organizer', 'parallx-community.media-organizer']) { const f = path.join(ws, '.parallx', 'extensions', name, 'data.db'); if (await fs.stat(f).catch(() => null)) dbFile = f; }

  // ── Exact ──
  await cmdNoWait(page, 'media-organizer.findDuplicates');
  let s = await until(async () => { const v = await see(); return v && v.groups.length && v.pics.every(Boolean) ? v : null; }) || await see();
  const count = () => sql('SELECT COUNT(*) AS n FROM mo_photos WHERE deleted_at IS NULL')[0].n;
  check('the scan finds every copy: one group, its three places, by folder', s.groups.length === 1 && s.groups[0].length === 3 && ['Studio', 'Phone', 'Travel'].every((f) => s.groups[0].some((m) => m[1].endsWith(`| ${f}`))), s);
  check('the library still shows the picture once', count() + sql('SELECT COUNT(*) AS n FROM mo_file_copies')[0].n === (await files()).length, count());
  check('no sentence, one left edge, and no button until one is in use', s.sentences === 0 && s.left[0] === s.left[1] && !s.keeps.length && !s.run, s);
  // The item (one of the three; which one the scan met first) carries a tag, a favourite and an album.
  const cups = ['Studio/cup.jpg', 'Phone/cup.jpg', 'Travel/cup (1).jpg'];
  const item = sql("SELECT l.photo_id AS id, f.basename AS name, fo.path AS folder FROM mo_file_copies c JOIN mo_files f ON f.id = c.file_id JOIN mo_folders fo ON fo.id = f.folder_id JOIN mo_photos_files l ON l.file_id = f.id LIMIT 1")[0];
  const copy = sql('SELECT c.basename AS name, fo.path AS folder FROM mo_file_copies c JOIN mo_folders fo ON fo.id = c.folder_id')[0];
  const other = cups.find((c) => at(c) === path.join(copy.folder, copy.name)); // kept below: the one that is no item yet
  const tag = (name) => { sql('INSERT INTO mo_tags (name) VALUES (?)', name); return sql('SELECT id FROM mo_tags WHERE name = ?', name)[0].id; };
  const sea = tag('sea'), rock = tag('rock');
  sql('INSERT INTO mo_photos_tags (photo_id, tag_id) VALUES (?, ?)', item.id, rock);
  await member(other).click(); await wait(200);
  check('Keep shows on the one in use only', String((await see()).keeps) === 'Keep…', (await see()).keeps);
  await shot('exact');
  await keep(other);
  let d = await dialog();
  check('it asks, and says how many copies go', d && d.title === 'Delete 2 copies?', d);
  await page.locator('.mo-bulk-dialog button', { hasText: 'Cancel' }).click(); await wait(300);
  check('Cancel changes nothing, and the keys stay on the page', (await files()).length === 9 && (await see()).in, await see());
  await keep(other); await confirm();
  const one = await until(async () => { const f = (await files()).filter((x) => cups.includes(x)); return f.length === 1 ? f : null; }, 40_000);
  check('one file is left, the one kept', String(one) === other, await files());
  const now = sql('SELECT p.title AS title, f.basename AS name, fo.path AS folder FROM mo_photos p JOIN mo_photos_files l ON l.photo_id = p.id JOIN mo_files f ON f.id = l.file_id JOIN mo_folders fo ON fo.id = f.folder_id WHERE p.id = ?', item.id)[0];
  check('the library’s photo is that file now, and keeps its tag', now && path.join(now.folder, now.name) === at(other) && sql('SELECT tag_id FROM mo_photos_tags WHERE photo_id = ?', item.id).length === 1, now);
  await until(async () => !(await see()).groups.length);
  check('the group is gone', !(await see()).groups.length, await see());
  await shot('exact-none');

  // ── Look-alike ──
  await page.locator('.mo-dupf .ui-segmented-control__segment', { hasText: 'Look-alike' }).click();
  s = await until(async () => { const v = await see(); return v.groups.length && !v.run && v.pics.every(Boolean) ? v : null; }, 40_000) || await see();
  check('only the three of one picture look alike, side by side', s.groups.length === 1 && s.groups[0].length === 3 && s.groups[0].every((m) => /sea/.test(m[0])), s.groups);
  check('under each only what differs', s.groups[0].some((m) => /^450 × 300 · \d+ KB · Phone$/.test(m[1])) && s.groups[0].some((m) => /^900 × 600 · \d+ KB · Travel$/.test(m[1])), s.groups);
  await member('sea.jpg').click({ position: { x: 40, y: 40 } }); await wait(300);
  await shot('lookalike');
  await member('sea edited.jpg').click({ button: 'right', position: { x: 40, y: 40 } }); await wait(300);
  const items = await menu();
  check('a right-click is the library’s own menu', ['View Full Size', 'Edit Image', 'Tag…', 'Add to Album…', 'Show in Folder', 'Delete…'].every((l) => items.some((x) => x.includes(l))), items);
  await page.locator('.context-menu .context-menu-item', { hasText: 'Delete…' }).click(); await wait(300); await confirm();
  await until(async () => (await see()).groups[0]?.length === 2, 40_000);
  check('so one of three can go and two stay', (await see()).groups[0]?.length === 2 && !(await files()).includes('Travel/sea edited.jpg'), await see());
  const small = photo('sea small.jpg').id, big = photo('sea.jpg').id;
  sql('INSERT INTO mo_photos_tags (photo_id, tag_id) VALUES (?, ?)', small, sea); sql('UPDATE mo_photos SET rating = 1 WHERE id = ?', small);
  sql("INSERT INTO mo_albums (title) VALUES ('Best')"); const best = sql("SELECT id FROM mo_albums WHERE title = 'Best'")[0].id;
  sql('INSERT INTO mo_albums_photos (album_id, photo_id) VALUES (?, ?)', best, small); sql("INSERT INTO mo_plans (title, photo_id) VALUES ('Sea painting', ?)", small);
  await member('sea.jpg').focus(); await page.keyboard.press('ArrowRight'); await wait(200);
  check('the arrows walk the photos', (await see()).on === `photo:${small}` || (await see()).on === `photo:${big}`, await see());
  await member('sea.jpg').focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await wait(500);
  d = await dialog();
  check('Keep by the keys asks, and says where the tags go', d && d.title === 'Delete 1 photo?' && /tags, albums, favourite.*the one you keep/.test(d.text), d);
  await shot('question');
  await confirm();
  await until(async () => !(await files()).includes('Phone/sea small.jpg'), 40_000);
  await until(() => !photo('sea small.jpg'), 20_000);
  const kept = photo('sea.jpg');
  check('the photo kept has the tag, the favourite, the album and the painting', kept.rating === 1 && sql('SELECT tag_id AS t FROM mo_photos_tags WHERE photo_id = ?', big).some((r) => r.t === sea)
    && sql('SELECT album_id AS a FROM mo_albums_photos WHERE photo_id = ?', big).some((r) => r.a === best) && sql('SELECT photo_id AS p FROM mo_plans')[0]?.p === big, kept);

  // ── a copy made while the app is open ──
  await page.locator('.mo-dupf .ui-segmented-control__segment', { hasText: 'Exact' }).click();
  await fs.copyFile(at('Studio/snow.jpg'), at('Travel/snow copy.jpg'));
  s = await until(async () => { const v = await see(); return v.groups.length ? v : null; }, 40_000) || await see();
  check('a copy made now shows by itself', s.groups[0]?.length === 2 && s.groups[0].some((m) => m[0] === 'snow copy.jpg, Travel'), s);
  await member('snow copy.jpg').click({ button: 'right' }); await wait(300);
  check('a copy’s own menu is its file’s', String(await menu()) === 'Show in Folder,Copy File Path,Delete…', await menu());
  await page.keyboard.press('Escape'); await wait(200);
  await fs.rm(at('Travel/snow copy.jpg'));
  check('and one deleted outside goes from the list', !!(await until(async () => !(await see()).groups.length, 40_000)), await see());

  // ── what is no copy ──
  await fs.link(at('Studio/rows.jpg'), at('Phone/rows again.jpg')); // one file by two names, as a junction or other capitals give
  const clip = path.join(root, 'clip.mp4');
  spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-t', '3', '-c:v', 'libx264', '-crf', '8', clip], { windowsHide: true });
  const bytes = await fs.readFile(clip);
  await fs.writeFile(at('Studio/clip.mp4'), bytes); await wait(200);
  bytes[Math.round(bytes.length / 2)] ^= 0xff; // the same size and ends, another middle
  await fs.writeFile(at('Travel/clip.mp4'), bytes);
  await until(() => sql('SELECT COUNT(*) AS n FROM mo_videos')[0].n === 2, 60_000); await wait(2_000);
  check('one file by two names is no copy, nor a video alike only at its ends', bytes.length > 200_000 && sql('SELECT COUNT(*) AS n FROM mo_videos')[0].n === 2 && !(await see()).groups.length, [bytes.length, await see()]);

  // ── the disk is asked before anything goes ──
  await fs.copyFile(at('Studio/snow.jpg'), at('Travel/snow b.jpg'));
  await until(async () => (await see()).groups.length, 40_000); await wait(1_500);
  const st = await fs.stat(at('Travel/snow b.jpg')); const other2 = await fs.readFile(at('Travel/snow b.jpg')); other2[other2.length - 40] ^= 0xff;
  await fs.writeFile(at('Travel/snow b.jpg'), other2); await fs.utimes(at('Travel/snow b.jpg'), st.atime, st.mtime); await wait(1_500); // changed, and nothing says so
  const listed = (await see()).groups.length === 1;
  await keep('Studio/snow.jpg'); await confirm();
  const said = await until(async () => (await messages(page)).map((m) => JSON.stringify(m)).find((m) => /not the same any more/.test(m)), 10_000);
  check('a copy that is one no longer is not removed, and it says so', listed && !!said && (await files()).includes('Travel/snow b.jpg') && (await files()).includes('Studio/snow.jpg'), await files());
  if (await dialog()) await page.locator('.mo-bulk-dialog button', { hasText: 'Cancel' }).click();
  await fs.rm(at('Travel/snow b.jpg')); await until(async () => !(await see()).groups.length, 40_000);

  // ── Delete set to Trash ──
  await setSetting(page, 'mediaOrganizer.deleteMode', 'trash');
  await fs.copyFile(at('Studio/snow.jpg'), at('Phone/snow.jpg'));
  await until(async () => (await see()).groups.length, 40_000);
  await member('Studio/snow.jpg').click({ button: 'right' }); await wait(300);
  await page.locator('.context-menu .context-menu-item', { hasText: 'Move to Trash' }).click();
  await until(async () => !(await see()).groups.length, 20_000);
  const snow = sql("SELECT x.deleted_at AS gone, fo.path AS folder FROM mo_photos x JOIN mo_photos_files l ON l.photo_id = x.id JOIN mo_files f ON f.id = l.file_id JOIN mo_folders fo ON fo.id = f.folder_id WHERE f.basename = 'snow.jpg' ORDER BY x.id");
  check('Trash on the photo’s own file: the photo lives on in its copy, and that file is in Trash', !(await dialog()) && snow.length === 2 && !snow[0].gone && snow[0].folder.endsWith('Phone') && !!snow[1].gone && snow[1].folder.endsWith('Studio') && (await files()).includes('Studio/snow.jpg'), snow);
  await cmdNoWait(page, 'media-organizer.findDuplicates');
  await page.setViewportSize({ width: 820, height: 900 }); await wait(700);
  check('narrow: nothing runs off', (await see()).over <= 0, await see());
  const ours = errors.filter((e) => !/Ollama|EmbeddingService|11434/.test(e));
  check('no error in the console', !ours.length, ours.slice(0, 4));
} catch (e) { check('the run', false, String(e?.stack || e).slice(0, 700)); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
process.exitCode = failed ? 1 : 0;
