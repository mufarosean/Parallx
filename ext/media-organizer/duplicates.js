// duplicates.js — the Duplicate Finder: one page, opened from the sidebar's
// Duplicates row (MEDIA_ORGANIZER_AUDIT 3.1 and step 4).
//
// Exact       files that are byte for byte the same (md5): the picture once, and
//             each place it lies in. An item of the library is one of them; the
//             rest are mostly copies the scan passed over (mo_file_copies).
// Look-alike  photos whose pictures are nearly the same (a 64-bit difference
//             hash, Hamming distance 8 or less), side by side. Opening it reads
//             the photos not yet hashed, with how far it is and Stop.
// Keep, on the one in use, removes the others through the library's own Delete
// (to Trash, or for good after asking, as the Delete setting says). The one
// kept takes their tags, albums, favourite and paintings first. Every action is
// a command (media-organizer.duplicates.*). The drawing and his words:
// docs/master-list/atelier-page-by-page.md.

import { moEl, moSurface } from './dom.js';
import { moOpenPlace } from './atelier-places.js';

/** Bits two photos may differ by and still look alike. */
export const MO_LOOKALIKE_MAX = 8;
/** Groups drawn at most; as they are settled the rest take their place. */
const MAX_GROUPS = 200;

let deps = null;
let lastTab = 'exact';
const pages = new Set();
/** Building the look-alike hashes; one run for every open page. */
const job = { running: false, stop: false, stopped: false, done: 0, total: 0, noTool: false, failed: new Set() }; // stopped: by Stop, until Continue

// ── Pure parts (tests/unit/moDuplicates.test.ts) ──

/** Byte-identical rows ({ hash, type, id, size, ... }) as groups of two or more items, the most space to free first. */
export function moGroupExact(rows) {
  const byHash = new Map();
  for (const r of rows || []) {
    if (r == null || r.hash == null) continue;
    let g = byHash.get(r.hash);
    if (!g) byHash.set(r.hash, (g = new Map()));
    const key = `${r.type}:${r.id}`;
    if (!g.has(key)) g.set(key, r);
  }
  const groups = [...byHash.values()].map((g) => [...g.values()]).filter((g) => g.length > 1);
  const freed = (g) => (g.length - 1) * (Number(g[0].size) || 0);
  return groups.sort((a, b) => freed(b) - freed(a) || b.length - a.length);
}

/** A 64-bit hash (BigInt) as two 32-bit halves, which compare far faster than BigInts. */
export function moHashParts(big) {
  const b = BigInt.asUintN(64, BigInt(big));
  return { hi: Number(b >> 32n), lo: Number(b & 0xffffffffn) };
}

function popcount32(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Bits that differ between two hashes given as { hi, lo }. */
export function moHashDistance(a, b) {
  return popcount32((a.hi ^ b.hi) >>> 0) + popcount32((a.lo ^ b.lo) >>> 0);
}

/**
 * Look-alike groups from rows with { hi, lo } (and an optional md5): each
 * group is a seed and every later row within `max` bits of it. A group whose
 * members are all one file's copies is left to the Exact tab.
 */
export function moGroupLookAlikes(rows, max = MO_LOOKALIKE_MAX) {
  const list = rows || [];
  const taken = new Uint8Array(list.length);
  const groups = [];
  for (let i = 0; i < list.length; i++) {
    if (taken[i]) continue;
    const group = [list[i]];
    taken[i] = 1;
    for (let j = i + 1; j < list.length; j++) {
      if (!taken[j] && moHashDistance(list[i], list[j]) <= max) { group.push(list[j]); taken[j] = 1; }
    }
    if (group.length < 2) continue;
    if (new Set(group.map((r, k) => r.md5 ?? `#${k}`)).size < 2) continue;
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
}

/** Where a folder is, for a person: from the folder the library reads, whose own name leads when there are several. */
export function moPlaceText(folder, roots) {
  const clean = (p) => String(p || '').replace(/[\\/]+$/, '');
  const f = clean(folder);
  const root = (roots || []).map(clean).filter((r) => f === r || (f.startsWith(r) && /[\\/]/.test(f[r.length]))).sort((a, b) => b.length - a.length)[0];
  if (root == null) return f;
  const name = root.split(/[\\/]/).pop();
  const rest = f.slice(root.length + 1).split(/[\\/]/).filter(Boolean);
  return ((roots.length > 1 || !rest.length) ? [name, ...rest] : rest).join(' / ');
}

/** Of each one's facts (lists of the same length), only those not the same for all, as a line each. */
export function moFactsThatDiffer(all) {
  const differs = (all[0] || []).map((_, i) => all.some((f) => f[i] !== all[0][i]));
  return all.map((f) => f.filter((v, i) => differs[i] && v).join(' \u00b7 '));
}

/** What the one kept (`keep`, an item's id) takes from the others of its kind before they go, as statements in one transaction. */
export function moMergeOps(type, keep, others, same) {
  const [table, link, col, albums, fields] = type === 'video'
    ? ['mo_videos', 'mo_videos_tags', 'video_id', 'mo_albums_videos', 'mo_videos_custom_fields']
    : ['mo_photos', 'mo_photos_tags', 'photo_id', 'mo_albums_photos', 'mo_photos_custom_fields'];
  const ops = [];
  const run = (sql, ...params) => ops.push({ type: 'run', sql, params });
  for (const id of others) {
    run(`INSERT OR IGNORE INTO ${link} (${col}, tag_id, via_parent_id) SELECT ?, tag_id, via_parent_id FROM ${link} WHERE ${col} = ?`, keep, id);
    // Not a folder's own album: that one says where the file was.
    run(`INSERT OR IGNORE INTO ${albums} (album_id, ${col}, position) SELECT x.album_id, ?, x.position FROM ${albums} x JOIN mo_albums a ON a.id = x.album_id AND a.folder_id IS NULL WHERE x.${col} = ?`, keep, id);
    run(`INSERT OR IGNORE INTO ${fields} (entity_id, field_name, field_value) SELECT ?, field_name, field_value FROM ${fields} WHERE entity_id = ?`, keep, id);
    run(`UPDATE ${table} SET rating = MAX(COALESCE(rating, 0), COALESCE((SELECT rating FROM ${table} WHERE id = ?), 0)),
      color_label = COALESCE(NULLIF(color_label, ''), (SELECT color_label FROM ${table} WHERE id = ?)),
      details = COALESCE(NULLIF(details, ''), (SELECT details FROM ${table} WHERE id = ?)) WHERE id = ?`, id, id, id, keep);
    run('UPDATE mo_plan_media SET item_id = ? WHERE kind = ? AND item_id = ?', keep, type, id);
    if (type === 'video') continue;
    for (const t of ['mo_plans', 'mo_practice_draws', 'mo_practice_daily']) run(`UPDATE ${t} SET photo_id = ? WHERE photo_id = ?`, keep, id);
    if (same) run('INSERT OR IGNORE INTO mo_photo_edits (photo_id, recipe_json) SELECT ?, recipe_json FROM mo_photo_edits WHERE photo_id = ?', keep, id); // the same picture: its edit fits
  }
  return ops;
}

/** The library's file changes places with a copy of it (both rows with folder_id, basename, size, mod_time): the copy is the item now, and where the item lay is a copy. */
export function moSwapOps(file, copy) {
  const put = (table, id, f) => ({ type: 'run', sql: `UPDATE ${table} SET folder_id = ?, basename = ?, size = ?, mod_time = ? WHERE id = ?`, params: [f.folder_id, f.basename, f.size, f.mod_time, id] });
  return [put('mo_files', file.id, copy), put('mo_file_copies', copy.id, file)];
}

/** A copy goes to Trash as an item of its own, made from what the file it is a copy of says of itself. */
export function moTrashCopyOps(copyId) {
  const op = (sql, ...params) => ({ type: 'run', sql, params });
  const made = '(SELECT f.id FROM mo_files f JOIN mo_file_copies c ON c.folder_id = f.folder_id AND c.basename = f.basename WHERE c.id = ?)';
  const like = '(SELECT file_id FROM mo_file_copies WHERE id = ?)';
  const item = (table, link, col, cols) => [
    op(`INSERT INTO ${table} (title, deleted_at, ${cols}) SELECT c.basename, datetime('now'), ${cols.split(', ').map((c) => `x.${c}`).join(', ')}
      FROM mo_file_copies c JOIN ${link} l ON l.file_id = c.file_id JOIN ${table} x ON x.id = l.${col} WHERE c.id = ? LIMIT 1`, copyId),
    op(`INSERT INTO ${link} (${col}, file_id, is_primary) SELECT (SELECT MAX(id) FROM ${table}), ${made}, 1 WHERE EXISTS (SELECT 1 FROM ${link} WHERE file_id = ${like})`, copyId, copyId),
  ];
  return [
    op('INSERT INTO mo_files (basename, size, mod_time, folder_id) SELECT basename, size, mod_time, folder_id FROM mo_file_copies WHERE id = ?', copyId),
    op(`INSERT INTO mo_fingerprints (file_id, type, value) SELECT ${made}, type, value FROM mo_fingerprints WHERE file_id = ${like}`, copyId, copyId),
    op(`INSERT INTO mo_image_files (file_id, width, height, format) SELECT ${made}, width, height, format FROM mo_image_files WHERE file_id = ${like}`, copyId, copyId),
    op(`INSERT INTO mo_video_files (file_id, duration, width, height, codec, bit_rate, frame_rate) SELECT ${made}, duration, width, height, codec, bit_rate, frame_rate FROM mo_video_files WHERE file_id = ${like}`, copyId, copyId),
    ...item('mo_photos', 'mo_photos_files', 'photo_id', 'taken_at'),
    ...item('mo_videos', 'mo_videos_files', 'video_id', 'duration'),
    op('DELETE FROM mo_file_copies WHERE id = ?', copyId),
  ];
}

/** A file size for a person: 2.4 MB, 812 KB. */
export function moSizeText(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return n < 1024 ? `${n} B` : `${Math.round(n / 1024)} KB`;
}

// ── Queries ──

const DUP_MD5 = `SELECT value FROM mo_fingerprints WHERE type = 'md5' GROUP BY value HAVING COUNT(DISTINCT file_id) > 1`;
/** The library's files with the same bytes as another, in the library or passed over by the scan. */
const DUP_FILES = `SELECT file_id FROM mo_fingerprints WHERE type = 'md5' AND value IN (${DUP_MD5}) UNION SELECT c.file_id FROM mo_file_copies c JOIN mo_fingerprints p ON p.file_id = c.file_id AND p.type = 'md5' AND p.value = c.md5`;
/** A copy counts while what it is a copy of is an item, not in Trash, that still has the same bytes. */
const COPY_OF_ITEM = `(EXISTS (SELECT 1 FROM mo_photos_files l JOIN mo_photos x ON x.id = l.photo_id AND x.deleted_at IS NULL WHERE l.file_id = c.file_id)
  OR EXISTS (SELECT 1 FROM mo_videos_files l JOIN mo_videos x ON x.id = l.video_id AND x.deleted_at IS NULL WHERE l.file_id = c.file_id))
  AND EXISTS (SELECT 1 FROM mo_fingerprints p WHERE p.file_id = c.file_id AND p.type = 'md5' AND p.value = c.md5)`;
const NOT_GIF = `LOWER(f.basename) NOT LIKE '%.gif'`;

/** How many files (photos and videos, not in Trash) are byte for byte another one: the sidebar row's count. */
export async function moDuplicateCount(db) {
  const items = (table, link, col) => `(SELECT COUNT(DISTINCT l.${col}) FROM ${link} l JOIN ${table} x ON x.id = l.${col} AND x.deleted_at IS NULL WHERE l.file_id IN (${DUP_FILES}))`;
  const r = await db.get(`SELECT ${items('mo_photos', 'mo_photos_files', 'photo_id')} + ${items('mo_videos', 'mo_videos_files', 'video_id')}
    + (SELECT COUNT(*) FROM mo_file_copies c WHERE ${COPY_OF_ITEM}) AS n`);
  return (r && Number(r.n)) || 0;
}

async function exactGroups(db) {
  const part = (type, table, link, col) => `SELECT (SELECT value FROM mo_fingerprints WHERE file_id = f.id AND type = 'md5' LIMIT 1) AS hash, '${type}' AS type, x.id AS id, x.rating AS rating,
      f.id AS file_id, f.basename AS name, f.size AS size, fo.path AS folder
      FROM mo_files f JOIN mo_folders fo ON fo.id = f.folder_id JOIN ${link} l ON l.file_id = f.id JOIN ${table} x ON x.id = l.${col} AND x.deleted_at IS NULL
     WHERE f.id IN (${DUP_FILES})`;
  const rows = await db.all(`${part('photo', 'mo_photos', 'mo_photos_files', 'photo_id')} UNION ALL ${part('video', 'mo_videos', 'mo_videos_files', 'video_id')} ORDER BY id`);
  const copies = await db.all(`SELECT c.md5 AS hash, 'copy' AS type, c.id AS id, c.file_id AS file_id,
      c.basename AS name, c.size AS size, fo.path AS folder FROM mo_file_copies c JOIN mo_folders fo ON fo.id = c.folder_id WHERE ${COPY_OF_ITEM} ORDER BY c.id`);
  // A copy deleted outside Atelier is no copy any more.
  const there = await Promise.all(copies.map((c) => deps.exists(pathOf(c)).catch(() => true)));
  const gone = copies.filter((_, i) => !there[i]);
  if (gone.length) await deps.forget(gone);
  return moGroupExact([...rows, ...copies.filter((_, i) => there[i])]);
}

/** The full path of a row with a folder and a name. */
const pathOf = (r) => String(r.folder).replace(/[\\/]+$/, '') + (/\\/.test(r.folder) ? '\\' : deps.sep) + r.name;

const PRIMARY_PHOTO = `FROM mo_photos p JOIN mo_photos_files pf ON pf.photo_id = p.id AND pf.is_primary = 1 JOIN mo_files f ON f.id = pf.file_id`;

async function lookAlikeGroups(db) {
  const rows = await db.all(`SELECT 'photo' AS type, p.id AS id, p.rating AS rating, f.basename AS name, f.size AS size, fo.path AS folder, imf.width AS width, imf.height AS height, CAST(imf.phash AS TEXT) AS phash,
      (SELECT value FROM mo_fingerprints WHERE file_id = pf.file_id AND type = 'md5' LIMIT 1) AS md5
    ${PRIMARY_PHOTO} LEFT JOIN mo_folders fo ON fo.id = f.folder_id JOIN mo_image_files imf ON imf.file_id = pf.file_id
    WHERE p.deleted_at IS NULL AND imf.phash IS NOT NULL AND ${NOT_GIF} ORDER BY p.id`);
  return moGroupLookAlikes(rows.map((r) => Object.assign(r, moHashParts(deps.fromSqlite(r.phash)))));
}

async function unhashed(db) {
  const rows = await db.all(`SELECT pf.file_id AS file_id, fo.path AS folder, f.basename AS basename
    ${PRIMARY_PHOTO} JOIN mo_folders fo ON fo.id = f.folder_id LEFT JOIN mo_image_files imf ON imf.file_id = pf.file_id
    WHERE p.deleted_at IS NULL AND imf.phash IS NULL AND ${NOT_GIF}`);
  return rows.filter((r) => !job.failed.has(r.file_id));
}

// ── Building the hashes ──

const notify = (what) => { for (const pg of pages) pg[what](); };

async function buildHashes() {
  if (job.running || !deps) return;
  Object.assign(job, { running: true, stop: false, stopped: false, done: 0, total: 0 });
  try {
    job.noTool = !(await deps.hashReady());
    if (job.noTool) return;
    const rows = await unhashed(deps.db);
    job.total = rows.length;
    notify('reload');
    for (const r of rows) {
      if (job.stop || !pages.size) break;
      const hash = await deps.phash(pathOf({ folder: r.folder, name: r.basename })).catch(() => null);
      if (hash == null) job.failed.add(r.file_id);
      else {
        await deps.db.run('INSERT OR IGNORE INTO mo_image_files (file_id) VALUES (?)', [r.file_id]);
        await deps.db.run('UPDATE mo_image_files SET phash = ? WHERE file_id = ?', [deps.toSqlite(hash), r.file_id]);
      }
      job.done++;
      notify('progress');
    }
  } catch (err) {
    console.warn('[MediaOrganizer] look-alike hashes:', err && err.message);
  } finally {
    job.running = false;
    notify('reload');
  }
}

// ── Keep ──

const keyOf = (r) => `${r.type}:${r.id}`;
const split = (key) => { const at = String(key).indexOf(':'); return { type: key.slice(0, at), id: Number(key.slice(at + 1)) }; };

/**
 * Asked of the disk at the moment of removing, since the library's word can be old: the file kept is there, nothing
 * that goes is that same file under another path, and in Exact each has the very bytes of the one kept. Throws otherwise.
 */
async function makeSure(kept, going, exact) {
  if (!kept || !(await deps.exists(kept))) throw new Error('the one to keep is not on disk now. Nothing was removed.');
  const bytes = exact ? await deps.md5(kept) : null;
  if (exact && !bytes) throw new Error('the one to keep could not be read. Nothing was removed.');
  for (const p of going) {
    if (!(await deps.exists(p))) continue;
    if ((await deps.sameFile(kept, p)) !== false) throw new Error(`${p} is the file to keep, by another path. Nothing was removed.`);
    if (exact && (await deps.md5(p)) !== bytes) throw new Error(`${p} is not the same any more. Nothing was removed.`);
  }
}

let keeping = false; // with Trash nothing asks, so a second press could act on a page not drawn again yet

/** Keep `key` of the group `keys`: the rest go as Delete does it, once what they carry is the kept one's. */
async function keepOnly(key, keys) {
  const { db } = deps;
  const same = lastTab === 'exact';
  const others = keys.filter((k) => k !== key).map(split);
  const keep = split(key);
  const items = others.filter((o) => o.type !== 'copy');
  const ids = others.filter((o) => o.type === 'copy').map((o) => o.id);
  const copy = keep.type === 'copy' ? await db.get('SELECT * FROM mo_file_copies WHERE id = ?', [keep.id]) : null;
  if (keep.type === 'copy' && !copy) { keeping = false; notify('reload'); return; }
  // Keeping a copy: the library's item takes its place on disk, and where the item lay is what goes.
  let host = keep;
  let file = null;
  if (copy) {
    file = await db.get('SELECT * FROM mo_files WHERE id = ?', [copy.file_id]);
    host = await db.get(`SELECT 'photo' AS type, photo_id AS id FROM mo_photos_files WHERE file_id = ? UNION ALL SELECT 'video', video_id FROM mo_videos_files WHERE file_id = ?`, [copy.file_id, copy.file_id]);
    if (!file || !host || !items.some((o) => keyOf(o) === keyOf(host))) { keeping = false; notify('reload'); return; }
    ids.push(copy.id);
  }
  const gone = items.filter((o) => keyOf(o) !== keyOf(host));
  const rows = ids.length ? await db.all(`SELECT c.*, c.basename AS name, fo.path AS folder FROM mo_file_copies c JOIN mo_folders fo ON fo.id = c.folder_id WHERE c.id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const was = file && await db.get('SELECT path FROM mo_folders WHERE id = ?', [file.folder_id]);
  const copies = rows.map((c) => ({ id: c.id, path: copy && c.id === copy.id ? pathOf({ folder: was.path, name: file.basename }) : pathOf(c) }));
  const n = gone.length + copies.length;
  const filesOf = async (o) => {
    const [link, col] = o.type === 'video' ? ['mo_videos_files', 'video_id'] : ['mo_photos_files', 'photo_id'];
    return (await db.all(`SELECT f.basename AS name, fo.path AS folder FROM ${link} l JOIN mo_files f ON f.id = l.file_id JOIN mo_folders fo ON fo.id = f.folder_id WHERE l.${col} = ? ORDER BY l.is_primary DESC`, [o.id])).map(pathOf);
  };
  const kept = copy ? pathOf(rows.find((c) => c.id === copy.id)) : (await filesOf(host))[0];
  const going = [...(await Promise.all(gone.map(filesOf))).flat(), ...copies.map((c) => c.path)];
  keeping = deps.deleteToTrash();
  deps.remove(gone.map(keyOf), {
    copies,
    title: `Delete ${n} ${same ? (n === 1 ? 'copy' : 'copies') : n === 1 ? 'photo' : 'photos'}?`,
    text: gone.length ? 'What they carry (tags, albums, favourite) goes to the one you keep. This cannot be undone.' : 'The files are erased from disk. This cannot be undone.',
    onFail: () => notify('reload'),
    before: async () => {
      await makeSure(kept, going, same);
      const ops = [...(copy ? moSwapOps(file, copy) : []), ...moMergeOps(host.type, host.id, gone.map((o) => o.id), same)];
      if (ops.length) await db.transaction(ops);
      if (copy) await deps.moved(host, file.basename, { basename: copy.basename, folder_id: copy.folder_id, from: file.folder_id });
      await deps.merged(host);
    },
  }, () => { keeping = false; notify('reload'); });
}

/** The page's commands. d: { db, thumb(img, type, id), open(type, id), menu(event, row, reload), remove(keys, opts, done), moved(item, oldName, place), merged(item), exists(path), forget(copies), roots(), deleteToTrash(), hashReady(), phash(path), toSqlite, fromSqlite, sep } */
export function moDuplicatesActivate(api, d) {
  deps = d;
  const acts = {
    open: (type, id) => d.open(type, id),
    keep: (key, keys) => {
      if (keeping || !Array.isArray(keys) || keys.length < 2) return;
      keeping = true;
      void keepOnly(key, keys).catch((err) => { keeping = false; api.window.showErrorMessage('Nothing was removed: ' + ((err && err.message) || err)); });
    },
    hash: () => void buildHashes(),
    stop: () => { if (job.running) { job.stop = true; job.stopped = true; } },
  };
  const subs = Object.entries(acts).map(([k, fn]) => api.commands.registerCommand(`media-organizer.duplicates.${k}`, fn));
  // Anything deleted, restored or rescanned elsewhere changes the groups.
  let soon = 0;
  const changed = () => { if (!pages.size) return; clearTimeout(soon); soon = setTimeout(() => notify('reload'), 600); };
  document.addEventListener('mo:refresh-grid', changed);
  subs.push({ dispose: () => { clearTimeout(soon); document.removeEventListener('mo:refresh-grid', changed); job.stop = true; } });
  return subs;
}

/** Open the Duplicate Finder (the sidebar row, and Find Duplicates in the palette): a place in Atelier's one tab. */
export function moOpenDuplicates(api) {
  return moOpenPlace(api, 'duplicates');
}

// ── The page ──

export function moRenderDuplicates(container, api) {
  const ui = api.ui;
  const root = moEl('div', 'mo-practice-setup mo-dupf');
  container.appendChild(root);
  let disposed = false;
  let seq = 0;
  let tab = lastTab;
  let current = null; // the key of the one in use
  job.noTool = false; // ffmpeg may have been set up since
  const header = ui.createPageHeader(root, { title: 'Duplicates' });
  const actions = moEl('div', 'px-page-header__actions');
  header.appendChild(actions);
  const run = moEl('div', 'mo-dupf-run');
  const far = moEl('span', null, { role: 'status', 'aria-live': 'polite' });
  run.appendChild(far);
  const stopBtn = ui.createButton(run, { id: 'media-organizer.duplicates.stop', label: 'Stop', size: 'sm', command: 'media-organizer.duplicates.stop', title: 'Stop reading; what is read so far is kept' });
  const goBtn = ui.createButton(run, { id: 'media-organizer.duplicates.hash', label: 'Continue', size: 'sm', command: 'media-organizer.duplicates.hash', title: 'Read the rest of the photos to compare them' });
  actions.appendChild(run);
  ui.createSegmented(actions, {
    id: 'media-organizer.duplicates.kind',
    ariaLabel: 'Kind of duplicate',
    items: [{ value: 'exact', label: 'Exact', title: 'Files that are byte for byte the same' }, { value: 'lookalike', label: 'Look-alike', title: 'Photos whose pictures are nearly the same' }],
    value: tab,
    onChange: (id) => { if (id === tab) return; tab = lastTab = id; if (id === 'lookalike') job.noTool = false; void load(); },
  });
  const panel = moEl('div', 'mo-dupf-panel', { tabindex: '-1' });
  root.appendChild(panel);

  /** How far the reading is, beside the switch; nothing when there is none. */
  function syncRun(left = 0) {
    const on = tab === 'lookalike' && job.running;
    run.style.display = on || left ? '' : 'none';
    stopBtn.style.display = on ? '' : 'none';
    goBtn.style.display = !on && left ? '' : 'none';
    const n = (v) => v.toLocaleString('en-US');
    far.textContent = on ? (job.total ? `${n(job.done)} of ${n(job.total)}` : '') : left ? `${n(left)} not read` : '';
    far.title = on ? 'Photos read, to compare them. Each is read once.' : '';
  }
  syncRun();

  async function load() {
    const mine = ++seq;
    panel.setAttribute('aria-label', tab === 'exact' ? 'Exact' : 'Look-alike');
    try {
      const roots = await deps.roots();
      if (tab === 'exact') {
        const groups = await exactGroups(deps.db);
        paint(mine, 0, () => renderGroups(groups, roots));
        return;
      }
      if (job.noTool) { paint(mine, 0, () => ui.createEmptyState(panel, { icon: 'copy', headline: 'Look-alikes need ffmpeg' })); return; }
      const left = (await unhashed(deps.db)).length;
      if (left && !job.running && !job.stopped) void buildHashes(); // on demand: only what is not read yet
      const groups = await lookAlikeGroups(deps.db); // what is read so far shows while the rest is read
      paint(mine, left, () => renderGroups(groups, roots));
    } catch (err) {
      paint(mine, 0, () => panel.appendChild(moEl('p', 'mo-dupf-empty', { textContent: 'Could not read the duplicates: ' + ((err && err.message) || err) })));
    }
  }

  function paint(mine, left, draw) {
    if (mine !== seq || disposed) return;
    const had = panel.contains(document.activeElement);
    const was = [...panel.querySelectorAll('.mo-dupf-group')].findIndex((g) => g.querySelector('.is-current')); // the group in use, for the one that takes its place
    const at = root.scrollTop;
    panel.replaceChildren();
    syncRun(left);
    draw();
    root.scrollTop = at;
    const next = panel.querySelectorAll('.mo-dupf-group');
    if (!panel.querySelector('.is-current') && was >= 0 && next.length) setCurrent(next[Math.min(was, next.length - 1)].querySelector('[data-key]').dataset.key);
    if (had) (panel.querySelector('.is-current') || panel.querySelector('[data-key]') || panel).focus();
  }

  const setCurrent = (key) => { current = key; for (const el of panel.querySelectorAll('[data-key]')) el.classList.toggle('is-current', el.dataset.key === key); };

  /** One of a group: chosen by a press or the keys, opened by a double-click or Enter, its menu on a right-click. */
  function member(className, it, keys, says, copies = []) {
    const key = keyOf(it);
    const el = moEl('div', className, { role: 'group', tabindex: '0', 'aria-label': [it.name, says].filter(Boolean).join(', '), title: pathOf(it) });
    el.dataset.key = key;
    if (key === current) el.classList.add('is-current');
    moSurface(el, 'media-organizer.duplicates.item', it.name, key);
    const open = it.type === 'copy' ? keys.map(split).find((k) => k.type !== 'copy') : it;
    const show = () => { if (open) void api.commands.executeCommand('media-organizer.duplicates.open', open.type, open.id); };
    el.addEventListener('pointerdown', () => setCurrent(key));
    el.addEventListener('focusin', () => setCurrent(key));
    el.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) show(); });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      setCurrent(key);
      const r = el.getBoundingClientRect();
      // The photo's own file, with a copy of it here: the photo lives on in the copy, and only this file goes.
      const heir = it.type !== 'copy' && copies.find((c) => c.file_id === it.file_id);
      const removeOne = heir ? () => void api.commands.executeCommand('media-organizer.duplicates.keep', keyOf(heir), [keyOf(heir), key]) : undefined;
      deps.menu(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: r.left + 8, y: r.top + 8 }, it, pathOf(it), () => notify('reload'), removeOne);
    });
    el.addEventListener('keydown', (e) => {
      if (e.target !== el) return;
      if (e.key === 'Enter') { e.preventDefault(); show(); return; }
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const all = [...panel.querySelectorAll('[data-key]')];
      all[all.indexOf(el) + step]?.focus();
    });
    const toTrash = deps.deleteToTrash();
    const keep = ui.createButton(null, {
      id: 'media-organizer.duplicates.keep', label: toTrash ? 'Keep' : 'Keep\u2026', size: 'sm',
      title: toTrash ? 'Keep this one and move the others to Trash' : 'Keep this one and delete the others',
      command: 'media-organizer.duplicates.keep', args: [key, keys],
    });
    keep.setAttribute('aria-label', `Keep ${it.name}`);
    return { el, keep };
  }

  function renderGroups(groups, roots) {
    if (!groups.length) {
      if (!(tab === 'lookalike' && job.running)) ui.createEmptyState(panel, tab === 'exact' ? { icon: 'copy', headline: 'No exact copies' } : { icon: 'images', headline: 'No look-alikes' });
      return;
    }
    const list = moEl('div', 'mo-dupf-groups', { role: 'list' });
    for (const g of groups.slice(0, MAX_GROUPS)) {
      const keys = g.map(keyOf);
      const group = moEl('section', `mo-dupf-group mo-dupf-group--${tab}`, { role: 'listitem', 'aria-label': `${g.length} ${tab === 'exact' ? 'copies' : 'look-alikes'}` });
      if (tab === 'exact') {
        const item = g.find((it) => it.type !== 'copy') || g[0];
        const img = moEl('img', 'mo-dupf-pic', { alt: '', title: moSizeText(g[0].size) });
        deps.thumb(img, item.type, item.id);
        const rows = moEl('div', 'mo-dupf-rows');
        for (const it of g) {
          const place = moPlaceText(it.folder, roots);
          const { el, keep } = member('mo-dupf-row', it, keys, place, g.filter((x) => x.type === 'copy'));
          el.append(moEl('span', 'mo-dupf-name', { textContent: it.name }), moEl('span', 'mo-dupf-place', { textContent: place }), keep);
          rows.appendChild(el);
        }
        group.append(img, rows);
      } else {
        const lines = moFactsThatDiffer(g.map((it) => [it.width && it.height ? `${it.width} \u00d7 ${it.height}` : '', moSizeText(it.size), moPlaceText(it.folder, roots)]));
        g.forEach((it, i) => {
          const { el, keep } = member('mo-dupf-tile', it, keys, lines[i]);
          const img = moEl('img', null, { alt: '' });
          deps.thumb(img, it.type, it.id);
          const cap = moEl('div', 'mo-dupf-cap');
          cap.append(moEl('span', null, { textContent: lines[i] || it.name }), keep);
          el.append(img, cap);
          group.appendChild(el);
        });
      }
      list.appendChild(group);
    }
    panel.appendChild(list);
  }

  const page = { reload: () => void load(), progress: () => syncRun() };
  pages.add(page);
  void load();
  return {
    dispose() {
      disposed = true;
      pages.delete(page);
      if (!pages.size) job.stop = true;
      container.replaceChildren();
    },
  };
}
