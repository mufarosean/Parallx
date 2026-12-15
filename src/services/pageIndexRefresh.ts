// pageIndexRefresh.ts — pages indexed again, once, when what a page is indexed as grows
//
// A pass skips a page whose stored content has not changed since it was
// indexed. The readable lines of a page's tool blocks (chunkingService) are
// indexed text the stored page does not show changing: once, the pages that
// hold a tool block are marked as never indexed (their chunks stay searchable
// meanwhile), and the pass indexes them again with those lines. Files and
// other pages are left as they are.

/** Raised when what a page is indexed as grows again. 1: tool blocks' readable lines. */
export const PAGE_INDEX_REFRESH = '1';
const KEY = 'page_index_refresh';

interface RefreshDb { run(sql: string, params?: unknown[]): Promise<unknown> }
interface RefreshStore {
  getContentHash(sourceType: string, sourceId: string): Promise<string | null>;
  upsert(sourceType: string, sourceId: string, chunks: [], contentHash: string): Promise<void>;
}

/** True when the pages were marked this time. */
export async function refreshPageIndexOnce(db: RefreshDb, store: RefreshStore): Promise<boolean> {
  if (await store.getContentHash('_system', KEY) === PAGE_INDEX_REFRESH) return false;
  await db.run(
    "DELETE FROM indexing_metadata WHERE source_type = 'page_block' AND source_id IN (SELECT id FROM pages WHERE content LIKE '%\"toolBlock\"%')",
  );
  await store.upsert('_system', KEY, [], PAGE_INDEX_REFRESH);
  return true;
}
