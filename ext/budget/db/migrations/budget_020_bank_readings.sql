-- Bank emails read by rule (bank-rules.js). The full text of each email is
-- kept, so it can be read again when a rule improves, and each rule's reading
-- is kept as data. The ledger's rule-made rows are built from these readings
-- (bank-ledger.js): the daily summaries are the record for checking and
-- savings, the alerts name their lines.
ALTER TABLE email_imports ADD COLUMN body_text TEXT;

CREATE TABLE IF NOT EXISTS bank_readings (
    gmail_message_id  TEXT PRIMARY KEY,
    rule              TEXT NOT NULL,
    reading           TEXT NOT NULL,
    received_at       TEXT NOT NULL,
    read_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS bank_readings_rule_idx ON bank_readings(rule);
