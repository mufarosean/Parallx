// gestureRecord.ts — which elements answer a right click, a double click or a drag.
//
// A person finds a row's menu by trying; a screen reader or anything else that
// works the app for a person cannot see that one is there, because the
// platform has no way to ask an element what it listens for. This notes it as
// the listener is added: one WeakSet entry, nothing kept alive, nothing run
// when the gesture happens. `gesturesOf` is the question (api.ui.gesturesOf).

import type { IDisposable } from '../platform/lifecycle.js';

export interface IGestures {
  /** A right click (or Shift+F10) here opens something. */
  readonly menu: boolean;
  readonly doubleClick: boolean;
  /** It can be picked up and moved, or dragged to a size. */
  readonly drag: boolean;
}

const noted = { contextmenu: new WeakSet<EventTarget>(), dblclick: new WeakSet<EventTarget>(), drag: new WeakSet<EventTarget>() };

/** A drag that starts with a press helper says so itself (onDragPress). */
export function noteDrag(el: EventTarget): void { noted.drag.add(el); }

/** From here on, elements that listen for a right or double click are noted. */
export function installGestureRecord(win: Window & typeof globalThis = window): IDisposable {
  const proto = win.EventTarget.prototype;
  const add = proto.addEventListener;
  const noting = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]): void {
    if (type === 'contextmenu' || type === 'dblclick') noted[type].add(this ?? win);
    add.call(this ?? win, type, ...rest);
  };
  proto.addEventListener = noting;
  return { dispose: () => { if (proto.addEventListener === noting) proto.addEventListener = add; } };
}

/** Where a list ends: what listens on the list itself is about the list, so it is asked only for the list's own rows. */
const LIST = '[role=tree],[role=list],[role=listbox],[role=tablist],[role=grid],[role=menu],ul,table';

/** What `el` answers to, by itself or through the row or list it sits in; `own`: by itself alone (a button in a row is not the row). */
export function gesturesOf(el: Element, own = false): IGestures {
  let menu = false, doubleClick = false, drag = false, lists = 0;
  for (let n: Element | null = el, up = 0; n && n !== el.ownerDocument.body && up < (own ? 1 : 8) && lists < 2; n = n.parentElement, up++) {
    menu ||= noted.contextmenu.has(n);
    doubleClick ||= noted.dblclick.has(n);
    drag ||= up < 2 && (noted.drag.has(n) || n.getAttribute('draggable') === 'true');
    if (n.matches(LIST)) lists++;
  }
  return { menu, doubleClick, drag };
}
