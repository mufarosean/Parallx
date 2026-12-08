// What the Overview's sync strip asks of the user, counted as it stands now.
// The last sync's own record says what it found then; once a duplicate is
// settled or an AI-typed transfer edited, it is no longer open.

/** `range` is { start, end } as ISO dates; `db` has an async `get`. */
export async function readOpenItems(db, range) {
  const dup = await db.get(
    `SELECT COUNT(*) AS n FROM transactions WHERE status='review' AND notes LIKE '%[possible duplicate of %'`);
  const ai = await db.get(
    `SELECT COUNT(*) AS n FROM transactions WHERE status='confirmed' AND tx_type='transfer' AND tx_type_source='ai'
      AND COALESCE(user_overridden,0)=0 AND transaction_date >= ? AND transaction_date <= ?`,
    [range.start, range.end]);
  return { duplicates: Number(dup && dup.n) || 0, transfersAi: Number(ai && ai.n) || 0 };
}
