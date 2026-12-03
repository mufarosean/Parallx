-- A task of a plan's day ticked done on Today: kept by Study, by plan, date
-- and the task's id (what it is, not its exact words; ext/study/src/18-today-model.js).
CREATE TABLE IF NOT EXISTS st_task_marks (
  plan_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  task TEXT NOT NULL,
  done_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (plan_id, date, task)
);
