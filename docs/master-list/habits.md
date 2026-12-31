# Habits: a tracker on canvas databases, or its own extension

**His words (2026-12-31, spelling corrected):** "I want to build an
extension for habit tracking in Parallx. One option is to build it as an
extension, the other is to create a canvas database. The canvas database
would be simple and requires no new code, but the UI is limited to canvas
database only. Research Notion habit trackers, like really good ones, mock
up one that is based on canvas. If that winds up not being interesting, we
may just wind up having to make it a dedicated extension. We need a research
phase focused on features, minimalistic UI, but with useful insights and
gamification to make it fun to complete items. It needs to be modular,
flexible."

**His word on choice 1 (2026-12-31, spelling corrected):** "I do not think
we should go with the canvas option, primarily because of the limited UI
control. If we wanted we could connect the ideas. Still have the dashboard,
but have the visualization be done by another extension. That may be
overcomplicating matters." So 1A and 1B are out, and Habits is its own
extension.

**Claude's correction to 1C the same day:** the habits are kept in the
extension's own store (`api.database`, as Flashcards and Budget do), not in
canvas databases. Every canvas database row is also a page
(`DatabaseDataService.addRow` makes one), so a log would add a page a tick
to search and the index, and a renamed or deleted column could break the
screen. One extension draws and stores; pages and dashboards show it through
its own block and widget, and no second extension is needed. Proposed, not
yet confirmed by him.

**Where it stands.** Researched and drawn; nothing is built. Page of
choices: https://claude.ai/artifact/KoX2R8caQH6aBytgyMju7X (artifact
`98433666-95d2-4a55-b1f6-cb721541cada`, kept in `docs/mockups/habits/`;
`seed.mjs` there makes 1A and 1B in the real app). The reward is his to
pick on the work board (`habits-reward`).

## The choices

1. Where habits live. 1A: canvas, a row a day, a checkbox a habit. 1B:
   canvas, a card a habit, each day linking the habits done. 1C (Claude's
   pick): a small extension whose habits and history are canvas databases,
   with its own Today screen and a page per habit.
2. The reward. 2A (Claude's pick): a picture he chooses under 60 tiles, one
   lifted a tick, finished ones kept on a shelf. 2B: XP and levels on Study's
   scale. 2C: weeks that met their target, with two spare days.

## What the app has today (checked in the code)

- `api.canvas.databases` lets an extension keep its data in canvas
  databases; `registerDatabaseView`, `registerBlock` and
  `registerWidgetType` give it a view, a page block and a dashboard widget.
- `api.work.providers()` gives each day's work from Flashcards
  (`flashcards.cards`) and Worksheets (`worksheets.problems`) without naming
  either, so a habit can tick itself from real work.
- Canvas limits met: gallery cards show a checkbox but do not toggle it; a
  button's Add Row sets a title only, so a day's date is typed or set by a
  routine; formulas cannot walk a list, so 1B spells out its 28 days; a
  rollup does not see the other database's formulas.

## A bug found on the way (not fixed)

Two databases shown on one canvas page: the second stays blank under its
header. The embedded header's button (`database.openFromEmbed`,
`databaseHeader.ts`) is declared twice under one surface, and `scene.ts`
throws on that in dev mode, which is every build unless NODE_ENV says
production. The panes need a surface of their own each. 1A and 1B need this
first; for their pictures the check was switched off in the built file only.

## Read (2026-12-31)

- Thomas Frank, "5 Ways to Build a Habit Tracker in Notion": five levels;
  the "true" structure is Habits plus a Habit Log; Notion lacks the final
  pieces to make it work really well.
- NotionSolutions, "Notion Habit Tracker": 16 rated templates; day rows are
  one tap a habit, a log suits changing habits and weekly targets; a new
  checkbox changes old scores.
- Also Matthias Frank (weekly targets by rollup), The Sweet Setup (four
  views, progress ring), Notion Habit Heroes (14 templates compared),
  super.so (gamified templates: XP, levels, coins).
- App Store pages of Streaks (completes habits from Apple Health), (Not
  Boring) Habits ("No streaks. No guilt.", 60 repetitions) and Finch (a pet
  that grows). Loop Habit Tracker's README and FAQ (strength score, skips).
- Through search summaries only: HabitKit (tile grids); Silverman and
  Barasch 2023 (broken streaks); Sharif and Shu on emergency reserves.

**Not read:** Habitica and Everyday (their pages came back empty or
refused), habitkit.app, Atoms, and the papers themselves (Lally 2010,
Harkin 2016, Milkman 2021, Singh 2024, the gamification studies). No trial
of a gamified habit app stands behind the picks. 2A is Claude's idea: seen
in nothing that was read, and without evidence that it beats levels.

**Set aside:** a pet, losing points for a miss, leaderboards, an AI coach
commenting on the week (his rule: no analysis on the page).
