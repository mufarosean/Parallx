# Done from this order (2026-11-26)

**Item 4, the checks owed since the sidebar was restacked. Done.**
- *The full keyboard audit* (427 screens and sub-screens, the dialogs,
  the touch, popup and light-contrast passes; 65 minutes): nothing from
  the sidebar. Its totals: not focusable 11, every other count 0, and
  48 "stuck dialogs". The 11 were the command palette's rows (10, the
  same 5 on its two screens) and one control of Atelier's Colour Study
  (the wheel's "Screen" choice, on two of its screens), which read 0
  when that screen was audited again alone and is left as a run that
  differed. The palette's rows and the stuck dialogs were real faults
  of the app, older than the restack; they are item 5.
- *The visual probe:* nothing rose but "Creations: title size 0 to 1",
  there before. The window frame's small targets stand at 1 (the tab
  strip's scroll button) against a baseline of 11.
- *The touch-drag probe:* one failure, and a real one: a finger could
  not resize a Dashboard widget by its edge. The widget clips at its
  border and each edge handle was centred on that border, so the outer
  half of every handle was cut off and a press on its centre landed on
  the border. The handles now lie inside the edge (`dashboard.css`);
  the mark shown on hover is the outer 4 px, as it was drawn. Not from
  the restack: the geometry was the same before it, and which side of
  the border the press fell on turned on a fraction of a pixel.
- *A finger on the new drags:* three checks added to
  `touch-drag-probe.mjs` (14 of 14 now): a tool's row, held then moved,
  to another place in the tools; Open taken by its label to under the
  foot rows; Open taken out of the sidebar into a box of its own, and
  Restore Sidebar Sections after.
- *Not run:* the e2e specs.

**Item 5, the palette's rows the audit could not reach. Done: the
fault was in the app, three of them, and the audit was right.**
- *The palette did not keep its highlighted row in view.* It shows ten
  rows of fifteen; Arrow Down past the tenth moved the highlight under
  the fold with the list standing still. The audit counts a row it
  cannot see as not reached, which is where its 5 came from. The list
  now scrolls to the highlighted row.
- *With the pointer resting over the list the arrows jumped back.* Once
  the list scrolled, the row that slid under a still pointer took the
  highlight (11, then 6 again). Only a pointer that itself moved chooses
  a row now.
- *A dialog could lose the keyboard.* The audit's "stuck dialogs" (48:
  Settings 44, the palette 4): with the focus fallen to the window,
  Escape closed nothing and Tab walked the page behind. A person got
  there by one mouse press on a section in Settings' list (the list is
  redrawn, and the pressed entry with it), or by a press on plain words
  in the palette. Fixed in one place for every dialog built on the
  overlay, and for the palette (`keysBackToModal`, `ui/dom.ts`): a key
  pressed while a dialog is in front and nothing has the focus goes
  back into it, and Escape closes it. Settings also keeps the focus on
  the section pressed, and the palette puts the focus back when late
  results redraw a focused row.
- *Checked:* `tests/probes/dialog-keys-probe.mjs` (new, 19 of 19: the
  arrows with the pointer away and resting over the list, each row in
  view, Tab and Escape from the window in the palette and in Settings);
  the keyboard audit on the palette's two screens and Settings and its
  34 sub-screens (not focusable 0, stuck dialogs 0, every count 0).
  The audit itself is unchanged.

**Item 6, the look's piece 8: Tools and Extensions as one list grouped
On and Off (his 6B). Done.**
- *What was there:* the list was already grouped (Enabled, Disabled)
  and already drew each tool's own icon; the mock-up's "one icon for
  all" was an older state. Missing were the title, the group names, what
  a tool adds, and the switch: a tool was turned off by a Disable button
  that showed only on hover.
- *Built:* the page has its title in the display face (the kit's page
  header); the groups read "On, 19" and "Off, 9" in the mono face and
  still fold on a press; each row is the tool's icon, its name, one line
  of description (the whole of it on hover), what it adds counted from
  its manifest in the mono face ("18 commands · 1 view · 5 settings"),
  and a kit switch. A tool the app requires has no switch, as it had no
  button. The switch is named for a screen reader ("Planner: on"), is a
  Tab stop with a focus ring, and its press does not open the tool's
  page. `toolFacts.ts` holds the icon and the count.
- *Differs from the drawing, for him to overrule:* the mock-up counted
  "widgets" and "pages"; a manifest lists commands, views and settings,
  so those are what is counted. The column's list for this page
  (Installed, On, Off with counts) is not built: Tools and Extensions
  is a tab, not a tool with a sidebar list, and the search field's
  `@enabled` and `@disabled` already filter.
- *Checked:* `tests/probes/tools-list-probe.mjs` (new, 18 of 18 on the
  built app: a tool turned off with the mouse and on with Space, read
  back from the app's own services; its row leaves the sidebar's tools
  at once); the visual probe (this screen: clipped 1 and no header 1
  before, nothing found now); the keyboard audit on it (every count 0);
  typecheck; the unit suite.

**Item 7, the look's piece 6, first half: a page's Default font follows
the app's face, and Newsreader is in the page font list. Done.**
- *What was there:* `fontRegistry.ts` pinned Default to Inter, so every
  page stayed in Inter under the new look. Eleven built-in faces, none
  of them the app's own.
- *Built:* Default is the app's interface face by its variable
  (`pageFontCss`), so a page follows the app's font at once when
  Appearance changes it, and falls to Hanken Grotesk, then Inter.
  Newsreader is second in the page's Font menu. Every other id and
  stack is as it was, so no page changes but those on Default.
- *Export, which the item did not name but would have broken:* a
  printed page has none of the app's styles, so a page in Newsreader
  would have printed in Georgia. The print document now carries the
  bundled faces its stack names, from the app's own font files
  (`bundledFontFaceCss`, `printHtml.ts`); Default prints in the app's
  face as it stands when exported.
- *Checked:* `tests/probes/look-details-probe.mjs` part A on the built
  app (a page on Default is in Hanken Grotesk; it changes with the
  app's face without being reopened; Newsreader chosen from the page's
  own menu draws the page in it; a new page is still on Default);
  `pageFonts.test.ts` (7, the list, the fallback and the export's
  rules); the keyboard audit on a page (0); the screenshots.
- *Not checked:* an exported PDF opened and looked at (the rules are in
  the document; the file was not printed here). The app's face was
  changed by setting the one variable Appearance sets, not through the
  Appearance panel.

**Item 8, the Dashboard's large numbers in the display face. Done.**
- *What was there:* four large numbers in the Dashboard's own widgets,
  all in the interface face at weight 600 or 700: the clock's time
  (36 px), the countdown's figures (30), the timer's face (52), the
  year's counts (22).
- *Built:* the four take the display face at weight 500, the sizes as
  they were, with figures of one width so a running clock or timer
  does not shift as its digits change.
- *Left:* the countdown's "done" words (28 px) are words, not a number,
  and stay. Widgets other tools add are theirs.
- *Checked:* `look-details-probe.mjs` part B on the built app (the
  timer's face is Newsreader at 500; "11:11", "00:00" and "88:88" take
  the same room); the screenshot; the visual probe (the Dashboard's
  counts did not move); the keyboard audit on the Dashboard (0). Of
  the four, the seeded Dashboard shows only the timer; the other three
  share its rule and were not on screen.

**Item 9, a live word from more tools in Open: Study's session and
Worksheets' quiz. Done.**
(First committed built but not driven; driven on the built app the same
day, which found two faults of the app's own, fixed here.)
- *What was there:* the point from piece 2 (`api.editors.setEditorStatus`),
  used by the PDF viewer and Flashcards and by nothing else.
- *Built:* a Study session's tab says how far it is ("3 of 12", the
  answered of the draw) and says nothing once the session is finished.
  A Worksheets quiz's tab says the problem it is on ("4 of 12") and says
  nothing on its summary or once the quiz is completed. Each tool speaks
  for its own tab through the point; the core names neither.
- *Driven on the built app.* The record first said no probe could seed
  a session or a quiz. That was wrong: `tests/probes/study-app-probe.mjs`
  runs whole sessions on a scripted model and
  `tests/probes/worksheet-screens-probe.mjs` seeds a problem bank. Both
  now read the row under Open: Study's row says "0 of 20", then "1 of
  20" after one answer, nothing at the results, and "0 of 20" for the
  new draw after Refresh; the quiz's row says "2 of 6", follows a move
  to another problem, and says nothing on the summary (7 checks, all
  pass; `worksheet-screens-probe.mjs` had no checks before, only
  screenshots, and 16 of its 28 screenshots used to time out: they come
  out now).
- *Found by driving it, a fault of the app's (fixed):* a tab's row under
  Open could go deaf. The editor service kept one listener for a tab's
  name and live word per editor id, and dropped it when any tab with
  that id closed. A Study session shown beside its source (Show Source
  opens the PDF in a second group, where the PDF was already open in
  the first) left the session's row saying "8 of 20" beside a draw
  nobody had answered, until something else redrew the list. The
  listeners are kept by the editor itself now, and dropped only when no
  group holds it (`editorService.ts`; three unit tests in
  `openEditorsNonFile.test.ts`, two of which fail on the old code). This
  was true of every tab's name, dirty mark and live word, not Study's
  alone.
- *Found by driving it, a second fault (fixed):* once in four runs the
  page said "flashcards.side.today.study is registered twice". The
  Flashcards sidebar waited for a count in the middle of drawing its
  Today panel, so a second refresh that began meanwhile drew a second
  panel beside the first. Everything is read before the drawing starts
  now, and only the newest refresh draws (`ext/flashcards/main.js`). The
  unit test added for it passes on the old code too (the test's reads
  answer at once), and says so; the probe is what fails on a page error.
- *Not built:* a word from pages. "Worksheets' paper" was read as the
  quiz in progress; if he meant a sheet file's own tab, that is not
  done.

**Item 10, text arrows elsewhere. Some were left; they are fixed, and
the entry is closed but for one mark.**
- *Found left* (triangle characters drawn as text): the kit's dropdown,
  chat's tool-result caret, its Sources Considered toggle, its context
  button and its token bar, the tool page's sections, AI Settings' tool
  groups, a page property's type picker and its calendar's two month
  buttons, and Workspace Graph's History and community rows.
- *Fixed:* each is the app's chevron icon from the icon registry (an
  extension asks for it through `api.icons`). The calendar's two
  buttons, which had only a triangle for a name, are named Previous
  Month and Next Month.
- *Checked:* `tests/probes/look-details-probe.mjs` part C on the built
  app: no triangle character is drawn as text (in an element or by its
  stylesheet) on the Dashboard, Settings, AI Settings' tools, a tool's
  page, the seeded chat and its timing view, a database, a page and
  Workspace Graph; the dropdown's, the tool groups' and the tool page's
  marks are icons. The keyboard audit on those screens (0). The whole
  probe is 13 of 13.
- *Not seen on screen:* chat's tool-result caret and token bar rows,
  the property type picker and the calendar (none is open on the seeded
  screens); they were changed and typechecked.
- *One mark left, for piece 3:* a menu's submenu mark is the character
  "❯" (seen on the page's menu beside Font and Export). Piece 3 redraws
  the menus with icons and shortcuts, so it goes there.

**Item 11, the look's piece 11: Study's plan tab as the page for the
plan's rules. The part that adds is built; the part that takes away
waits on him, because an acceptance probe reads what it would remove.**
- *What was there:* the tab as its header says: the name, four Open
  buttons, the three plans as cards, hours per day, the phases as a
  list, then every day as a table by week.
- *Built:* the days left are the one large number of the page, in the
  display face at the title's right (the line under the title no
  longer says them a second time). Under the three plans, the phases
  as one strip from the start to the exam: each piece as wide as its
  share of the days, the one today is in filled, one whose work does
  not fit edged in the danger colour with "needs 60 h, has 33 h" in it.
  A piece is a button, named for a screen reader with its kind, dates,
  days and hours; a press, or Enter, goes to that phase's facts in the
  list below. Each piece leads with its kind as an icon (a book for
  Study, a moon for Rest, a turning arrow for Catch-up, a sun for
  Holiday), so a piece too narrow for its name still says what it is.
  The press is the command Open Plan with a phase, not a handler of the
  tab's own (two ratchets, missed when this was first committed and put
  right in the next commit: a kit button's local handler, and a button
  of words with no icon).
- *Not built, and why:* the drawing takes the table of every day off
  the tab, turns the list of phases into the strip alone, and replaces
  the four Open buttons with Week, Phases, Dates and Goal.
  `study-plan-acceptance.mjs` reads exactly those: the table (2.6, 2.7,
  2.9, 2.12, 2.13, 3.1 to 3.9, 4.2 to 4.8, 7.8), the list's rows (2.8,
  5.1 to 5.5) and the four buttons by name (2.10). Built as drawn, about
  thirty of its 92 checks fail. So the strip stands over the list for
  now, and both are on the tab.
- **For him:** may the plan's acceptance probe follow the drawing (read
  the days from Open Days or Home's calendar, the phases from the strip
  and a press on a piece, and the buttons by their new names)? With
  that yes, the table, the list and the four buttons leave the tab.
- *Differs from the drawing:* the strip's part is named "To the exam,
  by phase", not "Phases to the exam": the acceptance probe finds the
  list by a part whose name begins "Phases", and found the strip
  instead (seven checks failed until the name changed; the probe was
  not touched). A piece is one line at a control height (32 px), the
  facts beside the name, where the drawing had two lines: the visual
  probe holds a button to the app's control heights. The cards'
  numbers are still the interface face (they are the kit's segmented
  cards; the drawing has them in the display face).
- *Checked:* `tests/probes/study-plan-tab-probe.mjs` (new, 13 of 13 on
  the built app, mouse and keys); `study-plan-acceptance.mjs` (92 of
  92); the keyboard audit on the plan tab and the New Plan sheet (0);
  the visual probe on Study's four screens (nothing found); Study's
  unit tests; the screenshot.

**Item 12, the look's piece 10: Flashcards' Decks and Stats. Done; its
Study row is still his to settle.**
- *What was there:* Decks was titled "Decks", with three small counts
  beside Study and Custom Study, a row of five buttons (New Deck, New
  Custom Deck, Generate Cards, Import Cards, Exam Dates) and a table of
  decks with three number columns. Stats had ten numbers of one size,
  four of them "Cards by stage", and two charts.
- *Decks, built:* the page's title is the day's work ("30 cards due
  today", or "Nothing due right now") in the display face, with the
  decks and cards counted in the mono face over it and the split in
  words under it ("About 15 min. 3 new, 6 learning, 21 to review."; the
  minutes come from his own pace over the last 30 days and are left
  out until 20 answers have been timed). At its right: Stats, Custom
  Study…, one Add menu holding the five making-and-importing actions,
  and the one primary button, Study N Cards. Each deck is a row: its
  name, its counts in words in the colours they have everywhere in the
  tool, one thin bar of new, learning and review (named for a screen
  reader), and Study with the number due. The bar's colours are named
  under the list. An empty shelf keeps "Decks" and its three ways to a
  first deck in the open.
- *Stats, built:* the title, then four numbers in the display face,
  each with its unit in words (reviews today, minutes today, days in a
  row, share right over 30 days), then the two bar charts with their
  totals, reviews done in the success colour and cards coming due in
  the accent. Cards by stage is off the page (each deck's row on Decks
  has it). The answer mix and the table by deck stay below.
- *Differs from the drawing:* a Stats button stays in the masthead (the
  drawing has none: the page must not be a dead end when the sidebar
  shows another tool's list). Custom decks keep their own three-number
  rows.
- **For him (his item 2):** the sidebar still has its Study row. The
  reason it was kept (the Decks page did not open on what is due) is
  gone; dropping it changes one unit test and one probe, and is a line.
- *Changed tests, none an acceptance probe:* `flashcardsBehavior.test.ts`
  held the Decks page's heading to the word "Decks" in three places;
  the heading is the day's work now, and the test holds it to that, to
  the line under it and to the four buttons of the masthead.
- *Checked:* `tests/probes/flashcards-pages-probe.mjs` (new, 15 of 15
  on the built app, on a deck made through Flashcards' own command);
  the keyboard audit on Flashcards (0); the visual probe (nothing
  rose; "no kit header" on its front page was there before); typecheck
  and the unit suite (9,933); the screenshots.
- *Not seen:* the page with learning and review cards due (the probe's
  deck has three new cards), the minutes line, a long list of decks.

**Item 13, the look's piece 9: Planner's three pages. Done, as drawn.**
(First committed with only the doubles taken off the page; finished the
same day after his word that a piece is finished or not started.)
- *Today:* the date is the front-page title with New Event beside it;
  the capture field is one lifted sheet across the page with a plus
  and its Enter key; the schedule's hours are in the mono face with
  the day's all-day events on the Schedule line; at the right, plain
  sections with a count each: To review (each task with Today,
  Tomorrow, Next Week), Due today, and Overdue when there is any. No
  cards, no month, no tabs.
- *Tasks:* the page is the chosen list, titled with its name, one line
  under it, New Task at its right. The Review Queue stands on a soft
  band of the warning colour; every other task is a row of 36 px on a
  hairline with its day in the mono face.
- *Calendar:* the month is the title in the display face; then the
  arrows, Today, one switch for Month, Week and Day (it was a menu
  behind a button), and New Event. Each day is its own small sheet with
  a gap round it; today is ringed in ink and says "Today 26"; days of
  other months step back; an event is a soft chip in its calendar's
  colour, with its time in front when it has one.
- *Not changed:* capture, the day buttons, drag to create and move,
  the shortcuts, the week and day views' own grids.
- *Checks changed because what they pressed is gone, none an acceptance
  probe:* `column-lists-probe`, `touch-drag-probe`,
  `ui-screenshot-probe`, `planner-probe` (they changed page by a page
  tab; they run Planner: Show), `scene-probe` (it listed the tab ids),
  and the keyboard audit names Tasks and Calendar as screens.
- *Checked:* `tests/probes/planner-pages-probe.mjs` (21 of 21 on the
  built app: each page read back, by mouse and keys, a task given a day
  from the queue); the keyboard audit on the three pages and New Task,
  dark and light, with touch (0); the visual probe on Planner (nothing
  found); `column-lists-probe` (no problem); the touch-drag probe (a
  planner event moved by finger in the new month); typecheck; the unit
  suite; the screenshots of all three.
- *One cost he agreed to:* with another tool's list in the sidebar,
  Planner's pages are chosen by the command or by two presses.

**Item 14, the look's piece 7: the PDF viewer (his 4A). Done.**
- *What was there:* a row of small controls across the top of the
  pane, and the page on the same ground as the rest of the app.
- *Built:* the ground is the window's recessed tone (`--px-window`), so
  the sheet stands off it with a deeper shadow; the page itself stays
  white, as its author made it. The controls are one pill floating at
  the foot of the pane, centred. They are still first in the pane's
  order, so Tab comes to them before the page. The last page scrolls
  clear of the pill; in a pane narrower than the pill, the pill scrolls
  inside itself and never passes the pane. Styles only
  (`pdf/pdfPill.css`); no control or behaviour changed.
- *Checked:* `tests/probes/pdf-viewer-probe.mjs` (new, 10 of 10 on the
  built app: the pill at the foot and centred, every control inside the
  pane, the ground darker than the paper in dark and in light, a focus
  ring by Tab, the zoom menu whole inside the window, Find clear of the
  pill, the end of the document clear of it, a 620 px window); the
  keyboard audit on the PDF and its reading view (0); typecheck; the
  ratchets; the screenshots.
- *Seen and left:* a menu opened from the pill opens upward over the
  pill's other controls (it has no room below). The outline and reading
  panels were not looked at with the pill.
- *Not checked:* a long PDF; a PDF beside a Study session (the pill is
  then centred in its own half).

**Item 15, the look's piece 3: menus, notices and the Settings dialog.
Done.**
(First committed without icons on the menu bar's entries; finished the
same day.)
- *What was there:* a menu was a square-cornered box of flush rows,
  its submenu mark the character "❯". A notice was already a lifted
  rounded sheet, with its kind as an icon in a tinted tile; the bell's
  list drew the same icons. Settings was already a wide rounded sheet
  (980 px) with its title in the display face: his 5B asks no more of
  it, and nothing was changed there.
- *Menus, built:* every menu (the menu bar's, context menus, a tool's)
  is a rounded sheet lifted off the window, its rows inset, rounded
  and at least 28 px, shortcuts in the mono face, a submenu marked by
  the chevron icon. This closes the one mark item 10 left.
- *Notices, built:* a notice's kind is one pigment dot (the success
  colour for done or told, the warning colour for a heads-up, the
  danger colour for failed); the bell's list draws the same dot and
  its time in the mono face.
- *Icons on the menu bar's entries, built:* every entry of File, Edit,
  View, Tools and Help has an icon in front of its words (47 entries,
  no two alike within a menu). An area toggle takes the icon of its
  title-bar button; Settings and Tools and Extensions take the icons of
  their rows at the sidebar's foot; a tool that puts itself in Tools
  takes the icon of its own sidebar row, read from its manifest, so the
  core names no tool (one with no icon gets the mark for any tool).
  The icons are Claude's choice from the registry, his to change:
  the table is in `src/workbench/menuBuilder.ts`.
- *Left as it is:* "at most one action" on a notice is the caller's:
  nothing enforces it.
- *Decided, for him to overrule:* a plain "information" notice takes
  the success colour (the drawing's "viridian done"); the app has no
  separate kind for "done".
- *Seen and left:* notices stack at the window's bottom left, over the
  sidebar's two foot rows.
- *Checked:* `tests/probes/floating-parts-probe.mjs` (28 of 28 on
  the built app: a menu opened and walked by keys, each of the five
  menus opened and every entry's icon read back, Planner's entry
  against its sidebar row, a context menu, a submenu's mark, three
  notices and the bell's list read back, the Settings sheet);
  `tests/unit/menuBarIcons.test.ts` (new); the keyboard audit's first screen with its touch,
  popup and dialog passes (0, ten dialogs); the visual probe on the
  frame and Settings (nothing rose); typecheck; the unit suite.

**Item 16, the look's piece 5: chat (his 1A). Done.**
(First committed with only the type changed; finished the same day.)
- *One line under an answer* for how it was made: Thought with its
  time, what it drew on (the source's name, or "3 sources"), then the
  time and speed; Regenerate and Copy at the line's right. Each of the
  three is a button that opens its own part under the whole line: the
  reasoning, the sources as pills, where the time went. The row over a
  finished answer that showed the thought arriving is not drawn a
  second time (it still shows while the answer is being written).
- *A source mark* is the number alone in an outlined box in the
  accent's ink, named for a screen reader ("Source 1: Mack notes"), a
  Tab stop, and pressed by Enter or Space as by the mouse (it was
  mouse-only).
- *Already so:* his message a small bubble, the answer plain reading
  text, the question box one lifted sheet.
- *Checked:* `tests/probes/chat-look-probe.mjs` (8 of 8 on the seeded
  conversation: the line is one row, Thought opens under it by Enter);
  `chatMessageMeta.test.ts` and `chatSourceMarks.test.ts` (new cases
  for the line and the marks); chat's unit tests; the keyboard audit on
  the seeded chat screens; the visual probe on chat (nothing found).
- *Not seen here:* a source mark and the sources' part on screen (the
  seeded conversation cites nothing that resolves), a streaming answer.
  His verdict on his own model is still owed.

**Item 17, the look's piece 6, second half: a .md file opens as a
page, and Edit shows the source beside the live page. Done; one
acceptance check needs his word.**
- *What was there:* a .md file opened as its text; a button on that
  text's toolbar opened a rendered preview beside it, which followed
  the typing. The parts existed, the other way round.
- *Built:* a `.md` or `.markdown` file opens as the page it describes
  (Explorer, Quick Open, a link, a tool's open). Its tab carries the
  file's name. The page's head has the file and its folder in the mono
  face, Edit Source, and More Actions. Edit Source (a button, and the
  command Markdown: Edit Source) opens the file's text beside the page;
  the page follows what is typed, before any save; asked again it
  brings the text forward and makes no second copy. The text's own
  toolbar keeps Open Preview to the Side.
- *Two things the page had to keep, found by the Study acceptance
  probe and built:* (1) a passage asked for (a citation, Study's Show
  Source) is brought into view and marked on the page: each block of
  the page knows the line of the file it starts on. (2) What a tool
  offers for the open file (Study This Document…) is offered on the
  page too: its head carries the editor's More Actions, asking as the
  file.
- **For him, an acceptance-probe correction (not made):**
  `study-usable-acceptance.mjs` 19.1 opens a .md and waits for the
  text editor (`.cm-content, .editor-pane textarea`) before it looks
  for Study This Document…; the file opens as its page now, so it
  stops there, and 19.2 (the .txt, unaffected) is "not reached" behind
  it. With the page accepted as the file's editor in that wait
  (`.markdown-content`), both run. The offer itself was driven on the
  page by `markdown-page-probe.mjs`. 18.3 (Show Source opens the .md
  at the passage) passes on the page; 6.3, which waited on him, passes.
- *Differs from the drawing:* the page is in the interface face, as
  the preview was; the drawing set it in the reading face. A page's
  own font setting does not reach a file.
- *Not done:* the Obsidian style (typing in the page itself), which he
  said to look at afterwards. `.mdx` still opens as text.
- *Will fail, not run here:* the e2e spec `03-file-editor.spec.ts`
  opens README.md and expects the text editor.
- *Checked:* `tests/probes/markdown-page-probe.mjs` (new, 10 of 10 on
  the built app, Edit Source by keys); the keyboard audit on a Markdown
  page, which is a new screen of the audit (0); `study-usable-acceptance`
  (57 of 59, the two above); `chat-suggested-file-probe` (a Markdown
  file open is still suggested to chat); typecheck; the unit suite
  (9,933); `docs/reference/commands.md` regenerated for the new
  command.

**Item 18, the look's piece 4: Home and Welcome as one page. Not
started: skipped, with the reason.**
- The order says this one "gets the bar read first", and the entry on
  Home says why it has missed twice: the bar is paperswithcode.co, and
  neither mock-up was drawn from the real pages because the cloud
  could not reach them. This run is in the same place: the site is
  refused by this environment's network (asked on 2026-11-26, the
  proxy answered 403). Building it from the drawing alone would be the
  third try made the same way.
- **For him:** either a session in the Default environment (which can
  read the site), or his screenshots of the pages he means. The Home
  source point and `api.home` are in the code and wait for it.

**Item 23, "Where tools look unlike each other": measured again
(2026-11-26, after this run's work). What is left is for him.**
The visual probe on its 26 screens, against the first measurement:
- *Gone since then:* the rows under the target size (eleven in the
  frame; one is left, the tab strip's scroll button, 20 px wide); the
  two cut-off labels in Tools and Extensions; two of the eight front
  pages with no kit header (Tools and Extensions and Study have it;
  eight were counted, six are left).
- *Left, by kind:*
  - six front pages draw their own header or none: Home, Dashboard,
    Workspace Graph, Flashcards, Concept Lab, Creations;
  - two titles off the common size (22 px at 500 on 13 of 15 screens):
    Welcome (28 px at 300) and Creations (34 px, its front page from
    the look pass, which the baseline does not hold);
  - four radii off the scale: the Dashboard timer's widget (8 px and
    2 px), a 3 px badge in Atelier, a 13.2 px portrait in Creations;
  - four field heights off the control heights: Home's search (40 px),
    Settings' search (31 px), five fields of Worksheets' Settings (30
    and 31 px);
  - one label cut off with nothing that gives the whole of it, on
    Worksheets' home;
  - two type sizes off the scale: Welcome's title and Creations'
    portrait letters.
  Nothing off the three faces, nothing in capitals, no view with two
  primary buttons.
- **For him:** the six front pages are the part a person sees. Home
  and Welcome go with piece 4. For the other four, either the kit's
  header (as Study and Tools and Extensions took in this run) or the
  probe told that a front page may draw its own; Flashcards' is now
  the day's work as its title, which is a header in all but name. The
  rest are a line each and can be done in one sitting on his word.
- *Still not measured,* as the entry says: spacing, alignment,
  hierarchy and whether a row or a toolbar has one form across tools
  (the `visual-evaluator` agent's part, not run), and full screens (the
  seeded workspace is nearly empty).

**Item 20, Study piece C's remainder. Closed for the cloud.**
- *Only the current phase's units.* Asked how a phase names which units
  are its own, he said (2026-11-27): "Does not need to." A phase names
  no units; nothing is built and Phases keeps its columns.
- *Tomorrow's questions made overnight.* It needs a model, and "on his
  machine" is in its own words; nothing here can show it working. It is
  with "Needs him or his machine".

**Item 21, Worksheets: the toolbar. Done. The rest of its list is not
started (each is its own piece, named at the end).**
- *What was there:* every sheet wore the spreadsheet engine's own ribbon:
  four tabs (Start, Insert, Formulas, Data), white with Arial whatever
  the app's theme, its controls the engine's. The keyboard audit's one
  standing exception was a control of that ribbon Tab did not reach.
- *Built, his 2B:* one row over the grid, the app's own, on every sheet
  (a sheet file, the Scratch Sheet, a practice problem, a quiz). In the
  drawing's order: Undo, Redo; the number format (named for the format
  the cell has) and Percent; Bold, Italic, Underline, Text Colour, Fill
  Colour, Borders; Alignment, Wrap Text, Merge Cells; Sum (with
  Average, Count, Largest, Smallest and All Functions…), Sort, Filter,
  Freeze; at the far end Ask and More. A control that is on says so
  (Bold on a bold cell, Wrap, Merge, Filter), read back from the engine
  after every change. The row follows the app's light or dark. Too
  narrow for its controls, it goes on to a second line; nothing is
  hidden. The engine's ribbon is switched off.
- *Nothing the ribbon had is gone.* Its menu table was read entry by
  entry against the new menus. Under More: font, size (with Larger and
  Smaller), strikethrough, currency, vertical alignment, rotation (and
  stacked), what a long text does (runs over, wraps, is cut), the three
  merges and Unmerge, format painter, the two clears, Text to Number,
  an image over the cells or in a cell, Protect Cells. Borders also
  offers the line (six) and its colour. The formula bar, the sheet's
  tabs and the zoom are still the engine's.
- *New with it:* Sort (smallest or largest first by the column the cell
  is in, over the selection or the block of data around the cell, a
  heading row staying on top; Custom Sort… for more) and Filter, on a
  sheet of one's own. The engine's parts for both were installed and
  never switched on. A practice sheet has neither, as the exam tool has
  neither; its right-click menu is as it was. A sheet of one's own also
  shows the sum, average and count of the selection in its bottom row.
- *Ask* attaches the selected cells to the chat as text (their range
  and the sheet's name on the chip) and sends nothing.
- *His 2C, for a finger:* a short bar comes to the selection when a
  finger is used (number format, Bold, Italic, Fill, Sum, Sort, Filter,
  Ask, More), each control 32 px, and goes when the mouse or the keys
  are used again. The row on top stays.
- *How it is made:* a toolbar is new in the kit (`src/ui/toolbar.ts`: a
  named row whose buttons are kit buttons and Tab stops, with Left,
  Right, Home and End walking it). Each control runs one of three
  commands (`worksheet.formatCells`, `worksheet.showSheetMenu`,
  `worksheet.askAboutSelection`), so none has a handler of its own. The
  engine's side is one small bridge (`univerFormat.ts`) that uses the
  engine's own commands, so an act is the same act the ribbon did.
- **A check changed, with the reason:** `tests/unit/rawDomRatchet.test.ts`
  lists the kit's components, the one place hand-built DOM belongs;
  `src/ui/toolbar.ts` is added to that list beside the segmented
  switch, the toggle and the rest. No baseline was raised.
- *Decided, for him to overrule:* a practice sheet gets the whole row
  but Sort and Filter. The colours in the two colour menus are seven
  named ones (a sheet's colours are saved in the file and go to Excel,
  so they are fixed values, not theme colours); the engine's free
  colour picker is not offered. On a narrow pane the engine's own
  bottom row crowds its sum, average and count over the sheet tabs; that
  row is the engine's and was left.
- *Seen and left:* the engine's function to find "the block of data
  around a cell" reaches one row and column out, no further (a sort
  left the last row behind); the engine's own block finder is used
  instead. A total row directly under a block is sorted with it, as in
  Excel.
- *Checked:* `tests/probes/sheet-toolbar-probe.mjs` (new, 76 of 76 on
  the built app, run twice: every control worked with the mouse, the
  row walked and pressed by keys, a finger for the bar, each result
  read from the engine's saved workbook and then from the file on
  disk); `tests/unit/sheetToolbar.test.ts` (new, 9); the keyboard audit
  on the three Worksheets screens with its finger and popup passes: 0
  of every kind, so the standing exception is gone; and what is listed
  under "Checks" just below.

- *Checks, on the built app.* The touch-drag probe: all ok. The visual
  probe on Worksheets: nothing rose. `worksheet-screens-probe.mjs` (the
  quiz's sheet under the new row): 0 failed. `sheet-cells-probe.mjs`
  (the sheet beside Excel, 121 checks): its part that reads what the
  toolbar offers read the engine's ribbon, so it now reads the app's
  row and its menus; 85 the same as Excel, 14 differ, 16 missing (79,
  14 and 22 against the dead ribbon). Typecheck; the unit suite.
- *The checks left open on 2026-11-16.* `sheet-file-verify-probe.mjs`
  was to be run alone: it showed 10 failures then. Run alone now:
  100 of 100. (One check failed until the Ctrl+B fault under it was
  fixed, next.) The keyboard and touch audits on the newest build are
  the ones above; the last keyboard run also took a page: 0.
- *Found by that probe, a fault of the app's (fixed, its own commit):*
  Ctrl+B. In a sheet it made the cell bold and also hid the sidebar; in
  a page it hid the sidebar and made nothing bold. The app's own
  binding (Toggle Left Area) took the key before the page or the sheet
  saw it. A surface that has bold, italic and underline now keeps those
  three keys while the keys are in it (`keybindingService.ts`; the page
  editor and the sheet say so with one attribute; three unit tests; in
  the toolbar probe for a sheet and for a page). Outside a page or a
  sheet Ctrl+B toggles the left area as before; inside one, the title
  bar's button and View do.
- *Two older checks that do not describe the app, measured, not
  changed:* `sheet-file-fixes-probe.mjs` (written for the first fix
  commit; the list said on 2026-11-16 that it no longer describes the
  app) fails 29 of 248 on this build and 33 on the commit before the
  toolbar, with the same three page errors on both (a sheet file with
  no sheets in it, older than this piece). The two differ in a few
  checks that depend on where its typed entry lands; no failure is the
  toolbar's. `tests/e2e/97-worksheet.spec.ts` fails all 12 of its tests
  on both builds, the first at "the activity bar has a Worksheets
  entry": it was written for the frame before the sidebar was
  restacked. **For him:** whether these two are brought up to date (a
  piece of their own) or retired.

- *The rest of Worksheets' list, a piece each.* Done: the keys that do
  nothing, and find and replace on a sheet (the next two entries). Not
  started: typing in the formula bar (looked into, nothing shipped,
  what was found is under the keys entry); conditional
  formatting, dropdown lists, tables, notes and links (engine parts
  installed, not on); a sheet in a page (his 3A, then 3C); the problem
  program made generic and moved (his 4i, 4A); working an item (5B, and
  5C for timed sessions); and what the first piece left: a file changed
  by another program while open, growing by scrolling, the chat and the
  search index reading a sheet's cells, an icon of its own, Edit As
  Sheet on an .xlsx, New Sheet on a folder.

**Item 21, next piece: the keys that did nothing in a sheet. Done.**
- *What was there:* in a sheet Home, Ctrl+Home, Ctrl+End, Page Up, Page
  Down, Shift+Space, Ctrl+Space, F5, Ctrl+Shift+Plus, Ctrl+Shift+% $ !
  and Ctrl+1 did nothing (the engine's shortcut table has no entry for
  them); an arrow at the sheet's edge wrapped (Up from A1 landed on the
  last cell); and Shift+Tab and Shift+Enter threw an error in the page
  each time.
- *Built* (`univerKeys.ts`, in the engine's own shortcut table, so each
  acts only while the keys are in the grid and no cell is being typed
  in): Home goes to the row's first cell; Ctrl+Home to the sheet's
  first cell (under and right of what is frozen); Ctrl+End to the last
  cell in use; Page Down and Page Up a screen; Shift+Space selects the
  row and Ctrl+Space the column; F5 and Ctrl+G put the keys in the name
  box, where a cell's name and Enter goes there; Ctrl+Shift+1, 4 and 5
  set two decimals with thousands, currency and percent; Ctrl+1 opens
  the number format choices; Ctrl+Shift+Plus brings Insert to the
  selection (row above or below, column left or right, cells shifting
  right or down), as many rows or columns as are selected. An arrow at
  the edge stays put. The view scrolls only as far as it takes to see
  the cell gone to.
- *Fixed with it:* Shift+Tab and Shift+Enter no longer throw (the
  engine's move answers later and was run as one that answers at once).
- *Found with it, about the toolbar of the piece before (fixed):* a press
  on the toolbar with the mouse left the keys on the button, so what
  was typed next went nowhere; the keys go back to the grid after a
  press with the mouse or a finger, and after a choice from a menu (a
  person working the toolbar by keys stays on it). A menu that comes
  to the selection takes the keys while it is open: its arrows and
  Enter used to move the sheet's selection as well. A menu opened by a
  key has its first entry highlighted, so Enter takes it. The
  selection's place on screen was wrong for column A and row 1 when
  nothing was frozen (the bar for a finger did not come to those
  cells).
- *The app's keys and a sheet's:* the rule from the Ctrl+B fix is
  general now: a surface names the keys it keeps
  (`data-px-owns-keys`), and the sheet names Ctrl+G with its three
  (the app's Ctrl+G is Go to Line, for a text file).
- *Typing in the formula bar, looked into and not built (the next
  piece starts here):* it is a fault of the engine (0.25.1), in two
  parts. First, a press in the bar opens the cell for editing, and the
  engine then puts the keys in the in-cell editor, at once and again on
  the next two frames, whichever editor was pressed
  (`EditorContainer`'s `focusEditor`), so the keys leave the bar; a
  press made as a hand makes it (down, frames, up) ends the same way.
  Second, with the keys held in the bar's own editor (a guard was
  written that hands them back for as long as the edit is open), what
  is typed still reaches neither the bar nor the cell, and Enter
  commits the old text. The second part is not understood yet: where
  the bar editor's input goes was not traced. The guard alone fixes
  nothing a person would see, so it was taken out and the app is as it
  was. Until this is fixed a formula is edited in the cell (F2 or a
  double-click), which works.
- *Decided, for him to overrule:* Go To is the name box, not a dialog.
  Home while a cell is being typed in is left to the engine's editor,
  which does not move the caret; the entry is not lost.
- *Checked:* `tests/probes/sheet-keys-probe.mjs` (new, 62 of 62 on the
  built app: each key pressed on the practice sheet and on a sheet
  file, the selection and the cells read from the engine);
  `sheet-toolbar-probe.mjs` (83 of 83, with the keys going back to the
  grid); `sheet-cells-probe.mjs`, the sheet beside Excel: 97 the same,
  8 differ, 10 missing (85, 14 and 16 before the keys), and no page
  errors (two before; two of its readings looked for a dialog and now
  read the name box and the menu); `sheet-file-verify-probe.mjs`, which
  types with Tab, Enter and the arrows: 100 of 100; the keyboard audit
  on the Worksheets screens and a page: 0; `sheetToolbar.test.ts` (10)
  and `keybindingService.test.ts`; typecheck; the unit suite.

**Item 21, next piece: find and replace on a sheet. Done.**
- *What was there:* nothing. Ctrl+F in a sheet opened the app's search
  of files, which finds nothing on a sheet. The engine's own part for
  it was installed and never switched on.
- *Built:* the part is on for every sheet. Ctrl+F opens the sheet's
  Find with the keys in its field; it counts the cells that hold the
  word ("2/2") and marks them on the sheet, Enter going to the next.
  Ctrl+H opens Find and Replace (by row or column, this sheet or all,
  by value or formula, case, whole cell; Replace and Replace All, which
  asks first). Both are also under More on the toolbar, with their
  keys shown. Escape closes it and the keys are back in the grid. The
  sheet names Ctrl+F and Ctrl+H as its own, so the app's bindings step
  aside there and nowhere else.
- *Decided, for him to overrule:* the dialog is the engine's own (it
  follows the sheet's light or dark), not one rebuilt from the kit. A
  match is marked, and the selection does not move to it until the
  cell is pressed (the engine's way; Excel moves the selection).
- *Checked:* `sheet-keys-probe.mjs` (74 of 74 with find, replace and
  Replace All on the practice sheet and on a sheet file, the replaced
  cell read from the engine); `sheet-toolbar-probe.mjs` (83 of 83);
  `sheet-cells-probe.mjs`: 99 the same as Excel, 7 differ, 9 missing,
  no page errors; the keyboard audit on the Worksheets screens: 0;
  typecheck; the unit suite.

**Item 21, next piece: the two stale Worksheets checks, brought up to
date. Not started. His yes, 2026-11-27: "Yes bring up to date."**
Read and sized the same day; no file was changed.
- *`tests/e2e/97-worksheet.spec.ts` (12 tests, all fail).* It is not a
  matter of names that moved. It tests screens that have since been
  replaced: a sidebar with Generate Items, Scratch Sheet, Import from
  Excel and Start Practice Session buttons (the sidebar is now Home,
  Study Dashboard, Campaign, Quizzes, Settings); practice sessions with
  "Nailed It" grades and a Session Summary (now quizzes, rated Easy,
  Medium or Hard, with a Quiz Overview and Summary); a list of items
  with a Practice button (now the Problem Bank's rows); a "Sheet
  Theme: Light" text button (now an icon button named Dark Sheet or
  Light Sheet). Four of its tests seed the old `ws_items` table by
  hand, and one opens his own Excel file by its Windows path, so it can
  only ever run on his machine.
- *What bringing it up to date means:* the first eight tests (the
  sidebar, the Scratch Sheet and its engine, the popup layer, the
  right-click menu, the sheet's own light and dark, the palette, the
  Generate pane, a file dragged from the Explorer) keep their purpose
  and are re-pointed. The last four (a problem in parts, Excel import,
  a session, a problem revealed and rated) are written again against
  the Problem Bank and Quizzes, seeded as `worksheet-seed.cjs` seeds
  them, with a workbook made by the test in place of his file.
- *`tests/probes/sheet-file-fixes-probe.mjs` (29 of 248 fail).* Its
  failures fall in four groups: a .md file opening as text (it is a
  page since item 17); a file gone from under an open sheet, where it
  expects a question with Save a Copy and Discard Changes (the app now
  asks nothing: it keeps the work as a copy and says so); the Formulas
  ribbon's lists (the ribbon is gone); and steps that find a menu
  entry or a typed cell by where it used to be on screen.
- *Why not started here:* each is a rewrite to be checked check by
  check against what the app is meant to do now, and this session
  already holds the whole order. It is one piece for a session of its
  own.

**Item 22, Generative edits: Recipes, Beyond The Edges, the two
proposals, and the image editor probe's 34 failures. Not started: it
needs his machine.** `image-editor-probe.mjs` copies its photos from
`data/dashboard-assets/`, which is his data and not in the repository;
run here it stops before it opens the app (ENOENT on the first photo),
so its 34 failures cannot be seen, let alone traced. Recipes and Beyond
The Edges generate with his card.

**Item 19, Study piece B: the review it never had. Done by agents that
did not write it; two faults fixed, two for him to rule on, the word
"remainder" struck.**
Two reviewers read the two commits (`ef741159`, `0957c62b`) against the
code as it stands, one for bugs and one against the first principle; a
skeptic then tried to refute each finding, by reading and by running.
- *The first principle holds.* The core names no tool; nothing runs
  for a tool that is off; a provider goes with its tool at once and is
  not registered twice on off and on; Study reaches no other tool's
  tables or commands; a fourth tool could report work with no change
  to the core.
- *Fixed, reproduced and mattering:*
  1. One tab that is not a file (File, New Text File; the chat's
     Session Memory; a data image) made the list of open editors throw
     for the whole app: `getOpenEditors()` asked every editor's URI for
     a file path. The listeners after the first reader were skipped
     (the workspace saver among them), `api.editors.openEditors` threw
     for every tool, and Study counted no reading while such a tab was
     open. Only a file's URI is asked now
     (`openEditorsNonFile.test.ts` fails before, passes after).
  2. Time away was kept in the Work Log. A first reading of the day
     left on screen grew its row to the idle time; the clock took the
     stretch back; the row stayed, and the plan's Done with it (run by
     the skeptic: ledger 0 s, row 10 min). A row only ever followed its
     source up. A row of today whose source reports it no more is
     brought down to nothing now (`stWorkGone`); his own rows, older
     days and a tool that cannot say are left alone.
- **Confirmed, and his to rule on (each changes what counts as work):**
  3. *Discuss in Chat ties whatever conversation is already open,* for
     good, and Discussion then counts whenever the chat panel is merely
     in view with that conversation, whatever he is doing. Should
     Discuss in Chat start a conversation of its own for the unit, and
     should Discussion count only while he is typing in or reading the
     chat?
  4. *Two surfaces side by side are both counted.* A Worksheets problem
     with the unit's PDF beside it, worked for an hour, is two hours in
     the Work Log and in Done. Study's "one second once" holds only
     among its own clocks. The fix belongs in the core's clock (one
     surface a second, the one with the last input); which surface wins
     is his word.
- *Confirmed, small, left:* Flashcards loses the part of a second on
  every card (about half a second a card: 5 to 10% of Cards minutes at
  5 to 10 s a card); a Worksheets problem's day moves if its attempt is
  reviewed on a later day; Study turned off with a clock running loses
  up to its last 30 s; every clock a tool makes stays referenced until
  the tool is turned off (memory, not time).
- *Read only, not reproduced, left:* rows added in a first batch could
  be written twice if the app closed between the table's write and
  Study's note of it.
- *From the first-principle review, low, left:* the Idle Time setting
  shows under General for someone with no tool that counts time; Study
  orders Time worked by the kind words "Problems" and "Cards".
- *Checked after the two fixes:* Study's work and pane unit tests, the
  ratchets, and `study-work-acceptance.mjs` run alone: 78 of 79. The
  one that fails is 2.4, the probe's own error that waits on him (it
  looks for the class `ws-sessionbar__dot--cur`). 5.7 and the six
  behind it, which also waited on him, pass without a correction: the
  sidebar's Open rows are tabs now, not list options, so the probe no
  longer counts one as a fifth choice.

**The eight acceptance probes at the end of this run (2026-11-26, each
run alone on the built app, none edited):**
- pass: study-plan (92 of 92), study-unit (74 of 74), study-progress
  (87 of 87), colour-study (97 of 97);
- study-work 78 of 79: 2.4, which waits on him;
- study-walk 70 of 74: 0.9, 1.5, 1.7 and 9.3, which wait on him;
- study-record 61 of 72: 6.2 to 6.7, 7.3 to 7.5, 9.2 and 9.4, which
  wait on him (`point()`, and the session row below the fold);
- study-usable 57 of 59: 19.1 and 19.2, new from item 17 and listed
  there for him.
Nothing else failed that was not failing before the run.
