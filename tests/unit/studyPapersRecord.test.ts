// studyPapersRecord.test.ts — Papers on Study's own record (piece 3 of the
// rebuild): New Subject (27-subject-record.js), what he does to a paper on
// Papers (62-papers.js), Export to a Database… (27-export.js), a session's
// answers on the questions' own rows (27-subject-record.js), what an older
// subject's Questions database said carried over once (21-record-import.js)
// and Remove Subject, through the generated main.js against SQLite with every
// migration and the in-memory door of tests/unit/fixtures/studyDoor.ts, which
// counts every write made to the canvas.
//
// What is held here: New Subject makes no canvas page or database, one paper
// per file of its folder; a paper added, renamed, removed (and put back by
// Undo), moved within its section, given a file and its guide's pages, all on
// the record; the export asks first, makes one database once, fills it again
// with nothing added twice, and makes it again when it is in the Trash; an
// answer adds one attempt to its question, a changed verdict corrects it and
// the same verdict told again changes nothing; an older subject's own counts
// come over once; Remove Subject writes nothing to the canvas and leaves an
// exported database where it is.
//
// And what his old subject (carried from the canvas once) needs of it: what
// he changes on Papers is never pulled back from the canvas, whatever state
// its other databases are in; papers made from his questions' names are made
// once and known by id after; Study… on a renamed paper finds its questions;
// an export follows a rename and marks a removal on the same row; counts
// Study made before his Questions database could be read are added to it.

import { describe, it, expect, afterEach } from 'vitest';
import { studyHarness, type Study } from './fixtures/studyDoor';
import { makeOldSubject, OLD_SUBJECT_NAMES } from './fixtures/studyOldSubject';

const NAMES = [
  '__testables', ...OLD_SUBJECT_NAMES, 'stCreateSubjectRecord', 'stSubjectsReset', 'stRemoveSubject', 'stSubjectScope', 'stFixedScopeQuestions', 'stCreateSession', 'stAddSessionItems', 'stAnswerItem',
  'stQuestionsReconcile', 'stInsertQuestions', 'stImportedToQuestion', 'stRecordImport', 'stActivation',
  'stPapersAdd', 'stPapersRename', 'stPapersRemove', 'stPapersMove', 'stPapersAttach', 'stPapersSetPages', 'stRecPapers', 'stRecPaperFiles',
  'stPapersAttachNotes', 'stPapersItems', 'stPapersOpenItem', 'stPapersDetach', 'stPaperMenuItems', 'stRecPaper',
  'stExportPapers', 'stCmdExportToDatabase', 'stUnitInternalIds', 'stUnitCandidates', 'stQuestionsTiePapers', 'stCmdAttachQuestions', 'stRecordImportReset', 'stCmdNewSubject',
];
let live: Study | null = null;
afterEach(() => { live?.stSubjectsReset(); live = null; });

const FILES = ['Mack 1994 - Measuring the Variability.pdf', 'Clark 2003 - LDF Curve Fitting.pdf', 'Brosius 1993 - Loss Development.pdf'];

function harness() {
  const h = studyHarness(NAMES);
  live = h.S;
  const toasts: any[] = [];
  const dialogs: any[] = [];
  const commands: any[][] = [];
  const said: string[] = [];
  h.api.workspace.fs.readdir = async (uri: any) => (/Readings$/.test(String(uri && (uri.fsPath || uri.path || uri))) ? FILES.map((name) => ({ name, type: 1 })) : []);
  h.api.ui = {
    showUndoToast: (o: any) => { toasts.push(o); return { dispose() {} }; },
    showDialog: (o: any) => { const d = { ...o, body: {}, closed: false, close() { d.closed = true; } }; dialogs.push(d); return d; },
    createBlock: () => ({}),
  };
  h.api.window = { showInformationMessage: async (m: string, ...actions: any[]) => { said.push(m); return actions[0]; }, showInputBox: async () => undefined, showQuickPick: async () => undefined };
  h.api.commands = { executeCommand: async (...a: any[]) => { commands.push(a); } };
  const papers = async (sid: number) => (await h.S.stRecPapers(sid)).map((p: any) => p.name);
  return { ...h, toasts, dialogs, commands, said, papers };
}

describe('New Subject on the record', () => {
  it('makes no canvas page or database, and one paper per file of its folder, each holding its file', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    expect(h.writes).toEqual([]);
    expect(h.one('SELECT name, page_id, units_db, questions_db, log_db FROM st_subjects')).toEqual({ name: 'Exam 7', page_id: '', units_db: '', questions_db: '', log_db: '' });
    expect(await h.papers(s.id)).toEqual(['Brosius 1993 - Loss Development', 'Clark 2003 - LDF Curve Fitting', 'Mack 1994 - Measuring the Variability']);
    const mack = (await h.S.stRecPapers(s.id)).find((p: any) => p.name.startsWith('Mack'));
    expect((await h.S.stRecPaperFiles(s.id, mack.id)).map((f: any) => f.path)).toEqual(['Readings/Mack 1994 - Measuring the Variability.pdf']);
    // Its bank is the subject's, and the import has nothing to carry for it.
    expect(h.one('SELECT kind, provider_id FROM st_banks WHERE id = ?', s.bankId)).toEqual({ kind: 'subject', provider_id: `subject:${s.id}` });
    expect(await h.S.stRecordImport(h.S.stActivation())).toMatchObject({ changed: false });
    expect(h.writes).toEqual([]);
  });

  it('with no folder, a subject with no papers yet', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 9' });
    expect(await h.papers(s.id)).toEqual([]);
    await expect(h.S.stCreateSubjectRecord({ name: '  ' })).rejects.toThrow(/name/);
  });
});

describe('a paper on Papers', () => {
  it('is added after every other, once by its name, and renamed as the same paper', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    const id = await h.S.stPapersAdd(s.id, 'Friedland (2010)');
    expect(id).toBeGreaterThan(0);
    expect((await h.papers(s.id)).at(-1)).toBe('Friedland (2010)');
    expect(await h.S.stPapersAdd(s.id, 'friedland (2010)')).toBe(0);
    expect(h.said.at(-1)).toMatch(/already a paper/);
    expect(await h.S.stPapersRename(id, 'Friedland (2010), Chapter 7')).toBe(true);
    expect(h.one('SELECT id, name FROM st_papers WHERE id = ?', id)).toEqual({ id, name: 'Friedland (2010), Chapter 7' });
    // A name another paper has is refused.
    expect(await h.S.stPapersRename(id, 'Brosius 1993 - Loss Development')).toBe(false);
    expect(h.writes).toEqual([]);
  });

  it('removed is off Papers with its files kept, and Undo puts it back where it was', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    const before = await h.papers(s.id);
    const clark = (await h.S.stRecPapers(s.id)).find((p: any) => p.name.startsWith('Clark'));
    expect(await h.S.stPapersRemove(clark.id)).toBe(true);
    expect(await h.papers(s.id)).toEqual(before.filter((n: string) => !n.startsWith('Clark')));
    expect(h.one('SELECT COUNT(*) AS n FROM st_paper_files WHERE paper_id = ?', clark.id).n).toBe(1);
    expect(h.toasts).toHaveLength(1);
    expect(h.toasts[0].message).toBe(`${clark.name} removed`);
    await h.toasts[0].undo();
    expect(await h.papers(s.id)).toEqual(before);
    expect(await h.S.stPapersRemove(999)).toBe(false);
  });

  it('moves within its section, by a place or to one, and not past its ends', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    const ps = await h.S.stRecPapers(s.id);
    expect(await h.S.stPapersMove(ps[2].id, { by: -1 })).toBe(true);
    expect(await h.papers(s.id)).toEqual([ps[0].name, ps[2].name, ps[1].name]);
    expect(await h.S.stPapersMove(ps[2].id, { to: 0 })).toBe(true);
    expect(await h.papers(s.id)).toEqual([ps[2].name, ps[0].name, ps[1].name]);
    expect(await h.S.stPapersMove(ps[2].id, { by: -1 })).toBe(false);
  });

  it('is given a guide that is added to the one before and becomes the one its door opens, and the guide\'s pages', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
    const id = await h.S.stPapersAdd(s.id, 'Mack (1994)');
    expect(await h.S.stPapersAttach(id, 'guide', 'Guides/Mack guide.pdf')).toBe(true);
    expect(await h.S.stPapersAttach(id, 'guide', 'Guides/Mack summary.pdf')).toBe(true);
    expect(await h.S.stPapersAttach(id, 'source', 'Readings/Mack 1994.pdf')).toBe(true);
    // Each attached last comes first (its door opens it); the guide before stays.
    expect(h.all('SELECT kind, path FROM st_paper_files WHERE paper_id = ? ORDER BY ord, id', id)).toEqual([{ kind: 'source', path: 'Readings/Mack 1994.pdf' }, { kind: 'guide', path: 'Guides/Mack summary.pdf' }, { kind: 'guide', path: 'Guides/Mack guide.pdf' }]);
    expect(await h.S.stPapersAttach(id, 'exam', 'x.pdf')).toBe(false);
    expect(await h.S.stPapersSetPages(id, 30.7)).toBe(true);
    expect(h.one('SELECT guide_pages FROM st_papers WHERE id = ?', id).guide_pages).toBe(30);
    expect(h.all("SELECT path, pages FROM st_paper_files WHERE paper_id = ? AND kind = 'guide' ORDER BY ord, id", id)).toEqual([{ path: 'Guides/Mack summary.pdf', pages: 30 }, { path: 'Guides/Mack guide.pdf', pages: 0 }]);
    expect(h.writes).toEqual([]);
  });

  it('holds every item it was given, each reachable from the paper open and taken off on its own with Undo; Make Notes Page only while it has no notes page', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
    const id = await h.S.stPapersAdd(s.id, 'Mack (1994)');
    await h.S.stPapersAttach(id, 'guide', 'Guides/Mack guide.pdf');
    await h.S.stPapersAttach(id, 'guide', 'Guides/Mack summary.pdf');
    await h.S.stPapersAttachNotes(id, 'page-one');
    await h.S.stPapersAttachNotes(id, 'page-two');
    const paper = await h.S.stRecPaper(id);
    const items = await h.S.stPapersItems(paper);
    expect(items.map((it: any) => [it.kind, it.label || '', it.pageId || it.path])).toEqual([
      ['notes', 'Main notes page', 'page-two'], ['guide', 'Mack summary.pdf', 'Guides/Mack summary.pdf'], ['guide', 'Mack guide.pdf', 'Guides/Mack guide.pdf'], ['notes', 'Earlier notes page', 'page-one'],
    ]);
    // Each opens.
    await h.S.stPapersOpenItem(id, items[3].key);
    expect(h.commands.at(-1)).toEqual(['canvas.openPage', 'page-one']);
    // One taken off, the others stay; Undo puts it back.
    expect(await h.S.stPapersDetach(id, items[2].key)).toBe(true);
    expect((await h.S.stPapersItems(paper)).map((it: any) => it.pageId || it.path)).toEqual(['page-two', 'Guides/Mack summary.pdf', 'page-one']);
    await h.toasts.at(-1).undo();
    expect((await h.S.stPapersItems(paper)).map((it: any) => it.pageId || it.path)).toEqual(['page-two', 'Guides/Mack summary.pdf', 'Guides/Mack guide.pdf', 'page-one']);
    // The menu: Make Notes Page only while it has none (the Notes door opens the one it has).
    const labels = (has: boolean) => h.S.stPaperMenuItems(paper, { first: true, last: true }, has).map((i: any) => i.label).filter(Boolean);
    expect(labels(true)).toEqual(expect.arrayContaining(['Attach Another Notes Page…']));
    expect(labels(true)).not.toContain('Make Notes Page');
    expect(labels(false)).toEqual(expect.arrayContaining(['Make Notes Page', 'Attach Notes Page…']));
    expect(h.writes).toEqual([]);
  });
});

describe('Export to a Database…', () => {
  it('while it writes, the button says Exporting… and cannot be pressed; a failure gives it back', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    await h.S.stCmdExportToDatabase(s.id);
    const btn: any = { textContent: 'Export', disabled: false, querySelector: () => null };
    const attrs: Record<string, string> = {};
    h.dialogs[0].element = { querySelectorAll: () => [btn], setAttribute: (k: string, v: string) => { attrs[k] = v; }, removeAttribute: (k: string) => { delete attrs[k]; } };
    const door = h.api.canvas.databases;
    const create = door.create;
    let seen: any = null;
    door.create = async () => { seen = { label: btn.textContent, disabled: btn.disabled, busy: attrs['aria-busy'] }; throw new Error('no room'); };
    expect(await h.S.stCmdExportToDatabase('confirm')).toBe(false);
    expect(seen).toEqual({ label: 'Exporting…', disabled: true, busy: 'true' });
    expect([btn.textContent, btn.disabled, attrs['aria-busy']]).toEqual(['Export', false, undefined]);
    door.create = create;
    expect(await h.S.stCmdExportToDatabase('confirm')).toBe(true);
  });

  it('a subject with a plan gets a second database, a row a task; the dialog and the message say so; again it adds nothing twice', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    const paper = (await h.S.stRecPapers(s.id))[0];
    h.sql.prepare("INSERT INTO st_plans (id, subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, imported_at) VALUES (1, ?, 'Spring', 1, '2020-01-06', '2999-02-01', 14, '{}', 1)").run(s.id);
    const task = h.sql.prepare("INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, minutes_planned, done_at, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, 1)");
    task.run('2020-01-06', paper.id, 'read', 'Read Brosius', 90, 0);
    task.run('2020-01-07', 0, 'exam', 'Sitting 1', 180, 5);
    await h.S.stCmdExportToDatabase(s.id);
    expect(h.dialogs[0].description).toMatch(/Its plan goes to a second database: a row for each of its 2 tasks/);
    expect(h.writes).toEqual([]);
    await h.S.stCmdExportToDatabase('confirm');
    expect(h.said.at(-1)).toBe('Papers database made, with 3 rows. Plan database made, with 2 rows.');
    const db = h.byTitle('Exam 7 Plan');
    expect(db.rows.map((r: any) => [r.title, r.values.Day, r.values.Paper, r.values.Kind, r.values.Minutes, r.values.Done])).toEqual([['Read Brosius', '2020-01-06', paper.name, 'Reading', 90, false], ['Sitting 1', '2020-01-07', '', 'Practice exam', 180, true]]);
    expect(h.one('SELECT export_plan_db FROM st_subjects').export_plan_db).toBe(db.id);
    // Study's own, like the papers database: not offered as a paper's notes.
    expect((await h.S.stUnitInternalIds()).has(db.id)).toBe(true);
    h.api.workspace.getCanvasPageTree = async () => [{ id: 'mine', title: 'My notes', children: [] }, { id: db.id, title: 'Exam 7 Plan', children: [{ id: 'row1', parentId: db.id, title: 'Read Brosius', children: [] }] }];
    expect((await h.S.stUnitCandidates()).filter((c: any) => c.kind === 'page').map((c: any) => c.label)).toEqual(['My notes']);
    expect(await h.S.stExportPapers(s.id)).toMatchObject({ made: false, added: 0, updated: 0, plan: { id: db.id, made: false, added: 0, updated: 0 } });
    h.sql.prepare("DELETE FROM st_tasks WHERE title = 'Sitting 1'").run();
    expect((await h.S.stExportPapers(s.id)).plan).toMatchObject({ added: 0, updated: 1 });
    expect(h.byTitle('Exam 7 Plan').rows.map((r: any) => [r.title, !!r.values.Removed])).toEqual([['Read Brosius', false], ['Sitting 1', true]]);
  });

  it('asks first and makes nothing until it is confirmed; then one database, a row a paper', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    expect(await h.S.stCmdExportToDatabase(s.id)).toBe(true);
    expect(h.dialogs).toHaveLength(1);
    expect(h.dialogs[0]).toMatchObject({ title: 'Export to a Database', primary: { label: 'Export', command: 'study.exportToDatabase', args: ['confirm'] } });
    expect(h.writes).toEqual([]);
    expect(await h.S.stCmdExportToDatabase('confirm')).toBe(true);
    expect(h.dialogs[0].closed).toBe(true);
    expect(h.writes).toEqual(['create Exam 7 Papers', 'add 3 to Exam 7 Papers']);
    const db = h.byTitle('Exam 7 Papers');
    expect(db.rows.map((r) => [r.title, r.values.Order])).toEqual([['Brosius 1993 - Loss Development', 1], ['Clark 2003 - LDF Curve Fitting', 2], ['Mack 1994 - Measuring the Variability', 3]]);
    expect(h.one('SELECT export_db FROM st_subjects').export_db).toBe(db.id);
    // Said, with the way to open it; pressed, it opens (nothing is opened before he asks).
    expect(h.said.at(-1)).toBe('Database made, with 3 rows.');
    await new Promise((r) => setTimeout(r, 0));
    expect(h.commands).toEqual([['canvas.openPage', db.id]]);
  });

  it('run again fills the same database: a new paper gets a row, a moved one its order, nothing is added twice', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    await h.S.stExportPapers(s.id);
    expect(await h.S.stExportPapers(s.id)).toMatchObject({ made: false, added: 0, updated: 0 });
    await h.S.stPapersAdd(s.id, 'Friedland (2010)');
    const ps = await h.S.stRecPapers(s.id);
    await h.S.stPapersMove(ps[0].id, { to: 2 });
    const r = await h.S.stExportPapers(s.id);
    expect(r).toMatchObject({ made: false, added: 1 });
    expect(r.updated).toBeGreaterThan(0);
    const db = h.byTitle('Exam 7 Papers');
    expect(db.rows.map((x) => x.title).sort()).toEqual([...(await h.papers(s.id))].sort());
    expect(new Set(db.rows.map((x) => x.title)).size).toBe(db.rows.length);
    expect(h.writes.filter((w) => w.startsWith('create'))).toEqual(['create Exam 7 Papers']);
    // The dialog says it is the same database this time.
    await h.S.stCmdExportToDatabase(s.id);
    expect(h.dialogs.at(-1).primary.label).toBe('Export Again');
  });

  it('a database he put in the Trash is made again, once', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    const first = await h.S.stExportPapers(s.id);
    h.person.trash(h.byTitle('Exam 7 Papers'));
    const again = await h.S.stExportPapers(s.id);
    expect(again).toMatchObject({ made: true, added: 3 });
    expect(again.id).not.toBe(first.id);
    expect(await h.S.stExportPapers(s.id)).toMatchObject({ made: false, added: 0, updated: 0 });
  });
});

describe('a session\'s answers, on the questions\' own rows', () => {
  async function answered() {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
    await h.S.stInsertQuestions(['Q1 about Mack?', 'Q2 about Mack?'].map((stem, i) => h.S.stImportedToQuestion({ kind: 'short', question: stem, answer: `A${i + 1}`, paper: 'Mack' }, { origin: 'provider', bankId: s.bankId, providerId: `subject:${s.id}`, ref: `r${i + 1}` })));
    const scope = h.S.stSubjectScope(s, 'Mack');
    const questions = await h.S.stFixedScopeQuestions(scope);
    const session = await h.S.stCreateSession({ name: scope.label, scope, mode: 'practice', answerFormat: 'type', size: 20 });
    const items = await h.S.stAddSessionItems(session.id, 0, questions.map((q: any) => q.id), questions.map(() => 'short'));
    const row = (stem: string) => h.one('SELECT attempts, correct, last_result FROM st_questions WHERE stem = ?', stem);
    return { ...h, s, session, items, questions, row };
  }

  it('one attempt each, the verdict as it stands; a changed verdict corrects it; the same verdict told again changes nothing', async () => {
    const h = await answered();
    const item = h.items[h.questions.findIndex((q: any) => q.stem === 'Q2 about Mack?')];
    await h.S.stAnswerItem(item.id, { status: 'wrong', typed: 'x', verdict: { rating: 1 } });
    expect(await h.S.stQuestionsReconcile(h.session.id)).toBe(true);
    expect(h.row('Q2 about Mack?')).toEqual({ attempts: 1, correct: 0, last_result: 'wrong' });
    expect(await h.S.stQuestionsReconcile(h.session.id)).toBe(false);
    await h.S.stAnswerItem(item.id, { status: 'right', verdict: { rating: 3, overruled: 'right' } });
    await h.S.stQuestionsReconcile(h.session.id);
    expect(h.row('Q2 about Mack?')).toEqual({ attempts: 1, correct: 1, last_result: 'right' });
    // The other question was not answered: nothing on its row.
    expect(h.row('Q1 about Mack?')).toEqual({ attempts: 0, correct: 0, last_result: '' });
    // The session's row of the subject's work log, on the record; nothing in the canvas.
    expect(h.all("SELECT source, kind FROM st_work_log WHERE slot LIKE 'session:%'")).toEqual([{ source: 'study:session', kind: 'Questions' }]);
    expect(h.writes).toEqual([]);
    // A session limited to the poor ones asks only what is poor on its own row now.
    expect((await h.S.stFixedScopeQuestions({ ...h.S.stSubjectScope(h.s, 'Mack'), result: 'good' })).map((q: any) => q.stem)).toEqual(['Q2 about Mack?']);
  });
});

describe('an older subject\'s Questions database', () => {
  it('is carried over once: his counts onto the questions\' own rows, a row with none leaves what Study counted', async () => {
    const h = harness();
    const old = await makeOldSubject(h, { name: 'Exam 7' });
    const q = h.person;
    const qdb = h.byTitle('Questions');
    q.add(qdb, 'Q1 about Mack?', { Attempts: 3, Correct: 2, 'Last Result': 'Right' });
    q.add(qdb, 'Q2 about Mack?', {});
    q.add(qdb, 'Q3 about Mack?', { Attempts: 2, Correct: 1, 'Last Result': 'Partly', 'Last Answered': '2026-11-02' });
    const refs = qdb.rows.map((r) => r.pageId);
    await h.S.stInsertQuestions(['Q1 about Mack?', 'Q2 about Mack?', 'Q3 about Mack?'].map((stem, i) => h.S.stImportedToQuestion({ kind: 'short', question: stem, answer: 'A', paper: 'Mack' }, { origin: 'provider', bankId: old.bankId, providerId: `subject:${old.id}`, ref: refs[i] })));
    h.sql.prepare("UPDATE st_questions SET attempts = 1, last_result = 'wrong' WHERE stem = 'Q2 about Mack?'").run();
    await h.S.stRecordImport(h.S.stActivation());
    const rows = () => h.all('SELECT stem, attempts, correct, last_result, last_answered_at > 0 AS dated FROM st_questions ORDER BY stem');
    expect(rows()).toEqual([
      { stem: 'Q1 about Mack?', attempts: 3, correct: 2, last_result: 'right', dated: 0 },
      { stem: 'Q2 about Mack?', attempts: 1, correct: 0, last_result: 'wrong', dated: 0 },
      { stem: 'Q3 about Mack?', attempts: 2, correct: 1, last_result: 'partly', dated: 1 },
    ]);
    // Once: what the canvas says after that is not read again.
    q.edit(qdb, 'Q1 about Mack?', { values: { Attempts: 40 } });
    await h.S.stRecordImport(h.S.stActivation());
    expect(rows()[0].attempts).toBe(3);
  });
});

/** Ask the import as the app does, at its start and after each change. */
const carry = (h: ReturnType<typeof harness>) => h.S.stRecordImport(h.S.stActivation());

/** Questions of a subject under a paper name (each its row ref), on the record. */
async function questionsOf(h: ReturnType<typeof harness>, s: { id: number; bankId: number }, paper: string, stems: string[], refs: string[] = stems.map((_, i) => `${paper}-${i}`)) {
  await h.S.stInsertQuestions(stems.map((stem, i) => h.S.stImportedToQuestion({ kind: 'short', question: stem, answer: 'A', paper }, { origin: 'provider', bankId: s.bankId, providerId: `subject:${s.id}`, ref: refs[i] })));
}

describe('his old subject, carried from the canvas once', () => {
  it('with its Work Log in the Trash, the papers are carried once: a rename, a removal and a file he attached on Papers stay, run after run', async () => {
    const h = harness();
    const old = await makeOldSubject(h, { name: 'Exam 7' });
    const units = h.dbs.get(old.unitsDb)!;
    h.person.add(units, 'Mack (1994)', { Order: 1, Section: 'Reserving' });
    h.person.add(units, 'Clark (2003)', { Order: 2, Section: 'Reserving' });
    h.person.trash(h.dbs.get(old.logDb)!);
    expect((await carry(h)).partial).toEqual([`subject:${old.id}`]);
    expect(await h.papers(old.id)).toEqual(['Mack (1994)', 'Clark (2003)']);
    const [mack, clark] = await h.S.stRecPapers(old.id);
    expect(await h.S.stPapersRename(mack.id, 'Mack, Chain Ladder (1994)')).toBe(true);
    expect(await h.S.stPapersRemove(clark.id)).toBe(true);
    expect(await h.S.stPapersAttach(mack.id, 'guide', 'Guides/Mack guide.pdf')).toBe(true);
    expect(await h.S.stPapersMove(mack.id, { to: 0 })).toBe(false);
    // Each start, each change of the canvas, each finished session asks again: nothing of the canvas comes back over his.
    await carry(h);
    h.person.edit(units, 'Mack (1994)', { values: { Section: 'Other' } });
    await carry(h);
    expect(h.all('SELECT name, section, removed FROM st_papers ORDER BY ord, id')).toEqual([
      { name: 'Mack, Chain Ladder (1994)', section: 'Reserving', removed: 0 },
      { name: 'Clark (2003)', section: 'Reserving', removed: 1 },
    ]);
    expect(h.all('SELECT kind, path FROM st_paper_files WHERE paper_id = ?', mack.id)).toEqual([{ kind: 'guide', path: 'Guides/Mack guide.pdf' }]);
    // The Work Log restored is still carried.
    h.person.restore(h.dbs.get(old.logDb)!);
    expect((await carry(h)).partial).toEqual([]);
    expect(h.one('SELECT name FROM st_papers WHERE id = ?', mack.id).name).toBe('Mack, Chain Ladder (1994)');
  });

  it('his clocks and chats kept by a Units row are kept by the paper once it is carried, added to the paper\'s own, and a second run moves nothing', async () => {
    const h = harness();
    const old = await makeOldSubject(h, { name: 'Exam 7' });
    const units = h.dbs.get(old.unitsDb)!;
    h.person.add(units, 'Mack (1994)', { Order: 1 });
    const src = units.rows[0].pageId;
    const time = h.sql.prepare("INSERT INTO st_work_time (day, subject_id, unit_row, kind, seconds) VALUES ('2026-03-10', ?, ?, 'Reading', ?)");
    time.run(old.id, src, 600);
    h.sql.prepare("INSERT INTO st_unit_chats (session_id, subject_id, unit_row, at) VALUES ('chat-1', ?, ?, 1)").run(old.id, src);
    await carry(h);
    const [mack] = await h.S.stRecPapers(old.id);
    expect(h.all('SELECT day, unit_row, kind, seconds FROM st_work_time')).toEqual([{ day: '2026-03-10', unit_row: String(mack.id), kind: 'Reading', seconds: 600 }]);
    expect(h.one('SELECT unit_row FROM st_unit_chats').unit_row).toBe(String(mack.id));
    // Seconds kept by the old row meanwhile (a clock still running): added to the paper's of the same day.
    time.run(old.id, src, 300);
    await carry(h);
    await carry(h);
    expect(h.all('SELECT unit_row, seconds FROM st_work_time')).toEqual([{ unit_row: String(mack.id), seconds: 900 }]);
  });

  it('with its Units in the Trash, the papers its questions name are made once and tied by id: a renamed one is not made again', async () => {
    const h = harness();
    const old = await makeOldSubject(h, { name: 'Exam 7' });
    // His questions are rows of his Questions database, their paper a relation to Units rows.
    const units = h.dbs.get(old.unitsDb)!;
    const qdb = h.dbs.get(old.questionsDb)!;
    h.person.add(units, 'Mack', {});
    h.person.add(units, 'Clark', {});
    const [mackRow, clarkRow] = units.rows.map((r) => r.pageId);
    for (const [stem, row] of [['Q1 about Mack?', mackRow], ['Q2 about Mack?', mackRow], ['Q1 about Clark?', clarkRow]]) h.person.add(qdb, stem, { Unit: [row] });
    await questionsOf(h, old, 'Mack', ['Q1 about Mack?', 'Q2 about Mack?'], qdb.rows.slice(0, 2).map((r) => r.pageId));
    await questionsOf(h, old, 'Clark', ['Q1 about Clark?'], [qdb.rows[2].pageId]);
    h.person.trash(units);
    await carry(h);
    expect(await h.papers(old.id)).toEqual(['Mack', 'Clark']);
    const [mack] = await h.S.stRecPapers(old.id);
    expect(h.all('SELECT stem FROM st_questions WHERE paper_id = ? ORDER BY stem', mack.id).map((r: any) => r.stem)).toEqual(['Q1 about Mack?', 'Q2 about Mack?']);
    expect(await h.S.stPapersRename(mack.id, 'Mack (1994)')).toBe(true);
    await carry(h);
    await carry(h);
    expect(await h.papers(old.id)).toEqual(['Mack (1994)', 'Clark']);
  });

  it('Study… on a paper he renamed asks its questions, by the paper\'s id', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
    const id = await h.S.stPapersAdd(s.id, 'Mack');
    await questionsOf(h, s, 'Mack', ['Q1 about Mack?', 'Q2 about Mack?']);
    await questionsOf(h, s, 'Clark', ['Q1 about Clark?']);
    await h.S.stQuestionsTiePapers();
    expect(await h.S.stPapersRename(id, 'Mack (1994)')).toBe(true);
    const scope = { ...h.S.stSubjectScope(s, 'Mack (1994)'), paperId: id };
    expect((await h.S.stFixedScopeQuestions(scope)).map((q: any) => q.stem).sort()).toEqual(['Q1 about Mack?', 'Q2 about Mack?']);
    // A scope kept from before ids (a name alone) still goes by the name.
    expect((await h.S.stFixedScopeQuestions(h.S.stSubjectScope(s, 'Clark'))).map((q: any) => q.stem)).toEqual(['Q1 about Clark?']);
  });

  it('his Questions database read late (in the Trash, then restored): what Study counted meanwhile is added to his counts, not replaced', async () => {
    const h = harness();
    const old = await makeOldSubject(h, { name: 'Exam 7' });
    const qdb = h.dbs.get(old.questionsDb)!;
    h.person.add(qdb, 'Q1 about Mack?', { Attempts: 3, Correct: 2, 'Last Result': 'Right', 'Last Answered': '2026-11-02' });
    await questionsOf(h, old, 'Mack', ['Q1 about Mack?'], [qdb.rows[0].pageId]);
    h.person.trash(qdb);
    await carry(h);
    expect(h.one('SELECT questions_at FROM st_subjects').questions_at).toBe(0);
    // A session meanwhile: one answer, wrong, counted on the record only.
    const scope = h.S.stSubjectScope({ ...old, bankId: old.bankId }, '');
    const questions = await h.S.stFixedScopeQuestions(scope);
    const session = await h.S.stCreateSession({ name: 'Exam 7', scope, mode: 'practice', answerFormat: 'type', size: 20 });
    const [item] = await h.S.stAddSessionItems(session.id, 0, questions.map((q: any) => q.id), questions.map(() => 'short'));
    await h.S.stAnswerItem(item.id, { status: 'wrong', typed: 'x', verdict: { rating: 1 } });
    await h.S.stQuestionsReconcile(session.id);
    expect(h.one('SELECT attempts, correct, last_result FROM st_questions')).toEqual({ attempts: 1, correct: 0, last_result: 'wrong' });
    h.person.restore(qdb);
    await carry(h);
    // His three with Study's one; the last answer is Study's, the newer.
    expect(h.one('SELECT attempts, correct, last_result FROM st_questions')).toEqual({ attempts: 4, correct: 2, last_result: 'wrong' });
    expect(h.one('SELECT questions_at > 0 AS done FROM st_subjects').done).toBe(1);
  });
});

describe('his Questions database, a source of questions, one way in', () => {
  afterEach(() => { live?.stRecordImportReset(); });
  const stems = (h: ReturnType<typeof harness>) => h.all("SELECT stem, paper_id, hidden FROM st_questions WHERE provider_id LIKE 'subject:%' AND provider_id NOT LIKE '%:gone' ORDER BY stem");

  it('of an old subject: a row he adds comes in as a question of its paper (by the relation, under the paper\'s name now), a row he changes follows unless he edited it in Study, a row he deletes is no longer asked; nothing is written back', async () => {
    const h = harness();
    const old = await makeOldSubject(h, { name: 'Exam 7' });
    const units = h.dbs.get(old.unitsDb)!;
    const qdb = h.dbs.get(old.questionsDb)!;
    h.person.add(units, 'Mack (1994)', { Order: 1 });
    const mackRow = units.rows[0].pageId;
    h.person.add(qdb, 'Q1 about Mack?', { Answer: 'A1', Unit: [mackRow] });
    await carry(h);
    const [mack] = await h.S.stRecPapers(old.id);
    expect(stems(h)).toEqual([{ stem: 'Q1 about Mack?', paper_id: mack.id, hidden: 0 }]);
    await h.S.stPapersRename(mack.id, 'Mack, Chain Ladder (1994)');
    const writes = h.writes.length;
    h.person.add(qdb, 'Q2 about Mack?', { Answer: 'A2', Unit: [mackRow] });
    h.person.add(qdb, 'Q3 unplaced?', { Answer: 'A3' });
    await carry(h);
    expect(stems(h)).toEqual([
      { stem: 'Q1 about Mack?', paper_id: mack.id, hidden: 0 },
      { stem: 'Q2 about Mack?', paper_id: mack.id, hidden: 0 },
      { stem: 'Q3 unplaced?', paper_id: 0, hidden: 0 },
    ]);
    // His edit in Study stays; an unedited question follows its row.
    h.sql.prepare("UPDATE st_questions SET stem = 'Q1, as I put it?', edited = 1 WHERE stem = 'Q1 about Mack?'").run();
    h.person.edit(qdb, 'Q1 about Mack?', { title: 'Q1 about Mack, again?' });
    h.person.edit(qdb, 'Q2 about Mack?', { values: { Answer: 'A2, better' } });
    h.person.remove(qdb, 'Q3 unplaced?');
    await carry(h);
    expect(h.all("SELECT stem, answer, provider_id LIKE '%:gone' AS gone FROM st_questions ORDER BY stem")).toEqual([
      { stem: 'Q1, as I put it?', answer: 'A1', gone: 0 },
      { stem: 'Q2 about Mack?', answer: 'A2, better', gone: 0 },
      { stem: 'Q3 unplaced?', answer: 'A3', gone: 1 },
    ]);
    expect(h.writes.slice(writes)).toEqual([]);
  });

  it('Attach Questions Database… gives a subject on the record his database: its rows come in under his columns, his counts once, and rows he adds later come in too', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
    const mack = await h.S.stPapersAdd(s.id, 'Mack (1994)');
    const mine = h.person.database('My Exam 7 Questions', [{ name: 'Model Answer', type: 'text' }, { name: 'Paper', type: 'select', options: ['Mack (1994)'] }, { name: 'Tries', type: 'number' }], [
      { title: 'What is Mack\'s variance?', values: { 'Model Answer': 'A1', Paper: 'Mack (1994)', Tries: 2 } },
    ]);
    expect(await h.S.stCmdAttachQuestions(s.id, mine.id)).toBe(true);
    expect(h.one('SELECT questions_db FROM st_subjects').questions_db).toBe(mine.id);
    expect(h.all("SELECT stem, answer, paper_id, attempts FROM st_questions WHERE provider_id = ?", `subject:${s.id}`)).toEqual([{ stem: 'What is Mack\'s variance?', answer: 'A1', paper_id: mack, attempts: 2 }]);
    expect(h.said.at(-1)).toMatch(/^My Exam 7 Questions attached to Exam 7: 1 question, answer from Model Answer, unit from Paper, attempts from Tries\./);
    h.person.add(mine, 'And Clark?', { 'Model Answer': 'A2' });
    await carry(h);
    expect(h.all('SELECT stem FROM st_questions ORDER BY id').map((r: any) => r.stem)).toEqual(['What is Mack\'s variance?', 'And Clark?']);
    expect(h.writes).toEqual([]);
  });

  it('New Subject given his Questions database and its columns: the subject\'s questions come from it under the columns he chose, rows he adds later come in, nothing is written to it', async () => {
    const h = harness();
    const mine = h.person.database('My Exam 7 Questions', [{ name: 'Model Answer', type: 'text' }, { name: 'Notes', type: 'text' }, { name: 'Tries', type: 'number' }], [
      { title: 'What is Mack\'s variance?', values: { 'Model Answer': 'A1', Notes: 'see p. 4', Tries: 2 } },
    ]);
    // He chose Notes as the answer and left Tries unused: his choice, not the guess, is what is read.
    const s = await h.S.stCmdNewSubject({ name: 'Exam 7', questions: mine.id, mapping: { answer: 'Notes', attempts: '' } });
    expect(h.one('SELECT name, questions_db FROM st_subjects')).toEqual({ name: 'Exam 7', questions_db: mine.id });
    expect(h.all('SELECT stem, answer, attempts FROM st_questions WHERE provider_id = ?', `subject:${s.id}`)).toEqual([{ stem: 'What is Mack\'s variance?', answer: 'see p. 4', attempts: 0 }]);
    h.person.add(mine, 'And Clark?', { Notes: 'A2' });
    await carry(h);
    expect(h.all('SELECT stem, answer FROM st_questions ORDER BY id')).toEqual([{ stem: 'What is Mack\'s variance?', answer: 'see p. 4' }, { stem: 'And Clark?', answer: 'A2' }]);
    expect(h.writes).toEqual([]);
  });

  // His questions database: a row a question, its Paper column naming the paper (or nothing).
  const paperNamed = (h: ReturnType<typeof harness>, rows: [string, string][]) => h.person.database('My Exam 7 Questions', [{ name: 'Model Answer', type: 'text' }, { name: 'Paper', type: 'select', options: [...new Set(rows.map((r) => r[1]).filter(Boolean))] }],
    rows.map(([title, paper], i) => ({ title, values: { 'Model Answer': `A${i + 1}`, ...(paper ? { Paper: paper } : {}) } })));
  const tiedTo = (h: ReturnType<typeof harness>, sid: number) => h.all('SELECT q.stem, COALESCE(p.name, \'\') AS paper FROM st_questions q LEFT JOIN st_papers p ON p.id = q.paper_id WHERE q.provider_id = ? ORDER BY q.id', `subject:${sid}`).map((r: any) => `${r.stem} -> ${r.paper}`);

  it('New Subject given a Questions database and no syllabus makes a paper for each name its Paper column says, in the order first said, and ties the questions to them', async () => {
    const h = harness();
    const mine = paperNamed(h, [['Q1 about Clark?', 'Clark (2003)'], ['Q1 about Mack?', 'Mack (1994)'], ['Q2 about Clark?', 'Clark (2003)'], ['A question of no paper?', '']]);
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', questionsDb: mine.id, mapping: { answer: 'Model Answer', unit: 'Paper' } });
    expect(await h.papers(s.id)).toEqual(['Clark (2003)', 'Mack (1994)']);
    expect(tiedTo(h, s.id)).toEqual(['Q1 about Clark? -> Clark (2003)', 'Q1 about Mack? -> Mack (1994)', 'Q2 about Clark? -> Clark (2003)', 'A question of no paper? -> ']);
    // Run again, nothing is made twice.
    await carry(h);
    expect(await h.papers(s.id)).toEqual(['Clark (2003)', 'Mack (1994)']);
    expect(h.writes).toEqual([]);
  });

  it('with a syllabus, its papers come first; a name the syllabus has is not made again (case aside), one it lacks is added after', async () => {
    const h = harness();
    const mine = paperNamed(h, [['Q1 about Clark?', 'Clark (2003)'], ['Q1 about Mack?', 'mack (1994)']]);
    const syllabus = { sections: [{ title: 'Reserving', papers: [{ name: 'Mack (1994)' }, { name: 'Brosius (1993)' }] }] };
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', syllabus, questionsDb: mine.id, mapping: { answer: 'Model Answer', unit: 'Paper' } });
    expect(await h.papers(s.id)).toEqual(['Mack (1994)', 'Brosius (1993)', 'Clark (2003)']);
    expect(tiedTo(h, s.id)).toEqual(['Q1 about Clark? -> Clark (2003)', 'Q1 about Mack? -> Mack (1994)']);
  });

  it('Attach Questions Database… makes the papers its questions name that the subject lacks, and never puts back one he removed', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
    const mack = await h.S.stPapersAdd(s.id, 'Mack (1994)');
    await h.S.stPapersRemove(mack);
    const mine = paperNamed(h, [['Q1 about Mack?', 'Mack (1994)'], ['Q1 about Clark?', 'Clark (2003)']]);
    expect(await h.S.stCmdAttachQuestions(s.id, mine.id)).toBe(true);
    expect(await h.papers(s.id)).toEqual(['Clark (2003)']);
    expect(h.all('SELECT name, removed FROM st_papers WHERE subject_id = ? ORDER BY id', s.id)).toEqual([{ name: 'Mack (1994)', removed: 1 }, { name: 'Clark (2003)', removed: 0 }]);
  });

  it('New Subject given a Questions database that cannot be read makes nothing and says why', async () => {
    const h = harness();
    const mine = h.person.database('Old Questions', [{ name: 'Answer', type: 'text' }], []);
    h.person.trash(mine);
    await expect(h.S.stCmdNewSubject({ name: 'Exam 7', questions: mine.id })).rejects.toThrow(/gone or in the Trash/);
    expect(h.all('SELECT id FROM st_subjects')).toEqual([]);
  });

  // His database with a mapped answer and paper column, one question in it with a rubric Study made from its answer.
  async function attached(h: ReturnType<typeof harness>) {
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7' });
    const mack = await h.S.stPapersAdd(s.id, 'Mack (1994)');
    const mine = h.person.database('My Exam 7 Questions', [{ name: 'Model Answer', type: 'text' }, { name: 'Paper', type: 'select', options: ['Mack (1994)'] }], [
      { title: 'What is Mack\'s variance?', values: { 'Model Answer': 'A1', Paper: 'Mack (1994)' } },
    ]);
    expect(await h.S.stCmdAttachQuestions(s.id, mine.id)).toBe(true);
    h.sql.prepare("UPDATE st_questions SET rubric_json = '[{\"point\":\"the variance\"}]', rubric_origin = 'ai'").run();
    return { s, mack, mine };
  }
  const held = (h: ReturnType<typeof harness>) => h.all("SELECT stem, answer, rubric_json, rubric_origin, paper_id FROM st_questions WHERE provider_id NOT LIKE '%:gone' ORDER BY id");

  it('a mapped column he renames is followed by its id: answers, rubrics and paper ties stay, a row added later is read through the renamed column, and the mapping keeps the new name', async () => {
    const h = harness();
    const { s, mack, mine } = await attached(h);
    h.person.renameColumn(mine, 'Model Answer', 'Reference Answer');
    h.person.renameColumn(mine, 'Paper', 'Reading');
    await carry(h);
    h.person.add(mine, 'And Clark?', { 'Reference Answer': 'A2', Reading: 'Mack (1994)' });
    await carry(h);
    expect(held(h)).toEqual([
      { stem: 'What is Mack\'s variance?', answer: 'A1', rubric_json: '[{"point":"the variance"}]', rubric_origin: 'ai', paper_id: mack },
      { stem: 'And Clark?', answer: 'A2', rubric_json: '[]', rubric_origin: '', paper_id: mack },
    ]);
    const mapping = JSON.parse(h.one('SELECT mapping_json FROM st_subjects WHERE id = ?', s.id).mapping_json);
    expect([mapping.answer.name, mapping.unit.name]).toEqual(['Reference Answer', 'Reading']);
    expect(h.writes).toEqual([]);
  });

  it('a mapped column he deletes blanks nothing: the answers, rubrics and paper ties Study holds stay as they were', async () => {
    const h = harness();
    const { mack, mine } = await attached(h);
    h.person.dropColumn(mine, 'Model Answer');
    h.person.dropColumn(mine, 'Paper');
    await carry(h);
    expect(held(h)).toEqual([{ stem: 'What is Mack\'s variance?', answer: 'A1', rubric_json: '[{"point":"the variance"}]', rubric_origin: 'ai', paper_id: mack }]);
  });

  it('a role he set to Not used is not read, even from a column with its usual name', async () => {
    const h = harness();
    const mine = h.person.database('Old Questions', [{ name: 'Answer', type: 'text' }, { name: 'Tries', type: 'number' }], [
      { title: 'What is Mack\'s variance?', values: { Answer: 'not this', Tries: 3 } },
    ]);
    const s = await h.S.stCmdNewSubject({ name: 'Exam 7', questions: mine.id, mapping: { answer: '', unit: '', attempts: 'Tries', correct: '', lastResult: '', lastAnswered: '' } });
    expect(h.all('SELECT answer, attempts FROM st_questions WHERE provider_id = ?', `subject:${s.id}`)).toEqual([{ answer: '', attempts: 3 }]);
    // Every role Not used, too: still his choice, not the usual names.
    const other = h.person.database('Other Questions', [{ name: 'Answer', type: 'text' }], [{ title: 'And Clark?', values: { Answer: 'not this either' } }]);
    const t = await h.S.stCmdNewSubject({ name: 'Exam 9', questions: other.id, mapping: { answer: '', unit: '', attempts: '', correct: '', lastResult: '', lastAnswered: '' } });
    await carry(h);
    expect(h.all('SELECT answer FROM st_questions WHERE provider_id = ?', `subject:${t.id}`)).toEqual([{ answer: '' }]);
  });
});

describe('Export to a Database…, after he changed his papers', () => {
  it('a paper renamed renames its row, a paper removed marks its row Removed; no row is added or deleted', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    await h.S.stExportPapers(s.id);
    const db = h.byTitle('Exam 7 Papers');
    const [brosius, clark] = await h.S.stRecPapers(s.id);
    await h.S.stPapersRename(brosius.id, 'Brosius (1993)');
    await h.S.stPapersRemove(clark.id);
    const r = await h.S.stExportPapers(s.id);
    expect(r).toMatchObject({ made: false, added: 0 });
    expect(db.rows.map((x) => [x.title, !!x.values.Removed])).toEqual([['Brosius (1993)', false], ['Clark 2003 - LDF Curve Fitting', true], ['Mack 1994 - Measuring the Variability', false]]);
    expect(await h.S.stExportPapers(s.id)).toMatchObject({ added: 0, updated: 0 });
  });
});

describe('Remove Subject', () => {
  it('forgets the subject, its papers and its questions, writes nothing to the canvas, and leaves an exported database', async () => {
    const h = harness();
    const s = await h.S.stCreateSubjectRecord({ name: 'Exam 7', folder: 'Readings' });
    await h.S.stInsertQuestions([h.S.stImportedToQuestion({ kind: 'short', question: 'Q?', answer: 'A', paper: 'Mack' }, { origin: 'provider', bankId: s.bankId, providerId: `subject:${s.id}`, ref: 'r1' })]);
    await h.S.stExportPapers(s.id);
    const writes = h.writes.length;
    await h.S.stRemoveSubject(s.id);
    expect(h.writes.slice(writes)).toEqual([]);
    expect(h.one('SELECT COUNT(*) AS n FROM st_subjects').n).toBe(0);
    expect(h.one('SELECT COUNT(*) AS n FROM st_questions').n).toBe(0);
    expect(h.one('SELECT COUNT(*) AS n FROM st_papers').n).toBe(0);
    expect(h.byTitle('Exam 7 Papers').trashed).toBeFalsy();
    expect(h.byTitle('Exam 7 Papers').rows).toHaveLength(3);
  });
});
