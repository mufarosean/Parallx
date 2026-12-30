// canvas-plain-blocks-probe.mjs — picture, code, callout, link, contents, file and video blocks, with a mouse and with keys
//
//   npm run probes -- canvas-plain-blocks
import fs from 'node:fs/promises';
import path from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { boot, repo } from './mockup-app.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
function png(w, h) {
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(b.length + 8); out.writeUInt32BE(data.length, 0); b.copy(out, 4); out.writeUInt32BE(crc32(b), b.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const rows = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3, sea = y > h * 0.62, t = y / h; rows[i] = sea ? 38 : 235 - 90 * t; rows[i + 1] = sea ? 92 + 40 * t : 178 - 30 * t; rows[i + 2] = sea ? 120 + 20 * t : 140 + 60 * t; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const { app, page, wait, run, shot } = await boot(root, {});
const ws = path.join(root, 'workspace'), media = path.join(ws, '.parallx/media'); await fs.mkdir(media, { recursive: true });
await fs.writeFile(path.join(media, 'sea.png'), png(900, 480)); await fs.writeFile(path.join(media, 'two.png'), png(300, 200));
await fs.writeFile(path.join(ws, 'Reserving notes.txt'), 'What Mack assumes.\n'); await fs.writeFile(path.join(ws, 'run.exe'), 'no');
const src = (n) => `parallx-media://workspace/.parallx/media/${n}`;
const tool = (name, args) => page.evaluate(async ({ name, args }) => String((await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }))?.content ?? ''), { name, args });
const read = async () => (await tool('canvas_read_page', { pageId: id }));
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(200); } return got; };
const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(await tool('canvas_create_page', { title: 'Lisbon', markdown: `## The plan\n\nThree days by the sea.\n\n![](${src('sea.png')})\n\n### Getting there\n\n> [!warning]\n> The last train leaves at 23:40.\n\n> [!tip]\n> Buy the card at the airport.\n\n\`\`\`python\ndef cost(days):\nreturn days * 140\n\`\`\`\n\n![](${src('two.png')})\n\nThe end.` }))[0];
await wait(1500);
const ed = page.locator('.canvas-tiptap-editor:visible').first();
const pic = ed.locator('.canvas-picture').first(), img = pic.locator('img');
await img.scrollIntoViewIfNeeded(); await wait(400);

const small = await ed.locator('.canvas-picture').nth(1).locator('img').evaluate((e) => e.getBoundingClientRect().width);
check('a small picture keeps its own size', small === 300, small);
check('at rest a picture is only the picture', await pic.locator('.canvas-picture__caption').isHidden(), null);
const box = await img.boundingBox();
await img.hover(); const edge = await pic.locator('.px-size-edge').boundingBox();
await page.mouse.move(edge.x + 4, edge.y + edge.height / 2); await page.mouse.down(); await page.mouse.move(edge.x - box.width * 0.3, edge.y + 40, { steps: 6 }); await page.mouse.up(); await wait(400);
const after = await img.boundingBox();
check('dragging its edge sizes it, and it keeps its shape', after.width < box.width * 0.8 && Math.abs(after.width / after.height - box.width / box.height) < 0.05, { box, after });
await wait(700); await img.click(); await page.keyboard.press('Shift+ArrowRight'); await wait(300);
check('Shift and an arrow size the selected one', (await img.boundingBox()).width > after.width + 5, await img.boundingBox());
await pic.locator('.canvas-picture__caption').click(); await page.keyboard.type('The coast at Cascais'); await page.keyboard.press('Enter'); await wait(400);
check('a caption is kept, and Enter gives the keys back to the page', !!(await until(async () => /Cascais/.test(await read()))) && await page.evaluate(() => document.activeElement?.classList.contains('canvas-tiptap-editor')), null);
await shot('blocks-dark');
await page.keyboard.press('Enter'); await wait(400);
const view = page.locator('.px-picture-view');
check('Enter shows it whole, with its caption', await view.isVisible() && /Cascais, 1 of 2/.test(await view.getAttribute('aria-label')), null);
await shot('view-dark');
await page.keyboard.press('ArrowRight'); check('an arrow goes to the next picture', /2 of 2/.test(await view.getAttribute('aria-label')), await view.getAttribute('aria-label'));
await page.keyboard.press('Escape'); await wait(200); check('Escape closes it and gives the keys back', await view.count() === 0 && await page.evaluate(() => document.activeElement?.classList.contains('canvas-tiptap-editor')), null);
await img.dblclick(); await wait(300); check('so does a double click', await view.isVisible(), null); await page.mouse.click(300, 300); await wait(200); check('and a press closes it', await view.count() === 0, null);

const code = ed.locator('pre.canvas-code-block'); await code.scrollIntoViewIfNeeded();
await page.mouse.move(5, 5); await wait(300); check('at rest code is only code', await code.locator('.canvas-code-block__bar').evaluate((e) => getComputedStyle(e).opacity) === '0', null);
const text = () => code.locator('code').evaluate((e) => e.textContent);
await code.locator('code').click({ position: { x: 30, y: 30 } }); await wait(500); await page.keyboard.press('Home'); await wait(400); await page.keyboard.press('Tab'); await wait(200);
check('Tab indents, and the keys stay in the code', /\n {2}return/.test(await text()), await text());
await page.keyboard.press('Shift+Tab'); await wait(200); check('Shift+Tab takes it back', /\nreturn/.test(await text()), await text()); await page.keyboard.press('Tab');
await code.hover(); await wait(300); check('its language is named', await code.locator('.canvas-code-block__language').innerText() === 'Python', null);
await app.evaluate(({ clipboard }) => clipboard.clear()); await code.getByRole('button', { name: 'Copy' }).click(); await wait(300);
check('Copy takes the code', /def cost/.test(await app.evaluate(({ clipboard }) => clipboard.readText())), await app.evaluate(({ clipboard }) => clipboard.readText()));
await code.hover(); await code.locator('.canvas-code-block__language').click(); await wait(300); await shot('language');
await page.locator('.context-menu:visible').getByText('JavaScript', { exact: true }).click(); await wait(400);
check('the language is changed', await code.locator('.canvas-code-block__language').innerText() === 'JavaScript' && !!(await until(async () => /```javascript/.test(await read()))), await read());

const callouts = await ed.locator('.canvas-callout').evaluateAll((l) => l.map((e) => [e.dataset.kind, getComputedStyle(e.querySelector('.canvas-callout-emoji')).color, e.querySelector('svg')?.outerHTML.length > 60]));
check('a warning and a tip do not look the same', callouts[0][0] === 'careful' && callouts[0][1] !== callouts[1][1] && callouts.every((c) => c[2]), callouts);

// Contents, a link and files, put in as the page's own blocks.
await page.evaluate(({ exe, txt }) => {
  const editor = [...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent).editor;
  editor.commands.insertContentAt(0, [{ type: 'tableOfContents' }, { type: 'bookmark', attrs: { url: 'https://www.visitlisboa.com/en/places/tram-28-route-guide', title: null } },
    { type: 'fileAttachment', attrs: { src: txt, filename: 'Reserving notes.txt', size: '19 bytes' } }, { type: 'fileAttachment', attrs: { src: exe, filename: 'run.exe', size: '2 bytes' } }]);
}, { exe: 'parallx-media://workspace/run.exe', txt: 'parallx-media://workspace/Reserving%20notes.txt' });
await wait(600); await ed.locator('.canvas-toc').scrollIntoViewIfNeeded(); await page.mouse.move(5, 5); await wait(300); await shot('top-dark');
check('a link says what its address says, and its site', await ed.locator('.canvas-bookmark').innerText().then((t) => /Tram 28 route guide\s+visitlisboa\.com/.test(t)), await ed.locator('.canvas-bookmark').innerText());
const edges = await page.evaluate(() => { const t = document.querySelector('.canvas-toc'); return [...t.querySelectorAll('.canvas-toc-item')].map((i) => Math.round(i.getBoundingClientRect().x - t.getBoundingClientRect().x)); });
check('the contents start at the edge', edges[0] === 0 && edges[1] > 0, edges);
const item = ed.locator('.canvas-toc-item', { hasText: 'Getting there' }); await item.focus(); await page.keyboard.press('Enter'); await wait(700);
check('the contents work with keys', await page.evaluate(() => document.getSelection()?.anchorNode?.parentElement?.closest('h3')?.textContent === 'Getting there'), await page.evaluate(() => document.getSelection()?.anchorNode?.parentElement?.outerHTML.slice(0, 80)));
await app.evaluate(({ shell }) => { globalThis.__opened = []; shell.openPath = async (p) => { globalThis.__opened.push(`open ${p}`); return ''; }; shell.showItemInFolder = (p) => { globalThis.__opened.push(`folder ${p}`); }; });
await ed.locator('.canvas-file-attachment', { hasText: 'run.exe' }).click(); await wait(400);
check('a selected file is not offered text styles', await page.locator('.canvas-bubble-menu:visible').count() === 0, null);
check('a program is shown in its folder, never started', await app.evaluate(() => globalThis.__opened.join()).then((o) => /^folder .*run\.exe$/.test(o)), await app.evaluate(() => globalThis.__opened));
await ed.locator('.canvas-file-attachment', { hasText: 'Reserving' }).focus(); await page.keyboard.press('Enter');
check('a file the app can show opens in a tab', !!(await until(async () => (await page.locator('.ui-tab', { hasText: 'Reserving notes' }).count()) > 0)), await page.locator('.ui-tab').allInnerTexts());
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : 'all ok'); process.exit(problems.length ? 1 : 0);
