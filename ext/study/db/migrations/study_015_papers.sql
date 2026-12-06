-- Papers on Study's own record (piece 3 of the rebuild): the subject, unit
-- and Progress views go, with the canvas databases they read. What a
-- session's answers come to is kept on the question's own row, where the
-- subject's Questions database held it before; Study's own clocks count for a
-- paper of the record; an export to a canvas database is remembered so it is
-- made once.

-- The canvas database Export to a Database… made for the subject ('' none yet).
ALTER TABLE st_subjects ADD COLUMN export_db TEXT NOT NULL DEFAULT '';

-- When what its Questions database said of each question (his counts with
-- Study's) was carried onto the questions' own rows (0 not yet): once.
ALTER TABLE st_subjects ADD COLUMN questions_at INTEGER NOT NULL DEFAULT 0;

-- A question's paper, and what its answers came to.
ALTER TABLE st_questions ADD COLUMN paper_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE st_questions ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE st_questions ADD COLUMN correct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE st_questions ADD COLUMN last_result TEXT NOT NULL DEFAULT '';
ALTER TABLE st_questions ADD COLUMN last_answered_at INTEGER NOT NULL DEFAULT 0;

-- What the answers already given came to, from what each answered item added
-- (st_subject_marks, kept since study_004).
UPDATE st_questions SET
  attempts = (SELECT COUNT(*) FROM st_subject_marks m JOIN st_session_items i ON i.id = m.item_id WHERE i.question_id = st_questions.id),
  correct = (SELECT COALESCE(SUM(m.correct), 0) FROM st_subject_marks m JOIN st_session_items i ON i.id = m.item_id WHERE i.question_id = st_questions.id),
  last_result = COALESCE((SELECT m.result FROM st_subject_marks m JOIN st_session_items i ON i.id = m.item_id WHERE i.question_id = st_questions.id ORDER BY i.answered_at DESC, i.id DESC LIMIT 1), ''),
  last_answered_at = COALESCE((SELECT MAX(i.answered_at) FROM st_subject_marks m JOIN st_session_items i ON i.id = m.item_id WHERE i.question_id = st_questions.id), 0)
WHERE provider_id LIKE 'subject:%';

-- Study's reading and discussion clocks counted for a row of a Units
-- database; from here on for a paper of the record (its id). A paper the
-- import carried keeps the row it came from (st_papers.src_row).
UPDATE OR IGNORE st_work_time SET unit_row = (
  SELECT CAST(p.id AS TEXT) FROM st_papers p WHERE p.subject_id = st_work_time.subject_id AND p.src_row = st_work_time.unit_row
) WHERE EXISTS (SELECT 1 FROM st_papers p WHERE p.subject_id = st_work_time.subject_id AND p.src_row = st_work_time.unit_row AND p.src_row <> '');
UPDATE st_unit_chats SET unit_row = (
  SELECT CAST(p.id AS TEXT) FROM st_papers p WHERE p.subject_id = st_unit_chats.subject_id AND p.src_row = st_unit_chats.unit_row
) WHERE EXISTS (SELECT 1 FROM st_papers p WHERE p.subject_id = st_unit_chats.subject_id AND p.src_row = st_unit_chats.unit_row AND p.src_row <> '');
