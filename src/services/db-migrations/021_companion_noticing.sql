-- 021_companion_noticing.sql — what the companion has said to him first, and
-- what he said back (docs/AUTONOMY.md, piece 4).

-- One row per thing it told him or asked him. `id` is the Record entry that
-- holds the words. `verdict` is his reaction, kept: it is what the companion
-- learns from.
CREATE TABLE IF NOT EXISTS companion_notices (
  id         INTEGER PRIMARY KEY,
  kind       TEXT NOT NULL,
  text       TEXT NOT NULL,
  about      TEXT,
  offer      TEXT,
  ts         INTEGER NOT NULL,
  open       INTEGER NOT NULL DEFAULT 1,
  verdict    TEXT,
  answer     TEXT,
  closed_at  INTEGER
);
CREATE INDEX IF NOT EXISTS companion_notices_open_idx ON companion_notices(open, id);
CREATE INDEX IF NOT EXISTS companion_notices_about_idx ON companion_notices(about, id);

-- Small facts the loop keeps between wakes: what it has looked at in which
-- period, what he asked it to stop raising, how a duty's period went.
CREATE TABLE IF NOT EXISTS companion_kept (
  name  TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
