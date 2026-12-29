-- What a card was before it was deleted, or before the chat changed it, kept
-- for 30 days so it can be put back (cardCopies.js). Rows are kept as JSON,
-- so a column added later needs nothing here. `kept_at` is one number for all
-- the cards of one change: the first copy a change makes of a card counts.
CREATE TABLE IF NOT EXISTS fc_card_copies (
  card_id    INTEGER NOT NULL,
  kept_at    INTEGER NOT NULL,
  kind       TEXT    NOT NULL,             -- changed | deleted | added: what the change did to the card
  made_by    TEXT    NOT NULL,             -- edit | restore | deck (a whole deck deleted)
  note_group TEXT    NOT NULL DEFAULT '',
  deck       TEXT    NOT NULL,             -- the deck's row
  card       TEXT    NOT NULL,             -- the card's row
  after      TEXT    NOT NULL DEFAULT '',  -- changed, added: its content once the change was done
  reviews    TEXT    NOT NULL DEFAULT '[]',-- deleted: its grades
  PRIMARY KEY (card_id, kept_at)
);
CREATE INDEX IF NOT EXISTS idx_fc_card_copies_time ON fc_card_copies(kept_at);
