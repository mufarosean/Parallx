// @vitest-environment jsdom
// studyDoors.test.ts — a paper's doors into the other tools (piece 4 of the
// Study rebuild), through the generated main.js against SQLite with every
// migration.
//
// What is held here: a tool's door says the tool's own figure when it gives
// one and lists what the tool saved for the paper (not what is finished);
// a door opens the tool's own view of the paper's items first, then
// something new on them, and a saved thing where it was left; a group tied
// by hand ("Tie to This Paper…", st_paper_ties) is the paper's, a tie wins
// over the names, and Undo takes it back; a task of the tool's kind finds a
// tied group; a tool that goes takes its door at once. Study names no tool:
// every provider here is a stand-in.

import { describe, it, expect, afterEach } from 'vitest';
import { studyHarness, type Study } from './fixtures/studyDoor';

const NAMES = [
  '__testables', 'stCreateSubjectRecord', 'stSubjectsReset', 'stPapersAdd', 'stRecPapers', 'stRecPaper', '_stProgressProviders',
  'stPaperGroups', 'stPaperDoors', 'stPaperCardData', 'stPaperOpen', 'stWorkHolders', 'stHomeUnitsOf',
  'stTiesLoad', 'stRecTies', 'stPapersTie', 'stPapersTieChoices', 'stHomeRows', 'stHomeStartKind', 'stTaskRows',
];
let live: Study | null = null;
afterEach(() => { live?.stSubjectsReset(); live?._stProgressProviders.clear(); live = null; });

/** A stand-in tool: its groups, its figure, what it saved, and every openWork it was asked. */
function tool(id: string, displayName: string, groups: any[], { figure = null as null | ((g: readonly string[]) => string), saved = null as null | ((g: readonly string[]) => any[]), takes = ['items'], newLabel = '', savedLabel = '' } = {}) {
  const asked: any[] = [];
  const provider: any = {
    id, displayName, toolId: `x.${id}`, words: {}, groups: async () => groups, onDidChange: () => ({ dispose() {} }),
    openWork: async (w: any) => { asked.push(w); return takes.includes(w.what); },
  };
  if (figure) provider.figure = async (g: readonly string[]) => figure(g);
  if (saved) provider.saved = async (g: readonly string[]) => saved(g);
  if (newLabel) provider.newLabel = newLabel;
  if (savedLabel) provider.savedLabel = savedLabel;
  return { provider, asked, groups };
}

async function harness() {
  const h = studyHarness(NAMES);
  live = h.S;
  const toasts: any[] = [];
  let pick: (items: any[]) => any = () => undefined;
  const picked: any[][] = [];
  h.api.ui = { showUndoToast: (o: any) => { toasts.push(o); return { dispose() {} }; }, createBlock: () => ({}) };
  h.api.window = { showInformationMessage: async () => undefined, showInputBox: async () => undefined, showQuickPick: async (items: any[]) => { picked.push(items); return pick(items); } };
  h.api.commands = { executeCommand: async () => undefined };
  const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
  const mack = await h.S.stPapersAdd(s.id, 'Mack (1994)');
  const goldfarb = await h.S.stPapersAdd(s.id, 'Goldfarb (2010)');
  const put = (...tools: any[]) => { for (const t of tools) h.S._stProgressProviders.set(t.provider.id, { provider: t.provider, groups: t.groups, counted: new Map(), asking: new Set(), failed: false, sub: { dispose() {} }, seq: 1, timer: 0 }); };
  return { ...h, s, mack, goldfarb, toasts, picked, put, setPick: (fn: (items: any[]) => any) => { pick = fn; } };
}

const CARDS = [
  { group: 'tag:mack (1994)', label: 'Mack (1994)', total: 4, good: 1, middling: 0, poor: 0 },
  { group: 'tag:valuation basics', label: 'Valuation Basics', total: 2, good: 0, middling: 0, poor: 0 },
  { group: 'deck:1', label: 'Exam 7 Cards', total: 9, good: 2, middling: 1, poor: 0 },
];

describe('a tool\'s door on a paper', () => {
  it('says the tool\'s own figure, and lists what the tool saved for the paper and left open', () => {
    const paper = { id: 1, subjectId: 1, name: 'Mack (1994)', alsoCalled: '', notesPageId: '' };
    const p = { id: 'ws', name: 'Problems', canOpen: true, groups: [{ group: 'mack1994', label: 'Mack (1994)', total: 4 }], figure: '0 of 4 rated', saved: [{ id: 'q1', label: 'Chain Ladder Drill', done: false }, { id: 'q2', label: 'Old Drill', done: true }] };
    const S = studyHarness(NAMES).S;
    const d = S.stPaperDoors(paper, [], [p]);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ door: 'tool', label: 'Problems', figure: '0 of 4 rated', figureLabel: '0 of 4 rated', saved: [{ id: 'q1', label: 'Chain Ladder Drill' }] });
    // Without the tool's words, Study's own count, and nothing saved.
    const plain = S.stPaperDoors(paper, [], [{ ...p, figure: '', saved: [] }]);
    expect(plain[0].figure).toBe('0 of 4');
    expect(plain[0].saved).toBeUndefined();
  });

  it('is read from the tool for the paper\'s groups only: its figure and its saved things', async () => {
    const h = await harness();
    const seen: string[][] = [];
    const cards = tool('fc', 'Cards', CARDS, { figure: (g) => { seen.push([...g]); return '2 due · 1 new of 4'; }, saved: () => [{ id: 's1', label: 'Mack Set', done: false }] });
    h.put(cards);
    const data = await h.S.stPaperCardData(h.mack);
    const door = data.doors.find((d: any) => d.door === 'tool');
    expect(door).toMatchObject({ label: 'Cards', figure: '2 due · 1 new of 4', saved: [{ id: 's1', label: 'Mack Set' }] });
    expect(seen).toEqual([['tag:mack (1994)']]);
    // Goldfarb holds none of the tool's work by name: no door, and the tool is not asked.
    expect((await h.S.stPaperCardData(h.goldfarb)).doors.filter((d: any) => d.door === 'tool')).toEqual([]);
    expect(seen).toHaveLength(1);
  });

  it('opens the tool\'s own view of the paper\'s items first, else something new on them; a saved thing where it was left', async () => {
    const h = await harness();
    const cards = tool('fc', 'Cards', CARDS, { takes: ['items'] });
    const quizzes = tool('ws', 'Problems', [{ group: 'mack1994', label: 'Mack (1994)', total: 4 }], { takes: ['new', 'saved'] });
    h.put(cards, quizzes);
    expect(await h.S.stPaperOpen(h.mack, 'tool', 'fc')).toBe(true);
    expect(cards.asked).toEqual([{ what: 'items', groups: ['tag:mack (1994)'], title: 'Mack (1994)' }]);
    expect(await h.S.stPaperOpen(h.mack, 'tool', 'ws')).toBe(true);
    expect(quizzes.asked.map((w: any) => [w.what, w.groups])).toEqual([['items', ['mack1994']], ['new', ['mack1994']]]);
    expect(await h.S.stPaperOpen(h.mack, 'saved', 'ws', 'q7')).toBe(true);
    expect(quizzes.asked.at(-1)).toEqual({ what: 'saved', id: 'q7', groups: ['mack1994'], title: 'Mack (1994)' });
    // The tool gone: nothing to open, and its door gone with it.
    h.S._stProgressProviders.delete('ws');
    expect(await h.S.stPaperOpen(h.mack, 'saved', 'ws', 'q7')).toBe(false);
    expect((await h.S.stPaperCardData(h.mack)).doors.map((d: any) => d.label)).toEqual(['Cards']);
  });
});

describe('a door carries on what was left open', () => {
  const QUIZ_GROUPS = [{ group: 'mack1994', label: 'Mack (1994)', total: 4 }];

  it('pressed, goes on with the tool\'s open quiz on the paper and starts a new one only when there is none; New Quiz starts one', async () => {
    const h = await harness();
    let open = [{ id: 'q9', label: 'Mack (1994)', detail: '2 of 4', done: false }, { id: 'q8', label: 'Mack (1994)', detail: '1 of 4', done: false }];
    const ws = tool('ws', 'Problems', QUIZ_GROUPS, { takes: ['new', 'saved'], saved: () => open, newLabel: 'New Quiz' });
    h.put(ws);
    expect(await h.S.stPaperOpen(h.mack, 'tool', 'ws')).toBe(true);
    expect(ws.asked.map((w: any) => [w.what, w.id ?? null])).toEqual([['items', null], ['saved', 'q9']]);
    // Explicitly: a new one, whatever is open.
    expect(await h.S.stPaperOpen(h.mack, 'new', 'ws')).toBe(true);
    expect(ws.asked.at(-1)).toEqual({ what: 'new', groups: ['mack1994'], title: 'Mack (1994)' });
    // Nothing left open: the door starts a new one.
    open = [{ id: 'q7', label: 'Old', detail: '4 of 4', done: true }] as any;
    ws.asked.length = 0;
    expect(await h.S.stPaperOpen(h.mack, 'tool', 'ws')).toBe(true);
    expect(ws.asked.map((w: any) => w.what)).toEqual(['items', 'new']);
  });

  it('lists each quiz left open, telling them apart, with New Quiz for its menu whether one is open or not', async () => {
    const h = await harness();
    const ws = tool('ws', 'Problems', QUIZ_GROUPS, { takes: ['new', 'saved'], newLabel: 'New Quiz', savedLabel: 'Quiz', saved: () => [
      { id: 'a', label: 'Mack (1994)', detail: '2 of 4, started 1 Dec, 09:00', done: false },
      { id: 'b', label: 'Mack (1994)', detail: '1 of 4, started 3 Dec, 10:00', done: false },
    ] });
    h.put(ws);
    const door = (await h.S.stPaperCardData(h.mack)).doors.find((d: any) => d.door === 'tool');
    expect(door.saved.map((x: any) => [x.label, x.detail])).toEqual([['Mack (1994)', '2 of 4, started 1 Dec, 09:00'], ['Mack (1994)', '1 of 4, started 3 Dec, 10:00']]);
    expect(door.savedLabel).toBe('Quiz');
    expect(door.make).toBe('New Quiz');
    const none = tool('ws', 'Problems', QUIZ_GROUPS, { takes: ['new'], newLabel: 'New Quiz', saved: () => [] });
    h.put(none);
    expect((await h.S.stPaperCardData(h.mack)).doors.find((d: any) => d.door === 'tool').make).toBe('New Quiz');
  });

  it('is named with commas where the tool\'s figure has a middle dot; the figure shows as the tool wrote it', () => {
    const paper = { id: 1, subjectId: 1, name: 'Mack (1994)', alsoCalled: '', notesPageId: '' };
    const S = studyHarness(NAMES).S;
    const d = S.stPaperDoors(paper, [], [{ id: 'fc', name: 'Cards', canOpen: true, groups: [{ group: 'tag:mack (1994)', label: 'Mack (1994)', total: 4 }], figure: '2 due · 1 new of 4', saved: [] }]);
    expect(d[0]).toMatchObject({ figure: '2 due · 1 new of 4', figureLabel: '2 due, 1 new of 4' });
  });
});

describe('Tie to This Paper…', () => {
  it('ties a group that names no paper, picked from what the tools hold, and the paper gets its door', async () => {
    const h = await harness();
    h.put(tool('fc', 'Cards', CARDS, { figure: (g) => `${g.length} groups` }));
    h.setPick((items) => items.find((i) => i.label === 'Valuation Basics'));
    expect(await h.S.stPapersTie(h.goldfarb)).toBe(true);
    // What was offered: the groups on no paper first; Mack's own tag is on Mack.
    const offered = h.picked[0].map((i: any) => [i.label, i.description]);
    // Each with how much it holds in the tool's own words (here the stand-in's figure of one group).
    expect(offered).toEqual([['Valuation Basics', 'Cards, 1 groups, on no paper'], ['Exam 7 Cards', 'Cards, 1 groups, on no paper'], ['Mack (1994)', 'Cards, 1 groups, now on Mack (1994)']]);
    expect(h.all('SELECT paper_id, provider_id, grp, by_user FROM st_paper_ties')).toEqual([{ paper_id: h.goldfarb, provider_id: 'fc', grp: 'tag:valuation basics', by_user: 1 }]);
    const door = (await h.S.stPaperCardData(h.goldfarb)).doors.find((d: any) => d.door === 'tool');
    expect(door).toMatchObject({ label: 'Cards', figure: '1 groups' });
    // Undo takes the tie back.
    expect(h.toasts.at(-1).message).toBe('Valuation Basics tied to Goldfarb (2010)');
    await h.toasts.at(-1).undo();
    expect(h.all('SELECT * FROM st_paper_ties')).toEqual([]);
    expect((await h.S.stPaperCardData(h.goldfarb)).doors.filter((d: any) => d.door === 'tool')).toEqual([]);
  });

  it('says how much each group holds in the tool\'s own words, else how many in all', async () => {
    const h = await harness();
    h.put(tool('ws', 'Problems', [{ group: 'misc', label: 'Misc', total: 12 }], { figure: (g) => (g[0] === 'misc' ? '0 of 12 rated' : '') }));
    h.put(tool('rc', 'Recipes', [{ group: 'other', label: 'Other', total: 3 }]));
    h.setPick(() => undefined);
    expect(await h.S.stPapersTie(h.goldfarb)).toBe(false);
    expect(h.picked[0].map((i: any) => [i.label, i.description])).toEqual([['Misc', 'Problems, 0 of 12 rated, on no paper'], ['Other', 'Recipes, 3 in all, on no paper']]);
  });

  it('wins over the names: a group tied to another paper is that paper\'s only, and untied it goes back', async () => {
    const h = await harness();
    h.put(tool('fc', 'Cards', CARDS));
    expect(await h.S.stPapersTie(h.goldfarb, { providerId: 'fc', groupKey: 'tag:mack (1994)' })).toBe(true);
    const ties = await h.S.stTiesLoad();
    const mack = await h.S.stRecPaper(h.mack);
    const goldfarb = await h.S.stRecPaper(h.goldfarb);
    expect(h.S.stPaperGroups(mack, CARDS, 'fc', ties)).toEqual([]);
    expect(h.S.stPaperGroups(goldfarb, CARDS, 'fc', ties).map((g: any) => g.group)).toEqual(['tag:mack (1994)']);
    // Another tool's group of the same key is not touched by the tie.
    expect(h.S.stPaperGroups(mack, CARDS, 'other', ties).map((g: any) => g.group)).toEqual(['tag:mack (1994)']);
    // Offered again on Goldfarb as tied there: chosen, it is untied.
    const choices = h.S.stPapersTieChoices(goldfarb, await h.S.stRecPapers(h.s.id));
    expect(choices.find((c: any) => c.groupKey === 'tag:mack (1994)')).toMatchObject({ tied: true });
    h.setPick((items) => items.find((i) => i.label === 'Untie Mack (1994)'));
    expect(await h.S.stPapersTie(h.goldfarb)).toBe(true);
    expect(h.all('SELECT * FROM st_paper_ties')).toEqual([]);
    expect(h.S.stPaperGroups(mack, CARDS, 'fc', await h.S.stTiesLoad()).map((g: any) => g.group)).toEqual(['tag:mack (1994)']);
  });

  it('is found by a plan\'s task of the tool\'s kind: a tied group is the paper\'s work', async () => {
    const h = await harness();
    const cards = tool('fc', 'Cards', CARDS);
    cards.provider.workKinds = ['cards'];
    h.put(cards);
    const papers = await h.S.stRecPapers(h.s.id);
    const units = h.S.stHomeUnitsOf({ kind: 'cards', paperId: h.goldfarb, title: 'Cards of Goldfarb (2010)' }, papers);
    const providers = [...h.S._stProgressProviders.values()];
    expect(h.S.stWorkHolders('cards', units, providers)).toEqual([]);
    await h.S.stPapersTie(h.goldfarb, { providerId: 'fc', groupKey: 'tag:valuation basics' });
    expect(h.S.stWorkHolders('cards', units, providers).map((x: any) => x.groups)).toEqual([['tag:valuation basics']]);
  });
});

describe('Start on a day\'s tasks', () => {
  it('is on every task not ticked whose work opens, the next one\'s the main one: the day\'s cards after its reading start where they are', () => {
    const S = studyHarness(NAMES).S;
    const task = (id: number, done = false) => ({ id, title: `T${id}`, kind: 'cards', ord: id, minutes: 20, done, doneAt: done ? 1 : 0 });
    const rows = S.stHomeRows([task(1, true), task(2), task(3)]);
    expect(rows.map((r: any) => S.stHomeStartKind(r, true))).toEqual(['', 'primary', 'secondary']);
    expect(rows.map((r: any) => S.stHomeStartKind(r, false))).toEqual(['', '', '']);
  });

  it('comes on a task that is not the next one once the bank has its problems, without the view being made again', () => {
    const h = studyHarness(NAMES);
    const mk = (parent: any, tag: string, o: any = {}) => { const e = document.createElement(tag); if (o.className) e.className = o.className; if (o.text != null) e.textContent = o.text; for (const [k, v] of Object.entries(o.attrs || {})) e.setAttribute(k, String(v)); if (parent) parent.appendChild(e); return e; };
    h.api.ui = {
      createBlock: (p: any, tag: string, o: any) => mk(p, tag, o),
      createButton: (p: any, o: any) => { const b = mk(p, 'button', { text: o.label }); b.id = o.id; return b; },
      createIconButton: (p: any, o: any) => { const b = mk(p, 'button'); b.id = o.id; return b; },
      createRecord: (p: any, o: any) => { const b = mk(p, 'button'); b.id = o.id; return b; },
      makeReorderable: () => ({ refresh() {}, dispose() {} }), onDragPress: () => ({ dispose() {} }),
    };
    h.api.commands = { executeCommand: async () => undefined };
    const card = document.createElement('div'); document.body.appendChild(card);
    const list = mk(card, 'div'); const formHost = mk(card, 'div');
    let toolOn = false;
    const tasks = [
      { id: 1, title: 'Read Mack', kind: 'read', ord: 1, date: '2026-12-07', minutesPlanned: 30, done: false },
      { id: 2, title: 'Problems on Mack', kind: 'problems', ord: 2, date: '2026-12-07', minutesPlanned: 30, done: false },
    ];
    const rows = h.S.stTaskRows({ add() {}, disposed: () => false }, { pane: card, card, list, formHost, drops: card,
      state: () => ({ plan: {}, papers: [], today: '2026-12-07', shown: '2026-12-07', tasks, has: () => ({ guide: true, notes: false, tool: false, quiz: toolOn, exam: false }) }),
      say() {}, redraw() {}, later() {} });
    const starts = () => [...list.querySelectorAll('button')].filter((b) => b.textContent === 'Start').length;
    rows.draw();
    expect(starts()).toBe(1);
    toolOn = true; rows.draw();
    expect(starts()).toBe(2);
    toolOn = false; rows.draw();
    expect(starts()).toBe(1);
    card.remove();
  });
});
