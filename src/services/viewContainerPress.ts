// viewContainerPress.ts — a person's own press of a view container's icon
//
// A tool that owns a view container may want to know that the person pressed
// its icon in the activity bar (to bring its first screen forward), which is
// not the same as its column coming into view: the app's start, a command and
// a restored layout show a column with nothing pressed. The activity bar
// reports each real press here and `api.views.onDidPressContainer` hands it
// to the tool that asked about that container. The core names no tool.

import { Emitter, type Event } from '../platform/events.js';

const pressed = new Emitter<string>();

/** Fires with the container's id when the person presses its icon (a mouse, a finger, Enter or Space on it). */
export const onDidPressViewContainer: Event<string> = pressed.event;

/** The activity bar: this container's icon was pressed by the person. */
export function reportViewContainerPressed(containerId: string): void {
  pressed.fire(containerId);
}
