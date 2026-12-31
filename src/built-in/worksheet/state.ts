// Worksheets: what the panes share. The api the tool was given, the scratch
// sheet's content, how sheets look (their settings), and the spreadsheet
// engine, loaded once a window.

import type { IWorkbookData } from '@univerjs/core';
import type { IWorksheetHost } from './univerHost.js';
import { parseDisplayDecimals, DISPLAY_DECIMALS_CHOICES, DEFAULT_DISPLAY_DECIMALS } from './displayNumbers.js';
import { DEFAULT_IDLE_MINUTES, IDLE_MINUTES_CHOICES, IDLE_MINUTES_SETTING } from '../../services/workClock.js';
import { ISettingsRegistryService } from '../../services/serviceTypes.js';

export interface ParallxApiLike {
  /** The core's places (services/places.ts). */
  places?: import('../../api/bridges/placesBridge.js').PlacesApi;
  views: {
    registerViewProvider(viewId: string, provider: { createView(container: HTMLElement): { dispose(): void } }): { dispose(): void };
    onDidPressContainer?(containerId: string, listener: () => void): { dispose(): void };
  };
  editors: {
    registerEditorProvider(typeId: string, provider: unknown): { dispose(): void };
    openEditor(options: {
      typeId: string; title: string; iconHtml?: string; instanceId?: string;
    }): Promise<void>;
    registerFileEditor?(typeId: string, options: { extensions: readonly string[]; iconHtml?: string }): { dispose(): void };
    registerFileTextReader?(options: { extensions: readonly string[]; read(content: string, path: string): string | undefined | Promise<string | undefined> }): { dispose(): void };
    openFileEditor?(uri: string, options?: { pinned?: boolean; reveal?: { sheet?: string; cell?: string } }): Promise<void>;
    closeEditor?(editorId: string): Promise<boolean>;
    readonly openEditors?: readonly { id: string; description: string }[];
    setEditorStatus?(editor: string | { typeId: string; instanceId: string }, status: string | undefined): boolean;
  };
  commands: {
    registerCommand(id: string, handler: (...args: unknown[]) => unknown): { dispose(): void };
    executeCommand?<T = unknown>(id: string, ...args: unknown[]): Promise<T>;
  };
  services?: {
    get<T>(id: { readonly id: string }): T;
    has(id: { readonly id: string }): boolean;
  };
  icons?: { createIconHtml?(id: string, size?: number): string };
  context?: { createContextKey?<T extends string | number | boolean | undefined>(name: string, defaultValue: T): { set(value: T): void } };
  canvas?: {
    registerBlock(registration: import('../../api/bridges/canvasBlocksBridge.js').CanvasBlockRegistration): { dispose(): void };
    registerInline?(registration: import('../../api/bridges/canvasInlinesBridge.js').CanvasInlineRegistration): { dispose(): void };
  };
  window?: {
    showConfirmModal?(options: { message: string; detail?: string; confirmLabel?: string; cancelLabel?: string | null; danger?: boolean }): Promise<boolean>;
    showWarningMessage?(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showInformationMessage?(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showErrorMessage?(message: string): Promise<unknown>;
    showQuickPick?(items: readonly { label: string; description?: string; picked?: boolean }[], options?: { placeholder?: string; canPickMany?: boolean }): Promise<unknown>;
    showInputBox?(options?: { prompt?: string; value?: string; placeholder?: string; validateInput?: (value: string) => string | undefined }): Promise<string | undefined>;
  };
  workspace?: {
    getConfiguration(section?: string): {
      get<T>(key: string, defaultValue?: T): T | undefined;
      update(key: string, value: unknown): Promise<void>;
    };
    onDidChangeConfiguration?(listener: (e: { affectsConfiguration(section: string): boolean }) => void): { dispose(): void };
    onDidFilesChange?(listener: (events: { type: number; uri: string }[]) => void): { dispose(): void };
    readonly workspaceFolders?: readonly { uri: string; name: string }[] | undefined;
    listFiles?(maxFiles?: number): Promise<{ uri: string; name: string; relativePath: string; folder: string }[]>;
    readonly fs?: {
      readFile(uri: string): Promise<{ content: string; encoding?: string }>;
      writeFile(uri: string, content: string): Promise<void>;
      readdir(uri: string): Promise<{ name: string }[]>;
      exists(uri: string): Promise<boolean>;
      stat?(uri: string): Promise<{ size: number; mtime: number }>;
    } | undefined;
  };
  /** Activity journal: note(verb, object, detail) — the app's common activity language. */
  activity?: { note(verb: string, object: string, detail?: string): boolean };
}

export interface ToolContextLike {
  subscriptions: { push(d: { dispose(): void }): void };
}

/** What the panes share: the host api, bound in activate(). One object, so a pane sees the value set after it loaded. */
export const state = {
  api: null as ParallxApiLike | null,
};

/** The scratch sheet's workbook, as text, kept across pane rebuilds (in memory only). */
export const scratchCache = new Map<string, string>();

export type SheetAppearance = 'light' | 'dark' | 'app';

/** Sheets on screen, told when the appearance changes. */
export const appearanceListeners = new Set<(appearance: SheetAppearance) => void>();

export function appIsDark(): boolean {
  return document.documentElement.getAttribute('data-px-mode') !== 'light';
}

export function getSheetAppearance(): SheetAppearance {
  try {
    const v = state.api?.workspace?.getConfiguration('worksheet').get<string>('sheetAppearance', 'light');
    return v === 'dark' || v === 'app' ? v : 'light';
  } catch {
    return 'light';
  }
}

export function resolveSheetDark(appearance: SheetAppearance = getSheetAppearance()): boolean {
  return appearance === 'dark' || (appearance === 'app' && appIsDark());
}

export async function setSheetAppearance(value: SheetAppearance): Promise<void> {
  try {
    await state.api?.workspace?.getConfiguration('worksheet').update('sheetAppearance', value);
  } catch (err) {
    console.warn('[Worksheet] sheetAppearance persist failed (applied for this session):', err);
  }
  for (const fn of appearanceListeners) { try { fn(value); } catch { /* pane torn down */ } }
}

/**
 * The idle time was a setting of Worksheets' own once. The clock is the core's
 * (services/workClock.ts) and its idle time one setting for the whole app: a
 * value still set here is carried over once, then forgotten.
 */
export async function carryIdleMinutes(): Promise<void> {
  try {
    const config = state.api?.workspace?.getConfiguration('worksheet');
    const old = config?.get<number>('idleMinutes');
    if (old === undefined || old === null) return;
    const settings = state.api?.services?.has(ISettingsRegistryService) ? state.api.services.get<ISettingsRegistryService>(ISettingsRegistryService) : null;
    if (settings && IDLE_MINUTES_CHOICES.includes(Number(old)) && Number(old) !== DEFAULT_IDLE_MINUTES && settings.getValue<string>(IDLE_MINUTES_SETTING) === String(DEFAULT_IDLE_MINUTES)) {
      await settings.setValue(IDLE_MINUTES_SETTING, String(old));
    }
    await config?.update('idleMinutes', undefined);
  } catch (err) {
    console.warn('[Worksheet] the idle time could not be carried over:', err);
  }
}

/** Dollars per 100 XP, as it was set for the practice kept here; 0 is off. Read for the record handed over, never written. */
export function getXpCashRate(): number {
  try {
    const v = Number(state.api?.workspace?.getConfiguration('worksheet').get<number>('xpCashRate', 0) ?? 0);
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

export const decimalsListeners = new Set<(decimals: number | null) => void>();

export function getDisplayDecimalsSetting(): string {
  try {
    const v = String(state.api?.workspace?.getConfiguration('worksheet').get<string>('displayDecimals', DEFAULT_DISPLAY_DECIMALS) ?? DEFAULT_DISPLAY_DECIMALS);
    return (DISPLAY_DECIMALS_CHOICES as readonly string[]).includes(v) ? v : DEFAULT_DISPLAY_DECIMALS;
  } catch {
    return DEFAULT_DISPLAY_DECIMALS;
  }
}

export function getDisplayDecimals(): number | null {
  return parseDisplayDecimals(getDisplayDecimalsSetting());
}

/** Settings changed one of ours: every sheet on screen follows at once. */
export function settingsChanged(): void {
  const appearance = getSheetAppearance();
  const decimals = getDisplayDecimals();
  for (const fn of [...appearanceListeners]) { try { fn(appearance); } catch { /* pane torn down */ } }
  for (const fn of [...decimalsListeners]) { try { fn(decimals); } catch { /* pane torn down */ } }
}

type UniverHostModule = {
  createWorksheetHost(opts: { container: HTMLElement; snapshot?: IWorkbookData | null; darkMode?: boolean; displayDecimals?: number | null; onFormulaError?: (summary: string, detail: string) => void; onEngineFault?: (summary: string, detail: string) => void; limits?: import('./worksheetConstants.js').SheetLimits }): IWorksheetHost;
  /** How many engines are live in this window (the engine is built for one), and a call when that changes. */
  liveEngines: { readonly count: number; onChange(listener: () => void): { dispose(): void } };
};

/** Sheet files that are to take the keyboard when they open (one just made), by path: any other keeps the keyboard where it was. */
export const sheetsToFocus = new Set<string>();

let _univerModule: Promise<UniverHostModule> | null = null;

/**
 * Load the engine bundle once per window. The specifier is computed at
 * runtime so esbuild cannot inline the multi-megabyte engine into the main
 * bundle; Chromium resolves it against the renderer's HTTP origin.
 */
export function loadUniverModule(): Promise<UniverHostModule> {
  if (_univerModule) return _univerModule;
  const jsUrl = new URL('dist/renderer/worksheet-univer.js', document.baseURI).href;
  const cssId = 'worksheet-univer-css';
  if (!document.getElementById(cssId)) {
    const link = document.createElement('link');
    link.id = cssId;
    link.rel = 'stylesheet';
    link.href = new URL('dist/renderer/worksheet-univer.css', document.baseURI).href;
    document.head.appendChild(link);
  }
  _univerModule = import(/* webpackIgnore: true */ jsUrl) as Promise<UniverHostModule>;
  return _univerModule;
}

export function parseWorkbook(json: string): IWorkbookData | null {
  if (!json) return null;
  try { return JSON.parse(json) as IWorkbookData; } catch { return null; }
}
