// Budget's AI tools over the real schema: a call changes only what it names,
// what it cannot read is refused and changes nothing, and the answer says
// what the ledger now holds. The tools run on Budget's own migrations in an
// in-memory database, through main.js, so the rules and the zone are its own.
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { __testables } from '../../ext/budget/main.js';
// @ts-expect-error plain JS module
import { budgetToolDefs, registerBudgetTools } from '../../ext/budget/ai-tool-defs.js';

const T = __testables.budgetTools;
let sdb: any;

const all = (sql: string, ...p: unknown[]) => sdb.prepare(sql).all(...p).map((r: any) => ({ ...r }));
const one = (sql: string, ...p: unknown[]) => all(sql, ...p)[0];
const addTx = (id: string, merchant: string | null, cents: number, over: Record<string, unknown> = {}) => {
  const r: Record<string, unknown> = { id, merchant, amount_cents: cents, transaction_date: '2026-12-05', status: 'confirmed', tx_type: 'purchase', category_id: 'din', ...over };
  sdb.prepare(`INSERT INTO transactions (${Object.keys(r).join(',')}) VALUES (${Object.keys(r).map(() => '?').join(',')})`).run(...Object.values(r) as any[]);
};
/** Everything the tools can write, to show a refused call wrote nothing. */
const ledger = () => JSON.stringify(['transactions', 'categories', 'categorization_rules', 'budgets', 'pending_review', 'transactions_trash', 'sync_state'].map((t) => all(`SELECT * FROM ${t} ORDER BY 1`)));

async function run(name: string, args: Record<string, unknown> = {}, room = 0) {
  const r = await T[name](args, room);
  expect(r.isError, r.content).toBe(false);
  return JSON.parse(r.content);
}
async function refused(name: string, args: Record<string, unknown>, why: RegExp) {
  const before = ledger();
  const r = await T[name](args);
  expect(r.isError, r.content).toBe(true);
  expect(r.content).toMatch(why);
  expect(ledger()).toBe(before);
}

beforeEach(() => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  sdb = new DatabaseSync(':memory:');
  const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
  const cat = sdb.prepare('INSERT INTO categories (id, name, kind, sort_order) VALUES (?,?,?,?)');
  cat.run('din', 'Dining', 'expense', 1); cat.run('gro', 'Groceries', 'expense', 2); cat.run('tra', 'Travel', 'expense', 3); cat.run('pay', 'Paycheck', 'income', 1);
  addTx('t', 'Cafe', 4500);
  __testables.__setDbBridge({
    run: async (q: string, p: any[] = []) => { sdb.prepare(q).run(...p); return {}; },
    get: async (q: string, p: any[] = []) => ({ row: sdb.prepare(q).get(...p) }),
    all: async (q: string, p: any[] = []) => ({ rows: sdb.prepare(q).all(...p) }),
  });
});

describe('amounts', () => {
  it('null and "" leave the amount; what is not a number is refused with the other changes', async () => {
    for (const amount of [null, '']) {
      const r = await run('updateTransaction', { id: 't', merchant: `Costco ${amount}`, amount });
      expect(Object.keys(r.changed)).toEqual(['merchant']);
      expect(one(`SELECT amount_cents AS c FROM transactions WHERE id='t'`).c).toBe(4500);
    }
    await refused('updateTransaction', { id: 't', notes: 'n', amount: '$45.00' }, /amount could not be read.*Nothing was changed/);
  });

  it('no read shows cents, so the amount read is the amount to send back', async () => {
    addTx('r', 'Cafe', 1234, { status: 'review' });
    await run('deleteTransaction', { id: 'r' });
    addTx('r2', 'Cafe', 1234, { status: 'review' });
    for (const [name, args] of [['queryTransactions', {}], ['search', {}], ['getTransaction', { id: 't' }], ['listPendingReview', {}], ['listTrash', {}], ['summary', {}]] as const) {
      const r = await T[name](args);
      expect(r.isError, name).toBe(false);
      expect(r.content, name).not.toMatch(/cents/);
    }
    const { transactions: [row] } = await run('search', { query: 'cafe' });
    expect(row).toMatchObject({ amount: 45, direction: 'money out' });
    const same = await run('updateTransaction', { id: 't', amount: row.amount });
    expect(same.message).toContain('Nothing changed');
    expect(same.changed).toEqual({});
  });

  it('income stays negative and a transfer keeps its side, whichever sign is sent; before and after are told', async () => {
    addTx('inc', 'Payroll', -300000, { tx_type: 'deposit', category_id: 'pay' });
    addTx('mov', 'Savings', -25000, { tx_type: 'transfer', category_id: null });
    expect((await run('updateTransaction', { id: 'inc', amount: 3100 })).changed).toEqual({ amount: { from: -3000, to: -3100 } });
    expect((await run('updateTransaction', { id: 'mov', amount: 300 })).changed).toEqual({ amount: { from: -250, to: -300 } });
    expect((await run('updateTransaction', { id: 't', tx_type: 'deposit' })).changed).toEqual({ tx_type: { from: 'purchase', to: 'deposit' }, amount: { from: 45, to: -45 } });
    expect((await run('updateTransaction', { id: 't', tx_type: 'purchase', amount: -12 })).transaction).toMatchObject({ amount: -12, direction: 'money in (a refund)' });
    expect(one(`SELECT tx_type_source AS s FROM transactions WHERE id='t'`).s).toBe('manual');
  });
});

describe('income an import left positive', () => {
  const cents = (id: string) => one('SELECT amount_cents AS c FROM transactions WHERE id = ?', id).c;
  beforeEach(() => addTx('dep', 'Zelle', 50000, { tx_type: 'deposit', category_id: null, status: 'review' }));

  it('is put right when the row is confirmed, by either tool, and the answer says so', async () => {
    const r = await run('resolveReview', { id: 'dep' });
    expect(r).toMatchObject({ changed: { amount: { from: 500, to: -500 } }, transaction: { amount: -500, direction: 'money in' }, sign: expect.stringContaining('The sign was put right') });
    addTx('dep2', 'Zelle', 20000, { tx_type: 'deposit', category_id: null, status: 'review' });
    expect((await run('updateTransaction', { id: 'dep2', status: 'confirmed' })).sign).toContain('-200');
    expect([cents('dep'), cents('dep2')]).toEqual([-50000, -20000]);
    expect((await run('summary', { from: '2026-12-01', to: '2026-12-31' })).income).toBe(700);
  });

  it('confirmed as a purchase it is money out, its sign untouched', async () => {
    const r = await run('resolveReview', { id: 'dep', tx_type: 'purchase' });
    expect(r.sign).toBeUndefined();
    expect(cents('dep')).toBe(50000);
  });

  it('one already confirmed is named for checking, in no total, and naming its type again puts it right', async () => {
    sdb.exec(`UPDATE transactions SET status = 'confirmed' WHERE id = 'dep'`);
    addTx('pay', 'Payroll', -300000, { tx_type: 'deposit', category_id: 'pay' });
    const before = ledger();
    const s = await run('summary', { from: '2026-12-01', to: '2026-12-31' });
    expect(s).toMatchObject({ income: 3000, spend: 45, needs_checking: { count: 1, amount: 500, ids: ['dep'] } });
    expect((await run('queryTransactions', { txType: 'deposit', merchant: 'zelle' })).transactions[0].direction).toMatch(/needs checking/);
    expect(ledger()).toBe(before);
    // A change to something else leaves the sign for him to settle.
    expect((await run('updateTransaction', { id: 'dep', notes: 'n' })).changed.amount).toBeUndefined();
    expect((await run('updateTransaction', { id: 'dep', tx_type: 'deposit' })).changed).toEqual({ amount: { from: 500, to: -500 } });
    expect((await run('summary', { from: '2026-12-01', to: '2026-12-31' })).needs_checking).toBeUndefined();
  });
});

describe('updateTransaction', () => {
  it('changes only the fields sent, keeps the import marks in the note, and answers with the stored row', async () => {
    sdb.exec(`UPDATE transactions SET notes='old [read by the model: no rule for this email]' WHERE id='t'`);
    const before = one(`SELECT * FROM transactions WHERE id='t'`);
    const r = await run('updateTransaction', { id: 't', notes: 'new', merchant: '', category: null, status: null, tx_type: '' });
    expect(r.changed).toEqual({ notes: { from: 'old', to: 'new' } });
    const after = one(`SELECT * FROM transactions WHERE id='t'`);
    expect(after).toEqual({ ...before, notes: 'new [read by the model: no rule for this email]', user_overridden: 1, updated_at: after.updated_at });
    expect(r.transaction.notes).toBe(after.notes);
    // The note as it was read, marks and all, is the same note.
    expect((await run('updateTransaction', { id: 't', notes: after.notes })).message).toContain('Nothing changed');
  });

  it('empties a field only when clear names it', async () => {
    sdb.exec(`UPDATE transactions SET notes='old' WHERE id='t'`);
    expect((await run('updateTransaction', { id: 't', clear: ['notes', 'category'] })).changed).toEqual({ category: { from: 'Dining', to: null }, notes: { from: 'old', to: null } });
    await refused('updateTransaction', { id: 't', clear: ['amount'] }, /clear must be one of/);
    await refused('updateTransaction', { id: 't', clear: ['notes'], notes: 'x' }, /both given and in clear/);
  });

  it('refuses what it cannot read, and an empty call', async () => {
    await refused('updateTransaction', { id: 't', transaction_date: '2026-13-45' }, /real date/);
    await refused('updateTransaction', { id: 't', tx_type: 'expense' }, /purchase, fee, deposit, transfer, other/);
    await refused('updateTransaction', { id: 't', status: 'done' }, /confirmed, review, hidden/);
    await refused('updateTransaction', { id: 't', categoryId: 'gro' }, /"categoryId"/);
    await refused('updateTransaction', { id: 't', category: 'Yachts' }, /Unknown category: "Yachts".*Dining, Groceries, Travel/);
    await refused('updateTransaction', { id: 'zz', amount: 1 }, /not found/);
    await refused('updateTransaction', { id: 't', amount: null }, /no fields to update/);
  });

  it('a transfer that becomes a purchase lets go of its other account and the mark that asked for it', async () => {
    sdb.exec(`INSERT INTO accounts (id, last_four, kind, display_name) VALUES ('sav','1','savings','S')`);
    addTx('m', 'Savings', 5000, { tx_type: 'transfer', counter_account_id: 'sav', notes: 'mine [transfer: account it came from not named]' });
    await run('updateTransaction', { id: 'm', tx_type: 'purchase' });
    expect(one(`SELECT counter_account_id AS a, notes, amount_cents AS c FROM transactions WHERE id='m'`)).toEqual({ a: null, notes: 'mine', c: 5000 });
  });
});

describe('what a new category does to future imports', () => {
  const rules = () => all('SELECT id, pattern, match_type, category_id, active, auto_created FROM categorization_rules ORDER BY rowid');

  it('files them there and says so, with the rule', async () => {
    const r = await run('updateTransaction', { id: 't', category: 'groceries' });
    expect(r.changed).toEqual({ category: { from: 'Dining', to: 'Groceries' } });
    expect(r.future_imports).toMatch(/every future import from "Cafe" under Groceries/);
    expect(rules()).toEqual([{ id: r.rule_id, pattern: 'Cafe', match_type: 'exact', category_id: 'gro', active: 1, auto_created: 1 }]);
  });

  it('makes no rule when the call declines it', async () => {
    const r = await run('updateTransaction', { id: 't', category: 'Groceries', remember: false });
    expect(r.future_imports).toMatch(/only this transaction/);
    expect(rules()).toEqual([]);
  });

  it('never claims a rule that is not there: the user\'s own rule wins, and income has none', async () => {
    const own = await run('saveRule', { merchant: 'Cafe', category: 'Travel' });
    const r = await run('updateTransaction', { id: 't', category: 'Groceries' });
    expect(r.future_imports).toMatch(/user's own rule "Cafe" still files "Cafe" under Travel/);
    expect(r.rule_id).toBe(own.id);
    expect(rules()).toHaveLength(1);
    addTx('inc', 'Payroll', -300000, { tx_type: 'deposit', category_id: null });
    expect((await run('updateTransaction', { id: 'inc', category: 'Paycheck' })).future_imports).toMatch(/No rule was made/);
  });
});

describe('rules', () => {
  const active = () => all('SELECT id, pattern, match_type, category_id FROM categorization_rules WHERE active = 1');

  it('one merchant and match type has one rule, changed in place, whatever its letter case', async () => {
    const a = await run('saveRule', { merchant: 'Shop', category: 'Dining' });
    const b = await run('saveRule', { merchant: 'SHOP', category: 'Groceries' });
    expect(b).toMatchObject({ id: a.id, action: 'updated', category_before: 'Dining', category: 'Groceries' });
    expect(active()).toEqual([{ id: a.id, pattern: 'Shop', match_type: 'contains', category_id: 'gro' }]);
    expect((await run('saveRule', { merchant: 'Shop', category: 'Groceries' })).message).toContain('Nothing changed');
  });

  it('two left from before become one, and an off rule is turned back on instead of doubled', async () => {
    const put = sdb.prepare(`INSERT INTO categorization_rules (id, pattern, match_type, category_id, priority, auto_created, active, created_at) VALUES (?,?,'contains',?,100,0,1,?)`);
    put.run('a', 'Shop', 'din', '2026-01-01'); put.run('b', 'Shop', 'gro', '2026-02-01');
    expect((await run('saveRule', { merchant: 'Shop', category: 'Travel' })).message).toContain('1 other rule for the same text turned off');
    expect(active()).toEqual([{ id: 'a', pattern: 'Shop', match_type: 'contains', category_id: 'tra' }]);
    await run('turnOffRule', { id: 'a' });
    expect(await run('saveRule', { merchant: 'Shop', category: 'Dining' })).toMatchObject({ id: 'a', action: 'turned back on' });
    expect(active()).toHaveLength(1);
  });

  it('refuses a match type, regex or category it cannot use', async () => {
    await refused('saveRule', { merchant: 'Shop', category: 'Dining', matchType: 'startsWith' }, /contains, exact, regex/);
    await refused('saveRule', { merchant: 'Sho(p', category: 'Dining', matchType: 'regex' }, /not a valid regex/);
    sdb.exec(`UPDATE categories SET archived = 1 WHERE id = 'tra'`);
    await refused('saveRule', { merchant: 'Shop', category: 'Travel' }, /archived/);
  });

  it('lists rules with the ids that turn them off, and refuses an id that is not one', async () => {
    const { id } = await run('saveRule', { merchant: 'Shop', category: 'Dining' });
    expect(await run('listRules', { merchant: 'sho' })).toMatchObject({ total: 1, rules: [{ id, merchant: 'Shop', matchType: 'contains', category: 'Dining', made_by: 'the user' }] });
    await refused('turnOffRule', { id: 'nope' }, /No rule has the id nope/);
    expect((await run('turnOffRule', { id })).deactivated).toBe(true);
    expect((await run('turnOffRule', { id })).message).toContain('Nothing changed');
    expect((await run('listRules')).total).toBe(0);
    expect((await run('listRules', { turnedOff: true })).total).toBe(1);
  });
});

describe('review', () => {
  it('confirms the item named, says what it became and how many are left', async () => {
    addTx('r1', 'Cafe', 4500, { status: 'review' }); addTx('r2', 'Cafe', 900, { status: 'review' });
    const r = await run('resolveReview', { id: 'r1', merchant: '', amount: null, category: 'Groceries' });
    expect(r).toMatchObject({ resolved: true, left_in_review: 1, transaction: { merchant: 'Cafe', amount: 45, category: 'Groceries', status: 'confirmed' } });
    expect(all('SELECT * FROM categorization_rules')).toEqual([]);
  });

  it('refuses an id not in review, a type it does not know, and edits to an email with no transaction', async () => {
    addTx('r1', 'Cafe', 4500, { status: 'review' });
    sdb.exec(`INSERT INTO pending_review (id, email_id, reason) VALUES (7, 'e', 'unreadable')`);
    await refused('resolveReview', { id: 'nope', category: 'Dining' }, /Nothing in review/);
    await refused('resolveReview', { id: 't', amount: 9 }, /not waiting for review/);
    await refused('resolveReview', { id: 'r1', tx_type: 'expense' }, /tx_type must be one of/);
    await refused('resolveReview', { id: '7', amount: 9 }, /no transaction/);
    expect(await run('resolveReview', { id: '7' })).toMatchObject({ kind: 'email_review', left_in_review: 1 });
    await refused('resolveReview', { id: '7' }, /already resolved/);
  });

  it('lists transactions then emails as one list that reads on', async () => {
    for (let i = 0; i < 3; i++) addTx(`r${i}`, 'Cafe', 100 + i, { status: 'review' });
    sdb.exec(`INSERT INTO pending_review (id, email_id, reason) VALUES (7, 'e', 'unreadable'), (8, 'f', 'unreadable')`);
    const first = await run('listPendingReview', { limit: 2 });
    expect(first).toMatchObject({ total: 5, shown: 2 });
    expect(first.more).toContain('offset 2');
    const second = await run('listPendingReview', { limit: 2, offset: 2 });
    const last = await run('listPendingReview', { limit: 2, offset: 4 });
    const ids = [first, second, last].flatMap((p) => p.pending.map((x: any) => x.id));
    expect(new Set(ids)).toEqual(new Set(['r0', 'r1', 'r2', '7', '8']));
    expect(last.more).toBeUndefined();
  });
});

describe('limits', () => {
  it('says the limit it replaced and touches no other month', async () => {
    expect(await run('setBudget', { category: 'Dining', amount: 400, month: '2027-01' })).toMatchObject({ before: null, limit: 400 });
    expect(await run('setBudget', { category: 'Dining', amount: 450, month: '2027-01' })).toMatchObject({ before: 400, limit: 450 });
    expect((await run('setBudget', { category: 'Dining', amount: 450, month: '2027-01' })).message).toContain('Nothing changed');
    expect(all('SELECT month_key AS m, limit_cents AS c FROM budgets')).toEqual([{ m: '2027-01', c: 45000 }]);
  });

  it('refuses a month, amount or category it cannot read, as an error', async () => {
    await run('setBudget', { category: 'Dining', amount: 400 });
    await refused('setBudget', { category: 'Dining', amount: 1, month: 'January 2027' }, /YYYY-MM/);
    for (const amount of ['', null, undefined, -5]) await refused('setBudget', { category: 'Dining', amount }, /amount is required/);
    await refused('setBudget', { category: 'Yachts', amount: 1 }, /Unknown category/);
  });
});

describe('reading spans and pages', () => {
  it('refuses a date or filter it cannot read, never widening the search', async () => {
    for (const name of ['summary', 'queryTransactions', 'search']) {
      await refused(name, { from: 'last month' }, /from must be a real date/);
      await refused(name, { from: '2026-12-31', to: '2026-12-01' }, /after/);
      await refused(name, { category: 'Yachts' }, /Unknown category/);
    }
    await refused('queryTransactions', { status: 'done' }, /status must be one of/);
    await refused('queryTransactions', { limit: 'all' }, /limit/);
  });

  it('gives the total and the net spend of all matches, and reads on to the last', async () => {
    for (let i = 0; i < 129; i++) addTx(`s${i}`, 'Shop', 100);
    addTx('h', 'Shop', 99900, { status: 'hidden' });
    const first = await run('queryTransactions', {});
    expect(first).toMatchObject({ total: 131, shown: 100, net_spend_of_all_matches: 174 });
    expect(first.more).toContain('31 more not shown. Call again with offset 100');
    const second = await run('queryTransactions', { offset: 100 });
    expect(second.more).toBeUndefined();
    expect(new Set([...first.transactions, ...second.transactions].map((t: any) => t.id)).size).toBe(131);
    expect(await run('queryTransactions', { offset: 500 })).toMatchObject({ total: 131, shown: 0 });
    expect(await run('search', { query: 'shop' })).toMatchObject({ total: 129, shown: 50 });
    const fitted = await T.queryTransactions({}, 3000);
    expect(fitted.content.length).toBeLessThanOrEqual(3000);
    expect(JSON.parse(fitted.content).more).toMatch(/Call again with offset/);
  });

  it('a % or _ in a merchant is that character; refunds can be listed', async () => {
    addTx('p', '100% Juice', -500);
    expect((await run('search', { query: '%' })).transactions.map((t: any) => t.id)).toEqual(['p']);
    expect((await run('queryTransactions', { txType: 'refund' })).transactions.map((t: any) => t.id)).toEqual(['p']);
  });

  it('summary adds up spending, refunds and income apart', async () => {
    addTx('ref', 'Cafe', -500); addTx('inc', 'Payroll', -300000, { tx_type: 'deposit', category_id: 'pay' }); addTx('mov', 'Savings', 7000, { tx_type: 'transfer' });
    expect(await run('summary', { from: '2026-12-01', to: '2026-12-31' })).toEqual({
      ok: true, from: '2026-12-01', to: '2026-12-31', category: null, spend: 45, refunds: 5, net: 40, transactionCount: 2, income: 3000,
      byCategory: [{ category: 'Dining', spend: 40, count: 2 }],
    });
  });
});

describe('categories, trash and the sync start', () => {
  it('an archived category takes nothing until it is brought back, and making it again brings it back', async () => {
    expect(await run('deleteCategory', { name: 'Dining' })).toMatchObject({ archived: true });
    await refused('updateTransaction', { id: 't', category: 'Dining' }, /archived.*createCategory/);
    expect(await run('createCategory', { name: 'dining' })).toMatchObject({ unarchived: true, name: 'Dining' });
    expect(one(`SELECT archived FROM categories WHERE id='din'`).archived).toBe(0);
    expect((await run('createCategory', { name: 'Dining' })).message).toContain('Nothing changed');
    await refused('createCategory', { name: 'Dining', kind: 'income' }, /already exists/);
    await refused('createCategory', { name: 'New', kind: 'spending' }, /kind must be one of/);
    await refused('renameCategory', { from: 'Dining', to: 'groceries' }, /already a category named "Groceries"/);
  });

  it('a deleted transaction comes back exactly, and only one that is in the trash', async () => {
    const before = one(`SELECT * FROM transactions WHERE id='t'`);
    expect((await run('deleteTransaction', { id: 't', reason: 'double' })).deleted).toMatchObject({ merchant: 'Cafe', amount: 45 });
    expect((await run('listTrash')).trash[0]).toMatchObject({ id: 't', reason: 'double', transaction: { amount: 45, category: 'Dining' } });
    await run('restoreTransaction', { id: 't' });
    expect(one(`SELECT * FROM transactions WHERE id='t'`)).toEqual(before);
    await refused('restoreTransaction', { id: 't' }, /Not in trash/);
    await refused('deleteTransaction', { id: 'zz' }, /not found/);
  });

  it('the sync start is never in the future or a day that does not exist', async () => {
    await refused('setSyncCursor', { date: '2162-01-01' }, /future/);
    await refused('setSyncCursor', { date: '2026-02-30' }, /real date/);
    await run('setSyncCursor', { date: '2026-06-01' });
    expect((await run('setSyncCursor', { date: '2026-07-01' }))).toMatchObject({ previousLastSyncedAt: '2026-06-01T00:00:00.000Z', message: expect.stringContaining('passed over') });
  });
});

describe('what the model is offered', () => {
  it('every tool runs a function there is, writes ask first, and the sign of money stands in the schema', () => {
    for (const d of budgetToolDefs(['purchase'])) {
      expect(typeof T[d.run], d.name).toBe('function');
      if (d.parameters.properties.amount && d.name !== 'budget.setBudget') expect(d.parameters.properties.amount.description).toMatch(/Dollars, not cents.*Positive is money out/);
    }
    const offered = new Map<string, any>();
    let changes = 0;
    registerBudgetTools({ chat: { registerTool: (n: string, t: any) => { offered.set(n, t); return { dispose() { /* nothing held */ } }; } } }, T, { txTypes: ['purchase'], onChanged: () => { changes++; } });
    expect([...offered].filter(([, t]) => !t.requiresConfirmation).map(([n]) => n)).toEqual([
      'budget.summary', 'budget.search', 'budget.queryTransactions', 'budget.getTransaction', 'budget.listPendingReview', 'budget.listTrash', 'budget.listCategories', 'budget.listRules']);
    return (async () => {
      expect((await offered.get('budget.updateTransaction').handler({ id: 'zz', amount: 1 })).isError).toBe(true);
      expect(changes).toBe(0);
      await offered.get('budget.updateTransaction').handler({ id: 't', amount: 1 });
      expect(changes).toBe(1);
    })();
  });
});
