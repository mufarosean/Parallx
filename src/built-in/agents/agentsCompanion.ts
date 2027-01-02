// agentsCompanion.ts — the Companion page: what needs him, what is running,
// and what ran, by day.
//
// A run is one line and opens in place to its steps (agentsRunLine.ts). What
// the companion told or asked him, what wants his approval and a routine out
// of tries stand at the top until he answers. The heartbeat's looks are one
// line a day. The page stays mounted and changes in place, so what he is
// typing is never redrawn from under him.

import type { IDisposable } from '../../platform/lifecycle.js';
import { createBlock, createButton, createEmptyState, createIconButton, createInput, createSectionLabel, createSurface } from '../../ui/kit.js';
import { createIconElement } from '../../ui/iconRegistry.js';
import { showConfirmModal } from '../../api/notificationService.js';
import { addAppDays, appDateString, appDayKey, appTimeString, isSameAppDay } from '../../services/localTime.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';
import type { INotice } from '../../services/companion/companionNoticing.js';
import type { IExpectationView, IRecordEntry } from '../../services/companion/companionTypes.js';
import { buildRuns, type IRunCard } from '../../services/companion/companionRuns.js';
import { isQuiet, lookWords, plainName, startedBy, type IRunMade } from '../../services/companion/companionSteps.js';
import type { IRunningItem } from './agentsModel.js';
import { createRunLine, onEnter, openRun, place, pressable, showChoices, type Act, type IMenuChoice, type IRunLine, type IRunLineHost } from './agentsRunLine.js';
import type { ParallxApi } from './agentsServices.js';

/** How much of the Record the page reads at first, and with each Show More. */
const READ = 3_000;
/** Lines of earlier runs drawn at first, and added with each Show More. */
const SHOWN = 30;
/** Runs up to this entry were cleared from the page. */
const CLEARED = 'companion.page.cleared';

export type RunFilter = 'all' | 'heartbeat' | 'routines' | 'helpers';
/** What the page shows; it survives another tab and back. */
let filter: RunFilter = 'all';

/** The mounted page's controls, for its command. */
let _act: ((controlId: string) => void) | undefined;

/** The run to go to once the page has read what ran. */
let _reveal: { key: string; name: string } | undefined;
let _revealNow: (() => void) | undefined;
/** Go to the latest run of a routine: by its id, or the heartbeat, or by name for a job. */
export function revealLastRun(of: { key: string; name: string }): void { _reveal = of; _revealNow?.(); }

/** Run by the command every control of the page carries. */
export function companionPageAct(controlId: unknown): void { if (typeof controlId === 'string') _act?.(controlId); }

/** Something of another service that waits on him, drawn with the companion's own. */
export interface INeed {
  readonly id: string;
  /** Who it is from, before the words. */
  readonly who?: string;
  readonly text: string;
  readonly tip?: string;
  readonly answers: readonly { readonly id: string; readonly label: string; run(): void }[];
  readonly more?: readonly IMenuChoice[];
}

export interface ITaskLine { readonly item: IRunningItem; open(): void; readonly more?: IMenuChoice }

export interface ICompanionPageHooks {
  /** Stop a run that is going, by the chat session it runs in. */
  stopSession(sessionId: string): void;
  /** Run a routine again now. */
  runRoutine(routineId: string): void;
  /** A routine he never wants to hear of is not put under Needs you. */
  isSilent(routineId: string): boolean;
  openMade(made: IRunMade): void;
  transcript(sessionId: string, name: string): void;
}

export interface ICompanionPage extends IDisposable {
  /** What else waits on him, and the tasks that are running. */
  setAround(around: { needs: readonly INeed[]; tasks: readonly ITaskLine[] }): void;
  /** What the page's own ⋯ offers. */
  choices(): readonly IMenuChoice[];
}

function companionOf(api: ParallxApi): CompanionService | undefined {
  return api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined;
}

function dayWords(ts: number, now: number): string {
  if (isSameAppDay(ts, now)) return 'Today';
  if (isSameAppDay(ts, addAppDays(now, -1))) return 'Yesterday';
  return appDateString(ts, { weekday: 'long', month: 'long', day: 'numeric' });
}

function section(parent: HTMLElement | null, label: string): { el: HTMLElement; head: HTMLElement; body: HTMLElement } {
  const el = createBlock(parent, 'section', { className: 'agents-section' });
  // A heading, so a screen reader can move from section to section.
  const head = createSectionLabel(el, label);
  head.setAttribute('role', 'heading');
  head.setAttribute('aria-level', '3');
  return { el, head, body: createBlock(el, 'div', { className: 'agents-lines' }) };
}

interface IHeld { el: HTMLElement; sig: string; dispose(): void }

export function mountCompanion(host: HTMLElement, api: ParallxApi, hooks: ICompanionPageHooks): ICompanionPage {
  const root = createBlock(host, 'div', { className: 'agents-companion' });
  createSurface(root, { id: 'agents.companion', owner: 'agents', label: 'Companion' });
  root.setAttribute('data-px-id', 'agents.companion');
  const status = createBlock(root, 'div', { className: 'agents-companion__status', attrs: { 'aria-live': 'polite' } });
  const needsYou = section(root, 'Needs you');
  const now = section(root, 'Now');
  const days = createBlock(root, 'div', { className: 'agents-companion__days' });
  const foot = createBlock(root, 'div', { className: 'agents-companion__foot' });
  for (const s of [needsYou, now]) s.el.hidden = true;
  let empty: HTMLElement | undefined;

  const found = companionOf(api);
  if (!found) {
    createEmptyState(root, { icon: 'activity', headline: 'No Companion', hint: 'The record of what runs in the background is not available in this window.' });
    return { setAround: () => undefined, choices: () => [], dispose: () => root.remove() };
  }
  const companion: CompanionService = found;

  let disposed = false;
  let around: { needs: readonly INeed[]; tasks: readonly ITaskLine[] } = { needs: [], tasks: [] };
  const entries = new Map<number, IRecordEntry>();
  let views: readonly IExpectationView[] = [];
  let notices: readonly INotice[] = [];
  let away = new Set<string>();
  let cleared = 0;
  let reach = READ;
  let whole = false;
  let shown = SHOWN;
  const lines = new Map<string, IRunLine>();
  const held = new Map<string, IHeld>();
  const dayEls = new Map<string, ReturnType<typeof section>>();
  const openDays = new Set<string>();
  const openQuiet = new Set<string>();

  const say = (text: string): void => { status.textContent = text; };
  const acts = new Map<string, () => void>();
  const act: Act = (id, run) => { acts.set(id, run); return { command: 'agents.companion.act', args: [id] }; };
  _act = (id) => acts.get(id)?.();
  const myAct = _act;

  const lineHost: IRunLineHost = {
    companion, act, say,
    open: (made) => hooks.openMade(made),
    continueInChat: (attemptId) => { void api.commands.executeCommand('companion.continueInChat', { attemptId }).catch(() => say('Chat could not take this.')); },
    stop: (sessionId) => hooks.stopSession(sessionId),
    transcript: (sessionId, name) => hooks.transcript(sessionId, name),
  };

  let refocus: string | undefined;
  /** A node kept by key and made again only when what it shows changed. */
  const keep = (key: string, sig: string, make: () => { el: HTMLElement; dispose?(): void }): HTMLElement => {
    const had = held.get(key);
    if (had?.sig === sig) return had.el;
    // The control he is on is made again: the page gives it the focus back once it is drawn.
    if (had?.el.contains(document.activeElement)) refocus = document.activeElement?.getAttribute('data-px-id') ?? undefined;
    had?.dispose();
    const made = make();
    held.set(key, { el: made.el, sig, dispose: () => { made.dispose?.(); made.el.remove(); } });
    return made.el;
  };

  // ── What needs him ─────────────────────────────────────────────────────────

  const needBox = (id: string, label: string, text: string, who?: string, tip?: string): { el: HTMLElement; row: HTMLElement } => {
    const el = createBlock(null, 'div', { className: 'agents-need' });
    createSurface(el, { id, owner: 'agents', label: label.slice(0, 80), instance: label.slice(0, 80) });
    const words = createBlock(el, 'div', { className: 'agents-need__text', attrs: tip ? { title: tip } : {} });
    if (who) createBlock(words, 'strong', { text: who });
    createBlock(words, 'span', { text: who ? ` ${text}` : text });
    return { el, row: createBlock(el, 'div', { className: 'agents-need__answers' }) };
  };
  const answerRow = (row: HTMLElement, about: string, answers: INeed['answers'], more: readonly IMenuChoice[]): void => {
    const pair = createBlock(row, 'div', { className: 'px-btn-row' });
    for (const a of answers) createButton(pair, { id: a.id, label: a.label, kind: 'secondary', size: 'sm', ...act(a.id, a.run) }).setAttribute('aria-label', `${a.label}: ${about}`);
    if (more.length === 0) return;
    const id = `${answers[0]?.id ?? 'agents.need'}.more`;
    const b = createIconButton(row, { id, icon: 'ellipsis', title: `More for: ${about}`, size: 'sm', ...act(id, () => showChoices(b, more)) });
  };

  const noticeEl = (n: INotice): HTMLElement => keep(`notice:${n.id}`, n.text, () => {
    const { el, row } = needBox('agents.notice', n.text, n.offer ? `${n.text} ${n.offer.replace(/[.?!]*$/, '')}?` : n.text);
    const react = (verdict: 'do-it' | 'not-now' | 'stop', said: string): void => {
      void companion.react(n.id, verdict).then(() => say(said)).catch((err) => say(err instanceof Error ? err.message : String(err)));
    };
    if (n.kind !== 'question') {
      answerRow(row, n.text.slice(0, 80), [
        ...(n.offer ? [{ id: `agents.notice.doIt.${n.id}`, label: 'Do It', run: () => react('do-it', 'It is doing that now.') }] : []),
        { id: `agents.notice.notNow.${n.id}`, label: 'Not Now', run: () => react('not-now', 'Put away for now.') },
      ], [{ id: 'stop', label: 'Stop Telling Me This', icon: 'bell-off', run: () => react('stop', 'It will not raise this again.') }]);
      return { el };
    }
    row.classList.add('agents-say');
    const input = createInput(row, { id: `agents.notice.answer.${n.id}`, label: `Answer: ${n.text.slice(0, 80)}`, placeholder: 'Your answer…' });
    const send = (): void => {
      const words = input.value.trim();
      if (words) void companion.answer(n.id, words).then(() => say('Your answer is kept for when it is needed.'));
    };
    const off = onEnter(input, send);
    createButton(row, { id: `agents.notice.send.${n.id}`, label: 'Send', kind: 'secondary', size: 'sm', ...act(`agents.notice.send.${n.id}`, send) });
    return { el, dispose: () => { off(); input.dispose(); } };
  });

  const needEl = (n: INeed): HTMLElement => keep(`need:${n.id}`, `${n.who ?? ''}|${n.text}|${n.tip ?? ''}`, () => {
    const { el, row } = needBox('agents.need', n.who ?? n.text, n.text, n.who, n.tip);
    answerRow(row, n.who ?? n.text.slice(0, 80), n.answers, n.more ?? []);
    return { el };
  });

  // ── What is running, and what ran ──────────────────────────────────────────

  const simpleLine = (id: string, icon: string, markClass: string, label: string, note: string, when: string, press: () => void, expanded?: boolean, more?: IMenuChoice): HTMLElement => {
    const el = createBlock(null, 'div', { className: `agents-line${expanded ? ' agents-line--open' : ''}` });
    const head = createBlock(el, 'div', { className: 'agents-line__head' });
    const open = createBlock(head, 'div', { className: 'agents-line__open' });
    createBlock(open, 'span', { className: `agents-line__mark ${markClass}` }).appendChild(createIconElement(icon, 14));
    const words = createBlock(open, 'span', { className: 'agents-line__words' });
    createBlock(words, 'span', { className: 'agents-line__name', text: label });
    createBlock(words, 'span', { className: 'agents-line__note', text: note });
    createBlock(open, 'span', { className: 'agents-line__when', text: when });
    pressable(open, act, id, [label, note, when].filter(Boolean).join(', '), press, expanded);
    if (more) {
      const b = createIconButton(head, { id: `${id}.more`, icon: 'ellipsis', title: `More for ${label}`, size: 'sm', ...act(`${id}.more`, () => showChoices(b, [more])) });
      b.classList.add('agents-line__more');
      head.addEventListener('contextmenu', (e) => { e.preventDefault(); showChoices({ x: e.clientX, y: e.clientY }, [more]); });
    }
    return el;
  };

  const taskEl = (t: ITaskLine): HTMLElement => {
    const { item } = t;
    const paused = item.state === 'paused';
    return keep(`task:${item.taskId}`, JSON.stringify([item.name, item.step, item.done, item.total, item.state, t.more?.label]), () => ({
      el: simpleLine(`agents.task.${item.taskId}`, paused ? 'pause' : 'loader-circle', paused ? '' : 'agents-line__mark--running agents-spin', item.name,
        item.total > 0 ? `${item.done} of ${item.total}` : item.step, paused ? 'Paused' : '', t.open, undefined, t.more),
    }));
  };

  const heartDay = (key: string, runs: readonly IRunCard[], lineOf: (c: IRunCard, title?: string) => HTMLElement): HTMLElement => {
    const open = openDays.has(key);
    const loud = runs.filter((r) => !isQuiet(r));
    const quiet = runs.filter((r) => isQuiet(r));
    const time = (r: IRunCard): string => appTimeString(r.startedAt, { hour: 'numeric', minute: '2-digit' });
    const el = keep(`heart:${key}`, `${runs.length}|${open}|${time(runs[0])}`, () => ({
      el: simpleLine(`agents.heart.${key}`, 'heart-pulse', '', 'Heartbeat', `looked ${runs.length} times`, time(runs[0]),
        () => { if (!openDays.delete(key)) openDays.add(key); draw(); }, open),
    }));
    let inside = el.querySelector<HTMLElement>(':scope > .agents-line__inside');
    if (!open) { inside?.remove(); return el; }
    inside ??= createBlock(el, 'div', { className: 'agents-line__inside agents-lines' });
    const showQuiet = openQuiet.has(key);
    const rest = quiet.length === 0 ? [] : [keep(`quiet:${key}`, `${quiet.length}|${showQuiet}`, () => ({
      el: simpleLine(`agents.heart.quiet.${key}`, showQuiet ? 'chevron-down' : 'chevron-right', '', 'Nothing to do', quiet.length === 1 ? 'once' : `${quiet.length} times`, '',
        () => { if (!openQuiet.delete(key)) openQuiet.add(key); draw(); }, showQuiet),
    })), ...(showQuiet ? quiet.map((c) => lineOf(c)) : [])];
    place(inside, [...loud.map((c) => lineOf(c, lookWords(c))), ...rest]);
    return el;
  };

  const waiting = (card: IRunCard): IExpectationView | undefined => {
    if (!card.attemptId || !card.latest || card.state === 'running') return undefined;
    const v = views.find((x) => x.attemptId === card.attemptId);
    return v?.waitsForYou && !v.running && v.sourceRoutineId && !away.has(card.attemptId) && !hooks.isSilent(v.sourceRoutineId) ? v : undefined;
  };

  function draw(): void {
    if (disposed) return;
    const at = Date.now();
    const live = companion.liveRuns();
    const all = [...entries.values()].sort((a, b) => a.id - b.id);
    let runs = buildRuns(all, views, live);
    // The oldest run may be cut by how far back was read: its beginning is not here.
    if (!whole && runs.length > 1 && runs[runs.length - 1].entries[0]?.kind !== 'wake') runs = runs.slice(0, -1);

    const used = new Set<string>();
    const lineOf = (card: IRunCard, title?: string): HTMLElement => {
      used.add(card.key);
      let line = lines.get(card.key);
      if (!line) { line = createRunLine(card, lineHost); lines.set(card.key, line); }
      const v = waiting(card);
      const session = live.find((l) => (card.attemptId && l.attemptId === card.attemptId) || (card.runId && l.runId === card.runId))?.sessionId;
      line.update(card, {
        ...(session ? { live: session } : {}), ...(title ? { title } : {}),
        ...(v ? { needs: { retry: () => { say(`${v.objective} is running again.`); hooks.runRoutine(v.sourceRoutineId!); }, away: () => { void companion.noticing.putAway(card.attemptId!).then(refresh); } } } : {}),
      });
      return line.el;
    };

    const stuck = runs.filter((r) => !!waiting(r));
    const needs = [...notices.map(noticeEl), ...around.needs.map(needEl), ...stuck.map((c) => lineOf(c))];
    place(needsYou.body, needs);
    needsYou.el.hidden = needs.length === 0;

    const going = [...runs.filter((r) => r.state === 'running').map((c) => lineOf(c)), ...around.tasks.map(taskEl)];
    place(now.body, going);
    now.el.hidden = going.length === 0;

    // By day, the newest first; a day's heartbeats together where the latest of them was.
    const past = runs.filter((r) => r.state !== 'running' && !waiting(r) && r.entries[r.entries.length - 1].id > cleared && (filter === 'all' || startedBy(r) === filter));
    const byDay = new Map<string, { ts: number; rows: (() => HTMLElement)[] }>();
    let count = 0;
    for (const r of past) {
      const key = appDayKey(r.startedAt);
      const beats = startedBy(r) === 'heartbeat' ? past.filter((x) => startedBy(x) === 'heartbeat' && appDayKey(x.startedAt) === key) : [];
      if (beats.length > 1 && beats[0] !== r) continue;
      if (count >= shown) { count++; break; }
      count++;
      const day = byDay.get(key) ?? { ts: r.startedAt, rows: [] };
      byDay.set(key, day);
      day.rows.push(beats.length > 1 ? () => heartDay(key, beats, lineOf) : () => lineOf(r));
    }
    const dayList: HTMLElement[] = [];
    for (const [key, day] of byDay) {
      let sec = dayEls.get(key);
      if (!sec) { sec = section(null, ''); dayEls.set(key, sec); }
      const title = dayWords(day.ts, at);
      if (sec.head.textContent !== title) sec.head.textContent = title;
      place(sec.body, day.rows.map((make) => make()));
      dayList.push(sec.el);
    }
    place(days, dayList);
    for (const key of [...dayEls.keys()]) if (!byDay.has(key)) dayEls.delete(key);

    // What is further back than was read: nothing, when it was all cleared.
    const beyond = !whole && (all[0]?.id ?? 0) > cleared;
    place(foot, count > shown || (beyond && (past.length > 0 || filter !== 'all')) ? [keep('more', '', () => {
      const el = createBlock(null, 'div', {});
      createButton(el, { id: 'agents.companion.older', label: 'Show More', kind: 'ghost', size: 'sm', ...act('agents.companion.older', () => { shown += SHOWN; if (!whole) { reach += READ; void read(); } else draw(); }) });
      return { el };
    })] : []);

    for (const [key, line] of [...lines]) if (!used.has(key)) { line.dispose(); lines.delete(key); }
    const noticeKeys = new Set([...notices.map((n) => `notice:${n.id}`), ...around.needs.map((n) => `need:${n.id}`), ...around.tasks.map((t) => `task:${t.item.taskId}`)]);
    for (const [key, h] of [...held]) if (/^(notice|need|task):/.test(key) && !noticeKeys.has(key)) { h.dispose(); held.delete(key); }

    if (refocus) { const id = refocus; refocus = undefined; if (!root.contains(document.activeElement)) [...root.querySelectorAll<HTMLElement>('[data-px-id]')].find((e) => e.getAttribute('data-px-id') === id)?.focus(); }

    const nothing = needs.length === 0 && going.length === 0 && dayList.length === 0;
    if (nothing && !empty) {
      empty = createEmptyState(null, { icon: 'activity', headline: filter === 'all' ? 'Nothing Yet' : 'None Here' });
      root.appendChild(empty);
    } else if (!nothing && empty) { empty.remove(); empty = undefined; }
  }

  /** The run asked for is opened, with what hides it out of the way; when none is here, that is said. */
  let revealed: string | undefined;
  const reveal = (): void => {
    const of = _reveal;
    if (!of || disposed) return;
    _reveal = undefined;
    const runs = buildRuns([...entries.values()].sort((a, b) => a.id - b.id), views, companion.liveRuns());
    const beat = of.key === 'heartbeat';
    const here = runs.filter((r) => r.state === 'running' || r.entries[r.entries.length - 1].id > cleared);
    // A run that says which routine it is of is only ever that one's; one that does not is known by its name.
    const mine = (r: IRunCard): boolean => (beat ? startedBy(r) === 'heartbeat' : of.key && r.attemptId?.startsWith('routine:') ? r.attemptId.startsWith(`routine:${of.key}@`) : plainName(r.name) === of.name);
    const run = here.find(mine);
    if (!run && !whole) { _reveal = of; reach += READ; void read(); return; } // further back than was read
    if (!run) { say(`No run of ${of.name} is here.`); return; }
    filter = 'all';
    while (shown < runs.indexOf(run) + 1) shown += SHOWN;
    openRun(run.key);
    if (beat) { openDays.add(appDayKey(run.startedAt)); if (isQuiet(run)) openQuiet.add(appDayKey(run.startedAt)); }
    say('');
    revealed = `agents.run.everyStep.${run.n}`;
  };
  const showRevealed = (): void => {
    const el = revealed ? [...root.querySelectorAll<HTMLElement>('[data-px-id]')].find((e) => e.getAttribute('data-px-id') === revealed) : undefined;
    revealed = undefined;
    el?.scrollIntoView?.({ block: 'center' });
    el?.focus({ preventScroll: true });
  };
  _revealNow = () => refresh();
  const myReveal = _revealNow;

  let drawing = false;
  const redraw = (): void => {
    if (drawing || disposed) return;
    drawing = true;
    setTimeout(() => { drawing = false; draw(); }, 60);
  };

  /** What is expected and what waits on him, read again; the Record comes to the page as it is written. */
  let reading = false;
  let again = false;
  function refresh(): void {
    if (disposed) return;
    if (reading) { again = true; return; }
    reading = true;
    void (async () => {
      const [v, n] = await Promise.all([companion.listExpectations(), companion.listNotices()]);
      const put = new Set<string>();
      for (const x of v) {
        if (!x.waitsForYou || !x.attemptId) continue;
        if (await companion.noticing.isPutAway(x.attemptId)) { put.add(x.attemptId); continue; }
        // It waits however long ago it ran: its entries are read on their own when they are further back than the page reads.
        if (![...entries.values()].some((e) => e.attemptId === x.attemptId)) for (const e of await companion.getRecord({ attemptId: x.attemptId })) entries.set(e.id, e);
      }
      views = v; notices = n; away = put;
      reveal();
      draw();
      showRevealed();
    })().catch(() => { /* the page keeps what it shows */ }).finally(() => { reading = false; if (again) { again = false; refresh(); } });
  }
  async function read(): Promise<void> {
    try {
      const [list, mark] = await Promise.all([companion.getRecord({ limit: reach }), companion.getMark(CLEARED)]);
      // An entry that came while this was read is newer than what was read of it.
      for (const e of list) if (!entries.has(e.id)) entries.set(e.id, e);
      whole = list.length < reach;
      cleared = mark;
    } catch { /* the page keeps what it shows */ }
    refresh();
  }

  const subs: IDisposable[] = [
    companion.onDidChangeRecord((e) => { entries.set(e.id, e); redraw(); }),
    companion.onDidChangeExpectations(refresh),
    companion.noticing.onDidChangeNotices(refresh),
  ];
  // "Running for 2 min" and the days move on their own.
  const tick = setInterval(refresh, 30_000);
  void read();

  const clear = async (): Promise<void> => {
    const ok = await showConfirmModal(document.body, { message: 'Clear the earlier runs?', detail: 'They leave this page. What they did stays as it is.', confirmLabel: 'Clear', danger: true });
    if (!ok) return;
    cleared = Math.max(0, ...entries.keys());
    await companion.setMark(CLEARED, cleared).catch(() => undefined);
    draw();
  };
  const pick = (id: RunFilter, label: string): IMenuChoice => ({ id, label, group: '1_show', checked: filter === id, run: () => { filter = id; shown = SHOWN; draw(); } });

  return {
    setAround(next) { around = next; draw(); },
    choices: () => [
      pick('all', 'All'), pick('heartbeat', 'Heartbeat'), pick('routines', 'Routines'), pick('helpers', 'Helpers'),
      { id: 'clear', label: 'Clear…', group: '2_page', run: () => { void clear(); } },
    ],
    dispose(): void {
      disposed = true;
      if (_act === myAct) _act = undefined;
      if (_revealNow === myReveal) _revealNow = undefined;
      acts.clear();
      clearInterval(tick);
      for (const s of subs) s.dispose();
      for (const l of lines.values()) l.dispose();
      for (const h of held.values()) h.dispose();
      lines.clear();
      held.clear();
      root.remove();
    },
  };
}
