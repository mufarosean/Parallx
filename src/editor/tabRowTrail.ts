// tabRowTrail.ts — the + right after the last tab of a group's tab row.
//
// Every browser has one: a click opens a new tab where the tabs are. Here a
// tool asks for it (its editor provider's `newTab`) and the core draws it,
// one kit icon button per tool that asked, running that tool's command. It
// goes when the tool is turned off. Nothing here names a tool.

import { createIconButton } from '../ui/kit.js';
import { newTabActions } from './toolTabIcons.js';

let _drawn = new WeakMap<HTMLElement, string>();

/** Draw the + buttons into the slot after the last tab (only when what is asked for changed). */
export function fillTabRowTrail(slot: HTMLElement): void {
  const actions = newTabActions();
  const shape = JSON.stringify(actions);
  if (_drawn.get(slot) === shape) return;
  _drawn.set(slot, shape);
  slot.replaceChildren();
  slot.hidden = actions.length === 0;
  for (const a of actions) createIconButton(slot, { id: null, icon: a.icon || 'plus', title: a.title, size: 'sm', command: a.command }).classList.add('ui-tab-bar-new');
}

/** Tests only: forget what was drawn. */
export function resetTabRowTrail(): void { _drawn = new WeakMap(); }
