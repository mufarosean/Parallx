// main.js — Habits: tick them by day, week, month or year, and cash out the
// XP they earn. What each file holds: model.js (days, weeks, a full day),
// store.js (the database), page.js (the four views), form.js (add and edit),
// settings.js, opens.js (a habit's journal, page or web address). Goals:
// goals.js (their numbers), goals-page.js, goal-new.js (said in a sentence),
// goal-reader.js (the model that reads it), goal-form.js.

import { centsOf, dayOf, worth } from './model.js';
import { createStore } from './store.js';
import { createOpener } from './opens.js';
import { createPage, pages } from './page.js';
import { createGoalsPage } from './goals-page.js';
import { answerGoalForm, openGoalForm } from './goal-form.js';
import { createSettings } from './settings.js';
import { answerForm, openHabitForm } from './form.js';
import { nameButton, withMenu } from './parts.js';
import { addStyles } from './styles.js';

const TOOL = 'habits';

export async function activate(api, context) {
  const own = (d) => { context.subscriptions.push(d); return d; };
  const today = () => dayOf(api.work.dayOf(Date.now()));
  const settings = () => {
    const c = api.workspace.getConfiguration('habits'), number = (key, otherwise) => { const v = Number(c.get(key, otherwise)); return Number.isFinite(v) && v >= 0 ? v : otherwise; };
    return { rate: number('cashRate', 1), fullDayXp: Math.round(number('fullDayXp', 50)), start: c.get('weekStart', 'monday') === 'sunday' ? 0 : 1 };
  };
  const failed = (err) => { console.warn('[Habits]', err); void api.window.showErrorMessage(`Habits: ${err instanceof Error ? err.message : String(err)}`); };

  const store = createStore(api.database, { settings, today });
  const opener = createOpener(api, store, (ticked) => { for (const p of pages.values()) p.tickedItself?.(ticked); });
  const latest = (id) => store.habits.find((h) => h.id === id);
  const deps = {
    store, opener, settings, today, failed,
    set: (key, value) => void Promise.resolve(api.workspace.getConfiguration('habits').update(key, value)).catch(failed),
    // By id: a menu may hold the habit as it was before an edit.
    edit: ({ id }) => { const habit = latest(id); if (habit) void openHabitForm(api, deps, habit).catch(failed); },
    async remove({ id }) {
      const habit = latest(id);
      if (!habit) return;
      const n = habit.days.size;
      const ok = await api.window.showConfirmModal({ message: `Delete ${habit.name}?`, detail: `It leaves every view${n ? `, with its ${n === 1 ? 'one day' : `${n} days`}` : ''}. The XP it earned stays.`, confirmLabel: 'Delete', danger: true });
      if (ok) await store.remove(habit.id).catch(failed);
    },
  };

  Object.assign(deps, {
    editGoal({ id }) {
      const goal = store.goals.find((g) => g.id === id);
      if (goal) openGoalForm(api, { title: 'Edit Goal', action: 'Save', goal, habits: store.habits, save: (made, carrier) => store.updateGoal(id, made, carrier), remove: () => deps.removeGoal(goal) });
    },
    async removeGoal({ id }) {
      const goal = store.goals.find((g) => g.id === id);
      const ok = goal && await api.window.showConfirmModal({ message: `Delete ${goal.name}?`, detail: 'Its habits stay, and so does the XP it earned.', confirmLabel: 'Delete', danger: true });
      if (ok) await store.removeGoal(id).catch(failed);
    },
  });

  async function openDatabase() {
    const opened = await api.database.open();
    if (opened.error) throw new Error(opened.error.message);
    const path = api.env.toolPath, sep = path.includes('\\') ? '\\' : '/';
    const migrated = await api.database.migrate([path, 'db', 'migrations'].join(sep));
    if (migrated.error) throw new Error(migrated.error.message);
    await store.load();
  }

  own(addStyles());
  const places = { habits: createPage, goals: createGoalsPage, settings: createSettings };
  const goals = { label: 'Goals', location: { place: 'goals' } };
  own(api.places.register({
    id: TOOL, title: 'Habits', icon: 'check-check',
    places: [{ id: 'habits', title: 'Habits' }, { id: 'goals', title: 'Goals' }, { id: 'settings', title: 'Settings' }],
    trailOf(loc) {
      if (loc.place === 'settings') return [{ label: 'Settings', location: { place: 'settings' } }];
      if (loc.place !== 'goals') return [];
      const goal = store.goals.find((g) => String(g.id) === loc.params?.goal);
      return goal ? [goals, { label: goal.name, location: loc }] : [goals];
    },
    createView(container, host) {
      let shown = null, place = null;
      return {
        show(loc) {
          if (place !== loc.place) { shown?.dispose(); shown = (places[loc.place] ?? createPage)(api, container, host, deps); place = loc.place; }
          shown.show?.(loc);
        },
        dispose() { shown?.dispose(); },
      };
    },
  }));

  // After the places: a command called while the app starts finds them.
  const command = (id, run) => own(api.commands.registerCommand(id, run));
  command('habits.open', () => api.places.open({ tool: TOOL, place: 'habits' }));
  command('habits.settings', () => api.places.open({ tool: TOOL, place: 'settings' }));
  command('habits.addHabit', (answer) => (typeof answer === 'string' ? answerForm(answer) : openHabitForm(api, deps)));
  command('habits.goals', () => api.places.open({ tool: TOOL, place: 'goals' }));
  command('habits.goalForm', (what, ...rest) => answerGoalForm(what, ...rest));
  command('habits.page', (page, what, ...rest) => pages.get(page)?.[what]?.(...rest));
  command('habits.cashOut', async () => {
    const xp = store.balance, { rate } = settings();
    if (!(rate > 0)) return void api.window.showInformationMessage('XP is worth no money yet. Set the dollars per 100 XP in Habits Settings.');
    if (xp <= 0) return void api.window.showInformationMessage('There is nothing to cash out yet.');
    const ok = await api.window.showConfirmModal({ message: `Cash out ${xp.toLocaleString('en-US')} XP for ${worth(xp, rate)}?`, detail: 'Pay yourself, then this records it.', confirmLabel: 'Cash Out' });
    if (ok) await store.cashOut(xp, centsOf(xp, rate)).catch(failed);
  });

  own(api.views.registerViewProvider('habits.column', {
    createView(container) {
      const root = api.ui.createBlock(container, 'div', { className: 'hb-column' });
      const draw = () => {
        root.replaceChildren();
        const head = api.ui.createBlock(root, 'div', { className: 'hb-column-head' });
        api.ui.createSectionLabel(head, 'My habits');
        api.ui.createIconButton(head, { id: 'habits.column.add', icon: 'plus', title: 'Add Habit…', size: 'sm', command: 'habits.addHabit' });
        for (const habit of store.habits) withMenu(api, nameButton(api, root, habit, 'habits.column.habit', deps), habit, deps);
      };
      draw();
      const off = store.onChange(draw);
      return { dispose() { off.dispose(); root.remove(); } };
    },
  }));
  own(api.views.onDidPressContainer('habits-container', () => void api.commands.executeCommand('habits.open')));

  own(api.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('habits')) for (const p of pages.values()) p.redraw(); }));
  own(api.workspace.onDidChangeCanvasPages((e) => { if (e.kind === 'Updated') void opener.tickIfWritten(e.pageId).catch((err) => console.warn('[Habits] journal', err)); }));
  void api.workspace.getCanvasPages().catch(() => {}); // the first read is what starts the page changes above
  own(api.workspace.onDidChangeWorkspace(() => void openDatabase().catch(failed)));
  await openDatabase();
}

export function deactivate() {}
