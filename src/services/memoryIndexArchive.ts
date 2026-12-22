// memoryIndexArchive.ts — the memory index's second tier.
//
// MEMORY.md is an index of lessons, one line each, in the model's context
// every turn and so held to a size the user sets. When a new lesson would
// take it past that size, nothing is refused, merged, rewritten or deleted:
// the least-used lines move, word for word, to MEMORY-ARCHIVE.md beside it.
// That file is under `.parallx/memory/`, so the memory search reads it, and
// each lesson's body stays where it was (lessons/<slug>.md). A line can be
// put back in the index.
//
// "Least used" is counted here: each time a lesson is opened or written its
// count and day are kept in a small log beside the index (a `.log`, which
// the knowledge index does not read).

import type { URI } from '../platform/uri.js';

export const MEMORY_ARCHIVE_FILE = 'MEMORY-ARCHIVE.md';
export const LESSON_USAGE_FILE = 'lesson-usage.log';

const INDEX_LINE = /^- \[([^\]]+)\]\(lessons\/([^)]+)\.md\)\s+—\s+(.+)$/;

export const MEMORY_ARCHIVE_HEADER = [
  '# Memory Archive',
  '',
  'Lessons moved here from the index, word for word, when the index was',
  'full. Memory search reads this file, and each lesson\'s body is still at',
  'lessons/<slug>.md. A line can be put back in the index.',
  '',
].join('\n');

/** The files beside MEMORY.md that this keeps: read gives '' for one that is not there. */
export interface MemorySideFiles {
  read(name: string): Promise<string>;
  write(name: string, content: string): Promise<void>;
}

/** A memory store that also gives its side files (the chat's memory accessor does). */
export interface WithMemorySideFiles { readonly sideFiles?: MemorySideFiles }

interface SideFileService {
  exists(uri: URI): Promise<boolean>;
  readFile(uri: URI): Promise<{ content: string }>;
  writeFile(uri: URI, content: string): Promise<void>;
}

/** The side files of the memory folder at `root()` (undefined: no workspace folder). */
export function memorySideFiles(fileService: SideFileService, root: () => URI | undefined): MemorySideFiles {
  const at = (name: string): URI => {
    const dir = root();
    if (!dir) throw new Error('No workspace root folder available');
    return dir.joinPath(name);
  };
  return {
    read: async (name) => {
      const dir = root();
      if (!dir) return '';
      const uri = dir.joinPath(name);
      return (await fileService.exists(uri)) ? (await fileService.readFile(uri)).content.replace(/\r\n/g, '\n') : '';
    },
    write: (name, content) => fileService.writeFile(at(name), content),
  };
}

export interface LessonUse { readonly count: number; readonly last: number }

/** The usage log: one line a lesson, `slug<TAB>count<TAB>last use in ms`. */
export function parseLessonUsage(text: string): Map<string, LessonUse> {
  const out = new Map<string, LessonUse>();
  for (const line of text.split('\n')) {
    const [slug, count, last] = line.split('\t');
    if (!slug || !Number.isFinite(Number(count))) continue;
    out.set(slug, { count: Number(count), last: Number(last) || 0 });
  }
  return out;
}

export function formatLessonUsage(usage: ReadonlyMap<string, LessonUse>): string {
  return [...usage].sort((a, b) => a[0].localeCompare(b[0])).map(([slug, u]) => `${slug}\t${u.count}\t${u.last}`).join('\n') + '\n';
}

/** A lesson was opened or written: count it. Never fails the read or the write it follows. */
export async function recordLessonUse(files: MemorySideFiles | undefined, slug: string, now: number, inTurn = false): Promise<void> {
  if (!files || !slug) return;
  try {
    const count = async (): Promise<void> => {
      const usage = parseLessonUsage(await files.read(LESSON_USAGE_FILE));
      usage.set(slug, { count: (usage.get(slug)?.count ?? 0) + 1, last: now });
      await files.write(LESSON_USAGE_FILE, formatLessonUsage(usage));
    };
    // `inTurn`: the caller already holds the turn (a memory write counting the lesson it wrote).
    await (inTurn ? count() : oneMemoryChangeAtATime(count));
  } catch (err) {
    console.warn('[memory] a lesson\'s use could not be counted:', err);
  }
}

/** The lesson lines of an index or an archive, in file order, each as written. */
export function lessonLines(text: string): Array<{ slug: string; line: string }> {
  const out: Array<{ slug: string; line: string }> = [];
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const m = line.match(INDEX_LINE);
    if (m) out.push({ slug: m[2], line });
  }
  return out;
}

/**
 * Which lines leave the index to free at least `needed` characters: the
 * least-used first (fewest uses, then the longest unused, then the oldest
 * line), never `keep`. Fewer than needed when the index does not hold enough.
 */
export function pickLeastUsed(index: string, usage: ReadonlyMap<string, LessonUse>, needed: number, keep: string): string[] {
  const candidates = lessonLines(index)
    .map((entry, order) => ({ ...entry, order, use: usage.get(entry.slug) ?? { count: 0, last: 0 } }))
    .filter((entry) => entry.slug !== keep)
    .sort((a, b) => a.use.count - b.use.count || a.use.last - b.use.last || a.order - b.order);
  const picked: string[] = [];
  let freed = 0;
  for (const entry of candidates) {
    if (freed >= needed) break;
    picked.push(entry.slug);
    freed += entry.line.length + 1; // the line and its line break
  }
  return picked;
}

const withoutLessons = (text: string, slugs: ReadonlySet<string>): string =>
  text.split('\n').filter((raw) => { const m = raw.trimEnd().match(INDEX_LINE); return !(m && slugs.has(m[2])); }).join('\n');

const withLines = (text: string, header: string, lines: readonly string[]): string =>
  `${(text.trim() ? text : header).replace(/\n+$/, '')}\n${lines.join('\n')}\n`;

/** Move these lessons' lines from the index to the archive, each word for word. */
export function moveToArchive(index: string, archive: string, slugs: readonly string[]): { index: string; archive: string; moved: string[] } {
  const want = new Set(slugs);
  const lines = lessonLines(index).filter((entry) => want.has(entry.slug));
  if (lines.length === 0) return { index, archive, moved: [] };
  const moving = new Set(lines.map((entry) => entry.slug));
  // A line the archive already holds, letter for letter, is not written twice. One that differs is kept beside the new one: nothing is dropped.
  const held = new Set(lessonLines(archive).map((entry) => entry.line));
  const coming = [...new Set(lines.map((entry) => entry.line))].filter((line) => !held.has(line));
  return {
    index: withoutLessons(index, moving),
    archive: coming.length ? withLines(archive, MEMORY_ARCHIVE_HEADER, coming) : archive,
    moved: [...moving],
  };
}

/** Take a lesson's line out of the archive; undefined when it is not there. */
export function takeFromArchive(archive: string, slug: string): { archive: string; line: string } | undefined {
  const entry = lessonLines(archive).find((e) => e.slug === slug);
  if (!entry) return undefined;
  // That one line only: a second line for the same lesson, should the file hold one, stays.
  let taken = false;
  const rest = archive.split('\n').filter((raw) => { if (!taken && raw.trimEnd() === entry.line) { taken = true; return false; } return true; });
  return { archive: rest.join('\n'), line: entry.line };
}

/** What this needs of the memory store. */
export interface MemoryIndexStore {
  readDurableMemory(): Promise<string>;
  writeDurableMemory(content: string): Promise<void>;
}

/**
 * Make room in the index for `incoming` more characters under `cap`, by
 * moving the least-used lines to the archive. Returns the lessons moved;
 * null when room cannot be made (the index does not hold enough to move).
 * The archive is written before the index, so a failure between the two
 * leaves a line in both, never in neither.
 */
export async function makeRoomInIndex(store: MemoryIndexStore, files: MemorySideFiles, cap: number, projectedLength: number, keep: string): Promise<string[] | null> {
  const needed = projectedLength - cap;
  if (needed <= 0) return [];
  const index = await store.readDurableMemory();
  const picked = pickLeastUsed(index, parseLessonUsage(await files.read(LESSON_USAGE_FILE)), needed, keep);
  const next = moveToArchive(index, await files.read(MEMORY_ARCHIVE_FILE), picked);
  if (index.length - next.index.length < needed) return null;
  await files.write(MEMORY_ARCHIVE_FILE, next.archive);
  await store.writeDurableMemory(next.index);
  return next.moved;
}

/** How many lessons the archive holds. */
export async function archivedLessonCount(files: MemorySideFiles | undefined): Promise<number> {
  if (!files) return 0;
  try { return lessonLines(await files.read(MEMORY_ARCHIVE_FILE)).length; } catch { return 0; }
}

/** Drop every line of a lesson from the archive (the lesson was removed, or written again into the index). */
export async function dropFromArchive(files: MemorySideFiles | undefined, slug: string): Promise<boolean> {
  if (!files) return false;
  const archive = await files.read(MEMORY_ARCHIVE_FILE);
  if (!lessonLines(archive).some((entry) => entry.slug === slug)) return false;
  await files.write(MEMORY_ARCHIVE_FILE, withoutLessons(archive, new Set([slug])));
  return true;
}

let _turn: Promise<unknown> = Promise.resolve();
/**
 * One change to the memory files at a time: each reads a file, changes it
 * and writes it back, and two at once would each write over the other's line.
 */
export function oneMemoryChangeAtATime<T>(change: () => Promise<T>): Promise<T> {
  const run = _turn.then(change, change);
  _turn = run.catch(() => undefined);
  return run;
}

/**
 * Put an archived lesson's line back in the index, as it was written, making
 * room for it the same way. 'missing': it is not in the archive. 'no-room':
 * the index cannot hold it even with every other line moved out. 'in-index':
 * the index already holds a line for this lesson, which is never written over.
 */
export async function restoreToIndex(store: MemoryIndexStore, files: MemorySideFiles, cap: number, slug: string): Promise<{ moved: string[] } | 'missing' | 'no-room' | 'in-index'> {
  const taken = takeFromArchive(await files.read(MEMORY_ARCHIVE_FILE), slug);
  if (!taken) return 'missing';
  const withLine = (index: string): string => `${index.replace(/\n+$/, '')}\n${taken.line}\n`;
  const before = await store.readDurableMemory();
  if (lessonLines(before).some((entry) => entry.slug === slug)) return 'in-index';
  const moved = await makeRoomInIndex({ readDurableMemory: async () => before, writeDurableMemory: (c) => store.writeDurableMemory(c) }, files, cap, withLine(before).length, slug);
  if (moved === null) return 'no-room';
  // The index first, then the archive: a failure between the two leaves the line in both.
  const index = moved.length ? await store.readDurableMemory() : before;
  await store.writeDurableMemory(withLine(index));
  const now = takeFromArchive(await files.read(MEMORY_ARCHIVE_FILE), slug);
  if (now && now.line === taken.line) await files.write(MEMORY_ARCHIVE_FILE, now.archive);
  return { moved };
}
