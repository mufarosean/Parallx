// hands.js — what Autopilot does to the screen, one function per action.
//
// Each action takes the surest way there is, not the way a hand would: an
// area is scrolled by its own scroller, a date is set as a date, a slider is
// walked with its keys. Where a person's press is the only way, it is a real
// one, made by the main process (electron/inputBridge.cjs), so the app cannot
// tell it from a hand's.
//
// Every action answers with what came of it: { ok, why? }. A thing that is
// gone, covered or not available is refused, never pressed near.

import { pressPoint } from './reader.js';

const listeners = new Set();
/** Told of each press and key Autopilot makes, just before it is made: anything else is the person. */
export function onOwnInput(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const invoke = (channel, a, ...rest) => {
  const e = channel === 'input:press' || channel === 'input:drag' ? { at: a } : channel === 'input:key' ? { key: a } : null;
  if (e) for (const fn of listeners) { fn(e); if (rest[0]?.double) fn(e); }
  return window.parallxElectron.optionalBridges.invoke(channel, a, ...rest);
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const no = (why) => ({ ok: false, why });

/** Until the page has stopped changing for a moment, or `max` has passed. */
export function settled(doc, quiet = 380, max = 3500) {
  return new Promise((done) => {
    let timer; const end = () => { watch.disconnect(); doc.removeEventListener('focusin', again); clearTimeout(timer); clearTimeout(last); done(); };
    const again = () => { clearTimeout(timer); timer = setTimeout(end, quiet); };
    const watch = new MutationObserver(again); const last = setTimeout(end, max);
    doc.addEventListener('focusin', again); watch.observe(doc.body, { subtree: true, childList: true, attributes: true, characterData: true }); again();
  });
}

/** Where to press it now, or why not. */
function reach(el) {
  if (!el?.isConnected) return no('it is no longer on screen');
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return no('it is not available now');
  let at = pressPoint(el);
  if (!at) { el.scrollIntoView({ block: 'center', inline: 'center' }); at = pressPoint(el); }
  return at ? { ok: true, at } : no('something covers it');
}

async function press(el, opts) { const r = reach(el); if (!r.ok) return r; await invoke('input:press', r.at, opts); return { ok: true }; }

const setValue = (el, value) => {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
};

/** A page's body is added to; a title, a cell or a box is replaced. */
const isPage = (el) => el.isContentEditable && (el.getAttribute('aria-multiline') === 'true' || el.getBoundingClientRect().height > 60 || el.childElementCount > 1);

async function type(el, text) {
  if (/^(date|time|datetime-local|month|week|color)$/.test(el.type ?? '')) { setValue(el, text); return el.value ? { ok: true } : no(`"${text}" is not a ${el.type} it takes (a date is written 2026-12-31, a time 14:30)`); }
  const r = await press(el); if (!r.ok) return r;
  await pause(60);
  const doc = el.ownerDocument, into = doc.activeElement;
  if (!into || into === doc.body) return no('it did not take the cursor');
  if (typeof into.select === 'function') into.select();
  else { const range = doc.createRange(); range.selectNodeContents(into); if (isPage(into)) range.collapse(false); const sel = doc.defaultView.getSelection(); sel.removeAllRanges(); sel.addRange(range); }
  await pause(30);
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) { if (i) await invoke('input:key', 'Enter', into.tagName === 'TEXTAREA' ? ['shift'] : []); if (lines[i]) await invoke('input:text', lines[i]); }
  return { ok: true };
}

/** A slider, number or divider: to a value, or a step "up" or "down". */
async function set(el, value) {
  if (el.tagName === 'INPUT' && el.type === 'range') { setValue(el, value); return { ok: true }; }
  el.focus(); const step = async (key) => { await invoke('input:key', key, []); await pause(25); };
  if (/^(up|more|wider|right|taller)$/i.test(value)) { for (let i = 0; i < 5; i++) await step('Right'); return { ok: true }; }
  if (/^(down|less|narrower|left|shorter)$/i.test(value)) { for (let i = 0; i < 5; i++) await step('Left'); return { ok: true }; }
  const want = Number(value), now = () => Number(el.getAttribute('aria-valuenow') ?? el.value);
  if (!Number.isFinite(want) || !Number.isFinite(now())) return no('say a number, or up or down');
  for (let i = 0, was = NaN; i < 200 && now() !== want && now() !== was; i++) { was = now(); await step(want > was ? 'Right' : 'Left'); if ((want - was) * (want - now()) < 0) break; }
  return Math.abs(now() - want) <= Math.abs(want) * .05 + 1 ? { ok: true } : no(`it stopped at ${now()}`);
}

function scroll(area, way) {
  const el = area?.el; if (!el?.isConnected) return no('that area is no longer on screen');
  const was = [el.scrollLeft, el.scrollTop], w = el.clientWidth * .85, h = el.clientHeight * .85;
  const by = { up: [0, -h], down: [0, h], left: [-w, 0], right: [w, 0], top: [0, -1e7], bottom: [0, 1e7] }[way];
  if (!by) return no('scroll up, down, left, right, top or bottom');
  el.scrollBy({ left: by[0], top: by[1], behavior: 'instant' });
  return el.scrollLeft === was[0] && el.scrollTop === was[1] ? no(`there is no more ${way}`) : { ok: true };
}

async function move(el, to) {
  const a = reach(el); if (!a.ok) return a; const b = reach(to); if (!b.ok) return no(`the place to move it to: ${b.why}`);
  const r = to.getBoundingClientRect(), below = r.top > el.getBoundingClientRect().top;
  const end = { x: b.at.x, y: r.top + r.height * (below ? .8 : .2) }, item = el.closest('[draggable=true]');
  if (item) await finger(item, a.at, end); else await invoke('input:drag', a.at, end);
  return { ok: true };
}

/** What is picked up and carried (a tab, a row, a card): made mouse input cannot start the browser's drag and drop, but the app takes it from a held finger (src/ui/touchDrag.ts). */
async function finger(el, from, to) {
  const doc = el.ownerDocument, target = doc.elementFromPoint(from.x, from.y) ?? el;
  const send = (type, p, on = true) => { const t = new Touch({ identifier: 1, target, clientX: p.x, clientY: p.y }); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: on ? [t] : [], targetTouches: on ? [t] : [], changedTouches: [t] })); };
  send('touchstart', from); await pause(420);
  for (let i = 1; i <= 10; i++) { send('touchmove', { x: from.x + (to.x - from.x) * i / 10, y: from.y + (to.y - from.y) * i / 10 }); await pause(20); }
  await pause(80); send('touchend', to, false); await pause(80);
}

const KEYS = { enter: 'Enter', escape: 'Escape', tab: 'Tab', space: 'Space', backspace: 'Backspace', delete: 'Delete', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown', arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right', up: 'Up', down: 'Down', left: 'Left', right: 'Right', f2: 'F2', f6: 'F6' };
async function key(chord) {
  const parts = String(chord).split('+').map((p) => p.trim().toLowerCase()), last = parts.pop();
  const k = KEYS[last] ?? (/^[a-z0-9]$/.test(last) ? last.toUpperCase() : null); if (!k) return no(`"${chord}" is not a key`);
  await invoke('input:key', k, parts.map((p) => ({ ctrl: 'control', cmd: 'meta' }[p] ?? p))); return { ok: true };
}

/** A page may have drawn itself again while the step was being chosen: the same control, new. `now()` reads the screen again. */
export function stillThere(item, now) {
  if (!item || item.el.isConnected || !now) return item;
  return now().items.find((i) => i.kind === item.kind && i.name === item.name && i.place === item.place && i.which === item.which) ?? item;
}

/**
 * Do one thing. `step`: { action, target, text, to }, numbers as the reading
 * gave them; `screen`: that reading (reader.js).
 */
export async function act(screen, step, now) {
  const item = stillThere(screen.items.find((i) => i.n === Number(step.target)), now);
  if (step.action === 'key') return key(step.text);
  if (step.action === 'scroll') { const id = String(step.target ?? '').trim().toUpperCase(); return scroll(screen.areas.find((a) => a.id === id) ?? (screen.areas.length === 1 || !id ? screen.areas[0] : null), String(step.text ?? 'down').toLowerCase()); }
  const fields = () => { const f = screen.items.filter((i) => i.kind.endsWith('field')); return f.length ? `; you can type in ${f.slice(0, 6).map((i) => `[${i.n}] "${i.name}"`).join(', ')}` : '; there is nothing to type in here'; };
  if (!item) return no(`there is no [${step.target}] on screen${step.action === 'type' ? fields() : ''}`);
  if (item.run) { const r = await item.run(step.action, String(step.text ?? '')); return r === true ? { ok: true } : no(r); } // something drawn: it does it itself
  // Said of a switch, "set to off" is a click, unless it is off.
  if (step.action === 'set' && /^(switch|checkbox)$/.test(item.kind)) { const on = /^(on|true|yes)$/i.test(String(step.text).trim()); return item.state.includes(on ? 'on' : 'off') ? no(`it is already ${on ? 'on' : 'off'}`) : press(item.el); }
  // Said of a box, "set" is typing; said of a button, typing is a wrong number.
  if (step.action === 'set' && item.kind.endsWith('field')) return type(item.el, String(step.text ?? ''));
  if (step.action === 'type' && !item.kind.endsWith('field') && item.kind !== 'dropdown' && item.kind !== 'cell') return no(`[${item.n}] is the ${item.kind} "${item.name}", not a text field${fields()}`);
  switch (step.action) {
    case 'click': return press(item.el);
    case 'double-click': return press(item.el, { double: true });
    case 'right-click': return press(item.el, { button: 'right' });
    case 'type': return item.el.tagName === 'SELECT' ? choose(item.el, step.text) : type(item.el, step.text ?? '');
    case 'close': { const x = item.el.querySelector('.ui-tab-close'); if (!x) return no(`${item.kind} "${item.name}" has nothing to close it by`); const r = x.getBoundingClientRect(); await invoke('input:press', { x: r.left + r.width / 2, y: r.top + r.height / 2 }); return { ok: true }; }
    case 'set': return set(item.el, String(step.text ?? ''));
    case 'drag': return move(item.el, screen.items.find((i) => i.n === Number(step.to))?.el);
    default: return no(`"${step.action}" is not something Autopilot does`);
  }
}

function choose(el, text) {
  const want = String(text ?? '').trim().toLowerCase(), o = [...el.options].find((x) => x.text.trim().toLowerCase() === want) ?? [...el.options].find((x) => x.text.toLowerCase().includes(want));
  if (!o) return no(`it offers: ${[...el.options].slice(0, 12).map((x) => x.text.trim()).join(', ')}`);
  setValue(el, o.value); return { ok: true };
}
