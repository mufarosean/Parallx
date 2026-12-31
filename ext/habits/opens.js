// opens.js — what a habit opens: a page, a web address, or a database's
// entry for the day (a journal). The entry that is there is opened; with none,
// one is added from the template named for the weekday. A habit with a journal
// ticks itself once something is written in the entry, and only once: a tick
// taken back by hand stays off.

import { COVERS } from './covers.js';
import { isoOf, longDay, say, templateFor, wordsWritten } from './model.js';

export const JOURNAL_TITLE = 'Daily Journals';
const PROMPTS = '## What happened today?\n\n## One thing to carry into tomorrow\n';

/** Make the Daily Journals database, with a template for each weekday. Returns its id. */
export async function makeJournal(api) {
  const db = api.canvas.databases;
  const made = await db.create({ title: JOURNAL_TITLE, columns: [{ name: 'Name', type: 'title', width: 260 }, { name: 'Date', type: 'date' }] });
  for (const [title, png] of Object.entries(COVERS)) await db.addTemplate(made.id, { title, markdown: PROMPTS, coverUrl: `data:image/png;base64,${png.replaceAll('-', '+').replaceAll('_', '/')}` });
  return made.id;
}

/** `ticked` ({ habit, n, bonus }) is told when an entry ticked its habit. */
export function createOpener(api, store, ticked = () => {}) {
  const words = async (pageId) => wordsWritten((await api.commands.executeCommand('canvas.getPageMarkdown', pageId))?.markdown);
  const openPage = async (pageId) => { if (!(await api.commands.executeCommand('canvas.openPage', pageId))) throw new Error('The page could not be opened.'); };

  /** The day's entry in the database, added when there is none: { pageId, words (its template's) }. */
  async function entryFor(databaseId, n) {
    const db = api.canvas.databases;
    const info = await db.get(databaseId);
    if (!info || info.trashed) throw new Error('its database was deleted. Edit the habit to choose another.');
    const dateColumn = info.columns.find((c) => c.type === 'date' || c.type === 'datetime');
    const template = templateFor(await db.listTemplates(databaseId), n);
    const started = template ? await words(template.id) : 0;
    const there = (await db.listRows(databaseId)).find((r) => (dateColumn ? String(r.values[dateColumn.name] ?? '').slice(0, 10) === isoOf(n) : r.title === longDay(n)));
    if (there) return { pageId: there.pageId, words: started };
    const value = dateColumn?.type === 'datetime' ? `${isoOf(n)}T00:00` : isoOf(n);
    const row = await db.addRow(databaseId, { title: longDay(n), ...(dateColumn ? { values: { [dateColumn.name]: value } } : {}), ...(template ? { templateId: template.id } : {}) });
    return { pageId: row.pageId, words: started };
  }

  let opening = Promise.resolve();
  async function openEntry(habit, n) {
    const kept = await store.entry(habit.id, n);
    const row = kept && await api.canvas.databases.getRow(habit.opens.what, kept.pageId);
    // Pressed again after its tick was taken back: what is written counts again.
    const entry = row && !row.trashed ? kept : await entryFor(habit.opens.what, n);
    await store.keepEntry(habit.id, n, entry.pageId, entry.words);
    await openPage(entry.pageId);
    await tickIfWritten(entry.pageId); // an entry already written in
  }

  /** The page changed: its habit is ticked when it holds more than it began with. */
  async function tickIfWritten(pageId) {
    const entry = await store.entryOfPage(pageId);
    if (!entry || (await words(pageId)) <= entry.words) return;
    await store.entryWritten(entry.habitId, entry.day);
    const habit = store.habits.find((h) => h.id === entry.habitId);
    if (!habit || habit.days.has(entry.day)) return;
    const { bonus } = await store.setTick(habit.id, entry.day, true);
    ticked({ habit, n: entry.day, bonus });
  }

  return {
    /** Whether pressing the habit opens the day's entry in place of ticking it. */
    ticksItself: (habit) => habit.opens?.kind === 'database',
    /** The words of the menu's way in, or null for a habit that opens nothing. */
    label: (habit, n, today) => ({ database: `Open ${n === today ? 'Today' : say(n, { month: 'short', day: 'numeric' })}`, page: 'Open Page', web: 'Open Web Address' }[habit.opens?.kind] ?? null),
    /** Open it. One at a time, so two presses never add two entries. */
    open(habit, n) {
      const { kind, what } = habit.opens;
      opening = opening.catch(() => {}).then(() => (kind === 'database' ? openEntry(habit, n) : kind === 'page' ? openPage(what) : window.parallxElectron?.shell?.openExternal(what)));
      return opening;
    },
    tickIfWritten,
  };
}
