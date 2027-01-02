// goal-form.js — the form that holds everything about a goal (added by hand,
// edited, or a draft the model wrote), and the small dialog that asks for a
// goal's number.

import { isoOf, dayOf } from './model.js';
import { canCarry, eachOf, wrongWith } from './goals.js';
import { fieldIn, lookFields } from './form.js';
import { focusAfter, paint } from './parts.js';

const KINDS = [{ value: 'reach', label: 'Reach a number' }, { value: 'add', label: 'Add up to a number' }, { value: 'steps', label: 'Finish steps' }];
const read = (field) => { const text = field.input.value.trim(); return text === '' || !Number.isFinite(Number(text)) ? null : Number(text); };

/** The dialog open now: a goal's form, or the question. Its buttons run `habits.goalForm` with the handler's name. */
let open = null;
export const answerGoalForm = (what, ...rest) => open?.[what]?.(...rest);

/** Ask for a goal's number. Resolves null when he closes it. `title`: the habit's name, or the goal's. */
export function askNumber(api, goal, title) {
  return new Promise((resolve) => {
    let said = null;
    const mine = { log() { said = read(field); if (said === null || said < 0 || (goal.kind === 'add' && said === 0)) { said = null; field.focus(); return; } dialog.close(); } };
    const dialog = api.ui.showDialog({
      id: 'habits.ask', title, form: true, primary: { label: 'Log', icon: 'check', command: 'habits.goalForm', args: ['log'] },
      onClose: () => { if (open === mine) open = null; resolve(said); },
    });
    const body = api.ui.createBlock(dialog.body, 'div', { className: 'hb-ask-number' });
    const field = api.ui.createNumberField(body, { id: 'habits.ask.number', label: goal.unit, min: 0, step: 'any', unit: goal.unit, value: goal.kind === 'add' ? 1 : goal.entries.at(-1)?.value ?? goal.start, onSubmit: () => mine.log() });
    open = mine;
    field.focus();
    field.input.select();
  });
}

/** The steps as fields: change one, take one out, add one. `steps` is changed in place. */
export function stepFields(api, host, id, steps, run) {
  const list = api.ui.createBlock(host, 'div', { className: 'hb-step-fields' });
  let fields = [];
  const keep = () => { fields.forEach((f, k) => { steps[k].name = f.value.trim(); }); };
  const draw = (focus = -1) => {
    list.replaceChildren();
    fields = steps.map((step, k) => {
      const row = api.ui.createBlock(list, 'div', { className: 'hb-row' });
      const input = api.ui.createInput(row, { id: `${id}.step.${k}`, label: `Step ${k + 1}`, placeholder: `Step ${k + 1}`, value: step.name });
      api.ui.createIconButton(row, { id: `${id}.step.${k}.remove`, icon: 'x', title: `Remove Step ${k + 1}`, ...run('removeStep', k) });
      return input;
    });
    fields[focus]?.element.querySelector('input')?.focus();
  };
  draw();
  api.ui.createButton(host, { id: `${id}.addStep`, label: 'Add Step', icon: 'plus', ...run('addStep') }).style.justifySelf = 'start';
  return {
    keep,
    addStep() { keep(); steps.push({ name: '' }); draw(steps.length - 1); },
    removeStep(k) { keep(); steps.splice(k, 1); draw(Math.min(k, steps.length - 1)); },
  };
}

/**
 * `goal`: what the form opens with. `title`, `action`: its heading and button.
 * `habits`: the ones that may keep it up to date, left out for a draft whose
 * habits are chosen next. `note`: why the form is open, when he did not ask.
 * `save (goal, carrier)` may throw. `remove ()`: an existing goal's Delete.
 */
export function openGoalForm(api, { goal, title, action, habits, note = '', save, remove }) {
  const refocus = focusAfter();
  const said = { ...goal, steps: goal.steps.map((s) => ({ ...s })) };
  const run = (what, ...rest) => ({ command: 'habits.goalForm', args: [what, ...rest] });
  let saving = false;
  const mine = {};
  const dialog = api.ui.showDialog({ id: 'habits.goal', title, description: note || undefined, form: true, onClose: () => { if (open === mine) open = null; }, primary: { label: action, icon: 'check', ...run('save') } });
  const body = paint(api.ui.createBlock(dialog.body, 'div', { className: 'hb-editor' }), said);
  const { name, wrong } = lookFields(api, body, said, { id: 'habits.goal', placeholder: 'Run 500 miles' });

  // A goal's kind is what its entries mean, so it is chosen once.
  if (!goal.id) api.ui.createSegmented(fieldIn(api, body, 'Kind'), { id: 'habits.goal.kind', ariaLabel: 'Kind', items: KINDS, value: said.kind, onChange: (kind) => { keep(); said.kind = kind; drawNumbers(); } });
  const numbers = api.ui.createBlock(body, 'div', { className: 'hb-editor' });
  let start, target, unit, steps, keep = () => {}, carrier = habits?.find((h) => h.goal && h.goal.id === goal.id) ?? null, each = carrier?.goal.each;
  function drawNumbers() {
    numbers.replaceChildren();
    start = target = unit = steps = null;
    if (said.kind === 'steps') {
      if (!said.steps.length) said.steps.push({ name: '' });
      steps = stepFields(api, fieldIn(api, numbers, 'Steps'), 'habits.goal', said.steps, run);
    } else {
      const row = api.ui.createBlock(numbers, 'div', { className: 'hb-fields' });
      const number = (label, id, value, placeholder) => api.ui.createNumberField(fieldIn(api, row, label), { id: `habits.goal.${id}`, label, min: 0, step: 'any', value, placeholder });
      if (said.kind === 'reach') start = number('From', 'start', said.start, '230');
      target = number('To', 'target', said.target, said.kind === 'reach' ? '180' : '500');
      unit = api.ui.createInput(fieldIn(api, row, 'Of what'), { id: 'habits.goal.unit', label: 'Of what', placeholder: said.kind === 'reach' ? 'pounds' : 'miles', value: said.unit });
      if (habits) {
        const able = habits.filter((h) => canCarry(h, said.kind, goal.id ?? null));
        if (!able.includes(carrier)) carrier = null;
        const by = api.ui.createBlock(numbers, 'div', { className: 'hb-fields' });
        api.ui.createSelect(fieldIn(api, by, 'Updated by'), { id: 'habits.goal.habit', label: 'Updated by', items: [{ value: '', label: 'Hand' }, ...able.map((h) => ({ value: String(h.id), label: h.name }))], value: String(carrier?.id ?? ''), onChange: (v) => { keep(); carrier = able.find((h) => String(h.id) === v) ?? null; drawNumbers(); } });
        if (carrier && said.kind === 'add' && carrier.opens?.kind !== 'database') api.ui.createSelect(fieldIn(api, by, 'Each time'), { id: 'habits.goal.each', label: 'Each time', items: [{ value: 'one', label: 'Adds 1' }, { value: 'ask', label: 'Asks how many' }], value: each ?? 'one', onChange: (v) => { each = v; } });
      }
    }
    keep = () => {
      steps?.keep();
      if (start) said.start = read(start);
      if (target) said.target = read(target);
      if (unit) said.unit = unit.value.trim();
    };
  }
  drawNumbers();

  const row = api.ui.createBlock(body, 'div', { className: 'hb-fields' });
  const by = api.ui.createDateField(fieldIn(api, row, 'By'), { id: 'habits.goal.by', label: 'By', value: isoOf(said.by) });
  const xp = api.ui.createNumberField(fieldIn(api, row, 'XP for all of it'), { id: 'habits.goal.xp', label: 'XP for all of it', value: said.xp, min: 0, max: 100000, step: 50 });
  if (remove) api.ui.createButton(body, { id: 'habits.goal.delete', label: 'Delete…', icon: 'trash-2', kind: 'danger', ...run('delete') }).style.justifySelf = 'start';
  name.element.querySelector('input')?.focus();

  Object.assign(mine, {
    addStep: () => steps?.addStep(),
    removeStep: (k) => steps?.removeStep(k),
    async delete() { dialog.close(); await remove(); },
    async save() {
      if (saving) return;
      const no = (text) => { wrong.textContent = text; wrong.scrollIntoView({ block: 'nearest' }); };
      keep();
      const made = { ...said, name: name.value.trim(), by: dayOf(by.value), xp: xp.input.value.trim() === '' ? 0 : Number(xp.input.value), steps: said.kind === 'steps' ? said.steps.filter((s) => s.name) : [] };
      if (made.kind !== 'reach') made.start = null;
      if (made.kind === 'steps') { made.target = null; made.unit = ''; } else made.unit ||= 'times';
      const problem = wrongWith(made) ?? (Number.isInteger(made.xp) && made.xp >= 0 && made.xp <= 100000 ? null : 'XP is a whole number up to 100,000.');
      if (problem) return no(problem);
      saving = true;
      try {
        await save(made, carrier && made.kind !== 'steps' ? { id: carrier.id, each: eachOf(carrier, made.kind, each) } : null);
        dialog.close();
        refocus();
      } catch (err) { no(`It could not be saved: ${err instanceof Error ? err.message : String(err)}`); } finally { saving = false; }
    },
  });
  open = mine;
}
