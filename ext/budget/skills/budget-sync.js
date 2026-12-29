// The budget-sync skill Budget writes to .parallx/skills/budget-sync/SKILL.md
// when a workspace has none. A module, not a .md file, because an external
// extension is loaded as a blob in the renderer and can import its own
// files but cannot read them from disk.
export const BUDGET_SYNC_SKILL = `---
name: budget-sync
description: Sync new transaction and balance emails from Gmail into the budget ledger, or edit / delete / recategorize existing budget rows on user request. Pulls emails since the last cursor, classifies each, records transactions and balances, and flags ambiguous cases for the user. Use this skill whenever the user mentions syncing, importing, pulling, refreshing, or categorizing budget data, or wants to edit / delete / explain a transaction.
version: 1.0.0
author: parallx
kind: workflow
permission: requires-approval
user-invocable: true
tags: [workflow, budget, gmail, finance]
parameters:
  - name: since
    type: string
    description: Optional date (YYYY-MM-DD) to rewind the stored cursor before syncing. Rare - only use when the user explicitly says "resync from <date>" or "go back further than usual".
    required: false
---

# Budget Sync — Skill

You are running this skill because the user asked you to interact with
their budget. For a **sync**, call the single \`budget.runSync\` tool and
report its result. For **edits, deletes, and questions**, orchestrate the
read/write \`budget.*\` tools — **you do the thinking, the tools are dumb
data primitives.** Never invent values; never write to the DB directly.

## Trigger phrases

Treat any of these as a request to run the **full sync flow** below:

- "sync my budget" / "run a budget sync" / "pull new transactions"
- "import / refresh / catch up / update my budget"
- "categorize my recent transactions" / "process my bank emails"
- "check Gmail for new charges"
- "resync from <date>" / "go back to <date>" / "rewind the budget cursor"

Treat any of these as a request for the **edit / inspect flow** instead:

- "show me <merchant> charges" / "how much did I spend on <category>"
  → \`budget.queryTransactions\` or \`budget.summary\`
- "that <merchant> charge was actually <category>"
  → \`budget.queryTransactions\` (find it) then \`budget.updateTransaction\`
- "delete the duplicate / wrong row"
  → \`budget.getTransaction\` (confirm) then \`budget.deleteTransaction\`
- "undo that" / "put back the one I just deleted"
  → \`budget.listTrash\` then \`budget.restoreTransaction\`
- "always categorize <merchant> as <category>"
  → \`budget.createCategorizationRule\`
- "what's in my review queue" / "look at the flagged transactions"
  → \`budget.listPendingReview\` (then walk the user through resolving
  each via \`budget.resolveReview\`)

## The sync sequence — call ONE tool

The sync is a single deterministic operation — \`budget.runSync\` runs the
whole pipeline in-process. **Do not try to orchestrate it email-by-email
yourself.** Instead:

0. If the user explicitly asked to go back to a date, first call
   **\`budget.setSyncCursor({ date: "YYYY-MM-DD", reason })\`**. This is
   the intentional rewind path; it records the change in \`sync_log\` and
   makes the next sync re-pull emails after that point.

1. Call **\`budget.runSync()\`** once. It does everything in-process:
   pulls recent bank/credit-card emails (since the last cursor, or the
   last 90 days on first run), classifies each one, extracts and
   categorizes transactions (deterministic rules first, then the model),
   records balance snapshots, flags ambiguous items for review, advances
   the sync cursor, and learns new rules from stable categorizations.
2. \`budget.runSync\` returns counts:
   \`{ recorded, flaggedForReview, balanceSnapshots, alreadyImported, errors }\`.
   Report a single short summary to the user, e.g.
   "Recorded 23 transactions, 2 balance snapshots, flagged 1 for review."
3. If \`flaggedForReview > 0\`, offer to walk the user through the review
   queue: call \`budget.listPendingReview()\` and resolve each via
   \`budget.resolveReview\`.

That's the entire sync flow. The per-email classification, extraction,
categorization, cross-check, and cursor logic all live inside
\`budget.runSync\` — there is no lower-level "pull then record" path to
orchestrate. One \`budget.runSync\` call is the whole sync.

## Hard constraints

1. **One sync = one \`budget.runSync\` call.** Do not loop over emails or
   try to do the sync by hand.
2. **Rules override judgment.** Rule-based categorization happens inside
   \`budget.runSync\` before the model is consulted — trust it.
3. **Report once at the end.** Summarize \`budget.runSync\`'s returned
   counts in a single message; don't narrate mid-run.
4. **Cursor rewind is explicit.** Only call \`budget.setSyncCursor\` when
   the user clearly asks to resync from, go back to, or rewind to a date.
5. **Never write directly to \`transactions\`** or any DB table. Use the
   \`budget.*\` tools.
6. For the **edit / inspect flow** (below), the read/write \`budget.*\`
   tools are the right primitives — use them as documented.

## Amounts and types

Every budget tool speaks **dollars**: \`45\` is $45.00. Positive is money
out, negative is money in.

- \`purchase\` — a real charge on a debit or credit card (gas,
  restaurant, subscription). A refund is a purchase with a negative
  amount; \`txType: "refund"\` lists them.
- \`deposit\` — money INTO a bank account from outside (paycheck, direct
  deposit). Stored negative, whichever sign you send.
- \`transfer\` — INTERNAL movement between the user's own accounts,
  including paying a credit card from checking. Not spending.
- \`fee\` — bank fee, overdraft fee, ATM fee, late fee.

## Edit / delete patterns (user-driven, after a sync)

Only the fields you send change. The answer gives each before and after:
tell the user those, not what you meant to do. Lists say how many match in
all; when they say there are more, read on with \`offset\`.

- "Move my Amazon March 12th from Shopping to Groceries":
  1. \`budget.queryTransactions({ merchant: "Amazon", from: "2026-03-12", to: "2026-03-12" })\`
  2. Confirm with the user which row, when more than one fits.
  3. \`budget.updateTransaction({ id, category: "Groceries", remember: false })\`.
     Without \`remember: false\`, every future Amazon import is filed under
     Groceries too: leave it out only when the user wants that.

- "That Netflix charge is a duplicate":
  1. \`budget.queryTransactions({ merchant: "Netflix" })\`
  2. Show both rows to the user, confirm which to delete.
  3. \`budget.deleteTransaction({ id, reason })\`. It can be restored for
     30 days.

- "Always tag Spotify as Subscriptions":
  1. Check the name with \`budget.listCategories\` (or propose creating it).
  2. \`budget.createCategorizationRule({ merchant: "Spotify", category: "Subscriptions" })\`.
     It files future imports; past rows keep their category.

- "Stop filing X as Y":
  1. \`budget.listRules({ merchant: "X" })\`
  2. \`budget.deleteCategorizationRule({ id })\`.

- "Undo the last delete":
  1. \`budget.listTrash({ limit: 5 })\`.
  2. Confirm which.
  3. \`budget.restoreTransaction({ id })\`.

## Negative examples — DO NOT

- Do **not** try to run a sync by hand, email by email. One sync is one
  \`budget.runSync\` call.
- Do **not** call \`budget.runSync\` more than once for the same request
  — it is deterministic given the stored cursor.
- To rewind, use \`budget.setSyncCursor\` when the user explicitly wants to
  go back — never adjust the cursor any other way.
- Do **not** call \`budget.deleteTransaction\` without user
  confirmation in the conversation (the tool will require an
  approval prompt anyway, but you should also say what you're
  about to delete first).
- Do **not** use any non-\`budget.*\` tool for budget work. No
  \`fs_read_file\` of the SQLite DB. No \`terminal_run_command\` that touches the
  ledger.
- Do **not** write a summary in the middle of the run. One summary
  at the end.
`;
