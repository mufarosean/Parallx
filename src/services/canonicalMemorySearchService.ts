import { Disposable } from '../platform/lifecycle.js';
import { MEMORY_ARCHIVE_FILE } from './memoryIndexArchive.js';
import { appTime } from './localTime.js';
import type {
  ICanonicalMemorySearchResult,
  ICanonicalMemorySearchService,
  IIndexingPipelineService,
  IRetrievalService,
  IWorkspaceMemoryService,
} from './serviceTypes.js';

const MEMORY_ROOT = '.parallx/memory/';

function normalizeDate(date?: string): string | undefined {
  if (!date) {
    return undefined;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(date.trim()) ? date.trim() : undefined;
}

/** The index's second tier: lessons, so durable memory, not a day's log. */
const isArchive = (sourceId: string): boolean => sourceId.endsWith(`/${MEMORY_ARCHIVE_FILE}`);

export class CanonicalMemorySearchService extends Disposable implements ICanonicalMemorySearchService {
  constructor(
    private readonly _retrievalService: IRetrievalService,
    private readonly _indexingPipelineService: IIndexingPipelineService,
    private readonly _workspaceMemoryService: IWorkspaceMemoryService,
  ) {
    super();
  }

  isReady(): boolean {
    return this._indexingPipelineService.hasSearchableIndex ?? this._indexingPipelineService.isInitialIndexComplete;
  }

  async search(
    query: string,
    options?: { layer?: 'all' | 'durable' | 'daily'; date?: string; topK?: number },
  ): Promise<ICanonicalMemorySearchResult[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }

    const layer = options?.layer ?? 'all';
    const requestedDate = normalizeDate(options?.date);
    const durablePath = this._workspaceMemoryService.getDurableMemoryRelativePath();
    const requestedDailyPath = requestedDate
      ? this._workspaceMemoryService.getDailyMemoryRelativePath(new Date(appTime(+requestedDate.slice(0, 4), +requestedDate.slice(5, 7) - 1, +requestedDate.slice(8, 10))))
      : undefined;

    const chunks = await this._retrievalService.retrieve(trimmed, {
      sourceFilter: 'file_chunk',
      topK: options?.topK,
      internalArtifactPolicy: 'include',
    });

    return chunks
      .filter((chunk) => chunk.sourceId.startsWith(MEMORY_ROOT))
      .filter((chunk) => {
        if (layer === 'durable') {
          return chunk.sourceId === durablePath || isArchive(chunk.sourceId);
        }
        if (layer === 'daily') {
          if (requestedDailyPath) {
            return chunk.sourceId === requestedDailyPath;
          }
          return chunk.sourceId !== durablePath && !isArchive(chunk.sourceId);
        }
        return true;
      })
      .map((chunk) => ({
        sourceId: chunk.sourceId,
        contextPrefix: chunk.contextPrefix,
        text: chunk.text,
        score: chunk.score,
        layer: chunk.sourceId === durablePath || isArchive(chunk.sourceId) ? 'durable' as const : 'daily' as const,
      }));
  }
}