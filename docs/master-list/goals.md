# Goals: a year's goals, inside Habits

**His words (2027-01-01, spelling corrected):** "We should think about goals.
Like a user should be able to set like 2027 goals and track them. This is
something I used to do in Notion. For example, if the goal is to lose 50
pounds, how do we show it, and progress, keep it updated?"

**Where it stands.** Built (2027-01-02, his word: "Build Goals this way"), in
Habits (`ext/habits/`: `goals.js`, `goals-page.js`, `goal-new.js`,
`goal-form.js`, `goal-reader.js`). Drawn first: `docs/mockups/habits/goals.html`
and `goal-demo.html`.

**Owed:** the reading has not been tried on his own model, which runs on his
computer: `node tests/probes/goal-reader-model-eval.mjs` there, with his OK.
Here it was tried on Gemma 4 E4B, a small one of the same family: 14 sentences,
all read as the right kind, with the right numbers and the one question that
was missing. Found and put right from that run: a habit he has was offered
where it did nothing for the goal; Run added one in place of asking for miles;
a season was taken as the year's end (the words were changed, not run again);
Journal was made to count dollars saved.

**How it was checked:** `tests/unit/habitsGoals.test.ts`,
`tests/probes/habits-goals-probe.mjs` (the whole way through in the real app,
hidden), one review of the change: six defects, all put right.

## The idea

A goal is where he wants to be; a habit is how he gets there. So goals live in
Habits, on a switch beside them, and a habit keeps its goal up to date.

- Shown: a tile a goal, filled with its color as far as it is, with one big
  number ("18.4 of 50 pounds"). Opened: the number, ten milestones, a chart of
  the year, every entry.
- Three kinds. Reach a number (the latest entry counts, both ways). Add up to
  a number (every entry counts; a habit adds one a tick). Finish steps.
- Kept up to date by a habit, or entered by hand. A habit tied to a number
  (Weigh In, once a week) asks for it when it is pressed.
- XP for the whole goal, his to set, paid a tenth at each tenth of the way.
  Paid once: a number that goes back takes the tile back, never the XP.
- By year, with earlier and later years.

## What the app has today

Habits (ticks, XP, Cash Out, the form, the tiles). Budget keeps money goals of
its own (Net Worth and Goals): those stay there.

## Read (2027-01-01)

App Store pages and screenshots of Strides (goals and habits in one list; a
target with a date) and Happy Scale (a weight goal in small milestones, a log
of weigh-ins, the trend smoothed). Notion's "The only Notion setup you need
for keeping New Year's resolutions" (goals beside the daily work). Through a
search summary only: Harkin 2016, 138 experiments, keeping track of progress
helps reach goals, more so when it is written down.

**Set aside:** predictions of the day he will get there, pace and "behind"
warnings, BMI (his rule: a page shows, it does not analyse); a smoothed trend
for weight, which hides the number on the scale; quarters; goals tied to
Worksheets, Study or Budget.

**His word on the drawing (2027-01-01, spelling corrected):** "We should be
smart about it. I need you to demo the process we would take." A walkthrough
is drawn, `docs/mockups/habits/goal-demo.html`, three goals through six steps:
he says it in a sentence; it asks only what it cannot know (today's weight),
or drafts the steps; it suggests habits that get there, one of which carries
the goal; they sit in Day; the goal moves; the year.

- The smart part is his local model over `api.lm`, one call with a set answer
  form: the kind, the numbers, the date, two or three habits. He confirms or
  changes them. With no model running, the form is the way in.

**Unknown:** whether his own goals all fit the three kinds (asked).
