// agentsPresence.ts — agents are visible from anywhere in the app.
//
// Two quiet signals:
//   • a status bar entry: a breathing dot and what is running now, or that
//     agents are paused;
//   • a dot on the Agents icon while something runs.
// Clicking the status entry opens Agents. What the companion tells or asks
// you waits in the bell (companionBell.ts), and is counted there only.

import { type IDisposable } from '../../platform/lifecycle.js';
import { $ } from '../../ui/dom.js';
import type { IAgentsSnapshot } from './agentsModel.js';
import { onAnyChange, readSnapshot, resolveServices, type ParallxApi } from './agentsServices.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';

/** What the companion has going, for the status line. */
export interface ICompanionPresence { readonly running?: string }

/** Status text for a snapshot, or null when there is nothing to say. Test seam. */
export function presenceLine(s: IAgentsSnapshot, companion: ICompanionPresence = {}): { text: string; tone: 'working' | 'paused'; tooltip: string } | null {
  const working = s.running.filter((r) => r.state === 'working');
  if (working.length > 0) {
    const r = working[0];
    const more = working.length > 1 ? ` (+${working.length - 1})` : '';
    return { text: `${r.name}: ${r.step}${more}`, tone: 'working', tooltip: 'An agent is working. Open Agents to watch it.' };
  }
  // A tool's own run of AI work (it is in no chat session) is running too.
  if (companion.running) return { text: companion.running, tone: 'working', tooltip: 'It is working. Open Companion to watch it.' };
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

  let disposed = false;
  let pending = false;
  let changeSub: IDisposable | undefined;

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

    const running = s.running.some((r) => r.state === 'working') || !!companion.running;
    try {
      api.views.setBadge('agents-container', running ? { dot: true } : undefined);
    } catch { /* the icon may not exist yet */ }

  };

  const refresh = (): void => {
    if (pending || disposed) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      if (disposed) return;
      paint(readSnapshot(api), readCompanion());
    }, 120);
  };

  const companionOf = (): CompanionService | undefined =>
    (api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined);
  const readCompanion = (): ICompanionPresence => {
    const companion = companionOf();
    if (!companion) return {};
    const running = companion.liveRuns().find((r) => !r.sessionId && r.label)?.label;
    return running ? { running } : {};
  };

  const subscribe = (): void => {
    resolveServices(api);
    changeSub?.dispose();
    const subs = [onAnyChange(refresh)];
    const companion = companionOf();
    if (companion) subs.push(companion.onDidChangeExpectations(refresh));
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
