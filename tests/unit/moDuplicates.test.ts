// moDuplicates.test.ts — the Duplicate Finder's grouping (duplicates.js):
// Exact groups byte-identical files by item, Look-alike groups photos whose
// hashes differ by a few bits and leaves one file's copies to Exact.
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error — JS module with no types
import { MO_LOOKALIKE_MAX, moDuplicateCount, moFactsThatDiffer, moMergeOps, moPlaceText, moSwapOps, moTrashCopyOps, moGroupExact, moGroupLookAlikes, moHashDistance, moHashParts, moSizeText } from '../../ext/media-organizer/duplicates.js';

describe('moGroupExact', () => {
  it('groups by hash, one entry per item, the most space to free first', () => {
    const groups = moGroupExact([
      { hash: 'a', type: 'photo', id: 1, size: 100 },
      { hash: 'a', type: 'photo', id: 2, size: 100 },
      { hash: 'b', type: 'video', id: 3, size: 5000 },
      { hash: 'b', type: 'video', id: 4, size: 5000 },
      { hash: 'c', type: 'photo', id: 5, size: 10 },
      { hash: 'c', type: 'photo', id: 5, size: 10 }, // one item's two files: not a duplicate
      { hash: 'd', type: 'photo', id: 6, size: 1 },
    ]);
    expect(groups.map((g: { id: number }[]) => g.map((r) => r.id))).toEqual([[3, 4], [1, 2]]);
  });
});

describe('look-alike hashes', () => {
  const h = (n: bigint) => moHashParts(n);

  it('splits a 64-bit hash, negative (as SQLite stores it) or not, and counts differing bits', () => {
    expect(h(0n)).toEqual({ hi: 0, lo: 0 });
    expect(h(-1n)).toEqual({ hi: 0xffffffff, lo: 0xffffffff });
    expect(moHashDistance(h(0n), h(-1n))).toBe(64);
    expect(moHashDistance(h(0b1011n), h(0n))).toBe(3);
    expect(moHashDistance(h(1n << 40n), h(0n))).toBe(1);
  });

  it('groups photos within the limit, and leaves one file\'s copies to Exact', () => {
    const near = (1n << 7n) - 1n; // 7 bits from 0
    const far = (1n << 9n) - 1n; // 9 bits from 0
    const row = (id: number, hash: bigint, md5?: string) => ({ id, md5, ...h(hash) });
    const groups = moGroupLookAlikes([
      row(1, 0n, 'x'), row(2, near, 'y'), row(3, far << 20n, 'z'),
      row(4, -1n, 'm'), row(5, -1n, 'm'), // the same file twice
    ]);
    expect(MO_LOOKALIKE_MAX).toBe(8);
    expect(groups.map((g: { id: number }[]) => g.map((r) => r.id))).toEqual([[1, 2]]);
  });
});

describe('moSizeText', () => {
  it('reads as a person would say it', () => {
    expect(moSizeText(512)).toBe('512 B');
    expect(moSizeText(812 * 1024)).toBe('812 KB');
    expect(moSizeText(2.4 * 1024 * 1024)).toBe('2.4 MB');
  });
});

describe('what a group says', () => {
  it('names a folder from where the library reads, with that folder first when there are several', () => {
    expect(moPlaceText('/home/a/Pictures/Travel/Skye', ['/home/a/Pictures'])).toBe('Travel / Skye');
    expect(moPlaceText('/home/a/Pictures', ['/home/a/Pictures/'])).toBe('Pictures');
    expect(moPlaceText('D:\\Photos\\Phone', ['D:\\Photos', 'E:\\Old'])).toBe('Photos / Phone');
    expect(moPlaceText('/home/a/Pictures2/x', ['/home/a/Pictures'])).toBe('/home/a/Pictures2/x');
  });

  it('says only what is not the same for all', () => {
    expect(moFactsThatDiffer([['900 × 600', '283 KB', 'Travel'], ['900 × 600', '52 KB', 'Phone']])).toEqual(['283 KB · Travel', '52 KB · Phone']);
    expect(moFactsThatDiffer([['', '1 KB', 'A'], ['2 × 2', '1 KB', 'A']])).toEqual(['', '2 × 2']);
    expect(moFactsThatDiffer([['a', 'b'], ['a', 'b']])).toEqual(['', '']);
  });
});

describe('the database', () => {
  let sdb: any;
  const all = (q: string, ...p: unknown[]) => sdb.prepare(q).all(...p);
  const run = (ops: { sql: string; params: unknown[] }[]) => { for (const o of ops) sdb.prepare(o.sql).run(...o.params); };
  const db = { get: async (q: string, p: unknown[] = []) => sdb.prepare(q).get(...p) };
  beforeEach(() => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    sdb = new DatabaseSync(':memory:');
    const dir = path.resolve(__dirname, '../../ext/media-organizer/db/migrations');
    for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
    sdb.exec(`INSERT INTO mo_folders (id, path) VALUES (1, '/p/A'), (2, '/p/B');
      INSERT INTO mo_files (id, basename, size, mod_time, folder_id) VALUES (1, 'a.jpg', 10, 't1', 1), (2, 'b.jpg', 20, 't2', 1), (3, 'c.jpg', 30, 't3', 2);
      INSERT INTO mo_fingerprints (file_id, type, value) VALUES (1, 'md5', 'x'), (2, 'md5', 'y'), (3, 'md5', 'z');
      INSERT INTO mo_photos (id, title, rating, color_label, details) VALUES (1, 'a.jpg', 0, NULL, ''), (2, 'b.jpg', 1, 'red', 'Skye'), (3, 'c.jpg', 0, 'blue', '');
      INSERT INTO mo_photos_files (photo_id, file_id, is_primary) VALUES (1, 1, 1), (2, 2, 1), (3, 3, 1);
      INSERT INTO mo_tags (id, name) VALUES (1, 'sea'), (2, 'rock');
      INSERT INTO mo_photos_tags (photo_id, tag_id, via_parent_id) VALUES (1, 1, 0), (2, 1, 0), (2, 2, 1);
      INSERT INTO mo_albums (id, title, folder_id) VALUES (1, 'Best', NULL), (2, 'A', 1);
      INSERT INTO mo_albums_photos (album_id, photo_id, position) VALUES (1, 2, 4), (2, 2, 0);
      INSERT INTO mo_plans (id, title, photo_id) VALUES (1, 'Sea painting', 2);
      INSERT INTO mo_photo_edits (photo_id, recipe_json) VALUES (2, '{"x":1}')`);
  });

  it('the one kept takes the tags, albums, favourite, label, notes and paintings of the ones removed; a folder’s own album stays behind', () => {
    run(moMergeOps('photo', 1, [2, 3], false));
    expect(all('SELECT tag_id AS t, via_parent_id AS v FROM mo_photos_tags WHERE photo_id = 1 ORDER BY tag_id').map((r: any) => [r.t, r.v])).toEqual([[1, 0], [2, 1]]);
    expect(all('SELECT album_id AS a FROM mo_albums_photos WHERE photo_id = 1').map((r: any) => r.a)).toEqual([1]);
    expect({ ...all('SELECT rating, color_label, details FROM mo_photos WHERE id = 1')[0] }).toEqual({ rating: 1, color_label: 'red', details: 'Skye' });
    expect(all('SELECT photo_id AS p FROM mo_plans')[0].p).toBe(1);
    expect(all('SELECT * FROM mo_photo_edits WHERE photo_id = 1')).toEqual([]);
    // Its own stay: a label it has is not replaced.
    run(moMergeOps('photo', 3, [2], true));
    expect(all('SELECT color_label AS c FROM mo_photos WHERE id = 3')[0].c).toBe('blue');
    expect(all('SELECT recipe_json AS r FROM mo_photo_edits WHERE photo_id = 3')[0].r).toBe('{"x":1}');
  });

  it('a video’s statements are ones the database takes', () => {
    sdb.exec("INSERT INTO mo_videos (id, title, rating) VALUES (1, 'v', 0), (2, 'w', 1)");
    run(moMergeOps('video', 1, [2], true));
    expect(all('SELECT rating AS r FROM mo_videos WHERE id = 1')[0].r).toBe(1);
  });

  it('keeping a copy puts the item where the copy lies, and the copy where the item lay', async () => {
    sdb.exec("INSERT INTO mo_file_copies (id, file_id, folder_id, basename, size, mod_time, md5) VALUES (7, 1, 2, 'a (1).jpg', 10, 't9', 'x')");
    expect(await moDuplicateCount(db)).toBe(2);
    run(moSwapOps(all('SELECT * FROM mo_files WHERE id = 1')[0], all('SELECT * FROM mo_file_copies WHERE id = 7')[0]));
    expect({ ...all('SELECT folder_id, basename, mod_time FROM mo_files WHERE id = 1')[0] }).toEqual({ folder_id: 2, basename: 'a (1).jpg', mod_time: 't9' });
    expect({ ...all('SELECT folder_id, basename, mod_time, file_id FROM mo_file_copies')[0] }).toEqual({ folder_id: 1, basename: 'a.jpg', mod_time: 't1', file_id: 1 });
    sdb.exec("UPDATE mo_photos SET deleted_at = 'now' WHERE id = 1");
    expect(await moDuplicateCount(db)).toBe(0); // the item is in Trash: its copy has nothing to be a copy of here
  });
});

describe('a copy the scan wrote down', () => {
  let sdb: any;
  const all = (q: string) => sdb.prepare(q).all().map((r: any) => ({ ...r }));
  const db = { get: async (q: string) => sdb.prepare(q).get() };
  beforeEach(() => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    sdb = new DatabaseSync(':memory:');
    const dir = path.resolve(__dirname, '../../ext/media-organizer/db/migrations');
    for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) sdb.exec(readFileSync(path.join(dir, f), 'utf8'));
    sdb.exec(`INSERT INTO mo_folders (id, path) VALUES (1, '/p/A'), (2, '/p/B');
      INSERT INTO mo_files (id, basename, size, mod_time, folder_id) VALUES (1, 'a.jpg', 10, 't1', 1), (2, 'v.mp4', 20, 't2', 1);
      INSERT INTO mo_fingerprints (file_id, type, value) VALUES (1, 'md5', 'x'), (2, 'md5', 'y'), (2, 'oshash', 'o');
      INSERT INTO mo_image_files (file_id, width, height, format) VALUES (1, 900, 600, 'jpg'); INSERT INTO mo_video_files (file_id, duration) VALUES (2, 4.5);
      INSERT INTO mo_photos (id, title) VALUES (5, 'a.jpg'); INSERT INTO mo_photos_files (photo_id, file_id, is_primary) VALUES (5, 1, 1);
      INSERT INTO mo_videos (id, title, duration) VALUES (6, 'v.mp4', 4.5); INSERT INTO mo_videos_files (video_id, file_id, is_primary) VALUES (6, 2, 1);
      INSERT INTO mo_file_copies (id, file_id, folder_id, basename, size, mod_time, md5) VALUES (1, 1, 2, 'a.jpg', 10, 't3', 'x'), (2, 2, 2, 'v.mp4', 20, 't4', 'y')`);
  });

  it('counts only while the file it was a copy of still has its bytes: an edited photo’s original is no copy of the edit', async () => {
    expect(await moDuplicateCount(db)).toBe(4);
    sdb.exec("UPDATE mo_fingerprints SET value = 'edited' WHERE file_id = 1");
    expect(await moDuplicateCount(db)).toBe(2);
  });

  it('goes to Trash as an item of its own, photo or video, so Restore brings it back', () => {
    for (const id of [1, 2]) for (const o of moTrashCopyOps(id)) sdb.prepare(o.sql).run(...o.params);
    expect(all('SELECT * FROM mo_file_copies')).toEqual([]);
    const q = (t: string, l: string, c: string) => all(`SELECT x.title, x.deleted_at IS NOT NULL AS binned, f.folder_id, f.basename, (SELECT value FROM mo_fingerprints WHERE file_id = f.id AND type = 'md5') AS md5 FROM ${t} x JOIN ${l} l ON l.${c} = x.id JOIN mo_files f ON f.id = l.file_id ORDER BY x.id`);
    expect(q('mo_photos', 'mo_photos_files', 'photo_id')).toEqual([{ title: 'a.jpg', binned: 0, folder_id: 1, basename: 'a.jpg', md5: 'x' }, { title: 'a.jpg', binned: 1, folder_id: 2, basename: 'a.jpg', md5: 'x' }]);
    expect(q('mo_videos', 'mo_videos_files', 'video_id')).toEqual([{ title: 'v.mp4', binned: 0, folder_id: 1, basename: 'v.mp4', md5: 'y' }, { title: 'v.mp4', binned: 1, folder_id: 2, basename: 'v.mp4', md5: 'y' }]);
    expect(all('SELECT width FROM mo_image_files')).toEqual([{ width: 900 }, { width: 900 }]);
    expect(all('SELECT duration FROM mo_video_files')).toEqual([{ duration: 4.5 }, { duration: 4.5 }]);
  });
});

describe('the look-alike fingerprint', () => {
  // The two functions as main.js has them.
  const main = readFileSync(path.resolve(__dirname, '../../ext/media-organizer/main.js'), 'utf8');
  const fn = (name: string) => { const at = main.indexOf(`function ${name}(`); return main.slice(at, main.indexOf('\n}\n', at) + 2); };

  it('goes into the database and out again whole, not rounded to what a number holds', () => {
    const to = new Function(`${fn('moBigIntToSqlite')}; return moBigIntToSqlite;`)(); const from = new Function(`${fn('moSqliteToBigInt')}; return moSqliteToBigInt;`)();
    for (const h of [0n, 1n, 0xDBEFDBEFDBEFDBEFn, (1n << 64n) - 1n, (1n << 63n) + 1n]) expect(from(to(h))).toBe(h);
    expect(main.match(/ imf\.phash AS phash/g)).toBeNull();
  });

  it('reads its pixels one byte a character: as text, every bright pixel was the same', () => {
    const at = main.indexOf('async function moComputePHash(');
    expect(main.slice(at, main.indexOf('\n}\n', at))).toContain("readFile(tmp, 'latin1')");
  });
});
