// companion-runs-probe.mjs — a run on Companion can be read: a line, its
// steps in the AI's own sentences, and where it had trouble open from the
// start with the reason (his words of 2027-01-02: "it is so hard to read to
// figure out what the AI had issues with").
//
// Real app, hidden. The runs are written through the companion's own service,
// as a background turn writes them, with the real tools' words for their calls.
//   npm run probes -- companion-runs
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-runs-'));
// Web Research, for the web's own words: an extension, put where installed ones are.
await fs.cp(path.join(repo, 'ext/web-research'), path.join(root, 'app/data/extensions/parallx.web-research'), { recursive: true });
const { app, page, run, shot, wait } = await boot(root);
const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
let problems = 0;
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 700)}`}`); if (!ok) problems++; };

/** Runs, each a list of [what, ...]: said, call (tool, args, answer, failed), end. */
const write = (runs) => page.evaluate(async (runs) => {
  const get = (id) => window.__parallx_workbench__._services.get({ id });
  const companion = get('ICompanionService'); const tools = get('ILanguageModelToolsService');
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const r of runs) {
    const run = companion.beginRun(r.session, { origin: r.origin, label: r.label });
    for (const [what, a, b, c, failed] of r.lines) {
      if (what === 'said') { companion.tap.onModelDelta(r.session, { content: a }); await pause(60); companion.tap.onModelCallEnd(r.session); }
      if (what === 'call') {
        const result = { content: c, ...(failed ? { isError: true } : {}) };
        const words = r.old ? undefined : tools.getTool(a)?.describeCall?.(b, result);
        await companion.tap.toolWillRun(r.session, a, b); await companion.tap.toolDidRun(r.session, a, result, undefined, words);
      }
      if (what === 'end') companion.tap.couldNotFinish(r.session, a);
    }
    if (!r.going) run.dispose(); else (window.__going ??= []).push(run);
  }
  await pause(400);
}, runs);
const ID = '0a1b2c3d-1111-2222-3333-444455556666';
const EMPTY = '[web-research] EMPTY_PAGE: the page was fetched but has no readable text (it may be drawn by a script, or be only pictures). Nothing was read from it';
const brief = [
  ['said', 'Let me read the plan first.'],
  ['call', 'canvas_read_page', { pageId: ID }, `**Garden Plan** (id: ${ID})\n\nSow in March.`],
  ['said', 'Now let me check the dates on the web.'],
  ['call', 'canvas_query_database', { databaseId: ID }, `Database "Seeds" (id: ${ID}) — 12 row(s):`],
  ['call', 'webFetch', { url: 'https://www.example.com/garden/when-to-sow' }, EMPTY, true],
  ['said', 'That page gave nothing. I will use the plan.'],
  ['call', 'dashboard_render_widget', { title: 'Garden Brief' }, 'Delivered 300 characters to "Garden Brief" on Home (id widget-1).'],
  ['said', 'The brief is ready.\n\n**Sow** the peas on March 14.'],
];
const line = (name) => page.evaluate((name) => {
  const el = Array.from(document.querySelectorAll('[data-px-id="agents.companion"] .agents-line')).find((e) => e.querySelector('.agents-line__name')?.textContent === name);
  if (!el) return null;
  const q = (s) => Array.from(el.querySelectorAll(s)).filter((e) => e.getClientRects().length).map((e) => e.textContent.trim());
  const all = (s) => Array.from(el.querySelectorAll(s));
  return {
    label: el.querySelector('.agents-line__open').getAttribute('aria-label'), open: el.querySelector('.agents-line__open').getAttribute('aria-expanded') === 'true',
    trouble: q('.agents-line__trouble')[0] ?? '', made: q('.agents-made__text'), text: el.innerText,
    steps: all('.agents-stage').map((s) => ({ text: s.querySelector('.agents-stage__text').textContent, count: s.querySelector('.agents-stage__count')?.textContent ?? '', open: s.classList.contains('agents-stage--open'), items: Array.from(s.querySelectorAll('.agents-item')).map((i) => ['what', 'where', 'why'].map((k) => i.querySelector(`.agents-item__${k}`)?.textContent ?? '')) })),
    raw: q('.agents-item__raw')[0] ?? '',
  };
}, name);
/** With Tab from the tabs, to the line or control with this label; Enter. */
const byKeys = async (label) => {
  await page.evaluate(() => document.querySelector('[data-px-id="agents.tab"] button').focus());
  for (let i = 0; i < 80; i++) { await page.keyboard.press('Tab'); if (await page.evaluate((l) => (document.activeElement?.getAttribute('aria-label') ?? '').startsWith(l), label)) { await page.keyboard.press('Enter'); await wait(300); return true; } }
  return false;
};

try {
  await run('agents.show'); await wait(1500);
  check('with nothing run yet the page says so, and no sentence explains it', await page.evaluate(() => document.querySelector('[data-px-id="agents.companion"] .px-empty')?.textContent) === 'Nothing Yet', await page.evaluate(() => document.querySelector('[data-px-id="agents.companion"]')?.innerText));
  await shot('empty');

  // The web's own words for its calls come from the tool that has them, while it is on.
  await page.evaluate((id) => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true), 'parallx.web-research');
  for (let i = 0; i < 40 && !(await page.evaluate(() => !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('webFetch')?.describeCall)); i++) await wait(250);

  await write([
    { session: 'ephemeral-a', origin: 'dashboard', label: '[dashboard · Garden Brief · Home]', lines: brief },
    { session: 'ephemeral-b', origin: 'dashboard', label: 'Older Brief', old: true, lines: brief },
    { session: 'ephemeral-c', origin: 'dashboard', label: 'Stocks', lines: [['end', 'the model server did not answer']] },
    { session: 'ephemeral-d', origin: 'subagent', label: 'Compare three printers', lines: [['said', 'The Brother is cheapest to run.\n\nIt costs $95 a year in ink.']] },
    ...['NOOP', 'NOTE: Two pages named Garden Plan disagree.', 'NOTHING'].map((said, i) => ({ session: `ephemeral-h${i}`, origin: 'heartbeat', label: 'The heartbeat', lines: [['call', 'companion_expectations', {}, '23 expectation(s).\n- x'], ['said', said]] })),
  ]);
  await wait(600);
  let a = await line('Garden Brief');
  check('a finished run is one line with its plain name, and a second only for what went wrong', a && !a.open && a.trouble === '1 page could not be read' && /, Done, /.test(a.label), a);
  check('a run that worked says nothing more', (await line('Compare three printers'))?.trouble === '', await line('Compare three printers'));
  const c = await line('Stocks');
  check('a run that could not finish is Not done and says why, unopened', c && /, Not done, /.test(c.label) && c.trouble === 'It could not finish: the model server did not answer', c);
  await shot('lines');

  check('the run opens from the keyboard alone', await byKeys('Garden Brief'), 'never reached');
  a = await line('Garden Brief');
  check('its steps are the AI’s own sentences, in order', JSON.stringify(a.steps.map((s) => s.text)) === JSON.stringify(['Let me read the plan first.', 'Now let me check the dates on the web.', 'That page gave nothing. I will use the plan.', 'The brief is ready.']), a.steps.map((s) => s.text));
  check('only the step with trouble is open, and it says what was tried, where, and why it failed in a sentence', JSON.stringify(a.steps.map((s) => s.open)) === '[false,true,false,false]' && JSON.stringify(a.steps[1].items) === JSON.stringify([['Seeds', '12 rows', ''], ['When to sow', 'example.com', 'The page had no text to read.']]), a.steps);
  check('each step counts what it did', a.steps.map((s) => s.count).join('|') === '1 page|1 database, 1 page|1 widget|', a.steps.map((s) => s.count));
  check('what it made stands first', a.made.join() === 'Updated Garden Brief on Home', a.made);
  check('no raw text and no ids in any line', !/\{"|<untrusted|EMPTY_PAGE|0a1b2c3d/.test(a.text), a.text);
  await shot('open');
  check('the failed call opens from the keyboard to what was asked and what came back, whole', await byKeys('When to sow') && (a = await line('Garden Brief')) && a.raw.includes('https://www.example.com/garden/when-to-sow') && a.raw.includes('EMPTY_PAGE'), a?.raw);
  await shot('raw');

  await byKeys('Older Brief');
  const old = await line('Older Brief');
  check('a run kept before tools gave words still reads: what it was about, where, and the reason without its code', old?.steps[1].items.some((i) => i[0] === 'When to sow' && i[1] === 'example.com' && i[2].startsWith('The page was fetched but')) && !/\{"|EMPTY_PAGE/.test(old.text), old);

  const beat = await line('Heartbeat');
  check('the heartbeat’s looks are one line a day', beat && /looked 3 times/.test(beat.label), beat);
  await byKeys('Heartbeat, looked');
  const inside = await page.evaluate(() => Array.from(document.querySelectorAll('.agents-line__inside .agents-line__words')).map((e) => e.textContent));
  check('opened, it gives what it found by its words, and the rest as one line', inside[0] === 'Two pages named Garden Plan disagree.' && /^Nothing to do\s*2 times$/.test(inside[1]) && inside.length === 2, inside);

  // The page's menu: what it shows, and Clear.
  const pick = async (label) => { await page.evaluate(() => document.querySelector('[data-px-id="agents.more"]').click()); await wait(300); const ok = await page.evaluate((l) => { const e = Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]')).find((r) => r.textContent.trim() === l); e?.click(); return !!e; }, label); await wait(400); return ok; };
  const names = () => page.evaluate(() => Array.from(document.querySelectorAll('.agents-companion__days .agents-section > .agents-lines > .agents-line > .agents-line__head .agents-line__name')).map((e) => e.textContent));
  await pick('Helpers');
  check('the filter shows the helpers alone', JSON.stringify(await names()) === '["Compare three printers"]', await names());
  await pick('All');
  await pick('Clear…');
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Clear' && b.getClientRects().length)?.click()); await wait(700);
  check('Clear takes the earlier runs off the page', (await names()).length === 0, await names());
  await write([{ session: 'ephemeral-e', origin: 'workflow', label: 'Going On', going: true, lines: [['said', 'Reading the week’s papers.']] }]);
  await wait(400);
  check('a run going on stands under Now with what it is doing', await page.evaluate(() => { const s = Array.from(document.querySelectorAll('.agents-section')).find((e) => e.querySelector('.px-section-label')?.textContent === 'Now'); return !s.hidden && /Going On\s*Reading the week’s papers\./.test(s.innerText); }), await line('Going On'));

  // Turned off and on: what was cleared stays cleared, what is kept is there.
  const enable = (on) => page.evaluate((on) => window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement('parallx.agents', on), on);
  await enable(false); await wait(1200);
  check('Agents turned off: its page is gone', await page.evaluate(() => !document.querySelector('[data-px-id="agents.companion"]')), 'still there');
  await enable(true); await wait(1500); await run('agents.show'); await wait(1500);
  check('and on again: the cleared runs stay off the page, the one going on is there', (await names()).length === 0 && !!(await line('Going On')), await names());
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems++; }
check('no page errors', errors.length === 0, errors);
await app.close().catch(() => {});
console.log(`\n[probe] ${problems} problems`);
process.exit(problems ? 1 : 0);
