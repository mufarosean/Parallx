// canvas-type-while-ai-writes-probe.mjs — typing, a second write and closing while the page still
// shows what the AI wrote: no block is torn, lost or doubled, and what was typed is saved.
//
//   npm run probes -- canvas-type-while
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const { app, page, wait, run } = await boot(root, {});
const tool = (name, args) => page.evaluate(async ({ name, args }) => String((await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }))?.content ?? ''), { name, args });
const ed = page.locator('.canvas-tiptap-editor:visible').first();
const lines = async () => (await ed.innerText()).split(/\n+/).map((l) => l.trim()).filter(Boolean);
const stored = async (id) => (await tool('canvas_read_page', { pageId: id })).split('\n').filter((l) => /^(Mine|Line|Start)/.test(l));
const part = (n, from = 1) => Array.from({ length: n }, (_, i) => `Line ${from + i} is written whole.`);
const make = async (title, first) => { const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(await tool('canvas_create_page', { title, markdown: first }))[0]; await run('canvas.openPage', id); await wait(1500); return id; };
const whole = (got, n) => { const l = got.filter((x) => x.startsWith('Line')); return l.length === n && l.every((x, i) => x === `Line ${i + 1} is written whole.`); };

let id = await make('Typing', 'Start here.');
await ed.locator('p', { hasText: 'Start here' }).click(); await page.keyboard.press('End');
void tool('canvas_edit_page', { pageId: id, markdown: part(40).join('\n\n'), mode: 'append' });
await page.waitForFunction(() => /Line 3 /.test([...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent)?.innerText ?? ''), null, { polling: 20, timeout: 10_000 });
await page.keyboard.type(' Mine too.'); await wait(1500);
let got = await lines();
check('typed while it was shown: every block whole, in order', whole(got, 40) && got[0] === 'Start here. Mine too.', got.slice(0, 8));
got = await stored(id); check('and all of it is saved, with what was typed', whole(got, 40) && got[0] === 'Start here. Mine too.', got.slice(0, 8));

id = await make('Twice', 'Start here.');
void tool('canvas_edit_page', { pageId: id, markdown: part(40).join('\n\n'), mode: 'append' });
await page.waitForFunction(() => /Line 3 /.test([...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent)?.innerText ?? ''), null, { polling: 20, timeout: 10_000 });
await tool('canvas_edit_page', { pageId: id, markdown: part(20, 41).join('\n\n'), mode: 'append' }); await wait(3500);
got = await lines(); check('written to twice: both writes are there, once each', whole(got, 60), [got.length, ...got.slice(-3)]);
got = await stored(id); check('and saved so', whole(got, 60), [got.length, ...got.slice(-3)]);

id = await make('Closed', 'Start here.');
void tool('canvas_edit_page', { pageId: id, markdown: part(40).join('\n\n'), mode: 'append' });
await page.waitForFunction(() => /Line 3 /.test([...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent)?.innerText ?? ''), null, { polling: 20, timeout: 10_000 });
await run('workbench.action.closeActiveEditor'); await wait(1500);
got = await stored(id); check('closed while it was shown: nothing is lost', whole(got, 40), [got.length, ...got.slice(-3)]);
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : 'all ok'); process.exit(problems.length ? 1 : 0);
