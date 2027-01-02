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

## Companion (drawn 2027-01-02, his word owed)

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
