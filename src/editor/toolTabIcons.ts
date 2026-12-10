// toolTabIcons.ts — the icon a tool's tabs carry when the editor brings none
//
// A tab shows its editor's own icon (a page's, a sheet's) or its file type's.
// An editor with neither (a tool's home, a session, a board) takes the icon
// of the tool that opened it: the one on the tool's row in the column. The
// workbench records that icon here as each tool's container arrives and
// forgets it when the container goes; nothing here names a tool.

import { Emitter, type Event } from '../platform/events.js';
import { getFileTypeIcon } from '../ui/iconRegistry.js';

const _byContainer = new Map<string, { toolId: string; iconHtml: string }>();
const _onDidChange = new Emitter<void>();

/** Fires when a tool's icon arrives or goes, so open tabs can redraw. */
export const onDidChangeToolTabIcons: Event<void> = _onDidChange.event;

/** Record the icon of one of a tool's containers. */
export function setToolTabIcon(containerId: string, toolId: string, iconHtml: string): void {
  const had = _byContainer.get(containerId);
  if (had?.toolId === toolId && had.iconHtml === iconHtml) return;
  _byContainer.set(containerId, { toolId, iconHtml });
  _onDidChange.fire();
}

/** The container is gone (its tool was turned off, or the workspace changed). */
export function removeToolTabIcon(containerId: string): void {
  if (_byContainer.delete(containerId)) _onDidChange.fire();
}

/** The icon for a tool's tabs: its first container's, or none. */
export function toolTabIcon(toolId: string | undefined): string | undefined {
  if (!toolId) return undefined;
  for (const entry of _byContainer.values()) if (entry.toolId === toolId) return entry.iconHtml;
  return undefined;
}

/**
 * The icon a tab shows: the editor's own first (a page's, a sheet's, the
 * registry icon it named), then its file type's, then its tool's.
 */
export function tabIconOf(editor: { readonly name: string; readonly iconHtml?: string; readonly ownerToolId?: string }): string | undefined {
  if (editor.iconHtml) return editor.iconHtml;
  const ext = editor.name.match(/\.([a-zA-Z0-9]+)$/);
  return ext ? getFileTypeIcon(ext[1]) : toolTabIcon(editor.ownerToolId);
}

// ─── Editor types that share one tab ────────────────────────────────────────
// A tool may say its editors share one place in the tab row (many of one
// kind, listed in the tool's own view): the row then shows only the one
// of them last shown in that group. Nothing here names a tool.

const _sharedTypes = new Set<string>();
const _lastShown = new WeakMap<object, Map<string, string>>();

/** Turn one tab per editor type on or off for a type (its tool registers or goes). */
export function setSharedTabType(typeId: string, shared: boolean): void {
  if (shared ? _sharedTypes.has(typeId) : !_sharedTypes.has(typeId)) return;
  if (shared) _sharedTypes.add(typeId); else _sharedTypes.delete(typeId);
  _onDidChange.fire();
}

/**
 * The editors a group's tab row shows: every editor, except that of a shared
 * type only the active one, or else the one of that type shown last, or else
 * the last opened. The shared tab keeps one place: where the first of its
 * type sits, so switching between them never moves it along the row.
 */
export function tabRowEditors<T extends { readonly id: string; readonly typeId: string }>(group: object, editors: readonly T[], active: T | undefined): T[] {
  if (_sharedTypes.size === 0) return [...editors];
  let last = _lastShown.get(group);
  if (!last) { last = new Map(); _lastShown.set(group, last); }
  if (active && _sharedTypes.has(active.typeId)) last.set(active.typeId, active.id);
  const keep = new Map<string, string>();
  for (const e of editors) {
    if (!_sharedTypes.has(e.typeId)) continue;
    const had = keep.get(e.typeId);
    if (had === undefined || e.id === last.get(e.typeId) || (had !== last.get(e.typeId))) keep.set(e.typeId, e.id);
  }
  const byId = new Map(editors.map((e) => [e.id, e]));
  const placed = new Set<string>();
  const row: T[] = [];
  for (const e of editors) {
    if (!_sharedTypes.has(e.typeId)) { row.push(e); continue; }
    if (placed.has(e.typeId)) continue;
    placed.add(e.typeId);
    row.push(byId.get(keep.get(e.typeId)!)!);
  }
  return row;
}

// ─── A + after the last tab ─────────────────────────────────────────────────
// A tool may put a + right after the last tab of every group's tab row, the
// way a browser opens a new tab (its editor provider's `newTab`). It shows
// while the tool runs and goes with it.

export interface ITabRowNewAction { readonly title: string; readonly command: string; readonly icon?: string }
const _newActions = new Map<string, ITabRowNewAction>();

/** Set or clear the + an editor type puts after the last tab. */
export function setNewTabAction(typeId: string, action: ITabRowNewAction | undefined): void {
  if (!action && !_newActions.has(typeId)) return;
  if (action) _newActions.set(typeId, action); else _newActions.delete(typeId);
  _onDidChange.fire();
}

/** The + buttons after the last tab, one per type that asked. */
export function newTabActions(): readonly (ITabRowNewAction & { readonly typeId: string })[] { return [..._newActions].map(([typeId, a]) => ({ ...a, typeId })); }
