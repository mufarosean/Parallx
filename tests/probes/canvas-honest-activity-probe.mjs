// canvas-honest-activity-probe.mjs — Activity says who did what to a page, an emptied page stays
// empty, and the page's length is in its ribbon and in what the AI reads.
//
//   npm run probes -- canvas-honest-activity
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const { app, page, wait, run, shot } = await boot(root, {});
const tool = (name, args) => page.evaluate(async ({ name, args }) => {
  const r = await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  return { content: String(r?.content ?? ''), isError: !!r?.isError };
}, { name, args });
const log = async () => JSON.parse((await tool('activity_log', { limit: 200 })).content).events.filter((e) => /edited|read/.test(e.verb)).map((e) => `${e.actor} ${e.verb} ${e.object}: ${e.detail ?? ''}`);
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(250); } return got; };
const make = async (title, markdown) => /[0-9a-f]{8}-[0-9a-f-]{27}/.exec((await tool('canvas_create_page', { title, markdown })).content)?.[0];
const editor = () => page.locator('.canvas-tiptap-editor:visible');
const open = async (id, text) => { await run('canvas.openPage', id); await until(async () => (await editor().first().innerText()).includes(text)); await wait(700); };

const long = await make('Long', Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} has six words.`).join('\n\n'));
const lists = await make('Lists', '# A\n\n- one\n- two\n  - nested\n\n- [ ] todo\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nlet a = 1;\n```');
await wait(1500);
check('two pages made by the AI: none is recorded as the user\'s edit', !(await log()).some((l) => l.startsWith('user edited')), await log());

await open(long, 'Paragraph 1 ');
const box = await editor().first().boundingBox();
await page.mouse.move(box.x + 200, 500);
for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 700); await wait(80); }
await open(lists, 'nested');
check('scrolled to the end and left: recorded as read', (await until(async () => (await log()).find((l) => /^user read page "Long": to the end, \d+ s$/.test(l)))) !== undefined, await log());
check('and not as an edit', !(await log()).some((l) => l.startsWith('user edited')), await log());

await tool('canvas_edit_page', { pageId: lists, markdown: 'Added by the AI', mode: 'append' }); await wait(1500);
check('an AI edit of the open page is recorded as the AI\'s, with how much', (await log()).includes('ai edited page "Lists": 4 words added') && !(await log()).some((l) => l.startsWith('user edited')), await log());

await editor().locator('p', { hasText: 'Added by the AI' }).click(); await page.keyboard.press('End'); await page.keyboard.type(' and then me');
check('typing is recorded as the user\'s, with how much', (await until(async () => (await log()).find((l) => /^user edited page "Lists": [345] words added/.test(l)))) !== undefined, await log());

const words = () => page.locator('.canvas-word-count:visible').innerText();
check('the ribbon counts the page\'s words', (await until(async () => /^12 words$/.test(await words()))) === true, await words());
const read = (await tool('canvas_read_page', { pageId: lists })).content;
check('the AI reads the same count', /\*\*Length:\*\* 12 words, \d+ characters \(\d+ without spaces\)/.test(read), read.slice(0, 400));
await editor().locator('p', { hasText: 'Added by the AI' }).dblclick({ position: { x: 5, y: 8 } });
check('a selection is counted alone', (await until(async () => /^1 of 12 words$/.test(await words()))) === true, await words());
await page.keyboard.press('ArrowRight'); await wait(400);
await page.locator('.canvas-word-count:visible').click(); await wait(300);
const card = await page.locator('.canvas-word-card').innerText().catch(() => '');
check('a press shows the rest, and Escape puts the keys back', /Characters/.test(card) && /Reading time/.test(card), card);
await shot('card');
await page.keyboard.press('Escape'); await wait(200);
check('the card is gone and the count has the keys', await page.evaluate(() => !document.querySelector('.canvas-word-card') && document.activeElement?.classList.contains('canvas-word-count')));

await editor().locator('p', { hasText: 'Added by the AI' }).click(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await wait(1500);
const empty = async () => (await tool('canvas_read_page', { pageId: lists })).content;
check('a page the user emptied is saved empty', !/nested|Added/.test(await empty()), (await empty()).slice(0, 300));
await run('workbench.action.closeActiveEditor'); await wait(600); await run('canvas.openPage', lists); await wait(1500);
check('and is still empty when opened again', !/nested|Added/.test(await editor().first().innerText()), await editor().first().innerText());
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : 'all ok'); process.exit(problems.length ? 1 : 0);
