-- A deleted habit keeps its row (removed_on) and its ticks: the XP they earned stays.
CREATE TABLE IF NOT EXISTS habits (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  icon        TEXT NOT NULL,
  color       TEXT NOT NULL,
  per_week    INTEGER NOT NULL CHECK (per_week BETWEEN 1 AND 7),
  xp          INTEGER NOT NULL CHECK (xp >= 0),
  opens_kind  TEXT,             -- NULL, 'database', 'page' or 'web'
  opens_what  TEXT,             -- the database's or the page's id, or the address
  sort_order  INTEGER NOT NULL,
  added_on    TEXT NOT NULL,    -- YYYY-MM-DD, the person's day
  removed_on  TEXT
);
-- One tick is one habit done on one day, with the XP it paid then.
CREATE TABLE IF NOT EXISTS habit_ticks (
  habit_id INTEGER NOT NULL REFERENCES habits(id),
  day      TEXT NOT NULL,
  xp       INTEGER NOT NULL,
  PRIMARY KEY (habit_id, day)
);
CREATE TABLE IF NOT EXISTS habit_full_days (day TEXT PRIMARY KEY, xp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS habit_cash_outs (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, xp INTEGER NOT NULL, cents INTEGER NOT NULL);
-- The page a habit opened for a day; written = 1 once it has ticked the habit.
CREATE TABLE IF NOT EXISTS habit_entries (
  habit_id INTEGER NOT NULL REFERENCES habits(id),
  day      TEXT NOT NULL,
  page_id  TEXT NOT NULL,
  words    INTEGER NOT NULL,    -- the words the page began with (its template's)
  written  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (habit_id, day)
);
