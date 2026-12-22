// homePage.ts — Home's page, top to bottom: a greeting by the hour and by
// name, one field to ask the chat, what each tool has for today, and the
// things last worked on. On a workspace with nothing in it the same page
// says Welcome to Parallx and puts the first steps where the work will be.
//
// The page knows no tool: the cards and the things come from what tools
// registered while they run (services/homeSources.ts).

import type { IDisposable } from '../../platform/lifecycle.js';
import type { ToolContext } from '../../tools/toolModuleLoader.js';
import { collectHomeCards, findHomeEntries, readHomeEntries, getHomeCardProviders, getHomeSources, onDidChangeHomeCards, onDidChangeHomeSources, type HomeCard, type HomeEntry } from '../../services/homeSources.js';
import { addDisposableListener } from '../../ui/dom.js';
import { createIconElement } from '../../ui/iconRegistry.js';
import { createBlock, createButton, createEmptyState, createIconButton, createInput, createPageHeader, createSectionLabel, createSegmented } from '../../ui/kit.js';
import { drawCard, drawEntry, drawStep, drawToolStep, entryKey, retime, type HomeStep } from './homeParts.js';
import { HOME_NAME, homeName, homeWidth, type HomeSettingsRegistry } from './homeSettings.js';

export interface HomePageDeps {
  readonly context: ToolContext;
  readonly settings: HomeSettingsRegistry;
  runCommand(id: string, ...args: unknown[]): Promise<unknown>;
  /** Every command there is now: a first step is offered only when its command exists. */
  commands(): Promise<readonly string[]>;
}

/** What the commands of the page reach (they run on the Home that is open). */
export interface HomePage extends IDisposable {
  /** The page's own element: the commands go to the Home the keys or the pointer are in. */
  readonly element: HTMLElement;
  openItem(sourceId: string, itemId: string): void;
  pinItem(sourceId: string, itemId: string): void;
  ask(): void;
  /** Reads everything again: the hour and the day may have turned, and "1h ago" goes stale. */
  refresh(): void;
  keepName(): void;
  skipName(): void;
}

type Mode = 'picked' | 'pinned';
type Range = 'week' | 'month' | 'all';
const DAY = 24 * 3600e3;
const RANGE_DAYS: Record<Range, number> = { week: 7, month: 30, all: Infinity };
const PINS_KEY = 'home.pins';
const RANGE_KEY = 'home.range';
const NAME_SKIPPED_KEY = 'home.nameSkipped';
const CHANGE_PAUSE_MS = 160;
const CARD_PAUSE_MS = 60;
const MINUTE_MS = 60_000;
const LABEL_ID = 'home-today-label';

const STEPS: readonly HomeStep[] = [
  { id: 'openFolder', label: 'Open a Folder…', icon: 'folder-open', command: 'workspace.openFolder', hint: 'Your files appear in the sidebar and here.' },
  { id: 'newPage', label: 'New Page', icon: 'file-plus', command: 'canvas.newPage', hint: 'A page to write on.' },
  { id: 'tools', label: 'Turn On Tools', icon: 'blocks', command: 'tools.showInstalled', hint: 'Each tool you turn on adds what it has for today here.' },
  { id: 'introduce', label: 'Introduce This Workspace To The AI', icon: 'sparkles', command: 'home.introduce', hint: 'The AI reads what is here and keeps a short account of it for every chat.' },
];

/** "Good morning", "Good afternoon" or "Good evening", by the hour of the day. */
export function greetingFor(now: Date): string {
  const h = now.getHours();
  return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 18 ? 'Good afternoon' : 'Good evening';
}

/** "Friday 27 November": the weekday, the day and the month, in words. */
export function dateLine(now: Date): string {
  return `${now.toLocaleDateString('en-US', { weekday: 'long' })} ${now.getDate()} ${now.toLocaleDateString('en-US', { month: 'long' })}`;
}

/** Whether a thing touched at `touchedAt` is inside the range: the last 7 days, the last 30, or any time. */
export function inRange(touchedAt: number, range: Range, now: number): boolean {
  return now - touchedAt <= RANGE_DAYS[range] * DAY;
}

/** A section's label is its heading: the page has a level under its title for someone who moves by headings. */
function asHeading(label: HTMLElement): void {
  label.setAttribute('role', 'heading');
  label.setAttribute('aria-level', '2');
}

export function renderHome(container: HTMLElement, deps: HomePageDeps): HomePage {
  const { context, settings } = deps;
  const page = createBlock(container, 'div', { className: 'home' });
  const column = createBlock(page, 'div', { className: 'home-column' });
  const head = createBlock(column, 'div', { className: 'home-head' });
  const nameHost = createBlock(column, 'div', { className: 'home-name' });

  // ── The field to ask in ──
  const askRow = createBlock(column, 'div', { className: 'home-ask' });
  askRow.appendChild(createIconElement('sparkles', 16));
  const ask = createInput(askRow, { id: 'home.ask', label: 'Ask your workspace', placeholder: 'Ask your workspace, or say what you want to work on' });
  const askInput = ask.element.querySelector('input') as HTMLInputElement;
  createIconButton(askRow, { id: 'home.send', icon: 'arrow-up', title: 'Send to Chat', command: 'home.ask' });

  // ── Today, from your tools ──
  const today = createBlock(column, 'section', { className: 'home-today' });
  const todayLabel = createSectionLabel(today, 'Today, from your tools');
  todayLabel.id = LABEL_ID;
  asHeading(todayLabel);
  const cardList = createBlock(today, 'ul', { className: 'home-cards', attrs: { 'aria-labelledby': LABEL_ID } });

  // ── The first steps of a new workspace ──
  const start = createBlock(column, 'section', { className: 'home-today' });
  asHeading(createSectionLabel(start, 'Start'));
  const stepList = createBlock(start, 'ul', { className: 'home-cards', attrs: { 'aria-label': 'Start' } });

  // ── The feed, under its filter words ──
  const work = createBlock(column, 'section', { className: 'home-work' });
  const filters = createBlock(work, 'div', { className: 'home-filters' });
  let mode: Mode = 'picked';
  const saved = context.workspaceState.get<Range>(RANGE_KEY);
  let range: Range = saved === 'week' || saved === 'month' ? saved : 'all';
  // Which things: one switch of two words (Tab reaches it, the arrow keys change it), as the range beside it.
  const modeSwitch = createSegmented(filters, {
    id: 'home.show', ariaLabel: 'Show', value: mode,
    items: [{ value: 'picked', label: 'Picked Up' }, { value: 'pinned', label: 'Pinned' }],
    onChange: (v) => { mode = v === 'pinned' ? 'pinned' : 'picked'; drawFeed(); },
  });
  // How many things the words chosen leave: said aloud when it changes, for someone who cannot see the list change.
  const count = createBlock(filters, 'span', { className: 'home-filters__count', attrs: { role: 'status' } });
  const rangeSwitch = createSegmented(filters, {
    id: 'home.range', ariaLabel: 'From', value: range,
    items: [{ value: 'week', label: 'This Week' }, { value: 'month', label: 'This Month' }, { value: 'all', label: 'All' }],
    onChange: (v) => { range = v === 'week' || v === 'month' ? v : 'all'; void context.workspaceState.update(RANGE_KEY, range); drawFeed(); },
  });
  const feed = createBlock(work, 'ul', { className: 'home-feed', attrs: { 'aria-label': 'Your work' } });

  let all: HomeEntry[] = [];
  /** Pinned things that are no longer among the recent ones, found by id. */
  let kept: HomeEntry[] = [];
  let failed = 0;
  let loaded = false;
  let run = 0;
  let pins = new Set(context.workspaceState.get<string[]>(PINS_KEY) ?? []);
  let nameField: ReturnType<typeof createInput> | undefined;
  // Nothing opened here yet. Not said when a source could not be read: Home does not know then.
  const isNew = (): boolean => loaded && all.length === 0 && kept.length === 0 && failed === 0;

  const drawHead = (): void => {
    head.replaceChildren();
    nameField?.dispose();
    nameField = undefined;
    nameHost.replaceChildren();
    if (!loaded) return;
    const now = new Date();
    const name = homeName(settings);
    const fresh = isNew();
    const says = fresh ? 'Welcome to ' : name ? `${greetingFor(now)}, ` : greetingFor(now);
    const sub = fresh ? 'Nothing has been opened here yet. Start with any of these; the page fills in as you work.'
      : all.length ? `${dateLine(now)}. You left off on ${all[0].item.title || 'Untitled'}.` : `${dateLine(now)}.`;
    const header = createPageHeader(head, { title: says, subtitle: sub, front: true });
    const italic = fresh ? 'Parallx' : name;
    if (italic) createBlock(header.querySelector('h1'), 'em', { text: italic });

    // Asked once: answered it is a setting, declined it is not asked again.
    if (fresh || name || context.globalState.get<boolean>(NAME_SKIPPED_KEY)) return;
    createBlock(nameHost, 'span', { className: 'home-name__question', text: 'What should Home call you?' });
    nameField = createInput(nameHost, { id: 'home.name', label: 'What should Home call you?', placeholder: 'Your name' });
    createButton(nameHost, { id: 'home.keepName', label: 'Keep', size: 'sm', command: 'home.keepName' });
    createButton(nameHost, { id: 'home.skipName', label: 'Not Now', size: 'sm', kind: 'ghost', command: 'home.skipName' });
  };

  /** The first steps: the app's own whose command exists, then each running tool's. */
  let stepCards: HomeCard[] = [];
  let stepCommands: readonly string[] = [];
  const drawSteps = (): void => {
    const at = document.activeElement instanceof HTMLElement && stepList.contains(document.activeElement) ? Array.from(stepList.children).indexOf(document.activeElement.closest('li') as Element) : -1;
    stepList.replaceChildren();
    for (const step of STEPS) if (stepCommands.includes(step.command)) drawStep(stepList, step);
    for (const card of stepCards) drawToolStep(stepList, card);
    if (at >= 0) (stepList.children[Math.min(at, stepList.children.length - 1)]?.querySelector('button') as HTMLElement | null)?.focus();
  };

  let cardRun = 0;
  const loadCards = async (): Promise<void> => {
    if (closing) return;
    const mine = ++cardRun;
    const cards = await collectHomeCards();
    if (mine !== cardRun) return; // a newer read is on its way
    // The keys stay on the card's action when its number changes under them.
    const at = document.activeElement instanceof HTMLElement && cardList.contains(document.activeElement) ? Array.from(cardList.children).indexOf(document.activeElement.closest('li') as Element) : -1;
    cardList.replaceChildren();
    // A card with a number is about today; one without is a tool's first step, shown with the first steps of a new workspace.
    const forToday = cards.filter((card) => !!card.number);
    stepCards = cards.filter((card) => !card.number);
    forToday.forEach((card, i) => drawCard(cardList, card, i === 0));
    today.hidden = forToday.length === 0;
    drawSteps();
    if (at >= 0) ((cardList.children[Math.min(at, forToday.length - 1)]?.querySelector('button') as HTMLElement | null) ?? askInput).focus();
  };

  const pinned = (): HomeEntry[] => [...all, ...kept].filter((e) => pins.has(entryKey(e))).sort((a, b) => b.item.touchedAt - a.item.touchedAt);
  const shown = (): HomeEntry[] => {
    const now = Date.now();
    if (mode === 'picked') return all.filter((e) => inRange(e.item.touchedAt, range, now));
    return pinned().filter((e) => inRange(e.item.touchedAt, range, now));
  };

  const drawFeed = (): void => {
    const fresh = isNew();
    start.hidden = !fresh;
    work.hidden = fresh || !loaded;
    // The keys stay where they were: on the same thing's title or its pin.
    const at = document.activeElement instanceof HTMLElement && feed.contains(document.activeElement) ? document.activeElement : null;
    const atKey = at?.closest('[data-key]')?.getAttribute('data-key');
    const atPin = !!at?.classList.contains('home-entry__pin');
    const atIndex = at ? Array.from(feed.children).indexOf(at.closest('li') as Element) : -1;
    feed.replaceChildren();
    const list = shown();
    for (const entry of list) drawEntry(feed, entry, pins.has(entryKey(entry)));
    if (!list.length && !fresh) {
      createEmptyState(createBlock(feed, 'li', { className: 'home-feed__none' }), mode === 'pinned' && !pinned().length
        ? { headline: 'Nothing pinned', hint: 'Pin a thing from its entry to keep it here.' }
        : { headline: 'Nothing in this range', hint: 'Choose a longer range to see older work.' });
    }
    count.textContent = `${list.length} ${list.length === 1 ? 'thing' : 'things'}`;
    if (at) {
      // The same thing when it is still there; else the one that took its place; else the word that chose the list.
      const control = atPin ? '.home-entry__pin' : '.home-entry__title';
      const same = Array.from(feed.children).find((c) => c.getAttribute('data-key') === atKey);
      const next = feed.children[Math.min(atIndex, list.length - 1)];
      (((same ?? next)?.querySelector(control) as HTMLElement | null) ?? (modeSwitch.element.querySelector<HTMLElement>('[tabindex="0"]') ?? modeSwitch.element)).focus();
    }
  };

  const applyWidth = (): void => { column.setAttribute('data-width', homeWidth(settings)); };

  // The window is closing or changing workspace: the tools' data is going away, so nothing is read again.
  let closing = false;
  const load = async (again = false): Promise<void> => {
    if (closing) return;
    const mine = ++run;
    const [read, commands] = await Promise.all([readHomeEntries(''), deps.commands().catch((): readonly string[] => [])]);
    if (mine !== run) return; // a newer read is on its way
    // A pinned thing stays on Home after it stopped being recent: its source is asked for it by id.
    const have = new Set(read.entries.map(entryKey));
    const missing = [...pins].filter((key) => !have.has(key)).map((key) => { const cut = key.indexOf('\n'); return { sourceId: key.slice(0, cut), itemId: key.slice(cut + 1) }; });
    const found = missing.length ? await findHomeEntries(missing) : [];
    if (mine !== run) return;
    const entries = read.entries;
    stepCommands = commands;
    drawSteps();
    const wasNew = isNew();
    const first = !loaded;
    const leftOff = all[0] ? entryKey(all[0]) : '';
    all = entries;
    kept = found.filter((e) => !have.has(entryKey(e)));
    failed = read.failed;
    loaded = true;
    // Not while the name is being typed: the head is drawn again and would take the field with it.
    const typing = !first && nameHost.contains(document.activeElement);
    if (!typing && (first || again || wasNew !== isNew() || leftOff !== (all[0] ? entryKey(all[0]) : ''))) drawHead();
    drawFeed();
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  // Behind another tab Home reads nothing: it reads once when it is come back to (the watcher below).
  const inView = (): boolean => page.isConnected && page.offsetParent !== null;
  const soon = (): void => { if (timer) clearTimeout(timer); timer = setTimeout(() => { if (inView()) void load(); }, CHANGE_PAUSE_MS); };
  const listeners: IDisposable[] = [];
  // Sources come and go with their tools, and say when their things changed.
  const followSources = (): void => {
    for (const d of listeners.splice(0)) d.dispose();
    for (const s of getHomeSources()) { const d = s.onDidChange?.(soon); if (d) listeners.push(d); }
  };
  // A tool going on or off changes several things in one breath (and every tool goes at once when the window closes): read once, after it.
  let cardTimer: ReturnType<typeof setTimeout> | undefined;
  const cardsSoon = (): void => { if (cardTimer) clearTimeout(cardTimer); cardTimer = setTimeout(() => { if (inView()) void loadCards(); }, CARD_PAUSE_MS); };
  const cardListeners: IDisposable[] = [];
  const followCards = (): void => {
    for (const d of cardListeners.splice(0)) d.dispose();
    for (const p of getHomeCardProviders()) { const d = p.onDidChange?.(cardsSoon); if (d) cardListeners.push(d); }
  };
  const stopReading = (): void => { closing = true; if (timer) clearTimeout(timer); if (cardTimer) clearTimeout(cardTimer); };
  const subscriptions: IDisposable[] = [
    // Two ways a window ends: a close or workspace change the person asked for, and the window unloading.
    addDisposableListener(document, 'parallx:will-close' as keyof HTMLElementEventMap, stopReading),
    addDisposableListener(window, 'beforeunload' as keyof HTMLElementEventMap, stopReading, true), // capture: before the listener that starts the teardown
    onDidChangeHomeSources(() => { followSources(); soon(); }),
    onDidChangeHomeCards(() => { followCards(); cardsSoon(); }),
    settings.onDidChange((e) => { if (e.key === HOME_NAME) drawHead(); else applyWidth(); }),
    addDisposableListener(askInput, 'keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); api.ask(); } }),
    addDisposableListener(nameHost, 'keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target instanceof HTMLInputElement) { e.preventDefault(); api.keepName(); } }),
  ];

  const api: HomePage = {
    element: page,
    openItem(sourceId, itemId) {
      [...all, ...kept].find((e) => e.source.id === sourceId && e.item.id === itemId)?.item.open();
    },
    pinItem(sourceId, itemId) {
      const key = `${sourceId}\n${itemId}`;
      pins = new Set(pins);
      if (!pins.delete(key)) pins.add(key);
      void context.workspaceState.update(PINS_KEY, [...pins]);
      drawFeed();
    },
    ask() {
      const text = ask.value.trim();
      if (!text) return;
      ask.value = '';
      // The chat takes it as a question asked; when its panel is not up yet, the words wait in its field.
      void deps.runCommand('chat.submitPrompt', { text }).catch(() => deps.runCommand('chat.stagePrompt', { text }).catch(() => { ask.value = text; }));
    },
    refresh() {
      void load(true);
      void loadCards();
    },
    keepName() {
      const name = nameField?.value.trim();
      // The question leaves with its field: the keys go on to the field to ask in.
      if (name) void settings.setValue(HOME_NAME, name).then(() => askInput.focus());
    },
    skipName() {
      void context.globalState.update(NAME_SKIPPED_KEY, true);
      drawHead();
      askInput.focus();
    },
    dispose() {
      if (timer) clearTimeout(timer);
      if (cardTimer) clearTimeout(cardTimer);
      run++;
      cardRun++;
      for (const d of [...subscriptions, ...listeners, ...cardListeners]) d.dispose();
      nameField?.dispose();
      ask.dispose();
      rangeSwitch.dispose();
      modeSwitch.dispose();
      page.remove();
    },
  };

  // Coming back to the tab is coming back to Home: what it says is read again.
  let seen = true;
  const watcher = new IntersectionObserver((records) => {
    const now = records.some((r) => r.isIntersecting);
    if (now && !seen) api.refresh();
    seen = now;
  });
  watcher.observe(page);
  subscriptions.push({ dispose: () => watcher.disconnect() });

  // Left in front, Home follows the clock: the greeting, "5m ago" and what a tool says is next are read again each minute.
  // Not while the name is being typed (the head would take the field with it), and not behind another tab.
  const clock = setInterval(() => {
    if (closing || !loaded || !inView()) return;
    if (!nameHost.contains(document.activeElement) && !nameField?.value) drawHead();
    retime(feed, Date.now());
    void loadCards();
  }, MINUTE_MS);
  subscriptions.push({ dispose: () => clearInterval(clock) });

  applyWidth();
  today.hidden = true;
  drawFeed();
  followSources();
  followCards();
  void loadCards();
  void load();
  return api;
}
