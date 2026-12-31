// ═════════════════════════════════════════════════════════════════════
// SECTION 77: THE BANK, FOR THE CHAT — where he stands, his work, his notes
// ═════════════════════════════════════════════════════════════════════
//
// Three chat tools that read, and change nothing: every question with how it
// last went (study_progress), one question with his own work on it
// (study_work: the cells of a problem's sheet, or the answer he gave), and
// the notes he wrote on questions (study_notes). Problems and conceptual
// questions alike. The rows are the bank's own (stBankRows, 24-bank.js).

/** Every question of every subject once, problems of no subject included, and the papers' names: { rows, paperName }. */
async function stEveryBankRow() {
  const names = new Map((await db.all('SELECT id, name FROM st_papers WHERE removed = 0')).map((r) => [Number(r.id), r.name]));
  const rows = new Map();
  for (const s of await stListSubjects()) {
    for (const r of await stBankRows(s.id)) {
      const had = rows.get(r.id);
      // One that several subjects have is told by the one that has it on a paper.
      if (!had || (!had.paperId && r.paperId)) rows.set(r.id, { ...r, subjectId: s.id });
    }
  }
  if (!rows.size) {
    const RATED = { easy: 'good', medium: 'middling', hard: 'poor' };
    for (const p of await stListProblems()) {
      rows.set(p.id, { id: p.id, title: p.title, kind: 'problem', paperId: p.paperId, state: RATED[p.rating] || 'rest', at: p.ratedAt, started: p.open && p.worked, starred: p.starred, tags: p.tags, source: p.source, sourceLabel: p.sourceLabel, exam: p.source === 'exam' ? p.groupLabel || 'Practice Exam' : '', subjectId: 0 });
    }
  }
  return { rows: [...rows.values()], paperName: (id) => names.get(Number(id)) || '' };
}

const stBankStateWord = (r) => (r.state === 'rest' && r.started ? 'in progress' : r.state === 'rest' ? 'not tried yet' : stBankWord(r).toLowerCase());

/** PURE. How many of a set stand where: "12 problems: 3 easy, 2 hard, 7 not tried yet". */
function stBankTally(rows) {
  const parts = [];
  for (const [kind, one, many] of [['problem', 'problem', 'problems'], ['question', 'question', 'questions']]) {
    const mine = rows.filter((r) => r.kind === kind);
    if (!mine.length) continue;
    const by = new Map();
    for (const r of mine) { const w = stBankStateWord(r); by.set(w, (by.get(w) || 0) + 1); }
    parts.push(`${mine.length} ${mine.length === 1 ? one : many}: ${[...by].map(([w, n]) => `${n} ${w}`).join(', ')}`);
  }
  return parts.join('; ');
}

/** The questions a listing holds at once. */
const ST_BANK_LISTED = 150;

/** PURE. The bank as a chat model reads it: by paper, by tag, then the questions themselves from `from`. */
function stBankReport(rows, paperName, { from = 0 } = {}) {
  if (!rows.length) return 'Study holds no questions yet.';
  const group = (keysOf) => {
    const by = new Map();
    for (const r of rows) for (const k of keysOf(r)) { if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    return [...by].sort((a, b) => b[1].length - a[1].length);
  };
  const lines = [stBankTally(rows), '', 'By paper (how each question last went):'];
  for (const [name, mine] of group((r) => [r.exam || paperName(r.paperId) || 'No paper'])) lines.push(`- ${name}: ${stBankTally(mine)}`);
  const tags = group((r) => r.tags);
  if (tags.length) { lines.push('', 'By tag:'); for (const [tag, mine] of tags) lines.push(`- #${tag}: ${stBankTally(mine)}`); }
  const shown = rows.slice(from, from + ST_BANK_LISTED);
  lines.push('', `Questions${shown.length < rows.length ? ` ${from + 1} to ${from + shown.length} of ${rows.length}` : ''}:`);
  for (const r of shown) {
    const bits = [r.kind === 'problem' ? 'problem' : 'conceptual', r.exam || paperName(r.paperId), stBankStateWord(r), r.at ? stSubjectLocalDateTime(r.at).slice(0, 10) : '', r.starred ? 'starred' : '', r.tags.map((t) => `#${t}`).join(' ')];
    lines.push(`- [id ${r.id}] "${stTruncate(String(r.title || '').replace(/\s+/g, ' ').trim(), 160)}": ${bits.filter(Boolean).join(' · ')}`);
  }
  if (from + shown.length < rows.length) lines.push(`Call study_progress again with from: ${from + shown.length} for the next ones.`);
  return lines.join('\n');
}

/** PURE. His notes, newest first: [{ id, title, note, at, … a bank row's }]. */
function stNotesReport(noted, paperName, total) {
  if (!noted.length) return 'No notes yet: none of the questions carries one.';
  const lines = [`${noted.length} of ${total} questions carry a note he wrote, newest first:`];
  for (const r of noted.slice().sort((a, b) => b.noteAt - a.noteAt)) {
    const bits = [r.exam || paperName(r.paperId), stBankStateWord(r), r.starred ? 'starred' : '', r.tags.map((t) => `#${t}`).join(' ')].filter(Boolean).join(' · ');
    lines.push(`- [id ${r.id}] "${stTruncate(String(r.title || '').replace(/\s+/g, ' ').trim(), 160)}" (${bits}), noted ${stSubjectLocalDateTime(r.noteAt).slice(0, 10)}:`, `  ${String(r.note).trim().replace(/\s*\n\s*/g, ' / ')}`);
  }
  return lines.join('\n');
}

/** Lines of cells a report shows at once. */
const ST_CELLS_SHOWN = 500;
/** PURE. A sheet's cells from line `from`, saying what is left out and how to read on. */
function stCellsPage(json, from = 0) {
  const all = stSheetCellsText(json, Infinity).split('\n').filter(Boolean);
  if (!all.length) return '';
  const shown = all.slice(from, from + ST_CELLS_SHOWN);
  const end = from + shown.length;
  return [...shown, ...(from || end < all.length ? [`[${shown.length ? `Lines ${from + 1} to ${end}` : 'Nothing'} of ${all.length}.${end < all.length ? ` Call study_work again with cellsFrom: ${end} for the next ones.` : ''}]`] : [])].join('\n');
}

/** A problem with his latest work on it, its solution and his note. */
async function stProblemReport(p, cellsFrom) {
  const [sheet, work] = await Promise.all([stProblemSheet(p.id), stLatestSheetWork(p.id)]);
  const how = work && (work.completed ? `rated ${work.rating || 'by nothing'}` : 'in progress');
  return [
    `Problem [id ${p.id}] "${p.title}"${p.sourceLabel ? ` (${p.sourceLabel}${p.sourcePage ? `, p. ${p.sourcePage}` : ''})` : ''}`,
    `\nQUESTION:\n${p.question || '(on the sheet)'}`,
    work ? `\nHIS WORK (${how}; "cell: value (formula)", the sheet's own cells included):\n${stCellsPage(work.work, cellsFrom) || '(the sheet is empty)'}` : '\nHIS WORK: none yet.',
    `\nTHE SHEET WITH ITS WORKED SOLUTION:\n${stCellsPage((sheet && (sheet.solution || sheet.workbook)) || '', cellsFrom) || '(no solution)'}`,
    p.note ? `\nHIS NOTE ON IT:\n${p.note}` : '',
  ].filter(Boolean).join('\n');
}

/** A conceptual question with the answers he gave it, its answer and his note. */
async function stQuestionReport(q) {
  const rows = await db.all('SELECT * FROM st_session_items WHERE question_id = ? AND answered_at > 0 ORDER BY answered_at DESC LIMIT 5', [q.id]);
  const material = q.materialId ? await stGetMaterial(q.materialId).catch(() => null) : null;
  const note = await db.get('SELECT note FROM st_question_notes WHERE question_id = ?', [q.id]);
  const item = rows.length ? stRowToSessionItem(rows[0]) : null;
  const m = stMissOf(q, item, { material });
  return [
    `Question [id ${q.id}]${m.where ? ` (${m.where})` : ''}`,
    `\nQUESTION:\n${m.question}${q.format === 'mc' ? `\n${q.options.map((o) => `- ${o}`).join('\n')}` : ''}`,
    rows.length ? `\nHIS ANSWERS, newest first:\n${rows.map(stRowToSessionItem).map((i) => `- ${stSubjectLocalDateTime(i.answeredAt).slice(0, 10)} (${i.status}): ${stTruncate(stHisAnswer(i, q).replace(/\s+/g, ' ').trim(), 1200) || '(nothing)'}`).join('\n')}` : '\nHIS ANSWERS: none on record.',
    `\n${m.typed ? 'MODEL ANSWER' : 'RIGHT ANSWER'}:\n${m.right || '(none stored)'}`,
    m.missed.length ? `\nPOINTS MISSED LAST TIME: ${m.missed.join('; ')}` : '',
    m.quote ? `\nSOURCE: "${m.quote}"` : '',
    note && note.note ? `\nHIS NOTE ON IT:\n${note.note}` : '',
  ].filter(Boolean).join('\n');
}

const stWholeArg = (v) => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null; };
const stGivenArg = (v) => v !== undefined && v !== null && v !== '';

async function stWorkTool(args) {
  const id = stWholeArg(args?.id);
  const title = typeof args?.title === 'string' ? args.title.trim() : '';
  const from = stGivenArg(args?.cellsFrom) ? stWholeArg(args.cellsFrom) : 0;
  if (stGivenArg(args?.id) && id === null) return { content: `id must be the number study_progress lists, not ${JSON.stringify(args.id)}.`, isError: true };
  if (from === null) return { content: `cellsFrom must be a whole number, not ${JSON.stringify(args.cellsFrom)}.`, isError: true };
  let want = id;
  if (want === null && title) {
    const { rows } = await stEveryBankRow();
    const said = title.toLowerCase();
    const exact = rows.filter((r) => String(r.title).trim().toLowerCase() === said);
    const named = exact.length ? exact : rows.filter((r) => String(r.title).toLowerCase().includes(said));
    if (named.length > 1) return { content: `${named.length} questions match "${title}". Call again with the id of one:\n${named.slice(0, 20).map((r) => `- [id ${r.id}] "${stTruncate(r.title, 160)}"`).join('\n')}${named.length > 20 ? `\n- and ${named.length - 20} more` : ''}`, isError: true };
    want = named.length ? named[0].id : null;
  }
  const q = want !== null ? await stGetQuestion(want) : null;
  if (!q) return { content: `${id !== null || title ? `No question matches ${id !== null ? `id ${id}` : `"${title}"`}.` : 'Pass an id or a title.'} study_progress lists them.`, isError: true };
  if (q.format !== 'sheet') return { content: await stQuestionReport(q) };
  const [p] = await stListProblems({ ids: [q.id], includeHidden: true });
  return { content: await stProblemReport(p, from) };
}

function registerBankChat(context) {
  if (!_api.chat?.registerTool) return;
  const tool = (name, description, properties, read, what) => context.subscriptions.push(_api.chat.registerTool(name, {
    description, parameters: { type: 'object', properties }, requiresConfirmation: false,
    handler: async (args) => { try { return await read(args); } catch (err) { return { content: `Could not read ${what}: ${err?.message || err}`, isError: true }; } },
  }));
  tool('study_progress',
    'Read every question in Study, problems worked on a sheet and conceptual ones, with its paper, tags and how it last went, and the same counted by paper and by tag. Use it to say what the user has practised, what is there, or where they are weak. Read-only.',
    { from: { type: 'number', description: 'Questions to skip in the listing, to read on in a long one.' } },
    async (args) => { const { rows, paperName } = await stEveryBankRow(); return { content: stBankReport(rows, paperName, { from: stWholeArg(args?.from) || 0 }) }; }, 'the questions');
  tool('study_work',
    "See the user's own work on one question: for a problem every cell of their sheet (values and formulas) and the worked solution, for a conceptual question the answers they gave and the model answer; with their note on it. Use it when they ask about their work, want help part way, or ask how their answer compares. Read-only.",
    {
      id: { type: 'number', description: 'The question by its id, as study_progress lists it.' },
      title: { type: 'string', description: 'Its title, or a part only one question has, when the id is unknown.' },
      cellsFrom: { type: 'number', description: 'Lines of cells to skip, to read on in a long sheet.' },
    }, stWorkTool, 'the question');
  tool('study_notes',
    'Every note the user wrote on a question in Study, newest first, with the question, its paper, tags and how it last went. Use it when asked what the notes say, what keeps coming up or what to go over again. Read-only.',
    {}, async () => {
      const [{ rows, paperName }, notes] = await Promise.all([stEveryBankRow(), db.all("SELECT question_id, note, updated_at FROM st_question_notes WHERE note <> ''")]);
      const byId = new Map(notes.map((n) => [Number(n.question_id), n]));
      const noted = rows.filter((r) => byId.has(r.id)).map((r) => ({ ...r, note: byId.get(r.id).note, noteAt: Number(byId.get(r.id).updated_at) || 0 }));
      return { content: stNotesReport(noted, paperName, rows.length) };
    }, 'the notes');
}
