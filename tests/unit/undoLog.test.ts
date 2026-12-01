// undoLog.test.ts — what a run changed in a database, taken back
// (electron/undoLog.cjs), on a real SQLite database.

import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const undoLog = require('../../electron/undoLog.cjs') as {
  begin(db: unknown, id: string): void;
  end(db: unknown, id: string): number;
  undo(db: unknown, id: string, opts?: { force?: boolean }): { undone: number; conflicts: Array<{ table: string; row: number; why: string; label?: string }> };
  check(db: unknown, id: string, opts?: { with?: string[] }): { undone: number; conflicts: Array<{ table: string; row: number; why: string }> };
  describe(db: unknown, id: string): Array<{ table: string; row: number; op: string; undone: boolean }>;
  capturable(db: unknown): Array<{ name: string; columns: string[] }>;
  prune(db: unknown, beforeMs: number): number;
};

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`CREATE TABLE quotes (id TEXT PRIMARY KEY, text TEXT NOT NULL, author TEXT, pic BLOB)`);
  db.exec(`CREATE TABLE notes (id INTEGER PRIMARY KEY, quote_id TEXT REFERENCES quotes(id) ON DELETE CASCADE, body TEXT)`);
  db.exec(`CREATE TABLE companion_record (id INTEGER PRIMARY KEY, text TEXT)`);
  db.exec(`CREATE VIRTUAL TABLE fts_quotes USING fts5(text)`);
  db.exec(`INSERT INTO quotes VALUES ('q1', 'The obstacle is the way.', 'Marcus', NULL), ('q2', 'Well begun is half done.', 'Aristotle', x'0102')`);
  db.exec(`INSERT INTO notes VALUES (1, 'q1', 'a note'), (2, 'q2', 'another')`);
  const all = (sql: string) => db.prepare(sql).all() as Array<Record<string, unknown>>;
  return { db, all };
}

describe('the undo log', () => {
  it('captures only ordinary tables: not the record, not an index', () => {
    const { db } = database();
    expect(undoLog.capturable(db).map((t) => t.name).sort()).toEqual(['notes', 'quotes']);
  });

  it('notes nothing while no capture is open', () => {
    const { db, all } = database();
    undoLog.begin(db, 'c1');
    expect(undoLog.end(db, 'c1')).toBe(0);
    db.exec(`INSERT INTO quotes VALUES ('q3', 'After the capture.', NULL, NULL)`);
    expect(all(`SELECT * FROM companion_undo`)).toEqual([]);
  });

  it('takes back an insert, a change and a delete, and puts the rows back as they were', () => {
    const { db, all } = database();
    const before = all(`SELECT * FROM quotes ORDER BY id`);
    undoLog.begin(db, 'c1');
    db.exec(`INSERT INTO quotes VALUES ('q3', 'No man steps in the same river twice.', 'Heraclitus', NULL)`);
    db.exec(`UPDATE quotes SET author = 'Marcus Aurelius', text = 'It''s the way.' WHERE id = 'q1'`);
    db.exec(`DELETE FROM quotes WHERE id = 'q2'`);
    db.exec(`INSERT INTO companion_record VALUES (1, 'what it did')`);
    expect(undoLog.end(db, 'c1')).toBe(4); // the insert, the change, the delete and the note it took with it
    expect(undoLog.describe(db, 'c1').map((c) => `${c.op} ${c.table}`)).toEqual(['insert quotes', 'update quotes', 'delete notes', 'delete quotes']);

    const result = undoLog.undo(db, 'c1');
    expect(result).toEqual({ undone: 4, conflicts: [] });
    expect(all(`SELECT * FROM quotes ORDER BY id`)).toEqual(before);
    expect(all(`SELECT id, quote_id, body FROM notes ORDER BY id`)).toEqual([
      { id: 1, quote_id: 'q1', body: 'a note' }, { id: 2, quote_id: 'q2', body: 'another' },
    ]);
    // The record of what it did is never taken back.
    expect(all(`SELECT * FROM companion_record`)).toEqual([{ id: 1, text: 'what it did' }]);
    // A second undo of the same capture does nothing.
    expect(undoLog.undo(db, 'c1')).toEqual({ undone: 0, conflicts: [] });
  });

  it('leaves everything alone when a row has been changed since, and says which', () => {
    const { db, all } = database();
    undoLog.begin(db, 'c1');
    db.exec(`INSERT INTO quotes VALUES ('q3', 'A new one.', NULL, NULL)`);
    db.exec(`UPDATE quotes SET author = 'M.' WHERE id = 'q1'`);
    undoLog.end(db, 'c1');
    db.exec(`UPDATE quotes SET author = 'His own edit' WHERE id = 'q1'`);

    const held = undoLog.undo(db, 'c1');
    expect(held.undone).toBe(0);
    expect(held.conflicts).toEqual([{ table: 'quotes', row: 1, why: 'it has been changed since', label: 'The obstacle is the way.' }]);
    expect(all(`SELECT id FROM quotes ORDER BY id`).map((r) => r.id)).toEqual(['q1', 'q2', 'q3']);

    // Forced, the rest is taken back and his edit stays.
    const forced = undoLog.undo(db, 'c1', { force: true });
    expect(forced.undone).toBe(1);
    expect(all(`SELECT id, author FROM quotes ORDER BY id`)).toEqual([{ id: 'q1', author: 'His own edit' }, { id: 'q2', author: 'Aristotle' }]);
  });

  it('says so when a row it added has been deleted since, or a row it deleted has come back', () => {
    const { db } = database();
    undoLog.begin(db, 'c1');
    db.exec(`INSERT INTO quotes VALUES ('q3', 'A new one.', NULL, NULL)`);
    db.exec(`DELETE FROM notes WHERE id = 2`);
    undoLog.end(db, 'c1');
    db.exec(`DELETE FROM quotes WHERE id = 'q3'`);
    db.exec(`INSERT INTO notes VALUES (2, 'q1', 'his own')`);
    const held = undoLog.undo(db, 'c1').conflicts;
    expect(held.map((c) => `${c.table}: ${c.why}`).sort()).toEqual([
      'notes: something else is there now', 'quotes: it has been deleted since',
    ]);
    // A row that is gone is still named, from the way the run left it; a table with no name column has no label.
    expect(held.find((c) => c.table === 'quotes')?.label).toBe('A new one.');
    // A row with no name of its own is known by what it belongs to.
    expect(held.find((c) => c.table === 'notes')?.label).toBe('The obstacle is the way.');
  });

  it('names a value of a page by the page, and a thing with nothing to be known by not at all', () => {
    const { db } = database();
    db.exec(`CREATE TABLE pages (id TEXT PRIMARY KEY, title TEXT)`);
    db.exec(`CREATE TABLE bases (id TEXT PRIMARY KEY, name TEXT)`);
    db.exec(`CREATE TABLE base_pages (base_id TEXT NOT NULL REFERENCES bases(id), page_id TEXT NOT NULL REFERENCES pages(id), PRIMARY KEY (base_id, page_id))`);
    db.exec(`CREATE TABLE page_values (page_id TEXT NOT NULL REFERENCES pages(id), prop TEXT NOT NULL, value TEXT, PRIMARY KEY (page_id, prop))`);
    db.exec(`CREATE TABLE counters (n INTEGER)`);
    db.exec(`INSERT INTO bases VALUES ('b1', 'Quotes')`);
    undoLog.begin(db, 'c1');
    db.exec(`INSERT INTO pages VALUES ('p1', 'Seneca on time')`);
    db.exec(`INSERT INTO base_pages VALUES ('b1', 'p1')`);
    db.exec(`INSERT INTO page_values VALUES ('p1', 'author', 'Seneca')`);
    db.exec(`INSERT INTO counters VALUES (1)`);
    undoLog.end(db, 'c1');
    db.exec(`UPDATE page_values SET value = 'Seneca the Younger'`);
    db.exec(`DELETE FROM base_pages`);
    db.exec(`UPDATE counters SET n = 2`);
    const held = undoLog.undo(db, 'c1').conflicts;
    expect(held.map((c) => `${c.table}: ${c.label}`).sort()).toEqual([
      'base_pages: Seneca on time', 'counters: undefined', 'page_values: Seneca on time',
    ]);
  });

  it('does not call a row changed since when a later call of the same undo changed it, and leaves what a forced undo skipped as not undone', () => {
    const { db, all } = database();
    undoLog.begin(db, 'c1');
    db.exec(`INSERT INTO quotes VALUES ('q3', 'A new one.', NULL, NULL)`);
    undoLog.end(db, 'c1');
    undoLog.begin(db, 'c2');
    db.exec(`UPDATE quotes SET author = 'Later call' WHERE id = 'q3'`);
    undoLog.end(db, 'c2');
    // Alone, the first is held back by the second; together, neither is.
    expect(undoLog.check(db, 'c1').conflicts.map((c) => c.why)).toEqual(['it has been changed since']);
    expect(undoLog.check(db, 'c1', { with: ['c2', 'c1'] }).conflicts).toEqual([]);
    expect(undoLog.check(db, 'c2', { with: ['c2', 'c1'] }).conflicts).toEqual([]);
    // His own edit after both still holds them back.
    db.exec(`UPDATE quotes SET author = 'His' WHERE id = 'q3'`);
    expect(undoLog.check(db, 'c2', { with: ['c2', 'c1'] }).conflicts.length).toBe(1);
    expect(undoLog.undo(db, 'c2', { force: true }).undone).toBe(0);
    expect(undoLog.describe(db, 'c2').map((r) => r.undone)).toEqual([false]);
    expect(all(`SELECT author FROM quotes WHERE id = 'q3'`)).toEqual([{ author: 'His' }]);
  });

  it('puts back what a row held when the call replaced it (INSERT OR REPLACE), and leaves the setting it needed as it found it', () => {
    const { db, all } = database();
    undoLog.begin(db, 'c1');
    db.exec(`INSERT OR REPLACE INTO quotes VALUES ('q1', 'Replaced by the run.', 'Nobody', NULL)`);
    undoLog.end(db, 'c1');
    expect(Object.values(db.prepare('PRAGMA recursive_triggers').get() as object)[0]).toBe(0);
    expect(all(`SELECT text FROM quotes WHERE id = 'q1'`)).toEqual([{ text: 'Replaced by the run.' }]);
    expect(undoLog.undo(db, 'c1').conflicts).toEqual([]);
    expect(all(`SELECT id, text, author FROM quotes ORDER BY id`)).toEqual([
      { id: 'q1', text: 'The obstacle is the way.', author: 'Marcus' }, { id: 'q2', text: 'Well begun is half done.', author: 'Aristotle' },
    ]);
    // Its note (it referred to q1) is back as well.
    expect(all(`SELECT id, quote_id FROM notes ORDER BY id`)).toEqual([{ id: 1, quote_id: 'q1' }, { id: 2, quote_id: 'q2' }]);
  });

  it('keeps two captures apart, and follows a table made after it was first armed', () => {
    const { db, all } = database();
    undoLog.begin(db, 'c1');
    db.exec(`UPDATE quotes SET author = 'One' WHERE id = 'q1'`);
    undoLog.end(db, 'c1');
    db.exec(`CREATE TABLE later (id INTEGER PRIMARY KEY, v TEXT)`);
    undoLog.begin(db, 'c2');
    db.exec(`INSERT INTO later VALUES (1, 'x')`);
    db.exec(`UPDATE quotes SET author = 'Two' WHERE id = 'q2'`);
    undoLog.end(db, 'c2');
    expect(undoLog.undo(db, 'c2').undone).toBe(2);
    expect(all(`SELECT * FROM later`)).toEqual([]);
    expect(all(`SELECT author FROM quotes ORDER BY id`).map((r) => r.author)).toEqual(['One', 'Aristotle']);
    expect(undoLog.undo(db, 'c1').undone).toBe(1);
    expect(all(`SELECT author FROM quotes WHERE id = 'q1'`)[0].author).toBe('Marcus');
  });

  it('puts back a value with a quote mark, a null and a blob exactly', () => {
    const { db, all } = database();
    db.exec(`UPDATE quotes SET text = 'It''s "quoted"', author = NULL WHERE id = 'q2'`);
    const before = all(`SELECT id, text, author, hex(pic) AS pic FROM quotes WHERE id = 'q2'`);
    undoLog.begin(db, 'c1');
    db.exec(`UPDATE quotes SET text = 'changed', author = 'x', pic = NULL WHERE id = 'q2'`);
    undoLog.end(db, 'c1');
    undoLog.undo(db, 'c1');
    expect(all(`SELECT id, text, author, hex(pic) AS pic FROM quotes WHERE id = 'q2'`)).toEqual(before);
  });

  it('forgets captures older than asked', () => {
    const { db } = database();
    undoLog.begin(db, 'c1');
    db.exec(`UPDATE quotes SET author = 'One' WHERE id = 'q1'`);
    undoLog.end(db, 'c1');
    expect(undoLog.prune(db, Date.now() + 5_000)).toBe(1);
    expect(undoLog.undo(db, 'c1')).toEqual({ undone: 0, conflicts: [] });
  });
});
