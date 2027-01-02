# Motion, AI edits and Agents (built 2026-10-02)

One build push from the "Parallx Motion" mockups. Calm is the base: short,
ease-out, no bounce, everything lands at once with reduced motion or in an
unseen window. The aim is that moving between parts of the app feels like one
app, and that work the AI does on its own is visible and steerable.

## M1: areas move, they don't pop

- `src/workbench/partMotion.ts`: `tween`, the frame curve. The panel glides
  to maximized and back on it.
- The sidebar, the right sidebar and the panel glide open and shut
  (`Layout._glidePart`, 2026-10-03): their real size moves in the grid each
  frame, so the editor gives and takes the space on the same frames. The
  content holds its full size and rides the moving edge like a drawer
  (`Part.holdContent`), and minimum sizes are off while it moves. A part
  gliding shut already reads as hidden (`Part.setLeaving`), so "show it if
  hidden" brings it back mid-way; toggling again reverses from where it is.
  Zen Mode and snap-to-hide stay instant (`toggleX(false)`), and a reset,
  restore, move or tree snapshot lands any glide first (`_settleGlides`).
  This replaced the earlier content slide, where the box kept its size until
  the end and the editor jumped.
- Edit-mode Accept in Chat now applies the page edit (`canvas.applyEditProposal`).

## M2: one spine for tool steps and approvals

- `src/built-in/chat/rendering/chatApproval.ts`: `buildApprovalNode` /
  `settleApprovalNode`. An approval is a node on the same spine as every tool
  step: what it wants to do, a preview, then Allow, Allow For This Chat, Reject
  (Always Allow is a quiet link). Escape inside it rejects; it never takes focus.
- `foldToolRuns` (chatListRenderer.ts): finished runs of two or more steps fold
  into "Used N tools".

## M3: model and context in one chip

- `src/built-in/chat/widgets/chatEngineChip.ts`: the chip shows a usage ring and
  "model · 16K"; its popover holds the model list, a "How much it remembers"
  slider with a plain-language hint, and this chat's usage with Details….

## M4: AI edits stream in, then you keep or undo

- When Chat's page tools write to an open page (`markAiEdit` in canvas main.ts),
  `_animateExternalDoc` streams the change in with margin marks
  (`plugins/aiEditMarks.ts`, keyed by block id): green added, blue rewritten
  (tooltip shows the old text), red struck through for a moment before removal.
- A pill reads "Chat is editing this page", then grows into "Chat changed N
  blocks" with Undo / Keep. Undo puts the old blocks back as an ordinary saved
  edit; Ctrl+Z does the same while the page is still as Chat left it.
- `classifySpan` (canvasDocDiff.ts) pairs old and new blocks: by content, then
  by id, then by shared words within the same type, so a markdown rewrite with
  fresh ids reads as rewrites, not churn.
- The page's tab shows a breathing dot while the AI writes
  (`EditorInput.setAiWriting`, `.ui-tab-ai`).

## M5: Agents get their own space

- `src/built-in/agents/`: a right-sidebar container under Chat
  (`AGENTS_MANIFEST`, icon `px-automations`). Sections by urgency: Needs you
  (Allow / Allow This Task / Reject), Running now (step, progress, Watch,
  Pause / Continue), Coming up (routines and the heartbeat), Done today. The
  header switch is the global pause (`FLAG_PAUSED_GLOBAL`).
- `agentsModel.ts` turns the services' state into the four sections (pure,
  tested); `agentsServices.ts` resolves the services lazily and answers
  approvals the way Chat's task cards do.
- Chat's header buttons hide when another right-sidebar container is showing;
  Chat: Show brings Chat back to the front.

## M6: agents are visible from anywhere

- `agentsPresence.ts`: a status bar entry (what the agent is doing, what needs
  your OK, or that agents are paused), a count on the Agents icon (a dot while
  one runs; view badges now reach right-sidebar icons), and a toast for each new
  approval with Allow / Reject / Open Agents when the Agents view isn't in front.
- `agentsRun.ts`: Watch opens a run tab with the plan as a timeline, what it
  touched, and a note box. A note pauses the task after its current step, joins
  its constraints (`redirectTask` only accepts a paused task) and the task
  replans and carries on.
- `agentsRoutine.ts`: New Routine (+ in Agents, or Agents: New Routine…): name,
  what to do, days and time, the page it writes into, the next three runs, Try It
  Once Now. Saved as a cron job. The mockup's "ask me first" choice is not built:
  scheduled jobs have no per-job approval policy to back it.

## One home for autonomy (Autonomy Log folded into Agents)

The Autonomy Log panel kept the same things as Agents in a second place, so
it is gone: everything autonomous lives in Agents, in four tabs.

- **Now**: what needs you (approvals and heartbeat findings with Do It / Tell
  Me More / Dismiss), running now, coming up (routines, workflows, the
  heartbeat), done today.
- **Routines** (`agentsRoutines.ts`): one list, a line each in columns (name,
  days, time, switch), the heartbeat first; Run and ⋯ on the line in use (Edit…,
  Steps…, Tell Me, Last Run, Delete…); a press opens the short form, or the step
  editor for one with more than the form holds. New is a menu: blank, blank
  steps, the templates. Under it, what the AI suggests (Add / Dismiss).
- **History** (`agentsHistory.ts`): every background run in one stream (the
  old Live and History modes), filtered by All / Heartbeat / Routines /
  Helpers; unread marks, failures, the model, View Full Run, Mark All Read,
  Clear. Reads delivered results from the log and run records from the task
  rail when it exists (`readRunRows`).
- **Learned** (`agentsLearned.ts`): one list of what it knows, the day and the
  thing in a sentence, the newest first: beliefs, the notes it wrote, usual
  times, what it stays quiet about, helpers that start without asking. Only ⋯
  on the line in use: Forget, and a note's Open File and Archive. Forget All is
  in the view's menu.

The workflow editor moved with it (`agents/workflowEditorPane.ts`). Command
ids are kept: `workflows.showPanel` opens Routines, `autonomyLog.markAllRead`
and `autonomyLog.clear` act on History; `agents.showRoutines` and
`agents.showHistory` are new.

## M7: continuity in the everyday pieces

- Tabs grow in when opened and shrink shut when closed (`tabBar.ts` diffs ids;
  `.ui-tab--entering` / `.ui-tab--leaving` in px-motion.css).
- A moving selection slides from row to row in the command palette and the
  explorer (`src/ui/glide.ts`, `glideHighlight`).
- A folder's rows unfold top to bottom when it opens (`.tree-node--unfold`).
- A dismissed toast closes its slot so the stack settles instead of jumping
  (`.parallx-notification--draining`).

## Checks

- Unit tests: `canvasAiEditClassify`, `agentsModel`, `agentsPresenceRoutine`.
- In-app probes (hidden Electron window, motion forced on): tab enter and leave
  classes appear and clear, palette and explorer glides appear and clear, the
  folder unfolds, toasts drain; AI edit marks, Keep, Ctrl+Z undo and the saved
  result; Agents sections, pause switch, status bar, badge, toast, run tab and
  New Routine; light mode for the Agents view and the edit review.
- Not covered live: a real model driving an agent task end to end (the test app
  has no model), so approvals and running tasks were seeded through the
  services.

## Settings › Agents and one routine model (2026-10-02, later)

- **Settings › Agents** (`agents/agentsSettings.ts`): the Agents built-in
  registers its own section like any other built-in. General (Run In The
  Background, the global pause), Heartbeat (on, how often, what it may do
  alone, thresholds), Routines (interruptions per day, scheduled jobs),
  Helpers, Where Results Go. The sidebar switch is gone; when paused, Agents
  shows one line with Open Settings. Dead flags (heartbeat.enabled,
  rail.enabled) have no rows.
- **One routine model**: New Routine makes a workflow (`routineDoc`: a
  schedule step and an agent step). Scheduled jobs the user made convert
  into routines once and the job is removed in the same step
  (`convertScheduledJobs`), which also ends the double run "Open As
  Workflow" used to cause. Jobs extensions own (dotted ids) and one-shots
  stay on the internal scheduler and show in Routines labelled From
  <Extension> or Made By Chat.
- Removed duplicates: AI Settings › Scheduled Jobs (`aiSettings.manageCron`
  now opens Agents › Routines) and the planner's Scheduled tab.
- The step editor says "routine"; Routines offers New Routine…, Build
  Steps… and templates.
- Budget's Reclassify Untyped now runs as one background agent turn (it used
  to call the scheduler with fields it does not accept, so it never ran).

## Chat comes first: the model engine broker (2026-10-02, later)

`docs/AGENT_RUNTIME_DESIGN.md` §8 has the details. In short:

- Every model call goes through one broker. On a local engine your chat
  never waits behind background work: routines, the heartbeat, scheduled
  jobs and helpers queue behind it, and one already running gives way (its
  request is closed) and starts again after your reply, with the same
  answer it would have given.
- Stop really stops: the model request closes, so the GPU is free at once.
- Background runs keep the model they started with, adopt the context size
  your chat loaded (no reloads), have an output cap and working-time limits
  that leave out time spent waiting.
- Agents › Now shows background runs as they go ("Waiting for the model,
  behind your chat"), with Stop. The engine chip says "1 waiting" and turns
  amber when the model is partly on the CPU.

Next: persistent agents (`docs/AGENTS_PROPOSAL.md`).
