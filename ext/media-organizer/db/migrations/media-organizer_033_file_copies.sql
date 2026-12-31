-- Files that are byte for byte a copy of one already in the library. A scan
-- used to pass over them and say nothing, so Duplicates could not show them.
-- They are still no items of their own: the library shows the picture once,
-- and Duplicates lists where else it lies (duplicates.js). file_id is the
-- file it is a copy of; when that one goes, the copy is found anew by a scan.
-- md5 is the copy's own, so it is a copy only while the file still has it too.

CREATE TABLE IF NOT EXISTS mo_file_copies (
  id          INTEGER PRIMARY KEY,
  file_id     INTEGER NOT NULL REFERENCES mo_files(id) ON DELETE CASCADE,
  folder_id   INTEGER NOT NULL REFERENCES mo_folders(id) ON DELETE CASCADE,
  basename    TEXT    NOT NULL,
  size        INTEGER NOT NULL,
  mod_time    TEXT    NOT NULL,
  md5         TEXT    NOT NULL,
  UNIQUE (folder_id, basename)
);
CREATE INDEX IF NOT EXISTS idx_mo_file_copies_file ON mo_file_copies(file_id);

-- The look-alike fingerprints were wrong: their pixels were read as text,
-- which turned every bright one into the same three bytes, and the number was
-- rounded on its way in. Each photo is read again when it is next compared.
UPDATE mo_image_files SET phash = NULL WHERE phash IS NOT NULL;
