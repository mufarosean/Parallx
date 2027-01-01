-- The folders that say what a subject's files are: everything in one is a study guide, everything in the other a source paper. '' : told by the file's name.
ALTER TABLE st_subjects ADD COLUMN guides_folder TEXT NOT NULL DEFAULT '';
ALTER TABLE st_subjects ADD COLUMN source_folder TEXT NOT NULL DEFAULT '';
