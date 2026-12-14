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
