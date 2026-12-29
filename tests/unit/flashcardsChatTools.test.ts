// @vitest-environment jsdom
//
// The flashcard chat tools change only what a call names, refuse what they
// cannot read, say what they did, and can put it back. Driven through the
// real tools and the extension's real SQL on an in-memory database; the rest
// of the host is a stand-in that takes any call.

import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { checkToolArguments } from '../../src/services/toolArgumentCheck.js';
// @ts-expect-error — JS module with no types
import { activate, deactivate, __testables } from '../../ext/flashcards/main.js';
// @ts-expect-error — JS module with no types
import { readWhere, readCardId } from '../../ext/flashcards/toolArgs.js';
// @ts-expect-error — JS module with no types
import { createCardCopies } from '../../ext/flashcards/cardCopies.js';

// node:sqlite is a Node built-in vite refuses to bundle for jsdom.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: any };
const EXT = resolve(__dirname, '../../ext/flashcards');

type Result = { content: string; isError?: boolean };
type Tool = { parameters: unknown; handler(args: unknown, token?: unknown, invocation?: unknown): Promise<Result> };

const sqlite = new DatabaseSync(':memory:');
const guard = <T extends object>(fn: () => T) => { try { return { error: null, ...fn() }; } catch (e) { return { error: { code: 'SQL', message: (e as Error).message } }; } };
const database = {
  open: async () => ({ error: null }),
  migrate: async (dir: string) => guard(() => { for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) sqlite.exec(readFileSync(resolve(dir, f), 'utf8')); return {}; }),
  run: async (sql: string, p: unknown[] = []) => guard(() => { const r = sqlite.prepare(sql).run(...p); return { lastInsertRowid: Number(r.lastInsertRowid), changes: Number(r.changes) }; }),
  get: async (sql: string, p: unknown[] = []) => guard(() => ({ row: sqlite.prepare(sql).get(...p) })),
  all: async (sql: string, p: unknown[] = []) => guard(() => ({ rows: sqlite.prepare(sql).all(...p) })),
};
const tools = new Map<string, Tool>();
/** Any part of the host this file does not look at. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const anything: any = new Proxy(function stand() { /* takes any call */ }, {
  get: (_t, key) => (key === 'then' || typeof key === 'symbol' ? undefined : anything),
  apply: () => anything,
});
const api = new Proxy({
  workspace: { getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }) },
  database, services: undefined, env: { toolPath: EXT }, commands: { executeCommand: async () => undefined, registerCommand: () => ({ dispose() { /* nothing held */ } }) },
  chat: { registerTool: (name: string, tool: Tool) => { tools.set(name, tool); return { dispose() { tools.delete(name); } }; } },
} as Record<string, unknown>, { get: (t, key) => (key in t ? t[key as string] : anything) });
const context = { subscriptions: [] as { dispose?(): void }[] };

const edit = (args: unknown) => tools.get('flashcards.edit')!.handler(args);
const query = (args: unknown, budget = 0) => tools.get('flashcards.query')!.handler(args, null, budget ? { resultCharBudget: budget } : undefined);
const count = (where = '1=1') => (sqlite.prepare(`SELECT COUNT(*) AS n FROM fc_cards WHERE ${where}`).get() as { n: number }).n;
const row = (id: number) => sqlite.prepare('SELECT * FROM fc_cards WHERE id = ?').get(id) as Record<string, string | number> | undefined;
function deck(name: string): number { return Number(sqlite.prepare('INSERT INTO fc_decks (name, created_at) VALUES (?, 1)').run(name).lastInsertRowid); }
function add(deckId: number, front: string, more: Record<string, unknown> = {}): number {
  const c = { deck_id: deckId, front, back: `${front} answer`, created_at: 1, ...more };
  return Number(sqlite.prepare(`INSERT INTO fc_cards (${Object.keys(c).join(',')}) VALUES (${Object.keys(c).map(() => '?').join(',')})`).run(...Object.values(c)).lastInsertRowid);
}

let exam = 0;
let ids: number[] = [];

beforeAll(async () => { await activate(api, context); });
afterAll(async () => { for (const s of context.subscriptions) s?.dispose?.(); await deactivate(); });
beforeEach(() => {
  sqlite.exec('DELETE FROM fc_reviews; DELETE FROM fc_cards; DELETE FROM fc_decks; DELETE FROM fc_card_copies;');
  exam = deck('Exam 7');
  ids = Array.from({ length: 8 }, (_, i) => add(exam, `Question ${i + 1}`, { tags: i < 2 ? 'ch2,mack' : 'ch3' }));
});

describe('a filter that cannot be read selects nothing', () => {
  const wrong: [string, Record<string, unknown>, RegExp][] = [
    ['an unknown key', { deckName: 'Exam 7', tags: ['ch2'] }, /where\.tags is not a field: did you mean tag\?.*where takes deckName, ids, tag/],
    ['a true in quotes', { deckName: 'Exam 7', suspended: 'true' }, /suspended must be true or false, without quotes/],
    ['an id that is none', { deckName: 'Exam 7', ids: ['abc'] }, /ids must be a card id like "#123"; got "abc"/],
    ['two ids in one string', { ids: '#1, #2' }, /must be a card id/],
    ['an unknown flag', { deckName: 'Exam 7', flag: 'purple' }, /flag must be one of none, red, amber, green, blue; got "purple"/],
    ['an unknown recall mode', { deckName: 'Exam 7', recallMode: 'typed' }, /recallMode must be one of recognition, conceptual, list, formula/],
    ['an unknown due window', { deckName: 'Exam 7', due: 'soon' }, /due must be one of now, today, week, new/],
    ['an importance off the scale', { deckName: 'Exam 7', minImportance: 900 }, /minImportance must be a number from 0 to 100/],
  ];
  for (const [what, where, says] of wrong) {
    it(`${what}: delete, update and find refuse it`, async () => {
      for (const r of [await edit({ action: 'delete', where, expectCount: 8 }), await edit({ action: 'update', where, set: { suspended: true }, expectCount: 8 }), await query({ action: 'find', where })]) {
        expect(r.isError).toBe(true);
        expect(r.content).toMatch(says);
      }
      expect(count()).toBe(8);
      expect(count('suspended = 1')).toBe(0);
    });
  }

  it('an empty selector never means every card', async () => {
    for (const where of [undefined, {}, { tag: '', ids: [], deckName: null }, { matchAny: true }]) {
      const r = await edit({ action: 'delete', where });
      expect(r.isError).toBe(true);
      expect(r.content).toMatch(/Nothing was changed.*names cards/);
    }
    expect(count()).toBe(8);
  });

  it('a dryRun that is not a boolean does not run for real', async () => {
    const r = await edit({ action: 'delete', ids: [ids[0]], dryRun: 'true' });
    expect(r.isError).toBe(true);
    expect(count()).toBe(8);
  });

  it('reads ids as a person or a model writes them, and nothing looser', () => {
    expect(['#12', '12', 12, 'card #12', 'Card 12'].map(readCardId)).toEqual([12, 12, 12, 12, 12]);
    for (const v of ['chapter 12', '#12,#13', 0, -1, null, {}]) expect(() => readCardId(v)).toThrow(/card id/);
    expect(readWhere({ tag: '#ch2', flag: 'Red', ids: '#4', state: '' })).toEqual({ tag: 'ch2', flag: 1, ids: [4] });
  });
});

describe('how many cards', () => {
  it('a selector matching more than a few needs its count said, and the right one', async () => {
    const asked = await edit({ action: 'delete', where: { deckName: 'Exam 7' } });
    expect(asked.isError).toBe(true);
    expect(asked.content).toMatch(/matches 8 cards[\s\S]*expectCount: 8/);
    const off = await edit({ action: 'delete', where: { deckName: 'Exam 7' }, expectCount: 5 });
    expect(off.isError).toBe(true);
    expect(off.content).toMatch(/8 cards match, not the 5 expected/);
    expect(count()).toBe(8);
    const preview = await edit({ action: 'delete', where: { deckName: 'Exam 7' }, dryRun: true });
    expect(preview.isError).toBeUndefined();
    expect(preview.content).toMatch(/^Would delete 8 cards[\s\S]*expectCount: 8/);
    const done = await edit({ action: 'delete', where: { deckName: 'Exam 7', tag: 'ch3' }, expectCount: 6 });
    expect(done.content).toMatch(/^Deleted 6 cards[\s\S]*Left: 2 cards in "Exam 7"/);
    expect(count()).toBe(2);
  });

  it('an id no card has stops the call and is named', async () => {
    const r = await edit({ action: 'delete', ids: [ids[0], 99999] });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('no card #99999');
    expect(count()).toBe(8);
  });
});

describe('deleted cards come back', () => {
  it('with their schedule and reviews, into their deck, under their id', async () => {
    const id = add(exam, 'Studied', { state: 'review', stability: 12.5, reps: 3, due_at: 777, tags: 'keep' });
    for (const at of [10, 20, 30]) sqlite.prepare("INSERT INTO fc_reviews (card_id, reviewed_at, rating, interval_before, interval_after, ease_before, ease_after, state_before, state_after) VALUES (?, ?, 3, 1, 2, 2.5, 2.5, 'review', 'review')").run(id, at);
    const before = { ...row(id) };
    const gone = await edit({ action: 'delete', ids: [id] });
    expect(gone.content).toContain(`["#${id}"]`);
    expect(count('front = \'Studied\'')).toBe(0);
    expect((sqlite.prepare('SELECT COUNT(*) AS n FROM fc_reviews').get() as { n: number }).n).toBe(0);
    expect((await query({ action: 'deleted' })).content).toMatch(new RegExp(`^1 card deleted[\\s\\S]*#${id} · Exam 7 · Q: Studied .*3 reviews`));

    // The deck went too: it is made again.
    sqlite.prepare('DELETE FROM fc_cards').run();
    sqlite.prepare('DELETE FROM fc_decks').run();
    const back = await edit({ action: 'restore', ids: [`#${id}`] });
    expect(back.isError).toBeUndefined();
    expect(back.content).toMatch(/Restored 1 card[\s\S]*back in "Exam 7", with 3 reviews/);
    expect({ ...row(id), deck_id: 0 }).toEqual({ ...before, deck_id: 0 });
    expect((sqlite.prepare('SELECT reviewed_at FROM fc_reviews ORDER BY reviewed_at').all() as { reviewed_at: number }[]).map((r) => r.reviewed_at)).toEqual([10, 20, 30]);
    const again = await edit({ action: 'restore', ids: [id] });
    expect(again.isError).toBe(true);
  });

  it('a change from the chat can be undone too, the newest first, and the schedule stays', async () => {
    await edit({ action: 'update', ids: [ids[0]], set: { back: 'First rewrite' } });
    await edit({ action: 'update', ids: [ids[0]], set: { back: 'Second rewrite', removeTags: ['ch2'] } });
    sqlite.prepare('UPDATE fc_cards SET reps = 9 WHERE id = ?').run(ids[0]);
    const r = await edit({ action: 'restore', ids: [ids[0]] });
    expect(r.content).toContain('tags added: ch2');
    expect(row(ids[0])).toMatchObject({ back: 'First rewrite', tags: 'ch2,mack', reps: 9 });
    await edit({ action: 'restore', ids: [ids[0]] });
    expect(row(ids[0])!.back).toBe('Question 1 answer');
  });

  it('a cloze text whose blank was edited away gets its text and its card back together', async () => {
    const one = add(exam, '{{c1::Mack}} and {{c2::Murphy}}', { card_type: 'cloze', note_group: 'g', cloze_index: 1 });
    const two = add(exam, '{{c1::Mack}} and {{c2::Murphy}}', { card_type: 'cloze', note_group: 'g', cloze_index: 2, reps: 4 });
    const r = await edit({ action: 'update', ids: [one], set: { front: '{{c1::Mack}} alone' } });
    expect(r.content).toMatch(new RegExp(`#${two} .*deleted: its blank is no longer in the text`));
    expect(row(two)).toBeUndefined();
    await edit({ action: 'restore', ids: [two] });
    expect(row(one)!.front).toBe('{{c1::Mack}} and {{c2::Murphy}}');
    expect(row(two)).toMatchObject({ front: '{{c1::Mack}} and {{c2::Murphy}}', reps: 4 });
  });

  it('copies older than 30 days are forgotten', async () => {
    const copies = createCardCopies({ run: async (s: string, p: unknown[]) => sqlite.prepare(s).run(...(p ?? [])), get: async (s: string, p: unknown[]) => sqlite.prepare(s).get(...(p ?? [])), all: async (s: string, p: unknown[] = []) => sqlite.prepare(s).all(...p) });
    await copies.keep([ids[0]], Date.now() - 31 * 86_400_000, true);
    await copies.keep([ids[1]], Date.now() - 29 * 86_400_000, true);
    expect((sqlite.prepare('SELECT card_id FROM fc_card_copies').all() as { card_id: number }[]).map((c) => c.card_id)).toEqual([ids[1]]);
  });
});

describe('going back touches only what was done', () => {
  const { fcDeleteCards, fcDeleteDeck } = __testables as { fcDeleteCards(ids: number[]): Promise<void>; fcDeleteDeck(id: number): Promise<number[]> };
  const review = (id: number, at: number) => sqlite.prepare("INSERT INTO fc_reviews (card_id, reviewed_at, rating, interval_before, interval_after, ease_before, ease_after, state_before, state_after) VALUES (?, ?, 3, 1, 2.123456789012345, 2.5, 2.5, 'review', 'review')").run(id, at);
  const all = (sql: string) => (sqlite.prepare(sql).all() as object[]).map((x) => ({ ...x }));
  const TEXT = '{{c1::Mack}} and {{c2::Murphy}}';

  it('undoing an edit does not bring back a sibling deleted since; that one comes back from its deletion, reviews and all', async () => {
    const more = { card_type: 'cloze', note_group: 'g', state: 'review', reps: 3, due_at: 1000 };
    const a = add(exam, TEXT, { ...more, cloze_index: 1 });
    const b = add(exam, TEXT, { ...more, cloze_index: 2 });
    review(b, 5);
    await edit({ action: 'update', ids: [a], set: { back: 'New back' } });
    sqlite.prepare('UPDATE fc_cards SET reps = 9, due_at = 9999 WHERE id = ?').run(b);
    review(b, 6);
    await fcDeleteCards([b]);
    const undone = await edit({ action: 'restore', ids: [a] });
    expect(undone.content).toMatch(/^Restored 1 card/);
    expect(row(a)!.back).toBe(`${TEXT} answer`);
    expect(row(b)).toBeUndefined();
    const back = await edit({ action: 'restore', ids: [b] });
    expect(back.content).toContain('with 2 reviews');
    expect(row(b)).toMatchObject({ reps: 9, due_at: 9999, back: 'New back' });
    // The edit it was in can then be undone on it too.
    await edit({ action: 'restore', ids: [b] });
    expect(row(b)).toMatchObject({ reps: 9, back: `${TEXT} answer` });
    expect(all('SELECT * FROM fc_reviews')).toHaveLength(2);
  });

  it('undoing an edit keeps what the person changed since, and names it with what it was', async () => {
    await edit({ action: 'update', ids: [ids[0]], set: { addTags: ['x'], back: 'From the chat' } });
    sqlite.prepare("UPDATE fc_cards SET back = 'Typed by hand afterwards', suspended = 1 WHERE id = ?").run(ids[0]);
    const r = await edit({ action: 'restore', ids: [ids[0]] });
    expect(row(ids[0])).toMatchObject({ back: 'Typed by hand afterwards', suspended: 1, tags: 'ch2,mack' });
    expect(r.content).toMatch(/Left as they are now[\s\S]*back \(before the change: Question 1 answer\)/);
    // Nothing at all to put back is not a success, and the copy stays.
    await edit({ action: 'update', ids: [ids[1]], set: { back: 'From the chat' } });
    sqlite.prepare("UPDATE fc_cards SET back = 'Mine' WHERE id = ?").run(ids[1]);
    expect(await edit({ action: 'restore', ids: [ids[1]] })).toMatchObject({ isError: true, content: expect.stringContaining('Nothing was put back') });
    sqlite.prepare("UPDATE fc_cards SET back = 'From the chat' WHERE id = ?").run(ids[1]);
    await edit({ action: 'restore', ids: [ids[1]] });
    expect(row(ids[1])!.back).toBe('Question 2 answer');
  });

  it('a restore can be taken back, on a card that was there, one brought back, and one it removed', async () => {
    const a = add(exam, TEXT, { card_type: 'cloze', note_group: 'g', cloze_index: 1 });
    const b = add(exam, TEXT, { card_type: 'cloze', note_group: 'g', cloze_index: 2 });
    review(b, 5);
    const before = all('SELECT * FROM fc_cards ORDER BY id');
    await edit({ action: 'update', ids: [a], set: { front: '{{c1::Mack}} and {{c3::Hurlimann}}' } });
    const edited = all('SELECT * FROM fc_cards ORDER BY id');
    expect(edited).not.toEqual(before);
    for (let i = 0; i < 2; i++) {
      await edit({ action: 'restore', ids: [a] });
      expect(all('SELECT * FROM fc_cards ORDER BY id')).toEqual(before);
      expect(all('SELECT * FROM fc_reviews')).toHaveLength(1);
      expect((await edit({ action: 'restore', ids: [a], redo: true })).isError).toBeUndefined();
      expect(all('SELECT * FROM fc_cards ORDER BY id')).toEqual(edited);
    }
  });

  it('a card is not listed as deleted, or brought back, from an edit copy', async () => {
    await edit({ action: 'update', ids: [ids[0]], set: { addTags: ['x'] } });
    sqlite.prepare('DELETE FROM fc_cards WHERE id = ?').run(ids[0]);
    expect((await query({ action: 'deleted' })).content).toBe('No card was deleted in the last 30 days.');
    expect((await edit({ action: 'restore', ids: [ids[0]] })).isError).toBe(true);
    expect(row(ids[0])).toBeUndefined();
  });

  it('a deck of 2,000 cards is deleted and comes back whole, but not with a card deleted from it before', async () => {
    const big = deck('Big');
    sqlite.prepare('UPDATE fc_decks SET exam_date = 777, desired_retention = 0.93, study_apart = 1 WHERE id = ?').run(big);
    sqlite.exec('BEGIN');
    const made = Array.from({ length: 2000 }, (_, i) => add(big, `Big ${i}`, { stability: i / 7, reps: 3, tags: 't' }));
    for (const id of made) for (const at of [1, 2, 3]) review(id, at);
    sqlite.exec('COMMIT');
    await fcDeleteCards([made[0]]);
    // An edit from before, so an older text is in the copies as well.
    await edit({ action: 'update', ids: [made[1]], set: { back: 'Newer' } });
    const was = [all('SELECT * FROM fc_cards ORDER BY id'), all('SELECT * FROM fc_decks ORDER BY id'), all('SELECT * FROM fc_reviews ORDER BY id')];
    expect(await fcDeleteDeck(big)).toHaveLength(1999);
    expect(count()).toBe(8);
    const listed = (await query({ action: 'deleted' })).content;
    expect(listed).toMatch(/^Deck "Big" was deleted with 1999 cards/);
    expect(listed).toContain('1 card deleted in the last 30 days');
    const r = await edit({ action: 'restore', deckName: 'big' });
    expect(r.content).toMatch(/^Restored 1999 cards/);
    expect([all('SELECT * FROM fc_cards ORDER BY id'), all('SELECT * FROM fc_decks ORDER BY id'), all('SELECT * FROM fc_reviews ORDER BY id')]).toEqual(was);
    expect(row(made[0])).toBeUndefined();
  });
});

describe('merge', () => {
  it('refuses to keep one card of a note while deleting its sibling', async () => {
    const a = add(exam, 'Term', { back: 'Meaning', card_type: 'reverse', note_group: 'r' });
    const b = add(exam, 'Meaning', { back: 'Term', card_type: 'reverse', note_group: 'r' });
    for (const args of [{ action: 'merge', keepId: `#${a}`, mergeIds: [`#${b}`] }, { action: 'apply', changes: [{ op: 'merge', keepId: `#${a}`, mergeIds: [`#${b}`] }] }]) {
      const r = await edit(args);
      expect(r.isError).toBe(true);
      expect(r.content).toMatch(/cards of one note/);
    }
    expect(row(a)).toBeTruthy();
    expect(row(b)).toBeTruthy();
  });

  it('names every card deleted, siblings too, and the text the kept card does not hold', async () => {
    const x = add(exam, 'Term', { back: 'Only here', card_type: 'reverse', note_group: 'r', tags: 'extra' });
    const y = add(exam, 'Only here', { back: 'Term', card_type: 'reverse', note_group: 'r' });
    const r = await edit({ action: 'merge', keepId: ids[0], mergeIds: [x] });
    expect(r.content).toMatch(new RegExp(`^Merged #${x}, #${y} into #${ids[0]}`));
    expect(r.content).toMatch(new RegExp(`Not in the kept card[\\s\\S]*#${x} Q: Term · A: Only here`));
    expect(row(ids[0])!.tags).toBe('ch2,mack,extra');
    expect(row(y)).toBeUndefined();
  });
});

describe('update leaves what it does not name', () => {
  it('a list of tags that would drop others is refused; add, remove and an asked-for replace work', async () => {
    const lossy = await edit({ action: 'update', ids: [ids[0], ids[2]], set: { tags: ['exam'] } });
    expect(lossy.isError).toBe(true);
    expect(lossy.content).toMatch(/2 cards would lose ch2, mack, ch3[\s\S]*addTags/);
    expect(row(ids[0])!.tags).toBe('ch2,mack');
    expect((await edit({ action: 'update', ids: [ids[0]], set: { addTags: ['exam'], removeTags: ['mack'] } })).content).toMatch(/tags removed: mack; tags added: exam; tags now: ch2, exam/);
    expect(row(ids[0])!.tags).toBe('ch2,exam');
    expect((await edit({ action: 'update', ids: [ids[0]], set: { tags: ['only'], replaceTags: true } })).content).toContain('tags removed: ch2, exam');
    expect(row(ids[0])!.tags).toBe('only');
  });

  it('an unknown flag, recall mode or field changes nothing', async () => {
    sqlite.prepare("UPDATE fc_cards SET flag = 1, recall_mode = 'list' WHERE id = ?").run(ids[0]);
    for (const [set, says] of [[{ flag: 'orange' }, /flag must be one of/], [{ recallMode: 'typed' }, /recallMode must be one of/], [{ answer: 'x', flag: 'red' }, /set\.answer is not a field: did you mean back\?/], [{ importance: 'high' }, /importance must be a number/]] as const) {
      const r = await edit({ action: 'update', ids: [ids[0]], set });
      expect(r.isError).toBe(true);
      expect(r.content).toMatch(says);
    }
    expect(row(ids[0])).toMatchObject({ flag: 1, recall_mode: 'list' });
  });

  it('null and "" leave a field alone; clear empties it', async () => {
    sqlite.prepare("UPDATE fc_cards SET notes = 'mine', importance = 40 WHERE id = ?").run(ids[0]);
    await edit({ action: 'update', ids: [ids[0]], set: { notes: '', importance: null, back: 'New back', rubric: [] } });
    expect(row(ids[0])).toMatchObject({ notes: 'mine', importance: 40, back: 'New back' });
    await edit({ action: 'update', ids: [ids[0]], set: { clear: ['notes', 'importance'] } });
    expect(row(ids[0])).toMatchObject({ notes: '', importance: 0 });
  });

  it('a long back that would shrink to a line is refused with what it says; notes never overwrite several cards', async () => {
    const long = add(exam, 'Long', { back: 'The method blends expected and actual emergence. '.repeat(20), notes: 'n1' });
    const r = await edit({ action: 'update', ids: [long], set: { back: 'Blends the two.' } });
    expect(r.isError).toBe(true);
    expect(r.content).toMatch(/15 characters where the card has 980[\s\S]*The method blends/);
    expect((await edit({ action: 'update', ids: [long], set: { back: 'Blends the two.', shorten: true } })).isError).toBeUndefined();
    const notes = await edit({ action: 'update', ids: [long, ids[0]], set: { notes: 'same for all' } });
    expect(notes.isError).toBe(true);
    expect(row(long)!.notes).toBe('n1');
  });

  it('nothing changed is not a success, and leaves no copy behind', async () => {
    const r = await edit({ action: 'update', ids: [ids[0]], set: { addTags: ['ch2'] } });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('already says that');
    expect((sqlite.prepare('SELECT COUNT(*) AS n FROM fc_card_copies').get() as { n: number }).n).toBe(0);
  });

  it('a batch with one change that cannot be done writes none of them', async () => {
    const r = await edit({ action: 'apply', changes: [{ op: 'update', ids: [ids[0]], set: { flag: 'red' } }, { op: 'delete', ids: [ids[1]] }, { op: 'update', ids: [ids[1]], set: { flag: 'red' } }] });
    expect(r.isError).toBe(true);
    expect(r.content).toMatch(/3\. FAILED: #\d+ would already be deleted by change 2/);
    expect(count('flag = 1')).toBe(0);
    expect(count()).toBe(8);
    const ok = await edit({ action: 'apply', changes: [{ op: 'update', ids: [ids[0]], set: { flag: 'red' } }, { op: 'delete', ids: [ids[1]] }] });
    expect(ok.content).toContain(`["#${ids[0]}","#${ids[1]}"]`);
    await edit({ action: 'restore', ids: [ids[0], ids[1]] });
    expect(count('flag = 1')).toBe(0);
    expect(count()).toBe(8);
  });
});

describe('create', () => {
  const card = (n: number) => ({ front: `New ${n}`, back: `Back ${n}` });
  it('makes every card sent, or says one call takes fewer', async () => {
    const r = await edit({ action: 'create', deckName: 'Big', cards: Array.from({ length: 120 }, (_, i) => card(i)) });
    expect(r.content).toMatch(/^Created 120 cards in deck "Big", a new deck/);
    expect(count("front LIKE 'New %'")).toBe(120);
    const over = await edit({ action: 'create', deckName: 'Bigger', cards: Array.from({ length: 501 }, (_, i) => card(i)) });
    expect(over.isError).toBe(true);
    expect(over.content).toContain('501 cards were sent');
  });

  it('names each card it could not make; all bad is an error and makes no deck', async () => {
    const some = await edit({ action: 'create', deckName: 'Exam 7', cards: [card(1), { front: 'No back' }, { ...card(3), recallMode: 'typed' }, { ...card(4), tags: 'ch2' }] });
    expect(some.content).toMatch(/^Created 1 of 4 cards[\s\S]*card 2 has no back[\s\S]*card 3\.recallMode must be one of[\s\S]*card 4\.tags must be a list/);
    const none = await edit({ action: 'create', deckName: 'Empty', cards: [{ front: 'x' }, { question: 'y', answer: 'z' }] });
    expect(none.isError).toBe(true);
    expect(none.content).toMatch(/card 2\.question is not a field: did you mean front\?/);
    expect((sqlite.prepare("SELECT COUNT(*) AS n FROM fc_decks WHERE name = 'Empty'").get() as { n: number }).n).toBe(0);
  });

  it('the same call sent twice makes nothing the second time', async () => {
    const args = { action: 'create', deckName: 'Exam 7', cards: [card(1), card(2)] };
    await edit(args);
    const again = await edit(args);
    expect(again.isError).toBe(true);
    expect(again.content).toContain('in "Exam 7" already');
    expect(count()).toBe(10);
    expect((await edit({ ...args, cards: [card(2), card(3)] })).content).toMatch(/^Created 1 of 2 cards[\s\S]*card 1 is in the deck already, as #\d+/);
  });
});

describe('a read that stops early says so', () => {
  it('gives the total and the offset that goes on, also when the chat has little room', async () => {
    const first = await query({ action: 'find', deckName: 'Exam 7', limit: 3 });
    expect(first.content).toMatch(/^8 matches, first 3:[\s\S]*5 more\. To read on, call again with offset: 3\./);
    const last = await query({ action: 'find', deckName: 'Exam 7', limit: 3, offset: 6 });
    expect(last.content).toMatch(/^8 matches, 7 to 8:/);
    expect(last.content).not.toContain('To read on');
    const tight = await query({ action: 'find', deckName: 'Exam 7' }, 1100);
    expect(tight.content.length).toBeLessThanOrEqual(1100);
    expect(tight.content).toMatch(/To read on, call again with offset: \d+/);
  });

  it('an action that cannot filter by what was given says so; a missing id is named', async () => {
    const r = await query({ action: 'stats', deckName: 'Exam 7' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('cannot filter by deckName');
    const read = await query({ action: 'card', ids: [ids[0], 99999] });
    expect(read.content).toContain(`Card #${ids[0]}`);
    expect(read.content).toContain('No card #99999.');
  });
});

describe('the check every model call passes, and the tools behind it, read the same calls', () => {
  const viaChat = async (name: string, args: Record<string, unknown>): Promise<Result> => {
    const read = checkToolArguments(name, tools.get(name)!.parameters, args);
    return read.problem !== undefined ? { content: `CHECK ${read.problem}`, isError: true } : tools.get(name)!.handler(read.args);
  };
  it('one id or tag for a list, numbers in quotes, JSON text and null all arrive as meant', async () => {
    const calls: [string, Record<string, unknown>, RegExp][] = [
      ['flashcards.query', { action: 'find', where: '{"tag":"ch2"}', limit: '1', text: null, flag: null }, /^2 matches, first 1/],
      ['flashcards.query', { action: 'card', ids: `#${ids[0]}` }, /^Card #/],
      ['flashcards.query', { action: 'find', deckName: 'Exam 7', suspended: 'false', state: 'New', due: '' }, /^8 matches/],
      ['flashcards.edit', { action: 'update', ids: [ids[0]], set: { addTags: 'one, two', flag: 'Red', importance: '40', rubric: 'a\nb', notes: null, clear: null }, where: null }, /flag none → Red[\s\S]*importance 0 → 40[\s\S]*rubric 0 points → 2/],
      ['flashcards.edit', { action: 'update', ids: `#${ids[0]}`, set: { clear: 'flag' } }, /flag Red → none/],
      ['flashcards.edit', { action: 'delete', where: { tag: 'ch3' }, expectCount: '6', dryRun: 'true' }, /^Would delete 6 cards/],
      ['flashcards.edit', { action: 'merge', keepId: ids[0], mergeIds: `#${ids[1]}` }, /^Merged/],
      ['flashcards.edit', { action: 'restore', ids: [String(ids[1])], cards: null }, /^Restored 1 card/],
      ['flashcards.edit', { action: 'create', deckName: 'Exam 7', cards: [{ front: 'F', back: 'B', tags: 'x' }, { front: 'No back' }, { front: 'F2', back: 'B', recallMode: 'typed' }, { front: 'F3', back: 'B', hint: 'h' }] }, /^Created 1 of 4 cards[\s\S]*card 2 has no back[\s\S]*card 3\.recallMode[\s\S]*card 4\.hint is not a field/],
    ];
    for (const [name, args, says] of calls) expect((await viaChat(name, args)).content).toMatch(says);
    expect(row(ids[0])!.tags).toBe('ch2,mack,one,two');
  });
});
