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
-- A campaign's tasks are its phase's work, those done too: so many of the problems, of the questions, or of both.
UPDATE st_tasks SET target_tag = COALESCE((SELECT json_extract(p.pick_json, '$.from') FROM st_plan_phases p WHERE p.id = st_tasks.phase_id AND json_valid(p.pick_json)), ''),
  kind = COALESCE((SELECT CASE json_extract(p.pick_json, '$.kind') WHEN 'question' THEN 'questions' WHEN 'problem' THEN 'problems' ELSE CASE WHEN COALESCE(json_extract(p.pick_json, '$.from'), '') = '' THEN 'mixed' ELSE 'problems' END END FROM st_plan_phases p WHERE p.id = st_tasks.phase_id AND json_valid(p.pick_json)), 'problems'),
  placed_by = CASE WHEN done_at = 0 THEN 'study' ELSE placed_by END, pinned = CASE WHEN done_at = 0 THEN 0 ELSE pinned END, series = ''
  WHERE kind = 'campaign';
UPDATE st_tasks SET target_from = target_count - target_count / 2, target_to = target_count / 2 WHERE kind = 'mixed' AND target_from = 0 AND target_to = 0 AND phase_id IN (SELECT id FROM st_plan_phases WHERE work = 'Campaign');
-- The phase that runs up to the exam still does when the exam is moved.
UPDATE st_plan_phases SET rule_json = json_set(rule_json, '$.tail', CAST(julianday((SELECT exam_date FROM st_plans WHERE id = plan_id)) - julianday(end_date) AS INTEGER))
  WHERE rule_json <> '' AND julianday((SELECT exam_date FROM st_plans WHERE id = plan_id)) - julianday(end_date) BETWEEN 1 AND 7
  AND id = (SELECT x.id FROM st_plan_phases x WHERE x.plan_id = st_plan_phases.plan_id AND x.rule_json <> '' ORDER BY x.start_date DESC, x.ord DESC LIMIT 1);
-- Kinds of work put away while there was no time for them: what has no day is worked out from the phases now.
DELETE FROM st_tasks WHERE date = '' AND done_at = 0 AND placed_by = 'study';
DELETE FROM st_plan_phases WHERE start_date = '';
-- An Undo kept from before is of the old shape.
DELETE FROM st_plan_undo;
