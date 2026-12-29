// blockStore.ts — the canvas's side of api.canvas.blocks: a tool's blocks
// already on pages, found and changed in place.
//
// A tool that contributes a block (a Mini-App, a chart) can find its blocks
// on his pages and change one's config, so the AI fixes the app he saved
// rather than writing another one. The write goes the one way page writes
// go (the page writer: after the editor's pending save, nothing between read
// and write), and a page open in an editor shows it.

import type { CanvasBlockStore, PlacedCanvasBlock } from '../../../api/bridges/canvasBlocksBridge.js';
import type { IBuiltInToolDatabase } from '../../chat/chatTypes.js';
import { decodeDocContent, type DocNode } from './blockApi.js';
import type { ICanvasPageWriter, PageDocJson } from './pageWriter.js';

const TOOL_BLOCK = 'toolBlock';

function walk(n: DocNode, visit: (n: DocNode) => void): void {
  visit(n);
  for (const c of n.content ?? []) walk(c, visit);
}

export function createCanvasBlockStore(db: IBuiltInToolDatabase, writer: ICanvasPageWriter, notify?: (pageId: string, kind: 'updated') => void): CanvasBlockStore {
  return {
    async find(typeIds) {
      const out: PlacedCanvasBlock[] = [];
      if (!typeIds.length) return out;
      // The type id is stored in the page's JSON as written: a LIKE narrows the pages read.
      const rows = await db.all<{ id: string; title: string; content: string }>(
        `SELECT id, title, content FROM pages WHERE is_archived = 0 AND (${typeIds.map(() => 'content LIKE ?').join(' OR ')}) ORDER BY updated_at DESC`,
        typeIds.map((t) => `%"${t}"%`),
      );
      for (const row of rows) {
        const doc = decodeDocContent(row.content);
        if (!doc) continue;
        walk(doc, (n) => {
          const a = n.attrs ?? {};
          if (n.type !== TOOL_BLOCK || !typeIds.includes(String(a['blockType'])) || typeof a['id'] !== 'string') return;
          const config = a['config'] && typeof a['config'] === 'object' ? a['config'] as Record<string, unknown> : {};
          out.push({ pageId: row.id, pageTitle: row.title || 'Untitled', blockId: a['id'], typeId: String(a['blockType']), config });
        });
      }
      return out;
    },
    async update(pageId, blockId, typeIds, patch) {
      let found = false;
      const res = await writer.rewriteContent(pageId, (doc) => {
        const next = structuredClone(doc) as unknown as DocNode;
        let refusal: string | null = null;
        walk(next, (n) => {
          if (found || n.type !== TOOL_BLOCK || n.attrs?.['id'] !== blockId) return;
          found = true;
          if (!typeIds.includes(String(n.attrs?.['blockType']))) { refusal = 'That block belongs to another tool.'; return; }
          const config = n.attrs?.['config'] && typeof n.attrs['config'] === 'object' ? n.attrs['config'] as Record<string, unknown> : {};
          n.attrs = { ...n.attrs, config: { ...config, ...patch } };
        });
        if (refusal) return refusal;
        if (!found) return `No block ${blockId} on this page. Find it again; it may have moved or been deleted.`;
        return next as unknown as PageDocJson;
      }, { checkpointBefore: true });
      if (!res.ok) return res.reason;
      try { notify?.(pageId, 'updated'); } catch { /* the write landed; a missed refresh is not a failure */ }
      return null;
    },
  };
}
