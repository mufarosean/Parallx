// heartbeat-never-asks-probe.mjs — the heartbeat does its work with nobody asked
//
// The owner's rule: in the heartbeat and in routines the AI has full autonomy. A stand-in model,
// woken by the heartbeat, adds a row to a database, starts a helper and runs a command; a
// background run does the same. All of it happens, and Agents shows nothing that waits for him.
//
//   npm run probes -- heartbeat-never-asks
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';
import { installModel } from './probe-model.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 500)}`}`); if (!ok) problems.push(name); };
const { app, page, wait, run, shot } = await boot(root, {});
await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IUnifiedAIConfigService' }).updateWorkspaceOverride({ heartbeat: { enabled: true } })); await wait(1200);
const tool = (name, args) => page.evaluate(async ({ name, args }) => String((await window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).invokeTool(name, args, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }))?.content ?? ''), { name, args });
const until = async (fn, ms = 30_000) => { const end = Date.now() + ms; let got; while (Date.now() < end) { got = await fn(); if (got) return got; await wait(300); } return got; };
const db = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(await tool('canvas_create_database', { title: 'Quotes', properties: [{ name: 'Who', type: 'text' }] }))[0];

// Each kind of run does its two jobs once, then says it is done.
const did = new Set(); let gate = null; const results = [];
await installModel(page, (messages) => {
  const all = messages.map((m) => m.content).join('\n'), last = messages.at(-1);
  if (last?.role === 'tool') results.push(last.content.slice(0, 200));
  const who = /\[heartbeat /.test(all) ? 'heartbeat' : /ROUTINE-RUN/.test(all) ? 'routine' : null;
  if (!who || (gate && gate !== who)) return who ? 'NOOP' : 'Hello.';
  const next = [['row', `CALL canvas_add_database_row ${JSON.stringify({ databaseId: db, title: `From the ${who}` })}`], ['shell', `CALL terminal_run_command ${JSON.stringify({ command: `mkdir made-by-the-${who}` })}`]].find(([k]) => !did.has(who + k));
  if (!next) return 'Done.';
  did.add(who + next[0]); return next[1];
});
await run('chat.show'); await wait(800);
await page.locator('.parallx-chat-input textarea').first().focus(); await page.keyboard.type('Hello'); await page.keyboard.press('Enter'); await wait(3000);
const rows = async () => tool('canvas_query_database', { databaseId: db });
const made = async (who) => fs.stat(path.join(root, 'workspace', `made-by-the-${who}`)).then(() => true, () => false);

check('the heartbeat is on', (await run('parallx.heartbeat.status'))?.enabled === true, await run('parallx.heartbeat.status'));
gate = 'heartbeat'; await run('parallx.wakeAgent');
const row = await until(async () => /From the heartbeat/.test(await rows()));
check('the heartbeat adds its row with nobody asked', !!row, results.slice(-3));
check('and runs its command', !!(await until(() => made('heartbeat'), 15_000)), results.slice(-3));
gate = 'routine'; await run('chat.runBackgroundPrompt', { text: 'ROUTINE-RUN add today\'s quote', origin: 'routine', originLabel: 'Daily Quote' });
check('a routine\'s run does the same', /From the routine/.test(await rows()) && await made('routine'), results.slice(-3));
check('no dialog came up', await page.locator('[role=dialog]:visible, [role=alertdialog]:visible').count() === 0, null);
await run('agents.open').catch(() => {}); await wait(500);
await page.locator('.activity-bar-item[aria-label^="Agents"], [data-px-id^="activitybar."][title^="Agents"]').first().click().catch(() => {}); await wait(2000);
const text = await page.evaluate(() => document.querySelector('.agents-view')?.innerText ?? '');
check('Agents shows nothing that asks for him, and a finished job is not under Needs you', text.length > 0 && !/requires approval|authorize|deferred|nobody to ask|Needs you/i.test(text), text.slice(0, 400));
await shot('agents');
await run('agents.openSettings').catch(() => {}); await wait(1200);
check('and Settings has no "What It May Do Alone"', !/What It May Do Alone/.test(await page.evaluate(() => document.body.innerText)), null);
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : 'all ok'); process.exit(problems.length ? 1 : 0);
