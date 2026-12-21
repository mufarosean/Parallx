---
name: run-hidden
description: Launch the built Parallx app with no window, drive it with real mouse, keys and clipboard, and read the result back. Use to see a change working in the real app, to write or run a probe in tests/probes, or to take screenshots of a surface.
---
# Running Parallx hidden

The app is Electron. Probes in `tests/probes/*.mjs` launch it with Playwright against a throwaway profile and workspace, so nothing touches a real workspace and no window appears.

## Get it launchable

1. Dependencies. In a cloud session whose environment has no setup script, run:
   `ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm install --no-audit --no-fund`
   (plain `npm install` fails in the cloud: onnxruntime tries to fetch a graphics-card library from a host that is refused).
2. Build: `node scripts/build.mjs` (about a minute; `npm run build` adds the typecheck and the reference docs).
3. Run a probe through the runner: `npm run probes -- <name>` (any part of its file name), or `npm run probes` for the probes of the tools the change touched. It builds first when the code is newer than the build, runs hidden, keeps the whole output in a file and prints one line for a pass and the failed checks for a failure. `npm run probes -- --list` says which would run.
   Bare (`xvfb-run -a node tests/probes/<name>.mjs [outDir]` on Linux, `node ...` on Windows) only while writing a probe, and then with its output sent to a file and the failing lines read with `grep`: a probe's whole output is never poured into the conversation.

Rebuild after every change to `src/` or `ext/`: the app loads `dist/`.

## Hidden is the default; shown needs his word

With `PARALLX_TEST_MODE=1` the app never shows a window (`electron/main.cjs`; it still paints, so screenshots work). His rule (2026-12-09): "hidden should be default. If you need something unhidden you ask first." `PARALLX_SHOW_WINDOW=1` shows it: set it only after he says yes to that run. Probes written to need a shown window (the Browser's menu-layer and parity probes delete `PARALLX_HIDDEN_PROBE` so a page view reaches the screen) now run hidden; their screen checks need his yes and the flag. Every launch also passes `--mute-audio`.

## Write a probe

Start from [probe-template.mjs](probe-template.mjs). The pattern every probe follows:

- A new app root and workspace under `test-results/`, `PARALLX_TEST_MODE=1`, `PARALLX_APP_ROOT`, `PARALLX_USER_DATA`.
- Wait for `.parallx-ready`, then run commands through the workbench:
  `window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args)`.
- Act as a person does: `page.mouse`, `page.keyboard`, the system clipboard through `app.evaluate(({ clipboard }) => ...)`, a finger through CDP `Input.dispatchTouchEvent`.
- Read the state back from the app (a service, a pane's probe hook, a file on disk), never from what you typed.
- One line per check, `ok` or `FAIL` with what came back, a count at the end, exit code 1 on any problem. The runner reads exactly that: it counts the `ok` lines and prints the `FAIL` ones.
- A new probe is added to its tool's area in `tests/probes/areas.json` (a unit test fails until it is), or to `hisMachine` there with the reason when it needs his model, card or files.
- A screenshot of every surface the piece adds. Look at it.

Useful hooks already in the app: `file.openFile <path>` opens any file in its editor; a sheet pane exposes its engine at `document.querySelector('.ws-pane__sheet').__wsHost` (`probeState`, `probeReadValue`, `getSnapshot`); `tests/probes/scene.mjs` has `launchApp`, `cmd`, `openFile`, `sceneOf` for the keyboard audit's style of probe.

## What a hidden run cannot show

The cloud has no Ollama, no graphics card and is not Windows. A check that needs the owner's model or card is reported as not run, with the command he can run locally. A stand-in for a model proves the plumbing, not the result: say which it was.

## The two audits after UI work

- `tests/probes/keyboard-audit-probe.mjs <outDir> [screen filter…]`: keyboard, screen-reader names, contrast, dialogs, touch.
- `tests/probes/touch-drag-probe.mjs`: every kind of drag by finger.

Both are expected to report 0.
