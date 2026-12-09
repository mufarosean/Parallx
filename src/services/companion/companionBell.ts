// companionBell.ts — the companion and the routines talk to him through the bell.
//
// It gives the bell (the notification service's feeds) what waits on him,
// read fresh from the companion's own tables so it outlives a restart. The
// companion and the routines are core, so this is too: turning the Agents
// view off does not silence them.
//   • what the companion asked him: a reply box; his answer goes back, and a
//     routine it was for that is not done is tried again at once with it;
//   • what the companion told him: Do It (when it offers something), Not Now
//     and Stop Telling Me This;
//   • a routine out of tries for its period: Try Again, Open in Chat, Not Now.
// And when a routine's run ends, a notice says how it went, as the routine's
// own setting asks (when it finishes, the default; only if it fails; never).

import { Emitter } from '../../platform/events.js';
import { type IDisposable } from '../../platform/lifecycle.js';
import type { INotificationFeed, IWaitingNotice } from '../../api/notificationFeeds.js';
import { NotificationSeverity } from '../../api/notificationService.js';
import type { INotificationService } from '../types/shell.js';
import { aboutBase, type INotice, type NoticeVerdict } from './companionNoticing.js';
import type { CompanionService } from './companionService.js';
import { durationWords } from './companionRuns.js';
import type { IExpectationView } from './companionTypes.js';
import type { WorkflowService } from '../workflows/workflowService.js';
import type { WorkflowDoc, WorkflowRun } from '../workflows/workflowTypes.js';

const VERDICTS: readonly NoticeVerdict[] = ['do-it', 'not-now', 'stop'];
const TRY = 'try:';
/** Who the bell says is asking. */
const SOURCE = 'Companion';

/** A companion notice as the bell shows it. Test seam. */
export function waitingNotice(n: INotice): IWaitingNotice {
  const base = { id: String(n.id), message: n.text, ts: n.ts };
  if (n.kind === 'question') return { ...base, reply: { placeholder: 'Your answer…' } };
  return {
    ...base,
    actions: [
      ...(n.offer ? [{ id: 'do-it', title: 'Do It', icon: 'play' }] : []),
      { id: 'not-now', title: 'Not Now', icon: 'clock' },
      { id: 'stop', title: 'Stop Telling Me This', icon: 'x' },
    ],
  };
}

/** A routine out of tries, as the bell shows it. Test seam. */
export function waitingRoutine(v: IExpectationView, ts: number): IWaitingNotice {
  return {
    id: `${TRY}${v.attemptId}`,
    message: `${v.objective} did not finish${v.reason ? `: ${v.reason}` : '.'}`,
    ts,
    severity: 'warning',
    actions: [{ id: 'retry', title: 'Try Again', icon: 'rotate-ccw' }, { id: 'chat', title: 'Open in Chat', icon: 'message-square' }, { id: 'away', title: 'Not Now', icon: 'clock' }],
  };
}

/** How a routine's run went, in one line, or nothing when its setting says not to tell. Test seam. */
export function runWords(doc: Pick<WorkflowDoc, 'name' | 'tell'>, run: WorkflowRun): { text: string; failed: boolean } | undefined {
  if (run.status !== 'ok' && run.status !== 'error') return undefined;
  const tell = doc.tell ?? 'finished';
  const failed = run.status === 'error';
  if (tell === 'never' || (tell === 'failed' && !failed)) return undefined;
  const took = run.finishedAt ? ` in ${durationWords(run.finishedAt - run.startedAt)}` : '';
  if (failed) return { text: `${doc.name} did not finish${took}: ${run.error ?? 'it ended with an error.'}`, failed };
  const said = [...run.nodes].reverse().find((n) => n.kind === 'action.agentTurn' && n.status === 'ok')?.summary;
  return { text: `${doc.name} finished${took}${said ? `: ${said}` : '.'}`, failed };
}

interface IBellHost {
  readonly companion: CompanionService;
  readonly workflows?: WorkflowService;
  readonly runCommand: (id: string, ...args: unknown[]) => Promise<unknown>;
}

/** Everything that waits on him from the companion and the routines, for the bell. Test seam. */
export function companionFeed(host: IBellHost): INotificationFeed & IDisposable {
  const { companion, workflows } = host;
  const changed = new Emitter<void>();
  const subs = [
    companion.noticing.onDidChangeNotices(() => changed.fire()),
    companion.onDidChangeExpectations(() => changed.fire()),
  ];
  const tellOf = (v: IExpectationView): WorkflowDoc['tell'] => workflows?.workflows.find((d) => d.id === v.sourceRoutineId)?.tell;
  const waitingRoutines = async (): Promise<IExpectationView[]> => {
    const out: IExpectationView[] = [];
    for (const v of await companion.listExpectations()) {
      if (v.waitsForYou && !v.running && v.attemptId && tellOf(v) !== 'never' && !await companion.noticing.isPutAway(v.attemptId)) out.push(v);
    }
    return out;
  };
  return {
    source: SOURCE,
    onDidChange: changed.event,
    async list() {
      const notices = (await companion.listNotices()).map(waitingNotice);
      const runs = workflows?.runs ?? [];
      const routines = (await waitingRoutines()).map((v) => {
        const last = [...runs].reverse().find((r) => r.workflowId === v.sourceRoutineId);
        return waitingRoutine(v, last?.finishedAt ?? last?.startedAt ?? 0);
      });
      return [...notices, ...routines];
    },
    async reply(id, text) {
      const about = (await companion.listNotices()).find((n) => String(n.id) === id)?.about;
      await companion.answer(Number(id), text);
      // The work it was asked for, if not done, is tried again now that he has answered.
      const v = about ? (await companion.listExpectations()).find((e) => e.id === aboutBase(about)) : undefined;
      if (v?.sourceRoutineId && v.state === 'due' && !v.running && workflows) {
        void workflows.runNow(v.sourceRoutineId).catch((err) => console.warn('[Agents] the run after his answer failed:', err));
      }
    },
    async act(id, action) {
      if (id.startsWith(TRY)) {
        const attemptId = id.slice(TRY.length);
        if (action === 'away') { await companion.noticing.putAway(attemptId); return; }
        if (action === 'chat') { await host.runCommand('companion.continueInChat', { attemptId }); return; }
        if (action !== 'retry') throw new Error(`"${action}" is not an answer here.`);
        const v = (await companion.listExpectations()).find((e) => e.attemptId === attemptId);
        if (!v?.sourceRoutineId || !workflows) throw new Error('That routine is not there any more.');
        void workflows.runNow(v.sourceRoutineId).catch((err) => console.warn('[Agents] the retried run failed:', err));
        return;
      }
      const verdict = VERDICTS.find((v) => v === action);
      if (!verdict) throw new Error(`"${action}" is not an answer the companion knows.`);
      await companion.react(Number(id), verdict);
    },
    dispose() { for (const s of subs) s.dispose(); changed.dispose(); },
  };
}

/** Tell him how each routine's run went, as its setting asks. */
export function tellRunEnds(workflows: WorkflowService, companion: CompanionService | undefined, say: (text: string, failed: boolean) => void): IDisposable {
  return workflows.onDidChangeWorkflows((e) => {
    if (e.kind !== 'ran' || !e.workflowId) return;
    const doc = workflows.workflows.find((d) => d.id === e.workflowId);
    const run = workflows.getRuns(e.workflowId).at(-1);
    if (!doc || !run) return;
    const words = runWords(doc, run);
    if (!words) return;
    if (!words.failed || !companion) { say(words.text, words.failed); return; }
    // A run the companion will try again is not his yet; one out of tries waits in the bell.
    void companion.listExpectations().then((views) => {
      if (!views.some((v) => v.sourceRoutineId === doc.id)) say(words.text, true);
    }).catch(() => say(words.text, true));
  });
}

/** Put what waits on him in the bell, and tell him how routine runs end. */
export function startCompanionBell(
  companion: CompanionService,
  notifications: INotificationService,
  workflows: WorkflowService | undefined,
  runCommand: (id: string, ...args: unknown[]) => Promise<unknown>,
): IDisposable[] {
  if (!notifications.feeds) return [];
  const feed = companionFeed({ companion, workflows, runCommand });
  const out: IDisposable[] = [feed, notifications.feeds.register(feed)];
  if (workflows) {
    out.push(tellRunEnds(workflows, companion, (text, failed) => {
      void notifications.notify(failed ? NotificationSeverity.Warning : NotificationSeverity.Information, text, [], SOURCE);
    }));
  }
  return out;
}
