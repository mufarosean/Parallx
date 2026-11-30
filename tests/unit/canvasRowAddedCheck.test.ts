// canvasRowAddedCheck.test.ts — the check canvas registers for "a row was
// added to this database", on the real schema: only a row made in the period
// counts.

import { describe, expect, it } from 'vitest';
import { realSqlite } from './realSqlite';
import { registerRowAddedCheck, ROW_ADDED_CHECK } from '../../src/built-in/canvas/ai/databaseTools';
import type { ExpectationCheck } from '../../src/services/companion/companionTypes';

const SLOT = Date.UTC(2026, 0, 15, 5, 0, 0);
const stored = (ms: number): string => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

function rig() {
  const { db, toolDb } = realSqlite();
  let check: ExpectationCheck | undefined;
  const companion = { registerCheck: (_kind: string, fn: ExpectationCheck) => { check = fn; return { dispose() {} }; } };
  registerRowAddedCheck(companion as never, { get: async (sql: string, params?: unknown[]) => (await toolDb.get(sql, params)) ?? null } as never);
  db.prepare(`INSERT INTO pages (id, title, created_at, updated_at) VALUES ('db1', 'Quotes', ?, ?)`).run(stored(SLOT - 5 * 86_400_000), stored(SLOT - 5 * 86_400_000));
  db.prepare(`INSERT INTO databases (id, page_id) VALUES ('db1', 'db1')`).run();
  const addRow = (id: string, title: string, at: number): void => {
    db.prepare(`INSERT INTO pages (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)`).run(id, title, stored(at), stored(at));
    db.prepare(`INSERT INTO database_pages (database_id, page_id, created_at) VALUES ('db1', ?, ?)`).run(id, stored(at));
  };
  const run = (databaseId = 'db1') => check!({ kind: ROW_ADDED_CHECK, databaseId }, { start: SLOT, end: SLOT + 86_400_000 });
  return { addRow, run };
}

describe('canvas.databaseRowAdded', () => {
  it('is not met by rows from before the period', async () => {
    const { addRow, run } = rig();
    addRow('r1', 'The obstacle is the way.', SLOT - 2 * 86_400_000);
    addRow('r2', 'Well begun is half done.', SLOT - 1_000);
    const out = await run();
    expect(out.met).toBe(false);
    expect(out.detail).toContain('Quotes');
  });

  it('is met by a row made at or after the period began, and names it', async () => {
    const { addRow, run } = rig();
    addRow('r1', 'The obstacle is the way.', SLOT - 2 * 86_400_000);
    addRow('r2', 'No man steps in the same river twice.', SLOT + 60_000);
    const out = await run();
    expect(out.met).toBe(true);
    expect(out.detail).toContain('No man steps in the same river twice.');
  });

  it('says so when the database is not there, or none is named', async () => {
    const { run } = rig();
    expect((await run('nope')).met).toBe(false);
    expect((await run('nope')).detail).toContain('not there');
    expect((await run('')).detail).toContain('names no database');
  });
});
