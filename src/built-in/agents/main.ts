// Agents — built-in right-sidebar view: the home for work the AI does on
// its own.
//
// Chat is where you talk; Agents is the one place for everything the AI
// does on its own. Three tabs:
//   Companion  what needs you, what is running, and what ran, by day
//              (agentsCompanion.ts);
//   Routines   the heartbeat, scheduled routines and workflows, suggestions,
//              and ways to add one (agentsRoutines.ts);
//   Learned    what it knows, a dated line each (agentsLearned.ts).
// What agents may do on their own (the global pause included) is set in
// Settings › Agents, registered here (agentsSettings.ts). This replaced the
// Autonomy Log panel, which kept the same things in a second place.

import './agents.css';
import './agentsCompanion.css';

import type { ToolContext } from '../../tools/toolModuleLoader.js';
import { DisposableStore, type IDisposable } from '../../platform/lifecycle.js';
import { $ } from '../../ui/dom.js';
import { createButton, createIconButton, createSegmented } from '../../ui/kit.js';
import { WORKFLOW_TEMPLATES, instantiateTemplate } from '../../services/workflows/workflowLibrary.js';
import type { IAgentsSnapshot } from './agentsModel.js';
import { agentsViewInFront, startAgentsPresence } from './agentsPresence.js';
import { showConfirmModal } from '../../api/notificationService.js';
import { mountRecipe, type IRecipeOpen, type IRecipePage } from './agentsRecipe.js';
import { convertScheduledJobs, isPaused, onAnyChange, readSnapshot, resolveServices, setPaused, svc, type ParallxApi } from './agentsServices.js';
import { answerFinding, openFindings } from './agentsFindings.js';
import { renderRoutines } from './agentsRoutines.js';
import { companionPageAct, mountCompanion, revealLastRun, type ICompanionPage, type INeed } from './agentsCompanion.js';
import { showChoices } from './agentsRunLine.js';
import { ILinkResolverService } from '../../links/linkResolverService.js';
import { learnedMenu, mountLearned, type ILearnedPage } from './agentsLearned.js';
import { readSkillDrafts, registerSkillDraftCommands, type ISkillDraft } from './agentsSkillDrafts.js';
import { AGENTS_SETTINGS_GROUP, registerAgentsSettings } from './agentsSettings.js';
import { ISettingsRegistryService } from '../../services/serviceTypes.js';

type AgentsTab = 'companion' | 'routines' | 'learned';
let currentTab: AgentsTab = 'companion';
/** The mounted view's tab switch, for commands that land on a tab. */
let _showTab: ((tab: AgentsTab) => void) | undefined;

export function activate(api: ParallxApi, context: ToolContext): void {
  resolveServices(api);
  // Settings › Agents: this built-in owns its section like any other.
  try {
    if (api.services.has(ISettingsRegistryService)) {
      registerAgentsSettings(
        api.services.get<import('../../services/settingsRegistryService.js').ISettingsRegistryService>(ISettingsRegistryService),
        svc.flags,
        svc.config,
      );
    }
  } catch (err) { console.warn('[Agents] settings registration failed:', err); }
  context.subscriptions.push(api.commands.registerCommand('agents.openSettings', (...args: unknown[]) =>
    api.commands.executeCommand('settings.open', typeof args[0] === 'string' ? args[0] : AGENTS_SETTINGS_GROUP)));
  context.subscriptions.push(api.views.registerViewProvider('view.agents', {
    createView(container: HTMLElement): IDisposable {
      return renderAgentsView(container, api);
    },
  }));
  // Show View on a right-sidebar container that is already in front flips
  // back to Chat, so only ask when Agents isn't showing.
  const reveal = async (): Promise<void> => {
    if (agentsViewInFront()) return;
    await api.commands.executeCommand('workbench.view.show', 'view.agents').catch(() => undefined);
  };
  context.subscriptions.push(api.commands.registerCommand('agents.newRoutine', async (template?: unknown) => {
    await reveal();
    const t = WORKFLOW_TEMPLATES.find((x) => x.key === template);
    await _openRoutine?.({ from: t && instantiateTemplate(t, '') });
  }));
  // A new one from what he says should happen: his model writes the steps.
  context.subscriptions.push(api.commands.registerCommand('agents.describeRoutine', async () => {
    await reveal();
    await _openRoutine?.({ describe: true });
  }));
  context.subscriptions.push(api.commands.registerCommand('agents.openRoutine', async (id?: unknown) => {
    resolveServices(api);
    const wf = typeof id === 'string' ? svc.workflows?.getWorkflow(id) : undefined;
    if (!wf) return false;
    await reveal();
    await _openRoutine?.({ editing: wf });
    return true;
  }));
  context.subscriptions.push(api.commands.registerCommand('agents.recipe.act', (id?: unknown) => _recipe?.act(String(id ?? ''))));
  context.subscriptions.push(api.commands.registerCommand('agents.resume', () => { resolveServices(api); return setPaused(false); }));
  context.subscriptions.push(startAgentsPresence(api));

  // Commands other surfaces use to land on a tab (the planner's Scheduled
  // tab, the old Autonomy Log ids kept for keybindings and the AI).
  const showTab = async (tab: AgentsTab): Promise<boolean> => {
    currentTab = tab;
    _showTab?.(tab);
    await reveal();
    return true;
  };
  context.subscriptions.push(api.commands.registerCommand('agents.showRoutines', () => showTab('routines')));
  // The latest run of a routine ('heartbeat', or a routine's id, and its name), opened on Companion.
  context.subscriptions.push(api.commands.registerCommand('agents.showLastRun', (key?: unknown, name?: unknown) => {
    revealLastRun({ key: String(key ?? ''), name: String(name ?? '') });
    return showTab('companion');
  }));
  context.subscriptions.push(api.commands.registerCommand('agents.showHistory', () => showTab('companion')));
  // Agents opens on Companion: what it noticed, what it is doing, what is next.
  context.subscriptions.push(api.commands.registerCommand('agents.show', () => showTab('companion')));
  context.subscriptions.push(api.commands.registerCommand('companion.openFeed', () => showTab('companion')));
  context.subscriptions.push(api.commands.registerCommand('companion.openLearned', () => showTab('learned')));
  // The view's menu: what the page shows, clearing it, and the settings.
  context.subscriptions.push(api.commands.registerCommand('agents.more', () => { _openMore?.(); }));
  context.subscriptions.push(api.commands.registerCommand('agents.companion.act', (id?: unknown) => companionPageAct(id)));
  context.subscriptions.push(api.commands.registerCommand('agents.learned.menu', (key?: unknown) => learnedMenu(key)));
  context.subscriptions.push(...registerSkillDraftCommands(api, () => _showTab?.('routines')));
  context.subscriptions.push(api.commands.registerCommand('autonomyLog.markAllRead', () => { resolveServices(api); svc.log?.markRead(); }));
  context.subscriptions.push(api.commands.registerCommand('autonomyLog.clear', () => { resolveServices(api); svc.log?.clear(); }));

  // One model for routines: convert the scheduled jobs the user made into
  // routines once the services are up (they register after this built-in
  // when the workspace loads), and again shortly after for late arrivals.
  const convert = (): void => {
    resolveServices(api);
    const n = convertScheduledJobs();
    if (n) console.info(`[Agents] converted ${n} scheduled job(s) into routines`);
  };
  convert();
  const late = setTimeout(() => {
    convert();
    // Jobs loaded from disk later (a workspace switch) arrive as a bulk change.
    if (svc.cron) context.subscriptions.push(svc.cron.onDidChangeJobs((e) => { if (e.kind === 'bulk') convert(); }));
  }, 4000);
  context.subscriptions.push({ dispose: () => clearTimeout(late) });
}

/** The mounted view's menu, for the command. */
let _openMore: (() => void) | undefined;

/** The mounted view's way to open a routine on its page, and the page while it is open. */
let _openRoutine: ((what: IRecipeOpen) => Promise<void>) | undefined;
let _recipe: IRecipePage | undefined;

export function deactivate(): void { /* the view disposes itself */ }

function renderAgentsView(container: HTMLElement, api: ParallxApi): IDisposable {
  let store = new DisposableStore();
  const root = $('div.agents-view');
  container.appendChild(root);

  // ── New Routine. Running in the background is a setting (Settings ›
  // Agents); when it is off, the body says so with a way there. ──
  // One row: the tabs, then the menu at its end.
  const tabs = $('div.agents-tabs');
  const tabSwitch = createSegmented(tabs, {
    id: 'agents.tab',
    ariaLabel: 'Agents',
    value: currentTab,
    items: [
      { value: 'companion', label: 'Companion' },
      { value: 'routines', label: 'Routines' },
      { value: 'learned', label: 'Learned' },
    ],
    onChange: (v) => { void leaveRoutine().then((left) => { if (left) { currentTab = v as AgentsTab; body.scrollTop = 0; repaint(); } else tabSwitch.value = currentTab; }); },
  });
  const moreButton = createIconButton(tabs, { id: 'agents.more', command: 'agents.more', icon: 'ellipsis', title: 'More', size: 'sm' });
  root.appendChild(tabs);

  const body = $('div.agents-body');
  root.appendChild(body);

  let disposed = false;
  let pending = false;
  // While the New Routine form is open the body is the form; repaints wait.
  let closeRoutine: (() => void) | null = null as (() => void) | null;
  /** What a run made, opened where it lives. */
  const openMade = (made: { readonly uri?: string; readonly command?: string; readonly commandArgs?: readonly unknown[] }): void => {
    if (made.command) { void api.commands.executeCommand(made.command, ...(made.commandArgs ?? [])).catch(() => api.window.showWarningMessage('The tool that made this is turned off, so it cannot be opened.')); return; }
    if (made.uri && api.services.has(ILinkResolverService)) void api.services.get<ILinkResolverService>(ILinkResolverService).open(made.uri);
  };
  /** Away from a routine's page: changes not saved are asked about first. */
  const leaveRoutine = async (): Promise<boolean> => {
    if (!closeRoutine) return true;
    if (_recipe?.changed() && !await showConfirmModal(document.body, { message: 'Leave without saving?', detail: 'What you changed in this routine is lost.', confirmLabel: 'Leave', danger: true })) return false;
    closeRoutine?.();
    return true;
  };
  const openRoutine = async (what: IRecipeOpen): Promise<void> => {
    if (!await leaveRoutine()) return;
    resolveServices(api);
    // The form belongs to Routines: the tab row says so while it is open.
    tabSwitch.value = 'routines';
    currentTab = 'routines';
    if (page) { page.dispose(); page = undefined; }
    closeLearned();
    body.replaceChildren();
    root.classList.add('agents-view--form');
    const recipe = mountRecipe(body, api, what, { close: () => { closeRoutine?.(); repaint(); }, leave: leaveRoutine, openMade });
    _recipe = recipe;
    closeRoutine = () => {
      closeRoutine = null;
      if (_recipe === recipe) _recipe = undefined;
      recipe.dispose();
      root.classList.remove('agents-view--form');
    };
  };
  _openRoutine = openRoutine;
  const openMore = (): void => showChoices(moreButton, [
    ...(closeRoutine ? [] : page?.choices() ?? learned?.choices() ?? []),
    { id: 'settings', label: 'Settings…', group: '2_page', run: () => { void api.commands.executeCommand('agents.openSettings'); } },
  ]);
  _openMore = openMore;
  _showTab = (tab) => { tabSwitch.value = tab; currentTab = tab; repaint(); };


  /**
   * Put a freshly drawn body in place, only if it differs from what is
   * shown: every change event used to rebuild every card, and each new
   * card faded in again, so a run's progress made the whole list blink.
   * Cards fade in on the view's first paint only (agents-view--settled).
   */
  function swap(next: HTMLElement, into: HTMLElement = body): void {
    if (next.innerHTML !== into.innerHTML) {
      const keep = body.scrollTop;
      // The control he is on is drawn again: focus goes back to it, by its id and its place among those with it.
      const px = into.contains(document.activeElement) ? document.activeElement!.closest('[data-px-id]')?.getAttribute('data-px-id') : undefined;
      const same = (): HTMLElement[] => [...into.querySelectorAll<HTMLElement>('[data-px-id]')].filter((e) => e.getAttribute('data-px-id') === px);
      const at = px ? same().findIndex((e) => e.contains(document.activeElement)) : -1;
      into.replaceChildren(...next.childNodes);
      body.scrollTop = keep;
      if (at >= 0) { const el = same()[at]; (el?.matches('button, input, [tabindex]') ? el : el?.querySelector<HTMLElement>('button, input, [tabindex]'))?.focus({ preventScroll: true }); }
    }
    requestAnimationFrame(() => root.classList.add('agents-view--settled'));
  }

  /** What waits on him besides the companion's own, given to the page. */
  function paint(s: IAgentsSnapshot): void {
    root.classList.toggle('agents-view--paused', s.paused);
    const note = body.querySelector('.agents-paused');
    if (s.paused && !note) { const box = $('div'); pausedNotice(box); body.prepend(...box.childNodes); } else if (!s.paused) note?.remove();

    const needs = openFindings().map((f): INeed => ({
      id: `finding.${f.id}`, text: f.content,
      answers: [
        { id: `agents.finding.doIt.${f.id}`, label: 'Handle', run: () => { answerFinding(api, f, 'handle'); repaint(); } },
        { id: `agents.finding.dismiss.${f.id}`, label: 'Dismiss', run: () => { answerFinding(api, f, 'dismiss'); repaint(); } },
      ],
      more: [{ id: 'ask', label: 'Ask in Chat', icon: 'message-circle-question', run: () => { answerFinding(api, f, 'ask'); repaint(); } }],
    }));
    page?.setNeeds(needs);
  }

  // The Companion page stays mounted while it shows: it draws its own arrivals.
  let page: ICompanionPage | undefined;
  // Learned: what it saw of his habits stays mounted; under it, what it believes and may do.
  let learned: ILearnedPage | undefined;
  let drafts: readonly ISkillDraft[] = [];
  const closeLearned = (): void => { learned?.dispose(); learned = undefined; };

  // Coalesce bursts of change events into one read per frame-ish.
  function repaint(): void {
    if (pending || disposed) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      if (disposed) return;
      if (closeRoutine) return;
      if (currentTab !== 'companion' && page) { page.dispose(); page = undefined; }
      if (currentTab !== 'learned') closeLearned();
      if (currentTab === 'learned') {
        if (learned) learned.refresh(); else { body.replaceChildren(); learned = mountLearned(body, api); }
        return;
      }
      if (currentTab === 'companion') {
        if (!page) {
          body.replaceChildren();
          page = mountCompanion(body, api, {
            stopSession: (sessionId) => { resolveServices(api); svc.chat?.cancelRequest(sessionId); },
            runRoutine: (routineId) => { resolveServices(api); void svc.workflows?.runNow(routineId).catch((err) => console.warn('[Agents] the retried run failed:', err)); },
            isSilent: (routineId) => svc.workflows?.workflows.find((w) => w.id === routineId)?.tell === 'never',
            openMade,
            transcript: (sessionId, title) => { void api.commands.executeCommand('chat.openArchivedRun', { sessionId, title }).catch(() => undefined); },
          });
        }
        paint(readSnapshot(api));
        return;
      }
      // The other tabs draw themselves; the switch and paused note stay true.
      resolveServices(api);
      const paused = isPaused();
      root.classList.toggle('agents-view--paused', paused);
      const next = body.cloneNode(false) as HTMLElement;
      if (paused) pausedNotice(next);
      renderRoutines(next, api, repaint, drafts);
      swap(next);
      void readSkillDrafts(api).then((now) => {
        if (disposed || JSON.stringify(now) === JSON.stringify(drafts)) return;
        drafts = now;
        repaint();
      });
    }, 60);
  }

  const listen = (): void => {
    resolveServices(api);
    store.add(onAnyChange(repaint));
  };
  listen();
  // Services that registered after this view: pick them up once, shortly after.
  const heal = setTimeout(() => {
    const before = { ...svc };
    resolveServices(api);
    if (Object.keys(svc).some((k) => (svc as Record<string, unknown>)[k] !== (before as Record<string, unknown>)[k])) {
      store.dispose();
      store = new DisposableStore();
      listen();
    }
    repaint();
  }, 3000);
  // "in 5 min" and the heartbeat's next run move on their own.
  // Skip a tick while the user is on a control inside, so focus isn't lost.
  const tick = setInterval(() => {
    const f = document.activeElement;
    if (f instanceof HTMLElement && body.contains(f)) return;
    repaint();
  }, 30_000);
  repaint();

  return {
    dispose(): void {
      disposed = true;
      if (_openRoutine === openRoutine) _openRoutine = undefined;
      _showTab = undefined;
      if (_openMore === openMore) _openMore = undefined;
      tabSwitch.dispose();
      page?.dispose();
      closeRoutine?.();
      closeLearned();
      clearTimeout(heal);
      clearInterval(tick);
      store.dispose();
      root.remove();
    },
  };
}

/** Agents are paused: one quiet line, and the way out of it. */
function pausedNotice(host: HTMLElement): void {
  const note = $('div.agents-paused');
  const text = $('span.agents-paused__text');
  text.textContent = 'Paused. Nothing runs on its own.';
  note.appendChild(text);
  createButton(note, { id: 'agents.paused.resume', command: 'agents.resume', label: 'Resume', kind: 'secondary', size: 'sm' });
  host.appendChild(note);
}
