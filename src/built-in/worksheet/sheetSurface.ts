// sheetSurface.ts — Worksheets' spreadsheet, shown inside another tool's pane.
//
// The core's sheet surface (services/sheetSurfaces.ts), over the same engine
// host and ribbon as Worksheets' own: the solution is hidden
// until shown, a column the person wrote in never is, and showing it keeps
// the scroll and the selection. What is on the sheet is its owner's to keep:
// nothing here writes it anywhere.
import type { IWorksheetHost } from './univerHost.js';
import type { IMountedSheet, ISheetMountOptions, ISheetSurface } from '../../services/sheetSurfaces.js';
import { mountSheetToolbar, type ISheetToolbar } from './panes/sheetToolbar.js';
import { practiceWaits } from './panes/sheetFilePane.js';
import { firstSheet, pristineOf, solutionColumns, withSolution } from './sheetSolution.js';
import { readSheetsOfFile } from './workbookFile.js';
import { appIsDark, appearanceListeners, decimalsListeners, getDisplayDecimals, getSheetAppearance, loadUniverModule, parseWorkbook, resolveSheetDark, state, type SheetAppearance } from './state.js';
import { flipSheetTheme } from './widgets.js';
import { createBlock } from '../../ui/kit.js';

/** A mounted sheet, with the engine under it once it is up, for Worksheets' own panes. */
export type MountedSheet = IMountedSheet & { engine(): IWorksheetHost | null };

export function mountSheet(container: HTMLElement, options: ISheetMountOptions): MountedSheet {
  const root = createBlock(container, 'div', { className: 'ws-pane' });
  const loading = createBlock(root, 'div', { className: 'ws-pane__loading', text: 'Loading the sheet…' });
  const sheetEl = createBlock(root, 'div', { className: 'ws-pane__sheet' });

  const place = { solutionCol: options.solution?.column ?? -1, solutionRow: options.solution?.row ?? -1 };
  const pristine = pristineOf(parseWorkbook(options.original || options.workbook || ''), place);
  const title = options.title || 'Sheet';
  let shown = !!options.solutionShown;
  let host: IWorksheetHost | null = null;
  let toolbar: ISheetToolbar | null = null;
  let subs: { dispose(): void }[] = [];
  let waits: { dispose(): void } | undefined;
  let disposed = false;
  let readyResolve: () => void = () => {};
  const ready = new Promise<void>((resolve) => { readyResolve = resolve; });
  /** What was on the sheet when it was taken down or before it was up. */
  let kept = options.workbook ?? '';

  const takeDown = (): void => {
    for (const s of subs) s.dispose();
    subs = [];
    toolbar?.dispose(); toolbar = null;
    host?.dispose(); host = null;
  };
  const read = (): string => {
    host?.commitEdit();
    const snap = host?.getSnapshot();
    return snap ? JSON.stringify(snap) : kept;
  };
  /** The solution's columns unhidden (or hidden) by the sheet's own menu are the same act as showing it. */
  const followColumns = (): void => {
    const live = host?.getSnapshot();
    const columns = live ? solutionColumns(live, place, pristine) : [];
    if (!live || !columns.length) return;
    const data = firstSheet(live)?.columnData ?? {};
    const now = columns.every((run) => { for (let c = run.start; c <= run.last; c++) if (data[c]?.hd) return false; return true; });
    if (now === shown) return;
    shown = now;
    options.onSolutionShown?.(now);
  };
  const draw = async (workbook: string): Promise<void> => {
    kept = workbook;
    const mod = await loadUniverModule();
    if (disposed) return;
    // One sheet is live at a time: a sheet file on the side in use goes first.
    const turn = practiceWaits(container, sheetEl);
    if (turn) { loading.remove(); waits = turn; await turn.turn; waits = undefined; if (disposed) return; }
    loading.remove();
    takeDown();
    sheetEl.replaceChildren();
    const data = parseWorkbook(workbook);
    const note = (kind: string) => (summary: string, detail: string): void => { try { state.api?.activity?.note(kind, `${title}: ${summary}`, detail); } catch { /* no journal */ } };
    host = mod.createWorksheetHost({
      container: sheetEl, snapshot: data ? withSolution(data, place, pristine, shown) : null, darkMode: resolveSheetDark(), displayDecimals: getDisplayDecimals(),
      onFormulaError: note('formula error'), onEngineFault: note('engine fault'),
    });
    // Probe hook (tests/probes): the live host, reachable from the DOM.
    (sheetEl as unknown as { __wsHost?: unknown }).__wsHost = host;
    if (options.readOnly) host.setEditable(false);
    else toolbar = mountSheetToolbar(sheetEl, host.format, { free: false, title, reset: options.onReset ? () => options.onReset?.() : undefined });
    subs = [host.onEdited(() => options.onEdited?.()), host.onChanged(() => options.onChanged?.()), host.onColumnsVisibilityChanged(followColumns)];
    void host.whenRendered().then(readyResolve);
  };

  const applyAppearance = (appearance: SheetAppearance): void => host?.setDarkMode(resolveSheetDark(appearance));
  const applyDecimals = (decimals: number | null): void => host?.setDisplayDecimals(decimals);
  appearanceListeners.add(applyAppearance);
  decimalsListeners.add(applyDecimals);
  const mode = new MutationObserver(() => { if (getSheetAppearance() === 'app') host?.setDarkMode(appIsDark()); });
  mode.observe(document.documentElement, { attributes: true, attributeFilter: ['data-px-mode'] });

  // The pane is up at once; the engine comes when it has loaded (`ready`).
  let drawing = draw(kept).catch((err) => {
    console.error('[Worksheet] sheet not shown:', err);
    loading.textContent = 'The sheet could not be shown.';
    readyResolve();
  });

  return {
    ready,
    get solutionShown() { return shown; },
    read,
    engine: () => host,
    load: async (workbook) => { const next = drawing.then(() => (disposed ? undefined : draw(workbook))); drawing = next.catch(() => undefined); await next; },
    showSolution: async (show) => {
      await drawing;
      if (disposed || !host || show === shown) return;
      const live = host.getSnapshot();
      if (!live) return;
      shown = show;
      // In place, so the canvas, the scroll and the selection stay; drawn again only when the engine refuses.
      const runs = solutionColumns(live, place, pristine);
      const h: IWorksheetHost = host;
      const inPlace = place.solutionRow < 0 && runs.length > 0 && runs.every((r) => h.setColumnsHidden(r.start, r.last - r.start + 1, !show));
      if (!inPlace) await draw(JSON.stringify(live));
    },
    // The look of the sheet alone, dark or light; the same choice every sheet follows.
    actions: () => { const dark = resolveSheetDark(); return [{ label: dark ? 'Light Sheet' : 'Dark Sheet', icon: dark ? 'sun' : 'moon', run: () => void flipSheetTheme() }]; },
    dispose: () => {
      if (disposed) return;
      kept = read();
      disposed = true;
      waits?.dispose();
      mode.disconnect();
      appearanceListeners.delete(applyAppearance);
      decimalsListeners.delete(applyDecimals);
      takeDown();
      readyResolve();
      root.remove();
    },
  };
}

export function worksheetSheetSurface(): ISheetSurface {
  return { id: 'worksheets.sheet', toolId: 'parallx.worksheet', mount: async (container, options) => mountSheet(container, options), readFile: readSheetsOfFile };
}
