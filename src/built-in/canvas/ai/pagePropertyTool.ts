// pagePropertyTool.ts — canvas_set_page_property: one property of a page that is in a database
//
// A property is a column of the page's database, so a name the database does
// not have is a mistake far more often than a wish for a new column: a new one
// is made only when asked for. Tags already on the page go only when named.

import type { IChatTool, IToolResult, ICancellationToken, ToolPermissionLevel } from '../../../services/chatTypes.js';
import type { IBuiltInToolDatabase } from '../../chat/chatTypes.js';
import type { DatabaseDataService } from '../database/databaseDataService.js';
import type { IDatabaseProperty } from '../database/databaseTypes.js';
import { setRelationValue } from '../database/relations.js';
import type { PropertyType } from '../properties/propertyTypes.js';
import { relatedRowIds } from './databaseTools.js';
import { given, optionNames, readFlag, readNames, valueForColumn } from './toolArgs.js';

/** Infer a property type from a JavaScript value. */
function inferPropertyType(value: unknown): PropertyType {
  if (typeof value === 'boolean') return 'checkbox';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value)) return 'tags';
  return 'text';
}

const words = (v: unknown): string => (given(v) ? JSON.stringify(v) : 'empty');
/** An item of a list cell by the name a person sees, and by what tells it apart. */
const nameOf = (x: unknown): string => (x && typeof x === 'object' ? String((x as { name?: unknown }).name ?? '') : String(x));
const idOf = (x: unknown): string => (x && typeof x === 'object' ? String((x as { src?: unknown }).src ?? '') : String(x));

/** What a list cell holds after the call, or why not: an item goes only when it is named. */
function nextList(column: string, has: readonly unknown[], sent: readonly unknown[] | null, removing: readonly string[]): { list: unknown[] } | { error: string } {
  const named = (r: string, x: unknown): boolean => r.toLowerCase() === nameOf(x).toLowerCase() || r === idOf(x);
  const off = (x: unknown): boolean => removing.some((r) => named(r, x));
  const strange = removing.filter((r) => !has.some((x) => named(r, x)));
  if (strange.length > 0) return { error: `The page does not have ${strange.map((s) => `"${s}"`).join(', ')} in "${column}". It has: ${has.map(nameOf).join(', ') || 'nothing'}.` };
  if (!sent) return { list: has.filter((x) => !off(x)) };
  const kept = new Set(sent.map(idOf));
  const lost = has.filter((x) => !kept.has(idOf(x)) && !off(x));
  if (lost.length > 0) {
    return { error: `This would take ${lost.map((x) => `"${nameOf(x)}"`).join(', ')} off the page. "${column}" now has: ${has.map(nameOf).join(', ')}. `
      + 'Send the full list with the ones that stay, and name the ones the user wants off in `removeTags`.' };
  }
  return { list: sent.filter((x) => !off(x)) };
}

export function createSetPagePropertyTool(
  db: IBuiltInToolDatabase | undefined,
  databases?: DatabaseDataService,
): IChatTool {
  return {
    name: 'canvas_set_page_property',
    displaySummary: 'Set a property on a canvas page.',
    description:
      'Set one property of a canvas page that is in a database (a row). The property must be a column of that database; `createColumn: true` adds a new one. '
      + 'Tags: send the full list the page should have; tags to take off are named in `removeTags`. To empty a property use `clear: true`.',
    parameters: {
      type: 'object',
      required: ['pageId', 'propertyName'],
      properties: {
        pageId: { type: 'string', description: 'Page UUID (not a title). If you only have a title, call canvas_read_page or canvas_find_pages first to resolve.' },
        propertyName: { type: 'string', description: 'The property name (e.g. "tags", "status", "priority").' },
        value: {
          description:
            'The property value. Pass the native JSON type matching the property kind: '
            + 'string for text, number for number, boolean for checkbox, YYYY-MM-DD for a date, '
            + 'array of strings for tags / multi-select (e.g. ["Journal","Daily"] — not "[\\"Journal\\",\\"Daily\\"]").',
          oneOf: [
            { type: 'string' },
            { type: 'number' },
            { type: 'boolean' },
            { type: 'array', items: { type: 'string' } },
          ],
        },
        removeTags: { type: 'array', items: { type: 'string' }, description: 'Tags (or linked rows, or files) the user wants off this page.' },
        clear: { type: 'boolean', description: 'True to empty the property.' },
        createColumn: { type: 'boolean', description: 'True only when the user wants a new column: every row of the database gets it.' },
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
      if (!db || !db.isOpen) throw new Error('Database is not available');
      const refuse = (content: string): IToolResult => ({ content, isError: true });
      const pageId = String(args['pageId'] ?? '').trim();
      const propertyName = String(args['propertyName'] ?? '').trim();
      if (!pageId) return refuse('pageId is required');
      if (!propertyName) return refuse('propertyName is required');
      const clear = readFlag(args['clear'], 'clear');
      if ('error' in clear) return refuse(`Not set. ${clear.error}`);
      const createColumn = readFlag(args['createColumn'], 'createColumn');
      if ('error' in createColumn) return refuse(`Not set. ${createColumn.error}`);
      const removing = readNames(args['removeTags'], 'removeTags');
      if ('error' in removing) return refuse(`Not set. ${removing.error}`);
      let value = args['value'];
      const hasValue = given(value);
      if (clear.value && (hasValue || removing.value.length > 0)) return refuse('Not set. `clear` empties the property, and the call also gives a value or tags to remove. Say one or the other.');
      if (!hasValue && !clear.value && removing.value.length === 0) return refuse('Not set. value is required. To empty the property use `clear: true`.');
      // A text that is a whole JSON list is the list a model meant to send.
      if (typeof value === 'string' && /^\s*\[[\s\S]*\]\s*$/.test(value)) { try { value = JSON.parse(value); } catch { /* it is text */ } }

      const page = await db.get<{ id: string; title: string }>('SELECT id, title FROM pages WHERE id = ?', [pageId]);
      if (!page) return refuse(`Page "${pageId}" not found.`);

      // The page must be a row of a database. Its property is found by name.
      const memberships = await db.all<{ database_id: string; title: string }>(
        'SELECT dpg.database_id, p.title FROM database_pages dpg JOIN pages p ON p.id = dpg.database_id WHERE dpg.page_id = ? ORDER BY dpg.created_at',
        [pageId],
      );
      if (memberships.length === 0) {
        return refuse(
          `Page "${page.title}" is not in any database — properties live in databases. `
          + 'Add it with canvas_add_page_to_database (see canvas_list_property_definitions for databases), '
          + 'or create a row with canvas_add_database_row.',
        );
      }
      if (!databases) return refuse('Properties cannot be set right now (the database service is not available).');

      let target = memberships[0]!;
      let prop: IDatabaseProperty | undefined;
      const known: string[] = [];
      for (const m of memberships) {
        const props = await databases.listProperties(m.database_id);
        known.push(...props.map((p) => `${p.name} (${p.type})`));
        prop = props.find((p) => p.name.toLowerCase() === propertyName.toLowerCase());
        if (prop) { target = m; break; }
      }
      if (!prop && !(createColumn.value && hasValue)) {
        return refuse(`Not set. The database "${target.title}" has no property "${propertyName}". It has: ${known.join(', ') || 'none beside the title'}. `
          + 'Use one of these names. Only if the user wants a new column, call again with `createColumn: true` and a value.');
      }

      const stored = async (id: string): Promise<unknown> => (await databases.getRowValues(target.database_id, pageId))[id];
      const isNew = !prop;
      const column = prop ?? { name: propertyName, type: inferPropertyType(value), config: {} };
      const before = prop ? await stored(prop.id) : null;
      const isList = column.type === 'tags' || column.type === 'relation' || column.type === 'files';
      if (removing.value.length > 0 && !isList) return refuse(`Not set. "${column.name}" is a ${column.type} property: \`removeTags\` is for tags, links and files. To empty it use \`clear: true\`.`);

      let next: unknown = null;
      let newOptions: string[] = [];
      if (hasValue && column.type === 'relation') {
        const ids = await relatedRowIds(databases, column, value);
        if ('error' in ids) return refuse(`Not set. ${ids.error}`);
        next = ids.value;
      } else if (hasValue) {
        const read = valueForColumn(column, value);
        if ('error' in read) return refuse(`Not set: '${propertyName}' is a ${column.type} property. ${read.error}`);
        next = read.value.stored;
        newOptions = isNew ? [] : read.value.newOptions;
      }
      if (isList && !clear.value) {
        const list = nextList(column.name, Array.isArray(before) ? before : [], hasValue ? next as unknown[] : null, removing.value);
        if ('error' in list) return refuse(`Not set. ${list.error}`);
        next = list.list;
      }
      if (!isNew && (JSON.stringify(before ?? null) === JSON.stringify(next ?? null) || (!given(before) && !given(next)))) {
        return { content: `'${column.name}' of page '${page.title}' was already ${words(before)}. Nothing was changed.` };
      }

      try {
        prop ??= await databases.addProperty(target.database_id, propertyName, column.type, {});
        if (prop.type === 'relation') await setRelationValue(databases, target.database_id, pageId, prop, next ?? []);
        else await databases.setCellValue(target.database_id, pageId, prop.id, next);
      } catch (err) {
        return refuse(`Not set: ${err instanceof Error ? err.message : String(err)}`);
      }

      const parts = [`Set property '${propertyName}' = ${words(await stored(prop.id))} on page '${page.title}' (database "${target.title}"). It was ${words(before)}.`];
      if (isNew) parts.push(`A new ${prop.type} column "${prop.name}" was added to "${target.title}", so every row of it now has that column.`);
      if (newOptions.length > 0) parts.push(`${newOptions.map((o) => `"${o}"`).join(', ')} was not an option of "${prop.name}" and was added; the others are ${optionNames(prop.config).join(', ') || 'none'}.`);
      return { content: parts.join(' ') };
    },
  };
}
