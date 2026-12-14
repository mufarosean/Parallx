// canvasRowSectionsBridge.ts — `api.canvas.registerRowSection`: a kind of
// section a tool adds to the page of every row of a database, between the
// page's properties and its own content.
//
// The canvas knows no tool: it reads this hub. A kind is offered only while
// its tool runs. Turned off, the sections of that kind stay where they were
// added, with what they keep, and show a note; turned on again they draw again.

import type { IDisposable } from '../../platform/lifecycle.js';
import { createContributionHub, type Contributed, type ToolContributions } from './toolContributions.js';

/** What a section is given. Read its fields when needed: they follow the database. */
export interface CanvasRowSectionContext {
  readonly databaseId: string;
  /** The page id of the row whose page this is. */
  readonly rowId: string;
  /** False on a locked database: show, change nothing the section keeps. */
  readonly editable: boolean;
  /** What the section keeps (JSON): one for the database, the same on every row's page. */
  readonly config: Readonly<Record<string, unknown>>;
  /** Keep these keys with the section. Refused on a locked database. */
  setConfig(patch: Readonly<Record<string, unknown>>): Promise<void>;
}

export interface CanvasRowSectionHandle {
  /** Something changed: the row's values, the database's rows or columns, what the section keeps, the lock. */
  update?(): void;
  dispose?(): void;
}

export interface CanvasRowSectionRegistration {
  /** `<toolId>.<name>`. */
  readonly typeId: string;
  /** The kind's name in Add a Section… and on the section. */
  readonly label: string;
  /** An icon id from the icon registry. */
  readonly icon: string;
  /** Draw the section into `body`. */
  render(body: HTMLElement, ctx: CanvasRowSectionContext): CanvasRowSectionHandle | void;
}

export type ContributedRowSection = Contributed<CanvasRowSectionRegistration>;

const hub = createContributionHub<CanvasRowSectionRegistration>('Row section', 'registerRowSection');

/** Every kind of row section a running tool contributed, in the order they came. */
export function getContributedRowSections(): readonly ContributedRowSection[] { return hub.all(); }

export function getContributedRowSection(typeId: string): ContributedRowSection | undefined { return hub.get(typeId); }

/** Fires when a tool adds or removes a kind (it was turned on or off). */
export function onDidChangeContributedRowSections(listener: () => void): IDisposable { return hub.onDidChange(listener); }

/** One tool's kinds of row section: gone when the tool is. */
export class CanvasRowSectionsBridge {
  private readonly _mine: ToolContributions<CanvasRowSectionRegistration>;

  constructor(toolId: string, toolName: string, subscriptions: IDisposable[]) { this._mine = hub.forTool(toolId, toolName, subscriptions); }

  registerRowSection(registration: CanvasRowSectionRegistration): IDisposable { return this._mine.register(registration); }

  dispose(): void { this._mine.dispose(); }
}
