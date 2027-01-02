// editPageTool.ts — canvas_edit_page: change an existing page from markdown.
// What an edit may lose, and when it is refused, is pageEdit.ts.

import type { IChatTool, IToolResult, ICancellationToken, ToolPermissionLevel, IChatToolInvocationCallContext } from '../../../services/chatTypes.js';
import type { IBuiltInToolDatabase, PageMutationNotifier } from '../../chat/chatTypes.js';
import { markResourceSeen, wasResourceSeen, pageResourceKey } from '../../../services/toolResourceRegistry.js';
import { keepPrivateConfig } from '../../../api/bridges/toolBlockReading.js';
import { markdownToTiptapJson } from '../markdownImport.js';
import { decodeCanvasContent } from '../contentSchema.js';
import { validateBlockDoc, type DocNode } from './blockApi.js';
import { isBlankBlock, planReplace, planUpdate, reportEdit, standInIn } from './pageEdit.js';
import { rawDbPageWriter, type ICanvasPageWriter, type PageDocJson } from './pageWriter.js';
import { describeEditPage } from './callWords.js';

function requireDb(db: IBuiltInToolDatabase | undefined): asserts db is IBuiltInToolDatabase {
  if (!db || !db.isOpen) throw new Error('Database is not available');
}

type JsonBlock = { type?: string; attrs?: Record<string, unknown>; content?: unknown[] };

function walkBlocks(nodes: unknown[], visit: (n: JsonBlock) => void): void {
  for (const raw of nodes) {
    if (!raw || typeof raw !== 'object') continue;
    const n = raw as JsonBlock;
    visit(n);
    if (Array.isArray(n.content)) walkBlocks(n.content, visit);
  }
}

function collectCards(nodes: unknown[]): JsonBlock[] {
  const out: JsonBlock[] = [];
  walkBlocks(nodes, (n) => { if (n.type === 'pageBlock' && n.attrs?.['pageId']) out.push(n); });
  return out;
}

function collectCardPageIds(nodes: unknown[]): string[] {
  return collectCards(nodes).map((c) => String(c.attrs!['pageId']));
}

/** Remove sub-page cards whose page is not one of `allowed` (containers keep a paragraph). */
function dropForeignCards(nodes: unknown[], allowed: Set<string>): unknown[] {
  const out: unknown[] = [];
  for (const raw of nodes) {
    if (!raw || typeof raw !== 'object') { out.push(raw); continue; }
    const n = raw as JsonBlock;
    if (n.type === 'pageBlock' && !allowed.has(String(n.attrs?.['pageId'] ?? ''))) continue;
    if (Array.isArray(n.content)) {
      const kids = dropForeignCards(n.content, allowed);
      const needsBlock = ['column', 'callout', 'blockquote', 'detailsContent', 'tableCell', 'tableHeader', 'listItem', 'taskItem'];
      if (kids.length === 0 && n.type && needsBlock.includes(n.type)) kids.push({ type: 'paragraph' });
      out.push({ ...n, content: kids });
    } else {
      out.push(n);
    }
  }
  return out;
}

/** Ids given as an array, or as one string a model wrote in its place. */
function idList(raw: unknown): string[] {
  const all = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,]+/) : [];
  return all.map((v) => String(v).trim().replace(/^<!--\s*block:|\s*-->$|^block:/g, '').trim()).filter(Boolean);
}

const EDIT_MODES = ['update', 'append', 'prepend', 'replace'] as const;

/**
 * edit_page — change an existing canvas page from markdown.
 *
 * `update` (the default) touches only the blocks the markdown names; `append`
 * and `prepend` only add; `replace` takes the markdown as the whole page.
 * Nothing is lost by leaving it out: a block goes only when it is named
 * (pageEdit.ts has the rules and why), and the result says what changed, what
 * went and how the page stands, read back after the write.
 *
 * `notifyPageMutated` fires after the write, so the sidebar refreshes and an
 * open editor takes the change in.
 */
export function createEditPageTool(
  db: IBuiltInToolDatabase | undefined,
  notifyPageMutated?: PageMutationNotifier,
  checkpointPage?: (pageId: string) => void | Promise<void>,
  writer?: ICanvasPageWriter,
  /** `acceptedWhole`: a person looked at the whole new page and accepted it (Edit mode), so what it leaves out goes. */
  opts: { readonly acceptedWhole?: boolean } = {},
): IChatTool {
  return {
    name: 'canvas_edit_page', alwaysLoad: true,
    displaySummary: 'Edit (update) an existing canvas page from markdown.',
    description:
      'EDIT an EXISTING canvas page by UUID (does not create pages). Send only the blocks you change, each under its `<!-- block:ID -->` line from canvas_read_page; every block you leave out stays as it is. '
      + 'New text without an id line is added after the block above it. A block is deleted only through `removeBlockIds`. '
      + 'The result lists what changed, what was removed and how the page stands: check it before you answer.',
    parameters: {
      type: 'object',
      required: ['pageId'],
      properties: {
        pageId: { type: 'string', description: 'UUID of an EXISTING page (not a title). Resolve from a title via canvas_read_page or canvas_find_pages first.' },
        markdown: { type: 'string', description: 'Markdown (headings, lists, code blocks, links). Put `<!-- block:ID -->` above each block that already exists. Send a changed block whole: a list or table is ONE block, so include the rows that stay. Keep its `<!-- parallx:… -->` lines. Never write "…" or "unchanged" for text you leave out.' },
        mode: {
          type: 'string',
          enum: [...EDIT_MODES],
          description: '`update` (default): change only the blocks given. `append` / `prepend`: add at the end / start. `replace`: the markdown is the whole page, every block of it; for reordering or a full rewrite.',
        },
        removeBlockIds: { type: 'array', items: { type: 'string' }, description: 'Ids of blocks to delete, only ones the user wants gone. ["all"], with mode `replace`, clears the page first: only when the user asked for the whole page to be rewritten.' },
        shortenBlockIds: { type: 'array', items: { type: 'string' }, description: 'Ids of blocks in `markdown` that are meant to end up with fewer lines than now.' },
      },
    },
    describeCall: describeEditPage,
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
      requireDb(db);

      const pageId = String(args['pageId'] || '').trim();
      const markdown = args['markdown'] != null ? String(args['markdown']) : '';
      const mode = String(args['mode'] || 'update').toLowerCase().trim() as (typeof EDIT_MODES)[number];
      const removeAsked = idList(args['removeBlockIds']);
      const removeAll = opts.acceptedWhole === true || removeAsked.some((id) => id.toLowerCase() === 'all');
      const shortenIds = new Set(idList(args['shortenBlockIds']));

      if (!pageId) {
        return { content: 'pageId is required', isError: true };
      }
      if (!EDIT_MODES.includes(mode)) {
        return { content: `Nothing was changed. "${mode}" is not a mode. Use one of: ${EDIT_MODES.join(', ')}.`, isError: true };
      }
      if (removeAll && mode !== 'replace') {
        return { content: 'Nothing was changed. `removeBlockIds: ["all"]` works only with mode `replace`. To delete some blocks, name their ids.', isError: true };
      }
      if (!markdown.trim() && (removeAsked.length === 0 || removeAll || mode !== 'update')) {
        return { content: 'Nothing was changed: `markdown` is empty. To delete blocks, use mode `update` with their ids in `removeBlockIds`.', isError: true };
      }
      const pageWriter = writer ?? rawDbPageWriter(db!, checkpointPage);

      const page = await db!.get<{ id: string; title: string; content: string }>(
        'SELECT id, title, content FROM pages WHERE id = ?',
        [pageId],
      );
      if (!page) {
        return { content: `Page not found: ${pageId}`, isError: true };
      }

      // Read before edit: a page the session has
      // never read is edited blind. Same discipline as fs_edit_file.
      if (invocation?.sessionId && !wasResourceSeen(invocation.sessionId, pageResourceKey(page.id))) {
        return {
          content: `You have not read page "${page.title}" (${page.id}) this session. `
            + `Read it first with canvas_read_page, then retry the edit against its CURRENT content.`,
          isError: true,
        };
      }

      // Ids only where the markdown has them: an unmarked block is a new one.
      const incomingDoc = markdown.trim() ? markdownToTiptapJson(markdown, { assignBlockIds: false }) : { type: 'doc', content: [] };
      let before: DocNode[] = [];
      let notes: string[] = [];
      const build = (existingDoc: PageDocJson): PageDocJson | string => {
        const existing = (Array.isArray(existingDoc.content) ? existingDoc.content : []) as DocNode[];
        before = structuredClone(existing);
        // A card places a page in the tree: the AI keeps the page's own cards
        // but cannot point one at any other page (that would move it).
        const ownCards = new Set(collectCardPageIds(existing));
        const incoming = dropForeignCards(structuredClone(Array.isArray(incomingDoc.content) ? incomingDoc.content : []), ownCards) as DocNode[];
        keepPrivateConfig(incoming, existing); // what the read left out of the tool blocks it keeps

        let content: DocNode[];
        if (mode === 'append' || mode === 'prepend') {
          const standIn = standInIn(incoming, existing);
          if (standIn) return `Nothing was changed. The text "${standIn}" stands in for content instead of being it. Send the text to add in full.`;
          for (const b of incoming) if (b.attrs?.['id']) b.attrs = { ...b.attrs, id: undefined }; // an addition is never a block the page has
          const own = existing.length === 1 && isBlankBlock(existing[0]!) ? [] : existing;
          content = mode === 'append' ? [...own, ...incoming] : [...incoming, ...own];
        } else {
          const ask = { incoming, removeIds: new Set(removeAll ? [] : removeAsked), shortenIds };
          const plan = mode === 'update' ? planUpdate(existing, ask) : planReplace(existing, ask, removeAll);
          if ('refused' in plan) return plan.refused;
          content = plan.content;
          notes = plan.notes;
        }
        // A sub-page card IS its child page's place in the tree: one the edit
        // left out goes back at the end instead of vanishing.
        const kept = new Set(collectCardPageIds(content));
        const missing = collectCards(existing).filter((c) => !kept.has(String(c.attrs?.['pageId'] ?? '')));
        if (missing.length > 0) notes = [...notes, `${missing.length} sub-page card${missing.length === 1 ? ' was' : 's were'} put back at the end: a card is its page's place in the sidebar, and goes only when that page is moved or deleted.`];
        content = [...content, ...missing as DocNode[]];

        // Every block has an id of its own, new ones included, so the next edit can name it.
        const seen = new Set<string>();
        walkBlocks(content, (n) => { const id = n.attrs?.['id']; if (typeof id === 'string' && id) { if (seen.has(id)) n.attrs = { ...n.attrs, id: crypto.randomUUID() }; else seen.add(id); } });
        for (const b of content) if (!b.attrs?.['id']) b.attrs = { ...b.attrs, id: crypto.randomUUID() };
        if (content.length === 0) content = [{ type: 'paragraph' }];

        const finalDoc: PageDocJson = { type: 'doc', content };
        const invalid = validateBlockDoc(finalDoc as never);
        if (invalid) return `Edit refused: the result would not be a valid page (${invalid}). Nothing was changed.`;
        return finalDoc;
      };

      // Through the page writer: the user's pending typing is saved first and
      // nothing lands between reading the page and writing it. The pre-edit
      // content goes to version history first, so an edit can be undone.
      const written = await pageWriter.rewriteContent(pageId, build, { checkpointBefore: true });
      if (!written.ok) return { content: written.reason, isError: true };

      // Notify the canvas data service so the sidebar refreshes and any
      // open editor for this page reloads its content.
      try { notifyPageMutated?.(pageId, 'updated'); } catch { /* never block the tool result on notifier errors */ }

      // The editor now reflects content this session authored — keep it seen.
      if (invocation?.sessionId) {
        markResourceSeen(invocation.sessionId, pageResourceKey(page.id));
      }

      // Read back what is stored: the report is of the page, not of the intention.
      const stored = await db!.get<{ content: string }>('SELECT id, title, content FROM pages WHERE id = ?', [pageId]);
      const now = stored ? decodeCanvasContent(stored.content) as { doc?: { content?: DocNode[] }; unreadable?: boolean } : null;
      const after = now && !now.unreadable && Array.isArray(now.doc?.content) ? now.doc!.content! : written.doc.content as DocNode[];
      return { content: reportEdit(page.title, before, after, notes) };
    },
  };
}
