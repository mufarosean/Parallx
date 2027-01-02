// settings.js — Habits' Settings place: the habits and their order, what XP is
// worth, and the first day of the week. The three values are the tool's own
// settings (the manifest's), so the app's Settings shows the same ones.

import { nameButton, withMenu } from './parts.js';

/** `deps`: { store, settings (), set (key, value), edit (habit), remove (habit), failed (error) }. */
export function createSettings(api, container, _host, deps) {
  const { store, settings, set } = deps;
  const root = api.ui.createBlock(container, 'div', { className: 'hb-settings' });
  api.ui.createPageHeader(root, { title: 'Settings' });
  const body = api.ui.createBlock(root, 'div', { className: 'hb-settings-body' });
  const section = (title) => { const s = api.ui.createBlock(body, 'section'); api.ui.createSectionLabel(s, title); return s; };
  const field = (label, host) => { const f = api.ui.createBlock(host, 'div', { className: 'hb-field' }); api.ui.createBlock(f, 'span', { className: 'hb-field-label', text: label }); return f; };

  const mine = section('My habits');
  const list = api.ui.createBlock(mine, 'ul', { className: 'hb-list' });
  api.ui.createButton(mine, { id: 'habits.settings.add', label: 'Add Habit…', icon: 'plus', command: 'habits.addHabit' }).style.marginTop = 'var(--px-space-3)';
  const order = api.ui.makeReorderable(list, {
    rows: () => [...list.children], handle: (row) => row.querySelector('.hb-grip'), nameOf: (row) => row.dataset.name,
    onMove: (from, to) => void store.move(from, to).catch(deps.failed),
  });
  const draw = () => {
    list.replaceChildren();
    for (const habit of store.habits) {
      const row = api.ui.createBlock(list, 'li');
      row.dataset.name = habit.name;
      const grip = api.ui.createBlock(row, 'span', { className: 'hb-grip', attrs: { 'aria-hidden': 'true' } });
      grip.insertAdjacentHTML('beforeend', api.icons.createIconHtml('grip-vertical', 16));
      nameButton(api, row, habit, 'habits.settings.habit', deps);
      withMenu(api, row, habit, deps, () => [...order.menuItems(row), { separator: true }]);
    }
    order.refresh();
  };

  const now = settings();
  const worth = api.ui.createBlock(section('What XP is worth'), 'div', { className: 'hb-fields' });
  api.ui.createNumberField(field('Dollars per 100 XP', worth), { id: 'habits.settings.rate', label: 'Dollars per 100 XP', value: now.rate, min: 0, max: 1000, step: 0.25, onChange: (v) => set('cashRate', v ?? 0) });
  api.ui.createNumberField(field('XP for a full day', worth), { id: 'habits.settings.fullDay', label: 'XP for a full day', value: now.fullDayXp, min: 0, max: 1000, step: 10, onChange: (v) => set('fullDayXp', Math.round(v ?? 0)) });
  const week = api.ui.createBlock(section('Calendar'), 'div', { className: 'hb-fields' });
  api.ui.createSelect(field('Week starts on', week), { id: 'habits.settings.weekStart', label: 'Week starts on', items: [{ value: 'monday', label: 'Monday' }, { value: 'sunday', label: 'Sunday' }], value: now.start ? 'monday' : 'sunday', onChange: (v) => set('weekStart', v) });

  draw();
  const off = store.onChange(draw);
  return { dispose() { off.dispose(); order.dispose(); root.remove(); } };
}
