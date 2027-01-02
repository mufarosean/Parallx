// companionTypes.ts — the shapes of the companion's state (docs/AUTONOMY.md).
//
// The companion is what persists between model calls: one ordered Record of
// what happened, and expectations, each with a state for the period it is in.

import type { AutomationScheduleSpec } from '../../openclaw/cronScheduleSpec.js';

/** What an entry of the Record is. */
export type RecordKind =
  | 'wake'    // why the loop woke
  | 'brief'   // what the companion was told before it began
  | 'thought' // the model's reasoning, as it streams
  | 'intent'  // what it means to do, written before it does it
  | 'action'  // a tool call starting
  | 'result'  // what the tool gave back
  | 'check'   // what the app found when it checked the outcome
  | 'said'    // words: the model's to him, or his to it
  | 'note';   // anything else worth keeping

/** 'companion', 'owner', 'app', or the id of the tool that speaks. */
export type RecordActor = string;

export interface IRecordEntry {
  readonly id: number;
  readonly ts: number;
  readonly kind: RecordKind;
  readonly actor: RecordActor;
  readonly text: string;
  readonly expectationId?: string;
  readonly attemptId?: string;
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface IRecordDraft {
  readonly kind: RecordKind;
  readonly actor: RecordActor;
  readonly text: string;
  readonly expectationId?: string;
  readonly attemptId?: string;
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface IRecordQuery {
  readonly attemptId?: string;
  readonly expectationId?: string;
  /** Entries after this one. */
  readonly sinceId?: number;
  readonly limit?: number;
}

/** When an expectation falls due. A time for now; events join it later. */
export interface IExpectationCondition {
  readonly schedule?: AutomationScheduleSpec;
  /** Other times it falls due as well: the period is from the latest of them all. */
  readonly also?: readonly AutomationScheduleSpec[];
}

/** How the app can tell the expectation came true, by reading itself. */
export interface IExpectationCheckSpec {
  readonly kind: string;
  readonly [key: string]: unknown;
}

export type ExpectationOwner = 'owner' | 'world' | 'companion';

export interface IExpectation {
  readonly id: string;
  readonly objective: string;
  readonly owner: ExpectationOwner;
  readonly condition: IExpectationCondition;
  readonly recurrence: 'once' | 'each';
  readonly check?: IExpectationCheckSpec;
  readonly evidence: Readonly<Record<string, unknown>>;
  readonly sourceRoutineId?: string;
  readonly enabled: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/**
 * The state of one period. 'unchecked' is a run that has no check to be held
 * to: it ran, and nothing can call it met.
 */
export type PeriodState = 'pending' | 'due' | 'met' | 'missed' | 'void' | 'unchecked';

export interface IAttempt {
  readonly id: string;
  readonly expectationId: string;
  readonly periodKey: string;
  readonly periodStart: number;
  readonly state: PeriodState;
  readonly reason?: string;
  readonly tries: number;
  readonly nextTryAt?: number;
  readonly startedAt: number;
  readonly updatedAt: number;
  readonly endedAt?: number;
}

/** An expectation as a reader sees it: with the current period's state. */
export interface IExpectationView {
  readonly id: string;
  readonly objective: string;
  readonly sourceRoutineId?: string;
  readonly state: PeriodState;
  readonly attemptId?: string;
  readonly reason?: string;
  /** True while a run for it is going. */
  readonly running: boolean;
  /** Out of tries in its period: it waits for him to answer, retry or take it to chat. */
  readonly waitsForYou?: boolean;
  /** The tool that holds it, for one a tool registered. */
  readonly toolId?: string;
  readonly toolName?: string;
  readonly dueAt?: number;
  readonly detail?: string;
  readonly uri?: string;
}

/** What a check found. */
export interface ICheckOutcome {
  readonly met: boolean;
  /** One plain sentence: what was looked for and what was there. */
  readonly detail: string;
}

/** A check a part of the app registers: it reads that part's own state. */
export type ExpectationCheck = (
  spec: IExpectationCheckSpec,
  period: { readonly start: number; readonly end: number | null },
) => Promise<ICheckOutcome>;

/** How a check is offered where a routine says when it is done. */
export interface ICheckOffer {
  /** What it looks at, in a word or two: "Page", "Row". */
  readonly label: string;
  /** What it looks for, in a sentence: "Morning Report was written". */
  words(spec: IExpectationCheckSpec): string;
  /** The things it can look at, each with what the check needs. */
  choices?(): Promise<ReadonlyArray<{ readonly label: string; readonly spec: IExpectationCheckSpec }>>;
  /** It looks for something by its name: what the field is called, and the check made from it. */
  readonly named?: { readonly field: string; nameOf(spec: IExpectationCheckSpec): string; make(name: string): IExpectationCheckSpec };
}

/** A background run, as the Record knows it. */
export interface IRunBinding {
  /** Who started it: 'companion', or a part's own name for its runs. */
  readonly origin: string;
  readonly label?: string;
  readonly expectationId?: string;
  readonly attemptId?: string;
}
