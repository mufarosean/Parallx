// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 29b: WHAT THE PLAN PLACES — read from the subject
// ═══════════════════════════════════════════════════════════════════════════════
//
// What 17-placing-model.js cuts into the days: the subject's units in their
// order, each with its guide's pages (the Units column Guide Pages, filled
// here from the guide PDF's page count while it is empty; a number he types
// stays), its problems and the hard ones among them (what the tools report
// to Study's Progress), and the practice exams of its Materials. Read when a
// plan is worked out; nothing here runs while Study is off.

/** Page counts read from guide PDFs, by path: each guide is read once a run. */
const _stGuidePages = new Map();

async function stGuidePagesOf(path) {
  if (_stGuidePages.has(path)) return _stGuidePages.get(path);
  let n = 0;
  try {
    // The reader's own count: a guide with little text (pictures, a scan) still has its pages.
    const electron = electronBridge();
    const res = electron && electron.document && electron.document.extractText ? await electron.document.extractText(path) : null;
    n = res && !res.error ? (Number(res.metadata && res.metadata.pageCount) || (Array.isArray(res.pageTexts) ? res.pageTexts.length : 0)) : 0;
  } catch { n = 0; }
  _stGuidePages.set(path, n);
  return n;
}

/** A unit's guide in its Material: the first PDF whose name says guide or summary. */
function stUnitGuideOf(material, root) {
  return stUnitItems(material, root).find((it) => it.kind === 'file' && stMaterialExt(it.name) === 'pdf' && stMaterialPaperKind(it.name) === 'guide') || null;
}

/**
 * The plan's material: { units: [{ name, pages, problems, hard }], exams:
 * [names] }, or null when the subject cannot be read. Fills Guide Pages where
 * it is empty and the unit has a guide (one write for all), which makes the
 * plan work itself out again with the counts.
 */
async function stPlanPlacing(subjectId, st) {
  const door = stSubjectDoor();
  const row = await db.get('SELECT * FROM st_subjects WHERE id = ?', [Number(subjectId) || 0]);
  if (!door || !row) return null;
  const subject = stRowToSubject(row);
  let rows = [];
  try { rows = (await door.listRows(subject.unitsDb)) || []; } catch { return null; }
  const order = (r) => { const n = Number((r.values || {}).Order); return Number.isFinite(n) && (r.values || {}).Order !== '' && (r.values || {}).Order != null ? n : Infinity; };
  const sorted = rows.map((r, i) => ({ r, i })).filter((x) => String(x.r.title || '').trim()).sort((a, b) => (order(a.r) - order(b.r)) || (a.i - b.i)).map((x) => x.r);
  const root = stWorkspaceRoot();
  const fill = [];
  const units = [];
  // The tools' reports are read once something wants them; a plan does (they come in after, and place the work again).
  stProgressWant();
  const progress = stProgressOfSubject(subject.id);
  const poor = ST_PROGRESS_STATES.indexOf('poor');
  for (const r of sorted) {
    const v = r.values || {};
    let pages = Math.floor(Number(stPlanCell(v, 'Guide Pages')) || 0);
    if (!pages) {
      const guide = stUnitGuideOf(v[ST_UNIT_MATERIAL], root);
      const path = guide ? (guide.abs || stSubjectFolderPath(guide.rel)) : '';
      if (path) { if (st) stPlanLive(st); pages = await stGuidePagesOf(path); if (pages) fill.push({ pageId: r.pageId, values: { 'Guide Pages': pages } }); }
    }
    const name = String(r.title).trim();
    const prow = progress ? progress.rows.find((x) => stSubjectSameName(x.name, name)) : null;
    const problems = prow ? prow.kinds.filter((k) => k.kind === 'Problems') : [];
    units.push({
      name, pages,
      problems: problems.reduce((a, k) => a + k.counts.reduce((x, y) => x + y, 0), 0),
      hard: problems.reduce((a, k) => a + (k.counts[poor] || 0), 0),
    });
  }
  if (fill.length) { if (st) stPlanLive(st); await door.updateRows(subject.unitsDb, fill).catch(() => {}); }
  const exams = (await stSubjectWholeFiles(subject)).filter((f) => f.kind === 'exam').map((f) => stUnitStem(f.name));
  return { units, exams };
}
