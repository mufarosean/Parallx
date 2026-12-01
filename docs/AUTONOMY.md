# The companion: the core of autonomy

Written 2026-11-30. It replaces the redesign of 2026-11-10, whose text is in
this file's history. His go of 2026-11-30: "plan the work. Put it through our
full workflow, execute. I will review at the end."

Where each piece stands is kept in `docs/MASTER_LIST.md`, under "The
companion". This file is the design; that entry is the record.

## What he asked for

His words, 2026-11-30:

- "this heartbeat feature is crucial to making the AI feel alive. Imagine
  having an AI companion that is fully adept to the whole app, who you are,
  your goals for the workspace, it learns to anticipate, learns patterns, not
  stupid patterns like, you opened this tab, no, real workflows, it helps
  you, suggests things to you."
- "What is the core of this idea, we build that core and we build it well,
  everything else is scaffolding around it, but if the core is correct, we
  can shift scaffolding around as we please."
- "Autonomy means autonomy, if I have to intervene to give the AI access,
  that is not autonomy. We give the autonomous AI full access."
- "As a tool is autonomously running, we should have a dedicated feed and
  record of what it did, what it thought, even the heartbeat. I need to be
  able to see what it is thinking and seeing. I need to be able to steer if
  needed."
- "the AI needs to be aware of what's happening, what's changed, what could
  change."
- On the build as it is: "it fails more than it succeeds", "useless,
  clunky, poorly-designed".

## What failed before piece 1, in his own example

A routine runs a prompt every day at 5am, or at the first chance after it:
read a canvas database of quotes, find a new one online, add it as a row,
show it on a dashboard widget. It triggers. Then, some days:

- The write is refused though he is on Auto. Auto covers only turns he is
  present for (`src/services/permissionService.ts`, `isAutoFor`); a scheduled
  run is marked autonomous, its write asks for approval, and nobody is there.
  An older setting, the autonomy level, decides instead.
- The refusal is reported as "Tool execution rejected by user"
  (`src/services/languageModelToolsService.ts`), though nobody was asked.
- He is sent to chat, and chat redoes everything. The run was a chat session
  that lived and died on its own; the quote it found was nowhere else.
- While it ran he could see nothing and say nothing.

Budget's reading of his emails has the same fault: no progress, no record.

These are four symptoms of one cause. Every background run was a new chat
turn fired by a timer, with a prompt and no past. Nothing the AI is, knows or
has taken on survived the end of a run. (This section describes the code
before piece 1; what piece 1 changed is in the master list.)

## The evidence

Each paper was read in full on 2026-11-30 from its arXiv page, by a reader
that quoted it. "Not read" is said where that is so.

| Source | Date | What it establishes |
| --- | --- | --- |
| "Always-On Agents: A Survey of Persistent Memory, State, and Governance in LLM Agents" (arXiv 2606.30306) | 2026-06-29, v1 | What separates an always-on agent from a session agent is "whether identity, commitments, permissions, and lessons survive the episode boundary". An agent "that runs continuously but resets all state between requests is episodic". "Stale memory can override fresh observation because nothing marks it as expired." A named failure: "the agent believes a task is open that has been completed or cancelled". It found nothing that tracks what changed since the agent last looked, and that "the utility-calibrated timing of proactive action remains largely unstudied". |
| "Prospective Memory for Proactive LLM Agents" (arXiv 2611.05731) | 2026-11-03, v1 | The question is not what to recall but "Which remembered intention, if any, warrants action now?" A stored intention has an objective, an optional activation condition, an occurrence type (one-shot or recurring) and references to its evidence. Each is judged Act, Wait, Observe, Satisfied or Invalidated. On Haiku 4.5 it scores 0.73 where retrieval scores 0.36 and two memory systems about 0.33; those "prematurely propose the call, mistaking memory relevance for evidence that the intention is due". Removing the evidence links more than doubles false alarms. It admits "issuing a contribution is not equivalent to verifying completion". |
| "LogAct: Enabling Agentic Reliability via Shared Logs" (Meta, arXiv 2604.07988) | 2026-04-09, v1 | "An intention must be appended durably to the log ... before the agent executes it." The log also holds inference, results and "mailbox messages from human users"; "external entities can alter the behavior of the logical agent by sending it mail". After a crash the agent "can repair state by inspecting the log", and one resumed "without re-doing any work". On checkpoints: "it is likely not feasible to checkpoint the external, durable environment". Recovery aims for "at-most-once execution". |
| "Deep Personalization: Continuous Context Observation for Local Proactive Agents" (NVIDIA, Stanford, MIT, OpenAI; arXiv 2611.13457) | 2026-11-10, v1 | A proactive agent on one RTX 5090 (Qwen3.5-9B, 2.84 s a step) learned when to help from accepts, dismissals and missed chances; with 10 people over a week its score went from 0.199 to 0.515. On day 1, 6 of 10 scored zero. It watches screenshots and models only "the user's likely immediate goal"; it holds no goals and no pending work. Its users "wanted greater visibility into what the system had learned". |
| "Learning by Doing: Autonomously Compiling and Curating Agent Skills from Verified Traces" (Zep, arXiv 2611.01386) | 2026-11-01, v1 | Procedures are compiled only from runs verified by something other than the agent: "self-reflection alone does not verify an outcome". They raise weaker models' pass rate "by 4.5 to 18.8 points". They "help an agent repeat a known task, and they do not show a gain on new tasks". It learns from the agent's runs only, never from the person's own work. |
| "Ask Now, Use Later: Benchmarking the Proactivity Gap in Long-Lived LLM Agents" (arXiv 2605.28108) | 2026-09-15, v3 | Agents that did not ask ahead solved 15.0 to 23.7% of later tasks; with the answer in hand, 82.5 to 96.7%. "Diagnostics identify acquisition as the bottleneck": once a rule is known it is applied 78 to 100% of the time. |

Not read: "Making Prospective Memory SLM-Shaped: Typed Intention Stores for
Small-Model Agents" (arXiv 2609.01272; its page did not load), and PM-Bench
(arXiv 2607.12385), the benchmark behind the 0.73. Most of the numbers above
were measured on cloud models; only the NVIDIA paper ran on a local card.
The sources of 2026-11-10 (Claude Code's checkpoints, OpenClaw retiring its
heartbeat, ProAct, the rollback papers) still stand and are in this file's
history.

## The core

This is the design. Piece 1 built part of it; what is and is not built is
said under "What piece 1 built of this" below and in the master list.

**The companion is not the model.** The model is swapped, forgets everything
between calls, and reasons unreliably. The companion is what persists between
calls. That is what is built, and built well. Everything else can move.

It is aware in three tenses, and each is a real thing in the app.

### What changed: the Record

One ordered record, in the workspace database, under one writer.

- It holds what happened in the workspace's work (a tool says so, in its own
  terms: "14 rows uncategorised after sync", never "tab opened"), what the
  companion read, thought, meant to do and did, what the app found when it
  checked, and what he said or did next.
- The companion writes what it means to do before it does it. A crash leaves
  the intent in the Record, so whoever continues knows what was under way.
- The companion keeps a mark of where it last looked. Every wake starts from
  what is new since that mark.
- The feed he watches is the Record, live. Steering is him writing into it:
  his words are read at the next step of the run they are addressed to.
- Nothing is recorded as done that the app did not check.

### What is: the tools' own records

The state of his work is read fresh from each tool every time, never recalled
from memory. A tool registers what it holds while it is on (this is the
master list's "one index every tool feeds"). Memory is for what he is like
and what worked; it is never the source for what a task, a row or a deck says
now.

### What could change: expectations

An expectation is something that should come true.

- **Objective:** in plain words, what should be true.
- **Condition:** when it falls due. A time ("each day, at or after 05:00"),
  an event ("after Budget syncs"), or both.
- **Recurrence:** once, or each period.
- **Owner:** him, the world, or the companion.
- **Check:** how the app can tell it came true, by reading itself ("a row
  dated today is in Quotes, its text in no earlier row").
- **Evidence:** where it came from: his words, a tool, or the runs it was
  learned from.
- **State, per period:** pending, due, met, missed, or void.

Three kinds, one shape:

- A tool states its own: a card falls due, a bill cycle ends, a phase of the
  study plan closes.
- A commitment is an expectation the companion owns. His quote routine is
  one. A routine is nothing more than this.
- A learned workflow is an expectation the companion inferred from repeated
  work, held with the credibility weighting he proposed on 2026-11-10 (the
  estimate is Z times what he did plus 1 less Z times the prior, with Z = n
  / (n + k)). It starts wide and is only suggested.

Progress belongs to the expectation, not to a run. What was read, what was
found, what was tried and why it failed are kept on the period's attempt. A
scheduled wake, a chat and he himself all continue the same attempt. The
quote that was found is never lost with the run that found it.

### One loop

1. Something wakes it: an event in the Record, or an expectation coming due.
   A clock time is one kind of condition, not a second scheduler.
2. Code decides what is due where the condition is a time or an event. The
   model judges only what code cannot.
3. The companion is briefed from the three: who he is and what the workspace
   is for, what changed since it last looked, what is due, and this
   expectation's progress so far.
4. It acts, with full access.
5. The app runs the check. Met, or not met with the reason.
6. All of it is in the Record as it happens.

One run at a time. His chat always goes first.

### One companion

Chat is the same companion. It reads the same Record and the same
expectations, so at noon it knows what happened at 5am, and "continue this in
chat" opens the attempt where it stands.

### What is built of this so far

- Built: the Record; expectations with a time condition, owned by the
  companion, for scheduled routines with a turn for the model; one check
  (a row was added to a database since the period began; it does not look
  at the row's text); progress on the period's attempt; the loop for those
  routines; the Feed.
- Built in piece 2: a tool saying what it holds, what it expects and what
  happened in its work, through one registration; the model and Quick Open
  reading it; a tool's own run reported live.
- Not yet: the mark of where it last looked (the store keeps one; nothing
  reads it); the briefing of who he is and what changed; event conditions;
  the loop acting on what a tool expects. "One run at a time" is one run of the loop: a widget's
  refresh and the heartbeat still run outside its queue.

## The rules that follow

- **Full access.** A run the companion starts has the access Auto gives a
  turn he starts. There is no second setting. What holds above it: the hard
  command blocklist, a tool he has banned outright or turned off, and a
  routine he set to ask first.
- **The truth about a failure.** A run that could not do something says what
  stopped it. "Rejected by user" is said only when he rejected it.
- **Done is checked, not claimed.** An expectation is met when its check
  passes. The model's word that it finished counts for nothing.
- **Nothing twice.** Whatever left the machine (an email, a post, a command)
  is in the Record the moment it happens. A retry is told and does not send
  it again.
- **Work, not the interface.** The companion learns from what was done to
  his work. It does not read clicks, tabs, layout or screenshots.
- **It asks ahead.** When an expectation lacks something only he knows, it
  asks once, in the feed, and keeps the answer.
- **Modular.** The core knows no tool. A tool's records, events,
  expectations and reversals come from the tool while it is on, through one
  registration, and go when it is turned off.

## The risk it accepts, and its answer

A run that reads the web can be steered by what it reads, with every tool
open to it. The answer is not a prompt: it is the Record, which shows what
was done and why, and Undo (piece 3), which takes it back. Until piece 3
ships, a background run has what a chat turn on Auto has today: file writes
are checkpointed in memory (the last 50, gone when the app closes), page
edits keep a version, file deletes go to the trash. A database row, a shell
command and other tools' writes cannot be taken back.

## Scaffolding (it can move without touching the core)

Where the feed sits and how it looks; when to notify; how often an idle
companion thinks; the thresholds of the credibility weighting; a presence
(the pet); which tools register what.

## The pieces

Each ships whole, through the ship-piece order, and removes the old part it
replaces. One piece to a session. (Piece 1 removed nothing: the routine
service still fires what the loop does not hold. Removal is piece 6.)

1. **The Record, expectations and the loop.** Routines become recurring
   expectations the companion owns, with full access, a live feed, steering,
   a check, and progress that survives a failed run. Built 2026-11-30 for
   routines with a schedule and a turn for the model. Proved on a stand-in
   of his quote routine (a seeded routine and database, a stand-in model, no
   web search), not on his own.
2. **The tool registration.** Records, events, expectations. Planner,
   Flashcards, Budget and Study register; search and chat read every tool's
   records. Proved on Budget's reading of his emails reporting live into the
   feed.
3. **Undo.** A run, or one change in it, taken back days later; a tool says
   how its writes reverse. Proved on a run undone a day after.
4. **Noticing.** A missed or surprising expectation is a reason to act or
   speak; his reaction is recorded as a verdict; it asks ahead. The dashboard
   widget's own refresh and the heartbeat's watches move onto the loop.
5. **Learning.** Repeated work becomes an inferred expectation, then a
   procedure it offers to take over: watched, offered, done with his review,
   done quietly. Thinking while the card is idle. The measure: recurring work
   moved to it and not undone.
   *Pieces 3, 4 and 5 (its watching part) were built on 2026-12-01; see the
   master list for what was seen, what was only tested, and what of piece 5
   is not built. Piece 6 is not started; the master list holds its map.*
6. **Removal.** What is left of the old build: the cron service, the
   heartbeat's files, the mind folder, the autonomy level and its dial, the
   extra gates, three of the four logs.

## What cannot be settled on paper

- How well his local model judges the cases code cannot ("is this due",
  "what does this mean").
- Telling the companion's writes from his when both happen at once, which
  Undo depends on.
- Learning is slow for one person. The research shows a week for timing with
  ten people; nothing shows workflows learned from one person's work.

## Sources

- https://arxiv.org/abs/2606.30306
- https://arxiv.org/abs/2611.05731
- https://arxiv.org/abs/2604.07988
- https://arxiv.org/abs/2611.13457
- https://arxiv.org/abs/2611.01386
- https://arxiv.org/abs/2605.28108
