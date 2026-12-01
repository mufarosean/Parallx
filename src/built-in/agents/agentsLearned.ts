// agentsLearned.ts — the Learned page: what the companion has learned from
// watching, and the evidence for each thing.
//
// His usual time for each recurring thing a tool holds as due, on how many
// days that was seen, and whether it is used yet; and how he has answered
// what it told him. He can have a usual time forgotten.

import type { IDisposable } from '../../platform/lifecycle.js';
import { createBlock, createButton, createEmptyState, createSectionLabel, createSurface } from '../../ui/kit.js';
import { ICompanionService, type CompanionService } from '../../services/companion/companionService.js';
import { LEFT_ALONE_MS, NOT_NOW_RUN, minuteWords, type IHabit, type IVerdictTally } from '../../services/companion/companionLearning.js';
import type { ParallxApi } from './agentsServices.js';

function heading(parent: HTMLElement, label: string): HTMLElement {
  const el = createBlock(parent, 'section', { className: 'agents-section' });
  const head = createSectionLabel(el, label);
  head.setAttribute('role', 'heading');
  head.setAttribute('aria-level', '3');
  el.hidden = true;
  return el;
}

function stateWords(h: IHabit): string {
  return h.forgotten ? 'Forgotten' : h.used ? 'Used' : 'Not used yet';
}

export function mountLearned(host: HTMLElement, api: ParallxApi): IDisposable {
  const root = createBlock(host, 'div', { className: 'agents-companion agents-learned' });
  createSurface(root, { id: 'agents.learned', owner: 'agents', label: 'Learned' });
  root.setAttribute('data-px-id', 'agents.learned');
  const companion = api.services.has(ICompanionService) ? api.services.get<CompanionService>(ICompanionService) : undefined;
  if (!companion) {
    createEmptyState(root, { icon: 'activity', headline: 'Nothing Learned', hint: 'What is learned from your work is not available in this window.' });
    return { dispose: () => root.remove() };
  }
  const learning = companion.noticing.learning;
  const usual = heading(root, 'Your usual times');
  const usualBody = createBlock(usual, 'div', { className: 'agents-companion__body' });
  const told = heading(root, 'What you told it');
  const toldBody = createBlock(told, 'div', { className: 'agents-companion__body' });
  const status = createBlock(root, 'div', { className: 'agents-companion__status', attrs: { 'aria-live': 'polite' } });
  let empty: HTMLElement | undefined;
  let disposed = false;
  let sig = '';

  const draw = (habits: readonly IHabit[], verdicts: readonly IVerdictTally[], names: ReadonlyMap<string, string>): void => {
    if (disposed) return;
    const next = JSON.stringify([habits.map((h) => [h.key, h.objective, h.usualMinute, h.seen, h.used, h.forgotten]), verdicts]);
    if (next === sig) return;
    sig = next;
    const focused = (document.activeElement as HTMLElement | null)?.getAttribute?.('data-px-id') ?? null;

    usualBody.replaceChildren();
    habits.forEach((h, i) => {
      const n = i + 1;
      const row = createBlock(usualBody, 'div', { className: 'agents-learned__row', attrs: { 'data-px-id': `agents.learned.habit.${n}` } });
      const text = createBlock(row, 'div', { className: 'agents-learned__text' });
      createBlock(text, 'div', { className: 'agents-learned__what', text: h.objective });
      createBlock(text, 'div', { className: 'agents-learned__how', text: `${h.toolName ? `${h.toolName} · ` : ''}Usually by ${minuteWords(h.usualMinute)} · Seen on ${h.seen} of the last ${h.windowDays} days` });
      createBlock(row, 'span', { className: `agents-runcard__state${h.used ? ' agents-runcard__state--done' : ''}`, text: stateWords(h) });
      if (!h.forgotten) {
        const b = createButton(row, {
          id: `agents.learned.forget.${n}`, command: 'companion.forgetLearned', args: [{ key: h.key }],
          label: 'Forget', icon: 'x', kind: 'ghost', size: 'sm', title: 'Drop what was seen of this, and stop using it',
        });
        b.setAttribute('aria-label', `Forget: ${h.objective}`);
      }
    });
    if (habits.length === 0) createBlock(usualBody, 'div', { className: 'agents-learned__how', text: 'None yet: a usual time shows once the same due thing was cleared on two days.' });

    toldBody.replaceChildren();
    const now = Date.now();
    for (const v of verdicts) {
      const row = createBlock(toldBody, 'div', { className: 'agents-learned__row' });
      const text = createBlock(row, 'div', { className: 'agents-learned__text' });
      createBlock(text, 'div', { className: 'agents-learned__what', text: names.get(v.about) ?? v.about });
      const until = v.notNowRunning >= NOT_NOW_RUN && now - v.lastAt < LEFT_ALONE_MS
        ? ` · Left alone until ${new Date(v.lastAt + LEFT_ALONE_MS).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : '';
      createBlock(text, 'div', { className: 'agents-learned__how', text: `Do it ${v.doIt}, Not now ${v.notNow}, Stop ${v.stop}${until}` });
    }
    if (verdicts.length === 0) createBlock(toldBody, 'div', { className: 'agents-learned__how', text: 'Nothing yet: your answers to what it tells you are counted here.' });

    const nothing = habits.length === 0 && verdicts.length === 0;
    // Both sections show as soon as there is anything in either.
    usual.hidden = nothing;
    told.hidden = nothing;
    if (nothing && !empty) {
      empty = createEmptyState(root, {
        icon: 'activity',
        headline: 'Nothing Learned Yet',
        hint: 'When you clear the same due thing on a few days, the time you usually get to it shows here, with the days it was seen.',
      });
    } else if (!nothing && empty) { empty.remove(); empty = undefined; }
    // The row a pressed Forget sat on is redrawn: focus goes to the next Forget, not nowhere.
    if (focused && document.activeElement === document.body) (root.querySelector(`[data-px-id="${focused}"]`) as HTMLElement | null ?? root.querySelector('button') as HTMLElement | null)?.focus();
  };

  let pending = false;
  const refresh = (): void => {
    if (disposed || pending) return;
    pending = true;
    setTimeout(() => {
      void Promise.all([learning.listHabits(), learning.listVerdicts(), companion.listExpectations()])
        .then(([habits, verdicts, views]) => draw(habits, verdicts, new Map(views.map((v) => [v.id, v.objective]))))
        .catch(() => { /* the page keeps what it shows */ })
        .finally(() => { pending = false; });
    }, 60);
  };
  const subs: IDisposable[] = [
    companion.noticing.onDidChangeNotices(() => { status.textContent = ''; refresh(); }),
    companion.onDidChangeExpectations(refresh),
    // A day seen is written when the loop looks: the Record's next entry is the cheapest sign of that.
    companion.onDidChangeRecord(refresh),
  ];
  const tick = setInterval(refresh, 30_000);
  refresh();

  return {
    dispose(): void {
      disposed = true;
      clearInterval(tick);
      for (const s of subs) s.dispose();
      root.remove();
    },
  };
}
