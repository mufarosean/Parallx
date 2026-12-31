// sheetSurfaces.ts — a spreadsheet one tool can show, for any tool that needs a sheet on its own screen
//
// A tool that has a spreadsheet engine registers a surface while it runs; a
// tool that wants a sheet inside its own pane (a problem worked in cells)
// mounts one, and reads a workbook file into its sheets. Neither names the
// other: the core defines the shape and the tool fills it (CLAUDE.md, the
// first principle). Turned off, the surface goes at once: every sheet it had
// mounted is taken down, with what was on it handed back to its owner.
//
// Extensions reach this as `api.sheets` (src/api/bridges/sheetsBridge.ts).

import { createRegistry } from '../platform/registry.js';
import type { Event } from '../platform/events.js';
import type { IDisposable } from '../platform/lifecycle.js';

/** Where a sheet's worked solution begins: from a column to the right of the question, or from a row below it. -1 is none. */
export interface ISheetSolutionPlace {
  readonly column: number;
  readonly row: number;
}

export interface ISheetMountOptions {
  /** The workbook to show, as text (what `read()` gives back); empty for a blank sheet. */
  readonly workbook?: string;
  /** The sheet as it was before anyone worked on it: tells the person's own cells from the solution's, so theirs are never hidden. Absent, `workbook` is taken for it. */
  readonly original?: string;
  /** What the sheet is, for its toolbar and for the record when something goes wrong. */
  readonly title?: string;
  /** Nothing on it can be changed. */
  readonly readOnly?: boolean;
  /** The worked solution on the sheet; hidden until shown. */
  readonly solution?: ISheetSolutionPlace;
  readonly solutionShown?: boolean;
  /** The person changed a cell's contents (not a selection, a colour or a formula's own result). */
  onEdited?(): void;
  /** Anything in the workbook changed: worth saving. */
  onChanged?(): void;
  /** The solution was shown or hidden from the sheet itself (its columns unhidden by hand). */
  onSolutionShown?(shown: boolean): void;
  /** What the toolbar's Reset does; with none, the toolbar has no Reset. */
  onReset?(): void;
  /** The tool that shows sheets was turned off: this one is gone. `workbook` is what was on it. */
  onGone?(workbook: string): void;
}

/** Something the tool that shows sheets can do to the one on screen, for its owner's menu. */
export interface ISheetAction { readonly label: string; readonly icon: string; run(): void }

/** One sheet on screen. */
export interface IMountedSheet extends IDisposable {
  /** Resolves once the sheet has painted. */
  readonly ready: Promise<void>;
  readonly solutionShown: boolean;
  /** The workbook as it stands, what is being typed in a cell included; empty when there is nothing to read. */
  read(): string;
  /** Show another workbook in its place (a reset, another attempt). The solution place stays. */
  load(workbook: string): Promise<void>;
  /** Show or hide the worked solution; what the person wrote stays either way. */
  showSolution(shown: boolean): Promise<void>;
  /** What the tool offers for this sheet now (its look), asked for as a menu opens; none when it has nothing. */
  actions?(): readonly ISheetAction[];
}

/** One sheet of a workbook file, with what the file says about it. */
export interface ISheetOfFile {
  /** The sheet's own name in the file: stable, for knowing it again. */
  readonly name: string;
  readonly title: string;
  readonly question: string;
  /** The key of the reading it belongs to, and the name a person reads; empty when the file does not say. */
  readonly group: string;
  readonly groupLabel: string;
  /** Where the problem came from, as a key and as a person reads it. */
  readonly source: string;
  readonly sourceLabel: string;
  /** quant | qual | essay */
  readonly kind: string;
  /** How hard and how likely the file says it is, 1 to 4; 0 when it does not. */
  readonly quadrant: number;
  /** The rating the file carried: easy | medium | hard, or empty. */
  readonly rating: string;
  readonly recipe: string;
  readonly recipeGroup: string;
  readonly points: number | null;
  readonly tags: readonly string[];
  /** The whole sheet, its solution included. */
  readonly workbook: string;
  readonly solution: ISheetSolutionPlace;
  /** A solution kept as a workbook of its own; empty when it is on the sheet or there is none. */
  readonly solutionWorkbook: string;
}

export interface ISheetFile {
  readonly sheets: readonly ISheetOfFile[];
  /** The progress the file itself recorded, a row a day. */
  readonly history: readonly { readonly day: string; readonly attempted: number; readonly score: number }[];
}

export interface ISheetSurface {
  /** Stable, unique across tools. */
  readonly id: string;
  readonly toolId: string;
  mount(container: HTMLElement, options: ISheetMountOptions): Promise<IMountedSheet>;
  /** Read a workbook file into its sheets. Throws in words when it cannot be read. */
  readFile(path: string, onProgress?: (done: number, total: number) => void): Promise<ISheetFile>;
}

const registry = createRegistry<ISheetSurface>();
/** Every sheet on screen, by the surface it is on. */
const mounted = new Map<ISheetSurface, Set<{ gone(): void }>>();

/** Fires when a tool that shows sheets comes or goes. */
export const onDidChangeSheetSurfaces: Event<void> = registry.onDidChange;

/** The surface in use (the last registered), if a tool that shows sheets is on. */
export function currentSheetSurface(): ISheetSurface | undefined {
  return registry.list().at(-1);
}

export function registerSheetSurface(surface: ISheetSurface): IDisposable {
  if (!surface || typeof surface.id !== 'string' || !surface.id.trim()) throw new Error('[sheetSurfaces] A sheet surface needs an id.');
  if (typeof surface.mount !== 'function' || typeof surface.readFile !== 'function') throw new Error(`[sheetSurfaces] Surface "${surface.id}" needs mount() and readFile().`);
  const entry = registry.register(surface.id, surface);
  return {
    dispose: () => {
      for (const sheet of [...(mounted.get(surface) ?? [])]) sheet.gone();
      mounted.delete(surface);
      entry.dispose();
    },
  };
}

/** Mount a sheet in `container`, or null when no tool that shows sheets is on. */
export async function mountSheet(container: HTMLElement, options: ISheetMountOptions = {}): Promise<IMountedSheet | null> {
  const surface = currentSheetSurface();
  if (!surface) return null;
  const sheet = await surface.mount(container, options);
  let over = false;
  const live = mounted.get(surface) ?? new Set();
  const end = (): void => { if (over) return; over = true; live.delete(entry); sheet.dispose(); };
  const entry = {
    gone: (): void => {
      if (over) return;
      const last = sheet.read();
      end();
      try { options.onGone?.(last); } catch (err) { console.error('[sheetSurfaces] onGone failed:', err); }
    },
  };
  live.add(entry);
  mounted.set(surface, live);
  // The tool was turned off while the sheet was on its way.
  if (!registry.list().includes(surface)) { entry.gone(); return null; }
  return {
    ready: sheet.ready,
    get solutionShown() { return !over && sheet.solutionShown; },
    read: () => (over ? '' : sheet.read()),
    load: async (workbook) => { if (!over) await sheet.load(workbook); },
    showSolution: async (shown) => { if (!over) await sheet.showSolution(shown); },
    actions: () => (over ? [] : sheet.actions?.() ?? []),
    dispose: end,
  };
}

/** A workbook file's sheets, or null when no tool that reads them is on. */
export async function readSheetFile(path: string, onProgress?: (done: number, total: number) => void): Promise<ISheetFile | null> {
  const surface = currentSheetSurface();
  return surface ? surface.readFile(path, onProgress) : null;
}
