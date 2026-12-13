# Budget reads bank emails by rule (agreed 2026-12-07, shipped 2026-12-07)

His words: "think of the true design. We know all the different types of
transactions, do the math so things balance out, instead of allowing AI
to subjectively set the categories, we make rules that catch each type
... how do we take away the guessing from AI where we can be algorithmic
about all this?" Then: "I trust your redesign." This supersedes the
clean-up proposed the same day (relabel accounts, move card payments onto
checking, a balance-gap detector).

**What his data showed (read-only, his ledger, 2026-12-07).** His 389
daily summary emails were read with one fixed pattern and no model.
Savings 6307 closes every day to the cent (193 of 193: yesterday's end
balance plus deposits minus withdrawals equals today's). Checking 9821
closes 114 of 151 days; each of the other 37 spans a busy day whose
summary did not fit the 200-character preview the app stores, and none
fails where the text was whole. Every money-moving Chase email is a fixed,
labelled template ("Account (...9821)", "Amount $58.25", "Made on ...",
"Description ..."). Today the model classifies and extracts every email,
and the ledger misses or misfiles: card payments land on the card not on
checking, card 3528's payments are recorded twice ("scheduled" and
"received"), the $2,000 a month to savings and a $4,000 move back on
Sep 17 have no alert at all.

**The design.**
1. The daily summary is the record for checking and savings: each listed
   line ("Withdrawal $155.45", "Debit Card $50.00", "Deposit $2,000.00")
   is one entry on that account that day, and a day is accepted only when
   the bank's own equation closes.
2. Alerts name lines, they do not add money. One fixed reading rule per
   family: debit card transaction, You sent $X, direct deposit, Zelle
   received, credit card payment scheduled (a transfer to that card), card
   payment received (confirms, never a second row), mortgage payment (a
   transfer to 8233), card purchase and gas station alerts (purchases on
   the card). Matched to a summary line by account, amount and date
   within a few days.
3. Pairing: a withdrawal on one of his accounts and a deposit of the same
   amount on another the same day is a transfer between his accounts.
   A checking line no alert names stays in Review as "Withdrawal $86.59
   on Mar 19" for him to name; nothing is dropped.
4. Categories by rule from his past choices for each merchant
   (`past-choices.js`); the model proposes only for a merchant never seen,
   and his answer becomes the rule.
5. The model reads only what no rule matched (a new email kind, or a
   changed template), and what it reads goes to Review, never straight in.
   The rules are data, one pattern list per bank, each tested against his
   stored emails.

**Needs.** Keep each money email's full text, not the preview. Fetch the
past year again from Gmail by the stored message ids, re-read every day,
and compare with the rows he has before anything replaces them. Limits:
the 200-character preview is Gmail's own and cannot grow; the Gmail
server's 8 KB body cap (`tools/gmail-mcp-server/src/gmailClient.ts`) is
there to protect model prompts, so the build measures his longest summary
and lifts it for rule reading if any is cut (a cut day fails its equation,
so it cannot pass unseen); the 3,000-character trim before the model
(`truncateBody`) does not apply to rule reading.

**Set aside.** The model given the rules as hints (still a guess, nothing
proves it); a bank-feed service such as Plaid (his data to a third party,
for data he already has); Chase's monthly download file as the record (a
useful optional cross-check, not needed when the daily emails close).

Built 2026-12-07 in the same session, at his word ("no new session, go
ahead yourself"), acceptance probe first.

**What shipped.** `ext/budget/bank-rules.js` reads every Chase email family
by a fixed rule (daily summary, card purchase, debit card, sent, direct
deposit, check deposit, Zelle received, card payment scheduled and
received, mortgage, gas station, cash back, and notices that move no
money). `ext/budget/bank-ledger.js` builds the rule-made rows from the
readings. Each summary line is one row; alerts name lines; a
same-day equal withdrawal and deposit between his accounts is one
transfer. A line nothing names waits in Review with the bank's label
("What was this?"). A gas-station alert with no amount waits as
"How much?". An alert inside the summaries' span that no summary lists
waits as "Not at the bank". The rows he edited are kept and take the
lines they match. A kept row with no money ($0, or hidden as a duplicate)
does not stand in for its email. A rule row he deletes is not brought
back: its trash entry is kept past the 30-day purge for that reason. The model reads only what no rule reads, and its rows wait in
Review ("Read by the AI"). Categories come from rules, then his past
choices, then the model. Migration 020 keeps each email's full text and
its reading. Reconcile shows "N of M days match the bank" and names each
day that does not, with both sums. The command **Reread Bank Emails…**
fetches the mail again and compares. It replaces rows only after he
clicks Replace. Cancel leaves his rows and accounts as they were; the
fetched email text and readings are kept, unused until a Replace. The Gmail paging code moved to
`gmail-fetch.js`. The 8 KB body cap was not lifted: his money emails are
about 2 KB.

**How it was checked.** The acceptance probe
(`tests/probes/budget-bank-rules-acceptance.mjs`, written by the verifier
before the build) passes 40 of 40 on the built app, hidden. 18 unit tests
(`tests/unit/budgetBankRules.test.ts`); the six for the review and
claim-check fixes were each seen to fail on the code before them. Offline, on his year of Chase mail
(1,542 emails): the rules read 1,530; about 13 a year go to the model;
all 406 daily summaries' days match the rows the rules make. On a copy of
his ledger (his real file untouched), 271 of 406 days match today and
398 after the reread. Each of the 8 left traces to a row he edited by
hand: card payments he moved onto the cards as purchases, and a mortgage
row dated Nov 16 that the bank posted Nov 30. Reconcile names those days.
The ledger-integrity probe's U1/U3 were changed by the verifier (the first
copy may wait in Review, per point 5 above), commit e73c2a4f.

**Reported and left (skeptic: real but minor).** Two equal card
payments to one card within 5 days would merge into one (none in his
mail; the second line would show in Review). A sync stopped partway
builds the rule rows at the next rule email. Summary lines are not
checked against the summary's own totals (every one of his does sum). The
reread does not wait for a running sync. A new account that only a
summary names gets the kind "other". Reconcile's day list label is not a
heading like its neighbours, and its list is unstyled.

**What only his machine can show.** The first launch runs migrations 019
and 020. Then **Reread Bank Emails…** in the app: it fetches about 1,500
emails (Gmail paces it, roughly a quarter hour), shows the comparison and
asks; no row or account changes until he clicks Replace. The Gmail sign-in was
renewed on 2026-12-07.
