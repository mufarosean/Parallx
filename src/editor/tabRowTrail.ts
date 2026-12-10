// tabRowTrail.ts — the + right after the last tab of a group's tab row.
//
// Every browser has one: a click opens a new tab where the tabs are. Here a
// tool asks for it (its editor provider's `newTab`) and the core draws it,
// one kit icon button per tool that asked, running that tool's command. It
// goes when the tool is turned off. Nothing here names a tool.

import { createIconButton } from '../ui/kit.js';
import { addDisposableListener } from '../ui/dom.js';
import { DisposableStore, type IDisposable } from '../platform/lifecycle.js';
import { EditorGroupChangeKind } from './editorTypes.js';
import type { EditorGroupModel } from './editorGroupModel.js';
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
  for (const a of actions) { const b = createIconButton(slot, { id: null, icon: a.icon || 'plus', title: a.title, size: 'sm', command: a.command }); b.classList.add('ui-tab-bar-new'); b.dataset.typeId = a.typeId; }
}

/**
 * Move a type's editors to the end of the group, keeping their order, so its
 * shared tab sits right before the +. Pinned-to-front (sticky) editors stay.
 */
export function sendTypeToEnd(model: Pick<EditorGroupModel, 'editors' | 'indexOf' | 'moveEditor' | 'isSticky'>, typeId: string): void {
  for (const e of model.editors.filter((x) => x.typeId === typeId)) {
    const at = model.indexOf(e);
    if (at >= 0 && !model.isSticky(at)) model.moveEditor(at, model.editors.length - 1);
  }
}

/**
 * Wire a group's + : a click (or Enter) makes that group the active one before
 * the tool's command runs, so the tab opens there; the tab it opens moves to
 * the end, where the + was. A browser adds a tab after the last one, not back
 * where that tool's tab first sat among the others.
 */
export function watchTabRowTrail(slot: HTMLElement, model: Pick<EditorGroupModel, 'editors' | 'indexOf' | 'moveEditor' | 'isSticky' | 'onDidChange'>, activate: () => void): IDisposable {
  const store = new DisposableStore();
  let waiting: { typeId: string; until: number } | undefined;
  store.add(addDisposableListener(slot, 'click', (e) => {
    const typeId = (e.target as Element | null)?.closest?.<HTMLElement>('.ui-tab-bar-new')?.dataset.typeId;
    if (!typeId) return;
    waiting = { typeId, until: Date.now() + 10000 };
    activate();
  }, true));
  store.add(model.onDidChange((ev) => {
    if (!waiting || ev.kind !== EditorGroupChangeKind.EditorOpen || ev.editor?.typeId !== waiting.typeId) return;
    const late = Date.now() > waiting.until;
    const typeId = waiting.typeId;
    waiting = undefined;
    if (!late) queueMicrotask(() => sendTypeToEnd(model, typeId)); // after the open returns its index, before the next paint
  }));
  return store;
}

/** Tests only: forget what was drawn. */
export function resetTabRowTrail(): void { _drawn = new WeakMap(); }
