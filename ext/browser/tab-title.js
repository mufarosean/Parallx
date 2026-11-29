// tab-title.js — a Browser tab is named for the page in it (the rule every
// tab follows): History, a page's title, or "Private: …" / "Assistant: …".
// It goes through the API's one owned rename, places.setTitle (a tool renames
// only its own tabs); there is no editors.setEditorTitle on the API.

/** The tab's name for page title t. kind: { isPrivate, isAgent, agentPrivate }. */
export function browserTabLabel(t, kind) {
  const page = t || 'Web Page';
  if (kind.isPrivate) return `Private: ${page}`;
  if (kind.isAgent) return `${kind.agentPrivate ? 'Private Assistant' : 'Assistant'}: ${page}`;
  return page;
}

/** Rename the Browser's own tab editorId to label; false when it could not. */
export function nameBrowserTab(api, editorId, label) {
  try { return !!(editorId && api.places?.setTitle?.(editorId, label)); } catch { return false; }
}
