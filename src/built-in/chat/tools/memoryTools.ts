import { appDayKey, appTime } from '../../../services/localTime.js';
import { readLesson, stampLesson } from '../../../services/lessonProvenance.js';
import { MEMORY_ARCHIVE_FILE, archivedLessonCount, dropFromArchive, makeRoomInIndex, recordLessonUse, restoreToIndex, oneMemoryChangeAtATime, type WithMemorySideFiles } from '../../../services/memoryIndexArchive.js';
import { answering, dayArg, flagArg, oneOfArg, textArg, wordsArg } from './toolArgs.js';
import { bigLoss, bulletList, filledLines, itemsGone, standInLine, standInRefusal } from './contentLoss.js';
import type {
  IChatTool,
  IChatToolInvocationCallContext,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
} from '../../../services/chatTypes.js';
import type {
  IBuiltInToolFileSystem,
  IBuiltInToolCanonicalMemorySearch,
  IBuiltInToolWorkspaceMemory,
} from '../chatTypes.js';

const MEMORY_ROOT = '.parallx/memory';
const DURABLE_MEMORY_PATH = `${MEMORY_ROOT}/MEMORY.md`;

/**
 * bounded curation caps for agent-writable memory files.
 *
 * Both files are in the prompt on every turn, so both are bounded, each by the
 * user's setting (memory.userCapChars, memory.indexCapChars). Bounds are enforced *before* the write — a write that would exceed
 * the cap returns an error with the current file contents so the agent must
 * choose what to consolidate or remove. Daily files are unbounded because they
 * are append-only logs, not a curated surface.
 */
/** The USER.md cap when the user's setting is not available. */
export const DEFAULT_USER_CAP_CHARS = 6_000;
/** The MEMORY.md index cap when the user's setting is not available. */
export const DEFAULT_INDEX_CAP_CHARS = 20_000;

function indexCap(workspaceMemory: IBuiltInToolWorkspaceMemory | undefined): number {
  return setCap(workspaceMemory?.getIndexCapChars?.(), DEFAULT_INDEX_CAP_CHARS);
}

function setCap(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
}

/** The user's day (the app's Time Zone): daily memory files are named by it. */
function formatDate(date: Date): string {
  return appDayKey(date);
}

/** The daily log of a day (today when none is given; `date` is a checked YYYY-MM-DD). */
function dailyLog(date = formatDate(new Date())): { path: string; date: string } {
  return { path: `${MEMORY_ROOT}/${date}.md`, date };
}

function formatSearchResults(results: Array<{ sourceId: string; contextPrefix: string; text: string; score: number }>): string {
  return results.map((result, index) => {
    const layer = result.sourceId === DURABLE_MEMORY_PATH ? 'Durable' : result.sourceId === `${MEMORY_ROOT}/${MEMORY_ARCHIVE_FILE}` ? 'Archived' : 'Daily';
    const source = result.contextPrefix || result.sourceId;
    return [
      `[${index + 1}] ${layer} Memory`,
      `Path: ${result.sourceId}`,
      `Source: ${source}`,
      `Score: ${result.score.toFixed(3)}`,
      result.text,
    ].join('\n');
  }).join('\n\n---\n\n');
}

/**
 * `memory_read` — read a canonical workspace-memory file.
 *
 * Reads are routed through `IBuiltInToolWorkspaceMemory` when available so the
 * tool sees the same scaffold/normalization as `memory_write`. The raw
 * `IBuiltInToolFileSystem` is kept as a fallback for legacy callers that
 * activate the tool before `WorkspaceMemoryService` is bound (and for unit
 * tests that exercise the read path without the full service surface).
 *
 * `name=<slug>` reads `.parallx/memory/lessons/<slug>.md` and
 * requires `workspaceMemory` (lessons live behind the service, not the raw fs).
 */
export function createMemoryGetTool(
  fs: IBuiltInToolFileSystem | undefined,
  workspaceMemory?: IBuiltInToolWorkspaceMemory & WithMemorySideFiles,
): IChatTool {
  return {
    name: 'memory_read',
    alwaysLoad: true,
    displaySummary: 'Read canonical workspace memory.',
    description:
      'Reads from `.parallx/memory/`. Three modes: ' +
      '(1) default / `layer=durable` — the MEMORY.md INDEX of lesson pointers; ' +
      '(2) `layer=daily` (+ optional `date=YYYY-MM-DD`) — a date-stamped log; ' +
      '(3) `name=<slug>` — the body of a specific lesson at `lessons/<slug>.md` ' +
      '(typically used after scanning the MEMORY.md index and finding a relevant slug). ' +
      'Use when the user references prior context, asks what you remember, or you need to look up a stored fact. ' +
      'For semantic search across all memory layers by topic, use `memory_search` instead.',
    parameters: {
      type: 'object',
      properties: {
        layer: { type: 'string', enum: ['durable', 'daily'], description: 'durable (default) for the MEMORY.md index, daily for a date-stamped log.' },
        date: { type: 'string', description: 'YYYY-MM-DD, defaults to today. Only applies when layer="daily".' },
        name: { type: 'string', description: 'Lesson slug (kebab-case). When provided, reads `.parallx/memory/lessons/<slug>.md` and ignores `layer`/`date`.' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'memory',
    handler: answering(async (args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> => {
      // ── Lesson read by slug ──
      const rawName = wordsArg(args, 'name') ?? '';
      if (rawName) {
        if (!workspaceMemory) {
          return { content: 'Lesson files are not available — no workspace folder is open.', isError: true };
        }
        const slugError = validateLessonSlug(rawName);
        if (slugError) {
          return { content: slugError, isError: true };
        }
        const content = await workspaceMemory.readLessonFile(rawName);
        if (!content.trim()) {
          return { content: `No lesson found at lessons/${rawName}.md.` };
        }
        await recordLessonUse(workspaceMemory.sideFiles, rawName, Date.now());
        return { content: `Lesson from lessons/${rawName}.md:\n\n${content}` };
      }

      const date = dayArg(args, 'date');
      // A date names a daily log, whether or not the layer is given with it.
      const layer = oneOfArg(args, 'layer', ['durable', 'daily']) ?? (date ? 'daily' : 'durable');
      if (layer === 'durable') {
        if (workspaceMemory) {
          const content = await workspaceMemory.readDurableMemory();
          if (!content.trim()) {
            return { content: `No durable memory file exists yet at ${DURABLE_MEMORY_PATH}.` };
          }
          const archived = await archivedLessonCount(workspaceMemory.sideFiles);
          const note = archived ? `\n\n(${archived} older lesson${archived === 1 ? ' is' : 's are'} in ${MEMORY_ARCHIVE_FILE}, moved there word for word when the index was full: memory_search finds them, and memory_write file=lesson action=restore puts one back.)` : '';
          return { content: `Durable memory from ${DURABLE_MEMORY_PATH}:\n\n${content}${note}` };
        }
        if (!fs) {
          return { content: 'Memory files are not available — no workspace folder is open.', isError: true };
        }
        if (!(await fs.exists(DURABLE_MEMORY_PATH))) {
          return { content: `No durable memory file exists yet at ${DURABLE_MEMORY_PATH}.` };
        }
        const result = await fs.readFileContent(DURABLE_MEMORY_PATH);
        return { content: `Durable memory from ${DURABLE_MEMORY_PATH}:\n\n${result.content}` };
      }

      const resolved = dailyLog(date);
      if (workspaceMemory) {
        const dateObj = parseDateString(resolved.date);
        const content = await workspaceMemory.readDailyMemory(dateObj);
        if (!content.trim()) {
          return { content: `No daily memory recorded for ${resolved.date} at ${resolved.path}.` };
        }
        return { content: `Daily memory from ${resolved.path}:\n\n${content}` };
      }
      if (!fs) {
        return { content: 'Memory files are not available — no workspace folder is open.', isError: true };
      }
      if (!(await fs.exists(resolved.path))) {
        return { content: `No daily memory recorded for ${resolved.date} at ${resolved.path}.` };
      }
      const result = await fs.readFileContent(resolved.path);
      return { content: `Daily memory from ${resolved.path}:\n\n${result.content}` };
    }),
  };
}

export function createMemorySearchTool(memorySearch: IBuiltInToolCanonicalMemorySearch | undefined): IChatTool {
  return {
    name: 'memory_search',
    alwaysLoad: true,
    displaySummary: 'Semantic search over workspace memory.',
    description:
      'Semantic (embedding) search across the workspace canonical memory in `.parallx/memory/` ' +
      '(both the durable MEMORY.md and all daily logs). ' +
      'Use when looking for stored facts by topic rather than by date/layer — e.g. "what do we know about X", ' +
      '"have we discussed Y before". ' +
      'For reading a specific memory layer directly use `memory_read`.',
    parameters: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string', description: 'Natural-language query describing the topic to recall.' },
        layer: { type: 'string', enum: ['all', 'durable', 'daily'], description: 'Restrict search to one layer. Defaults to all.' },
        date: { type: 'string', description: 'YYYY-MM-DD: only that day\'s log. Not given: every day.' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'memory',
    handler: answering(async (args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> => {
      if (!memorySearch) {
        return { content: 'Memory search is not available — the retrieval service has not been initialized.', isError: true };
      }
      if (!memorySearch.isReady()) {
        return { content: 'Memory search is not available yet — canonical memory indexing is still in progress. Please try again shortly.' };
      }

      const query = wordsArg(args, 'query');
      if (!query) {
        return { content: 'Search query is empty.', isError: true };
      }

      const date = dayArg(args, 'date');
      const layer = oneOfArg(args, 'layer', ['all', 'durable', 'daily']) ?? (date ? 'daily' : 'all');
      if (date && layer !== 'daily') return { content: `\`date\` picks a daily log, so it goes with layer "daily", not "${layer}".`, isError: true };

      const filtered = await memorySearch.search(query, { layer, date });
      const where = date ? ` in the daily log of ${date}` : layer === 'all' ? '' : ` in the ${layer} memory`;

      if (filtered.length === 0) {
        return { content: `No canonical memory results found for "${query}"${where}.` };
      }

      return {
        content: `Found ${filtered.length} canonical memory result(s)${where}:\n\n${formatSearchResults(filtered)}`,
      };
    }),
  };
}

// ─── memory_write ─────────────────────────────────────

type MemoryEditFile = 'USER' | 'MEMORY' | 'daily' | 'lesson';
type MemoryEditAction = 'add' | 'replace' | 'remove' | 'restore';

function isMemoryEditFile(value: unknown): value is MemoryEditFile {
  return value === 'USER' || value === 'MEMORY' || value === 'daily' || value === 'lesson';
}

// ── M81 Phase 8 — lesson slug + description validation ──────────────────────

const LESSON_SLUG_MAX_CHARS = 40;
const LESSON_SLUG_REGEX = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Validate a lesson slug. Returns an error string on failure, undefined on
 * success. Kebab-case only — must start with a lowercase letter or digit and
 * may contain lowercase letters, digits, and hyphens. Bounded at 40 chars so
 * the index lines stay scannable.
 */
function validateLessonSlug(slug: string): string | undefined {
  if (!slug) {
    return '`slug` is required for file=lesson.';
  }
  if (slug.length > LESSON_SLUG_MAX_CHARS) {
    return `\`slug\` must be ≤${LESSON_SLUG_MAX_CHARS} chars (got ${slug.length}).`;
  }
  if (!LESSON_SLUG_REGEX.test(slug)) {
    return '`slug` must be kebab-case: lowercase letters, digits, and hyphens; must start with a letter or digit.';
  }
  return undefined;
}

/**
 * Parse a YYYY-MM-DD date string into a local-time Date so the round trip
 * through `WorkspaceMemoryService.getDailyMemoryRelativePath` (which uses
 * local-time accessors) is stable regardless of the user's timezone.
 */
function parseDateString(date: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) {
    return new Date();
  }
  return new Date(appTime(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** Capitalize-first-word version of a kebab slug — mirrors `humanizeSlug` in WorkspaceMemoryService. */
function humanizeSlug(slug: string): string {
  const trimmed = slug.trim();
  if (!trimmed) { return ''; }
  const words = trimmed.replace(/[_\s]+/g, '-').split('-').filter((p) => p.length > 0);
  if (words.length === 0) { return ''; }
  const [first, ...rest] = words;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(' ');
}

/**
 * Project what the MEMORY.md INDEX content length will be after `addMemoryIndexEntry`
 * writes `slug` with `description`. Mirrors the service's compose logic exactly:
 *   - If slug is already present in the index, the existing line is replaced in-place.
 *   - Otherwise, a new line is appended after stripping trailing blank lines,
 *     with a single `\n` separator and a trailing `\n`.
 * Returns the projected total length in chars.
 */
function projectIndexLengthAfterAdd(
  currentIndex: string,
  parsed: Array<{ slug: string; description: string; path: string }>,
  slug: string,
  description: string,
): number {
  const title = humanizeSlug(slug);
  const newLine = `- [${title}](lessons/${slug}.md) — ${description.replace(/\s+/g, ' ').trim()}`;

  const memoryIndexHeader = [
    '# Memory Index',
    '',
    'Long-term lessons. Each line points to a lesson file with the full',
    'body. Bounded — when the index is full the agent removes an old entry',
    'before adding a new one.',
    '',
  ].join('\n');

  const base = currentIndex.includes('# Memory Index') ? currentIndex : memoryIndexHeader;
  const replaced = parsed.some((entry) => entry.slug === slug);

  if (replaced) {
    // Same number of lines, different content. Compute by substituting.
    const lines = base.split('\n');
    const nextLines = lines.map((line) => {
      const m = line.trimEnd().match(/^- \[([^\]]+)\]\(lessons\/([^)]+)\.md\)\s+—\s+(.+)$/);
      if (m && m[2] === slug) {
        return newLine;
      }
      return line;
    });
    return nextLines.join('\n').length;
  }

  // Append path mirrors the service: trim trailing newlines, add `\n<newLine>\n`.
  const trimmedBase = base.replace(/\n+$/, '');
  return `${trimmedBase}\n${newLine}\n`.length;
}

/** What to tell the model when lines were moved to make room. */
function movedNote(moved: readonly string[] | null): string {
  if (!moved || moved.length === 0) return '';
  return ` The index was full, so the least-used ${moved.length === 1 ? 'line' : `${moved.length} lines`} moved, word for word, to ${MEMORY_ARCHIVE_FILE}: ${moved.join(', ')}. memory_search still finds ${moved.length === 1 ? 'it' : 'them'}; action=restore puts one back.`;
}

function isMemoryEditAction(value: unknown): value is MemoryEditAction {
  return value === 'add' || value === 'replace' || value === 'remove' || value === 'restore';
}

/**
 * "Body-edit" files — the subset of `MemoryEditFile` the substring-edit path
 * handles. `lesson` is a separate code path that addresses files by slug, so
 * it is intentionally excluded here.
 */
type MemoryEditBodyFile = 'USER' | 'MEMORY' | 'daily';

function fileCap(file: MemoryEditBodyFile, workspaceMemory: IBuiltInToolWorkspaceMemory | undefined): number | null {
  if (file === 'USER') { return setCap(workspaceMemory?.getUserCapChars?.(), DEFAULT_USER_CAP_CHARS); }
  if (file === 'MEMORY') { return indexCap(workspaceMemory); }
  return null; // daily is unbounded — it's an append-only log
}

function filePath(workspaceMemory: IBuiltInToolWorkspaceMemory, file: MemoryEditBodyFile, date?: Date): string {
  if (file === 'USER') { return workspaceMemory.getUserFileRelativePath(); }
  if (file === 'MEMORY') { return workspaceMemory.getDurableMemoryRelativePath(); }
  return workspaceMemory.getDailyMemoryRelativePath(date);
}

async function readFileContent(workspaceMemory: IBuiltInToolWorkspaceMemory, file: MemoryEditBodyFile, date?: Date): Promise<string> {
  if (file === 'USER') { return await workspaceMemory.readUserFile(); }
  if (file === 'MEMORY') { return await workspaceMemory.readDurableMemory(); }
  return await workspaceMemory.readDailyMemory(date);
}

/**
 * Strip the `# YYYY-MM-DD` header off a daily file's full content so the body
 * can be passed to `writeDailyMemory` (which re-applies the header). For
 * USER.md and MEMORY.md this returns the content as-is.
 */
function stripDailyHeader(content: string): string {
  const headerMatch = content.match(/^# \d{4}-\d{2}-\d{2}\n+/);
  return headerMatch ? content.slice(headerMatch[0].length).trim() : content.trim();
}

async function writeFileContent(workspaceMemory: IBuiltInToolWorkspaceMemory, file: MemoryEditBodyFile, content: string, date?: Date): Promise<void> {
  if (file === 'USER') {
    await workspaceMemory.writeUserFile(content);
    return;
  }
  if (file === 'MEMORY') {
    await workspaceMemory.writeDurableMemory(content);
    return;
  }
  // daily — strip the date header (writeDailyMemory re-applies it) so callers
  // can pass a full re-derived file body without duplicating the front matter.
  await workspaceMemory.writeDailyMemory(stripDailyHeader(content), date);
}

/**
 * Render a full file dump for the "bounded write rejected" path so the agent
 * can decide what to consolidate or remove. Matches Hermes's error-on-full
 * protocol — the model gets enough context to make a good consolidation.
 */
function formatBoundedRejection(file: MemoryEditBodyFile, current: string, cap: number, addedChars: number): string {
  const projected = current.length + addedChars;
  return [
    `Cannot add — ${file}.md would reach ${projected}/${cap} chars after this write.`,
    '',
    'Current contents:',
    '',
    current.length > 0 ? current : '(file is empty)',
    '',
    `Use action='replace' or action='remove' to free space before adding, ` +
      `or shorten the entry. The cap is a curation discipline: the file is meant ` +
      `to hold only the most durable, generally-applicable facts.`,
  ].join('\n');
}

/**
 * memory_write — single tool the agent uses to mutate workspace memory.
 *
 * Design:
 *   - Three files: USER (identity), MEMORY (durable facts), daily (date log).
 *   - Three actions: add (append), replace (substring match), remove.
 *   - Bounded files (USER, MEMORY) enforce char caps before writing; daily is
 *     unbounded since it is an append-only history surface.
 *   - On bound exceeded, the tool returns the current file contents so the
 *     agent can choose what to consolidate. Mirrors Hermes's `memory` tool.
 *
 * Cohesion: routes every write through `IBuiltInToolWorkspaceMemory`, which is
 * a thin accessor around `WorkspaceMemoryService` — the same service that owns
 * MEMORY.md, USER.md, and daily files. No parallel write path; SQLite-side
 * caches (concepts, conversation summaries) continue to flow through the
 * separate auto-extraction pipeline being wired in Phase 3.
 */
export function createMemoryEditTool(
  workspaceMemory: (IBuiltInToolWorkspaceMemory & WithMemorySideFiles) | undefined,
): IChatTool {
  return {
    name: 'memory_write',
    displaySummary: 'Add, replace, or remove an entry in workspace memory.',
    // HARNESS.md §3.1 — teaching lives ONCE, in the system prompt's
    // "## Memory" section (buildMemorySection): file semantics, when to
    // write, cap discipline, read-first. This description carries only the
    // mechanical contract the schema can't express. It was 4K chars of
    // duplicate prose re-billed on every request.
    description:
      'Mutate canonical workspace memory (see the Memory section for when and where). ' +
      'Targets: `file=USER` | `MEMORY` | `daily` | `lesson`. ' +
      'For `file=lesson`: `slug` (kebab-case, ≤40 chars) is required; `description` required on add: one sentence saying when the lesson applies, so it is opened then (the full rule goes in `entry`); `entry` is the body. ' +
      'Actions: `add` appends (lesson: new file + index line); `replace` swaps `entry` for `target` (lesson: rewrites body); ' +
      '`remove` deletes `target` (lesson: archives file + drops index line); `restore` (lesson only) puts an archived lesson back in the index. ' +
      'A full index makes room by itself: adding a lesson moves the least-used lines, word for word, to the archive that `memory_search` reads. USER.md over its cap is refused, with its contents, so you can consolidate first. ' +
      '(For your own soft, decaying beliefs use `mind_remember` instead.)',
    parameters: {
      type: 'object',
      required: ['file', 'action'],
      properties: {
        file: {
          type: 'string',
          enum: ['USER', 'MEMORY', 'daily', 'lesson'],
          description: 'Which memory file to edit. USER = user identity, MEMORY = durable workspace memory (index of lessons), daily = date-stamped log, lesson = a topic file under .parallx/memory/lessons/. Never write, to any file, a fact the user asked you not to record, nor the fact that they asked.',
        },
        action: {
          type: 'string',
          enum: ['add', 'replace', 'remove', 'restore'],
          description: 'restore (file=lesson only) puts an archived lesson\'s line back in the index; add appends `entry` (or for lesson: creates a new lesson file + index entry); replace substitutes `entry` for `target` (or for lesson: rewrites the body); remove deletes `target` (or for lesson: archives the file + drops the index entry).',
        },
        entry: {
          type: 'string',
          description: 'The new content to add or substitute. Required for add and replace (including lesson add/replace, where it is the lesson body). Markdown preferred — use ## / ### headers and bullet lists to match the file\'s existing structure.',
        },
        target: {
          type: 'string',
          description: 'For replace and remove on USER / MEMORY / daily files: the exact text to change, long enough to be there only once. Ignored for file=lesson (lessons are addressed by slug).',
        },
        date: {
          type: 'string',
          description: 'YYYY-MM-DD. Only applies when file=daily. Defaults to today.',
        },
        allow_shrink: {
          type: 'boolean',
          description: 'With action=replace on file=lesson: true when much of the lesson is meant to go. Without it that is refused, with what would go.',
        },
        slug: {
          type: 'string',
          description: 'Lesson slug (kebab-case identifier, ≤40 chars, matches /^[a-z0-9][a-z0-9-]*$/). Required for any action when file=lesson.',
        },
        description: {
          type: 'string',
          description: 'One sentence saying when this lesson applies, shown in the MEMORY.md index and kept as written; the full rule goes in `entry`. Required for action=add on file=lesson; optional for action=replace (when supplied, the index entry description is also updated).',
        },
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'memory',
    // One memory write at a time: each reads a file, changes it and writes it back.
    handler: answering((args, token, invocation) => oneMemoryChangeAtATime(() => write(args, token, invocation))),
  };

  async function write(args: Record<string, unknown>, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> {
      if (!workspaceMemory) {
        return { content: 'memory_write is not available — no workspace folder is open.', isError: true };
      }

      const file = args['file'];
      if (!isMemoryEditFile(file)) {
        return { content: "Invalid `file` — must be 'USER', 'MEMORY', 'daily', or 'lesson'.", isError: true };
      }

      const action = args['action'];
      if (!isMemoryEditAction(action)) {
        return { content: "Invalid `action` — must be 'add', 'replace', 'remove', or (for a lesson) 'restore'.", isError: true };
      }

      if (action === 'restore' && file !== 'lesson') {
        return { content: "action='restore' is for file='lesson' only: it puts an archived lesson's line back in the index.", isError: true };
      }

      const entry = textArg(args, 'entry') ?? '';
      const target = textArg(args, 'target') ?? '';
      const day = file === 'daily' ? dayArg(args, 'date') : undefined;
      const date = day ? parseDateString(day) : undefined;

      // ── file=lesson branch ──
      if (file === 'lesson') {
        const slug = wordsArg(args, 'slug') ?? '';
        const slugError = validateLessonSlug(slug);
        if (slugError) {
          return { content: slugError, isError: true };
        }
        const descriptionRaw = wordsArg(args, 'description') ?? '';

        if (action === 'add') {
          if (!entry.trim()) {
            return { content: '`entry` (lesson body) is required for action=add on file=lesson.', isError: true };
          }
          if (!descriptionRaw) {
            return { content: '`description` is required for action=add on file=lesson: one sentence saying when this lesson applies, shown in the MEMORY.md index.', isError: true };
          }

          const written = await workspaceMemory.readLessonFile(slug);
          if (written.trim()) {
            return { content: `There is already a lesson \`${slug}\`. Nothing was changed. To change it use action=replace with its whole new text; for another lesson use another slug; if its line is in the archive, action=restore puts it back in the index. It says:\n\n${written}`, isError: true };
          }

          // INDEX cap check — bounds the *number* of lessons, not their bodies.
          const currentIndex = await workspaceMemory.readDurableMemory();
          const parsed = await workspaceMemory.parseMemoryIndex();
          const projectedLength = projectIndexLengthAfterAdd(currentIndex, parsed, slug, descriptionRaw);
          const cap = indexCap(workspaceMemory);
          // A full index makes room: its least-used lines move, word for word, to the archive. Nothing is merged or deleted.
          const moved = projectedLength > cap && workspaceMemory.sideFiles
            ? await makeRoomInIndex(workspaceMemory, workspaceMemory.sideFiles, cap, projectedLength, slug)
            : null;
          if (projectedLength > cap && moved === null) {
            const indexEntries = parsed.length > 0
              ? parsed.map((e) => `- ${e.slug} — ${e.description}`).join('\n')
              : '(index is empty)';
            return {
              content: [
                `Cannot add — MEMORY.md INDEX would reach ${projectedLength}/${cap} chars after this write. ` +
                  'The cap bounds the number of lessons, not their bodies.',
                '',
                'Current index entries:',
                '',
                indexEntries,
                '',
                "Use action='remove' to free an entry before adding.",
              ].join('\n'),
              isError: true,
            };
          }

          // Every lesson records the chat and day it came from (lessonProvenance.ts).
          await workspaceMemory.writeLessonFile(slug, stampLesson(entry, invocation?.sessionId));
          await workspaceMemory.addMemoryIndexEntry(slug, descriptionRaw);
          await dropFromArchive(workspaceMemory.sideFiles, slug); // written again: its line is in the index, not in both
          await recordLessonUse(workspaceMemory.sideFiles, slug, Date.now(), true);
          return { content: `Added lesson \`${slug}\` to MEMORY.md index and wrote lessons/${slug}.md.${movedNote(moved)}` };
        }

        if (action === 'replace') {
          if (!entry.trim()) {
            return { content: '`entry` (new lesson body) is required for action=replace on file=lesson.', isError: true };
          }
          const existing = await workspaceMemory.readLessonFile(slug);
          if (!existing.trim()) {
            return { content: `Lesson ${slug} doesn't exist. Use action=add instead.`, isError: true };
          }
          const standIn = standInLine(existing, entry);
          if (standIn) return { content: standInRefusal(standIn), isError: true };
          const body = readLesson(existing).body;
          const loss = flagArg(args, 'allow_shrink') === true ? null : bigLoss(filledLines(body), filledLines(entry));
          if (loss) {
            return { content: `Nothing was changed. \`entry\` takes the place of the whole lesson, and these lines of it would be lost:\n${bulletList(loss)}\nSend the whole lesson with your change in it, or allow_shrink: true if they are meant to go.`, isError: true };
          }
          const gone = itemsGone(filledLines(body), filledLines(entry));
          const what = gone.length ? ` Lines no longer in it as they were:\n${bulletList(gone, 8)}` : ' Every line it had is still there.';
          await workspaceMemory.writeLessonFile(slug, stampLesson(entry, invocation?.sessionId, existing));
          await recordLessonUse(workspaceMemory.sideFiles, slug, Date.now(), true);
          if (descriptionRaw) {
            // The new description is a new line: it goes in the index as an added one does (room made for it), and the old line, archived or not, gives way.
            const cap = indexCap(workspaceMemory);
            const projected = projectIndexLengthAfterAdd(await workspaceMemory.readDurableMemory(), await workspaceMemory.parseMemoryIndex(), slug, descriptionRaw);
            const moved = projected > cap && workspaceMemory.sideFiles ? await makeRoomInIndex(workspaceMemory, workspaceMemory.sideFiles, cap, projected, slug) : null;
            if (projected > cap && moved === null) return { content: `Replaced lessons/${slug}.md. Its index description was left as it was: the new one does not fit the index.` };
            await workspaceMemory.addMemoryIndexEntry(slug, descriptionRaw);
            await dropFromArchive(workspaceMemory.sideFiles, slug);
            return { content: `Replaced lessons/${slug}.md and updated index description.${movedNote(moved)}${what}` };
          }
          return { content: `Replaced lessons/${slug}.md.${what}` };
        }

        if (action === 'restore') {
          if (!workspaceMemory.sideFiles) return { content: 'The memory archive is not available.', isError: true };
          const back = await restoreToIndex(workspaceMemory, workspaceMemory.sideFiles, indexCap(workspaceMemory), slug);
          if (back === 'missing') return { content: `Lesson ${slug} is not in ${MEMORY_ARCHIVE_FILE}.`, isError: true };
          if (back === 'in-index') return { content: `Lesson ${slug} already has a line in the MEMORY.md index; the archived one was left where it is.`, isError: true };
          if (back === 'no-room') return { content: `Lesson ${slug} cannot go back: its line alone is longer than the index may be.`, isError: true };
          await recordLessonUse(workspaceMemory.sideFiles, slug, Date.now(), true);
          return { content: `Restored lesson \`${slug}\` to the MEMORY.md index, as it was written.${movedNote(back.moved)}` };
        }

        // action === 'remove'
        const inArchive = await dropFromArchive(workspaceMemory.sideFiles, slug);
        const archived = await workspaceMemory.archiveLessonFile(slug);
        const parsedBefore = await workspaceMemory.parseMemoryIndex();
        const hadIndexEntry = parsedBefore.some((e) => e.slug === slug);
        await workspaceMemory.removeMemoryIndexEntry(slug);
        if (!archived && !hadIndexEntry && !inArchive) {
          return { content: `Lesson ${slug} not found.`, isError: true };
        }
        const did = [
          archived ? `archived to _archive/lessons/${slug}.md` : 'it had no lesson file, so there is no archived copy',
          hadIndexEntry ? 'index entry removed' : inArchive ? `its line in ${MEMORY_ARCHIVE_FILE} removed` : 'it had no index entry',
        ];
        return { content: `Removed lesson ${slug} (${did.join(', ')}).` };
      }

      const path = filePath(workspaceMemory, file, date);

      if (action === 'add') {
        if (!entry.trim()) {
          return { content: '`entry` is required and cannot be empty for action=add.', isError: true };
        }

        const has = await readFileContent(workspaceMemory, file, date);
        if (`\n${has.replace(/\r/g, '')}\n`.includes(`\n${entry.replace(/\r/g, '').trim()}\n`)) {
          return { content: `${path} already says exactly this. Nothing was added.` };
        }

        if (file === 'daily') {
          await workspaceMemory.appendDailyMemory(entry, date);
          return { content: `Appended to ${path}.` };
        }

        const current = has;
        const cap = fileCap(file, workspaceMemory);
        if (cap !== null) {
          // Account for the "\n\n" separator the append will introduce when the
          // file already has content.
          const separatorChars = current.trim().length > 0 ? 2 : 0;
          const projected = current.length + separatorChars + entry.length;
          if (projected > cap) {
            return {
              content: formatBoundedRejection(file, current, cap, separatorChars + entry.length),
              isError: true,
            };
          }
        }

        const next = current.trim().length > 0
          ? `${current.trimEnd()}\n\n${entry.trim()}\n`
          : `${entry.trim()}\n`;
        await writeFileContent(workspaceMemory, file, next, date);
        return { content: `Added entry to ${path}.` };
      }

      // replace and remove both require target and operate on existing content
      if (!target.trim()) {
        return { content: `\`target\` is required for action=${action}.`, isError: true };
      }

      const current = await readFileContent(workspaceMemory, file, date);
      const matchIdx = current.indexOf(target);
      if (matchIdx < 0) {
        return {
          content: `Could not find target in ${path}. The substring you provided does not match any text in the file.`,
          isError: true,
        };
      }

      // The first of several would be a guess at which one is meant.
      const again = current.indexOf(target, matchIdx + 1);
      if (again >= 0) {
        const lineOf = (at: number): string => current.slice(current.lastIndexOf('\n', at - 1) + 1, (current.indexOf('\n', at) + 1 || current.length + 1) - 1);
        return { content: `\`target\` is in ${path} more than once. Nothing was changed. Send more of the text around the one you mean. Two of them:\n- ${lineOf(matchIdx)}\n- ${lineOf(again)}`, isError: true };
      }

      let next: string;
      if (action === 'replace') {
        if (!entry.trim()) {
          return { content: '`entry` is required for action=replace.', isError: true };
        }
        next = current.slice(0, matchIdx) + entry + current.slice(matchIdx + target.length);
      } else {
        // remove
        next = current.slice(0, matchIdx) + current.slice(matchIdx + target.length);
      }

      // Bound check on result. Replace can grow the file; remove always shrinks
      // it so it's safe — but we still guard for symmetry.
      const cap = fileCap(file, workspaceMemory);
      if (cap !== null && next.length > cap) {
        return {
          content: formatBoundedRejection(file, current, cap, next.length - current.length),
          isError: true,
        };
      }

      await writeFileContent(workspaceMemory, file, next, date);
      const lines = next.split('\n');
      const at = next.slice(0, matchIdx).split('\n').length - 1;
      const till = at + (action === 'replace' ? entry.split('\n').length : 1);
      const around = lines.slice(Math.max(0, at - 1), till + 1).join('\n').trim();
      return {
        content: `${action === 'replace' ? 'Replaced target in' : 'Removed target from'} ${path}. It was:\n${bulletList(target.split('\n').filter((l) => l.trim()))}\nThat part now reads:\n${around || '(nothing)'}`,
      };
  }
}
