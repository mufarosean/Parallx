-- A phase is what he says it is: rule_json { do: [{ what, from, minutes }], how: 'paper' | 'mixed', papers, perDay } (19-phase-model.js),
-- skips_json the pieces of it he took away ([{ kind, paperId, from, to, count, tag, title }]). A plan: hours that change from a day
-- ([{ from, week }]), versions of its hours ([{ name, studyDays, hoursFrom }]) and the one it is on, his pace ({ page, problem, question }). A day kept for catching up.
ALTER TABLE st_plan_phases ADD COLUMN rule_json TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plan_phases ADD COLUMN skips_json TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plans ADD COLUMN hours_from_json TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plans ADD COLUMN versions_json TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plans ADD COLUMN version TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plans ADD COLUMN pace_json TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plan_days ADD COLUMN catch_up INTEGER NOT NULL DEFAULT 0;
-- The phases of the plans there are, said as rules.
UPDATE st_plan_phases SET rule_json = CASE work
  WHEN 'Learn' THEN '{"do":[{"what":"read"},{"what":"questions"},{"what":"problems"},{"what":"cards"}],"how":"paper"}'
  WHEN 'Mixed' THEN '{"do":[{"what":"questions"},{"what":"problems"}],"how":"mixed"}'
  WHEN 'Hard Ones' THEN '{"do":[{"what":"problems","from":"result:poor"},{"what":"due"}],"how":"mixed"}'
  WHEN 'Quizzes' THEN '{"do":[{"what":"quizzes"},{"what":"due"}],"how":"mixed"}'
  WHEN 'Practice Exams' THEN '{"do":[{"what":"problems","from":"result:poor"},{"what":"exams"},{"what":"due"}],"how":"mixed"}'
  WHEN 'Read' THEN '{"do":[{"what":"read"}],"how":"paper"}'
  WHEN 'Notes' THEN '{"do":[{"what":"notes"}],"how":"paper"}'
  WHEN 'Problems' THEN '{"do":[{"what":"problems"}],"how":"paper"}'
  ELSE '' END WHERE start_date <> '';
UPDATE st_plan_phases SET rule_json = json_object('do', CASE json_extract(pick_json, '$.kind')
    WHEN 'question' THEN json_array(json_object('what', 'questions', 'from', COALESCE(json_extract(pick_json, '$.from'), '')))
    WHEN 'problem' THEN json_array(json_object('what', 'problems', 'from', COALESCE(json_extract(pick_json, '$.from'), '')))
    ELSE json_array(json_object('what', 'questions', 'from', COALESCE(json_extract(pick_json, '$.from'), '')), json_object('what', 'problems', 'from', COALESCE(json_extract(pick_json, '$.from'), ''))) END,
  'how', 'mixed', 'papers', CASE WHEN COALESCE(json_extract(pick_json, '$.paperId'), 0) > 0 THEN json_array(json_extract(pick_json, '$.paperId')) ELSE json_array() END, 'perDay', per_day)
  WHERE work = 'Campaign' AND pick_json <> '' AND json_valid(pick_json);
-- What of a campaign is still to do is its phase's to lay.
UPDATE st_tasks SET placed_by = 'study', pinned = 0 WHERE kind = 'campaign' AND done_at = 0;
-- Kinds of work put away while there was no time for them: what has no day is worked out from the phases now.
DELETE FROM st_tasks WHERE date = '' AND done_at = 0 AND placed_by = 'study';
DELETE FROM st_plan_phases WHERE start_date = '';
-- An Undo kept from before is of the old shape.
DELETE FROM st_plan_undo;
