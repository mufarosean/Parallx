// atelier-clip-probe.mjs — Atelier's clip editor as drawn on 2026-12-31
// (docs/master-list/atelier-page-by-page.md), in the real app, hidden, with a
// real mouse and keyboard: a timeline of only the lanes in use, panels without
// headings and sentences, the crop as the finished picture away from its tab,
// and the presets saved in the image editor as looks. The look on screen, the
// colours in the exported file (decoded by ffmpeg) and the look's own sums are
// held against each other.
//
//   npm run probes -- atelier-clip
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmdNoWait, screenshot, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-clip');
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
const filePatches = (file) => {
  const raw = ffmpeg('-ss', '0.5', '-i', file, '-frames:v', '1', '-vf', 'scale=320:180:in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24', '-f', 'rawvideo', '-').stdout;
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

  // ── as it opens ──
  await open(silent);
  let s = await see();
  check('no sound, nothing added: the timeline is the video alone', String(s.lanes) === 'Video', s.lanes);
  await open(video);
  await until(async () => (await see()).lanes.includes('Audio'), 30_000);
  s = await see();
  check('the sound has its lane, and no empty lane shows', String(s.lanes) === 'Video,Audio', s.lanes);
  check('the bar on top is the name, undo, redo, More and one Export', s.top.length === 4 && s.top[2] === 'More' && s.top[3] === 'Export', s.top);
  check('what the file is stands on its name', /1280 × 720 · 30 fps/.test(s.name), s.name);
  check('Trim is In, Out and Length, then its speed and how long it runs for: no heading over them, no Set', !s.titles.length && String(s.fields) === 'In,Out,Length,Runs for,Reverse' && !s.buttons.includes('Set'), s);
  check('no explaining sentence, key cap or bar over the video', s.notes === 0 && s.status === '', s);
  const tall = s.stage;
  await shot('trim');

  // ── segments ──
  if (await page.evaluate(() => !Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).paused)) await press('play');
  await seek(0.3); await press('timeline.split'); await seek(0.6); await page.keyboard.press('s'); await wait(400);
  s = await see();
  check('Split makes the list, first on Trim, with full times', s.titles[0] === 'Segments' && s.rows.length === 3 && /0:00\.00 – 0:02\.\d\d/.test(s.rows[0]), s.rows);
  await shot('segments');
  await press('undo'); await press('undo');
  check('undo takes the list away', !(await see()).titles.includes('Segments'), (await see()).titles);

  // ── crop ──
  await press('tab.crop'); await press('crop');
  s = await see();
  check('Crop has six shapes, Reset, Keyframe, Auto and Point', String(s.buttons) === 'Free,1:1,9:16,16:9,4:5,4:3,Reset,Keyframe,Auto,Point', s.buttons);
  check('nothing runs off the panel', s.panelOver <= 0 && s.over <= 0, s);
  await press('crop.aspect.9-16');
  const frame = () => page.evaluate(() => { const r = Array.from(document.querySelectorAll('.mo-crop-rect')).find((x) => x.offsetParent); const b = r.getBoundingClientRect(); const c = getComputedStyle(r); return { x: b.x, y: b.y, w: b.width, h: b.height, shade: c.boxShadow, border: c.borderTopColor }; });
  const inside = async () => { // the brightness of the picture inside the crop and outside it, as painted
    const png = path.join(root, 'crop.png'); await screenshot(app, page, png);
    const f = await frame(); const w = await page.evaluate(() => innerWidth);
    const g = (x, y) => { const o = ffmpeg('-i', png, '-vf', `scale=${w}:-1,crop=6:6:${Math.round(x)}:${Math.round(y)},scale=1:1,format=gray`, '-f', 'rawvideo', '-').stdout; return o[0]; };
    return { in: g(f.x + f.w * 0.3, f.y + f.h * 0.25), out: g(f.x - 40, f.y + f.h * 0.25) };
  };
  const plain = await patchesOf('video');
  let light = null; // a hidden window paints when it can
  await until(async () => { light = await inside(); return light.out < light.in * 0.65; }, 8_000);
  check('the crop keeps its own part as bright as the video, and darkens the rest', light.in > 100 && light.out < light.in * 0.65, { light, plain });
  check('its size stands on the frame', (await see()).marks === 9, await see());
  await shot('crop');
  await press('tab.trim');
  let away = null;
  await until(async () => { away = await inside(); return away.out < 40; }, 8_000);
  s = await see();
  check('away from Crop it is the finished picture: no frame, no handles, the rest dark', s.marks === 0 && away.in > 100 && away.out < 40 && /rgba\(0, 0, 0, 0\)|transparent/.test((await frame()).border), { away, s });
  await shot('crop-away');
  await press('tab.crop');
  await press('crop.addKeyframe');
  s = await see();
  check('a keyframe brings the Motion lane, and Clear', s.lanes.includes('Motion') && s.buttons.includes('Clear'), s);
  await press('crop.clearKeys');
  s = await see();
  check('Clear takes both away', !s.lanes.includes('Motion') && !s.buttons.includes('Clear'), s);
  await press('crop');

  // ── blur and text ──
  await press('tab.blur');
  check('an empty Blur is one Add', String((await see()).buttons) === 'Add', (await see()).buttons);
  await press('blur.add'); await press('blur.add');
  s = await see();
  check('Blur lists its regions first, and has its lane', s.rows.length === 2 && s.lanes.includes('Blur') && s.marks > 0, s);
  await shot('blur');
  await at('blur.more').click(); await wait(300);
  check('a row’s ⋯ has Duplicate and Remove', (await item('Duplicate').count()) === 1 && (await item('Remove').count()) === 1, 0);
  await page.keyboard.press('Escape'); await wait(200);
  await page.locator('.mo-clip-segrow').locator('visible=true').first().focus(); await page.keyboard.press('Delete'); await wait(300);
  check('Delete on a row removes it', (await see()).rows.length === 1, (await see()).rows);
  await press('tab.trim');
  check('its box is only its effect on other tabs', (await see()).marks === 0, await see());
  await press('tab.text'); await press('text.add');
  await at('text.value').fill('The bars'); await wait(400);
  s = await see();
  check('Text lists what it holds, and has its lane', s.rows.length === 1 && s.rows[0].includes('The bars') && s.lanes.includes('Text') && !s.fields.includes('Style'), s);
  await shot('text');
  check('the room of the unused lanes was the video’s', tall - s.stage >= 40, { tall, now: s.stage });
  await page.locator('.mo-clip-segrow').locator('visible=true').first().focus(); await page.keyboard.press('Delete');
  await press('tab.blur'); await page.locator('.mo-clip-segrow').locator('visible=true').first().focus(); await page.keyboard.press('Delete'); await wait(300);
  check('with both gone, so are their lanes', String((await see()).lanes) === 'Video,Audio', (await see()).lanes);

  // ── the keys do one thing each ──
  await press('tab.text'); await press('text.add');
  await page.locator('.mo-clip-segrow').locator('visible=true').first().focus(); await page.keyboard.press(' '); await wait(400);
  check('Space on a row chooses it, and the video stays still', await page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).paused), 0);
  check('the crop’s frame takes no keys away from its tab', await page.evaluate(() => Array.from(document.querySelectorAll('.mo-crop-overlay')).every((o) => o.inert)), 0);
  await page.keyboard.press('Delete'); await wait(300);

  // ── looks saved in the image editor ──
  await press('tab.look'); await until(async () => (await see()).looks.every((l) => l[2]), 10_000);
  s = await see();
  check('the presets saved in the image editor come first, each a picture of this frame', String(s.titles) === 'Yours,Looks' && s.looks[0][0] === 'Night walk' && s.looks[1][0] === 'Dry paper' && s.looks.length === 15 && s.looks.every((l) => l[2]), s);
  await seek(0.06);
  const before = await patchesOf('video');
  await press('look.saved.1', 200);
  const seen = await until(() => patchesOf('.mo-ce-lookview'));
  check('picking one changes the video on the stage', far(before, seen) > 30 && (await see()).looks[0][1], { before, seen });
  await shot('look');
  const out = await exportTo('night.mp4');
  const file = out && filePatches(out);
  check('the exported file has the colours seen on the stage', far(seen, file) <= 8, { seen, file });
  const own = async (id, name) => { await press(`look.${id}`); const o = await exportTo(name); return o && filePatches(o); };
  const none = await own('none', 'none.mp4');
  check('no look leaves the colours as they are', far(before, none) <= 6, { before, none });
  const dusk = await own('dusk', 'dusk.mp4');
  const onStage = await patchesOf('.mo-ce-lookview');
  check('a look of the editor’s own: the file has the colours seen on the stage', far(onStage, dusk) <= 8 && far(before, onStage) > 15, { onStage, dusk });
  check('a look of the editor’s own keeps a green bar green', dusk && dusk[3][1] > dusk[3][0] + 60 && dusk[3][1] > dusk[3][2] + 60, dusk);
  await press('look.saved.1');
  const left = (await fs.readdir(ws, { recursive: true })).filter((f) => f.endsWith('.cube'));
  check('no colour table is left behind', !left.length, left);
  await press('export'); await press('previewRender', 200);
  check('Preview renders with it', !!(await until(() => shown('previewRender.close'), 60_000)), (await see()).status);
  await press('previewRender.close');

  // ── the look is the clip's own ──
  await page.keyboard.press('q'); await wait(500);
  s = await see();
  check('a queued clip shows as Queue and a count', s.top.includes('Queue 1'), s.top);
  await press('queue');
  check('its row names the look', /Night walk/.test(await page.locator('.mo-ce-qmeta').locator('visible=true').first().textContent()), 0);
  await press('queue.close');
  await press('look.none');
  for (const db of dbs) sql(db, "DELETE FROM mo_edit_presets WHERE name = 'Night walk'");
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('mo:edit-presets-changed'))); await wait(700);
  check('a deleted preset is no longer offered', !(await see()).looks.some((l) => l[0] === 'Night walk'), (await see()).looks);
  await press('undo');
  const again = await until(() => patchesOf('.mo-ce-lookview'));
  s = await see();
  check('a clip that wears it keeps it', far(seen, again) <= 3 && s.looks[0][0] === 'Night walk' && s.looks[0][1], { again, looks: s.looks });
  await press('look.dusk');
  s = await see();
  check('a look of the editor’s own takes its place', far(onStage, await patchesOf('.mo-ce-lookview')) <= 3 && s.looks.find((l) => l[0] === 'Dusk')[1] && s.looks[0][0] === 'Dry paper', s.looks);

  // ── More, and the export popover ──
  await press('more', 300);
  const menu = await page.locator('.context-menu .context-menu-item').allTextContents();
  check('More has the queue, Start Over, the queue’s preset and the keys', menu.length === 4 && ['Queue', 'Start Over', 'Save as Preset…', 'Keyboard Shortcuts'].every((w, i) => menu[i].includes(w)), menu);
  await page.keyboard.press('Escape'); await wait(200);
  await press('export');
  const pop = await page.evaluate(() => {
    const p = Array.from(document.querySelectorAll('.mo-ce-pop')).find((x) => x.offsetParent); const vis = (n) => n.checkVisibility();
    const chips = Array.from(p.querySelectorAll('.mo-ce-chips button')).map((b) => Math.round(b.getBoundingClientRect().width));
    return { head: p.querySelector('.mo-ce-pop-head').textContent, chips, fields: Array.from(p.querySelectorAll('.mo-clip-label')).filter(vis).map((l) => l.textContent), foot: Array.from(p.querySelectorAll('.mo-ce-pop-foot button')).map((b) => b.textContent), over: p.scrollWidth - p.clientWidth };
  });
  check('Export options: eight equal places, five fields, then Preview, Queue and Export', pop.chips.length === 8 && new Set(pop.chips).size === 1 && String(pop.fields) === 'Format,Frame rate,Size,Mute,Name' && String(pop.foot) === 'Preview,Queue,Export' && pop.over <= 0 && /^0:08\.\d\d~/.test(pop.head), pop);
  await shot('export');
  await page.locator('.mo-ce-encoding > summary').locator('visible=true').click(); await wait(300);
  check('Encoding opens on the rest', await page.locator('.mo-ce-encoding .mo-clip-label', { hasText: 'Encode mode' }).locator('visible=true').count() === 1, 0);
  await shot('encoding');
  await page.keyboard.press('Escape'); await press('export').catch(() => {});

  // ── sound, light, narrow ──
  await press('tab.audio');
  s = await see();
  check('Audio is its rows, then Finish and End card', String(s.titles) === 'Finish,End card' && s.fields.slice(0, 4).join() === 'Fade in,Fade out,Even out volume,Reduce noise' && s.panelOver <= 0, s);
  await shot('audio');
  await page.setViewportSize({ width: 960, height: 900 }); await wait(1_000);
  await shot('narrow');
  check('narrow: nothing runs off', (await see()).over <= 0, await see());
  const ours = errors.filter((e) => !/Ollama|EmbeddingService|11434/.test(e));
  check('no error in the console', !ours.length, ours.slice(0, 4));
} catch (e) { check('the run', false, String(e?.stack || e).slice(0, 700)); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
process.exitCode = failed ? 1 : 0;
