// studySyllabus.test.ts — the pure part of New Subject from a syllabus
// (ext/study/src/11-syllabus-model.js) through __testables of the generated
// main.js: the model's answer made safe, and every file of the materials
// folders placed by its name against the readings.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables } from '../../ext/study/main.js';

const { stSyllabusFromReply, stSyllabusPapers, stSyllabusUser, stMaterialsPlace, stMaterialsMove, stMaterialsAll, stMaterialWholeKind, stMaterialPaperOf, stMaterialPaperKind, stWorkspaceFilesUnder, stWorkspaceDocuments } = __testables;

const PAPERS = [
  { name: 'Mack (1994)' }, { name: 'Mack (2000)' }, { name: 'Clark (2003)' },
  { name: 'Teng and Perkins (1996)' }, { name: 'Brehm et al. (2007)' },
];

describe('the model\'s reading of a syllabus', () => {
  it('keeps sections and readings in order, one line each, links only when http(s)', () => {
    const s = stSyllabusFromReply({ name: ' Exam 7 ', sections: [
      { title: 'Reserving', papers: [{ name: 'Mack (1994)', title: 'Measuring\nthe Variability', source: 'https://casact.org/mack.pdf' }, { name: 'Clark (2003)', source: 'javascript:alert(1)' }] },
      { title: 'Empty', papers: [] },
      { title: 'ERM', papers: [{ name: 'mack (1994)' }, { name: 'Brehm et al. (2007)', source: '' }] },
    ] });
    expect(s).toEqual({ name: 'Exam 7', sections: [
      { title: 'Reserving', papers: [{ name: 'Mack (1994)', title: 'Measuring the Variability', source: 'https://casact.org/mack.pdf' }, { name: 'Clark (2003)', title: '', source: '' }] },
      { title: 'ERM', papers: [{ name: 'Brehm et al. (2007)', title: '', source: '' }] },
    ] });
    expect(stSyllabusPapers(s).map((p: { name: string; section: string }) => `${p.section}: ${p.name}`)).toEqual(['Reserving: Mack (1994)', 'Reserving: Clark (2003)', 'ERM: Brehm et al. (2007)']);
  });

  it('takes a flat list of readings, and gives null when nothing is listed', () => {
    expect(stSyllabusFromReply({ papers: [{ name: 'Venter (1998)' }] })?.sections[0].papers[0].name).toBe('Venter (1998)');
    expect(stSyllabusFromReply({ name: 'Exam 7', sections: [] })).toBeNull();
    expect(stSyllabusFromReply(null)).toBeNull();
    expect(stSyllabusFromReply('prose')).toBeNull();
  });

  it('sends the syllabus\'s text, cut when it is long', () => {
    expect(stSyllabusUser('abc')).toContain('abc');
    expect(stSyllabusUser('x'.repeat(100), 10).length).toBeLessThan(40);
  });
});

describe('placing the files', () => {
  it('knows the whole exam\'s files by name', () => {
    expect(stMaterialWholeKind('Exam 7 Problems Workbook.xlsx')).toBe('workbook');
    expect(stMaterialWholeKind('Exam 7 Cookbook.pdf')).toBe('cookbook');
    expect(stMaterialWholeKind('Exam 7 Flashcards.pdf')).toBe('cards');
    expect(stMaterialWholeKind('Practice Exam 2.pdf')).toBe('exam');
    // A problems PDF is not the workbook: only a spreadsheet is worked in a sheet.
    expect(stMaterialWholeKind('Clark Problems.pdf')).toBe('');
  });

  it('finds the reading by its names, and by its year when two share a name', () => {
    expect(stMaterialPaperOf('Teng and Perkins Study Guide.pdf', PAPERS)).toBe('Teng and Perkins (1996)');
    expect(stMaterialPaperOf('Teng Guide.pdf', PAPERS)).toBe('');
    expect(stMaterialPaperOf('Brehm Study Guide.pdf', PAPERS)).toBe('Brehm et al. (2007)');
    expect(stMaterialPaperOf('Mack 2000 Benktander.pdf', PAPERS)).toBe('Mack (2000)');
    expect(stMaterialPaperOf('Mack Study Guide.pdf', PAPERS)).toBe('');
    expect(stMaterialPaperOf('Mackenzie 2001.pdf', PAPERS)).toBe('');
  });

  it('tells a guide, recipes and a source apart', () => {
    expect(stMaterialPaperKind('Clark Summary.pdf')).toBe('guide');
    expect(stMaterialPaperKind('Clark Recipes.pdf')).toBe('recipes');
    expect(stMaterialPaperKind('Clark 2003 - LDF Fits.pdf')).toBe('source');
  });

  it('places every file once, leaves out other kinds, and keeps the rest for him', () => {
    const files = ['Clark Summary.pdf', 'Clark 2003 - LDF Fits.pdf', 'Exam 7 Cookbook.xlsx', 'Welcome.pdf', 'logo.png', '.DS_Store'].map((name) => ({ name, rel: `RF/${name}` }));
    const p = stMaterialsPlace(files, PAPERS);
    expect(p.papers['Clark (2003)'].guide.map((f: { name: string }) => f.name)).toEqual(['Clark Summary.pdf']);
    expect(p.papers['Clark (2003)'].source.map((f: { name: string }) => f.name)).toEqual(['Clark 2003 - LDF Fits.pdf']);
    expect(p.whole.cookbook.map((f: { name: string }) => f.name)).toEqual(['Exam 7 Cookbook.xlsx']);
    expect(p.loose.map((f: { name: string }) => f.name)).toEqual(['Welcome.pdf']);
  });

  it('moves a file he places, and leaves one out where it can come back from', () => {
    const files = [{ name: 'ERA 2.2.pdf', rel: 'SP/ERA 2.2.pdf' }, { name: 'Welcome.pdf', rel: 'RF/Welcome.pdf' }];
    const p = stMaterialsPlace(files, PAPERS);
    stMaterialsMove(p, files[0], 'Brehm et al. (2007)', 'source');
    stMaterialsMove(p, files[1], '', '');
    expect(p.papers['Brehm et al. (2007)'].source).toEqual([files[0]]);
    expect(p.loose).toEqual([]);
    expect(p.left).toEqual([files[1]]);
    // Placed again from Left out, it is with its reading and nowhere else.
    stMaterialsMove(p, files[1], 'Clark (2003)', 'guide');
    expect(p.left).toEqual([]);
    expect(p.papers['Clark (2003)'].guide).toEqual([files[1]]);
    expect(stMaterialsAll(p)).toHaveLength(2);
  });

  it('corrects a file placed on its own: a reading\'s problems workbook moved to its reading', () => {
    const f = { name: 'Clark_2003_Practice_Problems.xlsx', rel: 'RF/Clark_2003_Practice_Problems.xlsx' };
    const p = stMaterialsPlace([f], PAPERS);
    expect(p.whole.workbook).toEqual([f]);
    stMaterialsMove(p, f, 'Clark (2003)', 'source');
    expect(p.whole.workbook).toEqual([]);
    expect(p.papers['Clark (2003)'].source).toEqual([f]);
  });
});

describe('the files under a folder', () => {
  it('counts only the files it keeps, so a syllabus past many other files is still found', async () => {
    const dir = (entries: Array<[string, number]>) => entries.map(([name, type]) => ({ name, type }));
    const tree: Record<string, Array<{ name: string; type: number }>> = {
      'file:///ws': dir([['A images', 2], ['Exam 7', 2]]),
      'file:///ws/A%20images': dir(Array.from({ length: 700 }, (_, i) => [`p${i}.jpg`, 1] as [string, number])),
      'file:///ws/Exam%207': dir([['Exam 7 Syllabus.pdf', 1]]),
    };
    const readdir = async (uri: string) => tree[uri] ?? tree[decodeURI(uri).replace(/ /g, '%20')] ?? [];
    __testables.__setApi({ workspace: { workspaceFolders: [{ uri: 'file:///ws', name: 'ws' }], fs: { readdir } } });
    // What the Syllabus list is made from: the documents, past 700 images in an earlier folder.
    expect(await stWorkspaceDocuments()).toEqual(['Exam 7/Exam 7 Syllabus.pdf']);
  });
});
