-- What of an older build's subject has been carried onto the record, part by
-- part, so each part is carried once whatever the state of the others (a Work
-- Log in the Trash no longer keeps the papers being pulled again over what he
-- changed on Papers).

-- When its papers were carried from its Units database: 0 not yet.
ALTER TABLE st_subjects ADD COLUMN papers_at INTEGER NOT NULL DEFAULT 0;

-- When the whole exam's files were carried from its Materials database: 0 not yet.
ALTER TABLE st_subjects ADD COLUMN files_at INTEGER NOT NULL DEFAULT 0;

-- A subject with papers carried from its Units already (a paper with the row
-- it came from) was carried: from here on the record is his (a paper renamed,
-- moved or removed on Papers stays so). Likewise its whole exam's files.
UPDATE st_subjects SET papers_at = 1 WHERE EXISTS (SELECT 1 FROM st_papers p WHERE p.subject_id = st_subjects.id AND p.src_row <> '');
UPDATE st_subjects SET files_at = 1 WHERE EXISTS (SELECT 1 FROM st_paper_files f WHERE f.subject_id = st_subjects.id AND f.paper_id = 0);
