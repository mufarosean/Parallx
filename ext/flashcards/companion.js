// companion.js — what Flashcards tells the companion while it runs: its
// cards (found by search and read by the AI) and the review that is due as
// something expected. Both leave with the extension. The shaping is pure and
// tested in tests/unit/flashcardsCompanion.test.ts.

export const FC_COMPANION_SEARCH_SQL = `
  SELECT c.id, c.front, c.back, c.due_at, c.last_reviewed_at, d.name AS deck
  FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id
  WHERE d.archived = 0 AND (c.front LIKE ? ESCAPE '\\' OR c.back LIKE ? ESCAPE '\\')
  ORDER BY COALESCE(c.last_reviewed_at, 0) DESC LIMIT ?`;

export const FC_COMPANION_RECENT_SQL = `
  SELECT c.id, c.front, c.back, c.due_at, c.last_reviewed_at, d.name AS deck
  FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id
  WHERE d.archived = 0 ORDER BY COALESCE(c.last_reviewed_at, 0) DESC, c.id DESC LIMIT ?`;

export const FC_COMPANION_NEXT_DUE_SQL = `
  SELECT MIN(c.due_at) AS next FROM fc_cards c JOIN fc_decks d ON d.id = c.deck_id
  WHERE d.archived = 0 AND c.due_at > ?`;

const plain = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const like = (query) => `%${String(query).replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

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

/** The review as something expected: due now when cards wait, else when the next one falls due. */
export function fcCompanionExpectations({ dueTotal, served, next }) {
  const due = Math.max(0, dueTotal || 0);
  if (due > 0) {
    const today = Math.max(0, served || 0);
    return [{
      id: 'review',
      objective: `Review ${due} ${due === 1 ? 'card that is' : 'cards that are'} due`,
      state: 'due',
      detail: today < due ? `${today} of them are in today's session; the rest wait behind the daily limits.` : undefined,
    }];
  }
  if (typeof next === 'number' && next > 0) return [{ id: 'review', objective: 'Review the next card when it falls due', dueAt: next }];
  return [];
}

export function fcRegisterCompanion(api, context, { all, today, onData, now = () => Date.now() }) {
  const companion = api.companion;
  if (!companion) return;
  if (typeof companion.registerRecords === 'function') {
    context.subscriptions.push(companion.registerRecords({
      kind: 'card',
      label: 'Flashcards',
      search: async (query, limit) => (await all(FC_COMPANION_SEARCH_SQL, [like(query), like(query), limit])).map(fcCompanionRecord),
      recent: async (limit) => (await all(FC_COMPANION_RECENT_SQL, [limit])).map(fcCompanionRecord),
    }));
  }
  if (typeof companion.registerExpectations === 'function') {
    context.subscriptions.push(companion.registerExpectations({
      list: async () => {
        const [t, rows] = await Promise.all([today(), all(FC_COMPANION_NEXT_DUE_SQL, [now()])]);
        return fcCompanionExpectations({ dueTotal: t?.counts?.dueTotal, served: t?.served, next: rows?.[0]?.next });
      },
      onDidChange: onData,
    }));
  }
}
