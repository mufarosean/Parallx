// His report (2026-12-29): the AI edits the blocks it means to and clears out
// the others, then says it has finished. Every test here is one way that happened.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createReadPageTool } from '../../src/built-in/canvas/ai/pageTools';
import { createEditPageTool } from '../../src/built-in/canvas/ai/editPageTool';
import { decodeCanvasContent, encodeCanvasContentFromDoc } from '../../src/built-in/canvas/contentSchema';
import { _resetResourceRegistryForTest } from '../../src/services/toolResourceRegistry';

const token = () => ({ isCancellationRequested: false, onCancellationRequested: vi.fn(() => ({ dispose: vi.fn() })) }) as any;
const p = (id: string | null, text: string) => ({ type: 'paragraph', attrs: id ? { id } : {}, content: text ? [{ type: 'text', text }] : [] });
const row = (text: string) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const body = () => [
  { type: 'heading', attrs: { id: 'h', level: 1 }, content: [{ type: 'text', text: 'Trip' }] },
  p('a', 'Fly on Friday'),
  { type: 'bulletList', attrs: { id: 'l' }, content: ['Passport', 'Tickets', 'Charger', 'Coat'].map(row) },
  p('b', 'Hotel is booked'),
  p('c', 'Back on Monday'),
];

let rows: any[], tool: ReturnType<typeof createEditPageTool>, db: any;
const edit = (args: Record<string, unknown>) => tool.handler({ pageId: 'P', ...args }, token());
const blocks = () => (decodeCanvasContent(rows[0].content).doc as any).content as any[];
const ids = () => blocks().map((b) => b.attrs?.id);
const text = () => JSON.stringify(blocks());

beforeEach(() => {
  _resetResourceRegistryForTest();
  rows = [{ id: 'P', title: 'Trip', content: encodeCanvasContentFromDoc({ type: 'doc', content: body() } as any).storedContent, icon: null, is_archived: 0, created_at: '2026-12-29 00:00:00', updated_at: '2026-12-29 00:00:00', revision: 1 }];
  db = {
    isOpen: true,
    async get(sql: string, params: unknown[] = []) { return /FROM pages WHERE id = \?/.test(sql) ? rows.find((r) => r.id === params[0]) : undefined; },
    async all() { return []; },
    async run(sql: string, params: unknown[] = []) { if (/UPDATE pages SET content/.test(sql)) { rows[0].content = params[0]; rows[0].revision += 1; } return { changes: 1 }; },
  };
  tool = createEditPageTool(db);
});

describe('canvas_edit_page keeps what it was not told to change', () => {
  it('one block sent: the others stay, and the answer says so', async () => {
    const r = await edit({ markdown: '<!-- block:b -->\nHotel is paid' });
    expect(r.isError).toBeFalsy();
    expect(ids()).toEqual(['h', 'a', 'l', 'b', 'c']);
    expect(text()).toContain('Hotel is paid');
    expect(r.content).toContain('1 changed, 0 added, 0 removed, 4 left as they were');
    expect(r.content).toContain('Text no longer in it: "Hotel is booked"');
  });

  it('text with no block id is refused, with the blocks and their ids to choose from', async () => {
    const r = await edit({ markdown: '# Trip\n\nHotel is paid' });
    expect(r.isError).toBeFalsy(); // "Trip" is the page's own heading: the new line goes after it
    expect(ids().slice(0, 1).concat(ids().slice(2))).toEqual(['h', 'a', 'l', 'b', 'c']);
    const none = await edit({ markdown: 'Something new' });
    expect(none.isError).toBe(true);
    expect(none.content).toContain('b: paragraph "Hotel is booked"');
  });

  it('mode replace with part of the page is refused and names what would go', async () => {
    const r = await edit({ mode: 'replace', markdown: '<!-- block:h -->\n# Trip\n\n<!-- block:b -->\nHotel is paid' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('would delete 3 of the page\'s 5 blocks');
    expect(r.content).toContain('c: paragraph "Back on Monday"');
    expect(rows[0].revision).toBe(1);
  });

  it('a list sent back with only the changed row is refused: a list is one block', async () => {
    const r = await edit({ markdown: '<!-- block:l -->\n- Passport (renewed)' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('3 lines fewer');
    expect(r.content).toContain('- Coat');
    expect(rows[0].revision).toBe(1);
    expect((await edit({ mode: 'replace', markdown: '# Trip\n\nFly on Friday\n\n<!-- block:l -->\n- Passport\n\nHotel is booked\n\nBack on Monday' })).isError).toBe(true);
    const meant = await edit({ markdown: '<!-- block:l -->\n- Passport', shortenBlockIds: ['l'] });
    expect(meant.isError).toBeFalsy();
    expect(meant.content).toContain('"Tickets", "Charger", "Coat"');
  });

  it('one row taken out of a list is written, and the answer names it', async () => {
    const r = await edit({ markdown: '<!-- block:l -->\n- Passport\n- Tickets\n- Coat' });
    expect(r.isError).toBeFalsy();
    expect(r.content).toContain('Text no longer in it: "Charger"');
  });

  it.each(['…', '... (rest unchanged)', '[rest of the page unchanged]', 'Rest of content remains the same', '(existing content here)', 'Fly on\n[... truncated]'])('a stand-in for content is not written: %s', async (words) => {
    const r = await edit({ markdown: `<!-- block:b -->\nHotel is paid\n\n${words}` });
    expect(r.isError).toBe(true);
    expect(rows[0].revision).toBe(1);
  });

  it.each(['...and then we slept, all the way home, past the last of the lights on the coast', 'The rest was easy', 'Existing plans changed twice', 'Remaining budget: 40', '...and then he left.', 'Other people were here.', 'The rest is history'])('ordinary text is not taken for a stand-in: %s', async (words) => {
    expect((await edit({ markdown: `<!-- block:b -->\n${words}` })).isError).toBeFalsy();
  });

  it('new text lands after the block above it; the next block sent as context is not doubled', async () => {
    await edit({ markdown: '<!-- block:b -->\nHotel is booked\n\nBack on Monday\n\nTaxi at six' });
    expect(blocks().map((b) => b.content?.[0]?.text ?? b.type)).toEqual(['Trip', 'Fly on Friday', 'bulletList', 'Hotel is booked', 'Back on Monday', 'Taxi at six']);
    expect(ids().every((i: unknown) => typeof i === 'string')).toBe(true);
  });

  it('a block goes when it is named, and the answer lists it', async () => {
    const r = await edit({ removeBlockIds: ['c'] });
    expect(ids()).toEqual(['h', 'a', 'l', 'b']);
    expect(r.content).toMatch(/REMOVED:\n- c: paragraph "Back on Monday"/);
  });

  it('an id the page does not have, an unknown mode and "all" outside replace change nothing', async () => {
    for (const args of [{ markdown: '<!-- block:zz -->\nx' }, { removeBlockIds: ['zz'] }, { markdown: 'x', mode: 'rewrite' }, { markdown: 'x', removeBlockIds: ['all'] }, { markdown: '' }]) {
      const r = await edit(args);
      expect(r.isError, JSON.stringify(args)).toBe(true);
    }
    expect(rows[0].revision).toBe(1);
  });

  it('reordering takes the whole page in replace; in update blocks keep their places', async () => {
    const md = (await createReadPageTool(db).handler({ pageId: 'P' }, token())).content.split('\n\n').filter((s: string) => s.includes('block:'));
    const swapped = [md[0], md[1], md[2], md[4], md[3]].join('\n\n');
    const stayed = await edit({ markdown: swapped });
    expect(ids()).toEqual(['h', 'a', 'l', 'b', 'c']);
    expect(stayed.content).toContain('kept their places');
    await edit({ markdown: swapped, mode: 'replace' });
    expect(ids()).toEqual(['h', 'a', 'l', 'c', 'b']);
  });

  it('a whole-page proposal a person accepted goes through as it is', async () => {
    tool = createEditPageTool(db, undefined, undefined, undefined, { acceptedWhole: true });
    expect((await edit({ mode: 'replace', markdown: 'Only this' })).isError).toBeFalsy();
    expect(blocks()).toHaveLength(1);
  });

  it('an empty page takes text without ids', async () => {
    rows[0].content = encodeCanvasContentFromDoc({ type: 'doc', content: [p('e', '')] } as any).storedContent;
    expect((await edit({ markdown: 'First\n\nSecond' })).isError).toBeFalsy();
    expect(blocks()).toHaveLength(2);
  });
});

describe('canvas_edit_block keeps the rest of the block and of the page', () => {
  const block = async (args: Record<string, unknown>) => (await import('../../src/built-in/canvas/ai/blockTools')).createEditBlockTool(db).handler({ pageId: 'P', blockId: 'l', ...args }, token());
  it.each([
    ['only the changed row', '- Passport (renewed)', /3 lines fewer/],
    ['nothing', '', /is empty/],
    ['the block and its neighbour', '<!-- block:l -->\n- Passport\n- Tickets\n- Charger\n- Coat\n\n<!-- block:b -->\nHotel is booked', /would double them/],
    ['a stand-in', '- Passport\n- Tickets\n- Charger\n- ... (rest unchanged)', /stands in for content/],
  ])('refuses %s', async (_what, newContent, why) => {
    const r = await block({ newContent });
    expect(r.isError).toBe(true);
    expect(r.content).toMatch(why);
    expect(rows[0].revision).toBe(1);
  });
  it('the whole list with one row changed is written; fewer rows need `shorten`', async () => {
    expect((await block({ newContent: '- Passport (renewed)\n- Tickets\n- Charger\n- Coat' })).isError).toBeFalsy();
    expect(ids()).toEqual(['h', 'a', 'l', 'b', 'c']);
    expect((await block({ newContent: '- Passport', shorten: true })).content).toContain('"Tickets"');
  });
  it('an insert repeated with the same key adds nothing', async () => {
    const { createInsertBlockAfterTool } = await import('../../src/built-in/canvas/ai/blockTools');
    const call = () => createInsertBlockAfterTool(db).handler({ pageId: 'P', anchorBlockId: 'a', content: 'Taxi', idempotencyKey: 'k1' }, token());
    await call();
    expect((await call()).content).toContain('Already inserted');
    expect(blocks()).toHaveLength(6);
  });
});

describe('a loss that a line count alone would miss', () => {
  it('a long paragraph cut to one sentence is refused unless it is meant', async () => {
    const long = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} says something about the trip.`).join(' ');
    rows[0].content = encodeCanvasContentFromDoc({ type: 'doc', content: [p('a', long), p('b', 'Next')] } as any).storedContent;
    const short = await edit({ markdown: '<!-- block:a -->\nThe date is May 4.' });
    expect(short.isError).toBe(true);
    expect(short.content).toContain('most of its text would be lost');
    expect((await edit({ markdown: '<!-- block:a -->\nThe date is May 4.', shortenBlockIds: ['a'] })).isError).toBeFalsy();
  });
  it('a list sent as one row and loose lines is refused', async () => {
    const r = await edit({ markdown: '<!-- block:l -->\n- Passport\n\nOne\n\nTwo\n\nThree' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('3 lines fewer');
  });
});

describe('where unmarked blocks go', () => {
  const doc = (...content: any[]) => { rows[0].content = encodeCanvasContentFromDoc({ type: 'doc', content } as any).storedContent; };
  const list = (id: string, ...items: string[]) => ({ type: 'bulletList', attrs: { id }, content: items.map(row) });
  const lines = () => blocks().map((b) => (b.type === 'bulletList' ? b.content.map((x: any) => x.content[0].content[0].text).join('+') : b.type === 'horizontalRule' ? '---' : b.content?.[0]?.text ?? ''));
  it('a heading that repeats one above starts a new part; what follows it stays with it', async () => {
    doc(p('w1', 'Week 1'), p('t1', 'Tasks'), list('l1', 'Run', 'Swim'), p('z', 'Notes'));
    const r = await edit({ markdown: '<!-- block:l1 -->\n- Run\n- Swim\n\nWeek 2\n\nTasks\n\n- Bike\n- Row' });
    expect(lines()).toEqual(['Week 1', 'Tasks', 'Run+Swim', 'Week 2', 'Tasks', 'Bike+Row', 'Notes']);
    expect(r.content).toContain('has this text twice');
  });
  it('a divider and a block without an id, sent as context, are not added again', async () => {
    doc(p('a', 'A'), { type: 'horizontalRule', attrs: { id: 'hr' } }, p(null, 'Mid'), p('b', 'B'));
    await edit({ markdown: '<!-- block:a -->\nA2\n\n---\n\nMid\n\n<!-- block:b -->\nB2' });
    expect(lines()).toEqual(['A2', '---', 'Mid', 'B2']);
  });
});
