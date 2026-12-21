---
name: nightly-check
description: Run every check Parallx has on the dev branch and report only what broke. Use when asked for a full check of the app, or as the prompt of a scheduled nightly task.
---
# The full check of dev

Report only: change nothing in the repository.

1. Work in the repository's checkout (mufarosean/Parallx; attach and clone it if it is not in the container). `git fetch origin dev && git checkout dev && git pull`. Note the commit being checked.
2. If `node_modules` is missing, run `ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm install --no-audit --no-fund` (plain `npm install` fails in the cloud). Then `npm run check:all` (the packages, the typecheck, every unit test and the build, one line each; never `npx vitest run` bare, which prints about 190 KB). All are expected to pass. A line starting `FLAKY` is a finding of its own kind: the test failed in the run and passed alone, and the run wrote it to `tests/flaky-tests.json` (report it; leave the file uncommitted).
3. Follow the `run-hidden` skill. Run these probes through the runner, which keeps each one's output in a file and prints a line for it (`node scripts/probes.mjs sheet-file-probe sheet-cells touch-drag keyboard-audit getting-around-rule-check`; 20 minutes each at most; a failed probe is run again alone before it is called failed): `tests/probes/sheet-file-probe.mjs`, `tests/probes/sheet-cells-probe.mjs`, `tests/probes/touch-drag-probe.mjs`, `tests/probes/keyboard-audit-probe.mjs`, `tests/probes/getting-around-rule-check.mjs` (the rule every tab follows: it exits 1 on a breach, and every line it prints starting `BREACH` or `UNCHECKED` is a finding). Then every other area, one at a time (`node scripts/probes.mjs --area <name>`, the areas are in `tests/probes/areas.json`); the runner leaves out the probes marked there as needing his machine and says so. A probe that fails here only because it needs his model, card or files is moved to `hisMachine` in that file with the reason, and reported.
4. Judge against the record, not against zero. `CLAUDE.md` and the entries under `docs/master-list/` say what is expected (`docs/MASTER_LIST.md` is their index; read only the entry a finding belongs to). For `sheet-cells-probe` the differences from Excel are known and listed in `docs/master-list/worksheets.md`; only a difference not listed there is a finding. In the keyboard audit, one control of the spreadsheet engine's ribbon left out of the Tab order is known; anything else above 0 is a finding.
5. Do not commit, push, open issues or pull requests, and do not fix anything, even where the fix looks obvious.
6. End with a report of at most 25 lines: the commit checked; each check as passed or failed; for each failure, the first lines of the error and the commit that most likely caused it (`git log` on the files involved); what was not run and why. If everything passed, say so in two lines.

On the owner's own machine the same run can use his models and his card: the probes skipped in the cloud for needing them are run there.
