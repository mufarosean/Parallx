// fileTextReaders.test.ts — a running tool says how its file type reads as
// text; the knowledge index reads such files through it, and lets go of them
// when the tool is turned off.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileTextReaderOwners, hasFileTextReader, onDidChangeFileTextReaders, readContributedFileText, registerFileTextReader } from '../../src/services/fileTextReaders';
import { IndexingPipelineService } from '../../src/services/indexingPipeline';
import { FileType } from '../../src/platform/fileTypes';
import { URI } from '../../src/platform/uri';
import type { IDisposable } from '../../src/platform/lifecycle';

const held: IDisposable[] = [];
const reader = (ownerToolId: string, extensions: string[], read: (content: string, path: string) => string | undefined = (c) => `READ ${c}`) => {
  const d = registerFileTextReader({ ownerToolId, extensions, read });
  held.push(d);
  return d;
};
afterEach(() => { for (const d of held.splice(0)) d.dispose(); });

describe('the registry of file text readers', () => {
  it('reads a file through its tool while the tool holds the type, and not after', async () => {
    let changes = 0;
    const listening = onDidChangeFileTextReaders(() => { changes++; });
    const d = reader('grid', ['Grid', '.GRD']);
    expect(hasFileTextReader('/w/a.grid')).toBe(true);
    expect(hasFileTextReader('.grd')).toBe(true);
    expect(fileTextReaderOwners().get('.grid')).toBe('grid');
    expect(await readContributedFileText('C:\\w\\A.GRID', 'cells')).toBe('READ cells');
    d.dispose();
    expect(hasFileTextReader('a.grid')).toBe(false);
    expect(await readContributedFileText('a.grid', 'cells')).toBeUndefined();
    expect(changes).toBe(2);
    listening.dispose();
  });

  it('leaves a type with the tool that has it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    reader('grid', ['.grid']);
    const second = reader('other', ['.grid', '.oth'], () => 'OTHER');
    expect(await readContributedFileText('a.grid', 'x')).toBe('READ x');
    expect(await readContributedFileText('a.oth', 'x')).toBe('OTHER');
    second.dispose();
    expect(hasFileTextReader('a.grid')).toBe(true); // the first tool's claim is untouched
    warn.mockRestore();
  });

  it('reads as nothing when the reader fails or says the file is not its kind', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    reader('grid', ['.grid'], (c) => { if (c === 'boom') throw new Error('boom'); return undefined; });
    expect(await readContributedFileText('a.grid', 'boom')).toBeUndefined();
    expect(await readContributedFileText('a.grid', 'fine')).toBeUndefined();
    warn.mockRestore();
  });
});

describe('the knowledge index and a tool-read file type', () => {
  let files: Record<string, string>;
  let system: Record<string, string>;
  let indexedAt: Map<string, number>;
  let chunkFile: ReturnType<typeof vi.fn>;
  let vectorStore: Record<string, ReturnType<typeof vi.fn>>;
  let enabled: boolean;
  let pipeline: IndexingPipelineService;

  beforeEach(() => {
    files = { 'notes.md': 'plain notes', 'Ledger.grid': '{"cells":"raw"}' };
    system = { pipeline_version: '3', page_index_refresh: '1' };
    indexedAt = new Map();
    enabled = true;
    const fileService = {
      readFile: vi.fn(async (uri: URI) => { const c = files[uri.fsPath.replace(/\\/g, '/').replace('/workspace/', '')]; return { content: c, encoding: 'utf-8', size: c.length, mtime: 5 }; }),
      readdir: vi.fn(async () => Object.keys(files).map((name) => ({ name, uri: URI.file(`/workspace/${name}`), type: FileType.File, size: files[name].length, mtime: 5 }))),
      onDidFileChange: vi.fn().mockReturnValue({ dispose: vi.fn() }),
      readDocumentText: vi.fn(),
    };
    chunkFile = vi.fn(async (path: string, text: string) => [{ sourceType: 'file_chunk', sourceId: path, chunkIndex: 0, text, contextPrefix: '', contentHash: `h-${text}` }]);
    vectorStore = {
      upsert: vi.fn(async (type: string, id: string, _chunks: unknown[], hash: string) => { if (type === '_system') system[id] = hash; else indexedAt.set(id, 10); }),
      deleteSource: vi.fn(async (_type: string, id: string) => { indexedAt.delete(id); }),
      purgeAll: vi.fn(),
      getContentHash: vi.fn(async (type: string, id: string) => (type === '_system' ? system[id] ?? null : null)),
      getIndexedAtMap: vi.fn(async () => new Map(indexedAt)),
      getIndexedSources: vi.fn().mockResolvedValue([]),
      getStats: vi.fn().mockResolvedValue({ totalChunks: 0, totalSources: 0, bySourceType: {}, sourceCountByType: {} }),
    };
    pipeline = new IndexingPipelineService(
      { get: vi.fn().mockResolvedValue(null), all: vi.fn().mockResolvedValue([]), run: vi.fn(), isOpen: true } as never,
      fileService as never,
      { ensureModel: vi.fn().mockResolvedValue(undefined), embedDocumentBatch: vi.fn(async (texts: string[]) => texts.map(() => [0.1])) } as never,
      { chunkPage: vi.fn().mockResolvedValue([]), chunkFile } as never,
      vectorStore as never,
      { folders: [{ uri: URI.file('/workspace'), name: 'workspace', index: 0 }] } as never,
    );
    pipeline.setToolEnabledCheck(() => enabled);
  });
  afterEach(() => pipeline.dispose());

  const chunked = () => chunkFile.mock.calls.map((c) => [c[0], c[1], c[2]]);

  it('does not index the type while no tool reads it', async () => {
    await pipeline.start();
    expect(chunked()).toEqual([['notes.md', 'plain notes', 'markdown']]);
  });

  it('indexes the file as the tool reads it, as Markdown', async () => {
    reader('grid', ['.grid'], (c, path) => `# ${path.split('/').pop()}\nA1: ${JSON.parse(c).cells}`);
    await pipeline.start();
    expect(chunked()).toContainEqual(['Ledger.grid', '# Ledger.grid\nA1: raw', 'markdown']);
    expect(JSON.parse(system.tool_read_types)).toEqual({ '.grid': 'grid' });
  });

  it('does not index a file the reader says is not its kind', async () => {
    reader('grid', ['.grid'], () => undefined);
    await pipeline.start();
    expect(chunked().map((c) => c[0])).toEqual(['notes.md']);
  });

  it('indexes the type when its tool starts after the first pass', async () => {
    await pipeline.start();
    reader('grid', ['.grid']);
    await pipeline.followFileTextReaders();
    expect(chunked()).toContainEqual(['Ledger.grid', 'READ {"cells":"raw"}', 'markdown']);
    // A second look finds nothing new to read.
    chunkFile.mockClear();
    await pipeline.followFileTextReaders();
    expect(chunkFile).not.toHaveBeenCalled();
  });

  it('keeps the files of a tool that stopped but is still on (a restart, the app closing)', async () => {
    const d = reader('grid', ['.grid']);
    await pipeline.start();
    d.dispose();
    await pipeline.followFileTextReaders();
    expect(vectorStore.deleteSource).not.toHaveBeenCalled();
    expect(indexedAt.has('Ledger.grid')).toBe(true);
  });

  it('drops the files from the index once their tool is turned off, and only those', async () => {
    const d = reader('grid', ['.grid']);
    await pipeline.start();
    expect(indexedAt.has('Ledger.grid')).toBe(true);
    d.dispose();
    enabled = false;
    await pipeline.followFileTextReaders();
    expect(vectorStore.deleteSource.mock.calls).toEqual([['file_chunk', 'Ledger.grid']]);
    expect(indexedAt.has('notes.md')).toBe(true);
    expect(JSON.parse(system.tool_read_types)).toEqual({});
    // Turned on again: read into the index again.
    enabled = true;
    chunkFile.mockClear();
    reader('grid', ['.grid']);
    await pipeline.followFileTextReaders();
    expect(chunked().map((c) => c[0])).toEqual(['Ledger.grid']);
  });

  it('a reindex that was waiting when the tool went off does not index the file as its bytes', async () => {
    const d = reader('grid', ['.grid']);
    await pipeline.start();
    d.dispose();
    chunkFile.mockClear();
    await pipeline.reindexFile('/workspace/Ledger.grid');
    expect(chunkFile).not.toHaveBeenCalled();
  });

  it('drops them at the next launch when the tool was turned off while the app was closed', async () => {
    system.tool_read_types = JSON.stringify({ '.grid': 'grid' });
    indexedAt.set('Ledger.grid', 10);
    enabled = false;
    await pipeline.start();
    await pipeline.followFileTextReaders();
    expect(vectorStore.deleteSource.mock.calls).toEqual([['file_chunk', 'Ledger.grid']]);
  });
});

describe('a tool-read type and the rest of the core (review 1)', () => {
  it('never takes a type the index reads itself, and is never indexed as bytes once its tool is gone', async () => {
    const { isToolReadExtension, isToolOnlyExtension } = await import('../../src/services/indexingFileTypes');
    const d = reader('grid', ['.json', '.pdf', '.grid2']);
    expect(isToolReadExtension('.json')).toBe(false);
    expect(isToolReadExtension('.pdf')).toBe(false);
    expect(isToolReadExtension('.grid2')).toBe(true);
    d.dispose();
    expect(isToolReadExtension('.grid2')).toBe(false);
    expect(isToolOnlyExtension('.grid2')).toBe(true);
    expect(isToolOnlyExtension('.json')).toBe(false);
    expect(isToolOnlyExtension('.never')).toBe(false);
  });

  it('a quote in such a file is looked for in the text its reader gives', async () => {
    const { addressingForPath } = await import('../../src/services/fileLocator');
    expect(addressingForPath('a.grid3')).toBe('line');
    reader('grid', ['.grid3']);
    expect(addressingForPath('a.grid3')).toBe('none');
  });
});
