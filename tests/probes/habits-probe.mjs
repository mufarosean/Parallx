// habits-probe.mjs — Habits as a person meets it, in the real app, hidden:
// add a habit with its icon and color, tick it in Day and in Week, a full day,
// the four views, Edit and Delete by right-click, Cash Out, Settings, and the
// journal: a page from the weekday's template that ticks its habit once
// something is written.
//
// PICTURES=1 keeps a picture of each screen (it more than doubles the time).
//   node scripts/build.mjs && xvfb-run -a node tests/probes/habits-probe.mjs [outDir]
import path from 'node:path';
import fs from 'node:fs/promises';
import { PROJECT_ROOT, launchApp, cmd, screenshot, setToolEnabled } from './scene.mjs';

await fs.mkdir(path.join(PROJECT_ROOT, 'test-results'), { recursive: true });
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(PROJECT_ROOT, 'test-results', 'habits-'));
const shots = path.join(outDir, 'shots'), appRoot = path.join(outDir, 'app'), ws = path.join(outDir, 'workspace');
for (const d of [shots, path.join(appRoot, 'data'), ws]) await fs.mkdir(d, { recursive: true });
await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: ws }));
await fs.symlink(path.join(PROJECT_ROOT, 'ext'), path.join(appRoot, 'ext'), 'junction').catch(() => {});

// A hidden window draws about once a second, and Playwright waits two frames before each press to see that nothing moves: not waited for here.
const QUICK = { force: true };
const problems = [];
const check = (name, ok, got) => { console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); if (!ok) problems.push(name); };
const { app, page, errors } = await launchApp(appRoot);
page.setDefaultTimeout(8_000);
page.on('console', (m) => { if (/habits/i.test(m.text())) errors.push(m.text().slice(0, 400)); });
const at = (id) => page.locator(`[data-px-id="${id}"]:visible`).first();
const text = (sel) => page.locator(`${sel}:visible`).first().innerText({ timeout: 5000 }).catch((e) => String(e).slice(0, 120));
const picture = (n) => screenshot(app, page, path.join(shots, `${n}.png`), { keepFocus: true }).catch(() => {});
const shot = async (n) => { if (!process.env.PICTURES) return; await picture(n); await page.waitForTimeout(120); await picture(n); }; // twice: the first can be the frame before
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v || Date.now() > end) return v; await page.waitForTimeout(150); } };
const money = () => text('.hb-money');
const paid = (want) => until(async () => (await money()) === want);
const choose = async (id, label) => { await at(id).click(QUICK); await page.locator('[role="option"]:visible', { hasText: label }).first().click(QUICK); };
async function add(name, { icon, color, often, xp, opens } = {}) {
  await at('habits.addHabit').click(QUICK);
  await page.locator('.px-dialog').waitFor();
  await page.locator('[data-px-id="habits.editor.name"] input').fill(name);
  if (icon) { await page.locator('[data-px-id="habits.editor.iconSearch"] input').fill(icon); await page.locator(`.hb-icons [data-icon="${icon}"]`).click(QUICK); }
  if (color) await page.locator(`[data-px-id="habits.editor.color"] [data-value="${color}"]`).click(QUICK);
  if (often) await choose('habits.editor.often', often);
  if (xp !== undefined) await page.locator('.px-dialog [data-px-id="habits.editor.xp"] input, input[data-px-id="habits.editor.xp"]').first().fill(String(xp));
  if (opens) await choose('habits.editor.opens', opens);
  await shot(`form-${name.split(' ')[0]}`);
  await at('habits.editor.confirm').click(QUICK);
  return until(async () => !(await page.locator('.px-dialog:visible').count()), 20000);
}
try {
  await setToolEnabled(page, 'parallx.habits', true);
  await until(async () => (await cmd(page, 'habits.open')) === true);
  check('the page opens empty, with one way to begin', /No habits yet/.test(await text('.hb-body')), await text('.hb-body'));
  await at('habits.addHabit').click(QUICK); await at('habits.editor.confirm').click(QUICK);
  check('a habit with no name is not saved, and says why', /Give it a name/.test(await text('.hb-field-wrong')), await text('.hb-field-wrong'));
  await page.keyboard.press('Escape');

  check('a habit is added', await add('Drink Water', { icon: 'droplet', color: 'teal' }), await text('.hb-field-wrong'));
  check('a second is added, once a week for 20 XP', await add('Paint', { icon: 'palette', color: 'red', often: 'Once a week', xp: 20 }), await text('.hb-field-wrong'));
  check('Day shows a tile for each', (await page.locator('.hb-tile:visible').count()) === 2, null);
  await page.waitForTimeout(400); await shot('day-night');

  await page.locator('.hb-tile', { hasText: 'Drink Water' }).click(QUICK);
  check('a tick pays its XP: $0.10', await paid('$0.10'), await money());
  await page.locator('.hb-tile', { hasText: 'Paint' }).click(QUICK);
  await page.waitForTimeout(350); await shot('day-full-burst');
  check('the last one pays the full day too: $0.80', await paid('$0.80'), await money());
  check('a tile shows its week, with today done', await page.evaluate(() => { const w = document.querySelector('.hb-tile-week'); return w.children.length === 7 && w.querySelectorAll('.is-done').length === 1 && !!w.querySelector('.is-done.is-shown'); }), null);
  await page.waitForTimeout(1700); await shot('day-full');

  await page.locator('.hb-page .ui-segmented-control__segment:visible', { hasText: 'Week' }).click(QUICK);
  await page.waitForTimeout(300); await shot('week');
  const squares = page.locator('.hb-square[aria-pressed="true"]:visible');
  check('Week shows today\'s two', (await squares.count()) === 2, await squares.count());
  await squares.first().click(QUICK);
  check('a square pressed again takes the tick and the full day back', await paid('$0.20'), await money());
  check('the keys stay on the square', await page.evaluate(() => document.activeElement?.classList.contains('hb-square')), await page.evaluate(() => document.activeElement?.className));
  await page.keyboard.press('Enter');
  check('Enter ticks it again', await paid('$0.80'), await money());

  await page.locator('.hb-page .ui-segmented-control__segment:visible', { hasText: 'Month' }).click(QUICK);
  await page.waitForTimeout(300); await shot('month');
  check('Month marks today with both colors', (await page.locator('.hb-date.is-today .hb-dots span').count()) === 2, null);
  await at('habits.earlier').click(QUICK);
  const month = await text('.hb-when');
  await page.locator('.hb-date:visible').first().click(QUICK);
  check('a day pressed in Month opens in Day', / 1$/.test(await text('.hb-when')) && (await page.locator('.hb-tile:visible').count()) === 2, [month, await text('.hb-when')]);
  await page.keyboard.press('Alt+ArrowLeft'); await page.waitForTimeout(500);
  check('Back returns to the month', (await text('.hb-when')) === month, await text('.hb-when'));
  await page.locator('.hb-page .ui-segmented-control__segment:visible', { hasText: 'Year' }).click(QUICK);
  await page.waitForTimeout(300); await shot('year');
  check('Year has a wall for each', (await page.locator('.hb-card:visible').count()) === 2, null);
  await at('habits.today').click({ timeout: 1500, ...QUICK }).catch(() => {});

  // Edit by right-click: a new icon.
  await page.locator('.hb-card', { hasText: 'Paint' }).click({ button: 'right', ...QUICK });
  await page.locator('.context-menu:visible').getByText('Edit…').click(QUICK);
  await page.locator('[data-px-id="habits.editor.iconSearch"] input').fill('brush');
  await page.locator('.hb-icons [data-icon="brush"]').click(QUICK);
  await shot('edit'); await at('habits.editor.confirm').click(QUICK);
  check('an icon changed by right-click, Edit is kept', await until(async () => !(await page.locator('.px-dialog:visible').count())), null);

  // An edit made over the Day view holds for the tile already on screen.
  await page.locator('.hb-page .ui-segmented-control__segment:visible', { hasText: 'Day' }).click(QUICK);
  await page.locator('.hb-tile', { hasText: 'Paint' }).click({ button: 'right', ...QUICK });
  await page.locator('.context-menu:visible').getByText('Edit…').click(QUICK);
  await page.locator('input[data-px-id="habits.editor.xp"], [data-px-id="habits.editor.xp"] input').first().fill('30'); await at('habits.editor.confirm').click(QUICK);
  await until(async () => !(await page.locator('.px-dialog:visible').count()));
  await page.locator('.hb-tile', { hasText: 'Paint' }).click(QUICK);
  check('after an edit, a press unticks the tile it was on', await paid('$0.10'), await money());
  await page.locator('.hb-tile', { hasText: 'Paint' }).click(QUICK);
  check('and the next tick pays the new XP', await paid('$0.90'), await money());

  // The journal.
  check('Daily Journals is made from the form', await add('Journal', { icon: 'notebook-pen', color: 'amber', xp: 20, opens: 'Daily Journals (new)' }), await text('.hb-field-wrong'));
  await page.locator('.hb-page .ui-segmented-control__segment:visible', { hasText: 'Day' }).click(QUICK);
  await page.locator('.hb-tile', { hasText: 'Journal' }).click(QUICK);
  const heading = await until(async () => { const t = await page.locator('.tiptap:visible, .ProseMirror:visible').first().innerText(); return /What happened today/.test(t) ? t : null; }, 12000);
  check('pressing Journal opens today\'s page from its template', !!heading, heading);
  const cover = await until(() => page.evaluate(() => { const el = Array.from(document.querySelectorAll('img, [style*="background-image"]')).find((e) => e.getClientRects().length && /parallx-media|data:image/.test(e.src || e.style.backgroundImage)); return el ? (el.src || el.style.backgroundImage).slice(0, 80) : null; }));
  check('the weekday\'s cover is on it, kept as a file', /parallx-media/.test(cover || ''), cover);
  await page.waitForTimeout(600); await shot('journal');
  await cmd(page, 'habits.open'); await page.waitForTimeout(700);
  check('opening the page alone ticks nothing', (await money()) === '$0.90', await money());
  await page.locator('.hb-tile', { hasText: 'Journal' }).click(QUICK); await page.waitForTimeout(1200);
  const rows = () => page.evaluate(async () => { const r = await window.__parallx_workbench__._services.get({ id: 'IDatabaseService' }).all("SELECT p.title FROM database_pages d JOIN pages p ON p.id = d.page_id"); return (r.rows ?? r).map((x) => x.title); });
  check('pressed again it opens the same entry: one row', (await rows()).length === 1, await rows());
  await page.locator('.ProseMirror:visible h2').first().click(QUICK); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('Painted the harbour all morning.');
  await page.waitForTimeout(2500);
  await cmd(page, 'habits.open');
  check('something written ticks Journal by itself: +$0.20', await paid('$1.10'), await money());
  await page.locator('.hb-page:visible').hover(); await page.waitForTimeout(500); await shot('day-after-journal');

  // Light mode, to be looked at.
  const mode = async (m) => { await cmd(page, 'settings.openAppearance'); await page.waitForTimeout(700); await at(`appearance.mode.${m}`).click(QUICK).catch(() => {}); await page.waitForTimeout(500); await page.keyboard.press('Escape'); await page.waitForTimeout(300); };
  await mode('light');
  for (const v of ['Week', 'Year', 'Day']) { await page.locator('.hb-page .ui-segmented-control__segment:visible', { hasText: v }).click(QUICK); await page.waitForTimeout(300); await shot(`light-${v.toLowerCase()}`); }
  await mode('dark');

  // Cash Out, Settings, Delete.
  await at('habits.cashOut').click(QUICK);
  await page.getByText('Cash out 110 XP for $1.10?').waitFor({ timeout: 4000 }).catch(() => {});
  await shot('cash-out');
  await page.locator('[role="dialog"] button:visible, [role="alertdialog"] button:visible', { hasText: 'Cash Out' }).last().click(QUICK);
  check('Cash Out starts the balance again', await paid('$0.00'), await money());
  await at('habits.settings').click(QUICK);
  await page.locator('.hb-settings:visible').waitFor(); await page.waitForTimeout(300); await shot('settings');
  check('Settings lists the habits', (await page.locator('.hb-list li:visible').count()) === 3, null);
  await page.locator('.hb-list .hb-name', { hasText: 'Paint' }).focus(); await page.keyboard.press('Alt+ArrowUp');
  check('Alt+Up moves a habit up', !!(await until(async () => /Paint/.test(await page.locator('.hb-list li:visible').first().innerText()))), null);
  await page.locator('.hb-list li', { hasText: 'Paint' }).click({ button: 'right', ...QUICK });
  await page.locator('.context-menu:visible').getByText('Delete…').click(QUICK);
  await page.locator('[role="dialog"] button:visible, [role="alertdialog"] button:visible', { hasText: 'Delete' }).last().click(QUICK);
  check('Delete takes it out of the list', !!(await until(async () => (await page.locator('.hb-list li:visible').count()) === 2)), null);
  await cmd(page, 'habits.open');
  check('the XP it earned stays: the balance is not below zero', await paid('$0.00'), await money());

  // Off and on again: everything goes, and comes back as it was.
  await setToolEnabled(page, 'parallx.habits', false); await page.waitForTimeout(800);
  check('turned off, its stylesheet and page go', await page.evaluate(() => document.adoptedStyleSheets.length === 0 && !document.querySelector('.hb-page')), await page.evaluate(() => [document.adoptedStyleSheets.length, !!document.querySelector('.hb-page')]));
  await setToolEnabled(page, 'parallx.habits', true); await until(async () => (await cmd(page, 'habits.open')) === true);
  check('turned on again, the habits are there', !!(await until(async () => (await page.locator('.hb-tile:visible').count()) === 2)), null);
} catch (e) { check('the probe ran to its end', false, String(e).slice(0, 500)); await picture('stopped'); } finally {
  if (errors.length) console.log(`[probe] page errors: ${errors.length}\n  ${errors.slice(-9).join('\n  ')}`);
  console.log(`[probe] ${problems.length} problems${problems.length ? `: ${problems.join('; ')}` : ''}`);
  console.log(`[probe] shots: ${shots}`);
  await app.close().catch(() => {});
  process.exitCode = problems.length ? 1 : 0;
}
