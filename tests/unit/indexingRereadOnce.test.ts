// A document the updated reader still cannot read is tried once more, not on every pass.
import { expect, it, vi } from 'vitest';
import { IndexingPipelineService } from '../../src/services/indexingPipeline.js';
import { FileType } from '../../src/platform/fileTypes.js';
import { URI } from '../../src/platform/uri.js';

it('a reread that finds the same text is written down as tried', async () => {
  const row = { sourceType: 'file_chunk', sourceId: 'a.pdf', extractionPipeline: 'legacy', extractionFallback: 1, indexedAt: '2026-01-01 00:00:00' };
  let hash = '';
  const system: Record<string, string> = { pipeline_version: '3', page_index_refresh: '1' };
  const store = {
    upsert: vi.fn(async (type: string, id: string, _c: unknown[], h: string) => { if (type === '_system') system[id] = h; else hash = h; }),
    deleteSource: vi.fn(), purgeAll: vi.fn(),
    getContentHash: vi.fn(async (type: string, id: string) => (type === '_system' ? system[id] ?? null : hash || null)),
    getIndexedAtMap: vi.fn(async (type: string) => (type === 'file_chunk' && hash ? new Map([['a.pdf', Date.now()]]) : new Map())),
    getIndexedSources: vi.fn(async () => (hash ? [row] : [])),
    markReadAgain: vi.fn(async (_id: string, _p: string, _f: boolean) => { row.indexedAt = '2026-12-31 13:00:00'; }),
    getStats: vi.fn().mockResolvedValue({ totalChunks: 0, totalSources: 0, bySourceType: {}, sourceCountByType: {} }),
  };
  const extractDocument = vi.fn(async () => ({ markdown: 'the basic text', pipeline: 'legacy' }));
  const pass = async () => {
    const p = new IndexingPipelineService(
      { get: vi.fn().mockResolvedValue(null), all: vi.fn().mockResolvedValue([]), run: vi.fn(), isOpen: true } as never,
      { readdir: vi.fn(async () => [{ name: 'a.pdf', uri: URI.file('/workspace/a.pdf'), type: FileType.File, size: 9, mtime: 5 }]), onDidFileChange: vi.fn().mockReturnValue({ dispose: vi.fn() }), readDocumentText: vi.fn() } as never,
      { ensureModel: vi.fn().mockResolvedValue(undefined), embedDocumentBatch: vi.fn(async (t: string[]) => t.map(() => [0.1])) } as never,
      { chunkPage: vi.fn().mockResolvedValue([]), chunkFile: vi.fn(async (path: string, text: string) => [{ sourceType: 'file_chunk', sourceId: path, chunkIndex: 0, text, contextPrefix: '', contentHash: 'h' }]) } as never,
      store as never,
      { folders: [{ uri: URI.file('/workspace'), name: 'workspace', index: 0 }] } as never,
      undefined,
      { isDoclingAvailable: true, readerSince: '2026-12-31T12:00:00.000Z', extractDocument } as never,
    );
    await p.start();
    p.dispose();
  };
  await pass(); // first indexed
  expect([hash !== '', extractDocument.mock.calls.length]).toEqual([true, 1]);
  await pass(); // tried again with the updated reader
  expect(store.markReadAgain.mock.calls).toEqual([['a.pdf', 'legacy', true]]);
  await pass(); // and left alone
  expect(extractDocument.mock.calls.length).toBe(2);
});
