// ═══════════════════════════════════════════════════════════════════════════
// SECTION 19f: A PLAN AS A FILE (pure)
// ═══════════════════════════════════════════════════════════════════════════
//
// A plan he keeps beside the exam's files: its dates, his hours (in as many
// versions as he wants), the days off and the days for catching up, his pace,
// and his phases. Study reads one into the plan's form and writes one from a
// plan; nothing in it is Study's. It is JSON, in words a person can edit:
//
// { "studyPlan": 1, "name", "start", "exam", "use": "Standard",
//   "hours": { "Standard": [{ "from", "Mon": 3, … }, …] },
//   "timeOff": [{ "name", "from", "to" }], "catchUp": ["YYYY-MM-DD"],
//   "minutes": { "page": 8, "problem": 15, "question": 3 },
//   "papers": ["Mack (1994)", …],
//   "phases": [{ "name", "from", "to", "how": "paper by paper",
//     "work": ["read", { "do": "problems", "from": "cookbook", "minutes": 15 }] }] }

/** What a file's name ends with. */
const ST_PLAN_FILE = '.plan.json';
const stIsPlanFile = (name) => String(name || '').toLowerCase().endsWith(ST_PLAN_FILE);

/** The words of a part of the bank in a file, and back: "cookbook", "hard", "new", "starred", "due", "tag: reserving". */
const ST_FILE_FROM = { hard: 'result:poor', new: 'result:rest', due: 'result:due', starred: 'starred' };
function stFileFromOf(word) {
  const w = String(word || '').trim(); const low = w.toLowerCase();
  if (!w || low === 'all') return '';
  if (ST_FILE_FROM[low]) return ST_FILE_FROM[low];
  const tag = /^tag:\s*(.+)$/i.exec(w);
  return tag ? `tag:${tag[1]}` : /^(book|source|result|tag):/.test(w) ? w : `book:${w}`;
}
function stFileFromWords(from) {
  const hit = Object.entries(ST_FILE_FROM).find(([, v]) => v === from);
  return hit ? hit[0] : String(from || '').startsWith('tag:') ? `tag: ${from.slice(4)}` : String(from || '').replace(/^book:/, '');
}

/** A line of a phase's work, in a file: a word, or { do, from, minutes }; null when it is none Study knows. */
function stFileWorkOf(raw) {
  const o = typeof raw === 'string' ? { do: raw } : raw && typeof raw === 'object' ? raw : {};
  const say = String(o.do || o.what || '').trim().toLowerCase();
  const w = ST_PHASE_WORK.find((x) => x.what === say || x.label.toLowerCase() === say);
  return w ? { what: w.what, from: stFileFromOf(o.from), ...(Number(o.minutes) > 0 ? { minutes: Number(o.minutes) } : {}) } : null;
}

/** One version of hours from a file: a list of weeks, the first from the plan's start, each other from its own day. */
function stFileHoursOf(list, start) {
  const weeks = (Array.isArray(list) ? list : [list]).filter((w) => w && typeof w === 'object').map((w) => ({ from: stPlanDateOf(w.from) || '', week: stNewPlanWeek(w.week || w) }));
  const first = weeks.filter((w) => !w.from || (start && w.from <= start)).sort((a, b) => (a.from < b.from ? 1 : -1))[0] || { week: {} };
  return { studyDays: first.week, hoursFrom: stHoursFromOf(weeks.filter((w) => w !== first && w.from && (!start || w.from > start))) };
}

/**
 * A plan's file read: { form (what the plan's form takes), problem (words
 * when it cannot be used at all), notes ([words] on what was left out) }.
 * `papers` are the subject's ([{ id, name }]): a paper the file names and the
 * subject has not is said.
 */
function stPlanFileRead(text, papers = []) {
  let raw; try { raw = JSON.parse(String(text || '').replace(/^\uFEFF/, '')); } catch (err) { return { form: null, problem: `The plan file could not be read: ${String((err && err.message) || err)}`, notes: [] }; }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.phases)) return { form: null, problem: 'This is not a plan file: it has no list of phases.', notes: [] };
  const notes = []; const start = stPlanDateOf(raw.start); const exam = stPlanDateOf(raw.exam);
  const idOf = (name) => { const p = papers.find((x) => stSubjectSameName(x.name, String(name))); if (!p) notes.push(`${name} is not among the papers.`); return p ? Number(p.id) : 0; };
  const many = raw.hours && !Array.isArray(raw.hours) && Object.values(raw.hours).some((v) => v && typeof v === 'object');
  const versions = many ? Object.entries(raw.hours).map(([name, list]) => ({ name, ...stFileHoursOf(list, start) })) : [];
  const use = versions.find((v) => v.name === raw.use) || versions[0] || null;
  const own = use || stFileHoursOf(raw.hours || [], start);
  const phases = raw.phases.map((p, i) => {
    const name = String((p && p.name) || `Phase ${i + 1}`); const work = (Array.isArray(p && p.work) ? p.work : [p && p.work]).filter(Boolean);
    const lines = work.map((w) => { const l = stFileWorkOf(w); if (!l) notes.push(`${name}: "${typeof w === 'string' ? w : w.do || ''}" is not work Study knows.`); return l; }).filter(Boolean);
    const ids = Array.isArray(p && p.papers) ? p.papers.map(idOf).filter(Boolean) : [];
    return { name, start: stPlanDateOf(p && p.from) || '', end: stPlanDateOf(p && p.to) || '', rule: stPhaseRuleOf({ do: lines, how: /mix/i.test(String((p && p.how) || '')) ? 'mixed' : 'paper', papers: ids, perDay: p && p.perDay }) };
  });
  const order = Array.isArray(raw.papers) ? raw.papers.map(idOf).filter(Boolean) : [];
  return {
    problem: '', notes,
    form: {
      name: String(raw.name || ''), start: start || '', exam: exam || '', studyDays: own.studyDays, hoursFrom: own.hoursFrom, versions, version: use ? use.name : '', pace: stPaceOf(raw.minutes),
      timeOff: (Array.isArray(raw.timeOff) ? raw.timeOff : []).map((b) => ({ name: String((b && b.name) || 'Time off'), start: stPlanDateOf(b && b.from) || '', end: stPlanDateOf((b && b.to) || (b && b.from)) || '' })).filter((b) => b.start && b.end),
      catchUp: (Array.isArray(raw.catchUp) ? raw.catchUp : []).map((d) => stPlanDateOf(d)).filter(Boolean), phases, paperOrder: order,
    },
  };
}

/** A plan as a file's text; `papers` ([{ id, name }]) gives its papers' names. */
function stPlanFileWrite(plan, papers = []) {
  const nameOf = (id) => (papers.find((p) => Number(p.id) === Number(id)) || {}).name || '';
  const weeks = (v) => [{ from: plan.start, ...v.studyDays }, ...(v.hoursFrom || []).map((h) => ({ from: h.from, ...h.week }))];
  const line = (d) => (d.from || d.minutes ? { do: d.what, ...(d.from ? { from: stFileFromWords(d.from) } : {}), ...(d.minutes ? { minutes: d.minutes } : {}) } : d.what);
  const versions = plan.versions || [];
  return `${JSON.stringify({
    studyPlan: 1, name: plan.name, start: plan.start, exam: plan.exam,
    ...(versions.length ? { use: plan.version || versions[0].name, hours: Object.fromEntries(versions.map((v) => [v.name, weeks(v)])) } : { hours: weeks(plan) }),
    timeOff: (plan.timeOff || plan.breaks || []).filter((b) => b.source !== 'calendar').map((b) => ({ name: b.name, from: b.start, to: b.end })),
    catchUp: plan.catchUp || [...(plan.days || new Map())].filter(([, d]) => d.catchUp).map(([d]) => d).sort(),
    ...(Object.keys(plan.pace || {}).length ? { minutes: plan.pace } : {}),
    ...((plan.paperOrder || []).length ? { papers: plan.paperOrder.map(nameOf).filter(Boolean) } : {}),
    phases: (plan.phases || []).filter((p) => p.rule).map((p) => ({ name: p.name, from: p.start, to: p.end, how: p.rule.how === 'mixed' ? 'mixed' : 'paper by paper', work: p.rule.do.map(line), ...(p.rule.papers ? { papers: p.rule.papers.map(nameOf).filter(Boolean) } : {}), ...(p.rule.perDay ? { perDay: p.rule.perDay } : {}) })),
  }, null, 2)}\n`;
}
