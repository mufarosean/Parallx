-- 022_companion_learning.sql — what the companion has seen him do, kept so
-- it can learn when he usually does it (docs/AUTONOMY.md, piece 5).

-- One row for each day he cleared something a tool held as due: the first
-- time that day. `key` is the expectation's id.
CREATE TABLE IF NOT EXISTS companion_observations (
  key       TEXT NOT NULL,
  day       TEXT NOT NULL,
  at        INTEGER NOT NULL,
  objective TEXT NOT NULL,
  tool      TEXT,
  PRIMARY KEY (key, day)
);
CREATE INDEX IF NOT EXISTS companion_observations_at_idx ON companion_observations(at);
