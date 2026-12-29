// pageStyleTool.ts — canvas_set_page_style: a page's icon, cover, font, width and text size
//
// Only the fields given change. An empty value leaves its field as it is;
// taking an icon, cover or font off is asked for by name, in `clear`.

import type { IChatTool, IToolResult, ICancellationToken, ToolPermissionLevel } from '../../../services/chatTypes.js';
import type { IBuiltInToolDatabase, PageMutationNotifier } from '../../chat/chatTypes.js';
import { listFonts, getFont } from '../config/fontRegistry.js';
import { rawDbPageWriter, type ICanvasPageWriter, type PageStyleFields } from './pageWriter.js';
import { given, readFlag, readNames, readObject, unknownKeys } from './toolArgs.js';

// ── Cover-image path resolution (for canvas_set_page_style) ──
//
// The canvas pane renders `pages.cover_url` via `background-image: url(...)`,
// which means the CSP forbids `file://` and relative paths don't resolve
// the way a model would expect. To make `coverUrl` ergonomic for both AI
// and user input, the tool accepts THREE shapes and normalises to one of
// two storable forms:
//
//   pass-through (stored verbatim):
//     - http://… / https://…           → web URL
//     - data:image/…                    → already a data URL
//     - linear-gradient(…) / radial-…   → gradient
//
//   resolved to a data: URL before storing:
//     - workspace-relative path (e.g. "Skills/CoverImages/foo.png")
//     - absolute filesystem path / `file://` URL
//
// The data-URL conversion uses the renderer-side `window.parallxElectron.fs.readFile`
// IPC. Workspace-relative paths are joined against the workspace root that
// `registerBuiltInTools` already threads through the tool factory.

const _COVER_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']);
const _COVER_MAX_BASE64 = Math.floor(5 * 1024 * 1024 * 1.37); // ~5 MB raw image

function _coverExtToMime(ext: string): string {
  const e = ext.toLowerCase();
  if (e === 'jpg' || e === 'jpeg') return 'image/jpeg';
  if (e === 'svg') return 'image/svg+xml';
  return `image/${e}`;
}

function _coverIsPassthrough(v: string): boolean {
  return /^(?:https?:|data:|linear-gradient|radial-gradient)/i.test(v);
}

function _coverAbsoluteCandidate(v: string): string | null {
  // file:// URL — strip prefix, decode percent-escapes.
  if (v.startsWith('file:///')) {
    try {
      let p = decodeURIComponent(v.slice(8));
      if (!/^[a-zA-Z]:/.test(p) && !p.startsWith('/')) p = '/' + p;
      return p;
    } catch {
      return null;
    }
  }
  if (v.startsWith('file://')) {
    try { return decodeURIComponent(v.slice(7)); } catch { return null; }
  }
  // Drive letter (Windows) or POSIX absolute.
  if (/^[a-zA-Z]:[\\/]/.test(v) || v.startsWith('/') || v.startsWith('\\')) {
    return v;
  }
  return null;
}

function _joinWorkspacePath(workspaceRoot: string, relative: string): string {
  const sep = workspaceRoot.includes('\\') && !workspaceRoot.includes('/') ? '\\' : '/';
  const trimmedRoot = workspaceRoot.replace(/[\\/]+$/, '');
  const cleanedRel = relative.replace(/^\.\/+/, '').replace(/^[\\/]+/, '');
  return `${trimmedRoot}${sep}${cleanedRel.replace(/\\/g, sep).replace(/\//g, sep)}`;
}

/**
 * Resolve `rawCoverUrl` into a value safe to store in `pages.cover_url`.
 * Returns either the original string (for http/data/gradient values) or
 * a `data:image/...;base64,...` URL (for local paths). Surfaces errors
 * with messages aimed at the model so it can retry with a better path.
 */
async function _resolveCoverUrlForStorage(
  rawCoverUrl: string,
  workspaceRoot: string | undefined,
): Promise<{ value: string | null; error?: string }> {
  const v = rawCoverUrl.trim();
  // Pass-through forms.
  if (_coverIsPassthrough(v)) return { value: v };

  // Determine absolute path to read.
  const absoluteCandidate = _coverAbsoluteCandidate(v);
  let absolutePath: string;
  if (absoluteCandidate !== null) {
    absolutePath = absoluteCandidate;
  } else if (workspaceRoot) {
    absolutePath = _joinWorkspacePath(workspaceRoot, v);
  } else {
    return { value: null, error: `Cannot resolve "${v}" — no workspace root available. Provide an http(s):// URL, a data: URL, or open a workspace first.` };
  }

  // Validate extension before reading so an obviously-wrong path fails fast.
  const ext = absolutePath.split('.').pop()?.toLowerCase() || '';
  if (!_COVER_IMAGE_EXTS.has(ext)) {
    return { value: null, error: `"${v}" does not look like an image (need ${[..._COVER_IMAGE_EXTS].join('/')}).` };
  }

  // Read via the renderer-side electron IPC. This is the same path the
  // canvas pane's drag-drop / upload menus use; centralised in
  // src/built-in/canvas/menus/imagePathResolver.ts but re-implemented
  // here to keep the chat tool from importing across extensions.
  const electron = (globalThis as { window?: { parallxElectron?: { fs?: { readFile?: (p: string, encoding: string) => Promise<{ encoding?: string; content?: string; error?: { message?: string; code?: string } }> } } } })
    .window?.parallxElectron;
  const readFile = electron?.fs?.readFile;
  if (!readFile) {
    return { value: null, error: 'Local file reads unavailable in this build — use an http(s):// or data: URL instead.' };
  }

  try {
    const result = await readFile(absolutePath, 'base64');
    if (result?.error) {
      const msg = typeof result.error === 'string'
        ? result.error
        : (result.error?.message || result.error?.code || 'unknown error');
      return { value: null, error: `Could not read "${v}" (resolved to ${absolutePath}): ${msg}` };
    }
    if (!result?.content) {
      return { value: null, error: `"${v}" is empty or unreadable.` };
    }
    if (result.encoding !== 'base64') {
      return { value: null, error: `"${v}" did not return as a binary image.` };
    }
    if (result.content.length > _COVER_MAX_BASE64) {
      return { value: null, error: `"${v}" is too large to inline as a cover (max 5 MB).` };
    }
    return { value: `data:${_coverExtToMime(ext)};base64,${result.content}` };
  } catch (err) {
    return { value: null, error: `Cover read failed: ${(err as Error)?.message ?? 'unknown error'}` };
  }
}

const STYLE_FIELDS = ['icon', 'coverUrl', 'fontFamily', 'fullWidth', 'smallText'] as const;
const CLEARABLE = ['icon', 'coverUrl', 'fontFamily'];

interface StyleRow { id: string; title: string; icon?: string | null; cover_url?: string | null; font_family?: string | null; full_width?: number | null; small_text?: number | null }

/** Each field of a page's look, in words short enough to read back. */
function looks(row: StyleRow): Record<(typeof STYLE_FIELDS)[number], string> {
  const cover = row.cover_url ?? '';
  return {
    icon: row.icon || 'none',
    coverUrl: !cover ? 'none' : cover.startsWith('data:') ? 'an image kept in the page' : cover.length > 120 ? `${cover.slice(0, 119)}…` : cover,
    fontFamily: row.font_family || 'default',
    fullWidth: row.full_width ? 'on' : 'off',
    smallText: row.small_text ? 'on' : 'off',
  };
}

export function createSetPageStyleTool(
  db: IBuiltInToolDatabase | undefined,
  notifyPageMutated?: PageMutationNotifier,
  workspaceRoot?: string,
  writer?: ICanvasPageWriter,
): IChatTool {
  return {
    name: 'canvas_set_page_style',
    displaySummary: 'Update a canvas page\'s style (icon, cover, font, width).',
    description:
      'Update a canvas page display settings (icon, cover, font, full-width, small-text); omit unchanged fields. '
      + 'coverUrl: http(s):// or data:image/… stored as-is; a workspace-relative path (forward slashes, no ./ or ..) is read off disk. '
      + 'Extensions png/jpg/jpeg/gif/webp/svg/bmp/avif, max 5 MB. To take an icon, cover or font off, name it in `clear`.',
    parameters: {
      type: 'object',
      required: ['pageId'],
      properties: {
        pageId: { type: 'string', description: 'Page UUID (not a title). If you only have a title, call canvas_read_page or canvas_find_pages first to resolve.' },
        style: {
          type: 'object',
          description: 'Style fields to update (omit fields you do not want to change)',
          properties: {
            icon: { type: 'string', description: 'Emoji icon' },
            coverUrl: { type: 'string', description: 'Cover: http(s):// URL, data: URL, or workspace-relative path (e.g. "Skills/CoverImages/foo.png").' },
            fontFamily: { type: 'string', description: 'Body font id from the canvas font registry (built-ins: default, serif, mono, system, verdana, trebuchet, cambria, times, garamond, courier, casual; or a user-uploaded custom font id).' },
            fullWidth: { type: 'boolean', description: 'Use the full canvas width' },
            smallText: { type: 'boolean', description: 'Render the page in a smaller text size' },
          },
        },
        clear: { type: 'array', items: { type: 'string', enum: CLEARABLE }, description: 'Fields to take off the page: icon, coverUrl, fontFamily.' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
      if (!db || !db.isOpen) throw new Error('Database is not available');
      const refuse = (content: string): IToolResult => ({ content, isError: true });
      const pageId = String(args['pageId'] || '').trim();
      if (!pageId) return refuse('pageId is required');
      const pageWriter = writer ?? rawDbPageWriter(db);
      const asked = readObject(args['style'], 'style', '{"icon": "📘", "fullWidth": true}');
      if ('error' in asked) return refuse(`Nothing was changed. ${asked.error}`);
      const clear = readNames(args['clear'], 'clear');
      if ('error' in clear) return refuse(`Nothing was changed. ${clear.error}`);
      if (args['style'] === undefined && clear.value.length === 0) return refuse('style object is required');
      const style = asked.value ?? {};
      const strange = unknownKeys(style, STYLE_FIELDS);
      if (strange.length > 0) return refuse(`Nothing was changed. \`style\` has no field ${strange.map((k) => `"${k}"`).join(', ')}. Its fields: ${STYLE_FIELDS.join(', ')}.`);
      const notClearable = clear.value.filter((f) => !CLEARABLE.includes(f));
      if (notClearable.length > 0) return refuse(`Nothing was changed. \`clear\` takes ${CLEARABLE.join(', ')}, not ${notClearable.join(', ')}. fullWidth and smallText are set to false in \`style\`.`);
      const both = clear.value.filter((f) => given(style[f]));
      if (both.length > 0) return refuse(`Nothing was changed. ${both.join(', ')} is both set in \`style\` and named in \`clear\`. Say one or the other.`);

      const read = () => db.get<StyleRow>('SELECT id, title, icon, cover_url, font_family, full_width, small_text FROM pages WHERE id = ?', [pageId]);
      const page = await read();
      if (!page) return refuse(`Page not found: ${pageId}`);

      const next: PageStyleFields = {};
      if (given(style['icon'])) next.icon = String(style['icon']).trim();
      if (given(style['coverUrl'])) {
        const resolved = await _resolveCoverUrlForStorage(String(style['coverUrl']), workspaceRoot);
        if (resolved.error) return refuse(resolved.error);
        next.coverUrl = resolved.value;
      }
      if (given(style['fontFamily'])) {
        const v = String(style['fontFamily']);
        // Any registered font id (built-in or custom). getFont falls back to the
        // default font, so an id that does not come back is unknown.
        if (getFont(v).id !== v) return refuse(`Invalid fontFamily: ${v}. Known font ids: ${listFonts().map((f) => f.id).join(', ')}.`);
        next.fontFamily = v;
      }
      for (const field of ['fullWidth', 'smallText'] as const) {
        const flag = readFlag(style[field], field);
        if ('error' in flag) return refuse(`Nothing was changed. ${flag.error}`);
        if (flag.value !== undefined) next[field] = flag.value;
      }
      if (clear.value.includes('icon')) next.icon = null;
      if (clear.value.includes('coverUrl')) next.coverUrl = null;
      if (clear.value.includes('fontFamily')) next.fontFamily = 'default';

      const fields = Object.keys(next) as (typeof STYLE_FIELDS)[number][];
      if (fields.length === 0) {
        return refuse(`No style fields provided. Specify at least one of: ${STYLE_FIELDS.join(', ')}. An empty value leaves a field as it is; to take one off, name it in \`clear\`.`);
      }

      // Through the page writer: the data service's write queue, revision
      // tracking and change events (sidebar, open editor chrome).
      if (!(await pageWriter.setStyle(pageId, next))) return refuse(`Page not found: ${pageId}`);
      try { notifyPageMutated?.(pageId, 'updated'); } catch { /* never block the tool result on notifier errors */ }

      const was = looks(page);
      const is = looks((await read()) ?? page);
      return { content: `Updated page "${page.title}" style. ${fields.map((f) => (was[f] === is[f] && f !== 'coverUrl' ? `${f} was already ${is[f]}` : `${f}: ${was[f]} is now ${is[f]}`)).join('; ')}. Its other settings are as they were.` };
    },
  };
}
