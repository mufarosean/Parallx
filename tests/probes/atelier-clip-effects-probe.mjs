// atelier-clip-effects-probe.mjs — a look with clarity, sharpening, a vignette
// and grain on a clip (his word of 2027-01-02: "number 4 too"), in the real app,
// hidden: the picture on the stage against the same moment of the exported
// file, whole, cropped and made smaller; grain that moves; speed, sound, a
// GIF, the end card and a cancelled export.
//
//   npm run probes -- atelier-clip-effects
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmdNoWait, screenshot, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-clip-effects');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'), ws = path.join(root, "Ana's 100% workspace"), shots = path.join(root, 'shots'), media = path.join(ws, 'photos');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots, media]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});

const ffmpeg = (...args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 28 });
const video = path.join(media, 'detail.mp4'), still = path.join(media, 'detail.png');
ffmpeg('-f', 'lavfi', '-i', 'mandelbrot=size=1280x720:start_scale=0.4:end_scale=0.4', '-frames:v', '1', '-vf', 'eq=saturation=0.5:contrast=0.7', still);
const made = ffmpeg('-loop', '1', '-framerate', '30', '-i', still, '-f', 'lavfi', '-i', 'sine=frequency=330', '-t', '3', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709', '-c:v', 'libx264', '-crf', '8', '-c:a', 'aac', video);
if (made.status !== 0) console.log(`FAIL a video to edit: ${made.stderr}`);
const presets = [['Detail', { clarity: 0.6, texture: 0.5, sharpen: 1, sharpenRadius: 1.5, vignette: -0.5, warmth: 0.2 }], ['Grainy', { grain: 1, grainSize: 0.3 }]];
const node = (args) => spawnSync(path.join(PROJECT_ROOT, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron'), args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' });
const spec = path.join(root, 'spec.json');
await fs.writeFile(spec, JSON.stringify([{ basename: 'detail.png', width: 1280, height: 720 }]));
for (const n of ['media-organizer', 'parallx-community.media-organizer']) {
  const db = path.join(ws, '.parallx', 'extensions', n, 'data.db');
  node([path.join(PROJECT_ROOT, 'tests/probes/tag-review-seed.cjs'), 'seed', db, media, spec]);
  presets.forEach(([name, look], i) => node(['-e', `const D=require(${JSON.stringify(path.join(PROJECT_ROOT, 'node_modules/better-sqlite3'))});new D(process.argv[1]).prepare('INSERT INTO mo_edit_presets (name, look_json, position) VALUES (?, ?, ?)').run(...JSON.parse(process.argv[2]))`, db, JSON.stringify([name, JSON.stringify(look), i])]));
}

let failed = 0;
const check = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };
const { app, page, errors } = await launchApp(appRoot);
const wait = (ms) => page.waitForTimeout(ms);
const at = (name) => page.locator(`[data-px-id="media-organizer.clipEditor.${name}"]`).locator('visible=true').first();
const press = async (name, ms = 400) => { await at(name).click({ timeout: 8_000 }); await wait(ms); };
const shown = async (name) => (await page.locator(`[data-px-id="media-organizer.clipEditor.${name}"]`).locator('visible=true').count()) > 0;
const look = async (name) => { await page.locator('.mo-ce-look', { hasText: name }).locator('visible=true').first().click(); await wait(800); };
/** The stage's picture as a file. */
const stage = async (name) => { const f = path.join(root, `${name}.png`); const url = await page.evaluate(() => { const r = Array.from(document.querySelectorAll('.mo-ce')).find((x) => x.offsetParent); return r.querySelector('.mo-ce-lookview').toDataURL('image/png'); }); await fs.writeFile(f, Buffer.from(url.split(',')[1], 'base64')); return f; };
const exportTo = async (name, more = 90_000) => {
  const out = path.join(ws, name);
  await app.evaluate(({ dialog }, o) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: o }); }, out);
  await press('export', 200); await press('export.run', 200);
  const t0 = Date.now(), done = await until(() => shown('toast.dismiss'), more);
  if (done) await press('toast.dismiss', 200);
  exportTo.took = (Date.now() - t0) / 1000;
  return done ? out : null;
};
/** A frame of a file as a picture, and how alike two pictures are (dB; over 30 the eye sees one). */
const frame = (file, t, name) => { const f = path.join(root, `${name}.png`); ffmpeg('-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int+full_chroma_inp,format=rgb24', f); return f; };
const alike = (a, b, vf = 'null') => { const r = spawnSync('ffmpeg', ['-hide_banner', '-i', a, '-i', b, '-lavfi', `[0:v]${vf},format=rgb24[x];[1:v]format=rgb24[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const m = /average:([\d.]+|inf)/.exec(r); return m ? (m[1] === 'inf' ? 99 : Number(m[1])) : -1; };
/** What the video format alone costs a picture, at the editor's own quality: how alike it is to itself, made a clip and read back. */
const floor = (pic, vf = 'null') => { const c = path.join(root, 'floor.mp4'); ffmpeg('-loop', '1', '-framerate', '30', '-i', pic, '-t', '1.2', '-vf', `${vf},scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p,setparams=colorspace=bt709`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', c); return alike(pic, frame(c, 1, 'floor'), vf); };
const info = (file) => { const j = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,width,height,nb_read_frames,duration', '-of', 'json', file], { encoding: 'utf8' }).stdout).streams; const v = j.find((x) => x.codec_type === 'video'); return { w: v.width, h: v.height, frames: +v.nb_read_frames, seconds: +v.duration, sound: j.some((x) => x.codec_type === 'audio') }; };

try {
  await setToolEnabled(page, 'parallx-community.media-organizer', true); await wait(3_500);
  await page.setViewportSize({ width: 1500, height: 900 });
  await cmdNoWait(page, 'media-organizer.openClipEditor', video);
  await until(() => page.evaluate(() => { const v = Array.from(document.querySelectorAll('.mo-ce video')).find((x) => x.offsetParent); return !!v && v.readyState >= 2; }), 40_000); await wait(1_200);
  await page.evaluate(() => { const v = Array.from(document.querySelectorAll('.mo-ce video')).find((x) => x.offsetParent); v.pause(); v.currentTime = 1; }); await wait(600);

  // ── the whole picture ──
  await press('tab.look', 900); await look('Detail');
  const seen = await stage('stage'), plain = frame(video, 1, 'plain');
  check('the stage shows it: detail, and dark corners', alike(seen, plain) < 27, alike(seen, plain));
  const whole = await exportTo('whole.mp4');
  const near = alike(seen, frame(whole, 1, 'whole')), costs = floor(seen);
  check('and the file is the stage, but for what the format costs', near > 28 && near > costs - 1.5, { near, costs });
  const full = info(whole);
  check('every frame is there, with the sound', full.frames === 90 && full.sound, full);
  console.log(`note ${(90 / exportTo.took).toFixed(1)} frames a second at ${full.w} by ${full.h} here`);

  // ── smaller, and faster ──
  await press('export', 200);
  await page.evaluate(() => { const s = Array.from(document.querySelectorAll('.mo-ce-pop input[type=range]')).find((x) => x.offsetParent); s.value = '50'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(300); await press('export', 200);
  await press('tab.trim'); await page.locator('.mo-ce-panel .mo-edit-value').locator('visible=true').first().click(); await page.keyboard.type('2'); await page.keyboard.press('Enter'); await wait(300);
  const half = await exportTo('half.mp4'), small = info(half), less = alike(seen, frame(half, 0.5, 'half'), 'scale=640:360:flags=area');
  check('at half the size and twice the speed it looks the same, and keeps its sound', small.w === 640 && Math.abs(small.seconds - 1.5) < 0.1 && small.sound && less > 26 && less > floor(seen, 'scale=640:360:flags=area') - 3, { small, less, costs: floor(seen, 'scale=640:360:flags=area') });

  // ── cropped: the vignette is the crop's ──
  await press('more', 250); await page.locator('.context-menu .context-menu-item', { hasText: 'Start Over' }).first().click(); await wait(700);
  await page.evaluate(() => { Array.from(document.querySelectorAll('.mo-ce video')).find((x) => x.offsetParent).currentTime = 1; }); await wait(500);
  await press('tab.look', 600); await look('Detail'); await press('tab.crop'); await press('crop'); await press('crop.aspect.1-1', 900);
  const cut = await exportTo('cut.mp4'), c = info(cut), on = await stage('stage-crop');
  const rect = await page.evaluate(() => { const r = Array.from(document.querySelectorAll('.mo-ce')).find((x) => x.offsetParent), v = r.querySelector('.mo-ce-lookview').getBoundingClientRect(), k = Math.min(v.width / 1280, v.height / 720), x0 = v.x + (v.width - 1280 * k) / 2, y0 = v.y + (v.height - 720 * k) / 2, b = r.querySelector('.mo-crop-rect').getBoundingClientRect(); return [(b.x - x0) / k, (b.y - y0) / k, b.width / k].map(Math.round); });
  const best = Math.max(...[-2, -1, 0, 1, 2].flatMap((dx) => [-2, -1, 0, 1, 2].map((dy) => alike(on, frame(cut, 1, 'cut'), `crop=${c.w}:${c.h}:${Math.max(0, rect[0] + dx)}:${Math.max(0, rect[1] + dy)}`))));
  check('cropped, the file is the stage’s crop, its corners dark too', c.w === c.h && best > 30, { c, rect, best });
  await screenshot(app, page, path.join(shots, 'crop.png'));
  await press('crop');

  // ── grain ──
  await press('tab.look', 600); await look('Grainy');
  const g = await exportTo('grain.mp4'), one = frame(g, 1, 'g1'), two = frame(g, 1 + 1 / 30, 'g2'), gs = await stage('stage-grain');
  const strong = [alike(gs, plain), alike(one, plain)];
  check('grain is as strong in the file as on the stage, and new in each frame', Math.abs(strong[0] - strong[1]) < 2 && strong[0] < 32 && alike(one, two) < 32, { strong, between: alike(one, two) });
  await look('Detail');
  await press('export', 200); await press('format.gif', 200); await press('export', 200);
  const gif = await exportTo('a.gif');
  check('a GIF too', alike(seen, (ffmpeg('-ss', '1', '-i', gif, '-frames:v', '1', path.join(root, 'gif.png')), path.join(root, 'gif.png'))) > 25, 0);
  await press('export', 200); await press('format.mp4', 200); await press('export', 200);

  // ── the end card stays as it is ──
  await press('tab.audio'); await page.locator('.mo-ce-panel input[type=checkbox]').locator('visible=true').last().click(); await wait(300);
  await press('beforeAfter', 300);
  const carded = await exportTo('card.mp4'), cs = info(carded);
  const corner = (t) => { const raw = ffmpeg('-ss', String(t), '-i', carded, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24', '-f', 'rawvideo', '-').stdout; const p = (x, y) => [0, 1, 2].map((k) => raw[(y * 1280 + x) * 3 + k]); return [p(4, 4), p(640, 100)]; };
  const [edge, mid] = corner(cs.seconds - 0.3);
  // Before and After: two pictures in the look, side by side on plain black.
  const bars = corner(3.5)[0];
  check('the black beside Before and After stays black', Math.max(...bars) <= 2, bars);
  check('the end card is not darkened or sharpened', cs.seconds > 7 && Math.max(...edge.map((v, k) => Math.abs(v - mid[k]))) <= 2, { seconds: cs.seconds, edge, mid });

  // ── cancelled ──
  await app.evaluate(({ dialog }, o) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: o }); }, path.join(ws, 'never.mp4'));
  await press('export', 200); await press('export.run', 2_500); await at('export').click(); await wait(2_500);
  check('Cancel stops it, and leaves no file', (await at('export').textContent()).trim() === 'Export' && !(await fs.stat(path.join(ws, 'never.mp4')).catch(() => null)), await at('export').textContent());
  // What goes is renamed at once and erased in its own time.
  const left = (await fs.readdir(ws, { recursive: true })).filter((f) => /clipasm-\d+[\\/]/.test(f) && !f.endsWith('.erasing'));
  check('no frames are left behind', !left.length, left.slice(0, 5));
  const ours = errors.filter((e) => !/Ollama|EmbeddingService|11434/.test(e));
  check('no error in the console', !ours.length, ours.slice(0, 4));
} catch (e) { check('the run', false, String(e?.stack || e).slice(0, 700)); await screenshot(app, page, path.join(shots, 'stopped.png')).catch(() => {}); } finally { await app.close().catch(() => {}); }
process.exitCode = failed ? 1 : 0;
