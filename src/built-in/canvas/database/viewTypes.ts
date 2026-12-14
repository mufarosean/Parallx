// viewTypes.ts — every kind of view a database can have: the seven built in,
// and the ones a running tool contributed (api.canvas.registerDatabaseView).
//
// The canvas names no tool here. A contributed type is read from the hub; a
// view whose type no running tool provides stays what it is (never a Table),
// keeps its settings, and shows a note saying where it comes from.
//
// A view keeps a contributed type's settings apart from the built-in ones,
// in config.contributed[typeId] = { from, config }: changing a view's layout
// and back loses nothing, and `from` names the tool while it is off.

import type { DisposableStore } from '../../../platform/lifecycle.js';
import { createBlock } from '../../../ui/kit.js';
import { getContributedDatabaseView, getContributedDatabaseViews, type CanvasDatabaseViewContext, type CanvasDatabaseViewHandle, type ContributedDatabaseView } from '../../../api/bridges/canvasDatabaseViewsBridge.js';
import { DATABASE_VIEW_TYPES, type DatabaseViewType, type IDatabaseView } from './databaseTypes.js';
import { renderTableView, type ITableViewDeps } from './tableView.js';
import { renderBoardView } from './boardView.js';
import { renderListView } from './listView.js';
import { renderGalleryView } from './galleryView.js';
import { renderCalendarView } from './calendarView.js';
import { renderTimelineView } from './timelineView.js';
import { renderChartView } from './chartView.js';
import type { IViewDeps, IViewState } from './viewShared.js';

/** Each built-in view type's name and icon, for tabs and menus. */
export const VIEW_META: Record<DatabaseViewType, { label: string; icon: string }> = {
  table: { label: 'Table', icon: 'table' },
  board: { label: 'Board', icon: 'kanban' },
  list: { label: 'List', icon: 'list' },
  gallery: { label: 'Gallery', icon: 'layout-grid' },
  calendar: { label: 'Calendar', icon: 'calendar' },
  timeline: { label: 'Timeline', icon: 'calendar-days' },
  chart: { label: 'Chart', icon: 'chart-bar' },
};

const isBuiltIn = (type: string): type is DatabaseViewType => (DATABASE_VIEW_TYPES as readonly string[]).includes(type);

/** A view type's name and icon: built in, contributed, or (its tool is off) what a view of it can still show. */
export function viewTypeMeta(type: string): { label: string; icon: string } {
  if (isBuiltIn(type)) return VIEW_META[type];
  const c = getContributedDatabaseView(type);
  return c ? { label: c.registration.label, icon: c.registration.icon } : { label: 'View', icon: 'puzzle' };
}

/** The types a view can be made as or changed to: the built-in ones, then what running tools contributed. */
export function viewTypeChoices(): readonly { type: string; label: string; icon: string }[] {
  return [
    ...DATABASE_VIEW_TYPES.map((type) => ({ type, ...VIEW_META[type] })),
    ...getContributedDatabaseViews().map((c) => ({ type: c.registration.typeId, label: c.registration.label, icon: c.registration.icon })),
  ];
}

/** Draw a built-in view. */
export function renderBuiltInView(host: HTMLElement, state: IViewState, deps: IViewDeps, tableDeps: () => ITableViewDeps, store: DisposableStore): void {
  switch (state.view.type) {
    case 'board': renderBoardView(host, state, deps, store); break;
    case 'list': renderListView(host, state, deps, store); break;
    case 'gallery': renderGalleryView(host, state, deps, store); break;
    case 'calendar': renderCalendarView(host, state, deps, store); break;
    case 'timeline': renderTimelineView(host, state, deps, store); break;
    case 'chart': renderChartView(host, state, deps, store); break;
    default: renderTableView(host, state, tableDeps(), store);
  }
}

interface IKept { readonly from: string; readonly config: Record<string, unknown> }

function keptOf(view: IDatabaseView): IKept {
  const all = view.config.contributed;
  const mine = all && typeof all === 'object' ? (all as Record<string, unknown>)[view.type] : null;
  const o = (mine && typeof mine === 'object' ? mine : {}) as { from?: unknown; config?: unknown };
  return { from: typeof o.from === 'string' ? o.from : '', config: o.config && typeof o.config === 'object' ? { ...(o.config as Record<string, unknown>) } : {} };
}

function withKept(view: IDatabaseView, kept: IKept): Record<string, unknown> {
  const all = view.config.contributed && typeof view.config.contributed === 'object' ? view.config.contributed as Record<string, unknown> : {};
  return { ...view.config, contributed: { ...all, [view.type]: kept } };
}

/** What the pane shows of a database apart from what contributed views keep: the same text, the same header and tabs. */
export function shellSignature(parts: readonly unknown[], views: readonly IDatabaseView[]): string {
  return JSON.stringify([parts, views.map((v) => ({ ...v, config: { ...v.config, contributed: undefined } }))]);
}

export interface IContributedViewDeps {
  locked(): boolean;
  /** Store a view's whole config. */
  setViewConfig(viewId: string, config: Record<string, unknown>): Promise<void>;
  /** The page ids of the rows the view's filter and sort give, read now. */
  rowIds(view: IDatabaseView): Promise<readonly string[]>;
}

/**
 * The one contributed view a pane shows. Its drawing is kept while the same
 * view of the same tool stays in front, however often the pane redraws: a
 * frame inside it is not started again by a row changing.
 */
export class ContributedViewHost {
  private _shown: { view: IDatabaseView; readonly entry: ContributedDatabaseView; readonly body: HTMLElement; handle: CanvasDatabaseViewHandle | null; writing: number } | null = null;

  constructor(private readonly _databaseId: () => string, private readonly _deps: IContributedViewDeps) {}

  /** The body that holds `view`'s drawing, when it is the one shown and its tool still provides it; else nothing is kept. */
  keptBody(view: IDatabaseView | null): HTMLElement | null {
    const s = this._shown;
    if (s && view && s.view.id === view.id && s.view.type === view.type && getContributedDatabaseView(view.type) === s.entry && s.body.isConnected) return s.body;
    this.clear();
    return null;
  }

  /** Draw `view` into `body` when its type is not built in (true), or leave it to the built-in views (false). */
  draw(body: HTMLElement, view: IDatabaseView): boolean {
    if (isBuiltIn(view.type)) { this.clear(); return false; }
    if (this.keptBody(view) === body && this._shown) {
      // While the view's own write is on its way, what it kept is not undone by an older copy read back.
      this._shown.view = this._shown.writing ? { ...view, config: this._shown.view.config } : view;
      this._update();
      return true;
    }
    body.textContent = '';
    const entry = getContributedDatabaseView(view.type);
    if (!entry) {
      const from = keptOf(view).from;
      createBlock(body, 'p', { className: 'canvas-db-view-note', text: from
        ? `This view comes from ${from}, which is turned off. Turn it on in Tools to see it. What it keeps is kept.`
        : 'The tool this view comes from is turned off. What it keeps is kept.' });
      return true;
    }
    const shown = { view, entry, body, handle: null as CanvasDatabaseViewHandle | null, writing: 0 };
    this._shown = shown;
    const host = this;
    const databaseId = this._databaseId();
    const ctx: CanvasDatabaseViewContext = {
      databaseId,
      viewId: view.id,
      get editable() { return !host._deps.locked(); },
      get config() { return keptOf(shown.view).config; },
      async setConfig(patch) {
        if (host._deps.locked()) throw new Error('This database is locked, so the view cannot be changed.');
        if (host._shown !== shown) return;
        const kept = keptOf(shown.view);
        const config = withKept(shown.view, { from: entry.ownerName, config: { ...kept.config, ...patch } });
        shown.view = { ...shown.view, config };
        shown.writing++;
        try { await host._deps.setViewConfig(view.id, config); } finally { shown.writing--; }
      },
      rowIds: () => host._deps.rowIds(shown.view),
    };
    try {
      shown.handle = entry.registration.render(body, ctx) ?? null;
    } catch (err) {
      console.warn(`[Database] view "${view.type}" could not be drawn:`, err);
      this.clear();
      body.textContent = '';
      createBlock(body, 'p', { className: 'canvas-db-view-note', text: `This view could not be drawn. ${entry.ownerName} reported a problem.` });
      return true;
    }
    // The tool's name is kept with the view, for the note shown while the tool is off.
    if (keptOf(shown.view).from !== entry.ownerName && !this._deps.locked()) {
      // From what is shown now: a save the view made while it was being drawn is in it.
      const config = withKept(shown.view, { ...keptOf(shown.view), from: entry.ownerName });
      shown.view = { ...shown.view, config };
      void this._deps.setViewConfig(view.id, config).catch(() => { /* named next time */ });
    }
    return true;
  }

  private _update(): void {
    try { this._shown?.handle?.update?.(); } catch (err) { console.warn('[Database] view update failed:', err); }
  }

  private _shell = '';
  /** True when nothing the pane shows changed but what contributed views keep: the header and tabs can stay as they are. */
  sameShell(parts: readonly unknown[], views: readonly IDatabaseView[]): boolean {
    const shell = shellSignature(parts, views);
    const same = shell === this._shell;
    this._shell = shell;
    return same;
  }

  clear(): void {
    const s = this._shown;
    // Still the one shown while it is put away: what it saves as it goes is kept.
    try { s?.handle?.dispose?.(); } catch (err) { console.warn('[Database] view dispose failed:', err); }
    if (this._shown === s) this._shown = null;
  }
}
