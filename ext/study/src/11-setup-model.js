// ═══════════════════════════════════════════════════════════════════════════
// SECTION 11b: WHAT A FOLDER HOLDS — the papers its files name, without a
// syllabus, and which folder to begin with (pure)
// ═══════════════════════════════════════════════════════════════════════════

/** Words of a file's name that say what it is, not which paper it is of. */
const ST_SETUP_NOISE = new Set(['the', 'of', 'on', 'for', 'and', 'et', 'al', 'pdf', 'guide', 'study', 'summary', 'outline', 'notes', 'manual', 'recipe', 'recipes', 'source', 'paper', 'reading', 'text', 'rf', 'rising', 'fellow', 'cas', 'exam', 'final', 'copy', 'ch', 'chapter', 'section', 'part', 'v1', 'v2']);

/** The paper a file's name names, as a paper is written: "Mack 1994 study guide.pdf" is "Mack (1994)", "teng_perkins_1996" is "Teng and Perkins (1996)"; '' when it has no name with a year. */
function stSetupPaperOf(fileName) {
  const words = stUnitStem(fileName).split(/[^\p{L}\p{N}'’&]+/u).filter(Boolean);
  const at = words.findIndex((w) => /^(?:19|20)\d\d[a-z]?$/i.test(w));
  if (at < 0) return '';
  const etAl = words.slice(0, at).some((w, i, all) => /^al$/i.test(w) && /^et$/i.test(all[i - 1] || ''));
  const names = words.slice(0, at).filter((w) => /\p{L}/u.test(w) && !ST_SETUP_NOISE.has(w.toLowerCase()) && !/^\d+$/.test(w));
  // Names written before the year: three at most, the nearest to it.
  const near = names.slice(-3).map((w) => (w === w.toLowerCase() || w === w.toUpperCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w)).filter((w) => w !== '&');
  if (!near.length) return '';
  return `${near.length === 1 ? near[0] : `${near.slice(0, -1).join(', ')} and ${near[near.length - 1]}`}${etAl ? ' et al.' : ''} (${words[at]})`;
}

/** The names in the name of a guide that says no year: "Clark Summary.pdf" is "Clark"; '' when nothing is left. */
function stSetupNamesOf(fileName) {
  const words = stUnitStem(fileName).split(/[^\p{L}'’]+/u).filter((w) => w.length > 1 && !ST_SETUP_NOISE.has(w.toLowerCase()));
  return words.length && words.length <= 3 ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : '';
}

/** What to call a subject by its folder's path: the part that names an exam, else the last. */
function stSetupNameOf(folder) {
  const parts = String(folder || '').split('/').filter(Boolean);
  return parts.find((p) => /exam|\d/i.test(p)) || parts[parts.length - 1] || '';
}

/** Is this page the notes of this paper, by its title: nothing in it but the paper's name and words like "notes". A question about the paper is not. */
function stSetupIsNotes(title, paperName) {
  const left = stUnitStem(title).split(/[^\p{L}\p{N}'’&]+/u).filter((w) => w && !ST_SETUP_NOISE.has(w.toLowerCase())).join(' ');
  const key = stProgressFold(left);
  return !!key && (key === stProgressFold(paperName) || key === stProgressBare(paperName));
}

/** Papers put in the order a workbook takes them (`groups`: its groups' labels in order); those it does not name keep their place after. */
function stSetupOrder(papers, groups) {
  const at = new Map();
  groups.forEach((label, i) => { const k = stProgressMatch(papers, [{ label }]).matched.findIndex((m) => m.length); if (k >= 0 && !at.has(k)) at.set(k, i); });
  return papers.map((p, i) => ({ p, i })).sort((a, b) => (at.has(a.i) ? at.get(a.i) : 1e6) - (at.has(b.i) ? at.get(b.i) : 1e6) || a.i - b.i).map((x) => x.p);
}

/** Papers in the order he put them himself (`own`: their names), else the one the workbooks take (`groups`); with neither, as they are. One his order does not name comes after. */
function stSetupInOrder(papers, { own = [], groups = [] } = {}) {
  if (!own.length) return groups.length ? stSetupOrder(papers, groups) : papers;
  const at = (p) => { const i = own.indexOf(p.name); return i < 0 ? own.length : i; };
  return papers.map((p, i) => ({ p, i })).sort((a, b) => at(a.p) - at(b.p) || a.i - b.i).map((x) => x.p);
}

/**
 * The papers a folder's files name, in the order he had them before (`known`:
 * [{ name, section }], another subject's or this one's), then in the files'
 * order: [{ name, section }]. Files of the whole exam name none; two ways of
 * writing one paper are one.
 */
function stSetupPapers(files, known = [], dirs = {}) {
  const out = []; const have = new Set();
  const names = (files || []).filter((f) => ['pdf', 'md', 'markdown', 'docx', 'txt'].includes(stMaterialExt(f.name)) && !stMaterialWholeKind(f.name)).map((f) => f.name);
  const guides = new Set((files || []).filter((f) => stMaterialKindIn(f, dirs) === 'guide').map((f) => f.name));
  for (const p of known) {
    const key = stProgressFold(p.name);
    if (!have.has(key) && names.some((n) => stMaterialPaperOf(n, [p]))) { have.add(key); out.push({ name: p.name, section: p.section || '' }); }
  }
  // The files that say a year first; then a guide with none ("Clark Summary.pdf") is a paper unless one of its name is there.
  for (const n of [...names.filter(stSetupPaperOf), ...names.filter((x) => !stSetupPaperOf(x) && guides.has(x))]) {
    if (stMaterialPaperOf(n, out)) continue;
    const name = stSetupPaperOf(n) || stSetupNamesOf(n);
    const key = stProgressFold(name);
    if (name && !have.has(key)) { have.add(key); out.push({ name, section: '' }); }
  }
  return out;
}

/** The folder of a subject's materials among all files of the workspace ([{ name, rel }]): the deepest one that holds nearly every file that names a paper or is of a whole exam; '' when fewer than three do. */
function stSetupFolderOf(files) {
  const mine = (files || []).filter((f) => f.rel.includes('/') && (stMaterialWholeKind(f.name) || stSetupPaperOf(f.name) || stMaterialPaperKind(f.name) === 'guide'));
  if (mine.length < 3) return '';
  const count = new Map();
  for (const f of mine) { const parts = f.rel.split('/').slice(0, -1); for (let i = 1; i <= parts.length; i++) { const d = parts.slice(0, i).join('/'); count.set(d, (count.get(d) || 0) + 1); } }
  return [...count].filter(([, n]) => n >= mine.length * 0.8).sort((a, b) => b[0].split('/').length - a[0].split('/').length || b[1] - a[1])[0]?.[0] || '';
}

/** The folders that hold only study guides and only sources, by what is in them: { guides, source }, '' for one that is not plain (a folder with both says nothing). */
function stSetupDirsOf(files) {
  const by = new Map();
  for (const f of files || []) {
    if (!f.rel.includes('/') || stMaterialWholeKind(f.name) || !['pdf', 'docx', 'md', 'markdown', 'txt'].includes(stMaterialExt(f.name))) continue;
    const kind = stMaterialPaperKind(f.name);
    if (kind === 'recipes' || (kind === 'source' && !stSetupPaperOf(f.name))) continue;
    const dir = f.rel.slice(0, f.rel.lastIndexOf('/'));
    if (!by.has(dir)) by.set(dir, { guide: 0, source: 0 });
    by.get(dir)[kind] += 1;
  }
  const only = (kind, other) => [...by].filter(([, n]) => n[kind] > 1 && !n[other]).sort((a, b) => b[1][kind] - a[1][kind])[0]?.[0] || '';
  return { guides: only('guide', 'source'), source: only('source', 'guide') };
}

/** Which of his databases holds his questions ([{ id, title, mapping }]): the one with an answer column, by its name when several have one; '' when that does not settle it. */
function stSetupQuestionsOf(databases) {
  const able = (databases || []).filter((d) => d.mapping && d.mapping.answer);
  const named = able.filter((d) => /question|concept|quiz/i.test(d.title || ''));
  return named.length === 1 ? named[0].id : !named.length && able.length === 1 ? able[0].id : '';
}
