# Working on Parallx

## How the owner works

- One person works on this project. Work is linear: one thing at a time,
  finished, then the next.
- Assume every task builds on the latest version of the app. There is no
  parallel work to keep apart.
- Parallx is his personal app, a tool for his own life. He does not sell it
  or publish it. Decide for his build and his machine (Windows, an RTX 5090
  with 32 GB, Python, Ollama, Docling, a Hugging Face login if a model needs
  one). A licence that allows personal use is enough; Python is fine; "a user
  with no GPU" or "a user who will not install X" is not a reason for
  anything. The modular rule below still holds: it is how the app is built.
- Go past the first answer (his standing directive, 2026-11-12). He expects
  new ideas, not the easy, convenient or copied one. Question the premise of
  the request and of your own answer; ask what his system (his models, his
  data, the tools already in the app) makes possible that no product does;
  check the idea against the app's code before recommending it; say what was
  considered and set aside.
- The app never appears on his screen during a test run (his rule, 2026-12-09:
  "hidden should be default. If you need something unhidden you ask first").
  Test mode is hidden by default (`electron/main.cjs`); `PARALLX_SHOW_WINDOW=1`
  is set only after he says yes to that run.
- Work moves between Claude Code in the cloud and Claude Code in VS Code on
  the owner's machine. Whichever one picks up next must start from exactly
  where the last one stopped.

## Redundancy checks the work, not the owner

His words (2026-11-15): "my preferred way to work is to have redundancies so
you check. Even things like style, you don't need to use yours or mine, there
is research. We have to move fast and I don't have time to check every
feature until I use it." So a piece is done when something other than its
builder has tried to break it, and a look rests on what was read, not on
taste. `.claude/` holds how; the order for one piece is its `ship-piece`
skill. In short:

- The checks fit the piece (his word, 2026-12-13: "we need to simplify").
  `ship-piece` names three sizes, a fix, a piece and a new surface, and what
  each gets. A fix gets a unit test seen to fail and one reviewer.
- The test comes first and is not the builder's. For anything larger than a
  fix, an acceptance probe (`tests/probes/<piece>-acceptance.mjs`, header
  `@acceptance`) is written from the request before the build, fails on the
  app as it is, and the builder does not edit it.
- Review is by agents that did not see the build (`.claude/agents/`): one
  for bugs, one for the house rules, and one `skeptic` for the findings that
  would otherwise be fixed. Only what was reproduced and matters is fixed;
  the rest is reported and left.
- A check is never weakened to get a pass: no assertion removed, test
  skipped, ratchet baseline raised, error silenced, acceptance probe edited.
  The stop hook (`.claude/hooks/stop-check.mjs`) runs the typecheck, the
  ratchets and the tests for changed files before Claude may stop, and names
  every weakened check to him. That list is what he reads.
- A look is measured, not judged: `tests/probes/visual-consistency-probe.mjs`
  against `.claude/skills/visual-bar/criteria.md`.
- Code copied between files can only fall (`duplicationRatchet`); the
  `consolidate` skill is the pass that brings two of a thing to one.
- One piece to a session. The next starts new, from the master list.
- Workflows (`.claude/workflows/`: `acceptance-first`, `review-piece`,
  `read-the-bar`, `understand`) run only when he says "use a workflow" or
  "ultracode". Without that, spawn the agents that fit.
- Cloud: the "Parallx" environment installs and builds at start; its network
  is limited to what the install needs, so reading the web for a bar wants
  the Default environment.

## Git rules that follow from that

- One working branch holds the latest version: `dev`
  (until the owner names a new one). Start every task from its tip
  (`git pull` first) and commit to it.
- A second branch, `exam7-campaign`, holds the owner's Exam 7 study campaign
  work (the plan, workspace data fixes, the campaign build) so `dev` stays
  app-only. Same rules on it: pull first, push before stopping, no rebasing.
  App code the campaign needs is folded into `dev` as each step finishes, so
  `dev` never lacks a shipped feature.
- Commit and push as you go, after each finished step, so nothing lives only
  in one machine or one container. Never end a session with uncommitted work.
- Keep history in one line: no side branches for a task, no rebasing or
  force-pushing what is already pushed. If a side branch is ever needed, fold
  it back into the working branch as soon as the step is done.
- Before starting locally, pull. Before stopping, push. That means every
  branch with a commit, not only the working one: a commit on a local side
  branch exists for no other machine until it is pushed.
- "Is anything on branch X not in the working branch?" is answered by
  content, with full history, for both copies of X:
  - Cloud checkouts are shallow, so run `git fetch --unshallow` first. Without
    it, unrelated-looking histories give wrong answers.
  - Compare with `git cherry -v <working> <X>`. `-` means the change is
    already in the working branch, `+` means it is not. Folded-in work usually
    carries new commit hashes, so hashes alone mislead. A `+` whose diff
    differs only in context lines (same change, other surrounding lines) is
    also already in.
  - Check the local X and `origin/X` separately, and say which one the answer
    is about. Locally, `git log origin/X..X` lists commits never pushed; push
    them before calling X folded in.
- `master` trails the working branch and is only ever fast-forwarded to it
  (last on 2026-10-05, at `2e1e8719`). Do not build on `master`; work on the working branch.

## The first principle: the app is only what the user turned on

Parallx is modular, local and private, and users trust it because of that.
Its complexity grows with what each user enables: someone who uses it only
for pages and PDFs gets exactly that. So:

- The core (workbench, canvas, chat, settings, dashboard) knows no optional
  tool or extension. Tools that can be turned off include the optional
  built-ins (Planner, Worksheets, Agents and the rest whose manifest has
  no `required: true`) and every extension in `ext/` (Atelier, Budget,
  Browser, Flashcards, Web Research...).
- Everything a tool adds comes from the tool while it runs, through a
  contribution point: page blocks (`api.canvas.registerBlock`), dashboard
  widgets, AI tools (`api.chat.registerTool`), settings (its manifest's
  `configuration`, or a settings panel it registers), commands, menus,
  skills, prompts, icons, styles. Turned off, all of it goes, at once,
  without a restart. Data it saved is kept for when it is turned on again.
- Nothing runs for a tool that is off: no IPC work, timers, network
  requests, background jobs or services started for it at boot.
- No core copy, prompt, template or default names a tool the user may not
  have. If the core needs something from a tool, it defines a generic
  contribution point and the tool registers into it; never the reverse.
- When a contribution point is missing, build it; do not special-case one
  tool in the core. `docs/MODULARITY_AUDIT_2026-10-04.md` lists where the
  app still breaks this rule and what is fixed.

## House rules worth knowing first

- Future work has one home: `docs/MASTER_LIST.md` (app improvements and
  future extensions, with the owner's words on each). That page is the
  index; each entry is a file in `docs/master-list/`. Read the index and the
  one entry a piece belongs to, never all of them. An idea goes there when
  he says so; nothing on it is agreed until he says go on that item. Do not
  open new briefs or idea files anywhere else.

- UI uses the app's own system: `--px-*` tokens (`src/theme/px-tokens.css`),
  the kit (`src/ui/kit.ts`, `api.ui.*` for extensions), icons from the icon
  registry. Anything genuinely new is registered there (a Tier 3 component
  block), never a stray value. `docs/PARALLX_EXTENSION_AUTHORING_FOR_AI.md`
  §6 has the rules; the compliance tests in `tests/unit/*Compliance.test.ts`
  and `extStyleRatchet.test.ts` enforce them.
- Accessibility is part of done, for every person: someone who cannot see
  (a screen reader), who uses only a keyboard, or only a finger or pen.
  Every control is reachable by keyboard, has a name, shows when focused;
  every drag also works by keys and by touch. In code: make controls with
  the kit (it names and focuses what it declares); start a drag with
  `onDragPress` (`api.ui.onDragPress`), never a mousedown listener; a modal
  uses `keepTabInside`; whatever `:hover` reveals, `:focus-within` and
  `[data-input-modality="touch"]` reveal too. `mousePressRatchet` and
  `hoverRevealCompliance` enforce that; after UI work run
  `tests/probes/keyboard-audit-probe.mjs` (seeded workspace, keyboard,
  screen-reader names, contrast, dialogs, touch) and
  `tests/probes/touch-drag-probe.mjs`: both must report 0.
  `docs/ACCESSIBILITY.md` has the rules and the record.
- One route to the model. Inside one extension (or the core), every AI call
  goes through one function: Creations through `ext/creations-ai/model-route.js`,
  the core through the language-models service. A part of a tool never keeps
  its own AI rules. No call sets its own token cap or reasoning budget (a cap
  counts the thinking too, and a thinking model then answers nothing: that
  broke Act). The only limits are one the user set and the core's single
  runaway guard for background calls.
- Copy: Title Case for actions and titles, sentence case for section labels
  and hints, no uppercase micro-labels, no em dashes in labels, `…` when an
  action opens a dialog.
- Checks, and when each runs:
  - After a change: `npm run check` (the typecheck, the ratchets and
    compliance tests, and only the unit tests that import a changed file).
    The stop hook runs the same, so this is rarely run by hand.
  - Once for a piece, just before the push: `npm run check:all` (the
    typecheck, every unit test, the build).
  - Never `npx vitest run` bare for the whole suite: it prints about 190 KB
    when it passes. One test file by name is fine.
  All of them pass; there are no known failures. A failing test is the app's
  problem whoever caused it: find the cause and fix it, never list it
  as known. Tests must not depend on the machine's speed or time zone.
