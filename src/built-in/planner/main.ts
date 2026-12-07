// Planner Built-In Tool — M82 activation entry point.
//
// Registers parallx.planner: own SQLite tables (planner_tasks +
// planner_events), sidebar view, editor pane (Tasks + Calendar tabs),
// three chat tools (captureTask / captureEvent / read), three dashboard
// widgets (tasks summary, calendar agenda, calendar view), and an
// in-process reminder scheduler.
//
// Sync provider registration hook (registerSyncProvider) ships in M82 so
// a future Google Calendar provider can plug in without a migration.

import { isDevMode } from '../../platform/devMode.js';
import './planner.css';

import { toDisposable, type IDisposable } from '../../platform/lifecycle.js';
import type { ToolContext } from '../../tools/toolModuleLoader.js';
import type { PlannerDataService } from './plannerDataService.js';
import { PlannerDataWithEntries } from './plannerEntries.js';
import { IDatabaseService } from '../../services/serviceTypes.js';
import type { ICalendarSyncProvider } from './plannerTypes.js';
import { PlannerSidebar } from './plannerSidebar.js';
import { PlannerEditorProvider, PLANNER_PLACES } from './plannerEditorProvider.js';
import { PLANNER_TASK_FILTERS } from './plannerTaskFilters.js';
import type { PlacesApi } from '../../api/bridges/placesBridge.js';
import { carryPlannerOver, plannerDayString, type PlannerOver } from './plannerNavState.js';
import { PlannerReminderScheduler } from './plannerReminderScheduler.js';
import { registerPlannerChatTools } from './plannerChatTools.js';
import { registerPlannerDashboardWidgets } from './widgets/registerPlannerWidgets.js';
import { registerPlannerHomeCard } from './plannerHomeCard.js';
import { agendaBlock } from './plannerAgendaBlock.js';
import { registerTaskSource } from '../../services/taskSources.js';
import { registerScheduleSource } from '../../services/scheduleSources.js';
import { createPlannerSettingsPanel } from './plannerSettingsPanel.js';
import { settingsPanelRegistry } from '../../services/settingsPanelRegistry.js';
import { PlannerSyncOrchestrator } from './sync/plannerSyncOrchestrator.js';
import { GoogleCalendarSyncProvider, GOOGLE_PROVIDER_ID } from './sync/googleCalendarSyncProvider.js';
import { googleSync } from './sync/googleClient.js';
import { IActivityJournalService } from '../../services/activityJournalService.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';
import { plannerTaskLinks, registerPlannerWithCompanion } from './plannerCompanion.js';
import { addAppDays, startOfAppDay } from '../../services/localTime.js';
import { plannerEntryOpener, registerPlannerCalendarSource } from './plannerCalendarSource.js';
import { closePlannerEventPopover } from './plannerEventPopover.js';

// ─── API surface ────────────────────────────────────────────────────────────

interface ParallxApi {
  commands: {
    registerCommand(id: string, handler: (...args: unknown[]) => unknown): IDisposable;
    executeCommand<T = unknown>(id: string, ...args: unknown[]): Promise<T>;
  };
  canvas: {
    registerBlock(registration: import('../../api/bridges/canvasBlocksBridge.js').CanvasBlockRegistration): IDisposable;
  };
  home?: { registerCardProvider?(provider: import('../../api/homeApi.js').ToolHomeCardProvider): IDisposable };
  dashboard: {
    registerWidgetType<TConfig = Record<string, unknown>>(
      registration: import('../../api/bridges/dashboardBridge.js').WidgetTypeRegistration<TConfig>,
    ): IDisposable;
  };
  views: {
    registerViewProvider(viewId: string, provider: { createView(container: HTMLElement): IDisposable }, options?: Record<string, unknown>): IDisposable;
  };
  editors: {
    registerEditorProvider(typeId: string, provider: { createEditorPane(container: HTMLElement, input?: unknown): IDisposable }): IDisposable;
    openEditor(options: { typeId: string; title: string; icon?: string; iconHtml?: string; instanceId?: string }): Promise<void>;
    openFileEditor?(uri: string, options?: { pinned?: boolean }): Promise<void>;
    focusEditor?(editorId: string): Promise<boolean>;
    readonly openEditors: readonly { id: string; name: string; description: string; isDirty: boolean; isActive: boolean; groupId: string }[];
    onDidChangeOpenEditors(listener: () => void): IDisposable;
  };
  places: PlacesApi;
  ui?: unknown;
  window: {
    showInputBox?(options?: { prompt?: string; value?: string; placeholder?: string }): Promise<string | undefined>;
    showInformationMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showWarningMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
    showErrorMessage(message: string, ...actions: { title: string }[]): Promise<{ title: string } | undefined>;
  };
  links: {
    open(uri: string): Promise<boolean>;
    resolveMetadata(uri: string): Promise<{ title: string; icon?: string } | null>;
    register?(contract: unknown): IDisposable;
  };
  chat?: {
    registerTool(toolId: string, def: {
      description: string;
      parameters: object;
      requiresConfirmation: boolean;
      handler: (args: unknown) => Promise<{ content: string; isError?: boolean }>;
    }): IDisposable;
  };
  services: {
    get<T>(id: { readonly id: string }): T;
    has(id: { readonly id: string }): boolean;
    registerInstance<T>(id: { readonly id: string }, instance: T): void;
  };
}

// ─── Module state ───────────────────────────────────────────────────────────

let _data: PlannerDataWithEntries | null = null;
let _scheduler: PlannerReminderScheduler | null = null;
let _orchestrator: PlannerSyncOrchestrator | null = null;
let _googleProviderReg: IDisposable | null = null;
const _syncProviders = new Map<string, ICalendarSyncProvider>();
const _dayLoadProviders = new Map<string, IDayLoadProvider>();

// ─── Public registry surface (planner.getRegistry command) ──────────────────

/**
 * One per-day load entry a provider reports for the calendar.
 * `dayStartMs` is the LOCAL midnight of the day the load belongs to.
 */
export interface IDayLoad {
  readonly dayStartMs: number;
  readonly count: number;
  /** Short human label for the badge tooltip, e.g. "flashcards due". */
  readonly label: string;
}

/**
 * A read-only per-day workload contributor. GENERIC seam: any
 * extension may register one via the live `planner.getRegistry` object —
 * flashcards reports scheduled reviews, but nothing here is flashcards-
 * specific. Providers contribute DECORATIONS (day badges), never rows.
 */
export interface IDayLoadProvider {
  readonly id: string;
  /** Loads for [fromMs, toMs) — return only days with count > 0. */
  getDayLoads(fromMs: number, toMs: number): Promise<readonly IDayLoad[]>;
  /** Optional change signal; the calendar re-renders on fire. */
  onDidChange?(listener: () => void): IDisposable;
}

export interface PlannerRegistry {
  /** Register a sync provider. Returns disposable. */
  registerSyncProvider(provider: ICalendarSyncProvider): IDisposable;
  /** Snapshot of currently registered providers. */
  listSyncProviders(): readonly ICalendarSyncProvider[];
  /** Register a per-day load decorator for the calendar views. */
  registerDayLoadProvider(provider: IDayLoadProvider): IDisposable;
  /** Snapshot of currently registered day-load providers. */
  listDayLoadProviders(): readonly IDayLoadProvider[];
  /** Direct access to the data service for in-process consumers. */
  readonly data: PlannerDataService;
}

// ─── Activate ───────────────────────────────────────────────────────────────

export async function activate(api: ParallxApi, context: ToolContext): Promise<void> {
  // 1. Migrations.
  await _runMigrations();

  // 2. Data service.
  _data = new PlannerDataWithEntries();
  context.subscriptions.push(_data);
  // Route SQL through the IDatabaseService tool bridge so planner writes
  // land on the unified data stream (STANDARDIZATION.md P2).
  if (api.services.has(IDatabaseService)) {
    _data.attachDatabase(
      api.services.get<import('../../services/serviceTypes.js').IDatabaseService>(IDatabaseService).asBridge(),
    );
  }

  // 2-. The calendar source while it runs (src/services/calendarSources.ts):
  //     any tool reads its events as busy time and puts its own days in it.
  context.subscriptions.push(registerPlannerCalendarSource(_data));

  // 2a. The Planner is a schedule source while it runs: the heartbeat and
  //     workflow facts read the user's open tasks, today and sync health
  //     through the generic hub (services/scheduleSources), never the Planner.
  {
    const data = _data;
    context.subscriptions.push(registerScheduleSource({
      id: 'parallx.planner',
      name: 'Planner',
      listOpenTasks: async () => {
        try {
          const tasks = await data.listTasks({ status: ['reviewing', 'planned'] });
          return tasks.map((t) => ({ title: t.title, dueAt: t.dueAt }));
        } catch { return []; }
      },
      // full task facts for the heartbeat's deterministic senses.
      listTaskFacts: async () => {
        try {
          const tasks = await data.listTasks({ status: ['reviewing', 'planned'], includeUndated: true });
          return tasks.map((t) => ({
            id: t.id, title: t.title, status: t.status, dueAt: t.dueAt, createdAt: t.createdAt,
          }));
        } catch { return []; }
      },
      // heartbeat follow-ups land in the review queue. The sourceUri
      // carries the finding key so the same finding never creates a second
      // OPEN task (completed/cancelled ones don't block a fresh follow-up).
      captureFollowUp: async (input: { title: string; description?: string; sourceKey: string }) => {
        try {
          const sourceUri = `parallx-heartbeat://${input.sourceKey}`;
          const open = await data.listTasks({ status: ['reviewing', 'planned'], includeUndated: true });
          if (open.some((t) => t.sourceUri === sourceUri)) return false;
          await data.createTask({
            title: input.title,
            description: input.description ?? null,
            status: 'reviewing',
            dueAt: null,
            tags: ['heartbeat'],
            sourceUri,
          });
          return true;
        } catch { return false; }
      },
      // morning digest inputs: today's events + tasks due today
      // (local calendar day).
      getToday: async () => {
        const hint = 'Open the planner for the full picture.';
        try {
          const start = startOfAppDay(Date.now());
          const end = addAppDays(start, 1);
          const [events, tasks] = await Promise.all([
            data.listEvents({ from: start, to: end, limit: 200 }),
            data.listTasks({ status: ['planned', 'reviewing'], dueFrom: start, dueTo: end }),
          ]);
          return { events: events.length, tasksDue: tasks.length, hint };
        } catch { return { events: 0, tasksDue: 0, hint }; }
      },
      // sync health for the rising-edge failure alert. Reads the
      // orchestrator lazily: it is constructed after this registration but
      // long before any heartbeat asks.
      getSyncHealth: async () => {
        try {
          const results = _orchestrator?.lastResults ?? [];
          if (results.length === 0) return null; // never ran / not configured
          const failing = results.filter((r) => !r.ok);
          if (failing.length === 0) return { failed: false, detail: null };
          const detail = failing
            .map((r) => `${r.provider}: ${r.error ?? 'unknown error'}`)
            .join('; ');
          return { failed: true, detail };
        } catch { return null; }
      },
    }));
  }

  // 2b. Sync registry + orchestrator. The registry hook (registerSyncProvider)
  //     has existed since M82; the orchestrator is what finally drives it —
  //     pulling/pushing for every registered provider on a timer + on demand.
  const publicRegistry: PlannerRegistry = {
    registerSyncProvider: (provider: ICalendarSyncProvider) => {
      _syncProviders.set(provider.id, provider);
      return toDisposable(() => { _syncProviders.delete(provider.id); });
    },
    listSyncProviders: () => [..._syncProviders.values()],
    registerDayLoadProvider: (provider: IDayLoadProvider) => {
      _dayLoadProviders.set(provider.id, provider);
      return toDisposable(() => { _dayLoadProviders.delete(provider.id); });
    },
    listDayLoadProviders: () => [..._dayLoadProviders.values()],
    get data() { return _data!; },
  };

  // Built-in Google provider lifecycle: registered iff a Google account is
  // connected. Called on activate and whenever the user connects/disconnects.
  const ensureGoogleProvider = async (): Promise<void> => {
    const status = await googleSync.status();
    if (status.connected && !_googleProviderReg) {
      _googleProviderReg = publicRegistry.registerSyncProvider(new GoogleCalendarSyncProvider(_data!));
    } else if (!status.connected && _googleProviderReg) {
      _googleProviderReg.dispose();
      _googleProviderReg = null;
    }
  };

  // One-time full re-pull. Per-event colour import (Google colorId → hex) was
  // added AFTER existing calendars were first synced. Because the events pull is
  // incremental (syncToken), those events are never re-fetched — so they'd keep
  // the calendar colour forever. Clear the stored syncTokens ONCE so the next
  // pull re-imports every event with its Google colour; incremental resumes after.
  const COLOR_REIMPORT_KEY = `sync.${GOOGLE_PROVIDER_ID}.colorReimport.v1`;
  try {
    if ((await _data.getSetting(COLOR_REIMPORT_KEY)) !== '1') {
      const syncedCals = await _data.listSyncedCalendars(GOOGLE_PROVIDER_ID);
      for (const c of syncedCals) {
        if (c.sourceId) await _data.setSetting(`sync.${GOOGLE_PROVIDER_ID}.cal.${c.sourceId}.token`, '');
      }
      await _data.setSetting(COLOR_REIMPORT_KEY, '1');
    }
  } catch (err) {
    console.warn('[Planner] colour re-import migration failed:', err);
  }

  _orchestrator = new PlannerSyncOrchestrator({
    data: _data,
    getProviders: () => [..._syncProviders.values()],
    ensureProviders: ensureGoogleProvider,
  });
  context.subscriptions.push(_orchestrator);

  // 2c. Settings panel in the unified Settings hub. The sidebar's Settings row
  //     deep-links straight here via settings.open('planner').
  context.subscriptions.push(settingsPanelRegistry.register(createPlannerSettingsPanel(_data, _orchestrator)));

  // 3. Sidebar view (lists tasks with filter chips).
  const sidebar = new PlannerSidebar(_data, {
    editors: api.editors,
    commands: api.commands,
    places: api.places,
    window: api.window,
  });
  context.subscriptions.push(sidebar);
  context.subscriptions.push(
    api.views.registerViewProvider('view.planner', {
      createView(container: HTMLElement): IDisposable {
        return sidebar.createView(container);
      },
    }),
  );

  // 4. Editor pane (Today + Tasks + Calendar). Routines live in Agents.
  const activityJournal = api.services.has(IActivityJournalService)
    ? api.services.get<import('../../services/activityJournalService.js').IActivityJournalService>(IActivityJournalService)
    : null;
  const editorProvider = new PlannerEditorProvider(_data, {
    editors: api.editors,
    commands: api.commands,
    links: api.links,
    window: api.window,
    // per-workspace UI-state persistence (calendar month/week/day).
    viewState: {
      get: <T>(key: string, defaultValue: T): T => context.workspaceState.get<T>(key, defaultValue),
      set: (key: string, value: unknown): void => { void context.workspaceState.update(key, value); },
    },
    activity: activityJournal ? { note: (n) => activityJournal.note(n as never) } : undefined,
    dayLoads: { get: () => [..._dayLoadProviders.values()] },
  }, _orchestrator ?? undefined);
  // Today, Calendar and Tasks are Planner's places (services/places.ts): one
  // tab, named for the place; the trail in the bar under the tabs; an
  // address each (parallx://place/planner/tasks?list=overdue).
  const listLabel = (key: string | undefined) => PLANNER_TASK_FILTERS.find((f) => f.key === key)?.label;
  context.subscriptions.push(
    api.places.register({
      id: 'planner',
      title: 'Planner',
      icon: 'px-planner',
      editorType: 'planner',
      places: PLANNER_PLACES,
      // Tasks on one of its lists is named for the list (as its page title is), All Tasks for Tasks.
      titleOf: (loc) => (loc.place === 'tasks' && loc.params?.list && loc.params.list !== 'all' ? listLabel(loc.params.list) ?? 'Tasks' : PLANNER_PLACES.find((p) => p.id === loc.place)?.title ?? 'Today'),
      trailOf: (loc) => {
        const list = loc.place === 'tasks' ? loc.params?.list : undefined;
        if (!list || list === 'all') return [{ label: PLANNER_PLACES.find((p) => p.id === loc.place)?.title ?? 'Today', location: { place: loc.place } }];
        return [{ label: 'Tasks', location: { place: 'tasks' } }, { label: listLabel(list) ?? list, location: loc }];
      },
      createView: (container, host) => editorProvider.createView(container, host),
    }),
  );

  // 5. Reminder scheduler.
  _scheduler = new PlannerReminderScheduler(_data, api);
  context.subscriptions.push(_scheduler);
  _scheduler.start();

  // 6. Chat tools (captureTask / captureEvent / read).
  if (api.chat?.registerTool) {
    context.subscriptions.push(registerPlannerChatTools(api.chat, _data, _orchestrator ?? undefined));
  } else if (isDevMode) {
    console.warn('[Planner] api.chat.registerTool not available — chat tools skipped.');
  }

  // 7. Public registry surface (sync providers + data service handle).
  //    publicRegistry is created in step 2b; here we just expose it as a command.
  context.subscriptions.push(
    api.commands.registerCommand('planner.getRegistry', () => publicRegistry),
  );

  // 8. Dashboard widgets — contributed through `api.dashboard`.
  //
  // Pre-M86 this polled `dashboard.getRegistry` with a backoff because
  // built-ins activate in parallel and the command might not exist yet.
  // The contribution hub is activation-order independent, so the polling
  // workaround is gone: register once, the dashboard picks it up whenever
  // it activates.
  context.subscriptions.push(registerPlannerDashboardWidgets(api.dashboard, _data));
  // Home: one card for today, read when Home asks.
  const homeCard = registerPlannerHomeCard(api, _data);
  if (homeCard) context.subscriptions.push(homeCard);
  // The timer (and anything else that offers tasks to work on) lists the
  // Planner's open tasks while it runs.
  context.subscriptions.push(registerTaskSource({
    id: 'parallx.planner',
    name: 'Planner',
    listOpenTasks: async () => (await _data!.listTasks({ status: ['planned', 'reviewing'], includeUndated: true }))
      .map((t) => ({ id: t.id, title: t.title })),
    setDone: async (id, done) => { await _data!.updateTask(id, done ? { status: 'done', completedAt: Date.now() } : { status: 'planned', completedAt: null }); },
  }));
  // A task has a link, and the companion knows the Planner's tasks, while the Planner runs.
  const openTaskById = (id: string): void => { void api.commands.executeCommand('planner.openTask', id); };
  try { const link = api.links.register?.(plannerTaskLinks(_data, openTaskById)); if (link) context.subscriptions.push(link); } catch (err) { console.warn('[Planner] link registration failed:', err); }
  if (api.services.has(ICompanionService)) {
    context.subscriptions.push(...registerPlannerWithCompanion(api.services.get<CompanionService>(ICompanionService), _data, openTaskById));
  }
  // The Agenda block for pages: offered only while the Planner runs.
  // An item's name opens it over its place; the block's Open Planner opens the Planner.
  context.subscriptions.push(api.canvas.registerBlock(agendaBlock(_data, (item) => void api.commands.executeCommand(
    item ? (item.kind === 'event' ? 'planner.openEvent' : 'planner.openTask') : 'planner.open', ...(item ? [item.id, item.at] : [])))));
  if (isDevMode) console.log('[Planner] dashboard widgets contributed');

  // 9. Commands.
  _registerCommands(api, context);

  // 10. Start the sync engine. start() registers the Google provider if an
  //     account is already connected, then runs an initial reconcile; the timer
  //     keeps it going. No-op until the user connects an account.
  _orchestrator.start();

  if (isDevMode) console.log('[Planner] activated');
}

// ─── Deactivate ─────────────────────────────────────────────────────────────

export async function deactivate(): Promise<void> {
  _scheduler?.dispose();
  _orchestrator?.dispose();
  _googleProviderReg?.dispose();
  _data?.dispose();
  _scheduler = null;
  _orchestrator = null;
  _googleProviderReg = null;
  _data = null;
  _syncProviders.clear();
}

// ─── Migrations ─────────────────────────────────────────────────────────────

async function _runMigrations(): Promise<void> {
  const electron = (window as { parallxElectron?: { database?: { isOpen(): Promise<{ isOpen: boolean }>; migrate(dir: string): Promise<{ error: { code: string; message: string } | null }> }; appPath?: string; platform?: string } }).parallxElectron;
  if (!electron?.database || !electron.appPath) {
    console.warn('[Planner] Cannot run migrations — database or appPath not available');
    return;
  }
  const status = await electron.database.isOpen();
  if (!status.isOpen) {
    console.warn('[Planner] Database not open — skipping migrations');
    return;
  }
  const sep = electron.platform === 'win32' ? '\\' : '/';
  const migrationsDir = [electron.appPath, 'src', 'built-in', 'planner', 'migrations'].join(sep);
  const result = await electron.database.migrate(migrationsDir);
  if (result.error) console.error('[Planner] Migration failed:', result.error.message);
  else if (isDevMode) console.log('[Planner] Migrations applied from:', migrationsDir);
}

// ─── Commands ───────────────────────────────────────────────────────────────


function _registerCommands(api: ParallxApi, context: ToolContext): void {
  context.subscriptions.push(
    // The Planner's tab as it is, or Today.
    api.commands.registerCommand('planner.open', async () => {
      await api.places.open({ tool: 'planner' });
    }),
  );

  // One of Planner's pages: Today (when run bare), Calendar on a day, or Tasks on one of its lists.
  // What the rows of Planner's column run.
  context.subscriptions.push(
    api.commands.registerCommand('planner.show', async (tab?: unknown, tasksFilter?: unknown, date?: unknown) => {
      const to = tab === 'calendar' || tab === 'tasks' ? tab : 'today';
      const list = to === 'tasks' && typeof tasksFilter === 'string' ? tasksFilter : null;
      const day = to === 'calendar' && typeof date === 'string' ? date : null;
      const params: Record<string, string> = {};
      if (list && list !== 'all') params.list = list;
      if (day) params.date = day;
      await api.places.open({ tool: 'planner', place: to, params });
    }),
  );

  // Tasks › Overdue: every open task whose day has passed (Today's Overdue count opens it).
  context.subscriptions.push(
    api.commands.registerCommand('planner.showOverdue', async () => {
      await api.places.open({ tool: 'planner', place: 'tasks', params: { list: 'overdue' } });
    }),
  );

  // A form, or an item in detail, opens as a popover over a place (the
  // places-and-things table: Planner has no things): the command goes to the
  // place, and what opens over it rides along to that place's drawing, once.
  const openOver = async (to: { place: string; params?: Record<string, string> }, over: PlannerOver, what: string): Promise<void> => {
    try {
      carryPlannerOver(to.place, over);
      await api.places.open({ tool: 'planner', place: to.place, ...(to.params ? { params: to.params } : {}) });
    } catch (err) {
      carryPlannerOver(to.place, null);
      console.error(`[Planner] ${what} failed:`, err);
      const msg = err instanceof Error ? err.message : String(err);
      await api.window.showErrorMessage(`Could not open ${what}: ${msg}`);
    }
  };

  // New Task: its form over Tasks.
  context.subscriptions.push(
    api.commands.registerCommand('planner.newTask', () => {
      // On one of Tasks' lists already: it stays on that list.
      const here = api.places.current('planner');
      return openOver(here?.place === 'tasks' && here.params ? { place: 'tasks', params: { ...here.params } } : { place: 'tasks' }, { form: 'newTask' }, 'the new task form');
    }),
  );

  // New Event: over the calendar (at 9 on the day in view) when the Planner is on it, else over Today (the next whole hour).
  context.subscriptions.push(
    api.commands.registerCommand('planner.newEvent', () => {
      const onCalendar = api.places.current('planner')?.place === 'calendar';
      return openOver({ place: onCalendar ? 'calendar' : 'today' }, { form: 'newEvent' }, 'the new event form');
    }),
  );

  // A task in detail: its popover over Tasks (a widget's row, the Agenda block, a reminder).
  context.subscriptions.push(
    api.commands.registerCommand('planner.openTask', (id?: unknown) => (typeof id === 'string' && id
      ? openOver({ place: 'tasks' }, { form: 'task', id }, 'the task')
      : api.places.open({ tool: 'planner', place: 'tasks' }))),
  );

  // An event in detail: its popover over the calendar, on the event's day.
  context.subscriptions.push(
    // `at`: the occurrence's start, for one of a series (its day, not the series' first).
    api.commands.registerCommand('planner.openEvent', async (id?: unknown, at?: unknown) => {
      if (typeof id !== 'string' || !id) { await api.places.open({ tool: 'planner', place: 'calendar' }); return; }
      const start = typeof at === 'number' && Number.isFinite(at) ? at : (await _data?.getEvent(id).catch(() => null))?.startAt;
      if (start === undefined) { await api.places.open({ tool: 'planner', place: 'calendar' }); return; }
      await openOver({ place: 'calendar', params: { date: plannerDayString(start), view: 'day' } }, { form: 'event', id, at: start }, 'the event');
    }),
  );

  // Another tool's day (an entry put through the core's calendar seam): opened where it lives, by that tool, while it runs.
  context.subscriptions.push(
    api.commands.registerCommand('planner.openEntry', async (id?: unknown) => {
      const event = typeof id === 'string' && id ? await _data?.getEvent(id).catch(() => null) : null;
      const opener = event ? plannerEntryOpener(event) : null;
      if (!opener) return false;
      closePlannerEventPopover();
      return opener.open().catch(() => false);
    }),
  );
}
