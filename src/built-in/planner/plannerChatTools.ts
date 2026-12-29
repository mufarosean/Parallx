// plannerChatTools.ts — three consolidated chat tools the AI can call.
//
// captureTask:  create-or-update a task (taskId presence switches mode).
// captureEvent: create-or-update an event (eventId presence switches mode).
// read:         single reader, discriminated by `what` ('tasks' | 'events' | 'free-slot').
//
// All tools are no-confirmation. Capture writes are safe by default because
// new tasks land in status='reviewing' — they're visible to the user in the
// review queue rather than silently merged into their planned work.

import { toDisposable, type IDisposable } from '../../platform/lifecycle.js';
import type { PlannerDataService } from './plannerDataService.js';
import type { IPlannerSyncController } from './sync/plannerSyncOrchestrator.js';
import type { PlannerEvent, PlannerTask } from './plannerTypes.js';
import { TASK_STATUSES, PlannerArgError, endOfDayAfter, flag, given, names, nextTags, number, text, when, word } from './plannerToolArgs.js';
import { editEvent } from './plannerEventEdit.js';
import { describeRRule } from './plannerRecurrence.js';
import { appDateString, assistantTimeZone, formatLocalDateTime, startOfAppDay } from '../../services/localTime.js';

interface ChatApi {
  registerTool(toolId: string, def: {
    description: string;
    parameters: object;
    requiresConfirmation: boolean;
    handler: (args: unknown) => Promise<{ content: string; isError?: boolean }>;
  }): IDisposable;
}

function ok(payload: unknown): { content: string; isError?: boolean } {
  return { content: JSON.stringify(payload) };
}

/** Local-time echo block for capture results — the model reads THESE back to
 *  the user instead of (mis)computing from raw epoch numbers. */
function localEcho(fields: Record<string, number | null | undefined>): Record<string, unknown> {
  const out: Record<string, unknown> = { timezone: localTimezone() };
  for (const [key, ms] of Object.entries(fields)) {
    if (typeof ms === 'number' && Number.isFinite(ms)) out[key] = fmtLocal(ms);
  }
  return out;
}
function err(message: string): { content: string; isError: true } {
  return { content: message, isError: true };
}

// Models misread raw epoch ms — hand them local human-readable strings alongside
// the numbers so they read times instead of (mis)computing them.
function fmtLocal(ms: number): string {
  return formatLocalDateTime(ms, { bare: true });
}
function fmtDay(ms: number): string {
  return appDateString(ms, { weekday: 'short', month: 'short', day: 'numeric' });
}
function startOfTodayMs(): number {
  return startOfAppDay(Date.now());
}
function localTimezone(): string {
  return assistantTimeZone() || 'local';
}

/**
 * Resolve the calendar an item should land in from `calendarId` / `calendarName`
 * args. Returns `{ calendarId }` (undefined = let the data service pick the
 * default), or `{ error }` when a named/id'd calendar can't be found — so the
 * agent gets a correctable message rather than a silent wrong-calendar write.
 */
async function resolveCalendarArg(
  data: PlannerDataService,
  args: Record<string, unknown>,
): Promise<{ calendarId?: string; error?: string }> {
  const rawId = typeof args.calendarId === 'string' ? args.calendarId.trim() : '';
  const rawName = typeof args.calendarName === 'string' ? args.calendarName.trim() : '';
  if (!rawId && !rawName) return {}; // no target named → default resolution downstream

  if (rawId) {
    const cal = await data.getCalendar(rawId);
    if (!cal) return { error: `Calendar not found: "${rawId}". Call planner.read what="calendars" to list valid calendars.` };
    return { calendarId: cal.id };
  }
  const cals = await data.listCalendars();
  const needle = rawName.toLowerCase();
  const whole = cals.filter((c) => c.name.toLowerCase() === needle);
  const hits = whole.length > 0 ? whole : cals.filter((c) => c.name.toLowerCase().includes(needle));
  if (hits.length > 1) return { error: `${hits.length} calendars match "${rawName}": ${hits.map((c) => `${c.name} (${c.id})`).join(', ')}. Give the calendarId of one.` };
  const match = hits[0];
  if (!match) return { error: `No calendar matches "${rawName}". Call planner.read what="calendars" to list valid calendars.` };
  return { calendarId: match.id };
}

/** The fields that differ, each before and after; times as the user reads them. */
function changesBetween<T extends PlannerTask | PlannerEvent>(before: T, after: T, fields: readonly (keyof T & string)[]): Record<string, { before: unknown; after: unknown }> {
  const out: Record<string, { before: unknown; after: unknown }> = {};
  const said = (key: string, v: unknown): unknown => (key.endsWith('At') && typeof v === 'number' ? fmtLocal(v) : v === '' || v === undefined ? null : v);
  for (const key of fields) {
    const [a, b] = [said(key, before[key]), said(key, after[key])];
    if (JSON.stringify(a) !== JSON.stringify(b)) out[key] = { before: a, after: b };
  }
  return out;
}

const TASK_FIELDS = ['title', 'description', 'status', 'dueAt', 'reminderAt', 'tags', 'calendarId'] as const;
const EVENT_FIELDS = ['title', 'description', 'startAt', 'endAt', 'allDay', 'location', 'calendarId'] as const;

/** Fields the call empties by name, each one that can be, and not also set. */
function readClear(args: Record<string, unknown>, known: readonly string[]): Set<string> {
  const asked = names(args, 'clear') ?? [];
  const wrong = asked.filter((f) => !known.includes(f));
  if (wrong.length > 0) throw new PlannerArgError(`\`clear\` takes ${known.join(', ')}, not ${wrong.join(', ')}.`);
  const both = asked.filter((f) => given(args[f]));
  if (both.length > 0) throw new PlannerArgError(`${both.join(', ')} is both given and named in \`clear\`. Say one or the other.`);
  return new Set(asked);
}

/** Run a handler: what it could not use, or could not do, becomes the answer, with nothing done. */
function answering(tool: string, run: (args: Record<string, unknown>) => Promise<{ content: string; isError?: boolean }>) {
  return async (raw: unknown): Promise<{ content: string; isError?: boolean }> => {
    try {
      return await run((raw ?? {}) as Record<string, unknown>);
    } catch (e) {
      if (e instanceof PlannerArgError) return err(`Nothing was done. ${e.message}`);
      return err(`${tool} failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
}

// ─── Tool: planner.captureTask ───────────────────────────────────────────────

const CAPTURE_TASK_PARAMETERS = {
  type: 'object',
  properties: {
    taskId: {
      type: 'string',
      description: 'Existing task id (e.g. "task-…"). When present this is an update. When absent, a new task is created. Use updates to mark done (status="done"), cancel (status="cancelled"), or set a real due date the user picked.',
    },
    title: {
      type: 'string',
      description: 'Short user-facing title. Required on create.',
    },
    description: {
      type: 'string',
      description: 'Optional longer-form context for the task.',
    },
    status: {
      type: 'string',
      enum: ['reviewing', 'planned', 'done', 'cancelled'],
      description: 'Task lifecycle. New tasks default to "reviewing" so they sit in the user\'s review queue without breaking their current flow. Use "planned" once a real due date is picked; "done" to complete; "cancelled" as the soft-delete path.',
    },
    dueAt: {
      type: 'string',
      description: 'Due date: "YYYY-MM-DD" (local midnight), zone-less ISO like "2026-07-20T15:00" (the user\'s LOCAL time — preferred; do NOT append "Z", that means UTC and lands hours off), or a relative shortcut like "+5d" / "+3h". On create the default is "+5d" so journaling-style capture doesn\'t pull the user into a date picker.',
    },
    reminderAt: {
      type: 'string',
      description: 'Optional reminder time (same format as dueAt — zone-less = user\'s local time). Fires once via the in-app notification service.',
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: 'Tag list. On update send every tag the task should have; ones to take off go in removeTags.',
    },
    removeTags: { type: 'array', items: { type: 'string' }, description: '(update) Tags the user wants off the task.' },
    clear: { type: 'array', items: { type: 'string', enum: ['description', 'dueAt', 'reminderAt', 'tags'] }, description: '(update) Fields to empty. An empty value never empties a field.' },
    duplicate: { type: 'boolean', description: '(create) True when the user wants a second task with a title an open task already has.' },
    calendarId: {
      type: 'string',
      description: 'Optional calendar id to file the task under (see planner.read what="calendars"). Tasks sync to Google Tasks whenever Google task sync is on, regardless of calendar. Omit to use the default.',
    },
    calendarName: {
      type: 'string',
      description: 'Optional calendar name (case-insensitive) as an alternative to calendarId.',
    },
    sourceUri: {
      type: 'string',
      description: 'Optional URI identifying where the task was captured (e.g. a journal page URI). Helpful for "jump back to the conversation that captured this".',
    },
  },
};

// ─── Tool: planner.captureEvent ──────────────────────────────────────────────

const CAPTURE_EVENT_PARAMETERS = {
  type: 'object',
  properties: {
    eventId: {
      type: 'string',
      description: 'Existing event id. Present = update, absent = create. The id of one day of a repeating event (from planner.read) changes that day only.',
    },
    title: {
      type: 'string',
      description: 'Short user-facing title. Required on create.',
    },
    description: {
      type: 'string',
      description: 'Optional longer-form description / agenda.',
    },
    startAt: {
      type: 'string',
      description: 'Event start. Zone-less ISO like "2026-07-20T15:00" is the user\'s LOCAL time (preferred — do NOT append "Z", that means UTC and shifts the event by the timezone offset); "YYYY-MM-DD" = local midnight; "+1d" style relatives also work. Required on create.',
    },
    endAt: {
      type: 'string',
      description: 'Event end (same format as startAt — zone-less = local). On create it defaults to the user\'s usual event length; on update, moving only startAt keeps the length. Must be >= startAt.',
    },
    wholeSeries: { type: 'boolean', description: 'True only when the user wants EVERY day of a repeating event changed.' },
    clear: { type: 'array', items: { type: 'string', enum: ['description', 'location'] }, description: '(update) Fields to empty. An empty value never empties a field.' },
    duplicate: { type: 'boolean', description: '(create) True when the user wants a second event with the same title and start.' },
    allDay: {
      type: 'boolean',
      description: 'Whether this is an all-day event. When true, startAt is treated as the start of the day and endAt as the end.',
    },
    location: {
      type: 'string',
      description: 'Optional location string.',
    },
    calendarId: {
      type: 'string',
      description: 'Calendar id the event belongs to (see planner.read what="calendars"). To make an event appear on the user\'s GOOGLE calendar, use a calendar whose syncsToGoogle is true. Omit to use the default (which targets the Google-synced calendar when connected).',
    },
    calendarName: {
      type: 'string',
      description: 'Calendar name (case-insensitive) as an alternative to calendarId — e.g. "Work" or the account email for the primary Google calendar.',
    },
  },
};

// ─── Tool: planner.read ──────────────────────────────────────────────────────

const READ_PARAMETERS = {
  type: 'object',
  required: ['what'],
  properties: {
    what: {
      type: 'string',
      enum: ['tasks', 'events', 'free-slot', 'calendars'],
      description: 'Discriminator. "tasks" returns matching tasks; "events" returns events in a time window; "free-slot" returns the first open calendar block of the requested duration; "calendars" lists the user\'s calendars with which ones sync to Google (use this to pick where an event should land).',
    },
    // tasks-only filters
    status: {
      type: 'string',
      enum: ['reviewing', 'planned', 'done', 'cancelled'],
      description: '(tasks) Filter by lifecycle status. Omit to get everything except cancelled.',
    },
    dueWithinDays: {
      type: 'number',
      description: '(tasks) Limit to tasks due from the start of today to the end of the day N days from now: 0 is today, 1 today and tomorrow.',
    },
    includeUndated: {
      type: 'boolean',
      description: '(tasks) Include tasks with no due date — e.g. for surfacing the review queue.',
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: '(tasks) Require all listed tags.',
    },
    // events-only filters
    from: {
      type: 'string',
      description: '(events) Window start (ISO 8601 / YYYY-MM-DD / relative). Defaults to the START OF TODAY (local). For a single specific day, pass that day\'s date (00:00).',
    },
    to: {
      type: 'string',
      description: '(events) Window end. Defaults to "+7d". For a single day, pass the END of that day (e.g. the next date at 00:00) so you get exactly that day, not the whole week.',
    },
    // free-slot
    durationMinutes: {
      type: 'number',
      description: '(free-slot) How long an open block to find. Required for free-slot.',
    },
    withinDays: {
      type: 'number',
      description: '(free-slot) How many days ahead to search. Defaults to 7. Max 60.',
    },
    startHour: {
      type: 'number',
      description: '(free-slot) Earliest hour of the working window (0-23). Defaults to 9.',
    },
    endHour: {
      type: 'number',
      description: '(free-slot) Latest hour of the working window (1-24). Defaults to 18.',
    },
    limit: {
      type: 'number',
      description: '(tasks/events) Rows to return (default 50, at most 500). `total` says how many there are.',
    },
    offset: { type: 'number', description: '(tasks/events) Rows to skip, to read on when `total` is more than was returned.' },
  },
};

// ─── Registration ────────────────────────────────────────────────────────────

export function registerPlannerChatTools(
  chat: ChatApi,
  data: PlannerDataService,
  sync?: IPlannerSyncController,
): IDisposable {
  const disposables: IDisposable[] = [];

  // After an agent write, kick a reconcile so the change reaches Google promptly
  // (instead of waiting for the next timer tick). Best-effort: never block or
  // throw into the tool result — if it's already running or offline, the timer
  // still catches up.
  const nudgeSync = (): void => {
    if (!sync || sync.isRunning) return;
    void Promise.resolve(sync.syncNow()).catch(() => { /* timer will retry */ });
  };

  disposables.push(chat.registerTool('planner.captureTask', {
    description:
      'Create or update a planner task. Present a taskId to update an existing task; omit it to capture a new one. New tasks default to status="reviewing" and dueAt="+5d" so journaling-style capture lands in the user\'s review queue without breaking their flow. Mark complete with status="done"; soft-delete with status="cancelled". The answer lists what changed, before and after.',
    parameters: CAPTURE_TASK_PARAMETERS,
    requiresConfirmation: false,
    handler: answering('captureTask', async (args) => {
      const taskId = text(args, 'taskId');
      const title = text(args, 'title');
      const description = text(args, 'description');
      const status = word(args, 'status', TASK_STATUSES);
      const dueAt = when(args, 'dueAt');
      const reminderAt = when(args, 'reminderAt');
      const tags = names(args, 'tags');
      const removeTags = names(args, 'removeTags');
      const clear = readClear(args, ['description', 'dueAt', 'reminderAt', 'tags']);
      const cal = await resolveCalendarArg(data, args);
      if (cal.error) return err(cal.error);

      if (taskId) {
        const before = await data.getTask(taskId);
        if (!before) return err(`Task not found: ${taskId}. Read the tasks with planner.read what="tasks" and use an id from there.`);
        const after = await data.updateTask(taskId, {
          title,
          description: clear.has('description') ? null : description,
          status,
          dueAt: clear.has('dueAt') ? null : dueAt,
          // The same reminder again would ring a second time.
          reminderAt: clear.has('reminderAt') ? null : reminderAt === before.reminderAt ? undefined : reminderAt,
          tags: clear.has('tags') ? [] : nextTags(before.tags, tags, removeTags),
          calendarId: cal.calendarId,
        });
        if (!after) return err(`Task not found: ${taskId}`);
        const changed = changesBetween(before, after, TASK_FIELDS);
        const none = Object.keys(changed).length === 0;
        if (!none) nudgeSync();
        return ok({
          result: none ? 'Nothing was changed: the task was already like this.' : 'Changed. Every other field is as it was.',
          changed, task: after, localTimes: localEcho({ dueAt: after.dueAt, reminderAt: after.reminderAt }),
        });
      }

      if (!title) return err('createTask requires a title. To change a task that exists, pass its taskId.');
      if (removeTags || clear.size > 0) return err('Nothing was done. `removeTags` and `clear` change a task that exists: pass its taskId.');
      if (!flag(args, 'duplicate')) {
        const twin = (await data.listTasks({ status: ['reviewing', 'planned'] })).find((t) => t.title.trim().toLowerCase() === title.toLowerCase());
        if (twin) return err(`Nothing was created. There is already an open task "${twin.title}" (taskId: ${twin.id}${twin.dueAt !== null ? `, due ${fmtLocal(twin.dueAt)}` : ''}). To change it, call again with that taskId. Only if the user wants a second one, call again with duplicate: true.`);
      }
      const created = await data.createTask({
        title,
        description,
        status: status ?? 'reviewing',
        // Default the due date for the "log it and move on" capture flow.
        dueAt: dueAt ?? Date.now() + 5 * 86_400_000,
        reminderAt: reminderAt ?? null,
        tags,
        calendarId: cal.calendarId,
        sourceUri: text(args, 'sourceUri'),
      });
      nudgeSync();
      return ok({
        result: `Created.${dueAt === undefined ? ' No due date was given, so it is due in 5 days.' : ''}`,
        task: created, localTimes: localEcho({ dueAt: created.dueAt, reminderAt: created.reminderAt }),
      });
    }),
  }));

  disposables.push(chat.registerTool('planner.captureEvent', {
    description:
      'Create or update a planner calendar event. Present an eventId to update; omit it to create. For a repeating event the id of a day changes that day only; every day only with wholeSeries: true. startAt is required on create. To place an event on the user\'s GOOGLE calendar, target a calendar whose syncsToGoogle is true (call planner.read what="calendars" first to find it, or omit calendarId to use the default, which targets the Google-synced calendar when connected). Created/updated events reconcile to Google automatically.',
    parameters: CAPTURE_EVENT_PARAMETERS,
    requiresConfirmation: false,
    handler: answering('captureEvent', async (args) => {
      const eventId = text(args, 'eventId');
      const title = text(args, 'title');
      const description = text(args, 'description');
      const startAt = when(args, 'startAt');
      const endAt = when(args, 'endAt');
      const allDay = flag(args, 'allDay');
      const location = text(args, 'location');
      const wholeSeries = flag(args, 'wholeSeries') ?? false;
      const clear = readClear(args, ['description', 'location']);
      const cal = await resolveCalendarArg(data, args);
      if (cal.error) return err(cal.error);

      if (eventId) {
        const { before, after, scope } = await editEvent(data, {
          id: eventId,
          wholeSeries,
          patch: {
            title, startAt, endAt, allDay,
            description: clear.has('description') ? null : description,
            location: clear.has('location') ? null : location,
            calendarId: cal.calendarId,
          },
        });
        const changed = changesBetween(before, after, EVENT_FIELDS);
        const none = Object.keys(changed).length === 0;
        if (!none) nudgeSync();
        return ok({
          result: none ? 'Nothing was changed: the event was already like this.' : `Changed ${scope}.`,
          changed, event: after, localTimes: localEcho({ startAt: after.startAt, endAt: after.endAt }),
        });
      }

      if (!title) return err('createEvent requires a title. To change an event that exists, pass its eventId.');
      if (startAt === undefined) return err('createEvent requires a startAt.');
      if (wholeSeries || clear.size > 0) return err('Nothing was done. `wholeSeries` and `clear` change an event that exists: pass its eventId.');
      if (endAt !== undefined && endAt < startAt) return err(`Nothing was done. The end (${fmtLocal(endAt)}) is before the start (${fmtLocal(startAt)}).`);
      if (!flag(args, 'duplicate')) {
        const twin = (await data.listEvents({ from: startAt, to: startAt, all: true })).find((e) => e.startAt === startAt && e.title.trim().toLowerCase() === title.toLowerCase());
        if (twin) return err(`Nothing was created. "${twin.title}" is already on the calendar at ${fmtLocal(startAt)} (eventId: ${twin.id}). To change it, call again with that eventId. Only if the user wants a second one, call again with duplicate: true.`);
      }
      const created = await data.createEvent({
        title,
        description,
        startAt,
        endAt,
        allDay: allDay ?? false,
        location,
        calendarId: cal.calendarId,
      });
      nudgeSync();
      return ok({ result: 'Created.', event: created, localTimes: localEcho({ startAt: created.startAt, endAt: created.endAt }) });
    }),
  }));

  disposables.push(chat.registerTool('planner.read', {
    description:
      'Read planner data. `what="tasks"` returns matching tasks (status / dueWithinDays / tags / includeUndated). `what="events"` returns events in a time window (from / to) — recurring events are already expanded into per-day instances. `what="free-slot"` returns the first open calendar block of the requested durationMinutes within withinDays. `what="calendars"` lists the user\'s calendars with `syncsToGoogle` and `isDefaultForNewEvents`. For "what\'s on my calendar today", call what="events" with from = start of today and to = start of tomorrow. Each result includes local human-readable `start`/`end`/`day` plus a top-level `now`/`timezone` — READ THOSE for times; do not recompute from the raw epoch `startAt`/`endAt`, and never invent events that are not in the returned list.',
    parameters: READ_PARAMETERS,
    requiresConfirmation: false,
    handler: answering('read', async (args) => {
      const what = text(args, 'what') ?? '';
      /** One page of a list, and what to say when there is more. */
      const page = <T>(all: readonly T[]): { rows: T[]; count: Record<string, unknown> } => {
        const limit = Math.floor(number(args, 'limit', 1, 500) ?? 50);
        const offset = Math.floor(number(args, 'offset', 0, 1_000_000) ?? 0);
        const rows = all.slice(offset, offset + limit);
        const end = offset + rows.length;
        return { rows, count: { total: all.length, returned: rows.length, ...(end < all.length ? { more: `Only rows ${offset + 1} to ${end} of ${all.length} are here. Read on with offset: ${end}.` } : {}) } };
      };

      if (what === 'tasks') {
        const days = number(args, 'dueWithinDays', 0, 3650);
        const status = word(args, 'status', TASK_STATUSES);
        const tags = names(args, 'tags');
        const today = startOfTodayMs();
        const all = await data.listTasks({
          status,
          dueFrom: days !== undefined ? today : undefined,
          dueTo: days !== undefined ? endOfDayAfter(Math.floor(days)) : undefined,
          includeUndated: flag(args, 'includeUndated') ?? false,
          tags,
        });
        const { rows, count } = page(all);
        const overdue = days === undefined ? 0
          : (await data.listTasks({ status: ['reviewing', 'planned'], dueTo: today - 1, tags })).length;
        return ok({
          now: fmtLocal(Date.now()),
          timezone: localTimezone(),
          ...count,
          ...(overdue > 0 ? { overdue: `${overdue} open task(s) were due before today and are not in this list. Leave out dueWithinDays to see them.` } : {}),
          tasks: rows.map((t) => ({ ...t, due: t.dueAt != null ? fmtLocal(t.dueAt) : null })),
        });
      }
      if (what === 'events') {
        // Default the window to the START OF TODAY (not "now") so a bare "what's
        // on my calendar today" includes events that already started/ended this
        // morning — otherwise the model sees a half-day and invents the rest.
        const from = when(args, 'from') ?? startOfTodayMs();
        const to = when(args, 'to') ?? Math.max(from, Date.now()) + 7 * 86_400_000;
        if (to < from) return err(`events: the window ends (${fmtLocal(to)}) before it starts (${fmtLocal(from)}).`);
        const { rows, count } = page(await data.listEvents({ from, to, all: true }));
        return ok({
          now: fmtLocal(Date.now()),
          timezone: localTimezone(),
          windowStart: fmtLocal(from),
          windowEnd: fmtLocal(to),
          ...count,
          events: rows.map((e) => ({
            id: e.id,
            title: e.title,
            start: fmtLocal(e.startAt),
            end: fmtLocal(e.endAt),
            day: fmtDay(e.startAt),
            allDay: e.allDay,
            location: e.location,
            description: e.description,
            calendarId: e.calendarId,
            seriesId: e.seriesId ?? null,
            ...(e.recurrence ? { repeats: describeRRule(e.recurrence) } : {}),
            startAt: e.startAt,
            endAt: e.endAt,
          })),
        });
      }
      if (what === 'free-slot') {
        const durationMinutes = number(args, 'durationMinutes', 1, 1440);
        if (durationMinutes === undefined) return err('free-slot requires a positive durationMinutes.');
        const withinDays = number(args, 'withinDays', 1, 60) ?? 7;
        const startHour = number(args, 'startHour', 0, 23);
        const endHour = number(args, 'endHour', 1, 24);
        if ((endHour ?? 18) <= (startHour ?? 9)) return err(`free-slot: the day has to end after it starts (startHour ${startHour ?? 9}, endHour ${endHour ?? 18}).`);
        if (durationMinutes > ((endHour ?? 18) - (startHour ?? 9)) * 60) return err(`free-slot: ${durationMinutes} minutes do not fit between ${startHour ?? 9}:00 and ${endHour ?? 18}:00. Give a wider startHour and endHour.`);
        const slot = await data.findFreeSlot({ durationMinutes, withinDays, startHour, endHour });
        if (!slot) return ok({ slot: null, message: `No open slot of ${durationMinutes} minutes in the next ${withinDays} day(s) between ${startHour ?? 9}:00 and ${endHour ?? 18}:00.` });
        return ok({ slot: { ...slot, start: fmtLocal(slot.startAt), end: fmtLocal(slot.endAt) } });
      }
      if (what === 'calendars') {
        const cals = await data.listCalendars();
        const defaultId = await data.resolveDefaultEventCalendarId();
        return ok({
          calendars: cals.map((c) => ({
            id: c.id,
            name: c.name,
            color: c.color,
            syncsToGoogle: c.sourceProvider === 'google',
            googleCalendarId: c.sourceId ?? null,
            isDefaultForNewEvents: c.id === defaultId,
          })),
        });
      }
      return err(`Unknown what: "${what}". Use "tasks", "events", "free-slot", or "calendars".`);
    }),
  }));

  return toDisposable(() => {
    for (const d of disposables) {
      try { d.dispose(); } catch { /* noop */ }
    }
  });
}
