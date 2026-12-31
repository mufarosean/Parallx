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

**His word on the first drawing (2026-12-31, spelling corrected):** "I did
not like your extension build. Looks stale. I go off my gut feeling. I did
not feel excited to use it when I saw it, that usually tells me that I will
not use it. The pictures idea is stupid. I like the idea of XP. Something
that has real value like we did for study campaigns." "Some of these habits
can tie to other extensions. For example, if I added a habit to journal, we
could literally have a link that a user can click and it opens the
journaling template for that day (in Notion I built templates for each day
of the week, the only difference between each day is the image, it has the
day of the week as the image). It adds it as an entry in a Daily Journals
database. This is just one example of the connectivity. I would not however
overcomplicate it. There is no need for Flashcards to be connected to it. Or
Study."

What follows from it:

- XP pays money, as Worksheets' Cash Out does: XP a habit (his to set),
  dollars per 100 XP, Cash Out records what he paid himself. Drawn at 10 or
  20 a habit and 50 for a full day.
- A habit may open one thing: a page, a database, a web address. For a
  database, today's entry is opened, or added from the weekday's template
  first. Journal ticks itself once something is written.
- The weekday covers are his own images, sent 2026-12-31 ("my minimal days of
  the week images"): black spaced capitals on white, 1920 x 1080, kept in
  `docs/mockups/habits/days/`. The seven journal templates use them.
- No ticking from Flashcards, Worksheets or Study. No pictures to uncover.
- Three looks drawn, live: 1A Sunrise (Claude's pick; rings, and a sky that
  brightens with each habit), 1B the wall (a color a habit, six months of
  squares), 1C the button (one habit at a time, one button to hold). Drawn
  after looking at the App Store screenshots of Streaks, HabitKit, Not Boring
  Habits, Finch, Habitica and Duolingo: all use bold color, big icons and one
  large thing to press, which the first drawing had not. The sunrise is
  Claude's idea.
- Missing in the app for the journal: `api.canvas.databases` cannot list a
  database's templates or add a row from one (`createRowFromTemplate` is
  inside the canvas). A small, general addition to that door.

**His word on the three looks (2026-12-31, spelling corrected):** "1A and 1B
just seem like two different views. Why do we have to pick one over the
other. Second, it looks minimal yes, but I am not seeing any way to see week
view vs month, vs year. Your mock-ups do not show any of the settings. Or how
someone would change the icons or add new habits."

So it is one tool, drawn whole and working (`docs/mockups/habits/index.html`):

- Four views on one switch, with earlier, later and Today. Day: the rings and
  the sunrise. Week: a row a habit, a square a day, past days can be ticked.
  Month: a calendar with the colors done each day; a click opens the day.
  Year: the wall, a card a habit with its count of days.
- Add Habit and Edit Habit are one form: name, icon (the app's set, with
  search), color, how often (once to seven times a week), XP, what it opens.
  Edit and Delete are on a right-click in any view; a name in Week, Year or
  Settings opens the form.
- Settings: the habits and their order, dollars per 100 XP, XP for a full
  day, the first day of the week.
- A full day: every habit still needed that day is done; one that has met its
  week does not count against it.
- The button (1C) is left out: he named only 1A and 1B.

The sections below are the first round, kept as the record; its choices 1C
and 2A to 2C are superseded by the above.

**His go (2026-12-31):** "Build it as drawn".

**Built (2026-12-31)** in `ext/habits/`, off until he turns it on in Tools and
Extensions. What each file holds is at the head of `main.js`.

- As drawn: the four views, the form, the right-click menu, Settings, Cash
  Out, the sunrise, the full day. The habits are kept in the tool's own
  database, one a workspace, as Budget's and Flashcards' are.
- Different from the drawing, to use the app's own parts: habits are put in
  order by a grip, Alt+Up and Alt+Down, or the menu, not by two arrow buttons;
  the form's fields and the dialogs are the app's; the tool's column lists the
  habits.
- The journal: choosing Daily Journals (new) under Opens makes the database
  with seven weekday templates, his covers on them. A press opens the day's
  entry, or adds it from the template named for the weekday. Two headings
  stand in each template (What happened today?, One thing to carry into
  tomorrow) until he gives his own.
- For any tool: `api.canvas.databases` gained `listTemplates`, `addTemplate`
  and `addRow` with `templateId`. `gateCompliance.test.ts` lists the four more
  files the door reads for it.
- Checked: `habitsStore.test.ts`, two more in `canvasDatabaseDoor.test.ts`,
  `habits-probe.mjs` (the real app, hidden, start to end), the keyboard audit
  over its six screens in both modes, one correctness review. The review
  found eight bugs, all fixed with tests: a paid full day could be taken back
  by a later tick, or paid for days before the habits began; a ring kept the
  habit as it was before an edit; a journal could tick a habit that no longer
  opened it, or only one of two that share it; and four smaller ones.
- Fixed for every tool: an open dropdown list made by the kit's select had no
  name for a screen reader.
- How a full day is judged: a paid one is taken back only by a tick taken
  back. Days before a habit was added pay its ticks and no full day.
- Not built, not asked: a dashboard widget and a page block for Today.

**His word on Day (2026-12-31, spelling corrected):** "I am thinking that we
added too much color. The backgrounds should be plain, on Day view." The sky,
the sun and the hills are gone: Day has the app's own background, a ring is
quiet until its habit is done, and then filled with the habit's color.

**His word on the plain Day (2026-12-31, spelling corrected):** "Not sure I
like the Day view. The rings just aren't doing it for me. We should do a
little more." Three Day views are drawn, live, on the plain background
(`docs/mockups/habits/index.html`): 1A tiles that flood with the habit's color
and show its week (Claude's pick), 1B the habits in big words, 1C one dial for
the day. His pick is asked on the work board (`habits-day`); the rings stay
until then.

**Where it stood before.** Researched and drawn twice. Page of
choices: https://claude.ai/artifact/KoX2R8caQH6aBytgyMju7X (artifact
`98433666-95d2-4a55-b1f6-cb721541cada`, kept in `docs/mockups/habits/`;
`seed.mjs` there makes 1A and 1B in the real app). 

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

## A bug found on the way (fixed 2026-12-31, on his word)

Two databases shown on one canvas page: the second stays blank under its
header. The embedded header's button (`database.openFromEmbed`,
`databaseHeader.ts`) is declared twice under one surface, and `scene.ts`
throws on that in dev mode, which is every build unless NODE_ENV says
production. Each database block
is now a surface of its own (`linkedDatabaseNode.ts`);
`canvas-two-databases-probe.mjs` holds it.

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
