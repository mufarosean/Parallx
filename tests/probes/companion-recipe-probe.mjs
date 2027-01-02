// companion-recipe-probe.mjs — a routine on its page in Agents: when it runs,
// what it does, and how the app sees it is done (his word of 2027-01-02, of
// the step editor: "how do we make it more useful, robust?").
//
// Real app, hidden, with a made-up model on Ollama's port: it writes the steps
// asked for in words, makes a page when told to, and answers a condition.
//   npm run probes -- companion-recipe
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

const MODEL = 'probe:latest';
const asked = []; // what the model was sent: the last words to it, and whether tools came along
let plan = () => ({ content: 'ok' });
const json = (res, o) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(o)); };
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST' }); res.end(); return; }
  let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => {
    const url = req.url || '';
    if (url.startsWith('/api/version')) return json(res, { version: '0.12.0' });
    if (url.startsWith('/api/tags')) return json(res, { models: [{ name: MODEL, model: MODEL, size: 2e10, modified_at: new Date().toISOString(), details: { family: 'llama', parameter_size: '8B', quantization_level: 'Q4' } }] });
    if (url.startsWith('/api/show')) return json(res, { model_info: { 'general.architecture': 'llama', 'llama.context_length': 32768 }, capabilities: ['completion', 'tools'], details: { family: 'llama', parameter_size: '8B', quantization_level: 'Q4' } });
    if (url.startsWith('/api/ps')) return json(res, { models: [] });
    if (!url.startsWith('/api/chat')) { res.writeHead(404, { 'Access-Control-Allow-Origin': '*' }); res.end(); return; }
    const p = JSON.parse(body || '{}'); const msgs = p.messages ?? [];
    const user = [...msgs].reverse().find((m) => m.role === 'user')?.content ?? '';
    const entry = { user, format: !!p.format, tools: (p.tools ?? []).length, after: msgs[msgs.length - 1]?.role, system: msgs[0]?.content ?? '' };
    asked.push(entry);
    const reply = plan(entry) ?? { content: 'ok' };
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Access-Control-Allow-Origin': '*' });
      res.write(JSON.stringify({ model: MODEL, message: { role: 'assistant', content: reply.content ?? '', ...(reply.call ? { tool_calls: [{ function: { name: reply.call[0], arguments: reply.call[1] } }] } : {}) }, done: false }) + '\n');
      res.end(JSON.stringify({ model: MODEL, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' }) + '\n');
    }, reply.slow ?? 30);
  });
});
await new Promise((ok, no) => { server.once('error', no); server.listen(11434, '127.0.0.1', ok); });

await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-recipe-'));
const at = Date.now() - 40 * 86_400_000;
const base = { class: 'quiet', enabled: false, source: 'user', createdAt: at, updatedAt: at };
const t = (id, time) => ({ id, label: id, kind: 'trigger.schedule', spec: { kind: 'daily', time }, x: 0, y: 0 });
const ask = (id, prompt, more = {}) => ({ id, label: id, kind: 'action.agentTurn', prompt, x: 0, y: 0, ...more });
const docs = [
  // An old diagram: three boxes, the check on the box as it used to be.
  { ...base, id: 'wf-1', name: 'Morning Report', nodes: [t('a', '05:00'), { id: 'c', label: 'Facts', kind: 'context.facts', x: 0, y: 0 }, ask('g', 'Write the page Morning Report.', { expect: { kind: 'canvas.pageWritten', title: 'Morning Report' } })], edges: [{ from: 'a', to: 'c' }, { from: 'c', to: 'g' }] },
  // Two starts that lead to different boxes.
  { ...base, id: 'wf-2', name: 'Two In One', nodes: [t('a', '05:00'), t('b', '21:00'), ask('x', 'Morning work'), ask('y', 'Evening work')], edges: [{ from: 'a', to: 'x' }, { from: 'b', to: 'y' }] },
];
await fs.mkdir(path.join(root, 'workspace/.parallx'), { recursive: true });
await fs.writeFile(path.join(root, 'workspace/.parallx/workflows.json'), JSON.stringify({ version: 1, docs, runs: [], ledger: {}, schedules: {} }));
const { app, page, run, shot, wait } = await boot(root);
const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
let problems = 0;
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 800)}`}`); if (!ok) problems++; };
const lines = () => page.evaluate(() => Array.from(document.querySelectorAll('.agents-recipe__line')).map((l) => ({ kind: l.querySelector('.agents-recipe__kind').textContent, text: l.querySelector('.agents-recipe__what').textContent, result: l.querySelector('.agents-recipe__result')?.textContent ?? '', made: l.querySelector('.agents-recipe__made')?.textContent ?? '', mark: [...(l.querySelector('.agents-recipe__mark')?.classList ?? [])].map((c) => c.split('--')[1]).filter(Boolean)[0] ?? '', open: l.classList.contains('agents-recipe__line--open') })));
const said = () => page.evaluate(() => document.querySelector('.agents-recipe__said:not([hidden])')?.textContent ?? '');
const menu = () => page.evaluate(() => Array.from(document.querySelectorAll('.context-menu-item-label')).filter((e) => e.getClientRects().length).map((e) => e.textContent));
const pick = async (label) => { const ok = await page.evaluate((l) => { const e = Array.from(document.querySelectorAll('.context-menu-item')).find((x) => x.querySelector('.context-menu-item-label')?.textContent === l); e?.click(); return !!e; }, label); await wait(400); return ok; };
const press = async (px) => { const b = await page.evaluate((px) => { const e = Array.from(document.querySelectorAll(`[data-px-id="${px}"]`)).find((x) => x.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + Math.min(r.width / 2, 60), y: r.y + Math.min(r.height / 2, 14) }; }, px); if (b) { await page.mouse.click(b.x, b.y); await wait(400); } return !!b; };
const until = async (fn, ms = 25_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await wait(200); } };
const settled = () => until(async () => await page.evaluate(() => !!document.querySelector('[data-px-id="agents.recipe.try"]')));
const docsNow = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__parallx_workbench__._services.get({ id: 'IWorkflowService' }).workflows)));
const pagesOf = (title) => page.evaluate(async (title) => (await window.__parallx_workbench__._services.get({ id: 'IDatabaseService' }).all('SELECT id FROM pages WHERE title = ? AND is_archived = 0', [title])).length, title);

try {
  await page.evaluate(async (model) => { const lm = window.__parallx_workbench__._services.get({ id: 'ILanguageModelsService' }); for (let i = 0; i < 50 && !(await lm.getModels().catch(() => [])).length; i++) await new Promise((r) => setTimeout(r, 200)); lm.setActiveModel(model); await lm.getModelInfo(model).catch(() => undefined); }, MODEL);
  await run('chat.show'); await wait(800);
  await run('agents.showRoutines'); await wait(900);

  // ── What was a diagram ──
  let all = await docsNow();
  check('two starts that lead to different steps are two routines', all.length === 3 && all.filter((d) => d.name.startsWith('Two In One')).every((d) => d.nodes.length === 2 && d.edges.length === 1), all.map((d) => [d.name, d.nodes.length]));
  await run('agents.openRoutine', 'wf-1'); await wait(700);
  let l = await lines();
  check('an old diagram opens as a list: when, each step in order, and how it is done', JSON.stringify(l.map((x) => x.kind)) === JSON.stringify(['Time', 'Read', 'Ask AI', 'Page']) && l[0].text === 'Every day, 5:00 AM' && l[2].text === 'Write the page Morning Report.' && l[3].text === 'Morning Report was written', l);
  await shot('routine');

  // ── A try that works: a page is made, and the next step is handed what the one before gave ──
  await press('agents.recipe.addStep');
  check('Add Step offers the five kinds', JSON.stringify(await menu()) === JSON.stringify(['Ask AI', 'Tool', 'Read', 'Only If', 'Tell Me']), await menu());
  await shot('add');
  await pick('Ask AI'); await page.keyboard.type('Say in one line what the report says.');
  await press('agents.recipe.addStep'); await pick('Tell Me'); await page.keyboard.type('The report is ready');
  check('what he types is the line’s, once', (await lines()).slice(3, 5).map((x) => x.text).join('|') === 'Say in one line what the report says.|', await lines());
  plan = ({ user, after }) => (/Say in one line/.test(user) ? { content: 'It says the insurance form is due.' }
    : /Write the page Morning Report/.test(user) && after === 'user' ? { call: ['canvas_create_page', { title: 'Morning Report', markdown: 'The insurance form is due.' }], slow: 900 } : { content: 'I wrote the page: the insurance form is due.' });
  asked.length = 0;
  await press('agents.recipe.try'); await wait(1100);
  const during = await lines();
  check('while it tries, the step under way is marked and only Stop is offered', during.some((x) => x.mark === 'running') && await page.evaluate(() => !document.querySelector('[data-px-id="agents.recipe.save"]') && !!document.querySelector('[data-px-id="agents.recipe.stop"]')), during);
  await shot('trying');
  await settled(); await wait(500);
  l = await lines();
  const second = asked.find((a) => /Say in one line/.test(a.user));
  check('after, each step shows what came out, what was read in a few words', l[1].mark === 'ok' && /^(\d+ |Nothing|[A-Z]\w+: )/.test(l[1].result) && l[1].result.length < 120 && /I wrote the page/.test(l[2].result) && /insurance form is due/.test(l[3].result), l);
  check('the second AI step was handed what the first one gave', !!second && /WHAT AN EARLIER STEP GAVE/.test(second.user) && /I wrote the page: the insurance form is due/.test(second.user), second?.user.slice(0, 500));
  check('the message is not sent in a try, and the app saw for itself that the page was written', /Not sent: this was a try/.test(l[4].result) && l[5].mark === 'ok' && await pagesOf('Morning Report') === 1, { l, pages: await pagesOf('Morning Report') });
  check('the page it made can be opened from its line', /Morning Report/.test(l[2].made), l[2]);
  await shot('tried');
  // Tried again, it makes another: Undo is for both.
  await press('agents.recipe.try'); await wait(500); await settled(); await wait(500);
  check('tried again there are two pages', await pagesOf('Morning Report') === 2, await pagesOf('Morning Report'));
  await press('agents.recipe.undo'); await wait(2500);
  check('Undo takes the pages back, and says so', await pagesOf('Morning Report') === 0 && /taken back/.test(await said()), { pages: await pagesOf('Morning Report'), said: await said() });

  // ── A try that does not get it done ──
  plan = () => ({ content: 'The report is written!' });
  await press('agents.recipe.try'); await wait(500); await settled(); await wait(400);
  l = await lines();
  check('the AI said it was done and it was not: the app says what it looked for, and the message is held back', l[5].mark === 'bad' && /Morning Report.*not been written/.test(l[5].result) && l[4].result === 'Not sent: it is not done.', l);
  await shot('failed');
  check('with nothing to take back there is Cancel, not Undo', await page.evaluate(() => !!document.querySelector('[data-px-id="agents.recipe.cancel"]') && !document.querySelector('[data-px-id="agents.recipe.undo"]')), null);

  // ── Saving, and leaving ──
  await page.evaluate(() => Array.from(document.querySelectorAll('[data-px-id="agents.tab"] button')).find((b) => b.textContent === 'Learned').click()); await wait(600);
  check('another tab asks before what is not saved is lost', await page.evaluate(() => /Leave without saving/.test(document.querySelector('[role="alertdialog"],[role="dialog"]')?.innerText ?? '')), null);
  await page.keyboard.press('Escape'); await wait(500);
  check('and Escape stays on the routine', (await lines()).length === 6, await lines());
  await press('agents.recipe.save'); await wait(700);
  const doc = (await docsNow()).find((d) => d.id === 'wf-1');
  check('Save keeps the steps one after another, and how it is done on the routine itself', doc.nodes.length === 5 && doc.edges.length === 4 && doc.doneWhen?.kind === 'canvas.pageWritten' && doc.nodes.every((n) => !n.expect) && doc.nodes[0].spec.kind === 'daily', doc);

  // ── In words ──
  await press('agents.routines.new');
  check('New starts with Describe It', (await menu())[0] === 'Describe It…' && (await menu())[1] === 'Blank Routine…', await menu());
  await pick('Describe It…'); await wait(500);
  await page.keyboard.type('Every Friday at four, gather the papers I saved into one page, only if there are any, and tell me.');
  await shot('describe');
  const good = { name: 'Friday Papers', starts: [{ kind: 'time', days: [5], time: '16:00' }], steps: [{ kind: 'onlyIf', condition: 'there is at least one new paper' }, { kind: 'ask', task: 'Write one page with a line on each paper.' }, { kind: 'tell', message: 'The papers are in one page' }], done: { check: 'Page', name: '' } };
  let tries = 0;
  plan = ({ format }) => (format ? { content: JSON.stringify(tries++ ? good : { ...good, steps: [{ kind: 'tool', tool: 'no_such_tool' }] }) } : { content: 'I looked: there are no new papers.\nNO' });
  asked.length = 0;
  await press('agents.recipe.write'); await until(async () => (await lines()).length > 0);
  l = await lines();
  check('his model writes the steps; a tool that is not there is sent back to it once', tries === 2 && /no tool called "no_such_tool"/.test(asked[1]?.user ?? '') && /canvas_create_page\(title/.test(asked[0]?.system ?? ''), { tries, second: asked[1]?.user, system: asked[0]?.system.slice(0, 300) });
  check('and they are here to check, not yet saved', JSON.stringify(l.map((x) => [x.kind, x.text])) === JSON.stringify([['Time', 'Fridays, 4:00 PM'], ['Only If', 'there is at least one new paper'], ['Ask AI', 'Write one page with a line on each paper.'], ['Tell Me', 'The papers are in one page'], ['Page', 'A new page was written']]) && (await docsNow()).length === 3, l);
  await shot('draft');
  await press('agents.recipe.try'); await wait(500); await settled(); await wait(300);
  l = await lines();
  check('a condition that is not so stops it there: the steps after do not run, and nothing is called wrong', /no new papers\.$/.test(l[1].result) && l[2].mark === '' && l[3].mark === '' && !l.some((x) => x.mark === 'bad'), l);

  // ── By keys: a step opened, moved, deleted ──
  const focus = (px) => page.evaluate((px) => document.querySelector(`[data-px-id="${px}"]`)?.focus(), px);
  await focus('agents.recipe.line.s2'); await page.keyboard.press('Enter'); await wait(400);
  check('Enter opens a line, and the writing is ready', await page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
  await focus('agents.recipe.more.s2'); await page.keyboard.press('Enter'); await wait(400);
  check('its menu moves and deletes it', JSON.stringify(await menu()) === JSON.stringify(['Move Up', 'Move Down', 'Delete']), await menu());
  await pick('Move Up');
  check('moved up', (await lines())[1].kind === 'Ask AI', await lines());
  await press('agents.recipe.more.s2'); await pick('Delete');
  check('deleted', !(await lines()).some((x) => x.kind === 'Ask AI'), await lines());
  await press('agents.recipe.addStep'); await pick('Tool'); await wait(300);
  check('a tool step has a list of the tools that are on', await page.evaluate(() => !!document.querySelector('[data-px-id="agents.recipe.tool"]')), null);
  await press('agents.recipe.save');
  check('Save with a tool not picked says so and stays', /Pick a tool/.test(await said()) && (await docsNow()).length === 3, await said());
  await shot('tool');
  await press('agents.recipe.cancel'); await wait(500);
  check('Cancel goes back to the list, and nothing was added', await page.evaluate(() => !document.querySelector('.agents-recipe') && !!document.querySelector('.agents-rl')) && (await docsNow()).length === 3, null);

  // ── A real run, held to the same: done is what the app sees ──
  plan = ({ after }) => (after === 'user' ? { call: ['canvas_create_page', { title: 'Morning Report', markdown: 'x' }] } : { content: 'Written.' });
  const ran = await page.evaluate(async () => { const r = await window.__parallx_workbench__._services.get({ id: 'IWorkflowService' }).runNow('wf-1'); return { status: r.status, nodes: r.nodes.map((n) => [n.kind, n.status, n.summary]) }; });
  check('run for real, the page is seen to be written and the message is sent', ran.status === 'ok' && ran.nodes.at(-1)[1] === 'ok' && ran.nodes.at(-1)[2] === 'delivered', ran);
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems++; }
check('no page errors', errors.length === 0, errors);
await app.close().catch(() => {});
server.close();
console.log(`\n[probe] ${problems} problems`);
process.exit(problems ? 1 : 0);
