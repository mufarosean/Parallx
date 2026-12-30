// budget-review-probe.mjs — Budget's Review in the real app (docs/master-list/budget-overview-redesign.md,
// "Review", drawn 2026-12-30, his word: "Build and remember"): one table, one answer a row. The check
// accepts the guess, choosing anything settles the row, Undo brings it back whole, and a category given
// to a merchant is remembered. Run hidden: npm run probes -- budget-review
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { boot, repo } from './mockup-app.mjs';
import { setToolEnabled } from './scene.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : await fs.mkdtemp(path.join(repo, 'test-results', 'probe-'));
const problems = []; let ok = 0;
const check = (name, good, got) => { console.log(`${good ? '  ok ' : ' FAIL'} ${name}${good ? '' : `: ${JSON.stringify(got)?.slice(0, 500)}`}`); if (good) ok++; else problems.push(name); };
const files = [];
for (const n of ['budget', 'parallx.budget']) {
  const at = path.join(root, 'workspace/.parallx/extensions', n); await fs.mkdir(at, { recursive: true }); files.push(path.join(at, 'data.db'));
  const db = new DatabaseSync(files.at(-1)); const dir = path.join(repo, 'ext/budget/db/migrations');
  db.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  for (const f of fss.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) { db.exec(fss.readFileSync(path.join(dir, f), 'utf8')); db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f); }
  db.exec(`DELETE FROM categories; INSERT INTO accounts (id, last_four, kind, display_name) VALUES ('chk', '9821', 'checking', 'Checking'), ('card', '4945', 'credit_card', 'Card');
    INSERT INTO categories (id, name, kind, sort_order) VALUES ('g', 'Groceries', 'expense', 1), ('d', 'Dining', 'expense', 2), ('s', 'Shopping', 'expense', 3), ('p', 'Pay', 'income', 4)`);
  const tx = db.prepare("INSERT INTO transactions (id, merchant, amount_cents, transaction_date, account_id, status, tx_type, tx_type_source, source, category_id, notes, ai_confidence, created_at, updated_at) VALUES (?,?,?,?,?,?,?,'ai','gmail',?,?,'low',?,?)");
  const add = (id, m, c, d, type, cat, notes = null, status = 'review', acc = 'card') => tx.run(id, m, c, d, acc, status, type, cat, notes, `${d}T12:00:00Z`, `${d}T12:00:00Z`);
  add('orig', 'Spotify', 1199, '2026-11-10', 'purchase', 's', null, 'confirmed');
  add('r1', 'Amazon Marketplace', 3120, '2026-11-28', 'purchase', 's'); add('r2', 'SQ *RIVERSIDE', 1800, '2026-11-27', 'purchase', null);
  add('r3', 'Jordan Blake', 6000, '2026-11-26', 'transfer', null, '[cross-check: tx_type=transfer, merchant=Jordan Blake, amount=60.00, payee looks external]', 'review', 'chk');
  add('r4', 'Spotify', 1199, '2026-11-11', 'purchase', 's', '[possible duplicate of orig]'); add('r5', 'Refund Co', 2500, '2026-11-09', 'purchase', null);
  db.close();
}
await fs.mkdir(path.join(root, 'app/data'), { recursive: true });
await fs.symlink(path.join(repo, 'ext'), path.join(root, 'app/ext'), 'junction').catch(() => {});
const { app, page, wait, run, shot } = await boot(root, {});
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
await setToolEnabled(page, 'parallx.budget', true); await wait(2500);
const ledger = (sql, ...p) => { for (const f of files) { const db = new DatabaseSync(f, { readOnly: true }); try { const r = db.prepare(sql).all(...p); if (r.length) return r; } finally { db.close(); } } return []; };
const row = (id) => ({ ...ledger('SELECT * FROM transactions WHERE id = ?', id)[0] });
const rows = () => page.evaluate(() => [...document.querySelectorAll('.budget-editor li.budget-rv-row')].map((e) => [...e.children].map((c) => c.innerText.trim()).filter(Boolean).join(' | ')));
const click = async (id) => { await page.click(`.budget-editor [data-px-id="${id}"]`); await wait(700); };
const pick = async (text) => { await page.locator('.context-menu [role^="menuitem"]', { hasText: new RegExp(`^${text}$`) }).click(); await wait(900); };
const undo = async () => { await page.click('.px-toast__undo'); await wait(1000); };
const toast = () => page.evaluate(() => document.querySelector('.px-toast')?.innerText.replace(/\s+/g, ' ').trim() ?? null);
const held = () => page.evaluate(() => document.activeElement?.closest('li')?.dataset.txId ?? null);
const badge = () => page.evaluate(() => [...document.querySelectorAll('.budget-nav-count')].find((e) => !e.hidden)?.textContent ?? '');

await page.locator('.activity-bar-item[data-icon-id="budget-container"]').first().click(); await run('budget.openReviewQueue'); await wait(1800); await shot('review');
const first = await rows();
check('one table, newest first: date, merchant, the guess or Choose…, account, amount', JSON.stringify(first) === JSON.stringify(['Nov 28 | Amazon Marketplace | Shopping | Card | $31.20', 'Nov 27 | SQ *RIVERSIDE | Choose… | Card | $18.00', 'Nov 26 | Jordan Blake | Transfer | Checking | $60.00', 'Nov 11 | Spotify | Duplicate | Card | $11.99', 'Nov 9 | Refund Co | Choose… | Card | $25.00']), first);
check('only a row with a guess has a check', await page.evaluate(() => [...document.querySelectorAll('.budget-rv-row [data-part="accept"]')].map((b) => b.closest('li').dataset.txId).join()) === 'r1,r3,r4', null);
check('nothing else on the page: no card, switch, explanation, Confirm or Skip', await page.evaluate(() => !/why it is|confirm|skip|remember| of 5|not sure/i.test(document.querySelector('.budget-editor').innerText)), null);
const was1 = row('r1');
await click('budget.review.accept.r1');
check('the check accepts the guess: the row leaves, saved in Shopping, the count follows', (await rows()).length === 4 && row('r1').status === 'confirmed' && row('r1').category_id === 's' && await badge() === '4', [await rows(), await badge()]);
check('it says what was done, with Undo', /^Amazon Marketplace: Shopping.*Undo/.test(await toast() ?? ''), await toast());
check('the keys go to the row that took its place', await held() === 'r2', await held());
check('and the merchant is remembered', ledger("SELECT category_id FROM categorization_rules WHERE pattern = 'Amazon Marketplace' AND active = 1")[0]?.category_id === 's', null);
await undo();
check('Undo brings it back as it was, and forgets the rule', (await rows()).length === 5 && JSON.stringify(row('r1')) === JSON.stringify(was1) && !ledger("SELECT id FROM categorization_rules WHERE pattern = 'Amazon Marketplace'").length, row('r1'));
await click('budget.review.category.r2'); await shot('menu');
const menu = await page.evaluate(() => [...document.querySelectorAll('.context-menu [role^="menuitem"]')].map((e) => e.innerText.trim()));
check('the list: his categories, then income, Transfer, and Don’t Count It', menu.join('|') === 'Groceries|Dining|Shopping|Pay|Transfer|Don’t Count It', menu);
await pick('Dining'); await shot('undo');
check('choosing settles the row at once and remembers it', !(await rows()).some((t) => /RIVERSIDE/.test(t)) && row('r2').status === 'confirmed' && row('r2').category_id === 'd' && ledger("SELECT category_id FROM categorization_rules WHERE pattern = 'SQ *RIVERSIDE'")[0]?.category_id === 'd', row('r2'));
await click('budget.review.accept.r1');
check('a row brought back by Undo can be answered again', row('r1').status === 'confirmed' && !(await rows()).some((t) => /Amazon/.test(t)), row('r1'));
await click('budget.review.accept.r4');
check('a duplicate accepted is hidden, the first one stays', row('r4').status === 'hidden' && row('orig').status === 'confirmed', row('r4'));
await click('budget.review.category.r5'); await pick('Pay');
check('said to be income: money in', row('r5').status === 'confirmed' && row('r5').tx_type === 'deposit' && row('r5').amount_cents === -2500, row('r5'));
await page.focus('.budget-editor [data-px-id="budget.review.merchant.r3"]'); await page.keyboard.press('Enter'); await wait(900);
check('the merchant opens the transaction', await page.evaluate(() => !!document.querySelector('[data-px-surface="budget.txEditor"]')), null);
await page.keyboard.press('Escape'); await wait(500);
await click('budget.review.category.r3'); await pick('Don’t Count It');
check('not counted: hidden; the page says it is empty, the count gone', row('r3').status === 'hidden' && (await rows()).length === 0 && /Nothing to review\./.test(await page.evaluate(() => document.querySelector('.budget-editor').innerText)) && await badge() === '', [row('r3').status, await badge()]);
await shot('empty');
check('no errors', errors.length === 0, errors);
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : `all ok (${ok})`); process.exit(problems.length ? 1 : 0);
