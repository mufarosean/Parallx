// canvas-picture-drop-probe.mjs — pictures dropped on a page land as blocks between its blocks
//
//   npm run probes -- canvas-picture-drop
import fs from 'node:fs/promises';
import path from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { boot, repo } from './mockup-app.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };

/** A real PNG; `noise` makes it as large as its pixels. */
function png(w, h, noise = false) {
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(b.length + 8); out.writeUInt32BE(data.length, 0); b.copy(out, 4); out.writeUInt32BE(crc32(b), b.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const rows = Buffer.alloc(h * (w * 3 + 1));
  if (noise) randomBytes(rows.length).copy(rows);
  for (let y = 0; y < h; y++) { const at = y * (w * 3 + 1); rows[at] = 0; if (!noise) rows.fill(90 + (y * 100) / h, at + 1, at + 1 + w * 3); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const { app, page, wait, run, shot } = await boot(root, {});
const ws = await page.evaluate(() => window.__parallx_workbench__._workspace?.folders?.[0]?.uri?.fsPath ?? null);
const pics = path.join(ws ?? path.join(root, 'workspace'), 'pics'); await fs.mkdir(pics, { recursive: true });
const make = async (name, ...a) => { const p = path.join(pics, name); await fs.writeFile(p, png(...a)); return p; };
const small = await make('beach.png', 320, 200), odd = await make('50% off #1 a%20b.png', 300, 180), big = await make('big.png', 1800, 1750, true), third = await make('c.png', 280, 210);
check('the large picture is over the old 5 MB limit', (await fs.stat(big)).size > 5 * 1024 * 1024, (await fs.stat(big)).size);

const tool = (name, args) => page.evaluate(async ({ name, args }) => String((await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }))?.content ?? ''), { name, args });
const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(await tool('canvas_create_page', { title: 'Trip', markdown: 'one two three four\n\nsecond line here\n\n- item a\n- item b' }))[0];
await wait(600); await run('canvas.openPage', id); await wait(1500);

const { fileUrlOf } = await import(path.join(repo, 'ext/media-organizer/drag-items.js'));
/** Drag over a block and let go: `at` 0 is its top edge, 1 its bottom. */
const drop = (text, at, paths, { files = [], hold = false } = {}) => page.evaluate(async ({ text, at, uris, plain, files, hold }) => {
  const ed = [...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent);
  const p = [...ed.querySelectorAll('p')].find((e) => e.textContent.includes(text)); p.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 300)); const b = p.getBoundingClientRect();
  const dt = new DataTransfer();
  if (uris) { dt.setData('text/uri-list', uris); dt.setData('text/plain', plain); }
  for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: 'image/png' }));
  const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: b.x + 60, clientY: b.y + b.height * at + (at < 0.5 ? 2 : -2) };
  p.dispatchEvent(new DragEvent('dragenter', o)); p.dispatchEvent(new DragEvent('dragover', o));
  const g = [...document.querySelectorAll('.canvas-drop-guide')].find((e) => e.offsetParent)?.getBoundingClientRect();
  if (hold) return { line: g ? Math.round(g.top - b.top) : null };
  p.dispatchEvent(new DragEvent('drop', o));
  await new Promise((r) => setTimeout(r, 1500));
  return { line: g ? Math.round(g.top - b.top) : null, height: Math.round(b.height), left: !!document.querySelector('.canvas-drop-guide'), blocks: [...ed.children].map((c) => { const i = c.tagName === 'IMG' ? c : c.querySelector('img'); return i ? `IMG ${i.naturalWidth}` : c.innerText.trim().replace(/\s+/g, ' '); }), srcs: [...ed.querySelectorAll('img')].map((i) => i.src.slice(0, 16)) };
}, { text, at, uris: paths.map(fileUrlOf).join('\r\n'), plain: paths[0] ?? '', files, hold });

let r = await drop('one two', 0.7, [small]);
check('one picture lands after the block, whole words kept, on the line that was shown', JSON.stringify(r.blocks.slice(0, 3)) === '["one two three four","IMG 320","second line here"]' && r.line !== null && Math.abs(r.line - r.height) <= 3 && !r.left, r);
check('the page holds a link to a file, not the picture', r.srcs.every((s) => s.startsWith('parallx-media://')), r.srcs);
r = await drop('one two', 0.2, [odd, third]);
check('two at once land in order, before the block; odd names work', JSON.stringify(r.blocks.slice(0, 3)) === '["IMG 300","IMG 280","one two three four"]', r);
r = await drop('second line', 0.9, [big]);
check('a picture over 5 MB lands', r.blocks.includes('IMG 1800'), r);
r = await drop('item a', 0.9, [], { files: [{ name: 'desk.png', b64: png(260, 120).toString('base64') }] });
check('a file from the desktop lands', r.blocks.some((b) => b.includes('IMG 260')) || r.srcs.length === 5, r);
const before = r.blocks.length;
r = await drop('second line', 0.9, [path.join(pics, 'gone.png')]);
const said = await page.evaluate(() => document.body.innerText.includes('gone.png could not be read'));
check('one that is gone says so and changes nothing', r.blocks.length === before && said, { r, said });
r = await drop('second line', 0.9, ['/etc/readme.txt']);
check('a file that is not a picture is left to the page', !r.blocks.some((b) => b.startsWith('IMG') && !/IMG (300|280|320|1800|260)/.test(b)), r);

// The page's tab is behind another: resting the drag on it brings it forward.
await tool('canvas_create_page', { title: 'Other', markdown: 'other' }); await wait(500);
const rest = await page.evaluate(async () => {
  const tabs = [...document.querySelectorAll('.ui-tab')].filter((t) => t.offsetParent); const tab = tabs.find((t) => /Trip/.test(t.textContent));
  const other = [...tabs].find((t) => /Other/.test(t.textContent)); other?.click(); await new Promise((r) => setTimeout(r, 500));
  const was = tab.getAttribute('aria-selected'); const dt = new DataTransfer(); dt.setData('text/uri-list', 'file:///x.png');
  for (let i = 0; i < 9; i++) { const t = [...document.querySelectorAll('.ui-tab')].find((t) => t.offsetParent && /Trip/.test(t.textContent)); t.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: t.getBoundingClientRect().x + 5 })); await new Promise((r) => setTimeout(r, 120)); }
  return { had: !!other, was, now: [...document.querySelectorAll('.ui-tab')].find((t) => t.offsetParent && /Trip/.test(t.textContent)).getAttribute('aria-selected') };
});
check('resting a drag on a page\'s tab opens it', rest.had && rest.was !== 'true' && rest.now === 'true', rest);
await wait(400); await drop('one two', 0.9, [small], { hold: true }); await shot('line');
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : 'all ok'); process.exit(problems.length ? 1 : 0);
