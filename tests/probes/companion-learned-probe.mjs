// companion-learned-probe.mjs — Learned in Agents: one dated list of what it
// knows, with Forget in the menu of the line in use (his words of 2027-01-02:
// "we should add when the leanrings were added", "we should not have the
// formget button on hover, it hsow show as part fo three dot menu").
//
// Real app, hidden. Notes and a drafted skill are written to the workspace
// before it starts; the rest is put where the app keeps it.
//   npm run probes -- companion-learned
import fs from 'node:fs/promises';
import path from 'node:path';
import { boot, repo } from './mockup-app.mjs';

await fs.mkdir(path.join(repo, 'test-results'), { recursive: true });
const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'companion-learned-'));
const ws = path.join(root, 'workspace/.parallx');
const notes = [['quotes', 'Quotes go in the Quotes database, one row each, with the author and the page it was found on', '2026-12-09'], ['week', 'The week starts on Monday', '2026-12-28'], ['old', 'Short answers, please', '2026-11-04']];
await fs.mkdir(path.join(ws, 'memory/lessons'), { recursive: true });
for (const [s, d, on] of notes) await fs.writeFile(path.join(ws, 'memory/lessons', `${s}.md`), `---\nsources:\n  - ${on}\n---\n${d}.\n`);
await fs.writeFile(path.join(ws, 'memory/MEMORY.md'), `# Memory\n\n${notes.map(([s, d]) => `- [${s}](lessons/${s}.md) — ${d}`).join('\n')}\n`);
await fs.mkdir(path.join(ws, 'skills/_drafts/weekly-review'), { recursive: true });
await fs.writeFile(path.join(ws, 'skills/_drafts/weekly-review/SKILL.md'), '---\nname: weekly-review\ndescription: How to write the weekly review\n---\nSteps\n');
const { app, page, run, shot, wait } = await boot(root);
const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
let problems = 0;
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)?.slice(0, 700)}`}`); if (!ok) problems++; };
const rows = () => page.evaluate(() => Array.from(document.querySelectorAll('.agents-learned__row')).map((r) => { const b = (s) => r.querySelector(s).getBoundingClientRect(); return { day: r.querySelector('.agents-learned__day').textContent, text: r.querySelector('.agents-learned__text').textContent, x: [Math.round(b('.agents-learned__day').left), Math.round(b('.agents-learned__text').left)], h: Math.round(r.getBoundingClientRect().height), dots: getComputedStyle(r.querySelector('button')).opacity }; }));
const spot = (words) => page.evaluate((w) => { const r = Array.from(document.querySelectorAll('.agents-learned__row')).find((e) => e.textContent.includes(w)); r?.scrollIntoView({ block: 'nearest' }); const b = r?.querySelector('.agents-learned__text').getBoundingClientRect(); return b ? { x: b.x + 20, y: b.y + 8 } : null; }, words);
const menu = () => page.evaluate(() => Array.from(document.querySelectorAll('.context-menu-item-label')).filter((e) => e.getClientRects().length).map((e) => e.textContent));
const pick = async (label) => { await page.evaluate((l) => Array.from(document.querySelectorAll('.context-menu-item')).find((e) => e.querySelector('.context-menu-item-label')?.textContent === l)?.click(), label); await wait(900); };
const dots = async (words) => { const s = await spot(words); await page.mouse.move(s.x, s.y); await wait(200); const b = await page.evaluate((w) => { const r = Array.from(document.querySelectorAll('.agents-learned__row')).find((e) => e.textContent.includes(w)).querySelector('button').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, words); await page.mouse.click(b.x, b.y); await wait(400); };
const sql = (q, p) => page.evaluate(([q, p]) => window.__parallx_workbench__._services.get({ id: 'IDatabaseService' }).run(q, p), [q, p]);
const service = (fn, ...a) => page.evaluate(([fn, a]) => window.__parallx_workbench__._services.get({ id: 'ICompanionService' }).noticing.learning[fn](...a), [fn, a]);
const has = async (w) => (await rows()).some((r) => r.text.includes(w));
const file = (p) => fs.stat(path.join(ws, p)).then(() => true, () => false);
const DAY = 86_400_000;

try {
  const now = Date.now();
  for (const d of [9, 8, 7, 6, 5]) { const at = now - d * DAY; await sql('INSERT INTO companion_observations (key, day, at, objective, tool) VALUES (?,?,?,?,?)', ['a:cards', new Date(at).toISOString().slice(0, 10), at, 'Review the cards that are due', 'Flashcards']); }
  await sql('INSERT INTO companion_kept (name, value) VALUES (?,?)', ['stop:garden', String(now - 400 * DAY)]);
  await sql('INSERT INTO companion_notices (kind, text, about, ts, open, verdict, closed_at) VALUES (?,?,?,?,0,?,?)', ['notice', 'Two Garden Plans say different dates.', 'garden', now - 400 * DAY, 'stop', now - 400 * DAY]);
  await page.evaluate(async () => {
    const s = (id) => window.__parallx_workbench__._services.get({ id });
    await s('IAutonomyPatternMemoryService').remember({ toolName: 'sessions_spawn', parentSessionPattern: 's', argsShapeDigest: 'a' }, 'Page tidy helper');
    await s('ILanguageModelToolsService').getTool('mind_remember').handler({ content: 'Studies in the evening.', confidence: 0.8, kind: 'belief', reason: 'pages' }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  });
  await run('companion.openLearned'); await wait(1800);
  let all = await rows();
  check('everything it knows is one list, the newest on top, each with the day it was learned', all.length === 7 && all.slice(0, 2).every((r) => r.day === 'Today') && /^Dec 28/.test(all.find((r) => r.text === 'The week starts on Monday')?.day ?? '') && /^\w{3} \d{4}$/.test(all.at(-1).day) && all.at(-1).text.endsWith('never mentioned'), all.map((r) => [r.day, r.text]));
  check('two columns, each on one edge; a line is a line, and nothing written out on it', new Set(all.map((r) => r.x.join())).size === 1 && new Set(all.map((r) => r.h)).size === 1 && all.every((r) => r.dots === '0') && await page.evaluate(() => !/Forget|Revoke|Wrong|%|Seen/.test(document.querySelector('.agents-body').innerText)), all.map((r) => [r.x, r.h, r.dots]));
  await shot('list');
  const long = await spot('Quotes go in'); await page.mouse.move(long.x, long.y); await wait(250);
  check('pointed at, a line shows its ⋯ alone, and keeps its height', (await rows()).filter((r) => r.dots === '1').length === 1 && (await rows()).every((r, i) => r.h === all[i].h), (await rows()).map((r) => [r.dots, r.h]));
  await page.mouse.click(long.x, long.y); await wait(250);
  const q = (await rows()).find((r) => r.text.startsWith('Quotes go in'));
  check('pressed, a long line is read whole', q.h > 40 && await page.evaluate(() => { const t = document.activeElement.querySelector('.agents-learned__text'); return !!t && t.scrollWidth <= t.clientWidth; }), q);
  await shot('whole');

  await dots('Studies in the evening');
  check('⋯ on a belief has Forget', JSON.stringify(await menu()) === '["Forget"]', await menu());
  await shot('menu');
  await pick('Forget');
  check('forgotten, its line is gone and the focus is on the line in its place', !await has('Studies') && await page.evaluate(() => !!document.activeElement?.closest('.agents-learned__row')), { rows: (await rows()).map((r) => r.text), focus: await page.evaluate(() => document.activeElement?.className) });
  const wk = await spot('The week starts'); await page.mouse.click(wk.x, wk.y, { button: 'right' }); await wait(400);
  check('a right-click gives the same menu; a note has its file there', JSON.stringify(await menu()) === '["Open File","Archive","Forget"]', await menu());
  await pick('Archive');
  check('archived, the note is off the list and kept in the archive', !await has('The week starts') && !await file('memory/lessons/week.md'), (await rows()).map((r) => r.text));
  await dots('Short answers'); await pick('Forget');
  const daily = (await Promise.all((await fs.readdir(path.join(ws, 'memory'))).filter((f) => f.endsWith('.md')).map((f) => fs.readFile(path.join(ws, 'memory', f), 'utf8')))).join('\n');
  check('Forget on a note puts it away and tells the AI not to rely on it', !await has('Short answers') && !await file('memory/lessons/old.md') && /Short answers, please" wrong/.test(daily), daily.slice(0, 400));
  await dots('Garden Plans'); await pick('Forget');
  check('Forget on what it never mentions takes the Stop back', !await has('Garden Plans') && (await service('listQuiet')).length === 0, await service('listQuiet'));
  await dots('Page tidy helper'); await pick('Forget');
  check('Forget on a helper: it asks again', !await has('Page tidy') && await page.evaluate(() => window.__parallx_workbench__._services.get({ id: 'IAutonomyPatternMemoryService' }).list().length) === 0, (await rows()).map((r) => r.text));

  const press = async (id) => { const b = await page.evaluate((id) => { const r = Array.from(document.querySelectorAll(`[data-px-id="${id}"]`)).find((e) => e.getClientRects().length)?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, id); if (b) await page.mouse.click(b.x, b.y); await wait(500); return !!b; };
  await press('agents.more');
  check('the view’s menu has Forget All', JSON.stringify(await menu()) === '["Forget All…","Settings…"]', await menu());
  await pick('Forget All…');
  const asked = await page.evaluate(() => document.querySelector('[role="alertdialog"],[role="dialog"]')?.innerText ?? '');
  await page.keyboard.press('Escape'); await wait(500);
  check('it asks first, and Escape keeps everything', /Forget all of it\?/.test(asked) && (await rows()).length === 2, { asked, rows: (await rows()).length });
  await press('agents.more'); await pick('Forget All…');
  await page.evaluate(() => Array.from(document.querySelectorAll('[role="alertdialog"] button,[role="dialog"] button')).find((b) => b.textContent.trim() === 'Forget All')?.click()); await wait(1500);
  check('said yes, nothing is left, and the page says so', (await rows()).length === 0 && await page.evaluate(() => document.querySelector('.agents-body').innerText.trim()) === 'Nothing Learned Yet' && !(await service('listHabits')).some((h) => h.used), await page.evaluate(() => document.querySelector('.agents-body').innerText));
  await shot('empty');

  await run('agents.showRoutines'); await wait(1500);
  const sug = await page.evaluate(() => document.querySelector('.agents-body').innerText);
  check('the skill it drafted is on Routines, under Suggested', /Suggested[\s\S]*Weekly Review\s+Skill[\s\S]*How to write the weekly review/.test(sug), sug);
  await press('agents.skill.dismiss'); await wait(900);
  check('dismissed, it is gone', await page.evaluate(() => !document.querySelector('.agents-body').innerText.includes('Weekly Review')) && !await file('skills/_drafts/weekly-review/SKILL.md'), await page.evaluate(() => document.querySelector('.agents-body').innerText));
} catch (err) { console.log(`[probe] stopped: ${err?.stack ?? err}`); problems++; }
check('no page errors', errors.length === 0, errors);
await app.close().catch(() => {});
console.log(`\n[probe] ${problems} problems`);
process.exit(problems ? 1 : 0);
