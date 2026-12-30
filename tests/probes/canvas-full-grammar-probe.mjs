// canvas-full-grammar-probe.mjs — the fuller grammar checker, from its line in Settings to a mark on a page
//
// Fetches LanguageTool itself (252 MB) unless ZIP names the file already here; needs Java where
// Parallx does not bring its own (not Windows).
//   npm run probes -- canvas-full-grammar
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
process.env.PARALLX_GRAMMAR_DIR = path.join(root, 'grammar');
const { app, page, wait, run, shot } = await boot(root, {});
if (process.env.ZIP) await app.evaluate(({ net }, zip) => { const was = net.fetch.bind(net); net.fetch = async (url, o) => (String(url).includes('languagetool.org') ? was(`file://${zip}`, { bypassCustomProtocolHandlers: true }) : was(url, o)); }, process.env.ZIP);
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(200); } return got; };
const marks = () => page.evaluate(() => [...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent) ? [...[...document.querySelectorAll('.canvas-tiptap-editor')].find((e) => e.offsetParent).querySelectorAll('.canvas-grammar-mark')].map((m) => m.textContent) : []);
const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(await page.evaluate(async () => String((await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool('canvas_create_page', { title: 'Notes', markdown: 'I seen the report yesterday.\n\nThe chain ladder is a good method for short tails.\n\nWe might of missed one.\n\nI think your right about the tail.' }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) })).content)))[0];
await run('canvas.openPage', id);
const before = await until(async () => { const m = await marks(); return m.length >= 2 ? m : null; }, 12_000);
check('before: the small checker and our own rules', JSON.stringify(before) === '["might of","your"]', before);

await run('workbench.action.openSettings', 'dictionary').catch(() => {}); await wait(700);
await page.locator('.settings-panel, [role=dialog]').getByText('Dictionary', { exact: true }).first().click(); await wait(600);
const line = page.locator('.dictionary__row--set-up');
check('Settings offers the fuller one, with its size', /twice as many/.test(await line.innerText()) && /Set Up, 252 MB/.test(await line.innerText()), await line.innerText().catch(() => null));
await shot('offer');
await line.getByRole('button').click(); await wait(400);
const during = await page.locator('.dictionary').innerText(); await shot('fetching');
const gone = await until(async () => (await line.count()) === 0, 90_000);
check('it is fetched, unpacked and the line goes away', !!gone && /Fetching/.test(during), await page.locator('.dictionary').innerText());
await page.keyboard.press('Escape'); await wait(400);
const after = await until(async () => { const m = await marks(); return m.length >= 3 ? m : null; }, 25_000);
check('the open page is checked again, without a restart', JSON.stringify(after) === '["seen","might of","your"]' || JSON.stringify(after) === '["I seen","might of","your"]', after ?? await marks());
await page.locator('.canvas-grammar-mark').first().click(); await wait(400); await shot('card');
const card = await page.locator('.canvas-grammar-card').innerText().catch(() => ''); check('its card says what it could be', /saw/.test(card) && !/Possible grammatical/.test(card), card);
await page.locator('.canvas-grammar-card').getByText('saw', { exact: true }).click(); await wait(500);
check('and changes it', /I saw the report yesterday/.test(await page.locator('.canvas-tiptap-editor:visible').innerText()), await page.locator('.canvas-tiptap-editor:visible').innerText());
const { execSync } = await import('node:child_process'); const running = () => { try { return execSync('pgrep -a java').toString().split('\n').filter((l) => l.includes(process.env.PARALLX_GRAMMAR_DIR)).length; } catch { return 0; } };
const was = running(); await app.close(); await wait(1500);
check('its program stops with the app', was > 0 && running() === 0, [was, running()]);
console.log(problems.length ? `${problems.length} FAILED` : 'all ok'); process.exit(problems.length ? 1 : 0);
