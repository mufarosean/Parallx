# Autopilot: Parallx runs itself by point and click

**Status (2026-12-26):** his idea, tested the same day, not yet agreed to
build. Nothing is in the app.

**His words:** "can we enable parallx to run itself? ... what if I wanted
it to run my app for me. An autopilot mode. This helps us move away from
having to build so many scripts/tools and we have it use the app purely
through point and click? This would be a huge feature." And: "It can be
used as a test. One of the problems with our app as it stands is that
there are some things that are built unintuitively, and what better way
to test this, than with a local model having to navigate to do certain
things."

This is the September vision (`docs/WORKBENCH_DRIVER_BRIEF.md`, never
built) with one change that is his: it clicks like a person, so no tool
needs its own `describe()` or its own scripts.

## The test (in the cloud, app hidden, no graphics card)

A 4B text model (Qwen3-4B, 2.5 GB) got the goal, a numbered list of what
is on screen, and a real mouse and keyboard. No tools, no pictures.

- **The screen as a list works.** Home is about 45 lines and no control on
  it lacked a name. The accessibility work is what makes this possible.
- **Made a page called Groceries:** done, 2 actions.
- **Switched to a light theme:** done, 5 actions, found by itself.
- **Added a task to the Planner:** the first try gave up at once; the
  third made it (Planner, Tasks, New Task, title, Create Task; seen in the
  picture), but it did not know it had finished, kept going, and may have
  made more than one.
- **Made a new worksheet:** done, then clicked on without knowing.
- **Turned on Flashcards:** never. It opened the right page and got lost.
- 9 to 40 seconds a step here. Not timed on his card.

The weak part is knowing when it is finished, not finding its way. A list
of controls alone hides the result (a new task is plain text), so the
real one must also be given the text on screen.

## What it found in the app

- **Turn On Tools** opens on the 18 tools already on. The 9 that are off
  start at 1,203 px in a 900 px window. The model gave up here.
- **A tool called "Tools"** in that list opens a page of its own details
  with nothing to turn on; the model took it for the way in.
- **Planner in the sidebar** leaves the main page on Home, and nothing on
  screen then says how to add a task; it is one more click (Tasks). With
  Home open, the tool list lit Home instead of Planner (seen twice; not
  looked into).

## If he says go

1. The driver in the core: the list, real clicks and keys, a visible
   pointer, Stop on Escape, and it asks before anything that deletes,
   sends or buys. The chat's existing approval rules decide.
2. The text on screen beside the controls, and a judge for "finished".
3. His own model on his card against about 20 everyday jobs. If it does
   not manage most of them, stop there.
4. The same jobs as a standing test: a job a model used to manage and now
   cannot, or that takes more clicks, is reported.

Existing commands and tools stay: they are quicker where they exist.
Autopilot is for everything that has none.

Voice belongs beside it (`voice-both-ways-local.md`): speak a job, watch
it done.

The scripts are `docs/mockups/autopilot/` (a prototype, not a start for
the build's code).
