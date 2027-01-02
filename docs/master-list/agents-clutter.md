# Agents, view by view (asked 2027-01-02)

His words: "this new session will be dedicated to a UI cleanup, for Companion
AI. Or what is labeled as Agents in the app." By the rules of
[Atelier, page by page](atelier-page-by-page.md): drawn first, built when he
says so.

Looked at in the real app, hidden, with sample data and empty, wide and narrow.
Not seen: the page of a full run, the dashboard part, light as it is today.

- **Companion:** six sections, two that mean running and two that mean waiting
  on him; a failure said up to four times; every step of every run open.
- **Routines:** a box a routine, each with Run Now and ⋯; New Routine twice; four
  templates always there; some schedules as code ("Cron 45 7 * * 1-5").
- **Learned:** Forget on every row; his answers as counts ("Do it 0, Not now 3").
- **History:** repeats Companion's Earlier; its results are lost at a restart
  (`AutonomyLogService` keeps them in memory), the Record's are not.
- **Mind:** four lists, the same buttons on every row; habits are in Learned.
- **New Routine, a task's page, the step editor, Settings:** the next three runs
  say the days again; the current step twice; a top bar on two lines; times in
  milliseconds.
- **All:** five tab names are cut in a narrow panel; "5:00 AM" in one tab, "05:00"
  in another.

## Companion (drawn and built 2027-01-02: "Build 1A and 2A")

- **Built as drawn**, in `agentsCompanion.ts` (the page), `agentsRunLine.ts` (a run's
  line and its steps) and `companionSteps.ts` (an entry of the Record read as a step).
- **A tool says what its call did** (`describeCall` on a chat tool, `toolCallWords.ts`;
  extensions have it too): what, where, why it failed, what it made and how to open it.
  Kept with the call. Given by the web, pages, databases, files, the dashboard and the
  companion's own tools. For others, and for runs kept before, the words are made from
  what the call was asked; an error's code is left off.
- **More is in the Record**, so nothing went with History: helpers, scheduled jobs of
  extensions, a run whose model did not answer, a routine with no turn for the model,
  one that failed before or after its turn, one held back for approval.
- **Not as drawn:** the line under a run that needs him says why ("No row was added to
  Quotes"); every line keeps room for its ⋯, so the times stand on one edge and nothing
  moves when it is pointed at; What It Was Told is a line of the first step (it was in
  Every Step); Transcript is in a run's ⋯ (it was View Full Run in History); Show More
  at the end of the days.
- **Learned** is the old Learned with Mind under it, neither redrawn yet.
- **Clear…** takes runs off the page; the Record keeps them, so Undo and chat still
  know them.
- **Review** (one, of the whole change): seven defects, all mended: a routine that
  failed outside its turn was told nowhere; Clear hid a run still going; the steps were
  drawn anew with each word, losing scroll and focus; a filter hid what was further
  back; the keys were lost on opening the heartbeat's day; Open went to the first
  dashboard whichever held the widget; a routine out of tries left Needs you once 3,000
  entries followed it. Its test found an eighth: a step he was reading shut when the
  run went on.
- **Checks:** `companion-runs-probe` (new, 20), `companionSteps.test.ts` and
  `companionPage.test.ts` (new). In the
  real app, hidden: that probe; the companion's own (core 92, noticing 94, undo 79,
  learning 36, the bell 24); the keyboard audit on Agents, by keys, touch and in light
  (all 0). Nothing here is dragged, so the touch-drag probe was not run.
- **Checks changed with the page** (none removed to pass): the five companion probes read
  the new page: a run is opened before it is read, Undo and Continue in Chat are in its
  ⋯, three tabs, Needs you for Noticed. Coming Up's check now holds that it is not on
  the page. Two held what ended on 9 December, when notices moved to the bell ("1 to
  read" in the status bar; a routine out of tries read again by the model) and hold the
  bell now. Pressing Enter on the running entry in the status bar had gone with them and
  was put back. Two lists of which file may use which got the two new word files. The
  undo probe's page edit says what it removes, as the tool has asked since
  29 December.
- **Not from this, and left:** `companion-tools-acceptance` fails 13 checks on Budget's
  reading of its sample emails (0 of 6 recorded), the same on the version before.
- **Only his computer can show:** how his own model's runs read, and how often it says
  a sentence before it acts (a step without one is named by what it did).

The drawing:

Mock-up: https://claude.ai/artifact/LCQUSfKjUBmYrNAe18stS1

His words: "Yes, Draw companion, somehting to pay attention to that isnt
necessarily cleanup, but an improvement is the output of eahc agent run. Currently
its ius just text and it shows red when soemthign did nto go well. it is so hard
to read to figure out what teh AI had issues wiht." With it a picture of his News
Brief run: the raw first line of what each tool sent back.

- **A run** is one line; a second only when something went wrong. Opened: what it
  made, with Open, then its steps.
- **1A (pick):** the steps are the AI's own sentences; what it searched and read is
  under each, by name and site; the one with trouble is already open and says why in
  plain words. **1B:** by kind: Could not, Searched, Read, Said.
- Red only when the job was not done; one bad page in a finished run is yellow.
- A step opens to what was asked for and what came back, raw. Thinking is there too.
- **2A (pick):** three tabs, Companion, Routines, Learned: History is the days on
  Companion, its filter and Clear… in the page's ⋯; Mind joins Learned. **2B:** five.
- **Goes:** Coming up (with the list of what other tools have due), Every Step, the
  Done pills, how long a run took. The heartbeat's looks are one line a day.
- **Into a ⋯:** Undo, Continue in Chat, Stop Telling Me This, Allow This Task, Pause,
  Settings.
- **To build it:** a tool says for itself what a call did and why it failed (a
  generic part of registering a tool, so the core names none); the Record already
  keeps each call's arguments (`companionRunTap.ts`). Before History goes: runs of
  helpers started from a chat must be in the Record.
- **Rests on** search extracts of GitHub's run logs (failed steps open by
  themselves), Zapier's run history (plain words, then the log) and Vercel's AI
  components (steps that fold). None of the pages could be opened from the cloud.
  The AI's sentences as the steps, and one heartbeat line a day, are judgment.

## Routines (built 2027-01-02: "yes" to 1A in columns)

Mock-up: https://claude.ai/artifact/1HmaSCRafEhasNhQbGGrVC

- **Drawn again the same day,** his words: "almost, I think the alignment needs to be
  fixed, the name, cadence, each should seem almost like columns instead of ending at
  different lengths."
- **A routine is one line in columns:** name, days, time, switch, each on its own edge
  (in a narrow panel the days and time stand under the name, aligned too); the heartbeat
  is one of them. That it asks first, or which tool made it, is the line's tooltip. Run and ⋯ show on the line in use; a right-click opens the same menu (Edit…,
  Steps…, Tell Me, Last Run, Delete…).
- **New** is a menu: Blank Routine…, Blank Steps…, Morning Report, Weekly Review Nudge,
  Tidy Memory. Scheduled Agent Task goes: it is a blank routine.
- **1A (pick):** a click opens the short form, filled in; a routine the form cannot hold
  opens in the step editor. Today a routine is changed only there. **1B:** a click opens
  the step editor.
- **Goes:** how the last run went (Companion says it; Last Run goes there), the next run,
  the next three in the form, the boxes, dots and sentences, the second New Routine.
- **Schedules in words** on Companion's clock: "Weekdays, 7:45 AM", never a cron line.
- **Not there today:** Resume on the line that says all is paused (it opens Settings now).
- **Built as drawn.** `agentsSchedule.ts` says when a routine runs in words; `formOf` and
  `withForm` (`agentsRoutine.ts`) open one in the form and change only what he changed. A
  ready-made one the form holds (Tidy Memory) is added by Save, and is on; the other two
  are added, off, and open in the step editor. A time changed moves the next run with it
  (it used to keep the old one once). `companion-routines-probe` holds the page.
- **Rests on** search extracts of Apple's alarms (one picked opens the fields that made
  it) and ChatGPT's scheduled tasks (open one to edit, pause or delete); the pages were
  not opened. The rest is his rules and Companion as he approved it.

## Learned (built 2027-01-02: "Build Learned")

Mock-up: https://claude.ai/artifact/9mDpPhiU6sAC7jii3tUekn

- **First drawing set aside,** his words: "does dot feel clean, neither feels clean". It
  had five sections, with values and buttons ending in different places.
- **The day each was learned,** his words: "i am confussed we should add when the
  leanrings were added." A column of days on the left, the newest on top: a belief's and
  a lesson's first day, the day a usual time was first used, the day of his Stop or Not
  Now, the day a helper was allowed.
- **Only ⋯ on the line in use,** his words: "we should not have the formget button on
  hover, it hsow show as part fo three dot menu. This makes for cleaner UI." Forget is
  in the menu; on a written one, Open File and Archive are above it.
- **One list, no headings:** everything is one sentence it knows, one line each: what it believes, what it wrote down, usual
  times, what it stays quiet about (Forget: it speaks up again, a Stop too, which nothing
  takes back today), helpers that start without asking (Forget: it asks again).
- **Goes:** every count, bar and label (the tooltip has how sure and from where);
  Habits It Has Noticed; how good its guesses were and who did the work. A drafted skill
  moves to Routines, under Suggested. Forget All holds Revoke All, in the page's ⋯. Open
  File and Archive are in a written line's ⋯. The line that its records are damaged stays.
- **Built as drawn.** `agentsLearned.ts` is the page; `agentsMind.ts` and
  `agentsLessons.ts` are gone; a drafted skill is in `agentsSkillDrafts.ts`, on Routines.
  The day a usual time was first used is kept the first time it is (`usedSince`), and
  `listQuiet` and `speakAgain` read and take back what he told it not to mention.
  `companion-learned-probe` holds the page.
- **Rests on** his words and search extracts of ChatGPT's and Claude's memory pages (a
  list of single items); the pages were not opened.

## Code nothing uses (removed 2027-01-02)

His words: "yes remove. Are tehre other pieces of code like this that ar enot being used
that need to be removed. We should not clog the app up with trash code that is never
going to be used."

- **The old delegated tasks**, whole: the page, the lines and questions on Companion, the
  cards in chat, seven services, the test driver. Nothing had made one since 2026-03-27.
  The plan the AI writes for itself in chat (`plan_update`) is another thing, and stays.
- **Remember Approvals**: a setting, a service and the helper lines on Learned. Nothing
  ever recorded an approval, so it did nothing.
- **Small things**: the methods and functions nothing calls, a service, four commands,
  and some 140 styles no code names.
- **`npm run sweep`** lists such code in ten seconds (it took minutes, and could not see a
  service or a command nobody asks for). Left on its list: five names in Atelier, its own
  session's; and functions only tests use.

## A routine, rebuilt (built 2027-01-02: "Build it")

His words, of the step editor: "oh yeah this eeds a full revamp honestly. how do we make
it more useful, robust?"

Mock-up: https://claude.ai/artifact/JjR1nTS3UWcUS8Xmjfgvch

- **Found in the code:** a step's result is only a line in the trace; no later step can
  read it (`workflowRunner.ts`). `expect`, the check that a run did its job, is read by
  the companion and set by no screen. The palette lacks the command and tool steps the
  engine has. An event is three typed words. The boxes already run one after another.
- **One page in place of the step editor and the short form:** When, Do, Done when, in the
  columns of Routines; a line opens in place. A simple routine is the same page with one
  step.
- **Useful:** each step gets what the ones before it found; Try shows what came out under
  each step, and Undo takes back what it did; New in words (his model writes the steps, he
  checks them); Only If; a tool step with no AI.
- **Robust:** Done When, looked up by the app and tried again when it is not so (a new row
  is there today, a written page is to build); a failed step says why on its line; an
  event is picked from a list.
- **Goes:** the diagram and its panels, Class (Ask First stays), Priority, Group, Context
  Window, Context Messages, Ledger Key; Cooldown becomes an Only If. Two starts that lead
  to different steps become two routines.
- **Built as drawn.** `agentsRecipe.ts` is the page, `workflowRecipe.ts` reads a saved
  routine as a list, `routineWriter.ts` writes one from words. Steps that have nothing to
  do with each other were one diagram and are routines of their own now, split when the
  workspace opens. `companion-recipe-probe` holds the page.
- **Found on the way and fixed:** a routine with two times ran at the first only; one set
  to run once was never run by the loop. What a step gives is handed on as data, never as
  instructions.
- **Not built:** nothing is checked against his own model yet; the writer and the
  conditions were seen with a made-up one.
- **Rests on** search extracts of Zapier (describe it, test each step, what went in and out
  of each), n8n (a step's output beside it), Apple Shortcuts (a start, then a list) and
  Notion's agents (made from a description); the pages were not opened.
