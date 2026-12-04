// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 64: NEW PLAN — its phases
// ═══════════════════════════════════════════════════════════════════════════════
//
// The New Plan sheet's Phases box. The subject's material (its units' guide
// pages and problems, its practice exams: 29-placing.js, the counts coming in
// as the tools report them) is read when the sheet opens and again when a
// tool reports; the phases are proposed from it (19-plan-form-model.js) and
// proposed afresh while he has not changed one, as the dates, the week and
// the breaks change. Once he changes one they are his: each keeps its dates,
// its Work and its minutes, and what it holds follows its Work. Each phase
// says what it holds, the hours it needs and has, and Fits or how short.
// Create writes them as the plan's Study phases (29-plans.js); with no
// material there are none, and the plan has its one phase for the whole.

/** The words for what a Work holds: "36 pages", "15 problems", "3 exams", "15 quizzes". */
function stPlanHoldsWords(work, n) {
  const of = (ST_PLAN_PROPOSE.find((p) => p.work === work) || {}).of || 'pages';
  const word = { pages: ['page', 'pages'], problems: ['problem', 'problems'], hard: ['problem', 'problems'], exams: ['exam', 'exams'], quizzes: ['quiz', 'quizzes'] }[of];
  return `${n} ${n === 1 ? word[0] : word[1]}`;
}

/** How many items a Work holds, by the counts of the material. */
const stPlanItemsOf = (work, counts) => (counts[(ST_PLAN_PROPOSE.find((p) => p.work === work) || {}).of] || 0);

/** A name for a phase he added: its Work's usual name, numbered when another phase has it ("Problems 2"). */
function stPlanPhaseNameFor(work, phases, self) {
  const base = (ST_PLAN_PROPOSE.find((p) => p.work === work) || {}).name || work;
  const taken = new Set(phases.filter((p) => p !== self).map((p) => String(p.name || '').trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

/**
 * The Phases box, into `bd`. `input` makes a named field that refreshes the
 * sheet; `changed` is called when a phase changes the plan. Returns { box,
 * redraw (the form's dates or breaks moved), addPhase, removePhase }.
 */
function stPlanPhasesBox(ui, bd, ctx, form, { input, changed }) {
  const box = ui.createBlock(bd, 'div', { className: 'st-psheet__week', attrs: { role: 'group', 'aria-label': 'Phases' } });
  ui.createBlock(box, 'div', { className: 'st-psheet__weekhd', text: 'Phases' });
  const said = ui.createBlock(box, 'div', { className: 'st-psheet__words', attrs: { 'aria-live': 'polite' } });
  const list = ui.createBlock(box, 'div', { className: 'st-psheet__phases' });
  const addBtn = ui.createButton(box, { id: 'study.plan.addPhase', label: 'Add a Phase', icon: 'plus', kind: 'ghost', command: 'study.plan.addPhase' });
  const state = { counts: null, touched: false, key: 0, rows: new Map() };
  form.phases = [];

  const countsWords = (c) => [c.pages && `${c.pages} guide ${c.pages === 1 ? 'page' : 'pages'}`, c.problems && `${c.problems} ${c.problems === 1 ? 'problem' : 'problems'}`, c.exams && `${c.exams} practice ${c.exams === 1 ? 'exam' : 'exams'}`].filter(Boolean).join(', ');
  const hasMaterial = () => state.counts && (state.counts.pages || state.counts.problems || state.counts.exams);

  /** Set a live line's words only when they change, so a screen reader hears each change once. */
  const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  function sayWhat() {
    if (!state.counts) { put(said, 'Reading what the subject holds…'); return; }
    if (!hasMaterial()) { put(said, 'No guide pages, problems or practice exams found in this subject yet, so the plan has one phase from start to exam. Add phases here, or in Phases after.'); return; }
    put(said, `Sized from what the subject holds: ${countsWords(state.counts)}. Change any phase; what it needs and has follows.`);
  }

  function drawRow(p, n) {
    const row = ui.createBlock(list, 'div', { className: 'st-psheet__phase', attrs: { role: 'group', 'aria-label': `Phase ${n}` } });
    const top = ui.createBlock(row, 'div', { className: 'st-psheet__phase-top' });
    const touch = () => { state.touched = true; };
    const nameEl = input(top, { id: `study.plan.phase.${p.key}.name`, label: `Phase ${n}, its name`, value: p.name }, (v) => { p.name = v; p.named = true; touch(); });
    const work = ui.createSelect(top, {
      id: `study.plan.phase.${p.key}.work`, label: `Phase ${n}, its work`, value: p.work,
      items: ST_PLAN_WORKS.filter((w) => w !== 'Quizzes' || p.work === 'Quizzes').map((w) => ({ value: w, label: w })),
      onChange: (v) => {
        p.work = v; p.items = stPlanItemsOf(v, state.counts || {});
        // A name he has not typed follows the Work.
        if (!p.named) { p.name = stPlanPhaseNameFor(v, form.phases, p); nameEl.value = p.name; }
        touch(); changed();
      },
    });
    ctx.add(work);
    ui.createIconButton(top, { id: `study.plan.phase.${p.key}.remove`, icon: 'trash-2', title: `Remove Phase ${n}`, command: 'study.plan.removePhase', args: [p.key] });
    const bottom = ui.createBlock(row, 'div', { className: 'st-psheet__phase-bottom' });
    for (const [k, label] of [['start', 'first day'], ['end', 'last day']]) {
      const f = ui.createDateField(bottom, { id: `study.plan.phase.${p.key}.${k}`, label: `Phase ${n}, ${label}`, value: p[k], onChange: (v) => { p[k] = v; touch(); changed(); } });
      ctx.add(f);
    }
    const mins = ui.createBlock(bottom, 'span', { className: 'st-psheet__pair' });
    input(mins, { id: `study.plan.phase.${p.key}.minutes`, label: `Phase ${n}, minutes each`, value: String(p.minutes) }, (v) => { p.minutes = Math.max(0, Number(v) || 0); touch(); });
    ui.createBlock(mins, 'span', { className: 'st-subj__hint', text: 'min each', attrs: { 'aria-hidden': 'true' } });
    const fit = ui.createBlock(row, 'div', { className: 'st-psheet__phase-fit', attrs: { 'aria-live': 'polite' } });
    state.rows.set(p.key, { row, fit, p });
  }

  /** Every phase's line of numbers: what it holds, needs and has, and the fit. */
  function sayFits() {
    for (const { fit, p } of state.rows.values()) {
      const f = stPlanFormPhaseFit(form, p);
      put(fit, `${stPlanHoldsWords(p.work, p.items)}, needs ${stPlanH(f.needs)} h, has ${stPlanH(f.has)} h. ${stPlanFitShort(f)}`);
      fit.classList.toggle('st-psheet__phase-fit--short', !!f.short);
    }
  }

  function drawAll() {
    list.replaceChildren();
    state.rows.clear();
    form.phases.forEach((p, i) => drawRow(p, i + 1));
    sayFits();
  }

  /** Propose afresh (while he has changed none) and draw; else only the numbers. */
  function redraw() {
    sayWhat();
    if (!state.touched && state.counts) {
      const next = hasMaterial() ? stPlanProposePhases(form, state.counts) : [];
      const same = JSON.stringify(next) === JSON.stringify(form.phases.map(({ key, ...rest }) => rest));
      if (!same) {
        form.phases = next.map((p) => ({ ...p, key: ++state.key }));
        drawAll();
        return;
      }
    }
    if (state.counts) for (const p of form.phases) p.items = stPlanItemsOf(p.work, state.counts);
    sayFits();
  }

  async function readMaterial() {
    const placed = await stPlanPlacing(form.subjectId, null).catch(() => null);
    if (ctx.disposed()) return;
    state.counts = stPlanMaterialCounts(placed || {});
    redraw();
    changed();
  }

  function addPhase() {
    const days = stPlanFormStudyDays(form);
    const last = form.phases.length ? form.phases[form.phases.length - 1].end : '';
    const from = days.find((d) => !last || d.date > last) || days[days.length - 1];
    const day = from ? from.date : (stPlanDateOf(form.start) ? form.start : stPlanToday());
    const key = ++state.key;
    const p = { key, name: stPlanPhaseNameFor('Problems', form.phases, null), work: 'Problems', items: stPlanItemsOf('Problems', state.counts || {}), minutes: 15, start: day, end: day };
    form.phases.push(p);
    state.touched = true;
    drawRow(p, form.phases.length);
    sayFits();
    changed();
    const el = state.rows.get(key).row.querySelector('input');
    if (el) el.focus();
    return key;
  }

  function removePhase(key) {
    const at = form.phases.findIndex((p) => p.key === Number(key));
    if (at < 0) return false;
    form.phases.splice(at, 1);
    state.touched = true;
    drawAll(); // the rows after it are numbered again
    changed();
    addBtn.focus();
    return true;
  }

  // A tool's report (the problems Worksheets holds) can come in after the sheet opens: read the material again then.
  ctx.add({ dispose: bus.on('progress', () => { if (!ctx.disposed()) void readMaterial(); }) });
  sayWhat();
  void readMaterial();
  return { box, redraw, addPhase, removePhase };
}
