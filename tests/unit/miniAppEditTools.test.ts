import { describe, expect, it } from 'vitest';
import { createMiniAppEditTools, type MiniAppBlocks } from '../../src/built-in/chat/rendering/miniAppEditTools';
import { createCanvasBlockStore } from '../../src/built-in/canvas/ai/blockStore';
import type { PlacedCanvasBlock } from '../../src/api/bridges/canvasBlocksBridge';

const APP = 'title: Gravity Sandbox\nuse: matter\n<p>v1</p>';
function fakeBlocks(): MiniAppBlocks & { placed: PlacedCanvasBlock[] } {
  const placed: PlacedCanvasBlock[] = [
    { pageId: 'p1', pageTitle: 'Toys', blockId: 'b1', typeId: 'parallx.chat.app', config: { src: APP, state: { best: 9 }, folder: 'file:///ws/pics' } },
    { pageId: 'p2', pageTitle: 'Shared', blockId: 'b2', typeId: 'parallx.chat.app', config: { src: 'title: Lib\n<p/>', app: { database: 'd', row: 'r' } } },
  ];
  return {
    placed,
    find: async () => placed,
    update: async (pageId, blockId, patch) => { const b = placed.find((x) => x.pageId === pageId && x.blockId === blockId)!; (b as { config: unknown }).config = { ...b.config, ...patch }; },
  };
}
const tool = (blocks: MiniAppBlocks, name: string) => createMiniAppEditTools(blocks).find((t) => t.name === name)!;
const call = (blocks: MiniAppBlocks, name: string, args: Record<string, unknown>) => tool(blocks, name).handler(args, { isCancellationRequested: false } as never);

describe('the AI changes a Mini-App where it is', () => {
  it('lists his apps with their page and ids', async () => {
    const r = await call(fakeBlocks(), 'mini_app_list', {});
    expect(r.content).toContain('Gravity Sandbox on page "Toys" (pageId p1, blockId b1)');
    expect(r.content).toContain('shared from the library');
    expect((await call(fakeBlocks(), 'mini_app_list', { query: 'gravity' })).content).not.toContain('Lib');
  });
  it('reads the whole source', async () => {
    expect((await call(fakeBlocks(), 'mini_app_read', { pageId: 'p1', blockId: 'b1' })).content).toBe(APP);
  });
  it('updates in place, keeping what the block holds, and asks him first', async () => {
    const b = fakeBlocks();
    expect(tool(b, 'mini_app_update').permissionLevel).toBe('requires-approval');
    const r = await call(b, 'mini_app_update', { pageId: 'p1', blockId: 'b1', source: 'title: Gravity Sandbox\nuse: matter\n<p>v2</p>' });
    expect(r.isError).toBeFalsy();
    expect(b.placed[0].config).toEqual({ src: 'title: Gravity Sandbox\nuse: matter\n<p>v2</p>', state: { best: 9 }, folder: 'file:///ws/pics' });
  });
  it('says when the block\'s Python is not allowed yet, refuses a non-app and a library app, and a block that is gone', async () => {
    const b = fakeBlocks();
    const py = await call(b, 'mini_app_update', { pageId: 'p1', blockId: 'b1', source: 'title: G\nuse: matter\n<script type="text/python">reply(1)</script>' });
    expect(py.content).toMatch(/Allow Python… once/);
    expect((await call(b, 'mini_app_update', { pageId: 'p1', blockId: 'b1', source: '   ' })).isError).toBe(true);
    expect((await call(b, 'mini_app_update', { pageId: 'p2', blockId: 'b2', source: 'title: X\n<p/>' })).isError).toBe(true);
    expect((await call(b, 'mini_app_update', { pageId: 'p9', blockId: 'b9', source: 'title: X\n<p/>' })).content).toMatch(/mini_app_list/);
  });
});

describe('the canvas finds and changes a tool\'s blocks on pages', () => {
  const doc = (config: Record<string, unknown>) => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { id: 'x' } }, { type: 'toolBlock', attrs: { id: 'b1', blockType: 'parallx.chat.app', config } }, { type: 'toolBlock', attrs: { id: 'b3', blockType: 'other.tool', config: {} } }] });
  let stored = JSON.stringify({ schemaVersion: 2, doc: doc({ src: APP, state: 1 }) });
  const db = {
    all: async (_sql: string, params: unknown[]) => (params.some((p) => stored.includes(String(p).slice(1, -1))) ? [{ id: 'p1', title: 'Toys', content: stored }] : []),
    get: async () => null, run: async () => ({ changes: 0 }), isOpen: true,
  };
  const writer = {
    rewriteContent: async (_id: string, build: (d: never) => unknown) => {
      const out = build(JSON.parse(stored).doc as never);
      if (typeof out === 'string') return { ok: false as const, reason: out };
      stored = JSON.stringify({ schemaVersion: 2, doc: out });
      return { ok: true as const, page: { id: 'p1', title: 'Toys' }, doc: out as never };
    },
    setStyle: async () => true, createPage: async () => '',
  };
  const store = createCanvasBlockStore(db as never, writer as never);
  it('finds only blocks of the asked types', async () => {
    const found = await store.find(['parallx.chat.app']);
    expect(found).toEqual([{ pageId: 'p1', pageTitle: 'Toys', blockId: 'b1', typeId: 'parallx.chat.app', config: { src: APP, state: 1 } }]);
  });
  it('merges a patch into the block\'s config, and never touches another tool\'s block', async () => {
    expect(await store.update('p1', 'b1', ['parallx.chat.app'], { src: 'title: New\n<p/>' })).toBeNull();
    expect((await store.find(['parallx.chat.app']))[0].config).toEqual({ src: 'title: New\n<p/>', state: 1 });
    expect(await store.update('p1', 'b3', ['parallx.chat.app'], { src: 'x' })).toMatch(/another tool/);
    expect(await store.update('p1', 'nope', ['parallx.chat.app'], { src: 'x' })).toMatch(/No block nope/);
  });
});
