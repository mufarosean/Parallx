// dashboardCommandTarget.ts — which dashboard a command means.
//
// The dashboard commands (Add Widget, Refresh All) fire DOM events the panes
// react to. A pane stays mounted, hidden, after its tab is left, so "the pane
// in the DOM" is no longer "the pane on screen": with two dashboards open,
// Add Widget put the new widget on the hidden one. The command names the
// active dashboard editor, and each pane answers only for itself.

/** The active editor's id when it is a dashboard; undefined otherwise, and then every mounted dashboard answers. */
export function activeDashboardEditorId(openEditors: readonly { readonly id: string; readonly isActive: boolean }[]): string | undefined {
  const active = openEditors.find((e) => e.isActive);
  return active && active.id.includes(':dashboard:') ? active.id : undefined;
}

/** Whether a command event is for the pane showing `inputId`: it names that editor, or none. */
export function isForPane(event: Event, inputId: string | undefined): boolean {
  const target = (event as CustomEvent<{ editorId?: string } | undefined>).detail?.editorId;
  return !target || target === inputId;
}

/**
 * A refresh you started is something you did by hand: say so, with the
 * command that does it again, so a daily habit of it can be offered as a
 * routine. A scheduled refresh is not yours and is never signalled.
 */
export function signalUserRefresh(commands: { executeCommand?(id: string, ...args: unknown[]): unknown } | undefined, widgetId: string, title: string): void {
  void Promise.resolve(commands?.executeCommand?.('parallx.autonomy.signal', {
    source: 'dashboard', kind: 'widget-refresh', severity: 'info', actor: 'user',
    title: `refresh ${title}`, repeat: { commandId: 'dashboard.refreshWidget', args: [widgetId] },
  })).catch(() => { /* the signal bus is optional */ });
}
