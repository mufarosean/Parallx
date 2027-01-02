// atelier-timeline-probe.mjs — the clip editor's timeline, worked as a person
// works it (his report of 2027-01-02: "the logic starts to fall through"), in
// the real app, hidden, with a real mouse and keyboard: splitting, dragging
// edges over each other and back, gaps, In and Out, speeds of parts, order,
// playing, text, undo; then a long run of random steps. The video's brightness
// says its time, so an exported file says which moments are in it.
//
//   npm run probes -- atelier-timeline        (SEED=7 STEPS=120 for another run)
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmdNoWait, screenshot, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-timeline');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'), ws = path.join(root, "Ana's workspace"), shots = path.join(root, 'shots'), media = path.join(ws, 'photos');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots, media]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});

const ffmpeg = (...args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 27 });
const D = 12, video = path.join(media, 'count.mp4');
const made = ffmpeg('-f', 'lavfi', '-i', `color=black:s=320x180:r=30:d=${D},format=gray,geq=lum='16+floor(N/3)*1.8',format=yuv420p`, '-f', 'lavfi', '-i', `sine=frequency=440:d=${D}`, '-c:v', 'libx264', '-crf', '6', '-g', '15', '-c:a', 'aac', '-shortest', video);
if (made.status !== 0) console.log(`FAIL a video to edit: ${made.stderr}`);

let failed = 0;
const check = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); } return null; };

const { app, page, errors } = await launchApp(appRoot);
const wait = (ms) => page.waitForTimeout(ms);
const at = (name) => page.locator(`[data-px-id="media-organizer.clipEditor.${name}"]`).locator('visible=true').first();
const press = async (name, ms = 300) => { await at(name).click({ timeout: 8_000 }); await wait(ms); };
const shown = async (name) => (await page.locator(`[data-px-id="media-organizer.clipEditor.${name}"]`).locator('visible=true').count()) > 0;
const shot = (name) => screenshot(app, page, path.join(shots, `${name}.png`));
/** The timeline as it stands: blocks in the order they play, rows, fields, playhead. */
const see = () => page.evaluate((D) => {
  const root = Array.from(document.querySelectorAll('.mo-ce')).find((r) => r.offsetParent);
  const vis = (n) => n.getClientRects().length > 0, all = (s) => Array.from(root.querySelectorAll(s)).filter(vis);
  const lane = root.querySelector('.mo-ce-lane--ruler').getBoundingClientRect(), s = (x) => +(((x - lane.left) / lane.width) * D).toFixed(3);
  const tc = (t) => { const m = /(\d+):([\d.]+)/.exec(t); return m ? +(m[1] * 60 + Number(m[2])).toFixed(2) : null; };
  const v = root.querySelector('video');
  return {
    blocks: all('.mo-ce-block').map((b) => { const r = b.getBoundingClientRect(); return [s(r.left), s(r.right)]; }), labels: all('.mo-ce-block').map((b) => b.textContent),
    on: all('.mo-ce-block').findIndex((b) => b.classList.contains('mo-active')), rowOn: all('.mo-clip-segrow').findIndex((b) => b.classList.contains('mo-active')),
    rows: all('.mo-clip-segrow .mo-clip-queue-meta').map((x) => x.textContent.split('–').map(tc)),
    fields: all('.mo-ce-panel .mo-ce-tcfield').map((f) => tc(f.value)), speed: all('.mo-ce-panel .mo-edit-value')[0]?.textContent, gaps: Array.from(root.querySelectorAll('.mo-ce-dim-label')).map((g) => g.getAttribute('aria-label')),
    t: v.currentTime, paused: v.paused, rate: v.playbackRate, status: root.querySelector('.mo-clip-status').textContent, text: all('.mo-ce-bar--text').map((b) => s(b.getBoundingClientRect().left)),
  };
}, D);
const lane = async (name) => page.locator(`.mo-ce-lane--${name}`).locator('visible=true').first().boundingBox();
const X = async (t) => { const b = await lane('ruler'); return b.x + (b.width * t) / D; };
const Y = async () => { const b = await lane('video'); return b.y + b.height / 2; };
const seek = async (t) => { const b = await lane('ruler'); await page.mouse.click(await X(t), b.y + b.height / 2); await wait(250); };
const choose = async (t) => { await page.mouse.click(await X(t), await Y()); await wait(250); };
/** Press at a, go to b by way of `via`, let go. (Few moves: a window not on screen takes about one a second.) */
const drag = async (a, b, via = (a + b) / 2) => { const y = await Y(); await page.mouse.move(await X(a), y); await page.mouse.down(); await page.mouse.move(await X(via), y); await page.mouse.move(await X(b), y); await page.mouse.up(); await wait(300); };
const split = async (t) => { await seek(t); await press('timeline.split'); };
const undo = async (ms = 500) => { await press('undo', ms); };
const speed = async (v) => { await page.locator('.mo-ce-panel .mo-edit-value').locator('visible=true').first().click(); await page.keyboard.type(String(v)); await page.keyboard.press('Enter'); await wait(300); };
const near = (a, b, d = 0.06) => a.length === b.length && a.every((p, i) => p.every((v, k) => Math.abs(v - b[i][k]) <= d));
const startOver = async () => { await press('more', 250); const i = page.locator('.context-menu .context-menu-item', { hasText: 'Start Over' }).first(); if (await i.getAttribute('aria-disabled') !== 'true') await i.click(); else await page.keyboard.press('Escape'); await wait(600); };
let n = 0;
/** Export as an MP4 and read it: its seconds, its sound, and the moment of the video each frame shows. */
const exported = async () => {
  const out = path.join(ws, `out${++n}.mp4`);
  await app.evaluate(({ dialog }, o) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: o }); }, out);
  await press('export', 200); await press('export.run', 200);
  if (await until(() => shown('toast.dismiss'), 60_000)) await press('toast.dismiss', 100);
  const raw = ffmpeg('-i', out, '-vf', 'scale=1:1,format=gray', '-f', 'rawvideo', '-').stdout;
  const info = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', out], { encoding: 'utf8' }).stdout).streams;
  return { frames: Array.from(raw, (v) => (v * 219) / 255 / 18), seconds: raw.length / 30, sound: info.some((x) => x.codec_type === 'audio'), soundFor: Number(info.find((x) => x.codec_type === 'audio')?.duration || 0) };
};
/** What the file should show: every part in order, each frame at its own speed. */
const wanted = (parts) => parts.flatMap(([a, b, v = 1]) => Array.from({ length: Math.round(((b - a) / v) * 30) }, (_, i) => a + (i * v) / 30));
const same = (got, parts) => { const w = wanted(parts); if (Math.abs(got.frames.length - w.length) > 2 + parts.length) return { frames: got.frames.length, wanted: w.length }; const step = Math.max(...parts.map((p) => p[2] || 1)); const bad = w.map((v, i) => [i, +v.toFixed(2), +(got.frames[Math.min(i, got.frames.length - 1)] ?? -1).toFixed(2)]).filter(([i, a, b]) => Math.abs(a - b) > 0.17 + 0.1 * step && !parts.some((_, k) => Math.abs(i - wanted(parts.slice(0, k + 1)).length) <= 2 + k)); return bad.length ? { bad: bad.slice(0, 4), of: bad.length } : null; };
/** Whether the timeline agrees with itself: nothing twice, rows and fields say what the blocks show. */
const agrees = (s) => {
  const many = s.rows.length > 0, by = [...s.blocks].sort((a, b) => a[0] - b[0]);
  if (by.some((p, i) => p[0] < -0.02 || p[1] > D + 0.02 || p[1] - p[0] < 0.03 || (i && p[0] < by[i - 1][1] - 0.02))) return 'the blocks overlap or leave the video';
  if (many && !near(s.rows, s.blocks, 0.03)) return 'the rows differ from the blocks';
  if (many && (s.on < 0 || s.on !== s.rowOn)) return 'the chosen block and row differ';
  const c = many ? s.blocks[s.on] : s.blocks[0];
  if (s.fields.length >= 3 && (Math.abs(s.fields[0] - c[0]) > 0.03 || Math.abs(s.fields[1] - c[1]) > 0.03)) return 'In and Out are not the chosen part’s';
  const label = many ? /· (.+)$/.exec(s.labels[s.on])?.[1] || '1×' : s.speed;
  return label === s.speed ? null : 'the speed is not the chosen part’s';
};

try {
  await setToolEnabled(page, 'parallx-community.media-organizer', true);
  await wait(3_000);
  await page.setViewportSize({ width: 1500, height: 900 });
  await cmdNoWait(page, 'media-organizer.openClipEditor', video);
  await until(() => page.evaluate(() => { const v = Array.from(document.querySelectorAll('.mo-ce video')).find((x) => x.offsetParent); return !!v && v.readyState >= 2; }), 30_000); await wait(1_200);
  await page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce video')).find((x) => x.offsetParent).pause());
  await press('tab.trim');
  let s;

  // ── edges ──
  await split(4); await split(8);
  s = await see();
  check('two splits are three parts, the last one chosen', near(s.blocks, [[0, 4], [4, 8], [8, 12]]) && s.on === 2 && !agrees(s), s);
  await choose(6); await drag(8, 9.5);
  s = await see();
  check('a part made longer over the next one moves the cut between them', near(s.blocks, [[0, 4], [4, 9.5], [9.5, 12]]) && s.on === 1 && !agrees(s), s);
  let f = await exported();
  check('and the file has every moment once, in order', !same(f, [[0, 12]]) && f.sound, same(f, [[0, 12]]));
  await undo();
  check('one Undo takes the whole drag back', near((await see()).blocks, [[0, 4], [4, 8], [8, 12]]), (await see()).blocks);
  await choose(10); await drag(8, 7);
  s = await see();
  check('where two touch, the edge is the chosen part’s', near(s.blocks, [[0, 4], [4, 7], [7, 12]]) && s.on === 2, s);
  await undo(); await choose(6); await drag(8, 6.5);
  s = await see();
  check('made shorter, it leaves a gap that says how long', near(s.blocks, [[0, 4], [4, 6.5], [8, 12]]) && s.gaps.length === 1 && /0:01\.5/.test(s.gaps[0]), s);
  await drag(6.5, 11.5);
  check('made longer again, it fills the gap and stops at the next part', near((await see()).blocks, [[0, 4], [4, 8], [8, 12]]), (await see()).blocks);
  await drag(8, 7, 10.5);
  check('out and back in one drag: as if it had only gone there', near((await see()).blocks, [[0, 4], [4, 7], [8, 12]]), (await see()).blocks);

  // ── the gap ──
  await page.mouse.click(await X(7.15), await Y()); await wait(300);
  s = await see();
  check('a press in a gap moves the playhead, nothing else', near(s.blocks, [[0, 4], [4, 7], [8, 12]]) && Math.abs(s.t - 7.15) < 0.1, s);
  f = await exported();
  check('the file leaves the gap out', !same(f, [[0, 7], [8, 12]]), same(f, [[0, 7], [8, 12]]));
  await seek(7.5); await page.keyboard.press('i'); await wait(300);
  s = await see();
  check('In, in a gap: the part after begins there', near(s.blocks, [[0, 4], [4, 7], [7.5, 12]]) && s.on === 2 && !agrees(s), s);
  await page.keyboard.press('o'); await wait(300);
  check('Out at a part’s first moment: the part before ends there', near((await see()).blocks, [[0, 4], [4, 7.5], [7.5, 12]], 0.08), await see());
  await seek(10); await page.keyboard.press('o'); await wait(300);
  s = await see();
  check('Out inside a part ends that part, whichever was chosen', near(s.blocks, [[0, 4], [4, 7.5], [7.5, 10]], 0.08) && s.on === 2, s);
  await page.locator('.mo-ce-dim-label').locator('visible=true').first().click(); await wait(300);
  check('a gap’s label brings it back', near((await see()).blocks, [[0, 4], [4, 7.5], [7.5, 12]], 0.08), (await see()).blocks);

  // ── speeds ──
  await startOver(); await split(4); await split(8); await choose(6); await speed(0.5);
  s = await see();
  check('a speed is the chosen part’s alone', s.labels.join() === '1,2 · 0.5×,3' && s.speed === '0.5×' && Math.abs(s.fields[3] - 8) < 0.1, s);
  await choose(10);
  check('another part says its own', (await see()).speed === '1×' && !agrees(await see()), await see());
  await speed(2);
  f = await exported();
  check('the file plays each at its own, with sound to the end', !same(f, [[0, 4], [4, 8, 0.5], [8, 12, 2]]) && f.sound && Math.abs(f.soundFor - f.seconds) < 0.3, { wrong: same(f, [[0, 4], [4, 8, 0.5], [8, 12, 2]]), sound: f.soundFor, seconds: f.seconds });
  await choose(6); await drag(8, 9);
  s = await see();
  check('a part longer over a faster one keeps both speeds', near(s.blocks, [[0, 4], [4, 9], [9, 12]]) && s.labels.join() === '1,2 · 0.5×,3 · 2×' && !agrees(s), s);
  await press('ease', 300);
  s = await see();
  f = await exported();
  check('eased, it starts and ends at its neighbours’ speeds, and runs as long as it says', Math.abs(f.seconds - (4 + s.fields[3] + 1.5)) < 0.15 && s.fields[3] < 9.9 && f.frames.every((v, i) => !i || v >= f.frames[i - 1] - 0.15) && f.sound && Math.abs(f.soundFor - f.seconds) < 0.3, { s: s.fields, seconds: f.seconds, sound: f.soundFor });
  await shot('ease');
  await page.locator('.mo-ce-panel .mo-ce-tcfield').locator('visible=true').nth(3).fill('0:06.00'); await page.keyboard.press('Enter'); await wait(400);
  s = await see();
  check('a length typed gives the speed', Math.abs(s.fields[3] - 6) < 0.02 && parseFloat(s.speed) > 0.5 && parseFloat(s.speed) < 1.1, s);
  await choose(2); await page.keyboard.press('Delete'); await wait(300); await choose(11); await page.keyboard.press('Delete'); await wait(400);
  s = await see();
  check('down to one part, it is the clip again, at that part’s speed', !s.rows.length && near(s.blocks, [[4, 9]]) && parseFloat(s.speed) < 1.1 && !agrees(s), s);
  await speed(1.5); f = await exported();
  check('a whole clip’s speed keeps its sound too', !same(f, [[4, 9, 1.5]]) && f.sound && Math.abs(f.soundFor - f.seconds) < 0.3, { wrong: same(f, [[4, 9, 1.5]]), f: [f.seconds, f.soundFor] });
  await split(6);
  s = await see();
  check('split again, both halves have the clip’s speed, and it is not counted twice', s.labels.join() === '1 · 1.5×,2 · 1.5×' && s.speed === '1.5×', s);
  f = await exported();
  check('the file too', !same(f, [[4, 9, 1.5]]), same(f, [[4, 9, 1.5]]));

  // ── In and Out of one range ──
  await startOver(); await seek(3); await page.keyboard.press('o'); await wait(200); await seek(6); await page.keyboard.press('i'); await wait(300);
  check('In past Out: the clip runs from there to the end, never nothing', near((await see()).blocks, [[6, 12]]) && !agrees(await see()), await see());
  await seek(2); await page.keyboard.press('o'); await wait(300);
  check('Out before In: from the start to there', near((await see()).blocks, [[0, 2]]), await see());

  // ── order, and playing ──
  await startOver(); await split(4); await split(8);
  await page.locator('.mo-clip-segrow').locator('visible=true').nth(2).focus(); await page.keyboard.press('Control+Shift+ArrowUp'); await wait(200); await page.locator('.mo-clip-segrow').locator('visible=true').nth(1).focus(); await page.keyboard.press('Control+Shift+ArrowUp'); await wait(300);
  s = await see();
  check('the last part moved to the front plays first', near(s.blocks, [[8, 12], [0, 4], [4, 8]]) && !agrees(s), s);
  f = await exported();
  check('and is first in the file', !same(f, [[8, 12], [0, 8]]), same(f, [[8, 12], [0, 8]]));
  await choose(2); await speed(4); await choose(6); await speed(4); await choose(10); await speed(4);
  await drag(8, 9);
  const trail = async (ms) => { const end = Date.now() + ms, out = []; while (Date.now() < end) { const v = await see(); out.push([+v.t.toFixed(2), v.rate, v.paused]); await wait(60); } return out; };
  await page.locator('.mo-clip-segrow').locator('visible=true').nth(0).click(); await wait(300); await press('transport.loop', 150); await press('play', 50);
  let tr = await trail(4_500);
  const order = tr.map(([t]) => (t >= 8.9 ? 'c' : t < 4.05 ? 'a' : t <= 8.35 ? 'b' : '?')).filter((v, i, l) => v !== l[i - 1]).join('');
  check('it plays in that order, over the gap, at each speed, and stops at the end', order === 'cab' && tr.slice(2, 8).every((v) => v[1] === 4) && tr.at(-1)[2], { order, end: tr.at(-1), tr: tr.slice(0, 6) });
  await press('transport.loop', 150);
  await seek(8.5); await press('play', 100); tr = await trail(900); await press('play', 150);
  check('played from a gap, it goes on to the next part', tr.every(([t], i) => i < 3 || t < 8.05 || t >= 8.95), tr.slice(0, 6));

  // ── playing on, and the keys ──
  await startOver(); await split(4); await split(8); await choose(2); await seek(6); await page.keyboard.press(' '); await wait(700); await page.keyboard.press(' '); await wait(200);
  s = await see();
  check('Space plays on from the playhead, whichever part is chosen', s.on === 0 && s.t > 6.2 && s.t < 7.5 && s.paused, s);
  await page.locator('.mo-clip-segrow').locator('visible=true').first().focus(); await page.keyboard.press('Delete'); await wait(400);
  s = await see();
  check('Delete on a row removes that part, and only it', near(s.blocks, [[4, 8], [8, 12]]), s.blocks);
  await page.locator('.mo-ce-dim-label').locator('visible=true').first().click(); await wait(300); await seek(2); await page.keyboard.press('s'); await wait(300);
  check('after a gap is brought back the keys still work', (await see()).blocks.length === 3, (await see()).blocks);
  const slider = page.locator('[data-px-id="media-organizer.clipEditor.slider.speed"]').locator('visible=true').first();
  await slider.focus(); for (let k = 0; k < 4; k++) await page.keyboard.press('ArrowLeft');
  await wait(500);
  const slowed = (await see()).speed;
  await page.keyboard.press('Control+z'); await wait(500);
  check('the arrow keys move the speed, and Ctrl+Z on the slider takes it back', parseFloat(slowed) < 0.9 && parseFloat(slowed) > 0.7 && (await see()).speed === '1×', [slowed, (await see()).speed]);
  await startOver(); await split(6); await page.locator('.mo-ce-panel .mo-ce-tcfield').locator('visible=true').nth(0).fill('0:07.00'); await drag(11.97, 10.97);
  check('a time typed and not entered counts before the drag after it', near((await see()).blocks, [[0, 6], [7, 11]]), (await see()).blocks);
  await seek(11.5); await press('export', 200); await press('previewRender', 200); await until(() => shown('previewRender.close'), 30_000);
  const shownFor = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-render-preview video')).pop()?.duration);
  check('Preview at the end shows the clip’s last three seconds', Math.abs(shownFor - 3) < 0.2, shownFor);
  await press('previewRender.close');

  // ── a GIF's frames follow its range ──
  await startOver(); await press('export', 200); await press('format.gif', 200); await press('export', 200);
  await until(async () => (await page.locator('.mo-clip-frame').locator('visible=true').count()) === 30, 20_000);
  await page.locator('.mo-ce-panel .mo-ce-tcfield').locator('visible=true').nth(1).fill('0:03.00'); await page.keyboard.press('Enter'); await wait(900);
  await until(async () => (await page.locator('.mo-clip-frame').locator('visible=true').count()) === 30, 20_000); await wait(600);
  check('a new Out gives the frames of the new range', await (async () => { await page.locator('.mo-clip-frame').locator('visible=true').nth(2).click(); await wait(300); return (await at('frames.shows').inputValue()) === '0.10 s'; })(), 0);
  await press('export', 200); await press('format.mp4', 200); await press('export', 200);

  // ── text stays on its moment ──
  await startOver(); await seek(7); await press('tab.text'); await press('text.add'); await page.keyboard.type('Here'); await wait(300);
  const where = (await see()).text[0];
  await press('tab.trim'); await split(2); await split(4); await choose(3); await page.keyboard.press('Delete'); await wait(300);
  check('cut before it, text stays on its moment of the video', Math.abs(where - 7) < 0.1 && Math.abs((await see()).text[0] - 7) < 0.1, [where, (await see()).text]);
  await press('tab.text', 300);
  const says = (await see()).fields[0];
  check('and the Text tab says when it plays now', Math.abs(says - 5) < 0.15, says);
  await press('tab.trim');
  await choose(1); await speed(0.5);
  check('and with the part before it slowed', Math.abs((await see()).text[0] - 7) < 0.1, (await see()).text);

  // ── undo at once ──
  await startOver(); await split(4); await split(8); await wait(500); await choose(6); await wait(500);
  await drag(8, 9); await page.keyboard.press('Control+z'); await wait(500);
  check('Ctrl+Z right after a drag takes back that drag only', near((await see()).blocks, [[0, 4], [4, 8], [8, 12]]), (await see()).blocks);
  await page.keyboard.press('Control+Shift+z'); await wait(500);
  check('and Redo does it again', near((await see()).blocks, [[0, 4], [4, 9], [9, 12]]), (await see()).blocks);

  // ── anything, in any order ──
  let seed = Number(process.env.SEED) || 20270102;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const steps = Number(process.env.STEPS) || 25, log = [];
  let wrong = null;
  await startOver();
  for (let k = 0; k < steps && !wrong; k++) {
    const now = await see(), r = rnd(), t = +(rnd() * D).toFixed(2), b = now.blocks[Math.floor(rnd() * now.blocks.length)];
    let what;
    if (r < 0.24) { what = `split ${t}`; await seek(t); await page.keyboard.press('s'); }
    else if (r < 0.5) { const from = rnd() < 0.5 ? b[0] + 0.03 : b[1] - 0.03; what = `drag ${from.toFixed(2)} to ${t}`; await drag(from, t, rnd() * D); }
    else if (r < 0.58) { what = `slide ${((b[0] + b[1]) / 2).toFixed(2)} to ${t}`; await drag((b[0] + b[1]) / 2, t); }
    else if (r < 0.66) { what = `choose ${((b[0] + b[1]) / 2).toFixed(2)}`; await choose((b[0] + b[1]) / 2); }
    else if (r < 0.74) { const v = [0.5, 0.75, 1, 1.5, 3][Math.floor(rnd() * 5)]; what = `speed ${v}`; await speed(v); }
    else if (r < 0.82) { const e = rnd() < 0.5 ? 'i' : 'o'; what = `${e} at ${t}`; await seek(t); await page.keyboard.press(e); }
    else if (r < 0.87 && now.rows.length > 3) { what = 'delete'; await page.keyboard.press('Delete'); }
    else if (r < 0.91 && now.gaps.length) { what = 'bring back'; await page.locator('.mo-ce-dim-label').locator('visible=true').first().click({ timeout: 2_000, force: true }).catch(() => {}); }
    else if (r < 0.97) { what = 'undo'; await page.keyboard.press('Control+z'); }
    else { what = 'redo'; await page.keyboard.press('Control+Shift+z'); }
    await wait(160);
    log.push(what);
    const after = await see(), bad = agrees(after);
    if (bad) wrong = { bad, step: k, last: log.slice(-5), before: now.blocks, after };
  }
  check(`${steps} random steps, and the timeline agrees with itself after each`, !wrong, wrong);
  await shot('random');
  s = await see();
  const parts = s.blocks.map((b, i) => [...(s.rows[i] || b), parseFloat(/· (.+)×/.exec(s.labels[i])?.[1] || (s.rows.length ? '1' : s.speed))]);
  f = await exported();
  check('and the file is what the timeline shows', !same(f, parts), { wrong: same(f, parts), parts });
  const ours = errors.filter((e) => !/Ollama|EmbeddingService|11434/.test(e));
  check('no error in the console', !ours.length, ours.slice(0, 4));
} catch (e) { check('the run', false, String(e?.stack || e).slice(0, 700)); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
process.exitCode = failed ? 1 : 0;
