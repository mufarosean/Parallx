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
import type { IDatabaseProperty, IFilterRule, ISortRule } from '../database/databaseTypes.js';
import { TITLE_KEY } from '../database/databaseTypes.js';
import { applyFilter, applySort } from '../database/databaseViewModel.js';
import { isComputedType, type PropertyType } from '../properties/propertyTypes.js';
import { PROPERTY_TYPE_META, defaultConfigFor } from '../properties/propertyTypeMeta.js';
import { withDerivedValues } from '../database/rowCompute.js';
import { loadRelatedDatabases, relationConfig, setRelationValue } from '../database/relations.js';
import { keptRefusal, mayWrite } from '../database/keptColumns.js';
import { rollupValue } from '../database/rollups.js';
import { FormulaError, formulaValue } from '../database/formula.js';
import { FILTER_OPS, cellText, given, optionMeant, optionNames, readCount, readNames, readObject, readObjects, readRules, readSort, ruleProblem, unknownKeys, valueForColumn, type Read } from './toolArgs.js';
import { describeAddRow, describeCreateDatabase, describeQueryDatabase } from './callWords.js';

const VALID_TYPES: PropertyType[] = PROPERTY_TYPE_META.filter((m) => !isComputedType(m.type) && m.type !== 'relation').map((m) => m.type);

const COLUMN_COLORS = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'red', 'brown', 'gray'];
const COLUMN_SHAPE = '{"name": "Stage", "type": "select", "options": ["To do", "Done"]}';
/** How many rows one query shows, and at most. */
const ROWS_SHOWN = 100;
const ROWS_AT_MOST = 200;
/** A cell longer than this is cut in the table; the row's own page has it whole. */
const CELL_SHOWN = 300;

const refuse = (content: string): IToolResult => ({ content, isError: true });

interface NewColumn { readonly name: string; readonly type: PropertyType; readonly config: Record<string, unknown> }

/** The columns a call asks for, all of them, or what is wrong with one. */
function readColumns(raw: unknown): Read<NewColumn[]> {
  const list = readObjects(raw, 'properties', COLUMN_SHAPE);
  if ('error' in list) return list;
  const out: NewColumn[] = [];
  for (const p of list.value) {
    const extra = unknownKeys(p, ['name', 'type', 'options']);
    if (extra.length > 0) return { error: `A column has no key ${extra.map((k) => `"${k}"`).join(', ')}. Each is ${COLUMN_SHAPE}.` };
    const name = String(p['name'] ?? '').trim();
    const type = String(p['type'] ?? '').trim();
    if (!name || !type) return { error: `Each column needs a name and a type, like ${COLUMN_SHAPE}.` };
    // Every database has its title column already.
    if (type === 'title') continue;
    if (!VALID_TYPES.includes(type as PropertyType)) return { error: `"${type}" is not a column type (column "${name}"). Use one of: ${VALID_TYPES.join(', ')}. For several choices at once use tags.` };
    if (out.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { error: `Two columns are named "${name}". Give each its own name.` };
    const config = defaultConfigFor(type as PropertyType);
    if (given(p['options'])) {
      if (type !== 'select' && type !== 'tags' && type !== 'status') return { error: `Column "${name}" is ${type} and takes no options. Only select, status and tags do.` };
      const named = (Array.isArray(p['options']) ? p['options'] as unknown[] : [p['options']]).map((o) => (o && typeof o === 'object' ? (o as { name?: unknown; value?: unknown }).name ?? (o as { value?: unknown }).value : o));
      const names = readNames(named, 'options');
      if ('error' in names) return { error: `Column "${name}": ${names.error}` };
      const last = names.value.length - 1;
      config['options'] = names.value.map((value, i) => ({
        value, color: COLUMN_COLORS[i % COLUMN_COLORS.length],
        ...(type === 'status' ? { group: i === 0 ? 'todo' : i === last ? 'complete' : 'in_progress' } : {}),
      }));
    }
    out.push({ name, type: type as PropertyType, config });
  }
  return { value: out };
}

/** A relation's value as page ids of rows the related database has; a row may be named by its title. */
export async function relatedRowIds(db: DatabaseDataService, column: { readonly name: string; readonly config: Record<string, unknown> }, raw: unknown): Promise<Read<string[]>> {
  const names = readNames(raw, column.name);
  if ('error' in names) return names;
  const rows = await db.listRows(relationConfig(column).databaseId);
  const ids: string[] = [];
  for (const n of names.value) {
    const hits = rows.filter((r) => r.pageId === n);
    const found = hits.length > 0 ? hits : rows.filter((r) => r.title.toLowerCase() === n.toLowerCase());
    if (found.length !== 1) return { error: `"${column.name}" links to rows of another database, and ${found.length === 0 ? `none is "${n}"` : `${found.length} are titled "${n}": ${found.map((r) => r.pageId).join(', ')}`}. Give the row's page id.` };
    if (!ids.includes(found[0]!.pageId)) ids.push(found[0]!.pageId);
  }
  return { value: ids };
}

const columnList = (props: readonly IDatabaseProperty[]): string => ['Title', ...props.map((p) => `${p.name} (${p.type})`)].join(', ');

export function createDatabaseTools(db: DatabaseDataService): IChatTool[] {
  return [
    {
      name: 'canvas_create_database',
      displaySummary: 'Create a Notion-style database.',
      description:
      'CREATE a database. Optionally nest via `parentId`; `properties` defines its columns (a database made without any starts with a Status select). Every database has a title column already. Add rows with `canvas_add_database_row`.',
      parameters: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string', description: 'Database title.' },
          parentId: { type: 'string', description: 'Optional UUID of an existing page to nest the database under.' },
          properties: {
            type: 'array',
            description: `Columns beside the title. Each: {name, type, options?}. Types: ${VALID_TYPES.join(', ')}. options (select, status, tags): the names to choose from; for status from the first step to the last.`,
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
      describeCall: describeCreateDatabase,
      requiresConfirmation: true,
      permissionLevel: 'requires-approval' as ToolPermissionLevel,
      category: 'canvas',
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const title = String(args['title'] ?? '').trim();
        if (!title) return refuse('title is required');
        const parentId = given(args['parentId']) ? String(args['parentId']).trim() : undefined;
        const columns = readColumns(args['properties']);
        if ('error' in columns) return refuse(`Nothing was created. ${columns.error}`);
        // A caller that names its columns gets exactly those; only a bare database starts with a Status column.
        let id: string;
        try {
          id = (await db.createDatabase({ title, parentId, seedDefaults: !given(args['properties']) })).id;
        } catch (err) {
          return refuse(`Nothing was created${parentId ? ` under ${parentId}` : ''}: ${err instanceof Error ? err.message : String(err)}`);
        }
        let failed = '';
        for (const c of columns.value) {
          try { await db.addProperty(id, c.name, c.type, c.config); }
          catch (err) { failed += ` Column "${c.name}" was NOT added: ${err instanceof Error ? err.message : String(err)}.`; }
        }
        const made = await db.listProperties(id);
        const said = made.map((p) => `${p.name} (${p.type}${optionNames(p.config).length > 0 ? `: ${optionNames(p.config).join(', ')}` : ''})`);
        return {
          content: `Created database "${title}" (id: ${id})${parentId ? ` under ${parentId}` : ''} with columns: ${['Title', ...said].join(', ')}. It has no rows yet: add them with canvas_add_database_row.${failed}`,
          ...(failed ? { isError: true } : {}),
        };
      },
    },
    {
      name: 'canvas_add_database_row',
      displaySummary: 'Add a row to a database.',
      description:
      'ADD one new row to a database (by UUID). Pass `values` keyed by property NAME. A name the database has no column for, or a value a column cannot take, refuses the whole row. To change a row that exists use `canvas_set_page_property`.',
      parameters: {
        type: 'object',
        required: ['databaseId', 'title'],
        properties: {
          databaseId: { type: 'string', description: 'UUID of the database.' },
          title: { type: 'string', description: 'Row title (the page title).' },
          values: { type: 'object', description: 'Cell values keyed by property NAME, e.g. {"Status": "Done", "Estimate": 5}. Formats: date = "YYYY-MM-DD"; datetime = "YYYY-MM-DDTHH:mm" (user\'s local time, no "Z"); checkbox = boolean; tags = array of strings.' },
        },
      },
      describeCall: describeAddRow,
      requiresConfirmation: true,
      permissionLevel: 'requires-approval' as ToolPermissionLevel,
      category: 'canvas',
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const databaseId = String(args['databaseId'] ?? '').trim();
        const title = String(args['title'] ?? '').trim();
        if (!databaseId || !title) return refuse('databaseId and title are required');
        const info = await db.getDatabase(databaseId);
        if (!info) return refuse(`Database not found: ${databaseId}`);
        const values = readObject(args['values'], 'values', '{"Status": "Done"}');
        if ('error' in values) return refuse(`No row was added. ${values.error}`);
        const props = await db.listProperties(databaseId);

        // Every value is read before anything is written.
        const cells: Record<string, unknown> = {};
        const links: { prop: IDatabaseProperty; ids: string[] }[] = [];
        const kept: string[] = [];
        const wrong: string[] = [];
        const newOptions: string[] = [];
        for (const [name, value] of Object.entries(values.value ?? {})) {
          const prop = props.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
          if (!prop) {
            if (/^(title|name)$/i.test(name.trim()) && (!given(value) || String(value).trim() === title)) continue;
            wrong.push(`There is no column "${name}".`);
            continue;
          }
          if (!given(value)) continue;
          if (!mayWrite(prop, undefined)) { kept.push(keptRefusal(prop)); continue; }
          if (prop.type === 'relation') {
            const ids = await relatedRowIds(db, prop, value);
            if ('error' in ids) wrong.push(ids.error); else links.push({ prop, ids: ids.value });
            continue;
          }
          const read = valueForColumn(prop, value);
          if ('error' in read) { wrong.push(read.error); continue; }
          cells[prop.id] = read.value.stored;
          newOptions.push(...read.value.newOptions.map((o) => `"${o}" in ${prop.name}`));
        }
        if (wrong.length > 0) return refuse(`No row was added. ${wrong.join(' ')} The columns of "${info.title}": ${columnList(props)}.`);

        const twins = (await db.listRows(databaseId)).filter((r) => r.title.toLowerCase() === title.toLowerCase());
        const row = await db.addRow(databaseId, title, cells);
        for (const l of links) await setRelationValue(db, databaseId, row.pageId, l.prop, l.ids);

        const stored = await db.getRowValues(databaseId, row.pageId);
        const has = props.filter((p) => given(stored[p.id])).map((p) => `${p.name} = ${cellText(stored[p.id])}`);
        const parts = [`Added row "${title}" (page id: ${row.pageId}) to "${info.title}"${has.length ? ` with ${has.join(', ')}` : '; all its other cells are empty'}.`];
        if (newOptions.length) parts.push(`New options were made: ${newOptions.join(', ')}.`);
        if (kept.length) parts.push(`Values not set: ${kept.join(' ')}`);
        if (twins.length) parts.push(`${twins.length === 1 ? 'Another row already has' : `${twins.length} other rows already have`} this title (${twins.map((t) => t.pageId).join(', ')}): if that was the same thing, tell the user there are now two.`);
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
        if (!databaseId || !pageId) return refuse('databaseId and pageId are required');
        const info = await db.getDatabase(databaseId);
        if (!info) return refuse(`Database not found: ${databaseId}`);
        if (await db.getDatabase(pageId)) return refuse(`Nothing was changed. ${pageId} is itself a database, and a database cannot be a row.`);
        if (await db.getHomeDatabaseForPage(pageId) === databaseId) return { content: `Page ${pageId} was already a row of "${info.title}". Nothing was changed.` };
        try {
          await db.addExistingPageAsRow(databaseId, pageId);
        } catch (err) {
          const why = err instanceof Error ? err.message : String(err);
          return refuse(/FOREIGN KEY/i.test(why) ? `Page not found: ${pageId}. Pass an existing page UUID.` : why);
        }
        return { content: `"${info.title}" is now the home database of page ${pageId} (its schema is the page's properties, all empty until set). Tree position unchanged.` };
      },
    },
    {
      name: 'canvas_query_database',
      displaySummary: 'Query a database (filter/sort rows).',
      description:
      `READ database rows as a markdown table. Optional \`filter\` (property NAME or "title"; ops per the Canvas section) and \`sort\` {property, dir}. Shows ${ROWS_SHOWN} rows at a time and says when there are more: read on with \`offset\`.`,
      parameters: {
        type: 'object',
        required: ['databaseId'],
        properties: {
          databaseId: { type: 'string', description: 'UUID of the database.' },
          filter: {
            type: 'array',
            description: 'Rows must pass every filter.',
            items: {
              type: 'object',
              required: ['property', 'op'],
              properties: {
                property: { type: 'string', description: 'Property NAME, or "title".' },
                op: { type: 'string', enum: [...FILTER_OPS] },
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
          limit: { type: 'number', description: `Rows to show (default ${ROWS_SHOWN}, at most ${ROWS_AT_MOST}).` },
          offset: { type: 'number', description: 'Rows to skip, to read on after a result that stopped early.' },
        },
      },
      describeCall: describeQueryDatabase,
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      category: 'canvas',
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const databaseId = String(args['databaseId'] ?? '').trim();
        const info = await db.getDatabase(databaseId);
        if (!info) return refuse(`Database not found: ${databaseId}`);
        const asked = readRules(args['filter']);
        if ('error' in asked) return refuse(`Not read. ${asked.error}`);
        const sort = readSort(args['sort']);
        if ('error' in sort) return refuse(`Not read. ${sort.error}`);
        const limit = readCount(args['limit'], 'limit', 1, ROWS_SHOWN);
        const offset = readCount(args['offset'], 'offset', 0, 0);
        if ('error' in limit) return refuse(limit.error);
        if ('error' in offset) return refuse(offset.error);

        const props = await db.listProperties(databaseId);
        const columnOf = (name: string): { id: string; type: PropertyType | 'title'; prop?: IDatabaseProperty } | null => {
          const prop = props.find((p) => p.name.toLowerCase() === name.toLowerCase());
          if (prop) return { id: prop.id, type: prop.type, prop };
          return /^(title|name)$/i.test(name) ? { id: TITLE_KEY, type: 'title' } : null;
        };
        const noColumn = (name: string): string => `Not read. "${info.title}" has no column "${name}". Its columns: ${columnList(props)}.`;

        const rules: IFilterRule[] = [];
        const notes: string[] = [];
        for (const r of asked.value) {
          const column = columnOf(r.name);
          if (!column) return refuse(noColumn(r.name));
          const problem = ruleProblem(r, column.type);
          if (problem) return refuse(`Not read. ${problem}`);
          const options = column.prop ? optionNames(column.prop.config) : [];
          const value = options.length > 0 && r.op !== 'contains' ? optionMeant(r.value, options) : r.value;
          if (options.length > 0 && (r.op === 'equals' || r.op === 'not_equals') && !options.includes(String(value))) notes.push(`"${String(value)}" is not an option of ${r.name}. Its options: ${options.join(', ')}.`);
          rules.push({ propertyId: column.id, op: r.op, value });
        }
        let order: ISortRule | null = null;
        if (sort.value) {
          const column = columnOf(sort.value.by);
          if (!column) return refuse(noColumn(sort.value.by));
          order = { propertyId: column.id, dir: sort.value.dir ?? 'asc' };
        }

        const related = await loadRelatedDatabases(db, props);
        const every = withDerivedValues(await db.listRows(databaseId), props, {
          relation: (prop, ids) => { const t = related.get(relationConfig(prop).databaseId); return ids.map((id) => ({ id, title: t?.rows.get(id)?.title ?? 'Untitled', icon: null })); },
          rollup: (prop, _row, values) => rollupValue(prop, values, props, related),
          formula: (prop, row, values) => formulaValue(String(prop.config['expression'] ?? ''), (name) => {
            if (name.toLowerCase() === 'name') return row.title;
            const p = props.find((x) => x.name.toLowerCase() === name.toLowerCase());
            if (!p) throw new FormulaError(`No property named "${name}"`);
            return values[p.id];
          }),
        });
        let rows = applyFilter(every, { conjunction: 'and', rules }, (id) => props.find((p) => p.id === id)?.type);
        if (order) rows = applySort(rows, [order]);

        const from = offset.value;
        const shown = rows.slice(from, from + Math.min(limit.value, ROWS_AT_MOST));
        if (rows.length > 0 && shown.length === 0) return refuse(`There are only ${rows.length} row(s): \`offset\` ${from} is past the last.`);
        const header = ['Title', ...props.map((p) => p.name), 'pageId'];
        const lines = [
          `Database "${info.title}" (id: ${info.id}) — ${rows.length} row(s)${rules.length > 0 ? ` match, of ${every.length} in the database` : ''}:`,
          `| ${header.join(' | ')} |`,
          `| ${header.map(() => '---').join(' | ')} |`,
        ];
        let cut = false;
        for (const r of shown) {
          const cells = [r.title, ...props.map((p) => cellText(r.values[p.id])), r.pageId].map((c) => {
            if (c.length <= CELL_SHOWN) return c;
            cut = true;
            return `${c.slice(0, CELL_SHOWN)}… (${c.length} characters)`;
          });
          lines.push(`| ${cells.map((c) => c.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' / ')).join(' | ')} |`);
        }
        const end = from + shown.length;
        if (shown.length < rows.length) lines.push(`Shown: rows ${from + 1} to ${end} of ${rows.length}.${end < rows.length ? ` Read on with \`offset\`: ${end}.` : ''}`);
        if (cut) lines.push('A cell that ends in "… (N characters)" is cut: canvas_read_page with the row\'s pageId has it whole.');
        if (notes.length > 0) lines.push(...notes);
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
  }, {
    label: 'Row',
    words: (spec) => `A row was added to ${typeof spec['name'] === 'string' && spec['name'] ? spec['name'] : 'the database'}`,
    choices: async () => (await db.all<{ id: string; title: string | null }>(
      'SELECT d.id AS id, p.title AS title FROM databases d JOIN pages p ON p.id = d.id WHERE p.is_archived = 0 ORDER BY p.title',
    )).map((d) => { const name = d.title?.trim() || 'Untitled'; return { label: name, spec: { kind: ROW_ADDED_CHECK, databaseId: d.id, name } }; }),
  });
  const page = registerPageWrittenCheck(companion, db, pages);
  return { dispose: () => { check.dispose(); page.dispose(); settle?.dispose(); pages?.dispose(); } };
}

// ── How the app tells that a page was written ───────────────────────────────

export const PAGE_WRITTEN_CHECK = 'canvas.pageWritten';

/** Met when the page of that name was made or changed since the period began; with no name, when any page was made. */
function registerPageWrittenCheck(companion: CompanionService, db: IDatabaseService, pages: { settle(): Promise<void> } | undefined): IDisposable {
  const nameOf = (spec: { readonly [key: string]: unknown }): string => (typeof spec['title'] === 'string' ? spec['title'].trim() : '');
  return companion.registerCheck(PAGE_WRITTEN_CHECK, async (spec, period) => {
    await pages?.settle(); // a page just written is saved a moment later
    const title = nameOf(spec);
    const since = Math.floor(period.start / 1000);
    const when = new Date(period.start).toLocaleString();
    const page = title
      ? await db.get<{ title: string }>("SELECT title FROM pages WHERE is_archived = 0 AND lower(trim(title)) = lower(?) AND CAST(strftime('%s', updated_at) AS INTEGER) >= ? LIMIT 1", [title, since])
      : await db.get<{ title: string }>("SELECT title FROM pages WHERE is_archived = 0 AND CAST(strftime('%s', created_at) AS INTEGER) >= ? ORDER BY created_at DESC LIMIT 1", [since]);
    if (page) return { met: true, detail: `The page "${page.title}" was written since ${when}.` };
    return { met: false, detail: title ? `The page "${title}" has not been written since ${when}.` : `No page has been made since ${when}.` };
  }, {
    label: 'Page',
    words: (spec) => `${nameOf(spec) || 'A new page'} was written`,
    named: { field: 'Page name', nameOf, make: (name) => ({ kind: PAGE_WRITTEN_CHECK, title: name.trim() }) },
  });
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

