// @acceptance: Planner both ways: an all-day event of the calendar he chose is time off in Study's Plan (the day off, marked as from the calendar), Study moves none of its tasks by itself and shows them on the day; which calendar is read is a setting he sets by the keys; each study day is an event in Planner titled with the day's work; "Open in Study" on such an event opens that day in Study; a change to the plan changes Planner's events; Study's events are never pushed upstream; Study off takes its events from Planner's views at once and on brings them back; Planner off leaves Study working with no calendar choice; all of it after a restart; no page errors
// Written from the request alone, before the build (piece 5 of the Study
// rebuild), by a verifier that builds none of it. The builder does not edit
// this file: a check that is wrong is reported, not changed.
//
// The request (docs/MASTER_LIST.md, the Study rebuild, the second drawing):
// "Planner both ways: events read as time off, study days written as events
// that open the day in Study." The rules he agreed: "Breaks: read from
// Planner when it is on, or added in Plan over a day or a range; adding one
// shows where its tasks would go first." "Study never reshuffles on its own."
// "What he places stays placed." And the first principle (CLAUDE.md): a tool
// turned off takes all it adds at once, nothing runs for it, the core names
// no tool.
//
// The design as agreed (read, not built; scratchpad study-design.md, "D.
// Seams"): a core point src/services/calendarSources.ts reached by the
// command calendar.getRegistry: listBusy(fromMs, toMs) -> [{ id, title,
// startAt, endAt, allDay, calendarId, owner? }], listCalendars(),
// putEntries(owner, entries) (replace-all by owner and sourceId),
// registerOpener(owner, open(sourceId)), onDidChange. Planner registers into
// it with its data service; its event popover offers "Open in …" (the
// opener's tool name) when an opener exists. Study reads the all-day events
// of the calendar he chose (st_plans.timeoff_source) as time off, skips its
// own events, and writes one event per study day into Planner. Planner pushes
// upstream only events with no sourceProvider (plannerSyncOrchestrator.ts,
// "localOnly"), so Study's events, carrying one, stay off Google.
//
// What a person must find when the piece is done:
//
//   G   (ground, not in the request; holds before the build) Plan opens on
//       the seeded plan; Planner holds the four seeded events.
//   P1  Plan Settings… (or Plan itself) has a control naming the calendar
//       read as time off; reached by Tab from Plan, it is set to "Kestrel
//       Leave" by the keys alone (P1.1); Study's record keeps the choice in
//       st_plans.timeoff_source as that calendar's id (P1.2).
//   P2  With it chosen, Okapi Trip (all day, on Kestrel Leave) makes its day
//       off on Plan's day strip (P2.1), and Plan's Time off lists "Okapi
//       Trip" marked as from the calendar (P2.2: its line names Kestrel
//       Leave, "calendar" or "Planner"). Kept as guards: an all-day event of
//       another calendar (Team Offsite) is not time off (P2.3); a timed event
//       on Kestrel Leave (Dentist, 10 to 11) does not make its day off (P2.4).
//   P3  Nothing moved by itself: every task of the plan is on the day it was
//       on, his pinned task too, while the day is off (P3.1); he is shown
//       what needs a move: a preview naming a task of that day and where it
//       would go, or the day, shown on Plan, still listing its tasks (P3.2).
//   P4  An all-day event added in Planner to Kestrel Leave while Plan is open
//       makes its day off within seconds, with no restart (P4.1), and still
//       no task has moved (P4.2).
//   P5  Each study day is one event in Planner: one Study event on every day
//       of the next two weeks that has Study tasks and is not off (P5.1),
//       its title holding the day's work (an author of one of its tasks,
//       P5.2); none on the calendar's day off (P5.3); Planner's week view
//       shows the event of tomorrow (P5.4); Study's own events are not read
//       back as time off: tomorrow is not off, no Study event is listed in
//       Time off (P5.5).
//   P6  Tomorrow's event, opened in Planner's week view, offers "Open in
//       Study" (P6.1); pressed by the keys, Study is in front with tomorrow
//       shown: tomorrow's reading listed and tomorrow the day pressed or
//       named in a heading (P6.2). Guard: Team Offsite (his own event) has
//       no "Open in" (P6.3).
//   P7  A task moved from tomorrow to Thursday-or-so (T+3) is said by the
//       events: T+3's event names its author, tomorrow's does not (P7.1); a
//       day made Day off on Plan by the mouse loses its event (P7.2); still
//       at most one Study event a day (P7.3).
//   P8  Every Study event in Planner carries a sourceProvider that is not a
//       sync provider's ('google'), so the sync's push (local events have no
//       sourceProvider) never takes it upstream.
//   P9  Study turned off: Planner's week view, open, shows none of Study's
//       events within seconds (P9.1); on again, they are back (P9.2), and not
//       doubled (P9.3).
//   P10 Planner turned off: Plan opens and works (P10.1); Plan Settings has
//       no calendar choice, where it had one (P10.2); a task moved meanwhile
//       moves, with no page error (P10.3); Planner on again, its Study events
//       follow that move (P10.4).
//   P11 After a restart: the choice is kept and shown (P11.1), the day is
//       still off (P11.2), Study's events are there once a day (P11.3).
//   P12 The core point: calendar.getRegistry answers and its listBusy holds
//       Okapi Trip with its calendar (P12.1); src/services/calendarSources.ts
//       exists and names neither tool (P12.2).
//   Z   No page errors over the run (counted only on a run in which a check
//       of the new behaviour passed, so it fails before the build).
//
// How it runs. Zone America/Chicago. One workspace. First launch: Study and
// Planner on; Planner's calendar "Kestrel Leave" made and three events put in
// through Planner's own data service (planner.getRegistry().data: Okapi Trip
// all day on T+2 and Dentist 10:00 to 11:00 on T+4, both on Kestrel Leave;
// Team Offsite all day on T+3 on the default calendar). App closed; Study's
// record written as the other Study probes write it: a subject "CAS Exam 7
// (2027)" with three papers (Mack, Venter, Clark), a plan "Spring Block" two
// hours every day from the Monday before this week to an exam seven weeks
// on, and two Study tasks on every day from T-3 to T+13 (past ones done),
// plus one task of his (placed by him, pinned) on T+2. T is today. Then the
// app is opened again and the checks run. P4 adds Ferry Day (all day, T+5)
// on Kestrel Leave through the same data service. P7's move is made by the
// command the task menu's Move to… runs (study.home.moveTask with a date);
// its Day off by the mouse on Plan's "Day off" toggle.
//
//   node scripts/build.mjs && node scripts/bundle-study.mjs && xvfb-run -a node tests/probes/study-planner-acceptance.mjs [outDir]
//
// Where a result is read from. The page (Plan's day strip and Time off, the
// Plan Settings dialog, Planner's week view and event popover, the editor in
// front), Study's record (<workspace>/.parallx/extensions/study/data.db:
// st_plans.timeoff_source, st_tasks), and Planner's events read through its
// data service (written there by Study, never by this probe).
//
// How the request is read where it leaves room (told to the builder):
//   - "events read as time off": the all-day events of the one calendar he
//     chose; a timed event does not make the whole day off; his own events
//     on other calendars are not time off
//   - "adding one shows where its tasks would go first", for a break that
//     comes from Planner: Study cannot open a dialog in Planner, so either a
//     preview (a dialog naming a task of the day and another day) or the day
//     off still listing its tasks on Plan counts; what does not count is a
//     task moved without his word
//   - "a study day": a day of the plan that is not off and holds Study tasks;
//     a day off (his or the calendar's) has no Study event
//   - "titled with the day's work": the event's title names the paper of at
//     least one of the day's tasks (its author's name)
//   - "opens the day in Study": Study's editor in front with that day shown
//     (its strip day pressed, or a heading naming it) and its task listed
//   - "turning Study off: its events go from Planner's views": the open view
//     drops them by itself within 10 seconds; they may stay stored
//   - "turning Planner off: Study shows no Planner choice": no control named
//     for a calendar on Plan Settings; Study still opens Plan
//   - the choice is kept in st_plans.timeoff_source, the column the record
//     already has for it (study_014_record.sql)
//
// Not checked here: Google itself (no account in a hidden run; P8 reads the
// field the sync filters on); a break from Planner over several days (one
// day is enough to see the seam); the look (keyboard-audit-probe and
// visual-consistency-probe read it); touch; the opener of another tool.
//
// Obsolete by this piece (found by reading, not run): none. No probe or test
// asserts that Study writes nothing into Planner or reads nothing from it.
// Study's Planner day badges (70-integration.js registerPlannerDayLoads) are
// another seam and stay; study-plan-record-acceptance.mjs runs with Planner
// off ("Add Time Off… over a range of days (Planner off)") and is not changed
// by a Planner-on feature.
//
// On the app as it was: run 2026-12-07 UTC (America/Chicago Sunday
// 2026-12-06) by the verifier on dev at 78eaac24, before any of piece 5 was
// built, built with npm run build and scripts/bundle-study.mjs, Linux under
// xvfb: 37 checks, 7 ok, 30 FAIL, no page errors, 132 s. The seeding held:
// Planner showed Okapi Trip, Team Offsite, Ferry Day and Dentist in its week
// view, Plan showed the plan with its weeks (screenshots looked at).
// Seven hold already and are KEPT, not new:
//   G1, G2    the ground
//   P2.3      Team Offsite (another calendar) is not time off: nothing is
//   P2.4      Dentist (timed) does not make a day off: nothing does
//   P6.3      his own event has no "Open in": no event has one
//   P10.1     with Planner off Plan opens (Study never needed Planner)
//   P10.3     with Planner off a task moves with no page error
// These are guards: they must still hold after the build.
// Every check of the new behaviour failed, each for the reason it names:
// Plan Settings (reached by Tab, opened by Enter) and Plan have no calendar
// control (P1.1), st_plans.timeoff_source stays '' (P1.2, P11.1); Okapi Trip
// and Ferry Day leave their days at 2 h and Time off says "None." (P2.1,
// P2.2, P4.1, P11.2), so P3.1, P3.2, P4.2 (which count only with the day
// off) fail; Planner holds no event written by Study (P5.1 to P5.5, P6.1,
// P6.2, P7.1 to P7.3, P8, P9.1 to P9.3, P10.4, P11.3); P10.2 needs the
// control seen with Planner on; no command calendar.getRegistry (P12.1) and
// no src/services/calendarSources.ts (P12.2); Z counts only with a new check
// passing.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2] ?? path.join(REPO, 'test-results', 'study-planner-acceptance'));
const ELECTRON = path.join(REPO, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
async function until(fn, ms = 5000, step = 150) {
  const end = Date.now() + ms;
  for (;;) {
    let v = null;
    try { v = await fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() >= end) return null;
    await sleep(step);
  }
}

// ── The checks ────────────────────────────────────────────────────────────────
const results = [];
const KEPT = new Set(['G1', 'G2', 'P2.3', 'P2.4', 'P6.3', 'P10.1', 'P10.3']);
function record(id, label, ok, got) {
  const detail = got === undefined ? '' : ` :: ${String(typeof got === 'string' ? got : JSON.stringify(got)).replace(/\s+/g, ' ').slice(0, 700)}`;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${id} ${label}${detail}`);
  results.push({ id, label, ok: !!ok });
}

// ── Dates ────────────────────────────────────────────────────────────────────
const DAY_MS = 86400000;
const ZONE = 'America/Chicago';
const utc = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const addDays = (s, n) => new Date(utc(s) + n * DAY_MS).toISOString().slice(0, 10);
const wdIndex = (s) => (new Date(utc(s)).getUTCDay() + 6) % 7;
const mondayOf = (s) => addDays(s, -wdIndex(s));
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** A strip day's or a heading's words naming `date`: its weekday then its day of the month, or the month and the day. */
function dayRes(date) {
  const d = Number(date.slice(8, 10)); const mon = MONTHS[Number(date.slice(5, 7)) - 1].slice(0, 3);
  return [
    new RegExp(`\\b(?:${WEEKDAYS[wdIndex(date)]}|${WEEKDAY_LONG[wdIndex(date)]})\\b[^\\d]{0,14}\\b${d}\\b`, 'i'),
    new RegExp(`\\b${d}(?:st|nd|rd|th)?\\s+${mon}`, 'i'), new RegExp(`\\b${mon}[a-z]*\\.?\\s+${d}\\b`, 'i'), new RegExp(date),
  ];
}
const namesDay = (s, date) => dayRes(date).some((re) => re.test(s));
function todayIn(zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

// ── What is seeded ───────────────────────────────────────────────────────────
const STUDY = 'parallx-community.study';
const PLANNER = 'parallx.planner';
const SUBJECT = 'CAS Exam 7 (2027)';
const PLAN = 'Spring Block';
const PAPERS = [{ name: 'Mack (1994)', author: 'Mack' }, { name: 'Venter (1998)', author: 'Venter' }, { name: 'Clark (2003)', author: 'Clark' }];
const RULE = { Mon: 2, Tue: 2, Wed: 2, Thu: 2, Fri: 2, Sat: 2, Sun: 2 };
const CAL = 'Kestrel Leave';
const EV = { trip: 'Okapi Trip', offsite: 'Team Offsite', dentist: 'Dentist', ferry: 'Ferry Day' };
const SEEDED_TITLES = Object.values(EV);
const MINE = 'Reread Mack (1994) summary';
const T = todayIn(ZONE);
const D = { off: addDays(T, 2), other: addDays(T, 3), timed: addDays(T, 4), later: addDays(T, 5), set: addDays(T, 6), tom: addDays(T, 1), to: addDays(T, 3) };
const START = addDays(mondayOf(T), -7);
const EXAM = addDays(mondayOf(T), 46);
const FIRST = -3; const LAST = 13;
/** The two Study tasks of day T+k: a reading of paper k mod 3, notes on the next. */
const pagesOf = {};
function tasksOfDay(k) {
  const a = ((k % 3) + 3) % 3; const b = (a + 1) % 3;
  const from = (pagesOf[a] = (pagesOf[a] || 0) + 1) * 10 - 9;
  return [
    { kind: 'read', paper: a, title: `Read ${PAPERS[a].name}, pages ${from} to ${from + 9}`, from, to: from + 9, minutes: 60 },
    { kind: 'notes', paper: b, title: `Notes on ${PAPERS[b].name}`, from: 0, to: 0, minutes: 30 },
  ];
}
const DAYS = {};
for (let k = FIRST; k <= LAST; k++) DAYS[addDays(T, k)] = tasksOfDay(k);

// ── Files ────────────────────────────────────────────────────────────────────
const studyFile = (ws) => path.join(ws, '.parallx', 'extensions', 'study', 'data.db');
function studyAll(ws, sql, params = []) {
  const file = studyFile(ws);
  if (!existsSync(file)) return null;
  const d = new DatabaseSync(file, { readOnly: true });
  try { return d.prepare(sql).all(...params); } catch { return null; } finally { d.close(); }
}
const recTasks = (ws) => (studyAll(ws, 'SELECT id, date, paper_id, kind, title, placed_by, pinned, done_at FROM st_tasks ORDER BY id') || []).map((r) => ({ ...r, id: Number(r.id), paper_id: Number(r.paper_id) }));
const taskDates = (ws) => Object.fromEntries(recTasks(ws).map((t) => [t.id, t.date]));
const recPlan = (ws) => (studyAll(ws, 'SELECT * FROM st_plans WHERE name = ? ORDER BY id', [PLAN]) || [])[0] || null;

function seedStudy(ws) {
  const d = new DatabaseSync(studyFile(ws));
  try {
    if (d.prepare('SELECT COUNT(*) AS n FROM st_plans').get().n !== 0) throw new Error('a plan exists already in the base workspace');
    const now = Date.now();
    const sid = Number(d.prepare('INSERT INTO st_subjects (name, created_at, imported_at, questions_at) VALUES (?, ?, ?, ?)').run(SUBJECT, now - 9 * DAY_MS, now, now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`subject:${sid}`, now);
    const pid = PAPERS.map((p, i) => Number(d.prepare('INSERT INTO st_papers (subject_id, name, section, ord, guide_pages, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(sid, p.name, 'Estimation of Policy Liabilities', i + 1, 30, now).lastInsertRowid));
    const planId = Number(d.prepare('INSERT INTO st_plans (subject_id, name, created_at, start_date, exam_date, hours_week, study_days_json, paper_order_json, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(sid, PLAN, now - 8 * DAY_MS, START, EXAM, 14, JSON.stringify(RULE), JSON.stringify(pid), now).lastInsertRowid);
    d.prepare("INSERT OR REPLACE INTO st_import (key, state, note, at) VALUES (?, 'done', '', ?)").run(`plan:${planId}`, now);
    const phase = Number(d.prepare("INSERT INTO st_plan_phases (plan_id, name, work, start_date, end_date, items, ord) VALUES (?, 'First Pass', 'read', ?, ?, 0, 1)").run(planId, START, addDays(EXAM, -1)).lastInsertRowid);
    const ins = d.prepare('INSERT INTO st_tasks (plan_id, date, paper_id, kind, title, target_from, target_to, minutes_planned, minutes_done, done_at, done_on, ord, placed_by, pinned, phase_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    let ord = 0;
    for (const [date, list] of Object.entries(DAYS)) {
      const past = date < T;
      for (const t of list) ins.run(planId, date, pid[t.paper], t.kind, t.title, t.from, t.to, t.minutes, past ? t.minutes : null, past ? now - DAY_MS : 0, past ? date : '', ++ord, 'study', 0, phase, now);
    }
    ins.run(planId, D.off, pid[0], 'read', MINE, 0, 0, 30, null, 0, '', ++ord, 'user', 1, phase, now);
    return { planId, pid };
  } finally { d.close(); }
}

// ── The page, read as a person and a screen reader do ───────────────────────
function installHelpers() {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0 && getComputedStyle(n).visibility !== 'hidden';
  const accName = (n) => {
    if (!n || n.nodeType !== 1) return '';
    const by = n.getAttribute('aria-labelledby');
    if (by) { const t = norm(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')); if (t) return t; }
    const al = norm(n.getAttribute('aria-label')); if (al) return al;
    if (n.tagName === 'INPUT' || n.tagName === 'SELECT' || n.tagName === 'TEXTAREA') {
      if (n.id) { const l = document.querySelector(`label[for="${CSS.escape(n.id)}"]`); if (l && norm(l.textContent)) return norm(l.textContent); }
      const w = n.closest('label'); if (w && norm(w.textContent)) return norm(w.textContent);
    } else if (norm(n.textContent)) return norm(n.textContent);
    return norm(n.getAttribute('title')) || norm(n.getAttribute('placeholder'));
  };
  const centre = (n) => { let r = n.getBoundingClientRect(); if (r.bottom < 0 || r.top > window.innerHeight || r.top < 50) { n.scrollIntoView({ block: 'center' }); r = n.getBoundingClientRect(); } return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const seen = (root) => {
    const out = [];
    const walk = (n) => {
      if (n.nodeType === 3) { out.push(n.nodeValue); return; }
      if (n.nodeType !== 1 || !shown(n)) return;
      const block = !/^inline/.test(getComputedStyle(n).display);
      if (block) out.push('\n');
      if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') out.push(` ${n.value} `); else for (const c of n.childNodes) walk(c);
      if (block) out.push('\n');
    };
    if (root) walk(root);
    return out.join('').split('\n').map(norm).filter(Boolean).join('\n');
  };
  const editor = () => { const part = document.querySelector('[data-part-id="workbench.parts.editor"]') || document.body; return Array.from(part.querySelectorAll('.editor-pane-container')).find(shown) || part; };
  const dialog = () => { const all = Array.from(document.querySelectorAll('[role="dialog"], .parallx-modal-box')).filter(shown); return all.length ? all[all.length - 1] : null; };
  const CONTROL = 'select, [role="combobox"], [role="listbox"], [role="radiogroup"], button[aria-haspopup], [role="button"][aria-haspopup], input:not([type="hidden"]), .ui-select';
  const CAL_RE = /calendar|time off from|read (?:time off )?from/i;
  const NOT_CAL = /date|hours|title|name/i;
  /** The control that names the calendar read as time off, in `root`: { name, text }. */
  const calControl = (root) => {
    if (!root) return null;
    for (const n of root.querySelectorAll(CONTROL)) {
      if (!shown(n)) continue;
      const names = [accName(n), norm(n.closest('[role="group"]')?.getAttribute('aria-label')), norm(n.closest('label')?.textContent)].filter(Boolean);
      const own = accName(n);
      if (!names.some((x) => CAL_RE.test(x)) || NOT_CAL.test(own)) continue;
      const val = n.tagName === 'SELECT' ? norm(n.selectedOptions[0]?.textContent) : n.tagName === 'INPUT' ? n.value : norm(n.textContent);
      return { name: own, text: val, ...centre(n) };
    }
    return null;
  };
  window.__sp = {
    text: () => seen(editor()),
    dialogText: () => { const d = dialog(); return d ? seen(d) : ''; },
    dialogOpen: () => !!dialog(),
    /** Pressable controls of `where` ('editor', 'dialog', 'body', a selector) whose name matches. */
    find(where, source, flags) {
      const re = new RegExp(source, flags);
      const root = where === 'editor' ? editor() : where === 'dialog' ? dialog() : where === 'body' ? document.body : document.querySelector(where);
      if (!root) return [];
      return Array.from(root.querySelectorAll('button, [role="button"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="option"], a[href], input[type="checkbox"]')).filter((n) => shown(n) && re.test(accName(n))).map((n) => ({ name: accName(n), pressed: n.getAttribute('aria-pressed') || n.getAttribute('aria-checked') || (n.checked ? 'true' : ''), ...centre(n) }));
    },
    /** The days of every day strip shown: { label, off, pressed, x, y }. */
    strip: () => Array.from(editor().querySelectorAll('.px-day-strip__day, .px-day-strip [role="radio"], .px-day-strip button')).filter(shown).map((n) => ({ label: accName(n), off: n.classList.contains('px-day-strip__day--off') || /\boff\b/i.test(accName(n)), pressed: n.getAttribute('aria-pressed') === 'true' || n.getAttribute('aria-checked') === 'true' || n.getAttribute('aria-selected') === 'true', ...centre(n) })),
    headings: () => Array.from(editor().querySelectorAll('h1, h2, h3, h4, [role="heading"]')).filter(shown).map((n) => norm(n.textContent)),
    /** The line of Plan's Time off (or any list item) that holds `words`, with its spoken labels. */
    lineOf(words) {
      const f = words.toLowerCase();
      const hits = Array.from(editor().querySelectorAll('[role="listitem"], li')).filter((n) => shown(n) && norm(n.textContent).toLowerCase().includes(f));
      hits.sort((a, b) => norm(a.textContent).length - norm(b.textContent).length);
      const n = hits[0];
      if (!n) return '';
      const labels = [n, ...n.querySelectorAll('[aria-label], [title]')].map((x) => `${x.getAttribute('aria-label') || ''} ${x.getAttribute('title') || ''}`).join(' ');
      return norm(`${n.textContent} ${labels}`);
    },
    /** What Plan's rows of time off say (a break is a row of its own among the weeks). */
    timeOff() {
      return Array.from(editor().querySelectorAll('.st-plan__break')).filter(shown).map(seen).join('\n');
    },
    calControl: (where) => calControl(where === 'dialog' ? dialog() : editor()),
    /** Where the focus is: its name, the control it is in, and the item a list has on it. */
    focus() {
      const a = document.activeElement;
      if (!a || a === document.body) return { name: '', tag: '' };
      const ad = a.getAttribute('aria-activedescendant');
      const cur = (ad && document.getElementById(ad)) || (a.matches('[role="option"], [role="menuitem"], [role="menuitemradio"], [role="radio"]') ? a : null) || Array.from(document.querySelectorAll('.ui-dropdown__item--focused, [role="option"][aria-selected="true"]')).find(shown) || null;
      const group = norm(a.closest('[role="group"], [role="radiogroup"], [role="combobox"], .ui-select')?.getAttribute('aria-label'));
      const listOpen = Array.from(document.querySelectorAll('[role="listbox"], [role="menu"]')).some((n) => shown(n) && n.querySelector('[role="option"], [role="menuitem"], [role="menuitemradio"]'));
      const value = a.tagName === 'SELECT' ? norm(a.selectedOptions[0]?.textContent) : a.tagName === 'INPUT' ? a.value : norm(a.textContent);
      return { name: accName(a), group, tag: a.tagName, role: a.getAttribute('role') || '', current: cur ? accName(cur) : '', listOpen, value, inDialog: !!dialog()?.contains(a), inEditor: editor().contains(a) };
    },
    /** Planner's pane: its words, and the event controls holding `title`. */
    planner: () => { const p = Array.from(document.querySelectorAll('.planner-pane')).find(shown); return p ? seen(p) : ''; },
    plannerEvent(title) {
      const p = Array.from(document.querySelectorAll('.planner-pane')).find(shown);
      if (!p) return null;
      const f = title.toLowerCase();
      const hits = Array.from(p.querySelectorAll('button, [role="button"], [tabindex]')).filter((n) => shown(n) && norm(n.textContent).toLowerCase().includes(f) && !n.closest('.planner-popover'));
      hits.sort((a, b) => norm(a.textContent).length - norm(b.textContent).length);
      return hits[0] ? { text: norm(hits[0].textContent), ...centre(hits[0]) } : null;
    },
    popover: () => { const p = Array.from(document.querySelectorAll('.planner-popover')).find(shown); return p ? { text: seen(p), buttons: Array.from(p.querySelectorAll('button, [role="button"]')).filter(shown).map(accName) } : null; },
    viewButton(word) { const g = Array.from(document.querySelectorAll('[aria-label="Calendar view"]')).find(shown); const b = g && Array.from(g.querySelectorAll('button, [role="radio"], [role="tab"]')).find((x) => new RegExp(`^${word}`, 'i').test(accName(x))); return b ? centre(b) : null; },
    active() { const e = window.__parallx_workbench__._services.get({ id: 'IEditorService' }).activeEditor; return e ? { id: String(e.id || ''), name: String(e.name || '') } : null; },
  };
  return true;
}

// ── One app ──────────────────────────────────────────────────────────────────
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
  await app.context().route(/^https?:\/\/(localhost|127\.0\.0\.1):11434\//, (route) => route.abort('connectionrefused'));
  const page = await app.firstWindow();
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.waitForSelector('.parallx-ready', { state: 'attached', timeout: 120_000 });
  await page.waitForFunction(() => !!window.__parallx_workbench__?._services, null, { timeout: 60_000 });
  await page.waitForTimeout(1_200);
  for (const id of [PLANNER, STUDY]) {
    const r = await page.evaluate(async ({ id }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, true); return true; } catch (e) { return String(e); } }, { id });
    if (r !== true) throw new Error(`${id} could not be turned on: ${r}`);
  }
  await waitStudy(page);
  await page.waitForFunction(() => window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand('planner.getRegistry'), null, { timeout: 30_000 });
  await page.evaluate(installHelpers);
  return { app, page };
}
const waitStudy = (page) => page.waitForFunction(() => { try { return !!window.__parallx_workbench__._services.get({ id: 'ILanguageModelToolsService' }).getTool('study_results'); } catch { return false; } }, null, { timeout: 60_000 }).then(() => page.waitForTimeout(800));

function makeSession(dir, workspace) {
  const S = {
    dir, workspace, app: null, page: null,
    async open() { const a = await launch(dir, workspace); S.app = a.app; S.page = a.page; },
    async close() { try { await S.app?.close(); } catch { /* gone */ } S.app = null; S.page = null; },
    hasCommand: (id) => S.page.evaluate((id) => !!window.__parallx_workbench__._services.get({ id: 'ICommandService' }).hasCommand(id), id),
    cmd: (id, ...args) => S.page.evaluate(async ({ id, args }) => {
      const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
      try { const r = await svc.executeCommand(id, ...args); return { ok: true, r: r === undefined ? null : (typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r) }; } catch (e) { return { ok: false, e: String((e && e.message) || e) }; }
    }, { id, args }),
    run: (id, ...args) => { void S.page.evaluate(({ id, args }) => { void window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand(id, ...args).catch(() => {}); }, { id, args }).catch(() => {}); },
    sp: (fn, ...args) => S.page.evaluate(({ fn, args }) => window.__sp[fn](...args), { fn, args }),
    shot: async (name) => { try { const f = path.join(OUT, 'shots', `${String(++shotN).padStart(2, '0')}-${name}.png`); await S.page.screenshot({ path: f }); return f; } catch { return ''; } },
    async setTool(id, on) {
      const r = await S.page.evaluate(async ({ id, on }) => { try { await window.__parallx_workbench__._services.get({ id: 'IToolEnablementService' }).setEnablement(id, on); return true; } catch (e) { return String(e); } }, { id, on });
      if (r !== true) throw new Error(`${id} could not be turned ${on ? 'on' : 'off'}: ${r}`);
      const probe = id === STUDY ? 'study.open' : 'planner.getRegistry';
      await until(async () => (await S.hasCommand(probe)) === on, 30_000, 100);
      if (on && id === STUDY) await waitStudy(S.page);
      await sleep(800);
    },
  };
  return S;
}

// ── Planner, through its own data service (the probe seeds and reads) ──────
/** Planner's events overlapping [from, to] (local days), each with its local day; null while Planner is off. */
const plEvents = (S, from, to) => S.page.evaluate(async ({ from, to }) => {
  const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
  if (!svc.hasCommand('planner.getRegistry')) return null;
  const reg = await svc.executeCommand('planner.getRegistry');
  const at = (s, h = 0) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)), h).getTime();
  const p = (v) => String(v).padStart(2, '0');
  const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const list = await reg.data.listEvents({ from: at(from), to: at(to, 23) });
  return list.map((e) => ({ id: e.id, title: e.title, date: day(e.startAt), allDay: !!e.allDay, calendarId: e.calendarId, sourceProvider: e.sourceProvider, sourceId: e.sourceId }));
}, { from, to });
/** The events Study wrote: every event of Planner that the probe did not put there. */
const studyEvents = (list) => (list || []).filter((e) => !SEEDED_TITLES.includes(e.title));
const perDay = (list) => { const m = {}; for (const e of list) (m[e.date] = m[e.date] || []).push(e); return m; };
const RANGE = [addDays(T, -1), addDays(T, 14)];

async function seedPlanner(S) {
  return S.page.evaluate(async ({ D, CAL, EV }) => {
    const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
    const data = (await svc.executeCommand('planner.getRegistry')).data;
    const at = (s, h = 0, m = 0) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)), h, m).getTime();
    const cals = await data.listCalendars();
    const def = cals.find((c) => c.isDefault) || cals[0];
    if (!def) return { error: 'Planner has no calendar' };
    const leave = await data.createCalendar({ name: CAL, color: '#8e6bbf' });
    await data.createEvent({ title: EV.trip, startAt: at(D.off), endAt: at(D.off, 23, 59), allDay: true, calendarId: leave.id });
    await data.createEvent({ title: EV.offsite, startAt: at(D.other), endAt: at(D.other, 23, 59), allDay: true, calendarId: def.id });
    await data.createEvent({ title: EV.dentist, startAt: at(D.timed, 10), endAt: at(D.timed, 11), allDay: false, calendarId: leave.id });
    return { leave: leave.id, def: def.id, defName: def.name };
  }, { D, CAL, EV });
}

// ── Steps a person takes ─────────────────────────────────────────────────────
async function openPlan(S) {
  S.run('study.openPlan');
  return until(async () => { const a = await S.sp('active'); const t = await S.sp('text'); return a && a.id.startsWith(STUDY) && /\bWeek \d+/.test(t) ? t : null; }, 10_000, 200);
}
/** The strip day of `date` on Plan, opening its week when it is not shown. */
async function stripDay(S, date) {
  const find = async () => (await S.sp('strip')).find((d) => namesDay(d.label, date)) || null;
  let d = await find();
  if (d) return d;
  const n = Math.floor((utc(mondayOf(date)) - utc(mondayOf(START))) / (7 * DAY_MS)) + 1;
  const wk = (await S.sp('find', 'editor', `^Week ${n}\\b`, 'i'))[0];
  if (wk) { await S.page.mouse.click(wk.x, wk.y); await sleep(700); d = await find(); }
  return d;
}
async function showDay(S, date) {
  const d = await stripDay(S, date);
  if (!d) return null;
  if (!d.pressed) { await S.page.mouse.click(d.x, d.y); await sleep(600); }
  return stripDay(S, date);
}
/** Tab from where the focus is until `test(focus)` holds; the focus, or null. */
async function tabTo(S, test, max = 120) {
  for (let i = 0; i < max; i++) {
    await S.page.keyboard.press('Tab');
    await sleep(45);
    const f = await S.sp('focus');
    if (test(f)) return f;
  }
  return null;
}
/** Put the focus at the top of Plan's page by a press on its heading text. */
async function focusPlanTop(S) {
  const h = await S.page.evaluate(() => {
    const part = document.querySelector('[data-part-id="workbench.parts.editor"]');
    const pane = Array.from(part.querySelectorAll('.editor-pane-container')).find((n) => n.getClientRects().length > 0) || part;
    const n = Array.from(pane.querySelectorAll('h1, h2, [role="heading"], .px-page-header__title')).find((x) => x.getClientRects().length > 0);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return { x: r.x + Math.min(8, r.width / 2), y: r.y + r.height / 2 };
  });
  if (h) await S.page.mouse.click(h.x, h.y);
  await sleep(200);
}
const isCalFocus = (f) => (/calendar|time off from|read (?:time off )?from/i.test(f.name) || /calendar|time off from/i.test(f.group)) && !/date|hours|title/i.test(f.name);
/** The calendar control set to `re` by the keys: opened by Enter or Space, moved by the arrows, chosen by Enter. */
async function chooseByKeys(S, re) {
  let f = await S.sp('focus');
  if (f.tag === 'SELECT') {
    for (let i = 0; i < 10 && !re.test(f.value); i++) { await S.page.keyboard.press('ArrowDown'); await sleep(150); f = await S.sp('focus'); }
    return re.test(f.value) ? `select: ${f.value}` : null;
  }
  if (re.test(f.current) && f.listOpen) { await S.page.keyboard.press('Enter'); await sleep(500); return `chose ${f.current}`; }
  for (const key of ['Enter', ' ', 'Alt+ArrowDown']) {
    if (f.listOpen || f.role === 'radio') break;
    await S.page.keyboard.press(key); await sleep(400); f = await S.sp('focus');
  }
  for (let i = 0; i < 12; i++) {
    if (re.test(f.current)) { await S.page.keyboard.press(f.role === 'radio' ? 'Space' : 'Enter'); await sleep(600); return `chose ${f.current}`; }
    await S.page.keyboard.press('ArrowDown'); await sleep(150); f = await S.sp('focus');
  }
  await S.page.keyboard.press('Escape');
  return null;
}
/** Plan Settings… opened from Plan by the keys; whether the dialog is open. */
async function openSettingsByKeys(S) {
  if (!(await openPlan(S))) return false;
  await focusPlanTop(S);
  // In the page's More Actions since Plan was drawn again (2026-12-31): Tab to it, Enter, then the arrows.
  const f = await tabTo(S, (x) => /^More Actions$/i.test(x.name), 160);
  if (!f) return false;
  await S.page.keyboard.press('Enter'); await sleep(400);
  let on = false;
  for (let i = 0; i < 12 && !on; i++) { const x = await S.sp('focus'); on = /^Plan Settings/i.test(x.current || x.name); if (!on) { await S.page.keyboard.press('ArrowDown'); await sleep(80); } }
  if (!on) { await S.page.keyboard.press('Escape'); return false; }
  await S.page.keyboard.press('Enter');
  return !!(await until(() => S.sp('dialogOpen'), 5000));
}
async function closeDialogs(S) { for (let i = 0; i < 3 && (await S.sp('dialogOpen')); i++) { await S.page.keyboard.press('Escape'); await sleep(350); } }
/** Planner's calendar in its week view on `date`. */
async function plannerWeek(S, date) {
  S.run('planner.show', 'calendar', null, date);
  await until(async () => (await S.sp('planner')).length > 0, 8000);
  await sleep(600);
  const w = await S.sp('viewButton', 'Week');
  if (w) { await S.page.mouse.click(w.x, w.y); await sleep(900); }
  return S.sp('planner');
}
const shownTitles = (text, titles) => titles.filter((t) => text.toLowerCase().includes(t.toLowerCase()));
const sameDates = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([id, d]) => b[id] === d);
const moved = (a, b) => Object.entries(a).filter(([id, d]) => b[id] !== d).map(([id, d]) => `${id}:${d}->${b[id] || 'gone'}`);

// ── The run ──────────────────────────────────────────────────────────────────
async function main() {
  await fs.mkdir(path.join(OUT, 'shots'), { recursive: true });
  const dir = path.join(OUT, 'run');
  const workspace = path.join(dir, 'workspace');
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(path.join(dir, 'app', 'data'), { recursive: true });
  await fs.mkdir(path.join(workspace, '.parallx'), { recursive: true });
  await fs.writeFile(path.join(workspace, '.parallx', 'ai-config.json'), JSON.stringify({ overrides: { indexing: { autoIndex: false, watchFiles: false }, suggestions: { suggestionsEnabled: false }, heartbeat: { enabled: false } } }));
  console.log(`[probe] zone ${ZONE}, today ${T}; days: off ${D.off}, other ${D.other}, timed ${D.timed}, later ${D.later}, set ${D.set}; plan ${START} to ${EXAM}`);

  const S = makeSession(dir, workspace);
  // First launch: Planner's calendar and events; Study's tables made.
  await S.open();
  const seed = await seedPlanner(S);
  if (seed.error) throw new Error(seed.error);
  await sleep(1200);
  await S.close();
  const { planId } = seedStudy(workspace);
  await S.open();
  const errorsAtStart = pageErrors.length;

  // G: the ground.
  const planText = await openPlan(S);
  record('G1', 'ground: Plan opens on the seeded plan (its weeks listed)', !!planText, (planText || 'Plan did not open').slice(0, 200));
  const ev0 = await plEvents(S, RANGE[0], RANGE[1]);
  record('G2', 'ground: Planner holds the three seeded events', !!ev0 && ['trip', 'offsite', 'dentist'].every((k) => ev0.some((e) => e.title === EV[k])), (ev0 || []).map((e) => `${e.title}@${e.date}`).join(', '));
  await S.shot('plan-before');
  const dates0 = taskDates(workspace);

  // P1: the calendar chosen by the keys.
  let calFound = false;
  {
    let how = '';
    let chosen = null;
    if (await openSettingsByKeys(S)) {
      const f = await tabTo(S, (x) => x.inDialog && isCalFocus(x), 50);
      if (f) { calFound = true; how = `Plan Settings: "${f.name || f.group}"`; chosen = await chooseByKeys(S, new RegExp(CAL, 'i')); }
      await S.shot('settings-calendar');
      // Plan Settings is one form: its answers are the plan's once Save is pressed, by the keys too.
      if (f) { if (await tabTo(S, (x) => x.inDialog && x.name === 'Save', 90)) await S.page.keyboard.press('Enter'); await sleep(1500); }
      if (!f) how = `Plan Settings has no calendar control (it shows: ${norm(await S.sp('dialogText')).slice(0, 220)})`;
      await closeDialogs(S);
    } else how = 'Plan Settings… not reached by Tab from Plan';
    if (!calFound && (await openPlan(S))) {
      await focusPlanTop(S);
      const f = await tabTo(S, (x) => x.inEditor && isCalFocus(x), 200);
      if (f) { calFound = true; how = `Plan: "${f.name || f.group}"`; chosen = await chooseByKeys(S, new RegExp(CAL, 'i')); }
      else how += '; nor has Plan';
    }
    record('P1.1', `a control naming the calendar read as time off, reached by Tab and set to "${CAL}" by the keys`, !!chosen, `${how}; ${chosen || 'not chosen'}`);
    const src = await until(() => (recPlan(workspace)?.timeoff_source === seed.leave ? true : null), 5000);
    record('P1.2', 'Study\'s record keeps the choice (st_plans.timeoff_source is the calendar\'s id)', !!src, { timeoff_source: recPlan(workspace)?.timeoff_source ?? null, want: seed.leave });
  }

  // P2, P3: time off from the calendar.
  {
    await closeDialogs(S);
    const previewText = (await S.sp('dialogOpen')) ? await S.sp('dialogText') : '';
    const datesAfterChoice = taskDates(workspace);
    await closeDialogs(S);
    await openPlan(S);
    const off = await until(async () => { const d = await stripDay(S, D.off); return d && d.off ? d : null; }, 8000, 300);
    const dOff = off || (await stripDay(S, D.off));
    record('P2.1', `${EV.trip} (all day, on ${CAL}) makes its day off on Plan`, !!off, dOff ? dOff.label : 'no strip day for it');
    const line = await S.sp('lineOf', EV.trip);
    const timeOff = await S.sp('timeOff');
    record('P2.2', `Plan's Time off lists "${EV.trip}" marked as from the calendar`, !!line && /kestrel leave|calendar|planner/i.test(line.replace(new RegExp(EV.trip, 'i'), '')), line || `Time off says: ${timeOff.slice(0, 200)}`);
    const other = await stripDay(S, D.other);
    record('P2.3', `kept: an all-day event of another calendar (${EV.offsite}) is not time off`, !!other && !other.off && !timeOff.includes(EV.offsite), other ? `${other.label}; Time off: ${timeOff.slice(0, 120)}` : 'no strip day');
    const timed = await stripDay(S, D.timed);
    record('P2.4', `kept: a timed event on ${CAL} (${EV.dentist}) does not make its day off`, !!timed && !timed.off && !timeOff.includes(EV.dentist), timed ? timed.label : 'no strip day');
    await S.shot('plan-time-off');

    const dates1 = taskDates(workspace);
    record('P3.1', 'nothing moved by itself: every task on its day, his pinned task too, while the day is off', !!off && sameDates(dates0, datesAfterChoice) && sameDates(dates0, dates1), { off: !!off, moved: moved(dates0, dates1).slice(0, 6) });
    const offTitles = [...DAYS[D.off].map((t) => t.title), MINE];
    let how = '';
    let shown = false;
    if (previewText && offTitles.some((t) => previewText.includes(t)) && previewText.split('\n').some((l) => Object.keys(DAYS).filter((d) => d !== D.off).some((d) => namesDay(l, d)))) { shown = true; how = `preview: ${previewText.slice(0, 200)}`; }
    if (!shown && off) {
      await showDay(S, D.off);
      const t = await S.sp('text');
      shown = offTitles.every((x) => t.includes(x));
      how = `the day off shown on Plan ${shown ? 'lists its tasks' : `lists: ${offTitles.filter((x) => t.includes(x)).join(' | ') || 'none of them'}`}`;
    }
    record('P3.2', 'he is shown what needs a move: a preview of where its tasks would go, or the day off still listing its tasks', shown, how || 'the day is not off and no preview was shown');
    await S.shot('plan-day-off-tasks');
  }

  // P4: an event added in Planner while Plan is open.
  {
    await openPlan(S);
    const before = taskDates(workspace);
    await S.page.evaluate(async ({ date, title, cal }) => {
      const data = (await window.__parallx_workbench__._services.get({ id: 'ICommandService' }).executeCommand('planner.getRegistry')).data;
      const at = (s, h = 0, m = 0) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)), h, m).getTime();
      await data.createEvent({ title, startAt: at(date), endAt: at(date, 23, 59), allDay: true, calendarId: cal });
    }, { date: D.later, title: EV.ferry, cal: seed.leave });
    const off = await until(async () => { const d = await stripDay(S, D.later); return d && d.off ? d : null; }, 10_000, 400);
    record('P4.1', `${EV.ferry}, added in Planner on ${CAL} while Plan is open, makes its day off within seconds`, !!off, off ? off.label : ((await stripDay(S, D.later))?.label || 'no strip day'));
    const after = taskDates(workspace);
    record('P4.2', 'and still no task has moved', !!off && sameDates(before, after), { moved: moved(before, after).slice(0, 6) });
  }

  // P5: study days as events in Planner.
  const studyDaysNow = (offDays) => Object.keys(DAYS).filter((d) => d >= T && d <= addDays(T, LAST) && !offDays.includes(d));
  const authorsOn = (date) => recTasks(workspace).filter((t) => t.date === date && t.placed_by === 'study').map((t) => PAPERS.find((p) => t.title.includes(p.name))?.author).filter(Boolean);
  {
    const evs = await until(async () => { const l = studyEvents(await plEvents(S, RANGE[0], RANGE[1])); return l.length ? l : null; }, 15_000, 500) || [];
    const by = perDay(evs);
    const days = studyDaysNow([D.off, D.later]);
    const bad = days.filter((d) => (by[d] || []).length !== 1).map((d) => `${d}:${(by[d] || []).length}`);
    record('P5.1', 'one Study event on every study day of the next two weeks', evs.length > 0 && bad.length === 0, evs.length ? { wrong: bad.slice(0, 8) } : 'Planner holds no event written by Study');
    const untitled = days.filter((d) => (by[d] || []).length === 1).filter((d) => !authorsOn(d).some((a) => fold(by[d][0].title).includes(fold(a)))).map((d) => `${d}: "${by[d][0].title}"`);
    record('P5.2', 'each titled with the day\'s work (a paper of its tasks)', evs.length > 0 && untitled.length === 0, evs.length ? { untitled: untitled.slice(0, 4), example: by[D.tom]?.[0]?.title || '' } : 'no Study event');
    record('P5.3', 'no Study event on the calendar\'s day off', evs.length > 0 && !(by[D.off] || []).length, { onDayOff: (by[D.off] || []).map((e) => e.title) });
    const tomTitle = by[D.tom]?.[0]?.title || '';
    const view = await plannerWeek(S, D.tom);
    record('P5.4', 'Planner\'s week view shows tomorrow\'s Study event', !!tomTitle && view.includes(tomTitle), tomTitle ? `want "${tomTitle}"; the view: ${view.slice(0, 220)}` : 'no Study event for tomorrow');
    await S.shot('planner-week-study-events');
    await openPlan(S);
    const tom = await stripDay(S, D.tom);
    const timeOff = await S.sp('timeOff');
    record('P5.5', 'Study\'s own events are not read back as time off', evs.length > 0 && !!tom && !tom.off && !evs.some((e) => timeOff.includes(e.title)), { tomorrow: tom?.label || '', timeOff: timeOff.slice(0, 160) });
  }

  // P6: Open in Study.
  {
    const by = perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])));
    const title = by[D.tom]?.[0]?.title || '';
    let named = '';
    let opened = null;
    if (title) {
      await plannerWeek(S, D.tom);
      // Each study day's event has the plan's name for its title, so the week holds several alike: the Day view of tomorrow holds only tomorrow's.
      const dayView = await S.sp('viewButton', 'Day');
      if (dayView) { await S.page.mouse.click(dayView.x, dayView.y); await sleep(900); }
      const ev = await S.sp('plannerEvent', title);
      if (ev) {
        await S.page.mouse.click(ev.x, ev.y);
        const pop = await until(() => S.sp('popover'), 5000);
        await S.shot('planner-popover-study-event');
        named = (pop?.buttons || []).find((b) => /^Open in\b/i.test(b)) || '';
        if (named) {
          const f = await tabTo(S, (x) => /^Open in\b/i.test(x.name), 40);
          if (f) {
            await S.page.keyboard.press('Enter');
            const read = DAYS[D.tom].find((t) => t.kind === 'read').title;
            opened = await until(async () => {
              const a = await S.sp('active');
              if (!a || !a.id.startsWith(STUDY)) return null;
              const text = await S.sp('text');
              const strip = await S.sp('strip');
              const day = strip.find((d) => namesDay(d.label, D.tom));
              const heads = await S.sp('headings');
              return text.includes(read) && ((day && day.pressed) || heads.some((h) => namesDay(h, D.tom))) ? { editor: a.name, day: day?.label || heads.find((h) => namesDay(h, D.tom)) } : null;
            }, 8000, 250);
            if (!opened) { const a = await S.sp('active'); const text = await S.sp('text'); opened = { failed: true, editor: a?.id || '', wantDay: D.tom, wantReading: read, hasReading: text.includes(read), strip: (await S.sp('strip')).map((d) => `${d.label}${d.pressed ? ' (pressed)' : ''}`).slice(0, 14), headings: (await S.sp('headings')).slice(0, 8) }; }
          } else named += ' (not reached by Tab)';
        } else named = `none (the popover's buttons: ${(pop?.buttons || []).join(' | ')})`;
      } else named = `the event "${title}" is not in the week view`;
    } else named = 'no Study event for tomorrow';
    record('P6.1', 'tomorrow\'s event in Planner offers "Open in Study"', /^Open in Study\b/i.test(named), named);
    record('P6.2', 'pressed by the keys, Study is in front with tomorrow shown and its reading listed', !!opened && !opened.failed, opened || 'not pressed');
    await S.shot('study-opened-from-planner');
    await closeDialogs(S);
    await plannerWeek(S, D.other);
    const ev = await S.sp('plannerEvent', EV.offsite);
    let pop = null;
    if (ev) { await S.page.mouse.click(ev.x, ev.y); pop = await until(() => S.sp('popover'), 5000); }
    record('P6.3', `kept: his own event (${EV.offsite}) has no "Open in"`, !!pop && !pop.buttons.some((b) => /^Open in\b/i.test(b)), pop ? pop.buttons.join(' | ') : 'its popover did not open');
    await S.page.keyboard.press('Escape'); await sleep(300);
  }

  // P7: a change to the plan changes Planner's events.
  {
    const mover = recTasks(workspace).find((t) => t.date === D.tom && t.placed_by === 'study' && t.kind === 'notes');
    const author = PAPERS.find((p) => mover?.title.includes(p.name))?.author || '';
    // A move that changes the plan asks first: Only This Task, the first answer.
    const moving = mover ? S.cmd('study.home.moveTask', mover.id, D.to) : { ok: false, e: 'no task to move' };
    if (mover && await until(() => S.page.evaluate(() => /Only This Task/.test(document.body.innerText)), 4000, 150)) await S.page.keyboard.press('Enter');
    const r = await moving;
    const follows = await until(async () => {
      const by = perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])));
      const to = by[D.to]?.[0]?.title || ''; const from = by[D.tom]?.[0]?.title || '';
      return fold(to).includes(fold(author)) && !fold(from).includes(fold(author)) ? { to, from } : null;
    }, 10_000, 500);
    const by1 = perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])));
    record('P7.1', `a task moved from tomorrow to ${D.to} is said by the events (${author} leaves tomorrow's, joins ${D.to}'s)`, !!follows && taskDates(workspace)[mover?.id] === D.to, follows || { moved: r, to: by1[D.to]?.map((e) => e.title) || [], from: by1[D.tom]?.map((e) => e.title) || [] });

    await openPlan(S);
    const had = (by1[D.set] || []).length;
    let how = '';
    const day = await showDay(S, D.set);
    if (day) {
      // In the day's menu, by a right-click on the day.
      const at = await stripDay(S, D.set);
      await S.page.mouse.click(at.x, at.y, { button: 'right' }); await sleep(400);
      const tog = await S.page.evaluate(() => { const n = [...document.querySelectorAll('.context-menu [role^="menuitem"]')].find((x) => x.textContent.trim() === 'Day Off'); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      if (tog) { await S.page.mouse.click(tog.x, tog.y); how = 'Day off pressed'; } else how = 'no Day Off in the day\'s menu';
    } else how = 'no strip day';
    const gone = await until(async () => { const by = perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1]))); return !(by[D.set] || []).length ? true : null; }, 10_000, 500);
    record('P7.2', 'a day made Day off on Plan loses its Study event', had > 0 && !!gone, { how, before: had, after: (perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])))[D.set] || []).length });
    const by2 = perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])));
    const dup = Object.entries(by2).filter(([, l]) => l.length > 1).map(([d, l]) => `${d}:${l.length}`);
    record('P7.3', 'still at most one Study event a day', Object.keys(by2).length > 0 && dup.length === 0, { doubled: dup });
  }

  // P8: never pushed upstream.
  {
    const evs = studyEvents(await plEvents(S, RANGE[0], RANGE[1]));
    const local = evs.filter((e) => !e.sourceProvider || e.sourceProvider === 'google');
    record('P8', 'every Study event carries a sourceProvider that is not a sync provider\'s, so the push never takes it', evs.length > 0 && local.length === 0, { events: evs.length, providers: [...new Set(evs.map((e) => e.sourceProvider))], wouldPush: local.map((e) => e.title).slice(0, 4) });
  }

  // P9: Study off and on, with Planner's week view open.
  {
    const by = perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])));
    const view0 = await plannerWeek(S, D.tom);
    const titles = shownTitles(view0, Object.values(by).flat().map((e) => e.title));
    await S.setTool(STUDY, false);
    const offView = await until(async () => { const v = await S.sp('planner'); return v && shownTitles(v, titles).length === 0 ? v : null; }, 10_000, 400);
    await S.shot('planner-week-study-off');
    record('P9.1', 'Study turned off: the open week view shows none of its events within seconds', titles.length > 0 && !!offView, titles.length ? { stillShown: shownTitles(await S.sp('planner'), titles) } : 'no Study event was shown to begin with');
    await S.setTool(STUDY, true);
    const back = await until(async () => { const v = await S.sp('planner'); return v && titles.length && shownTitles(v, titles).length === titles.length ? v : null; }, 15_000, 500);
    record('P9.2', 'on again, they are back', titles.length > 0 && !!back, { want: titles.length, shown: shownTitles(await S.sp('planner'), titles).length });
    const dup = Object.entries(perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])))).filter(([, l]) => l.length > 1).map(([d, l]) => `${d}:${l.length}`);
    record('P9.3', 'and not doubled', titles.length > 0 && dup.length === 0, { doubled: dup });
  }

  // P10: Planner off and on.
  {
    const errs = pageErrors.length;
    await S.setTool(PLANNER, false);
    const plan = await openPlan(S);
    record('P10.1', 'Planner off: Plan opens and shows the plan', !!plan, plan ? plan.slice(0, 120) : 'Plan did not open');
    let ctl = null; let opened = false;
    if (await openSettingsByKeys(S)) { opened = true; ctl = await S.sp('calControl', 'dialog'); }
    if (!ctl) { await closeDialogs(S); await openPlan(S); ctl = await S.sp('calControl', 'editor'); }
    await closeDialogs(S);
    record('P10.2', 'Planner off: no calendar choice, where there was one with Planner on', calFound && opened && !ctl, { foundWithPlanner: calFound, settingsOpened: opened, now: ctl });
    const mover = recTasks(workspace).find((t) => t.date === addDays(T, 8) && t.placed_by === 'study' && t.kind === 'read');
    const target = addDays(T, 9);
    const moving = mover ? S.cmd('study.home.moveTask', mover.id, target) : { ok: false, e: 'no task' };
    if (mover && await until(() => S.page.evaluate(() => /Only This Task/.test(document.body.innerText)), 4000, 150)) await S.page.keyboard.press('Enter');
    const r = await moving;
    await sleep(1500);
    record('P10.3', 'Planner off: a task moved moves, with no page error', !!mover && taskDates(workspace)[mover.id] === target && pageErrors.length === errs, { moved: r, errors: pageErrors.slice(errs) });
    await S.setTool(PLANNER, true);
    const author = PAPERS.find((p) => mover?.title.includes(p.name))?.author || '';
    const follows = await until(async () => { const by = perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1]))); const t = by[target]?.[0]?.title || ''; return author && fold(t).includes(fold(author)) ? t : null; }, 15_000, 500);
    record('P10.4', 'Planner on again: its Study events follow the move made while it was off', !!follows, follows || { on: (perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])))[target] || []).map((e) => e.title), want: author });
  }

  // P12: the core point (before the restart, with both tools on).
  {
    const busy = await S.page.evaluate(async ({ from, to, title }) => {
      const svc = window.__parallx_workbench__._services.get({ id: 'ICommandService' });
      if (!svc.hasCommand('calendar.getRegistry')) return { error: 'no command calendar.getRegistry' };
      try {
        const reg = await svc.executeCommand('calendar.getRegistry');
        const at = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))).getTime();
        const list = await reg.listBusy(at(from), at(to));
        const hit = (list || []).find((e) => e.title === title);
        return { n: (list || []).length, hit: hit ? { allDay: !!hit.allDay, calendarId: hit.calendarId || '' } : null };
      } catch (e) { return { error: String(e) }; }
    }, { from: RANGE[0], to: RANGE[1], title: EV.trip });
    record('P12.1', `calendar.getRegistry answers; its listBusy holds ${EV.trip}, all day, with its calendar`, !!busy.hit && busy.hit.allDay && busy.hit.calendarId === seed.leave, busy);
    const file = path.join(REPO, 'src', 'services', 'calendarSources.ts');
    const src = existsSync(file) ? readFileSync(file, 'utf8') : null;
    const names = src ? [...new Set((src.match(/planner|study|google/gi) || []).map((x) => x.toLowerCase()))] : [];
    record('P12.2', 'src/services/calendarSources.ts exists and names neither tool', src !== null && !names.includes('planner') && !names.includes('study'), src === null ? 'no such file' : { names });
  }

  // P11: after a restart.
  {
    await S.close();
    await S.open();
    let ctl = null;
    if (await openSettingsByKeys(S)) ctl = await S.sp('calControl', 'dialog');
    if (!ctl) { await closeDialogs(S); await openPlan(S); ctl = await S.sp('calControl', 'editor'); }
    await closeDialogs(S);
    record('P11.1', `after a restart the choice is kept and shown ("${CAL}")`, !!ctl && ctl.text.includes(CAL) && recPlan(workspace)?.timeoff_source === seed.leave, { control: ctl, timeoff_source: recPlan(workspace)?.timeoff_source ?? null });
    await openPlan(S);
    const off = await until(async () => { const d = await stripDay(S, D.off); return d && d.off ? d : null; }, 8000, 300);
    record('P11.2', 'the calendar\'s day is still off', !!off, off ? off.label : ((await stripDay(S, D.off))?.label || 'no strip day'));
    await sleep(2500);
    const by = perDay(studyEvents(await plEvents(S, RANGE[0], RANGE[1])));
    const dup = Object.entries(by).filter(([, l]) => l.length > 1).map(([d, l]) => `${d}:${l.length}`);
    record('P11.3', 'Study\'s events are there once a day', (by[D.tom] || []).length === 1 && dup.length === 0, { tomorrow: (by[D.tom] || []).map((e) => e.title), doubled: dup });
    await S.shot('plan-after-restart');
  }

  const newOk = results.filter((r) => r.ok && !KEPT.has(r.id)).length;
  const errs = pageErrors.slice(errorsAtStart);
  record('Z', 'no page errors over the run (counted on a run where the new behaviour shows)', newOk > 0 && errs.length === 0, { newChecksOk: newOk, pageErrors: errs.slice(0, 5) });
  await S.close();
  void planId;
}

const started = Date.now();
main().catch((e) => { console.log(` FAIL setup ${String((e && e.stack) || e).slice(0, 900)}`); results.push({ id: 'setup', ok: false }); }).finally(() => {
  const fail = results.filter((r) => !r.ok);
  const kept = results.filter((r) => KEPT.has(r.id));
  console.log(`\n${results.length} checks, ${results.length - fail.length} ok, ${fail.length} FAIL (kept ${kept.filter((r) => r.ok).length} of ${kept.length} ok) in ${Math.round((Date.now() - started) / 1000)} s`);
  if (fail.length) console.log(`failing: ${fail.map((r) => r.id).join(' ')}`);
  process.exit(fail.length ? 1 : 0);
});
