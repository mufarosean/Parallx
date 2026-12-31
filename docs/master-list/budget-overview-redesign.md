# Budget Overview redesign (picked 2026-12-08: 1A 2A 3A; built the same day, his verdict owed)

His words on the first round: "I don't think you understand the point of
the overview page. It's not about tracking spending. First it is knowing
the balances of my Checking and Savings. Then it is tracking spending,
overall, and by category plan. ... Subscriptions could be its own tab.
Redo." Second round drawn the same day with his own figures, kept as a
local page (not published, not in the repo), from the bar read that day
(Copilot Money, YNAB, Rocket Money, Quicken Simplifi help pages; Monarch
product pages; Empower unreadable). Choices: 1A one card per account with
this month's change and a three-month line (pick) or 1B one cash total;
2A what is left for the month, then the categories using most of their
plan, spent of planned with today marked (pick) or 2B what is left per
category; 3A a Subscriptions tab as one list with monthly total, next
charge and flags for a price rise, a varying price, a duplicate payee
name, less-often and stopped ones (pick) or 3B what still charges this
month by date. No plan is set yet; the drawings seed one from his last
three months per category. Needed with any pick: the bills list rebuilt
from recurring payees. His picks, in his words: "1A 2A 3A."

His next words: "Currently there are things being pulled as subscriptions
that are not, how do I fix these?" The recurring detector
(`detectRecurring` in ext/budget/main.js) takes any payee seen three times
in 180 days at a weekly, biweekly or monthly gap, so grocery stores, a
coffee shop, food delivery, game purchases and a gas station show as
recurring. The 3A build must: find a subscription only from a steady price
and a steady gap; join one payee's spellings; keep bills (utilities,
insurance, the mortgage) apart from subscriptions; and give each row a
"Not a Subscription" action that stays, unlike today's "Mark Cancelled",
which means it stopped.

His word: "Build it in this session." Built on dev (00344785, 9bb94622,
c6c1e421 and the fix after the claim check):
- **Overview, balances first (1A).** One card per checking and savings
  account that has a balance from the bank (credit cards and archived
  accounts left out): the balance last stated, its date, the change since
  last month's last balance ("No change since" when none), a line of the
  three month-ends and now. When the month has bank daily summaries, one
  line under the cards: "Every day this month matches the bank", or the
  days that are off with Open Reconcile.
- **Spending this month (2A).** "$X left of $Y planned", "$Z spent", a bar
  with today marked, and a sentence against today's share of the plan. A
  category's plan is the limit Plan > Limits set for the month (with
  rollover), else its default limit, else the plain average of its last
  three full months rounded to $10, marked "average". Up to six categories
  with spending, by share used, then "N more categories with nothing spent
  yet". Edit Plan opens Limits. The sidebar's glance reads the same
  numbers (I saw it disagree with the Overview in the probe's screenshot
  and changed it).
- **Where the Overview and Plan > Limits differ, on screen:** Limits
  counts bills still to come; Limits shows "No limit" where the Overview
  plans the average; and Limits already suggests "Use $X... from the last
  three months" by its own rule (weighted 0.5/0.3/0.2, rounded up to $5,
  never below recurring bills). Two rules for one idea: to bring to one.
- **Subscriptions, its own section (3A)** (`subscriptions-find.js`,
  `subscriptions-view.js`, migration 021). Found from three years of
  confirmed charges: a steady price (or one that rose, or one that varies
  with 4+ charges whose every gap holds within a few days) at a monthly,
  quarterly or yearly gap. Bills are left out when the category or the
  payee has a word starting with utilit, mortgage, rent or insurance.
  Spellings are joined when they differ only in case, punctuation or store
  numbers, or when one ends with the other (5+ letters): "Netflix" and
  "Netflix.com" stay two rows. Totals a month and a year; tabs Active,
  Less often, Stopped (the last year) and Not subscriptions. Rows name the
  price, how often, the next charge (the same day one cadence on), "Up
  from $X in Month" and "Varies $X to $Y". Not a Subscription hides the
  payee under those same spellings for good, with Undo; the Not
  subscriptions tab has Show Again.
- **Follow-up the same day, his word "lets fix the last few things"
  (dff30e9b and the fix after its review):**
  - Bills in Plan are found by the same rule (`billOf` in
    `subscriptions-find.js`): a steady gap and a steady price, or a
    utility, mortgage, rent, housing or insurance bill (monthly or slower)
    whose price varies, or one plan at its own price (Apple, stored as the
    sum of its plans). A row detection made goes only when its payee is
    checked again, fails, is not a bill word, and its price varies; his
    confirmed, cancelled or reactivated bills always stay. Simulated read
    only on his ledger: Amazon.com, Amazon Marketplace, Uber Eats, EA,
    PayPal and one EVERYDAY row leave Bills at his next sync; his mortgage,
    utilities, insurance, Apple and the subscriptions stay. The Overview
    no longer shows bills (its Bills card is gone).
  - Plan > Limits suggests by the Overview's rule, and with no limit its
    field shows "Average $X", the Overview's own number for that month.
  - The next charge keeps the plan's usual day, also after a short month
    or a charge posted late; "The month ended" only after the last day;
    row buttons are in the scene and say their payee; long category names
    end in "..."; the keyboard audit seeds a small Budget ledger and covers
    Subscriptions (0 on Overview, Plan, Bills, Subscriptions).
  - Its correctness review found six defects (the sweep comparing names
    case-folded two ways, Housing not a bill word, a reactivated bill
    swept, a multi-plan payee stored at the average, a late-posted charge
    pushing the next date a month on, the placeholder disagreeing with the
    Overview); all fixed, each with a test that fails before.
- **How it was checked.** The acceptance probe
  (`tests/probes/budget-overview-redesign-acceptance.mjs`, written first
  by the verifier; 32 checks plus 6 guards, the 32 failing on the app
  before) passes 38 of 38 on the real build, seeded data, on the code as
  shipped. The verifier changed it twice (B9 matched the whole Balances
  section; N2/N4 pressed another row's button), each its own commit with
  the reason. Unit tests `budgetSubscriptions.test.ts` and
  `budgetOverviewData.test.ts`; the four added after review fail on the
  code before the fix. Correctness review: five findings; three fixed
  (Plan's per-month limits ignored; yearly plans vanishing between
  renewals; a dismissed payee back under a longer spelling); two reported
  and left (the next date after a short month up to 3 days early; "The
  month ended" said on its last day). Claim check: "rent" inside a name
  ("Current", "Parentsquare") made it a bill; fixed. Modularity: clean.
  Access: a narrow pane hid how often and when, fixed; reported and left:
  row buttons have no scene id, every "Not a Subscription" has the same
  spoken name (the payee only in its tooltip), long category names are cut
  without "...". Keyboard audit on Overview and Subscriptions: 0, on an
  empty Budget (the audit seed has no Budget data, so the rows were not
  reached). Touch drags: all ok.
- **Run on his ledger, read only, detector only (not the app), on the
  shipped code:** 13 active monthly subscriptions and 2 stopped; nothing
  less often (PlayStation is in the ledger once, confirmed in March).
- **Only his machine can show:** the cards and plan on his real accounts,
  whether the averages read right as a plan, and whether anything still
  shows as a subscription that is not.

## Overview and Transactions again (asked 2026-12-30, mock-up shown the same day, his picks owed)

Mock-up: https://claude.ai/artifact/1GvE4Zpvn1puY5RSwxbuos

His words: "The transactions view, do not group by date, have date be a column, mock it up for me. This way the transactions show in a clear order with no random spaces. And in overview. Why can't user choose what categories they want shown? The overview is underwhelming, has busy wording, things not aligned, things not capitalized, things that do not make sense. Like 'Spending this month': we know this is a monthly view ... We should not show cents here, we should round. Why is the edit plan button just permanently there, it should show on hover. The charts are useless and don't show anything. 'Synced today, 64 new', that looks awful. It should be minimalistic, but actually insightful." He goes through Budget view by view until each is right.

- Overview: **1A** (pick) four figures (Checking, Savings, Left to Spend, Spent against usual), one line of the month's spending against the plan and against usual, then the categories as an aligned table with Left and vs. Usual. **1B** no line: category bars in dollars on one scale with the plan marked.
- Either way: Choose Categories… (tick, drag to order) and Edit Plan show on hover, keyboard focus and touch; what is left out adds up in Everything Else; whole dollars; no sync box (the sidebar has the sync time and the review count; a failed sync still gets a line); Title Case.
- Usual: his average over the last three full months, day by day.
- Transactions: **2A** (pick) a table with Date, Merchant, Category, Account, Amount, the date on every row, any heading sorts, one line a row. **2B** the date shown once a day. The six filter chips become one list; cents stay.
- Rests on search extracts of the help pages of Copilot Money (left to spend, a solid line against a dotted pace), Monarch (choose and arrange the dashboard) and Lunch Money (a sortable table). The pages themselves could not be opened from the cloud.

### Second drawing of the Overview, the same day (his verdict owed)

Of the first (1A, 1B; both dropped): "You are trying to force insights into UI and that makes it feel busy. The comparison to usual is not needed. The little lines under each account total are not necessary, that is insight the user should be able to get from our charts. ... That first row should be the Checking balance, Savings balance and the overall progress for the month, you do not need left to spend and spent, they are two sides of the same coin. ... The charts should be able to be switched, user should be able to see Checking changes, Savings, spending, net income. It should feel modular, responsive."

- First row: Checking, Savings, Monthly Budget (spent of planned, with its bar). Nothing under a number.
- One chart, switched: Checking, Savings (lines of the bank's balances), Spending, Net Income (a bar a month; net income is money in less spending, transfers left out), the last six months.
- Categories beside it: the ones he chose, spent of planned with a bar, red when over. Edit shows on hover, focus and touch: tick what is shown and set each plan in one list.
- Every part is a block on one grid of three; in a narrow page they stack.
- The sidebar's Left to Spend card goes: the page says it.
- Transactions: the table with the date on every row, as first drawn (2A). He said nothing against it.
- The rule for every tool is in CLAUDE.md (A page shows where things stand).
- Transactions' top, of the first drawing: "this looks busy, boxes different sizes, we should do better" (2026-12-30). Now four equal icons at the right of the title: Search (opens a field in its place), Filter (type and account in one list; the icon stays lit while a filter is on), Add, More. No boxes, no filled button.
- "Can a user sort by amount, category, or account?" Every heading sorts: Date, Merchant, Category, Account, Amount (by size). A second click turns the order round; ties keep the newest first; the arrow marks the one in use.

### Built (his word "Build both", 2026-12-30)

- **The category menu chooses what shows, and only that.** I had put the budgets' amounts into it as fields. His words: "That menu is for only choosing what categories get shown. That's it. This is your problem, you build things with twenty different uses in one." It is a box and a name a line, as in the picture he sent back. Budgets are set on Plan; the Overview has no way to edit them. The categories show in the Categories page's order.
- Overview (`overview-view.js`, `overview-chart.js`, `overview-data.js`): Checking and Savings are each their accounts together. Monthly Budget is all confirmed spending of the month, filed or not, the same amount its bar in the chart shows. The chart opens on the one it was left on; pointing at it, a finger or the arrow keys read out an amount. A category opens its transactions.
- Gone from the Overview: the sync box (a failed sync still gets a line), the day the bank and the ledger differ (Plan › Reconcile has it), possible duplicates (Review has them), the count of transfers the AI typed.
- Transactions (`transactions-view.js`): sorted in the ledger, so the first 500 are the right ones; the sort rides in the address. Search, Filter and Add are commands too.
- In the kit, for every tool: `createRecord` and `createSortHeadings` (`src/ui/records.ts`), and `tools` in a page header (equal icons before ⋯).
- Checked: the Overview's acceptance probe written again to his words (33 checks), the places, ledger and account probes, the keyboard audit on every Budget screen (0), dark, light and narrow.

## Plan (asked 2026-12-30: "do the Plan view next, mock it up first"; drawn the same day, his word owed)

Mock-up: https://claude.ai/artifact/ENFd6eNAa9YBPa5ZLfVikJ

- **Budgets** (was Limits): each category and its budget, a total. Press an amount to type over it; it holds from that month on until changed. Gone: left to spend, expected income, bills and goals shares, the "Use $600" suggestions, Copy November, Plan January.
- **Bills**: a table by due date: Due, Merchant, Category, How Often, Amount. Subscriptions stay on their own page. Gone: the three cards, Detect Bills (every sync does it). Owed: whether marking a bill cancelled stays.
- **Trends**: where the money went, by category or by merchant, 3, 6 or 12 months. Gone: what the Overview's chart shows already (income, spending, net), the savings rate, the month table.
- **Reconcile**: only the days that do not match the bank, for an account. Owed: whether typing in a statement balance by hand (and its history) stays.

### Plan, built (his word "build Plan as drawn", 2026-12-30)

- A budget holds from the month it is set in until it is changed, and the months before stay (`budgets.js`: the last one set for that month or an earlier one, else the category's own, else none). One rule for Plan, the Overview, Categories and the AI's `budget.setBudget`, which each had their own. A category never set shows its three-month average, the same amount the Overview uses.
- Gone with his word, and out of the code: marking a bill cancelled or confirming it (bills he cancelled before stay out), the statement form and its history (what was saved stays in the database), left to spend, expected income, the suggestions, the cards and the old charts (`main.js` 1,500 lines shorter).
- The views are `plan-view.js`. Bills leaves out every payee Subscriptions shows.
- Checked: `budget-plan-probe` (16 checks, real app), `budgetPlanView.test`, the places, ledger and Overview probes, the keyboard audit (0).

### The Overview's chart can be used (2026-12-30)

His words: "why are the graphs not interactible?", "Open its transactions", and "user should be able to choose the time frame at the bottom. what if they just want to see weeks in a month or days within a single month, vs seeing those months, why are the months shown limited??"

- The amount shows above the bar or point pointed at. Pressing it (or Enter) opens its transactions: spending only from Spending, everything from Net Income, the account's own from a balance. Transactions can now be on a run of days (`day` and `to` in its address).
- A time frame under the chart: Days or Weeks of the month shown (Sunday to Saturday, cut at the month's ends), or Months, every one from the first in the ledger to the month shown. What it was left on is kept.
- The six months were hard-coded; that limit is gone. A balance shows what was held as each day, week or month ended.
- Checked: `budgetOverviewData` and `budgetOverviewView` tests, the Overview's acceptance probe (C1 to C8).

## Review (asked 2026-12-30: "do the Review page next, mock it up first"; drawn the same day, his word owed)

Mock-up: https://claude.ai/artifact/SdKsm7ePb2SA1SjMiuC5dj

- The same table as Transactions, with one question a row: what is it? The Category cell holds the app's guess (a category, Transfer, Duplicate) or Choose…. The check accepts the guess; choosing anything settles the row at once. The row leaves, with Undo.
- The list a cell opens: his categories, then Income and Transfer, then Don't Count It. No separate type.
- Pressing the merchant opens the transaction as in Transactions, for the email and the rest.
- Gone: the list beside a card, Why it is here, the type switch with its explanation, the category dropdown under it, Confirm and Skip, "1 of 5".
- Owed: whether a category chosen here is remembered for that merchant without asking (today a ticked box says so each time).

### Review, built (his words "Build and remember", 2026-12-30)

- `review-view.js`. The check accepts the guess, a choice settles the row, both with the app's own Undo toast. Undo puts the row back whole and forgets the rule it made.
- A category given to a merchant is always remembered, whether chosen or accepted; never for a bank's own label ("Withdrawal"). Merchants and Rules still changes or stops one.
- Why a row is here is the tooltip on its category, as in Transactions. A charge the bank named no amount for says Enter… and opens the transaction.
- Checked: `budget-review-probe` (16 checks, real app), `budgetReviewView.test`, the places probe, the keyboard audit (0).

## Subscriptions (asked 2026-12-30: "Draw Subscriptions"; drawn the same day, his word owed)

Mock-up: https://claude.ai/artifact/Ujqct5HqUyKsi1DLpTpHUi

- The same table as Plan's Bills: Next, Merchant, How Often, Amount, soonest first, each heading sorts; Per Month as the last row (a yearly one counts a twelfth).
- One switch: Active, Stopped, Hidden. Less often is not a list of its own: How Often says it.
- No button on a row (his words, of a crossed-out eye on each: "what is this?", then "Why not add as aright click menu or soemnthing, we can simplify things"). Right-click: See Transactions, Edit…, Not a Subscription (with Undo); under Hidden, Show Again. The same menu by keyboard and by press and hold.
- Added by hand (his words: "isx stehre way to manually add subscriptions? and how often they get charged?"; there was none): + in the header opens Merchant, Amount, How often (Weekly, Monthly, Every 3 Months, Every 6 Months, Yearly), Next charge. Edit… is the same form on any row, found or added.
- Gone: the total's card with the year and the count, counts on the switch, "Varies", "Up from", "Also charged as", the paragraph at the foot.
- When an added one's charge arrives, that charge moves Next on; what he typed for how often holds over what the app finds.

### Subscriptions, built (his word "Build Subscriptions", 2026-12-30)

- `subscriptions-view.js`, `subscriptions-form.js`, and `subscriptions-set.js`: what he adds or edits is kept in `subscriptions_set` and laid over what the charges say; the ledger is never changed. Plan's Bills reads the same list, so nothing shows on both.
- A charge is the added one's when the payee's name holds what he typed ("Netflix" in "NETFLIX.COM") and the price is within a quarter. From then on it gives the price and the next date, and one whose charges stop goes to Stopped. One whose charges never reach the ledger goes on by the calendar.
- Edit… stands for the payee, or for one of its plans when it has several. Adding one that was hidden brings it back.
- See Transactions opens every month (`every=1`, a chip to take off).
- `drawer.js` has `openDrawer`; the transaction, asset and goal forms still build their own shell.
- Checked: `budgetSubscriptionsSet.test`, `budget-subscriptions-probe` (22 checks, real app), the Overview's and Plan's probes, the keyboard audit.

## Net Worth and Goals (asked 2026-12-30: "Draw Net Worth & Goals"; drawn the same day)

Mock-up: https://claude.ai/artifact/WxbXREF4m8GKYf2k5qURFa

- One switch: Net Worth, Goals, Hidden. + adds to the list shown (an asset or debt, or a goal).
- Net Worth is one table: Name, Kind, As Of, Amount, largest first, a debt below zero; Net Worth as the last row. A bank account is one row, not one in the list and another in a table under it. One with no balance in its emails says No Balance.
- Goals: name, a bar, By, "$1,200 of $4,500".
- Right-click: a bank account has See Transactions, Edit… (name and kind), Hide; one added by hand, or a goal, has Edit… and Delete, with Undo; under Hidden, Show Again.
- The forms: Name, Kind (one list, assets then debts, in place of Type and Class), Amount, As of; and Name, Saved so far, Target, By. Notes leave both forms; what is saved in them stays.
- Gone: Assets, Liabilities and the 30-day change, percent of assets, "from balance emails", group subtotals, transaction counts, the last four digits (kept in a name when two are alike), the goals' estimates (what is left over a month, on pace, when you would get there).

### Net Worth and Goals, built (his word "Build Net Worth & Goals", 2026-12-31)

- `worth-view.js` and `worth-forms.js`. `menu-table.js` is the table it shares with Subscriptions: the switch, headings that sort, the row's menu, where the keys go when a row leaves.
- A date in another year says its year. A goal past its target is a full bar, never a red one.
- An account's kind chosen in its form is final, as before; a name that only said the kind follows it.
- Notes written before stay in the ledger; the forms do not show or change them.
- Checked: `budgetWorth.test`, `budget-worth-probe` (23 checks, real app), the account-kind, Subscriptions, Overview and getting-around probes, the keyboard audit. `budgetGoalNeed.test` went with the estimate it tested.

## Merchants and Rules (asked 2026-12-31: "Draw Merchants & Rules"; drawn the same day)

Mock-up: https://claude.ai/artifact/Q9wSvj2VKxhj6gjxA5s9RG

- One switch: Rules, No Rule (merchants the AI sorts each time), Off. One table: Merchant, Category, Made By (You or Learned).
- Right-click a rule: See Transactions, Edit…, Turn Off (Turn On under Off), Delete, with Undo. A merchant with no rule: See Transactions, Make a Rule… (the form, filled in).
- The form is the same drawer as the others: Merchant, Match (Contains, Exactly, Pattern), Category, and "Change 6 past purchases too", off until he turns it on and shown only when there are some.
- Gone: the paragraph at the top, the hints under the headings, "is exactly" under a name, Used and Times, the list of what would change before saving, the question before a delete (Undo instead).

### Merchants and Rules, built (his word "Build with search", 2026-12-31)

- `rules-view.js`. The search is Transactions' own, moved to `header-search.js` for both; it looks at merchants and categories, in the list shown. `drawer.js` has `openForm`, which the subscription, account, asset, goal and rule forms use.
- Undo of a delete puts the rule back whole, with the purchases it had sorted.
- A rule made or edited here is his ("You") and goes before a learned one, as before. A category he set by hand on a purchase is never changed by a rule.
- See Transactions is not offered on a Pattern rule: its text is not words to look for.
- Checked: `budgetRulesView.test`, `budget-rules-probe` (23 checks, real app), the Subscriptions, Net Worth, places and getting-around probes, the keyboard audit.

## Categories (asked 2026-12-31: "Draw Categories"; drawn the same day)

Mock-up: https://claude.ai/artifact/WfoMYVi83hvCvw9naaujeY

- One switch: Active, Hidden. One table: the name with its color, and its kind.
- Right-click: See Transactions, Edit…, Hide (with Undo); under Hidden, Show Again.
- The form: Name, Kind, Color (the kit's row of colors, in place of the system's color box). + adds one with the same form, where today it asks only for a name.
- Gone: Budget (Plan is where it is set), the transaction count, the boxes and menus in every row.
- The Overview and Plan list categories in their stored order, which no page can change, today or as drawn. Offered: whether he wants to set it.

### Categories, built (his word "Build Categories", 2026-12-31)

- `categories-view.js`. The colors are the eleven a new ledger starts with; a category with another keeps it, as a twelfth.
- A name already used, hidden ones included, is said and not added.
- A hidden category cannot be chosen, its rules rest and its budget leaves the plan, as Archive did.
- Checked: `budget-categories-probe` (18 checks, real app), the other Budget probes, the keyboard audit.
- With this every Budget view he asked for is redone: Overview, Transactions, Plan, Review, Subscriptions, Net Worth and Goals, Merchants and Rules, Categories.
