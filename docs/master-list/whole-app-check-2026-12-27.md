# The whole app checked, 2026-12-27

His words: "Right now we should be making sure that our full system is working."

Every unit test and every hidden-app probe that can run in the cloud, on
`d138bf0`. The keyboard audit ran to its end over 171 screens, with their
menus, touch and light mode: what it found is fixed below, but for two Budget
labels at 4.50 to 1 (4.5 is the line).

**Broken, and fixed:**
- Chat: a link a tool had just given (a new character, for one) was sent back
  as "written by hand", so the assistant did the whole job twice and the links
  were lost (`openclawToolLinks.ts`).
- Worksheets: Ctrl+Shift+Plus opened Insert under the ribbon's button, not at
  the cell, Enter took the wrong entry and typing did not go back to the grid.
  Broken since the ribbon (2026-12-01).
- Flashcards: a card's number was too faint on the row under the pointer.
- Budget: amounts in green were too pale in light mode.

**Checks that are out of date (the app is right), not yet changed:**
- The Browser is one tab: `browser-look-acceptance`, `browser-menu-layer-probe`
  j1, `browser-keys-focus-probe` (Ctrl+W), `getting-around-tools-acceptance` H.
- Split Editor moves the tab, it does not copy it: `sheet-file-verify` side by
  side, `mini-app-library-acceptance` 3 and 4, `study-plan-record-acceptance` U1.
- The assistant always browses in a private session: `browser-regression-probe`
  `privateSession` compares with an ordinary one, and `captureErasedOnClose`
  looks for a file that is never written. Shown separately: the assistant does
  not see his cookies, and its own are gone once its tabs close.
- Page full screen asks first: `browser-menu-layer-probe` i2 to i4.
- Notices are in the bell: `companion-noticing-acceptance` G and F.
- Made-up bank emails that name no account are notices:
  `companion-tools-acceptance` 8 and 7. A mortgage is spending:
  `budget-bank-rules-acceptance` M1.
- A tag may have several parents: `tag-rules-probe`.
- Names and places that moved: `planner-pages-probe`, `chat-times-probe`,
  `mini-app-page-acceptance` (38 of 38 with today's menu),
  `flashcards-ids-probe`, `tools-list-probe`, `tool-visibility-probe`,
  `study-papers-record-acceptance` B4, `scene-probe`, `sheet-file-verify` (row
  21 is under the ribbon's lower edge), `creations-character-tools-probe` (one
  line: tools are looked up when needed).
- Only true on some days: `autopilot-hands-probe` (a new task is due in five
  days, which at a month's end is next month).
- `extension-scenes-probe` waits for ever on New Chat's question.
- Early audits of a Browser since rebuilt: `browser-agent-audit`,
  `browser-transport-probe`.

- `keyboard-audit-probe` calls the Replan dialog a trap when Close is its only
  button; that is how a dialog should be.

**Cannot be judged in the cloud:** what needs his models, photos, workbook or
Document Reader; and `part-glide-probe`, `match-system-probe` and `study-app-probe`'s
pictures, because a hidden window there draws two frames a second. The probe runner starts every
probe with Node; `browser-cosmetics`, `browser-scrollbar`, `browser-cdp-audit`,
`browser-turnstile`, `dashboard-timer`, `problem-bank-render`,
`worksheet-dashboard` and `tag-rules` want Electron.

**His call, still owed from before:** Charts, Shapes, Group and Ungroup in the
ribbon do nothing when pressed (`worksheets.md`).
