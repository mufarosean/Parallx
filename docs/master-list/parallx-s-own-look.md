# Parallx's own look: a studio, not an editor

**His words (2026-11-24/25):** "I see this cool ui with animation, not
static these other apps are using and feel like parallx falls way short.
even stuff from claude devs feels premium, my app doesn't. It's hard for
me to put my finger on it." Then: "It's not about tokens bro. its abotu
the aesthetic, and that you cannot learn from the existing app. you need
reference." His reference: Open CoDesign
(github.com/OpenCoworkAI/open-codesign), four screenshots ("it feels
good, unique"). Of three directions offered (A close to the reference,
B Parallx's own, C warm dark first) he chose **B**.

**What the reference is, read from its source.** Its token file opens
"Anthropic Claude Design aesthetic: warm cream surfaces, serif display
type, terracotta accent": a copy of Claude's look, which is also the
first cluster Anthropic's frontend-design skill names as generated. So
its qualities are taken, not its palette: warm-tinted everything,
three faces with one job each (serif display, sans interface, mono
meta), 15 px body, air, colour only with meaning, small motion when
something appears (fade, 8 px rise, 0.98 to 1), a frame that steps back.
Its repository (MIT) also holds 26 written brand references (Linear,
Raycast, Notion, Apple, Stripe...) and design guides, readable from a
cloud session.

**What Parallx is today, measured 2026-11-25** (screenshots from
`tests/probes/visual-consistency-probe.mjs`, the tokens, the CSS):
cool blue-grey surfaces a few percent apart, black shadows, Inter 13 px
for every word, 476 transitions nearly all hover tints, no view
transitions or `.animate()`, a tool in about 600 px of a 1400 px window.
It matches several marks the references name as undesigned: Inter for
everything, near-black with one bright accent, icon tiles above
headings, meta joined with middle dots.

**Mock-ups (2026-11-25):** https://claude.ai/artifact/YBHRWdaBctZmYFiYLtNCWs
(Flashcards review, Study plan, Worksheets home; letters switch live).
Claude's picks, not yet his:
- *1 Paper:* 1A linen and indigo (grey-green paper, indigo ink, Payne's
  grey for dark; viridian right, ochre half right, vermilion wrong,
  ultramarine new or now) or 1B sketchbook and graphite.
- *2 Type:* 2A Literata, Atkinson Hyperlegible Next, JetBrains Mono, or
  2B Newsreader, Hanken Grotesk, IBM Plex Mono.
- *3 Frame:* 3A the tool gets the stage (Explorer, tabs and chat step
  back while a tool is open) or 3B today's frame restyled.
- *4 Motion:* 4A quiet settle, or 4B settle plus one moment per tool
  (the card turns, the week fills, attempts land on the spine).

**His picks (2026-11-25, sent as a screenshot of the page's bar, in
Dark):** **1A 2B 3B 4B.** Linen and indigo with Payne's grey for dark;
Newsreader, Hanken Grotesk and IBM Plex Mono; today's frame kept and
restyled (not the stage layout); settle plus one moment per tool.
Nothing was built at that point (the look, Study's Home, the frame and
the tools' lists have been built since, see below). The foundations
discussed the same days (a typed contract for extensions, a view layer
in the kit, writes that tell views) are what list motion and per-tool
redesigns stand on; they are not on this list until he says.

**The plan (2026-11-25).** His words: "plan it all including study. Then
you execute. Build first, test after. Maximize getting to an output
first. we need to move efficiently and cost effectively, while providing
something good at the end of it all." And on Study as built: "there is
no home page or anything"; "where does the user actually see their study
plan? Where can they edit it and shift it as needed? What if they have
several subjects. How do they see what work to do on what day, what
week, what month"; "if I click the extension and have no idea what to
click then this is badly designed."

So the order is the screen first, then the checks, built directly (no
acceptance probe before, no reviewer agents unless he asks):

1. *The look, in the tokens, for the whole app at once.* A Studio
   palette (linen and indigo by day, Payne's grey by night, the four
   pigments as the signal colours, shadows tinted with the ink), the
   default, with Slate, Warm and Ember kept as choices; a state saved
   before it moves to Studio once. Newsreader, Hanken Grotesk and IBM
   Plex Mono vendored; `--px-font-display` for titles and large numbers;
   reading text on a tool's page at 15 px, chrome at 13. Settle
   (`.px-settle`) and fill (`.px-fill-y`, `.px-fill-x`) in px-motion.
2. *Study's front page.* Study opens on Home, not on a list of subjects:
   Today (the work due across every subject, each line opening its tool
   set up), where he stands (days to each exam, this week done against
   planned, the week filling), and the plan as a calendar he can read by
   week and by month with every subject on it and edit in place (move a
   day's work, take a day off, push what follows), by mouse, keys and
   touch. The sidebar keeps the subjects, under Home and Plan.
3. *The tools in the look, one at a time:* Flashcards review (the card
   turns), Worksheets home (attempts land on the spine), then the
   others as he uses them. Hard-coded greens and reds move to the four
   meanings.
4. *Then the checks:* the unit tests and ratchets put right, the
   keyboard, touch and visual probes on what changed, and piece B's
   remaining work (the record of time across tools, half built on `dev`
   at `0957c62b`, unreviewed; it was finished since, see "B built"
   under Study, and is still unreviewed).

**Built so far (2026-11-25), on `dev`, by one hand, the checks after:**

- *Step 1, the look* (`fd3effac`): the Studio palette as the default in
  `px-tokens.css`, dark and light; the three faces vendored;
  `--px-font-display`, `--px-text-read`, `2xl`, `3xl`; `.px-settle` and
  the fills. A saved appearance moves to Studio once (`look: 2`).
  The kit's page header is in the display face, with `front` for a
  tool's front page (34 px).
- *Step 2, Study's Home* (`84f4b147`, `b834b6ef`):
  `ext/study/src/61-home-view.js`. Study opens on it; the sidebar has
  Home first. Today across subjects (hours, phase, done, ahead or
  behind, the three weakest units), the days to the nearest exam, and
  every subject's plan on one calendar by week or month. A day's work
  is a button: move it a day, push it to the next free day, take the
  day off, set its hours; a drag swaps two days. Each change is written
  to the plan's Days database and is his from then on. Commands:
  `study.openHome`, `study.home.show`, `study.home.day`.
- *Step 3, begun:* Flashcards review (`2d22de4c`): the card is the
  theme's paper in the display face (it was fixed white in both modes),
  the answer turns down, the grades are cards. Worksheets' launcher
  (`8b0297dc`): front header, lifted sheets, no icon tiles.

- *C, its first part, on Home:* each subject's card lists what to work
  on today from what he knows: every unit's items that are wrong, then
  half known, then not worked yet, the kinds (questions, problems,
  cards) taking turns, at most five; each line starts that work in its
  tool (a Study session on those questions, or the tool's own items).
  Each block says about how long it takes at his measured pace for
  its kind, once the Work Log holds one.
- *C, the weekly look back:* on a subject's card, while last week has
  half an hour or more slipped: "Last week: 9 h done of 14 h planned.
  5 h slipped." and three choices, Spread Over This Week (equal parts
  on this week's study days still to come), Put on the Next Free Day (a
  catch-up day), Let It Go. Nothing moves by itself; the week answered
  is kept (`st_plans.lookback_week`, migration `study_010`) and not
  asked again. Command `study.home.absorb`.
- *D, the plan corrected by his pace:* `stPlanPace` reads minutes per
  item from the Work Log (rows holding both Minutes and Items), by kind
  and over all, once it holds five items or more. A study phase with
  Items says beside its fit "At your pace (9 min an item, over 100
  items) it needs 90 h, has 56 h."; a phase with Items and no Minutes
  per Item is worked out from the pace. The pace is over all kinds:
  a phase does not say which kind its items are.
  Not built of C: only the current phase's units (a phase names no
  units), tomorrow's questions made overnight.

- *Atelier and Creations, a pass each* (his word, 2026-11-25: "I would
  give those a pass each before moving forward"). Every page of both
  was screenshotted in dark and light (13 of Atelier's, 9 of
  Creations'); none showed a surface or text off the palette. Changed:
  the page titles they draw themselves take the display face (Atelier's
  Colour Study, Painting Plans, Practice Session, Tag Review and a
  colour sheet's name; Creations' character, story, chapter and table
  titles); the library and Creations' home are front pages (34 px);
  Atelier's photo tiles and Creations' start and cast cards settle in,
  and those cards are lifted sheets without icon tiles. Not changed:
  the layouts of the image editor, clip editor, plan tools, colour
  bench, character studio and story page; the hard-coded colours in
  both tools' code, none of which was seen on screen.

*Checked:* typecheck; the unit suite; every ratchet and compliance
test; the keyboard audit on Study's Home and plan (0, contrast in dark
and light included); the visual probe on Study, Flashcards and
Worksheets (nothing rose). Seen on the real app, hidden, with one
seeded subject: Home in dark and light, Take the Day Off and a drag
written and announced; the Flashcards question, answer and next card.

*Not checked or not done:* several subjects on Home (the seed has one);
Push to the Next Free Day and Set Hours… driven on the app; a finger's
drag on Home (its menu works by touch); Study's own session card, still
the white stock; Worksheets' inner pages and a new Worksheets home with
data (its redesign is its own entry above); the other tools' hard-coded
colours. ("Piece B's remainder" stood here. The word is struck: piece B
was finished, see "B built"; nothing of it was left to build. What its
review found on 2026-11-26 is item 19 under "Done from this order".)

*Decided, for him to overrule:* Flashcards' card follows the theme (the
mock-up he picked shows it so) where it had been white by an earlier
decision; the session sheet's tab is "New Session" so Home can be the
tab named "Study"; Home is opened by the sidebar's first row and by Open Study, not by
itself when the sidebar shows (opening it by itself broke two older
acceptance checks, study-usable 6.3 and study-unit 10.7, which count
Study's tabs and close one; changing them is his call); a day pushed or moved is marked Edited like any day he
changes, so later rule changes leave it alone.

**The window itself: mock-ups (2026-11-25).** His words: "We can start
with the window itself. Mock up some ideas for each of the places you
listed. Then we go down each grouping." The page:
https://claude.ai/artifact/Szge5KKuNZjW7N2VRXNzjH (letters switch each
window live; drawn in his picked look). Six choices, Claude's picks
marked, none his yet:
- *1 Frame:* 1A the editor is the sheet (rail, sidebar and bars step
  back with no lines; tabs as wide as their names, with icons; the
  title bar says where he is and holds the search field; the menu words
  go behind the mark), 1B one desk (sidebar, editor and chat as three
  sheets with gaps, tabs as pills, no status bar), or 1C today's frame
  restyled only.
- *2 Sidebar:* 2A files only in 28 px rows, Open Editors gone and a
  "5 open" list on the tab strip, or 2B open tabs first with a live
  word each (page 214, 24 due), then files.
- *3 Palette and menus:* 3A a centred palette with grouped results and
  menus with icons and shortcuts, or 3B a slim palette dropping from
  the search field.
- *4 Notifications and dialogs:* 4A lifted sheets with one pigment dot
  and at most one action, or 4B a quiet tray in the status bar and
  dialogs sliding from under the tab strip.
- *5 Settings:* 5A a tab like any tool, or 5B the dialog restyled.
- *6 Welcome and Home:* 6A one page that opens with the workspace,
  "pick up where you left off", fed by the tools that are on through
  the Home source point, or 6B a plain Welcome and Home designed later.
**His picks (2026-11-25, a screenshot of the page's bar, in Dark):
2B 3A 4A 5B 6A.** Open tabs first with a live word each, then files; a
centred, grouped palette and menus with icons; notices and dialogs as
lifted sheets with one pigment dot; Settings stays a dialog, restyled;
Welcome and Home become one page that opens with the workspace. On the
frame: "I have made my picks, except for 1. The frame. I did not like
the given options." A second round for the frame is on the same page,
changing how he finds his way, not the surfaces: 1D a rail that names
its tools, 1E one column (the tools by name, then the open tool's own
list), 1F a dock at the foot, 1C today's frame restyled. On 1E
(2026-11-25): "1E seems interesting to me. Feels sleeker, but I am
unsure. Can we do more variations of 1E." A third round, on the same
page, is six ways to do the one column: 1E1 tools on top and the tool's
list under, 1E2 a switcher at the head (1E3 shows it open), 1E4 a strip
of icons then the tool by name, 1E5 the open tool unfolding in the
list, 1E6 the tool's list on top and the tools at the foot. Claude's
pick was 1E2.
**His pick for the frame (2026-11-25): 1E6**, with notes: "I like 1E6,
but did not see the settings icon. Also your mock-ups did not show the
buttons in the top ribbon to show or hide panels/sidebars. And also,
where do notifications go? Also, the command thing, I want it kept as
is for now. It does not need to be in the middle. Maybe we make a
setting eventually that allows the user to choose if they want it
expanded and centered or kept as is." So: one column, the open tool
named at its head with its own list first, the tools by name at the
foot, then Tools and Extensions and Settings; the title bar keeps the
menu words and, at the right, the search button, the three panel
buttons (sidebar, bottom panel, chat) and the bell; a notice arrives as
a sheet at the bottom right of the editor (4A) and the bell counts and
lists them; the command palette stays as it is (this replaces his 3A
for the palette; the centred one may come later as a setting). Open:
whether menus get 3A's icons and shortcuts. Redrawn on the same page
for his yes. **His yes (2026-11-25): "okay, I am aligned now."** The
window group is settled: 1E6 as redrawn, 2B, the palette as it is, 4A,
5B, 6A. Decided by Claude where he did not say, for him to overrule:
menus get the icons and shortcuts of his 3A pick (he kept only "the
command thing" as it is); with the icon rail gone, 2B's "open tabs
first, then files" is the Files tool's own list in the column. Nothing
of this group was built at that point (the frame, 1E6, has been built
since and then restacked, see "The frame as built" and "The column
restacked"; the rest of the group has not).
Claude's first picks were 1A 2A 3A 4A 5A 6A. They rest on what the app measures
today (equal-width tabs, six before the strip scrolls; 22 px Open
Editors rows; Settings as a dialog over what it changes) and on
judgment; no other product was read for the page (the session's network
is limited to the app's build). The groups after this one, in his
order: core tools, built-in tools, extensions.

**The core tools: mock-ups (2026-11-25).** The second group, after his
"okay, I am aligned now" on the window. The page:
https://claude.ai/artifact/4z5oKg22MsdMJafYViGJ8i (every window in the
settled frame, 1E6). Six choices, Claude's picks marked, none his yet:
- *1 Chat:* 1A a reading column (his message a small bubble, the answer
  plain reading text with numbered source marks, one mono line for
  thought, source and speed, the question box one lifted sheet) or 1B a
  transcript (no bubbles, mono labels, hairlines).
- *2 Canvas pages:* 2A the reading face for title and body at 17 px in
  a column of about 66 characters, or 2B a display title with the
  interface face for the body.
- *3 Canvas databases:* 3A a quiet table (34 px rows, lines between
  rows only, a choice as a chip in the pigment that means it) or 3B a
  ledger (a full grid, 28 px rows, plain text).
- *4 PDF viewer:* 4A the page lifted on a darker ground with its
  controls in one floating pill at the foot, or 4B the toolbar on top,
  restyled. The page keeps its own colours in both.
- *5 Markdown and code files:* 5A a .md file opens as a page with Edit
  Source, 5B source and page side by side, or 5C source only as now.
- *6 Tools and Extensions:* 6A a shelf of cards or 6B the list grouped
  On and Off with each tool's own icon and its switch.
Claude's picks: 1A 2A 3A 4A 5A 6B. Find is not in it: its one-surface
shape is his from 2026-11-10 and only takes the new colours and type.
The picks rest on screenshots of the app taken for the page and on
judgment; no other product was read.

**His answers (2026-11-25):** 1A; 4A; 6B ("aligned with this one"); 5
"a combination of A and B, A is default, B is when user hits edit. The
idea here is that if I am editing, I want to see what the rendered
version looks like as I edit. You could do something like the Obsidian
style too, but I do not know if that is harder." On 2: "I am not sure
what the point is. Is the issue with the page title? Canvas has its own
styling settings right? Like a page has its own styling settings for
font, could we use that instead?" On 3: "Not sure what the point here
is as well. Yes, I like a redesign for the overall look, but does the
table require a redesign?"
He is right on 2, and Claude's drawing missed it: a page already has
its own font (the font registry, eleven built-in faces and custom ones,
chosen from the page's menu), Full Width and Small Text. 2A and 2B are
withdrawn. What is left to propose for pages, not yet agreed: the
page's Default font is pinned to Inter in `fontRegistry.ts`, so pages
did not follow the look; make Default follow the app's interface face
and add Newsreader to the page's font list. 3 is withdrawn: the table
takes the palette and nothing else.
**Settled (2026-11-25):** on the two page-font changes, "I am aligned
with this"; on 3, "No need for taller rows, but don't tags already
automatically get colors, you can verify this" (verified: a new option
of a select or tags column takes the next of nine colours,
`NEW_OPTION_COLORS` in `database/bulkRows.ts`, and is drawn as a pill
by `cellRender.ts`; nothing to do); on 5, "Aligned": a .md file opens
as a page, and Edit shows the source beside the live page; the
Obsidian style is looked at afterwards. The core tools group: chat 1A,
pages' Default font follows the app and Newsreader joins the page font
list, databases unchanged, PDF 4A, Markdown as above, Tools and
Extensions 6B. Nothing of it is built.

**The built-in tools: looked at, no mock-ups drawn (2026-11-25).**
Planner (Today, Tasks, Calendar), Agents (Now, Routines, History, Mind,
in the side panel) and the Dashboard were screenshotted in the look
before drawing anything, after two of the core tools' drawings turned
out to redesign what needed none. Found: Planner and Agents were each
designed on purpose (Planner's calendar from its own research in May)
and sit well in the look; the Dashboard's reimagining is its own entry
below and waits on him ("for now, we focus on home"); Worksheets'
redesign is its own entry above, with its mock-ups drawn 2026-11-15.
Proposed to him: no redesign for this group; the Dashboard's large
numbers take the display face, and nothing else.
His answer (2026-11-25): "I still want you to do planner. Do a view of
what you are proposing vs what's there." The page, to be published
with this entry, shows Today, Tasks and Calendar each as a screenshot
of the app as it is (two seeded events, two captured tasks) beside a
drawing of the proposal in the settled frame. The proposal: the view
switch (shown twice today, in Planner's sidebar and as tabs across the
page), the small month and the calendars list live in Planner's column;
Today gets the front-page title, the captured tasks as plain rows
beside the schedule, events as chips in their calendar's colour; Tasks'
six lists hang under Tasks in the column and the page is one list;
Calendar's days are small sheets with today ringed in ink, as on
Study's Home. No behaviour changes (capture, the Review Queue's day
buttons, drag to create and move, the shortcuts). Not looked at: the
week and day views, a crowded day, the popovers. The page:
https://claude.ai/artifact/BjoGr6AY17wjp7iWF5fFSG . **His answer
(2026-11-25): "I am aligned with all proposals."** Planner's three
views are settled as proposed. Nothing of it is built.

**The extensions: what is there beside what is proposed (2026-11-25).**
The same form as Planner's page, to be published with this entry. Every
extension's main screen was screenshotted first (Budget, Workspace
Graph, Concept Lab, Flashcards' Decks, Stats and Create, Study's
Progress, a unit and a plan). Three views have a proposal:
- *Flashcards, Decks:* the page opens on how many cards are due and
  about how long, with one Study button; each deck a row with its counts
  in words and one thin bar of new, learning and review; the five
  making-and-importing buttons fold into one Add menu; Stats, Make
  Cards and Import sit in Flashcards' column with the decks under them.
- *Flashcards, Stats:* four large numbers with their unit in words
  (reviews today, time today, days in a row, share right), then two bar
  charts (reviews done, cards coming due); Cards by stage leaves the
  page.
- *Study, a plan's tab:* the page for the plan's rules, since Home
  shows and moves the days: the days left as the one large number, the
  three plans as cards, the phases as one strip to the exam, hours a
  day, the three rule buttons; the table of every day leaves the tab
  (Open Days and Home's calendar have it).
Nothing proposed for: Study's Progress and unit tab, Concept Lab,
Workspace Graph (they take the look as they are); Budget (seen only
empty; its own redesign document is from October); Atelier and
Creations (their pass was 2026-11-25). Not looked at: the Browser, and
Flashcards' Import, Browse and Custom Study. The page:
https://claude.ai/artifact/RyEQXyrzBzPunoKHoUaJwV . **His answer
(2026-11-25): "Aligned with all proposed."** The three are settled.

**Everything settled across the four groups, in the order to build it
(pieces 1 and 2 are built; the rest is not; each line is one piece, one
to a session):**
1. *The frame, 1E6.* **Built 2026-11-25, see "The frame as built"
   under this list.** One column in place of the icon rail and the
   sidebar: the open tool named at its head with its own list, the
   tools by name at the foot, then Tools and Extensions and Settings.
   The title bar keeps the menu words, the search button, the three
   panel buttons and the bell. Tabs as wide as their names, with the
   tool's icon. Everything below sits inside it, so it is first.
2. *Each tool's list in the column.* **Built 2026-11-26, see "The
   lists as built" under this list.** Files (open tabs first with a
   live word each, then files: his 2B, which needs a small
   contribution point for the word), Planner (Today, Calendar, Tasks
   with its six lists, the small month, the calendars), Flashcards
   (Decks, Stats, Make Cards, Import, the decks), Study (Home, the
   subjects and units, the plan, Progress).
3. *The window's floating parts:* menus with icons and shortcuts;
   notices as lifted sheets with one pigment dot and one action, and
   the bell's list restyled (4A); the Settings dialog restyled (5B).
   The command palette stays as it is.
4. *Home and Welcome as one page* that opens with the workspace (6A),
   fed through the Home source point by the tools that are on.
5. *Chat (1A):* the answer as reading text with numbered source marks,
   one mono line for thought, source and speed, the question box as
   one sheet.
6. *Pages and files:* a page's Default font follows the app's face and
   Newsreader joins the page font list; a .md file opens as a page,
   and Edit shows the source beside the live page (the Obsidian style
   looked at afterwards).
7. *The PDF viewer (4A):* the page lifted on a darker ground, its
   controls in one pill at the foot. **Built 2026-11-26, item 14 under
   "Done from this order".**
8. *Tools and Extensions (6B):* the list grouped On and Off, each tool
   with its own icon and its switch. **Built 2026-11-26, see item 6
   under "Done from this order".**
9. *Planner's three pages* as proposed (no behaviour changes).
10. *Flashcards' Decks and Stats* as proposed.
11. *Study's plan tab* as the page for the plan's rules.
The Dashboard's large numbers take the display face with whichever of
these touches it. Still open with him, unrelated to the look: his
approval for three acceptance-probe corrections (study-work 2.4 and
5.7; study-walk 1.5 and 1.7; study-usable 6.3 and study-unit 10.7 if
Home is to open with Study's icon), and piece E. A fourth, from the
frame: study-record's `point()` (see "The frame as built").

**The frame as built (2026-11-25, piece 1, on `dev`).** His words for
the session: "Build first, test after. Get to something I can see
quickly. Build it yourself." Built by one hand, the checks after; no
acceptance probe before it and no reviewer agents.

- *The column.* The icon rail is gone from the window's left edge. The
  tools list (still `ActivityBarPart`, with the names its tests and
  probes find: `button.activity-bar-item[data-icon-id]`,
  `data-px-id="activitybar.<id>"`) sits at the foot of the sidebar part
  (`SidebarPart.footSlot`), one 28 px row a tool with its icon and its
  name, the open one in ink. The head names the open tool in the
  display face (44 px, `.sidebar-header-label`), with More Actions
  beside it. Each tool's existing sidebar contents sit between the two,
  unchanged: piece 2 replaces them. The foot never takes more than 55%
  of the column and scrolls inside itself past that. Default width 224.
- *The last rows.* Tools and Extensions (`tools.showInstalled`) and
  Settings (`settings.open`) under the tools, as kit buttons
  (`column.toolsAndExtensions`, `column.settings`).
- *Nothing names a tool.* The rows are the view containers the tools
  that are on contributed; a tool turned off loses its row at once
  (checked on the app). Order, Hide (right-click), drag to reorder and
  badges are the rail's, carried over.
- *Keys and touch.* One Tab stop for the tools (arrows, Home and End
  walk them, Enter or Space opens one, Ctrl+Shift+Up and Down move
  one), then Tools and Extensions, then Settings. The arrows now skip
  rows the user hid. Every row has its name and a focus ring; a finger
  gets 36 px rows.
- *Pressing the open tool again* leaves the column open (on the rail it
  hid the sidebar; in the column it would hide the tools too). The
  title bar's button and Ctrl+B hide and show the whole column.
- *The title bar.* Unchanged but for the bell, which moved from the
  rail's foot to the right of the three area buttons, keeping its id
  (`activitybar.notifications`); its list opens under it.
- *Tabs.* As wide as their names (76 to 240 px), the name at the left,
  the icon before it. A tab shows its editor's own icon, else its file
  type's, else the icon of the tool that opened it
  (`src/editor/toolTabIcons.ts`, fed by the view contributions); an
  editor that named a registry icon when it opened (Tools and
  Extensions did, and no tab showed it) now shows that. Welcome names
  `home`.
- *The command palette* is untouched.
- *Files:* `src/workbench/frame.css` (all of the frame's CSS),
  `src/parts/sidebarPart.ts`, `src/parts/activityBarPart.ts`,
  `src/workbench/layout.ts`, `src/workbench/menuBuilder.ts`,
  `tests/probes/frame-probe.mjs` (25 checks on the real app, and the
  screenshots).

*Left as it was, for him to say:* the right-hand ribbon (the icons for
chat and the other right-side containers) is still an icon strip; the
mock-up drew none. The rows carry each container's own title, so the
pages tool reads "Canvas" and the files tool "Explorer" where the
mock-up wrote "Pages" and "Files"; renaming them is the tools' own.
The status bar is untouched.

*Checked (2026-11-25, in the cloud, on the built app run hidden):*
typecheck; the unit suite (9,924 pass, every ratchet and compliance
test, no baseline changed); `frame-probe.mjs` (25 of 25); the visual
probe on every screen; the keyboard audit on all 118 screens (keys,
names, focus rings, contrast in dark), its dialogs, and the touch and
popup passes on the first screen and its 57 sub-screens; all eight
acceptance probes. The frame's own controls came back with nothing.
What the checks found was compared with the app as it was before the
frame (`01d15be9`, built beside it) and was there already:
- the terminal's input has no focus ring (seen on every screen once
  the bottom panel is open);
- the command palette's rows are not Tab stops (5 counted);
- Atelier's New Tags dialog lets Tab leave it and Escape does not
  close it;
- the visual probe's "window frame: small targets" stands at 16
  against a baseline of 11 (17 before the frame): Open Editors' 22 px
  rows, which piece 2 replaces. "Creations: title size 0 to 1" is its
  front page title from the look pass.
None of these is fixed here (his word for the session: only this
piece).

*Not checked:* the keyboard audit's light-mode contrast pass and its
touch and popup passes beyond the first screen (the full audit takes
more than the 50 minutes it was given and was cut off there; the frame
was seen in light in the screenshots); `touch-drag-probe.mjs`; a
finger's drag to reorder the rows (the rows use the browser's own drag,
as the rail did); a column with more tools than fit (the foot's scroll
is written, not driven); the rest of the e2e specs (of the three files
that find these parts, 8 tests fail the same way before and after the
frame, on parts older work moved; the one test about pressing a tool
was rewritten for the column and passes).

*Changed tests, none an acceptance probe:* `workbenchLayout.test.ts`
(the grid has the whole window width, where it had the width less the
48 px rail); `06-views-shortcuts.spec.ts` (pressing the open tool
leaves the column open).

*For his approval, an acceptance-probe correction the frame makes
necessary (not made):* `study-record-acceptance.mjs`, its `point()`
helper (lines 356 to 360). It scrolls a table cell into view only when
the cell is past the window's edge. With the rail gone the questions
table sits about 20 px further left, so the Times Attempted cell is
inside the window but still cut off by the table, and the click lands
outside it: checks 6.2 to 6.7, 9.2 and 9.4 fail (72 of 72 before the
frame). With `point()` also scrolling when the cell is cut off by its
own scroller, a copy of the probe passed 72 of 72 on the frame; the
copy was deleted and the probe is as it was. The other seven
acceptance probes read as before the frame: the two with corrections
already waiting on him (study-walk 1.5 and 1.7; study-work 2.4 and
5.7, with the checks that follow 5.7) and five that pass.

**The lists as built (2026-11-26, piece 2, on `dev`).** His word after
piece 1: "Continue", so it was built in the same session as the frame
(the house rule is one piece to a session; he can say if that was
wrong). Built by one hand, the checks after.

- *The live word, a new contribution point.* `api.editors.setEditorStatus(editor, word)`
  for a tool's own editors (by the id its pane was given, or by the
  type and instance it opened with), and `EditorInput.setStatus` for
  the app's own. Up to 24 characters that say where an open editor
  stands; `openEditors[].status` carries it. The PDF viewer sets its
  page past the first ("p. 214"); Flashcards sets "24 due" on its tab
  while its list is shown. No other tool sets one yet.
- *Files.* The Explorer's list is Open first, then the files (his 2B;
  it turns round the older order, and the unit test that pinned files
  first now pins Open first). An Open row is 26 px: icon, name, the
  editor's live word in the mono face, an ochre dot while unsaved; the
  close mark takes their place while the row is pointed at, focused or
  touched. The Open section is as tall as its rows, up to two fifths
  of the list (`views/fitSection.ts`: any view can mark its element
  `data-section-fit`), and the tree has the rest; a section sized by
  hand with the sash keeps the size given. The tree is unchanged.
- *Planner.* Today, Calendar, Tasks; under Tasks its six lists
  (Review Queue, Today, This Week, Overdue, All Tasks, Completed),
  each with its live count, each opening Tasks on that list; a small
  month (today ringed; arrows, Page Up and Down, Enter) whose day
  opens the calendar on it; the calendars; Settings. The rows are kit
  buttons that run a new command, `planner.show` (a page, a list, a
  day), so the row lit follows the page whoever asked. The six lists
  have one definition (`plannerTaskFilters.ts`) read by the page and
  the column. The month grid of the kit's date field is now one
  function, and `createSmallMonth` (`ui/dateTimeField.ts`) is the
  second thing built on it.
- *Flashcards.* The strip of five tabs at the head of its sidebar is a
  list of named rows with icons: Decks, Study, Stats, Make Cards,
  Import (Up and Down walk them), with Today and the decks under them.
  "Create" is called Make Cards, on the row and as the page's name.
- *Study.* Its list had Home, the subjects, each one's plan and its
  units. Added: a Progress row under each subject's plan.
- *Files:* `src/built-in/explorer/openEditorsView.ts`,
  `src/views/fitSection.ts`, `src/built-in/planner/plannerSidebar.ts`,
  `plannerTaskFilters.ts`, `plannerColumn.css`, `src/ui/dateTimeField.ts`,
  `ext/flashcards/main.js`, `ext/study/src/50-sidebar.js`,
  `tests/probes/column-lists-probe.mjs`.

*Decided, for him to overrule:* Flashcards keeps a Study row (the
settled list has four rows, but until its Decks page opens on what is
due, piece 10, the row is the way to a session beside Today's button);
Planner's page still has its own Today, Tasks, Calendar tabs, its own
month beside Today and its own list of filters on Tasks, so those are
on screen twice until piece 9 takes them off the page; the files
section is titled by the workspace's name, as before, not "Files";
the Open section has no count beside its name.

*Not built of piece 2:* a live word from the other tools (Study,
Worksheets, pages); the count "Open 5" the mock-up drew.

*Checked (2026-11-26, in the cloud, on the built app run hidden):*
typecheck; the unit suite (9,930 pass, every ratchet, no baseline
changed); `column-lists-probe.mjs` (30 of 30: each list used with the
mouse and the keys) and `frame-probe.mjs` again (25 of 25); the visual
probe on every screen (the frame's small targets fell from 16 to 3,
under the baseline of 11, the Open rows being 26 px; nothing rose but
"Creations: title size", there before); the keyboard audit on Files,
Planner and its three pages, Flashcards and Study (keys, names, focus
rings, contrast, touch, popups: 0 from these lists), and its light-mode
contrast pass on 73 screens, which piece 1 had not reached (0 from the
frame or the lists); all eight acceptance probes (as after piece 1:
five pass, study-walk and study-work fail what waits on him,
study-record fails the eight that wait on its `point()`).
Found by the audit in Atelier, in files neither piece touched, and
left: its New Tags dialog (as under piece 1), and in light the names
under the pictures of its grid at 1.26 to 1 (`.mo-feed-cap-title`).

*Caught by an acceptance probe and put right:* the Open row's close
mark was drawn as an icon, so a row's text became the bare name and
study-record's "choose Big Bank" pressed the row in place of the
dropdown's entry (10.1 to 10.3). The mark is the "×" character again,
hidden from screen readers, and the probe passes those as before.

*Not checked:* Flashcards' "24 due" on its tab and the PDF's page word
on the app (the seed has no deck with cards due and no PDF of more
than one page; the word itself was shown by setting one, and the unit
tests cover the row); a finger on the small month (it is the date
field's grid, whose days are buttons); `touch-drag-probe.mjs`; a Files
list with two editor groups; Planner's column with many calendars.

*Changed tests, none an acceptance probe:* `containerRails.test.ts`
(Open above the files, where it pinned the files above);
`plannerNavState.test.ts` (a pending request carries its day);
`flashcards.test.ts` and `flashcardsBehavior.test.ts` (the rows'
order and Make Cards). New: `fitSection.test.ts`, and a case in
`openEditorsView.test.ts` for the live word and the dot.

**The column restacked: his notes on the frame as built, and mock-ups
(2026-11-26).** His words, spelling corrected: "I have an issue with
the stacking of the primary sidebar. I think the tools down to settings
should show first. We also should add a home row that shows up above
all of these things. This home row essentially shows the same page that
gets shown when you hit the Parallx logo." "Underneath the first
section, I think we need to move open editors out of explorer, so they
become a permanent fixture in primary sidebar. They really are an easy
navigational point, and they show all open editors and should not be
limited to just the explorer view." "The name of the extension you are
on, and the sidebar view for that, is then what gets set. I would make
the name smaller than it is now, because the current size looks out of
place and makes it seem like that is the name of the app." "I could
also see a world where tools and extensions, and settings stay fixed
at the bottom. Mock it up for me and we can iterate."
The page: https://claude.ai/artifact/5CUGBe5wsdRH9eLdFa1DfR (one
window that redraws for the letters pressed). Three choices, Claude's
picks marked, none his yet:
- *1 Stacking:* 1A everything in one run (Home, tools, Tools and
  Extensions, Settings, then Open, then the tool's name and list), 1B
  the same with Tools and Extensions and Settings pinned at the foot,
  or 1C 1B with the tools foldable to one strip of icons.
- *2 The tool's name:* 2A a section label like "Open", 2B the display
  face at 16 px, or 2C no name (the lit tool row says it).
- *3 What Home does:* 3A it opens the Home tab and the column stays as
  it was, or 3B Home lights as a place and the tool list steps away.
Claude's picks: 1B 2A 3A. Drawn the same in every option: Open leaves
the Explorer and is one fixture for every tool, as tall as its tabs up
to six rows, folding by its label, with its count. They rest on his
notes, the built app's measured heights (the column is 848 px in a
900 px window; Home and eight tools take 252) and judgment; no other
product was read.
**His picks (2026-11-26, a screenshot of the page's bar): 1B 2A 3A**,
"Let's try this, I will check."

**The column restacked, as built (2026-11-26, on `dev`).** Top to
bottom: a grip, Home, the tools that are on, Open, the open tool's
name as a small label with More Actions, its list, and pinned at the
foot Tools and Extensions and Settings.
- *Home* (`column.home`) runs `home.open`, as the mark in the title bar
  does, and leaves the lit tool and its list as they were (3A).
- *Open* is the column's own (`workbench/columnChrome.ts`;
  `openEditorsView.ts` moved from the Explorer to `src/workbench/`).
  Every open editor, whatever tool is showing; six rows at most, then
  it scrolls, keeping the tab in front in view; its label folds it
  (`workbench.action.toggleOpenEditors`, View: Fold Open Editors, kept
  with the workspace) and carries the count. Its rows are a vertical
  tab list (`role="tab"`), as the strip over the editor is. The
  Explorer's list is the file tree alone, and the fitted section made
  for it in piece 2 (`views/fitSection.ts`) is removed with its one
  user.
- *The tool's name* is 12 px in the interface face, like "Open" (2A).
- *The grip.* His report the same day: "the primary sidebar cannot be
  moved." The move still worked, but only by the name strip, which the
  restack had put in the middle of the column; the top had nothing to
  hold. A 10 px grip at the column's top edge now moves it too (a short
  bar shows while the column is pointed at, focused in or touched), and
  answers a right-click with the placement menu. `frame-probe.mjs`
  drags the column by it to the right edge and back.
- `tests/unit/raw-dom-baseline.json`: the entry for
  `openEditorsView.ts` follows the file to its new path, its count
  (12) unchanged. No other baseline changed.
- Checks changed because what they checked is gone, none to get a
  pass: `containerRails.test.ts` pinned the order of the Explorer's
  two views with two assertions; the Explorer has one view now, and
  one assertion says exactly that. `column-lists-probe.mjs` (written
  in piece 2, not an acceptance probe) lost its checks that the
  Explorer's Open section is named, fitted to its rows and over the
  tree; in their place it checks Open in the column, the same rows
  under three tools' lists, and that the Explorer is the tree alone,
  and `frame-probe.mjs` holds Open to six rows.

*Checked:* typecheck; the unit suite (9,925); `frame-probe.mjs` and
`column-lists-probe.mjs` rewritten for the new order, both with no
problem on the app; the eight acceptance probes. *Not run since the
restack:* the keyboard audit, the visual probe, the touch-drag probe,
the e2e specs.

*What the acceptance probes say after the restack.* Five pass.
study-work reads as before (run alone; beside another probe its clock
checks fail, which is the machine, not the app). study-progress first
failed five checks because it presses a quick-pick entry found by
`[role="option"]` anywhere in the window and the Open rows, now always
on screen, were options too; as tabs they are not, and it passes.
Two have new failures that are the shorter tool list (about 300 px,
where it had the whole column) and are for him to rule on, with the
`point()` correction already waiting:
- study-record 7.3 to 7.5: the session's row in Study's list is below
  the fold; the probe does not scroll the list and falls back to Quick
  Open, which does not find it. (Seen in its screenshot.)
- study-walk 0.9 and 9.3: a finger on a unit row's More Actions opens
  no menu. Not looked into further; likely the same.
The cost is real for a person too: Study's list (subjects with a bar
a unit, Materials, Review, Question banks, sessions) is a long list in
a short box.

**His next proposal: every part of the column its own movable box
(2026-11-26).** His words, spelling corrected: "We should view each
component of the sidebar separately." "We will do it in phases so it
is simple to lay out the logic. First, you have this first box, [the
one that] lists the extensions that are present or enabled in the
workspace. A user should be able to hover at the top of the box, click
and drag to move the whole box of all extensions. Second, within the
box, if a user hovers on an extension and moves it within the box,
this should reorder the list. Third, if a user hovers, clicks and
drags an extension outside of that individual box, this should
actually move it. Hypothetically, a user could allow sidebar views for
two separate extensions to be shown at the same time, if they drag out
of the box. The second phase is the open editors phase. This one we
don't care about within the box, we just care about the box itself.
This means that a user can click and drag it somewhere else. Then you
have the view of whatever extension is selected in the extensions box.
Then at the bottom you have settings and tools and extensions. Another
box that can be moved around. What this means is that it will make our
frame highly modular and customizable, so that I do not have to keep
asking you to mock up a new view."
What the app has already, read from the code (not driven on the app
since the restack): the layout is one grid of movable views
(`layout.ts`, `partDrag.ts`), and anything can be added to it as a
floating view; a tool's row already reorders by drag and by
Ctrl+Shift+Up and Down; a tool's row dragged out of the list already
carries its container, and dropped in the grid it becomes a box of its
own beside whatever is there (`containerBox.ts`), which is "two tools'
views at once". What is missing is only that the tools list, Open and
the two foot rows are slots of the sidebar part and not views of the
grid. A proposed order, not agreed: (1) the tools list as its own grid
view with a grip, the default layout stacking it over the others, and
his three drags checked on the app; (2) Open the same; (3) the foot
rows the same, and the sidebar part left holding only the open tool's
name and list; each saved and restored with the workspace's layout,
each put back by Reset Layout. To settle with him first: what the
title bar's left button hides once the boxes can be apart; whether a
box can be closed and where it comes back from; how a box is moved by
keys and by touch (the parts have a placement menu today).

**His answers, and the first step built (2026-11-26).** His words,
spelling corrected. On what the left button hides: "it hides that
whole panel. Like it currently does. The idea is not to get rid of the
idea of a primary sidebar, it's to modularize what's in it; whatever
sits within the primary sidebar is what gets hidden or unhidden." On
closing a box: "No it can't be closed. In the current system it can't,
so we shouldn't invent logic for it." On moving: "touch is easy, touch,
hold, move, place. Same logic as any other move we have." "You could
have each box have these three dots, but only have them appear when
someone hovers over that section, then that can be used like we
already have items that have options to be moved to certain places."
"We can always restore things to their original place or default
place." "Make sure you are understanding the overall objective so you
don't overcomplicate. The idea is to have modularity." And a fault he
found the same hour: dragging a tool within the list, "there are two
systems clashing" (the layout's dock zone lit over the list).
So the primary sidebar stays one part, hidden and shown as one; what
changed is that its sections can be put in another order inside it.
Built:
- *The clash.* A tool dragged over a tools list is that list's
  business; the layout's drop zones step aside there (`partDrag.ts`).
  Driven on the app: a row dragged within the list reorders it with no
  zone shown, and a row dragged out to the editor's side becomes its
  own box beside the editor, with the first tool's list still showing
  (his "two tools at once"; this was already in the app).
- *Sections that move.* The tools, Open and the two foot rows each
  show, while pointed at, focused in or touched, a grip and three dots
  at their top right. The grip is dragged to another place in the
  column (a line shows where it would land). The dots open Move Up,
  Move Down and Restore Default Places, which is how the keys do it.
  The open tool's list keeps its own header and moves as the others
  move round it. The order is the sidebar part's
  (`SidebarPart.sectionOrder`), kept with the workspace's layout, and
  View: Restore Sidebar Sections puts all four back. Nothing can be
  closed.
- `frame-probe.mjs` drives all of it on the app (46 checks, no
  problem): the reorder with no clash, a section dragged by its grip,
  the menu by keys, the restore, the column moved by its top.
**His reply, and what changed (2026-11-26).** His words, spelling
corrected: "why is that not built yet? also, why do we need two
different ways of dragging? Like why do we have a handle, why can't we
just drag the window physically from the top like we had before? It is
more intuitive and less clunky than adding a new icon that shows on
hover."
- *One way to drag.* The hover grip icon is gone, and so is the thin
  grip that had been put at the sidebar's top. A section (the tools,
  Open, the two foot rows) is taken hold of itself: by its own top, or
  anywhere in it that is not itself something dragged (a tool's row
  still reorders in its list). The open tool's name strip moves the
  whole sidebar with everything in it, as it did before the frame.
- *Out of the sidebar.* A section dropped outside the sidebar becomes
  a box of its own there, through the pipeline a tool's box already
  uses (`containerBox.ts`, under `section:<name>`;
  `workbench/columnSections.ts`). Its box has the box's usual header
  and menu, with Return To Sidebar; dropped back on the sidebar it
  returns to its place in the order. Hiding the sidebar hides what is
  in it and leaves a box that left it. A restart keeps each section
  where it was put.
- *The three dots* stay, on a section while it is pointed at, focused
  in or touched: Move Up, Move Down, Move To Left, Right or Bottom
  Edge, Restore Default Places (or Return To Sidebar, from a box).
  That is the keyboard's way.
- Driven on the app by `frame-probe.mjs` (no problem): Open taken by
  its label to another place in the sidebar, then out beside the
  editor as a box that still opens its tabs, the sidebar hidden and
  shown around it, Restore bringing it back, the whole sidebar moved
  by the name strip. Seen once by hand-written script and not kept as
  a check: the tools section moved by its top edge, and both places
  kept across a restart.
*Not checked:* a finger on any of these drags (they use the browser's
own drag, as every other move in the app does); the keyboard audit
and the visual probe since the restack; the two foot rows in a box.
One thing a person will meet: dragging a row of Open, or a foot row,
moves its whole section, since those rows are not themselves dragged.

**His next reply, and the rule made one (2026-11-26).** His words,
spelling corrected: "there is inconsistency. Why does dragging the
explorer section move the whole sidebar, not just that viewable
section. Really think about the system. There are inconsistencies
everywhere." He was right: the open tool's list was the one section
whose top moved something else. Now all four sections follow one rule:
taken hold of by its top, a section moves; inside the sidebar it takes
the place it is dropped on, outside it becomes a box of its own.
- The list's name strip moves the list. Dropped outside the sidebar it
  leaves as its tool's own box (the box that tool's row dragged out of
  the tools has always made), and the sidebar shows another tool's
  list in its place.
- The sidebar as a whole has no grip. It is moved from any section's
  menu, Whole Sidebar, Move To Left, Right or Bottom Edge (the command
  Move Part to Edge, which was there).
- The list's menu is its More Actions, which gains Move This Section…
  and opens the same menu the other three sections' dots open.
- `frame-probe.mjs` drives it: the name strip dropped over the tools
  makes the list the first section and the sidebar does not move; the
  strip dropped beside the editor makes the tool's own box; the whole
  sidebar goes right and back by the command the menu runs.
*What is still not one rule, for him to say:* a tool's row reorders in
its list, while a row of Open or a foot row moves its whole section
(they have no order of their own to change); the list's menu is
reached through More Actions, the others' through dots that show on
hover; the right-hand side (chat) is one box and still moves by its
header as a whole.

**His reply on the dots, and what changed (2026-11-30).** His words,
spelling corrected: "There is inconsistency in the sidebar. The three
dots that show on hover do not need their own border and background,
they should show up as part of the selected item (highlighted item),
the way they show up now is weird and out of place. Also the three
dots in the main section of the sidebar that shows all the time, which
is not the behavior I asked for. Please revise."
- *In the row, not in a box.* A section's dots no longer sit in a
  corner with a fill and border of their own. They have no fill, no
  border and no shadow, and sit at the right end of a row: in the tools
  and the foot, the row pointed at or focused; in Open, always its
  label row (its tab rows carry their own close). On a row lit by the
  pointer or the keys they take that row's ink, on the open tool's row
  its lit colour, elsewhere a muted grey. While the dots are pointed
  at, focused or their menu is open, their row stays lit. A tool row's
  count is hidden while the dots sit on it. The place follows a
  scrolled section and a resize (`seatDotsOnRow`,
  `src/workbench/columnChrome.ts`; the look in
  `src/workbench/frame.css`).
- *The open tool's dots show only on hover.* The dots on the open
  tool's name strip were shown all the time. Now they show while that
  section (the strip or its list) is pointed at, focused in or touched,
  as the other sections' dots do.
- *While a menu is open.* Every section's dots, and the name strip's,
  stay shown while their menu is open and say so to a screen reader
  (`aria-expanded`); before, they faded under their own menu.
- *Focus.* Focused by keys, the dots show the kit's ring; on the lit
  row the ring and outline are drawn in the row's ink (the accent ring
  measured 2.25:1 on Home's lit fill in dark, on a stand-in page).
- How it was checked. The acceptance probe written before the build
  from his words (`tests/probes/sidebar-dots-acceptance.mjs`, not
  edited since its commit) failed 79 of 163 on the app before.
  A correctness and an access review that did not see the build found
  nine things; the skeptic reproduced eight on a stand-in page built
  from the first build (one by reading only). Seven were fixed in
  code; the fixes for scroll, resize, stale ink, the ring's contrast
  and the hidden count were read, not seen on the app. A claim check
  of this record then found the dots muted on a hovered row and
  fading under an open menu; both fixed, and seen fixed on the app by
  a one-off script (not kept as a check).
- On the last build (`4d0d9eac`): the acceptance probe passes 163 of
  163; `frame-probe` no problem; `touch-drag-probe` all ok;
  `visual-consistency-probe` nothing risen against the baseline; the
  keyboard audit's touch pass, all 162 screens, nothing dead. On the
  build before it (`d6efcea5`, which lacks only the hovered-row ink
  and the open-menu fix) the audit's 162 screens by keys found
  nothing; a second run started on that build (the app was rebuilt
  while it ran) found nothing in the popups of all 162 screens or in
  the dialogs, and in its light pass only the two Budget screens
  below. `column-lists-probe` fails the same
  six Planner and Flashcards checks on the build before this change
  as after it. Typecheck and the unit suite pass.
*Not checked or left:* the light pass's two Budget screens (amounts in
Cash Flow at 2.54:1, a chip in Accounts at 4.50:1) are Budget's own,
not the sidebar's, and are left. On touch, the dots sit on the row
last touched: a tap at the right end of that row opens the section's
menu instead of the row, and that tool row's count stays hidden while
touch is the input (read in code, not seen).
