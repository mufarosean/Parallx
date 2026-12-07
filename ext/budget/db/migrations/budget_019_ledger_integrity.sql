-- Migration 019: the ledger can be balanced month by month.
--
-- A checking or savings account's month closes when its start balance email,
-- plus the month's rows, gives its end balance email. Four things stopped that
-- (docs/MASTER_LIST.md, "Budget ledger integrity"):
--
--   1. A transfer was one row on one account. Paying a card from checking
--      usually arrives as the card's email, so the money never left checking.
--      A transfer now names both ends: account_id is where the money left,
--      counter_account_id where it went, amount_cents positive. Anything that
--      asks what happened on an account counts the counter leg the other way.
--   2. A date the model read was checked for its shape only, so 2326-03-09 got
--      in. Stored rows whose date is not a real date, or is more than 45 days
--      before or 3 days after their email, get the email's date; the old one
--      is kept in the row's notes as [date read as <old>]. Balance snapshots
--      likewise (date only).
--   3. Exact duplicates were confirmed twice. Of confirmed rows alike in
--      account, amount, date and payee, every one after the first goes back to
--      Review as [possible duplicate of <first>]. Nothing is deleted.
--
-- Rows the owner changed by hand (user_overridden = 1) are never touched. A
-- row with no email (typed or from a CSV) keeps its date, but can still be
-- found to be a copy of another row.

ALTER TABLE transactions ADD COLUMN counter_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS tx_counter_account_idx ON transactions(counter_account_id);

-- ── 2. Dates outside their email's window ───────────────────────────────────
UPDATE transactions
   SET notes = TRIM(COALESCE(notes, '') || ' [date read as ' || transaction_date || ']'),
       transaction_date = (SELECT date(e.received_at, 'localtime') FROM email_imports e WHERE e.gmail_message_id = transactions.gmail_message_id),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE user_overridden = 0
   AND gmail_message_id IS NOT NULL
   AND EXISTS (
     SELECT 1 FROM email_imports e
      WHERE e.gmail_message_id = transactions.gmail_message_id
        AND date(e.received_at, 'localtime') IS NOT NULL
        AND (date(transactions.transaction_date) IS NULL
             OR date(transactions.transaction_date) <> transactions.transaction_date
             OR transactions.transaction_date < date(e.received_at, 'localtime', '-45 days')
             OR transactions.transaction_date > date(e.received_at, 'localtime', '+3 days')));

UPDATE balance_snapshots
   SET snapshot_date = (SELECT date(e.received_at, 'localtime') FROM email_imports e WHERE e.gmail_message_id = balance_snapshots.gmail_message_id)
 WHERE gmail_message_id IS NOT NULL
   AND EXISTS (
     SELECT 1 FROM email_imports e
      WHERE e.gmail_message_id = balance_snapshots.gmail_message_id
        AND date(e.received_at, 'localtime') IS NOT NULL
        AND (date(balance_snapshots.snapshot_date) IS NULL
             OR date(balance_snapshots.snapshot_date) <> balance_snapshots.snapshot_date
             OR balance_snapshots.snapshot_date < date(e.received_at, 'localtime', '-45 days')
             OR balance_snapshots.snapshot_date > date(e.received_at, 'localtime', '+3 days')));

-- ── 3. Exact duplicates among confirmed rows ────────────────────────────────
-- Worked out before any row changes, so each copy names the first of its group.
CREATE TEMP TABLE _budget_019_dups AS
SELECT t.id AS id,
       (SELECT o.id FROM transactions o
         WHERE o.status = 'confirmed' AND o.user_overridden = 0
           AND o.account_id IS t.account_id
           AND o.amount_cents = t.amount_cents
           AND o.transaction_date = t.transaction_date
           AND LOWER(TRIM(COALESCE(o.merchant, ''))) = LOWER(TRIM(COALESCE(t.merchant, '')))
         ORDER BY o.created_at, o.rowid LIMIT 1) AS first_id
  FROM transactions t
 WHERE t.status = 'confirmed' AND t.user_overridden = 0;

UPDATE transactions
   SET status = 'review',
       notes = TRIM(COALESCE(notes, '') || ' [possible duplicate of ' || (SELECT d.first_id FROM _budget_019_dups d WHERE d.id = transactions.id) || ']'),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE id IN (SELECT id FROM _budget_019_dups WHERE first_id IS NOT NULL AND first_id <> id);

DROP TABLE _budget_019_dups;
