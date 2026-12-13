// Sending a session's missed concepts as cards, once for each draw.
//
// The session remembers which draw went (st_sessions.sent_draw: the draw's
// number plus one, 0 when none), so a results screen drawn again, by its tab
// reopened or by the card tool turned off and on, cannot send the same cards
// twice. A Refresh makes a new draw, whose misses go in their turn.

/** True when the session's current draw already had its misses sent as cards. */
async function stMissedSent(sessionId) {
  const row = await db.get('SELECT sent_draw, refreshes FROM st_sessions WHERE id = ?', [Number(sessionId) || 0]);
  const sent = Number(row && row.sent_draw) || 0;
  return sent > 0 && sent === (Number(row.refreshes) || 0) + 1;
}

/**
 * Send the missed cards of the draw shown (`items`, default the last draw) to
 * the tool that takes cards. Returns { count, label } (what it said it took,
 * and its name), with `already` true and nothing sent when this draw went before.
 */
async function stSendMissed(session, { items = null } = {}) {
  const s = session && typeof session === 'object' ? session : await stGetSession(Number(session));
  const taker = stCardsTaker();
  if (!s || !taker) return { count: 0, label: taker ? taker.label : '' };
  if (await stMissedSent(s.id)) return { count: 0, label: taker.label, already: true };
  const groups = await stMissedCardGroups(s, items);
  let count = 0;
  for (const g of groups) {
    const took = Number(await taker.provider.addItems(g.deckName, g.cards.map(stCardItem)));
    count += Number.isFinite(took) && took >= 0 ? took : g.cards.length;
  }
  if (groups.length) {
    await db.run('UPDATE st_sessions SET sent_draw = refreshes + 1 WHERE id = ?', [Number(s.id)]);
    _emitDataChanged();
  }
  return { count, label: taker.label };
}
