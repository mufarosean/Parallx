# The AI's tools: no room for silent damage

**His words (2026-12-29):** "I have noticed an issue with canvas edit
tools. AI often will edit the blocks it wants to edit, but accidentally
clear out the other blocks and say it has finished its work. I have had to
remind AI to check the page it edits at the end to ensure the edits are
good. Is there something we can do in the tools to help avoid this issue?
This has gotten me thinking that we need to assess all built tools,
especially ones that we built early on, to ensure that they are powerful
and robust and leave no room for errors."

## Why it happened

- `canvas_edit_page` replaced the whole page unless told otherwise, so a
  model that sent only its changed block erased the rest, and the answer
  was "Replaced page".
- A list or table is one block: sending back one row erased the others.
- In a long chat the app cuts an earlier read to about 1,500 characters,
  so a rewrite "of the whole page" was of the part still in view.

## The rules every tool now follows

1. A call changes only what it names. What it leaves out stays.
2. To delete, name the thing. A default never deletes or replaces all.
3. A value the tool cannot read (a wrong type, an unknown word, a date
   that does not exist, a filter key it does not know) is an error that
   names the accepted ones. It is never dropped or turned into a default.
4. Not given, null and "" mean "leave it". Clearing has its own argument.
5. The answer says what changed (before and after), what went, and what is
   left, read back from storage. Nothing changed is not a success.
6. A read that stops early says so, with the total and how to read on.
7. What it changed can be got back.

## The review (2026-12-29)

Four reviewers read every tool the AI can call (core, canvas, planner,
dashboard, worksheets, extensions) and the layer they pass through, and
ran the ones that looked wrong. About 70 faults, most proven by running.
Each piece below lists what was fixed.

**Built 2026-12-29.** Three independent reviews of the result found 18
more faults; all are fixed.

- *Pages.* `src/built-in/canvas/ai/pageEdit.ts` holds the rules for
  `canvas_edit_page` and the block tools. The default mode is `update`:
  blocks are named by id and the rest cannot be touched. Refused, with
  what would be lost: a `replace` that leaves blocks out, a list or table
  that loses more than one line, a long text cut by half, a card, picture
  or columns that would vanish, "rest unchanged" written as content, an
  unknown id or mode. The answer counts changed, added, removed and
  untouched blocks and shows the page as stored. Block edits make an undo
  point.
- *Every call* (`toolArgumentCheck.ts`, `src/openclaw`). Required, type and
  choice are checked against the tool's own description before it runs. A
  retry after a dropped connection goes on from the calls already made. The
  model is told what it has done this turn when the chat is shortened. An
  answer that claims a change that failed gets a visible note. The same
  change sent twice in a row runs once.
- *Files, notebooks, memory, plans, routines.* A file read in part cannot
  be written over by accident; notebooks, mini apps and lessons refuse big
  losses; a routine with a date in the past or no task is an error.
- *Planner, databases, dashboard.* One day of a repeating event is one day;
  dates and states it cannot read are errors; the AI can write only to
  widgets that take content, and the previous content can be put back.
- *Budget.* Dollars in and out, income signs put right, a blank never means
  $0, before and after in each answer, one rule for a merchant,
  `budget.listRules`. Rows whose sign was already stored wrong are named,
  not rewritten.
- *Flashcards.* A filter it cannot read is refused (each used to select the
  whole deck). Deleted cards and decks are kept for 30 days with schedule
  and reviews; Undo in Browse, Study, Find Duplicates and after deleting a
  deck.
- *Creations, Web Research, Concept Lab, Atelier.* The same rules; a long
  web page says which part it is and can be read on.

**Checked.** The whole unit suite (over 11,500 tests, about 300 new), and
in the real app, hidden: pages, new page, mini apps, Planner, Budget and
Flashcards. Not tried: any of it with his own model.

**Left.**
- One "undo this answer" for all tools in ordinary chat (background runs
  have it). Files' undo points still go when the app closes.
- `toolArgs.ts` exists three times (canvas, chat, planner): one to make of
  them (`consolidate`).
- A workspace that has its own `.parallx/skills/budget-sync/SKILL.md` or
  `.parallx/TOOLS.md` keeps the old wording; wrong arguments are refused,
  not misread.
