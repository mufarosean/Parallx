# The companion: the core of autonomy

**His words (2026-11-30, spelling corrected):** "this heartbeat feature
is crucial to making the AI feel alive. Imagine having an AI companion
that is fully adept to the whole app, who you are, your goals for the
workspace, it learns to anticipate, learns patterns, not stupid patterns
like, you opened this tab, no, real workflows." "What is the core of this
idea, we build that core and we build it well, everything else is
scaffolding around it." "Autonomy means autonomy, if I have to intervene
to give the AI access, that is not autonomy. We give the autonomous AI
full access." "I need to be able to see what it is thinking and seeing. I
need to be able to steer if needed." On the build as it was: "it fails
more than it succeeds." His go the same day: "plan the work. Put it
through our full workflow, execute. I will review at the end."

The design is `docs/AUTONOMY.md` (rewritten 2026-11-30 around one core:
the Record, expectations, one loop; six papers read that day). Six
pieces. Pieces 1 and 2 are built; 3 to 6 follow in the same run (his
word of 2026-12-01: "keep going, don't stop until all six are done",
which sets "one piece to a session" aside for this run).

| Piece | What | State |
|---|---|---|
| 1 | The Record, expectations and the loop; scheduled routines with a turn for the model onto it | Built 2026-11-30 (below). It removed nothing of the old build |
| 2 | The tool registration: records, events, expectations (Planner, Flashcards, Budget, Study); search and chat read every tool's records | Built 2026-12-01 (below, after piece 1) |
| 3 | Undo of a run, or of one change in it | Not started |
| 4 | Noticing: a missed or surprising expectation is a reason to act or speak; his reaction recorded; the widget refresh and the heartbeat's watches onto the loop | Not started |
| 5 | Learning: repeated work becomes an expectation it infers, then a procedure it offers to take over; thinking while idle | Not started |
| 6 | Removal of what is left of the old build | Not started |

**Piece 1, built 2026-11-30.** What changed for him:

- *The failure he described.* A routine with a schedule and a turn for
  the model is now run by one loop. That run, and every other run started
  through the background runner that nobody started by hand (a dashboard
  widget's scheduled refresh), has the access Auto gives a turn he
  starts, whatever the permission mode; so does a helper it spawns. The
  old autonomy level no longer decides them. Seen in the app on a
  stand-in of his quote routine, on Ask and on Auto: the row is added
  with nobody approving. Careful mode and the widget refresh are read in
  code and unit-tested, not seen in the app. His own quote job was not
  looked at (his workspace is not in the repo).
- *The truth about a failure.* A tool that fails is recorded in the
  tool's own words (seen in the app). A tool he set to never run says so
  (seen in the app). A background run that needs an approval nobody is
  there to give is told that, and no longer "rejected by user"
  (unit-tested for the app's tools and read in code for skills run as
  tools; not seen in the app, since the runs that used to hit it now
  have access). One case still says "rejected by user" with nobody
  asked: a turn he is present for when no approval dialog is wired.
- *Done is checked, not claimed.* A routine can say how the app tells it
  did its job. One check exists so far, registered by Canvas: a row was
  added to a named database since the period began. The routine is met
  only when that check passes. A run whose model says it finished and
  whose row is not there is recorded as an error, not as ok.
- *Progress survives.* What a try read, found and tried, and why it
  failed, is kept on that period's attempt. The next try, and Continue In
  Chat, are handed it and told not to redo what worked. When the chat
  turn adds the row, the same expectation becomes met and no second run
  follows. What is handed on is clipped: 1,500 characters an entry, the
  newest 9,000 in all, the model's reasoning left out.
- *One run a period.* "Daily at 05:00" is once per day, at or after
  05:00. Closed at the slot, it runs once at the next open (seen in the
  app). Unmet, the loop tries again by itself after 5 minutes, then 30,
  then waits for him and says so (unit-tested with the clock in the
  test's hands; the probe only shows a second try on the next wake). It
  looks every 30 seconds, while the app is open and not paused.
- *The Record.* One ordered record in the workspace database: why it
  woke, what earlier tries had done (the task itself is not recorded),
  what it means to do (written and awaited before the tool starts; the
  order is seen in the app, a crash was not tried), each call and result
  (arguments kept to 2,000 characters, results to 4,000), the model's
  words as they stream, what the app's check found, what he said. In it:
  runs started through the background runner (routine turns, widget
  refreshes) and heartbeat ticks. Not in it: cron jobs extensions
  schedule, a routine's tool and command steps, a helper's own calls,
  skills run as tools, and an extension's own AI calls (Budget's reading
  of his emails is still unrecorded; that is piece 2).
- *The Feed.* Agents has a Feed tab that shows the Record as it happens:
  the newest 400 entries, each cut to 1,200 characters, with no way yet
  to see older ones. While a routine's run is going, or one is left
  unfinished, there is a field to speak to it: his words are kept as his
  and put in front of the model at its next call (seen in the app), or
  handed to the next try. An unfinished attempt has Continue In Chat. A
  widget's or the heartbeat's run can be watched, not steered. A Run Now
  before a routine's first slot has no field and no Continue In Chat.

**Where it lives.** Core: `src/services/companion/` (the store, the
loop, the run tap, the period reading), migration `020_companion.sql`
(tables `companion_record`, `companion_expectations`,
`companion_attempts`, `companion_marks`). Seams: the tools service (every
tool call), the language models service (every model call, ahead of the
broker's buffer), the routine service (a schedule owner; `expect` on an
agent-turn step). Canvas registers its check; Agents owns the Feed. The
core names no tool.

**How it was checked.**

- *The acceptance probe* `tests/probes/companion-core-acceptance.mjs`,
  written by a verifier from his words before the build and committed
  alone (`75e8d2a53`: 70 checks, 62 failing on the app as it was). A
  skeptic found six checks that could pass without the piece working, and
  gaps; the verifier corrected them before the build (`4a61c6ed7`: 92
  checks, 79 failing). After the build the verifier corrected two more
  (`f3aa8c2fb`): they looked for a text field's id on the `<input>`,
  where the app's kit puts it on the field's frame and the name on the
  input inside. The verifier reported confirming that on the real app
  and that the corrected checks still fail when the name or the input is
  taken away; that rests on its report, there is no log of it. The
  builder did not edit the probe; all three commits are the verifier
  agent's, which the history shows only by their messages. The code was
  being written while the verifier made its first corrections, and the
  verifier ran against the app as built before any of it. **Result on
  the final build: 92 ok, 0 failing, no page errors.** It runs the real app with a stand-in
  model that makes the tool calls, so it proves the plumbing, not his
  model's judgment.
- *Unit tests*, on a real SQLite database and the real routine service
  with the clock in the test's hands: 43 new tests (the loop,
  access and refusals, the run tap, the row check, the background
  runner). Full suite: 10,158 pass, 18 skipped. Typecheck and build pass.
- *Independent review* by three reviewers who did not see the build
  (correctness, modularity, UI), each finding then challenged by a
  skeptic. Six were confirmed and fixed: a slot that passed while a
  routine was off (or before its time was changed, or before this build)
  was run when it came back; Run Now was counted as an automatic firing;
  a try held back before it could start was reported as out of tries and
  never retried; a routine he marked Asks First ran without asking; the
  steer field vanished from under the keyboard when a run ended; the
  record list flooded a screen reader. The four that are logic have five
  tests, run and seen failing before the fix (no log was kept of that);
  the "before this build" case has no test of its own; the two in the
  Feed have none.
- *The claim check* read this entry against the code and the logs and
  found it overstated in some twenty places and found three gaps in the
  code behind them, since closed: a widget's scheduled refresh did not
  have full access; a helper a run spawns did not inherit it; a skill run
  as a tool still said "rejected by user" with nobody asked. This text
  is the corrected one.
- *The audits.* Keyboard audit: 605 screens, 0 on every count but three
  light-theme contrast findings in Budget and Flashcards, which this
  piece does not touch (below). Touch-drag probe: all ok on its second
  run; the first was cut off when its time ran out (this piece adds no
  drag). Visual probe: nothing rose against its baseline. Neither audit
  opens the Feed tab, the one new surface: a reviewer and the verifier
  drove and looked at it by hand in the hidden app instead.

**Decided, for him to overrule.**

- *Full access is for a routine's turn the loop fires, a scheduled
  widget refresh, and their helpers.* Still on the old rules until
  pieces 4 and 6: the heartbeat (off by default), cron jobs extensions
  schedule, a routine the loop does not hold (one fired by an event, or
  with only command or tool steps), and a tool step inside a routine.
- *What holds above full access:* the hard command blocklist, a tool he
  set to never run, a tool he turned off, and Asks First on a routine.
- *A routine he marked Asks First still asks first.* That is his own
  setting on that routine. The ask is a notification; unanswered, the
  run is not done and the reason says so (unit-tested with no approver;
  not seen in the app).
- *A routine made, turned back on or retimed after today's slot waits for
  its next slot.* Run Now runs it at once.
- *A routine with no check* is recorded as run, shows as "unchecked", and
  is never called met. Only the quote-shaped check exists; a check for
  other outcomes comes with piece 2.
- *Routines are still made and edited where they were* (Agents ›
  Routines). The `expect` field has no control in the editor yet: it is
  set in `.parallx/workflows.json`, with the app closed (the file is
  read at start and rewritten on every routine change). His quote routine
  needs `"expect": {"kind": "canvas.databaseRowAdded", "databaseId":
  "<the Quotes database id>"}` on its agent-turn step to be held to the
  check. The check counts any new row: it does not tell a new quote from
  a repeated one.
- *The Feed is a fifth tab of Agents*, between Now and Routines.

**Reported and left (the skeptic said these do not matter enough to
fix now).**

- The summarising call of a long run carries the run's id, so a summary
  can be recorded as the companion's words, and his steering words can be
  spliced into it.
- Continue In Chat listens to that chat for 30 minutes, so an unrelated
  turn in the same chat in that time is written to the attempt.
- The Record is never trimmed.
- The check seam is a method on a core service, not yet in the extension
  API: an extension cannot register a check until piece 2.
- The keyboard audit does not open the Feed tab; a reviewer drove it by
  hand in the hidden app instead.
- In a narrow Agents panel the Feed's text column is tight, and five tabs
  crowd the strip sooner.
- "Means to" rows show a call's raw arguments.
- A helper's own tool calls are not in the Record (its parent's are).
- The first verifier's earliest draft of the probe had four more checks
  than the one it committed (among them that every wake is in the
  Record). A wake with nothing due writes nothing. Why they were dropped
  is not on record.

**Found on the way, not from this piece.** The keyboard audit's light
theme pass lists Budget's `$0.00` amount at 2.54:1, its Liabilities chip
at 4.50:1 and Flashcards' card id at 4.32:1 (4.5 needed). The diff
touches neither tool; there is no earlier audit log here to say when
they began.

**Only his machine can show.** Whether his own quote job is a routine or
a widget's refresh, and that it now writes; how often his local model
makes the calls the stand-in always makes; a 05:00 slot coming due while
the app is open; the web search step of his routine; Windows.

**Piece 2, built 2026-12-01: the tool registration.** His words: "The
same issue exists with the classification of emails read through budget
extension, there is no transparency, no progress report, no nothing."
And of one index every tool feeds: "so far I like idea #2."

- *One registration.* A tool that is on tells the companion what it
  holds (records), what it expects (things with a time), what happened in
  its work (an event), and a run of its own AI work as it goes: through
  `api.companion` (Flashcards, Budget, Study) or the same service
  directly (Planner, a built-in). Everything it registers is disposed
  with it: turned off, its records and expectations are gone at once,
  with no restart; what it wrote to the Record stays (seen in the app, on
  a tiny extension the probe installs, and for the four tools' records).
  None of the four sends an event yet; only the probe's extension does.
- *The AI and search read every tool's records.* Two read-only tools for
  the model, `companion_search_records` and `companion_expectations`,
  and one Quick Open source. They read whatever is registered at that
  moment; the typed words go to each tool's own search. Seen in the app,
  in chat turns with a stand-in model and in Quick Open: with a tool on
  its records are given; turned off, they no longer are. With every
  optional tool off the two tools answer without error (seen in the app,
  their handlers called directly); the words they say then are
  unit-tested only.
- *What a tool expects.* Given to the model and to the service with its
  state: due once its time has passed, pending before, or what the tool
  itself says. No screen shows them to him yet. The loop does not act on
  them; that is piece 4.
- *The four tools.* Planner: tasks, a link for a task
  (`parallx://planner/task/<id>`), and an open task with a time as
  expected. Flashcards: cards, and the review that is due, counted as
  cards in learning or review whose time has come, leaving out decks
  studied apart (it equals the "Due now" number Flashcards' own chat tool
  gives only when no deck is studied apart). Budget: transactions, each
  recurring bill's next due date. Study: sessions and subjects, and each
  plan's exam date. Seen in the app: a task, a card, a subject and a
  transaction found; the task's, the cards' and the bill's expectation.
  Study's exam date is read in code only: no test and no probe line.
  Whether a task's link opens the task was not seen (only that it has
  one).
- *Budget's reading of emails, live.* A sync is one run in the Record:
  that it began; how many emails were fetched; each new email once the
  model has classified it, with its subject, its sender and what it was
  taken to be; what was recorded from it (a purchase at which merchant
  and how much); and how it ended (counts, or the sync's own error). An
  email already read, or one the model stalled on, has no line. Seen in
  the app with a stand-in Gmail server and a stand-in model, read while
  the model was held on the third of six emails; the Feed showed it
  untouched. The amount was missing from the line in that run (a wrong
  field name, found by the claim check and fixed since; the fix is not
  seen in the app).

**Where it lives.** `src/api/companionApi.ts` (the API),
`src/services/companion/companionTools.ts` (the registry) and
`companionReaders.ts` (the two tools and the Quick Open source);
`src/built-in/planner/plannerCompanion.ts`, `ext/flashcards/companion.js`,
`ext/budget/companion.js`, `ext/study/src/73-companion.js`. The authoring
guide has it as section 4.18. The core names no tool in code or in what
the model reads; three doc comments use a tool's nouns as examples.

**How piece 2 was checked.**

- *The acceptance probe* `tests/probes/companion-tools-acceptance.mjs`
  was written by a verifier from his words while the build was being
  made in a separate worktree, not before it: the build's first commit
  (`c0ae755f5`) is 16 minutes older than the probe's (`816629f90`). A
  skeptic then challenged it and the verifier rewrote eight checks and
  added one (`365f9c0b4`: 85 checks, 73 failing on the app as it was).
  The build was changed three times after the probe existed, to meet it.
  The builder did not edit the probe; that rests on the commit messages,
  every commit having one author. **First run of the build: 84 of 85**
  (the one failure was a wording the probe's word list did not accept;
  the app's wording was changed). **On the final build: 85 ok, 0
  failing.** Piece 1's probe, run after the merge and before the review's
  fixes: 92 ok; it is run again at the end of piece 3.
- *Unit tests:* 15 new in one file (9 on a real SQLite database for the
  Record, 6 on the tools' shaping and search); none for Study.
- *Independent review* (correctness and modularity; no new surface, so no
  UI reviewer), each finding challenged by a skeptic. Three confirmed and
  fixed: a bill's due date was UTC midnight, the day before west of UTC;
  Quick Open saw only each tool's latest records; a Study subject did
  nothing when chosen (this last fix is read in code only).
- *The claim check* of this entry found fifteen statements wrong or
  overstated and two faults in the code, both fixed: Budget's amount was
  never written; Flashcards' and Budget's search wanted the words
  together as typed, so two words apart found nothing.

**Decided in piece 2, for him to overrule.**

- Records are read fresh from the tool each time; nothing is copied into
  the index. So chat finds a tool's records by the words typed (each word
  somewhere in the record), not by meaning. Indexing them for meaning is
  not built.
- A source that does not answer in four seconds is left out of that
  search.
- Budget puts each email's subject line, its sender's address and the
  merchant recorded into the Record. It stays on this machine.
- The two reader tools are always offered to the model, whether or not
  any tool has registered.

**Reported and left from piece 2's review.** A Budget run under way when
Budget is turned off is never closed in the Record. Flashcards' "next
card falls due" counts decks studied apart, its due count does not. The
doc comments of the seam use example nouns that belong to tools (a task,
a card); the code and the model-facing text do not.

**Mock-ups of the companion's surfaces, 2026-12-01 (picked the same
day).** His words: "as you work, I have not seen any mock ups of the
new UI, why is that?" None had been made: the Feed tab was built from
his words with no bar read and no choices drawn, which is not the order
for a surface. Drawn since, in the app's look, with what is built as
option A: https://claude.ai/artifact/3Nv4pKfCgTabRD7wYZLkVj

| Choice | Options | Claude's pick | His pick |
|---|---|---|---|
| 1. How a run reads in the Feed | A a line for every step (built) · B one card per run, steps in plain words · C a conversation | 1B | 1B |
| 2. Where he speaks to a run and takes one back | A at the foot of the Feed (built) · B on the run's card | 2B | 2B |
| 3. Where the companion lives | A a fifth tab of Agents (built) · B one Companion page in place of Now and Feed · C a live line in the status bar, as well | 3B | B and C together |
| 4. How it speaks first (piece 4) | A a card in Companion · B a notice over his work · C on Home | 4C | 4A |
| 5. Where he sees what is expected | A Coming Up on the Companion page · B on Home only · C nowhere (built) | 5A | 5A |
| 6. Where he sees what it has learned (piece 5) | A a Learned page · B notes in the Feed | 6A | 6A |

The options rest on the six papers read on 2026-11-30, on measurements
of the built Feed (13 rows for one run; each call shown twice) and on
judgment. No product's page and no interface guideline was read: this
environment cannot open them. Until he picks, pieces 3 to 5 build what is
behind the screen and keep what they show to the Feed as built.

**His picks (2026-12-01):** "I like your picks, but for 4 I want 4A and
for 3, I want a combination of B and C." So: a run is one card with its
steps in plain words (1B); he speaks to a run and takes it back on its
card (2B); the companion has one Companion page in place of Now and Feed,
and a live line in the status bar as well (3B with 3C); it speaks first
through a card in Companion, not on Home (4A); what is expected shows as
Coming Up on the Companion page (5A); what it has learned has a Learned
page (6A). The Feed tab was option A of 1, 2 and 3: piece 4 replaced it
with the Companion page drawn in 1B, 2B, 3B with 3C, 4A and 5A.

**Piece 3, built 2026-12-01: Undo.** What changed for him: what a
background run changed can be taken back, one call or the whole run, from
the run's card.

- *Seen in the real app (probe `companion-undo-acceptance.mjs`, 79
  checks, a stand-in model):* rows in the workspace database, a tool's own
  database (Budget's), pages, and files written or deleted are put back;
  a thing he changed since is named by its own title or path and nothing
  is touched unless he says Undo Anyway, which then leaves that whole call
  alone; a routine's run taken back is void for its period, stays
  enabled, and is not run again, also after a restart; a shell command is
  not offered.
- *Unit-tested only:* a row a call replaced is restored, not deleted; a
  change kept by a tool that is off now is said and stays listed; a change
  older than 30 days says so; a call's changes are noted from when it is
  allowed, not while it waits for his approval.
- *Found by the probe on the real build, not by my tests:* the app's
  SQLite refused two things the tests' SQLite allowed, so nothing was
  captured at first; the editor saves a page a moment after it is written,
  which read as "changed since" (the canvas now finishes that save before
  a call's changes are counted; `api.companion.registerSettle` gives any
  tool the same).
- *Reported and left:* web and MCP calls and shell commands cannot be
  taken back; the Record is never trimmed.

**Piece 4, built 2026-12-01: Noticing, and the Companion page.** What
changed for him: the Agents view opens on Companion (Noticed, Now, Coming
up, Earlier); something past due is looked at once and he is told only if
the model judges it worth it; he answers with Do It, Not Now or Stop
Telling Me This; scheduled dashboard refreshes run when the app opens if
their time passed while it was closed.

- *Seen in the real app (probe `companion-noticing-acceptance.mjs`, 94
  checks, a stand-in model; passed on the final build with the review's
  fixes in):* one noticing turn for a late thing a tool
  holds, briefed with it, what tools reported since, and his watch list
  (the bullets under Watch in `.parallx/HEARTBEAT.md`); what it tells him
  is a card with a count on the icon and "1 to read" in the status bar,
  no toast; Do It runs the offer and can be taken back; Stop holds after a
  restart; a question does not stop the run and his answer is in the next
  try's brief; a scheduled widget and a scheduled page are refreshed once
  at open; run cards, Every Step, speaking to a run and Undo on its card,
  by keyboard too.
- *Unit-tested only:* the nine things the review found (jobs that come
  round more often than hourly are written down only when they fail; a
  failed look is tried again; two presses act once; and the rest in the
  commit `0ae4dc0a7`).
- *Read in code only:* the status line for a tool's own run; pausing the
  agents leaving plain refreshes running.
- *Not provable here:* whether his model judges well what is worth
  saying. The stand-in proves the plumbing. Its prompt says "most of the
  time, nothing is the right answer".
- *Checks changed, by the verifier who owns them:* the three older
  probes' screen checks now drive the Companion page (his picks replaced
  the Feed tab); tools check 4 now expects one noticing turn for a late
  tool-held thing and still proves the loop does none of the tool's work.
- *Reported and left:* jobs and routines share one queue, so a long AI
  refresh makes the others wait; the heartbeat's own timer and its
  deterministic watchers are untouched until piece 6; no product's page
  was read for the look (this environment cannot open them).

**Piece 5, built 2026-12-01: Learning (the part that watches).** What
changed for him: Agents has a Learned tab. The companion watches when he
clears something a tool holds as due, learns his usual time for it from
repeated days, and does not speak about it until he is past that time;
"not now" three times running and it leaves that thing alone for a week.

- *Seen in the real app (probe `companion-learning-acceptance.mjs`, 36
  checks):* a thing cleared is one observation for the day, a tool turned
  off is not; habits with the median time and the weight n / (n + 4),
  used from four days seen; a due thing with a habit is not looked at
  before his usual time and the brief says "He usually does this by…";
  three "not now" leaves it alone; Forget, also after a restart; the
  Learned page, its rows and Forget by keyboard; the chat tool
  `companion_learned`; Agents off leaves the service working.
- *How it was proved, and its limit:* a clock cannot be moved, so earlier
  days were put in by SQL and only today's observation was real. Whether
  a real fortnight of his days teaches it well is for his machine to show.
- *Not reviewed:* no reviewer has read piece 5's code. Piece 4's reviewer
  found nine defects, so this one should be read before it is trusted.
- *Not built of the design's piece 5:* a learned habit becoming a
  procedure it offers to take over (watched, offered, done with review,
  done quietly); thinking while the card is idle; learning from work that
  no tool holds as due.

**Stopped here on 2026-12-01, at his word** ("I have other pressing
work"). Five of six pieces are on `dev`. All five probes passed on the
build: core 92, tools 85, undo 79, noticing 94, learning 36. The unit
suite passes (782 files). The keyboard audit of the Agents screens
reports zero, on screens with nothing in them.

**Piece 6, Removal: not started. What the map found (2026-12-01):**

| Old part | Can it go? |
|---|---|
| Heartbeat runner, executor, watchers, its settings rows and its card in Routines | Yes, but it sits in one 620-line block of `src/built-in/chat/main.ts` (from "3c. Heartbeat runner") together with the mind, the `workflow_suggest` tool and the `parallx.autonomy.signal` command, which stay. Its rule-based watchers (stalled plan, review queue, sync failure, morning digest) have no replacement yet |
| `heartbeatPurpose.ts` and `.parallx/HEARTBEAT.md` | Keep: the companion reads his watch list from it |
| The mind (`src/openclaw/mind`) and the Mind tab | With the heartbeat, not before: the heartbeat feeds it. Live users to move or drop first: chat's continuity text, the `mind_remember` tool, `habitKey` in routine suggestions. The Lessons list in the Mind tab is live (memory and skills) and belongs on Learned |
| History tab and the task rail | Yes: Companion's Earlier replaces them. The autonomy log itself stays (routine runs, queued approvals, the `autonomy_log` tool write and read it) |
| Cron service and the `cron_*` tools | Not yet: Flashcards' daily reminder and the extensions' `parallx.cron` API use it. Move those onto the loop's duties first |
| The autonomy level and its dial | Not yet: chat's helpers (subagents) are still governed by it. Companion runs already ignore it |
| The activity journal | Keep: live across the app |

Order for whoever picks it up: History tab and rail; then heartbeat and
mind together, Lessons moved to Learned; then cron after Flashcards is on
duties. Each as its own commit, so one can be taken back alone.

**Also open:** the Companion page's look was built from the drawings with
no product's page read; `expect` on a routine still has no control in the
editor; nothing here has run on his model except what he reported on
2026-12-01 (a routine and a widget refresh ran cleanly).

**Chat reads what the background did (2026-12-01).** His report: a
routine and a widget refresh ran cleanly, then chat, asked about an
article in the news brief, could not find the brief and searched the web.
Chat had no tool to read a widget (only to write one) and none to read
the Record. Added `dashboard_read_widgets` and `companion_runs`.
Unit-tested; not tried on his model.

## The heartbeat asked again (2026-12-30)

His words: "In heartbeat or routines, the AI has 100% autonomy, no need for my approval. ... we fixed this before".

- Why it came back: the 2026-11-30 fix gave full access to runs of the companion's loop (routines, refreshes). The heartbeat's own turn went through another path that still read "What It May Do Alone", whose default was to hold a write back. Scheduled jobs were never marked at all and were taken for a chat. Tests held the old rule for both, so nothing said it was wrong.
- Now: one rule, `PermissionService.hasFullAccess`. The heartbeat, routines, workflow steps, scheduled jobs, refreshes and every helper of one run every tool, the shell and deletes included (a delete still goes to the trash), on Ask, Auto and Careful. A hidden session that nobody marked counts as a background run, so a new path cannot be forgotten. A tool he set to never run and the blocked commands still hold.
- The setting "What It May Do Alone" is gone. Cards held back from before no longer show, and a job the heartbeat finished is a report in History, not something under Needs you.
- Staying: a routine he marks Asks First asks; his own chat on Ask still asks before the shell and deletes.
- Checked: `backgroundRunsNeverAsk.test` (seven kinds of run, three modes, every tool that asks in a chat); `heartbeat-never-asks-probe` in the real app, seen failing on the build before with his two cards.

