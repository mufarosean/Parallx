// dashboardLoop.ts — scheduled refreshes are kept by the companion's loop.
//
// A widget or a page set to refresh on a schedule is a duty of the loop, not
// a timer of the dashboard's own: the loop runs it when its period is owed,
// also when the time passed while the app was closed, one thing at a time,
// and writes it in the Record. Without the companion the scheduler keeps its
// own timers, as before.

import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';
import type { AutomationScheduleSpec } from '../../openclaw/cronScheduleSpec.js';
import type { DashboardRefreshScheduler, HeldRefresh } from './dashboardRefreshScheduler.js';

/** A refresh policy as the schedule the loop reads. */
export function scheduleOfPolicy(policy: HeldRefresh['policy']): AutomationScheduleSpec {
  if (policy.kind === 'cron') return { kind: 'cron', expr: policy.cron };
  return { kind: 'interval', every: `${Math.max(1, Math.round(policy.ms / 60_000))}m` };
}

export function holdRefreshesOnTheLoop(
  scheduler: DashboardRefreshScheduler,
  services: { has(id: unknown): boolean; get<T>(id: unknown): T },
): void {
  if (!services.has(ICompanionService)) return;
  const companion = services.get<CompanionService>(ICompanionService);
  scheduler.setHolder((job) => {
    try {
      return companion.registerDuty({
        id: `dashboard:${job.id}`,
        objective: job.objective,
        schedule: scheduleOfPolicy(job.policy),
        ...(job.lastDoneAt ? { lastDoneAt: job.lastDoneAt } : {}),
        run: () => job.run(),
      });
    } catch {
      return undefined;
    }
  });
}
