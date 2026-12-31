// recordFacts.ts — a problem and an attempt of the record of practice, as its sums read them. PURE.
import { appDayKey } from '../../services/localTime.js';

export interface InsightItem {
  readonly id: number;
  readonly paper: string;
  readonly source: string;
  readonly kind: string;
  /** '' never tried, 'open' in progress, else the last rating. */
  readonly attemptState: string;
}

export interface InsightAttempt {
  readonly itemId: number;
  readonly selfGrade: string;
  readonly at: number;
  readonly seconds: number;
  readonly imported: boolean;
  /** When a cell was first changed on this attempt's sheet (0 or absent = never). */
  readonly workedAt?: number;
}

/** `YYYY-MM-DD`: the user's day `ms` falls on, in the app's Time Zone (the setting, else this computer's zone). */
export function dayKey(ms: number): string {
  return appDayKey(ms);
}

/**
 * The workbook's problems: a Rising Fellow or CAS problem with a paper. Essay
 * sheets have a paper but live on as flashcards; practice exams and the custom
 * bank are other pools with their own plan. The dashboard's arithmetic (attempted,
 * score, paper bars, due list) and the campaign both run over this set.
 */
export function isWorkbookProblem(item: Pick<InsightItem, 'paper' | 'kind' | 'source'>): boolean {
  return !!item.paper && item.kind !== 'essay' && (item.source === 'rf' || item.source === 'cas');
}
