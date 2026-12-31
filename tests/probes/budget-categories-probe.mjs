// budget-categories-probe.mjs — Budget's Categories in the real app (docs/master-list/budget-overview-redesign.md,
// drawn 2026-12-31, his word: "Build Categories"): one table of names, colors and kinds, the hidden ones, a row's
// menu, the form with its row of colors. Run hidden: npm run probes -- budget-categories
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
  db.exec(`DELETE FROM categories; INSERT INTO categories (id, name, color, kind, sort_order, icon) VALUES ('g', 'Groceries', '#5cb87a', 'expense', 1, 'shopping-cart'), ('d', 'Dining', '#123456', 'expense', 2, 'utensils'), ('p', 'Pay', '#98a2b3', 'income', 3, 'x'), ('o', 'Old', NULL, 'expense', 4, 'x'); UPDATE categories SET archived = 1 WHERE id = 'o';
    INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, category_id, source, created_at, updated_at) VALUES ('t1', 'Thai Basil', 1200, '${Y - 1}-02-10', 'confirmed', 'purchase', 'd', 'manual', '', ''), ('t2', 'Costco', 1200, '${Y - 1}-02-10', 'confirmed', 'purchase', 'g', 'manual', '', '')`);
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

await page.locator('.activity-bar-item[data-icon-id="budget-container"]').first().click(); await run('budget.openCategories'); await wait(1800); await shot('categories');
const dots = () => page.evaluate(() => [...document.querySelectorAll('.budget-editor li .budget-dot')].map((e) => getComputedStyle(e).backgroundColor).join('|'));
const color = (word) => page.locator(`[data-px-id="budget.categoryEditor.color"] [aria-label="${word}"], .budget-drawer .ui-choice-grid [aria-label="${word}"]`);
const chosen = () => page.evaluate(() => document.querySelector('.budget-drawer .ui-choice-grid [aria-checked="true"]')?.getAttribute('aria-label'));
check('one table: name and kind, each with its color', (await rows()).join('|') === 'Dining Expense|Groceries Expense|Pay Income' && await dots() === 'rgb(18, 52, 86)|rgb(92, 184, 122)|rgb(152, 162, 179)', [await rows(), await dots()]);
check('no budget, count, box or button in it', await page.evaluate(() => !/budget|transactions/i.test(document.querySelector('.budget-mt').innerText) && !document.querySelector('.budget-mt li :is(input, .px-btn, .ui-dropdown)')), null);
check('a row: See Transactions, Edit…, Hide', await ask('Dining') === 'See Transactions|Edit…|Hide', await menu());
await pick('Hide'); live = files.find((x) => read(x, "SELECT 1 FROM categories WHERE id = 'd' AND archived = 1").length);
check('hidden: it leaves', (await rows()).join('|') === 'Groceries Expense|Pay Income' && !!live, await rows());
await undo(); check('Undo brings it back', (await rows()).length === 3, await rows());
await show('hidden'); check('Hidden, with Show Again', (await rows()).join() === 'Old Expense' && await ask('Old') === 'Show Again', await rows());
await pick('Show Again'); check('then nothing is hidden', /Nothing is hidden\./.test(await page.evaluate(() => document.querySelector('.budget-mt').innerText)), null);
await show('active'); check('shown again', (await rows()).length === 4, await rows());

await ask('Dining'); await pick('Edit…'); await wait(300); await shot('edit');
check('the form, filled in; a color of its own is kept to choose', await f('categoryEditor', 'name').inputValue() === 'Dining' && await chosen() === 'Its Own Color', await chosen());
check('its word chooses nothing: only a circle does', await (async () => { await tap('.budget-drawer .budget-field:last-child .budget-field-label'); return await chosen() === 'Its Own Color'; })(), await chosen());
await f('categoryEditor', 'name').fill('Eating Out'); await tap(color('Orange')); await save('categoryEditor');
const d = ledger("SELECT name, color, kind, icon, sort_order FROM categories WHERE id = 'd'")[0];
check('renamed and recolored; the rest of it as it was', d.name === 'Eating Out' && d.color === '#e8924a' && d.icon === 'utensils' && d.sort_order === 2 && (await rows()).includes('Eating Out Expense'), d);
await tap('.budget-editor [data-px-id="budget.addCategory"]'); await wait(500); await save('categoryEditor');
check('no name: it stays, Name marked', await f('categoryEditor', 'name').getAttribute('aria-invalid') === 'true', null);
const oneLine = await page.evaluate(() => { const t = [...document.querySelectorAll('.budget-drawer .ui-choice-grid__tile')].map((e) => e.getBoundingClientRect().top); return t.length === 11 && new Set(t).size === 1; });
check('eleven colors on one line', oneLine, null);
await f('categoryEditor', 'name').fill('groceries'); await save('categoryEditor');
check('a name already used says so and is not added', await page.evaluate(() => !!document.querySelector('.budget-drawer') && /already a category named/.test(document.body.innerText)) && ledger('SELECT COUNT(*) AS n FROM categories')[0].n === 4, null);
await f('categoryEditor', 'name').fill('Pets'); await color('Green').focus(); await page.keyboard.press('ArrowRight'); await wait(200); await shot('form');
check('the colors by the arrow keys', await chosen() === 'Teal', await chosen()); await save('categoryEditor');
check('added, last in the order the Overview and Plan use', JSON.stringify(ledger("SELECT color, kind, sort_order FROM categories WHERE name = 'Pets'")[0]) === JSON.stringify({ color: '#5bb5bf', kind: 'expense', sort_order: 14 }), ledger("SELECT * FROM categories WHERE name = 'Pets'"));
await ask('Eating Out'); await pick('See Transactions'); await wait(1000);
const tx = await page.evaluate(() => [...document.querySelectorAll('.budget-editor [data-tx-id]')].map((e) => e.innerText.replace(/\s+/g, ' ')));
check('See Transactions: that category, in every month', tx.length === 1 && /Thai Basil/.test(tx[0]), tx);
check('no errors', errors.length === 0, errors);
await app.close();
console.log(problems.length ? `${problems.length} FAILED` : `all ok (${ok})`); process.exit(problems.length ? 1 : 0);
