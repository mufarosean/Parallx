// companionRuns.ts — the Record read as runs: one for each, with its
// steps in plain words.
//
// Pure: it takes entries of the Record and what is expected, and gives what
// the Companion page draws. A run is an attempt at an expectation, or a
// background run with its own id, or a tool's own run of AI work.

import type { IExpectationView, IRecordEntry } from './companionTypes.js';
import { appDateString, appTimeString } from '../../platform/localTime.js';

export type RunState = 'running' | 'done' | 'not-done' | 'taken-back';

export interface IRunStep {
  /** The Record entry it is drawn from. */
  readonly entryId: number;
  readonly kind: 'did' | 'failed' | 'said' | 'you' | 'checked' | 'now';
  readonly text: string;
}

export interface IRunCard {
  /** The run's first entry: its number, stable while the Record is kept. */
  readonly n: number;
  readonly key: string;
  readonly name: string;
  readonly state: RunState;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly attemptId?: string;
  readonly runId?: string;
  readonly steps: readonly IRunStep[];
  /** Every entry of the run, in order. */
  readonly entries: readonly IRecordEntry[];
  /** Captures of calls that changed something and have not been taken back. */
  readonly undoable: readonly string[];
  /** The words of the last refusal to take it back, while that stands. */
  readonly refusal?: string;
  /** The attempt's latest try (always true for a run that is not a try at an expectation). */
  readonly latest: boolean;
  /** Not done, and can be handed to chat or spoken to. */
  readonly canContinue: boolean;
  /** What the app found when it checked, or why it is not done. */
  readonly outcome?: string;
}

const STEP_MAX = 160;

/** A length of time in words: "under a minute", "4 min", "1 h 12 min". */
export function durationWords(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return 'under a minute';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/**
 * When a run happened and how long it took, on the app's clock: "Wed, Dec 9,
 * 5:37 AM · took 4 min", or while it runs, "… · running for 2 min".
 */
export function runWhenWords(card: Pick<IRunCard, 'startedAt' | 'endedAt' | 'state'>, now: number): string {
  const day = appDateString(card.startedAt, { weekday: 'short', month: 'short', day: 'numeric' });
  const time = appTimeString(card.startedAt, { hour: 'numeric', minute: '2-digit' });
  const length = card.state === 'running'
    ? `running for ${durationWords(now - card.startedAt)}`
    : `took ${durationWords(card.endedAt - card.startedAt)}`;
  return `${day}, ${time} · ${length}`;
}

export function firstLine(text: string): string {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  return line.length > STEP_MAX ? `${line.slice(0, STEP_MAX - 1)}…` : line;
}

/** A tool's id as words, for a call whose result says nothing: canvas_add_database_row → "Add database row". */
export function toolWords(tool: string): string {
  const parts = tool.replace(/[._-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().split(/\s+/);
  const words = (parts.length > 1 ? parts.slice(1) : parts).join(' ').toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : tool;
}

function keyOf(entry: IRecordEntry): string | undefined {
  if (entry.attemptId) return `a:${entry.attemptId}`;
  const runId = entry.data?.['runId'];
  return typeof runId === 'string' && runId ? `r:${runId}` : undefined;
}

function stepOf(entry: IRecordEntry): IRunStep | undefined {
  const mine = entry.actor === 'owner';
  switch (entry.kind) {
    case 'result': {
      const tool = typeof entry.data?.['tool'] === 'string' ? entry.data['tool'] as string : '';
      const failed = entry.data?.['isError'] === true;
      const line = firstLine(entry.text) || (tool ? toolWords(tool) : '');
      if (!line) return undefined;
      return { entryId: entry.id, kind: failed ? 'failed' : 'did', text: failed ? `Could not: ${line}` : line };
    }
    case 'said': {
      const line = firstLine(entry.text);
      return line ? { entryId: entry.id, kind: mine ? 'you' : 'said', text: mine ? `You: ${line}` : line } : undefined;
    }
    case 'check': {
      const line = firstLine(entry.text);
      return line ? { entryId: entry.id, kind: 'checked', text: line } : undefined;
    }
    case 'note': {
      // A tool's own report of its work is a step; his words are his; the app's notes are in Every Step.
      if (entry.data?.['undid'] || entry.data?.['undoRefused'] || entry.data?.['verdict']) return undefined;
      if (entry.actor === 'app') return undefined;
      const line = firstLine(entry.text);
      return line ? { entryId: entry.id, kind: mine ? 'you' : 'did', text: mine ? `You: ${line}` : line } : undefined;
    }
    default:
      break;
  }
  // A tool's own run reports in its own kinds: each report is a step. (In a
  // run of the model, a thought or a call is not: its result is.)
  if ((entry.kind === 'action' || entry.kind === 'thought') && isToolsOwnRun(entry)) {
    const line = firstLine(entry.text);
    return line ? { entryId: entry.id, kind: 'did', text: line } : undefined;
  }
  return undefined;
}

/** An entry of a tool's own run of AI work: it has the run's id, and belongs to no chat session and no attempt. */
function isToolsOwnRun(entry: IRecordEntry): boolean {
  const runId = entry.data?.['runId'];
  return !entry.attemptId && typeof runId === 'string' && !runId.startsWith('run:');
}

function nameOf(entries: readonly IRecordEntry[], view: IExpectationView | undefined): string {
  if (view?.objective) return view.objective;
  for (const e of entries) {
    const label = e.data?.['label'];
    if (typeof label === 'string' && label.trim()) return label.trim();
  }
  const wake = entries.find((e) => e.kind === 'wake');
  const said = wake ? firstLine(wake.text).replace(/\s+began(\s+\(.*\))?\.?$/, '') : '';
  return said || 'A background run';
}

/**
 * The runs in these entries, newest first. `live` holds the attempts and run
 * ids being followed now.
 */
export function buildRuns(
  entries: readonly IRecordEntry[],
  views: readonly IExpectationView[],
  live: ReadonlyArray<{ attemptId?: string; runId?: string }>,
): IRunCard[] {
  const groups = new Map<string, IRecordEntry[]>();
  // Each try at an expectation is a run of its own: a new one begins where the loop woke for it.
  const tryOf = new Map<string, number>();
  for (const e of entries) {
    let key = keyOf(e);
    if (!key) continue;
    if (e.attemptId) {
      if (e.kind === 'wake' && typeof e.data?.['tries'] === 'number') tryOf.set(key, (tryOf.get(key) ?? 0) + 1);
      key = `${key}#${Math.max(1, tryOf.get(key) ?? 1)}`;
    }
    const list = groups.get(key);
    if (list) list.push(e); else groups.set(key, [e]);
  }
  const liveKeys = new Set<string>();
  for (const l of live) { if (l.attemptId) liveKeys.add(`a:${l.attemptId}`); if (l.runId) liveKeys.add(`r:${l.runId}`); }
  const lastTry = (attemptKey: string): string => `${attemptKey}#${Math.max(1, tryOf.get(attemptKey) ?? 1)}`;

  // What was taken back, and the last refusal, are known for the attempt as a whole: his note of it sits with the latest try.
  const takenOf = new Map<string, Set<string>>();
  for (const [key, list] of groups) {
    const whole = key.startsWith('a:') ? key.slice(0, key.lastIndexOf('#')) : key;
    const set = takenOf.get(whole) ?? new Set<string>();
    for (const e of list) { const undid = e.data?.['undid']; if (Array.isArray(undid)) for (const c of undid) set.add(String(c)); }
    takenOf.set(whole, set);
  }

  const cards: IRunCard[] = [];
  for (const [key, list] of groups) {
    const attemptId = key.startsWith('a:') ? key.slice(2, key.lastIndexOf('#')) : undefined;
    const runId = key.startsWith('r:') ? key.slice(2) : undefined;
    // Only the latest try stands for the attempt as it is now; an earlier one was not done, and was tried again.
    const latest = !attemptId || lastTry(`a:${attemptId}`) === key;
    const view = attemptId && latest ? views.find((v) => v.attemptId === attemptId) : undefined;
    const expectation = attemptId ? views.find((v) => attemptId.startsWith(`${v.id}@`)) : undefined;

    const taken = takenOf.get(key.startsWith('a:') ? key.slice(0, key.lastIndexOf('#')) : key) ?? new Set<string>();
    let refusal: string | undefined;
    for (const e of list) {
      if (Array.isArray(e.data?.['undid'])) refusal = undefined;
      if (e.data?.['undoRefused'] === true) refusal = e.text;
    }
    const captures = list
      .filter((e) => e.kind === 'result' && typeof e.data?.['capture'] === 'string' && Number(e.data?.['changes'] ?? 0) > 0)
      .map((e) => e.data!['capture'] as string);
    const undoable = captures.filter((c) => !taken.has(c));

    const checks = list.filter((e) => e.kind === 'check');
    const lastCheck = checks[checks.length - 1];
    const toolEnded = lastCheck && typeof lastCheck.data?.['ok'] === 'boolean' ? lastCheck.data['ok'] as boolean : undefined;
    const running = view?.running === true || (latest && liveKeys.has(attemptId ? `a:${attemptId}` : key));
    const allTaken = captures.length > 0 && undoable.length === 0;

    let state: RunState;
    if (running) state = 'running';
    else if (view?.state === 'void' || allTaken) state = 'taken-back';
    else if (attemptId && !latest) state = 'not-done';
    else if (attemptId) state = view ? (view.state === 'met' || view.state === 'unchecked' ? 'done' : 'not-done') : (lastCheck && /^Done/.test(lastCheck.text) ? 'done' : lastCheck ? 'not-done' : 'done');
    else if (toolEnded !== undefined) state = toolEnded ? 'done' : 'not-done';
    else state = list.some((e) => e.kind === 'result' && e.data?.['isError'] === true) && !list.some((e) => e.kind === 'said' && e.actor === 'companion') ? 'not-done' : 'done';

    const steps: IRunStep[] = [];
    for (const e of list) { const s = stepOf(e); if (s) steps.push(s); }
    if (running) {
      const last = list[list.length - 1];
      if (last && (last.kind === 'action' || last.kind === 'intent')) {
        const tool = typeof last.data?.['tool'] === 'string' ? last.data['tool'] as string : '';
        if (tool) steps.push({ entryId: last.id, kind: 'now', text: `${toolWords(tool)}…` });
      }
    }

    cards.push({
      n: list[0].id,
      key,
      name: nameOf(list, expectation ?? view),
      state,
      startedAt: list[0].ts,
      endedAt: list[list.length - 1].ts,
      ...(attemptId ? { attemptId } : {}),
      ...(runId ? { runId } : {}),
      steps,
      entries: list,
      undoable,
      ...(refusal && undoable.length > 0 ? { refusal } : {}),
      canContinue: !!attemptId && latest && !running && view?.state === 'due',
      latest,
      ...(view?.reason && state === 'not-done' ? { outcome: view.reason } : {}),
    });
  }
  return cards.sort((a, b) => b.n - a.n);
}

/** A run's state, in words. */
export function stateWords(state: RunState): string {
  return state === 'running' ? 'Running' : state === 'done' ? 'Done' : state === 'taken-back' ? 'Taken back' : 'Not done';
}

/** When something is due, in words a person would say. */
export function dueWords(dueAt: number | undefined, state: string, now: number): string {
  if (state === 'due' || state === 'missed') return state === 'missed' ? 'Missed' : 'Due';
  if (dueAt === undefined) return 'Coming';
  const days = Math.round((new Date(dueAt).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  const time = new Date(dueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days <= 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days < 7) return `${new Date(dueAt).toLocaleDateString([], { weekday: 'short' })} ${time}`;
  if (days < 60) return new Date(dueAt).toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${days} days`;
}
