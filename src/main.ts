// src/main.ts — Renderer entry point
// Boots the Parallx workbench inside the Electron renderer process.
// Delegates all orchestration to the Workbench class and its lifecycle phases.

import './theme/px-tokens.css';   // design-token foundation (load first)
import './theme/px-fonts.css';    // the bundled UI typeface (Inter)
import './workbench.css';
import './workbench/frame.css';    // the window's frame: the column, the bell, the tabs
import './theme/px-base.css';     // global presentation layer (load after workbench)
import './theme/px-controls.css'; // tactile control primitives
import './theme/px-motion.css';   // purposeful motion for overlays
import { Workbench } from './workbench/workbench.js';
import { installGlobalTooltipDelegate } from './ui/tooltip.js';
import { applySavedAppearance, healAppearanceFromDurable, healPresetsFromDurable } from './theme/pxAppearance.js'; // restore base palette + accent
import { installRecentErrorCapture } from './platform/recentErrors.js';
import { installGestureRecord } from './ui/gestureRecord.js';

// The recent-error log for Help › Copy Diagnostics: first, so start-up failures are kept.
installRecentErrorCapture();
// Which elements answer a right or double click (api.ui.gesturesOf): before any part is built.
installGestureRecord();

// ── Electron window controls bridge ──

declare global {
  interface Window {
    parallxElectron?: {
      platform: string;
      testMode?: boolean;
      appPath: string;
      /** Data root (last workspace, global storage); equals appPath except under PARALLX_APP_ROOT. */
      dataRoot: string;
      minimize: () => void;
      maximize: () => void;
      close: () => void;
      isMaximized: () => Promise<boolean>;
      onMaximizedChange: (cb: (maximized: boolean) => void) => void;
      scanToolDirectory: (dirPath: string) => Promise<{ entries: { toolPath: string; manifestJson?: unknown; error?: string }[]; error: string | null }>;
      getToolDirectories: () => Promise<{ builtinDir: string; userDir: string; devDir: string | null }>;
      readToolModule: (filePath: string) => Promise<{ source: string } | { error: string }>;

      // ── Storage API (M53 — Portable file-backed storage) ──
      storage: {
        readJson(filePath: string): Promise<{ data: unknown | null; error?: undefined } | { error: string; data?: undefined }>;
        writeJson(filePath: string, data: unknown): Promise<{ error: null } | { error: string }>;
        exists(filePath: string): Promise<boolean>;
      };

      // ── Filesystem API (M4 Cap 0) ──
      fs: {
        readFile(path: string, encoding?: string): Promise<{ content: string; encoding: string; size: number; mtime: number } | { error: { code: string; message: string; path: string } }>;
        writeFile(path: string, content: string, encoding?: string): Promise<{ error: null } | { error: { code: string; message: string; path: string } }>;
        stat(path: string): Promise<{ type: string; size: number; mtime: number; ctime: number; isReadonly: boolean; error: null } | { error: { code: string; message: string; path: string } }>;
        readdir(path: string): Promise<{ entries: { name: string; type: string; size: number; mtime: number }[]; error: null } | { error: { code: string; message: string; path: string } }>;
        exists(path: string): Promise<boolean>;
        rename(oldPath: string, newPath: string, options?: { eraseOld?: boolean }): Promise<{ error: null } | { error: { code: string; message: string; path: string } }>;
        delete(path: string, options?: { useTrash?: boolean; recursive?: boolean }): Promise<{ error: null } | { error: { code: string; message: string; path: string } }>;
        mkdir(path: string): Promise<{ error: null } | { error: { code: string; message: string; path: string } }>;
        copy(source: string, destination: string): Promise<{ error: null } | { error: { code: string; message: string; path: string } }>;
        watch(path: string, options?: { recursive?: boolean }): Promise<{ watchId: string; error: null } | { error: { code: string; message: string; path: string } }>;
        unwatch(watchId: string): Promise<{ error: null }>;
        onDidChange(callback: (payload: { watchId: string; events?: { type: string; path: string }[]; error?: { code: string; message: string; path: string } }) => void): () => void;
      };

      // ── Dialog API (M4 Cap 0) ──
      dialog: {
        openFile(options?: { multiSelect?: boolean; filters?: { name: string; extensions: string[] }[]; defaultPath?: string }): Promise<string[] | null>;
        openFolder(options?: { multiSelect?: boolean; defaultPath?: string }): Promise<string[] | null>;
        saveFile(options?: { filters?: { name: string; extensions: string[] }[]; defaultPath?: string; defaultName?: string }): Promise<string | null>;
        showMessageBox(options: { type?: string; title?: string; message: string; detail?: string; buttons?: string[]; defaultId?: number; cancelId?: number; checkboxLabel?: string; checkboxChecked?: boolean }): Promise<{ response: number; checkboxChecked: boolean }>;
      };
      shell?: {
        showItemInFolder(filePath: string): Promise<unknown>;
        openPath(filePath: string): Promise<string>;
        openExternal(url: string): Promise<{ ok: boolean; error?: string }>;
      };
      clipboard?: {
        readText(): string;
        readHTML(): string;
        writeText(text: string): void;
      };
      editableMenu?: {
        onOpen: (cb: (payload: {
          x: number;
          y: number;
          editFlags: {
            canUndo: boolean;
            canRedo: boolean;
            canCut: boolean;
            canCopy: boolean;
            canPaste: boolean;
            canSelectAll: boolean;
          };
          dictionarySuggestions: string[];
          misspelledWord: string;
        }) => void) => void;
        replaceMisspelling: (suggestion: string) => Promise<boolean>;
      };
      spelling?: { listWords(): Promise<string[]>; addWord(word: string): Promise<boolean>; removeWord(word: string): Promise<boolean> };
      prepareWorkspaceSwitch?: () => Promise<void>;
    };
  }
}

// ── Bootstrap ──

async function bootstrap(): Promise<void> {
  // apply the saved base palette + accent before the workbench paints,
  // so there is no flash of the default theme on launch. Then reconcile with
  // the durable file — localStorage flushes lazily and loses writes on a
  // quick quit, so the fs copy may hold a newer choice (repaints at most
  // once, off the critical path).
  applySavedAppearance();
  void healAppearanceFromDurable();
  void healPresetsFromDurable();

  const container = document.getElementById('workbench');
  if (!container) {
    throw new Error('Missing #workbench element');
  }

  // In test mode, clear session state so each test run starts clean.
  // File-backed storage cleanup is handled by the test harness, not here.
  if (window.parallxElectron?.testMode) {
    sessionStorage.clear();

    console.log('[TestMode] Cleared session state');
  }

  // Create and initialize the workbench (runs 5-phase lifecycle)
  const workbench = new Workbench(container);
  installGlobalTooltipDelegate();
  await workbench.initialize();

  // In test mode, expose the workbench instance for E2E test automation
  if (window.parallxElectron?.testMode) {
    (window as any).__parallx_workbench__ = workbench;
  }

  // Electron shutdown hook — fire-and-forget async shutdown.
  // `beforeunload` cannot await, so we kick off shutdown synchronously
  // and rely on the lifecycle teardown chain saving state.
  // The workbench's WorkspaceSaver auto-saves on structural changes,
  // so the risk window for data loss is minimal.
  window.addEventListener('beforeunload', () => {
    workbench.shutdown().catch((err) => {
      console.error('Shutdown error:', err);
    });
  });

  console.log('Parallx workbench started.');
}

// ── Start ──

document.addEventListener('DOMContentLoaded', () => {
  bootstrap().catch((err) => {
    console.error('Failed to start Parallx workbench:', err);
  });
});
