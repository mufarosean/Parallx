---
name: ship-piece
description: The order of work for one piece of Parallx, from the request to the push. Use at the start of a piece and before saying it is done.
---
# One piece, start to finish

Rebuilt 2026-12-15 on his order ("scrap the whole workflow"): the old one spent his tokens on checks that repeated each other and on agents waiting in line, and still shipped a look he called horrible because it was designed from taste. What matters, in this order: evidence before design, the work itself, one real check, a short word to him.

## 1. Evidence first, for anything he will see

Before a surface is drawn or built, read how the best product does it, from its own pages, docs or package, and quote it (`research-bar`). No look comes from taste. If the evidence cannot be read (a blocked site), say so and say what the design then rests on. Draw a mock-up with the `mockups` skill and show him before building a new look.

## 2. Build

Search `src/built-in/`, `ext/` and `docs/` for what exists first. Build it. Keep to the house rules in CLAUDE.md; the compliance tests and ratchets enforce them.

## 3. Check, once each

- `npm run check` after a change (the stop hook runs it too). Once before the push, `npm run check:all`. Neither is ever replaced by `npx vitest run` bare.
- Behaviour or a look a person meets: one run in the real app, hidden: `npm run probes` for the probes of the tools the change touched, `npm run probes -- <name>` for one (`run-hidden`, or one `app-verifier`). A new unit test is seen failing without the fix. Several hidden apps may run at once, each in its own folder.
- A report is read as it is printed: a line for a pass, the failed test's name, line and message for a failure. The whole output is in a file; open it only when those lines are not enough, and then with `grep`, never whole.
- `FLAKY` (failed in the run, passed alone): not this piece's fault and not looked into now. Commit `tests/flaky-tests.json` and name it to him in a line. `FAILED` has already failed twice: it is real, whoever caused it.
- A large or risky change (a data path, a migration, many files): one `correctness-reviewer` on the diff. Fix what it shows to be broken; report the rest.
- UI work: `keyboard-audit-probe.mjs` and `touch-drag-probe.mjs`, filtered to the screens touched.
- Nothing else: no acceptance-probe ceremony, no skeptic, no claim checker, no second reviewer of the same thing. A probe written before the build is used only where the behaviour is hard to see any other way.

## 4. Never weaken a check

No assertion removed, test skipped, baseline raised or error silenced to get a pass. A check changed because the requirement changed is named to him in a line, with why.

## 5. Record and push

A few lines in the piece's entry under `docs/master-list/`: what shipped, how it was checked, what is his to decide. `git pull`, commit to `dev`, push.

## 6. What it cost

`npm run tokens` before the last word to him. It says what the session spent, the largest things read, and any leak: a command that printed more than 8,000 characters, the same command run again and again, the whole suite run more than twice, a check over its budget. A leak is fixed where it printed (the script says less) in the same piece, or named to him if it cannot be. One line of it goes in the piece's record.

## 7. The work board

At the start of a piece, read his picks and his order from the board's saved data (`db_list` on `decisions`, `db_get` on `board/order`); the top of his order is the next piece. At the end, edit `docs/roadmap.html` and update the artifact from it (CLAUDE.md has its address): the step moved to done, what is now next, anything new that is his to decide, the date, the session's tokens. He reads that page instead of asking where things stand; it is never behind the last push.

## What to say to him

Short. What is done, what is his to decide, what is not done. No process narration.
