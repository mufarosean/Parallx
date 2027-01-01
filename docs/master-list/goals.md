# Goals: a year's goals, inside Habits

**His words (2027-01-01, spelling corrected):** "We should think about goals.
Like a user should be able to set like 2027 goals and track them. This is
something I used to do in Notion. For example, if the goal is to lose 50
pounds, how do we show it, and progress, keep it updated?"

**Where it stands.** Thought through and drawn, working:
`docs/mockups/habits/goals.html`. Nothing is built; his go is asked on the
work board (`goals-build`).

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
- Not yet tried: what his model answers. That is the first thing to test when
  this is built, before the page around it.

**Unknown:** whether his own goals all fit the three kinds (asked).
