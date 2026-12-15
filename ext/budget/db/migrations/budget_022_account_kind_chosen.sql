-- An account's type the user chose on the Accounts page is final: no email,
-- reading or repair changes it again.
ALTER TABLE accounts ADD COLUMN kind_chosen INTEGER NOT NULL DEFAULT 0;

-- A balance row the daily-summary rules wrote ('snap:' ids) only copied the
-- account's type at the time, so it is no evidence of the type. Clearing the
-- copy stops the startup repair from putting an old guess back.
UPDATE balance_snapshots SET kind = 'other' WHERE id LIKE 'snap:%';
