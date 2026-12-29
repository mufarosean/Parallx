// memoryIndexArchive.test.ts — the memory index's second tier: at the cap
// the least-used lines move, word for word, to an archive; nothing is
// merged, rewritten or deleted; a line can be put back.

import { describe, expect, it } from 'vitest';
import {
  LESSON_USAGE_FILE, MEMORY_ARCHIVE_FILE, formatLessonUsage, lessonLines, moveToArchive, parseLessonUsage, pickLeastUsed, takeFromArchive,
  type MemorySideFiles,
} from '../../src/services/memoryIndexArchive';
import { createMemoryEditTool, createMemoryGetTool } from '../../src/built-in/chat/tools/memoryTools';
import type { IBuiltInToolWorkspaceMemory } from '../../src/built-in/chat/chatTypes';
import type { ICancellationToken } from '../../src/services/chatTypes';

const line = (slug: string, words: string): string => `- [${slug[0].toUpperCase()}${slug.slice(1).replace(/-/g, ' ')}](lessons/${slug}.md) — ${words}`;
const HEADER = '# Memory Index\n\nLong-term lessons.\n';
const index = (...lines: string[]): string => `${HEADER}\n${lines.join('\n')}\n`;

describe('choosing what leaves the index', () => {
  const text = index(line('alpha', 'When A.'), line('beta', 'When B.'), line('gamma', 'When C.'));
  const uses = (rows: Record<string, [number, number]>) => new Map(Object.entries(rows).map(([slug, [count, last]]) => [slug, { count, last }]));

  it('takes the least used first, and only as many as free the room needed', () => {
    const usage = uses({ alpha: [5, 300], beta: [1, 200], gamma: [1, 100] });
    expect(pickLeastUsed(text, usage, 1, 'new')).toEqual(['gamma']); // as few uses as beta, unused for longer
    expect(pickLeastUsed(text, usage, line('gamma', 'When C.').length + 2, 'new')).toEqual(['gamma', 'beta']);
  });

  it('a lesson never opened goes before one that was, the oldest line first', () => {
    expect(pickLeastUsed(text, uses({ beta: [2, 50] }), 1, 'new')).toEqual(['alpha']);
  });

  it('never takes the lesson being written', () => {
    expect(pickLeastUsed(text, uses({}), 1, 'alpha')).toEqual(['beta']);
  });

  it('reads back the usage log it writes, and skips lines that are not its own', () => {
    const usage = uses({ beta: [2, 50], alpha: [1, 9] });
    expect(parseLessonUsage(formatLessonUsage(usage))).toEqual(usage);
    expect(parseLessonUsage('junk\n\nalpha\tx\t1\nbeta\t3\t7\n')).toEqual(uses({ beta: [3, 7] }));
  });
});

describe('moving lines between the index and the archive', () => {
  const a = line('alpha', 'When A — with a dash, [brackets] and  two spaces.');
  const b = line('beta', 'When B.');

  it('moves a line word for word and leaves the rest of both files as they were', () => {
    const moved = moveToArchive(index(a, b), '', ['alpha']);
    expect(moved.moved).toEqual(['alpha']);
    expect(moved.index).toBe(index(b));
    expect(lessonLines(moved.archive)).toEqual([{ slug: 'alpha', line: a }]);
    expect(moved.archive.startsWith('# Memory Archive\n')).toBe(true);
    const again = moveToArchive(index(b), moved.archive, ['beta']);
    expect(lessonLines(again.archive).map((e) => e.line)).toEqual([a, b]);
  });

  it('a line the archive already holds is not written twice; one that differs is kept beside it, never dropped', () => {
    const first = moveToArchive(index(a), '', ['alpha']);
    expect(lessonLines(moveToArchive(index(a), first.archive, ['alpha']).archive)).toEqual([{ slug: 'alpha', line: a }]);
    const later = line('alpha', 'When A, said better.');
    const both = moveToArchive(index(later), first.archive, ['alpha']).archive;
    expect(lessonLines(both).map((e) => e.line)).toEqual([a, later]);
    // Taking one back leaves the other.
    const taken = takeFromArchive(both, 'alpha')!;
    expect(taken.line).toBe(a);
    expect(lessonLines(taken.archive).map((e) => e.line)).toEqual([later]);
  });

  it('moves nothing for a lesson the index does not hold', () => {
    expect(moveToArchive(index(a), 'kept', ['nope'])).toEqual({ index: index(a), archive: 'kept', moved: [] });
  });

  it('takes a line back out of the archive, or says it is not there', () => {
    const { archive } = moveToArchive(index(a, b), '', ['alpha', 'beta']);
    const taken = takeFromArchive(archive, 'alpha')!;
    expect(taken.line).toBe(a);
    expect(lessonLines(taken.archive)).toEqual([{ slug: 'beta', line: b }]);
    expect(takeFromArchive(archive, 'nope')).toBeUndefined();
  });
});

// ── The memory tools over a small index ──

function memory(cap: number) {
  const files = new Map<string, string>([['MEMORY.md', HEADER]]); // an index that exists, with its header
  const side = new Map<string, string>();
  const INDEX = 'MEMORY.md';
  const sideFiles: MemorySideFiles = { read: async (name) => side.get(name) ?? '', write: async (name, content) => { side.set(name, content); } };
  const parse = () => lessonLines(files.get(INDEX) ?? '').map((e) => ({ slug: e.slug, description: e.line.split(' — ').slice(1).join(' — '), path: `lessons/${e.slug}.md` }));
  const m = {
    files, side, sideFiles,
    getIndexCapChars: () => cap,
    readDurableMemory: async () => files.get(INDEX) ?? '',
    writeDurableMemory: async (content: string) => { files.set(INDEX, content.endsWith('\n') ? content : `${content}\n`); },
    readLessonFile: async (slug: string) => files.get(`lessons/${slug}.md`) ?? '',
    writeLessonFile: async (slug: string, content: string) => { files.set(`lessons/${slug}.md`, content); },
    archiveLessonFile: async (slug: string) => { const had = files.has(`lessons/${slug}.md`); if (had) { files.set(`_archive/lessons/${slug}.md`, files.get(`lessons/${slug}.md`)!); files.delete(`lessons/${slug}.md`); } return had; },
    parseMemoryIndex: async () => parse(),
    addMemoryIndexEntry: async (slug: string, description: string) => {
      const current = files.get(INDEX) ?? HEADER;
      const next = lessonLines(current).some((e) => e.slug === slug)
        ? current.split('\n').map((l) => (lessonLines(l)[0]?.slug === slug ? line(slug, description) : l)).join('\n')
        : `${current.replace(/\n+$/, '')}\n${line(slug, description)}\n`;
      files.set(INDEX, next);
    },
    removeMemoryIndexEntry: async (slug: string) => { files.set(INDEX, (files.get(INDEX) ?? '').split('\n').filter((l) => lessonLines(l)[0]?.slug !== slug).join('\n')); },
  };
  return m as typeof m & IBuiltInToolWorkspaceMemory;
}
const token = { isCancellationRequested: false } as ICancellationToken;
const slugs = (text: string) => lessonLines(text).map((e) => e.slug);

describe('the memory tools when the index is full', () => {
  const add = (m: ReturnType<typeof memory>, slug: string, description = `When ${slug} applies.`) =>
    createMemoryEditTool(m).handler({ file: 'lesson', action: 'add', slug, description, entry: `The rule of ${slug}.` }, token);

  it('adding a lesson moves the least-used line to the archive, word for word, and says so', async () => {
    const m = memory(HEADER.length + 150);
    await add(m, 'alpha'); await add(m, 'beta'); await add(m, 'gamma');
    const alphaLine = lessonLines(m.files.get('MEMORY.md')!)[0].line;
    // beta and gamma are opened; alpha never is.
    await createMemoryGetTool(undefined, m).handler({ name: 'beta' }, token);
    await createMemoryGetTool(undefined, m).handler({ name: 'gamma' }, token);
    const res = await add(m, 'delta');
    expect(res.isError).toBeFalsy();
    expect(res.content).toContain('moved, word for word, to MEMORY-ARCHIVE.md: alpha');
    expect(slugs(m.files.get('MEMORY.md')!)).toEqual(['beta', 'gamma', 'delta']);
    expect(m.files.get('MEMORY.md')!.length).toBeLessThanOrEqual(HEADER.length + 150);
    expect(lessonLines(m.side.get(MEMORY_ARCHIVE_FILE)!)).toEqual([{ slug: 'alpha', line: alphaLine }]);
    // Nothing deleted: the body is where it was, and can still be opened.
    expect(m.files.get('lessons/alpha.md')).toContain('The rule of alpha.');
    expect((await createMemoryGetTool(undefined, m).handler({ name: 'alpha' }, token)).content).toContain('The rule of alpha.');
  });

  it('the index read says the archive is there', async () => {
    const m = memory(HEADER.length + 110);
    await add(m, 'alpha'); await add(m, 'beta'); await add(m, 'gamma');
    const read = await createMemoryGetTool(undefined, m).handler({}, token);
    expect(read.content).toMatch(/1 older lesson is in MEMORY-ARCHIVE\.md/);
  });

  it('restore puts a line back as it was written, moving another out when it must', async () => {
    const m = memory(HEADER.length + 110);
    await add(m, 'alpha', 'When A — exactly  as written.');
    await add(m, 'beta'); await add(m, 'gamma');
    expect(slugs(m.side.get(MEMORY_ARCHIVE_FILE)!)).toEqual(['alpha']);
    const res = await createMemoryEditTool(m).handler({ file: 'lesson', action: 'restore', slug: 'alpha' }, token);
    expect(res.isError).toBeFalsy();
    expect(lessonLines(m.files.get('MEMORY.md')!).find((e) => e.slug === 'alpha')?.line).toBe(line('alpha', 'When A — exactly  as written.')); // as the index held it, two spaces and all
    expect(slugs(m.side.get(MEMORY_ARCHIVE_FILE)!)).not.toContain('alpha');
    // Every lesson is in exactly one of the two files.
    expect([...slugs(m.files.get('MEMORY.md')!), ...slugs(m.side.get(MEMORY_ARCHIVE_FILE)!)].sort()).toEqual(['alpha', 'beta', 'gamma']);
    expect(m.files.get('MEMORY.md')!.length).toBeLessThanOrEqual(HEADER.length + 110);
  });

  it('restore of a lesson that is not archived, or on another file, is refused in words', async () => {
    const m = memory(5000);
    await add(m, 'alpha');
    expect((await createMemoryEditTool(m).handler({ file: 'lesson', action: 'restore', slug: 'alpha' }, token)).content).toMatch(/not in MEMORY-ARCHIVE\.md/);
    const wrong = await createMemoryEditTool(m).handler({ file: 'MEMORY', action: 'restore', target: 'x' }, token);
    expect(wrong.isError).toBe(true);
    expect(slugs(m.files.get('MEMORY.md')!)).toEqual(['alpha']);
  });

  it('removing an archived lesson takes its line out of the archive and archives its file', async () => {
    const m = memory(HEADER.length + 110);
    await add(m, 'alpha'); await add(m, 'beta'); await add(m, 'gamma');
    const res = await createMemoryEditTool(m).handler({ file: 'lesson', action: 'remove', slug: 'alpha' }, token);
    expect(res.isError).toBeFalsy();
    expect(slugs(m.side.get(MEMORY_ARCHIVE_FILE)!)).toEqual([]);
    expect(m.files.has('_archive/lessons/alpha.md')).toBe(true);
  });

  it('a lesson written again while archived is in the index only', async () => {
    const m = memory(HEADER.length + 110);
    await add(m, 'alpha'); await add(m, 'beta'); await add(m, 'gamma');
    expect((await add(m, 'alpha', 'When A, again.')).isError).toBe(true); // it exists: adding is not how it is changed
    await createMemoryEditTool(m).handler({ file: 'lesson', action: 'replace', slug: 'alpha', description: 'When A, again.', entry: 'The body, again.' }, token);
    const everywhere = [...slugs(m.files.get('MEMORY.md')!), ...slugs(m.side.get(MEMORY_ARCHIVE_FILE)!)];
    expect(everywhere.filter((s) => s === 'alpha')).toEqual(['alpha']);
    expect(slugs(m.files.get('MEMORY.md')!)).toContain('alpha');
  });

  it('a line longer than the whole index may be is still refused, and nothing moves', async () => {
    const m = memory(HEADER.length + 110);
    await add(m, 'alpha');
    const res = await add(m, 'huge', 'x'.repeat(400));
    expect(res.isError).toBe(true);
    expect(slugs(m.files.get('MEMORY.md')!)).toEqual(['alpha']);
    expect(m.side.get(MEMORY_ARCHIVE_FILE)).toBeUndefined();
  });

  it('counts a use when a lesson is opened or written', async () => {
    const m = memory(5000);
    await add(m, 'alpha');
    await createMemoryGetTool(undefined, m).handler({ name: 'alpha' }, token);
    expect(parseLessonUsage(m.side.get(LESSON_USAGE_FILE)!).get('alpha')?.count).toBe(2);
  });

  it('a new description for an archived lesson goes in the index, and the old line gives way', async () => {
    const m = memory(HEADER.length + 110);
    await add(m, 'alpha'); await add(m, 'beta'); await add(m, 'gamma');
    expect(slugs(m.side.get(MEMORY_ARCHIVE_FILE)!)).toEqual(['alpha']);
    const res = await createMemoryEditTool(m).handler({ file: 'lesson', action: 'replace', slug: 'alpha', description: 'When A, said better.', entry: 'The better rule of alpha.' }, token);
    expect(res.isError).toBeFalsy();
    const inIndex = lessonLines(m.files.get('MEMORY.md')!);
    expect(inIndex.find((e) => e.slug === 'alpha')?.line).toBe(line('alpha', 'When A, said better.'));
    expect(slugs(m.side.get(MEMORY_ARCHIVE_FILE)!)).not.toContain('alpha');
    expect(m.files.get('MEMORY.md')!.length).toBeLessThanOrEqual(HEADER.length + 110);
    expect([...inIndex.map((e) => e.slug), ...slugs(m.side.get(MEMORY_ARCHIVE_FILE)!)].sort()).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('restore never writes over a line the index already holds for the lesson', async () => {
    const m = memory(5000);
    await add(m, 'alpha', 'The newer words.');
    m.side.set(MEMORY_ARCHIVE_FILE, `# Memory Archive\n\n${line('alpha', 'The older words.')}\n`);
    const res = await createMemoryEditTool(m).handler({ file: 'lesson', action: 'restore', slug: 'alpha' }, token);
    expect(res.isError).toBe(true);
    expect(lessonLines(m.files.get('MEMORY.md')!).map((e) => e.line)).toEqual([line('alpha', 'The newer words.')]);
    expect(lessonLines(m.side.get(MEMORY_ARCHIVE_FILE)!).map((e) => e.line)).toEqual([line('alpha', 'The older words.')]);
  });

  it('two writes at once do not write over each other', async () => {
    const m = memory(5000);
    await Promise.all([add(m, 'alpha'), add(m, 'beta'), add(m, 'gamma')]);
    expect(slugs(m.files.get('MEMORY.md')!).sort()).toEqual(['alpha', 'beta', 'gamma']);
    expect(parseLessonUsage(m.side.get(LESSON_USAGE_FILE)!).size).toBe(3);
  });

  it('/rewind keeps the prior text of the archive with the index', async () => {
    const { memoryWritePaths } = await import('../../src/built-in/chat/tools/memoryCheckpoints');
    expect(memoryWritePaths({ file: 'lesson', action: 'restore', slug: 'alpha' })).toEqual(expect.arrayContaining(['.parallx/memory/MEMORY.md', '.parallx/memory/MEMORY-ARCHIVE.md']));
  });
});
