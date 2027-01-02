// pageTools.ts — Canvas page AI tools. Owned by the canvas tool: registered
// from canvas/main.ts activate() via canvasAITools.ts (M84 — moved out of the
// chat module so the extension that owns the data model also owns its tools).

import type {
  IChatTool,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
  IChatToolInvocationCallContext,
} from '../../../services/chatTypes.js';
import { markResourceSeen, pageResourceKey } from '../../../services/toolResourceRegistry.js';
import { sourceLabelLine } from '../../../services/sourceHandles.js';
import { formatStoredTimeForModel } from '../../../platform/storedTime.js';
import type {
  IBuiltInToolDatabase,
  CurrentPageIdGetter,
  PageMutationNotifier,
} from '../../chat/chatTypes.js';
import { extractSnippet, extractTextContent } from '../../chat/tools/builtInTools.js';
import { markdownToTiptapJson } from '../markdownImport.js';
import { tiptapJsonToMarkdown } from '../markdownExport.js';
import { decodeCanvasContent } from '../contentSchema.js';
import { countProse, countsForModel } from '../pageCounts.js';
import { validateBlockDoc, type DocNode } from './blockApi.js';
import type { CanvasTemplateApi } from '../canvasTemplates.js';
import { getAllCanvasTemplates } from '../canvasTemplates.js';
import { rawDbPageWriter, type ICanvasPageWriter, type PageDocJson } from './pageWriter.js';
import { excerpt } from './pageEdit.js';
import { findPagesTool } from './pageFindTool.js';
import { cellText, given } from './toolArgs.js';
import { describeCreatePage, describeReadPage } from './callWords.js';

export { createMovePageTool, type MovePageFn } from './pageMoveTool.js';
export { createSetPagePropertyTool } from './pagePropertyTool.js';
export { createSetPageStyleTool } from './pageStyleTool.js';

// ── Tool helpers ──

function requireDb(db: IBuiltInToolDatabase | undefined): asserts db is IBuiltInToolDatabase {
  if (!db || !db.isOpen) {
    throw new Error('Database is not available');
  }
}

// ── Tool definitions ──

/** canvas_find_pages, reading page text the way the chat does. */
export const createFindPagesTool = (db: IBuiltInToolDatabase | undefined): IChatTool => findPagesTool(db, { textOf: extractTextContent, snippet: extractSnippet });

/**
 * read_page — read a page by UUID, title, or the literal 'current'.
 *
 * Folds the former read_current_page tool: pass `pageId: 'current'` to read
 * whatever page the user has open in the editor.
 */
export function createReadPageTool(
  db: IBuiltInToolDatabase | undefined,
  getCurrentPageId?: CurrentPageIdGetter,
): IChatTool {
  return {
    name: 'canvas_read_page', alwaysLoad: true,
    displaySummary: 'Read a canvas page (body + metadata + properties).',
    description:
      'Read a canvas page: metadata, length (words, characters, reading time), properties, and the body as markdown with each top-level block after a `<!-- block:ID -->` line (the ids canvas_read_block / canvas_edit_block take). '
      + 'Blocks markdown cannot express (columns, toggle headings, colours, sub-page cards, media) appear as `<!-- parallx:… -->` comments around readable markdown: keep those lines as they are when rewriting the page, or the blocks are lost. '
      + '`pageId` accepts a UUID, a case-insensitive title, or "current" for the open page.',
    parameters: {
      type: 'object',
      required: ['pageId'],
      properties: {
        pageId: { type: 'string', description: 'Page UUID, page title (whole, or a part only one page has), or "current" for the editor page. Pass the title directly — this tool resolves it.' },
      },
    },
    describeCall: describeReadPage,
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
      requireDb(db);
      const identifier = String(args['pageId'] || '').trim();
      if (!identifier) {
        return { content: 'pageId is required', isError: true };
      }

      // Resolve the page row (full metadata, not just body).
      type PageRow = {
        id: string;
        title: string;
        content: string;
        icon: string | null;
        is_archived: number;
        created_at: string;
        updated_at: string;
      };
      const PAGE_COLS = 'id, title, content, icon, is_archived, created_at, updated_at';
      let page: PageRow | undefined | null = undefined;
      let isCurrent = false;
      let partOf = false;

      // Special form: 'current' → resolve to the active editor page.
      if (identifier.toLowerCase() === 'current') {
        const currentId = getCurrentPageId?.();
        if (!currentId) {
          return { content: 'No page is currently open in the editor.', isError: true };
        }
        page = await db!.get<PageRow>(`SELECT ${PAGE_COLS} FROM pages WHERE id = ?`, [currentId]);
        if (!page) {
          return { content: `The active editor page (${currentId}) was not found in the database.`, isError: true };
        }
        isCurrent = true;
      } else {
        // Try UUID lookup first (exact match)
        page = await db!.get<PageRow>(`SELECT ${PAGE_COLS} FROM pages WHERE id = ?`, [identifier]);

        // Then the pages with this title, or with it as part of theirs. More
        // than one is a question for the model, never a pick made for it.
        if (!page) {
          let hits = await db!.all<PageRow>(
            `SELECT ${PAGE_COLS} FROM pages WHERE is_archived = 0 AND LOWER(title) = LOWER(?) ORDER BY updated_at DESC`,
            [identifier],
          );
          if (hits.length === 0) {
            hits = await db!.all<PageRow>(
              `SELECT ${PAGE_COLS} FROM pages WHERE is_archived = 0 AND title LIKE ? ESCAPE '\\' ORDER BY updated_at DESC`,
              [`%${identifier.replace(/[\\%_]/g, '\\$&')}%`],
            );
            partOf = hits.length === 1;
          }
          if (hits.length > 1) {
            const list = hits.slice(0, 20).map((h) => `- "${h.title}" (id: ${h.id}, updated: ${formatStoredTimeForModel(h.updated_at)})`).join('\n');
            return { content: `Not read: ${hits.length} pages match "${identifier}". Call again with the id of one, or ask the user which:\n${list}${hits.length > 20 ? `\n- and ${hits.length - 20} more` : ''}`, isError: true };
          }
          page = hits[0];
        }
      }

      if (!page) {
        return { content: `Page "${identifier}" not found. Use canvas_find_pages to see available pages.`, isError: true };
      }

      // A read marks the page it resolved to as seen, with what it held: that
      // opens the tools that change it for this session.
      if (invocation?.sessionId) markResourceSeen(invocation.sessionId, pageResourceKey(page.id), { content: page.content ?? '' });

      // Folded from the former canvas_get_page tool: include block count + properties.
      // Counted from the page itself (the canvas_blocks table is never written).
      const decodedForCount = decodeCanvasContent(page.content ?? '');
      const blockCount = { cnt: decodedForCount.unreadable ? 0 : (decodedForCount.doc?.content?.length ?? 0) };

      // Properties live in databases: read this page's cell values across all
      // databases it is a member of (name + type from the database schema).
      const props = await db!.all<{
        key: string;
        value_type: string;
        value: string;
        def_type: string | null;
        db_title: string | null;
      }>(
        `SELECT dp.name as key, dp.type as value_type, ppv.value as value, dp.type as def_type, pg.title as db_title
           FROM page_property_values ppv
           JOIN database_properties dp ON dp.id = ppv.property_id AND dp.database_id = ppv.database_id
           LEFT JOIN pages pg ON pg.id = ppv.database_id
          WHERE ppv.page_id = ?`,
        [page.id],
      );

      const text = extractBlocksWithIds(page.content);
      const asDatabase = await db!.get<{ database_id: string }>('SELECT id AS database_id FROM databases WHERE id = ?', [page.id]);
      const lines: (string | null)[] = [
        `**${page.title}** (id: ${page.id})${isCurrent ? ' — currently open' : ''}`,
        sourceLabelLine(invocation?.sessionId, { key: `parallx://canvas/page/${page.id}`, location: `canvas page "${page.title}"`, title: page.title || 'Untitled', uri: `parallx://canvas/page/${page.id}`, text: text || '', document: true }),
        page.icon ? `**Icon:** ${page.icon}` : null,
        `**Created:** ${formatStoredTimeForModel(page.created_at)}`,
        `**Updated:** ${formatStoredTimeForModel(page.updated_at)}`,
        page.is_archived ? '**Archived:** Yes' : null,
        `**Blocks:** ${blockCount?.cnt ?? 0}`,
        decodedForCount.unreadable ? null : `**Length:** ${countsForModel(countProse(decodedForCount.doc))}`,
        partOf ? `No page is titled "${identifier}". This is the only one with that in its title.` : null,
        decodedForCount.unreadable ? 'The content of this page cannot be read as blocks. Below is the text found in it; the page cannot be edited.' : null,
        asDatabase?.database_id === page.id ? `**This page is a DATABASE.** Its rows are not shown here: read them with canvas_query_database (databaseId: ${page.id}).` : null,
      ];

      if (props.length > 0) {
        lines.push('', '**Database Properties:**');
        for (const prop of props) {
          const displayType = prop.def_type || prop.value_type;
          const formatted = formatPropertyValue(prop.value, displayType);
          lines.push(`- **${prop.key}** (${displayType}${prop.db_title ? `, in "${prop.db_title}"` : ''}): ${formatted}`);
        }
      }

      lines.push('', text || '(empty page)');
      return { content: lines.filter((l) => l !== null).join('\n') };
    },
  };
}

// `createGetPageTool` was folded into `createReadPageTool`. The
// merged tool returns body + metadata + custom properties in one call. For
// workspace-wide property definitions, use `canvas_list_property_definitions`.

/**
 * Render the page body as one line per TOP-LEVEL block, each prefixed with its
 * stable `[blockId]`, so the model can target a block with `canvas_edit_block`
 * / `canvas_read_block`. Falls back to flat text when the content can't be
 * parsed as a Tiptap doc.
 */
function extractBlocksWithIds(content: string): string {
  // Lossless markdown (plain text made a `replace` strip formatting, nesting and cards); `<!-- block:ID -->`
  // marks each top-level block for the block tools. What tool blocks keep for themselves is left out and
  // canvas_edit_page puts it back.
  try {
    const { doc, unreadable } = decodeCanvasContent(content) as { doc: unknown; unreadable?: boolean };
    if (unreadable) return extractTextContent(content);
    return tiptapJsonToMarkdown(doc, undefined, { withBlockIds: true, withoutPrivate: true }).trim();
  } catch {
    return extractTextContent(content);
  }
}

/** Format a JSON-stored property value for display. */
function formatPropertyValue(raw: string, _type: string): string {
  try {
    const val = JSON.parse(raw);
    if (val === null || val === undefined) { return '(empty)'; }
    if (typeof val === 'boolean') { return val ? 'Yes' : 'No'; }
    return cellText(val) || '(empty)';
  } catch {
    return raw || '(empty)';
  }
}

// ── Property tools ──

export function createListPropertyDefinitionsTool(db: IBuiltInToolDatabase | undefined): IChatTool {
  return {
    name: 'canvas_list_property_definitions',
    displaySummary: 'List databases and their property schemas.',
    description:
      'List every DATABASE in the workspace with its property schema (column names + types). ' +
      'Properties live in databases (Notion model) — pages get properties by being database members. ' +
      'Use the returned database id with canvas_query_database / canvas_add_database_row / canvas_set_page_property.',
    parameters: {
      type: 'object',
      properties: {},
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'canvas',
    async handler(_args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
      requireDb(db);

      const dbs = await db!.all<{ id: string; title: string }>(
        'SELECT d.id, p.title FROM databases d JOIN pages p ON p.id = d.id WHERE p.is_archived = 0 ORDER BY p.title',
      );
      if (dbs.length === 0) {
        return { content: 'No databases in the workspace. Create one with canvas_create_database.' };
      }
      const props = await db!.all<{ database_id: string; name: string; type: string }>(
        'SELECT database_id, name, type FROM database_properties ORDER BY sort_order',
      );
      const lines: string[] = [];
      for (const d of dbs) {
        const cols = props.filter((p) => p.database_id === d.id);
        lines.push(`- **${d.title}** (id: ${d.id}) — columns: Title${cols.length ? ', ' + cols.map((c) => `${c.name} (${c.type})`).join(', ') : ''}`);
      }
      return { content: `${dbs.length} database(s):\n\n${lines.join('\n')}` };
    },
  };
}

/**
 * canvas_list_templates — enumerate all available canvas page templates.
 *
 * Returns built-in and user templates with their id, name, description, and
 * a structural snapshot of headings. The AI uses this to decide whether a
 * template fits the user's request before calling canvas_create_page with a
 * templateId.
 */
export function createListTemplatesTool(templateApi: CanvasTemplateApi | undefined): IChatTool {
  return {
    name: 'canvas_list_templates',
    displaySummary: 'List available canvas page templates.',
    description:
      'List all available canvas page templates (built-in and user-created). ' +
      'Call this BEFORE creating a page when the user\'s request might match an existing template ' +
      '(e.g. "meeting notes", "daily journal", "project plan"). ' +
      'Each entry has an `id` to pass as `templateId` to `canvas_create_page`, a `name`, `description`, ' +
      'and a structural `snapshot` listing the template\'s key sections. ' +
      'If no template fits the request, create a blank page with `canvas_create_page` (omit `templateId`).',
    parameters: { type: 'object', properties: {} },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'canvas',
    async handler(_args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
      if (!templateApi) {
        return { content: 'Template API unavailable.', isError: true };
      }
      const templates = await getAllCanvasTemplates(templateApi);
      if (templates.length === 0) {
        return { content: 'No templates available.' };
      }
      const builtins = templates.filter((t) => t.source === 'builtin');
      const userTpls = templates.filter((t) => t.source === 'user');
      const lines: string[] = [];
      if (builtins.length > 0) {
        lines.push('**Built-in templates:**');
        for (const t of builtins) {
          const snap = t.snapshot ? ` | ${t.snapshot}` : '';
          lines.push(`- \`${t.id}\` — ${t.name}: ${t.description}${snap}`);
        }
      }
      if (userTpls.length > 0) {
        lines.push('**User templates:**');
        for (const t of userTpls) {
          const snap = t.snapshot ? ` | ${t.snapshot}` : '';
          lines.push(`- \`${t.id}\` — ${t.name}: ${t.description}${snap}`);
        }
      } else {
        lines.push('*No user templates saved yet.*');
      }
      return { content: lines.join('\n') };
    },
  };
}

/** Streams an already-known markdown body into the open editor block-by-block
 *  (the live-typing effect). Returns true when it streamed + committed; false →
 *  the caller must write the body to the DB itself. Implemented in main.ts. */
export type StreamPageBodyFn = (pageId: string, markdown: string, waitMs?: number) => Promise<boolean>;

/** Layout defaults applied to AI-created pages (backed by registry settings;
 *  see CANVAS_AI_PAGE_*_KEY). Both default ON in production. */
export interface NewPageLayoutDefaults {
  readonly fullWidth: boolean;
  readonly smallText: boolean;
}

/** Registry setting keys for AI-created-page layout defaults. Registered in
 *  chat/main.ts (the settings bootstrap); kept as plain literals there to avoid
 *  a chat→canvas import cycle — keep both in sync. */
export const CANVAS_AI_PAGE_FULL_WIDTH_KEY = 'canvas.aiPages.fullWidth';
export const CANVAS_AI_PAGE_SMALL_TEXT_KEY = 'canvas.aiPages.smallText';

/** Pages made in this run of the app, by the call that made them. */
const pagesMade = new Map<string, string>();

/** The titles of the sub-page cards in some blocks. */
function cardTitles(nodes: readonly DocNode[]): string[] {
  return nodes.flatMap((n) => [...(n.type === 'pageBlock' && n.attrs?.['pageId'] ? [String(n.attrs['title'] ?? 'Untitled')] : []), ...cardTitles(n.content ?? [])]);
}

export function createCreatePageTool(
  db: IBuiltInToolDatabase | undefined,
  notifyPageMutated?: PageMutationNotifier,
  templateApi?: CanvasTemplateApi,
  createChildPage?: (parentId: string, title: string) => Promise<string>,
  streamPageBody?: StreamPageBodyFn,
  getNewPageDefaults?: () => NewPageLayoutDefaults,
  writer?: ICanvasPageWriter,
): IChatTool {
  return {
    name: 'canvas_create_page', alwaysLoad: true,
    displaySummary: 'Create a NEW canvas page (blank or from template).',
    description:
      'CREATE a NEW canvas page (only when it does not yet exist; edits go to `canvas_edit_page`). '
      + 'Returns the new id — reuse it for all follow-ups. '
      + 'Give the text in `markdown`, or a `templateId` (from `canvas_list_templates`) for a template\'s structure, not both.',
    parameters: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', description: 'Page title.' },
        parentId: { type: 'string', description: 'Optional UUID of an EXISTING page to nest the new page under. Creates a proper SUB-PAGE: the parent page gets a sub-page card and the sidebar nests it. Omit for a top-level page.' },
        templateId: { type: 'string', description: 'Template id from `canvas_list_templates`. Seeds the new page with that template\'s structure. Not together with `markdown`.' },
        markdown: { type: 'string', description: 'Markdown body.' },
        content: { type: 'string', description: 'Another name for `markdown`.' },
        icon: { type: 'string', description: 'Icon emoji.' },
      },
    },
    describeCall: describeCreatePage,
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
      requireDb(db);
      const title = String(args['title'] || '').trim();
      if (!title) {
        return { content: 'Title is required', isError: true };
      }

      const pageWriter = writer ?? rawDbPageWriter(db!);
      // M85 Slice C — the creator authored this page's content: mark it seen
      // so follow-up edits in the same session aren't blocked.
      const markSeen = (pageId: string) => {
        if (invocation?.sessionId) markResourceSeen(invocation.sessionId, pageResourceKey(pageId));
      };
      const icon = args['icon'] ? String(args['icon']) : null;
      const templateId = given(args['templateId']) ? String(args['templateId']).trim() : '';
      const refuse = (content: string): IToolResult => ({ content, isError: true });
      for (const key of ['markdown', 'content']) {
        if (given(args[key]) && typeof args[key] !== 'string') return refuse(`Page not created: \`${key}\` must be one markdown text, not ${Array.isArray(args[key]) ? 'a list' : `a ${typeof args[key]}`}.`);
      }
      if (given(args['markdown']) && given(args['content']) && args['markdown'] !== args['content']) return refuse('Page not created: `markdown` and `content` are the same thing and hold different text. Send all of it in `markdown`.');
      const markdown = given(args['markdown']) ? String(args['markdown']) : given(args['content']) ? String(args['content']) : '';
      if (templateId && markdown) return refuse('Page not created: a template brings its own content, and the call also has text. Create it from the template, then fill it with canvas_edit_page; or leave out `templateId`.');
      if (templateId && !templateApi) return refuse('Page not created: templates are unavailable. Leave out `templateId` and send the page in `markdown`.');

      // The same call again (a retry, or a model that lost its place) makes no second page.
      const parentKey = given(args['parentId']) ? String(args['parentId']).trim() : '';
      const madeKey = invocation?.sessionId ? JSON.stringify([invocation.sessionId, title, parentKey, templateId, markdown]) : null;
      const madeBefore = madeKey ? pagesMade.get(madeKey) : undefined;
      if (madeBefore && await db!.get<{ id: string }>('SELECT id FROM pages WHERE id = ? AND is_archived = 0', [madeBefore])) {
        return { content: `Page "${title}" (id: ${madeBefore}) was already created by the same call in this chat. No second page was made. Use that id to edit it.` };
      }
      const made = (id: string): void => { if (madeKey) { if (pagesMade.size >= 200) pagesMade.delete(pagesMade.keys().next().value!); pagesMade.set(madeKey, id); } };
      const twin = await db!.get<{ id: string; title: string }>('SELECT id, title FROM pages WHERE is_archived = 0 AND LOWER(title) = LOWER(?) LIMIT 1', [title]);
      const twinNote = twin && twin.title?.toLowerCase() === title.toLowerCase() ? ` There was already a page titled "${twin.title}" (id: ${twin.id}): the user now has two. If they meant that one, tell them.` : '';
      /** How the new page reads, from what is stored. */
      const standing = async (id: string): Promise<string> => {
        const row = await db!.get<{ content: string }>('SELECT content FROM pages WHERE id = ?', [id]);
        const now = decodeCanvasContent(row?.content ?? '') as { doc?: { content?: DocNode[] }; unreadable?: boolean };
        const stored = now.unreadable || !row?.content ? [] : now.doc?.content ?? [];
        if (stored.length === 0) return twinNote;
        const map = stored.slice(0, 12).map((b, i) => `${i + 1}. ${excerpt(b)}`).join('\n');
        return `${twinNote}\n\nThe page now, ${stored.length} block${stored.length === 1 ? '' : 's'}:\n${map}${stored.length > 12 ? `\n(and ${stored.length - 12} more)` : ''}`;
      };

      // Layout defaults for AI-created pages (registry-backed; default ON in
      // production, off when unwired e.g. in tests).
      const layout = getNewPageDefaults?.() ?? { fullWidth: false, smallText: false };

      let doc: PageDocJson;
      let fromTemplate = false;

      if (templateId && templateApi) {
        // Resolve template by id and seed doc from its structure.
        const templates = await getAllCanvasTemplates(templateApi);
        const tpl = templates.find((t) => t.id === templateId);
        if (!tpl) {
          return {
            content: `Template "${templateId}" not found. Call \`canvas_list_templates\` to see available template ids.`,
            isError: true,
          };
        }
        const built = tpl.buildDoc();
        doc = (built && typeof built === 'object' && (built as any).type === 'doc' && Array.isArray((built as any).content))
          ? built as PageDocJson
          : { type: 'doc', content: [{ type: 'paragraph' }] };
        fromTemplate = true;
      } else {
        // Blank or markdown-seeded page.
        if (markdown) {
          doc = markdownToTiptapJson(markdown) as PageDocJson;
          if (!doc.content || doc.content.length === 0) {
            doc = { type: 'doc', content: [{ type: 'paragraph' }] };
          }
          // A card is its page's place in the sidebar: the text of another page
          // carries that page's cards, and they stay there.
          const cards = cardTitles(doc.content as DocNode[]);
          if (cards.length > 0) return refuse(`Page not created: the markdown holds the sub-page card of ${cards.map((c) => `"${c}"`).join(', ')}, which has its place on another page. Leave those \`parallx\` lines out.`);
        } else {
          doc = { type: 'doc', content: [{ type: 'paragraph' }] };
        }
      }

      const invalid = validateBlockDoc(doc as never);
      if (invalid) {
        return { content: `Page not created: the content would not be a valid page (${invalid}).`, isError: true };
      }

      // Sub-page path: parentId present → atomic create (page row + the
      // pageBlock card on the parent in ONE transaction, via the data
      // service), then fill in the body/icon with a follow-up update.
      const parentId = parentKey;
      if (parentId) {
        if (!createChildPage) {
          return { content: 'Sub-page creation is unavailable (no canvas data service).', isError: true };
        }
        const parentRow = await db!.get<{ id: string }>('SELECT id FROM pages WHERE id = ?', [parentId]);
        if (!parentRow) {
          return { content: `Parent page not found: ${parentId}. Pass an existing page UUID (resolve titles via canvas_find_pages).`, isError: true };
        }
        const parentDb = await db!.get<{ database_id: string }>('SELECT id AS database_id FROM databases WHERE id = ?', [parentId]);
        if (parentDb?.database_id === parentId) return refuse('Page not created: that parent is a database. Add a row to it with canvas_add_database_row; the row is a page.');
        let childId: string;
        try { childId = await createChildPage(parentId, title); }
        catch (err) { return { content: `Sub-page creation failed: ${err instanceof Error ? err.message : String(err)}`, isError: true }; }
        markSeen(childId);
        made(childId);
        await pageWriter.setStyle(childId, { icon, fullWidth: layout.fullWidth, smallText: layout.smallText });
        const written = await pageWriter.rewriteContent(childId, () => doc);
        if (!written.ok) return { content: `Sub-page "${title}" (id: ${childId}) was created, but its body was not written: ${written.reason}`, isError: true };
        try { notifyPageMutated?.(childId, 'updated'); } catch { /* non-fatal */ }
        const subBlockCount = doc.content.length;
        return { content: `Created sub-page "${title}" (id: ${childId}) under ${parentId} with ${subBlockCount} block${subBlockCount === 1 ? '' : 's'} — the parent page got its sub-page card.${await standing(childId)}` };
      }

      // Streaming create: a plain markdown body (no template) and a stream fn →
      // insert an EMPTY page, open it, and TYPE the body in live. Falls back to
      // a normal write if the page can't be opened/streamed.
      if (streamPageBody && markdown) {
        const id = await pageWriter.createPage({
          title, icon, doc: { type: 'doc', content: [{ type: 'paragraph' }] },
          fullWidth: layout.fullWidth, smallText: layout.smallText,
        });
        markSeen(id);
        made(id);
        try { notifyPageMutated?.(id, 'created'); } catch { /* opens the blank page + refreshes the sidebar */ }
        const streamed = await streamPageBody(id, markdown, 2500);
        if (!streamed) {
          const written = await pageWriter.rewriteContent(id, () => doc);
          if (!written.ok) return { content: `Page "${title}" (id: ${id}) was created, but its body was not written: ${written.reason}`, isError: true };
          try { notifyPageMutated?.(id, 'updated'); } catch { /* non-fatal */ }
        }
        const blocks = doc.content.length;
        return { content: `Created page "${title}" (id: ${id}) — ${streamed ? 'streamed live into the editor' : 'written'} (${blocks} block${blocks === 1 ? '' : 's'}).${await standing(id)}` };
      }

      const id = await pageWriter.createPage({
        title, icon, doc, fullWidth: layout.fullWidth, smallText: layout.smallText,
      });
      markSeen(id);
      made(id);

      // Notify the canvas data service so the sidebar (and other listeners)
      // refresh promptly and the new page opens.
      try { notifyPageMutated?.(id, 'created'); } catch { /* never block the tool result on notifier errors */ }

      const blockCount = doc.content.length;
      const source = fromTemplate ? `from template "${templateId}"` : markdown ? 'with your text,' : 'blank,';
      return { content: `Created page "${title}" (id: ${id}) ${source} with ${blockCount} block${blockCount === 1 ? '' : 's'}.${await standing(id)}` };
    },
  };
}

