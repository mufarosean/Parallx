// budget-subscriptions-probe.mjs — Budget's Subscriptions in the real app (docs/master-list/budget-overview-redesign.md,
// "Subscriptions", drawn 2026-12-30, his word: "Build Subscriptions"): one table with no buttons in it, a row's menu
// by right-click and by keys, one added by hand with how often it is charged, one edited, one hidden and brought back.
// Run hidden: npm run probes -- budget-subscriptions
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { boot, repo } from './mockup-app.mjs';
import { setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = []; let ok = 0;
const check = (name, good, got) => { console.log(`${good ? '  ok ' : ' FAIL'} ${name}${good ? '' : `: ${JSON.stringify(got)?.slice(0, 500)}`}`); if (good) ok++; else problems.push(name); };
const now = new Date(), ymd = (y, m, d) => { const x = new Date(Date.UTC(y, m, d)); return x.toISOString().slice(0, 10); };
const back = (months, day) => ymd(now.getFullYear(), now.getMonth() - months, day), today = ymd(now.getFullYear(), now.getMonth(), now.getDate());
for (const n of ['budget', 'parallx.budget']) {
  const at = path.join(root, 'workspace/.parallx/extensions', n); await fs.mkdir(at, { recursive: true });
  const db = new DatabaseSync(path.join(at, 'data.db')); const dir = path.join(repo, 'ext/budget/db/migrations');
  db.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  for (const f of fss.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) { db.exec(fss.readFileSync(path.join(dir, f), 'utf8')); db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f); }
  let i = 0; const tx = db.prepare("INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, source, created_at, updated_at) VALUES (?,?,?,?,'confirmed','purchase','manual',?,?)");
  const add = (m, c, d) => tx.run(`t${i++}`, m, c, d, d, d);
  for (let k = 0; k <= 5; k++) { for (const [m, c, d] of [['Netflix', 1799, 3], ['Home Depot', 2990, 18]]) if (back(k, d) <= today) add(m, c, back(k, d)); add('Hulu', 1899, back(k + 5, 2)); }
  add('Corner Store', 450, back(1, 9));
  db.close();
}
await fs.mkdir(path.join(root, 'app/data'), { recursive: true });
await fs.symlink(path.join(repo, 'ext'), path.join(root, 'app/ext'), 'junction').catch(() => {});
const { app, page, wait, run, shot } = await boot(root, {});
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await setToolEnabled(page, 'parallx.budget', true); await wait(2500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('.budget-editor li.budget-sub-row')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
const total = () => page.evaluate(() => document.querySelector('.budget-editor .budget-sub-row.budget-pl-total')?.innerText.replace(/\s+/g, ' ').trim());
const row = (name) => page.locator('.budget-editor li.budget-sub-row', { hasText: name });
const menu = () => page.evaluate(() => [...document.querySelectorAll('.context-menu [role^="menuitem"]')].map((e) => e.innerText.trim()).join('|'));
const pick = async (text) => { await page.locator('.context-menu [role^="menuitem"]', { hasText: text }).click(); await wait(900); };
const show = async (label) => { await page.locator('.budget-sub .ui-segmented-control button', { hasText: label }).click(); await wait(400); };
const field = (id) => page.locator(`[data-px-id="budget.subscriptionEditor.${id}"]`);
const held = () => page.evaluate(() => document.activeElement?.innerText?.trim() || document.activeElement?.getAttribute('data-px-id'));

await page.locator('.activity-bar-item[data-icon-id="budget-container"]').first().click(); await run('budget.openSubscriptions'); await wait(1800); await shot('active');
const first = await rows();
check('one table: next charge, merchant, how often, amount; soonest first, Per Month under it', first.length === 2 && first.every((t) => /^[A-Z][a-z]{2} \d+ (Netflix|Home Depot) Monthly \$/.test(t)) && await total() === 'Per Month $47.89', [first, await total()]);
check('no button in a row, no note, no count', await page.evaluate(() => !document.querySelector('.budget-sub li .px-btn') && !/varies|up from|a year|found from/i.test(document.querySelector('.budget-editor').innerText)
  && [...document.querySelectorAll('.budget-sub .ui-segmented-control button')].map((b) => b.innerText.trim()).join() === 'Active,Stopped,Hidden'), null);
await row('Home Depot').click({ button: 'right', position: { x: 300, y: 20 } }); await wait(500); await shot('menu');
check('right-click: See Transactions, Edit…, Not a Subscription', await menu() === 'See Transactions|Edit…|Not a Subscription', await menu());
await pick('Not a Subscription');
check('it leaves the list and the total, with Undo', (await rows()).length === 1 && await total() === 'Per Month $17.99' && /Home Depot: Hidden/.test(await page.evaluate(() => document.querySelector('.px-toast')?.innerText ?? '')), [await rows(), await total()]);
check('the keys go to the row in its place', await held() === 'Netflix', await held());
await show('Hidden'); check('it is under Hidden', (await rows()).join() === 'Home Depot', await rows());
await row('Home Depot').click({ button: 'right' }); await wait(400); check('there, the menu is Show Again', await menu() === 'Show Again', await menu());
await pick('Show Again'); check('Hidden is empty and says so', /Nothing is hidden\./.test(await page.evaluate(() => document.querySelector('.budget-sub').innerText)), null);
await show('Stopped'); check('Stopped: the last charge of what ended', (await rows()).length === 1 && /Hulu Monthly \$18\.99/.test((await rows())[0]), await rows());
await show('Active'); check('Home Depot is back', (await rows()).length === 2, await rows());

await page.click('.budget-editor [data-px-id="budget.addSubscription"]'); await wait(600);
check('+ opens the form, the keys in Merchant', await held() === 'budget.subscriptionEditor.merchant', await held());
await page.keyboard.press('Enter'); await wait(200);
check('nothing typed: it stays, Merchant marked', await field('merchant').getAttribute('aria-invalid') === 'true', null);
await page.keyboard.type('Planet Fitness'); await field('amount').fill('240'); await field('next-charge').fill(back(-3, 5));
await field('how-often').locator('button').click(); await wait(400);
const often = await page.evaluate(() => [...document.querySelectorAll('[role="option"]')].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim()).join('|'));
check('how often: five ways', often === 'Weekly|Monthly|Every 3 Months|Every 6 Months|Yearly', often);
await page.locator('[role="option"]', { hasText: 'Yearly' }).click(); await wait(300); await shot('form');
await page.click('[data-px-id="budget.subscriptionEditor.save"]'); await wait(1000);
check('added: Yearly, a twelfth of it in Per Month', (await rows()).some((t) => /Planet Fitness Yearly \$240\.00$/.test(t)) && await total() === 'Per Month $67.89', [await rows(), await total()]);
await page.locator('.budget-sub-who', { hasText: 'Planet Fitness' }).focus(); await page.keyboard.press('Enter'); await wait(400);
check('by keys, Enter on the merchant opens the same menu', await menu() === 'See Transactions|Edit…|Not a Subscription', await menu());
await pick('Edit…');
check('Edit… is the same form, filled in', await field('merchant').inputValue() === 'Planet Fitness' && await field('amount').inputValue() === '240.00' && /Yearly/.test(await field('how-often').innerText()), null);
await page.keyboard.press('Escape'); await wait(500);
check('Escape leaves it, the keys back on the row', await page.evaluate(() => !document.querySelector('.budget-drawer')) && await held() === 'Planet Fitness', await held());
await row('Netflix').click({ button: 'right' }); await wait(400); await pick('Edit…');
await field('amount').fill('54'); await field('how-often').locator('button').click(); await wait(300); await page.locator('[role="option"]', { hasText: 'Every 3 Months' }).click(); await wait(200);
await page.click('[data-px-id="budget.subscriptionEditor.save"]'); await wait(1000);
const edited = (await rows()).filter((t) => /Netflix/.test(t));
check('one the app found, edited: one row, as it was said', edited.length === 1 && /Every 3 Months \$54\.00$/.test(edited[0]), edited);
await page.click('[data-px-id="budget.subscriptions.sort.amount"]'); await wait(300);
check('a heading sorts', /Planet Fitness/.test((await rows())[0]), await rows());
await row('Netflix').click({ button: 'right' }); await wait(400); await pick('See Transactions'); await wait(1200); await shot('transactions');
const tx = await page.evaluate(() => ({ title: document.querySelector('.budget-editor .px-page-header__title')?.innerText, rows: [...document.querySelectorAll('.budget-editor [data-tx-id]')].map((e) => e.innerText.replace(/\s+/g, ' ')), chips: [...document.querySelectorAll('.budget-tx-narrow button')].map((e) => e.innerText.trim()) }));
check('See Transactions: every charge of it, in every month', tx.title === 'Transactions' && tx.rows.length === (back(0, 3) <= today ? 6 : 5) && tx.rows.every((t) => /Netflix/.test(t)) && tx.chips.join() === 'Every Month', tx);
await page.click('.budget-tx-narrow button'); await wait(700);
check('Every Month taken off: back to one month', await page.evaluate(() => !document.querySelector('.budget-tx-narrow button') && !!document.querySelector('.budget-ov-month:not([hidden]) .budget-ov-month-label')), null);
check('no errors', errors.length === 0, errors);
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : `all ok (${ok})`); process.exit(problems.length ? 1 : 0);
