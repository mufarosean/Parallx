// viewCommands.ts — View visibility, view move, and sidebar switch commands
//
// Extracted from structuralCommands.ts during Milestone 7.2 Phase D (C.7).

import type { CommandDescriptor } from './commandTypes.js';
import { wb } from './structuralCommandTypes.js';
import type { WorkbenchLike, ViewContainerLike } from './structuralCommandTypes.js';
import { Orientation } from '../layout/layoutTypes.js';
import { resizeFromFocus } from '../ui/keyboardResize.js';
import { CLOSE_DIALOG_COMMAND, closeDialog } from '../ui/dialog.js';

// ─── View Commands ───────────────────────────────────────────────────────────

export const showCommands: CommandDescriptor = {
  id: 'workbench.action.showCommands',
  title: 'Show All Commands',
  category: 'View',
  keybinding: 'Ctrl+Shift+P',
  aiInvocable: true,
  aiDescription: 'Open the command palette listing every available command.',
  handler(ctx) {
    wb(ctx).toggleCommandPalette();
  },
};

export const quickOpen: CommandDescriptor = {
  id: 'workbench.action.quickOpen',
  title: 'Go to File…',
  category: 'View',
  keybinding: 'Ctrl+P',
  aiInvocable: true,
  aiDescription: 'Open the quick file picker to navigate to a file by name.',
  handler(ctx) {
    wb(ctx).showQuickOpen();
  },
};

export const gotoLine: CommandDescriptor = {
  id: 'workbench.action.gotoLine',
  title: 'Go to Line/Column…',
  category: 'Go',
  keybinding: 'Ctrl+G',
  handler(ctx) {
    wb(ctx).showGoToLine();
  },
};

// The three visibility toggles address AREAS of the body, not parts: with
// everything movable, "toggle the panel" stopped meaning anything once the
// panel could live on the left edge. Ctrl+J hides whatever occupies the
// bottom; the ids stay stable for keybindings and old muscle memory.

export const toggleSidebar: CommandDescriptor = {
  id: 'workbench.action.toggleSidebar',
  title: 'Toggle Left Area',
  category: 'View',
  keybinding: 'Ctrl+B',
  aiInvocable: true,
  aiDescription: 'Show or hide everything left of the editor (sidebar, and anything stacked with it).',
  handler(ctx) {
    wb(ctx).toggleArea('left');
  },
};

export const togglePanel: CommandDescriptor = {
  id: 'workbench.action.togglePanel',
  title: 'Toggle Bottom Area',
  category: 'View',
  keybinding: 'Ctrl+J',
  aiInvocable: true,
  aiDescription: 'Show or hide everything below the editor (panel, and anything parked at the bottom).',
  handler(ctx) {
    wb(ctx).toggleArea('bottom');
  },
};

export const saveLayout: CommandDescriptor = {
  id: 'workbench.action.saveLayout',
  title: 'Save Current Layout',
  category: 'View',
  aiInvocable: true,
  aiDescription: 'Save the current workbench layout, optionally under a given name (default: a dated name); rename or apply it from Settings > Layouts.',
  handler(ctx, ...args: unknown[]) {
    const name = typeof args[0] === 'string' ? args[0] : '';
    void wb(ctx).saveCurrentLayout(name);
  },
};

export const addWidget: CommandDescriptor = {
  id: 'workbench.action.addWidget',
  title: 'Add Widget to Workbench',
  category: 'View',
  aiInvocable: true,
  aiDescription: 'Open the widget type picker; the chosen widget is seated in the workbench itself (not a dashboard).',
  handler(ctx) {
    wb(ctx).showAddWidgetMenu();
  },
};

export const adoptWidget: CommandDescriptor = {
  id: 'workbench.action.adoptWidget',
  title: 'Move Widget to Workbench',
  category: 'View',
  aiDescription: 'Move an existing dashboard widget (by instance id) into the workbench as a standalone seat.',
  handler(ctx, ...args: unknown[]) {
    const widgetId = args[0];
    if (typeof widgetId === 'string') {
      void wb(ctx).adoptWidget(widgetId);
    }
  },
};

export const toggleMaximizedPanel: CommandDescriptor = {
  id: 'workbench.action.toggleMaximizedPanel',
  title: 'Toggle Maximized Panel',
  category: 'View',
  aiInvocable: true,
  aiDescription: 'Maximize or restore the bottom panel.',
  handler(ctx) {
    wb(ctx).toggleMaximizedPanel();
  },
};

export const toggleAuxiliaryBar: CommandDescriptor = {
  id: 'workbench.action.toggleAuxiliaryBar',
  title: 'Toggle Right Area',
  category: 'View',
  aiInvocable: true,
  aiDescription: 'Show or hide everything right of the editor (secondary side bar, and anything docked there).',
  handler(ctx) {
    wb(ctx).toggleArea('right');
  },
};

export const toggleStatusBar: CommandDescriptor = {
  id: 'workbench.action.toggleStatusbarVisibility',
  title: 'Toggle Status Bar Visibility',
  category: 'View',
  aiInvocable: true,
  aiDescription: 'Show or hide the status bar at the bottom of the window.',
  handler(ctx) {
    const w = wb(ctx);
    w.toggleStatusBar();
  },
};

/** Close Dialog: what the Cancel button of a kit dialog (src/ui/dialog.ts, api.ui.showDialog) runs. Escape does the same from inside it; with none open it does nothing. */
export const closeDialogCommand: CommandDescriptor = {
  id: CLOSE_DIALOG_COMMAND,
  title: 'Close Dialog',
  category: 'View',
  handler() {
    return closeDialog();
  },
};

export const toggleZenMode: CommandDescriptor = {
  id: 'workbench.action.toggleZenMode',
  title: 'Toggle Zen Mode',
  category: 'View',
  keybinding: 'Ctrl+K Z',
  aiInvocable: true,
  aiDescription: 'Enter or exit distraction-free Zen mode.',
  handler(ctx) {
    wb(ctx).toggleZenMode();
  },
};

// ─── View Move Commands ──────────────────────────────────────────────────────

export const viewMoveToSidebar: CommandDescriptor = {
  id: 'view.moveToSidebar',
  title: 'Move View to Sidebar',
  category: 'View',
  aiInvocable: true,
  aiDescription: 'Move the active view container to the sidebar.',
  handler(ctx, viewId?: unknown) {
    if (typeof viewId !== 'string') {
      console.warn('[Command] view.moveToSidebar requires a string viewId argument');
      return;
    }
    const w = wb(ctx);
    const targetContainer = w._sidebarContainer;
    const sourceContainer = _findViewContainer(w, viewId);
    if (!sourceContainer) {
      console.warn('[Command] view.moveToSidebar — view "%s" not found in any container', viewId);
      return;
    }
    if (sourceContainer.id === targetContainer.id) {
      console.log('[Command] view.moveToSidebar — view "%s" already in sidebar', viewId);
      return;
    }
    const view = sourceContainer.removeView(viewId);
    if (view) {
      targetContainer.addView(view);
      w._layoutViewContainers();
      console.log('[Command] Moved view "%s" to sidebar', viewId);
    }
  },
};

export const viewMoveToPanel: CommandDescriptor = {
  id: 'view.moveToPanel',
  title: 'Move View to Panel',
  category: 'View',
  aiInvocable: true,
  aiDescription: 'Move the active view container to the bottom panel.',
  handler(ctx, viewId?: unknown) {
    if (typeof viewId !== 'string') {
      console.warn('[Command] view.moveToPanel requires a string viewId argument');
      return;
    }
    const w = wb(ctx);
    const targetContainer = w._panelContainer;
    const sourceContainer = _findViewContainer(w, viewId);
    if (!sourceContainer) {
      console.warn('[Command] view.moveToPanel — view "%s" not found in any container', viewId);
      return;
    }
    if (sourceContainer.id === targetContainer.id) {
      console.log('[Command] view.moveToPanel — view "%s" already in panel', viewId);
      return;
    }
    const view = sourceContainer.removeView(viewId);
    if (view) {
      targetContainer.addView(view);
      w._layoutViewContainers();
      console.log('[Command] Moved view "%s" to panel', viewId);
    }
  },
};

export const partResize: CommandDescriptor = {
  id: 'part.resize',
  title: 'Resize Part',
  category: 'Layout',
  handler(ctx, partId?: unknown, delta?: unknown) {
    if (typeof partId !== 'string' || typeof delta !== 'number') {
      console.warn('[Command] part.resize requires (partId: string, delta: number)');
      return;
    }
    const w = wb(ctx);
    const current = w._grid.getViewSize(partId);
    if (current === undefined) {
      console.warn('[Command] part.resize — part "%s" not found in the grid', partId);
      return;
    }
    // Address the part by id, wherever it sits in the tree. The sash-index
    // walk this replaces broke the moment a part sat one branch deeper.
    w._grid.resizeView(partId, current + delta);
    w._layoutViewContainers();
    console.log('[Command] Resized part "%s" by %dpx', partId, delta);
  },
};

// Resize the area holding focus from the keyboard: the same move as dragging
// the divider beside it. Width moves the nearest left-right divider, height
// the nearest top-bottom one.
const RESIZE_STEP = 24;
function resizeFocusedPart(ctx: Parameters<CommandDescriptor['handler']>[0], axis: Orientation, sign: 1 | -1): void {
  const w = wb(ctx);
  // A pane with its own divider (keyboardResize.ts) comes first.
  if (resizeFromFocus(axis === Orientation.Horizontal ? 'width' : 'height', sign * RESIZE_STEP)) return;
  // Height inside a stack of sections: the section holding focus, against its neighbour.
  const section = document.activeElement?.closest<HTMLElement>('.view-section[data-view-id]')?.dataset.viewId;
  if (axis === Orientation.Vertical && section && _findViewContainer(w, section)?.resizeSection?.(section, sign * RESIZE_STEP)) return;
  const partId = document.activeElement?.closest('[data-part-id]')?.getAttribute('data-part-id');
  const rect = partId && w._grid.hasView(partId) ? w._grid.getViewRect(partId) : undefined;
  if (!partId || !rect) return;
  const size = axis === Orientation.Horizontal ? rect.width : rect.height;
  w._grid.resizeView(partId, size + sign * RESIZE_STEP, axis);
  w._layoutViewContainers();
}
const resizeCommand = (id: string, title: string, keybinding: string, axis: Orientation, sign: 1 | -1): CommandDescriptor => ({
  id, title, category: 'View', keybinding, handler: (ctx) => resizeFocusedPart(ctx, axis, sign),
});
export const increaseViewWidth = resizeCommand('workbench.action.increaseViewWidth', 'View: Make Focused Area Wider', 'Ctrl+Alt+Shift+ArrowRight', Orientation.Horizontal, 1);
export const decreaseViewWidth = resizeCommand('workbench.action.decreaseViewWidth', 'View: Make Focused Area Narrower', 'Ctrl+Alt+Shift+ArrowLeft', Orientation.Horizontal, -1);
export const increaseViewHeight = resizeCommand('workbench.action.increaseViewHeight', 'View: Make Focused Area Taller', 'Ctrl+Alt+Shift+ArrowUp', Orientation.Vertical, 1);
export const decreaseViewHeight = resizeCommand('workbench.action.decreaseViewHeight', 'View: Make Focused Area Shorter', 'Ctrl+Alt+Shift+ArrowDown', Orientation.Vertical, -1);

// ─── Sidebar view switch ─────────────────────────────────────────────────────

export const showExplorerView: CommandDescriptor = {
  id: 'workbench.view.explorer',
  title: 'Explorer: Show Explorer',
  category: 'View',
  aiInvocable: true,
  aiDescription: 'Reveal the file explorer view in the sidebar.',
  handler(ctx) {
    wb(ctx).showSidebarView('view.explorer');
  },
};

/** Generic command to show any sidebar view by its view ID. */
export const showView: CommandDescriptor = {
  id: 'workbench.view.show',
  title: 'View: Show View',
  category: 'View',
  handler(ctx, ...args: unknown[]) {
    const viewId = args[0];
    if (typeof viewId === 'string') {
      wb(ctx).showSidebarView(viewId);
    }
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function _findViewContainer(w: WorkbenchLike, viewId: string): ViewContainerLike | undefined {
  const containers: ViewContainerLike[] = [w._sidebarContainer, w._panelContainer];
  if (w._auxBarContainer) containers.push(w._auxBarContainer);
  return containers.find(c => c.getView(viewId) !== undefined);
}

