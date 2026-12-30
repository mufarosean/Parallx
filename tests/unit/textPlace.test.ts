// @vitest-environment jsdom
// Writing for the person where the cursor is: a page or a field, never over what stands there.
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { currentTextPlace, wantsSpace } from '../../src/ui/textPlace';
import { openPagePlace, textPlacePlugin } from '../../src/built-in/canvas/plugins/textPlacePlugin';

afterEach(() => { document.body.innerHTML = ''; });

describe('a field', () => {
  const field = (html: string) => { document.body.innerHTML = html; const f = document.body.querySelector('textarea, input') as HTMLTextAreaElement; f.focus(); return f; };
  it('writes at the cursor and puts its own words right, not the ones around them', () => {
    const f = field('<textarea>Buy milk today</textarea>'); let heard = 0; f.addEventListener('input', () => { heard++; });
    f.setSelectionRange(8, 8); const place = currentTextPlace()!;
    expect(place.spaceFirst).toBe(true);
    place.setText(' and eggs'); place.setText(' and six eggs');
    expect([f.value, place.getText(), heard]).toEqual(['Buy milk and six eggs today', ' and six eggs', 2]);
    place.setText(''); expect(f.value).toBe('Buy milk today');
  });
  it('is no place when it looks after itself, is a password, or nobody writes', () => {
    field('<textarea data-px-writes-itself></textarea>'); expect(currentTextPlace()).toBeNull();
    field('<input type="password">'); expect(currentTextPlace()).toBeNull();
    (document.activeElement as HTMLElement).blur(); expect(currentTextPlace()).toBeNull();
  });
  it('a space comes after a word, not after a space or an opening bracket', () => expect(['a', 'a.', 'a ', '(', ''].map(wantsSpace)).toEqual([true, true, false, false, false]));
});

describe('a page', () => {
  const page = (content: string) => { const e = new Editor({ element: document.body, extensions: [StarterKit], content }); e.registerPlugin(textPlacePlugin()); return e; };
  it('writes at the cursor, follows edits elsewhere, and stops counting as its own when the person changes it', () => {
    const e = page('<p>One</p><p>Two</p>'); e.commands.setTextSelection(9); const place = openPagePlace(e.view)!;
    place.setText(' is said'); e.view.dispatch(e.state.tr.insertText('First: ', 1)); place.setText(' is said aloud');
    expect(e.getText({ blockSeparator: '|' })).toBe('First: One|Two is said aloud');
    expect(e.state.selection.from).toBe(e.state.doc.content.size - 1);
    expect(e.view.dom.querySelector('.canvas-listening')).not.toBeNull();
    e.view.dispatch(e.state.tr.insertText('X', e.state.doc.content.size - 4)); expect(place.getText()).not.toBe(' is said aloud');
    place.end(); expect(e.view.dom.querySelector('.canvas-listening')).toBeNull(); expect(place.getText()).toBe(''); e.destroy();
  });
  it('what the person types after the words is theirs', () => {
    const e = page('<p>One</p>'); e.commands.setTextSelection(4); const place = openPagePlace(e.view)!;
    place.setText(' two'); e.view.dispatch(e.state.tr.insertText(' mine', 8)); place.setText(' two three');
    expect(e.getText()).toBe('One two three mine'); e.destroy();
  });
  it('a second take begins while the last words of the first still come', () => {
    const e = page('<p>One</p>'); e.commands.setTextSelection(4); const a = openPagePlace(e.view)!; a.setText(' two');
    const b = openPagePlace(e.view)!; b.setText(' four'); a.setText(' two three'); a.end();
    expect(e.getText()).toBe('One two three four'); b.setText(''); b.end();
    expect(e.getText()).toBe('One two three'); e.destroy();
  });
  it('a selection is kept: words go after it', () => {
    const e = page('<p>One Two</p>'); e.commands.setTextSelection({ from: 1, to: 4 }); const place = openPagePlace(e.view)!; place.setText(' and a half');
    expect(e.getText()).toBe('One and a half Two'); e.destroy();
  });
});
