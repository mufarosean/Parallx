// menu-table.js — the table Subscriptions and Net Worth and Goals share: a
// switch between lists, each one table whose headings sort, and rows with no
// buttons in them. A row's menu opens by right-click, by press and hold, and
// by Enter on its name; when an answer takes the row away, the keys go to the
// one in its place.

import { sortRows } from './plan-view.js';

/**
 * `id`: the ids in the scene start with it. `label`: what the switch chooses.
 * `lists`: [{ value, label, empty, className, columns, sort,
 *   cells (row) => [{ name: true, text, color (a dot before it) } | { text, className } | { draw (cell) }],
 *   key (row), menu (row) => [{ label, run, leaves }],   `leaves`: the row goes
 *   total (rows) => cells, or none }].
 * `value` (row, column id) is what a column sorts by. `onSwitch` (list value).
 * Returns { show (data by list value, words for an empty list), fail (text) }.
 */
export function menuTables(root, api, { id, label, lists, value, onSwitch }) {
  let now = lists[0], data = {}, none, keysAt = null;
  const sorts = Object.fromEntries(lists.map((l) => [l.value, l.sort]));
  root.classList.add('budget-mt');
  api.ui.createSegmented(root, { id: `${id}.view`, ariaLabel: label, items: lists.map(({ value: v, label: l }) => ({ value: v, label: l })), value: now.value, onChange: (v) => { now = lists.find((l) => l.value === v); onSwitch?.(v); paint(); } });
  const table = api.ui.createBlock(root, 'div');
  const say = (text) => table.replaceChildren(api.ui.createBlock(null, 'p', { className: 'budget-ov-muted', text }));

  function paint() {
    const was = table.querySelector('ul'), focus = was?.contains(document.activeElement) ? document.activeElement : null;
    const held = focus?.getAttribute('data-px-id'), at = focus ? [...was.children].findIndex((li) => li.contains(focus)) : keysAt;
    keysAt = null;
    const items = data[now.value] || [];
    if (!items.length) { say(none ?? now.empty); if (at != null) root.querySelector('.ui-segmented-control [aria-checked="true"]')?.focus(); return; }
    table.replaceChildren();
    const className = `budget-pl-row budget-mt-row ${now.className || ''}`.trim();
    const heads = api.ui.createSortHeadings(table, { id: `${id}.sort`, className, columns: now.columns, value: sorts[now.value], onChange: (to) => { sorts[now.value] = to; rows(); } });
    heads.element.dataset.list = now.value;
    const list = api.ui.createBlock(table, 'ul', { className: 'budget-pl-rows', attrs: { 'aria-label': now.label } });
    const rows = () => { list.replaceChildren(); for (const r of sortRows(items, sorts[now.value], value)) drawRow(list, className, r); };
    rows();
    if (now.total) drawCells(api.ui.createBlock(table, 'div', { className: `${className} budget-pl-total` }), now.total(items));
    if (at != null) ((held && list.querySelector(`[data-px-id="${CSS.escape(held)}"]`)) || list.children[Math.min(at, list.children.length - 1)]?.querySelector('.px-record'))?.focus();
  }

  function drawCells(host, cells, name) {
    for (const c of cells) {
      if (c.name && name) { name(c.text, c.color); continue; }
      const cell = api.ui.createBlock(host, 'span', { className: c.className, text: c.text });
      c.draw?.(cell);
    }
  }

  function drawRow(list, className, r) {
    const li = api.ui.createBlock(list, 'li', { className });
    let who = null;
    drawCells(li, now.cells(r), (text, color) => {
      who = api.ui.createRecord(li, { id: `${id}.row.${now.key(r)}`, label: text, className: `budget-mt-name budget-ov-grow${color ? ' has-dot' : ''}`, onOpen: () => open(who) });
      who.setAttribute('aria-haspopup', 'menu');
      if (color) api.ui.createBlock(who, 'span', { className: 'budget-dot' }).style.background = color;
      api.ui.createBlock(who, 'span', { text });
    });
    const open = (anchor) => {
      li.classList.add('is-open');
      const items = now.menu(r).map((m) => ({ label: m.label, onSelect: () => {
        if (m.leaves) keysAt = [...list.children].indexOf(li); else who.focus();
        void m.run();
      } }));
      api.ui.showContextMenu(anchor, items, { onClose: () => li.classList.remove('is-open') });
    };
    li.addEventListener('contextmenu', (e) => { e.preventDefault(); open(e.button === 2 ? { x: e.clientX, y: e.clientY } : who); });
  }

  return { show: (d, words) => { data = d; none = words; paint(); }, fail: say };
}
