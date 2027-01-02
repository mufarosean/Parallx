// goal-new.js — a new goal, said in a sentence: the person's own model reads it
// into a draft, he gives the one number it cannot know (or mends the steps),
// keeps the habits that will get him there, and it is added with them. With
// no model, or a sentence it cannot read, the form takes over.

import { say, yearSpan, dayOf } from './model.js';
import { canCarry, eachOf, numberOf, wrongWith } from './goals.js';
import { readGoal } from './goal-reader.js';
import { openGoalForm, stepFields } from './goal-form.js';
import { icon, paint, tickButton } from './parts.js';

const often = (n) => (n === 7 ? 'Every day' : n === 1 ? 'Once a week' : `${n} times a week`);

/** `host`: where it draws. `run (what, ...args)`: a button's command. `done (goalId, by)`, `cancel ()`. Returns its handlers and `dispose`. */
export function createNewGoal(api, host, deps, { year, run, done, cancel }) {
  const { store, today } = deps;
  const make = (parent, tag, className, text) => api.ui.createBlock(parent, tag, { className, text });
  const end = Math.max(yearSpan(dayOf(`${year}-06-15`))[1], today());
  let stage = 'say', sentence = '', draft = null, reading = null, root = null, saving = false, hear = {};

  /** A stage's frame: its heading, what `fill` puts in it, and Back and the way on. */
  function frame(title, fill, next, extra = () => {}) {
    root?.remove();
    hear = {};
    root = make(host, 'div', 'hb-new');
    if (draft) paint(root, draft);
    api.ui.createBlock(root, 'div', { className: 'hb-new-title', text: title, attrs: { role: 'heading', 'aria-level': '1' } });
    fill(root);
    hear.note = api.ui.createBlock(root, 'p', { className: 'hb-field-wrong', attrs: { role: 'alert' } });
    const foot = make(root, 'div', 'hb-row'), ways = make(foot, 'div', 'px-btn-row');
    api.ui.createButton(ways, { id: 'habits.new.back', label: 'Back', icon: 'arrow-left', ...run('back') });
    hear.next = api.ui.createButton(ways, { id: 'habits.new.next', kind: 'primary', ...next, ...run('next') });
    make(foot, 'span', 'hb-space');
    extra(foot);
  }
  const wrong = (text) => { hear.note.textContent = text; };
  const onEnter = (el, then) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); then(); } });
  const editButton = (foot) => api.ui.createButton(foot, { id: 'habits.new.edit', label: 'Edit…', icon: 'pencil', ...run('edit') });

  const stages = {
    say() {
      frame(`What do you want from ${year}?`, (root) => {
        hear.input = api.ui.createInput(make(root, 'div', 'hb-new-say'), { id: 'habits.new.sentence', label: `What do you want from ${year}?`, placeholder: 'Lose 50 pounds', value: sentence });
        onEnter(hear.input.element, () => void handlers.next());
        hear.status = api.ui.createBlock(root, 'p', { className: 'hb-field-label', attrs: { role: 'status' } });
      }, { label: 'Next', icon: 'arrow-right' }, (foot) => api.ui.createButton(foot, { id: 'habits.new.form', label: 'Form…', icon: 'list', ...run('form') }));
      hear.input.element.querySelector('input')?.focus();
    },
    gap() {
      const { kind } = draft, whole = () => `by ${say(draft.by, { month: 'long', day: 'numeric', year: 'numeric' })}`;
      frame(kind === 'reach' ? draft.question || 'Where are you today?' : draft.name, (root) => {
        if (kind === 'reach') {
          const line = () => { const to = targetFrom(hear.start.input.value); text.textContent = `${to === null ? draft.name : `${numberOf(Number(hear.start.input.value))} to ${numberOf(to)} ${draft.unit}`}, ${whole()}`; };
          hear.start = api.ui.createNumberField(make(root, 'div', 'hb-ask-number'), { id: 'habits.new.start', label: draft.question || 'Where are you today?', min: 0, step: 'any', unit: draft.unit, value: draft.start, onSubmit: () => void handlers.next() });
          const text = make(root, 'p', 'hb-new-line');
          hear.start.input.addEventListener('input', () => { line(); wrong(''); });
          line();
        } else if (kind === 'steps') {
          hear.steps = stepFields(api, root, 'habits.new', draft.steps, run);
          make(root, 'p', 'hb-new-line', whole().replace('by', 'By'));
        } else make(root, 'p', 'hb-new-line', `${numberOf(draft.target)} ${draft.unit}, ${whole()}`);
      }, { label: 'Next', icon: 'arrow-right' }, editButton);
      if (hear.start) hear.start.focus(); else hear.next.focus();
    },
    habits() {
      frame(`Habits for ${draft.name}`, (root) => {
        for (const [k, h] of draft.habits.entries()) {
          const does = h.each === 'ask' ? '. Asks for the number and moves the goal.' : h.each === 'one' ? '. Each time moves the goal by one.' : '';
          const btn = paint(tickButton(api, root, { id: `habits.new.habit.${k}`, label: h.name, className: 'hb-pick', on: h.kept, onPress: () => { h.kept = !h.kept; btn.setAttribute('aria-pressed', String(h.kept)); } }), h);
          icon(api, make(btn, 'span', 'hb-pick-face'), h.icon, 22);
          const text = make(btn, 'span', 'hb-pick-text');
          make(text, 'strong', '', h.name);
          make(text, 'span', '', `${h.id ? 'One of your habits' : often(h.perWeek)}${does}`);
          icon(api, make(btn, 'span', 'hb-pick-on'), 'check', 16);
        }
      }, { label: 'Add Goal', icon: 'check' });
      hear.next.focus();
    },
  };

  /** Where a 'reach' goal ends, from the number today; null while that is not said. */
  function targetFrom(text) {
    const from = text === '' ? NaN : Number(text);
    if (!Number.isFinite(from)) return null;
    return draft.change === null ? draft.target : Math.round((from + draft.change) * 100) / 100;
  }

  /** The draft's habits beside the ones he has: a habit by the same name is that one, and it carries the goal only if it can. */
  function settleHabits() {
    for (const h of draft.habits) {
      const has = store.habits.find((mine) => mine.name.toLowerCase() === h.name.toLowerCase());
      h.kept ??= true;
      h.id = has?.id;
      if (has) Object.assign(h, { icon: has.icon, color: has.color });
      if (draft.kind === 'steps' || (has && !canCarry(has, draft.kind))) h.each = null;
      else if (h.each) h.each = eachOf(has, draft.kind, h.each);
    }
    // One he has already and that carries nothing would change nothing.
    draft.habits = draft.habits.filter((h) => !h.id || h.each);
  }

  const form = (note = '') => openGoalForm(api, {
    title: 'Add Goal', action: 'Add Goal', note, habits: store.habits,
    goal: { name: sentence.trim().slice(0, 60), icon: 'target', color: 'blue', kind: 'reach', start: null, target: null, unit: '', by: end, xp: 500, steps: [] },
    save: async (goal, carrier) => { done(await store.addGoal(goal, carrier ? [carrier] : []), goal.by); },
  });

  const handlers = {
    back() {
      if (reading) { reading.abort(); return; }
      if (stage === 'say') return cancel();
      if (stage === 'gap') hear.steps?.keep();
      stage = stage === 'habits' ? 'gap' : 'say';
      if (stage === 'say') draft = null;
      stages[stage]();
    },
    form() { reading?.abort(); reading = null; sentence = hear.input.value; form(); },
    addStep: () => hear.steps?.addStep(),
    removeStep: (k) => hear.steps?.removeStep(k),
    edit() {
      hear.steps?.keep();
      if (hear.start && hear.start.input.value !== '') { draft.start = Number(hear.start.input.value); draft.target = targetFrom(hear.start.input.value); }
      openGoalForm(api, {
        title: 'Edit Goal', action: 'Save', goal: draft,
        save: async (goal) => {
          // What the number asks of its habit follows the kind he chose.
          const first = goal.kind === draft.kind ? undefined : goal.kind === 'steps' ? null : goal.kind === 'reach' ? 'ask' : 'one';
          draft = { ...draft, ...goal, change: null, habits: draft.habits.map((h, k) => (first === undefined ? h : { ...h, each: k ? null : first })) };
          settleHabits();
          stages.gap();
        },
      });
    },
    async next() {
      if (stage === 'say') {
        sentence = hear.input.value;
        if (reading) return;
        if (!sentence.trim()) return void hear.input.element.querySelector('input')?.focus();
        const mine = new AbortController(), { next, status } = hear;
        reading = mine; next.disabled = true; status.textContent = 'Reading it…';
        let read = null, why = 'Your model could not read a goal in that, so fill it in here.';
        try { read = await readGoal(api.lm, sentence.trim(), { today: today(), year, habits: store.habits.map((h) => h.name), used: store.goals.length }, mine.signal); } catch (err) { console.warn('[Habits] reading a goal', err); why = 'Your model did not answer, so fill it in here.'; }
        const there = read || (api.lm && (api.lm.getActiveModel() || (await api.lm.getModels().catch(() => [])).length));
        if (reading === mine) reading = null;
        next.disabled = false; status.textContent = '';
        if (mine.signal.aborted || stage !== 'say') return;
        if (!read) return form(there ? why : 'No model is running, so fill it in here.');
        draft = { ...read, xp: 500, steps: read.steps.map((name) => ({ name })) };
        settleHabits();
        stage = 'gap';
        return stages.gap();
      }
      if (stage === 'gap') {
        hear.steps?.keep();
        const ready = { ...draft };
        if (hear.start) { const text = hear.start.input.value.trim(); ready.start = text === '' ? null : Number(text); ready.target = targetFrom(text) ?? draft.target ?? 1; }
        if (ready.kind === 'add') ready.start = null;
        ready.steps = ready.steps.filter((s) => s.name);
        const problem = wrongWith(ready);
        if (problem) { wrong(problem); hear.start?.focus(); return; }
        // `change` stays: back here with another number, the end moves with it.
        draft = ready;
        if (!draft.habits.length) return add();
        stage = 'habits';
        return stages.habits();
      }
      return add();
    },
  };

  async function add() {
    if (saving) return;
    saving = true;
    try {
      const id = await store.addGoal(draft, draft.habits.filter((h) => h.kept).map((h) => ({ id: h.id, name: h.name, icon: h.icon, color: h.color, perWeek: h.perWeek, xp: 10, opens: null, each: h.each })));
      done(id, draft.by);
    } catch (err) { wrong(`It could not be saved: ${err instanceof Error ? err.message : String(err)}`); } finally { saving = false; }
  }

  stages.say();
  return { ...handlers, dispose() { reading?.abort(); root?.remove(); } };
}
