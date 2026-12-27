// Worksheets: what a pane does to move around. Open a tab, start a quiz,
// open a past one, import a plan, hand the plan pane its actions.

import { URI } from '../../platform/uri.js';
import { SHEET_FILE_EXTENSION, serializeSheetFile, sheetTitle, uniqueSheetFileName } from './sheetFile.js';
import type { SheetRangeData } from './sheetRangeBlock.js';
import type { SheetValueAsk } from './sheetValueInline.js';
import { setQuizMinutes } from './quizClock.js';
import { keepQuizOfWork } from './workPicks.js';
import { showExtensionContextMenu, type IExtensionMenuItem } from '../../ui/contextMenu.js';
import { createIconElement } from '../../ui/iconRegistry.js';
import { notifyWorksheetViewsChanged, getQuizSession, savePlanJson, clearPlan } from './worksheetData.js';
import type { PlanActions } from './panes/planPane.js';
import { parsePlan } from './plan.js';
import { IActivityJournalService } from '../../services/activityJournalService.js';
import { practiceListeners, quizPresetListeners, reviewListeners, beginPractice, sheetsToFocus, state, type ParallxApiLike } from './state.js';
import { WS_ICON_SVG } from './widgets.js';
import { WS_PLACES_ID, isWorksheetPlace } from './worksheetConstants.js';
import { currentBankParams } from './panes/bankPane.js';

/** A past quiz reopened: the same player over the same problems, with the
 *  work and ratings as they are now. Finished ones review; an open one resumes. */
export async function openPastQuiz(id: string): Promise<void> {
  const row = await getQuizSession(id).catch(() => null);
  if (!row || row.itemIds.length === 0) return;
  state.practice = {
    id: row.id, name: row.name, ids: row.itemIds, startedAt: row.startedAt, skipped: new Set(row.skipped), marked: new Set(row.marked), finishedAt: row.finishedAt, paper: row.paper ?? '',
    index: row.finishedAt ? 0 : Math.max(0, Math.min(row.position, row.itemIds.length)),
  };
  for (const fn of practiceListeners) { try { fn(); } catch { /* pane torn down */ } }
  await openWorksheet('practice-run', state.practice?.name || 'Quiz');
}
/** A new quiz over exactly these problems, in this order, under `name`; on `paper` (ws_items.paper) when it is one paper's. */
export function startQuizWith(ids: number[], startAt = 0, name = '', paper = '', minutes = 0): void {
  if (ids.length > 0) void makeQuiz(ids, startAt, name, paper, minutes);
}

/** The same, resolved once the quiz is open; `workKey` keeps it for the piece of work it was made for. */
export async function makeQuiz(ids: number[], startAt: number, name: string, paper: string, minutes: number, workKey = ''): Promise<void> {
  await beginPractice(ids, startAt, name, paper, async (id) => {
    if (workKey) await keepQuizOfWork(workKey, id);
    if (minutes > 0) await setQuizMinutes(id, minutes).catch((err) => console.warn('[Worksheet] the quiz\'s time limit was not kept:', err));
  });
  if (state.api?.activity) state.api.activity.note('started', `the quiz "${state.practice?.name ?? name}" (${ids.length} ${ids.length === 1 ? 'problem' : 'problems'})`);
  await openWorksheet('practice-run', state.practice?.name || 'Quiz');
}

export async function beginReview(ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return;
  state.review = { ids: [...ids], index: 0 };
  for (const fn of reviewListeners) { try { fn(); } catch { /* pane torn down */ } }
  await openWorksheet('review', 'Review');
}

// ── Open helper ─────────────────────────────────────────────────────────────

/** Each Worksheets tab carries the icon of its Home card, so two tabs never
 *  look alike (the app's Dashboard and this one, the builder and a quiz). */
const TAB_ICONS: Record<string, string> = {
  home: 'table', dashboard: 'gauge', bank: 'library', quizzes: 'list-checks', practice: 'plus',
  'practice-run': 'list-checks', review: 'eye', settings: 'settings', create: 'sparkles', 'excel-import': 'folder-input', scratch: 'table-2',
};
function tabIconHtml(instanceId: string): string {
  const id = TAB_ICONS[instanceId] ?? (instanceId.startsWith('item:') ? 'file-spreadsheet' : 'table');
  try { return state.api?.icons?.createIconHtml?.(id, 14) || WS_ICON_SVG; } catch { return WS_ICON_SVG; }
}

// ── A sheet of one's own: a `.sheet` file in the workspace (sheetFile.ts) ────

/** The tab icon of a sheet file. */
export function sheetFileIconHtml(): string { return tabIconHtml('sheet-file'); }

const fileUriOf = (filePath: string): string => URI.file(filePath).toString();

export async function readSheetText(filePath: string): Promise<string> {
  const fs = state.api?.workspace?.fs;
  if (!fs) throw new Error('No workspace folder is open.');
  return (await fs.readFile(fileUriOf(filePath))).content ?? '';
}

export async function writeSheetText(filePath: string, text: string): Promise<void> {
  const fs = state.api?.workspace?.fs;
  if (!fs) throw new Error('No workspace folder is open.');
  await fs.writeFile(fileUriOf(filePath), text);
}

/**
 * What the file looks like from outside (when it was last written, how big it is): null when
 * it is not there, '' when that could not be asked. A change of this is the cheap sign that
 * something wrote the file; whether it was this tab is then settled by reading it.
 */
export async function sheetFileStamp(filePath: string): Promise<string | null> {
  const fs = state.api?.workspace?.fs;
  try {
    if ((await fs?.exists(fileUriOf(filePath))) === false) return null;
    const stat = await fs?.stat?.(fileUriOf(filePath));
    return stat ? `${stat.mtime}:${stat.size}` : '';
  } catch { return ''; }
}

/** Write a sheet's text to a new file beside where it was, then open it (after `beforeOpening`, when given): where the work goes when its own file is gone. Returns the copy's file name. */
export async function saveSheetCopy(filePath: string, text: string, beforeOpening?: () => Promise<void>): Promise<string | undefined> {
  const api = state.api;
  const fs = api?.workspace?.fs;
  if (!api || !fs) return undefined;
  try {
    const folder = URI.file(filePath).dirname ?? URI.file(filePath);
    const taken = (await fs.readdir(folder.toString()).catch(() => [] as { name: string }[])).map((entry) => entry.name);
    const target = folder.joinPath(uniqueSheetFileName(sheetTitle(filePath), taken));
    await fs.writeFile(target.toString(), text);
    // The copy is on disk before anything is closed or opened.
    await beforeOpening?.();
    await api.editors.openFileEditor?.(target.fsPath);
    return target.basename;
  } catch (err) {
    void api.window?.showErrorMessage?.(`The copy could not be saved: ${(err as Error).message}`);
    return undefined;
  }
}

/**
 * Edit As Sheet: make a sheet file from an Excel workbook, beside it, and open
 * it. The Excel file is only read. `target` is what an editor's More Actions
 * passes (`{ fsPath }`) or a path. Returns the new file's path.
 */
export async function editAsSheet(target?: unknown): Promise<string | undefined> {
  const api = state.api;
  const fs = api?.workspace?.fs;
  const filePath = typeof target === 'string' ? target : (target as { fsPath?: unknown } | null)?.fsPath;
  if (!api || !fs || typeof filePath !== 'string' || !/\.(xlsx|xlsm)$/i.test(filePath)) {
    void api?.window?.showInformationMessage?.('Open an Excel file (.xlsx) first, then choose Edit As Sheet from its More Actions.');
    return undefined;
  }
  const source = URI.file(filePath);
  try {
    const read = await fs.readFile(source.toString());
    if (read.encoding !== 'base64' || !read.content) throw new Error('the file could not be read');
    const bin = atob(read.content);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const title = source.basename.replace(/\.[^.]+$/, '');
    const { xlsxToWorkbook } = await import('./xlsxToSheet.js');
    const { workbook, stats } = await xlsxToWorkbook(bytes, title);
    const folder = source.dirname ?? source;
    const taken = (await fs.readdir(folder.toString()).catch(() => [] as { name: string }[])).map((entry) => entry.name);
    const made = folder.joinPath(uniqueSheetFileName(title, taken));
    await fs.writeFile(made.toString(), serializeSheetFile(workbook));
    sheetsToFocus.add(made.fsPath);
    await api.editors.openFileEditor?.(made.fsPath);
    const left = [
      stats.imagesSkipped ? `${stats.imagesSkipped} picture${stats.imagesSkipped === 1 ? '' : 's'} in a format the app cannot show` : '',
      stats.textBoxesDropped ? `${stats.textBoxesDropped} text box${stats.textBoxesDropped === 1 ? '' : 'es'}` : '',
    ].filter(Boolean);
    void api.window?.showInformationMessage?.(`"${made.basename}" was made from "${source.basename}", which is unchanged. Charts and macros do not come across${left.length ? `; nor did ${left.join(' and ')}` : ''}.`);
    return made.fsPath;
  } catch (err) {
    void api.window?.showErrorMessage?.(`"${source.basename}" could not be made into a sheet: ${(err as Error).message}`);
    return undefined;
  }
}

/**
 * Make a new sheet file and open it. The name is asked for unless one is
 * given; the file goes in the given folder, else the workspace's first
 * folder. Returns the file's path, or undefined when nothing was made.
 */
export async function newSheet(name?: unknown, folder?: unknown): Promise<string | undefined> {
  const api = state.api;
  const fs = api?.workspace?.fs;
  const folderUri = typeof folder === 'string' && folder ? folder : api?.workspace?.workspaceFolders?.[0]?.uri;
  if (!api || !fs || !folderUri) {
    void api?.window?.showInformationMessage?.('Open a folder first: a sheet is a file in the workspace.');
    return undefined;
  }
  let wanted = typeof name === 'string' ? name : undefined;
  if (wanted === undefined) {
    wanted = await api.window?.showInputBox?.({ prompt: 'Name the sheet', value: 'Untitled', placeholder: 'Budget 2026' });
    if (wanted === undefined) return undefined;
  }
  const parent = /^[a-z][a-z0-9+.-]*:\/\//i.test(folderUri) ? URI.parse(folderUri) : URI.file(folderUri);
  const taken = (await fs.readdir(parent.toString()).catch(() => [] as { name: string }[])).map((entry) => entry.name);
  const target = parent.joinPath(uniqueSheetFileName(wanted, taken));
  try {
    await fs.writeFile(target.toString(), serializeSheetFile(null));
  } catch (err) {
    void api.window?.showErrorMessage?.(`The sheet could not be made: ${(err as Error).message}`);
    return undefined;
  }
  // A sheet just made is made to be typed into: it takes the keyboard when it opens.
  sheetsToFocus.add(target.fsPath);
  await api.editors.openFileEditor?.(target.fsPath);
  return target.fsPath;
}

/**
 * Open a Worksheets screen or thing. A screen (Problem Bank, Quizzes) is a
 * place: it goes in Worksheets' one tab, named for it (worksheetPlaces.ts),
 * with `params` in its address (the Problem Bank keeps the filters it was left
 * with unless they are named). A thing (a quiz being taken, a problem's
 * sheet, the Scratch Sheet) gets a tab of its own, named `title`.
 */
export async function openWorksheet(instanceId: string, title: string, params?: Readonly<Record<string, string>>): Promise<void> {
  if (isWorksheetPlace(instanceId) && state.api?.places) {
    // The bank opens as it was left (its filters, search, recipes), with what was asked for on top (a paper).
    if (instanceId === 'bank') params = { ...currentBankParams(), ...(params ?? {}) };
    await state.api.places.open({ tool: WS_PLACES_ID, place: instanceId, ...(params ? { params } : {}) });
    return;
  }
  await state.api?.editors.openEditor({
    typeId: 'worksheet',
    title,
    iconHtml: tabIconHtml(instanceId),
    instanceId,
  });
}

/**
 * The day's other quest: the flashcards tool's due cards. Offered only while
 * that tool runs (its study command exists); turned off, the button goes.
 */
const FLASHCARDS_STUDY = 'flashcards.study';
let _flashcardsOn = false;
export async function refreshFlashcardsOn(): Promise<void> {
  const ids = await state.api?.commands?.getCommands?.().catch(() => [] as string[]) ?? [];
  const on = ids.includes(FLASHCARDS_STUDY);
  if (on !== _flashcardsOn) { _flashcardsOn = on; notifyWorksheetViewsChanged(); }
}
export function studyFlashcards(): (() => void) | undefined {
  return _flashcardsOn ? () => void state.api?.commands?.executeCommand?.(FLASHCARDS_STUDY) : undefined;
}

// ── The study plan (the Campaign tab) ─────────────────────────────────────────

/** The app's activity journal, when it runs: how a plan learns that another tool finished a session. */
function activityJournal(): IActivityJournalService | null {
  try { return state.api?.services?.has(IActivityJournalService) ? state.api.services.get<IActivityJournalService>(IActivityJournalService) : null; } catch { return null; }
}
/** A new quiz over these problems, named; the session id once it runs. */
async function startQuizReturningId(ids: number[], name: string): Promise<string> {
  if (ids.length === 0) return '';
  await beginPractice(ids, 0, name);
  if (state.api?.activity) state.api.activity.note('started', `the quiz "${state.practice?.name ?? name}" (${ids.length} ${ids.length === 1 ? 'problem' : 'problems'})`);
  await openWorksheet('practice-run', state.practice?.name || 'Quiz');
  return state.practice?.id ?? '';
}
/** A plan file (JSON) becomes the plan: the old one and its block states go. */
export async function importPlanFromPath(filePath: string): Promise<boolean> {
  const fs = (window as { parallxElectron?: { fs?: { readFile?(p: string, enc?: string): Promise<{ content?: string; error?: { message: string } }> } } }).parallxElectron?.fs;
  if (!fs?.readFile) { await state.api?.window?.showErrorMessage?.('Importing a plan needs the desktop app.'); return false; }
  const res: { content?: string; error?: { message: string } } = await fs.readFile(filePath, 'utf8').catch((e: Error) => ({ error: { message: e.message } }));
  if (res.error || typeof res.content !== 'string') { await state.api?.window?.showErrorMessage?.(`Could not read the plan: ${res.error?.message ?? 'empty file'}`); return false; }
  const { plan, error } = parsePlan(res.content);
  if (!plan) { await state.api?.window?.showErrorMessage?.(`That is not a plan: ${error}`); return false; }
  await savePlanJson(res.content, new Set(plan.days.flatMap((d) => d.blocks.map((b) => `${d.day}/${b.id}`))));
  state.api?.activity?.note('imported', `the plan "${plan.title}"`, `${plan.days.length} days`);
  await openWorksheet('plan', 'Campaign');
  return true;
}
export async function pickAndImportPlan(): Promise<void> {
  const dialog = (window as { parallxElectron?: { dialog?: { openFile?(opts: unknown): Promise<string[] | null> } } }).parallxElectron?.dialog;
  if (!dialog?.openFile) { await state.api?.window?.showErrorMessage?.('Importing a plan needs the desktop app.'); return; }
  const res = await dialog.openFile({ title: 'Import a study plan', filters: [{ name: 'Plan (JSON)', extensions: ['json'] }] });
  const filePath = Array.isArray(res) ? res[0] : undefined;
  if (filePath) await importPlanFromPath(filePath);
}
export function planActions(): PlanActions {
  return {
    openItem: (id, title) => void openWorksheet(`item:${id}`, title),
    startQuiz: (ids, name) => startQuizReturningId(ids, name),
    openQuiz: (id) => void openPastQuiz(id),
    runCommand: async (command, args) => {
      const ids = await state.api?.commands?.getCommands?.().catch(() => [] as string[]) ?? [];
      if (!ids.includes(command)) { await state.api?.window?.showWarningMessage?.(`The tool that runs "${command}" is not on.`); return false; }
      await state.api?.commands?.executeCommand?.(command, ...args);
      return true;
    },
    commandExists: async (command) => ((await state.api?.commands?.getCommands?.().catch(() => [] as string[])) ?? []).includes(command),
    journalHits: async (verb, object, sinceTs) => {
      const j = activityJournal();
      if (!j) return [];
      const events = await j.query({ verb, sinceTs, limit: 500 }).catch(() => []);
      return events.filter((e) => e.object === object).map((e) => e.ts);
    },
    journalFinished: async (sinceTs) => {
      const j = activityJournal();
      if (!j) return [];
      const events = await j.query({ verb: 'finished', sinceTs, limit: 300 }).catch(() => []);
      return events.filter((e) => e.source.startsWith('ext:')).map((e) => ({ object: e.object, detail: e.detail ?? '', ts: e.ts }));
    },
    renderIcon: (id, size) => { try { return state.api?.icons?.createIconHtml?.(id, size) ?? ''; } catch { return ''; } },
    importPlan: () => void pickAndImportPlan(),
    removePlan: () => {
      void (async () => {
        const ok = await state.api?.window?.showConfirmModal?.({ message: 'Remove the plan?', detail: 'The plan and what each block recorded go. Quizzes and ratings stay.', confirmLabel: 'Remove Plan' }) ?? true;
        if (ok) await clearPlan();
      })();
    },
  };
}

export const openBuilder = () => void openWorksheet('practice', 'New Quiz');
/**
 * The quiz builder on a set handed over (a paper, the problems shown, a
 * rating band). A builder that is already open takes it at once, in place of
 * what it had chosen; one not yet made reads it as it is made. Either way it
 * is taken once, so the next builder starts clean.
 */
export function openBuilderWith(preset: NonNullable<typeof state.quizPreset>): void {
  state.quizPreset = preset;
  for (const fn of [...quizPresetListeners]) { try { fn(); } catch { /* pane torn down */ } }
  openBuilder();
}
/** The quiz tab: one tab for the running quiz, named after it. */
export const openQuizTab = () => void openWorksheet('practice-run', state.practice?.name || 'Quiz');

/** The app's menu, anchored under a button, icons from the registry. */
export function showMenu(anchor: HTMLElement, items: IExtensionMenuItem[]): void {
  showExtensionContextMenu(anchor, items, { anchorPosition: 'below' }, (icon, c) => c.appendChild(createIconElement(icon, 14)));
}

// ── The Sheet Range block's reads ──

/** What the Sheet Range block (sheetRangeBlock.ts) needs of the workspace: its sheet files, a range of one read now, how a file looks from outside, and the sheet opened at a cell. A file is kept by its path from the workspace folder. */
export function sheetRangeData(api: ParallxApiLike): SheetRangeData & SheetValueAsk {
  const sheets = async (): Promise<{ uri: string; path: string; name: string }[]> =>
    ((await api.workspace?.listFiles?.()) ?? []).filter((f) => f.name.toLowerCase().endsWith(SHEET_FILE_EXTENSION)).map((f) => ({ uri: f.uri, path: f.relativePath, name: f.name }));
  // A file is found by reading the folders, which is not done on every look: the place it was found at is kept until it is gone from there.
  const found = new Map<string, string>();
  const missed = new Map<string, number>();
  const uriOf = async (path: string): Promise<string | undefined> => {
    const fs = api.workspace?.fs;
    const known = found.get(path);
    if (known && (await fs?.exists(known).catch(() => false))) return known;
    found.delete(path);
    // A file that was not there is looked for again only after a while: finding it reads every folder.
    if (Date.now() - (missed.get(path) ?? 0) < 4_000) return undefined;
    const uri = (await sheets()).find((f) => f.path === path)?.uri;
    if (uri) { found.set(path, uri); missed.delete(path); } else missed.set(path, Date.now());
    return uri;
  };
  return {
    listSheets: async () => (await sheets()).map((f) => ({ path: f.path, name: f.name })).sort((a, b) => a.path.localeCompare(b.path)),
    read: async (path, sheet, range) => {
      const uri = await uriOf(path);
      const fs = api.workspace?.fs;
      if (!uri || !fs) return { missing: true };
      const content = (await fs.readFile(uri)).content ?? '';
      return (await import('./sheetRange.js')).readSheetRange(content, sheet, range);
    },
    stamp: async (path) => {
      const uri = await uriOf(path);
      if (!uri) return 'missing';
      const stat = await api.workspace?.fs?.stat?.(uri).catch(() => undefined);
      return stat ? `${stat.mtime}:${stat.size}` : '';
    },
    selection: async (path) => {
      const uri = await uriOf(path);
      const cells = uri ? (await import('./panes/sheetFilePane.js')).selectedCellsOfSheet(URI.parse(uri).fsPath) : null;
      return cells ? { sheet: cells.sheet, range: cells.range } : null;
    },
    say: (words) => { void api.window?.showInformationMessage?.(words); },
    live: async (host, path, cell) => {
      const uri = await uriOf(path);
      if (!uri) return null;
      const { createSheetFilePane } = await import('./panes/sheetFilePane.js');
      const { parseRangeText } = await import('./sheetRange.js');
      const pane = createSheetFilePane(host, URI.parse(uri).fsPath);
      const at = parseRangeText(cell);
      if (at) pane.restoreViewState({ view: { row: at.r0, col: at.c0, scrollRow: Math.max(0, at.r0 - 1), scrollCol: at.c0 } });
      await pane.ready;
      return { end: async () => { await pane.dispose(); } };
    },
    askCell: (fileLabel, offered) => api.window?.showInputBox?.({ prompt: `Which cell of ${fileLabel}?`, value: offered, placeholder: 'E7, or with its sheet: Budget!E7' }) ?? Promise.resolve(undefined),
    choose: async () => {
      const all = await sheets();
      if (!all.length) { void api.window?.showInformationMessage?.('The workspace has no sheet yet. New Sheet makes one.'); return undefined; }
      const pick = await api.window?.showQuickPick?.(all.map((f) => ({ label: f.name, description: f.path })), { placeholder: 'Show part of which sheet?' }) as { description?: string } | undefined;
      return pick && !Array.isArray(pick) ? pick.description : undefined;
    },
    open: (path, sheet, cell) => { void uriOf(path).then((uri) => (uri ? api.editors.openFileEditor?.(uri, { reveal: { ...(sheet ? { sheet } : {}), ...(cell ? { cell } : {}) } }) : undefined)); },
  };
}

/**
 * Show the Selected Cells in a New Page: the cells selected in the sheet on
 * screen become a Sheet Range block on a page made for it, which follows the
 * sheet from then on. The sheet is saved first, so the page reads what he sees.
 */
export async function showSelectedCellsInPage(api: ParallxApiLike): Promise<boolean> {
  const { selectedCellsOfSheet, settleSheetFiles } = await import('./panes/sheetFilePane.js');
  const cells = selectedCellsOfSheet();
  if (!cells) { void api.window?.showInformationMessage?.('Open a sheet and select the cells to show first.'); return false; }
  const key = (p: string): string => p.replace(/\\/g, '/').toLowerCase();
  const file = ((await api.workspace?.listFiles?.()) ?? []).find((f) => key(URI.parse(f.uri).fsPath) === key(cells.filePath));
  if (!file) { void api.window?.showInformationMessage?.('The sheet is not a file of the workspace, so a page cannot follow it.'); return false; }
  await settleSheetFiles();
  const title = `${sheetTitle(cells.filePath)} ${cells.range}`;
  const made = await api.commands.executeCommand?.('canvas.newPageWithBlock', 'parallx.worksheet.range', { file: file.relativePath, sheet: cells.sheet, range: cells.range }, title);
  if (!made) { void api.window?.showInformationMessage?.('The page could not be made.'); return false; }
  return true;
}
