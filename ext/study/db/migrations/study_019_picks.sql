-- A task whose problems a tool chooses may name a tag they carry, and a task
-- put on many days at once is one row a day with the same series.
ALTER TABLE st_tasks ADD COLUMN target_tag TEXT NOT NULL DEFAULT '';
ALTER TABLE st_tasks ADD COLUMN series TEXT NOT NULL DEFAULT '';
