// databaseTools.ts — AI tools over the Notion-style database system.
//
//   canvas_create_database   — create a database (optionally nested) with a schema
//   canvas_add_database_row  — add a row with property values (by property name)
//   canvas_query_database    — filtered/sorted rows as a markdown table (read-only)
//
// All operate through DatabaseDataService, so events fire and any open
// database editor updates live.

import type {
  IChatTool,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
} from '../../../services/chatTypes.js';
import type { IDisposable } from '../../../platform/lifecycle.js';
import type { IDatabaseService } from '../../../services/serviceTypes.js';
import type { CompanionService } from '../../../services/companion/companionService.js';
import type { DatabaseDataService } from '../database/databaseDataService.js';
import type { FilterOp, IFilterRule, ISortRule } from '../database/databaseTypes.js';
import { TITLE_KEY } from '../database/databaseTypes.js';
import { applyFilter, applySort } from '../database/databaseViewModel.js';
import { isComputedType, type PropertyType } from '../properties/propertyTypes.js';
import { PROPERTY_TYPE_META, defaultConfigFor } from '../properties/propertyTypeMeta.js';
import { withDerivedValues } from '../database/rowCompute.js';
import { loadRelatedDatabases, relationConfig } from '../database/relations.js';
import { rollupValue } from '../database/rollups.js';
import { FormulaError, formulaValue } from '../database/formula.js';

const VALID_TYPES: PropertyType[] = PROPERTY_TYPE_META.filter((m) => !isComputedType(m.type) && m.type !== 'relation').map((m) => m.type);
const VALID_OPS: FilterOp[] = ['equals', 'not_equals', 'contains', 'is_empty', 'is_not_empty', 'greater_than', 'less_than'];

export function createDatabaseTools(db: DatabaseDataService): IChatTool[] {
  return [
    {
      name: 'canvas_create_database',
      displaySummary: 'Create a Notion-style database.',
      description:
      'CREATE a database. Optionally nest via `parentId`; `properties` defines its columns (a database made without any starts with a Status select). Add rows with `canvas_add_database_row`.',
      parameters: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string', description: 'Database title.' },
          parentId: { type: 'string', description: 'Optional UUID of an existing page to nest the database under.' },
          properties: {
            type: 'array',
            description: 'Additional columns. Each: {name, type, options?}. Types: text, number, checkbox, date, datetime, tags, select, status, url, email, phone, files, unique_id. options (for select/tags): array of option names.',
            items: {
              type: 'object',
              required: ['name', 'type'],
              properties: {
                name: { type: 'string' },
                type: { type: 'string', enum: VALID_TYPES },
                options: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
      requiresConfirmation: true,
      permissionLevel: 'requires-approval' as ToolPermissionLevel,
      category: 'canvas',
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const title = String(args['title'] ?? '').trim();
        if (!title) return { content: 'title is required', isError: true };
        const parentId = typeof args['parentId'] === 'string' && args['parentId'].trim() ? (args['parentId'] as string).trim() : undefined;
        const extra = Array.isArray(args['properties']) ? (args['properties'] as { name?: unknown; type?: unknown; options?: unknown }[]) : [];
        // A caller that names its columns gets exactly those; only a bare database starts with a Tags column.
        const info = await db.createDatabase({ title, parentId, seedDefaults: extra.length === 0 });
        const added: string[] = [];
        for (const p of extra) {
          const name = String(p?.name ?? '').trim();
          const type = String(p?.type ?? '') as PropertyType;
          if (!name || !VALID_TYPES.includes(type)) continue;
          const colors = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'red', 'brown', 'gray'];
          const config = (type === 'select' || type === 'tags') && Array.isArray(p.options)
            ? { options: (p.options as unknown[]).map((o, i) => ({ value: String(o), color: colors[i % colors.length] })) }
            : defaultConfigFor(type);
          await db.addProperty(info.id, name, type, config);
          added.push(name);
        }
        return {
          content: `Created database "${title}" (id: ${info.id})${parentId ? ` under ${parentId}` : ''} with columns: ${added.length ? added.join(', ') : 'Status'}. Add rows with canvas_add_database_row.`,
        };
      },
    },
    {
      name: 'canvas_add_database_row',
      displaySummary: 'Add a row to a database.',
      description:
      'ADD a row to a database (by UUID). Pass `values` keyed by property NAME; select/tags values should match existing options (stored as-is otherwise).',
      parameters: {
        type: 'object',
        required: ['databaseId', 'title'],
        properties: {
          databaseId: { type: 'string', description: 'UUID of the database.' },
          title: { type: 'string', description: 'Row title (the page title).' },
          values: { type: 'object', description: 'Cell values keyed by property NAME, e.g. {"Status": "Done", "Estimate": 5}. Formats: date = "YYYY-MM-DD"; datetime = "YYYY-MM-DDTHH:mm" (user\'s local time, no "Z"); checkbox = boolean; tags = array of strings.' },
        },
      },
      requiresConfirmation: true,
      permissionLevel: 'requires-approval' as ToolPermissionLevel,
      category: 'canvas',
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const databaseId = String(args['databaseId'] ?? '').trim();
        const title = String(args['title'] ?? '').trim();
        if (!databaseId || !title) return { content: 'databaseId and title are required', isError: true };
        const info = await db.getDatabase(databaseId);
        if (!info) return { content: `Database not found: ${databaseId}`, isError: true };
        const props = await db.listProperties(databaseId);
        const row = await db.addRow(databaseId, title);
        const set: string[] = [];
        const unknown: string[] = [];
        const refused: string[] = [];
        const values = (args['values'] && typeof args['values'] === 'object') ? (args['values'] as Record<string, unknown>) : {};
        for (const [name, value] of Object.entries(values)) {
          const prop = props.find((p) => p.name.toLowerCase() === name.toLowerCase());
          if (!prop) { unknown.push(name); continue; }
          try {
            await db.setCellValue(databaseId, row.pageId, prop.id, value);
            set.push(prop.name);
          } catch (err) {
            refused.push(err instanceof Error ? err.message : String(err));
          }
        }
        const parts = [`Added row "${title}" (page id: ${row.pageId}) to "${info.title}"${set.length ? ` with ${set.join(', ')}` : ''}.`];
        if (unknown.length) parts.push(`Unknown properties skipped: ${unknown.join(', ')}.`);
        if (refused.length) parts.push(`Values not set: ${refused.join(' ')}`);
        return { content: parts.join(' ') };
      },
    },
    {
      name: 'canvas_add_page_to_database',
      displaySummary: 'Make a database the home of an existing page.',
      description:
      'Set an EXISTING page HOME database — the page becomes a row, the schema becomes its properties, sidebar position kept. Fails (naming the current home) if it already has one. For fresh row pages use `canvas_add_database_row`.',
      parameters: {
        type: 'object',
        required: ['databaseId', 'pageId'],
        properties: {
          databaseId: { type: 'string', description: 'UUID of the database.' },
          pageId: { type: 'string', description: 'UUID of the existing page to add.' },
        },
      },
      requiresConfirmation: true,
      permissionLevel: 'requires-approval' as ToolPermissionLevel,
      category: 'canvas',
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const databaseId = String(args['databaseId'] ?? '').trim();
        const pageId = String(args['pageId'] ?? '').trim();
        if (!databaseId || !pageId) return { content: 'databaseId and pageId are required', isError: true };
        const info = await db.getDatabase(databaseId);
        if (!info) return { content: `Database not found: ${databaseId}`, isError: true };
        try {
          await db.addExistingPageAsRow(databaseId, pageId);
        } catch (err) {
          return { content: err instanceof Error ? err.message : String(err), isError: true };
        }
        return { content: `"${info.title}" is now the home database of page ${pageId} (its schema is the page's properties). Tree position unchanged.` };
      },
    },
    {
      name: 'canvas_query_database',
      displaySummary: 'Query a database (filter/sort rows).',
      description:
      'READ database rows as a markdown table. Optional `filter` (property NAME or "title"; ops per the Canvas section) and `sort` {property, dir}.',
      parameters: {
        type: 'object',
        required: ['databaseId'],
        properties: {
          databaseId: { type: 'string', description: 'UUID of the database.' },
          filter: {
            type: 'array',
            items: {
              type: 'object',
              required: ['property', 'op'],
              properties: {
                property: { type: 'string', description: 'Property NAME, or "title".' },
                op: { type: 'string', enum: VALID_OPS },
                value: { description: 'Comparison value (omit for is_empty/is_not_empty).' },
              },
            },
          },
          sort: {
            type: 'object',
            properties: {
              property: { type: 'string', description: 'Property NAME, or "title".' },
              dir: { type: 'string', enum: ['asc', 'desc'] },
            },
          },
        },
      },
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      category: 'canvas',
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const databaseId = String(args['databaseId'] ?? '').trim();
        const info = await db.getDatabase(databaseId);
        if (!info) return { content: `Database not found: ${databaseId}`, isError: true };
        const props = await db.listProperties(databaseId);
        const byName = (name: string): string =>
          name.toLowerCase() === 'title' || name.toLowerCase() === 'name'
            ? TITLE_KEY
            : (props.find((p) => p.name.toLowerCase() === name.toLowerCase())?.id ?? name);

        const related = await loadRelatedDatabases(db, props);
        let rows = withDerivedValues(await db.listRows(databaseId), props, {
          relation: (prop, ids) => { const t = related.get(relationConfig(prop).databaseId); return ids.map((id) => ({ id, title: t?.rows.get(id)?.title ?? 'Untitled', icon: null })); },
          rollup: (prop, _row, values) => rollupValue(prop, values, props, related),
          formula: (prop, row, values) => formulaValue(String(prop.config['expression'] ?? ''), (name) => {
            if (name.toLowerCase() === 'name') return row.title;
            const p = props.find((x) => x.name.toLowerCase() === name.toLowerCase());
            if (!p) throw new FormulaError(`No property named "${name}"`);
            return values[p.id];
          }),
        });
        if (Array.isArray(args['filter'])) {
          const rules: IFilterRule[] = (args['filter'] as { property?: unknown; op?: unknown; value?: unknown }[])
            .filter((f) => f && typeof f.property === 'string' && VALID_OPS.includes(f.op as FilterOp))
            .map((f) => ({ propertyId: byName(f.property as string), op: f.op as FilterOp, value: f.value }));
          rows = applyFilter(rows, { conjunction: 'and', rules }, (id) => props.find((p) => p.id === id)?.type);
        }
        const sortArg = args['sort'] as { property?: unknown; dir?: unknown } | undefined;
        if (sortArg && typeof sortArg.property === 'string') {
          const rule: ISortRule = { propertyId: byName(sortArg.property), dir: sortArg.dir === 'desc' ? 'desc' : 'asc' };
          rows = applySort(rows, [rule]);
        }

        const header = ['Title', ...props.map((p) => p.name), 'pageId'];
        const lines = [
          `Database "${info.title}" (id: ${info.id}) — ${rows.length} row(s):`,
          `| ${header.join(' | ')} |`,
          `| ${header.map(() => '---').join(' | ')} |`,
        ];
        for (const r of rows.slice(0, 100)) {
          const cells = [r.title, ...props.map((p) => {
            const v = r.values[p.id];
            return v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : String(v);
          }), r.pageId];
          lines.push(`| ${cells.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
        }
        if (rows.length > 100) lines.push(`… ${rows.length - 100} more rows truncated.`);
        return { content: lines.join('\n') };
      },
    },
  ];
}

// ── How the app tells that a row was added ──────────────────────────────────
//
// The companion holds expectations and asks whoever owns the outcome to
// check it. Canvas owns databases, so canvas registers this check: it is met
// when a row of the named database was made at or after the period began. A
// row from before does not count, and the model's word is not read.

export const ROW_ADDED_CHECK = 'canvas.databaseRowAdded';

export function registerRowAddedCheck(companion: CompanionService, db: IDatabaseService, saves?: Parameters<typeof createPageSettle>[0]): IDisposable {
  const pages = saves ? createPageSettle(saves) : undefined;
  const settle = pages ? companion.undo.registerSettle(() => pages.settle()) : undefined;
  const check = companion.registerCheck(ROW_ADDED_CHECK, async (spec, period) => {
    const databaseId = typeof spec['databaseId'] === 'string' ? spec['databaseId'].trim() : '';
    if (!databaseId) return { met: false, detail: 'The check names no database to look in.' };
    const database = await db.get<{ title: string | null }>(
      'SELECT p.title AS title FROM databases d LEFT JOIN pages p ON p.id = d.id WHERE d.id = ?',
      [databaseId],
    );
    if (!database) return { met: false, detail: `The database to look in is not there (${databaseId}).` };
    const since = Math.floor(period.start / 1000);
    const row = await db.get<{ n: number; title: string | null }>(
      `SELECT COUNT(*) AS n, MAX(p.title) AS title
         FROM database_pages dp JOIN pages p ON p.id = dp.page_id
        WHERE dp.database_id = ?
          AND CAST(strftime('%s', dp.created_at) AS INTEGER) >= ?
          AND CAST(strftime('%s', p.created_at) AS INTEGER) >= ?`,
      [databaseId, since, since],
    );
    const name = database.title?.trim() || 'the database';
    const when = new Date(period.start).toLocaleString();
    const n = Number(row?.n ?? 0);
    if (n > 0) {
      const what = `${n === 1 ? 'A row was' : `${n} rows were`} added to ${name} since ${when}`;
      return { met: true, detail: n === 1 && row?.title ? `${what}: "${row.title}"` : `${what}.` };
    }
    return { met: false, detail: `No row has been added to ${name} since ${when}.` };
  });
  return { dispose: () => { check.dispose(); settle?.dispose(); pages?.dispose(); } };
}

// ── A page's save, finished before a call's changes are counted ──────────────
// The editor saves a page a moment after it is written into. For a call that
// wrote a page, that save is part of what the call did: it has to land before
// the companion closes its note of the call's changes, or the save would read
// as a change made since, and the call could not be taken back.

/** How long without a page being written counts as the editor being done. */
const QUIET_MS = 350;
/** A page written longer ago than this has had its save already. */
const RECENT_MS = 1_500;
/** The longest a call waits for the editor. */
const WAIT_MS = 1_800;

interface PageSaves {
  onDidChangePage(listener: () => void): IDisposable;
  onDidChangeSaveState(listener: () => void): IDisposable;
  flushPendingSaves(): Promise<void>;
}

/** Gives the step to run before a capture closes, and how to stop following the pages. */
export function createPageSettle(saves: PageSaves, now: () => number = () => Date.now()): { settle(): Promise<void>; dispose(): void } {
  let lastWrite = 0;
  const touch = (): void => { lastWrite = now(); };
  const subs = [saves.onDidChangePage(touch), saves.onDidChangeSaveState(touch)];
  return {
    async settle(): Promise<void> {
      const began = now();
      if (began - lastWrite > RECENT_MS) return;
      // Wait until the editor has stopped writing, then save what it still holds.
      while (now() - lastWrite < QUIET_MS && now() - began < WAIT_MS) {
        await new Promise<void>((done) => setTimeout(done, 50));
      }
      await saves.flushPendingSaves();
    },
    dispose(): void { for (const s of subs) s.dispose(); },
  };
}

