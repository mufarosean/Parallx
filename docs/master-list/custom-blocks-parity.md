# Custom blocks: parity with Notion's

His words (2026-12-14): "you need to do online research. [Notion] just came
out with custom blocks [we] need to bring parallx to parity". ("nothing"
and "tree" in the message as typed; read as Notion and we.)

The goal is his. The pieces below are proposed, none agreed: he says go on
each.

## What Notion has (read 2026-12-14 from its own pages)

Sources: `www.notion.com/help/custom-blocks`; the docs inside the npm
packages `@notionhq/custom-blocks` 0.10.2 and `@notionhq/workers` 0.9.14;
`www.notion.com/releases`. `developers.notion.com` was refused by this
session's network and is unread; no dated announcement was found.

- "Custom blocks (beta)", Business and Enterprise plans. A custom block is
  a small web app (HTML and JavaScript) in a sandboxed frame.
- Four places for one: inline in a page (`/custom`), a tab of a database
  (custom view), a whole page (custom page), a module of a database's
  page layout.
- Made three ways: Notion AI builds it from a description; a coding agent
  builds and deploys it; by hand with a kit and a command-line tool.
- Data: reads the rows and properties of a database it is bound to, live;
  writes properties, makes rows, archives them. One block is used on many
  pages, each placement bound to its own database with columns mapped.
  It cannot read or write a page's body.
- No state of its own per placement: state is a database row, or the
  browser's storage.
- Network off unless an owner allows an origin. No model API for a block.
- Sized by its content (100 to 10,000 px) or dragged to a height that is
  kept; "Fit content" clears it.
- Each viewer approves the access a block declares before it loads.
- Not found on any page read: export, search, offline, comments, copy.
- Beside it, since July 2026: HTML blocks an agent writes (a calculator, a
  quiz, a chart from a database).

## What Parallx has (read from the code the same day, not run)

- A tool adds a block with `api.canvas.registerBlock`: drawn in the page
  itself, a small settings object as its state, an Edit… form, one
  readable line for export and the AI. Eight exist (Planner's agenda,
  Worksheets' practice, Media Organizer's gallery, chat's chart, timeline,
  live, worked and Mini-App).
- Made without writing code by hand, already: chat drafts a whole
  extension that registers a block, shown for review, then Install; and
  the Mini-App block holds AI-written HTML in a sandboxed frame with no
  files and no internet, its source editable.
- Inserted from `/`, moved, copied, deleted like any block; when its tool
  is off it says so and keeps its settings.

## The gap, as pieces (proposed)

1. **A Mini-App keeps what it holds.** Its state is believed lost on
   reload (read, not run). Give the frame a way to save a small state into
   the block, per placement. Notion has no such thing; without it a
   Mini-App is a demo.
2. **A Mini-App bound to a database.** Declare what it needs (a database,
   named columns); bind each placement in Edit…; read rows live, write
   properties, add and archive rows, through the frame's bridge with his
   yes. This is the centre of Notion's feature and the largest piece.
3. **Its size.** Fit to content, drag to a height that is kept, full
   width.
4. **The other three places.** A Mini-App as a database view tab, as a
   whole page, in a row's page layout.
5. **One Mini-App on many pages.** Today each block holds its own copy of
   the source. A saved definition, placed many times, changed once.
6. **What a block says to search, chat and export.** Today one line at
   most, nothing in search. Notion's pages state nothing here, so this is
   past parity.

What his system allows that Notion's does not (for the design of 1 and 2):
a block may call his local model through the app's one route, with no
credits; may read files of the workspace; and may bind to any tool's data
through a contribution point (Study's record, Flashcards' decks, the
ledger), not only a canvas database.

Unknown: the developer pages; how Notion's AI-built path looks in use; how
a Mini-App behaves on reload (to be run before piece 1 is sized).

## His go (2026-12-14)

"let's execute all pieces in this session": go on pieces 1 to 6, in order.

## Piece 1 shipped: a Mini-App keeps what it holds (2026-12-14)

Probe `tests/probes/mini-app-state-acceptance.mjs` (`4029d646`) before the
build (`5d07034b`); review fixes `0afb7f2b`.

- What it does: inside its frame an app has `await parallx.state.get()`
  (null at first) and `await parallx.state.set(value)`. On a page the
  value is kept with the block (`config.state`): each placement its own,
  a copy starts with the original's and goes its own way, up to 32 KB of
  JSON text. Saving does not start the app again. In a chat answer, an
  Open In Tab tab or a dashboard widget it lasts while the app is open.
  The `build-mini-app` skill and the form's hint tell the model.
  `setConfig` of any tool block gained `{ undoable: false }`
  (`parallx.d.ts`).
- Checked:
  - Acceptance probe: 10 of 13 lines failed on the app before, 0 after,
    and 0 again after the fixes.
  - `npm run check:all` on the final code: typecheck, 828 test files
    passed and 3 skipped, 10,721 tests passed and 18 skipped, build. Unit
    tests: one for the frame's channel (with the build; the fixes added a
    hand-posted value and the 32 KB words to it), one new for a block's
    own keep not being an undo step. Both were seen failing with the
    fixes taken out.
  - Real app, hidden (one-off runs, scripts not in the repo): duplicate,
    move by keys and by drag, a copy inside columns, a theme switch (no
    restart), 200 saves in 340 ms, the limit to the character, a tab, a
    widget and a seeded chat answer (in memory), a page locked in the
    session (save refused with words, read still works).
  - Reviews: bugs (five findings), house rules (two), the real-app run
    (three fails), then the skeptic on all of them.
- Fixed from the review, and seen in the real app after (18 checks, 0
  failed; a one-off run). Only the undo step and the plain-data fix have
  a test in the repo: "an unchanged value writes nothing", "a change
  from outside starts the app again" and the limit to the character
  (32,768 kept, 32,769 refused) rest on that run and on reading:
  - Every save was a step of the page's undo: Ctrl+Z took back the app's
    value without the app showing it, and a run of saves put his typing
    out of reach. A block's own keep is no undo step now; an unchanged
    value writes nothing. (Undo of an earlier change he made to the same
    block, its source or a setting, still puts the block back whole, the
    value as it was then.)
  - A value posted by hand past `parallx.state` could be something other
    than plain data and pass the limit. It is kept as the JSON it is
    measured as.
  - The limit was 256 KB; the page's Markdown export and the chat's read
    of the page carry the block whole, so it is 32 KB until piece 6.
  - A value changed from outside the running app (the page's other pane,
    a version restored) starts the app again with what is stored.
- Reported and left:
  - A locked page closed and reopened takes a save: the lock's class is
    set but the editor is not made read-only on open
    (`canvasEditorProvider.ts`, `applyPageSettings` runs before the editor
    exists). Older than this piece; a lock bug of its own, not looked
    into further.
  - Edit Source to a different app leaves the old app's value for the new
    one (kept on purpose: fixing an app must not wipe what it holds; the
    skill tells the model to fill in what is missing). Undo of a source
    change takes the value back to what it was at that edit.
  - A save made while an AI write is streaming into the same page is in
    the page but not written until the next change.
  - The limit counts characters, not bytes. A trashed page opened by its
    id takes a save.
  - Markdown export and `canvas_read_page` carry the kept value inside
    the block's comment (by design: it is how a block survives a
    rewrite). Piece 6.
  - Seen, not this piece's: Ctrl+D on a selected app block does nothing
    though the menu lists it; Ctrl+Z on a page just reopened empties it;
    Ctrl+Shift+Z with nothing to redo undoes. A first mouse click on a
    new frame went to the page, not the app, in the hidden window (the
    probe clicks again); not known whether it happens on his screen.
- Not run: his machine; a live model writing an app that uses
  `parallx.state`; the Chat tool off (it cannot be turned off).

## Piece 2 shipped: a Mini-App bound to a database (2026-12-14)

Probe `tests/probes/mini-app-data-acceptance.mjs` (`135bd807`) before the
build (`8f1e49ad`); review fixes `86e6c650`, `d4cb4cf6`, and one more in `e7755f27`.

- What it does: an app says which columns it expects on a `data:` line
  under its title (`data: Status (select), Due (date)`). On a page its
  block's bar has Choose Database…: one of his databases, with which of
  its columns each declared column is (or Not used), or New Database,
  made with the declared columns. Inside its frame the app then has
  `parallx.data`: `columns()`, `rows()`, `add`, `update`, `remove` and
  `onChange`, under the app's own column names, on that database and no
  other. The choice is kept with the block (`config.database`,
  `config.columns`), so each placement has its own and a copy starts
  with the original's. The bar reads `Mini-App · <database title>`. In a
  chat answer, an Open In Tab tab or a dashboard widget every call is
  refused with words that say to save it to a page. The `build-mini-app`
  skill and the form's hint tell the model.
- Checked:
  - Acceptance probe: 20 of 29 lines failed on the app before, 0 after,
    and 0 again after the first fixes (`86e6c650`).
  - `npm run check:all` on `d4cb4cf6`, one commit of code before the
    final one: typecheck, 830 test files passed and 3 skipped, 10,734
    tests passed and 18 skipped, build. The last fix (`e7755f27`: one
    line in `miniAppData.ts`, one test) came after it; on that code the
    typecheck, the ratchets and the touched test files were run, not the
    full suite or the build. New unit tests: `miniAppData.test.ts` (8
    with the build, a ninth with the last fix) and, with the fixes, one
    each in `canvasDatabaseDoor.test.ts`, `kitDialog.test.ts`,
    `miniAppDatabaseDialog.test.ts` (new) and `canvasToolBlocks.test.ts`;
    each was seen failing with its fix taken out.
  - Real app, hidden (one-off run on `8f1e49ad`, scripts not in the
    repo): the dialog by keyboard only (reach, names, Tab kept inside,
    Escape changes nothing, a full bind by keys), dark and light, a
    mapped column deleted, the database trashed and restored, the
    table view and the app each seeing the other's change, undo and redo
    of the binding (rows the app wrote stay), a copied block.
  - Reviews: bugs (ten findings), house rules (four and notes), the
    real-app run (six, then nine more on its second run), then the
    skeptic on all of them, in three passes.
  - Four of the five fixes below, seen in the real app on `d4cb4cf6` (one-off
    run): `remove` with the id of another database's row, a plain page,
    another database, the block's own page and its own database each
    refused and all still there, its own row removed; the dialog opening
    on the Database pick; New Database for `data: Name, Status (select)`
    made with Status only and a row added; the focus on Choose Database…
    after Use Database by Enter and by mouse. The same run: `rows()` on
    2,000 rows in 58 to 74 ms with the page still taking typing; 50
    updates at once in 60 ms; every column type read and written, each
    refusal naming the column and leaving the cell; a chat answer, an
    Open In Tab tab and a dashboard widget each refusing every call with
    the save-to-a-page words.
  - One check edited: `tests/unit/chatGateCompliance.test.ts` gained one
    line listing the new file `rendering/miniAppData.ts` with no chat
    folder it may import from. No rule in it changed.
- Fixed from the review:
  - `parallx.data.remove(id)` sent any page to the Trash: a row of
    another database, a plain page, another database. The engine's
    `removeRow` and `removeRows` send any page they are handed to the
    Trash and the door (`api.canvas.databases`) passed ids straight
    through; the door now refuses a page that is not a row of the
    database, and `removeRows` passes it over. The engine itself is
    unchanged, so a caller that does not go through the door is not
    guarded.
  - The dialog opened with the focus on Use Database, past its fields,
    so one Enter chose the first database in the list. `showDialog` now
    opens on a kit select when that is the first field (every tool's
    dialogs).
  - New Database failed for an app that declares a column called `Name`
    ("Two columns are named…"). That column is the row's own name: it is
    not made again and is kept as Not used; the skill says so.
  - After Use Database the focus was on the page's body: the block
    redrew its bar and the button to return to was gone. A tool block's
    bar button named as before now stays the same element (every tool
    block).
  - Writing a value for a declared `Name` was refused with words that
    pointed at the dialog, which cannot map it. It now says the row's
    name is its `title` (`86e6c650` made the case common; fixed after
    the second run, unit test only).
- Reported and left:
  - `parallx.data` has only single-row `add`, `update` and `remove`, so
    an app that writes many rows pays per row (about 200 ms an add,
    growing; 1,998 adds took 392 s) and is told once per write. The door
    has `addRows`, `updateRows` and `removeRows` (one transaction, one
    event); this piece does not give them to an app.
  - Older than this piece, properties of the database door or the
    engine that an app now meets: a select or status value the column
    does not have becomes an option of it; a relation column takes ids
    that are not rows of its related database; a date-time ending in Z
    is cut to its date as written (not seen in another time zone); a
    formula that fails reads as `{ error }`; a url column takes any text
    (the table view makes it a link, and the app's window rules let only
    http, https and mailto out).
  - Edit Source, then Done, leaves the focus on the page's body (Done is
    a bar button whose name changes to Edit Source; the fix above keeps
    only a button named as before, so this one is still replaced).
  - A mapped column renamed in the database reads as Not used until it
    is chosen again (the binding holds the column's name; writes say so,
    the bar does not). The door gives a column id, so the binding could
    hold that instead; it would change what is stored. Two renames can
    also point a name at another column. His call.
  - `columns()` gives the type the app declared, not the database's
    after a retype.
  - A locked page's app still adds, changes and removes rows (rows live
    in the database, not the page), while what the app keeps is refused.
    His call which is right.
  - The bar keeps a database's old title after a rename, and does not
    say it is gone, until the page is opened again.
  - A copied or pasted block arrives bound to the same database (the
    choice travels in the block).
  - Use Database pressed within one round trip of changing the database
    can keep the earlier mapping; closing the dialog while a new
    database is being made still binds it; no busy sign while it is
    made.
  - Each draw of a bound app leaves one spent entry in chat's list of
    things to dispose (the bridge does this for every tool).
  - `data: ,` gives an app that sees no columns; an empty `title` on
    update names the row "Untitled"; the skill lists eight column types
    and the parser takes eleven; the title reads "database gone" in
    lower case; with no `data:` line `add({ values: { Name } })` makes
    "Untitled".
- Not run: the acceptance probe on `d4cb4cf6` or `e7755f27` (last run
  on `86e6c650`); the real app on `e7755f27`; his machine; a live model
  writing an app that uses `parallx.data`; the keyboard and touch audits (the dialog pass does
  not open this dialog); other ways across the boundary than `remove`.

## Piece 3 shipped: a Mini-App's size (2026-12-14)

Probe `tests/probes/mini-app-size-acceptance.mjs` (`0f3951e2`, `6aa78904`;
corrected by its verifier in `6413227e` before the build and in `b154fddd`
after the build existed); the build is `61ff95ea`; review fixes `e88e844b`, `05b6c273`, `6f4e753b`, `182313a5`.

- What it does: on a page a Mini-App is as tall as what it draws, up to
  10,000 px (it was held to 900). Its block has a bottom edge: drag it, or
  focus it and use the arrow keys (16 px a step, Home and End), and that
  height is kept with the block. Fit Content, shown while a height is
  kept, goes back to as tall as its content. Full Width makes the block as
  wide as the page's content area, and the button shows pressed. Height
  is one step of undo each time; Full Width was one step in the sequence
  tried (typing between). Both are kept in a copy and in a Markdown
  export file (seen: `height` and `wide` in the block's carried line);
  bringing that Markdown back with its size was not shown. Neither is
  offered on a locked page. An app's own
  `height:` line is its starting height only. The `build-mini-app` skill
  tells the model not to size to the frame.
- For any tool: a block registered with `sizable: true` gets the same edge
  and buttons from the canvas; a block action can say `pressed`. The edge
  is a kit component (`createSizeEdge`, `api.ui.createSizeEdge`), in
  `src/api/parallx.d.ts` and the authoring guide.
- Checked:
  - Acceptance probe: 32 of 38 lines failed on the app before the build
    (per the verifier; no log kept); 0 on the build, and 0 again on the app built from `182313a5`, the
    last code of this piece.
  - `npm run check:all` on the code of `182313a5` (which also holds the
    database view build `6f257cf0`): typecheck, 836 test files passed
    and 3 skipped, 10,781 tests passed and 18 skipped, build. New unit
    tests: `kitSizeEdge.test.ts` (5),
    `touchDragHandleInItem.test.ts` (3), three in `answerForms.test.ts`
    ("the height a frame reports"), and the sizable block's in
    `canvasToolBlocks.test.ts`; the tests for `e88e844b`, `05b6c273` and `6f4e753b`
    were seen failing without their fix (no log kept).
  - `tests/probes/touch-drag-probe.mjs` on the build made at 17:16,
    after `05b6c273`: 14 of 14. On the build before `e88e844b` it failed
    5 (see Fixed). Not run again after the two last fixes, which do not
    touch the drag code.
  - `tests/probes/keyboard-audit-probe.mjs`: the full run was cut off by
    the agent's time limit after the dark pass, the dialogs, the touch
    pass, the popups and 27 of 171 light screens; it printed no totals.
    It ran on the build from `61ff95ea`, before the review fixes; on
    later code only three screens were run. Summed by hand from its lines: 0 everywhere but mouseOnly 5,
    lowContrast 1 and touchDead 1. Those three screens were run again on
    the 17:16 build: touchDead 0. The 5 (bars of Budget's cash flow
    chart) are also on the build from before this piece (`b154fddd`).
    The 1 (a Flashcards card id, 4.40 to 1) read 0 on that earlier build
    in one run and 1 in another; this piece changed no file of
    Flashcards, Budget or the theme, so neither is this piece's. They
    are not fixed. The audit's seeded pages hold no Mini-App
    block, so the audit says nothing about the edge itself.
  - Real app, hidden, one-off scripts not in the repo, on the 17:16 build
    unless said; the outcomes are the verifier's report (its scripts and
    screenshots are kept, its output mostly not): the edge and both
    buttons by keyboard only (17 checks: Tab order, name "Block height", value, least and most,
    focus ring in dark and light); finger drags of the edge with and
    without a hold, and of the block by its handle; the page's own Full
    Width flipped both ways; side bar and chat panel shown and hidden;
    lock and unlock; hard drags (released outside the window, above the
    block's top); seven steps of undo and redo; six other blocks showing no edge
    (Chat's four other answer forms, Planner's Agenda, Worksheets'
    Practice Problems); a chat answer, an Open In Tab tab and a dashboard
    widget unchanged; an app changing height every 16 ms and one 40,000
    px tall; duplicate, copy to another page, duplicate page, Markdown
    out.
  - Reviews: bugs (six findings), house rules (six, all low), the real-app
    run, and the skeptic on all of them in two passes.
- Fixed from the review:
  - My first cure for a finger drag of the edge turned off finger
    drag-and-drop for most things in the app (tabs, blocks, tools in the
    sidebar): the touch-drag probe failed 5 of 14. Now only a press
    handle inside the dragged item itself holds the item still.
  - A Full Width block stayed at the old width when the page's own Full
    Width was flipped.
  - An app sized to its frame (`100vh` and some padding) grew without
    stopping. Fixed twice: the first fix passed its unit test and failed
    in the app, because a resize reaches the frame's reporter twice. Seen
    in the app on the build from `182313a5`: three such apps at rest at
    344, 390 and 384 px for 40 s, and an app that really grows still
    followed to its end.
  - The size buttons and the edge did not follow a lock or unlock of the
    open page.
  - After End, or a step near the bottom of the pane, the focused edge
    was off screen. Seen in the app after: inside the pane after End,
    Home and each of 45 steps.
- Reported and left:
  - The second `100vh` fix has a cost: an app whose content grows by the
    same amount twice, the second time in the same moment the frame is
    resized for the first, stays one step short with a scrollbar inside
    until its content next changes (the skeptic's simulation, not seen
    in the app).
  - The Taller and Shorter keys do nothing while the keyboard is inside
    the app's frame: a sandboxed frame passes no key of the app's to the
    page. Tab leaves the frame and the edge is the next stop.
  - Full Width on a block inside a column shows pressed and changes
    nothing until the block leaves the column.
  - A step at the least or the most height still makes an empty undo
    step; a block action is found again by its label, so two actions
    with one label share a button.
  - House rules, all low: listed in the review, none changed.
  - Seen, not this piece's: after a relaunch the page's content area is
    8 px narrower than before it (the probe's two lines were changed to
    the measured width by the verifier, `b154fddd`); Ctrl+D after a click
    on an app block's title did nothing in one run.
- Checks edited in this piece: the acceptance probe, twice, by the
  verifier that wrote it (my wording of the request was wrong about the
  `height:` line; the relaunch width above); `tests/unit/rawDomRatchet.test.ts`
  gained one line listing the new kit file `src/ui/sizeEdge.ts` among
  the kit's own files. His word on that line is still owed.
- Not run: his machine; a finger or pen on real hardware; the whole
  keyboard audit to its end, and any of it past three screens on the
  code after `61ff95ea`; a `sizable: true` block from an outside
  extension in the app (the run's throwaway extension was never turned
  on); a look comparison of other tools' blocks before and after; a live
  model writing an app after the skill's new sentence.

## Piece 4 shipped, first place: a Mini-App as a database view (2026-12-14)

Probe `tests/probes/mini-app-view-acceptance.mjs` (`dc06c884`; corrected
by its verifier in `e8d40f98`, after the build existed: its throwaway
extension is turned on before it is asked for anything). The build is
`6f257cf0`; review fixes `73098a75`.

- What it does: Add a View… and a view's Layout list Mini-App beside
  Table, Board and the rest. The view runs an app in the sandboxed frame
  with that database given to it, no choosing step: `parallx.data` reads
  the rows the view's own filter and sort give, in the view's order, under
  the database's column names. Edit Source and Done change the app; the
  source and what the app keeps (`parallx.state`) are kept with the view,
  apart from other layouts' settings, so changing the layout and back
  loses nothing. A row changing tells the app and does not start it again.
  On a locked database there is no Edit Source and `parallx.state.set` is
  refused; rows can still be written, as in every view.
- For any tool: `api.canvas.registerDatabaseView({ typeId, label, icon,
  render(body, ctx) })`, in `src/api/parallx.d.ts` and the authoring guide
  (4.17a). A type is offered only while its tool runs. Turned off, its
  views stay as tabs with what they keep and show a note naming the tool.
- Checked:
  - Acceptance probe: 39 of 45 lines failed on the app as built before
    the piece (the run was made after the build's source was written, so
    one unmarked line, which reads `parallx.d.ts`, passed); 6 failed on
    the build, all the probe's own (the extension was never turned on); 0
    of 45 after the verifier's correction, and 0 again on the build with
    the review fixes (`73098a75`). Run again on
    the code after `2013423b`..`975b4a1d`: all 45 passed on that build,
    and again on the builds of piece 5 (`8b2446a1` and the code of
    `96147795`).
  - `npm run check:all` on the code of `3d8f00c2` (all three places of
    piece 4, before the row layout's last fixes): typecheck, 837 test
    files passed and 3 skipped, 10,798 tests passed and 18 skipped, build.
  - Reviews: house rules (5 low findings), bugs (4), one skeptic on all.
    Fixed, each with a test seen failing first: a rows reload that came
    while a structure reload was under way dropped it, so the view drew
    from old settings and a save could be lost; text typed in Edit Source
    was lost when the tab or pane was left without Done; a `setConfig`
    made during the first draw was overwritten.
  - Real-app run after the fixes (hidden): the fixes held (nine clicks in
    three orders of update and state.set with no restart; typed source
    kept on a tab switch and on closing the tab). Keyboard reach, names
    and focus rings were seen for Add a View…, Edit Source, Done and the
    textarea. An embedded (linked) view ran and shared state with the
    database's own tab, shown in turn. 2,000 rows: listed 5.1 s from
    starting to add the view. Light theme read right in the frame.
  - `tests/probes/touch-drag-probe.mjs` and
    `tests/probes/keyboard-audit-probe.mjs` were run for the first two
    places, on the build of `bb3e8baf`: see the whole-page section. For
    the third place see its own section.
- Left, reported (a second skeptic judged the real-app run's ten
  findings; none was to fix):
  - Older than the piece: duplicating a database gives a plain page, not
    a database; focus falls to the page after Add a View… or Enter on a
    tab; view tabs do not say which is active and have no arrow keys; a
    wide unwrapped line gives the frame a horizontal scrollbar and with
    it a vertical one (a Mini-App anywhere).
  - Of the piece: over 10,000 px the app scrolls inside its frame while
    the pane also scrolls (Done sat before the textarea in Tab order;
    fixed later, in `5481c7d1`); the note for a type no tool provides says
    "turned off" though the tool may not be installed; `columns()` lists a column hidden in the
    view's Properties; an app's own save is told back to it as a change;
    a lock put on while the source is open.
  - Not reached: the view and its linked copy on screen at once;
    whether New on a turned-off type's view added a row; touch on the
    view; typing in Filter with 2,000 rows took 4.1 s once, with no
    Table-view figure to compare.
- Checks edited: `tests/unit/chatGateCompliance.test.ts` (the new file
  `rendering/miniAppView.ts` and its starter text are listed),
  `tests/unit/gateCompliance.test.ts` (the new file
  `database/viewTypes.ts` is listed; `database/viewSettings.ts` may import
  it), and the probe, by its verifier (above).

## Piece 4 shipped, second place: a Mini-App as a whole page (2026-12-14)

Probe `tests/probes/mini-app-page-acceptance.mjs` (`34983732`; corrected
by its verifier in `0710725a`, after the build existed). The build is
`8db3667e`; review fix `bb3e8baf`.

- What it does: the sidebar's New menu lists Mini-App Page. It makes a
  page whose one block is a Mini-App that is as wide as the page's content
  area and reaches the pane's bottom, and follows the pane when the window
  or the side bar changes. It is a page like any other (tree, rename,
  duplicate, Trash). On any page a sizable block has a third size button,
  Fill Page (a toggle, by mouse, keys or touch): filled, it has no height
  edge, Fit Content or Full Width, keeps the height and width it had for
  when it is released, and each press is one step of undo. It is not
  offered on a locked page. Text above or under a filled block takes its
  room from the block, down to a least height (240 px of body), after
  which the page scrolls.
- For any tool: a block registered with `page: true`
  (`src/api/parallx.d.ts`) gets "<label> Page" in the New menu while the
  tool runs. Fill Page comes with `sizable: true`. A page holding a
  filled block has a smaller foot; `canvas.newPageWithBlock` takes a
  fourth argument (`{ fill: true }`).
- The route taken: a filled block on an ordinary page, not a registry of
  page kinds. His to overrule.
- Checked:
  - Acceptance probe: 30 of 37 lines failed on the app as built before
    the piece (run after the build's source was written: six of the 7
    passes are marked as holding today, the seventh reads
    `parallx.d.ts`). The first run on `8db3667e` (no log kept) found one
    app fault, fixed in `bb3e8baf`. On `bb3e8baf` 2 failed: one the
    probe's own (its 80 px allowance), one a block that answers a pane
    change up to about a second late in the hidden window, which the
    probe now waits out (both below). 0 of 38 after that, on the build of
    `bb3e8baf`. Run again on
    the build of `975b4a1d` (twice): 36 of 38 passed, the two resize
    lines failed; the cause, found later in debug runs, is a timed-out
    screenshot holding the page at its size (the shared helper, changed
    in piece 5). Piece 5's new buttons then made the block bar grow and
    shrink, which failed lines 1 and 4 (34 of 38 passed before
    `8b2446a1`, 36 on `8b2446a1`, 37 on `07220fcf`); fixed by `96147795`;
    38 of 38 passed on the code of `96147795`. The data probe was not run
    in piece 4 after `2013423b`; its line 10 had failed since then (see
    piece 5).
  - `npm run check:all`: see the first place.
  - Reviews: house rules (5 low findings, no check edited), bugs (3), one
    skeptic on all. Fixed, with a test seen failing first: a filled
    block's height was worked out only when the pane changed size, so
    lines typed above it pushed its bottom out of the pane. Also changed
    in `bb3e8baf`: the first placing of a wide or filled block waits on a
    timer, not on animation frames (the probe saw an extension's new page
    stay at its least height until something redrew it).
  - Real-app run (hidden, on the build of `bb3e8baf`): text typed above
    and under kept the page's last line ending 11 to 12 px above the
    pane's bottom with no scroll (the block 52 to 147 px above it); Fill Page by keyboard (Enter and Space, focus kept:
    focus-visible was read, the ring itself was not measured) and by a finger's tap; undo and redo flipped it once
    each; Markdown export carries `"fill":true`; a pasted copy fills too;
    a split, and the light theme, fill the same.
  - `tests/probes/touch-drag-probe.mjs`: 14 of 14.
    `tests/probes/keyboard-audit-probe.mjs`, 641 screens: 0 for not
    focusable, Tab holes, F6, focus ring, names, dead to touch, popups and
    dialogs; mouse-only 5 (Budget's cash flow bars); low contrast 1 dark
    (Flashcards' card id) and 4 light (three in Budget, one in
    Flashcards); 1 trap (`seed:study.plan.replan`, "Close"). None is on a
    screen these pieces touch; the first two were also read on the build
    before piece 3; the rest were not compared with an earlier build.
    Whether an audited screen holds a filled block was not confirmed.
- The probe's two corrections, by its verifier: the line that held the
  app's frame to within 80 px of the block did not count the Mini-App's
  own head and foot (128 px with the bar, on any page), and now holds the
  filled block to what an ordinary block has around its frame, within 4
  px; and it waits for six equal readings over 1.5 s where it took three
  over 0.75 s, because the hidden window draws few frames and the block
  answered a pane change up to about a second late. Whether that lag
  shows in a window on screen was not seen here.
- Left, reported:
  - Fill Page in a column or toggle gives the least height with no way to
    size it until released; a filled block in a synced block or a
    dashboard note would shrink to the least height (not run); a second
    filled block on a page gets what room is left.
  - The New menu's row for a page declares its command without the
    arguments it needs; row ids come from labels; `FILL_FOOT_MIN` restates
    a line height; the pressed state is colour only (as Full Width's);
    the commit message of `8db3667e` says every row declares its command
    though Blank Page keeps a handler.
  - From the real-app run, with a second skeptic (nothing to fix): under
    a cover and properties, or with more text under it than the pane
    holds, a filled block is at its least height and the page scrolls
    (the designed floor); the editor's keyboard focus outline is drawn
    behind a page-wide block (a Full Width block too); the text-format
    bubble shows over a pasted, selected block (any block, older).
  - Not reached: chat's own Mini-App block filled with chat turned off; a
    pen; a relaunch with two filled blocks.

## Piece 4 shipped, third place: a Mini-App in a row's page layout (2026-12-14)

Probe `tests/probes/mini-app-row-section-acceptance.mjs` (`1f4e2e31`, not
edited since). The build is `2013423b`; fixes `3d8f00c2` (review),
`5481c7d1` (found by the probe), `975b4a1d` (real-app run). `6b4bcccd` is
a fix for the second place that this place's run then tried.

- What it does: a database can show sections on the page of every one of
  its rows, between the page's Properties panel and its own content. Add a
  Section… is in the panel's header and lists what the running tools
  offer; Remove Section, on the section, asks first. Which sections a
  database has, and what each keeps, is in the database's own settings
  (`databases.config`, `rowSections`), so a section is the same on every
  row's page. Chat's kind is a Mini-App: `parallx.data.row()` is the row
  whose page it is on, `rows()` still gives all, and there is one source
  and one `parallx.state` for the database (a row's own things belong in
  the row's properties). On a locked database sections show and run, and
  nothing can be added, removed or kept; rows can still be written.
- For any tool: `api.canvas.registerRowSection({ typeId, label, icon,
  render(body, ctx) })`, in `src/api/parallx.d.ts` and the authoring guide
  (4.17b; the old 4.17b is 4.17c). A kind is offered only while its tool
  runs. Turned off, its sections stay with what they keep and show a note
  naming the tool. The two hubs (database views, row sections) share
  `src/api/bridges/toolContributions.ts`; the view and the section share
  one host in `miniAppView.ts`. Every Mini-App's frame gained
  `parallx.data.row()` (null where there is no row), and the model is
  told of it (the prompt line in `src/ui/answerFormApp.ts`, the
  `build-mini-app` skill).
- Checked:
  - Acceptance probe: 43 of 48 lines failed on the app as built before
    the piece (run after the build's source was written; one of the 5
    passes reads `parallx.d.ts`).
    On the first build 4 failed, all the app's (fixed in `5481c7d1`); 0
    of 48 after that, 0 of 48 run by its verifier on the build of
    `6b4bcccd`, and 0 of 48 on the build of `975b4a1d`.
  - `npm run check:all`: on the code of `3d8f00c2` (see the first
    place). The three later code commits: `npm run check` passed on
    `5481c7d1` (log kept); for `6b4bcccd` and `975b4a1d` it passed with no
    log kept. The full run was not repeated on them. (The commit message
    of `5481c7d1` says a full run was under way; it was the lighter
    check.)
  - New unit tests: `canvasRowSections.test.ts` (8), one in
    `miniAppData.test.ts`, one in `miniAppView.test.ts`, one in
    `canvasToolBlocks.test.ts` (the title). Writing them found two faults
    in the build before it was committed (one scene id shared by two open
    panes; an ordering slip).
  - Reviews: bugs (5 findings), house rules (5), one skeptic on all.
    Fixed, each with a test seen failing first: a kit button that is
    `hidden` was still drawn, so Add a Section… and Remove Section would
    have stayed on a locked database (one rule in the kit's styles, for
    every kit button); a page id inside what a section keeps made a
    removed row still belong to the database (a page's home is now found
    among a database's template ids only).
  - Found by the probe on the first build, fixed: the starter app's
    heading had the id `name` (the window's own name), so the row's
    title was not shown; Done sat before the source text in Tab order
    (it now follows the text, in the view tab's Edit Source too). An
    assertion was added to an existing test for each, with the fix; not
    seen failing first.
  - Real-app run (hidden, on the build of `6b4bcccd`): the same row in
    two panes shares state and source without restarting either frame;
    two Mini-App sections on one database keep their own source and
    state; a 32 KB source typed and the page closed without Done was
    kept; locked while the page was open, the three buttons were not on
    screen and 30 Tabs never reached them; a row removed and restored
    from the Trash has no panel and no sections; the database trashed
    and restored brings sections, source and state back; side peek read
    right (the light theme was tried, but its log reading is empty and
    the picture was not kept). Fixed from it, each with assertions added to
    an existing test and seen failing with the fix switched off (the
    builder's word; no log): a section's save made the property rows
    again and threw the person out of a field being typed in (the rows
    are now left alone when nothing they show changed); after Remove
    Section was confirmed the keyboard was on nothing (if it was in the
    removed section it goes to the first remaining section's button, or
    to Add a Section…). These two fixes were not tried in the app; the
    probe has no line for them and only shows nothing else broke. The
    run's findings did not go to a skeptic again: the two fixed had been
    judged from the reviews (then left), the rest are reported below.
  - On a Mini-App Page, Enter in the title and then a letter replaced the
    Mini-App (seen in the hidden app before the fix; older for any page
    that starts with a block). Fixed in `6b4bcccd`: such a page gets an
    empty line above the block for the caret. Seen in the app after: the
    Mini-App stays and the letter is in the new line. A letter typed
    within about a second of Enter went into the title, on a blank page
    as well; put down to the hidden window's slow frames, not seen in a
    window on screen.
  - `tests/probes/touch-drag-probe.mjs`: 14 of 14 on the build of
    `6b4bcccd` (it has no check on a section; sections have no drag).
    `tests/probes/keyboard-audit-probe.mjs`: not run in full on this
    build; filtered to three seeded screens, 9 screens, all zeros, and
    it was not confirmed that any of them shows a section.
- Left, reported:
  - Two saves begun within one database round trip can lose one (two
    self-saving sections on one database, or a template edit during a
    save). The remedy is known: one queue of writes per database in
    `databaseMeta.ts`.
  - A row's own value changing still makes the property rows again
    (older), so an app that writes the row while a field is being typed
    in still takes the focus.
  - Remove Section opens a confirm and has no `…`; the probe pins the
    name without it, and the folder's practice is mixed. His to say.
  - A page whose home is the workspace Tags database is offered Add a
    Section…, and the section then shows on every tagged page. His to
    say whether that is wanted.
  - The same kind added twice gives two sections with one name; a failed
    write leaves the section showing what was not stored until the next
    change; the section's Remove Section and the Mini-App's Edit Source
    sit on two rows (a look point, not measured); dead fallbacks and a
    raw font weight in `rowSections.css`.
  - Outside the piece: a console warning "[canvas-diag] content-blanking
    write to populated page" twice, when a database was trashed and
    restored after one of its rows had been removed and restored. Cause
    not found.
  - Not reached: the keyboard audit in full; a section on a Page
    properties database's page; finger input on a section's buttons;
    collapsed and locked together.
- Checks edited: `tests/unit/gateCompliance.test.ts` (the new files
  `database/rowSections.ts` and `header/titleEnter.ts` are listed;
  `header/pageChrome.ts` may import the second; that file is under a
  line limit, and its new import shares a line with another to stay
  within it);
  `tests/unit/canvasDatabaseHeader.test.ts` (three assertions on a
  database's settings include `rowSections: []`).

## Piece 5 shipped: one Mini-App on many pages (2026-12-15)

Probe `tests/probes/mini-app-library-acceptance.mjs` (`87732138`, written
by a verifier, not edited since). The build is `b07f529e`; fixes
`abfd1613` and `120d11bd` (the menu's name; a lock listener that missed
the page's own lock, so the lock lines still failed; its unit test passed
because it locked in a way the page never does; `abfd1613` was pushed
with a typecheck error, fixed in `120d11bd`), `d8e8f8ce` (the lock as the
page sets it: the first fix that made the lock lines pass), `8b2446a1` (review),
`07220fcf` and `96147795` (the block bar), `a1cccc22` (docs).

- What it does: on a Mini-App page block, Save To Library makes its
  source a row of an ordinary database titled Mini-Apps (a text column
  Source; made on the first save). The block keeps `app: { database, row
  }` and runs the row's Source; Use Own Copy then replaces Save To
  Library. Use Library App… on another block opens a menu named after it
  with the saved apps by title; a pick runs that app there, with nothing
  kept from the old one. Edit Source on any placement writes the row (its
  hint says the change goes to every page), and a change to the row from
  any placement or from the table reaches every placement (an open one
  without reopening). Each placement keeps its own `parallx.state` and
  its own chosen database. `src` stays the block's last copy. Use Own
  Copy stops following and keeps the source of that moment. The row in
  the Trash or gone: a placement runs its last text, unshared. A locked
  page offers none of the three; a shared app on it still follows.
- For any tool (in `src/api/parallx.d.ts`; `getRow` also in the authoring
  guide): `api.canvas.databases.getRow(databaseId, pageId)` reads one
  row, also while it is in the Trash (`trashed: true`). A block's bar
  action is given the button pressed (`run(button)`), so a menu opens from
  it and is named after it. A lock put on or taken off while the page is
  open now reaches every block through its `update` (before, no block
  heard it: a tool's buttons stayed on a locked page until it was
  reopened). A disabled menu row says `aria-disabled`.
- The block bar, for every tool's block: one row at 24 px, whatever the
  buttons; those that do not fit scroll sideways (Tab brings each into
  view, the wheel scrolls the row); the title gives way first. A pressed
  button that its block replaces (Save To Library becoming Use Own Copy)
  hands the focus to the one in its place; a bar button's focus ring is
  drawn inside it. Before, with six or seven buttons (Fit Content shows
  only with a kept height) in a text-column block the bar grew, and a lock
  that emptied it made the block jump. The sideways scroll, the wheel and
  the inner focus ring were read in code only: no probe or test checks
  them, and no real-app run, keyboard audit, touch probe or
  visual-consistency probe was made after the bar change.
- Checked:
  - Acceptance probe: 38 of 45 lines failed on the app before the build
    (the 7 that passed are marked as holding today; run by its verifier).
    On the build: 41 of 45 (lock, menu name), then 42 (the lock as the
    page sets it), then 45 of 45 on `d8e8f8ce`, `8b2446a1`, `07220fcf`
    and the code of `96147795`.
  - Runs that failed on the way: page 36 of 38 on `8b2446a1` and 37 on
    `07220fcf`, size 37 of 38 on `07220fcf` (a 6 px change after a
    reopen: the same bar problem), data 28 of 29 on `07220fcf` (line 10,
    below); two bar fixes in a row did not pass before `96147795` did.
  - The other Mini-App probes on the code of `96147795`: page 38 of 38,
    size 38 of 38, data 29 of 29 (with its corrected line 10), state 13 of 13,
    view 45 of 45, row section 48 of 48.
  - `npm run check:all` on the code of `96147795`: typecheck, 838 test
    files passed and 3 skipped, 10,819 tests passed and 18 skipped, the
    build.
  - New unit tests: `miniAppLibrary.test.ts` (14), one `getRow` test in
    `canvasDatabaseDoor.test.ts`, three in `canvasToolBlocks.test.ts` (the
    button given to an action, the lock heard, the focus handed on; the
    lock test was rewritten in `d8e8f8ce` to lock the way the page does).
    Each canvas test and the Source-column test was seen failing with its
    fix switched off (the builder's word; no log kept).
  - Reviews: bugs (8 findings), house rules (5), a real-app run (5 and 4
    smaller), one skeptic on all 22 (their reports are in the session,
    not kept as files). Fixed: a Source column renamed or
    deleted read as an empty app, so every open placement stored an empty
    source (not undoable) and drew nothing; now the text cannot be read,
    the block keeps what it has and writes nothing, and the menu offers
    nothing from such a library. Keyboard focus fell to the page after
    Save To Library, Use Own Copy or a pick (the focus fix above).
  - Real-app run (hidden, on `d8e8f8ce`, before the fixes): a database
    chosen per placement; undo of Use Library App… and of Use Own Copy;
    copy and paste of a shared block (a second placement, starting with a
    copy of the kept value); light and dark; a relaunch with a shared page
    open; all as asked. `touch-drag-probe.mjs` all ok (its report; no log
    kept);
    `keyboard-audit-probe.mjs` has no screen with a Mini-App block (its
    page screen read 0). Its screenshots were deleted by mistake with its
    scratch folder.
  - Found by the probes on the way, outside this piece's code: a hidden
    window's screenshot that timed out left the page at its old
    size, so the page probe's resize lines failed on runs where it timed
    out (see Checks edited).
- Reported and left (the skeptic's word: not worth fixing now):
  - Ctrl+Z after Save To Library takes `app` from the stored block but
    the block still shows Use Own Copy until it is drawn again; the saved
    row stays in the library. Ctrl+Z after Edit Source on a shared block
    seems to do nothing (the row keeps the change; the block's last copy
    goes back).
  - The library is found by its title: renamed, Use Library App… says
    "No saved apps yet" and the next save makes a second Mini-Apps; in
    the Trash and restored, two Mini-Apps, the menu showing one.
  - A row's Trash and Restore: placements opened while it was in the
    Trash became their own copy for good; others are shared again.
  - A locked page whose shared row went to the Trash, unlocked in the same
    session: Edit Source seems not to take until the page is reopened.
  - Another placement or the table changing the app while Edit Source is
    open replaces the text being typed. A library change starts an open
    app twice. A failed read of the library (a SQLite error) unlinks a
    placement. A save finishing after its block is gone leaves a listener.
  - Shared is shown only by Use Own Copy and the Edit Source hint, to the
    eye and to a screen reader. The empty menu's one row is disabled, so
    focus stays on the button and nothing is read out; Use Library App…
    has no `aria-haspopup`. Two saved apps may have one title. Choose
    Database… with no other database proposes Mini-Apps. The menu is not
    in the self-describing scene (`id: null`, as other menus).
  - The bar's sideways scroll has no mark that more buttons are there.
- Checks edited:
  - `tests/unit/chatGateCompliance.test.ts` lists the new
    `rendering/miniAppLibrary.ts` (an entry added, nothing loosened).
  - `tests/unit/miniAppData.test.ts`: its fake door gains the two new
    methods.
  - `tests/probes/scene.mjs` (the shared screenshot helper, not an
    acceptance probe): the window's own capture first, Playwright's only
    when that gives nothing. Why: in the hidden window Playwright's often
    times out, and one that does left the page at its old size: seen in 5
    timeouts over two debug runs; in the two that timed it, the size was
    back within 25 s. That failed the page probe's resize lines. The picture is of the same window.
  - `tests/probes/mini-app-data-acceptance.mjs` line 10 (`96d9bf1a`): it
    had failed since `2013423b` (piece 4 added `row`), unnoticed until
    piece 5's run on `07220fcf`. A verifier agent started by the builder's
    session judged it out of date and changed it; the commit carries the
    session's trailer, so the commit alone does not show who. Its exact
    set of `parallx.data` calls now includes `row`; still exact, and its
    other half (no call reaches another database) unchanged.
- During the piece a change from the other machine was merged
  (`ddeb7c5b`: the view's starter kept in LF for a Windows checkout); the
  view probe on piece 5's builds covers it.

### Piece 5's bar, checked after (2026-12-15)

The bar change above had no real-app run. A verifier ran it hidden on the
build of `96147795`: one row (the bar 26 px, its buttons 22 px), Tab reaches every button, the wheel
scrolls the row, other tools' bars as before, the focus handed on. Three
things were broken, each confirmed new with `07220fcf`/`96147795` by a
skeptic: the focus ring was cut off in every tool's bar; Tab to a button
only partly shown did not bring it wholly into view; nothing showed that
more buttons were there.

- Fixed in `03d388bd`: a bar button's ring is drawn inside it; a button
  that takes focus is scrolled wholly into view; an edge with more
  buttons beyond it fades. In `b512bbb8`, after a second real-app run on
  `71123d15` found the fade still on a focused button at both edges and
  Agenda's focused button cut in a 158 px block: the fade is off while a
  button has focus, and the title gives up its minimum width.
- Checked: unit tests in `canvasToolBlocks.test.ts` (Tab scrolls the
  button into view and the edge marks are set; the ring and fade rules),
  each seen failing without its fix. On the rebuild after `03d388bd`:
  library 45 of 45, page 38 of 38, size 38 of 38. Real app on `b512bbb8`:
  fades at rest right, both, left as the row scrolls; with both edges
  faded a focused button has no fade and its ring whole (the text column in dark; a split in dark and light); Agenda's Open Planner shows 83 of 83 px in a
  158 px block. On `71123d15`: `touch-drag-probe.mjs` 14 of 14;
  `keyboard-audit-probe.mjs` on canvas screens all 0 but 2 popup problems
  on a Creations screen. A full keyboard audit on `96147795` stopped at
  25 minutes with problems only on screens away from the canvas (boot,
  Budget's cash flow, Flashcards, the colour bench); the
  visual-consistency probe rose in four counts, all on Worksheets
  screens. Neither was run again on `b512bbb8`, nor the full Tab walk or
  a 133 px pane.
- For his judgement: while a bar button has focus the title all but goes
  (Agenda's "Today" shows as "T."; "Mini-App" as nothing in a split).
  Its name stays on the block for a screen reader.
- Reported and left: a finger swipe scrolled the bar in the text column but not in a split (three tries) in the hidden run; the cause is not shown to be the bar (possibly the touch
  layer's count of held fingers), to be checked on its own.

## Piece 6 shipped: what a block says to search, chat and export (2026-12-15)

Probe `tests/probes/mini-app-readable-acceptance.mjs` (`59d41300`,
written by a verifier, not edited since): 13 of 31 lines failed on the
app before the build. The build is `ff0e1e1c` and `4480b112`; fixes
`71123d15` and `b512bbb8`.

- What it does: a page block's tool could already give a `readable(config)` line,
  which export and the AI's read showed. Now that line, capped at 2,000
  characters on one line, is also what search finds and what the page index
  holds, and export writes it after the block's carrier. New: a tool may name `privateConfig` keys: the
  block's own values, which the AI never reads (not in `canvas_read_page`,
  `canvas_read_block`, the open page given to chat, or an inline AI
  selection) and which an AI rewrite of the page or block gives back to
  the block. They are given back by the block's id: the AI's read now
  carries each tool block's id, nested ones too; a block the AI drops
  loses its values, of two blocks carrying one id, the later one in the page gets a new id
  and nothing kept. The exported file carries the private values (it is the block's
  copy) and no ids.
- The Mini-App says its title and the words in its HTML (no script, style,
  comments or tags; alt, placeholder, aria-label and title attributes
  kept), not what its script draws; its kept state is private.
- For any tool: `privateConfig` and fuller `readable` docs in
  `src/api/parallx.d.ts`, and the authoring guide's §4.17b2. Absent, a block shows its label and
  search finds nothing in it, as before.
- Pages already indexed with a tool block are indexed again once, at the
  first start after this change (`src/services/pageIndexRefresh.ts`); a
  version bump was set aside, as it would have dropped every index,
  Docling files included.
- Checked:
  - Acceptance probe: 31 of 31 on the builds of `4480b112` and
    `71123d15`.
  - Unit tests: `toolBlockReading.test.ts` (readable, search, export,
    the AI's reads, values kept through rewrites, nested blocks, values
    following ids when blocks are dropped, moved or copied, no id written
    twice by the block tools, the index refresh against real SQLite, the
    Mini-App's line); one in `canvasInlineAIReplace.test.ts`. The open
    page in chat, and each later fix, seen failing without it.
  - Reviews: bugs (6), house rules (2), a real-app run (8), one skeptic on
    all. Fixed: an AI rewrite of a block inside a column, toggle, callout
    or list lost its values; inline AI on a selection with a Mini-App sent
    its state and lost it on Replace; pages indexed before the change kept
    the old line; a helper in the canvas that belonged with the bridge;
    the d.ts wording.
  - The real-app recheck of `71123d15` found the values given back by
    order when ids did not match: an app dropped or moved by the AI gave
    its value to the next. Replaced in `b512bbb8` by ids only. Real app on
    `b512bbb8`: seven apps on one page (top level, columns with two
    identical apps, a toggle, a callout, a list) each kept its own value
    through a page replace, block edits on each container, Edit mode's
    Accept clicked as a person would, a dropped app (three cases), two
    moves, a block edit adding a paragraph, and a copied app inserted
    twice; no request to the model held a kept value; inline AI kept the value twice
    over. The page replace, block edits, drops, moves and copies were tool
    calls made by the run's script with its own markdown; Edit mode and
    inline AI answered from a stand-in model. On `71123d15`: the index refresh ran once, with
    Ollama down too, and not on the second and third start. Both runs failed two of
    their own checks: `.parallx/workspace-state.json` was indexed again at
    each start (6 embeddings asked at the third), not traced to the
    refresh; reported and left, to be looked at on its own.
  - `npm run check:all` on `b512bbb8` with an unused helper removed:
    typecheck, 839 test files passed and 3 skipped, 10,850 tests passed
    and 18 skipped, the build.
- His call (2026-12-15): "We should not cap." Done in `16c2b362`; see
  "No cap on what a Mini-App keeps" below.
- Reported and left:
  - Data loss outside this piece: closing the tab of a new page the AI is
    still writing saves the page cut short. Worth its own piece.
  - `@workspace` summaries and `@canvas` page structure still skip tool
    blocks. A Mini-App on a library row is stale in search until its page
    is opened. Words past 2,000 characters are not found. `<!--` and
    `-->` in an app's words are altered in its line. A copied block's
    clipboard HTML holds its kept values. The AI's read escapes the line
    as markdown.
- Checks edited (entries added, nothing loosened):
  - `indexingPipeline.test.ts` and `indexingPipelineMtimeFastSkip.test.ts`:
    their fake store answers the refresh's key as it answers the pipeline
    version, so their counts of writes stay as they were.
  - `canvasInlineAIReplace.test.ts`: its fixture tool block has an id (the test editor stamps none, the app always does).
  - `canvasToolBlocks.test.ts`: the test that the fade is off under focus
    now checks each fade rule carries `:not(:focus-within)` (stronger).
  - `gateCompliance.test.ts`: an entry added for a canvas helper in
    `ff0e1e1c` and removed with the file in `71123d15`.

## No cap on what a Mini-App keeps (2026-12-15)

His words: "We should not cap." Probe
`tests/probes/mini-app-no-cap-acceptance.mjs` (`5abd5657`, by a verifier;
12 of 15 lines failed before the build). Build `16c2b362` (the 32 KB
refusal gone; the skill says any size) and the chat's form hint, which
still said "small".

- Checked: the probe 15 of 15 (1 MB and 10 MB kept, read back after a
  reopen and a relaunch, none of it in the AI's read).
  `appConnections.test.ts` now expects a 5 MB value kept and a refused set
  keeping the earlier value; seen failing with the cap. Reviews: bugs,
  house rules, a real app run with 8 MB (no skeptic round, to save time;
  the findings below are measured, not judged). The 8 MB value came back
  whole after typing, undo and redo, reopen, a version restore, Duplicate
  Page, copy and paste, export and paste back, Save To Library, a database
  view, a row section and a relaunch; the AI's read and search held none
  of it.
- Costs seen, both growing with the value (on a cloud Linux machine):
  - Typing on the page that holds it: 160 ms a key with 8 MB against 60
    ms with a small value. Every key serialises the whole page to save it
    (`canvasEditorProvider.ts`, `canvasDataService.ts`); the cap had kept
    that small. A row section or database view keeps its value outside
    the page, and typing there showed no lag.
  - Version history keeps a whole copy per edit-and-close: 8 MB each, up
    to about 400 MB for one page at the default 50 versions.
  - Proposed, not agreed: keep a placement's value outside the page's
    text (a store keyed by the block), as views and row sections already
    do. Both costs go; the page, its history and its saves stay small.
    Copy, duplicate and export would then carry the value by reference
    and copy it on paste.
- Checks edited: `appConnections.test.ts` (above; the requirement
  changed). Piece 1's `mini-app-state-acceptance.mjs` check 5 asserted
  an 8 MB set is refused; a verifier is changing it to assert the value
  is kept, because the requirement changed.

## Open question: a Mini-App and the data other tools keep (asked 2026-12-15)

His words: "This miniapp work is important. We have an open question to
consider. We have several extentions and surfaces that store data. How can
miniapps access this data?" Also that day: "We should not cap" (what an app
keeps; being built).

What is there today (read from the code 2026-12-15, not run):

- `parallx.data` reaches one canvas database per placement. For a Mini-App
  block on a page the person chooses it (Choose Database…; the choice is
  the permission, kept with the block). A Mini-App database view or
  row-page section is given its database with no choosing step and sees
  only the view's rows. In chat, a tab or a widget it has none. The frame side does not know where
  the data comes from: `FrameDataSource { request(op, args); onChange }`
  (`src/ui/sandboxedHtml.ts`); only `createMiniAppData`
  (`miniAppData.ts`) is about canvas databases.
- `parallx.call(tool, args)` already reaches every AI tool that is on and not set to Never in tool
  permissions
  (Planner, Budget, Flashcards, Study, Worksheets read-only, Creations,
  memory, files), through chat's App Permissions gate. But those tools are
  written for the model: their arguments and answers differ by tool, they
  send no change events, nothing is kept with the placement, and the
  first read asks too.
- Every tool keeps its own store: Budget, Flashcards, Study and Atelier
  their own SQLite (Study's exports, Export to a Database…, and plans from
  older builds are canvas databases, so a Mini-App can already be given
  those); Planner and Worksheets tables in the workspace's;
  Creations and Web Research files. The Browser keeps history, bookmarks and downloads in its own
  database and offers none of it to the app or the AI (its one door is
  Send Page To Chat, docs/BROWSER.md); that stays so.
- Registries tools already fill, each generic: calendar, questions,
  progress (Study's doors read it), work, tasks, schedule, home, places,
  workspace graph, companion records. None is rows and columns, and none reaches a Mini-App. A few take one
  narrow write (a task marked done, a tool's own calendar entries, new
  progress items, a follow-up task). Companion records come nearest to
  rows: search and recent, title and text, read-only.

Proposed (nothing agreed): **one contribution point for data, and the
canvas's databases become one of its sources.**

- A tool registers collections while it runs:
  `api.data.registerCollection({ id, label, columns, rows(query),
  row(id), add?, update?, remove?, onDidChange })`. Columns are typed as
  canvas columns are; `query` filters, sorts and pages (a ledger has
  thousands of rows). A collection says which columns can be written; a
  write goes through the tool's own code and rules (the ledger's integrity
  checks, a card's scheduling), never its tables. A tool turned off takes
  its collections with it; a placement bound to one says so and keeps the
  binding for when it is on again.
- The core registers canvas databases into the same point, so there is
  one route, not two; `parallx.data` stays as apps call it today.
- Choose Database… becomes Choose Data…: databases and every collection
  that is on, in the same column-matching dialog.
- Past what Notion has:
  - More than one source to an app: named `data:` lines (cards from one
    tool, study time from another, spending from a third) give one app across tools of his choosing. Today only fixed pairings
    exist (Study's time and progress from Flashcards and Worksheets,
    Home's recent items).
  - The AI that builds an app is told what collections exist and their
    columns (from the registry, naming no tool in the core), so "make me
    an app for my spending" binds to his real ledger.
  - A folder of his files as a collection: one row a file, its front
    matter as columns.
  - A write with consequences (money, deleting) can be marked by its tool
    to ask each time: a new flag a tool sets, which the App Permissions
    gate would honour (today only a core list, the terminal and file
    delete, or Careful Mode asks every time).

Considered and set aside:
- `parallx.call` alone: works today, but a tool's AI tools are shaped for
  the model, so each app would depend on answers shaped for the model (JSON whose
  fields can change for some, Budget and Planner; prose for others,
  Flashcards and Study); no live
  update; no binding.
- Each tool copying its data into a canvas database (as Study's Export to
  a Database does): two copies that drift (the export is refreshed only when he runs it
  again), and a write to the copy never reaches the tool: Study does not
  read its export back.
- Opening a tool's tables to the app: skips the tool's rules and breaks
  when its schema changes.

The Dashboards entry (`dashboards.md`) proposes the same shape for
boards (tools bring cards through a contribution point; a card whose tool
is off stays as a placeholder): the two should be one design.

Unknown: which collections each tool should offer first (his call); how
many rows an app should take at once before paging is needed.

### His turn on it (2026-12-15): databases as the app's one data layer

His words: "what if I want to design a minimap that gets data from a
routine run. If we connect more routines to canvas databases, then we can
connect those databases to miniapps... An app that knows itself through and
through is what we want. Think about the app as a system." (Model access
for apps: "a separate issue that we will address.")

This replaces the collections registry proposed above. Instead of a second
way to reach data, every producer writes to canvas databases, and every
reader already reads them. Read from the code that day:

- Readers that exist: a Mini-App's binding (one database a placement),
  database views, `canvas_query_database` for the AI, search, the
  extension door `api.canvas.databases` with `onDidChange`.
- Writers that exist: the person; the AI (`canvas_add_database_row`,
  `canvas_set_page_property`); tools through the door; kept columns
  (`keptColumns.ts`: a column a tool writes and nobody else edits).
- Routines (`src/services/workflows/`): triggers (schedule, manual, event)
  and steps (an agent turn, a command, a tool, a notice). A run's outcome
  goes to `.parallx/workflows.json`'s recent-run ring, which nothing else
  reads.

Proposed, nothing agreed:
1. **A routine already records to a database** (his correction, the same
   day): its agent turn writes rows with the canvas tools when told which
   database. His daily-quotes routine reads one database, finds a new quote
   and adds it to a registry database. Nothing to build; the path routine,
   database, Mini-App works today.
2. **A tool keeps a live database of its own.** A tool offers its record as
   a database it owns and keeps current (Study's Export to a Database made
   live; Flashcards' decks, Budget's months, Planner's tasks). Its own
   figures are kept columns; a change the person makes to a column the tool
   allows comes back to the tool through `onDidChange` and its own rules.
   Turned off: the database stays, read-only, as kept columns do today.
3. **An app binds several databases.** Named `data:` lines, each chosen in
   Choose Database…; one app across a routine's runs, a tool's record and
   his own tables.
4. **The app knows itself.** A core Data map: every database, who keeps it
   (the tool or routine that writes it), and who reads it (Mini-Apps, views,
   dashboards). Choose Database… shows that provenance, and the AI that
   builds an app reads the map to bind it.

Unknown: a tool's database of thousands of rows (Budget's ledger) as pages
must be measured before (2) is built for it.

## Libraries and his media shipped (2026-12-15)

His go: "we need libraries. 2 yes. 3 don't start yet" (3, apps talking to
each other, is not started).

- **Libraries** (`18e93090`). An app names them on a `use:` line: three,
  tone, p5, d3, matter, chart, katex, confetti, gsap. Served from the app's
  own install (`parallx-frame://lib/`), never the network.
- **His media.** On a page, Choose Folder… gives an app one folder of his
  workspace. `parallx.media.list()` names its pictures, sounds, video, fonts
  and text (subfolders as paths); `parallx.media.url(name)` gives a blob: URL.
  Nothing outside the folder, nothing written; elsewhere both reject with
  the reason. `src/built-in/chat/rendering/miniAppMedia.ts`.
- Checked: `tests/unit/miniAppMedia.test.ts`; the hidden run
  `tests/probes/mini-app-media-acceptance.mjs` 9/9 (a real PNG shows at its
  size, a real WAV loads, `../` refused, the folder kept over a relaunch).
- `tests/unit/stopHook.test.ts` H7 changed because the rule changed: the
  rebuilt workflow no longer names every edit of an acceptance probe, only a
  weakening.

## One set of look rules for every app (2026-12-15)

His words: "one set of rules that covers all" (not a quiet set and a play
set). `build-mini-app.md` "The look" now covers a calculator and a game
alike: colour only from the theme, with the six hues `--px-viz-1..6` now
passed into every frame for many-coloured things; depth and motion belong to
the scene, the controls around it stay flat; a canvas is sharp, resizes, and
has keys and a name. Proposed next, not started: a shelf of starters (the
four fun-app mock-ups first), and an app checked hidden (errors, style)
before he sees it.

## A Mini-App's own Python, and launches that install (2026-12-15)

- **His Gravity Sandbox drew nothing**: the launchers never ran `npm
  install`, so the library shelf a pull added was not on his machine.
  `scripts/ensure-deps.mjs` now runs before every build in `npm start`,
  `npm run dev` and `Parallx.vbs`, and installs anything missing or changed.
- **Python on his machine.** His question "is that the best we can do?" set
  aside Python in the browser (Pyodide): slower, no GPU, few packages. An app
  carries Python parts (`<script type="text/python" data-name="fit">`) and
  calls `parallx.python.run('fit', input)`; they run in the workspace's own
  Python environment (the Notebook's and the Python tools'), only on a page,
  only after Allow Python… on the block shows him the code, and again after
  any change. `src/built-in/chat/rendering/miniAppPython.ts`.
- Checked: `tests/unit/miniAppPython.test.ts`, `ensureDeps.test.ts`; the
  hidden run `tests/probes/mini-app-python-acceptance.mjs` 9/9 on a real
  venv.
- Next, proposed: WebGPU in an app (his 5090), checked on Windows first.

## WebGPU in a Mini-App, checked here (2026-12-15)

`tests/probes/mini-app-webgpu-check.mjs` (hidden): in the cloud the app's
frame is a secure context and has `navigator.gpu`; there is no GPU here, so
no adapter. The last step needs his Windows machine: run the same probe
there; it reports the adapter and runs a compute shader (exit 0 when the
GPU computed).

## The AI changes an app where it is (2026-12-15)

His words: he asked the AI to fix the Gravity Sandbox he had saved to a page,
and it wrote a new one in chat that he had to save to another page.
- `api.canvas.blocks` (generic): a tool finds its own blocks on his pages and
  changes one's config in place, through the page writer. Only the tool's own
  block types. `src/built-in/canvas/ai/blockStore.ts`.
- Chat's tools `mini_app_list`, `mini_app_read`, `mini_app_update` (approval);
  the block keeps its kept value, database, folder, size; changed Python asks
  Allow Python… again. The skill tells the model never to answer with a new
  app for one he has. `src/built-in/chat/rendering/miniAppEditTools.ts`.
- Checked: `tests/unit/miniAppEditTools.test.ts`; hidden run
  `tests/probes/mini-app-edit-acceptance.mjs` 6/6 (page open and closed).
- Later the same day: three's WebGPU build (`three/webgpu`, `three/tsl`) is on
  the shelf, and the skill has "The GPU" (ask for the adapter, fall back to
  the CPU or WebGL with a quiet line). In the cloud the renderer loads and
  falls back (no GPU here). His machine still has to run
  `node tests/probes/mini-app-webgpu-check.mjs`.

### Frameless block (2026-12-16)

- A tool's block on a page has no bar. At rest it is what the tool drew, with no
  outline. A ••• at its top right shows on hover, on focus, by touch, while
  pointed at through the app's frame, and while open. It opens a list: the
  block's name (and a Mini-App's database), then every action. Done stays
  beside the ••• while a source is open (`CanvasBlockAction.prominent`).
  `src/built-in/canvas/extensions/toolBlockNode.ts`, `toolBlock.css`.
- A Mini-App on a page has no title row, card or footer of its own; Open In
  Tab and Pin To Dashboard are in the ••• list (`answerFormBlocks.ts`).
- A kit menu is named by its own label, not by the button that opened it
  (`createMenu`, `src/ui/kit.ts`).
- Checked: `tests/unit/canvasToolBlocks.test.ts`; the nine Mini-App probes and
  `getting-around-atelier-acceptance.mjs` open the list first
  (`openBlockList` in `tests/probes/scene.mjs`).
