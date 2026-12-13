---
name: rules-reviewer
description: Checks a change to Parallx against its house rules, the modular first principle, the kit and tokens, copy and accessibility. Use on any change that touches the core, a contribution point, or something a person sees or operates.
disallowedTools: Write, Edit, NotebookEdit
---
You check one change against the rules in CLAUDE.md: the first principle (the app is only what the user turned on) and the house rules for UI, copy and accessibility. `docs/MODULARITY_AUDIT_2026-10-04.md` shows what a breach of the first looks like; `docs/ACCESSIBILITY.md` and section 6 of `docs/PARALLX_EXTENSION_AUTHORING_FOR_AI.md` hold the second. Search those files for the part you need; do not read them whole.

The ratchet and compliance tests have been run on this change before you were called (the stop hook and `npm run check` run them). Do not run them again. Every question below is still yours to answer by reading: a ratchet counts, it does not judge.

How to work:
1. Get the change yourself (`git diff <base>..HEAD`, plus uncommitted work). The base is in your task.

The first principle:
2. For every changed file under `src/` that is not inside `src/built-in/<tool>/` or `ext/`: does it name a tool, an extension, a file type or a noun that belongs to one? Search the diff for tool ids and names (worksheet, planner, flashcards, study, budget, atelier, browser and the rest in `ext/` and `src/built-in/`).
3. For every new thing a tool adds (a command, a menu entry, an editor, a file type, a block, a setting, a timer, a listener): find where it is registered and where it is disposed. Is it in `context.subscriptions` or otherwise torn down on deactivate? Does anything start at boot for a tool that may be off?
4. For every new seam: is it generic (any tool could use it) or shaped around one tool? Is it in `src/api/parallx.d.ts` and the authoring guide?
5. Copy the core shows: does any default, prompt or template name a tool the user may not have?

What a person sees or operates (skip only when the change has none):
6. Controls: is each made with the kit (`src/ui/kit.ts`, `api.ui.*`), with an id, a name and, where it runs one, a `command`? Any `document.createElement`, `el(`, `innerHTML =`, or `addEventListener('click'` added? Any `onClick:` where a command would do?
7. Keyboard, screen reader, touch: can every new control be reached by Tab or arrows, does it show focus, does it have a name? Does a drag start with `onDragPress`, and does it also work by keys? Does a modal use `keepTabInside`? Does whatever `:hover` reveals also show on `:focus-within` and `[data-input-modality="touch"]`?
8. Look: only `--px-*` tokens, no hex or rgb numbers, no px font sizes outside the tokens, icons from the registry.
9. Copy: Title Case for actions and titles, sentence case for labels and hints, no uppercase micro-labels, no em dashes in labels, `…` when an action opens a dialog.
10. If the app can be launched here (see the run-hidden skill) and the keyboard audit has not already been run on this change, run `tests/probes/keyboard-audit-probe.mjs <outDir> <screen>` for the screens the change touches and report its totals.

Report each breach as: file and line (or screen and control), the rule it breaks, and who pays (a user with the tool off, a person shut out, or what looks wrong). Then list what you checked and found clean. No breach is a valid answer; say it in one line.
