# What Parallx keeps, and where

Everything Parallx writes is in one of two places: the app's folder or the
workspace. This page is the whole list; a change that writes somewhere new
changes this page.

## In the app's folder (`data/`)

| Folder | What | Goes |
|---|---|---|
| `chromium-cache/` | The app's own window: settings, caches, browser sessions | Kept |
| `tmp/session-…/` | Every temporary file of one run, and of the programs it starts | When the app closes (an empty folder may wait for the next start); after a crash, at the next start |
| `crash-dumps/`, `logs/` | Small records of the app's own crashes, and `crashes.log` | Records after 14 days |
| `readings/` | Where everything on a read document's pages is | Kept |
| `runtimes/` | The document reader and the picture engines, each with its own Python | Removed from their settings |
| `programs/` | Atelier's own ffmpeg, and SDelete | Kept |
| `models/` | Downloaded models | Kept |
| `secrets/` | Keys and sign-ins, encrypted with the Windows account | Kept |
| `gmail-mcp/` | The Gmail sign-in, **not encrypted** | Kept |

What is cleared is overwritten 35 times and then removed, by Microsoft's SDelete
(`programs/sdelete`), or by Parallx itself while that is not here or cannot open
the file (a path over 260 characters). It gets a throwaway name first (`….erasing`),
so nothing saved later under the old name is touched. One thing after another,
also after Parallx closes; what a shutdown cut off, or what is on a drive that is
not connected (`erase-queue.json`), is finished at a later start. `electron/secureErase.cjs` does it, for deletes the user makes too.
A test run only deletes.

## In the workspace (`.parallx/`)

Its database, pages, chats and settings, its Python (`venv/`) and that
Python's temporary files (`tmp/`), so an encrypted drive keeps its own.

## Outside both

| Where | What | Why |
|---|---|---|
| `%USERPROFILE%\.parallx\` | The Google client file, and an older copy of the Gmail sign-in | Google sync still reads the client file there |
| `%LOCALAPPDATA%\CrashDumps` | Windows' own copy of a crashed program's memory | Windows writes it; Parallx sees its own within seconds and clears it (`electron/crashDumps.cjs`) |
| Recycle Bin | A deleted template or skill draft | So it can be brought back; off in the delete settings |
| The user's Downloads | A browser download with no workspace open | |
| The system's temp folder | What the user's own terminal, or a program Parallx opens a file in, writes | Theirs, not Parallx's |

## What it depends on

Ollama (the user's own install) for local models. Everything else is in the
app's folder: the document reader, the picture engines, ffmpeg, ImageMagick.
A workspace's Python is made from the Python installed on the computer.

## The rules in code

- Temporary files: `os.tmpdir()` in the main process, `TEMP` in anything it
  starts. `electron/sessionTemp.cjs` points both at the run's folder. Cleaning
  up after a job is still right, but nothing relies on it.
- Tests: `tests/unit/setup/runTemp.ts` and `scripts/probes.mjs` do the same
  for test runs. `tests/probes/leaves-nothing-behind-probe.mjs` proves the
  app's side, a kill included.
