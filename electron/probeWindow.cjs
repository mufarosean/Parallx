// probeWindow.cjs — whether this run of the app may show a window.
//
// A test run never shows one: the owner works at this machine, and a probe's
// window over his work is never wanted. His rule (2026-12-09): "hidden should
// be default. If you need something unhidden you ask first." The window still
// paints, so screenshots work. PARALLX_SHOW_WINDOW=1 shows it, and is set only
// with his word. PARALLX_HIDDEN_PROBE=1 hides outside test mode too.
'use strict';

/** True when no window of this run may be shown. */
function hiddenRun(env) {
  return env.PARALLX_HIDDEN_PROBE === '1' || (env.PARALLX_TEST_MODE === '1' && env.PARALLX_SHOW_WINDOW !== '1');
}

module.exports = { hiddenRun };
