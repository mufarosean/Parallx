// main.js — Autopilot: Parallx worked by pressing, typing and scrolling, the
// way a person would (docs/master-list/autopilot.md).
//
// Built so far: the reader (reader.js) and the hands (hands.js), behind two
// commands the probes use.

import { act, settled } from './hands.js';
import { readScreen } from './reader.js';

export function activate(api, context) {
  const read = () => readScreen(document, { gestures: api.ui.gesturesOf });
  context.subscriptions.push(
    api.commands.registerCommand('autopilot.readScreen', read),
    api.commands.registerCommand('autopilot.act', async (step) => { const done = await act(read(), step); await settled(document); return done; }),
  );
}

export function deactivate() {}
