// @acceptance: New Plan takes breaks: any number of named date ranges picked with the app's date field, counted out of the sheet's totals (once, overlaps and days off included), every day shown in a Check Every Day list before Create, a wrong break refused in words, and each break made a Rest phase whose days are rest days with no hours
// Written from the request (the owner's words, 2026-12-01) before the build,
// by a verifier that did not build it, and seen to fail on the app as it was
// (fee39410). The builder does not edit this file: a check that is wrong is
// reported, not changed.
//
// The request: "there is no setting to allow a user to select specific dates
// as break days. For example ... I will be on PTO for the second half of
// December ... I would want a way to do that in plan at the beginning as plan
// is being created." "We force the user to pre-select breaks and we can build
// our time around them." "The new plan menu needs to be robust, it can't
// account for some things while ignoring others." Agreed design: breaks and
// PTO picked on a calendar while the plan is made, and every day checked
// before Create.
//
// What a person must find when the piece is done (the letter is the
// statement; PARALLX_PROBE_ONLY=1,2 takes the phases of this file):
//
//   A  Study's New Plan sheet (study.newPlan) lets him add breaks, any number,
//      each a name and a start and an end, the dates entered with the app's
//      date field (the kit's createDateField: a calendar picker, which also
//      takes a typed date). Two added, one removed; every break control is
//      reached by Tab and has a name a screen reader reads.
//   B  The sheet's totals count the breaks: Standard drops by exactly the
//      hours of the break's days, as the week typed gives them.
//   C  Before Create he sees every day of the plan: a Check Every Day step or
//      list, a line a day, saying study or rest/break, its hours, and its
//      phase or break name; break days show as breaks with no hours. Nothing
//      is made (no plan in Study's own database, no new canvas page) until
//      Create.
//   D  A wrong break is refused in words and nothing is made: end before
//      start; a break outside the plan's dates (before the start, after the
//      exam, or reaching the exam day: the plan runs start to the day before
//      the exam).
//   E  After Create each break is a Phases row of Kind Rest named as he named
//      it, with his dates; Days has those dates as Rest days with no planned
//      hours; the days off before the exam still work alongside.
//   F  A break overlapping another, or overlapping the days off before the
//      exam, does not count its days twice: in the totals, in the day list,
//      and in the plan made.
//   H  No page errors.
//    0  is not in the request: the ground the other checks stand on (the app
//       as it is today: the sheet, its totals, Create, the days off). Its
//       checks pass before the build and must go on passing; every other
//       check fails before it.
//
// How it runs. Each phase gets its own app, profile and workspace, a copy of
// one in which the app made the subject "CAS Exam 7 (2027)" (study.newSubject
// given a name, as a script may; no model is used anywhere here). The sheet
// is filled with the real mouse and keys; dates are picked in the date
// field's month grid with the arrow and page keys and Enter, or typed.
//
//   node scripts/build.mjs && xvfb-run -a node tests/probes/study-breaks-acceptance.mjs [outDir]
//
// The plan (fixed dates, the zone pinned to America/Chicago): "Winter Block",
// start 2026-12-07 (a Monday), exam 2027-01-20, so its days run 2026-12-07 to
// 2027-01-19 (44 days); 3 days off before the exam (2027-01-17 to 19); hours
// goal 200. The usual week, Standard hours: personal Mon 2, Tue 3, Wed 2,
// Thu 1, Fri 2, Sat 4, Sun 1; work Mon 1, Wed 1, Fri 1, the rest 0. So a day
// is Mon 3, Tue 3, Wed 3, Thu 1, Fri 3, Sat 4, Sun 1 hours.
//   Phase 1 breaks: "PTO" 2026-12-15 to 2026-12-31 (by the month grid),
//     "Dentist" 2027-01-08 to 2027-01-08 (typed), then Dentist removed.
//   Phase 2 (refused): end before start (2027-01-10 to 2027-01-05), before the
//     start (2026-11-30 to 2026-12-03), after the exam (2027-01-25 to 27),
//     reaching the exam day (2027-01-19 to 20); then a good one is made.
//   Phase 3 (overlaps): "PTO" 2026-12-15 to 31, "Holidays" 2026-12-28 to
//     2027-01-02 (overlaps PTO), "Late" 2027-01-15 to 18 (overlaps the days
//     off).
//
// Where a result is read from. Never from what the probe typed: the sheet's
// own words on screen (its totals, its day list, its refusal), the date
// field's spoken name (aria-label), the focus as Tab moves it, the
// workspace's database file (<workspace>/.parallx/data.db: pages, databases,
// columns, rows) and Study's own database
// (<workspace>/.parallx/extensions/*/data.db, its st_plans table).
//
// What the probe holds on to (the builder keeps these, or the check fails):
//   - the sheet's totals say "Standard N h" (as today: "Floor … h, Standard
//     N h, Stretch … h")
//   - a control named "Add Break" (any words starting so: "Add Break",
//     "Add a Break", "Add Break or PTO") adds a break; it adds, in the sheet
//     (or in a small dialog over it, confirmed by Add, Save, Done or OK), a
//     text field for the break's name, two date fields (the kit's date field,
//     class px-pickfield, or an input of type date; the start before the end,
//     or named start/from and end/to/until), and a button named Remove or
//     Delete
//   - a typed date: the date field's calendar, once open, holds a text field
//     the date is typed into (YYYY-MM-DD) and Enter takes; or the date field
//     is itself a text field (the kit does neither today: A3 asks for it)
//   - Check Every Day: a control or heading with those words; its day lines
//     are elements of role row or listitem (or tr, li), one per date, each
//     naming its date (2026-12-15, Dec 15, December 15, 15 Dec or 12/15) and
//     no other date of the plan, its hours as "N h" ("N hours", "N hr");
//     a break day names the break and has no hours above 0; a study day has
//     its Standard hours and the word study or its phase's name; a day off has
//     the word rest or off and no hours above 0
//   - Create: a button named Create (or Create Plan), on the sheet or on the
//     Check Every Day step; a step reached by a button named Check Every Day,
//     Next, Continue or Review
//   - a refusal: a new line on the sheet, or the text of a role=alert in it,
//     naming the break (its name or the word break) and saying what is wrong
//     (end, start, before, after, exam, outside, within, between or plan)
//   - as they are today: the plan's Phases columns Kind, Start, End; Days
//     columns Date, Type, Planned; the Phases row "Days off" made by Days off
//     before the exam; a break made as a Phases row of Kind Rest titled with
//     its name; its days' Type Rest
//
// How the request is read where it leaves room (told to the builder):
//   - "no hours": Planned is 0 or empty; on the list, no "N h" above 0
//   - "does not count twice": the totals and the plan's Planned sum are the
//     Standard hours of the days in none of the breaks nor the days off; the
//     plan has one Days row a date; the list one line a date
//   - "outside the plan's dates": any day before the start or on or after
//     the exam
//   - "reachable and named": the Add Break control and each break's name
//     field, date fields and remove button take the focus by Tab from the
//     Name field, and each has a name (aria-label, aria-labelledby, a label,
//     or a button's words); the two breaks' remove buttons are named apart
//     (a screen reader hearing "Remove" twice cannot tell which)
//
// Not checked here: Floor and Stretch totals (they follow from Standard by
// the plan's own arithmetic, unit-tested); what Today shows on a break day
// (piece 4's probe); a real model (none is used).
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-breaks-acceptance'));
const ELECTRON = path.join(REPO, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const ONLY = (() => {
  const raw = String(process.env.PARALLX_PROBE_ONLY || '').trim();
  return raw ? new Set(raw.split(/[\s,]+/).filter(Boolean).map(Number)) : null;
})();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));
async function until(fn, ms = 5000, step = 100) {
  const end = Date.now() + ms;
  for (;;) {
    let v = null;
    try { v = await fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(step);
  }
}
function must(value, what) {
  if (!value) throw new Error(`could not find ${what}`);
  return value;
}

// ── The checks ────────────────────────────────────────────────────────────────
const results = [];
function record(id, label, ok, got) {
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 900)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${label}${ok && !detail ? '' : detail}`);
  results.push({ id, label, ok: !!ok });
}

// ── Dates and hours ─────────────────────────────────────────────────────────
const DAY_MS = 86400000;
const utc = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const addDays = (s, n) => new Date(utc(s) + n * DAY_MS).toISOString().slice(0, 10);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const weekdayOf = (s) => WEEKDAYS[(new Date(utc(s)).getUTCDay() + 6) % 7];
const dateOf = (v) => (typeof v === 'string' ? v.slice(0, 10) : '');
const range = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const SUBJECT = 'CAS Exam 7 (2027)';
const PLAN = 'Winter Block';
const START = '2026-12-07';
const EXAM = '2027-01-20';
const OFF = 3;
const GOAL = 200;
const PERSONAL = { Mon: 2, Tue: 3, Wed: 2, Thu: 1, Fri: 2, Sat: 4, Sun: 1 };
const WORK = { Mon: 1, Tue: 0, Wed: 1, Thu: 0, Fri: 1, Sat: 0, Sun: 0 };
const hoursOf = (d) => PERSONAL[weekdayOf(d)] + WORK[weekdayOf(d)];
const PLAN_DAYS = range(START, addDays(EXAM, -1));
const OFF_DAYS = range(addDays(EXAM, -OFF), addDays(EXAM, -1));
/** Standard over the plan with these dates at no hours (the days off always among them). */
const standardWithout = (dates) => { const skip = new Set([...OFF_DAYS, ...dates]); return PLAN_DAYS.filter((d) => !skip.has(d)).reduce((n, d) => n + hoursOf(d), 0); };
const B_PTO = { name: 'PTO', start: '2026-12-15', end: '2026-12-31' };
const B_DENTIST = { name: 'Dentist', start: '2027-01-08', end: '2027-01-08' };
const B_HOLIDAYS = { name: 'Holidays', start: '2026-12-28', end: '2027-01-02' };
const B_LATE = { name: 'Late', start: '2027-01-15', end: '2027-01-18' };
const datesOf = (b) => range(b.start, b.end);

/** The ways a day line may write a date: ISO, "Dec 15", "December 15", "15 Dec", "12/15". */
function dateRe(iso) {
  const y = iso.slice(0, 4); const m = Number(iso.slice(5, 7)); const d = Number(iso.slice(8, 10));
  const long = MONTHS[m - 1]; const short = long.slice(0, 3);
  return new RegExp(`(?:${esc(iso)}|\\b(?:${long}|${short})\\.?\\s+0?${d}(?!\\d)|(?<!\\d)0?${d}\\s+(?:${long}|${short})\\b|(?<![\\d/])0?${m}/0?${d}(?![\\d])(?:/${y})?)`, 'i');
}
const DATE_RES = new Map(PLAN_DAYS.map((d) => [d, dateRe(d)]));
const datesIn = (t) => PLAN_DAYS.filter((d) => DATE_RES.get(d).test(t));
const hoursIn = (t) => [...String(t).matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/gi)].map((m) => Number(m[1]));
/** "Tue, Dec 15, 2026" or "Tuesday, December 15, 2026" in a spoken name → 2026-12-15. */
function isoIn(words) {
  const m = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(String(words || ''));
  if (!m) return '';
  const mo = MONTHS.findIndex((x) => x.slice(0, 3).toLowerCase() === m[1].slice(0, 3).toLowerCase()) + 1;
  return `${m[3]}-${String(mo).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`;
}

// ── A fresh profile and a workspace ─────────────────────────────────────────
async function newRoot(name, from, workspace) {
  const dir = path.join(OUT, 'runs', name);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.rm(workspace, { recursive: true, force: true });
  await fs.mkdir(path.join(dir, 'app', 'data'), { recursive: true });
  if (from) await fs.cp(from, workspace, { recursive: true });
  await fs.mkdir(path.join(workspace, '.parallx'), { recursive: true });
  await fs.writeFile(path.join(workspace, '.parallx', 'ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  return { dir, workspace };
}

// ── The workspace's database files, read as the app left them ───────────────
const coreFile = (ws) => path.join(ws, '.parallx', 'data.db');
function sqlAll(file, sql, params = []) {
  if (!existsSync(file)) return [];
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return []; } finally { d.close(); }
}
const coreAll = (ws, sql, params = []) => sqlAll(coreFile(ws), sql, params);
const parse = (s) => { try { return JSON.parse(s); } catch { return s; } };
const pageCount = (ws) => Number((coreAll(ws, 'SELECT COUNT(*) AS n FROM pages WHERE is_archived = 0')[0] || {}).n || 0);
const pagesTitled = (ws, title) => coreAll(ws, 'SELECT id, title, parent_id FROM pages WHERE title = ? AND is_archived = 0 AND id NOT IN (SELECT id FROM databases)', [title]);
const databases = (ws, parentId) => coreAll(ws, 'SELECT d.id, p.title, p.parent_id FROM databases d JOIN pages p ON p.id = d.id WHERE p.is_archived = 0 AND p.parent_id = ? ORDER BY p.sort_order', [parentId]);
const columns = (ws, dbId) => coreAll(ws, 'SELECT id, name, type, config FROM database_properties WHERE database_id = ? ORDER BY sort_order', [dbId]).map((p) => ({ ...p, config: parse(p.config) }));
function rowsOf(ws, dbId) {
  const cols = columns(ws, dbId);
  const rows = coreAll(ws, 'SELECT p.id AS pageId, p.title FROM database_pages dp JOIN pages p ON p.id = dp.page_id WHERE dp.database_id = ? AND p.is_archived = 0 ORDER BY dp.sort_order, p.id', [dbId]);
  const by = new Map(rows.map((r) => [r.pageId, { ...r, values: {} }]));
  for (const v of coreAll(ws, 'SELECT page_id, property_id, value FROM page_property_values WHERE database_id = ?', [dbId])) {
    const r = by.get(v.page_id); const c = cols.find((x) => x.id === v.property_id);
    if (r && c) r.values[c.name] = parse(v.value);
  }
  return [...by.values()];
}
/** Study's own database: the st_plans rows, wherever Study keeps its file. */
function studyPlans(ws) {
  const dir = path.join(ws, '.parallx', 'extensions');
  let n = 0;
  try {
    for (const e of require_readdir(dir)) {
      const f = path.join(dir, e, 'data.db');
      n += Number((sqlAll(f, 'SELECT COUNT(*) AS n FROM st_plans')[0] || {}).n || 0);
    }
  } catch { /* no extensions folder yet */ }
  return n;
}
function require_readdir(dir) { return existsSync(dir) ? readdirSync(dir) : []; }
const studyHasFile = (ws) => require_readdir(path.join(ws, '.parallx', 'extensions')).some((e) => sqlAll(path.join(ws, '.parallx', 'extensions', e, 'data.db'), "SELECT name FROM sqlite_master WHERE name = 'st_subjects'").length > 0);
function planOf(ws, name = PLAN) {
  const subj = pagesTitled(ws, SUBJECT)[0] || null;
  const page = subj ? pagesTitled(ws, name).find((p) => p.parent_id === subj.id) || null : null;
  const under = page ? databases(ws, page.id) : [];
  const named = (t) => under.find((d) => norm(d.title) === t) || null;
  return { subj, page, plan: named('Plan'), week: named('Week'), phases: named('Phases'), days: named('Days') };
}
const wholePlan = (p) => !!(p.page && p.plan && p.week && p.phases && p.days);
function daysIn(ws, p) {
  return rowsOf(ws, p.days.id).map((r) => ({ title: r.title, date: dateOf(r.values.Date), type: r.values.Type ?? '', planned: num(r.values.Planned), phase: norm(Array.isArray(r.values.Phase) ? r.values.Phase.join(', ') : r.values.Phase) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
const phasesIn = (ws, p) => rowsOf(ws, p.phases.id).map((r) => ({ title: norm(r.title), kind: r.values.Kind ?? '', start: dateOf(r.values.Start), end: dateOf(r.values.End) }));
/** The plan as made: its days, one a date, and what each holds; problems in words. */
function madeAgainst(ws, p, breakDates) {
  const days = daysIn(ws, p);
  const problems = [];
  const seen = new Map();
  for (const d of days) seen.set(d.date, (seen.get(d.date) || 0) + 1);
  const twice = [...seen].filter(([, n]) => n > 1).map(([d]) => d);
  if (twice.length) problems.push(`dates twice: ${twice.join(', ')}`);
  const missing = PLAN_DAYS.filter((d) => !seen.has(d));
  if (missing.length) problems.push(`dates missing: ${missing.join(', ')}`);
  const offs = new Set([...breakDates, ...OFF_DAYS]);
  for (const d of days) {
    if (offs.has(d.date)) { if (d.type !== 'Rest' || d.planned > 0) problems.push(`${d.date}: ${d.type} ${d.planned} h, not Rest with no hours`); }
    else if (d.type !== 'Study' || d.planned !== hoursOf(d.date)) problems.push(`${d.date}: ${d.type} ${d.planned} h, not Study ${hoursOf(d.date)} h`);
  }
  const sum = days.reduce((n, d) => n + d.planned, 0);
  const want = standardWithout(breakDates);
  if (sum !== want) problems.push(`Planned adds to ${sum}, not ${want}`);
  return { problems, days: days.length, sum, want };
}

// ── The page ─────────────────────────────────────────────────────────────────
function installPageHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const CTL = 'input:not([type="hidden"]), textarea, select, button, [role="button"], [role="combobox"], [role="spinbutton"], [role="tab"], [contenteditable="true"], summary, a[href]';
  const isPicker = (n) => !!n.closest('.px-picker');
  /** The sheet (or a dialog over it): the last shown dialog that is not a date picker. */
  const form = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box, .st-sheet')).filter((n) => shown(n) && !isPicker(n)); return all.length ? all[all.length - 1] : null; };
  const nameOf = (n) => {
    const out = [];
    const by = n.getAttribute('aria-labelledby');
    if (by) out.push(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' '));
    out.push(n.getAttribute('aria-label'));
    if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l) out.push(l.textContent); }
    const wrap = n.closest('label'); if (wrap) out.push(wrap.textContent);
    if (/^(BUTTON|SUMMARY|A)$/.test(n.tagName) || /^(button|tab)$/.test(n.getAttribute('role') || '')) out.push(n.textContent);
    out.push(n.getAttribute('title'));
    return out.map(norm).find(Boolean) || '';
  };
  const point = (n) => {
    for (let a = n.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (!(/(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight)) continue;
      const r = n.getBoundingClientRect(); const b = a.getBoundingClientRect();
      const cy = r.y + r.height / 2;
      if (cy < b.top + 4 || cy > b.bottom - 4) a.scrollTop += cy - (b.top + b.height / 2);
    }
    let r = n.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); }
    // A field can sit inside the window and inside its scroller's box yet still be covered,
    // e.g. by a sheet's fixed footer laid over the scrolling body. Where the element has a
    // scrolling ancestor and the centre point does not land on it, centre it in that scroller.
    const scroller = (() => { for (let a = n.parentElement; a && a !== document.documentElement; a = a.parentElement) { const cs = getComputedStyle(a); if ((/(auto|scroll)/.test(cs.overflowY) && a.scrollHeight > a.clientHeight) || (/(auto|scroll)/.test(cs.overflowX) && a.scrollWidth > a.clientWidth)) return a; } return null; })();
    const lands = (q) => { const x = q.x + q.width / 2, y = q.y + q.height / 2; if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false; const h = document.elementFromPoint(x, y); return !!h && (h === n || n.contains(h)); };
    if (scroller && !lands(r)) { n.scrollIntoView({ block: 'center', inline: 'center' }); r = n.getBoundingClientRect(); }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  let nextK = 1;
  const keyOf = (n) => { if (!n.dataset.pk) n.dataset.pk = String(nextK++); return n.dataset.pk; };
  const info = (n, withPoint = true) => ({
    k: keyOf(n), tag: n.tagName, type: (n.getAttribute('type') || '').toLowerCase(), role: n.getAttribute('role') || '', name: nameOf(n),
    cls: String(n.className || ''), haspopup: n.getAttribute('aria-haspopup') || '', disabled: !!n.disabled || n.getAttribute('aria-disabled') === 'true',
    value: n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' ? n.value : norm(n.textContent), ...(withPoint ? point(n) : {}),
  });
  const seen = (root) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !shown(n)) return;
      const block = !/^inline/.test(getComputedStyle(n).display) || n.tagName === 'BR';
      if (block) out.push('\n');
      if (n.tagName === 'SELECT') out.push(` ${norm(n.selectedOptions[0]?.textContent)} `);
      else if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `);
      else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    if (root) walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean);
  };
  window.__sb = {
    formOpen: () => !!form(),
    formLabel: () => { const f = form(); return f ? norm(f.getAttribute('aria-label') || '') : ''; },
    lines: () => seen(form()),
    text: () => { const f = form(); return f ? String(f.innerText || '') : ''; },
    alerts: () => { const f = form(); return f ? Array.from(f.querySelectorAll('[role="alert"]')).filter(shown).map((n) => norm(n.textContent)).filter(Boolean) : []; },
    /** Every control of the sheet that a person can see. */
    controls: () => { const f = form(); return f ? Array.from(f.querySelectorAll(CTL)).filter(shown).map((n) => info(n, false)) : []; },
    find(source, flags) { const f = form(); if (!f) return []; const re = new RegExp(source, flags); return Array.from(f.querySelectorAll(CTL)).filter((n) => shown(n) && re.test(nameOf(n))).map((n) => info(n)); },
    /** A field of the sheet by the start of its name. */
    field(source, flags) {
      const f = form(); if (!f) return null;
      const re = new RegExp(source, flags);
      const n = Array.from(f.querySelectorAll('input:not([type="hidden"]), textarea, select, button[aria-haspopup], [role="combobox"]')).find((x) => shown(x) && re.test(nameOf(x)));
      return n ? info(n) : null;
    },
    at: (k) => { const n = document.querySelector(`[data-pk="${k}"]`); return n && shown(n) ? info(n) : null; },
    focusKey: () => { const a = document.activeElement; return a && a !== document.body ? { k: a.dataset.pk || '', name: nameOf(a), tag: a.tagName, label: norm(a.getAttribute('aria-label') || '') } : null; },
    pickerOpen: () => Array.from(document.querySelectorAll('.px-picker, [role="dialog"]')).some((n) => shown(n) && (n.classList.contains('px-picker') || !!n.querySelector('[role="grid"]')) && n !== form()),
    pickerInput: () => {
      const pop = Array.from(document.querySelectorAll('.px-picker, [role="dialog"]')).filter((n) => shown(n) && n !== form() && (n.classList.contains('px-picker') || n.querySelector('[role="grid"]'))).pop();
      const inp = pop ? Array.from(pop.querySelectorAll('input:not([type="hidden"])')).find(shown) : null;
      return inp ? info(inp) : null;
    },
    /** The day lines: elements of role row or listitem (or tr, li) in the sheet, each with its words. */
    dayRows: () => { const f = form(); return f ? Array.from(f.querySelectorAll('[role="row"], [role="listitem"], tr, li')).filter(shown).map((n) => norm(n.innerText || n.textContent)) : []; },
    hasWords: (source, flags) => { const f = form(); if (!f) return false; const re = new RegExp(source, flags); return seen(f).some((l) => re.test(l)) || Array.from(f.querySelectorAll('[aria-label]')).some((n) => re.test(n.getAttribute('aria-label'))); },
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
const STUDY = 'parallx-community.study';
const ZONE = 'America/Chicago';
const pageErrors = [];
let shotN = 0;
async function launch(dir, workspace) {
  const appRoot = path.join(dir, 'app');
  await fs.writeFile(path.join(appRoot, 'data', 'last-workspace.json'), JSON.stringify({ path: workspace }));
  const extDir = path.join(appRoot, 'ext');
  if (!existsSync(extDir)) {
    await fs.mkdir(extDir, { recursive: true });
    for (const d of await fs.readdir(path.join(REPO, 'ext'), { withFileTypes: true })) if (d.isDirectory()) await fs.symlink(path.join(REPO, 'ext', d.name), path.join(extDir, d.name), 'junction');
  }
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  Object.assign(env, { PARALLX_TEST_MODE: '1', PARALLX_RENDERER_PORT: '0', PARALLX_APP_ROOT: appRoot, PARALLX_USER_DATA: path.join(appRoot, 'data', 'chromium-cache'), TZ: ZONE });
  const args = process.getuid?.() === 0 ? ['--no-sandbox', '.', '--mute-audio', '--disable-gpu'] : ['.', '--mute-audio', '--disable-gpu'];
  const app = await electron.launch({ executablePath: ELECTRON, args, cwd: REPO, env, timeout: 90_000 });
  const page = await app.firstWindow();
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await page.waitForTimeout(1_200);
  const on = await page.evaluate(async (id) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true); return true; } catch (e) { return String(e); } }, STUDY);
  if (on !== true) throw new Error(`Study could not be turned on: ${on}`);
  await page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('study.newPlan'); } catch { return false; } }, null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(installPageHelpers);
  return { app, page };
}

function makeSession({ dir, workspace }) {
  const S = {
    dir, workspace, app: null, page: null,
    async open() { const a = await launch(dir, workspace); S.app = a.app; S.page = a.page; },
    async close() { try { await S.app?.close(); } catch { /* gone */ } S.app = null; S.page = null; },
    cmd: (id, ...args) => S.page.evaluate(async ({ id, args }) => {
      const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
      try { const r = await svc.executeCommand(id, ...args); return { ok: true, r: r === undefined ? null : (typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r) }; } catch (e) { return { ok: false, e: String((e && e.message) || e) }; }
    }, { id, args }),
    run: (id, ...args) => { void S.page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); },
    shot: async (name) => { try { const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    ev: (fn, arg) => S.page.evaluate(fn, arg),
    sb: (name, ...a) => S.page.evaluate(({ name, a }) => window.__sb[name](...a), { name, a }),
    find: (re) => S.sb('find', re.source, re.flags),
    field: (re) => S.sb('field', re.source, re.flags),
    click: (pt) => S.page.mouse.click(pt.x, pt.y),
    key: (k) => S.page.keyboard.press(k),
  };
  return S;
}

// ── Steps a person takes ────────────────────────────────────────────────────
const PF = {
  name: /^(plan )?name\b/i, exam: /^exam( date)?\b/i, start: /^start( date)?\b/i, goal: /^hours goal\b/i, off: /^days off\b/i,
  day: (d, account) => new RegExp(`^(?=.*\\b${d}(?:${{ Mon: 'day', Tue: 'sday', Wed: 'nesday', Thu: 'rsday', Fri: 'day', Sat: 'urday', Sun: 'day' }[d]})?\\b)(?=.*\\b${account}\\b)`, 'i'),
};
const isDateField = (c) => /\bpx-pickfield\b/.test(c.cls) || (c.tag === 'BUTTON' && /dialog|grid|true/.test(c.haspopup)) || (c.tag === 'INPUT' && c.type === 'date');
const isTextField = (c) => (c.tag === 'INPUT' && /^(|text|search)$/.test(c.type) && !/\bpx-pickfield\b/.test(c.cls)) || c.tag === 'TEXTAREA';

/** Type into a text field, with the mouse to reach it and the keys. */
async function typeInto(S, ctl, value) {
  await S.click(ctl);
  await S.key('Control+A');
  await S.page.keyboard.type(String(value));
  await sleep(60);
}
/**
 * Set a date field to `iso`: a text input is typed into; the app's date field
 * is opened (a click, or Enter with `byKeys`) and the date typed when its
 * popup offers a field (`typed`), else walked to in the month grid with the
 * arrow and page keys, then Enter. Returns how it was set, and the date the
 * field now speaks.
 */
async function setDate(S, k, iso, { typed = false, byKeys = false } = {}) {
  let c = must(await S.sb('at', k), `the date field ${k}`);
  if (c.tag === 'INPUT' && c.type === 'date') { await S.page.locator(`[data-pk="${k}"]`).fill(iso); return { how: 'native', got: iso }; }
  if (c.tag === 'INPUT' || c.tag === 'TEXTAREA') { await typeInto(S, c, iso); await S.key('Tab'); await sleep(150); return { how: 'typed in the field', got: isoIn((await S.sb('at', k))?.name) || (await S.sb('at', k))?.value }; }
  if (byKeys) { await S.page.locator(`[data-pk="${k}"]`).focus(); await S.key('Enter'); } else await S.click(c);
  must(await until(() => S.sb('pickerOpen'), 3000, 60), `the calendar of the date field "${c.name}"`);
  await sleep(150);
  let how = 'grid';
  const inp = await S.sb('pickerInput');
  if (typed && inp) {
    await S.click(inp); await S.key('Control+A'); await S.page.keyboard.type(iso); await S.key('Enter');
    how = 'typed in the calendar';
  } else {
    for (let i = 0; i < 400; i++) {
      const f = await S.sb('focusKey');
      const at = isoIn(f?.label || f?.name);
      if (!at) throw new Error(`the calendar's focus is not on a day (${JSON.stringify(f)})`);
      if (at === iso) break;
      const gap = Math.round((utc(iso) - utc(at)) / DAY_MS);
      await S.key(gap > 40 ? 'PageDown' : gap < -40 ? 'PageUp' : gap >= 7 ? 'ArrowDown' : gap <= -7 ? 'ArrowUp' : gap > 0 ? 'ArrowRight' : 'ArrowLeft');
      await sleep(25);
    }
    await S.key('Enter');
  }
  await until(async () => !(await S.sb('pickerOpen')), 2000, 50);
  await sleep(150);
  c = await S.sb('at', k);
  return { how, got: isoIn(c?.name) || isoIn(c?.value) || '' };
}

async function openSheet(S) {
  S.run('study.newPlan', SUBJECT);
  must(await until(async () => (await S.sb('formOpen')) && (await S.field(PF.exam)), 10_000, 80), 'the New Plan sheet after study.newPlan');
  await sleep(500);
}
async function fillSheet(S) {
  const put = async (re, value, what) => {
    const f = must(await S.field(re), what);
    if (isDateField(f)) { const r = await setDate(S, f.k, String(value)); if (r.got !== value) throw new Error(`${what}: set to ${value}, it says ${r.got}`); }
    else await typeInto(S, f, value);
  };
  await put(PF.name, PLAN, 'the Name field');
  await put(PF.exam, EXAM, 'the Exam date field');
  await put(PF.start, START, 'the Start date field');
  await put(PF.goal, GOAL, 'the Hours goal field');
  await put(PF.off, OFF, 'the Days off before the exam field');
  for (const d of WEEKDAYS) {
    await put(PF.day(d, 'Personal'), PERSONAL[d], `the personal hours of ${d}`);
    await put(PF.day(d, 'Work'), WORK[d], `the work hours of ${d}`);
  }
  await sleep(300);
}
/** The Standard total the sheet says, or null. */
async function standardSaid(S) {
  const t = await S.sb('text');
  const m = /Standard\s+(\d+(?:\.\d+)?)\s*h\b/i.exec(t);
  return m ? Number(m[1]) : null;
}
const ADD = /^add (a )?break\b/i;
/**
 * Add a break, as a person: the Add Break control (by Tab and Enter with
 * `byKeys`, else a click), then its name typed and its dates set. Returns the
 * break's controls { name, start, end, remove } (their keys), and how the
 * dates were set.
 */
async function addBreak(S, b, { byKeys = false, typed = false } = {}) {
  const before = new Set((await S.sb('controls')).map((c) => c.k));
  const add = (await S.find(ADD)).find((c) => !c.disabled);
  if (!add) throw new Error(`no Add Break control on the sheet (its buttons: ${(await S.sb('controls')).filter((c) => c.tag === 'BUTTON').map((c) => c.name).join(' / ').slice(0, 300)})`);
  if (byKeys) {
    let reached = false;
    for (let i = 0; i < 80 && !reached; i++) { await S.key('Tab'); const f = await S.sb('focusKey'); reached = f && f.k === add.k; }
    if (!reached) throw new Error('Tab never reached the Add Break control');
    await S.key('Enter');
  } else await S.click(add);
  await sleep(400);
  const label = await S.sb('formLabel');
  const fresh = (await S.sb('controls')).filter((c) => !before.has(c.k));
  const text = fresh.find(isTextField);
  const dates = fresh.filter(isDateField);
  if (!text || dates.length < 2) throw new Error(`Add Break gave no name field and two date fields (new controls: ${fresh.map((c) => `${c.tag}:${c.name}`).join(' / ').slice(0, 300)})`);
  const start = dates.find((c) => /\b(start|from|begin|first)\b/i.test(c.name)) || dates[0];
  const end = dates.find((c) => c !== start && /\b(end|to|until|last|through)\b/i.test(c.name)) || dates.find((c) => c !== start);
  // The listing carries no position: the field is read again where it is on screen before it is clicked.
  await typeInto(S, must(await S.sb('at', text.k), 'the break\'s name field on screen'), b.name);
  const s1 = await setDate(S, start.k, b.start, { typed, byKeys });
  const s2 = await setDate(S, end.k, b.end, { typed, byKeys });
  // A small dialog over the sheet: confirmed.
  if ((await S.sb('formLabel')) !== label || !(await S.find(/^create( plan)?$/i)).length) {
    const ok = (await S.find(/^(add|save|done|ok)\b/i)).find((c) => !c.disabled && !ADD.test(c.name));
    if (ok) { await S.click(ok); await sleep(400); }
  }
  const after = (await S.sb('controls')).filter((c) => !before.has(c.k));
  const remove = after.find((c) => /\b(remove|delete)\b/i.test(c.name));
  return { add, name: text.k, start: start.k, end: end.k, remove: remove ? remove.k : null, how: [s1.how, s2.how], got: [s1.got, s2.got], controls: after };
}
/** Create: on the sheet, or after the Check Every Day step. Returns what was pressed. */
async function pressCreate(S) {
  const pressed = [];
  for (let i = 0; i < 3; i++) {
    const create = (await S.find(/^create( plan)?$/i)).find((c) => !c.disabled);
    if (create) { await S.click(create); pressed.push('Create'); return pressed; }
    const step = (await S.find(/^(check every day|next|continue|review)\b/i)).find((c) => !c.disabled);
    if (!step) { pressed.push('no Create'); return pressed; }
    await S.click(step); pressed.push(step.name); await sleep(700);
  }
  return pressed;
}
/** Open Check Every Day: its control, if there is one. True when the sheet shows those words. */
async function openCheck(S) {
  const c = (await S.find(/^check every day\b/i)).find((x) => !x.disabled);
  if (c) { await S.click(c); await sleep(800); }
  return S.sb('hasWords', 'check every day', 'i');
}
/**
 * The day list against the plan: one line a date; a break day names its
 * break and has no hours; a day off says rest/off and has no hours; a study
 * day its hours and "study" or its phase.
 */
async function dayListAgainst(S, breaks) {
  const rows = (await S.sb('dayRows')).filter((t) => datesIn(t).length === 1);
  const problems = [];
  const lineOf = {};
  for (const d of PLAN_DAYS) {
    const mine = rows.filter((t) => datesIn(t)[0] === d);
    if (mine.length !== 1) { problems.push(`${d}: ${mine.length} lines`); continue; }
    const t = mine[0]; lineOf[d] = t;
    const hrs = hoursIn(t);
    const br = breaks.find((b) => d >= b.start && d <= b.end);
    if (OFF_DAYS.includes(d) && !br) {
      if (!/\b(rest|off)\b/i.test(t) || hrs.some((h) => h > 0)) problems.push(`${d} (a day off): "${t.slice(0, 80)}"`);
    } else if (br) {
      const named = breaks.filter((b) => d >= b.start && d <= b.end).some((b) => new RegExp(`\\b${esc(b.name)}\\b`, 'i').test(t));
      if (!named || hrs.some((h) => h > 0) || /\bstudy\b/i.test(t)) problems.push(`${d} (${br.name}): "${t.slice(0, 80)}"`);
    } else if (!hrs.includes(hoursOf(d)) || !/\bstudy\b|start to exam/i.test(t)) problems.push(`${d} (study, ${hoursOf(d)} h): "${t.slice(0, 80)}"`);
  }
  return { ok: problems.length === 0, problems, lines: rows.length, sample: [lineOf[PLAN_DAYS[0]], lineOf[B_PTO.start], lineOf[OFF_DAYS[0]]].filter(Boolean) };
}
/** Wait for the plan's Days to hold every date; null when Create made nothing. */
async function waitMade(S) {
  return until(() => { const p = planOf(S.workspace); return wholePlan(p) && daysIn(S.workspace, p).length >= PLAN_DAYS.length ? p : null; }, 30_000, 200);
}

// ── The phases ───────────────────────────────────────────────────────────────
const PHASES = [];
const phase = (n, title, checks, fn) => PHASES.push({ n, title, checks, fn });
async function check(c, id, fn) {
  try { const [ok, got] = await fn(); c(id, ok, got); } catch (err) { c(id, false, `stopped: ${String((err && err.message) || err).split('\n')[0].slice(0, 300)}`); }
}

phase(0, 'The ground the checks stand on (the app as it is today; none of it is new)', {
  '0.1': 'the New Plan sheet opens on the subject with Name, Exam date, Start date, Hours goal, Days off before the exam and the usual week; filled, its totals say Standard 107 h (the week over 2026-12-07..2027-01-19 less the 3 days off)',
  '0.2': 'nothing is made while the sheet is open: no plan in Study\'s database, no new canvas page',
  '0.3': 'Create makes "Winter Block": 44 Days rows, one a date; the 3 days off Rest with no hours, the rest Study with the week\'s hours (Planned adds to 107); Phases has "Days off" Rest 2027-01-17..19',
}, async (S, c) => {
  const ws = S.workspace;
  const pages0 = pageCount(ws);
  await check(c, '0.1', async () => {
    await openSheet(S);
    await fillSheet(S);
    const said = await standardSaid(S);
    await S.shot('ground-sheet');
    return [said === standardWithout([]), { said, want: standardWithout([]) }];
  });
  await check(c, '0.2', async () => {
    await sleep(1500);
    return [studyHasFile(ws) && studyPlans(ws) === 0 && pageCount(ws) === pages0, { plans: studyPlans(ws), pages: [pages0, pageCount(ws)] }];
  });
  await check(c, '0.3', async () => {
    const pressed = await pressCreate(S);
    const p = must(await waitMade(S), `the plan "${PLAN}" made by Create (${pressed.join(' > ')})`);
    await sleep(1500);
    const m = madeAgainst(ws, p, []);
    const off = phasesIn(ws, p).find((x) => x.title === 'Days off');
    const offOk = !!off && off.kind === 'Rest' && off.start === OFF_DAYS[0] && off.end === OFF_DAYS[OFF_DAYS.length - 1];
    return [m.problems.length === 0 && offOk, { problems: m.problems.slice(0, 6), days: m.days, sum: m.sum, daysOff: off || 'none' }];
  });
});

phase(1, 'Breaks on the sheet, the totals, every day checked, and the plan made (A, B, C, E)', {
  A1: 'an Add Break control on the sheet, reached by Tab and pressed with Enter, adds a break: a name field, a start and an end date field (the app\'s date field), and a Remove button',
  A2: 'the first break "PTO" takes its dates by the calendar\'s keys: its date fields say 2026-12-15 and 2026-12-31',
  A3: 'a second break "Dentist" (one day, 2027-01-08) is added by the mouse, its date typed into the date field; both breaks are on the sheet at once',
  A4: 'the Add Break control and each break\'s name field, date fields and Remove button take the focus by Tab and have names; the two Remove buttons are named apart',
  A5: 'Remove on "Dentist" takes it off the sheet, and "PTO" stays',
  B1: 'with "PTO" added the sheet\'s Standard total drops by exactly its days\' hours (107 to 64)',
  B2: 'with "Dentist" added too it drops by its 3 hours more (to 61); with Dentist removed it is back to 64',
  C1: 'Check Every Day shows the plan a line a day, 44 lines: the PTO days as PTO with no hours, the days off as rest with no hours, each study day "study" or its phase with its hours',
  C2: 'nothing is made before Create: no plan in Study\'s database, no new canvas page, with the breaks on the sheet and every day shown',
  E1: 'after Create, Phases has a row "PTO" of Kind Rest, 2026-12-15 to 2026-12-31, and no "Dentist" row',
  E2: 'Days has each date once; the PTO days and the days off are Rest with no planned hours, every other day Study with its hours (Planned adds to 64)',
  E3: 'the days off before the exam still work alongside: Phases "Days off" Rest 2027-01-17..19',
}, async (S, c) => {
  const ws = S.workspace;
  const pages0 = pageCount(ws);
  await openSheet(S);
  await fillSheet(S);
  const base = await standardSaid(S);
  let pto = null; let dentist = null;
  await check(c, 'A1', async () => {
    const nameField = must(await S.field(PF.name), 'the Name field');
    await S.click(nameField);
    pto = await addBreak(S, B_PTO, { byKeys: true });
    return [!!pto.remove, { name: pto.name, start: pto.start, end: pto.end, remove: pto.remove, controls: pto.controls.map((x) => x.name) }];
  });
  await check(c, 'A2', async () => {
    must(pto, 'the break "PTO"');
    return [pto.got[0] === B_PTO.start && pto.got[1] === B_PTO.end && /calendar|grid/.test(pto.how.join()), { how: pto.how, says: pto.got }];
  });
  const withPto = await standardSaid(S).catch(() => null);
  c('B1', !!pto && base === standardWithout([]) && withPto === standardWithout(datesOf(B_PTO)), { before: base, withPto, want: standardWithout(datesOf(B_PTO)) });
  await S.shot('one-break');
  await check(c, 'A3', async () => {
    must(pto, 'the break "PTO"');
    dentist = await addBreak(S, B_DENTIST, { typed: true });
    const text = await S.sb('text');
    const names = (await S.sb('controls')).filter(isTextField).map((x) => x.value);
    return [dentist.got[0] === B_DENTIST.start && dentist.got[1] === B_DENTIST.end && /typed/.test(dentist.how.join()) && names.includes('PTO') && names.includes('Dentist'), { how: dentist.how, says: dentist.got, nameFields: names.filter(Boolean), sheetSays: /Dentist/.test(text) }];
  });
  const withBoth = await standardSaid(S).catch(() => null);
  await S.shot('two-breaks');
  await check(c, 'A4', async () => {
    must(pto && dentist, 'the two breaks');
    const keys = [pto.add.k, pto.name, pto.start, pto.end, pto.remove, dentist.name, dentist.start, dentist.end, dentist.remove].filter(Boolean);
    const named = await Promise.all(keys.map((k) => S.sb('at', k)));
    const unnamed = named.filter((x) => !x || !x.name).map((x, i) => (x ? `${x.tag} ${keys[i]}` : `gone ${keys[i]}`));
    const nameField = must(await S.field(PF.name), 'the Name field');
    await S.click(nameField);
    const reached = new Set();
    for (let i = 0; i < 120; i++) { await S.key('Tab'); const f = await S.sb('focusKey'); if (f?.k) reached.add(f.k); }
    const missed = keys.filter((k) => !reached.has(k)).map((k) => named[keys.indexOf(k)]?.name || k);
    const r1 = named[keys.indexOf(pto.remove)]?.name; const r2 = named[keys.indexOf(dentist.remove)]?.name;
    return [keys.length === 9 && unnamed.length === 0 && missed.length === 0 && !!r1 && !!r2 && norm(r1).toLowerCase() !== norm(r2).toLowerCase(), { controls: keys.length, unnamed, notReachedByTab: missed, removeNames: [r1, r2] }];
  });
  await check(c, 'A5', async () => {
    must(dentist && dentist.remove, 'the Remove button of "Dentist"');
    await S.click(must(await S.sb('at', dentist.remove), 'the Remove button of "Dentist"'));
    await sleep(500);
    const names = (await S.sb('controls')).filter(isTextField).map((x) => x.value);
    return [!names.includes('Dentist') && names.includes('PTO') && !(await S.sb('at', dentist.start)), { nameFields: names.filter(Boolean) }];
  });
  const afterRemove = await standardSaid(S).catch(() => null);
  c('B2', !!dentist && withBoth === standardWithout([...datesOf(B_PTO), ...datesOf(B_DENTIST)]) && afterRemove === standardWithout(datesOf(B_PTO)), { withBoth, wantBoth: standardWithout([...datesOf(B_PTO), ...datesOf(B_DENTIST)]), afterRemove, wantAfter: standardWithout(datesOf(B_PTO)) });
  await check(c, 'C1', async () => {
    const shown = await openCheck(S);
    await S.shot('check-every-day');
    const l = await dayListAgainst(S, [B_PTO]);
    return [shown && l.ok, { checkEveryDayOnSheet: shown, lines: l.lines, problems: l.problems.slice(0, 6), sample: l.sample }];
  });
  await check(c, 'C2', async () => {
    await sleep(1500);
    return [!!pto && studyPlans(ws) === 0 && pageCount(ws) === pages0 && (await S.sb('formOpen')), { plans: studyPlans(ws), pages: [pages0, pageCount(ws)], sheetOpen: await S.sb('formOpen') }];
  });
  const pressed = await pressCreate(S);
  const p = await waitMade(S);
  if (p) await sleep(1500);
  await check(c, 'E1', async () => {
    must(p, `the plan made by Create (${pressed.join(' > ')})`);
    const ph = phasesIn(ws, p);
    const row = ph.find((x) => x.title === 'PTO');
    return [!!row && row.kind === 'Rest' && row.start === B_PTO.start && row.end === B_PTO.end && !ph.some((x) => x.title === 'Dentist'), { phases: ph }];
  });
  await check(c, 'E2', async () => {
    must(p, 'the plan made by Create');
    const m = madeAgainst(ws, p, datesOf(B_PTO));
    return [!!pto && m.problems.length === 0, { problems: m.problems.slice(0, 6), days: m.days, sum: m.sum, want: m.want }];
  });
  await check(c, 'E3', async () => {
    must(p, 'the plan made by Create');
    const off = phasesIn(ws, p).find((x) => x.title === 'Days off');
    const days = daysIn(ws, p).filter((d) => OFF_DAYS.includes(d.date));
    return [!!pto && !!off && off.kind === 'Rest' && off.start === OFF_DAYS[0] && off.end === OFF_DAYS[OFF_DAYS.length - 1] && days.length === OFF && days.every((d) => d.type === 'Rest' && d.planned === 0), { daysOff: off || 'none', days: days.map((d) => `${d.date} ${d.type} ${d.planned}`) }];
  });
});

const WRONG = [
  { id: 'D1', b: { name: 'Backwards', start: '2027-01-10', end: '2027-01-05' }, what: 'its end before its start (2027-01-10 to 2027-01-05)' },
  { id: 'D2', b: { name: 'Early', start: '2026-11-30', end: '2026-12-03' }, what: 'before the plan\'s start (2026-11-30 to 2026-12-03)' },
  { id: 'D3', b: { name: 'Trip', start: '2027-01-25', end: '2027-01-27' }, what: 'after the exam (2027-01-25 to 2027-01-27)' },
  { id: 'D4', b: { name: 'Edge', start: '2027-01-19', end: '2027-01-20' }, what: 'reaching the exam day (2027-01-19 to 2027-01-20)' },
];
phase(2, 'A wrong break refused in words, nothing made (D)', {
  ...Object.fromEntries(WRONG.map((w) => [w.id, `a break ${w.what} is refused at Create in words naming the break and what is wrong; no plan in Study's database, no new canvas page`])),
  D5: 'the same break set right (2027-01-05 to 2027-01-10) is then made: Create makes the plan with a Rest phase "Backwards" on those dates',
}, async (S, c) => {
  const ws = S.workspace;
  const pages0 = pageCount(ws);
  await openSheet(S);
  await fillSheet(S);
  let br = null;
  for (const w of WRONG) {
    await check(c, w.id, async () => {
      if (!br) br = await addBreak(S, w.b);
      else {
        // The same break row, its name and dates set again.
        if (!(await S.sb('at', br.name))) { const back = (await S.find(/^(back|edit)\b/i)).find((x) => !x.disabled); if (back) { await S.click(back); await sleep(600); } }
        await typeInto(S, must(await S.sb('at', br.name), 'the break\'s name field'), w.b.name);
        // Out of order dates are set end first when the start would pass the end.
        const s = await setDate(S, br.start, w.b.start); const e = await setDate(S, br.end, w.b.end);
        br.got = [s.got, e.got];
      }
      const before = new Set(await S.sb('lines'));
      await sleep(200);
      const pressed = await pressCreate(S);
      await sleep(2500);
      const fresh = [...(await S.sb('lines')).filter((l) => !before.has(l)), ...(await S.sb('alerts'))];
      const said = fresh.find((l) => new RegExp(`\\b(${esc(w.b.name)}|breaks?)\\b`, 'i').test(l) && /\b(end|ends|start|starts|before|after|exam|outside|within|between|plan)\b/i.test(l)) || '';
      const nothing = studyPlans(ws) === 0 && pageCount(ws) === pages0;
      if (w.id === 'D1') await S.shot('refused');
      return [br.got[0] === w.b.start && br.got[1] === w.b.end && !!said && nothing && (await S.sb('formOpen')), { datesSet: br.got, pressed, said: said || fresh.slice(0, 4), plans: studyPlans(ws), pages: [pages0, pageCount(ws)] }];
    });
  }
  await check(c, 'D5', async () => {
    must(br, 'the break row');
    if (!(await S.sb('at', br.name))) { const back = (await S.find(/^(back|edit)\b/i)).find((x) => !x.disabled); if (back) { await S.click(back); await sleep(600); } }
    await typeInto(S, must(await S.sb('at', br.name), 'the break\'s name field'), 'Backwards');
    await setDate(S, br.start, '2027-01-05'); await setDate(S, br.end, '2027-01-10');
    const pressed = await pressCreate(S);
    const p = must(await waitMade(S), `the plan made by Create (${pressed.join(' > ')})`);
    await sleep(1500);
    const row = phasesIn(ws, p).find((x) => x.title === 'Backwards');
    const m = madeAgainst(ws, p, range('2027-01-05', '2027-01-10'));
    return [!!row && row.kind === 'Rest' && row.start === '2027-01-05' && row.end === '2027-01-10' && m.problems.length === 0, { row: row || 'none', problems: m.problems.slice(0, 4) }];
  });
});

phase(3, 'Overlapping breaks and days off counted once (F)', {
  F1: 'with "PTO" (12-15..12-31) and "Holidays" (12-28..01-02, overlapping it) the sheet\'s Standard total is the week less the days in either, once (107 to 57)',
  F2: 'with "Late" (01-15..01-18, overlapping the days off 01-17..19) too, only its days not already off come off (to 50)',
  F3: 'Check Every Day has one line a date (44), the overlapping days shown as a break with no hours',
  F4: 'the plan made has one Days row a date, every day in a break or off Rest with no hours, and Planned adds to 50; Phases has "PTO", "Holidays" and "Late" as Rest rows with their dates',
}, async (S, c) => {
  const ws = S.workspace;
  await openSheet(S);
  await fillSheet(S);
  const all = [B_PTO, B_HOLIDAYS, B_LATE];
  const union = [...new Set(all.flatMap(datesOf))];
  await check(c, 'F1', async () => {
    await addBreak(S, B_PTO);
    await addBreak(S, B_HOLIDAYS);
    const said = await standardSaid(S);
    const want = standardWithout([...datesOf(B_PTO), ...datesOf(B_HOLIDAYS)]);
    const twice = standardWithout([]) - datesOf(B_PTO).reduce((n, d) => n + hoursOf(d), 0) - datesOf(B_HOLIDAYS).reduce((n, d) => n + hoursOf(d), 0);
    return [said === want, { said, want, ifCountedTwice: twice }];
  });
  await check(c, 'F2', async () => {
    await addBreak(S, B_LATE);
    const said = await standardSaid(S);
    await S.shot('overlapping-breaks');
    return [said === standardWithout(union), { said, want: standardWithout(union) }];
  });
  await check(c, 'F3', async () => {
    const shown = await openCheck(S);
    const l = await dayListAgainst(S, all);
    return [shown && l.ok, { checkEveryDayOnSheet: shown, lines: l.lines, problems: l.problems.slice(0, 6) }];
  });
  await check(c, 'F4', async () => {
    const pressed = await pressCreate(S);
    const p = must(await waitMade(S), `the plan made by Create (${pressed.join(' > ')})`);
    await sleep(1500);
    const m = madeAgainst(ws, p, union);
    const ph = phasesIn(ws, p);
    const rows = all.map((b) => { const r = ph.find((x) => x.title === b.name); return !!r && r.kind === 'Rest' && r.start === b.start && r.end === b.end; });
    return [m.problems.length === 0 && rows.every(Boolean), { problems: m.problems.slice(0, 6), sum: m.sum, want: m.want, phases: ph }];
  });
});

// ── The workspace the phases start from: made by the app, once ──────────────
const BASE_WORKSPACE = path.join(OUT, 'runs', 'workspace');
async function makeBase() {
  const S = makeSession(await newRoot('base-made', null, BASE_WORKSPACE));
  try {
    await S.open();
    const r = await S.cmd('study.newSubject', { name: SUBJECT });
    if (!r.ok) throw new Error(`study.newSubject: ${r.e}`);
    must(await until(() => pagesTitled(S.workspace, SUBJECT).length && studyHasFile(S.workspace), 15_000, 200), `the subject "${SUBJECT}" made`);
    console.log(`[probe] the base workspace was made by the app: the subject "${SUBJECT}" (zone ${ZONE})`);
    await sleep(2000);
  } finally {
    await S.close();
  }
  const snapshot = path.join(OUT, 'runs', 'base-snapshot');
  await fs.rm(snapshot, { recursive: true, force: true });
  await fs.cp(BASE_WORKSPACE, snapshot, { recursive: true });
  await fs.rename(BASE_WORKSPACE, path.join(OUT, 'runs', 'base-made', 'workspace-after')).catch(() => {});
  return snapshot;
}

async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  await fs.rm(path.join(OUT, 'runs'), { recursive: true, force: true });
  const t0 = Date.now();
  let snapshot = null; let baseFailed = '';
  try { snapshot = await makeBase(); } catch (err) { baseFailed = String((err && err.message) || err).split('\n')[0].slice(0, 300); console.log(`[probe] the base workspace could not be made: ${baseFailed}`); }
  for (const p of PHASES) {
    if (ONLY && !ONLY.has(p.n)) continue;
    console.log(`\n── ${p.n}. ${p.title}`);
    const tp = Date.now();
    const done = new Set();
    const c = (id, ok, got) => { if (done.has(id)) return; done.add(id); record(id, p.checks[id] ?? '(unnamed check)', ok, got); };
    let S = null; let stopped = baseFailed ? `the base workspace: ${baseFailed}` : '';
    if (snapshot) {
      try {
        S = makeSession(await newRoot(`phase-${p.n}`, snapshot, BASE_WORKSPACE));
        await S.open();
        await p.fn(S, c);
      } catch (err) {
        stopped = String((err && err.message) || err).split('\n')[0].slice(0, 300);
        if (S && S.page) await S.shot(`${p.n}-stopped`);
      } finally {
        if (S) await S.close();
        if (S) await fs.rename(BASE_WORKSPACE, path.join(S.dir, 'workspace-after')).catch(() => {});
      }
    }
    for (const id of Object.keys(p.checks)) if (!done.has(id)) c(id, false, stopped ? `not reached: ${stopped}` : 'not reached');
    console.log(`   (${Math.round((Date.now() - tp) / 1000)} s)`);
  }
  console.log('\n── H. Over the whole run');
  // A run that never reached the piece shows nothing of its errors: it counts only once a check of the piece has passed.
  const reached = results.some((r) => !r.id.startsWith('0.') && r.ok);
  record('H1', 'no page errors, over a run that reached the piece (a check of it passed)', pageErrors.length === 0 && reached, pageErrors.length ? [...new Set(pageErrors)].slice(0, 6) : reached ? 'none' : 'none, but no check of the piece passed');
  const failed = results.filter((r) => !r.ok);
  const ground = results.filter((r) => r.id.startsWith('0.'));
  console.log(`\n[probe] ${results.length} checks: ${results.length - failed.length} ok, ${failed.length} FAIL${failed.length ? ` (${failed.map((r) => r.id).join(' ')})` : ''}`);
  console.log(`[probe] of them the ground (phase 0): ${ground.filter((r) => r.ok).length} of ${ground.length} ok; the piece: ${results.filter((r) => !r.id.startsWith('0.') && r.ok).length} of ${results.length - ground.length} ok`);
  console.log(`[probe] ${Math.round((Date.now() - t0) / 1000)} s; screenshots in ${path.join(OUT, 'shots')}`);
  process.exitCode = failed.length ? 1 : 0;
}
main().catch((err) => { console.log(`[probe] FAIL the probe itself stopped: ${err && err.stack ? err.stack : err}`); process.exitCode = 1; });
