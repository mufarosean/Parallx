// budget-worth-probe.mjs — Budget's Net Worth and Goals in the real app (docs/master-list/budget-overview-redesign.md,
// drawn 2026-12-30, his word: "Build Net Worth & Goals"): one table of what is owned and owed, the goals, what is hidden;
// a row's menu, the three forms, Undo. Run hidden: npm run probes -- budget-worth
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { boot, repo } from './mockup-app.mjs';
import { setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = []; let ok = 0;
const check = (name, good, got) => { console.log(`${good ? '  ok ' : ' FAIL'} ${name}${good ? '' : `: ${JSON.stringify(got)?.slice(0, 500)}`}`); if (good) ok++; else problems.push(name); };
const Y = new Date().getFullYear(), files = [];
for (const n of ['budget', 'parallx.budget']) {
  const at = path.join(root, 'workspace/.parallx/extensions', n); await fs.mkdir(at, { recursive: true }); files.push(path.join(at, 'data.db'));
  const db = new DatabaseSync(files.at(-1)); const dir = path.join(repo, 'ext/budget/db/migrations');
  db.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  for (const f of fss.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) { db.exec(fss.readFileSync(path.join(dir, f), 'utf8')); db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f); }
  db.exec(`INSERT INTO accounts (id, last_four, kind, display_name) VALUES ('chk', '9821', 'checking', 'Checking ••9821'), ('old', '1111', 'savings', 'Old Savings'), ('card', '4945', 'credit_card', 'Freedom');
    INSERT INTO balance_snapshots (id, account_id, account_last_four, kind, balance_cents, snapshot_date) VALUES ('s1', 'chk', '9821', 'checking', 581040, '${Y}-01-02'), ('s2', 'old', '1111', 'savings', 10000, '${Y - 1}-03-03');
    INSERT INTO manual_balances (id, name, kind, asset_class, value_cents, as_of_date, notes) VALUES ('car', 'Car', 'asset', 'vehicle', 1420000, '${Y - 1}-10-14', 'blue book'), ('loan', 'Car Loan', 'liability', 'loan', 890000, '${Y - 1}-12-01', NULL);
    INSERT INTO goals (id, name, kind, target_cents, current_cents, target_date, notes) VALUES ('trip', 'Japan Trip', 'savings', 450000, 120000, '${Y + 1}-06-01', 'spring'), ('pay', 'Pay Off Car', 'debt', 1500000, 610000, NULL, NULL);
    INSERT INTO transactions (id, merchant, amount_cents, transaction_date, account_id, status, tx_type, source, created_at, updated_at) VALUES ('t1', 'Corner Store', 450, '${Y - 1}-02-02', 'chk', 'confirmed', 'purchase', 'manual', '', ''), ('t2', 'Elsewhere', 450, '${Y - 1}-02-02', 'card', 'confirmed', 'purchase', 'manual', '', '')`);
  db.close();
}
await fs.mkdir(path.join(root, 'app/data'), { recursive: true });
await fs.symlink(path.join(repo, 'ext'), path.join(root, 'app/ext'), 'junction').catch(() => {});
const { app, page, wait, run, shot } = await boot(root, {});
page.setDefaultTimeout(8_000);
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await setToolEnabled(page, 'parallx.budget', true); await wait(2500);
const read = (f, sql) => { const db = new DatabaseSync(f, { readOnly: true }); try { return db.prepare(sql).all().map((x) => ({ ...x })); } finally { db.close(); } };
let live = null; // of the two places seeded, the one the app uses: where Hide was written
const ledger = (sql) => read(live, sql);
const rows = () => page.evaluate(() => [...document.querySelectorAll('.budget-editor li.budget-mt-row')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
const total = () => page.evaluate(() => document.querySelector('.budget-editor .budget-pl-total')?.innerText.replace(/\s+/g, ' ').trim());
const row = (name) => page.locator('.budget-editor li.budget-mt-row', { has: page.locator('.budget-mt-name', { hasText: new RegExp(`^${name}$`) }) });
const menu = () => page.evaluate(() => [...document.querySelectorAll('.context-menu [role^="menuitem"]')].map((e) => e.innerText.trim()).join('|'));
// The mouse itself, at the middle of a thing: a hidden window hardly runs the animations Playwright's own click waits for.
const tap = async (what, o) => { const l = typeof what === 'string' ? page.locator(what) : what; await l.first().waitFor(); const b = await l.first().boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, o); };
const ask = async (name) => { await tap(row(name), { button: 'right' }); await wait(400); return menu(); };
const pick = async (text) => { await tap(page.locator('.context-menu [role^="menuitem"]', { hasText: text })); await wait(900); };
const show = async (v) => { await tap(`.budget-mt .ui-segmented-control [data-value="${v}"]`); await wait(400); };
const undo = async () => { await tap('.px-toast__undo'); await wait(900); };
const f = (form, id) => page.locator(`[data-px-id="budget.${form}.${id}"]`);
const choose = async (form, id, text) => { await tap(f(form, id).locator('button')); await wait(300); await tap(page.locator('[role="option"]', { hasText: new RegExp(`^${text}$`) })); await wait(200); };
const save = async (form) => { await tap(f(form, 'save')); await wait(1000); };

await page.locator('.activity-bar-item[data-icon-id="budget-container"]').first().click(); await run('budget.openAccounts'); await wait(1800); await shot('worth');
const w0 = await rows();
check('one table, largest first, a debt below zero, No Balance last; another year is said', JSON.stringify(w0) === JSON.stringify([`Car Vehicle Oct 14, ${Y - 1} $14,200.00`, 'Checking Checking Jan 2 $5,810.40', `Old Savings Savings Mar 3, ${Y - 1} $100.00`, `Car Loan Loan Dec 1, ${Y - 1} -$8,900.00`, 'Freedom Credit Card No Balance']), w0);
check('Net Worth is their sum, the only total', await total() === 'Net Worth $11,210.40' && await page.evaluate(() => !/assets|liabilities|30 days|from balance|you update/i.test(document.querySelector('.budget-editor').innerText)), await total());
check('a bank account: See Transactions, Edit…, Hide', await ask('Old Savings') === 'See Transactions|Edit…|Hide', await menu());
await pick('Hide'); live = files.find((x) => read(x, "SELECT 1 FROM accounts WHERE id = 'old' AND archived = 1").length);
check('hidden: off the list and out of the total', (await rows()).length === 4 && await total() === 'Net Worth $11,110.40', [await rows(), await total()]);
await show('hidden'); check('under Hidden, with Show Again', (await rows()).join() === 'Old Savings Savings' && await ask('Old Savings') === 'Show Again', await rows());
await pick('Show Again'); await show('worth'); check('shown again', (await rows()).length === 5, await rows());
check('something added by hand: Edit…, Delete', await ask('Car Loan') === 'Edit…|Delete', await menu());
await pick('Delete'); check('deleted, with Undo', (await rows()).length === 4 && !ledger("SELECT id FROM manual_balances WHERE id = 'loan'").length, await rows());
await undo(); check('Undo brings it back', await total() === 'Net Worth $11,210.40', await total());
await ask('Car'); await pick('Edit…');
check('its form is filled in', await f('holdingEditor', 'name').inputValue() === 'Car' && await f('holdingEditor', 'amount').inputValue() === '14200.00' && /Vehicle/.test(await f('holdingEditor', 'kind').innerText()), null);
await f('holdingEditor', 'amount').fill('13000'); await save('holdingEditor');
check('saved; its note is kept', /\$13,000\.00/.test((await rows())[0]) && ledger("SELECT notes FROM manual_balances WHERE id = 'car'")[0]?.notes === 'blue book', await rows());
await tap('.budget-editor [data-px-id="budget.addHolding"]'); await wait(500); await page.keyboard.type('Store Card'); await choose('holdingEditor', 'kind', 'Credit Card'); await f('holdingEditor', 'amount').fill('250'); await shot('form'); await save('holdingEditor');
check('a debt added counts against you', (await rows()).some((t) => /^Store Card Credit Card .*-\$250\.00$/.test(t)) && await total() === 'Net Worth $9,760.40', [await rows(), await total()]);
await ask('Checking'); await pick('Edit…'); await f('accountEditor', 'name').fill('Everyday'); await save('accountEditor');
check('an account renamed', (await rows()).some((t) => /^Everyday Checking/.test(t)) && ledger("SELECT kind_chosen FROM accounts WHERE id = 'chk'")[0]?.kind_chosen === 0, await rows());

await show('goals'); await shot('goals');
const g0 = await rows();
check('goals: name, by, saved of target; no estimate', JSON.stringify(g0) === JSON.stringify([`Japan Trip Jun 1, ${Y + 1} $1,200 of $4,500`, 'Pay Off Car $6,100 of $15,000']) && await page.evaluate(() => !/pace|month|left over/i.test(document.querySelector('.budget-mt').innerText)), g0);
check('its bar is its share', await page.evaluate(() => document.querySelector('.budget-goal-row .budget-ov-fill').style.width.startsWith('26.6')), null);
check('+ adds a goal here', await page.evaluate(() => !!document.querySelector('.budget-editor [data-px-id="budget.addGoal"]') && !document.querySelector('.budget-editor [data-px-id="budget.addHolding"]')), null);
await tap('.budget-editor [data-px-id="budget.addGoal"]'); await wait(500); await page.keyboard.type('New Laptop'); await save('goalEditor');
check('no target: it stays, Target marked', await f('goalEditor', 'target').getAttribute('aria-invalid') === 'true', null);
await f('goalEditor', 'target').fill('1800'); await save('goalEditor');
check('added, nothing saved yet', (await rows()).some((t) => t === 'New Laptop $0 of $1,800'), await rows());
await ask('Japan Trip'); await pick('Edit…'); await f('goalEditor', 'saved-so-far').fill('5000'); await save('goalEditor');
check('past its target: a full bar, not a red one; the note kept', await page.evaluate(() => { const e = document.querySelector('.budget-goal-row .budget-ov-fill'); return e.style.width === '100%' && !e.classList.contains('is-over'); }) && ledger("SELECT notes FROM goals WHERE id = 'trip'")[0]?.notes === 'spring', await rows());
check('a goal: Edit…, Delete', await ask('Pay Off Car') === 'Edit…|Delete', await menu()); await pick('Delete'); await undo();
check('deleted and brought back as it was', ledger("SELECT kind FROM goals WHERE id = 'pay'")[0]?.kind === 'debt', null);
await show('worth'); await ask('Everyday'); await pick('See Transactions'); await wait(1000);
const tx = await page.evaluate(() => [...document.querySelectorAll('.budget-editor [data-tx-id]')].map((e) => e.innerText.replace(/\s+/g, ' ')));
check('See Transactions: that account, every month', tx.length === 1 && /Corner Store/.test(tx[0]), tx);
check('no errors', errors.length === 0, errors);
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : `all ok (${ok})`); process.exit(problems.length ? 1 : 0);
