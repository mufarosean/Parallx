-- 020_companion.sql — the companion's state (docs/AUTONOMY.md): what it
-- expects to come true, each period's attempt at it, and one ordered record
-- of what happened. The model keeps nothing between calls; these tables do.

CREATE TABLE IF NOT EXISTS companion_expectations (
  id                TEXT PRIMARY KEY,
  objective         TEXT NOT NULL,
  owner             TEXT NOT NULL DEFAULT 'companion',
  condition         TEXT NOT NULL DEFAULT '{}',
  recurrence        TEXT NOT NULL DEFAULT 'each',
  check_spec        TEXT,
  evidence          TEXT NOT NULL DEFAULT '{}',
  source_routine_id TEXT,
  enabled           INTEGER NOT NULL DEFAULT 1,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS companion_expectations_routine_idx
  ON companion_expectations(source_routine_id);

CREATE TABLE IF NOT EXISTS companion_attempts (
  id             TEXT PRIMARY KEY,
  expectation_id TEXT NOT NULL,
  period_key     TEXT NOT NULL,
  period_start   INTEGER NOT NULL,
  state          TEXT NOT NULL,
  reason         TEXT,
  tries          INTEGER NOT NULL DEFAULT 0,
  next_try_at    INTEGER,
  started_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  ended_at       INTEGER,
  UNIQUE (expectation_id, period_key)
);

CREATE TABLE IF NOT EXISTS companion_record (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  ts             INTEGER NOT NULL,
  kind           TEXT NOT NULL,
  actor          TEXT NOT NULL,
  text           TEXT NOT NULL,
  expectation_id TEXT,
  attempt_id     TEXT,
  data           TEXT
);
CREATE INDEX IF NOT EXISTS companion_record_attempt_idx ON companion_record(attempt_id, id);
CREATE INDEX IF NOT EXISTS companion_record_expectation_idx ON companion_record(expectation_id, id);

-- Where a reader last looked: every wake starts from what is new since then.
CREATE TABLE IF NOT EXISTS companion_marks (
  name      TEXT PRIMARY KEY,
  record_id INTEGER NOT NULL
);
