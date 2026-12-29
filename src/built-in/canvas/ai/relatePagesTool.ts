// relatePagesTool.ts — the `canvas_relate_pages` AI tool.
//
// Lets the agent ACT on its most common useful review intent: connect related
// canvas pages. It nests the related pages as sub-pages under a hub page via the
// data service's integrity-preserving `movePageWithBlocks`, so the structural
// link is real and reversible (no "page blocks disappear" hazard). Title-
// addressed, so the agent can call it straight from the workspace context it is
// shown in a review.

import type {
  IChatTool,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
} from '../../../services/chatTypes.js';
import { readNames } from './toolArgs.js';

/** What nesting came to, title by title. */
export interface RelatePagesResult {
  readonly hub?: string;
  readonly linked: readonly string[];
  readonly missing: readonly string[];
  /** Pages that share a title, so none was picked: the title, and the ids with it. */
  readonly ambiguous?: readonly { readonly title: string; readonly ids: readonly string[] }[];
  /** Pages found but not moved, and why. */
  readonly failed?: readonly { readonly title: string; readonly why: string }[];
  /** Where each linked page was before, when that was under another page. */
  readonly movedFrom?: readonly { readonly title: string; readonly from: string }[];
  /** Pages that were under the hub already. */
  readonly already?: readonly string[];
}

/** Resolve titles → page ids and nest each related page under the hub.
 *  Implemented over the live data service (the tool stays pure/testable). */
export type RelatePagesFn = (
  hubTitle: string,
  relatedTitles: readonly string[],
) => Promise<RelatePagesResult>;

export interface RelatePageNode { readonly id: string; readonly title: string; readonly children?: readonly RelatePageNode[] }

/**
 * The nesting itself, over the page tree and one move. A title two pages
 * share picks neither; a page under the hub already stays where it is.
 * A page's id may stand for its title.
 */
export function relatePagesOver(
  tree: () => Promise<readonly RelatePageNode[]>,
  move: (pageId: string, hubId: string) => Promise<void>,
): RelatePagesFn {
  return async (hubTitle, relatedTitles) => {
    const flat: { id: string; title: string; parent: { id: string; title: string } | null }[] = [];
    const walk = (nodes: readonly RelatePageNode[], parent: { id: string; title: string } | null): void => {
      for (const n of nodes) { flat.push({ id: n.id, title: n.title, parent }); walk(n.children ?? [], n); }
    };
    walk(await tree(), null);
    const norm = (t: string): string => t.trim().toLowerCase();
    const find = (t: string) => { const byId = flat.filter((p) => p.id === t.trim()); return byId.length > 0 ? byId : flat.filter((p) => norm(p.title) === norm(t)); };
    const ambiguous: { title: string; ids: string[] }[] = [];
    const hubs = find(hubTitle);
    if (hubs.length > 1) return { linked: [], missing: [], ambiguous: [{ title: hubTitle, ids: hubs.map((h) => h.id) }] };
    const hub = hubs[0];
    if (!hub) return { linked: [], missing: [...relatedTitles] };
    const linked: string[] = [], missing: string[] = [], already: string[] = [];
    const failed: { title: string; why: string }[] = [];
    const movedFrom: { title: string; from: string }[] = [];
    const done = new Set<string>();
    for (const asked of relatedTitles) {
      const hits = find(asked);
      if (hits.length === 0) { missing.push(asked); continue; }
      if (hits.length > 1) { ambiguous.push({ title: asked, ids: hits.map((h) => h.id) }); continue; }
      const page = hits[0]!;
      if (page.id === hub.id || done.has(page.id)) continue;
      done.add(page.id);
      if (page.parent?.id === hub.id) { already.push(page.title); continue; }
      try {
        await move(page.id, hub.id);
        linked.push(page.title);
        if (page.parent) movedFrom.push({ title: page.title, from: page.parent.title });
      } catch (err) { failed.push({ title: page.title, why: err instanceof Error ? err.message.replace(/^\[[^\]]*\]\s*/, '') : String(err) }); }
    }
    return { hub: hub.title, linked, missing, ambiguous, failed, movedFrom, already };
  };
}

export function createRelatePagesTool(relate: RelatePagesFn): IChatTool {
  return {
    name: 'canvas_relate_pages',
    displaySummary: 'Connect related canvas pages under a hub page.',
    description:
      'Connect related canvas pages by nesting them as sub-pages under a hub page. ' +
      'Use when several existing pages clearly belong together — e.g. the user just ' +
      'created a hub page ("Q3 Planning") and related pages already exist ("Q3 Budget", ' +
      '"Q3 Goals"). Pass EXACT page titles as shown in the workspace context. The change ' +
      'is structural: a page under another parent MOVES out of it. Do NOT use this to create pages — only to relate ' +
      'ones that already exist.',
    parameters: {
      type: 'object',
      required: ['hub', 'related'],
      properties: {
        hub: { type: 'string', description: 'Exact title (or id) of the hub page that everything relates to.' },
        related: {
          type: 'array',
          items: { type: 'string' },
          description: 'Exact titles (or ids) of the existing pages to nest under the hub.',
        },
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'canvas',
    async handler(args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> {
      const hub = String(args['hub'] ?? '').trim();
      const names = readNames(args['related'], 'related');
      if ('error' in names) return { content: `Nothing was moved. ${names.error}`, isError: true };
      const related = names.value;
      if (!hub || related.length === 0) {
        return { content: 'canvas_relate_pages needs a `hub` title and a non-empty `related` list of page titles.', isError: true };
      }

      const res = await relate(hub, related);
      const shared = (res.ambiguous ?? []).map((a) => `${a.ids.length} pages are titled "${a.title}" (${a.ids.join(', ')}): give the id of the one meant.`);
      if (!res.hub) {
        return { content: shared.length > 0 ? `Nothing was moved. ${shared.join(' ')}` : `Hub page "${hub}" was not found. Pass an exact, existing page title.`, isError: true };
      }
      const rest = [
        ...(res.already?.length ? [`Already there: ${res.already.join(', ')}.`] : []),
        ...(res.missing.length ? [`Could not find: ${res.missing.join(', ')}.`] : []),
        ...shared,
        ...(res.failed ?? []).map((f) => `"${f.title}" was not moved: ${f.why}.`),
      ];
      if (res.linked.length === 0) {
        if (rest.length > 0 && res.missing.length === 0 && shared.length === 0 && !res.failed?.length) return { content: `Nothing was moved. ${rest.join(' ')}` };
        const none = res.missing.length === related.length ? ` — none of the related titles matched existing pages: ${res.missing.join(', ')}` : `. ${rest.join(' ')}`;
        return { content: `Nothing linked under "${res.hub}"${none.endsWith('.') ? none : `${none}.`}`, isError: true };
      }
      const from = (res.movedFrom ?? []).map((m) => `"${m.title}" was under "${m.from}"`);
      return { content: [`Nested ${res.linked.length} page(s) under "${res.hub}": ${res.linked.join(', ')}.`, ...(from.length ? [`They left their old place: ${from.join('; ')}.`] : []), ...rest].join(' ') };
    },
  };
}
