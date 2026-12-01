// companion.js — what Flashcards tells the companion while it runs: its
// cards (found by search and read by the AI) and the review that is due as
// something expected. Both leave with the extension. The shaping is pure and
// tested in tests/unit/companionTools.test.ts.

const like = (query) => `%${String(query).replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

/** Each word of the query must be somewhere in the card's front, its back or its deck's name. */
export function fcCompanionSearch(query, limit) {
  const words = String(query).split(/\s+/).filter(Boolean).slice(0, 8);
  const one = `(COALESCE(c.front,'') || ' ' || COALESCE(c.back,'') || ' ' || d.name) LIKE ? ESCAPE '\\'`;
  return {
    sql: `SELECT c.id, c.front, c.back, c.due_at, c.last_reviewed_at, d.name AS deck
  FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id
  WHERE d.archived = 0${words.map(() => ` AND ${one}`).join('')}
  ORDER BY COALESCE(c.last_reviewed_at, 0) DESC LIMIT ?`,
    params: [...words.map(like), limit],
  };
}

export const FC_COMPANION_RECENT_SQL = `
  SELECT c.id, c.front, c.back, c.due_at, c.last_reviewed_at, d.name AS deck
  FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id
  WHERE d.archived = 0 ORDER BY COALESCE(c.last_reviewed_at, 0) DESC, c.id DESC LIMIT ?`;

export const FC_COMPANION_NEXT_DUE_SQL = `
  SELECT MIN(c.due_at) AS next FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id
  WHERE d.archived = 0 AND c.suspended = 0 AND c.state != 'new' AND c.due_at > ?`;

const plain = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** A card as a record: its front is its title, its back its text. */
export function fcCompanionRecord(row) {
  const front = plain(row.front);
  return {
    id: String(row.id),
    title: front.length > 140 ? `${front.slice(0, 139)}…` : front || `Card ${row.id}`,
    text: `Deck: ${row.deck}. Back: ${plain(row.back)}`.slice(0, 600),
    uri: `parallx://flashcards/card/${row.id}`,
    ...(row.last_reviewed_at ? { updatedAt: row.last_reviewed_at } : {}),
  };
}

/**
 * The review as something expected. Due is what Flashcards' own screen calls
 * due now (cards in learning or review whose time has come); new cards wait
 * apart and are said, not counted as due.
 */
export function fcCompanionExpectations({ due, fresh, next }) {
  const n = Math.max(0, due || 0);
  const waiting = Math.max(0, fresh || 0);
  const also = waiting > 0 ? `${waiting} new ${waiting === 1 ? 'card waits' : 'cards wait'} to be started.` : undefined;
  if (n > 0) {
    return [{ id: 'review', objective: `Review ${n} ${n === 1 ? 'card that is' : 'cards that are'} due`, state: 'due', ...(also ? { detail: also } : {}) }];
  }
  if (typeof next === 'number' && next > 0) {
    return [{ id: 'review', objective: 'Review the next card when it falls due', dueAt: next, ...(also ? { detail: also } : {}) }];
  }
  return [];
}

export function fcRegisterCompanion(api, context, { all, today, onData, now = () => Date.now() }) {
  const companion = api.companion;
  if (!companion) return;
  if (typeof companion.registerRecords === 'function') {
    context.subscriptions.push(companion.registerRecords({
      kind: 'card',
      label: 'Flashcards',
      search: async (query, limit) => { const q = fcCompanionSearch(query, limit); return (await all(q.sql, q.params)).map(fcCompanionRecord); },
      recent: async (limit) => (await all(FC_COMPANION_RECENT_SQL, [limit])).map(fcCompanionRecord),
    }));
  }
  if (typeof companion.registerExpectations === 'function') {
    context.subscriptions.push(companion.registerExpectations({
      list: async () => {
        const [counts, rows] = await Promise.all([today(), all(FC_COMPANION_NEXT_DUE_SQL, [now()])]);
        return fcCompanionExpectations({ due: (counts?.learnCount || 0) + (counts?.reviewCount || 0), fresh: counts?.newCount, next: rows?.[0]?.next });
      },
      onDidChange: onData,
    }));
  }
}
