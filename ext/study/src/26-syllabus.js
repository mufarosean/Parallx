// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 26: A SYLLABUS AND ITS MATERIALS — read from the workspace
// ═══════════════════════════════════════════════════════════════════════════════
//
// What New Subject reads before anything is made: the documents a syllabus
// can be, every file under the materials folders, and the syllabus itself,
// read by the model. The pure part (the prompt, the answer made safe, the
// placing of the files) is 11-syllabus-model.js; 27-subjects.js makes the
// subject from what this returns.

/** The files a syllabus can be (.pdf, .md, .markdown, .txt), four folders down, as paths from the workspace's root, in name order. */
async function stWorkspaceDocuments() {
  return (await stWorkspaceFilesUnder([''], 4, 600, (name) => ['pdf', 'md', 'markdown', 'txt'].includes(stMaterialExt(name)))).map((f) => f.rel);
}

/**
 * Every file under the folders (paths from the workspace's root), six
 * folders down, at most `max` in all of those `keep` takes (every file when
 * none is given; the others are never counted): [{ name, rel }] in path order. Dot
 * names and node_modules are left out; a folder that cannot be read gives
 * nothing.
 */
async function stWorkspaceFilesUnder(folders, depthMax = 6, max = 3000, keep = null) {
  const fs = _api.workspace && _api.workspace.fs;
  const root = stWorkspaceRoot();
  if (!fs || typeof fs.readdir !== 'function' || !root) return [];
  const found = [];
  const seen = new Set();
  const walk = async (rel, depth) => {
    if (depth > depthMax || found.length >= max) return;
    const uri = stUriOf(rel ? `${root.replace(/[\\/]$/, '')}/${rel}` : root);
    let entries = [];
    try { entries = (await fs.readdir(uri)) || []; } catch { return; }
    for (const ent of entries) {
      const name = String((ent && ent.name) || '');
      if (!name || name.startsWith('.') || name === 'node_modules') continue;
      const childRel = rel ? `${rel}/${name}` : name;
      if (ent.type === ST_FS_DIRECTORY) await walk(childRel, depth + 1);
      else if (!seen.has(childRel) && found.length < max && (!keep || keep(name))) { seen.add(childRel); found.push({ name, rel: childRel }); }
    }
  };
  for (const f of folders || []) await walk(stUnitSlashes(String(f || '')).replace(/^\/+|\/+$/g, ''), 0);
  return found.sort((a, b) => a.rel.localeCompare(b.rel, undefined, { numeric: true, sensitivity: 'base' }));
}

/**
 * Read a syllabus with the model: its text (a PDF through the document
 * reader, a notes file as it is), then the readings it lists. Returns {
 * name, sections } (11-syllabus-model.js). Throws a sentence he can read
 * when the file has no text, no model answers, or the answer lists nothing.
 */
async function stReadSyllabus(rel, token = null) {
  const abs = stSubjectFolderPath(rel);
  const text = stMaterialExt(rel) === 'pdf' ? (await stExtractPdf(abs)).text : await stReadWorkspaceFile(abs);
  if (!String(text || '').trim()) throw new Error('That file has no text to read.');
  const model = await stPickModel(null);
  if (!model) throw new Error('No model is available. Start the model backend and try again.');
  const reply = await stChat(model, ST_SYLLABUS_SYSTEM, stSyllabusUser(text), { temperature: ST_TEMP_CHECK, json: true, token });
  const syllabus = stSyllabusFromReply(stJsonObjectFrom(reply));
  if (!syllabus) throw new Error('The syllabus could not be read: the answer named no readings. Try again, or choose another file.');
  return syllabus;
}

/** A file of the workspace as a files cell's entry. */
function stSubjectFileEntry(rel) {
  return { kind: 'file', rel, abs: '', name: String(rel).split('/').pop() };
}


// ── The whole exam's files, offered to the tools ───────────────────────────

/** The plain word for a whole-exam kind, as another tool reads it (api.fileActions' `kind`). */
const ST_MATERIAL_KIND_WORDS = { workbook: 'problems', cookbook: 'recipes', cards: 'cards', exam: 'exam' };

/**
 * A subject's whole-exam files, from its Materials database as it is now
 * (he may have added or removed rows): [{ name, label, kind, rel, path }],
 * in the database's order. `kind` is the word another tool reads; a row
 * whose Kind is not one Study knows has none. [] when it has no such
 * database or it cannot be read.
 */
async function stSubjectWholeFiles(subject) {
  const door = stSubjectDoor();
  if (!door || !subject || !subject.materialsDb) return [];
  let rows = [];
  try { rows = (await door.listRows(subject.materialsDb)) || []; } catch { return []; }
  const root = stWorkspaceRoot();
  const out = [];
  for (const r of rows) {
    const values = (r && r.values) || {};
    const label = String(stSubjectText(values.Kind) || '').trim();
    const kindKey = Object.keys(ST_MATERIAL_LABELS).find((k) => ST_MATERIAL_LABELS[k] === label) || '';
    for (const item of stUnitItems(values.File, root)) {
      if (item.kind !== 'file') continue;
      const path = item.abs || stSubjectFolderPath(item.rel);
      if (path) out.push({ name: item.name, label, kind: ST_MATERIAL_KIND_WORDS[kindKey] || '', rel: item.rel, path });
    }
  }
  return out;
}

/** What the tools that are on offer for one of those files: [{ providerId, label, toolName }]. */
function stWholeFileActions(file) {
  if (!_api.fileActions || typeof _api.fileActions.actionsFor !== 'function') return [];
  return _api.fileActions.actionsFor({ path: file.path, name: file.name, ...(file.kind ? { kind: file.kind } : {}) })
    .map((a) => ({ providerId: a.providerId, label: a.label, toolName: a.toolName }));
}

/** Run one tool's action on a whole-exam file (the command behind its button). */
async function stRunWholeFileAction(providerId, file) {
  if (!_api.fileActions || !file || !file.path) return;
  const a = _api.fileActions.actionsFor({ path: String(file.path), name: String(file.name || ''), ...(file.kind ? { kind: String(file.kind) } : {}) }).find((x) => x.providerId === providerId);
  if (a) await a.run();
}
