// companionReaders.ts — how the rest of the app reads what the tools told
// the companion: two tools for the model, and one source for Quick Open.
//
// They read whatever is registered at the moment they are asked. With no
// tool on they say so. No tool is named here.

import type { IDisposable } from '../../platform/lifecycle.js';
import type { IChatTool, ICancellationToken, IToolResult, ToolPermissionLevel } from '../chatTypes.js';
import { registerQuickOpenSource } from '../quickOpenSources.js';
import type { CompanionService } from './companionService.js';
import { buildRuns, stateWords } from './companionRuns.js';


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
      describeCall: (args, r) => ({ icon: 'search', noun: ['search', 'searches'], failed: 'did not work', what: String(args['query'] ?? '') || 'The latest records', where: /^(\d+) record/.exec(r.content)?.[1].concat(' found') ?? 'None found' }),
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
      describeCall: (_args, r) => ({ icon: 'calendar-clock', noun: ['look', 'looks'], failed: 'did not work', what: 'What is due', where: /^(\d+) expectation/.exec(r.content)?.[1].concat(' listed') ?? 'Nothing listed' }),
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
    {
      name: 'companion_runs',
      displaySummary: 'What ran in the background, and what it did.',
      description:
        'READ what ran in the background in this workspace: routines, scheduled and manual refreshes, a tool\'s own AI work, and what you yourself did outside this chat. '
        + 'With no arguments it lists the latest runs: name, when, how each ended, and its steps. With `run` (a number from that list) it gives that run in full: every step, what each tool was called with and gave back, and what was said. '
        + 'Use it FIRST when the owner asks about something a routine, a widget, a brief or "the companion" produced or did, before searching files or the web.',
      parameters: {
        type: 'object',
        properties: {
          run: { type: 'number', description: 'The number of one run from the list, for its full record.' },
          limit: { type: 'number', description: 'How many runs to list (default 8).' },
        },
      },
      describeCall: () => ({ icon: 'history', noun: ['look', 'looks'], failed: 'did not work', what: 'What ran before' }),
      requiresConfirmation: false,
      permissionLevel: 'always-allowed' as ToolPermissionLevel,
      async handler(args: Record<string, unknown>): Promise<IToolResult> {
        const runs = buildRuns(await companion.getRecord({ limit: 800 }), await companion.listExpectations(), companion.liveRuns());
        if (runs.length === 0) return { content: 'Nothing has run in the background in this workspace yet.' };
        const head = (r: (typeof runs)[number]): string => `Run ${r.n}: ${r.name} (${stateWords(r.state)}, ${when(r.startedAt)})`;
        const wanted = typeof args['run'] === 'number' ? runs.find((r) => r.n === args['run']) : undefined;
        if (typeof args['run'] === 'number' && !wanted) return { content: `There is no run ${String(args['run'])}. The latest: ${runs.slice(0, 8).map(head).join('; ')}.`, isError: true };
        if (wanted) {
          const lines = wanted.entries.map((e) => {
            const called = e.kind === 'action' && e.data?.['args'] ? ` ${JSON.stringify(e.data['args'])}` : '';
            return `[${e.kind}] ${e.actor}: ${e.text}${called}`.slice(0, 6_000);
          });
          return { content: `${head(wanted)}\n${lines.join('\n')}`.slice(0, 40_000) };
        }
        const limit = Math.max(1, Math.min(20, Math.floor(typeof args['limit'] === 'number' ? args['limit'] : 8)));
        return { content: runs.slice(0, limit).map((r) => [head(r), ...r.steps.slice(-8).map((s) => `  - ${s.text}`)].join('\n')).join('\n') };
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
