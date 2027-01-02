// clip-strip.js — a GIF's frames on the clip editor's timeline (docs/CLIPS.md).
//
// A frame is chosen with a press, several with Shift, or with the arrow keys.
// The Trim tab then says how long each shows and whether it is left out.

import { moDeclare, moEl } from './dom.js';

let strips = 0; // a clip's tab each, all in one page: their fields' ids are their own

/** The narrowest a frame is drawn when the timeline zooms to them: a finger still finds it. */
export const MO_FRAME_PX = 44;

// ── Pure parts (tests/unit/moClipStrip.test.ts) ──

/** Seconds typed for a frame: '0.1', '0,10 s' or '100 ms'; null for nothing typed, NaN for what is not a time. */
export function moFrameSeconds(text) {
  const t = String(text || '').trim().replace(',', '.');
  if (!t) return null;
  const m = /^(\d*\.?\d+)\s*(ms|s)?$/i.exec(t);
  return m ? Number(m[1]) / (/^ms$/i.test(m[2] || '') ? 1000 : 1) : NaN;
}

/** Hold the chosen `frames` for `seconds` each; null, or the time a frame has of itself (`own`), gives them that back. */
export function moFramesHold(frames, seconds, own) {
  const same = seconds == null || Math.abs(seconds - own) < 0.005;
  for (const f of frames) f.delayMs = same ? null : Math.round(Math.max(0.01, Math.min(60, seconds)) * 1000);
}

/** Leave the `chosen` of `all` out, or bring them back; false when nothing would be left to show. */
export function moFramesLeaveOut(all, chosen, out) {
  if (out && all.every((f) => f.deleted || chosen.includes(f))) return false;
  for (const f of chosen) f.deleted = out;
  return true;
}

/** What the field shows for the chosen frames: their time, or nothing when they differ. */
export function moFramesTime(chosen, own) {
  const each = new Set(chosen.map((f) => (f.delayMs == null ? own : f.delayMs / 1000).toFixed(2)));
  return each.size === 1 ? `${[...each][0]} s` : '';
}

/**
 * d: { el (the strip), host (the tab their settings go on, last), frames() the list, own() seconds a frame shows of itself,
 *   seek(i) show that frame, chosen() that tab comes forward,
 *   onPress(el, fn) the app's press by mouse, finger or pen, changed() after an edit, leave() the editor takes the focus,
 *   refuse() nothing would be left }.
 * A frame in the list is { deleted, delayMs, paint }, made by `add`.
 */
export function moClipStrip(d) {
  let from = -1, to = -1; // the ends of what is chosen, `to` the one the keys move
  const title = moEl('span', 'mo-ce-group-title');
  const head = moEl('div', 'mo-ce-group-head'); head.appendChild(title);
  const field = moEl('input', 'mo-clip-input mo-ce-tcfield', { type: 'text', spellcheck: 'false' });
  const label = moEl('label', 'mo-clip-label');
  moDeclare(field, 'media-organizer.clipEditor.frames.shows', { label: 'How long each frame shows' });
  const timeRow = moEl('div', 'mo-clip-row mo-clip-mark-row'); timeRow.append(label, field);
  const outId = `mo-clip-frames-out-${++strips}`;
  const out = moEl('input', 'mo-clip-check', { type: 'checkbox', id: outId, role: 'switch' });
  moDeclare(out, 'media-organizer.clipEditor.frames.leaveOut', { label: 'Leave out' });
  const outRow = moEl('div', 'mo-clip-row mo-ce-switchrow');
  outRow.append(moEl('label', 'mo-clip-label', { textContent: 'Leave out', for: outId }), out);
  const group = moEl('div', 'mo-ce-group'); group.append(head, timeRow, outRow);
  d.el.setAttribute('role', 'listbox'); d.el.setAttribute('aria-label', 'Frames'); d.el.setAttribute('aria-multiselectable', 'true');

  const cells = () => d.el.children;
  const chosen = () => (from < 0 ? [] : d.frames().slice(Math.min(from, to), Math.max(from, to) + 1));
  function sync() {
    const all = d.frames();
    if (Math.max(from, to) >= all.length) from = to = -1;
    const a = Math.min(from, to), b = Math.max(from, to), on = chosen();
    all.forEach((f, i) => {
      cells()[i].setAttribute('aria-selected', String(from >= 0 && i >= a && i <= b));
      cells()[i].tabIndex = i === Math.max(0, to) ? 0 : -1;
    });
    if (!on.length) { group.remove(); return; }
    if (!group.isConnected) d.host.appendChild(group);
    title.textContent = a === b ? `Frame ${a + 1}` : `Frames ${a + 1} to ${b + 1}`;
    label.textContent = a === b ? 'Shows for' : 'Each shows';
    out.checked = on.every((f) => f.deleted);
    field.disabled = out.checked;
    if (document.activeElement !== field) field.value = moFramesTime(on, d.own());
  }
  /** The keys go on working when the frame, or the field, they were on goes. */
  function left() { if (d.el.contains(document.activeElement) || group.contains(document.activeElement)) d.leave(); }
  function choose(i, more) {
    if (document.activeElement === field) field.blur(); // a time typed is for the frames it was typed for
    to = Math.max(0, Math.min(d.frames().length - 1, i));
    if (!more || from < 0) from = to;
    sync();
    const cell = cells()[to];
    cell.focus({ preventScroll: true });
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    d.seek(to);
    d.chosen();
  }
  function leaveOut(off) {
    const on = chosen();
    if (!on.length) return;
    if (moFramesLeaveOut(d.frames(), on, off)) { for (const f of on) f.paint(); d.changed(); } else d.refuse();
    sync();
  }
  field.addEventListener('change', () => {
    const s = moFrameSeconds(field.value), on = chosen();
    if (s === null || s > 0) { moFramesHold(on, s, d.own()); for (const f of on) f.paint(); d.changed(); }
    field.value = moFramesTime(on, d.own());
  });
  field.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const at = cells()[to]; if (at) at.focus({ preventScroll: true }); } });
  out.addEventListener('change', () => leaveOut(out.checked));
  d.onPress(d.el, (e) => { const cell = e.target.closest('.mo-clip-frame'); if (cell && !e.button) choose([...cells()].indexOf(cell), e.shiftKey); });
  d.el.addEventListener('contextmenu', (e) => {
    const cell = e.target.closest('.mo-clip-frame'); if (!cell) return;
    e.preventDefault();
    const i = [...cells()].indexOf(cell);
    if (!(from >= 0 && i >= Math.min(from, to) && i <= Math.max(from, to))) choose(i, false);
    leaveOut(!d.frames()[i].deleted);
  });
  d.el.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !e.target.closest('.mo-clip-frame')) return;
    const at = [...cells()].indexOf(e.target.closest('.mo-clip-frame'));
    const go = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: cells().length - 1 }[e.key];
    if (go != null) choose(go, e.shiftKey);
    else if (e.key === 'Enter') choose(at, e.shiftKey);
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (e.repeat) { e.preventDefault(); return; } if (from < 0) from = to = at; leaveOut(!chosen().every((f) => f.deleted)); }
    else if (e.key === 'Escape' && from >= 0) { from = to = -1; sync(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  sync();

  return {
    sync,
    hide() { left(); from = to = -1; sync(); },
    clear() { left(); from = to = -1; d.el.replaceChildren(); group.remove(); },
    /** A frame's place in the strip, and its entry for the list. */
    add(url) {
      const i = cells().length, cell = moEl('div', 'mo-clip-frame', { role: 'option' });
      const time = moEl('span', 'mo-clip-frame-delay');
      if (url) cell.appendChild(moEl('img', null, { src: url, alt: '', draggable: false }));
      cell.appendChild(time);
      d.el.appendChild(cell);
      const f = { deleted: false, delayMs: null, paint() {
        cell.classList.toggle('mo-clip-frame-deleted', f.deleted);
        const held = f.delayMs == null || f.deleted ? '' : (f.delayMs / 1000).toFixed(2);
        time.textContent = held; time.style.display = held ? '' : 'none';
        cell.setAttribute('aria-label', `Frame ${i + 1}${held ? `, ${held} s` : ''}${f.deleted ? ', left out' : ''}`);
      } };
      f.paint();
      return f;
    },
  };
}
