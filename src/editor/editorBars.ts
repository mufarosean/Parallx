// editorBars.ts — bars that tools place over an open editor
//
// A tool that works alongside what is open (a session's timer over the
// paper being read) puts a bar over that editor: a line above the pane,
// under the tabs, shown while that editor is in front of its group and
// hidden while another tab is. The core names no tool: the registry holds
// elements by editor id, and each editor group shows the bars of the editor
// it has in front. A tool reaches it through `api.editors.createEditorBar`,
// which takes the bar away when the editor closes or the tool is turned off.

import { Emitter, type Event } from '../platform/events.js';
import type { IDisposable } from '../platform/lifecycle.js';

interface IEditorBarEntry {
  readonly editorId: string;
  readonly element: HTMLElement;
}

const _bars: IEditorBarEntry[] = [];
const _onDidChange = new Emitter<void>();

/** Fires when a bar is added or taken away. */
export const onDidChangeEditorBars: Event<void> = _onDidChange.event;

/** Put `element` over the editor `editorId` wherever that editor is in front; disposing takes it away. */
export function addEditorBar(editorId: string, element: HTMLElement): IDisposable {
  const entry: IEditorBarEntry = { editorId, element };
  _bars.push(entry);
  _onDidChange.fire();
  let done = false;
  return {
    dispose: () => {
      if (done) return;
      done = true;
      const at = _bars.indexOf(entry);
      if (at >= 0) _bars.splice(at, 1);
      element.remove();
      _onDidChange.fire();
    },
  };
}

/** The bars over an editor, in the order they were placed. */
export function editorBarsOf(editorId: string): HTMLElement[] {
  return _bars.filter((b) => b.editorId === editorId).map((b) => b.element);
}

/** Tests only: no bar left from another test. */
export function _clearEditorBarsForTest(): void {
  for (const b of _bars.splice(0)) b.element.remove();
  _onDidChange.fire();
}
