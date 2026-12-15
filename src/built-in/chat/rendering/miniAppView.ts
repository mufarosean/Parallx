// miniAppView.ts — a mini-app as a view of a database, and as a section of
// every row's page of one.
//
// Chat contributes one kind of database view (api.canvas.registerDatabaseView,
// the point any tool uses): a Mini-App. The app is given that database and no
// other, with no choosing step: `parallx.data` reads the rows the view's own
// filter and sort give, in the view's order, under the database's column
// names. Its source and what it keeps (`parallx.state`) are kept with the view.

import type { CanvasDatabaseViewRegistration } from '../../../api/bridges/canvasDatabaseViewsBridge.js';
import type { FrameDataSource, FrameStateStore } from '../../../ui/sandboxedHtml.js';
import { createButton } from '../../../ui/kit.js';
import { escapeHtml } from '../../../ui/format.js';
import { htmlFragment } from '../../../ui/answerForms.js';
import { mountMiniApp, parseMiniApp } from '../../../ui/answerFormApp.js';
import type { CanvasRowSectionRegistration } from '../../../api/bridges/canvasRowSectionsBridge.js';
import { createMiniAppData, type MiniAppDatabases, type MiniAppGiven } from './miniAppData.js';
import STARTER from './starter-view-app.md?raw';

export const MINI_APP_VIEW = 'parallx.chat.app';

/** In a view an app is as tall as its content up to this (px); the database's pane scrolls. */
const VIEW_MAX_HEIGHT = 10000;

/** What a new Mini-App view runs until its source is changed: the view's rows, by name. */
// A Windows checkout gives the file CRLF; a textarea gives back LF, so an
// untouched starter would read as changed. Keep the text in LF.
export const STARTER_VIEW_APP = STARTER.replace(/\r\n?/g, '\n').trim();

/** Edit Source and Done of the views drawn now, by key: the button's command runs the one it names. */
export const VIEW_SOURCE_COMMAND = 'chat.miniApp.viewSource';
const _sources = new Map<string, () => void>();
let _nextKey = 0;
export function toggleViewSource(key: unknown): void { _sources.get(String(key))?.(); }

/** Where a hosted app sits: a view of a database, or a section of a row's page. Both keep `src` and `state`. */
interface HostContext {
  readonly databaseId: string;
  readonly editable: boolean;
  readonly config: Readonly<Record<string, unknown>>;
  setConfig(patch: Readonly<Record<string, unknown>>): Promise<void>;
}

/** A mini-app given its database, with Edit Source, drawn into `body`. */
function hostMiniApp(dbs: MiniAppDatabases, body: HTMLElement, ctx: HostContext, how: { readonly starter: string; readonly given: MiniAppGiven }): { update(): void; dispose(): void } {
  let editing = false;
  const sourceKey = `view-${++_nextKey}`;
  // What is drawn: a redraw is for a changed source or lock, never for a row or for what the app kept.
  let drawn: string | null = null;
  // The kept value the running app last read or saved, and the one last seen stored (both as JSON).
  let served: string | null = null;
  let seen = '';
  const listeners = new Set<() => void>();
  const source = (): string => (typeof ctx.config.src === 'string' ? ctx.config.src : how.starter);
  const stateText = (): string => JSON.stringify(ctx.config.state ?? null);
  const key = (): string => `${ctx.editable ? 'e' : 'l'}\n${source()}`;

  const state: FrameStateStore = {
    get: () => { served = stateText(); return ctx.config.state ?? null; },
    set: (value) => {
      if (!ctx.editable) throw new Error('This database is locked, so nothing can be kept.');
      const text = JSON.stringify(value ?? null);
      if (text === stateText()) { served = text; return; }
      served = text;
      seen = text;
      void ctx.setConfig({ state: value }).catch((err) => console.warn('[miniApp] the app could not keep its state:', err));
    },
  };

  const draw = (): void => {
    const src = source();
    drawn = editing ? null : key();
    served = null;
    seen = stateText();
    listeners.clear();
    body.replaceChildren(htmlFragment('<div class="px-af-view"><div class="px-af-view__bar"></div><div class="px-af-view__stage"></div></div>'));
    const bar = body.querySelector<HTMLElement>('.px-af-view__bar')!;
    const stage = body.querySelector<HTMLElement>('.px-af-view__stage')!;
    if (ctx.editable) createButton(bar, { id: null, label: editing ? 'Done' : 'Edit Source', icon: editing ? 'check' : 'pencil', kind: 'ghost', size: 'sm', command: VIEW_SOURCE_COMMAND, args: [sourceKey] });
    if (editing) {
      stage.replaceChildren(htmlFragment(
        `<textarea class="px-af-block__source" spellcheck="false" aria-label="Mini-App source">${escapeHtml(src)}</textarea>`
        + '<p class="px-af-block__hint">The same text the chat writes. Done draws it again.</p>',
      ));
      // Done comes after the text, where Tab goes next.
      bar.parentElement?.appendChild(bar);
      stage.querySelector<HTMLTextAreaElement>('textarea')?.focus();
      return;
    }
    const app = parseMiniApp(src);
    if (!app) {
      stage.replaceChildren(htmlFragment('<p class="px-af-block__hint">This mini-app could not be read. Edit Source shows its text.</p>'));
      return;
    }
    // The rows come from where the app sits; a change is told by that place (update), so nothing is heard twice.
    const rows = createMiniAppData(dbs, () => ({ database: ctx.databaseId, columns: {} }), app.data ?? null, { byName: true, ...how.given });
    const data: FrameDataSource = {
      request: (op, args) => rows.request(op, args),
      onChange(listener) { listeners.add(listener); return { dispose() { listeners.delete(listener); } }; },
    };
    mountMiniApp(stage, app, { state, data, maxHeight: VIEW_MAX_HEIGHT });
  };

  function toggleSource(): void {
    if (editing) {
      editing = false;
      const text = body.querySelector<HTMLTextAreaElement>('textarea')?.value;
      if (text !== undefined && text !== source()) {
        void ctx.setConfig({ src: text }).catch((err) => console.warn('[miniApp] the app could not keep its source:', err));
      }
    } else editing = true;
    draw();
    // The button was drawn again: the keyboard stays on it.
    body.querySelector<HTMLElement>(editing ? 'textarea' : '.px-af-view__bar button')?.focus();
  }

  draw();
  _sources.set(sourceKey, toggleSource);
  return {
    update() {
      if (editing) return;
      if (drawn !== key()) { draw(); return; }
      const text = stateText();
      if (text !== seen) {
        // What is kept changed: the app's own save is nothing new; another's (a copy of this view elsewhere) starts it again.
        seen = text;
        if (served !== null && served !== text) draw();
        return;
      }
      for (const listener of [...listeners]) listener();
    },
    dispose() {
      // Put away with the source open (another tab, the pane closed): what was typed is kept, as Done would.
      const text = editing ? body.querySelector<HTMLTextAreaElement>('textarea')?.value : undefined;
      if (text !== undefined && text !== source() && ctx.editable) void ctx.setConfig({ src: text }).catch((err) => console.warn('[miniApp] the app could not keep its source:', err));
      _sources.delete(sourceKey); listeners.clear(); body.replaceChildren();
    },
  };
}

export function miniAppView(dbs: MiniAppDatabases): CanvasDatabaseViewRegistration {
  return {
    typeId: MINI_APP_VIEW,
    label: 'Mini-App',
    icon: 'app-window',
    render: (body, ctx) => hostMiniApp(dbs, body, ctx, { starter: STARTER_VIEW_APP, given: { rowIds: () => ctx.rowIds() } }),
  };
}

/** What a new Mini-App section runs until its source is changed: the row whose page it is on. */
export const STARTER_ROW_APP = [
  'title: This Row',
  '<h3 id="heading"></h3>',
  '<pre id="values"></pre>',
  '<script>',
  'async function draw() {',
  '  const row = await parallx.data.row();',
  "  heading.textContent = row ? row.title || 'Untitled' : 'No row';",
  "  values.textContent = row ? Object.entries(row.values).map(([column, value]) => column + ': ' + (Array.isArray(value) ? value.join(', ') : value ?? '')).join('\\n') : '';",
  '}',
  'parallx.data.onChange(draw);',
  'draw();',
  '</script>',
].join('\n');

/** A mini-app as a section of every row's page of a database: one source and one kept value for the database. */
export function miniAppRowSection(dbs: MiniAppDatabases): CanvasRowSectionRegistration {
  return {
    typeId: MINI_APP_VIEW,
    label: 'Mini-App',
    icon: 'app-window',
    render: (body, ctx) => hostMiniApp(dbs, body, ctx, { starter: STARTER_ROW_APP, given: { rowId: ctx.rowId } }),
  };
}
