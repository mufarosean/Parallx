// mathVocabulary.ts — the words the formula editor knows, and what each means
//
// One table for everything that needs it: the reader (words to LaTeX), the
// way back (LaTeX to words) and the list of completions. Pure data.

export const GREEK: ReadonlySet<string> = new Set([
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa',
  'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
  'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega',
]);

/** Marks over a symbol, and the wide form for more than one letter. */
export const ACCENTS: Readonly<Record<string, readonly [string, string]>> = {
  hat: ['\\hat', '\\widehat'], bar: ['\\bar', '\\overline'], tilde: ['\\tilde', '\\widetilde'],
  dot: ['\\dot', '\\dot'], ddot: ['\\ddot', '\\ddot'], vec: ['\\vec', '\\overrightarrow'],
};

/** Large operators that take a "from" and a "to". */
export const BIG: Readonly<Record<string, string>> = {
  sum: '\\sum', product: '\\prod', prod: '\\prod', integral: '\\int', int: '\\int', limit: '\\lim', lim: '\\lim',
  max: '\\max', min: '\\min', argmax: '\\operatorname*{argmax}', argmin: '\\operatorname*{argmin}',
};

/** Names written upright. */
export const FUNCTIONS: Readonly<Record<string, string>> = {
  log: '\\log', ln: '\\ln', exp: '\\exp', sin: '\\sin', cos: '\\cos', tan: '\\tan', sec: '\\sec', csc: '\\csc', cot: '\\cot',
  sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh', arcsin: '\\arcsin', arccos: '\\arccos', arctan: '\\arctan',
  det: '\\det', dim: '\\dim', gcd: '\\gcd', Pr: '\\Pr',
  Var: '\\operatorname{Var}', Cov: '\\operatorname{Cov}', Corr: '\\operatorname{Corr}', mse: '\\operatorname{mse}', MSE: '\\operatorname{MSE}', se: '\\operatorname{se}',
};

/** Single symbols that stand as a quantity. */
export const CONSTANTS: Readonly<Record<string, string>> = {
  infinity: '\\infty', infty: '\\infty', oo: '\\infty', partial: '\\partial', nabla: '\\nabla', emptyset: '\\emptyset',
  forall: '\\forall', exists: '\\exists', dots: '\\dots', degrees: '^\\circ', percent: '\\%', ell: '\\ell', hbar: '\\hbar',
};

/** Words that join two quantities. */
export const OPERATORS: Readonly<Record<string, string>> = {
  plus: '+', minus: '-', times: '\\times', cdot: '\\cdot', equals: '=', is: '=', approx: '\\approx', approximately: '\\approx',
  in: '\\in', notin: '\\notin', subset: '\\subset', union: '\\cup', intersect: '\\cap', to: '\\to', implies: '\\Rightarrow',
  iff: '\\Leftrightarrow', proportional: '\\propto', propto: '\\propto', equiv: '\\equiv', given: '\\mid', pm: '\\pm',
};

/** Typed signs, longest first. */
export const SIGNS: ReadonlyArray<readonly [string, string]> = [
  ['<=>', '\\Leftrightarrow'], ['<->', '\\leftrightarrow'], ['...', '\\dots'],
  ['->', '\\to'], ['<-', '\\leftarrow'], ['=>', '\\Rightarrow'], ['>=', '\\ge'], ['<=', '\\le'], ['!=', '\\ne'], ['~=', '\\approx'],
  [':=', '\\coloneqq'], ['+-', '\\pm'], ['>>', '\\gg'], ['<<', '\\ll'], ['~', '\\sim'], ['*', '\\cdot'],
  ['≥', '\\ge'], ['≤', '\\le'], ['≠', '\\ne'], ['≈', '\\approx'], ['→', '\\to'], ['×', '\\times'], ['·', '\\cdot'], ['−', '-'], ['±', '\\pm'], ['∈', '\\in'],
  ['=', '='], ['<', '<'], ['>', '>'], ['+', '+'], ['-', '-'],
];

/** Signs that compare two sides: what a multi-line formula lines up on. */
export const RELATIONS: ReadonlySet<string> = new Set(['=', '<', '>', '\\ge', '\\le', '\\ne', '\\approx', '\\to', '\\sim', '\\equiv', '\\propto', '\\Rightarrow', '\\Leftrightarrow', '\\in', '\\coloneqq']);

/** Plain words that stay words, with a space each side. */
export const JOINING: ReadonlySet<string> = new Set(['if', 'and', 'or', 'where', 'for', 'otherwise', 'with', 'from', 'when']);

/** Said, but adding nothing to the formula. */
export const SILENT: ReadonlySet<string> = new Set(['of', 'the']);

/** Phrases of several words, replaced before reading. Longer ones first. */
export const PHRASES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bsquare root( of)?\b/gi, ' sqrt '],
  [/\b(is )?(greater than|more than) or equal to\b/gi, ' >= '],
  [/\b(is )?less than or equal to\b/gi, ' <= '],
  [/\b(is )?at least\b/gi, ' >= '],
  [/\b(is )?at most\b/gi, ' <= '],
  [/\b(is )?greater than\b/gi, ' > '],
  [/\b(is )?less than\b/gi, ' < '],
  [/\b(is )?not equal to\b/gi, ' != '],
  [/\b(is )?equal to\b/gi, ' = '],
  [/\bproportional to\b/gi, ' propto '],
  [/\bplus or minus\b/gi, ' +- '],
  [/\bdivided by\b/gi, ' over '],
  [/\b(raised )?to the power( of)?\b/gi, ' ^'],
  [/\bfor all\b/gi, ' forall '],
  [/\bthere exists\b/gi, ' exists '],
];

/** What the completions offer beyond the plain words above. `place` is what
 *  is typed for him; its empty brackets are the places Tab goes through. */
export const TEMPLATES: ReadonlyArray<{ readonly word: string; readonly place: string; readonly latex: string }> = [
  { word: 'sum', place: 'sum_()^() ', latex: '\\sum' },
  { word: 'product', place: 'product_()^() ', latex: '\\prod' },
  { word: 'integral', place: 'integral_()^() ', latex: '\\int' },
  { word: 'limit', place: 'limit_() ', latex: '\\lim' },
  { word: 'sqrt', place: 'sqrt()', latex: '\\sqrt{x}' },
  { word: 'fraction', place: '()/()', latex: '\\frac{a}{b}' },
  { word: 'hat', place: 'hat ', latex: '\\hat{x}' },
  { word: 'bar', place: 'bar ', latex: '\\bar{x}' },
  { word: 'tilde', place: 'tilde ', latex: '\\tilde{x}' },
  { word: 'matrix', place: '[a, b; c, d]', latex: '\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}' },
];

/** Is this a word the reader knows (in any of the tables)? */
export function knownWord(word: string): boolean {
  return GREEK.has(word) || word in ACCENTS || word in BIG || word in FUNCTIONS || word in CONSTANTS || word in OPERATORS
    || JOINING.has(word) || SILENT.has(word) || STRUCTURE.has(word);
}

/** Words that shape the formula rather than name a symbol. */
export const STRUCTURE: ReadonlySet<string> = new Set(['sqrt', 'over', 'squared', 'cubed', 'sub', 'prime', 'choose', 'text']);
