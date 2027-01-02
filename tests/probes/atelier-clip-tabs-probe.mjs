// atelier-clip-tabs-probe.mjs — a video has one clip tab, and it is there, with
// the video's edit, when the app starts again (his word of 2027-01-02: "yes, fix
// the clip tabs"). In the real app, hidden, started twice on one workspace.
//
//   npm run probes -- atelier-clip-tabs
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_ROOT, launchApp, cmd, cmdNoWait, screenshot, setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(PROJECT_ROOT, 'test-results', 'atelier-clip-tabs');
await fs.rm(root, { recursive: true, force: true });
const appRoot = path.join(root, 'app'), ws = path.join(root, "Ana's workspace"), shots = path.join(root, 'shots'), media = path.join(ws, 'photos');
for (const d of [path.join(appRoot, 'data'), path.join(ws, '.parallx'), shots, media]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.writeFile(path.join(ws, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});

const ffmpeg = (...args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 27 });
const D = 12, video = path.join(media, 'count.mp4'), other = path.join(media, 'other.mp4');
const made = ffmpeg('-f', 'lavfi', '-i', `color=black:s=320x180:r=30:d=${D},format=gray,geq=lum='16+floor(N/3)*1.8',format=yuv420p`, '-f', 'lavfi', '-i', `sine=frequency=440:d=${D}`, '-c:v', 'libx264', '-crf', '6', '-g', '15', '-c:a', 'aac', '-shortest', video);
if (made.status !== 0) console.log(`FAIL a video to edit: ${made.stderr}`);

await fs.copyFile(video, other);

let failed = 0;
const check = (name, ok, got) => { if (!ok) failed += 1; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };
let app, page, errors, wait;
const begin = async () => { ({ app, page, errors } = await launchApp(appRoot)); wait = (ms) => page.waitForTimeout(ms); await page.setViewportSize({ width: 1500, height: 900 }); };
const at = (name) => page.locator(`[data-px-id="media-organizer.clipEditor.${name}"]`).locator('visible=true').first();
const open = async (file) => { await cmdNoWait(page, 'media-organizer.openClipEditor', file); await until(async () => (await see())?.name === path.basename(file) && (await see()).ready); await wait(700); };
/** The editor on screen, and the clip tabs there are. */
const see = () => page.evaluate(() => {
  const r = Array.from(document.querySelectorAll('.mo-ce')).find((x) => x.offsetParent), v = r?.querySelector('video');
  const tabs = Array.from(document.querySelectorAll('.editor-group .ui-tab')).map((t) => t.textContent.replace('×', '').trim()).filter((t) => /^Clip · /.test(t));
  const none = Array.from(document.querySelectorAll('.mo-clip-unavailable')).find((x) => x.offsetParent)?.textContent;
  if (!r) return { tabs, none };
  return { tabs, none, name: r.querySelector('.mo-ce-name').textContent, ready: v.readyState >= 2, paused: v.paused, rows: Array.from(r.querySelectorAll('.mo-clip-queue-meta')).map((x) => x.textContent), fields: Array.from(r.querySelectorAll('.mo-ce-panel .mo-ce-tcfield')).filter((f) => f.offsetParent).map((f) => f.value), speed: Array.from(r.querySelectorAll('.mo-ce-panel .mo-edit-value')).find((f) => f.offsetParent)?.textContent, mine: r.contains(document.activeElement) };
});
const seek = (t) => page.evaluate((t) => { Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).currentTime = t; }, t);
const speed = async (v) => { await page.locator('.mo-ce-panel .mo-edit-value').locator('visible=true').first().click(); await page.keyboard.type(String(v)); await page.keyboard.press('Enter'); await wait(300); };

try {
  await begin();
  await setToolEnabled(page, 'parallx-community.media-organizer', true); await wait(3_000);
  await app.evaluate(({ dialog: d }, p) => { d.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, media);
  await cmd(page, 'media-organizer.scan');

  // ── one tab ──
  await open(video); await at('tab.trim').click(); await wait(300);
  check('asked for, a clip plays and has the keys', !(await see()).paused && (await see()).mine, await see());
  await at('play').click(); await seek(4); await wait(400); await at('timeline.split').click(); await wait(300); await speed(0.5); await wait(400);
  await open(other);
  check('another video has a tab of its own', (await see()).tabs.length === 2, (await see()).tabs);
  await open(video);
  let s = await see();
  check('the first one again is its own tab, as it stands', s.tabs.length === 2 && s.rows.length === 2 && s.speed === '0.5×' && s.mine, s);

  // ── In and Out from the player, on the tab there is ──
  await cmdNoWait(page, 'media-organizer.openGrid'); await wait(2_000);
  const card = page.locator('.mo-card, .mo-feed-card, .mo-list-row').locator('visible=true');
  await until(async () => (await card.count()) >= 2);
  const spot = await page.evaluate(() => { const c = Array.from(document.querySelectorAll('.mo-card, .mo-feed-card, .mo-list-row')).find((x) => x.getClientRects().length && /count/.test(`${x.getAttribute('aria-label')} ${x.textContent} ${x.querySelector('img')?.alt}`)); const r = c?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 40) }; });
  await page.mouse.dblclick(spot.x, spot.y); await wait(2_500);
  const edit = page.locator('[data-px-id="media-organizer.viewer.editClip"], [data-px-id="media-organizer.lightbox.editClip"]').locator('visible=true').first();
  await edit.waitFor({ timeout: 8_000 });
  await page.evaluate(() => { const v = Array.from(document.querySelectorAll('video')).find((x) => x.offsetParent); v.pause(); v.currentTime = 2; }); await page.locator('.mo-player').locator('visible=true').first().focus(); await wait(500); await page.keyboard.press('[');
  await page.evaluate(() => { Array.from(document.querySelectorAll('video')).find((x) => x.offsetParent).currentTime = 9; }); await wait(500); await page.keyboard.press(']'); await wait(200);
  await edit.click(); await until(async () => (await see()).fields?.length >= 2); await wait(900);
  s = await see();
  check('In and Out marked in the player open on that same tab', s.tabs.length === 2 && !s.rows.length && s.fields[0] === '0:02.00' && s.fields[1] === '0:09.00', s);
  await at('undo').click(); await wait(700);
  s = await see();
  check('and Undo brings back the parts it had', s.rows.length === 2, s);
  await page.evaluate(() => Array.from(document.querySelectorAll('.mo-ce video')).find((v) => v.offsetParent).pause());
  await wait(1_500);
  await fs.rm(other);
  await app.close();

  // ── the next start ──
  await begin();
  await until(async () => (await see()).tabs.length === 2, 40_000); await wait(2_500); // it starts on Home, its tabs beside it
  await page.locator('.editor-group .ui-tab', { hasText: 'Clip · count.mp4' }).first().click();
  s = await until(async () => { const v = await see(); return v.ready ? v : null; }, 40_000) || await see();
  await wait(1_500); s = await see();
  check('the next start has the tab with its edit', s.tabs.length === 2 && s.name === 'count.mp4' && s.rows?.length === 2, s);
  check('and it does not play by itself', s.paused, s);
  await at('tab.trim').click(); await wait(300);
  check('each part as it was', (await see()).rows.join() === '0:00.00 – 0:04.00,0:04.00 – 0:12.00' && (await see()).speed === '0.5×', await see());
  await at('play').click(); await wait(900);
  check('Play plays it', !(await see()).paused, await see());
  await open(video);
  check('opened again, it is still one tab', (await see()).tabs.length === 2, (await see()).tabs);
  await page.locator('.editor-group .ui-tab', { hasText: 'Clip · other.mp4' }).first().click(); await wait(1_500);
  check('a video that is gone says so in its tab', /other\.mp4 is not in its folder/.test((await see()).none || ''), await see());
  const ours = errors.filter((e) => !/Ollama|EmbeddingService|11434/.test(e));
  check('no error in the console', !ours.length, ours.slice(0, 4));
} catch (e) { check('the run', false, String(e?.stack || e).slice(0, 700)); await screenshot(app, page, path.join(shots, 'stopped.png')).catch(() => {}); } finally { await app.close().catch(() => {}); }
process.exitCode = failed ? 1 : 0;
