// budgetOverviewOpen.test.ts: the Overview strip counts what is still open
// now, not what the last sync once found. A duplicate he settled, or an
// AI-typed transfer he edited, no longer shows.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

async function ledgerDb() {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const sdb = new DatabaseSync(':memory:');
  const dir = path.resolve(__dirname, '../../ext/budget/db/migrations');
  for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
  const db = { get: async (q: string, p: any[] = []) => sdb.prepare(q).get(...p), all: async (q: string, p: any[] = []) => sdb.prepare(q).all(...p) };
  return { sdb, db };
}

describe('the Overview strip counts what is still open', () => {
  it('settled duplicates and edited AI-typed transfers drop out of the counts', async () => {
    // @ts-expect-error plain JS module
    const { readOpenItems } = await import('../../ext/budget/overview-open.js');
    const { sdb, db } = await ledgerDb();
    const add = (id: string, status: string, type: string, src: string | null, over: number, notes: string | null) =>
      sdb.prepare(`INSERT INTO transactions (id, merchant, amount_cents, transaction_date, status, tx_type, tx_type_source, user_overridden, notes) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(id, 'X', 100, '2026-12-03', status, type, src, over, notes);
    add('d1', 'review', 'purchase', null, 0, '[possible duplicate of a]');
    add('d2', 'confirmed', 'purchase', null, 1, '[possible duplicate of b]');
    add('d3', 'hidden', 'purchase', null, 1, '[possible duplicate of c] [hidden: duplicate]');
    add('t1', 'confirmed', 'transfer', 'ai', 0, null);
    add('t2', 'confirmed', 'transfer', 'ai', 1, null);
    const open = await readOpenItems(db, { start: '2026-12-01', end: '2026-12-31' });
    expect(open).toEqual({ duplicates: 1, transfersAi: 1 });
  });
});
