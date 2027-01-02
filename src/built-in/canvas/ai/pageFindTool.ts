// pageFindTool.ts — canvas_find_pages: which pages there are, by text, by property, or both
//
// Property filters and sorting are the database views' own (ruleMatches,
// applySort), so a filter means the same here as in canvas_query_database and
// on screen. A result that stops early says how many there are and how to read on.

import type { IChatTool, IToolResult, ICancellationToken, ToolPermissionLevel } from '../../../services/chatTypes.js';
import { formatStoredTimeForModel } from '../../../platform/storedTime.js';
import type { IBuiltInToolDatabase } from '../../chat/chatTypes.js';
import { applySort, ruleMatches } from '../database/databaseViewModel.js';
import { TITLE_KEY, type IDatabaseRow } from '../database/databaseTypes.js';
import { isComputedType, type PropertyType } from '../properties/propertyTypes.js';
import { FILTER_OPS, cellText, given, optionMeant, optionNames, readCount, readRules, readSort, ruleProblem, type AskedRule } from './toolArgs.js';
import { describeFindPages } from './callWords.js';

const SHOWN = 50;
const AT_MOST = 200;

/** How a page's stored content reads as text, and the words around a match in it. */
export interface PageText {
  readonly textOf: (content: string) => string;
  readonly snippet: (content: string, query: string, length: number) => string;
}

interface PageRow { id: string; title: string; icon: string | null; content?: string; updated_at: string; created_at?: string }
interface PropRow { page_id: string | null; name: string; type: PropertyType; config: string | null; value: string | null }
interface Cell { readonly type: PropertyType; readonly value: unknown; readonly options: string[] }

const parse = (raw: string | null): unknown => { if (raw === null) return null; try { return JSON.parse(raw); } catch { return raw; } };

/** Every page's cells by column name (lower case), empty ones too. A page has one home database. */
async function cellsByPage(db: IBuiltInToolDatabase): Promise<{ names: string[]; types: Map<string, Set<PropertyType>>; cells: Map<string, Map<string, Cell>> }> {
  const rows = await db.all<PropRow>(
    `SELECT dpg.page_id, dp.name, dp.type, dp.config, ppv.value
       FROM database_properties dp
       JOIN pages home ON home.id = dp.database_id AND home.is_archived = 0
       LEFT JOIN database_pages dpg ON dpg.database_id = dp.database_id
       LEFT JOIN page_property_values ppv ON ppv.page_id = dpg.page_id AND ppv.property_id = dp.id AND ppv.database_id = dp.database_id`,
  );
  const names = new Map<string, string>();
  const types = new Map<string, Set<PropertyType>>();
  const cells = new Map<string, Map<string, Cell>>();
  for (const r of rows) {
    const key = r.name.toLowerCase();
    if (!names.has(key)) names.set(key, r.name);
    types.set(key, (types.get(key) ?? new Set<PropertyType>()).add(r.type));
    if (!r.page_id) continue;
    if (!cells.has(r.page_id)) cells.set(r.page_id, new Map());
    const config = parse(r.config);
    cells.get(r.page_id)!.set(key, { type: r.type, value: parse(r.value), options: optionNames((config && typeof config === 'object' ? config : {}) as Record<string, unknown>) });
  }
  return { names: [...names.values()], types, cells };
}

const asRow = (p: PageRow, i: number, values: Record<string, unknown>): IDatabaseRow =>
  ({ pageId: p.id, title: p.title ?? '', icon: p.icon, sortOrder: i, values, createdAt: p.created_at ?? '', updatedAt: p.updated_at });

function passes(rule: AskedRule, cell: Cell): boolean {
  if (ruleProblem(rule, cell.type)) return false;
  const value = rule.op === 'contains' ? rule.value : optionMeant(rule.value, cell.options);
  return ruleMatches(asRow({ id: '', title: '', icon: null, updated_at: '' }, 0, { cell: cell.value }), { propertyId: 'cell', op: rule.op, value }, cell.type);
}

/**
 * find_pages — unified page discovery.
 *
 *   - No args                → all non-archived pages, newest first.
 *   - `query`                → pages whose title or text has it.
 *   - `filter: [{prop,op,value}…]` → pages that pass every property filter.
 *   - `sort`, `group`, `limit`, `offset` apply to the result.
 */
export function findPagesTool(db: IBuiltInToolDatabase | undefined, text: PageText): IChatTool {
  return {
    name: 'canvas_find_pages', alwaysLoad: true,
    displaySummary: 'Find or list canvas pages.',
    description:
      'Discover canvas pages by full-text query, property filter, or both. No args lists recent pages. '
      + 'Only for when you do NOT know which page — for a known title/UUID call `canvas_read_page` directly. '
      + `Filter ops: ${FILTER_OPS.join(', ')}. The result says how many pages there are in all; read on with \`offset\`.`,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Full-text search across page title and body (case-insensitive). Omit for a recency-sorted listing.' },
        filter: {
          type: 'array',
          description: 'Property filters combined with AND. Each entry checks one page property. Only pages in a database have properties.',
          items: {
            type: 'object',
            required: ['prop', 'op'],
            properties: {
              prop: { type: 'string', description: 'Property name (e.g. "tags", "status"), or "title".' },
              op: { type: 'string', enum: [...FILTER_OPS], description: 'Comparison operator. `is_empty`/`is_not_empty` ignore `value`.' },
              value: { description: 'What to compare with: one text, number or true/false; a date as YYYY-MM-DD. Omit for is_empty/is_not_empty.' },
            },
          },
        },
        sort: {
          type: 'object',
          description: 'Result ordering. Newest change first when omitted.',
          properties: {
            by: { type: 'string', description: '"updated_at", "created_at", "title", or any property name.' },
            dir: { type: 'string', enum: ['asc', 'desc'], description: 'Sort direction. When omitted: newest first for the two dates, ascending for the rest.' },
          },
        },
        group: { type: 'string', description: 'Property name to group results by (e.g. "status"). Results come back as a nested list per group.' },
        limit: { type: 'number', description: `Pages to show (default ${SHOWN}, at most ${AT_MOST}).` },
        offset: { type: 'number', description: 'Pages to skip, to read on after a result that stopped early.' },
      },
    },
    describeCall: describeFindPages,
    requiresConfirmation: false,
    permissionLevel: 'always-allowed' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
      if (!db || !db.isOpen) throw new Error('Database is not available');
      const refuse = (content: string): IToolResult => ({ content, isError: true });

      const query = given(args['query']) ? String(args['query']).trim() : '';
      const group = given(args['group']) ? String(args['group']).trim() : '';
      const asked = readRules(args['filter']);
      if ('error' in asked) return refuse(asked.error);
      const sort = readSort(args['sort']);
      if ('error' in sort) return refuse(sort.error);
      const limit = readCount(args['limit'], 'limit', 1, SHOWN);
      if ('error' in limit) return refuse(limit.error);
      const offset = readCount(args['offset'], 'offset', 0, 0);
      if ('error' in offset) return refuse(offset.error);
      const rules = asked.value;

      const by = sort.value?.by.toLowerCase() ?? 'updated_at';
      const byDate = by === 'updated_at' || by === 'created_at';
      const dir = sort.value?.dir ?? (byDate ? 'desc' : 'asc');
      const byProperty = !byDate && by !== 'title';

      // The query is matched against each page's title and text, not with LIKE
      // over the stored JSON: that matched "paragraph" or "attrs" on every page
      // and missed a word split by formatting.
      let pages = await db.all<PageRow>(
        `SELECT p.id, p.title, p.icon, p.updated_at, p.created_at${query ? ', p.content' : ''} FROM pages p `
        + `WHERE p.is_archived = 0 ORDER BY ${by === 'created_at' ? 'p.created_at' : 'p.updated_at'} ${byDate && dir === 'asc' ? 'ASC' : 'DESC'}`,
      );
      if (pages.length === 0) return { content: 'No pages found in the workspace.' };
      if (query) {
        const needle = query.toLowerCase();
        pages = pages.filter((p) => (p.title ?? '').toLowerCase().includes(needle) || text.textOf(p.content ?? '').toLowerCase().includes(needle));
      }

      const isTitle = (name: string): boolean => name.toLowerCase() === 'title';
      const named = [...rules.map((r) => r.name).filter((n) => !isTitle(n)), ...(byProperty ? [by] : []), ...(group ? [group] : [])];
      let cells = new Map<string, Map<string, Cell>>();
      let types = new Map<string, Set<PropertyType>>();
      if (named.length > 0) {
        const known = await cellsByPage(db);
        ({ cells, types } = known);
        const missing = named.find((n) => !types.has(n.toLowerCase()));
        if (missing !== undefined) return refuse(`No database has a property "${missing}". ${known.names.length > 0 ? `The properties there are: ${known.names.join(', ')}.` : 'There are no properties in this workspace.'}`);
        const derived = named.find((n) => [...types.get(n.toLowerCase())!].every((t) => isComputedType(t) || t === 'relation'));
        if (derived !== undefined) return refuse(`"${derived}" is worked out from other cells or links to other rows. Use canvas_query_database for it.`);
      }

      const cellOf = (pageId: string, name: string): Cell | undefined => cells.get(pageId)?.get(name.toLowerCase());
      for (const rule of rules) {
        if (isTitle(rule.name)) {
          pages = pages.filter((p) => ruleMatches(asRow(p, 0, {}), { propertyId: TITLE_KEY, op: rule.op, value: rule.value }, 'text'));
          continue;
        }
        // A value has to make sense for one of the columns with this name.
        const problems = [...types.get(rule.name.toLowerCase())!].map((t) => ruleProblem(rule, t));
        if (problems.every(Boolean)) return refuse(problems[0]!);
        pages = pages.filter((p) => { const cell = cellOf(p.id, rule.name); return !!cell && passes(rule, cell); });
      }

      const what = `${query ? ` matching "${query}"` : ''}${rules.length > 0 ? `${query ? ' +' : ' matching'} ${rules.length} filter(s)` : ''}`;
      if (pages.length === 0) return { content: `No pages found${what}.` };

      if (!byDate) {
        const key = byProperty ? by : TITLE_KEY;
        const byId = new Map(pages.map((p) => [p.id, p]));
        pages = applySort(pages.map((p, i) => asRow(p, i, byProperty ? { [by]: cellOf(p.id, by)?.value ?? null } : {})), [{ propertyId: key, dir }])
          .map((r) => byId.get(r.pageId)!);
      }

      const total = pages.length;
      const from = offset.value;
      const shown = pages.slice(from, from + Math.min(limit.value, AT_MOST));
      if (shown.length === 0) return refuse(`There are only ${total} page(s)${what}: \`offset\` ${from} is past the last.`);
      const end = from + shown.length;
      const more = shown.length < total ? `\n\nShown: ${from + 1} to ${end} of ${total}.${end < total ? ` Read on with \`offset\`: ${end}.` : ''}` : '';

      if (group) {
        const grouped = new Map<string, PageRow[]>();
        for (const p of shown) {
          const label = cellText(cellOf(p.id, group)?.value) || '(none)';
          grouped.set(label, [...(grouped.get(label) ?? []), p]);
        }
        const sections = [...grouped].map(([label, items]) => `### ${group} = ${label}\n${items.map((p) => `  - **${p.title}** (id: ${p.id})`).join('\n')}`);
        return { content: `Found ${total} page(s)${what} grouped by ${group}:\n\n${sections.join('\n\n')}${more}` };
      }

      const lines = shown.map((p) => {
        const snippet = query ? text.snippet(p.content ?? '', query, 150) : '';
        return `- ${p.icon ? `${p.icon} ` : ''}**${p.title}** (id: ${p.id}, updated: ${formatStoredTimeForModel(p.updated_at)})${snippet ? `\n  ${snippet}` : ''}`;
      });
      const header = what ? `Found ${total} page(s)${what}:` : `${total} page(s) in workspace:`;
      return { content: `${header}\n\n${lines.join('\n')}${more}` };
    },
  };
}
