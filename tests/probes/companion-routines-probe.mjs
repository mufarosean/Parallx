// companion-routines-probe.mjs — Routines in Agents: a line each, in columns
// (his word of 2027-01-02: "the name, cadence, each should seem almost like
// columns"), opened in the short form it was made with.
//
// Real app, hidden, on routines written to the workspace before it starts.
//   npm run probes -- companion-routines
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-routines-'));
const at = Date.now() - 40 * 86_400_000;
const routine = (id, name, spec, prompt, more = {}) => ({
  id, name, description: prompt, class: 'quiet', enabled: true, source: 'user', createdAt: at, updatedAt: at,
  nodes: [{ id: 'when', label: 'When', kind: 'trigger.schedule', spec, x: 60, y: 120 }, { id: 'do', label: 'Do It', kind: 'action.agentTurn', prompt, x: 320, y: 120 }], edges: [{ from: 'when', to: 'do' }], ...more,
});
// None is due within the probe's minutes: days from now, or off.
const far = (new Date().getDay() + 3) % 7;
const two = routine('wf-4', 'Tidy Inbox Pages', { kind: 'weekly', day: far, time: '20:00' }, 'File the loose pages.', { enabled: false, class: 'destructive' });
const docs = [
  routine('wf-1', 'Daily Quote', { kind: 'cron', expr: '0 5 * * 1-5' }, 'Find a quote I do not have yet.\n\nWrite the result into the canvas page "Quotes" (create it if it does not exist).', { enabled: false }),
  routine('wf-2', 'A Routine With Quite A Long Name Of Its Own', { kind: 'cron', expr: `30 12 * * ${far}` }, 'Something.'),
  { ...two, nodes: [...two.nodes, { id: 'n', label: 'Tell', kind: 'action.notify', message: 'Done', x: 500, y: 120 }], edges: [...two.edges, { from: 'do', to: 'n' }] },
  routine('wf-5', 'Friday Reading List', { kind: 'daily', time: '16:00' }, 'Gather the papers.', { source: 'suggested', enabled: false, description: 'You gather the papers you saved into one page most days. Add it and it is done for you.' }),
];
await fs.mkdir(path.join(root, 'workspace/.parallx'), { recursive: true });
await fs.writeFile(path.join(root, 'workspace/.parallx/workflows.json'), JSON.stringify({ version: 1, docs, runs: [], ledger: {}, schedules: {} }));
const { app, page, run, shot, wait } = await boot(root);
const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
let problems = 0;
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 700)}`}`); if (!ok) problems++; };

const rows = () => page.evaluate(() => Array.from(document.querySelectorAll('.agents-rl')).map((r) => {
  const box = (s) => { const e = r.querySelector(s); const b = e.getBoundingClientRect(); return { text: e.textContent, left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top) }; };
  return { name: box('.agents-rl__name'), days: box('.agents-rl__days'), time: box('.agents-rl__time'), sw: box('.agents-rl__switch'), on: r.querySelector('[role="switch"], input').getAttribute('aria-checked') === 'true' || r.querySelector('input')?.checked === true, acts: getComputedStyle(r.querySelector('.agents-rl__acts')).opacity, tip: r.title };
}));
const row = async (name) => (await rows()).find((r) => r.name.text === name);
const menu = () => page.evaluate(() => Array.from(document.querySelectorAll('[role="menu"]')).filter((m) => m.getClientRects().length).map((m) => Array.from(m.querySelectorAll('[role^="menuitem"]')).map((r) => r.querySelector('.context-menu-item-label').textContent)));
const pick = (label) => page.evaluate((l) => { const e = Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]')).find((r) => r.querySelector('.context-menu-item-label').textContent === l); e?.click(); return !!e; }, label);
const press = async (px, i = 0) => { const b = await page.evaluate(([px, i]) => { const e = Array.from(document.querySelectorAll(`[data-px-id="${px}"]`)).filter((x) => x.getClientRects().length)[i]; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, [px, i]); if (b) { await page.mouse.click(b.x, b.y); await wait(450); } return !!b; };
const byKeys = async (label) => { await page.evaluate(() => document.querySelector('[data-px-id="agents.tab"] button').focus()); for (let i = 0; i < 60; i++) { await page.keyboard.press('Tab'); if (await page.evaluate((l) => (document.activeElement?.getAttribute('aria-label') ?? '').startsWith(l), label)) { await page.keyboard.press('Enter'); await wait(500); return true; } } return false; };
const form = () => page.evaluate(() => { const f = document.querySelector('.agents-routine'); if (!f) return null; const v = (id) => { const e = f.querySelector(`[data-px-id="agents.routineForm.${id}"]`); return (e.matches('input,textarea') ? e : e.querySelector('input,button'))?.value || e.textContent; }; return { title: f.querySelector('.agents-routine__title').textContent, name: v('name'), what: v('what'), page: v('page'), time: v('time'), days: Array.from(f.querySelectorAll('.agents-routine__day[aria-pressed="true"]')).map((d) => d.textContent) }; });
const doc = (id) => page.evaluate((id) => JSON.parse(JSON.stringify(window.__parallx_workbench__._services.get({ id: 'IWorkflowService' }).getWorkflow(id) ?? null)), id);
const one = (a) => new Set(a).size === 1;

try {
  await run('agents.showRoutines'); await wait(1500);
  let all = await rows();
  check('the heartbeat and each routine is a line: its name, its days, its time on the app’s clock', JSON.stringify(all.map((r) => [r.name.text, r.time.text])) === JSON.stringify([['Heartbeat', ''], ['Daily Quote', '5:00 AM'], ['A Routine With Quite A Long Name Of Its Own', '12:30 PM'], ['Tidy Inbox Pages', '8:00 PM']]) && all[0].days.text === 'Every 30 min' && all[1].days.text === 'Weekdays' && /days$/.test(all[2].days.text), all.map((r) => [r.name.text, r.days.text, r.time.text]));
  check('they are columns: every name, days, time and switch stands on one edge, whatever the name’s length', one(all.map((r) => r.name.left)) && one(all.map((r) => r.days.left)) && one(all.map((r) => r.time.right)) && one(all.map((r) => r.sw.right)), all.map((r) => [r.name.left, r.days.left, r.time.right, r.sw.right]));
  check('no cron line, no code and no sentence on the page', await page.evaluate(() => !/cron|\* \*|last |next |Or start/i.test(document.querySelector('.agents-body').innerText)), await page.evaluate(() => document.querySelector('.agents-body').innerText));
  check('a line says in its tooltip that it asks first', /Asks first/.test((await row('Tidy Inbox Pages')).tip), (await row('Tidy Inbox Pages')).tip);
  await shot('list');
  const b = all[1];
  check('Run and the menu are not shown at rest', all.every((r) => r.acts === '0'), all.map((r) => r.acts));
  await page.mouse.move(b.name.left + 30, b.name.top + 8); await wait(350);
  const now = await rows();
  check('pointed at, a line shows them, and nothing moves', now[1].acts === '1' && now[2].acts === '0' && JSON.stringify(now.map((r) => [r.name, r.days, r.time, r.sw])) === JSON.stringify(all.map((r) => [r.name, r.days, r.time, r.sw])), now.map((r) => r.acts));
  await shot('pointed');

  await page.mouse.click(b.name.left + 30, b.name.top + 8, { button: 'right' }); await wait(400);
  check('a right-click gives its menu', JSON.stringify((await menu())[0]) === JSON.stringify(['Edit…', 'Steps…', 'Tell Me', 'Last Run', 'Delete…']), await menu());
  await pick('Tell Me'); await wait(300); await pick('Never'); await wait(500);
  await page.mouse.click(b.name.left + 30, b.name.top + 8, { button: 'right' }); await wait(400); await pick('Tell Me'); await wait(300);
  check('Tell Me keeps what was picked, and its menu says so when opened again', (await doc('wf-1')).tell === 'never' && await page.evaluate(() => Array.from(document.querySelectorAll('[role="menuitemcheckbox"],[role="menuitemradio"]')).filter((e) => e.getAttribute('aria-checked') === 'true').map((e) => e.textContent.trim()).join()) === 'Never', await page.evaluate(() => Array.from(document.querySelectorAll('[role^="menuitem"]')).map((e) => [e.getAttribute('role'), e.getAttribute('aria-checked'), e.textContent])));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await wait(200);

  // The form, by a press and by keys.
  await page.mouse.click(b.name.left + 30, b.name.top + 8); await wait(700);
  const f = await form();
  check('a press opens it in the short form, filled in, the page it writes to in its own field', f && f.title === 'Edit Routine' && f.name === 'Daily Quote' && f.what === 'Find a quote I do not have yet.' && f.page === 'Quotes' && f.days.join() === 'Mon,Tue,Wed,Thu,Fri' && /5:00 AM|05:00/.test(f.time), f);
  await shot('form');
  await page.evaluate(() => { const n = document.querySelector('[data-px-id="agents.routineForm.name"]'); n.focus(); n.select(); }); await page.keyboard.type('Quote Of The Day');
  await press('agents.routineForm.day.sat'); await press('agents.routineForm.day.sun'); await press('agents.routineForm.save');
  const saved = await doc('wf-1');
  check('Save changes that routine and nothing else of it: its name and days, its words and page as they were', saved.name === 'Quote Of The Day' && saved.nodes[0].spec.expr === '0 5 * * *' && saved.nodes[1].prompt === docs[0].nodes[1].prompt && saved.enabled === false && (await row('Quote Of The Day'))?.days.text === 'Every day', { saved, row: await row('Quote Of The Day') });
  check('it opens from the keyboard too, and Cancel leaves it as it was', await byKeys('Quote Of The Day') && (await form())?.name === 'Quote Of The Day' && await press('agents.routineForm.cancel') && (await form()) === null, await form());
  check('a routine with more than the form holds opens in the step editor', await byKeys('Tidy Inbox Pages') && await page.evaluate(() => Array.from(document.querySelectorAll('.wfe')).some((e) => e.getClientRects().length)) && (await form()) === null, await page.evaluate(() => document.querySelector('[class^="wfe"]')?.className ?? 'no step editor'));

  // New, and a suggestion.
  await press('agents.routines.new');
  check('New is one menu: blank, by steps, and the ready-made ones', JSON.stringify((await menu())[0]) === JSON.stringify(['Blank Routine…', 'Blank Steps…', 'Morning Report', 'Weekly Review Nudge', 'Tidy Memory']), await menu());
  await shot('new');
  await pick('Blank Routine…'); await wait(600);
  const blank = await form();
  check('Blank Routine opens the form empty', blank?.title === 'New Routine' && blank.name === '' && blank.what === '', blank);
  await press('agents.routineForm.save');
  check('saved with nothing said, it asks for what it does and keeps the form', await page.evaluate(() => document.querySelector('.agents-routine__error')?.textContent) === 'Say what it does.', await form());
  await press('agents.routineForm.cancel');
  await press('agents.routines.new'); await pick('Tidy Memory'); await wait(600);
  const ready = await form();
  check('a ready-made one is filled in, and is not in the list until it is saved', ready?.title === 'New Routine' && ready.name === 'Tidy Memory' && await page.evaluate(() => !window.__parallx_workbench__._services.get({ id: 'IWorkflowService' }).workflows.some((w) => w.name === 'Tidy Memory')), ready);
  await press('agents.routineForm.save');
  check('saved, it is a routine that is on', (await row('Tidy Memory'))?.on === true, await rows());
  await page.evaluate(() => { const s = window.__parallx_workbench__._services.get({ id: 'IWorkflowService' }); s.removeWorkflow(s.workflows.find((w) => w.name === 'Tidy Memory').id); }); await wait(500);
  await press('agents.suggestion.add');
  check('a suggestion, added, is a routine that is on, and is suggested no more', (await row('Friday Reading List'))?.on === true && await page.evaluate(() => !document.querySelector('[data-px-id="agents.suggestion.add"]')), await row('Friday Reading List'));

  // The switch keeps the focus; Tell Me; Last Run; paused.
  await page.evaluate(() => Array.from(document.querySelectorAll('.agents-rl')).find((r) => r.textContent.includes('Friday')).querySelector('button[role="switch"], input, [role="switch"]').focus());
  await page.keyboard.press('Space'); await wait(600);
  check('a switch turned by keys turns it off and keeps the focus', (await row('Friday Reading List'))?.on === false && await page.evaluate(() => !!document.activeElement?.closest('.agents-rl')?.textContent.includes('Friday')), { row: await row('Friday Reading List'), focus: await page.evaluate(() => document.activeElement?.className) });
  await page.mouse.click(all[1].name.left + 30, all[1].name.top + 8, { button: 'right' }); await wait(400);
  await pick('Last Run'); await wait(1500);
  check('Last Run of one that never ran goes to Companion and says so', await page.evaluate(() => document.querySelector('[data-px-id="agents.companion"]')?.innerText.includes('No run of Quote Of The Day is here.')), await page.evaluate(() => document.querySelector('.agents-body')?.innerText.slice(0, 200)));
  await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'ICompanionService' }).beginRun('ephemeral-q', { origin: 'workflow', label: 'Quote Of The Day' }).dispose()); await wait(500);
  await run('agents.showRoutines'); await wait(700); await run('agents.showLastRun', 'wf-1', 'Quote Of The Day'); await wait(1500);
  check('and of one that did, opens it there', await page.evaluate(() => /^Quote Of The Day/.test(document.activeElement?.getAttribute('aria-label') ?? '') && document.activeElement.getAttribute('aria-expanded') === 'true'), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200)));
  await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IAutonomyFeatureFlagsService' }).setEnabled('autonomy.paused.global', true)); await run('agents.showRoutines'); await wait(900);
  const paused = await page.evaluate(() => document.querySelector('.agents-paused')?.innerText ?? '');
  await shot('paused');
  check('paused, it says so with Resume, which ends the pause', /^Paused\. Nothing runs on its own\.\s*Resume$/.test(paused) && await press('agents.paused.resume') && (await wait(600), await page.evaluate(() => !document.querySelector('.agents-paused'))), paused);

  // A narrow panel: the days and the time under the name, aligned too.
  const x = await page.evaluate(() => document.querySelector('.agents-view').getBoundingClientRect().x);
  await page.mouse.move(x - 1, 500); await page.mouse.down(); await page.mouse.move(x + 90, 500, { steps: 5 }); await page.mouse.move(x + 170, 500, { steps: 5 }); await page.mouse.up(); await wait(700);
  all = await rows();
  check('in a narrow panel days and time stand under the name, each on one edge, and nothing runs off the side', all.every((r) => r.days.top > r.name.top) && one(all.map((r) => r.days.left)) && one(all.slice(1).map((r) => r.time.left)) && await page.evaluate(() => { const b = document.querySelector('.agents-body'); return b.scrollWidth <= b.clientWidth; }), all.map((r) => [r.name.top, r.days.top, r.time.left]));
  await shot('narrow');
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems++; }
check('no page errors', errors.length === 0, errors);
await app.close().catch(() => {});
console.log(`\n[probe] ${problems} problems`);
process.exit(problems ? 1 : 0);
