// @vitest-environment jsdom
// canvasToolBlocks.test.ts — blocks other tools bring to pages.
//
// The canvas knows none of them: a tool registers a block while it runs
// (api.canvas.registerBlock) and it leaves the / menu when the tool stops;
// pages keep the block (one generic `toolBlock` node) and say which tool is
// needed. Then the Planner's Agenda and Worksheets' Practice Problems, each
// against fake data. (Atelier's gallery queries: moEmbedQueries.test.ts.)

import { focusPageStart } from '../../src/built-in/canvas/header/titleEnter';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Editor, type JSONContent } from '@tiptap/core';
import { common, createLowlight } from 'lowlight';
import { createEditorExtensions } from '../../src/built-in/canvas/config/tiptapExtensions';
import { CanvasBlocksBridge, getContributedBlocks, type CanvasBlockRegistration } from '../../src/api/bridges/canvasBlocksBridge';
import { CanvasMenuRegistry } from '../../src/built-in/canvas/menus/canvasMenuRegistry';
import { missingToolNote } from '../../src/built-in/canvas/extensions/toolBlockNode';
import { agendaWindow, buildAgenda, startOfDay, agendaTimeLabel, agendaBlock, type AgendaEventLike, type AgendaTaskLike } from '../../src/built-in/planner/plannerAgendaBlock';
import { describePractice, practiceTone, practiceBlock } from '../../src/built-in/worksheet/worksheetPracticeBlock';
import { selectEmbedProblems, embedFilterChoices, clampEmbedLimit, type EmbedItemLike } from '../../src/built-in/worksheet/worksheetEmbed';
import { tiptapJsonToMarkdown } from '../../src/built-in/canvas/markdownExport';
import { markdownToTiptapJson } from '../../src/built-in/canvas/markdownImport';

const HOUR = 3_600_000;
// Wednesday 2026-10-07, 10:30 local.
const NOW = new Date(2026, 9, 7, 10, 30).getTime();
const TODAY = startOfDay(NOW);
const at = (dayOffset: number, hour: number, min = 0) => new Date(2026, 9, 7 + dayOffset, hour, min).getTime();

const ev = (id: string, startAt: number, endAt: number, allDay = false): AgendaEventLike => ({ id, title: id, startAt, endAt, allDay, color: null });
const task = (id: string, dueAt: number | null, status = 'planned'): AgendaTaskLike => ({ id, title: id, status, dueAt, color: null });

describe('Agenda: the window', () => {
  it('today, tomorrow and the next seven days, from local midnight', () => {
    expect(agendaWindow('today', NOW)).toEqual({ from: TODAY, to: at(1, 0) - 1, days: 1 });
    expect(agendaWindow('tomorrow', NOW)).toEqual({ from: at(1, 0), to: at(2, 0) - 1, days: 1 });
    expect(agendaWindow('week', NOW)).toEqual({ from: TODAY, to: at(7, 0) - 1, days: 7 });
    expect(agendaWindow('nonsense', NOW).days).toBe(1);
  });
});

describe('Agenda: what shows, in what order', () => {
  it('all-day events, then timed by start, then tasks; overdue tasks first among tasks', () => {
    const days = buildAgenda(
      [ev('lunch', at(0, 12), at(0, 13)), ev('standup', at(0, 9), at(0, 9, 15)), ev('holiday', TODAY, at(1, 0), true)],
      [task('report', at(0, 17)), task('late', at(-2, 9)), task('tomorrow-task', at(1, 9))],
      'today', 'all', NOW,
    );
    expect(days).toHaveLength(1);
    expect(days[0].items.map((i) => i.id)).toEqual(['holiday', 'standup', 'lunch', 'late', 'report']);
    const late = days[0].items.find((i) => i.id === 'late')!;
    expect(late.kind === 'task' && late.overdue).toBe(true);
    expect(agendaTimeLabel(late)).toMatch(/^Due /);
  });

  it('done tasks stay (ticked) on their day; overdue done, cancelled and undated ones do not show', () => {
    const days = buildAgenda([], [
      task('done-today', at(0, 9), 'done'), task('done-late', at(-1, 9), 'done'),
      task('cancelled', at(0, 11), 'cancelled'), task('undated', null),
    ], 'today', 'all', NOW);
    expect(days[0].items.map((i) => i.id)).toEqual(['done-today']);
    const it0 = days[0].items[0];
    expect(it0.kind === 'task' && it0.done).toBe(true);
  });

  it('overdue tasks are not carried into Tomorrow', () => {
    const days = buildAgenda([], [task('late', at(-2, 9)), task('t', at(1, 8))], 'tomorrow', 'all', NOW);
    expect(days.flatMap((d) => d.items.map((i) => i.id))).toEqual(['t']);
  });

  it('a week groups by day, leaves empty days out, and a multi-day event shows on each day', () => {
    const days = buildAgenda(
      [ev('trip', at(2, 8), at(4, 18)), ev('outside', at(9, 8), at(9, 9))],
      [task('fri', at(2, 12)), task('far', at(12, 9))],
      'week', 'all', NOW,
    );
    expect(days.map((d) => d.start)).toEqual([at(2, 0), at(3, 0), at(4, 0)]);
    expect(days[0].items.map((i) => i.id)).toEqual(['trip', 'fri']);
    expect(days[1].items.map((i) => i.id)).toEqual(['trip']);
    expect(days[2].items.map((i) => i.id)).toEqual(['trip']);
  });

  it('an event ending exactly at midnight does not spill onto the next day', () => {
    const days = buildAgenda([ev('late-show', at(0, 22), at(1, 0))], [], 'week', 'all', NOW);
    expect(days.map((d) => d.start)).toEqual([TODAY]);
  });

  it('an event that began before the window shows from its first day', () => {
    const days = buildAgenda([ev('course', at(-3, 9), at(1, 17))], [], 'today', 'all', NOW);
    expect(days[0].items.map((i) => i.id)).toEqual(['course']);
  });

  it('Include: events only / tasks only', () => {
    const events = [ev('e', at(0, 9), at(0, 10))];
    const tasks = [task('t', at(0, 12))];
    expect(buildAgenda(events, tasks, 'today', 'events', NOW)[0].items.map((i) => i.id)).toEqual(['e']);
    expect(buildAgenda(events, tasks, 'today', 'tasks', NOW)[0].items.map((i) => i.id)).toEqual(['t']);
    expect(buildAgenda([], [], 'today', 'all', NOW)).toEqual([]);
  });

  it('time labels: all day, or start to end', () => {
    expect(agendaTimeLabel({ kind: 'event', id: 'a', title: 'a', allDay: true, startAt: TODAY, endAt: TODAY + 24 * HOUR, color: null })).toBe('All day');
    expect(agendaTimeLabel({ kind: 'event', id: 'a', title: 'a', allDay: false, startAt: at(0, 9), endAt: at(0, 10), color: null })).toMatch(/9.*–.*10/);
  });
});

const item = (id: number, over: Partial<EmbedItemLike> = {}): EmbedItemLike => ({
  id, title: `P${id}`, paper: 'clark', tags: '', attemptState: '', attemptCount: 0, lastAttemptAt: 0, starred: false, ...over,
});

describe('Practice Problems: which problems', () => {
  const bank = [
    item(1, { attemptState: 'hard', lastAttemptAt: 300, tags: 'LDF, Reserving' }),
    item(2, { attemptState: 'medium', lastAttemptAt: 100 }),
    item(3, { attemptState: 'hard', lastAttemptAt: 50, paper: 'mack1994' }),
    item(4, { attemptState: 'easy', starred: true, tags: 'reserving' }),
    item(5, { attemptState: 'open' }),
    item(6, { title: '' }),
  ];

  it('Needs work: Hard before Medium, longest untouched first', () => {
    expect(selectEmbedProblems(bank, { show: 'needsWork' }).map((p) => p.id)).toEqual([3, 1, 2]);
  });
  it('Not tried yet excludes worked and in-progress problems', () => {
    expect(selectEmbedProblems(bank, { show: 'new' }).map((p) => p.id)).toEqual([6]);
  });
  it('Starred, paper and tag (any case, whole tag) narrow the list', () => {
    expect(selectEmbedProblems(bank, { show: 'starred' }).map((p) => p.id)).toEqual([4]);
    expect(selectEmbedProblems(bank, { paper: 'MACK1994' }).map((p) => p.id)).toEqual([3]);
    expect(selectEmbedProblems(bank, { tag: 'Reserving' }).map((p) => p.id)).toEqual([1, 4]);
    expect(selectEmbedProblems(bank, { tag: 'Reserv' })).toEqual([]);
  });
  it('states read as words, papers by name, untitled problems get a name', () => {
    const all = selectEmbedProblems(bank, { show: 'all', limit: 10 });
    expect(all.map((p) => p.state)).toEqual(['Hard', 'Medium', 'Hard', 'Easy', 'In progress', 'Not tried']);
    expect(all[2].paper).toBe('Mack (1994)');
    expect(all[5].title).toBe('Untitled problem');
  });
  it('limit: default 5, at most 25', () => {
    expect(selectEmbedProblems(bank, {}).length).toBe(5);
    expect(clampEmbedLimit(1000)).toBe(25);
    expect(clampEmbedLimit('x')).toBe(5);
  });
  it('the Edit… choices: papers by name and every tag once', () => {
    const c = embedFilterChoices(bank);
    expect(c.papers).toEqual([{ value: 'clark', label: 'Clark' }, { value: 'mack1994', label: 'Mack (1994)' }]);
    expect(c.tags).toEqual(['LDF', 'reserving', 'Reserving']);
  });
  it('summary and tones', () => {
    expect(describePractice({ show: 'needsWork', paper: 'clark', tag: 'LDF' }, 'Clark')).toBe('Needs work · Clark · #LDF');
    expect(describePractice({ show: 'all' })).toBe('Problems');
    expect(practiceTone('Hard')).toBe('hard');
    expect(practiceTone('Not tried')).toBe('new');
  });
});


// ── The contribution hub ──

const subs: Array<{ dispose(): void }> = [];
function bridge(toolId = 'acme.tool', name = 'Acme') { const b = new CanvasBlocksBridge(toolId, name, subs); return b; }

function fakeBlock(over: Partial<CanvasBlockRegistration> = {}) {
  const calls = { render: 0, update: [] as unknown[], dispose: 0 };
  const reg: CanvasBlockRegistration = {
    typeId: 'acme.tool.list',
    label: 'Acme List',
    description: 'Things from Acme',
    icon: 'list',
    defaultConfig: { size: 'small' },
    settings: { title: 'Acme list', fields: { size: { type: 'enum', label: 'Size', options: [{ value: 'small', label: 'Small' }, { value: 'large', label: 'Large' }] } } },
    readable: (c) => `[Acme list: ${String(c.size)}]`,
    render(body, ctx) {
      calls.render++;
      ctx.setTitle(`Acme (${String(ctx.config.size)})`);
      ctx.setActions([{ label: 'Open Acme', run: () => {} }]);
      body.textContent = `size=${String(ctx.config.size)}`;
      return { update: (c) => { calls.update.push(c); body.textContent = `size=${String(c.size)}`; }, dispose: () => { calls.dispose++; } };
    },
    ...over,
  };
  return { reg, calls };
}

afterEach(() => { for (const s of subs.splice(0)) s.dispose(); });

describe('blocks a tool registers', () => {
  it('must be named under the tool and complete', () => {
    const b = bridge();
    expect(() => b.registerBlock({ ...fakeBlock().reg, typeId: 'other.tool.list' })).toThrow(/must start with "acme.tool."/);
    expect(() => b.registerBlock({ ...fakeBlock().reg, label: '' })).toThrow(/needs a label/);
  });
  it('exist while the tool runs and go when it stops', () => {
    const b = bridge();
    const d = b.registerBlock(fakeBlock().reg);
    expect(getContributedBlocks().map((c) => [c.registration.typeId, c.ownerName])).toEqual([['acme.tool.list', 'Acme']]);
    d.dispose();
    expect(getContributedBlocks()).toEqual([]);
    b.registerBlock(fakeBlock().reg);
    b.dispose(); // the tool deactivated
    expect(getContributedBlocks()).toEqual([]);
  });
  it('another tool cannot take a block id', () => {
    bridge().registerBlock(fakeBlock().reg);
    const thief = new CanvasBlocksBridge('acme', 'Thief', subs);
    expect(() => thief.registerBlock({ ...fakeBlock().reg, typeId: 'acme.tool.list' })).toThrow(/already registered/);
  });
  it('the / menu lists them under "From your tools" only while the tool runs', () => {
    const menus = new CanvasMenuRegistry(() => null);
    const has = () => menus.getSlashMenuBlocks().some((b) => b.id === 'tool:acme.tool.list');
    expect(has()).toBe(false);
    const d = bridge().registerBlock(fakeBlock().reg);
    expect(has()).toBe(true);
    expect(menus.getSlashMenuBlocks().find((b) => b.id === 'tool:acme.tool.list')?.slashMenu?.category).toBe('tools');
    d.dispose();
    expect(has()).toBe(false);
    menus.dispose();
  });
  it('core canvas offers no block of any optional tool', () => {
    const menus = new CanvasMenuRegistry(() => null);
    const labels = menus.getSlashMenuBlocks().map((b) => b.label);
    for (const l of ['Agenda', 'Media Gallery', 'Practice Problems']) expect(labels).not.toContain(l);
    menus.dispose();
  });
});

// ── The block in a page ──

const lowlight = createLowlight(common);
let editors: Editor[] = [];
function mount(content: JSONContent[]): Editor {
  const element = document.createElement('div');
  document.body.appendChild(element);
  const ed = new Editor({ element, extensions: createEditorExtensions(lowlight, {}), content: { type: 'doc', content } });
  editors.push(ed);
  return ed;
}
afterEach(() => { for (const e of editors) e.destroy(); editors = []; document.body.innerHTML = ''; });
const settle = async (ms = 0) => { await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
const acmeNode = { type: 'toolBlock', attrs: { blockType: 'acme.tool.list', config: { size: 'small' }, from: 'Acme' } };

describe('a tool block in a page', () => {
  it('the tool draws the body; the canvas draws title, actions and Edit…', () => {
    const { reg, calls } = fakeBlock();
    bridge().registerBlock(reg);
    const ed = mount([acmeNode]);
    const dom = ed.view.dom;
    // ProseMirror may redraw the view once as the editor starts: every draw but the live one is disposed.
    expect(calls.render - calls.dispose).toBe(1);
    expect(dom.querySelector('.canvas-toolblock__title')?.textContent).toBe('Acme (small)');
    expect(dom.querySelector('.canvas-toolblock__body')?.textContent).toBe('size=small');
    expect([...dom.querySelectorAll('.canvas-toolblock__panel button')].map((b) => b.textContent)).toEqual(['Open Acme', 'Edit…']);
  });

  it('Edit… shows the tool\'s settings and stores the choice in the page (undoable)', async () => {
    const { reg, calls } = fakeBlock();
    bridge().registerBlock(reg);
    const ed = mount([acmeNode]);
    ed.view.dom.querySelector<HTMLButtonElement>('.canvas-toolblock__panel > button')!.click();
    await settle();
    const select = document.querySelector<HTMLSelectElement>('.canvas-live-popover select')!;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Small', 'Large']);
    select.value = 'large';
    document.querySelector<HTMLButtonElement>('.canvas-live-popover__primary')!.click();
    expect((ed.getJSON().content![0] as any).attrs.config).toEqual({ size: 'large' });
    expect(calls.update).toEqual([{ size: 'large' }]);
    ed.commands.undo();
    expect((ed.getJSON().content![0] as any).attrs.config).toEqual({ size: 'small' });
  });

  it('a bar button named as before stays the same button when the block sets its actions again, and runs the newer action', () => {
    let ctxOf: any = null;
    const ran: string[] = [];
    const { reg } = fakeBlock({ settings: undefined, render(_body, ctx) { ctxOf = ctx; ctx.setActions([{ label: 'Open Acme', run: () => ran.push('first') }]); return { update() {} }; } });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode]);
    const button = (): HTMLElement => [...ed.view.dom.querySelectorAll<HTMLElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === 'Open Acme')!;
    const before = button();
    before.focus();
    ctxOf.setActions([{ label: 'Open Acme', run: () => ran.push('second') }]);
    expect(button()).toBe(before);
    expect(document.activeElement).toBe(before);
    // Another action beside it: the one that was there is still the same element, still focused.
    ctxOf.setActions([{ label: 'Open Acme', run: () => ran.push('third') }, { label: 'More', run: () => ran.push('more') }]);
    expect(button()).toBe(before);
    expect(document.activeElement).toBe(before);
    before.click();
    expect(ran).toEqual(['third']);
  });

  it('an action gives the block a button still on screen, so a menu can open from it: the ••• for one in its list, itself for a prominent one', () => {
    const got: unknown[] = [];
    const { reg } = fakeBlock({ settings: undefined, render(_body, ctx) { ctx.setActions([{ label: 'Open Acme', run: (b) => got.push(b) }, { label: 'Done', run: (b) => got.push(b), prominent: true }]); return { update() {} }; } });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode]);
    const more = ed.view.dom.querySelector<HTMLElement>('.canvas-toolblock__more')!;
    more.click();
    [...ed.view.dom.querySelectorAll<HTMLElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === 'Open Acme')!.click();
    const done = [...ed.view.dom.querySelectorAll<HTMLElement>('.canvas-toolblock__bar > button')].find((b) => b.textContent === 'Done')!;
    done.click();
    expect(got).toEqual([more, done]);
  });

  it('a pressed button its block replaces (Save becomes Use Own Copy) hands the keyboard focus to the one now in its place', () => {
    let ctxOf: any = null;
    const { reg } = fakeBlock({ settings: undefined, render(_body, ctx) { ctxOf = ctx; ctx.setActions([{ label: 'Edit', run: () => {} }, { label: 'Save', run: () => {} }]); return { update() {} }; } });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode]);
    const button = (label: string): HTMLElement | undefined => [...ed.view.dom.querySelectorAll<HTMLElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === label);
    button('Save')!.focus();
    ctxOf.setActions([{ label: 'Edit', run: () => {} }, { label: 'Use Own Copy', run: () => {} }]);
    expect(document.activeElement).toBe(button('Use Own Copy'));
    // Fewer buttons than before: the last one there.
    ctxOf.setActions([{ label: 'Done', run: () => {} }]);
    expect(document.activeElement).toBe(button('Done'));
    // Focus elsewhere is left alone.
    (document.activeElement as HTMLElement).blur();
    ctxOf.setActions([{ label: 'Edit', run: () => {} }]);
    expect(document.activeElement).toBe(document.body);
  });

  it('the ••• opens the list of what the block can do: named, keyed to it, focus on its first item; Escape and a press elsewhere close it', () => {
    const { reg } = fakeBlock({ settings: undefined, render(_body, ctx) { ctx.setActions([{ label: 'A', run: () => {} }, { label: 'B', run: () => {} }]); return { update() {} }; } });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode]);
    const block = ed.view.dom.querySelector<HTMLElement>('.canvas-toolblock')!;
    const more = block.querySelector<HTMLButtonElement>('.canvas-toolblock__more')!;
    const panel = block.querySelector<HTMLElement>('.canvas-toolblock__panel')!;
    expect([more.getAttribute('aria-label'), more.getAttribute('aria-expanded'), more.getAttribute('aria-controls') === panel.id, panel.hidden]).toEqual(['Block Actions', 'false', true, true]);
    more.click();
    expect([more.getAttribute('aria-expanded'), panel.hidden, block.classList.contains('canvas-toolblock--menu'), document.activeElement?.textContent]).toEqual(['true', false, true, 'A']);
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect([panel.hidden, document.activeElement]).toEqual([true, more]);
    more.click();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(panel.hidden).toBe(true);
  });

  it('the ••• shows on hover, on focus, by touch, while pointed at through a frame, and while open; its list\'s focus ring is inside its items', () => {
    const css = readFileSync(resolve(__dirname, '../../src/built-in/canvas/extensions/toolBlock.css'), 'utf8');
    for (const shown of ['.canvas-toolblock:hover > .canvas-toolblock__bar', '.canvas-toolblock--pointed > .canvas-toolblock__bar', '.canvas-toolblock:focus-within > .canvas-toolblock__bar', '.canvas-toolblock--menu > .canvas-toolblock__bar', '[data-input-modality="touch"] .canvas-toolblock > .canvas-toolblock__bar']) expect(css).toContain(shown);
    expect(css).toMatch(/\.canvas-toolblock__panel \.canvas-live-edit:focus-visible \{ box-shadow: inset 0 0 0 var\(--px-focus-width\) var\(--px-accent\); \}/);
    // No fade: a hidden window never advances one, and a list caught mid-fade shows the drawing through it.
    expect(css).not.toMatch(/\.canvas-toolblock__bar \{[^}]*transition/);
  });

  it('a lock put on or taken off while the page is open tells the block, which sees editable change; other edits do not', () => {
    const seen: boolean[] = [];
    const { reg } = fakeBlock({ settings: undefined, render(_body, ctx) { return { update() { seen.push(ctx.editable); } }; } });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode, { type: 'paragraph' }]);
    ed.commands.insertContentAt(ed.state.doc.content.size - 1, 'typed');
    expect(seen).toEqual([]);
    // As the page's lock does it: no 'update' event.
    ed.setEditable(false, false);
    ed.setEditable(false, false);
    ed.setEditable(true, false);
    expect(seen).toEqual([false, true]);
  });

  it('a sizable block has an edge that sets a kept height by the arrow keys, Fit Content while one is kept, and Full Width; another block has none', () => {
    const { reg } = fakeBlock({ settings: undefined, sizable: true });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode, { type: 'paragraph' }]);
    const attrs = (): any => (ed.getJSON().content![0] as any).attrs;
    const edge = ed.view.dom.querySelector<HTMLElement>('.canvas-toolblock [role="separator"]')!;
    const button = (label: string): HTMLButtonElement | undefined => [...ed.view.dom.querySelectorAll<HTMLButtonElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === label);
    expect([edge.hidden, edge.getAttribute('aria-orientation'), edge.getAttribute('aria-label'), edge.tabIndex]).toEqual([false, 'horizontal', 'Block height', 0]);
    expect([!!button('Fit Content'), button('Full Width')!.getAttribute('aria-pressed')]).toEqual([false, 'false']);
    const press = (k: string) => edge.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    // Nothing is laid out here, so the first step lands on the least height.
    press('ArrowDown');
    expect(attrs().height).toBe(120);
    press('ArrowDown'); press('ArrowDown'); press('ArrowUp');
    expect(attrs().height).toBe(136);
    expect([edge.getAttribute('aria-valuenow'), edge.getAttribute('aria-valuemin'), edge.getAttribute('aria-valuemax')]).toEqual(['136', '120', '10000']);
    expect(ed.view.dom.querySelector<HTMLElement>('.canvas-toolblock__body')!.style.height).toBe('136px');
    expect(!!button('Fit Content')).toBe(true);
    // One step of his undo each.
    ed.commands.undo();
    expect(attrs().height).toBe(152);
    button('Fit Content')!.click();
    expect(attrs().height).toBeNull();
    expect(ed.view.dom.querySelector<HTMLElement>('.canvas-toolblock__body')!.style.height).toBe('');
    expect(!!button('Fit Content')).toBe(false);
    button('Full Width')!.click();
    expect([attrs().wide, button('Full Width')!.getAttribute('aria-pressed')]).toEqual([true, 'true']);
    button('Full Width')!.click();
    expect(attrs().wide).toBe(false);
    // A page that cannot be changed: the keys and the buttons do nothing.
    ed.setEditable(false);
    press('ArrowDown'); button('Full Width')!.click();
    expect([attrs().height, attrs().wide]).toEqual([null, false]);
  });

  it('Fill Page on a sizable block: pressed it has no edge, Fit Content or Full Width, keeps its height and width for later, and is one step of undo', () => {
    const { reg } = fakeBlock({ settings: undefined, sizable: true });
    bridge().registerBlock(reg);
    const ed = mount([{ ...acmeNode, attrs: { ...acmeNode.attrs, height: 300 } }, { type: 'paragraph' }]);
    const attrs = (): any => (ed.getJSON().content![0] as any).attrs;
    const block = ed.view.dom.querySelector<HTMLElement>('.canvas-toolblock')!;
    const edge = block.querySelector<HTMLElement>('[role="separator"]')!;
    const button = (label: string): HTMLButtonElement | undefined => [...block.querySelectorAll<HTMLButtonElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === label);
    expect(button('Fill Page')!.getAttribute('aria-pressed')).toBe('false');
    button('Fill Page')!.focus();
    button('Fill Page')!.click();
    expect([attrs().fill, attrs().height, attrs().wide]).toEqual([true, 300, false]);
    expect([button('Fill Page')!.getAttribute('aria-pressed'), document.activeElement === block.querySelector('.canvas-toolblock__more'), edge.hidden, !!button('Fit Content'), !!button('Full Width')]).toEqual(['true', true, true, false, false]);
    expect([block.classList.contains('canvas-toolblock--fill'), block.classList.contains('canvas-toolblock--sized'), block.getAttribute('data-fill')]).toEqual([true, true, 'true']);
    // Not laid out here (no pane): the least a filled block is.
    expect(block.querySelector<HTMLElement>('.canvas-toolblock__body')!.style.height).toBe('240px');
    // The height keys do nothing while it fills.
    edge.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(attrs().height).toBe(300);
    button('Fill Page')!.click();
    expect([attrs().fill, attrs().height, edge.hidden, !!button('Fit Content'), button('Full Width')!.getAttribute('aria-pressed')]).toEqual([false, 300, false, true, 'false']);
    expect(block.querySelector<HTMLElement>('.canvas-toolblock__body')!.style.height).toBe('300px');
    ed.commands.undo();
    expect(attrs().fill).toBe(true);
    ed.commands.undo();
    expect([attrs().fill, attrs().height]).toEqual([false, 300]);
    // A page that cannot be changed: the button does nothing.
    ed.setEditable(false);
    button('Fill Page')!.click();
    expect(attrs().fill).toBe(false);
  });

  it('a block that is not sizable has no Fill Page; one saved as filled by a tool that is not sizable is drawn as an ordinary block', () => {
    const { reg } = fakeBlock({ settings: undefined });
    bridge().registerBlock(reg);
    const ed = mount([{ ...acmeNode, attrs: { ...acmeNode.attrs, fill: true } }]);
    const block = ed.view.dom.querySelector<HTMLElement>('.canvas-toolblock')!;
    expect(block.textContent).not.toMatch(/Fill Page/);
    expect(block.classList.contains('canvas-toolblock--fill')).toBe(false);
  });

  it('a page locked or unlocked while open: the size buttons are there, marked for the styles to hide, and act only while it can be changed', () => {
    const { reg } = fakeBlock({ settings: undefined, sizable: true });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode]);
    ed.setEditable(false, false);
    const full = (): HTMLButtonElement => [...ed.view.dom.querySelectorAll<HTMLButtonElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === 'Full Width')!;
    expect(full().hasAttribute('data-size-action')).toBe(true);
    full().click();
    expect((ed.getJSON().content![0] as any).attrs.wide).toBe(false);
    ed.setEditable(true, false);
    full().click();
    expect((ed.getJSON().content![0] as any).attrs.wide).toBe(true);
    // The tool's own button is not one of them.
    expect([...ed.view.dom.querySelectorAll<HTMLButtonElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === 'Open Acme')!.hasAttribute('data-size-action')).toBe(false);
  });

  it('a full-width block watches the pane and the page\'s own column, whose width the page\'s Full Width setting changes', () => {
    const watched: Element[] = [];
    (globalThis as any).ResizeObserver = class { observe(el: Element): void { watched.push(el); } disconnect(): void { watched.length = 0; } };
    try {
      const { reg } = fakeBlock({ settings: undefined, sizable: true });
      bridge().registerBlock(reg);
      const wrapper = document.createElement('div');
      wrapper.className = 'canvas-editor-wrapper';
      document.body.appendChild(wrapper);
      const ed = new Editor({ element: wrapper, extensions: createEditorExtensions(lowlight, {}), content: { type: 'doc', content: [acmeNode] } });
      editors.push(ed);
      [...ed.view.dom.querySelectorAll<HTMLButtonElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === 'Full Width')!.click();
      expect(watched).toContain(wrapper);
      expect(watched).toContain(ed.view.dom);
    } finally { delete (globalThis as any).ResizeObserver; }
  });

  it('Enter in the title of a page that starts with a block: an empty line is made above it for the caret, so a key typed does not replace the block', () => {
    const { reg } = fakeBlock({ settings: undefined, sizable: true });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode]);
    // The page's own last line (added after any block) is not counted: what leads the page is.
    const lead = (e: Editor): string[] => e.getJSON().content!.slice(0, 2).map((n) => n.type!);
    expect(lead(ed)[0]).toBe('toolBlock');
    focusPageStart(ed);
    expect(lead(ed)).toEqual(['paragraph', 'toolBlock']);
    const size = ed.getJSON().content!.length;
    expect([ed.state.selection.empty, ed.state.selection.$from.parent.type.name, ed.state.selection.from]).toEqual([true, 'paragraph', 1]);
    ed.commands.insertContent('a');
    expect(lead(ed)).toEqual(['paragraph', 'toolBlock']);
    expect(ed.getJSON().content![0].content).toEqual([{ type: 'text', text: 'a' }]);
    // Again: the page now starts with a line, so nothing more is added.
    focusPageStart(ed);
    expect(ed.getJSON().content!.length).toBe(size);
    // A page that cannot be changed gets no line.
    const locked = mount([acmeNode]);
    locked.setEditable(false);
    focusPageStart(locked);
    expect(lead(locked)[0]).toBe('toolBlock');
  });

  it('a filled block is laid out again when the page around it changes, and no longer once it is released', async () => {
    const { reg } = fakeBlock({ settings: undefined, sizable: true });
    bridge().registerBlock(reg);
    const wrapper = document.createElement('div');
    wrapper.className = 'canvas-editor-wrapper';
    document.body.appendChild(wrapper);
    const ed = new Editor({ element: wrapper, extensions: createEditorExtensions(lowlight, {}), content: { type: 'doc', content: [{ type: 'paragraph' }, { ...acmeNode, attrs: { ...acmeNode.attrs, fill: true } }, { type: 'paragraph' }] } });
    editors.push(ed);
    await settle(50);
    const body = ed.view.dom.querySelector<HTMLElement>('.canvas-toolblock__body')!;
    let measured = 0;
    const real = body.getBoundingClientRect.bind(body);
    body.getBoundingClientRect = () => { measured++; return real(); };
    // Lines above it, then one under it: its place on the page moved, so its height is worked out again.
    ed.commands.insertContentAt(0, [{ type: 'paragraph', content: [{ type: 'text', text: 'a line above' }] }, { type: 'paragraph' }]);
    await settle(50);
    expect(measured).toBeGreaterThan(0);
    const afterAbove = measured;
    ed.commands.insertContentAt(ed.state.doc.content.size, { type: 'paragraph', content: [{ type: 'text', text: 'under' }] });
    await settle(50);
    expect(measured).toBeGreaterThan(afterAbove);
    // Released: the page's changes are no longer its business.
    [...ed.view.dom.querySelectorAll<HTMLButtonElement>('.canvas-toolblock__panel button')].find((b) => b.textContent === 'Fill Page')!.click();
    await settle(50);
    const released = measured;
    ed.commands.insertContentAt(0, { type: 'paragraph', content: [{ type: 'text', text: 'more' }] });
    await settle(50);
    expect(measured).toBe(released);
  });

  it('a block whose tool did not say it is sizable has no edge and no size buttons, and keeps a size it was given', () => {
    const { reg } = fakeBlock({ settings: undefined });
    bridge().registerBlock(reg);
    const ed = mount([{ ...acmeNode, attrs: { ...acmeNode.attrs, height: 300, wide: true } }]);
    const dom = ed.view.dom;
    expect(dom.querySelector<HTMLElement>('.canvas-toolblock [role="separator"]')!.hidden).toBe(true);
    expect([...dom.querySelectorAll<HTMLButtonElement>('.canvas-toolblock__panel button')].filter((b) => !b.hidden).map((b) => b.textContent)).toEqual(['Open Acme']);
    expect(dom.querySelector('.canvas-toolblock')!.textContent).not.toMatch(/Fit Content|Full Width/);
    expect(dom.querySelector<HTMLElement>('.canvas-toolblock__body')!.style.height).toBe('');
    expect((ed.getJSON().content![0] as any).attrs).toMatchObject({ height: 300, wide: true });
  });

  it('what a block keeps for itself (undoable: false) is stored in the page and is no step of his undo', () => {
    let ctxOf: any = null;
    const { reg } = fakeBlock({ settings: undefined, render(_body, ctx) { ctxOf = ctx; return { update() {} }; } });
    bridge().registerBlock(reg);
    const ed = mount([acmeNode, { type: 'paragraph' }]);
    ed.commands.insertContentAt(ed.state.doc.content.size - 1, 'hello');
    ctxOf.setConfig({ kept: 1 }, { undoable: false });
    ctxOf.setConfig({ kept: 2 }, { undoable: false });
    expect((ed.getJSON().content![0] as any).attrs.config).toEqual({ size: 'small', kept: 2 });
    ed.commands.undo();
    // The typing went; what the block kept did not.
    expect(ed.getText()).not.toContain('hello');
    expect((ed.getJSON().content![0] as any).attrs.config).toEqual({ size: 'small', kept: 2 });
  });

  it('with the tool turned off, the page keeps the block and says which tool it needs; on again, it is back', () => {
    const { reg, calls } = fakeBlock();
    const ed = mount([acmeNode, { type: 'paragraph', content: [{ type: 'text', text: 'after' }] }]);
    const dom = ed.view.dom;
    expect(dom.querySelector('.canvas-toolblock__note')?.textContent).toBe(missingToolNote('Acme'));
    expect(dom.querySelector<HTMLElement>('.canvas-toolblock__panel > button')!.hidden).toBe(true);

    const d = bridge().registerBlock(reg); // the tool is turned on
    expect(calls.render - calls.dispose).toBe(1);
    expect(dom.querySelector('.canvas-toolblock__body')?.textContent).toBe('size=small');

    d.dispose(); // and off again
    expect(calls.render - calls.dispose).toBe(0);
    expect(dom.querySelector('.canvas-toolblock__note')?.textContent).toContain('Acme, which is turned off');
    expect(ed.getJSON().content![0]).toMatchObject(acmeNode); // nothing lost
  });

  it('a block that fails to draw says so instead of breaking the page', () => {
    bridge().registerBlock(fakeBlock({ render: () => { throw new Error('boom'); } }).reg);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ed = mount([acmeNode]);
    expect(ed.view.dom.querySelector('.canvas-toolblock__note')?.textContent).toBe('Acme could not show this block.');
    spy.mockRestore();
  });

  it('Markdown export and import keep it whole; readers see the tool\'s words, or which tool it needs', () => {
    const doc = { type: 'doc', content: [acmeNode] };
    const back = markdownToTiptapJson(tiptapJsonToMarkdown(doc)) as any;
    expect(back.content[0]).toMatchObject(acmeNode);
    expect(tiptapJsonToMarkdown(doc, undefined, { forReading: true })).toContain('[Block from Acme]');
    bridge().registerBlock(fakeBlock().reg);
    expect(tiptapJsonToMarkdown(doc, undefined, { forReading: true })).toContain('[Acme list: small]');
  });

  it('copy and paste carries the block and its settings', () => {
    const ed = mount([acmeNode]);
    const html = ed.getHTML();
    const ed2 = mount([{ type: 'paragraph' }]);
    ed2.commands.setContent(html);
    expect(ed2.getJSON().content![0]).toMatchObject(acmeNode);
  });
});

// ── A fake canvas frame for drawing a tool's block alone ──
function frame(config: Record<string, unknown>) {
  const body = document.createElement('div');
  const state = { title: '', actions: [] as string[], note: '' };
  const ctx = {
    config, editable: true, setConfig: vi.fn(),
    setTitle: (t: string) => { state.title = t; },
    setActions: (a: readonly { label: string }[]) => { state.actions = a.map((x) => x.label); },
    showNote: (t: string) => { state.note = t; body.textContent = t; },
  };
  return { body, ctx, state };
}

describe('Agenda (the Planner\'s block)', () => {
  it('lists today, ticks a task done in the planner, and redraws when the planner changes', async () => {
    const sod = startOfDay(Date.now());
    let tasks: AgendaTaskLike[] = [task('Write report', sod + 23 * HOUR)];
    const listeners = new Set<() => void>();
    const data = {
      listEvents: vi.fn(async () => [ev('Standup', sod + 1, sod + 2)]),
      listTasks: vi.fn(async (q: { dueTo?: number }) => tasks.filter((t) => t.dueAt !== null && t.dueAt <= (q.dueTo ?? Infinity) && t.dueAt >= sod)),
      updateTask: vi.fn(async (id: string, patch: { status?: string }) => { tasks = tasks.map((t) => (t.id === id ? { ...t, status: patch.status! } : t)); }),
      onDidChange: (fn: () => void) => { listeners.add(fn); return { dispose: () => { listeners.delete(fn); } }; },
    };
    const open = vi.fn();
    const reg = agendaBlock(data, open);
    expect(reg.typeId).toBe('parallx.planner.agenda');
    const { body, ctx, state } = frame({ range: 'today', show: 'all' });
    const handle = reg.render(body, ctx)!;
    await settle();
    expect(state.title).toBe('Today');
    expect(state.actions).toEqual(['Open Planner']);
    expect([...body.querySelectorAll('.planner-agenda__name')].map((n) => n.textContent)).toEqual(['Standup', 'Write report']);

    const box = body.querySelector<HTMLInputElement>('.planner-agenda__check')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await settle();
    expect(data.updateTask).toHaveBeenCalledWith('Write report', expect.objectContaining({ status: 'done' }));

    for (const l of listeners) l();
    await settle(300);
    expect(body.querySelector('.planner-agenda__item--done .planner-agenda__name')?.textContent).toBe('Write report');
    body.querySelector<HTMLButtonElement>('.planner-agenda__name')!.click();
    expect(open).toHaveBeenCalled();

    handle.update!({ range: 'tomorrow', show: 'all' });
    await settle();
    expect(state.title).toBe('Tomorrow');
    handle.dispose!();
    expect(listeners.size).toBe(0);
    expect(reg.readable!({ range: 'week' })).toBe('[Agenda: Next 7 days]');
  });
});

describe('Practice Problems (Worksheets\' block)', () => {
  it('lists problems with their state, opens one, and follows Worksheets changes', async () => {
    let items: EmbedItemLike[] = [
      item(3, { title: 'Mack reserve', paper: 'mack1994', attemptState: 'hard', starred: true }),
      item(2, { title: 'Clark LDF', attemptState: 'medium' }),
    ];
    const listeners = new Set<() => void>();
    const openProblem = vi.fn();
    const reg = practiceBlock({
      listItems: async () => items,
      onDidChange: (fn) => { listeners.add(fn); return { dispose: () => { listeners.delete(fn); } }; },
      openProblem, openBank: vi.fn(),
    });
    expect(reg.typeId).toBe('parallx.worksheet.practice');
    const { body, ctx, state } = frame({ show: 'needsWork', paper: '', tag: '', limit: 5 });
    const handle = reg.render(body, ctx)!;
    await settle();
    expect(state.title).toBe('Needs work');
    const rows = [...body.querySelectorAll<HTMLButtonElement>('.ws-practice__row')];
    expect(rows.map((r) => r.querySelector('.ws-practice__name')?.textContent)).toEqual(['★ Mack reserve', 'Clark LDF']);
    expect(rows[0].querySelector('.ws-practice__state--hard')?.textContent).toBe('Hard');
    rows[1].click();
    expect(openProblem).toHaveBeenCalledWith(2, 'Clark LDF');

    const paperOptions = reg.settings!.fields.paper.options;
    if (typeof paperOptions !== 'function') throw new Error('paper options are read when the menu opens');
    expect((await paperOptions()).map((o) => o.label)).toEqual(['Any paper', 'Clark', 'Mack (1994)']);

    items = [];
    for (const l of listeners) l();
    await settle(450);
    expect(state.note).toBe('Nothing needs work here. Well done.');
    handle.dispose!();
    expect(listeners.size).toBe(0);
  });
});
