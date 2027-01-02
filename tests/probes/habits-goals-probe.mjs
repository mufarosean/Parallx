// habits-goals-probe.mjs — Goals as a person meets them, in the real app,
// hidden: one said in a sentence (a stand-in model answers), its missing
// number, its habits; the habit's tile asks for the number and moves the goal;
// the goal's own page; one by the form when no model can read it; steps; years.
//
// PICTURES=1 keeps a picture of each screen.
//   node scripts/build.mjs && xvfb-run -a node tests/probes/habits-goals-probe.mjs [outDir]
import path from 'node:path';
import fs from 'node:fs/promises';
import { PROJECT_ROOT, launchApp, cmd, screenshot, setToolEnabled } from './scene.mjs';

await fs.mkdir(path.join(PROJECT_ROOT, 'test-results'), { recursive: true });
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(PROJECT_ROOT, 'test-results', 'habits-goals-'));
const shots = path.join(outDir, 'shots'), appRoot = path.join(outDir, 'app'), ws = path.join(outDir, 'workspace');
for (const d of [shots, path.join(appRoot, 'data'), ws]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});

const QUICK = { force: true };
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const { app, page, errors } = await launchApp(appRoot);
page.setDefaultTimeout(8_000);
page.on('console', (m) => { if (/habits/i.test(m.text())) errors.push(m.text().slice(0, 400)); });
const at = (id) => page.locator(`[data-px-id="${id}"]:visible`).first();
const field = (id) => page.locator(`[data-px-id="${id}"] input:visible, input[data-px-id="${id}"]:visible`).first();
const text = (sel) => page.locator(`${sel}:visible`).first().innerText({ timeout: 5000 }).catch((e) => String(e).slice(0, 120));
const shot = async (n) => { if (!process.env.PICTURES) return; for (let k = 0; k < 2; k++) { await page.waitForTimeout(150); await screenshot(app, page, path.join(shots, `${n}.png`), { keepFocus: true }).catch(() => {}); } };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v || Date.now() > end) return v; await page.waitForTimeout(150); } };
const has = (sel, re) => until(async () => re.test(await text(sel)));
const gone = (sel) => until(async () => !(await page.locator(`${sel}:visible`).count()));
const show = async (name) => page.locator('[data-px-id="habits.place"] .ui-segmented-control__segment:visible, .hb-row .ui-segmented-control__segment:visible', { hasText: new RegExp(`^${name}$`) }).first().click(QUICK);
const paid = (want) => until(async () => (await text('.hb-money')) === want);

/** A model that answers every sentence with `reply`; it is the chat's. */
const answerWith = (reply) => page.evaluate((said) => {
  window.__goalReply = said;
  if (window.__goalModel) return;
  window.__goalModel = true;
  const lm = window.__parallx_workbench__._services.get({ id: 'ILanguageModelsService' });
  const info = { id: 'probe:1b', displayName: 'Probe', family: 'probe', parameterSize: '1B', quantization: 'Q4', contextLength: 8192, capabilities: ['completion'] };
  lm.registerProvider({ id: 'probe', displayName: 'Probe', checkAvailability: async () => ({ available: true }), listModels: async () => [info], getModelInfo: async () => info, async* sendChatRequest() { yield { content: JSON.stringify(window.__goalReply), done: false }; yield { content: '', done: true }; } });
}, reply);
const habit = (name, icon, times_a_week, each_time) => ({ name, icon, times_a_week, each_time });

try {
  await setToolEnabled(page, 'parallx.habits', true);
  await until(async () => (await cmd(page, 'habits.goals')) === true);
  const year = new Date().getFullYear();
  check('Goals opens on this year, empty', await has('.hb-body', new RegExp(`No goals for ${year} yet`)), await text('.hb-body'));

  // Said in a sentence.
  await answerWith({ name: 'Lose 50 Pounds', icon: 'scale', kind: 'measure', unit: 'pounds', amount: 50, amount_is: 'change_down', now: 0, question: 'What do you weigh today?', by: '', steps: [], habits: [habit('Weigh In', 'scale', 1, 'asks_number'), habit('Walk', 'footprints', 5, 'does_not_update'), habit('Cook at Home', 'salad', 4, 'does_not_update')] });
  await at('habits.addGoal').click(QUICK).catch(() => page.getByText('Add Goal…').last().click(QUICK));
  await has('.hb-new-title', /What do you want/); await field('habits.new.sentence').fill('Lose 50 pounds this year'); await shot('1-say');
  await page.keyboard.press('Enter');
  check('the one number missing is asked for', await has('.hb-new-title', /What do you weigh today\?/), await text('.hb-page'));
  await at('habits.new.next').click(QUICK);
  check('without it, it says so', await has('.hb-new .hb-field-wrong', /number today/), await text('.hb-new'));
  await field('habits.new.start').fill('230');
  check('with it, the end is worked out', await has('.hb-new-line', /230 to 180 pounds, by December 31/), await text('.hb-new-line'));
  await shot('2-gap'); await at('habits.new.next').click(QUICK);
  check('three habits are offered', (await until(async () => (await page.locator('.hb-pick:visible').count()) === 3)), null);
  await at('habits.new.habit.2').click(QUICK); await shot('3-habits');
  await at('habits.new.next').click(QUICK);
  check('the goal is there, a tile at 0 of 50', await has('.hb-goal', /Lose 50 Pounds[\s\S]*0[\s\S]*of 50 pounds/), await text('.hb-page'));

  // A normal day.
  await show('Habits');
  check('the two kept are in Day, the one dropped is not', await until(async () => (await page.locator('.hb-tile:visible').count()) === 2), await text('.hb-body'));
  await page.locator('.hb-tile', { hasText: 'Weigh In' }).click(QUICK);
  await field('habits.ask.number').waitFor(); await shot('4-ask');
  await page.keyboard.press('Escape'); await gone('.px-dialog');
  check('closing the question ticks nothing', (await text('.hb-money')) === '$0.00', await text('.hb-money'));
  await page.locator('.hb-tile', { hasText: 'Weigh In' }).click(QUICK);
  await field('habits.ask.number').fill('224.5'); await page.keyboard.press('Enter');
  check('the number ticks the habit and pays a milestone: $0.60', await paid('$0.60'), await text('.hb-money'));
  await page.waitForTimeout(1500); await shot('5-day');
  await show('Goals');
  check('the goal moved by itself', await has('.hb-goal', /5\.5/), await text('.hb-goal')); await shot('6-goals');

  // The goal's page.
  await page.locator('.hb-goal:visible').first().click(QUICK);
  check('opened: its number, its entry and one tenth', (await has('.hb-goal-page', /5\.5/)) && (await page.locator('.hb-entries li:visible').count()) === 1 && (await page.locator('.hb-tenths .is-done').count()) === 1, await text('.hb-goal-page'));
  await at('habits.goal.log').click(QUICK); await field('habits.ask.number').fill('220'); await at('habits.ask.confirm').click(QUICK);
  check('a number said again the same day takes its place', await until(async () => /220/.test(await text('.hb-entries')) && (await page.locator('.hb-entries li:visible').count()) === 1), await text('.hb-entries'));
  await shot('7-goal');
  await page.locator('.hb-entries button:visible').first().click(QUICK);
  check('the entry deleted, what it paid goes too', await paid('$0.10'), await text('.hb-money'));
  await at('habits.goal.edit').click(QUICK); await page.locator('.px-dialog').waitFor(); await shot('8-edit');
  await field('habits.goal.target').fill('190'); await at('habits.goal.confirm').click(QUICK); await gone('.px-dialog');
  check('the keys are on Edit again', await until(() => page.evaluate(() => document.activeElement?.getAttribute('data-px-id') === 'habits.goal.edit')), await page.evaluate(() => document.activeElement?.className));
  check('an edit holds', await has('.hb-goal-got', /of 40 pounds/), await text('.hb-goal-got'));
  await page.keyboard.press('Alt+ArrowLeft');
  check('Back returns to the year', await has('.hb-when', new RegExp(`${year} Goals`)), await text('.hb-page'));

  // A sentence it cannot read: the form, with what he wrote.
  await answerWith({ nothing: true });
  await at('habits.addGoal').click(QUICK); await field('habits.new.sentence').fill('Read more'); await at('habits.new.next').click(QUICK);
  await page.locator('.px-dialog').waitFor();
  check('unread, the form opens with his words', (await field('habits.goal.name').inputValue()) === 'Read more' && /could not read/.test(await text('.px-dialog')), await text('.px-dialog'));
  await page.locator('.px-dialog .ui-segmented-control__segment', { hasText: 'Add up to a number' }).click(QUICK);
  await field('habits.goal.target').fill('24'); await field('habits.goal.unit').fill('books'); await shot('9-form');
  await at('habits.goal.confirm').click(QUICK);
  check('added from the form', await until(async () => (await page.locator('.hb-goal:visible').count()) === 2), await text('.hb-page'));

  // Steps.
  await answerWith({ name: 'Pass the Exam', icon: 'graduation-cap', kind: 'steps', unit: '', amount: 0, amount_is: 'none', now: 0, question: '', by: '', steps: ['Finish every reading', 'Sit the exam'], habits: [] });
  await at('habits.addGoal').click(QUICK); await field('habits.new.sentence').fill('Pass my exam'); await at('habits.new.next').click(QUICK);
  await at('habits.new.addStep').click(QUICK); await page.keyboard.type('Get the result'); await shot('10-steps');
  await at('habits.new.next').click(QUICK);
  await page.locator('.hb-goal', { hasText: 'Pass the Exam' }).click(QUICK);
  check('the steps, with the one he added', await until(async () => (await page.locator('.hb-step:visible').count()) === 3), await text('.hb-page'));
  await page.locator('.hb-step:visible').first().click(QUICK);
  check('a step ticked moves it', await has('.hb-goal-got', /^1/), await text('.hb-goal-got')); await page.waitForTimeout(1300); await shot('11-exam');
  await at('habits.goals.back').click(QUICK); await page.waitForTimeout(1000); await shot('12-all');
  await at('habits.goals.later').click(QUICK);
  check('next year is its own', await has('.hb-body', new RegExp(`No goals for ${year + 1}`)), await text('.hb-page'));
  await at('habits.goals.earlier').click(QUICK);

  const mode = async (m) => { await cmd(page, 'settings.openAppearance'); await page.waitForTimeout(700); await at(`appearance.mode.${m}`).click(QUICK).catch(() => {}); await page.waitForTimeout(500); await page.keyboard.press('Escape'); await page.waitForTimeout(300); };
  if (process.env.PICTURES) {
    await mode('light'); await shot('13-light'); await mode('dark');
    const narrow = (on) => page.evaluate((w) => { for (const el of document.querySelectorAll('.hb-page')) el.style.width = w; }, on ? '375px' : '');
    await narrow(true); await shot('14-narrow');
    await page.locator('.hb-goal', { hasText: 'Lose 50' }).click(QUICK); await page.waitForTimeout(300); await narrow(true); await shot('15-narrow-goal');
    await at('habits.goals.back').click(QUICK);
  }

  // Off and on again: nothing left behind, nothing lost.
  await setToolEnabled(page, 'parallx.habits', false); await page.waitForTimeout(600);
  await setToolEnabled(page, 'parallx.habits', true); await until(async () => (await cmd(page, 'habits.goals')) === true);
  check('turned off and on, the three goals are there', await until(async () => (await page.locator('.hb-goal:visible').count()) === 3), await text('.hb-page'));
} catch (e) { check('the probe ran to its end', false, String(e).slice(0, 500)); await screenshot(app, page, path.join(shots, 'stopped.png')).catch(() => {}); } finally {
  if (errors.length) console.log(`[probe] page errors: ${errors.length}\n  ${errors.slice(-9).join('\n  ')}`);
  console.log(`[probe] ${problems.length} problems${problems.length ? `: ${problems.join('; ')}` : ''}`);
  console.log(`[probe] shots: ${shots}`);
  await app.close().catch(() => {});
  process.exitCode = problems.length ? 1 : 0;
}
