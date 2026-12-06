// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 27x: EXPORT TO A DATABASE… — the subject's papers as a canvas table,
// only when he asks
// ═══════════════════════════════════════════════════════════════════════════════
//
// Study keeps its subjects on its own record; nothing of them is in the
// canvas until he asks for it. Export to a Database… asks first (a dialog
// that says what will be made); confirmed, it makes one database for the
// subject (a row a paper, its section and its place in the order) and
// remembers it (st_subjects.export_db). Run again, it fills the same
// database: a paper with no row yet gets one, a row whose section or order
// changed is brought up to date, and nothing is added twice. A row is its
// paper's by the paper's id (its Paper ID column): a paper renamed renames
// its row, a paper removed marks its row Removed (never deleted, the row is
// his). A database he put in the Trash is made again. What the export still has to do is worked
// out in 18-papers-model.js (stPaperExportPlan).

/** The dialog open now: { subjectId, dialog, busy }, or null. */
let _stExportAsk = null;

/** The columns of an exported database, after its title column (each paper's name). */
const ST_EXPORT_COLUMNS = [{ name: 'Section', type: 'text', width: 260 }, { name: 'Order', type: 'number', width: 80 }, { name: ST_EXPORT_ID, type: 'number', width: 90 }, { name: ST_EXPORT_REMOVED, type: 'checkbox', width: 80 }];

/** Make or fill the subject's database: { id, made, added, updated }. */
async function stExportPapers(subjectId) {
  const door = stSubjectDoor();
  if (!door) throw new Error('Databases cannot be made here: the canvas is not running.');
  const s = await db.get('SELECT id, name, export_db FROM st_subjects WHERE id = ?', [Number(subjectId) || 0]);
  if (!s) throw new Error('That subject is no longer in Study.');
  let info = s.export_db ? await door.get(String(s.export_db)).catch(() => null) : null;
  let made = false;
  if (!info || info.trashed) {
    info = await door.create({ title: `${s.name} Papers`, columns: ST_EXPORT_COLUMNS });
    await db.run('UPDATE st_subjects SET export_db = ? WHERE id = ?', [String(info.id), s.id]);
    made = true;
  } else {
    await door.ensureColumns(info.id, ST_EXPORT_COLUMNS);
  }
  const all = await stRecPapers(s.id, { removed: true });
  const plan = stPaperExportPlan(all.filter((p) => !p.removed), await door.listRows(info.id), all.filter((p) => p.removed));
  if (plan.add.length) await door.addRows(info.id, plan.add);
  if (plan.update.length) await door.updateRows(info.id, plan.update);
  return { id: String(info.id), made, added: plan.add.length, updated: plan.update.length };
}

function stExportClose() {
  const a = _stExportAsk;
  _stExportAsk = null;
  if (a && a.dialog) a.dialog.close();
}

/**
 * Export to a Database…: the dialog on the subject (its id; else the one
 * Papers shows, else the only one, else his pick). 'confirm' is the
 * dialog's own button.
 */
async function stCmdExportToDatabase(arg) {
  if (arg === 'confirm') return stExportConfirm();
  const s = arg != null && arg !== '' ? await stPickSubject(arg) : await stPickSubject(null, 'Export which subject?');
  if (!s) return false;
  stExportClose();
  const row = await db.get('SELECT export_db FROM st_subjects WHERE id = ?', [s.id]);
  const papers = await stRecPapers(s.id);
  const again = !!(row && row.export_db);
  const ask = { subjectId: s.id, dialog: null, busy: false, why: null };
  ask.dialog = _api.ui.showDialog({
    id: 'study.export',
    title: 'Export to a Database',
    description: again
      ? `The database made for ${s.name} before is brought up to date: a paper with no row gets one, a renamed paper's row takes its name, a removed paper's row is marked Removed, and no row is added twice. Its other rows and columns stay as they are.`
      : `A database is made in your pages for ${s.name}: a row for each of its ${papers.length} ${papers.length === 1 ? 'paper' : 'papers'}, with its section and its place in the order. Study keeps the subject as before; run it again to bring the database up to date.`,
    primary: { label: again ? 'Export Again' : 'Export', icon: 'database', command: 'study.exportToDatabase', args: ['confirm'] },
    onClose: () => { if (_stExportAsk === ask) _stExportAsk = null; },
  });
  _stExportAsk = ask;
  ask.why = _api.ui.createBlock(ask.dialog.body, 'div', { className: 'st-ask__why', attrs: { role: 'alert' } });
  return true;
}

async function stExportConfirm() {
  const ask = _stExportAsk;
  if (!ask || ask.busy) return false;
  ask.busy = true;
  try {
    const r = await stExportPapers(ask.subjectId);
    stExportClose();
    const words = r.made ? `Database made, with ${r.added} ${r.added === 1 ? 'row' : 'rows'}.` : r.added || r.updated ? `Database brought up to date: ${r.added} added, ${r.updated} changed.` : 'The database was already up to date.';
    stSay(words);
    // Said where he is; made now, the message offers to open it (he stays on Papers, his sidebar on Study, until he asks).
    const go = r.made ? [{ title: 'Open Database' }] : [];
    void Promise.resolve(_api.window.showInformationMessage(words, ...go)).then((pick) => {
      if (pick && pick.title === 'Open Database') return _api.commands.executeCommand('canvas.openPage', r.id);
      return undefined;
    }).catch(() => { /* the pages' own sidebar lists it */ });
    return true;
  } catch (err) {
    ask.busy = false;
    if (!stIsStopped(err) && ask.why) ask.why.textContent = stSentence(stErrText(err));
    return false;
  }
}
