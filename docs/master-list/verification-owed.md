# Verification owed

Shipped work he has not yet judged, and measurements not yet taken.

- **Budget ledger integrity (2026-12-07), his machine only.**
  - The first launch runs migration 019 on his ledger. Review will show
    the copies it found. The dates it changed appear on no screen; each is
    in its row's stored notes.
  - Then a sync, with his model, on his real emails: do transfers come
    back with both accounts?
  - Then the monthly check by hand in Reconcile for checking and savings:
    how big is the gap that remains?

- Re-measure on gemma4:31b at 64K, owed since 2026-11-09: the writing
  styles after the room change (words a reply, replies showing a thought),
  and the two knowledge cases (father, daughter, chef; the two strangers).
- His verdict in the app: Style Text and Start Custom From This; the
  per-character direction lists in Chat Settings; a generated sheet on
  Gemma and Qwen.
- **The app died when a YouTube main video started in the Browser
  (2026-12-03): found and fixed.** He saw it three times; hidden runs never
  got an ad, so never crashed. The crash recording shipped first
  (`electron/crashLog.cjs`: minidumps, never uploaded, in `data/crash-dumps`;
  `data/logs/crashes.log` with each dead child process or page renderer,
  `before-quit`, `main-exit` and any uncaught main-process error) caught his
  crashes at 6:28 and 6:34: the main process, `0xC0000005` reading `0x8` at
  `electron.exe+0xa1e271`, the same stack both times. Symbolized with
  Electron's own v40.2.1 Breakpad symbols (PDB id matched):
  `WebRequest::OnBeforeRequestListenerResult` →
  `ProxyingURLLoaderFactory::InProgressRequest::HandleBeforeRequestRedirect`
  → `ContinueToBeforeRedirect` → `URLLoaderClientProxy::OnReceiveRedirect`
  on a null client. That is electron#52592: a main-process crash when
  onBeforeRequest redirects a CORS preflight; fixed upstream by #53294 in
  43, 44 and 45 only. Reproduced standalone on this machine's 40.2.1: a
  redirected preflight segfaults the process (exit 139); cancelled, it lives.
  The Browser's onBeforeRequest answers redirects (its own main-frame rules
  and the ad blocker's `$redirect` rules, which match whatever the method);
  every answer now goes through `beforeRequestAnswer` (`browserPolicy.cjs`),
  which turns a preflight's redirect into a cancel. Nothing else changes:
  full quality, hardware decoding, every format.
  - Also shipped: assistant tabs muted, no autoplay.
  - Set aside: withholding AV1/VP9 (a cap for a cause not shown) and turning
    off hardware decoding. Electron 43+ would carry the upstream fix; an
    upgrade is its own piece.
  - Owed, his machine only: the same video once more, with an ad.
