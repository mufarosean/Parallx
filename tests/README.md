# tests

- `unit/`: vitest, one file per subject, including the ratchet and
  compliance tests that enforce ARCHITECTURE.md (import direction, file
  size, history in comments, core tool mentions, extension names and
  styles). Baselines sit beside them as `*-baseline.json`.
- `e2e/`: Playwright against the built app.
- `probes/`, `ui-polish/`: scripted drives of the real app (screenshots,
  timings). `probes/areas.json` says which probes cover which tool.
- `eval/`, `ai-eval/`, `agent-reliability/`, `autonomy-eval/`: runs with a
  model in the loop.
- `flaky-tests.json`: tests and probes that failed in a run and passed when
  run again alone.

## How checks run (2026-12-21)

The rule: a check costs time, never tokens, and never hides a failure. The
owner asked for it after simple changes kept ending in the whole suite, and
flaky tests in hours of digging. What was measured that day: the whole unit
suite is 10,915 tests and about four minutes; its old failure report was 60
lines of console noise that did not name the three tests that had failed.

| When | Command | What runs |
|---|---|---|
| After a change (the stop hook does it) | `npm run check` | Packages, both typechecks, the ratchets and compliance tests, the unit tests that import a changed file or name it |
| What a person meets | `npm run probes` | Hidden, the probes of the tools the change touched; `-- <name>` for one, `-- --area <area>`, `-- --list` |
| Once for a piece, before the push | `npm run check:all` | Packages, both typechecks, every unit test, the build |
| End of a piece | `npm run tokens` | What the session spent, the largest things read, the leaks |
| Nightly, or when asked | the `nightly-check` skill | `check:all` and every area's probes |

How each part keeps the cost down without losing a failure:

1. **The machine first.** `check` compares the installed packages with
   `package.json` and installs what a pull added. Stale packages otherwise
   fail tests that have nothing to do with the change.
2. **Only what the change can break.** `vitest related` follows static
   imports. Added to it: every test whose text names a changed file (a
   stylesheet or manifest read from disk, a dynamic import). A change to the
   packages, the compiler or runner settings, the tests' setup or the check
   scripts runs the whole suite, as do more than 40 changed files.
3. **The whole output goes to a file** (`.git/parallx-check/`). Printed: one
   line for a pass; for a failure the test's file and line, its name and the
   first line of its message, twelve at most. Open the file only when that is
   not enough, and with `grep`.
4. **A failed test is run again alone before anyone looks into it.** Fails
   again: `FAILED`, real, fixed whoever caused it. Passes: `FLAKY`, written
   to `flaky-tests.json` with the date and how often, named to the owner,
   fixed as its own item. Never skipped, never retried in silence. A probe
   is treated the same way.
5. **Probes by map.** `probes/areas.json` gives each tool its paths and its
   probes; a unit test holds that every probe is in it. Probes that need the
   owner's model, card or files are listed there under `hisMachine` and are
   reported as not run. Changed code no area claims is said, not skipped.
6. **A ledger and a budget.** Every run adds a line to
   `.git/parallx-check/runs.jsonl` (seconds, characters printed). A report
   over 3,000 characters prints `LEAK` under itself.

## Knowing when tokens leak

`npm run tokens` reads the session's own transcript and the ledger. A leak
is any of: a program whose output was over 8,000 characters (about 2,000
tokens, carried in every later reply); the same command run three times or
more for that much; the whole unit suite run more than twice; a check over
its budget. Reading a file on purpose is listed under Largest, not as a leak.

When one shows: fix it where it printed (the script or probe says less, or
its output goes to a file) in the same piece, and name it to the owner. The
piece's record carries one line of the report.

Never: `npx vitest run` bare for the whole suite; a probe started bare with
its output in the conversation; a check weakened, a test skipped or a flaky
test deleted to get a pass.
