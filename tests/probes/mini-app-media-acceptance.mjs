// @acceptance: A Mini-App uses a folder of his files (Choose Folder…, parallx.media)
//
//   1  Before a folder is chosen, list and url reject naming Choose Folder…;
//      the block offers Choose Folder….
//   2  Choose Folder… lists the workspace's folders; picking one keeps it.
//   3  The app lists the folder's pictures and sounds (subfolders as paths),
//      shows a picture from it (the image loads, its real size) and loads a
//      sound into an <audio> element.
//   4  Nothing outside the folder can be named (../ rejects).
//   5  The folder is still chosen after the app is quit and launched again.
//   6  No page errors.
//
//   xvfb-run -a node tests/probes/mini-app-media-acceptance.mjs [outDir]
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { _electron as electron } from 'playwright';
import { openBlockList } from './scene.mjs';

const repo = path.resolve(import.meta.dirname, '../..');
const root = path.resolve(process.argv[2] ?? path.join(repo, 'test-results', 'mini-app-media-acceptance'));
const appRoot = path.join(root, 'app');
const workspace = path.join(root, 'workspace');
await fs.rm(root, { recursive: true, force: true });
for (const d of [path.join(appRoot, 'data/chromium-cache'), path.join(workspace, '.parallx'), path.join(workspace, 'Media/trips'), path.join(workspace, 'Notes')]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data/last-workspace.json'), JSON.stringify({ path: workspace }));
await fs.writeFile(path.join(workspace, '.parallx/ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));

// A real 37×23 PNG and a real one-second WAV, written here.
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = ~0; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (~c) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const W = 37, H = 23, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) raw.set([200, 40, 90], y * (W * 3 + 1) + 1 + x * 3);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
const rate = 8000, samples = rate, wav = Buffer.alloc(44 + samples * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(8000 * Math.sin(i / 4)), 44 + i * 2);
await fs.writeFile(path.join(workspace, 'Media/trips/beach.png'), png);
await fs.writeFile(path.join(workspace, 'Media/chime.wav'), wav);
await fs.writeFile(path.join(workspace, 'Notes/secret.png'), png);

const env = { ...process.env, PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data/chromium-cache') };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PARALLX_SHOW_WINDOW; // hidden, always

const SRC = `title: Gallery
<p id="list"></p><p id="said"></p><p id="img"></p><p id="snd"></p><p id="out"></p>
<script>
(async () => {
  try { const f = await parallx.media.list(); list.textContent = f.map((x) => x.name + ':' + x.kind).join(','); } catch (e) { said.textContent = 'list: ' + e.message; return; }
  try { const u = await parallx.media.url('trips/beach.png'); const i = new Image(); i.onload = () => { img.textContent = i.naturalWidth + 'x' + i.naturalHeight; document.body.append(i); }; i.onerror = () => { img.textContent = 'broken'; }; i.src = u; } catch (e) { img.textContent = 'url: ' + e.message; }
  try { const u = await parallx.media.url('chime.wav'); const a = new Audio(); a.onloadedmetadata = () => { snd.textContent = 'sound ' + a.duration.toFixed(1) + 's'; }; a.onerror = () => { snd.textContent = 'sound broken'; }; a.src = u; } catch (e) { snd.textContent = 'url: ' + e.message; }
  try { await parallx.media.url('../Notes/secret.png'); out.textContent = 'escaped'; } catch (e) { out.textContent = 'refused'; }
})();
</script>`;

const problems = []; const errors = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name.split(' ')[0]); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, step = 150) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }

let app; let page;
async function launch() {
  app = await electron.launch({ args: ['.', '--mute-audio', '--no-sandbox', '--disable-gpu'], cwd: repo, env, timeout: 90000 });
  page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 900); });
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120000 });
  await until(() => page.evaluate(() => !!window.__parallx_workbench__?._services.get({ id: 'ICommandService' }).hasCommand?.('canvas.newPageWithBlock')), 60000);
  await sleep(2500);
}
const cmd = (id, ...args) => page.evaluate(({ id, args }) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args), { id, args });
const block = () => page.locator('.canvas-toolblock[data-block-type="parallx.chat.app"]').first();
const read = (sel) => block().frameLocator('iframe').locator(sel).textContent({ timeout: 4000 }).catch(() => null);
const readAll = async () => ({ list: await read('#list'), said: await read('#said'), img: await read('#img'), snd: await read('#snd'), out: await read('#out') });

try {
  await launch();
  const pageId = await cmd('canvas.newPageWithBlock', 'parallx.chat.app', { src: SRC }, 'Gallery');
  await until(async () => (await read('#said')) || (await read('#list')), 15000);
  const before = await readAll();
  check('1 with no folder chosen the app is told to use Choose Folder…', /Choose Folder…/.test(before.said ?? ''), before);
  await openBlockList(block()); const offer = block().getByRole('button', { name: /Choose Folder/ });
  check('1 the block offers Choose Folder…', await offer.isVisible().catch(() => false), null);

  await offer.click();
  const pick = page.locator('.parallx-quick-pick, [role="listbox"]').filter({ visible: true }).first();
  await pick.waitFor({ timeout: 5000 }).catch(() => {});
  const offered = await page.getByRole('option').filter({ visible: true }).allTextContents();
  check('2 Choose Folder… lists the workspace\'s folders', ['Media', 'Media/trips', 'Notes'].every((f) => offered.some((o) => o.trim().startsWith(f))), offered);
  await page.getByRole('option').filter({ visible: true }).filter({ hasText: /^\s*Media\s*$/ }).first().click();
  await until(async () => (await read('#snd'))?.startsWith('sound'), 15000);
  const after = await readAll();
  check('3 the app lists the folder\'s files, subfolders as paths, and nothing outside', after.list === 'chime.wav:audio,trips/beach.png:image', after);
  check('3 a picture from the folder shows at its real size (37x23)', after.img === '37x23', after);
  check('3 a sound from the folder loads (1.0 s)', after.snd === 'sound 1.0s', after);
  check('4 a file outside the folder cannot be named', after.out === 'refused', after);

  await sleep(1500); await app.close(); app = null;
  await launch();
  await cmd('canvas.openPage', pageId);
  await until(async () => (await read('#img')) === '37x23', 20000);
  const again = await readAll();
  check('5 after the app is quit and launched again the folder is still chosen', again.img === '37x23' && again.snd === 'sound 1.0s', again);
  check('6 no page errors', errors.length === 0, errors);
} catch (e) {
  check(`the probe ran to its end: ${String(e?.message ?? e).split('\n')[0]}`, false, String(e?.stack ?? e).slice(0, 600));
} finally {
  await app?.close().catch(() => {});
}
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall passed');
process.exit(problems.length ? 1 : 0);
