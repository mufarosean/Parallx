// indexToolReadTypes.ts — the knowledge index following the file readers of running tools.
//
// A running tool may say how its own file type reads as text
// (fileTextReaders.ts); the index then holds those files as the tool reads
// them. This keeps the index in line as tools come and go:
//
//   - a type newly read (its tool started after the first pass, or was just
//     turned on): its files are found and indexed;
//   - a tool turned off: what its reader put in the index is dropped.
//
// A tool that is on but not running (not yet started, restarting, the app
// closing) keeps its files in the index, so they are not embedded again at
// every launch. For that the index remembers which tool read which type.

import { toDisposable, type IDisposable } from '../platform/lifecycle.js';
import { fileTextReaderOwners, onDidChangeFileTextReaders } from './fileTextReaders.js';
import { getExtension, isToolReadExtension } from './indexingFileTypes.js';

/**
 * How long after a tool's file reader comes or goes the index follows. Long
 * enough that a tool restarting (off, then on) changes nothing.
 */
const READERS_SETTLE_MS = 2_000;
/** Where the index keeps which file types a tool read into it, and which tool: extension to tool id, as JSON. */
const TOOL_READ_TYPES_KEY = 'tool_read_types';

interface ToolReadVectorStore {
  getContentHash(sourceType: string, sourceId: string): Promise<string | null>;
  getIndexedAtMap(sourceType: string): Promise<Map<string, number>>;
  deleteSource(sourceType: string, sourceId: string): Promise<void>;
  upsert(sourceType: string, sourceId: string, chunks: never[], contentHash: string): Promise<void>;
}

/** What this needs of the indexing pipeline. */
export interface ToolReadTypesHost {
  vectorStore(): ToolReadVectorStore;
  /** The first pass is done, no pass is running, and the workspace is still the one indexed. */
  isReady(): boolean;
  /** Every file the index would read, as the full walk finds them. */
  walk(): Promise<{ path: string; relativePath: string; mtime: number }[]>;
  reindexFile(path: string): Promise<void>;
}

export class ToolReadTypes {
  /** Whether a tool is turned on; unset, nothing a tool read is ever dropped. */
  isToolEnabled: ((toolId: string) => boolean) | undefined;

  /** The tool-read types the index has already looked for in the workspace. */
  private _walked = new Set<string>();
  private _timer: ReturnType<typeof setTimeout> | undefined;
  /** One run at a time. */
  private _running: Promise<void> = Promise.resolve();

  constructor(private readonly _host: ToolReadTypesHost) {}

  /** The full walk is about to look for every type read now. */
  markWalked(): void {
    this._walked = new Set([...fileTextReaderOwners().keys()].filter(isToolReadExtension));
  }

  /** Follow readers as they come and go, once things settle. */
  listen(): IDisposable {
    const listener = onDidChangeFileTextReaders(() => {
      if (this._timer !== undefined) clearTimeout(this._timer);
      this._timer = setTimeout(() => { this._timer = undefined; void this.follow(); }, READERS_SETTLE_MS);
    });
    return toDisposable(() => {
      listener.dispose();
      if (this._timer !== undefined) { clearTimeout(this._timer); this._timer = undefined; }
    });
  }

  /** Bring the index in line with the readers of running tools. Does nothing until the pipeline is ready. */
  follow(): Promise<void> {
    const run = this._running.then(() => this._follow()).catch((err) => {
      console.warn('[IndexingPipeline] Following file readers failed:', err);
    });
    this._running = run;
    return run;
  }

  private async _follow(): Promise<void> {
    if (!this._host.isReady()) return;
    const store = this._host.vectorStore();
    const owners = fileTextReaderOwners();
    const recorded = await this._recorded();

    // Types whose tool was turned off: out of the index.
    const dropped = Object.entries(recorded)
      .filter(([ext, toolId]) => !owners.has(ext) && this.isToolEnabled?.(toolId) === false)
      .map(([ext]) => ext);
    if (dropped.length > 0) {
      for (const sourceId of (await store.getIndexedAtMap('file_chunk')).keys()) {
        const ext = getExtension(sourceId);
        if (ext && dropped.includes(ext)) await store.deleteSource('file_chunk', sourceId);
      }
      for (const ext of dropped) { delete recorded[ext]; this._walked.delete(ext); }
      await store.upsert('_system', TOOL_READ_TYPES_KEY, [], JSON.stringify(recorded));
      console.log('[IndexingPipeline] Dropped from the index: %s files (their tool is off)', dropped.join(', '));
    }

    // Types newly read: find their files and index the ones the index does not hold as they are now.
    const added = [...owners.keys()].filter((ext) => isToolReadExtension(ext) && !this._walked.has(ext));
    if (added.length === 0) return;
    for (const ext of added) this._walked.add(ext);
    const files = await this._host.walk();
    const indexedAt = await store.getIndexedAtMap('file_chunk');
    for (const file of files) {
      const ext = getExtension(file.path);
      if (!ext || !added.includes(ext)) continue;
      const at = indexedAt.get(file.relativePath);
      if (at !== undefined && file.mtime < at) continue;
      if (!this._host.isReady()) return;
      await this._host.reindexFile(file.path);
    }
  }

  /** Remember that files of this type in the index came from a tool's reader. */
  async record(ext: string): Promise<void> {
    const toolId = fileTextReaderOwners().get(ext);
    if (!toolId) return;
    const recorded = await this._recorded();
    if (recorded[ext] === toolId) return;
    recorded[ext] = toolId;
    await this._host.vectorStore().upsert('_system', TOOL_READ_TYPES_KEY, [], JSON.stringify(recorded));
  }

  /** The file types tools have read into this index: extension to tool id. */
  private async _recorded(): Promise<Record<string, string>> {
    try {
      const stored = await this._host.vectorStore().getContentHash('_system', TOOL_READ_TYPES_KEY);
      const parsed: unknown = stored ? JSON.parse(stored) : {};
      return parsed && typeof parsed === 'object' ? { ...(parsed as Record<string, string>) } : {};
    } catch {
      return {};
    }
  }
}
