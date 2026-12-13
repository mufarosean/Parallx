-- Which draw of a session had its missed concepts sent as cards, so the same
-- cards are not sent twice from a results screen drawn again: the draw's
-- number plus one, 0 when none was sent. A Refresh makes a new draw, whose
-- misses can be sent in their turn.
ALTER TABLE st_sessions ADD COLUMN sent_draw INTEGER NOT NULL DEFAULT 0;
