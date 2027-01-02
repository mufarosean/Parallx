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

- [Canvas, beyond Notion: honest activity, word count, grammar, completion, formulas (picked 2026-12-29, being built)](master-list/canvas-beyond-notion.md)
- [Worksheets: a full redesign, generalized](master-list/worksheets.md)
- [Study: rework it into what it was meant to be](master-list/study.md)
- [Atelier, page by page (asked 2026-12-31; second round on the clip editor since 2027-01-02: faults fixed, its flow and timeline rebuilt; done: Tag Review, the image editor, the clip editor, Duplicates and Painting Plans built, Practice and Colour Study left as they are at his word)](master-list/atelier-page-by-page.md)
- [Autopilot: Parallx runs itself by point and click (his go for all of it 2026-12-26, dictation included; being built)](master-list/autopilot.md)
- [The AI's tools: no room for silent damage (asked and built 2026-12-29; his model's verdict owed)](master-list/ai-tools-robust.md)
- [Agents, view by view (asked 2027-01-02; Companion, Routines and Learned built; the task page and other code nothing uses removed; the routine rebuilt in place of the step editor is drawn, his word owed; then Settings)](master-list/agents-clutter.md)
- [The companion: the core of autonomy](master-list/the-companion.md)
- [The companion talks through the bell (agreed 2026-12-09; steps 1 and 2 shipped, 3 and 4 next)](master-list/the-companion-talks-through-the-bell.md)
- [AI chat: message times, model speed, dates on old chats](master-list/ai-chat.md)
- [Enhance for short videos: bigger resolution](master-list/enhance-for-short-videos.md)
- [Step Inside: a photo you can move around in, in Atelier (liked 2026-12-25, not to be built yet; a rough demo exists)](master-list/step-inside.md)
- [The Museum: a gallery you walk through, with Atelier's pictures on the walls (2026-12-26: low, "not really my favorite idea"; a demo exists)](master-list/the-museum.md)
- [Browser: the standard features, measured](master-list/browser.md)
- [Budget ledger integrity (shipped 2026-12-07)](master-list/budget-ledger-integrity.md)
- [Budget reads bank emails by rule (agreed 2026-12-07, shipped 2026-12-07)](master-list/budget-reads-bank-emails-by-rule.md)
- [Budget Overview redesign (picked 2026-12-08: 1A 2A 3A; built the same day, his verdict owed)](master-list/budget-overview-redesign.md)

### AI memory: two tiers, never merged (picked 2026-12-09, built 2026-12-22)

His words: "Yes increase cap, but do not merge memories. Merging could create issues." Then, of the ways other apps handle a full memory: "I prefer the two tier approach."

- Shipped already (4404d47e): the index cap is a setting, `memory.indexCapChars`, 20,000 characters by default.
- Built (2026-12-22): when a new lesson would take the index past its cap, nothing is refused. The least-used lines move, word for word, to `.parallx/memory/MEMORY-ARCHIVE.md`; each lesson's body stays at `lessons/<slug>.md`; `memory_write file=lesson action=restore` puts a line back (moving another out if it must). Nothing is merged, rewritten or deleted. "Least used" is counted: each time a lesson is opened or written (`lesson-usage.log` beside the index; fewest uses first, then longest unused, then oldest line). The index read says how many lessons are archived; the model is told what moved and how to get it back; `/rewind` covers the archive. Code: `src/services/memoryIndexArchive.ts`, `memoryTools.ts`.
- Found and fixed on the way: the AI's `memory_search` tool had never worked. Its service was only made if retrieval already existed at that point of startup, and it never did, so the tool always answered "not available". It is now made with the knowledge index and looked up at each call.
- Checked: `memoryIndexArchive.test.ts` (20), the memory tool's older tests unchanged but one (`memoryCheckpoints.test.ts`: a lesson write may now change four files, the archive being the fourth); `chat-memory-archive-probe.mjs`, 19 checks in the real app, hidden, with a small cap (lessons added past the cap, the least-used one moved word for word, opened by name while archived, found in the knowledge index, restored, the app closed and opened); one correctness review, whose findings were fixed (a `/rewind` that could drop an archived line; a new description on an archived lesson; two lines for one lesson; writes at once).
- Probes: the embedding stand-in is one helper now (`tests/probes/embedding-stand-in.mjs`), used by this probe and `sheet-search-chat`; it waits its turn for the port, because the runner starts probes side by side. Before that fix the runner recorded `sheet-search-chat` in `tests/flaky-tests.json` once (the port was taken); that probe also now waits for a formula's result to be saved, not only the formula.
- What a stand-in proved: no model runs in the cloud. The tools were called as the model calls them and a stand-in answered the embedding calls, so the files and the search plumbing are proved. Not proved: that his model opens the right lesson, and what `memory_search` returns with his embedding model (with the stand-in's vectors the app's relevance floor of 0.5 lets nothing through).
- His to decide (on the work board): automatic recall by meaning. Before each answer the chat is meant to add up to three memory passages found by meaning; that path reads the same service and so has never run either. It is left off: turning it on changes what every chat is given, and it cannot be judged without his model.
- Left: a service made for a workspace whose database then closes stays registered (true of the retrieval service too); other writers of the index (background consolidation) do not go through the archive; the index file's own header still says "the agent removes an old entry".
- Read from (2026-12-09): ChatGPT moves less important memories to the background, Letta keeps a small in-context block plus an archive searched on demand, Mem0 only adds and ranks.
- Shipped (2026-12-17), his words "Yeah, lets tryy that": no character limit on a lesson's index line and no cut. It was 120 with no reason recorded; models count characters badly (CharBench, LIFEBench), so the local model retried six times. The model is told in words: "one sentence saying when this lesson applies"; the rule itself is in the lesson file. Background consolidation no longer cuts lessons at 500 characters either. `tests/probes/memory-index-recall-check.mjs` checks, with his model, that each question opens the right lesson.

## UI improvements

- [The Browser's look: mock-ups (2026-12-09)](master-list/ui-improvements.md)
- [One look for all twelve sidebars: assessment and mock-ups (2026-12-27, shelved 2026-12-29)](master-list/ui-improvements.md)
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

- [Habits: its own extension, not the canvas (his word 2026-12-31; built 2026-12-31, his verdict owed)](master-list/habits.md)
- [Goals: a year's goals, inside Habits (built 2027-01-02; his own model's reading to be tried)](master-list/goals.md)
- [Build plan for the three (proposed 2026-11-12)](master-list/build-plan-for-the-three.md)
- [Read Anything: a better local reader for scans and photos of pages](master-list/read-anything.md)
- [Voice, both ways, local (dictation built 2026-12-26; speaking and conversation next)](master-list/voice-both-ways-local.md)
- [Predict From This Table](master-list/predict-from-this-table.md)
- [Generative edits in the Image Editor](master-list/generative-edits-in-the-image-editor.md)

## Heard, not on the list

- [The whole app checked, 2026-12-27](master-list/whole-app-check-2026-12-27.md)
- [Heard, not on the list](master-list/heard-not-on-the-list.md)
