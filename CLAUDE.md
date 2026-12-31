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

## How work is checked (rebuilt 2026-12-15)

His words (2026-12-15): "I want you to scrap the whole workflow you have been
using. I need it scrapped and rebuilt to avoid these problems": tokens spent
on checks that repeated each other, agents queued behind each other, and a
look designed from taste. The order for one piece is the `ship-piece` skill.
In short:

- Evidence before design. Anything he will see is drawn from how the best
  product does it, read from its own pages, docs or package and quoted
  (`research-bar`), then shown as a mock-up (`mockups`) before it is built.
  Never a look from taste.
- Do the work, then check it once: `npm run check` (the stop hook runs it),
  one real-app run hidden for what a person meets (`npm run probes`), one
  `correctness-reviewer` only for large or risky changes. No acceptance-probe
  ceremony, skeptic, claim checker or second reviewer of the same thing.
- Checks cost time, not tokens (his order, 2026-12-21: a simple change must
  not end in the whole suite read line by line, and flaky tests must not send
  anyone digging). Every check keeps its whole output in a file and prints a
  line for a pass, a few for a failure. A failed test is run again alone
  before it is looked into; one that then passes is flaky, goes to
  `tests/flaky-tests.json` and is named to him, never skipped. `npm run
  tokens` says what a session spent and what leaked; a leak is fixed where it
  printed. `tests/README.md` has the whole of it.
- Several hidden apps may run at once, each in its own folder; nothing waits
  in line for "the" app.
- A check is never weakened to get a pass: no assertion removed, test
  skipped, ratchet baseline raised or error silenced. The stop hook names
  any to him; one changed because the requirement changed is named with why.
- Code copied between files can only fall (`duplicationRatchet`); the
  `consolidate` skill brings two of a thing to one.
- Talk to him short: what is done, what is his to decide.
- He follows the work on one page, the work board (his order, 2026-12-21:
  no go-ahead without a clear picture of where the work is going):
  https://claude.ai/artifact/P1fgG4yXAUe7k7eBcNDjdX, artifact
  `b240e2d1-07ca-415e-b118-ef3fca47483e`, its page kept as
  `docs/roadmap.html`. After every finished step, and whenever the order or
  what is his to decide changes: edit that file (Now, Next, the date, the
  session's tokens from `npm run tokens`) and update the artifact from it.
  The order on it is his; the master list stays the record.
  He answers and orders on the page itself, and it keeps what he picks:
  before starting a piece read `decisions` (his picks and notes, one
  document each) and `board/order` (the queue's ids, top first) with the
  artifact tools `db_list` and `db_get`. A pick is his word: build to it,
  record it in the piece's entry with its date, then take that decision off
  the page. A new thing only he can say becomes a decision on the page (in
  `DECISIONS`, with real options), not a question saved for later. Every
  queue item carries a time estimate, corrected when the piece is timed.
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
- Buttons that belong together are equal (his rule, 2026-12-26: "they should be
  equal length so they feel uniform"): the parts of a switch, and the buttons
  that answer a dialog, a menu or a card, are all as wide as the longest. The
  kit's `createSegmented` does it for a switch; the answers go in a
  `px-btn-row` (`src/theme/px-controls.css`). `equalPartsCompliance` and
  `frame-equal-parts-probe` hold it.
- A button is not an action written out (his rule, 2026-12-31: "we can't just
  have an action we want to perform, write it in a sentence or phrase and then
  slap a button on it and call it a button ... the answer isn't to just slap an
  icon on it"). Find the smarter form: the title or the place says what it acts
  on and the button is the verb; a choice between two ways is a switch or a
  menu. There is no rule that a worded button needs an icon.
  `phraseButtonRatchet` counts the phrases; the count only falls.
- A page shows where things stand; it does not analyse (his rule, 2026-12-30,
  of Budget and "a lot" of the other extensions: "You are mixing insights with
  UI, which is the issue"). A number stands alone: no line under it, no
  comparison, average, pace or advice he did not ask for. One fact is shown
  once: never two sides of the same coin (spent and left), nor what the
  sidebar already says. Insight comes from a chart he can switch and read
  himself. Each part is its own block, and the blocks stack when the page is
  narrow. Before anything is shown: what would he lose without it? Nothing:
  it goes.
- One control does one job (his rule, 2026-12-30, of a menu for choosing which
  categories show that also set their budgets: "you build things with twenty
  different uses in one"). Never fold a second job into a menu, a button or a
  panel because it is near or saves a click. What he did not ask for is not
  added while building; if it seems missing, ask him first.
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
- The heartbeat and routines never ask (his rule, said again 2026-12-30: "In
  heartbeat or routines, the AI has 100% autonomy"). Every run nobody is
  watching, and every helper it starts, has full access in every permission
  mode; only a tool he set to never run and the blocked commands hold.
  `PermissionService.hasFullAccess` is the one place that says so: no other
  gate, setting or queue for them. `backgroundRunsNeverAsk.test.ts` holds
  every kind of run to it; a new kind is added there. "Needs you" shows only
  what truly needs him: never a finished job, never a held-back tool.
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
- Checks, and when each runs (`tests/README.md` has the rules):
  - After a change: `npm run check` (the packages, the typecheck, the
    ratchets and compliance tests, and only the unit tests that import a
    changed file or name it). The stop hook runs the same, so this is rarely
    run by hand.
  - What a person meets: `npm run probes` runs, hidden, the probes of the
    tools the change touched (`tests/probes/areas.json` is the map); a name
    runs one (`npm run probes -- sheet-file`). Never a probe started bare
    with its output poured into the conversation.
  - Once for a piece, just before the push: `npm run check:all` (the
    typecheck, every unit test, the build), then `npm run tokens`.
  - Never `npx vitest run` bare for the whole suite: it prints about 190 KB
    when it passes. One test file by name is fine.
  - `FLAKY` in a report: commit `tests/flaky-tests.json`, name the test to
    him in a line, and go on. `LEAK`: make what printed too much say less.
  All of them pass; there are no known failures. A failing test is the app's
  problem whoever caused it: find the cause and fix it, never list it
  as known. Tests must not depend on the machine's speed or time zone.
