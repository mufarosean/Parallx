// places.js — Creations on the core's places (`api.places`): its screens
// share ONE tab, named for the screen, with Creations' icon; the core keeps
// the tab, the trail in the bar under the tabs (`Creations › Characters`),
// the address (parallx://place/creations/characters?view=lorebooks), Back
// and Forward, and where the keys land (the page header's title).
//
// Places: Home, Characters, the Character Studio for a new character (a
// place until it has a name, then the character's own tab, in the same
// spot), Stories, New Story (the same, until it is saved), Tables, Settings,
// and Chat Settings over its chat. Things keep a tab each, named for
// themselves: a character, a chat, a story, a table. Their trail is set here
// too (`Creations › Characters › Ada`), through `api.places.setTrail`.
//
// main.js draws each screen; this module says which and where.

export const CREATIONS_ID = 'creations';
/** The one place tab's editor type. The older build's screen tabs had a type each (FORMER below). */
export const CREATIONS_PLACE_TYPE = 'creations.place';
const CHAR = 'text-generator-character-editor';
const CHAT = 'text-generator-chat';
const STORY = 'text-generator-story';
const TABLE = 'text-generator-tables';

/** The places; those with an icon are the column's rows. */
const PLACES = [
  { id: 'home', title: 'Home', icon: 'home' },
  { id: 'characters', title: 'Characters', icon: 'users' },
  { id: 'studio', title: 'Character Studio' },
  { id: 'stories', title: 'Stories', icon: 'book-open' },
  { id: 'new-story', title: 'New Story' },
  { id: 'tables', title: 'Tables', icon: 'dices' },
  { id: 'settings', title: 'Settings', icon: 'settings' },
  { id: 'chat-settings', title: 'Chat Settings' },
];

/** The column's rows. */
export function creationsColumnPlaces() { return PLACES.filter((p) => p.icon); }

/**
 * The older build's tabs, a type per screen: those that were places come back
 * as that place in the one tab; a character, a story or a table saved under
 * its file comes back as that thing (placeOf undefined).
 */
export const FORMER = [
  { editorType: 'text-generator-home', placeOf: () => ({ place: 'home' }) },
  { editorType: 'text-generator-characters', placeOf: () => ({ place: 'characters' }) },
  { editorType: 'text-generator-settings', placeOf: () => ({ place: 'settings' }) },
  { editorType: 'text-generator-chat-settings', placeOf: (id) => { const chat = String(id || '').replace(/^chat-settings:/, ''); return chat ? { place: 'chat-settings', params: { chat } } : undefined; } },
  { editorType: CHAR, placeOf: (id) => (id === 'new' ? { place: 'studio' } : undefined) },
  { editorType: STORY, placeOf: (id) => (id === 'stories' ? { place: 'stories' } : id === 'new' ? { place: 'new-story' } : undefined) },
  { editorType: TABLE, placeOf: (id) => (id === 'tables' || id === 'new' ? { place: 'tables' } : undefined) },
];

let _api = null;
let _h = null;
let _pendingStudio = null;
/** A draft that just got a name, handed from its place tab to the thing's own tab: { type, key, frame, page, nav, setTitle }. */
let _handoff = null;
const _chatTitles = new Map();
/** The place views drawn now, so a list a command changed (a new table) is read again. */
const _views = new Set();
const _things = new Map(); // frame id -> a frame whose name can be changed (a character's or a story's)

const clean = (params) => {
  const out = {};
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') out[k] = String(v);
  return out;
};
const at = (place, params) => { const p = clean(params); return Object.keys(p).length ? { place, params: p } : { place }; };
const sameParams = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));

// ─── Names and trails ──────────────────────────────────────────────────────

/** The trail after Creations. A place sits under another (the Studio under Characters); Chat Settings over its chat. */
export function trailOf(location) {
  const place = location && location.place;
  const own = PLACES.find((p) => p.id === place) || PLACES[0];
  if (place === 'studio') return [{ label: 'Characters', location: { place: 'characters' } }, { label: own.title, location }];
  if (place === 'new-story') return [{ label: 'Stories', location: { place: 'stories' } }, { label: own.title, location }];
  if (place === 'chat-settings') {
    const chat = location.params && location.params.chat;
    return [{ label: _chatTitles.get(chat) || 'Chat', open: (o) => void openChat(chat, undefined, o) }, { label: own.title, location }];
  }
  return [{ label: own.title, location }];
}

/** A thing's trail after Creations: a character under Characters (and its Chat Behaviour), a story, a table, a chat. */
export function thingTrail(type, name, screen, backToStudio) {
  if (type === CHAR) {
    const steps = [{ label: 'Characters', location: { place: 'characters' } }];
    if (screen === 'behaviour') steps.push({ label: name, open: () => backToStudio && backToStudio() }, { label: 'Chat Behaviour' });
    else steps.push({ label: name });
    return steps;
  }
  if (type === STORY) return [{ label: 'Stories', location: { place: 'stories' } }, { label: name }];
  if (type === TABLE) return [{ label: 'Tables', location: { place: 'tables' } }, { label: name }];
  return [{ label: name }];
}

/** The column row a place or thing marks: the place itself, the place it sits under, or a chat's own row. */
export function columnKeyOf(location) {
  const place = location && location.place;
  if (place === 'studio') return 'characters';
  if (place === 'new-story') return 'stories';
  if (place === 'chat-settings') return location.params && location.params.chat ? `chat:${location.params.chat}` : null;
  return place || null;
}
export function columnKeyOfThing(type, instanceId) {
  if (type === CHAR) return 'characters';
  if (type === STORY) return 'stories';
  if (type === TABLE) return 'tables';
  if (type === CHAT) return `chat:${instanceId}`;
  return null;
}

// ─── Going there ───────────────────────────────────────────────────────────

/** Go to a place in Creations' one tab (with `newTab`, a tab of its own). */
export function openCreationsPlace(place, params, options) {
  if (!_api || !_api.places) return Promise.resolve(false);
  const loc = at(place, params);
  return _api.places.open({ tool: CREATIONS_ID, place: loc.place, ...(loc.params ? { params: loc.params } : {}) }, options && options.newTab ? { newTab: true } : undefined);
}

/** The Studio place for a new character, starting from a concept or another character (`pending`), or as it is. */
export function openStudioWith(pending) {
  if (pending && (pending.concept || pending.from || pending.autoGenerate)) _pendingStudio = pending;
  return openCreationsPlace('studio');
}

/** A column row as a link to its place: Ctrl+click or its menu, a tab of its own. */
export function bindCreationsPlaceLink(element, place) {
  if (!_api || !_api.ui || !_api.ui.bindPlaceLink) return { dispose() {} };
  return _api.ui.bindPlaceLink(element, () => _api.places.addressOf(CREATIONS_ID, { place }));
}

async function openCharacter(fileName, name) {
  if (!fileName) return;
  const title = name || (await _h.names.character(fileName)) || 'Character';
  await _api.editors.openEditor({ typeId: CHAR, title, icon: 'user', instanceId: fileName });
}
async function openChat(threadId, title) {
  if (!threadId) return;
  const name = title || (await _h.names.chat(threadId)) || 'Chat';
  await _api.editors.openEditor({ typeId: CHAT, title: name, icon: 'message-circle', instanceId: threadId });
}
async function openStory(fileName, title) {
  const name = title || (await _h.names.story(fileName)) || 'Story';
  await _api.editors.openEditor({ typeId: STORY, title: name, icon: 'book-open', instanceId: fileName });
}
async function openTable(name) {
  if (name) await _api.editors.openEditor({ typeId: TABLE, title: name, icon: 'dices', instanceId: name });
}

/** For the column: the row of where he is (a key from columnKeyOf / columnKeyOfThing), now and after each move. */
export function onCreationsWhere(listener) {
  if (!_api || !_api.editors) { listener(null); return { dispose() {} }; }
  const mine = new Set([CREATIONS_PLACE_TYPE, CHAR, CHAT, STORY, TABLE]);
  const instanceOf = (d) => { const mark = `:${d.typeId}:`; const i = String(d.id).indexOf(mark); return i >= 0 ? String(d.id).slice(i + mark.length) : ''; };
  let last = null;
  const fire = () => {
    const open = (_api && _api.editors.openEditors) || [];
    const ours = open.filter((d) => mine.has(d.typeId));
    const active = open.find((d) => d.isActive);
    let key = last;
    if (!ours.length) key = null;
    else if (active && mine.has(active.typeId)) {
      key = active.typeId === CREATIONS_PLACE_TYPE ? columnKeyOf(_api.places.current(CREATIONS_ID)) : columnKeyOfThing(active.typeId, instanceOf(active));
    }
    last = key;
    listener(key);
  };
  fire();
  const a = _api.editors.onDidChangeOpenEditors ? _api.editors.onDidChangeOpenEditors(fire) : { dispose() {} };
  const b = _api.places.onDidMove((e) => { if (e.tool === CREATIONS_ID) fire(); });
  return { dispose() { a.dispose(); b.dispose(); } };
}

// ─── Drawing ───────────────────────────────────────────────────────────────

/** A page header over a body: the frame of a screen whose drawing has no header of its own. */
let _frameIds = 0;
function frame(container, title, renamable) {
  const fid = renamable ? `frame-${++_frameIds}` : null;
  const ui = _api.ui;
  const root = ui.createBlock(container, 'div', { className: 'cr-thing' });
  const head = ui.createBlock(root, 'div', { className: 'cr-thing-head' });
  // A named thing's own name field stays out of sight (the header carries the name once); Rename brings it back.
  // Shown once the frame is a thing's own tab (cr-named); a draft has its name field in sight.
  const rename = fid ? { secondary: [{ label: 'Rename', icon: 'pencil', title: 'Change the name', command: 'textGenerator.renameThing', args: [fid] }] } : {};
  const header = ui.createPageHeader(head, { title, ...rename });
  const body = ui.createBlock(root, 'div', { className: 'cr-thing-body' });
  const setTitle = (t) => { const el = header.querySelector('.px-page-header__title'); if (el && t) el.textContent = t; };
  const f = { root, body, setTitle, fid };
  for (const [k, old] of _things) if (!old.root.isConnected) _things.delete(k); // drawn over and never handed on
  if (fid) _things.set(fid, f);
  return f;
}

const disposeOf = (page) => { try { page && page.dispose && page.dispose(); } catch (err) { console.warn('[Creations] a screen failed to close:', err); } };

class CreationsPlaceView {
  constructor(container, host) {
    this._c = container;
    this._host = host;
    this._loc = null;
    this._page = null;
    this._typing = null;
    _views.add(this);
  }

  show(location) {
    // A chat's settings with no chat named (an address cut short) has nothing to show: Home, recorded so.
    if (location.place === 'chat-settings' && !(location.params && location.params.chat)) { location = { place: 'home' }; this._host.replace(location); }
    const same = this._loc && this._page && this._loc.place === location.place && sameParams(this._loc.params, location.params);
    if (same && !(location.place === 'studio' && _pendingStudio)) { this._loc = location; return; }
    this._loc = location;
    this._draw(location);
  }

  _draw(location) {
    this._close();
    this._c.replaceChildren();
    const params = location.params || {};
    const c = this._c;
    switch (location.place) {
      case 'characters':
        this._page = _h.cast(c, {
          mode: 'gallery', params,
          openCharacter: (f, name) => void openCharacter(f, name),
          openStudio: (p) => void openStudioWith(p),
          onParams: (p, typing) => this._castParams(p, typing),
        });
        break;
      case 'studio': {
        const f = frame(c, 'Character Studio', true);
        const pending = _pendingStudio;
        _pendingStudio = null;
        const nav = {
          mode: 'studio', pending,
          openCharacter: (file, name) => void openCharacter(file, name),
          openStudio: (p) => void openStudioWith(p),
        };
        nav.onCreated = (fileName, name) => void this._handOff(CHAR, fileName, name, f, nav);
        f.page = _h.cast(f.body, nav);
        this._page = f.page;
        break;
      }
      case 'stories':
        this._page = _h.stories(c, null, { openStory: (file) => void openStory(file), openNew: () => this._host.go({ place: 'new-story' }) });
        break;
      case 'new-story': {
        const f = frame(c, 'New Story', true);
        const nav = {};
        f.page = _h.story(f.body, { fileName: null, focusName: false, onSaved: (file, n) => nav.onSaved && nav.onSaved(file, n), onCreated: async (file) => { _h.refreshSidebar(); await this._handOff(STORY, file, await _h.names.story(file), f, nav); } });
        this._page = f.page;
        break;
      }
      case 'tables':
        this._page = _h.tables(c, null, { openTable: (name) => void openTable(name) });
        break;
      case 'settings':
        this._page = _h.settings(c);
        break;
      case 'chat-settings': {
        const chat = params.chat;
        this._page = _h.chatSettings(c, chat);
        if (chat && !_chatTitles.has(chat)) {
          void _h.names.chat(chat).then((t) => {
            if (!t) return;
            _chatTitles.set(chat, t);
            if (this._loc && this._loc.place === 'chat-settings' && this._loc.params && this._loc.params.chat === chat) this._host.replace(this._loc);
          });
        }
        break;
      }
      default:
        this._page = _h.home(c);
    }
  }

  /** The gallery's view and search ride in the address; a search once typing settles, so one search is one step of Back. */
  _castParams(p, typing) {
    const loc = at('characters', { view: p.view === 'lorebooks' ? 'lorebooks' : undefined, q: (p.q || '').trim() || undefined });
    clearTimeout(this._typing);
    const record = () => { this._loc = loc; this._host.replace(loc); };
    if (typing) this._typing = setTimeout(record, 700); else record();
  }

  /** The draft has a name (a file): it becomes the thing's own tab in this tab's spot, the page moved there as it is. */
  async _handOff(type, key, name, f, nav) {
    if (!key) return;
    _handoff = { type, key, frame: f, page: f.page, nav, setTitle: f.setTitle };
    if (this._page === f.page) this._page = null; // the thing's tab disposes it now
    const placeTab = this._host.editorId;
    try {
      if (type === CHAR) await _api.editors.openEditor({ typeId: CHAR, title: name || 'Character', icon: 'user', instanceId: key, replace: placeTab });
      else await _api.editors.openEditor({ typeId: STORY, title: name || 'Story', icon: 'book-open', instanceId: key, replace: placeTab });
    } catch (err) { console.warn('[Creations] could not open the new tab:', err); }
    if (_handoff && _handoff.key === key) { _handoff = null; this._page = f.page; return; } // not taken: it stays here
    if ((_api.editors.openEditors || []).some((d) => d.id === placeTab)) void _api.editors.closeEditor(placeTab);
  }

  _close() {
    clearTimeout(this._typing);
    disposeOf(this._page);
    this._page = null;
  }

  /** A list on this place changed elsewhere (a table made by the command): read it again. */
  refreshList(place) { if (this._loc && this._loc.place === place) try { this._page && this._page.refresh && this._page.refresh(); } catch { /* drawn as it is */ } }

  dispose() {
    _views.delete(this);
    this._close();
    this._c.replaceChildren();
  }
}

// ─── Things: a tab each ────────────────────────────────────────────────────

/** A thing's pane: its header and trail, the drawing below; or a draft handed over from its place, as it is. */
function thingPane(type, container, input, draw) {
  const key = String((input && (input.instanceId || input.id)) || '');
  const id = input && input.id;
  let name = type === TABLE ? key : (input && input.name) || ''; // a table is named by its file
  const setTrail = (screen, back) => { try { _api.places.setTrail(id, thingTrail(type, name, screen, back)); } catch { /* the bar shows the tab's name */ } };
  let f;
  let nav;
  if (_handoff && _handoff.type === type && _handoff.key === key) {
    ({ frame: f, nav } = _handoff);
    f.page = _handoff.page;
    _handoff = null;
    // Moved as it is; the field he was typing in keeps the keys (a move out of the page drops them).
    const typing = f.root.contains(document.activeElement) ? document.activeElement : null;
    const sel = typing && typeof typing.selectionStart === 'number' ? [typing.selectionStart, typing.selectionEnd] : null;
    container.appendChild(f.root);
    if (typing && document.activeElement !== typing) {
      try { typing.focus({ preventScroll: true }); if (sel) typing.setSelectionRange(sel[0], sel[1]); } catch { /* the keys stay where they fell */ }
    }
  } else {
    f = frame(container, name || ' ', type === CHAR || type === STORY);
    nav = {};
    f.page = null;
  }
  let screen = 'studio';
  const titleFor = () => (type === CHAR && screen === 'behaviour' ? 'Chat Behaviour' : name);
  const rename = (n) => {
    if (n && n !== name) { name = n; try { _api.places.setTitle(id, n); } catch { /* the tab keeps its name */ } }
    f.setTitle(titleFor());
    setTrail(screen, () => nav.showStudio && nav.showStudio());
  };
  nav.onScreen = (s) => { screen = s; rename(); };
  nav.onSaved = (_file, n) => rename(n);
  nav.onCreated = undefined;
  if (f.fid) f.root.classList.add('cr-named');
  if (!f.page) f.page = draw(f.body, nav, key);
  rename();
  if (name && input && input.name !== name) { try { _api.places.setTitle(id, name); } catch { /* the tab keeps its name */ } }
  const named = type === CHAR ? _h.names.character(key) : type === STORY ? _h.names.story(key) : type === CHAT ? _h.names.chat(key) : null;
  if (named) void named.then((n) => { if (n && n !== name) rename(n); });
  return { dispose() { if (f.fid) _things.delete(f.fid); disposeOf(f.page); f.page = null; container.replaceChildren(); } };
}

/** Rename: the thing's own name field, brought back into sight with the keys in it; it goes again when the keys leave. */
function renameThing(fid) {
  const f = _things.get(fid);
  const field = f && f.body.querySelector('.cs-title');
  if (!field) return;
  f.root.classList.add('cr-renaming');
  field.addEventListener('blur', () => f.root.classList.remove('cr-renaming'), { once: true });
  field.focus();
  field.select();
}

/** A tab of an older screen type, or an old way in, that the core did not bring back as a place: open its place, then close it. */
function formerPane(container, input, place) {
  _api.ui.createEmptyState(container, { icon: 'px-storybook', headline: 'Creations now opens in one tab.' });
  setTimeout(async () => {
    try {
      if (place) await openCreationsPlace(place.place, place.params);
      const old = (_api.editors.openEditors || []).find((e) => e.id === (input && input.id));
      if (old) await _api.editors.closeEditor(old.id);
    } catch (err) { console.warn('[Creations] could not fold an old tab into Creations:', err); }
  }, 0);
  return { dispose() { container.replaceChildren(); } };
}

/**
 * Register Creations' places, its things' tabs and the open commands. h: {
 *   home(c), cast(c, nav), settings(c), chatSettings(c, threadId), chat(c, input),
 *   stories(c, input, nav), tables(c, input, nav), story(c, { fileName, onCreated, onSaved(file, title) }), table(c, name),
 *   newTable() -> name | null, names: { character, chat, story } (async, null when gone), refreshSidebar(),
 * } each drawing returning { dispose() }. Returns the disposables.
 */
export function creationsPlacesActivate(api, h) {
  _api = api;
  _h = h;
  const out = [];
  const reg = (typeId, createEditorPane) => out.push(api.editors.registerEditorProvider(typeId, { createEditorPane }));
  const formerOf = (typeId, instanceId) => FORMER.find((f) => f.editorType === typeId)?.placeOf(String(instanceId || ''));

  // The older screen types stay registered so their saved tabs are read; the core brings each back as its place.
  for (const typeId of ['text-generator-home', 'text-generator-characters', 'text-generator-settings', 'text-generator-chat-settings']) {
    reg(typeId, (container, input) => formerPane(container, input, formerOf(typeId, input && input.instanceId)));
  }
  reg(CHAT, (container, input) => thingPane(CHAT, container, input, (body) => h.chat(body, input)));
  reg(CHAR, (container, input) => {
    const old = formerOf(CHAR, input && input.instanceId);
    if (old) return formerPane(container, input, old);
    return thingPane(CHAR, container, input, (body, nav, key) => {
      Object.assign(nav, { mode: 'character', fileName: key, openCharacter: (f, n) => void openCharacter(f, n), openStudio: (p) => void openStudioWith(p) });
      return h.cast(body, nav);
    });
  });
  reg(STORY, (container, input) => {
    const old = formerOf(STORY, input && input.instanceId);
    if (old) return formerPane(container, input, old);
    return thingPane(STORY, container, input, (body, nav, key) => h.story(body, { fileName: key, onSaved: (file, n) => nav.onSaved && nav.onSaved(file, n) }));
  });
  reg(TABLE, (container, input) => {
    const old = formerOf(TABLE, input && input.instanceId);
    if (old) return formerPane(container, input, old);
    return thingPane(TABLE, container, input, (body, _nav, key) => h.table(body, key));
  });

  out.push(api.places.register({
    id: CREATIONS_ID,
    title: 'Creations',
    icon: 'px-storybook',
    editorType: CREATIONS_PLACE_TYPE,
    places: PLACES.map((p) => ({ id: p.id, title: p.title })),
    formerTabs: FORMER,
    trailOf,
    createView: (container, host) => new CreationsPlaceView(container, host),
  }));

  const command = (id, run) => out.push(api.commands.registerCommand(id, run));
  command('textGenerator.openHome', () => openCreationsPlace('home'));
  command('textGenerator.openCharacters', () => openCreationsPlace('characters'));
  command('textGenerator.newCharacter', () => openStudioWith(null));
  command('textGenerator.openStories', () => openCreationsPlace('stories'));
  command('textGenerator.newStory', () => openCreationsPlace('new-story'));
  command('textGenerator.openTables', () => openCreationsPlace('tables'));
  command('textGenerator.newTable', async () => {
    const name = await h.newTable();
    if (!name) return;
    for (const v of _views) v.refreshList('tables');
    await openTable(name);
  });
  command('textGenerator.openSettings', () => openCreationsPlace('settings'));
  command('textGenerator.renameThing', (fid) => renameThing(fid));
  out.push({ dispose: () => { _api = null; _h = null; _handoff = null; _pendingStudio = null; _chatTitles.clear(); _views.clear(); _things.clear(); } });
  return out;
}
