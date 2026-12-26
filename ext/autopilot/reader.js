// reader.js — what is on screen, as Autopilot reads it.
//
// A list of the controls a person could use now, each with a number, its
// name, its state and WHAT IT CAN DO (open, menu, type, turn on, scroll,
// move), with the words around them in reading order. The model picks a
// number and an action; it never works out a gesture (docs/master-list/
// autopilot.md, "The bar he set").
//
// It reads what a screen reader would (roles, names, states), so a control
// Autopilot cannot find is one a blind person cannot find either.

const FIELD = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]),textarea,[contenteditable=""],[contenteditable=true],[role=textbox],[role=searchbox]';
const CONTROL = `button,a[href],input:not([type=hidden]),select,textarea,summary,[contenteditable=""],[contenteditable=true],${['button', 'link', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'treeitem', 'switch', 'checkbox', 'radio', 'combobox', 'slider', 'spinbutton', 'separator', 'textbox', 'searchbox'].map((r) => `[role=${r}]`).join(',')},[tabindex="0"],[tabindex="-1"][role=row],[tabindex="-1"][role=gridcell],[tabindex="-1"][role=listitem]`;
/** Holders of controls: focusable, but not a thing to press. */
const HOLDER = '[role=tree],[role=list],[role=listbox],[role=tablist],[role=grid],[role=menu],[role=menubar],[role=toolbar],[role=radiogroup],[role=region],[role=group],[role=tabpanel],[role=dialog],[role=alertdialog],[role=document],[role=application],[role=feed]';
const PICTURE = 'canvas,[role=application],[role=img][tabindex]';
const KINDS = { a: 'link', button: 'button', select: 'dropdown', summary: 'fold', tab: 'tab', link: 'link', menuitem: 'menu item', menuitemcheckbox: 'menu item', menuitemradio: 'menu item', option: 'option', treeitem: 'row', row: 'row', listitem: 'row', gridcell: 'cell', switch: 'switch', checkbox: 'checkbox', radio: 'choice', combobox: 'dropdown', slider: 'slider', spinbutton: 'number', separator: 'divider' };
const PARTS = [['titlebar', 'Title bar'], ['statusbar', 'Status bar'], ['sidebar', 'Sidebar'], ['auxiliary', 'Right panel'], ['panel', 'Bottom panel'], ['editor', 'Main page']];

const words = (t) => String(t ?? '').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** Its own words: not the letters drawn in an icon, nor what a button inside it says, nor what is hidden. */
function ownWords(el, win, inside = false) {
  let t = '';
  for (const c of el.childNodes) {
    if (c.nodeType === 3) t += c.data;
    else if (c.nodeType === 1 && !c.matches('svg,canvas,style,script,kbd,[class*=keybinding],[class*=shortcut],[aria-hidden=true],[hidden]') && !(c.matches(CONTROL) && !c.matches('[tabindex="0"]:not([role]):not(button):not(input)'))) { const cs = win.getComputedStyle(c); if (cs.display !== 'none' && cs.visibility !== 'hidden') { const w = ownWords(c, win, true); t += cs.display === 'inline' ? w : ` ${w} `; } }
  }
  return inside ? t : words(t);
}

/** What a screen reader would call it. */
export function nameOf(el) {
  const doc = el.ownerDocument;
  const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => doc.getElementById(id)?.textContent).join(' ');
  const own = el.matches(FIELD) ? '' : ownWords(el, doc.defaultView) || (el.innerText ?? el.textContent);
  return cut(words(el.getAttribute('aria-label')) || words(by) || words(el.labels?.[0]?.textContent) || words(own) || words(el.getAttribute('placeholder')) || words(el.getAttribute('data-placeholder')) || words(el.getAttribute('aria-placeholder')) || words(el.getAttribute('title')) || words(el.querySelector?.('img[alt]')?.getAttribute('alt')), 80);
}

/** The part of `el` a pointer can reach now, or null: off screen, hidden, or under something else. */
export function pressPoint(el) {
  const win = el.ownerDocument.defaultView, r = el.getBoundingClientRect();
  if (r.width < 3 || r.height < 3) return null;
  const x0 = Math.max(r.left, 0), x1 = Math.min(r.right, win.innerWidth), y0 = Math.max(r.top, 0), y1 = Math.min(r.bottom, win.innerHeight);
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  // The middle first; a wide row's middle may be empty or hold another control, so its start too.
  for (const [fx, fy] of [[.5, .5], [.15, .5], [.85, .5], [.5, .2], [.5, .8]]) {
    const x = x0 + (x1 - x0) * fx, y = y0 + (y1 - y0) * fy, top = el.ownerDocument.elementFromPoint(x, y);
    if (top && (top === el || (el.contains(top) && (top.closest(CONTROL) === el || !top.closest(CONTROL) || !el.contains(top.closest(CONTROL)))) || el.control === top || (el.labels && [...el.labels].some((l) => l.contains(top))))) return { x, y };
  }
  return null;
}

const shown = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const cs = el.ownerDocument.defaultView.getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none'; };

/** Some of it is on top: a dialog behind the open one is not. */
const pressable = (el) => { const r = el.getBoundingClientRect(), top = el.ownerDocument.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)); return !!top && el.contains(top); };

function kindOf(el) {
  if (el.matches(FIELD)) return el.type === 'date' || el.type === 'time' ? `${el.type} field` : 'text field';
  const role = el.getAttribute('role');
  if (role && KINDS[role]) return KINDS[role];
  if (el.tagName === 'INPUT') return { checkbox: 'checkbox', radio: 'choice', range: 'slider', file: 'file button' }[el.type] ?? 'button';
  return KINDS[el.tagName.toLowerCase()] ?? 'item';
}

function stateOf(el, doc) {
  const out = [], a = (n) => el.getAttribute(n);
  if (el === doc.activeElement) out.push('focused');
  if (a('aria-selected') === 'true' || a('aria-current') && a('aria-current') !== 'false') out.push('selected');
  const on = el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : a('aria-checked') ?? a('aria-pressed');
  if (on !== null && on !== undefined) out.push(on === 'true' ? 'on' : 'off');
  if (a('aria-expanded')) out.push(a('aria-expanded') === 'true' ? 'open' : 'closed');
  if (el.disabled || a('aria-disabled') === 'true') out.push('not available now');
  const value = el.matches(FIELD) ? words(el.value ?? el.innerText) : el.tagName === 'SELECT' ? words(el.selectedOptions?.[0]?.textContent) : words(a('aria-valuetext') ?? a('aria-valuenow'));
  if (value) out.push(`contains "${el.type === 'password' ? 'hidden' : cut(value, 80)}"`); else if (el.matches(FIELD)) out.push('empty');
  return out;
}

/** What can be done with it, in the words the model answers with. */
function doesOf(el, kind, gestures) {
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return [];
  const part = /^(row|tab|option|cell|item|link)$/.test(kind); // a button in a row does not do what the row does
  const g = gestures ? gestures(el, !part) : { menu: false, doubleClick: false, drag: false };
  const out = kind.endsWith('field') ? ['type'] : kind === 'slider' || kind === 'number' || kind === 'divider' ? ['set'] : ['click'];
  if (g.doubleClick && !kind.endsWith('field')) out.push('double-click');
  if (g.menu) out.push('right-click');
  if (g.drag && kind !== 'divider') out.push('drag');
  if (kind === 'tab' && el.querySelector('.ui-tab-close')) out.push('close');
  return out;
}

function placeOf(el) {
  const dialog = el.closest('[role=dialog],[role=alertdialog],[aria-modal=true]');
  if (dialog) return `Dialog${nameOfDialog(dialog)}`;
  if (el.closest('[role=menu],[role=listbox]') && !el.closest('[data-part-id]')) return 'Menu';
  if (el.closest('.sidebar-tools')) return 'Tools';
  if (el.closest('.sidebar-open')) return 'Open now';
  const part = el.closest('[data-part-id]')?.getAttribute('data-part-id') ?? '';
  return PARTS.find(([k]) => part.toLowerCase().includes(k))?.[1] ?? 'Window';
}
const nameOfDialog = (d) => { const n = words(d.getAttribute('aria-label')) || words((d.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => d.ownerDocument.getElementById(i)?.textContent).join(' ')); return n ? `: ${cut(n, 60)}` : ''; };

/** The area that scrolls which holds it out of sight, or null. */
function scrollerOf(el, win) {
  const r = el.getBoundingClientRect(); if (r.width < 3 || r.height < 3) return null;
  for (let n = el.parentElement; n && n !== el.ownerDocument.body; n = n.parentElement) {
    if (n.scrollHeight - n.clientHeight < 12 && n.scrollWidth - n.clientWidth < 12) continue;
    const cs = win.getComputedStyle(n); if (!/auto|scroll/.test(cs.overflowY + cs.overflowX)) continue;
    const b = n.getBoundingClientRect(); return r.bottom <= b.top + 4 || r.top >= b.bottom - 4 || r.right <= b.left + 4 || r.left >= b.right - 4 ? n : null;
  }
  return null;
}

/** The areas that hold more than they show, and which way the rest is. */
function areasOf(root, win) {
  const out = [];
  for (const el of root.querySelectorAll('*')) {
    const down = el.scrollHeight - el.clientHeight > 12, wide = el.scrollWidth - el.clientWidth > 12;
    if (!(down || wide) || el.clientHeight < (wide ? 20 : 40) || el.clientWidth < 60) continue;
    const cs = win.getComputedStyle(el), y = down && /auto|scroll/.test(cs.overflowY), x = wide && /auto|scroll/.test(cs.overflowX);
    if (!(x || y) || !shown(el)) continue;
    const r = el.getBoundingClientRect(), px = Math.min(Math.max(r.left + r.width / 2, 1), win.innerWidth - 2), py = Math.min(Math.max(r.top + r.height / 2, 1), win.innerHeight - 2);
    const top = el.ownerDocument.elementFromPoint(px, py); if (!top || !el.contains(top)) continue;
    const more = [y && el.scrollTop > 6 && 'up', y && el.scrollTop + el.clientHeight < el.scrollHeight - 6 && 'down', x && el.scrollLeft > 6 && 'left', x && el.scrollLeft + el.clientWidth < el.scrollWidth - 6 && 'right'].filter(Boolean);
    const deep = Math.max(1, el.scrollHeight - el.clientHeight);
    if (more.length) out.push({ el, more, place: placeOf(el), size: el.clientWidth * el.clientHeight, at: y ? Math.round(100 * el.scrollTop / deep) : null, name: cut(words(el.getAttribute('aria-label')) || words(el.querySelector(':scope > [role=tablist]') && 'tabs') || words(el.closest('[aria-label]')?.getAttribute('aria-label')) || 'page', 50) });
  }
  // The page itself first: it is what "scroll" means when nothing else is said.
  return out.sort((a, b) => (b.place === 'Main page') - (a.place === 'Main page') || b.size - a.size);
}

/**
 * Read the screen. opts.gestures(el) → { menu, doubleClick, drag } (api.ui.gesturesOf).
 * Returns { items, areas, nameless, text }: items[i].n is the number the text shows.
 */
export function readScreen(doc, opts = {}) {
  const win = doc.defaultView, cap = opts.maxText ?? 90;
  // An open menu has the app to itself: a press anywhere else only closes it.
  const menu = [...doc.querySelectorAll('[role=menu]')].filter((m) => shown(m) && !m.closest('[data-part-id]') && m.querySelector('[role^=menuitem]') && pressable(m)).pop();
  const modal = menu ?? [...doc.querySelectorAll('[aria-modal=true],[role=alertdialog]')].filter(shown).pop();
  // What floats over a dialog (a calendar, a menu, a list of choices) is read with it, and first.
  const over = !modal || menu ? [] : [...doc.querySelectorAll('[role=menu],[role=listbox],[role=dialog],[role=grid],[role=tree]')].filter((m) => shown(m) && !m.closest('[data-part-id]') && !modal.contains(m) && !m.contains(modal) && pressable(m)).filter((m, _, all) => !all.some((o) => o !== m && o.contains(m)));
  const roots = modal ? [...over, modal] : [doc.body];
  const items = [], nameless = [], lines = new Map(), drawn = new Set(), clips = new Map(); let texts = 0, further = 0, written = 0;
  const say = (place, line, rest) => { if (!lines.has(place)) lines.set(place, []); lines.get(place).push(rest ? { item: line, rest } : line); };
  /** The lines of a body of writing that are in view, each with what it is, and the controls among them. */
  const write = (el, place) => {
    for (const c of el.children) {
      if (c.matches('script,style,template,[hidden]') || !shown(c) && !c.matches(LINES)) continue;
      if (c.matches(LINES)) {
        if (!inView(c, win) || !inClip(c, win, clips)) continue;
        const t = words(c.innerText ?? c.textContent), kind = lineKind(c);
        if (written < 160) { if (t) { written++; say(place, `- ${kind ? `${kind}: ` : ''}${cut(t, 300)}`); } else if (kind) { written++; say(place, `- ${kind}, empty`); } }
        for (const i of c.querySelectorAll(CONTROL)) if (!i.parentElement.closest(CONTROL) || i.parentElement.closest(CONTROL).contains(c)) visit(i);
      } else if (c.tagName === 'IMG') { if (inView(c, win) && inClip(c, win, clips)) say(place, `- picture${c.alt ? `: ${cut(words(c.alt), 80)}` : ''}`); }
      else if (c.matches(CONTROL) && !c.matches('[contenteditable=""],[contenteditable=true]')) visit(c); // a control among the lines: a box to tick, a fold
      else if (c.querySelector(`${LINES},${CONTROL},img`)) write(c, place); else { const t = words(c.innerText ?? c.textContent); if (t.length > 1 && written < 160 && inView(c, win) && inClip(c, win, clips)) { written++; say(place, `- ${cut(t, 300)}`); } }
    }
  };
  const visit = (el) => {
    if (el.matches('script,style,template,noscript,[hidden],[aria-hidden=true],[data-autopilot]')) return;
    // A plain box that only takes the focus (a PDF page's text) is its words, not a control.
    const plain = !el.hasAttribute('role') && /^(DIV|SPAN|SECTION|MAIN|ARTICLE|P)$/.test(el.tagName) && !el.isContentEditable && !el.hasAttribute('aria-label') && (!opts.gestures?.(el).menu || !nameOf(el)) && doc.defaultView.getComputedStyle(el).cursor !== 'pointer';
    if (el.matches(CONTROL) && !el.matches(HOLDER) && !plain && shown(el)) {
      const at = pressPoint(el), inner = el.matches(FIELD) ? null : el.querySelector(CONTROL);
      // Out of sight in an area that scrolls: listed too, up to a point; the hands bring it into view.
      const below = !at && further < 45 && !el.querySelector(CONTROL) && scrollerOf(el, win);
      if (at || below) {
        if (below) further++;
        const kind = kindOf(el), name = nameOf(el), place = placeOf(el);
        if (!name && kind !== 'text field') nameless.push(el);
        const item = { n: items.length + 1, el, at, kind, name, place, state: [...stateOf(el, doc), ...(below ? ['further along'] : [])], does: doesOf(el, kind, opts.gestures) };
        items.push(item);
        say(place, item, ` ${kind} "${name || 'no name'}"${item.state.length ? ` (${item.state.join(', ')})` : ''}`);
        if (el.matches(FIELD) && isWriting(el)) { item.writing = true; const line = lines.get(place).at(-1), holds = item.state.filter((s) => s !== 'empty' && !s.startsWith('contains')); line.rest = ` ${kind} "${name || 'no name'}"${holds.length ? ` (${holds.join(', ')})` : ''}, a page of writing. In view now:`; write(el, place); return; }
      }
      if (!inner) return;
      for (const c of el.children) if (c.matches(CONTROL) || c.querySelector(CONTROL)) visit(c);
      return;
    }
    if (el.matches(PICTURE) && shown(el) && pressPoint(el) && el.getBoundingClientRect().width > 120) {
      const d = opts.drawing?.(el);
      if (d) {
        if (drawn.has(d.of)) return; drawn.add(d.of); const place = placeOf(el), at = pressPoint(el);
        for (const w of d.drawing.words) say(place, `- ${cut(words(w), 400)}`);
        for (const t of d.drawing.things) { const item = { n: items.length + 1, el, at, kind: t.kind, name: words(t.name), place, state: [...(t.state ?? [])], does: ['click', ...t.does], run: t.run }; items.push(item); say(place, item, ` ${t.kind} "${item.name}"${item.state.length ? ` (${item.state.join(', ')})` : ''}`); }
        return;
      }
      say(placeOf(el), `(a drawn area${nameOf(el) ? `: "${nameOf(el)}"` : ''}; its content is not in this list)`);
    }
    if (el.tagName === 'IFRAME' && shown(el)) { let d = null; try { d = el.contentDocument; } catch { /* another site's page */ } say(placeOf(el), `(a page inside the page${nameOf(el) ? `: "${nameOf(el)}"` : ''}; ${d ? 'its content is not in this list yet' : 'it belongs to another site'})`); return; }
    for (const c of el.childNodes) {
      if (c.nodeType === 1) visit(c);
      else if (c.nodeType === 3 && texts < cap) { const t = words(c.data); if (t.length > 1 && shown(el) && inView(el, win) && inClip(el, win, clips)) { texts++; say(placeOf(el), `- ${cut(t, 120)}`); } }
    }
  };
  for (const r of roots) visit(r);
  tellApart(items, lines);
  // Numbered down the page as it is printed: a list whose numbers jump about is miscounted.
  const order = ['Menu', 'Dialog', 'Main page', 'Tools', 'Sidebar', 'Open now', 'Right panel', 'Bottom panel', 'Window', 'Title bar', 'Status bar'];
  const places = [...lines].sort((a, b) => rank(order, a[0]) - rank(order, b[0])); let n = 0;
  for (const [, l] of places) for (const x of l) if (x.item) x.item.n = ++n;
  items.sort((a, b) => a.n - b.n);
  const areas = roots.flatMap((r) => areasOf(r, win)).map((a, i) => ({ ...a, id: String.fromCharCode(65 + i) }));
  const main = areas.find((a) => a.place === 'Main page' && a.at !== null);
  const text = places.map(([p, l]) => `${p.toUpperCase()}\n${l.map((x) => (x.item ? `[${x.item.n}]${x.rest}` : x)).join('\n')}`).join('\n\n')
    + (areas.length ? `\n\nMORE THAN IS SHOWN\n${areas.map((a) => `Area ${a.id} "${a.name}" (${a.place}${a === main ? ', what this page shows' : ''}): scroll ${a.more.join(' or ')}${a.at === null ? '' : a.more.includes('down') ? (a.more.includes('up') ? `, now ${a.at}% of the way down` : ', now at the top') : ', now at the end, nothing more below'}`).join('\n')}` : '');
  // What a person sees blinking.
  const cursor = items.find((i) => i.kind.endsWith('field') && i.state.includes('focused'));
  return { items, areas, nameless, text: `${cursor ? `The cursor is in [${cursor.n}] ${cursor.kind} "${cursor.name}"${cursor.state.includes('empty') ? ', which is empty and waits to be filled in' : ''}: what is typed goes there.\n\n` : ''}${text}` };
}
/** Two controls with one name in one place: what each says of itself, or which it is of them. */
function tellApart(items, lines) {
  const same = new Map(); for (const i of items) { const k = `${i.place}|${i.kind}|${i.name}`; same.set(k, [...(same.get(k) ?? []), i]); }
  for (const group of same.values()) {
    if (group.length < 2) continue;
    group.forEach((item, at) => {
      const says = words(item.el.getAttribute('aria-description')), line = lines.get(item.place).find((x) => x.item === item);
      item.which = `${says ? `${cut(says, 60)}, ` : ''}${at + 1} of ${group.length} with this name`;
      line.rest += ` <${item.which}>`;
    });
  }
}
/** A body of writing (a canvas page, a document): read as its lines, not as one box. */
const isWriting = (el) => el.isContentEditable !== false && el.matches('[contenteditable=""],[contenteditable=true]') && (el.getAttribute('aria-multiline') === 'true' || el.childElementCount > 1) && !!el.querySelector(LINES);
const LINES = 'h1,h2,h3,h4,h5,h6,p,pre,td,th,figcaption,summary';
const lineKind = (el) => { const t = el.tagName; if (/^H\d$/.test(t)) return `heading ${t[1]}`; if (t === 'PRE') return 'code'; if (t === 'TD' || t === 'TH') return 'table cell'; if (t === 'FIGCAPTION') return 'caption'; const li = el.closest('li'); return li ? (li.closest('[data-type=taskList]') ? 'to-do' : li.parentElement?.tagName === 'OL' ? 'numbered item' : 'list item') : el.closest('blockquote') ? 'quote' : ''; };
/** Not scrolled away under the edge of what holds it. */
function inClip(el, win, clips) {
  const p = el.parentElement; let clip = clips.get(p);
  if (clip === undefined) { clip = null; for (let n = p; n && n !== el.ownerDocument.body; n = n.parentElement) if (n.scrollHeight - n.clientHeight > 12 && /auto|scroll|hidden/.test(win.getComputedStyle(n).overflowY)) { clip = n; break; } clips.set(p, clip); }
  if (!clip) return true; const r = el.getBoundingClientRect(), b = clip.getBoundingClientRect(); return r.bottom > b.top + 4 && r.top < b.bottom - 4;
}
const rank = (order, p) => { const i = order.findIndex((o) => p.startsWith(o)); return i < 0 ? 99 : i; };
const inView = (el, win) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.right > 0 && r.top < win.innerHeight && r.left < win.innerWidth; };
