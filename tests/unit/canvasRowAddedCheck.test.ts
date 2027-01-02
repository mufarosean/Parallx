// canvasRowAddedCheck.test.ts — the check canvas registers for "a row was
// added to this database", on the real schema: only a row made in the period
// counts.

import { describe, expect, it } from 'vitest';
import { realSqlite } from './realSqlite';
import { PAGE_WRITTEN_CHECK, registerRowAddedCheck, ROW_ADDED_CHECK } from '../../src/built-in/canvas/ai/databaseTools';
import type { ExpectationCheck, ICheckOffer } from '../../src/services/companion/companionTypes';

const SLOT = Date.UTC(2026, 0, 15, 5, 0, 0);
const stored = (ms: number): string => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

function rig() {
  const { db, toolDb } = realSqlite();
  const checks = new Map<string, { fn: ExpectationCheck; offer?: ICheckOffer }>();
  const companion = { registerCheck: (kind: string, fn: ExpectationCheck, offer?: ICheckOffer) => { checks.set(kind, { fn, offer }); return { dispose() {} }; } };
  registerRowAddedCheck(companion as never, { get: async (sql: string, params?: unknown[]) => (await toolDb.get(sql, params)) ?? null, all: async (sql: string, params?: unknown[]) => toolDb.all(sql, params) } as never);
  db.prepare(`INSERT INTO pages (id, title, created_at, updated_at) VALUES ('db1', 'Quotes', ?, ?)`).run(stored(SLOT - 5 * 86_400_000), stored(SLOT - 5 * 86_400_000));
  db.prepare(`INSERT INTO databases (id, page_id) VALUES ('db1', 'db1')`).run();
  const addRow = (id: string, title: string, at: number): void => {
    db.prepare(`INSERT INTO pages (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)`).run(id, title, stored(at), stored(at));
    db.prepare(`INSERT INTO database_pages (database_id, page_id, created_at) VALUES ('db1', ?, ?)`).run(id, stored(at));
  };
  const run = (databaseId = 'db1') => checks.get(ROW_ADDED_CHECK)!.fn({ kind: ROW_ADDED_CHECK, databaseId }, { start: SLOT, end: SLOT + 86_400_000 });
  const written = (title: string) => checks.get(PAGE_WRITTEN_CHECK)!.fn({ kind: PAGE_WRITTEN_CHECK, title }, { start: SLOT, end: null });
  return { addRow, run, written, offers: checks };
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

describe('canvas.pageWritten', () => {
  it('is met by the page of that name made or changed in the period, and with no name by any page made in it', async () => {
    const { addRow, written } = rig();
    expect([(await written('Morning Report')).met, (await written('')).met]).toEqual([false, false]);
    addRow('p0', 'Morning Report', SLOT - 60_000);
    expect(await written('Morning Report')).toMatchObject({ met: false, detail: expect.stringContaining('has not been written') });
    addRow('p1', 'morning report ', SLOT + 60_000);
    expect([(await written('Morning Report')).met, (await written('')).met, (await written('Other')).met]).toEqual([true, true, false]);
  });

  it('both are offered where a routine says it is done: a page by its name, a row by its database', async () => {
    const { offers } = rig();
    const page = offers.get(PAGE_WRITTEN_CHECK)!.offer!; const row = offers.get(ROW_ADDED_CHECK)!.offer!;
    expect(page.words(page.named!.make('Daily Brief '))).toBe('Daily Brief was written');
    const [quotes] = await row.choices!();
    expect([quotes.label, row.words(quotes.spec)]).toEqual(['Quotes', 'A row was added to Quotes']);
  });
});
