// canvasDatabaseViewsBridge.ts — `api.canvas.registerDatabaseView`: a kind of
// database view a tool adds (beside Table, Board, List and the rest).
//
// The canvas knows no tool: it reads this hub. A view type is there only
// while its tool runs. Turned off, the views of that type stay as tabs with
// what they keep, and show a note; turned on again they draw again.

import type { IDisposable } from '../../platform/lifecycle.js';
import { createContributionHub, type Contributed, type ToolContributions } from './toolContributions.js';

/** What a view of a contributed type is given. Read its fields when needed: they follow the view. */
export interface CanvasDatabaseViewContext {
  readonly databaseId: string;
  readonly viewId: string;
  /** False on a locked database: show, change nothing the view keeps. */
  readonly editable: boolean;
  /** What this view keeps for this type (JSON). Another type's settings are not in it. */
  readonly config: Readonly<Record<string, unknown>>;
  /** Keep these keys with the view. Refused on a locked database. */
  setConfig(patch: Readonly<Record<string, unknown>>): Promise<void>;
  /** The page ids of the rows the view's own filter and sort give, in that order, read now. */
  rowIds(): Promise<readonly string[]>;
}

export interface CanvasDatabaseViewHandle {
  /** Something changed: the rows, the view's filter or sort, what it keeps, the lock. */
  update?(): void;
  dispose?(): void;
}

export interface CanvasDatabaseViewRegistration {
  /** `<toolId>.<name>`. */
  readonly typeId: string;
  /** The type's name in Add a View… and Layout. */
  readonly label: string;
  /** An icon id from the icon registry. */
  readonly icon: string;
  /** Draw the view into `body` (the space under the view's toolbar). */
  render(body: HTMLElement, ctx: CanvasDatabaseViewContext): CanvasDatabaseViewHandle | void;
}

export type ContributedDatabaseView = Contributed<CanvasDatabaseViewRegistration>;

const hub = createContributionHub<CanvasDatabaseViewRegistration>('Database view', 'registerDatabaseView');

/** Every view type a running tool contributed, in the order they came. */
export function getContributedDatabaseViews(): readonly ContributedDatabaseView[] { return hub.all(); }

export function getContributedDatabaseView(typeId: string): ContributedDatabaseView | undefined { return hub.get(typeId); }

/** Fires when a tool adds or removes a view type (it was turned on or off). */
export function onDidChangeContributedDatabaseViews(listener: () => void): IDisposable { return hub.onDidChange(listener); }

/** One tool's view types: gone when the tool is. */
export class CanvasDatabaseViewsBridge {
  private readonly _mine: ToolContributions<CanvasDatabaseViewRegistration>;

  constructor(toolId: string, toolName: string, subscriptions: IDisposable[]) { this._mine = hub.forTool(toolId, toolName, subscriptions); }

  registerDatabaseView(registration: CanvasDatabaseViewRegistration): IDisposable { return this._mine.register(registration); }

  dispose(): void { this._mine.dispose(); }
}
