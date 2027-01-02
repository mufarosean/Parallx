// companionSteps.ts — a run as the AI told it: each thing it said, with what
// it did under it.
//
// Pure: it takes one run's entries of the Record and gives what Companion
// draws when the run is opened. A sentence of the AI starts a step; the calls
// after it are that step's items, in the words their tools gave (or words made
// from what was asked). Where a call failed, the item says why.

import { errorWords, guessWords, type IToolCallWords } from '../toolCallWords.js';
import type { IRunCard } from './companionRuns.js';
import type { IRecordEntry } from './companionTypes.js';

export interface IRunItem {
  /** The Record entry it stands on: stable while the run grows. */
  readonly id: number;
  readonly kind: 'call' | 'thought' | 'told' | 'you' | 'note';
  readonly icon: string;
  readonly what: string;
  readonly where?: string;
  /** Why it failed; an item with this is trouble. */
  readonly why?: string;
  /** Going now. */
  readonly running?: boolean;
  /** What the call was given, and what came back: the raw text. */
  readonly asked?: string;
  readonly got?: string;
  /** The entry to take back, while what the call changed stands. */
  readonly undo?: number;
}

export interface IRunStage {
  readonly id: number;
  /** The AI's words, whole. Empty when it said nothing before it acted. */
  readonly text: string;
  readonly items: readonly IRunItem[];
  /** "3 searches", "1 page, 2 searches". */
  readonly count: string;
  readonly trouble: boolean;
}

export interface IRunMade { readonly id: number; readonly text: string; readonly uri?: string; readonly command?: string; readonly commandArgs?: readonly unknown[] }

export interface IRunStory {
  readonly stages: readonly IRunStage[];
  /** What the run made or changed that still stands, each once. */
  readonly made: readonly IRunMade[];
  /** "1 page could not be read", or nothing. */
  readonly trouble?: string;
  /** What the app said of a job that was not done, when it checked or when the run ended. */
  readonly ended?: string;
}

interface Call { words: IToolCallWords; failed: boolean }

/** What a run answers when it looked and had nothing to do or say. */
const SILENT = /^\W*(NOOP|NOTHING)\W*$/;
const STEP: readonly [string, string] = ['step', 'steps'];

function plural(n: number, noun: readonly [string, string]): string { return `${n} ${n === 1 ? noun[0] : noun[1]}`; }

function wordsFor(tool: string, args: Readonly<Record<string, unknown>> | undefined, kept: unknown): IToolCallWords {
  const said = kept && typeof kept === 'object' ? kept as IToolCallWords : {};
  const guess = guessWords(tool, args);
  return { ...said, what: said.what ?? guess.what, ...(said.what ? {} : { where: said.where ?? guess.where }) };
}

function rawArgs(args: unknown): string | undefined {
  if (!args || typeof args !== 'object') return undefined;
  const lines = Object.entries(args).map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
  return lines.length > 0 ? lines.join('\n') : undefined;
}

function tally(calls: readonly Call[]): string {
  const by = new Map<string, { noun: readonly [string, string]; n: number }>();
  for (const c of calls) {
    const noun = c.words.noun ?? STEP;
    const had = by.get(noun[1]);
    if (had) had.n++; else by.set(noun[1], { noun, n: 1 });
  }
  return [...by.values()].map((v) => plural(v.n, v.noun)).join(', ');
}

/** What went wrong in all, in one line; the last reason when nothing can be counted. */
function troubleWords(calls: readonly Call[]): string | undefined {
  const bad = calls.filter((c) => c.failed);
  if (bad.length === 0) return undefined;
  const { noun, failed } = bad[0].words;
  const alike = bad.every((c) => c.words.failed === failed && c.words.noun?.[1] === noun?.[1]);
  return alike && noun && failed ? `${plural(bad.length, noun)} ${failed}` : `${plural(bad.length, STEP)} did not work`;
}

/** One run, read for the page. */
export function buildStory(card: Pick<IRunCard, 'entries' | 'undoable' | 'state'>): IRunStory {
  type Draft = { id: number; text: string; items: IRunItem[]; calls: Call[] };
  const stages: Draft[] = [];
  const calls: Call[] = [];
  const made: IRunMade[] = [];
  const undoable = new Set(card.undoable);
  // Calls begun and not yet answered, by tool: a result takes the oldest of its tool.
  const open: { tool: string; args?: Record<string, unknown>; item: number; stage: Draft; entry: IRecordEntry }[] = [];
  let thoughts: IRunItem[] = [];

  const stageFor = (id: number): Draft => {
    if (stages.length === 0) stages.push({ id, text: '', items: [], calls: [] });
    const stage = stages[stages.length - 1];
    if (thoughts.length > 0) { stage.items.push(...thoughts); thoughts = []; }
    return stage;
  };
  const sentence = (id: number, text: string): Draft => {
    const stage: Draft = { id, text, items: thoughts, calls: [] };
    thoughts = [];
    stages.push(stage);
    return stage;
  };
  const ownRun = (e: IRecordEntry): boolean => {
    const runId = e.data?.['runId'];
    return !e.attemptId && typeof runId === 'string' && !runId.startsWith('run:');
  };

  for (const e of card.entries) {
    const text = e.text.trim();
    const d = e.data ?? {};
    if (ownRun(e)) {
      // A tool's own run of AI work says each line itself.
      if (e.kind === 'wake' || !text) continue;
      const failed = d['isError'] === true || (e.kind === 'check' && d['ok'] === false);
      const stage = sentence(e.id, text);
      if (failed && e.kind !== 'check') { const c = { words: {}, failed: true }; stage.calls.push(c); calls.push(c); stage.items.push({ id: e.id, kind: 'note', icon: 'triangle-alert', what: errorWords(text), why: errorWords(text) }); stage.text = ''; }
      continue;
    }
    switch (e.kind) {
      case 'brief':
        if (text) thoughts.push({ id: e.id, kind: 'told', icon: 'scroll-text', what: 'What it was told', got: text });
        break;
      case 'thought':
        if (text) thoughts.push({ id: e.id, kind: 'thought', icon: 'brain', what: 'Thought', got: text });
        break;
      case 'said':
        if (!text || SILENT.test(text)) break;
        if (e.actor === 'owner') stageFor(e.id).items.push({ id: e.id, kind: 'you', icon: 'message-square', what: text, where: 'You' });
        else sentence(e.id, text);
        break;
      case 'action': {
        const tool = typeof d['tool'] === 'string' ? d['tool'] : text;
        const args = d['args'] as Record<string, unknown> | undefined;
        const stage = stageFor(e.id);
        const words = wordsFor(tool, args, undefined);
        stage.items.push({ id: e.id, kind: 'call', icon: 'loader-circle', what: words.what!, ...(words.where ? { where: words.where } : {}), running: true, asked: rawArgs(args) });
        open.push({ tool, args, item: stage.items.length - 1, stage, entry: e });
        break;
      }
      case 'result': {
        const tool = typeof d['tool'] === 'string' ? d['tool'] : e.actor;
        const at = open.findIndex((o) => o.tool === tool);
        const call = at >= 0 ? open.splice(at, 1)[0] : undefined;
        const stage = call?.stage ?? stageFor(e.id);
        const words = wordsFor(tool, call?.args, d['words']);
        const failed = d['isError'] === true;
        const capture = typeof d['capture'] === 'string' ? d['capture'] : undefined;
        const why = failed ? words.why ?? errorWords(e.text) : undefined;
        const item: IRunItem = {
          id: call?.entry.id ?? e.id, kind: 'call',
          icon: failed ? 'triangle-alert' : words.icon ?? 'wrench',
          what: words.what!, ...(words.where ? { where: words.where } : {}), ...(why ? { why } : {}),
          ...(call ? { asked: rawArgs(call.args) } : {}), got: e.text,
          ...(capture && undoable.has(capture) ? { undo: e.id } : {}),
        };
        if (call) stage.items[call.item] = item; else stage.items.push(item);
        const c = { words, failed };
        stage.calls.push(c); calls.push(c);
        const changed = Number(d['changes'] ?? 0) > 0;
        if (!failed && (words.made || changed) && (!capture || undoable.has(capture))) {
          const line = words.made ?? words.what!;
          const had = made.findIndex((m) => m.text === line);
          if (had >= 0) made.splice(had, 1);
          made.push({ id: e.id, text: line, ...(words.uri ? { uri: words.uri } : {}), ...(words.command ? { command: words.command, commandArgs: words.commandArgs ?? [] } : {}) });
        }
        break;
      }
      case 'check':
        if (text && d['unchecked'] !== true) sentence(e.id, text);
        break;
      case 'note':
        if (text && !d['verdict']) stageFor(e.id).items.push({ id: e.id, kind: e.actor === 'owner' ? 'you' : 'note', icon: e.actor === 'owner' ? 'message-square' : 'circle-dot', what: text });
        break;
      default:
        break; // why it woke; what it meant to do is the call itself
    }
  }
  if (thoughts.length > 0) stageFor(thoughts[0].id);
  // A call still open once the run is over was cut off: it is not going any more.
  if (card.state !== 'running') {
    for (const o of open) {
      o.stage.items[o.item] = { ...o.stage.items[o.item], icon: 'triangle-alert', running: false, why: 'It was stopped before it answered.' };
      const c = { words: {}, failed: true };
      o.stage.calls.push(c); calls.push(c);
    }
  }
  const trouble = troubleWords(calls);
  const end = [...card.entries].reverse().find((e) => e.kind === 'check');
  const ended = end && (end.data?.['ok'] === false || end.data?.['met'] === false) && end.data?.['unchecked'] !== true ? end.text.trim() : '';
  return {
    stages: stages.map((s) => ({
      id: s.id, text: s.text, items: s.items,
      count: tally(s.calls), trouble: s.items.some((i) => !!i.why),
    })),
    made,
    ...(trouble ? { trouble } : {}),
    ...(ended ? { ended } : {}),
  };
}

/** A run that looked and found nothing to do or say: nothing made, nothing failed, no words for him. */
export function isQuiet(card: Pick<IRunCard, 'entries' | 'undoable' | 'state'>): boolean {
  if (card.state !== 'done') return false;
  if (card.entries.some((e) => e.data?.['isError'] === true || Number(e.data?.['changes'] ?? 0) > 0 || !!(e.data?.['words'] as IToolCallWords | undefined)?.made)) return false;
  const last = [...card.entries].reverse().find((e) => e.kind === 'said' && e.actor === 'companion' && e.text.trim());
  return !last || SILENT.test(last.text);
}

/** What a heartbeat's look came to, as its own line: what it said, or what went wrong. */
export function lookWords(card: Pick<IRunCard, 'entries'>): string {
  const said = [...card.entries].reverse().find((e) => e.kind === 'said' && e.actor === 'companion' && e.text.trim() && !SILENT.test(e.text));
  const line = said?.text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  return line.replace(/^(?:NOTE|ACT|NOTIFY):\s*/, '') || 'Heartbeat';
}

/** Who started a run, for the filter: the heartbeat, a routine or a refresh, a helper. */
export function startedBy(card: Pick<IRunCard, 'entries' | 'attemptId'>): 'heartbeat' | 'routines' | 'helpers' | 'tools' {
  if (card.attemptId) return 'routines';
  if (card.entries.some((e) => e.data?.['origin'] === 'companion' && e.data?.['label'] === 'Noticing')) return 'heartbeat';
  const origin = String(card.entries.find((e) => e.data?.['origin'])?.data?.['origin'] ?? '');
  if (origin === 'heartbeat') return 'heartbeat';
  if (origin === 'subagent') return 'helpers';
  return ['workflow', 'cron', 'dashboard'].includes(origin) ? 'routines' : 'tools';
}

/** A run's name as he knows it: "[dashboard · News brief · San Antonio, Texas]" → "News brief". */
export function plainName(name: string): string {
  const m = /^\[([^\]]+)\]$/.exec(name.trim());
  if (!m) return name === 'The heartbeat' ? 'Heartbeat' : name;
  const parts = m[1].split(' · ');
  return parts.length > 1 ? parts.slice(1, 2).join('') || name : parts[0];
}
