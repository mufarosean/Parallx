// form.js — the one form that adds a habit and edits it: name, icon, color,
// how often, XP, and what it opens.

import { COLORS, focusAfter, icon, paint } from './parts.js';
import { JOURNAL_TITLE, makeJournal } from './opens.js';

/** Offered before anything is searched for; the search looks through every icon the app has. */
const OFFERED = ['notebook-pen', 'book-open', 'palette', 'footprints', 'person-standing', 'moon', 'dumbbell', 'bike', 'droplet', 'apple', 'salad', 'coffee', 'bed', 'sun', 'brain', 'heart', 'music', 'guitar', 'camera', 'pencil', 'languages', 'code', 'leaf', 'flower-2', 'dog', 'cat', 'phone', 'users', 'house', 'brush', 'shower-head', 'pill', 'cigarette-off', 'wallet', 'piggy-bank', 'graduation-cap', 'timer', 'mountain', 'waves', 'smile', 'star', 'flame'];
const FOUND_AT_MOST = 80;
const OFTEN = [7, 6, 5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: n === 7 ? 'Every day' : n === 1 ? 'Once a week' : `${n} times a week` }));
const NEW_JOURNAL = 'journal';

let open = null;

function iconGrid(api, host, id, value, onChange) {
  const search = api.ui.createInput(host, { id: `${id}.iconSearch`, label: 'Search icons', placeholder: 'Search icons' });
  const grid = api.ui.createBlock(host, 'div', { className: 'hb-icons', attrs: { role: 'radiogroup', 'aria-label': 'Icon' } });
  const every = api.icons.getAllIconIds();
  let tiles = [];
  const choose = (tile) => { value = tile.dataset.icon; mark(); tile.focus({ preventScroll: true }); tile.scrollIntoView({ block: 'nearest' }); onChange(value); };
  const mark = () => {
    const current = tiles.find((t) => t.dataset.icon === value) ?? tiles[0];
    for (const t of tiles) { t.setAttribute('aria-checked', String(t.dataset.icon === value)); t.tabIndex = t === current ? 0 : -1; }
  };
  const draw = () => {
    const words = search.value.toLowerCase().split(/[\s-]+/).filter(Boolean);
    const named = (id) => words.every((w) => id.replaceAll('-', ' ').includes(w));
    const ids = words.length ? every.filter((id) => !id.startsWith('px-') && named(id)).slice(0, FOUND_AT_MOST) : [...new Set([value, ...OFFERED])].filter((id) => api.icons.hasIcon(id));
    grid.replaceChildren();
    tiles = ids.map((id) => {
      const tile = api.ui.createRecord(grid, { label: id.replaceAll('-', ' '), title: id.replaceAll('-', ' '), onOpen: () => choose(tile) });
      tile.setAttribute('role', 'radio'); tile.setAttribute('aria-label', id.replaceAll('-', ' ')); tile.dataset.icon = id;
      icon(api, tile, id, 20);
      return tile;
    });
    if (!ids.length) api.ui.createBlock(grid, 'p', { className: 'hb-field-label', text: 'No icon by that name.' });
    mark();
  };
  search.element.addEventListener('input', draw);
  grid.addEventListener('keydown', (e) => {
    const from = tiles.indexOf(document.activeElement);
    const across = Math.max(1, tiles.findIndex((t) => t.offsetTop !== tiles[0].offsetTop) === -1 ? tiles.length : tiles.findIndex((t) => t.offsetTop !== tiles[0].offsetTop));
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across }[e.key];
    if (from < 0 || !step) return;
    e.preventDefault();
    const to = tiles[from + step];
    if (to) choose(to);
  });
  draw();
}

export function fieldIn(api, host, label) {
  const f = api.ui.createBlock(host, 'div', { className: 'hb-field' });
  api.ui.createBlock(f, 'span', { className: 'hb-field-label', text: label });
  return f;
}

/** A form's first fields, a habit's and a goal's: the name by its face, what is wrong, the icon and the color. Writes the icon and the color into `said`. */
export function lookFields(api, body, said, { id, placeholder }) {
  const head = api.ui.createBlock(body, 'div', { className: 'hb-editor-head' });
  const face = api.ui.createBlock(head, 'div', { className: 'hb-face' });
  const showFace = () => { face.replaceChildren(); icon(api, face, said.icon, 26); };
  showFace();
  const name = api.ui.createInput(fieldIn(api, head, 'Name'), { id: `${id}.name`, label: 'Name', placeholder, value: said.name });
  const wrong = api.ui.createBlock(body, 'p', { className: 'hb-field-wrong', attrs: { role: 'alert' } });
  iconGrid(api, fieldIn(api, body, 'Icon'), id, said.icon, (to) => { said.icon = to; showFace(); });
  const tokens = getComputedStyle(document.documentElement);
  api.ui.createChoiceGrid(fieldIn(api, body, 'Color'), {
    id: `${id}.color`, label: 'Color', variant: 'swatch', value: said.color,
    items: COLORS.map(({ value, label }) => ({ value, label, rgb: tokens.getPropertyValue(`--px-habits-${value}`).split(',').map((c) => Number(c) / 255) })),
    onChange: (color) => { said.color = color; paint(body, said); },
  });
  return { name, wrong };
}

/** `deps`: { store, remove (habit), failed (error) }. `habit`: the one to edit, or none to add. */
export async function openHabitForm(api, deps, habit = null) {
  const refocus = focusAfter();
  const said = { name: '', icon: 'star', color: 'teal', perWeek: 7, xp: 10, opens: null, ...habit };
  // The canvas may be off: a habit is then added with nothing to open, or a web address.
  const [databases, tree] = await Promise.all([api.canvas.databases.list().catch(() => null), api.workspace.getCanvasPageTree().catch(() => [])]);
  // Every page at any depth, but a database and its rows: those are the other choice.
  const pages = [];
  const walk = (nodes) => { for (const p of nodes) if (!databases?.some((d) => d.id === p.id)) { pages.push(p); walk(p.children ?? []); } };
  walk(tree);
  const dialog = api.ui.showDialog({
    id: 'habits.editor', title: habit ? 'Edit Habit' : 'Add Habit', form: true, onClose: () => { open = null; },
    primary: { label: habit ? 'Save' : 'Add Habit', icon: 'check', command: 'habits.addHabit', args: ['save'] },
  });
  const body = paint(api.ui.createBlock(dialog.body, 'div', { className: 'hb-editor' }), said);
  const field = (label, host = body) => fieldIn(api, host, label);
  const { name, wrong } = lookFields(api, body, said, { id: 'habits.editor', placeholder: 'Drink water' });

  const row = api.ui.createBlock(body, 'div', { className: 'hb-fields' });
  api.ui.createSelect(field('How often', row), { id: 'habits.editor.often', label: 'How often', items: OFTEN, value: String(said.perWeek), onChange: (v) => { said.perWeek = Number(v); } });
  const xp = api.ui.createNumberField(field('XP each time', row), { id: 'habits.editor.xp', label: 'XP each time', value: said.xp, min: 0, max: 1000, step: 5 });

  const kinds = [
    { value: '', label: 'Nothing' },
    ...(databases && !databases.some((d) => d.title === JOURNAL_TITLE) ? [{ value: NEW_JOURNAL, label: `${JOURNAL_TITLE} (new)` }] : []),
    ...(databases?.length || said.opens?.kind === 'database' ? [{ value: 'database', label: 'An entry in a database' }] : []),
    ...(pages.length || said.opens?.kind === 'page' ? [{ value: 'page', label: 'A page' }] : []),
    { value: 'web', label: 'A web address' },
  ];
  let kind = said.opens?.kind ?? '', what = said.opens?.what ?? '';
  api.ui.createSelect(field('Opens', row), { id: 'habits.editor.opens', label: 'Opens', items: kinds, value: kind, onChange: (v) => { kind = v; what = ''; drawWhat(); } });
  const whatHost = api.ui.createBlock(body, 'div');
  let address = null;
  function drawWhat() {
    whatHost.replaceChildren(); address = null;
    if (kind === 'web') { address = api.ui.createInput(field('Web address', whatHost), { id: 'habits.editor.address', label: 'Web address', placeholder: 'https://', value: what }); return; }
    const found = kind === 'database' ? databases ?? [] : kind === 'page' ? pages : [];
    // The one it had, now in the Trash or gone, stays its choice until he makes another.
    const items = what && kind !== NEW_JOURNAL && !found.some((i) => i.id === what) ? [{ id: what, title: 'The one before (not found)' }, ...found] : found;
    if (!items.length || kind === NEW_JOURNAL) return;
    what ||= items[0].id;
    const label = kind === 'database' ? 'Database' : 'Page';
    api.ui.createSelect(field(label, whatHost), { id: 'habits.editor.what', label, items: items.map((i) => ({ value: i.id, label: i.title || 'Untitled' })), value: what, onChange: (v) => { what = v; } });
  }
  drawWhat();
  if (habit) api.ui.createButton(body, { id: 'habits.editor.delete', label: 'Delete…', icon: 'trash-2', kind: 'danger', command: 'habits.addHabit', args: ['delete'] }).style.justifySelf = 'start';
  name.element.querySelector('input')?.focus();

  const journal = {}; // what making it has made, for a second try
  let saving = false;
  open = {
    async delete() { dialog.close(); await deps.remove(habit); },
    async save() {
      if (saving) return;
      const no = (text, el) => { wrong.textContent = text; el?.querySelector('input')?.focus(); };
      said.name = name.value.trim();
      if (!said.name) return no('Give it a name.', name.element);
      if (kind === 'web') {
        what = address.value.trim();
        if (what && !/^[a-z][a-z0-9+.-]*:/i.test(what)) what = `https://${what}`;
        if (!/^https?:\/\/[^\s/]+/i.test(what)) return no('Give the web address it opens.', address.element);
      }
      said.xp = xp.input.value.trim() === '' ? 0 : Number(xp.input.value);
      if (!Number.isInteger(said.xp) || said.xp < 0 || said.xp > 1000) return no('XP is a whole number up to 1,000.', xp.element);
      saving = true;
      try {
        if (kind === NEW_JOURNAL) { what = await makeJournal(api, journal); kind = 'database'; }
        said.opens = kind ? { kind, what } : null;
        await (habit ? deps.store.update(habit.id, said) : deps.store.add(said));
        dialog.close();
        refocus();
      } catch (err) { no(`It could not be saved: ${err instanceof Error ? err.message : String(err)}`); } finally { saving = false; }
    },
  };
}

/** The dialog's buttons: 'save' or 'delete' on the open form. */
export const answerForm = (what) => open?.[what]?.();
