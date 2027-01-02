// agentsLearned.ts — Learned in Agents: what it knows, a line each.
//
// The day it was learned, and the thing in a sentence, the newest on top:
// what it believes, what it wrote down, his usual times, what it stays quiet
// about, and the helpers he lets start without asking. Only ⋯ shows on the
// line in use, and Forget is in it: of something it is quiet about, that it
// speaks of it again; of a helper, that it asks again; of a note it wrote,
// that the note is put away and it is told not to rely on it.

import type { IDisposable } from '../../platform/lifecycle.js';
import { addAppDays, appDateParts, appDateString, isSameAppDay } from '../../services/localTime.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';
import { minuteWords } from '../../services/companion/companionLearning.js';
import { showConfirmModal } from '../../api/notificationService.js';
import { createBlock, createEmptyState, createIconButton, createSurface } from '../../ui/kit.js';
import { showChoices, type IMenuChoice } from './agentsRunLine.js';
import { svc, type ParallxApi } from './agentsServices.js';

interface IMindStatus { available?: boolean; beliefs?: { id: string; content: string; confidence: number; since?: number }[]; audit?: { ok: boolean } }
interface ILessonRow { slug: string; description: string; sources: { date: string; session?: string }[] }

/** One thing it knows. */
export interface ILearnedItem {
  readonly key: string;
  readonly text: string;
  /** When it was learned; absent when nobody kept it. */
  readonly day?: number;
  /** How sure, and from where: its tooltip. */
  readonly more: string;
  readonly forget: () => Promise<unknown>;
  /** What Forget All does with it, when that is not the same. */
  readonly clear?: () => Promise<unknown>;
  /** What its menu has besides Forget. */
  readonly also?: readonly IMenuChoice[];
}

/** Where a lesson came from, in words. Test seam. */
export function lessonOrigin(sources: readonly { date: string; session?: string }[]): string {
  if (!sources.length) return 'Written before sources were kept';
  const day = (iso: string) => appDateString(new Date(`${iso}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' });
  const first = sources[0], last = sources[sources.length - 1];
  return sources.length === 1 ? `From a chat on ${day(first.date)}` : `From ${sources.length} chats, ${day(first.date)} to ${day(last.date)}`;
}

/** "Today", "Yesterday", "Dec 28", "Nov 2025". Test seam. */
export function learnedDay(at: number | undefined, now: number): string {
  if (at === undefined || !Number.isFinite(at)) return '';
  if (isSameAppDay(at, now)) return 'Today';
  if (isSameAppDay(at, addAppDays(now, -1))) return 'Yesterday';
  return appDateString(at, appDateParts(at).year === appDateParts(now).year || now - at < 180 * 86_400_000 ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' });
}

const line = (text: string): string => text.trim().replace(/\s+/g, ' ').replace(/([^.])\.$/, '$1');
const shortDate = (at: number): string => appDateString(at, { month: 'short', day: 'numeric' });

/** Everything it knows, the newest first; what has no day is last. A part that cannot be read is left out. */
export async function readLearned(api: ParallxApi): Promise<{ items: ILearnedItem[]; damaged: boolean }> {
  const run = <T = unknown>(id: string, arg?: unknown): Promise<T | undefined> => api.commands.executeCommand<T>(id, arg).catch(() => undefined);
  /** A change, which says when it could not be made. */
  const change = async (id: string, arg: unknown): Promise<void> => { if (await api.commands.executeCommand(id, arg) === false) throw new Error(`${id} changed nothing`); };
  const companion = api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined;
  const learning = companion?.noticing.learning;
  const [mind, lessons, habits, quiet, views] = await Promise.all([
    run<IMindStatus>('parallx.mind.status'),
    run<{ lessons?: ILessonRow[] }>('parallx.memory.lessons'),
    learning?.listHabits().catch(() => []) ?? [],
    learning?.listQuiet().catch(() => []) ?? [],
    companion?.listExpectations().catch(() => []) ?? [],
  ]);
  const names = new Map(views.map((v) => [v.id, v.objective]));
  const items: ILearnedItem[] = [
    ...(mind?.beliefs ?? []).map((b): ILearnedItem => ({
      key: `belief:${b.id}`, text: line(b.content), day: b.since, more: `${Math.round((b.confidence ?? 0) * 100)}% sure`,
      forget: () => change('parallx.mind.forget', { id: b.id }),
    })),
    ...(lessons?.lessons ?? []).map((l): ILearnedItem => ({
      key: `lesson:${l.slug}`, text: line(l.description || l.slug), more: lessonOrigin(l.sources),
      ...(l.sources.length ? { day: Math.min(...l.sources.map((s) => new Date(`${s.date}T12:00:00`).getTime())) } : {}),
      forget: () => change('parallx.memory.lessonWrong', l.slug),
      clear: () => change('parallx.memory.archiveLesson', l.slug),
      also: [
        { id: 'open', label: 'Open File', icon: 'file-text', group: '1_file', run: () => { void run('parallx.memory.openLesson', l.slug); } },
        { id: 'archive', label: 'Archive', icon: 'archive', group: '1_file', run: () => { void change('parallx.memory.archiveLesson', l.slug).catch(() => void api.window.showErrorMessage(`Could not archive "${line(l.description || l.slug)}".`)).then(() => _refresh?.()); } },
      ],
    })),
    ...habits.filter((h) => h.used).map((h): ILearnedItem => ({
      key: `habit:${h.key}`, text: `${line(h.objective)}, usually by ${minuteWords(h.usualMinute)}`, day: h.usedSince,
      more: [h.toolName, `Seen on ${h.seen} of the last ${h.windowDays} days`].filter(Boolean).join('\n'),
      forget: () => change('companion.forgetLearned', { key: h.key }),
    })),
    ...quiet.map((q): ILearnedItem => ({
      key: `quiet:${q.about}`, day: q.since,
      text: `${line(names.get(q.about) ?? q.words ?? q.about)}, ${q.until ? `quiet until ${shortDate(q.until)}` : 'never mentioned'}`,
      more: q.until ? 'You said Not Now each time' : 'You said Stop Telling Me This',
      forget: () => change('companion.speakAgain', { about: q.about }),
    })),
    ...(svc.patterns?.list() ?? []).map((p): ILearnedItem => ({
      key: `allowed:${p.id}`, text: `${line(p.label || p.id)}, starts without asking`, day: Date.parse(p.approvedAt),
      more: `Used ${p.matchCount} ${p.matchCount === 1 ? 'time' : 'times'}`,
      forget: async () => svc.patterns?.revoke(p.id),
    })),
  ];
  const when = (i: ILearnedItem): number => (i.day !== undefined && Number.isFinite(i.day) ? i.day : -Infinity);
  return { items: items.sort((a, b) => (when(a) === when(b) ? 0 : when(b) - when(a))), damaged: mind?.audit?.ok === false };
}

export interface ILearnedPage extends IDisposable {
  refresh(): void;
  /** What the page adds to the view's menu. */
  choices(): IMenuChoice[];
}

let _refresh: (() => void) | undefined;
let _menu: ((key: string) => void) | undefined;
/** Run by the command each line's ⋯ carries. */
export function learnedMenu(key: unknown): void { _menu?.(String(key)); }

export function mountLearned(host: HTMLElement, api: ParallxApi): ILearnedPage {
  const root = createBlock(host, 'div', { className: 'agents-learned' });
  createSurface(root, { id: 'agents.learned', owner: 'agents', label: 'Learned' });
  root.setAttribute('data-px-id', 'agents.learned');
  const notice = createBlock(root, 'div', { className: 'agents-learned__damaged', attrs: { role: 'status' } });
  const list = createBlock(root, 'div', { className: 'agents-learned__list', attrs: { role: 'list', 'aria-label': 'Learned' } });
  let empty: HTMLElement | undefined;
  let items: readonly ILearnedItem[] = [];
  let sig = '';
  let disposed = false;

  const rowOf = (key: string): HTMLElement | undefined => [...list.children].find((r) => (r as HTMLElement).dataset.key === key) as HTMLElement | undefined;
  const more = (row: Element | null | undefined): HTMLElement | null => row?.querySelector<HTMLElement>('button') ?? null;
  const choices = (i: ILearnedItem): IMenuChoice[] => [
    ...(i.also ?? []),
    { id: 'forget', label: 'Forget', icon: 'eraser', group: '2_forget', run: () => { void i.forget().catch(() => void api.window.showErrorMessage(`Could not forget "${i.text}".`)).then(refresh); } },
  ];
  const item = (key: string | undefined): ILearnedItem | undefined => items.find((i) => i.key === key);

  const draw = (next: readonly ILearnedItem[], damaged: boolean): void => {
    // A menu is open over a line: the line stays under it, and the list is drawn when it has closed.
    if (list.querySelector('button') && document.querySelector('.context-menu')) { later(); return; }
    notice.textContent = damaged ? 'Its records are damaged: the action ledger failed verification.' : '';
    items = next;
    const now = Date.now();
    const nextSig = JSON.stringify(next.map((i) => [i.key, i.text, learnedDay(i.day, now), i.more]));
    if (nextSig === sig) return;
    sig = nextSig;
    // Where he is keeps the focus; when his line has gone, the one that took its place.
    const on = list.contains(document.activeElement) ? document.activeElement!.closest<HTMLElement>('.agents-learned__row') : null;
    const at = on ? [...list.children].indexOf(on) : -1;
    list.replaceChildren();
    for (const i of next) {
      // A press goes to the line, which brings its ⋯ and the whole of its words, as Tab does by going to the ⋯.
      const row = createBlock(list, 'div', { className: 'agents-learned__row', attrs: { role: 'listitem', tabindex: '-1', title: [i.text, i.more].join('\n') } });
      row.dataset.key = i.key;
      createSurface(row, { id: 'agents.learned.item', owner: 'agents', label: i.text, instance: i.key });
      createBlock(row, 'span', { className: 'agents-learned__day', text: learnedDay(i.day, now) });
      createBlock(row, 'span', { className: 'agents-learned__text', text: i.text });
      createIconButton(row, { id: 'agents.learned.more', command: 'agents.learned.menu', args: [i.key], icon: 'ellipsis', title: `More for ${i.text}`, size: 'sm' });
    }
    if (on) (more(rowOf(on.dataset.key!)) ?? more(list.children[Math.min(at, list.children.length - 1)]) ?? root.closest('.agents-view')?.querySelector<HTMLElement>('[data-px-id="agents.more"]'))?.focus({ preventScroll: true });
    if (next.length === 0 && !empty) empty = createEmptyState(root, { icon: 'activity', headline: 'Nothing Learned Yet' });
    else if (next.length > 0 && empty) { empty.remove(); empty = undefined; }
  };

  let reading = false; let again = false;
  const refresh = (): void => {
    if (disposed) return;
    if (reading) { again = true; return; }
    reading = true;
    void readLearned(api)
      .then((r) => { if (!disposed) draw(r.items, r.damaged); })
      .catch(() => { /* the page keeps what it shows */ })
      .finally(() => { reading = false; if (again) { again = false; refresh(); } });
  };
  // What many entries bring at once is read once.
  let soon: ReturnType<typeof setTimeout> | undefined;
  const later = (): void => { soon ??= setTimeout(() => { soon = undefined; refresh(); }, 200); };

  list.addEventListener('contextmenu', (e) => {
    const i = item((e.target as HTMLElement).closest<HTMLElement>('.agents-learned__row')?.dataset.key);
    if (!i) return;
    e.preventDefault();
    showChoices({ x: e.clientX, y: e.clientY }, choices(i));
  });
  const open = (key: string): void => { const i = item(key); const b = more(rowOf(key)); if (i && b) showChoices(b, choices(i)); };
  _menu = open;
  _refresh = refresh;

  const companion = api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined;
  const subs: IDisposable[] = companion ? [companion.noticing.onDidChangeNotices(later), companion.onDidChangeExpectations(later), companion.onDidChangeRecord(later)] : [];
  const tick = setInterval(refresh, 30_000);
  refresh();

  const forgetAll = async (): Promise<void> => {
    const ok = await showConfirmModal(document.body, {
      message: 'Forget all of it?', confirmLabel: 'Forget All', danger: true,
      detail: 'The notes it wrote are archived. It speaks again of what it stays quiet about, and asks again before a helper starts. This can’t be undone.',
    });
    if (!ok) return;
    let left = 0;
    for (const i of (await readLearned(api)).items) await (i.clear ?? i.forget)().catch(() => { left++; });
    if (left) void api.window.showErrorMessage(`${left} could not be forgotten and ${left === 1 ? 'is' : 'are'} still here.`);
    refresh();
  };

  return {
    refresh,
    choices: () => (items.length ? [{ id: 'forgetAll', label: 'Forget All…', icon: 'eraser', group: '1_page', run: () => { void forgetAll(); } }] : []),
    dispose(): void {
      disposed = true;
      clearInterval(tick);
      if (soon !== undefined) clearTimeout(soon);
      if (_menu === open) _menu = undefined;
      if (_refresh === refresh) _refresh = undefined;
      for (const s of subs) s.dispose();
      root.remove();
    },
  };
}
