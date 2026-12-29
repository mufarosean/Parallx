// blockTools.ts — M60 Phase δ T3 block-level + property query tools
//
// Implements the 5 tools specified in M60 §6.2:
//   • pages.query_by_property  — multi-filter / sort / group property query
//   • pages.read_block         — read one block by stable id
//   • pages.edit_block         — replace block content (idempotency-keyed)
//   • pages.insert_block_after — insert a block after an anchor
//   • pages.link_block         — create a cross-block link
//
// Block IDs are persisted in the TipTap doc via `@tiptap/extension-unique-id`
// (see src/built-in/canvas/config/tiptapExtensions.ts UNIQUE_ID_BLOCK_TYPES).
// Edit / insert / link tools write through the page writer (pageWriter.ts):
// in the app that is the data service, which saves the user's pending typing
// first and reads, changes and writes the page with nothing in between.
//
// Idempotency: insert_block_after keeps the keys of this run's inserts, so a
// repeated call adds nothing; both tools stamp the key into the result for the
// autonomy log. What an edit may lose, and when it is refused: pageEdit.ts.

import type {
  IChatTool,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
  IChatToolInvocationCallContext,
} from '../../../services/chatTypes.js';
import type { IBuiltInToolDatabase, PageMutationNotifier } from '../../chat/chatTypes.js';
import { markResourceSeen, wasResourceSeen, pageResourceKey } from '../../../services/toolResourceRegistry.js';
import {
  decodeDocContent,
  findBlockById,
  nodeToPlainText,
  generateBlockId,
  fitBlocksAtTarget,
  validateBlockDoc,
  type DocNode,
} from './blockApi.js';
import { markdownToTiptapJson } from '../markdownImport.js';
import { keepPrivateConfig, withoutPrivateConfig } from '../../../api/bridges/toolBlockReading.js';
import { readableToolBlock } from '../extensions/toolBlockNode.js';
import { pageLinkHref } from '../pageLinks.js';
import { rawDbPageWriter, type ICanvasPageWriter, type PageDocJson } from './pageWriter.js';
import { blockId as idOf, linesGone, partsGone, shrinkRefusal, standInIn } from './pageEdit.js';

/** Parse markdown into canvas block nodes (each stamped with a stable id). */
function markdownToBlocks(markdown: string): DocNode[] {
  const doc = markdownToTiptapJson(markdown, { assignBlockIds: true });
  return (doc.content ?? []) as unknown as DocNode[];
}

function requireDb(db: IBuiltInToolDatabase | undefined): asserts db is IBuiltInToolDatabase {
  if (!db || !db.isOpen) throw new Error('Database is not available');
}

// ─── C3 helpers: persist a mutated doc + bump revision ──────────────────

async function loadPageDoc(
  db: IBuiltInToolDatabase,
  pageId: string,
): Promise<{ title: string; content: string; revision: number; doc: ReturnType<typeof decodeDocContent> } | null> {
  const row = await db.get<{ id: string; title: string; content: string; revision: number }>(
    'SELECT id, title, content, revision FROM pages WHERE id = ?',
    [pageId],
  );
  if (!row) return null;
  const doc = decodeDocContent(row.content);
  return { title: row.title, content: row.content, revision: row.revision ?? 1, doc };
}

/**
 * Write a block change through the page writer: `change` runs on the page as
 * it is at write time (after the user's pending typing is saved, with no
 * other write in between), so a block that moved or went away meanwhile is
 * reported instead of written over.
 */
async function writeBlockChange(
  writer: ICanvasPageWriter,
  pageId: string,
  change: (doc: DocNode) => DocNode | string,
  notifyPageMutated?: PageMutationNotifier,
): Promise<string | null> {
  const res = await writer.rewriteContent(pageId, (doc) => change(doc as unknown as DocNode) as unknown as PageDocJson | string, { checkpointBefore: true });
  if (!res.ok) return res.reason;
  // Notify the canvas data service so the sidebar refreshes and any open
  // editor reloads its content. Never block the write on notifier errors.
  try { notifyPageMutated?.(pageId, 'updated'); } catch { /* swallow */ }
  return null;
}

/** Ids used on the page, leaving out those inside `except` (the block being replaced). */
function pageIds(doc: DocNode, except?: DocNode): Set<string> {
  const out = new Set<string>();
  const walk = (n: DocNode): void => { if (n === except) return; const id = n.attrs?.['id']; if (typeof id === 'string') out.add(id); (n.content ?? []).forEach(walk); };
  walk(doc);
  return out;
}

/**
 * Written blocks never take an id the page uses (markdown from a read carries
 * ids, so a copied line would): each such block, nested ones too, gets a new
 * one. `own` keeps its id (the replaced block's, kept by the first new block).
 */
function freshIds(blocks: DocNode[], taken: Set<string>, own?: DocNode): void {
  const walk = (n: DocNode): void => {
    const id = n.attrs?.['id'];
    if (n !== own && typeof id === 'string') { if (taken.has(id)) n.attrs = { ...n.attrs, id: generateBlockId() }; else taken.add(id); }
    (n.content ?? []).forEach(walk);
  };
  blocks.forEach(walk);
}

// ─── C3.a: pages.read_block ─────────────────────────────────────────────

export function createReadBlockTool(db: IBuiltInToolDatabase | undefined): IChatTool {
  return {
    name: 'canvas_read_block',
    displaySummary: 'Read a single block from a canvas page.',
    description: 'Read a single block from a CANVAS PAGE by blockId. Returns block JSON and plaintext. Operates on the canvas page DB only. Block IDs come from a prior canvas_read_page call (each block has an `id` attribute).',
    parameters: {
      type: 'object',
      required: ['pageId', 'blockId'],
      properties: {
        pageId: { type: 'string', description: 'Page UUID (not a title). Resolve titles with canvas_find_pages first.' },
        blockId: { type: 'string', description: 'Block ID as it appears in the page\'s Tiptap doc (obtained from canvas_read_page).' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
      requireDb(db);
      const pageId = String(args['pageId'] || '');
      const blockId = String(args['blockId'] || '');
      if (!pageId || !blockId) return { content: 'pageId and blockId are required', isError: true };

      const page = await loadPageDoc(db!, pageId);
      if (!page) return { content: `Page "${pageId}" not found.`, isError: true };
      if (!page.doc) return { content: `Page "${pageId}" has no decodable doc content.`, isError: true };

      const hit = findBlockById(page.doc, blockId);
      if (!hit) return { content: `Block "${blockId}" not found in page "${page.title}".`, isError: true };

      // M85 Slice C — block ids only come from a page read, and this read
      // shows current content: mark the page seen for the mutation tools.
      if (invocation?.sessionId) {
        markResourceSeen(invocation.sessionId, pageResourceKey(pageId), { partial: true, content: page.content });
      }

      // A tool's block reads as its readable line; what it keeps for itself stays out (canvas_edit_block puts it back).
      const text = hit.node.type === 'toolBlock' ? readableToolBlock(hit.node.attrs ?? {}) : nodeToPlainText(hit.node);
      const json = JSON.stringify(withoutPrivateConfig(hit.node), null, 2);
      return {
        content:
          `**Block** ${blockId} (type: ${hit.node.type}) in **${page.title}**\n\n` +
          `**Text:**\n${text || '(empty)'}\n\n` +
          `**JSON:**\n\`\`\`json\n${json}\n\`\`\``,
      };
    },
  };
}

// ─── C3.b: pages.edit_block ─────────────────────────────────────────────

export function createEditBlockTool(
  db: IBuiltInToolDatabase | undefined,
  notifyPageMutated?: PageMutationNotifier,
  writer?: ICanvasPageWriter,
): IChatTool {
  return {
    name: 'canvas_edit_block',
    displaySummary: 'Replace a block on a canvas page (approval).',
    description:
      'Replace a single block by blockId. `newContent` is parsed as markdown (block takes the right type; may expand into several blocks — the primary keeps its blockId). A list or table is ONE block: include the rows that stay. To delete a block, use canvas_edit_page with `removeBlockIds`.',
    parameters: {
      type: 'object',
      required: ['pageId', 'blockId', 'newContent'],
      properties: {
        pageId: { type: 'string', description: 'Page UUID (not a title). Resolve titles with canvas_find_pages first.' },
        blockId: { type: 'string', description: 'Block ID to replace (from canvas_read_page).' },
        newContent: { type: 'string', description: 'Markdown for the replacement block(s). Parsed to the correct block type(s) — heading / list / to-do / callout / quote / code. The first block keeps the original blockId.' },
        shorten: { type: 'boolean', description: 'True only when the block is meant to lose lines or parts it has now.' },
        idempotencyKey: { type: 'string', description: 'A note for the log. An edit made twice gives the same block.' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
      requireDb(db);
      const pageId = String(args['pageId'] || '');
      const blockId = String(args['blockId'] || '');
      const newContent = typeof args['newContent'] === 'string' ? args['newContent'] : '';
      const idempotencyKey = args['idempotencyKey'] ? String(args['idempotencyKey']) : null;
      if (!pageId || !blockId) return { content: 'pageId and blockId are required', isError: true };

      // M85 Slice C — read-before-edit (canvas). Block ids come from a page
      // read; a block edit without one is working from stale context.
      if (invocation?.sessionId && !wasResourceSeen(invocation.sessionId, pageResourceKey(pageId))) {
        return {
          content: `You have not read page ${pageId} this session. `
            + `Read it first with canvas_read_page (or canvas_read_block), then retry with a block id from the CURRENT content.`,
          isError: true,
        };
      }

      const page = await loadPageDoc(db!, pageId);
      if (!page) return { content: `Page "${pageId}" not found.`, isError: true };
      if (!page.doc) return { content: `Page "${pageId}" has no decodable doc content.`, isError: true };

      const hit = findBlockById(page.doc, blockId);
      if (!hit) return { content: `Block "${blockId}" not found in page "${page.title}".`, isError: true };

      const before = nodeToPlainText(hit.node);
      if (!newContent.trim()) return { content: 'Nothing was changed: `newContent` is empty. To delete the block, use canvas_edit_page with its id in `removeBlockIds`.', isError: true };
      const otherIds = markdownToTiptapJson(newContent, { assignBlockIds: false }).content!.map((b) => idOf(b as unknown as DocNode)).filter((id) => id && id !== blockId);
      if (otherIds.length > 0) return { content: `Nothing was changed. \`newContent\` holds other blocks of the page too (${otherIds.join(', ')}), which would double them. Send only the text of block ${blockId}, or use canvas_edit_page to change several blocks.`, isError: true };
      // Parse markdown so the block adopts the correct type(s). Keep the
      // original blockId on the first block so anchors/links to it stay stable.
      const blocks = markdownToBlocks(newContent);
      if (blocks.length > 0) {
        blocks[0]!.attrs = { ...(blocks[0]!.attrs ?? {}), id: blockId };
      }
      // Fitted to the block's place (a list row, a row's line), then checked
      // against the editor schema: an invalid page is never written (C13).
      const refused = await writeBlockChange(writer ?? rawDbPageWriter(db!), pageId, (doc) => {
        const now = findBlockById(doc, blockId);
        if (!now) return `Block "${blockId}" is no longer in page "${page.title}". Read the page again and retry.`;
        const replacing = structuredClone(blocks);
        const standIn = standInIn(replacing, [now.node]);
        if (standIn) return `Nothing was changed. The text "${standIn}" stands in for content instead of being it. Send the block in full.`;
        if (partsGone(now.node, replacing).includes('pageBlock')) return 'Nothing was changed. This block holds the card of a sub-page: the card is that page\'s place in the sidebar. Move the page with canvas_move_page instead.';
        const short = args['shorten'] === true ? null : shrinkRefusal(now.node, replacing, 'If the user wants them gone, call again with `shorten: true`.');
        if (short) return short;
        keepPrivateConfig(replacing, [now.node]);
        freshIds(replacing, new Set([...pageIds(doc, now.node), blockId]), replacing[0]);
        const newDoc = fitBlocksAtTarget(doc, now.path, replacing, 'replace');
        const invalid = validateBlockDoc(newDoc);
        if (invalid) return `That edit would break the page's structure, so nothing was changed (${invalid}). Edit the enclosing block instead.`;
        return newDoc;
      }, notifyPageMutated);
      if (refused) return { content: refused, isError: true };

      const gone = linesGone(hit.node, blocks);
      const expanded = blocks.length > 1 ? ` (expanded into ${blocks.length} blocks)` : '';
      const keyNote = idempotencyKey ? `\n\n_idempotencyKey: ${idempotencyKey}_` : '';
      return {
        content:
          `Edited block ${blockId} in **${page.title}**${expanded}.\n\n` +
          `**Before:** ${before || '(empty)'}\n` +
          `**After:**  ${newContent || '(empty)'}\n` +
          (gone.length > 0 ? `**Text no longer in it:** ${gone.slice(0, 6).map((g) => `"${g}"`).join(', ')}${gone.length > 6 ? ` and ${gone.length - 6} more lines` : ''}\n` : '') +
          'Every other block of the page is as it was.' +
          keyNote,
      };
    },
  };
}

/** Inserts made in this run of the app, by page, anchor and the model's key: a retried call adds nothing. */
const insertsDone = new Map<string, string>();

// ─── C3.c: pages.insert_block_after ─────────────────────────────────────

export function createInsertBlockAfterTool(
  db: IBuiltInToolDatabase | undefined,
  notifyPageMutated?: PageMutationNotifier,
  writer?: ICanvasPageWriter,
): IChatTool {
  return {
    name: 'canvas_insert_block_after',
    displaySummary: 'Insert a block into a canvas page (approval).',
    description:
      'Insert new block(s) immediately after `anchorBlockId`; `content` is parsed as markdown. Returns the new blockId(s).',
    parameters: {
      type: 'object',
      required: ['pageId', 'anchorBlockId', 'content'],
      properties: {
        pageId: { type: 'string', description: 'Page UUID (not a title). Resolve titles with canvas_find_pages first.' },
        anchorBlockId: { type: 'string', description: 'Block ID after which the new block(s) are inserted (from canvas_read_page).' },
        content: { type: 'string', description: 'Markdown for the new block(s) — parsed to the correct block type(s): heading / list / to-do / callout / quote / code.' },
        idempotencyKey: { type: 'string', description: 'A key of your own for this insert: a second call with the same key inserts nothing.' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
      requireDb(db);
      const pageId = String(args['pageId'] || '');
      const anchorId = String(args['anchorBlockId'] || '');
      const content = String(args['content'] ?? '');
      const idempotencyKey = args['idempotencyKey'] ? String(args['idempotencyKey']) : null;
      if (!pageId || !anchorId) return { content: 'pageId and anchorBlockId are required', isError: true };

      // M85 Slice C — read-before-edit (canvas): anchor ids come from a page read.
      if (invocation?.sessionId && !wasResourceSeen(invocation.sessionId, pageResourceKey(pageId))) {
        return {
          content: `You have not read page ${pageId} this session. `
            + `Read it first with canvas_read_page, then retry with an anchor block id from the CURRENT content.`,
          isError: true,
        };
      }

      const page = await loadPageDoc(db!, pageId);
      if (!page) return { content: `Page "${pageId}" not found.`, isError: true };
      if (!page.doc) return { content: `Page "${pageId}" has no decodable doc content.`, isError: true };

      const hit = findBlockById(page.doc, anchorId);
      if (!hit) return { content: `Anchor block "${anchorId}" not found in page "${page.title}".`, isError: true };
      if (hit.path.length === 0) {
        return { content: 'Cannot insert after the document root.', isError: true };
      }

      if (!content.trim()) return { content: 'Nothing was inserted: `content` is empty.', isError: true };
      const doneKey = idempotencyKey ? `${pageId}:${anchorId}:${idempotencyKey}` : null;
      if (doneKey && insertsDone.has(doneKey)) return { content: `Already inserted by an earlier call with this idempotencyKey. Nothing was added. Its blocks: ${insertsDone.get(doneKey)}.` };
      // Parse markdown so inserted blocks get the correct type(s).
      const blocks = markdownToBlocks(content);
      let written = blocks;
      const refused = await writeBlockChange(writer ?? rawDbPageWriter(db!), pageId, (doc) => {
        const now = findBlockById(doc, anchorId);
        if (!now) return `Anchor block "${anchorId}" is no longer in page "${page.title}". Read the page again and retry.`;
        const adding = structuredClone(blocks);
        freshIds(adding, pageIds(doc));
        written = adding;
        const newDoc = fitBlocksAtTarget(doc, now.path, adding, 'insertAfter');
        const invalid = validateBlockDoc(newDoc);
        if (invalid) return `That insert would break the page's structure, so nothing was changed (${invalid}). Insert after the enclosing block instead.`;
        return newDoc;
      }, notifyPageMutated);
      if (refused) return { content: refused, isError: true };

      const newBlockIds = written.map((b) => (b.attrs?.['id'] as string) || '').filter(Boolean);
      if (doneKey) { if (insertsDone.size >= 200) insertsDone.delete(insertsDone.keys().next().value!); insertsDone.set(doneKey, newBlockIds.join(', ')); }
      const keyNote = idempotencyKey ? `\n\n_idempotencyKey: ${idempotencyKey}_` : '';
      return {
        content:
          `Inserted ${blocks.length} block${blocks.length === 1 ? '' : 's'} after ${anchorId} in **${page.title}**.\n\n` +
          `**New blockId${newBlockIds.length === 1 ? '' : 's'}:** ${newBlockIds.join(', ') || '(none)'}\n` +
          `**Content:** ${content || '(empty)'}` +
          keyNote,
      };
    },
  };
}

// ─── C3.d: pages.link_block ─────────────────────────────────────────────

export function createLinkBlockTool(
  db: IBuiltInToolDatabase | undefined,
  notifyPageMutated?: PageMutationNotifier,
  writer?: ICanvasPageWriter,
): IChatTool {
  return {
    name: 'canvas_link_block',
    displaySummary: 'Cross-link two canvas blocks (approval).',
    description:
      'Insert a paragraph below `fromBlockId` containing a clickable link to `toBlockId` on the target page — for linking two existing blocks across pages.',
    parameters: {
      type: 'object',
      required: ['fromPageId', 'fromBlockId', 'toPageId', 'toBlockId'],
      properties: {
        fromPageId: { type: 'string', description: 'Source page UUID (where the link appears). Resolve titles with canvas_find_pages first.' },
        fromBlockId: { type: 'string', description: 'Anchor block on the source page; the link is inserted immediately after this block.' },
        toPageId: { type: 'string', description: 'Target page UUID (what the link points to).' },
        toBlockId: { type: 'string', description: 'Target block on the target page (the link\'s destination anchor).' },
        label: { type: 'string', description: 'Display text shown for the link. Defaults to the target page title when omitted.' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
      requireDb(db);
      const fromPageId = String(args['fromPageId'] || '');
      const fromBlockId = String(args['fromBlockId'] || '');
      const toPageId = String(args['toPageId'] || '');
      const toBlockId = String(args['toBlockId'] || '');
      const labelArg = args['label'] ? String(args['label']) : '';
      if (!fromPageId || !fromBlockId || !toPageId || !toBlockId) {
        return { content: 'fromPageId, fromBlockId, toPageId, toBlockId are all required', isError: true };
      }

      const fromPage = await loadPageDoc(db!, fromPageId);
      if (!fromPage || !fromPage.doc) {
        return { content: `Source page "${fromPageId}" not found or has no doc content.`, isError: true };
      }
      const fromHit = findBlockById(fromPage.doc, fromBlockId);
      if (!fromHit) {
        return { content: `Source block "${fromBlockId}" not found in source page.`, isError: true };
      }

      const toRow = await db!.get<{ id: string; title: string; content: string }>(
        'SELECT id, title, content FROM pages WHERE id = ?',
        [toPageId],
      );
      if (!toRow) return { content: `Target page "${toPageId}" not found.`, isError: true };
      const toDoc = decodeDocContent(toRow.content);
      if (!toDoc) return { content: `Target page "${toPageId}" has no decodable doc content.`, isError: true };
      if (!findBlockById(toDoc, toBlockId)) {
        return { content: `Target block "${toBlockId}" not found in target page.`, isError: true };
      }

      const label = labelArg || toRow.title || toBlockId;
      // Append a paragraph block carrying the link below the source block.
      // We do not modify the source block itself to keep the round-trip
      // diff localized.
      const linkBlockId = generateBlockId();
      // A real link (it used to be the literal text "[label](page://…)"),
      // opening the target page at the block inside the app (pageLinks.ts).
      const linkNode = {
        type: 'paragraph',
        attrs: { id: linkBlockId },
        content: [
          { type: 'text', text: '→ ' },
          { type: 'text', text: label, marks: [{ type: 'link', attrs: { href: pageLinkHref(toPageId, toBlockId) } }] },
        ],
      } as unknown as DocNode;
      const refused = await writeBlockChange(writer ?? rawDbPageWriter(db!), fromPageId, (doc) => {
        const now = findBlockById(doc, fromBlockId);
        if (!now) return `Source block "${fromBlockId}" is no longer in the source page. Read the page again and retry.`;
        const linked = fitBlocksAtTarget(doc, now.path, [linkNode], 'insertAfter');
        const invalid = validateBlockDoc(linked);
        return invalid ? `A link cannot stand there, so nothing was changed (${invalid}). Use the enclosing block as \`fromBlockId\`.` : linked;
      }, notifyPageMutated);
      if (refused) return { content: refused, isError: true };

      return {
        content:
          `Linked block ${fromBlockId} → ${toBlockId} (page "${toRow.title}").\n\n` +
          `**Link block:** ${linkBlockId}\n` +
          `**Label:** ${label}`,
      };
    },
  };
}

// ─── Aggregate factory ──────────────────────────────────────────────────

export function createBlockTools(
  db: IBuiltInToolDatabase | undefined,
  notifyPageMutated?: PageMutationNotifier,
  writer?: ICanvasPageWriter,
): IChatTool[] {
  return [
    createReadBlockTool(db),
    createEditBlockTool(db, notifyPageMutated, writer),
    createInsertBlockAfterTool(db, notifyPageMutated, writer),
    createLinkBlockTool(db, notifyPageMutated, writer),
  ];
}
