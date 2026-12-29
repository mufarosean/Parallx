// What counts as the user's edit, what a page's emptiness means, and how long a page is.
import { describe, it, expect, vi } from 'vitest';
import { encodeCanvasContentFromDoc } from '../../src/built-in/canvas/contentSchema';
import { editChangeText, pageEditChange } from '../../src/built-in/canvas/pageEditChange';
import { wouldBlank } from '../../src/built-in/canvas/blankGuard';
import { registerPageEditJournal } from '../../src/built-in/canvas/pageEditSignals';
import { readingText } from '../../src/built-in/canvas/pageReading';
import { countProse, countsForModel } from '../../src/built-in/canvas/pageCounts';

const p = (text: string, attrs: Record<string, unknown> = {}) => ({ type: 'paragraph', attrs, content: text ? [{ type: 'text', text }] : [] });
const stored = (...content: unknown[]) => encodeCanvasContentFromDoc({ type: 'doc', content } as never).storedContent;

describe('pageEditChange', () => {
  it('ids filled in, empty attributes and a trailing blank line are not an edit', () => {
    expect(pageEditChange(stored(p('One')), stored(p('One', { id: 'a', textAlign: null }), p('')))).toBeNull();
  });
  it('a renamed page following into its card is not an edit; a changed check box is', () => {
    const card = (title: string) => ({ type: 'pageBlock', attrs: { pageId: 'x', title } });
    expect(pageEditChange(stored(card('Old')), stored(card('New')))).toBeNull();
    const task = (checked: boolean) => ({ type: 'taskList', attrs: { id: 't' }, content: [{ type: 'taskItem', attrs: { checked }, content: [p('Call')] }] });
    const c = pageEditChange(stored(task(false)), stored(task(true)))!;
    expect(editChangeText(c)).toBe('1 block changed');
  });
  it('says how many words came and went', () => {
    const c = pageEditChange(stored(p('the old plan stays', { id: 'a' })), stored(p('the new plan really stays', { id: 'a' })))!;
    expect(editChangeText(c)).toBe('2 words added, 1 removed');
  });
});

describe('the journal', () => {
  it('names who made an edit and sums a typing session', () => {
    let fire: any; const note = vi.fn();
    registerPageEditJournal((fn) => { fire = fn; return { dispose() { /* none */ } }; }, { note } as never);
    const change = { wordsAdded: 3, wordsRemoved: 0, blocksAdded: 0, blocksChanged: 1, blocksRemoved: 0 };
    fire({ pageId: 'P', page: { title: 'Trip' }, by: 'user', change });
    fire({ pageId: 'P', page: { title: 'Trip' }, by: 'user', change });
    fire({ pageId: 'P', page: { title: 'Trip' }, by: 'ai', change });
    expect(note.mock.calls.map(([n]) => [n.actor, n.verb, n.detail])).toEqual([['user', 'edited', '3 words added'], ['user', 'edited', '6 words added'], ['ai', 'edited', '3 words added']]);
  });
  it('a glance is not reading', () => {
    expect(readingText(1, 4_000, false)).toBeNull();
    expect(readingText(1, 130_000, true)).toBe('to the end, 2 min');
    expect(readingText(0.42, 20_000, true)).toBe('the first 40%, 20 s');
  });
});

describe('wouldBlank', () => {
  const full = stored(p('Text')), empty = stored(p(''));
  it('an editor that never showed the content may not blank it; one that did was emptied by a person', () => {
    expect(wouldBlank(empty, full)).toBe(true);
    expect(wouldBlank(empty, full, empty)).toBe(true);
    expect(wouldBlank(empty, full, full)).toBe(false);
    expect(wouldBlank(full, full)).toBe(false);
  });
});

describe('countProse', () => {
  it('counts words, characters and sentences of the prose, not of tables, code or formulas', () => {
    const c = countProse({ type: 'doc', content: [
      { type: 'heading', content: [{ type: 'text', text: 'The plan' }] },
      p('Fly on Friday. Come back \u2014 maybe \u{1F600} \u2014 on Monday!') as never,
      { type: 'bulletList', content: [{ type: 'listItem', content: [p('Pass') as never, p('port') as never] }] },
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('never counted') as never] }] }] },
      { type: 'codeBlock', content: [{ type: 'text', text: 'let a = 1' }] }, { type: 'mathBlock' },
    ] });
    expect(c).toMatchObject({ words: 12, sentences: 2 });
    expect(c.characters).toBe('The plan'.length + [...'Fly on Friday. Come back \u2014 maybe \u{1F600} \u2014 on Monday!'].length + 8);
    expect(countsForModel(c)).toMatch(/^12 words, \d+ characters \(\d+ without spaces\), 2 sentences, about 3 sec to read\. Tables/);
  });
  it('an empty page is zero', () => expect(countProse(null)).toEqual({ words: 0, characters: 0, withoutSpaces: 0, sentences: 0, seconds: 0 }));
});
