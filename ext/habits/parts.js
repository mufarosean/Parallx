// parts.js — small pieces the page, the form and the column share: a habit's
// color and icon, its name as a button, its menu, and what a finished habit
// throws in the air.

/** The colors a habit can have, by the names of their tokens (--px-habits-<value>). */
export const COLORS = ['Amber', 'Orange', 'Red', 'Pink', 'Violet', 'Blue', 'Teal', 'Green', 'Lime'].map((label) => ({ value: label.toLowerCase(), label }));

const TOKEN = '--px-habits-';
export const colorOf = (habit) => `var(${TOKEN}${habit.color})`;
export const paint = (el, habit) => { el.style.setProperty('--hb-c', colorOf(habit)); return el; };

export function icon(api, host, id, size) {
  const el = api.ui.createBlock(host, 'span', { className: 'hb-icon', attrs: { 'aria-hidden': 'true' } });
  el.insertAdjacentHTML('beforeend', api.icons.createIconHtml(api.icons.hasIcon(id) ? id : 'star', size));
  return el;
}

/** A pressable that is on or off: a ring, a square. */
export function tickButton(api, host, { id, label, className, on, onPress }) {
  const btn = api.ui.createRecord(host, { label, className, onOpen: onPress });
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-pressed', String(on));
  api.ui.declareControl(btn, { id, label, state: () => ({ kind: 'pressed', value: btn.getAttribute('aria-pressed') === 'true' }) });
  return btn;
}

/** A habit's icon and name; a press edits it. */
export function nameButton(api, host, habit, id, deps) {
  const btn = paint(api.ui.createRecord(host, { id: `${id}.${habit.id}`, label: `Edit ${habit.name}`, title: `Edit ${habit.name}`, className: 'hb-name', onOpen: () => deps.edit(habit) }), habit);
  icon(api, btn, habit.icon, 20);
  api.ui.createBlock(btn, 'span', { text: habit.name });
  return btn;
}

/** The habit's menu on `el`: a right-click, a long press, the menu key. `before`: rows to put first. */
export function withMenu(api, el, habit, deps, before = () => []) {
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    api.ui.showContextMenu(e.button === 2 ? { x: e.clientX, y: e.clientY } : el, [
      ...before(),
      { label: 'Edit…', icon: 'pencil', onSelect: () => deps.edit(habit) },
      { label: 'Delete…', icon: 'trash-2', danger: true, onSelect: () => deps.remove(habit) },
    ]);
  });
}

const still = () => document.documentElement.dataset.pxMotion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const centre = (page, el) => { const p = page.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.x - p.x + r.width / 2, y: r.y - p.y + r.height / 2 }; };

/** Confetti out of `el`: `count` pieces in the habit's color, white and gold. */
export function burst(api, page, el, color, count) {
  if (still()) return;
  const { x, y } = centre(page, el), far = count > 40 ? 420 : 130;
  for (let i = 0; i < count; i++) {
    const bit = api.ui.createBlock(page, 'span', { className: 'hb-bit', attrs: { 'aria-hidden': 'true' } });
    bit.style.left = `${x}px`; bit.style.top = `${y}px`;
    bit.style.background = [color, 'var(--px-habits-sky-ink)', 'var(--px-habits-gold)'][i % 3];
    const angle = Math.random() * 2 * Math.PI, out = 70 + Math.random() * far;
    bit.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(angle) * out}px, ${Math.sin(angle) * out + 80}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }],
      { duration: 800 + Math.random() * 600, easing: 'cubic-bezier(.1,.7,.4,1)' }).onfinish = () => bit.remove();
  }
}

/** Words that rise off `el` and fly into the balance, which swells as they land. */
export function flyTo(api, page, el, money, text, delay = 0) {
  if (still()) return;
  const from = centre(page, el), to = centre(page, money);
  const words = api.ui.createBlock(page, 'span', { className: 'hb-float', text, attrs: { 'aria-hidden': 'true' } });
  words.style.left = `${from.x - 30}px`; words.style.top = `${from.y - 40}px`; words.style.opacity = '0';
  words.animate([
    { opacity: 1, transform: 'scale(.6)' }, { opacity: 1, transform: 'translateY(-30px) scale(1.2)', offset: 0.35 },
    { opacity: 0, transform: `translate(${to.x - from.x}px, ${to.y - from.y + 30}px) scale(.8)` },
  ], { duration: 950, delay, easing: 'ease-in-out' }).onfinish = () => {
    words.remove();
    money.classList.remove('is-up'); void money.offsetWidth; money.classList.add('is-up');
  };
}
