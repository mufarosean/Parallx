// budget-rules-probe.mjs — Budget's Merchants and Rules in the real app (docs/master-list/budget-overview-redesign.md,
// drawn 2026-12-31, his word: "Build with search"): one table of rules, the merchants with none, the rules turned off;
// a row's menu, the form and what it would change, Undo, the search. Run hidden: npm run probes -- budget-rules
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
  db.exec(`DELETE FROM categories; INSERT INTO categories (id, name, kind, sort_order) VALUES ('g', 'Groceries', 'expense', 1), ('d', 'Dining', 'expense', 2), ('h', 'Health', 'expense', 3), ('p', 'Pay', 'income', 4);
    INSERT INTO categorization_rules (id, pattern, match_type, category_id, priority, auto_created, active, hits) VALUES ('costco', 'Costco', 'exact', 'g', 50, 1, 1, 7), ('uber', 'Uber Eats', 'contains', 'd', 100, 0, 1, 2), ('target', 'Target', 'exact', 'g', 50, 1, 0, 0)`);
  let k = 0; const tx = db.prepare("INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, category_id, categorization_source, matched_rule_id, source, created_at, updated_at) VALUES (?, ?, 1200, ?, 'confirmed', 'purchase', ?, ?, ?, 'manual', '', '')");
  const add = (m, c, source, rule = null) => tx.run(`t${k++}`, m, `${Y - 1}-0${1 + (k % 9)}-10`, c, source, rule);
  add('Costco', 'g', 'rule', 'costco'); add('Costco', 'g', 'rule', 'costco'); add('Thai Basil', 'd', 'ai'); add('Thai Basil', 'd', 'ai'); add('Steam', 'h', 'ai'); add('Walgreens 0042', 'g', 'ai'); add('Walgreens 77', 'g', 'ai'); add('Walgreens 5', 'g', 'manual');
  db.close();
}
await fs.mkdir(path.join(root, 'app/data'), { recursive: true });
await fs.symlink(path.join(repo, 'ext'), path.join(root, 'app/ext'), 'junction').catch(() => {});
const { app, page, wait, run, shot } = await boot(root, {});
page.setDefaultTimeout(8_000);
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await setToolEnabled(page, 'parallx.budget', true); await wait(2500);
const read = (f, sql) => { const db = new DatabaseSync(f, { readOnly: true }); try { return db.prepare(sql).all().map((x) => ({ ...x })); } finally { db.close(); } };
let live = null; // of the two places seeded, the one the app uses: where Turn Off was written
const ledger = (sql) => read(live, sql);
const rows = () => page.evaluate(() => [...document.querySelectorAll('.budget-editor li.budget-mt-row')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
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

await page.locator('.activity-bar-item[data-icon-id="budget-container"]').first().click(); await run('budget.openRules'); await wait(1800); await shot('rules');
const past = () => page.evaluate(() => { const e = document.querySelector('.budget-rule-past'); return e && !e.hidden ? e.innerText.trim() : null; });
check('one table: merchant, category, made by', JSON.stringify(await rows()) === JSON.stringify(['Costco Groceries Learned', 'Uber Eats Dining You']), await rows());
check('no explanation, count or button in it', await page.evaluate(() => !/the AI|used|times|exactly|contains/i.test(document.querySelector('.budget-editor').innerText) && !document.querySelector('.budget-mt li .px-btn')), null);
check('a rule: See Transactions, Edit…, Turn Off, Delete', await ask('Costco') === 'See Transactions|Edit…|Turn Off|Delete', await menu());
await pick('Turn Off'); live = files.find((x) => read(x, "SELECT 1 FROM categorization_rules WHERE id = 'costco' AND active = 0").length);
check('turned off: it leaves', (await rows()).join() === 'Uber Eats Dining You' && !!live, await rows());
await show('off'); check('it is under Off, with Turn On', (await rows()).join('|') === 'Costco Groceries Learned|Target Groceries Learned' && await ask('Costco') === 'See Transactions|Edit…|Turn On|Delete', await rows());
await pick('Turn On'); await show('rules'); check('on again', (await rows()).length === 2, await rows());
await ask('Costco'); await pick('Delete'); check('deleted, with Undo', (await rows()).length === 1 && !ledger("SELECT 1 FROM categorization_rules WHERE id = 'costco'").length, await rows());
await undo();
check('Undo brings it back whole, and what it had sorted', (await rows()).length === 2 && ledger("SELECT hits FROM categorization_rules WHERE id = 'costco'")[0]?.hits === 7 && ledger("SELECT COUNT(*) AS n FROM transactions WHERE matched_rule_id = 'costco'")[0].n === 2, await rows());

await show('none'); await shot('none');
check('No Rule: the merchants the AI sorted that no rule covers', (await rows()).join('|') === 'Steam Health|Thai Basil Dining|Walgreens 0042 Groceries|Walgreens 77 Groceries', await rows());
check('there: See Transactions, Make a Rule…', await ask('Thai Basil') === 'See Transactions|Make a Rule…', await menu());
await pick('Make a Rule…'); await wait(400);
check('the form, filled in; nothing past to change, so no switch', await f('ruleEditor', 'merchant').inputValue() === 'Thai Basil' && /Exactly/.test(await f('ruleEditor', 'match').innerText()) && /Dining/.test(await f('ruleEditor', 'category').innerText()) && await past() === null, await past());
await save('ruleEditor'); check('it has a rule now', (await rows()).length === 3 && ledger("SELECT auto_created, priority FROM categorization_rules WHERE pattern = 'Thai Basil'")[0]?.priority === 100, await rows());

await tap('.budget-editor [data-px-id="budget.addRule"]'); await wait(500); await page.keyboard.type('Walgreens'); await save('ruleEditor');
check('no category: it stays, the keys on Category', await page.evaluate(() => !!document.querySelector('.budget-drawer') && !!document.activeElement.closest('[data-px-id="budget.ruleEditor.category"]')), null);
await choose('ruleEditor', 'category', 'Health'); await wait(700); await shot('form');
check('it says how many past purchases it would change; one set by hand is not one', await past() === 'Change 2 past purchases too', await past());
check('off until turned on; only what is spent can be chosen', await page.evaluate(() => document.querySelector('.budget-rule-past [role="switch"]').getAttribute('aria-checked') === 'false'), null);
await tap('.budget-rule-past [role="switch"]'); await save('ruleEditor');
check('saved: the two moved, the one set by hand stayed', JSON.stringify(ledger("SELECT category_id AS c, COUNT(*) AS n FROM transactions WHERE merchant LIKE 'Walgreens%' GROUP BY 1 ORDER BY 1")) === JSON.stringify([{ c: 'g', n: 1 }, { c: 'h', n: 2 }]), ledger("SELECT merchant, category_id FROM transactions"));
await show('rules'); await ask('Costco'); await pick('Edit…'); await choose('ruleEditor', 'category', 'Dining'); await wait(600);
check('editing: its two past purchases are offered', await past() === 'Change 2 past purchases too', await past()); await save('ruleEditor');
check('one you edit is yours; the past ones left alone', (await rows()).includes('Costco Dining You') && ledger("SELECT COUNT(*) AS n FROM transactions WHERE merchant = 'Costco' AND category_id = 'g'")[0].n === 2, await rows());

await tap('.budget-editor [data-px-id="budget.rules.search"]'); await wait(300); await page.keyboard.type('din'); await wait(400);
check('search looks at merchants and categories', (await rows()).join('|') === 'Costco Dining You|Thai Basil Dining You|Uber Eats Dining You', await rows());
await page.keyboard.type('zz'); await wait(300); check('nothing found says so', /Nothing matches\./.test(await page.evaluate(() => document.querySelector('.budget-mt').innerText)), null);
await page.keyboard.press('Escape'); await wait(400);
check('Escape clears it, the keys back on the icon', (await rows()).length === 4 && await page.evaluate(() => document.activeElement?.getAttribute('data-px-id')) === 'budget.rules.search', await rows());
await ask('Costco'); await pick('See Transactions'); await wait(1000);
const tx = await page.evaluate(() => [...document.querySelectorAll('.budget-editor [data-tx-id]')].map((e) => e.innerText.replace(/\s+/g, ' ')));
check('See Transactions: every one, in every month', tx.length === 2 && tx.every((t) => /Costco/.test(t)), tx);
check('no errors', errors.length === 0, errors);
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : `all ok (${ok})`); process.exit(problems.length ? 1 : 0);
