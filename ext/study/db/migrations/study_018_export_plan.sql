-- The canvas database Export to a Database… made for a subject's plan (a row
-- a task), beside the one for its papers (export_db): empty until he exports
-- a subject that has a plan.
ALTER TABLE st_subjects ADD COLUMN export_plan_db TEXT NOT NULL DEFAULT '';
