// fileService.ts — Filesystem service backed by Electron IPC
//
// Implements IFileService by delegating to `window.parallxElectron.fs.*`
// and `window.parallxElectron.dialog.*`. Provides event aggregation,
// error normalization, and watcher lifecycle management.
//
// VS Code reference:
//   src/vs/platform/files/common/fileService.ts — FileService
//   src/vs/platform/files/node/diskFileSystemProvider.ts — Node.js operations

import { Disposable, IDisposable, toDisposable } from '../platform/lifecycle.js';
import { LRUCache } from '../platform/lruCache.js';
import { Emitter, Event } from '../platform/events.js';
import { URI } from '../platform/uri.js';
import {
  FileType,
  FileChangeType,
  FileOperationError,
  FileOperationErrorCode,
  type FileStat,
  type FileContent,
  type FileEntry,
  type FileChangeEvent,
  type FileDeleteOptions,
  type OpenFileOptions,
  type OpenFolderOptions,
  type SaveFileOptions,
  type MessageBoxOptions,
  type MessageBoxResult,
} from '../platform/fileTypes.js';
import type { IFileService } from './serviceTypes.js';
import { FileLocator, type IFileLocateResult, type ILocatorSheet } from './fileLocator.js';
import { fileTextExtension, hasFileTextReader, readContributedFileText, RAW_TEXT_FORMAT } from './fileTextReaders.js';
import { fetchDocumentReading, isBlankPageText, mergePageTexts, readingPageTexts } from './documentReading.js';

// ── Electron bridge shape ──────────────────────────────────────────────────

/** Subset of window.parallxElectron.fs we use. */
interface ElectronFsBridge {
  readFile(path: string, encoding?: string): Promise<any>;
  writeFile(path: string, content: string, encoding?: string): Promise<any>;
  stat(path: string): Promise<any>;
  readdir(path: string): Promise<any>;
  exists(path: string): Promise<boolean>;
  rename(oldPath: string, newPath: string): Promise<any>;
  delete(path: string, options?: { useTrash?: boolean; recursive?: boolean }): Promise<any>;
  mkdir(path: string): Promise<any>;
  copy(source: string, destination: string): Promise<any>;
  watch(path: string, options?: { recursive?: boolean; ignoreSegments?: readonly string[] }): Promise<any>;
  unwatch(watchId: string): Promise<any>;
  onDidChange(callback: (payload: any) => void): () => void;
}

interface ElectronDialogBridge {
  openFile(options?: any): Promise<string[] | null>;
  openFolder(options?: any): Promise<string[] | null>;
  saveFile(options?: any): Promise<string | null>;
  showMessageBox(options: any): Promise<{ response: number; checkboxChecked: boolean }>;
}

function getElectronFs(): ElectronFsBridge {
  const api = (window as any).parallxElectron;
  if (!api?.fs) {
    throw new FileOperationError(
      'Filesystem not available — Electron bridge not detected',
      FileOperationErrorCode.FILE_UNAVAILABLE,
    );
  }
  return api.fs;
}

function getElectronDialog(): ElectronDialogBridge {
  const api = (window as any).parallxElectron;
  if (!api?.dialog) {
    throw new FileOperationError(
      'Dialog API not available — Electron bridge not detected',
      FileOperationErrorCode.FILE_UNAVAILABLE,
    );
  }
  return api.dialog;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function parseFileType(type: string): FileType {
  switch (type) {
    case 'directory': return FileType.Directory;
    case 'symlink': return FileType.SymbolicLink;
    case 'file': return FileType.File;
    default: return FileType.Unknown;
  }
}

function throwIfError(result: any, uri: URI): void {
  if (result?.error) {
    const e = result.error;
    throw new FileOperationError(e.message || 'Unknown error', e.code || FileOperationErrorCode.FILE_UNKNOWN, uri);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// FileService
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Renderer-side filesystem service.
 *
 * Delegates all operations to `window.parallxElectron.fs.*` via structured IPC.
 * Provides:
 *  - Consistent URI-based interface (no raw paths in consumers)
 *  - Error normalization into FileOperationError
 *  - File change events via onDidFileChange
 *  - Watcher lifecycle management (auto-cleanup on dispose)
 *  - Simple LRU content cache (invalidated on change events)
 */
export class FileService extends Disposable implements IFileService {
  // ── Events ──
  private readonly _onDidFileChange = this._register(new Emitter<FileChangeEvent[]>());
  readonly onDidFileChange: Event<FileChangeEvent[]> = this._onDidFileChange.event;
  private readonly _onDidMoveFiles = this._register(new Emitter<readonly { readonly source: URI; readonly target: URI }[]>());
  readonly onDidMoveFiles: Event<readonly { readonly source: URI; readonly target: URI }[]> = this._onDidMoveFiles.event;

  // ── Watchers ──
  private readonly _watchers = new Map<string, { watchId: string; uri: URI }>();
  private _changeListenerDispose: (() => void) | null = null;

  // ── Cache ──
  private static readonly LRU_MAX_ENTRIES = 20;
  private readonly _contentCache = new LRUCache<string, FileContent>(FileService.LRU_MAX_ENTRIES);
  /**
   * Bumped by every write. A read that overlapped any write is not cached
   * (the TOCTOU guard): one number, where a counter per file grew with
   * every file ever written and was never emptied.
   */
  private _writeGeneration = 0;
  private _boundaryChecker: ((uri: URI, operation: string) => void) | undefined;
  /** Where quotes sit in files; caches extracted pages per file. */
  private readonly _locator = new FileLocator({
    stat: (uri) => this.stat(uri),
    readText: async (uri) => (await this.readFile(uri)).content,
    readPdfPages: (uri) => this._pageTexts(uri),
    readDocumentText: async (uri) => (await this.readDocumentText(uri)).text,
    readSpreadsheet: (uri) => this._readSpreadsheet(uri),
  });

  constructor() {
    super();

    // Subscribe to the global file change push channel
    try {
      const fs = getElectronFs();
      this._changeListenerDispose = fs.onDidChange((payload: any) => {
        this._handleChangePayload(payload);
      });
    } catch {
      // No Electron bridge — browser-only mode, no watcher events
    }
  }

  setBoundaryChecker(checker: ((uri: URI, operation: string) => void) | undefined): void {
    this._boundaryChecker = checker;
  }

  // ── File Operations ────────────────────────────────────────────────────

  async readFile(uri: URI): Promise<FileContent> {
    this._assertBoundary(uri, 'readFile');
    const cacheKey = uri.toKey();

    // Check cache first
    const cached = this._contentCache.get(cacheKey);
    if (cached) return cached;

    // Capture the generation before IPC to detect a concurrent write
    const genBefore = this._writeGeneration;

    const fs = getElectronFs();
    const result = await fs.readFile(uri.fsPath);
    throwIfError(result, uri);

    const content: FileContent = {
      content: result.content,
      encoding: result.encoding,
      size: result.size,
      mtime: result.mtime,
    };

    // Only cache if no write occurred during our async read (TOCTOU guard)
    if (result.encoding !== 'base64' && this._writeGeneration === genBefore) {
      this._contentCache.set(cacheKey, content);
    }

    return content;
  }

  async writeFile(uri: URI, content: string): Promise<void> {
    this._assertBoundary(uri, 'writeFile');
    const cacheKey = uri.toKey();

    // Bump the generation BEFORE IPC to invalidate any in-flight reads (TOCTOU guard)
    this._writeGeneration++;
    this._contentCache.delete(cacheKey);

    const fs = getElectronFs();
    const result = await fs.writeFile(uri.fsPath, content);
    throwIfError(result, uri);
  }

  async stat(uri: URI): Promise<FileStat> {
    this._assertBoundary(uri, 'stat');
    const fs = getElectronFs();
    const result = await fs.stat(uri.fsPath);
    throwIfError(result, uri);

    return {
      type: parseFileType(result.type),
      size: result.size,
      mtime: result.mtime,
      ctime: result.ctime,
      isReadonly: result.isReadonly,
      uri,
    };
  }

  async readdir(uri: URI): Promise<FileEntry[]> {
    this._assertBoundary(uri, 'readdir');
    const fs = getElectronFs();
    const result = await fs.readdir(uri.fsPath);
    throwIfError(result, uri);

    return (result.entries as any[]).map((e: any) => ({
      name: e.name,
      uri: uri.joinPath(e.name),
      type: parseFileType(e.type),
      size: e.size,
      mtime: e.mtime,
    }));
  }

  async exists(uri: URI): Promise<boolean> {
    this._assertBoundary(uri, 'exists');
    const fs = getElectronFs();
    return fs.exists(uri.fsPath);
  }

  async rename(source: URI, target: URI): Promise<void> {
    this._assertBoundary(source, 'rename:source');
    this._assertBoundary(target, 'rename:target');
    const fs = getElectronFs();
    const result = await fs.rename(source.fsPath, target.fsPath);
    throwIfError(result, source);
    this._contentCache.delete(source.toKey());
    this._contentCache.delete(target.toKey());
    this._onDidMoveFiles.fire([{ source, target }]);
  }

  async delete(uri: URI, options?: FileDeleteOptions): Promise<void> {
    this._assertBoundary(uri, 'delete');
    const fs = getElectronFs();
    // Pass useTrash through verbatim — 'auto' must reach the IPC handler so
    // the cross-volume guard runs. Default to 'auto' when unspecified so any
    // caller that forgets the option still gets encrypted-volume protection.
    const useTrash: boolean | 'auto' = options?.useTrash === undefined ? 'auto' : options.useTrash;
    const result = await fs.delete(uri.fsPath, {
      useTrash,
      recursive: options?.recursive,
    } as { useTrash?: boolean; recursive?: boolean });
    throwIfError(result, uri);
    this._contentCache.delete(uri.toKey());
  }

  async mkdir(uri: URI): Promise<void> {
    this._assertBoundary(uri, 'mkdir');
    const fs = getElectronFs();
    const result = await fs.mkdir(uri.fsPath);
    throwIfError(result, uri);
  }

  async copy(source: URI, target: URI): Promise<void> {
    this._assertBoundary(source, 'copy:source');
    this._assertBoundary(target, 'copy:target');
    const fs = getElectronFs();
    const result = await fs.copy(source.fsPath, target.fsPath);
    throwIfError(result, source);
  }

  // ── Watchers ───────────────────────────────────────────────────────────

  async watch(
    uri: URI,
    options?: { readonly ignoreSegments?: readonly string[] },
  ): Promise<IDisposable> {
    this._assertBoundary(uri, 'watch');
    const fs = getElectronFs();
    const result = await fs.watch(uri.fsPath, {
      recursive: true,
      ignoreSegments: options?.ignoreSegments,
    });
    throwIfError(result, uri);

    const watchId = result.watchId as string;
    this._watchers.set(watchId, { watchId, uri });

    return toDisposable(() => {
      this._watchers.delete(watchId);
      fs.unwatch(watchId).catch(() => { /* ignore unwatch errors */ });
    });
  }

  // ── Dialogs ────────────────────────────────────────────────────────────

  async openFileDialog(options?: OpenFileOptions): Promise<URI[] | null> {
    const dlg = getElectronDialog();
    const paths = await dlg.openFile(options);
    if (!paths) return null;
    return paths.map((p) => URI.file(p));
  }

  async openFolderDialog(options?: OpenFolderOptions): Promise<URI[] | null> {
    const dlg = getElectronDialog();
    const paths = await dlg.openFolder(options);
    if (!paths) return null;
    return paths.map((p) => URI.file(p));
  }

  async saveFileDialog(options?: SaveFileOptions): Promise<URI | null> {
    const dlg = getElectronDialog();
    const result = await dlg.saveFile(options);
    if (!result) return null;
    return URI.file(result);
  }

  async showMessageBox(options: MessageBoxOptions): Promise<MessageBoxResult> {
    const dlg = getElectronDialog();
    return dlg.showMessageBox(options);
  }

  // ── Rich Document Extraction ───────────────────────────────────────────

  /**
   * Set of file extensions that the document extractor supports.
   * Populated lazily from the Electron bridge on first access.
   */
  private _richDocExtensions: ReadonlySet<string> | null = null;

  private _ensureRichDocExtensions(): ReadonlySet<string> {
    if (!this._richDocExtensions) {
      // These match RICH_DOCUMENT_EXTENSIONS in electron/documentExtractor.cjs.
      // Kept in sync here as a static set to avoid async overhead on every check.
      this._richDocExtensions = new Set([
        '.pdf',
        '.xlsx', '.xls', '.xlsm', '.xlsb', '.ods', '.numbers',
        '.csv', '.tsv',
        '.docx',
        '.epub',
      ]);
    }
    return this._richDocExtensions;
  }

  get richDocumentExtensions(): ReadonlySet<string> {
    return this._ensureRichDocExtensions();
  }

  isRichDocument(ext: string): boolean {
    // Also a type a running tool reads as text (fileTextReaders.ts).
    return this._ensureRichDocExtensions().has(ext) || hasFileTextReader(ext);
  }

  async readDocumentText(uri: URI): Promise<{ text: string; format: string; metadata?: Record<string, unknown>; pageTexts?: readonly string[] }> {
    this._assertBoundary(uri, 'readDocumentText');
    const ext = fileTextExtension(uri.fsPath);
    if (!this._ensureRichDocExtensions().has(ext) && hasFileTextReader(ext)) {
      // A running tool's own file type: the tool says how it reads. Content
      // that is not that kind of file reads as what it holds.
      const { content } = await this.readFile(uri);
      const text = await readContributedFileText(uri.fsPath, content);
      return text === undefined ? { text: content, format: RAW_TEXT_FORMAT } : { text, format: ext.slice(1) };
    }
    const api = (window as any).parallxElectron;
    if (!api?.document?.extractText) {
      throw new FileOperationError(
        'Document extraction not available — Electron bridge not detected',
        FileOperationErrorCode.FILE_UNAVAILABLE,
        uri,
      );
    }
    const result = await api.document.extractText(uri.fsPath);
    if (result?.error) {
      throw new FileOperationError(
        result.error.message || 'Document extraction failed',
        result.error.code || FileOperationErrorCode.FILE_UNKNOWN,
        uri,
      );
    }
    return {
      text: result.text,
      format: result.format,
      metadata: result.metadata,
      ...(Array.isArray(result.pageTexts) ? { pageTexts: result.pageTexts as string[] } : {}),
    };
  }

  /**
   * Page text for the locator. A PDF's own text, with what the document
   * reader found filled in on pages that have none (a scan); a picture of a
   * page is one page of the reader's text.
   */
  private async _pageTexts(uri: URI): Promise<readonly string[]> {
    const isPdf = /\.pdf$/i.test(uri.path);
    const own = isPdf ? (await this.readDocumentText(uri)).pageTexts ?? [] : [];
    if (isPdf && own.length > 0 && !own.some((t) => isBlankPageText(t))) return own;
    const reading = await fetchDocumentReading(uri.fsPath);
    if (!isPdf) return reading ? readingPageTexts(reading) : [];
    return mergePageTexts(own, reading);
  }

  /** A PDF's text, one string per page (cached until the file changes); undefined for other files. */
  async readPdfPages(uri: URI): Promise<readonly string[] | undefined> {
    this._assertBoundary(uri, 'readPdfPages');
    return this._locator.readPdfPages(uri);
  }

  /**
   * How a file is addressed (pages, lines or cells) and, given a quote,
   * every spot it occurs: PDF page, text line, or spreadsheet sheet and cell.
   */
  async locateInFile(uri: URI, quote?: string): Promise<IFileLocateResult> {
    this._assertBoundary(uri, 'locateInFile');
    return this._locator.locate(uri, quote);
  }

  /** A workbook's sheets as the spreadsheet viewer shows them, with their real row and column offsets. */
  private async _readSpreadsheet(uri: URI): Promise<readonly ILocatorSheet[]> {
    const api = (window as any).parallxElectron;
    if (!api?.document?.readSpreadsheet) {
      throw new FileOperationError(
        'Spreadsheet reading not available — Electron bridge not detected',
        FileOperationErrorCode.FILE_UNAVAILABLE,
        uri,
      );
    }
    const result = await api.document.readSpreadsheet(uri.fsPath);
    if (result?.error) {
      throw new FileOperationError(
        result.error.message || 'Spreadsheet reading failed',
        result.error.code || FileOperationErrorCode.FILE_UNKNOWN,
        uri,
      );
    }
    return Array.isArray(result?.sheets) ? result.sheets : [];
  }

  private _assertBoundary(uri: URI, operation: string): void {
    this._boundaryChecker?.(uri, operation);
  }

  // ── Event Handling ─────────────────────────────────────────────────────

  // file watcher event coalescing.
  //
  // OS file-change events arrive one IPC callback at a time with no
  // deduplication: a build tool that writes 50 files produces 50
  // callbacks, each of which fans out to indexing pipeline + semantic
  // graph + tree refresh. We buffer events for a short coalescing
  // window (50 ms — well below the perception threshold) and emit
  // ONE deduplicated event per (path, changeType). The window slides
  // if more events arrive for the same path so a tool that takes
  // 200 ms to write doesn't fire an event halfway through.
  private static readonly _COALESCE_WINDOW_MS = 50;
  /** Pending events keyed by `${type}:${pathKey}` so duplicates merge. */
  private readonly _pendingChanges = new Map<string, FileChangeEvent>();
  private _coalesceTimer: ReturnType<typeof setTimeout> | null = null;

  private _handleChangePayload(payload: any): void {
    if (payload.error) {
      // Watcher error — auto-cleanup is handled by main process
      this._watchers.delete(payload.watchId);
      return;
    }

    if (!payload.events || !Array.isArray(payload.events)) return;

    for (const evt of payload.events) {
      let changeType: FileChangeType;
      switch (evt.type) {
        case 'created': changeType = FileChangeType.Created; break;
        case 'deleted': changeType = FileChangeType.Deleted; break;
        case 'changed':
        default: changeType = FileChangeType.Changed; break;
      }

      const uri = URI.file(evt.path);

      // Invalidate cache for changed files (eager — keeps reads
      // consistent even before the coalesced emission fires).
      this._contentCache.delete(uri.toKey());

      // Coalesce by (type, path). A later event for the same key
      // overwrites the earlier one — the most recent classification
      // wins (a created-then-changed sequence collapses to "changed",
      // which is what consumers expect).
      const key = `${changeType}:${uri.toKey()}`;
      this._pendingChanges.set(key, { type: changeType, uri });
    }

    if (this._pendingChanges.size === 0) return;

    // Slide the window: clear any pending timer so a steady stream
    // of events doesn't fire a half-drained batch.
    if (this._coalesceTimer) clearTimeout(this._coalesceTimer);
    this._coalesceTimer = setTimeout(() => {
      this._coalesceTimer = null;
      const batch = Array.from(this._pendingChanges.values());
      this._pendingChanges.clear();
      if (batch.length > 0) {
        this._onDidFileChange.fire(batch);
      }
    }, FileService._COALESCE_WINDOW_MS);
  }

  // ── Cleanup ────────────────────────────────────────────────────────────

  override dispose(): void {
    // Unsubscribe from change events
    if (this._changeListenerDispose) {
      this._changeListenerDispose();
      this._changeListenerDispose = null;
    }

    // Unwatch all active watchers
    try {
      const fs = getElectronFs();
      for (const [, entry] of this._watchers) {
        fs.unwatch(entry.watchId).catch(() => {});
      }
    } catch {
      // No bridge
    }
    this._watchers.clear();

    // Clear cache
    this._contentCache.clear();

    // clear any pending coalesced events so a teardown
    // doesn't drop a fire() into the void on a disposed emitter.
    if (this._coalesceTimer) {
      clearTimeout(this._coalesceTimer);
      this._coalesceTimer = null;
    }
    this._pendingChanges.clear();

    super.dispose();
  }
}
