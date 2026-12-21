# Master List: app improvements and future extensions

The one place future work is tracked. Started 2026-11-09. An idea goes here
when Mufaro says so, with his words on it; it leaves when it ships or when
he drops it. Nothing on this list is agreed to be built until he says go on
that item; the list is the queue, not the plan.

This page is the index. Each entry is its own file in `docs/master-list/`
(split 2026-12-13, word for word, because the one file had passed 10,000
lines and no session could read it). Read this page, then only the entry
the piece belongs to. A new entry is a new file there and a line here; a
piece's record goes in its entry's file.

How to read an entry: what it is, what the user gets, what exists today,
and what is unknown (a licence, a size, a bar not yet researched).

## Order of work

The picture of this list he reads and orders from: the work board,
https://claude.ai/artifact/P1fgG4yXAUe7k7eBcNDjdX (`docs/roadmap.html`).

- [Order of work (proposed 2026-11-26; items 4 to 23 agreed the same day)](master-list/order-of-work.md)
- [Done from this order (2026-11-26)](master-list/done-from-this-order.md)
- [Verification owed](master-list/verification-owed.md)

## Existing surfaces: improvements

Changes to what is already there: a tool, a pane, a prompt, a pipeline.

- [Worksheets: a full redesign, generalized](master-list/worksheets.md)
- [Study: rework it into what it was meant to be](master-list/study.md)
- [The companion: the core of autonomy](master-list/the-companion.md)
- [The companion talks through the bell (agreed 2026-12-09; steps 1 and 2 shipped, 3 and 4 next)](master-list/the-companion-talks-through-the-bell.md)
- [AI chat: message times, model speed, dates on old chats](master-list/ai-chat.md)
- [Enhance for short videos: bigger resolution](master-list/enhance-for-short-videos.md)
- [Browser: the standard features, measured](master-list/browser.md)
- [Budget ledger integrity (shipped 2026-12-07)](master-list/budget-ledger-integrity.md)
- [Budget reads bank emails by rule (agreed 2026-12-07, shipped 2026-12-07)](master-list/budget-reads-bank-emails-by-rule.md)
- [Budget Overview redesign (picked 2026-12-08: 1A 2A 3A; built the same day, his verdict owed)](master-list/budget-overview-redesign.md)

### AI memory: two tiers, never merged (picked 2026-12-09, not built)

His words: "Yes increase cap, but do not merge memories. Merging could create issues." Then, of the ways other apps handle a full memory: "I prefer the two tier approach."

- Shipped already (4404d47e): the index cap is a setting, `memory.indexCapChars`, 20,000 characters by default.
- To build: when the index is full, the least-used lines move word for word to an archive file the memory search reads. Nothing is merged, rewritten or deleted; the AI can bring a line back to the index. Removing a lesson already archives it; this does the same for the index.
- Read from (2026-12-09): ChatGPT moves less important memories to the background, Letta keeps a small in-context block plus an archive searched on demand, Mem0 only adds and ranks.
- Shipped (2026-12-17), his words "Yeah, lets tryy that": no character limit on a lesson's index line and no cut. It was 120 with no reason recorded; models count characters badly (CharBench, LIFEBench), so the local model retried six times. The model is told in words: "one sentence saying when this lesson applies"; the rule itself is in the lesson file. Background consolidation no longer cuts lessons at 500 characters either. `tests/probes/memory-index-recall-check.mjs` checks, with his model, that each question opens the right lesson.

## UI improvements

- [The Browser's look: mock-ups (2026-12-09)](master-list/ui-improvements.md)
- [Getting around: one way to move in every tool](master-list/getting-around.md)
- [Parallx's own look: a studio, not an editor](master-list/parallx-s-own-look.md)
- [Home: the page the app opens on](master-list/home.md)
- [A workspace's profile: who you are and what it is for, in its own files](master-list/a-workspace-s-profile.md)
- [Daily Brief: a report a routine writes, in place of a dashboard](master-list/daily-brief.md)
- [Dashboards: reimagined as a place to brainstorm and link work](master-list/dashboards.md)
- [Where tools look unlike each other, measured](master-list/where-tools-look-unlike-each-other-measured.md)
- [Text arrows elsewhere](master-list/text-arrows-elsewhere.md)
- [Canvas: the new-page menu looks out of date](master-list/canvas.md)
- [Custom blocks: parity with Notion's (researched 2026-12-14; all six pieces agreed and shipped 2026-12-14 to 12-15)](master-list/custom-blocks-parity.md)

## New extensions

Completely new tools, each its own extension in `ext/`, on or off by the
user. All four came from the Papers With Code read of 2026-11-09.
Licences are not checked for any of them; that is the first step of each.

- [Build plan for the three (proposed 2026-11-12)](master-list/build-plan-for-the-three.md)
- [Read Anything: a better local reader for scans and photos of pages](master-list/read-anything.md)
- [Voice, both ways, local (after the surfaces are polished)](master-list/voice-both-ways-local.md)
- [Predict From This Table](master-list/predict-from-this-table.md)
- [Generative edits in the Image Editor](master-list/generative-edits-in-the-image-editor.md)

## Heard, not on the list

- [Heard, not on the list](master-list/heard-not-on-the-list.md)
