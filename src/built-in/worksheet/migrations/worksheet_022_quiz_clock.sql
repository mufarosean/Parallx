-- A time limit a quiz carries: so many minutes from its start, shown as a
-- clock in the quiz's bar (a timed practice exam made from the quiz builder,
-- not only from a Campaign exam block). A row only for a quiz that has one.
CREATE TABLE IF NOT EXISTS ws_quiz_clock (
  session_id TEXT PRIMARY KEY,
  minutes INTEGER NOT NULL
);
