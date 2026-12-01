// companionTools.ts — what the tools that are turned on tell the companion.
//
// The core knows no tool. A tool, while it runs, registers here what it
// holds (its records, read fresh each time and never copied), what it
// expects to come true (a thing with a time), and reports a run of its own
// AI work as it goes. Turned off, its registrations are disposed and all of
// it is gone at once; what it wrote to the Record stays.

import type { IDisposable } from '../../platform/lifecycle.js';
import { Emitter, type Event } from '../../platform/events.js';
import type { IRecordDraft, PeriodState } from './companionTypes.js';

/** One thing a tool holds: a task, a card, a transaction. */
export interface IToolRecord {
  readonly id: string;
  readonly title: string;
  readonly text?: string;
  /** A `parallx://` link that opens it. */
  readonly uri?: string;
  readonly updatedAt?: number;
  /** Opens it, for a tool whose records have no link. */
  readonly open?: () => void;
}

export interface IToolRecordSource {
  /** The tool's own word for one record ('task'). */
  readonly kind: string;
  /** What people call them ('Tasks'). */
  readonly label: string;
  search(query: string, limit: number): Promise<readonly IToolRecord[]>;
  recent?(limit: number): Promise<readonly IToolRecord[]>;
}

/** A record as a reader finds it: with whose it is. */
export interface IFoundRecord extends IToolRecord {
  readonly toolId: string;
  /** What people call the tool that holds it. */
  readonly toolName: string;
  readonly kind: string;
  readonly label: string;
}

/** Something a tool says should come true. */
export interface IToolExpectation {
  readonly id: string;
  readonly objective: string;
  /** When it falls due (ms). With none, it is pending until the tool says otherwise. */
  readonly dueAt?: number;
  readonly state?: 'pending' | 'due' | 'met' | 'missed';
  readonly detail?: string;
  readonly uri?: string;
}

export interface IToolExpectationProvider {
  list(): Promise<readonly IToolExpectation[]>;
  onDidChange?(listener: () => void): IDisposable;
}

export interface IHeldExpectation {
  readonly id: string;
  readonly objective: string;
  readonly state: PeriodState;
  readonly toolId: string;
  readonly toolName: string;
  readonly dueAt?: number;
  readonly detail?: string;
  readonly uri?: string;
}

export interface IRecordSearchOptions {
  readonly limit?: number;
  readonly toolId?: string;
  readonly kind?: string;
}

/** A source that does not answer in this long is left out of that search. */
const SOURCE_WAIT_MS = 4_000;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 200;
const TEXT_MAX = 600;

function withTimeout<T>(work: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), SOURCE_WAIT_MS);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });
}

function clean(record: IToolRecord): IToolRecord | null {
  if (!record || typeof record.id !== 'string' && typeof record.id !== 'number') return null;
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  if (!title) return null;
  const text = typeof record.text === 'string' && record.text.trim() ? record.text.trim().slice(0, TEXT_MAX) : undefined;
  return {
    id: String(record.id),
    title,
    ...(text ? { text } : {}),
    ...(typeof record.uri === 'string' && record.uri ? { uri: record.uri } : {}),
    ...(typeof record.updatedAt === 'number' ? { updatedAt: record.updatedAt } : {}),
    ...(typeof record.open === 'function' ? { open: record.open } : {}),
  };
}

export class CompanionToolRegistry {
  private readonly _sources = new Set<{ toolId: string; toolName: string; source: IToolRecordSource }>();
  private readonly _providers = new Set<{ toolId: string; toolName: string; provider: IToolExpectationProvider }>();
  private readonly _onDidChange = new Emitter<void>();
  /** A tool registered or took back something, or said its expectations changed. */
  readonly onDidChange: Event<void> = this._onDidChange.event;

  private readonly _runs = new Map<string, string>();
  /** A tool's own run began (with its label) or ended (without). */
  trackRun(runId: string, label?: string): void {
    if (label === undefined ? this._runs.delete(runId) : (this._runs.set(runId, label), true)) this._onDidChange.fire();
  }
  /** The tools' own runs that have begun and not ended. */
  liveRuns(): Array<{ runId: string; label: string }> { return [...this._runs].map(([runId, label]) => ({ runId, label })); }

  /** Does any tool that is on hold expectations? */
  get expects(): boolean { return this._providers.size > 0; }

  dispose(): void {
    this._sources.clear();
    this._providers.clear();
    this._onDidChange.dispose();
  }

  registerRecords(toolId: string, source: IToolRecordSource, toolName = toolId): IDisposable {
    if (!source || typeof source.search !== 'function' || !source.kind || !source.label) {
      throw new Error('registerRecords needs { kind, label, search }.');
    }
    const entry = { toolId, toolName, source };
    this._sources.add(entry);
    this._onDidChange.fire();
    return { dispose: () => { if (this._sources.delete(entry)) this._onDidChange.fire(); } };
  }

  registerExpectations(toolId: string, provider: IToolExpectationProvider, toolName = toolId): IDisposable {
    if (!provider || typeof provider.list !== 'function') {
      throw new Error('registerExpectations needs { list }.');
    }
    const entry = { toolId, toolName, provider };
    this._providers.add(entry);
    let sub: IDisposable | undefined;
    try { sub = provider.onDidChange?.(() => this._onDidChange.fire()); } catch { sub = undefined; }
    this._onDidChange.fire();
    return {
      dispose: () => {
        try { sub?.dispose(); } catch { /* the tool is going */ }
        if (this._providers.delete(entry)) this._onDidChange.fire();
      },
    };
  }

  listRecordSources(): Array<{ toolId: string; toolName: string; kind: string; label: string }> {
    return [...this._sources].map(({ toolId, toolName, source }) => ({ toolId, toolName, kind: source.kind, label: source.label }));
  }

  /** Every source that is on is asked; one that fails or is slow is left out. */
  async searchRecords(query: string, opts: IRecordSearchOptions = {}): Promise<IFoundRecord[]> {
    const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(opts.limit ?? DEFAULT_LIMIT)));
    const words = typeof query === 'string' ? query.trim() : '';
    const asked = [...this._sources].filter(({ toolId, source }) =>
      (!opts.toolId || opts.toolId === toolId) && (!opts.kind || opts.kind === source.kind));
    const perSource = await Promise.all(asked.map(async ({ toolId, toolName, source }) => {
      const found = await withTimeout(
        Promise.resolve().then(() => (words || !source.recent ? source.search(words, limit) : source.recent(limit))),
        [] as readonly IToolRecord[],
      );
      const out: IFoundRecord[] = [];
      for (const raw of Array.isArray(found) ? found.slice(0, limit) : []) {
        const record = clean(raw);
        if (record) out.push({ ...record, toolId, toolName, kind: source.kind, label: source.label });
      }
      return out;
    }));
    // A turn from each source in order, so one long list does not crowd out the rest.
    const merged: IFoundRecord[] = [];
    for (let i = 0; merged.length < limit; i++) {
      let took = false;
      for (const list of perSource) {
        if (i < list.length && merged.length < limit) { merged.push(list[i]); took = true; }
      }
      if (!took) break;
    }
    return merged;
  }

  /** What the tools that are on expect, each with its state as of `now`. */
  async listExpectations(now: number): Promise<IHeldExpectation[]> {
    const lists = await Promise.all([...this._providers].map(async ({ toolId, toolName, provider }) => {
      const held = await withTimeout(Promise.resolve().then(() => provider.list()), [] as readonly IToolExpectation[]);
      const out: IHeldExpectation[] = [];
      for (const e of Array.isArray(held) ? held : []) {
        if (!e || (typeof e.id !== 'string' && typeof e.id !== 'number')) continue;
        const objective = typeof e.objective === 'string' ? e.objective.trim() : '';
        if (!objective) continue;
        const dueAt = typeof e.dueAt === 'number' && Number.isFinite(e.dueAt) ? e.dueAt : undefined;
        const said = e.state === 'pending' || e.state === 'due' || e.state === 'met' || e.state === 'missed' ? e.state : undefined;
        out.push({
          id: `tool:${toolId}:${String(e.id)}`,
          objective,
          state: said ?? (dueAt !== undefined && dueAt <= now ? 'due' : 'pending'),
          toolId,
          toolName,
          ...(dueAt !== undefined ? { dueAt } : {}),
          ...(typeof e.detail === 'string' && e.detail ? { detail: e.detail } : {}),
          ...(typeof e.uri === 'string' && e.uri ? { uri: e.uri } : {}),
        });
      }
      return out;
    }));
    return lists.flat();
  }
}

/** A tool's own run of AI work, reported as it goes. */
export interface IToolRun {
  report(text: string, opts?: { kind?: 'note' | 'thought' | 'said' | 'action' | 'result'; isError?: boolean }): void;
  end(summary: string, outcome: { ok: boolean }): void;
}

/**
 * A tool reports a run of its own AI work as it goes: each report is in the
 * Record when it is made, and the end says how it ended.
 */
export function beginToolRun(append: (draft: IRecordDraft) => void, runId: string, toolId: string, label: string, track?: (runId: string, label?: string) => void): IToolRun {
  const name = typeof label === 'string' && label.trim() ? label.trim() : 'A run';
  const base = { origin: toolId, runId };
  let ended = false;
  append({ kind: 'wake', actor: toolId, text: `${name} began.`, data: { ...base, label: name } });
  track?.(runId, name);
  return {
    report: (text, opts) => {
      const words = typeof text === 'string' ? text.trim() : '';
      if (ended || !words) return;
      const kind = opts?.kind ?? 'note';
      append({
        kind,
        actor: kind === 'said' || kind === 'thought' || kind === 'action' ? 'companion' : toolId,
        text: words.slice(0, 4_000),
        data: { ...base, ...(opts?.isError ? { isError: true } : {}) },
      });
    },
    end: (summary, outcome) => {
      if (ended) return;
      ended = true;
      track?.(runId);
      const ok = outcome?.ok === true;
      const words = typeof summary === 'string' && summary.trim() ? summary.trim() : (ok ? 'It finished.' : 'It did not finish.');
      append({ kind: 'check', actor: toolId, text: `${name}: ${words.slice(0, 4_000)}`, data: { ...base, ok } });
    },
  };
}
