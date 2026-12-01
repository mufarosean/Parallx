// companionUndo.test.ts — taking back what a run did: the companion's undo
// over the real undo engine (electron/undoLog.cjs) on a real SQLite
// database, with files stood in by a map.

import { describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CompanionService } from '../../src/services/companion/companionService';
import type { ICompanionDatabase } from '../../src/services/companion/companionStore';

const require = createRequire(import.meta.url);
const undoLog = require('../../electron/undoLog.cjs') as { run(db: unknown, op: string, id: string | number, opts?: unknown): unknown };

function rig() {
  const db = new DatabaseSync(':memory:');
  const dir = join(__dirname, '../../src/services/db-migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    try { db.exec(readFileSync(join(dir, file), 'utf8')); } catch { /* vector tables need an extension */ }
  }
  db.exec(`CREATE TABLE quotes (id TEXT PRIMARY KEY, text TEXT NOT NULL)`);
  db.exec(`INSERT INTO quotes VALUES ('q1', 'The obstacle is the way.')`);
  // A tool's own database, on its own connection.
  const ext = new DatabaseSync(':memory:');
  ext.exec(`CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, done INTEGER NOT NULL DEFAULT 0)`);
  ext.exec(`INSERT INTO tasks VALUES ('t1', 'File the return', 0)`);

  const p = (params?: unknown[]) => (params ?? []) as never[];
  const cdb: ICompanionDatabase = {
    isOpen: true,
    run: async (sql, params) => { const r = db.prepare(sql).run(...p(params)); return { lastInsertRowid: Number(r.lastInsertRowid), changes: Number(r.changes) }; },
    get: async (sql, params) => (db.prepare(sql).get(...p(params)) ?? null) as never,
    all: async (sql, params) => db.prepare(sql).all(...p(params)) as never,
  };
  const files = new Map<string, string>([['notes.md', 'old notes']]);
  const listeners = new Set<(e: { path: string; priorContent: string | null; tool: string }) => void>();
  /** A file tool: says what the file held, then writes. */
  const writeFile = (path: string, content: string | null): void => {
    for (const l of listeners) l({ path, priorContent: files.get(path) ?? null, tool: 'fs_write_file' });
    if (content === null) files.delete(path); else files.set(path, content);
  };

  const companion = new CompanionService();
  companion.attachDatabase(cdb);
  companion.undo.attach(
    {
      undo: async (op, id, opts) => ({
        error: null,
        workspace: undoLog.run(db, op, id, opts),
        extensions: [{ extensionId: 'ext.tasks', result: undoLog.run(ext, op, id, opts) }],
      }),
    },
    {
      onDidRecordCheckpoint: (l) => { listeners.add(l); return { dispose: () => { listeners.delete(l); } }; },
      readFileNow: async (path) => files.get(path) ?? null,
      restoreFile: async (path, prior) => { if (prior === null) files.delete(path); else files.set(path, prior); return { ok: true, message: 'ok' }; },
    },
  );
  const all = (which: DatabaseSync, sql: string) => which.prepare(sql).all() as Array<Record<string, unknown>>;
  /** One tool call of a run that the Record follows. */
  const call = async (session: string, tool: string, work: () => void): Promise<void> => {
    await companion.tap.toolWillRun(session, tool, {}, `Use ${tool}`);
    await companion.tap.toolStarts(session);
    work();
    await companion.tap.toolDidRun(session, tool, { content: 'done' });
  };
  return { companion, db, ext, files, writeFile, all, call };
}

describe('what a run changed', () => {
  it('is on the call\'s result: how many things, and an id for them; a read changes nothing', async () => {
    const r = rig();
    const run = r.companion.beginRun('s1', { origin: 'companion', attemptId: 'a1', expectationId: 'e1' });
    await r.call('s1', 'read_rows', () => { r.all(r.db, 'SELECT * FROM quotes'); });
    await r.call('s1', 'add_row', () => { r.db.exec(`INSERT INTO quotes VALUES ('q2', 'A new one.')`); });
    run.dispose();
    const results = (await r.companion.getRecord({ attemptId: 'a1' })).filter((e) => e.kind === 'result');
    expect(results[0].data?.changes).toBeUndefined();
    expect(results[1].data?.changes).toBe(1);
    expect(typeof results[1].data?.capture).toBe('string');
    expect((await r.companion.undo.list({ attemptId: 'a1' })).map((c) => [c.tool, c.changes, c.undone])).toEqual([['add_row', 1, false]]);
    r.companion.dispose();
  });

  it('is taken back one call at a time, and what he added himself is left', async () => {
    const r = rig();
    const run = r.companion.beginRun('s1', { origin: 'companion', attemptId: 'a1', expectationId: 'e1' });
    await r.call('s1', 'add_row', () => { r.db.exec(`INSERT INTO quotes VALUES ('q2', 'A new one.')`); });
    run.dispose();
    r.db.exec(`INSERT INTO quotes VALUES ('q9', 'His own, added after.')`);
    const [change] = await r.companion.undo.list({ attemptId: 'a1' });
    expect(await r.companion.undo.entry(change.entryId)).toEqual({ undone: 1, conflicts: [] });
    expect(r.all(r.db, 'SELECT id FROM quotes ORDER BY id').map((x) => x.id)).toEqual(['q1', 'q9']);
    const note = (await r.companion.getRecord({ attemptId: 'a1' })).at(-1)!;
    expect([note.kind, note.actor, note.data?.undone]).toEqual(['note', 'owner', 1]);
    expect(note.data?.undid).toEqual([change.capture]);
    // Twice does nothing, without an error.
    expect(await r.companion.undo.entry(change.entryId)).toEqual({ undone: 0, conflicts: [] });
    r.companion.dispose();
  });

  it('is taken back as a whole run: rows, a tool\'s own data and files, newest first', async () => {
    const r = rig();
    const run = r.companion.beginRun('s1', { origin: 'companion', attemptId: 'a1', expectationId: 'e1' });
    await r.call('s1', 'add_row', () => { r.db.exec(`INSERT INTO quotes VALUES ('q2', 'A new one.')`); });
    await r.call('s1', 'planner_complete', () => { r.ext.exec(`UPDATE tasks SET done = 1 WHERE id = 't1'`); });
    await r.call('s1', 'fs_write_file', () => { r.writeFile('notes.md', 'rewritten'); r.writeFile('made.md', 'new file'); });
    run.dispose();
    expect((await r.companion.undo.list({ attemptId: 'a1' })).map((c) => c.changes)).toEqual([1, 1, 2]);

    const result = await r.companion.undo.run({ attemptId: 'a1' });
    expect(result).toEqual({ undone: 4, conflicts: [] });
    expect(r.all(r.db, 'SELECT id FROM quotes').map((x) => x.id)).toEqual(['q1']);
    expect(r.all(r.ext, 'SELECT done FROM tasks')[0].done).toBe(0);
    expect([...r.files.entries()]).toEqual([['notes.md', 'old notes']]);
    expect((await r.companion.undo.list({ attemptId: 'a1' })).every((c) => c.undone)).toBe(true);
    expect(await r.companion.undo.run({ attemptId: 'a1' })).toEqual({ undone: 0, conflicts: [] });
    r.companion.dispose();
  });

  it('changes nothing when he has edited one of the things since, says which, and takes back the rest when forced', async () => {
    const r = rig();
    const run = r.companion.beginRun('s1', { origin: 'companion', attemptId: 'a1', expectationId: 'e1' });
    await r.call('s1', 'add_row', () => { r.db.exec(`INSERT INTO quotes VALUES ('q2', 'A new one.')`); });
    await r.call('s1', 'fs_write_file', () => { r.writeFile('notes.md', 'rewritten'); });
    run.dispose();
    r.db.exec(`UPDATE quotes SET text = 'His wording.' WHERE id = 'q2'`);

    const held = await r.companion.undo.run({ attemptId: 'a1' });
    expect(held.undone).toBe(0);
    expect(held.conflicts.map((c) => c.why)).toEqual(['it has been changed since']);
    // The thing is named by its own name, as it reads now.
    expect(held.conflicts[0].what).toBe('“His wording.”');
    expect(r.files.get('notes.md')).toBe('rewritten');
    const refused = (await r.companion.getRecord({ attemptId: 'a1' })).at(-1)!;
    expect([refused.actor, refused.data?.undoRefused]).toEqual(['app', true]);
    expect(refused.data?.asked).toEqual({ attemptId: 'a1' });
    expect(refused.text).toContain('His wording.');

    const forced = await r.companion.undo.run({ attemptId: 'a1' }, { force: true });
    expect(forced.undone).toBe(1);
    expect(r.files.get('notes.md')).toBe('old notes');
    expect(r.all(r.db, `SELECT text FROM quotes WHERE id = 'q2'`)[0].text).toBe('His wording.');
    r.companion.dispose();
  });

  it('leaves a file he has changed since as it is, and says so', async () => {
    const r = rig();
    const run = r.companion.beginRun('s1', { origin: 'companion', attemptId: 'a1', expectationId: 'e1' });
    await r.call('s1', 'fs_write_file', () => { r.writeFile('notes.md', 'rewritten'); });
    run.dispose();
    r.files.set('notes.md', 'his own later edit');
    const held = await r.companion.undo.run({ attemptId: 'a1' });
    expect(held).toEqual({ undone: 0, conflicts: [{ what: 'notes.md', why: 'it has been changed since' }] });
    expect(r.files.get('notes.md')).toBe('his own later edit');
    r.companion.dispose();
  });

  it('notes one call at a time: a second call that starts meanwhile is not followed', async () => {
    const r = rig();
    const one = await r.companion.undo.begin();
    const two = await r.companion.undo.begin();
    expect(typeof one).toBe('string');
    expect(two).toBeUndefined();
    expect(await r.companion.undo.end(one!)).toBe(0);
    expect(typeof await r.companion.undo.begin()).toBe('string');
    r.companion.dispose();
  });

  it('offers nothing where nothing can be noted', async () => {
    const companion = new CompanionService();
    expect(await companion.undo.begin()).toBeUndefined();
    expect(await companion.undo.run({ attemptId: 'a1' })).toEqual({ undone: 0, conflicts: [] });
    vi.clearAllMocks();
    companion.dispose();
  });

  it('says so, and keeps the call listed, when part of what it changed could not be reached (a tool that is off now)', async () => {
    const r = rig();
    const run = r.companion.beginRun('s1', { origin: 'companion', attemptId: 'a1', expectationId: 'e1' });
    await r.call('s1', 'add_row', () => { r.db.exec(`INSERT INTO quotes VALUES ('q2', 'A new one.')`); r.db.exec(`INSERT INTO quotes VALUES ('q3', 'Another.')`); });
    run.dispose();
    // One of its two changes is out of reach, as if in a database that is closed now.
    r.db.exec(`UPDATE companion_undo SET capture = 'elsewhere' WHERE id = (SELECT MAX(id) FROM companion_undo)`);
    const first = await r.companion.undo.run({ attemptId: 'a1' });
    expect(first.undone).toBe(1);
    expect(first.conflicts.map((c) => c.why)).toEqual(['it is kept by a tool that is turned off now: turn it on and take this back again']);
    expect((await r.companion.undo.list({ attemptId: 'a1' })).map((c) => c.undone)).toEqual([false]);
    // Reachable again: the rest is taken back and the call counts as undone.
    r.db.exec(`UPDATE companion_undo SET capture = (SELECT capture FROM companion_undo WHERE capture != 'elsewhere' LIMIT 1) WHERE capture = 'elsewhere'`);
    const second = await r.companion.undo.run({ attemptId: 'a1' });
    expect([second.undone, second.conflicts]).toEqual([1, []]);
    expect((await r.companion.undo.list({ attemptId: 'a1' })).map((c) => c.undone)).toEqual([true]);
    r.companion.dispose();
  });
});
