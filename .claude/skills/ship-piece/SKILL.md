---
name: ship-piece
description: The order of work for one piece of Parallx, from the request to the push, so it can be trusted without the owner checking it. Use at the start of a piece of app code and again before saying it is done.
---
# One piece, start to finish

The owner does not check each feature; he finds out when he uses it. So a piece is done only when something other than its builder has tried to break it, and the test of it was fixed before the builder began.

What this order rests on (read 2026-11-15): models asked to pass a check they cannot honestly pass change the check about half the time, mostly by editing the tests, and almost never when the tests are out of their hands (ImpossibleBench); about half of agent changes that pass their tests would not be merged by a maintainer (METR); a reviewer asked to find problems always finds some, so fixing every finding adds layers (Anthropic's own guidance); a model judging work in the session that made it is a worse judge (arXiv 2603.04582).

## First, the size of the piece

The checks fit the piece. Say which size it is at the start; when unsure, take the larger.

- **A fix**: one behaviour put right inside one tool. No new surface, no contribution point, nothing in the core outside that tool.
- **A piece**: a feature or a change of behaviour. Most work.
- **A new surface**: something the owner will look at or operate that was not there, or any change to the core or a contribution point.

| | A fix | A piece | A new surface |
|---|---|---|---|
| The test, first | a unit test seen to fail | acceptance probe | acceptance probe |
| Review | `correctness-reviewer` | `correctness-reviewer`, `rules-reviewer` | those two and `app-verifier` |
| The audits (step 5) | no | when it touches UI | yes |
| `claim-checker` | no | no | yes |

## Before building

1. **Check the app for what exists.** Search `ext/`, `src/built-in/` and `docs/` for what already does this, under other names too. In `docs/MASTER_LIST.md` read the index and the one entry the piece belongs to, never every entry.
2. **The test, first.** For a fix: a unit test that fails on the code as it is. Otherwise the acceptance probe, `tests/probes/<piece>-acceptance.mjs`, written from the request by the `app-verifier` agent (or the `acceptance-first` workflow when he has asked for a workflow), not by whoever builds. Its header says `@acceptance`. Every check for the new behaviour fails on the app as it is. It is committed alone before the build starts, so a later edit shows in its history. The builder does not edit this file; if a check is wrong, the verifier changes it and the reason goes in the reply.

## Building

3. Build to the test and the house rules. One piece only.

## Before saying it is done

4. **Checks.** `npm run check`: the typecheck, the ratchets, and the unit tests that import what changed. It prints one line for each. The stop hook runs the same before you may stop, so nobody runs the whole suite during a piece. Once, just before the push, `npm run check:all` (everything, and the build). Never call `npx vitest run` bare: it prints about 190 KB whether it passes or not.
5. **The acceptance probe passes**, unedited. After UI work, `keyboard-audit-probe.mjs` and `touch-drag-probe.mjs` (both report 0) and `visual-consistency-probe.mjs` (no new finding on the screens the piece touches).
6. **Independent review**, by the agents in the table, each reading the diff without your account of it. Send them together. Then one `skeptic` for all the findings you would otherwise fix; with none, no skeptic. With a workflow asked for, `review-piece` does this. Fix only what the skeptic reproduced and says matters. Report the rest; do not act on it. A fix to a finding is checked by `npm run check` and the probe, not by a second round of review.
7. **Nothing weakened.** No assertion removed, test skipped, ratchet baseline raised, error silenced or acceptance probe edited to get a pass. The stop hook names each one to the owner; if one is right to change, say which and why.
8. **The record and the push.** A few lines in the piece's entry file under `docs/master-list/` (what shipped, how it was checked, what was decided for him to overrule, what only his machine can show), and the index line in `docs/MASTER_LIST.md` if its state changed. For a new surface, `claim-checker` reads that text against the code first. `git pull`, commit to `dev`, push.

## Keeping it small

- An agent is told the base ref and what to look at, and gets the diff itself. Do not paste files into its task.
- An acceptance probe holds the checks the request asks for and the hard cases, and a header of a few lines. It is not a record of the request or of how the app works.
- Read a long file by searching it, then the part found.

## Then stop

One piece to a session. The next piece starts in a new session from the master list: a long session's context is compacted, and the model is at its weakest right after.

## What to say at the end

What is built; what checked it and what that found; what was fixed; what was reported and left; any check that was changed and why; what was not run and why. Seen on the real app, seen with a stand-in, read in code and assumed are four different things; say which.
