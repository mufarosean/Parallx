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

**Pages (built 2026-12-29).** `src/built-in/canvas/ai/pageEdit.ts` holds
the rules; `canvas_edit_page` and the block tools use them. The default
mode is `update`: blocks are named by id and the rest cannot be touched.
Refused, with what would be lost: a `replace` that leaves blocks out, a
list or table that loses more than one line, a card, picture or columns
that would vanish, "… rest unchanged" written as content, an unknown id or
mode. The answer counts changed, added, removed and untouched blocks and
shows the page as stored. Block edits now make an undo point too. 40 tests
in `canvasPageEditKeepsBlocks.test.ts`.
