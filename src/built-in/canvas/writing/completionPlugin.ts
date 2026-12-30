// completionPlugin.ts — the gray ending of a word, at the caret.
//
// While a word is typed at the end of a line, its ending from the person's
// own pages is drawn after the caret. Tab takes it; anything else goes on as
// if it were not there. Only a decoration: until Tab, the page has no trace
// of it, and with nothing shown Tab indents and moves between cells as ever.
// Ctrl+Space asks the person's model for the rest of the sentence, shown and
// taken the same way.

import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { closeHistory } from '@tiptap/pm/history';
import { createBlock } from '../../../ui/kit.js';
import { isProse } from './blockText.js';

interface Ending { readonly at: number; readonly rest: string; /** Asked for, and still being written. */ readonly waiting?: boolean }

const completionKey = new PluginKey<Ending | null>('canvasWordCompletion');

/** The ending now shown, for tests and probes. */
export const shownEnding = (state: EditorState): string => completionKey.getState(state)?.rest ?? '';

/** The text before the caret that an ending could follow, or null where none belongs. */
export function textToFinish(state: EditorState): string | null {
  const { $from, empty } = state.selection;
  if (!empty || !isProse($from.parent)) return null;
  if (($from.marks() ?? []).some((m) => m.type.spec.code || m.type.name === 'code')) return null;
  // Words after the caret would jump aside each time an ending came or went.
  if (!/^[\s.,;:!?)\]”"’']*$/.test($from.parent.textBetween($from.parentOffset, $from.parent.content.size, '\n', '\ufffc'))) return null;
  return $from.parent.textBetween(Math.max(0, $from.parentOffset - 120), $from.parentOffset, '\n', '\ufffc');
}

export interface CompletionHost {
  on(): boolean;
  /** What finishes the word at the end of `before`, or ''. */
  finish(before: string): string;
  /** The rest of the sentence, asked for with Ctrl+Space; rejects with why not. */
  sentence?(before: string, signal: AbortSignal): Promise<string>;
  say?(message: string): void;
}

/** What stands before the caret on the page, for a sentence to follow from. */
const BEFORE = 2_000;

export function completionPlugin(host: CompletionHost): Plugin<Ending | null> {
  // Set as a letter is typed and cleared once it is in: a paste, an undo or a move of the caret offers nothing.
  let typed = false;
  let asking: AbortController | null = null;
  const ask = (view: EditorView): boolean => {
    if (!host.sentence || textToFinish(view.state) === null) return false;
    const at = view.state.selection.from;
    const before = view.state.doc.textBetween(Math.max(0, at - BEFORE), at, '\n', '\ufffc').replace(/\ufffc/g, '');
    if (!before.trim()) return true;
    asking?.abort();
    const mine = asking = new AbortController();
    const { doc } = view.state;
    const still = (): boolean => asking === mine && !view.isDestroyed && view.state.doc === doc && view.state.selection.from === at;
    view.dispatch(view.state.tr.setMeta(completionKey, { at, rest: ' …', waiting: true }));
    host.sentence(before, mine.signal).then((rest) => {
      if (still()) view.dispatch(view.state.tr.setMeta(completionKey, rest ? { at, rest } : null));
    }, (err) => {
      if (!still()) return;
      view.dispatch(view.state.tr.setMeta(completionKey, null));
      host.say?.(`The sentence could not be finished: ${err instanceof Error ? err.message : String(err)}`);
    }).finally(() => { if (asking === mine) asking = null; });
    return true;
  };
  return new Plugin<Ending | null>({
    key: completionKey,
    state: {
      init: () => null,
      apply: (tr, value, _old, state) => {
        const asked = tr.getMeta(completionKey) as Ending | null | undefined;
        if (asked) return asked;
        if (!tr.docChanged) return tr.selectionSet || tr.getMeta(completionKey) === null ? null : value;
        if (!typed || !host.on()) return null;
        const before = textToFinish(state);
        const rest = before === null ? '' : host.finish(before);
        return rest ? { at: state.selection.from, rest } : null;
      },
    },
    props: {
      handleTextInput(view, _from, _to, text) {
        typed = !view.composing && /^\p{L}$/u.test(text);
        return false;
      },
      handleKeyDown(view, event) {
        if (event.code === 'Space' && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) { event.preventDefault(); return ask(view) || true; }
        const ending = completionKey.getState(view.state);
        if (!ending) return false;
        if (event.key === 'Tab' && !ending.waiting && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
          event.preventDefault();
          view.dispatch(closeHistory(view.state.tr).insertText(ending.rest, ending.at).scrollIntoView());
          return true;
        }
        if (event.key === 'Escape') { asking?.abort(); asking = null; }
        if (event.key === 'Escape') view.dispatch(view.state.tr.setMeta(completionKey, null));
        return false;
      },
      handleDOMEvents: {
        blur(view) {
          if (completionKey.getState(view.state)) view.dispatch(view.state.tr.setMeta(completionKey, null));
          return false;
        },
      },
      decorations(state) {
        const ending = completionKey.getState(state);
        if (!ending) return null;
        return DecorationSet.create(state.doc, [Decoration.widget(ending.at, () =>
          // The zero-width space lets the ending go to the next line without taking the typed word along.
          createBlock(null, 'span', { className: 'canvas-ending', text: `\u200b${ending.rest}`, attrs: { 'aria-hidden': 'true', spellcheck: 'false' } }),
        { side: 1, key: ending.rest, ignoreSelection: true })]);
      },
    },
    view: () => ({
      update(view, before) {
        typed = false;
        // The page or the caret moved on: the answer has no place any more.
        if (asking && (view.state.doc !== before.doc || !view.state.selection.eq(before.selection))) { asking.abort(); asking = null; }
      },
      destroy() { asking?.abort(); },
    }),
  });
}
