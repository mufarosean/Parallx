-- Goals: a year's goals, kept up to date by a habit or by hand. A deleted goal
-- keeps its row (removed_on) and what it paid: the XP it earned stays.
CREATE TABLE IF NOT EXISTS goals (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  icon       TEXT NOT NULL,
  color      TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('reach', 'add', 'steps')),
  start      REAL,              -- 'reach': where it began
  target     REAL,              -- 'reach': where it ends; 'add': the whole of it
  unit       TEXT NOT NULL,
  by_day     TEXT NOT NULL,     -- YYYY-MM-DD; the goal is shown in this day's year
  xp         INTEGER NOT NULL CHECK (xp >= 0),
  added_on   TEXT NOT NULL,
  removed_on TEXT
);
-- 'reach': the latest entry counts. 'add': every entry counts.
CREATE TABLE IF NOT EXISTS goal_entries (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  goal_id  INTEGER NOT NULL REFERENCES goals(id),
  day      TEXT NOT NULL,
  value    REAL NOT NULL,
  habit_id INTEGER REFERENCES habits(id)  -- the habit whose tick made it
);
CREATE INDEX IF NOT EXISTS goal_entries_by_goal ON goal_entries (goal_id, day);
CREATE TABLE IF NOT EXISTS goal_steps (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  goal_id    INTEGER NOT NULL REFERENCES goals(id),
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  done_on    TEXT
);
-- What each tenth of the way paid, once.
CREATE TABLE IF NOT EXISTS goal_paid (
  goal_id INTEGER NOT NULL REFERENCES goals(id),
  tenth   INTEGER NOT NULL CHECK (tenth BETWEEN 1 AND 10),
  xp      INTEGER NOT NULL,
  PRIMARY KEY (goal_id, tenth)
);
-- The goal a habit keeps up to date, and what a tick does: 'one' adds one, 'ask' asks for the number.
ALTER TABLE habits ADD COLUMN goal_id INTEGER REFERENCES goals(id);
ALTER TABLE habits ADD COLUMN goal_each TEXT;
