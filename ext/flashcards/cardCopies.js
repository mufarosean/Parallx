// cardCopies.js — the way back: cards as they were, kept for 30 days
//
// Every delete, and every change the chat makes, first keeps a copy of the
// card (fc_card_copies, migration 010) that says what was done to it:
//   • deleted: restoring brings it back with its text, its schedule and its
//     reviews, under the same id, into its deck (made again when it is gone);
//   • changed: undoing puts back only the fields that change wrote, and only
//     where they still say what it wrote. What the person changed since, and
//     the schedule, stay. It never brings back a card the change did not delete;
//   • added: a card the change made (a new blank in a cloze text) goes with it.
// Cards of one note change together, so they go back together. A restore is
// itself such a change, so it can be taken back (`redo`). Each write is one
// transaction: a card is never gone without its copy.

const KEPT_MS = 30 * 24 * 60 * 60 * 1000;
/** Placeholders in one statement, under SQLite's 32,766. */
const PARAMS = 9000;
/** What a change can write: everything but the schedule. */
const CONTENT = ['deck_id', 'front', 'back', 'notes', 'tags', 'suspended', 'flag', 'importance', 'importance_reason', 'recall_mode', 'rubric', 'card_type', 'note_group', 'cloze_index'];

const marks = (list) => list.map(() => '?').join(',');
function inChunks(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
const contentOf = (row) => Object.fromEntries(CONTENT.filter((c) => c in row).map((c) => [c, row[c]]));
const differ = (a, b) => CONTENT.filter((c) => c in a && a[c] !== b[c]);

/** Statements that insert `rows` (plain objects) into a table, many to a statement. */
function inserts(table, rows, tail = '') {
  const byShape = new Map();
  for (const r of rows) { const k = Object.keys(r).join(); byShape.set(k, [...(byShape.get(k) || []), r]); }
  return [...byShape.values()].flatMap((same) => {
    const cols = Object.keys(same[0]);
    return inChunks(same, Math.max(1, Math.floor(PARAMS / cols.length))).map((part) => ({
      sql: `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${part.map(() => `(${marks(cols)})`).join(', ')} ${tail}`,
      params: part.flatMap((r) => cols.map((c) => r[c])),
    }));
  });
}
const deletes = (table, column, values) => inChunks(values, PARAMS).map((part) => ({ sql: `DELETE FROM ${table} WHERE ${column} IN (${marks(part)})`, params: part }));

/** `db` is { run, all, writeAll }: `writeAll(statements)` writes all of them or none. */
export function createCardCopies(db) {
  let lastStamp = 0;
  const write = async (statements) => {
    if (!statements.length) return;
    if (db.writeAll) await db.writeAll(statements);
    else for (const s of statements) await db.run(s.sql, s.params);
  };
  /** Rows of a table whose column holds one of these values. */
  const rowsIn = async (what, table, column, values) => {
    const out = [];
    for (const part of inChunks([...new Set(values)], PARAMS)) out.push(...await db.all(`SELECT ${what} FROM ${table} WHERE ${column} IN (${marks(part)})`, part));
    return out;
  };
  const cardsById = async (ids) => new Map((await rowsIn('*', 'fc_cards', 'id', ids)).map((r) => [r.id, { ...r }]));
  const decksById = async () => new Map((await db.all('SELECT * FROM fc_decks')).map((d) => [d.id, { ...d }]));
  const reviewsOf = async (ids) => {
    const out = new Map();
    for (const r of await rowsIn('*', 'fc_reviews', 'card_id', ids)) { if (!out.has(r.card_id)) out.set(r.card_id, []); out.get(r.card_id).push(r); }
    return out;
  };
  const copyRow = (card, at, kind, by, deck, more = {}) => ({
    card_id: card.id, kept_at: at, kind, made_by: by, note_group: more.group ?? (card.note_group || ''), deck: JSON.stringify(deck || {}), card: JSON.stringify(card),
    after: more.after ? JSON.stringify(contentOf(more.after)) : '', reviews: JSON.stringify(more.reviews || []),
  });

  /** The statements that keep these cards as they are now. */
  async function copiesOf(ids, at, kind, by) {
    const [cards, decks, reviews] = [await cardsById(ids), await decksById(), kind === 'deleted' ? await reviewsOf(ids) : new Map()];
    // Changed and then deleted by one change: what it was before the change, deleted.
    return inserts('fc_card_copies', [...cards.values()].map((c) => copyRow(c, at, kind, by, decks.get(c.deck_id), { reviews: reviews.get(c.id) })),
      `ON CONFLICT(card_id, kept_at) DO UPDATE SET kind = excluded.kind, made_by = excluded.made_by, reviews = excluded.reviews WHERE excluded.kind = 'deleted'`);
  }

  const forgetOld = () => db.run('DELETE FROM fc_card_copies WHERE kept_at < ?', [Date.now() - KEPT_MS]);

  /** The copies a restore of these ids uses, the newest change first, and the ids that have none. */
  async function chosen(ids, live, redo) {
    const metas = (await rowsIn('rowid AS rid, card_id, kept_at, kind, made_by, note_group', 'fc_card_copies', 'card_id', ids)).sort((a, b) => b.kept_at - a.kept_at);
    const byCard = new Map();
    for (const m of metas) { if (!byCard.has(m.card_id)) byCard.set(m.card_id, []); byCard.get(m.card_id).push(m); }
    const picked = []; const missing = [];
    for (const id of ids) {
      const fits = live.has(id)
        ? (m) => (redo ? m.made_by === 'restore' && m.kind !== 'deleted' : m.made_by !== 'restore' && m.kind === 'changed')
        : (m) => m.kind === 'deleted';
      const m = (byCard.get(id) || []).find(fits);
      if (m) picked.push(m); else missing.push(id);
    }
    const rids = new Set(picked.map((m) => m.rid));
    const notes = new Set(picked.filter((m) => m.note_group).map((m) => `${m.kept_at} ${m.note_group}`));
    const mates = notes.size ? await rowsIn('rowid AS rid, kept_at, note_group', 'fc_card_copies', 'kept_at', picked.filter((m) => m.note_group).map((m) => m.kept_at)) : [];
    for (const m of mates) if (notes.has(`${m.kept_at} ${m.note_group}`)) rids.add(m.rid);
    const rows = await rowsIn('rowid AS rid, *', 'fc_card_copies', 'rowid', [...rids]);
    return { missing, rows: rows.sort((a, b) => b.kept_at - a.kept_at || a.card_id - b.card_id) };
  }

  const self = {
    /** One number for all the copies a change makes. */
    stamp() { lastStamp = Math.max(Date.now(), lastStamp + 1); return lastStamp; },

    /** Keep these cards as they are now; `going` when they are about to be deleted. */
    async keep(ids, at, going) {
      if (!ids.length) return;
      await write(await copiesOf(ids, at, going ? 'deleted' : 'changed', 'edit'));
      await forgetOld();
    },

    /** Delete these cards, each with its copy, and with `deckId` that deck too. */
    async remove(ids, at, deckId = null) {
      await write([
        ...await copiesOf(ids, at, 'deleted', deckId == null ? 'edit' : 'deck'), ...deletes('fc_cards', 'id', ids),
        ...(deckId == null ? [] : [{ sql: 'DELETE FROM fc_decks WHERE id = ?', params: [deckId] }]),
      ]);
      await forgetOld();
    },

    /**
     * After a change is written: what each card says now, which is what undoing
     * it compares with; the cards it added to a note; and no copy of a card it
     * left as it was, for going back would then be a step that does nothing.
     */
    async settle(at) {
      const copies = await db.all('SELECT card_id, kind, note_group, card FROM fc_card_copies WHERE kept_at = ?', [at]);
      const changed = copies.filter((c) => c.kind === 'changed');
      if (!changed.length) return;
      const live = await cardsById(changed.map((c) => c.card_id));
      const same = []; const out = [];
      for (const c of changed) {
        const now = live.get(c.card_id);
        if (!now) continue;
        if (differ(JSON.parse(c.card), now).length) out.push({ sql: 'UPDATE fc_card_copies SET after = ? WHERE card_id = ? AND kept_at = ?', params: [JSON.stringify(contentOf(now)), c.card_id, at] });
        else same.push(c.card_id);
      }
      const known = new Set(copies.map((c) => c.card_id));
      const added = (await rowsIn('*', 'fc_cards', 'note_group', changed.map((c) => c.note_group).filter(Boolean))).filter((r) => !known.has(r.id));
      const decks = await decksById();
      out.push(...inserts('fc_card_copies', added.map((r) => copyRow(r, at, 'added', 'edit', decks.get(r.deck_id), { after: r }))));
      for (const part of inChunks(same, PARAMS - 1)) out.push({ sql: `DELETE FROM fc_card_copies WHERE kept_at = ? AND card_id IN (${marks(part)})`, params: [at, ...part] });
      await write(out);
    },

    forgetOld,

    /**
     * What was deleted and can still be put back, the last deleted first:
     * `{ decks: [{ name, at, ids }], cards: [{ id, front, back, deckName, at, reviews }] }`,
     * the cards of a deck deleted whole under their deck.
     */
    async deleted() {
      const rows = await db.all(`SELECT card_id, MAX(kept_at) AS at, made_by, deck, card, json_array_length(reviews) AS reviews FROM fc_card_copies
        WHERE kind = 'deleted' AND card_id NOT IN (SELECT id FROM fc_cards) GROUP BY card_id ORDER BY at DESC, card_id`);
      const decks = new Map(); const cards = [];
      for (const r of rows) {
        const name = JSON.parse(r.deck).name || '';
        if (r.made_by === 'deck') { if (!decks.has(r.at)) decks.set(r.at, { name, at: r.at, ids: [] }); decks.get(r.at).ids.push(r.card_id); continue; }
        const c = JSON.parse(r.card);
        cards.push({ id: r.card_id, front: c.front, back: c.back, deckName: name, at: r.at, reviews: r.reviews });
      }
      return { decks: [...decks.values()], cards };
    },

    /**
     * Bring deleted cards back, and undo the last change of those still there
     * (`redo`: take back their last restore instead). Nothing is written when
     * an id has nothing to go back to (`missing`), or with `dry`.
     * `{ missing, back: [{ id, reviews }], undone: [ids], removed: [ids the
     * change had added], left: [{ id, fields: { column: what it was } }] }`,
     * `left` the fields changed since, which stay.
     */
    async restore(ids, { redo = false, dry = false } = {}) {
      const asked = await cardsById(ids);
      const { missing, rows } = await chosen(ids, asked, redo);
      const none = { missing, back: [], undone: [], removed: [], left: [] };
      if (missing.length || dry) return none;
      const first = await cardsById(rows.map((r) => r.card_id));
      const now = new Map([...first].map(([id, c]) => [id, { ...c }]));
      const decks = await decksById();
      const newDecks = []; const reviews = new Map(); const left = new Map(); const used = [];
      const deckFor = (text) => {
        const deck = JSON.parse(text);
        if (decks.has(deck.id)) return deck.id;
        const twin = [...decks.values()].find((d) => !d.archived && String(d.name).toLowerCase() === String(deck.name).toLowerCase());
        if (twin) return twin.id;
        decks.set(deck.id, deck); newDecks.push(deck);
        return deck.id;
      };
      for (const copy of rows) {
        const id = copy.card_id;
        const live = now.get(id);
        const card = JSON.parse(copy.card);
        if (copy.kind === 'deleted') {
          if (live) continue;
          now.set(id, { ...card, deck_id: deckFor(copy.deck) });
          reviews.set(id, JSON.parse(copy.reviews));
        } else if (!live) {
          // Deleted since, by something else: that is its own step back.
          if (copy.kind === 'changed') continue;
        } else {
          const after = copy.after ? JSON.parse(copy.after) : {};
          if (copy.kind === 'added') {
            if (live.front !== after.front || live.back !== after.back) { left.set(id, {}); continue; }
            now.delete(id);
          } else {
            const wrote = copy.after ? differ(card, after) : differ(card, live);
            const put = wrote.filter((c) => copy.after && live[c] === after[c]);
            const since = wrote.filter((c) => !put.includes(c) && live[c] !== card[c]);
            for (const c of put) live[c] = c === 'deck_id' ? deckFor(copy.deck) : card[c];
            if (since.length) left.set(id, { ...left.get(id), ...Object.fromEntries(since.map((c) => [c, c === 'deck_id' ? JSON.parse(copy.deck).name : card[c]])) });
            if (since.length && !put.length) continue;
          }
        }
        used.push(copy.rid);
      }
      const back = [...now.keys()].filter((id) => !first.has(id));
      const removed = [...first.keys()].filter((id) => !now.has(id));
      const undone = [...now.keys()].filter((id) => first.has(id) && differ(now.get(id), first.get(id)).length);
      const at = self.stamp();
      const by = redo ? 'edit' : 'restore';
      const theirs = await reviewsOf(removed);
      const kept = [
        ...undone.map((id) => copyRow(first.get(id), at, 'changed', by, decks.get(first.get(id).deck_id), { after: now.get(id), group: first.get(id).note_group || now.get(id).note_group || '' })),
        ...back.map((id) => copyRow(now.get(id), at, 'added', by, decks.get(now.get(id).deck_id), { after: now.get(id) })),
        ...removed.map((id) => copyRow(first.get(id), at, 'deleted', by, decks.get(first.get(id).deck_id), { reviews: theirs.get(id) })),
      ];
      await write([
        ...inserts('fc_decks', newDecks), ...inserts('fc_cards', back.map((id) => now.get(id))), ...inserts('fc_reviews', back.flatMap((id) => reviews.get(id) || [])),
        ...undone.map((id) => { const cols = differ(now.get(id), first.get(id)); return { sql: `UPDATE fc_cards SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, params: [...cols.map((c) => now.get(id)[c]), id] }; }),
        ...inserts('fc_card_copies', kept), ...deletes('fc_cards', 'id', removed), ...deletes('fc_card_copies', 'rowid', used),
      ]);
      return { ...none, back: back.map((id) => ({ id, reviews: (reviews.get(id) || []).length })), undone, removed, left: [...left].map(([id, fields]) => ({ id, fields })) };
    },
  };
  return self;
}
