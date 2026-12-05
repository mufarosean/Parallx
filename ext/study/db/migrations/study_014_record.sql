-- Study's own record of papers, plans, days and tasks, in place of the canvas
-- databases (his words, 2026-12-05: "If we can make this more streamlined by
-- not relying on canvas pages for this, then we do that"). Everything here is
-- read and written by ext/study/src/21-record.js alone; 21-record-import.js
-- fills it once from what was kept before (the canvas databases through the
-- door, st_task_marks, st_task_moves, st_work_rows) and never writes back.
-- Dates are the person's local days, 'YYYY-MM-DD'.

-- When a subject's Work Log was carried over (0: not yet).
ALTER TABLE st_subjects ADD COLUMN imported_at INTEGER NOT NULL DEFAULT 0;

-- A paper of a subject (what was a row of its Units database: src_row).
CREATE TABLE IF NOT EXISTS st_papers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  ord REAL NOT NULL DEFAULT 0,
  weight REAL NOT NULL DEFAULT 0,
  guide_pages INTEGER NOT NULL DEFAULT 0,
  also_called TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  notes_page_id TEXT NOT NULL DEFAULT '',
  removed INTEGER NOT NULL DEFAULT 0,
  src_row TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_st_papers_src ON st_papers(subject_id, src_row) WHERE src_row <> '';
CREATE INDEX IF NOT EXISTS idx_st_papers_subject ON st_papers(subject_id, ord);

-- A paper's files and pages; paper_id 0 is the whole exam.
CREATE TABLE IF NOT EXISTS st_paper_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL,
  paper_id INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL,                        -- guide | source | recipes | notes | exam | problems | cards | other
  path TEXT NOT NULL DEFAULT '',             -- in the workspace, or a whole path outside it
  page_id TEXT NOT NULL DEFAULT '',          -- a canvas page instead of a file
  label TEXT NOT NULL DEFAULT '',
  pages INTEGER NOT NULL DEFAULT 0,
  page_reached INTEGER NOT NULL DEFAULT 0,
  ord INTEGER NOT NULL DEFAULT 0,
  UNIQUE (subject_id, paper_id, path, page_id)
);

-- A paper tied to a group of another tool's items (a cards tag or deck, a
-- worksheet paper key): any progress provider's group.
CREATE TABLE IF NOT EXISTS st_paper_ties (
  paper_id INTEGER NOT NULL,
  provider_id TEXT NOT NULL,
  grp TEXT NOT NULL,
  by_user INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (paper_id, provider_id, grp)
);

-- A plan's settings (its canvas columns stay as what the import reads).
ALTER TABLE st_plans ADD COLUMN start_date TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plans ADD COLUMN exam_date TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plans ADD COLUMN hours_week REAL NOT NULL DEFAULT 0;
ALTER TABLE st_plans ADD COLUMN study_days_json TEXT NOT NULL DEFAULT '{}';  -- weekday (Mon..Sun) -> hours
ALTER TABLE st_plans ADD COLUMN paper_order_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE st_plans ADD COLUMN timeoff_source TEXT NOT NULL DEFAULT '';     -- '' or a calendar id
ALTER TABLE st_plans ADD COLUMN imported_at INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS st_plan_phases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  work TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  items INTEGER NOT NULL DEFAULT 0,
  ord INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_st_plan_phases_plan ON st_plan_phases(plan_id, ord);

-- Sparse: a row only where a day is not what the week rule less the breaks
-- gives. `hours` NULL leaves the rule's hours; `pinned` 1 is a day he set.
CREATE TABLE IF NOT EXISTS st_plan_days (
  plan_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  hours REAL,
  off INTEGER NOT NULL DEFAULT 0,
  paper_id INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (plan_id, date)
);

CREATE TABLE IF NOT EXISTS st_plan_breaks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'user',
  source_ref TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_st_plan_breaks_plan ON st_plan_breaks(plan_id, start_date);

-- A task of a plan's day. A tick is done_at (when) with done_on (the local
-- day it was ticked on) and minutes_done; what he places is placed_by 'user'
-- and pinned, and a task moved from its day keeps that day in carried_from.
CREATE TABLE IF NOT EXISTS st_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  paper_id INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL,                        -- read | notes | problems | mixed | hard | cards | quiz | exam | other
  title TEXT NOT NULL DEFAULT '',
  target_from INTEGER NOT NULL DEFAULT 0,
  target_to INTEGER NOT NULL DEFAULT 0,
  target_count INTEGER NOT NULL DEFAULT 0,
  minutes_planned REAL NOT NULL DEFAULT 0,
  minutes_done REAL,
  done_at INTEGER NOT NULL DEFAULT 0,
  done_on TEXT NOT NULL DEFAULT '',
  ord REAL NOT NULL DEFAULT 0,
  placed_by TEXT NOT NULL DEFAULT 'study',   -- study | user
  pinned INTEGER NOT NULL DEFAULT 0,
  carried_from TEXT NOT NULL DEFAULT '',
  phase_id INTEGER NOT NULL DEFAULT 0,
  legacy_key TEXT NOT NULL DEFAULT '',       -- '<plan>|<date>|<task id>' of the task it was imported from
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_st_tasks_day ON st_tasks(plan_id, date, ord);
CREATE UNIQUE INDEX IF NOT EXISTS idx_st_tasks_legacy ON st_tasks(plan_id, legacy_key) WHERE legacy_key <> '';

-- The work done on a subject: one row per source, paper, slot and local day.
-- A ticked task's row is source 'study:tasks', slot 'task:<its id>'. `his` 1
-- is a row he changed: never written over, never removed by an untick.
CREATE TABLE IF NOT EXISTS st_work_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL,
  paper_id INTEGER NOT NULL DEFAULT 0,
  day TEXT NOT NULL,
  source TEXT NOT NULL,
  slot TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  tool TEXT NOT NULL DEFAULT '',
  minutes REAL NOT NULL DEFAULT 0,
  items INTEGER NOT NULL DEFAULT 0,
  right_n INTEGER,
  origin TEXT NOT NULL DEFAULT 'App',
  his INTEGER NOT NULL DEFAULT 0,
  src_row TEXT NOT NULL DEFAULT '',
  UNIQUE (subject_id, source, paper_id, slot, day)
);
CREATE INDEX IF NOT EXISTS idx_st_work_log_day ON st_work_log(subject_id, day);

-- The plan as it was before the last replan, for Undo.
CREATE TABLE IF NOT EXISTS st_plan_undo (
  plan_id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  at INTEGER NOT NULL
);

-- What the import came to, by 'subject:<id>' and 'plan:<id>': done, or
-- partial with the reason (a database missing or in the Trash).
CREATE TABLE IF NOT EXISTS st_import (
  key TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);
