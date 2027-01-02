// atelier-clip-film-probe.mjs — a GIF's frames, the queue and a project's film
// (docs/CLIPS.md), in the real app, hidden, with a real mouse and keyboard:
// frames chosen, held and left out, and the GIF that comes of it; clips by
// their names; the film in order, one left out, made and cancelled.
//
//   npm run probes -- atelier-clip-film
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmdNoWait, screenshot, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-clip-film');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'), ws = path.join(root, 'workspace'), shots = path.join(root, 'shots');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});
const ffmpeg = (...args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 27 });
const videos = ['Harbour', 'Market'].map((n, i) => {
  const f = path.join(ws, `${n}.mp4`);
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=320x180:r=30:d=6${i ? ',hue=h=90' : ''}`, '-f', 'lavfi', '-i', 'sine=d=6', '-c:v', 'libx264', '-g', '15', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f);
  return f;
});

let failed = 0;
const check = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); } return null; };
const { app, page, errors } = await launchApp(appRoot);
const wait = (ms) => page.waitForTimeout(ms);
const at = (id) => page.locator(`[data-px-id="media-organizer.${id}"]`).locator('visible=true').first();
const press = async (id, ms = 250) => { await at(id).click({ timeout: 8_000 }); await wait(ms); };
const seen = (sel) => page.locator(sel).locator('visible=true');
const texts = (sel) => page.evaluate((q) => Array.from(document.querySelectorAll(q)).filter((e) => e.offsetParent).map((e) => e.textContent.trim()), sel);
const shot = async (name) => { for (let i = 0; i < 2; i++) { await wait(200); await screenshot(app, page, path.join(shots, `${name}.png`), { keepFocus: true }); } }; // the first picture of a hidden window can be an old one
const menu = async (label) => { await wait(250); await page.locator('.context-menu .context-menu-item', { hasText: label }).first().click(); await wait(300); };
const ready = async () => { await until(() => page.evaluate(() => { const v = Array.from(document.querySelectorAll('.mo-ce video')).find((x) => x.offsetParent); if (v && v.readyState >= 2) { v.pause(); return true; } return false; }), 30_000); await wait(700); };
const seek = async (t) => { await page.evaluate((x) => { Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).currentTime = x; }, t); await wait(250); };
const range = async (a, b) => { await seen('.mo-clip-page').first().focus(); await seek(a); await page.keyboard.press('i'); await wait(150); await seek(b); await page.keyboard.press('o'); await wait(250); };
const saveTo = (out) => app.evaluate(({ dialog }, o) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: o }); }, out);
const info = (f) => { try { const j = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_type,width,height,nb_read_packets:format=duration', '-of', 'json', f], { encoding: 'utf8' }).stdout); return { seconds: Number(j.format.duration), ...j.streams.find((s) => s.codec_type === 'video'), sound: j.streams.some((s) => s.codec_type === 'audio') }; } catch { return null; } };
const frames = () => page.evaluate(() => Array.from(document.querySelectorAll('.mo-clip-frame')).filter((f) => f.offsetParent).map((f) => ({ says: f.getAttribute('aria-label'), on: f.getAttribute('aria-selected') === 'true', wide: f.getBoundingClientRect().width })));
const speed = async (v) => { await seen('.mo-ce-panel .mo-edit-value').first().click(); await page.keyboard.type(String(v)); await page.keyboard.press('Enter'); await wait(300); };
const on = (list) => list.flatMap((f, i) => (f.on ? [i + 1] : []));
const gif = async (name) => {
  const out = path.join(ws, name); await saveTo(out);
  await press('clipEditor.export'); await press('clipEditor.export.run');
  if (await until(() => seen('[data-px-id="media-organizer.clipEditor.toast.dismiss"]').count(), 60_000)) await press('clipEditor.toast.dismiss');
  return info(out);
};

try {
  await setToolEnabled(page, 'parallx-community.media-organizer', true);
  await wait(3_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await cmdNoWait(page, 'media-organizer.openClipEditor', videos[0]);
  await ready(); await press('clipEditor.tab.trim');

  // ── a GIF's frames ──
  await range(1, 3);
  check('Runs for follows In and Out', (await at('clipEditor.runsFor').inputValue()) === '0:02.00', await at('clipEditor.runsFor').inputValue());
  await press('clipEditor.export'); await press('clipEditor.format.gif'); await page.keyboard.press('Escape');
  await until(async () => (await frames()).length === 30, 30_000); await wait(500);
  const F = (n) => seen('.mo-clip-frame').nth(n - 1);
  let f = await frames();
  check('the frames are wide enough for a finger', f.length === 30 && f.every((x) => x.wide >= 40), f[0]);
  check('nothing chosen, nothing in the panel about frames', !(await seen('[data-px-id="media-organizer.clipEditor.frames.shows"]').count()) && !on(f).length, on(f));
  const whole = await gif('whole.gif');
  await F(4).click(); await wait(200);
  check('a press chooses a frame, and its time is its own', JSON.stringify(on(await frames())) === '[4]' && (await at('clipEditor.frames.shows').inputValue()) === '0.07 s', [on(await frames()), await at('clipEditor.frames.shows').inputValue()]);
  const t = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).currentTime);
  check('and the stage shows it', Math.abs(t - (1 + (3.5 * 2) / 30)) < 0.05, t);
  await F(6).click({ modifiers: ['Shift'] }); await wait(200);
  check('Shift takes the ones between', JSON.stringify(on(await frames())) === '[4,5,6]' && (await texts('.mo-ce-group-title')).includes('Frames 4 to 6'), [on(await frames()), await texts('.mo-ce-group-title')]);
  await shot('frames');
  await page.keyboard.press('Delete'); await wait(400);
  f = await frames();
  check('Delete leaves them out', f.filter((x) => /left out/.test(x.says)).length === 3 && await at('clipEditor.frames.leaveOut').isChecked(), f.slice(3, 6));
  const less = await gif('less.gif');
  await F(4).click(); await F(6).click({ modifiers: ['Shift'] }); await page.keyboard.press('Delete'); await wait(400);
  check('Delete again brings them back', !(await frames()).some((x) => /left out/.test(x.says)), 0);
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowRight'); await wait(300);
  check('the arrow keys choose, and Shift with them takes more', JSON.stringify(on(await frames())) === '[2,3]', on(await frames()));
  await at('clipEditor.frames.shows').fill('0.5'); await page.keyboard.press('Enter'); await wait(500);
  check('a time typed is what each shows', (await frames()).filter((x) => /0\.50 s/.test(x.says)).length === 2, (await frames()).slice(0, 4));
  await F(9).click(); await at('clipEditor.frames.shows').fill('0.3'); await F(12).click(); await wait(400);
  f = await frames();
  check('a time typed and not entered is for the frame it was typed for', /0\.30 s/.test(f[8].says) && !/ s/.test(f[11].says) && on(f)[0] === 12, [f[8], f[11]]);
  await press('clipEditor.undo', 700);
  const held = await gif('held.gif');
  check('the GIF is that much shorter, and that much longer', Math.abs(whole.seconds - less.seconds - 0.2) < 0.08 && Math.abs(held.seconds - whole.seconds - 2 * (0.5 - 2 / 30)) < 0.1, [whole.seconds, less.seconds, held.seconds]);
  await press('clipEditor.undo', 700);
  check('Undo gives them their own time back', !(await frames()).some((x) => /0\.50 s/.test(x.says)), (await frames()).slice(0, 4));
  // ── undo by the keys, again and again, with a frame in hand ──
  const outs = async () => (await frames()).flatMap((x, i) => (/left out/.test(x.says) ? [i + 1] : []));
  await F(4).click(); await page.keyboard.press('Delete'); await wait(700); await F(9).click(); await page.keyboard.press('Delete'); await wait(700);
  await page.keyboard.press('Control+z'); await wait(1_500); const once = await outs();
  await page.keyboard.press('Control+z'); await wait(700);
  check('Ctrl+Z on a frame works, and works again', JSON.stringify([once, await outs()]) === '[[4],[]]', [once, await outs()]);
  await at('clipEditor.frames.leaveOut').click(); await wait(700); const switched = (await outs()).length; await page.keyboard.press('Control+z'); await wait(700);
  check('and right after the switch', switched === 1 && !(await outs()).length, [switched, await outs()]);
  await F(2).click(); await speed(2); await wait(900);
  check('a faster clip: the frame’s own time follows', (await at('clipEditor.frames.shows').count() ? await at('clipEditor.frames.shows').inputValue() : 'rebuilt') !== '0.13 s', 0);
  await speed(1); await until(async () => (await frames()).length === 30, 20_000); await wait(600);
  await F(1).click(); await F(30).click({ modifiers: ['Shift'] }); await wait(200); await page.keyboard.press('Delete'); await wait(300);
  check('a GIF keeps one frame at least', (await frames()).some((x) => !/left out/.test(x.says)) && !(await at('clipEditor.frames.leaveOut').isChecked()), 0);
  await page.keyboard.press('Escape'); await wait(200);
  await at('clipEditor.out').fill('0:01.50'); await page.keyboard.press('Enter');
  await until(async () => (await frames()).length > 0 && (await frames()).length < 30, 30_000); await wait(500);
  f = await frames();
  check('a shorter range has its own frames, as wide', f.length === 15 && f.every((x) => x.wide >= 40), [f.length, f[0]]);

  // ── another format and back, with another range ──
  const format = async (f) => { await press('clipEditor.export'); await press(`clipEditor.format.${f}`); await page.keyboard.press('Escape'); };
  await format('mp4'); await at('clipEditor.out').fill('0:02.00'); await page.keyboard.press('Enter'); await wait(300); await format('gif');
  await until(async () => (await frames()).length === 30, 20_000); await wait(700);
  f = await frames(); await F(30).click(); await wait(300);
  const last = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).currentTime);
  check('the frames are those of the range as it is now', Math.abs(last - (1 + 29.5 / 30)) < 0.05 && !f.some((x) => x.on), last);
  await seek(1.5); await seen('.mo-clip-page').first().focus(); await page.keyboard.press('s'); await wait(400); await press('clipEditor.timeline.fit'); await wait(1_200);
  const wide = () => page.evaluate(() => { const r = Array.from(document.querySelectorAll('.mo-ce-lane--ruler')).find((x) => x.offsetParent); return Math.round(r.getBoundingClientRect().width); });
  const fit = await wide(); await page.keyboard.press('Control+z'); await wait(400); await page.keyboard.press('Control+Shift+z'); await wait(1_500);
  check('in parts, the timeline stays as it was left', Math.abs((await wide()) - fit) < 3, [fit, await wide()]);
  await page.keyboard.press('Control+z'); await until(async () => (await frames()).length === 30, 20_000); await wait(500);

  // ── the queue ──
  await seen('.mo-clip-page').first().focus(); await page.keyboard.press('q'); await wait(900);
  await press('clipEditor.export'); await press('clipEditor.format.mp4'); await page.keyboard.press('Escape');
  for (const [a, b] of [[0.5, 3], [3.5, 5], [1, 2], [2, 4]]) { await range(a, b); await page.keyboard.press('q'); await wait(900); }
  await press('clipEditor.queue', 400);
  const names = () => texts('.mo-ce-qname');
  check('a clip with no name is called by its times', JSON.stringify(await names()) === JSON.stringify(['0:01.00 to 0:02.00', '0:00.50 to 0:03.00', '0:03.50 to 0:05.00', '0:01.00 to 0:02.00', '0:02.00 to 0:04.00']), await names());
  const cut = await page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce-qname, .mo-ce-qmeta')).filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth).length + Array.from(document.querySelectorAll('.mo-clip-queue-list')).filter((l) => l.offsetParent && l.scrollHeight > l.clientHeight + 1).length);
  check('nothing of it is cut off, and every clip shows', cut === 0, cut);
  await seen('[data-px-id="media-organizer.clipEditor.queueItem.more"]').nth(1).click(); await menu('Rename'); await page.keyboard.type('Ferry'); await page.keyboard.press('Enter'); await wait(500);
  check('a name given takes its place, with the times under it', (await names())[1] === 'Ferry' && (await texts('.mo-ce-qmeta')).includes('0:00.50 to 0:03.00'), [await names(), await texts('.mo-ce-qmeta')]);
  check('no count twice, and no line about saved queues when there are none', !/\d/.test(await at('clipEditor.queue.exportAll').textContent()) && !(await texts('.mo-ce-group-title')).includes('Saved queues'), await at('clipEditor.queue.exportAll').textContent());
  await shot('queue');
  await seen('[data-px-id="media-organizer.clipEditor.queueItem.more"]').nth(1).focus(); await page.keyboard.press('Enter'); await menu('Edit'); await wait(500);
  check('Edit in its menu puts it back on the page', (await names())[1] === 'Ferry · editing', await names());

  // ── a label is for its own tab's switch ──
  await cmdNoWait(page, 'media-organizer.openClipEditor', videos[1]); await ready(); await press('clipEditor.tab.trim');
  await seen('.mo-ce-panel label', { hasText: 'Reverse' }).filter({ hasText: 'Reverse' }).first().click(); await wait(300);
  check('with two clips open, a word pressed turns on this one’s switch', await at('clipEditor.reverse').isChecked(), 0);

  // ── a project's film ──
  await cmdNoWait(page, 'media-organizer.newClipProject', videos); await until(() => page.locator('[data-px-id="inputBox.input"]').count());
  await page.keyboard.type('Two places'); await page.keyboard.press('Enter'); await until(() => seen('.mo-cp').count()); await ready();
  const film = () => page.evaluate(() => { const b = Array.from(document.querySelectorAll('.mo-cp-film')).find((x) => x.offsetParent); return { parts: b.querySelectorAll('.mo-cp-filmpart').length, pictures: b.querySelectorAll('.mo-cp-filmpart img').length, widths: Array.from(b.querySelectorAll('.mo-cp-filmpart')).map((x) => Math.round(x.getBoundingClientRect().width)), line: b.querySelector('.mo-cp-filmline').textContent }; });
  check('before there are clips the film is an empty strip', (await film()).parts === 0 && (await film()).line === 'Film', await film());
  await range(1, 3); await page.keyboard.press('q'); await wait(900); await range(4, 5); await page.keyboard.press('q'); await wait(900);
  await seen('.mo-cp-list .mo-cp-row').nth(1).click(); await wait(600); await ready(); await range(2, 5); await page.keyboard.press('q'); await wait(1_200);
  let s = await film();
  check('the strip is the film’s clips, each as wide as it is long', s.parts === 3 && s.pictures === 3 && s.line === 'Film0:06.00' && Math.abs(s.widths[0] / s.widths[1] - 2) < 0.15 && Math.abs(s.widths[2] / s.widths[1] - 3) < 0.2, s);
  check('a video says its clips, once', JSON.stringify(await texts('.mo-cp-list .mo-cp-row-text')) === JSON.stringify(['Harbour2 clips', 'Market1 clip']), await texts('.mo-cp-list .mo-cp-row-text'));
  await shot('project');
  await press('clipProject.sequence', 800);
  const rows = () => texts('.mo-film-row .mo-cp-row-name');
  check('the film’s clips are called by their videos', JSON.stringify(await rows()) === JSON.stringify(['Harbour', 'Harbour', 'Market']), await rows());
  const box = await page.evaluate(() => { const r = Array.from(document.querySelectorAll('.mo-film-row')).find((x) => x.offsetParent); const q = (c) => r.querySelector(c).getBoundingClientRect(); return { high: r.getBoundingClientRect().height, gap: q('.mo-cp-row-text').left - q('.mo-cp-thumb').right }; });
  check('a row is one line: the picture, then its name beside it', box.high < 100 && box.gap >= 0 && box.gap < 30, box);
  await shot('film');
  await seen('.mo-film-row').nth(2).hover(); await seen('.mo-film-row .mo-cp-row-more').nth(2).click(); await menu('Move to Start');
  await seen('.mo-film-row input[type=checkbox]').nth(2).click(); await wait(300);
  s = await film();
  check('moved first and one left out: the strip and the length say so', (await rows())[0] === 'Market' && s.parts === 2 && s.line === 'Film0:05.00', [await rows(), s]);
  await press('clipProject.exportSequence');
  check('Export opens its settings', await at('clipProject.makeFilm').isVisible() && await at('clipProject.sequence.size').isVisible(), 0);
  await shot('film-export');
  await page.keyboard.press('Escape'); await wait(200);
  check('Escape closes them', !(await seen('[data-px-id="media-organizer.clipProject.makeFilm"]').count()), 0);
  const out = path.join(ws, 'film.mp4'); await saveTo(out);
  const bigger = async () => { await press('clipProject.sequence.size'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await wait(200); };
  await press('clipProject.exportSequence'); await bigger(); await press('clipProject.makeFilm');
  const going = /^Cancel/.test(await at('clipProject.exportSequence').textContent());
  await seen('.mo-cp-list .mo-cp-row').nth(0).click(); await wait(300); await press('clipProject.sequence', 300); // away and back while it is made
  await until(async () => /^Exported|cancelled/.test((await texts('.mo-film-status'))[0] || ''), 90_000);
  const made = info(out);
  await until(async () => /^Exported/.test((await texts('.mo-film-status'))[0] || ''), 5_000);
  check('the view come back to says it is done', going && /^Exported film\.mp4/.test((await texts('.mo-film-status'))[0] || '') && (await at('clipProject.exportSequence').textContent()) === 'Export', await texts('.mo-film-status'));
  check('the file is the film', made && Math.abs(made.seconds - 5) < 0.2 && made.width === 1920 && made.sound, made);
  const two = path.join(ws, 'stopped.mp4'); await saveTo(two);
  await press('clipProject.exportSequence'); await press('clipProject.makeFilm', 700);
  check('while it is made the button is Cancel', /^Cancel/.test(await at('clipProject.exportSequence').textContent()), await at('clipProject.exportSequence').textContent());
  await press('clipProject.exportSequence');
  await until(async () => /cancelled/.test((await texts('.mo-film-status'))[0] || ''), 30_000);
  check('Cancel stops it and leaves no file', !(await fs.stat(two).catch(() => null)) && (await at('clipProject.exportSequence').textContent()) === 'Export', await at('clipProject.exportSequence').textContent());
  const mine = errors.filter((e) => !/ERR_CONNECTION_REFUSED|[Oo]llama|[Ee]mbedding/.test(e));
  check('nothing in the console', mine.length === 0, mine.slice(0, 3));
} catch (err) { failed += 1; console.log(`FAIL stopped: ${String(err).slice(0, 400)}`); await shot('stopped').catch(() => {}); } finally { await app.close().catch(() => {}); }
console.log(failed ? `${failed} failed` : 'all ok');
process.exit(failed ? 1 : 0);
