// grammarPlugin.ts — marks likely mistakes in a page, and nothing else.
//
// The page is never touched: a mistake is a thin line under its words, a
// decoration. After a short pause in typing, the blocks that changed go to
// the checker (services/writing/grammarChecker.ts), which runs in a worker,
// so no key ever waits for it. A block that did not change is the same
// object it was, and that is how it is known to be done.
//
// Pressing a line, or Alt+Enter at it, opens the card (grammarCard.ts).
// Alt+Enter anywhere else goes to the next line.

import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { closeHistory } from '@tiptap/pm/history';
import type { Node as PMNode } from '@tiptap/pm/model';
import { grammarChecker, type GrammarChecker } from '../../../services/writing/grammarChecker.js';
import { fullChecker } from '../../../services/writing/fullChecker.js';
import type { GrammarIssue } from '../../../services/writing/grammarRules.js';
import { grammarOn, ignoredMarks, ignoreMark, onDidChangeWritingSettings, rulesTurnedOff, turnRuleOff, turnRuleOn } from '../../../services/writing/writingSettings.js';
import { spellingWords } from '../../../services/writing/spellingWords.js';
import { showUndoToast } from '../../../ui/kit.js';
import { besideFilled, blockText, isProse } from './blockText.js';
import { GrammarCard } from './grammarCard.js';

/** After the last key, before the changed blocks are checked. */
const PAUSE_MS = 700;
/** After a page opens: the page itself comes first. */
const OPEN_MS = 1200;
/** Blocks asked about at once: few, so what is being written is never behind a long page. */
const AT_ONCE = 8;

export interface GrammarMark {
  readonly from: number;
  readonly to: number;
  readonly issue: GrammarIssue;
}

interface GrammarState {
  readonly marks: DecorationSet;
  /** The mark whose card is open. */
  readonly open: (GrammarMark & { readonly byKeys: boolean }) | null;
}

type GrammarMeta =
  | { readonly kind: 'checked'; readonly blocks: readonly { readonly from: number; readonly to: number; readonly marks: readonly GrammarMark[] }[] }
  | { readonly kind: 'open'; readonly mark: GrammarMark; readonly byKeys: boolean }
  | { readonly kind: 'close' }
  | { readonly kind: 'clear' };

export const grammarKey = new PluginKey<GrammarState>('canvasGrammar');

const say = (tr: Transaction, meta: GrammarMeta): Transaction => tr.setMeta(grammarKey, meta).setMeta('addToHistory', false);

/** The marks now on the page, in order. */
export function grammarMarks(state: EditorState): GrammarMark[] {
  return (grammarKey.getState(state)?.marks.find() ?? [])
    .map((d) => ({ from: d.from, to: d.to, issue: (d.spec as { issue: GrammarIssue }).issue }))
    .sort((a, b) => a.from - b.from);
}

/** What an ignored mark is known by: the rule, the words and those round them. The place on the page is not in it. */
export function markName(text: string, issue: GrammarIssue): string {
  return [issue.rule, issue.text, text.slice(Math.max(0, issue.from - 24), issue.from), text.slice(issue.to, issue.to + 24)].join('|');
}

const decorate = (m: GrammarMark): Decoration =>
  // One line under a word, never two: the spelling checker leaves a marked word to its mark.
  Decoration.inline(m.from, m.to, { class: 'canvas-grammar-mark', 'aria-invalid': 'grammar', spellcheck: 'false' }, { issue: m.issue, inclusiveStart: false, inclusiveEnd: false });

function nextState(tr: Transaction, value: GrammarState, doc: PMNode): GrammarState {
  let { marks, open } = value;
  if (tr.docChanged) {
    marks = marks.map(tr.mapping, doc);
    // Words edited under a line are not what the line was about.
    const stale: Decoration[] = [];
    tr.mapping.maps.forEach((map, i) => map.forEach((_a, _b, from, to) => {
      const rest = tr.mapping.slice(i + 1);
      for (const d of marks.find(rest.map(from, -1), rest.map(to, 1))) {
        if (doc.textBetween(d.from, d.to, '\n', '\ufffc') !== (d.spec as { issue: GrammarIssue }).issue.text) stale.push(d);
      }
    }));
    if (stale.length > 0) marks = marks.remove(stale);
  }
  if (tr.docChanged || tr.selectionSet) open = null;
  const meta = tr.getMeta(grammarKey) as GrammarMeta | undefined;
  if (meta?.kind === 'clear') return { marks: DecorationSet.empty, open: null };
  if (meta?.kind === 'close') open = null;
  if (meta?.kind === 'open') open = { ...meta.mark, byKeys: meta.byKeys };
  if (meta?.kind === 'checked') {
    for (const block of meta.blocks) {
      const old = marks.find(block.from, block.to);
      if (old.length > 0) marks = marks.remove(old);
      if (block.marks.length > 0) marks = marks.add(doc, block.marks.map(decorate));
    }
    if (open && marks.find(open.from, open.to).length === 0) open = null;
  }
  return marks === value.marks && open === value.open ? value : { marks, open };
}

const markAt = (state: EditorState, pos: number): GrammarMark | undefined =>
  grammarMarks(state).find((m) => m.from <= pos && pos <= m.to);

/** Puts `change` in place of the marked words, keeping their look, as one step to undo. */
export function applyChange(state: EditorState, mark: GrammarMark, change: string): Transaction {
  const tr = closeHistory(state.tr);
  const look = state.doc.resolve(mark.from).nodeAfter?.marks ?? [];
  if (change) tr.replaceWith(mark.from, mark.to, state.schema.text(change, look));
  else tr.delete(mark.from, mark.to);
  return tr.setSelection(TextSelection.create(tr.doc, mark.from + change.length));
}

/** Whether what last changed the page was the person's typing, not an undo or an answer. */
interface Hand { typing: boolean }

class GrammarView {
  /** Blocks checked as they are now. A changed block is a new object, so it is not in here. */
  private _done = new WeakSet<PMNode>();
  /** Blocks with a finding under the caret, kept back until the caret leaves it. */
  private _heldBack: PMNode[] = [];
  private _running = false;
  private _gone = false;
  private _timer: ReturnType<typeof setTimeout> | undefined;
  private readonly _card: GrammarCard;
  private readonly _hears: { dispose(): void }[];

  constructor(private readonly _view: EditorView, private readonly _checker: GrammarChecker, private readonly _hand: Hand) {
    this._card = new GrammarCard({
      change: (mark, to) => { this._view.dispatch(applyChange(this._view.state, mark, to).scrollIntoView()); this._view.focus(); },
      ignore: (mark) => { void this._ignore(mark); this._view.focus(); },
      turnOff: (mark) => { void this._turnOff(mark); this._view.focus(); },
      close: (refocus) => { this._close(); if (refocus) this._view.focus(); },
    });
    this._hears = [onDidChangeWritingSettings(() => this._again()), spellingWords.onDidChange(() => this._again()), fullChecker.onDidSetUp(() => this._again())];
    this._schedule(OPEN_MS);
  }

  update(view: EditorView, before: EditorState): void {
    if (view.state.doc !== before.doc) {
      this._schedule(PAUSE_MS);
    } else if (!view.state.selection.eq(before.selection)) {
      this._hand.typing = false;
      if (this._heldBack.length > 0) {
        for (const node of this._heldBack) this._done.delete(node);
        this._heldBack = [];
        this._schedule(150);
      }
    }
    const open = grammarKey.getState(view.state)?.open ?? null;
    if (open !== (grammarKey.getState(before)?.open ?? null)) {
      if (open) this._card.show(open, view.coordsAtPos(open.from), view.dom, open.byKeys);
      else this._card.hide();
    }
  }

  destroy(): void {
    this._gone = true;
    clearTimeout(this._timer);
    this._card.hide();
    for (const h of this._hears) h.dispose();
  }

  private _close(): void {
    if (!this._gone && grammarKey.getState(this._view.state)?.open) this._view.dispatch(say(this._view.state.tr, { kind: 'close' }));
  }

  /** A setting or the dictionary changed: every block is looked at again (most answers are kept). */
  private _again(): void {
    if (this._gone) return;
    this._done = new WeakSet();
    if (grammarOn()) this._schedule(0);
    else this._view.dispatch(say(this._view.state.tr, { kind: 'clear' }));
  }

  private _schedule(ms: number): void {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => void this._run(), ms);
  }

  /** The next few blocks to check, the caret's own first. */
  private _next(): PMNode[] {
    const { doc, selection } = this._view.state;
    const own = selection.$from.parent;
    const out: PMNode[] = isProse(own) && !this._done.has(own) ? [own] : [];
    doc.descendants((node) => {
      if (out.length >= AT_ONCE) return false;
      if (!node.isTextblock) return !node.isAtom;
      if (node !== own && isProse(node) && !this._done.has(node)) out.push(node);
      return false;
    });
    return out;
  }

  private async _run(): Promise<void> {
    if (this._running) return;
    this._running = true;
    try {
      await spellingWords.load();
      while (!this._gone && grammarOn() && this._view.editable) {
        if (this._view.composing) { this._schedule(PAUSE_MS); return; }
        const nodes = this._next();
        if (nodes.length === 0) return;
        const texts = nodes.map(blockText);
        const found = await this._checker.check(texts.map((t) => (/\S\s+\S/.test(t.text) ? t.text : '')), rulesTurnedOff().map((r) => r.rule));
        if (this._gone || !grammarOn()) return;
        this._show(nodes.map((node, i) => ({ node, text: texts[i], issues: found[i] })));
      }
    } finally {
      this._running = false;
    }
  }

  private _show(checked: { node: PMNode; text: ReturnType<typeof blockText>; issues: readonly GrammarIssue[] }[]): void {
    const state = this._view.state;
    const caret = this._hand.typing && state.selection.empty && this._view.hasFocus() ? state.selection.from : -1;
    const ignored = new Set(ignoredMarks());
    const byNode = new Map(checked.map((c) => [c.node, c]));
    const blocks: { from: number; to: number; marks: GrammarMark[] }[] = [];
    let anything = false;
    state.doc.descendants((node, pos) => {
      const c = byNode.get(node);
      if (!c) return !node.isTextblock;
      this._done.add(node);
      const marks: GrammarMark[] = [];
      for (const issue of c.issues) {
        if (besideFilled(c.text, issue.from, issue.to) || spellingWords.has(issue.text) || ignored.has(markName(c.text.text, issue))) continue;
        const mark = { from: pos + 1 + issue.from, to: pos + 1 + issue.to, issue };
        // Still being typed, perhaps: "a" before "an" is finished.
        if (mark.from <= caret && caret <= mark.to) { this._heldBack.push(node); continue; }
        marks.push(mark);
      }
      const from = pos + 1;
      const to = pos + 1 + node.content.size;
      if (marks.length > 0 || (grammarKey.getState(state)?.marks.find(from, to).length ?? 0) > 0) anything = true;
      blocks.push({ from, to, marks });
      return false;
    });
    if (anything) this._view.dispatch(say(state.tr, { kind: 'checked', blocks }));
  }

  private async _ignore(mark: GrammarMark): Promise<void> {
    const $pos = this._view.state.doc.resolve(mark.from);
    const text = blockText($pos.parent).text;
    const from = $pos.parentOffset;
    this._close();
    await ignoreMark(markName(text, { ...mark.issue, from, to: from + (mark.to - mark.from) }));
  }

  private async _turnOff(mark: GrammarMark): Promise<void> {
    const { rule, text, changes } = mark.issue;
    this._close();
    await turnRuleOff(rule, `${text} → ${changes[0] || 'nothing'}`);
    showUndoToast({ message: 'Rule turned off. Settings › Dictionary has it.', undo: () => turnRuleOn(rule) });
  }
}

export function grammarPlugin(checker: GrammarChecker = grammarChecker): Plugin<GrammarState> {
  const hand: Hand = { typing: false };
  return new Plugin<GrammarState>({
    key: grammarKey,
    state: {
      init: () => ({ marks: DecorationSet.empty, open: null }),
      apply: (tr, value, _before, state) => nextState(tr, value, state.doc),
    },
    props: {
      decorations(state) {
        const st = grammarKey.getState(state);
        if (!st?.open) return st?.marks;
        return st.marks.add(state.doc, [Decoration.inline(st.open.from, st.open.to, { class: 'canvas-grammar-mark--open' })]);
      },
      handleClick(view, pos, event) {
        if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || !(event.target as Element | null)?.closest?.('.canvas-grammar-mark')) return false;
        const mark = markAt(view.state, pos);
        if (!mark) return false;
        // The press puts the caret there as well, in the same step: a later move of the caret would close the card.
        view.dispatch(say(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)), { kind: 'open', mark, byKeys: false }));
        return true;
      },
      handleTextInput() { hand.typing = true; return false; },
      handleKeyDown(view, event) {
        if (event.ctrlKey || event.metaKey || event.altKey) hand.typing = false;
        const open = grammarKey.getState(view.state)?.open;
        if (event.key === 'Enter' && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          const all = grammarMarks(view.state);
          const caret = view.state.selection.from;
          const mark = markAt(view.state, caret) ?? all.find((m) => m.from >= caret) ?? all[0];
          if (!mark) return false;
          event.preventDefault();
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, mark.to)).scrollIntoView());
          view.dispatch(say(view.state.tr, { kind: 'open', mark, byKeys: true }));
          return true;
        }
        if (!open) return false;
        if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          view.dispatch(applyChange(view.state, open, open.issue.changes[0]).scrollIntoView());
          return true;
        }
        if (!/^(Shift|Control|Alt|Meta)$/.test(event.key)) view.dispatch(say(view.state.tr, { kind: 'close' }));
        return event.key === 'Escape';
      },
    },
    view: (view) => new GrammarView(view, checker, hand),
  });
}
