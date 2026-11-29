// history-once.js — the History page opens once (the rule every tab
// follows: nothing opens twice). The sidebar's History row, Ctrl+H and the
// command bring a tab already showing History to the front; only when there
// is none does the row open a tab for it (and the command turn the page in
// front to History, as before). A press while History is still opening
// waits for that one.

export const HISTORY_URL = 'about:history';

/** The editor id of an open tab showing History, or about to show it on mounting; null when none. */
export function historyEditorOf(panes, pendingUrls, editorIdOf) {
  for (const [id, p] of panes) if (p && !p.disposed && p.url === HISTORY_URL) { const e = editorIdOf(id); if (e) return e; }
  for (const [id, url] of pendingUrls) if (url === HISTORY_URL) { const e = editorIdOf(id); if (e) return e; }
  return null;
}

let opening = null;

/**
 * Show History once. h: { panes, pendingUrls (instance id → url, before a
 * tab mounts), editorIdOf(instanceId) → the open editor's id or null,
 * focusEditor(id), open() (a new History tab, or History in the page in front) }.
 */
export function showHistoryOnce(h) {
  if (opening) return opening;
  const editorId = historyEditorOf(h.panes, h.pendingUrls, h.editorIdOf);
  const run = editorId
    ? Promise.resolve(h.focusEditor(editorId)).catch(() => {})
    : Promise.resolve().then(() => h.open());
  opening = run.finally(() => { opening = null; });
  return opening;
}
