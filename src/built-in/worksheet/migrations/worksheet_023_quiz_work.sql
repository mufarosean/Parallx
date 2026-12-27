-- The quiz made for a piece of work another tool planned (a task of a study
-- plan), by that tool's own key for it: opening the task again opens the same
-- quiz where it was left. The quiz itself is in ws_quiz_session.
CREATE TABLE IF NOT EXISTS ws_quiz_work (
  work_key TEXT PRIMARY KEY,
  session_id TEXT NOT NULL
);
