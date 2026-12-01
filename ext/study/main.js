// GENERATED from ext/study/src/*.js by scripts/bundle-study.mjs; edit the parts, then run it.

// Study: review dense material without rereading it.
//
// Multiple-choice practice, typed and essay tests graded against the text,
// every question anchored to the page it came from, and only what was missed
// sent on to Flashcards. A material is a PDF, a canvas page or an imported
// question bank; a concept map per section is the unit of coverage and
// mastery; sessions draw from a bank that generation keeps topped up.
//
// Integration points (everything the host offers, used once each):
//   - api.database          per-extension SQLite (st_* tables)
//   - api.lm                concept maps, question writing, checks, grading
//   - api.commands          canvas.getPageMarkdown, canvas.openPage,
//                           questions.getRegistry, progress.getRegistry,
//                           flashcards.addCards (only while it exists)
//   - api.editors           the study pane, openFileEditor for Show Source
//   - api.chat              the selection action, chat tools
//   - api.dashboard         the Weak Spots widget
//   - api.links             parallx://study/... deep links
//   - parallxElectron.document.extractText   PDF text and outline
//   - parallxElectron.python                 numeric checks
//
// ext/study/main.js is GENERATED: it is the concatenation, in filename order,
// of ext/study/src/*.js (node scripts/bundle-study.mjs writes it, and
// tests/unit/studyBundle.test.ts fails when it is stale). The parts share one
// module scope: no import, no export except in 90-activate.js. Function
// declarations hoist, const does not, so a part never runs code at load time
// beyond declaring things. Edit the parts, then run the bundler.
//
// Pure logic lives in 10-model.js and is exported through __testables so
// tests/unit/study*.test.ts can run it without a DOM, a model or a database.

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 0: SHARED HELPERS (every part may use these names)
// ═══════════════════════════════════════════════════════════════════════════════

/** The host api, bound in activate(). */
let _api = null;
/** api.database, bound in activate(). */
let _dbBridge = null;

// ── Activation tokens ──────────────────────────────────────────────────────
// Turning Study off and on again may re-run activate on the same module, or
// load a fresh copy while the old one still has promises in flight. Every
// activate and deactivate moves the token on; work started under one token
// (a provider sync, a generation run, marking, a retry, a widget refresh)
// compares it when it resumes and stops quietly once it is no longer
// current. Listeners registered on anything outside Study go through stOwn,
// so deactivate removes them whatever order the host disposes things in.

/** The current activation (0 while Study is off, before the first activate). */
let _stActivation = 0;

/** The token to capture when work starts. */
function stActivation() {
  return _stActivation;
}

/** True while `token` is the running activation and the host api is bound. */
function stIsCurrent(token) {
  return token === _stActivation && !!_api && !!_dbBridge;
}

/** The error a database call raises once Study is off: stale work stops on it, quietly. */
function stStoppedError() {
  const err = new Error('[Study] Study is turned off.');
  err.stStopped = true;
  return err;
}

/** An error that only says Study went off under the work (logged by no one). */
function stIsStopped(err) {
  return !!(err && err.stStopped);
}

/** Disposables Study registered outside itself, removed on deactivate. */
const _stOwned = new Set();

/**
 * Own a disposable (or a dispose function) registered for activation
 * `token`: it goes on context.subscriptions and in _stOwned, and disposes at
 * most once, whichever of the host or deactivate gets there first. A
 * registration that arrives after its activation ended is disposed at once.
 */
function stOwn(context, token, disposable) {
  if (!disposable) return disposable;
  let done = false;
  const own = {
    dispose: () => {
      if (done) return;
      done = true;
      _stOwned.delete(own);
      try {
        if (typeof disposable === 'function') disposable();
        else if (typeof disposable.dispose === 'function') disposable.dispose();
      } catch { /* a host disposable that throws is not ours */ }
    },
  };
  if (token !== _stActivation) { own.dispose(); return own; }
  _stOwned.add(own);
  try { context.subscriptions.push(own); } catch { /* no context: deactivate still disposes it */ }
  return own;
}

/** Dispose everything stOwn holds (deactivate). */
function stDisposeOwned() {
  for (const own of [..._stOwned]) own.dispose();
}

/** The Flashcards database wrapper, copied: errors surface as thrown Errors
 *  with a prefix, so a failed statement never reads as an empty result.
 *  With Study off (no bridge) every call throws stStoppedError. */
const db = {
  async run(sql, params = []) {
    if (!_dbBridge) throw stStoppedError();
    const res = await _dbBridge.run(sql, params);
    if (res.error) throw new Error(`[ST-DB] ${res.error.message}`);
    return res;
  },
  async get(sql, params = []) {
    if (!_dbBridge) throw stStoppedError();
    const res = await _dbBridge.get(sql, params);
    if (res.error) throw new Error(`[ST-DB] ${res.error.message}`);
    return res.row ?? null;
  },
  async all(sql, params = []) {
    if (!_dbBridge) throw stStoppedError();
    const res = await _dbBridge.all(sql, params);
    if (res.error) throw new Error(`[ST-DB] ${res.error.message}`);
    return res.rows ?? [];
  },
  /**
   * Run `statements` ([{ sql, params }]) in one transaction and return each
   * statement's lastInsertRowid, in order. One round trip for a batch instead
   * of one per row; a host without the transaction bridge runs them one by one.
   */
  async runAll(statements) {
    if (!_dbBridge) throw stStoppedError();
    if (!statements.length) return [];
    if (typeof _dbBridge.runTransaction === 'function') {
      const res = await _dbBridge.runTransaction(statements.map((s) => ({ type: 'run', sql: s.sql, params: s.params })));
      if (res.error) throw new Error(`[ST-DB] ${res.error.message}`);
      return (res.results ?? []).map((r) => r?.lastInsertRowid);
    }
    const ids = [];
    for (const s of statements) ids.push((await db.run(s.sql, s.params)).lastInsertRowid);
    return ids;
  },
};

/** The preload bridge (document extraction, python, fs). Copied from Flashcards. */
function electronBridge() {
  return globalThis.parallxElectron;
}

/** Make an element. Copied from Flashcards, with defaults so `el('div')` reads cleanly. */
function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== '') node.textContent = text;
  return node;
}

/** Puts a field or button the pane drew itself in the scene
 *  (docs/SELF_DESCRIBING_UI_DESIGN.md step 7); its DOM is unchanged. */
function stDeclare(node, id, label) {
  if (!_api?.ui?.declareControl) return node;
  const typed = node.tagName === 'INPUT' || node.tagName === 'TEXTAREA';
  _api.ui.declareControl(node, {
    id, label, kind: typed ? 'input' : 'button',
    state: typed ? () => ({ kind: 'value', value: node.value }) : () => ({ kind: 'enabled', value: !node.disabled }),
  });
  return node;
}

/** Icon html from the registry, '' when the api is not bound yet. */
function icon(id, size = 16) {
  try {
    if (_api?.icons?.createIconHtml) return _api.icons.createIconHtml(id, size);
  } catch { /* noop */ }
  return '';
}

/** A Study setting (the manifest's `study.*` keys, given without the prefix); the fallback while Study is off. */
function cfg(key, fallback) {
  try {
    if (!_api || !_api.workspace) return fallback;
    const c = _api.workspace.getConfiguration('study');
    const v = c.get(String(key).replace(/^study\./, ''), fallback);
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

/** The clock, in one place, so the pure model can take `now` as an argument. */
function stNow() {
  return Date.now();
}

/** fsPath of the first workspace folder, or ''. */
function stWorkspaceRoot() {
  try {
    const uri = _api?.workspace?.workspaceFolders?.[0]?.uri;
    return uri ? stFsPathOf(uri) : '';
  } catch {
    return '';
  }
}

/** A file:// URI or a raw path, as an fs path. Copied from Flashcards (fcUriToFsPath). */
function stFsPathOf(uriOrPath) {
  if (!uriOrPath) return '';
  let p = String(uriOrPath);
  if (/^file:\/\//i.test(p)) {
    p = p.replace(/^file:\/\//i, '');
    try { p = decodeURIComponent(p); } catch { /* leave encoded on malformed input */ }
    if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1); // /D:/x → D:/x
  }
  return p;
}

/** An fs path as a file:// URI string (already a URI: returned as is). */
function stUriOf(fsPath) {
  const p = String(fsPath || '');
  if (!p) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) return p;
  let norm = p.replace(/\\/g, '/');
  if (!norm.startsWith('/')) norm = '/' + norm;
  return 'file://' + encodeURI(norm).replace(/[?#]/g, (c) => encodeURIComponent(c));
}

/** Cut text to `max` characters with a trailing ellipsis. */
function stTruncate(text, max) {
  const s = String(text ?? '');
  const n = Math.max(1, Number(max) || 1);
  if (s.length <= n) return s;
  return s.slice(0, Math.max(0, n - 1)).replace(/\s+$/, '') + '…';
}

/** HTML-escape text for innerHTML. */
function stEsc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The in-extension event bus. Events: 'data' (anything changed), 'route'
 * (pane navigation), 'run' (generation progress {runId, ...}), 'session'
 * (a session item was answered). `on` returns a dispose function that is
 * also an IDisposable, so it can go straight on context.subscriptions.
 */
const bus = (() => {
  const listeners = new Map();
  return {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      const set = listeners.get(event);
      set.add(fn);
      const dispose = () => { set.delete(fn); };
      dispose.dispose = dispose;
      return dispose;
    },
    emit(event, detail) {
      const set = listeners.get(event);
      if (!set) return;
      for (const fn of [...set]) {
        try { fn(detail); } catch (err) { if (!stIsStopped(err)) console.error('[Study] listener failed', err); }
      }
    },
    /** Drop every listener (deactivate: nothing of Study listens while it is off). */
    clear() {
      listeners.clear();
    },
  };
})();

function _emitDataChanged() {
  bus.emit('data');
}

function onDataChanged(fn) {
  return bus.on('data', fn);
}

/** Question formats, and the ones answered by typing. */
const ST_FORMATS = ['mc', 'short', 'essay', 'numeric', 'formula', 'cloze'];
const ST_TYPED = new Set(['short', 'essay', 'numeric', 'formula', 'cloze']);

/** Ratings (the Flashcards scale) and time units. */
const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;
const MIN = 60000, DAY = 86400000;

/** The px-study icon as inline svg (the manifest's, for openEditor iconHtml). */
const ST_ICON_HTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13.5"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20"/><path d="M9 9h6M9 13h4"/></svg>';

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 1: THE PURE MODEL
// ═══════════════════════════════════════════════════════════════════════════════
//
// Nothing here touches _api, the DOM, the database or Date.now(): `now` is an
// argument, randomness is an `rng` argument. Every function is exported
// through __testables (90-activate.js) and tested in tests/unit/studyModel
// and studyImport. Shapes are the §4 ones of docs/STUDY_BUILD_SPEC.md.

// ── Mastery and state ──────────────────────────────────────────────────────────

/** Mastery below this is weak. */
const ST_WEAK_BELOW = 0.6;
/** How fast one answer moves mastery, by format class: a typed answer is
 *  stronger evidence than a recognised option. */
const ST_ALPHA_TYPE = 0.5;
const ST_ALPHA_CHOOSE = 0.35;
/** Concept state ranks, the draw order. */
const ST_STATE_RANK = { unasked: 0, weak: 1, stale: 2, clean: 3 };

/**
 * A concept's state at `now`: unasked (never answered), weak (mastery under
 * the threshold), stale (clean, but not answered for staleDays), clean.
 */
function stConceptState(concept, now, { staleDays = 14 } = {}) {
  const c = concept || {};
  if (!(Number(c.answers) > 0)) return 'unasked';
  if ((Number(c.mastery) || 0) < ST_WEAK_BELOW) return 'weak';
  const days = Number.isFinite(Number(staleDays)) ? Number(staleDays) : 14;
  const last = Number(c.lastAnsweredAt) || 0;
  if (now - last > days * DAY) return 'stale';
  return 'clean';
}

/** 'choose' for multiple choice, 'type' for everything answered by typing. */
function stFormatClass(format) {
  return format === 'mc' ? 'choose' : 'type';
}

/** Has the concept been answered right once in this class? */
function stConceptIsCleanIn(concept, formatClass) {
  const c = concept || {};
  return formatClass === 'choose' ? (Number(c.rightChooseAt) || 0) > 0 : (Number(c.rightTypeAt) || 0) > 0;
}

/**
 * Fold one answer into a concept (a pure copy). The target mastery of the
 * answer is 1 for a right or Good/Easy answer, 0.5 for Hard, 0 for wrong;
 * a retried right counts 0 (the first try was the evidence). The concept
 * moves a fraction alpha of the way to the target: 0.5 for a typed answer,
 * 0.35 for a chosen one. A right first try stamps the class's clean marker.
 */
function stApplyAnswer(concept, { correct, rating, formatUsed, retried } = {}, now) {
  const c = { ...(concept || {}) };
  const typed = ST_TYPED.has(formatUsed);
  const r = Number(rating) || 0;
  const right = typeof correct === 'boolean' ? correct : r >= GOOD;
  let target;
  if (retried) target = 0;
  else if (typed && r > 0) target = r >= GOOD ? 1 : r === HARD ? 0.5 : 0;
  else target = right ? 1 : 0;
  const alpha = typed ? ST_ALPHA_TYPE : ST_ALPHA_CHOOSE;
  const mastery = Number(c.mastery) || 0;
  c.mastery = Math.max(0, Math.min(1, mastery + alpha * (target - mastery)));
  c.answers = (Number(c.answers) || 0) + 1;
  if (right) {
    c.missStreak = 0;
    if (!retried) {
      if (stFormatClass(formatUsed) === 'choose') c.rightChooseAt = now;
      else c.rightTypeAt = now;
    }
  } else {
    c.misses = (Number(c.misses) || 0) + 1;
    c.missStreak = (Number(c.missStreak) || 0) + 1;
  }
  c.lastAnsweredAt = now;
  return c;
}

/** Mastery written back from a Flashcards rating: Again halves it, Hard trims it. */
function stMasteryFromCardRating(mastery, rating) {
  const m = Number(mastery) || 0;
  const r = Number(rating) || 0;
  if (r === AGAIN) return m * 0.5;
  if (r === HARD) return m * 0.85;
  return m;
}

/**
 * The format an item is answered in. Essay and numeric are always their
 * own. 'choose' keeps mc as mc and leaves the others as they are; 'type'
 * turns an mc question into a short one (its answer text is the model
 * answer); 'mixed' is mc until the concept is clean in choose, then typed.
 */
function stResolveFormat(concept, question, answerFormat) {
  const own = ST_FORMATS.includes(question?.format) ? question.format : 'short';
  if (own === 'essay' || own === 'numeric') return own;
  if (own !== 'mc') return own;
  if (answerFormat === 'choose') return 'mc';
  if (answerFormat === 'type') return 'short';
  if (answerFormat === 'mixed') return stConceptIsCleanIn(concept, 'choose') ? 'short' : 'mc';
  return 'mc';
}

/** Which class of question a concept should be offered under an answer format. */
function stPreferredClass(concept, answerFormat) {
  if (answerFormat === 'choose') return 'choose';
  if (answerFormat === 'type') return 'type';
  if (answerFormat === 'mixed') return stConceptIsCleanIn(concept, 'choose') ? 'type' : 'choose';
  return 'choose';
}

/** Fisher-Yates on a copy, driven by `rng` (a function returning [0, 1)). */
function stShuffle(items, rng) {
  const out = [...items];
  const random = typeof rng === 'function' ? rng : Math.random;
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}

/** Order concepts for a draw: unasked, weak (lowest mastery first), stale,
 *  clean (oldest answer first). Ties keep the incoming order. */
function stOrderConcepts(concepts, now, opts) {
  const keyed = concepts.map((c, i) => ({ c, i, state: stConceptState(c, now, opts) }));
  keyed.sort((a, b) => {
    const ra = ST_STATE_RANK[a.state], rb = ST_STATE_RANK[b.state];
    if (ra !== rb) return ra - rb;
    if (a.state === 'weak') {
      const d = (Number(a.c.mastery) || 0) - (Number(b.c.mastery) || 0);
      if (d) return d;
    }
    if (a.state === 'clean') {
      const d = (Number(a.c.lastAnsweredAt) || 0) - (Number(b.c.lastAnsweredAt) || 0);
      if (d) return d;
    }
    return a.i - b.i;
  });
  return keyed.map((k) => k.c);
}

/**
 * Draw a session's questions from the bank.
 *
 * Candidates are the questions not hidden, not excluded (already in the
 * session), whose concept is in scope. Concepts go unasked, weak (lowest
 * mastery first), stale, clean (oldest first); each concept gives one
 * question per round until every concept has one, then a second round. The
 * question a concept gives first is of the class stResolveFormat would pick
 * for it (mc while a mixed concept is not yet clean, typed after). Within a
 * round, picks alternate across materials so no two consecutive questions
 * share a material while more than one still has candidates. Deterministic
 * given `rng`: it only breaks ties among equal concepts and equal questions.
 */
function stDrawSession({ questions = [], concepts = [], size = 20, exclude, answerFormat = 'mixed', now = 0, rng, staleDays } = {}) {
  const limit = Math.max(0, Math.floor(Number(size) || 0));
  if (!limit) return [];
  const excluded = exclude instanceof Set ? exclude : new Set(Array.isArray(exclude) ? exclude : []);
  const byConcept = new Map();
  for (const c of concepts) if (c && c.id != null) byConcept.set(c.id, c);
  const pool = new Map();
  for (const q of questions) {
    if (!q || q.hidden || excluded.has(q.id)) continue;
    if (!byConcept.has(q.conceptId)) continue;
    if (!pool.has(q.conceptId)) pool.set(q.conceptId, []);
    pool.get(q.conceptId).push(q);
  }
  if (!pool.size) return [];

  const opts = { staleDays: staleDays ?? 14 };
  const ordered = stOrderConcepts(stShuffle([...byConcept.values()].filter((c) => pool.has(c.id)), rng), now, opts);
  // Each concept's questions: the preferred class first, ties in rng order.
  const queues = new Map();
  for (const c of ordered) {
    const want = stPreferredClass(c, answerFormat);
    const shuffled = stShuffle(pool.get(c.id), rng);
    const preferred = shuffled.filter((q) => stFormatClass(q.format) === want);
    const rest = shuffled.filter((q) => stFormatClass(q.format) !== want);
    queues.set(c.id, preferred.concat(rest));
  }

  const out = [];
  let lastMaterial = null;
  for (let round = 0; out.length < limit; round++) {
    // This round's pick per concept, grouped by material in concept order.
    const perMaterial = new Map();
    for (const c of ordered) {
      const q = queues.get(c.id)[round];
      if (!q) continue;
      const m = q.materialId ?? c.materialId ?? 0;
      if (!perMaterial.has(m)) perMaterial.set(m, []);
      perMaterial.get(m).push(q);
    }
    if (!perMaterial.size) break;
    const materials = [...perMaterial.keys()];
    let cursor = 0;
    for (;;) {
      if (out.length >= limit) break;
      const live = materials.filter((m) => perMaterial.get(m).length > 0);
      if (!live.length) break;
      let chosen = -1;
      for (let k = 0; k < materials.length; k++) {
        const idx = (cursor + k) % materials.length;
        const m = materials[idx];
        if (!perMaterial.get(m).length) continue;
        if (m === lastMaterial && live.length > 1) continue;
        chosen = idx;
        break;
      }
      if (chosen === -1) chosen = materials.indexOf(live[0]);
      const m = materials[chosen];
      out.push(perMaterial.get(m).shift());
      lastMaterial = m;
      cursor = chosen + 1;
    }
  }
  return out;
}

/** Counts of concept states at `now`, with each concept's state in order. */
function stCoverage(concepts, now, opts) {
  const list = Array.isArray(concepts) ? concepts : [];
  const states = list.map((c) => stConceptState(c, now, opts || {}));
  const out = { total: list.length, clean: 0, weak: 0, unasked: 0, stale: 0, states };
  for (const s of states) out[s]++;
  return out;
}

/**
 * Tally a session's items: right, wrong, skipped, answered, the missed list
 * (one entry per wrong item) and `missedConcepts`, the same misses grouped
 * by concept (one entry per concept, in order of first miss; a question
 * without a concept is its own group): `count` misses in these items, the
 * note and question of the most recent one, and `secondMiss` when the
 * concept was missed before these items too (its miss streak runs past
 * them). In `missed`, `secondMiss` marks an item whose concept was already
 * missed earlier in the items, or whose concept is on a miss streak of two
 * or more. Items carry conceptId, or a question with one.
 */
function stSessionSummary(items, concepts) {
  const byId = new Map();
  for (const c of concepts || []) if (c && c.id != null) byId.set(c.id, c);
  const out = { right: 0, wrong: 0, skipped: 0, answered: 0, missed: [], missedConcepts: [] };
  const seenMiss = new Set();
  const groups = new Map();
  (items || []).forEach((it, index) => {
    if (!it) return;
    const status = it.status;
    if (status === 'right') out.right++;
    else if (status === 'wrong') out.wrong++;
    else if (status === 'skipped') out.skipped++;
    if (status !== 'wrong') return;
    const conceptId = it.conceptId ?? it.question?.conceptId ?? 0;
    const questionId = it.questionId ?? it.question?.id ?? 0;
    const concept = byId.get(conceptId);
    const secondMiss = seenMiss.has(conceptId) || (Number(concept?.missStreak) || 0) >= 2;
    seenMiss.add(conceptId);
    const verdict = typeof it.verdict === 'string' ? (stExtractJsonObject(it.verdict) || {}) : (it.verdict || {});
    const note = String(verdict.note || '');
    out.missed.push({ conceptId, questionId, note, secondMiss });
    const key = conceptId ? `c:${conceptId}` : `q:${questionId}`;
    const at = Number(it.answeredAt) || 0;
    const g = groups.get(key);
    if (!g) {
      const entry = { conceptId, questionId, note, count: 1, secondMiss: false, at, index };
      groups.set(key, entry);
      out.missedConcepts.push(entry);
    } else {
      g.count += 1;
      // The most recent miss gives the row its note and question.
      if (at > g.at || (at === g.at && index > g.index)) Object.assign(g, { questionId, note, at, index });
    }
  });
  for (const g of out.missedConcepts) {
    const streak = Number(byId.get(g.conceptId)?.missStreak) || 0;
    g.secondMiss = !!g.conceptId && streak > g.count;
    delete g.at;
    delete g.index;
  }
  out.answered = out.right + out.wrong;
  return out;
}

/**
 * The status words of a missed row: "missed twice" or "missed N times" when
 * the concept was missed more than once in the draw, "second miss" when it
 * was missed in an earlier session too, else "weak".
 */
function stMissedStatusText(entry) {
  const n = Number(entry && entry.count) || 1;
  if (n === 2) return 'missed twice';
  if (n > 2) return `missed ${n} times`;
  return entry && entry.secondMiss ? 'second miss' : 'weak';
}

/**
 * Questions to repeat when a scope has fewer unseen questions than a draw
 * needs: from the session's items, each question once (its latest item
 * decides), ordered answered wrong (most recent first), then retried (most
 * recent first), then the rest (oldest answer first). Only questions in
 * `questions` (the usable pool) and not in `exclude` (the draw so far); at
 * most `limit`.
 */
function stRepeatFill({ items = [], questions = [], exclude, limit = 0 } = {}) {
  const max = Math.max(0, Math.floor(Number(limit) || 0));
  if (!max) return [];
  const excluded = exclude instanceof Set ? exclude : new Set(Array.isArray(exclude) ? exclude : []);
  const byId = new Map();
  for (const q of questions || []) if (q && !q.hidden && q.id != null) byId.set(q.id, q);
  const latest = new Map();
  (items || []).forEach((it, index) => {
    if (!it || !byId.has(it.questionId) || excluded.has(it.questionId)) return;
    const at = Number(it.answeredAt) || 0;
    const prior = latest.get(it.questionId);
    if (!prior || at > prior.at || (at === prior.at && index > prior.index)) latest.set(it.questionId, { it, at, index });
  });
  const rank = ({ it }) => (it.retried ? 1 : it.status === 'wrong' ? 0 : 2);
  const ordered = [...latest.values()].sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra < 2) return (b.at - a.at) || (b.index - a.index);
    return (a.at - b.at) || (a.index - b.index);
  });
  return ordered.slice(0, max).map((e) => byId.get(e.it.questionId));
}

/** Letters and digits a note may add around restated points and still say nothing new ("The answer leaves out:"). */
const ST_NOTE_FRAME_MAX = 30;

/**
 * True when a grader's note only restates missed or partial rubric points:
 * its letters-and-digits skeleton is one of them near enough (one contains
 * the other and the shorter is at least 80% of the longer), or what is left
 * once the points it quotes are taken out is only a short frame ("The answer
 * leaves out: ..."). The note is then left out, since the points already
 * say it.
 */
function stNoteRestatesPoint(note, rubric, points) {
  const n = stSkeleton(note);
  if (!n) return false;
  const open = (Array.isArray(rubric) ? rubric : [])
    .filter((p, i) => ((points && points[i] && points[i].status) || 'miss') !== 'hit')
    .map((p) => stSkeleton(p && typeof p === 'object' ? p.text : p))
    .filter(Boolean);
  const near = open.some((t) => {
    const [short, long] = t.length <= n.length ? [t, n] : [n, t];
    return long.includes(short) && short.length / long.length >= 0.8;
  });
  if (near) return true;
  let rest = n;
  for (const t of [...open].sort((a, b) => b.length - a.length)) rest = rest.split(t).join('');
  return rest !== n && rest.length <= ST_NOTE_FRAME_MAX;
}

/** Reorder so no two consecutive items share a materialId when avoidable. Stable otherwise. */
function stInterleaveMaterials(items) {
  const rest = [...(items || [])];
  const out = [];
  let last;
  while (rest.length) {
    let idx = rest.findIndex((it) => (it?.materialId ?? 0) !== last);
    if (idx < 0 || out.length === 0) idx = 0;
    const it = rest.splice(idx, 1)[0];
    out.push(it);
    last = it?.materialId ?? 0;
  }
  return out;
}

// ── Context planning and chunking ──────────────────────────────────────────────
// Ported from Flashcards (fcContextPlan): the constants and the arithmetic are
// the same, only the output reserve is passed in directly instead of being
// derived from a card count.

const ST_CHARS_PER_TOKEN = 2.5;
const ST_PROMPT_HEADROOM = 1.08;
const ST_SCAFFOLD_TOKENS = 600;
const ST_FALLBACK_MODEL_CTX = 131072;

/** The fixed context sizes the setup sheet offers: the chat's steps from
 *  8K (Auto never goes below it) up to the model's maximum, which is added
 *  when it is not one of them. With no maximum known, all of them. */
const ST_CONTEXT_SIZES = [8192, 16384, 32768, 65536, 131072, 163840, 262144];
function stContextSizesFor(max) {
  const limit = Number(max) || 0;
  const cap = limit > 0 ? limit : ST_CONTEXT_SIZES[ST_CONTEXT_SIZES.length - 1];
  const out = ST_CONTEXT_SIZES.filter((s) => s <= cap);
  if (limit >= ST_CONTEXT_SIZES[0] && !out.includes(limit)) out.push(limit);
  return out;
}

/**
 * The context window for one request: enough for prompt and output,
 * rounded up to 2048, clamped to the model's real length. `setting` > 0 is
 * the user's fixed window; `maxChars` is how much material fits under it.
 */
function stContextPlan({ chars = 0, outputTokens = 2000, modelCtx = 0, setting = 0 } = {}) {
  const out = Math.max(256, Math.floor(Number(outputTokens) || 2000));
  const ceiling = modelCtx > 0 ? modelCtx : ST_FALLBACK_MODEL_CTX;
  let numCtx;
  if (Number.isFinite(setting) && setting > 0) {
    numCtx = Math.min(setting, ceiling);
  } else {
    const needed = Math.ceil(((Number(chars) || 0) / ST_CHARS_PER_TOKEN) * ST_PROMPT_HEADROOM) + ST_SCAFFOLD_TOKENS + out;
    numCtx = Math.min(ceiling, Math.max(8192, Math.ceil(needed / 2048) * 2048));
  }
  const maxChars = Math.max(4000, Math.floor(((numCtx - ST_SCAFFOLD_TOKENS - out) * ST_CHARS_PER_TOKEN) / ST_PROMPT_HEADROOM));
  return { numCtx, maxChars, outputTokens: out };
}

/**
 * Split a page range into chunks of whole pages, each at most maxChars
 * (a single page longer than that is a chunk of its own, never cut).
 * Each chunk's text tags its pages so the model can cite them.
 */
function stChunkPages(pageTexts, { from, to, maxChars = 12000 } = {}) {
  const pages = Array.isArray(pageTexts) ? pageTexts : [];
  if (!pages.length) return [];
  const first = Math.max(1, Math.min(Number(from) || 1, pages.length));
  const last = Math.max(first, Math.min(Number(to) || pages.length, pages.length));
  const cap = Math.max(1, Number(maxChars) || 12000);
  const chunks = [];
  let cur = null;
  const flush = () => { if (cur) { chunks.push({ pageFrom: cur.pageFrom, pageTo: cur.pageTo, text: cur.parts.join('\n\n') }); cur = null; } };
  for (let p = first; p <= last; p++) {
    const text = String(pages[p - 1] || '').trim();
    const block = `[Page ${p}]\n${text}`;
    if (cur && cur.length + block.length + 2 > cap) flush();
    if (!cur) cur = { pageFrom: p, pageTo: p, parts: [], length: 0 };
    cur.parts.push(block);
    cur.pageTo = p;
    cur.length += block.length + 2;
  }
  flush();
  return chunks;
}

// ── Anchoring ──────────────────────────────────────────────────────────────────
// A port of src/services/quoteLocator.ts (Study cannot import from src/):
// only letters and digits are compared, lower-cased, NFKC-folded, so
// extraction's line breaks, hyphenation, ligatures and quote styles do not
// matter.

const ST_KEEP_CHAR = /[\p{L}\p{N}]/u;
/** Shortest quote skeleton that can be anchored fuzzily. */
const ST_MIN_SKELETON = 12;
/** Similarity at or above which a garbled page still anchors a quote. */
const ST_ANCHOR_THRESHOLD = 0.9;

/** Lower-cased letters and digits only, NFKC-folded. */
function stSkeleton(text) {
  const source = String(text ?? '');
  let out = '';
  for (let i = 0; i < source.length; i++) {
    const code = source.charCodeAt(i);
    if (code < 128) {
      if ((code >= 48 && code <= 57) || (code >= 97 && code <= 122)) out += source[i];
      else if (code >= 65 && code <= 90) out += String.fromCharCode(code + 32);
      continue;
    }
    const cp = source.codePointAt(i) ?? code;
    const width = cp > 0xffff ? 2 : 1;
    const folded = String.fromCodePoint(cp).normalize('NFKC').toLowerCase();
    for (const ch of folded) if (ST_KEEP_CHAR.test(ch)) out += ch;
    i += width - 1;
  }
  return out;
}

/** A heading without its number or "Chapter 3:" prefix ("2.2 The Cape Cod Method" → "The Cape Cod Method"). */
function stHeadingCore(title) {
  return String(title || '').trim()
    .replace(/^(?:chapter|part|appendix|section)\s+(?:\d{1,3}(?:\.\d{1,3})*|[IVXLC]{1,6}|[A-Z])\b\s*[.:-]?\s*/i, '')
    .replace(/^\d{1,3}(?:\.\d{1,3})*\.?\s+/, '')
    .trim();
}

/**
 * Text with a leading copy of a heading taken off: "The Cape Cod Method The
 * Cape Cod method assumes…" with the heading "2.2 The Cape Cod Method" reads
 * "The Cape Cod method assumes…". A heading matches with or without its
 * number, ignoring case, spacing and punctuation; what follows must start a
 * new phrase (a capital or a digit), so "Cape Cod Method assumptions" keeps
 * its words. Returns the text unchanged when nothing matches, '' when the
 * text is only a heading.
 */
function stStripLeadingHeading(text, headings) {
  const source = String(text ?? '').trim();
  if (!source) return source;
  const variants = [];
  for (const h of Array.isArray(headings) ? headings : []) {
    for (const v of [String(h || ''), stHeadingCore(h)]) {
      const sk = stSkeleton(v);
      if (sk.length >= 3 && !variants.includes(sk)) variants.push(sk);
    }
  }
  variants.sort((a, b) => b.length - a.length);
  for (const sk of variants) {
    let i = 0;
    let got = '';
    while (i < source.length && got.length < sk.length) {
      got += stSkeleton(source[i]);
      i += 1;
      if (!sk.startsWith(got)) break;
    }
    if (got !== sk) continue;
    const rest = source.slice(i).replace(/^[\s.:;,\-–—)]+/u, '');
    if (!rest) return '';
    if (stSkeleton(source[i] || '')) continue; // the heading ends inside a word
    if (/^[\p{Lu}\p{N}"“'‘(]/u.test(rest)) return rest;
  }
  return source;
}

/** Trigram counts of a skeleton. */
function stTrigramCounts(s) {
  const counts = new Map();
  for (let i = 0; i + 3 <= s.length; i++) {
    const g = s.slice(i, i + 3);
    counts.set(g, (counts.get(g) || 0) + 1);
  }
  return counts;
}

/**
 * Is the quote on the page? Exact skeleton substring first (similarity 1);
 * otherwise the best window of the page skeleton, by trigram overlap (Dice
 * over multisets, slid one character at a time), must reach 0.9. Quotes
 * shorter than 12 letters and digits only anchor exactly.
 */
function stAnchorOnPage(quote, pageText) {
  const needle = stSkeleton(quote);
  const hay = stSkeleton(pageText);
  if (!needle || !hay) return { ok: false, similarity: 0 };
  if (hay.includes(needle)) return { ok: true, similarity: 1 };
  if (needle.length < ST_MIN_SKELETON) return { ok: false, similarity: 0 };
  const m = needle.length;
  const needleGrams = stTrigramCounts(needle);
  const needleTotal = m - 2;
  if (hay.length <= m) {
    const hayGrams = stTrigramCounts(hay);
    let inter = 0;
    for (const [g, n] of needleGrams) inter += Math.min(n, hayGrams.get(g) || 0);
    const sim = (2 * inter) / (needleTotal + Math.max(1, hay.length - 2));
    return { ok: sim >= ST_ANCHOR_THRESHOLD, similarity: sim };
  }
  // Slide a window of the needle's length across the page, keeping the
  // multiset intersection up to date as one trigram enters and one leaves.
  const window = new Map();
  let inter = 0;
  const add = (g) => {
    const have = window.get(g) || 0;
    if (have < (needleGrams.get(g) || 0)) inter++;
    window.set(g, have + 1);
  };
  const remove = (g) => {
    const have = window.get(g) || 0;
    if (have <= (needleGrams.get(g) || 0)) inter--;
    window.set(g, have - 1);
  };
  for (let i = 0; i + 3 <= m; i++) add(hay.slice(i, i + 3));
  let best = inter;
  for (let start = 1; start + m <= hay.length; start++) {
    remove(hay.slice(start - 1, start + 2));
    add(hay.slice(start + m - 3, start + m));
    if (inter > best) best = inter;
    if (best === needleTotal) break;
  }
  const similarity = best / needleTotal;
  return { ok: similarity >= ST_ANCHOR_THRESHOLD, similarity };
}

/** The 1-based page a quote is on: the hint first, then its neighbours, then every page. 0 when none. */
function stFindAnchorPage(quote, pageTexts, hintPage) {
  const pages = Array.isArray(pageTexts) ? pageTexts : [];
  if (!pages.length) return 0;
  const hint = Math.floor(Number(hintPage) || 0);
  const order = [];
  const seen = new Set();
  const push = (p) => { if (p >= 1 && p <= pages.length && !seen.has(p)) { seen.add(p); order.push(p); } };
  if (hint >= 1) {
    push(hint);
    for (let d = 1; d <= 2; d++) { push(hint - d); push(hint + d); }
  }
  for (let p = 1; p <= pages.length; p++) push(p);
  for (const p of order) if (stAnchorOnPage(quote, pages[p - 1]).ok) return p;
  return 0;
}

// ── Headings and sections ──────────────────────────────────────────────────────

const ST_FALLBACK_SECTION_PAGES = 8;

/** "Pages 3–10" (en dash), or "Page 3" for one page. */
function stPagesLabel(a, b) {
  return a === b ? `Page ${a}` : `Pages ${a}–${b}`;
}

/** A trailing continuation marker: "(continued)", "(cont.)", "(cont'd)", "continued". */
const ST_CONTINUED = /\s*(?:[([]\s*(?:continued|cont\.?|cont['\u2019]d)\s*[)\]]|[-\u2013:,]?\s*\b(?:continued|cont\.|cont['\u2019]d))\s*$/i;

/** A heading line without its continuation marker, so a running "(continued)" header keys as its chapter. */
function stStripContinued(line) {
  return String(line || '').replace(ST_CONTINUED, '').trim();
}

/**
 * One line as a heading candidate, or null. A heading is short (at most
 * 80 characters, 12 words), starts "3. Title", "3.1 Title", "Chapter 3",
 * "CHAPTER 3 Title", "Section 4", and does not read as a sentence (no
 * terminal punctuation) or a contents line (dot leaders, a page number).
 */
function stHeadingOfLine(rawLine) {
  const line = stStripContinued(String(rawLine || '').replace(/\s+/g, ' ').trim());
  if (!line || line.length > 80) return null;
  if (/\.{3,}/.test(line)) return null;
  if (/[.,;:]$/.test(line)) return null;
  if (line.split(' ').length > 12) return null;
  // A title that reads as a sentence start, a formula or a contents line
  // ("Introduction ........ 45", "Methods 5") is not a heading.
  const titleOk = (t) => /^[\p{L}(]/u.test(t) && (t.match(/\p{L}/gu) || []).length >= 2 && !/\s\d{1,4}$/.test(t);
  let m = /^(\d{1,3})\.\s+(\S.*)$/.exec(line);
  if (m && titleOk(m[2])) return { title: line, level: 1, kind: 'number', number: Number(m[1]) };
  m = /^(\d{1,3}(?:\.\d{1,3})+)\.?\s+(\S.*)$/.exec(line);
  if (m && titleOk(m[2])) return { title: line, level: m[1].split('.').length, kind: 'number', number: 0 };
  m = /^(chapter|part|appendix|section)\s+(\d{1,3}(?:\.\d{1,3})*|[IVXLC]{1,6}|[A-Z])\b\s*[.:-]?\s*(.*)$/i.exec(line);
  if (m) {
    const rest = m[3].trim();
    if (rest && !titleOk(rest)) return null;
    const word = m[1].toLowerCase();
    return { title: line, level: word === 'section' ? 2 : 1, kind: word, number: 0 };
  }
  return null;
}

/**
 * The heading candidates of one page, minus what reads as a list rather
 * than headings: a run of three or more "1. ...", "2. ...", "3. ..." lines
 * numbered from 1 (exercises, steps), and a page of six or more candidates
 * (a contents page).
 */
function stPageHeadings(pageText) {
  const found = [];
  for (const line of String(pageText || '').replace(/\r\n?/g, '\n').split('\n')) {
    const h = stHeadingOfLine(line);
    if (h) found.push(h);
  }
  const kept = [];
  for (let i = 0; i < found.length; i++) {
    const h = found[i];
    if (h.kind === 'number' && h.level === 1 && h.number === 1) {
      let run = 1;
      while (i + run < found.length && found[i + run].kind === 'number' && found[i + run].level === 1 && found[i + run].number === run + 1) run++;
      if (run >= 3) { i += run - 1; continue; }
    }
    kept.push(h);
  }
  return kept.length >= 6 ? [] : kept;
}

/** Page ranges for headings in page order: each runs to the page before the
 *  next heading of its level or above (contiguous, never past pageCount). */
function stRangesFor(entries, pageCount) {
  const out = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    let pageTo = pageCount;
    for (let j = i + 1; j < entries.length; j++) {
      if (entries[j].level <= e.level) { pageTo = Math.max(e.page, entries[j].page - 1); break; }
    }
    out.push({ title: e.title, pageFrom: e.page, pageTo: Math.max(e.page, Math.min(pageCount, pageTo)), level: e.level });
  }
  if (out.length && out[0].pageFrom > 1) {
    out.unshift({ title: stPagesLabel(1, out[0].pageFrom - 1), pageFrom: 1, pageTo: out[0].pageFrom - 1, level: 1 });
  }
  return out;
}

/** Every 8 pages, "Pages a–b". */
function stFallbackSections(pageCount) {
  const out = [];
  for (let a = 1; a <= pageCount; a += ST_FALLBACK_SECTION_PAGES) {
    const b = Math.min(pageCount, a + ST_FALLBACK_SECTION_PAGES - 1);
    out.push({ title: stPagesLabel(a, b), pageFrom: a, pageTo: b, level: 1 });
  }
  return out;
}

/** The first non-empty line of a page, whitespace folded. */
function stFirstLine(pageText) {
  for (const line of String(pageText || '').replace(/\r\n?/g, '\n').split('\n')) {
    const t = line.replace(/\s+/g, ' ').trim();
    if (t) return t;
  }
  return '';
}

/**
 * The skeleton of a constant running header, or ''. A heading-shaped line
 * that opens more than half the pages (three or more pages) names the
 * document, not a section, unless the opening lines change: when another
 * heading-shaped first line also repeats, the repeats are chapter headers
 * and each counts once, at its first page.
 */
function stRunningHeaderKey(pages) {
  if (pages.length < 3) return '';
  const counts = new Map();
  for (const p of pages) {
    const first = stFirstLine(p);
    if (!stHeadingOfLine(first)) continue;
    const key = stSkeleton(stStripContinued(first));
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  let running = '';
  for (const [key, n] of counts) if (n > pages.length / 2) running = key;
  if (!running) return '';
  for (const [key, n] of counts) if (key !== running && n >= 2) return '';
  return running;
}

/**
 * Sections from the page texts when the PDF has no outline: numbered and
 * chapter headings at line starts, the first occurrence of each (running
 * headers repeat on every page; a trailing "(continued)" is the same
 * heading), minus a constant running header (stRunningHeaderKey) and what
 * reads as a list or a contents page (stPageHeadings). Fewer than two
 * headings: every eight pages, "Pages a–b".
 */
function stHeadingsFromPages(pageTexts) {
  const pages = Array.isArray(pageTexts) ? pageTexts : [];
  if (!pages.length) return [];
  const entries = [];
  const seen = new Set();
  const running = stRunningHeaderKey(pages);
  let sawChapter = false;
  for (let p = 1; p <= pages.length; p++) {
    for (const h of stPageHeadings(pages[p - 1])) {
      const key = stSkeleton(h.title);
      if (!key || seen.has(key) || key === running) continue;
      seen.add(key);
      if (h.kind === 'chapter' || h.kind === 'part' || h.kind === 'appendix') sawChapter = true;
      entries.push({ title: h.title, page: p, level: h.level, kind: h.kind });
    }
  }
  if (!sawChapter) for (const e of entries) if (e.kind === 'section') e.level = 1;
  if (entries.length < 2) return stFallbackSections(pages.length);
  return stRangesFor(entries, pages.length);
}

/** Sections from a PDF outline [{title, page, level}] (the extractor's levels
 *  start at 0 for the top), as the same 1-based-level ranges. */
function stSectionsFromOutline(outline, pageCount) {
  const total = Math.max(0, Math.floor(Number(pageCount) || 0));
  if (!total || !Array.isArray(outline)) return [];
  const entries = [];
  for (const o of outline) {
    const page = Math.floor(Number(o?.page) || 0);
    const title = String(o?.title || '').replace(/\s+/g, ' ').trim();
    if (!title || page < 1 || page > total) continue;
    entries.push({ title, page, level: Math.max(1, Math.floor(Number(o.level) || 0) + 1) });
  }
  entries.sort((a, b) => a.page - b.page);
  return stRangesFor(entries, total);
}

/**
 * Which section owns each page: the deepest section containing it (the
 * highest level; on a tie the later one, which starts there). Returns the
 * contiguous runs [{ index, pageFrom, pageTo }], `index` into `sections`,
 * so nested sections map each page once, under the leaf that holds it.
 */
function stPagePartition(sections, pageCount) {
  const list = Array.isArray(sections) ? sections : [];
  let total = Math.max(0, Math.floor(Number(pageCount) || 0));
  if (!total) for (const s of list) total = Math.max(total, Math.floor(Number(s && s.pageTo) || 0));
  const runs = [];
  for (let p = 1; p <= total; p++) {
    let owner = -1;
    let ownerLevel = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s) continue;
      const from = Math.floor(Number(s.pageFrom) || 0);
      const to = Math.floor(Number(s.pageTo) || from);
      if (p < from || p > to) continue;
      const level = Number(s.level) || 0;
      if (level >= ownerLevel) { owner = i; ownerLevel = level; }
    }
    if (owner < 0) continue;
    const last = runs[runs.length - 1];
    if (last && last.index === owner && last.pageTo === p - 1) last.pageTo = p;
    else runs.push({ index: owner, pageFrom: p, pageTo: p });
  }
  return runs;
}

/**
 * 0..n-1 in an order that spreads across the range early: 0, the middle,
 * the quarters, then the rest (bit-reversed), so the first few units a run
 * visits already span the document.
 */
function stSpreadOrder(n) {
  const count = Math.max(0, Math.floor(Number(n) || 0));
  if (count <= 1) return count ? [0] : [];
  let m = 1, bits = 0;
  while (m < count) { m *= 2; bits++; }
  const out = [];
  const seen = new Set();
  for (let j = 0; j < m; j++) {
    let r = 0;
    for (let b = 0; b < bits; b++) if (j & (1 << b)) r |= 1 << (bits - 1 - b);
    const idx = Math.floor((r * count) / m);
    if (!seen.has(idx)) { seen.add(idx); out.push(idx); }
  }
  for (let i = 0; i < count; i++) if (!seen.has(i)) out.push(i);
  return out;
}

// ── JSON from a model ──────────────────────────────────────────────────────────
// Ports of the Flashcards extractors (fcRepairLatexEscapes, fcExtractJsonArray,
// fcExtractJsonObject): think-block and fence stripping, a string-aware
// bracket walk over every candidate, and the LaTeX escape repair before the
// strict parse. Copied because local models answer the same way here.

function stRepairLatexEscapes(slice) {
  let out = '';
  let inStr = false;
  let inMath = false;
  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    if (!inStr) {
      if (ch === '"') { inStr = true; inMath = false; }
      out += ch;
      continue;
    }
    if (ch === '"') { inStr = false; out += ch; continue; }
    if (ch === '$') {
      if (slice[i + 1] === '$') { out += '$$'; i++; } else { out += ch; }
      inMath = !inMath;
      continue;
    }
    if (ch !== '\\') { out += ch; continue; }
    const next = slice[i + 1] ?? '';
    if (next === '\\' || next === '"' || next === '/') {
      out += ch + next; i++;
    } else if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(slice.slice(i + 2, i + 6))) {
      out += ch + next; i++;
    } else if ('bfnrt'.includes(next)) {
      const after = slice[i + 2] ?? '';
      if (inMath && /[a-zA-Z]/.test(after)) {
        out += '\\\\' + next; i++;
      } else {
        out += ch + next; i++;
      }
    } else {
      out += '\\\\';
    }
  }
  return out;
}

/**
 * Find and parse a JSON array in raw model output. `mapSlice(parsedArray)`
 * turns one candidate into items (null rejects it); the default keeps the
 * array. Returns { items, error, truncated }; items is [] on failure.
 */
function stExtractJsonArray(text, mapSlice) {
  const map = typeof mapSlice === 'function' ? mapSlice : (a) => a;
  if (typeof text !== 'string' || !text.trim()) return { items: [], error: 'Empty response.', truncated: false };
  let t = text.trim();
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, '');
  t = t.replace(/^[\s\S]*?<\/think>/i, '');
  t = t.replace(/```(?:json)?/gi, '');

  const parseSlice = (slice) => {
    let parsed;
    try { parsed = JSON.parse(stRepairLatexEscapes(slice)); }
    catch {
      try { parsed = JSON.parse(slice); } catch { return null; }
    }
    if (!Array.isArray(parsed)) return null;
    return map(parsed);
  };

  let sawArray = false, unterminated = false;
  let start = t.indexOf('[');
  let attempts = 0;
  while (start !== -1 && attempts < 8) {
    attempts++;
    let depth = 0, curly = 0, end = -1, inStr = false, escape = false, lastObjEnd = -1;
    for (let i = start; i < t.length; i++) {
      const ch = t[i];
      if (escape) { escape = false; continue; }
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') curly++;
      else if (ch === '}') {
        curly--;
        if (depth === 1 && curly === 0) lastObjEnd = i;
      } else if (ch === '[') depth++;
      else if (ch === ']') {
        depth--;
        if (depth === 0) { end = i; break; }
      }
    }
    if (end === -1) {
      if (lastObjEnd > start) {
        const items = parseSlice(t.slice(start, lastObjEnd + 1) + ']');
        if (items !== null && items.length > 0) return { items, error: null, truncated: true };
      }
      unterminated = true;
      break;
    }
    const items = parseSlice(t.slice(start, end + 1));
    if (items !== null) {
      sawArray = true;
      if (items.length > 0) return { items, error: null, truncated: false };
    }
    start = t.indexOf('[', start + 1);
  }
  if (unterminated) return { items: [], error: 'Unterminated JSON array. The response may have been cut off.', truncated: true };
  if (sawArray) return { items: [], error: 'No usable items in response.', truncated: false };
  return { items: [], error: 'No JSON array in response.', truncated: false };
}

/** The first top-level JSON object in raw model output, or null. */
function stExtractJsonObject(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const t = text.trim()
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^[\s\S]*?<\/think>/i, '')
    .replace(/```(?:json)?/gi, '');
  let start = t.indexOf('{');
  let attempts = 0;
  while (start !== -1 && attempts < 8) {
    attempts++;
    let depth = 0, end = -1, inStr = false, escape = false;
    for (let i = start; i < t.length; i++) {
      const ch = t[i];
      if (escape) { escape = false; continue; }
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end === -1) return null;
    const slice = t.slice(start, end + 1);
    let parsed = null;
    try { parsed = JSON.parse(stRepairLatexEscapes(slice)); }
    catch { try { parsed = JSON.parse(slice); } catch { parsed = null; } }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    start = t.indexOf('{', start + 1);
  }
  return null;
}

// ── Grading ────────────────────────────────────────────────────────────────────
// A port of the Flashcards M102 grader (fcNormalizeRubric, fcSerializeRubric,
// fcNormalizeVerdict, fcScoreVerdict, fcMapVerdictToRating), thresholds
// identical: the model only says, per rubric point, hit, partial or miss, and
// this code turns that into a rating, so identical answers grade alike and
// the thresholds are testable without a model.

const ST_RUBRIC_MAX_POINTS = 12;
const ST_RUBRIC_POINT_MAX_CHARS = 400;
const ST_POINT_STATUSES = ['hit', 'partial', 'miss'];
/** Score at or above which an incomplete answer still reads as Good
 *  (2 of 3 and 3 of 4 pass; 1 of 2 and 3 of 5 do not). */
const ST_GRADE_GOOD_FLOOR = 0.65;
const ST_RATING_WORDS = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

/** A rubric as stored: [{text, required}]. Strings, objects, or a JSON string in. */
function stNormalizeRubric(raw) {
  const v = typeof raw === 'string'
    ? (() => { try { return JSON.parse(raw); } catch { return []; } })()
    : raw;
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const item of v) {
    const text = String(
      (item && typeof item === 'object' ? (item.text ?? item.point ?? item.item ?? '') : item) ?? '',
    ).replace(/\s+/g, ' ').trim().slice(0, ST_RUBRIC_POINT_MAX_CHARS);
    if (!text) continue;
    const required = (item && typeof item === 'object' && item.required !== undefined) ? !!item.required : true;
    out.push({ text, required });
    if (out.length >= ST_RUBRIC_MAX_POINTS) break;
  }
  return out;
}

/** Coerce a model's judgement into a StVerdict: points positional to the rubric, short arrays padded with misses. */
function stNormalizeVerdict(raw, rubric) {
  const src = typeof raw === 'string' ? (stExtractJsonObject(raw) || {}) : (raw || {});
  const points = stNormalizeRubric(rubric);
  const rawPoints = Array.isArray(src.points) ? src.points : [];
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = rawPoints[i];
    const statusRaw = String(
      (p && typeof p === 'object' ? (p.status ?? p.verdict ?? p.result ?? '') : p) ?? '',
    ).trim().toLowerCase();
    const status = ST_POINT_STATUSES.includes(statusRaw) ? statusRaw
      : statusRaw === 'yes' || statusRaw === 'true' ? 'hit'
        : 'miss';
    out.push({
      status,
      note: String((p && typeof p === 'object' ? p.note ?? p.reason ?? '' : '') || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    });
  }
  return {
    points: out,
    contradiction: !!(src.contradiction ?? src.contradicts ?? src.contradictsSource),
    note: String(src.note ?? src.feedback ?? src.comment ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
  };
}

/** Score a verdict against its rubric: a partial counts half. */
function stScoreVerdict(verdict, rubric) {
  const points = stNormalizeRubric(rubric);
  const total = points.length;
  if (!total) return { score: 0, hits: 0, partials: 0, misses: 0, requiredMisses: 0, requiredMissed: false, gaps: 0, total: 0 };
  let hits = 0, partials = 0, misses = 0, requiredMisses = 0;
  for (let i = 0; i < total; i++) {
    const status = verdict?.points?.[i]?.status || 'miss';
    if (status === 'hit') hits++;
    else if (status === 'partial') partials++;
    else {
      misses++;
      if (points[i].required) requiredMisses++;
    }
  }
  return {
    score: (hits + 0.5 * partials) / total,
    hits, partials, misses, total,
    requiredMisses,
    requiredMissed: requiredMisses > 0,
    gaps: misses + partials,
  };
}

/** Verdict to 1..4, or null without a rubric. A contradiction outranks the score. */
function stMapVerdictToRating(verdict, rubric) {
  const s = stScoreVerdict(verdict, rubric);
  if (!s.total) return null;
  if (verdict?.contradiction) return AGAIN;
  if (s.score < 0.5) return AGAIN;
  if (s.requiredMisses >= 2) return HARD;
  if (s.requiredMisses === 1) return (s.gaps === 1 && s.score >= ST_GRADE_GOOD_FLOOR) ? GOOD : HARD;
  if (s.score >= 1 && s.partials === 0) return s.total >= 2 ? EASY : GOOD;
  return s.score >= ST_GRADE_GOOD_FLOOR ? GOOD : HARD;
}

const ST_NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** A count in words up to ten, digits above. */
function stNumberWord(n) {
  return ST_NUMBER_WORDS[n] ?? String(n);
}

/**
 * The verdict line: "Contradicts the source"; "Complete" when every point
 * is hit; "Partly" with no hit and some partial; "Not quite" with neither;
 * else "<hits> of <total>", with ", <n> partly" when some are partial
 * ("Two of three, one partly").
 */
function stVerdictLabel(verdict, rubric) {
  if (verdict?.contradiction) return 'Contradicts the source';
  const s = stScoreVerdict(verdict, rubric);
  if (s.total && s.hits === s.total) return 'Complete';
  if (!s.hits) return s.partials ? 'Partly' : 'Not quite';
  const got = stNumberWord(s.hits);
  const head = `${got.charAt(0).toUpperCase()}${got.slice(1)} of ${stNumberWord(s.total)}`;
  return s.partials ? `${head}, ${stNumberWord(s.partials)} partly` : head;
}

function stRatingWord(rating) {
  return ST_RATING_WORDS[Number(rating)] || '';
}

// ── Formula, numeric and cloze answers ─────────────────────────────────────────

/** Normalise a formula for comparison. A port of the Flashcards path: only
 *  free notation goes (spacing, delimiters, \left/\right, $) and a few pure
 *  synonyms are unified; it is not a computer algebra system. */
function stNormalizeFormula(s) {
  return String(s || '')
    .replace(/\$+/g, '')
    .replace(/\\left|\\right/g, '')
    .replace(/\\[,;:!]/g, '')
    .replace(/\\(?:cdot|times)\b/g, '*')
    .replace(/\\(?:mathrm|mathit|text|operatorname)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\s+/g, '')
    .replace(/\{([A-Za-z0-9])\}/g, '$1')
    .trim();
}

/** Exact-after-normalisation formula match. */
function stFormulaMatches(a, b) {
  const na = stNormalizeFormula(a);
  return !!na && na === stNormalizeFormula(b);
}

/**
 * The first number in a typed answer: "1,234.5", "12.5%", "$1.2M", "(150)"
 * (negative), "3.2e-4". Returns { value, percent } or null.
 */
function stParseNumber(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? { value: input, percent: false } : null;
  let s = String(input ?? '').trim();
  if (!s) return null;
  s = s.replace(/[−–]/g, '-');
  let negative = false;
  const paren = /^\(\s*([^()]*)\s*\)$/.exec(s);
  if (paren) { negative = true; s = paren[1]; }
  const m = /-?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?/.exec(s.replace(/[$€£¥]/g, ''));
  if (!m) return null;
  let value = Number(m[0].replace(/[\s,]/g, ''));
  if (!Number.isFinite(value)) return null;
  const after = s.replace(/[$€£¥]/g, '').slice(m.index + m[0].length);
  const suffix = /^\s*([kKmMbB])\b/.exec(after);
  const percent = /^\s*%/.test(after);
  if (suffix && !percent) {
    const f = suffix[1].toLowerCase();
    value *= f === 'k' ? 1e3 : f === 'm' ? 1e6 : 1e9;
  }
  if (negative) value = -Math.abs(value);
  return { value, percent };
}

function stClose(a, b, tolerance) {
  const tol = Number.isFinite(Number(tolerance)) && Number(tolerance) >= 0 ? Number(tolerance) : 0.005;
  if (Math.abs(b) < 1e-9) return Math.abs(a - b) <= 1e-9;
  return Math.abs(a - b) <= tol * Math.abs(b);
}

/** Does a typed number match the expected one within a relative tolerance (absolute 1e-9 near zero)? */
function stNumericMatches(answer, expected, tolerance) {
  const a = stParseNumber(answer);
  const e = stParseNumber(expected);
  if (!a || !e) return false;
  if (stClose(a.value, e.value, tolerance)) return true;
  // A percent sign on one side only: 12.5% is 0.125 and also "12.5".
  if (a.percent !== e.percent) {
    const ac = a.percent ? a.value / 100 : a.value;
    const ec = e.percent ? e.value / 100 : e.value;
    return stClose(ac, ec, tolerance);
  }
  return false;
}

/** Case, whitespace, punctuation and leading articles folded. */
function stFoldTerm(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:the|a|an) /, '');
}

/** Does a fill-in answer match the term or one of its aliases? */
function stClozeMatches(answer, term, aliases) {
  const a = stFoldTerm(answer);
  if (!a) return false;
  const targets = [term].concat(Array.isArray(aliases) ? aliases : []).map(stFoldTerm).filter(Boolean);
  return targets.includes(a);
}

// ── Questions as the model writes them ─────────────────────────────────────────

/** An mc answer as an index: a number, a numeric string, a letter A..E, or the option's text. */
function stOptionIndex(answer, options) {
  if (typeof answer === 'number' && Number.isInteger(answer)) return answer;
  const s = String(answer ?? '').trim();
  if (/^\d+$/.test(s)) return Number(s);
  if (/^[A-Ea-e]$/.test(s)) return s.toUpperCase().charCodeAt(0) - 65;
  const i = options.findIndex((o) => stFoldTerm(o) === stFoldTerm(s));
  return i;
}

/**
 * Shape check of a model-written question (the §6 JSON) into a StQuestion
 * ready to insert, or a reason to drop it. For cloze the aliases are kept
 * in `options`. The page may be missing (the anchor check finds it).
 */
function stValidateQuestion(raw, { choices = 4 } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not an object' };
  const format = String(raw.format || '').trim().toLowerCase();
  if (!ST_FORMATS.includes(format)) return { ok: false, reason: 'unknown format' };
  const stem = String(raw.stem ?? raw.question ?? '').replace(/\s+/g, ' ').trim();
  if (!stem) return { ok: false, reason: 'empty stem' };
  const quote = String(raw.quote ?? raw.sourceQuote ?? '').trim();
  if (!quote) return { ok: false, reason: 'no quote' };
  const page = Math.floor(Number(raw.page ?? raw.sourcePage) || 0);
  const difficultyRaw = String(raw.difficulty || '').trim().toLowerCase();
  const difficulty = ['easy', 'medium', 'hard'].includes(difficultyRaw) ? difficultyRaw : '';
  const explanation = String(raw.explanation || '').replace(/\s+/g, ' ').trim();
  const question = {
    materialId: 0, conceptId: 0, format, stem,
    options: [], answer: '', explanation,
    rubric: [], rubricOrigin: '', contradictions: [], numeric: null,
    sourcePage: page > 0 ? page : 0, sourceQuote: quote, sourceUri: '',
    origin: 'generated', originLabel: '', providerId: '', providerRef: '', bankId: 0,
    checks: { anchor: null, support: null, distractor: null, numeric: null },
    difficulty, hidden: 0, edited: 0,
  };
  if (format === 'mc') {
    const want = Math.max(2, Math.floor(Number(choices) || 4));
    const options = Array.isArray(raw.options) ? raw.options.map((o) => String(o ?? '').replace(/\s+/g, ' ').trim()) : [];
    if (options.length !== want) return { ok: false, reason: `expected ${want} options, got ${options.length}` };
    if (options.some((o) => !o)) return { ok: false, reason: 'empty option' };
    if (new Set(options.map(stFoldTerm)).size !== options.length) return { ok: false, reason: 'duplicate options' };
    const idx = stOptionIndex(raw.answer, options);
    if (!Number.isInteger(idx) || idx < 0 || idx >= options.length) return { ok: false, reason: 'answer out of range' };
    question.options = options;
    question.answer = String(idx);
    return { ok: true, question };
  }
  if (format === 'short' || format === 'essay') {
    const answer = String(raw.answer ?? '').trim();
    if (!answer) return { ok: false, reason: 'empty answer' };
    question.answer = answer;
    question.rubric = stNormalizeRubric(raw.rubric);
    question.rubricOrigin = question.rubric.length ? 'source' : '';
    return { ok: true, question };
  }
  if (format === 'numeric') {
    const expected = stParseNumber(raw.expected ?? raw.answer);
    if (!expected) return { ok: false, reason: 'expected value is not a number' };
    const solutionPy = String(raw.solutionPy ?? raw.solution_py ?? '');
    if (!/def\s+solve\s*\(/.test(solutionPy)) return { ok: false, reason: 'solution is not a solve() function' };
    const inputs = raw.inputs && typeof raw.inputs === 'object' && !Array.isArray(raw.inputs) ? raw.inputs : {};
    const tolerance = Number(raw.tolerance);
    question.answer = String(expected.value);
    question.numeric = {
      inputs, solutionPy, expected: expected.value,
      units: String(raw.units || '').trim(),
      tolerance: Number.isFinite(tolerance) && tolerance >= 0 ? tolerance : null,
      executed: false, agreed: null,
    };
    return { ok: true, question };
  }
  if (format === 'formula') {
    const answer = String(raw.answer ?? '').trim();
    if (!stNormalizeFormula(answer)) return { ok: false, reason: 'empty formula' };
    question.answer = answer;
    return { ok: true, question };
  }
  // cloze
  const term = String(raw.answer ?? raw.term ?? '').replace(/\s+/g, ' ').trim();
  if (!term) return { ok: false, reason: 'empty term' };
  if (!/_{3,}/.test(stem)) return { ok: false, reason: 'stem has no blank' };
  question.answer = term;
  question.options = (Array.isArray(raw.aliases) ? raw.aliases : []).map((a) => String(a ?? '').trim()).filter(Boolean);
  return { ok: true, question };
}

/** The distractor checks to run: each wrong option alone with the stem. */
function stDistractorPrompts(question) {
  if (!question || question.format !== 'mc' || !Array.isArray(question.options)) return [];
  const answer = Number(question.answer);
  const out = [];
  question.options.forEach((option, optionIndex) => {
    if (optionIndex === answer) return;
    out.push({ optionIndex, stem: question.stem, option });
  });
  return out;
}

// ── Import: question files ─────────────────────────────────────────────────────

/** Strip a BOM, normalise line endings, and fold curly apostrophes and
 *  quotes to ASCII, so "EXAMINER\u2019S REPORT" reads as a heading. */
function stCleanText(text) {
  return String(text ?? '')
    .replace(/^\ufeff/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2018\u2019\u201b\u00b4\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"');
}

const ST_IMPORT_KEYS = {
  question: 'question', q: 'question', stem: 'question', prompt: 'question',
  answer: 'answer', a: 'answer', solution: 'answer',
  rubric: 'rubric', points: 'rubric',
  paper: 'paper', source: 'source', exam: 'exam', sitting: 'sitting', number: 'number', part: 'part',
  kind: 'kind', format: 'kind', type: 'kind', options: 'options', label: 'label',
};

/** The imported format from a kind word. */
function stImportFormat(kind) {
  const k = String(kind || '').trim().toLowerCase();
  if (k === 'short') return 'short';
  if (k === 'mc' || k === 'multiple choice' || k === 'multiple-choice' || k === 'choice') return 'mc';
  if (k === 'numeric' || k === 'quant' || k === 'calc' || k === 'calculation' || k === 'number') return 'numeric';
  if (k === 'formula') return 'formula';
  return 'essay';
}

/** A hand-written point: a trailing "(optional)" or "(supporting)" marks it not required (the Flashcards line format). */
function stImportPoint(line) {
  const text = String(line ?? '').replace(/^\s*[-*•]\s*/, '').trim();
  const m = /^(.*?)\s*\((?:optional|supporting)\)\s*$/i.exec(text);
  return m ? { text: m[1].trim(), required: false } : { text, required: true };
}

/** Rubric points from a file value: an array, "a | b | c", or bullet lines. */
function stImportRubric(value) {
  if (Array.isArray(value)) return stNormalizeRubric(value.map((v) => (typeof v === 'string' ? stImportPoint(v) : v)));
  const s = String(value ?? '').trim();
  if (!s) return [];
  if (s.startsWith('[')) { try { return stImportRubric(JSON.parse(s)); } catch { /* a plain point */ } }
  if (s.includes('|')) return stNormalizeRubric(s.split('|').map(stImportPoint));
  if (s.includes('\n')) return stNormalizeRubric(s.split('\n').map(stImportPoint));
  return stNormalizeRubric([stImportPoint(s)]);
}

/** Options from a file value: an array or "a | b | c". */
function stImportOptions(value) {
  if (Array.isArray(value)) return value.map((o) => String(o ?? '').trim()).filter(Boolean);
  const s = String(value ?? '').trim();
  if (!s) return [];
  if (s.startsWith('[')) { try { const arr = JSON.parse(s); if (Array.isArray(arr)) return arr.map((o) => String(o ?? '').trim()).filter(Boolean); } catch { /* fall through */ } }
  return s.split('|').map((o) => o.trim()).filter(Boolean);
}

/** "CAS Exam 7 · 2019 Fall · Q5(b)" from the parts that are present. */
function stImportOriginLabel(fields) {
  const num = fields.number ? `Q${fields.number}${fields.part ? `(${fields.part})` : ''}` : '';
  const parts = [fields.exam, fields.sitting, num].filter(Boolean);
  if (parts.length) return parts.join(' · ');
  return fields.paper || fields.label || '';
}

/** One imported record (known keys lower-cased) as a question, or null without question text. */
function stImportedQuestion(record, extras) {
  const stem = String(record.question ?? '').trim();
  if (!stem) return null;
  const fields = {
    paper: String(record.paper ?? '').trim(),
    source: String(record.source ?? '').trim(),
    exam: String(record.exam ?? '').trim(),
    sitting: String(record.sitting ?? '').trim(),
    number: String(record.number ?? '').trim(),
    part: String(record.part ?? '').trim().toLowerCase(),
    label: String(record.label ?? '').trim(),
  };
  const format = stImportFormat(record.kind);
  const rubric = stImportRubric(record.rubric);
  const q = {
    format, stem,
    options: [], answer: String(record.answer ?? '').trim(), explanation: '',
    rubric, rubricOrigin: rubric.length ? 'source' : '', contradictions: [], numeric: null,
    sourcePage: 0, sourceQuote: '', sourceUri: '',
    origin: 'imported', originLabel: stImportOriginLabel(fields), providerId: '',
    providerRef: extras && Object.keys(extras).length ? JSON.stringify(extras) : '',
    bankId: 0, checks: { anchor: null, support: null, distractor: null, numeric: null },
    difficulty: '', hidden: 0, edited: 0,
    ...fields,
  };
  if (format === 'mc') {
    q.options = stImportOptions(record.options);
    const idx = stOptionIndex(q.answer, q.options);
    q.answer = Number.isInteger(idx) && idx >= 0 && idx < q.options.length ? String(idx) : '';
  }
  return q;
}

/** Split a Markdown question file into blocks on `---` lines and `#` headings. */
function stMarkdownBlocks(text) {
  const blocks = [];
  let cur = { label: '', lines: [] };
  for (const line of text.split('\n')) {
    if (/^-{3,}\s*$/.test(line)) { blocks.push(cur); cur = { label: '', lines: [] }; continue; }
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) { blocks.push(cur); cur = { label: h[1].trim(), lines: [] }; continue; }
    cur.lines.push(line);
  }
  blocks.push(cur);
  return blocks;
}

/** Key lines of one block: `Q:`, `**Question**`, `Answer:`, ... with multi-line values. */
function stMarkdownRecord(lines) {
  const record = {};
  let key = null;
  const keyLine = /^\s*(?:\*\*)?([A-Za-z]+)(?:\*\*)?\s*:\s*(.*)$/;
  const boldLine = /^\s*\*\*([A-Za-z]+)\*\*\s*:?\s*(.*)$/;
  for (const line of lines) {
    const m = keyLine.exec(line) || boldLine.exec(line);
    const name = m ? ST_IMPORT_KEYS[m[1].toLowerCase()] : null;
    if (name) {
      key = name;
      record[key] = (record[key] ? record[key] + '\n' : '') + m[2].trim();
      continue;
    }
    if (key) record[key] += '\n' + line;
  }
  for (const k of Object.keys(record)) record[k] = record[k].replace(/\n{3,}/g, '\n\n').trim();
  return record;
}

/** A delimited file: rows of fields, quotes honoured. */
function stSplitDelimited(text, delimiter) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') { inQuotes = true; continue; }
    if (ch === delimiter) { row.push(field); field = ''; continue; }
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** Known keys of a raw object, and the rest (unknown columns) as extras. */
function stSplitRecord(obj) {
  const record = {};
  const extras = {};
  for (const [rawKey, value] of Object.entries(obj || {})) {
    const name = ST_IMPORT_KEYS[String(rawKey).trim().toLowerCase()];
    if (name) record[name] = value;
    else if (value !== '' && value != null) extras[rawKey] = value;
  }
  return { record, extras };
}

/**
 * Parse a question file (.md, .csv, .tsv, .json) into questions (§7).
 * Every question is `essay` unless its kind says short, mc, numeric or
 * formula. Unknown columns are kept in providerRef as JSON. `skipped`
 * counts the entries with no question text.
 */
function stParseQuestionFile(text, ext) {
  const src = stCleanText(text);
  const kind = String(ext || '').replace(/^\./, '').toLowerCase();
  const questions = [];
  let skipped = 0;
  const add = (record, extras) => {
    const q = stImportedQuestion(record, extras);
    if (q) questions.push(q); else skipped++;
  };
  if (kind === 'json') {
    let parsed;
    try { parsed = JSON.parse(src); } catch { return { questions, skipped, error: 'Not valid JSON.' }; }
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.questions) ? parsed.questions : Array.isArray(parsed?.items) ? parsed.items : [];
    for (const item of list) {
      if (!item || typeof item !== 'object') { skipped++; continue; }
      const { record, extras } = stSplitRecord(item);
      add(record, extras);
    }
    return { questions, skipped };
  }
  if (kind === 'csv' || kind === 'tsv') {
    const delimiter = kind === 'tsv' ? '\t' : ',';
    const rows = stSplitDelimited(src, delimiter);
    if (!rows.length) return { questions, skipped };
    const header = rows[0].map((h) => h.trim());
    for (const row of rows.slice(1)) {
      const obj = {};
      header.forEach((h, i) => { if (h) obj[h] = (row[i] ?? '').trim(); });
      const { record, extras } = stSplitRecord(obj);
      add(record, extras);
    }
    return { questions, skipped };
  }
  // Markdown (and anything else): blocks of key lines.
  for (const block of stMarkdownBlocks(src)) {
    if (!block.lines.some((l) => l.trim())) continue;
    const record = stMarkdownRecord(block.lines);
    if (block.label && !record.label) record.label = block.label;
    if (!Object.keys(record).length) { skipped++; continue; }
    add(record, {});
  }
  return { questions, skipped };
}

// ── Import: examiner's reports ─────────────────────────────────────────────────

/** "QUESTION 5", "Question 5 (part b)": the word, any case. */
const ST_REPORT_QUESTION = /^\s*question\s*[#.:]?\s*(\d{1,3})\b\s*(.*)$/i;
/** A bare "Q5", "Q5(b)", "Q5 part b:", "Q5." with nothing else on the line (never "q1 = 2" or "Q4 losses"). */
const ST_REPORT_QUESTION_BARE = /^\s*q\s*(\d{1,3})\s*(?:\(?\s*(?:part\s*)?([a-h])\s*\)?)?\s*[:.]?\s*$/i;
const ST_REPORT_SAMPLE = /^(?:sample\s+(?:answers?|responses?|solutions?)|model\s+(?:answers?|solutions?))\b/i;
const ST_REPORT_COMMENTS = /^(?:examiner'?s'?\s+(?:report|comments?|notes?)|common\s+(?:errors?|mistakes?)|candidates?\b)/i;
const ST_REPORT_PART_WORD = /^\s*part\s*\(?([a-h])\)?\s*[:.)]?\s*(.*)$/i;
const ST_REPORT_PART_BARE = /^\s*\(?([a-h])\)\s*(?:(\d+(?:\.\d+)?)\s*(?:points?|pts?))?\s*$/i;
const ST_REPORT_PART_POINTS = /^\s*\(?([a-h])[.):]\s*(\d+(?:\.\d+)?)\s*(?:points?|pts?)\b/i;

/** Which part letter a line names, when it is a part marker and not prose. */
function stReportPartOf(line) {
  const s = line.trim();
  if (!s || s.length > 80) return '';
  let m = ST_REPORT_PART_WORD.exec(s);
  if (m) return m[2].length > 40 && !/^\d/.test(m[2]) ? '' : m[1].toLowerCase();
  m = ST_REPORT_PART_BARE.exec(s);
  if (m) return m[1].toLowerCase();
  m = ST_REPORT_PART_POINTS.exec(s);
  if (m) return m[1].toLowerCase();
  return '';
}

/** Is the line a short heading of this kind (not a sentence)? */
function stReportHeading(line, re) {
  const s = line.trim();
  if (!s || s.length > 60 || /[.!?]$/.test(s)) return false;
  return re.test(s);
}

function stReportText(lines) {
  return lines.map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Parse an examiner's report from its page texts: the exam and sitting from
 * the first pages, then one entry per QUESTION n heading (or per part when
 * the sample answers are split into parts). Each entry's sampleAnswer is
 * the text under the sample heading, commonErrors the text under the
 * examiner's comments, and page the page its heading is on.
 */
function stParseExaminerReport(pageTexts) {
  const pages = (Array.isArray(pageTexts) ? pageTexts : []).map((p) => stCleanText(p));
  const head = pages.slice(0, 2).join('\n');
  let exam = '';
  const em = /\bexam\s*[:#]?\s*(\d{1,2}[A-Za-z]?)\b/i.exec(head);
  if (em) exam = `${/\bCAS\b/.test(head) ? 'CAS ' : ''}Exam ${em[1].toUpperCase()}`;
  let sitting = '';
  const seasons = 'spring|fall|summer|winter|autumn';
  const sm = new RegExp(`\\b(${seasons})\\s*,?\\s*((?:19|20)\\d\\d)\\b`, 'i').exec(head)
    || new RegExp(`\\b((?:19|20)\\d\\d)\\s*,?\\s*(${seasons})\\b`, 'i').exec(head);
  if (sm) {
    const year = /^\d/.test(sm[1]) ? sm[1] : sm[2];
    const season = /^\d/.test(sm[1]) ? sm[2] : sm[1];
    sitting = `${year} ${season.charAt(0).toUpperCase()}${season.slice(1).toLowerCase()}`;
  }

  const lines = [];
  pages.forEach((p, i) => { for (const l of p.split('\n')) lines.push({ text: l, page: i + 1 }); });
  const starts = [];
  lines.forEach((l, i) => {
    const s = l.text.trim();
    if (s.length > 80) return;
    const bare = ST_REPORT_QUESTION_BARE.exec(s);
    if (bare) {
      starts.push({ at: i, number: Number(bare[1]), part: bare[2] ? bare[2].toLowerCase() : '', page: l.page });
      return;
    }
    const m = ST_REPORT_QUESTION.exec(s);
    if (!m) return;
    const rest = m[2].trim();
    if (rest && (/[.!?]$/.test(rest) || (rest.length > 30 && !/\bpart\b/i.test(rest)))) return;
    const pm = /(?:\bpart\s*)?\(?\b([a-h])\b\)?/i.exec(rest.replace(/\bpart\b/i, 'part '));
    starts.push({ at: i, number: Number(m[1]), part: pm ? pm[1].toLowerCase() : '', page: l.page });
  });

  const questions = [];
  starts.forEach((start, idx) => {
    const end = idx + 1 < starts.length ? starts[idx + 1].at : lines.length;
    const sample = new Map();
    const comments = new Map();
    const partPages = new Map();
    const order = [];
    let state = '';
    let part = '';
    const buffer = (map, key) => { if (!map.has(key)) map.set(key, []); return map.get(key); };
    for (let i = start.at + 1; i < end; i++) {
      const line = lines[i].text;
      if (stReportHeading(line, ST_REPORT_SAMPLE)) { state = 'sample'; part = ''; continue; }
      if (stReportHeading(line, ST_REPORT_COMMENTS)) { state = 'comments'; part = ''; continue; }
      if (!state) continue;
      const p = stReportPartOf(line);
      if (p) {
        part = p;
        if (!order.includes(p)) order.push(p);
        if (state === 'sample' && !partPages.has(p)) partPages.set(p, lines[i].page);
        continue;
      }
      buffer(state === 'sample' ? sample : comments, part).push(line);
    }
    const textOf = (map, key) => stReportText(map.get(key) || []);
    if (start.part || !order.length) {
      const all = (map) => stReportText([...map.values()].flat());
      questions.push({ number: start.number, part: start.part, sampleAnswer: all(sample), commonErrors: all(comments), page: start.page });
      return;
    }
    for (const p of order) {
      questions.push({
        number: start.number,
        part: p,
        sampleAnswer: textOf(sample, p),
        commonErrors: textOf(comments, p) || textOf(comments, ''),
        page: partPages.get(p) || start.page,
      });
    }
  });
  return { exam, sitting, questions };
}

// ── Matching a report to questions ─────────────────────────────────────────────

/** "CAS Exam 7", "Exam 7", "7" all key as "7"; '' stays ''. */
function stExamKey(s) {
  const v = String(s ?? '').trim();
  if (!v) return '';
  const m = /exam\s*[:#]?\s*(\d{1,2}[a-z]?)/i.exec(v);
  if (m) return m[1].toLowerCase();
  return v.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** "Fall 2019", "2019 Fall", "2019F" key as "2019 fall"; '' stays ''. */
function stSittingKey(s) {
  const v = String(s ?? '').trim();
  if (!v) return '';
  const year = /((?:19|20)\d\d)/.exec(v);
  const season = /(spring|fall|summer|winter|autumn)/i.exec(v);
  if (year && season) return `${year[1]} ${season[1].toLowerCase()}`;
  if (year) {
    const letter = /(?:19|20)\d\d\s*([sfSF])\b/.exec(v);
    if (letter) return `${year[1]} ${letter[1].toLowerCase() === 's' ? 'spring' : 'fall'}`;
    return year[1];
  }
  return v.toLowerCase();
}

/**
 * The import keys a question carries in its providerRef JSON (exam,
 * sitting, number, part, paper, source, and a provider's own `ref`), or {}
 * when providerRef is empty or a bare provider ref.
 */
function stQuestionMeta(q) {
  const ref = q ? q.providerRef : null;
  if (ref && typeof ref === 'object' && !Array.isArray(ref)) return ref;
  const s = String(ref ?? '').trim();
  if (!s.startsWith('{')) return {};
  try {
    const v = JSON.parse(s);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** The ref a provider knows the question by: `ref` in the providerRef JSON, else providerRef itself. */
function stProviderRefOf(q) {
  const meta = stQuestionMeta(q);
  if (meta.ref != null) return String(meta.ref);
  const s = String((q && q.providerRef) ?? '').trim();
  return s.startsWith('{') ? '' : s;
}

/** A question's exam, sitting, number and part keys: its own fields, then its providerRef JSON, then its origin label. */
function stQuestionKeys(q) {
  const meta = stQuestionMeta(q);
  const pick = (k) => {
    const own = q ? q[k] : undefined;
    return own != null && String(own).trim() !== '' ? own : meta[k];
  };
  const keys = {
    exam: stExamKey(pick('exam')),
    sitting: stSittingKey(pick('sitting')),
    number: Number(pick('number')) || 0,
    part: String(pick('part') ?? '').trim().toLowerCase(),
  };
  if ((!keys.number || !keys.exam || !keys.sitting) && q?.originLabel) {
    const fromLabel = { number: 0, part: '', exam: '', sitting: '' };
    for (const piece of String(q.originLabel).split(/\s*[·|]\s*/)) {
      const qm = /^q\s*(\d{1,3})\s*(?:\(([a-h])\))?$/i.exec(piece.trim());
      if (qm) { fromLabel.number = Number(qm[1]); fromLabel.part = qm[2] ? qm[2].toLowerCase() : ''; continue; }
      if (!fromLabel.exam && /exam/i.test(piece)) fromLabel.exam = stExamKey(piece);
      else if (!fromLabel.sitting && /(?:19|20)\d\d/.test(piece)) fromLabel.sitting = stSittingKey(piece);
    }
    if (!keys.number && fromLabel.number) { keys.number = fromLabel.number; if (!keys.part) keys.part = fromLabel.part; }
    if (!keys.exam) keys.exam = fromLabel.exam;
    if (!keys.sitting) keys.sitting = fromLabel.sitting;
  }
  return keys;
}

/**
 * Pair each report entry with the questions it is about. Exam, sitting and
 * number must agree, and the part too when both sides name one; an empty
 * exam or sitting on either side never matches (a Q5 of every sitting is
 * not this report's Q5).
 */
function stMatchReportToQuestions(report, questions) {
  const exam = stExamKey(report?.exam);
  const sitting = stSittingKey(report?.sitting);
  const out = [];
  if (!exam || !sitting) return out;
  const keyed = (questions || []).map((q) => ({ q, k: stQuestionKeys(q) }));
  for (const entry of report?.questions || []) {
    const number = Number(entry?.number) || 0;
    const part = String(entry?.part ?? '').trim().toLowerCase();
    if (!number) continue;
    for (const { q, k } of keyed) {
      if (!k.exam || !k.sitting) continue;
      if (k.exam !== exam || k.sitting !== sitting || k.number !== number) continue;
      if (part && k.part && k.part !== part) continue;
      out.push({ questionId: q.id, entry });
    }
  }
  return out;
}

// ── Materials and banks ────────────────────────────────────────────────────────

/** Metadata titles that name nothing: the writing tool's placeholders. */
const ST_GENERIC_TITLE = /^(?:untitled(?:\s+document)?|document\s*\d*|title|no\s+title|unknown|none|null|pdf|slide\s*\d*|presentation\s*\d*|word\s+document|microsoft\s+word|default)$/i;

/**
 * A material's label: the PDF's metadata title when it is a real one (a
 * writing tool's "Microsoft Word - " prefix and a file extension dropped;
 * "Untitled" and the like refused), else the file name without its
 * extension, underscores and runs of spaces as single spaces.
 */
function stMaterialLabelFor(fileName, metadataTitle) {
  const tidy = (t) => (/_/.test(t) && !/\s/.test(t) ? t.replace(/_+/g, ' ') : t).replace(/\s+/g, ' ').trim();
  let title = String(metadataTitle ?? '').replace(/\s+/g, ' ').trim()
    .replace(/^microsoft\s+(?:office\s+)?(?:word|powerpoint|excel)\s*-\s*/i, '')
    .replace(/\.(?:docx?|pptx?|xlsx?|pdf|tex|dvi|rtf|odt)$/i, '')
    .trim();
  title = tidy(title);
  if (title.length >= 3 && /\p{L}/u.test(title) && !ST_GENERIC_TITLE.test(title)) return title;
  const base = String(fileName ?? '').split(/[\\/]/).pop() || '';
  const name = base.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  return name || 'Document';
}

/**
 * Can the question be answered and marked? mc needs its options and an
 * answer index among them; numeric a number; short and essay an answer or
 * a rubric; formula and cloze an answer. A bank question with neither
 * answer nor rubric is left out of draws.
 */
function stQuestionAnswerable(q) {
  if (!q) return false;
  const answer = String(q.answer ?? '').trim();
  switch (q.format) {
    case 'mc': {
      const options = Array.isArray(q.options) ? q.options : [];
      const i = Number(answer);
      return options.length >= 2 && answer !== '' && Number.isInteger(i) && i >= 0 && i < options.length;
    }
    case 'numeric': return !!stParseNumber(q.numeric && q.numeric.expected != null ? q.numeric.expected : answer);
    case 'short':
    case 'essay': return !!answer || stNormalizeRubric(q.rubric).length > 0;
    default: return !!answer;
  }
}

/**
 * The 1-based line of a question file where `stem` starts: the first line
 * whose letters and digits hold the stem's opening (a Q: prefix, Markdown
 * marks and wrapping ignored), else 0.
 */
function stLineOfStem(text, stem) {
  const want = stSkeleton(stem).slice(0, 40);
  if (want.length < 8) return 0;
  const lines = String(text ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let joined = '';
    for (let j = i; j < lines.length && joined.length < want.length; j++) joined += stSkeleton(lines[j]);
    const own = stSkeleton(lines[i]);
    if (own && joined.includes(want) && joined.indexOf(want) < own.length) return i + 1;
  }
  return 0;
}

/** A short title for a bank question's own concept: its origin label, else the stem's first sentence, cut. */
function stBankConceptTitle(q) {
  const label = String((q && q.originLabel) || '').trim();
  if (label) return label;
  const stem = String((q && q.stem) || '').replace(/\s+/g, ' ').trim();
  const first = (/^(.{12,}?[.?!])(?:\s|$)/.exec(stem) || [null, stem])[1];
  const cut = first.length > 60 ? `${first.slice(0, 59).replace(/\s+\S*$/, '')}…` : first;
  return cut || 'Question';
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 12: A SUBJECT'S RECORD — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// A subject is a canvas page with three canvas databases under it: Units,
// Questions and a Work Log. They are the person's own tables and they are the
// record: Study reads the rows, asks them, and writes each result back to its
// row. This part is the arithmetic of that, with no database and no DOM: which
// column of a database he already has plays which role, what a result is in
// the words its column uses, a unit's numbers counted from the rows, the
// units a folder proposes. 27-subjects.js does the reading and the writing.

/** What Study needs of a Questions database, in the order the mapping step shows them. */
const ST_SUBJECT_ROLES = ['answer', 'unit', 'attempts', 'correct', 'lastResult', 'lastAnswered'];
/** A role's name: its label on the mapping step, and the column added for it. */
const ST_SUBJECT_ROLE_LABELS = { answer: 'Answer', unit: 'Unit', attempts: 'Attempts', correct: 'Correct', lastResult: 'Last Result', lastAnswered: 'Last Answered' };
/** The columns of Units that Study works out; the person reads them. */
const ST_SUBJECT_KEPT = ['Questions', 'Answered', 'Right Last Time', 'Last Worked'];

/**
 * The columns of a subject's three databases (the title column, "Name", is
 * always there). `unitsDb` is the Units database a Unit column points at.
 */
function stSubjectColumns(unitsDb) {
  const unit = { name: 'Unit', type: 'relation', config: { databaseId: String(unitsDb || ''), synced: false } };
  const kept = (name, type) => ({ name, type, config: { computedBy: true } });
  return {
    units: [
      { name: 'Order', type: 'number' },
      { name: 'Weight', type: 'number' },
      // His: other names a unit goes by in other tools, for Progress (14-progress-model.js). Study reads it and never writes it.
      { name: 'Also Called', type: 'text' },
      // His: the pages and files attached to the unit (15-unit-model.js). Study writes what he attaches and reads what he types.
      { name: 'Material', type: 'files' },
      kept('Questions', 'number'), kept('Answered', 'number'), kept('Right Last Time', 'number'), kept('Last Worked', 'date'),
    ],
    questions: [
      { name: 'Answer', type: 'text' },
      unit,
      { name: 'Kind', type: 'select', config: { options: ['Short', 'Essay'] } },
      { name: 'Source', type: 'url' },
      { name: 'Attempts', type: 'number' },
      { name: 'Correct', type: 'number' },
      { name: 'Last Result', type: 'select', config: { options: ['Right', 'Partly', 'Wrong'] } },
      { name: 'Last Answered', type: 'date' },
    ],
    log: [
      { name: 'Date', type: 'datetime' },
      { name: 'Minutes', type: 'number' },
      unit,
      { name: 'Tool', type: 'select', config: { options: ['Study'] } },
      { name: 'Kind', type: 'select', config: { options: ['Questions', 'Cards', 'Problems', 'Reading', 'Notes', 'Discussion'] } },
      { name: 'Items', type: 'number' },
      { name: 'Right', type: 'number' },
      { name: 'Confirmed', type: 'checkbox' },
      { name: 'Origin', type: 'select', config: { options: ['App', 'Manual', 'Import'] } },
    ],
  };
}

/** The column a role adds when the database has none for it. */
function stSubjectRoleColumn(role, unitsDb) {
  const name = ST_SUBJECT_ROLE_LABELS[role];
  return stSubjectColumns(unitsDb).questions.find((c) => c.name === name) || null;
}

const stSubjectFold = (s) => String(s ?? '').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/** What a column's name must look like for each role, best first, and the types it may have. */
const ST_SUBJECT_GUESS = {
  answer: { types: ['text'], names: [/^(the )?(model|reference|correct|ideal|sample|full|right) answers?$/, /^answers?$/, /answer/, /^solutions?$/, /solution|response|explanation/] },
  unit: { types: ['select', 'status', 'text', 'relation', 'tags'], names: [/^units?$/, /^(paper|chapter|topic|reading|module|lesson|section|part|week)s?$/, /unit|paper|chapter|topic|reading|module|lesson/, /^(category|subject|area)$/] },
  attempts: { types: ['number'], names: [/^(times )?attempt(s|ed)?$/, /attempt/, /^(tries|times (asked|seen|answered|tried))$/, /tries|asked|seen/] },
  correct: { types: ['number'], names: [/^(times )?(correct|right)$/, /correct|right/, /^(wins|hits|score)$/] },
  lastResult: { types: ['select', 'status', 'checkbox', 'text'], names: [/^last (result|outcome|grade|mark|verdict)$/, /^(result|outcome|verdict)$/, /result|outcome/, /^(got it|correct|right|passed|known)\??$/] },
  lastAnswered: { types: ['date', 'datetime'], names: [/^last (answered|attempt(ed)?|asked|studied|seen|reviewed|worked|practi[cs]ed|tried)( on| at)?$/, /^(answered|reviewed|studied|attempted)( on| at)?$/, /last|answered|reviewed|studied/] },
};

/**
 * Which column of a database plays each role, guessed from the columns'
 * names and types: { answer, unit, attempts, correct, lastResult,
 * lastAnswered }, each a column's name or '' (nothing fits: a column is
 * added). A column is used once; the title column is the question itself.
 */
function stSubjectGuessMapping(columns) {
  const cols = (Array.isArray(columns) ? columns : []).filter((c) => c && c.type !== 'title' && c.name);
  const used = new Set();
  const out = {};
  for (const role of ST_SUBJECT_ROLES) {
    const rule = ST_SUBJECT_GUESS[role];
    let hit = null;
    for (const re of rule.names) {
      hit = cols.find((c) => !used.has(c.name) && rule.types.includes(c.type) && re.test(stSubjectFold(c.name)));
      if (hit) break;
    }
    out[role] = hit ? hit.name : '';
    if (hit) used.add(hit.name);
  }
  return out;
}

const ST_SUBJECT_WORDS = {
  right: ['right', 'correct', 'yes', 'pass', 'passed', 'true', 'got it', 'good', 'known', 'done'],
  partly: ['partly', 'partial', 'partially', 'half', 'almost', 'close', 'part right'],
  wrong: ['wrong', 'incorrect', 'no', 'fail', 'failed', 'false', 'miss', 'missed', 'bad', 'unknown', 'not yet'],
};

/** An option of a select meaning `result`, in the database's own word; '' when it has none. */
function stSubjectOptionFor(column, result) {
  const raw = column && column.config && Array.isArray(column.config.options) ? column.config.options : [];
  const options = raw.map((o) => String(o && typeof o === 'object' ? (o.value ?? o.name ?? '') : o)).filter(Boolean);
  const words = ST_SUBJECT_WORDS[result] || [];
  for (const w of words) {
    const hit = options.find((o) => stSubjectFold(o) === w);
    if (hit) return hit;
  }
  return '';
}

/**
 * A result ('right' | 'partly' | 'wrong') as the value its column takes: a
 * checkbox is checked when right; a select that already has words meaning
 * right and wrong gets those (partly, with no word of its own there, is
 * not right); anything else gets Right, Partly, Wrong.
 */
function stSubjectResultCell(column, result) {
  const type = column ? column.type : '';
  if (type === 'checkbox') return result === 'right';
  if (type === 'number') return result === 'right' ? 1 : 0;
  const plain = result === 'right' ? 'Right' : result === 'partly' ? 'Partly' : 'Wrong';
  if (type === 'select' || type === 'status') {
    const own = stSubjectOptionFor(column, result);
    if (own) return own;
    // His words for right and wrong, and none for partly: partly is his word for wrong.
    if (result === 'partly' && stSubjectOptionFor(column, 'right') && stSubjectOptionFor(column, 'wrong') && stSubjectOptionFor(column, 'right') !== 'Right') return stSubjectOptionFor(column, 'wrong');
  }
  return plain;
}

/** Does a stored Last Result mean the question was right last time? */
function stSubjectMeansRight(value) {
  if (value === true || value === 1) return true;
  if (typeof value !== 'string') return false;
  return ST_SUBJECT_WORDS.right.includes(stSubjectFold(value));
}

/** A session item's final verdict as a result, '' while it has none (pending, a Test answer not marked yet, skipped). */
function stSubjectResultOfItem(item) {
  const status = item ? item.status : '';
  if (status === 'right') return 'right';
  if (status !== 'wrong') return '';
  const v = item.verdict;
  return v && !v.overruled && Number(v.rating) === 2 ? 'partly' : 'wrong';
}

/**
 * The units a cell names: the text or the option itself, each tag, or the
 * titles of the Units rows a relation points at (`titleById`, by row page id).
 * With `relation` (the unit column is a relation) an id that names no row
 * (the row was deleted) names no unit, instead of becoming one called by its id.
 */
function stSubjectUnitNames(value, titleById, relation = false) {
  const list = Array.isArray(value) ? value : (value === null || value === undefined || value === '' ? [] : [value]);
  const out = [];
  for (const v of list) {
    const id = v && typeof v === 'object' ? String(v.id ?? v.pageId ?? '') : String(v);
    const known = !!titleById && titleById.has(id);
    if (relation && !known) continue;
    let name = known ? titleById.get(id) : (v && typeof v === 'object' ? (v.title ?? v.name ?? v.value ?? '') : v);
    name = String(name ?? '').replace(/\s+/g, ' ').trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

const stSubjectNum = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const stSubjectSameName = (a, b) => stSubjectFold(a) === stSubjectFold(b);

/**
 * A subject's numbers, counted from its Questions rows as they are now:
 * { total, answered, units: [{ name, total, answered, right, lastWorked }] }
 * with the units in the order the rows first name them. Answered is
 * Attempts over zero; right is what the Last Result means; last worked is
 * the latest Last Answered. A row naming no unit counts in the totals only.
 */
function stSubjectCounts(rows, mapping, titleById, relation = false) {
  const m = mapping || {};
  const units = [];
  let total = 0, answered = 0;
  for (const row of rows || []) {
    if (!row) continue;
    const v = row.values || {};
    const isAnswered = stSubjectNum(v[m.attempts]) > 0;
    const isRight = stSubjectMeansRight(v[m.lastResult]);
    const when = typeof v[m.lastAnswered] === 'string' ? v[m.lastAnswered].slice(0, 10) : '';
    total += 1;
    if (isAnswered) answered += 1;
    for (const name of stSubjectUnitNames(v[m.unit], titleById, relation)) {
      let u = units.find((x) => stSubjectSameName(x.name, name));
      if (!u) { u = { name, total: 0, answered: 0, right: 0, lastWorked: '' }; units.push(u); }
      u.total += 1;
      if (isAnswered) u.answered += 1;
      if (isRight) u.right += 1;
      if (when > u.lastWorked) u.lastWorked = when;
    }
  }
  return { total, answered, units };
}

/**
 * What Study must write into Units so its kept columns say what `counts`
 * says: [{ pageId, values }] for the rows that differ, naming only the cells
 * that differ and only columns the database has (`columnNames`).
 */
function stSubjectUnitChanges(unitRows, counts, columnNames) {
  const has = (name) => (columnNames || []).some((c) => stSubjectSameName(c, name));
  const out = [];
  for (const row of unitRows || []) {
    const c = ((counts && counts.units) || []).find((u) => stSubjectSameName(u.name, row.title)) || { total: 0, answered: 0, right: 0, lastWorked: '' };
    const want = { Questions: c.total, Answered: c.answered, 'Right Last Time': c.right, 'Last Worked': c.lastWorked };
    const values = {};
    for (const [name, value] of Object.entries(want)) {
      if (!has(name)) continue;
      const now = (row.values || {})[name];
      if (name === 'Last Worked') {
        const have = typeof now === 'string' ? now.slice(0, 10) : '';
        // A unit never worked keeps an empty cell; a date is never taken away by a count.
        if (value && have !== value) values[name] = value;
      } else if (now === undefined || now === null || now === '' || Number(now) !== value) values[name] = value;
    }
    if (Object.keys(values).length) out.push({ pageId: row.pageId, values });
  }
  return out;
}

/** A cell as the text of a question or an answer. */
function stSubjectText(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(stSubjectText).filter(Boolean).join(', ');
  if (typeof value === 'object') return String(value.title ?? value.name ?? value.value ?? '');
  return String(value);
}

/**
 * The Questions rows as question-provider items, one per row with a title:
 * { ref: the row's page id, question, answer, unit, kind }. The kind is the
 * row's Kind when it says Essay, else short.
 */
function stSubjectItems(rows, mapping, titleById, relation = false) {
  const m = mapping || {};
  const out = [];
  for (const row of rows || []) {
    const question = String((row && row.title) || '').trim();
    if (!row || !row.pageId || !question) continue;
    const v = row.values || {};
    out.push({
      ref: String(row.pageId),
      question,
      answer: stSubjectText(v[m.answer]).trim(),
      unit: stSubjectUnitNames(v[m.unit], titleById, relation)[0] || '',
      kind: /essay|long/i.test(stSubjectText(v.Kind)) ? 'essay' : 'short',
    });
  }
  return out;
}

/** File endings a unit is proposed from. */
const ST_SUBJECT_SOURCE_EXTS = ['pdf', 'md', 'markdown', 'txt'];

/**
 * The units a sources folder proposes, from its listing ([{ name, type }],
 * type 2 a folder): one per subfolder when it has any, else one per .pdf,
 * .md, .markdown or .txt file (named without the ending, once), in name
 * order with numbers read as numbers. Dot names are left out.
 */
function stSubjectUnitsFromListing(entries) {
  return stSubjectUnitsFromFolder(entries, []).map((u) => u.name);
}

/**
 * The units New Subject makes from a sources folder and the units its
 * question bank already names (`bankUnits`, in the bank's order): one unit
 * per paper, not two. With subfolders, one per subfolder as the listing
 * proposes. Else every bank unit, then one per source file that belongs to
 * none of them: a file whose name (without its ending) is a bank unit's
 * name, or holds it as whole words (stUnitHolds; the longest such name when
 * it holds several), joins that unit. Returns [{ name, bank, files: the file
 * names that are its material, also: the joined files' names without their
 * endings, for Also Called }].
 */
function stSubjectUnitsFromFolder(entries, bankUnits = []) {
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e && e.name && !String(e.name).startsWith('.'));
  const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  const folders = list.filter((e) => e.type === 2).map((e) => String(e.name));
  if (folders.length) return folders.sort(byName).map((name) => ({ name, bank: false, files: [], also: [] }));
  const bank = [];
  for (const n of bankUnits || []) {
    const name = String(n ?? '').trim();
    if (name && !bank.some((u) => stSubjectSameName(u.name, name))) bank.push({ name, bank: true, files: [], also: [] });
  }
  const own = [];
  for (const e of list) {
    const file = String(e.name);
    const m = /^(.+)\.([^.]+)$/.exec(file);
    if (!m || !ST_SUBJECT_SOURCE_EXTS.includes(m[2].toLowerCase())) continue;
    const stem = m[1].trim();
    const same = bank.find((u) => stSubjectSameName(u.name, stem));
    const holder = same || bank.filter((u) => stUnitHolds(stem, u.name)).sort((a, b) => stUnitWords(b.name).length - stUnitWords(a.name).length || b.name.length - a.name.length)[0];
    if (holder) {
      holder.files.push(file);
      // Its name is another name the unit goes by. A comma would split it into two names, so it is written without.
      const also = stem.replace(/\s*[,;\n]+\s*/g, ' ').trim();
      if (!same && also && !holder.also.some((a) => stSubjectSameName(a, also))) holder.also.push(also);
      continue;
    }
    let unit = own.find((u) => stSubjectSameName(u.name, stem));
    if (!unit) { unit = { name: stem, bank: false, files: [], also: [] }; own.push(unit); }
    unit.files.push(file);
  }
  return [...bank, ...own.sort((a, b) => byName(a.name, b.name))];
}

const stSubjectPad = (n) => String(n).padStart(2, '0');
/** A moment as the date in his own day: "YYYY-MM-DD". */
function stSubjectLocalDate(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${stSubjectPad(d.getMonth() + 1)}-${stSubjectPad(d.getDate())}`;
}
/** A moment as a canvas datetime: "YYYY-MM-DDTHH:mm", local. */
function stSubjectLocalDateTime(ts) {
  const d = new Date(ts);
  return `${stSubjectLocalDate(ts)}T${stSubjectPad(d.getHours())}:${stSubjectPad(d.getMinutes())}`;
}

/** A session's own time as Work Log minutes: rounded up, at least one. */
function stSubjectMinutes(seconds) {
  return Math.max(1, Math.ceil((Number(seconds) || 0) / 60));
}

/**
 * A session's Work Log row: { title, values }, or null while nothing is
 * answered. Items counts every answer given (a Test answer waiting to be
 * marked too); Right the ones right. `unitRowIds` are the Units rows worked.
 */
function stSubjectLogValues(session, items, unitRowIds) {
  const given = (items || []).filter((i) => i && (i.status === 'right' || i.status === 'wrong' || i.status === 'answered'));
  if (!given.length) return null;
  return {
    title: String((session && session.name) || 'Study'),
    values: {
      Date: stSubjectLocalDateTime(Number(session && session.startedAt) || 0),
      Minutes: stSubjectMinutes(session && session.seconds),
      Unit: (unitRowIds || []).slice(),
      Tool: 'Study',
      Kind: 'Questions',
      Items: given.length,
      Right: given.filter((i) => i.status === 'right').length,
      Confirmed: true,
      Origin: 'App',
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 13: A PLAN — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// A plan is one stretch of time over a subject, ending at an exam. Its rules
// are rows he reads and edits in three canvas databases (Plan, Week, Phases);
// its days are worked out from them into a fourth (Days). This part is the
// arithmetic of that, with no database, no DOM and no clock: the dates, a
// day's hours summed from the Week blocks per account and per plan, its Type
// and Phase from the spans, Planned and Running, the totals and the goal, the
// hours per day, each phase's hours and whether its work fits, the rules that
// contradict each other, and which Days rows to add, change or leave alone
// (a day he changed is kept). 29-plans.js reads and writes; 64-plan-view.js
// draws.
//
// Dates are local calendar dates as 'YYYY-MM-DD' strings. They are counted
// as whole days from a fixed day with integer arithmetic, never through
// Date, so nothing here depends on the machine's time zone.

const ST_PLAN_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ST_PLAN_WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ST_PLAN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The three plans, least first. */
const ST_PLAN_PLANS = ['Floor', 'Standard', 'Stretch'];
const ST_PLAN_KINDS = ['Study', 'Rest', 'Catch-up', 'Holiday'];
const ST_PLAN_ACCOUNTS = ['Personal', 'Work'];
/** What a phase's dates can follow: the whole plan (its start to the day before the exam), or the exam (its length kept, ending the day before it). */
const ST_PLAN_FOLLOWS = ['Whole plan', 'Before exam'];
/** The Days cells that the rules give, and that make a day his when he changes one. */
const ST_PLAN_RULE_CELLS = ['Type', 'Phase', 'Work', 'Floor', 'Standard', 'Stretch'];

/**
 * The words that say what the plan's terms are, one line each, shown where
 * the term is used: in the New Plan sheet and in the plan's tab.
 */
const ST_PLAN_WORDS = {
  accounts: [
    'Personal hours are the hours you study in your own time.',
    'Work hours are the hours your job gives you to study.',
  ],
  plans: [
    'Floor is the least you mean to do, the plan for a bad week.',
    'Standard is the plan you expect to keep.',
    'Stretch is the most you could do, the plan for a good week.',
  ],
  once: 'The hours less and the hours more fill the Floor and Stretch columns of Week once, at Create. After that the three columns are independent: change any of them in Week.',
  kinds: [
    'Rest: a day in a Rest phase has no hours.',
    'Catch-up: a day in a Catch-up phase keeps its hours, and is marked for work that fell behind.',
    'Holiday: a day in a Holiday phase has no hours.',
  ],
};

// ── Dates ───────────────────────────────────────────────────────────────────

/** Whole days from 1970-01-01 to a civil date (proleptic Gregorian). */
function stPlanDayNumber(iso) {
  let y = Number(iso.slice(0, 4)); const m = Number(iso.slice(5, 7)); const d = Number(iso.slice(8, 10));
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** The civil date of a day number. */
function stPlanDateOfNumber(n) {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  const p = (v, w) => String(v).padStart(w, '0');
  return `${p(y, 4)}-${p(m, 2)}-${p(d, 2)}`;
}

/** A real calendar date as 'YYYY-MM-DD' (a date-time keeps its date), else ''. */
function stPlanDateOf(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof value === 'string' ? value.trim() : '');
  if (!m) return '';
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  return stPlanDateOfNumber(stPlanDayNumber(iso)) === iso ? iso : '';
}

const stPlanAddDays = (iso, n) => stPlanDateOfNumber(stPlanDayNumber(iso) + n);
const stPlanDaysBetween = (a, b) => stPlanDayNumber(b) - stPlanDayNumber(a);
/** 0 for Monday to 6 for Sunday. */
const stPlanWeekdayIndex = (iso) => (((stPlanDayNumber(iso) + 3) % 7) + 7) % 7;
const stPlanWeekday = (iso) => ST_PLAN_WEEKDAYS[stPlanWeekdayIndex(iso)];

/** A date in words: "Mon, Jan 4", with `year` "Mon, Jan 4, 2027", with `long` "Monday, January 4, 2027". */
function stPlanDateWords(iso, { year = false, weekday = true, long = false } = {}) {
  if (!stPlanDateOf(iso)) return '';
  const m = Number(iso.slice(5, 7)) - 1; const d = Number(iso.slice(8, 10));
  const month = long ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m] : ST_PLAN_MONTHS[m];
  const day = long ? ST_PLAN_WEEKDAY_NAMES[stPlanWeekdayIndex(iso)] : stPlanWeekday(iso);
  return `${weekday ? `${day}, ` : ''}${month} ${d}${year ? `, ${iso.slice(0, 4)}` : ''}`;
}

/** Two dates as a span in words: "Jan 4 – Jan 31", the year on the end when it is not the same. */
function stPlanSpanWords(a, b) {
  if (!a || !b) return a ? stPlanDateWords(a, { weekday: false }) : b ? stPlanDateWords(b, { weekday: false }) : '';
  const year = a.slice(0, 4) !== b.slice(0, 4);
  return a === b ? stPlanDateWords(a, { weekday: false }) : `${stPlanDateWords(a, { weekday: false, year })} – ${stPlanDateWords(b, { weekday: false, year })}`;
}

// ── Numbers ─────────────────────────────────────────────────────────────────

/** A cell as hours: a number, '' and nothing as 0, never below 0. Two decimals. */
function stPlanHours(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : 0;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}
const stPlanRound = (n) => Math.round(n * 100) / 100;
/** Hours as they are read: "3", "2.5", "71.7". */
const stPlanH = (n) => String(Math.round(n * 10) / 10);
/** A day's Done as it is read: hours ("1.6"), under a tenth of an hour in minutes ("2 min", never "0" when there was work), "0" for none. */
function stPlanDoneWords(hours) {
  const h = Number(hours) || 0;
  if (!(h > 0)) return '0';
  const minutes = Math.round(h * 60);
  return minutes < 6 ? `${Math.max(1, minutes)} min` : stPlanH(h);
}

// ── The rules, read from the rows ───────────────────────────────────────────

const stPlanFold = (s) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');

/** A cell's value by column name, whatever the case. */
function stPlanCell(values, name) {
  const v = values || {};
  if (name in v) return v[name];
  const key = Object.keys(v).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : v[key];
}

/** The weekdays a Days cell names ("Mon", "monday", tags or "Mon, Thu"), in week order, once each. */
function stPlanWeekdaysOf(value) {
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,;\s]+/) : [];
  const out = new Set();
  for (const p of parts) {
    const k = stPlanFold(p).slice(0, 3);
    const i = ST_PLAN_WEEKDAYS.findIndex((d) => d.toLowerCase() === k);
    if (i >= 0) out.add(i);
  }
  return [...out].sort((a, b) => a - b).map((i) => ST_PLAN_WEEKDAYS[i]);
}

/** One of `words` as it is spelled there, matched without case or punctuation; '' when none. */
function stPlanWordOf(value, words) {
  const k = stPlanFold(Array.isArray(value) ? value[0] : value);
  return words.find((w) => stPlanFold(w) === k) || '';
}

/**
 * The rules of a plan from its rows: `plan` the Plan row's values, `week`
 * and `phases` rows as the door gives them ({ pageId, title, values }).
 */
function stPlanRules({ plan, week, phases }) {
  const p = plan || {};
  return {
    start: stPlanDateOf(stPlanCell(p, 'Start Date')),
    exam: stPlanDateOf(stPlanCell(p, 'Exam Date')),
    goal: stPlanHours(stPlanCell(p, 'Hours Goal')),
    following: stPlanWordOf(stPlanCell(p, 'Following'), ST_PLAN_PLANS) || 'Standard',
    week: (week || []).map((r) => {
      const v = r.values || {};
      return {
        id: r.pageId, name: String(r.title || '').trim(),
        days: stPlanWeekdaysOf(stPlanCell(v, 'Days')),
        account: stPlanWordOf(stPlanCell(v, 'Account'), ST_PLAN_ACCOUNTS) || 'Personal',
        from: stPlanDateOf(stPlanCell(v, 'From')), until: stPlanDateOf(stPlanCell(v, 'Until')),
        floor: stPlanHours(stPlanCell(v, 'Floor')), standard: stPlanHours(stPlanCell(v, 'Standard')), stretch: stPlanHours(stPlanCell(v, 'Stretch')),
      };
    }),
    phases: (phases || []).map((r, order) => {
      const v = r.values || {};
      const items = stPlanHours(stPlanCell(v, 'Items')); const minutes = stPlanHours(stPlanCell(v, 'Minutes per Item'));
      return {
        id: r.pageId, name: String(r.title || '').trim(), order,
        kind: stPlanWordOf(stPlanCell(v, 'Kind'), ST_PLAN_KINDS),
        start: stPlanDateOf(stPlanCell(v, 'Start')), end: stPlanDateOf(stPlanCell(v, 'End')),
        follows: stPlanWordOf(stPlanCell(v, 'Follows'), ST_PLAN_FOLLOWS),
        items, minutes,
      };
    }),
  };
}

/** A span that counts: both dates, the end not before the start. */
const stPlanSpanValid = (s) => !!(s.start && s.end && s.start <= s.end);
const stPlanInSpan = (d, s) => s.start <= d && d <= s.end;
const stPlanByStart = (a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.order - b.order);

// ── The days ────────────────────────────────────────────────────────────────

/** Is there a stretch to plan: both dates, the exam after the start? */
const stPlanHasStretch = (rules) => !!(rules.start && rules.exam && rules.start < rules.exam);

// ── A phase that follows the exam ───────────────────────────────────────────

/**
 * The dates of the phases that follow. A phase with Follows "Whole plan" runs
 * from the plan's start to the day before the exam; one with "Before exam"
 * keeps its length and ends the day before the exam. `seen` is what Study
 * last left in each following row (phase id → { follows, start, end }, with
 * `prev` the dates before a write that may not have landed): a row that
 * followed already and whose dates are neither is one he edited by hand. Its
 * Follows is cleared and the phase is his, dated, from then on.
 *
 * Returns { rules (the phases as they will be), updates: [{ pageId, values }]
 * for the Phases rows that differ, seen (the next record) }. Nothing moves
 * while the plan's dates make no stretch, and a "Before exam" phase without
 * two dates in order has no length to keep.
 */
function stPlanFollow(rules, seen = {}) {
  const prior = seen || {};
  const next = {};
  const updates = [];
  const can = stPlanHasStretch(rules);
  const last = can ? stPlanAddDays(rules.exam, -1) : '';
  const phases = rules.phases.map((s) => {
    if (!s.follows) return s;
    const was = prior[s.id] && prior[s.id].follows === s.follows ? prior[s.id] : null;
    const same = (r) => !!r && r.start === s.start && r.end === s.end;
    if (was && !same(was) && !same(was.prev)) {
      updates.push({ pageId: s.id, values: { Follows: null } });
      return { ...s, follows: '' };
    }
    if (!can || (s.follows === 'Before exam' && !stPlanSpanValid(s))) {
      if (was) next[s.id] = was;
      return s;
    }
    const start = s.follows === 'Whole plan' ? rules.start : stPlanAddDays(last, -stPlanDaysBetween(s.start, s.end));
    if (start === s.start && last === s.end) { next[s.id] = { follows: s.follows, start, end: last }; return s; }
    updates.push({ pageId: s.id, values: { Start: start, End: last } });
    next[s.id] = { follows: s.follows, start, end: last, prev: { start: s.start, end: s.end } };
    return { ...s, start, end: last };
  });
  return { rules: { ...rules, phases }, updates, seen: next };
}

/** The record of following rows once their writes have landed: no `prev`. */
function stPlanFollowSettled(seen) {
  return Object.fromEntries(Object.entries(seen || {}).map(([id, r]) => [id, { follows: r.follows, start: r.start, end: r.end }]));
}

/**
 * Every day from the start to the day before the exam, worked out from the
 * rules: { date, type, phase, work, floor, standard, stretch, planned,
 * running, per: { Floor, Standard, Stretch } (work and personal in each
 * plan), kept, frozen }. `kept` is date → the cells of a day he changed ({
 * type, phase, work, floor, standard, stretch }): those stand as he left
 * them, and Planned and Running follow them. An entry with `frozen` is a day
 * gone by: it stands as it was written the same way, but it is not his edit
 * (`kept` false, `frozen` true).
 */
function stPlanDays(rules, kept = new Map()) {
  if (!stPlanHasStretch(rules)) return [];
  const spans = rules.phases.filter(stPlanSpanValid);
  const study = spans.filter((s) => s.kind === 'Study').sort(stPlanByStart);
  const blocks = rules.week.filter((w) => w.days.length && (!w.from || !w.until || w.from <= w.until));
  const plan = rules.following.toLowerCase();
  const out = [];
  let running = 0;
  const last = stPlanDayNumber(rules.exam);
  for (let n = stPlanDayNumber(rules.start); n < last; n++) {
    const date = stPlanDateOfNumber(n);
    const wd = stPlanWeekday(date);
    const work = { floor: 0, standard: 0, stretch: 0 };
    const own = { floor: 0, standard: 0, stretch: 0 };
    for (const w of blocks) {
      if (!w.days.includes(wd) || (w.from && date < w.from) || (w.until && date > w.until)) continue;
      const into = w.account === 'Work' ? work : own;
      into.floor += w.floor; into.standard += w.standard; into.stretch += w.stretch;
    }
    const off = spans.find((s) => (s.kind === 'Rest' || s.kind === 'Holiday') && stPlanInSpan(date, s));
    if (off) for (const k of ['floor', 'standard', 'stretch']) { work[k] = 0; own[k] = 0; }
    const catchUp = !off && spans.some((s) => s.kind === 'Catch-up' && stPlanInSpan(date, s));
    const phase = (study.find((s) => stPlanInSpan(date, s)) || { name: '' }).name;
    let day;
    const his = kept.get(date);
    if (his) {
      const w = stPlanHours(his.work);
      const o = { floor: stPlanHours(his.floor), standard: stPlanHours(his.standard), stretch: stPlanHours(his.stretch) };
      day = { date, type: stPlanWordOf(his.type, ST_PLAN_KINDS) || '', phase: String(his.phase ?? ''), work: w, ...o, per: { Floor: stPlanRound(w + o.floor), Standard: stPlanRound(w + o.standard), Stretch: stPlanRound(w + o.stretch) }, kept: !his.frozen, frozen: !!his.frozen };
    } else {
      const per = { Floor: stPlanRound(work.floor + own.floor), Standard: stPlanRound(work.standard + own.standard), Stretch: stPlanRound(work.stretch + own.stretch) };
      const type = off ? off.kind : catchUp ? 'Catch-up' : per[rules.following] > 0 ? 'Study' : 'Rest';
      day = { date, type, phase, work: stPlanRound(work[plan]), floor: stPlanRound(own.floor), standard: stPlanRound(own.standard), stretch: stPlanRound(own.stretch), per, kept: false, frozen: false };
    }
    day.planned = day.per[rules.following];
    running = stPlanRound(running + day.planned);
    day.running = running;
    out.push(day);
  }
  return out;
}

/** Each plan's total hours over the days. */
function stPlanTotals(days) {
  const out = { Floor: 0, Standard: 0, Stretch: 0 };
  for (const d of days) for (const p of ST_PLAN_PLANS) out[p] = stPlanRound(out[p] + d.per[p]);
  return out;
}

/** A plan's total against the goal: { word: 'under' | 'over' | 'on', by }; null with no goal. */
function stPlanGoalOf(total, goal) {
  if (!(goal > 0)) return null;
  const by = stPlanRound(Math.abs(goal - total));
  return { word: by === 0 ? 'on' : total < goal ? 'under' : 'over', by };
}

/** "14 under 500", "57 over 500", "on 500". */
function stPlanGoalWords(total, goal) {
  const g = stPlanGoalOf(total, goal);
  return !g ? '' : g.word === 'on' ? `on ${stPlanH(goal)}` : `${stPlanH(g.by)} ${g.word} ${stPlanH(goal)}`;
}

/** Hours per day for the plan he follows: [{ hours, days }] by hours, least first. */
function stPlanHoursPerDay(days) {
  const by = new Map();
  for (const d of days) by.set(d.planned, (by.get(d.planned) || 0) + 1);
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([hours, n]) => ({ hours, days: n }));
}

/**
 * The phases in date order, each with its days in the plan and its hours
 * in every plan, and for a study phase with Items and Minutes per Item
 * what that work needs (`fit`: { needs, short: plans whose hours are less }).
 * A phase without valid dates comes last, with nothing counted.
 */
/** How many items the record must hold before its pace is said: fewer is one sitting, not a pace. */
const ST_PLAN_PACE_MIN_ITEMS = 5;

/**
 * His measured pace from the Work Log's rows: minutes per item, over the rows
 * that hold both Minutes and Items, for every Kind (by its name, lower case)
 * and over all of them. A pace is given once the record holds enough items.
 * Returns { all: { per, items, minutes } | null, kinds: { [kind]: { per, items, minutes } } }.
 */
function stPlanPace(logRows) {
  const sums = new Map();
  let items = 0; let minutes = 0;
  for (const r of logRows || []) {
    const v = r.values || {};
    const m = stPlanHours(stPlanCell(v, 'Minutes'));
    const n = stPlanHours(stPlanCell(v, 'Items'));
    if (!(m > 0) || !(n > 0)) continue;
    const kind = String(stPlanCell(v, 'Kind') ?? '').trim().toLowerCase();
    items += n; minutes += m;
    if (kind) { const s = sums.get(kind) || { items: 0, minutes: 0 }; s.items += n; s.minutes += m; sums.set(kind, s); }
  }
  const pace = (s) => (s.items >= ST_PLAN_PACE_MIN_ITEMS ? { per: stPlanRound(s.minutes / s.items), items: s.items, minutes: stPlanRound(s.minutes) } : null);
  const kinds = {};
  for (const [k, s] of sums) { const p = pace(s); if (p) kinds[k] = p; }
  return { all: pace({ items, minutes }), kinds };
}

function stPlanPhases(rules, days, pace = null) {
  return rules.phases.slice().sort((a, b) => {
    const av = stPlanSpanValid(a); const bv = stPlanSpanValid(b);
    return av !== bv ? (av ? -1 : 1) : av ? stPlanByStart(a, b) : a.order - b.order;
  }).map((s) => {
    const valid = stPlanSpanValid(s);
    const inside = valid ? days.filter((d) => stPlanInSpan(d.date, s)) : [];
    const per = { Floor: 0, Standard: 0, Stretch: 0 };
    for (const d of inside) for (const p of ST_PLAN_PLANS) per[p] = stPlanRound(per[p] + d.per[p]);
    // The work a phase holds: his own minutes per item where he gave them, else his measured pace.
    const measured = s.kind === 'Study' && s.items > 0 && pace && pace.all ? { per: pace.all.per, items: pace.all.items, needs: stPlanRound((s.items * pace.all.per) / 60) } : null;
    const needs = s.kind === 'Study' && s.items > 0 && s.minutes > 0 ? stPlanRound((s.items * s.minutes) / 60) : measured ? measured.needs : 0;
    if (measured) measured.short = ST_PLAN_PLANS.filter((p) => measured.needs > per[p] + 1e-9);
    return {
      id: s.id, name: s.name, kind: s.kind, start: s.start, end: s.end, follows: s.follows || '', valid, days: inside.length, per, hours: per[rules.following],
      fit: needs ? { needs, short: ST_PLAN_PLANS.filter((p) => needs > per[p] + 1e-9), given: s.minutes > 0, measured } : null,
    };
  });
}

/** The measured pace beside a phase's fit: "At your pace (7.5 min an item, over 120 items) it needs 105 h, has 72 h." */
function stPlanPaceWords(measured, has) {
  if (!measured) return '';
  const said = `At your pace (${stPlanH(measured.per)} min an item, over ${measured.items} items)`;
  return measured.needs > has + 1e-9 ? `${said} it needs ${stPlanH(measured.needs)} h, has ${stPlanH(has)} h.` : `${said} it fits: ${stPlanH(measured.needs)} h of work in ${stPlanH(has)} h.`;
}

/** "needs 84 h, has 72 h" for one plan, or "fits: 71.7 h of work in 72 h". */
function stPlanFitWords(fit, has) {
  if (!fit) return '';
  return fit.needs > has + 1e-9 ? `needs ${stPlanH(fit.needs)} h, has ${stPlanH(has)} h` : `fits: ${stPlanH(fit.needs)} h of work in ${stPlanH(has)} h`;
}

/**
 * Where the rules contradict, in words, each naming the row: a plan with
 * no stretch, a Week block with no days, a block or a span that ends
 * before it starts, a span with a date missing or no kind, two Study
 * phases over one date (the first by start keeps those days), a dated phase
 * (one that follows nothing) the plan's dates leave wholly outside, and,
 * given the `days`, the study days from `today` on that no Study phase holds
 * (said when the plan has a Study phase at all).
 */
function stPlanContradictions(rules, { days = null, today = '' } = {}) {
  const out = [];
  const called = (r, what) => r.name || `A ${what} row`;
  if (!rules.start || !rules.exam) out.push({ kind: 'dates', text: 'The plan needs a start date and an exam date.' });
  else if (rules.exam <= rules.start) out.push({ kind: 'dates', text: 'The exam date is on or before the start date, so the plan has no days.' });
  for (const w of rules.week) {
    if (!w.days.length) out.push({ kind: 'week', id: w.id, text: `${called(w, 'Week')} has no days, so it gives no hours.` });
    else if (w.from && w.until && w.until < w.from) out.push({ kind: 'week', id: w.id, text: `${called(w, 'Week')} ends before it starts, so it gives no hours.` });
  }
  for (const s of rules.phases) {
    if (!s.start || !s.end) out.push({ kind: 'phase', id: s.id, text: `${called(s, 'Phases')} needs a start and an end, so it holds no day.` });
    else if (s.end < s.start) out.push({ kind: 'phase', id: s.id, text: `${called(s, 'Phases')} ends before it starts, so it holds no day.` });
    else if (!s.kind) out.push({ kind: 'phase', id: s.id, text: `${called(s, 'Phases')} has no kind: Study, Rest, Catch-up or Holiday.` });
  }
  if (stPlanHasStretch(rules)) {
    const last = stPlanAddDays(rules.exam, -1);
    for (const s of rules.phases) {
      if (s.follows || !stPlanSpanValid(s) || (s.end >= rules.start && s.start <= last)) continue;
      out.push({ kind: 'outside', id: s.id, text: `${called(s, 'Phases')} (${stPlanSpanWords(s.start, s.end)}) is outside the plan's dates, so it holds no day. Give it new dates, or set its Follows.` });
    }
  }
  const study = rules.phases.filter((s) => s.kind === 'Study' && stPlanSpanValid(s)).sort(stPlanByStart);
  for (let i = 0; i < study.length; i++) {
    for (let j = i + 1; j < study.length; j++) {
      const a = study[i]; const b = study[j];
      if (b.start > a.end) continue;
      const until = a.end < b.end ? a.end : b.end;
      out.push({ kind: 'overlap', id: b.id, text: `${called(b, 'Phases')} overlaps ${called(a, 'Phases')} from ${stPlanSpanWords(b.start, until)}: those days stay in ${called(a, 'Phases')}, which starts first.` });
    }
  }
  if (days && study.length) {
    const loose = days.filter((d) => d.planned > 0 && !d.phase && (!today || d.date >= today));
    if (loose.length) {
      const n = loose.length;
      out.push({ kind: 'loose', text: `${n} study ${n === 1 ? 'day is' : 'days are'} in no Study phase, the first on ${stPlanDateWords(loose[0].date)}. Give a Study phase those dates, or set its Follows to Whole plan.` });
    }
  }
  return out;
}

// ── The Days rows: what to add, change and leave ────────────────────────────

/** A Days cell as Study compares it: numbers as hours, words as text, a date as its date. */
function stPlanCellKey(name, value) {
  if (name === 'Type' || name === 'Phase') return String(Array.isArray(value) ? value.join(', ') : value ?? '').trim();
  if (name === 'Date') return stPlanDateOf(value);
  if (name === 'Edited') return value === true || value === 1;
  return stPlanHours(value);
}

/** The cells of a row that the rules give, as Study compares them. */
const stPlanRuleCellsOf = (values) => Object.fromEntries(ST_PLAN_RULE_CELLS.map((c) => [c, stPlanCellKey(c, stPlanCell(values, c))]));
/** The rule cells of a row the same as a record's, leaving out `skip` (columns with no reading). */
const stPlanSameCells = (a, b, skip = null) => ST_PLAN_RULE_CELLS.every((c) => (skip && skip.has(c)) || JSON.stringify(a[c]) === JSON.stringify(b[c]));
/** A row as Study last wrote it, or as it was about to (a record entry's `prev` is the write before one that may not have landed). */
const stPlanAsWritten = (cells, w, skip) => stPlanSameCells(cells, w, skip) || (!!w.prev && stPlanSameCells(cells, w.prev, skip));

/** The date a Days row's title says ("Mon, Jan 4, 2027", as stPlanDayTitle writes it), else ''. */
function stPlanDateOfTitle(title) {
  const m = /^\w{3}, (\w{3}) (\d{1,2}), (\d{4})$/.exec(String(title || '').trim());
  const month = m ? ST_PLAN_MONTHS.indexOf(m[1]) : -1;
  return month < 0 ? '' : stPlanDateOf(`${m[3]}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`);
}

/** A Days row's title: unique to its day. */
const stPlanDayTitle = (iso) => stPlanDateWords(iso, { year: true });

/**
 * What the Days rows must become. `rows` are the Days rows as they are
 * (values by column name), `written` what Study last wrote to each row (row
 * id → its rule cells and Edited), `done` date → hours in the Work Log (null
 * when the log cannot be read: Done is then left as it is).
 *
 * A row is his (kept) when Edited is ticked, or when one of its rule cells
 * differs from what Study last wrote (Study ticks Edited then). Unticked
 * after Study ticked it, it goes back to the rules. A kept row outside the
 * plan's dates is kept as it is and listed (`outside`); any other row of
 * Study's outside them, or a second row of Study's for one date, goes. A
 * row Study never wrote that is not a day of the plan is left alone.
 *
 * Days gone by are never rewritten. With `today` (the person's local date),
 * a row dated before it stands as it is: its Type, Phase and hours are not
 * worked out again and it is not ticked Edited (unless he changed it, which
 * makes it his like any day); Planned, Running and Done still follow. Such a
 * row is never removed, inside the plan's dates or not. A day before today
 * that has no row yet (a plan just made, a start date moved earlier) is
 * worked out from the rules, once.
 *
 * Returns { days, adds: [{ title, values }], updates: [{ pageId, values }],
 * removes: [pageId], written (the next record, by row id), outside: [{
 * pageId, date, ...cells }] }. Only differences are in `updates`.
 */
function stPlanReconcile({ rules, rows, written = {}, done = null, absent = [], fresh = [], today = '' }) {
  const prior = written || {};
  // A Days column that is not there (`absent`), or was just put back and is empty (`fresh`), has no reading: it never
  // counts as his edit. An absent one is not written; a fresh one is written again from the rules, its dates from the titles.
  const missing = new Set(absent);
  const blank = new Set(fresh);
  const skip = new Set([...missing, ...blank]);
  const start = rules.start; const end = stPlanHasStretch(rules) ? stPlanAddDays(rules.exam, -1) : '';
  const inPlan = (d) => !!end && start <= d && d <= end;
  const seen = [];
  for (const r of rows || []) {
    const v = r.values || {};
    const date = stPlanDateOf(stPlanCell(v, 'Date')) || (blank.has('Date') ? stPlanDateOfTitle(r.title) : '');
    const w = prior[r.pageId] || null;
    const ticked = stPlanCellKey('Edited', stPlanCell(v, 'Edited'));
    const cells = stPlanRuleCellsOf(v);
    // A kept day's cell in a column just put back is the one in Study's record, the best there is.
    if (w) for (const c of blank) if (c in w) cells[c] = w[c];
    // His when ticked; when Study's record says it ticked it and he has unticked it, the rules again.
    const changed = !ticked && !!w && !w.Edited && !stPlanAsWritten(cells, w, skip);
    const kept = ticked || changed;
    seen.push({ row: r, date, w, cells, kept, tick: changed, frozen: !kept && !!today && !!date && date < today });
  }
  const byDate = new Map();
  const removes = [];
  const outside = [];
  for (const s of seen) {
    if (!s.date) continue;
    if (!inPlan(s.date)) {
      if (s.kept) outside.push({ pageId: s.row.pageId, date: s.date, type: s.cells.Type, phase: s.cells.Phase, work: s.cells.Work, floor: s.cells.Floor, standard: s.cells.Standard, stretch: s.cells.Stretch });
      else if (s.w && !s.frozen) removes.push(s.row.pageId);
      continue;
    }
    const have = byDate.get(s.date);
    if (!have || (s.kept && !have.kept)) {
      if (have && have.w && !have.frozen) removes.push(have.row.pageId);
      byDate.set(s.date, s);
    } else if (s.w && !s.kept && !s.frozen) removes.push(s.row.pageId);
  }
  const kept = new Map();
  for (const [date, s] of byDate) if (s.kept || s.frozen) kept.set(date, { type: s.cells.Type, phase: s.cells.Phase, work: s.cells.Work, floor: s.cells.Floor, standard: s.cells.Standard, stretch: s.cells.Stretch, frozen: !s.kept });
  const days = stPlanDays(rules, kept);
  const next = {};
  // A row left as it is keeps its record (a day he kept outside the dates comes back as his).
  for (const s of seen) if (prior[s.row.pageId] && !removes.includes(s.row.pageId) && byDate.get(s.date) !== s) next[s.row.pageId] = prior[s.row.pageId];
  const adds = []; const updates = [];
  for (const d of days) {
    const stands = d.kept || d.frozen;
    const want = stands
      ? { Planned: d.planned, Running: d.running }
      : { Date: d.date, Type: d.type, Phase: d.phase, Work: d.work, Floor: d.floor, Standard: d.standard, Stretch: d.stretch, Planned: d.planned, Running: d.running };
    if (done) want.Done = stPlanRound(done.get(d.date) || 0);
    const s = byDate.get(d.date);
    if (!s) {
      for (const c of missing) delete want[c];
      adds.push({ date: d.date, title: stPlanDayTitle(d.date), values: Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v === '' ? null : v])) });
      continue;
    }
    if (s.tick) want.Edited = true;
    // A kept day loses nothing to a column put back: its Date, and its cells as Study last had them.
    if (stands) for (const c of blank) want[c] = c === 'Date' ? d.date : c === 'Type' ? d.type : c === 'Phase' ? d.phase : d[c.toLowerCase()];
    for (const c of missing) delete want[c];
    const values = {};
    for (const [k, v] of Object.entries(want)) {
      if (JSON.stringify(stPlanCellKey(k, stPlanCell(s.row.values, k))) !== JSON.stringify(stPlanCellKey(k, v))) values[k] = v === '' ? null : v;
    }
    if (Object.keys(values).length) updates.push({ pageId: s.row.pageId, values });
    const { prev: _prev, ...was } = s.w || s.cells;
    // A day gone by stands as it is, and its record is what stands there, so a later change by him shows. (Not the
    // record from before: a day he unticked Edited on, or one whose last write never landed, would read as a fresh
    // change at the next run and be ticked Edited by Study.)
    const { Type, Phase, Work, Floor, Standard, Stretch } = s.cells;
    next[s.row.pageId] = d.kept
      ? { ...was, Edited: true }
      : d.frozen ? { Type, Phase, Work, Floor, Standard, Stretch, Edited: false }
        : { Type: d.type, Phase: d.phase, Work: d.work, Floor: d.floor, Standard: d.standard, Stretch: d.stretch, Edited: false };
  }
  return { days, adds, updates, removes, written: next, outside };
}

/** The record Study keeps of rows it has just added: their rule cells, by row id. */
function stPlanWrittenOfAdds(adds, made) {
  const out = {};
  adds.forEach((a, i) => {
    const row = made[i];
    if (!row || !row.pageId) return;
    const v = a.values;
    out[row.pageId] = { Type: stPlanCellKey('Type', v.Type), Phase: stPlanCellKey('Phase', v.Phase), Work: stPlanHours(v.Work), Floor: stPlanHours(v.Floor), Standard: stPlanHours(v.Standard), Stretch: stPlanHours(v.Stretch), Edited: false };
  });
  return out;
}

/** Done per local date from the Work Log's rows: their Minutes, in hours. `localDate` turns a moment with a zone into the person's date. */
function stPlanDoneByDate(logRows, localDate = null) {
  const out = new Map();
  for (const r of logRows || []) {
    const v = r.values || {};
    const raw = stPlanCell(v, 'Date');
    const zoned = typeof raw === 'string' && /T.*(Z|[+-]\d{2}:?\d{2})$/.test(raw);
    const date = zoned && localDate ? localDate(raw) : stPlanDateOf(raw);
    const minutes = stPlanHours(stPlanCell(v, 'Minutes'));
    if (!date || !minutes) continue;
    out.set(date, stPlanRound((out.get(date) || 0) + minutes / 60));
  }
  return out;
}

// ── What the tab shows ──────────────────────────────────────────────────────

/**
 * The tab's view of a plan worked out: the three plans against the goal,
 * hours per day, the phases, the days by week (Monday to Sunday), the days
 * left and the contradictions. `today` is the person's local date.
 */
function stPlanView(rules, days, { today = '', outside = [], done = null, pace = null } = {}) {
  const totals = stPlanTotals(days);
  const weeks = [];
  for (const d of days) {
    const monday = stPlanAddDays(d.date, -stPlanWeekdayIndex(d.date));
    let w = weeks[weeks.length - 1];
    if (!w || w.monday !== monday) { w = { monday, days: [], hours: 0 }; weeks.push(w); }
    w.days.push({ ...d, done: done ? stPlanRound(done.get(d.date) || 0) : null, past: !!today && d.date < today, today: d.date === today });
    w.hours = stPlanRound(w.hours + d.planned);
  }
  weeks.forEach((w, i) => { w.n = i + 1; w.first = w.days[0].date; w.last = w.days[w.days.length - 1].date; });
  return {
    start: rules.start, exam: rules.exam, goal: rules.goal, following: rules.following,
    daysLeft: today && rules.exam ? stPlanDaysBetween(today, rules.exam) : null,
    plans: ST_PLAN_PLANS.map((p) => ({ plan: p, total: totals[p], goal: stPlanGoalOf(totals[p], rules.goal), following: p === rules.following })),
    perDay: stPlanHoursPerDay(days),
    studyDays: days.filter((d) => d.planned > 0).length,
    allDays: days.length,
    phases: stPlanPhases(rules, days, pace),
    weeks,
    outside: outside.slice().sort((a, b) => (a.date < b.date ? -1 : 1)),
    contradictions: stPlanContradictions(rules, { days, today }),
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 14: PROGRESS — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// Progress is a subject's units as bars: the questions of each unit by their
// Last Result, and beside them one bar for every tool that reports progress
// through the core's progress providers (problems, cards, whatever a tool
// counts). Everything counts in the same four states, best first: good,
// middling, poor, and the rest (not worked yet). This part is the arithmetic
// of that, with no database and no DOM: which unit a tool's group belongs to
// (by name, and by the names in Also Called), a question's state, the rows
// and totals the view shows, the order weakest first, and the names a screen
// reader speaks. 28-progress.js holds the live providers; 63-progress-view.js
// draws it.

const ST_PROGRESS_STATES = ['good', 'middling', 'poor', 'rest'];
/** Study's own words for the four states of a question. */
const ST_PROGRESS_WORDS = { good: 'Right', middling: 'Partly', poor: 'Wrong', rest: 'Not yet' };
/** A tool that gives no word for a state gets these. */
const ST_PROGRESS_PLAIN = { good: 'Good', middling: 'Middling', poor: 'Poor', rest: 'Not yet' };
/** Words for wrong that also say "not answered": wrong only once the question was attempted. */
const ST_PROGRESS_UNSAID = ['not yet', 'unknown'];
/** The column of Units where he lists a unit's other names. Study adds the column and only reads it; what is in it is his. */
const ST_PROGRESS_ALSO = 'Also Called';
/** The id of Study's own kind beside the providers' ids. */
const ST_PROGRESS_QUESTIONS = 'questions';

/** A name as matching reads it: case, spaces, punctuation and accents aside. */
function stProgressFold(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** The names an Also Called cell lists: separated by commas (a semicolon or a new line does as well). */
function stProgressAliases(value) {
  if (value === null || value === undefined) return [];
  const text = Array.isArray(value) ? value.join(',') : String(value);
  return text.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean);
}

/**
 * Which unit each group of a tool belongs to: the unit whose name the
 * group's label equals (as stProgressFold reads names), else the unit that
 * lists the label in Also Called. `units` are [{ name, also }] in the Units
 * order; a name is matched before any Also Called, and the first unit wins a
 * name two units share. Returns { matched: one list of groups per unit,
 * unmatched: the groups no unit claims }, each in the order given.
 */
function stProgressMatch(units, groups) {
  const list = Array.isArray(units) ? units : [];
  const claim = new Map();
  list.forEach((u, i) => { const k = stProgressFold(u && u.name); if (k && !claim.has(k)) claim.set(k, i); });
  list.forEach((u, i) => { for (const a of stProgressAliases(u && u.also)) { const k = stProgressFold(a); if (k && !claim.has(k)) claim.set(k, i); } });
  const matched = list.map(() => []);
  const unmatched = [];
  for (const g of Array.isArray(groups) ? groups : []) {
    if (!g) continue;
    const at = claim.get(stProgressFold(g.label));
    if (at === undefined) unmatched.push(g); else matched[at].push(g);
  }
  return { matched, unmatched };
}

/** A group's counts as [good, middling, poor, rest]: whole numbers, none below zero, the three never more than the total. */
function stProgressCountsOf(group) {
  const whole = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
  const g = group || {};
  const total = whole(g.total);
  const good = Math.min(whole(g.good), total);
  const middling = Math.min(whole(g.middling), total - good);
  const poor = Math.min(whole(g.poor), total - good - middling);
  return [good, middling, poor, total - good - middling - poor];
}

const stProgressAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
const stProgressZero = () => [0, 0, 0, 0];

/**
 * A question's state from its Last Result cell: Right good, Partly middling,
 * Wrong poor (each in the database's own words too), nothing there the rest.
 * A checkbox or a number has no way to say "not answered", so unchecked (or
 * zero) is wrong only once the question was attempted; the same holds for a
 * select of his own that says "Not yet" or "Unknown".
 */
function stProgressQuestionState(value, attempted) {
  if (stSubjectMeansRight(value)) return 'good';
  if (value === false || value === 0) return attempted ? 'poor' : 'rest';
  if (typeof value !== 'string') return 'rest';
  const word = stSubjectFold(value);
  if (ST_SUBJECT_WORDS.partly.includes(word)) return 'middling';
  if (ST_SUBJECT_WORDS.wrong.includes(word)) return attempted || !ST_PROGRESS_UNSAID.includes(word) ? 'poor' : 'rest';
  return 'rest';
}

/**
 * A subject's questions by unit and state, counted from its Questions rows:
 * { units: [{ name, counts }], total, noUnit }, the units in the order the
 * rows first name them. A row naming two units counts in each and once in
 * the total; `noUnit` rows name none and count in the total only.
 */
function stProgressQuestions(rows, mapping, titleById, relation = false) {
  const m = mapping || {};
  const units = [];
  let total = stProgressZero();
  let noUnit = 0;
  for (const row of rows || []) {
    if (!row) continue;
    const v = row.values || {};
    const at = ST_PROGRESS_STATES.indexOf(stProgressQuestionState(v[m.lastResult], stSubjectNum(v[m.attempts]) > 0));
    const one = stProgressZero();
    one[at] = 1;
    total = stProgressAdd(total, one);
    const names = stSubjectUnitNames(v[m.unit], titleById, relation);
    if (!names.length) noUnit += 1;
    for (const name of names) {
      let u = units.find((x) => stSubjectSameName(x.name, name));
      if (!u) { u = { name, counts: stProgressZero() }; units.push(u); }
      u.counts = stProgressAdd(u.counts, one);
    }
  }
  return { units, total, noUnit };
}

/**
 * What the Progress view shows. `units` are [{ name, rowId, also }] in the
 * Units order; `questions` is stProgressQuestions' result; `providers` are
 * [{ id, kind, words, canOpen, groups, counted? }] as the tools report now.
 * A tool whose groups can share items gives `counted(groups)`: those groups
 * together with each item once ({ total, good, middling, poor }), null while
 * it has not answered (the tool's bars then wait: a sum would count an item
 * twice), false when it could not (they are added, as for a tool without
 * it). It is asked whenever a unit matches more than one group, and for the
 * tool's total. Returns
 * { rows, kinds, totals, unmatched, noUnit }:
 *   rows       one per unit: { name, rowId, kinds: [{ id, kind, words, counts,
 *              canOpen, groups: [{ group, counts }] }], all }, with a kind only
 *              when the unit has something in it; `all` is every kind together
 *   kinds      the kinds some unit has, questions first: [{ id, kind }]
 *   totals     one per kind: the questions over the whole subject, a tool's
 *              kind over the groups its units matched
 *   unmatched  per tool, the groups no unit claims: [{ id, kind, groups: [{ label, counts }] }]
 */
function stProgressBuild({ units, questions, providers }) {
  const list = Array.isArray(units) ? units : [];
  const q = questions || { units: [], total: stProgressZero(), noUnit: 0 };
  const sum = (c) => c[0] + c[1] + c[2] + c[3];
  const rows = list.map((u) => {
    const own = q.units.find((x) => stSubjectSameName(x.name, u.name));
    const kinds = own && sum(own.counts) > 0 ? [{ id: ST_PROGRESS_QUESTIONS, kind: 'Questions', words: ST_PROGRESS_WORDS, counts: own.counts.slice(), canOpen: true, groups: [] }] : [];
    return { name: u.name, rowId: u.rowId, kinds, all: stProgressZero() };
  });
  const kinds = [];
  const totals = [];
  const unmatched = [];
  if (sum(q.total) > 0) {
    kinds.push({ id: ST_PROGRESS_QUESTIONS, kind: 'Questions' });
    totals.push({ id: ST_PROGRESS_QUESTIONS, kind: 'Questions', words: ST_PROGRESS_WORDS, counts: q.total.slice() });
  }
  for (const p of Array.isArray(providers) ? providers : []) {
    if (!p) continue;
    const m = stProgressMatch(list, p.groups);
    const together = (parts) => {
      const added = () => parts.reduce((t, g) => stProgressAdd(t, g.counts), stProgressZero());
      if (parts.length < 2 || typeof p.counted !== 'function') return added();
      const once = p.counted(parts.map((g) => g.group));
      return once === null || once === undefined ? null : once ? stProgressCountsOf(once) : added();
    };
    const perUnit = m.matched.map((groups) => groups.map((g) => ({ group: String(g.group ?? ''), counts: stProgressCountsOf(g) })).filter((g) => sum(g.counts) > 0));
    const bars = perUnit.map((parts) => (parts.length ? together(parts) : null));
    const whole = together(perUnit.flat().filter((g, i, all) => all.findIndex((x) => x.group === g.group) === i));
    const waiting = whole === null || perUnit.some((parts, i) => parts.length && bars[i] === null);
    let total = stProgressZero();
    if (!waiting) {
      perUnit.forEach((parts, i) => {
        if (!parts.length || sum(bars[i]) === 0) return;
        rows[i].kinds.push({ id: p.id, kind: p.kind, words: p.words || {}, counts: bars[i], canOpen: !!p.canOpen, groups: parts });
      });
      total = whole;
    }
    if (sum(total) > 0) {
      kinds.push({ id: p.id, kind: p.kind });
      totals.push({ id: p.id, kind: p.kind, words: p.words || {}, counts: total });
    }
    const loose = m.unmatched.map((g) => ({ label: String(g.label || g.group || ''), counts: stProgressCountsOf(g) })).filter((g) => sum(g.counts) > 0);
    if (loose.length) unmatched.push({ id: p.id, kind: p.kind, groups: loose });
  }
  for (const row of rows) row.all = row.kinds.reduce((t, k) => stProgressAdd(t, k.counts), stProgressZero());
  return { rows, kinds, totals, unmatched, noUnit: Number(q.noUnit) || 0 };
}

/**
 * The rows weakest first: the lowest share of good over all a unit's items
 * first; units with nothing attempted come last. Equals keep their order.
 */
function stProgressWeakestFirst(rows) {
  const list = (rows || []).map((row, i) => {
    const c = row.all || stProgressZero();
    const total = c[0] + c[1] + c[2] + c[3];
    return { row, i, attempted: c[0] + c[1] + c[2] > 0, share: total ? c[0] / total : 0 };
  });
  return list.sort((a, b) => (Number(b.attempted) - Number(a.attempted)) || (a.attempted ? a.share - b.share : 0) || (a.i - b.i)).map((x) => x.row);
}

/** A state's word as a bar speaks it: lower case, and no comma (the name's own separator). */
function stProgressWord(words, state) {
  const own = words && typeof words[state] === 'string' ? words[state].trim() : '';
  return (own || ST_PROGRESS_PLAIN[state]).replace(/\s*,\s*/g, ' ').toLowerCase();
}

/** A bar's whole name: "Mack, Questions: 12 right, 3 partly, 2 wrong, 5 not yet". With no kind: "Mack: …". */
function stProgressBarName(owner, kind, counts, words) {
  const said = ST_PROGRESS_STATES.map((s, i) => `${counts[i]} ${stProgressWord(words, s)}`).join(', ');
  return `${owner}${kind ? `, ${kind}` : ''}: ${said}`;
}

/** One part's name: "Mack, Questions, wrong: 2. Study these" (the last sentence only when pressing it does something). */
function stProgressPartName(owner, kind, word, count, action = '') {
  return `${owner}, ${kind}, ${String(word).replace(/\s*,\s*/g, ' ').toLowerCase()}: ${count}${action ? `. ${action}` : ''}`;
}

/** "N of M": the three states together over all. */
function stProgressCountText(counts) {
  return `${counts[0] + counts[1] + counts[2]} of ${counts[0] + counts[1] + counts[2] + counts[3]}`;
}

/** A bar's counts in the kind's own words, as one line to read: "Right 14 · Partly 3 · Wrong 4 · Not yet 8". */
function stProgressCountsLine(counts, words) {
  return ST_PROGRESS_STATES.map((s, i) => {
    const own = words && typeof words[s] === 'string' ? words[s].trim() : '';
    return `${own || ST_PROGRESS_PLAIN[s]} ${counts[i]}`;
  }).join(' · ');
}

/** The line for a tool's groups that match no unit: "Problems not matched to a unit: Brosius 6, Hürlimann 3". */
function stProgressUnmatchedText(kind, groups) {
  return `${kind} not matched to a unit: ${(groups || []).map((g) => `${g.label} ${g.counts[0] + g.counts[1] + g.counts[2] + g.counts[3]}`).join(', ')}`;
}

/**
 * The questions whose row is in `state` now. `rows` is the subject's rows by
 * page id, `names` its mapped column names. A question whose row is gone, a
 * state that is not one, or no rows to read: none.
 */
function stProgressFilterByResult(questions, rows, names, state) {
  if (!rows || !ST_PROGRESS_STATES.includes(state)) return [];
  const n = names || {};
  return (questions || []).filter((q) => {
    const row = rows.get(stProviderRefOf(q));
    if (!row) return false;
    const v = row.values || {};
    return stProgressQuestionState(v[n.lastResult], stSubjectNum(v[n.attempts]) > 0) === state;
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 15: A UNIT'S MATERIAL — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// A unit is one place for everything that belongs to it: the canvas pages
// and the workspace files he attached, its questions, and whatever every
// tool that reports progress has for it. What is attached is his, in the
// Units database: a column "Material" (a files column, not kept by Study),
// one entry per item, each { name, src }. A page's src is its link,
// "parallx-page:<id>" (the canvas's own page link); a file in the workspace
// is "parallx-media://workspace/<path>" (the canvas's own link to a file in
// the workspace), so the table shows each by its name and he can add or
// remove one there as in any files cell. What he types there by hand is read
// too: a page link, a file:// URI, a whole path or a path from the
// workspace. Nothing assumes a folder, a parent page or a naming scheme.
// This part is the arithmetic of that, with no database and no DOM:
// reading a cell, adding to it, taking from it, following a file that moved,
// and what Find Matches proposes (the Progress matcher, by name and Also
// Called). 31-unit-material.js reads and writes; 67-unit-view.js draws.

/** The column of Units that holds a unit's material. His: Study writes what he attaches through it, and reads what he types there. */
const ST_UNIT_MATERIAL = 'Material';
/** A page's link, as the canvas writes it (pageLinks.ts). */
const ST_UNIT_PAGE_SCHEME = 'parallx-page:';
/** A file of the workspace, as the canvas's files cells keep one (imageStore.ts). */
const ST_UNIT_FILE_SCHEME = 'parallx-media://workspace/';

const stUnitSlashes = (p) => String(p ?? '').replace(/\\/g, '/');
/** Is this a whole path (from the root of a disk), not one from the workspace? */
const stUnitIsWhole = (p) => /^(\/|[a-zA-Z]:\/)/.test(stUnitSlashes(p));

/** A path from the workspace's folder (forward slashes), or '' when `abs` is not under it. */
function stUnitRelative(abs, root) {
  const a = stUnitSlashes(abs).replace(/\/+$/, '');
  const r = stUnitSlashes(root).replace(/\/+$/, '');
  if (!r || !a) return '';
  const win = /^[a-zA-Z]:\//.test(r);
  const head = win ? a.slice(0, r.length).toLowerCase() : a.slice(0, r.length);
  if (head !== (win ? r.toLowerCase() : r) || a.charAt(r.length) !== '/') return '';
  return a.slice(r.length + 1);
}

/** The link a cell keeps for a page. */
function stUnitPageSrc(pageId) {
  return `${ST_UNIT_PAGE_SCHEME}${pageId}`;
}

/** The link a cell keeps for a file at `rel` in the workspace. */
function stUnitFileSrc(rel) {
  return ST_UNIT_FILE_SCHEME + stUnitSlashes(rel).split('/').map(encodeURIComponent).join('/');
}

const stUnitBase = (p) => stUnitSlashes(p).split('/').filter(Boolean).pop() || '';

/**
 * One entry of a Material cell, as what it points at: { kind: 'page', id,
 * name } or { kind: 'file', rel, abs, name } (`rel` its path in the
 * workspace, '' when it is outside it; `abs` its whole path, '' when only
 * `rel` is known), or null for what points at nothing Study can open (a web
 * link, an empty entry). `root` is the workspace folder's path.
 */
function stUnitParse(entry, root = '') {
  let src = '';
  let name = '';
  if (typeof entry === 'string') src = entry.trim();
  else if (entry && typeof entry === 'object') { src = String(entry.src ?? entry.url ?? entry.path ?? '').trim(); name = String(entry.name ?? entry.title ?? '').trim(); }
  if (!src) return null;
  const page = /^(?:parallx-page:|parallx:\/\/canvas\/page\/)([A-Za-z0-9_-]{1,64})(?:#.*)?$/.exec(src);
  if (page) return { kind: 'page', id: page[1], name };
  let rel = '';
  let abs = '';
  if (src.startsWith(ST_UNIT_FILE_SCHEME)) {
    try { rel = src.slice(ST_UNIT_FILE_SCHEME.length).split('/').map(decodeURIComponent).join('/'); } catch { rel = src.slice(ST_UNIT_FILE_SCHEME.length); }
  } else if (/^file:\/\//i.test(src)) {
    let p = src.replace(/^file:\/\//i, '');
    try { p = decodeURIComponent(p); } catch { /* as written */ }
    if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1);
    abs = stUnitSlashes(p);
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(src)) {
    return null;
  } else if (stUnitIsWhole(src)) {
    abs = stUnitSlashes(src);
  } else {
    rel = stUnitSlashes(src).replace(/^\.\//, '');
  }
  if (abs && !rel) rel = stUnitRelative(abs, root);
  if (!rel && !abs) return null;
  return { kind: 'file', rel, abs, name: name || stUnitBase(rel || abs) };
}

/** What an item is known by, the same however it was written: "page:<id>", "file:<path in the workspace>" (or its whole path). */
function stUnitKey(item) {
  if (!item) return '';
  if (item.kind === 'page') return `page:${item.id}`;
  return `file:${item.rel || item.abs}`;
}

/** A cell's value as its entries: an array, or text listing them (a comma, a semicolon or a new line between). */
function stUnitEntriesOf(value) {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.split(/\s*[\n;,]\s*/).filter(Boolean);
  return [value];
}

/** A unit's material: what each entry of its cell points at, once each, in the cell's order. */
function stUnitItems(value, root = '') {
  const out = [];
  const seen = new Set();
  for (const entry of stUnitEntriesOf(value)) {
    const item = stUnitParse(entry, root);
    const key = stUnitKey(item);
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...item, key });
  }
  return out;
}

/** The entry Study writes for an item: { name, src }. A file outside the workspace keeps its file:// link. */
function stUnitEntry(item) {
  if (item.kind === 'page') return { name: String(item.name || 'Untitled'), src: stUnitPageSrc(item.id) };
  const src = item.rel ? stUnitFileSrc(item.rel) : `file://${stUnitSlashes(item.abs).startsWith('/') ? '' : '/'}${encodeURI(stUnitSlashes(item.abs))}`;
  return { name: String(item.name || stUnitBase(item.rel || item.abs)), src };
}

/** The cell as an array of entries, as the files column takes them (what he typed is kept as he typed it). */
function stUnitCellArray(value) {
  return stUnitEntriesOf(value).map((e) => (typeof e === 'string' ? { name: stUnitBase(e) || e, src: e } : e));
}

/** The cell with `items` added at its end; one already there is not added again. Null when nothing is added. */
function stUnitAdd(value, items, root = '') {
  const have = new Set(stUnitItems(value, root).map((i) => i.key));
  const add = [];
  for (const item of items || []) {
    const key = stUnitKey(item);
    if (!key || have.has(key)) continue;
    have.add(key);
    add.push(stUnitEntry(item));
  }
  return add.length ? [...stUnitCellArray(value), ...add] : null;
}

/** The cell without the entries that point at `key`. Null when none does. */
function stUnitRemove(value, key, root = '') {
  const list = stUnitCellArray(value);
  const kept = list.filter((e) => stUnitKey(stUnitParse(e, root)) !== key);
  return kept.length === list.length ? null : kept;
}

/**
 * The cell after a file or folder at `from` moved to `to` (both paths in the
 * workspace): each entry for it, or under it, points at the new place under
 * its new name. Null when no entry is touched.
 */
function stUnitMoved(value, from, to, root = '') {
  const f = stUnitSlashes(from).replace(/\/+$/, '');
  const t = stUnitSlashes(to).replace(/\/+$/, '');
  if (!f || !t || f === t) return null;
  let touched = false;
  const out = stUnitCellArray(value).map((e) => {
    const item = stUnitParse(e, root);
    if (!item || item.kind !== 'file' || !item.rel) return e;
    if (item.rel !== f && !item.rel.startsWith(`${f}/`)) return e;
    touched = true;
    const rel = t + item.rel.slice(f.length);
    // A name he gave it stays, unless it was the file's own name.
    const own = !item.name || item.name === stUnitBase(item.rel);
    return stUnitEntry({ kind: 'file', rel, abs: '', name: own ? stUnitBase(rel) : item.name });
  });
  return touched ? out : null;
}

/** The cell with each page entry named as the page is titled now (`titleOf(id)`, undefined when not known). Null when every name is right. */
function stUnitRetitled(value, titleOf, root = '') {
  let touched = false;
  const out = stUnitCellArray(value).map((e) => {
    const item = stUnitParse(e, root);
    if (!item || item.kind !== 'page' || typeof e !== 'object') return e;
    const now = titleOf(item.id);
    if (typeof now !== 'string' || !now || now === item.name) return e;
    touched = true;
    return { ...e, name: now };
  });
  return touched ? out : null;
}

/** A file's name without its last extension: what Find Matches compares with a unit's names. */
function stUnitStem(name) {
  const n = String(name ?? '');
  const at = n.lastIndexOf('.');
  return at > 0 ? n.slice(0, at) : n;
}

/** A name as its words: letters and digits in runs, lower case, accents aside. */
function stUnitWords(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/**
 * Does `text` hold `name` as whole words: the name's words in a row, each a
 * whole word of the text (between characters that are neither letters nor
 * digits), in any letter case? "Mack 1994 - Measuring" holds Mack;
 * "Mackenzie 2001" and "Unmacked" do not.
 */
function stUnitHolds(text, name) {
  const hay = stUnitWords(text);
  const want = stUnitWords(name);
  if (!want.length) return false;
  for (let i = 0; i + want.length <= hay.length; i++) if (want.every((w, j) => hay[i + j] === w)) return true;
  return false;
}

/**
 * What Find Matches proposes. First every candidate whose title (a page) or
 * name without its extension (a file) is a unit's name or one of its Also
 * Called, as Progress matches a tool's groups (stProgressMatch: case,
 * spaces, punctuation and accents aside). Then every candidate whose name
 * holds a unit's name, or one of its Also Called names, as whole words
 * (stUnitHolds), for each unit it does. `units` are [{ name, also, attached:
 * Set of keys }] in the Units order; `candidates` are [{ key, label, ... }].
 * Returns [{ unit, candidate, exact, why }]: the exact ones in the units'
 * order, then the candidates', and after them the ones that hold a name the
 * same way; `why` says which name ("name is Mack", "name holds Chain
 * Ladder"). An item is proposed once for a unit, and what a unit has already
 * is not proposed for it.
 */
function stUnitProposals(units, candidates) {
  const list = Array.isArray(units) ? units : [];
  const all = candidates || [];
  const groups = all.map((c, i) => ({ group: String(i), label: c.label, candidate: c }));
  const m = stProgressMatch(list.map((u) => ({ name: u.name, also: u.also })), groups);
  const has = (unit, c) => !!(unit.attached && unit.attached.has(c.key));
  const out = [];
  const taken = new Set();
  m.matched.forEach((gs, i) => {
    const unit = list[i];
    for (const g of gs) {
      taken.add(`${i}|${g.candidate.key}`);
      if (has(unit, g.candidate)) continue;
      const named = [unit.name, ...stProgressAliases(unit.also)].find((n) => stProgressFold(n) === stProgressFold(g.label)) || unit.name;
      out.push({ unit: unit.name, candidate: g.candidate, exact: true, why: `name is ${named}` });
    }
  });
  list.forEach((unit, i) => {
    const names = [unit.name, ...stProgressAliases(unit.also)];
    for (const c of all) {
      if (taken.has(`${i}|${c.key}`) || has(unit, c)) continue;
      const held = names.find((n) => stUnitHolds(c.label, n));
      if (held) out.push({ unit: unit.name, candidate: c, exact: false, why: `name holds ${held}` });
    }
  });
  return out;
}

/** Where a page lives: the titles of the pages above it, nearest last ("Reading Log", "Course › Week 3"); '' at the top. */
function stUnitPageWhere(id, byId) {
  const names = [];
  const seen = new Set([id]);
  let at = byId.get(id);
  while (at && at.parentId && !seen.has(at.parentId)) {
    seen.add(at.parentId);
    const up = byId.get(at.parentId);
    if (!up) break;
    names.unshift(String(up.title || 'Untitled'));
    at = up;
  }
  return names.join(' › ');
}

/** Where a file lives: its folders from the workspace ("Readings › Week 1"); '' at the root; its whole folder when outside. */
function stUnitFileWhere(item) {
  const p = item.rel || item.abs;
  const parts = stUnitSlashes(p).split('/').filter(Boolean);
  parts.pop();
  return item.rel ? parts.join(' › ') : `${stUnitIsWhole(p) && !p.startsWith('/') ? '' : '/'}${parts.join('/')}`;
}

/** The kind an icon is chosen by: a page, a PDF, a picture, text, or any other file. */
function stUnitKindOf(item) {
  if (item.kind === 'page') return 'page';
  const ext = (/\.([^./]+)$/.exec(String(item.rel || item.abs || item.name)) || [])[1] || '';
  const e = ext.toLowerCase();
  if (e === 'pdf') return 'pdf';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg'].includes(e)) return 'image';
  if (['md', 'markdown', 'txt', 'text'].includes(e)) return 'text';
  return 'file';
}

/** A count in his words: "3 right · 1 partly · 2 wrong · 2 not yet". */
function stUnitCountsLine(counts, words) {
  return ST_PROGRESS_STATES.map((s, i) => `${counts[i]} ${stProgressWord(words, s)}`).join(' · ');
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 16: THE WORK LOG'S ROWS FROM OTHER WORK — the pure part
// ═══════════════════════════════════════════════════════════════════════════════
//
// A subject's Work Log is the one record of the work done on it, and the
// plan's Done is the sum of its Minutes by day. A session writes its own row
// (27-subjects.js). Everything else reaches the Work Log from a report: the
// tools in which he works say what each day's work came to through the core's
// work providers (api.work: minutes, items and right, by local day and group),
// and Study's own clocks say what he read and discussed. This part is the
// arithmetic of turning a report into rows, with no database and no DOM:
// which unit a report's group is (the matching Progress uses: the unit's name,
// then Also Called), the one row a tool, a unit and a day come to, the cells
// Study writes for it, whether a row is still as Study wrote it (a row he
// changed is his from then on), and where a subject's minutes came from for
// today and the week. 32-work.js reads the reports and writes the rows.

/** The cells of a Work Log row that Study writes from a report, in the table's order. */
const ST_WORK_CELLS = ['Date', 'Minutes', 'Unit', 'Tool', 'Kind', 'Items', 'Right', 'Confirmed', 'Origin'];
/** Study's own two kinds of work that are not a session, each counted by a clock of its own. */
const ST_WORK_READING = 'Reading';
const ST_WORK_DISCUSSION = 'Discussion';

/**
 * Which unit a piece of work belongs to: the unit that claims the first of
 * its groups any unit claims (a card's tags come before its deck, so a tag's
 * unit wins over the deck's). `units` are [{ name, also }] in the Units
 * order. Returns the unit's place in `units`, or -1 when no unit claims any.
 */
function stWorkUnitIndex(units, groups) {
  const list = (Array.isArray(groups) ? groups : []).filter((g) => g && typeof g === 'object');
  const { matched } = stProgressMatch(units, list);
  let best = -1;
  let at = Infinity;
  matched.forEach((mine, i) => { for (const g of mine) { const k = list.indexOf(g); if (k < at) { at = k; best = i; } } });
  return best;
}

/** Minutes as the Work Log holds them: whole, to the nearest. */
const stWorkMinutes = (minutes) => { const n = Math.round(Number(minutes) || 0); return n > 0 ? n : 0; };

/**
 * What a source's report comes to for a subject: one row per unit and local
 * day. `source` is { id, tool, kind }; `entries` are the report ({ day,
 * groups, minutes, items, right? }, or { day, unitRow, minutes } for Study's
 * own clocks, which know the unit); `units` are [{ name, rowId, also }].
 * Work for a group no unit claims is in no row. Returns
 * [{ key, source, tool, kind, unitRow, unit, day, minutes, items, right }]
 * (`right` null when the source never says), a row that would hold no minute
 * and no item left out.
 */
function stWorkWanted(source, entries, units) {
  const by = new Map();
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(String(e.day || ''))) continue;
    const unit = e.unitRow !== undefined ? units.find((u) => u.rowId === e.unitRow) : units[stWorkUnitIndex(units, e.groups)];
    if (!unit) continue;
    const key = `${source.id}\u0000${unit.rowId}\u0000${e.day}`;
    let w = by.get(key);
    if (!w) { w = { key, source: source.id, tool: source.tool, kind: source.kind, unitRow: unit.rowId, unit: unit.name, day: e.day, minutes: 0, items: 0, right: null }; by.set(key, w); }
    w.minutes += Math.max(0, Number(e.minutes) || 0);
    w.items += Math.max(0, Math.floor(Number(e.items) || 0));
    if (e.right !== undefined && e.right !== null) w.right = (w.right || 0) + Math.max(0, Math.floor(Number(e.right) || 0));
  }
  return [...by.values()].map((w) => ({ ...w, minutes: stWorkMinutes(w.minutes) })).filter((w) => w.minutes > 0 || w.items > 0);
}

/**
 * Rows Study wrote today for a source that reports now, which that source no
 * longer reports at all: each is wanted at nothing. Without this a row only
 * ever followed its source up: a first reading of the day left on screen
 * grew to the idle time, the clock took the stretch back, and the row kept
 * it (and so did the plan's Done). Today's rows only: an older day a tool
 * has stopped reporting stays as it was. A row that is his is never touched.
 */
function stWorkGone(sources, recs, wanted, units, today) {
  const have = new Set(wanted.map((w) => w.key));
  const out = [];
  for (const [key, rec] of recs) {
    if (!rec || rec.his || have.has(key)) continue;
    const [source, unitRow, day] = String(key).split('\u0000');
    if (day !== today) continue;
    const from = sources.find((x) => x.id === source);
    const unit = units.find((u) => String(u.rowId) === unitRow);
    if (!from || !unit) continue;
    out.push({ key, source, tool: from.tool, kind: from.kind, unitRow: unit.rowId, unit: unit.name, day, minutes: 0, items: 0, right: null });
  }
  return out;
}

/** The row Study writes for one tool, unit and day: its title and its cells by column name. */
function stWorkRowValues(want) {
  return {
    title: `${want.tool} · ${want.unit}`,
    values: {
      Date: `${want.day}T00:00`,
      Minutes: want.minutes,
      Unit: [want.unitRow],
      Tool: want.tool,
      Kind: want.kind,
      Items: want.items,
      Right: want.right === null || want.right === undefined ? null : want.right,
      Confirmed: true,
      Origin: 'App',
    },
  };
}

/** A cell as Study compares it: what he sees, whatever way the table stores it. */
function stWorkCellKey(name, value) {
  if (name === 'Date') return typeof value === 'string' ? value.trim().slice(0, 16) : '';
  if (name === 'Minutes' || name === 'Items' || name === 'Right') return value === null || value === undefined || value === '' ? null : Number(value);
  if (name === 'Unit') return (Array.isArray(value) ? value : value ? [value] : []).map((v) => (v && typeof v === 'object' ? String(v.id ?? v.pageId ?? '') : String(v))).sort();
  if (name === 'Confirmed') return value === true || value === 1;
  return String(Array.isArray(value) ? value.join(', ') : value ?? '').trim();
}

/** Do two sets of cells say the same, over the cells named in `a`? */
function stWorkSame(a, b) {
  return Object.keys(a || {}).every((name) => JSON.stringify(stWorkCellKey(name, (a || {})[name])) === JSON.stringify(stWorkCellKey(name, stPlanCell(b, name))));
}

/**
 * What to do with one row Study wants, given what it remembers of the row
 * (`rec`: { rowId, written, pending, his }, or null when it never wrote one)
 * and the row as the table has it now (`row`, or null when it is not there):
 *   'add'     no row was ever written for this tool, unit and day
 *   'none'    the row says what the tool says, or the row is his
 *   'update'  the row is as Study wrote it and the tool says something new:
 *             `values` are the cells to write
 *   'his'     he changed the row, or took it out: it is never touched again
 *             and no second row is made
 * `values` are the cells Study would write (stWorkRowValues, the columns the
 * table has).
 */
function stWorkDecide(values, rec, row) {
  if (!rec) return { act: 'add' };
  if (rec.his) return { act: 'none' };
  if (stWorkSame(values, rec.written)) return { act: 'none' };
  if (!row) return { act: 'his' };
  // As Study wrote it, or as it was about to write it when a write was cut short: still Study's.
  const untouched = stWorkSame(rec.written, row.values) || (rec.pending && stWorkSame(rec.pending, row.values));
  if (!untouched) return { act: 'his' };
  const changed = Object.fromEntries(Object.entries(values).filter(([name, v]) => JSON.stringify(stWorkCellKey(name, v)) !== JSON.stringify(stWorkCellKey(name, stPlanCell(row.values, name)))));
  return Object.keys(changed).length ? { act: 'update', values: changed } : { act: 'none', settle: true };
}

/** Minutes as a person reads them: "25 min", "1 h", "1 h 5 min". */
function stWorkTimeWords(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

/**
 * Where a subject's minutes came from, from its Work Log's rows: for today
 * and for the week of today (Monday to Sunday, as the plan counts weeks), by
 * the row's Kind (its Tool when it has no Kind, "Other" when it has
 * neither). `localDate` turns a moment with a zone into the person's date.
 * Returns { rows: [{ name, today, week }] (the kinds with minutes this week,
 * the table's own kinds first, in its order), today, week } in minutes.
 */
function stWorkBreakdown(logRows, today, localDate = null) {
  const monday = stPlanAddDays(today, -stPlanWeekdayIndex(today));
  const sunday = stPlanAddDays(monday, 6);
  const by = new Map();
  let allToday = 0;
  let allWeek = 0;
  for (const r of logRows || []) {
    const v = (r && r.values) || {};
    const raw = stPlanCell(v, 'Date');
    const zoned = typeof raw === 'string' && /T.*(Z|[+-]\d{2}:?\d{2})$/.test(raw);
    const date = zoned && localDate ? localDate(raw) : stPlanDateOf(raw);
    const minutes = stPlanHours(stPlanCell(v, 'Minutes'));
    if (!date || !minutes || date < monday || date > sunday) continue;
    const name = stWorkCellKey('Kind', stPlanCell(v, 'Kind')) || stWorkCellKey('Tool', stPlanCell(v, 'Tool')) || 'Other';
    let k = by.get(name.toLowerCase());
    if (!k) { k = { name, today: 0, week: 0 }; by.set(name.toLowerCase(), k); }
    k.week += minutes;
    allWeek += minutes;
    if (date === today) { k.today += minutes; allToday += minutes; }
  }
  const order = ['questions', 'problems', 'cards', 'reading', 'discussion', 'notes'];
  const place = (k) => { const i = order.indexOf(k.name.toLowerCase()); return i < 0 ? order.length : i; };
  const rows = [...by.values()].sort((a, b) => (place(a) - place(b)) || a.name.localeCompare(b.name));
  return { rows, today: allToday, week: allWeek, monday, sunday };
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 20: DATA LAYER
// ═══════════════════════════════════════════════════════════════════════════════
//
// Database access, materials and ingest, banks and providers, the import
// parsers' IO. Every function takes and returns plain objects in the §4
// shapes (camelCase; JSON columns parsed on the way out) and none touches
// the DOM. The database wrapper `db` and `_emitDataChanged()` come from
// 00-header.js; the pure helpers (stHeadingsFromPages, stParseQuestionFile,
// stConceptState and the rest) from 10-model.js.
//
// Patterns copied from ext/flashcards/main.js SECTION 4 (row mapping,
// lastInsertRowid, _emitDataChanged after writes) and SECTION 6 (the PDF
// extractor through electronBridge().document.extractText, the canvas read
// through the 'canvas.getPageMarkdown' command, the workspace walk for the
// picker), renamed to st.

// ── Small helpers ───────────────────────────────────────────────────────────

/** Parse a JSON column, falling back when the cell is empty or corrupt. */
function stParseJson(text, fallback) {
  if (text == null || text === '') return fallback;
  try {
    const v = JSON.parse(text);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}

/** A JSON column value; '' for an empty object or array when `emptyAs` says so. */
function stJsonCol(value, fallback) {
  if (value == null) return fallback;
  try { return JSON.stringify(value); } catch { return fallback; }
}

/**
 * FNV-1a 32-bit over a string, as eight hex digits. A cheap content hash:
 * it only has to notice that a PDF changed since it was ingested, so the
 * cached text and the sections can be refreshed.
 */
function stHashText(text) {
  const s = String(text || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Integer id list for an IN (...) clause; [] when nothing usable. */
function stIdList(values) {
  if (!Array.isArray(values)) return [];
  return values.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n >= 0);
}

function stPlaceholders(list) {
  return list.map(() => '?').join(', ');
}

function stFileNameOf(fsPath) {
  return String(fsPath || '').split(/[\\/]/).pop() || '';
}

function stExtOf(nameOrPath) {
  const m = /\.([a-z0-9]+)$/i.exec(String(nameOrPath || ''));
  return m ? m[1].toLowerCase() : '';
}

// ── Row mapping ─────────────────────────────────────────────────────────────

function stRowToMaterial(row) {
  return {
    id: row.id,
    kind: row.kind,
    uri: row.uri,
    label: row.label,
    pageCount: row.page_count || 0,
    contentHash: row.content_hash || '',
    outline: stParseJson(row.outline_json, []),
    model: row.model || '',
    contextSetting: row.context_setting || 0,
    answerFormat: row.answer_format || '',
    createdAt: row.created_at || 0,
    lastStudiedAt: row.last_studied_at || 0,
  };
}

function stRowToSection(row) {
  return {
    id: row.id,
    materialId: row.material_id,
    title: row.title,
    pageFrom: row.page_from,
    pageTo: row.page_to,
    ord: row.ord,
    mappedAt: row.mapped_at || 0,
  };
}

function stRowToConcept(row) {
  return {
    id: row.id,
    materialId: row.material_id,
    sectionId: row.section_id || 0,
    title: row.title,
    summary: row.summary || '',
    page: row.page || 0,
    anchorQuote: row.anchor_quote || '',
    ord: row.ord || 0,
    mastery: row.mastery || 0,
    answers: row.answers || 0,
    misses: row.misses || 0,
    missStreak: row.miss_streak || 0,
    rightChooseAt: row.right_choose_at || 0,
    rightTypeAt: row.right_type_at || 0,
    lastAnsweredAt: row.last_answered_at || 0,
  };
}

function stRowToQuestion(row) {
  const numeric = stParseJson(row.numeric_json, null);
  return {
    id: row.id,
    materialId: row.material_id || 0,
    conceptId: row.concept_id || 0,
    format: row.format,
    stem: row.stem,
    options: stParseJson(row.options_json, []),
    answer: row.answer || '',
    explanation: row.explanation || '',
    rubric: stParseJson(row.rubric_json, []),
    rubricOrigin: row.rubric_origin || '',
    contradictions: stParseJson(row.contradictions_json, []),
    numeric: numeric && typeof numeric === 'object' ? numeric : null,
    sourcePage: row.source_page || 0,
    sourceQuote: row.source_quote || '',
    sourceUri: row.source_uri || '',
    origin: row.origin || 'generated',
    originLabel: row.origin_label || '',
    providerId: row.provider_id || '',
    providerRef: row.provider_ref || '',
    bankId: row.bank_id || 0,
    checks: stParseJson(row.checks_json, {}),
    difficulty: row.difficulty || '',
    hidden: !!row.hidden,
    edited: !!row.edited, marked: !!row.marked,
    runId: row.run_id || 0,
    model: row.model || '',
    createdAt: row.created_at || 0,
  };
}

function stRowToSession(row) {
  return {
    id: row.id,
    name: row.name,
    scope: stParseJson(row.scope_json, { kind: 'document', materialIds: [], label: '' }),
    mode: row.mode,
    answerFormat: row.answer_format,
    size: row.size || 20,
    model: row.model || '',
    numCtx: row.num_ctx || 0,
    startedAt: row.started_at || 0,
    finishedAt: row.finished_at || 0,
    position: row.position || 0,
    refreshes: row.refreshes || 0,
    seconds: row.seconds || 0,
  };
}

function stRowToSessionItem(row) {
  return {
    id: row.id,
    sessionId: row.session_id,
    questionId: row.question_id,
    draw: row.draw || 0,
    ord: row.ord,
    formatUsed: row.format_used || '',
    status: row.status || 'pending',
    chosen: row.chosen || '',
    typed: row.typed || '', draft: row.draft || '',
    verdict: stParseJson(row.verdict_json, null),
    retried: !!row.retried,
    answeredAt: row.answered_at || 0,
  };
}

function stRowToBank(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    path: row.path || '',
    providerId: row.provider_id || '',
    exam: row.exam || '',
    sitting: row.sitting || '',
    count: row.count || 0,
    importedAt: row.imported_at || 0,
  };
}

// ── Materials ───────────────────────────────────────────────────────────────

/** The materials a user added (PDFs and canvas pages). A bank's own hidden material (stBankMaterial) is left out. */
async function stListMaterials() {
  const rows = await db.all("SELECT * FROM st_materials WHERE kind != 'bank' ORDER BY last_studied_at DESC, label COLLATE NOCASE");
  return rows.map(stRowToMaterial);
}

async function stGetMaterial(id) {
  if (id == null) return null;
  const row = await db.get('SELECT * FROM st_materials WHERE id = ?', [id]);
  return row ? stRowToMaterial(row) : null;
}

/** Insert or refresh a material by (kind, uri). Returns the stored material. */
async function stUpsertMaterial({ kind, uri, label, pageCount = 0, contentHash = '', outline = [] }) {
  const outlineJson = stJsonCol(Array.isArray(outline) ? outline : [], '[]');
  const existing = await db.get('SELECT id FROM st_materials WHERE kind = ? AND uri = ?', [kind, uri]);
  let id;
  if (existing) {
    await db.run(
      'UPDATE st_materials SET label = ?, page_count = ?, content_hash = ?, outline_json = ? WHERE id = ?',
      [label, pageCount || 0, contentHash || '', outlineJson, existing.id],
    );
    id = existing.id;
  } else {
    const res = await db.run(
      'INSERT INTO st_materials (kind, uri, label, page_count, content_hash, outline_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [kind, uri, label, pageCount || 0, contentHash || '', outlineJson, stNow()],
    );
    id = res.lastInsertRowid;
  }
  _emitDataChanged();
  return stGetMaterial(id);
}

/** Remember the model, context and answer format chosen for a material. Undefined keys are left alone. */
async function stSetMaterialPrefs(id, { model, contextSetting, answerFormat } = {}) {
  const sets = [];
  const params = [];
  if (model !== undefined) { sets.push('model = ?'); params.push(String(model || '')); }
  if (contextSetting !== undefined) { sets.push('context_setting = ?'); params.push(Number(contextSetting) || 0); }
  if (answerFormat !== undefined) { sets.push('answer_format = ?'); params.push(String(answerFormat || '')); }
  if (!sets.length) return stGetMaterial(id);
  params.push(id);
  await db.run(`UPDATE st_materials SET ${sets.join(', ')} WHERE id = ?`, params);
  _emitDataChanged();
  return stGetMaterial(id);
}

async function stTouchMaterial(id, now) {
  await db.run('UPDATE st_materials SET last_studied_at = ? WHERE id = ?', [now || stNow(), id]);
  _emitDataChanged();
}

// ── Sections ────────────────────────────────────────────────────────────────

async function stListSections(materialId) {
  const rows = await db.all('SELECT * FROM st_sections WHERE material_id = ? ORDER BY ord, id', [materialId]);
  return rows.map(stRowToSection);
}

async function stGetSection(id) {
  if (!id) return null;
  const row = await db.get('SELECT * FROM st_sections WHERE id = ?', [id]);
  return row ? stRowToSection(row) : null;
}

/** Replace a material's sections with [{ title, pageFrom, pageTo }] in order. Returns the new rows. */
async function stReplaceSections(materialId, sections) {
  await db.run('DELETE FROM st_sections WHERE material_id = ?', [materialId]);
  const list = Array.isArray(sections) ? sections : [];
  for (let i = 0; i < list.length; i++) {
    const s = list[i] || {};
    await db.run(
      'INSERT INTO st_sections (material_id, title, page_from, page_to, ord) VALUES (?, ?, ?, ?, ?)',
      [materialId, String(s.title || `Pages ${s.pageFrom}-${s.pageTo}`), Number(s.pageFrom) || 1, Number(s.pageTo) || Number(s.pageFrom) || 1, i],
    );
  }
  _emitDataChanged();
  return stListSections(materialId);
}

async function stMarkSectionMapped(sectionId, now) {
  await db.run('UPDATE st_sections SET mapped_at = ? WHERE id = ?', [now || stNow(), sectionId]);
  _emitDataChanged();
}

/**
 * Store sections for a freshly ingested material: keep the existing rows
 * (and their mapped_at) when the new list has the same titles and pages,
 * replace them otherwise. A re-ingest of an unchanged PDF must not throw
 * away the concept maps it already built.
 */
async function stEnsureSections(materialId, sections) {
  const existing = await stListSections(materialId);
  const next = Array.isArray(sections) ? sections : [];
  const same = existing.length === next.length && existing.every((e, i) =>
    e.title === String(next[i].title || '') && e.pageFrom === Number(next[i].pageFrom) && e.pageTo === Number(next[i].pageTo));
  if (existing.length && same) return existing;
  return stReplaceSections(materialId, next);
}

// ── Concepts ────────────────────────────────────────────────────────────────

/**
 * Concepts by id, material and/or section. Any filter may be left out; all
 * left out lists everything. `ids` reaches a bank question's own concept,
 * which lives under its bank's hidden material.
 */
async function stListConcepts({ materialIds, sectionIds, ids } = {}) {
  const where = [];
  const params = [];
  if (Array.isArray(ids)) {
    const list = stIdList(ids);
    if (!list.length) return [];
    where.push(`id IN (${stPlaceholders(list)})`);
    params.push(...list);
  }
  const mids = stIdList(materialIds);
  const sids = stIdList(sectionIds);
  if (Array.isArray(materialIds)) {
    if (!mids.length) return [];
    where.push(`material_id IN (${stPlaceholders(mids)})`);
    params.push(...mids);
  }
  if (Array.isArray(sectionIds)) {
    if (!sids.length) return [];
    where.push(`section_id IN (${stPlaceholders(sids)})`);
    params.push(...sids);
  }
  const sql = `SELECT * FROM st_concepts${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY material_id, section_id, ord, id`;
  const rows = await db.all(sql, params);
  return rows.map(stRowToConcept);
}

async function stGetConcept(id) {
  if (!id) return null;
  const row = await db.get('SELECT * FROM st_concepts WHERE id = ?', [id]);
  return row ? stRowToConcept(row) : null;
}

/**
 * The concepts of chapters, resolved by page range: every concept of the
 * section's material whose page lies in the section, or that was filed
 * under it. A parent chapter so includes its subsections' concepts (each
 * concept is filed under the deepest section holding its page).
 */
async function stConceptsForSections(sectionIds) {
  const out = [];
  const seen = new Set();
  for (const sid of stIdList(sectionIds)) {
    const section = await stGetSection(sid);
    if (!section) continue;
    const rows = await db.all(
      'SELECT * FROM st_concepts WHERE material_id = ? AND ((page >= ? AND page <= ?) OR section_id = ?) ORDER BY section_id, ord, id',
      [section.materialId, section.pageFrom, section.pageTo, section.id],
    );
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(stRowToConcept(r));
    }
  }
  return out;
}

/** Insert [{ title, summary, page, anchorQuote, ord? }] under a section. Returns the stored concepts. */
async function stInsertConcepts(materialId, sectionId, concepts) {
  const list = Array.isArray(concepts) ? concepts : [];
  if (!list.length) return [];
  const base = await db.get('SELECT COALESCE(MAX(ord), -1) AS m FROM st_concepts WHERE material_id = ? AND section_id = ?', [materialId, sectionId || 0]);
  let ord = base && base.m != null && Number.isFinite(Number(base.m)) ? Number(base.m) : -1;
  const now = stNow();
  const ids = await db.runAll(list.map((c) => {
    ord += 1;
    return {
      sql: 'INSERT INTO st_concepts (material_id, section_id, title, summary, page, anchor_quote, ord, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      params: [materialId, sectionId || 0, String(c.title || '').trim(), String(c.summary || '').trim(), Number(c.page) || 0, String(c.anchorQuote || ''), Number.isInteger(c.ord) ? c.ord : ord, now],
    };
  }));
  _emitDataChanged();
  const rows = await db.all(`SELECT * FROM st_concepts WHERE id IN (${stPlaceholders(ids)}) ORDER BY ord, id`, ids);
  return rows.map(stRowToConcept);
}

/** Write a concept's text and mastery state back (the pure stApplyAnswer result). */
async function stUpdateConcept(concept) {
  await db.run(
    `UPDATE st_concepts SET title = ?, summary = ?, page = ?, anchor_quote = ?, mastery = ?, answers = ?, misses = ?,
       miss_streak = ?, right_choose_at = ?, right_type_at = ?, last_answered_at = ? WHERE id = ?`,
    [
      String(concept.title || ''), String(concept.summary || ''), Number(concept.page) || 0, String(concept.anchorQuote || ''),
      Number(concept.mastery) || 0, Number(concept.answers) || 0, Number(concept.misses) || 0,
      Number(concept.missStreak) || 0, Number(concept.rightChooseAt) || 0, Number(concept.rightTypeAt) || 0,
      Number(concept.lastAnsweredAt) || 0, concept.id,
    ],
  );
  _emitDataChanged();
}

// ── Questions ───────────────────────────────────────────────────────────────

/**
 * Questions by material, concept, format or bank. Hidden questions are left
 * out unless includeHidden. An empty id list means "none", not "all".
 */
async function stListQuestions({ materialIds, conceptIds, formats, includeHidden = false, bankIds } = {}) {
  const where = [];
  const params = [];
  if (Array.isArray(materialIds)) {
    const ids = stIdList(materialIds);
    if (!ids.length) return [];
    where.push(`material_id IN (${stPlaceholders(ids)})`);
    params.push(...ids);
  }
  if (Array.isArray(conceptIds)) {
    const ids = stIdList(conceptIds);
    if (!ids.length) return [];
    where.push(`concept_id IN (${stPlaceholders(ids)})`);
    params.push(...ids);
  }
  if (Array.isArray(bankIds)) {
    const ids = stIdList(bankIds);
    if (!ids.length) return [];
    where.push(`bank_id IN (${stPlaceholders(ids)})`);
    params.push(...ids);
  }
  if (Array.isArray(formats) && formats.length) {
    const list = formats.map((f) => String(f));
    where.push(`format IN (${stPlaceholders(list)})`);
    params.push(...list);
  }
  if (!includeHidden) where.push('hidden = 0');
  const sql = `SELECT * FROM st_questions${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY concept_id, id`;
  const rows = await db.all(sql, params);
  return rows.map(stRowToQuestion);
}

async function stGetQuestion(id) {
  if (!id) return null;
  const row = await db.get('SELECT * FROM st_questions WHERE id = ?', [id]);
  return row ? stRowToQuestion(row) : null;
}

const ST_QUESTION_COLS = [
  'material_id', 'concept_id', 'format', 'stem', 'options_json', 'answer', 'explanation', 'rubric_json', 'rubric_origin',
  'contradictions_json', 'numeric_json', 'source_page', 'source_quote', 'source_uri', 'origin', 'origin_label',
  'provider_id', 'provider_ref', 'bank_id', 'checks_json', 'difficulty', 'hidden', 'edited', 'run_id', 'model', 'created_at',
];

function stQuestionParams(q, now) {
  return [
    Number(q.materialId) || 0,
    Number(q.conceptId) || 0,
    String(q.format || 'short'),
    String(q.stem || '').trim(),
    stJsonCol(Array.isArray(q.options) ? q.options : [], '[]'),
    q.answer == null ? '' : String(q.answer),
    String(q.explanation || ''),
    stJsonCol(Array.isArray(q.rubric) ? q.rubric : [], '[]'),
    String(q.rubricOrigin || ''),
    stJsonCol(Array.isArray(q.contradictions) ? q.contradictions : [], '[]'),
    q.numeric && typeof q.numeric === 'object' ? stJsonCol(q.numeric, '') : '',
    Number(q.sourcePage) || 0,
    String(q.sourceQuote || ''),
    String(q.sourceUri || ''),
    String(q.origin || 'generated'),
    String(q.originLabel || ''),
    String(q.providerId || ''),
    String(q.providerRef || ''),
    Number(q.bankId) || 0,
    stJsonCol(q.checks && typeof q.checks === 'object' ? q.checks : {}, '{}'),
    String(q.difficulty || ''),
    q.hidden ? 1 : 0,
    q.edited ? 1 : 0,
    Number(q.runId) || 0,
    String(q.model || ''),
    Number(q.createdAt) || now,
  ];
}

/** Insert StQuestion-shaped objects (no id). Returns the stored questions, in order. */
async function stInsertQuestions(questions) {
  const list = Array.isArray(questions) ? questions : [];
  if (!list.length) return [];
  const now = stNow();
  const sql = `INSERT INTO st_questions (${ST_QUESTION_COLS.join(', ')}) VALUES (${stPlaceholders(ST_QUESTION_COLS)})`;
  const ids = await db.runAll(list.map((q) => ({ sql, params: stQuestionParams(q, now) })));
  _emitDataChanged();
  const rows = await db.all(`SELECT * FROM st_questions WHERE id IN (${stPlaceholders(ids)})`, ids);
  const byId = new Map(rows.map((r) => [r.id, stRowToQuestion(r)]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

/** Write a full StQuestion back (every editable column). */
async function stUpdateQuestion(q) {
  const cols = ST_QUESTION_COLS.filter((c) => c !== 'created_at');
  const params = stQuestionParams(q, stNow()).slice(0, cols.length);
  params.push(q.id);
  await db.run(`UPDATE st_questions SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, params);
  _emitDataChanged();
}

/** Thumbs down: hide the question and log why. */
async function stHideQuestion(id, reason = '') {
  await db.run('UPDATE st_questions SET hidden = 1 WHERE id = ?', [id]);
  await stRecordFeedback(id, reason);
}

async function stRecordFeedback(questionId, reason = '') {
  await db.run('INSERT INTO st_feedback (question_id, reason, at) VALUES (?, ?, ?)', [questionId, String(reason || ''), stNow()]);
  _emitDataChanged();
}

// ── Runs ────────────────────────────────────────────────────────────────────

async function stStartRun({ materialId, sectionId = 0, model = '', numCtx = 0 }) {
  const res = await db.run(
    'INSERT INTO st_runs (material_id, section_id, model, num_ctx, started_at) VALUES (?, ?, ?, ?, ?)',
    [Number(materialId) || 0, Number(sectionId) || 0, String(model || ''), Number(numCtx) || 0, stNow()],
  );
  _emitDataChanged();
  return res.lastInsertRowid;
}

async function stFinishRun(id, { status = 'done', written = 0, kept = 0, dropped = {}, error = '' } = {}) {
  await db.run(
    'UPDATE st_runs SET finished_at = ?, status = ?, written = ?, kept = ?, dropped_json = ?, error = ? WHERE id = ?',
    [stNow(), String(status), Number(written) || 0, Number(kept) || 0, stJsonCol(dropped || {}, '{}'), String(error || ''), id],
  );
  _emitDataChanged();
}

// ── Sessions ────────────────────────────────────────────────────────────────

async function stCreateSession({ name, scope, mode, answerFormat, size, model = '', numCtx = 0 }) {
  const res = await db.run(
    'INSERT INTO st_sessions (name, scope_json, mode, answer_format, size, model, num_ctx, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [String(name || 'Session'), stJsonCol(scope || {}, '{}'), String(mode || 'practice'), String(answerFormat || 'mixed'), Number(size) || 20, String(model || ''), Number(numCtx) || 0, stNow()],
  );
  _emitDataChanged();
  return stGetSession(res.lastInsertRowid);
}

async function stGetSession(id) {
  if (id == null) return null;
  const row = await db.get('SELECT * FROM st_sessions WHERE id = ?', [id]);
  return row ? stRowToSession(row) : null;
}

/** Sessions newest first; `open` true keeps only unfinished ones, false only finished. */
async function stListSessions({ open } = {}) {
  const where = open === true ? ' WHERE finished_at = 0' : open === false ? ' WHERE finished_at > 0' : '';
  const rows = await db.all(`SELECT * FROM st_sessions${where} ORDER BY started_at DESC`);
  return rows.map(stRowToSession);
}

const ST_SESSION_PATCH_COLS = {
  name: (v) => ['name', String(v || '')],
  scope: (v) => ['scope_json', stJsonCol(v || {}, '{}')],
  mode: (v) => ['mode', String(v || '')],
  answerFormat: (v) => ['answer_format', String(v || '')],
  size: (v) => ['size', Number(v) || 20],
  model: (v) => ['model', String(v || '')],
  numCtx: (v) => ['num_ctx', Number(v) || 0],
  finishedAt: (v) => ['finished_at', Number(v) || 0],
  position: (v) => ['position', Number(v) || 0],
  refreshes: (v) => ['refreshes', Number(v) || 0],
  seconds: (v) => ['seconds', Number(v) || 0],
};

async function stUpdateSession(id, patch = {}) {
  const sets = [];
  const params = [];
  for (const [key, map] of Object.entries(ST_SESSION_PATCH_COLS)) {
    if (patch[key] === undefined) continue;
    const [col, val] = map(patch[key]);
    sets.push(`${col} = ?`);
    params.push(val);
  }
  if (!sets.length) return stGetSession(id);
  params.push(id);
  await db.run(`UPDATE st_sessions SET ${sets.join(', ')} WHERE id = ?`, params);
  _emitDataChanged();
  return stGetSession(id);
}

async function stDeleteSession(id) {
  await db.run('DELETE FROM st_session_items WHERE session_id = ?', [id]);
  await db.run('DELETE FROM st_sessions WHERE id = ?', [id]);
  _emitDataChanged();
}

/**
 * Remove a material and everything made from it: sections and concepts
 * (cascade), its questions, its runs, and every session whose scope was
 * only this material (a session over several materials keeps its rows;
 * its questions from this material are simply gone from future draws).
 */
async function stDeleteMaterial(id) {
  const mid = Number(id);
  if (!Number.isFinite(mid) || mid <= 0) return;
  const sessions = await db.all('SELECT id, scope_json FROM st_sessions', []);
  for (const row of sessions) {
    let scope = null;
    try { scope = JSON.parse(row.scope_json || '{}'); } catch { scope = null; }
    const ids = Array.isArray(scope?.materialIds) ? scope.materialIds.map(Number) : [];
    if (ids.length && ids.every((x) => x === mid)) {
      await db.run('DELETE FROM st_session_items WHERE session_id = ?', [row.id]);
      await db.run('DELETE FROM st_sessions WHERE id = ?', [row.id]);
    }
  }
  await db.run('DELETE FROM st_answers WHERE concept_id IN (SELECT id FROM st_concepts WHERE material_id = ?)', [mid]);
  await db.run('DELETE FROM st_questions WHERE material_id = ?', [mid]);
  await db.run('DELETE FROM st_runs WHERE material_id = ?', [mid]);
  await db.run('DELETE FROM st_concepts WHERE material_id = ?', [mid]);
  await db.run('DELETE FROM st_sections WHERE material_id = ?', [mid]);
  await db.run('DELETE FROM st_materials WHERE id = ?', [mid]);
  _stTextCache.delete(`${mid}:`);
  for (const k of [..._stTextCache.keys()]) if (k.startsWith(`${mid}:`)) _stTextCache.delete(k);
  _emitDataChanged();
}

// ── Session items ───────────────────────────────────────────────────────────

/** Append a draw's questions to a session, in order. `formats[i]` is the format item i is answered in. */
async function stAddSessionItems(sessionId, draw, questionIds, formats = []) {
  const ids = stIdList(questionIds);
  if (!ids.length) return [];
  const base = await db.get('SELECT COALESCE(MAX(ord), -1) AS m FROM st_session_items WHERE session_id = ?', [sessionId]);
  let ord = base && base.m != null && Number.isFinite(Number(base.m)) ? Number(base.m) : -1;
  const inserted = [];
  for (let i = 0; i < ids.length; i++) {
    ord += 1;
    const res = await db.run(
      'INSERT INTO st_session_items (session_id, question_id, draw, ord, format_used) VALUES (?, ?, ?, ?, ?)',
      [sessionId, ids[i], Number(draw) || 0, ord, String((formats && formats[i]) || '')],
    );
    inserted.push(res.lastInsertRowid);
  }
  _emitDataChanged();
  const rows = await db.all(`SELECT * FROM st_session_items WHERE id IN (${stPlaceholders(inserted)}) ORDER BY ord`, inserted);
  return rows.map(stRowToSessionItem);
}

async function stListSessionItems(sessionId) {
  const rows = await db.all('SELECT * FROM st_session_items WHERE session_id = ? ORDER BY draw, ord, id', [sessionId]);
  return rows.map(stRowToSessionItem);
}

async function stAnswerItem(itemId, { status, chosen, typed, verdict, retried, formatUsed } = {}, now) {
  const sets = ['answered_at = ?'];
  const params = [now || stNow()];
  if (status !== undefined) { sets.push('status = ?'); params.push(String(status)); }
  if (chosen !== undefined) { sets.push('chosen = ?'); params.push(chosen == null ? '' : String(chosen)); }
  if (typed !== undefined) { sets.push('typed = ?'); params.push(String(typed || '')); }
  if (verdict !== undefined) { sets.push('verdict_json = ?'); params.push(verdict ? stJsonCol(verdict, '') : ''); }
  if (retried !== undefined) { sets.push('retried = ?'); params.push(retried ? 1 : 0); }
  if (formatUsed !== undefined) { sets.push('format_used = ?'); params.push(String(formatUsed || '')); }
  params.push(itemId);
  await db.run(`UPDATE st_session_items SET ${sets.join(', ')} WHERE id = ?`, params);
  _emitDataChanged();
}

async function stLogAnswer({ questionId, conceptId = 0, sessionId = 0, formatUsed, correct, rating = 0, retried = false }, now) {
  const res = await db.run(
    'INSERT INTO st_answers (question_id, concept_id, session_id, format_used, correct, rating, retried, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [Number(questionId) || 0, Number(conceptId) || 0, Number(sessionId) || 0, String(formatUsed || ''), correct ? 1 : 0, Number(rating) || 0, retried ? 1 : 0, now || stNow()],
  );
  _emitDataChanged();
  return res.lastInsertRowid;
}

async function stListAnswers({ conceptId, questionId, sessionId, limit = 200 } = {}) {
  const where = [];
  const params = [];
  if (conceptId) { where.push('concept_id = ?'); params.push(conceptId); }
  if (questionId) { where.push('question_id = ?'); params.push(questionId); }
  if (sessionId) { where.push('session_id = ?'); params.push(sessionId); }
  params.push(limit);
  const rows = await db.all(`SELECT * FROM st_answers${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY at DESC LIMIT ?`, params);
  return rows.map((r) => ({
    id: r.id, questionId: r.question_id, conceptId: r.concept_id, sessionId: r.session_id,
    formatUsed: r.format_used, correct: !!r.correct, rating: r.rating || 0, retried: !!r.retried, at: r.at,
  }));
}

// ── Banks ───────────────────────────────────────────────────────────────────

async function stListBanks() {
  const rows = await db.all('SELECT * FROM st_banks ORDER BY imported_at DESC');
  return rows.map(stRowToBank);
}

async function stGetBank(id) {
  if (!id) return null;
  const row = await db.get('SELECT * FROM st_banks WHERE id = ?', [id]);
  return row ? stRowToBank(row) : null;
}

async function stInsertBank(bank) {
  const res = await db.run(
    'INSERT INTO st_banks (name, kind, path, provider_id, exam, sitting, count, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [String(bank.name || 'Bank'), String(bank.kind || 'file'), String(bank.path || ''), String(bank.providerId || ''), String(bank.exam || ''), String(bank.sitting || ''), Number(bank.count) || 0, stNow()],
  );
  _emitDataChanged();
  return stGetBank(res.lastInsertRowid);
}

async function stSetBankCount(id, count) {
  await db.run('UPDATE st_banks SET count = ? WHERE id = ?', [Number(count) || 0, id]);
  _emitDataChanged();
}

/**
 * Delete a bank, the questions it brought in, their own concepts and every
 * session whose scope was only this bank (it has nothing left to draw, as
 * stDeleteMaterial does for a material). Answers stay in st_answers (history).
 */
async function stDeleteBank(id) {
  const bid = Number(id);
  for (const row of await db.all('SELECT id, scope_json FROM st_sessions', [])) {
    const scope = stParseJson(row.scope_json, {}) || {};
    const ids = Array.isArray(scope.bankIds) ? scope.bankIds.map(Number) : [];
    if (scope.kind === 'bank' && ids.length && ids.every((x) => x === bid)) {
      await db.run('DELETE FROM st_session_items WHERE session_id = ?', [row.id]);
      await db.run('DELETE FROM st_sessions WHERE id = ?', [row.id]);
    }
  }
  await db.run('DELETE FROM st_questions WHERE bank_id = ?', [id]);
  await stDeleteBankMaterial(id);
  await db.run('DELETE FROM st_banks WHERE id = ?', [id]);
  _emitDataChanged();
}

/**
 * The hidden material a bank's own concepts live under (kind 'bank', uri
 * 'bank:<id>'). st_concepts.material_id references st_materials and the
 * app's database enforces foreign keys, so a concept cannot hang off
 * material 0; stListMaterials leaves these out.
 */
async function stBankMaterial(bankId) {
  const uri = `bank:${Number(bankId) || 0}`;
  const row = await db.get("SELECT * FROM st_materials WHERE kind = 'bank' AND uri = ?", [uri]);
  if (row) return stRowToMaterial(row);
  const bank = await stGetBank(bankId);
  const res = await db.run(
    'INSERT INTO st_materials (kind, uri, label, page_count, content_hash, outline_json, created_at) VALUES (?, ?, ?, 0, \'\', \'[]\', ?)',
    ['bank', uri, String((bank && bank.name) || 'Question bank'), stNow()],
  );
  return stGetMaterial(res.lastInsertRowid);
}

async function stDeleteBankMaterial(bankId) {
  const row = await db.get("SELECT id FROM st_materials WHERE kind = 'bank' AND uri = ?", [`bank:${Number(bankId) || 0}`]);
  if (!row) return;
  await db.run('DELETE FROM st_concepts WHERE material_id = ?', [row.id]);
  await db.run('DELETE FROM st_materials WHERE id = ?', [row.id]);
}

/**
 * Give every bank question that has no concept one of its own, made on
 * first use: titled by its origin label or its stem, anchored to its
 * source page and quote, under its bank's hidden material. The question's
 * concept_id is updated, so mastery, draws and results work as for a
 * concept of the reading. Mutates and returns the questions.
 */
async function stEnsureBankConcepts(questions) {
  const list = Array.isArray(questions) ? questions : [];
  const materials = new Map();
  const pending = [];
  for (const q of list) {
    if (!q || q.conceptId) continue;
    const bankId = Number(q.bankId) || 0;
    if (!materials.has(bankId)) materials.set(bankId, await stBankMaterial(bankId));
    const material = materials.get(bankId);
    if (!material) continue;
    pending.push({
      q,
      sql: 'INSERT INTO st_concepts (material_id, section_id, title, summary, page, anchor_quote, ord, created_at) VALUES (?, 0, ?, \'\', ?, ?, ?, ?)',
      params: [material.id, stBankConceptTitle(q), Number(q.sourcePage) || 0, String(q.sourceQuote || ''), Number(q.id) || 0, stNow()],
    });
  }
  if (!pending.length) return list;
  const ids = await db.runAll(pending);
  await db.runAll(pending.map(({ q }, i) => ({ sql: 'UPDATE st_questions SET concept_id = ? WHERE id = ?', params: [ids[i], q.id] })));
  pending.forEach(({ q }, i) => { q.conceptId = ids[i]; });
  _emitDataChanged();
  return list;
}

// ── Material text ───────────────────────────────────────────────────────────

/** Extracted text per material id + content hash. A few entries; a long PDF is about a megabyte. */
const _stTextCache = new Map();
const ST_TEXT_CACHE_MAX = 8;

function stTextCacheKey(material) {
  return `${material.id}:${material.contentHash || ''}`;
}

function stTextCachePut(key, value) {
  if (_stTextCache.size >= ST_TEXT_CACHE_MAX) {
    const oldest = _stTextCache.keys().next().value;
    if (oldest !== undefined) _stTextCache.delete(oldest);
  }
  _stTextCache.set(key, value);
}

/** Extract a PDF's text. Copy of fcExtractDocument, keeping pageTexts and the outline. */
async function stExtractPdf(fsPath) {
  const electron = electronBridge();
  if (!electron || !electron.document || !electron.document.extractText) {
    throw new Error('Document extraction is not available in this build. Open the PDF in the desktop app.');
  }
  const result = await electron.document.extractText(fsPath);
  if (result && result.error) throw new Error(result.error.message || 'The document could not be read.');
  const text = String(result && result.text || '').trim();
  if (text.length < 200) {
    throw new Error(text.length === 0
      ? 'No text was found in that document. If it is a scanned PDF, run OCR on it first.'
      : `Only ${text.length} characters of text could be read from that document. It looks scanned; run OCR on it first.`);
  }
  const pageTexts = Array.isArray(result.pageTexts) && result.pageTexts.length ? result.pageTexts.map((p) => String(p || '')) : [text];
  const pageCount = Number(result.metadata && result.metadata.pageCount) || pageTexts.length;
  const outline = Array.isArray(result.outline) ? result.outline : [];
  const meta = (result && result.metadata) || {};
  const metadataTitle = String(meta.title || meta.Title || (meta.info && meta.info.Title) || result.title || '').trim();
  return { text, pageTexts, pageCount, outline, metadataTitle };
}

/** Read a canvas page as markdown through the core command. Copy of fcReadCanvasPage. */
async function stReadCanvasPage(pageId) {
  const result = await _api.commands.executeCommand('canvas.getPageMarkdown', pageId);
  if (!result || !result.markdown) throw new Error('That canvas page could not be read. Pick a page with written notes.');
  const text = String(result.markdown).trim();
  if (text.length < 120) {
    throw new Error(`Only ${text.length} characters could be read from "${result.title || 'that page'}". Pick a page with written notes.`);
  }
  return { text, title: result.title || 'Untitled' };
}

/**
 * The material's text: { pageTexts, text, pageCount }. PDFs through the
 * extractor, canvas pages through the canvas command, notes files in parts
 * (22-text-material.js), banks empty. Cached in
 * memory per material id and content hash.
 */
async function stMaterialText(material) {
  if (!material) return { pageTexts: [], text: '', pageCount: 0 };
  const key = stTextCacheKey(material);
  const hit = _stTextCache.get(key);
  if (hit) return hit;
  let value;
  if (material.kind === 'pdf') {
    const ex = await stExtractPdf(stFsPathOf(material.uri));
    value = { pageTexts: ex.pageTexts, text: ex.text, pageCount: ex.pageCount };
  } else if (material.kind === 'canvas') {
    const page = await stReadCanvasPage(material.uri);
    value = { pageTexts: [page.text], text: page.text, pageCount: 1 };
  } else value = material.kind === 'text' ? await stTextMaterialText(material) : { pageTexts: [], text: '', pageCount: 0 };
  stTextCachePut(key, value);
  return value;
}

// ── Ingest ──────────────────────────────────────────────────────────────────

/** Sections as [{ title, pageFrom, pageTo, level }] clamped to the page count; one whole-document section when nothing usable came back. */
function stNormalizeSections(sections, pageCount) {
  const total = Math.max(1, Number(pageCount) || 1);
  const out = [];
  for (const s of Array.isArray(sections) ? sections : []) {
    if (!s) continue;
    const from = Math.min(total, Math.max(1, Math.round(Number(s.pageFrom) || 1)));
    const to = Math.min(total, Math.max(from, Math.round(Number(s.pageTo) || from)));
    const title = String(s.title || '').trim() || `Pages ${from} to ${to}`;
    out.push({ title, pageFrom: from, pageTo: to, level: Number(s.level) || 0 });
  }
  if (!out.length) out.push({ title: total > 1 ? `Pages 1 to ${total}` : 'Page 1', pageFrom: 1, pageTo: total, level: 0 });
  return out;
}

/**
 * Ingest a PDF: extract, hash, find its sections (the PDF outline when the
 * extractor returns one, else the numbered-heading heuristic over the page
 * texts), store the material and its sections. Returns the material.
 */
async function stIngestPdf(fsPath) {
  const path = stFsPathOf(fsPath);
  const ex = await stExtractPdf(path);
  const contentHash = stHashText(ex.text);
  const raw = ex.outline.length
    ? stSectionsFromOutline(ex.outline, ex.pageCount)
    : stHeadingsFromPages(ex.pageTexts);
  const sections = stNormalizeSections(raw, ex.pageCount);
  const uri = stUriOf(path);
  // An existing material keeps its label; a new one is named by the PDF's
  // title, else its file name made readable (stMaterialLabelFor).
  const prior = await db.get("SELECT label FROM st_materials WHERE kind = 'pdf' AND uri = ?", [uri]);
  const material = await stUpsertMaterial({
    kind: 'pdf',
    uri,
    label: prior && prior.label ? prior.label : stMaterialLabelFor(stFileNameOf(path), ex.metadataTitle),
    pageCount: ex.pageCount,
    contentHash,
    outline: sections,
  });
  await stEnsureSections(material.id, sections);
  stTextCachePut(stTextCacheKey(material), { pageTexts: ex.pageTexts, text: ex.text, pageCount: ex.pageCount });
  return material;
}

/** Ingest a canvas page as a one-page material with one section. */
async function stIngestCanvasPage(pageId) {
  const page = await stReadCanvasPage(pageId);
  const contentHash = stHashText(page.text);
  const sections = [{ title: page.title, pageFrom: 1, pageTo: 1, level: 0 }];
  const material = await stUpsertMaterial({
    kind: 'canvas',
    uri: String(pageId),
    label: page.title,
    pageCount: 1,
    contentHash,
    outline: sections,
  });
  await stEnsureSections(material.id, sections);
  stTextCachePut(stTextCacheKey(material), { pageTexts: [page.text], text: page.text, pageCount: 1 });
  return material;
}

/** The FileType.Directory value of api.workspace.fs.readdir entries. */
const ST_FS_DIRECTORY = 2;

/**
 * Quick pick over every .pdf under the workspace folders. Walks
 * api.workspace.fs.readdir, skipping dot folders and node_modules, capped at
 * a few thousand entries. Returns the chosen fsPath or null.
 */
async function stPickWorkspacePdf() {
  const folders = (_api.workspace && _api.workspace.workspaceFolders) || [];
  const fs = _api.workspace && _api.workspace.fs;
  if (!folders.length || !fs || typeof fs.readdir !== 'function') {
    await _api.window.showInformationMessage('Open a workspace folder first.');
    return null;
  }
  const MAX = 3000;
  const found = [];
  const walk = async (dirUri, rel, depth) => {
    if (depth > 12 || found.length >= MAX) return;
    let entries;
    try { entries = await fs.readdir(dirUri); } catch { return; }
    for (const ent of entries || []) {
      if (found.length >= MAX) return;
      const name = String(ent.name || '');
      if (!name || name.startsWith('.') || name === 'node_modules') continue;
      const childUri = `${dirUri.replace(/\/$/, '')}/${name}`;
      const childRel = rel ? `${rel}/${name}` : name;
      if (ent.type === ST_FS_DIRECTORY) await walk(childUri, childRel, depth + 1);
      else if (stExtOf(name) === 'pdf') found.push({ name, rel: childRel, uri: childUri });
    }
  };
  for (const folder of folders) {
    const prefix = folders.length > 1 ? folder.name : '';
    await walk(String(folder.uri), prefix, 0);
  }
  if (!found.length) {
    await _api.window.showInformationMessage('No PDFs were found in this workspace.');
    return null;
  }
  found.sort((a, b) => a.rel.localeCompare(b.rel));
  const pick = await _api.window.showQuickPick(
    found.map((f) => ({ label: f.name, description: f.rel })),
    { placeholder: `Study which PDF? (${found.length} found)`, matchOnDescription: true },
  );
  if (!pick) return null;
  const chosen = found.find((f) => f.name === pick.label && f.rel === pick.description);
  return chosen ? stFsPathOf(chosen.uri) : null;
}

// ── Imports ─────────────────────────────────────────────────────────────────

const ST_IMPORT_KINDS = { essay: 'essay', short: 'short', mc: 'mc', numeric: 'numeric', formula: 'formula', cloze: 'cloze', quant: 'short', qual: 'essay', other: 'essay' };

/** "CAS Exam 7 · 2019 Fall · Q5(b)" from the pieces an import carries. */
function stOriginLabel({ exam, sitting, number, part, paper, label } = {}) {
  if (label) return String(label);
  const parts = [];
  if (exam) parts.push(String(exam));
  else if (paper) parts.push(String(paper));
  if (sitting) parts.push(String(sitting));
  if (number != null && number !== '') parts.push(`Q${number}${part ? `(${part})` : ''}`);
  return parts.join(' · ');
}

/** The import keys kept in providerRef JSON, so report matching can read them back (stQuestionKeys). */
const ST_IMPORT_META_KEYS = ['exam', 'sitting', 'number', 'part', 'paper', 'source'];

/**
 * providerRef for an imported or provider question: JSON of the unknown
 * columns, the import keys, and a provider's own `ref` (stProviderRefOf
 * reads it back for the provider's open). '' when there is nothing to keep.
 */
function stImportProviderRef(raw, ref) {
  const out = {};
  const extras = stQuestionMeta({ providerRef: raw.providerRef != null ? raw.providerRef : (raw.extra && typeof raw.extra === 'object' ? raw.extra : '') });
  Object.assign(out, extras);
  for (const k of ST_IMPORT_META_KEYS) {
    const v = raw[k];
    if (v == null || String(v).trim() === '') continue;
    out[k] = k === 'part' ? String(v).trim().toLowerCase() : String(v).trim();
  }
  if (ref != null && ref !== '') out.ref = String(ref);
  return Object.keys(out).length ? JSON.stringify(out) : '';
}

/** A parsed import entry (§7) as an StQuestion-shaped insert. */
function stImportedToQuestion(raw, { origin, bankId, sourceUri, providerId = '', ref = '' }) {
  const kind = String(raw.format || raw.kind || '').toLowerCase();
  let format = ST_IMPORT_KINDS[kind] || 'essay';
  const options = Array.isArray(raw.options) ? raw.options.map((o) => String(o)) : [];
  if (format === 'mc' && options.length < 2) format = 'short';
  const rubric = stNormalizeRubric(raw.rubric);
  return {
    materialId: 0,
    conceptId: 0,
    format,
    stem: String(raw.stem || raw.question || '').trim(),
    options,
    answer: raw.answer == null ? '' : String(raw.answer),
    explanation: String(raw.explanation || ''),
    rubric,
    rubricOrigin: rubric.length ? String(raw.rubricOrigin || 'source') : '',
    contradictions: Array.isArray(raw.contradictions) ? raw.contradictions.map((c) => String(c)) : [],
    numeric: null,
    sourcePage: Number(raw.sourcePage || raw.page) || 0,
    sourceQuote: String(raw.sourceQuote || ''),
    sourceUri: String(raw.sourceUri || sourceUri || ''),
    origin: String(raw.origin || origin),
    originLabel: raw.originLabel ? String(raw.originLabel) : stOriginLabel(raw),
    providerId,
    providerRef: stImportProviderRef(raw, ref),
    bankId,
    checks: {},
    difficulty: '',
    hidden: false,
    edited: false,
  };
}

/** Read a workspace file as text through api.workspace.fs. */
async function stReadWorkspaceFile(fsPath) {
  const fs = _api.workspace && _api.workspace.fs;
  if (!fs || typeof fs.readFile !== 'function') throw new Error('Workspace file access is not available in this build.');
  const res = await fs.readFile(stUriOf(stFsPathOf(fsPath)));
  return typeof res === 'string' ? res : String((res && res.content) || '');
}

/** Import a question file (.md, .csv, .tsv, .json) as a bank. Returns { bank, inserted }. */
async function stImportQuestionFile(fsPath) {
  const path = stFsPathOf(fsPath);
  const ext = stExtOf(path);
  if (!['md', 'csv', 'tsv', 'json', 'txt'].includes(ext)) {
    throw new Error('Pick a Markdown, CSV, TSV or JSON file of questions.');
  }
  const text = await stReadWorkspaceFile(path);
  const parsed = stParseQuestionFile(text, ext) || { questions: [], skipped: 0 };
  const entries = Array.isArray(parsed.questions) ? parsed.questions : [];
  if (!entries.length) throw new Error('No questions were found in that file. Each question needs question text: a Q: line or a **Question** block in Markdown, a question column in CSV or TSV, or a question field in JSON.');
  const bank = await stInsertBank({ name: stMaterialLabelFor(stFileNameOf(path), ''), kind: 'file', path, count: entries.length });
  const sourceUri = stUriOf(path);
  const rows = entries
    .map((raw) => stImportedToQuestion(raw, { origin: 'imported', bankId: bank.id, sourceUri }))
    .filter((q) => q.stem);
  const inserted = await stInsertQuestions(rows);
  await stSetBankCount(bank.id, inserted.length);
  return { bank: await stGetBank(bank.id), inserted: inserted.length, skipped: Number(parsed.skipped) || 0 };
}

/**
 * Import an examiner's report: extract its pages, parse the entries, match
 * them to the bank questions by exam, sitting, number and part, and write
 * each matched question's rubric and contradictions (origin 'report') with
 * the report as its source. Returns { bank, matched, unmatched }.
 */
async function stImportExaminerReport(fsPath, { modelId } = {}) {
  const path = stFsPathOf(fsPath);
  const ex = await stExtractPdf(path);
  const report = stParseExaminerReport(ex.pageTexts) || { exam: '', sitting: '', questions: [] };
  const entries = Array.isArray(report.questions) ? report.questions : [];
  if (!entries.length) throw new Error('No question entries were found in that report. Check that it is a CAS examiner\'s report PDF.');
  const bank = await stInsertBank({ name: stMaterialLabelFor(stFileNameOf(path), ''), kind: 'report', path, exam: report.exam || '', sitting: report.sitting || '', count: entries.length });
  const candidates = (await stListQuestions({ includeHidden: true })).filter((q) => q.origin !== 'generated');
  const matches = stMatchReportToQuestions(report, candidates) || [];
  const reportUri = stUriOf(path);
  // One question can be named by several entries (a whole Q5 against parts
  // a and b): its rubric is made from all of them together.
  const byQuestion = new Map();
  for (const m of matches) {
    if (!m || !m.entry) continue;
    if (!byQuestion.has(m.questionId)) byQuestion.set(m.questionId, []);
    byQuestion.get(m.questionId).push(m.entry);
  }
  let matched = 0;
  for (const [questionId, list] of byQuestion) {
    const q = candidates.find((c) => c.id === questionId);
    if (!q) continue;
    const entry = list.length === 1 ? list[0] : {
      number: list[0].number,
      part: '',
      sampleAnswer: list.map((e) => `${e.part ? `Part ${e.part}: ` : ''}${e.sampleAnswer || ''}`.trim()).filter(Boolean).join('\n\n'),
      commonErrors: list.map((e) => String(e.commonErrors || '').trim()).filter(Boolean).join('\n\n'),
      page: list[0].page,
    };
    const derived = await stRubricFromReport(entry, { modelId });
    if (!derived || !derived.rubric || !derived.rubric.length) continue;
    q.rubric = derived.rubric;
    q.contradictions = Array.isArray(derived.contradictions) ? derived.contradictions : [];
    q.rubricOrigin = 'report';
    q.sourceUri = reportUri;
    q.sourcePage = Number(entry.page) || 0;
    await stUpdateQuestion(q);
    matched += 1;
  }
  const named = new Set(matches.map((m) => m && m.entry));
  const unmatched = entries.filter((e) => !named.has(e)).length;
  return { bank, matched, unmatched };
}

/** Providers seen by a sync in this run: one gone from the registry since was turned off. */
const _stSeenProviders = new Set();

/** Remove a provider's questions, its bank and their own concepts. Answers stay (history). */
async function stDeleteProviderBank(bank) {
  await db.run('DELETE FROM st_questions WHERE provider_id = ? OR bank_id = ?', [bank.providerId, bank.id]);
  await stDeleteBankMaterial(bank.id);
  await db.run('DELETE FROM st_banks WHERE id = ?', [bank.id]);
}

/**
 * Pull every question provider's items into st_questions with origin
 * 'provider' (idempotent by provider_id + the provider's ref) and one
 * st_banks row per provider. `registry` is what the core command
 * `questions.getRegistry` returns: { register, list, onDidChange }.
 * A provider that a sync in this run saw and that is gone now (its tool
 * was turned off) loses its questions and bank; answers stay as history.
 * Providers absent since the start are kept unless `prune: 'all'` (tools
 * still registering at startup must not lose their banks to a race).
 * `isLive` (optional) is asked after every wait: once it says no (Study
 * was turned off meanwhile) the sync stops where it is, quietly.
 * Returns { providers, inserted, updated, removed, stopped? }.
 */
async function stSyncProviders(registry, { prune = 'gone', isLive = null } = {}) {
  const stopped = () => typeof isLive === 'function' && !isLive();
  const lister = registry && typeof registry.list === 'function' ? registry.list
    : registry && typeof registry.listQuestionProviders === 'function' ? registry.listQuestionProviders : null;
  if (!lister) return { providers: 0, inserted: 0, updated: 0, removed: 0 };
  let providers;
  try { providers = Array.from(lister.call(registry) || []); } catch { providers = []; }
  let inserted = 0;
  let updated = 0;
  const halted = () => ({ providers: providers.length, inserted, updated, removed: 0, stopped: true });
  const banks = await stListBanks();
  if (stopped()) return halted();
  const live = new Set();
  for (const p of providers) {
    if (!p || !p.id || typeof p.list !== 'function') continue;
    live.add(String(p.id));
    let items;
    try { items = await p.list({ limit: 2000 }); } catch (err) {
      if (stopped()) return halted();
      console.warn(`[Study] provider ${p.id} failed to list:`, err && err.message);
      continue;
    }
    if (stopped()) return halted();
    if (!Array.isArray(items)) continue;
    let bank = banks.find((b) => b.kind === 'provider' && b.providerId === p.id);
    if (!bank) {
      bank = await stInsertBank({ name: String(p.displayName || p.id), kind: 'provider', providerId: p.id, count: 0 });
      banks.push(bank);
    }
    const existing = await db.all('SELECT * FROM st_questions WHERE provider_id = ?', [p.id]);
    const byRef = new Map(existing.map((r) => { const q = stRowToQuestion(r); return [stProviderRefOf(q), q]; }));
    const rows = [];
    for (const item of items) {
      if (!item || item.ref == null) continue;
      const ref = String(item.ref);
      const mapped = stImportedToQuestion({
        kind: item.kind,
        question: item.question,
        answer: item.answer,
        rubric: item.rubric,
        paper: item.paper,
        source: item.source,
        exam: item.exam,
        sitting: item.sitting,
        number: item.number,
        part: item.part,
        label: item.label,
        sourceUri: item.sourceUri,
        sourcePage: item.sourcePage,
      }, { origin: 'provider', bankId: bank.id, providerId: p.id, ref });
      if (!mapped.stem) continue;
      const prior = byRef.get(ref);
      if (prior) {
        const changed = prior.stem !== mapped.stem || prior.answer !== mapped.answer || prior.originLabel !== mapped.originLabel
          || prior.format !== mapped.format || prior.providerRef !== mapped.providerRef || prior.bankId !== bank.id
          || stJsonCol(prior.rubric, '') !== stJsonCol(mapped.rubric, '');
        if (changed && !prior.edited) {
          await stUpdateQuestion({ ...prior, stem: mapped.stem, answer: mapped.answer, format: mapped.format, originLabel: mapped.originLabel,
            providerRef: mapped.providerRef, bankId: bank.id,
            rubric: mapped.rubric.length ? mapped.rubric : prior.rubric, rubricOrigin: mapped.rubric.length ? 'source' : prior.rubricOrigin,
            sourceUri: mapped.sourceUri || prior.sourceUri, sourcePage: mapped.sourcePage || prior.sourcePage });
          updated += 1;
        }
      } else {
        rows.push(mapped);
      }
    }
    if (rows.length) {
      await stInsertQuestions(rows);
      inserted += rows.length;
    }
    const count = await db.get('SELECT COUNT(*) AS n FROM st_questions WHERE provider_id = ?', [p.id]);
    await stSetBankCount(bank.id, (count && count.n) || 0);
    if (stopped()) return halted();
  }
  let removed = 0;
  for (const bank of banks) {
    if (bank.kind !== 'provider' || live.has(bank.providerId)) continue;
    if (prune !== 'all' && !_stSeenProviders.has(bank.providerId)) continue;
    await stDeleteProviderBank(bank);
    _stSeenProviders.delete(bank.providerId);
    removed += 1;
  }
  for (const id of live) _stSeenProviders.add(id);
  if (removed) _emitDataChanged();
  return { providers: providers.length, inserted, updated, removed };
}

// ── Weak concepts ───────────────────────────────────────────────────────────

/**
 * Concepts across every material that have been answered, weak first
 * (lowest mastery first), then stale, then clean. Each carries `state`.
 */
async function stWeakConcepts({ limit = 50 } = {}) {
  const rows = await db.all('SELECT * FROM st_concepts WHERE answers > 0 ORDER BY mastery ASC, last_answered_at ASC');
  const now = stNow();
  const staleDays = Number(cfg('staleDays', 14)) || 14;
  const rank = { weak: 0, stale: 1, clean: 2, unasked: 3 };
  const list = rows.map((r) => {
    const c = stRowToConcept(r);
    c.state = stConceptState(c, now, { staleDays });
    return c;
  });
  list.sort((a, b) => (rank[a.state] - rank[b.state]) || (a.mastery - b.mastery) || (a.lastAnsweredAt - b.lastAnsweredAt));
  return list.slice(0, Math.max(1, Number(limit) || 50));
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 22: NOTES FILES AS MATERIAL (.md, .markdown, .txt)
// ═══════════════════════════════════════════════════════════════════════════════
//
// A notes file in the workspace is studied as a PDF is: the same concept map,
// questions, checks and Show Source. It has no pages, so it is cut into parts
// that play their role: a part starts at each Markdown heading and holds at
// most about ST_TEXT_PART_CHARS characters, cut where a paragraph ends. The
// prompts tag the parts [Page N] as they tag a PDF's pages, the anchor check
// finds a quote on its part, and Show Source opens the file in its own editor
// at the quote (the core text and code editors find a revealed quote and
// scroll to it). The headings are the chapters, nested as a PDF outline is.
// The file is read through api.workspace.fs each time its text is needed
// (cached in memory by content hash, like a PDF's extraction).

/** File kinds studied as notes. */
const ST_TEXT_EXTS = ['.md', '.markdown', '.txt'];
/** Every file kind Add Material… and Study This Document… offer. */
const ST_DOCUMENT_EXTS = ['.pdf', ...ST_TEXT_EXTS];
/** About a printed page of prose: enough for a concept or two, small enough to quote from. */
const ST_TEXT_PART_CHARS = 3000;
/** Shorter than this is not worth a session (a PDF's floor is 200 characters of text). */
const ST_TEXT_MIN_CHARS = 120;

function stIsTextPath(p) {
  const s = String(p || '').toLowerCase();
  return ST_TEXT_EXTS.some((e) => s.endsWith(e));
}

/** Does the material have chapters to choose from (a PDF's outline, a notes file's headings)? */
function stHasSections(material) {
  return !!material && (material.kind === 'pdf' || material.kind === 'text');
}

/**
 * A notes file cut into parts: { parts, outline }. A Markdown heading (outside
 * a fenced code block) starts a part and is an outline entry { title, page,
 * level } (level 0 for the top heading level used); a part longer than the
 * limit ends at the next blank line, or at a line once it is twice the limit.
 */
function stTextParts(text, markdown) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const parts = [];
  const heads = [];
  let cur = [];
  let size = 0;
  let fenced = false;
  const flush = () => {
    const body = cur.join('\n').replace(/^\n+|\s+$/g, '');
    if (body.trim()) parts.push(body);
    cur = [];
    size = 0;
  };
  for (const line of lines) {
    if (markdown && /^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const head = markdown && !fenced ? /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line) : null;
    if (head && head[2]) {
      flush();
      heads.push({ title: head[2], page: parts.length + 1, depth: head[1].length });
    } else if (size > ST_TEXT_PART_CHARS && (!line.trim() || size > 2 * ST_TEXT_PART_CHARS)) {
      flush();
    }
    cur.push(line);
    size += line.length + 1;
  }
  flush();
  const top = heads.length ? Math.min(...heads.map((h) => h.depth)) : 1;
  const outline = heads.filter((h) => h.page <= parts.length).map((h) => ({ title: h.title, page: h.page, level: h.depth - top }));
  return { parts, outline };
}

/** A notes file's text as Study reads every material's: { pageTexts, text, pageCount, outline, title }. */
async function stReadTextMaterial(fsPath) {
  const raw = await stReadWorkspaceFile(fsPath);
  const text = String(raw || '').trim();
  if (text.length < ST_TEXT_MIN_CHARS) {
    throw new Error(text.length === 0 ? 'That file is empty.' : `That file holds only ${text.length} characters of text, too little to study.`);
  }
  const markdown = /\.(md|markdown)$/i.test(String(fsPath));
  const { parts, outline } = stTextParts(text, markdown);
  const first = outline.find((o) => o.level === 0);
  return { pageTexts: parts, text, pageCount: parts.length, outline, title: first ? first.title : '' };
}

/** stMaterialText for a notes file (20-data.js asks here for kind 'text'). A file whose hash changed is brought up to date first (24-text-edits.js). */
async function stTextMaterialText(material) {
  const r = await stReadTextMaterial(stFsPathOf(material.uri));
  if (material.id && stHashText(r.text) !== material.contentHash) await stTextEdited(material.id, r);
  return { pageTexts: r.pageTexts, text: r.text, pageCount: r.pageCount };
}

/** Ingest a notes file: its parts, its headings as chapters, the material. An edited one keeps what did not change (stTextEdited). Returns the material. */
async function stIngestTextFile(fsPath) {
  const path = stFsPathOf(fsPath);
  const r = await stReadTextMaterial(path);
  // No headings: one chapter, the whole file (a PDF's fallback names pages, which a notes file has none of).
  const sections = stTextSections(r);
  const uri = stUriOf(path);
  const prior = await db.get("SELECT id, label, content_hash FROM st_materials WHERE kind = 'text' AND uri = ?", [uri]);
  if (prior && prior.content_hash !== stHashText(r.text)) await stTextEdited(prior.id, r);
  const material = await stUpsertMaterial({
    kind: 'text',
    uri,
    label: prior && prior.label ? prior.label : stMaterialLabelFor(stFileNameOf(path), r.title),
    pageCount: r.pageCount,
    contentHash: stHashText(r.text),
    outline: sections,
  });
  await stEnsureSections(material.id, sections);
  stTextCachePut(stTextCacheKey(material), { pageTexts: r.pageTexts, text: r.text, pageCount: r.pageCount });
  return material;
}

/** Ingest a PDF or a notes file, by its extension. */
async function stIngestDocument(fsPath) {
  return stIsTextPath(fsPath) ? stIngestTextFile(fsPath) : stIngestPdf(fsPath);
}

/** The workspace's PDFs and notes files in one quick pick; the chosen fsPath, or null. */
async function stPickWorkspaceDocument() {
  return stPickWorkspaceFile(ST_DOCUMENT_EXTS, 'Study which document? (PDF, Markdown or text)');
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 24: AN EDITED NOTES FILE — what did not change keeps its map
// ═══════════════════════════════════════════════════════════════════════════════
//
// Notes are the files he edits. A notes file whose text no longer has the
// hash Study stored (he added it again, or it changed while the app was
// closed, or since the last start) is brought up to date in one step,
// stTextEdited, before anything reads its parts:
//
//   - Its parts are cut again. A part whose text is unchanged (the hash
//     36-map-pages.js recorded when it was read) keeps its record under its
//     new number, so it is not read again.
//   - Its sections are its headings again. A section keeps its row (and so
//     its id, which a chapter scope names) when its title is still there,
//     and keeps its mapped_at only when every page it owns is unchanged.
//   - Each concept and question moves with its passage: placed again by its
//     quote, else by its unchanged part; one whose passage is gone has no
//     page (page 0), so it stays in the document's questions but in no
//     chapter. A concept is filed under the section that owns its new page.

/** A notes file's sections, as ingest stores them: its headings, else the whole file. */
function stTextSections(r) {
  const outlined = stSectionsFromOutline(r.outline, r.pageCount);
  return stNormalizeSections(outlined.length ? outlined : [{ title: 'Whole file', pageFrom: 1, pageTo: r.pageCount }], r.pageCount);
}

/** One update of a notes material at a time: two readers after a restart must not both rebuild it. */
const _stTextEditChain = new Map();

/** The pages each section owns (stPagePartition), by index into `sections`. Pure. */
function stOwnedPages(sections, pageCount) {
  const owned = sections.map(() => []);
  for (const r of stPagePartition(sections, pageCount)) for (let p = r.pageFrom; p <= r.pageTo; p++) owned[r.index].push(p);
  return owned;
}

/**
 * Bring a notes material up to date with its file's text `r` (from
 * stReadTextMaterial). Nothing happens when the stored hash already matches.
 * Returns the material as stored now, or null when it is gone.
 */
async function stTextEdited(materialId, r) {
  const id = Number(materialId);
  const prior = _stTextEditChain.get(id) || Promise.resolve();
  const next = prior.catch(() => {}).then(() => stApplyTextEdit(id, r));
  _stTextEditChain.set(id, next);
  try { return await next; } finally { if (_stTextEditChain.get(id) === next) _stTextEditChain.delete(id); }
}

async function stApplyTextEdit(id, r) {
  const row = await db.get('SELECT * FROM st_materials WHERE id = ?', [id]);
  if (!row) return null;
  const material = stRowToMaterial(row);
  const hash = stHashText(r.text);
  if (material.contentHash === hash) return material;
  const parts = r.pageTexts;

  // Old pages whose text is unchanged, and the new page that holds it.
  const record = await stPagesRecord(id);
  const freeByHash = new Map();
  parts.forEach((t, i) => {
    const h = stHashText(String(t || ''));
    if (!freeByHash.has(h)) freeByHash.set(h, []);
    freeByHash.get(h).push(i + 1);
  });
  const moved = new Map();
  for (const p of Object.keys(record).map(Number).sort((a, b) => a - b)) {
    const free = (record[p] && freeByHash.get(record[p].h)) || [];
    if (!free.length) continue;
    // The nearest copy, when a part's text stands twice.
    free.sort((a, b) => Math.abs(a - p) - Math.abs(b - p) || a - b);
    moved.set(p, free.shift());
  }

  // Sections: matched by title in order; mapped_at kept only when every page it owns moved unchanged.
  const oldSections = await stSectionsWithLevels(material);
  const oldOwned = stOwnedPages(oldSections, material.pageCount);
  const next = stTextSections(r);
  const newOwned = stOwnedPages(next, r.pageCount);
  const pool = oldSections.map((s, i) => ({ s, owned: oldOwned[i] }));
  const ops = [];
  next.forEach((s, i) => {
    const k = pool.findIndex((o) => o.s.title === s.title);
    const old = k >= 0 ? pool.splice(k, 1)[0] : null;
    const now = newOwned[i];
    const same = !!old && old.owned.length === now.length && old.owned.every((p, j) => record[p] && record[p].s === 'read' && moved.get(p) === now[j]);
    const mappedAt = same ? old.s.mappedAt || 0 : 0;
    ops.push(old
      ? { sql: 'UPDATE st_sections SET title = ?, page_from = ?, page_to = ?, ord = ?, mapped_at = ? WHERE id = ?', params: [s.title, s.pageFrom, s.pageTo, i, mappedAt, old.s.id] }
      : { sql: 'INSERT INTO st_sections (material_id, title, page_from, page_to, ord, mapped_at) VALUES (?, ?, ?, ?, ?, ?)', params: [id, s.title, s.pageFrom, s.pageTo, i, 0] });
  });
  for (const gone of pool) ops.push({ sql: 'DELETE FROM st_sections WHERE id = ?', params: [gone.s.id] });
  ops.push({ sql: 'UPDATE st_materials SET page_count = ?, content_hash = ?, outline_json = ? WHERE id = ?', params: [r.pageCount, hash, JSON.stringify(next), id] });
  await db.runAll(ops);
  await stUpdatePages(id, (rec) => {
    const kept = {};
    for (const [p, q] of moved) kept[q] = record[p];
    for (const k of Object.keys(rec)) delete rec[k];
    Object.assign(rec, kept);
  });

  // Concepts and questions move with their passages.
  const sections = await stListSections(id);
  const owner = new Map();
  stOwnedPages(sections.map((s, i) => ({ ...s, level: Number(next[i] && next[i].level) || 0 })), r.pageCount)
    .forEach((pages, i) => { for (const p of pages) owner.set(p, sections[i].id); });
  const questions = await stListQuestions({ materialIds: [id], includeHidden: true });
  const quoteOf = new Map();
  for (const q of questions) if (q.sourceQuote && !quoteOf.has(q.conceptId)) quoteOf.set(q.conceptId, q.sourceQuote);
  const place = (quote, page) => (quote ? stFindAnchorPage(quote, parts, moved.get(page) || page) : 0) || moved.get(page) || 0;
  const updates = [];
  for (const c of await stListConcepts({ materialIds: [id] })) {
    const page = place(c.anchorQuote || quoteOf.get(c.id) || '', c.page);
    const sectionId = owner.get(page) || 0;
    if (page !== c.page || sectionId !== c.sectionId) updates.push({ sql: 'UPDATE st_concepts SET page = ?, section_id = ? WHERE id = ?', params: [page, sectionId, c.id] });
  }
  for (const q of questions) {
    const page = place(q.sourceQuote || '', q.sourcePage);
    if (page !== q.sourcePage) updates.push({ sql: 'UPDATE st_questions SET source_page = ? WHERE id = ?', params: [page, q.id] });
  }
  if (updates.length) await db.runAll(updates);
  const updated = await stGetMaterial(id);
  stTextCachePut(stTextCacheKey(updated), { pageTexts: parts, text: r.text, pageCount: r.pageCount });
  _emitDataChanged();
  return updated;
}

/**
 * Before a making: every notes file in the scope is read and, when its text
 * changed since Study stored it, brought up to date (stTextEdited). A file
 * that cannot be read now is left as it was; the making says so if it must.
 */
async function stNoticeEditedNotes(scope) {
  const ids = new Set(Array.isArray(scope && scope.materialIds) ? scope.materialIds.map(Number) : []);
  for (const id of ids) {
    const material = await stGetMaterial(id);
    if (!material || material.kind !== 'text') continue;
    let r;
    try { r = await stReadTextMaterial(stFsPathOf(material.uri)); } catch { continue; }
    if (stHashText(r.text) !== material.contentHash) await stTextEdited(id, r);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 25: WHAT HE KEEPS — marks, drafts, his own verdict, the Marked set
// ═══════════════════════════════════════════════════════════════════════════════
//
// The data a session screen writes beside the answer itself (migration
// study_002): a question marked to come back to (st_questions.marked), the
// answer he had half typed on an item (st_session_items.draft), and the
// verdict he gave when he overruled the grader (the st_answers row of that
// answer is corrected, so the record says what he decided). The Marked set
// is a scope of its own kind, 'marked': fixed like a bank (nothing is
// written for it), drawn from the questions marked when it is drawn.

/** Mark or unmark a question to come back to. */
async function stSetMarked(questionId, on) {
  await db.run('UPDATE st_questions SET marked = ? WHERE id = ?', [on ? 1 : 0, Number(questionId) || 0]);
  _emitDataChanged();
}

/** The questions marked to come back to and not hidden, oldest first. */
async function stListMarkedQuestions() {
  const rows = await db.all('SELECT * FROM st_questions WHERE marked = 1 AND hidden = 0 ORDER BY id');
  return rows.map(stRowToQuestion);
}

/** The half-typed answer on an item. Quiet: nothing else repaints for it. */
async function stSaveDraft(itemId, text) {
  await db.run('UPDATE st_session_items SET draft = ? WHERE id = ?', [String(text || ''), Number(itemId) || 0]);
}

/** His verdict on an answer already logged: the st_answers row says right or wrong as he decided. */
async function stSetAnswerVerdict(answerId, { correct, rating }) {
  if (!answerId) return;
  await db.run('UPDATE st_answers SET correct = ?, rating = ? WHERE id = ?', [correct ? 1 : 0, Number(rating) || 0, answerId]);
  _emitDataChanged();
}

/** Has he answered anything yet, anywhere? */
async function stHasAnswers() {
  const row = await db.get('SELECT (SELECT COUNT(*) FROM st_answers) + (SELECT COUNT(*) FROM st_concepts WHERE answers > 0) AS n');
  return Number(row && row.n) > 0;
}

/** What Study Weak Spots says when there is nothing weak: with no history, that nothing is answered yet. */
async function stNoWeakSpotsText() {
  return (await stHasAnswers())
    ? 'No weak spots yet: every concept you have answered is clean.'
    : 'Nothing answered yet: answer some questions first, and the concepts you miss show up here.';
}

/** A scope nothing is written for: a question bank, or the Marked set. */
function stFixedScope(scope) {
  return !!scope && (scope.kind === 'bank' || scope.kind === 'marked');
}

/** Every question a fixed scope holds, hidden ones included (the caller filters). */
async function stFixedScopeQuestions(scope) {
  if (scope.kind === 'marked') return stListMarkedQuestions();
  // A subject's unit is its bank narrowed to the questions of that unit.
  return stScopeUnitFilter(scope, await stListQuestions({ bankIds: Array.isArray(scope.bankIds) ? scope.bankIds : [] }));
}

/** Study the marked questions as a set: one Practice session over exactly those. */
async function stStudyMarked(arg) {
  // Its place (what is marked, with Start Session); with { start: true }, the session at once.
  if (!(arg && arg.start) && stPlacesOn()) return stOpenPane({ view: 'marked' });
  const marked = await stListMarkedQuestions();
  if (!marked.length) {
    await _api.window.showInformationMessage('Nothing is marked yet: mark a question on its card to come back to it.');
    return null;
  }
  return stStartOrSay({ scope: { kind: 'marked', materialIds: [], label: 'Marked questions' }, mode: 'practice', ...stSessionPrefs(null) });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 27: SUBJECTS — the record kept in canvas databases
// ═══════════════════════════════════════════════════════════════════════════════
//
// A subject (st_subjects, migration study_004) names a canvas page and the
// canvas databases under it: Units, Questions, a Work Log. They are read and
// written through the core's door, api.canvas.databases; nothing here knows
// how the canvas stores them. The Questions database is the record:
//
//   in    every row is a question of the subject's bank (st_questions, by the
//         row's page id), taken in again whenever the database changes, so a
//         row added, retitled, re-answered or deleted in the table is what
//         the next session asks. One read of the rows, one batch of inserts.
//   out   each final verdict on a session item goes to its row (Attempts,
//         Correct, Last Result, Last Answered) as a difference from what that
//         item already added (st_subject_marks), so a hand edit is added to
//         and a changed verdict never counts an attempt twice. One row written.
//   then  the unit's kept columns in Units follow, and the session's one row
//         in the Work Log (st_subject_logs holds which row).
//
// Everything a subject has running (its change listeners, its timer) belongs
// to the activation and goes with it; nothing is written when Study goes off.
// The pure part is 12-subject-model.js.

/** id → the live state of a subject: { subject, rows, unitRows, counts, ... }. */
const _stSubjects = new Map();

function stSubjectDoor() {
  return _api && _api.canvas && _api.canvas.databases ? _api.canvas.databases : null;
}

/** The door, or the reason there is none (an older shell). */
function stSubjectDoorOrThrow() {
  const door = stSubjectDoor();
  if (!door) throw new Error('This version of Parallx has no canvas databases for Study to keep a subject in.');
  return door;
}

const stSubjectProviderId = (id) => `subject:${Number(id) || 0}`;

function stRowToSubject(row) {
  const mapping = stParseJson(row.mapping_json, {}) || {};
  return {
    id: row.id,
    name: row.name,
    pageId: row.page_id || '',
    unitsDb: row.units_db || '',
    questionsDb: row.questions_db || '',
    logDb: row.log_db || '',
    notesDb: row.notes_db || '',
    sourcesFolder: row.sources_folder || '',
    mapping,
    removedUnits: (stParseJson(row.removed_units, []) || []).map((n) => String(n)).filter(Boolean),
    bankId: row.bank_id || 0,
    folded: !!row.folded,
    createdAt: row.created_at || 0,
  };
}

async function stListSubjects() {
  const rows = await db.all('SELECT * FROM st_subjects ORDER BY created_at, id');
  return rows.map(stRowToSubject);
}

/** A subject's mapping as column names by role. */
function stSubjectNames(subject) {
  const out = {};
  for (const role of ST_SUBJECT_ROLES) out[role] = String((subject.mapping[role] && subject.mapping[role].name) || ST_SUBJECT_ROLE_LABELS[role]);
  return out;
}

/** The columns Study makes sure a subject's Questions database has: all of them in one it made, the mapped ones in one of his. */
function stSubjectQuestionSpecs(subject) {
  if (subject.mapping.own) return stSubjectColumns(subject.unitsDb).questions;
  const names = stSubjectNames(subject);
  // A column of his is never given options: only its absence is mended.
  return ST_SUBJECT_ROLES.map((role) => {
    const c = stSubjectRoleColumn(role, subject.unitsDb);
    return { name: names[role], type: c.type, ...(c.type === 'relation' ? { config: c.config } : {}) };
  });
}

/** The live subject a session scope draws from, or null. */
function stSubjectOfScope(scope) {
  if (!scope || scope.kind !== 'bank' || !Array.isArray(scope.bankIds) || scope.bankIds.length !== 1) return null;
  const bankId = Number(scope.bankIds[0]);
  for (const st of _stSubjects.values()) if (Number(st.subject.bankId) === bankId) return st;
  return null;
}

/** Is this bank a subject's (shown under Subjects, not under Question banks)? */
function stIsSubjectBank(bank) {
  return !!bank && bank.kind === 'subject';
}

/** The scope of a session over a subject, or over one of its units. */
function stSubjectScope(subject, unit = '') {
  const scope = { kind: 'bank', bankIds: [subject.bankId], materialIds: [], label: unit ? `${subject.name} · ${unit}` : subject.name };
  if (unit) scope.unit = unit;
  return scope;
}

/**
 * A fixed scope's questions narrowed to its unit, when it names one, and to
 * one last result, when it names that too (`scope.result`, one of the four
 * progress states: a session started from a bar of Progress). The result is
 * read from the subject's rows as they are now.
 */
function stScopeUnitFilter(scope, questions) {
  const unit = scope && scope.unit ? String(scope.unit) : '';
  const ofUnit = unit ? (questions || []).filter((q) => stSubjectSameName(stQuestionMeta(q).paper, unit)) : questions;
  const result = scope && scope.result ? String(scope.result) : '';
  if (!result) return ofUnit;
  const st = stSubjectOfScope(scope);
  return st ? stProgressFilterByResult(ofUnit, st.rows, st.names, result) : [];
}

/**
 * What the sidebar shows: every subject with its units in the Units
 * database's order (Order, then the table's own), each "answered of total"
 * as the Questions rows say now.
 */
function stSubjectsShown() {
  const out = [];
  for (const st of _stSubjects.values()) {
    const counts = st.counts || { total: 0, answered: 0, units: [] };
    const order = (r) => { const n = Number((r.values || {}).Order); return Number.isFinite(n) && (r.values || {}).Order !== '' && (r.values || {}).Order != null ? n : Infinity; };
    const units = (st.unitRows || []).map((r, i) => ({ r, i })).filter((x) => String(x.r.title || '').trim())
      .sort((a, b) => (order(a.r) - order(b.r)) || (a.i - b.i))
      .map(({ r }) => {
        const c = counts.units.find((u) => stSubjectSameName(u.name, r.title));
        return { name: String(r.title).trim(), rowId: r.pageId, total: c ? c.total : 0, answered: c ? c.answered : 0 };
      });
    out.push({ id: st.subject.id, name: st.subject.name, subject: st.subject, folded: !!st.subject.folded, total: counts.total, answered: counts.answered, units, ready: !!st.synced, problem: st.problem || '', problemTag: !st.problem ? '' : /in the Trash/.test(st.problem) ? 'in the Trash' : 'missing' });
  }
  return out;
}

/** Before each write to a database: work that outlived its activation (Study went off under it) stops here, so nothing is written after. */
function stSubjectLive(st) {
  if (!stIsCurrent(st.token) || _stSubjects.get(st.subject.id) !== st) throw stStoppedError();
}

// ── Taking the rows in ──────────────────────────────────────────────────────

/** The questions of a subject follow its rows: inserted, changed (whatever was edited in Study), or put aside when the row is gone. */
async function stSubjectIngest(st, items) {
  const subject = st.subject;
  const pid = stSubjectProviderId(subject.id);
  const existing = await db.all('SELECT id, stem, answer, format, provider_id, provider_ref, rubric_origin, bank_id, edited FROM st_questions WHERE provider_id IN (?, ?) ORDER BY id', [pid, `${pid}:gone`]);
  const byRef = new Map();
  // Put aside when its row went (deleted, or in the Trash): it comes back as itself, with its marks and its history, when the row does.
  const goneByRef = new Map();
  for (const r of existing) {
    const ref = stProviderRefOf({ providerRef: r.provider_ref });
    if (r.provider_id === pid) byRef.set(ref, r);
    else if (!goneByRef.has(ref)) goneByRef.set(ref, r);
  }
  const now = stNow();
  const statements = [];
  const insertSql = `INSERT INTO st_questions (${ST_QUESTION_COLS.join(', ')}) VALUES (${stPlaceholders(ST_QUESTION_COLS)})`;
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.ref)) continue;
    seen.add(item.ref);
    const mapped = stImportedToQuestion({ kind: item.kind, question: item.question, answer: item.answer, paper: item.unit }, { origin: 'provider', bankId: subject.bankId, providerId: pid, ref: item.ref });
    const live = byRef.get(item.ref);
    const prior = live || goneByRef.get(item.ref);
    if (!prior) { statements.push({ sql: insertSql, params: stQuestionParams(mapped, now) }); continue; }
    const answerChanged = String(prior.answer || '') !== mapped.answer;
    if (live && prior.stem === mapped.stem && !answerChanged && prior.format === mapped.format && prior.provider_ref === mapped.providerRef && Number(prior.bank_id) === Number(subject.bankId) && !prior.edited) continue;
    // A changed answer drops a rubric made from the old one (an examiner's report keeps its own).
    const dropRubric = answerChanged && prior.rubric_origin !== 'report';
    statements.push({
      sql: `UPDATE st_questions SET stem = ?, answer = ?, format = ?, origin_label = ?, provider_ref = ?, bank_id = ?, edited = 0${live ? '' : ', provider_id = ?, hidden = 0'}${dropRubric ? ", rubric_json = '[]', rubric_origin = ''" : ''} WHERE id = ?`,
      params: [mapped.stem, mapped.answer, mapped.format, mapped.originLabel, mapped.providerRef, subject.bankId, ...(live ? [] : [pid]), prior.id],
    });
    if (dropRubric && typeof _stTypedRubrics !== 'undefined') _stTypedRubrics.delete(prior.id);
  }
  // A row that is gone is no longer asked; its question stays for the sessions that asked it.
  for (const [ref, r] of byRef) {
    if (seen.has(ref)) continue;
    statements.push({ sql: 'UPDATE st_questions SET provider_id = ?, bank_id = 0, hidden = 1 WHERE id = ?', params: [`${pid}:gone`, r.id] });
  }
  if (!statements.length) return false;
  await db.runAll(statements);
  await db.run('UPDATE st_banks SET count = (SELECT COUNT(*) FROM st_questions WHERE provider_id = ?), name = ? WHERE id = ?', [pid, subject.name, subject.bankId]);
  return true;
}

/** The mapped columns by the names they have now: a renamed column is followed by its id. */
async function stSubjectFollowRenames(st, columns) {
  const subject = st.subject;
  let changed = false;
  for (const role of ST_SUBJECT_ROLES) {
    const m = subject.mapping[role];
    if (!m || !m.name) continue;
    const byName = columns.find((c) => stSubjectSameName(c.name, m.name));
    const byId = m.id ? columns.find((c) => c.id === m.id) : null;
    // The id first: a column renamed is still his column, whatever now carries its old name.
    const now = byId || byName;
    if (!now) continue;
    if (now.name !== m.name || now.id !== m.id) { subject.mapping[role] = { id: now.id, name: now.name }; changed = true; }
  }
  if (changed) await db.run('UPDATE st_subjects SET mapping_json = ? WHERE id = ?', [stJsonCol(subject.mapping, '{}'), subject.id]);
}

/**
 * Read a subject's databases and make Study agree with them. With `ensure`,
 * the columns Study needs are put back first (one he deleted returns empty;
 * Study's own are then worked out again below). Writes only what differs, so
 * the changes this causes end in a run that writes nothing.
 */
async function stSubjectSyncNow(st, { ensure = false } = {}) {
  const door = stSubjectDoor();
  if (!door) return;
  const subject = st.subject;
  const specs = stSubjectColumns(subject.unitsDb);
  const read = () => Promise.all([door.get(subject.questionsDb), door.get(subject.unitsDb), subject.logDb ? door.get(subject.logDb).catch(() => null) : null]);
  let [qInfo, uInfo, logInfo] = await read();
  if (!qInfo || !uInfo) {
    // He deleted one of them: said in the sidebar, nothing made in its place.
    st.problem = !qInfo ? 'Its questions database is gone.' : 'Its Units database is gone.';
    st.rows = new Map(); st.unitRows = []; st.counts = { total: 0, answered: 0, units: [] }; st.synced = true;
    return;
  }
  // In the Trash: said in the sidebar. Nothing is written and no question is put aside; Restore brings it all back as it was.
  const trashed = qInfo.trashed ? 'questions database' : uInfo.trashed ? 'Units database' : logInfo && logInfo.trashed ? 'Work Log' : '';
  if (trashed) {
    st.problem = `Its ${trashed} is in the Trash.`;
    st.synced = true;
    return;
  }
  // Before a column is put back: one renamed while Study was off is followed, not given an empty twin under its old name.
  await stSubjectFollowRenames(st, qInfo.columns);
  if (ensure) {
    stSubjectLive(st);
    await door.ensureColumns(subject.unitsDb, specs.units);
    await door.ensureColumns(subject.questionsDb, stSubjectQuestionSpecs(subject));
    if (logInfo) await door.ensureColumns(subject.logDb, specs.log);
    [qInfo, uInfo, logInfo] = await read();
    if (!qInfo || !uInfo) return;
    await stSubjectFollowRenames(st, qInfo.columns);
  }
  st.problem = '';
  const names = stSubjectNames(subject);
  // The Work Log's rows too: where the subject's minutes came from is read from them (16-work-model.js), never from a tool.
  const [rows, unitRows, logRows] = await Promise.all([door.listRows(subject.questionsDb).then((r) => r.slice()), door.listRows(subject.unitsDb).then((r) => r.slice()), logInfo ? door.listRows(subject.logDb).then((r) => r.slice(), () => []) : []]);
  const unitColumn = qInfo.columns.find((c) => stSubjectSameName(c.name, names.unit));
  const relation = !!unitColumn && unitColumn.type === 'relation';
  const titleById = new Map(unitRows.map((r) => [r.pageId, r.title]));
  // A relation to another database of his: its rows are what the cells name.
  const related = relation ? String((unitColumn.config || {}).databaseId || '') : '';
  if (related && related !== subject.unitsDb) {
    try { for (const r of await door.listRows(related)) titleById.set(r.pageId, r.title); } catch { /* that database is gone: its ids name no unit */ }
  }
  let counts = stSubjectCounts(rows, names, titleById, relation);

  // A unit renamed in Units, where the questions name their unit in words (a select, a text): the questions follow the row, so the old name does not come back as a second unit.
  if (unitColumn && !relation) {
    const before = new Map((st.unitRows || []).map((r) => [r.pageId, String(r.title || '')]));
    const renames = [];
    for (const r of unitRows) {
      const from = before.get(r.pageId);
      const to = String(r.title || '').trim();
      if (!from || !from.trim() || !to || stSubjectSameName(from, to)) continue;
      if (unitRows.some((x) => stSubjectSameName(x.title, from)) || !counts.units.some((u) => stSubjectSameName(u.name, from))) continue;
      renames.push({ from, to });
    }
    if (renames.length) {
      stSubjectLive(st);
      // A select takes only a word it has: the new name is made one of its options first.
      if (['select', 'status', 'tags'].includes(unitColumn.type)) await door.ensureColumns(subject.questionsDb, [{ name: unitColumn.name, type: unitColumn.type, config: { options: renames.map((r) => r.to) } }]);
      const renamed = (v) => { const hit = typeof v === 'string' ? renames.find((r) => stSubjectSameName(r.from, v)) : null; return hit ? hit.to : v; };
      for (let i = 0; i < rows.length; i++) {
        const now = (rows[i].values || {})[unitColumn.name];
        const next = Array.isArray(now) ? now.map(renamed) : renamed(now);
        if (JSON.stringify(next) === JSON.stringify(now)) continue;
        stSubjectLive(st);
        await door.updateRow(subject.questionsDb, rows[i].pageId, { values: { [unitColumn.name]: next } });
        rows[i] = { ...rows[i], values: { ...rows[i].values, [unitColumn.name]: next } };
      }
      counts = stSubjectCounts(rows, names, titleById, relation);
    }
  }

  // A unit he removed (Remove Unit…) is not made again from the questions that still name it; a row of its name in Units again is the unit back.
  const removed = (subject.removedUnits || []).filter((n) => !unitRows.some((r) => stSubjectSameName(r.title, n)));
  if (removed.length !== (subject.removedUnits || []).length) {
    subject.removedUnits = removed;
    await db.run('UPDATE st_subjects SET removed_units = ? WHERE id = ?', [stJsonCol(removed, '[]'), subject.id]);
  }
  // A unit the questions name and Units lacks gets its row (a select's own order, else as first named).
  const rank = stSubjectUnitRank(unitColumn);
  const missing = counts.units.filter((u) => !unitRows.some((r) => stSubjectSameName(r.title, u.name)) && !removed.some((n) => stSubjectSameName(n, u.name))).sort((a, b) => rank(a.name) - rank(b.name));
  const unitColumnNames = uInfo.columns.map((c) => c.name);
  const hasOrder = unitColumnNames.some((n) => stSubjectSameName(n, 'Order'));
  let nextOrder = unitRows.reduce((m, r) => Math.max(m, Number((r.values || {}).Order) || 0), 0);
  for (const u of missing) {
    nextOrder += 1;
    stSubjectLive(st);
    const made = await door.addRow(subject.unitsDb, { title: u.name, values: hasOrder ? { Order: nextOrder } : {} });
    unitRows.push({ pageId: made.pageId, title: made.title, values: { ...(made.values || {}) } });
    titleById.set(made.pageId, made.title);
  }

  for (const change of stSubjectUnitChanges(unitRows, counts, unitColumnNames)) {
    stSubjectLive(st);
    await door.updateRow(subject.unitsDb, change.pageId, { values: change.values });
    const at = unitRows.findIndex((r) => r.pageId === change.pageId);
    if (at >= 0) unitRows[at] = { ...unitRows[at], values: { ...(unitRows[at].values || {}), ...change.values } };
  }

  stSubjectLive(st);
  await stSubjectIngest(st, stSubjectItems(rows, names, titleById, relation));
  st.rows = new Map(rows.map((r) => [r.pageId, r]));
  st.unitRows = unitRows;
  st.counts = counts;
  st.titleById = titleById;
  st.unitRelation = relation;
  st.names = names;
  st.columns = qInfo.columns;
  st.logColumns = logInfo ? logInfo.columns.map((c) => c.name) : [];
  st.logRows = logRows;
  st.synced = true;
}

// ── One subject's work, in order ────────────────────────────────────────────

/** Run `fn` after whatever this subject is doing; a failure is said once and does not stop what follows. */
function stSubjectEnqueue(st, fn) {
  const token = st.token;
  const run = () => (stIsCurrent(token) && _stSubjects.get(st.subject.id) === st ? fn() : undefined);
  st.chain = st.chain.then(run, run);
  return st.chain;
}

/** The sync the last changes asked for, now. */
async function stSubjectFlush(st) {
  if (!st.dirty && st.synced) return;
  const ensure = st.ensure || !st.synced;
  st.dirty = false;
  st.ensure = false;
  clearTimeout(st.timer);
  const hadProblem = !!st.problem;
  try {
    await stSubjectSyncNow(st, { ensure });
    st.tries = 0;
    // Back from the Trash: what was answered meanwhile goes to its rows now (after this read, not inside it).
    if (hadProblem && !st.problem) setTimeout(() => { stSubjectRecover(st.token).catch((err) => { if (!stIsStopped(err) && stIsCurrent(st.token)) console.warn('[Study] results could not be written back:', err); }); }, 0);
  } catch (err) {
    if (stIsStopped(err) || !stIsCurrent(st.token)) return;
    // The canvas is still starting (the door says so): look again shortly.
    st.dirty = true; st.ensure = st.ensure || ensure;
    st.tries = (st.tries || 0) + 1;
    if (st.tries <= 20) st.timer = setTimeout(() => void stSubjectEnqueue(st, () => stSubjectFlush(st)), 1500);
    if (st.tries === 1 || st.tries === 20) console.warn(`[Study] ${st.subject.name}: its databases could not be read:`, err && err.message);
    st.problem = st.tries >= 20 ? 'Its databases could not be read.' : '';
    return;
  }
  if (stIsCurrent(st.token)) _emitDataChanged();
}

/** One of the subject's databases changed (the person, the chat, another tool, or Study itself): read again shortly. */
function stSubjectTouched(st, kind) {
  st.dirty = true;
  // A column deleted is not put back under his hands: it returns with the next change of rows or values, or at the next start.
  if (kind !== 'columns') st.ensure = true;
  clearTimeout(st.timer);
  st.timer = setTimeout(() => void stSubjectEnqueue(st, () => stSubjectFlush(st)), 200);
}

/** Start following a subject: hear its databases, and read them once. */
function stSubjectWatch(context, subject, token = stActivation()) {
  const door = stSubjectDoor();
  if (!door || !stIsCurrent(token)) return null;
  const st = { subject, token, rows: new Map(), unitRows: [], counts: null, names: stSubjectNames(subject), columns: [], logColumns: [], synced: false, dirty: true, ensure: true, timer: 0, tries: 0, chain: Promise.resolve(), listeners: [], problem: '' };
  _stSubjects.set(subject.id, st);
  for (const id of new Set([subject.questionsDb, subject.unitsDb, subject.logDb].filter(Boolean))) {
    const off = stOwn(context, token, door.onDidChange(id, (e) => { if (stIsCurrent(token) && _stSubjects.get(subject.id) === st) stSubjectTouched(st, e && e.kind); }));
    st.listeners.push(off);
  }
  void stSubjectEnqueue(st, () => stSubjectFlush(st));
  return st;
}

/** Show or hide a subject's units in the sidebar; kept with the subject. */
async function stSetSubjectFolded(id, on) {
  await db.run('UPDATE st_subjects SET folded = ? WHERE id = ?', [on ? 1 : 0, id]);
  const st = _stSubjects.get(id);
  if (st) st.subject.folded = !!on;
  _emitDataChanged();
}

/** Stop following every subject (deactivate): no timer left, nothing written. */
function stSubjectsReset() {
  for (const st of _stSubjects.values()) clearTimeout(st.timer);
  _stSubjects.clear();
}

/**
 * The databases New Subject offers as Questions: every database of
 * the canvas but the ones a subject is already made of (its Units, its
 * Questions, its Work Log), by what Study has stored, so it holds before the
 * subjects are loaded too.
 */
async function stSubjectDatabasesOffered() {
  const door = stSubjectDoor();
  if (!door) return [];
  let databases = [];
  try { databases = (await door.list()) || []; } catch { databases = []; }
  const used = new Set();
  for (const subject of [...(await stListSubjects()), ...[..._stSubjects.values()].map((st) => st.subject)]) for (const id of [subject.unitsDb, subject.questionsDb, subject.logDb]) if (id) used.add(id);
  return databases.filter((d) => d && !used.has(d.id)).sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, { numeric: true }));
}

// ── Making and removing a subject ───────────────────────────────────────────

/** A folder's whole path (given whole, or as a path inside the workspace); '' for none. */
function stSubjectFolderPath(folder) {
  let p = String(folder || '').trim();
  if (!p) return '';
  if (!/^([a-zA-Z]:[\\/]|[\\/]|file:)/.test(p)) p = `${stWorkspaceRoot().replace(/[\\/]$/, '')}/${p}`;
  return stFsPathOf(p);
}

/** The entries of a folder (an absolute path, or one inside the workspace), [] when it cannot be read. */
async function stSubjectFolderListing(folder) {
  const fs = _api.workspace && _api.workspace.fs;
  const p = stSubjectFolderPath(folder);
  if (!p || !fs || typeof fs.readdir !== 'function') return [];
  try { return (await fs.readdir(stUriOf(p))) || []; } catch { return []; }
}

/** Where a unit's name stands in its column's own order (a select's options); past them all when it has none. */
function stSubjectUnitRank(unitColumn) {
  const options = unitColumn && unitColumn.config && Array.isArray(unitColumn.config.options) ? unitColumn.config.options.map((o) => String(o && typeof o === 'object' ? o.value : o)) : [];
  return (name) => { const i = options.findIndex((o) => stSubjectSameName(o, name)); return i < 0 ? options.length : i; };
}

/** The units a questions database he has already names, in its column's own order, else as its rows first name them. */
async function stSubjectBankUnits(door, info, unitName) {
  const column = unitName ? (info.columns || []).find((c) => c.type !== 'title' && stSubjectSameName(c.name, unitName)) : null;
  if (!column) return [];
  const rows = await door.listRows(info.id);
  const relation = column.type === 'relation';
  const titleById = new Map();
  const related = relation ? String((column.config || {}).databaseId || '') : '';
  if (related) { try { for (const r of await door.listRows(related)) titleById.set(r.pageId, r.title); } catch { /* that database is gone: its ids name no unit */ } }
  const rank = stSubjectUnitRank(column);
  return stSubjectCounts(rows, { unit: column.name }, titleById, relation).units.map((u) => u.name).sort((a, b) => rank(a) - rank(b));
}

/**
 * New Subject: a page named after it, Units and a Work Log under it, and its
 * Questions: a new database there, or one he has (`questionsDb`), used in
 * place with `mapping` ({ role: column name, or '' to add the column }).
 * Returns the subject; its rows are taken in right after.
 */
async function stCreateSubject({ name, folder = '', questionsDb = '', notesDb = '', mapping = null }) {
  const door = stSubjectDoorOrThrow();
  const title = String(name || '').trim();
  if (!title) throw new Error('Give the subject a name.');
  let adopted = null;
  if (questionsDb) {
    adopted = await door.get(questionsDb);
    if (!adopted) throw new Error('That database is no longer there.');
  }
  const page = await door.createPage({ title });
  const units = await door.create({ title: 'Units', parentPageId: page.id, columns: stSubjectColumns('').units });
  const specs = stSubjectColumns(units.id);
  const stored = {};
  let questionsId = questionsDb;
  if (!adopted) {
    const made = await door.create({ title: 'Questions', parentPageId: page.id, columns: specs.questions });
    questionsId = made.id;
    stored.own = true;
    for (const role of ST_SUBJECT_ROLES) { const c = made.columns.find((x) => x.name === ST_SUBJECT_ROLE_LABELS[role]); stored[role] = { id: c ? c.id : '', name: ST_SUBJECT_ROLE_LABELS[role] }; }
  } else {
    const chosen = mapping || stSubjectGuessMapping(adopted.columns);
    const taken = new Set(adopted.columns.map((c) => stSubjectFold(c.name)));
    const add = [];
    for (const role of ST_SUBJECT_ROLES) {
      const have = chosen[role] ? adopted.columns.find((c) => c.type !== 'title' && stSubjectSameName(c.name, chosen[role])) : null;
      if (have) { stored[role] = { id: have.id, name: have.name }; continue; }
      // A column is added under the role's name; when he already has one of that name doing something else, under "Study <name>".
      let colName = ST_SUBJECT_ROLE_LABELS[role];
      if (taken.has(stSubjectFold(colName))) colName = `Study ${colName}`;
      taken.add(stSubjectFold(colName));
      add.push({ ...stSubjectRoleColumn(role, units.id), name: colName });
      stored[role] = { id: '', name: colName };
    }
    if (add.length) await door.ensureColumns(questionsId, add);
  }
  const log = await door.create({ title: 'Work Log', parentPageId: page.id, columns: specs.log });
  // One unit per paper: a file of the folder joins the unit of his bank whose name it holds, any other file is its own
  // unit. Each unit made from a file holds that file in Material, and a joined file's name is another name it goes by.
  const listing = await stSubjectFolderListing(folder);
  const bankUnits = adopted && listing.length ? await stSubjectBankUnits(door, adopted, stored.unit && stored.unit.id ? stored.unit.name : '') : [];
  const proposed = stSubjectUnitsFromFolder(listing, bankUnits);
  const dir = stUnitSlashes(stSubjectFolderPath(folder)).replace(/\/+$/, '');
  const root = stWorkspaceRoot();
  const fileItem = (name) => { const abs = `${dir}/${name}`; const rel = stUnitRelative(abs, root); return { kind: 'file', rel, abs: rel ? '' : abs, name }; };
  for (let i = 0; i < proposed.length; i++) {
    const u = proposed[i];
    const material = u.files.length ? stUnitAdd(undefined, u.files.map(fileItem), root) : null;
    await door.addRow(units.id, { title: u.name, values: { Order: i + 1, ...(u.also.length ? { [ST_PROGRESS_ALSO]: u.also.join(', ') } : {}), ...(material ? { [ST_UNIT_MATERIAL]: material } : {}) } });
  }

  const bank = await stInsertBank({ name: title, kind: 'subject', providerId: '', count: 0 });
  const res = await db.run(
    'INSERT INTO st_subjects (name, page_id, units_db, questions_db, log_db, notes_db, sources_folder, mapping_json, bank_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [title, page.id, units.id, questionsId, log.id, String(notesDb || ''), String(folder || '').trim(), stJsonCol(stored, '{}'), bank.id, stNow()],
  );
  await db.run('UPDATE st_banks SET provider_id = ? WHERE id = ?', [stSubjectProviderId(res.lastInsertRowid), bank.id]);
  const subject = stRowToSubject(await db.get('SELECT * FROM st_subjects WHERE id = ?', [res.lastInsertRowid]));
  // Its rows are read behind this (a long database takes a moment): the sidebar shows the subject now and its numbers as they arrive.
  stSubjectWatch(null, subject);
  _emitDataChanged();
  return subject;
}

/** Remove Subject: Study forgets it (its bank, the sessions over it, what it noted of them). The page and every database stay as they are. */
async function stRemoveSubject(id) {
  const st = _stSubjects.get(id);
  if (st) {
    clearTimeout(st.timer);
    for (const off of st.listeners) off.dispose();
    _stSubjects.delete(id);
  }
  const row = await db.get('SELECT * FROM st_subjects WHERE id = ?', [id]);
  if (!row) return;
  await db.run('DELETE FROM st_subject_marks WHERE subject_id = ?', [id]);
  await db.run('DELETE FROM st_subject_logs WHERE subject_id = ?', [id]);
  await db.run('DELETE FROM st_questions WHERE provider_id IN (?, ?)', [stSubjectProviderId(id), `${stSubjectProviderId(id)}:gone`]);
  if (row.bank_id) await stDeleteBank(row.bank_id);
  // Its plans are forgotten with it; their pages and databases stay too.
  await stForgetSubjectPlans(id);
  await db.run('DELETE FROM st_subjects WHERE id = ?', [id]);
  _emitDataChanged();
}

/**
 * Remove Unit: the unit's row of Units goes to the Trash (the door's own
 * removal of a row). Its questions stay where they are, and its pages and
 * files are untouched. Study remembers the name, so the questions that still
 * name the unit do not make its row again. It runs in the subject's own
 * order of work, so no read of Units falls between the two.
 */
async function stRemoveUnit(subjectId, rowId) {
  const door = stSubjectDoorOrThrow();
  const st = _stSubjects.get(Number(subjectId));
  if (!st) throw new Error('That subject is no longer in Study.');
  let removed = false;
  await stSubjectEnqueue(st, async () => {
    const row = (st.unitRows || []).find((r) => r.pageId === rowId);
    if (!row) return;
    stSubjectLive(st);
    await door.removeRow(st.subject.unitsDb, rowId);
    const name = String(row.title || '').trim();
    const names = [...(st.subject.removedUnits || []).filter((n) => !stSubjectSameName(n, name)), ...(name ? [name] : [])];
    st.subject.removedUnits = names;
    await db.run('UPDATE st_subjects SET removed_units = ? WHERE id = ?', [stJsonCol(names, '[]'), st.subject.id]);
    st.unitRows = st.unitRows.filter((r) => r.pageId !== rowId);
    removed = true;
  });
  if (removed) _emitDataChanged();
  return removed;
}

// ── Results back to the rows ────────────────────────────────────────────────

/** The session's row in a subject's Work Log: made with the first answer to one of its questions, then only what changed is written. `items` are the session's items over this subject. */
async function stSubjectWriteLog(st, session, items, questionsById) {
  const door = stSubjectDoor();
  const subject = st.subject;
  if (!door || !subject.logDb) return;
  const unitIds = [];
  for (const item of items) {
    if (!(item.status === 'right' || item.status === 'wrong' || item.status === 'answered')) continue;
    const q = questionsById.get(item.questionId);
    const unit = q ? String(stQuestionMeta({ providerRef: q.provider_ref }).paper || '') : '';
    const row = unit ? st.unitRows.find((r) => stSubjectSameName(r.title, unit)) : null;
    if (row && !unitIds.includes(row.pageId)) unitIds.push(row.pageId);
  }
  const want = stSubjectLogValues(session, items, unitIds);
  if (!want) return;
  stSubjectLive(st);
  const has = (name) => st.logColumns.some((c) => stSubjectSameName(c, name));
  const values = Object.fromEntries(Object.entries(want.values).filter(([name]) => has(name)));
  const rec = await db.get('SELECT * FROM st_subject_logs WHERE session_id = ? AND subject_id = ?', [session.id, subject.id]);
  const written = rec ? (stParseJson(rec.written_json, {}) || {}) : {};
  if (rec && rec.row_id) {
    const changed = Object.fromEntries(Object.entries(values).filter(([name, v]) => JSON.stringify(written[name]) !== JSON.stringify(v)));
    if (!Object.keys(changed).length) return;
    try {
      await door.updateRow(subject.logDb, rec.row_id, { values: changed });
      await db.run('UPDATE st_subject_logs SET written_json = ? WHERE session_id = ? AND subject_id = ?', [stJsonCol({ ...written, ...changed }, '{}'), session.id, subject.id]);
      return;
    } catch (err) {
      if (stIsStopped(err)) throw err;
      // The row is gone from the Work Log: the work is logged again below.
    }
  }
  const made = await door.addRow(subject.logDb, { title: want.title, values });
  await db.run('INSERT OR REPLACE INTO st_subject_logs (session_id, subject_id, row_id, written_json) VALUES (?, ?, ?, ?)', [session.id, subject.id, made.pageId, stJsonCol(values, '{}')]);
}

/** The live subjects a session has questions of, whatever it was drawn from (a subject, a unit, the marked set, weak spots). */
async function stSubjectsOfSession(sessionId) {
  if (!_stSubjects.size) return [];
  const rows = await db.all("SELECT DISTINCT q.provider_id AS pid FROM st_session_items i JOIN st_questions q ON q.id = i.question_id WHERE i.session_id = ? AND q.provider_id LIKE 'subject:%'", [sessionId]);
  const ids = new Set(rows.map((r) => Number(String(r.pid).split(':')[1]) || 0));
  return [..._stSubjects.values()].filter((st) => ids.has(Number(st.subject.id)));
}

/**
 * Make the rows say what a session's items say: every item with a final
 * verdict has added one attempt to its question's row, and Correct and Last
 * Result follow the verdict as it stands now (the grader's, or his over it).
 * Then the units' kept columns and the session's Work Log row follow. The
 * subject is the question's own, so an answer given in a session over the
 * marked set or the weak spots reaches its row too; a session over several
 * subjects writes to each, and logs in each what it did there.
 * `seconds` is the session's own time when the caller knows it better than
 * the stored row (the pane, as its tab closes).
 */
async function stSubjectReconcile(sessionId, { seconds = 0 } = {}) {
  if (!stSubjectDoor()) return;
  let subjects = [];
  try { subjects = await stSubjectsOfSession(sessionId); } catch (err) { if (!stIsStopped(err)) console.warn('[Study] results could not be written back:', err); return; }
  for (const st of subjects) await stSubjectReconcileIn(st, sessionId, seconds);
}

async function stSubjectReconcileIn(st, sessionId, seconds) {
  const door = stSubjectDoor();
  await stSubjectEnqueue(st, async () => {
    await stSubjectFlush(st);
    if (!st.synced || st.problem) return;
    const session = await stGetSession(sessionId);
    if (!session) return;
    session.seconds = Math.max(Number(session.seconds) || 0, Number(seconds) || 0);
    const subject = st.subject;
    const pid = stSubjectProviderId(subject.id);
    const all = await stListSessionItems(sessionId);
    const marks = new Map((await db.all('SELECT * FROM st_subject_marks WHERE session_id = ?', [sessionId])).map((m) => [m.item_id, m]));
    const qids = [...new Set(all.map((i) => Number(i.questionId)).filter((n) => n > 0))];
    const questionsById = new Map(qids.length ? (await db.all(`SELECT id, provider_id, provider_ref FROM st_questions WHERE id IN (${stPlaceholders(qids)})`, qids)).map((q) => [q.id, q]) : []);
    // This subject's share of the session.
    const items = all.filter((item) => { const q = questionsById.get(item.questionId); return !!q && (q.provider_id === pid || q.provider_id === `${pid}:gone`); });
    const names = st.names;
    const columnOf = (name) => st.columns.find((c) => stSubjectSameName(c.name, name)) || null;
    let wrote = false;
    for (const item of items) {
      const result = stSubjectResultOfItem(item);
      const mark = marks.get(item.id);
      if (!result || (mark && mark.result === result)) continue;
      const q = questionsById.get(item.questionId);
      const rowId = stProviderRefOf({ providerRef: q.provider_ref });
      const row = st.rows.get(rowId);
      const correct = result === 'right' ? 1 : 0;
      if (row) {
        const values = {};
        const addCorrect = correct - (mark ? Number(mark.correct) || 0 : 0);
        if (!mark && columnOf(names.attempts)) values[columnOf(names.attempts).name] = stSubjectNum(row.values[columnOf(names.attempts).name]) + 1;
        const correctColumn = columnOf(names.correct);
        if (correctColumn) {
          const have = row.values[correctColumn.name];
          if (addCorrect) values[correctColumn.name] = Math.max(0, stSubjectNum(have) + addCorrect);
          // A first answer that is not right: none correct is a number, not an empty cell.
          else if (!mark && (have === undefined || have === null || have === '')) values[correctColumn.name] = 0;
        }
        const resultColumn = columnOf(names.lastResult);
        if (resultColumn) values[resultColumn.name] = stSubjectResultCell(resultColumn, result);
        const whenColumn = columnOf(names.lastAnswered);
        if (whenColumn) values[whenColumn.name] = whenColumn.type === 'datetime' ? stSubjectLocalDateTime(item.answeredAt || stNow()) : stSubjectLocalDate(item.answeredAt || stNow());
        try {
          stSubjectLive(st);
          await door.updateRow(subject.questionsDb, rowId, { values });
          row.values = { ...row.values, ...values };
          wrote = true;
        } catch (err) {
          if (stIsStopped(err)) throw err;
          console.warn('[Study] a result could not be written to its row:', err && err.message);
          continue;
        }
      }
      await db.run('INSERT OR REPLACE INTO st_subject_marks (item_id, session_id, subject_id, row_id, correct, result) VALUES (?, ?, ?, ?, ?, ?)', [item.id, sessionId, subject.id, row ? rowId : '', correct, result]);
    }
    if (wrote) {
      st.counts = stSubjectCounts([...st.rows.values()], names, st.titleById, st.unitRelation);
      const unitInfo = await door.get(subject.unitsDb);
      for (const change of stSubjectUnitChanges(st.unitRows, st.counts, unitInfo ? unitInfo.columns.map((c) => c.name) : [])) {
        stSubjectLive(st);
        await door.updateRow(subject.unitsDb, change.pageId, { values: change.values });
        const at = st.unitRows.findIndex((r) => r.pageId === change.pageId);
        if (at >= 0) st.unitRows[at] = { ...st.unitRows[at], values: { ...(st.unitRows[at].values || {}), ...change.values } };
      }
    }
    await stSubjectWriteLog(st, session, items, questionsById);
    if (wrote && stIsCurrent(st.token)) _emitDataChanged();
  }).catch((err) => { if (!stIsStopped(err) && stIsCurrent(st.token)) console.warn('[Study] results could not be written back:', err); });
}

/** His edit of a subject's question inside Study goes to its row, so the database stays the record. */
async function stSubjectPushEdit(q) {
  const door = stSubjectDoor();
  const st = q && q.bankId ? stSubjectOfScope({ kind: 'bank', bankIds: [q.bankId] }) : null;
  if (!door || !st || q.providerId !== stSubjectProviderId(st.subject.id)) return false;
  const rowId = stProviderRefOf(q);
  const answerColumn = st.columns.find((c) => stSubjectSameName(c.name, st.names.answer));
  await door.updateRow(st.subject.questionsDb, rowId, { title: q.stem, values: answerColumn && q.format !== 'mc' ? { [answerColumn.name]: q.answer } : {} });
  return true;
}

/**
 * Write what was answered and never reached its row: every session, open or
 * finished, with an answer to a subject's question that has no mark yet, and
 * the open ones (a verdict he changed). A session already written is found
 * marked and writes nothing.
 */
async function stSubjectRecover(token = stActivation()) {
  if (!stIsCurrent(token) || !_stSubjects.size) return;
  const ids = new Set((await stListSessions({ open: true })).map((session) => session.id));
  for (const r of await db.all("SELECT DISTINCT i.session_id AS id FROM st_session_items i JOIN st_questions q ON q.id = i.question_id LEFT JOIN st_subject_marks m ON m.item_id = i.id WHERE q.provider_id LIKE 'subject:%' AND i.status IN ('right', 'wrong') AND m.item_id IS NULL")) ids.add(r.id);
  for (const id of ids) { if (!stIsCurrent(token)) return; await stSubjectReconcile(id); }
}

// ── Activation ──────────────────────────────────────────────────────────────

/**
 * Follow every subject for this activation: hear their databases, read them
 * once (the columns Study needs are put back then), and write each answered
 * item's result back as sessions report it. With no door (an older shell)
 * nothing is registered.
 */
function registerSubjects(context, token = stActivation()) {
  if (!stSubjectDoor() || !stIsCurrent(token)) return;
  // After the bus has told everyone else, and only while this activation runs: a tab closing because Study went off writes nothing.
  context.subscriptions.push(bus.on('session', (e) => {
    const sessionId = e && Number(e.sessionId);
    if (!sessionId) return;
    setTimeout(() => { if (stIsCurrent(token)) void stSubjectReconcile(sessionId, { seconds: e.seconds }); }, 0);
  }));
  stListSubjects()
    .then(async (subjects) => {
      if (!stIsCurrent(token)) return;
      for (const subject of subjects) stSubjectWatch(context, subject, token);
      _emitDataChanged();
      // An answer whose write was cut short (the app closed) is written now.
      await Promise.all([..._stSubjects.values()].map((st) => st.chain));
      await stSubjectRecover(token);
    })
    .catch((err) => { if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] subjects could not be loaded:', err); });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 28: PROGRESS — the tools that report it, as they are now
// ═══════════════════════════════════════════════════════════════════════════════
//
// The other tools' progress comes through the core's progress providers
// (the core command `progress.getRegistry`, the same door as the question
// providers): Study names no tool, it lists whatever is registered. A
// provider's groups are read only once something of Study shows progress
// (a subject in the sidebar, an open Progress tab), then again whenever the
// provider says its counts changed. A tool turned off takes its provider out
// of the registry, and its bars go with the next paint. Everything here
// belongs to the activation: Study off, no provider is listened to or read.
// The pure part is 14-progress-model.js.

/** The live registry once `progress.getRegistry` answers. */
let _stProgressRegistry = null;
/** provider id → { provider, groups: null until read, counted: sets of groups counted together, asking, failed, sub, seq, timer }. */
const _stProgressProviders = new Map();
/** Has anything of Study asked to show progress in this activation? */
let _stProgressWanted = false;

/** A provider's groups as plain rows; whatever is not a group is left out. */
function stProgressCleanGroups(list) {
  return (Array.isArray(list) ? list : []).filter((g) => g && typeof g === 'object').map((g) => ({
    group: String(g.group ?? ''), label: String(g.label ?? g.group ?? ''), total: g.total, good: g.good, middling: g.middling, poor: g.poor,
  }));
}

/** A set of groups as one key, whatever order they are named in. */
const stProgressSetKey = (groups) => [...new Set((groups || []).map(String))].sort().join('\u0000');

/** Ask a provider for a set of its groups together, each item once; false when it cannot say. */
function stProgressAskCount(provider, key) {
  return Promise.resolve().then(() => provider.count(key.split('\u0000')))
    .then((c) => (c && typeof c === 'object' ? { total: c.total, good: c.good, middling: c.middling, poor: c.poor } : false), () => false);
}

/** Read one provider's groups now; the latest read wins, and one that outlives the activation is dropped. */
function stProgressRead(id, token) {
  const entry = _stProgressProviders.get(id);
  if (!entry || !stIsCurrent(token)) return;
  const seq = (entry.seq += 1);
  entry.failed = false;
  const current = () => stIsCurrent(token) && _stProgressProviders.get(id) === entry && entry.seq === seq;
  Promise.resolve()
    .then(() => entry.provider.groups())
    .then(async (list) => {
      const groups = stProgressCleanGroups(list);
      // The sets counted together are counted again with the groups, so a bar never shows new groups beside old sums.
      const keys = [...entry.counted.keys()].filter((key) => key.split('\u0000').every((k) => groups.some((g) => g.group === k)));
      const counted = new Map(await Promise.all(keys.map(async (key) => [key, await stProgressAskCount(entry.provider, key)])));
      if (current()) { entry.groups = groups; entry.counted = counted; bus.emit('progress'); }
    })
    .catch((err) => {
      if (!current()) return;
      // What was read last stays (one failed read does not empty a tool's bars), and the next thing that shows progress asks again.
      entry.failed = true;
      if (entry.groups !== null) return;
      // A tool that could never say is a tool with nothing to show, said once.
      console.warn(`[Study] progress of ${id} could not be read:`, err && err.message);
      entry.groups = [];
      bus.emit('progress');
    });
}

/**
 * A set of a provider's groups taken together, each item once (the
 * provider's own `count`): the counts once known, null while they are being
 * asked for (whoever shows progress hears 'progress' when they land), false
 * when the provider could not say.
 */
function stProgressCounted(id, groups, token = stActivation()) {
  const entry = _stProgressProviders.get(id);
  if (!entry || typeof entry.provider.count !== 'function') return false;
  const key = stProgressSetKey(groups);
  if (entry.counted.has(key)) return entry.counted.get(key);
  if (entry.asking.has(key) || !stIsCurrent(token)) return null;
  entry.asking.add(key);
  const seq = entry.seq;
  void stProgressAskCount(entry.provider, key).then((counts) => {
    entry.asking.delete(key);
    if (!stIsCurrent(token) || _stProgressProviders.get(id) !== entry) return;
    // Asked before a newer read of the groups: not kept, and whoever shows progress asks again.
    if (entry.seq === seq) entry.counted.set(key, counts);
    bus.emit('progress');
  });
  return null;
}

/** A provider said its counts changed: read it again shortly, if anything shows progress. */
function stProgressTouched(id, token) {
  const entry = _stProgressProviders.get(id);
  if (!entry || !_stProgressWanted || !stIsCurrent(token)) return;
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => stProgressRead(id, token), 60);
}

function stProgressDrop(id) {
  const entry = _stProgressProviders.get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.seq += 1;
  entry.sub.dispose();
  _stProgressProviders.delete(id);
}

/** Make Study's list agree with the registry: providers that went are dropped, new ones heard (and read, when progress is shown). */
function stProgressSync(context, token) {
  const registry = _stProgressRegistry;
  if (!registry || !stIsCurrent(token)) return;
  let listed = [];
  try { listed = (registry.list() || []).filter((p) => p && typeof p.id === 'string' && p.id && typeof p.groups === 'function'); } catch { listed = []; }
  let changed = false;
  for (const [id, entry] of [..._stProgressProviders]) {
    if (listed.some((p) => p === entry.provider)) continue;
    stProgressDrop(id);
    changed = true;
  }
  for (const provider of listed) {
    if (_stProgressProviders.has(provider.id)) continue;
    const id = provider.id;
    let raw = null;
    try { raw = typeof provider.onDidChange === 'function' ? provider.onDidChange(() => stProgressTouched(id, token)) : null; } catch { raw = null; }
    // Disposed once, by whichever comes first: the provider going, or the activation (with Study off, nothing listens to any provider).
    let done = false;
    const sub = { dispose() { if (done) return; done = true; try { if (raw && typeof raw.dispose === 'function') raw.dispose(); else if (typeof raw === 'function') raw(); } catch { /* the provider's own */ } } };
    context.subscriptions.push(sub);
    _stProgressProviders.set(id, { provider, groups: null, counted: new Map(), asking: new Set(), failed: false, sub, seq: 0, timer: 0 });
    changed = true;
    if (_stProgressWanted) stProgressRead(id, token);
  }
  if (changed) bus.emit('progress');
}

/** Something of Study shows progress: read every provider not read yet, and again one whose last read failed. */
function stProgressWant(token = stActivation()) {
  if (!stIsCurrent(token)) return;
  _stProgressWanted = true;
  for (const [id, entry] of _stProgressProviders) if ((entry.groups === null && entry.seq === 0) || entry.failed) stProgressRead(id, token);
}

/** The providers as the view model takes them: [{ id, kind, words, canOpen, groups }], in registration order; with `counted` for one whose groups can share items. */
function stProgressProviders() {
  return [..._stProgressProviders.values()].map(({ provider, groups }) => ({
    id: provider.id,
    kind: String(provider.displayName || provider.id),
    words: provider.words && typeof provider.words === 'object' ? provider.words : {},
    canOpen: typeof provider.open === 'function',
    groups: groups || [],
    ...(typeof provider.count === 'function' ? { counted: (set) => stProgressCounted(provider.id, set) } : {}),
  }));
}

/** Units' order in the Units database: Order, then the table's own. */
function stProgressUnitsOf(st) {
  const order = (r) => { const v = (r.values || {}).Order; const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? n : Infinity; };
  const also = (r) => { const key = Object.keys(r.values || {}).find((k) => stSubjectSameName(k, ST_PROGRESS_ALSO)); return key ? r.values[key] : ''; };
  return (st.unitRows || []).map((r, i) => ({ r, i })).filter((x) => String(x.r.title || '').trim())
    .sort((a, b) => (order(a.r) - order(b.r)) || (a.i - b.i))
    .map(({ r }) => ({ name: String(r.title).trim(), rowId: r.pageId, also: also(r) }));
}

/**
 * A subject's progress as it is now (stProgressBuild's view), or null while
 * the subject is not read yet or has a problem (its database in the Trash).
 */
function stProgressOfSubject(subjectId) {
  const st = _stSubjects.get(Number(subjectId));
  if (!st || !st.synced || st.problem) return null;
  const questions = stProgressQuestions([...st.rows.values()], st.names, st.titleById, st.unitRelation);
  return stProgressBuild({ units: stProgressUnitsOf(st), questions, providers: stProgressProviders() });
}

/**
 * Open a tool on the items behind one part of its bar: the provider's own
 * `open`, on every group the unit matched, so what opens is what the part
 * counts. Resolves false when the tool could not.
 */
async function stProgressOpenItems(providerId, groups, state) {
  const entry = _stProgressProviders.get(String(providerId));
  const at = ST_PROGRESS_STATES.indexOf(state);
  if (!entry || at < 0 || typeof entry.provider.open !== 'function') return false;
  const wanted = [...new Set((Array.isArray(groups) ? groups : [groups]).filter((g) => g !== undefined && g !== null).map(String))];
  if (!wanted.length) return false;
  try { return (await entry.provider.open(wanted, state)) !== false; } catch (err) { console.warn('[Study] a tool could not open its items:', err && err.message); return false; }
}

/**
 * Hear the progress providers for this activation. Retries while the core
 * command is not there yet (an older host never has it: Study then shows
 * its own questions only).
 */
function registerProgress(context, attempt = 0, token = stActivation()) {
  const live = () => stIsCurrent(token);
  if (!live()) return;
  _api.commands.executeCommand('progress.getRegistry')
    .then((registry) => {
      if (!live()) return;
      if (!registry || typeof registry.list !== 'function') throw new Error('no registry');
      _stProgressRegistry = registry;
      if (typeof registry.onDidChange === 'function') context.subscriptions.push(registry.onDidChange(() => stProgressSync(context, token)));
      stProgressSync(context, token);
    })
    .catch(() => {
      if (attempt < 5 && live()) stRetryLater(() => registerProgress(context, attempt + 1, token), 2000, token);
    });
}

/** Forget every provider (deactivate): no timer left, nothing read. */
function stProgressReset() {
  for (const id of [..._stProgressProviders.keys()]) stProgressDrop(id);
  _stProgressRegistry = null;
  _stProgressWanted = false;
  _stProgressFocusFor = 0;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 29: PLANS — the rules and the days, kept in canvas databases
// ═══════════════════════════════════════════════════════════════════════════════
//
// A plan (st_plans, migration study_006) names a canvas page under its
// subject's page and four databases under it: Plan (one row: the dates, the
// goal, the plan he follows), Week (a row per block of study time), Phases (a
// row per span of dates) and Days (a row per date, worked out). All of it goes
// through the core's door, api.canvas.databases. Whenever one of them changes,
// or the subject's Work Log does (Done), the plan is read again and Days is
// made to agree with the rules: only the cells that differ are written, all
// of them in one write (the door's updateRows), the days added or removed in
// one more. A day he changed is his (13-plan-model.js decides it from what
// Study last wrote there, st_plans.written_json): Study ticks Edited on it and
// never works it out again. A day before today is never worked out again
// either: a change of the rules applies from today on. One plan's work runs in order (a chain), and
// nothing is written while one of its databases is in the Trash or gone, or
// while its dates make no stretch. Everything running belongs to the
// activation and goes with it.

/** id → the live state of a plan: { plan, rules, days, outside, done, problem, synced, ... }. */
const _stPlans = new Map();

function stRowToPlan(row) {
  return {
    id: row.id, subjectId: row.subject_id, name: row.name, pageId: row.page_id || '',
    planDb: row.plan_db || '', weekDb: row.week_db || '', phasesDb: row.phases_db || '', daysDb: row.days_db || '',
    createdAt: row.created_at || 0, lookbackWeek: row.lookback_week || '',
  };
}

async function stListPlans() {
  return (await db.all('SELECT * FROM st_plans ORDER BY created_at, id')).map(stRowToPlan);
}

/**
 * The columns of a plan's four databases (each has its title column, "Name",
 * first), each with the width it opens at: narrow numbers and dates, so the
 * cells he types into (a block's hours, a day's hours and Edited) are on
 * screen in a tab beside the sidebar.
 */
function stPlanColumns() {
  const kept = (name, width) => ({ name, type: 'number', config: { computedBy: true }, width });
  const hours = (width) => ['Floor', 'Standard', 'Stretch'].map((name) => ({ name, type: 'number', width }));
  const title = (width) => ({ name: 'Name', type: 'title', width });
  return {
    plan: [title(200), { name: 'Exam Date', type: 'date', width: 130 }, { name: 'Start Date', type: 'date', width: 130 }, { name: 'Hours Goal', type: 'number', width: 110 }, { name: 'Following', type: 'select', config: { options: ST_PLAN_PLANS }, width: 120 }],
    week: [title(240), { name: 'Days', type: 'tags', config: { options: ST_PLAN_WEEKDAYS }, width: 200 }, { name: 'Account', type: 'select', config: { options: ['Personal', 'Work'] }, width: 110 }, { name: 'From', type: 'date', width: 120 }, { name: 'Until', type: 'date', width: 120 }, ...hours(84)],
    phases: [title(240), { name: 'Kind', type: 'select', config: { options: ST_PLAN_KINDS }, width: 110 }, { name: 'Start', type: 'date', width: 120 }, { name: 'End', type: 'date', width: 120 }, { name: 'Follows', type: 'select', config: { options: ST_PLAN_FOLLOWS }, width: 130 }, { name: 'Items', type: 'number', width: 84 }, { name: 'Minutes per Item', type: 'number', width: 140 }],
    days: [
      title(150), { name: 'Date', type: 'date', width: 110 }, { name: 'Type', type: 'select', config: { options: ST_PLAN_KINDS }, width: 100 }, { name: 'Phase', type: 'text', width: 150 },
      { name: 'Work', type: 'number', width: 66 }, { name: 'Floor', type: 'number', width: 66 }, { name: 'Standard', type: 'number', width: 84 }, { name: 'Stretch', type: 'number', width: 72 },
      kept('Planned', 80), kept('Running', 80), kept('Done', 66),
      { name: 'Edited', type: 'checkbox', width: 72 }, { name: 'Note', type: 'text', width: 200 },
    ],
  };
}

/** The person's date today, from this machine's clock in its own zone. */
function stPlanToday() {
  const n = new Date();
  const p = (v) => String(v).padStart(2, '0');
  return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`;
}

/** What waits for the next local day (stAtEachNewDay): all of it stops with Study (stPlansReset). */
const _stDayTimers = new Set();

/**
 * Call `fn` each time the person's local date changes (today's row and the
 * days left move at midnight). The wait is to just after the next local
 * midnight, and never more than an hour, so a clock or a time zone that
 * changes, or a machine asleep over midnight, is caught within the hour; it
 * fires only when the date has really changed. Returns its disposable.
 */
function stAtEachNewDay(fn) {
  let day = stPlanToday();
  let timer = 0;
  const handle = { dispose() { clearTimeout(timer); _stDayTimers.delete(handle); } };
  const arm = () => {
    const n = new Date();
    const midnight = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 1).getTime();
    timer = setTimeout(() => {
      if (!_stDayTimers.has(handle)) return;
      const now = stPlanToday();
      if (now !== day) { day = now; try { fn(); } catch (err) { console.warn('[Study] a redraw for the new day failed:', err && err.message); } }
      arm();
    }, Math.min(3600000, Math.max(1000, midnight - n.getTime())));
  };
  _stDayTimers.add(handle);
  arm();
  return handle;
}

/** The person's date of a moment written with a zone ("…Z", "…+02:00"). */
function stPlanLocalDate(raw) {
  const t = new Date(raw);
  if (Number.isNaN(t.getTime())) return '';
  const p = (v) => String(v).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
}

// ── Making a plan ───────────────────────────────────────────────────────────

/** A weekday list in words: "Mon to Thu", "Sat and Sun", "Mon, Wed and Fri". */
function stPlanDaysWords(days) {
  const idx = days.map((d) => ST_PLAN_WEEKDAYS.indexOf(d));
  if (idx.length > 2 && idx.every((v, i) => i === 0 || v === idx[i - 1] + 1)) return `${days[0]} to ${days[days.length - 1]}`;
  return days.length > 1 ? `${days.slice(0, -1).join(', ')} and ${days[days.length - 1]}` : days[0] || '';
}

/**
 * The usual week of the New Plan sheet as Week rows: the weekdays that have
 * the same hours share a row. Personal hours are the Standard plan's; the
 * Floor is `less` fewer (never below none) and the Stretch `more` more; a day
 * with no personal hours has none in any plan. Work is the same in all three.
 */
function stPlanWeekRowsOf({ personal = {}, work = {}, less = 1, more = 1 }) {
  const rows = [];
  for (const [account, hoursOf] of [['Personal', personal], ['Work', work]]) {
    const groups = new Map();
    for (const d of ST_PLAN_WEEKDAYS) {
      const h = stPlanHours(hoursOf[d]);
      if (!h) continue;
      const hours = account === 'Work' ? [h, h, h] : [Math.max(0, stPlanHours(h - stPlanHours(less))), h, stPlanHours(h + stPlanHours(more))];
      const key = hours.join('/');
      if (!groups.has(key)) groups.set(key, { days: [], hours });
      groups.get(key).days.push(d);
    }
    for (const g of groups.values()) rows.push({ title: `${account}, ${stPlanDaysWords(g.days)}`, values: { Days: g.days, Account: account, Floor: g.hours[0], Standard: g.hours[1], Stretch: g.hours[2] } });
  }
  return rows;
}

/** What is wrong with the New Plan sheet's answers, in words; '' when nothing is. */
function stPlanFormProblem({ name, start, exam, off = 0 }) {
  if (!String(name || '').trim()) return 'Give the plan a name.';
  if (!stPlanDateOf(start)) return 'Give the start date as a date, for example 2027-01-04.';
  if (!stPlanDateOf(exam)) return 'Give the exam date as a date, for example 2027-04-20.';
  if (exam <= start) return 'The exam date must be after the start date.';
  const days = stPlanDaysOff(off);
  if (days === null) return 'Give the days off before the exam as a whole number, 0 for none.';
  if (days >= stPlanDaysBetween(start, exam)) return 'The days off before the exam must be fewer than the plan\'s days.';
  return '';
}

/** The sheet's "Days off before the exam" as a whole number of days (nothing typed is none); null when it is not one. */
function stPlanDaysOff(value) {
  const text = String(value ?? '').trim();
  if (!text) return 0;
  return /^\d{1,4}$/.test(text) ? Number(text) : null;
}

/**
 * New Plan: a page named for it under the subject's page, its four
 * databases, Plan and Week filled from the form, one Study phase from the
 * start to the day before the exam that follows the whole plan, and with
 * `off` days off before the exam a Rest phase "Days off" that follows the
 * exam. The days are worked out right after, behind this (the tab shows them
 * as they land).
 */
async function stCreatePlan({ subjectId, name, start, exam, goal = 0, personal = {}, work = {}, less = 1, more = 1, off = 0 }) {
  const door = stSubjectDoorOrThrow();
  const problem = stPlanFormProblem({ name, start, exam, off });
  if (problem) throw new Error(problem);
  const subject = await db.get('SELECT * FROM st_subjects WHERE id = ?', [Number(subjectId) || 0]);
  if (!subject) throw new Error('That subject is no longer in Study.');
  const title = String(name).trim();
  const cols = stPlanColumns();
  const page = await door.createPage({ title, parentPageId: subject.page_id || null });
  const plan = await door.create({ title: 'Plan', parentPageId: page.id, columns: cols.plan });
  const week = await door.create({ title: 'Week', parentPageId: page.id, columns: cols.week });
  const phases = await door.create({ title: 'Phases', parentPageId: page.id, columns: cols.phases });
  const days = await door.create({ title: 'Days', parentPageId: page.id, columns: cols.days });
  await door.addRow(plan.id, { title, values: { 'Start Date': start, 'Exam Date': exam, 'Hours Goal': stPlanHours(goal), Following: 'Standard' } });
  const weekRows = stPlanWeekRowsOf({ personal, work, less, more });
  if (weekRows.length) await door.addRows(week.id, weekRows);
  const last = stPlanAddDays(exam, -1);
  const follows = {};
  const whole = await door.addRow(phases.id, { title: 'Start to exam', values: { Kind: 'Study', Start: start, End: last, Follows: 'Whole plan' } });
  if (whole && whole.pageId) follows[whole.pageId] = { follows: 'Whole plan', start, end: last };
  const daysOff = stPlanDaysOff(off) || 0;
  if (daysOff > 0) {
    const from = stPlanAddDays(exam, -daysOff);
    const rest = await door.addRow(phases.id, { title: 'Days off', values: { Kind: 'Rest', Start: from, End: last, Follows: 'Before exam' } });
    if (rest && rest.pageId) follows[rest.pageId] = { follows: 'Before exam', start: from, end: last };
  }
  const res = await db.run(
    'INSERT INTO st_plans (subject_id, name, page_id, plan_db, week_db, phases_db, days_db, written_json, follows_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [subject.id, title, page.id, plan.id, week.id, phases.id, days.id, '{}', stJsonCol(follows, '{}'), stNow()],
  );
  const made = stRowToPlan(await db.get('SELECT * FROM st_plans WHERE id = ?', [res.lastInsertRowid]));
  stPlanWatch(null, made, stActivation(), { ensure: false });
  _emitDataChanged();
  return made;
}

// ── Reading the plan and writing its days ───────────────────────────────────

const ST_PLAN_DBS = [['planDb', 'Plan'], ['weekDb', 'Week'], ['phasesDb', 'Phases'], ['daysDb', 'Days']];

/** Before each write: work that outlived its activation stops here. */
function stPlanLive(st) {
  if (!stIsCurrent(st.token) || _stPlans.get(st.plan.id) !== st) throw stStoppedError();
}

/**
 * Read a plan's databases and make Days agree with the rules. Nothing is
 * written while one of the four is in the Trash or gone (said in its tab),
 * or while the dates make no stretch (said as a contradiction; the days
 * stay as they are).
 */
async function stPlanSyncNow(st, { ensure = false } = {}) {
  const door = stSubjectDoor();
  if (!door) return;
  const plan = st.plan;
  const subject = await db.get('SELECT log_db FROM st_subjects WHERE id = ?', [plan.subjectId]);
  const logId = subject ? String(subject.log_db || '') : '';
  const infos = await Promise.all(ST_PLAN_DBS.map(([key]) => door.get(plan[key]).catch(() => null)));
  const gone = ST_PLAN_DBS.find((_, i) => !infos[i]);
  const trashed = ST_PLAN_DBS.find((_, i) => infos[i] && infos[i].trashed);
  if (gone || trashed) {
    st.problem = gone ? `Its ${gone[1]} database is gone, so Study cannot work the plan out. Nothing is written until it is back.`
      : `Its ${trashed[1]} database is in the Trash. Restore it and the plan follows again; nothing is written meanwhile.`;
    st.synced = true;
    return;
  }
  // The Days columns Study works out that are not there now: put back when it is time to (`fresh`, empty until
  // written again), else not read and not written (`absent`). Neither ever reads as a day he changed.
  const has = new Set((infos[3].columns || []).map((c) => String(c.name).toLowerCase()));
  const missing = stPlanColumns().days.filter((c) => c.type !== 'title' && !has.has(c.name.toLowerCase())).map((c) => c.name);
  if (ensure) {
    const cols = stPlanColumns();
    for (const [key, name] of ST_PLAN_DBS) { stPlanLive(st); await door.ensureColumns(plan[key], cols[name.toLowerCase()]); }
  }
  const fresh = ensure ? missing : [];
  const absent = ensure ? [] : missing;
  const log = logId ? await door.get(logId).catch(() => null) : null;
  const [planRows, weekRows, phaseRows, dayRows, logRows] = await Promise.all([
    door.listRows(plan.planDb), door.listRows(plan.weekDb), door.listRows(plan.phasesDb), door.listRows(plan.daysDb),
    log && !log.trashed ? door.listRows(logId).catch(() => null) : null,
  ]);
  const read = stPlanRules({ plan: planRows[0] ? planRows[0].values : null, week: weekRows, phases: phaseRows });
  const done = logRows ? stPlanDoneByDate(logRows, stPlanLocalDate) : null;
  const rec = await db.get('SELECT written_json, follows_json FROM st_plans WHERE id = ?', [plan.id]);
  // The phases that follow get their dates first, so the days are worked out from the rules as they will be. The
  // record of what is about to be written goes first, with the dates before it: a write that stops half way is not
  // read as his edit. Without its Follows column nothing follows and nothing is written.
  const followsBefore = rec ? String(rec.follows_json || '{}') : '{}';
  const follow = stPlanFollow(read, stParseJson(followsBefore, {}) || {});
  const rules = follow.rules;
  if (follow.updates.length) {
    const pending = stJsonCol(follow.seen, '{}');
    if (pending !== followsBefore) { stPlanLive(st); await db.run('UPDATE st_plans SET follows_json = ? WHERE id = ?', [pending, plan.id]); }
    stPlanLive(st);
    await door.updateRows(plan.phasesDb, follow.updates);
  }
  const followsAfter = stJsonCol(stPlanFollowSettled(follow.seen), '{}');
  if (followsAfter !== followsBefore || follow.updates.length) { stPlanLive(st); await db.run('UPDATE st_plans SET follows_json = ? WHERE id = ?', [followsAfter, plan.id]); }
  const before = rec ? String(rec.written_json || '{}') : '{}';
  const prior = stParseJson(before, {}) || {};
  const r = stPlanReconcile({ rules, rows: dayRows, written: prior, done, absent, fresh, today: stPlanToday() });
  let written = r.written;
  // Without its Date or Edited column a day cannot be told from another, or his from Study's: nothing is written.
  if (stPlanHasStretch(rules) && !absent.includes('Date') && !absent.includes('Edited')) {
    // The record of what is about to be written is kept first, with what was there before: whatever stops the
    // writes half way (Study off, the app closed, a refusal), a day as either one is still Study's, not his edit.
    const attempt = {};
    for (const [id, w] of Object.entries(written)) {
      const old = prior[id];
      const { prev: _p, ...was } = old || {};
      attempt[id] = old && !w.prev && JSON.stringify(was) !== JSON.stringify(w) ? { ...w, prev: was } : w;
    }
    const pending = stJsonCol(attempt, '{}');
    if (pending !== before && (r.removes.length || r.updates.length || r.adds.length)) { stPlanLive(st); await db.run('UPDATE st_plans SET written_json = ? WHERE id = ?', [pending, plan.id]); }
    if (r.removes.length) { stPlanLive(st); await door.removeRows(plan.daysDb, r.removes); }
    if (r.updates.length) { stPlanLive(st); await door.updateRows(plan.daysDb, r.updates); }
    if (r.adds.length) {
      stPlanLive(st);
      const made = await door.addRows(plan.daysDb, r.adds.map((a) => ({ title: a.title, values: a.values })));
      written = { ...written, ...stPlanWrittenOfAdds(r.adds, made) };
    }
    const after = stJsonCol(written, '{}');
    if (after !== before) { stPlanLive(st); await db.run('UPDATE st_plans SET written_json = ? WHERE id = ?', [after, plan.id]); }
  }
  st.problem = '';
  st.rules = rules;
  st.days = r.days;
  st.outside = r.outside;
  st.done = done;
  st.pace = logRows ? stPlanPace(logRows) : null;
  st.planRowId = planRows[0] ? planRows[0].pageId : '';
  st.synced = true;
}

/** Run `fn` after whatever this plan is doing; a failure does not stop what follows. */
function stPlanEnqueue(st, fn) {
  const run = () => (stIsCurrent(st.token) && _stPlans.get(st.plan.id) === st ? fn() : undefined);
  st.chain = st.chain.then(run, run);
  return st.chain;
}

/** What the tab and the sidebar show of a plan, as one key: a redraw only when it differs. */
const stPlanShownKey = (st) => JSON.stringify([st.problem, st.synced, st.rules, st.days, st.outside, st.done ? [...st.done] : null, st.pace || null]);

async function stPlanFlush(st) {
  if (!st.dirty && st.synced) return;
  const ensure = st.ensure;
  st.dirty = false; st.ensure = false;
  clearTimeout(st.timer);
  const shown = stPlanShownKey(st);
  try {
    await stPlanSyncNow(st, { ensure });
    st.tries = 0;
  } catch (err) {
    if (stIsStopped(err) || !stIsCurrent(st.token)) return;
    // The canvas is still starting, or a write was refused: look again shortly, and say so once.
    st.dirty = true; st.ensure = st.ensure || ensure;
    st.tries = (st.tries || 0) + 1;
    if (st.tries <= 20) st.timer = setTimeout(() => void stPlanEnqueue(st, () => stPlanFlush(st)), 1500);
    if (st.tries === 1 || st.tries === 20) console.warn(`[Study] ${st.plan.name}: the plan could not be worked out:`, err && err.message);
    if (st.tries >= 20) st.problem = 'Its databases could not be read.';
    return;
  }
  if (stIsCurrent(st.token) && stPlanShownKey(st) !== shown) _emitDataChanged();
}

/** One of the plan's databases (or its subject's Work Log) changed: read again shortly. */
function stPlanTouched(st, kind) {
  st.dirty = true;
  // A column deleted is put back with the next change of rows or cells, not under his hands.
  if (kind !== 'columns') st.ensure = true;
  clearTimeout(st.timer);
  st.timer = setTimeout(() => void stPlanEnqueue(st, () => stPlanFlush(st)), 80);
}

/** Start following a plan: hear its four databases and its subject's Work Log, and read them once. */
function stPlanWatch(context, plan, token = stActivation(), { ensure = true } = {}) {
  const door = stSubjectDoor();
  if (!door || !stIsCurrent(token)) return null;
  const old = _stPlans.get(plan.id);
  if (old) stPlanForget(old);
  const st = { plan, token, rules: null, days: [], outside: [], done: null, problem: '', synced: false, dirty: true, ensure, timer: 0, tries: 0, chain: Promise.resolve(), listeners: [], planRowId: '' };
  _stPlans.set(plan.id, st);
  const hear = (id) => { if (id) st.listeners.push(stOwn(context, token, door.onDidChange(id, (e) => { if (stIsCurrent(token) && _stPlans.get(plan.id) === st) stPlanTouched(st, e && e.kind); }))); };
  for (const [key] of ST_PLAN_DBS) hear(plan[key]);
  void db.get('SELECT log_db FROM st_subjects WHERE id = ?', [plan.subjectId]).then((s) => { if (s && _stPlans.get(plan.id) === st) hear(String(s.log_db || '')); }).catch(() => {});
  void stPlanEnqueue(st, () => stPlanFlush(st));
  return st;
}

function stPlanForget(st) {
  clearTimeout(st.timer);
  for (const off of st.listeners) { try { off.dispose(); } catch { /* gone */ } }
  if (_stPlans.get(st.plan.id) === st) _stPlans.delete(st.plan.id);
}

/** Forget the plans of a subject Study forgets (its pages and databases stay). */
async function stForgetSubjectPlans(subjectId) {
  for (const st of [..._stPlans.values()]) if (Number(st.plan.subjectId) === Number(subjectId)) stPlanForget(st);
  await db.run('DELETE FROM st_plans WHERE subject_id = ?', [Number(subjectId) || 0]);
}

/** Stop following every plan (deactivate): no timer left, nothing written. */
function stPlansReset() {
  for (const st of _stPlans.values()) clearTimeout(st.timer);
  for (const h of [..._stDayTimers]) h.dispose();
  _stPlans.clear();
}

// ── What others ask of a plan ───────────────────────────────────────────────

/** A subject's plans, the soonest exam first; `shown` is the one whose exam has not passed and is soonest. */
function stPlansOfSubject(subjectId, today = stPlanToday()) {
  const all = [..._stPlans.values()].filter((st) => Number(st.plan.subjectId) === Number(subjectId));
  const exam = (st) => (st.rules && st.rules.exam) || '';
  all.sort((a, b) => (exam(a) || '9999') < (exam(b) || '9999') ? -1 : (exam(a) || '9999') > (exam(b) || '9999') ? 1 : a.plan.id - b.plan.id);
  const shown = all.find((st) => exam(st) && exam(st) >= today) || null;
  return { all, shown };
}

/** Write the plan he follows into the Plan row; the days follow when the change is heard. */
async function stPlanSetFollowing(planId, value) {
  const st = _stPlans.get(Number(planId));
  const door = stSubjectDoor();
  if (!st || !door || !ST_PLAN_PLANS.includes(value) || st.problem) return false;
  if (!st.planRowId) return false;
  stPlanLive(st);
  await door.updateRow(st.plan.planDb, st.planRowId, { values: { Following: value } });
  return true;
}

/** Follow every plan for this activation. */
function registerPlans(context, token = stActivation()) {
  if (!stSubjectDoor() || !stIsCurrent(token)) return;
  stListPlans()
    .then((plans) => {
      if (!stIsCurrent(token)) return;
      for (const plan of plans) stPlanWatch(context, plan, token);
      _emitDataChanged();
    })
    .catch((err) => { if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] plans could not be loaded:', err); });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 30: AI LAYER
// ═══════════════════════════════════════════════════════════════════════════════
//
// Prompts, the generation pipeline and its four checks, grading, explain,
// rubric derivation, numeric execution through the Python bridge, and the
// two orchestrators the pane calls (stEnsureBank, stNextDraw).
//
// Every model call picks a model (stPickModel) and sends { temperature,
// think, format: 'json' when JSON is wanted }, and a context size only when
// the user set one (stPlanFor), streams through stStreamWithStall and parses
// with the 10-model.js extractors. No raw model text ever reaches the user:
// a failure is a thrown Error with a plain sentence, or a { error } result.
// The concept map, the asking-again of an unreadable reply and the filling
// of a session as questions arrive are in 35-making.js.
//
// Patterns copied from ext/flashcards/main.js SECTION 5: fcPickModel,
// fcModelContextLength, fcStreamWithStall (same timeouts), the generation
// prompt's rules (one atomic idea, never invent, the garbled-maths
// exception), the M102 marker prompt and its per-point statuses, the rubric
// prompt. Renamed to st and extended with the anchor, support, distractor
// and numeric checks of the brief (§7.2).

// ── Constants ───────────────────────────────────────────────────────────────

/** Temperatures: writing is allowed some variety; checks and grading are not. */
const ST_TEMP_GENERATE = 0.3;
const ST_TEMP_CHECK = 0;
const ST_TEMP_RUBRIC = 0.1;

/** Pages either side of a concept's page that its question call reads. */
const ST_QUESTION_PAGES_AROUND = 2;
/** The source page a support check reads with the quote, at most (characters). */
const ST_SUPPORT_PAGE_CHARS = 6000;
/** The syllabus a prompt carries, at most (characters). */
const ST_SYLLABUS_CHARS = 6000;

/** Room kept for a reply when a prompt is sized, in tokens. */
const ST_MAP_OUTPUT_TOKENS = 2400;
/** Thinking a model may do before it answers, in tokens, when thinking is on: room kept for it, never a limit sent. */
const ST_THINK_TOKENS = 8192;
/** How often, at most, a streaming answer reports its length (ms). */
const ST_STREAM_REPORT_MS = 400;
/** Pages per concept-map chunk, as characters: about eight pages of dense text. */
const ST_MAP_CHUNK_CHARS = 24000;
/** Questions asked for in one generation call, at most. */
const ST_ASK_PER_CALL = 24;
/** Generation passes over a scope before giving up on a format the model cannot write. */
const ST_MAX_PASSES = 3;
/** Calls in a row that may keep nothing for one (concept, format) pair before stEnsureBank stops asking for it. */
const ST_PAIR_MAX_FRUITLESS = 2;
/** Concept titles this similar (Dice over bigrams of the skeleton) are one concept. */
const ST_TITLE_SIMILARITY = 0.85;

/**
 * The Python bridge's scratch directory, relative to the workspace root.
 * Copied from electron/pythonBridge.cjs: TMP_REL = path.join('.parallx', 'tmp').
 * The bridge only runs .py files inside the workspace and outside its venv,
 * so the check scripts live under its own tmp folder.
 */
const ST_TMP_REL = '.parallx/tmp';
const ST_NUMERIC_TIMEOUT_MS = 20000;

// ── Model choice and options ────────────────────────────────────────────────

/** material.model, then study.aiModel, then the chat's active model, then the first model listed. */
async function stPickModel(material) {
  const remembered = String((material && material.model) || '').trim();
  if (remembered) return remembered;
  const configured = String(cfg('aiModel', '') || '').trim();
  if (configured) return configured;
  try {
    const active = _api.lm && typeof _api.lm.getActiveModel === 'function' ? await _api.lm.getActiveModel() : undefined;
    if (active) return String(active);
  } catch { /* fall through */ }
  try {
    const models = await _api.lm.getModels();
    if (models && models.length > 0) return models[0].id;
  } catch { /* fall through */ }
  return null;
}

/** The model's real context length, or 0 when the probe fails. Cached per model. */
const _stModelCtx = new Map();
async function stModelContextLength(modelId) {
  if (_stModelCtx.has(modelId)) return _stModelCtx.get(modelId);
  let n = 0;
  try {
    if (_api.lm && typeof _api.lm.getModelInfo === 'function') {
      const info = await _api.lm.getModelInfo(modelId);
      n = (info && info.contextLength) || 0;
    }
  } catch { /* unknown */ }
  if (n > 0) _stModelCtx.set(modelId, n);
  return n;
}

/** The context setting for a run: the sheet's choice, else the material's, else Settings; 0 = auto. */
function stContextSettingFor(material, numCtx) {
  return Number(numCtx) || Number(material && material.contextSetting) || Number(cfg('generationContext', 0)) || 0;
}

/**
 * The plan for every call of a run: the context size to name and the room a
 * prompt's material may take. A size is named only when the user set one
 * (the sheet, the material or Settings), and it is then the same on every
 * call. With none set no call names a size: the core decides (the size the
 * model is loaded at, so nothing is loaded again), and a prompt's material
 * is kept to ST_MAP_CHUNK_CHARS. A negative `numCtx` is "none, already
 * decided for this run" (stEnsureBank), whatever Settings say by now.
 */
async function stPlanFor(modelId, material, numCtx) {
  const setting = Math.max(0, stContextSettingFor(material, numCtx));
  const reserve = ST_MAP_OUTPUT_TOKENS + (cfg('aiThinking', true) ? ST_THINK_TOKENS : 0);
  const plan = stContextPlan({ chars: ST_MAP_CHUNK_CHARS, outputTokens: reserve, modelCtx: await stModelContextLength(modelId), setting });
  return { numCtx: setting > 0 ? plan.numCtx : 0, maxChars: setting > 0 ? plan.maxChars : Math.min(ST_MAP_CHUNK_CHARS, plan.maxChars) };
}

/**
 * Consume an LM stream with a stall watchdog. Copy of fcStreamWithStall:
 * the LM API has no timeout, so a hung backend would leave a spinner alive
 * forever. The first chunk gets a longer leash because a cold model load
 * takes minutes.
 */
async function stStreamWithStall(stream, onChunk, stallMs = 90000, firstChunkMs = 240000) {
  const it = stream[Symbol.asyncIterator]();
  let sawChunk = false;
  for (;;) {
    const limit = sawChunk ? stallMs : Math.max(stallMs, firstChunkMs);
    let timer;
    const stall = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(
        `The model stopped responding (no output for ${Math.round(limit / 1000)} seconds). Check that the model backend is running.`,
      )), limit);
    });
    const next = it.next();
    next.catch(() => { /* orphaned after a stall; already surfaced */ });
    let step;
    try {
      step = await Promise.race([next, stall]);
    } catch (err) {
      try { void (it.return && it.return()); } catch { /* generator already closed */ }
      throw err;
    } finally {
      clearTimeout(timer);
    }
    if (step.done) return;
    sawChunk = true;
    onChunk(step.value);
  }
}

/** The backend ended an answer that kept repeating itself (Ollama: "token repeat limit reached"). */
function stIsModelLoop(err) {
  return /repeat limit/i.test(String((err && err.message) || err || ''));
}

/**
 * One chat call, collected to a string. `json` asks the backend for JSON
 * output. No call caps its answer or its thinking (the house rule: a cap
 * counts the thinking, and a thinking model then answers a cut-off line).
 * An answer the backend ends for looping comes back as what was written,
 * which callers read as unusable. `token` (Stop) aborts the request
 * mid-answer. `onStream` hears the answer's length so far: { chars, thinking }.
 */
async function stChat(modelId, system, user, { temperature = ST_TEMP_CHECK, numCtx = 0, json = true, onChunk = null, token = null, onStream = null } = {}) {
  if (!_api.lm || typeof _api.lm.sendChatRequest !== 'function') {
    throw new Error('No model backend is available. Start the model backend and try again.');
  }
  if (token && token.cancelled) throw stStoppedError();
  const think = !!cfg('aiThinking', true);
  const options = { temperature, think };
  if (numCtx > 0) options.numCtx = numCtx;
  if (json) options.format = 'json';
  let output = '';
  let thinking = 0;
  let lastReport = 0;
  const tell = (force) => {
    if (!onStream) return;
    const now = Date.now();
    if (!force && now - lastReport < ST_STREAM_REPORT_MS) return;
    lastReport = now;
    try { onStream({ chars: output.length, thinking }); } catch { /* listener error is not ours */ }
  };
  const controller = new AbortController();
  const poll = token ? setInterval(() => { if (token.cancelled) controller.abort(); }, 250) : null;
  try {
    const stream = _api.lm.sendChatRequest(modelId, [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ], options, controller.signal);
    tell(true);
    await stStreamWithStall(stream, (chunk) => {
      if (chunk && chunk.thinking) thinking += String(chunk.thinking).length;
      if (chunk && chunk.content) {
        output += chunk.content;
        if (onChunk) { try { onChunk(chunk.content); } catch { /* listener error is not ours */ } }
      }
      tell(false);
    });
  } catch (err) {
    if (token && token.cancelled) throw stStoppedError();
    if (stIsModelLoop(err)) return output;
    throw err;
  } finally {
    if (poll) clearInterval(poll);
    controller.abort(); // a stalled answer stops on the backend too; no-op once finished
  }
  if (token && token.cancelled) throw stStoppedError(); // an aborted stream may end without an error
  return output;
}

/** The first array inside the model's JSON object, else a bare array; [] when nothing parses (stListFrom tells the two apart). */
function stJsonArrayFrom(text) {
  return stListFrom(text) || [];
}

function stJsonObjectFrom(text) {
  const obj = stExtractJsonObject(text);
  return obj && typeof obj === 'object' ? obj : null;
}

/** An error the user can read: never the model's text, never a stack. */
function stPlainError(err) {
  const msg = String((err && err.message) || err || '').trim();
  if (!msg) return 'Something went wrong while making questions. Try again.';
  if (msg.startsWith('[ST-DB]')) return 'The study database could not be written. Restart Parallx and try again.';
  return /[.!?]$/.test(msg) ? msg : `${msg}.`;
}

// ── Prompts ─────────────────────────────────────────────────────────────────

const ST_CONCEPT_SYSTEM = [
  'You read a passage of study material and list the concepts it actually teaches: the ideas, methods, definitions, results and assumptions a student is expected to know after reading it.',
  'List what an exam on this material would test: methods and when they apply, their assumptions and weaknesses, how approaches differ, what a result or parameter means, formulas and what drives them. Leave out incidental detail: the numbers of a worked example, historical asides, reviews of other literature, acknowledgements, notation conventions.',
  'When a syllabus is given, list the concepts it asks a candidate to know first, and skip what it does not cover.',
  'Rules:',
  '- One entry per concept. Between 3 and 15 for a passage of a few pages; fewer when the passage is thin. Never pad, never split one idea into two.',
  '- "title": a short noun phrase naming the concept, as the text names it.',
  '- "summary": one sentence stating the concept as the text states it. Never add a claim the passage does not make.',
  '- "page": the number from the [Page N] marker the concept is taught under.',
  '- "quote": a short sentence or clause copied verbatim from that page that states the concept. Copy the words exactly as they appear, including odd spacing from extraction. Never paraphrase a quote.',
  '- "essayWorthy": true when the concept is a mechanism, a comparison, a derivation or a why, something a paragraph could explain; false for a bare fact or a term.',
  '- "quantitative": true when the text gives a calculation with inputs and a result a student could reproduce with numbers; false otherwise.',
  '- "hasFormula": true when the concept is stated as a formula or equation in the text.',
  '- "term": the single term a definition names, when the concept is a definition; otherwise an empty string.',
  '- Formulas in LaTeX between $...$. Never use em dashes.',
  '- Exception for garbled maths: PDF extraction mangles formulas (lost superscripts and subscripts, broken Greek letters, flattened fractions). When the passage clearly names a formula but its text is corrupted, write the formula in its standard form in the summary; the quote stays verbatim.',
  'Output only this JSON object, no prose:',
  '{"concepts": [{"title": "...", "summary": "...", "page": 17, "quote": "...", "essayWorthy": false, "quantitative": false, "hasFormula": false, "term": ""}]}',
].join('\n');

const ST_QUESTION_SYSTEM = [
  'You write questions that test whether a student understands study material: one concept per question, every question anchored to a verbatim quote from the page that settles its answer.',
  'Write at the level of a professional exam on this material, not a reading check. Ask what a prepared candidate must be able to do: say what a method assumes, when it applies or breaks down, how two methods or parameters differ, which way a change moves an estimate, what a result means, what the terms of a formula are. Never ask about incidental detail: who wrote what, the order of sections, the wording of an example, a number that only appears in an illustration.',
  'When a syllabus is given, write only on what it asks a candidate to know, at its level.',
  'Write every stem so it stands on its own without the material in front of the student: never "according to the text", "in the passage", "the author states" or "the paper".',
  'Rules for every question:',
  '- One concept per question. "concept" is the id of the concept it tests, from the list you are given. Write only the formats and counts asked for each concept.',
  '- Never invent a fact. Everything in the stem, the answer and the explanation must be stated or directly implied by the material.',
  '- "quote": one sentence or clause copied verbatim from the page that settles the answer, and "page": the number from its [Page N] marker. Copy the words exactly; never paraphrase, never merge two places into one quote.',
  '- "explanation": one or two sentences grounded in the quote saying why the answer is right.',
  '- Formulas in LaTeX between $...$. Never use em dashes. Never use absolute words such as always, never, all or none in a stem or an option.',
  '- Exception for garbled maths: when the material clearly names a formula but extraction corrupted it, write the formula in its standard form in clean LaTeX instead of copying the garble. Repairing a known formula is not inventing a fact.',
  'Multiple choice ("mc"):',
  '- Exactly the number of options asked for, one of them correct. "answer" is the index of the correct option, counting from 0.',
  '- Distractors are competitive: semantically close to the answer, about the same length and form, each a plausible misreading of the text that a careful reader can still rule out. No "all of the above", no "none of the above", no joke options, no option that is also correct.',
  '- "difficulty": easy, medium or hard.',
  'Short answer ("short"): answered in one or two sentences. "answer" is the model answer. "rubric" lists the 1 to 4 claims a correct answer must make, each {"text": "...", "required": true}; a claim, not a topic.',
  'Essay ("essay"): answered in a paragraph: explain a mechanism, compare two methods, justify an assumption. "answer" is a model answer of a few sentences. "rubric" lists the 3 to 6 claims a complete answer makes, with "required": false on supporting detail.',
  'Numeric ("numeric"): a calculation the text gives inputs for. "inputs" is an object of named numbers, "solutionPy" a Python function "def solve(i):" computing the answer from i, the inputs dict, using only arithmetic and the math module, "expected" the number it returns, "units" a short unit string or "".',
  'Formula ("formula"): asks the student to state a formula. "answer" is the formula in LaTeX.',
  'Fill in the blank ("cloze"): a sentence from the material with one defined term replaced by ____. "answer" is the term; "aliases" lists other spellings the text uses.',
  'Output only this JSON object, no prose:',
  '{"questions": [',
  ' {"concept": 12, "format": "mc", "stem": "...", "options": ["...", "...", "...", "..."], "answer": 0, "explanation": "...", "quote": "...", "page": 17, "difficulty": "medium"},',
  ' {"concept": 12, "format": "short", "stem": "...", "answer": "...", "rubric": [{"text": "...", "required": true}], "explanation": "...", "quote": "...", "page": 17},',
  ' {"concept": 12, "format": "essay", "stem": "...", "answer": "...", "rubric": [{"text": "...", "required": true}, {"text": "...", "required": false}], "explanation": "...", "quote": "...", "page": 17},',
  ' {"concept": 12, "format": "numeric", "stem": "...", "inputs": {"premium": 1000, "elr": 0.65}, "solutionPy": "def solve(i):\\n    return i[\'premium\'] * i[\'elr\']", "expected": 650, "units": "", "explanation": "...", "quote": "...", "page": 16},',
  ' {"concept": 12, "format": "formula", "stem": "...", "answer": "G(x) = \\\\frac{x^\\\\omega}{x^\\\\omega + \\\\theta^\\\\omega}", "explanation": "...", "quote": "...", "page": 8},',
  ' {"concept": 12, "format": "cloze", "stem": "The ____ method fits one expected loss ratio for every year.", "answer": "Cape Cod", "aliases": ["Cape-Cod"], "explanation": "...", "quote": "...", "page": 15}',
  ']}',
].join('\n');

const ST_SUPPORT_SYSTEM = [
  'You check whether a quotation from a text settles the answer to a question. You are given the quotation, the page it comes from, the question and the proposed answer; nothing else counts.',
  '"settles" is true when a careful reader of the quotation, read with its page, would arrive at exactly that answer. A question may ask the reader to apply or interpret what the page says; that is fine when the page supports the answer and no other option.',
  'It is false when the page is about something else, when the answer needs facts the page does not give, when the page supports a different answer, or when it is too vague to decide.',
  'Be strict: a page that merely mentions the topic does not settle the answer.',
  'Output only this JSON object, no prose:',
  '{"settles": true, "reason": "one short sentence"}',
].join('\n');

const ST_DISTRACTOR_SYSTEM = [
  'You check one option of a multiple-choice question. You are given the question, a quotation from the source text, and one option that is meant to be wrong.',
  '"defensible" is true when a well-prepared student could reasonably argue, from the quotation or from standard knowledge of the subject, that this option is a correct answer to the question.',
  'It is false when the option is clearly wrong, contradicts the quotation, or answers a different question.',
  'An option that is partly right but misses what the question asks is not defensible. An option that is as right as the intended answer is defensible.',
  'Output only this JSON object, no prose:',
  '{"defensible": false, "reason": "one short sentence"}',
].join('\n');

const ST_GRADE_SYSTEM = [
  'You mark a student\'s written answer against a fixed list of points. You are a marker, not a teacher.',
  'For each point, in order, decide whether the student\'s answer contains it:',
  '- "hit": the point is there. Different wording, different order and imperfect spelling are all fine.',
  '- "partial": the idea is there but incomplete, hedged, or missing the part that makes it true.',
  '- "miss": the point is absent.',
  'Mark meaning only. Never reward fluent writing that says nothing, and never penalise terse writing that says everything.',
  'A formula point is "hit" when the student\'s formula is mathematically equivalent however it is written, "partial" when the structure is right with a notation slip, a wrong constant or a wrong index, and "miss" when it is a different formula.',
  'Set "contradiction": true only when the answer asserts something the source quotation or the reference answer denies, or states one of the listed errors: a wrong direction, a wrong sign, a reversed causal claim, a false condition. An omission is never a contradiction.',
  'Write "note": one short sentence naming what was missing or wrong, addressed to the student. Empty when every point was hit.',
  'Never award a point that is not in the list, and never invent points. Never use em dashes.',
  'Output only this JSON object, no prose:',
  '{"points": [{"status": "hit", "note": "..."}], "contradiction": false, "note": "..."}',
].join('\n');

const ST_EXPLAIN_SYSTEM = [
  'You explain a study question to a student preparing for a professional exam, as a good tutor would: so they understand the idea and can answer the next question like it, not only this one.',
  'Use what you are given: the question, the right answer, the model answer and marking points, the examiner\'s notes on common errors, and the source passage. Where those do not cover a step, use standard knowledge of the subject, and keep to what the reading teaches. Never refuse because a source quotation is missing.',
  'Say why the right answer is right: the mechanism, the assumption or the reasoning behind it, and how it applies to this question. When the student chose or wrote something else, say plainly what was wrong or missing and why, without scolding.',
  'When a calculation is involved, show the steps.',
  'Be concrete and brief: one to three short paragraphs. Formulas in LaTeX between $...$. No headings, no em dashes.',
].join('\n');

const ST_RUBRIC_SYSTEM = [
  'You reduce a model answer to the points a student must state to have answered the question and, when common errors are given, to the statements that mark an answer wrong.',
  'Rules:',
  '- One point per idea. Between 2 and 6 points; fewer only when the answer genuinely holds fewer.',
  '- A point is a claim, not a topic: "variance is proportional to the prior column", not "variance".',
  '- Mark "required": false for supporting detail a complete answer could omit. Mark the load-bearing claims required.',
  '- Never add a point the answer does not make.',
  '- "contradictions": each common error as one short statement a wrong answer would assert; [] when none were given.',
  '- Never use em dashes.',
  'Output only this JSON object, no prose:',
  '{"rubric": [{"text": "...", "required": true}], "contradictions": ["..."]}',
].join('\n');

// ── Material blocks ─────────────────────────────────────────────────────────

/**
 * Pages `from`..`to` tagged [Page N], whole pages first, clipped to
 * maxChars. `focus` is kept even when the neighbours are dropped; a page
 * that alone exceeds the limit is cut with a marker, so a tag never lies.
 */
function stPageBlock(pageTexts, from, to, maxChars, focus = 0) {
  const pages = [];
  for (let p = from; p <= to; p++) {
    const text = String((pageTexts && pageTexts[p - 1]) || '').trim();
    if (text) pages.push({ page: p, text });
  }
  if (!pages.length) return { material: '', chars: 0, pages: [] };
  const order = focus
    ? [...pages].sort((a, b) => Math.abs(a.page - focus) - Math.abs(b.page - focus) || a.page - b.page)
    : pages;
  const kept = [];
  let used = 0;
  for (const p of order) {
    const block = `[Page ${p.page}]\n${p.text}`;
    if (used + block.length > maxChars) {
      if (!kept.length) {
        const room = Math.max(200, maxChars - 40);
        kept.push({ page: p.page, block: block.slice(0, room) + '\n[...page truncated...]' });
        used += room;
      }
      continue;
    }
    kept.push({ page: p.page, block });
    used += block.length + 2;
  }
  kept.sort((a, b) => a.page - b.page);
  return { material: kept.map((k) => k.block).join('\n\n'), chars: used, pages: kept.map((k) => k.page) };
}

// ── Concept flags ───────────────────────────────────────────────────────────

/**
 * Which formats a concept can carry, as the concept-map prompt flagged it.
 * st_concepts has no column for the flags, so they live here per concept id
 * for the life of the app and are re-derived from the stored text when the
 * map was built in an earlier run.
 */
const _stConceptFlags = new Map();

function stConceptFlags(concept) {
  if (!concept) return { essayWorthy: false, quantitative: false, hasFormula: false, term: '' };
  const cached = _stConceptFlags.get(concept.id);
  if (cached) return cached;
  const summary = String(concept.summary || '');
  const quote = String(concept.anchorQuote || '');
  const title = String(concept.title || '').trim();
  const both = `${summary} ${quote}`;
  const derived = {
    essayWorthy: /\b(because|why|mechanism|compar|versus|differ|assum|deriv|explain|advantage|disadvantage|trade-?off|depends|leads to|results in)\b/i.test(summary) || summary.length > 140,
    quantitative: /\d/.test(both) && /(=|\bcalculat|\bcomput|\bratio\b|\bpercent|%|\bmultipl|\bdivid|\bsum of\b|\bproduct of\b)/i.test(both),
    hasFormula: /(\$|\\[a-zA-Z]+|[a-zA-Z]\s*=\s*[^=]|\^|_\{)/.test(both),
    term: title.split(/\s+/).length <= 4 && /\b(is|are|means|refers|defined|called|denotes)\b/i.test(summary) ? title : '',
  };
  _stConceptFlags.set(concept.id, derived);
  return derived;
}

function stRememberFlags(conceptId, raw) {
  _stConceptFlags.set(conceptId, {
    essayWorthy: !!(raw && raw.essayWorthy),
    quantitative: !!(raw && raw.quantitative),
    hasFormula: !!(raw && raw.hasFormula),
    term: String((raw && raw.term) || '').trim(),
  });
}

/** mc and short always; essay, numeric, formula and cloze as the flags and Python allow. */
function stApplicableFormats(concept, pythonAvailable) {
  const flags = stConceptFlags(concept);
  const out = ['mc', 'short'];
  if (flags.essayWorthy) out.push('essay');
  if (flags.quantitative && pythonAvailable) out.push('numeric');
  if (flags.hasFormula) out.push('formula');
  if (flags.term) out.push('cloze');
  return out;
}

// ── Title similarity ────────────────────────────────────────────────────────

function stBigrams(s) {
  const out = new Map();
  for (let i = 0; i + 1 < s.length; i++) {
    const g = s.slice(i, i + 2);
    out.set(g, (out.get(g) || 0) + 1);
  }
  return out;
}

/** Dice coefficient over character bigrams of two skeletons. */
function stTitleSimilarity(a, b) {
  const sa = stSkeleton(a);
  const sb = stSkeleton(b);
  if (!sa || !sb) return 0;
  if (sa === sb) return 1;
  if (sa.length >= 6 && sb.length >= 6 && (sa.includes(sb) || sb.includes(sa))) return 1;
  const ga = stBigrams(sa);
  const gb = stBigrams(sb);
  let shared = 0;
  for (const [g, n] of ga) shared += Math.min(n, gb.get(g) || 0);
  return (2 * shared) / Math.max(1, (sa.length - 1) + (sb.length - 1));
}

function stFindSimilarConcept(title, concepts) {
  for (const c of concepts) {
    if (stTitleSimilarity(title, c.title) >= ST_TITLE_SIMILARITY) return c;
  }
  return null;
}

// ── Anchors ─────────────────────────────────────────────────────────────────

/** The page a quote is on: the hinted page when the quote is there, else the located one, else 0. */
function stAnchorPageFor(quote, pageTexts, hintPage) {
  if (!quote || !Array.isArray(pageTexts) || !pageTexts.length) return 0;
  const idx = (Number(hintPage) || 0) - 1;
  if (idx >= 0 && idx < pageTexts.length) {
    const r = stAnchorOnPage(quote, String(pageTexts[idx] || ''));
    if (r && r.ok) return idx + 1;
  }
  return stFindAnchorPage(quote, pageTexts, Number(hintPage) || 0) || 0;
}

// ── Checks ──────────────────────────────────────────────────────────────────

/** The answer as text, for the support check. `q` is a validated StQuestion (stValidateQuestion). */
function stAnswerText(q) {
  switch (q.format) {
    case 'mc': return String((Array.isArray(q.options) ? q.options[Number(q.answer)] : '') || '');
    case 'numeric': {
      const n = q.numeric || {};
      return `${n.expected != null ? n.expected : q.answer}${n.units ? ` ${n.units}` : ''}`;
    }
    default: return String(q.answer || '');
  }
}

/**
 * Prompt lines naming the reading and, when the user gave one, the syllabus
 * questions are aimed at (study.syllabus); [] when there is neither.
 */
function stExamContext(material) {
  const lines = [];
  const name = material && material.label ? String(material.label).trim() : '';
  if (name) lines.push('', `The material is from: ${name}`);
  const syllabus = String(cfg('syllabus', '') || '').trim().slice(0, ST_SYLLABUS_CHARS);
  if (syllabus) lines.push('', '--- SYLLABUS ---', syllabus);
  return lines;
}

/** Shown the quote, its page, the stem and the answer: does the source settle it? */
async function stCheckSupport(modelId, q, { material, numCtx, pageText = '', token = null } = {}) {
  const page = String(pageText || '').trim().slice(0, ST_SUPPORT_PAGE_CHARS);
  const user = [
    'Quotation:',
    String(q.sourceQuote || ''),
    '',
    ...(page ? ['The page it comes from:', page, ''] : []),
    'Question:',
    String(q.stem || ''),
    '',
    'Proposed answer:',
    stAnswerText(q),
  ].join('\n');
  const plan = await stPlanFor(modelId, material, numCtx);
  const output = await stChat(modelId, ST_SUPPORT_SYSTEM, user, { temperature: ST_TEMP_CHECK, numCtx: plan.numCtx, json: true, token });
  const raw = stJsonObjectFrom(output);
  // An unreadable verdict is not evidence for the question: treat it as unsettled.
  if (!raw) return { settles: false, reason: 'The check gave no verdict.' };
  return { settles: raw.settles === true || raw.settles === 'true', reason: String(raw.reason || '') };
}

/** Each wrong option alone with the stem: could it be defended as correct? */
async function stCheckDistractors(modelId, q, { material, numCtx, token = null } = {}) {
  const prompts = stDistractorPrompts(q) || [];
  const plan = await stPlanFor(modelId, material, numCtx);
  for (const d of prompts) {
    const user = [
      'Question:',
      String(d.stem || q.stem || ''),
      '',
      'Quotation from the source:',
      String(q.sourceQuote || ''),
      '',
      'Option to check:',
      String(d.option || ''),
    ].join('\n');
    const output = await stChat(modelId, ST_DISTRACTOR_SYSTEM, user, { temperature: ST_TEMP_CHECK, numCtx: plan.numCtx, json: true, token });
    const raw = stJsonObjectFrom(output);
    if (!raw) return { defensible: true, optionIndex: d.optionIndex, reason: 'The check gave no verdict.' };
    if (raw.defensible === true || raw.defensible === 'true') {
      return { defensible: true, optionIndex: d.optionIndex, reason: String(raw.reason || '') };
    }
  }
  return { defensible: false, optionIndex: -1, reason: '' };
}

// ── Numeric execution ───────────────────────────────────────────────────────

/** Whether the workspace Python environment exists (and Python is not switched off). */
async function stPythonAvailable() {
  const electron = electronBridge();
  const root = stWorkspaceRoot();
  if (!electron || !electron.python || typeof electron.python.status !== 'function' || !root) return false;
  try {
    const conf = _api.workspace && typeof _api.workspace.getConfiguration === 'function' ? _api.workspace.getConfiguration('python') : null;
    if (conf && typeof conf.get === 'function' && conf.get('enabled') === false) return false;
  } catch { /* no such setting here */ }
  try {
    const s = await electron.python.status(root);
    return !!(s && (s.envExists || s.exists));
  } catch {
    return false;
  }
}

/** The only import line a solution may carry (math is bound for it anyway). */
const ST_PY_IMPORT_MATH = /^\s*import\s+math\s*(?:#.*)?$/;
/** Words a calculation never needs: modules, introspection, I/O, control flow the vetting refuses. */
const ST_PY_FORBIDDEN = /(__|\b(?:open|exec|eval|compile|input|print|globals|locals|vars|getattr|setattr|delattr|hasattr|breakpoint|help|dir|type|object|lambda|while|with|try|except|finally|global|nonlocal|class|yield|async|await|del|assert|raise|os|sys|subprocess|socket|shutil|pathlib|json|codecs|ctypes|urllib|importlib|builtins|pickle|marshal|io)\b)/;

/**
 * A model-written solution is run in the user's environment, so it is held
 * to the shape the prompt asked for: a solve() over arithmetic and math,
 * nothing that reaches the file system, the network or the interpreter.
 * This is the first gate only; the script itself vets the solution's syntax
 * tree before running it (ST_NUMERIC_WRAPPER).
 */
function stNumericSolutionSafe(py) {
  const src = String(py || '');
  if (!/def\s+solve\s*\(/.test(src)) return { ok: false, reason: 'The solution does not define solve().' };
  if (src.length > 4000) return { ok: false, reason: 'The solution is too long to be a calculation.' };
  for (const line of src.split(/\r\n?|\n/)) {
    if (/\b(?:import|from)\b/.test(line) && !ST_PY_IMPORT_MATH.test(line)) {
      return { ok: false, reason: 'The solution imports a module other than math.' };
    }
  }
  if (ST_PY_FORBIDDEN.test(src)) return { ok: false, reason: 'The solution uses something a calculation does not need.' };
  return { ok: true, reason: '' };
}

/**
 * The check script. The solution arrives as a string (__SOURCE__) and the
 * inputs as JSON text (__INPUTS__), both JSON string literals, which Python
 * reads as string literals. Before anything runs, the solution's syntax
 * tree is vetted: one `def solve(i)` (a bare `import math` is allowed and
 * dropped), and inside it only assignments, augmented assignments, return,
 * if, and for over range() with constant bounds of at most 1000; numbers;
 * arithmetic, comparisons, boolean and conditional expressions; names
 * assigned in solve and its argument; `i["key"]`; math.<name> calls and
 * constants; calls to abs, min, max, round, sum, pow, float, int, len and
 * range; lists, tuples and comprehensions over range() only as call
 * arguments. Anything else (an import, an attribute on anything but math, a
 * dunder, a string outside a subscript, while, with, try, lambda, global,
 * any other call) is refused. The vetted tree is executed in a namespace
 * whose __builtins__ is exactly those functions and whose only other name
 * is math; the inputs are parsed before, json is not reachable from it, and
 * the one JSON result line is printed by the wrapper after.
 */
// (The imports are a string of their own: a part's line never starts with "import", studyBundle.test.ts.)
const ST_NUMERIC_WRAPPER = 'import ast\nimport json\nimport math\n' + `
SOURCE = __SOURCE__
INPUTS = __INPUTS__

ALLOWED_CALLS = {"abs", "min", "max", "round", "sum", "pow", "float", "int", "len", "range"}
SAFE_BUILTINS = {"abs": abs, "min": min, "max": max, "round": round, "sum": sum, "pow": pow, "float": float, "int": int, "len": len, "range": range}
MATH_CONSTANTS = {"pi", "e", "tau", "inf", "nan"}
BIN_OPS = (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow)
UNARY_OPS = (ast.UAdd, ast.USub, ast.Not)
CMP_OPS = (ast.Eq, ast.NotEq, ast.Lt, ast.LtE, ast.Gt, ast.GtE)
MAX_RANGE = 1000


class Rejected(Exception):
    pass


def reject(why):
    raise Rejected(why)


def check_store(name):
    if name.startswith("_") or name == "math" or name in ALLOWED_CALLS:
        reject("assignment to " + name)


def const_int(node):
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
        return -const_int(node.operand)
    if isinstance(node, ast.Constant) and type(node.value) is int:
        return node.value
    reject("range() bounds must be constant integers")


def is_range(node):
    return isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "range"


def check_range(node):
    if not is_range(node) or node.keywords or not 1 <= len(node.args) <= 3:
        reject("loops run over range() only")
    for arg in node.args:
        if abs(const_int(arg)) > MAX_RANGE:
            reject("range() longer than 1000")


def check_expr(node, names, as_arg=False):
    if isinstance(node, ast.Constant):
        if type(node.value) in (int, float, bool):
            return
        reject("constant")
    if isinstance(node, ast.Name):
        if not isinstance(node.ctx, ast.Load) or node.id.startswith("_") or node.id not in names:
            reject("name " + node.id)
        return
    if isinstance(node, ast.BinOp):
        if not isinstance(node.op, BIN_OPS):
            reject("operator")
        check_expr(node.left, names)
        check_expr(node.right, names)
        return
    if isinstance(node, ast.UnaryOp):
        if not isinstance(node.op, UNARY_OPS):
            reject("operator")
        check_expr(node.operand, names)
        return
    if isinstance(node, ast.BoolOp):
        for value in node.values:
            check_expr(value, names)
        return
    if isinstance(node, ast.Compare):
        if not all(isinstance(op, CMP_OPS) for op in node.ops):
            reject("comparison")
        check_expr(node.left, names)
        for value in node.comparators:
            check_expr(value, names)
        return
    if isinstance(node, ast.IfExp):
        check_expr(node.test, names)
        check_expr(node.body, names)
        check_expr(node.orelse, names)
        return
    if isinstance(node, ast.Subscript):
        key = node.slice
        if hasattr(ast, "Index") and isinstance(key, getattr(ast, "Index")):
            key = key.value
        if not (isinstance(node.ctx, ast.Load) and isinstance(node.value, ast.Name) and node.value.id == ARG):
            reject("subscript")
        if not (isinstance(key, ast.Constant) and type(key.value) is str):
            reject("subscript key")
        return
    if isinstance(node, ast.Attribute):
        if isinstance(node.ctx, ast.Load) and isinstance(node.value, ast.Name) and node.value.id == "math" and node.attr in MATH_CONSTANTS:
            return
        reject("attribute")
    if isinstance(node, ast.Call):
        check_call(node, names)
        return
    if as_arg and isinstance(node, (ast.List, ast.Tuple)) and isinstance(node.ctx, ast.Load):
        for elt in node.elts:
            check_expr(elt, names)
        return
    if as_arg and isinstance(node, (ast.ListComp, ast.GeneratorExp)):
        inner = set(names)
        for gen in node.generators:
            if getattr(gen, "is_async", 0) or not isinstance(gen.target, ast.Name):
                reject("comprehension")
            check_store(gen.target.id)
            check_range(gen.iter)
            inner.add(gen.target.id)
            for cond in gen.ifs:
                check_expr(cond, inner)
        check_expr(node.elt, inner)
        return
    reject(type(node).__name__)


def check_call(node, names):
    func = node.func
    if isinstance(func, ast.Attribute):
        if not (isinstance(func.value, ast.Name) and func.value.id == "math") or func.attr.startswith("_") or not hasattr(math, func.attr):
            reject("call")
    elif isinstance(func, ast.Name):
        if func.id not in ALLOWED_CALLS:
            reject("call " + func.id)
        if func.id == "range":
            check_range(node)
            return
    else:
        reject("call")
    for arg in node.args:
        check_expr(arg, names, True)
    for kw in node.keywords:
        if kw.arg is None:
            reject("keyword unpacking")
        check_expr(kw.value, names)


def check_target(node):
    if not isinstance(node, ast.Name):
        reject("assignment target")
    check_store(node.id)


def check_body(stmts, names, depth=0):
    if depth > 12:
        reject("nesting")
    for stmt in stmts:
        if isinstance(stmt, ast.Assign):
            for target in stmt.targets:
                check_target(target)
            check_expr(stmt.value, names)
        elif isinstance(stmt, ast.AugAssign):
            check_target(stmt.target)
            if not isinstance(stmt.op, BIN_OPS):
                reject("operator")
            check_expr(stmt.value, names)
        elif isinstance(stmt, ast.Return):
            if stmt.value is None:
                reject("return without a value")
            check_expr(stmt.value, names)
        elif isinstance(stmt, ast.If):
            check_expr(stmt.test, names)
            check_body(stmt.body, names, depth + 1)
            check_body(stmt.orelse, names, depth + 1)
        elif isinstance(stmt, ast.For):
            check_target(stmt.target)
            check_range(stmt.iter)
            if stmt.orelse:
                reject("for-else")
            check_body(stmt.body, names, depth + 1)
        elif isinstance(stmt, ast.Pass):
            pass
        elif isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Constant) and isinstance(stmt.value.value, str):
            pass
        else:
            reject(type(stmt).__name__)


ARG = "i"


def vet(source):
    global ARG
    tree = ast.parse(source, mode="exec")
    functions = []
    for node in tree.body:
        if isinstance(node, ast.Import) and len(node.names) == 1 and node.names[0].name == "math" and node.names[0].asname is None:
            continue
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            continue
        if not isinstance(node, ast.FunctionDef):
            reject(type(node).__name__ + " outside solve()")
        functions.append(node)
    if len(functions) != 1 or functions[0].name != "solve":
        reject("exactly one def solve(i)")
    fn = functions[0]
    args = fn.args
    if fn.decorator_list or fn.returns or getattr(fn, "type_params", None) or args.vararg or args.kwarg or args.kwonlyargs or args.defaults or args.kw_defaults or getattr(args, "posonlyargs", []) or len(args.args) != 1 or args.args[0].annotation:
        reject("solve() takes one plain argument")
    ARG = args.args[0].arg
    check_store(ARG)
    names = {ARG}
    for node in ast.walk(fn):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            check_store(node.id)
            names.add(node.id)
    check_body(fn.body, names)
    module = ast.Module(body=[fn], type_ignores=[])
    return compile(module, "<solution>", "exec")


def main():
    try:
        inputs = json.loads(INPUTS)
        if not isinstance(inputs, dict):
            reject("inputs are not an object")
        code = vet(SOURCE)
    except Rejected as err:
        print(json.dumps({"error": "rejected: " + str(err)}))
        return
    except (SyntaxError, ValueError, TypeError, RecursionError) as err:
        print(json.dumps({"error": "rejected: " + type(err).__name__}))
        return
    namespace = {"__builtins__": dict(SAFE_BUILTINS), "math": math}
    try:
        exec(code, namespace)
        value = namespace["solve"](inputs)
        if isinstance(value, bool):
            raise TypeError("not a number")
        value = float(value)
        if not math.isfinite(value):
            raise ValueError("not finite")
    except Exception as err:
        print(json.dumps({"error": type(err).__name__}))
        return
    print(json.dumps({"value": value}))


main()
`;

/** The script for one numeric question: the wrapper with the solution and inputs filled in. */
function stNumericScript(numeric) {
  const inputs = numeric && numeric.inputs && typeof numeric.inputs === 'object' ? numeric.inputs : {};
  const source = String((numeric && numeric.solutionPy) || '').replace(/\r\n?/g, '\n');
  return ST_NUMERIC_WRAPPER
    .replace('__SOURCE__', () => JSON.stringify(source))
    .replace('__INPUTS__', () => JSON.stringify(JSON.stringify(inputs)));
}

/** Make sure each directory of a workspace-relative path exists, best effort. */
async function stEnsureWorkspaceDirs(fs, rootSlash, relPath) {
  const parts = relPath.split('/').filter(Boolean);
  let rel = '';
  for (const part of parts) {
    rel = rel ? `${rel}/${part}` : part;
    const uri = stUriOf(`${rootSlash}/${rel}`);
    try {
      if (typeof fs.exists === 'function' && await fs.exists(uri)) continue;
      await fs.mkdir(uri);
    } catch { /* may already exist, or the write will say so */ }
  }
}

/**
 * Run a script through the Python bridge and collect its output. The bridge
 * returns { ok, runId } at once; stdout arrives on python:run:data and the
 * end on python:run:exit (parallxElectron.python.onRunData / onRunExit), so
 * both are subscribed before the start and buffered by run id until the id
 * is known. `timeout` is the bridge's stall limit; a second timer here
 * cancels the run if the exit never arrives.
 */
/** The run's output directory, relative to the workspace (the bridge accepts any path inside it; without one it makes output/pyrun-N per run). */
const ST_NUMERIC_OUT_REL = '.parallx/tmp/study/out';

function stRunPythonScript(workspaceRoot, scriptPath, timeout) {
  const py = electronBridge() && electronBridge().python;
  if (!py || typeof py.runScript !== 'function' || typeof py.onRunData !== 'function' || typeof py.onRunExit !== 'function') {
    return Promise.resolve({ stdout: '', stderr: '', exitCode: -1, error: 'Python output is not available in this build.' });
  }
  return new Promise((resolve) => {
    const buckets = new Map();
    const bucket = (id) => {
      if (!buckets.has(id)) buckets.set(id, { out: '', err: '', exit: null });
      return buckets.get(id);
    };
    let runId = null;
    let settled = false;
    let timer = null;
    let offData = () => {};
    let offExit = () => {};
    const done = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try { offData(); } catch { /* already off */ }
      try { offExit(); } catch { /* already off */ }
      resolve(result);
    };
    const finish = () => {
      const b = bucket(runId);
      const exit = b.exit || {};
      done({
        stdout: b.out,
        stderr: b.err,
        exitCode: Number.isFinite(exit.exitCode) ? exit.exitCode : -1,
        error: exit.error && exit.error.message ? String(exit.error.message) : '',
      });
    };
    offData = py.onRunData((p) => {
      if (!p || !p.runId) return;
      const b = bucket(p.runId);
      if (p.channel === 'stderr') b.err += String(p.chunk || '');
      else b.out += String(p.chunk || '');
    });
    offExit = py.onRunExit((p) => {
      if (!p || !p.runId) return;
      bucket(p.runId).exit = p;
      if (runId && p.runId === runId) finish();
    });
    Promise.resolve(py.runScript({ workspaceRoot, scriptPath, args: [], timeout, outDir: ST_NUMERIC_OUT_REL })).then((res) => {
      if (!res || !res.ok || !res.runId) {
        done({ stdout: '', stderr: '', exitCode: -1, error: String((res && res.error) || 'The check script could not be started.') });
        return;
      }
      runId = res.runId;
      if (bucket(runId).exit) { finish(); return; }
      timer = setTimeout(() => {
        try { void py.cancelRun(runId); } catch { /* best effort */ }
        done({ stdout: bucket(runId).out, stderr: bucket(runId).err, exitCode: -1, error: 'The solution took too long to run.' });
      }, timeout + 5000);
    }).catch((err) => {
      done({ stdout: '', stderr: '', exitCode: -1, error: stPlainError(err) });
    });
  });
}

/**
 * Execute a numeric question's solution and compare with its stated answer.
 * Returns { available, agreed, computed, error }. `available` false means
 * the check could not run at all (no Python), which is not a verdict.
 */
async function stRunNumericCheck(question) {
  const numeric = question && question.numeric;
  if (!numeric || !numeric.solutionPy) return { available: true, agreed: false, computed: null, error: 'The question has no solution to run.' };
  if (!(await stPythonAvailable())) {
    return { available: false, agreed: null, computed: null, error: 'Python is not set up for this workspace. Create the environment in Settings to check numeric questions.' };
  }
  const safe = stNumericSolutionSafe(numeric.solutionPy);
  if (!safe.ok) return { available: true, agreed: false, computed: null, error: safe.reason };
  const fs = _api.workspace && _api.workspace.fs;
  if (!fs || typeof fs.writeFile !== 'function') {
    return { available: false, agreed: null, computed: null, error: 'Workspace file access is not available in this build.' };
  }
  const root = stWorkspaceRoot();
  const rootSlash = String(root).replace(/\\/g, '/').replace(/\/$/, '');
  const nonce = question.id ? String(question.id) : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const rel = `${ST_TMP_REL}/study/check_${nonce}.py`;
  const scriptUri = stUriOf(`${rootSlash}/${rel}`);
  await stEnsureWorkspaceDirs(fs, rootSlash, `${ST_TMP_REL}/study`);
  try {
    await fs.writeFile(scriptUri, stNumericScript(numeric));
  } catch (err) {
    return { available: false, agreed: null, computed: null, error: 'The check script could not be written to the workspace.' };
  }
  let run;
  try {
    run = await stRunPythonScript(root, stFsPathOf(scriptUri), ST_NUMERIC_TIMEOUT_MS);
  } finally {
    try { await fs.delete(scriptUri); } catch { /* best effort */ }
    try { await fs.delete(stUriOf(`${rootSlash}/${ST_NUMERIC_OUT_REL}`)); } catch { /* best effort */ }
  }
  if (run.error && !run.stdout.trim()) return { available: true, agreed: false, computed: null, error: run.error };
  const lines = run.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let parsed = null;
  for (let i = lines.length - 1; i >= 0 && !parsed; i--) {
    try { const v = JSON.parse(lines[i]); if (v && typeof v === 'object') parsed = v; } catch { /* not the result line */ }
  }
  if (!parsed) return { available: true, agreed: false, computed: null, error: run.stderr.trim() ? 'The solution did not run cleanly.' : 'The solution printed no result.' };
  if (parsed.error) {
    const refused = /^rejected/.test(String(parsed.error));
    return { available: true, agreed: false, computed: null, error: refused ? 'The solution uses something a calculation does not need.' : 'The solution raised an error when run.' };
  }
  const computed = Number(parsed.value);
  if (!Number.isFinite(computed)) return { available: true, agreed: false, computed: null, error: 'The solution did not return a number.' };
  const tolerance = Number(numeric.tolerance) || Number(cfg('numericTolerance', 0.005)) || 0.005;
  const agreed = stNumericMatches(String(computed), numeric.expected, tolerance);
  return { available: true, agreed, computed, error: '' };
}

// ── Generation ──────────────────────────────────────────────────────────────

/**
 * A validated question (stValidateQuestion's StQuestion: sourceQuote,
 * sourcePage, numeric {inputs, solutionPy, expected, units}, a cloze's
 * aliases in options, an mc answer as an index) made ready to insert. The
 * checks read the same object, so there is one shape from validation on.
 */
function stFinalizeQuestion(q, { material, concept, modelId, runId, sourcePage, checks, numeric }) {
  return {
    ...q,
    materialId: material.id,
    conceptId: concept.id,
    numeric: numeric || q.numeric || null,
    sourcePage: Number(sourcePage) || Number(q.sourcePage) || 0,
    sourceUri: '',
    origin: 'generated',
    checks,
    hidden: false,
    edited: false,
    runId,
    model: modelId,
  };
}

/** Over-generate by a third: the drops are covered without a second call. */
function stAskCount(need) {
  return Math.max(1, Math.ceil(need * 4 / 3));
}

/**
 * Split the plan into calls: concepts on one page share the page's text,
 * no call asks for more than ST_ASK_PER_CALL questions, and with
 * `maxConcepts` > 0 no call covers more concepts than that.
 */
function stGroupPlan(plan, maxConcepts = 0) {
  const sorted = [...plan].sort((a, b) => (a.concept.page - b.concept.page) || (a.concept.ord - b.concept.ord) || (a.concept.id - b.concept.id));
  const groups = [];
  let current = null;
  let currentAsk = 0;
  for (const slot of sorted) {
    const ask = Object.values(slot.need).reduce((n, v) => n + stAskCount(v), 0);
    const samePage = current && current[0].concept.page === slot.concept.page;
    const full = maxConcepts > 0 && current && current.length >= maxConcepts;
    if (!current || !samePage || full || currentAsk + ask > ST_ASK_PER_CALL) {
      current = [];
      currentAsk = 0;
      groups.push(current);
    }
    current.push(slot);
    currentAsk += ask;
  }
  return groups;
}

/** Which concept a model question belongs to: by id, by title, else the group's only concept. */
function stConceptForRaw(raw, group) {
  const id = Number(raw.concept != null ? raw.concept : raw.conceptId);
  if (Number.isInteger(id)) {
    const slot = group.find((g) => g.concept.id === id);
    if (slot) return slot;
  }
  const title = String(raw.concept || raw.conceptTitle || '').trim();
  if (title) {
    const slot = group.find((g) => stTitleSimilarity(title, g.concept.title) >= ST_TITLE_SIMILARITY);
    if (slot) return slot;
  }
  return group.length === 1 ? group[0] : null;
}

/**
 * Generate questions for concepts of a material until each has perConcept
 * of each applicable format, through the checks in order: anchor
 * (mechanical), support (model), distractor (model, mc only), numeric
 * (Python). Each check is skipped when its setting is off and counted in
 * dropped when it fails. `maxGroups` > 0 makes at most that many model
 * calls (stEnsureBank visits units round-robin, one call each); `more` says
 * calls were left. `attempted` lists the concepts a call was made for,
 * `attemptedPairs` the "<conceptId>:<format>" pairs those calls asked for;
 * a pair in `skipPairs` (a Set of the same keys) is not asked at all. Each
 * question is stored the moment it passes its checks and `onKept(question)`
 * hears of it, so a session can show it while the rest are made.
 * Returns { kept, written, dropped, runId, needed, status, attempted, attemptedPairs, more }.
 */
async function stGenerateQuestions(material, {
  sectionId = 0, conceptIds = null, formats = null, perConcept = 0, choices = 0, modelId = '', numCtx = 0,
  token = null, onProgress = null, pythonAvailable = null, stopWhen = null,
  maxGroups = 0, maxConceptsPerCall = 0, quiet = false, skipPairs = null, onKept = null,
} = {}) {
  const cancelled = () => !!(token && token.cancelled);
  const wanted = Array.isArray(conceptIds) ? new Set(conceptIds.map(Number)) : null;
  const concepts = wanted
    ? (await stListConcepts({ materialIds: [material.id] })).filter((c) => wanted.has(c.id))
    : await stListConcepts({ sectionIds: [sectionId] });
  const empty = { kept: [], written: 0, dropped: {}, runId: 0, needed: 0, status: 'done', attempted: [], attemptedPairs: [], more: false };
  if (!concepts.length) return empty;

  const per = Math.max(1, Number(perConcept) || Number(cfg('questionsPerConcept', 2)) || 2);
  const nChoices = Number(choices) === 5 || (!choices && Number(cfg('choices', 4)) === 5) ? 5 : 4;
  const checkNumeric = cfg('checkNumeric', true) !== false;
  const python = pythonAvailable == null ? (checkNumeric ? await stPythonAvailable() : false) : !!pythonAvailable;
  const allowed = Array.isArray(formats) && formats.length ? new Set(formats) : null;

  // What each concept still needs.
  const existing = await stListQuestions({ conceptIds: concepts.map((c) => c.id) });
  const have = new Map();
  for (const q of existing) {
    const m = have.get(q.conceptId) || new Map();
    m.set(q.format, (m.get(q.format) || 0) + 1);
    have.set(q.conceptId, m);
  }
  const plan = [];
  let needed = 0;
  for (const c of concepts) {
    const need = {};
    for (const f of stApplicableFormats(c, python)) {
      if (allowed && !allowed.has(f)) continue;
      if (skipPairs && skipPairs.has(`${c.id}:${f}`)) continue;
      const n = per - ((have.get(c.id) && have.get(c.id).get(f)) || 0);
      if (n > 0) { need[f] = n; needed += n; }
    }
    if (Object.keys(need).length) plan.push({ concept: c, need });
  }
  if (!plan.length) return empty;

  const model = modelId || await stPickModel(material);
  if (!model) throw new Error('No model is available. Pick a model in Settings or start the model backend.');
  const text = await stMaterialText(material);
  const groups = stGroupPlan(plan, Number(maxConceptsPerCall) || 0);
  const sized = await stPlanFor(model, material, numCtx);
  const runId = await stStartRun({ materialId: material.id, sectionId, model, numCtx: sized.numCtx });
  const dropped = { anchor: 0, support: 0, distractor: 0, numeric: python ? 0 : null, parse: 0 };
  const kept = [];
  let written = 0;
  let conceptsDone = 0;
  let status = 'done';
  let groupsDone = 0;
  let more = false;
  const attempted = [];
  const attemptedPairs = [];
  const report = (phase, extra) => {
    const p = {
      phase, done: conceptsDone, total: plan.length, written, kept: kept.length, dropped,
      runId, materialId: material.id, sectionId, model, writing: null, ...(extra || {}),
    };
    if (onProgress) { try { onProgress(p); } catch { /* listener error is not ours */ } }
    if (!quiet) { try { bus.emit('run', p); } catch { /* bus is optional here */ } }
  };
  const checkAnchor = cfg('checkAnchor', true) !== false;
  const checkSupport = cfg('checkSupport', true) !== false;
  const checkDistractors = cfg('checkDistractors', true) !== false;

  try {
    report('generate');
    for (const group of groups) {
      if (cancelled()) { status = 'stopped'; break; }
      if (maxGroups > 0 && groupsDone >= maxGroups) { more = true; break; }
      if (stopWhen && await stopWhen()) break;
      groupsDone += 1;
      const focus = group[0].concept.page || 1;
      const pageFrom = Math.max(1, focus - ST_QUESTION_PAGES_AROUND);
      const pageTo = Math.min(Math.max(1, text.pageTexts.length), focus + ST_QUESTION_PAGES_AROUND);
      const block = stPageBlock(text.pageTexts, pageFrom, pageTo, sized.maxChars, focus);
      const conceptLines = group.map((slot) => {
        const asks = Object.entries(slot.need).map(([f, n]) => `${stAskCount(n)} ${f}`).join(', ');
        const c = slot.concept;
        return `- id ${c.id}: ${c.title}. ${c.summary || ''} Taught on page ${c.page || focus}. Write: ${asks}.`;
      });
      const user = [
        'Write questions for the concepts below from the material that follows. For each concept write exactly the formats and counts listed, and nothing for a format that is not listed.',
        `Multiple-choice questions have ${nChoices} options.`,
        ...stExamContext(material),
        '',
        'Concepts:',
        ...conceptLines,
        '',
        '--- MATERIAL ---',
        block.material,
      ].join('\n');
      report('generate', { concept: group[0].concept.title });
      // A reply that cannot be read is asked again before it counts as unusable.
      const asked = await stAskList(model, ST_QUESTION_SYSTEM, user, {
        temperature: ST_TEMP_GENERATE, numCtx: sized.numCtx, json: true, token,
        onStream: (s) => report('generate', { concept: group[0].concept.title, writing: s }),
      });
      for (const slot of group) {
        attempted.push(slot.concept.id);
        for (const f of Object.keys(slot.need)) attemptedPairs.push(`${slot.concept.id}:${f}`);
      }
      const raws = asked.list || [];
      if (!raws.length) {
        dropped.parse += 1;
        conceptsDone += group.length;
        report('generate');
        continue;
      }
      written += raws.length;
      for (const raw of raws) {
        if (cancelled()) { status = 'stopped'; break; }
        if (!raw || typeof raw !== 'object') { dropped.parse += 1; continue; }
        const slot = stConceptForRaw(raw, group);
        if (!slot) { dropped.parse += 1; continue; }
        const format = String(raw.format || '').trim().toLowerCase();
        if (!slot.need[format] || slot.need[format] <= 0) continue; // a format not asked for, or already filled
        const v = stValidateQuestion(raw, { choices: nChoices });
        if (!v || !v.ok || !v.question) { dropped.parse += 1; continue; }
        // From here on, only the validated StQuestion: sourceQuote, sourcePage,
        // numeric {...}, aliases in options. The raw model fields are gone.
        const q = v.question;
        const concept = slot.concept;
        const checks = { anchor: null, support: null, distractor: null, numeric: null };
        let sourcePage = Number(q.sourcePage) || concept.page || focus;

        // 1. Anchor: the quote must be on its page (mechanical).
        if (checkAnchor) {
          report('check:anchor', { concept: concept.title });
          const found = stAnchorPageFor(q.sourceQuote, text.pageTexts, sourcePage);
          if (!found) { dropped.anchor += 1; continue; }
          checks.anchor = true;
          sourcePage = found;
        }
        q.sourcePage = sourcePage;
        // 2. Support: the quote alone settles the answer (model).
        if (checkSupport) {
          report('check:support', { concept: concept.title });
          const r = await stCheckSupport(model, q, { material, numCtx, pageText: text.pageTexts[sourcePage - 1], token });
          if (!r.settles) { dropped.support += 1; continue; }
          checks.support = true;
        }
        // 3. Distractors: no wrong option is defensible (model, mc only).
        if (format === 'mc' && checkDistractors) {
          report('check:distractor', { concept: concept.title });
          const r = await stCheckDistractors(model, q, { material, numCtx, token });
          if (r.defensible) { dropped.distractor += 1; continue; }
          checks.distractor = true;
        }
        // 4. Numeric: the solution, run in Python, agrees with the stated answer.
        let numeric = null;
        if (format === 'numeric') {
          const n = q.numeric || {};
          numeric = {
            inputs: n.inputs && typeof n.inputs === 'object' ? n.inputs : {},
            solutionPy: String(n.solutionPy || ''),
            expected: n.expected,
            units: String(n.units || ''),
            tolerance: Number.isFinite(Number(n.tolerance)) && n.tolerance !== null ? Number(n.tolerance) : (Number(cfg('numericTolerance', 0.005)) || 0.005),
            executed: false,
            agreed: null,
          };
          if (checkNumeric) {
            if (!python) { dropped.numeric = null; continue; }
            report('check:numeric', { concept: concept.title });
            const r = await stRunNumericCheck({ id: 0, numeric });
            if (!r.available) { dropped.numeric = null; continue; }
            numeric.executed = true;
            numeric.agreed = !!r.agreed;
            numeric.computed = r.computed;
            if (!r.agreed) { dropped.numeric = (dropped.numeric || 0) + 1; continue; }
            checks.numeric = true;
          }
        }
        slot.need[format] -= 1;
        const stored = await stInsertQuestions([stFinalizeQuestion(q, { material, concept, modelId: model, runId, sourcePage, checks, numeric })]);
        kept.push(...stored);
        report('generate', { concept: concept.title });
        if (onKept && stored.length) await onKept(stored[0]);
      }
      conceptsDone += group.length;
      report('generate');
    }
  } catch (err) {
    // Stop reaches a call mid-answer: what was kept stays, and the run ends as stopped.
    if (!cancelled() && !stIsStopped(err)) {
      const error = stPlainError(err);
      await stFinishRun(runId, { status: 'failed', written, kept: kept.length, dropped, error });
      report('failed', { error });
      throw new Error(error);
    }
    status = 'stopped';
  }
  await stFinishRun(runId, { status, written, kept: kept.length, dropped });
  report(status === 'stopped' ? 'stopped' : 'done');
  return { kept, written, dropped, runId, needed, status, attempted, attemptedPairs, more };
}

// ── Grading, explaining, rubrics ────────────────────────────────────────────

function stVerdictFor(statuses, rubric, { contradiction = false, note = '' } = {}) {
  const verdict = stNormalizeVerdict({ points: statuses.map((s) => ({ status: s, note: '' })), contradiction, note }, rubric);
  return { verdict, rating: stMapVerdictToRating(verdict, rubric), label: stVerdictLabel(verdict, rubric), rubric };
}

/**
 * Rubrics for multiple-choice questions answered by typing, per question
 * id. Never stored on the question: the mc row keeps its options and index,
 * and the next typed answer reuses this.
 */
const _stTypedRubrics = new Map();

/**
 * Grade a typed answer: { verdict, rating, label, rubric }. Numeric, cloze
 * and an exact formula are settled mechanically; everything else goes to
 * the marker with the rubric, the contradictions and the source quote.
 * A bank question with an answer but no rubric gets one derived and
 * stored first (origin 'answer').
 */
async function stGradeTyped(question, answer, { modelId = '', numCtx = 0 } = {}) {
  const typed = String(answer || '').trim();
  const format = String(question.format || 'short');
  const numeric = question.numeric || {};

  if (format === 'numeric') {
    const expected = numeric.expected != null ? numeric.expected : question.answer;
    const tolerance = Number(numeric.tolerance) || Number(cfg('numericTolerance', 0.005)) || 0.005;
    const ok = !!typed && stNumericMatches(typed, expected, tolerance);
    const rubric = [{ text: `${expected}${numeric.units ? ` ${numeric.units}` : ''}`, required: true }];
    return stVerdictFor([ok ? 'hit' : 'miss'], rubric, { note: ok ? '' : (typed ? `The text gives ${rubric[0].text}.` : 'Nothing written down.') });
  }
  if (format === 'cloze') {
    const ok = !!typed && stClozeMatches(typed, question.answer, Array.isArray(question.options) ? question.options : []);
    const rubric = [{ text: String(question.answer || ''), required: true }];
    return stVerdictFor([ok ? 'hit' : 'miss'], rubric, { note: ok ? '' : (typed ? `The term is ${question.answer}.` : 'Nothing written down.') });
  }

  // An mc question answered by typing is marked against its correct
  // option's text, never against the stored index.
  let rubric = format === 'mc' ? [] : stNormalizeRubric(question.rubric);
  const reference = format === 'mc'
    ? String((Array.isArray(question.options) ? question.options[Number(question.answer)] : '') || '')
    : String(question.answer || '');
  if (format === 'formula') {
    if (!typed) return stVerdictFor(['miss'], [{ text: reference, required: true }], { note: 'Nothing written down.' });
    if (stFormulaMatches(typed, reference)) return stVerdictFor(['hit'], [{ text: reference, required: true }]);
    rubric = [{ text: reference, required: true }];
  }
  if (!rubric.length && reference && format === 'mc') {
    const cached = question.id ? _stTypedRubrics.get(question.id) : null;
    if (cached && cached.length) rubric = cached;
    else {
      const derived = await stRubricFromAnswer({ ...question, format: 'short', answer: reference, options: [] }, { modelId, numCtx });
      if (derived.length) {
        rubric = derived;
        if (question.id) _stTypedRubrics.set(question.id, derived);
      }
    }
  }
  if (!rubric.length && reference && format !== 'mc') {
    // Made just ahead while the question was on screen (stPrefetchAnswerRubric), or
    // being made now: that one is waited for, never asked for twice.
    const derived = await stAnswerRubric(question, { modelId, numCtx });
    if (derived.length) rubric = derived;
  }
  if (!rubric.length && reference) rubric = [{ text: reference, required: true }];
  if (!rubric.length) throw new Error('This question has no reference answer, so it has been left out.');
  if (!typed) return stVerdictFor(rubric.map(() => 'miss'), rubric, { note: 'Nothing written down.' });

  const model = modelId || await stPickModel(null);
  if (!model) throw new Error('No model is available to grade with. Pick a model in Settings or start the model backend.');
  const contradictions = Array.isArray(question.contradictions) ? question.contradictions.filter(Boolean) : [];
  const user = [
    `Question:\n${question.stem}`,
    '',
    reference ? `Reference answer:\n${reference}` : '',
    question.sourceQuote ? `Source quotation${question.sourcePage ? ` (page ${question.sourcePage})` : ''}:\n${question.sourceQuote}` : '',
    '',
    'Points to mark, in order:',
    ...rubric.map((p, i) => `${i + 1}. ${p.text}${p.required ? '' : ' (supporting detail)'}`),
    contradictions.length ? `\nStatements that make an answer wrong:\n${contradictions.map((c) => `- ${c}`).join('\n')}` : '',
    '',
    `Student's answer:\n${typed}`,
  ].filter((line) => line !== '').join('\n');
  const plan = await stPlanFor(model, null, numCtx);
  const output = await stChat(model, ST_GRADE_SYSTEM, user, { temperature: ST_TEMP_CHECK, numCtx: plan.numCtx, json: true });
  const raw = stJsonObjectFrom(output);
  if (!raw) throw new Error('The model could not grade this answer. Try again, or open the full answer to compare.');
  const verdict = stNormalizeVerdict(raw, rubric);
  return { verdict, rating: stMapVerdictToRating(verdict, rubric), label: stVerdictLabel(verdict, rubric), rubric };
}

/** Stream a short explanation grounded in the question's quote. Returns the full text. */
async function stExplain(question, { chosen = null, typed = '', modelId = '', numCtx = 0, onChunk = null } = {}) {
  const model = modelId || await stPickModel(null);
  if (!model) throw new Error('No model is available to explain with. Pick a model in Settings or start the model backend.');
  const options = Array.isArray(question.options) ? question.options : [];
  const right = question.format === 'mc' ? String(options[Number(question.answer)] || '') : String(question.answer || '');
  const chosenText = question.format === 'mc' && chosen != null && chosen !== '' ? String(options[Number(chosen)] || '') : '';
  // The reading and the page the question comes from, when Study has them.
  let material = null;
  let page = '';
  try {
    material = question.materialId ? await stGetMaterial(question.materialId) : null;
    if (material && question.sourcePage) {
      const text = await stMaterialText(material);
      page = String((text && text.pageTexts && text.pageTexts[question.sourcePage - 1]) || '').trim().slice(0, ST_SUPPORT_PAGE_CHARS);
    }
  } catch { /* the explanation goes on without the page */ }
  const rubric = Array.isArray(question.rubric) ? question.rubric.map((r) => String((r && r.text) || '').trim()).filter(Boolean) : [];
  const errors = Array.isArray(question.contradictions) ? question.contradictions.map((x) => String(x || '').trim()).filter(Boolean) : [];
  const from = [material && material.label ? String(material.label) : '', question.originLabel || ''].filter(Boolean).join(', ');
  const user = [
    from ? `From: ${from}` : '',
    `Question:\n${question.stem}`,
    question.format === 'mc' && options.length ? `Options:\n${options.map((o, i) => `${i + 1}. ${o}${i === Number(question.answer) ? ' (correct)' : ''}`).join('\n')}` : '',
    `Right answer:\n${right}`,
    rubric.length ? `Marking points:\n${rubric.map((r) => `- ${r}`).join('\n')}` : '',
    errors.length ? `Common errors the examiners noted:\n${errors.map((e) => `- ${e}`).join('\n')}` : '',
    chosenText ? `The student chose:\n${chosenText}` : '',
    typed ? `The student wrote:\n${String(typed).trim()}` : '',
    question.explanation ? `Why, as written when the question was made:\n${question.explanation}` : '',
    question.sourceQuote ? `Quotation from the source${question.sourcePage ? ` (page ${question.sourcePage})` : ''}:\n${question.sourceQuote}` : '',
    page ? `The source page:\n${page}` : '',
  ].filter(Boolean).join('\n\n');
  const plan = await stPlanFor(model, material, numCtx);
  const text = await stChat(model, ST_EXPLAIN_SYSTEM, user, { temperature: ST_TEMP_GENERATE, numCtx: plan.numCtx, json: false, onChunk });
  const out = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!out) throw new Error('The model gave no explanation. Try again.');
  return out;
}

// ── Marking points made just ahead ──────────────────────────────────────────
// A bank question with an answer and no rubric gets its marking points from
// its answer the first time it is marked. A session makes them for the next
// such question while he answers the one on screen, so Check is no slower;
// the grader waits for one being made instead of asking the model again.

/** Marking points being made, by question id: { promise, token }. */
const _stAnswerRubrics = new Map();

/** Are a question's marking points being made from its answer right now? */
function stAnswerRubricInFlight(questionId) {
  return _stAnswerRubrics.has(Number(questionId) || 0);
}

/** Start making a question's marking points from its answer, stored on it (origin 'answer') when they come. */
function stStartAnswerRubric(question, { modelId = '', numCtx = 0, token = null } = {}) {
  const id = Number(question && question.id) || 0;
  const entry = { token: token || { cancelled: false }, promise: null };
  entry.promise = (async () => {
    const rubric = await stRubricFromAnswer(question, { modelId, numCtx, token: entry.token });
    if (entry.token.cancelled || !rubric.length) return rubric;
    question.rubric = rubric;
    question.rubricOrigin = 'answer';
    if (id) { try { await stUpdateQuestion(question); } catch { /* grading still proceeds */ } }
    return rubric;
  })().finally(() => { if (_stAnswerRubrics.get(id) === entry) _stAnswerRubrics.delete(id); });
  if (id) _stAnswerRubrics.set(id, entry);
  return entry;
}

/**
 * The marking points for a short or essay question made from its answer, for
 * the grader: the ones already being made are waited for (a prefetch stopped
 * before it ended is made again here), else they are made now. [] when the
 * model gives none.
 */
async function stAnswerRubric(question, { modelId = '', numCtx = 0 } = {}) {
  const id = Number(question && question.id) || 0;
  const running = id ? _stAnswerRubrics.get(id) : null;
  if (running) {
    const got = (await running.promise) || [];
    if (!running.token.cancelled) {
      if (got.length && !stNormalizeRubric(question.rubric).length) { question.rubric = got; question.rubricOrigin = 'answer'; }
      return got;
    }
    if (stNormalizeRubric(question.rubric).length) return stNormalizeRubric(question.rubric);
  }
  return (await stStartAnswerRubric(question, { modelId, numCtx }).promise) || [];
}

/**
 * Make the marking points of a question ahead of its turn, quietly, when it
 * needs them and none are being made for it. Returns the promise, or null
 * when there was nothing to make. `token.cancelled` stops the model call.
 */
function stPrefetchAnswerRubric(question, { modelId = '', numCtx = 0, token = null } = {}) {
  if (!question || !question.id || !stNeedsAnswerRubric(question) || stAnswerRubricInFlight(question.id)) return null;
  if (token && token.cancelled) return null;
  return stStartAnswerRubric(question, { modelId, numCtx, token }).promise;
}

/** Derive a rubric from a bank question's answer (origin 'answer'). [] when the model gives nothing or `token` stops it. */
async function stRubricFromAnswer(question, { modelId = '', numCtx = 0, token = null } = {}) {
  const reference = String(question.answer || '').trim();
  if (!reference) return [];
  let model = modelId;
  try { model = model || await stPickModel(null); } catch { model = ''; }
  if (!model) return [];
  const user = [
    `Question:\n${question.stem}`,
    '',
    `Model answer:\n${reference}`,
    question.sourceQuote ? `\nSource quotation:\n${question.sourceQuote}` : '',
  ].filter((l) => l !== '').join('\n');
  try {
    const plan = await stPlanFor(model, null, numCtx);
    const output = await stChat(model, ST_RUBRIC_SYSTEM, user, { temperature: ST_TEMP_RUBRIC, numCtx: plan.numCtx, json: true, token });
    const raw = stJsonObjectFrom(output);
    return stNormalizeRubric(raw && (raw.rubric || raw.points));
  } catch (err) {
    if (token && token.cancelled) return [];
    console.warn('[Study] rubric derivation failed:', err && err.message);
    return [];
  }
}

/** Sentences of a text, trimmed, for the mechanical rubric fallback. */
function stSentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);
}

/**
 * Rubric and contradictions from an examiner's report entry (origin
 * 'report'): the sample answer's claims become the points, the common
 * errors the contradictions. Falls back to a sentence split when the
 * model gives nothing, so an import never fails on a model outage.
 */
async function stRubricFromReport(entry, { modelId = '', numCtx = 0 } = {}) {
  const sample = String((entry && entry.sampleAnswer) || '').trim();
  const errors = String((entry && entry.commonErrors) || '').trim();
  const fallback = () => ({
    rubric: stNormalizeRubric(stSentences(sample).slice(0, 6).map((text) => ({ text, required: true }))),
    contradictions: stSentences(errors).slice(0, 6),
    origin: 'report',
  });
  if (!sample) return fallback();
  let model = modelId;
  try { model = model || await stPickModel(null); } catch { model = ''; }
  if (!model) return fallback();
  const user = [
    entry && entry.number != null ? `Question ${entry.number}${entry.part ? ` part ${entry.part}` : ''} of the examiner's report.` : '',
    '',
    `Sample answer:\n${sample}`,
    errors ? `\nCommon errors the examiners noted:\n${errors}` : '',
  ].filter((l) => l !== '').join('\n');
  try {
    const plan = await stPlanFor(model, null, numCtx);
    const output = await stChat(model, ST_RUBRIC_SYSTEM, user, { temperature: ST_TEMP_RUBRIC, numCtx: plan.numCtx, json: true });
    const raw = stJsonObjectFrom(output);
    const rubric = stNormalizeRubric(raw && (raw.rubric || raw.points));
    if (!rubric.length) return fallback();
    const contradictions = Array.isArray(raw.contradictions) ? raw.contradictions.map((c) => String(c).trim()).filter(Boolean).slice(0, 10) : [];
    return { rubric, contradictions, origin: 'report' };
  } catch (err) {
    console.warn('[Study] report rubric failed:', err && err.message);
    return fallback();
  }
}

// ── Scope resolution ────────────────────────────────────────────────────────

/** Selection concepts by selection text, for the life of the app; scope.conceptIds is the lasting copy. */
const _stSelectionConcepts = new Map();

function stSelectionKey(scope) {
  return `${(scope.materialIds || [])[0] || 0}:${stHashText(String(scope.selectionText || ''))}`;
}

/** The concept ids a selection scope was mapped to: the persisted scope.conceptIds, else this run's memory. */
function stSelectionConceptIds(scope) {
  const persisted = Array.isArray(scope && scope.conceptIds) ? scope.conceptIds.map(Number).filter((n) => n > 0) : [];
  if (persisted.length) return persisted;
  return _stSelectionConcepts.get(stSelectionKey(scope)) || [];
}

function stInRanges(page, ranges) {
  const p = Number(page) || 0;
  return ranges.some(([a, b]) => p >= a && p <= b);
}

/** A material's sections with their outline levels (st_sections has no level column; the stored outline has, in the same order). */
async function stSectionsWithLevels(material) {
  let sections = await stListSections(material.id);
  if (!sections.length) sections = await stEnsureSections(material.id, stNormalizeSections([], material.pageCount));
  const outline = Array.isArray(material.outline) ? material.outline : [];
  const aligned = outline.length === sections.length && outline.every((o, i) => o && String(o.title || '') === sections[i].title);
  return sections.map((s, i) => ({ ...s, level: aligned ? Number(outline[i].level) || 0 : 0 }));
}

/**
 * The mapping units of one material: each section with the pages it owns
 * (stPagePartition: a page belongs to the deepest section holding it),
 * clipped to [pageFrom, pageTo] when given. `partial` marks a unit clipped
 * short of what its section owns; `ownerOf(page)` gives any page's section.
 */
async function stMaterialUnits(material, { pageFrom = 0, pageTo = 0 } = {}) {
  const sections = await stSectionsWithLevels(material);
  const runs = stPagePartition(sections, material.pageCount || 0);
  const owner = new Map();
  for (const r of runs) for (let p = r.pageFrom; p <= r.pageTo; p++) owner.set(p, sections[r.index].id);
  const ownerOf = (page) => owner.get(Math.floor(Number(page) || 0)) || 0;
  const units = new Map();
  for (const r of runs) {
    const from = pageFrom ? Math.max(r.pageFrom, pageFrom) : r.pageFrom;
    const to = pageTo ? Math.min(r.pageTo, pageTo) : r.pageTo;
    const section = sections[r.index];
    if (!units.has(section.id)) units.set(section.id, { material, section, ranges: [], owned: 0, covered: 0, ownerOf });
    const u = units.get(section.id);
    u.owned += r.pageTo - r.pageFrom + 1;
    if (from > to) continue;
    u.ranges.push([from, to]);
    u.covered += to - from + 1;
  }
  return [...units.values()]
    .filter((u) => u.ranges.length)
    .map((u) => ({ ...u, partial: u.covered < u.owned }))
    .sort((a, b) => a.ranges[0][0] - b.ranges[0][0]);
}

/**
 * The units a scope covers, per material: [{ material, units }]. A
 * selection is its own unit; a chapter is the units inside its page range,
 * so a parent chapter takes its subsections' pages.
 */
async function stScopeUnits(scope) {
  const kind = scope && scope.kind;
  const materialIds = Array.isArray(scope && scope.materialIds) ? scope.materialIds : [];
  const out = [];
  if (kind === 'selection') {
    const material = await stGetMaterial(materialIds[0]);
    if (material) out.push({ material, units: [{ material, section: null, selection: true, selectionText: String(scope.selectionText || ''), selectionPage: Number(scope.selectionPage) || 0, ranges: [] }] });
    return out;
  }
  if (kind === 'chapter') {
    const byMaterial = new Map();
    for (const sid of Array.isArray(scope.sectionIds) ? scope.sectionIds : []) {
      const section = await stGetSection(sid);
      if (!section) continue;
      const material = await stGetMaterial(section.materialId);
      if (!material) continue;
      if (!byMaterial.has(material.id)) byMaterial.set(material.id, { material, units: new Map() });
      const entry = byMaterial.get(material.id);
      for (const u of await stMaterialUnits(material, { pageFrom: section.pageFrom, pageTo: section.pageTo })) {
        const prior = entry.units.get(u.section.id);
        if (!prior) { entry.units.set(u.section.id, u); continue; }
        prior.ranges.push(...u.ranges.filter(([a, b]) => !prior.ranges.some(([c, d]) => c === a && d === b)));
        prior.covered = prior.ranges.reduce((n, [a, b]) => n + b - a + 1, 0);
        prior.partial = prior.covered < prior.owned;
      }
    }
    for (const { material, units } of byMaterial.values()) out.push({ material, units: [...units.values()] });
    return out;
  }
  if (kind === 'document' || kind === 'materials' || kind === 'pages') {
    for (const mid of materialIds) {
      const material = await stGetMaterial(mid);
      if (!material) continue;
      const clip = kind === 'pages' ? { pageFrom: Number(scope.pageFrom) || 1, pageTo: Number(scope.pageTo) || Number(scope.pageFrom) || 1 } : {};
      out.push({ material, units: await stMaterialUnits(material, clip) });
    }
  }
  return out;
}

/** The concepts a scope draws from. `ensured` is a prior stEnsureBank result. */
async function stScopeConcepts(scope, ensured = null) {
  const kind = scope && scope.kind;
  const materialIds = Array.isArray(scope && scope.materialIds) ? scope.materialIds : [];
  if (stFixedScope(scope)) return [];
  if (kind === 'weak') {
    const weak = await stWeakConcepts({ limit: 400 });
    const mids = new Set(materialIds);
    return weak.filter((c) => (c.state === 'weak' || c.state === 'stale') && (!mids.size || mids.has(c.materialId)));
  }
  if (kind === 'selection') {
    const ids = stSelectionConceptIds(scope);
    if (!ids.length) return ensured && Array.isArray(ensured.concepts) ? ensured.concepts : [];
    const set = new Set(ids);
    return (await stListConcepts({ materialIds: [materialIds[0]] })).filter((c) => set.has(c.id));
  }
  if (kind === 'chapter') return stConceptsForSections(Array.isArray(scope.sectionIds) ? scope.sectionIds : []);
  const all = await stListConcepts({ materialIds });
  if (kind === 'pages') {
    const from = Number(scope.pageFrom) || 1;
    const to = Number(scope.pageTo) || from;
    return all.filter((c) => c.page >= from && c.page <= to);
  }
  return all;
}

/** A stand-in concept for a question whose concept row is missing. */
function stPseudoConcept(id = 0) {
  return { id, materialId: 0, sectionId: 0, title: 'Question', summary: '', page: 0, anchorQuote: '', ord: 0, mastery: 0, answers: 0, misses: 0, missStreak: 0, rightChooseAt: 0, rightTypeAt: 0, lastAnsweredAt: 0 };
}

/**
 * Concepts and usable questions for a scope: not hidden and answerable
 * (stQuestionAnswerable); `unanswerable` counts the rest. A bank scope
 * draws the banks' questions; with `materialize`, a bank question without
 * a concept gets its own first (stEnsureBankConcepts).
 */
async function stScopePool(scope, { materialize = false, ensured = null } = {}) {
  if (stFixedScope(scope)) {
    const all = await stFixedScopeQuestions(scope);
    const questions = all.filter(stQuestionAnswerable);
    if (materialize) await stEnsureBankConcepts(questions);
    const ids = [...new Set(questions.map((q) => q.conceptId).filter((id) => id > 0))];
    const concepts = ids.length ? await stListConcepts({ ids }) : [];
    return { concepts, questions, unanswerable: all.length - questions.length };
  }
  const concepts = await stScopeConcepts(scope, ensured);
  const all = concepts.length ? await stListQuestions({ conceptIds: concepts.map((c) => c.id) }) : [];
  const questions = all.filter(stQuestionAnswerable);
  return { concepts, questions, unanswerable: all.length - questions.length };
}

/** Does a drawn question still need a rubric made from its answer? */
function stNeedsAnswerRubric(q) {
  return (q.format === 'short' || q.format === 'essay') && !stNormalizeRubric(q.rubric).length && !!String(q.answer || '').trim();
}

/**
 * What a scope holds now: `available` usable questions (the same pool as
 * stNextDraw), `unanswerable` ones left out (no answer and no rubric), and
 * `needsRubric`, the short and essay ones whose rubric is made from the
 * answer, just ahead of their turn in a session.
 */
async function stScopeStats(scope) {
  const pool = await stScopePool(scope || {});
  return {
    available: pool.questions.length,
    unanswerable: pool.unanswerable,
    needsRubric: pool.questions.filter(stNeedsAnswerRubric).length,
  };
}

/**
 * Could generation still add questions to a scope? True while a unit is
 * unmapped or a concept lacks questionsPerConcept of an applicable format;
 * never for a bank. (A format the model keeps failing still counts as
 * lacking: the draw that then repeats says so itself.)
 */
async function stScopeCanGrow(scope) {
  if (!scope || stFixedScope(scope)) return false;
  if (scope.kind !== 'weak') {
    for (const { material, units } of await stScopeUnits(scope)) {
      const known = await stMapKnown(material);
      if (units.some((u) => !stUnitMapped(u, scope, known))) return true;
    }
  }
  const concepts = await stScopeConcepts(scope);
  if (!concepts.length) return false;
  const per = Math.max(1, Number(cfg('questionsPerConcept', 2)) || 2);
  const python = cfg('checkNumeric', true) !== false ? await stPythonAvailable() : false;
  const have = new Map();
  for (const q of await stListQuestions({ conceptIds: concepts.map((c) => c.id) })) {
    const key = `${q.conceptId}:${q.format}`;
    have.set(key, (have.get(key) || 0) + 1);
  }
  return concepts.some((c) => stApplicableFormats(c, python).some((f) => (have.get(`${c.id}:${f}`) || 0) < per));
}

/**
 * Will the session's next Refresh repeat questions? When fewer than a
 * draw's worth of usable questions in scope are unasked in the session and
 * either `drewRepeats` (the draw on screen already repeated) or generation
 * can add nothing (stScopeCanGrow).
 */
async function stRefreshWillRepeat(session, { drewRepeats = false } = {}) {
  const scope = (session && session.scope) || {};
  const size = Number(session && session.size) || Number(cfg('sessionSize', 20)) || 20;
  const asked = new Set((await stListSessionItems(session.id)).map((i) => i.questionId));
  const pool = await stScopePool(scope);
  const unseen = pool.questions.filter((q) => !asked.has(q.id)).length;
  if (unseen >= size) return false;
  if (drewRepeats || stFixedScope(scope)) return true;
  return !(await stScopeCanGrow(scope));
}

/** How many usable questions in the session's scope it has not asked yet. */
async function stScopeUnseenCount(session) {
  const scope = (session && session.scope) || {};
  const asked = new Set((await stListSessionItems(session.id)).map((i) => i.questionId));
  const pool = await stScopePool(scope);
  return pool.questions.filter((q) => !asked.has(q.id)).length;
}

/** The results line for a Refresh that will repeat: exact about what is left unasked. Pure. */
function stRepeatLineText(unseen) {
  const n = Math.max(0, Number(unseen) || 0);
  if (n === 0) return 'Every question here has been asked; Refresh repeats the ones you missed first.';
  if (n === 1) return 'One question here is still unasked; Refresh adds repeats, missed first.';
  return `Only ${n} questions here are still unasked; Refresh adds repeats, missed first.`;
}

/** The number of usable (non-hidden, answerable) questions in a scope, for stSessionNeedsGeneration. */
async function stScopeQuestionCount(scope) {
  return (await stScopeStats(scope)).available;
}

// ── Orchestration ───────────────────────────────────────────────────────────

/** dropped counts added key by key; numeric stays null (Python missing) when either side says so. */
function stAddDropped(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    if (v === null || out[k] === null) { out[k] = null; continue; }
    out[k] = (Number(out[k]) || 0) + (Number(v) || 0);
  }
  return out;
}

/**
 * Make sure a scope has questions. Units (a section's own pages, a
 * selection, a material's weak concepts) are visited round-robin across
 * materials and, within a material, across its units in an order spread
 * over the document (stSpreadOrder): each visit maps the unit if it is not
 * mapped yet, then makes one generation call for it. So the first questions
 * already span the scope, and a long PDF is mapped only as far as needed.
 * With `untilSize`, the run stops once `size` usable questions exist in
 * the scope (the Start With N Ready path), one concept per call; without,
 * it goes on until every concept has questionsPerConcept of each format
 * (or failed ST_MAX_PASSES times). A bank scope has nothing to generate.
 *
 * Progress payloads: { phase, done, total, written, kept, dropped,
 * available, unanswerable, unitsDone, unitsTotal, sessionId, materialId,
 * sectionId, concept?, runId?, model? }. `kept`, `written` and `dropped`
 * count this run; `available` is every usable question in the scope now;
 * done/total never go back: with untilSize, available (capped) of size,
 * else units finished of units. Phases: map, generate, check:<key>, done,
 * stopped, failed.
 *
 * A selection's concept ids are written into the session's scope
 * (scope.conceptIds) when `sessionId` is given, so a restart draws from
 * them without mapping again. `onKept(question)` hears each question as it
 * is stored. Returns { kept, concepts, available, unanswerable,
 * numericUnavailable, unreadable }: `unreadable` counts the units whose
 * concept map the model never answered readably (they stay unmapped).
 */
async function stEnsureBank(scope, { size = 0, modelId = '', numCtx = 0, token = null, onProgress = null, untilSize = false, sessionId = null, onKept = null } = {}) {
  const cancelled = () => !!(token && token.cancelled);
  const result = { kept: 0, concepts: [], available: 0, unanswerable: 0, numericUnavailable: false, unreadable: 0 };
  if (!scope) return result;
  const base = await stScopeStats(scope);
  result.available = base.available;
  result.unanswerable = base.unanswerable;
  if (stFixedScope(scope)) return result;
  const target = untilSize && Number(size) > 0 ? Number(size) : 0;
  if (target && result.available >= target) return result;

  const checkNumeric = cfg('checkNumeric', true) !== false;
  const pythonAvailable = checkNumeric ? await stPythonAvailable() : false;
  result.numericUnavailable = checkNumeric && !pythonAvailable;
  const perConcept = Math.max(1, Number(cfg('questionsPerConcept', 2)) || 2);
  const choices = Number(cfg('choices', 4)) === 5 ? 5 : 4;

  const run = {
    written: 0, kept: 0, unitsDone: 0, unitsTotal: 0,
    dropped: { anchor: 0, support: 0, distractor: 0, numeric: result.numericUnavailable ? null : 0, parse: 0 },
  };
  const emit = (phase, inner = null, unit = null) => {
    const innerKept = inner ? Number(inner.kept) || 0 : 0;
    const available = result.available + innerKept;
    const total = target || run.unitsTotal;
    const p = {
      phase,
      // A finished call is complete whatever it found: done reaches total.
      done: phase === 'done' ? total : target ? Math.min(available, target) : run.unitsDone,
      total,
      written: run.written + (inner ? Number(inner.written) || 0 : 0),
      kept: run.kept + innerKept,
      dropped: stAddDropped(run.dropped, inner && inner.dropped),
      available,
      unanswerable: result.unanswerable,
      unitsDone: run.unitsDone,
      unitsTotal: run.unitsTotal,
      sessionId: sessionId == null ? null : sessionId,
      materialId: inner && inner.materialId != null ? inner.materialId : unit ? unit.material.id : null,
      sectionId: inner && inner.sectionId != null ? inner.sectionId : unit && unit.section ? unit.section.id : 0,
    };
    if (inner) for (const k of ['concept', 'runId', 'model', 'error', 'part', 'parts']) if (inner[k] != null) p[k] = inner[k];
    p.writing = inner && inner.writing != null ? inner.writing : null;
    if (onProgress) { try { onProgress(p); } catch { /* listener error is not ours */ } }
    try { bus.emit('run', p); } catch { /* bus is optional here */ }
  };
  const innerFor = (unit) => (p) => {
    const phase = p && (p.phase === 'done' || p.phase === 'stopped') ? 'generate' : (p && p.phase) || 'generate';
    // A map call's done/total are chunks, not this run's: the payload keeps the run's.
    emit(phase, p && p.phase === 'map' ? { ...p, kept: 0, written: 0, dropped: {} } : p, unit);
  };

  // The units, per material.
  const queues = [];
  if (scope.kind === 'weak') {
    const byMaterial = new Map();
    for (const c of await stScopeConcepts(scope)) {
      if (!byMaterial.has(c.materialId)) byMaterial.set(c.materialId, []);
      byMaterial.get(c.materialId).push(c);
    }
    for (const [mid, list] of byMaterial) {
      const material = await stGetMaterial(mid);
      if (material && material.kind !== 'bank') queues.push({ material, cursor: 0, units: [{ material, section: null, concepts: list, mapped: true, ranges: [] }] });
    }
  } else {
    for (const { material, units } of await stScopeUnits(scope)) {
      if (!units.length) continue;
      const ordered = stSpreadOrder(units.length).map((i) => units[i]);
      const known = await stMapKnown(material);
      for (const u of ordered) u.mapped = stUnitMapped(u, scope, known);
      queues.push({ material, cursor: 0, units: ordered });
    }
  }
  run.unitsTotal = queues.reduce((n, q) => n + q.units.length, 0);

  const models = new Map();
  const modelFor = async (material) => {
    if (!models.has(material.id)) models.set(material.id, modelId || await stPickModel(material));
    const m = models.get(material.id);
    if (!m) throw stNoModelError();
    return m;
  };
  // The context size is settled once per material for the whole run: the
  // user's setting, else none (-1: every call leaves the size to the core).
  const sizes = new Map();
  const sizeFor = (material) => {
    if (!sizes.has(material.id)) sizes.set(material.id, stContextSettingFor(material, numCtx) || -1);
    return sizes.get(material.id);
  };
  const attempts = new Map();
  // (concept, format) pairs: consecutive calls that kept nothing for the
  // pair; after ST_PAIR_MAX_FRUITLESS the pair is not asked again in this
  // call (a format the model keeps getting wrong).
  const pairTries = new Map();
  const skipPairs = new Set();
  // Units whose last visit made every call it could and kept nothing, since
  // the last question kept: once every live unit is here, a full pass kept
  // nothing and the call ends.
  const barren = new Set();
  const touched = new Map();
  const finish = (unit) => {
    if (unit.done) return;
    unit.done = true;
    if (!unit.counted) { unit.counted = true; run.unitsDone += 1; }
  };

  const visit = async (unit) => {
    const material = unit.material;
    const model = await modelFor(material);
    const numCtx = sizeFor(material);
    // 1. Map the unit when it has not been mapped. A map the model never
    // answered readably leaves the unit unmapped: this run goes on without
    // it, and the next start asks again.
    if (unit.unreadable) { finish(unit); return; }
    if (!unit.mapped) {
      const readable = await stMapUnit(unit, scope, { modelId: model, numCtx, token, onProgress: innerFor(unit), sessionId });
      if (cancelled()) return;
      if (!readable) { result.unreadable += 1; unit.unreadable = true; finish(unit); return; }
      unit.mapped = true;
    }
    // 2. One generation call for the unit's concepts.
    let concepts;
    if (unit.concepts) concepts = unit.concepts;
    else if (unit.selection) {
      const set = new Set(stSelectionConceptIds(scope));
      concepts = (await stListConcepts({ materialIds: [material.id] })).filter((c) => set.has(c.id));
    } else {
      concepts = (await stListConcepts({ materialIds: [material.id] })).filter((c) => stInRanges(c.page, unit.ranges));
    }
    for (const c of concepts) touched.set(c.id, c);
    const eligible = concepts.filter((c) => (attempts.get(c.id) || 0) < ST_MAX_PASSES);
    if (!eligible.length) { finish(unit); return; }
    const gen = await stGenerateQuestions(material, {
      sectionId: unit.section ? unit.section.id : 0,
      conceptIds: eligible.map((c) => c.id),
      perConcept: sweepPer, choices, modelId: model, numCtx, token, onProgress: innerFor(unit), pythonAvailable,
      maxGroups: 1, maxConceptsPerCall: target ? 1 : 0, quiet: true, skipPairs, onKept,
    });
    run.written += Number(gen.written) || 0;
    run.kept += gen.kept.length;
    result.available += gen.kept.length;
    run.dropped = stAddDropped(run.dropped, gen.dropped);
    for (const id of gen.attempted || []) attempts.set(id, (attempts.get(id) || 0) + 1);
    const keptPairs = new Set(gen.kept.map((q) => `${q.conceptId}:${q.format}`));
    for (const key of gen.attemptedPairs || []) {
      if (keptPairs.has(key)) { pairTries.delete(key); continue; }
      const n = (pairTries.get(key) || 0) + 1;
      pairTries.set(key, n);
      if (n >= ST_PAIR_MAX_FRUITLESS) skipPairs.add(key);
    }
    if (gen.kept.length) barren.clear();
    else if ((gen.attempted || []).length && !gen.more) barren.add(unit);
    if (!gen.needed || (!(gen.attempted || []).length && gen.status !== 'stopped')) finish(unit);
  };

  // With a target, a first sweep asks one question of each format per
  // concept, so the first `size` questions come from many units; the
  // second fills each concept up to questionsPerConcept.
  const sweeps = target && perConcept > 1 ? [1, perConcept] : [perConcept];
  let sweepPer = sweeps[0];
  let fruitless = false;
  for (let sweep = 0; sweep < sweeps.length; sweep++) {
    sweepPer = sweeps[sweep];
    barren.clear();
    if (sweep > 0) {
      attempts.clear();
      for (const q of queues) { q.cursor = 0; for (const u of q.units) u.done = false; }
    }
    let turn = 0;
    for (;;) {
      if (cancelled()) break;
      if (target && result.available >= target) break;
      const live = queues.filter((q) => q.units.some((u) => !u.done));
      if (!live.length) break;
      const queue = live[turn % live.length];
      turn += 1;
      const n = queue.units.length;
      let unit = null;
      for (let k = 0; k < n; k++) {
        const u = queue.units[(queue.cursor + k) % n];
        if (!u.done) { unit = u; queue.cursor = (queue.cursor + k + 1) % n; break; }
      }
      if (!unit) continue;
      await visit(unit);
      emit('generate', null, unit);
      const stillLive = queues.flatMap((q) => q.units.filter((u) => !u.done));
      if (stillLive.length && stillLive.every((u) => barren.has(u))) { fruitless = true; break; }
    }
    if (fruitless || cancelled() || (target && result.available >= target)) break;
  }
  result.kept = run.kept;
  result.concepts = [...touched.values()];
  emit(cancelled() ? 'stopped' : 'done');
  return result;
}

/**
 * The next draw for a session: top the bank up when fewer than `size`
 * unseen questions remain (never for a bank scope: there is nothing to
 * generate from), draw with stDrawSession excluding everything the session
 * already holds, give bank questions their concepts, and record the items.
 * A bank question's marking points are not made here: the session makes them
 * just ahead of each one (stPrefetchAnswerRubric), so a bank session opens at
 * once. When the scope still has fewer than `size` unseen questions
 * after that, the draw is filled with questions this session already asked
 * (stRepeatFill: missed first, then retried, then the oldest answered),
 * never one twice, materials still interleaved. Returns the questions in
 * order (empty when the scope has no usable question or the run was
 * stopped); `unanswerable` on the array counts the questions left out for
 * having neither answer nor rubric, `repeats` how many were asked before.
 */
async function stNextDraw(session, { token = null, onProgress = null } = {}) {
  const scope = session.scope || {};
  const items = await stListSessionItems(session.id);
  const exclude = new Set(items.map((i) => i.questionId));
  const size = Number(session.size) || Number(cfg('sessionSize', 20)) || 20;
  const materialize = stFixedScope(scope);
  let pool = await stScopePool(scope, { materialize });
  let candidates = pool.questions.filter((q) => !exclude.has(q.id));
  if (candidates.length < size && !stFixedScope(scope)) {
    const ensured = await stEnsureBank(scope, {
      size: size + exclude.size, modelId: session.model, numCtx: session.numCtx, token, onProgress, untilSize: true, sessionId: session.id,
    });
    pool = await stScopePool(scope, { materialize, ensured });
    candidates = pool.questions.filter((q) => !exclude.has(q.id));
  }
  const empty = () => Object.assign([], { unanswerable: pool.unanswerable, repeats: 0 });
  if (token && token.cancelled) return empty();
  if (!pool.questions.length) return empty();
  const conceptById = new Map(pool.concepts.map((c) => [c.id, c]));
  const fresh = candidates.length ? (stDrawSession({
    questions: pool.questions, concepts: pool.concepts, size, exclude,
    answerFormat: session.answerFormat, now: stNow(), rng: Math.random,
    staleDays: Number(cfg('staleDays', 14)) || 14,
  }) || []) : [];
  let draw = fresh;
  let repeats = 0;
  if (fresh.length < size) {
    const taken = new Set(fresh.map((q) => q.id));
    // Only questions whose concept is in scope, as stDrawSession requires.
    const inScope = pool.questions.filter((q) => conceptById.has(q.conceptId));
    const again = stRepeatFill({ items, questions: inScope, exclude: taken, limit: size - fresh.length });
    repeats = again.length;
    if (repeats) draw = stInterleaveMaterials(fresh.concat(again));
  }
  if (!draw.length) return empty();
  const formats = draw.map((q) => stResolveFormat(conceptById.get(q.conceptId) || stPseudoConcept(q.conceptId), q, session.answerFormat));
  await stAddSessionItems(session.id, Number(session.refreshes) || 0, draw.map((q) => q.id), formats);
  return Object.assign(draw, { unanswerable: pool.unanswerable, repeats });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 31: A UNIT'S MATERIAL — read, written, followed
// ═══════════════════════════════════════════════════════════════════════════════
//
// What a unit has attached lives in its row of Units, the column Material
// (15-unit-model.js says how an entry is written). This part reads it as
// things to show (a page by its title now and where it lives, a file by its
// name and its folders, each one missing when it is gone), writes what he
// attaches and removes, and keeps an entry on its file when the app moves
// the file (the Explorer's Rename, its cut and paste or drag). The pages and
// files themselves are never touched.
//
// The canvas's page tree is read once a unit tab or a picker wants it, and
// again when a page changes; whether an attached file is there is asked
// once and again when the workspace says that file changed. Everything here
// belongs to the activation: Study off, nothing is heard or read.

/** The canvas's pages as Study last read them: id → { id, parentId, title }, or null until read. */
let _stUnitPages = null;
/** The read in flight, so callers share it. */
let _stUnitPagesAsk = null;
/** Bumped when the pages change, so a read that started before it is not kept. */
let _stUnitPagesSeq = 0;
/** A file's path → whether it is there, as last asked. */
const _stUnitFiles = new Map();
/** Has a unit tab or a picker asked for the pages in this activation? */
let _stUnitWanted = false;
let _stUnitPagesTimer = 0;

const stUnitRoot = () => stWorkspaceRoot();

/** The Material cell of a Units row (whatever the case of the column's name). */
function stUnitCell(row) {
  const values = (row && row.values) || {};
  const key = Object.keys(values).find((k) => stSubjectSameName(k, ST_UNIT_MATERIAL));
  return key ? values[key] : undefined;
}

/** The column's name as Units has it (he may have changed its case), or the one Study adds. */
function stUnitColumnName(row) {
  const values = (row && row.values) || {};
  return Object.keys(values).find((k) => stSubjectSameName(k, ST_UNIT_MATERIAL)) || ST_UNIT_MATERIAL;
}

/** A live subject and one of its Units rows. */
function stUnitRowOf(subjectId, rowId) {
  const st = _stSubjects.get(Number(subjectId));
  const row = st ? (st.unitRows || []).find((r) => r.pageId === rowId) || null : null;
  return { st, row };
}

/** The canvas's pages, read now if they never were (or changed since). */
function stUnitPages() {
  _stUnitWanted = true;
  if (_stUnitPages) return Promise.resolve(_stUnitPages);
  if (_stUnitPagesAsk) return _stUnitPagesAsk;
  const seq = _stUnitPagesSeq;
  const token = stActivation();
  const read = async () => {
    const tree = await _api.workspace.getCanvasPageTree();
    const byId = new Map();
    const walk = (nodes) => { for (const n of nodes || []) { byId.set(n.id, { id: n.id, parentId: n.parentId || null, title: String(n.title || '').trim() || 'Untitled' }); walk(n.children); } };
    walk(tree);
    return byId;
  };
  _stUnitPagesAsk = read().then((byId) => {
    _stUnitPagesAsk = null;
    if (!stIsCurrent(token)) return byId;
    if (seq === _stUnitPagesSeq) _stUnitPages = byId;
    return byId;
  }, (err) => { _stUnitPagesAsk = null; console.warn('[Study] the canvas pages could not be read:', err && err.message); return new Map(); });
  return _stUnitPagesAsk;
}

/** The pages as last read, without asking (null until they are). */
const stUnitPagesNow = () => _stUnitPages;

/** A page changed somewhere: read them again shortly, if a tab or a picker shows them. */
function stUnitPagesTouched(token) {
  _stUnitPagesSeq += 1;
  _stUnitPages = null;
  if (!_stUnitWanted || !stIsCurrent(token)) return;
  clearTimeout(_stUnitPagesTimer);
  _stUnitPagesTimer = setTimeout(() => {
    if (!stIsCurrent(token)) return;
    void stUnitPages().then(() => { if (stIsCurrent(token)) bus.emit('unit'); });
  }, 120);
}

/** A file's whole path, from an item. */
function stUnitAbs(item) {
  if (item.abs) return item.abs;
  const root = stUnitRoot().replace(/[\\/]+$/, '');
  return root ? `${root}/${item.rel}` : item.rel;
}

/** Is this file there? Asked once, then known until the workspace says it changed. */
async function stUnitFileThere(item) {
  const abs = stUnitAbs(item);
  if (_stUnitFiles.has(abs)) return _stUnitFiles.get(abs);
  const fs = _api.workspace && _api.workspace.fs;
  let there = true;
  try { there = fs && typeof fs.exists === 'function' ? !!(await fs.exists(stUriOf(abs))) : true; } catch { there = false; }
  _stUnitFiles.set(abs, there);
  return there;
}

/** The workspace says these files changed: what Study knew of them is asked again, and every tab looks again. */
function stUnitFilesTouched(events, token) {
  if (!stIsCurrent(token) || !_stUnitFiles.size) return;
  let touched = false;
  for (const e of events || []) {
    const p = stUnitSlashes(stFsPathOf(e && e.uri)).replace(/\/+$/, '');
    for (const k of [..._stUnitFiles.keys()]) {
      const known = stUnitSlashes(k);
      if (known === p || known.startsWith(`${p}/`)) { _stUnitFiles.delete(k); touched = true; }
    }
  }
  if (touched) bus.emit('unit');
}

/** Forget what was known of the files (a tab shown again looks afresh). */
function stUnitFilesForget() {
  _stUnitFiles.clear();
}

/**
 * A unit's material as the tab shows it: [{ key, kind, title, where,
 * missing, item }] in the cell's order. `pages` is the page index (null:
 * not read yet, then nothing is said missing and each page keeps the name
 * the cell gives it).
 */
async function stUnitShown(value, pages) {
  const root = stUnitRoot();
  const items = stUnitItems(value, root);
  return Promise.all(items.map(async (item) => {
    if (item.kind === 'page') {
      const page = pages ? pages.get(item.id) : null;
      return { key: item.key, kind: 'page', title: page ? page.title : (item.name || 'Untitled page'), where: page ? stUnitPageWhere(item.id, pages) : '', missing: !!pages && !page, item };
    }
    const there = await stUnitFileThere(item);
    return { key: item.key, kind: stUnitKindOf(item), title: stUnitBase(item.rel || item.abs) || item.name, where: stUnitFileWhere(item), missing: !there, item };
  }));
}

/** Write a unit's cell, and show it at once (the next read of Units says the same). */
async function stUnitWrite(st, rowId, next) {
  const door = stSubjectDoorOrThrow();
  const row = (st.unitRows || []).find((r) => r.pageId === rowId);
  if (!row) throw new Error('That unit is no longer in Units.');
  const name = stUnitColumnName(row);
  stSubjectLive(st);
  // The column first, for a subject made before it (a person who deleted it gets it back, empty, as for Study's other columns).
  await door.ensureColumns(st.subject.unitsDb, [{ name: ST_UNIT_MATERIAL, type: 'files' }]);
  await door.updateRow(st.subject.unitsDb, rowId, { values: { [name]: next } });
  row.values = { ...(row.values || {}), [name]: next };
  _emitDataChanged();
}

/** Attach these items to a unit: pages [{ kind: 'page', id, name }] and files [{ kind: 'file', rel, abs, name }]. One already there stays once. */
async function stUnitAttach(subjectId, rowId, items) {
  const { st, row } = stUnitRowOf(subjectId, rowId);
  if (!st || !row) throw new Error('That unit is no longer in Units.');
  const next = stUnitAdd(stUnitCell(row), items, stUnitRoot());
  if (next) await stUnitWrite(st, rowId, next);
  return !!next;
}

/** Take one item off a unit (its key). The page or the file itself is untouched. */
async function stUnitDetach(subjectId, rowId, key) {
  const { st, row } = stUnitRowOf(subjectId, rowId);
  if (!st || !row) return false;
  const next = stUnitRemove(stUnitCell(row), key, stUnitRoot());
  if (next) await stUnitWrite(st, rowId, next);
  return !!next;
}

/** Open an item in its own editor: a page in the canvas, a file in what the app opens it with. */
async function stUnitOpen(shown) {
  if (shown.missing) {
    await _api.window.showWarningMessage(shown.kind === 'page' ? `${shown.title} is not there any more. It may be in the Trash.` : `${shown.title} is not there any more. It was moved or deleted.`);
    return;
  }
  if (shown.item.kind === 'page') await _api.commands.executeCommand('canvas.openPage', shown.item.id);
  else await _api.editors.openFileEditor(stUriOf(stUnitAbs(shown.item)));
}

/** The pages and databases a subject is made of: its Units, Questions and Work Log, and their rows. Not material. */
function stUnitInternalIds() {
  const out = new Set();
  for (const st of _stSubjects.values()) {
    for (const id of [st.subject.unitsDb, st.subject.questionsDb, st.subject.logDb]) if (id) out.add(id);
    for (const r of st.unitRows || []) out.add(r.pageId);
    for (const id of (st.rows && st.rows.keys ? st.rows.keys() : [])) out.add(id);
  }
  return out;
}

/**
 * Everything that can be attached: every canvas page (a subject's own
 * databases and their rows aside) and every file of the workspace, each
 * { key, kind, label, where, item }.
 */
async function stUnitCandidates() {
  const [pages, files] = await Promise.all([
    stUnitPages(),
    typeof _api.workspace.listFiles === 'function' ? _api.workspace.listFiles().catch(() => []) : Promise.resolve([]),
  ]);
  const internal = stUnitInternalIds();
  const out = [];
  for (const p of pages.values()) {
    if (internal.has(p.id)) continue;
    const item = { kind: 'page', id: p.id, name: p.title };
    out.push({ key: stUnitKey(item), kind: 'page', label: p.title, where: stUnitPageWhere(p.id, pages), item });
  }
  const root = stUnitRoot();
  const single = ((_api.workspace && _api.workspace.workspaceFolders) || []).length <= 1;
  for (const f of files || []) {
    const abs = stFsPathOf(f.uri);
    const rel = stUnitRelative(abs, root) || (single ? f.relativePath : '');
    const item = { kind: 'file', rel, abs: rel ? '' : abs, name: f.name };
    out.push({ key: stUnitKey(item), kind: stUnitKindOf(item), label: f.name, where: stUnitFileWhere(item), item });
  }
  return out;
}

/** The app moved a file or a folder: every unit's entry for it, or under it, follows. */
async function stUnitFollowMoves(moves, token) {
  if (!stIsCurrent(token) || !_stSubjects.size) return;
  const root = stUnitRoot();
  for (const m of moves || []) {
    const from = stUnitRelative(stFsPathOf(m && m.from), root);
    const to = stUnitRelative(stFsPathOf(m && m.to), root);
    if (!from || !to) continue;
    for (const st of _stSubjects.values()) {
      for (const row of st.unitRows || []) {
        const next = stUnitMoved(stUnitCell(row), from, to, root);
        if (!next) continue;
        try { await stUnitWrite(st, row.pageId, next); } catch (err) { if (!stIsStopped(err)) console.warn('[Study] a moved file could not be followed:', err && err.message); }
      }
    }
  }
  stUnitFilesForget();
  bus.emit('unit');
}

/** Hear the pages, the files and the moves for this activation. */
function registerUnits(context, token = stActivation()) {
  const ws = _api.workspace;
  if (!ws) return;
  if (typeof ws.onDidChangeCanvasPages === 'function') context.subscriptions.push(ws.onDidChangeCanvasPages(() => stUnitPagesTouched(token)));
  if (typeof ws.onDidFilesChange === 'function') context.subscriptions.push(ws.onDidFilesChange((events) => stUnitFilesTouched(events, token)));
  if (typeof ws.onDidMoveFiles === 'function') context.subscriptions.push(ws.onDidMoveFiles((moves) => { void stUnitFollowMoves(moves, token); }));
}

/** Forget it all (deactivate). */
function stUnitsReset() {
  clearTimeout(_stUnitPagesTimer);
  _stUnitPages = null;
  _stUnitPagesAsk = null;
  _stUnitPagesSeq += 1;
  _stUnitFiles.clear();
  _stUnitWanted = false;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 32: THE WORK LOG FROM OTHER WORK — the reports read, the rows written
// ═══════════════════════════════════════════════════════════════════════════════
//
// A subject's Work Log is the one record; the plan's Done is its sum. Besides
// a session's own row (27-subjects.js), a day's work reaches it from reports:
//
//   the tools   whatever is registered with the core's work providers
//               (api.work). Study names no tool: it lists the providers and
//               reads each one's days. A tool turned off takes its provider
//               away; the rows it led to stay, and carry on when it is back.
//   reading     time with a PDF of a unit's Material showing, counted here by
//               the app's clock (only Study knows which file is a unit's)
//   discussion  time in a chat he opened from a unit (Discuss in Chat on the
//               unit's tab, or on a question of a session), counted the same
//               way; any other chat counts for nothing
//
// One row per source, unit and local day, which grows with the day's work
// (st_work_rows remembers which, and what was written). A row he changed, or
// took out, is his: never written again, and no second row is made. A row he
// did not touch follows its source. Nothing is written when nothing changed.
// Seconds are counted once: a session showing counts for the session, a PDF
// showing beside the chat counts as reading.
//
// Everything here belongs to the activation: Study off, no provider is heard,
// no clock runs, nothing is written. The pure part is 16-work-model.js.

/** The core's work point and clock, or null on a host without them. */
function stWorkApi() {
  return _api && _api.work && typeof _api.work.providers === 'function' && typeof _api.work.createClock === 'function' ? _api.work : null;
}

let _stWorkTimer = 0;
let _stWorkRunning = false;
let _stWorkAgain = false;
/** A work provider → what Study hears it with. */
const _stWorkSubs = new Map();
/** Study's own seconds on their way to st_work_time, in order. */
let _stWorkKeeping = Promise.resolve();

/** Something a row depends on changed (a report, a unit, the tools that are on): follow it shortly. */
function stWorkTouch(token = stActivation()) {
  if (!stIsCurrent(token) || !stWorkApi()) return;
  clearTimeout(_stWorkTimer);
  _stWorkTimer = setTimeout(() => { void stWorkSync(token); }, 400);
}

/** Every source as it reports now: the tools' providers, then Study's own two clocks. A tool that cannot say now is left out, so its rows stay as they are. */
async function stWorkSources() {
  const work = stWorkApi();
  const out = [];
  let providers = [];
  try { providers = (work.providers() || []).filter((p) => p && typeof p.id === 'string' && p.id && typeof p.work === 'function'); } catch { providers = []; }
  for (const p of providers) {
    try { out.push({ id: `tool:${p.id}`, tool: String(p.displayName || p.id), kind: String(p.kind || ''), entries: (await p.work()) || [] }); } catch (err) { console.warn(`[Study] the work of ${p.id} could not be read:`, err && err.message); }
  }
  const own = await db.all('SELECT day, subject_id, unit_row, kind, seconds FROM st_work_time WHERE seconds > 0');
  for (const kind of [ST_WORK_READING, ST_WORK_DISCUSSION]) {
    out.push({ id: `study:${kind.toLowerCase()}`, tool: 'Study', kind, own: true, entries: own.filter((r) => r.kind === kind).map((r) => ({ day: r.day, subjectId: Number(r.subject_id), unitRow: String(r.unit_row), minutes: Number(r.seconds) / 60, items: 0 })) });
  }
  return out;
}

/** Make one subject's Work Log say what the sources say, row by row; returns how many rows were written. Runs in the subject's own order of work. */
async function stWorkSyncSubject(st, sources) {
  const door = stSubjectDoor();
  const subject = st.subject;
  if (!door || !subject.logDb || !st.synced || st.problem) return 0;
  const has = (name) => (st.logColumns || []).some((c) => stSubjectSameName(c, name));
  // A Work Log without its Date or its Minutes is not one Study can add a day's work to.
  if (!has('Date') || !has('Minutes')) return 0;
  const units = stProgressUnitsOf(st);
  const wanted = [];
  for (const s of sources) wanted.push(...stWorkWanted(s, s.own ? s.entries.filter((e) => e.subjectId === Number(subject.id)) : s.entries, units));
  const where = 'subject_id = ? AND source = ? AND unit_row = ? AND day = ?';
  const recs = new Map((await db.all('SELECT * FROM st_work_rows WHERE subject_id = ?', [subject.id])).map((r) => [`${r.source}\u0000${r.unit_row}\u0000${r.day}`, {
    rowId: r.row_id, written: stParseJson(r.written_json, {}) || {}, pending: r.pending_json ? stParseJson(r.pending_json, null) : null, his: !!r.his,
  }]));
  // What a source reported earlier today and reports no more (time taken back for idleness) is brought down to nothing.
  wanted.push(...stWorkGone(sources, recs, wanted, units, stPlanToday()));
  if (!wanted.length) return 0;
  const todo = [];
  for (const w of wanted) {
    const full = stWorkRowValues(w);
    const values = Object.fromEntries(Object.entries(full.values).filter(([name]) => has(name)));
    const rec = recs.get(w.key) || null;
    if (rec && (rec.his || stWorkSame(values, rec.written))) continue;
    todo.push({ w, title: full.title, values, rec, at: [subject.id, w.source, w.unitRow, w.day] });
  }
  if (!todo.length) return 0;
  stSubjectLive(st);
  const rows = new Map((await door.listRows(subject.logDb)).map((r) => [r.pageId, r]));
  // A select takes only a word it has: a new tool's name, a new kind, is made one of its options first. A column he
  // deleted is not put back for it.
  const adds = todo.filter((t) => !t.rec);
  const options = [['Tool', [...new Set(adds.map((t) => t.w.tool))]], ['Kind', [...new Set(adds.map((t) => t.w.kind))]]].filter(([name, list]) => has(name) && list.some(Boolean));
  if (options.length) {
    stSubjectLive(st);
    await door.ensureColumns(subject.logDb, options.map(([name, list]) => ({ name, type: 'select', config: { options: list.filter(Boolean) } })));
  }
  let written = 0;
  // The rows never written before go in together: one write and one change, however many days a tool reports the first time.
  if (adds.length) {
    stSubjectLive(st);
    const made = await door.addRows(subject.logDb, adds.map((t) => ({ title: t.title, values: t.values })));
    for (let i = 0; i < adds.length; i++) {
      const row = made && made[i];
      if (!row || !row.pageId) continue;
      await db.run('INSERT OR REPLACE INTO st_work_rows (subject_id, source, unit_row, day, row_id, written_json, pending_json, his) VALUES (?, ?, ?, ?, ?, ?, \'\', 0)', [...adds[i].at, row.pageId, stJsonCol(adds[i].values, '{}')]);
      written += 1;
    }
  }
  for (const t of todo) {
    if (!t.rec) continue;
    stSubjectLive(st);
    const d = stWorkDecide(t.values, t.rec, rows.get(t.rec.rowId) || null);
    if (d.act === 'his') { await db.run(`UPDATE st_work_rows SET his = 1, pending_json = '' WHERE ${where}`, t.at); continue; }
    if (d.act === 'update') {
      // What is about to be written is remembered first: a write that stops half way is not read as his edit.
      await db.run(`UPDATE st_work_rows SET pending_json = ? WHERE ${where}`, [stJsonCol(t.values, '{}'), ...t.at]);
      stSubjectLive(st);
      await door.updateRow(subject.logDb, t.rec.rowId, { values: d.values });
      written += 1;
    }
    if (d.act === 'update' || d.settle) await db.run(`UPDATE st_work_rows SET written_json = ?, pending_json = '' WHERE ${where}`, [stJsonCol(t.values, '{}'), ...t.at]);
  }
  return written;
}

/** Every subject's Work Log follows the sources, one run at a time; a touch during a run asks for one more. */
async function stWorkSync(token = stActivation()) {
  if (!stIsCurrent(token) || !stWorkApi()) return;
  if (_stWorkRunning) { _stWorkAgain = true; return; }
  _stWorkRunning = true;
  try {
    do {
      _stWorkAgain = false;
      await _stWorkKeeping;
      const sources = await stWorkSources();
      for (const st of [..._stSubjects.values()]) {
        if (!stIsCurrent(token)) return;
        try { await stSubjectEnqueue(st, () => stWorkSyncSubject(st, sources)); } catch (err) {
          if (stIsStopped(err) || !stIsCurrent(token)) return;
          console.warn(`[Study] ${st.subject.name}: its Work Log could not follow the day's work:`, err && err.message);
        }
      }
    } while (_stWorkAgain && stIsCurrent(token));
  } catch (err) {
    if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] the day\'s work could not be read:', err && err.message);
  } finally {
    _stWorkRunning = false;
  }
}

/** Hear the providers that are registered now, and stop hearing the ones that went. */
function stWorkHear(context, token) {
  const work = stWorkApi();
  if (!work || !stIsCurrent(token)) return;
  let listed = [];
  try { listed = (work.providers() || []).filter((p) => p && typeof p.onDidChange === 'function'); } catch { listed = []; }
  for (const [p, sub] of [..._stWorkSubs]) { if (!listed.includes(p)) { sub.dispose(); _stWorkSubs.delete(p); } }
  for (const p of listed) {
    if (_stWorkSubs.has(p)) continue;
    let raw = null;
    try { raw = p.onDidChange(() => stWorkTouch(token)); } catch { raw = null; }
    _stWorkSubs.set(p, stOwn(context, token, { dispose() { try { if (raw && typeof raw.dispose === 'function') raw.dispose(); } catch { /* the provider's own */ } } }));
  }
  stWorkTouch(token);
}

// ── Study's own clocks: reading and discussion ──────────────────────────────

/** When a session's tab, and a unit's PDF, was last seen showing: what keeps one second from being counted twice. */
let _stSessionShownAt = 0;
let _stReadingShownAt = 0;
const stShownJust = (at) => Date.now() - at < 1500;
const stWindowShown = () => !(typeof document !== 'undefined' && typeof document.visibilityState === 'string' && document.visibilityState !== 'visible');

/** A clock's seconds kept for the unit they were counted for ('subjectId|unitRow', several joined by ';'), then the rows follow. */
function stWorkKeep(kind, credits, token) {
  const rows = [];
  for (const c of credits || []) {
    if (!c || !c.seconds) continue;
    for (const part of String(c.bucket || '').split(';')) {
      const [subjectId, unitRow] = part.split('|');
      if (Number(subjectId) > 0 && unitRow) rows.push([c.day, Number(subjectId), unitRow, kind, c.seconds, c.seconds]);
    }
  }
  if (!rows.length) return;
  _stWorkKeeping = _stWorkKeeping.then(async () => {
    for (const r of rows) {
      await db.run('INSERT INTO st_work_time (day, subject_id, unit_row, kind, seconds) VALUES (?, ?, ?, ?, MAX(0, ?)) ON CONFLICT(day, subject_id, unit_row, kind) DO UPDATE SET seconds = MAX(0, seconds + ?)', r);
    }
    stWorkTouch(token);
  }).catch((err) => { if (!stIsStopped(err) && stIsCurrent(token)) console.warn('[Study] time not kept:', err && err.message); });
}

/** Two paths to the same file: slashes aside, and letter case aside where the path has a drive letter. */
function stWorkSamePath(a, b) {
  const x = stUnitSlashes(a);
  const y = stUnitSlashes(b);
  return /^[a-zA-Z]:\//.test(x) ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/**
 * The units a PDF that is showing belongs to: for the PDF in front (the
 * active group's first, then any other group's), the first unit of each
 * subject whose Material holds that file. Empty when no PDF of a unit shows.
 */
function stReadingTargets() {
  let editors = [];
  try { editors = (_api.editors && _api.editors.openEditors) || []; } catch { editors = []; }
  const shown = editors.filter((e) => e && e.isShowing && e.typeId === 'parallx.editor.pdf' && e.filePath).sort((a, b) => Number(!!b.isActive) - Number(!!a.isActive));
  const root = stUnitRoot();
  for (const e of shown) {
    const hits = [];
    for (const st of _stSubjects.values()) {
      if (!st.synced || st.problem) continue;
      const row = (st.unitRows || []).find((r) => stUnitItems(stUnitCell(r), root).some((i) => i.kind === 'file' && stWorkSamePath(stUnitAbs(i), e.filePath)));
      if (row) hits.push(`${st.subject.id}|${row.pageId}`);
    }
    if (hits.length) return hits;
  }
  return [];
}

let _stReadingClock = null;
let _stReadingTargets = [];

/** The editors, or a unit's Material, changed: the reading clock runs only while a unit's PDF is in front somewhere. */
function stReadingLook(token = stActivation()) {
  const work = stWorkApi();
  if (!work || !stIsCurrent(token)) return;
  _stReadingTargets = stReadingTargets();
  if (_stReadingTargets.length && !_stReadingClock) {
    _stReadingClock = work.createClock({
      showing: () => {
        const on = _stReadingTargets.length > 0 && stWindowShown() && !stShownJust(_stSessionShownAt);
        if (on) _stReadingShownAt = Date.now();
        return on;
      },
      bucket: () => _stReadingTargets.join(';'),
      credit: (credits) => stWorkKeep(ST_WORK_READING, credits, token),
    });
  } else if (!_stReadingTargets.length && _stReadingClock) {
    const clock = _stReadingClock;
    _stReadingClock = null;
    clock.dispose();
  }
}

let _stChatClock = null;
/** The chat conversation that is open now and the unit it was opened from: { sessionId, bucket }, or null. */
let _stChatTarget = null;

/** The chat opened another conversation, or one was just tied to a unit: the discussion clock runs only while the chat is on one opened from a unit. */
async function stChatLook(token = stActivation()) {
  const work = stWorkApi();
  const chat = _api && _api.chat;
  if (!work || !chat || typeof chat.shownSession !== 'function' || !stIsCurrent(token)) return;
  let shown = null;
  try { shown = chat.shownSession() || null; } catch { shown = null; }
  const tie = shown && shown.id ? await db.get('SELECT subject_id, unit_row FROM st_unit_chats WHERE session_id = ?', [String(shown.id)]).catch(() => null) : null;
  if (!stIsCurrent(token)) return;
  _stChatTarget = tie ? { sessionId: String(shown.id), bucket: `${tie.subject_id}|${tie.unit_row}` } : null;
  if (_stChatTarget && !_stChatClock) {
    _stChatClock = work.createClock({
      showing: () => {
        if (!_stChatTarget || !stWindowShown() || stShownJust(_stSessionShownAt) || stShownJust(_stReadingShownAt)) return false;
        let now = null;
        try { now = chat.shownSession() || null; } catch { now = null; }
        return !!now && now.showing === true && String(now.id) === _stChatTarget.sessionId;
      },
      bucket: () => (_stChatTarget ? _stChatTarget.bucket : ''),
      credit: (credits) => stWorkKeep(ST_WORK_DISCUSSION, credits, token),
    });
  } else if (!_stChatTarget && _stChatClock) {
    const clock = _stChatClock;
    _stChatClock = null;
    clock.dispose();
  }
}

/** The conversation the chat has open now was opened from this unit: its time counts for the unit from here on. */
async function stWorkTieChat(subjectId, unitRow, token = stActivation()) {
  const chat = _api && _api.chat;
  if (!stWorkApi() || !chat || typeof chat.shownSession !== 'function' || !(Number(subjectId) > 0) || !unitRow) return false;
  let shown = null;
  try { shown = chat.shownSession() || null; } catch { shown = null; }
  if (!shown || !shown.id) return false;
  await db.run('INSERT OR REPLACE INTO st_unit_chats (session_id, subject_id, unit_row, at) VALUES (?, ?, ?, ?)', [String(shown.id), Number(subjectId), String(unitRow), Date.now()]);
  await stChatLook(token);
  return true;
}

/** The subject and the unit's row a question belongs to, when it is a question of a subject's unit. */
function stWorkUnitOfQuestion(q) {
  const m = /^subject:(\d+)$/.exec(String((q && q.providerId) || ''));
  const st = m ? _stSubjects.get(Number(m[1])) : null;
  const unit = st ? String(stQuestionMeta(q).paper || '') : '';
  const row = unit ? (st.unitRows || []).find((r) => stSubjectSameName(r.title, unit)) : null;
  return row ? { subjectId: st.subject.id, unitRow: row.pageId } : null;
}

/** The prompt staged in the chat for a unit: what to talk through, and from what. */
function stDiscussUnitPrompt(subjectName, unitName, material) {
  const lines = [`I want to talk through ${unitName} (${subjectName}).`, ''];
  if (material.length) lines.push(`Its material in my workspace: ${material.join('; ')}.`);
  lines.push(
    'Start by asking me what I find hardest in it, then explain from its material and what is around it in my workspace, not from memory.',
    'You can see what I got wrong with study_weak_spots and study_results; tie what you explain to those misses.',
    'End with one question that checks I have it.',
  );
  return lines.join('\n');
}

/** Discuss in Chat on a unit's tab: the chat opens with a prompt about the unit staged, and the time in that chat counts for the unit. */
async function stCmdDiscussUnit(subjectId, rowId) {
  const { st, row } = stUnitRowOf(subjectId, rowId);
  if (!st || !row) return false;
  if (!(await stChatAvailable())) {
    await _api.window.showInformationMessage('The chat is not available.');
    return false;
  }
  const material = stUnitItems(stUnitCell(row), stUnitRoot()).map((i) => String(i.name || '')).filter(Boolean).slice(0, 12);
  await _api.commands.executeCommand('chat.stagePrompt', { text: stDiscussUnitPrompt(st.subject.name, String(row.title || '').trim(), material) });
  await stWorkTieChat(st.subject.id, row.pageId).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the chat could not be tied to the unit:', err && err.message); });
  return true;
}

/** Hear the work providers, the editors and the chat for this activation. */
function registerWork(context, token = stActivation()) {
  const work = stWorkApi();
  if (!work) return;
  context.subscriptions.push(work.onDidChangeProviders(() => stWorkHear(context, token)));
  stWorkHear(context, token);
  // A unit read, renamed or given another name; a file put in a unit's Material: the rows and the reading clock follow.
  context.subscriptions.push(onDataChanged(() => { stWorkTouch(token); stReadingLook(token); }));
  if (_api.editors && typeof _api.editors.onDidChangeOpenEditors === 'function') context.subscriptions.push(_api.editors.onDidChangeOpenEditors(() => stReadingLook(token)));
  stReadingLook(token);
  if (_api.chat && typeof _api.chat.onDidChangeShownSession === 'function') context.subscriptions.push(_api.chat.onDidChangeShownSession(() => { void stChatLook(token); }));
  void stChatLook(token);
}

/** Stop it all (deactivate): no timer left, no clock, nothing heard. */
function stWorkReset() {
  clearTimeout(_stWorkTimer);
  _stWorkTimer = 0;
  _stWorkAgain = false;
  for (const sub of _stWorkSubs.values()) sub.dispose();
  _stWorkSubs.clear();
  for (const clock of [_stReadingClock, _stChatClock]) { try { if (clock) clock.dispose(); } catch { /* gone with the host */ } }
  _stReadingClock = null;
  _stChatClock = null;
  _stReadingTargets = [];
  _stChatTarget = null;
  _stSessionShownAt = 0;
  _stReadingShownAt = 0;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 35: MAKING — a reply asked again, the concept map, a session filled as questions arrive
// ═══════════════════════════════════════════════════════════════════════════════
//
// What stands between "Start" and the first question, and what keeps a
// chapter alive when the model answers badly:
//
//   - stAskList asks again when a reply holds no list at all (prose where
//     JSON was asked, or JSON cut off before anything could be read).
//   - stBuildConceptMap reads only the pages not read before and marks a
//     section mapped once every page of it is read (36-map-pages.js);
//     stUnitMapped asks a section the old code stamped "mapped" with no
//     concepts again.
//   - stFillSession puts each question into the session the moment it is
//     stored (stEnsureBank's onKept), ordered so no two in a row share a
//     concept (stInterleaveConcepts), while the rest are still being made.
//   - stRequireModel says there is no model before a session is created.

// ── A reply that must hold a list ───────────────────────────────────────────

/** Times one prompt is asked, at most, before its reply is given up as unreadable. */
const ST_LIST_ASKS = 3;

/**
 * The list in a model reply: the first array inside its JSON object, else a
 * bare array (the readable part of one that was cut off counts). null when
 * the reply holds no list: prose, an object with no array, nothing.
 */
function stListFrom(text) {
  const obj = stExtractJsonObject(text);
  if (obj && typeof obj === 'object') {
    for (const key of Object.keys(obj)) if (Array.isArray(obj[key])) return obj[key];
  }
  let res = null;
  try { res = stExtractJsonArray(text); } catch { res = null; }
  return res && Array.isArray(res.items) && res.items.length ? res.items : null;
}

/**
 * One chat call whose reply must hold a list (the concept map, the
 * questions). A reply with none is asked again, ST_LIST_ASKS times in all:
 * the calls that write are not deterministic, so a second answer differs.
 * Returns { list, asks }; `list` is null when no reply could be read. Stop
 * and backend errors pass through.
 */
async function stAskList(modelId, system, user, options) {
  for (let asks = 1; ; asks++) {
    const list = stListFrom(await stChat(modelId, system, user, options));
    if (list || asks >= ST_LIST_ASKS) return { list, asks };
  }
}

// ── Concept map ─────────────────────────────────────────────────────────────

/**
 * Build the concept map for a section (or for a selection, given as the only
 * chunk). Per chunk the model lists concepts with a page and a verbatim
 * quote; the quote is located with stFindAnchorPage; titles are deduplicated
 * against the material's existing concepts and each other; new ones are
 * inserted. Returns the unit's concepts (the existing matches plus the new
 * rows) with `unreadable`, the number of chunks no reply could be read for.
 * Only pages not read before are asked about, and each page is recorded as
 * read or unreadable (36-map-pages.js); the section is marked mapped once
 * every page of it is read or left out, so one bad reply never closes a
 * chapter and a page read once is not read again.
 *
 * `ranges` ([[from, to], ...]) maps only those pages (the pages the section
 * owns under stPagePartition, so a chapter and its subsections never map a
 * page twice); `ownerOf(page)` files each concept under the section that
 * owns its page; `markMapped` false leaves the section unmarked (a range
 * clipped to a Pages scope is not the whole section). `quiet` reports only
 * through onProgress, for a caller that rewrites the progress (stEnsureBank).
 */
async function stBuildConceptMap(material, section, {
  modelId, numCtx = 0, token, onProgress, selectionText = '', selectionPage = 0,
  ranges = null, ownerOf = null, markMapped = true, quiet = false,
} = {}) {
  const cancelled = () => !!(token && token.cancelled);
  const model = modelId || await stPickModel(material);
  if (!model) throw stNoModelError();
  const text = await stMaterialText(material);
  const existing = await stListConcepts({ materialIds: [material.id] });
  // Headings a concept's title or quote may start with (page text opens
  // with its heading, and a model copies it): every section and outline title.
  const sectionTitles = new Map((await stListSections(material.id)).map((x) => [x.id, String(x.title || '')]));
  const headings = [...new Set([
    section && section.title ? String(section.title) : '',
    ...sectionTitles.values(),
    ...(Array.isArray(material.outline) ? material.outline.map((o) => String((o && o.title) || '')) : []),
  ].filter(Boolean))];
  const report = (done, total, writing = null) => {
    const p = { phase: 'map', done, total, part: Math.min(total, done + 1), parts: total, writing, written: 0, kept: 0, dropped: {}, materialId: material.id, sectionId: section ? section.id : 0 };
    if (onProgress) { try { onProgress(p); } catch { /* listener error is not ours */ } }
    if (!quiet) { try { bus.emit('run', p); } catch { /* bus is optional here */ } }
  };
  const sized = await stPlanFor(model, material, numCtx);

  // The chunks: page ranges of the section, or the selection as one chunk.
  // Pages already read (or left out as unreadable) are not read again; a
  // page in no chunk is blank, and counts as read.
  let chunks = [];
  let wanted = [];
  const pagesRead = [];
  const pagesUnread = [];
  if (selectionText) {
    const page = Number(selectionPage) || 0;
    chunks = [{ pageFrom: page, pageTo: page, text: `[Page ${page || 1}]\n${String(selectionText).trim()}` }];
  } else {
    const pageCount = text.pageTexts.length;
    const list = Array.isArray(ranges) && ranges.length ? ranges : [[section.pageFrom, section.pageTo]];
    const maxChars = Math.min(ST_MAP_CHUNK_CHARS, sized.maxChars);
    const clamped = list.map(([rf, rt]) => {
      const from = Math.max(1, Number(rf) || 1);
      return [from, Math.max(from, Math.min(pageCount || from, Number(rt) || from))];
    });
    wanted = stPagesIn(clamped);
    const already = stPagesDone(await stPagesRecord(material.id));
    const todo = stPageRuns(wanted.filter((p) => !already.has(p)));
    for (const [from, to] of todo) {
      const pieces = (stChunkPages(text.pageTexts, { from, to, maxChars }) || []).map((r) => {
        const block = stPageBlock(text.pageTexts, r.pageFrom, r.pageTo, maxChars);
        return { pageFrom: r.pageFrom, pageTo: r.pageTo, text: block.material };
      }).filter((c) => c.text.trim());
      if (!pieces.length) {
        const block = stPageBlock(text.pageTexts, from, to, maxChars);
        if (block.material.trim()) pieces.push({ pageFrom: from, pageTo: to, text: block.material });
      }
      chunks.push(...pieces);
    }
    const inChunks = new Set(stPagesIn(chunks.map((c) => [c.pageFrom, c.pageTo])));
    pagesRead.push(...stPagesIn(todo).filter((p) => !inChunks.has(p)));
  }
  if (!chunks.length) {
    // Nothing left to read (every page read before, or a blank or image-only stretch): mapped.
    if (!selectionText) await stNotePages(material.id, { read: pagesRead }, text.pageTexts);
    if (section && section.id && markMapped && !cancelled()) await stMarkSectionMapped(section.id, stNow());
    return Object.assign([], { unreadable: 0 });
  }

  const found = [];   // new concepts to insert: { title, summary, page, anchorQuote, flags }
  const matched = []; // existing concepts the chunk named again
  const pool = [...existing];
  let unreadable = 0;
  let failure = null;
  report(0, chunks.length);
  for (let i = 0; i < chunks.length; i++) {
    if (cancelled()) break;
    const chunk = chunks[i];
    const user = [
      selectionText
        ? 'The material below is a passage the student selected. List the concepts it teaches.'
        : `The material below is pages ${chunk.pageFrom} to ${chunk.pageTo}${section && section.title ? ` of "${section.title}"` : ''}. List the concepts it teaches.`,
      'Every "page" must be a [Page N] marker that appears in the material.',
      ...stExamContext(material),
      '',
      '--- MATERIAL ---',
      chunk.text,
    ].join('\n');
    let asked;
    try {
      asked = await stAskList(model, ST_CONCEPT_SYSTEM, user, {
        temperature: ST_TEMP_GENERATE, numCtx: sized.numCtx, json: true, token,
        onStream: (s) => report(i, chunks.length, s),
      });
    } catch (err) {
      // A backend error ends the map, after what was read so far is kept.
      if (!stIsStopped(err)) failure = err;
      break;
    }
    const chunkPages = stPagesIn([[chunk.pageFrom, chunk.pageTo]]);
    if (!asked.list) { unreadable += 1; pagesUnread.push(...chunkPages); } else pagesRead.push(...chunkPages);
    for (const raw of asked.list || []) {
      if (!raw || typeof raw !== 'object') continue;
      const rawTitle = String(raw.title || '').trim();
      if (!rawTitle) continue;
      // A leading copy of a heading comes off the title and the quote before
      // the anchor check; a title that is only its section's title is no concept.
      const ownTitle = section && section.title ? stSkeleton(section.title) : '';
      if (ownTitle && stSkeleton(rawTitle) === ownTitle) continue;
      const title = stStripLeadingHeading(rawTitle, headings) || rawTitle;
      const summary = String(raw.summary || '').trim();
      const quote = stStripLeadingHeading(String(raw.quote || '').trim(), headings);
      let page = Number(raw.page) || 0;
      if (selectionText) {
        page = Number(selectionPage) || 0;
      } else {
        const hint = page >= chunk.pageFrom && page <= chunk.pageTo ? page : chunk.pageFrom;
        const located = quote ? stFindAnchorPage(quote, text.pageTexts, hint) : 0;
        page = located || hint;
      }
      const anchorQuote = quote && (selectionText || stAnchorPageFor(quote, text.pageTexts, page)) ? quote : '';
      const owner = typeof ownerOf === 'function' && !selectionText ? sectionTitles.get(Number(ownerOf(page)) || 0) : '';
      if (owner && stSkeleton(rawTitle) === stSkeleton(owner)) continue;
      const prior = stFindSimilarConcept(title, pool);
      if (prior) {
        if (prior.id && !matched.includes(prior)) matched.push(prior);
        if (prior.id && !_stConceptFlags.has(prior.id)) stRememberFlags(prior.id, raw);
        continue;
      }
      found.push({ title, summary, page, anchorQuote, flags: raw });
      pool.push({ id: 0, title });
    }
    report(i + 1, chunks.length);
  }

  // Each new concept goes under the section that owns its page.
  const baseSection = section ? section.id : 0;
  const bySection = new Map();
  for (const f of found) {
    const sid = typeof ownerOf === 'function' && !selectionText ? (Number(ownerOf(f.page)) || baseSection) : baseSection;
    if (!bySection.has(sid)) bySection.set(sid, []);
    bySection.get(sid).push(f);
  }
  const inserted = [];
  for (const [sid, list] of bySection) {
    const rows = await stInsertConcepts(material.id, sid, list.map(({ title, summary, page, anchorQuote }) => ({ title, summary, page, anchorQuote })));
    for (let i = 0; i < rows.length; i++) stRememberFlags(rows[i].id, list[i] && list[i].flags);
    inserted.push(...rows);
  }
  let complete = !unreadable;
  if (!selectionText) {
    await stNotePages(material.id, { read: pagesRead, unread: pagesUnread }, text.pageTexts);
    const settled = stPagesDone(await stPagesRecord(material.id));
    complete = wanted.every((p) => settled.has(p));
  }
  if (failure) throw failure;
  if (section && section.id && markMapped && complete && !cancelled()) await stMarkSectionMapped(section.id, stNow());
  return Object.assign([...matched, ...inserted], { unreadable });
}

/**
 * Is a unit mapped? When every page it covers is read, or left out as
 * unreadable (`known.pagesDone`, stMapKnown), whatever was found there. A
 * unit none of whose pages has a record was mapped by the old code, which
 * counted it only when its pages hold concepts (`known`: the material's
 * concepts): a section stamped mapped with none is what a reply nobody could
 * read left behind, and it is asked again. A selection is mapped once its
 * concept ids are known.
 */
function stUnitMapped(unit, scope, known) {
  if (unit.selection) return stSelectionConceptIds(scope).length > 0;
  const done = known && known.pagesDone;
  const pages = stPagesIn(unit.ranges);
  if (done && pages.length && pages.every((p) => done.has(p))) return true;
  if (known && known.pagesSeen && pages.some((p) => known.pagesSeen.has(p))) return false;
  if (!unit.partial && !(unit.section.mappedAt > 0)) return false;
  return (known || []).some((c) => stInRanges(c.page, unit.ranges));
}

/**
 * Map one unit of a scope (stEnsureBank's first step for it). A selection's
 * concept ids go into the scope, and into the session's stored scope when
 * `sessionId` is given. Returns false when the model gave no readable
 * answer and nothing was found: the unit stays unmapped.
 */
async function stMapUnit(unit, scope, { modelId, numCtx, token, onProgress, sessionId = null } = {}) {
  let concepts;
  if (unit.selection) {
    concepts = await stBuildConceptMap(unit.material, null, {
      modelId, numCtx, token, onProgress, quiet: true, selectionText: unit.selectionText, selectionPage: unit.selectionPage,
    });
    const ids = concepts.map((c) => c.id).filter((id) => id > 0);
    _stSelectionConcepts.set(stSelectionKey(scope), ids);
    scope.conceptIds = ids;
    if (sessionId != null && ids.length) {
      const s = await stGetSession(sessionId);
      if (s) await stUpdateSession(sessionId, { scope: { ...(s.scope || {}), conceptIds: ids } });
    }
  } else {
    concepts = await stBuildConceptMap(unit.material, unit.section, {
      modelId, numCtx, token, onProgress, quiet: true, ranges: unit.ranges, ownerOf: unit.ownerOf, markMapped: !unit.partial,
    });
  }
  if (!(concepts.unreadable > 0 && !concepts.length)) return true;
  // Nothing readable this time: still a unit to write for when earlier reads filed concepts on its pages.
  return !unit.selection && (await stListConcepts({ materialIds: [unit.material.id] })).some((c) => stInRanges(c.page, unit.ranges));
}

// ── The order of a session that fills as it goes ────────────────────────────

/**
 * The order for questions joining a draw that is already under way. Pure.
 * It is stDrawSession's order, kept up as questions arrive: concepts in
 * order of need (stOrderConcepts: unasked, weak from the weakest, stale,
 * clean), each giving one question a round, counting what `placed` (the
 * draw's questions already answered or on screen, in order) has given;
 * within a round a material is not repeated while another has a turn; a
 * concept gives the class of question it should be asked in first
 * (stPreferredClass). And no two in a row share a concept while that can be
 * avoided: a concept holding more than half of what is left goes next, or
 * two of its questions would meet at the end.
 */
function stInterleaveConcepts(questions, { placed = [], concepts = [], answerFormat = 'mixed', now = 0, staleDays = 14 } = {}) {
  const list = (Array.isArray(questions) ? questions : []).filter(Boolean);
  const byId = new Map((concepts || []).map((c) => [c.id, c]));
  const seen = [...new Set(list.map((q) => q.conceptId))];
  // A concept the caller did not list comes after the listed ones, as it arrived.
  const ranked = stOrderConcepts(seen.filter((id) => byId.has(id)).map((id) => byId.get(id)), now, { staleDays })
    .map((c) => c.id).concat(seen.filter((id) => !byId.has(id)));
  const rank = new Map(ranked.map((id, i) => [id, i]));
  const queues = new Map();
  for (const id of ranked) {
    const own = list.filter((q) => q.conceptId === id);
    const want = byId.has(id) ? stPreferredClass(byId.get(id), answerFormat) : '';
    queues.set(id, own.filter((q) => stFormatClass(q.format) === want).concat(own.filter((q) => stFormatClass(q.format) !== want)));
  }
  const before = (Array.isArray(placed) ? placed : []).filter(Boolean);
  const given = new Map();
  for (const q of before) given.set(q.conceptId, (given.get(q.conceptId) || 0) + 1);
  const last = before.length ? before[before.length - 1] : null;
  let lastConcept = last ? last.conceptId : null;
  let lastMaterial = last ? (last.materialId ?? 0) : null;
  const key = (id) => [given.get(id) || 0, (queues.get(id)[0].materialId ?? 0) === lastMaterial ? 1 : 0, rank.get(id)];
  const out = [];
  for (let left = list.length; left > 0; left--) {
    const live = ranked.filter((id) => queues.get(id).length);
    const others = live.filter((id) => id !== lastConcept);
    let pick = others.find((id) => 2 * queues.get(id).length > left);
    if (pick === undefined) {
      for (const id of (others.length ? others : live)) {
        if (pick === undefined) { pick = id; continue; }
        const a = key(id), b = key(pick);
        if (a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))) pick = id;
      }
    }
    const q = queues.get(pick).shift();
    out.push(q);
    given.set(pick, (given.get(pick) || 0) + 1);
    lastConcept = pick;
    lastMaterial = q.materialId ?? 0;
  }
  return out;
}

/** The item each session screen shows now, by session id: the pane says so (stSetOnScreen). */
const _stOnScreen = new Map();

/** The session screen shows this item now (0: none), so what joins the draw is ordered from it. */
function stSetOnScreen(sessionId, itemId) {
  if (itemId) _stOnScreen.set(Number(sessionId), Number(itemId)); else _stOnScreen.delete(Number(sessionId));
}

/**
 * Put the questions that are ready into the session's current draw, and
 * order what is still waiting. New questions (usable, in scope, not yet in
 * the session) are added until the draw holds `size`. What is answered and
 * the item on screen stay where they are; the rest follow in
 * stInterleaveConcepts order, counted from the item on screen. That is the
 * one the pane names (he may have skipped an earlier one, or answered one a
 * moment before this read), else the first unanswered. Returns { held,
 * added }: how many the draw holds now and how many this call added.
 */
async function stFeedSession(session, { size, draw }) {
  const items = await stListSessionItems(session.id);
  const mine = items.filter((i) => (Number(i.draw) || 0) === draw).sort((a, b) => (a.ord || 0) - (b.ord || 0) || a.id - b.id);
  const inSession = new Set(items.map((i) => i.questionId));
  const pool = await stScopePool(session.scope || {});
  const conceptById = new Map(pool.concepts.map((c) => [c.id, c]));
  const byId = new Map(pool.questions.map((q) => [q.id, q]));
  const order = (questions, placed) => stInterleaveConcepts(questions, {
    placed: placed.map((i) => byId.get(i.questionId)), concepts: pool.concepts,
    answerFormat: session.answerFormat, now: stNow(), staleDays: Number(cfg('staleDays', 14)) || 14,
  });
  const fresh = pool.questions.filter((q) => !inSession.has(q.id) && conceptById.has(q.conceptId));
  const room = Math.max(0, size - mine.length);
  const add = room && fresh.length ? order(fresh, mine).slice(0, room) : [];
  let added = [];
  if (add.length) {
    const formats = add.map((q) => stResolveFormat(conceptById.get(q.conceptId) || stPseudoConcept(q.conceptId), q, session.answerFormat));
    added = await stAddSessionItems(session.id, draw, add.map((q) => q.id), formats);
  }
  const isPending = (i) => !i.status || i.status === 'pending';
  const shown = _stOnScreen.get(Number(session.id));
  const head = mine.find((i) => i.id === shown && isPending(i)) || mine.find(isPending) || null;
  const fixed = mine.filter((i) => !isPending(i)).concat(head ? [head] : []);
  const waiting = mine.filter((i) => isPending(i) && i !== head).concat(added);
  if (added.length && waiting.length > 1) {
    // An item whose question left the pool (hidden since) goes last, as it was.
    const itemOf = new Map(waiting.map((i) => [i.questionId, i]));
    const known = waiting.filter((i) => byId.has(i.questionId));
    const ordered = order(known.map((i) => byId.get(i.questionId)), fixed).map((q) => itemOf.get(q.id)).concat(waiting.filter((i) => !byId.has(i.questionId)));
    const ords = waiting.map((i) => i.ord).sort((a, b) => a - b);
    const moves = ordered.map((item, k) => ({ item, ord: ords[k] })).filter((x) => x.item.ord !== x.ord);
    if (moves.length) {
      await db.runAll(moves.map((x) => ({ sql: 'UPDATE st_session_items SET ord = ? WHERE id = ?', params: [x.ord, x.item.id] })));
      _emitDataChanged();
    }
  }
  return { held: mine.length + added.length, added: added.length };
}

/**
 * A session's draw, shown as it is made. When the scope already holds a
 * draw's worth of unasked questions, or is a bank (nothing is written for
 * one), this is stNextDraw: one draw, weak concepts first. Otherwise what is
 * ready goes into the session at once (stFeedSession), stEnsureBank writes
 * the rest and each question joins the session as it is stored, and when
 * writing ends short of `size` the draw is filled with questions this
 * session asked before (stRepeatFill), as stNextDraw does. `onFed(held)`
 * hears every change to what the draw holds. Stop (the token) keeps what is
 * in the session. Returns { held, unreadable, unanswerable, unread }:
 * `unread` lists the pages in scope the model could not read (stScopeUnread).
 */
async function stFillSession(session, { token = null, onProgress = null, onFed = null } = {}) {
  const scope = session.scope || {};
  const size = Number(session.size) || Number(cfg('sessionSize', 20)) || 20;
  const draw = Number(session.refreshes) || 0;
  // A notes file edited since Study last read it is brought up to date before anything is drawn from it.
  await stNoticeEditedNotes(scope);
  const before = await stListSessionItems(session.id);
  const asked = new Set(before.map((i) => i.questionId));
  const heldBefore = before.filter((i) => (Number(i.draw) || 0) === draw).length;
  const start = await stScopePool(scope);
  const told = (held) => { if (onFed) { try { onFed(held); } catch { /* listener error is not ours */ } } };
  if (stFixedScope(scope) || (!heldBefore && start.questions.filter((q) => !asked.has(q.id)).length >= size)) {
    const drawn = await stNextDraw(session, { token, onProgress });
    told(drawn.length);
    return { held: drawn.length, unreadable: 0, unanswerable: Number(drawn.unanswerable) || 0, unread: [] };
  }
  // One feed at a time: a question stored while another is being placed waits its turn.
  // After Stop nothing more is read or placed: what the last feed held is the session.
  let chain = Promise.resolve({ held: heldBefore, added: 0 });
  const feed = () => {
    if (token && token.cancelled) return chain;
    chain = chain.then((prior) => (token && token.cancelled ? { ...prior, added: 0 } : stFeedSession(session, { size, draw }))).then((r) => { if (r.added) told(r.held); return r; });
    return chain;
  };
  let fed = await feed();
  let ensured = { unreadable: 0, unanswerable: start.unanswerable };
  if (fed.held < size && !(token && token.cancelled)) {
    ensured = await stEnsureBank(scope, {
      size: size + asked.size - heldBefore, modelId: session.model, numCtx: session.numCtx, token, onProgress, untilSize: true, sessionId: session.id,
      onKept: () => feed(),
    });
    fed = await feed();
  }
  // Writing ended short and was not stopped: the rest are questions asked before.
  if (fed.held < size && !(token && token.cancelled)) {
    const items = await stListSessionItems(session.id);
    const mine = new Set(items.filter((i) => (Number(i.draw) || 0) === draw).map((i) => i.questionId));
    const pool = await stScopePool(scope);
    const conceptById = new Map(pool.concepts.map((c) => [c.id, c]));
    const again = stRepeatFill({ items: items.filter((i) => (Number(i.draw) || 0) !== draw), questions: pool.questions.filter((q) => conceptById.has(q.conceptId)), exclude: mine, limit: size - fed.held });
    if (again.length) {
      const formats = again.map((q) => stResolveFormat(conceptById.get(q.conceptId) || stPseudoConcept(q.conceptId), q, session.answerFormat));
      await stAddSessionItems(session.id, draw, again.map((q) => q.id), formats);
      fed = { held: fed.held + again.length, added: again.length };
      told(fed.held);
    }
  }
  // Pages the model could not read are said, whether they are asked again or left out.
  const unread = token && token.cancelled ? [] : await stScopeUnread(scope);
  return { held: fed.held, unreadable: Number(ensured.unreadable) || 0, unanswerable: Number(ensured.unanswerable) || 0, unread };
}

// ── No model ────────────────────────────────────────────────────────────────

/** The error for "there is no model to ask": callers show it with a way on (Try Again, AI Settings). */
function stNoModelError(message) {
  const err = new Error(message || 'No model is available. Start the model backend, or choose a model in AI Settings.');
  err.stNoModel = true;
  return err;
}

function stIsNoModel(err) {
  return !!(err && err.stNoModel);
}

/**
 * The model a making would use, checked against what the backend lists now.
 * Throws stNoModelError when there is none, before anything is created, so
 * a start without a model leaves no session and no tab behind.
 */
async function stRequireModel(preferred, scope) {
  const firstMaterial = scope && Array.isArray(scope.materialIds) && scope.materialIds.length ? scope.materialIds[0] : null;
  let material = null;
  try { material = firstMaterial != null ? await stGetMaterial(firstMaterial) : null; } catch { material = null; }
  let listed = [];
  try { listed = (_api.lm && typeof _api.lm.getModels === 'function' ? await _api.lm.getModels() : []) || []; } catch { listed = []; }
  const id = String(preferred || '').trim() || (listed.length ? await stPickModel(material) : null);
  if (!id || !listed.length) throw stNoModelError();
  if (!listed.some((m) => m && m.id === id)) throw stNoModelError(`No model named ${id} is available. Choose another model, or start it in the model backend.`);
  return id;
}

/** The command that opens the app's model settings, or '' when the app has none to offer. */
async function stModelSettingsCommand() {
  try {
    const all = (await _api.commands.getCommands()) || [];
    return all.includes('ai-settings.open') ? 'ai-settings.open' : '';
  } catch { return ''; }
}

/**
 * Start a session from a command (no sheet to show a message on). With no
 * model, an error message with Try Again and, when the app offers it, Open
 * AI Settings; nothing is created. Returns the session, or null.
 */
async function stStartOrSay(args) {
  try {
    return await stStartSession(args);
  } catch (err) {
    if (!stIsNoModel(err)) throw err;
    const settings = await stModelSettingsCommand();
    const actions = [{ title: 'Try Again' }].concat(settings ? [{ title: 'Open AI Settings' }] : []);
    const picked = await _api.window.showErrorMessage(stPlainError(err), ...actions);
    if (picked && picked.title === 'Try Again') return stStartOrSay(args);
    if (picked && picked.title === 'Open AI Settings') await _api.commands.executeCommand(settings);
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 36: PAGES READ — what the concept map has read, kept per page
// ═══════════════════════════════════════════════════════════════════════════════
//
// A section is mapped when the model has read every page it owns, whatever
// it found there: a preface answered readably with no concepts, a summary
// whose concepts were all filed already, a page whose quotes sit on another
// page. That is recorded, per page, in st_materials.map_pages_json
// (study_003): { "<page>": { s: 'read' | 'unread', n, h } }. So a page read
// once is never read again (a long chapter cut into parts does not re-read
// the parts it has; the same quote is not filed twice), and a part the model
// never answers readably is asked again on the next start and then, after
// ST_MAP_GIVE_UP starts, left out and said so (stUnreadText). `h` is the
// page text's hash when it was read, so an edited notes file keeps what did
// not change (24-text-edits.js).
//
// A section the old code stamped mapped with no record of its pages is
// judged as it was (concepts on its pages), so the dead state that left
// (mapped, with no concepts) is still asked again.

/** Starts on which a page's map may come back unreadable before the page is left out. */
const ST_MAP_GIVE_UP = 2;

/** One read-modify-write of a material's pages at a time (two makings can share a material). */
const _stPagesChain = new Map();

/** The material's page record: { [page]: { s, n, h } }. */
async function stPagesRecord(materialId) {
  const row = await db.get('SELECT map_pages_json AS j FROM st_materials WHERE id = ?', [materialId]);
  const rec = stParseJson(row && row.j, {});
  return rec && typeof rec === 'object' && !Array.isArray(rec) ? rec : {};
}

/** Write the page record: `change(record)` edits it in place. Serialized per material. */
async function stUpdatePages(materialId, change) {
  const id = Number(materialId);
  const prior = _stPagesChain.get(id) || Promise.resolve();
  const next = prior.catch(() => {}).then(async () => {
    const rec = await stPagesRecord(id);
    change(rec);
    await db.run('UPDATE st_materials SET map_pages_json = ? WHERE id = ?', [JSON.stringify(rec), id]);
  });
  _stPagesChain.set(id, next);
  try { await next; } finally { if (_stPagesChain.get(id) === next) _stPagesChain.delete(id); }
}

/** Is this record entry a page that needs no more asking: read, or left out as unreadable? */
function stPageSettled(entry) {
  return !!entry && (entry.s === 'read' || (entry.s === 'unread' && (Number(entry.n) || 0) >= ST_MAP_GIVE_UP));
}

/** The pages of a record that need no more asking. Pure. */
function stPagesDone(record) {
  const out = new Set();
  for (const [p, e] of Object.entries(record || {})) if (stPageSettled(e)) out.add(Number(p));
  return out;
}

/** Each page of [[from, to], ...], in order. Pure. */
function stPagesIn(ranges) {
  const out = [];
  for (const [a, b] of Array.isArray(ranges) ? ranges : []) for (let p = Number(a) || 0; p <= (Number(b) || 0); p++) if (p >= 1) out.push(p);
  return out;
}

/** Pages as [[from, to], ...] runs, sorted. Pure. */
function stPageRuns(pages) {
  const sorted = [...new Set((pages || []).map(Number).filter((p) => p >= 1))].sort((a, b) => a - b);
  const runs = [];
  for (const p of sorted) {
    const last = runs[runs.length - 1];
    if (last && p === last[1] + 1) last[1] = p; else runs.push([p, p]);
  }
  return runs;
}

/** The material's concepts as stUnitMapped reads them, carrying the pages that need no more asking. */
async function stMapKnown(material) {
  const known = await stListConcepts({ materialIds: [material.id] });
  const record = await stPagesRecord(material.id);
  known.pagesDone = stPagesDone(record);
  known.pagesSeen = new Set(Object.keys(record).map(Number));
  return known;
}

/**
 * After one map of a section's pages: `read` pages (answered readably, or
 * blank) are recorded with their text's hash; `unread` pages count one more
 * start on which no reply could be read.
 */
async function stNotePages(materialId, { read = [], unread = [] } = {}, pageTexts = []) {
  if (!read.length && !unread.length) return;
  await stUpdatePages(materialId, (rec) => {
    for (const p of read) rec[p] = { s: 'read', h: stHashText(String(pageTexts[p - 1] || '')) };
    for (const p of unread) {
      const e = rec[p];
      if (e && e.s === 'read') continue;
      rec[p] = { s: 'unread', n: (e && e.s === 'unread' ? Number(e.n) || 0 : 0) + 1, h: stHashText(String(pageTexts[p - 1] || '')) };
    }
  });
}

/**
 * The pages in a scope the model could not read: [{ materialId, label,
 * ranges, givenUp }], one per material and state (asked again next start,
 * or left out). Selections have no pages to record.
 */
async function stScopeUnread(scope) {
  const out = [];
  if (!scope || stFixedScope(scope) || scope.kind === 'weak' || scope.kind === 'selection') return out;
  for (const { material, units } of await stScopeUnits(scope)) {
    const rec = await stPagesRecord(material.id);
    const pages = stPagesIn(units.flatMap((u) => u.ranges || [])).filter((p) => rec[p] && rec[p].s === 'unread');
    for (const givenUp of [false, true]) {
      const these = pages.filter((p) => stPageSettled(rec[p]) === givenUp);
      if (these.length) out.push({ materialId: material.id, label: material.label, ranges: stPageRuns(these), givenUp });
    }
  }
  return out;
}

/** What he is told about pages the model could not read, or ''. Pure. */
function stUnreadText(unread) {
  const list = Array.isArray(unread) ? unread : [];
  const words = (ranges) => {
    const n = stPagesIn(ranges).length;
    const parts = ranges.map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`));
    return `${n === 1 ? 'page' : 'pages'} ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]}`;
  };
  return list.map((u) => `The model could not read ${words(u.ranges)} of ${u.label}; ${u.givenUp ? 'no questions come from there (it was left out after two starts).' : 'it is asked again on the next start.'}`).join(' ');
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 40: CSS
// ═══════════════════════════════════════════════════════════════════════════════
//
// Every st-* rule the sidebar, the pane and the dashboard widget use, written
// once into one <style id="study-styles">. The look is docs/mockups/study.html
// on the app's tokens: the card is the Flashcards serif stock (the
// --px-stock-* tokens), everything around it is the workbench's own chrome.
// Motion only through --px-dur-* and --px-ease*; reduced motion collapses it
// all (the core stills everything in px-motion.css, and the same two
// selectors are repeated here scoped to Study so the rule holds on its own).
// Copied from the Flashcards injectStyles pattern (one style element, an
// idempotent guard) so Study turned on twice never writes its rules twice.

let _stStyleInjected = false;

function injectStyles() {
  if (_stStyleInjected) return;
  if (document.getElementById('study-styles')) { _stStyleInjected = true; return; }
  _stStyleInjected = true;
  const style = document.createElement('style');
  style.id = 'study-styles';
  style.textContent = `
/* ── Pane root ──────────────────────────────────────────────────────────── */
/* One reading measure for everything a session reads (the card, its answer box, the verdict, the quote,
   Learn, the results): about 70 characters of its text, so the eye never travels 100 and more. */
.st-root { --st-measure: 34rem; position: relative; height: 100%; min-height: 0; display: flex; flex-direction: column; background: var(--px-window); color: var(--px-text); font-size: var(--px-text-base); outline: none; }
.st-root:focus-visible { box-shadow: inset 0 0 0 var(--px-focus-width) var(--px-accent); }
.st-qwrap[hidden], .st-ctl[hidden], .st-card[hidden], .st-fb[hidden] { display: none; }
.st-root .svg-icon { display: inline-flex; }
.st-error { margin: var(--px-space-8) auto; max-width: 70ch; padding: var(--px-space-4); border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-elevated); color: var(--px-text-secondary); display: grid; gap: var(--px-space-3); }
.st-error__t { font-weight: 600; color: var(--px-text); }
.st-sp { flex: 1; }
.st-num { font-variant-numeric: tabular-nums; }
.st-faint { color: var(--px-text-faint); }
.st-muted { color: var(--px-text-muted); }

/* ── Session toolbar and the strand ─────────────────────────────────────── */
.st-sess { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--px-window); }
.st-sess-tb { display: flex; align-items: center; gap: var(--px-space-3); height: 40px; padding: 0 var(--px-space-4); border-bottom: 1px solid var(--px-divider); background: var(--px-bg); flex: none; }
.st-sess-tb__scope { font-size: var(--px-text-sm); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.st-sess-tb__scope .m { color: var(--px-text-muted); font-weight: 400; }
.st-strand { display: flex; gap: var(--px-space-1); flex: 0 1 240px; min-width: 120px; }
.st-strand i { flex: 1; height: 3px; border-radius: var(--px-radius-full); background: var(--px-surface-active); transition: background var(--px-dur-base) var(--px-ease), transform var(--px-dur-base) var(--px-ease-spring); }
.st-strand i.ok { background: var(--px-success); }
.st-strand i.no { background: var(--px-danger); }
.st-strand i.cur { background: var(--px-accent); }
/* Test: an answered item is neutral until the results; no verdict during the test. */
.st-strand i.ans { background: var(--px-text-faint); }
.st-strand i.just { transform: scaleY(1.9); }
.st-sess-main { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; padding: var(--px-space-5) var(--px-space-6) var(--px-space-6); overflow-y: auto; }
.st-qwrap { width: 100%; max-width: var(--st-measure); position: relative; }

/* ── Eyebrow ────────────────────────────────────────────────────────────── */
.st-eyebrow { display: flex; align-items: center; gap: var(--px-space-2); font-size: var(--px-text-xs); color: var(--px-text-muted); margin-bottom: var(--px-space-2); min-height: var(--px-control-h-sm); }
.st-eyebrow__cpt { color: var(--px-text-secondary); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-eyebrow__dot { width: 3px; height: 3px; border-radius: var(--px-radius-full); background: var(--px-text-faint); flex: none; }
.st-eyebrow__src { color: var(--px-text-faint); font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-eyebrow__acts { margin-left: auto; display: inline-flex; align-items: center; gap: var(--px-space-1); }
.st-eyebrow__acts .px-btn { color: var(--px-text-muted); }
.st-eyebrow__acts .px-btn.st-mark--on { color: var(--px-accent-text); }

/* ── The card: the Flashcards stock, a sheet of the theme's paper with
   its ink (the --px-stock-* tokens follow the palette and the mode). ────── */
.st-card { background: var(--px-stock); border: 1px solid transparent; border-radius: var(--px-radius-xl); box-shadow: var(--px-ring), var(--px-stock-shadow); padding: var(--px-space-5) var(--px-space-6) var(--px-space-2); color: var(--px-stock-ink); animation: st-card-in var(--px-dur-base) var(--px-ease-out); }
.st-card--leaving { animation: st-card-out var(--px-dur-fast) var(--px-ease) forwards; }
@keyframes st-card-in { from { opacity: 0; transform: translateY(8px) scale(0.985); } to { opacity: 1; transform: none; } }
@keyframes st-card-out { from { opacity: 1; transform: none; } to { opacity: 0; transform: translateX(-14px); } }
/* Card ink is a book serif, as the Flashcards card: printed-card text, not
   UI chrome. It matches KaTeX's serif math, so a formula in a stem reads as
   one sentence instead of sans colliding with serif math. The one deliberate
   font-family in the extension; the keycaps and hints inherit the UI face. */
.st-card__q, .st-opt__text, .st-ta__field, .st-ta__line, .st-ta__num, .st-past__typed, .st-quote__text, .st-full__text, .st-learn__pt, .st-review__stem, .st-review__ans { font-family: var(--px-font-display); }
.st-card__q { font-size: var(--px-text-xl); font-weight: 400; line-height: 1.4; margin: 0 0 var(--px-space-4); transition: font-size var(--px-dur-base) var(--px-ease); }
/* Answered: the question steps back so the verdict under the card is the first thing read. */
.st-card--answered .st-card__q { font-size: var(--px-text-lg); }
.st-card__q .px-markdown p { margin: 0; }
.st-card .px-markdown code { background: var(--px-stock-well); color: var(--px-stock-ink); }
.st-card .px-markdown pre { background: var(--px-stock-well); border-color: var(--px-stock-edge); color: var(--px-stock-ink); }
.st-card .px-markdown a { color: var(--px-accent-text); }
/* Options: rows on the card with a keycap at the left, divided by the card's
   own hairline. No radio circles: the keycap is the letter and the key. */
.st-opts { margin: 0 calc(var(--px-space-6) * -1); border-top: 1px solid var(--px-stock-line); }
.st-opt { display: flex; align-items: flex-start; gap: var(--px-space-3); padding: var(--px-space-3) var(--px-space-6); border-bottom: 1px solid var(--px-stock-line); font-size: var(--px-text-md); line-height: var(--px-leading-base); cursor: pointer; position: relative; transition: background var(--px-dur-fast) var(--px-ease), transform var(--px-dur-instant) var(--px-ease); }
.st-opt:last-child { border-bottom: 0; }
.st-opt:hover { background: var(--px-stock-well); }
.st-opt:active { transform: var(--px-press); }
.st-opt__text { flex: 1; min-width: 0; }
.st-opt__text .px-markdown p { margin: 0; }
.st-opt__key { flex: none; width: 20px; height: 20px; margin-top: 1px; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--px-stock-edge); border-radius: var(--px-radius-sm); font-size: var(--px-text-xs); font-weight: 500; color: var(--px-stock-ink-soft); transition: background var(--px-dur-fast) var(--px-ease), color var(--px-dur-fast) var(--px-ease), border-color var(--px-dur-fast) var(--px-ease); }
.st-opt__mark { flex: none; width: 16px; height: 16px; margin: 3px 0 0 auto; opacity: 0; transform: scale(.6); transition: opacity var(--px-dur-fast) var(--px-ease), transform var(--px-dur-base) var(--px-ease-spring); }
.st-opts--done .st-opt { cursor: default; }
.st-opts--done .st-opt:hover { background: transparent; }
.st-opt--right { background: color-mix(in srgb, var(--px-success) 15%, transparent); }
.st-opt--right .st-opt__key { background: var(--px-success); border-color: var(--px-success); color: var(--px-stock); }
.st-opt--right .st-opt__mark { opacity: 1; transform: none; color: var(--px-success); }
.st-opt--wrong { background: var(--px-danger-soft); }
.st-opt--wrong .st-opt__key { background: var(--px-danger); border-color: var(--px-danger); color: var(--px-stock); }
.st-opt--wrong .st-opt__mark { opacity: 1; transform: none; color: var(--px-danger); }
.st-opts--done .st-opt:not(.st-opt--right):not(.st-opt--wrong) { color: var(--px-stock-ink-soft); }
.st-opts--done .st-opt:not(.st-opt--right):not(.st-opt--wrong) .st-opt__key { color: var(--px-stock-ink-soft); border-color: var(--px-stock-line); }
/* Typed answer: a well on the card. */
.st-ta { margin: 0 calc(var(--px-space-6) * -1) calc(var(--px-space-2) * -1); border-top: 1px solid var(--px-stock-line); padding: var(--px-space-4) var(--px-space-6) var(--px-space-5); }
.st-ta__field, .st-ta__line, .st-ta__num { width: 100%; border: 1px solid var(--px-stock-line); border-radius: var(--px-radius-sm); padding: var(--px-space-2) var(--px-space-3); font-size: var(--px-text-md); line-height: var(--px-leading-base); color: var(--px-stock-ink); background: var(--px-stock-well); outline: none; box-sizing: border-box; transition: border-color var(--px-dur-fast) var(--px-ease), box-shadow var(--px-dur-fast) var(--px-ease); }
.st-ta__field { min-height: 96px; resize: none; field-sizing: content; max-height: var(--px-textarea-max-h); }
.st-ta__field--essay { min-height: 130px; }
.st-ta__line { height: var(--px-control-h-lg); }
.st-ta__num { width: 180px; height: var(--px-control-h-lg); font-variant-numeric: tabular-nums; }
.st-ta__field::placeholder, .st-ta__line::placeholder, .st-ta__num::placeholder { color: var(--px-stock-ink-soft); opacity: 1; }
.st-ta__field:focus, .st-ta__line:focus, .st-ta__num:focus { border-color: var(--px-accent); box-shadow: var(--px-ring-accent); background: var(--px-stock); }
/* His answer once it is in: read only, still legible (never the browser's grey for a disabled field). */
.st-ta__field[readonly], .st-ta__line[readonly], .st-ta__num[readonly], .st-ta__field[disabled], .st-ta__line[disabled], .st-ta__num[disabled] { color: var(--px-stock-ink-soft); -webkit-text-fill-color: var(--px-stock-ink-soft); opacity: 1; }
.st-past__typed { font-size: var(--px-text-md); line-height: var(--px-leading-base); color: var(--px-stock-ink); white-space: pre-wrap; margin-top: var(--px-space-1); }
.st-ta__row { display: flex; align-items: center; gap: var(--px-space-2); }
.st-ta__units { color: var(--px-stock-ink-soft); font-size: var(--px-text-md); }
.st-ta__hint { display: flex; align-items: center; justify-content: space-between; gap: var(--px-space-3); margin-top: var(--px-space-2); font-size: var(--px-text-xs); color: var(--px-stock-ink-soft); }

/* ── Feedback under the card ────────────────────────────────────────────── */
.st-fb { margin-top: var(--px-space-4); display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--px-space-3); align-items: start; opacity: 0; transform: translateY(6px); transition: opacity var(--px-dur-base) var(--px-ease-out), transform var(--px-dur-base) var(--px-ease-out); pointer-events: none; }
.st-fb--show { opacity: 1; transform: none; pointer-events: auto; }
/* The verdict leads: the largest, heaviest line once he has answered; then the reason, the quote, the explanation. */
.st-fb__verdict { display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--px-space-2); font-size: var(--px-text-xl); font-weight: 700; line-height: var(--px-leading-tight); min-height: var(--px-control-h-sm); }
.st-fb__verdict .st-fb__dot { align-self: center; }
.st-fb__dot { width: 10px; height: 10px; border-radius: var(--px-radius-full); background: var(--px-text-faint); flex: none; }
.st-fb--ok .st-fb__verdict { color: var(--px-success); }
.st-fb--ok .st-fb__dot { background: var(--px-success); }
.st-fb--no .st-fb__verdict { color: var(--px-danger); }
.st-fb--no .st-fb__dot { background: var(--px-danger); }
.st-fb__grade { display: inline-flex; align-items: center; gap: var(--px-space-1); font-size: var(--px-text-sm); font-weight: 400; color: var(--px-text-muted); }
.st-fb__grade b { font-weight: 600; color: var(--px-warning); }
.st-fb--ok .st-fb__grade b { color: var(--px-success); }
.st-fb--no .st-fb__grade b { color: var(--px-danger); }
.st-fb__why { grid-column: 1 / -1; font-size: var(--px-text-md); color: var(--px-text-secondary); line-height: var(--px-leading-base); }
.st-fb__why b, .st-fb__why strong { color: var(--px-text); font-weight: 600; }
.st-fb__why .px-markdown p { margin: 0; }
/* The actions under the verdict: small ghost buttons, each led by its icon. */
.st-fb__acts { display: flex; margin-top: calc(var(--px-space-2) * -1); flex-wrap: wrap; gap: var(--px-space-1) var(--px-space-3); align-items: center; }
.st-fb__acts .px-btn { height: var(--px-control-h-sm); padding: 0 var(--px-space-1); margin-left: calc(var(--px-space-1) * -1); color: var(--px-text-muted); font-weight: 500; }
.st-fb__acts .px-btn:hover:not(:disabled) { color: var(--px-text); background: none; }
/* The anchor quote with the warning-coloured left rule and the page link. */
.st-quote { grid-column: 1 / -1; display: flex; gap: var(--px-space-2); padding: var(--px-space-2) var(--px-space-3); border: 1px solid var(--px-border); border-left: 2px solid var(--px-warning); border-radius: var(--px-radius-md); background: var(--px-bg-elevated); font-size: var(--px-text-md); line-height: var(--px-leading-base); color: var(--px-text-secondary); }
.st-quote__text { flex: 1; min-width: 0; }
.st-quote__pg { font-size: var(--px-text-xs); color: var(--px-accent-text); white-space: nowrap; align-self: flex-start; min-height: var(--px-control-h-sm); cursor: pointer; background: none; border: 0; padding: 0; font-weight: 500; }
.st-quote__pg:hover { text-decoration: underline; }
/* Rubric points land one after another: 50 ms apart, --st-i set per row. */
.st-rub { grid-column: 1 / -1; display: grid; gap: var(--px-space-2); }
.st-rub__pt { display: flex; align-items: flex-start; gap: var(--px-space-2); font-size: var(--px-text-md); line-height: var(--px-leading-base); color: var(--px-text-secondary); opacity: 0; transform: translateX(-4px); animation: st-pt-in var(--px-dur-base) var(--px-ease-out) forwards; animation-delay: calc(var(--st-i, 0) * 50ms); }
@keyframes st-pt-in { to { opacity: 1; transform: none; } }
.st-rub__g { flex: none; width: 18px; height: 18px; border-radius: var(--px-radius-sm); display: inline-flex; align-items: center; justify-content: center; margin-top: 1px; }
.st-rub__g .svg-icon svg { width: 12px; height: 12px; }
.st-rub__pt--hit .st-rub__g { background: color-mix(in srgb, var(--px-success) 15%, transparent); color: var(--px-success); }
.st-rub__pt--partial .st-rub__g { background: var(--px-warning-soft); color: var(--px-warning); }
.st-rub__pt--miss .st-rub__g { background: var(--px-danger-soft); color: var(--px-danger); }
.st-rub__pt--miss { color: var(--px-text); }
.st-rub__req { font-size: var(--px-text-2xs); color: var(--px-text-faint); margin-left: var(--px-space-1); }
/* The full answer stays folded; the explanation streams into a block. */
.st-full { grid-column: 1 / -1; }
.st-full summary { font-size: var(--px-text-sm); color: var(--px-text-muted); cursor: pointer; list-style: none; display: inline-flex; align-items: center; gap: var(--px-space-1); min-height: var(--px-control-h-sm); }
.st-full summary::-webkit-details-marker { display: none; }
.st-full__text, .st-explain { margin: var(--px-space-2) 0 0; font-size: var(--px-text-md); line-height: var(--px-leading-base); color: var(--px-text-secondary); padding: var(--px-space-2) var(--px-space-3); border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-elevated); }
.st-explain { grid-column: 1 / -1; margin-top: 0; white-space: pre-wrap; }
.st-explain .px-markdown { white-space: normal; }
.st-explain--busy { color: var(--px-text-muted); }

/* ── Controls row ───────────────────────────────────────────────────────── */
/* The action row stays where it is from question to question: under the card's scrolling area, one measure wide. */
.st-foot { flex: none; display: flex; flex-direction: column; align-items: center; padding: var(--px-space-3) var(--px-space-6); border-top: 1px solid var(--px-divider); background: var(--px-bg); }
.st-ctl { display: flex; align-items: center; gap: var(--px-space-2); width: 100%; max-width: var(--st-measure); }
.st-ctl__where { font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-k { margin-left: var(--px-space-1); font-size: var(--px-text-xs); font-weight: 400; }
/* Editing a question: its wording and answer in two fields where the card was. */
.st-edit { display: grid; gap: var(--px-space-2); padding: var(--px-space-4); border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-elevated); }
.st-edit__lab { font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-edit__field { width: 100%; box-sizing: border-box; min-height: calc(var(--px-control-h-lg) * 2); max-height: var(--px-textarea-max-h); resize: vertical; field-sizing: content; padding: var(--px-space-2) var(--px-space-3); border: 1px solid var(--px-border-strong); border-radius: var(--px-radius-sm); background: var(--px-bg-inset); color: var(--px-text); font: inherit; font-size: var(--px-text-md); line-height: var(--px-leading-base); outline: none; }
.st-edit__field:focus { border-color: var(--px-accent); box-shadow: var(--px-ring-accent); }
.st-edit__hint { font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-edit__acts { display: flex; align-items: center; gap: var(--px-space-2); margin-top: var(--px-space-2); }

/* ── Setup sheet: scrim and sheet over the pane ─────────────────────────── */
.st-scrim { position: absolute; inset: 0; background: color-mix(in srgb, var(--px-bg) 55%, transparent); animation: st-fade var(--px-dur-base) var(--px-ease-out); }
@keyframes st-fade { from { opacity: 0; } to { opacity: 1; } }
.st-sheet { position: absolute; top: 50%; left: 50%; width: min(640px, calc(100% - var(--px-space-8))); container-type: inline-size; container-name: st-sheet; transform: translate(-50%, -50%); background: var(--px-bg-elevated); border: 1px solid var(--px-border); border-radius: var(--px-radius-lg); box-shadow: var(--px-shadow-lg), var(--px-edge-light); animation: st-rise var(--px-dur-slow) var(--px-ease-out); }
@keyframes st-rise { from { opacity: 0; transform: translate(-50%, -50%) translateY(10px) scale(.985); } to { opacity: 1; transform: translate(-50%, -50%); } }
.st-sheet__hd { display: flex; align-items: center; justify-content: space-between; gap: var(--px-space-3); padding: var(--px-space-4) var(--px-space-5) 0; }
.st-sheet__title { margin: 0; font-size: var(--px-text-md); font-weight: 600; }
.st-sheet__sub { font-size: var(--px-text-sm); color: var(--px-text-muted); margin-top: var(--px-space-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-sheet__bd { padding: var(--px-space-4) var(--px-space-5) var(--px-space-5); display: grid; gap: var(--px-space-4); }
.st-row { display: flex; align-items: center; gap: var(--px-space-3); flex-wrap: wrap; }
.st-row__lab { width: 64px; flex: none; font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-row__lab--inline { width: auto; margin-left: var(--px-space-3); }
/* Mode and Answer: one row that never wraps at the sheet's full width; two
   rows on the same label column when the sheet is narrower. */
.st-ma { display: flex; align-items: center; gap: var(--px-space-3); flex-wrap: nowrap; }
.st-ma__pair { display: flex; align-items: center; gap: var(--px-space-3); flex: none; }
@container st-sheet (max-width: 600px) {
  .st-ma { flex-direction: column; align-items: flex-start; gap: var(--px-space-4); }
  .st-ma .st-row__lab--inline { width: 64px; margin-left: 0; }
}
/* New Subject: label and field on one line, a hint under the field; the columns of his database in two columns. */
.st-subj__row { display: grid; grid-template-columns: 112px minmax(0, 1fr); align-items: center; column-gap: var(--px-space-3); row-gap: var(--px-space-1); }
.st-subj .st-row__lab { width: auto; }
.st-subj__cell { display: flex; align-items: flex-start; gap: var(--px-space-2); min-width: 0; }
.st-subj__cell > .px-btn { flex: none; }
.st-subj__cell > .ui-input-box, .st-subj__cell > .ui-select, .st-subj__pair > .ui-select { flex: 1; min-width: 0; }
/* A field of a sheet reached by the keys shows the app's ring as well as the kit's border colour, as Study's own fields do (.st-input): one line of
   colour is easy to miss among the New Plan sheet's twenty fields. The ring is there at once, not eased in, so the focus is seen where Tab put it. */
.st-sheet .ui-input-box-input { transition-property: border-color, background-color; }
.st-sheet .ui-input-box-input:focus-visible { box-shadow: var(--px-ring-accent); }
.st-subj__cell .ui-dropdown, .st-subj__pair .ui-dropdown { width: 100%; }
.st-subj__row > .st-subj__hint { grid-column: 2; }
.st-subj__hint { font-size: var(--px-text-xs); color: var(--px-text-muted); line-height: 1.4; }
.st-subj__map { padding: var(--px-space-3); display: grid; gap: var(--px-space-3); border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-inset); }
.st-subj__map[hidden] { display: none; }
.st-subj__maphd { display: grid; gap: var(--px-space-1); }
.st-subj__mapt { font-size: var(--px-text-sm); font-weight: 600; color: var(--px-text); }
.st-subj__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--px-space-2) var(--px-space-4); }
.st-subj__pair { display: grid; grid-template-columns: 100px minmax(0, 1fr); align-items: center; gap: var(--px-space-2); min-width: 0; }
.st-subj__problem { flex: 1; min-width: 0; font-size: var(--px-text-sm); color: var(--px-danger); }
@container st-sheet (max-width: 560px) {
  .st-subj__row { grid-template-columns: minmax(0, 1fr); }
  .st-subj__row > .st-subj__hint { grid-column: 1; }
  .st-subj__grid { grid-template-columns: minmax(0, 1fr); }
}
.st-sheet__count { font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-outline { border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-inset); overflow: hidden; max-height: 240px; overflow-y: auto; }
.st-outline__o { display: flex; align-items: center; gap: var(--px-space-2); min-height: var(--px-control-h); padding: 0 var(--px-space-3); font-size: var(--px-text-sm); color: var(--px-text-secondary); border-top: 1px solid var(--px-divider); cursor: pointer; }
.st-outline__o:first-child { border-top: 0; }
.st-outline__o:hover { background: var(--px-surface-hover); }
.st-outline__o--on { background: var(--px-surface-selected); color: var(--px-text); }
.st-outline__nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-outline__pp { width: 64px; text-align: right; color: var(--px-text-faint); font-size: var(--px-text-xs); font-variant-numeric: tabular-nums; }
/* Coverage bars: green share clean, accent share answered but not clean. */
.st-ocov { margin-left: auto; width: 56px; height: 3px; border-radius: var(--px-radius-full); background: var(--px-divider); overflow: hidden; flex: none; display: flex; }
.st-ocov i, .st-mini i { display: block; height: 100%; }
.st-cov-c { background: var(--px-success); }
.st-cov-w { background: var(--px-accent); }
.st-pages { display: flex; align-items: center; gap: var(--px-space-2); font-size: var(--px-text-sm); color: var(--px-text-muted); }
.st-input { height: var(--px-control-h); width: 72px; padding: 0 var(--px-space-2); border: 1px solid var(--px-border-strong); border-radius: var(--px-radius-sm); background: var(--px-bg-inset); color: var(--px-text); font: inherit; font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; outline: none; }
.st-input:focus { border-color: var(--px-accent); box-shadow: var(--px-ring-accent); }
.st-selection { padding: var(--px-space-2) var(--px-space-3); border: 1px solid var(--px-border); border-left: 2px solid var(--px-accent); border-radius: var(--px-radius-md); background: var(--px-bg-inset); font-size: var(--px-text-sm); color: var(--px-text-secondary); line-height: var(--px-leading-base); }
.st-sheet__ft { display: flex; align-items: center; justify-content: space-between; gap: var(--px-space-3); padding: var(--px-space-3) var(--px-space-5) var(--px-space-4); border-top: 1px solid var(--px-divider); }
.st-sheet__mdl { min-width: 0; max-width: 100%; color: var(--px-text-secondary); }
.st-sheet__mdl .px-btn__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.st-sheet__chev { display: inline-flex; flex: none; color: var(--px-text-muted); }
.st-sheet__acts { display: flex; gap: var(--px-space-2); flex: none; }

/* ── Generation screen ──────────────────────────────────────────────────── */
.st-gen { width: 560px; max-width: calc(100% - var(--px-space-8)); margin: calc(var(--px-space-8) + var(--px-space-6)) auto 0; }
.st-gen__t { font-size: var(--px-text-md); font-weight: 600; }
.st-gen__s { font-size: var(--px-text-sm); color: var(--px-text-muted); margin-top: var(--px-space-1); }
.st-gen__now { font-size: var(--px-text-sm); color: var(--px-text); margin-top: var(--px-space-2); min-height: 1.4em; }
.st-gen__bar { height: 4px; border-radius: var(--px-radius-full); background: var(--px-divider); overflow: hidden; margin: var(--px-space-4) 0 var(--px-space-4); }
.st-gen__bar .st-gen__fill { display: block; height: 100%; width: 0; background: var(--px-accent); border-radius: var(--px-radius-full); transition: width var(--px-dur-slow) var(--px-ease); }
.st-genline { display: flex; gap: var(--px-space-5); font-size: var(--px-text-base); color: var(--px-text-muted); font-variant-numeric: tabular-nums; }
.st-genline strong { color: var(--px-text); font-weight: 600; }
.st-checks { margin-top: var(--px-space-4); border: 1px solid var(--px-border); border-radius: var(--px-radius-md); overflow: hidden; }
.st-ck { display: flex; align-items: center; gap: var(--px-space-2); height: var(--px-control-h); padding: 0 var(--px-space-3); font-size: var(--px-text-sm); border-top: 1px solid var(--px-divider); color: var(--px-text-secondary); }
.st-ck:first-child { border-top: 0; }
.st-ck__d { width: 7px; height: 7px; border-radius: var(--px-radius-full); background: var(--px-success); flex: none; }
.st-ck__d--run { background: var(--px-accent); animation: st-pulse calc(var(--px-dur-slow) * 5) var(--px-ease) infinite; }
.st-ck__d--idle { background: var(--px-border-strong); }
.st-ck__n { margin-left: auto; color: var(--px-text-faint); font-variant-numeric: tabular-nums; }
@keyframes st-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
.st-gen__acts { display: flex; align-items: center; gap: var(--px-space-2); margin-top: var(--px-space-4); justify-content: flex-end; }
.st-gen__hint { margin-right: auto; font-size: var(--px-text-sm); color: var(--px-text-muted); }
/* The making, beside the questions: one line under the session toolbar. */
.st-making { display: flex; align-items: center; gap: var(--px-space-3); min-height: var(--px-control-h-lg); padding: var(--px-space-1) var(--px-space-4); border-bottom: 1px solid var(--px-divider); background: var(--px-bg); font-size: var(--px-text-sm); color: var(--px-text-muted); flex: none; }
.st-making[hidden], .st-making [hidden] { display: none; }
.st-making__now { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.st-making__n { color: var(--px-text); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-making__t { font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-making--failed .st-making__now { color: var(--px-text); white-space: normal; }
.st-ended { margin-top: var(--px-space-8); }
.st-ended .px-btn--ghost { margin-top: var(--px-space-2); }
.st-sheet__notice { padding: var(--px-space-3) var(--px-space-5); border-top: 1px solid var(--px-divider); }
.st-sheet__notice .px-btn--ghost { margin-top: var(--px-space-2); }

/* ── Results ────────────────────────────────────────────────────────────── */
.st-res { width: 100%; max-width: var(--st-measure); margin: 0 auto; animation: st-card-in var(--px-dur-slow) var(--px-ease-out); }
.st-res__top { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--px-space-4); padding: var(--px-space-6) 0 var(--px-space-5); border-bottom: 1px solid var(--px-divider); flex-wrap: wrap; }
/* The one hero number, derived from the top step of the ladder. */
.st-res__big { font-size: var(--px-text-xl); font-weight: 600; line-height: 1; letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
.st-res__big small { font-size: var(--px-text-lg); color: var(--px-text-muted); font-weight: 500; margin-left: var(--px-space-1); }
.st-res__under { font-size: var(--px-text-sm); color: var(--px-text-muted); margin-top: var(--px-space-2); }
.st-res__under b { color: var(--px-text); font-weight: 600; }
.st-res__acts { display: flex; gap: var(--px-space-2); flex-wrap: wrap; justify-content: flex-end; }
.st-res__acts .st-faint { margin-left: var(--px-space-1); }
.st-cov { display: flex; gap: var(--px-space-1); height: 6px; margin: var(--px-space-5) 0 var(--px-space-2); }
.st-cov i { flex: 1; border-radius: var(--px-radius-xs); background: var(--px-surface-active); }
.st-cov i.c { background: var(--px-success); }
.st-cov i.w { background: var(--px-danger); }
.st-cov i.n { background: var(--px-surface-active); }
.st-cov i.c.just { animation: st-fill var(--px-dur-base) var(--px-ease-out) both; animation-delay: calc(var(--st-i, 0) * 24ms); }
@keyframes st-fill { from { transform: scaleX(.2); opacity: .4; } to { transform: none; opacity: 1; } }
.st-covl { display: flex; justify-content: space-between; font-size: var(--px-text-xs); color: var(--px-text-muted); }
.st-covl b { color: var(--px-text); font-weight: 600; }
.st-missed { margin-top: var(--px-space-5); }
.st-missed .px-section-label { padding-top: 0; }
.st-mrow { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: var(--px-space-3); padding: var(--px-space-2) 0; border-top: 1px solid var(--px-divider); font-size: var(--px-text-base); }
.st-mrow:first-of-type { border-top: 0; }
.st-mrow__c { font-weight: 500; min-width: 0; }
.st-mrow__c small { display: block; font-size: var(--px-text-sm); color: var(--px-text-muted); margin-top: var(--px-space-1); font-weight: 400; }
.st-mrow__pg { font-size: var(--px-text-xs); color: var(--px-accent-text); white-space: nowrap; background: none; border: 0; padding: 0; cursor: pointer; font-weight: 500; }
.st-mrow__pg:hover { text-decoration: underline; }
.st-mrow__st { display: inline-flex; align-items: center; gap: var(--px-space-1); font-size: var(--px-text-xs); color: var(--px-text-muted); white-space: nowrap; }
.st-mrow__st i { width: 6px; height: 6px; border-radius: var(--px-radius-full); background: var(--px-danger); }
.st-mrow__st--w i { background: var(--px-warning); }
.st-res__ft { display: flex; align-items: center; justify-content: space-between; gap: var(--px-space-3); margin-top: var(--px-space-5); padding-top: var(--px-space-4); border-top: 1px solid var(--px-divider); }
.st-res__lhs { font-size: var(--px-text-sm); color: var(--px-text-muted); }

/* ── Review ─────────────────────────────────────────────────────────────── */
.st-review { width: 100%; max-width: var(--st-measure); margin: 0 auto; display: grid; gap: var(--px-space-3); animation: st-card-in var(--px-dur-base) var(--px-ease-out); }
.st-review__item { padding: var(--px-space-3) 0 var(--px-space-4); border-top: 1px solid var(--px-divider); display: grid; gap: var(--px-space-2); }
.st-review__item:first-child { border-top: 0; }
.st-review__stem { font-size: var(--px-text-md); font-weight: 600; color: var(--px-text); line-height: var(--px-leading-tight); }
.st-review__stem .px-markdown p { margin: 0; }
.st-review__ans { font-size: var(--px-text-base); color: var(--px-text-secondary); line-height: var(--px-leading-base); }
.st-review__ans .px-markdown { display: inline; }
.st-review__ans .px-markdown p { display: inline; margin: 0; }
.st-review__lab { font-size: var(--px-text-xs); color: var(--px-text-faint); margin-right: var(--px-space-1); }
.st-review__ans--ok { color: var(--px-success); }
.st-review__ans--no { color: var(--px-danger); }
.st-review__ans--skip { color: var(--px-text-muted); }
.st-review .st-quote { max-width: none; }

.st-review__v { display: flex; align-items: center; gap: var(--px-space-2); font-size: var(--px-text-sm); font-weight: 600; color: var(--px-text-muted); }
.st-review__v .st-fb__grade { font-weight: 400; }
.st-review__v--ok { color: var(--px-success); }
.st-review__v--no { color: var(--px-danger); }
.st-review .st-rub { margin-top: 0; }
.st-marking { font-size: var(--px-text-sm); color: var(--px-text-muted); margin-top: var(--px-space-4); }

/* ── Learn ──────────────────────────────────────────────────────────────── */
.st-learn { width: 100%; max-width: var(--st-measure); margin: 0 auto; padding-top: var(--px-space-2); animation: st-card-in var(--px-dur-base) var(--px-ease-out); }
.st-learn__h { font-size: var(--px-text-xl); font-weight: 600; line-height: var(--px-leading-tight); margin: var(--px-space-2) 0 var(--px-space-1); }
.st-learn__sub { font-size: var(--px-text-sm); color: var(--px-text-muted); margin-bottom: var(--px-space-5); }
.st-learn__pt { display: grid; grid-template-columns: 1fr auto; gap: var(--px-space-4); padding: var(--px-space-3) 0; border-top: 1px solid var(--px-divider); font-size: var(--px-text-md); line-height: var(--px-leading-base); color: var(--px-text-secondary); }
.st-learn__pt b { color: var(--px-text); font-weight: 600; }
.st-learn__pt:hover { color: var(--px-text); }
.st-learn__pg { font-size: var(--px-text-xs); color: var(--px-accent-text); white-space: nowrap; align-self: start; margin-top: var(--px-space-1); cursor: pointer; background: none; border: 0; padding: 0; font-weight: 500; }
.st-learn__pg:hover { text-decoration: underline; }
.st-learn__ft { display: flex; justify-content: space-between; align-items: center; gap: var(--px-space-3); margin-top: var(--px-space-4); padding-top: var(--px-space-4); border-top: 1px solid var(--px-divider); font-size: var(--px-text-sm); color: var(--px-text-muted); }

/* ── Sidebar ────────────────────────────────────────────────────────────── */
.st-sb { display: flex; flex-direction: column; height: 100%; min-width: 0; font-size: var(--px-text-sm); }
.st-sb__btn--on { color: var(--px-accent-text); background: var(--px-accent-faint); }
.st-sb__body { flex: 1; min-height: 0; overflow-y: auto; padding-bottom: var(--px-space-3); }
.st-sb__sec { padding: var(--px-space-1) 0 var(--px-space-2); }
.st-sb__secl { display: flex; align-items: center; gap: var(--px-space-1); min-height: var(--px-control-h); padding: 0 var(--px-space-2) 0 var(--px-sidebar-inset); }
.st-sb__secl .px-section-label + .st-sp { min-width: var(--px-space-2); }
.st-sb__secl .px-section-label { display: inline-flex; align-items: center; gap: var(--px-space-1); min-width: 0; }
.st-sb__secl--fold .px-section-label { cursor: pointer; color: var(--px-text-faint); }
.st-sb__secl--fold .px-section-label:hover { color: var(--px-text-secondary); }
.st-sb__secl--fold .px-section-label:focus-visible { outline: var(--px-focus-width) solid var(--px-accent); outline-offset: 2px; border-radius: var(--px-radius-sm); color: var(--px-text-secondary); }
.st-sb__n { color: var(--px-text-faint); font-weight: 500; margin-left: var(--px-space-1); font-size: var(--px-text-xs); font-variant-numeric: tabular-nums; }
.st-sb__it { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; align-items: center; gap: var(--px-space-2); height: var(--px-control-h); padding: 0 var(--px-sidebar-inset); color: var(--px-text-secondary); white-space: nowrap; cursor: pointer; transition: background var(--px-dur-fast) var(--px-ease), color var(--px-dur-fast) var(--px-ease); }
.st-sb__it:hover { background: var(--px-surface-hover); color: var(--px-text); }
/* Where he is (the one shared mark, px-current, 68-places.js): the column's own colours and hover do not hide it. */
.st-sb .px-current[aria-current], .st-sb .px-current[aria-current]:hover { background: var(--px-surface-selected); color: var(--px-text); }
.st-sb__it .svg-icon { color: var(--px-text-muted); display: inline-flex; }
.st-sb__nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.st-mini { width: 48px; height: 3px; border-radius: var(--px-radius-full); background: var(--px-surface-active); overflow: hidden; display: flex; }
.st-sb__r { font-size: var(--px-text-xs); color: var(--px-text-faint); font-variant-numeric: tabular-nums; }
.st-sb__r--weak { color: var(--px-danger); }
.st-sb__it--sub { padding-left: var(--px-space-8); grid-template-columns: minmax(0, 1fr) auto; }
/* Select mode: a check well replaces the icon; chosen rows tint. */
.st-sb__ck { width: 15px; height: 15px; border-radius: var(--px-radius-sm); border: 1px solid var(--px-border-strong); background: var(--px-bg-inset); display: inline-flex; align-items: center; justify-content: center; color: transparent; }
.st-sb__ck .svg-icon svg { width: 11px; height: 11px; }
.st-sb__ck--on { background: var(--px-accent); border-color: var(--px-accent); color: var(--px-text-on-accent); }
.st-sb__it--picked { background: var(--px-accent-faint); color: var(--px-text); }
.st-sb__bar { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: var(--px-space-2); margin: var(--px-space-1) var(--px-sidebar-inset) var(--px-space-2); padding: var(--px-space-2) var(--px-space-3); white-space: nowrap; border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-elevated); font-size: var(--px-text-sm); color: var(--px-text-secondary); animation: st-card-in var(--px-dur-base) var(--px-ease-out); }
.st-sb__bar b { color: var(--px-text); font-weight: 600; }
.st-sb__bar small { display: block; font-size: var(--px-text-xs); color: var(--px-text-muted); margin-top: 1px; }
.st-sb__live { width: 6px; height: 6px; border-radius: var(--px-radius-full); background: var(--px-accent); animation: st-pulse calc(var(--px-dur-slow) * 6) var(--px-ease) infinite; justify-self: center; }
/* Review rows (Weak Spots, Marked): kit buttons laid out as the rows around them. */
.st-sb__sec--review .st-sb__nav, .st-sb__sec--subjects .st-sb__nav { display: flex; width: 100%; justify-content: flex-start; gap: var(--px-space-2); height: var(--px-control-h); padding: 0 var(--px-sidebar-inset); border-radius: 0; color: var(--px-text-secondary); font-weight: 400; }
.st-sb__nav .px-btn__label { flex: 1; min-width: 0; text-align: left; overflow: hidden; text-overflow: ellipsis; }
/* A subject: its name studies all of it, More Actions beside it; a unit is a row under it, its mark filling as it is answered. */
.st-sb__subj { display: flex; align-items: center; padding-right: var(--px-space-2); }
.st-sb__subj .st-sb__nav { flex: 1; min-width: 0; width: auto; padding-right: var(--px-space-1); color: var(--px-text); font-weight: 500; }
.st-sb__sec--subjects .st-sb__nav .svg-icon { color: var(--px-text-muted); flex: none; }
/* A unit is set in under its subject, by less on a sidebar too narrow to spare it (the bar's left edge follows: it starts under the name). */
.st-sb__sec--subjects .st-sb__nav--unit { padding-left: min(var(--px-space-8), 15%); }
.st-sb__sec--subjects .st-sb__nav--unit .svg-icon { color: var(--px-text-faint); }
.st-sb__sec--subjects .st-sb__nav--done .svg-icon { color: var(--px-success); }
.st-sb__sec--subjects .st-sb__nav:hover { background: var(--px-surface-hover); color: var(--px-text); }
.st-sb__nav .st-sb__r { flex: none; font-weight: 400; }
/* A name is never squeezed to a letter by its count: on a sidebar too narrow for both (or zoomed), the count goes under the name, at the end of the row. */
.st-sb__sec--subjects .st-sb__subj .st-sb__nav, .st-sb__sec--subjects .st-sb__nav--unit { flex-wrap: wrap; align-content: center; row-gap: 0; height: auto; min-height: var(--px-control-h); padding-block: var(--px-space-1); }
.st-sb__sec--subjects .st-sb__nav .px-btn__label { flex: 1 1 min(7ch, calc(100% - 16px - var(--px-space-2))); }
.st-sb__sec--subjects .st-sb__nav .st-sb__r { margin-left: auto; }
.st-sb__none--unit { padding-left: min(var(--px-space-8), 15%); }
/* A unit with a bar is two lines: its name has the whole first line, whatever the sidebar's width; under it the thin bar (the
   kit's stacked bar) runs from the name's edge to the "N of M" at the end of its line (--st-count-w is the count's width,
   50-sidebar.js). Bar and count lie over the foot of the button, which stays the whole row to press. On a sidebar so narrow
   (or zoomed) that under 24px is left between the two, the bar is not drawn: a sliver says nothing, the count says it. */
.st-sb__unit { position: relative; container-type: inline-size; }
.st-sb__sec--subjects .st-sb__unit--bar .st-sb__nav--unit { position: relative; flex-wrap: nowrap; height: calc(var(--px-control-h) + var(--px-space-3)); padding-block: 0 var(--px-space-4); }
.st-sb__sec--subjects .st-sb__unit--bar .st-sb__nav--unit .st-sb__r { position: absolute; right: var(--px-sidebar-inset); bottom: var(--px-space-1); line-height: 1; }
.st-sb__unit > .px-stacked-bar { position: absolute; bottom: var(--px-space-2); left: calc(min(var(--px-space-8), 15%) + 16px + var(--px-space-2)); right: calc(var(--px-sidebar-inset) + var(--st-count-w, 8ch) + var(--px-space-2)); font-size: var(--px-text-xs); font-variant-numeric: tabular-nums; overflow: hidden; pointer-events: none; }
@container (max-width: 136px) { .st-sb__unit > .px-stacked-bar { display: none; } }
/* A unit's own More Actions sits at the end of its first line, in a slot of its own so it never covers the count. Shown while
   the row is hovered, holds the focus, or is used by touch. */
.st-sb__sec--subjects .st-sb__unit { display: flex; align-items: flex-start; padding-right: var(--px-space-2); }
.st-sb__sec--subjects .st-sb__unit > .st-sb__nav--unit { flex: 1; min-width: 0; width: auto; padding-right: var(--px-space-1); }
.st-sb__unitmore { flex: none; margin-top: calc((var(--px-control-h) - var(--px-control-h-sm)) / 2); opacity: 0; }
.st-sb__unit--bar > .st-sb__unitmore { margin-top: 0; }
.st-sb__unit:hover > .st-sb__unitmore, .st-sb__unit:focus-within > .st-sb__unitmore, [data-input-modality="touch"] .st-sb__unit > .st-sb__unitmore { opacity: 1; }
.st-sb__sec--subjects .st-sb__unit--bar .st-sb__nav--unit .st-sb__r { right: var(--px-space-1); }
.st-sb__sec--subjects .st-sb__unit > .px-stacked-bar { right: calc(var(--px-space-2) + var(--px-control-h-sm) + var(--px-space-1) + var(--st-count-w, 8ch) + var(--px-space-2)); }
.st-sb .px-empty .px-btn--ghost { margin-top: var(--px-space-2); }
.st-sb .px-empty { padding: var(--px-space-6) var(--px-sidebar-inset); }
.st-sb__none { padding: var(--px-space-1) var(--px-sidebar-inset); font-size: var(--px-text-xs); color: var(--px-text-muted); }

/* ── Progress (63-progress-view.js): totals, a row per unit, a bar per kind ── */
/* The bars are the kit's (.px-stacked-bar); these rules only lay them out. One grid template for the head and
   every row, so every bar of a kind has the same length and the counts stand in one column. */
.st-prog { flex: 1; min-height: 0; overflow: auto; background: var(--px-bg); }
.st-prog__in { max-width: 68rem; margin: 0 auto; }
.st-prog__body { display: flex; flex-direction: column; gap: var(--px-space-4); padding: 0 var(--px-space-6) var(--px-space-8); }
.st-prog__top:empty, .st-prog__under:empty, .st-prog__bar[hidden] { display: none; }
.st-prog__top { display: flex; flex-direction: column; gap: var(--px-space-3); }
.st-prog__totals { display: flex; flex-direction: column; gap: var(--px-space-3); padding: var(--px-space-4) var(--px-space-5); border: 1px solid var(--px-border); border-radius: var(--px-radius-lg); background: var(--px-bg-elevated); }
.st-prog__cell { display: flex; align-items: center; gap: var(--px-space-3); min-width: 0; }
.st-prog__cell .px-stacked-bar { flex: 1; }
.st-prog__kind { flex: none; width: 6rem; color: var(--px-text-secondary); font-size: var(--px-text-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-prog__n { flex: none; min-width: 7ch; text-align: right; color: var(--px-text-muted); font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; white-space: nowrap; }
.st-prog__totals .st-prog__kind { color: var(--px-text); font-weight: 600; }
.st-prog__totals .st-prog__n { min-width: 9ch; }
.st-prog__totals .px-stacked-bar { height: 14px; }
/* The totals lie on a card: the bars' textures are cut in its colour. Under each bar, its numbers in the kind's own words. */
.st-prog__totals { --px-bar-cut: var(--px-bg-elevated); }
.st-prog__totals .st-prog__cell { flex-wrap: wrap; row-gap: var(--px-space-1); }
.st-prog__words { flex: 0 0 100%; box-sizing: border-box; padding-left: calc(6rem + var(--px-space-3)); color: var(--px-text-muted); font-size: var(--px-text-xs); font-variant-numeric: tabular-nums; line-height: 1.4; }
.st-prog__legend { display: flex; flex-wrap: wrap; gap: var(--px-space-4); padding: 0 var(--px-space-5); color: var(--px-text-muted); font-size: var(--px-text-xs); }
.st-prog__time { display: flex; flex-direction: column; gap: var(--px-space-2); }
.st-prog__timehd { display: flex; align-items: center; gap: var(--px-space-2); }
.st-prog__timetable { border-collapse: collapse; width: 100%; max-width: 32rem; font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; }
.st-prog__timetable th, .st-prog__timetable td { padding: var(--px-space-1) var(--px-space-3) var(--px-space-1) 0; text-align: left; border-bottom: 1px solid var(--px-divider); }
.st-prog__timetable thead th { color: var(--px-text-secondary); font-weight: 500; }
.st-prog__timetable tbody th { color: var(--px-text); font-weight: 500; }
.st-prog__timetable td { color: var(--px-text); }
.st-prog__timesum th, .st-prog__timesum td { font-weight: 600; border-bottom: none; }
.st-prog__timenone, .st-prog__timenote { color: var(--px-text-secondary); font-size: var(--px-text-xs); line-height: 1.4; }
.st-prog__time:empty { display: none; }
.st-prog__key { display: inline-flex; align-items: center; gap: var(--px-space-2); }
.st-prog__bar { display: flex; align-items: center; gap: var(--px-space-2); margin-top: var(--px-space-2); }
.st-prog__bar .px-section-label { padding: 0; }
.st-prog__list { display: flex; flex-direction: column; }
.st-prog__row { display: grid; grid-template-columns: minmax(7rem, 12rem) repeat(var(--st-prog-kinds, 1), minmax(0, 1fr)); align-items: center; column-gap: var(--px-space-6); min-height: 36px; padding: 0 var(--px-space-2); border-top: 1px solid var(--px-divider); }
.st-prog__row--head { min-height: 28px; border-top: 0; color: var(--px-text-muted); font-size: var(--px-text-xs); }
.st-prog__row--head > span:first-child { padding-left: var(--px-space-2); }
.st-prog__row .st-prog__kind { display: none; }
.st-prog__name { justify-content: flex-start; min-width: 0; max-width: 100%; justify-self: start; color: var(--px-text); font-weight: 500; }
.st-prog__name .px-btn__label { overflow: hidden; text-overflow: ellipsis; }
.st-prog__name .svg-icon { color: var(--px-text-faint); flex: none; }
.st-prog__name--done .svg-icon { color: var(--px-success); }
.st-prog__under { display: flex; flex-direction: column; gap: var(--px-space-2); padding: var(--px-space-3) var(--px-space-2) 0; border-top: 1px solid var(--px-divider); color: var(--px-text-muted); font-size: var(--px-text-sm); line-height: 1.5; }
.st-prog__hint { display: flex; align-items: center; flex-wrap: wrap; gap: var(--px-space-2); color: var(--px-text-faint); font-size: var(--px-text-xs); }
.st-prog .px-empty { padding-top: var(--px-space-8); }

/* ── A unit's tab (67-unit-view.js): the header, then its groups as quiet lists. Each group's name with its count, its
   actions at the end of that line; under it one line per item (its icon, its title, where it lives, faint) whose press
   opens it, and its Remove; or the kinds' bars with their counts in words. ── */
.st-unit { flex: 1; min-height: 0; overflow: auto; background: var(--px-bg); }
.st-place { flex: 1; min-height: 0; overflow: auto; background: var(--px-bg); }
.st-place__in { max-width: 52rem; margin: 0 auto; }
.st-place__line { padding: var(--px-space-1) var(--px-space-2); min-height: var(--px-control-h); }
.st-place__line:hover { background: transparent; }
.st-place__text { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--px-text); }
.st-unit__in { max-width: 52rem; margin: 0 auto; }
.st-unit__body { display: flex; flex-direction: column; gap: var(--px-space-6); padding: 0 var(--px-space-6) var(--px-space-8); }
.st-unit__tools { display: contents; }
.st-unit__sec { display: flex; flex-direction: column; gap: var(--px-space-2); min-width: 0; }
.st-unit__hd { display: flex; align-items: center; flex-wrap: wrap; gap: var(--px-space-1) var(--px-space-2); min-height: var(--px-control-h); border-bottom: 1px solid var(--px-divider); padding-bottom: var(--px-space-1); }
.st-unit__name { flex: 1; min-width: 0; margin: 0; font-size: var(--px-text-sm); font-weight: 600; color: var(--px-text-secondary); }
.st-unit__n { margin-left: var(--px-space-1); font-weight: 400; color: var(--px-text-muted); font-variant-numeric: tabular-nums; }
.st-unit__acts { display: flex; align-items: center; flex-wrap: wrap; gap: var(--px-space-1); }
.st-unit__none { color: var(--px-text-muted); font-size: var(--px-text-sm); line-height: 1.5; padding: var(--px-space-1) 0; }
.st-unit__list { display: flex; flex-direction: column; }
.st-unit__item { display: flex; align-items: center; gap: var(--px-space-1); min-width: 0; border-radius: var(--px-radius-sm); }
.st-unit__item:hover { background: var(--px-surface-hover); }
.st-unit__open { flex: 1; min-width: 0; justify-content: flex-start; height: auto; min-height: var(--px-control-h); color: var(--px-text); font-weight: 400; }
.st-unit__open:hover { background: transparent; }
.st-unit__open .svg-icon { flex: none; color: var(--px-text-muted); }
.st-unit__open .px-btn__label { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; text-align: left; }
.st-unit__where { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--px-text-muted); font-size: var(--px-text-sm); }
.st-unit__where--gone { color: var(--px-text-secondary); font-style: italic; }
.st-unit__item--gone .st-unit__open .px-btn__label { color: var(--px-text-secondary); text-decoration: line-through; text-decoration-color: var(--px-text-muted); }
.st-unit__rm { flex: none; color: var(--px-text-muted); opacity: 0; }
.st-unit__item:hover > .st-unit__rm, .st-unit__item:focus-within > .st-unit__rm, [data-input-modality="touch"] .st-unit__item > .st-unit__rm, .st-unit__item--gone > .st-unit__rm { opacity: 1; }
.st-unit__bar { display: flex; align-items: center; min-width: 0; padding-top: var(--px-space-1); }
.st-unit__bar .px-stacked-bar { flex: 1; }
.st-unit__words { color: var(--px-text-muted); font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; line-height: 1.5; }
/* A tab too narrow for its columns (the more kinds, the sooner; 63-progress-view.js measures it): a unit's kinds
   stack under its name, each bar named in words where the column heads were, so a bar always has room for its parts and its count. */
.st-prog__list--stacked .st-prog__row--head { display: none; }
/* The bars are a finger's height apart (WCAG 2.5.8): each part's press area is 24px tall or more and none lies over the next bar's. */
.st-prog__list--stacked .st-prog__row { grid-template-columns: minmax(0, 1fr); row-gap: var(--px-space-3); padding: var(--px-space-3) var(--px-space-2); }
.st-prog__list--stacked .st-prog__cell { min-height: var(--px-space-4); }
.st-prog__list--stacked .st-prog__row .st-prog__kind { display: block; padding-left: var(--px-space-2); }
.st-prog__list--stacked .st-prog__cell--none { display: none; }

/* ── A plan's tab (66-plan-view.js): the header and the four Open buttons, the three plans as cards, hours per day and
   the phases side by side (one over the other when narrow), the rules that disagree, then every day as a table grouped
   by week. The ordinary study day is quiet; Rest is italic, a Holiday and a Catch-up day carry a filled word, and the
   rest days' and holidays' rows sit on the inset ground, so each Type is told apart by more than its colour. ── */
.st-plan { flex: 1; min-height: 0; overflow: auto; background: var(--px-bg); }
.st-plan__in { max-width: 72rem; margin: 0 auto; container-type: inline-size; container-name: st-plan; }
.st-plan__opens { display: flex; flex-wrap: wrap; gap: var(--px-space-1); padding: 0 var(--px-space-6) var(--px-space-2); }
.st-plan__applies { padding: 0 var(--px-space-6) var(--px-space-4); color: var(--px-text-secondary); font-size: var(--px-text-sm); line-height: 1.5; }
.st-plan__body { display: flex; flex-direction: column; gap: var(--px-space-6); padding: 0 var(--px-space-6) var(--px-space-8); }
.st-plan__sec { display: flex; flex-direction: column; gap: var(--px-space-2); min-width: 0; }
.st-plan__h { margin: 0; padding-bottom: var(--px-space-1); border-bottom: 1px solid var(--px-divider); font-size: var(--px-text-sm); font-weight: 600; color: var(--px-text-secondary); }
.st-plan__goal, .st-plan__note, .st-plan__wait { color: var(--px-text-muted); font-size: var(--px-text-sm); line-height: 1.5; }
.st-plan__words { display: flex; flex-direction: column; gap: 2px; color: var(--px-text-secondary); font-size: var(--px-text-sm); line-height: 1.5; }
.st-plan__wait { padding: var(--px-space-6) 0; }
.st-plan__plans .ui-segmented-control--cards { margin-top: var(--px-space-1); }
.st-plan__pair { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: var(--px-space-6); align-items: start; }
@container st-plan (max-width: 640px) { .st-plan__pair { grid-template-columns: minmax(0, 1fr); } }
.st-plan__bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--px-space-1); }
.st-plan__barrow { display: grid; grid-template-columns: 5ch minmax(0, 1fr) 8ch; align-items: center; gap: var(--px-space-2); font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; }
.st-plan__barh { color: var(--px-text); text-align: right; }
.st-plan__bard { color: var(--px-text-secondary); }
.st-plan__track { display: block; height: 6px; border-radius: var(--px-radius-full); background: var(--px-surface-active); overflow: hidden; }
.st-plan__fill { display: block; height: 100%; border-radius: var(--px-radius-full); background: var(--px-accent); }
.st-plan__head { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--px-space-4); }
.st-plan__head > .px-page-header { flex: 1 1 auto; min-width: 0; }
.st-plan__left { flex: none; padding: 0 var(--px-space-6) var(--px-space-4) 0; color: var(--px-text-secondary); font-size: var(--px-text-md); white-space: nowrap; }
.st-plan__leftn { font-family: var(--px-font-display); font-size: var(--px-text-3xl); font-weight: 500; line-height: 1; letter-spacing: -0.01em; color: var(--px-text); font-variant-numeric: lining-nums; }
.st-plan__strip { display: grid; gap: var(--px-space-1); margin-top: var(--px-space-2); }
.st-plan__sphase.px-btn { display: flex; align-items: baseline; justify-content: flex-start; gap: var(--px-space-2); height: var(--px-control-h-lg); line-height: calc(var(--px-control-h-lg) - 2px); min-width: 0; padding: 0 var(--px-space-2); border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-elevated); color: var(--px-text); font-weight: 600; text-align: left; overflow: hidden; white-space: nowrap; }
.st-plan__sphase.px-btn { align-items: center; }
.st-plan__sphase.px-btn > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.st-plan__sphase.px-btn > .svg-icon { flex: none; overflow: visible; }
.st-plan__sphase.px-btn > .st-plan__sfacts { flex: 1 1 0; }
.st-plan__sfacts { font-family: var(--px-font-mono); font-size: var(--px-text-xs); font-weight: 400; color: var(--px-text-muted); }
.st-plan__sphase--now.px-btn { background: var(--px-accent-soft); border-color: transparent; }
.st-plan__sphase--short.px-btn { border-color: var(--px-danger); }
.st-plan__sphase--short .st-plan__sfacts { color: var(--px-danger); }
.st-plan__phase:focus-visible { outline: 2px solid var(--px-accent); outline-offset: 2px; border-radius: var(--px-radius-sm); }
.st-plan__plist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.st-plan__phase { display: flex; flex-direction: column; gap: 2px; padding: var(--px-space-2) 0; border-top: 1px solid var(--px-divider); }
.st-plan__phase:first-child { border-top: 0; padding-top: 0; }
.st-plan__pline { display: flex; align-items: baseline; flex-wrap: wrap; gap: var(--px-space-2); min-width: 0; }
.st-plan__pname { color: var(--px-text); font-weight: 500; min-width: 0; overflow-wrap: anywhere; }
.st-plan__kind { color: var(--px-text-muted); font-size: var(--px-text-xs); }
.st-plan__pfacts { color: var(--px-text-secondary); font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; }
.st-plan__fit { display: flex; align-items: center; flex-wrap: wrap; gap: var(--px-space-2) var(--px-space-3); font-size: var(--px-text-sm); }
.st-plan__needs { color: var(--px-danger); font-weight: 500; }
.st-plan__fits { color: var(--px-text-secondary); }
.st-plan__fitall { display: inline-flex; align-items: center; gap: var(--px-space-2); color: var(--px-text-muted); font-size: var(--px-text-xs); }
.st-plan__all { display: flex; flex-direction: column; gap: 2px; color: var(--px-text-secondary); font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; }
.st-plan__badlist { margin: 0; padding-left: var(--px-space-5); display: flex; flex-direction: column; gap: var(--px-space-1); color: var(--px-text); font-size: var(--px-text-sm); line-height: 1.5; }
.st-plan__bad .st-plan__h { color: var(--px-danger); }
.st-plan__scroll { overflow-x: auto; min-width: 0; border-radius: var(--px-radius-sm); }
.st-plan__scroll:focus-visible { outline: var(--px-focus-width) solid var(--px-accent); outline-offset: 2px; }
.st-plan__table { width: 100%; border-collapse: collapse; font-size: var(--px-text-sm); font-variant-numeric: tabular-nums; }
.st-plan__cap { caption-side: top; text-align: left; padding-bottom: var(--px-space-2); color: var(--px-text-muted); font-size: var(--px-text-xs); }
.st-plan__table th, .st-plan__table td { padding: 3px var(--px-space-2); text-align: left; white-space: nowrap; border-bottom: 1px solid var(--px-divider); }
.st-plan__table thead th { color: var(--px-text-muted); font-size: var(--px-text-xs); font-weight: 500; }
.st-plan__table .st-plan__n { text-align: right; }
.st-plan__wkrow th { padding-top: var(--px-space-3); color: var(--px-text-secondary); font-size: var(--px-text-xs); font-weight: 600; background: var(--px-bg); }
.st-plan__date { font-weight: 400; color: var(--px-text); }
.st-plan__date > span + span { margin-left: var(--px-space-2); }
.st-plan__tag { display: inline-block; padding: 0 var(--px-space-1); border: 1px solid var(--px-border); border-radius: var(--px-radius-xs); color: var(--px-text-secondary); font-size: var(--px-text-2xs); line-height: 1.5; }
.st-plan__tag--today { border-color: var(--px-accent); color: var(--px-accent-text); }
.st-plan__pcell { color: var(--px-text-secondary); max-width: 16rem; overflow: hidden; text-overflow: ellipsis; }
.st-plan__total { color: var(--px-text); font-weight: 600; }
.st-plan__done, .st-plan__run { color: var(--px-text-secondary); }
.st-plan__type { display: inline-block; padding: 0 var(--px-space-1); border-radius: var(--px-radius-xs); color: var(--px-text-secondary); }
.st-plan__type--rest { font-style: italic; }
.st-plan__type--catchup { background: var(--px-accent-soft); color: var(--px-accent-text); font-weight: 600; }
.st-plan__type--holiday { background: var(--px-warning-soft); color: var(--px-text); font-weight: 600; }
.st-plan__day--rest, .st-plan__day--holiday { background: var(--px-bg-inset); }
.st-plan__day--today > th:first-child { box-shadow: inset 3px 0 0 var(--px-accent); }
.st-plan__day:hover { background: var(--px-surface-hover); }
.st-plan__outside .st-plan__table { max-width: 40rem; }
.st-plan .px-empty { padding-top: var(--px-space-8); }

/* ── The New Plan sheet (64-plan-sheet.js): the Name, the dates and the goal as the New Subject sheet's rows; the usual
   week as a grid, a column per weekday, the personal hours over the work hours; then Floor's and Stretch's spread. ── */
.st-psheet { width: min(680px, calc(100% - var(--px-space-8))); max-height: calc(100% - var(--px-space-8)); display: flex; flex-direction: column; }
.st-psheet .st-sheet__bd { overflow: auto; min-height: 0; }
.st-psheet__week { display: flex; flex-direction: column; gap: var(--px-space-2); padding: var(--px-space-3); border: 1px solid var(--px-border); border-radius: var(--px-radius-md); background: var(--px-bg-inset); }
.st-psheet__weekhd { font-size: var(--px-text-sm); font-weight: 600; color: var(--px-text); }
.st-psheet__grid { display: grid; grid-template-columns: 5rem repeat(7, minmax(0, 1fr)); align-items: center; gap: var(--px-space-1) var(--px-space-1); }
.st-psheet__day { text-align: center; color: var(--px-text-muted); font-size: var(--px-text-xs); }
.st-psheet__acct { color: var(--px-text-secondary); font-size: var(--px-text-sm); }
.st-psheet__h .ui-input-box { width: 100%; }
.st-psheet__h input { text-align: center; font-variant-numeric: tabular-nums; }
.st-psheet__spread { display: flex; flex-wrap: wrap; gap: var(--px-space-2) var(--px-space-5); }
.st-psheet__pair { display: grid; grid-template-columns: auto 4.5rem auto; align-items: center; gap: var(--px-space-2); }
.st-psheet__pair .st-row__lab { width: auto; }
.st-psheet__pair input { text-align: center; font-variant-numeric: tabular-nums; }
.st-psheet__words { display: flex; flex-direction: column; gap: 2px; color: var(--px-text-secondary); font-size: var(--px-text-sm); line-height: 1.5; }
.st-psheet__sums { color: var(--px-text-secondary); font-size: var(--px-text-sm); line-height: 1.5; font-variant-numeric: tabular-nums; }
@container st-sheet (max-width: 520px) { .st-psheet__grid { grid-template-columns: 3.5rem repeat(7, minmax(0, 1fr)); } }

/* ── The plan's row in the sidebar, under its subject, over its units ───── */
/* In a narrow sidebar the days left go under the name rather than squeeze it out. */
.st-sb__sec--subjects .st-sb__nav--plan { flex-wrap: wrap; align-content: center; row-gap: 0; height: auto; min-height: var(--px-control-h); padding-block: var(--px-space-1); padding-left: min(var(--px-space-8), 15%); }
.st-sb__sec--subjects .st-sb__nav--plan .svg-icon { color: var(--px-accent-text); }

/* ── Dashboard widget rows (70-integration.js draws them) ──────────────── */
.st-widget { display: flex; flex-direction: column; min-height: 0; }
.st-widget__empty { font-size: var(--px-text-sm); color: var(--px-text-muted); padding: var(--px-space-2) 0; }
.st-widget__row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--px-space-2); align-items: center; padding: var(--px-space-2) 0; border-top: 1px solid var(--px-divider); font-size: var(--px-text-sm); cursor: pointer; color: var(--px-text); outline: none; }
.st-widget__row:first-of-type { border-top: 0; }
.st-widget__row:hover .st-widget__label, .st-widget__row:focus-visible .st-widget__label { color: var(--px-accent-text); }
.st-widget__text { min-width: 0; }
.st-widget__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-widget__under { display: block; color: var(--px-text-muted); font-size: var(--px-text-xs); margin-top: 1px; }
.st-widget__bar { width: 72px; height: 4px; border-radius: var(--px-radius-full); background: var(--px-surface-active); overflow: hidden; display: block; }
.st-widget__fill { display: block; height: 100%; background: var(--px-danger); }
.st-widget__fill--warn { background: var(--px-warning); }
.st-widget__foot { margin-top: var(--px-space-2); align-self: flex-start; }

/* ── Reduced motion: every duration above collapses; nothing hides behind
   an animation. The core stills the whole app the same way; repeated here
   scoped to Study so the rule holds for this stylesheet on its own. ─────── */
@media (prefers-reduced-motion: reduce) {
  .st-root, .st-root *, .st-root *::before, .st-root *::after,
  .st-sb, .st-sb *, .st-widget, .st-widget * {
    animation-duration: 0.001ms !important;
    animation-delay: 0ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    transition-delay: 0ms !important;
  }
}
:root[data-px-motion="reduced"] .st-root, :root[data-px-motion="reduced"] .st-root *,
:root[data-px-motion="reduced"] .st-root *::before, :root[data-px-motion="reduced"] .st-root *::after,
:root[data-px-motion="reduced"] .st-sb, :root[data-px-motion="reduced"] .st-sb *,
:root[data-px-motion="reduced"] .st-widget, :root[data-px-motion="reduced"] .st-widget * {
  animation-duration: 0.001ms !important;
  animation-delay: 0ms !important;
  animation-iteration-count: 1 !important;
  transition-duration: 0.001ms !important;
  transition-delay: 0ms !important;
}

/* ── Home: today, where he stands, the plan of every subject ────────────── */
.st-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.st-sb__home { display: flex; justify-content: flex-start; width: calc(100% - 2 * var(--px-space-2)); margin: var(--px-space-2) var(--px-space-2) var(--px-space-1); font-weight: 600; }
.st-home { flex: 1; min-height: 0; overflow: auto; background: var(--px-bg); font-size: var(--px-text-read); line-height: var(--px-leading-base); }
.st-home__in { max-width: 66rem; margin: 0 auto; padding: var(--px-space-8) var(--px-space-8) calc(2 * var(--px-space-8)); display: grid; gap: var(--px-space-8); container-type: inline-size; container-name: st-home; }
.st-home__head { display: flex; justify-content: space-between; align-items: flex-end; gap: var(--px-space-6); flex-wrap: wrap; }
.st-home__head .px-page-header { padding: 0; flex: 1; min-width: 16rem; }
.st-home__count { display: flex; align-items: baseline; gap: var(--px-space-2); }
.st-home__countn { font: 500 var(--px-text-3xl)/1 var(--px-font-display); letter-spacing: -0.02em; }
.st-home__countw { color: var(--px-text-secondary); }

.st-home__today { display: grid; grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr)); gap: var(--px-space-4); }
.st-home__card { --st-hue: var(--px-viz-1); display: grid; align-content: start; gap: var(--px-space-3); padding: var(--px-space-5); border-radius: var(--px-radius-xl); background: var(--px-bg-elevated); box-shadow: var(--px-edge-light), var(--px-ring), var(--px-shadow-sm); min-width: 0; }
.st-home__cardtop { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--px-space-3); }
.st-home__cardnames { min-width: 0; }
.st-home__cardname { margin: 0; font: 500 var(--px-text-xl)/var(--px-leading-tight) var(--px-font-display); display: flex; align-items: center; gap: var(--px-space-2); }
.st-home__cardname::before { content: ""; flex: none; width: var(--px-space-2); height: var(--px-space-2); border-radius: var(--px-radius-full); background: rgb(var(--st-hue)); }
.st-home__cardline { margin-top: var(--px-space-1); color: var(--px-text-secondary); font-size: var(--px-text-base); }
.st-home__where { flex: none; font-family: var(--px-font-mono); font-size: var(--px-text-sm); padding: 0 var(--px-space-2); line-height: var(--px-control-h-xs); border-radius: var(--px-radius-full); white-space: nowrap; }
.st-home__where--on, .st-home__where--ahead { color: var(--px-success); background: rgba(var(--px-green-rgb), 0.14); }
.st-home__where--behind { color: var(--px-warning); background: var(--px-warning-soft); }
.st-home__bar { height: var(--px-space-1); border-radius: var(--px-radius-full); background: var(--px-bg-inset); overflow: hidden; }
.st-home__bar span { display: block; height: 100%; border-radius: inherit; background: var(--px-success); }
.st-home__look { display: grid; gap: var(--px-space-2); padding: var(--px-space-3); border-radius: var(--px-radius-lg); background: var(--px-warning-soft); }
.st-home__looktext { font-size: var(--px-text-base); color: var(--px-text); }
.st-home__look .st-home__acts { margin-top: 0; }
.st-home__work { display: grid; gap: 1px; }
.st-home__worklabel { font-size: var(--px-text-sm); color: var(--px-text-muted); margin-bottom: var(--px-space-1); }
.st-home__unit { display: flex; justify-content: flex-start; gap: var(--px-space-3); width: calc(100% + 2 * var(--px-space-2)); height: var(--px-control-h-lg); margin: 0 calc(-1 * var(--px-space-2)); padding: var(--px-space-1) var(--px-space-2); font-size: inherit; text-align: left; }
.st-home__unit .px-btn__label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-home__unit--poor .svg-icon, .st-home__unit--poor svg { color: var(--px-danger); }
.st-home__unit--middling .svg-icon, .st-home__unit--middling svg { color: var(--px-warning); }
.st-home__unit--rest .svg-icon, .st-home__unit--rest svg { color: var(--px-info); }
.st-home__unitwords { font-family: var(--px-font-mono); font-size: var(--px-text-sm); color: var(--px-text-muted); white-space: nowrap; }
.st-home__acts { display: flex; flex-wrap: wrap; gap: var(--px-space-2); margin-top: var(--px-space-1); }

.st-home__cal { display: grid; gap: var(--px-space-3); min-width: 0; }
.st-home__calbar { display: flex; align-items: center; gap: var(--px-space-3); flex-wrap: wrap; }
.st-home__calh { margin: 0; flex: 1; min-width: 12rem; font: 500 var(--px-text-xl)/var(--px-leading-tight) var(--px-font-display); }
.st-home__calnav { display: flex; align-items: center; gap: var(--px-space-1); }
.st-home__grid { display: grid; gap: var(--px-space-2); min-width: 0; }
.st-home__row { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--px-space-2); }
.st-home__dayname { font-size: var(--px-text-sm); color: var(--px-text-muted); padding: 0 var(--px-space-2); }
.st-home__cell { display: flex; flex-direction: column; gap: var(--px-space-1); min-width: 0; min-height: 5.5rem; padding: var(--px-space-2); border-radius: var(--px-radius-lg); background: var(--px-bg-elevated); box-shadow: var(--px-ring); transition: box-shadow var(--px-dur-fast) var(--px-ease), background var(--px-dur-fast) var(--px-ease); }
.st-home__grid--week .st-home__cell { min-height: 15rem; }
.st-home__cell--today { box-shadow: 0 0 0 2px var(--px-text); }
.st-home__cell--past { background: none; }
.st-home__cell--outside { opacity: 0.45; }
.st-home__cell--drop { box-shadow: 0 0 0 2px var(--px-accent); background: var(--px-accent-faint); }
.st-home__celltop { display: flex; justify-content: space-between; align-items: baseline; gap: var(--px-space-2); }
.st-home__date { font-size: var(--px-text-sm); font-weight: 600; color: var(--px-text-secondary); white-space: nowrap; }
.st-home__cell--today .st-home__date { color: var(--px-text); }
.st-home__sum { font-family: var(--px-font-mono); font-size: var(--px-text-xs); color: var(--px-text-muted); white-space: nowrap; }
.st-home__col { position: relative; height: 4.5rem; border-radius: var(--px-radius-md); background: var(--px-bg-inset); overflow: hidden; margin-bottom: var(--px-space-1); }
.st-home__col span { position: absolute; left: 0; right: 0; bottom: 0; border-radius: var(--px-radius-md); background: var(--px-success); }
.st-home__cell--today .st-home__col span { background: var(--px-accent); }
.st-home__col--rest { background: repeating-linear-gradient(-45deg, var(--px-bg-inset) 0 6px, transparent 6px 12px); }
.st-home__chip { --st-hue: var(--px-viz-1); display: flex; justify-content: flex-start; align-items: center; gap: var(--px-space-2); width: 100%; min-width: 0; height: var(--px-control-h-sm); padding: var(--px-space-1) var(--px-space-2); border-color: transparent; background: rgba(var(--st-hue), 0.14); color: var(--px-text); font-size: var(--px-text-sm); text-align: left; touch-action: pan-y; }
.st-home__chip .svg-icon, .st-home__chip svg { flex: none; width: 8px; height: 8px; color: rgb(var(--st-hue)); fill: currentColor; }
.st-home__chip .px-btn__label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-home__chip:hover { background: rgba(var(--st-hue), 0.24); }
.st-home__chip--off { background: none; color: var(--px-text-muted); }
.st-home__chip--off:hover { background: var(--px-surface-hover); }
.st-home__chip--past { cursor: default; }
.st-home__chip--drag { opacity: 0.5; cursor: grabbing; }
.st-home__chipphase { padding: 0 var(--px-space-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--px-text-muted); font-size: var(--px-text-xs); }
.st-home__chiphours { flex: none; font-family: var(--px-font-mono); font-size: var(--px-text-xs); color: var(--px-text-secondary); white-space: nowrap; }
.st-home__grid--month .st-home__chip .px-btn__label { display: none; }
.st-home__grid--month .st-home__chiphours { flex: 1; text-align: left; }
.st-home__exam { --st-hue: var(--px-viz-1); font-size: var(--px-text-xs); font-weight: 600; padding: var(--px-space-1) var(--px-space-2); border-radius: var(--px-radius-md); color: var(--px-bg); background: rgb(var(--st-hue)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-home__card--h1, .st-home__chip--h1 { --st-hue: var(--px-viz-1); } .st-home__card--h2, .st-home__chip--h2 { --st-hue: var(--px-viz-2); }
.st-home__card--h3, .st-home__chip--h3 { --st-hue: var(--px-viz-3); } .st-home__card--h4, .st-home__chip--h4 { --st-hue: var(--px-viz-4); }
.st-home__card--h5, .st-home__chip--h5 { --st-hue: var(--px-viz-5); } .st-home__card--h6, .st-home__chip--h6 { --st-hue: var(--px-viz-6); }
.st-home__hint { margin: 0; color: var(--px-text-muted); font-size: var(--px-text-base); }
@container st-home (max-width: 44rem) {
  .st-home__grid--week .st-home__row { grid-template-columns: 1fr; }
  .st-home__grid--week .st-home__row--head { display: none; }
  .st-home__grid--week .st-home__cell { min-height: 0; }
  .st-home__grid--week .st-home__col { display: none; }
  .st-home__chipphase { display: none; }
}
`;
  document.head.appendChild(style);
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 50: SIDEBAR VIEW
// ═══════════════════════════════════════════════════════════════════════════════
//
// The desk (mockup section 10): every material with its coverage and, for the
// expanded PDF, its chapters; the sessions open now and the finished ones
// under them; the question banks folded, each one studiable (a row opens the
// setup sheet on that bank). Select Materials turns the icon
// column into checks and Study Together starts one session over the pick.
// Chrome is the kit's (icon buttons, section labels, the empty state, the
// context menu, the confirm modal); the rows are Study's own rules on tokens.
// Repaints on bus 'data' and 'session'; every listener goes on dispose.

/** Mode word for a session row and the toolbar scope line. */
const ST_MODE_LABELS = { practice: 'Practice', test: 'Test', learn: 'Learn', weak: 'Weak Spots' };
/** Answer-format word for the toolbar scope line. */
const ST_ANSWER_LABELS = { choose: 'Choose', type: 'Type', mixed: 'Mixed' };

/** bus.on returns a dispose; accept a function or a disposable so the part
 *  works whichever shape 00-header.js settles on. */
function stOff(handle) {
  try {
    if (typeof handle === 'function') handle();
    else if (handle && typeof handle.dispose === 'function') handle.dispose();
  } catch { /* noop */ }
}

/** The icon for a material row, by kind. */
function stMaterialIcon(kind) {
  if (kind === 'pdf' || kind === 'text') return 'file-text';
  if (kind === 'canvas') return 'notebook-text';
  return 'database';
}

/** "today", "yesterday", a weekday within the week, else "3 Oct". Local
 *  dates on purpose: the sidebar says when the owner studied, in their day. */
function stRelativeDay(ts, now) {
  if (!ts) return '';
  const a = new Date(ts), b = new Date(now);
  const dayA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const dayB = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  const days = Math.round((dayB - dayA) / DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return a.toLocaleDateString(undefined, { weekday: 'short' });
  return a.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** A two-segment coverage bar: green share clean, accent share answered but
 *  not clean (weak or stale). `className` is st-mini (sidebar) or st-ocov. */
function stCoverageBar(className, cov) {
  const bar = el('span', className);
  const total = cov && cov.total ? cov.total : 0;
  const clean = total ? Math.round((cov.clean / total) * 100) : 0;
  const working = total ? Math.round(((cov.weak + cov.stale) / total) * 100) : 0;
  const c = el('i', 'st-cov-c'); c.style.width = `${clean}%`; bar.appendChild(c);
  const w = el('i', 'st-cov-w'); w.style.width = `${working}%`; bar.appendChild(w);
  bar.title = total ? `${cov.clean} of ${total} concepts clean` : 'No concepts yet';
  return bar;
}

/** stCoverage over a concept list with the configured stale window. */
function stCoverageOf(concepts, now) {
  return stCoverage(concepts || [], now, { staleDays: Number(cfg('staleDays', 14)) || 14 });
}

/** Flatten the canvas page tree into quick-pick rows, path as the description. */
function stFlattenPageTree(nodes, path = [], out = []) {
  for (const n of nodes || []) {
    const title = n.title || n.name || 'Untitled';
    out.push({ label: title, description: path.join(' / '), id: n.id });
    if (Array.isArray(n.children) && n.children.length) stFlattenPageTree(n.children, [...path, title], out);
  }
  return out;
}

/** Add Document…: the workspace pick (PDFs and notes files), ingest, then the
 *  setup sheet. Shared by the Materials row's + menu and the empty state. */
async function stAddPdfFlow() {
  const fsPath = await stPickWorkspaceDocument();
  if (!fsPath) return;
  const material = await stIngestDocument(fsPath);
  _emitDataChanged();
  if (material) await stOpenSetup({ materialIds: [material.id] });
}

/** Add Canvas Page…: a quick pick over the page tree, ingest, then the sheet. */
async function stAddCanvasPageFlow() {
  let tree = [];
  try { tree = await _api.workspace.getCanvasPageTree(); } catch { tree = []; }
  const items = stFlattenPageTree(tree);
  if (!items.length) {
    await _api.window.showInformationMessage('No canvas pages in this workspace.');
    return;
  }
  const pick = await _api.window.showQuickPick(items, { placeholder: 'Choose a page', matchOnDescription: true });
  if (!pick || !pick.id) return;
  const material = await stIngestCanvasPage(pick.id);
  _emitDataChanged();
  if (material) await stOpenSetup({ materialIds: [material.id] });
}

function createSidebarView(container) {
  injectStyles();
  const root = el('div', 'st-sb');
  container.appendChild(root);

  const state = {
    disposed: false,
    selecting: false,
    picked: new Set(),
    expandedId: null,
    banksOpen: false,
  };

  // No header row of its own: the workbench's container header already
  // carries ⋯ (Add Material…, Import Questions…, Import Examiner's Report…).
  // Select Materials and + sit at the right of the Materials label row
  // (authoring guide §6.6), drawn on every paint.
  const selectIcon = _api.icons && typeof _api.icons.hasIcon === 'function' && _api.icons.hasIcon('check-square') ? 'check-square' : 'square-check';
  const toggleSelecting = () => {
    state.selecting = !state.selecting;
    if (!state.selecting) { state.picked.clear(); stSetPicked([]); }
    void paint();
  };
  const materialActions = (row, { withSelect }) => {
    row.appendChild(el('span', 'st-sp'));
    if (withSelect) {
      const selectBtn = _api.ui.createIconButton(row, { id: 'study.side.select',
        icon: selectIcon, title: state.selecting ? 'Stop Selecting' : 'Select Materials', size: 'sm',
        onClick: () => toggleSelecting(),
      });
      selectBtn.classList.add('st-sb__select');
      selectBtn.setAttribute('aria-pressed', state.selecting ? 'true' : 'false');
      selectBtn.classList.toggle('st-sb__btn--on', state.selecting);
    }
    const addBtn = _api.ui.createIconButton(row, { id: 'study.side.addMaterial',
      icon: 'plus', title: 'Add Material', size: 'sm',
      onClick: () => {
        _api.ui.showContextMenu(addBtn, [
          { label: 'Add Document…', icon: 'file-text', onSelect: () => void stAddPdfFlow() },
          { label: 'Add Canvas Page…', icon: 'notebook-text', onSelect: () => void stAddCanvasPageFlow() },
        ], { anchorPosition: 'below' });
      },
    });
    addBtn.classList.add('st-sb__add');
  };

  const body = el('div', 'st-sb__body');
  root.appendChild(body);

  // ── Rows ──
  const sectionLabel = (host, text, count, { fold = null, actions = null } = {}) => {
    const row = el('div', 'st-sb__secl' + (fold ? ' st-sb__secl--fold' : ''));
    const label = _api.ui.createSectionLabel(null, text);
    if (fold) {
      const chev = el('span', '');
      chev.innerHTML = icon(fold.open ? 'chevron-down' : 'chevron-right', 12);
      label.prepend(chev);
      label.addEventListener('click', () => fold.onToggle());
      label.setAttribute('role', 'button');
      label.setAttribute('aria-expanded', fold.open ? 'true' : 'false');
      // Reachable and worked by keys, as a button is; the focus is on it again after the fold repaints.
      label.tabIndex = 0;
      stDeclare(label, `study.side.fold.${text.toLowerCase().replace(/\s+/g, '-')}`, text);
      label.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fold.onToggle(); } });
    }
    if (count != null) label.appendChild(el('span', 'st-sb__n', String(count)));
    row.appendChild(label);
    if (actions) actions(row);
    host.appendChild(row);
    return row;
  };

  const materialRow = (m, cov, concepts) => {
    const row = el('div', 'st-sb__it st-sb__it--material');
    row.dataset.materialId = String(m.id);
    row.title = m.label;
    if (state.selecting) {
      const on = state.picked.has(m.id);
      const ck = el('span', 'st-sb__ck' + (on ? ' st-sb__ck--on' : ''));
      ck.innerHTML = icon('check', 12);
      row.appendChild(ck);
      if (on) row.classList.add('st-sb__it--picked');
    } else {
      const ic = el('span', '');
      ic.innerHTML = icon(stMaterialIcon(m.kind), 14);
      row.appendChild(ic);
    }
    const nm = el('span', 'st-sb__nm', m.label);
    nm.title = m.label;
    row.appendChild(nm);
    row.appendChild(stCoverageBar('st-mini', cov));
    row.addEventListener('click', () => {
      if (state.selecting) {
        if (state.picked.has(m.id)) state.picked.delete(m.id); else state.picked.add(m.id);
        stSetPicked([...state.picked]); // the Study Together command reads the pick
        void paint();
        return;
      }
      state.expandedId = m.id;
      void paint();
      void stOpenSetup({ materialIds: [m.id] });
    });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [
        { label: 'Learn', icon: 'book-open', onSelect: () => void stOpenPane({ view: 'learn', materialId: m.id, sectionId: 0 }) },
        { label: 'Study…', icon: 'px-study', onSelect: () => void stOpenSetup({ materialIds: [m.id] }) },
        { separator: true },
        { label: 'Remove…', icon: 'trash', danger: true, onSelect: () => void removeMaterial(m, concepts) },
      ]);
    });
    return row;
  };

  const chapterRow = (m, s, concepts, now) => {
    const row = el('div', 'st-sb__it st-sb__it--sub');
    row.dataset.sectionId = String(s.id);
    row.title = s.title;
    row.appendChild(el('span', 'st-sb__nm', s.title));
    // Filed under the chapter or on its pages, so a parent chapter counts its subsections'.
    const from = Number(s.pageFrom) || 0, to = Number(s.pageTo) || from;
    const inSection = concepts.filter((c) => c.sectionId === s.id || (from && c.page >= from && c.page <= to));
    const cov = stCoverageOf(inSection, now);
    let text, cls = 'st-sb__r';
    if (!inSection.length) { text = 'no bank'; cls += ' st-faint'; }
    else if (cov.clean === cov.total) text = 'clean';
    else { text = `${cov.clean} / ${cov.total}`; if (cov.weak > 0) cls += ' st-sb__r--weak'; }
    row.appendChild(el('span', cls, text));
    row.addEventListener('click', () => void stOpenSetup({ materialIds: [m.id], sectionId: s.id }));
    return row;
  };

  const sessionRow = (s, items, now) => {
    const row = el('div', 'st-sb__it st-sb__it--session');
    row.dataset.sessionId = String(s.id);
    const finished = !!s.finishedAt;
    const name = `${s.name} · ${ST_MODE_LABELS[s.mode] || s.mode}`;
    row.title = name;
    if (!finished) {
      row.appendChild(el('span', 'st-sb__live'));
    } else {
      const ic = el('span', '');
      ic.innerHTML = icon('px-study', 14);
      row.appendChild(ic);
    }
    row.appendChild(el('span', 'st-sb__nm', name));
    const list = items || [];
    const lastDraw = list.reduce((m, i) => Math.max(m, i.draw || 0), 0);
    const drawItems = list.filter((i) => (i.draw || 0) === lastDraw);
    const total = drawItems.length || s.size || 0;
    if (!finished) {
      const answered = drawItems.filter((i) => i.status && i.status !== 'pending').length;
      row.appendChild(el('span', 'st-sb__r', `${answered} / ${total}`));
    } else {
      const right = drawItems.filter((i) => i.status === 'right').length;
      row.appendChild(el('span', 'st-sb__r', `${right}/${total} · ${stRelativeDay(s.finishedAt, now)}`));
    }
    row.addEventListener('click', () => void stOpenPane({ view: finished ? 'results' : 'session', sessionId: s.id }));
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [
        { label: 'Delete Session…', icon: 'trash', danger: true, onSelect: () => void deleteSession(s) },
      ]);
    });
    return row;
  };

  const bankRow = (b) => {
    const row = el('div', 'st-sb__it st-sb__it--bank');
    row.dataset.bankId = String(b.id);
    const ic = el('span', '');
    ic.innerHTML = icon('database', 14);
    row.appendChild(ic);
    const nm = el('span', 'st-sb__nm', b.name);
    nm.title = b.name;
    row.appendChild(nm);
    row.title = b.name;
    row.appendChild(el('span', 'st-sb__r', String(b.count || 0)));
    // A bank is studiable: the row opens the setup sheet on it.
    row.addEventListener('click', () => void stOpenSetup({ bankIds: [b.id] }));
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [
        { label: 'Study…', icon: 'px-study', onSelect: () => void stOpenSetup({ bankIds: [b.id] }) },
        { separator: true },
        { label: 'Delete Bank…', icon: 'trash', danger: true, onSelect: () => void deleteBank(b) },
      ]);
    });
    return row;
  };

  // A subject: its name opens the setup sheet on all of it, its actions are
  // behind More Actions and the context menu (62-subject-view.js), then each
  // unit is a row that opens the unit's tab (67-unit-view.js), its setup one
  // press away in its own More Actions. The numbers are the
  // Questions database's, as it is now; a unit's mark says how far it is.
  const countText = (answered, total) => `${answered} of ${total}`;
  const subjectRows = (host, s) => {
    const row = _api.ui.createBlock(host, 'div', { className: 'st-sb__subj' });
    row.dataset.subjectId = String(s.id);
    // The units' bars take in the tools that report progress, and so do the counts: "answered of total" stays the questions'
    // (answered is Attempts over zero, as the Units database keeps it), and what each tool has rated of its own is added to both.
    // The count on the row is the one its tooltip gives and its mark follows: all three are `shown`.
    const progress = s.problem || typeof _api.ui.createStackedBar !== 'function' ? null : stProgressOfSubject(s.id);
    const others = (kinds) => (kinds || []).filter((k) => k.id !== ST_PROGRESS_QUESTIONS).reduce((t, k) => stProgressAdd(t, k.counts), stProgressZero());
    const shown = (answered, total, t) => {
      const n = answered + t[0] + t[1] + t[2];
      const m = total + t[0] + t[1] + t[2] + t[3];
      const tools = t[0] + t[1] + t[2] + t[3] > 0;
      return { n, m, text: countText(n, m), done: m > 0 && n >= m, started: n > 0, says: (questions) => `${countText(n, m)} ${tools ? 'answered or rated' : questions ? 'questions answered' : 'answered'}.` };
    };
    const whole = shown(s.answered, s.total, others(progress && progress.totals));
    // The subject's name goes to its place (its plan, Progress and units), Study… being in its actions; with no places point, to its setup.
    const toPlace = stPlacesOn();
    const head = _api.ui.createButton(row, { id: `study.side.subject.${s.id}`, label: s.name, icon: 'graduation-cap', kind: 'ghost', size: 'sm',
      title: s.problem || `${toPlace ? 'Open' : 'Study'} ${s.name}: ${whole.says(true)}`, command: toPlace ? 'study.openSubject' : 'study.studySubject', args: [s.id] });
    head.classList.add('st-sb__nav');
    stPlaceLink(head, { view: 'subject', subjectId: s.id }, { menu: false });
    _api.ui.createBlock(head, 'span', { className: 'st-sb__r' + (s.problem ? ' st-sb__r--weak' : ''), text: s.problem ? (s.problemTag || 'missing') : s.ready ? whole.text : '' });
    _api.ui.createIconButton(row, { id: `study.side.subject.${s.id}.more`, icon: 'ellipsis', title: 'More Actions', size: 'sm', command: 'study.subjectActions', args: [s.id] });
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const own = stPlaceMenuItem({ view: 'subject', subjectId: s.id });
      _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [...own, ...(own.length ? [{ separator: true }] : []), ...stSubjectMenuItems(s)]);
    });
    planRow(host, s);
    progressRow(host, s);
    if (s.folded) return;
    // Each unit's thin bar is over every kind of work together, with that "N of M".
    for (const u of s.units) {
      const row = progress ? progress.rows.find((r) => r.rowId === u.rowId) : null;
      const all = row ? row.all : null;
      const line = _api.ui.createBlock(host, 'div', { className: 'st-sb__unit' });
      const count = shown(u.answered, u.total, others(row && row.kinds));
      const unit = _api.ui.createButton(line, { id: `study.side.unit.${s.id}.${u.rowId}`, label: u.name, icon: count.done ? 'circle-check' : count.started ? 'circle-dot' : 'circle', kind: 'ghost', size: 'sm',
        title: `Open ${u.name}: ${count.says(false)}`, command: 'study.openUnit', args: [s.id, u.rowId] });
      unit.classList.add('st-sb__nav', 'st-sb__nav--unit');
      stPlaceLink(unit, { view: 'unit', subjectId: s.id, rowId: u.rowId }, { menu: false });
      if (count.done) unit.classList.add('st-sb__nav--done');
      const counted = _api.ui.createBlock(unit, 'span', { className: 'st-sb__r', text: count.text });
      // The unit's own actions (its setup, Study…): More Actions beside the row, and its context menu.
      const more = _api.ui.createIconButton(line, { id: `study.side.unit.${s.id}.${u.rowId}.more`, icon: 'ellipsis', title: 'More Actions', size: 'sm', command: 'study.unitActions', args: [s.id, u.rowId] });
      more.classList.add('st-sb__unitmore');
      line.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const own = stPlaceMenuItem({ view: 'unit', subjectId: s.id, rowId: u.rowId });
        _api.ui.showContextMenu({ x: e.clientX, y: e.clientY }, [...own, ...(own.length ? [{ separator: true }] : []), ...stUnitMenuItems(s, u)]);
      });
      if (!all || all[0] + all[1] + all[2] + all[3] === 0) continue;
      // Beside the button, not inside it: a button's contents are not read one by one, and the bar has its own name.
      // The name has the first line to itself; the bar runs under it, up to the count at the end of its line.
      line.classList.add('st-sb__unit--bar');
      const wide = counted.getBoundingClientRect().width;
      line.style.setProperty('--st-count-w', wide > 0 ? `${Math.ceil(wide)}px` : `${count.text.length}ch`);
      _api.ui.createStackedBar(line, { size: 'sm', label: stProgressBarName(u.name, '', all, ST_PROGRESS_WORDS), parts: stProgressParts(u.name, 'All work', all, ST_PROGRESS_WORDS) });
    }
    if (s.ready && !s.problem && !s.units.length) _api.ui.createBlock(host, 'div', { className: 'st-sb__none st-sb__none--unit', text: 'No units yet. Add them in Open Units.' });
  };

  // The subject's plan, under its name and over its units: the one whose exam has not passed and is soonest
  // (29-plans.js), its name and the days left; pressing it opens the plan's tab (66-plan-view.js).
  const planRow = (host, s) => {
    const { shown } = stPlansOfSubject(s.id);
    if (!shown) return;
    const left = shown.rules && shown.rules.exam ? stPlanDaysBetween(stPlanToday(), shown.rules.exam) : null;
    const words = left === null ? '' : left === 0 ? 'exam today' : `${left} ${left === 1 ? 'day' : 'days'} left`;
    const line = _api.ui.createBlock(host, 'div', { className: 'st-sb__plan' });
    const exam = shown.rules && shown.rules.exam ? `, exam ${stPlanDateWords(shown.rules.exam, { year: true, long: true })}` : '';
    const btn = _api.ui.createButton(line, { id: `study.side.plan.${s.id}`, label: shown.plan.name, icon: 'calendar', kind: 'ghost', size: 'sm',
      title: `Open the plan ${shown.plan.name}${exam}${words ? `: ${words}` : ''}.`, command: 'study.openPlan', args: [{ planId: shown.plan.id }] });
    btn.classList.add('st-sb__nav', 'st-sb__nav--plan');
    stPlaceLink(btn, { view: 'plan', planId: shown.plan.id });
    if (words) _api.ui.createBlock(btn, 'span', { className: 'st-sb__r', text: words });
  };

  // What he knows of the subject, unit by unit: its Progress tab (63-progress-view.js), under the plan and over the units.
  const progressRow = (host, s) => {
    if (s.problem || !s.ready) return;
    const line = _api.ui.createBlock(host, 'div', { className: 'st-sb__plan' });
    const btn = _api.ui.createButton(line, { id: `study.side.progress.${s.id}`, label: 'Progress', icon: 'bar-chart-3', kind: 'ghost', size: 'sm',
      title: `What you know of ${s.name}, unit by unit.`, command: 'study.openProgress', args: [s.id] });
    btn.classList.add('st-sb__nav', 'st-sb__nav--plan');
    stPlaceLink(btn, { view: 'progress', subjectId: s.id });
  };

  // ── Destructive flows, each behind the app's confirm modal ──
  async function removeMaterial(m, concepts) {
    const ok = await _api.window.showConfirmModal({
      message: `Remove ${m.label}?`,
      detail: `Its ${(concepts || []).length} concepts, their questions and every session over it go too. The file stays where it is.`,
      confirmLabel: 'Remove', danger: true,
    });
    if (!ok) return;
    await stDeleteMaterial(m.id);
    if (state.expandedId === m.id) state.expandedId = null;
    state.picked.delete(m.id);
    _emitDataChanged();
    await stCloseGoneSessionTabs();
  }
  async function deleteSession(s) {
    const ok = await _api.window.showConfirmModal({
      message: `Delete the session ${s.name}?`,
      detail: 'Its answers are already counted toward each concept; only the session record goes.',
      confirmLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    await stDeleteSession(s.id);
    _emitDataChanged();
    await stCloseGoneSessionTabs();
  }
  async function deleteBank(b) {
    const ok = await _api.window.showConfirmModal({
      message: `Delete the bank ${b.name}?`,
      detail: `Its ${b.count || 0} questions and every session over it go too.`,
      confirmLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    await stDeleteBank(b.id);
    _emitDataChanged();
    await stCloseGoneSessionTabs();
  }

  // ── Paint ──
  let painting = false, paintQueued = false;
  async function paint() {
    if (state.disposed) return;
    if (painting) { paintQueued = true; return; }
    painting = true;
    const token = stActivation();
    try {
      do {
        paintQueued = false;
        await paintOnce();
      } while (paintQueued && !state.disposed && stIsCurrent(token));
    } catch (err) {
      // Turned off mid-paint, or the view went: nothing to say.
      if (!state.disposed && stIsCurrent(token) && !stIsStopped(err)) console.warn('[Study] sidebar paint failed:', err);
    } finally { painting = false; }
  }

  // A repaint rebuilds the rows: the control he was on (by keyboard) has the focus again after it.
  async function paintOnce() {
    await paintRows();
    stMarkColumn(body);
    const id = state.refocus;
    state.refocus = '';
    if (!id || state.disposed || body.contains(document.activeElement)) return;
    const again = Array.from(body.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === id);
    if (again) again.focus();
  }

  async function paintRows() {
    const now = stNow();
    const materials = (await stListMaterials()) || [];
    const perMaterial = [];
    for (const m of materials) {
      const concepts = (await stListConcepts({ materialIds: [m.id] })) || [];
      const sections = stHasSections(m) && state.expandedId === m.id ? ((await stListSections(m.id)) || []) : [];
      perMaterial.push({ m, concepts, cov: stCoverageOf(concepts, now), sections });
    }
    const open = (await stListSessions({ open: true })) || [];
    const done = (await stListSessions({ open: false })) || [];
    const itemsBySession = new Map();
    for (const s of [...open, ...done]) itemsBySession.set(s.id, (await stListSessionItems(s.id)) || []);
    // A subject's bank is shown under Subjects, with its units.
    const banks = ((await stListBanks()) || []).filter((b) => !stIsSubjectBank(b));
    const subjects = stSubjectsShown();
    // The units' bars take in the tools that report progress: they are read once there is a subject to show them on.
    if (subjects.length) stProgressWant();
    const marked = (await stListMarkedQuestions()) || [];
    if (state.disposed) return;

    const focused = body.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : '';
    if (focused) state.refocus = focused;
    body.innerHTML = '';

    if (!materials.length && !banks.length && !open.length && !done.length && !subjects.length) {
      const empty = _api.ui.createEmptyState(body, {
        icon: 'px-study',
        headline: 'Nothing to study yet.',
        hint: 'Open a PDF and choose Study This Document, or add one here. A subject keeps its units, questions and work log in databases you can open.',
        action: { id: 'study.addPdf', label: 'Add PDF…', onClick: () => void stAddPdfFlow() },
      });
      if (stSubjectDoor()) _api.ui.createButton(empty, { id: 'study.side.newSubject', label: 'New Subject…', icon: 'plus', kind: 'ghost', size: 'sm', title: 'A subject: a page with its units, questions and work log.', command: 'study.newSubject' });
      return;
    }

    // Home first: today, where he stands, and the plan of every subject.
    {
      const home = _api.ui.createButton(body, { id: 'study.side.home', label: 'Home', icon: 'home', kind: 'ghost', size: 'sm', title: 'Today, where you stand, and the plan of every subject.', command: 'study.openHome' });
      home.classList.add('st-sb__home');
      stPlaceLink(home, { view: 'home' });
    }

    // The pick bar, while selecting.
    if (state.selecting) {
      const bar = el('div', 'st-sb__bar');
      const chosen = perMaterial.filter((p) => state.picked.has(p.m.id));
      const concepts = chosen.reduce((n, p) => n + p.cov.total, 0);
      const weak = chosen.reduce((n, p) => n + p.cov.weak, 0);
      const left = el('div', '');
      left.appendChild(el('b', '', `${chosen.length} ${chosen.length === 1 ? 'material' : 'materials'}`));
      left.appendChild(el('small', '', `${concepts} concepts · ${weak} weak`));
      bar.appendChild(left);
      _api.ui.createButton(bar, { id: 'study.side.studyTogether',
        label: 'Study Together', kind: 'primary', size: 'sm', disabled: chosen.length === 0,
        title: chosen.length ? 'One session over the picked materials, interleaved.' : 'Pick at least one material.',
        onClick: () => {
          const ids = chosen.map((p) => p.m.id);
          state.selecting = false;
          state.picked.clear();
          stSetPicked([]);
          void paint();
          void stOpenSetup({ materialIds: ids });
        },
      });
      body.appendChild(bar);
    }

    // Subjects, each with its units.
    if (stSubjectDoor()) {
      const subSec = _api.ui.createBlock(body, 'div', { className: 'st-sb__sec st-sb__sec--subjects' });
      sectionLabel(subSec, 'Subjects', subjects.length || null, { actions: (row) => {
        _api.ui.createBlock(row, 'span', { className: 'st-sp' });
        _api.ui.createIconButton(row, { id: 'study.side.newSubject', icon: 'plus', title: 'New Subject…', size: 'sm', command: 'study.newSubject' });
      } });
      if (!subjects.length) _api.ui.createBlock(subSec, 'div', { className: 'st-sb__none', text: 'No subjects yet.' });
      for (const s of subjects) subjectRows(subSec, s);
    }

    // Materials.
    const matSec = el('div', 'st-sb__sec st-sb__sec--materials');
    sectionLabel(matSec, 'Materials', materials.length, { actions: (row) => materialActions(row, { withSelect: materials.length > 0 }) });
    if (!materials.length) matSec.appendChild(el('div', 'st-sb__none', 'No materials yet.'));
    for (const p of perMaterial) {
      matSec.appendChild(materialRow(p.m, p.cov, p.concepts));
      if (!state.selecting) for (const s of p.sections) matSec.appendChild(chapterRow(p.m, s, p.concepts, now));
    }
    body.appendChild(matSec);

    // Review: what to come back to, across every material.
    const revSec = _api.ui.createBlock(body, 'div', { className: 'st-sb__sec st-sb__sec--review' });
    sectionLabel(revSec, 'Review', null);
    // Places: what is weak and what is marked, each with Start Session at its head.
    const weakBtn = _api.ui.createButton(revSec, { id: 'study.side.weakSpots', label: 'Weak Spots', icon: 'target', kind: 'ghost', size: 'sm',
      title: 'Weak Spots: the weakest concepts across every material, and a session over them.', command: 'study.weakSpots' });
    weakBtn.classList.add('st-sb__nav');
    stPlaceLink(weakBtn, { view: 'weak' });
    const markedBtn = _api.ui.createButton(revSec, { id: 'study.side.marked', label: 'Marked', icon: 'bookmark', kind: 'ghost', size: 'sm',
      title: 'Marked: the questions you marked to come back to, and a session over them.', command: 'study.studyMarked' });
    markedBtn.classList.add('st-sb__nav');
    stPlaceLink(markedBtn, { view: 'marked' });
    markedBtn.setAttribute('aria-label', `Marked, ${marked.length} ${marked.length === 1 ? 'question' : 'questions'}`);
    _api.ui.createBlock(markedBtn, 'span', { className: 'st-sb__r', text: String(marked.length) });

    // Sessions.
    if (open.length || done.length) {
      const sesSec = el('div', 'st-sb__sec st-sb__sec--sessions');
      sectionLabel(sesSec, 'Sessions', open.length ? `${open.length} open` : null);
      for (const s of open) sesSec.appendChild(sessionRow(s, itemsBySession.get(s.id), now));
      for (const s of done) sesSec.appendChild(sessionRow(s, itemsBySession.get(s.id), now));
      body.appendChild(sesSec);
    }

    // Question banks, folded.
    if (banks.length) {
      const bankSec = el('div', 'st-sb__sec st-sb__sec--banks');
      sectionLabel(bankSec, 'Question banks', banks.length, {
        fold: { open: state.banksOpen, onToggle: () => { state.banksOpen = !state.banksOpen; void paint(); } },
      });
      if (state.banksOpen) for (const b of banks) bankSec.appendChild(bankRow(b));
      body.appendChild(bankSec);
    }
  }

  const offData = onDataChanged(() => void paint());
  const offSession = bus.on('session', () => void paint());
  const offProgress = bus.on('progress', () => void paint());
  // A plan's days left move at local midnight.
  const newDay = stAtEachNewDay(() => void paint());
  const marks = stFollowMarks(body);
  const offRoute = bus.on('route', (route) => {
    // The New Subject and New Plan sheets change nothing here: the rows stay as they are (and the button that opened it keeps the focus it gets back).
    if (!route || route.view === 'newSubject' || route.view === 'newPlan') return;
    if (Array.isArray(route.materialIds) && route.materialIds.length === 1) state.expandedId = route.materialIds[0];
    if (route.view === 'learn' && route.materialId) state.expandedId = route.materialId;
    void paint();
  });

  void paint();

  return {
    dispose() {
      state.disposed = true;
      stOff(offData); stOff(offSession); stOff(offProgress); stOff(offRoute); newDay.dispose(); marks.dispose();
      root.remove();
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 55: MAKING, ON SCREEN — the run, the screen before the first question, the strip beside it after
// ═══════════════════════════════════════════════════════════════════════════════
//
// A session's questions are made by one run (stRunFor), which outlives the
// pane (the workbench rebuilds a pane on every tab switch). Until the first
// question is ready the tab shows renderGenerating: what is happening, how
// many are made, the time elapsed, Stop. From the first question on the tab
// is the session itself and the same run shows as a strip under its toolbar
// (stMakingStrip) while he answers. A making that ends with nothing leaves
// no session behind: the tab says what happened and how to go on.
//
// Everything here is drawn with the kit: layout and text through
// api.ui.createBlock (stBlock), buttons that run a command (study.stopMaking,
// study.makeAgain, study.open), so each is in the scene and the palette.

/** A layout or text element from the kit (api.ui.createBlock). */
function stBlock(parent, tag, className, text) {
  return _api.ui.createBlock(parent, tag, { className, ...(text != null ? { text } : {}) });
}

// ── In-flight runs, kept across pane rebuilds ───────────────────────────────

const _stRuns = new Map();

/** What a making that ended with nothing said, by session id: the session is gone, the tab still shows it. */
const _stEnded = new Map();

/** Sessions whose making ended in this app run (Stop, an error, or all it could make): a short draw is not news. */
const _stMadeHere = new Set();

/** Elapsed time as he reads it: 0:07, 12:05, 1:02:03. Pure. */
function stElapsedText(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** What a run is doing right now, in words, from its last progress payload. `names` false leaves the concept out (the session screen: a concept is not named before its question is answered). */
function stRunNowText(p, run, { names = true } = {}) {
  if (run.token.cancelled && !run.done) return 'Stopping…';
  if (run.done) return '';
  const phase = String(p.phase || '');
  const concept = names && p.concept ? `"${p.concept}"` : '';
  const w = p.writing && typeof p.writing === 'object' ? p.writing : null;
  // Streaming: nothing yet means the model is still loading or reading.
  const stream = !w ? ''
    : w.chars > 0 ? `, about ${Math.max(1, Math.round(w.chars / 6))} words so far`
    : w.thinking > 0 ? ', thinking'
    : ', waiting for the model';
  if (phase === 'map') {
    const part = Number(p.parts) > 1 ? `, part ${p.part} of ${p.parts}` : '';
    return `Finding the concepts in the material${part}${stream}`;
  }
  if (phase === 'generate') return w ? `Writing questions${concept ? ` on ${concept}` : ''}${stream}` : 'Preparing the next questions';
  if (phase.startsWith('check:')) {
    const what = { anchor: 'Finding the quote in the material', support: 'Checking the quote supports the answer', distractor: 'Checking the wrong options', numeric: 'Running the calculation' }[phase.slice(6)] || 'Checking a question';
    return `${what}${concept ? ` for ${concept}` : ''}`;
  }
  return 'Starting';
}

/** The session's run, started when there is none. `held` is how many questions its draw holds so far. */
function stRunFor(session) {
  let run = _stRuns.get(session.id);
  if (run) return run;
  const token = { cancelled: false };
  // The activation this run belongs to: once Study goes off (or off and on
  // again) its progress and its end are nobody's, and it reports neither.
  const activation = stActivation();
  run = {
    token,
    progress: { phase: '', done: 0, total: 0, written: 0, kept: 0, available: null, dropped: {} },
    listeners: new Set(),
    done: false, result: null, error: null, promise: null,
    held: 0, startedAt: Date.now(), endedAt: 0,
  };
  const notify = () => {
    if (activation !== stActivation()) return;
    for (const fn of [...run.listeners]) { try { fn(); } catch { /* noop */ } }
  };
  const onProgress = (p) => {
    if (activation !== stActivation()) { token.cancelled = true; return; }
    if (p && typeof p === 'object') {
      const dropped = p.dropped && typeof p.dropped === 'object' ? { ...run.progress.dropped, ...p.dropped } : run.progress.dropped;
      Object.assign(run.progress, p, { dropped });
    }
    notify();
  };
  run.onProgress = onProgress;
  run.notify = notify;
  run.promise = Promise.resolve()
    .then(() => stFillSession(session, { token, onProgress, onFed: (held) => { run.held = held; notify(); } }))
    .then((r) => { run.result = r || null; }, (err) => {
      // Study went off under the run: it stopped, it did not fail.
      if (activation !== stActivation() || stIsStopped(err)) { token.cancelled = true; return; }
      run.error = err;
    })
    .then(() => {
      run.done = true;
      run.endedAt = Date.now();
      if (activation === stActivation()) _stMadeHere.add(Number(session.id));
      if (_stRuns.get(session.id) === run) _stRuns.delete(session.id);
      notify();
    });
  _stRuns.set(session.id, run);
  return run;
}

/** The session's run while it is still making, else null. */
function stLiveRun(sessionId) {
  const run = _stRuns.get(sessionId);
  return run && !run.done ? run : null;
}

/** Stop a session's making (Stop, End Session): what is in the session stays. With no id, every making. */
function stStopRun(sessionId) {
  for (const [id, run] of _stRuns) {
    if (sessionId != null && Number(sessionId) !== Number(id)) continue;
    run.token.cancelled = true;
    run.notify();
  }
}

/**
 * Make a session's questions again (Try Again). A session that is there
 * goes on from what it holds, in its own tab; one whose making ended with
 * nothing (it was removed) starts over with the same choices, and its tab
 * closes. With no id: the making that ended with nothing most recently.
 */
async function stMakeAgain(sessionId) {
  const id = sessionId != null ? Number(sessionId) : [..._stEnded.keys()].pop();
  const session = id != null ? await stGetSession(id) : null;
  if (session) {
    _stEnded.delete(session.id);
    stRunFor(session);
    bus.emit('making', { sessionId: session.id });
    return session;
  }
  const ended = id != null ? _stEnded.get(id) : null;
  if (!ended) {
    await _api.window.showInformationMessage('No session is waiting for questions.');
    return null;
  }
  const started = await stStartOrSay(ended.start);
  if (started) { _stEnded.delete(id); await stCloseGoneSessionTabs(); }
  return started;
}

/** Stop every in-flight draw (deactivate): their tokens are cancelled, so the
 *  pipeline stops at its next check and nothing keeps writing. */
function stCancelRuns() {
  for (const run of _stRuns.values()) { try { run.token.cancelled = true; } catch { /* noop */ } }
  _stRuns.clear();
  _stEnded.clear();
  _stMadeHere.clear();
}

/** Close every session tab whose session no longer exists (deleted from the
 *  sidebar, or with its material or bank), stopping its draw first: a tab
 *  left open would keep answering into rows that are gone. */
async function stCloseGoneSessionTabs() {
  const editors = Array.isArray(_api && _api.editors && _api.editors.openEditors) ? _api.editors.openEditors : [];
  for (const e of editors) {
    const m = /:study:session-(\d+)$/.exec(String((e && e.id) || ''));
    if (!m) continue;
    const id = Number(m[1]);
    if (await stGetSession(id)) continue;
    const run = _stRuns.get(id);
    if (run) { run.token.cancelled = true; _stRuns.delete(id); }
    _stEnded.delete(id);
    try { await _api.editors.closeEditor(e.id); } catch { /* already closed */ }
  }
}

/** Call `paint` on every change of the run, and once a second while it is live (the elapsed time). */
function stWatchRun(run, ctx, paint) {
  const listener = () => paint();
  run.listeners.add(listener);
  const tick = setInterval(() => { if (run.done || ctx.disposed()) clearInterval(tick); else paint(); }, 1000);
  const off = { dispose: () => { run.listeners.delete(listener); clearInterval(tick); } };
  ctx.add(off);
  return off;
}

// ── A making that ended with nothing ────────────────────────────────────────

/**
 * What a making that ended with nothing shows, from what was remembered of
 * it (the session itself is gone): what happened, Try Again (the same
 * choices, in a tab of its own; this one closes) and Open Setup…. Read out
 * when it appears (role="alert"). False when nothing is remembered.
 */
function stRenderEnded(host, sessionId) {
  const ended = _stEnded.get(sessionId);
  if (!ended) return false;
  host.replaceChildren();
  const again = { id: 'study.making.again', label: ended.stopped ? 'Start Again' : 'Try Again', icon: 'refresh-cw', title: 'Make the questions again, with the same choices.', command: 'study.makeAgain', args: [sessionId] };
  const setupLabel = ended.setup.bankIds ? 'Study This Bank…' : 'Open Setup…';
  const setupTitle = 'Choose the scope, the mode and the model again.';
  const setup = { id: 'study.making.setup', label: setupLabel, icon: 'px-study', title: setupTitle, command: 'study.open', args: [ended.setup] };
  const box = _api.ui.createEmptyState(host, { icon: ended.setup.bankIds ? 'database' : 'px-study', headline: ended.headline, hint: ended.hint, action: ended.retry ? again : setup });
  box.classList.add('st-ended');
  box.setAttribute('role', 'alert');
  if (ended.retry) _api.ui.createButton(box, { id: 'study.making.setup', label: setupLabel, icon: 'px-study', kind: 'ghost', title: setupTitle, command: 'study.open', args: [ended.setup] });
  return true;
}

// ── The screen before the first question ────────────────────────────────────

const ST_CHECK_ROWS = [
  { key: 'anchor', label: 'Anchor is on the page', setting: 'checkAnchor' },
  { key: 'support', label: 'Anchor settles the answer', setting: 'checkSupport' },
  { key: 'distractor', label: 'No wrong option is defensible', setting: 'checkDistractors' },
  { key: 'numeric', label: 'Numeric answers execute', setting: 'checkNumeric' },
];

async function renderGenerating(host, route, ctx) {
  const session = await stGetSession(route.sessionId);
  if (!session) {
    // A making that ended with nothing: its message; a tab restored for a session that is gone closes.
    if (!stRenderEnded(host, route.sessionId)) await ctx.closeTab();
    return;
  }
  const scope = stSessionScope(session);
  const items = (await stListSessionItems(session.id)) || [];
  if (items.some((i) => i.status === 'pending')) {
    ctx.setRoute({ view: 'session', sessionId: session.id });
    return;
  }
  const materialIds = Array.isArray(scope.materialIds) ? scope.materialIds : [];
  const primary = materialIds.length ? await stGetMaterial(materialIds[0]) : null;
  const concepts = stConceptsInScope((await stListConcepts({ materialIds })) || [], scope);
  const size = Number(stProp(session, 'size', 0)) || Number(cfg('sessionSize', 20)) || 20;
  let modelId = stProp(session, 'model', '');
  if (!modelId) { try { modelId = (await stPickModel(primary)) || ''; } catch { modelId = ''; } }

  const gen = stBlock(host, 'div', 'st-gen');
  // A bank is never written to and its draw asks no model: the screen only
  // bridges the moment its questions are picked, and says just that (no
  // counters of question-making, no Stop).
  const isBank = stFixedScope(scope);
  stBlock(gen, 'div', 'st-gen__t', isBank ? `Opening ${scope.label || session.name}` : `Making questions for ${scope.label || session.name}`);
  const pages = isBank ? 'Question bank' : scope.pageFrom ? `Pages ${scope.pageFrom} to ${scope.pageTo || scope.pageFrom}` : (primary && stProp(primary, 'pageCount', 0) ? `${stProp(primary, 'pageCount', 0)} pages` : (materialIds.length > 1 ? `${materialIds.length} materials` : 'Whole document'));
  const sub = stBlock(gen, 'div', 'st-gen__s');
  const now = isBank ? stBlock(null, 'div', 'st-gen__now') : stBlock(gen, 'div', 'st-gen__now');
  const fill = stBlock(stBlock(isBank ? null : gen, 'div', 'st-gen__bar'), 'span', 'st-gen__fill');
  const line = stBlock(isBank ? null : gen, 'div', 'st-genline');
  const checks = stBlock(isBank ? null : gen, 'div', 'st-checks');
  const checkRow = (key, label) => {
    const ck = stBlock(null, 'div', 'st-ck');
    ck.dataset.check = key;
    const dot = stBlock(ck, 'span', 'st-ck__d st-ck__d--idle');
    stBlock(ck, 'span', '', label);
    return { ck, dot, n: stBlock(ck, 'span', 'st-ck__n', '') };
  };
  const rows = new Map();
  for (const def of ST_CHECK_ROWS) {
    const row = checkRow(def.key, def.label);
    checks.appendChild(row.ck);
    rows.set(def.key, { dot: row.dot, n: row.n, on: cfg(def.setting, true) !== false });
  }
  // Model output that could not be read as a question (unparseable or
  // invalid): not a check, so no running dot, and a row only once it counts.
  const unusable = checkRow('parse', 'Unusable model output');
  const acts = stBlock(gen, 'div', 'st-gen__acts');
  stBlock(acts, 'span', 'st-gen__hint', isBank ? '' : 'The session opens on the first question as soon as it is ready.');
  const stopBtn = isBank ? null : _api.ui.createButton(acts, { id: 'study.generating.stop', label: 'Stop', icon: 'circle-stop', kind: 'ghost', title: 'Stop writing. What is kept stays in the bank.', command: 'study.stopMaking', args: [session.id] });

  const run = stRunFor(session);
  let settling = false;
  const paint = () => {
    if (ctx.disposed() || settling) return;
    const p = run.progress;
    const ready = Math.min(size, run.held);
    sub.textContent = isBank ? 'Picking this session\'s questions from your bank. No model is needed for this.' : `${pages}${concepts.length ? ` · ${concepts.length} ${concepts.length === 1 ? 'concept' : 'concepts'}` : ''}${modelId ? ` · ${modelId}` : ''}`;
    // Before the first question there is no count to draw: the bar follows the run's own steps.
    const total = Number(p.total) || 0;
    fill.style.width = `${total ? Math.min(100, Math.round(((Number(p.done) || 0) / total) * 100)) : 0}%`;
    now.textContent = stRunNowText(p, run);
    const dropped = p.dropped || {};
    const droppedTotal = Object.values(dropped).reduce((a, b) => a + (Number(b) || 0), 0);
    line.replaceChildren();
    const part = (b, rest) => { const s = stBlock(line, 'span', ''); stBlock(s, 'strong', '', b); s.appendChild(document.createTextNode(` ${rest}`)); };
    part(String(Number(p.kept) || 0), 'kept');
    part(String(droppedTotal), 'dropped');
    if (!isBank) part(`${ready} of ${size}`, 'ready');
    part(stElapsedText((run.endedAt || Date.now()) - run.startedAt), 'elapsed');
    // 30-ai reports phases 'map', 'generate', 'check:<key>', 'done',
    // 'stopped', 'failed'; dropped.numeric is null when Python is missing.
    const order = ST_CHECK_ROWS.map((d) => d.key);
    const idx = order.indexOf(String(p.phase || '').replace(/^check:/, ''));
    order.forEach((key, i) => {
      const r = rows.get(key);
      const unavailable = key === 'numeric' && dropped.numeric === null;
      const count = Number(dropped[key]) || 0;
      r.n.textContent = !r.on ? 'off' : unavailable ? 'needs Python' : `${count} dropped`;
      let cls = 'st-ck__d';
      if (!r.on || unavailable) cls += ' st-ck__d--idle';
      else if (idx >= 0 ? i === idx : false) cls += ' st-ck__d--run';
      else if (idx >= 0 ? i > idx : count === 0 && !run.done) cls += ' st-ck__d--idle';
      r.dot.className = cls;
    });
    const parsed = Number(dropped.parse) || 0;
    if (parsed > 0) {
      unusable.n.textContent = `${parsed} dropped`;
      if (!unusable.ck.parentNode) checks.appendChild(unusable.ck);
    } else if (unusable.ck.parentNode) unusable.ck.remove();
    if (stopBtn) stopBtn.disabled = run.done || run.token.cancelled;
    if (run.held > 0 || run.done) void settle();
  };

  // The first question is in the session, or the run is over: the session, or what happened.
  const settle = async () => {
    if (settling || ctx.disposed()) return;
    settling = true;
    try {
      const after = (await stListSessionItems(session.id)) || [];
      if (ctx.disposed()) return;
      if (after.some((i) => i.status === 'pending')) {
        _emitDataChanged();
        ctx.setRoute({ view: 'session', sessionId: session.id });
        return;
      }
      if (!run.done) { settling = false; return; }
      const stopped = !!run.token.cancelled;
      const noModel = stIsNoModel(run.error);
      const unreadable = Number(run.result && run.result.unreadable) || 0;
      const ended = {
        headline: run.error ? (noModel ? 'No model is available.' : 'Could not make questions.')
          : stopped ? 'Stopped before any question was ready.'
          : isBank ? 'This bank has no question to draw.'
          : unreadable ? 'The model\'s replies could not be read.'
          : 'No questions could be made.',
        hint: run.error ? (noModel ? 'Start the model backend, or choose a model in AI Settings, then try again.' : stSentence(stErrText(run.error)))
          : stopped ? 'What was kept stays in the bank.'
          : isBank ? 'A question needs an answer or a rubric to be marked.'
          : unreadable ? `It was asked ${ST_LIST_ASKS} times and never answered with the list it was asked for. Try again, or try another model on the sheet.`
          : `${stUnreadText(run.result && run.result.unread)} Nothing passed the checks. Try another model on the sheet, or a smaller scope.`.trim(),
        stopped,
        retry: !!run.error || !isBank,
        start: { scope, mode: session.mode, answerFormat: stProp(session, 'answerFormat', 'mixed'), model: stProp(session, 'model', ''), numCtx: Number(stProp(session, 'numCtx', 0)) || 0 },
        setup: isBank ? { bankIds: scope.bankIds || [] } : { materialIds, sectionId: scope.sectionIds && scope.sectionIds[0] },
      };
      // A session that never held a question is not kept: no empty row in the sidebar, nothing to reopen.
      _stEnded.set(session.id, ended);
      if (!after.length) await stDeleteSession(session.id);
      if (ctx.disposed()) return;
      stRenderEnded(host, session.id);
    } catch (err) {
      if (ctx.disposed() || stIsStopped(err)) return;
      host.replaceChildren();
      _api.ui.createEmptyState(host, { icon: 'px-study', headline: 'Could not make questions.', hint: stSentence(stErrText(err)) });
    }
  };

  stWatchRun(run, ctx, paint);
  // Try Again on a session that is still there starts a new run: the screen starts over with it.
  const offMaking = bus.on('making', (d) => { if (d && Number(d.sessionId) === Number(session.id) && run.done) ctx.rerender(); });
  ctx.add({ dispose: () => stOff(offMaking) });
  const offRun = bus.on('run', (d) => {
    // Only this session's run: another tab's generation says nothing here.
    if (!d || typeof d !== 'object' || d.sessionId == null || Number(d.sessionId) !== Number(session.id)) return;
    run.onProgress(d);
  });
  ctx.add({ dispose: () => stOff(offRun) });
  paint();
}

// ── The strip beside the questions ──────────────────────────────────────────

/**
 * The making, shown in the session while he answers: what is happening, how
 * many questions are ready of how many are planned, the time elapsed, Stop.
 * Hidden when nothing is being made. A making that failed stays, with its
 * reason and Try Again; one that ended with pages the model could not read
 * stays, saying which (stUnreadText); a draw left short by a restart says so,
 * with Make the Rest. `onFed()` is called whenever the session holds more
 * questions than before, and when the making ends. Returns { live(), failed() }.
 */
function stMakingStrip(host, session, ctx, { before = null, size, onFed }) {
  const strip = stBlock(null, 'div', 'st-making');
  strip.hidden = true;
  const now = stBlock(strip, 'span', 'st-making__now');
  // The count is the part read out as it changes; the words beside it change too often for that.
  const count = _api.ui.createBlock(strip, 'span', { className: 'st-making__n', attrs: { role: 'status' } });
  const time = stBlock(strip, 'span', 'st-making__t');
  // Read out when it appears: pages of the material the model could not read.
  const note = _api.ui.createBlock(strip, 'span', { className: 'st-making__now', attrs: { role: 'status' } });
  const stopBtn = _api.ui.createButton(strip, { id: 'study.making.stop', label: 'Stop', icon: 'circle-stop', kind: 'ghost', size: 'sm', title: 'Stop writing questions. The ones that are ready stay in this session.', command: 'study.stopMaking', args: [session.id] });
  const againBtn = _api.ui.createButton(strip, { id: 'study.making.more', label: 'Try Again', icon: 'refresh-cw', kind: 'ghost', size: 'sm', title: 'Go on writing questions for this session.', command: 'study.makeAgain', args: [session.id] });
  const restBtn = _api.ui.createButton(strip, { id: 'study.making.rest', label: 'Make the Rest', icon: 'refresh-cw', kind: 'ghost', size: 'sm', title: 'Write the questions this session is still short of.', command: 'study.makeAgain', args: [session.id] });
  restBtn.hidden = true;
  host.insertBefore(strip, before);

  let run = null;
  let watch = null;
  let seen = 0;
  // The draw is short and nothing is making it (the app closed mid-making): { held }.
  let short = null;
  const paint = () => {
    if (ctx.disposed()) return;
    restBtn.hidden = !!run || !short;
    if (!run) {
      strip.hidden = !short;
      if (!short) return;
      now.textContent = 'The making of this session did not finish.';
      count.textContent = `${short.held} of ${size} ready`;
      time.textContent = '';
      stopBtn.hidden = true;
      againBtn.hidden = true;
      return;
    }
    const failed = run.done && !!run.error;
    // Pages the model could not read are said once the making ends (asked again next start, or left out).
    const unread = run.done && !failed ? stUnreadText(run.result && run.result.unread) : '';
    strip.hidden = run.done && !failed && !unread;
    strip.classList.toggle('st-making--failed', failed);
    now.textContent = failed ? `No more questions could be made: ${stSentence(stErrText(run.error))}` : unread ? '' : stRunNowText(run.progress, run, { names: false });
    if (note.textContent !== unread) note.textContent = unread;
    const text = `${Math.min(size, run.held)} of ${size} ready`;
    if (count.textContent !== text) count.textContent = text;
    time.textContent = `${stElapsedText((run.endedAt || Date.now()) - run.startedAt)} elapsed`;
    stopBtn.hidden = run.done;
    stopBtn.disabled = run.token.cancelled;
    againBtn.hidden = !failed;
    if (run.held !== seen || run.done) { seen = run.held; onFed(); }
  };
  const attach = (next) => {
    if (!next || next === run) return;
    if (watch) watch.dispose();
    run = next;
    seen = run.held;
    watch = stWatchRun(run, ctx, paint);
    paint();
  };
  attach(stLiveRun(session.id));
  // Try Again or Make the Rest started a new run for this session: the strip follows it.
  const offMaking = bus.on('making', (d) => { if (d && Number(d.sessionId) === Number(session.id)) attach(stLiveRun(session.id)); });
  ctx.add({ dispose: () => stOff(offMaking) });
  // No making, and none ended in this app run (Stop, or one that made all it could): a
  // draw short of its size was cut off by a restart. It says so and offers the rest.
  if (!run && !_stMadeHere.has(Number(session.id)) && !stProp(session, 'finishedAt', 0) && !stFixedScope(stSessionScope(session))) {
    void (async () => {
      const draw = Number(stProp(session, 'refreshes', 0)) || 0;
      const held = ((await stListSessionItems(session.id)) || []).filter((i) => (Number(i.draw) || 0) === draw).length;
      if (ctx.disposed() || run || held >= size) return;
      short = { held };
      paint();
    })().catch(() => { /* the strip stays hidden */ });
  }
  return { live: () => !!run && !run.done, failed: () => (!!run && run.done && !!run.error) || (!run && !!short) };
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 58: WHAT THE PANE READS — rows, scopes, counts and Test marking
// ═══════════════════════════════════════════════════════════════════════════════
//
// The editor pane's helpers that draw nothing: reading a row whichever shape
// it comes in, the questions and concepts a session needs, the sheet's
// counts, and the background marking of a Test. Moved out of 60-pane.js so
// the screens stay in one file a person can read.

/** A field by its camelCase name, falling back to the snake_case column, so
 *  the screens read a row whichever shape 20-data.js hands over. */
function stProp(obj, key, fallback) {
  if (!obj) return fallback;
  if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  const snake = key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  return obj[snake] !== undefined && obj[snake] !== null ? obj[snake] : fallback;
}

/** The session's StScope, parsed when it is still JSON. */
function stSessionScope(session) {
  const raw = stProp(session, 'scope', null) ?? stProp(session, 'scopeJson', null);
  if (raw && typeof raw === 'object') return raw;
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

/** The concepts a scope covers, from the concept list of its materials. */
function stConceptsInScope(concepts, scope) {
  const list = concepts || [];
  if (!scope) return list;
  if (scope.kind === 'chapter' && Array.isArray(scope.sectionIds) && scope.sectionIds.length) {
    // As stConceptsForSections: filed under the chapter, or on its pages (a
    // parent chapter so includes its subsections' concepts).
    const mids = Array.isArray(scope.materialIds) ? scope.materialIds : [];
    const from = Number(scope.pageFrom) || 0, to = Number(scope.pageTo) || from;
    return list.filter((c) => scope.sectionIds.includes(c.sectionId)
      || (from && c.page >= from && c.page <= to && (!mids.length || mids.includes(c.materialId))));
  }
  if ((scope.kind === 'pages' || scope.kind === 'selection') && scope.pageFrom) {
    const to = scope.pageTo || scope.pageFrom;
    return list.filter((c) => c.page >= scope.pageFrom && c.page <= to);
  }
  if (Array.isArray(scope.materialIds) && scope.materialIds.length) return list.filter((c) => scope.materialIds.includes(c.materialId));
  return list;
}

/** The questions a set of session items point at, by id. stListQuestions
 *  filters by material, so the scope's materials come first and the whole
 *  table only when an item's question is still missing (a bank question
 *  not yet mapped to a material). */
async function stQuestionMap(scope, ids) {
  const wanted = new Set(ids);
  const map = new Map();
  const add = (list) => { for (const q of list || []) if (wanted.has(q.id)) map.set(q.id, q); };
  const materialIds = scope && Array.isArray(scope.materialIds) && scope.materialIds.length ? scope.materialIds : undefined;
  add(await stListQuestions({ materialIds, includeHidden: true }));
  if (map.size < wanted.size && materialIds) add(await stListQuestions({ includeHidden: true }));
  return map;
}

/** The concepts a session's screens need: the scope's materials' concepts
 *  plus every concept its questions point at that lies outside them (a
 *  bank's concepts live under a hidden material stListMaterials leaves out). */
async function stSessionConcepts(materialIds, questions) {
  const list = materialIds && materialIds.length ? ((await stListConcepts({ materialIds })) || []) : [];
  const have = new Set(list.map((c) => c.id));
  const missing = [...new Set([...(questions ? questions.values() : [])].map((q) => Number(q && q.conceptId) || 0))].filter((id) => id > 0 && !have.has(id));
  if (missing.length) list.push(...(((await stListConcepts({ ids: missing })) || []).filter((c) => !have.has(c.id))));
  return list;
}

function stFmtK(n) {
  const v = Number(n) || 0;
  if (!v) return '';
  return v >= 1024 ? `${Math.round(v / 1024)}K` : String(v);
}

/** An error's message as text. */
function stErrText(err) {
  return String(err && err.message ? err.message : (err || 'Unknown error'));
}

/** Text as a sentence: a period added only when it has no closing mark. */
function stSentence(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  return /[.!?…:]$/.test(t) ? t : `${t}.`;
}

/** True once an item has an answer in, marked or not (Test's 'answered'). */
function stItemAnswered(item) {
  const s = item && item.status;
  return s === 'right' || s === 'wrong' || s === 'answered';
}

/** A multiple-choice question answered as typed (Test): the right option is
 *  the reference answer and, without a rubric, the one point to hit. A copy
 *  with id 0, so grading never writes a derived rubric back onto it. */
function stTestQuestion(q) {
  if (!q || q.format !== 'mc') return q;
  const options = Array.isArray(q.options) ? q.options : [];
  const answer = String(options[Number(q.answer)] !== undefined ? options[Number(q.answer)] : (q.answer ?? ''));
  const rubric = Array.isArray(q.rubric) && q.rubric.length ? q.rubric : [{ text: answer, required: true }];
  return { ...q, id: 0, format: 'short', answer, rubric };
}

/** Grade a typed answer. stGradeTyped grades numeric, cloze and formula
 *  answers mechanically and the rest against the rubric; it returns the
 *  rubric it marked against, which is the one the points are drawn from. */
async function stGradeTypedResult(q, text, { modelId = '', numCtx = 0 } = {}) {
  const g = await stGradeTyped(stTestQuestion(q), text, { modelId, numCtx });
  const rubric = Array.isArray(g && g.rubric) && g.rubric.length ? g.rubric : (Array.isArray(q.rubric) ? q.rubric : []);
  const rating = g && g.rating != null ? Number(g.rating) : AGAIN;
  const verdict = g && g.verdict ? g.verdict : null;
  const label = (g && g.label) || (verdict ? stVerdictLabel(verdict, rubric) : (rating >= GOOD ? 'Correct' : 'Not quite'));
  return { rating, verdict, label, rubric };
}

/** The verdict as stored on the item: the points plus the rubric they were
 *  marked against, the label and the rating, so review shows it as marked. */
function stStoredVerdict(result) {
  if (!result || !result.verdict) return null;
  return { ...result.verdict, rubric: result.rubric, label: result.label, rating: result.rating };
}

// Test marking runs in the background, one answer at a time (a local model
// grades better without a queue of parallel calls). Per session: the chain
// and the promise of every item still being marked, so the results screen
// can wait for exactly those. Module state, so a pane rebuild loses nothing.
const _stGrades = new Map(); // sessionId → { chain, pending: Map<itemId, Promise> }

function stGradeStateFor(sessionId) {
  let g = _stGrades.get(sessionId);
  if (!g) { g = { chain: Promise.resolve(), pending: new Map() }; _stGrades.set(sessionId, g); }
  return g;
}

/** The marking promises still open for a session. */
function stPendingGrades(sessionId) {
  const g = _stGrades.get(sessionId);
  return g ? [...g.pending.values()] : [];
}

/** Queue one Test answer for marking; returns its promise (never rejects). */
function stQueueTestGrade(sessionId, item, q, { modelId = '', numCtx = 0 } = {}) {
  const g = stGradeStateFor(sessionId);
  if (g.pending.has(item.id)) return g.pending.get(item.id);
  const token = stActivation();
  const job = g.chain
    .then(() => stMarkTestAnswer(sessionId, item, q, { modelId, numCtx, token }))
    .catch((err) => { if (stIsCurrent(token) && !stIsStopped(err)) console.warn('[Study] marking failed:', err); });
  g.chain = job;
  g.pending.set(item.id, job);
  void job.then(() => {
    g.pending.delete(item.id);
    if (!g.pending.size && _stGrades.get(sessionId) === g) _stGrades.delete(sessionId);
  });
  return job;
}

/** Mark one recorded Test answer and write it back as Practice would have. */
async function stMarkTestAnswer(sessionId, item, q, { modelId, numCtx, token = stActivation() }) {
  // Each wait may end with Study turned off (or off and on again): then the
  // answer stays as recorded and the next results screen marks it.
  const live = () => stIsCurrent(token);
  if (!live()) return;
  const typed = String(item.typed || '');
  let result;
  try {
    result = await stGradeTypedResult(q, typed, { modelId, numCtx });
  } catch (err) {
    if (!live()) return;
    // Not counted either way: skipped, with the reason kept for review.
    await stAnswerItem(item.id, { status: 'skipped', verdict: { note: `Could not mark this answer: ${stSentence(stErrText(err))}`, ungraded: true } }, stNow());
    item.status = 'skipped';
    bus.emit('session', { sessionId, itemId: item.id, status: 'skipped' });
    return;
  }
  if (!live()) return;
  const ok = result.rating >= GOOD;
  const status = ok ? 'right' : 'wrong';
  const now = stNow();
  const fmt = item.formatUsed || 'short';
  await stAnswerItem(item.id, { status, verdict: stStoredVerdict(result) }, now);
  if (!live()) return;
  await stLogAnswer({ questionId: q.id, conceptId: q.conceptId, sessionId, formatUsed: fmt, correct: ok ? 1 : 0, rating: result.rating, retried: 0 }, now);
  const concept = Number(q.conceptId) > 0 ? await stGetConcept(q.conceptId) : null;
  if (!live()) return;
  if (concept) await stUpdateConcept(stApplyAnswer(concept, { correct: ok, rating: result.rating, formatUsed: fmt, retried: 0 }, now));
  item.status = status;
  bus.emit('session', { sessionId, itemId: item.id, status });
}

/** Results of a Test: queue every recorded answer not yet marked and not in
 *  the queue (the app closed mid-marking). Returns the open promises. */
function stEnsureTestGrades(sessionId, items, questions, opts) {
  const g = _stGrades.get(sessionId);
  for (const it of items || []) {
    if (it.status !== 'answered') continue;
    if (g && g.pending.has(it.id)) continue;
    const q = questions.get(it.questionId);
    if (q) stQueueTestGrade(sessionId, it, q, opts);
  }
  return stPendingGrades(sessionId);
}

/** Usable questions in a scope: the pipeline's count when it is there, else
 *  the scope's materials' questions filtered by the scope (the same rule as
 *  stSessionNeedsGeneration, so the sheet and the start agree). */
async function stCountScopeQuestions(scope) {
  try {
    if (typeof stScopeQuestionCount === 'function') return Number(await stScopeQuestionCount(scope)) || 0;
  } catch { /* fall through */ }
  try {
    if (scope && scope.kind === 'bank') return ((await stFixedScopeQuestions(scope)) || []).filter((q) => !q.hidden).length;
    const materialIds = Array.isArray(scope && scope.materialIds) ? scope.materialIds : [];
    const [questions, concepts] = await Promise.all([
      stListQuestions({ materialIds }),
      materialIds.length ? stListConcepts({ materialIds }) : Promise.resolve([]),
    ]);
    return stQuestionsInScope(questions || [], concepts || [], scope, stNow(), Number(cfg('staleDays', 14)) || 14).length;
  } catch { return 0; }
}

/** What the sheet's one count line says: concepts, how many clean, and the questions in the bank or still to make. */
function stSetupCountText({ mode, concepts, clean, questions, size }) {
  const prefix = concepts ? `${concepts} ${concepts === 1 ? 'concept' : 'concepts'}, ${clean} clean` : '';
  if (mode === 'learn') return prefix || 'No concepts yet; Learn maps them first.';
  const join = (rest) => (prefix ? `${prefix} · ${rest}` : rest);
  if (questions >= size) return join(`${questions} questions in the bank`);
  if (questions > 0) return join(`${questions} questions in the bank, ${size - questions} more will be made first`);
  return prefix ? `${prefix} · no questions yet, ${size} will be made first` : `No questions yet, ${size} will be made first.`;
}

/** Where a bank's questions came from, in a few words. */
function stBankOriginText(bank, questions) {
  if (bank && bank.kind === 'report') return "examiner's report";
  if (bank && bank.kind === 'provider') return 'from another tool';
  if (bank && bank.kind === 'subject') return 'from its Questions database';
  const counts = new Map();
  for (const q of questions || []) counts.set(q.origin, (counts.get(q.origin) || 0) + 1);
  let top = '', n = -1;
  for (const [k, v] of counts) if (v > n) { top = k; n = v; }
  if (top === 'exam') return bank && bank.exam ? `${bank.exam}${bank.sitting ? ` ${bank.sitting}` : ''}` : 'past exams';
  if (top === 'rising-fellow') return 'Rising Fellow';
  return 'imported';
}

/** The models api.lm offers and the chat's active one. */
async function stSheetModels() {
  let models = [];
  let activeModel = '';
  if (_api.lm) {
    try { models = (await _api.lm.getModels()) || []; } catch { models = []; }
    try { activeModel = typeof _api.lm.getActiveModel === 'function' ? (_api.lm.getActiveModel() || '') : ''; } catch { activeModel = ''; }
  }
  return { models, activeModel };
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 60: EDITOR PANE — setup, generation, session, results, review, learn
// ═══════════════════════════════════════════════════════════════════════════════
//
// A place (Home, a subject, its Progress and Plan, a unit, Weak Spots, Marked)
// is drawn here for Study's one place tab (68-places.js); a thing keeps a tab
// of its own: a session ('session-<id>'), a Learn page ('learn-<m>-<s>'), and
// the setup sheet ('setup') and the other sheets, dialogs. The pane renders by
// route (spec §9); stOpenPane sends a place to the places point and a thing to
// its tab, focused when open (the live pane takes the 'parallx.study.route'
// event) or opened with the route pending. Session state is in the database
// after every answer, so a closed tab reopens where it was.

let _stPendingRoute = null; // consumed by the editor pane on first render

function _stTakePendingRoute() {
  const r = _stPendingRoute;
  _stPendingRoute = null;
  return r;
}

/** The tab a route lives in (spec §0b). */
function stRouteInstanceId(route) {
  if (!route) return 'setup';
  if (route.view === 'setup') return 'setup';
  if (route.view === 'home') return 'home';
  if (route.view === 'newSubject') return 'new-subject';
  if (route.view === 'subject') return `subject-${Number(route.subjectId) || 0}`;
  if (route.view === 'weak' || route.view === 'marked') return route.view;
  if (route.view === 'progress') return `progress-${Number(route.subjectId) || 0}`;
  if (route.view === 'unit') return stUnitInstanceId(route.subjectId, route.rowId);
  if (route.view === 'newPlan') return `new-plan-${Number(route.subjectId) || 0}`;
  if (route.view === 'plan') return `plan-${Number(route.planId) || 0}`;
  if (route.view === 'learn') return `learn-${route.materialId}-${route.sectionId || 0}`;
  return `session-${route.sessionId}`;
}

/** The route a rebuilt pane starts from when no pending route was handed to
 *  it (a tab switch or a workspace restore): the tab's own instance id. The
 *  session route itself decides between session and results by the row. */
function stRouteFromInstanceId(instanceId) {
  const id = String(instanceId || '');
  let m = /^session-(\d+)$/.exec(id);
  if (m) return { view: 'session', sessionId: Number(m[1]) };
  m = /^learn-(\d+)-(\d+)$/.exec(id);
  if (m) return { view: 'learn', materialId: Number(m[1]), sectionId: Number(m[2]) };
  if (id === 'home') return { view: 'home' };
  if (id === 'new-subject') return { view: 'newSubject' };
  m = /^progress-(\d+)$/.exec(id);
  if (m) return { view: 'progress', subjectId: Number(m[1]) };
  m = /^unit-(\d+)-(.+)$/.exec(id);
  if (m) return { view: 'unit', subjectId: Number(m[1]), rowId: m[2] };
  m = /^new-plan-(\d+)$/.exec(id);
  if (m) return { view: 'newPlan', subjectId: Number(m[1]) };
  m = /^plan-(\d+)$/.exec(id);
  if (m) return { view: 'plan', planId: Number(m[1]) };
  return { view: 'setup', materialIds: [] };
}

async function stRouteTitle(route) {
  try {
    if (route.view === 'home') return 'Study';
    if (route.view === 'setup') return 'New Session';
    if (route.view === 'newSubject') return 'New Subject';
    if (route.view === 'progress') {
      const st = _stSubjects.get(Number(route.subjectId));
      return st ? `${st.subject.name} Progress` : 'Progress';
    }
    if (route.view === 'unit') {
      const s = stSubjectsShown().find((x) => x.id === Number(route.subjectId));
      const u = s ? s.units.find((x) => x.rowId === route.rowId) : null;
      return s && u ? `${s.name} · ${u.name}` : 'Unit';
    }
    if (route.view === 'newPlan') return 'New Plan';
    if (route.view === 'plan') {
      const st = _stPlans.get(Number(route.planId));
      if (st) return st.plan.name;
      const row = await db.get('SELECT name FROM st_plans WHERE id = ?', [Number(route.planId) || 0]);
      return row ? String(row.name) : 'Plan';
    }
    if (route.view === 'learn') {
      const material = await stGetMaterial(route.materialId);
      let title = material ? material.label : 'Learn';
      if (route.sectionId) {
        const section = ((await stListSections(route.materialId)) || []).find((s) => s.id === route.sectionId);
        if (section) title = section.title;
      }
      return `Learn · ${stTruncate(title, 40)}`;
    }
    const session = await stGetSession(route.sessionId);
    return session ? `Study · ${stTruncate(session.name, 40)}` : 'Study';
  } catch { return 'Study'; }
}

/** Open or focus the tab for a route. Copied from openFlashcards: the route
 *  is stashed first on every path, because an open tab does not imply a live
 *  pane (the workbench builds panes lazily and drops them on restore). */
async function stOpenPane(route) {
  if (!route || !route.view) return;
  if (stPlaceOfRoute(route) && stPlacesOn()) return stOpenPlace(route);
  _stPendingRoute = route;
  const instanceId = stRouteInstanceId(route);
  try {
    const existing = (_api.editors.openEditors || []).find((e) =>
      typeof e?.id === 'string' && e.id.endsWith(`:study:${instanceId}`));
    if (existing) {
      await _api.editors.focusEditor(existing.id);
      document.dispatchEvent(new CustomEvent('parallx.study.route', { detail: route }));
      return;
    }
  } catch { /* fall through to a fresh open */ }
  await _api.editors.openEditor({
    typeId: 'study',
    title: await stRouteTitle(route),
    iconHtml: ST_ICON_HTML,
    instanceId,
  });
}

function stOpenSetup(partial) {
  const p = partial || {};
  stNoteSheetOpener();
  const route = { view: 'setup', materialIds: Array.isArray(p.materialIds) ? p.materialIds.slice() : [] };
  if (Array.isArray(p.bankIds) && p.bankIds.length) route.bankIds = p.bankIds.slice();
  for (const k of ['unit', 'result', 'sectionId', 'pageFrom', 'pageTo', 'selectionText', 'selectionPage']) if (p[k] != null) route[k] = p[k];
  return stOpenPane(route);
}

// ── Small helpers shared by the screens ─────────────────────────────────────

/** Markdown (and LaTeX) through the kit; a text node when the kit is absent. */
function stMd(text) {
  const s = String(text ?? '');
  try {
    if (_api.ui && typeof _api.ui.renderMarkdown === 'function') return _api.ui.renderMarkdown(s);
  } catch { /* fall through */ }
  return document.createTextNode(s);
}

function stSetLabel(btn, text) {
  const l = btn.querySelector('.px-btn__label');
  if (l) l.textContent = text; else btn.textContent = text;
}

/** Resolves after the node's animation ends, or after timeoutMs when no
 *  animationend arrives (reduced motion, a detached node, jsdom). */
function stAfterAnimation(node, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    let timer = 0;
    const fin = () => {
      if (done) return;
      done = true;
      node.removeEventListener('animationend', fin);
      clearTimeout(timer);
      resolve();
    };
    node.addEventListener('animationend', fin);
    timer = setTimeout(fin, timeoutMs);
  });
}

/** What the eyebrow says of a bank question's origin beside its label. What
 *  it is graded against (a report, points from its answer) is not said. */
function stRubricOriginText(q) {
  if (q.origin === 'rising-fellow') return 'Rising Fellow';
  if (q.origin === 'provider' && q.originLabel) return '';
  return '';
}

function stSourceLabel(q) {
  return q.rubricOrigin === 'report' ? 'Show Report' : 'Show Source';
}

function stPageLabel(q, page) {
  const prefix = q.rubricOrigin === 'report' ? 'Report p.' : 'p.';
  return page ? `${prefix} ${page}` : 'Source';
}

/** Append the anchor quote with the warning rule and the page link. A
 *  question with no anchor (most imported ones) shows none; Show Source in
 *  the actions still opens what it came from. */
function stAppendQuote(parent, q, quote, page, onOpen) {
  if (!quote) return;
  const box = el('div', 'st-quote');
  box.appendChild(el('span', 'st-quote__text', `“${quote}”`));
  if (page || q.sourceUri || q.providerId) {
    const pg = el('button', 'st-quote__pg');
    pg.type = 'button';
    pg.textContent = `${stPageLabel(q, page)} ↗`;
    pg.title = 'Open beside the session (S)';
    pg.addEventListener('click', () => onOpen());
    box.appendChild(pg);
  }
  parent.appendChild(box);
}

/** The session toolbar: scope line, optional strand host, the close button. */
function stToolbar(host, { name, meta, strand, closeTitle, onClose }) {
  const tb = el('div', 'st-sess-tb');
  const scope = el('span', 'st-sess-tb__scope', `${name} `);
  if (meta) scope.appendChild(el('span', 'm', `· ${meta}`));
  tb.appendChild(scope);
  tb.appendChild(el('span', 'st-sp'));
  let strandEl = null;
  if (strand) {
    strandEl = el('div', 'st-strand');
    strandEl.setAttribute('role', 'img');
    tb.appendChild(strandEl);
  }
  if (onClose) _api.ui.createIconButton(tb, { id: 'study.close', icon: 'x', title: closeTitle || 'Close', size: 'sm', onClick: () => void onClose() });
  host.appendChild(tb);
  return { tb, strand: strandEl };
}

/** A state → class for the results coverage bar. */
function stCovClass(state) {
  if (state === 'clean') return 'c';
  if (state === 'weak') return 'w';
  return 'n';
}

/** A scope's label and the Start-time StScope from the sheet's choices. */
function stBuildScope(st, materials, sections, route) {
  const primary = materials[0];
  if (st.kind === 'chapter') {
    const s = sections.find((x) => x.id === st.sectionId) || sections[0];
    return {
      kind: 'chapter', materialIds: [primary.id], sectionIds: s ? [s.id] : [],
      pageFrom: s ? stProp(s, 'pageFrom', 0) : 0, pageTo: s ? stProp(s, 'pageTo', 0) : 0,
      label: `${stTruncate(primary.label, 32)} · ${s ? stTruncate(s.title, 40) : 'chapter'}`,
    };
  }
  if (st.kind === 'pages') {
    const from = Math.max(1, Number(st.pageFrom) || 1);
    const to = Math.max(from, Number(st.pageTo) || from);
    return { kind: 'pages', materialIds: [primary.id], pageFrom: from, pageTo: to, label: `${stTruncate(primary.label, 32)} · pp. ${from}–${to}` };
  }
  if (st.kind === 'selection') {
    const page = Number(route.selectionPage) || 0;
    return {
      kind: 'selection', materialIds: [primary.id], selectionText: route.selectionText || '', selectionPage: page,
      pageFrom: page, pageTo: page, label: `${stTruncate(primary.label, 32)} · ${page ? `p. ${page}` : 'selection'}`,
    };
  }
  if (st.kind === 'materials') {
    return { kind: 'materials', materialIds: materials.map((m) => m.id), label: materials.map((m) => stTruncate(m.label, 20)).join(' + ') };
  }
  return { kind: 'document', materialIds: [primary.id], label: primary.label };
}

// ── Answers and marking shared by the session, results and review ──────────

/** A registry icon in a span: one of the two elements the kit has no call for. */
function stIconEl(parent, className, id, size) {
  const span = stBlock(parent, 'span', className || null);
  span.innerHTML = icon(id, size);
  return span;
}

/** A multi-line text field, declared to the scene: the other element the kit has no call for. */
function stTextArea(parent, className, value, id, label) {
  const field = el('textarea', className);
  field.value = String(value ?? '');
  stDeclare(field, id, label);
  field.setAttribute('aria-label', label);
  if (parent) parent.appendChild(field);
  return field;
}

/** The rubric points, hit / partial / miss, landing one after another. */
function stRubricEl(rubric, points) {
  const rub = stBlock(null, 'div', 'st-rub');
  // "required" tells points apart; on a rubric where every point is, it would only repeat.
  const mixed = (rubric || []).some((p) => p && p.required) && (rubric || []).some((p) => !(p && p.required));
  (rubric || []).forEach((p, i) => {
    const status = (points && points[i] && points[i].status) || 'miss';
    const pt = stBlock(rub, 'div', `st-rub__pt st-rub__pt--${status}`);
    pt.style.setProperty('--st-i', String(i));
    stIconEl(pt, 'st-rub__g', status === 'hit' ? 'check' : status === 'partial' ? 'minus' : 'x', 12);
    const body = stBlock(pt, 'span', 'st-rub__text');
    body.appendChild(stMd(p && p.text));
    if (mixed && p && p.required) stBlock(body, 'span', 'st-rub__req', 'required');
  });
  return rub;
}

/** One answered item in the review layout: the stem, the answer given, the
 *  verdict with its rubric points, the right answer and the anchor. */
function stReviewItemEl(item, q, c, n) {
  const box = el('div', 'st-review__item');
  box.dataset.status = item.status || 'pending';
  const eyebrow = el('div', 'st-eyebrow');
  eyebrow.appendChild(el('span', 'st-eyebrow__src', `${n}.`));
  eyebrow.appendChild(el('span', 'st-eyebrow__cpt', c ? c.title : (q.originLabel || 'Question')));
  if (item.draw) { eyebrow.appendChild(el('span', 'st-eyebrow__dot')); eyebrow.appendChild(el('span', 'st-eyebrow__src', `draw ${Number(item.draw) + 1}`)); }
  box.appendChild(eyebrow);
  const stem = el('div', 'st-review__stem');
  stem.appendChild(stMd(q.stem));
  box.appendChild(stem);
  const fmt = item.formatUsed || q.format;
  const options = Array.isArray(q.options) ? q.options : [];
  let yours = '';
  if (fmt === 'mc') { const i = Number(item.chosen); yours = item.chosen !== '' && item.chosen != null && options[i] !== undefined ? options[i] : ''; }
  else yours = item.typed || '';
  const yoursEl = el('div', `st-review__ans st-review__ans--${item.status === 'right' ? 'ok' : item.status === 'wrong' ? 'no' : 'skip'}`);
  yoursEl.appendChild(el('span', 'st-review__lab', 'Your answer'));
  if (yours) yoursEl.appendChild(stMd(yours)); else yoursEl.appendChild(document.createTextNode(item.status === 'skipped' ? 'skipped' : 'no answer'));
  if (item.retried) yoursEl.appendChild(el('span', 'st-review__lab', ' · retried'));
  box.appendChild(yoursEl);

  // The verdict of a typed answer, as it was marked, point by point.
  const v = item.verdict && typeof item.verdict === 'object' ? item.verdict : null;
  if (item.status === 'answered') {
    box.appendChild(el('div', 'st-review__v', 'Marking…'));
  } else if (fmt !== 'mc' && v && Array.isArray(v.points)) {
    const rubric = Array.isArray(v.rubric) && v.rubric.length ? v.rubric : (Array.isArray(q.rubric) ? q.rubric : []);
    const ok = item.status === 'right';
    const line = el('div', `st-review__v st-review__v--${ok ? 'ok' : 'no'}`);
    line.appendChild(el('span', '', v.label || (rubric.length ? stVerdictLabel(v, rubric) : (ok ? 'Correct' : 'Not quite'))));
    if (v.rating) {
      const g = el('span', 'st-fb__grade');
      g.appendChild(document.createTextNode('· counts as '));
      g.appendChild(el('b', '', stRatingWord(Number(v.rating))));
      line.appendChild(g);
    }
    box.appendChild(line);
    if (rubric.length) box.appendChild(stRubricEl(rubric, v.points));
  }
  const shownRubric = v && Array.isArray(v.rubric) && v.rubric.length ? v.rubric : (Array.isArray(q.rubric) ? q.rubric : []);
  const restates = fmt !== 'mc' && v && Array.isArray(v.points) && stNoteRestatesPoint(v.note, shownRubric, v.points);
  if (v && v.note && !restates) {
    const note = el('div', 'st-fb__why');
    note.appendChild(stMd(v.note));
    box.appendChild(note);
  }

  const rightEl = el('div', 'st-review__ans');
  rightEl.appendChild(el('span', 'st-review__lab', 'Right answer'));
  const rightText = q.format === 'mc' ? (options[Number(q.answer)] !== undefined ? options[Number(q.answer)] : String(q.answer)) : String(q.answer || '');
  rightEl.appendChild(stMd(rightText));
  box.appendChild(rightEl);
  stAppendQuote(box, q, q.sourceQuote, q.sourcePage, () => void stShowSource(q));
  return box;
}

// ── The pane ────────────────────────────────────────────────────────────────

function createEditorPane(container, input) {
  injectStyles();
  const pendingRoute = (input && input.route) || _stTakePendingRoute();
  const instanceId = input && input.instanceId ? input.instanceId : stRouteInstanceId(pendingRoute);
  const state = {
    route: pendingRoute || stRouteFromInstanceId(instanceId),
    disposed: false,
    explicitRoute: !!pendingRoute,
  };

  const root = el('div', 'st-root');
  root.tabIndex = 0;
  root.setAttribute('aria-label', 'Study');
  container.appendChild(root);

  let viewDisposables = [];
  const disposeView = () => {
    for (const d of viewDisposables) { try { d.dispose(); } catch { /* noop */ } }
    viewDisposables = [];
  };

  const ctx = {
    root,
    input,
    setRoute,
    add: (d) => { viewDisposables.push(d); },
    disposed: () => state.disposed,
    rerender: () => { if (!state.disposed) void render(); },
    closeTab: async () => {
      try { if (input && input.id && _api.editors && typeof _api.editors.closeEditor === 'function') await _api.editors.closeEditor(input.id); } catch { /* noop */ }
    },
  };

  let rendering = false, renderQueued = false;
  const render = async () => {
    if (rendering) { renderQueued = true; return; }
    rendering = true;
    const token = stActivation();
    try {
      do {
        renderQueued = false;
        if (state.disposed || !stIsCurrent(token)) return;
        disposeView();
        root.innerHTML = '';
        const route = state.route;
        try {
          const draw = stViewRenderer(route.view);
          if (draw) await draw(root, route, ctx);
          else await renderSetup(root, { view: 'setup', materialIds: [] }, ctx);
        } catch (err) {
          if (state.disposed) return;
          // Study turned off under the view: the pane is going, nothing to say.
          if (!stIsCurrent(token) || stIsStopped(err)) return;
          // Error boundary, as the Flashcards pane: a view that throws says so.
          root.innerHTML = '';
          const box = el('div', 'st-error');
          box.appendChild(el('div', 'st-error__t', 'Study could not open this view.'));
          box.appendChild(el('div', '', String(err && err.message ? err.message : err)));
          const acts = el('div', 'st-row');
          _api.ui.createButton(acts, { id: 'study.retry', label: 'Retry', icon: 'refresh-cw', onClick: () => void render() });
          box.appendChild(acts);
          root.appendChild(box);
        }
      } while (renderQueued && !state.disposed);
    } finally {
      rendering = false;
    }
  };

  function setRoute(route) {
    if (JSON.stringify(route) === JSON.stringify(state.route)) return;
    state.route = route;
    state.explicitRoute = true;
    bus.emit('route', route);
    void render();
  }

  const onRouteEvent = (e) => {
    if (!root.isConnected) return;
    const route = e.detail;
    if (!route || !route.view) return;
    // Only the pane whose tab the route names navigates; several Study tabs
    // can be open at once, one per session.
    if (stRouteInstanceId(route) !== instanceId) return;
    _stTakePendingRoute();
    setRoute(route);
  };
  document.addEventListener('parallx.study.route', onRouteEvent);

  bus.emit('route', state.route);
  void render();

  return {
    dispose() {
      state.disposed = true;
      disposeView();
      document.removeEventListener('parallx.study.route', onRouteEvent);
      root.remove();
    },
    saveViewState() {
      return { route: state.route };
    },
    restoreViewState(saved) {
      if (state.disposed || !saved || !saved.route || !saved.route.view) return;
      if (state.explicitRoute) return;
      setRoute(saved.route);
      state.explicitRoute = false;
    },
  };
}

// ── Setup sheet ─────────────────────────────────────────────────────────────

/** The scrim, the sheet and its header; returns the body to fill. */
function stSheetFrame(host, ctx, subtitle, { title = 'Study' } = {}) {
  host.appendChild(el('div', 'st-scrim'));
  const sheet = el('div', 'st-sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', title);
  host.appendChild(sheet);
  const hd = el('div', 'st-sheet__hd');
  const titles = el('div', '');
  titles.appendChild(el('h3', 'st-sheet__title', title));
  const sub = el('div', 'st-sheet__sub', subtitle);
  sub.title = subtitle;
  titles.appendChild(sub);
  hd.appendChild(titles);
  _api.ui.createIconButton(hd, { id: 'study.sheet.close', icon: 'x', title: 'Cancel', size: 'sm', onClick: () => void ctx.closeTab() });
  sheet.appendChild(hd);
  const bd = stBlock(sheet, 'div', 'st-sheet__bd');
  // A dialog: it takes the focus when it opens, and Esc closes it (a menu open over it closes first, on its own).
  sheet.tabIndex = -1;
  const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); void ctx.closeTab(); } };
  host.addEventListener('keydown', onKey);
  ctx.add({ dispose: () => host.removeEventListener('keydown', onKey) });
  // Modal while it is up: Tab stays among its controls. Closed (its tab gone, not drawn again), the focus goes back to what opened it.
  ctx.add(_api.ui.keepTabInside(sheet, host));
  ctx.add({ dispose: () => { if (ctx.disposed()) stRefocusSubjectOpener(); } });
  setTimeout(() => { if (!ctx.disposed() && sheet.isConnected && !sheet.contains(document.activeElement)) sheet.focus(); }, 0);
  return { sheet, bd };
}

/** Mode and Answer: one row (two aligned rows when the sheet is narrow).
 *  Test is answered by typing, so it locks Answer on Type; a bank with no
 *  multiple-choice question cannot be answered by choosing. */
function stModeAnswerRow(bd, ctx, st, { modes, noChoose = false, onChange }) {
  const row = el('div', 'st-ma');
  const modePair = el('div', 'st-ma__pair');
  modePair.appendChild(el('span', 'st-row__lab', 'Mode'));
  row.appendChild(modePair);
  const answerPair = el('div', 'st-ma__pair');
  answerPair.appendChild(el('span', 'st-row__lab st-row__lab--inline', 'Answer'));
  row.appendChild(answerPair);
  let answerSeg = null;
  const sync = () => {
    if (!answerSeg) return;
    const test = st.mode === 'test';
    if (test || (noChoose && st.answer === 'choose')) { st.answer = 'type'; answerSeg.value = 'type'; }
    for (const btn of answerSeg.element.querySelectorAll('[data-value]')) {
      const v = btn.dataset.value;
      const why = test && v !== 'type' ? 'Test is answered by typing.'
        : noChoose && v === 'choose' ? 'This bank has no multiple-choice questions.' : '';
      btn.disabled = !!why;
      if (why) btn.title = why; else btn.removeAttribute('title');
    }
  };
  const modeSeg = _api.ui.createSegmented(modePair, { id: 'study.setup.mode',
    ariaLabel: 'Mode', items: modes, value: st.mode,
    onChange: (v) => { st.mode = v; sync(); onChange(); },
  });
  modeSeg.element.title = modes.some((m) => m.value === 'learn')
    ? 'Practice marks as you go and lets you retry. Test is typed answers, no retry, results at the end. Learn is the chapter in a page.'
    : 'Practice marks as you go and lets you retry. Test is typed answers, no retry, results at the end.';
  ctx.add(modeSeg);
  answerSeg = _api.ui.createSegmented(answerPair, { id: 'study.setup.answer',
    ariaLabel: 'Answer format',
    items: [{ value: 'choose', label: 'Choose' }, { value: 'type', label: 'Type' }, { value: 'mixed', label: 'Mixed' }],
    value: st.answer,
    onChange: (v) => { st.answer = v; onChange(); },
  });
  answerSeg.element.title = 'Mixed starts on choices and moves a concept to typing once it has been answered right.';
  ctx.add(answerSeg);
  bd.appendChild(row);
  sync();
  return { modeSeg, answerSeg };
}

/** The controls of a setup sheet that take Enter themselves: Enter there is theirs, anywhere else in the sheet it starts. */
const ST_SHEET_OWN_ENTER = 'button, [role="button"], [role="radio"], [role="checkbox"], [role="switch"], [role="tab"], [role="option"], [role="menuitem"], [role="combobox"], a[href], summary, select, textarea, [contenteditable]:not([contenteditable="false"])';

/** The footer: the model line on the left (a kit ghost button with its
 *  chevron), Cancel and Start on the right. Enter in the sheet does what
 *  Start does. */
function stSheetFooter(sheet, ctx, { models, activeModel, st, onPrefs, onStart }) {
  const ft = el('div', 'st-sheet__ft');
  const mdlBtn = _api.ui.createButton(ft, {
    label: '', icon: 'px-ai-mark', kind: 'ghost', size: 'sm',
    title: 'The model that writes and grades, and its context window',
    onClick: () => openMenu(),
  });
  mdlBtn.classList.add('st-sheet__mdl');
  const chev = el('span', 'st-sheet__chev');
  chev.innerHTML = icon('chevron-down', 12);
  mdlBtn.appendChild(chev);
  const acts = el('span', 'st-sheet__acts');
  _api.ui.createButton(acts, { id: 'study.setup.cancel', label: 'Cancel', kind: 'ghost', onClick: () => void ctx.closeTab() });
  const startBtn = _api.ui.createButton(acts, { id: 'study.setup.start', label: 'Start', kind: 'primary', onClick: () => void onStart() });
  ft.appendChild(acts);
  sheet.appendChild(ft);
  // Enter starts, with the focus anywhere in the sheet but on a control that takes Enter itself (a button, a choice, a
  // multi-line field). A key held down from the press that opened the sheet starts nothing.
  const onEnter = (e) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const at = e.target && typeof e.target.closest === 'function' ? e.target : null;
    if (!at || at.closest(ST_SHEET_OWN_ENTER) || startBtn.disabled) return;
    e.preventDefault();
    void onStart();
  };
  sheet.addEventListener('keydown', onEnter);
  ctx.add({ dispose: () => sheet.removeEventListener('keydown', onEnter) });

  // A choice left at its default falls back to Settings first (stPickModel,
  // stContextSettingFor), so the line and the menu name what a run will use.
  const setModel = String(cfg('aiModel', '') || '').trim();
  const setContext = Number(cfg('generationContext', 0)) || 0;
  const effectiveModel = () => st.model || setModel || activeModel || (models[0] ? models[0].id : '');
  const modelName = (id) => { const m = models.find((x) => x.id === id); return m ? (m.displayName || m.id) : (id || 'No model'); };
  const paintModel = () => {
    const ctx = st.contextSetting || setContext;
    const ctxLabel = ctx ? `${stFmtK(ctx)} context` : 'Auto context';
    stSetLabel(mdlBtn, `${modelName(effectiveModel())} · ${ctxLabel}`);
  };
  const pick = (patch) => { Object.assign(st, patch); paintModel(); void onPrefs(); };
  // Model and context are set together: every choice keeps the menu open,
  // and a model redraws it, since its maximum decides the sizes offered.
  const limitOf = (id) => { const m = models.find((x) => x.id === id); return m ? Number(m.contextLength) || 0 : 0; };
  let menu = null;
  function menuItems() {
    const items = [{ label: 'Model', disabled: true }];
    const pickModel = (id) => {
      const limit = limitOf(id || setModel || activeModel);
      // A fixed size the new model cannot hold becomes its maximum.
      pick(limit && st.contextSetting > limit ? { model: id, contextSetting: limit } : { model: id });
      menu?.update(menuItems());
    };
    for (const m of models) {
      items.push({ label: m.displayName || m.id, keybinding: stFmtK(m.contextLength), checked: st.model === m.id, keepOpen: true, onSelect: () => pickModel(m.id) });
    }
    items.push(setModel
      ? { label: 'Use the Model in Settings', keybinding: modelName(setModel), checked: !st.model, keepOpen: true, onSelect: () => pickModel('') }
      : { label: "Use the Chat's Model", checked: !st.model, keepOpen: true, onSelect: () => pickModel('') });
    items.push({ separator: true });
    items.push({ label: 'Context', disabled: true });
    items.push(setContext
      ? { label: 'As in Settings', keybinding: stFmtK(setContext), checked: !st.contextSetting, keepOpen: true, onSelect: () => pick({ contextSetting: 0 }) }
      : { label: 'Auto', checked: !st.contextSetting, keepOpen: true, onSelect: () => pick({ contextSetting: 0 }) });
    for (const tokens of stContextSizesFor(limitOf(effectiveModel()))) {
      items.push({ label: stFmtK(tokens), checked: st.contextSetting === tokens, keepOpen: true, onSelect: () => pick({ contextSetting: tokens }) });
    }
    return items;
  }
  function openMenu() {
    menu = _api.ui.showContextMenu(mdlBtn, menuItems(), { anchorPosition: 'above', onClose: () => { menu = null; } });
  }
  paintModel();
  return { startBtn, mdlBtn };
}

async function renderSetup(host, route, ctx) {
  // He is choosing again: the tab of a making that ended with nothing (its session is gone) closes.
  void stCloseGoneSessionTabs();
  if (Array.isArray(route.bankIds) && route.bankIds.length) { await renderBankSetup(host, route, ctx); return; }
  const now = stNow();
  const all = (await stListMaterials()) || [];
  let ids = Array.isArray(route.materialIds) ? route.materialIds.filter((n) => n != null) : [];
  if (!ids.length) ids = all.map((m) => m.id);
  const materials = ids.map((id) => all.find((m) => m.id === id)).filter(Boolean);
  if (!materials.length) {
    const empty = _api.ui.createEmptyState(host, {
      icon: 'px-study',
      headline: 'Nothing to study yet.',
      hint: 'Open a PDF or a notes file and choose Study This Document…, or add one here. A subject keeps its units, questions and work log in databases you can open.',
      action: { id: 'study.addPdf', label: 'Add Document…', onClick: () => void stAddPdfFlow() },
    });
    if (stSubjectDoor()) _api.ui.createButton(empty, { id: 'study.home.newSubject', label: 'New Subject…', icon: 'plus', kind: 'ghost', title: 'A subject: a page with its units, questions and work log.', command: 'study.newSubject' });
    return;
  }
  const primary = materials[0];
  const sections = stHasSections(primary) ? ((await stListSections(primary.id)) || []) : [];
  const concepts = (await stListConcepts({ materialIds: materials.map((m) => m.id) })) || [];
  const { models, activeModel } = await stSheetModels();
  const size = Number(cfg('sessionSize', 20)) || 20;

  const kinds = [];
  if (materials.length > 1) kinds.push({ value: 'materials', label: 'Materials' });
  kinds.push({ value: 'document', label: 'Document' });
  if (primary.kind === 'pdf') kinds.push({ value: 'pages', label: 'Pages' });
  if (sections.length) kinds.push({ value: 'chapter', label: 'Chapter' });
  if (route.selectionText) kinds.push({ value: 'selection', label: 'Selection' });

  const st = {
    kind: route.selectionText ? 'selection'
      : route.sectionId && sections.some((s) => s.id === route.sectionId) ? 'chapter'
      : route.pageFrom ? 'pages'
      : materials.length > 1 ? 'materials' : 'document',
    sectionId: route.sectionId || (sections[0] ? sections[0].id : 0),
    pageFrom: route.pageFrom || 1,
    pageTo: route.pageTo || route.pageFrom || stProp(primary, 'pageCount', 1) || 1,
    mode: 'practice',
    answer: stProp(primary, 'answerFormat', '') || String(cfg('answerFormat', 'mixed') || 'mixed'),
    // Empty and 0 mean the default (Settings, else the chat's model and Auto).
    model: stProp(primary, 'model', ''),
    contextSetting: Number(stProp(primary, 'contextSetting', 0)) || 0,
    starting: false,
  };
  if (!['choose', 'type', 'mixed'].includes(st.answer)) st.answer = 'mixed';

  const { sheet, bd } = stSheetFrame(host, ctx, materials.length > 1 ? `${materials.length} materials` : primary.label);

  // Scope row.
  const scopeRow = el('div', 'st-row');
  scopeRow.appendChild(el('span', 'st-row__lab', 'Scope'));
  const scopeSeg = _api.ui.createSegmented(scopeRow, { id: 'study.setup.scope',
    ariaLabel: 'Scope', items: kinds, value: st.kind,
    onChange: (v) => { st.kind = v; paintList(); void paintCount(); },
  });
  ctx.add(scopeSeg);
  bd.appendChild(scopeRow);

  // The list under the scope: outline, page inputs, the selection, or the
  // materials; then the one count line under it.
  const listHost = el('div', 'st-sheet__list');
  bd.appendChild(listHost);
  const countEl = el('div', 'st-sheet__count');
  bd.appendChild(countEl);


  function paintList() {
    listHost.innerHTML = '';
    if (st.kind === 'document' || st.kind === 'chapter') {
      if (!sections.length) {
        const pages = stProp(primary, 'pageCount', 0);
        listHost.appendChild(el('div', 'st-selection', `${primary.label}${pages ? ` · ${pages} pages` : ''}`));
        return;
      }
      const outline = el('div', 'st-outline');
      outline.setAttribute('role', 'listbox');
      for (const s of sections) {
        const row = el('div', 'st-outline__o' + (st.kind === 'chapter' && s.id === st.sectionId ? ' st-outline__o--on' : ''));
        row.setAttribute('role', 'option');
        row.dataset.sectionId = String(s.id);
        const nm = el('span', 'st-outline__nm', s.title);
        nm.title = s.title;
        row.appendChild(nm);
        const from0 = stProp(s, 'pageFrom', 0), to0 = stProp(s, 'pageTo', 0);
        const inSection = concepts.filter((c) => c.materialId === primary.id && (c.sectionId === s.id || (from0 && c.page >= from0 && c.page <= to0)));
        row.appendChild(stCoverageBar('st-ocov', stCoverageOf(inSection, now)));
        const from = stProp(s, 'pageFrom', 0), to = stProp(s, 'pageTo', 0);
        row.appendChild(el('span', 'st-outline__pp', from === to ? String(from) : `${from}–${to}`));
        row.addEventListener('click', () => {
          st.sectionId = s.id;
          st.kind = 'chapter';
          scopeSeg.value = 'chapter';
          paintList();
          void paintCount();
        });
        outline.appendChild(row);
      }
      listHost.appendChild(outline);
      return;
    }
    if (st.kind === 'pages') {
      const row = el('div', 'st-pages');
      const max = stProp(primary, 'pageCount', 0);
      const mk = (label, key) => {
        row.appendChild(el('span', '', label));
        const input = el('input', 'st-input');
        input.type = 'number';
        input.min = '1';
        if (max) input.max = String(max);
        input.value = String(st[key]); stDeclare(input, `study.setup.${key}`, key === 'pageTo' ? 'To page' : 'From page');
        input.setAttribute('aria-label', label === 'From' ? 'First page' : 'Last page');
        input.addEventListener('input', () => { st[key] = Number(input.value) || 1; void paintCount(); });
        row.appendChild(input);
      };
      mk('From', 'pageFrom');
      mk('to', 'pageTo');
      if (max) row.appendChild(el('span', 'st-faint', `of ${max}`));
      listHost.appendChild(row);
      return;
    }
    if (st.kind === 'selection') {
      const box = el('div', 'st-selection');
      box.textContent = stTruncate(String(route.selectionText || ''), 280);
      if (route.selectionPage) box.appendChild(el('span', 'st-faint', ` · p. ${route.selectionPage}`));
      listHost.appendChild(box);
      return;
    }
    // materials
    const outline = el('div', 'st-outline');
    for (const m of materials) {
      const row = el('div', 'st-outline__o');
      row.dataset.materialId = String(m.id);
      const nm = el('span', 'st-outline__nm', m.label);
      nm.title = m.label;
      row.appendChild(nm);
      row.appendChild(stCoverageBar('st-ocov', stCoverageOf(concepts.filter((c) => c.materialId === m.id), now)));
      outline.appendChild(row);
    }
    listHost.appendChild(outline);
  }

  stModeAnswerRow(bd, ctx, st, {
    modes: [{ value: 'practice', label: 'Practice' }, { value: 'test', label: 'Test' }, { value: 'learn', label: 'Learn' }],
    onChange: () => void paintCount(),
  });

  const savePrefs = async () => {
    for (const m of materials) {
      try { await stSetMaterialPrefs(m.id, { model: st.model, contextSetting: st.contextSetting, answerFormat: st.answer }); } catch { /* noop */ }
    }
  };
  const { startBtn } = stSheetFooter(sheet, ctx, { models, activeModel, st, onPrefs: savePrefs, onStart: () => start() });

  let countSeq = 0;
  async function paintCount() {
    const seq = ++countSeq;
    const scope = stBuildScope(st, materials, sections, route);
    const cov = stCoverageOf(stConceptsInScope(concepts, scope), now);
    const questions = st.mode === 'learn' ? 0 : await stCountScopeQuestions(scope);
    if (seq !== countSeq || ctx.disposed()) return;
    countEl.textContent = stSetupCountText({ mode: st.mode, concepts: cov.total, clean: cov.clean, questions, size });
    const short = st.mode !== 'learn' && questions < size;
    stSetLabel(startBtn, short ? 'Make Questions and Start' : 'Start');
    startBtn.title = st.mode === 'learn' ? 'Open the chapter as a page.' : short ? 'Writes the missing questions first, then starts.' : `Draws ${size} questions from the bank.`;
  }

  async function start() {
    if (st.starting) return;
    st.starting = true;
    startBtn.disabled = true;
    try {
      const scope = stBuildScope(st, materials, sections, route);
      await savePrefs();
      if (st.mode === 'learn') {
        await stOpenPane({ view: 'learn', materialId: primary.id, sectionId: (scope.sectionIds && scope.sectionIds[0]) || 0 });
        _stSubjectOpener = null;
        await ctx.closeTab();
        return;
      }
      await stStartSession({ scope, mode: st.mode, answerFormat: st.mode === 'test' ? 'type' : st.answer, model: st.model, numCtx: st.contextSetting });
      _emitDataChanged();
      _stSubjectOpener = null; // the session has the focus now
      await ctx.closeTab();
    } catch (err) {
      st.starting = false;
      startBtn.disabled = false;
      await stSheetStartFailed(sheet, err, () => start());
    }
  }

  paintList();
  await paintCount();
}

/** The sheet over a question bank: no chapter list, one line, Mode and
 *  Answer; Start runs a session with the bank scope. */
async function renderBankSetup(host, route, ctx) {
  const banks = [];
  for (const id of route.bankIds) {
    const b = await stGetBank(id);
    if (b) banks.push(b);
  }
  if (!banks.length) {
    _api.ui.createEmptyState(host, {
      icon: 'database',
      headline: 'This bank no longer exists.',
      hint: 'It was deleted, with its questions.',
      action: { label: 'Close', onClick: () => void ctx.closeTab() },
    });
    return;
  }
  const scope = { kind: 'bank', bankIds: banks.map((b) => b.id), materialIds: [], label: banks.map((b) => b.name).join(' + ') };
  // One unit of a subject: its bank, narrowed.
  if (route.unit && banks.length === 1) { scope.unit = String(route.unit); scope.label = `${banks[0].name} · ${scope.unit}`; }
  // And to one last result (from a bar of Progress): the same scope, filtered.
  if (ST_PROGRESS_STATES.includes(route.result) && banks.length === 1 && stIsSubjectBank(banks[0])) { scope.result = route.result; scope.label = `${scope.label} · ${ST_PROGRESS_WORDS[route.result]}`; }
  const ofSubject = banks.length === 1 && stIsSubjectBank(banks[0]);
  const questions = ((await stFixedScopeQuestions(scope)) || []).filter((q) => !q.hidden);
  const count = await stCountScopeQuestions(scope);
  const hasChoice = questions.some((q) => q.format === 'mc' && Array.isArray(q.options) && q.options.length);
  const { models, activeModel } = await stSheetModels();
  const configured = String(cfg('answerFormat', 'mixed') || 'mixed');
  const st = {
    mode: 'practice',
    // An essay bank (no choices to pick from) starts on Type.
    answer: !hasChoice ? 'type' : (['choose', 'type', 'mixed'].includes(configured) ? configured : 'mixed'),
    model: '',
    contextSetting: 0,
    starting: false,
  };

  const { sheet, bd } = stSheetFrame(host, ctx, banks.length > 1 ? `${banks.length} banks` : scope.label);
  const origin = stBankOriginText(banks[0], questions);
  bd.appendChild(el('div', 'st-sheet__count', `${count} ${count === 1 ? 'question' : 'questions'} · ${origin}`));
  stModeAnswerRow(bd, ctx, st, {
    modes: [{ value: 'practice', label: 'Practice' }, { value: 'test', label: 'Test' }],
    noChoose: !hasChoice,
    onChange: () => {},
  });
  const { startBtn } = stSheetFooter(sheet, ctx, { models, activeModel, st, onPrefs: async () => {}, onStart: () => start() });
  if (!count) { startBtn.disabled = true; startBtn.title = ofSubject ? 'No question with an answer here yet. Add rows to its Questions database.' : 'This bank has no questions to draw.'; }
  else startBtn.title = `Draws ${Math.min(count, Number(cfg('sessionSize', 20)) || 20)} questions from ${ofSubject ? 'its Questions database' : 'the bank'}.`;

  async function start() {
    if (st.starting || !count) return;
    st.starting = true;
    startBtn.disabled = true;
    try {
      await stStartSession({ scope, mode: st.mode, answerFormat: st.mode === 'test' ? 'type' : st.answer, model: st.model, numCtx: st.contextSetting });
      _emitDataChanged();
      _stSubjectOpener = null; // the session has the focus now
      await ctx.closeTab();
    } catch (err) {
      st.starting = false;
      startBtn.disabled = false;
      await stSheetStartFailed(sheet, err, () => start());
    }
  }
}

/**
 * The sheet's Start failed. With no model: a notice on the sheet, above its
 * footer, with the ways on (Try Again starts again from the sheet as it
 * stands; Open AI Settings when the app offers it). Anything else: the
 * error message, as before.
 */
async function stSheetStartFailed(sheet, err, retry) {
  const old = sheet.querySelector('.st-sheet__notice');
  if (old) old.remove();
  if (!stIsNoModel(err)) {
    try { await _api.window.showErrorMessage(`Could not start: ${stErrText(err)}`); } catch { /* noop */ }
    return;
  }
  const [headline, ...rest] = stSentence(stErrText(err)).split(/(?<=\.)\s+/);
  const settings = await stModelSettingsCommand();
  const notice = _api.ui.createEmptyState(null, { headline, hint: rest.join(' '), action: { id: 'study.noModel.retry', label: 'Try Again', icon: 'refresh-cw', title: 'Look for the model again and start.', onClick: () => void retry() } });
  notice.classList.add('st-sheet__notice');
  notice.setAttribute('role', 'alert');
  if (settings) _api.ui.createButton(notice, { id: 'study.noModel.settings', label: 'Open AI Settings', icon: 'settings', kind: 'ghost', title: 'Where the model and its backend are chosen.', command: settings });
  sheet.insertBefore(notice, sheet.querySelector('.st-sheet__ft'));
}

// ── Session screen ──────────────────────────────────────────────────────────

/** Sets or clears the live word of a session's tab (the app lists it beside the tab's name). */
function stSessionWord(sessionId, word) {
  try { if (_api.editors && typeof _api.editors.setEditorStatus === 'function') _api.editors.setEditorStatus({ typeId: 'study', instanceId: `session-${sessionId}` }, word); } catch { /* the tab is gone */ }
}

async function renderSession(host, route, ctx) {
  const session = await stGetSession(route.sessionId);
  // Gone: a making that ended with nothing says so; a tab restored for a session that no longer exists closes.
  if (!session) { if (!stRenderEnded(host, route.sessionId)) await ctx.closeTab(); return; }
  if (stProp(session, 'finishedAt', 0)) { ctx.setRoute({ view: 'results', sessionId: session.id }); return; }
  const scope = stSessionScope(session);
  const allItems = (await stListSessionItems(session.id)) || [];
  if (!allItems.length) { ctx.setRoute({ view: 'generating', sessionId: session.id }); return; }
  const draw = allItems.reduce((m, i) => Math.max(m, Number(i.draw) || 0), 0);
  const drawItems = allItems.filter((i) => (Number(i.draw) || 0) === draw).sort((a, b) => (a.ord || 0) - (b.ord || 0));
  const isPending = (i) => i.status === 'pending' || !i.status;
  const queue = drawItems.filter(isPending);
  // Every question so far is answered: the results, unless more are being written.
  if (!queue.length && !stLiveRun(session.id)) { ctx.setRoute({ view: 'results', sessionId: session.id }); return; }
  const materialIds = Array.isArray(scope.materialIds) ? scope.materialIds : [];
  const questions = await stQuestionMap(scope, drawItems.map((i) => i.questionId));
  const conceptList = await stSessionConcepts(materialIds, questions);
  const concepts = new Map(conceptList.map((c) => [c.id, c]));
  const materials = new Map();
  for (const id of materialIds) { const m = await stGetMaterial(id); if (m) materials.set(id, m); }
  const multi = materialIds.length > 1;
  const answerFormat = stProp(session, 'answerFormat', 'mixed');
  let modelId = stProp(session, 'model', '');
  if (!modelId) { try { modelId = (await stPickModel(materials.get(materialIds[0]) || null)) || ''; } catch { modelId = ''; } }
  const numCtx = Number(stProp(session, 'numCtx', 0)) || 0;
  const isTest = session.mode === 'test';

  const sess = el('div', 'st-sess');
  host.appendChild(sess);
  const { strand } = stToolbar(sess, {
    name: session.name,
    meta: `${ST_MODE_LABELS[session.mode] || session.mode} · ${ST_ANSWER_LABELS[answerFormat] || answerFormat}`,
    strand: true, closeTitle: 'End Session', onClose: () => endSession(),
  });
  const clockLine = stBlock(sess, 'div', 'st-sess-clock');
  const main = stBlock(sess, 'div', 'st-sess-main');
  const qwrap = stBlock(main, 'div', 'st-qwrap');
  // An answered question he went back to (Previous) shows here, the live card kept as it was.
  const pastWrap = stBlock(main, 'div', 'st-qwrap st-past');
  // The action row stays in one place from question to question, under the scrolling card.
  const foot = stBlock(sess, 'div', 'st-foot');
  const ctl = stBlock(foot, 'div', 'st-ctl');
  const pastCtl = stBlock(foot, 'div', 'st-ctl');
  pastWrap.hidden = true;
  pastCtl.hidden = true;

  // The tab closed, or Study went off, while the reads above ran: nothing below is set up (what it adds to the
  // window would never be taken away).
  if (ctx.disposed()) return;
  // ── Timing: seconds while this tab is showing and he is at the desk (the app's clock), stored every 30 s and on close ──
  let seconds = Number(stProp(session, 'seconds', 0)) || 0;
  // The timer belongs to this activation: once Study goes off it stops, and
  // a save that lands after that is dropped quietly.
  const timerToken = stActivation();
  const saveSeconds = () => {
    if (!stIsCurrent(timerToken)) return;
    stUpdateSession(session.id, { seconds }).catch((err) => { if (stIsCurrent(timerToken) && !stIsStopped(err)) console.warn('[Study] session time not saved:', err); });
  };
  // The app's clock (api.work): he is at the desk when he pressed a key, clicked, tapped or scrolled anywhere in the
  // app within the idle time, one setting for the whole app; a stretch that ends idle is taken back.
  /** Is this tab the one showing: drawn at some size, in a window that is not hidden? */
  const showing = () => {
    const on = !ctx.disposed() && host.isConnected && host.getClientRects().length > 0
      && !(typeof document.visibilityState === 'string' && document.visibilityState !== 'visible');
    // A session showing is what the seconds count for: a unit's PDF or a chat beside it adds nothing of its own (32-work.js).
    if (on) _stSessionShownAt = Date.now();
    return on;
  };
  const count = (whole) => {
    const before = seconds;
    seconds = Math.max(0, seconds + whole);
    if (Math.floor(seconds / 30) !== Math.floor(before / 30)) saveSeconds();
  };
  const work = stWorkApi();
  const clock = work ? work.createClock({ showing, onCount: (whole) => { if (stIsCurrent(timerToken)) count(whole); } }) : null;
  // The stop for idleness, and the return, said in a line under the session's bar.
  const clockStatus = clock ? work.createClockStatus(clockLine, clock, { bar: true }) : null;
  // The tab closing is told too, with the time as it stands (a subject's Work Log row follows it).
  ctx.add({ dispose: () => { if (clockStatus) clockStatus.dispose(); if (clock) clock.dispose(); saveSeconds(); if (stIsCurrent(timerToken)) bus.emit('session', { sessionId: session.id, seconds }); } });

  // ── Strand ──
  const segs = new Map();
  function paintStrand(currentId) {
    strand.innerHTML = '';
    segs.clear();
    for (const it of drawItems) {
      const i = el('i', '');
      // Test shows no verdict until the results: an answered item is neutral.
      if (isTest && stItemAnswered(it)) i.className = 'ans';
      else if (it.status === 'right') i.className = 'ok';
      else if (it.status === 'wrong') i.className = 'no';
      else if (it.id === currentId) i.className = 'cur';
      strand.appendChild(i);
      segs.set(it.id, i);
    }
    const answered = drawItems.filter((i) => stItemAnswered(i)).length;
    strand.setAttribute('aria-label', `${answered} of ${drawItems.length} answered`);
    // The tab's live word, where open editors are listed: how far the session is.
    stSessionWord(session.id, drawItems.length ? `${answered} of ${drawItems.length}` : undefined);
  }
  function pulseSeg(itemId, cls) {
    const i = segs.get(itemId);
    if (!i) return;
    i.className = `${cls} just`;
    setTimeout(() => { if (!ctx.disposed()) i.classList.remove('just'); }, 220);
  }

  let index = 0;
  let current = null;
  // The source Show Source opened beside the session; it stays open across
  // cards until Esc closes it.
  const source = { open: false, uri: '' };

  // ── Looking back: what he answered, in the order he answered it ──
  const history = drawItems.filter((i) => stItemAnswered(i)).sort((a, b) => ((a.answeredAt || 0) - (b.answeredAt || 0)) || ((a.ord || 0) - (b.ord || 0)));
  const past = { at: -1 };
  // The last answered item before the one on screen (the card on screen is not "before" itself).
  const lastPast = () => history.length - 1 - (current && current.answered && history[history.length - 1] === current.item ? 1 : 0);
  function showPast(k) {
    const item = history[k];
    const q = item && questions.get(item.questionId);
    if (!q) return;
    past.at = k;
    pastWrap.replaceChildren();
    pastCtl.replaceChildren();
    stPastView(pastWrap, { item, q, concept: concepts.get(q.conceptId) || null, isTest, onSource: () => void stShowSource(q) });
    stPastControls(pastCtl, { sessionId: session.id, canBack: k > 0, where: `${k + 1} of ${history.length} answered` });
    qwrap.hidden = true; ctl.hidden = true; pastWrap.hidden = false; pastCtl.hidden = false;
    ctx.root.focus();
  }
  function previous() {
    if (past.at > 0) showPast(past.at - 1);
    else if (past.at < 0 && lastPast() >= 0) { if (current && current.saver) current.saver.flush(); showPast(lastPast()); }
  }
  function forward() {
    if (past.at < 0) return;
    if (past.at < lastPast()) { showPast(past.at + 1); return; }
    past.at = -1;
    pastWrap.replaceChildren(); pastCtl.replaceChildren();
    pastWrap.hidden = true; pastCtl.hidden = true; qwrap.hidden = false; ctl.hidden = false;
    if (current && current.typedField && !current.answered) current.typedField.focus(); else ctx.root.focus();
  }
  const previousButton = () => _api.ui.createButton(ctl, { id: 'study.previousQuestion', label: 'Previous', icon: 'chevron-left', kind: 'ghost',
    disabled: lastPast() < 0, title: 'Previous (←). The question before, as you answered it; nothing there changes the record.', command: 'study.previousQuestion', args: [session.id] });

  // ── Questions that arrive while he answers ──
  // The run puts each question into the session as it is stored and orders
  // the ones still waiting. The pane takes them in without touching the card
  // on screen: what he has passed stays, what he skipped stays last.
  let waiting = false;
  const skipped = new Set();
  let absorbing = Promise.resolve();
  const absorb = () => { absorbing = absorbing.then(absorbNow).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] new questions not shown:', err); }); };
  async function absorbNow() {
    const rows = ((await stListSessionItems(session.id)) || []).filter((i) => (Number(i.draw) || 0) === draw).sort((a, b) => (a.ord || 0) - (b.ord || 0));
    if (ctx.disposed()) return;
    const known = new Map(drawItems.map((i) => [i.id, i]));
    const merged = rows.map((i) => known.get(i.id) || i);
    const added = merged.filter((i) => !known.has(i.id));
    if (added.length) {
      const more = await stQuestionMap(scope, added.map((i) => i.questionId));
      for (const [id, q] of more) questions.set(id, q);
      for (const c of await stSessionConcepts(materialIds, more)) if (!concepts.has(c.id)) concepts.set(c.id, c);
      if (ctx.disposed()) return;
    }
    drawItems.splice(0, drawItems.length, ...merged);
    const head = queue.slice(0, Math.min(index + 1, queue.length));
    const rest = merged.filter((i) => isPending(i) && !head.includes(i));
    queue.splice(0, queue.length, ...head, ...rest.filter((i) => !skipped.has(i.id)), ...rest.filter((i) => skipped.has(i.id)));
    if (waiting) { renderItem(); return; }
    paintStrand(current ? current.item.id : 0);
    if (current && !current.answered) current.skipBtn.disabled = queue.length - index <= 1;
  }

  /** Every question that is ready has been answered, and more are being written (or the writing failed). */
  function showWaiting() {
    current = null;
    waiting = true;
    stSetOnScreen(session.id, 0);
    paintStrand(0);
    qwrap.replaceChildren();
    ctl.replaceChildren();
    if (history.length) previousButton();
    _api.ui.createEmptyState(qwrap, {
      headline: making.failed() ? 'No more questions were made.' : 'The next question is being written…',
      hint: 'Every question that is ready has been answered.',
      action: { id: 'study.session.results', label: 'See Results', icon: 'chart-column', title: 'End here and see the results. Refresh there makes more questions.', onClick: () => void finishDraw() },
    });
    ctx.root.focus();
  }

  function renderItem() {
    if (ctx.disposed()) return;
    while (index < queue.length && !questions.get(queue[index].questionId)) index++;
    if (index >= queue.length) { if (making.live() || making.failed()) showWaiting(); else void finishDraw(); return; }
    waiting = false;
    const item = queue[index];
    const q = questions.get(item.questionId);
    const concept = concepts.get(q.conceptId) || null;
    let fmt = item.formatUsed || '';
    if (!fmt) { try { fmt = stResolveFormat(concept, q, answerFormat); } catch { fmt = ''; } }
    if (!fmt) fmt = q.format || 'mc';
    if (fmt === 'mc' && !(Array.isArray(q.options) && q.options.length)) fmt = 'short';
    // Test is Type: a multiple-choice question is answered as a short typed answer.
    if (isTest && fmt === 'mc') fmt = 'short';
    stSetOnScreen(session.id, item.id);
    const cur = { item, q, concept, fmt, answered: false, retried: false, retryBtn: null, chosen: null, explaining: false, explained: false, busy: false, ungraded: false, typedField: null, editing: false };
    current = cur;
    paintStrand(item.id);
    qwrap.replaceChildren();
    ctl.replaceChildren();

    // Eyebrow: the concept; a bank question's origin and what it is graded
    // against; for a session over several materials, the material first.
    const eyebrow = el('div', 'st-eyebrow');
    if (multi) {
      const mat = materials.get(q.materialId);
      if (mat) { eyebrow.appendChild(el('span', 'st-eyebrow__src', stTruncate(mat.label, 28))); eyebrow.appendChild(el('span', 'st-eyebrow__dot')); }
    }
    const bank = q.origin && q.origin !== 'generated';
    if (bank && q.originLabel) {
      eyebrow.appendChild(el('span', 'st-eyebrow__cpt', q.originLabel));
      const origin = stRubricOriginText(q);
      if (origin) { eyebrow.appendChild(el('span', 'st-eyebrow__dot')); eyebrow.appendChild(el('span', 'st-eyebrow__src', origin)); }
    } else {
      // The concept's name would give the answer away: it shows once he has answered.
      cur.cptEl = stBlock(eyebrow, 'span', 'st-eyebrow__cpt', `Question ${drawItems.indexOf(item) + 1}`);
    }
    const eyeActs = stBlock(eyebrow, 'span', 'st-eyebrow__acts');
    cur.mark = stMarkToggle(eyeActs, q, { sessionId: session.id });
    _api.ui.createIconButton(eyeActs, { id: 'study.editQuestion', icon: 'pencil', title: 'Edit Question…', size: 'sm', command: 'study.editQuestion', args: [session.id] });
    _api.ui.createIconButton(eyeActs, { id: 'study.session.hide', icon: 'thumbs-down', title: 'Hide This Question…', size: 'sm', onClick: () => void hideQuestion() });
    qwrap.appendChild(eyebrow);

    const card = el('div', 'st-card');
    card.dataset.format = fmt;
    const stem = el('div', 'st-card__q');
    stem.appendChild(stMd(q.stem));
    card.appendChild(stem);
    if (fmt === 'mc') buildOptions(card, cur); else buildTyped(card, cur);
    qwrap.appendChild(card);
    cur.card = card;

    const fb = el('div', 'st-fb');
    qwrap.appendChild(fb);
    cur.fb = fb;

    cur.prevBtn = previousButton();
    stBlock(ctl, 'span', 'st-sp');
    cur.skipBtn = _api.ui.createButton(ctl, { id: 'study.session.skip',
      label: 'Skip', kind: 'ghost', title: 'Skip (K). Moves this question to the end of the session.',
      disabled: queue.length - index <= 1,
      onClick: () => void skip(),
    });
    cur.skipBtn.appendChild(el('span', 'st-k', 'K'));
    cur.nextBtn = _api.ui.createButton(ctl, { id: 'study.session.next',
      label: fmt === 'mc' || isTest ? 'Next' : 'Check', kind: 'primary', disabled: fmt === 'mc',
      title: isTest ? 'Next (Enter). Every answer is marked at the end.' : fmt === 'mc' ? 'Next (Enter)' : 'Check (Enter)',
      onClick: () => { if (cur.fmt !== 'mc' && !cur.answered) void check(); else void next(); },
    });
    cur.nextBtn.appendChild(el('span', 'st-k', '↵'));

    queueMicrotask(() => { if (current !== cur || ctx.disposed()) return; if (cur.typedField) cur.typedField.focus(); else ctx.root.focus(); });
    prefetchAhead();
  }

  // ── Marking points made just ahead ──
  // While a question is on screen, its own marking points (when they are
  // still to be made from its answer) and then the next question's are
  // made, quietly: one model call at a time, stopped when this screen goes
  // (End Session, the tab closing, another view), so Check is not kept
  // waiting on them. The grader waits for one already in flight.
  // `tried`: asked once here; a question the model gave no points for is left to the grader.
  const ahead = { token: { cancelled: false }, busy: false, tried: new Set() };
  ctx.add({ dispose: () => { ahead.token.cancelled = true; } });
  const fromAnswer = (x) => !!x && (x.format === 'short' || x.format === 'essay') && !!String(x.answer || '').trim();
  function prefetchAhead() {
    if (ctx.disposed() || ahead.busy || ahead.token.cancelled) return;
    // The card on screen, then the next question whose points come from its answer.
    const wanted = [];
    if (index < queue.length) wanted.push(questions.get(queue[index].questionId));
    for (let k = index + 1; k < queue.length; k++) {
      const nq = questions.get(queue[k].questionId);
      if (fromAnswer(nq)) { wanted.push(nq); break; }
    }
    for (const nq of wanted) {
      if (!nq || !stNeedsAnswerRubric(nq) || ahead.tried.has(nq.id)) continue;
      if (stAnswerRubricInFlight(nq.id)) return;
      ahead.tried.add(nq.id);
      const made = stPrefetchAnswerRubric(nq, { modelId, numCtx, token: ahead.token });
      if (!made) return;
      ahead.busy = true;
      void made.catch(() => {}).then(() => {
        ahead.busy = false;
        if (!ctx.disposed() && current) prefetchAhead();
      });
      return;
    }
  }


  function buildOptions(card, cur) {
    const opts = el('div', 'st-opts');
    opts.setAttribute('role', 'group');
    cur.opts = opts;
    const right = Number(cur.q.answer);
    (cur.q.options || []).forEach((text, i) => {
      const row = el('div', 'st-opt');
      row.dataset.i = String(i);
      row.setAttribute('role', 'button');
      row.appendChild(el('span', 'st-opt__key', String(i + 1)));
      const t = el('span', 'st-opt__text');
      t.appendChild(stMd(text));
      row.appendChild(t);
      const mark = el('span', 'st-opt__mark');
      mark.innerHTML = icon(i === right ? 'check' : 'x', 16);
      row.appendChild(mark);
      row.addEventListener('click', () => void choose(i));
      opts.appendChild(row);
    });
    card.appendChild(opts);
  }

  function typedHint(q, fmt) {
    if (fmt === 'numeric') return 'A number, within the tolerance the question sets.';
    if (fmt === 'formula') return 'Compared after normalising; the model reads it when it differs.';
    if (fmt === 'cloze') return 'The term the blank stands for.';
    // A written answer has no hint of its own: what it is marked against is the grader's business, not his.
    return '';
  }

  function buildTyped(card, cur) {
    const q = cur.q, fmt = cur.fmt;
    const ta = el('div', 'st-ta');
    let field;
    if (fmt === 'numeric') {
      const row = el('div', 'st-ta__row');
      field = el('input', 'st-ta__num');
      field.type = 'text';
      field.inputMode = 'decimal';
      field.placeholder = 'Number'; stDeclare(field, 'study.session.answer', 'Answer');
      row.appendChild(field);
      const units = q.numeric && q.numeric.units;
      if (units) row.appendChild(el('span', 'st-ta__units', String(units)));
      ta.appendChild(row);
    } else if (fmt === 'formula') {
      field = el('input', 'st-ta__line');
      field.type = 'text';
      field.placeholder = 'LaTeX or plain text'; stDeclare(field, 'study.session.answer', 'Answer');
      ta.appendChild(field);
    } else if (fmt === 'cloze') {
      field = el('input', 'st-ta__line');
      field.type = 'text';
      field.placeholder = 'The missing term'; stDeclare(field, 'study.session.answer', 'Answer');
      ta.appendChild(field);
    } else {
      field = stTextArea(ta, `st-ta__field${fmt === 'essay' ? ' st-ta__field--essay' : ''}`, '', 'study.session.answer', 'Answer');
      field.placeholder = 'Write it out before it shows.';
    }
    field.setAttribute('aria-label', 'Your answer');
    // What he had typed here before the tab or the app closed; kept as he types.
    field.value = cur.item.draft || '';
    cur.saver = stDraftSaver(cur.item);
    field.addEventListener('input', () => cur.saver.set(field.value));
    const hint = el('div', 'st-ta__hint');
    const hintText = typedHint(q, fmt);
    if (hintText) hint.appendChild(el('span', '', hintText));
    const enterWord = isTest ? 'Enter for the next question' : 'Enter to check';
    hint.appendChild(el('span', '', fmt === 'short' || fmt === 'essay' ? `${enterWord} · Shift+Enter for a new line` : enterWord));
    ta.appendChild(hint);
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!cur.answered) void check(); else void next();
      }
    });
    card.appendChild(ta);
    cur.typedField = field;
  }

  function showFeedback(fb) {
    // Force a style pass before the class lands, so the rise transition plays
    // on a strip that was just filled (the mockup's requestAnimationFrame).
    void fb.offsetWidth;
    fb.classList.add('st-fb--show');
  }

  function feedbackActs(cur, { retry: withRetry, overrule = '', regrade = false }) {
    const acts = stBlock(null, 'div', 'st-fb__acts');
    if (regrade) cur.regradeBtn = _api.ui.createButton(acts, { id: 'study.gradeAgain', label: 'Grade Again', icon: 'refresh-cw', kind: 'ghost', title: 'Grade Again (G). Your answer is marked again as it stands.', command: 'study.gradeAgain', args: [session.id] });
    if (withRetry) cur.retryBtn = _api.ui.createButton(acts, { id: 'study.session.retry', label: 'Retry', icon: 'rotate-ccw', kind: 'ghost', title: 'Retry (R), once. A right answer now still counts as a miss.', onClick: () => retry() });
    // His verdict over the grader's, on a typed answer: the record and the concept follow it.
    const markAs = overrule === 'right' ? 'study.markAnswerRight' : 'study.markAnswerWrong';
    if (overrule) _api.ui.createButton(acts, { id: markAs, label: overrule === 'right' ? 'Mark as Right' : 'Mark as Wrong', icon: overrule === 'right' ? 'check' : 'x', kind: 'ghost',
      title: overrule === 'right' ? 'The grader said wrong; count this answer as right.' : 'The grader said right; count this answer as wrong.', command: markAs, args: [session.id] });
    _api.ui.createButton(acts, { id: 'study.session.source', label: stSourceLabel(cur.q), icon: 'file-text', kind: 'ghost', title: `${stSourceLabel(cur.q)} (S). Opens the page beside the session.`, onClick: () => void showSource() });
    _api.ui.createButton(acts, { id: 'study.session.explain', label: 'Explain', icon: 'message-square', kind: 'ghost', title: 'Explain (E). A short explanation grounded in the anchor.', onClick: () => void explain() });
    if (!regrade) _api.ui.createButton(acts, { id: 'study.discussInChat', label: 'Discuss in Chat', icon: 'messages-square', kind: 'ghost', title: 'Discuss in Chat (D). Opens the chat with the question, your answer, the right answer and the source.', command: 'study.discussInChat', args: [session.id] });
    return acts;
  }

  /** The verdict line: first on the card once he has answered; the concept's name shows now too. */
  function verdictLine(cur, fb, okClass, word, grade) {
    fb.replaceChildren();
    fb.className = `st-fb${okClass}`;
    if (cur.cptEl && cur.concept) cur.cptEl.textContent = cur.concept.title;
    cur.card.classList.add('st-card--answered');
    const verdict = stBlock(fb, 'div', 'st-fb__verdict');
    stBlock(verdict, 'span', 'st-fb__dot');
    stBlock(verdict, 'span', 'st-fb__text', word);
    if (grade) {
      const g = stBlock(verdict, 'span', 'st-fb__grade', '· counts as ');
      stBlock(g, 'strong', '', grade);
    }
  }

  function renderChoiceFeedback(cur, ok, retried) {
    const fb = cur.fb;
    verdictLine(cur, fb, ok ? ' st-fb--ok' : ' st-fb--no', ok ? 'Correct' : 'Not quite', retried ? stRatingWord(AGAIN) : '');
    fb.appendChild(feedbackActs(cur, { retry: !ok && !retried && !isTest }));
    if (!ok && cur.q.explanation) stBlock(fb, 'div', 'st-fb__why').appendChild(stMd(cur.q.explanation));
    stAppendQuote(fb, cur.q, cur.q.sourceQuote, cur.q.sourcePage, () => void showSource());
    showFeedback(fb);
  }

  /** The answer a typed card is marked against: an mc question's right option, else its answer. */
  const fullAnswerOf = (q) => (q.format === 'mc' ? stTestQuestion(q).answer : String(q.answer ?? ''));

  function renderTypedFeedback(cur, result) {
    const q = cur.q;
    const rubric = Array.isArray(result.rubric) ? result.rubric : (Array.isArray(q.rubric) ? q.rubric : []);
    const ok = result.rating >= GOOD;
    const fb = cur.fb;
    verdictLine(cur, fb, ok ? ' st-fb--ok' : ' st-fb--no', result.label, stRatingWord(result.rating));
    fb.appendChild(feedbackActs(cur, { retry: false, overrule: isTest ? '' : ok ? 'wrong' : 'right' }));
    const points = result.verdict && Array.isArray(result.verdict.points) ? result.verdict.points : [];
    if (result.verdict && rubric.length) fb.appendChild(stRubricEl(rubric, points));
    // The note stays only when it adds to the points (nothing said twice).
    if (result.verdict && result.verdict.note && !stNoteRestatesPoint(result.verdict.note, rubric, points)) {
      stBlock(fb, 'div', 'st-fb__why').appendChild(stMd(result.verdict.note));
    }
    // The anchor is the line for the missed point when the rubric carries
    // quotes; else the question's own quote.
    let quote = q.sourceQuote, page = q.sourcePage;
    const missIdx = rubric.findIndex((p, i) => p && p.quote && ((points[i] && points[i].status) || 'miss') !== 'hit');
    if (missIdx >= 0) { quote = rubric[missIdx].quote; page = rubric[missIdx].page || page; }
    stAppendQuote(fb, q, quote, page, () => void showSource());
    const full = fullAnswerOf(q);
    if (full !== '') {
      const d = el('details', 'st-full');
      const s = el('summary', '');
      stIconEl(s, '', 'chevron-right', 12);
      s.appendChild(document.createTextNode('Full answer'));
      d.appendChild(s);
      stBlock(d, 'div', 'st-full__text').appendChild(stMd(full));
      fb.appendChild(d);
    }
    showFeedback(fb);
  }

  function renderGradeError(cur, err) {
    const fb = cur.fb;
    verdictLine(cur, fb, '', 'Could not grade this answer', '');
    fb.appendChild(feedbackActs(cur, { retry: false, regrade: true }));
    stBlock(fb, 'div', 'st-fb__why', `${stSentence(stErrText(err))} Your answer is kept: Grade Again marks it, Next moves on without counting it.`);
    stBlock(fb, 'div', 'st-full__text').appendChild(stMd(fullAnswerOf(cur.q)));
    stAppendQuote(fb, cur.q, cur.q.sourceQuote, cur.q.sourcePage, () => void showSource());
    showFeedback(fb);
  }

  // ── Persistence: every answer lands before the UI moves on ──
  async function commitAnswer(cur, { status, chosen, typed, verdict, correct, rating, retried }) {
    const now = stNow();
    const q = cur.q, fmt = cur.fmt;
    await stAnswerItem(cur.item.id, { status, chosen, typed, verdict, retried, formatUsed: fmt }, now);
    cur.answerId = await stLogAnswer({ questionId: q.id, conceptId: q.conceptId, sessionId: session.id, formatUsed: fmt, correct: correct ? 1 : 0, rating, retried }, now);
    // Where the concept stood before this answer counted: an overrule starts from here.
    cur.conceptBefore = cur.concept;
    if (cur.concept) {
      const nextConcept = stApplyAnswer(cur.concept, { correct, rating, formatUsed: fmt, retried }, now);
      await stUpdateConcept(nextConcept);
      concepts.set(nextConcept.id, nextConcept);
      cur.concept = nextConcept;
    }
    Object.assign(cur.item, { status, chosen, typed, verdict, retried, formatUsed: fmt, answeredAt: now });
    if (!history.includes(cur.item)) history.push(cur.item);
    await stUpdateSession(session.id, { position: Math.max(0, drawItems.indexOf(cur.item)), seconds });
    bus.emit('session', { sessionId: session.id, itemId: cur.item.id, status });
  }

  async function commitRetry(cur, { chosen, correct }) {
    const now = stNow();
    await stAnswerItem(cur.item.id, { status: 'wrong', chosen, typed: '', verdict: null, retried: 1, formatUsed: cur.fmt }, now);
    await stLogAnswer({ questionId: cur.q.id, conceptId: cur.q.conceptId, sessionId: session.id, formatUsed: cur.fmt, correct: correct ? 1 : 0, rating: AGAIN, retried: 1 }, now);
    Object.assign(cur.item, { chosen, retried: 1, answeredAt: now });
    bus.emit('session', { sessionId: session.id, itemId: cur.item.id, status: 'wrong' });
  }

  // ── Choose ──
  async function choose(i) {
    const cur = current;
    if (!cur || cur.fmt !== 'mc' || cur.answered || cur.busy) return;
    const rows = Array.from(cur.opts.querySelectorAll('.st-opt'));
    if (!rows[i]) return;
    if (cur.retried && rows[i].classList.contains('st-opt--wrong')) return;
    const right = Number(cur.q.answer);
    const ok = i === right;
    const retriedNow = cur.retried;
    cur.answered = true;
    cur.chosen = i;
    cur.opts.classList.add('st-opts--done');
    if (rows[right]) rows[right].classList.add('st-opt--right');
    if (!ok) rows[i].classList.add('st-opt--wrong');
    const status = ok && !retriedNow ? 'right' : 'wrong';
    pulseSeg(cur.item.id, status === 'right' ? 'ok' : 'no');
    renderChoiceFeedback(cur, ok, retriedNow);
    cur.busy = true;
    try {
      if (!retriedNow) await commitAnswer(cur, { status, chosen: String(i), typed: '', verdict: null, correct: ok, rating: ok ? GOOD : AGAIN, retried: 0 });
      else await commitRetry(cur, { chosen: String(i), correct: ok });
    } finally { cur.busy = false; }
    if (current !== cur || ctx.disposed()) return;
    cur.nextBtn.disabled = false;
    cur.skipBtn.disabled = true;
    ctx.root.focus();
  }

  function retry() {
    const cur = current;
    if (!cur || cur.fmt !== 'mc' || !cur.answered || cur.retried || cur.busy || !cur.retryBtn || isTest) return;
    cur.retried = true;
    cur.answered = false;
    cur.retryBtn = null;
    cur.opts.classList.remove('st-opts--done');
    for (const row of cur.opts.querySelectorAll('.st-opt')) if (!row.classList.contains('st-opt--wrong')) row.classList.remove('st-opt--right');
    cur.fb.classList.remove('st-fb--show');
    cur.nextBtn.disabled = true;
    const seg = segs.get(cur.item.id);
    if (seg) seg.className = 'no';
    ctx.root.focus();
  }

  // ── Typed ──
  /** Test: record the answer with no verdict, queue its marking (one at a
   *  time, in the background) and move on. The results screen waits for it. */
  async function recordTest(cur, text) {
    cur.busy = true;
    cur.typedField.readOnly = true;
    cur.nextBtn.disabled = true;
    cur.answered = true;
    cur.typed = text;
    const now = stNow();
    try {
      await stAnswerItem(cur.item.id, { status: 'answered', chosen: '', typed: text, verdict: null, retried: 0, formatUsed: cur.fmt }, now);
      Object.assign(cur.item, { status: 'answered', typed: text, formatUsed: cur.fmt, answeredAt: now });
      if (!history.includes(cur.item)) history.push(cur.item);
      await stUpdateSession(session.id, { position: Math.max(0, drawItems.indexOf(cur.item)), seconds });
      bus.emit('session', { sessionId: session.id, itemId: cur.item.id, status: 'answered' });
      stQueueTestGrade(session.id, cur.item, cur.q, { modelId, numCtx });
      pulseSeg(cur.item.id, 'ans');
    } finally { cur.busy = false; }
    if (current !== cur || ctx.disposed()) return;
    await next();
  }

  async function check() {
    const cur = current;
    if (!cur || cur.fmt === 'mc' || cur.answered || cur.busy || !cur.typedField) return;
    const text = String(cur.typedField.value || '').trim();
    if (!text) { cur.typedField.focus(); return; }
    if (isTest) { await recordTest(cur, text); return; }
    cur.busy = true;
    // Read only, not disabled: his answer stays legible (and selectable) while it is marked.
    cur.typedField.readOnly = true;
    cur.nextBtn.disabled = true;
    stSetLabel(cur.nextBtn, 'Checking…');
    let result;
    try { result = await stGradeTypedResult(cur.q, text, { modelId, numCtx }); }
    catch (err) { result = { error: err || new Error('Grading failed') }; }
    if (current !== cur || ctx.disposed()) return;
    cur.answered = true;
    cur.typed = text;
    if (result.error) {
      cur.busy = false;
      cur.ungraded = true;
      renderGradeError(cur, result.error);
      stSetLabel(cur.nextBtn, 'Next');
      cur.nextBtn.disabled = false;
      cur.skipBtn.disabled = true;
      return;
    }
    const ok = result.rating >= GOOD;
    cur.result = result;
    pulseSeg(cur.item.id, ok ? 'ok' : 'no');
    renderTypedFeedback(cur, result);
    try {
      await commitAnswer(cur, { status: ok ? 'right' : 'wrong', chosen: '', typed: text, verdict: stStoredVerdict(result), correct: ok, rating: result.rating, retried: 0 });
    } finally { cur.busy = false; }
    if (current !== cur || ctx.disposed()) return;
    stSetLabel(cur.nextBtn, 'Next');
    cur.nextBtn.disabled = false;
    cur.skipBtn.disabled = true;
    ctx.root.focus();
  }

  /** Grading failed: his answer is still in the box; mark it again as it stands. */
  function gradeAgain() {
    const cur = current;
    if (!cur || !cur.ungraded || cur.busy) return;
    cur.ungraded = false;
    cur.answered = false;
    cur.fb.classList.remove('st-fb--show');
    void check();
  }

  /** His verdict over the grader's (a typed answer only): the item, the answer row and the concept follow. */
  async function overruleAnswer(to) {
    const cur = current;
    if (!cur || !cur.answered || cur.busy || cur.fmt === 'mc' || isTest || !cur.result) return;
    cur.busy = true;
    try {
      const r = await stOverruleAnswer({ sessionId: session.id, item: cur.item, answerId: cur.answerId, before: cur.conceptBefore, fmt: cur.fmt, to, verdict: stStoredVerdict(cur.result) });
      if (r.concept) { concepts.set(r.concept.id, r.concept); cur.concept = r.concept; }
      cur.result = { ...cur.result, rating: r.rating, label: r.stored.label };
      if (current !== cur || ctx.disposed()) return;
      renderTypedFeedback(cur, cur.result);
      pulseSeg(cur.item.id, to === 'right' ? 'ok' : 'no');
    } finally { cur.busy = false; }
    ctx.root.focus();
  }

  /** His wording and his answer for the question, kept in the bank; the card shows them at once. */
  function editQuestion(step) {
    const cur = current;
    if (cur && cur.editing && cur.editForm) { if (step === 'save') cur.editForm.submit(); else if (step === 'cancel') cur.editForm.cancel(); return; }
    if (!cur || cur.busy || cur.editing || step) return;
    cur.editing = true;
    if (cur.saver) cur.saver.flush();
    // The form is the one thing to act on while it is open: the card and the action row step aside.
    cur.card.hidden = true;
    cur.fb.hidden = true;
    ctl.hidden = true;
    const close = (q2) => {
      cur.editForm.element.remove();
      cur.editForm = null;
      cur.editing = false;
      ctl.hidden = past.at >= 0;
      if (current !== cur || ctx.disposed()) return;
      if (q2 && !cur.answered) { renderItem(); return; }
      if (q2) {
        cur.card.querySelector('.st-card__q').replaceChildren(stMd(q2.stem));
        cur.card.querySelectorAll('.st-opt__text').forEach((t, i) => t.replaceChildren(stMd((q2.options || [])[i] ?? '')));
      }
      cur.card.hidden = false;
      cur.fb.hidden = false;
      if (cur.typedField && !cur.answered) cur.typedField.focus(); else ctx.root.focus();
    };
    cur.editForm = stEditForm(qwrap, cur.q, { sessionId: session.id, before: cur.card, onCancel: () => close(null), onSave: async (patch) => {
      const q2 = await stSaveQuestionEdit(cur.q, patch);
      questions.set(q2.id, q2);
      cur.q = q2;
      close(q2);
    } });
  }

  // ── Source, Explain, Hide, Skip, Next ──
  async function showSource() {
    const cur = current;
    if (!cur) return;
    try {
      const opened = await stShowSource(cur.q);
      if (opened) { source.open = true; source.uri = typeof opened === 'string' ? opened : ''; }
    }
    catch (err) { try { await _api.window.showWarningMessage(`Could not open the source: ${stSentence(stErrText(err))}`); } catch { /* noop */ } }
  }

  async function closeSource() {
    source.open = false;
    const uri = source.uri;
    source.uri = '';
    if (uri && typeof stCloseSourceEditor === 'function') await stCloseSourceEditor(uri);
    if (!ctx.disposed()) ctx.root.focus();
  }

  async function explain() {
    const cur = current;
    // Asked once per card; Enter after it moves on (the pane takes the focus back from the button).
    if (!cur || !cur.answered || cur.explaining || cur.explained) return;
    cur.explaining = true;
    ctx.root.focus();
    let block = cur.fb.querySelector('.st-explain');
    if (!block) {
      block = stBlock(null, 'div', 'st-explain');
      const quote = cur.fb.querySelector('.st-quote');
      if (quote && quote.nextSibling) cur.fb.insertBefore(block, quote.nextSibling); else cur.fb.appendChild(block);
    }
    block.classList.add('st-explain--busy');
    block.textContent = 'Explaining…';
    let text = '';
    try {
      const full = await stExplain(cur.q, {
        chosen: cur.chosen != null ? String(cur.chosen) : '',
        typed: cur.typed || '',
        modelId, numCtx,
        onChunk: (chunk) => { text += String(chunk || ''); block.textContent = text; },
      });
      if (current !== cur) return;
      block.classList.remove('st-explain--busy');
      block.replaceChildren(stMd(String(full || text || 'Nothing to add: the anchor says it.')));
      cur.explained = true;
    } catch (err) {
      block.classList.remove('st-explain--busy');
      block.textContent = `Could not explain: ${stSentence(stErrText(err))}`;
    } finally { cur.explaining = false; }
  }

  async function hideQuestion() {
    const cur = current;
    if (!cur || cur.busy) return;
    const reasons = ['Wrong answer', 'Not in the text', 'Ambiguous', 'Other'].map((label) => ({ label }));
    const pick = await _api.window.showQuickPick(reasons, { placeholder: 'Why hide this question?' });
    if (!pick || current !== cur || ctx.disposed()) return;
    const reason = Array.isArray(pick) ? (pick[0] && pick[0].label) : pick.label;
    await stHideQuestion(cur.q.id, reason || 'Other');
    _emitDataChanged();
    if (cur.answered) { await next(); return; }
    cur.busy = true;
    await stAnswerItem(cur.item.id, { status: 'skipped', chosen: '', typed: '', verdict: null, retried: 0, formatUsed: cur.fmt }, stNow());
    cur.item.status = 'skipped';
    queue.splice(index, 1);
    await leave(cur);
    cur.busy = false;
    renderItem();
  }

  async function skip() {
    const cur = current;
    if (!cur || cur.answered || cur.busy) return;
    if (queue.length - index <= 1) return;
    cur.busy = true;
    skipped.add(cur.item.id);
    queue.splice(index, 1);
    queue.push(cur.item);
    await leave(cur);
    cur.busy = false;
    renderItem();
  }

  function leave(cur) {
    if (cur.saver) cur.saver.flush();
    cur.fb.classList.remove('st-fb--show');
    cur.card.classList.add('st-card--leaving');
    return stAfterAnimation(cur.card, 220);
  }

  async function next() {
    const cur = current;
    if (!cur || cur.busy) return;
    if (!cur.answered) { if (cur.fmt !== 'mc') void check(); return; }
    cur.busy = true;
    if (cur.ungraded) {
      await stAnswerItem(cur.item.id, { status: 'skipped', chosen: '', typed: cur.typed || '', verdict: null, retried: 0, formatUsed: cur.fmt }, stNow());
      cur.item.status = 'skipped';
    }
    await leave(cur);
    if (ctx.disposed()) return;
    index++;
    renderItem();
  }

  async function finishDraw() {
    current = null;
    stStopRun(session.id);
    await stUpdateSession(session.id, { position: drawItems.length, finishedAt: stNow(), seconds });
    bus.emit('session', { sessionId: session.id, seconds });
    _emitDataChanged();
    ctx.setRoute({ view: 'results', sessionId: session.id });
  }

  async function endSession() {
    const answered = drawItems.filter((i) => stItemAnswered(i)).length;
    const ok = await _api.window.showConfirmModal({
      message: 'End this session?',
      detail: `${answered} of ${drawItems.length} answered. The results stay; Refresh picks the scope up again.`,
      confirmLabel: 'End Session',
    });
    if (!ok || ctx.disposed()) return;
    stStopRun(session.id);
    await stUpdateSession(session.id, { finishedAt: stNow(), seconds });
    bus.emit('session', { sessionId: session.id, seconds });
    _emitDataChanged();
    ctx.setRoute({ view: 'results', sessionId: session.id });
  }

  // ── Keys, scoped to the focusable pane root ──
  const onKey = (e) => {
    const cur = current;
    const t = e.target;
    const onControl = !!(t && typeof t.closest === 'function' && t.closest('button, summary, a'));
    // Looking back: Enter or → goes forward, ← further back, Esc back to the question he was on.
    if (past.at >= 0) {
      if (e.key === 'Escape') { e.preventDefault(); past.at = lastPast(); forward(); return; }
      if ((e.key === 'Enter' || e.key === ' ') && onControl) return;
      if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); forward(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); previous(); }
      return;
    }
    // Waiting for the next question: Esc still asks to end.
    if (!cur) { if (waiting && e.key === 'Escape') { e.preventDefault(); void endSession(); } return; }
    if (cur.editing) return; // the form takes its own keys
    const inField = (typeof HTMLInputElement !== 'undefined' && t instanceof HTMLInputElement) || (typeof HTMLTextAreaElement !== 'undefined' && t instanceof HTMLTextAreaElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      // The first Esc closes the source Show Source opened beside the
      // session; only with no source open does Esc ask to end.
      if (source.open) { void closeSource(); return; }
      void endSession();
      return;
    }
    if (inField || ((e.key === 'Enter' || e.key === ' ') && onControl)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); previous(); return; }
    if (cur.fmt === 'mc' && /^[1-5]$/.test(e.key)) { e.preventDefault(); void choose(Number(e.key) - 1); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (cur.fmt !== 'mc' && !cur.answered) void check(); else void next(); return; }
    const k = String(e.key).toLowerCase();
    if (k === 's') { if (cur.answered) { e.preventDefault(); void showSource(); } return; }
    if (k === 'r') { if (cur.retryBtn) { e.preventDefault(); retry(); } return; }
    if (k === 'e') { if (cur.answered) { e.preventDefault(); void explain(); } return; }
    if (k === 'k') { if (!cur.answered) { e.preventDefault(); void skip(); } return; }
    if (k === 'm') { e.preventDefault(); void cur.mark.toggle(); return; }
    if (k === 'g') { if (cur.ungraded) { e.preventDefault(); gradeAgain(); } return; }
    if (k === 'd') { if (cur.answered && !cur.ungraded) { e.preventDefault(); void stDiscussInChat(cur.q, stItemAsShown(cur)); } return; }
  };
  ctx.root.addEventListener('keydown', onKey);
  ctx.add({ dispose: () => { ctx.root.removeEventListener('keydown', onKey); if (current && current.saver) current.saver.flush(); stSetOnScreen(session.id, 0); } });
  // What the session's commands (Previous Question, Mark Question…, Edit Question…) do on this screen.
  ctx.add(stOfferSessionActions(session.id, ctx.root, {
    previous, edit: editQuestion, gradeAgain, overrule: (to) => void overruleAnswer(to),
    next: () => { if (past.at >= 0) forward(); else if (current && current.fmt !== 'mc' && !current.answered) void check(); else void next(); },
    mark: () => { if (current && current.mark) void current.mark.toggle(); },
    discuss: () => { if (past.at < 0 && current && current.answered && !current.ungraded) void stDiscussInChat(current.q, stItemAsShown(current)); },
  }));

  const making = stMakingStrip(sess, session, ctx, { before: main, size: Number(stProp(session, 'size', 0)) || Number(cfg('sessionSize', 20)) || 20, onFed: absorb });
  renderItem();
  if (making.live()) absorb(); // what arrived while this screen was being built
}

/** The small line under a missed concept when the verdict carried no note:
 *  what was chosen, or how many points a typed answer missed. */
function stMissedNote(item, q) {
  if (!item || !q) return '';
  const fmt = item.formatUsed || q.format;
  if (fmt === 'mc') {
    const i = Number(item.chosen);
    const text = Array.isArray(q.options) && item.chosen !== '' && q.options[i] !== undefined ? q.options[i] : '';
    const chose = text ? `Chose “${stTruncate(String(text), 60)}”` : 'No option chosen';
    return item.retried ? `${chose} · retried` : chose;
  }
  const v = item.verdict && typeof item.verdict === 'object' ? item.verdict : null;
  const points = v && Array.isArray(v.points) ? v.points : [];
  const missedPts = points.filter((p) => p && p.status !== 'hit').length;
  if (v && v.contradiction) return 'Typed answer contradicted the source';
  if (points.length) return `Typed answer missed ${missedPts} of ${points.length} ${points.length === 1 ? 'point' : 'points'}`;
  return item.typed ? 'Typed answer missed the mark' : 'Nothing written down';
}

// ── Results ─────────────────────────────────────────────────────────────────

async function renderResults(host, route, ctx) {
  const now = stNow();
  const session = await stGetSession(route.sessionId);
  if (!session) throw new Error('This session no longer exists.');
  stSessionWord(session.id, undefined); // finished: the tab says no more than its name
  const scope = stSessionScope(session);
  const isBank = scope.kind === 'bank';
  const isTest = session.mode === 'test';
  const materialIds = Array.isArray(scope.materialIds) ? scope.materialIds : [];
  const allItems = (await stListSessionItems(session.id)) || [];
  const draw = allItems.reduce((m, i) => Math.max(m, Number(i.draw) || 0), 0);
  // The draw on screen: everything below (the score, the missed list, what
  // Send Missed sends) is about these items and no earlier draw.
  const drawItems = allItems.filter((i) => (Number(i.draw) || 0) === draw).sort((a, b) => (a.ord || 0) - (b.ord || 0));
  const questions = await stQuestionMap(scope, drawItems.map((i) => i.questionId));
  const conceptList = await stSessionConcepts(materialIds, questions);
  const scopeConcepts = isBank ? [] : stConceptsInScope(conceptList.filter((c) => !materialIds.length || materialIds.includes(c.materialId)), scope);
  const concepts = new Map(conceptList.map((c) => [c.id, c]));
  // stSessionSummary reads conceptId off each item; the rows carry only the question id.
  const enriched = drawItems.map((i) => ({ ...i, conceptId: (questions.get(i.questionId) || {}).conceptId || 0 }));
  const summary = stSessionSummary(enriched, conceptList) || { right: 0, wrong: 0, skipped: 0, answered: 0, missed: [] };
  // One row per missed concept, its note from the most recent miss.
  const missed = (Array.isArray(summary.missedConcepts) ? summary.missedConcepts : []).map((m) => ({ ...m, note: m.note || stMissedNote(enriched.find((i) => i.questionId === m.questionId && i.status === 'wrong'), questions.get(m.questionId)) }));
  const cov = stCoverageOf(scopeConcepts, now);
  const size = drawItems.length || Number(stProp(session, 'size', 0)) || 0;
  const sessionSize = Number(stProp(session, 'size', 0)) || Number(cfg('sessionSize', 20)) || 20;
  const refreshes = Number(stProp(session, 'refreshes', 0)) || 0;
  const answerFormat = stProp(session, 'answerFormat', 'mixed');
  const flashcards = await stFlashcardsAvailable();
  // Every question in scope asked: the next Refresh repeats, missed first.
  const earlier = new Set(allItems.filter((i) => (Number(i.draw) || 0) < draw).map((i) => i.questionId));
  let willRepeat = false;
  try { willRepeat = await stRefreshWillRepeat({ ...session, scope }, { drewRepeats: drawItems.some((i) => earlier.has(i.questionId)) }); } catch { willRepeat = false; }
  let repeatLine = '';
  if (willRepeat) {
    try { repeatLine = stRepeatLineText(await stScopeUnseenCount({ ...session, scope })); } catch { repeatLine = stRepeatLineText(0); }
  }

  // A Test's answers are marked in the background; pick up any the queue
  // lost (the app closed mid-marking) and wait for the rest, quietly.
  let pending = [];
  if (isTest && drawItems.some((i) => i.status === 'answered')) {
    let modelId = stProp(session, 'model', '');
    if (!modelId) { try { modelId = (await stPickModel(materialIds.length ? await stGetMaterial(materialIds[0]) : null)) || ''; } catch { modelId = ''; } }
    pending = stEnsureTestGrades(session.id, drawItems, questions, { modelId, numCtx: Number(stProp(session, 'numCtx', 0)) || 0 });
  }
  const marking = pending.length > 0;

  // What Send Missed would send, counted by the same function that sends it.
  let cardCount = 0;
  if (flashcards && !marking) {
    try {
      const groups = typeof stMissedCardGroups === 'function' ? await stMissedCardGroups(session, drawItems) : [];
      cardCount = (groups || []).reduce((n, g) => n + ((g && g.cards) || []).length, 0);
    } catch { cardCount = 0; }
  }

  const sess = el('div', 'st-sess');
  host.appendChild(sess);
  stToolbar(sess, {
    name: session.name,
    meta: `${ST_MODE_LABELS[session.mode] || session.mode} · ${ST_ANSWER_LABELS[answerFormat] || answerFormat}`,
    strand: false, closeTitle: 'Close', onClose: () => ctx.closeTab(),
  });
  const main = el('div', 'st-sess-main');
  sess.appendChild(main);
  const res = el('div', 'st-res');
  main.appendChild(res);

  const top = el('div', 'st-res__top');
  const left = el('div', '');
  const big = el('div', 'st-res__big', String(summary.right || 0));
  big.appendChild(el('small', '', `of ${size}`));
  left.appendChild(big);
  const under = el('div', 'st-res__under');
  // The refresh count only once there is one to count.
  const refreshText = refreshes > 0 ? ` · ${refreshes} ${refreshes === 1 ? 'refresh' : 'refreshes'} so far` : '';
  if (isBank) {
    under.appendChild(document.createTextNode(`${scope.label || session.name}${refreshText}`));
  } else {
    under.appendChild(document.createTextNode(`${scope.label || session.name} is `));
    under.appendChild(el('b', '', `${cov.clean} of ${cov.total} concepts clean`));
    under.appendChild(document.createTextNode(` · ${Math.max(0, cov.total - cov.clean)} to go${refreshText}`));
  }
  if (willRepeat) under.appendChild(document.createTextNode(` · ${repeatLine}`));
  left.appendChild(under);
  top.appendChild(left);
  const acts = el('div', 'st-res__acts');
  if (flashcards) {
    const sendBtn = _api.ui.createButton(acts, { id: 'study.results.sendToFlashcards',
      label: 'Send Missed to Flashcards', icon: 'layers', kind: 'secondary', disabled: marking || cardCount === 0,
      title: marking ? 'Offered once every answer is marked.' : cardCount ? 'One card per missed concept, with the anchor as its source.' : 'Nothing missed this session.',
      onClick: async () => {
        sendBtn.disabled = true;
        try {
          const r = await stSendMissedToFlashcards(session, { items: drawItems });
          const n = r && typeof r.count === 'number' ? r.count : 0;
          await _api.window.showInformationMessage(`${n} ${n === 1 ? 'card' : 'cards'} sent to Flashcards.`);
        } catch (err) {
          sendBtn.disabled = false;
          try { await _api.window.showErrorMessage(`Could not send: ${stSentence(stErrText(err))}`); } catch { /* noop */ }
        }
      },
    });
    if (!marking) sendBtn.appendChild(el('span', 'st-faint', `· ${cardCount}`));
  }
  _api.ui.createButton(acts, { id: 'study.results.refresh',
    label: 'Refresh', icon: 'refresh-cw', kind: 'primary', title: willRepeat ? `Draws ${sessionSize} again from the same scope, missed questions first.` : `Draws the next ${sessionSize} from the same scope, weak concepts first.`,
    onClick: async () => {
      await stUpdateSession(session.id, { refreshes: refreshes + 1, finishedAt: 0, position: 0 });
      _emitDataChanged();
      ctx.setRoute({ view: 'generating', sessionId: session.id });
    },
  });
  top.appendChild(acts);
  res.appendChild(top);

  // The coverage bar: one segment per concept in scope (a bank has none).
  if (!isBank) {
    const bar = el('div', 'st-cov');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `${cov.clean} clean, ${cov.weak} weak, ${cov.unasked} unasked`);
    const states = Array.isArray(cov.states) ? cov.states : [];
    scopeConcepts.forEach((c, i) => {
      const s = typeof states[i] === 'string' ? states[i] : stConceptState(c, now, { staleDays: Number(cfg('staleDays', 14)) || 14 });
      const seg = el('i', stCovClass(s) + (s === 'clean' ? ' just' : ''));
      seg.style.setProperty('--st-i', String(i));
      seg.title = c.title;
      bar.appendChild(seg);
    });
    res.appendChild(bar);
    const covl = el('div', 'st-covl');
    const legend = (n, word) => { const s = el('span', ''); s.appendChild(el('b', '', String(n))); s.appendChild(document.createTextNode(` ${word}`)); covl.appendChild(s); };
    legend(cov.clean, 'clean');
    legend(cov.weak, 'weak');
    legend(cov.unasked, 'unasked');
    if (cov.stale) legend(cov.stale, 'stale');
    res.appendChild(covl);
  }

  if (isTest) {
    // Test: every item with its verdict and per-point feedback.
    const answersBox = el('div', 'st-missed');
    _api.ui.createSectionLabel(answersBox, 'Answers');
    if (marking) {
      const line = el('div', 'st-marking');
      answersBox.appendChild(line);
      const answeredItems = drawItems.filter((i) => stItemAnswered(i) || (i.verdict && i.verdict.ungraded));
      const paintMarking = () => {
        const marked = answeredItems.filter((i) => i.status !== 'answered').length;
        line.textContent = `Marking ${Math.min(answeredItems.length, marked + 1)} of ${answeredItems.length}…`;
      };
      paintMarking();
      const off = bus.on('session', (d) => {
        if (!d || Number(d.sessionId) !== Number(session.id)) return;
        const it = drawItems.find((i) => i.id === d.itemId);
        if (it && d.status) it.status = d.status;
        paintMarking();
      });
      let live = true;
      ctx.add({ dispose: () => { live = false; stOff(off); } });
      void Promise.allSettled(pending).then(() => { if (live && !ctx.disposed()) ctx.rerender(); });
    }
    const list = el('div', 'st-review');
    let n = 0;
    for (const item of drawItems) {
      const q = questions.get(item.questionId);
      if (!q) continue;
      n++;
      list.appendChild(stReviewItemEl(item, q, concepts.get(q.conceptId), n));
    }
    if (!n) list.appendChild(el('div', 'st-muted', 'No answers yet.'));
    answersBox.appendChild(list);
    res.appendChild(answersBox);
  } else {
    // Missed this session.
    const missedBox = el('div', 'st-missed');
    _api.ui.createSectionLabel(missedBox, 'Missed this session');
    if (!missed.length) {
      missedBox.appendChild(el('div', 'st-muted', 'Nothing missed.'));
    }
    for (const m of missed) {
      const c = concepts.get(m.conceptId);
      const q = questions.get(m.questionId);
      const row = el('div', 'st-mrow');
      const cell = el('div', 'st-mrow__c', c ? c.title : (q ? stTruncate(q.stem, 60) : 'Concept'));
      if (m.note) cell.appendChild(el('small', '', m.note));
      row.appendChild(cell);
      const page = q ? q.sourcePage : (c ? c.page : 0);
      const pg = el('button', 'st-mrow__pg');
      pg.type = 'button';
      pg.textContent = q ? stPageLabel(q, page) : (page ? `p. ${page}` : 'Source');
      pg.title = 'Open the page beside this.';
      pg.addEventListener('click', () => {
        if (q) void stShowSource(q);
        else if (c) void stShowSource({ id: 0, materialId: c.materialId, conceptId: c.id, format: 'short', stem: c.title, sourcePage: c.page, sourceQuote: c.anchorQuote, sourceUri: '', origin: 'generated' });
      });
      row.appendChild(pg);
      const stEl = el('span', `st-mrow__st${m.secondMiss || m.count > 1 ? ' st-mrow__st--w' : ''}`);
      stEl.appendChild(el('i', ''));
      stEl.appendChild(document.createTextNode(stMissedStatusText(m)));
      row.appendChild(stEl);
      missedBox.appendChild(row);
    }
    res.appendChild(missedBox);
  }

  const ft = el('div', 'st-res__ft');
  // Said once: when the under line says Refresh repeats, the footer does not say otherwise.
  ft.appendChild(el('span', 'st-res__lhs', willRepeat ? '' : `Refresh draws the next ${sessionSize}, weak concepts first.`));
  if (!isTest) _api.ui.createButton(ft, { id: 'study.results.review', label: 'Review Answers', kind: 'ghost', onClick: () => ctx.setRoute({ view: 'review', sessionId: session.id }) });
  res.appendChild(ft);
}

// ── Review ──────────────────────────────────────────────────────────────────

async function renderReview(host, route, ctx) {
  const session = await stGetSession(route.sessionId);
  if (!session) throw new Error('This session no longer exists.');
  const scope = stSessionScope(session);
  const materialIds = Array.isArray(scope.materialIds) ? scope.materialIds : [];
  const items = ((await stListSessionItems(session.id)) || []).slice().sort((a, b) => ((a.draw || 0) - (b.draw || 0)) || ((a.ord || 0) - (b.ord || 0)));
  const questions = await stQuestionMap(scope, items.map((i) => i.questionId));
  const concepts = new Map((await stSessionConcepts(materialIds, questions)).map((c) => [c.id, c]));

  const sess = el('div', 'st-sess');
  host.appendChild(sess);
  stToolbar(sess, { name: session.name, meta: 'Review', strand: false, closeTitle: 'Back to Results', onClose: () => ctx.setRoute({ view: 'results', sessionId: session.id }) });
  const main = el('div', 'st-sess-main');
  sess.appendChild(main);
  const list = el('div', 'st-review');
  main.appendChild(list);

  let n = 0;
  for (const item of items) {
    const q = questions.get(item.questionId);
    if (!q) continue;
    n++;
    list.appendChild(stReviewItemEl(item, q, concepts.get(q.conceptId), n));
  }
  if (!n) list.appendChild(el('div', 'st-muted', 'No answers yet.'));
}

// ── Learn ───────────────────────────────────────────────────────────────────

async function renderLearn(host, route, ctx) {
  const material = await stGetMaterial(route.materialId);
  if (!material) throw new Error('This material no longer exists.');
  const sections = stHasSections(material) ? ((await stListSections(material.id)) || []) : [];
  const section = route.sectionId ? sections.find((s) => s.id === route.sectionId) || null : null;
  // A chapter's concepts by its page range, so a parent chapter includes its subsections'.
  const concepts = ((section
    ? (typeof stConceptsForSections === 'function' ? await stConceptsForSections([section.id]) : await stListConcepts({ sectionIds: [section.id] }))
    : await stListConcepts({ materialIds: [material.id] })) || [])
    .slice()
    .sort((a, b) => (a.ord || 0) - (b.ord || 0) || (a.page || 0) - (b.page || 0));

  const main = el('div', 'st-sess-main');
  host.appendChild(main);
  const learn = el('div', 'st-learn');
  main.appendChild(learn);

  const eyebrow = el('div', 'st-eyebrow');
  eyebrow.appendChild(el('span', 'st-eyebrow__cpt', section ? `${stTruncate(material.label, 32)} · chapter ${(sections.indexOf(section) + 1) || ''}`.trim() : stTruncate(material.label, 48)));
  eyebrow.appendChild(el('span', 'st-eyebrow__dot'));
  const from = section ? stProp(section, 'pageFrom', 0) : 1, to = section ? stProp(section, 'pageTo', 0) : stProp(material, 'pageCount', 0);
  eyebrow.appendChild(el('span', 'st-eyebrow__src', `${from && to ? `pp. ${from}–${to} · ` : ''}${concepts.length} ${concepts.length === 1 ? 'concept' : 'concepts'}`));
  learn.appendChild(eyebrow);
  learn.appendChild(el('h3', 'st-learn__h', section ? section.title : material.label));
  learn.appendChild(el('div', 'st-learn__sub', 'Each line is one concept, as the text states it. A page opens the PDF beside this.'));

  if (!concepts.length) {
    _api.ui.createEmptyState(learn, {
      icon: 'px-study',
      headline: 'No concepts mapped yet.',
      hint: 'Practice This Chapter builds the concept map first.',
    });
  }
  for (const c of concepts) {
    const pt = el('div', 'st-learn__pt');
    const text = el('span', '');
    text.appendChild(el('b', '', c.title));
    if (c.summary) { text.appendChild(document.createTextNode(' ')); text.appendChild(stMd(c.summary)); }
    pt.appendChild(text);
    const pg = el('button', 'st-learn__pg');
    pg.type = 'button';
    pg.textContent = c.page ? `p. ${c.page}` : 'Source';
    pg.title = 'Open the page beside this.';
    pg.addEventListener('click', () => void stShowSource({
      id: 0, materialId: material.id, conceptId: c.id, format: 'short', stem: c.title,
      sourcePage: c.page, sourceQuote: c.anchorQuote, sourceUri: material.kind === 'pdf' ? material.uri : '', origin: 'generated',
    }));
    pt.appendChild(pg);
    learn.appendChild(pt);
  }

  const ft = el('div', 'st-learn__ft');
  ft.appendChild(el('span', '', `${concepts.length} ${concepts.length === 1 ? 'concept' : 'concepts'}`));
  _api.ui.createButton(ft, { id: 'study.learn.practice',
    label: 'Practice This Chapter', kind: 'primary',
    onClick: () => void stOpenSetup({ materialIds: [material.id], sectionId: section ? section.id : undefined }),
  });
  learn.appendChild(ft);
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 61: HOME — what Study opens on
// ═══════════════════════════════════════════════════════════════════════════════
//
// One tab ('home', titled "Study"), the first thing he sees: what to do today
// across every subject (each line opens the thing to work on), where he
// stands (the days to each exam, this week done against planned), and the
// plan as a calendar of every subject, read by week or by month and changed
// in place: a day's work moved to another day (dragged, or from the day's
// menu by keys or a finger), a day taken off, the work pushed on to the next
// free day, its hours set. Every change is written to the plan's own Days
// database, where a day he changed is his from then on (13-plan-model.js).
// Nothing here is stored by Study: the page is drawn from the plans and the
// subjects as they are, and again whenever they change.

const ST_HOME_CELLS = ['Type', 'Phase', 'Work', 'Floor', 'Standard', 'Stretch'];
const ST_HOME_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ST_HOME_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Hours in words: "2.5 h", under a tenth of an hour in minutes. */
function stHomeHours(h) {
  const n = Number(h) || 0;
  if (n > 0 && n < 0.1) return `${Math.max(1, Math.round(n * 60))} min`;
  return `${stPlanH(n)} h`;
}

/** How a state of a kind is said on Home: the tool's own word for it, lower case. */
const ST_HOME_STATE_ORDER = ['poor', 'middling', 'rest'];

/**
 * What to work on today in a subject, from what he knows of it: every unit's
 * items that are wrong, then the ones half known, then the ones not worked
 * yet, the kinds (questions, problems, cards) mixed so the day is not one
 * tool. Each block names the unit, the kind, how many and in which state,
 * and what opens them. At most `max`.
 */
function stHomeBlocks(progress, max = 5) {
  if (!progress) return [];
  const all = [];
  for (const row of progress.rows) {
    for (const k of row.kinds) {
      ST_HOME_STATE_ORDER.forEach((state, rank) => {
        const n = k.counts[ST_PROGRESS_STATES.indexOf(state)] || 0;
        if (!n) return;
        const word = String((k.words && k.words[state]) || ST_PROGRESS_PLAIN[state]).toLowerCase();
        all.push({ unit: row.name, rowId: row.rowId, kindId: k.id, kind: k.kind, state, rank, n, word, canOpen: !!k.canOpen, groups: (k.groups || []).map((g) => g.group) });
      });
    }
  }
  // Worst state first; within a state the kinds take turns, each with its largest block first.
  const out = [];
  for (let rank = 0; rank < ST_HOME_STATE_ORDER.length && out.length < max; rank++) {
    const byKind = new Map();
    for (const b of all.filter((x) => x.rank === rank).sort((a, b) => b.n - a.n)) { const l = byKind.get(b.kindId) || []; l.push(b); byKind.set(b.kindId, l); }
    const lists = [...byKind.values()];
    for (let i = 0; lists.some((l) => l[i]) && out.length < max; i++) for (const l of lists) if (l[i] && out.length < max) out.push(l[i]);
  }
  return out;
}

/**
 * The week before the one `today` is in, against the plan: the hours planned
 * and done in it and what slipped; this week's study days still to come
 * (today among them) and the next day with no hours, where it could go.
 * Null when the plan has no day in that week.
 */
function stHomeLookBack(days, done, today) {
  const thisMonday = stPlanAddDays(today, -stPlanWeekdayIndex(today));
  const monday = stPlanAddDays(thisMonday, -7);
  const last = (days || []).filter((d) => d.date >= monday && d.date < thisMonday);
  if (!last.length) return null;
  const planned = stPlanRound(last.reduce((t, d) => t + d.planned, 0));
  const did = stPlanRound(last.reduce((t, d) => t + (Number(done && done.get(d.date)) || 0), 0));
  const slipped = Math.round(Math.max(0, planned - did) * 10) / 10;
  const ahead = days.filter((d) => d.date >= today);
  const free = ahead.find((d) => !(d.planned > 0) && d.type !== 'Holiday');
  return { monday, planned, done: did, slipped, spread: ahead.filter((d) => d.date < stPlanAddDays(thisMonday, 7) && d.planned > 0).map((d) => d.date), free: free ? free.date : '' };
}

const stHomeMonday = (iso) => stPlanAddDays(iso, -stPlanWeekdayIndex(iso));
const stHomeMonthStart = (iso) => `${iso.slice(0, 8)}01`;
function stHomeAddMonths(iso, n) {
  const y = Number(iso.slice(0, 4)); const m = Number(iso.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12); const mm = ((m % 12) + 12) % 12;
  return `${String(yy).padStart(4, '0')}-${String(mm + 1).padStart(2, '0')}-01`;
}

/**
 * Everything the page draws, from the subjects and plans as they are: a
 * subject per entry with its plan (the one whose exam is still to come), its
 * day today, how far it is ahead or behind, and its weakest units; and the
 * days of every plan by date.
 */
function stHomeModel(today) {
  const subjects = stSubjectsShown().map((s, i) => {
    const { shown } = stPlansOfSubject(s.id, today);
    const st = shown && shown.synced && !shown.problem && shown.rules && Array.isArray(shown.days) ? shown : null;
    const out = { id: s.id, name: s.name, bankId: s.subject.bankId, hue: (i % 6) + 1, plan: null, waiting: !!shown && !st && !shown.problem, units: [] };
    const progress = stProgressOfSubject(s.id);
    out.blocks = stHomeBlocks(progress);
    // Each block's time at his measured pace for its kind, once the Work Log holds one.
    const pace = shown && shown.pace ? shown.pace.kinds : null;
    for (const b of out.blocks) { const p = pace ? pace[b.kind.toLowerCase()] : null; b.minutes = p ? Math.max(1, Math.round(b.n * p.per)) : 0; }
    if (progress) {
      out.units = stProgressWeakestFirst(progress.rows).slice(0, 3).map((r) => {
        const c = r.all || [0, 0, 0, 0];
        const total = c[0] + c[1] + c[2] + c[3];
        return { name: r.name, rowId: r.rowId, words: total ? `${c[0]} of ${total} right` : 'not started' };
      });
    } else out.units = s.units.slice(0, 3).map((u) => ({ name: u.name, rowId: u.rowId, words: u.total ? `${u.answered} of ${u.total} answered` : 'not started' }));
    if (st) {
      const done = st.done || new Map();
      const day = st.days.find((d) => d.date === today) || null;
      let plannedSoFar = 0; let doneSoFar = 0;
      for (const d of st.days) {
        if (d.date < today) plannedSoFar += d.planned;
        if (d.date <= today) doneSoFar += Number(done.get(d.date)) || 0;
      }
      out.plan = {
        id: st.plan.id, name: st.plan.name, exam: st.rules.exam, following: st.rules.following,
        daysLeft: stPlanDaysBetween(today, st.rules.exam),
        today: day ? { type: day.type, phase: day.phase, planned: day.planned, done: stPlanRound(Number(done.get(today)) || 0) } : null,
        behind: stPlanRound(plannedSoFar - (doneSoFar - (Number(done.get(today)) || 0))),
        lookBack: st.plan.lookbackWeek === stPlanAddDays(stHomeMonday(today), -7) ? null : stHomeLookBack(st.days, done, today),
      };
    }
    return out;
  });
  const byDate = new Map();
  for (const s of subjects) {
    if (!s.plan) continue;
    const st = _stPlans.get(s.plan.id);
    for (const d of st.days) {
      const list = byDate.get(d.date) || [];
      list.push({ subject: s, planId: s.plan.id, date: d.date, type: d.type, phase: d.phase, planned: d.planned, done: st.done ? stPlanRound(Number(st.done.get(d.date)) || 0) : 0, edited: !!d.kept, past: d.date < today });
      byDate.set(d.date, list);
    }
  }
  return { today, subjects, byDate };
}

/**
 * What Study has for the app's Home: one card for today, from the same model
 * its own front page draws. The number is the hours the plans give today
 * (every subject's together), the line says the phase and what is done, and
 * the action starts a session on the subject with the most hours today.
 * Null when no plan gives today any hours.
 */
function stHomeCard(model) {
  const withToday = model.subjects.filter((s) => s.plan && s.plan.today && s.plan.today.planned > 0);
  if (!withToday.length) return null;
  const planned = stPlanRound(withToday.reduce((sum, s) => sum + s.plan.today.planned, 0));
  const done = stPlanRound(withToday.reduce((sum, s) => sum + (s.plan.today.done || 0), 0));
  const lead = withToday.slice().sort((a, b) => b.plan.today.planned - a.plan.today.planned)[0];
  const doneWords = done > 0 ? `${stHomeHours(done)} done.` : 'Not started.';
  const where = withToday.length === 1
    ? `${lead.name}${lead.plan.today.phase ? `, ${lead.plan.today.phase}` : ''}.`
    : `${withToday.length} subjects.`;
  return {
    id: 'today', icon: 'px-study', number: String(planned), unit: planned === 1 ? 'hour planned' : 'hours planned',
    line: `${where} ${doneWords}`,
    action: { label: 'Start Session', icon: 'play', command: 'study.open', args: [{ bankIds: [lead.bankId] }] },
  };
}

/** The app's Home: Study's card for today, read when Home asks and when Study's data changed. */
function registerHomeCard(context) {
  if (typeof _api.home?.registerCardProvider !== 'function') return;
  context.subscriptions.push(_api.home.registerCardProvider({
    id: 'today',
    read: async () => stHomeCard(stHomeModel(stPlanToday())),
    onDidChange: (listener) => onDataChanged(() => listener()),
  }));
}

// ── Changing a day ──────────────────────────────────────────────────────────

/** A plan's Days rows by date, read now. */
async function stHomeDayRows(st) {
  const door = stSubjectDoor();
  if (!door) return null;
  const rows = await door.listRows(st.plan.daysDb);
  const map = new Map();
  for (const r of rows) { const date = stPlanDateOf(stPlanCell(r.values, 'Date')); if (date) map.set(date, r); }
  return { door, map };
}

const stHomeCellsOf = (row) => Object.fromEntries(ST_HOME_CELLS.map((c) => { const v = stPlanCell(row.values, c); return [c, v === undefined || v === '' ? null : v]; }));
const stHomeRestCells = () => ({ Type: 'Rest', Phase: null, Work: 0, Floor: 0, Standard: 0, Stretch: 0 });

/** Run a change to a plan's days after whatever the plan is doing; false when it could not be made. */
async function stHomeChange(planId, change) {
  const st = _stPlans.get(Number(planId));
  if (!st || st.problem || !st.synced) return false;
  let ok = false;
  await stPlanEnqueue(st, async () => {
    const got = await stHomeDayRows(st);
    if (!got) return;
    const updates = change(got.map, st) || [];
    if (!updates.length) return;
    stPlanLive(st);
    await got.door.updateRows(st.plan.daysDb, updates);
    ok = true;
  });
  return ok;
}

/** Two days change places: each takes the other's Type, Phase and hours. */
function stHomeMoveDay(planId, from, to) {
  if (from === to) return Promise.resolve(false);
  return stHomeChange(planId, (rows) => {
    const a = rows.get(from); const b = rows.get(to);
    if (!a || !b) return [];
    return [{ pageId: a.pageId, values: stHomeCellsOf(b) }, { pageId: b.pageId, values: stHomeCellsOf(a) }];
  });
}

/** The day is a rest day: its work is dropped. */
function stHomeDayOff(planId, date) {
  return stHomeChange(planId, (rows) => { const r = rows.get(date); return r ? [{ pageId: r.pageId, values: stHomeRestCells() }] : []; });
}

/**
 * The day is taken off and its work pushed on: each day after it takes the
 * work of the day before, up to the next day with no hours, which takes the
 * last of it. With no free day before the exam, nothing is changed.
 */
function stHomePushDay(planId, date) {
  return stHomeChange(planId, (rows, st) => {
    const days = st.days.filter((d) => d.date >= date);
    const free = days.findIndex((d, i) => i > 0 && !(d.planned > 0));
    if (free < 1) return [];
    const span = days.slice(0, free + 1).map((d) => rows.get(d.date));
    if (span.some((r) => !r)) return [];
    const updates = [{ pageId: span[0].pageId, values: stHomeRestCells() }];
    for (let i = 1; i < span.length; i++) updates.push({ pageId: span[i].pageId, values: stHomeCellsOf(span[i - 1]) });
    return updates;
  });
}

/** The day's hours in the plan he follows are set to `hours` (study time at work first, as the day had it). */
function stHomeSetHours(planId, date, hours) {
  const want = Math.max(0, Math.round((Number(hours) || 0) * 100) / 100);
  return stHomeChange(planId, (rows, st) => {
    const r = rows.get(date);
    if (!r) return [];
    const cells = stHomeCellsOf(r);
    const work = Math.min(stPlanHours(cells.Work), want);
    const values = { ...cells, Work: work, [st.rules.following]: stPlanRound(want - work) };
    if (want > 0 && (!values.Type || values.Type === 'Rest')) values.Type = 'Study';
    if (!(want > 0)) values.Type = 'Rest';
    return [{ pageId: r.pageId, values }];
  });
}

/**
 * Last week's slipped hours, absorbed as he chose: 'spread' adds them in
 * equal parts to this week's study days still to come, 'free' puts them on
 * the next day with no hours as a catch-up day, 'none' changes nothing. The
 * week is then answered: the offer is not made for it again.
 */
async function stCmdHomeAbsorb(planId, how) {
  const st = _stPlans.get(Number(planId));
  if (!st || !Array.isArray(st.days) || !st.rules) return false;
  const today = stPlanToday();
  const look = stHomeLookBack(st.days, st.done, today);
  if (!look) return false;
  let ok = true;
  if (how === 'spread' && look.slipped > 0 && look.spread.length) {
    const each = Math.round((look.slipped / look.spread.length) * 4) / 4;
    ok = await stHomeChange(planId, (rows) => look.spread.map((date) => rows.get(date)).filter(Boolean).map((r) => { const c = stHomeCellsOf(r); return { pageId: r.pageId, values: { ...c, [st.rules.following]: stPlanRound(stPlanHours(c[st.rules.following]) + each) } }; }));
  } else if (how === 'free' && look.slipped > 0 && look.free) {
    ok = await stHomeChange(planId, (rows) => { const r = rows.get(look.free); return r ? [{ pageId: r.pageId, values: { ...stHomeCellsOf(r), Type: 'Catch-up', Work: 0, [st.rules.following]: look.slipped } }] : []; });
  } else if (how !== 'none') return false;
  if (!ok) return false;
  stPlanLive(st);
  await db.run('UPDATE st_plans SET lookback_week = ? WHERE id = ?', [look.monday, st.plan.id]);
  st.plan.lookbackWeek = look.monday;
  _emitDataChanged();
  return true;
}

/** Whether a day's work can be pushed on: a free day lies between it and the exam. */
function stHomeCanPush(planId, date) {
  const st = _stPlans.get(Number(planId));
  if (!st || !Array.isArray(st.days)) return false;
  return st.days.filter((d) => d.date >= date).findIndex((d, i) => i > 0 && !(d.planned > 0)) >= 1;
}

// ── The page ────────────────────────────────────────────────────────────────

function stOpenHome() {
  return stOpenPane({ view: 'home' });
}

/** The Home page on screen: what its commands reach (null while none is drawn). */
let _stHome = null;

/** Home's calendar: 'prev', 'next' or 'today'. */
function stCmdHomeShow(what) {
  if (!_stHome) return false;
  _stHome.show(String(what || ''));
  return true;
}

/** The menu of one subject's work on one day, opened at its button on Home. */
function stCmdHomeDay(planId, date) {
  if (!_stHome) return false;
  return _stHome.day(Number(planId) || 0, String(date || ''));
}

async function renderHome(host, route, ctx) {
  const ui = _api.ui;
  const page = ui.createBlock(host, 'div', { className: 'st-home' });
  const inner = ui.createBlock(page, 'div', { className: 'st-home__in' });
  const view = { mode: 'week', anchor: '' };
  let parts = [];
  let drawn = '';
  let first = true;
  let dragged = false;
  const chips = new Map();
  stProgressWant();

  const say = ui.createBlock(page, 'div', { className: 'st-sr', attrs: { role: 'status', 'aria-live': 'polite' } });
  const tell = (text) => { say.textContent = ''; say.textContent = text; };

  const act = async (run, done) => {
    try {
      const ok = await run();
      tell(ok ? done : 'Nothing was changed.');
    } catch (err) {
      if (!stIsStopped(err)) { console.warn('[Study] the day could not be changed:', err && err.message); tell('The day could not be changed.'); }
    }
  };

  const dayMenu = (anchor, item) => {
    const words = stPlanDateWords(item.date);
    const items = [
      { label: 'Move One Day Earlier', icon: 'arrow-left', disabled: item.past || stPlanAddDays(item.date, -1) < stPlanToday(), onSelect: () => void act(() => stHomeMoveDay(item.planId, item.date, stPlanAddDays(item.date, -1)), `${item.subject.name}: ${words} and the day before changed places.`) },
      { label: 'Move One Day Later', icon: 'arrow-right', disabled: item.past, onSelect: () => void act(() => stHomeMoveDay(item.planId, item.date, stPlanAddDays(item.date, 1)), `${item.subject.name}: ${words} and the day after changed places.`) },
      { label: 'Push to the Next Free Day', icon: 'chevrons-right', disabled: item.past || !(item.planned > 0) || !stHomeCanPush(item.planId, item.date), tooltip: 'This day is taken off and its work, and the work of the days after it, moves on a day, up to the next day with no hours.', onSelect: () => void act(() => stHomePushDay(item.planId, item.date), `${item.subject.name}: ${words} is a rest day and its work moved on.`) },
      { label: 'Take the Day Off', icon: 'moon', disabled: item.past || !(item.planned > 0), onSelect: () => void act(() => stHomeDayOff(item.planId, item.date), `${item.subject.name}: ${words} is a rest day.`) },
      { label: 'Set Hours…', icon: 'clock', disabled: item.past, onSelect: async () => {
        const typed = await _api.window.showInputBox({ title: `${item.subject.name}, ${words}`, prompt: `Hours in the ${_stPlans.get(item.planId)?.rules?.following || 'Standard'} plan`, value: String(item.planned || 0) });
        if (typed === undefined) return;
        const n = Number(String(typed).replace(',', '.'));
        if (!Number.isFinite(n) || n < 0 || n > 24) { tell('Hours are a number from 0 to 24.'); return; }
        await act(() => stHomeSetHours(item.planId, item.date, n), `${item.subject.name}: ${words} is ${stHomeHours(n)}.`);
      } },
      { separator: true },
      { label: 'Open Plan', icon: 'calendar', onSelect: () => void stOpenPlan(item.planId) },
    ];
    ui.showContextMenu(anchor, items, { anchorPosition: 'below' });
  };

  /** One subject's work on one day: a button (its menu), and something to drag to another day. */
  const chip = (cell, item, { detail }) => {
    const off = !(item.planned > 0);
    const hours = off ? (item.type && item.type !== 'Study' ? item.type : 'Rest') : stHomeHours(item.planned);
    const name = [item.subject.name, stPlanDateWords(item.date), off ? hours : `${hours} planned`, item.phase || '', item.done > 0 ? `${stHomeHours(item.done)} done` : '', item.edited ? 'changed by you' : ''].filter(Boolean).join(', ');
    const btn = ui.createButton(cell, { id: `study.home.day.${item.planId}.${item.date}`, label: item.subject.name, icon: 'circle', kind: 'ghost', size: 'sm', title: name, command: 'study.home.day', args: [item.planId, item.date] });
    btn.classList.add('st-home__chip', `st-home__chip--h${item.subject.hue}`);
    if (off) btn.classList.add('st-home__chip--off');
    if (item.past) btn.classList.add('st-home__chip--past');
    btn.setAttribute('aria-label', name);
    btn.setAttribute('aria-haspopup', 'menu');
    ui.createBlock(btn, 'span', { className: 'st-home__chiphours', text: item.done > 0 ? `${stHomeHours(item.done)} of ${stPlanH(item.planned)}` : hours });
    chips.set(`${item.planId}.${item.date}`, { btn, item });
    if (detail && item.phase && !off) ui.createBlock(cell, 'div', { className: 'st-home__chipphase', text: item.phase });
    if (!item.past) {
      parts.push(ui.onDragPress(btn, (down) => {
        if (down.button) return;
        const x0 = down.clientX; const y0 = down.clientY;
        let over = null; let moving = false;
        const cellAt = (x, y) => { const n = document.elementFromPoint(x, y); const c = n && n.closest ? n.closest('.st-home__cell') : null; return c && page.contains(c) && c.dataset.date && c.dataset.date >= stPlanToday() ? c : null; };
        const move = (e) => {
          if (!moving && Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
          moving = true; btn.classList.add('st-home__chip--drag');
          const c = cellAt(e.clientX, e.clientY);
          if (c !== over) { if (over) over.classList.remove('st-home__cell--drop'); over = c; if (over) over.classList.add('st-home__cell--drop'); }
        };
        const up = () => {
          document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
          btn.classList.remove('st-home__chip--drag');
          if (over) over.classList.remove('st-home__cell--drop');
          if (!moving) return;
          dragged = true; setTimeout(() => { dragged = false; }, 0);  // the press that ended a drag opens no menu
          const to = over ? over.dataset.date : '';
          if (to && to !== item.date) void act(() => stHomeMoveDay(item.planId, item.date, to), `${item.subject.name}: ${stPlanDateWords(item.date)} and ${stPlanDateWords(to)} changed places.`);
        };
        document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
      }, { hold: true }));
    }
    return btn;
  };

  function paint() {
    if (ctx.disposed()) return;
    const today = stPlanToday();
    const m = stHomeModel(today);
    if (!view.anchor) view.anchor = today;
    const key = JSON.stringify([today, view, m.subjects, [...m.byDate]]);
    if (key === drawn) return;
    drawn = key;
    const active = document.activeElement;
    const focusedId = inner.contains(active) ? (active.closest('[data-px-id]') || active).getAttribute('data-px-id') : '';
    const scroll = page.scrollTop;
    for (const p of parts) { try { p.dispose(); } catch { /* noop */ } }
    parts = [];
    chips.clear();
    inner.replaceChildren();
    let order = 0;
    const settle = (node) => { if (first) { node.classList.add('px-settle'); node.style.setProperty('--px-i', String(order++)); } return node; };

    if (!m.subjects.length) {
      ui.createPageHeader(inner, { front: true, title: 'Study' });
      ui.createEmptyState(inner, { icon: 'px-study', headline: 'No subject yet.', hint: 'A subject holds what you study for one exam: its units, its questions, its plan and the record of your work.', action: { id: 'study.home.newSubject', label: 'New Subject…', command: 'study.newSubject' } });
      first = false;
      return;
    }

    // ── The head: the day, the hours it asks for, and the exam nearest.
    const planned = m.subjects.reduce((t, s) => t + (s.plan && s.plan.today ? s.plan.today.planned : 0), 0);
    const doneToday = m.subjects.reduce((t, s) => t + (s.plan && s.plan.today ? s.plan.today.done : 0), 0);
    const head = settle(ui.createBlock(inner, 'header', { className: 'st-home__head' }));
    const hours = planned > 0 ? stHomeHours(planned).replace(' h', planned === 1 ? ' hour' : ' hours') : 'a free day';
    ui.createPageHeader(head, { front: true, title: `Today, ${hours}`, subtitle: [stPlanDateWords(today, { year: true, long: true }), planned > 0 ? (doneToday > 0 ? `${stHomeHours(doneToday)} done so far` : 'nothing done yet') : ''].filter(Boolean).join(' · ') });
    const exams = m.subjects.filter((s) => s.plan && s.plan.daysLeft >= 0).sort((a, b) => a.plan.daysLeft - b.plan.daysLeft);
    if (exams.length) {
      const next = exams[0];
      const count = ui.createBlock(head, 'div', { className: 'st-home__count', attrs: { role: 'group', 'aria-label': `${next.plan.daysLeft} ${next.plan.daysLeft === 1 ? 'day' : 'days'} to the ${next.name} exam` } });
      ui.createBlock(count, 'span', { className: 'st-home__countn', text: String(next.plan.daysLeft) });
      ui.createBlock(count, 'span', { className: 'st-home__countw', text: `${next.plan.daysLeft === 1 ? 'day' : 'days'} to ${next.name}` });
    }

    // ── Today: a card per subject, each line opening the thing to work on.
    const todaySec = settle(ui.createBlock(inner, 'section', { className: 'st-home__today', attrs: { 'aria-label': 'Today' } }));
    for (const s of m.subjects) {
      const card = ui.createBlock(todaySec, 'section', { className: `st-home__card st-home__card--h${s.hue}`, attrs: { 'aria-label': s.name } });
      const top = ui.createBlock(card, 'div', { className: 'st-home__cardtop' });
      const names = ui.createBlock(top, 'div', { className: 'st-home__cardnames' });
      ui.createBlock(names, 'div', { className: 'st-home__cardname', text: s.name, attrs: { role: 'heading', 'aria-level': '2' } });
      let line = '';
      if (s.plan && s.plan.today) {
        const t = s.plan.today;
        line = t.planned > 0 ? [`${stHomeHours(t.planned)} planned`, t.phase, t.done > 0 ? `${stHomeHours(t.done)} done` : ''].filter(Boolean).join(' · ') : `${t.type && t.type !== 'Study' ? t.type : 'Rest'} day`;
      } else if (s.plan) line = s.plan.daysLeft < 0 ? 'The exam has passed.' : 'The plan has not started yet.';
      else if (s.waiting) line = 'Working out the plan…';
      else line = 'No plan yet.';
      ui.createBlock(names, 'div', { className: 'st-home__cardline', text: line });
      if (s.plan) {
        const b = s.plan.behind;
        const where = b > 0.25 ? { text: `${stHomeHours(b)} behind`, cls: 'behind' } : b < -0.25 ? { text: `${stHomeHours(-b)} ahead`, cls: 'ahead' } : { text: 'On track', cls: 'on' };
        ui.createBlock(top, 'span', { className: `st-home__where st-home__where--${where.cls}`, text: where.text, attrs: { title: `Hours done against the ${s.plan.following} plan, up to yesterday.` } });
      }
      if (s.plan && s.plan.today && s.plan.today.planned > 0) {
        const t = s.plan.today;
        const bar = ui.createBlock(card, 'div', { className: 'st-home__bar', attrs: { role: 'img', 'aria-label': `${stHomeHours(t.done)} of ${stHomeHours(t.planned)} done today` } });
        const fill = ui.createBlock(bar, 'span', { className: first ? 'px-fill-x' : '' });
        fill.style.width = `${Math.min(100, Math.round((t.done / t.planned) * 100))}%`;
      }
      // The weekly look back: what slipped last week, and his choice of what to do with it. Nothing moves by itself.
      const look = s.plan ? s.plan.lookBack : null;
      if (look && look.slipped >= 0.5) {
        const box = ui.createBlock(card, 'div', { className: 'st-home__look', attrs: { role: 'group', 'aria-label': `Last week, ${s.name}` } });
        ui.createBlock(box, 'div', { className: 'st-home__looktext', text: `Last week: ${stHomeHours(look.done)} done of ${stHomeHours(look.planned)} planned. ${stHomeHours(look.slipped)} slipped.` });
        const offers = ui.createBlock(box, 'div', { className: 'st-home__acts' });
        if (look.spread.length) ui.createButton(offers, { id: `study.home.absorb.spread.${s.id}`, label: 'Spread Over This Week', icon: 'chevrons-right', kind: 'ghost', size: 'sm', title: `Adds ${stHomeHours(look.slipped)} in equal parts to this week's ${look.spread.length} study ${look.spread.length === 1 ? 'day' : 'days'} still to come.`, command: 'study.home.absorb', args: [s.plan.id, 'spread'] });
        if (look.free) ui.createButton(offers, { id: `study.home.absorb.free.${s.id}`, label: 'Put on the Next Free Day', icon: 'calendar-plus', kind: 'ghost', size: 'sm', title: `Makes ${stPlanDateWords(look.free)} a catch-up day of ${stHomeHours(look.slipped)}.`, command: 'study.home.absorb', args: [s.plan.id, 'free'] });
        ui.createButton(offers, { id: `study.home.absorb.none.${s.id}`, label: 'Let It Go', icon: 'x', kind: 'ghost', size: 'sm', title: 'Changes nothing in the plan. The hours stay counted as behind.', command: 'study.home.absorb', args: [s.plan.id, 'none'] });
      }
      const list = ui.createBlock(card, 'div', { className: 'st-home__work', attrs: { role: 'group', 'aria-label': `Work on, ${s.name}` } });
      if (s.blocks.length) {
        ui.createBlock(list, 'div', { className: 'st-home__worklabel', text: 'Work on today, the weakest first' });
        s.blocks.forEach((b, n) => {
          const kindWord = b.kind.toLowerCase();
          const what = `${b.n} ${b.n === 1 ? kindWord.replace(/s$/, '') : kindWord} ${b.word}${b.minutes ? `, about ${b.minutes} min` : ''}`;
          const mine = b.kindId === ST_PROGRESS_QUESTIONS;
          const run = mine ? { command: 'study.studySubject', args: [s.id, b.unit, b.state] }
            : b.canOpen ? { command: 'study.openProgress', args: [s.id, { provider: b.kindId, groups: b.groups, state: b.state }] }
              : { command: 'study.openUnit', args: [s.id, b.rowId] };
          const row = ui.createButton(list, { id: `study.home.block.${s.id}.${n}`, label: b.unit, icon: 'play', kind: 'ghost', title: `Start: ${b.unit}, ${what}.`, ...run });
          row.classList.add('st-home__unit', `st-home__unit--${b.state}`);
          ui.createBlock(row, 'span', { className: 'st-home__unitwords', text: what });
        });
      } else {
        if (s.units.length) ui.createBlock(list, 'div', { className: 'st-home__worklabel', text: 'Nothing is wrong or waiting. Open a unit to go on.' });
        for (const u of s.units) {
          const row = ui.createButton(list, { id: `study.home.unit.${s.id}.${u.rowId}`, label: u.name, icon: 'book-open', kind: 'ghost', title: `Open ${u.name}: ${u.words}.`, command: 'study.openUnit', args: [s.id, u.rowId] });
          row.classList.add('st-home__unit');
          ui.createBlock(row, 'span', { className: 'st-home__unitwords', text: u.words });
        }
      }
      const acts = ui.createBlock(card, 'div', { className: 'st-home__acts' });
      ui.createButton(acts, { id: `study.home.study.${s.id}`, label: 'Study', icon: 'play', kind: 'primary', title: `Start a session on ${s.name}.`, command: 'study.open', args: [{ bankIds: [s.bankId] }] });
      ui.createButton(acts, { id: `study.home.progress.${s.id}`, label: 'Progress', icon: 'bar-chart-3', kind: 'ghost', title: `What you know of ${s.name}, unit by unit.`, command: 'study.openProgress', args: [s.id] });
      if (s.plan) ui.createButton(acts, { id: `study.home.plan.${s.id}`, label: 'Plan', icon: 'calendar', kind: 'ghost', title: `The rules of ${s.plan.name}: its week, its phases, the three plans.`, command: 'study.openPlan', args: [{ planId: s.plan.id }] });
      else if (!s.waiting) ui.createButton(acts, { id: `study.home.newPlan.${s.id}`, label: 'New Plan…', icon: 'calendar-plus', kind: 'ghost', command: 'study.newPlan', args: [s.id] });
    }

    // ── The plan, every subject on one calendar.
    if (m.byDate.size) {
      const cal = settle(ui.createBlock(inner, 'section', { className: 'st-home__cal', attrs: { 'aria-label': 'The plan' } }));
      const bar = ui.createBlock(cal, 'div', { className: 'st-home__calbar' });
      const week = view.mode === 'week';
      const start = week ? stHomeMonday(view.anchor) : stHomeMonthStart(view.anchor);
      const label = week
        ? stPlanSpanWords(start, stPlanAddDays(start, 6))
        : `${ST_HOME_MONTHS[Number(start.slice(5, 7)) - 1]} ${start.slice(0, 4)}`;
      ui.createBlock(bar, 'div', { className: 'st-home__calh', text: label, attrs: { role: 'heading', 'aria-level': '2', 'aria-live': 'polite' } });
      const nav = ui.createBlock(bar, 'div', { className: 'st-home__calnav' });
      ui.createIconButton(nav, { id: 'study.home.prev', icon: 'chevron-left', title: week ? 'The Week Before' : 'The Month Before', size: 'sm', command: 'study.home.show', args: ['prev'] });
      ui.createButton(nav, { id: 'study.home.today', label: 'Today', icon: 'calendar-check', kind: 'ghost', size: 'sm', title: 'Back to this week or month.', command: 'study.home.show', args: ['today'] });
      ui.createIconButton(nav, { id: 'study.home.next', icon: 'chevron-right', title: week ? 'The Week After' : 'The Month After', size: 'sm', command: 'study.home.show', args: ['next'] });
      parts.push(ui.createSegmented(bar, { id: 'study.home.mode', ariaLabel: 'Show the plan by', value: view.mode, items: [{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }], onChange: (value) => { view.mode = value; paint(); } }));

      const first1 = week ? start : stHomeMonday(start);
      const monthEnd = week ? '' : stPlanAddDays(stHomeAddMonths(start, 1), -1);
      const weeks = week ? 1 : Math.ceil((stPlanDaysBetween(first1, monthEnd) + 1) / 7);
      const grid = ui.createBlock(cal, 'div', { className: `st-home__grid st-home__grid--${view.mode}`, attrs: { role: 'grid', 'aria-label': label } });
      const heads = ui.createBlock(grid, 'div', { className: 'st-home__row st-home__row--head', attrs: { role: 'row' } });
      for (const d of ST_HOME_DAYS) ui.createBlock(heads, 'div', { className: 'st-home__dayname', text: d, attrs: { role: 'columnheader' } });
      let col = 0;
      for (let w = 0; w < weeks; w++) {
        const row = ui.createBlock(grid, 'div', { className: 'st-home__row', attrs: { role: 'row' } });
        for (let i = 0; i < 7; i++) {
          const date = stPlanAddDays(first1, w * 7 + i);
          const items = m.byDate.get(date) || [];
          const outside = !week && (date < start || date > monthEnd);
          const total = items.reduce((t, x) => t + x.planned, 0);
          const done = items.reduce((t, x) => t + x.done, 0);
          const exam = m.subjects.filter((s) => s.plan && s.plan.exam === date);
          const cell = ui.createBlock(row, 'div', { className: `st-home__cell${date === today ? ' st-home__cell--today' : ''}${date < today ? ' st-home__cell--past' : ''}${outside ? ' st-home__cell--outside' : ''}`, attrs: { role: 'gridcell', 'data-date': date, ...(date === today ? { 'aria-current': 'date' } : {}) } });
          const top = ui.createBlock(cell, 'div', { className: 'st-home__celltop' });
          ui.createBlock(top, 'span', { className: 'st-home__date', text: date === today ? `Today ${Number(date.slice(8))}` : String(Number(date.slice(8))), attrs: { 'aria-label': stPlanDateWords(date, { long: true }) } });
          if (total > 0 || done > 0) ui.createBlock(top, 'span', { className: 'st-home__sum', text: done > 0 ? `${stPlanH(done)} / ${stPlanH(total)} h` : `${stPlanH(total)} h` });
          if (week) {
            // The week's moment: a column of the day's hours done, filling against what was planned.
            const colBox = ui.createBlock(cell, 'div', { className: `st-home__col${total > 0 ? '' : ' st-home__col--rest'}`, attrs: { 'aria-hidden': 'true' } });
            if (total > 0 && done > 0) {
              const fill = ui.createBlock(colBox, 'span', { className: first ? 'px-fill-y' : '' });
              fill.style.height = `${Math.min(100, Math.round((done / total) * 100))}%`;
              fill.style.setProperty('--px-i', String(col));
            }
          }
          for (const s of exam) ui.createBlock(cell, 'div', { className: `st-home__exam st-home__chip--h${s.hue}`, text: `${s.name} exam` });
          for (const item of items) chip(cell, item, { detail: week });
          col++;
        }
      }
      ui.createBlock(cal, 'p', { className: 'st-home__hint', text: 'Press a day\'s work to move it, take the day off, push it on or set its hours. Drag it to another day to change places. A day you change stays as you left it.' });
    }

    first = false;
    page.scrollTop = scroll;
    if (focusedId) { const again = Array.from(inner.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === focusedId); if (again) again.focus(); }
  }

  const home = {
    show(what) {
      const today = stPlanToday();
      const week = view.mode === 'week';
      const start = week ? stHomeMonday(view.anchor || today) : stHomeMonthStart(view.anchor || today);
      const n = what === 'prev' ? -1 : what === 'next' ? 1 : 0;
      view.anchor = n ? (week ? stPlanAddDays(start, 7 * n) : stHomeAddMonths(start, n)) : today;
      paint();
    },
    day(planId, date) {
      if (dragged) { dragged = false; return false; }
      const c = chips.get(`${planId}.${date}`);
      if (!c || !c.btn.isConnected) return false;
      dayMenu(c.btn, c.item);
      return true;
    },
  };
  _stHome = home;
  ctx.add({ dispose() { if (_stHome === home) _stHome = null; } });
  paint();
  ctx.add(onDataChanged(() => paint()));
  ctx.add(stAtEachNewDay(() => paint()));
  ctx.add({ dispose() { for (const p of parts) { try { p.dispose(); } catch { /* noop */ } } parts = []; } });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 62: NEW SUBJECT — the sheet that makes a subject
// ═══════════════════════════════════════════════════════════════════════════════
//
// One sheet, the setup sheet's frame: Name (the only thing it needs), a
// sources folder, and the Questions (a new database, or one he already has).
// His notes are whatever pages and files he attaches to a unit, in any
// layout (67-unit-view.js), so the sheet no longer asks for a notes database;
// a subject made with one keeps it, untouched. Choosing a database he has shows which of its columns Study
// would use for what, each guess a choice he can change; nothing of his is
// copied or renamed, only a missing column is added. Create makes the page
// and its databases (27-subjects.js) and opens the page.

/** "Add a column" in a mapping choice. */
const ST_SUBJECT_ADD = '+add';

/** Open one of a subject's databases in the editor; say so when it is gone. */
async function stOpenSubjectDatabase(databaseId) {
  const door = stSubjectDoor();
  try {
    if (!door || !databaseId) throw new Error('gone');
    await door.open(databaseId);
  } catch (err) {
    if (stIsStopped(err)) return;
    try { await _api.window.showWarningMessage('That database is no longer there. It may be in the Trash.'); } catch { /* noop */ }
  }
}

/** A subject's actions: its More Actions menu, its context menu, and the Subject Actions… command. */
function stSubjectMenuItems(s) {
  return [
    { label: 'Open Progress', icon: 'chart-column', onSelect: () => void stOpenProgress(s.id) },
    { label: 'Study…', icon: 'px-study', onSelect: () => void stOpenSetup({ bankIds: [s.subject.bankId] }) },
    { label: 'Find Matches…', icon: 'paperclip', onSelect: () => void stUnitFindMatches(s.id) },
    { separator: true },
    ...(stPlansOfSubject(s.id).all.length ? [{ label: 'Open Plan', icon: 'calendar', onSelect: () => void stCmdOpenPlan(s.id) }] : []),
    ...(stSubjectDoor() ? [{ label: 'New Plan…', icon: 'calendar-plus', onSelect: () => void stCmdNewPlan(s.id) }] : []),
    { separator: true },
    { label: 'Open Units', icon: 'database', onSelect: () => void stOpenSubjectDatabase(s.subject.unitsDb) },
    { label: 'Open Questions', icon: 'database', onSelect: () => void stOpenSubjectDatabase(s.subject.questionsDb) },
    { label: 'Open Work Log', icon: 'database', onSelect: () => void stOpenSubjectDatabase(s.subject.logDb) },
    { separator: true },
    s.folded
      ? { label: 'Show Units', icon: 'chevron-down', onSelect: () => void stSetSubjectFolded(s.id, false) }
      : { label: 'Hide Units', icon: 'chevron-right', onSelect: () => void stSetSubjectFolded(s.id, true) },
    { separator: true },
    { label: 'Remove Subject…', icon: 'trash', danger: true, onSelect: () => void stRemoveSubjectFlow(s) },
  ];
}

/** Remove Subject…: asks first. Study forgets it; the page and the databases stay. */
async function stRemoveSubjectFlow(s) {
  const ok = await _api.window.showConfirmModal({
    message: `Remove the subject ${s.name}?`,
    detail: 'Study forgets it, with the sessions over it. Its page, Units, Questions and Work Log stay exactly as they are.',
    confirmLabel: 'Remove', danger: true,
  });
  if (!ok) return;
  await stRemoveSubject(s.id);
  await stCloseGoneSessionTabs();
}

/** The subject a command names (its id or its name), else the only one, else his pick. */
async function stPickSubject(arg, placeholder) {
  const all = stSubjectsShown();
  if (arg != null && arg !== '') return all.find((s) => s.id === Number(arg)) || all.find((s) => stSubjectSameName(s.name, arg)) || null;
  if (!all.length) { await _api.window.showInformationMessage('No subjects yet. New Subject… makes one.'); return null; }
  if (all.length === 1) return all[0];
  const pick = await _api.window.showQuickPick(all.map((s) => ({ label: s.name, description: `${s.answered} of ${s.total}`, id: s.id })), { placeholder });
  return pick ? all.find((s) => s.id === pick.id) || null : null;
}

/** Study a Subject…: the setup sheet on the subject, or on one of its units, or on that unit's questions in one state (`result`, from a bar of Progress). */
async function stCmdStudySubject(arg, unit, result) {
  const s = await stPickSubject(arg, 'Study which subject?');
  if (!s) return null;
  const named = unit ? s.units.find((u) => u.rowId === unit) || s.units.find((u) => stSubjectSameName(u.name, unit)) : null;
  return stOpenSetup({ bankIds: [s.subject.bankId], ...(named ? { unit: named.name } : {}), ...(named && ST_PROGRESS_STATES.includes(result) ? { result } : {}) });
}

/** Subject Actions…: the menu at the subject's row when it is on screen, else a pick. */
async function stCmdSubjectActions(arg) {
  const s = await stPickSubject(arg, 'Which subject?');
  if (!s) return null;
  const items = stSubjectMenuItems(s);
  const at = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === `study.side.subject.${s.id}.more` && n.getClientRects().length);
  if (at) { _api.ui.showContextMenu(at, items, { anchorPosition: 'below' }); return null; }
  const pick = await _api.window.showQuickPick(items.filter((i) => !i.separator).map((i) => ({ label: i.label })), { placeholder: s.name });
  const chosen = pick ? items.find((i) => i.label === pick.label) : null;
  if (chosen) chosen.onSelect();
  return null;
}

/** With no material to open the sheet on: the first subject, else Study's empty home. */

/** The New Subject sheet on screen: its form, and what its Create does. */
let _stSubjectSheet = null;
/** What had the focus when a sheet was asked for (New Subject…, a subject's or a unit's row, any Study… button). */
let _stSubjectOpener = null;

/** Remember where he was as a sheet opens: the focus goes back there when the sheet closes with nothing started (stSheetFrame). */
function stNoteSheetOpener() {
  const from = typeof document !== 'undefined' ? document.activeElement : null;
  // And the tab he was in: closing the sheet's tab brings forward the tab beside it, which need not be his (Study's one tab sits anywhere in the strip).
  let editor = '';
  try { const a = ((_api && _api.editors && _api.editors.openEditors) || []).find((e) => e.isActive); editor = a ? String(a.id || '') : ''; } catch { editor = ''; }
  _stSubjectOpener = from && from !== document.body && typeof from.getAttribute === 'function' ? { node: from, id: from.getAttribute('data-px-id') || '', editor } : null;
}

/** Give the focus back to what opened the sheet (the same control, or the one with its id when its view was drawn again). */
function stRefocusSubjectOpener() {
  const opener = _stSubjectOpener;
  _stSubjectOpener = null;
  if (!opener) return;
  // His tab first, then the control: the tab comes to the front a little later, so look again for a while, while the keys are nowhere.
  let tries = 0;
  let broughtBack = false;
  const attempt = () => {
    // A sheet on screen keeps the keys (one in a tab behind does not).
    if (Array.from(document.querySelectorAll('.st-sheet')).some((n) => n.getClientRects().length)) return;
    const hidden = !(opener.node.isConnected && opener.node.getClientRects().length);
    if (hidden && opener.editor && !broughtBack && _api && _api.editors && typeof _api.editors.focusEditor === 'function') {
      broughtBack = true;
      if (((_api.editors.openEditors) || []).some((e) => e.id === opener.editor)) void Promise.resolve(_api.editors.focusEditor(opener.editor)).catch(() => {});
    }
    const node = opener.node.isConnected && opener.node.getClientRects().length ? opener.node
      : opener.id ? Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === opener.id && n.getClientRects().length) : null;
    if (node && typeof node.focus === 'function') { node.focus(); return; }
    const lost = !document.activeElement || document.activeElement === document.body;
    if (lost && ++tries < 20) setTimeout(attempt, 50);
  };
  setTimeout(attempt, 60);
}

/**
 * New Subject…: the sheet. Given what the sheet would ask ({ name, folder,
 * questions, mapping }: the chat, a script, or the sheet's own
 * Create handing over its form), the subject is made without it.
 */
async function stCmdNewSubject(arg) {
  if (!arg || typeof arg !== 'object') {
    // Where he was (the button that opened it): the focus goes back there when the sheet closes with nothing made.
    stNoteSheetOpener();
    return stOpenPane({ view: 'newSubject' });
  }
  if (_stSubjectSheet && arg === _stSubjectSheet.form) return _stSubjectSheet.create();
  return stCreateSubject({ name: arg.name, folder: arg.folder, questionsDb: arg.questions, mapping: arg.mapping || null });
}

function registerSubjectCommands(context) {
  const cmds = [
    ['study.newSubject', (arg) => stCmdNewSubject(arg)],
    ['study.studySubject', (subject, unit, result) => stCmdStudySubject(subject, unit, result)],
    ['study.openProgress', (subject, where) => stCmdOpenProgress(subject, where)],
    ['study.subjectActions', (subject) => stCmdSubjectActions(subject)],
    ['study.openUnit', (subject, unit) => stCmdOpenUnit(subject, unit)],
    ['study.discussUnit', (subject, unit) => stCmdDiscussUnit(subject, unit)],
    ['study.unitActions', (subject, unit) => stCmdUnitActions(subject, unit)],
    ['study.addNotesOrFiles', (subject, unit) => stCmdAddNotesOrFiles(subject, unit)],
    ['study.openUnitItem', (subject, unit, key) => stCmdOpenUnitItem(subject, unit, key)],
    ['study.removeUnitItem', (subject, unit, key) => stCmdRemoveUnitItem(subject, unit, key)],
    ['study.newPlan', (arg) => stCmdNewPlan(arg)],
    ['study.openPlan', (arg) => stCmdOpenPlan(arg)],
    ['study.findMatches', async (subject) => { const s = await stPickSubject(subject, 'Find matches for which subject?'); return s ? stUnitFindMatches(s.id) : false; }],
  ];
  for (const [id, handler] of cmds) context.subscriptions.push(_api.commands.registerCommand(id, handler));
}

/** The command that closes the tab in front: the sheet's Cancel. */
const ST_CLOSE_TAB = 'workbench.action.closeActiveEditor';

/** The folders of the workspace, three levels down, as paths from its root (a few hundred at most), in name order. */
async function stWorkspaceFolders() {
  const folders = (_api.workspace && _api.workspace.workspaceFolders) || [];
  const fs = _api.workspace && _api.workspace.fs;
  if (!folders.length || !fs || typeof fs.readdir !== 'function') return [];
  const found = [];
  let level = [{ uri: String(folders[0].uri).replace(/\/$/, ''), rel: '' }];
  for (let depth = 0; depth < 3 && level.length && found.length < 300; depth++) {
    const next = [];
    const listings = await Promise.all(level.map((d) => fs.readdir(d.uri).catch(() => [])));
    listings.forEach((entries, i) => {
      for (const ent of entries || []) {
        const name = String((ent && ent.name) || '');
        if (!ent || ent.type !== ST_FS_DIRECTORY || !name || name.startsWith('.') || name === 'node_modules') continue;
        const rel = level[i].rel ? `${level[i].rel}/${name}` : name;
        found.push(rel);
        next.push({ uri: `${level[i].uri}/${name}`, rel });
      }
    });
    level = next;
  }
  return found.slice(0, 300).sort((x, y) => x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }));
}

async function renderNewSubject(host, route, ctx) {
  const door = stSubjectDoor();
  if (!door) {
    _api.ui.createEmptyState(host, { icon: 'database', headline: 'Subjects need canvas databases.', hint: 'This version of Parallx does not offer them to Study.', action: { label: 'Close', command: ST_CLOSE_TAB } });
    return;
  }
  const offered = await stSubjectDatabasesOffered();
  const workspaceFolders = await stWorkspaceFolders();
  if (ctx.disposed()) return;
  // The form: what Create hands to the command (stCmdNewSubject).
  const st = { name: '', folder: '', questions: '', columns: [], mapping: null, busy: false };
  const sheetActions = { form: st, create: () => create() };
  _stSubjectSheet = sheetActions;
  ctx.add({ dispose: () => { if (_stSubjectSheet === sheetActions) _stSubjectSheet = null; if (st.made) _stSubjectOpener = null; } });

  const { sheet, bd } = stSheetFrame(host, ctx, 'A page with its units, questions and work log.', { title: 'New Subject' });
  bd.classList.add('st-subj');
  let seq = 0;
  const field = (label, { hint = '' } = {}) => {
    const row = _api.ui.createBlock(bd, 'div', { className: 'st-subj__row' });
    const lab = _api.ui.createBlock(row, 'span', { className: 'st-row__lab', text: label });
    lab.id = `st-subj-lab-${++seq}`;
    const cell = _api.ui.createBlock(row, 'div', { className: 'st-subj__cell' });
    if (hint) _api.ui.createBlock(row, 'div', { className: 'st-subj__hint', text: hint });
    return cell;
  };

  // Name.
  const name = _api.ui.createInput(field('Name'), { id: 'study.subject.name', label: 'Name', placeholder: 'For example, Exam 7' });
  ctx.add(name);
  const nameInput = name.element.querySelector('input');

  // Sources folder: one of the workspace's.
  const folder = _api.ui.createSelect(field('Sources folder', { hint: 'Optional. Each subfolder becomes a unit, or each PDF, Markdown or text file.' }), {
    id: 'study.subject.folder', label: 'Sources folder', items: [{ value: '', label: 'None' }, ...workspaceFolders.map((f) => ({ value: f, label: f }))], value: '', onChange: (v) => { st.folder = v; } });
  ctx.add(folder);

  // Questions, and the columns of a database he already has.
  const dbItems = (first) => [{ value: '', label: first }, ...offered.map((d) => ({ value: d.id, label: String(d.title || 'Untitled') }))];
  const questions = _api.ui.createSelect(field('Questions'), { id: 'study.subject.questions', label: 'Questions', items: dbItems('New database'), value: '', onChange: (v) => void chooseQuestions(v) });
  ctx.add(questions);
  const mapHost = _api.ui.createBlock(bd, 'div', { className: 'st-subj__map' });
  mapHost.hidden = true;
  let mapSelects = [];
  const clearMap = () => { for (const s of mapSelects) s.dispose(); mapSelects = []; mapHost.replaceChildren(); mapHost.hidden = true; };
  ctx.add({ dispose: () => { for (const s of mapSelects) s.dispose(); } });

  async function chooseQuestions(id) {
    st.questions = id;
    st.mapping = null;
    clearMap();
    say('');
    if (!id) return;
    let info = null;
    try { info = await door.get(id); } catch { info = null; }
    if (ctx.disposed() || st.questions !== id) return;
    if (!info) { say('That database is no longer there.'); return; }
    st.columns = info.columns.filter((c) => c.type !== 'title');
    st.mapping = stSubjectGuessMapping(info.columns);
    const head = _api.ui.createBlock(mapHost, 'div', { className: 'st-subj__maphd' });
    _api.ui.createBlock(head, 'span', { className: 'st-subj__mapt', text: 'Its columns' });
    _api.ui.createBlock(head, 'span', { className: 'st-subj__hint', text: 'The database is used where it is. Only a column it lacks is added; your rows stay as they are.' });
    const grid = _api.ui.createBlock(mapHost, 'div', { className: 'st-subj__grid' });
    const items = [...st.columns.map((c) => ({ value: c.name, label: c.name })), { value: ST_SUBJECT_ADD, label: 'Add a column' }];
    for (const role of ST_SUBJECT_ROLES) {
      const pair = _api.ui.createBlock(grid, 'div', { className: 'st-subj__pair' });
      _api.ui.createBlock(pair, 'span', { className: 'st-row__lab', text: ST_SUBJECT_ROLE_LABELS[role] });
      mapSelects.push(_api.ui.createSelect(pair, { id: `study.subject.map.${role}`, label: ST_SUBJECT_ROLE_LABELS[role], items, value: st.mapping[role] || ST_SUBJECT_ADD,
        onChange: (v) => { st.mapping[role] = v === ST_SUBJECT_ADD ? '' : v; say(''); } }));
    }
    mapHost.hidden = false;
  }

  // Footer: what is wrong (when something is), Cancel, Create.
  const ft = _api.ui.createBlock(sheet, 'div', { className: 'st-sheet__ft' });
  const problem = _api.ui.createBlock(ft, 'div', { className: 'st-subj__problem', attrs: { role: 'alert' } });
  const say = (text) => { problem.textContent = text; };
  const acts = _api.ui.createBlock(ft, 'span', { className: 'st-sheet__acts' });
  _api.ui.createButton(acts, { id: 'study.subject.cancel', label: 'Cancel', kind: 'ghost', command: ST_CLOSE_TAB });
  const createBtn = _api.ui.createButton(acts, { id: 'study.subject.create', label: 'Create', icon: 'plus', kind: 'primary', title: 'Make the page and its databases.', command: 'study.newSubject', args: [st] });

  async function create() {
    if (st.busy) return;
    const title = String(name.value || '').trim();
    if (!title) { say('Give the subject a name.'); if (nameInput) nameInput.focus(); return; }
    if (st.questions && !st.mapping) { say('Its columns are still being read. Try again in a moment.'); return; }
    if (st.mapping) {
      const picked = ST_SUBJECT_ROLES.map((r) => st.mapping[r]).filter(Boolean);
      const twice = picked.find((c, i) => picked.indexOf(c) !== i);
      if (twice) { say(`${twice} is chosen twice. A column can stand for one thing.`); return; }
    }
    st.busy = true;
    createBtn.disabled = true;
    say('');
    try {
      const subject = await stCreateSubject({ name: title, folder: st.folder, questionsDb: st.questions, mapping: st.mapping });
      st.made = true;
      await ctx.closeTab();
      // What was made, on screen: the subject's page, with its databases under it.
      try { if (subject.pageId) await _api.commands.executeCommand('canvas.openPage', subject.pageId); } catch { /* the sidebar shows it all the same */ }
    } catch (err) {
      st.busy = false;
      createBtn.disabled = false;
      if (!stIsStopped(err) && !ctx.disposed()) say(stSentence(stErrText(err)));
    }
  }

  // In the Name field, Enter creates and Escape closes the sheet (the field itself takes both keys, so the sheet's own Escape never hears it).
  sheet.addEventListener('keydown', (e) => {
    if (e.isComposing || !e.target || e.target.tagName !== 'INPUT') return;
    if (e.key === 'Enter') { e.preventDefault(); void create(); }
    else if (e.key === 'Escape') { e.stopPropagation(); void ctx.closeTab(); }
  });
  setTimeout(() => { if (!ctx.disposed() && nameInput && nameInput.isConnected) nameInput.focus(); }, 0);
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 63: PROGRESS — the tab
// ═══════════════════════════════════════════════════════════════════════════════
//
// One tab per subject ('progress-<subjectId>', titled "<Subject> Progress"):
// the subject's totals per kind, then a row for every unit in the Units
// order with one bar per kind of work. Each bar is the kit's stacked bar
// (api.ui.createStackedBar), never Study's own: green, yellow, red and the
// rest, with "N of M" beside it. A part of a Questions bar starts the unit's
// setup on the questions in that state; a part of a tool's bar opens that
// tool on those items when the tool offers it. Under the rows, what a tool
// has that matched no unit. The tab redraws when a count changes (Study's
// own data, or a provider's event), only if what it shows differs, and the
// control that had the focus has it again. The arithmetic is
// 14-progress-model.js; the providers are 28-progress.js.

/** Progress is in order unless he chose weakest first (the setting study.progressSort). */
function stProgressSort() {
  return cfg('progressSort', 'order') === 'weakest' ? 'weakest' : 'order';
}

/** Remember the order he chose, for every Progress tab and the next start. */
function stProgressSetSort(value) {
  try {
    const config = _api.workspace.getConfiguration('study');
    if (config && typeof config.update === 'function') return Promise.resolve(config.update('progressSort', value)).catch(() => {});
  } catch { /* a host that keeps no settings: the choice lasts while the tab does */ }
  return Promise.resolve();
}

/** Open Progress…: a subject's Progress tab. With `where` ({ provider, groups, state }) it opens that tool on the items behind one part of a bar instead. */
async function stCmdOpenProgress(arg, where) {
  if (where && typeof where === 'object' && where.provider) return stProgressOpenItems(where.provider, where.groups, where.state);
  const s = await stPickSubject(arg, 'Progress of which subject?');
  if (!s) return null;
  return stOpenProgress(s.id);
}

/** The subject whose Progress tab was just asked for and has not taken the focus yet (0: none). */
let _stProgressFocusFor = 0;

/** Open a subject's Progress tab and put the focus in it: whoever asked by keyboard (the palette, a menu) goes on from the tab, not from where they were. */
async function stOpenProgress(subjectId) {
  // A place: the core puts the keys on its title.
  if (stPlacesOn()) return stOpenPane({ view: 'progress', subjectId });
  _stProgressFocusFor = Number(subjectId) || 0;
  const opened = await stOpenPane({ view: 'progress', subjectId });
  // A tab that was already open is not drawn again: it takes the focus here. A new one takes it when it is drawn.
  const page = Array.from(document.querySelectorAll('.st-prog')).find((n) => n.isConnected && n.dataset.subjectId === String(subjectId));
  if (page) stProgressTakeFocus(subjectId, page.closest('.st-root'));
  return opened;
}

/** The focus into the pane of the Progress tab that was asked for, once: as Study's other views take it. A tab drawn for any other reason takes none. */
function stProgressTakeFocus(subjectId, root) {
  if (!root || _stProgressFocusFor !== Number(subjectId)) return;
  _stProgressFocusFor = 0;
  if (!root.contains(document.activeElement)) root.focus();
}

/** The parts of a kit bar for `counts`. `act(state, i)` gives a part's command, or nothing for a plain part. */
function stProgressParts(owner, kind, counts, words, { idBase = '', act = null, action = '' } = {}) {
  return ST_PROGRESS_STATES.map((state, i) => {
    const word = stProgressWord(words, state);
    const run = act ? act(state, i) : null;
    const said = `${word.charAt(0).toUpperCase()}${word.slice(1)}: ${counts[i]}`;
    return {
      state, count: counts[i],
      label: stProgressPartName(owner, kind, word, counts[i], run ? action : ''),
      // The row and the column already say whose bar it is: the tooltip is the state and its count.
      title: run ? `${said}. ${action}` : said,
      ...(run ? { id: `${idBase}.${state}`, command: run.command, args: run.args } : {}),
    };
  });
}

/**
 * Where the minutes came from: a table of the Work Log's minutes by kind, for
 * today and for this week (Monday to Sunday), each time with its unit. It is
 * read from the Work Log's rows alone, so a row he changes changes it.
 */
function stProgressTimeWorked(into, worked, subject) {
  const ui = _api.ui;
  const head = ui.createBlock(into, 'div', { className: 'st-prog__timehd' });
  ui.createSectionLabel(head, 'Time worked');
  ui.createBlock(head, 'span', { className: 'st-sp' });
  ui.createButton(head, { id: 'study.progress.openWorkLog', label: 'Open Work Log', icon: 'database', kind: 'ghost', size: 'sm', command: 'canvas.openPage', args: [subject.logDb] });
  if (!worked.rows.length) {
    ui.createBlock(into, 'div', { className: 'st-prog__timenone', text: 'No time in the Work Log this week. Minutes from sessions, problems, cards, reading and discussion show here by kind.' });
    return;
  }
  const table = ui.createBlock(into, 'table', { className: 'st-prog__timetable' });
  ui.createBlock(table, 'caption', { className: 'px-visually-hidden', text: 'Time worked by kind' });
  const top = ui.createBlock(ui.createBlock(table, 'thead'), 'tr');
  ui.createBlock(top, 'th', { text: 'Kind', attrs: { scope: 'col' } });
  ui.createBlock(top, 'th', { text: 'Today', attrs: { scope: 'col' } });
  ui.createBlock(top, 'th', { text: 'This week', attrs: { scope: 'col' } });
  const rows = ui.createBlock(table, 'tbody');
  const line = (name, today, week, className = '') => {
    const tr = ui.createBlock(rows, 'tr', className ? { className } : {});
    ui.createBlock(tr, 'th', { text: name, attrs: { scope: 'row' } });
    ui.createBlock(tr, 'td', { text: stWorkTimeWords(today) });
    ui.createBlock(tr, 'td', { text: stWorkTimeWords(week) });
  };
  for (const r of worked.rows) line(r.name, r.today, r.week);
  line('Total', worked.today, worked.week, 'st-prog__timesum');
  ui.createBlock(into, 'div', { className: 'st-prog__timenote', text: 'From the Work Log, Monday to Sunday. The plan counts the same minutes as Done.' });
}

async function renderProgress(host, route, ctx) {
  const subjectId = Number(route.subjectId) || 0;
  const ui = _api.ui;
  const page = ui.createBlock(host, 'div', { className: 'st-prog', attrs: { 'data-subject-id': String(subjectId) } });
  const inner = ui.createBlock(page, 'div', { className: 'st-prog__in' });
  const shownNow = () => stSubjectsShown().find((s) => s.id === subjectId) || null;
  const first = shownNow();
  const st = _stSubjects.get(subjectId);
  if (!first || !st) {
    // A tab that came back with the app is drawn before Study has read its subjects: it waits for this one, and says so only when Study does not have it at all.
    ctx.add(onDataChanged(() => { if (shownNow() && _stSubjects.get(subjectId)) ctx.rerender(); }));
    const kept = await db.get('SELECT id FROM st_subjects WHERE id = ?', [subjectId]).catch(() => null);
    if (!kept && !ctx.disposed()) ui.createEmptyState(inner, { icon: 'graduation-cap', headline: 'This subject is no longer in Study.', hint: 'It was removed. Its page and its databases are where they were.', action: { label: 'Close', command: ST_CLOSE_TAB } });
    return;
  }
  const subject = st.subject;
  const slug = (v) => (typeof ui.sceneSlug === 'function' ? ui.sceneSlug(String(v)) : String(v).toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  ui.createPageHeader(inner, {
    title: `${subject.name} Progress`,
    more: [
      { label: 'Study…', icon: 'px-study', onSelect: () => void stOpenSetup({ bankIds: [subject.bankId] }) },
      { separator: true },
      { label: 'Open Units', icon: 'database', onSelect: () => void stOpenSubjectDatabase(subject.unitsDb) },
      { label: 'Open Questions', icon: 'database', onSelect: () => void stOpenSubjectDatabase(subject.questionsDb) },
    ],
  });
  const body = ui.createBlock(inner, 'div', { className: 'st-prog__body' });
  const top = ui.createBlock(body, 'div', { className: 'st-prog__top' });
  // Where the subject's minutes came from, today and this week, read from its Work Log.
  const time = ui.createBlock(body, 'section', { className: 'st-prog__time', attrs: { 'aria-label': 'Time worked' } });
  const bar = ui.createBlock(body, 'div', { className: 'st-prog__bar' });
  ui.createSectionLabel(bar, 'Units');
  ui.createBlock(bar, 'span', { className: 'st-sp' });
  let sort = stProgressSort();
  const order = ui.createSegmented(bar, {
    id: 'study.progress.sort', ariaLabel: 'Order of the units', value: sort,
    items: [{ value: 'order', label: 'In Order' }, { value: 'weakest', label: 'Weakest First' }],
    onChange: (value) => { sort = value === 'weakest' ? 'weakest' : 'order'; void stProgressSetSort(sort); paint(); },
  });
  ctx.add(order);
  const list = ui.createBlock(body, 'div', { className: 'st-prog__list' });
  const under = ui.createBlock(body, 'div', { className: 'st-prog__under' });

  let bars = [];
  let drawn = '';
  // Columns while each kind has room for a bar with its count (four parts a finger can press, and "N of M"); stacked under the name when not.
  let kinds = 0;
  const fit = () => { const w = list.clientWidth; list.classList.toggle('st-prog__list--stacked', w > 0 && w < 200 * (kinds + 1)); };
  if (typeof ResizeObserver === 'function') { const seen = new ResizeObserver(fit); seen.observe(list); ctx.add({ dispose: () => seen.disconnect() }); }
  const clear = () => { for (const b of bars) b.dispose(); bars = []; top.replaceChildren(); time.replaceChildren(); list.replaceChildren(); under.replaceChildren(); };
  const stacked = (into, options) => { const b = ui.createStackedBar(into, options); bars.push(b); return b; };
  /** One kind's bar with its "N of M": the cell of a row, or a line of the totals. */
  const cell = (into, kindName, options, counts) => {
    const box = ui.createBlock(into, 'div', { className: 'st-prog__cell' });
    ui.createBlock(box, 'span', { className: 'st-prog__kind', text: kindName });
    stacked(box, options);
    ui.createBlock(box, 'span', { className: 'st-prog__n', text: stProgressCountText(counts) });
    return box;
  };
  const says = (headline, hint, action) => {
    clear();
    bar.hidden = true;
    ui.createEmptyState(top, { icon: 'chart-column', headline, hint, ...(action ? { action } : {}) });
  };

  function paint() {
    if (ctx.disposed()) return;
    const s = shownNow();
    if (!s) { ctx.rerender(); return; }
    const view = s.problem || !s.ready ? null : stProgressOfSubject(subjectId);
    const live = _stSubjects.get(subjectId);
    const worked = view && live && subject.logDb ? stWorkBreakdown(live.logRows || [], stPlanToday(), stPlanLocalDate) : null;
    const key = JSON.stringify([s.problem, s.ready, sort, view, worked]);
    if (key === drawn) return;
    drawn = key;
    const focused = body.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : '';
    const scroll = page.scrollTop;
    if (s.problem) {
      const inTrash = /in the Trash/.test(s.problem);
      says(s.problem, inTrash ? 'Restore it from the Trash and its progress is here again, as it was.' : 'Study has nothing to count without it. Remove the subject, or put the database back.');
      return;
    }
    if (!view) { clear(); bar.hidden = true; return; }
    if (!view.kinds.length) {
      says('No questions yet.', 'Add rows to its Questions database, each with its unit, and the units show here as bars.', { id: 'study.progress.openQuestions', label: 'Open Questions', icon: 'database', command: 'canvas.openPage', args: [subject.questionsDb] });
      return;
    }
    clear();
    bar.hidden = false;
    order.value = sort;

    // The subject's totals, one line per kind, and the legend in words.
    const totals = ui.createBlock(top, 'div', { className: 'st-prog__totals' });
    for (const t of view.totals) {
      const box = cell(totals, t.kind, { label: stProgressBarName('All units', t.kind, t.counts, t.words), parts: stProgressParts('All units', t.kind, t.counts, t.words) }, t.counts);
      // The numbers in the kind's own words, there to read without a hover (a screen reader has them in the bar's name).
      ui.createBlock(box, 'div', { className: 'st-prog__words', text: stProgressCountsLine(t.counts, t.words), attrs: { 'aria-hidden': 'true' } });
    }
    const legend = ui.createBlock(top, 'div', { className: 'st-prog__legend' });
    for (const state of ST_PROGRESS_STATES) {
      const item = ui.createBlock(legend, 'span', { className: 'st-prog__key' });
      // The kit's own swatch: the tone and the texture of that state in a bar.
      ui.createBlock(item, 'span', { className: 'px-stacked-bar-key st-prog__sw', attrs: { 'data-state': state, 'aria-hidden': 'true' } });
      ui.createBlock(item, 'span', { text: ST_PROGRESS_WORDS[state] });
    }

    if (worked) stProgressTimeWorked(time, worked, subject);

    // A row per unit: its name (the unit's setup, as in the sidebar), then one bar per kind.
    list.style.setProperty('--st-prog-kinds', String(view.kinds.length));
    kinds = view.kinds.length;
    fit();
    list.setAttribute('role', 'list');
    const head = ui.createBlock(list, 'div', { className: 'st-prog__row st-prog__row--head', attrs: { 'aria-hidden': 'true' } });
    ui.createBlock(head, 'span', { text: 'Unit' });
    for (const k of view.kinds) ui.createBlock(head, 'span', { text: k.kind });
    const rows = sort === 'weakest' ? stProgressWeakestFirst(view.rows) : view.rows;
    for (const row of rows) {
      const line = ui.createBlock(list, 'div', { className: 'st-prog__row', attrs: { role: 'listitem' } });
      const done = row.all[3] === 0 && row.all[0] + row.all[1] + row.all[2] > 0;
      const started = row.all[0] + row.all[1] + row.all[2] > 0;
      const name = ui.createButton(line, { id: `study.progress.unit.${row.rowId}`, label: row.name, icon: done ? 'circle-check' : started ? 'circle-dot' : 'circle', kind: 'ghost', size: 'sm',
        title: `Study ${row.name}`, command: 'study.studySubject', args: [subjectId, row.name] });
      name.classList.add('st-prog__name');
      if (done) name.classList.add('st-prog__name--done');
      for (const k of view.kinds) {
        const own = row.kinds.find((x) => x.id === k.id);
        if (!own) { ui.createBlock(line, 'div', { className: 'st-prog__cell st-prog__cell--none', attrs: { 'aria-hidden': 'true' } }); continue; }
        const idBase = `study.progress.part.${row.rowId}.${slug(k.id)}`;
        const mine = own.id === ST_PROGRESS_QUESTIONS;
        const act = !own.canOpen ? null : mine
          ? (state) => ({ command: 'study.studySubject', args: [subjectId, row.name, state] })
          : (state) => ({ command: 'study.openProgress', args: [subjectId, { provider: own.id, groups: own.groups.map((g) => g.group), state }] });
        cell(line, own.kind, { label: stProgressBarName(row.name, own.kind, own.counts, own.words), parts: stProgressParts(row.name, own.kind, own.counts, own.words, { idBase, act, action: mine ? 'Study these' : 'Open these' }) }, own.counts);
      }
      if (!row.kinds.length) line.classList.add('st-prog__row--none');
    }

    // What a tool has that no unit claims, and the questions that name no unit: said, not dropped.
    for (const u of view.unmatched) ui.createBlock(under, 'div', { className: 'st-prog__loose', text: stProgressUnmatchedText(u.kind, u.groups) });
    if (view.unmatched.length) {
      const hint = ui.createBlock(under, 'div', { className: 'st-prog__hint' });
      ui.createBlock(hint, 'span', { text: 'To match one, add its name to Also Called in Units, on the row of the unit it belongs to. Commas separate several.' });
      ui.createButton(hint, { id: 'study.progress.openUnits', label: 'Open Units', icon: 'database', kind: 'ghost', size: 'sm', command: 'canvas.openPage', args: [subject.unitsDb] });
    }
    if (view.noUnit) ui.createBlock(under, 'div', { className: 'st-prog__loose', text: `${view.noUnit} ${view.noUnit === 1 ? 'question names' : 'questions name'} no unit. Give each its unit in Questions and it joins that unit's bar.` });

    page.scrollTop = scroll;
    if (focused) {
      const again = Array.from(body.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === focused);
      if (again) again.focus();
    }
  }

  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(paint, 30); };
  ctx.add(onDataChanged(later));
  ctx.add(bus.on('progress', later));
  ctx.add({ dispose: () => { clearTimeout(timer); clear(); } });
  stProgressWant();
  paint();
  stProgressTakeFocus(subjectId, ctx.root);
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 64: NEW PLAN — the sheet that makes a plan
// ═══════════════════════════════════════════════════════════════════════════════
//
// The New Subject sheet's frame (stSheetFrame: a dialog, Tab kept inside,
// Escape closes, the focus back to what opened it): Name, Exam date, Start
// date, Hours goal, Days off before the exam (a Rest phase that moves with the
// exam), and the usual week of the Standard plan, a personal and a work field
// for each weekday, then how many hours less a study day is on the Floor and
// how many more on the Stretch, each term said in a line of words. Under the week, as he types, what
// that week comes to in each plan over the stretch, worked out by the same
// arithmetic as the plan's days (13-plan-model.js). Create makes the plan
// (29-plans.js) and opens its tab; an exam on or before the start is refused
// in words, and nothing is made.

/** The New Plan sheet on screen: its form, and what its Create does. */
let _stPlanSheet = null;

/**
 * New Plan…: the sheet for a subject (its id or name, else the only one, else
 * his pick). Given the sheet's own form, its Create; given what the sheet asks
 * ({ subject or subjectId, name, start, exam, goal, personal, work, less,
 * more, off }: a script or the audits), the plan is made without it.
 */
async function stCmdNewPlan(arg) {
  if (_stPlanSheet && arg === _stPlanSheet.form) return _stPlanSheet.create();
  if (arg && typeof arg === 'object' && arg.start && arg.exam) {
    const s = arg.subjectId ? null : await stPickSubject(arg.subject, 'A plan for which subject?');
    if (!arg.subjectId && !s) return null;
    const plan = await stCreatePlan({ ...arg, subjectId: arg.subjectId || s.id });
    await stOpenPlan(plan.id);
    return plan.id;
  }
  const s = await stPickSubject(arg, 'A plan for which subject?');
  if (!s) return null;
  stNoteSheetOpener();
  return stOpenPane({ view: 'newPlan', subjectId: s.id });
}

/** What the week of the form comes to over its dates, its days off before the exam at no hours: { Floor, Standard, Stretch, days, off }, or null while the dates do not make a stretch. */
function stPlanFormTotals(form) {
  const dated = stPlanDateOf(form.start) && stPlanDateOf(form.exam) && form.start < form.exam;
  const asked = dated ? stPlanDaysOff(form.off) || 0 : 0;
  const off = dated && asked < stPlanDaysBetween(form.start, form.exam) ? asked : 0;
  const rules = stPlanRules({
    plan: { 'Start Date': form.start, 'Exam Date': form.exam, Following: 'Standard' },
    week: stPlanWeekRowsOf(form).map((r, i) => ({ pageId: String(i), title: r.title, values: r.values })),
    phases: off ? [{ pageId: 'off', title: 'Days off', values: { Kind: 'Rest', Start: stPlanAddDays(form.exam, -off), End: stPlanAddDays(form.exam, -1) } }] : [],
  });
  if (!stPlanHasStretch(rules)) return null;
  const days = stPlanDays(rules);
  return { ...stPlanTotals(days), days: days.length, off };
}

async function renderNewPlan(host, route, ctx) {
  const ui = _api.ui;
  const subjectId = Number(route.subjectId) || 0;
  const subject = await db.get('SELECT id, name FROM st_subjects WHERE id = ?', [subjectId]).catch(() => null);
  if (ctx.disposed()) return;
  if (!subject || !stSubjectDoor()) {
    ui.createEmptyState(host, { icon: 'calendar', headline: !subject ? 'This subject is no longer in Study.' : 'Plans need canvas databases.', hint: !subject ? 'Choose New Plan… on a subject that is.' : 'This version of Parallx does not offer them to Study.', action: { label: 'Close', command: ST_CLOSE_TAB } });
    return;
  }
  const form = { subjectId, name: '', exam: '', start: stPlanToday(), goal: '', off: '0', personal: {}, work: {}, less: 1, more: 1, busy: false };
  const actions = { form, create: () => create() };
  _stPlanSheet = actions;
  ctx.add({ dispose: () => { if (_stPlanSheet === actions) _stPlanSheet = null; if (form.made) _stSubjectOpener = null; } });

  const { sheet, bd } = stSheetFrame(host, ctx, `For ${subject.name}: the dates, the goal and the week you usually have.`, { title: 'New Plan' });
  sheet.classList.add('st-psheet');
  bd.classList.add('st-subj');
  const inputs = [];
  const field = (label, { hint = '' } = {}) => {
    const row = ui.createBlock(bd, 'div', { className: 'st-subj__row' });
    ui.createBlock(row, 'span', { className: 'st-row__lab', text: label });
    const cell = ui.createBlock(row, 'div', { className: 'st-subj__cell' });
    const said = ui.createBlock(row, 'div', { className: 'st-subj__hint', text: hint });
    return { cell, said };
  };
  const input = (into, options, onInput) => {
    const box = ui.createInput(into, options);
    ctx.add(box);
    const el = box.element.querySelector('input');
    if (el) el.addEventListener('input', () => { onInput(box.value); refresh(); });
    inputs.push(el);
    return box;
  };

  const name = input(field('Name').cell, { id: 'study.plan.name', label: 'Name', placeholder: 'For example, Spring 2027' }, (v) => { form.name = v; });
  const dateField = (label, key, id, example) => {
    const f = field(label);
    input(f.cell, { id, label, placeholder: `YYYY-MM-DD, for example ${example}`, value: form[key] }, (v) => { form[key] = String(v).trim(); });
    return f.said;
  };
  const examSaid = dateField('Exam date', 'exam', 'study.plan.exam', '2027-04-20');
  const startSaid = dateField('Start date', 'start', 'study.plan.start', '2026-12-07');
  input(field('Hours goal', { hint: 'The hours you want in all. Each plan says how far it is from them.' }).cell, { id: 'study.plan.goal', label: 'Hours goal', placeholder: 'For example, 500' }, (v) => { form.goal = v; });

  input(field('Days off before the exam', { hint: 'Rest days that end the day before the exam, 0 for none. They move with the exam date.' }).cell, { id: 'study.plan.off', label: 'Days off before the exam', value: '0' }, (v) => { form.off = v; });

  // The usual week: a column per weekday, the personal hours over the work hours, each field named for both.
  const weekBox = ui.createBlock(bd, 'div', { className: 'st-psheet__week', attrs: { role: 'group', 'aria-label': 'The usual week, in hours of the Standard plan' } });
  ui.createBlock(weekBox, 'div', { className: 'st-psheet__weekhd', text: 'The usual week, in hours of the Standard plan' });
  const grid = ui.createBlock(weekBox, 'div', { className: 'st-psheet__grid' });
  ui.createBlock(grid, 'span', { className: 'st-psheet__corner', attrs: { 'aria-hidden': 'true' } });
  for (const d of ST_PLAN_WEEKDAYS) ui.createBlock(grid, 'span', { className: 'st-psheet__day', text: d, attrs: { 'aria-hidden': 'true' } });
  for (const [account, key] of [['Personal', 'personal'], ['Work', 'work']]) {
    ui.createBlock(grid, 'span', { className: 'st-psheet__acct', text: account, attrs: { 'aria-hidden': 'true' } });
    ST_PLAN_WEEKDAYS.forEach((d, i) => {
      const cell = ui.createBlock(grid, 'div', { className: 'st-psheet__h' });
      input(cell, { id: `study.plan.${key}.${d.toLowerCase()}`, label: `${ST_PLAN_WEEKDAY_NAMES[i]}, ${account.toLowerCase()} hours`, placeholder: '0' }, (v) => { form[key][d] = v; });
    });
  }
  // What the two rows of the week are, in words.
  const hourWords = ui.createBlock(weekBox, 'div', { className: 'st-psheet__words' });
  for (const line of ST_PLAN_WORDS.accounts) ui.createBlock(hourWords, 'div', { text: line });
  const spread = ui.createBlock(weekBox, 'div', { className: 'st-psheet__spread' });
  const lessBox = ui.createBlock(spread, 'div', { className: 'st-psheet__pair' });
  ui.createBlock(lessBox, 'span', { className: 'st-row__lab', text: 'Floor', attrs: { 'aria-hidden': 'true' } });
  input(lessBox, { id: 'study.plan.less', label: 'Floor: hours less on a study day', value: '1' }, (v) => { form.less = v; });
  ui.createBlock(lessBox, 'span', { className: 'st-subj__hint', text: 'hours less on a study day', attrs: { 'aria-hidden': 'true' } });
  const moreBox = ui.createBlock(spread, 'div', { className: 'st-psheet__pair' });
  ui.createBlock(moreBox, 'span', { className: 'st-row__lab', text: 'Stretch', attrs: { 'aria-hidden': 'true' } });
  input(moreBox, { id: 'study.plan.more', label: 'Stretch: hours more on a study day', value: '1' }, (v) => { form.more = v; });
  ui.createBlock(moreBox, 'span', { className: 'st-subj__hint', text: 'hours more on a study day', attrs: { 'aria-hidden': 'true' } });
  // What the three plans are, and that the two numbers above fill Week's columns once.
  const planWords = ui.createBlock(weekBox, 'div', { className: 'st-psheet__words' });
  for (const line of [...ST_PLAN_WORDS.plans, ST_PLAN_WORDS.once]) ui.createBlock(planWords, 'div', { text: line });
  const sums = ui.createBlock(weekBox, 'div', { className: 'st-psheet__sums', attrs: { 'aria-live': 'polite' } });

  // Footer: what is wrong (when something is), Cancel, Create.
  const ft = ui.createBlock(sheet, 'div', { className: 'st-sheet__ft' });
  const problem = ui.createBlock(ft, 'div', { className: 'st-subj__problem', attrs: { role: 'alert' } });
  const say = (text) => { problem.textContent = text; };
  const acts = ui.createBlock(ft, 'span', { className: 'st-sheet__acts' });
  ui.createButton(acts, { id: 'study.plan.cancel', label: 'Cancel', kind: 'ghost', command: ST_CLOSE_TAB });
  const createBtn = ui.createButton(acts, { id: 'study.plan.create', label: 'Create', icon: 'plus', kind: 'primary', title: 'Make the plan\'s page and its four databases, and work out every day.', command: 'study.newPlan', args: [form] });

  /** The dates in words as they are typed, and what the week comes to. */
  function refresh() {
    const words = (iso) => (stPlanDateOf(iso) ? stPlanDateWords(iso, { year: true, long: true }) : '');
    examSaid.textContent = words(form.exam);
    startSaid.textContent = words(form.start);
    const t = stPlanFormTotals(form);
    sums.textContent = t ? `Over ${t.days} days${t.off > 0 ? `, the last ${t.off === 1 ? 'one' : t.off} off` : ''}: Floor ${stPlanH(t.Floor)} h, Standard ${stPlanH(t.Standard)} h, Stretch ${stPlanH(t.Stretch)} h. Rest, holidays and phases are rows you add after.` : 'Give both dates to see what this week comes to.';
    // Only the dates' problem is said as he types; the rest waits for Create.
    if (stPlanDateOf(form.exam) && stPlanDateOf(form.start) && form.exam <= form.start) say('The exam date must be after the start date.');
    else if (/exam date must be after/.test(problem.textContent)) say('');
  }

  async function create() {
    if (form.busy) return;
    const wrong = stPlanFormProblem(form);
    if (wrong) { say(wrong); return; }
    form.busy = true;
    createBtn.disabled = true;
    say('');
    try {
      const plan = await stCreatePlan(form);
      form.made = true;
      await ctx.closeTab();
      await stOpenPlan(plan.id);
    } catch (err) {
      form.busy = false;
      createBtn.disabled = false;
      if (!stIsStopped(err) && !ctx.disposed()) say(stSentence(stErrText(err)));
    }
  }

  // Enter in a field creates; Escape in one closes the sheet (the field takes both keys, so the sheet's own Escape never hears it).
  sheet.addEventListener('keydown', (e) => {
    if (e.isComposing || !e.target || e.target.tagName !== 'INPUT') return;
    if (e.key === 'Enter') { e.preventDefault(); void create(); }
    else if (e.key === 'Escape') { e.stopPropagation(); void ctx.closeTab(); }
  });
  refresh();
  const first = name.element.querySelector('input');
  setTimeout(() => { if (!ctx.disposed() && first && first.isConnected) first.focus(); }, 0);
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 65: THE SESSION, HIS TO CORRECT — looking back, marks, edits, his verdict, drafts
// ═══════════════════════════════════════════════════════════════════════════════
//
// What renderSession (60-pane.js) draws beside the live card:
//   - stPastView: an answered question as it was (his answer, the verdict,
//     the quote), read only: nothing on it writes to the record.
//   - stMarkToggle: the mark to come back to a question (kept in the
//     database, so a restart keeps it; the sidebar's Marked studies them).
//   - stEditForm / stSaveQuestionEdit: his wording and his answer for a
//     question, kept in the bank.
//   - stOverruleAnswer: his verdict over the grader's on a typed answer; the
//     item, the answer row and the concept follow it, the concept from where
//     it stood before this answer counted.
//   - stDraftSaver: the half-typed answer, written to the item as he types.
// Everything here is drawn with the kit (createBlock, kit buttons); the two
// elements the kit has no call for (a multi-line field, an icon) come from
// stTextArea and stIconEl in 60-pane.js. Each control runs a command
// (Previous Question, Mark Question…, Edit Question…, Mark Answer as Right…),
// so it is in the palette and the keybindings too: the command reaches the
// session screen it names (its id), or the one he used last.

// ── The session screen's commands ───────────────────────────────────────────

/** Open session screens by session id: what each one's commands do. */
const _stSessionActions = new Map();
let _stLastSessionId = 0;

/** A session screen offers its actions to the commands; dispose takes them back. */
function stOfferSessionActions(sessionId, root, actions) {
  const entry = { root, actions };
  _stSessionActions.set(sessionId, entry);
  _stLastSessionId = sessionId;
  const mine = () => { _stLastSessionId = sessionId; };
  root.addEventListener('focusin', mine);
  return { dispose: () => { root.removeEventListener('focusin', mine); if (_stSessionActions.get(sessionId) === entry) _stSessionActions.delete(sessionId); } };
}

/** Run one session-screen action: on the session named, else on the one he used last that is still on screen. */
function stSessionAction(name, sessionId, ...args) {
  const id = Number(sessionId) || _stLastSessionId;
  const entry = _stSessionActions.get(id);
  if (!entry || !entry.root.isConnected || typeof entry.actions[name] !== 'function') return false;
  entry.actions[name](...args);
  return true;
}

function registerSessionCommands(context) {
  const cmds = [
    ['study.studyMarked', (arg) => stStudyMarked(arg)],
    ['study.previousQuestion', (id) => stSessionAction('previous', id)],
    ['study.nextQuestion', (id) => stSessionAction('next', id)],
    ['study.markQuestion', (id) => stSessionAction('mark', id)],
    ['study.editQuestion', (id, step) => stSessionAction('edit', id, step)],
    ['study.markAnswerRight', (id) => stSessionAction('overrule', id, 'right')],
    ['study.markAnswerWrong', (id) => stSessionAction('overrule', id, 'wrong')],
    ['study.gradeAgain', (id) => stSessionAction('gradeAgain', id)],
    ['study.discussInChat', (id) => stSessionAction('discuss', id)],
  ];
  for (const [id, handler] of cmds) context.subscriptions.push(_api.commands.registerCommand(id, handler));
}

/** An answered item as it was, into `host`: the eyebrow, the card with his answer, the verdict below. */
function stPastView(host, { item, q, concept, isTest, onSource }) {
  const fmt = item.formatUsed || q.format;
  const eyebrow = stBlock(host, 'div', 'st-eyebrow');
  stBlock(eyebrow, 'span', 'st-eyebrow__cpt', q.origin && q.origin !== 'generated' && q.originLabel ? q.originLabel : (concept ? concept.title : 'Question'));
  stBlock(eyebrow, 'span', 'st-eyebrow__dot');
  stBlock(eyebrow, 'span', 'st-eyebrow__src', 'Answered earlier · nothing here changes the record');
  const card = stBlock(host, 'div', 'st-card st-card--answered st-card--past');
  card.dataset.format = fmt;
  stBlock(card, 'div', 'st-card__q').appendChild(stMd(q.stem));
  const options = Array.isArray(q.options) ? q.options : [];
  const chosen = item.chosen !== '' && item.chosen != null ? Number(item.chosen) : -1;
  if (fmt === 'mc') {
    const opts = stBlock(card, 'div', 'st-opts st-opts--done', null);
    const right = Number(q.answer);
    options.forEach((text, i) => {
      const cls = i === right ? ' st-opt--right' : i === chosen ? ' st-opt--wrong' : '';
      const row = stBlock(opts, 'div', `st-opt${cls}`);
      stBlock(row, 'span', 'st-opt__key', String(i + 1));
      stBlock(row, 'span', 'st-opt__text').appendChild(stMd(text));
      if (cls) stIconEl(row, 'st-opt__mark', i === right ? 'check' : 'x', 16);
    });
  } else {
    const ta = stBlock(card, 'div', 'st-ta');
    stBlock(ta, 'div', 'st-ta__hint', 'Your answer');
    stBlock(ta, 'div', 'st-past__typed', item.typed || 'Nothing written down.');
  }
  const v = item.verdict && typeof item.verdict === 'object' ? item.verdict : null;
  const ok = item.status === 'right';
  const marked = item.status === 'right' || item.status === 'wrong';
  const fb = stBlock(host, 'div', `st-fb st-fb--show${isTest || !marked ? '' : ok ? ' st-fb--ok' : ' st-fb--no'}`);
  const verdict = stBlock(fb, 'div', 'st-fb__verdict');
  stBlock(verdict, 'span', 'st-fb__dot');
  const word = isTest ? 'Answered; marked at the end' : !marked ? 'Not counted' : fmt === 'mc' ? (ok ? 'Correct' : 'Not quite') : (v && v.label) || (ok ? 'Correct' : 'Not quite');
  stBlock(verdict, 'span', 'st-fb__text', word);
  if (item.retried && fmt === 'mc') stBlock(verdict, 'span', 'st-fb__grade', '· retried, counts as Again');
  if (!isTest && fmt !== 'mc' && v && Array.isArray(v.points)) {
    const rubric = Array.isArray(v.rubric) && v.rubric.length ? v.rubric : (Array.isArray(q.rubric) ? q.rubric : []);
    if (rubric.length) fb.appendChild(stRubricEl(rubric, v.points));
  }
  if (!isTest && fmt === 'mc' && !ok && q.explanation) stBlock(fb, 'div', 'st-fb__why').appendChild(stMd(q.explanation));
  if (!isTest) stAppendQuote(fb, q, q.sourceQuote, q.sourcePage, onSource);
  return { card, fb };
}

/** The controls while looking back: Previous and Next in the action row, and where he is. Their ids
 *  are their own: the live row's Previous is still in the page, hidden, while these show. */
function stPastControls(row, { sessionId, canBack, where }) {
  _api.ui.createButton(row, { id: 'study.past.previous', label: 'Previous', icon: 'chevron-left', kind: 'ghost', disabled: !canBack, title: 'Previous (←). The question before this one.', command: 'study.previousQuestion', args: [sessionId] });
  stBlock(row, 'span', 'st-ctl__where', where);
  stBlock(row, 'span', 'st-sp');
  const next = _api.ui.createButton(row, { id: 'study.past.next', label: 'Next', icon: 'chevron-right', kind: 'primary', title: 'Next (Enter). Back toward the question you were on.', command: 'study.nextQuestion', args: [sessionId] });
  stBlock(next, 'span', 'st-k', '↵');
  return next;
}

/** The mark on a question to come back to it: a toggle in the eyebrow, kept in the database. */
function stMarkToggle(parent, q, { sessionId, onChange } = {}) {
  const btn = _api.ui.createIconButton(parent, { id: 'study.markQuestion', icon: q.marked ? 'bookmark-check' : 'bookmark', title: 'Mark to Come Back To (M)', size: 'sm', command: 'study.markQuestion', args: [sessionId] });
  const paint = () => {
    btn.setAttribute('aria-pressed', q.marked ? 'true' : 'false');
    btn.classList.toggle('st-mark--on', !!q.marked);
    btn.replaceChildren();
    stIconEl(btn, '', q.marked ? 'bookmark-check' : 'bookmark', 14);
  };
  let busy = false;
  async function toggle() {
    if (busy) return;
    busy = true;
    try {
      await stSetMarked(q.id, !q.marked);
      q.marked = !q.marked;
      paint();
      if (onChange) onChange(q.marked);
    } finally { busy = false; }
  }
  paint();
  return { element: btn, toggle };
}

/** The question's wording and answer as he edits them: two fields, Save and Cancel. Ctrl+Enter saves, Esc cancels. */
function stEditForm(host, q, { sessionId, before = null, onSave, onCancel }) {
  const form = stBlock(null, 'div', 'st-edit', null);
  form.setAttribute('role', 'group');
  form.setAttribute('aria-label', 'Edit this question');
  const mc = q.format === 'mc';
  const answerNow = mc ? String((Array.isArray(q.options) ? q.options[Number(q.answer)] : '') || '') : String(q.answer || '');
  stBlock(form, 'div', 'st-edit__lab', 'Question');
  const stem = stTextArea(form, 'st-edit__field', q.stem, 'study.edit.stem', 'Question wording');
  stBlock(form, 'div', 'st-edit__lab', mc ? 'Right option' : 'Answer');
  const answer = stTextArea(form, 'st-edit__field', answerNow, 'study.edit.answer', mc ? 'Right option' : 'Answer');
  stBlock(form, 'div', 'st-edit__hint', mc ? 'The other options stay as they are.' : 'Typed answers are marked against this answer from now on.');
  const acts = stBlock(form, 'div', 'st-edit__acts');
  stBlock(acts, 'span', 'st-sp');
  _api.ui.createButton(acts, { id: 'study.edit.cancel', label: 'Cancel', kind: 'ghost', title: 'Cancel (Esc)', command: 'study.editQuestion', args: [sessionId, 'cancel'] });
  const save = _api.ui.createButton(acts, { id: 'study.edit.save', label: 'Save', kind: 'primary', title: 'Save (Ctrl+Enter)', command: 'study.editQuestion', args: [sessionId, 'save'] });
  let saving = false;
  async function submit() {
    if (saving) return;
    const s = String(stem.value || '').trim();
    const a = String(answer.value || '').trim();
    if (!s) { stem.focus(); return; }
    if (!a) { answer.focus(); return; }
    saving = true;
    save.disabled = true;
    try { await onSave({ stem: s, answer: a }); } finally { saving = false; save.disabled = false; }
  }
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); return; }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); void submit(); }
  });
  host.insertBefore(form, before);
  queueMicrotask(() => stem.focus());
  return { element: form, submit: () => void submit(), cancel: () => onCancel() };
}

/**
 * His edit of a question, kept in the bank: the wording, and the answer (an
 * mc question's right option). A changed answer of a typed question drops a
 * rubric made from the old answer or the source, so the next grading draws
 * its points from his answer; an examiner's report keeps its rubric.
 */
async function stSaveQuestionEdit(q, { stem, answer }) {
  const next = { ...q, stem: String(stem), edited: true };
  if (q.format === 'mc') {
    const options = (Array.isArray(q.options) ? q.options : []).slice();
    options[Number(q.answer)] = String(answer);
    next.options = options;
  } else if (String(answer) !== String(q.answer || '')) {
    next.answer = String(answer);
    if (q.rubricOrigin !== 'report') { next.rubric = []; next.rubricOrigin = ''; }
  }
  await stUpdateQuestion(next);
  if (typeof _stTypedRubrics !== 'undefined') _stTypedRubrics.delete(q.id);
  // A subject's question lives in its database: the edit goes to its row.
  try { await stSubjectPushEdit(next); } catch (err) { if (!stIsStopped(err)) console.warn('[Study] the edit did not reach its row:', err && err.message); }
  return next;
}

/**
 * His verdict over the grader's on a typed answer. The item, the answer's
 * row and the concept follow it: the concept is `before` (as it stood before
 * this answer counted) with his verdict applied, so overruling to right takes
 * the miss back off. Returns the concept as it now is, or null.
 */
async function stOverruleAnswer({ sessionId, item, answerId, before, fmt, to, verdict }) {
  const ok = to === 'right';
  const rating = ok ? GOOD : AGAIN;
  const now = stNow();
  const stored = { ...(verdict || {}), overruled: to, label: ok ? 'Right, as you marked it' : 'Wrong, as you marked it', rating };
  await stAnswerItem(item.id, { status: ok ? 'right' : 'wrong', verdict: stored }, now);
  await stSetAnswerVerdict(answerId, { correct: ok, rating });
  let concept = null;
  if (before) {
    concept = stApplyAnswer(before, { correct: ok, rating, formatUsed: fmt, retried: 0 }, now);
    await stUpdateConcept(concept);
  }
  Object.assign(item, { status: ok ? 'right' : 'wrong', verdict: stored });
  bus.emit('session', { sessionId, itemId: item.id, status: item.status });
  return { concept, stored, rating };
}

/** The half-typed answer on an item, written a moment after he stops typing, and at once on flush. */
function stDraftSaver(item) {
  let timer = 0;
  let pending = null;
  const write = () => {
    clearTimeout(timer);
    timer = 0;
    if (pending === null) return;
    const text = pending;
    pending = null;
    stSaveDraft(item.id, text).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] draft not saved:', err); });
  };
  return {
    set(text) {
      item.draft = String(text || '');
      pending = item.draft;
      clearTimeout(timer);
      timer = setTimeout(write, 300);
    },
    flush: write,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 66: A PLAN — the tab
// ═══════════════════════════════════════════════════════════════════════════════
//
// One tab per plan ('plan-<planId>', titled with the plan's name). Top to
// bottom: the exam and the days left; the three plans side by side, each with
// its total and how far it is from the goal, the one he follows checked (the
// kit's segmented switch as cards: choosing one writes Following); hours per
// day for that plan and the phases in date order, each with its days and
// hours and, for a study phase with Items, whether its work fits (the other
// two plans one press away); the rules that disagree, named; then every day,
// a real table grouped by week (a <tbody> each, its first row the week), the
// ordinary day quiet, Rest, Catch-up and Holiday told apart in words and by
// shape, a day he changed marked Edited, today marked, Done beside Total for
// today and the days gone by (under a tenth of an hour in minutes). Days he kept outside the dates are listed after it. The
// tab draws what 29-plans.js last worked out, and again only when that
// differs; the control that had the focus has it again.

/** The plan whose tab was just asked for and has not taken the focus yet (0: none). */
let _stPlanFocusFor = 0;

/** Open a plan's tab and put the focus in it. */
async function stOpenPlan(planId) {
  // A place: the core puts the keys on its title.
  if (stPlacesOn()) return stOpenPane({ view: 'plan', planId: Number(planId) || 0 });
  _stPlanFocusFor = Number(planId) || 0;
  const opened = await stOpenPane({ view: 'plan', planId: Number(planId) || 0 });
  const page = Array.from(document.querySelectorAll('.st-plan')).find((n) => n.isConnected && n.dataset.planId === String(planId));
  if (page) stPlanTakeFocus(planId, page.closest('.st-root'));
  return opened;
}

function stPlanTakeFocus(planId, root) {
  if (!root || _stPlanFocusFor !== Number(planId)) return;
  _stPlanFocusFor = 0;
  if (!root.contains(document.activeElement)) root.focus();
}

/** Open Plan: a plan ({ planId }, and { phaseId } to go to one of its phases); given a subject (its id or name, or nothing), the subject's plan shown in the sidebar, else his pick of its plans. */
async function stCmdOpenPlan(arg) {
  if (arg && typeof arg === 'object' && arg.planId) {
    const opened = await stOpenPlan(arg.planId);
    // With a phase too: its facts in the plan's list, in view and with the focus (a piece of the strip asks for this).
    const row = arg.phaseId == null ? null : Array.from(document.querySelectorAll('.st-plan')).filter((n) => n.dataset.planId === String(arg.planId)).flatMap((n) => Array.from(n.querySelectorAll('.st-plan__phase'))).find((n) => n.getAttribute('data-phase-id') === String(arg.phaseId));
    if (row) { row.scrollIntoView({ block: 'center' }); row.focus(); }
    return opened;
  }
  const named = arg != null && arg !== '' && typeof arg !== 'object';
  const subject = named ? stSubjectsShown().find((s) => s.id === Number(arg) || stSubjectSameName(s.name, arg)) : null;
  if (named && !subject) { await _api.window.showInformationMessage('That subject is not in Study.'); return null; }
  const all = [..._stPlans.values()].filter((st) => !subject || Number(st.plan.subjectId) === subject.id);
  if (!all.length) { await _api.window.showInformationMessage('No plans yet. New Plan… makes one for a subject.'); return null; }
  if (subject) { const { shown } = stPlansOfSubject(subject.id); if (shown) return stOpenPlan(shown.plan.id); }
  if (all.length === 1) return stOpenPlan(all[0].plan.id);
  const pick = await _api.window.showQuickPick(all.map((st) => ({ label: st.plan.name, description: st.rules && st.rules.exam ? `Exam ${stPlanDateWords(st.rules.exam, { year: true })}` : '', id: st.plan.id })), { placeholder: 'Open which plan?' });
  return pick ? stOpenPlan(pick.id) : null;
}

/** The words of a Type, and its class. */
const stPlanTypeClass = (type) => `st-plan__type--${String(type || 'none').toLowerCase().replace(/[^a-z]+/g, '')}`;
/** A phase's kind as an icon, on the strip. */
const ST_PLAN_KIND_ICONS = { Study: 'book-open', Rest: 'moon', 'Catch-up': 'rotate-ccw', Holiday: 'sun' };
/** Hours in a cell: a quiet dash for none. */
const stPlanCellHours = (n) => (n ? stPlanH(n) : '–');

async function renderPlan(host, route, ctx) {
  const ui = _api.ui;
  const planId = Number(route.planId) || 0;
  const page = ui.createBlock(host, 'div', { className: 'st-plan', attrs: { 'data-plan-id': String(planId) } });
  const inner = ui.createBlock(page, 'div', { className: 'st-plan__in' });
  const st0 = _stPlans.get(planId);
  if (!st0) {
    // A tab that came back with the app is drawn before Study has read its plans: it waits, and says so only when Study does not have it.
    ctx.add(onDataChanged(() => { if (_stPlans.get(planId)) ctx.rerender(); }));
    const kept = await db.get('SELECT id FROM st_plans WHERE id = ?', [planId]).catch(() => null);
    if (!kept && !ctx.disposed()) ui.createEmptyState(inner, { icon: 'calendar', headline: 'This plan is no longer in Study.', hint: 'Its subject was removed. The page and its databases are where they were.', action: { label: 'Close', command: ST_CLOSE_TAB } });
    return;
  }
  const plan = st0.plan;
  const head = ui.createBlock(inner, 'div', { className: 'st-plan__head' });
  const opens = ui.createBlock(inner, 'div', { className: 'st-plan__opens', attrs: { role: 'group', 'aria-label': 'The plan\'s databases' } });
  for (const [label, key] of [['Open Days', 'daysDb'], ['Open Week', 'weekDb'], ['Open Phases', 'phasesDb'], ['Open Plan Settings', 'planDb']]) {
    ui.createButton(opens, { id: `study.plan.${key}`, label, icon: 'database', kind: 'ghost', size: 'sm', title: `${label.replace('Open ', 'Open the ')} database.`, command: 'canvas.openPage', args: [plan[key]] });
  }
  // Said by the rules' own buttons: a change to Week, Phases or the dates never rewrites a day gone by.
  ui.createBlock(inner, 'div', { className: 'st-plan__applies', text: 'Changes apply from today on. A day gone by keeps the Type, Phase and hours it had.' });
  const body = ui.createBlock(inner, 'div', { className: 'st-plan__body' });
  const expanded = new Set();
  const editedNoteId = `st-plan-edited-${planId}`;
  let parts = [];
  let drawn = '';

  const header = (st, view) => {
    head.replaceChildren();
    const subject = stSubjectsShown().find((s) => s.id === Number(plan.subjectId));
    const sub = view && view.exam ? [subject ? subject.name : '', `Exam ${stPlanDateWords(view.exam, { year: true, long: true })}`].filter(Boolean).join(' · ') : (subject ? subject.name : '');
    ui.createPageHeader(head, { title: plan.name, ...(sub ? { subtitle: sub } : {}) });
    // The days left: the one large number of the page, at the title's right.
    if (!view || view.daysLeft === null) return;
    const left = ui.createBlock(head, 'div', { className: 'st-plan__left' });
    if (view.daysLeft > 0) {
      ui.createBlock(left, 'span', { className: 'st-plan__leftn', text: String(view.daysLeft) });
      left.appendChild(document.createTextNode(' '));
      ui.createBlock(left, 'span', { className: 'st-plan__leftw', text: `${view.daysLeft === 1 ? 'day' : 'days'} left` });
    } else ui.createBlock(left, 'span', { className: 'st-plan__leftw', text: view.daysLeft === 0 ? 'The exam is today' : 'The exam has passed' });
  };

  const section = (label, className) => {
    const box = ui.createBlock(body, 'section', { className: `st-plan__sec ${className || ''}`, attrs: { 'aria-label': label } });
    ui.createBlock(box, 'div', { className: 'st-plan__h', text: label, attrs: { role: 'heading', 'aria-level': '2' } });
    return box;
  };

  function paint() {
    if (ctx.disposed()) return;
    const st = _stPlans.get(planId);
    if (!st) { ctx.rerender(); return; }
    const today = stPlanToday();
    const view = st.rules ? stPlanView(st.rules, st.days, { today, outside: st.outside, done: st.done, pace: st.pace }) : null;
    const key = JSON.stringify([today, st.problem, st.synced, view, [...expanded]]);
    if (key === drawn) return;
    drawn = key;
    const active = document.activeElement;
    const focusedId = body.contains(active) ? (active.closest('[data-px-id]') || active).getAttribute('data-px-id') : '';
    const focusedValue = body.contains(active) ? active.getAttribute('data-value') || '' : '';
    const scroll = page.scrollTop;
    for (const p of parts) p.dispose();
    parts = [];
    body.replaceChildren();
    header(st, view);
    if (st.problem) {
      ui.createEmptyState(body, { icon: 'calendar', headline: st.problem, hint: 'The plan\'s page and the other databases stay as they are.' });
      return;
    }
    if (!st.synced || !view) { ui.createBlock(body, 'div', { className: 'st-plan__wait', text: 'Working out the days…' }); return; }

    // The three plans, side by side: choosing one writes Following.
    const plans = section('The three plans', 'st-plan__plans');
    if (view.goal > 0) ui.createBlock(plans, 'div', { className: 'st-plan__goal', text: `The goal is ${stPlanH(view.goal)} h. Choose the plan you follow; the days below are its hours.` });
    else ui.createBlock(plans, 'div', { className: 'st-plan__goal', text: 'Choose the plan you follow; the days below are its hours.' });
    const chooser = ui.createSegmented(plans, {
      id: 'study.plan.following', ariaLabel: 'The plan you follow', value: view.following,
      items: view.plans.map((p) => ({ value: p.plan, label: p.following ? `${p.plan} · Following` : p.plan, detail: [`${stPlanH(p.total)} h`, ...(view.goal > 0 ? [stPlanGoalWords(p.total, view.goal)] : [])] })),
      onChange: (value) => { void stPlanSetFollowing(planId, value).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the plan you follow could not be written:', err && err.message); }); },
    });
    parts.push(chooser);
    const planWords = ui.createBlock(plans, 'div', { className: 'st-plan__words' });
    for (const line of ST_PLAN_WORDS.plans) ui.createBlock(planWords, 'div', { text: line });

    phaseStrip(view, today);
    const pair = ui.createBlock(body, 'div', { className: 'st-plan__pair' });
    // Hours per day for the plan he follows, as a small bar each.
    const perDay = ui.createBlock(pair, 'section', { className: 'st-plan__sec st-plan__perday', attrs: { 'aria-label': 'Hours per day' } });
    ui.createBlock(perDay, 'div', { className: 'st-plan__h', text: 'Hours per day', attrs: { role: 'heading', 'aria-level': '2' } });
    const most = Math.max(1, ...view.perDay.map((r) => r.days));
    const list = ui.createBlock(perDay, 'ul', { className: 'st-plan__bars' });
    for (const r of view.perDay) {
      const li = ui.createBlock(list, 'li', { className: 'st-plan__barrow' });
      ui.createBlock(li, 'span', { className: 'st-plan__barh', text: `${stPlanH(r.hours)} h` });
      const track = ui.createBlock(li, 'span', { className: 'st-plan__track', attrs: { 'aria-hidden': 'true' } });
      ui.createBlock(track, 'span', { className: 'st-plan__fill', attrs: { style: `width: ${Math.round((r.days / most) * 100)}%` } });
      ui.createBlock(li, 'span', { className: 'st-plan__bard', text: `${r.days} ${r.days === 1 ? 'day' : 'days'}` });
    }
    ui.createBlock(perDay, 'div', { className: 'st-plan__note', text: `${view.studyDays} study ${view.studyDays === 1 ? 'day' : 'days'} · ${view.allDays} days in all, in the ${view.following} plan.` });

    // The phases in date order.
    const phases = ui.createBlock(pair, 'section', { className: 'st-plan__sec st-plan__phases', attrs: { 'aria-label': 'Phases' } });
    ui.createBlock(phases, 'div', { className: 'st-plan__h', text: 'Phases', attrs: { role: 'heading', 'aria-level': '2' } });
    // What the kinds other than Study do to a day's hours.
    const kindWords = ui.createBlock(phases, 'div', { className: 'st-plan__words' });
    for (const line of ST_PLAN_WORDS.kinds) ui.createBlock(kindWords, 'div', { text: line });
    const ol = ui.createBlock(phases, 'ol', { className: 'st-plan__plist' });
    if (!view.phases.length) ui.createBlock(phases, 'div', { className: 'st-plan__note', text: 'No phases yet. Add rows to Phases: study spans, rest, catch-up days, holidays.' });
    for (const p of view.phases) {
      const li = ui.createBlock(ol, 'li', { className: `st-plan__phase${p.fit && p.fit.short.includes(view.following) ? ' st-plan__phase--short' : ''}`, attrs: { 'data-phase-id': String(p.id), tabindex: '-1' } });
      const line = ui.createBlock(li, 'div', { className: 'st-plan__pline' });
      ui.createBlock(line, 'span', { className: 'st-plan__pname', text: p.name || 'A row with no name' });
      ui.createBlock(line, 'span', { className: `st-plan__kind ${stPlanTypeClass(p.kind)}`, text: p.kind || 'No kind' });
      const follows = p.follows === 'Whole plan' ? 'follows the plan\'s dates' : p.follows === 'Before exam' ? 'moves with the exam' : '';
      ui.createBlock(li, 'div', { className: 'st-plan__pfacts', text: [p.valid ? stPlanSpanWords(p.start, p.end) : 'No dates', `${p.days} ${p.days === 1 ? 'day' : 'days'}`, `${stPlanH(p.hours)} h`, ...(follows ? [follows] : [])].join(' · ') });
      if (!p.fit) continue;
      const fit = ui.createBlock(li, 'div', { className: 'st-plan__fit' });
      const short = p.fit.short.includes(view.following);
      const said = stPlanFitWords(p.fit, p.per[view.following]);
      ui.createBlock(fit, 'span', { className: short ? 'st-plan__needs' : 'st-plan__fits', text: said.charAt(0).toUpperCase() + said.slice(1) });
      const open = expanded.has(p.id);
      // A switch: the three plans' fit shown or not, kept while the tab is open; Escape on it hides them.
      const pairBox = ui.createBlock(fit, 'span', { className: 'st-plan__fitall' });
      const all = ui.createToggle(pairBox, { id: `study.plan.fit.${p.id}`, label: `All plans for ${p.name || 'this phase'}`, checked: open, onChange: (on) => { if (on) expanded.add(p.id); else expanded.delete(p.id); paint(); } });
      parts.push(all);
      ui.createBlock(pairBox, 'span', { text: 'All plans', attrs: { 'aria-hidden': 'true' } });
      all.element.addEventListener('keydown', (e) => { if (e.key === 'Escape' && expanded.has(p.id)) { e.preventDefault(); e.stopPropagation(); expanded.delete(p.id); paint(); } });
      if (open) {
        const all = ui.createBlock(li, 'div', { className: 'st-plan__all' });
        for (const pl of ST_PLAN_PLANS) ui.createBlock(all, 'span', { text: `${pl} ${stPlanFitWords(p.fit, p.per[pl])}` });
      }
      // His measured pace from the Work Log, beside the minutes per item he gave the phase.
      if (p.fit.measured) ui.createBlock(li, 'div', { className: `st-plan__pace ${p.fit.measured.short.includes(view.following) ? 'st-plan__needs' : 'st-plan__fits'}`, text: stPlanPaceWords(p.fit.measured, p.per[view.following]) });
    }

    // The rules that disagree, each named.
    if (view.contradictions.length) {
      const bad = section('Rules that disagree', 'st-plan__bad');
      const ul = ui.createBlock(bad, 'ul', { className: 'st-plan__badlist' });
      for (const c of view.contradictions) ui.createBlock(ul, 'li', { text: c.text });
    }

    dayTable(view);
    if (view.outside.length) outsideTable(view);

    page.scrollTop = scroll;
    if (focusedId) {
      const again = Array.from(body.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === focusedId);
      const target = again && focusedValue ? again.querySelector(`[data-value="${CSS.escape(focusedValue)}"]`) || again : again;
      const checked = again && !focusedValue ? null : again && again.querySelector('[aria-checked="true"]');
      if (target && typeof target.focus === 'function') (checked && focusedValue && !again.querySelector(`[data-value="${CSS.escape(focusedValue)}"]`) ? checked : target).focus();
    }
  }

  /**
   * The phases as one strip from the start to the exam: each as wide as its
   * share of the days, the one today is in filled, one whose work does not
   * fit edged in the danger colour. A press goes to that phase's facts below.
   */
  function phaseStrip(view, today) {
    const dated = view.phases.filter((p) => p.valid && p.days > 0);
    if (!dated.length) return;
    const box = ui.createBlock(body, 'section', { className: 'st-plan__sec st-plan__stripsec', attrs: { 'aria-label': 'To the exam, by phase' } });
    ui.createBlock(box, 'div', { className: 'st-plan__h', text: 'To the exam, by phase', attrs: { role: 'heading', 'aria-level': '2' } });
    const strip = ui.createBlock(box, 'div', { className: 'st-plan__strip', attrs: { style: `grid-template-columns: ${dated.map((p) => `minmax(2.25rem, ${p.days}fr)`).join(' ')}` } });
    for (const p of dated) {
      const short = !!(p.fit && p.fit.short.includes(view.following));
      const now = today >= p.start && today <= p.end;
      const facts = `${stPlanSpanWords(p.start, p.end)} · ${p.days} ${p.days === 1 ? 'day' : 'days'} · ${stPlanH(p.hours)} h`;
      const said = [p.name || 'A row with no name', p.kind || 'No kind', facts, ...(now ? ['Today is in it'] : []), ...(short ? [stPlanFitWords(p.fit, p.per[view.following])] : [])].join(', ');
      // Its kind as an icon, so a piece too narrow for its name still says what it is.
      const b = ui.createButton(strip, { id: null, label: p.name || 'No name', icon: ST_PLAN_KIND_ICONS[p.kind] || 'calendar', kind: 'ghost', title: said, command: 'study.openPlan', args: [{ planId, phaseId: p.id }] });
      b.classList.add('st-plan__sphase', stPlanTypeClass(p.kind).replace('st-plan__type--', 'st-plan__sphase--'));
      if (now) b.classList.add('st-plan__sphase--now');
      if (short) b.classList.add('st-plan__sphase--short');
      b.setAttribute('aria-label', said);
      ui.createBlock(b, 'span', { className: 'st-plan__sfacts', text: short ? stPlanFitWords(p.fit, p.per[view.following]) : facts, attrs: { 'aria-hidden': 'true' } });
    }
  }

  /** Every day, a <tbody> per week: the week's own row first, then its days. */
  function dayTable(view) {
    const box = ui.createBlock(body, 'section', { className: 'st-plan__sec st-plan__days', attrs: { 'aria-label': 'Every day' } });
    const bar = ui.createBlock(box, 'div', { className: 'st-plan__daysbar' });
    ui.createBlock(bar, 'div', { className: 'st-plan__h', text: 'Every day', attrs: { role: 'heading', 'aria-level': '2' } });
    // Too wide for a narrow tab, it scrolls sideways on its own; named, so the browser's own Tab stop on a scroller says what it is.
    // What Edited means, in words on the tab, and each edited day's row described by it.
    const hourWords = ui.createBlock(box, 'div', { className: 'st-plan__words' });
    for (const line of ST_PLAN_WORDS.accounts) ui.createBlock(hourWords, 'div', { text: line });
    if (view.weeks.some((w) => w.days.some((d) => d.kept))) ui.createBlock(box, 'div', { className: 'st-plan__note', text: 'Edited: a day you changed in Days. It keeps what you gave it; untick Edited on a day still to come and it follows the rules again. A day gone by stays as it is.', attrs: { id: editedNoteId } });
    const scroller = ui.createBlock(box, 'div', { className: 'st-plan__scroll', attrs: { role: 'group', 'aria-label': 'Every day, by week' } });
    const table = ui.createBlock(scroller, 'table', { className: 'st-plan__table' });
    ui.createBlock(table, 'caption', { className: 'st-plan__cap', text: `Every day of ${plan.name}, ${stPlanSpanWords(view.start, stPlanAddDays(view.exam, -1))}, in the ${view.following} plan, by week` });
    const thead = ui.createBlock(table, 'thead');
    const hr = ui.createBlock(thead, 'tr');
    for (const [h, cls] of [['Date', ''], ['Type', ''], ['Phase', ''], ['Personal', 'n'], ['Work', 'n'], ['Total', 'n'], ['Done', 'n'], ['Running', 'n']]) ui.createBlock(hr, 'th', { className: cls ? `st-plan__${cls}` : '', text: h, attrs: { scope: 'col' } });
    for (const w of view.weeks) {
      const tb = ui.createBlock(table, 'tbody', { className: 'st-plan__week' });
      const wr = ui.createBlock(tb, 'tr', { className: 'st-plan__wkrow' });
      ui.createBlock(wr, 'th', { className: 'st-plan__wk', text: `Week ${w.n} · ${stPlanSpanWords(w.first, w.last)} · ${stPlanH(w.hours)} h`, attrs: { colspan: '8', scope: 'rowgroup' } });
      for (const d of w.days) dayRow(tb, d, view.following);
    }
  }

  function dayRow(tb, d, following) {
    const unusual = d.type && d.type !== 'Study';
    const tr = ui.createBlock(tb, 'tr', { className: ['st-plan__day', unusual ? `st-plan__day--${stPlanTypeClass(d.type).split('--')[1]}` : '', d.today ? 'st-plan__day--today' : '', d.kept ? 'st-plan__day--edited' : '', d.past ? 'st-plan__day--past' : ''].filter(Boolean).join(' '), attrs: { 'data-date': d.date, ...(d.today ? { 'aria-current': 'date' } : {}) } });
    const date = ui.createBlock(tr, 'th', { className: 'st-plan__date', attrs: { scope: 'row', ...(d.kept ? { 'aria-describedby': editedNoteId } : {}) } });
    ui.createBlock(date, 'span', { text: stPlanDateWords(d.date) });
    if (d.today) ui.createBlock(date, 'span', { className: 'st-plan__tag st-plan__tag--today', text: 'Today' });
    if (d.kept) ui.createBlock(date, 'span', { className: 'st-plan__tag', text: 'Edited' });
    const type = ui.createBlock(tr, 'td', { className: 'st-plan__tcell' });
    ui.createBlock(type, 'span', { className: `st-plan__type ${stPlanTypeClass(d.type)}`, text: d.type || '–' });
    ui.createBlock(tr, 'td', { className: 'st-plan__pcell', text: d.phase || '–' });
    ui.createBlock(tr, 'td', { className: 'st-plan__n', text: stPlanCellHours(d[following.toLowerCase()]) });
    ui.createBlock(tr, 'td', { className: 'st-plan__n', text: stPlanCellHours(d.work) });
    ui.createBlock(tr, 'td', { className: 'st-plan__n st-plan__total', text: stPlanCellHours(d.planned) });
    ui.createBlock(tr, 'td', { className: 'st-plan__n st-plan__done', text: (d.past || d.today) && d.done !== null ? stPlanDoneWords(d.done) : '' });
    ui.createBlock(tr, 'td', { className: 'st-plan__n st-plan__run', text: stPlanH(d.running) });
  }

  /** Days he changed whose dates the plan no longer holds: kept, listed apart. */
  function outsideTable(view) {
    const box = section('Outside the plan', 'st-plan__outside');
    ui.createBlock(box, 'div', { className: 'st-plan__note', text: 'Days you changed whose dates the plan no longer holds. They stay in Days as you left them, and come back when the dates do.' });
    const table = ui.createBlock(box, 'table', { className: 'st-plan__table st-plan__table--outside' });
    ui.createBlock(table, 'caption', { className: 'st-plan__cap', text: 'Days outside the plan' });
    const hr = ui.createBlock(ui.createBlock(table, 'thead'), 'tr');
    for (const h of ['Date', 'Type', 'Phase', 'Personal', 'Work']) ui.createBlock(hr, 'th', { text: h, attrs: { scope: 'col' } });
    const tb = ui.createBlock(table, 'tbody');
    for (const o of view.outside) {
      const tr = ui.createBlock(tb, 'tr', { attrs: { 'data-date': o.date } });
      ui.createBlock(tr, 'th', { text: stPlanDateWords(o.date, { year: true }), attrs: { scope: 'row' } });
      ui.createBlock(tr, 'td', { text: o.type || '–' });
      ui.createBlock(tr, 'td', { text: o.phase || '–' });
      ui.createBlock(tr, 'td', { className: 'st-plan__n', text: stPlanCellHours(o[view.following.toLowerCase()]) });
      ui.createBlock(tr, 'td', { className: 'st-plan__n', text: stPlanCellHours(o.work) });
    }
  }

  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(paint, 20); };
  ctx.add(onDataChanged(later));
  // Today's row and the days left move at local midnight.
  ctx.add(stAtEachNewDay(later));
  ctx.add({ dispose: () => { clearTimeout(timer); for (const p of parts) p.dispose(); parts = []; } });
  paint();
  stPlanTakeFocus(planId, ctx.root);
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 67: A UNIT — the tab
// ═══════════════════════════════════════════════════════════════════════════════
//
// One tab per unit ('unit-<subjectId>-<rowId>', titled "<Subject> · <Unit>"):
// everything of the unit in one place, by kind. Notes and files (what he
// attached, each opened in its own editor with one press), Questions (its
// questions by their last result; Study Questions… and Open Questions), then
// one group per tool that reports progress, in that tool's words, whose bar
// opens the tool on those items through its provider (no tool is named
// here). The header has the unit's setup, Study…, as its main action.
// "Add Notes or Files…" picks from every page and file; "Find Matches…" on
// the subject proposes what is named like a unit, and attaches only what he
// ticks. The arithmetic is 15-unit-model.js; the reading and writing
// 31-unit-material.js; the bars are Progress's (14, 28).

/** An item's icon by its kind: a canvas page, a PDF, a picture, text, any other file. */
const ST_UNIT_ICONS = { page: 'notebook-text', pdf: 'file-text', image: 'file-image', text: 'file-type', file: 'file' };

const stUnitInstanceId = (subjectId, rowId) => `unit-${Number(subjectId) || 0}-${rowId}`;

/** The unit tab that was just asked for and has not taken the focus yet ('': none). */
let _stUnitFocusFor = '';

/** Open a unit's tab (or bring it forward) and put the focus on its Study…: a press from the sidebar goes on from there. */
async function stOpenUnit(subjectId, rowId) {
  // A place: the core puts the keys on its title.
  if (stPlacesOn()) return stOpenPane({ view: 'unit', subjectId: Number(subjectId) || 0, rowId: String(rowId) });
  const instanceId = stUnitInstanceId(subjectId, rowId);
  _stUnitFocusFor = instanceId;
  const opened = await stOpenPane({ view: 'unit', subjectId: Number(subjectId) || 0, rowId: String(rowId) });
  const page = Array.from(document.querySelectorAll('.st-unit')).find((n) => n.isConnected && n.dataset.instance === instanceId);
  if (page) stUnitTakeFocus(instanceId, page);
  return opened;
}

/** The focus onto the tab's Study…, once, for the tab that was asked for. */
function stUnitTakeFocus(instanceId, page) {
  if (!page || _stUnitFocusFor !== instanceId) return;
  _stUnitFocusFor = '';
  const study = page.querySelector('[data-px-id="study.unit.study"]');
  if (study && typeof study.focus === 'function') study.focus();
}

/** The unit a command names: its row id, or its name (the subject's first unit of that name). */
function stUnitNamed(s, unit) {
  if (!s || unit === undefined || unit === null || unit === '') return null;
  return s.units.find((u) => u.rowId === unit) || s.units.find((u) => stSubjectSameName(u.name, unit)) || null;
}

/** Open Unit…: a unit's tab; with no unit named, his pick of the subject's units. */
async function stCmdOpenUnit(subject, unit) {
  const s = await stPickSubject(subject, 'Which subject?');
  const u = s ? await stPickUnit(s, unit, 'Open which unit?') : null;
  return u ? stOpenUnit(s.id, u.rowId) : null;
}

/** A subject's unit: the one named (row id or name), else his pick among its units. */
async function stPickUnit(s, unit, placeholder) {
  const named = stUnitNamed(s, unit);
  if (named) return named;
  if (!s.units.length) { await _api.window.showInformationMessage(`${s.name} has no units yet. Add them in Open Units.`); return null; }
  const pick = await _api.window.showQuickPick(s.units.map((x) => ({ label: x.name, rowId: x.rowId })), { placeholder });
  return pick ? s.units.find((x) => x.rowId === pick.rowId) || null : null;
}

/** Open one of a unit's items (its key) in its own editor. */
async function stCmdOpenUnitItem(subjectId, rowId, key) {
  const { row } = stUnitRowOf(subjectId, rowId);
  if (!row) return false;
  const shown = (await stUnitShown(stUnitCell(row), await stUnitPages())).find((i) => i.key === key);
  if (!shown) return false;
  await stUnitOpen(shown);
  return true;
}

/** Take one item (its key) off a unit; the page or the file stays as it is. */
async function stCmdRemoveUnitItem(subjectId, rowId, key) {
  try { return await stUnitDetach(subjectId, rowId, key); } catch (err) {
    if (!stIsStopped(err)) await _api.window.showWarningMessage(stSentence(stErrText(err)));
    return false;
  }
}

let _stUnitWhereSeq = 0;

/** Add Notes or Files…: the picker for a unit (by its row id or its name); with none named, his pick. */
async function stCmdAddNotesOrFiles(subject, unit) {
  const s = await stPickSubject(subject, 'Which subject?');
  const u = s ? await stPickUnit(s, unit, 'Add to which unit?') : null;
  return u ? stUnitPick(s.id, u.rowId) : false;
}

/** Unit Actions…: the unit's menu at its row's More Actions in the sidebar, else a pick. */
async function stCmdUnitActions(subject, unit) {
  const s = await stPickSubject(subject, 'Which subject?');
  const u = s ? stUnitNamed(s, unit) : null;
  if (!s || !u) return null;
  const items = stUnitMenuItems(s, u);
  const at = Array.from(document.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === `study.side.unit.${s.id}.${u.rowId}.more` && n.getClientRects().length);
  if (at) { _api.ui.showContextMenu(at, items, { anchorPosition: 'below' }); return null; }
  const pick = await _api.window.showQuickPick(items.filter((i) => !i.separator).map((i) => ({ label: i.label })), { placeholder: u.name });
  const chosen = pick ? items.find((i) => i.label === pick.label) : null;
  if (chosen) chosen.onSelect();
  return null;
}

/** A unit's actions: its row's More Actions and context menu in the sidebar. */
function stUnitMenuItems(s, u) {
  return [
    { label: 'Study…', icon: 'px-study', onSelect: () => { stNoteSheetOpener(); void stOpenSetup({ bankIds: [s.subject.bankId], unit: u.name }); } },
    { separator: true },
    { label: 'Remove Unit…', icon: 'trash', danger: true, onSelect: () => void stRemoveUnitFlow(s, u) },
  ];
}

/** Remove Unit…: asks first. The unit's row of Units goes to the Trash; its questions, pages and files stay. */
async function stRemoveUnitFlow(s, u) {
  const ok = await _api.window.showConfirmModal({
    message: `Remove the unit ${u.name}?`,
    detail: `Its row in Units goes to the Trash. Its questions stay where they are, and are still asked in a session over ${s.name}. Its pages and files are not touched. To have the unit again, add a row named ${u.name} to Units.`,
    confirmLabel: 'Remove', danger: true,
  });
  if (!ok) return false;
  try { return await stRemoveUnit(s.id, u.rowId); } catch (err) {
    if (!stIsStopped(err)) await _api.window.showWarningMessage(stSentence(stErrText(err)));
    return false;
  }
}

/** What the picker says of an item: its kind when the name does not, and where it lives. */
function stUnitDescribe(c) {
  return [c.kind === 'page' ? 'Page' : '', c.where].filter(Boolean).join(' · ');
}

/** Add Notes or Files…: every page and file, searchable by name and place, several at once; the ticked ones are attached to the unit. */
async function stUnitPick(subjectId, rowId) {
  const { st, row } = stUnitRowOf(subjectId, rowId);
  if (!st || !row) return false;
  const unit = String(row.title || '').trim();
  const all = await stUnitCandidates();
  const have = new Set(stUnitItems(stUnitCell(row), stUnitRoot()).map((i) => i.key));
  const items = all.map((c) => ({ label: c.label, description: [stUnitDescribe(c), have.has(c.key) ? 'attached' : ''].filter(Boolean).join(' · '), candidate: c }));
  const picked = await _api.window.showQuickPick(items, { placeholder: `Find pages and files to attach to ${unit}`, canPickMany: true, matchOnDescription: true, confirmLabel: 'Attach' });
  if (!Array.isArray(picked) || !picked.length) return false;
  try {
    await stUnitAttach(subjectId, rowId, picked.map((p) => p.candidate.item));
  } catch (err) {
    if (!stIsStopped(err)) await _api.window.showWarningMessage(stSentence(stErrText(err)));
    return false;
  }
  return true;
}

/**
 * Find Matches…: the pages and files named like a unit (or an Also Called of
 * it), then the ones whose name holds such a name as whole words, each with
 * its unit and why, all unticked; Attach Selected attaches the ticked ones.
 * It opens whenever there is something to propose, and says so when not.
 */
async function stUnitFindMatches(subjectId) {
  const st = _stSubjects.get(Number(subjectId));
  if (!st || !st.synced) return false;
  const root = stUnitRoot();
  const units = stProgressUnitsOf(st).map((u) => {
    const row = (st.unitRows || []).find((r) => r.pageId === u.rowId);
    return { ...u, attached: new Set(stUnitItems(stUnitCell(row), root).map((i) => i.key)) };
  });
  const all = await stUnitCandidates();
  const proposals = stUnitProposals(units, all.map((c) => ({ ...c, label: c.kind === 'page' ? c.label : stUnitStem(c.label), shown: c.label })));
  if (!proposals.length) {
    await _api.window.showInformationMessage(`Nothing to propose for ${st.subject.name}: no page or file that is not attached has a unit's name in its own. Add the names the units go by to Also Called in Units.`);
    return false;
  }
  const items = proposals.map((p) => ({ label: p.candidate.shown, description: [`to ${p.unit}`, p.why, stUnitDescribe(p.candidate)].filter(Boolean).join(' · '), proposal: p }));
  const picked = await _api.window.showQuickPick(items, { placeholder: `Tick what belongs to its unit in ${st.subject.name}`, canPickMany: true, matchOnDescription: true, confirmLabel: 'Attach Selected' });
  if (!Array.isArray(picked) || !picked.length) return false;
  const byUnit = new Map();
  for (const p of picked) {
    const u = units.find((x) => x.name === p.proposal.unit);
    if (!u) continue;
    if (!byUnit.has(u.rowId)) byUnit.set(u.rowId, []);
    byUnit.get(u.rowId).push(p.proposal.candidate.item);
  }
  for (const [rowId, list] of byUnit) await stUnitAttach(subjectId, rowId, list);
  return true;
}

async function renderUnit(host, route, ctx) {
  const subjectId = Number(route.subjectId) || 0;
  const rowId = String(route.rowId || '');
  const instanceId = stUnitInstanceId(subjectId, rowId);
  const ui = _api.ui;
  const page = ui.createBlock(host, 'div', { className: 'st-unit', attrs: { 'data-instance': instanceId } });
  const inner = ui.createBlock(page, 'div', { className: 'st-unit__in' });
  const now = () => {
    const s = stSubjectsShown().find((x) => x.id === subjectId) || null;
    return { s, u: s ? s.units.find((x) => x.rowId === rowId) || null : null };
  };
  const first = now();
  if (!first.s || !first.u) {
    // A tab that came back with the app is drawn before Study has read its subjects: it waits for them, and says so
    // once they are read and the unit is not among them (a tab of a unit that is gone, after a restart too).
    let said = false;
    const say = async () => {
      const kept = await db.get('SELECT id FROM st_subjects WHERE id = ?', [subjectId]).catch(() => null);
      const st = _stSubjects.get(subjectId);
      if (said || ctx.disposed() || (kept && !(st && st.synced && !now().u))) return;
      said = true;
      ui.createEmptyState(inner, { icon: 'graduation-cap', headline: kept ? 'This unit is no longer in Units.' : 'This subject is no longer in Study.', hint: 'Its pages and files are where they were.', action: { label: 'Close', command: ST_CLOSE_TAB } });
    };
    ctx.add(onDataChanged(() => { const n = now(); if (n.s && n.u) ctx.rerender(); else if (!said) void say(); }));
    await say();
    return;
  }
  const subject = first.s.subject;
  let unitName = first.u.name;

  const header = ui.createPageHeader(inner, {
    title: `${subject.name} · ${unitName}`,
    primary: { id: 'study.unit.study', label: 'Study…', icon: 'px-study', title: `Study ${unitName}`, command: 'study.studySubject', args: [subjectId, rowId] },
    // The chat opened from here is the unit's: the time in it counts for the unit as Discussion (32-work.js).
    secondary: [{ id: 'study.unit.discuss', label: 'Discuss in Chat', icon: 'messages-square', title: `Opens the chat with a prompt about ${unitName} for you to edit and send. Time in that chat counts for ${unitName}.`, command: 'study.discussUnit', args: [subjectId, rowId] }],
    more: [
      { label: 'Open Progress', icon: 'chart-column', onSelect: () => void stOpenProgress(subjectId) },
      { label: 'Open Units', icon: 'database', onSelect: () => void stOpenSubjectDatabase(subject.unitsDb) },
    ],
  });
  const title = header.querySelector('.px-page-header__title');
  const body = ui.createBlock(inner, 'div', { className: 'st-unit__body' });
  let seq = 0;
  /** A group: its heading with its count, its actions, then what it holds. */
  const group = (into, name) => {
    const sec = ui.createBlock(into, 'section', { className: 'st-unit__sec' });
    const hd = ui.createBlock(sec, 'div', { className: 'st-unit__hd' });
    const h = ui.createBlock(hd, 'div', { className: 'st-unit__name', text: name, attrs: { role: 'heading', 'aria-level': '2' } });
    h.id = `st-unit-${instanceId}-${++seq}`;
    sec.setAttribute('aria-labelledby', h.id);
    h.appendChild(document.createTextNode(' '));
    const n = ui.createBlock(h, 'span', { className: 'st-unit__n' });
    const acts = ui.createBlock(hd, 'div', { className: 'st-unit__acts' });
    const box = ui.createBlock(sec, 'div', { className: 'st-unit__box' });
    return { sec, h, n, acts, box, count: (k) => { n.textContent = String(k); } };
  };

  // The two groups every unit has: drawn once, so their buttons stay what they are while the lists under them change.
  const notes = group(body, 'Notes and files');
  ui.createButton(notes.acts, { id: 'study.unit.add', label: 'Add Notes or Files…', icon: 'plus', kind: 'ghost', size: 'sm', command: 'study.addNotesOrFiles', args: [subjectId, rowId] });
  const questions = group(body, 'Questions');
  ui.createButton(questions.acts, { id: 'study.unit.studyQuestions', label: 'Study Questions…', icon: 'px-study', kind: 'ghost', size: 'sm', command: 'study.studySubject', args: [subjectId, rowId] });
  ui.createButton(questions.acts, { id: 'study.unit.openQuestions', label: 'Open Questions', icon: 'database', kind: 'ghost', size: 'sm', command: 'canvas.openPage', args: [subject.questionsDb] });
  const tools = ui.createBlock(body, 'div', { className: 'st-unit__tools' });

  let bars = [];
  let drawn = '';
  const dropBars = () => { for (const b of bars) b.dispose(); bars = []; };
  /** A kind's bar and its counts in its own words. */
  const counted = (box, owner, kind, counts, words, act, action) => {
    const line = ui.createBlock(box, 'div', { className: 'st-unit__bar' });
    bars.push(ui.createStackedBar(line, { label: stProgressBarName(owner, kind, counts, words), parts: stProgressParts(owner, kind, counts, words, { idBase: `study.unit.${slug(kind)}`, act, action }) }));
    ui.createBlock(box, 'div', { className: 'st-unit__words', text: stUnitCountsLine(counts, words), attrs: { 'aria-hidden': 'true' } });
  };
  const slug = (v) => (typeof ui.sceneSlug === 'function' ? ui.sceneSlug(String(v)) : String(v).toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const focusKey = (n) => (n ? n.getAttribute('data-px-id') || n.getAttribute('aria-label') || '' : '');

  async function paint() {
    if (ctx.disposed()) return;
    const n = now();
    if (!n.s || !n.u) { ctx.rerender(); return; }
    unitName = n.u.name;
    const { st, row } = stUnitRowOf(subjectId, rowId);
    const cell = stUnitCell(row);
    const progress = stProgressOfSubject(subjectId);
    const prow = progress ? progress.rows.find((r) => r.rowId === rowId) : null;
    const pages = stUnitPagesNow();
    const shown = await stUnitShown(cell, pages);
    if (ctx.disposed()) return;
    const key = JSON.stringify([unitName, n.s.problem, shown.map((i) => [i.key, i.title, i.where, i.missing]), prow ? prow.kinds.map((k) => [k.id, k.kind, k.counts, k.words, k.canOpen, k.groups]) : null]);
    if (key === drawn) return;
    drawn = key;
    const focused = body.contains(document.activeElement) ? focusKey(document.activeElement) : '';
    const scroll = page.scrollTop;
    const label = `${subject.name} · ${unitName}`;
    if (title && title.textContent !== label) title.textContent = label;
    dropBars();

    // Notes and files.
    notes.count(shown.length);
    notes.box.replaceChildren();
    if (!shown.length) ui.createBlock(notes.box, 'div', { className: 'st-unit__none', text: 'Nothing attached yet. Add the pages and files that are your notes for this unit.' });
    else {
      const list = ui.createBlock(notes.box, 'div', { className: 'st-unit__list', attrs: { role: 'list' } });
      for (const it of shown) {
        const line = ui.createBlock(list, 'div', { className: `st-unit__item${it.missing ? ' st-unit__item--gone' : ''}`, attrs: { role: 'listitem' } });
        const icon = it.missing ? 'file-question' : ST_UNIT_ICONS[it.kind] || 'file';
        const open = ui.createButton(line, { id: null, label: it.title, icon, kind: 'ghost', size: 'sm', command: 'study.openUnitItem', args: [subjectId, rowId, it.key] });
        open.classList.add('st-unit__open');
        const where = it.missing ? (it.kind === 'page' ? 'Missing: in the Trash or deleted' : 'Missing: moved or deleted') : it.where;
        open.setAttribute('aria-label', `Open ${it.title}`);
        if (where) {
          // Where it lives, or that it is missing, is the button's description: the name stays "Open <title>".
          const whereId = `st-unit-where-${++_stUnitWhereSeq}`;
          ui.createBlock(open, 'span', { className: `st-unit__where${it.missing ? ' st-unit__where--gone' : ''}`, text: where, attrs: { id: whereId } });
          open.setAttribute('aria-describedby', whereId);
        }
        const rm = ui.createIconButton(line, { id: null, icon: 'x', title: `Remove ${it.title} from ${unitName}`, size: 'sm', command: 'study.removeUnitItem', args: [subjectId, rowId, it.key] });
        rm.classList.add('st-unit__rm');
      }
    }

    // Questions, in his words.
    const own = prow ? prow.kinds.find((k) => k.id === ST_PROGRESS_QUESTIONS) : null;
    const qCounts = own ? own.counts : stProgressZero();
    questions.count(qCounts[0] + qCounts[1] + qCounts[2] + qCounts[3]);
    questions.box.replaceChildren();
    if (!own) ui.createBlock(questions.box, 'div', { className: 'st-unit__none', text: 'No questions in this unit yet. Add them to its Questions database, with this unit as their Unit.' });
    else counted(questions.box, unitName, 'Questions', qCounts, ST_PROGRESS_WORDS, (state) => ({ command: 'study.studySubject', args: [subjectId, unitName, state] }), 'Study these');

    // One group per tool that reports progress for this unit, in its own words.
    tools.replaceChildren();
    for (const k of prow ? prow.kinds.filter((x) => x.id !== ST_PROGRESS_QUESTIONS) : []) {
      const g = group(tools, k.kind);
      g.count(k.counts[0] + k.counts[1] + k.counts[2] + k.counts[3]);
      const act = k.canOpen ? (state) => ({ command: 'study.openProgress', args: [subjectId, { provider: k.id, groups: k.groups.map((x) => x.group), state }] }) : null;
      counted(g.box, unitName, k.kind, k.counts, k.words, act, 'Open these');
    }

    page.scrollTop = scroll;
    if (focused) {
      const again = Array.from(body.querySelectorAll('button, [tabindex]')).find((x) => focusKey(x) === focused);
      if (again) again.focus();
    }
    // A page renamed since it was attached: its entry in Material is named as it is now, so the table says the same.
    if (pages && st && row) {
      const next = stUnitRetitled(cell, (id) => (pages.get(id) ? pages.get(id).title : undefined), stUnitRoot());
      if (next) void stUnitWrite(st, rowId, next).catch(() => { /* the tab shows the title all the same */ });
    }
  }

  let timer = 0;
  let painting = Promise.resolve();
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { painting = painting.then(paint, paint); }, 30); };
  ctx.add(onDataChanged(later));
  ctx.add(bus.on('progress', later));
  ctx.add(bus.on('unit', later));
  ctx.add({ dispose: () => { clearTimeout(timer); dropBars(); } });
  // Shown again (its tab brought forward): what is on disk and in the canvas is looked at afresh.
  if (typeof IntersectionObserver === 'function') {
    let wasShown = true;
    const seen = new IntersectionObserver((entries) => {
      const on = entries.some((e) => e.isIntersecting);
      if (on && !wasShown) { stUnitFilesForget(); later(); }
      wasShown = on;
    });
    seen.observe(page);
    ctx.add({ dispose: () => seen.disconnect() });
  }
  stProgressWant();
  painting = paint();
  await painting;
  stUnitTakeFocus(instanceId, page);
  // The pages' titles and places, read once, then the list again.
  void stUnitPages().then(() => { if (!ctx.disposed()) later(); });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 68: THE PLACES' OWN PAGES — a subject, Weak Spots, Marked
// ═══════════════════════════════════════════════════════════════════════════════
//
// Three places that had no screen before (68-places.js). A subject: its
// header (Study…, its actions), its plan and Progress, then its units, each a
// link to the unit's place. Weak Spots and Marked: what they hold, listed,
// with Start Session at the header (the commands Study Weak Spots and Study
// Marked Questions, as before). They draw in the lists' quiet style of a
// unit's page (40-css.js), and draw again only when what they show changed.

/** A page of a place: the frame, its inner column, and the body under the header. */
function stPlacePage(host, className) {
  const ui = _api.ui;
  const page = ui.createBlock(host, 'div', { className: `st-place ${className}` });
  const inner = ui.createBlock(page, 'div', { className: 'st-place__in' });
  return { page, inner };
}

/** A group: its heading with its count, then a list; as a unit's page draws its groups. */
function stPlaceGroup(into, name, count) {
  const ui = _api.ui;
  const sec = ui.createBlock(into, 'section', { className: 'st-unit__sec' });
  const hd = ui.createBlock(sec, 'div', { className: 'st-unit__hd' });
  const h = ui.createBlock(hd, 'div', { className: 'st-unit__name', text: name, attrs: { role: 'heading', 'aria-level': '2' } });
  h.id = `st-place-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  sec.setAttribute('aria-labelledby', h.id);
  if (count != null) { h.appendChild(document.createTextNode(' ')); ui.createBlock(h, 'span', { className: 'st-unit__n', text: String(count) }); }
  const acts = ui.createBlock(hd, 'div', { className: 'st-unit__acts' });
  return { sec, acts, list: () => ui.createBlock(sec, 'div', { className: 'st-unit__list', attrs: { role: 'list' } }) };
}

/** One line of a list: its text and, faint after it, where it is from. */
function stPlaceLine(list, text, where) {
  const ui = _api.ui;
  const line = ui.createBlock(list, 'div', { className: 'st-unit__item st-place__line', attrs: { role: 'listitem' } });
  ui.createBlock(line, 'span', { className: 'st-place__text', text });
  if (where) ui.createBlock(line, 'span', { className: 'st-unit__where', text: where });
  return line;
}

/** Draw the page again when what it shows changed: `read()` gives what it shows, `draw(data)` draws it. */
async function stPlaceRedrawn(ctx, read, draw) {
  let drawn = '';
  const paint = async () => {
    const data = await read();
    if (ctx.disposed()) return;
    const key = JSON.stringify(data);
    if (key === drawn) return;
    drawn = key;
    draw(data);
  };
  ctx.add(onDataChanged(() => void paint().catch(() => {})));
  await paint();
}

/** A subject whose page came back with the app before Study read its subjects waits for it, and says so when it is gone. */
async function stPlaceWaitForSubject(inner, subjectId, ctx) {
  ctx.add(onDataChanged(() => { if (stPlaceSubject(subjectId)) ctx.rerender(); }));
  const kept = await db.get('SELECT id FROM st_subjects WHERE id = ?', [subjectId]).catch(() => null);
  if (!kept && !ctx.disposed()) _api.ui.createEmptyState(inner, { icon: 'graduation-cap', headline: 'This subject is no longer in Study.', hint: 'It was removed. Its page and its databases are where they were.', action: { label: 'Close', command: ST_CLOSE_TAB } });
}

// ── A subject ──────────────────────────────────────────────────────────────

async function renderSubject(host, route, ctx) {
  const ui = _api.ui;
  const subjectId = Number(route.subjectId) || 0;
  const { inner } = stPlacePage(host, 'st-subj');
  if (!stPlaceSubject(subjectId)) { await stPlaceWaitForSubject(inner, subjectId, ctx); return; }
  const head = ui.createBlock(inner, 'div', { className: 'st-place__head' });
  const body = ui.createBlock(inner, 'div', { className: 'st-unit__body' });
  await stPlaceRedrawn(ctx, async () => {
    const s = stPlaceSubject(subjectId);
    const { shown } = s ? stPlansOfSubject(s.id) : { shown: null };
    return s ? {
      name: s.name, answered: s.answered, total: s.total, problem: s.problem, ready: s.ready, folded: s.folded, plans: stPlansOfSubject(s.id).all.length,
      plan: shown ? { id: shown.plan.id, name: String(shown.plan.name), exam: (shown.rules && shown.rules.exam) || '' } : null,
      units: s.units.map((u) => [u.rowId, u.name, u.answered, u.total]),
    } : null;
  }, (d) => {
    if (!d) { ctx.rerender(); return; }
    const s = stPlaceSubject(subjectId);
    const focused = inner.contains(document.activeElement) ? document.activeElement.getAttribute('data-px-id') : '';
    const left = d.plan && d.plan.exam ? stPlanDaysBetween(stPlanToday(), d.plan.exam) : null;
    const sub = [d.problem || (d.ready ? `${d.answered} of ${d.total} questions answered` : ''), d.plan && d.plan.exam ? `exam ${stPlanDateWords(d.plan.exam, { year: true, long: true })}` : ''].filter(Boolean).join(' · ');
    // The header is drawn again with what changed (its subtitle, its menu: Open Plan, Show or Hide Units); the keys stay on its title.
    const onTitle = !!document.activeElement && document.activeElement.classList.contains('px-page-header__title') && head.contains(document.activeElement);
    head.replaceChildren();
    ui.createPageHeader(head, {
      title: d.name,
      ...(sub ? { subtitle: sub } : {}),
      primary: { id: 'study.subject.study', label: 'Study…', icon: 'px-study', title: `Study ${d.name}`, command: 'study.studySubject', args: [subjectId] },
      more: stSubjectMenuItems(s),
    });
    const title = head.querySelector('.px-page-header__title');
    if (onTitle && title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
    body.replaceChildren();

    // Its plan and its Progress: the two places inside it besides its units.
    const about = stPlaceGroup(body, 'Plan and progress', null);
    const list = about.list();
    if (d.plan) {
      const words = left === null ? '' : left === 0 ? 'exam today' : `${left} ${left === 1 ? 'day' : 'days'} left`;
      const line = ui.createBlock(list, 'div', { className: 'st-unit__item', attrs: { role: 'listitem' } });
      const btn = ui.createButton(line, { id: 'study.subject.plan', label: d.plan.name, icon: 'calendar', kind: 'ghost', size: 'sm', title: `Open the plan ${d.plan.name}${words ? `: ${words}` : ''}.`, command: 'study.openPlan', args: [{ planId: d.plan.id }] });
      btn.classList.add('st-unit__open');
      stPlaceLink(btn, { view: 'plan', planId: d.plan.id });
      if (words) ui.createBlock(line, 'span', { className: 'st-unit__where', text: words });
    } else if (stSubjectDoor()) {
      ui.createButton(about.acts, { id: 'study.subject.newPlan', label: 'New Plan…', icon: 'calendar-plus', kind: 'ghost', size: 'sm', title: `A plan for ${d.name}: its exam, its week and its phases.`, command: 'study.newPlan', args: [subjectId] });
    }
    if (!d.problem && d.ready) {
      const line = ui.createBlock(list, 'div', { className: 'st-unit__item', attrs: { role: 'listitem' } });
      const btn = ui.createButton(line, { id: 'study.subject.progress', label: 'Progress', icon: 'bar-chart-3', kind: 'ghost', size: 'sm', title: `What you know of ${d.name}, unit by unit.`, command: 'study.openProgress', args: [subjectId] });
      btn.classList.add('st-unit__open');
      stPlaceLink(btn, { view: 'progress', subjectId });
    }

    // Its units, each a place inside it.
    const units = stPlaceGroup(body, 'Units', d.units.length);
    ui.createButton(units.acts, { id: 'study.subject.openUnits', label: 'Open Units', icon: 'database', kind: 'ghost', size: 'sm', command: 'canvas.openPage', args: [s.subject.unitsDb] });
    if (!d.units.length) ui.createBlock(units.sec, 'div', { className: 'st-unit__none', text: 'No units yet. Add them in Open Units.' });
    else {
      const ul = units.list();
      for (const [rowId, name, answered, total] of d.units) {
        const line = ui.createBlock(ul, 'div', { className: 'st-unit__item', attrs: { role: 'listitem' } });
        const btn = ui.createButton(line, { id: `study.subject.unit.${rowId}`, label: name, icon: total > 0 && answered >= total ? 'circle-check' : answered > 0 ? 'circle-dot' : 'circle', kind: 'ghost', size: 'sm', title: `Open ${name}: ${answered} of ${total} questions answered.`, command: 'study.openUnit', args: [subjectId, rowId] });
        btn.classList.add('st-unit__open');
        stPlaceLink(btn, { view: 'unit', subjectId, rowId });
        ui.createBlock(line, 'span', { className: 'st-unit__where', text: `${answered} of ${total}` });
      }
    }
    if (focused) { const again = Array.from(inner.querySelectorAll('[data-px-id]')).find((n) => n.getAttribute('data-px-id') === focused); if (again) again.focus(); }
  });
}

// ── Weak Spots ─────────────────────────────────────────────────────────────

async function renderWeakSpots(host, route, ctx) {
  const ui = _api.ui;
  const { inner } = stPlacePage(host, 'st-weak');
  const head = ui.createBlock(inner, 'div', { className: 'st-place__head' });
  const body = ui.createBlock(inner, 'div', { className: 'st-unit__body' });
  await stPlaceRedrawn(ctx, async () => {
    const materials = (await stListMaterials()) || [];
    const concepts = materials.length ? (await stScopeConcepts({ kind: 'weak', materialIds: materials.map((m) => m.id), label: 'All materials' })) || [] : [];
    const labels = new Map(materials.map((m) => [Number(m.id), String(m.label || '')]));
    return {
      none: concepts.length ? '' : materials.length ? await stNoWeakSpotsText() : 'Add a material first: the concepts you miss in it show up here.',
      rows: concepts.map((c) => [c.title, labels.get(Number(c.materialId)) || '', c.state, Number(c.misses) || 0, Number(c.answers) || 0]),
    };
  }, (d) => {
    head.replaceChildren();
    const n = d.rows.length;
    ui.createPageHeader(head, {
      title: 'Weak Spots',
      subtitle: n ? `${n} ${n === 1 ? 'concept' : 'concepts'} weak or stale, across every material` : 'The concepts you miss, across every material',
      ...(n ? { primary: { id: 'study.weak.start', label: 'Start Session', icon: 'play', title: 'Study Weak Spots: one session over these concepts.', command: 'study.weakSpots', args: [{ start: true }] } } : {}),
    });
    body.replaceChildren();
    if (!n) { ui.createEmptyState(body, { icon: 'target', headline: 'No weak spots.', hint: d.none }); return; }
    const group = stPlaceGroup(body, 'Concepts', n);
    const list = group.list();
    for (const [title, material, state, misses, answers] of d.rows) {
      stPlaceLine(list, title, [material, state === 'stale' ? 'not answered lately' : `missed ${misses} of ${answers}`].filter(Boolean).join(' · '));
    }
  });
}

// ── Marked ─────────────────────────────────────────────────────────────────

async function renderMarked(host, route, ctx) {
  const ui = _api.ui;
  const { inner } = stPlacePage(host, 'st-marked');
  const head = ui.createBlock(inner, 'div', { className: 'st-place__head' });
  const body = ui.createBlock(inner, 'div', { className: 'st-unit__body' });
  await stPlaceRedrawn(ctx, async () => {
    const marked = (await stListMarkedQuestions()) || [];
    const materials = (await stListMaterials()) || [];
    const labels = new Map(materials.map((m) => [Number(m.id), String(m.label || '')]));
    return marked.map((q) => [stTruncate(String(q.stem || '').replace(/\s+/g, ' ').trim(), 160), labels.get(Number(q.materialId)) || q.originLabel || '', Number(q.sourcePage) || 0]);
  }, (rows) => {
    head.replaceChildren();
    const n = rows.length;
    ui.createPageHeader(head, {
      title: 'Marked',
      subtitle: n ? `${n} ${n === 1 ? 'question' : 'questions'} marked to come back to` : 'The questions you mark to come back to',
      ...(n ? { primary: { id: 'study.marked.start', label: 'Start Session', icon: 'play', title: 'Study Marked Questions: one session over exactly these.', command: 'study.studyMarked', args: [{ start: true }] } } : {}),
    });
    body.replaceChildren();
    if (!n) { ui.createEmptyState(body, { icon: 'bookmark', headline: 'Nothing is marked yet.', hint: 'Mark a question on its card to come back to it.' }); return; }
    const group = stPlaceGroup(body, 'Questions', n);
    const list = group.list();
    for (const [stem, from, page] of rows) stPlaceLine(list, stem, [from, page ? `p. ${page}` : ''].filter(Boolean).join(' · '));
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 68: PLACES — Study's screens in ONE tab (the core's api.places)
// ═══════════════════════════════════════════════════════════════════════════════
//
// A place is a screen of Study: Home, a subject, its Progress, its Plan, a
// unit (a place inside its subject), Weak Spots, Marked. They share ONE tab,
// named for the place with Study's icon; the core keeps the tab, the trail in
// the bar under the tabs (`Study › Exam 7 › Mack`), the address
// (parallx://place/study/unit?subject=3&unit=r7), Back and Forward, and where
// the keys land (the page header's title). A thing keeps a tab of its own: a
// session (its making, its questions, results and review stay inside it) and
// a chapter read in Learn. The sheets (New Session, New Subject, New Plan) are
// dialogs, each in a tab of its own that closes when it is done, as before.
//
// Each place is drawn by the pane that drew its tab before (createEditorPane,
// given the place's route), so a place and a tab an older build saved draw
// alike; that build's tabs (editor type 'study', 'home', 'progress-3',
// 'unit-3-r7', 'plan-2') come back as the place in the one tab (formerTabs).

const ST_PLACES_ID = 'study';
/** The editor type of the one place tab; the things keep 'study'. */
const ST_PLACE_TYPE = 'study-place';

/** Study's places; the first is where the tool opens. */
const ST_PLACES = [
  { id: 'home', title: 'Home' },
  { id: 'subject', title: 'Subject' },
  { id: 'progress', title: 'Progress' },
  { id: 'plan', title: 'Plan' },
  { id: 'unit', title: 'Unit' },
  { id: 'weak', title: 'Weak Spots' },
  { id: 'marked', title: 'Marked' },
];

/** The places are registered (Study runs on a host with the places point). */
let _stPlacesOn = false;

function stPlacesOn() {
  return _stPlacesOn && !!(_api && _api.places && typeof _api.places.open === 'function');
}

const ST_PLACE_NUM = /^\d+$/;
const stPlaceId = (v) => String(Number(v) || 0);

/** The place a route is ({ place, params }), or null for a thing or a sheet. */
function stPlaceOfRoute(route) {
  if (!route) return null;
  switch (route.view) {
    case 'home': return { place: 'home' };
    case 'weak': return { place: 'weak' };
    case 'marked': return { place: 'marked' };
    case 'subject': return { place: 'subject', params: { subject: stPlaceId(route.subjectId) } };
    case 'progress': return { place: 'progress', params: { subject: stPlaceId(route.subjectId) } };
    case 'plan': return { place: 'plan', params: { plan: stPlaceId(route.planId) } };
    case 'unit': return { place: 'unit', params: { subject: stPlaceId(route.subjectId), unit: String(route.rowId || '') } };
    default: return null;
  }
}

/** The route the pane draws a place by (Home for an address it cannot read). */
function stRouteOfPlace(location) {
  const p = (location && location.params) || {};
  const num = (v) => (ST_PLACE_NUM.test(String(v || '')) ? Number(v) : 0);
  switch (location && location.place) {
    case 'weak': return { view: 'weak' };
    case 'marked': return { view: 'marked' };
    case 'subject': return num(p.subject) ? { view: 'subject', subjectId: num(p.subject) } : { view: 'home' };
    case 'progress': return num(p.subject) ? { view: 'progress', subjectId: num(p.subject) } : { view: 'home' };
    case 'plan': return num(p.plan) ? { view: 'plan', planId: num(p.plan) } : { view: 'home' };
    case 'unit': return num(p.subject) && p.unit ? { view: 'unit', subjectId: num(p.subject), rowId: String(p.unit) } : { view: 'home' };
    default: return { view: 'home' };
  }
}

/** The place an older build's tab named ('home', 'progress-3', 'unit-3-r7', 'plan-2'), or undefined for a thing or a sheet. */
function stPlaceOfInstance(instanceId) {
  const id = String(instanceId || '');
  if (!/^(home|progress-\d+|unit-\d+-.+|plan-\d+)$/.test(id)) return undefined;
  return stPlaceOfRoute(stRouteFromInstanceId(id)) || undefined;
}

// ── Names ──────────────────────────────────────────────────────────────────
// Read from what Study holds (its subjects and plans): titleOf is asked synchronously.

const stPlaceSubject = (id) => stSubjectsShown().find((s) => s.id === Number(id)) || null;
const stPlacePlan = (id) => { const st = _stPlans.get(Number(id)); return st ? st.plan : null; };

function stPlaceTitle(location) {
  const p = (location && location.params) || {};
  switch (location && location.place) {
    case 'subject': { const s = stPlaceSubject(p.subject); return s ? s.name : 'Subject'; }
    case 'unit': {
      const s = stPlaceSubject(p.subject);
      const u = s ? s.units.find((x) => x.rowId === String(p.unit)) : null;
      return u ? u.name : 'Unit';
    }
    case 'plan': { const plan = stPlacePlan(p.plan); return plan ? String(plan.name) : 'Plan'; }
    default: return (ST_PLACES.find((x) => x.id === (location && location.place)) || ST_PLACES[0]).title;
  }
}

/** The trail after Study: the subject, then the place inside it (Progress, its plan, a unit). */
function stPlaceTrail(location) {
  const p = (location && location.params) || {};
  const here = { label: stPlaceTitle(location), location };
  const subjectStep = (id) => {
    const s = stPlaceSubject(id);
    return { label: s ? s.name : 'Subject', location: { place: 'subject', params: { subject: stPlaceId(id) } } };
  };
  switch (location && location.place) {
    case 'progress': case 'unit': return [subjectStep(p.subject), here];
    case 'plan': {
      const plan = stPlacePlan(p.plan);
      return plan && Number(plan.subjectId) ? [subjectStep(plan.subjectId), here] : [here];
    }
    default: return [here];
  }
}

/** What the tab and the trail of a location say, to see when a name read later changed them. */
const stPlaceWords = (location) => JSON.stringify([stPlaceTitle(location), stPlaceTrail(location).map((s) => s.label)]);

// ── Going there ────────────────────────────────────────────────────────────

/** A place's address, for a link or a row (Ctrl+click, its menu). */
function stPlaceAddress(route) {
  const location = stPlaceOfRoute(route);
  return location && stPlacesOn() ? _api.places.addressOf(ST_PLACES_ID, location) : '';
}

/** Go to a place's route, in Study's one tab (with `newTab`, a tab of its own). */
function stOpenPlace(route, options) {
  const location = stPlaceOfRoute(route);
  if (!location || !stPlacesOn()) return Promise.resolve(false);
  return _api.places.open({ tool: ST_PLACES_ID, place: location.place, ...(location.params ? { params: location.params } : {}) }, options && options.newTab ? { newTab: true } : undefined);
}

/**
 * A column row or a link that goes to a place: Ctrl+click (Cmd+click) opens
 * it in a tab of its own. With `menu`, the row's context menu offers Open and
 * Open in Its Own Tab (the kit's place link); a row with a menu of its own
 * keeps it, and the menu adds Open in Its Own Tab (stPlaceMenuItem).
 */
function stPlaceLink(element, route, { menu = true } = {}) {
  const address = stPlaceAddress(route);
  if (!element || !address) return;
  element.dataset.stPlace = JSON.stringify(stPlaceOfRoute(route));
  if (typeof _api.ui.bindPlaceLink === 'function') _api.ui.bindPlaceLink(element, address, { menu });
}

/** Open in Its Own Tab, for a row's own menu (a subject's, a unit's). */
function stPlaceMenuItem(route) {
  return stPlacesOn() ? [{ label: 'Open in Its Own Tab', icon: 'external-link', onSelect: () => void stOpenPlace(route, { newTab: true }) }] : [];
}

/**
 * The one mark for where he is, on the column's rows: a session's own tab in
 * front marks its row; else the place of Study's tab marks its row.
 */
function stMarkColumn(root) {
  if (!root || !_api || typeof _api.ui.markCurrent !== 'function') return;
  let active = '';
  try { const a = (_api.editors.openEditors || []).find((e) => e.isActive); active = a ? String(a.id || '') : ''; } catch { active = ''; }
  const session = /:study:session-(\d+)$/.exec(active);
  const here = !session && stPlacesOn() ? _api.places.current(ST_PLACES_ID) : undefined;
  const key = here ? JSON.stringify(stPlaceOfRoute(stRouteOfPlace(here))) : '';
  for (const row of root.querySelectorAll('[data-st-place]')) _api.ui.markCurrent(row, !!key && row.dataset.stPlace === key);
  for (const row of root.querySelectorAll('[data-session-id]')) _api.ui.markCurrent(row, !!session && row.dataset.sessionId === session[1]);
}

/** Keep the column's mark where he is: on a move, and when another tab comes to the front. */
function stFollowMarks(root) {
  const subs = [];
  if (stPlacesOn()) subs.push(_api.places.onDidMove((e) => { if (e.tool === ST_PLACES_ID) stMarkColumn(root); }));
  if (_api.editors && typeof _api.editors.onDidChangeOpenEditors === 'function') subs.push(_api.editors.onDidChangeOpenEditors(() => stMarkColumn(root)));
  return { dispose: () => { for (const s of subs) { try { s.dispose(); } catch { /* gone */ } } } };
}

// ── The view ───────────────────────────────────────────────────────────────

/** Resolves once the page's kit title is drawn (a page drawn after its data loads), or after a while regardless. */
function stPlaceTitleDrawn(container, isStillWanted) {
  const has = () => !!container.querySelector('.px-page-header__title');
  if (has()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { observer.disconnect(); clearTimeout(timer); resolve(); };
    const observer = new MutationObserver(() => { if (has() || !isStillWanted()) done(); });
    observer.observe(container, { childList: true, subtree: true });
    const timer = setTimeout(done, 4000);
  });
}

class StudyPlaceView {
  constructor(container, host) {
    this._container = container;
    this._host = host;
    this._pane = null;
    this._shown = '';
    this._location = null;
    this._words = '';
    this._seq = 0;
    // A name read after the tab was drawn (Study reads its subjects and plans at start) renames the tab and the trail.
    this._offData = onDataChanged(() => {
      const at = this._location;
      if (!at || stPlaceWords(at) === this._words) return;
      this._words = stPlaceWords(at);
      this._host.replace(at);
    });
  }

  async show(location) {
    const seq = ++this._seq;
    const route = stRouteOfPlace(location);
    const key = JSON.stringify(route);
    this._location = location;
    this._words = stPlaceWords(location);
    if (key !== this._shown || !this._pane) {
      this._close();
      this._shown = key;
      this._pane = createEditorPane(this._container, { instanceId: stRouteInstanceId(route), route });
    }
    await stPlaceTitleDrawn(this._container, () => seq === this._seq);
  }

  _close() {
    const pane = this._pane;
    this._pane = null;
    if (pane) { try { pane.dispose(); } catch (err) { console.warn('[Study] a place failed to close:', err); } }
    this._container.replaceChildren();
  }

  dispose() {
    this._seq++;
    stOff(this._offData);
    this._close();
  }
}

/** Register Study's places with the core. */
function registerPlaces(context) {
  if (!_api.places || typeof _api.places.register !== 'function') return;
  context.subscriptions.push(_api.places.register({
    id: ST_PLACES_ID,
    title: 'Study',
    icon: 'px-study',
    editorType: ST_PLACE_TYPE,
    places: ST_PLACES,
    // The older build opened a tab per screen, all of them 'study'; a session's and a sheet's stay theirs.
    formerTabs: { editorType: 'study', placeOf: (instanceId) => stPlaceOfInstance(instanceId) },
    titleOf: (location) => stPlaceTitle(location),
    trailOf: (location) => stPlaceTrail(location),
    createView: (container, host) => new StudyPlaceView(container, host),
  }));
  _stPlacesOn = true;
  context.subscriptions.push({ dispose: () => { _stPlacesOn = false; } });
}

// ── The screens each view draws ────────────────────────────────────────────

/** The drawing of a route's view (the pane's render), or null for none. */
function stViewRenderer(view) {
  const views = {
    home: renderHome, setup: renderSetup, newSubject: renderNewSubject, progress: renderProgress, unit: renderUnit,
    newPlan: renderNewPlan, plan: renderPlan, generating: renderGenerating, session: renderSession, results: renderResults,
    review: renderReview, learn: renderLearn, subject: renderSubject, weak: renderWeakSpots, marked: renderMarked,
  };
  return Object.prototype.hasOwnProperty.call(views, view) ? views[view] : null;
}

/** Open Subject…: the subject's place (it had no screen before). */
function registerPlaceCommands(context) {
  const cmds = [
    ['study.openSubject', async (subject) => { const s = await stPickSubject(subject, 'Open which subject?'); return s ? stOpenPane({ view: 'subject', subjectId: s.id }) : null; }],
  ];
  for (const [id, handler] of cmds) context.subscriptions.push(_api.commands.registerCommand(id, handler));
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 70: INTEGRATION
// Commands, the selection action, question providers, the Flashcards hand-off,
// the dashboard widget, links, chat tools, planner day loads. The patterns
// (retry over a command that returns a live registry, the widget, links and
// chat tool shapes) are copies of ext/flashcards/main.js SECTION 10 to 14,
// renamed to st, because extensions cannot import each other.
// Names from other parts (00-header, 10-model, 20-data, 30-ai, 60-pane) are
// called as the build specification promises them (docs/STUDY_BUILD_SPEC.md).
// ═══════════════════════════════════════════════════════════════════════════════

/** Materials picked in the sidebar's Select Materials mode (ids). */
let _picked = [];
/** The live question-provider registry once `questions.getRegistry` answers. */
let _questionRegistry = null;
/** `flashcards.addCards` existence, cached for ten seconds. */
let _fcCheck = null;
/** The document listener for `parallx:card-rated`, so deactivate can remove it. */
let _ratingListener = null;
/** Retry timers of the registrations that wait for another tool's command;
 *  deactivate clears them so nothing fires for a Study that is off. */
const _stRetryTimers = new Set();

/** Run `fn` after `ms` unless Study is turned off first, or turned off and
 *  on again (`token`, default the activation now): then nothing runs. */
function stRetryLater(fn, ms, token = stActivation()) {
  const timer = setTimeout(() => {
    _stRetryTimers.delete(timer);
    if (!stIsCurrent(token)) return;
    fn();
  }, ms);
  _stRetryTimers.add(timer);
  return timer;
}

/** Clear every pending retry (deactivate). */
function stClearRetryTimers() {
  for (const t of _stRetryTimers) clearTimeout(t);
  _stRetryTimers.clear();
}

const ST_FC_CHECK_TTL = 10000;
const ST_IMPORT_EXTS = ['.md', '.csv', '.tsv', '.json'];
const ST_PICK_MAX_FILES = 2000;
const ST_PICK_MAX_DEPTH = 8;

// ─── Picked materials (the sidebar reads and writes these) ──────────────────

function stPicked() {
  return _picked.slice();
}

function stSetPicked(ids) {
  const seen = new Set();
  _picked = [];
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = Number(raw);
    if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    _picked.push(id);
  }
}

// ─── Small pure helpers ─────────────────────────────────────────────────────

/** A session's scope as an object, whatever the row holds. */
function stScopeOf(session) {
  const raw = session?.scope ?? session?.scopeJson ?? session?.scope_json;
  if (raw && typeof raw === 'object') return raw;
  try { return JSON.parse(String(raw || '{}')) || {}; } catch { return {}; }
}

/** The section of a material whose page range holds `page`, else null. */
function stSectionForPage(sections, page) {
  const p = Number(page);
  if (!Number.isFinite(p) || p <= 0) return null;
  for (const s of sections || []) {
    const from = Number(s.pageFrom ?? s.page_from);
    const to = Number(s.pageTo ?? s.page_to);
    if (p >= from && p <= to) return s;
  }
  return null;
}

/** The active open editor showing a PDF or a notes file, else the only one open, else null. */
function stPdfOfOpenEditors(editors) {
  const list = Array.isArray(editors) ? editors : [];
  const isPdf = (e) => /\.(pdf|md|markdown|txt)$/i.test(String(e?.description || '')) || /\.(pdf|md|markdown|txt)$/i.test(String(e?.name || ''));
  const pdfs = list.filter(isPdf);
  const active = pdfs.find((e) => e.isActive);
  if (active) return active;
  return pdfs.length === 1 ? pdfs[0] : null;
}

/** The fsPath a PDF or notes editor descriptor carries (its description is the fsPath, or the path in the workspace). */
function stPathOfEditor(editor) {
  const d = String(editor?.description || '');
  if (/\.(pdf|md|markdown|txt)$/i.test(d)) return stPathArg(d);
  return stFsPathOf(String(editor?.name || ''));
}

/** The concept's title turned into the question on a Flashcards card. */
function stConceptQuestion(title) {
  const t = String(title || '').trim().replace(/[.:]+$/, '');
  if (!t) return 'What does the text say here?';
  if (t.endsWith('?')) return t;
  return `What does the text say about ${t}?`;
}

/** Rubric origins ranked: a report's rubric beats one read from the source, which beats one written from an answer. */
const ST_RUBRIC_RANK = { report: 3, source: 2, answer: 1 };

/** The typed question of a concept whose rubric is worth copying onto a card, else null. */
function stBestTypedQuestion(questions, conceptId) {
  let best = null;
  let bestScore = -1;
  for (const q of questions || []) {
    if (Number(q.conceptId) !== Number(conceptId) || q.hidden) continue;
    if (!ST_TYPED.has(q.format)) continue;
    const rubric = Array.isArray(q.rubric) ? q.rubric : [];
    if (rubric.length === 0) continue;
    const score = (ST_RUBRIC_RANK[q.rubricOrigin] || 0) * 100 + rubric.length;
    if (score > bestScore) { bestScore = score; best = q; }
  }
  return best;
}

/** True for a question that came from a bank (an import, a past exam, a provider). */
function stIsBankQuestion(q) {
  return !!q && (Number(q.bankId) > 0 || (!!q.origin && q.origin !== 'generated'));
}

/** A bank question's answer as card text: the right option for a choice. */
function stQuestionAnswerText(q) {
  if (q && q.format === 'mc') {
    const options = Array.isArray(q.options) ? q.options : [];
    const i = Number(q.answer);
    if (options[i] !== undefined) return String(options[i]);
  }
  return String(q?.answer ?? '');
}

/**
 * Pure: the cards Send Missed makes. One card per missed concept, grouped by
 * material so each group lands in the deck "Study: <material label>"; a
 * missed bank question is its own card (front the stem, back the answer,
 * tagged study:q:<id>) in the deck "Study: <bank name>".
 * `summary` is stSessionSummary's result ({ missed: [{ conceptId, questionId }] }).
 */
function stCardsForMissed(summary, concepts, questions, materials, banks = []) {
  const conceptById = new Map((concepts || []).map((c) => [Number(c.id), c]));
  const questionById = new Map((questions || []).map((q) => [Number(q.id), q]));
  const materialById = new Map((materials || []).map((m) => [Number(m.id), m]));
  const bankById = new Map((banks || []).map((b) => [Number(b.id), b]));
  const seen = new Set();
  const seenQuestions = new Set();
  const groups = new Map();
  for (const miss of summary?.missed || []) {
    const missedQ = questionById.get(Number(miss.questionId)) || null;
    if (stIsBankQuestion(missedQ)) {
      if (seenQuestions.has(Number(missedQ.id))) continue;
      seenQuestions.add(Number(missedQ.id));
      const bank = bankById.get(Number(missedQ.bankId)) || null;
      const label = String(bank?.name || missedQ.originLabel || 'Question bank');
      const card = {
        front: String(missedQ.stem || ''),
        back: stQuestionAnswerText(missedQ),
        tags: ['study', `study:q:${Number(missedQ.id)}`],
        sourceUri: String(missedQ.sourceUri || ''),
        sourceLabel: label,
        sourcePage: Number(missedQ.sourcePage) > 0 ? Number(missedQ.sourcePage) : 0,
        sourceExcerpt: String(missedQ.sourceQuote || ''),
        recallMode: 'conceptual',
      };
      const rubric = Array.isArray(missedQ.rubric) ? missedQ.rubric : [];
      if (rubric.length) card.rubric = rubric.map((pt) => ({ text: String(pt.text || ''), required: pt.required !== false }));
      const key = `bank:${Number(missedQ.bankId) || 0}`;
      if (!groups.has(key)) groups.set(key, { materialId: 0, bankId: Number(missedQ.bankId) || 0, deckName: `Study: ${label}`, cards: [] });
      groups.get(key).cards.push(card);
      continue;
    }
    let conceptId = Number(miss.conceptId);
    if (!Number.isFinite(conceptId) || conceptId <= 0) {
      const q = questionById.get(Number(miss.questionId));
      conceptId = Number(q?.conceptId);
    }
    const concept = conceptById.get(conceptId);
    if (!concept || seen.has(conceptId)) continue;
    seen.add(conceptId);
    const material = materialById.get(Number(concept.materialId)) || null;
    const label = String(material?.label || 'Material');
    const typed = stBestTypedQuestion(questions, conceptId);
    const missedQuestion = questionById.get(Number(miss.questionId)) || null;
    const sourceUri = String(missedQuestion?.sourceUri || material?.uri || '');
    const card = {
      front: stConceptQuestion(concept.title),
      back: String(concept.summary || concept.anchorQuote || concept.title || ''),
      tags: ['study', `study:c:${conceptId}`],
      sourceUri,
      sourceLabel: label,
      sourcePage: Number(concept.page) > 0 ? Number(concept.page) : 0,
      sourceExcerpt: String(concept.anchorQuote || ''),
      recallMode: 'conceptual',
    };
    if (typed) card.rubric = typed.rubric.map((pt) => ({ text: String(pt.text || ''), required: pt.required !== false }));
    const key = `material:${Number(concept.materialId) || 0}`;
    if (!groups.has(key)) groups.set(key, { materialId: Number(concept.materialId) || 0, deckName: `Study: ${label}`, cards: [] });
    groups.get(key).cards.push(card);
  }
  return [...groups.values()];
}

/**
 * Pure: the questions a scope can draw from (not hidden, inside the scope).
 * `concepts` are the scope's materials' concepts; `now` and `staleDays` serve
 * the weak scope only.
 */
function stQuestionsInScope(questions, concepts, scope, now, staleDays = 14) {
  const s = scope || {};
  const materialIds = new Set((s.materialIds || []).map(Number));
  const conceptById = new Map((concepts || []).map((c) => [Number(c.id), c]));
  const sectionIds = Array.isArray(s.sectionIds) && s.sectionIds.length ? new Set(s.sectionIds.map(Number)) : null;
  const bankIds = Array.isArray(s.bankIds) && s.bankIds.length ? new Set(s.bankIds.map(Number)) : null;
  const from = Number(s.pageFrom) || 0;
  const to = Number(s.pageTo) || 0;
  return (questions || []).filter((q) => {
    if (q.hidden) return false;
    if (s.kind === 'bank') return (bankIds ? bankIds.has(Number(q.bankId)) : Number(q.bankId) > 0) && ((!s.unit && !s.result) || stScopeUnitFilter(s, [q]).length > 0);
    if (materialIds.size && !materialIds.has(Number(q.materialId))) return false;
    const concept = conceptById.get(Number(q.conceptId));
    if (sectionIds && !(concept && sectionIds.has(Number(concept.sectionId)))) return false;
    if (s.kind === 'pages' && (from || to)) {
      const page = Number(q.sourcePage) || Number(concept?.page) || 0;
      if (from && page < from) return false;
      if (to && page > to) return false;
    }
    if (s.kind === 'selection') {
      const page = Number(s.selectionPage) || 0;
      if (page && Number(q.sourcePage) !== page && Number(concept?.page) !== page) return false;
    }
    if (s.kind === 'weak') {
      if (!concept) return false;
      return stConceptState(concept, now, { staleDays }) === 'weak';
    }
    return true;
  });
}

/**
 * Pure: the planner's per-day loads. A weak or stale concept is due today; a
 * clean one on the day it goes stale (lastAnsweredAt + staleDays). `dayStart`
 * maps a time to its local midnight so the caller owns the time zone.
 */
function stDayLoadsFor(concepts, { now, staleDays = 14, fromMs, toMs, dayStart }) {
  const today = dayStart(now);
  const byDay = new Map();
  for (const c of concepts || []) {
    const state = stConceptState(c, now, { staleDays });
    let day;
    if (state === 'weak' || state === 'stale') day = today;
    else if (state === 'clean') day = Math.max(today, dayStart(Number(c.lastAnsweredAt) + staleDays * DAY));
    else continue;
    if (day < fromMs || day >= toMs) continue;
    byDay.set(day, (byDay.get(day) || 0) + 1);
  }
  return [...byDay.entries()]
    .map(([dayStartMs, count]) => ({ dayStartMs, count, label: 'Study' }))
    .sort((a, b) => a.dayStartMs - b.dayStartMs);
}

/** Pure: the dashboard widget's rows from per-material coverage and the last score. */
function stWeakRowsFrom(entries, limit) {
  const rows = (entries || []).map((e) => {
    const total = Number(e.total) || 0;
    const weak = Number(e.weak) || 0;
    const covered = total ? Math.round(((total - (Number(e.unasked) || 0)) / total) * 100) : 0;
    return {
      materialId: Number(e.materialId),
      label: String(e.label || ''),
      weak,
      total,
      share: total ? weak / total : 0,
      last: e.last ? String(e.last) : '',
      covered,
    };
  });
  rows.sort((a, b) => b.weak - a.weak || b.share - a.share || a.label.localeCompare(b.label));
  return rows.slice(0, Math.max(1, Number(limit) || 5));
}

// ─── Settings for a session, from the material then the settings ────────────

function stSessionPrefs(material) {
  return {
    answerFormat: String(material?.answerFormat || cfg('answerFormat', 'mixed') || 'mixed'),
    model: String(material?.model || cfg('aiModel', '') || ''),
    numCtx: Number(material?.contextSetting || cfg('generationContext', 0) || 0),
  };
}

/** One concept by id, through the data layer's own mapper. */
async function stLoadConcept(conceptId) {
  const id = Number(conceptId);
  if (!Number.isFinite(id) || id <= 0) return null;
  const row = await db.get('SELECT material_id FROM st_concepts WHERE id = ?', [id]);
  if (!row) return null;
  const concepts = await stListConcepts({ materialIds: [Number(row.material_id)] });
  return concepts.find((c) => Number(c.id) === id) || null;
}

// ─── Workspace file picker (the PDF picker in 20-data is pdf-only) ───────────

/** Quick pick of every file under the workspace with one of `exts`; returns an fsPath or null. */
async function stPickWorkspaceFile(exts, placeholder) {
  const root = stWorkspaceRoot();
  const fs = _api?.workspace?.fs;
  if (!root || !fs?.readdir) {
    await _api.window.showWarningMessage('Open a workspace first.');
    return null;
  }
  const sep = root.includes('\\') ? '\\' : '/';
  const wanted = (exts || []).map((e) => String(e).toLowerCase());
  const found = [];
  const walk = async (dir, rel, depth) => {
    if (found.length >= ST_PICK_MAX_FILES || depth > ST_PICK_MAX_DEPTH) return;
    let entries = [];
    try { entries = await fs.readdir(stUriOf(dir)); } catch { return; }
    for (const entry of entries || []) {
      const name = String(entry?.name || '');
      if (!name || name.startsWith('.') || name === 'node_modules') continue;
      const path = dir + sep + name;
      const relPath = rel ? rel + '/' + name : name;
      if (entry.type === 2) await walk(path, relPath, depth + 1);
      else if (wanted.some((e) => name.toLowerCase().endsWith(e))) found.push({ path, relPath });
      if (found.length >= ST_PICK_MAX_FILES) return;
    }
  };
  await walk(root, '', 0);
  if (found.length === 0) {
    await _api.window.showInformationMessage(`No ${wanted.join(', ')} files in the workspace.`);
    return null;
  }
  found.sort((a, b) => a.relPath.localeCompare(b.relPath));
  const items = found.map((f) => ({ label: f.relPath.split('/').pop(), description: f.relPath, path: f.path }));
  const pick = await _api.window.showQuickPick(items, { placeholder });
  return pick?.path || null;
}

// ─── Session start ──────────────────────────────────────────────────────────

/** True when the scope holds fewer usable questions than the session size.
 *  The count is the pipeline's own (stScopeQuestionCount), so a selection
 *  whose page already has a bank still goes through the generating screen
 *  when its own concepts are short. */
async function stSessionNeedsGeneration(session) {
  const scope = stScopeOf(session);
  const size = Number(session?.size) || Number(cfg('sessionSize', 20)) || 20;
  // A bank (a subject's unit among them) is never generated into, and its
  // draw asks no model: the marking points a question lacks are made just
  // ahead of it in the session (stPrefetchAnswerRubric), so it opens at once.
  if (stFixedScope(scope)) return false;
  if (typeof stScopeQuestionCount === 'function') return (Number(await stScopeQuestionCount(scope)) || 0) < size;
  const materialIds = (scope.materialIds || []).map(Number).filter((n) => n > 0);
  const [questions, concepts] = await Promise.all([
    stListQuestions({ materialIds, includeHidden: false }),
    materialIds.length ? stListConcepts({ materialIds }) : Promise.resolve([]),
  ]);
  const ready = stQuestionsInScope(questions, concepts, scope, stNow(), Number(cfg('staleDays', 14)) || 14);
  return ready.length < size;
}

/** Create the session and open its pane: the making screen when the scope is short of questions (the session opens on
 *  the first one ready), else the first draw. With model work ahead and no model: stNoModelError, and nothing is created. */
async function stStartSession({ scope, mode, answerFormat, model, numCtx }) {
  const size = Number(cfg('sessionSize', 20)) || 20;
  const needs = await stSessionNeedsGeneration({ scope, size });
  if (needs) await stRequireModel(model, scope);
  const created = await stCreateSession({
    name: String(scope?.label || mode || 'Study'),
    scope,
    mode: String(mode || 'practice'),
    answerFormat: String(answerFormat || cfg('answerFormat', 'mixed') || 'mixed'),
    size,
    model: String(model || ''),
    numCtx: Number(numCtx) || 0,
  });
  const session = created && typeof created === 'object' ? created : await stGetSession(Number(created));
  if (!session) throw new Error('[Study] session was not created');
  const now = stNow();
  for (const id of scope?.materialIds || []) {
    try { await stTouchMaterial(Number(id), now); } catch { /* a bank scope has no material */ }
  }
  let view = 'generating';
  if (!needs) {
    // The bank is full enough. Should the pipeline write anyway, the run stops and the making screen takes over.
    const token = { cancelled: false };
    let wrote = false;
    const onProgress = () => { if (!wrote) { wrote = true; token.cancelled = true; } };
    const drawn = await stNextDraw(session, { token, onProgress });
    if (!wrote && Array.isArray(drawn) && drawn.length) view = 'session';
  }
  await stOpenPane({ view, sessionId: session.id });
  _emitDataChanged();
  return session;
}

// ─── Show Source ────────────────────────────────────────────────────────────

/** Open the question's source beside the session: the provider's own open,
 *  else the file at its page and quote. Returns the file URI opened (so the
 *  session's Esc can close it), true for a provider's open, false for none. */
async function stShowSource(question) {
  if (!question) return false;
  if (question.providerId && _questionRegistry) {
    try {
      const list = typeof _questionRegistry.list === 'function' ? _questionRegistry.list() : [];
      const provider = (await list || []).find((p) => p && p.id === question.providerId);
      if (provider && typeof provider.open === 'function') {
        // providerRef is JSON now; the provider knows the question by its `ref`.
        const ref = typeof stProviderRefOf === 'function' ? stProviderRefOf(question) : String(question.providerRef || '');
        const ok = await provider.open(ref);
        if (ok) return true;
      }
    } catch (err) {
      console.warn('[Study] provider open failed:', err);
    }
  }
  let uri = String(question.sourceUri || '');
  if (!uri && question.materialId) {
    const material = await stGetMaterial(Number(question.materialId)).catch(() => null);
    uri = String(material?.uri || '');
  }
  if (!uri) {
    await _api.window.showInformationMessage('This question has no source to show.');
    return false;
  }
  const reveal = {};
  if (Number(question.sourcePage) > 0) reveal.page = Number(question.sourcePage);
  if (question.sourceQuote) reveal.quote = String(question.sourceQuote);
  // A question from a notes file (no page, no anchor) opens at its own line.
  if (!reveal.page && !reveal.quote && question.stem && /\.(?:md|txt|csv|tsv|json)$/i.test(uri)) {
    const text = await stReadWorkspaceFile(stFsPathOf(uri)).catch(() => '');
    const line = stLineOfStem(text, question.stem);
    if (line > 0) reveal.line = line;
  }
  const target = /^[a-z][a-z0-9+.-]*:\/\//i.test(uri) ? uri : stUriOf(stFsPathOf(uri));
  try {
    // `side` opens beside the session (core seam C4); an older core ignores it.
    await _api.editors.openFileEditor(target, { reveal, side: true });
  } catch (err) {
    console.warn('[Study] open beside failed, opening in place:', err);
    await _api.editors.openFileEditor(target, { reveal });
  }
  return target;
}

/** Close the open editor showing `uri` (the source Show Source opened).
 *  Matched by its fsPath against the editor's description, name or id. */
async function stCloseSourceEditor(uri) {
  const fsPath = stFsPathOf(String(uri || ''));
  if (!fsPath || !_api?.editors) return false;
  const norm = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
  const want = norm(fsPath);
  const editors = Array.isArray(_api.editors.openEditors) ? _api.editors.openEditors : [];
  const hit = editors.find((e) => e && (norm(stFsPathOf(String(e.description || ''))) === want
    || norm(stFsPathOf(String(e.name || ''))) === want
    || norm(String(e.id || '')).includes(want)));
  if (!hit || typeof _api.editors.closeEditor !== 'function') return false;
  try { return !!(await _api.editors.closeEditor(hit.id)); } catch { return false; }
}

// ─── Flashcards hand-off ────────────────────────────────────────────────────

/** True while the `flashcards.addCards` command exists (Flashcards on). Cached ten seconds. */
async function stFlashcardsAvailable() {
  const now = stNow();
  if (_fcCheck && now - _fcCheck.at < ST_FC_CHECK_TTL) return _fcCheck.value;
  let value = false;
  try {
    const cmds = await _api.commands.getCommands();
    value = Array.isArray(cmds) && cmds.includes('flashcards.addCards');
  } catch { value = false; }
  _fcCheck = { at: now, value };
  return value;
}

/**
 * A session's items with the concepts and questions they need: the scope's
 * materials' concepts, plus the concept of any drawn question outside them (a
 * bank question), plus every question of each missed concept (the rubric on
 * a card comes from the best typed one, which the session may never have drawn).
 */
async function stSessionContext(session, onlyItems = null) {
  const scope = stScopeOf(session);
  const materialIds = (scope.materialIds || []).map(Number).filter((n) => n > 0);
  const items = Array.isArray(onlyItems) ? onlyItems : await stListSessionItems(session.id);
  const questionIds = [...new Set(items.map((it) => Number(it.questionId)))];
  const [concepts, scopedQuestions] = await Promise.all([
    materialIds.length ? stListConcepts({ materialIds }) : Promise.resolve([]),
    stListQuestions({ materialIds, includeHidden: true }),
  ]);
  const questions = scopedQuestions.slice();
  const questionById = new Map(questions.map((q) => [Number(q.id), q]));
  const missing = questionIds.filter((id) => !questionById.has(id));
  if (missing.length) {
    for (const q of await stListQuestions({ includeHidden: true })) {
      if (missing.includes(Number(q.id)) && !questionById.has(Number(q.id))) { questionById.set(Number(q.id), q); questions.push(q); }
    }
  }
  const conceptIds = new Set(concepts.map((c) => Number(c.id)));
  for (const id of questionIds) {
    const q = questionById.get(id);
    if (q && Number(q.conceptId) > 0 && !conceptIds.has(Number(q.conceptId))) {
      const c = await stLoadConcept(q.conceptId);
      if (c) { concepts.push(c); conceptIds.add(Number(c.id)); }
    }
  }
  // stSessionSummary reads conceptId off each item; the rows carry only the question id.
  const summary = stSessionSummary(items.map((it) => ({ ...it, conceptId: Number(it.conceptId) || Number(questionById.get(Number(it.questionId))?.conceptId) || 0 })), concepts);
  const missedConceptIds = [...new Set((summary.missed || []).map((m) => Number(m.conceptId) || Number(questionById.get(Number(m.questionId))?.conceptId) || 0).filter((n) => n > 0))];
  if (missedConceptIds.length) {
    for (const q of await stListQuestions({ conceptIds: missedConceptIds, includeHidden: false })) {
      if (!questionById.has(Number(q.id))) { questionById.set(Number(q.id), q); questions.push(q); }
    }
  }
  return { scope, items, concepts, questions, summary };
}

/** The last draw of a session (the one the results screen shows). */
function stLastDrawItems(items) {
  const list = Array.isArray(items) ? items : [];
  const draw = list.reduce((m, i) => Math.max(m, Number(i.draw) || 0), 0);
  return list.filter((i) => (Number(i.draw) || 0) === draw);
}

/**
 * The card groups Send Missed would make for `items` (default: the session's
 * last draw, never every draw, so a Refresh never resends earlier misses).
 * The results screen counts its button from this, so the count is what is sent.
 */
async function stMissedCardGroups(session, items = null) {
  const s = session && typeof session === 'object' ? session : await stGetSession(Number(session));
  if (!s) return [];
  const chosen = Array.isArray(items) ? items : stLastDrawItems(await stListSessionItems(s.id));
  const [{ summary, concepts, questions }, materials, banks] = await Promise.all([stSessionContext(s, chosen), stListMaterials(), stListBanks()]);
  return stCardsForMissed(summary, concepts, questions, materials, banks);
}

/** Send the missed cards of the draw shown (`items`, default the last draw) to Flashcards. Returns { count }. */
async function stSendMissedToFlashcards(session, { items = null } = {}) {
  const s = session && typeof session === 'object' ? session : await stGetSession(Number(session));
  if (!s) return { count: 0 };
  if (!(await stFlashcardsAvailable())) return { count: 0 };
  const groups = await stMissedCardGroups(s, items);
  let count = 0;
  for (const g of groups) {
    await _api.commands.executeCommand('flashcards.addCards', { deckName: g.deckName, cards: g.cards });
    count += g.cards.length;
  }
  return { count };
}

/** A card rated in Flashcards lowers its concept's mastery here (tag study:c:<id>, or study:q:<id>). */
function registerRatingListener(context, token = stActivation()) {
  if (typeof document === 'undefined' || !document.addEventListener) return;
  const handler = (ev) => {
    if (!stIsCurrent(token)) return;
    const detail = ev?.detail || {};
    const rating = Number(detail.rating);
    const tags = Array.isArray(detail.tags) ? detail.tags : String(detail.tags || '').split(',');
    for (const raw of tags) {
      // study:c:<concept>, or study:q:<question> for a bank question's card
      // (its concept, when the question has one).
      const m = /^study:([cq]):(\d+)$/.exec(String(raw || '').trim());
      if (!m) continue;
      void (async () => {
        if (!stIsCurrent(token)) return;
        let conceptId = Number(m[2]);
        if (m[1] === 'q') {
          const q = await stGetQuestion(conceptId);
          if (!stIsCurrent(token)) return;
          conceptId = Number(q?.conceptId) || 0;
          if (!conceptId) return;
        }
        const concept = await stLoadConcept(conceptId);
        if (!concept || !stIsCurrent(token)) return;
        const mastery = stMasteryFromCardRating(Number(concept.mastery) || 0, rating);
        if (mastery === concept.mastery) return;
        await stUpdateConcept({ ...concept, mastery });
        if (stIsCurrent(token)) _emitDataChanged();
      })().catch((err) => { if (stIsCurrent(token) && !stIsStopped(err)) console.warn('[Study] card rating not applied:', err); });
    }
  };
  _ratingListener = handler;
  document.addEventListener('parallx:card-rated', handler);
  context.subscriptions.push({
    dispose: () => {
      document.removeEventListener('parallx:card-rated', handler);
      if (_ratingListener === handler) _ratingListener = null;
    },
  });
}

// ─── Question providers ─────────────────────────────────────────────────────

/**
 * Pull every question provider's items; re-sync when the set changes.
 * Retries while the core command is not yet there. Everything is tied to
 * activation `token`: a sync that resumes after Study went off (or off and
 * on again) stops there, and the change listener is only registered while
 * the token is current (stOwn disposes it with the activation).
 */
function registerQuestionProviders(context, attempt = 0, token = stActivation()) {
  const live = () => stIsCurrent(token);
  if (!live()) return;
  _api.commands.executeCommand('questions.getRegistry')
    .then(async (registry) => {
      if (!live()) return;
      if (!registry || typeof registry.list !== 'function') throw new Error('no registry');
      _questionRegistry = registry;
      await stSyncProviders(registry, { isLive: live });
      if (!live()) return;
      // Activate hands every register function a context owned by its
      // activation (stOwnedContext): a push after Study went off is
      // disposed at once, and deactivate disposes the rest.
      if (typeof registry.onDidChange === 'function') {
        context.subscriptions.push(registry.onDidChange(() => {
          if (!live()) return;
          stSyncProviders(registry, { isLive: live })
            .then(() => { if (live()) _emitDataChanged(); })
            .catch((err) => { if (live() && !stIsStopped(err)) console.warn('[Study] provider sync failed:', err); });
        }));
      }
      _emitDataChanged();
    })
    .catch(() => {
      if (attempt < 5 && live()) stRetryLater(() => registerQuestionProviders(context, attempt + 1, token), 2000, token);
    });
}

// ─── Selection action ───────────────────────────────────────────────────────

/** Quiz This Selection: ingest the source, then a Practice session over the selected text. */
async function stQuizSelection(payload) {
  const text = String(payload?.selectedText || '').trim();
  if (text.length < 20) {
    await _api.window.showInformationMessage('Select a little more text to quiz on.');
    return null;
  }
  const source = payload?.source || {};
  const filePath = String(source.filePath || '');
  let material = null;
  if (/\.pdf$/i.test(filePath)) {
    material = await stIngestPdf(stFsPathOf(filePath));
  } else {
    const canvas = /^parallx:\/\/canvas\/page\/(.+)$/.exec(filePath);
    if (payload?.surface === 'canvas' && canvas) material = await stIngestCanvasPage(decodeURIComponent(canvas[1]));
  }
  if (!material) {
    await _api.window.showInformationMessage('Quiz This Selection works on a PDF or a canvas page.');
    return null;
  }
  const page = Number.isInteger(source.pageNumber) && source.pageNumber > 0 ? source.pageNumber : 0;
  const prefs = stSessionPrefs(material);
  // The same scope the sheet's Selection builds (stBuildScope): named by the
  // material's label and the page, and bounded to that page, so the results
  // count the passage's concepts and not the whole document's.
  return stStartOrSay({
    scope: {
      kind: 'selection', materialIds: [material.id], selectionText: text, selectionPage: page,
      pageFrom: page, pageTo: page, label: `${stTruncate(material.label || 'Selection', 32)} · ${page ? `p. ${page}` : 'selection'}`,
    },
    mode: 'practice',
    ...prefs,
  });
}

/** Register into the selection-action dispatcher; the chat may activate after Study, so retry briefly. */
function registerSelectionAction(context, attempt = 0, token = stActivation()) {
  if (!stIsCurrent(token)) return;
  _api.commands.executeCommand('chat.getSelectionActionDispatcher')
    .then((dispatcher) => {
      if (!stIsCurrent(token)) return;
      if (!dispatcher || typeof dispatcher.registerHandler !== 'function') throw new Error('no dispatcher');
      context.subscriptions.push(dispatcher.registerHandler({
        actionId: 'quiz-selection',
        label: 'Quiz This Selection',
        icon: 'px-study',
        execute: async (payload) => { await stQuizSelection(payload); },
      }));
    })
    .catch(() => {
      if (attempt < 5 && stIsCurrent(token)) stRetryLater(() => registerSelectionAction(context, attempt + 1, token), 2000, token);
    });
}

// ─── Commands ───────────────────────────────────────────────────────────────

async function stCmdOpen(arg) {
  if (arg && typeof arg === 'object') return stOpenSetup(arg); // the sheet on a given scope: { materialIds, sectionId } or { bankIds }
  const picked = stPicked();
  if (picked.length) return stOpenSetup({ materialIds: picked });
  return stOpenHome();
}

/** `arg` is an editor's More Actions `{ uri, fsPath, page? }` (a PDF, or a notes file), a path string, or nothing (the palette). */
async function stCmdStudyDocument(arg) {
  let fsPath = '';
  let page = 0;
  if (typeof arg === 'string') fsPath = stFsPathOf(arg);
  else if (arg && typeof arg === 'object') {
    fsPath = stFsPathOf(String(arg.fsPath || arg.uri || ''));
    page = Number(arg.page) || 0;
  }
  if (!fsPath) {
    const editor = stPdfOfOpenEditors(_api.editors?.openEditors);
    if (editor) fsPath = stPathOfEditor(editor);
  }
  if (!fsPath) fsPath = (await stPickWorkspaceDocument()) || '';
  if (!fsPath) return null;
  const material = await stIngestDocument(fsPath);
  const sections = await stListSections(material.id);
  const section = stSectionForPage(sections, page);
  await stOpenSetup({ materialIds: [material.id], sectionId: section ? section.id : undefined });
  return material;
}

/** A command's optional file argument: a path or file URI string, or
 *  `{ fsPath }` / `{ uri }`. '' when none was given. */
function stPathArg(arg) {
  let raw = '';
  if (typeof arg === 'string') raw = arg.trim();
  else if (arg && typeof arg === 'object') raw = String(arg.fsPath || arg.uri || arg.path || '').trim();
  if (!raw) return '';
  const p = stFsPathOf(raw);
  // A workspace-relative path resolves against the workspace root.
  if (/^([a-zA-Z]:[\\/]|[\\/])/.test(p)) return p;
  const root = stWorkspaceRoot();
  if (!root) return p;
  const sep = root.includes('\\') ? '\\' : '/';
  return root.replace(/[\\/]+$/, '') + sep + p.replace(/^\.[\\/]/, '');
}

/** `ids` (optional) are material ids; else the sidebar's pick; else every material. */
async function stCmdStudyTogether(ids0) {
  let ids = Array.isArray(ids0) ? ids0.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
  if (!ids.length) ids = stPicked();
  if (!ids.length) ids = (await stListMaterials()).map((m) => m.id);
  if (!ids.length) {
    await _api.window.showInformationMessage('Add a material first.');
    return null;
  }
  return stOpenSetup({ materialIds: ids });
}

/** Study Weak Spots: its place (what is weak, with Start Session); with { start: true }, the session at once. */
async function stCmdWeakSpots(arg) {
  if (!(arg && arg.start) && stPlacesOn()) return stOpenPane({ view: 'weak' });
  const materials = await stListMaterials();
  if (!materials.length) {
    await _api.window.showInformationMessage('Add a material first.');
    return null;
  }
  // The label names the scope; the mode word already says Weak Spots.
  const scope = { kind: 'weak', materialIds: materials.map((m) => m.id), label: 'All materials' };
  // Nothing weak or stale yet: no empty session, and no "nothing passed the
  // checks", which would be untrue.
  if (!(await stScopeConcepts(scope)).length) {
    await _api.window.showInformationMessage(await stNoWeakSpotsText());
    return null;
  }
  return stStartOrSay({
    scope,
    mode: 'weak',
    ...stSessionPrefs(null),
  });
}

async function stCmdAddMaterial(arg) {
  const fsPath = stPathArg(arg) || await stPickWorkspaceDocument();
  if (!fsPath) return null;
  const material = await stIngestDocument(fsPath);
  await stOpenSetup({ materialIds: [material.id] });
  return material;
}

async function stCmdImportQuestions(arg) {
  const fsPath = stPathArg(arg) || await stPickWorkspaceFile(ST_IMPORT_EXTS, 'Import questions from which file?');
  if (!fsPath) return null;
  const result = await stImportQuestionFile(fsPath);
  const n = Number(result?.inserted) || 0;
  await _api.window.showInformationMessage(`Imported ${n} ${n === 1 ? 'question' : 'questions'}.`);
  _emitDataChanged();
  return result;
}

async function stCmdImportReport(arg) {
  const fsPath = stPathArg(arg) || await stPickWorkspaceFile(['.pdf'], 'Which examiner\'s report?');
  if (!fsPath) return null;
  const result = await stImportExaminerReport(fsPath);
  const countOf = (v) => (Array.isArray(v) ? v.length : Number(v) || 0);
  const matched = countOf(result?.matched);
  const unmatched = countOf(result?.unmatched);
  await _api.window.showInformationMessage(
    `Matched ${matched} ${matched === 1 ? 'question' : 'questions'}; ${unmatched} ${unmatched === 1 ? 'entry' : 'entries'} had no question.`,
  );
  _emitDataChanged();
  return result;
}

function registerCommands(context) {
  const cmds = [
    ['study.open', (arg) => stCmdOpen(arg)],
    ['study.openHome', () => stOpenHome()],
    ['study.home.show', (what) => stCmdHomeShow(what)],
    ['study.home.day', (planId, date) => stCmdHomeDay(planId, date)],
    ['study.home.absorb', (planId, how) => stCmdHomeAbsorb(planId, how)],
    ['study.stopMaking', (sessionId) => stStopRun(sessionId)],
    ['study.makeAgain', (sessionId) => stMakeAgain(sessionId)],
    ['study.studyDocument', (arg) => stCmdStudyDocument(arg)],
    // From the palette there is no selection; the selection action passes the payload.
    ['study.quizSelection', async (payload) => {
      if (!payload || typeof payload !== 'object' || !payload.selectedText) {
        await _api.window.showInformationMessage('Select text in a PDF or a page, then choose Quiz This Selection.');
        return null;
      }
      return stQuizSelection(payload);
    }],
    // Each takes an optional argument (material ids; a path or file URI) so
    // the chat and scripts can call them without the quick pick.
    ['study.studyTogether', (ids) => stCmdStudyTogether(ids)],
    ['study.weakSpots', (arg) => stCmdWeakSpots(arg)],
    ['study.addMaterial', (arg) => stCmdAddMaterial(arg)],
    ['study.importQuestions', (arg) => stCmdImportQuestions(arg)],
    ['study.importReport', (arg) => stCmdImportReport(arg)],
  ];
  for (const [id, handler] of cmds) {
    context.subscriptions.push(_api.commands.registerCommand(id, handler));
  }
}

// ─── Dashboard widget ───────────────────────────────────────────────────────

/** "17/20" for the last finished session over the material, else ''. */
async function stLastScoreOf(materialId) {
  const rows = await db.all(
    `SELECT s.id, s.scope_json,
            (SELECT COUNT(*) FROM st_session_items i WHERE i.session_id = s.id AND i.status = 'right') AS right_n,
            (SELECT COUNT(*) FROM st_session_items i WHERE i.session_id = s.id AND i.status IN ('right', 'wrong')) AS answered_n
       FROM st_sessions s WHERE s.finished_at > 0 ORDER BY s.finished_at DESC LIMIT 50`,
  );
  for (const r of rows) {
    const scope = stScopeOf({ scope: r.scope_json });
    if (!(scope.materialIds || []).map(Number).includes(Number(materialId))) continue;
    if (!(Number(r.answered_n) > 0)) continue;
    return `${Number(r.right_n)}/${Number(r.answered_n)}`;
  }
  return '';
}

async function stWeakSpotRows(limit) {
  const materials = await stListMaterials();
  const now = stNow();
  const staleDays = Number(cfg('staleDays', 14)) || 14;
  const entries = [];
  let totalWeak = 0;
  for (const m of materials) {
    const concepts = await stListConcepts({ materialIds: [m.id] });
    const cov = stCoverage(concepts, now, { staleDays });
    totalWeak += Number(cov.weak) || 0;
    entries.push({ materialId: m.id, label: m.label, weak: cov.weak, total: cov.total, unasked: cov.unasked, last: await stLastScoreOf(m.id) });
  }
  return { rows: stWeakRowsFrom(entries, limit), totalWeak, size: Number(cfg('sessionSize', 20)) || 20 };
}

function registerDashboardWidget(context) {
  if (!_api.dashboard?.registerWidgetType) return;
  try {
    context.subscriptions.push(_api.dashboard.registerWidgetType({
      typeId: 'parallx-community.study.weak-spots',
      displayName: 'Weak Spots',
      description: 'The concepts you keep missing, by material, each row a door into a session on it.',
      icon: 'px-study',
      category: 'query',
      defaultSize: { colSpan: 4, rowSpan: 3 },
      defaultConfig: { maxRows: 5 },
      configSchema: { fields: { maxRows: { type: 'number', label: 'Materials to show' } } },
      defaultRefreshPolicy: { kind: 'interval', ms: 15 * 60 * 1000 },
      refresh: async (ctx) => {
        const token = stActivation();
        try {
          return JSON.stringify(await stWeakSpotRows(Number(ctx?.config?.maxRows) || 5));
        } catch (err) {
          // Turned off mid-refresh: an empty widget, no error.
          if (!stIsCurrent(token) || stIsStopped(err)) return JSON.stringify({ rows: [], totalWeak: 0, size: 20 });
          throw err;
        }
      },
      createWidget: (container, ctx) => {
        injectStyles();
        const root = el('div', 'st-widget');
        container.appendChild(root);
        const paint = (raw) => {
          let data = { rows: [], totalWeak: 0, size: 20 };
          try { data = { ...data, ...JSON.parse(raw || '{}') }; } catch { /* keep the empty shape */ }
          root.innerHTML = '';
          const rows = Array.isArray(data.rows) ? data.rows : [];
          if (rows.length === 0) {
            root.appendChild(el('div', 'st-widget__empty', 'Nothing studied yet.'));
          }
          for (const r of rows) {
            const row = el('div', 'st-widget__row');
            row.setAttribute('role', 'button');
            row.tabIndex = 0;
            const text = el('div', 'st-widget__text');
            text.appendChild(el('div', 'st-widget__label', r.label));
            const under = r.last
              ? `${r.weak} weak · last ${r.last}`
              : `${r.weak} weak · ${r.covered || 0}% covered`;
            text.appendChild(el('small', 'st-widget__under', under));
            row.appendChild(text);
            const bar = el('span', 'st-widget__bar');
            const fill = el('i', 'st-widget__fill' + (r.share < 0.2 ? ' st-widget__fill--warn' : ''));
            fill.style.width = `${Math.max(0, Math.min(100, Math.round((r.share || 0) * 100)))}%`;
            bar.appendChild(fill);
            row.appendChild(bar);
            const open = () => void stOpenSetup({ materialIds: [r.materialId] });
            row.addEventListener('click', open);
            row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
            root.appendChild(row);
          }
          const foot = _api.ui.createButton(root, { id: 'study.weakSpots', command: 'study.weakSpots', args: [{ start: true }],
            label: `Study the Weakest ${data.size || 20}`, kind: 'ghost', size: 'sm',
            title: 'One session over the weakest concepts across every material.',
            onClick: () => void _api.commands.executeCommand('study.weakSpots', { start: true }),
          });
          foot.classList.add('st-widget__foot');
        };
        paint(ctx.cachedOutput);
        const sub = typeof ctx.onDidChangeConfig === 'function' ? ctx.onDidChangeConfig(() => ctx.requestRefresh()) : null;
        const data = onDataChanged(() => { if (typeof ctx.requestRefresh === 'function') ctx.requestRefresh(); });
        return {
          refreshFromCache: (cached) => paint(cached),
          renderError: () => {},
          dispose: () => { sub?.dispose?.(); data?.dispose?.(); root.remove(); },
        };
      },
    }));
  } catch (err) {
    console.warn('[Study] dashboard widget registration failed:', err);
  }
}

// ─── Links ──────────────────────────────────────────────────────────────────

function registerLinks(context) {
  if (!_api.links?.register) return;
  try {
    context.subscriptions.push(_api.links.register({
      segment: 'study',
      displayName: 'Study',
      kinds: {
        session: {
          uriTemplate: 'parallx://study/session/<id>',
          description: 'Open a study session: where it stands, or its results once finished.',
          open: async (parsed) => {
            const id = parseInt(parsed.pathSegments[1] || '', 10);
            const session = Number.isFinite(id) ? await stGetSession(id).catch(() => null) : null;
            if (!session) return false;
            await stOpenPane({ view: Number(session.finishedAt) > 0 ? 'results' : 'session', sessionId: session.id });
            return true;
          },
          resolveMetadata: async (parsed) => {
            const id = parseInt(parsed.pathSegments[1] || '', 10);
            const session = Number.isFinite(id) ? await stGetSession(id).catch(() => null) : null;
            return session ? { title: `Session: ${stTruncate(String(session.name || ''), 60)}`, icon: 'px-study' } : null;
          },
        },
        concept: {
          uriTemplate: 'parallx://study/concept/<id>',
          description: 'Open the setup sheet on the chapter holding one concept.',
          open: async (parsed) => {
            const id = parseInt(parsed.pathSegments[1] || '', 10);
            const concept = Number.isFinite(id) ? await stLoadConcept(id).catch(() => null) : null;
            if (!concept) return false;
            await stOpenSetup({ materialIds: [concept.materialId], sectionId: Number(concept.sectionId) > 0 ? concept.sectionId : undefined });
            return true;
          },
          resolveMetadata: async (parsed) => {
            const id = parseInt(parsed.pathSegments[1] || '', 10);
            const concept = Number.isFinite(id) ? await stLoadConcept(id).catch(() => null) : null;
            return concept ? { title: `Concept: ${stTruncate(String(concept.title || ''), 60)}`, icon: 'px-study' } : null;
          },
        },
      },
    }));
  } catch (err) {
    console.warn('[Study] links registration failed:', err);
  }
}

// ─── Chat tools ─────────────────────────────────────────────────────────────

/** The material whose label or path holds `text` (case folded); null when none. */
function stFindMaterial(materials, text) {
  const needle = String(text || '').trim().toLowerCase();
  if (!needle) return null;
  const exact = materials.find((m) => String(m.label || '').toLowerCase() === needle);
  if (exact) return exact;
  return materials.find((m) => String(m.label || '').toLowerCase().includes(needle) || String(m.uri || '').toLowerCase().includes(needle)) || null;
}

/** "12-20", "12 to 20" or "12" as { from, to }, else null. */
function stParsePages(text) {
  const m = /^\s*(\d+)\s*(?:-|–|to)?\s*(\d*)\s*$/.exec(String(text || ''));
  if (!m) return null;
  const from = parseInt(m[1], 10);
  const to = m[2] ? parseInt(m[2], 10) : from;
  if (!(from > 0) || !(to >= from)) return null;
  return { from, to };
}

async function stLastSession() {
  const finished = await stListSessions({ open: false });
  const byFinish = finished.slice().sort((a, b) => Number(b.finishedAt) - Number(a.finishedAt));
  if (byFinish.length) return byFinish[0];
  const open = await stListSessions({ open: true });
  return open.slice().sort((a, b) => Number(b.startedAt) - Number(a.startedAt))[0] || null;
}

function registerChatTools(context) {
  if (!_api.chat?.registerTool) return;

  context.subscriptions.push(_api.chat.registerTool('study_session', {
    description:
      'Start a Study session on a material the user has already added to Study (a PDF, a notes file or a canvas page), '
      + 'optionally over a page range. Opens the session in an editor tab; when the material has too few '
      + 'questions yet, the generation screen opens first. Local models only, nothing leaves the computer.',
    parameters: {
      type: 'object',
      properties: {
        material: { type: 'string', description: 'The material by its label or file name, as the Study sidebar lists it.' },
        pages: { type: 'string', description: 'A page range such as "12-20". Omit for the whole document.' },
        mode: { type: 'string', enum: ['practice', 'test', 'learn', 'weak'], description: 'practice (feedback after each answer), test (feedback at the end), learn (read the concept map first) or weak (only weak concepts). Default practice.' },
        format: { type: 'string', enum: ['choose', 'type', 'mixed'], description: 'choose (multiple choice), type (typed answers graded against the text) or mixed. Default the Study setting.' },
      },
      required: ['material'],
    },
    requiresConfirmation: false,
    handler: async (args) => {
      try {
        const materials = await stListMaterials();
        const material = stFindMaterial(materials, args?.material);
        if (!material) {
          const names = materials.map((m) => m.label).join(', ');
          return { content: names ? `No material matches "${args?.material}". Materials: ${names}.` : 'Study has no materials yet. Add a PDF with Add Material in the Study sidebar.', isError: true };
        }
        const mode = ['practice', 'test', 'learn', 'weak'].includes(args?.mode) ? args.mode : 'practice';
        const pages = args?.pages ? stParsePages(args.pages) : null;
        if (args?.pages && !pages) return { content: `Could not read the page range "${args.pages}". Use "12-20".`, isError: true };
        if (mode === 'learn') {
          const sections = await stListSections(material.id);
          const section = (pages && stSectionForPage(sections, pages.from)) || sections[0] || null;
          await stOpenPane({ view: 'learn', materialId: material.id, sectionId: section ? section.id : 0 });
          return { content: `Opened Learn on ${material.label}${section ? `, ${section.title}` : ''}.` };
        }
        const prefs = stSessionPrefs(material);
        if (['choose', 'type', 'mixed'].includes(args?.format)) prefs.answerFormat = args.format;
        const scope = pages
          ? { kind: 'pages', materialIds: [material.id], pageFrom: pages.from, pageTo: pages.to, label: `${material.label} · pages ${pages.from} to ${pages.to}` }
          : mode === 'weak'
            ? { kind: 'weak', materialIds: [material.id], label: material.label }
            : { kind: 'document', materialIds: [material.id], label: material.label };
        if (scope.kind === 'weak' && !(await stScopeConcepts(scope)).length) {
          return { content: `No weak spots in ${material.label} yet: every concept answered there is clean.` };
        }
        const session = await stStartSession({ scope, mode, ...prefs });
        const where = pages ? ` (pages ${pages.from} to ${pages.to})` : '';
        return { content: `Started a ${mode} session on ${material.label}${where}: parallx://study/session/${session.id}` };
      } catch (err) {
        return { content: `Could not start the session: ${err?.message || err}`, isError: true };
      }
    },
  }));

  context.subscriptions.push(_api.chat.registerTool('study_weak_spots', {
    description:
      'List the concepts the user keeps getting wrong in Study, across every material, weakest first, with each one\'s mastery, '
      + 'misses and material; for each, the last question answered wrong: the question, the answer given, the right or model answer and the source quote. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'How many concepts to list (default 20, max 100).' },
      },
      required: [],
    },
    requiresConfirmation: false,
    handler: async (args) => {
      try {
        const limit = Math.max(1, Math.min(100, Number(args?.limit) || 20));
        const [concepts, materials] = await Promise.all([stWeakConcepts({ limit }), stListMaterials()]);
        if (!concepts.length) return { content: 'No weak concepts: nothing answered yet, or everything answered is clean.' };
        const labels = new Map(materials.map((m) => [Number(m.id), String(m.label || '')]));
        const now = stNow();
        const staleDays = Number(cfg('staleDays', 14)) || 14;
        const lines = concepts.map((c) => [
          `${c.title}`,
          labels.get(Number(c.materialId)) || `material ${c.materialId}`,
          c.page ? `p. ${c.page}` : '',
          `mastery ${Math.round((Number(c.mastery) || 0) * 100)}%`,
          `missed ${c.misses || 0} of ${c.answers || 0}`,
          stConceptState(c, now, { staleDays }),
          `parallx://study/concept/${c.id}`,
        ].filter(Boolean).join(' · '));
        const work = await stWeakSpotMissText(concepts);
        return { content: `${concepts.length} weakest ${concepts.length === 1 ? 'concept' : 'concepts'}:\n${lines.join('\n')}${work ? `\n${work}` : ''}` };
      } catch (err) {
        return { content: `Could not list weak spots: ${err?.message || err}`, isError: true };
      }
    },
  }));

  context.subscriptions.push(_api.chat.registerTool('study_results', {
    description:
      'One Study session (right, wrong, skipped, the concepts missed, and each question answered wrong with the answer given, the right or '
      + 'model answer and the source quote), by session id or the most recent session when none is given. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        sessionId: { type: 'number', description: 'The session id. Omit for the latest session.' },
      },
      required: [],
    },
    requiresConfirmation: false,
    handler: async (args) => {
      try {
        const id = Number(args?.sessionId);
        const session = id > 0 ? await stGetSession(id) : await stLastSession();
        if (!session) return { content: id > 0 ? `No session #${id}.` : 'No sessions yet.', isError: id > 0 };
        const { scope, items, concepts, questions, summary } = await stSessionContext(session);
        const byId = new Map(concepts.map((c) => [Number(c.id), c]));
        const questionById = new Map(questions.map((q) => [Number(q.id), q]));
        const missedTitles = [], seen = new Set();
        for (const m of summary.missedConcepts || []) {
          const c = byId.get(Number(m.conceptId) || Number(questionById.get(Number(m.questionId))?.conceptId));
          if (!c || seen.has(c.id)) continue;
          seen.add(c.id);
          const status = stMissedStatusText(m);
          missedTitles.push(`- ${c.title}${status === 'weak' ? '' : ` (${status})`} · parallx://study/concept/${c.id}`);
        }
        const state = Number(session.finishedAt) > 0 ? 'finished' : 'open', work = await stResultsMissText(items, questions, concepts);
        return { content: [
          `Session #${session.id} "${session.name}" · ${session.mode} · ${scope.label || ''} · ${state}`,
          `Right ${summary.right || 0} · wrong ${summary.wrong || 0} · skipped ${summary.skipped || 0} · answered ${summary.answered || 0} of ${items.length}`,
          missedTitles.length ? `Missed concepts:\n${missedTitles.join('\n')}` : 'No concepts missed.',
          work, `parallx://study/session/${session.id}`,
        ].filter(Boolean).join('\n') };
      } catch (err) {
        return { content: `Could not read the results: ${err?.message || err}`, isError: true };
      }
    },
  }));
}

// ─── Planner day loads ──────────────────────────────────────────────────────

/** Local midnight of a time, the planner's own day boundary. */
function stDayStart(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

async function stDayLoads(fromMs, toMs) {
  const materials = await stListMaterials();
  const ids = materials.map((m) => m.id);
  if (!ids.length) return [];
  const concepts = await stListConcepts({ materialIds: ids });
  return stDayLoadsFor(concepts, {
    now: stNow(),
    staleDays: Number(cfg('staleDays', 14)) || 14,
    fromMs,
    toMs,
    dayStart: stDayStart,
  });
}

/** Study's due concepts as planner day badges, through the planner's generic seam; skipped when it lacks the method. */
function registerPlannerDayLoads(context, attempt = 0, token = stActivation()) {
  if (!stIsCurrent(token)) return;
  _api.commands.executeCommand('planner.getRegistry')
    .then((registry) => {
      if (!stIsCurrent(token)) return;
      if (!registry) throw new Error('no registry');
      if (typeof registry.registerDayLoadProvider !== 'function') return;
      context.subscriptions.push(registry.registerDayLoadProvider({
        id: 'study',
        getDayLoads: (fromMs, toMs) => stDayLoads(fromMs, toMs),
        onDidChange: (listener) => onDataChanged(listener),
      }));
    })
    .catch(() => {
      if (attempt < 5 && stIsCurrent(token)) stRetryLater(() => registerPlannerDayLoads(context, attempt + 1, token), 2000, token);
    });
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 72: HIS WORK, FOR THE CHAT — what he got wrong, as he answered it
// ═══════════════════════════════════════════════════════════════════════════════
//
// A miss is worth discussing only with the work on the table: the question,
// what he answered, the right (or model) answer and the passage it rests on.
// One record of that (stMissOf) feeds the two chat tools that report results
// (study_results, study_weak_spots in 70-integration.js) and Discuss in Chat
// on an answered question, which opens the app's chat with the record staged
// for him to send or add to. The chat is reached through its own generic
// commands (chat.show, chat.addFileAttachment, chat.stagePrompt), the ones
// any tool calls; nothing here is drawn.

/** The longest any one part of a record is in a tool's output: a chat model reads it. */
const ST_WORK_CHARS = 600;
/** Misses written out in full per tool call; the rest are counted. */
const ST_WORK_MAX = 10;

/** What he answered on an item: the option he chose, or what he typed. */
function stHisAnswer(item, q) {
  const fmt = (item && item.formatUsed) || (q && q.format);
  if (fmt === 'mc') {
    const options = Array.isArray(q && q.options) ? q.options : [];
    const i = Number(item && item.chosen);
    return item && item.chosen !== '' && item.chosen != null && options[i] !== undefined ? String(options[i]) : '';
  }
  return String((item && item.typed) || '');
}

/** The answer the question is marked against: an mc question's right option, else its answer. */
function stRightAnswerOf(q) {
  if (!q) return '';
  if (q.format === 'mc') {
    const options = Array.isArray(q.options) ? q.options : [];
    const v = options[Number(q.answer)];
    return v !== undefined ? String(v) : String(q.answer ?? '');
  }
  return String(q.answer ?? '');
}

/** One miss as a record: { question, answer, right, typed, quote, where, missed, note }. */
function stMissOf(q, item, { material = null, concept = null } = {}) {
  const fmt = (item && item.formatUsed) || q.format;
  const v = item && item.verdict && typeof item.verdict === 'object' ? item.verdict : null;
  const rubric = v && Array.isArray(v.rubric) && v.rubric.length ? v.rubric : (Array.isArray(q.rubric) ? q.rubric : []);
  const points = v && Array.isArray(v.points) ? v.points : [];
  const missed = fmt !== 'mc' && v ? rubric.filter((p, i) => p && p.text && ((points[i] && points[i].status) || 'miss') !== 'hit').map((p) => String(p.text)) : [];
  const page = Number(q.sourcePage) || 0;
  const label = (material && material.label) || q.originLabel || '';
  return {
    question: String(q.stem || ''),
    answer: stHisAnswer(item, q),
    right: stRightAnswerOf(q),
    typed: fmt !== 'mc',
    quote: String(q.sourceQuote || ''),
    where: [label, page && material && material.kind === 'pdf' ? `p. ${page}` : ''].filter(Boolean).join(', '),
    concept: concept ? String(concept.title || '') : '',
    missed,
    note: v && v.note ? String(v.note) : '',
  };
}

/** A miss as a few lines a chat model reads (each part clipped to ST_WORK_CHARS). */
function stMissLines(m, n) {
  const cut = (t) => stTruncate(String(t || '').replace(/\s+/g, ' ').trim(), ST_WORK_CHARS);
  const lines = [`${n}. Question: ${cut(m.question)}`];
  lines.push(`   Answered: ${m.answer ? cut(m.answer) : '(nothing)'}`);
  lines.push(`   ${m.typed ? 'Model answer' : 'Right answer'}: ${cut(m.right) || '(none stored)'}`);
  if (m.missed.length) lines.push(`   Points missed: ${cut(m.missed.join('; '))}`);
  if (m.quote) lines.push(`   Source${m.where ? ` (${m.where})` : ''}: "${cut(m.quote)}"`);
  return lines;
}

/** The materials by id, for the source label on each record. */
async function stMaterialsById() {
  return new Map(((await stListMaterials()) || []).map((m) => [Number(m.id), m]));
}

/** study_results' block for a session: its wrong answers, newest first, up to ST_WORK_MAX in full. */
async function stResultsMissText(items, questions, concepts) {
  const qs = new Map((questions || []).map((q) => [Number(q.id), q]));
  const cs = new Map((concepts || []).map((c) => [Number(c.id), c]));
  const wrong = (items || []).filter((i) => i.status === 'wrong' && qs.has(Number(i.questionId)))
    .sort((a, b) => (Number(b.answeredAt) || 0) - (Number(a.answeredAt) || 0));
  if (!wrong.length) return '';
  const materials = await stMaterialsById();
  const lines = [`Answered wrong (${wrong.length}${wrong.length > ST_WORK_MAX ? `, the latest ${ST_WORK_MAX} shown` : ''}):`];
  wrong.slice(0, ST_WORK_MAX).forEach((item, i) => {
    const q = qs.get(Number(item.questionId));
    lines.push(...stMissLines(stMissOf(q, item, { material: materials.get(Number(q.materialId)), concept: cs.get(Number(q.conceptId)) }), i + 1));
  });
  return lines.join('\n');
}

/** study_weak_spots' block: for each of the first ST_WORK_MAX concepts, the last question he got wrong on it. */
async function stWeakSpotMissText(concepts) {
  const ids = (concepts || []).slice(0, ST_WORK_MAX).map((c) => Number(c.id)).filter((n) => n > 0);
  if (!ids.length) return '';
  const rows = await db.all(
    `SELECT i.*, q.concept_id AS q_concept FROM st_session_items i JOIN st_questions q ON q.id = i.question_id
      WHERE i.status = 'wrong' AND q.concept_id IN (${stPlaceholders(ids)}) ORDER BY i.answered_at DESC, i.id DESC`, ids);
  const lastByConcept = new Map();
  for (const r of rows) if (!lastByConcept.has(Number(r.q_concept))) lastByConcept.set(Number(r.q_concept), stRowToSessionItem(r));
  if (!lastByConcept.size) return '';
  const materials = await stMaterialsById();
  const lines = ['The last question answered wrong on each:'];
  let n = 0;
  for (const c of concepts.slice(0, ST_WORK_MAX)) {
    const item = lastByConcept.get(Number(c.id));
    const q = item ? await stGetQuestion(Number(item.questionId)) : null;
    if (!q) continue;
    n += 1;
    lines.push(...stMissLines({ ...stMissOf(q, item, { material: materials.get(Number(q.materialId)), concept: c }) }, n).map((l, i) => (i === 0 ? `${l} [${c.title}]` : l)));
  }
  return n ? lines.join('\n') : '';
}

// ── Discuss in Chat ─────────────────────────────────────────────────────────

/** True while the chat's staging command exists. */
async function stChatAvailable() {
  try {
    const cmds = await _api.commands.getCommands();
    return Array.isArray(cmds) && cmds.includes('chat.stagePrompt');
  } catch { return false; }
}

/** The prompt staged in the chat for an answered question: his work, then what to do with it. */
function stDiscussPrompt(m, { right }) {
  const lines = [
    right ? 'I answered this Study question right, but I want to be sure I understand it.' : 'I got this Study question wrong. Help me see where my thinking went off, then check that I have it.',
    '',
    `Question: ${m.question}`,
    `My answer: ${m.answer || '(nothing)'}`,
    `${m.typed ? 'Model answer' : 'Right answer'}: ${m.right || '(none stored)'}`,
  ];
  if (m.missed.length) lines.push(`Points I missed: ${m.missed.join('; ')}`);
  if (m.note) lines.push(`Grader's note: ${m.note}`);
  if (m.quote) lines.push(`Source${m.where ? ` (${m.where})` : ''}: "${m.quote}"`);
  lines.push(
    '',
    right
      ? 'Ask me to explain it in my own words first, then tell me what I left out.'
      : 'Start from my answer: name the misunderstanding it shows before you give the right one.',
    'Read the source passage and what is around it, and pull in anything else in my workspace that helps.',
    'You can see my other misses with study_weak_spots and study_results; tie this one to them if they share a cause.',
    'End with one question that checks I have it now.',
  );
  return lines.join('\n');
}

/** The item as the card shows it now: what was chosen or typed and the verdict, even before the record has landed. */
function stItemAsShown(cur) {
  const it = { ...(cur.item || {}) };
  if (!it.formatUsed) it.formatUsed = cur.fmt;
  if (cur.chosen != null) it.chosen = String(cur.chosen);
  if (cur.typedField && cur.typedField.value) it.typed = cur.typedField.value;
  if (cur.result) it.verdict = stStoredVerdict(cur.result);
  if (it.status !== 'right' && it.status !== 'wrong') {
    const right = it.formatUsed === 'mc' ? cur.chosen != null && Number(cur.chosen) === Number(cur.q.answer) : !!cur.result && Number(cur.result.rating) >= GOOD;
    it.status = right ? 'right' : 'wrong';
  }
  return it;
}

/** Open the chat with an answered question's record staged, and its source file attached when there is one. */
async function stDiscussInChat(q, item) {
  if (!q || !item) return false;
  if (!(await stChatAvailable())) {
    await _api.window.showInformationMessage('The chat is not available.');
    return false;
  }
  const material = Number(q.materialId) > 0 ? await stGetMaterial(Number(q.materialId)).catch(() => null) : null;
  const m = stMissOf(q, item, { material });
  await _api.commands.executeCommand('chat.show');
  const uri = String(q.sourceUri || (material && material.uri) || '');
  if (uri && /^(file:|[a-zA-Z]:[\\/]|\/)/.test(uri)) {
    try {
      await _api.commands.executeCommand('chat.addFileAttachment', { name: (material && material.label) || stFileNameOf(stFsPathOf(uri)) || 'Source', fullPath: stFsPathOf(uri) });
    } catch { /* the prompt still names the source and quotes it */ }
  }
  await _api.commands.executeCommand('chat.stagePrompt', { text: stDiscussPrompt(m, { right: item.status === 'right' }) });
  // A question of a subject's unit: the chat it is discussed in is the unit's, and the time in it counts for the unit.
  const of = stWorkUnitOfQuestion(q);
  if (of) await stWorkTieChat(of.subjectId, of.unitRow).catch((err) => { if (!stIsStopped(err)) console.warn('[Study] the chat could not be tied to the unit:', err && err.message); });
  return true;
}

// ─── The companion ──────────────────────────────────────────────────────────
//
// What Study tells the companion while it runs: its sessions and subjects
// (found by search and read by the AI), and each plan's exam date as
// something expected. All of it leaves with the extension.

/** A session as a record: its name is its title. */
function stCompanionSession(s) {
  const done = Number(s.finishedAt) > 0;
  return {
    id: `session-${s.id}`,
    title: String(s.name || `Session ${s.id}`),
    text: `A study session${s.mode ? ` (${s.mode})` : ''}. ${done ? 'Finished' : `Open, at question ${Number(s.position || 0) + 1} of ${s.size}`}. Started ${new Date(s.startedAt).toLocaleString()}.`,
    uri: `parallx://study/session/${s.id}`,
    updatedAt: s.finishedAt || s.startedAt || undefined,
  };
}

/** A subject as a record. */
function stCompanionSubject(subject) {
  return {
    id: `subject-${subject.id}`,
    title: String(subject.name),
    text: 'A subject in Study: its units, questions and work log.',
    open: () => { void stOpenPane({ view: 'subject', subjectId: subject.id }); },
  };
}

function stCompanionMatches(record, words) {
  const hay = `${record.title} ${record.text || ''}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** The exam of each plan as something expected, by the plan's Exam Date. */
async function stCompanionExams() {
  const door = stSubjectDoor();
  if (!door) return [];
  const plans = await db.all('SELECT id, name, plan_db FROM st_plans ORDER BY id');
  const out = [];
  for (const plan of plans) {
    try {
      const rows = await door.listRows(plan.plan_db);
      const exam = stPlanDateOf(stPlanCell(rows[0] ? rows[0].values : null, 'Exam Date'));
      if (!exam) continue;
      const dueAt = new Date(`${exam}T00:00:00`).getTime();
      if (Number.isFinite(dueAt)) out.push({ id: `exam-${plan.id}`, objective: `The exam for ${plan.name}`, dueAt, detail: `Exam date ${exam}` });
    } catch { /* a plan whose table is gone holds no date */ }
  }
  return out;
}

function registerCompanion(context) {
  const companion = _api.companion;
  if (!companion) return;
  const all = async () => {
    const [sessions, subjects] = await Promise.all([stListSessions().catch(() => []), stListSubjects().catch(() => [])]);
    return [...sessions.map(stCompanionSession), ...subjects.map(stCompanionSubject)];
  };
  try {
    if (typeof companion.registerRecords === 'function') {
      context.subscriptions.push(companion.registerRecords({
        kind: 'study',
        label: 'Study',
        search: async (query, limit) => {
          const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
          return (await all()).filter((r) => stCompanionMatches(r, words)).slice(0, limit);
        },
        recent: async (limit) => (await all()).slice(0, limit),
      }));
    }
    if (typeof companion.registerExpectations === 'function') {
      context.subscriptions.push(companion.registerExpectations({
        list: () => stCompanionExams(),
        onDidChange: (listener) => onDataChanged(listener),
      }));
    }
  } catch (err) {
    console.warn('[Study] companion registration failed:', err);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 90: ACTIVATION
// activate, deactivate, __testables. The shape is Flashcards' SECTION 15,
// copied so the two extensions start and stop the same way.
// ═══════════════════════════════════════════════════════════════════════════════

let _activated = false;

/** Open the database and run `<toolPath>/db/migrations`. Copied from Flashcards' ensureDatabase. */
async function ensureDatabase(api) {
  const openResult = await api.database.open();
  if (openResult?.error) {
    console.error('[Study] Database open failed:', openResult.error.message);
    return false;
  }
  const toolPath = String(api.env?.toolPath || '');
  const sep = toolPath.includes('\\') ? '\\' : '/';
  const migrationsDir = toolPath + sep + 'db' + sep + 'migrations';
  const res = await api.database.migrate(migrationsDir);
  if (res?.error) {
    console.error('[Study] Migration failed:', res.error.message);
    return false;
  }
  return true;
}

/**
 * The context the register functions see: what they push is owned by
 * activation `token` (stOwn), so it is disposed by the host or by
 * deactivate, whichever runs first, and a registration that resolves after
 * Study went off is disposed at once instead of leaking.
 */
function stOwnedContext(context, token) {
  return {
    subscriptions: {
      push: (...disposables) => {
        for (const d of disposables) stOwn(context, token, d);
        return disposables.length;
      },
    },
  };
}

export async function activate(api, context) {
  if (_activated) return;
  _activated = true;
  _stActivation += 1;
  const token = _stActivation;
  _api = api;

  if (!api.database) {
    console.error('[Study] api.database unavailable; cannot activate.');
    return;
  }
  _dbBridge = api.database;
  const ok = await ensureDatabase(api);
  // Turned off while the database opened: nothing registers.
  if (!ok || token !== _stActivation) return;

  injectStyles();
  const owned = stOwnedContext(context, token);

  owned.subscriptions.push(
    api.views.registerViewProvider('study.materials', {
      createView: (container) => createSidebarView(container),
    }),
  );

  owned.subscriptions.push(
    api.editors.registerEditorProvider('study', {
      createEditorPane: (container, input) => createEditorPane(container, input),
    }),
  );

  registerPlaces(owned);
  registerCommands(owned);
  registerPlaceCommands(owned);
  registerSessionCommands(owned);
  registerSelectionAction(owned, 0, token);
  registerQuestionProviders(owned, 0, token);
  registerSubjectCommands(owned);
  registerSubjects(owned, token);
  registerPlans(owned, token);
  registerProgress(owned, 0, token);
  registerUnits(owned, token);
  registerWork(owned, token);
  registerRatingListener(owned, token);
  registerDashboardWidget(owned);
  registerHomeCard(owned);
  registerLinks(owned);
  registerCompanion(owned);
  registerChatTools(owned);
  registerPlannerDayLoads(owned, 0, token);

  console.log('[Study] activated');
}

export async function deactivate() {
  _activated = false;
  // A new token: everything started under the old one stops quietly when
  // it resumes (stIsCurrent), whatever the host does next.
  _stActivation += 1;
  // The host disposes context.subscriptions too, before or after this; each
  // owned disposable runs once. Then what lives in module state goes:
  // in-flight generation stops, pending retries never fire, marking still
  // queued does nothing, bus listeners are dropped, and the styles go.
  stDisposeOwned();
  stCancelRuns();
  stClearRetryTimers();
  _stGrades.clear();
  _stSessionActions.clear();
  bus.clear();
  if (typeof document !== 'undefined' && document.getElementById) {
    const style = document.getElementById('study-styles');
    if (style) style.remove();
  }
  _stStyleInjected = false;
  if (_ratingListener && typeof document !== 'undefined' && document.removeEventListener) {
    document.removeEventListener('parallx:card-rated', _ratingListener);
  }
  _ratingListener = null;
  _questionRegistry = null;
  _fcCheck = null;
  _picked = [];
  _stSeenProviders.clear();
  stSubjectsReset();
  stPlansReset();
  stProgressReset();
  stWorkReset();
  stUnitsReset();
  _stUnitFocusFor = '';
  _stSubjectSheet = null;
  _stSubjectOpener = null;
  _dbBridge = null;
  _api = null;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 91: TESTABLES
// ═══════════════════════════════════════════════════════════════════════════════

export const __testables = {
  /** Bind a fake api without activating (jsdom tests of the pane and sidebar). */
  __setApi: (api) => { _api = api; _dbBridge = api?.database || null; },
  stActivation,
  stIsCurrent,
  stIsStopped,
  // 40/50/60: the surfaces, for jsdom tests over the real bundle
  injectStyles,
  stRepeatLineText,
  createSidebarView,
  createEditorPane,
  stOpenPane,
  stOpenSetup,
  stDeleteMaterial,
  // 60-pane: setup, Test marking, review
  stCountScopeQuestions,
  stSetupCountText,
  stBankOriginText,
  stItemAnswered,
  stTestQuestion,
  stStoredVerdict,
  stQueueTestGrade,
  stPendingGrades,
  stEnsureTestGrades,
  stCancelRuns,
  stErrText,
  stSentence,
  stRunFor,
  // 35-making, 55-making-view: a session filled as questions arrive
  stListFrom,
  stAskList,
  stUnitMapped,
  stInterleaveConcepts,
  stFeedSession,
  stFillSession,
  stRequireModel,
  stIsNoModel,
  stStartOrSay,
  stPlanFor,
  stElapsedText,
  stLiveRun,
  // 22-text-material: notes files as material
  stTextParts,
  stIsTextPath,
  stHasSections,
  stIngestTextFile,
  stIngestDocument,
  ST_DOCUMENT_EXTS,
  // 72-his-work: his misses for the chat tools, and Discuss in Chat
  stHisAnswer,
  stRightAnswerOf,
  stMissOf,
  stMissLines,
  stDiscussPrompt,
  stItemAsShown,
  stDiscussInChat,
  stResultsMissText,
  stWeakSpotMissText,
  // 00-header
  el,
  icon,
  cfg,
  stNow,
  stWorkspaceRoot,
  stFsPathOf,
  stUriOf,
  stTruncate,
  stEsc,
  bus,
  onDataChanged,
  ST_FORMATS,
  ST_TYPED,
  AGAIN, HARD, GOOD, EASY,
  MIN, DAY,
  ST_ICON_HTML,
  // 10-model (the pure model, docs/STUDY_BUILD_SPEC.md §4)
  stConceptState,
  stApplyAnswer,
  stConceptIsCleanIn,
  stFormatClass,
  stResolveFormat,
  stDrawSession,
  stCoverage,
  stSessionSummary,
  stMissedStatusText,
  stRepeatFill,
  stNoteRestatesPoint,
  stStripLeadingHeading,
  stContextPlan,
  stChunkPages,
  stSkeleton,
  stAnchorOnPage,
  stFindAnchorPage,
  stHeadingsFromPages,
  stSectionsFromOutline,
  stExtractJsonArray,
  stExtractJsonObject,
  stNormalizeRubric,
  stNormalizeVerdict,
  stScoreVerdict,
  stMapVerdictToRating,
  stVerdictLabel,
  stRatingWord,
  stNormalizeFormula,
  stFormulaMatches,
  stNumericMatches,
  stClozeMatches,
  stValidateQuestion,
  stDistractorPrompts,
  stParseQuestionFile,
  stParseExaminerReport,
  stMatchReportToQuestions,
  stInterleaveMaterials,
  stMasteryFromCardRating,
  // 12-subject-model: a subject's record, the pure part
  ST_SUBJECT_ROLES, ST_SUBJECT_ROLE_LABELS, ST_SUBJECT_KEPT,
  stSubjectColumns, stSubjectRoleColumn, stSubjectGuessMapping, stSubjectResultCell, stSubjectMeansRight, stSubjectResultOfItem,
  stSubjectUnitNames, stSubjectCounts, stSubjectUnitChanges, stSubjectItems, stSubjectUnitsFromListing,
  stSubjectLocalDate, stSubjectLocalDateTime, stSubjectMinutes, stSubjectLogValues,
  // 14-progress-model: Progress, the pure part
  ST_PROGRESS_STATES, ST_PROGRESS_WORDS, ST_PROGRESS_ALSO,
  stProgressFold, stProgressAliases, stProgressMatch, stProgressCountsOf, stProgressQuestionState, stProgressQuestions,
  stHomeBlocks, stHomeAddMonths, stHomeHours, stHomeLookBack, stHomeCard, stPlanPace, stPlanPaceWords,
  stProgressBuild, stProgressWeakestFirst, stProgressBarName, stProgressPartName, stProgressCountText, stProgressCountsLine, stProgressUnmatchedText, stProgressFilterByResult,
  // 15-unit-model, 31-unit-material, 67-unit-view: a unit's material
  ST_UNIT_MATERIAL, stUnitRelative, stUnitPageSrc, stUnitFileSrc, stUnitParse, stUnitKey, stUnitItems, stUnitEntry, stUnitAdd, stUnitRemove,
  stUnitMoved, stUnitRetitled, stUnitStem, stUnitProposals, stUnitPageWhere, stUnitFileWhere, stUnitKindOf, stUnitCountsLine,
  stUnitShown, stUnitAttach, stUnitDetach, stUnitCandidates, stUnitFollowMoves, stUnitPick, stUnitFindMatches, stOpenUnit, stUnitsReset, registerUnits, renderUnit,
  // 13-plan-model: a plan, the pure part
  ST_PLAN_WEEKDAYS, ST_PLAN_PLANS, ST_PLAN_KINDS, ST_PLAN_RULE_CELLS,
  ST_PLAN_FOLLOWS, ST_PLAN_WORDS, stPlanFollow, stPlanFollowSettled, stPlanDaysOff, stPlanDoneWords,
  stUnitHolds, stUnitWords, stSubjectUnitsFromFolder, stRemoveUnit, stSubjectBankUnits,
  stPlanFormTotals,
  // 16-work-model, 32-work: the Work Log's rows from the tools' reports and Study's own clocks
  ST_WORK_CELLS, ST_WORK_READING, ST_WORK_DISCUSSION, stWorkUnitIndex, stWorkMinutes, stWorkWanted, stWorkGone, stWorkRowValues, stWorkCellKey, stWorkSame, stWorkDecide, stWorkTimeWords, stWorkBreakdown,
  stWorkSources, stWorkSyncSubject, stWorkSync, stWorkTouch, stWorkKeep, stReadingTargets, stReadingLook, stChatLook, stWorkTieChat, stWorkUnitOfQuestion, stDiscussUnitPrompt, stCmdDiscussUnit, registerWork, stWorkReset,
  stPlanDayNumber, stPlanDateOfNumber, stPlanDateOf, stPlanAddDays, stPlanDaysBetween, stPlanWeekday, stPlanDateWords, stPlanSpanWords,
  stPlanHours, stPlanWeekdaysOf, stPlanRules, stPlanDays, stPlanTotals, stPlanGoalOf, stPlanGoalWords, stPlanHoursPerDay, stPlanPhases, stPlanFitWords,
  stPlanContradictions, stPlanReconcile, stPlanWrittenOfAdds, stPlanDoneByDate, stPlanView, stPlanDayTitle,
  // 29-plans: a plan's databases, read and written
  stListPlans, stPlanColumns, stPlanWeekRowsOf, stPlanFormProblem, stCreatePlan, stPlanSyncNow, stPlanFlush, stPlanEnqueue, stPlansOfSubject, stPlanSetFollowing, registerPlans, stPlansReset, stPlanToday, stOpenPlan,
  // 28-progress, 63-progress-view: the providers as they are now, and the tab
  registerProgress, stProgressReset, stProgressWant, stProgressProviders, stProgressOfSubject, stProgressOpenItems, stCmdOpenProgress,
  // 27-subjects, 62-subject-view: the record in canvas databases
  stListSubjects, stSubjectsShown, stCreateSubject, stRemoveSubject, stSubjectSyncNow, stSubjectReconcile, stSubjectScope, stScopeUnitFilter, registerSubjects, stSubjectsReset,
  // 70-integration: state and pure helpers
  stPicked,
  stSetPicked,
  stScopeOf,
  stSectionForPage,
  stPdfOfOpenEditors,
  stPathOfEditor,
  stConceptQuestion,
  stBestTypedQuestion,
  stCardsForMissed,
  stQuestionsInScope,
  stDayLoadsFor,
  stWeakRowsFrom,
  stFindMaterial,
  stParsePages,
  // 70-integration: the api-bound surface (needs activate or __setApi first)
  stSessionNeedsGeneration,
  stStartSession,
  stShowSource,
  stFlashcardsAvailable,
  stSendMissedToFlashcards,
  stSessionContext,
  stQuizSelection,
  stPickWorkspaceFile,
  stDayLoads,
  stWeakSpotRows,
  stLoadConcept,
  stIsBankQuestion,
  stQuestionAnswerText,
  stLastDrawItems,
  stMissedCardGroups,
  stCloseSourceEditor,
  stPathArg,
  stRetryLater,
  stClearRetryTimers,
  stCmdAddMaterial,
  stCmdImportQuestions,
  stCmdImportReport,
  stCmdStudyTogether,
  // 10-model, 20-data, 30-ai: the pipeline (guarded with typeof so the bundle never throws when one is missing)
  stScopeQuestionCount: typeof stScopeQuestionCount === 'function' ? stScopeQuestionCount : undefined,
  stScopeStats: typeof stScopeStats === 'function' ? stScopeStats : undefined,
  stPagePartition: typeof stPagePartition === 'function' ? stPagePartition : undefined,
  stSpreadOrder: typeof stSpreadOrder === 'function' ? stSpreadOrder : undefined,
  stMaterialLabelFor: typeof stMaterialLabelFor === 'function' ? stMaterialLabelFor : undefined,
  stLineOfStem: typeof stLineOfStem === 'function' ? stLineOfStem : undefined,
  stContextSizesFor: typeof stContextSizesFor === 'function' ? stContextSizesFor : undefined,
  stQuestionAnswerable: typeof stQuestionAnswerable === 'function' ? stQuestionAnswerable : undefined,
  stProviderRefOf: typeof stProviderRefOf === 'function' ? stProviderRefOf : undefined,
  stQuestionKeys: typeof stQuestionKeys === 'function' ? stQuestionKeys : undefined,
  stConceptsForSections: typeof stConceptsForSections === 'function' ? stConceptsForSections : undefined,
  stEnsureBank: typeof stEnsureBank === 'function' ? stEnsureBank : undefined,
  stNextDraw: typeof stNextDraw === 'function' ? stNextDraw : undefined,
  stGenerateQuestions: typeof stGenerateQuestions === 'function' ? stGenerateQuestions : undefined,
  stGradeTyped: typeof stGradeTyped === 'function' ? stGradeTyped : undefined,
  stSyncProviders: typeof stSyncProviders === 'function' ? stSyncProviders : undefined,
  stRunNumericCheck: typeof stRunNumericCheck === 'function' ? stRunNumericCheck : undefined,
  stNumericSolutionSafe: typeof stNumericSolutionSafe === 'function' ? stNumericSolutionSafe : undefined,
  stNumericScript: typeof stNumericScript === 'function' ? stNumericScript : undefined,
  ST_NUMERIC_WRAPPER: typeof ST_NUMERIC_WRAPPER === 'string' ? ST_NUMERIC_WRAPPER : undefined,
};
