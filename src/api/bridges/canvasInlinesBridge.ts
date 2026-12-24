// canvasInlinesBridge.ts — bridges `parallx.canvas.registerInline` to a shared
// in-process hub of pieces a tool puts inside a line of a page.
//
// A piece inside a sentence that shows one tool's data (a cell's value from a
// sheet) belongs to that tool, not to the canvas: the tool registers it when
// it starts and it goes when the tool is turned off. The canvas only knows
// the contract below. Stored pages keep such a piece as one generic node
// (`toolInline`, canvas/extensions/toolInlineNode.ts) holding its type, its
// settings and the tool's name, so turning a tool off never loses one: it
// says which tool it needs, and comes back as it was.
//
// Same shape as the page blocks (canvasBlocksBridge.ts): a module-global hub
// and a per-tool bridge cleaned up when the tool stops.

import { type IDisposable, toDisposable } from '../../platform/lifecycle.js';

/** What the canvas hands a piece when it draws it. */
export interface CanvasInlineContext {
  /** The piece's settings as stored in the page. */
  readonly config: Readonly<Record<string, unknown>>;
  /** False on a locked or read-only page. */
  readonly editable: boolean;
  /** Store new settings (merged); the piece is drawn again through update(). */
  setConfig(patch: Record<string, unknown>): void;
}

export interface CanvasInlineHandle {
  update?(config: Readonly<Record<string, unknown>>): void;
  dispose?(): void;
}

export interface CanvasInlineRegistration {
  /** `${toolId}.${name}`: namespaced under the contributing tool. */
  readonly typeId: string;
  /** Title Case name in the / menu ("Sheet Value"). */
  readonly label: string;
  /** One line under the name in the / menu. */
  readonly description: string;
  /** Other names the / menu finds it by. */
  readonly aliases?: readonly string[];
  /** An icon registry id. */
  readonly icon: string;
  /**
   * Ask him what the piece shows (a file, a cell), when one is put in a
   * line. The settings to keep, or undefined when he chose nothing: the
   * piece is then not put in.
   */
  pick(): Promise<Record<string, unknown> | undefined>;
  /** Draw the piece into `element`, a span inside the line. */
  render(element: HTMLElement, ctx: CanvasInlineContext): CanvasInlineHandle | void;
  /** What a reader sees of the piece: search, the index, export and the AI's read of the page. */
  readable?(config: Readonly<Record<string, unknown>>): string;
}

export interface ContributedCanvasInline {
  readonly ownerToolId: string;
  /** The tool's name as the user knows it. */
  readonly ownerName: string;
  readonly registration: CanvasInlineRegistration;
}

const _contributions = new Map<string, ContributedCanvasInline>();
const _listeners = new Set<() => void>();

function _fireChange(): void {
  for (const l of [..._listeners]) { try { l(); } catch (err) { console.error('[api.canvas] listener failed:', err); } }
}

/** Every inline piece contributed by a running tool. */
export function getContributedInlines(): readonly ContributedCanvasInline[] {
  return [..._contributions.values()];
}

export function getContributedInline(typeId: string): ContributedCanvasInline | undefined {
  return _contributions.get(typeId);
}

/** Fires when a tool adds or removes an inline piece (it was turned on or off). */
export function onDidChangeContributedInlines(listener: () => void): IDisposable {
  _listeners.add(listener);
  return toDisposable(() => { _listeners.delete(listener); });
}

/** What a reader sees of a piece, from its running tool: '' when the tool is off, gives none, or fails. One line. */
export function toolInlineReadable(inlineType: unknown, config: unknown): string {
  const c = _contributions.get(String(inlineType ?? ''));
  if (!c?.registration.readable) return '';
  const settings = config && typeof config === 'object' && !Array.isArray(config) ? config as Record<string, unknown> : {};
  try { return String(c.registration.readable(settings) ?? '').replace(/\s+/g, ' ').replace(/<!--/g, '<! --').replace(/--!?>/g, '-- >').trim().slice(0, 400); } catch { return ''; }
}

function validate(toolId: string, reg: CanvasInlineRegistration): void {
  if (!reg || typeof reg !== 'object') throw new Error('[api.canvas] registerInline needs a registration object.');
  if (typeof reg.typeId !== 'string' || !reg.typeId.startsWith(`${toolId}.`) || reg.typeId.length <= toolId.length + 1) {
    throw new Error(`[api.canvas] Inline typeId "${String(reg.typeId)}" must start with "${toolId}.".`);
  }
  for (const key of ['label', 'description', 'icon'] as const) {
    if (typeof reg[key] !== 'string' || !reg[key]) throw new Error(`[api.canvas] Inline "${reg.typeId}" needs a ${key}.`);
  }
  if (typeof reg.render !== 'function' || typeof reg.pick !== 'function') throw new Error(`[api.canvas] Inline "${reg.typeId}" needs render and pick functions.`);
  if (reg.aliases !== undefined && (!Array.isArray(reg.aliases) || reg.aliases.some((x) => typeof x !== 'string'))) {
    throw new Error(`[api.canvas] Inline "${reg.typeId}" aliases must be a list of strings.`);
  }
}

/** One tool's inline pieces: registered while it runs, all gone when it stops. */
export class CanvasInlinesBridge {
  private readonly _mine = new Map<string, ContributedCanvasInline>();
  private _disposed = false;

  constructor(private readonly _toolId: string, private readonly _toolName: string) {}

  registerInline(registration: CanvasInlineRegistration): IDisposable {
    if (this._disposed) throw new Error('[api.canvas] This tool has stopped.');
    validate(this._toolId, registration);
    if (_contributions.has(registration.typeId)) throw new Error(`[api.canvas] Inline "${registration.typeId}" is already registered.`);
    const entry: ContributedCanvasInline = { ownerToolId: this._toolId, ownerName: this._toolName, registration };
    _contributions.set(registration.typeId, entry);
    this._mine.set(registration.typeId, entry);
    _fireChange();
    return toDisposable(() => this._remove(registration.typeId, entry));
  }

  private _remove(typeId: string, entry: ContributedCanvasInline): void {
    if (_contributions.get(typeId) !== entry) return;
    _contributions.delete(typeId);
    this._mine.delete(typeId);
    _fireChange();
  }

  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    for (const [typeId, entry] of [...this._mine]) this._remove(typeId, entry);
  }
}
