// canvas-ai-edit-keeps-blocks-probe.mjs — an AI edit of an open page changes what it names and nothing else.
//
// The page is open in the editor with a line just typed and not yet saved. The tools are called as a
// model calls them: one block sent back, part of a page sent as the whole, a list sent as one row.
// Read back from the editor on screen and from the store.
//
//   npm run probes -- canvas-ai-edit-keeps-blocks
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const { app, page, wait, shot } = await boot(root, {});
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const r = await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return { content: String(r?.content ?? ''), isError: !!r?.isError };
}, { name, args });
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(300); } return got; };
const screen = () => page.evaluate(() => [...document.querySelectorAll('.ProseMirror > *')].map((n) => n.innerText.trim().replace(/\n+/g, '\n')).filter(Boolean));
const read = async () => (await tool('canvas_read_page', { pageId: 'Trip plan' })).content;
const idOf = (body, text) => body.split('<!-- block:').find((p) => p.includes(text))?.split(' -->')[0];

const made = await tool('canvas_create_page', { title: 'Trip plan', markdown: '# Where\n\nFly on Friday\n\n- Passport\n- Tickets\n- Charger\n- Coat\n\nHotel is booked\n\nBack on Monday' });
check('a page is made', !made.isError, made);
const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(made.content)?.[0];
await page.evaluate((id) => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('canvas.openPage', id).catch(() => {}), id);
if (!(await until(async () => (await screen()).length >= 5, 4000))) { await page.locator('.sidebar-tools', { hasText: 'Canvas' }).getByText('Canvas', { exact: true }).click(); await wait(800); await page.locator('.canvas-node, .canvas-recent-node').filter({ hasText: 'Trip plan' }).first().click(); }
check('it is open in the editor with its five blocks', (await until(async () => (await screen()).length === 5)) === true, await screen());

// The person types at the end of the last line, and the AI edits before that is saved.
let body = await read();
await page.locator('.ProseMirror > *', { hasText: 'Back on Monday' }).click(); await page.keyboard.press('End'); await page.keyboard.type(', late');
// Six in the store: the five, and the empty line the editor keeps at the end.
const one = await tool('canvas_edit_page', { pageId: id, markdown: `<!-- block:${idOf(body, 'Hotel is booked')} -->\nHotel is paid` });
check('one block sent back: the answer counts 1 changed, 0 removed', /1 changed, 0 added, 0 removed, 5 left/.test(one.content), one);
await until(async () => (await screen()).some((t) => t === 'Hotel is paid'));
check('on screen the other four are there, with what was just typed', JSON.stringify(await screen()) === JSON.stringify(['Where', 'Fly on Friday', 'Passport\nTickets\nCharger\nCoat', 'Hotel is paid', 'Back on Monday, late']), await screen());

body = await read();
const before = await screen();
const part = await tool('canvas_edit_page', { pageId: id, mode: 'replace', markdown: '# Where\n\nHotel is cancelled' });
check('part of the page sent as the whole is refused and names what would go', part.isError && /would delete 4 of the page's 6 blocks/.test(part.content), part);
const list = idOf(body, 'Passport');
const row = await tool('canvas_edit_page', { pageId: id, markdown: `<!-- block:${list} -->\n- Passport (renewed)` });
const rowBlock = await tool('canvas_edit_block', { pageId: id, blockId: list, newContent: '- Passport (renewed)' });
check('a list sent as its one changed row is refused by both tools', row.isError && rowBlock.isError && /3 lines fewer/.test(row.content), [row, rowBlock]);
await wait(1200);
check('nothing on screen moved for the refused edits', JSON.stringify(await screen()) === JSON.stringify(before), await screen());

const gone = await tool('canvas_edit_page', { pageId: id, removeBlockIds: [idOf(body, 'Fly on Friday')] });
check('a block that is named goes, and the answer says which', !gone.isError && /REMOVED:\n- .*Fly on Friday/.test(gone.content), gone);
check('it leaves the screen', (await until(async () => !(await screen()).includes('Fly on Friday'))) === true, await screen());
const kept = await page.evaluate(async (id) => (await window.parallxElectron.database.all('SELECT content FROM page_revisions WHERE page_id = ? ORDER BY rowid', [id])), id).catch((e) => String(e));
const text = JSON.stringify(kept);
check('version history holds the page as it was before the AI', text.includes('Fly on Friday') && text.includes('Hotel is booked'), text.slice(0, 200));
await shot('after');
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : 'all ok'); process.exit(problems.length ? 1 : 0);
