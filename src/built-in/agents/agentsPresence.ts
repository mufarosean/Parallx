// agentsPresence.ts — agents are visible from anywhere in the app.
//
// Three quiet signals, all driven by the same snapshot as the Agents view:
//   • a status bar entry: a breathing dot and what is running now, or how
//     many things need your OK, or how many things the companion has for
//     you to read, or that agents are paused;
//   • a count on the Agents icon for approvals waiting on you and for what
//     the companion told you (a dot while something runs);
//   • a toast for each new approval, answerable on the spot, shown only
//     when the Agents view isn't already in front of you.
// Clicking the status entry opens Agents.

import { type IDisposable } from '../../platform/lifecycle.js';
import { $ } from '../../ui/dom.js';
import type { IAgentsSnapshot } from './agentsModel.js';
import { answerApproval, onAnyChange, readSnapshot, resolveServices, type ParallxApi } from './agentsServices.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';

/** What the companion has going and waiting, for the status line. */
export interface ICompanionPresence { readonly toRead: number; readonly running?: string }

/** Status text for a snapshot, or null when there is nothing to say. Test seam. */
export function presenceLine(s: IAgentsSnapshot, companion: ICompanionPresence = { toRead: 0 }): { text: string; tone: 'working' | 'needs' | 'paused' | 'note'; tooltip: string } | null {
  const needs = s.needsYou.length;
  const working = s.running.filter((r) => r.state === 'working');
  if (needs > 0) {
    return {
      text: needs === 1 ? `${s.needsYou[0].who} needs your OK` : `${needs} things need your OK`,
      tone: 'needs',
      tooltip: 'Open Agents to answer',
    };
  }
  if (working.length > 0) {
    const r = working[0];
    const more = working.length > 1 ? ` (+${working.length - 1})` : '';
    return { text: `${r.name}: ${r.step}${more}`, tone: 'working', tooltip: 'An agent is working. Open Agents to watch or pause it.' };
  }
  // A tool's own run of AI work (it is in no chat session) is running too.
  if (companion.running) return { text: companion.running, tone: 'working', tooltip: 'It is working. Open Companion to watch it.' };
  if (companion.toRead > 0) return { text: `${companion.toRead} to read`, tone: 'note', tooltip: 'The companion has something for you. Open Companion to read it.' };
  if (s.paused) return { text: 'Agents paused', tone: 'paused', tooltip: 'Background agents are paused. Open Agents to turn them back on.' };
  return null;
}

export function agentsViewInFront(): boolean {
  const v = document.querySelector('.agents-view') as HTMLElement | null;
  return !!v && v.offsetParent !== null && v.getBoundingClientRect().width > 0;
}

export function startAgentsPresence(api: ParallxApi): IDisposable {
  const el = $('span.agents-status');
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  const dot = $('span.agents-status__dot');
  const label = $('span.agents-status__text');
  el.append(dot, label);
  const open = (): void => { void api.commands.executeCommand('agents.show'); };
  el.addEventListener('click', open);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });

  const item = api.window.createStatusBarItem(1, 40);
  item.name = 'Agents';
  item.htmlElement = el;
  item.text = '';
  let shown = false;

  // Approvals already announced (or present at startup) never toast again.
  const announced = new Set<string>();
  let first = true;
  let disposed = false;
  let pending = false;
  let changeSub: IDisposable | undefined;

  const toast = (n: IAgentsSnapshot['needsYou'][number]): void => {
    void api.window.showInformationMessage(
      `${n.who} wants to ${n.what.charAt(0).toLowerCase()}${n.what.slice(1)}`,
      { title: 'Allow' }, { title: 'Reject' }, { title: 'Open Agents' },
    ).then((pick) => {
      if (!pick) return;
      if (pick.title === 'Allow') void answerApproval(n.taskId, n.requestId, 'approve-once');
      else if (pick.title === 'Reject') void answerApproval(n.taskId, n.requestId, 'deny');
      else open();
    });
  };

  const paint = (s: IAgentsSnapshot, companion: ICompanionPresence): void => {
    const line = presenceLine(s, companion);
    if (line) {
      label.textContent = line.text;
      el.title = line.tooltip;
      el.setAttribute('aria-label', `Agents: ${line.text}`);
      el.className = `agents-status agents-status--${line.tone}`;
      if (!shown) { item.show(); shown = true; }
    } else if (shown) {
      item.hide(); shown = false;
    }

    const needs = s.needsYou.length + companion.toRead;
    const running = s.running.some((r) => r.state === 'working') || !!companion.running;
    try {
      api.views.setBadge('agents-container', needs > 0 ? { count: needs } : running ? { dot: true } : undefined);
    } catch { /* the icon may not exist yet */ }

    const inFront = agentsViewInFront();
    for (const n of s.needsYou) {
      if (announced.has(n.requestId)) continue;
      announced.add(n.requestId);
      if (!first && !inFront) toast(n);
    }
    first = false;
  };

  const refresh = (): void => {
    if (pending || disposed) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      if (disposed) return;
      void Promise.all([readSnapshot(api), readCompanion()]).then(([s, c]) => { if (!disposed) paint(s, c); }).catch(() => undefined);
    }, 120);
  };

  const companionOf = (): CompanionService | undefined =>
    (api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined);
  const readCompanion = async (): Promise<ICompanionPresence> => {
    const companion = companionOf();
    if (!companion) return { toRead: 0 };
    const toRead = (await companion.listNotices().catch(() => [])).length;
    const running = companion.liveRuns().find((r) => !r.sessionId && r.label)?.label;
    return { toRead, ...(running ? { running } : {}) };
  };

  const subscribe = (): void => {
    resolveServices(api);
    changeSub?.dispose();
    const subs = [onAnyChange(refresh)];
    const companion = companionOf();
    if (companion) subs.push(companion.noticing.onDidChangeNotices(refresh), companion.onDidChangeExpectations(refresh));
    changeSub = { dispose: () => { for (const s of subs) s.dispose(); } };
  };
  subscribe();
  // Services that register after activation: subscribe again once they exist.
  const heal = setTimeout(() => { subscribe(); refresh(); }, 3000);
  const tick = setInterval(refresh, 30_000);
  refresh();

  return {
    dispose(): void {
      disposed = true;
      clearTimeout(heal);
      clearInterval(tick);
      changeSub?.dispose();
      item.dispose();
    },
  };
}
