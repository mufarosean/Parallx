// practiceRecords.ts — a record of practice one tool kept, offered to the tool that keeps it from now on
//
// A tool that held problems, the work done on them and what that work earned
// offers its record here while it runs, to be read and never written. A tool
// that keeps such a record asks what is offered and takes it over. Neither
// names the other: the core defines the shape and the tools fill it
// (CLAUDE.md, the first principle).
//
// Ids are the giving tool's own and stable, so taking the record again finds
// what was taken before. Sheets and work are large, so problems and attempts
// come in pages; the rest comes whole. Extensions reach this as
// `api.records` (src/api/bridges/recordsBridge.ts).

import { createRegistry } from '../platform/registry.js';
import type { Event } from '../platform/events.js';
import type { IDisposable } from '../platform/lifecycle.js';

/** One problem. `changedAt` moves when its sheet was replaced by a newer version. */
export interface IRecordProblem {
  readonly id: number;
  readonly title: string;
  readonly question: string;
  readonly notes: string;
  /** The sheet, its solution included; empty when the problem keeps `givens` and `solution` apart. */
  readonly workbook: string;
  readonly givens: string;
  readonly solution: string;
  readonly solutionColumn: number;
  readonly solutionRow: number;
  readonly workRow: number;
  /** The reading it belongs to: the giving tool's key, and the name a person reads. */
  readonly group: string;
  readonly groupLabel: string;
  readonly source: string;
  readonly sourceLabel: string;
  readonly kind: string;
  readonly quadrant: number;
  readonly sheetName: string;
  readonly points: number | null;
  readonly recipe: string;
  readonly recipeGroup: string;
  readonly uri: string;
  readonly uriLabel: string;
  readonly page: number;
  /** The tags it came with (his own are in `IRecordMarks`). */
  readonly tags: readonly string[];
  readonly createdAt: number;
  readonly changedAt: number;
}

/** One time a problem was worked, or a rating it came with. */
export interface IRecordAttempt {
  readonly id: number;
  readonly problemId: number;
  readonly startedAt: number;
  readonly updatedAt: number;
  /** The sheet as he left it; empty when nothing was kept. */
  readonly work: string;
  /** easy | medium | hard, or empty. */
  readonly rating: string;
  readonly completed: boolean;
  readonly seconds: number;
  readonly quizId: string;
  /** The rating came with the file, not from work. */
  readonly imported: boolean;
  /** When a cell was first changed; 0 = never. */
  readonly workedAt: number;
  /** Unfinished work put aside by a later quiz; 0 = not. */
  readonly setAsideAt: number;
  readonly review: string;
}

export interface IRecordQuiz {
  readonly id: string;
  readonly name: string;
  readonly problemIds: readonly number[];
  readonly position: number;
  readonly skipped: readonly number[];
  readonly marked: readonly number[];
  readonly startedAt: number;
  readonly touchedAt: number;
  /** 0 while it is open. */
  readonly finishedAt: number;
  /** The group it was made on; empty for a quiz over several. */
  readonly group: string;
  /** Its time limit; 0 = none. */
  readonly minutes: number;
  /** What the quiz was opened for, as the asking tool named it. */
  readonly workKey: string;
}

/** What he put on problems, and what the work earned. */
export interface IRecordMarks {
  /** Every problem and attempt there is now, with what may be learnt about a problem after its sheet: one taken before and missing here was removed. */
  readonly problems: readonly { readonly id: number; readonly recipe: string; readonly recipeGroup: string; readonly points: number | null }[];
  readonly attemptIds: readonly number[];
  readonly stars: readonly { readonly problemId: number; readonly at: number }[];
  readonly tags: readonly { readonly problemId: number; readonly tag: string; readonly at: number }[];
  readonly notes: readonly { readonly problemId: number; readonly text: string; readonly at: number }[];
  /** Seconds by day, problem (0: a quiz's own screens) and quiz. */
  readonly time: readonly { readonly day: string; readonly problemId: number; readonly quizId: string; readonly seconds: number }[];
  /** The points an exam question lost, and why. */
  readonly grades: readonly { readonly problemId: number; readonly points: number; readonly lost: number; readonly cause: string; readonly at: number }[];
  /** Progress kept by day, as a share attempted and a score. */
  readonly history: readonly { readonly day: string; readonly attempted: number; readonly score: number; readonly source: string }[];
  readonly rewards: readonly { readonly id: string; readonly title: string; readonly xp: number; readonly at: number }[];
  readonly cashOuts: readonly { readonly id: number; readonly at: number; readonly xp: number; readonly cents: number }[];
  /** The problems whose work earns XP. */
  readonly earningIds: readonly number[];
  /** Work from this moment on earns XP; 0 = all of it. */
  readonly earnsFrom: number;
  /** XP earned by rules that end with the giving tool, as one sum. */
  readonly fixedXp: number;
  /** What he set XP to be worth, in dollars per 100; 0 or left out: nothing. */
  readonly cashRate?: number;
}

export interface IPracticeRecord {
  /** Stable, unique across tools: `<tool>.<store>`. */
  readonly id: string;
  readonly toolId: string;
  /** The progress provider whose groups these are, when the tool has one: a group tied by hand there is tied here. */
  readonly groupsOf?: string;
  /** Moves whenever anything below may have changed: equal, there is nothing new to take. */
  version(): Promise<string>;
  /** Problems with an id above `after`, or with a sheet replaced since `changedSince`, by id, at most `limit`. */
  problems(after: number, limit: number, changedSince?: number): Promise<readonly IRecordProblem[]>;
  /** Attempts touched after `since`, or at `since` with an id above `after`: oldest change first, at most `limit`. */
  attempts(since: number, after: number, limit: number): Promise<readonly IRecordAttempt[]>;
  quizzes(): Promise<readonly IRecordQuiz[]>;
  marks(): Promise<IRecordMarks>;
  onDidChange(listener: () => void): IDisposable;
}

const registry = createRegistry<IPracticeRecord>();

/** Fires when a record is offered or withdrawn. */
export const onDidChangePracticeRecords: Event<void> = registry.onDidChange;

export function listPracticeRecords(): readonly IPracticeRecord[] {
  return registry.list();
}

export function offerPracticeRecord(record: IPracticeRecord): IDisposable {
  if (!record || typeof record.id !== 'string' || !record.id.trim()) throw new Error('[practiceRecords] A record needs an id.');
  return registry.register(record.id, record);
}
