/**
 * studyFolders.test.ts: a study guide is what is in the guides folder, a
 * source what is in the source folder, whatever the files are called.
 */
import { describe, expect, it } from 'vitest';
import { studyHarness } from './fixtures/studyDoor';

type Any = any;
const f = (rel: string) => ({ name: rel.split('/').pop()!, rel });
const world = (files: string[] = []) => {
  const h = studyHarness(['__testables']); const X: Any = h.S.__testables;
  const tree = new Map<string, Map<string, number>>();
  for (const rel of files) { const parts = `/ws/${rel}`.split('/'); for (let i = 2; i < parts.length; i++) { const dir = parts.slice(0, i).join('/'); if (!tree.has(dir)) tree.set(dir, new Map()); tree.get(dir)!.set(parts[i], i === parts.length - 1 ? 1 : 2); } }
  const at = (uri: string) => decodeURIComponent(String(uri).replace(/^file:\/\//, '')).replace(/\/$/, '');
  X.__setApi({ ...h.api, workspace: { ...(h.api as Any).workspace, workspaceFolders: [{ uri: 'file:///ws' }], fs: { readdir: async (uri: string) => [...(tree.get(at(uri)) ?? new Map())].map(([name, type]) => ({ name, type })) } }, ui: { ...(h.api as Any).ui }, editors: { openEditor: async () => undefined, openEditors: [] } });
  return { h, X };
};

describe('what a file is', () => {
  const { X } = world();
  const dirs = { guides: 'Exam 7/RF', source: 'Exam 7/CAS' };
  it('is said by its folder, by its name only outside both, and by the nearer folder when one holds the other', () => {
    expect(X.stMaterialKindIn(f('Exam 7/RF/Mack 1994.pdf'), dirs)).toBe('guide');
    expect(X.stMaterialKindIn(f('Exam 7/CAS/Clark study guide.pdf'), dirs)).toBe('source');
    expect(X.stMaterialKindIn(f('Exam 7/Clark study guide.pdf'), dirs)).toBe('guide');
    expect(X.stMaterialKindIn(f('Exam 7/RF/deep/x.pdf'), { guides: 'Exam 7/RF', source: 'Exam 7' })).toBe('guide');
    // "RF2" is not in "RF".
    expect(X.stMaterialKindIn(f('Exam 7/RF2/Mack 1994.pdf'), dirs)).toBe('source');
    expect(X.stMaterialKindIn(f('exam 7\\rf\\Mack 1994.pdf'), dirs)).toBe('guide');
    expect(X.stMaterialKindIn(f('Exam 7/RF/Mack Recipes.pdf'), dirs)).toBe('recipes');
  });
  it('the two folders are found when each holds one kind, and not guessed when a folder holds both', () => {
    expect(X.stSetupDirsOf(['E/G/Mack 1994 Guide.pdf', 'E/G/Clark 2003 Guide.pdf', 'E/S/Mack 1994.pdf', 'E/S/Clark 2003.pdf', 'E/Errata.pdf'].map(f))).toEqual({ guides: 'E/G', source: 'E/S' });
    expect(X.stSetupDirsOf(['E/Mack 1994 Guide.pdf', 'E/Clark 2003 Guide.pdf', 'E/Mack 1994.pdf', 'E/Clark 2003.pdf'].map(f))).toEqual({ guides: '', source: '' });
  });
  it('New Subject puts one file name in two folders on the paper as its guide and its source', () => {
    const files = ['Exam 7/RF/Mack 1994.pdf', 'Exam 7/CAS/Mack 1994.pdf', 'Exam 7/RF/Clark.pdf', 'Exam 7/CAS/Clark 2003.pdf'].map(f);
    const papers = X.stSetupPapers(files, [], dirs);
    expect(papers.map((p: Any) => p.name).sort()).toEqual(['Clark (2003)', 'Mack (1994)']);
    const p = X.stMaterialsPlace(files, papers, dirs).papers;
    for (const name of ['Mack (1994)', 'Clark (2003)']) expect([p[name].guide.length, p[name].source.length], name).toEqual([1, 1]);
  });
});

describe('the folders of a subject he has', () => {
  it('change what the files are, add the ones not held, leave the rest, and Undo puts all of it back', async () => {
    const { h, X } = world(['Exam 7/RF/Mack 1994.pdf', 'Exam 7/RF/Clark 2003.pdf', 'Exam 7/RF/Odd one.pdf', 'Exam 7/CAS/Mack 1994.pdf']);
    h.sql.exec("INSERT INTO st_subjects (id, name, bank_id, created_at) VALUES (1, 'Exam 7', 5, 1); INSERT INTO st_papers (id, subject_id, name, created_at) VALUES (1, 1, 'Mack (1994)', 1), (2, 1, 'Clark (2003)', 1); INSERT INTO st_paper_files (subject_id, paper_id, kind, path, page_id, label, pages, ord) VALUES (1, 1, 'source', 'Exam 7/RF/Mack 1994.pdf', '', 'Mack 1994.pdf', 0, 0), (1, 1, 'source', 'Elsewhere/mack_old.pdf', '', 'mack_old.pdf', 0, 1)");
    const files = () => h.all('SELECT paper_id, kind, path FROM st_paper_files ORDER BY paper_id, path');
    const before = files();
    const r = await X.stSubjectFoldersSet(1, { guides: 'Exam 7/RF', source: 'Exam 7/CAS' });
    expect([r.guides, r.source, r.loose]).toEqual([2, 1, ['Odd one.pdf']]);
    expect(files()).toEqual([
      { paper_id: 1, kind: 'source', path: 'Elsewhere/mack_old.pdf' }, { paper_id: 1, kind: 'source', path: 'Exam 7/CAS/Mack 1994.pdf' },
      { paper_id: 1, kind: 'guide', path: 'Exam 7/RF/Mack 1994.pdf' }, { paper_id: 2, kind: 'guide', path: 'Exam 7/RF/Clark 2003.pdf' }]);
    expect(h.one('SELECT guides_folder AS g, source_folder AS s FROM st_subjects')).toEqual({ g: 'Exam 7/RF', s: 'Exam 7/CAS' });
    await r.undo();
    expect(files()).toEqual(before);
    expect(h.one('SELECT guides_folder AS g, source_folder AS s FROM st_subjects')).toEqual({ g: '', s: '' });
  });
});
