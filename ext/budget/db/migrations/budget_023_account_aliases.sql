-- A card the bank reissued keeps its history under the new number: the old
-- last four is an alias of the account, so a reread never makes it again.
CREATE TABLE IF NOT EXISTS account_aliases (
    last_four   TEXT PRIMARY KEY,
    account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
);
