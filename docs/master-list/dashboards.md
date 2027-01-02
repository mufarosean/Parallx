# Dashboards: reimagined as a place to brainstorm and link work

**His words (2026-11-10, spelling corrected):** "Dashboards were my
attempt at designing custom dashboards for myself." "My current problem
with dashboards is that I really, really do not use them. I want to
reimagine them as a brainstorming space or a place to link different
work. Something to unify the painting plans, the AI workflows, the
mindmaps, etc." "Do you remember how Atelier created the plan
dashboards, think of them that way, but for all pieces of the app. If
what I want is to build a static view, then why not build it into the
app." "I believe the real question is, are we being redundant here?"
"Let's think through that thoroughly. For now, we focus on home."

**What it is.** Not a board of static widgets (a static view worth
having is built into the app; the daily ones become the Daily Brief).
A working surface where pieces from different tools sit side by side
and are linked: a painting plan, an AI workflow, a mind map, pages,
files. Atelier's plan boards are the model, widened to every tool.

**His words (2026-11-12, spelling corrected):** "When it comes to
dashboards, we should research online. I want something that is unique,
robust, while doing all the basic things. Think of a whiteboard, an
online whiteboard."

**Research, first pass (2026-11-12, read from each vendor's own pages
that day; what was not read is said).**

- *The basics, as FigJam, Microsoft Whiteboard and Apple Freeform name
  them:* sticky notes, text, shapes, connector lines (straight, elbow,
  curved), pen and highlighter, images, files, links, tables, sections
  that hold and move what is in them, lock, bring to front and send to
  back, group, align and tidy up, pan and zoom, templates, comments.
  Miro was not read (its help centre refused the fetch). Whether a line
  stays attached when its object moves is not said in the pages read.
- *Boards for linking work (Heptabase, Obsidian Canvas, Scrintal,
  Milanote, Kinopio, AFFiNE):* Heptabase: "The same card can be placed
  on multiple whiteboards at the same time", "Whiteboards do not own
  cards", a card lists the boards it is on and jumps to its place there,
  search within one board, sections, boards inside boards. Scrintal:
  links between items are global, connector lines "only exist on the
  specific board where they're created". Obsidian: a card can be
  narrowed to one heading of a note; lines carry direction, labels and
  colours; zoom to fit; boards are saved in the open JSON Canvas format.
  AFFiNE: a page and its canvas are two views of the same blocks.
  Milanote: boards nest like folders; a copy is the default and syncing
  is opt-in, for notes only.
- *Engines:* tldraw's licence permits "use only in development"; a
  shipped app needs a paid key, or a discretionary hobby key that shows
  a "made with tldraw" watermark. Excalidraw is MIT but a React drawing
  tool; whether app content can live inside one of its elements was not
  found. BlockSuite (AFFiNE's editor) is web components, MPL 2.0 by its
  README, and calls itself early stage. JSON Canvas 1.0 (2024-03-11,
  MIT) is a file format only: text, file, link and group nodes, edges
  with sides, ends, colour and label. Logseq's page was too large to
  read.
- *In the app already:* `src/ui/nodeCanvas.ts`, one pan and zoom surface
  with draggable nodes, labelled edges, selection and the keyboard's way
  to all of it, whose nodes are drawn by whoever uses it. Taken out on
  2027-01-02 with the step editor, its only user; git has it at `6e363870d`.

**Proposed bar (2026-11-12). Claude's proposal, shown to him; he said
"document to master list", which records it and agrees nothing.**

- *The floor:* everything in the basics list above. Two of them are in
  question for a one-person app: pen drawing and comments.
- *Taken from the linking boards:* one item on many boards, with a list
  on the item of the boards it is on and a jump to its place
  (Heptabase); links that hold everywhere beside lines that belong to
  one board (Scrintal); a card narrowed to one heading of a long item
  (Obsidian); boards inside boards (Milanote, Heptabase); search within
  one board and zoom to fit.
- *What would make it Parallx's own.* In the products read, a card is a
  note, a file or a web link; none of the pages read shows live items
  from many tools on one board.
  1. A card is the real thing: a page, a database view, a worksheet, a
     painting plan, a workflow, a deck, a PDF at a highlight, a chat. It
     opens in place and is never a copy.
  2. Tools bring their own cards through a contribution point, while
     they run. Turned off, a tool's cards stay in place as placeholders
     and return when it is turned on. The board knows no tool.
  3. The existing widgets (clock, notes, image, AI) become cards, so
     today's dashboards move onto boards and nothing saved is lost.
  4. A board is its own surface, not a kind of canvas page: a page reads
     top to bottom, a board is free space. They share items, not layout.
  5. The model works on the board: select cards and ask; the answer
     lands as a new card that can be deleted.
- *Built on:* the app's own `nodeCanvas`, not an outside engine. A
  board's file shape kept close to JSON Canvas so boards can be
  exported and imported.

**Status.** No design, no build. Owed from him: whether the floor is
right (pen drawing, comments); whether the five points describe the
board he means; whether widget dashboards retire once boards exist.
Owed from research: Miro, and how each product looks, from
screenshots; whether lines stay attached to moved objects in the
products read; how Atelier's plan boards are built
(`ext/media-organizer/plan-shell.js`, not yet read).
