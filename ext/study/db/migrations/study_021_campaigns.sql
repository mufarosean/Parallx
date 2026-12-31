-- A phase he adds or shapes (a campaign): what it draws from the bank and how many a study day.
-- pick_json: { kind: 'problem' | 'question' | '' (both), source, tag, starred, result, paperId }; '' for a phase Study laid.
ALTER TABLE st_plan_phases ADD COLUMN pick_json TEXT NOT NULL DEFAULT '';
ALTER TABLE st_plan_phases ADD COLUMN per_day INTEGER NOT NULL DEFAULT 0;
