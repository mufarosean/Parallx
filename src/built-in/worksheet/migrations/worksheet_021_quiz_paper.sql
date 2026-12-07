-- The paper a quiz is on (ws_items.paper), when it is on one: a quiz made
-- from a paper's door, or of one paper's problems, belongs to that paper and
-- is listed with it wherever the paper's work is shown (the progress seam's
-- `saved`). '' = no one paper (a quiz of several papers, or from before).
ALTER TABLE ws_quiz_session ADD COLUMN paper TEXT NOT NULL DEFAULT '';
