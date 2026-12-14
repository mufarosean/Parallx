// canvasDatabaseViewsBridge.ts — `api.canvas.registerDatabaseView`: a kind of
// database view a tool adds (beside Table, Board, List and the rest).
//
// The canvas knows no tool: it reads this hub. A view type is there only
// while its tool runs. Turned off, the views of that type stay as tabs with
// what they keep, and show a note; turned on again they draw again.

import type { IDisposable } from '../../platform/lifecycle.js';
import { toDisposable } from '../../platform/lifecycle.js';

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

export interface ContributedDatabaseView {
  readonly ownerToolId: string;
  readonly ownerName: string;
  readonly registration: CanvasDatabaseViewRegistration;
}

const _views = new Map<string, ContributedDatabaseView>();
const _listeners = new Set<() => void>();

function fire(): void {
  for (const l of [..._listeners]) { try { l(); } catch (err) { console.warn('[api.canvas] database view listener failed:', err); } }
}

/** Every view type a running tool contributed, in the order they came. */
export function getContributedDatabaseViews(): readonly ContributedDatabaseView[] { return [..._views.values()]; }

export function getContributedDatabaseView(typeId: string): ContributedDatabaseView | undefined { return _views.get(typeId); }

/** Fires when a tool adds or removes a view type (it was turned on or off). */
export function onDidChangeContributedDatabaseViews(listener: () => void): IDisposable {
  _listeners.add(listener);
  return toDisposable(() => { _listeners.delete(listener); });
}

function validate(toolId: string, reg: CanvasDatabaseViewRegistration): void {
  if (!reg || typeof reg !== 'object') throw new Error('[api.canvas] registerDatabaseView needs a registration object.');
  if (typeof reg.typeId !== 'string' || !reg.typeId.startsWith(`${toolId}.`) || reg.typeId.length <= toolId.length + 1) {
    throw new Error(`[api.canvas] Database view typeId "${String(reg.typeId)}" must start with "${toolId}.".`);
  }
  for (const key of ['label', 'icon'] as const) {
    if (typeof reg[key] !== 'string' || !reg[key]) throw new Error(`[api.canvas] Database view "${reg.typeId}" needs a ${key}.`);
  }
  if (typeof reg.render !== 'function') throw new Error(`[api.canvas] Database view "${reg.typeId}" needs a render function.`);
}

/** One tool's view types: gone when the tool is. */
export class CanvasDatabaseViewsBridge {
  private _disposed = false;
  private readonly _mine = new Map<string, ContributedDatabaseView>();

  constructor(
    private readonly _toolId: string,
    private readonly _toolName: string,
    private readonly _subscriptions: IDisposable[],
  ) {}

  registerDatabaseView(registration: CanvasDatabaseViewRegistration): IDisposable {
    if (this._disposed) throw new Error('[api.canvas] Tool was deactivated.');
    validate(this._toolId, registration);
    const existing = _views.get(registration.typeId);
    if (existing && existing.ownerToolId !== this._toolId) {
      throw new Error(`[api.canvas] Database view "${registration.typeId}" is already registered by "${existing.ownerToolId}".`);
    }
    const entry: ContributedDatabaseView = { ownerToolId: this._toolId, ownerName: this._toolName, registration };
    _views.set(registration.typeId, entry);
    this._mine.set(registration.typeId, entry);
    fire();
    const d = toDisposable(() => this._remove(registration.typeId, entry));
    this._subscriptions.push(d);
    return d;
  }

  private _remove(typeId: string, entry: ContributedDatabaseView): void {
    this._mine.delete(typeId);
    if (_views.get(typeId) !== entry) return;
    _views.delete(typeId);
    fire();
  }

  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    for (const [typeId, entry] of [...this._mine]) this._remove(typeId, entry);
  }
}
