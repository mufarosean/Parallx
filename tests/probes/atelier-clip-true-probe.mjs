// atelier-clip-true-probe.mjs — in Atelier's clip editor, what is seen is what
// is saved (his report of 2027-01-02), in the real app, hidden: each look on
// the stage against its MP4 and its GIF, a GIF with a frame left out, the
// speed and the length it gives, Save Frame, and an edit that is there when
// the video is opened again. Files are read back with ffmpeg.
//
//   npm run probes -- atelier-clip-true
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmdNoWait, screenshot, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-clip-true');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'), ws = path.join(root, "Ana's workspace"), shots = path.join(root, 'shots'), media = path.join(ws, 'photos');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots, media]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});

const ffmpeg = (...args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 26 });
const BARS = ['-f', 'lavfi', '-i', 'smptehdbars=size=1280x720:rate=30,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709'];
const video = path.join(media, 'bars.mp4'), silent = path.join(media, 'silent.mp4');
const made = ffmpeg(...BARS, '-f', 'lavfi', '-i', 'sine=frequency=330', '-t', '8', '-c:v', 'libx264', '-crf', '12', '-c:a', 'aac', video);
// The same picture with no word on how its colours are kept, as a screen recording has it.
ffmpeg(...BARS, '-t', '4', '-c:v', 'libx264', '-crf', '12', '-bsf:v', 'h264_metadata=matrix_coefficients=2', silent);
if (made.status !== 0) console.log(`FAIL a video to edit: ${made.stderr}`);
ffmpeg('-i', video, '-frames:v', '1', path.join(media, 'bars.jpg'));

// Two presets saved in the image editor: one strong, with parts no table can hold, and one to delete later.
const NIGHT = { exposure: 0.25, contrast: 0.2, warmth: -0.5, saturation: 0.3, vignette: -0.6, grain: 0.5, clarity: 0.4, curve: { rgb: [[0, 0.1], [1, 0.9]] }, grading: { shadows: { h: 0.65, s: 0.4, l: 0 } } };
const presets = [['Night walk', NIGHT], ['Dry paper', { saturation: -1, warmth: 0 }]];
const node = (args) => spawnSync(path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron'), args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' });
const spec = path.join(root, 'spec.json');
await fs.writeFile(spec, JSON.stringify([{ basename: 'bars.jpg', width: 1280, height: 720 }]));
const dbs = ['media-organizer', 'parallx-community.media-organizer'].map((n) => path.join(ws, '.parallx', 'extensions', n, 'data.db'));
const sql = (db, text, ...args) => node(['-e', `const D=require(${JSON.stringify(path.join(PROJECT_ROOT, 'node_modules/better-sqlite3'))});const d=new D(process.argv[1]);d.prepare(${JSON.stringify(text)}).run(...JSON.parse(process.argv[2]))`, db, JSON.stringify(args)]);
for (const db of dbs) {
  node([path.join(PROJECT_ROOT, 'tests/probes/tag-review-seed.cjs'), 'seed', db, media, spec]);
  presets.forEach(([name, look], i) => sql(db, 'INSERT INTO mo_edit_presets (name, look_json, position) VALUES (?, ?, ?)', name, JSON.stringify(look), i));
}

let failed = 0;
const check = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };

const { app, page, errors } = await launchApp(appRoot);
const wait = (ms) => page.waitForTimeout(ms);
const at = (name) => page.locator(`[data-px-id="media-organizer.clipEditor.${name}"]`).locator('visible=true').first();
const press = async (name, ms = 500) => { await at(name).click({ timeout: 8_000 }); await wait(ms); };
const shown = async (name) => (await page.locator(`[data-px-id="media-organizer.clipEditor.${name}"]`).locator('visible=true').count()) > 0;
const item = (label) => page.locator('.context-menu .context-menu-item', { hasText: label }).first();
const shot = (name) => screenshot(app, page, path.join(shots, `${name}.png`));
/** What the editor in front shows. */
const see = () => page.evaluate(() => {
  const vis = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible';
  const root = Array.from(document.querySelectorAll('.mo-ce')).find((r) => r.offsetParent);
  const all = (s, r = root) => Array.from(r.querySelectorAll(s)).filter(vis);
  const panel = all('.mo-ce-panel')[0];
  const words = (n) => n.textContent.trim();
  return {
    lanes: all('.mo-ce-lanehead-label').map(words), top: all('.mo-ce-toolbar button').map((b) => words(b) || b.title), name: root.querySelector('.mo-ce-name').title,
    titles: panel ? all('.mo-ce-group-title', panel).map(words) : [], buttons: panel ? all('button', panel).map(words).filter(Boolean) : [], fields: panel ? all('.mo-clip-label', panel).map(words) : [],
    notes: all('.mo-clip-note, .mo-ce-kbd, .mo-ce-floatbar').length, rows: all('.mo-clip-segrow').map(words), looks: panel ? all('.mo-ce-look', panel).map((b) => [words(b), b.classList.contains('mo-active'), b.querySelector('img').naturalWidth > 0]) : [],
    stage: Math.round(root.querySelector('.mo-clip-stage').getBoundingClientRect().height), status: root.querySelector('.mo-clip-status').textContent,
    marks: all('.mo-crop-handle, .mo-ce-crop-size, .mo-blur-handle, .mo-blur-outline').length, over: root.scrollWidth - root.clientWidth, panelOver: panel ? panel.scrollWidth - panel.clientWidth : 0,
  };
});
/** The average colour, 0..255, of a patch of the picture on the stage: the look's canvas, or the video. */
const PATCHES = [[0.178, 0.25], [0.285, 0.25], [0.391, 0.25], [0.498, 0.25], [0.604, 0.25], [0.71, 0.25], [0.06, 0.3]]; // the middle of the bars: white, yellow, cyan, green, magenta, red; and the grey beside them;
const patchesOf = (what) => page.evaluate(([what, at]) => {
  const root = Array.from(document.querySelectorAll('.mo-ce')).find((r) => r.offsetParent);
  const src = root.querySelector(what);
  if (!src || !src.getClientRects().length) return null;
  const c = document.createElement('canvas'); c.width = 320; c.height = 180;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0, 320, 180);
  return at.map(([x, y]) => { const d = g.getImageData(Math.round(x * 320) - 2, Math.round(y * 180) - 2, 4, 4).data; const o = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) o[i % 4] += d[i] / 16; return o.map(Math.round); });
}, [what, PATCHES]);
const filePatches = (file, kind) => { // a GIF and a picture are RGB already
  const raw = ffmpeg(...(kind === 'still' ? [] : ['-ss', '0.5']), '-i', file, '-frames:v', '1', '-vf', `scale=320:180${kind ? '' : ':in_color_matrix=bt709:in_range=tv:out_range=pc'},format=rgb24`, '-f', 'rawvideo', '-').stdout;
  return PATCHES.map(([x, y]) => { const o = [0, 0, 0]; for (let j = -2; j < 2; j++) for (let i = -2; i < 2; i++) { const p = ((Math.round(y * 180) + j) * 320 + Math.round(x * 320) + i) * 3; for (let k = 0; k < 3; k++) o[k] += raw[p + k] / 16; } return o.map(Math.round); });
};
const far = (a, b) => (a && b ? Math.max(...a.flatMap((p, i) => p.map((v, k) => Math.abs(v - b[i][k])))) : 999);
const exportTo = async (name) => {
  const out = path.join(ws, name);
  await app.evaluate(({ dialog }, o) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: o }); }, out);
  await press('export', 200); await press('export.run', 200);
  const done = await until(() => shown('toast.dismiss'), 90_000);
  if (done) await press('toast.dismiss');
  return done ? out : null;
};
const open = async (file) => { await cmdNoWait(page, 'media-organizer.openClipEditor', file); await until(() => page.evaluate((n) => { const r = Array.from(document.querySelectorAll('.mo-ce')).find((x) => x.offsetParent); return !!r && r.querySelector('.mo-ce-name').textContent.includes(n) && r.querySelector('video').readyState >= 2; }, path.basename(file, '.mp4')), 40_000); await wait(1_500); };
const seek = async (share) => { const b = await page.locator('.mo-ce-lane--ruler').locator('visible=true').first().boundingBox(); await page.mouse.click(b.x + b.width * share, b.y + b.height / 2); await wait(500); };

try {
  await setToolEnabled(page, 'parallx-community.media-organizer', true);
  await wait(3_500);
  await page.setViewportSize({ width: 1400, height: 900 });

  await open(video);
  if (await page.evaluate(() => !Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).paused)) await press('play');
  const active = () => page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce .mo-edit-value')).filter((b) => b.offsetParent).map((b) => b.textContent).slice(0, 1));
  const speed = async (v) => { await page.locator('.mo-ce .mo-edit-value').locator('visible=true').first().click(); await page.keyboard.type(String(v)); await page.keyboard.press('Enter'); await wait(400); };
  const length = async () => { await press('export', 300); const t = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce-pop-title')).find((x) => x.offsetParent && /^\d/.test(x.textContent)).textContent); await press('export', 200); return t; };
  const info = (file) => { const r = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames,duration', '-of', 'json', file], { encoding: 'utf8' }); const v = JSON.parse(r.stdout).streams[0]; return { frames: +v.nb_read_frames, seconds: +v.duration }; };
  const format = async (f) => { await press('export', 300); await press(`format.${f}`, 300); await press('export', 300); };

  // ── speed and the length it gives ──
  check('a clip says how long it is', /^0:08\./.test(await length()), await length());
  await press('tab.trim'); await speed(0.75);
  check('a speed typed is the speed, and the length follows', String(await active()) === '0.75×' && /^0:10\.\d/.test(await length()), [await active(), await length()]);
  await shot('speed');
  await speed(1); await wait(300);

  // ── a part as a GIF: a second and a half of it ──
  await seek(0.25); await page.keyboard.press('i'); await seek(0.4375); await page.keyboard.press('o');
  await format('gif');
  const strip = () => page.locator('.mo-clip-frame').locator('visible=true');
  await until(async () => (await strip().count()) === 30, 30_000); await wait(1_200);
  const whole = info(await exportTo('whole.gif'));
  await strip().nth(4).click({ button: 'right' }); await wait(400);
  const less = info(await exportTo('less.gif'));
  check('a part left out of a GIF is only that part: the rest keeps its frames', whole.frames >= 44 && less.frames < whole.frames && less.frames >= whole.frames - 4, { whole, less });
  await speed(0.5);
  const slow = info(await exportTo('slow.gif'));
  check('and the speed holds for it', Math.abs(slow.seconds - less.seconds * 2) < 0.2, { less, slow });
  await speed(1); await wait(600);
  const dropped = () => page.locator('.mo-clip-frame-deleted').locator('visible=true').count();
  await strip().nth(7).click({ button: 'right' }); await wait(600);
  await press('undo', 800);
  check('Undo brings a left out part back, and only it', (await dropped()) === 1, await dropped());
  await wait(2_000); // the strip loads again: no step for Undo, and Redo stays
  await press('redo', 800);
  check('and Redo still has it after the strip loaded again', (await dropped()) === 2, await dropped());
  await press('undo', 800);

  // ── every look, on the stage and in the file ──
  await press('tab.look');
  await seek(0.3); await wait(500);
  const plain = await patchesOf('video');
  const ids = ['cinematic', 'tealorange', 'goldenhour', 'dusk', 'neon', 'punch', 'pastel', 'warm', 'cool', 'vivid', 'fade', 'vintage'];
  const gifs = process.env.EVERY ? ids : ['tealorange', 'vintage', 'neon'];
  const seenAs = {};
  for (const id of ids) { await press(`look.${id}`, 500); seenAs[id] = await until(() => patchesOf('.mo-ce-lookview')); }
  check('every look changes the picture, each its own way', ids.every((id) => far(plain, seenAs[id]) > 6) && new Set(ids.map((id) => JSON.stringify(seenAs[id]))).size === ids.length, ids.map((id) => [id, far(plain, seenAs[id])]));
  const off = [];
  for (const id of gifs) { await press(`look.${id}`, 300); const f = await exportTo(`${id}.gif`); off.push([id, far(seenAs[id], filePatches(f, 'gif'))]); }
  check('the GIF has the colours seen on the stage', off.every(([, d]) => d <= 14), off);
  await shot('look');

  // ── Adjust: the image editor's light and colour, here ──
  await page.locator('.mo-ce-lookside button', { hasText: 'Adjust' }).locator('visible=true').click(); await wait(600);
  const slider = (id) => page.locator(`[data-px-id="media-organizer.clipEditor.slider.${id}"]`).locator('visible=true').first();
  const neonHere = await patchesOf('.mo-ce-lookview');
  check('Adjust starts from the look the clip has', far(neonHere, seenAs[gifs.at(-1)]) <= 3 && Number(await slider('saturation').inputValue()) !== 0, await slider('saturation').inputValue());
  await slider('warmth').focus(); for (let k = 0; k < 30; k++) await page.keyboard.press('ArrowRight'); await wait(900);
  const warm = await patchesOf('.mo-ce-lookview');
  check('a slider changes the stage, by the keys, and keeps them', far(warm, neonHere) > 8 && await page.evaluate(() => document.activeElement.getAttribute('data-px-id')?.endsWith('slider.warmth')), far(warm, neonHere));
  const warmFile = filePatches(await exportTo('warm.gif'), 'gif');
  check('and the file is the stage', far(warm, warmFile) <= 14, far(warm, warmFile));
  await shot('adjust');
  const playing = () => page.evaluate(() => !Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).paused);
  await page.locator('.mo-ce-adjust [data-px-id$="mini.pick-white-balance-w"], .mo-ce-adjust button[title^="Pick White Balance"]').first().click(); await wait(300);
  const box = await page.locator('.mo-clip-stage').locator('visible=true').first().boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await wait(900);
  check('picking a white changes the colours and does not play the video', !(await playing()) && far(await patchesOf('.mo-ce-lookview'), warm) > 6, [await playing(), far(await patchesOf('.mo-ce-lookview'), warm)]);
  await press('undo', 900);
  await press('look.savePreset', 500); await page.keyboard.type('Warm neon'); await page.keyboard.press('Enter'); await wait(1_200);
  await page.locator('.mo-ce-lookside button', { hasText: 'Presets' }).locator('visible=true').click(); await wait(900);
  const mine = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce-look')).filter((b) => b.offsetParent).map((b) => [b.textContent, b.classList.contains('mo-active')]));
  check('Save Preset keeps it, under Yours, and the clip wears it', mine.some(([n, on]) => n === 'Warm neon' && on) && !mine.some(([n]) => n === 'Adjusted'), mine);
  await shot('presets');
  seenAs.neon = warm;

  // ── Save Frame ──
  const still = path.join(ws, 'still.png');
  const save = async (file) => { await app.evaluate(({ dialog }, o) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: o }); }, file); await press('transport.saveFrame', 300); await until(() => fs.stat(file).then((x) => x.size > 0, () => false), 30_000); await wait(600); return filePatches(file, 'still'); };
  const stood = await patchesOf('.mo-ce-lookview');
  check('Save Frame has the look', far(stood, await save(still)) <= 8, [stood, filePatches(still, 'still')]);
  await press('tab.blur'); await press('blur.add'); await wait(500);
  const blurred = path.join(ws, 'blurred.png'); await save(blurred);
  const diff = spawnSync('ffmpeg', ['-hide_banner', '-i', still, '-i', blurred, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/average:([\d.]+|inf)/)?.[1];
  check('and the blur that is on the stage', diff && diff !== 'inf' && Number(diff) < 40, diff);

  // ── the edit stays ──
  await press('tab.trim'); await speed(0.75); await wait(1_200);
  const was = { look: seenAs.neon };
  await cmdNoWait(page, 'workbench.action.closeActiveEditor'); await wait(1_500);
  const closed = await page.evaluate(() => !Array.from(document.querySelectorAll('.mo-ce')).some((r) => r.offsetParent));
  await open(video); await press('tab.trim');
  // A second tab on it, where nothing is done, leaves the kept edit alone.
  await open(video); await cmdNoWait(page, 'workbench.action.closeActiveEditor'); await wait(1_200);
  await cmdNoWait(page, 'workbench.action.closeActiveEditor'); await wait(1_200);
  await open(video); await press('tab.trim');
  const back = { speed: await active(), look: await until(() => patchesOf('.mo-ce-lookview')), length: await length() };
  check('closed and opened again, the clip is as it was left', closed && back.speed.includes('0.75×') && /^0:0[12]\./.test(back.length) && !!back.look, { closed, was, back });
  await until(async () => (await strip().count()) === 30, 30_000); await wait(800);
  check('with the part left out of its GIF', (await dropped()) === 1, await dropped());
  await shot('reopened');
  await press('more', 300); await item('Start Over').click(); await wait(900);
  check('Start Over is the whole clip, untouched', !(await patchesOf('.mo-ce-lookview')) && String(await active()) === '1×' && /^0:08\./.test(await length()), [await active(), await length()]);
  await press('undo', 900);
  check('and Undo brings the edit back', (await active()).includes('0.75×') && !!(await until(() => patchesOf('.mo-ce-lookview'), 4_000)), await active());
  const left = (await fs.readdir(ws, { recursive: true })).filter((f) => /\.cube$|cliprender|clipasm-\d+[\\/]/.test(f)); // an emptied work folder goes with the next sweep
  check('nothing temporary is left behind', !left.length, left);
  const ours = errors.filter((e) => !/Ollama|EmbeddingService|11434/.test(e));
  check('no error in the console', !ours.length, ours.slice(0, 4));
} catch (e) { check('the run', false, String(e?.stack || e).slice(0, 700)); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
process.exitCode = failed ? 1 : 0;
