# Autopilot: Parallx runs itself by point and click

**Status (2026-12-26):** go given for all of it: "I want you to plan all
the work. You have my go ahead to automatically work through all parts of
this including dictation until we are done." The plan is below.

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

## The bar he set (2026-12-26)

"Navigation, how does it know how to navigate? For example, left click to
select, right click to open menu, scroll up or down, some places like big
canvas databases, you may have to click and drag the bar to scroll
horizontally." "I do not want to half-ass an autopilot mode. Imagine you
have a user with no hands, imagine we have built dictation. The user needs
to be able to use our app through just saying what they want the app to do
and having autopilot do it. That means that there can be no surface that
we fail it, not a single one."

The design that follows (Claude's, his yes owed):

- **The app says what each thing can do; the model never works out a
  gesture.** Beside a control's name the list carries its actions (open,
  menu, type, turn on, scroll left or right, move, resize). The model picks
  the action; the driver performs it.
- **The driver takes the surest way, not the human one.** A menu opens with
  Shift+F10, a wide table scrolls by its scroller, a drag goes through the
  keyboard way each drag has had since 2026-10-13 (`docs/ACCESSIBILITY.md`,
  section 6). A real pointer drag is the last resort.
- **The accessibility tests become its map.** The keyboard audit already
  walks every screen and lists what no key reaches; the touch probe has one
  check for each way a drag starts. The same walk writes, for each control,
  which action works on it, and fails on one with none.
- **Two bars, kept apart.** Reach (every control on every screen has a way
  the driver can use) can be proved and must be 100%. Understanding (the
  model picks the right one) can only be measured, job by job.
- **No hands changes the driver too.** Stop, yes and no must work by voice,
  not only by Escape and a button; when stuck it says so and asks.
- **Hard surfaces, each needing its own answer:** the worksheet grid, PDF
  pages, the graph and the image editor are painted, so no list describes
  them; painting a mask by hand has no words for it; web pages (the
  Browser's own driver covers them); Windows' own file windows, which are
  outside the app; anything shown only on hover.

## A failure is the app's first (his principle, 2026-12-26)

"If it's a model issue, we identify and build our app in a way that is
easier for the model to pick correctly. ... My expectation of this is that
we will have problems with models, but those problems are not because the
model is stupid, but because the app is badly designed."

How it is worked (Claude's):

- Every failed job is put down to the app until shown otherwise, and ends
  in a change to the app or the driver, never in a hint written for the
  model about that one screen. A hint would hide the fault from him.
- What tells them apart: the same job is run several times and by more
  than one model. All lost at the same place is the app. One model, or
  now and then, is the model.
- A fix must make the screen clearer to a person too (a plainer name, the
  wanted thing first, a visible sign that it worked). One that only helps
  the model is not a fix.
- The misses in the first test, sorted: Turn On Tools and the tool called
  "Tools", the app; pressing "Create Task" as a key and not seeing the new
  task, the driver; saying "done" before doing anything, the model.

## Built

**1. The reader and the map; 2. the hands (2026-12-26).** An extension,
`ext/autopilot`, off until turned on. No model uses it yet.
- `reader.js` reads the screen as a numbered list: name, kind, state, what
  each control can do beyond a press, the words between them, and which
  areas hold more than they show. Two controls with one name are told
  apart. A password is never read.
- What a row's right click does cannot be asked of a web page, so the core
  notes it as listeners are added (`src/ui/gestureRecord.ts`,
  `api.ui.gesturesOf`).
- `hands.js` presses, opens, asks for the menu, types, sets, scrolls,
  moves and presses keys. Real presses are made by the main process
  (`electron/inputBridge.cjs`), into Parallx's own window only. What is
  picked up and carried goes by a held finger, through the app's touch
  drag, because made mouse input cannot start that kind of drag.
- `autopilot-map-probe` walks all 128 screens of the keyboard audit (their
  list is now `audit-screens.mjs`, shared) and what their controls open.
  The first walk: 10,791 controls, 14 distinct faults, no screen unread.
- `autopilot-hands-probe`: 11 of 11, one check for each action.
- The map's finds, mended: Atelier's Tag Review showed its Rules box while
  its button said closed; Budget's chart bars had no keyboard or name;
  photos in Practice were all named by their date; tabs of one name now
  say what tells them apart.

**3. A whole job (2026-12-26).** From the chat (its `autopilot_run` tool) or
Autopilot: Do a Job…, with the chat's own model.
- `pilot.js`: look, choose one thing, do it, look again. Each step is a
  fresh question holding the job, what was done and what came of it, and
  the screen now. "Done" is checked against the screen by a second
  question. A run keeps where it was lost.
- `caution.js` decides what is asked about first (delete, send, pay, allow,
  download and their like), never the model; it never types a password or
  closes the window.
- `stage.js`: a soft light at the window's edges, a pointer, and a bar
  saying what it does, with Take Over and Stop. Each button runs a command,
  so a spoken word can be the same press. A press or key of his own takes
  over; Escape stops.
- The look rests on two agent browsers whose changes could be read (a glow
  that never blocks a press, still when less motion is asked for, Take
  Over and Stop on a pill) and Claude in Chrome's page on what it always
  confirms. OpenAI's and Google's pages could not be reached. No mock-up
  was shown first: he had given his go to work straight through.
- `autopilot-run-probe`: 8 of 8, with a scripted model.

**5. Painted surfaces (2026-12-26).** A surface that paints its content says
what it has drawn (`api.ui.describeDrawing`, `src/ui/drawing.ts`), and
Autopilot reads it like anything else.
- A sheet: its cells by name and value, written as "B3: 1200" or a formula,
  through the engine's command, so Undo takes it back.
- The workspace graph: its nodes, to pick or open.
- PDF pages: their text is on the page and was read already.
- The image editor's canvases still say nothing. Its tools and sliders are
  ordinary controls; the way to a mask without a hand is Select By Words.
- `autopilot-hands-probe`: 13 of 13.

**4. The jobs test (2026-12-26).** `autopilot-jobs-model-probe`: 19 everyday
jobs, each judged by the app and not by what the model said. By the 4B
model, on 4 processor cores:
- First full run: 11 of 19 done, 8 of those known to be done. Of the eight
  missed, run again after the fixes: rename and new folder done, six still
  missed (a task with a date, bigger text, a tool off, next month's
  calendar, closing a tab, the problem bank). Two of those six had a fault
  mended after that run (a switch "set to off", which of two tabs can be
  closed). All 19 have not been run again since.
- 9 to 40 seconds a step there. Never run on his card or with his models.
- What moved it most was the driver: the words models know (click,
  right-click, drag), numbers that run down the page, where the cursor is,
  a right answer accepted in the wrong place. An 8B model gave the same
  sixteen single decisions as well as the 4B, and its reasons were right
  where its answers were misplaced.
- Mended in the app because a model was lost there: Tools and Extensions
  lists what is off first; a new page puts the cursor in its title; the
  Planner's column has New Task; Explorer's More Actions has New File and
  New Folder; a tool's switch is named for the tool, not "Flashcards: on".
- The map, at the end: 128 screens and 141 things they open, 12,737
  controls, none missed and none without a name. 45 sets of controls share
  a name and place, to be told apart only by their order ("0", "Swap",
  "Select"): a list for the app, in `test-results/autopilot-map-probe`.

**6. Reading a page, and not going in circles (2026-12-26).** He gave it a
page to read through and four runs in a row scrolled up and down until they
were stopped; the chat then blamed the way the job was put. It was the app:
- A page of writing was one text box to it, cut at 80 characters, so a page
  scrolled to its end looked the same as before. It now reads the lines in
  view, each with what it is (heading, list item, to-do, empty heading) and
  the controls among them.
- Scroll areas had no order and names that said nothing. The page comes
  first, with how far down it is and when that is the end.
- Nothing was carried from one step to the next. What it reads while
  scrolling, and its own notes, now are; the check that a job is done sees
  them and the answer, so a job that changes nothing can be finished.
- It could do on a screen what had led nowhere there before. That is now
  refused and said; when nothing new has come up for five steps the model is
  given time to reason, and after twelve the run ends and says why.
- A model that can see may look at a picture of the window (`look`), for
  questions of layout the words cannot answer.
- *What it was thinking.* The chat gets every step with its reason and what
  came of it, and `autopilot_last_run` shows any step whole: the screen as it
  read it and its reasoning. A failed run is explained from that, not
  guessed.

**Left**
- On his machine: his model on the 19 jobs (`npm run probes --
  autopilot-jobs-model`), and how long a step takes.
- The 45 shared names.
- The image editor's canvases do not say what they show.
- Autopilot works Parallx only. Windows' own file windows are out of reach.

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

## The plan (2026-12-26), worked top to bottom

Each piece ships alone, off by default until it is good.

1. **The reader and the map.** Autopilot's own reading of the screen (what
   is there, what it says, what each thing can do) as app code in an
   optional built-in tool, `src/built-in/autopilot/`. A probe walks every
   screen with it and lists each control with no way in. Bar: none.
2. **The hands.** One function per action (open, menu, type, turn on,
   scroll, move, resize), each by its surest way, each checked on the real
   app.
3. **Autopilot in the chat.** Say a job, watch a pointer do it; Stop;
   it asks before it deletes, sends or buys; it says when it is stuck. The
   look is drawn from how the best do it, then mocked up, then built.
4. **The jobs test.** About 20 everyday jobs, run by a local model, with
   where it got lost. Each miss is a fix in the app (Turn On Tools first).
5. **The painted surfaces:** worksheet grid, PDF, graph, image editor.
6. **Dictation.** Hold a key or the microphone button, speak, the words
   land in the chat box. Parakeet through the app's own model runner, on
   the processor. The chat gets a generic point to fill its input; Voice is
   an extension that uses it.
7. **Hands-free.** "Stop", "yes" and "no" by voice; a spoken job runs.
8. **It answers aloud,** then conversation.

What cannot be finished in the cloud: his model's score on the jobs, how
quick each step is on his card, his microphone, and which voice he likes.
Each is built and checked here as far as a machine without them allows,
and what is left is listed for his machine.

Existing commands and tools stay: they are quicker where they exist.
Autopilot is for everything that has none.

Voice belongs beside it (`voice-both-ways-local.md`): speak a job, watch
it done.

The scripts are `docs/mockups/autopilot/` (a prototype, not a start for
the build's code).
