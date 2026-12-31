// @vitest-environment jsdom
// Merchants and Rules: which list a rule or a merchant is in.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error plain JS module
import { readRules } from '../../ext/budget/rules-view.js';
// @ts-expect-error plain JS module
import { __testables } from '../../ext/budget/main.js';

describe('Merchants and Rules', () => {
  it('rules on, rules off, and the merchants the AI sorted that no rule covers, with what it said most', async () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const sdb = new DatabaseSync(':memory:');
    const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
    for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
    sdb.exec(`DELETE FROM categories; INSERT INTO categories (id, name, kind) VALUES ('g', 'Groceries', 'expense'), ('d', 'Dining', 'expense');
      INSERT INTO categorization_rules (id, pattern, match_type, category_id, priority, auto_created, active) VALUES ('a', 'Costco', 'exact', 'g', 50, 1, 1), ('b', 'uber', 'contains', 'd', 100, 0, 1), ('c', 'Target', 'exact', 'g', 50, 1, 0)`);
    let n = 0; const tx = (m: string, c: string, source = 'ai') => sdb.prepare("INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, category_id, categorization_source) VALUES (?, ?, 100, '2026-10-01', 'confirmed', 'purchase', ?, ?)").run(`t${n++}`, m, c, source);
    tx('Costco', 'g'); tx('UBER EATS', 'd'); tx('Target', 'g'); tx('Thai Basil', 'g'); tx('THAI BASIL', 'd'); tx('Thai Basil', 'd'); tx('By Hand', 'd', 'manual');
    const r = await readRules({ all: async (q: string) => sdb.prepare(q).all() }, __testables.ruleMatchesMerchant);
    expect(r.rules.map((x: any) => [x.name, x.category.name, x.by])).toEqual([['Costco', 'Groceries', 'Learned'], ['uber', 'Dining', 'You']]);
    expect(r.off.map((x: any) => x.name)).toEqual(['Target']);
    expect(r.none.map((x: any) => [x.name.toLowerCase(), x.category.name]).sort()).toEqual([['target', 'Groceries'], ['thai basil', 'Dining']]);
  });
});
