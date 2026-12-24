# Canvas: the new-page menu looks out of date

**His words, 2026-12-01:** "The menu that shows up when you create a new
canvas page looks out of date and lacks the aesthetic of the rest of the
app." Most likely the template picker (`canvasTemplatePicker.ts`, New
From Template…); to be confirmed with him on a screenshot before work.
Its own piece, after the Study mock-ups.

**2026-12-24: the two candidates photographed, the question put to him.**
Screenshots of the real app, hidden: the dialog "Start from a template"
(four cards, its own card style, plain headings) and the small menu under
the + of the Pages sidebar (Blank Page, Database, Mini-App Page, From
Template…, Manage Templates…), which already matches the app's other
menus. Sent to him; the work board asks which he meant
(`canvas-which-menu`). No drawing made until he answers.

**His pick, 2026-12-24 (the work board, `canvas-which-menu`): "both"**,
the template dialog, the + menu and the sidebar's first state.

**Drawn the same day:** https://claude.ai/artifact/K7n76hQytvJSymYUXDzFGh
(`docs/mockups/canvas-new-page.html`). The bar, read from Notion's help
pages: a new page's starts are in the page itself ("select any of the
options at the bottom of the page to get started"); its template gallery
has search, "View template" and "Start with this template"; its first
sidebar holds starter pages ("you'll see a collection of templates in
your sidebar"). Not read: Notion's screens themselves (the help pages
describe them in words), Craft, Obsidian.
- Choice 1, where a new page's start is chosen: 1A in the page itself, a
  row at the bottom (Claude's pick); 1B a dialog as a list with the
  template shown beside it; 1C a dialog of small papers.
- Choice 2, the Pages sidebar before there is a page: 2A one line and one
  button (Claude's pick); 2B the starter pages listed in the sidebar.
- The + menu already matches the app's menus; Manage Templates… would
  move into the template list.
Waiting on his two letters (`canvas-start`, `canvas-empty`).

**His words on the drawings, 2026-12-24:** "your mockups do not match
what the app currently looks like". They were drawn in the mock-up kit's
own window (an icon strip at the left, its own tab row), which is not the
app. Redrawn the same day inside the real app, hidden: each option put
into the page's own DOM with the app's classes and tokens and
photographed (`docs/mockups/canvas-new-page/`, the same link). The
`mockups` skill now says so, with a helper (`tests/probes/mockup-app.mjs`).
Dark only; the light theme was not photographed.

**His picks, 2026-12-24: "your picks"**, so 1A and 2A. Built the same day.

- A new page opens at once. While it is empty it has a row "Start with"
  at its end, in the page's own column: a button for each template (his
  own first, five at most) and All Templates…. A press fills the page
  that is open and gives it the template's title when it had none; a
  letter typed sends the row away, an emptied page brings it back.
- All Templates… and From Template… open the list of every template: a
  dialog named New Page in the app's title face, Blank Page first, then
  the built-in ones, then "Yours"; Manage Templates… and Cancel below.
  The arrows, Home and End walk it, Enter chooses, Escape closes, the Tab
  key stays inside, and the keys go back where they were. From the row it
  fills the open page; from the + menu it makes a new one, as before.
- The Pages sidebar before there is a page: "No pages yet" in the title
  face, "A page holds text, lists, tables and pictures. Create one
  below.", and one button, New Page. The three keyboard hints and Use a
  Template… are gone from it. The second sentence is not in the drawing:
  the app's rule that an empty state names a next action
  (`emptyStates.test.ts`) asked for it, and the rule was kept.
- The + menu no longer lists Manage Templates… (it is in the list).
- Where: `src/built-in/canvas/canvasTemplatePicker.ts` (the row and the
  list), one line in `canvasEditorProvider.ts`, `canvasSidebar.ts`,
  `canvas.css` (136 lines shorter), `src/ui/emptyStates.ts`.
- Checked: `canvas-new-page-probe`, 13 of 13 on the real app, hidden;
  `canvasPageStarts.test.ts` (2). `canvasTemplatePickerBlank.test.ts`
  finds the list's controls by their ids (the dialog's old class names
  are gone; what it asserts is unchanged).
- Not built from the drawings: the search field and the paper preview of
  1B (he picked 1A; the list is what All Templates… opens). Known: the
  row also shows on an empty page of a database's row.
- Not run to its end: `keyboard-audit-probe` (the whole-app keyboard,
  screen-reader and contrast audit) ran over half an hour in the cloud
  container without finishing and was stopped. The new controls are kit
  buttons with names, the dialog keeps the Tab key inside and is walked by
  keys in the probe; the audit itself is owed, on his machine or a fresh
  session.
