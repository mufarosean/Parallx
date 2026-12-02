// fileActions.test.ts — the core's file actions (src/services/fileActions.ts):
// a tool offers what it would do with a file, another asks for every offer,
// and a tool that stops takes its offers with it.

import { describe, it, expect } from 'vitest';
import { fileActionsFor, registerFileActionProvider, onDidChangeFileActionProviders } from '../../src/services/fileActions';

const sheetTool = {
  id: 'a.sheets', displayName: 'Sheets', toolId: 'a',
  actionFor: (f: { name: string; kind?: string }) => (/\.xlsx$/i.test(f.name) && f.kind !== 'exam' ? 'Import into Sheets…' : ''),
  run: () => undefined,
};

describe('file actions', () => {
  it('offers what each tool that takes the file would do, and nothing for one it does not take', () => {
    const d = registerFileActionProvider(sheetTool);
    try {
      expect(fileActionsFor({ path: '/w/Problems.xlsx', name: 'Problems.xlsx', kind: 'problems' }).map((a) => a.label)).toEqual(['Import into Sheets…']);
      expect(fileActionsFor({ path: '/w/Exam 1.xlsx', name: 'Exam 1.xlsx', kind: 'exam' })).toEqual([]);
      expect(fileActionsFor({ path: '/w/Guide.pdf', name: 'Guide.pdf' })).toEqual([]);
      expect(fileActionsFor({ path: '', name: 'Problems.xlsx' })).toEqual([]);
    } finally { d.dispose(); }
  });

  it('runs the tool\'s own way in with the file, and a tool that stops takes its offers with it', async () => {
    const ran: string[] = [];
    let changes = 0;
    const sub = onDidChangeFileActionProviders(() => { changes++; });
    const d = registerFileActionProvider({ ...sheetTool, run: (f: { path: string }) => { ran.push(f.path); } });
    const [a] = fileActionsFor({ path: '/w/Cookbook.xlsx', name: 'Cookbook.xlsx' });
    await a.run();
    expect(ran).toEqual(['/w/Cookbook.xlsx']);
    d.dispose();
    expect(fileActionsFor({ path: '/w/Cookbook.xlsx', name: 'Cookbook.xlsx' })).toEqual([]);
    expect(changes).toBe(2);
    sub.dispose();
  });

  it('leaves out a tool whose offer throws, and refuses a provider without its parts', () => {
    const bad = registerFileActionProvider({ ...sheetTool, id: 'b.bad', actionFor: () => { throw new Error('no'); } });
    const good = registerFileActionProvider(sheetTool);
    try {
      expect(fileActionsFor({ path: '/w/P.xlsx', name: 'P.xlsx' }).map((a) => a.providerId)).toEqual(['a.sheets']);
    } finally { bad.dispose(); good.dispose(); }
    expect(() => registerFileActionProvider({ ...sheetTool, id: '' })).toThrow();
  });
});
