// progressProviders.ts — how far along a tool's items are, offered to any tool that shows progress
//
// A tool whose items are worked and rated (problems, cards, drills) registers
// a provider while it runs; a tool that shows progress lists whatever
// providers it finds. Neither names the other: the core defines the shape and
// the tools fill it (CLAUDE.md, the first principle). Every provider speaks
// the same four states, so a reader can draw one bar for any of them:
// good, middling, poor, and the rest (not worked yet). The words a person
// reads for them are the provider's own ("Easy", "Medium", "Hard",
// "Not rated"). Groups whose items overlap are counted together by the
// provider (`count`), never added by the reader. Turned off, a tool's provider goes with its subscriptions and
// `onDidChangeProgressProviders` fires, so a reader drops its bars at once.
//
// Module-global registry (providers survive activation order). Built-ins
// import it; extensions reach the same live object through the core command
// `progress.getRegistry` (src/commands/progressCommands.ts), which returns
// `{ register, list, onDidChange }`.

import { createRegistry } from '../platform/registry.js';
import type { Event } from '../platform/events.js';
import type { IDisposable } from '../platform/lifecycle.js';

/** The four states every provider counts in, best first; `rest` is what has not been worked. */
export type ProgressState = 'good' | 'middling' | 'poor' | 'rest';
export const PROGRESS_STATES: readonly ProgressState[] = ['good', 'middling', 'poor', 'rest'];

/** The provider's own word for each state, as a person reads it. */
export type ProgressWords = Readonly<Record<ProgressState, string>>;

/**
 * One group of a provider's items (a paper, a tag, a deck) with its counts.
 * The rest is `total` minus the three. `group` is the provider's own key for
 * `open`; `label` is the name a person reads.
 */
export interface IProgressGroup {
  readonly group: string;
  readonly label: string;
  readonly total: number;
  readonly good: number;
  readonly middling: number;
  readonly poor: number;
}

/** Counts with no group to belong to: a set of groups taken together. */
export type IProgressCounts = Pick<IProgressGroup, 'total' | 'good' | 'middling' | 'poor'>;

/** The kinds of planned work a provider can hold: problems to work, cards to go through, a quiz of a series it made, a whole practice exam. */
export type ProgressWorkKind = 'problems' | 'cards' | 'quiz' | 'exam';

/**
 * Items the provider chooses itself, because only it knows which they are:
 * 'new' (never worked, spread evenly over the groups), 'starred' (the ones
 * the person marked to keep) or 'due' (worked before, and time to come back
 * to).
 */
export type ProgressPick = 'new' | 'starred' | 'due';

export interface IProgressProvider {
  /** Stable, unique across tools: `<tool>.<store>`. */
  readonly id: string;
  /** The kind of item it counts, plural, as a heading: "Problems", "Cards". */
  readonly displayName: string;
  /** The tool that registered it. */
  readonly toolId: string;
  readonly words: ProgressWords;
  /** Every group with its counts as they are now. */
  groups(): Promise<IProgressGroup[]> | IProgressGroup[];
  /** Fires when any count may have changed. */
  onDidChange(listener: () => void): IDisposable;
  /**
   * These groups taken together, each item counted once. A provider whose
   * groups can share items (a card in its deck and in each of its tags) gives
   * it, because their counts cannot be added; a reader that shows several
   * groups as one asks here. Without it the groups share nothing and a reader
   * adds them.
   */
  count?(groups: readonly string[]): Promise<IProgressCounts> | IProgressCounts;
  /**
   * The kinds of planned work its items are. A reader sends a task of a kind
   * only to a provider that names it here (a task of cards never opens
   * another tool's problems); a provider that names none is sent no task.
   */
  readonly workKinds?: readonly ProgressWorkKind[];
  /** Show the items of these groups in that state where they live, all of them together. Resolves false when it could not. */
  open?(groups: readonly string[], state: ProgressState): Promise<boolean>;
  /**
   * Open a piece of planned work where it is done (a task of a plan): the
   * provider does it when the work is of its kind, and resolves false when it
   * is not, or it has nothing to open. A reader asks each provider in turn.
   */
  openWork?(work: IProgressWork): Promise<boolean>;
  /**
   * How much of these groups there is, in the tool's own words, short enough
   * to sit after a door's word: "3 due of 4", "2 recipes". A reader shows it
   * as it is and counts nothing from it; without it a reader says it from
   * the counts. Resolves '' when there is nothing to say.
   */
  figure?(groups: readonly string[]): Promise<string>;
  /**
   * What the tool keeps by name for these groups and opens one at a time (a
   * quiz saved to one paper): `id` is the tool's own and comes back in
   * `openWork({ what: 'saved', id })`; `label` is its name as a person reads
   * it; `done` when it is finished. A reader lists them with the group's door.
   */
  saved?(groups: readonly string[]): Promise<IProgressSaved[]>;
  /**
   * The action, in the tool's words and Title Case, that starts something
   * new on a door's groups (`openWork({ what: 'new' })`): "New Quiz". A
   * reader whose door carries on what the tool saved and left open offers it
   * beside that, so something new can still be started.
   */
  readonly newLabel?: string;
  /** What one thing it saved is called on the button that opens it, beside the door: "Quiz". Without it, the thing's own name. */
  readonly savedLabel?: string;
  /**
   * Take new items another tool made (cards of what a person got wrong
   * elsewhere) into a collection of the provider's named `into`, made when it is
   * missing, and resolve how many were taken. A reader hands them only to a
   * provider that names their kind in `workKinds`, and names no tool to do
   * it. Turned off, the provider goes and so does the reader's action.
   */
  addItems?(into: string, items: readonly IProgressNewItem[]): Promise<number>;
  /**
   * The series of quizzes it has made (a provider with 'quiz' in
   * `workKinds`): how many there are and how many items one holds; null when
   * it has made none. A reader lays that many on its days and opens the k-th
   * with `openWork({ what: 'quiz', index: k, of })`.
   */
  series?(): Promise<IProgressSeries | null>;
  /**
   * The names of the whole practice exams it holds (a provider with 'exam'
   * in `workKinds`), as a person reads them. A reader opens one with
   * `openWork({ what: 'exam', title: <the name>, minutes })`.
   */
  exams?(): Promise<readonly string[]>;
  /** Where `addItems` puts them, as a person reads it after "to": "My Decks". A reader names its action with it. */
  readonly addLabel?: string;
}

/**
 * An item handed to `addItems`: what is asked and its answer. A sender may
 * add what else it knows (tags, where it came from); a provider takes what
 * it understands and leaves the rest.
 */
export interface IProgressNewItem {
  readonly prompt: string;
  readonly answer: string;
  readonly tags?: readonly string[];
  readonly [more: string]: unknown;
}

/** A series of quizzes a tool made: how many, and how many items one of them holds. */
export interface IProgressSeries {
  readonly of: number;
  readonly items: number;
}

/** A thing a tool keeps for some of its groups, opened by `openWork({ what: 'saved', id })`. */
export interface IProgressSaved {
  readonly id: string;
  readonly label: string;
  /** Where it was left, short, and what tells it from another of its name: "2 of 4", "1 of 4, started 7 Dec, 14:05". */
  readonly detail?: string;
  readonly done: boolean;
}

/**
 * A piece of work a reader asks a tool to open. `what` is the kind of work:
 * 'problems' (these groups' items; `from` to `to` in the provider's own
 * order, numbered from 1, all when there is no range; `count` of them drawn
 * at random instead; `state` only those in that state; `pick` the ones the
 * provider chooses, `count` of them at most, `tag` only those carrying it),
 * 'exam' (the practice exam named by `title`, whole, with `minutes` on its
 * clock), 'cards' (these
 * groups' cards, the same way), 'quiz' (the `index`-th of a series of `of`,
 * both from 1, that the provider made); and, from a door of the reader's
 * (a paper and the groups tied to it), 'items' (these groups' items shown
 * where the tool shows them: a review of a tag's cards, the recipes of a
 * paper), 'new' (a new piece of work on these groups, kept as theirs: a quiz
 * on one paper) or 'saved' (the thing `saved` listed under `id`, opened
 * where it was left). 'problems', 'cards', 'quiz' and 'exam' are what `workKinds`
 * names; the last three need no declaring, and a tool that has no such view
 * resolves false.
 */
export interface IProgressWork {
  readonly what: ProgressWorkKind | 'items' | 'new' | 'saved';
  /** 'saved' only: the id `saved` gave. */
  readonly id?: string;
  readonly groups?: readonly string[];
  readonly from?: number;
  readonly to?: number;
  readonly count?: number;
  readonly state?: ProgressState;
  readonly index?: number;
  readonly of?: number;
  /** The words of the task, for the name of what opens. */
  readonly title?: string;
  /** 'problems' only: the ones the provider chooses. */
  readonly pick?: ProgressPick;
  /** With `pick`: only items carrying this tag. */
  readonly tag?: string;
  /** 'exam' only: the minutes on its clock; none when left out. */
  readonly minutes?: number;
  /**
   * The reader's own name for this piece of work. What was opened for it is
   * kept, so the same key opens the same items again, where they were left.
   */
  readonly key?: string;
}

/** The live object `progress.getRegistry` returns to extensions. */
export interface IProgressProviderRegistry {
  register(provider: IProgressProvider): IDisposable;
  list(): readonly IProgressProvider[];
  onDidChange: Event<void>;
}

const registry = createRegistry<IProgressProvider>();

/** Fires when a provider is registered, replaced or disposed. */
export const onDidChangeProgressProviders: Event<void> = registry.onDidChange;

export function listProgressProviders(): readonly IProgressProvider[] {
  return registry.list();
}

/**
 * Register a provider. The same id again replaces the earlier provider
 * (with a warning); disposing the earlier one afterwards leaves the
 * replacement in place.
 */
export function registerProgressProvider(provider: IProgressProvider): IDisposable {
  if (!provider || typeof provider.id !== 'string' || !provider.id.trim()) {
    throw new Error('[progressProviders] A provider needs an id.');
  }
  if (typeof provider.groups !== 'function') {
    throw new Error(`[progressProviders] Provider "${provider.id}" needs a groups() function.`);
  }
  if (typeof provider.onDidChange !== 'function') {
    throw new Error(`[progressProviders] Provider "${provider.id}" needs an onDidChange event.`);
  }
  if (registry.get(provider.id)) {
    console.warn(`[progressProviders] Provider "${provider.id}" registered twice; the later one replaces the earlier.`);
  }
  return registry.register(provider.id, provider);
}

/**
 * A group's counts made safe to draw: whole numbers, none below zero, and the
 * three never more than the total (a provider that miscounts cannot make a
 * bar longer than its items). Returns [good, middling, poor, rest].
 */
export function progressCounts(group: IProgressCounts): [number, number, number, number] {
  const whole = (v: unknown): number => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
  const total = whole(group.total);
  const good = Math.min(whole(group.good), total);
  const middling = Math.min(whole(group.middling), total - good);
  const poor = Math.min(whole(group.poor), total - good - middling);
  return [good, middling, poor, total - good - middling - poor];
}

/** One live object, so a consumer holding it sees every later registration. */
export const progressProviderRegistry: IProgressProviderRegistry = Object.freeze({
  register: registerProgressProvider,
  list: listProgressProviders,
  onDidChange: onDidChangeProgressProviders,
});
