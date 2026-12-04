-- A tick says what the task took: its minutes (the task's planned share of
-- the day, his to change on the task), the day it was ticked on, the
-- task's words (what its Work Log row is titled and which paper it is) and
-- the plan's subject (whose Work Log has the row).
-- A row Study then writes to the Work Log for it (source study:tasks) is
-- kept in st_work_rows with unit_row 'task:<plan>|<date>|<task id>'.
ALTER TABLE st_task_marks ADD COLUMN minutes REAL;
ALTER TABLE st_task_marks ADD COLUMN on_day TEXT NOT NULL DEFAULT '';
ALTER TABLE st_task_marks ADD COLUMN words TEXT NOT NULL DEFAULT '';
ALTER TABLE st_task_marks ADD COLUMN subject_id INTEGER NOT NULL DEFAULT 0;

-- A task left undone on its day, moved to another (Move to Today): it shows
-- there, without its old day's mark, and its tick stays its own day's.
CREATE TABLE IF NOT EXISTS st_task_moves (
  plan_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  task TEXT NOT NULL,
  to_date TEXT NOT NULL,
  PRIMARY KEY (plan_id, date, task)
);
