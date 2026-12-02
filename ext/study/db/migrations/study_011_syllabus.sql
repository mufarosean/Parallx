-- A subject made from its syllabus keeps where the syllabus is and the
-- database of the files that serve the whole exam (the problems workbook,
-- the cookbook, the cards, the practice exams), for the tools to take in.
ALTER TABLE st_subjects ADD COLUMN syllabus_path TEXT NOT NULL DEFAULT '';
ALTER TABLE st_subjects ADD COLUMN materials_db TEXT NOT NULL DEFAULT '';
