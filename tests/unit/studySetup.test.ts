// studySetup.test.ts — setting up a subject: what a folder's files name, and the subject and plan made from it
import { describe, expect, it } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const T: Any = studyHarness(['__testables']).S.__testables;
const f = (rel: string) => ({ rel, name: rel.split('/').pop() });

describe('what the files name', () => {
  it('reads a paper from a file\'s name, however it is written', () => {
    const cases: [string, string][] = [
      ['Mack 1994 study guide.pdf', 'Mack (1994)'], ['mack_1994.pdf', 'Mack (1994)'], ['RF Clark (2003) - Guide.pdf', 'Clark (2003)'],
      ['Teng & Perkins 1996.pdf', 'Teng and Perkins (1996)'], ['teng_and_perkins_1996_source.pdf', 'Teng and Perkins (1996)'], ['Brehm et al 2007 Guide.pdf', 'Brehm et al. (2007)'],
      ['Exam 7 formula sheet.pdf', ''], ['notes.pdf', ''], ['2027 syllabus.pdf', ''],
    ];
    for (const [file, paper] of cases) expect(T.stSetupPaperOf(file), file).toBe(paper);
  });

  it('lists each paper once, a guide and its source together, the ones he had before first and as he wrote them', () => {
    const files = ['G/Clark 2003 guide.pdf', 'G/Mack 1994 guide.pdf', 'S/mack_1994.pdf', 'G/Brehm 2007 guide.pdf', 'Practice Exam 1.pdf', 'Problems Workbook.xlsx', 'x.zip'].map(f);
    expect(T.stSetupPapers(files).map((p: Any) => p.name)).toEqual(['Clark (2003)', 'Mack (1994)', 'Brehm (2007)']);
    const known = [{ name: 'Mack (1994)', section: 'Liabilities' }, { name: 'Venter (1998)', section: 'Liabilities' }, { name: 'Brehm et al. (2007)', section: 'ERM' }];
    expect(T.stSetupPapers(files, known)).toEqual([{ name: 'Mack (1994)', section: 'Liabilities' }, { name: 'Brehm et al. (2007)', section: 'ERM' }, { name: 'Clark (2003)', section: '' }]);
  });

  it('takes a guide that says no year by its names, and knows it for the paper when another file says the year', () => {
    const files = ['Study Guides/Clark Summary.pdf', 'Study Guides/Venter Study Guide.pdf', 'Papers/Clark 2003.pdf', 'Recipes/Mack 1994 Recipe.pdf', 'Exam 7 Flashcards.pdf'].map(f);
    expect(T.stSetupPapers(files).map((p: Any) => p.name)).toEqual(['Clark (2003)', 'Mack (1994)', 'Venter']);
    expect(T.stSetupPapers(files, [{ name: 'Venter (1998)', section: 'A' }])[0]).toEqual({ name: 'Venter (1998)', section: 'A' });
    expect(T.stSetupNameOf('Exam 7/Rising Fellow')).toBe('Exam 7');
  });

  it('keeps two papers of one name apart by their years, and takes for notes only a page named for the paper', () => {
    const papers = T.stSetupPapers(['Mack 1994.pdf', 'Mack 2000.pdf', 'Clark 2003.pdf'].map(f));
    expect(papers.map((p: Any) => p.name)).toEqual(['Mack (1994)', 'Mack (2000)', 'Clark (2003)']);
    const placed = T.stMaterialsPlace(['Mack 1994.pdf', 'Mack 2000 Study Guide.pdf'].map(f), papers);
    expect(placed.papers['Mack (2000)'].guide).toHaveLength(1);
    expect(placed.papers['Mack (1994)'].guide).toHaveLength(0);
    expect(['Clark Notes', 'Clark (2003)', 'clark 2003 summary'].every((t) => T.stSetupIsNotes(t, 'Clark (2003)'))).toBe(true);
    expect(T.stSetupIsNotes('Clark 4: why a growth curve?', 'Clark (2003)')).toBe(false);
    expect(T.stSetupOrder(papers, ['Clark', 'Mack (2000)']).map((p: Any) => p.name)).toEqual(['Clark (2003)', 'Mack (2000)', 'Mack (1994)']);
  });

  it('begins with the folder that holds them, and with none when nothing says so', () => {
    const files = ['Exam 7/Guides/Mack 1994 guide.pdf', 'Exam 7/Guides/Clark 2003 guide.pdf', 'Exam 7/Papers/mack_1994.pdf', 'Exam 7/Cookbook.xlsx', 'Taxes/2025.pdf', 'Home/plan.pdf'].map(f);
    expect(T.stSetupFolderOf(files)).toBe('Exam 7');
    expect(T.stSetupFolderOf(files.slice(4))).toBe('');
  });

  it('takes his one database of questions, and leaves the choice to him when two could be', () => {
    const m = { answer: 'Model Answer' };
    expect(T.stSetupQuestionsOf([{ id: 'a', title: 'Reading list', mapping: {} }, { id: 'b', title: 'Exam 7 Conceptual Questions', mapping: m }, { id: 'c', title: 'Recipes', mapping: m }])).toBe('b');
    expect(T.stSetupQuestionsOf([{ id: 'b', title: 'Quiz A', mapping: m }, { id: 'c', title: 'Quiz B', mapping: m }])).toBe('');
  });
});

it('a file placed after the papers were ordered leaves them in order: his own, else the workbook\'s', () => {
  const { S } = studyHarness(['__testables']); const X: Any = S.__testables;
  const papers = ['Brosius (1993)', 'Clark (2003)', 'Mack (1994)', 'New (2020)'].map((name) => ({ name, section: '' }));
  const names = (o: Any) => X.stSetupInOrder(papers, o).map((p: Any) => p.name);
  expect(names({ groups: ['Mack 1994', 'Clark', 'Brosius'] })).toEqual(['Mack (1994)', 'Clark (2003)', 'Brosius (1993)', 'New (2020)']);
  expect(names({ own: ['Clark (2003)', 'Mack (1994)', 'Brosius (1993)'], groups: ['Mack 1994'] })).toEqual(['Clark (2003)', 'Mack (1994)', 'Brosius (1993)', 'New (2020)']);
  expect(names({})).toEqual(papers.map((p) => p.name));
});

describe('Create', () => {
  it('makes the papers in his order with their files and notes, and the plan; nothing of his is written to', async () => {
    const h = studyHarness(['__testables']);
    const X: Any = h.S.__testables;
    X.__setApi({ ...h.api, editors: { openEditor: async () => undefined, openEditors: [] }, records: { list: () => [] } });
    const files = ['Exam 7/Mack 1994 guide.pdf', 'Exam 7/mack_1994.pdf', 'Exam 7/Clark 2003 guide.pdf', 'Exam 7/Practice Exam 1.pdf', 'Exam 7/Appendix.pdf'].map(f);
    const papers = X.stSetupPapers(files);
    const placed = X.stMaterialsPlace(files, papers);
    expect(placed.loose.map((x: Any) => x.name)).toEqual(['Appendix.pdf']);
    const id = await X.stSetupMake({
      title: 'Exam 7', folder: 'Exam 7', found: { files, papers, placed, notes: new Map([['Mack (1994)', 'page-9']]) }, order: ['Mack (1994)', 'Clark (2003)'], syllabusPath: '', questions: '', mapping: null,
      plan: { start: '2027-01-04', exam: '2027-04-27', studyDays: { Mon: 2, Sat: 4 }, timeOff: [{ start: '2027-02-01', end: '2027-02-07' }], paperOrder: [] },
    });
    const rows = h.all('SELECT id, name, notes_page_id FROM st_papers WHERE subject_id = ? ORDER BY ord', id);
    expect(rows.map((r: Any) => [r.name, r.notes_page_id])).toEqual([['Mack (1994)', 'page-9'], ['Clark (2003)', '']]);
    expect(h.all('SELECT kind, label FROM st_paper_files WHERE paper_id = ? ORDER BY kind', rows[0].id)).toEqual([{ kind: 'guide', label: 'Mack 1994 guide.pdf' }, { kind: 'source', label: 'mack_1994.pdf' }]);
    expect(h.one('SELECT name, start_date, exam_date FROM st_plans WHERE subject_id = ?', id)).toEqual({ name: 'Exam 7', start_date: '2027-01-04', exam_date: '2027-04-27' });
    expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE kind = 'exam'").n).toBe(1);
    expect(h.one("SELECT COUNT(*) AS n FROM st_tasks WHERE date BETWEEN '2027-02-01' AND '2027-02-07'").n).toBe(0);
    expect(h.writes).toEqual([]);
  });

  it('a workbook with no problems in it is left out and told; the subject and its plan are made all the same', async () => {
    for (const sheets of [{ available: true, readFile: async () => ({ sheets: [], history: [] }) }, { available: false }]) {
      const h = studyHarness(['__testables']); const X: Any = h.S.__testables; const told: string[] = [];
      X.__setApi({ ...h.api, sheets, editors: { openEditor: async () => undefined, openEditors: [] }, records: { list: () => [] } });
      const files = ['Exam 9/Mack 1994 guide.pdf', 'Exam 9/Problems Workbook.xlsx'].map(f);
      const papers = X.stSetupPapers(files);
      const id = await X.stSetupMake({ title: 'Exam 9', folder: 'Exam 9', found: { files, papers, placed: X.stMaterialsPlace(files, papers), notes: new Map() }, order: [], questions: '', mapping: null,
        plan: { start: '2027-01-04', exam: '2027-04-27', studyDays: { Mon: 2 }, timeOff: [], paperOrder: [] } }, () => {}, (w: string) => told.push(w));
      expect(h.one('SELECT COUNT(*) AS n FROM st_plans WHERE subject_id = ?', id).n).toBe(1);
      expect(told.join()).toMatch(/^Problems Workbook\.xlsx: /);
    }
  });

  it('with no exam date, a subject and no plan', async () => {
    const h = studyHarness(['__testables']);
    const X: Any = h.S.__testables;
    const id = await X.stSetupMake({ title: 'GLMs', folder: '', found: { files: [], papers: [], placed: X.stMaterialsPlace([], []), notes: new Map() }, order: [], questions: '', mapping: null, plan: null });
    expect(h.one('SELECT name FROM st_subjects WHERE id = ?', id)).toEqual({ name: 'GLMs' });
    expect(h.one('SELECT COUNT(*) AS n FROM st_plans').n).toBe(0);
  });
});
