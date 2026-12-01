// companionReaders.ts — how the rest of the app reads what the tools told
// the companion: two tools for the model, and one source for Quick Open.
//
// They read whatever is registered at the moment they are asked. With no
// tool on they say so. No tool is named here.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { IChatTool, ICancellationToken, IToolResult, ToolPermissionLevel } from '../chatTypes.js';
import { registerQuickOpenSource } from '../quickOpenSources.js';
import type { CompanionService } from './companionService.js';

const QUICK_OPEN_LIMIT = 200;

function when(ms: number): string {
  return new Date(ms).toLocaleString();
}

export function createCompanionTools(companion: CompanionService): IChatTool[] {
  return [
    {
      name: 'companion_search_records',
      displaySummary: 'Search what the tools that are on hold.',
      description:
        'SEARCH the records held by the tools that are turned on in this workspace (what each tool keeps: its own items, not pages or files). '
        + 'Each result says which tool holds it, its kind, its title, some of its text, and a link. '
        + 'Use it when the owner asks about something a tool keeps. With an empty query it gives the latest records.',
      parameters: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', description: 'Words to look for. Empty for the latest.' },
          limit: { type: 'number', description: 'How many at most (default 20).' },
        },
      },
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
        const sources = companion.listRecordSources();
        if (sources.length === 0) return { content: 'No tool that is turned on has registered records, so there is nothing to search here.' };
        const query = typeof args['query'] === 'string' ? args['query'] : '';
        const limit = typeof args['limit'] === 'number' ? args['limit'] : undefined;
        const found = await companion.searchRecords(query, limit ? { limit } : undefined);
        const held = sources.map((s) => `${s.label} (${s.toolName})`).join(', ');
        if (found.length === 0) return { content: `Nothing matches "${query}". Searched: ${held}.` };
        const lines = found.map((r) => [
          `- ${r.title}`,
          `  ${r.kind} in ${r.label}, held by ${r.toolName} (${r.toolId})${r.updatedAt ? `, changed ${when(r.updatedAt)}` : ''}`,
          r.text ? `  ${r.text}` : '',
          r.uri ? `  ${r.uri}` : '',
        ].filter(Boolean).join('\n'));
        return { content: `${found.length} record(s). Searched: ${held}.\n${lines.join('\n')}` };
      },
    },
    {
      name: 'companion_expectations',
      displaySummary: 'What is expected, and what is due.',
      description:
        'LIST what is expected to come true in this workspace and where each stands now: pending, due, met or missed. '
        + 'Includes what the tools that are turned on hold (things with a time), and the routines the companion runs. '
        + 'Use it to know what is due, overdue or coming up before answering about plans or priorities.',
      parameters: { type: 'object', properties: {} },
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      async handler(): Promise<IToolResult> {
        const all = await companion.listExpectations();
        if (all.length === 0) return { content: 'Nothing is expected: no tool that is turned on holds anything with a time, and no routine is scheduled.' };
        const lines = all.map((e) => {
          const who = e.toolId ? `held by ${e.toolName ?? e.toolId} (${e.toolId})` : 'a routine the companion runs';
          const due = e.dueAt ? `, due ${when(e.dueAt)}` : '';
          return `- [${e.state}] ${e.objective} (${who}${due})${e.detail ? `: ${e.detail}` : ''}${e.reason ? ` Not done: ${e.reason}` : ''}`;
        });
        return { content: `${all.length} expectation(s).\n${lines.join('\n')}` };
      },
    },
  ];
}

/** Records the tools hold, found in Quick Open when typed for. */
export function registerRecordsQuickOpen(companion: CompanionService, open: (uri: string) => void): IDisposable {
  return registerQuickOpenSource({
    id: 'companion.records',
    group: 'records',
    onlyWhenQueried: true,
    // The typed words go to each tool's own search, so a record is found
    // however many the tool holds, not only among its latest.
    async listItems(query?: string) {
      const found = await companion.searchRecords(query ?? '', { limit: QUICK_OPEN_LIMIT });
      return found.map((r) => ({
        id: `${r.toolId}:${r.kind}:${r.id}`,
        label: r.title,
        detail: `${r.label} · ${r.toolName}`,
        ...(r.text ? { keywords: r.text } : {}),
        open: () => { if (r.uri) open(r.uri); else r.open?.(); },
      }));
    },
  });
}
