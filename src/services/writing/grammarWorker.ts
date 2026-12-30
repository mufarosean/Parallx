// grammarWorker.ts — the grammar checker, off the window's thread.
//
// Harper is a 20 MB WebAssembly program; it is loaded here, in a worker of
// its own, the first time something asks (grammarChecker.ts), so opening the
// app costs nothing and a long page never holds up a key. Everything runs on
// this computer: the program is a file of the app and it asks for nothing.
//
// Built as its own bundle (scripts/build.mjs), with the .wasm beside it.

import { Dialect, LocalLinter, createBinaryModuleFromUrl, type Lint, type LintConfig } from 'harper.js';
import { keepIssues, ruleIsOff, type GrammarIssue, type RawFinding } from './grammarRules.js';
import { likelyMeant } from './likelyMeant.js';

export type GrammarRequest =
  | { readonly id: number; readonly kind: 'check'; readonly texts: readonly string[]; readonly rulesOff: readonly string[] }
  | { readonly id: number; readonly kind: 'meant'; readonly words: readonly string[] };

export type GrammarAnswer =
  | { readonly id: number; readonly issues: GrammarIssue[][] }
  | { readonly id: number; readonly meant: (string | null)[] }
  | { readonly id: number; readonly error: string };

const SUGGESTION_KINDS = ['replace', 'remove', 'insertAfter'] as const;

const binary = createBinaryModuleFromUrl(new URL('./harper_wasm_bg.wasm', self.location.href).href);

let grammar: Promise<LocalLinter> | undefined;
let spelling: Promise<LocalLinter> | undefined;

/** A checker with only the rules `on` says yes to. */
async function makeLinter(on: (rule: string) => boolean): Promise<LocalLinter> {
  const linter = new LocalLinter({ binary, dialect: Dialect.American });
  const config: LintConfig = await linter.getDefaultLintConfig();
  for (const rule of Object.keys(config)) if (!on(rule)) config[rule] = false;
  await linter.setLintConfig(config);
  return linter;
}

function read(rule: string, lint: Lint): RawFinding {
  const span = lint.span();
  const suggestions = lint.suggestions().map((s) => {
    const out = { kind: SUGGESTION_KINDS[s.kind()], text: s.get_replacement_text() };
    s.free();
    return out;
  });
  const out: RawFinding = { rule, kind: lint.lint_kind(), start: span.start, end: span.end, text: lint.get_problem_text(), message: lint.message(), suggestions };
  // The program's own memory is not collected with ours: each finding is handed back.
  span.free();
  lint.free();
  return out;
}

/** Fewer words than this are too few to tell a language by. */
const ENOUGH_TO_TELL = 8;

async function check(texts: readonly string[], rulesOff: readonly string[]): Promise<GrammarIssue[][]> {
  const linter = await (grammar ??= makeLinter((rule) => !ruleIsOff(rule)));
  const off = new Set(rulesOff);
  const out: GrammarIssue[][] = [];
  for (const text of texts) {
    // A paragraph in another language is not a paragraph of mistakes.
    if (text.split(/\s+/, ENOUGH_TO_TELL).length === ENOUGH_TO_TELL && !(await linter.isLikelyEnglish(text))) { out.push([]); continue; }
    const byRule = await linter.organizedLints(text, { language: 'plaintext' });
    out.push(keepIssues(text, Object.entries(byRule).flatMap(([rule, lints]) => lints.map((lint) => read(rule, lint))), off));
  }
  return out;
}

/** For each saved word, the common word it is one slip away from, or null. */
async function meant(words: readonly string[]): Promise<(string | null)[]> {
  const linter = await (spelling ??= makeLinter((rule) => rule === 'SpellCheck'));
  const out: (string | null)[] = [];
  for (const word of words) {
    const lints = await linter.lint(word, { language: 'plaintext' });
    const offered = lints.flatMap((lint) => read('SpellCheck', lint).suggestions.map((s) => s.text));
    out.push(likelyMeant(word, offered));
  }
  return out;
}

self.onmessage = async (event: MessageEvent<GrammarRequest>) => {
  const request = event.data;
  const answer = (a: GrammarAnswer): void => (self as unknown as { postMessage(m: unknown): void }).postMessage(a);
  try {
    if (request.kind === 'check') answer({ id: request.id, issues: await check(request.texts, request.rulesOff) });
    else answer({ id: request.id, meant: await meant(request.words) });
  } catch (err) {
    answer({ id: request.id, error: err instanceof Error ? err.message : String(err) });
  }
};
