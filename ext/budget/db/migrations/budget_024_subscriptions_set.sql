-- What the user said of a subscription: one added by hand, or one the app
-- found and they edited (its amount, how often, when next). It is laid over
-- what the charges say (subscriptions-set.js); the ledger is not touched.
-- plan_cents: the one plan it stands for when a payee has several, by its
-- price; NULL for the payee as a whole.
CREATE TABLE IF NOT EXISTS subscriptions_set (
    id            TEXT PRIMARY KEY,
    payee_key     TEXT NOT NULL,
    plan_cents    INTEGER,
    by_hand       INTEGER NOT NULL DEFAULT 0 CHECK(by_hand IN (0,1)),
    name          TEXT NOT NULL,
    amount_cents  INTEGER NOT NULL,
    cadence       TEXT NOT NULL CHECK(cadence IN ('weekly','monthly','quarterly','halfyearly','yearly')),
    next_date     TEXT NOT NULL,
    set_on        TEXT NOT NULL
);
