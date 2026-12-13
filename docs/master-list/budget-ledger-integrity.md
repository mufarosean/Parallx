# Budget ledger integrity (shipped 2026-12-07)

His words: "lets fix what we can fix systematically, and we may have to
fix the already stored data." His method, which this serves: a checking
or savings month balances when its start balance email plus the month's
rows gives its end balance email. Credit-card balances are not used ("I
pay off my card on time each month"). The monthly balancing process
itself is held until he says go.

**First, a correction.** The Parallx chat (his paste, 2026-12-07) said
deposits are "stored inverted." They are not: negative is money in, the
app's rule in the import, the editor, the CSV import and Reconcile, so no
confirmed row is stored inverted. A deposit the model signs positive waits
in Review until it is confirmed as Income. Transfers are now signed by
the import (+ out of From), not by the model.

**What shipped** (`ext/budget/ledger-import.js`, migration
`budget_019_ledger_integrity.sql`, `main.js`):
- **Dates.** A date the model reads is kept only if it is a real date at
  most 45 days before, or 3 days after, its email. Otherwise the row gets
  the email's date, and its notes keep `[date read as …]`. Balance
  emails are checked the same way.
- **Duplicates.** Two payees match when they differ only by a processor
  prefix, store numbers or case ("SQ *BLUE BOTTLE #123" is "Blue Bottle";
  "Blue Bottle Coffee" is not). Two lines of the same email are included.
  With no payee, any row on the same account with the same amount within
  two days matches.
  - A transfer matches by its size and a shared account within two days.
    A "sent" and a "received" email for one transfer are caught when they
    name a common account. They are not caught when one names only From
    and the other only To.
  - Two real transfers of the same size touching one account within two
    days also send the second to Review.
  - The second goes to Review; nothing is deleted.
- **Transfers name both ends.** The model is asked for both accounts.
  `counter_account_id` holds where the money went; the amount is positive
  out of the From account. If only the receiving account is named, the row
  is money in on it and goes to Review ("Transfer from where?").
  - Reconcile counts the other end, signed the other way.
  - The Transactions account filter and the chat tool list the transfer
    under both accounts, but show it as From's money out.
  - The editor shows From account and To account for a transfer. The chat
    tool can set a row's account, not its To account.
- **No account named.** The row takes your only account of its kind.
  With none, two or more, or no kind read, it goes to Review ("Which
  account?").
- **Stored data, once, at next launch.**
  - Dates outside their email's window get the email's date; the old date
    is kept in the notes.
  - Exact copies among confirmed rows go back to Review.
  - Rows he changed by hand are never touched. Rows with no email keep
    their dates.

**How it was checked.**
- Acceptance probe `tests/probes/budget-ledger-integrity-acceptance.mjs`,
  written by a verifier before the build: 21 checks failed on the app
  before; now 28 of 28 pass, the file unedited. It runs the real sync code
  with a scripted stand-in model and Gmail, and the migrations on SQLite.
  The real app runs hidden for the editor, Reconcile and the account
  filter.
- `tests/unit/budgetLedgerIntegrity.test.ts`: 6 cases, failing before
  and passing after.
- A correctness review and an accessibility review, with a skeptic on
  every finding. Fixed what it reproduced and said matters: a transfer
  counted twice from its two emails; the editor losing a transfer's
  account on a type change; the From field's spoken name; Review's reason
  for the two new tags.
- Keyboard audit, real app hidden:
  - The builder ran Transactions and Review: all counts 0.
  - The claim checker ran all 12 Budget screens: 0 for keyboard, names,
    touch and contrast, and 4 popup findings (Reconcile 1, Categories 3),
    not traced and on screens this piece did not change.
  - The audit does not open the transaction editor. The new fields' spoken
    names are covered only by a unit test with a stand-in kit call.
- Touch-drag probe: all ok.

**Decided for him, his to overrule.**
- The window is 45 days before and 3 after.
- A row with no account goes to Review when he has two or more accounts of
  that kind. With several cards, card emails without the last four will
  now wait in Review.
- Identical purchases on one receipt go to Review as possible copies.

**Reported and left** (the skeptic: does not matter for balancing checking
and savings):
- An email's own account number is not used as a transfer's missing end.
- The chat tool lists a transfer's other end without that account.
- The migration uses the computer's time zone, where the import uses the
  Time Zone setting.
- The Accounts view's row count ignores the other end of transfers.
- `[date read as …]` is not shown on any Budget screen. It is only in the
  CSV export and the chat tools' output.
- Transfers already stored do not gain their second account by
  themselves. Only each email's subject and snippet are kept, not its
  body. He can set From and To in the editor.
