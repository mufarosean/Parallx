// coreToolsNoSilentLoss.test.ts — the calls a small model gets wrong, on the
// file, notebook, memory, plan, search and process tools: a part sent as the
// whole, a value of the wrong kind, a repeat, a guess. Each must leave the
// user's data as it was and say what is wrong, or do exactly what was asked
// and say what changed.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeleteFileTool, createEditFileTool, createWriteFileTool } from '../../src/built-in/chat/tools/writeTools';
import { createGrepSearchTool, createReadFileTool, createSearchFilesTool } from '../../src/built-in/chat/tools/fileTools';
import { createNotebookFileTools } from '../../src/built-in/chat/tools/notebookTools';
import { createMemoryGetTool, createMemorySearchTool, createMemoryEditTool } from '../../src/built-in/chat/tools/memoryTools';
import { createPlanUpdateTool } from '../../src/built-in/chat/tools/planTools';
import { createSurfaceSendTool } from '../../src/built-in/chat/tools/surfaceTools';
import { createSkillDraftTool } from '../../src/built-in/chat/tools/skillDraftTool';
import { createHeartbeatWatchTool } from '../../src/built-in/chat/tools/heartbeatWatchTool';
import { createSessionsSpawnTool } from '../../src/built-in/chat/tools/subagentTools';
import { createRunCommandTool, isCommandBlocked } from '../../src/built-in/chat/tools/terminalTools';
import { createPythonRunScriptTool } from '../../src/built-in/chat/tools/pythonTools';
import { createTranscriptGetTool, createTranscriptSearchTool } from '../../src/built-in/chat/tools/transcriptTools';
import { createWorkflowSuggestTool } from '../../src/built-in/chat/tools/workflowTools';
import { createAutonomyLogTool } from '../../src/built-in/chat/tools/autonomyLogTool';
import { createActivityLogTool } from '../../src/built-in/chat/tools/activityLogTool';
import { createMiniAppEditTools } from '../../src/built-in/chat/rendering/miniAppEditTools';
import { createEmptyCell, createEmptyNotebook, parseNotebook, serialiseNotebook } from '../../src/editor/panes/notebook/notebookModel';
import { _resetResourceRegistryForTest } from '../../src/services/toolResourceRegistry';
import { _resetCheckpointsForTests, latestCheckpoint } from '../../src/services/fileCheckpointService';
import type { IChatTool, IToolResult } from '../../src/services/chatTypes';

const token = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) } as never;
const run = (tool: IChatTool, args: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<IToolResult> =>
  tool.handler(args, token, { sessionId: 's1', ...extra } as never);

function workspace(files: Record<string, string>) {
  const folder = (p: string): Array<{ name: string; type: 'file' | 'directory'; size: number }> => {
    const at = p === '.' ? '' : `${p}/`;
    const seen = new Map<string, { name: string; type: 'file' | 'directory'; size: number }>();
    for (const [path, text] of Object.entries(files)) {
      if (!path.startsWith(at)) continue;
      const [name, ...rest] = path.slice(at.length).split('/');
      seen.set(name, { name, type: rest.length ? 'directory' : 'file', size: text.length });
    }
    return [...seen.values()];
  };
  const fs = {
    workspaceRootName: 'ws',
    readdir: async (p: string) => { const list = folder(p); if (p in files || (!list.length && p !== '.')) throw new Error('ENOENT'); return list; },
    exists: async (p: string) => p in files || folder(p).length > 0,
    readFileContent: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return { content: files[p], type: 'text' as const, totalChars: files[p].length }; },
  } as never;
  const writer = { writeFile: async (p: string, c: string) => { files[p] = c; }, isPathAllowed: () => true } as never;
  return { files, fs, writer, read: createReadFileTool(fs), write: createWriteFileTool(fs, writer), edit: createEditFileTool(fs, writer) };
}
const lines = (n: number, of = 'line'): string => Array.from({ length: n }, (_, i) => `${of} ${i + 1}`).join('\n');

beforeEach(() => { _resetResourceRegistryForTest(); _resetCheckpointsForTests(); });

describe('fs_write_file', () => {
  it('refuses to replace a file of which only a part was read', async () => {
    const w = workspace({ 'big.md': lines(2000) });
    await run(w.read, { path: 'big.md', start_line: 1, end_line: 5 });
    const r = await run(w.write, { path: 'big.md', content: 'line 1 changed' });
    expect(r.isError).toBe(true);
    expect(r.content).toMatch(/only part.*2000 lines/);
    expect(w.files['big.md']).toBe(lines(2000));
  });

  it('a file longer than one read can be made anew when that is said', async () => {
    const w = workspace({ 'long.csv': lines(9000) });
    await run(w.read, { path: 'long.csv', start_line: 1, end_line: 5 });
    const r = await run(w.write, { path: 'long.csv', content: 'fresh' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('longer than one read');
    expect((await run(w.write, { path: 'long.csv', content: 'fresh', allow_shrink: true })).isError).toBeFalsy();
    expect(latestCheckpoint()).toBeTruthy();
  });

  it('refuses a write that would lose much of the file, with what would go; allow_shrink says it is meant', async () => {
    const w = workspace({ 'a.md': lines(20) });
    await run(w.read, { path: 'a.md' });
    const r = await run(w.write, { path: 'a.md', content: 'line 1 changed' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('- line 2');
    expect(w.files['a.md']).toBe(lines(20));
    const meant = await run(w.write, { path: 'a.md', content: 'line 1 changed', allow_shrink: true });
    expect(meant.isError).toBeFalsy();
    expect(meant.content).toMatch(/it had 20 lines/);
    expect(meant.content).toMatch(/no longer there: 20/);
  });

  it('refuses to write over what changed since it was read', async () => {
    const w = workspace({ 'a.md': lines(20) });
    await run(w.read, { path: 'a.md' });
    w.files['a.md'] = `${lines(20)}\nthe user's new line`;
    const r = await run(w.write, { path: 'a.md', content: lines(20, 'row') });
    expect(r.isError).toBe(true);
    expect(r.content).toMatch(/changed since/);
  });

  it('refuses a missing or object `content`, and never writes "[object Object]" or an empty file', async () => {
    const w = workspace({ 'c.json': '{"a":1}' });
    await run(w.read, { path: 'c.json' });
    for (const args of [{ path: 'c.json' }, { path: 'c.json', content: null }, { path: 'c.json', content: { a: 2 } }, { path: 'c.json', content: '' }]) {
      expect((await run(w.write, args)).isError, JSON.stringify(args)).toBe(true);
    }
    expect(w.files['c.json']).toBe('{"a":1}');
  });

  it('refuses a line that stands in for the rest of the file', async () => {
    const w = workspace({ 'a.ts': lines(6, 'const a') });
    await run(w.read, { path: 'a.ts' });
    for (const stand of ['// ... rest of the code unchanged', '# … existing content here', '<!-- rest of the file stays the same -->', '[... truncated]']) {
      const r = await run(w.write, { path: 'a.ts', content: `${lines(6, 'const b')}\n${stand}` });
      expect(r.isError, stand).toBe(true);
    }
    expect((await run(w.write, { path: 'a.ts', content: `${lines(6, 'const b')}\nconst rest = [...existing];` })).isError).toBeFalsy();
  });
});

describe('fs_edit_file', () => {
  it('refuses an omitted new_content instead of deleting the text', async () => {
    const w = workspace({ 'e.md': 'keep\nGONE\nkeep2' });
    await run(w.read, { path: 'e.md' });
    expect((await run(w.edit, { path: 'e.md', old_content: 'GONE' })).isError).toBe(true);
    expect(w.files['e.md']).toBe('keep\nGONE\nkeep2');
    const r = await run(w.edit, { path: 'e.md', old_content: 'GONE\n', new_content: '' });
    expect(w.files['e.md']).toBe('keep\nkeep2');
    expect(r.content).toMatch(/deleted/);
    expect(r.content).toContain('- GONE');
  });

  it('edits across lines of a file with Windows line ends, and keeps them', async () => {
    const w = workspace({ 'w.md': 'one\r\ntwo\r\nthree\r\n' });
    await run(w.read, { path: 'w.md' });
    const r = await run(w.edit, { path: 'w.md', old_content: 'one\ntwo', new_content: 'ONE\nTWO' });
    expect(r.isError).toBeFalsy();
    expect(w.files['w.md']).toBe('ONE\r\nTWO\r\nthree\r\n');
  });

  it('an edit after a partial read does not open the whole file to being replaced', async () => {
    const w = workspace({ 'big.md': lines(100) });
    await run(w.read, { path: 'big.md', start_line: 1, end_line: 3 });
    await run(w.edit, { path: 'big.md', old_content: 'line 1\n', new_content: 'LINE 1\n' });
    expect((await run(w.write, { path: 'big.md', content: lines(100, 'row') })).content).toMatch(/only part/);
  });
});

describe('fs_delete_file', () => {
  const bridge = (deletedPermanently: boolean) => {
    const gone: string[] = [];
    vi.stubGlobal('parallxElectron', { fs: { delete: async (p: string) => { gone.push(p); return { error: null, deletedPermanently }; } } });
    return gone;
  };
  it('refuses a folder and the workspace itself', async () => {
    const w = workspace({ 'notes/a.md': 'x', 'b.md': 'y' });
    const gone = bridge(false);
    const del = createDeleteFileTool(w.fs, w.writer, '/ws');
    for (const path of ['notes', 'notes/', './', '.', '/']) expect((await run(del, { path })).isError, path).toBe(true);
    expect(gone).toEqual([]);
    expect((await run(del, { path: 'notes/a.md' })).content).toMatch(/moved to trash/);
    expect(gone).toEqual(['/ws/notes/a.md']);
  });
  it('says so when the file is not in the trash', async () => {
    bridge(true);
    const w = workspace({ 'b.md': 'y' });
    const r = await run(createDeleteFileTool(w.fs, w.writer, '/ws'), { path: 'b.md' });
    expect(r.content).toMatch(/permanently/);
    expect(r.content).not.toMatch(/moved to trash/);
  });
});

describe('fs_read_file', () => {
  it('a zero in every optional number is a blank, not page 1', async () => {
    const w = workspace({ 'a.md': lines(20) });
    const r = await run(w.read, { path: 'a.md', start_line: 0, end_line: 0, start_page: 0, end_page: 0 });
    expect(r.isError).toBeFalsy();
    expect(r.content).toContain('line 20');
  });

  it('takes a line number written as text, and refuses what it cannot use', async () => {
    const w = workspace({ 'big.md': lines(100) });
    expect((await run(w.read, { path: 'big.md', start_line: '10', end_line: '12' })).content).toMatch(/lines 10-12 of 100/);
    for (const args of [{ start_line: 'ten' }, { start_line: 500 }, { start_page: 2 }, { start_line: 9, end_line: 3 }]) {
      expect((await run(w.read, { path: 'big.md', ...args })).isError, JSON.stringify(args)).toBe(true);
    }
  });
  it('a range that does not fit says where it stopped and how to read on', async () => {
    const w = workspace({ 'big.ts': lines(2000, 'a rather long line of code number') });
    const r = await run(w.read, { path: 'big.ts', start_line: 1, end_line: 2000 }, { resultCharBudget: 10_000 });
    const m = /Stopped at line (\d+) of 2000.*start_line=(\d+)/.exec(r.content)!;
    expect(Number(m[2])).toBe(Number(m[1]) + 1);
    expect(r.content).toContain(`number ${m[1]}\n`);
  });
});

describe('searching', () => {
  it('a folder that is not there is an error, not "no match"', async () => {
    const w = workspace({ 'a.md': 'needle' });
    expect((await run(createGrepSearchTool(w.fs), { pattern: 'needle', path: 'nope' })).isError).toBe(true);
    expect((await run(createSearchFilesTool(w.fs), { pattern: 'a', path: 'nope' })).isError).toBe(true);
  });
  it('says what was not searched', async () => {
    const w = workspace({ 'huge.md': 'x'.repeat(600_000), 'a/b/c/d/e/f/deep.md': 'needle', 'Clark.pdf': 'p' });
    const r = await run(createGrepSearchTool(w.fs), { pattern: 'needle' });
    expect(r.content).toMatch(/Not searched:/);
    expect(r.content).toContain('huge.md');
    expect(r.content).toContain('a/b/c/d/e');
    expect(r.content).toMatch(/1 document/);
  });
  it('counts every file that matches, not only those it lists, and reads *.md', async () => {
    const w = workspace(Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`a${i}.md`, 'x'])));
    expect((await run(createSearchFilesTool(w.fs), { pattern: 'a' })).content).toMatch(/Found 80 files.*first 50/);
    expect((await run(createSearchFilesTool(w.fs), { pattern: 'a7?.md' })).content).toMatch(/Found 10 file/);
  });
});

describe('notebooks', () => {
  const nb = (...sources: string[]): string => {
    const doc = createEmptyNotebook();
    doc.cells = sources.map((s) => { const c = createEmptyCell('code'); c.source = s; return c; });
    return serialiseNotebook(doc);
  };
  const open = (files: Record<string, string>, live?: unknown) => {
    const w = workspace(files);
    const [create, read, edit] = createNotebookFileTools(w.fs, w.writer, (() => live) as never);
    return { ...w, create, read, edit, sources: () => parseNotebook(w.files['n.ipynb']).cells.map((c) => c.source) };
  };

  it('repeating a delete does not take the next cell', async () => {
    const t = open({ 'n.ipynb': nb('a', 'b', 'c') });
    await run(t.read, { path: 'n.ipynb' });
    const args = { path: 'n.ipynb', operation: 'delete', index: 1, cell_begins: 'b' };
    const first = await run(t.edit, args);
    expect(first.content).toMatch(/Deleted cell 1 \(code\): b/);
    expect(first.content).toContain('cell 1 (code): c');
    const again = await run(t.edit, args);
    expect(again.isError).toBe(true);
    expect(t.sources()).toEqual(['a', 'c']);
    expect(latestCheckpoint()).toMatchObject({ path: 'n.ipynb', tool: 'notebook_edit_cell' });
    expect(parseNotebook(latestCheckpoint()!.priorContent!).cells).toHaveLength(3);
  });

  it('refuses a replace or an insert with no text, an unknown type, and a cell nobody named', async () => {
    const t = open({ 'n.ipynb': nb('a', 'b') });
    await run(t.read, { path: 'n.ipynb' });
    for (const args of [
      { operation: 'replace', index: 0, cell_begins: 'a' }, { operation: 'insert', index: 0 },
      { operation: 'replace', index: 0, cell_begins: 'a', type: 'python', source: 'x' },
      { operation: 'replace', index: 0, source: 'x' }, { operation: 'delete', index: 0 },
    ]) expect((await run(t.edit, { path: 'n.ipynb', ...args })).isError, JSON.stringify(args)).toBe(true);
    expect(t.sources()).toEqual(['a', 'b']);
  });

  it('reads cells in the file format\'s own shape and as JSON text, and refuses what has no text', async () => {
    const t = open({});
    await run(t.create, { path: 'n.ipynb', cells: '[{"cell_type":"markdown","source":["# T\\n","body"]},{"source":"x"}]' });
    expect(t.sources()).toEqual(['# T\nbody', 'x']);
    expect(parseNotebook(t.files['n.ipynb']).cells[0].cellType).toBe('markdown');
    for (const cells of [['print(1)'], [{ type: 'code' }], 'print(1)']) {
      expect((await run(t.create, { path: 'm.ipynb', cells })).isError).toBe(true);
    }
    expect(t.files['m.ipynb']).toBeUndefined();
  });

  it('an overwrite that loses most cells is refused, and one that is meant can be undone', async () => {
    const t = open({ 'n.ipynb': nb('a', 'b', 'c', 'd') });
    await run(t.read, { path: 'n.ipynb' });
    const args = { path: 'n.ipynb', overwrite: true, cells: [{ source: 'a2' }] };
    expect((await run(t.create, args)).content).toMatch(/would be lost:\n- a\n- b/);
    expect(t.sources()).toHaveLength(4);
    expect((await run(t.create, { ...args, allow_shrink: true })).content).toMatch(/it had 4 cell\(s\) and now has 1/);
    expect(parseNotebook(latestCheckpoint()!.priorContent!).cells).toHaveLength(4);
  });

  it('reads the open tab, so its indices are the ones an edit uses', async () => {
    const doc = parseNotebook(nb('unsaved', 'a'));
    const t = open({ 'n.ipynb': nb('a') }, { resolve: async () => doc, markDirty() {}, save: async () => {} });
    expect((await run(t.read, { path: 'n.ipynb' })).content).toContain('unsaved');
  });

  it('a long notebook says where it stopped and reads on from there', async () => {
    const t = open({ 'n.ipynb': nb(...Array.from({ length: 10 }, (_, i) => `${i} ${'x'.repeat(1_000)}`)) });
    const r = await run(t.read, { path: 'n.ipynb' }, { resultCharBudget: 4_500 });
    const next = Number(/startCell=(\d+)/.exec(r.content)![1]);
    expect((await run(t.read, { path: 'n.ipynb', startCell: next })).content).toContain(`--- cell ${next} (code)`);
    expect((await run(t.create, { path: 'n.ipynb', overwrite: true, cells: [{ source: 'z' }] })).content).toMatch(/only part/);
  });
});

describe('plan_update', () => {
  it('a call with one step changes that step and keeps the others', async () => {
    let plan: any;
    const tool = createPlanUpdateTool({ readPlan: () => plan, writePlan: (_s, p) => { plan = p; } });
    await run(tool, { goal: 'g', steps: [{ text: 'One', status: 'active' }, { text: 'two' }, { text: 'three' }], note: 'n' });
    await run(tool, { steps: [{ text: 'one.', status: 'done' }], note: '' });
    expect(plan.steps.map((s: any) => [s.text, s.status])).toEqual([['One', 'done'], ['two', 'pending'], ['three', 'pending']]);
    expect(plan.note).toBe('n');
    const dropped = await run(tool, { steps: [{ text: 'other', status: 'active' }], replace_steps: true, clear_note: true });
    expect(dropped.content).toMatch(/Taken out of the plan, not done: "two", "three"/);
    expect(plan.note).toBeUndefined();
    expect((await run(tool, { remove_steps: ['nope'] })).isError).toBe(true);
  });
});

describe('memory', () => {
  it('searching the daily logs without a date searches every day; a date means the daily log', async () => {
    const asked: any[] = [];
    const tool = createMemorySearchTool({ isReady: () => true, search: async (_q: string, o: unknown) => { asked.push(o); return []; } } as never);
    await run(tool, { query: 'q', layer: 'daily' });
    await run(tool, { query: 'q', date: '2026-02-03' });
    expect(asked).toEqual([{ layer: 'daily', date: undefined }, { layer: 'daily', date: '2026-02-03' }]);
    expect((await run(tool, { query: 'q', date: '2026-02-31' })).isError).toBe(true);
    expect((await run(tool, { query: 'q', layer: 'lessons' })).isError).toBe(true);
    expect((await run(createMemoryGetTool(undefined), { layer: 'lesson' })).content).toMatch(/durable, daily/);
  });

  const memory = (files: Record<string, string>) => ({
    getUserFileRelativePath: () => 'USER.md', getDurableMemoryRelativePath: () => 'MEMORY.md', getDailyMemoryRelativePath: () => 'daily.md',
    readUserFile: async () => files.user ?? '', writeUserFile: async (c: string) => { files.user = c; },
    readDurableMemory: async () => '', parseMemoryIndex: async () => [], removeMemoryIndexEntry: async () => {}, archiveLessonFile: async () => false,
    readLessonFile: async (s: string) => files[s] ?? '', writeLessonFile: async (s: string, c: string) => { files[s] = c; }, addMemoryIndexEntry: async () => {},
    readDailyMemory: async () => files.daily ?? '', appendDailyMemory: async (t: string) => { files.daily = `${files.daily ?? ''}\n${t}`; },
  }) as never;

  it('adding a lesson that exists does not write over it, and a part does not replace it', async () => {
    const files: Record<string, string> = { tail: lines(12, 'rule') };
    const tool = createMemoryEditTool(memory(files));
    const add = await run(tool, { file: 'lesson', action: 'add', slug: 'tail', description: 'd', entry: 'new' });
    expect(add.isError).toBe(true);
    expect(add.content).toContain('rule 12');
    const part = await run(tool, { file: 'lesson', action: 'replace', slug: 'tail', entry: 'rule 1 changed' });
    expect(part.content).toMatch(/would be lost/);
    expect(files.tail).toBe(lines(12, 'rule'));
  });

  it('a target that is there twice is refused, and a change shows how it reads now', async () => {
    const files: Record<string, string> = { user: '- likes tea\n- likes coffee\n- dark mode\n' };
    const tool = createMemoryEditTool(memory(files));
    const vague = await run(tool, { file: 'USER', action: 'remove', target: 'likes' });
    expect(vague.isError).toBe(true);
    expect(vague.content).toContain('- likes coffee');
    const r = await run(tool, { file: 'USER', action: 'replace', target: '- dark mode', entry: '- light mode' });
    expect(r.content).toMatch(/It was:\n- - dark mode\nThat part now reads:\n- likes coffee\n- light mode/);
    expect((await run(tool, { file: 'USER', action: 'add', entry: '- likes tea' })).content).toMatch(/Nothing was added/);
  });
});

describe('surface_send to files', () => {
  it('goes through fs_write_file, or is refused', async () => {
    const w = workspace({ 'big.md': lines(20) });
    const router = { sendWithOrigin: vi.fn() } as never;
    const through = createSurfaceSendTool(router, w.write);
    const args = { surfaceId: 'filesystem', content: 'hi', metadata: { path: 'big.md' } };
    expect((await run(through, args)).content).toMatch(/not read/);
    expect((await run(through, { ...args, metadata: { path: '/etc/x', allowAbsolute: true } })).isError).toBe(true);
    expect((await run(through, { ...args, metadata: { path: 'new.md' } })).isError).toBeFalsy();
    expect(w.files).toMatchObject({ 'big.md': lines(20), 'new.md': 'hi' });
    expect((await run(createSurfaceSendTool(router), args)).isError).toBe(true);
    expect((router as any).sendWithOrigin).not.toHaveBeenCalled();
  });
});

describe('skill_draft and heartbeat_watch', () => {
  it('a draft that is waiting is not written over unless that is said', async () => {
    const w = workspace({});
    const tool = createSkillDraftTool(w.writer, w.fs);
    const path = '.parallx/skills/_drafts/weekly/SKILL.md';
    await run(tool, { name: 'weekly', description: 'd', steps: '1. long' });
    const second = { name: 'weekly', description: 'd', steps: '1. short' };
    expect((await run(tool, second)).isError).toBe(true);
    expect(w.files[path]).toContain('1. long');
    expect((await run(tool, { ...second, replace: true })).content).toMatch(/Replaced the draft/);
    expect(latestCheckpoint()!.priorContent).toContain('1. long');
  });

  const FILE = '# Mine\n\n## Watch\n\n- Watch rent\n- Watch rent daily\n- The tests\n';
  const watches = (text: string | null, exists = true) => {
    const box = { text };
    return { box, tool: createHeartbeatWatchTool({ readFile: async () => box.text, writeFile: async (_p, c) => { box.text = c; }, exists: async () => exists }) };
  };
  it('a match on several watches removes none; the whole text of one removes that one', async () => {
    const { box, tool } = watches(FILE);
    const vague = await run(tool, { action: 'remove', match: 'watch' });
    expect(vague.isError).toBe(true);
    expect(JSON.parse(vague.content).matching).toEqual(['Watch rent', 'Watch rent daily']);
    expect(box.text).toBe(FILE);
    expect(JSON.parse((await run(tool, { action: 'remove', match: 'watch rent' })).content)).toMatchObject({ removed: 1, removedWatches: ['Watch rent'], watches: ['Watch rent daily', 'The tests'] });
    expect(latestCheckpoint()!.priorContent).toBe(FILE);
    expect(JSON.parse((await run(tool, { action: 'remove', match: 't', all: true })).content).watches).toEqual([]);
  });
  it('a file that is there and cannot be read is not written over', async () => {
    const { box, tool } = watches(null);
    expect((await run(tool, { action: 'add', watch: 'x' })).isError).toBe(true);
    expect(box.text).toBeNull();
  });
});

describe('sessions_spawn', () => {
  it('refuses a profile or tool list it cannot read, and an empty answer is not success', async () => {
    const spawn = vi.fn(async () => ({ status: 'completed', runId: 'r', durationMs: 1, result: '' }));
    const tool = createSessionsSpawnTool({ spawn } as never);
    expect((await run(tool, { task: 't', profile: 'read-only' })).content).toMatch(/reader, worker/);
    expect((await run(tool, { task: 't', tools: 'fs_read_file' })).isError).toBe(true);
    expect(spawn).not.toHaveBeenCalled();
    expect((await run(tool, { task: 't', profile: 'reader' })).isError).toBe(true);
  });
});

describe('terminal_run_command and python_run_script', () => {
  it('blocks a destructive program where a command begins, not its letters elsewhere', () => {
    for (const ok of ['git log --pretty=format:%h', 'npm run format', 'Get-Date -Format yyyy', 'Get-Process | Format-Table', 'git commit -m "format code"', 'python -m information', 'cat asphalt.txt', 'npx prettier --check . # format']) {
      expect(isCommandBlocked(ok), ok).toBe(false);
    }
    for (const bad of ['format c:', 'FORMAT D: /q', 'echo hi && format d:', 'cmd /c format d:', 'cmd.exe /c "format d: /y"', 'powershell -Command "format d:"', 'bash -c "shutdown now"', 'C:\\Windows\\System32\\format.com d:',
      'sudo reboot', 'sudo -n /sbin/shutdown -h now', 'shutdown /s', 'halt', 'init 0', 'echo x; init 6', 'rm -rf /', 'sudo mkfs.ext4 /dev/sda', 'dd if=/dev/zero of=/dev/sda', ':(){:|:&};:', 'Get-Disk | Clear-Disk -RemoveData', 'Start-Process shutdown', 'systemctl poweroff', '$(reboot)']) {
      expect(isCommandBlocked(bad), bad).toBe(true);
    }
  });
  const shell = (result: Record<string, unknown>) => createRunCommandTool({ exec: async () => ({ stdout: '', stderr: '', exitCode: 0, error: null, ...result }) } as never);
  it('a command that failed is an error; a search that found nothing is not; the end of a long output is kept', async () => {
    expect((await run(shell({ exitCode: 1, stderr: 'boom' }), { command: 'npm test' })).isError).toBe(true);
    expect((await run(shell({ exitCode: 1 }), { command: 'grep x a.txt' })).content).toMatch(/nothing was found/);
    const long = await run(shell({ stdout: `${'x'.repeat(80_000)}THE END` }), { command: 'ls' });
    expect(long.content).toMatch(/30007 of 80007 characters left out/);
    expect(long.content.endsWith('THE END')).toBe(true);
    expect((await run(shell({}), { command: 'ls', timeout: 60 })).content).toMatch(/1000 or more/);
  });
  it('keeps the end of a script\'s output, where the traceback is', async () => {
    const output = `${'x'.repeat(50_000)}\nZeroDivisionError: division by zero`;
    const tool = createPythonRunScriptTool({
      runScript: async () => ({ ok: true, handle: { runId: 'r' } }), onDidRunData: () => ({ dispose() {} }), onDidRunExit: () => ({ dispose() {} }),
      recentRuns: () => [{ runId: 'r', exitCode: 1, output, durationMs: 1 }],
    } as never);
    expect((await run(tool, { scriptPath: 'a.py' })).content).toContain('ZeroDivisionError: division by zero');
  });
});

describe('transcripts and logs', () => {
  it('a search shows the lines that hold the words, and says when there are more results', async () => {
    const text = `${lines(3000, 'User: filler')}\nUser: ${'so '.repeat(400)}the tail factor is 1.05 ${'and '.repeat(400)}\n${lines(3000, 'User: filler')}`;
    const search = vi.fn(async () => Array.from({ length: 11 }, (_, i) => ({ sourceId: `s${i}`, contextPrefix: '', text, score: 1, sessionId: `s${i}` })));
    const r = await run(createTranscriptSearchTool({ search } as never), { query: 'tail factor' });
    expect(r.content).toMatch(/best 10.*there are more/);
    expect(r.content).toContain('the tail factor is 1.05');
    expect(r.content.length).toBeLessThan(25_000);
  });
  it('a long transcript reads on from the line it stopped at', async () => {
    const turn = (i: number) => JSON.stringify({ type: 'message', message: { role: 'user', content: [{ type: 'text', text: `turn ${i} ${'x'.repeat(200)}` }] } });
    const w = workspace({ '.parallx/sessions/s9.jsonl': Array.from({ length: 200 }, (_, i) => turn(i)).join('\n') });
    const tool = createTranscriptGetTool(w.fs);
    const r = await run(tool, { sessionId: 's9' }, { resultCharBudget: 5_000 });
    const next = Number(/start_line=(\d+)/.exec(r.content)?.[1]);
    expect(next).toBeGreaterThan(1);
    expect((await run(tool, { sessionId: 's9', start_line: next })).content).toMatch(new RegExp(`lines ${next} to`));
    expect((await run(tool, { sessionId: '../../secrets' })).isError).toBe(true);
  });
  it('an origin nobody has is refused; filters that fit nothing name the words there are', async () => {
    const log = { getEntries: () => [], getUnreadCount: () => 0, markRead: () => 0 };
    expect((await run(createAutonomyLogTool(log as never), { origin: 'scheduler' })).content).toMatch(/heartbeat, cron/);
    const query = async (o: { verb?: string }) => (o.verb ? [] : [{ ts: 0, actor: 'user', verb: 'edited', object: 'a', source: 'canvas', count: 1 }]);
    expect(JSON.parse((await run(createActivityLogTool({ query } as never), { verb: 'edit' })).content).verbs).toEqual(['edited']);
  });
});

describe('workflow_suggest', () => {
  it('refuses a trigger it cannot read instead of making a button of it', async () => {
    const addWorkflow = vi.fn();
    const tool = createWorkflowSuggestTool(() => ({ workflows: [], isSuggestionDismissed: () => false, addWorkflow }) as never);
    const base = { key: 'k', name: 'N', why: 'w', mission: 'm' };
    for (const trigger of ['daily at 9', { time: '09:00' }, { kind: 'monthly' }, { kind: 'weekly', day: 1.5, time: '09:00' }]) {
      expect((await run(tool, { ...base, trigger })).isError, JSON.stringify(trigger)).toBe(true);
    }
    expect(addWorkflow).not.toHaveBeenCalled();
  });
});

describe('mini_app_update', () => {
  const SRC = `title: Tasks\ndata: Name, Due (date)\nuse: chart\n<div>\n${lines(20, '<p>row')}\n</div>`;
  const setup = () => {
    const block = { pageId: 'p', blockId: 'b', pageTitle: 'Home', typeId: 'x', config: { src: SRC } as Record<string, unknown> };
    const [, read, update] = createMiniAppEditTools({ find: async () => [block], update: async (_p: string, _b: string, patch: Record<string, unknown>) => { block.config = { ...block.config, ...patch }; } } as never);
    return { block, read, update };
  };
  const at = { pageId: 'p', blockId: 'b' };
  it('refuses a fragment sent as the whole source, unread or read', async () => {
    const { block, read, update } = setup();
    const args = { ...at, source: 'title: Tasks\n<button>Add</button>' };
    expect((await run(update, args)).content).toMatch(/not read/);
    await run(read, at);
    const r = await run(update, args);
    expect(r.isError).toBe(true);
    expect(r.content).toContain('data: Name, Due (date)');
    expect(block.config.src).toBe(SRC);
  });
  it('changes one piece by find and replace_with, and says what went', async () => {
    const { block, update } = setup();
    const r = await run(update, { ...at, find: '<p>row 7\n', replace_with: '<p>seven\n' });
    expect(r.isError).toBeFalsy();
    expect(r.content).toMatch(/1 new or rewritten, 1 no longer there:\n- <p>row 7/);
    expect(block.config.src).toBe(SRC.replace('<p>row 7\n', '<p>seven\n'));
    expect((await run(update, { ...at, find: '<p>row', replace_with: 'x' })).content).toMatch(/more than once/);
    expect((await run(update, { ...at, find: 'data: Name, Due (date)\n', replace_with: '' })).isError).toBe(true);
  });
});
