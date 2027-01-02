// Agents — built-in right-sidebar view: the home for work the AI does on
// its own.
//
// Chat is where you talk; Agents is the one place for everything the AI
// does on its own. Three tabs:
//   Companion  what needs you, what is running, and what ran, by day
//              (agentsCompanion.ts);
//   Routines   the heartbeat, scheduled routines and workflows, suggestions,
//              and ways to add one (agentsRoutines.ts);
//   Learned    your usual times, what it believes, what it has written down
//              and what it may do without asking (agentsLearned.ts,
//              agentsMind.ts).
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
import type { WorkflowDoc } from '../../services/workflows/workflowTypes.js';
import type { AgentApprovalResolution } from '../../agent/agentTypes.js';
import type { IAgentsSnapshot } from './agentsModel.js';
import { agentsViewInFront, startAgentsPresence } from './agentsPresence.js';
import { AGENT_RUN_EDITOR, renderAgentRun } from './agentsRun.js';
import { formOf, renderRoutineForm } from './agentsRoutine.js';
import { answerApproval, convertScheduledJobs, isPaused, onAnyChange, readSnapshot, resolveServices, setPaused, svc, type ParallxApi } from './agentsServices.js';
import { answerFinding, openFindings } from './agentsFindings.js';
import { renderRoutines } from './agentsRoutines.js';
import { companionPageAct, mountCompanion, revealLastRun, type ICompanionPage, type INeed, type ITaskLine } from './agentsCompanion.js';
import { showChoices, type IMenuChoice } from './agentsRunLine.js';
import { ILinkResolverService } from '../../links/linkResolverService.js';
import { learnedMenu, mountLearned, type ILearnedPage } from './agentsLearned.js';
import { readSkillDrafts, registerSkillDraftCommands, type ISkillDraft } from './agentsSkillDrafts.js';
import { WorkflowEditorPane } from './workflowEditorPane.js';
import { AGENTS_SETTINGS_GROUP, registerAgentsSettings } from './agentsSettings.js';
import { ISettingsRegistryService, ICanvasPageQueryService } from '../../services/serviceTypes.js';
import { ILanguageModelToolsService, ILanguageModelsService } from '../../services/chatTypes.js';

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
    _openRoutine?.(undefined, t && instantiateTemplate(t, ''));
  }));
  // A routine, where it is changed: the short form, or its steps when it has more than the form holds.
  context.subscriptions.push(api.commands.registerCommand('agents.openRoutine', async (id?: unknown) => {
    resolveServices(api);
    const wf = typeof id === 'string' ? svc.workflows?.getWorkflow(id) : undefined;
    if (!wf) return false;
    if (!formOf(wf)) return api.commands.executeCommand('workflows.openEditor', wf.id);
    await reveal();
    _openRoutine?.(wf);
    return true;
  }));
  context.subscriptions.push(api.commands.registerCommand('agents.resume', () => { resolveServices(api); return setPaused(false); }));
  // The run tab: one task's plan, live, with a note box to steer it.
  context.subscriptions.push(api.editors.registerEditorProvider(AGENT_RUN_EDITOR, {
    createEditorPane(container: HTMLElement, input?: unknown): IDisposable {
      const obj = input as { instanceId?: string; id?: string } | undefined;
      return renderAgentRun(container, obj?.instanceId ?? obj?.id ?? '', api);
    },
  }));
  context.subscriptions.push(api.commands.registerCommand('agents.openRun', async (...args: unknown[]) => {
    const taskId = String(args[0] ?? '');
    const title = typeof args[1] === 'string' && args[1] ? args[1] : 'Agent Run';
    if (taskId) await api.editors.openEditor({ typeId: AGENT_RUN_EDITOR, title, icon: 'px-automations', instanceId: taskId });
  }));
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

  registerWorkflows(api, context);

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

/** The workflow editor (a document tab) and its commands. */
function registerWorkflows(api: ParallxApi, context: ToolContext): void {
  context.subscriptions.push(api.editors.registerEditorProvider('workflow', {
    createEditorPane(container: HTMLElement, input?: unknown): IDisposable {
      const obj = input as { instanceId?: string; id?: string } | undefined;
      const workflowId = obj?.instanceId ?? obj?.id ?? '';
      resolveServices(api);
      if (!svc.workflows) {
        const msg = document.createElement('div');
        msg.className = 'wfe__gone';
        msg.textContent = 'Workflows are not available in this workspace.';
        container.appendChild(msg);
        return { dispose: () => msg.remove() };
      }
      return new WorkflowEditorPane(container, workflowId, {
        service: svc.workflows,
        listTemplates: async () => {
          const res = await api.commands.executeCommand<{ id: string; name: string; description: string }[]>('canvas.listTemplates');
          return Array.isArray(res) ? res : [];
        },
        listModels: async () => {
          try {
            if (!api.services.has(ILanguageModelsService)) return [];
            const lm = api.services.get<import('../../services/chatTypes.js').ILanguageModelsService>(ILanguageModelsService);
            return (await lm.getModels()).map((m) => ({ id: m.id, displayName: m.displayName }));
          } catch { return []; }
        },
        listPages: async () => {
          try {
            if (!api.services.has(ICanvasPageQueryService)) return [];
            const canvas = api.services.get<import('../../services/serviceTypes.js').ICanvasPageQueryService>(ICanvasPageQueryService);
            return (await canvas.getRootPages()).filter((p) => !p.isArchived).map((p) => ({ id: p.id, title: p.title }));
          } catch { return []; }
        },
        listTools: () => {
          try {
            if (!api.services.has(ILanguageModelToolsService)) return [];
            const tools = api.services.get<import('../../services/chatTypes.js').ILanguageModelToolsService>(ILanguageModelToolsService);
            // A tool that needs a chat turn is refused by a Tool step: not offered.
            return tools.getToolDefinitions()
              .filter((t) => !tools.getTool(t.name)?.needsChatTurn)
              .map((t) => ({ name: t.name, description: t.description }));
          } catch { return []; }
        },
      });
    },
  }));

  context.subscriptions.push(api.commands.registerCommand('workflows.openEditor', async (...args: unknown[]) => {
    const id = typeof args[0] === 'string' ? args[0] : '';
    resolveServices(api);
    const wf = svc.workflows?.getWorkflow(id);
    if (!wf) return false;
    await api.editors.openEditor({ typeId: 'workflow', title: wf.name, icon: 'git-branch', instanceId: wf.id });
    return true;
  }));

  context.subscriptions.push(api.commands.registerCommand('workflows.new', async () => {
    resolveServices(api);
    if (!svc.workflows) return null;
    const wf = svc.workflows.addWorkflow({
      name: 'Untitled Routine',
      class: 'quiet',
      enabled: false,
      source: 'user',
      nodes: [{ id: 'n1', label: 'Manual', kind: 'trigger.manual', x: 60, y: 120 }],
      edges: [],
    });
    await api.editors.openEditor({ typeId: 'workflow', title: wf.name, icon: 'git-branch', instanceId: wf.id });
    return wf.id;
  }));

}

/** The mounted view's menu, for the command. */
let _openMore: (() => void) | undefined;

/** The mounted view's "open the New Routine form", for the command. */
let _openRoutine: ((editing?: WorkflowDoc, from?: WorkflowDoc) => void) | undefined;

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
    onChange: (v) => { currentTab = v as AgentsTab; body.scrollTop = 0; repaint(); },
  });
  const moreButton = createIconButton(tabs, { id: 'agents.more', command: 'agents.more', icon: 'ellipsis', title: 'More', size: 'sm' });
  root.appendChild(tabs);

  const body = $('div.agents-body');
  root.appendChild(body);

  let disposed = false;
  let pending = false;
  let busy = new Set<string>();
  // While the New Routine form is open the body is the form; repaints wait.
  let closeRoutine: (() => void) | null = null;
  const openRoutine = (editing?: WorkflowDoc, from?: WorkflowDoc): void => {
    if (closeRoutine) return;
    resolveServices(api);
    // The form belongs to Routines: the tab row says so while it is open.
    tabSwitch.value = 'routines';
    currentTab = 'routines';
    if (page) { page.dispose(); page = undefined; }
    closeLearned();
    body.replaceChildren();
    root.classList.add('agents-view--form');
    closeRoutine = renderRoutineForm(body, () => {
      closeRoutine?.();
      closeRoutine = null;
      root.classList.remove('agents-view--form');
      repaint();
    }, editing, from);
  };
  _openRoutine = openRoutine;
  const openMore = (): void => showChoices(moreButton, [
    ...(closeRoutine ? [] : page?.choices() ?? learned?.choices() ?? []),
    { id: 'settings', label: 'Settings…', group: '2_page', run: () => { void api.commands.executeCommand('agents.openSettings'); } },
  ]);
  _openMore = openMore;
  _showTab = (tab) => { tabSwitch.value = tab; currentTab = tab; repaint(); };


  const act = (key: string, work: () => Promise<unknown>): void => {
    if (busy.has(key)) return;
    busy.add(key);
    repaint();
    void work()
      .catch((err) => console.warn('[Agents] action failed:', err))
      .finally(() => { busy.delete(key); repaint(); });
  };

  const resolveApproval = (taskId: string, requestId: string, resolution: AgentApprovalResolution): void => {
    act(requestId, () => answerApproval(taskId, requestId, resolution));
  };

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

  /** What waits on him besides the companion's own, and the tasks that are running, given to the page. */
  function paint(s: IAgentsSnapshot): void {
    root.classList.toggle('agents-view--paused', s.paused);
    const note = body.querySelector('.agents-paused');
    if (s.paused && !note) { const box = $('div'); pausedNotice(box); body.prepend(...box.childNodes); } else if (!s.paused) note?.remove();

    const needs: INeed[] = openFindings().map((f) => ({
      id: `finding.${f.id}`, text: f.content,
      answers: [
        { id: `agents.finding.doIt.${f.id}`, label: 'Handle', run: () => { answerFinding(api, f, 'handle'); repaint(); } },
        { id: `agents.finding.dismiss.${f.id}`, label: 'Dismiss', run: () => { answerFinding(api, f, 'dismiss'); repaint(); } },
      ],
      more: [{ id: 'ask', label: 'Ask in Chat', icon: 'message-circle-question', run: () => { answerFinding(api, f, 'ask'); repaint(); } }],
    }));
    for (const n of s.needsYou) {
      if (busy.has(n.requestId)) continue;
      needs.push({
        id: `approval.${n.requestId}`, who: n.who, text: `wants to ${lowerFirst(n.what)}`, tip: n.detail || undefined,
        answers: [
          { id: `agents.approval.allow.${n.requestId}`, label: 'Allow', run: () => resolveApproval(n.taskId, n.requestId, 'approve-once') },
          { id: `agents.approval.reject.${n.requestId}`, label: 'Reject', run: () => resolveApproval(n.taskId, n.requestId, 'deny') },
        ],
        more: [
          { id: 'allowTask', label: 'Allow This Task', icon: 'check-check', run: () => resolveApproval(n.taskId, n.requestId, 'approve-for-task') },
          { id: 'watch', label: 'Watch', icon: 'eye', run: () => { void api.commands.executeCommand('agents.openRun', n.taskId, n.who); } },
        ],
      });
    }

    const tasks: ITaskLine[] = s.running.filter((r) => r.kind !== 'run' && r.state !== 'waiting').map((r) => {
      const more: IMenuChoice | undefined = busy.has(r.taskId) ? undefined
        : r.action === 'pause' ? { id: 'pause', label: 'Pause', icon: 'pause', run: () => act(r.taskId, () => svc.sessions!.requestStopAfterCurrentStep(r.taskId)) }
          : r.action === 'continue' ? { id: 'continue', label: 'Continue', icon: 'play', run: () => act(r.taskId, async () => { await svc.sessions!.continueTask(r.taskId); await svc.execution?.runTask(r.taskId); }) }
            : undefined;
      return { item: r, open: () => { void api.commands.executeCommand('agents.openRun', r.taskId, r.name); }, ...(more ? { more } : {}) };
    });
    page?.setAround({ needs, tasks });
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
            openMade: (made) => {
              if (made.command) { void api.commands.executeCommand(made.command, ...(made.commandArgs ?? [])).catch(() => api.window.showWarningMessage('The tool that made this is turned off, so it cannot be opened.')); return; }
              if (made.uri && api.services.has(ILinkResolverService)) void api.services.get<ILinkResolverService>(ILinkResolverService).open(made.uri);
            },
            transcript: (sessionId, title) => { void api.commands.executeCommand('chat.openArchivedRun', { sessionId, title }).catch(() => undefined); },
          });
        }
        void readSnapshot(api).then((s) => { if (!disposed && !closeRoutine && currentTab === 'companion') paint(s); });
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
      closeLearned();
      clearTimeout(heal);
      clearInterval(tick);
      busy = new Set();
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

function lowerFirst(s: string): string {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}
