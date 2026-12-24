# Home: the page the app opens on

**Home across tools, built 2026-12-22 (his picks on the work board,
2026-12-21).** The seven questions saved on 2026-11-28 are answered and
built, except one (the PDF picture, last line).

- *His picks:* the Planner, Study and Worksheets put their things in the
  feed ("all three"); Picked Up and Pinned are one switch; Turn On Tools
  has no ellipsis.
- *The feed.* Beside pages, files and decks it now holds: the Planner's
  open tasks (title, notes, tags, "Today" / "Tomorrow" / "Overdue" / a date
  as what is due; a press opens the task); Worksheets' quizzes, open or
  completed (where an open one stands, how many problems; a press opens
  it); Study's subjects (how many papers, the last day work was logged; a
  press opens its papers). Each can be pinned and found again by id. Each
  leaves with its tool.
- *A new workspace.* Under Start, after the app's own steps, each running
  tool adds its first step, said to be from that tool: the Planner (Open
  Today), Worksheets (New Sheet…), Study (New Subject…), Flashcards (Open
  Flashcards). It is the tool's card with no number; Home shows such a
  card only while nothing has been opened. The app's own steps gained
  Introduce This Workspace To The AI (it sends `/init` to the chat).
- *The switch.* Picked Up / Pinned is the kit's segmented switch: Tab
  stops on it, the arrow keys change it.
- *The clock (Claude's call, on the board).* Left in front, Home reads
  the greeting and the cards again each minute and says each entry's time
  again in place (the feed is not drawn again, so the keys and the pointer
  stay where they were). Not while the name is being typed; not behind
  another tab.
- *Checks changed because the requirement changed:* Home's acceptance
  probe, 6.3 and 6.6 (the label is now "Turn On Tools") and 9.1 (Tab stops
  on the switch and the arrow keys reach Pinned; before, Tab had to land on
  Pinned itself: now it also presses the arrows and reads the name back).
  `flashcardsHome.test.ts`: no decks gave no card, now gives the first
  step.
- *Checked:* `home-acceptance` 76 of 76 and the new `home-feed-tools` probe
  15 of 15 in the real app, hidden (first steps from the Planner and
  Worksheets, a task typed into the Planner's form found on Home and
  opened from it, the switch by the arrow keys, the Planner off and on);
  the keyboard audit on Home all zero (3 screens); `npm run check:all`
  (10,960 tests). New unit tests: `homeFeedTools.test.ts`, and cases in
  `studyHome`, `flashcardsHome`, `kitHomePieces` (the clock).
- *Cost:* 55 minutes by the clock against 2.5 to 3 hours guessed. `npm
  run tokens` names three leaks, all one edit helper echoing its own
  text, none a check.
- *Seen only by unit test, not in the app:* Study's subjects and first
  step and Flashcards' first step (extensions are off in a probe's
  workspace); a quiz in the feed (it needs problems in the bank); the
  minute tick (a probe would wait a minute).
- *Not done:* a picture of a PDF's first page in the feed (Claude's call
  on the board; the paper with an icon stays for now). The AI User Guide
  in Help: tried and taken out. The guide is a file in the app's folder,
  and opening it as a file asks to add that folder to the workspace; it
  needs a read-only document tab, which the app does not have.

**Built 2026-11-27, to his picks (1A, 2A, 3B, 4A titled "Welcome to
Parallx").** The acceptance probe written before the build
(`tests/probes/home-acceptance.mjs`, 76 checks, not edited since) passes
76 of 76 on the last build. On that build `keyboard-audit-probe` on Home
is all zero, `visual-consistency-probe` on Home has nothing risen
against the baseline (one field off the control heights: the field to
ask in, 46 px by the drawing, where the search field was before), and
`touch-drag-probe` reports all ok. Typecheck and the build pass; the
unit suite passed (9,999) at the review-fix commit and was not run in
full after the last two small commits. A claim checker read this record
against the code and the evidence; what it found overstated is
corrected below.

- *What is on it.* A greeting by the hour and by name, the date and "You
  left off on ..." under it. The name is asked once ("What should Home
  call you?", Keep or Not Now) and kept as the setting `home.name`. One
  wide field hands its words to the chat. "Today, from your tools": one
  card a tool (by convention; the point does not stop a tool giving
  two). The things last opened, each with a picture, its kind, two
  lines of its own text, and a word count and the time; a file also
  says its folder. Tags and a place show when a tool gives them: no
  tool in the app gives tags yet, and a page says no place. Over them
  the words picked up, pinned, this week, this month, all; a thing can
  be pinned and stays under "pinned" after it stopped being recent
  (pages and files; a deck does not). The range applies under "pinned"
  too. A workspace where nothing has been opened says "Welcome to
  Parallx" with Open a Folder…, New Page, Turn On Tools….
- *Opening.* The app opens on Home once the last session's tabs are
  back (`home.openOnStart`, per workspace, on to begin with).
  `home.width` sets the column: Narrow, Medium, Wide.
- *The contribution points* (`parallx.home`, guide section 4.16):
  `registerSource` for a tool's things, with an optional `find` so a
  pinned thing can be found by id; `registerCard` for a card that says
  the same until registered again; `registerCardProvider` for a card
  Home reads when it opens, when it is come back to, and when the tool
  says its data changed, so no tool keeps a timer for it.
- *Tools with a card:* Flashcards (the number its own page gives as due,
  Study), Planner (what today holds, what is next, Open Today), Study
  (the hours its plans give today, Start Session), Worksheets (the quiz
  left open, Resume). Only Flashcards also puts its things (its decks)
  in the feed, so pick 3B is met in full by Flashcards alone. A
  verifier compared each card with the tool's own page on one
  workspace, on the build before the review's fixes: the numbers
  agreed and each action opened the right screen. With Home in front,
  the Planner's and Flashcards' cards followed a change in about a
  tenth of a second; Study's was not tried; Worksheets' was seen only
  on coming back to Home (0.75 to 1.6 s, in a hidden window). Not
  compared again after the fixes.
- *Welcome is removed* with its four commands (Show Welcome Page, the
  two behind the AI rows below, and the one that opened the workspace's
  AI config file), its Help entry and its first-launch tab. A Welcome
  tab saved by an older build is dropped (by reading; not run). What it
  offered and where that is now: New Page and Open Folder… are Home's
  first steps and in File; the list of tools is the Tools menu; recent
  workspaces are File > Open Recent…; recent files are Home's feed;
  Open AI Chat is the chat's own button and Home's field; the key hints
  for the palette, Settings and Keyboard Shortcuts are in the menus
  only; New Dashboard is New Page in the dashboard's own menu.
  **Gone with no other button:** Introduce This Workspace To The AI
  (typing `/init` in the chat still does it); AI User Guide (no way to
  it from the app now: the file is in the app's own folder, not in a
  workspace); the footer that said where the work is saved.
- *Different from the drawing, to know before looking:*
  - A picture is the thing's own text set small on paper (pages, text
    files) or the image itself (PNG seen in the app; JPG, GIF and WebP
    by reading; an image over about 2 MB gets the paper). A PDF, a
    sheet or a deck gets a paper with its icon or a line of words, not
    its first page, and one form for every kind.
  - The line under the title says the date and what he left off on, not
    "Three things are waiting".
  - The pages in the feed are the ones he opened, by when. Pages a tool
    wrote and nobody opened (a plan's days, its databases) are left
    out. A page the chat's tool makes opens in a tab, so it counts.
  - Home has no search field; the field asks the chat. `search` on a
    source is accepted and nothing calls it.
  - Tags are plain (no coloured dots); the row label has no arrows (the
    cards wrap); two or three cards do not stretch across the row; the
    Send arrow is a bare icon.
  - On a new workspace, the second row ("each tool that is on adds its
    own first step") is not there: the card point takes a card with no
    number, and no tool registers one yet.
  - Home left in front does not follow the clock: the greeting, the
    times and the Planner's next thing stay as read until Home is come
    back to or a tool's data changes (by reading; not seen).
- *For him to say:*
  1. "picked up" and "pinned" are two buttons, not one switch. The
     acceptance probe (check 9.1) requires the Tab key to land on
     "pinned" itself; a switch takes the arrow keys for that. A switch
     is the kit's form and nearer the drawing; it needs his yes to
     change that check.
  2. "Turn On Tools…" opens a page, not a dialog, so by the copy rule it
     would have no ellipsis. The label is his and the probe fixes it.
  3. The filter words are lower case and in the mono face, from the
     drawing; no other tool's chips are. The probe fixes the words.
     **His call (2026-11-30): capitalised.** His words: "these labels
     should be capitalized." They read Picked Up, Pinned, This Week, This
     Month, All (Title Case, the copy rule for actions); still the mono
     face. The count ("5 things") is a status, not a label, and stays as
     it is. Home's acceptance probe matches the words in any case and
     bans only all capitals; it passes unedited (75 of 76 ok). Its one
     FAIL, 3.9 (a Flashcards study session started from a card), fails
     the same way on the build without this change.
  4. Should Home follow the clock while it is left in front (the
     greeting, the "5m ago" times, the Planner's next thing)? Today it
     reads again only when come back to or when a tool's data changes.
  5. Should the AI User Guide and "Introduce This Workspace To The AI"
     get a button back? Both went with Welcome. The second bears on the
     workspace setup he is thinking about.
  6. Should the Planner, Study and Worksheets also put their things in
     the feed (pick 3B)? Today only Flashcards does (its decks).
  7. A picture of a PDF's first page, a sheet's corner, a deck: wanted,
     or is the paper with an icon enough? And an image over about 2 MB.
  His words, 2026-11-28: "save all those questions." Saved here; none
  is answered.
- *Owed after Home, not started (each its own session):* Study's short
  plan tab (his yes, item 11); the two stale Worksheets checks (his yes,
  "21, checks"); running the seven older probes that now open Home in
  place of Welcome; the Worksheets "registered twice" errors seen on
  returning to a quiz's tab.
- *How it was checked.* Three reviewers (correctness, modularity, UI
  and access) read the change and a verifier drove the app; a skeptic
  tried the reviewers' findings. Their reports were not kept as files,
  so no count is given. Modularity: no breach found (the core names no
  tool; every card and source leaves with its tool). The skeptic
  refuted one finding (empty-state headlines take no full stop).
- *Fixed after the review.* Seen working afterwards by the builder, in
  the app on a made-up workspace: focus after Keep and after an unpin;
  a PNG shown as itself (the file bridge labelled every file as text;
  it now gives every tool the real encoding, with no test of its own);
  a pin kept after 33 other opens; two Home tabs in a split both
  working. By unit test: page times (stored in UTC, read as local time
  before, so an edited page said "now" for hours west of UTC), a text
  file's words after an edit, pins found by id, a file's place. By
  reading only: the order of the cards, focus after the last card
  left, the Worksheets card behind a finished quiz, Home not reading
  behind another tab, errors at close (seen quiet on one seeded
  workspace), the narrow layout following the pane.
- *Checks changed with Welcome's removal:* ten older probes opened
  Welcome as a neutral tab or screen and open Home now. Three were run
  since (keyboard-audit, visual-consistency, touch-drag); seven were
  not (scene, scene-coverage, a11y-drags, column-lists, ui-screenshot,
  sheet-file-verify, sheet-file-fixes). The visual baseline lost its
  Welcome screen and two ratchet baselines lost Welcome's entries; no
  count was raised. `.gitignore` gained `tests/.tmp-*/`.
- *Seen and not part of this piece:* returning to an open quiz's tab
  twice raised "registered twice under worksheet" errors from the scene
  (12 page errors, 2 on the console; two other returns raised none). Not
  checked against the build before Home. With no model chosen the chat
  says "No active model selected" twice in one reply.
- *Not checked:* an answer from his model (none runs in the cloud); a
  window that is visible (the probes run hidden); Windows.
- *One small core piece with one user:* `services/startupDone.ts`, the
  moment the tabs are back. It names no tool and is not offered to
  extensions.

**The record before the build:**


**Mock-ups drawn 2026-11-27:**
https://claude.ai/artifact/DMdEPkKuWhW3z39q58YkVo

**His picks (2026-11-27): 1A, 2A, 3B, 4A, with one change.** His words:
"I am aligned with your picks for home except the last pick. I will
take your pick, but change it to Welcome to Parallx. This is what home
says in a new workspace. I'm actually considering how we can make the
workspace setup process more robust. For now let's build home." So: the
desk (1A); the title by the hour and by name (2A); a card and the
tool's own things in the feed (3B); a new workspace sees the same page
with first steps (4A), titled "Welcome to Parallx". The workspace setup
process is his to think on; nothing is agreed on it.

- **His words (2026-11-27):** "I would redesign following the ui redesign
  we did yesterday. Think of it as a home page, currently it shows up
  like just a list of recently opened files. It does not feel personal
  or anything. There is no title. Think of the place where a user can
  open the app and the app goes to, this is the first thing the user
  will see. This will replace welcome as well. It shouldn't be static,
  extensions must be able to push things to it."
- *Changed by that:* Welcome is replaced by Home (on 2026-11-10 it
  stayed for new workspaces).
- *The bar, read at last.* He allowed paperswithcode.co in the cloud
  environment the same day; its front page was opened at desktop and
  phone width, dark and light. Taken from it: a title that is a
  sentence with one word in italic colour and one italic line under
  it; one wide field in the middle to ask; a row of cards, each a
  count, a line and one action; a feed where each entry shows a
  picture of the thing itself, a serif title, two lines of its text,
  coloured tags and one number; plain lists with small counts; small
  mono words for filters (in sentence case here). Left: follower
  counts, sign-in, "new" badges. Only the front page was read.
- *Four choices, Claude's pick first:* 1, what is on the page: 1A the
  desk (greeting, ask, today from the tools, then the work, each thing
  shown as itself), 1B the library (the site's layout most literally),
  1C the morning page (one quiet column, no pictures). 2, the title:
  2A by the hour and by name, 2B the workspace, 2C what the day is for.
  3, how tools put things on it: 3A one card a tool, 3B a card and the
  tool's own things in the feed, 3C a section each tool draws itself.
  4, a new workspace: 4A the same page with first steps, 4B three short
  steps first. Picks offered: 1A, 2A, 3B, 4A.
- *What the build would need:* a card point beside the Home source
  point (`home.registerCard`: a number, a unit, a line, one action);
  a picture of each recent thing (not measured yet whether it can be
  made fast enough: 1A and 1B depend on it); a name asked once for 2A.

**Status (2026-11-26):** the look's piece 4 settles Home and Welcome as
one page that opens with the workspace (his pick 6A, under "The window
itself"), fed through the Home source point; it is not built. A Home
row that opens the present page is in the sidebar. What follows is the
earlier record.

**Where it stands (2026-11-10).** A first version shipped the same day
(the Parallx icon opens it; pages and files feed it through
`registerHomeSource`). His verdict: "all you built was a recent files
thing." A second mock-up (Continue, Today, Needs You, a stream, a status
line) also missed: it read as an admin page. No third design exists.
The contribution point and `api.home` are in the code and can serve the
redesign; the page itself is to be redrawn.

**His words on what Home is (2026-11-10, spelling corrected):** "My
vision for home is to, in a way, be something that allows the user to
jump into work. To feel inspired. Really, really take inspiration from
the site I linked and how it looks." And earlier the same day: "I think
a unified home is useful, one with standard things on it." "Imagine home
being the default page that gets opened when a user opens a workspace."

**Settled by him:**

- Home is an ordinary tab. "Home is not a fixed tab, it should be able
  to be closed."
- Opening it with the workspace is the user's choice, per workspace.
  "The way we do this is, if the setting is on, we override whatever
  last opened state file to point to the home editor tab."
- Welcome stays for new workspaces. "The welcome page, in my
  experience, only runs on new workspaces, so that is true still. If it
  is a new workspace, we use welcome."
- A width setting. "I also want the setting to allow dynamic width of
  the content on the home tab. I work on a very large monitor sometimes,
  and having dynamic width will be perfect for me."

**The bar.** paperswithcode.co, and this time looked at, not described
from memory: the cloud container could not reach the site on
2026-11-10, so neither mock-up was drawn from it. Before the next
design, see the real pages (his screenshots, or a session that can
reach the site) and show him what was taken from them.

**Unknown.** What "inspired" looks like on the page (a guess, not his:
his own work shown well, visual and browsable, with the day's quote as
the one static piece). Which of the first version's parts survive. The
Daily Brief below is not part of Home (his call, 2026-11-12).

**Still true from the first version, if its stream is kept:** the
extensions do not feed it yet (each needs its own source); a card's
line is the item's opening words, not a summary the model wrote; pages
and files carry no tags.

**Check 3.9 and the Worksheets errors (2026-12-13).** From the priority
order's first tier.

- Home's acceptance check 3.9 was wrong, not the app. The probe
  (`1e1513c0`, 2026-11-27) expected the tab in front to be labelled
  "Flashcards"; a day later Flashcards went onto the places point
  (`83d6f32b`), where its one tab is named for the place, "Study". The
  session did start each time. The verifier, not the builder, corrected
  that one check: it now reads the tab's id (Flashcards' own) and the
  trail's address (`parallx://place/flashcards/study`) in place of the
  label; the card count and the not-the-front-page clauses are as they
  were. The new clause was seen false at Decks and on Home and true at
  Study. The probe: 76 of 76 ok, 0 page errors (real app, hidden).
- The Worksheets "registered twice" errors on returning to a quiz's tab
  were not reproduced: 27 rounds of returns (another tab, Quizzes, the
  Problem Bank, Home, a second quiz, Ctrl+Tab, close and reopen, Resume,
  the tool off and on, a restart with the quiz open), 0 page errors, 0
  console errors. The message is thrown at `src/ui/scene.ts:252`. Left as
  not found; this is the second run that did not see it.
- Seen on the way, not looked into:
  - Two tabs labelled "Home" can sit side by side (the app's Home and
    Study's Home place), told apart only by their icons.
  - Each time Worksheets is turned on: three warnings that
    `worksheet.getProgress`, `getUserWork` and `getNotes` are not valid
    function names for a tool.
  - At app close: chat, dashboard and worksheet each "deactivated with 1
    error(s)", `[SettingsRegistry] unregistered key: home.width`.

**Built 2026-12-24: a PDF by its first page; the AI User Guide back in
Help.** The two things left "not done" above.

- A PDF in Home's feed is shown by its first page, from the top, in the
  same box as every other picture (drawn at three times the box, 288
  pixels wide, for a sharp screen). Drawn once for a file as it stands
  and kept while the file has not changed; a PDF that cannot be drawn
  keeps the paper with its icon. Where: `pictureOfFirstPage` in
  `src/services/pagePicture.ts` (the service that already draws pieces
  of a page for citations), used by the explorer's source
  (`src/built-in/explorer/homeSource.ts`).
- Help has AI User Guide again. The premise recorded above was wrong:
  the app does have a read-only document tab (the one Session Memory
  opens in). The guide is read from the app's folder through the app's
  own page and shown there, so nothing asks to add a folder and nothing
  can be changed. Asked for twice, the one tab comes back.
  `src/commands/guideCommands.ts`; `referenceDocs.test.ts` lists the new
  command module, as it must every one.
- Checked: `home-pdf-picture-probe`, 9 of 9 on the real app, hidden
  (the picture is an image of the page with ink on white paper, in the
  feed's box; a text file is still its words; Help's entry, the tab, no
  dialog, no twin).
- Not checked: the guide's own words against the app as it is today
  (last edited 2026-12-15), and its table of contents' links. Not done:
  a sheet's corner or a deck's first slide as a picture; a PDF's picture
  is drawn again after each start of the app (it is not kept on disk).
