-- The clip editor keeps a video's edit (clip-edits.js, docs/CLIPS.md): closing
-- the tab loses nothing, and the video file is never changed. One row a video:
-- the editor's state and its queued clips, as JSON. A clip project keeps its
-- own (mo_clip_project_sources).
CREATE TABLE IF NOT EXISTS mo_clip_edits (
  path        TEXT PRIMARY KEY,
  file_size   INTEGER,  -- of the video then: another file at this path starts anew
  state_json  TEXT,
  queue_json  TEXT NOT NULL DEFAULT '[]',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
