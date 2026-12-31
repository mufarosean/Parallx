// ═════════════════════════════════════════════════════════════════════════════
// SECTION 19b: PROBLEMS A TOOL CHOOSES — new, starred, due again (pure)
// ═════════════════════════════════════════════════════════════════════════════
//
// Three kinds of task name problems by what they are to him, not by paper and
// number: never worked, starred, or due again. Which those are only the tool
// that holds them knows, so the task says how many and the tool chooses when
// it is started (`pick` in the progress seam). Such a task can stand on many
// days at once: a steady count of new problems across the plan, or a starred
// set gone over every day, which shrinks as he takes stars off.

/** The words of each: with a count, one, and with none. */
const ST_PICKS = {
  new: { many: 'new problems', one: 'new problem', all: 'New problems', minutes: 15 },
  starred: { many: 'starred problems', one: 'starred problem', all: 'Every starred problem', minutes: 10 },
  due: { many: 'problems due again', one: 'problem due again', all: 'Problems due again', minutes: 10 },
};

/** Is this kind of task one whose problems a tool chooses? */
const stIsPick = (kind) => Object.prototype.hasOwnProperty.call(ST_PICKS, String(kind));

/** A task's words: "12 new problems", "Every starred problem, Mack (1994)", "8 starred problems tagged final". */
function stPickWords(kind, { count = 0, paper = '', tag = '' } = {}) {
  const p = ST_PICKS[kind];
  if (!p) return '';
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const t = String(tag || '').trim();
  return `${n ? `${n} ${n === 1 ? p.one : p.many}` : p.all}${t ? ` tagged ${t}` : ''}${paper ? `, ${paper}` : ''}`;
}

/** What such words mean ({ kind, count, unit, tag }), or null: the way back from stPickWords. */
function stPickOfWords(words) {
  const s = String(words ?? '').trim();
  for (const [kind, p] of Object.entries(ST_PICKS)) {
    const m = new RegExp(`^(?:(\\d+) (?:${p.many}|${p.one})|${p.all})(?: tagged ([^,]+))?(?:, (.+))?$`).exec(s);
    if (m) return { kind, count: Number(m[1]) || 0, tag: (m[2] || '').trim(), unit: m[3] || '' };
  }
  return null;
}

/** The minutes such a task takes to begin with, by its count; 0 with no count: nothing is guessed. */
const stPickMinutes = (kind, count) => (ST_PICKS[kind] ? ST_PICKS[kind].minutes * Math.max(0, Math.floor(Number(count) || 0)) : 0);

/** Tasks that say how many of what, and so name themselves: the three above and the plan's own kinds. */
const ST_COUNTED = {
  questions: { many: 'questions', one: 'question', all: 'Questions', minutes: 3 },
  problems: { many: 'problems', one: 'problem', all: 'Problems', minutes: 15 },
  mixed: { many: 'mixed problems', one: 'mixed problem', all: 'Mixed problems', minutes: 10 },
  hard: { many: 'hard problems', one: 'hard problem', all: 'Hard problems', minutes: 15 },
  ...ST_PICKS,
};
const stIsCounted = (kind) => Object.prototype.hasOwnProperty.call(ST_COUNTED, String(kind));

/** What a task he gives no title is called, from its kind, count, tag and paper; '' when only he can say. */
function stTaskAutoTitle(kind, { count = 0, paper = '', tag = '' } = {}) {
  const p = ST_COUNTED[kind];
  if (stIsPick(kind)) return stPickWords(kind, { count, paper, tag });
  if (p) { const n = Math.max(0, Math.floor(Number(count) || 0)); return `${n ? `${n} ${n === 1 ? p.one : p.many}` : p.all}${tag ? ` tagged ${tag}` : ''}${paper ? ` on ${paper}` : ''}`; }
  if (!paper) return '';
  return kind === 'read' ? `Read ${paper}` : kind === 'notes' ? `Notes on ${paper}` : kind === 'cards' ? `Cards on ${paper}` : '';
}

/** The minutes a task takes to begin with, by its kind and count; a counted one with no count is ten of them. */
function stTaskAutoMinutes(kind, count) {
  if (stIsCounted(kind)) return ST_COUNTED[kind].minutes * (Math.max(0, Math.floor(Number(count) || 0)) || 10);
  return { read: 60, notes: 30, cards: 15 }[kind] || 0;
}

/** How far a task can repeat: a week, its phase, to the exam. */
const ST_REPEATS = ['week', 'phase', 'exam'];

/** How far a task repeats, as he picks it: its value and words. `phase` only while the day is in one. */
function stRepeatChoices(plan, date) {
  return [
    { value: '', label: 'This day only' },
    { value: 'week', label: 'Each study day for a week' },
    ...(plan && stDayPhaseOn(plan.phases, date) ? [{ value: 'phase', label: 'Each study day of this phase' }] : []),
    { value: 'exam', label: 'Each study day to the exam' },
  ];
}

/** The days a repeated task stands on: the days from `date` that have hours, to a week on, the end of the phase or the day before the exam. */
function stRepeatDays(plan, date, repeat) {
  if (!ST_REPEATS.includes(repeat)) return [date];
  if (!plan || !plan.exam || !stPlanDateOf(date)) return [];
  const last = stPlanAddDays(plan.exam, -1);
  const phase = repeat === 'phase' ? stDayPhaseOn(plan.phases, date) : null;
  const to = repeat === 'week' ? stPlanAddDays(date, 6) : repeat === 'phase' ? (phase ? phase.end : date) : last;
  const out = [];
  for (let d = date; d <= to && d <= last && out.length < 400; d = stPlanAddDays(d, 1)) if (!stDayEffective(plan, d).off) out.push(d);
  return out;
}
