// grammarRules.ts — which of the grammar checker's findings are worth showing.
//
// The checker (Harper) has close to a thousand rules, most of them for one
// phrase each. Run over a few hundred pages of real notes, a small number
// made nearly all the noise: they ask for a style, or they are wrong about
// names, file paths and formulas. An underline that is wrong teaches a
// person to stop looking, so those are off here. This file is plain
// functions: the worker uses it, and the tests run it with the real checker.

/** A finding ready to show: offsets are JavaScript string offsets. */
export interface GrammarIssue {
  readonly from: number;
  readonly to: number;
  /** The checker's name for the rule: what Turn Off This Rule keeps. */
  readonly rule: string;
  /** The words as they stand. */
  readonly text: string;
  /** What they could be, best first. Never empty: a finding with no answer is not shown. */
  readonly changes: readonly string[];
  /** One short sentence saying why. */
  readonly why: string;
}

/**
 * Kinds never shown. Spelling is the browser's own checker's work (one mark
 * per word, one dictionary); the others are taste, not mistakes: notes have
 * lines with no capital, long sentences and plain hyphens.
 */
export const KINDS_OFF: ReadonlySet<string> = new Set([
  'Spelling', 'Formatting', 'Readability', 'Style', 'Enhancement', 'Regionalism', 'Capitalization', 'Nonstandard',
]);

/** Whole families off by name: abbreviations spelled out, word preferences, "try to avoid". */
const FAMILIES_OFF = /^(Expand|Prefer|Avoid)/;

/** Single rules off, with what each got wrong. */
export const RULES_OFF: ReadonlySet<string> = new Set([
  // Spelling: the browser's checker marks the word already.
  'SpellCheck',
  // Style, whatever kind the checker files it under.
  'SentenceCapitalization', 'OrthographicConsistency', 'LongSentences', 'OxfordComma', 'NoOxfordComma', 'NumericRangeEnDash',
  'UseEllipsisCharacter', 'EllipsisLength', 'Dashes', 'QuoteSpacing', 'Spaces', 'NoFrenchSpaces', 'DiscourseMarkers', 'FillerWords',
  'BoringWords', 'Hedging', 'SpelledNumbers', 'Regionalisms', 'OkToOkay', 'TheHowWhy', 'RedundantThat', 'KindSortOf', 'CondenseAllThe',
  'SendAnEmailTo', 'FatalOutcome', 'BlacklistWhitelist', 'Insensitive', 'VeryUnique', 'CapitalizePersonalPronouns', 'WrongApostrophe',
  // Joins or splits words that are right as they are: "log file" to "logfile", "re-read" to "reread", "roadmap" to "road map".
  'CompoundNouns', 'SplitWords', 'MergeWords', 'DisjointPrefixes', 'RoadMap', 'ToDoHyphen', 'OutOfDate', 'There', 'Everyone', 'RightClick',
  'PhrasalVerbAsCompoundNoun', 'LayoutVerb', 'ShutdownVerb', 'MakeupCompoundNoun',
  // Guesses at a missing or wrong word, wrong nearly every time: "a finding" to "a piece of finding", ILF to DEF.
  'MassNouns', 'WrongNegative', 'MissingTo', 'MissingPreposition', 'MissingDeterminer', 'HowTo', 'SingleBe', 'ThatThan', 'TheirToTheyre',
  'OneOfTheSingular', 'AndTheLike', 'DoubleClick', 'QuiteQuiet', 'SeemsLikeAdjective', 'NotIn',
  // A comma inside f(i,k) is not a missing space.
  'CommaFixes',
]);

/** Is a rule off for everyone? (What a person turned off is kept apart, in their settings.) */
export function ruleIsOff(rule: string): boolean {
  return RULES_OFF.has(rule) || FAMILIES_OFF.test(rule);
}

/** A right rule that is wrong in one place we can name. `before` and `after` are the text on each side. */
function wrongHere(rule: string, text: string, before: string, after: string): boolean {
  switch (rule) {
    // A label, not an article: "2A and 3A", "between A and B".
    // And before initials, a code or a number ("an mtime", "an fp8 model") only the ear knows.
    case 'AnA': {
      if (!/^ [a-z]{3,}(?![\w-]*\d)/i.test(after) || /^ (?:[A-Z]{2,}|[b-df-hj-np-tv-z]{3,}|mtime)\b/.test(after)) return true;
      return /^An?$/.test(text) ? !/(^|[.!?:]["”')\]]*\s+|\n)$/.test(before) : /[\w-]$/.test(before);
    }
    // "Its check passes" is right; "Its a good method" is not. Only the second kind is followed by these.
    case 'ItsContraction': return !/^\s+(an?|the|not|been|just|only|very|too|so|also|always|never|really|going|likely|possible|clear|true|hard|easy|ok|okay|because|like)\b/i.test(after);
    // "close to worthless", "neutral to positive": only "to much", "to many" and the like are sure.
    case 'ToTwoToo': return !/^\s+(much|many|few|little|late|early|long|short|high|low|big|small|large|hard|soon|often|far|fast|slow)\b/i.test(after);
    default: return false;
  }
}

/** Said plainly here where the checker speaks grammar. `text` and `change` are the words before and after. */
const PLAIN: Readonly<Record<string, (text: string, change: string) => string>> = {
  AnA: (_text, change) => (/^an$/i.test(change) ? '“An” goes before a vowel sound.' : '“A” goes before a consonant sound.'),
  RepeatedWords: () => 'The same word twice.',
  PronounVerbAgreement: () => 'The verb should match who does it.',
  PronounInflectionBe: () => 'The verb should match its subject.',
  ItsPossessive: () => '“It’s” means “it is”. What belongs to it is “its”.',
  ItsContraction: () => '“Its” means belonging to it. “It’s” means “it is”.',
};

/** The checker's sentence, made one short plain one. */
export function shortReason(message: string): string {
  const plain = message.replace(/`([^`]*)`/g, '“$1”').replace(/\s+/g, ' ').trim();
  const first = /^.*?[.!?](?=\s|$)/.exec(plain)?.[0] ?? plain;
  const cut = first.length > 110 ? (/^(.{40,109}?)[;:(,]/.exec(first)?.[1] ?? first.slice(0, 108)).trim() + '.' : first;
  return /[.!?]$/.test(cut) ? cut : `${cut}.`;
}

/** What the checker hands over for one finding, free of its own types. */
export interface RawFinding {
  readonly rule: string;
  readonly kind: string;
  /** JavaScript string offsets: the package turns its own count of characters into these. */
  readonly start: number;
  readonly end: number;
  /** The words the checker says it means: they must be what stands there, or the finding is dropped. */
  readonly text: string;
  readonly message: string;
  readonly suggestions: readonly { readonly kind: 'replace' | 'remove' | 'insertAfter'; readonly text: string }[];
}

/** The findings worth showing for one block's text, in order, never two on the same words. */
export function keepIssues(text: string, found: readonly RawFinding[], turnedOff: ReadonlySet<string> = new Set()): GrammarIssue[] {
  const out: GrammarIssue[] = [];
  for (const f of [...found].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (KINDS_OFF.has(f.kind) || ruleIsOff(f.rule) || turnedOff.has(f.rule)) continue;
    const { start: from, end: to } = f;
    if (to <= from || text.slice(from, to) !== f.text) continue;
    if (out.length > 0 && from < out[out.length - 1].to) continue;
    const words = text.slice(from, to);
    if (wrongHere(f.rule, words, text.slice(Math.max(0, from - 40), from), text.slice(to, to + 40))) continue;
    const changes: string[] = [];
    for (const s of f.suggestions) {
      const next = s.kind === 'remove' ? '' : s.kind === 'insertAfter' ? words + s.text : s.text;
      if (next !== words && !changes.includes(next)) changes.push(next);
    }
    if (changes.length === 0) continue;
    out.push({ from, to, rule: f.rule, text: words, changes: changes.slice(0, 3), why: PLAIN[f.rule]?.(words, changes[0]) ?? shortReason(f.message) });
  }
  return out;
}
