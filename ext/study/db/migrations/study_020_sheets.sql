-- A problem is a question whose answer is a sheet (st_questions.format
-- 'sheet', its title in stem), and what is kept of the work on it.
-- `src` and `src_id` on a row name the record it was taken over from
-- ('' and 0 for Study's own), so taking it again finds it.
CREATE TABLE IF NOT EXISTS st_sheets (
  question_id INTEGER PRIMARY KEY,
  question TEXT NOT NULL DEFAULT '',         -- the question's words, for reading and search
  workbook TEXT NOT NULL DEFAULT '',         -- the sheet, its solution included, or '' when givens and solution are apart
  givens TEXT NOT NULL DEFAULT '',
  solution TEXT NOT NULL DEFAULT '',
  solution_col INTEGER NOT NULL DEFAULT -1,
  solution_row INTEGER NOT NULL DEFAULT -1,
  work_row INTEGER NOT NULL DEFAULT -1,
  kind TEXT NOT NULL DEFAULT '',             -- quant | qual | essay
  source TEXT NOT NULL DEFAULT '',           -- rf | cas | exam | custom | generated | other
  source_label TEXT NOT NULL DEFAULT '',
  quadrant INTEGER NOT NULL DEFAULT 0,       -- 1 to 4, how hard and how likely, 0 not said
  points REAL,
  recipe TEXT NOT NULL DEFAULT '',
  recipe_grp TEXT NOT NULL DEFAULT '',
  grp TEXT NOT NULL DEFAULT '',              -- the reading it belongs to, by its file's key (its paper is st_questions.paper_id)
  grp_label TEXT NOT NULL DEFAULT '',
  sheet_name TEXT NOT NULL DEFAULT '',       -- its order within a reading
  sheet_at INTEGER NOT NULL DEFAULT 0,       -- when the sheet was replaced, work saved before sits on the old layout
  earns INTEGER NOT NULL DEFAULT 1,          -- its work earns XP
  src TEXT NOT NULL DEFAULT '',
  src_id INTEGER NOT NULL DEFAULT 0,
  src_star INTEGER NOT NULL DEFAULT 0,       -- the star as last taken over (st_questions.marked is the one that counts)
  src_note_at INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_st_sheets_src ON st_sheets(src, src_id) WHERE src <> '';
CREATE INDEX IF NOT EXISTS idx_st_sheets_grp ON st_sheets(grp, sheet_name);

CREATE TABLE IF NOT EXISTS st_question_tags (
  question_id INTEGER NOT NULL,
  tag TEXT NOT NULL,
  his INTEGER NOT NULL DEFAULT 1,            -- 0 when it came with the file
  at INTEGER NOT NULL DEFAULT 0,
  src TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (question_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_st_question_tags_tag ON st_question_tags(tag);

CREATE TABLE IF NOT EXISTS st_question_notes (
  question_id INTEGER PRIMARY KEY,
  note TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- One attempt at a problem's sheet.
CREATE TABLE IF NOT EXISTS st_sheet_work (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id INTEGER NOT NULL,
  session_id INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  work TEXT NOT NULL DEFAULT '',             -- the sheet as he left it
  rating TEXT NOT NULL DEFAULT '',           -- easy | medium | hard
  completed INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER NOT NULL DEFAULT 0,
  imported INTEGER NOT NULL DEFAULT 0,       -- the rating came with the file
  worked_at INTEGER NOT NULL DEFAULT 0,      -- when a cell was first changed
  set_aside_at INTEGER NOT NULL DEFAULT 0,   -- unfinished work a later quiz put aside
  review TEXT NOT NULL DEFAULT '',
  src TEXT NOT NULL DEFAULT '',
  src_id INTEGER NOT NULL DEFAULT 0,
  src_at INTEGER NOT NULL DEFAULT 0          -- updated_at as taken over (equal, Study has not touched it since)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_st_sheet_work_src ON st_sheet_work(src, src_id) WHERE src <> '';
CREATE INDEX IF NOT EXISTS idx_st_sheet_work_question ON st_sheet_work(question_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_st_sheet_work_session ON st_sheet_work(session_id);

-- Seconds with a problem on screen, by day. Question 0 is a quiz's own screens.
CREATE TABLE IF NOT EXISTS st_sheet_time (
  day TEXT NOT NULL,
  question_id INTEGER NOT NULL,
  session_id INTEGER NOT NULL DEFAULT 0,
  src TEXT NOT NULL DEFAULT '',
  seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, question_id, session_id, src)
);

CREATE TABLE IF NOT EXISTS st_exam_marks (
  question_id INTEGER PRIMARY KEY,
  points REAL NOT NULL,
  lost REAL NOT NULL,
  cause TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);

-- Progress as it stood on days gone by (a share attempted, a score).
CREATE TABLE IF NOT EXISTS st_progress_days (
  day TEXT PRIMARY KEY,
  attempted REAL NOT NULL DEFAULT 0,
  score REAL NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT ''
);

-- On a session: the paper a quiz was made on, its time limit in minutes (0 none),
-- the questions marked for later inside it, and the task it was made for.
ALTER TABLE st_sessions ADD COLUMN paper_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE st_sessions ADD COLUMN minutes_limit INTEGER NOT NULL DEFAULT 0;
ALTER TABLE st_sessions ADD COLUMN later_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE st_sessions ADD COLUMN work_key TEXT NOT NULL DEFAULT '';
ALTER TABLE st_sessions ADD COLUMN touched_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE st_sessions ADD COLUMN src TEXT NOT NULL DEFAULT '';
ALTER TABLE st_sessions ADD COLUMN src_key TEXT NOT NULL DEFAULT '';
ALTER TABLE st_sessions ADD COLUMN src_at INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS idx_st_sessions_src ON st_sessions(src, src_key) WHERE src <> '';

CREATE TABLE IF NOT EXISTS st_rewards (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  xp INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS st_cashouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  cents INTEGER NOT NULL,
  src TEXT NOT NULL DEFAULT '',
  src_id INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_st_cashouts_src ON st_cashouts(src, src_id) WHERE src <> '';

-- How far a record offered by another tool has been taken over.
CREATE TABLE IF NOT EXISTS st_takeover (
  src TEXT PRIMARY KEY,
  version TEXT NOT NULL DEFAULT '',          -- the record's version when last taken whole
  problem_after INTEGER NOT NULL DEFAULT 0,
  sheet_since INTEGER NOT NULL DEFAULT 0,
  work_since INTEGER NOT NULL DEFAULT 0,
  work_after INTEGER NOT NULL DEFAULT 0,
  earns_from INTEGER NOT NULL DEFAULT 0,     -- work from this moment on earns XP
  fixed_xp INTEGER NOT NULL DEFAULT 0,       -- XP earned by rules that ended, as one sum
  at INTEGER NOT NULL DEFAULT 0
);
