// fullChecker.ts — the fuller grammar checker (LanguageTool, electron/languageTool.cjs) as the page sees it
//
// Its findings join the small checker's: the two miss different mistakes. Until
// it is set up, or when it does not answer, the small one works alone.

import type { GrammarIssue } from './grammarRules.js';
import { shortReason } from './grammarRules.js';

export interface FullMatch { readonly from: number; readonly to: number; readonly rule: string; readonly type: string; readonly category: string; readonly why: string; readonly fixes: readonly string[] }
export interface FullProgress { readonly received: number; readonly total: number; readonly done?: boolean; readonly error?: string }
interface Bridge {
  status(): Promise<{ ready: boolean; bytes: number; settingUp: boolean }>;
  setUp(): Promise<{ ok: boolean; error?: string }>;
  cancel(): Promise<unknown>;
  check(asked: { texts: readonly string[]; off: readonly string[] }): Promise<{ ok: boolean; matches?: FullMatch[][]; error?: string }>;
  onProgress(fn: (p: FullProgress) => void): () => void;
}

/** Off for everyone: spelling is the browser's checker's, the rest is taste, or wrong too often in real notes. */
export const FULL_RULES_OFF: readonly string[] = [
  'MORFOLOGIK_RULE_EN_US',
  // "log-in" or "login", "multi-step" or "multistep": both are written.
  'EN_COMPOUNDS', 'ON_OFF_SCREEN_HYPHEN', 'HYPHEN_TO_EN',
  // A comma before "and" is a choice in a short sentence.
  'COMMA_COMPOUND_SENTENCE', 'COMMA_COMPOUND_SENTENCE_2', 'SENT_START_CONJUNCTIVE_LINKING_ADVERB_COMMA',
  // "the sidebar's" and "the row's" are not plurals gone wrong.
  'NOUN_APOSTROPHE_S_VERB', 'APOSTROPHE_PLURAL_',
  // Names and commands written small: id, chrome, api.window.
  'ID_CASING', 'LC_AFTER_PERIOD', 'GOOGLE_PRODUCTS', 'MARKDOWN_NNP', 'UPPERCASE_SENTENCE_START',
];
const TYPES_OFF = new Set(['style', 'typographical', 'whitespace', 'locale-violation', 'register', 'formatting']);
const CATEGORIES_OFF = new Set(['CASING', 'COMPOUNDING', 'REDUNDANCY', 'STYLE', 'TYPOGRAPHY', 'REPETITIONS_STYLE', 'PLAIN_ENGLISH', 'CREATIVE_WRITING']);

/** What is worth showing of its findings in one text. */
export function fullIssues(text: string, matches: readonly FullMatch[], turnedOff: ReadonlySet<string> = new Set()): GrammarIssue[] {
  const out: GrammarIssue[] = [];
  for (const m of matches) {
    if (TYPES_OFF.has(m.type) || CATEGORIES_OFF.has(m.category) || turnedOff.has(m.rule) || FULL_RULES_OFF.some((r) => m.rule === r || (r === 'EN_COMPOUNDS' && m.rule.startsWith(r)))) continue;
    const words = text.slice(m.from, m.to);
    const changes = [...new Set(m.fixes)].filter((f) => f !== words).slice(0, 3);
    if (!words.trim() || !changes.length) continue;
    out.push({ from: m.from, to: m.to, rule: m.rule, text: words, changes, why: shortReason(m.why.replace(/,?\s*(?:e\.g\.|i\.e\.|for example).*$/s, '.')) });
  }
  return out;
}

/** Both checkers' findings, in order, never two on the same words; the fuller one's come first. */
export function joinIssues(full: readonly GrammarIssue[], small: readonly GrammarIssue[]): GrammarIssue[] {
  const out: GrammarIssue[] = [];
  for (const i of [...full, ...small]) if (!out.some((o) => i.from < o.to && o.from < i.to)) out.push(i);
  return out.sort((a, b) => a.from - b.from);
}

export class FullChecker {
  private _ready: Promise<boolean> | null = null;
  private readonly _listeners = new Set<() => void>();
  constructor(private readonly _bridge: () => Bridge | undefined = () => (globalThis as { parallxElectron?: { grammar?: Bridge } }).parallxElectron?.grammar) {}

  /** Whether it is here to be asked. */
  ready(): Promise<boolean> {
    return this._ready ??= Promise.resolve(this._bridge()?.status()).then((s) => !!s?.ready, () => false);
  }
  status(): Promise<{ ready: boolean; bytes: number; settingUp: boolean } | undefined> { return Promise.resolve(this._bridge()?.status()).catch(() => undefined); }
  async setUp(): Promise<{ ok: boolean; error?: string }> {
    const said = await Promise.resolve(this._bridge()?.setUp()).catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
    this._ready = null;
    if (said?.ok) for (const l of [...this._listeners]) l();
    return said ?? { ok: false, error: 'It works in the app only.' };
  }
  cancel(): void { void this._bridge()?.cancel(); }
  onProgress(fn: (p: FullProgress) => void): () => void { return this._bridge()?.onProgress(fn) ?? (() => { /* nothing to hear */ }); }
  /** Set up just now: pages are checked again. */
  onDidSetUp(fn: () => void): { dispose(): void } { this._listeners.add(fn); return { dispose: () => { this._listeners.delete(fn); } }; }

  /** The findings for each text, or null when it is not here or did not answer. */
  async check(texts: readonly string[], rulesOff: readonly string[]): Promise<readonly GrammarIssue[][] | null> {
    if (!texts.length || !(await this.ready())) return null;
    const off = new Set(rulesOff);
    const answer = await Promise.resolve(this._bridge()!.check({ texts, off: FULL_RULES_OFF })).catch(() => null);
    if (!answer?.ok || !answer.matches) { if (answer?.error) console.warn('[grammar]', answer.error); return null; }
    return texts.map((t, i) => fullIssues(t, answer.matches![i] ?? [], off));
  }
}

/** The window's one. */
export const fullChecker = new FullChecker();
