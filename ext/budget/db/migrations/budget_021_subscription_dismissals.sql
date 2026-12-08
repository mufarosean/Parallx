-- Subscriptions are found from the charges themselves (subscriptions-find.js).
-- A payee the user said is not a subscription is kept here by its payee key
-- and never shown on Subscriptions again. This is not "stopped": a stopped
-- subscription was one and ended; a dismissed payee never was one.
CREATE TABLE IF NOT EXISTS subscription_dismissals (
    payee_key     TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    dismissed_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
