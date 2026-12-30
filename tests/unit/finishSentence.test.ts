// @vitest-environment jsdom
// The rest of a sentence, from the person's model, only when they press the key.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { completionPlugin, shownEnding } from '../../src/built-in/canvas/writing/completionPlugin';
import { finishSentence, restOfSentence, setSentenceModel } from '../../src/built-in/canvas/writing/sentence';

describe('restOfSentence', () => {
  it.each([
    ['The tail factor is', 'chosen by judgment.', ' chosen by judgment.'],
    ['The tail factor is ', '"chosen by judgment."', 'chosen by judgment.'],
    ['The tail factor is', 'The tail factor is chosen by judgment.', ' chosen by judgment.'],
    ['Mack assumes that', 'years are independent. This matters.', ' years are independent.'],
    ['As shown by', 'Dr. Mack in e.g. 1993, it holds. Next.', ' Dr. Mack in e.g. 1993, it holds.'],
    ['We paid', '<think>hm</think>1.5 million in total', ' 1.5 million in total'],
    ['Done', '. ', '.'],
    ['Nothing', '  ', ''],
  ])('%s + %s', (before, answer, rest) => expect(restOfSentence(before, answer)).toBe(rest));
});

describe('Ctrl+Space', () => {
  afterEach(() => setSentenceModel(null));
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const open = (content: string, sentence: (b: string, s: AbortSignal) => Promise<string>, say = vi.fn()) => {
    const e = new Editor({ element: document.body, extensions: [StarterKit], content }); e.registerPlugin(completionPlugin({ on: () => true, finish: () => '', sentence, say }), (own, all) => [own, ...all]);
    e.commands.setTextSelection(e.state.doc.content.size - 1);
    const key = (init: KeyboardEventInit) => { const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }); e.view.dom.dispatchEvent(ev); return ev.defaultPrevented; };
    return { e, key, say, ask: () => key({ key: ' ', code: 'Space', ctrlKey: true }) };
  };
  it('shows it in gray and Tab takes it; nothing is on the page before that', async () => {
    const p = open('<p>One.</p><p>The tail is</p>', async (before) => { expect(before).toBe('One.\nThe tail is'); return ' long.'; });
    expect(p.ask()).toBe(true); expect(shownEnding(p.e.state)).toBe(' …'); p.key({ key: 'Tab' }); expect(p.e.getText()).not.toContain('…');
    await tick(); expect(shownEnding(p.e.state)).toBe(' long.'); expect(p.e.getText()).not.toContain('long');
    p.key({ key: 'Tab' }); expect(p.e.state.doc.lastChild!.textContent).toBe('The tail is long.'); p.e.destroy();
  });
  it('typing on or Escape lets it go', async () => {
    let signal!: AbortSignal; const p = open('<p>The tail is</p>', (_b, s) => { signal = s; return new Promise((r) => setTimeout(() => r(' long.'), 5)); });
    p.ask(); p.e.view.dispatch(p.e.state.tr.insertText(' x')); expect(signal.aborted).toBe(true); await new Promise((r) => setTimeout(r, 15)); expect(shownEnding(p.e.state)).toBe('');
    p.ask(); p.key({ key: 'Escape' }); expect(signal.aborted).toBe(true); await new Promise((r) => setTimeout(r, 15)); expect(shownEnding(p.e.state)).toBe(''); expect(p.say).not.toHaveBeenCalled(); p.e.destroy();
  });
  it('no model says so', async () => {
    const p = open('<p>The tail is</p>', (b, s) => finishSentence(b, '', s)); p.ask(); await tick(); await tick();
    expect(p.say).toHaveBeenCalledWith('The sentence could not be finished: No model is set up.'); expect(shownEnding(p.e.state)).toBe(''); p.e.destroy();
  });
  it('the model gets the title and the words, and no limits of ours', async () => {
    const send = vi.fn(async function* () { yield { content: 'lo' }; yield { content: 'ng.' }; }); setSentenceModel(send as never);
    expect(await finishSentence('The tail is', 'Mack', new AbortController().signal)).toBe(' long.');
    expect(send.mock.calls[0]![1 as never]).toBeUndefined(); expect(JSON.stringify(send.mock.calls[0]![0 as never])).toContain('Mack');
  });
});
