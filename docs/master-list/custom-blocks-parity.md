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
