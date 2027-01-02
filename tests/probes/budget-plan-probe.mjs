// budget-plan-probe.mjs — Budget's Plan in the real app (docs/master-list/budget-overview-redesign.md,
// "Plan", drawn and picked 2026-12-30: "build Plan as drawn"): each view has one job.
//   Budgets: an amount is pressed and typed over in place; it holds from that month on, earlier months
//   stay, the total and the Overview follow. Bills: a table by due date, no subscription. Trends: where
//   the money went, by category or merchant. Reconcile: only the days that differ from the bank.
// Run hidden: npm run probes -- budget-plan
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { boot, repo } from './mockup-app.mjs';
import { setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = []; let ok = 0;
const check = (name, good, got) => { console.log(`${good ? '  ok ' : ' FAIL'} ${name}${good ? '' : `: ${JSON.stringify(got)?.slice(0, 500)}`}`); if (good) ok++; else problems.push(name); };
const NOW = new Date();
const day = (off, d) => { const m = new Date(NOW.getFullYear(), NOW.getMonth() + off, 1); return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
const ext = path.join(root, 'workspace/.parallx/extensions');
for (const n of ['budget', 'parallx.budget']) {
  await fs.mkdir(path.join(ext, n), { recursive: true });
  const db = new DatabaseSync(path.join(ext, n, 'data.db')); const dir = path.join(repo, 'ext/budget/db/migrations');
  db.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  for (const f of fss.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) { db.exec(fss.readFileSync(path.join(dir, f), 'utf8')); db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f); }
  db.exec(`DELETE FROM categories; INSERT INTO accounts (id, last_four, kind, display_name) VALUES ('chk', '9821', 'checking', 'Checking'), ('sav', '6307', 'savings', 'Savings'), ('card', '4945', 'credit_card', 'Card');
    INSERT INTO categories (id, name, kind, monthly_limit_cents, sort_order, color) VALUES ('g', 'Groceries', 'expense', 65000, 1, '#5b9e7a'), ('d', 'Dining', 'expense', 30000, 2, '#d08a4e'), ('u', 'Utilities', 'expense', NULL, 3, '#5a8fc0')`);
  let k = 0; const tx = db.prepare("INSERT INTO transactions (id, merchant, amount_cents, transaction_date, account_id, status, tx_type, source, category_id, created_at, updated_at) VALUES (?,?,?,?,?,'confirmed','purchase','manual',?,?,?)");
  const buy = (m, c, date, cat, acc = 'card') => tx.run(`t${k++}`, m, c, date, acc, cat, `${date}T12:00:00Z`, `${date}T12:00:00Z`);
  for (let o = -5; o <= 0; o++) { buy('Kroger', 40000, day(o, 1), 'g'); buy('Thai Basil', 12000, day(o, 1), 'd'); buy('Netflix.com', 1549, day(o, 1), null); if (o < 0) buy('Duke Energy', 12000 + o * 200, day(o, 7), 'u', 'chk'); }
  const bill = db.prepare("INSERT INTO recurring_series (id, merchant_pattern, category_id, cadence, avg_amount_cents, next_due_date) VALUES (?,?,?,?,?,?)");
  bill.run('b1', 'Duke Energy', 'u', 'monthly', 11940, day(1, 7)); bill.run('b2', 'State Farm', null, 'quarterly', 35500, day(1, 4)); bill.run('b3', 'Netflix.com', null, 'monthly', 1549, day(1, 1));
  // The bank's summaries: one day with a withdrawal the ledger lacks, one that matches.
  const said = db.prepare("INSERT INTO email_imports (gmail_message_id, received_at, raw_subject, is_transaction, is_balance, classifier_model) VALUES (?,?,'Your daily summary',0,1,'rule:daily_summary')"), read = db.prepare("INSERT INTO bank_readings (gmail_message_id, rule, reading, received_at) VALUES (?,'daily_summary',?,?)");
  const summary = (id, date, cents) => { const at = `${date}T23:00:00.000Z`; said.run(id, at); read.run(id, JSON.stringify({ rule: 'daily_summary', kind: 'summary', account: '9821', date, eodCents: 0, outCents: cents, inCents: 0, lines: cents ? [{ dir: 'out', label: 'Withdrawal', cents }] : [] }), at); };
  summary('s1', day(-1, 20), 7499); summary('s2', day(-1, 21), 0);
  db.close();
}
await fs.mkdir(path.join(root, 'app/data'), { recursive: true });
await fs.symlink(path.join(repo, 'ext'), path.join(root, 'app/ext'), 'junction').catch(() => {});
const { app, page, wait, run, shot } = await boot(root, {});
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await setToolEnabled(page, 'parallx.budget', true); await wait(2500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('.budget-plan-view .budget-pl-rows > li')].map((e) => [...e.children].map((c) => c.innerText.trim()).filter(Boolean).join(' | ')));
const total = () => page.evaluate(() => document.querySelector('.budget-pl-total')?.innerText.replace(/\s+/g, ' ').trim());
const press = async (id) => { await page.click(`.budget-plan-view [data-px-id="${id}"]`); await wait(500); };
const pick = async (name) => { await page.locator('.budget-editor .ui-segmented-control button', { hasText: new RegExp(`^${name}$`) }).first().click(); await wait(900); };
const page$ = (re) => page.evaluate((re) => (document.querySelector('.budget-editor')?.innerText ?? '').match(new RegExp(re, 'i'))?.[0] ?? null, re);

// ── Budgets ──
await run('budget.openBudgets'); await wait(1500); await shot('budgets');
check('Budgets: each category and its budget, one never set at its average, and the total', JSON.stringify(await rows()) === JSON.stringify(['Groceries | $650', 'Dining | $300', 'Utilities | $120']) && await total() === 'Total $1,070', [await rows(), await total()]);
check('and nothing else: no left to spend, income, suggestion, copy or cents', await page$('left|income|goal|use \\$|copy|plan (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\\$[\\d,]+\\.\\d\\d') === null, await page$('left|income|goal|use|copy|\\.\\d\\d'));
await press('budget.plan.amount.d'); await page.keyboard.type('350'); await shot('editing');
await page.keyboard.press('Escape'); await wait(500);
check('Escape keeps the old amount, the keys back on it', (await rows())[1] === 'Dining | $300' && await page.evaluate(() => document.activeElement?.getAttribute('data-px-id')) === 'budget.plan.amount.d', await rows());
await page.keyboard.press('Enter'); await wait(400); await page.keyboard.type('350'); await page.keyboard.press('Enter'); await wait(900);
check('opened by the keys, typed over, Enter: $350, and the total follows', (await rows())[1] === 'Dining | $350' && await total() === 'Total $1,120', [await rows(), await total()]);
check('the keys stay on the amount', await page.evaluate(() => document.activeElement?.getAttribute('data-px-id')) === 'budget.plan.amount.d', null);
await press('budget.plan.amount.g'); await page.keyboard.type('1200'); await page.mouse.click(900, 130); await wait(900);
check('clicking away saves too: $1,200', (await rows())[0] === 'Groceries | $1,200', await rows());
await press('budget.month.next');
check('next month has the new budgets', JSON.stringify((await rows()).slice(0, 2)) === JSON.stringify(['Groceries | $1,200', 'Dining | $350']), await rows());
await press('budget.month.prev'); await press('budget.month.prev');
check('last month keeps the old ones', JSON.stringify((await rows()).slice(0, 2)) === JSON.stringify(['Groceries | $650', 'Dining | $300']), await rows());

// ── Bills ──
await pick('Bills'); await shot('bills');
const bills = await rows();
check('Bills: soonest due first, merchant, category, how often, amount; Netflix is on Subscriptions, not here', bills.length === 2 && /State Farm \| No Category \| Quarterly \| \$355\.00$/.test(bills[0]) && /Duke Energy \| Utilities \| Monthly \| \$119\.40$/.test(bills[1]), bills);
await press('budget.bills.sort.merchant');
check('its headings sort', /Duke Energy/.test((await rows())[0]), await rows());
// ── Trends ──
await pick('Trends'); await shot('trends');
const byCat = await rows(); await pick('Merchants'); const byShop = await rows(); await pick('12 Months'); const year = await rows();
check('Trends: by category, by merchant, and over more months', byCat[0] === 'Groceries | $1,200' && byShop[0] === 'Kroger | $1,200' && byShop.length === 4 && year[0] === 'Kroger | $2,400', { byCat, byShop, year });
// ── Reconcile ──
await pick('Reconcile'); await shot('reconcile');
const days = await rows();
check('Reconcile: only the day that differs, the bank, what is recorded, the difference', days.length === 1 && /74\.99 \| \$0\.00 \| \$74\.99$/.test(days[0]), days);
await pick('Savings');
check('an account with nothing to show says so', (await rows()).length === 0 && !!(await page$('No daily summary from the bank yet\\.')), await page$('.{0,60}summary.{0,40}'));
// ── The same budget everywhere ──
await run('budget.openDashboard'); await wait(1500);
check('the Overview has the new budgets', /Dining\s+\$120\s+of \$350/.test(await page.evaluate(() => document.querySelector('.budget-editor')?.innerText ?? '')), await page$('Dining[^]{0,40}'));
await run('budget.openCategories'); await wait(1500);
// Budgets are set in Plan only (2026-12-31): Categories has names, colors and kinds.
const cats = await page.evaluate(() => [...document.querySelectorAll('.budget-cat-row')].map((n) => n.innerText.replace(/\s+/g, ' ').trim()));
check('Categories names Dining and holds no budget of its own', cats.some((c) => /^Dining\b/.test(c)) && !cats.some((c) => c.includes('$')), cats);
check('no errors', errors.length === 0, errors);
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : `all ok (${ok})`); process.exit(problems.length ? 1 : 0);
