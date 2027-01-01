// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 11: A SYLLABUS AND ITS MATERIALS — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// New Subject starts from the syllabus: the model reads it and answers what
// the exam is called and the readings it lists, by section, each with the
// link the syllabus gives for it. Then the folders he points at are read and
// every file is placed: a paper's study guide, its recipes or its source,
// or a file for the whole exam (the problems workbook, the cookbook, the
// cards, a practice exam). What cannot be placed is his to place or leave
// out. This part is the arithmetic of that, with no model, no file system
// and no DOM: the prompt, the answer made safe, and the placing by names.
// 27-subjects.js reads the files and calls the model; 62-subject-view.js
// draws the sheet.

/** The system prompt for reading a syllabus. Asks for JSON only; nothing in it names an exam or a vendor. */
const ST_SYLLABUS_SYSTEM = [
  'You read the syllabus of an exam or a course and list what it asks the student to read.',
  'Answer with one JSON object and nothing else:',
  '{"name": "the exam or course, short, as people say it (for example Exam 7)",',
  ' "sections": [{"title": "the section as the syllabus names it",',
  '   "papers": [{"name": "the reading, short: the authors\' surnames and the year, for example Clark (2003) or Teng and Perkins (1998)",',
  '     "title": "the reading\'s own title", "source": "the link the syllabus gives for it, or an empty string"}]}]}',
  'Keep the syllabus\'s order. List every reading once. Never invent a reading or a link: a link is only one written in the syllabus.',
].join('\n');

/** The user message: the syllabus's text, cut to `maxChars` when it is longer. */
function stSyllabusUser(text, maxChars = 60000) {
  const t = String(text ?? '');
  return `The syllabus:\n\n${t.length > maxChars ? t.slice(0, maxChars) : t}`;
}

/** A link worth keeping: http or https, nothing else, no spaces. */
function stSyllabusLink(s) {
  const v = String(s ?? '').trim();
  return /^https?:\/\/[^\s<>"]+$/i.test(v) ? v : '';
}

const stSyllabusLine = (s, max = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * The model's answer made safe: { name, sections: [{ title, papers: [{ name,
 * title, source }] }] }, null when it holds no reading at all. Names are one
 * line each; a reading named twice is kept where it first stands; a section
 * with no reading left goes; a link that is not http(s) is dropped.
 */
function stSyllabusFromReply(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const seen = new Set();
  const sections = [];
  const raw = Array.isArray(obj.sections) ? obj.sections : Array.isArray(obj.papers) ? [{ title: '', papers: obj.papers }] : [];
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue;
    const papers = [];
    for (const p of Array.isArray(s.papers) ? s.papers : []) {
      const name = stSyllabusLine(p && typeof p === 'object' ? p.name : p, 120);
      if (!name) continue;
      const key = stSubjectFold(name);
      if (seen.has(key)) continue;
      seen.add(key);
      papers.push({ name, title: stSyllabusLine(p && p.title, 300), source: stSyllabusLink(p && p.source) });
    }
    if (papers.length) sections.push({ title: stSyllabusLine(s.title, 160), papers });
  }
  if (!sections.length) return null;
  return { name: stSyllabusLine(obj.name, 80), sections };
}

/** Every reading in the syllabus's order, with its section: [{ name, title, source, section }]. */
function stSyllabusPapers(syllabus) {
  const out = [];
  for (const s of (syllabus && syllabus.sections) || []) for (const p of s.papers) out.push({ ...p, section: s.title });
  return out;
}

// ── Placing the files ───────────────────────────────────────────────────────

/** The files New Subject looks at in a materials folder. */
const ST_MATERIAL_EXTS = ['pdf', 'xlsx', 'xlsm', 'xls', 'md', 'markdown', 'txt', 'docx'];
/** What a file is for. A paper's: guide, recipes, source. The whole exam's: workbook, cookbook, cards, exam. */
const ST_MATERIAL_KINDS = ['guide', 'recipes', 'source', 'workbook', 'cookbook', 'cards', 'exam'];
const ST_MATERIAL_PAPER_KINDS = ['guide', 'recipes', 'source'];
const ST_MATERIAL_WHOLE_KINDS = ['workbook', 'cookbook', 'cards', 'exam'];
const ST_MATERIAL_LABELS = { guide: 'Guide', recipes: 'Recipes', source: 'Source', workbook: 'Problems workbook', cookbook: 'Cookbook', cards: 'Flashcards', exam: 'Practice exam' };
/** The same, as a menu says them (Title Case). */
const ST_MATERIAL_TITLES = { guide: 'Guide', recipes: 'Recipes', source: 'Source', workbook: 'Problems Workbook', cookbook: 'Cookbook', cards: 'Flashcards', exam: 'Practice Exam' };

const stMaterialExt = (name) => { const m = /\.([^.]+)$/.exec(String(name ?? '')); return m ? m[1].toLowerCase() : ''; };
const stMaterialHas = (words, ...any) => any.some((w) => words.includes(w));

/** What a file is for the whole exam, from its name: 'workbook', 'cookbook', 'cards', 'exam' or ''. */
function stMaterialWholeKind(name) {
  const ext = stMaterialExt(name);
  const words = stUnitWords(stUnitStem(name));
  const text = words.join(' ');
  if (words.some((w) => w.startsWith('cookbook'))) return 'cookbook';
  if (/\b(practice|sample|mock) (exam|exams|test)\b/.test(text)) return 'exam';
  if (['xlsx', 'xlsm', 'xls'].includes(ext) && words.some((w) => w.startsWith('problem'))) return 'workbook';
  if (ext === 'pdf' && (words.some((w) => w.startsWith('flashcard')) || stMaterialHas(words, 'cards', 'flash'))) return 'cards';
  return '';
}

/** The names a reading goes by in a file name: "Teng and Perkins (1998)" → { names: ['teng', 'perkins'], year: '1998' }. */
function stMaterialPaperKey(name) {
  const n = String(name ?? '');
  const year = (/\b(1[89]\d\d|20\d\d)\b/.exec(n) || [])[1] || '';
  const head = n.replace(/\(.*?\)/g, ' ').replace(/\b(1[89]\d\d|20\d\d)\b/g, ' ');
  const names = stUnitWords(head).filter((w) => !['and', 'et', 'al', 'the', 'of'].includes(w));
  return { names, year };
}

/**
 * The reading a file belongs to, by its name: every one of the reading's
 * names is a whole word of the file's name. When several readings hold, the
 * one whose year the name also holds; when that still leaves more than one,
 * or none has its year there, the file is not placed ('' : he decides).
 */
function stMaterialPaperOf(fileName, papers) {
  const words = stUnitWords(stUnitStem(fileName));
  const hits = [];
  for (const p of papers || []) {
    const key = stMaterialPaperKey(p.name);
    // A year right after the name that is another year is another paper: "Mack 2000" is not Mack (1994).
    const other = !!key.year && !words.includes(key.year) && words.some((w, i) => i > 0 && /^(?:19|20)\d\d$/.test(w) && key.names.includes(words[i - 1]));
    if (key.names.length && !other && key.names.every((w) => words.includes(w))) hits.push({ p, key });
  }
  if (hits.length === 1) return hits[0].p.name;
  const dated = hits.filter((h) => h.key.year && words.includes(h.key.year));
  return dated.length === 1 ? dated[0].p.name : '';
}

/** What a file is for its reading: 'guide', 'recipes' or 'source'. */
function stMaterialPaperKind(name) {
  const words = stUnitWords(stUnitStem(name));
  if (words.some((w) => w.startsWith('recipe'))) return 'recipes';
  if (stMaterialHas(words, 'guide', 'summary', 'outline', 'notes', 'manual')) return 'guide';
  return 'source';
}

/** Is a file ({ rel }) in this folder, however deep. */
const stMaterialIn = (file, dir) => !!dir && String(file.rel || '').replace(/\\/g, '/').toLowerCase().startsWith(`${String(dir).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()}/`);

/** What a file is, by the folder he pointed at (`dirs`: { guides, source }; the nearer one when one holds the other), whatever it is called; by its name in neither. Recipes say so themselves. */
function stMaterialKindIn(file, dirs = {}) {
  const byName = stMaterialPaperKind(file.name);
  if (byName === 'recipes') return byName;
  const near = [['guide', dirs.guides], ['source', dirs.source]].filter(([, d]) => stMaterialIn(file, d)).sort((a, b) => b[1].length - a[1].length)[0];
  return near ? near[0] : byName;
}

/**
 * Every file placed. `files` are [{ name, rel }] (rel: where it is, from
 * the workspace), `papers` the readings. Returns { papers: { [name]: {
 * guide: [], recipes: [], source: [] } }, whole: { workbook: [], cookbook:
 * [], cards: [], exam: [] }, loose: [], left: [] }, each list of the files as given,
 * in name order. A file of another kind (an image, a zip) is left out. `left`
 * holds what he left out himself (stMaterialsMove), so it can come back.
 * `dirs`: the folders that say what is a guide and what a source.
 */
function stMaterialsPlace(files, papers, dirs = {}) {
  const out = { papers: {}, whole: { workbook: [], cookbook: [], cards: [], exam: [] }, loose: [], left: [] };
  for (const p of papers || []) out.papers[p.name] = { guide: [], recipes: [], source: [] };
  const byName = (a, b) => String(a.rel || a.name).localeCompare(String(b.rel || b.name), undefined, { numeric: true, sensitivity: 'base' });
  for (const f of [...(files || [])].filter((x) => x && x.name && !String(x.name).startsWith('.')).sort(byName)) {
    if (!ST_MATERIAL_EXTS.includes(stMaterialExt(f.name))) continue;
    const whole = stMaterialWholeKind(f.name);
    if (whole) { out.whole[whole].push(f); continue; }
    const paper = stMaterialPaperOf(f.name, papers);
    if (paper) { out.papers[paper][stMaterialKindIn(f, dirs)].push(f); continue; }
    out.loose.push(f);
  }
  return out;
}

/** Every file of a placing, wherever it is. */
function stMaterialsAll(placed) {
  return [...placed.loose, ...(placed.left || []), ...ST_MATERIAL_WHOLE_KINDS.flatMap((k) => placed.whole[k]), ...Object.values(placed.papers).flatMap((p) => ST_MATERIAL_PAPER_KINDS.flatMap((k) => p[k]))];
}

/** A file he placed by hand: moved from where it was to `paper`'s `kind`, or to the whole exam's (paper ''); kind '' leaves it out (to `left`). */
function stMaterialsMove(placed, file, paper, kind) {
  const same = (x) => (x.rel || x.name) === (file.rel || file.name);
  const strip = (list) => { const i = list.findIndex(same); if (i >= 0) list.splice(i, 1); };
  for (const p of Object.values(placed.papers)) for (const k of ST_MATERIAL_PAPER_KINDS) strip(p[k]);
  for (const k of ST_MATERIAL_WHOLE_KINDS) strip(placed.whole[k]);
  strip(placed.loose);
  if (!placed.left) placed.left = [];
  strip(placed.left);
  if (!kind) { placed.left.push(file); return placed; }
  if (ST_MATERIAL_WHOLE_KINDS.includes(kind)) placed.whole[kind].push(file);
  else if (paper && placed.papers[paper] && ST_MATERIAL_PAPER_KINDS.includes(kind)) placed.papers[paper][kind].push(file);
  else placed.loose.push(file);
  return placed;
}
