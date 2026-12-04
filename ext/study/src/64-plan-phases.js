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
 * A field with its visible label over it, in a row of fields: `make(cell)` builds the field. The label is
 * hidden from screen readers, the field's own name ("Phase 2, first day") already holding its words.
 */
function stPlanLabelled(ui, into, text, make, extra = '') {
  const cell = ui.createBlock(into, 'div', { className: `st-psheet__fcell${extra ? ` ${extra}` : ''}` });
  ui.createBlock(cell, 'span', { className: 'st-psheet__flab', text, attrs: { 'aria-hidden': 'true' } });
  return make(cell);
}

/** The works a phase may take: what the subject holds (all when it holds nothing yet), and the one it has. */
function stPlanWorksFor(counts, current) {
  const any = counts && (counts.pages || counts.problems || counts.exams || counts.quizzes);
  return ST_PLAN_WORKS.filter((w) => w === current || (any ? stPlanItemsOf(w, counts) > 0 : w !== 'Quizzes'));
}

/**
 * The Phases box, into `bd`. `input` makes a named field that refreshes the sheet (its fourth argument
 * takes what is to be disposed with the field's row); `changed` is called when a phase changes the plan.
 * Returns { box, redraw (the form's dates or breaks moved), addPhase, removePhase }.
 */
function stPlanPhasesBox(ui, bd, ctx, form, { input, changed }) {
  const box = ui.createBlock(bd, 'div', { className: 'st-psheet__week', attrs: { role: 'group', 'aria-label': 'Phases' } });
  ui.createBlock(box, 'div', { className: 'st-psheet__weekhd', text: 'Phases' });
  const said = ui.createBlock(box, 'div', { className: 'st-psheet__words', attrs: { 'aria-live': 'polite' } });
  const list = ui.createBlock(box, 'div', { className: 'st-psheet__phases' });
  // What a change did to the fit, said once: the numbers lines are not live, or each keystroke would read every phase out.
  const heard = ui.createBlock(box, 'div', { className: 'px-visually-hidden', attrs: { 'aria-live': 'polite' } });
  const addBtn = ui.createButton(box, { id: 'study.plan.addPhase', label: 'Add a Phase', icon: 'plus', kind: 'ghost', command: 'study.plan.addPhase' });
  // rows: key → { row, fit, p, work (its select), bag (what goes with the row) }. read: the newest material read.
  const state = { counts: null, touched: false, key: 0, rows: new Map(), read: 0, waiting: false };
  form.phases = [];

  const countsWords = (c) => [c.pages && `${c.pages} guide ${c.pages === 1 ? 'page' : 'pages'}`, c.problems && `${c.problems} ${c.problems === 1 ? 'problem' : 'problems'}`, c.exams && `${c.exams} practice ${c.exams === 1 ? 'exam' : 'exams'}`].filter(Boolean).join(', ');
  const hasMaterial = () => state.counts && (state.counts.pages || state.counts.problems || state.counts.exams);
  const worksOf = (p) => stPlanWorksFor(state.counts, p.work).map((w) => ({ value: w, label: w }));

  /** Set a live line's words only when they change, so a screen reader hears each change once. */
  const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  function sayWhat() {
    if (!state.counts) { put(said, 'Reading what the subject holds…'); return; }
    if (!hasMaterial()) { put(said, 'No guide pages, problems or practice exams found in this subject yet, so the plan has one phase from start to exam. Add phases here, or in Phases after.'); return; }
    put(said, `Sized from what the subject holds: ${countsWords(state.counts)}. Change any phase; what it needs and has follows.`);
  }

  function drawRow(p, n) {
    const bag = [];
    const own = (d) => { bag.push(d); return d; };
    const row = ui.createBlock(list, 'div', { className: 'st-psheet__phase', attrs: { role: 'group', 'aria-label': `Phase ${n}` } });
    const fields = ui.createBlock(row, 'div', { className: 'st-psheet__phase-fields' });
    const touch = () => { state.touched = true; };
    const nameEl = stPlanLabelled(ui, fields, 'Name', (cell) => input(cell, { id: `study.plan.phase.${p.key}.name`, label: `Phase ${n}, its name`, value: p.name }, (v) => { p.name = v; p.named = true; touch(); }, own), 'st-psheet__fcell--name');
    const work = stPlanLabelled(ui, fields, 'Work', (cell) => own(ui.createSelect(cell, {
      id: `study.plan.phase.${p.key}.work`, label: `Phase ${n}, its work`, value: p.work, items: worksOf(p),
      onChange: (v) => {
        p.work = v; p.items = stPlanItemsOf(v, state.counts || {});
        // A name he has not typed follows the Work.
        if (!p.named) { p.name = stPlanPhaseNameFor(v, form.phases, p); nameEl.value = p.name; }
        touch(); changed();
      },
    })), 'st-psheet__fcell--work');
    for (const [k, label, words] of [['start', 'first day', 'First day'], ['end', 'last day', 'Last day']]) {
      stPlanLabelled(ui, fields, words, (cell) => own(ui.createDateField(cell, { id: `study.plan.phase.${p.key}.${k}`, label: `Phase ${n}, ${label}`, value: p[k], onChange: (v) => { p[k] = v; touch(); changed(); } })), `st-psheet__fcell--${k}`);
    }
    stPlanLabelled(ui, fields, 'Minutes each', (cell) => input(cell, { id: `study.plan.phase.${p.key}.minutes`, label: `Phase ${n}, minutes each`, value: String(p.minutes) }, (v) => { p.minutes = Math.max(0, Number(v) || 0); touch(); }, own), 'st-psheet__fcell--num');
    const rm = ui.createBlock(fields, 'div', { className: 'st-psheet__fcell--remove' });
    ui.createIconButton(rm, { id: `study.plan.phase.${p.key}.remove`, icon: 'trash-2', title: `Remove Phase ${n}`, command: 'study.plan.removePhase', args: [p.key] });
    // Its numbers on a line of their own under the fields, in the same grid: they belong to this phase's fields.
    const fit = ui.createBlock(fields, 'div', { className: 'st-psheet__phase-fit' });
    state.rows.set(p.key, { row, fit, p, work, bag, works: JSON.stringify(worksOf(p)), short: null });
  }

  /** Every phase's line of numbers: what it holds, needs and has, and the fit. */
  function sayFits() {
    const turned = [];
    for (const r of state.rows.values()) {
      const f = stPlanFormPhaseFit(form, r.p);
      put(r.fit, `${stPlanHoldsWords(r.p.work, r.p.items)}, needs ${stPlanH(f.needs)} h, has ${stPlanH(f.has)} h. ${stPlanFitShort(f)}`);
      r.fit.classList.toggle('st-psheet__phase-fit--short', !!f.short);
      // A phase that goes from fitting to short, or back, is told; a row just drawn is not (it is read where it stands).
      if (r.short !== null && r.short !== !!f.short) turned.push(`${String(r.p.name || '').trim() || r.p.work} ${f.short ? `is now ${stPlanH(f.short)} h short` : 'fits now'}.`);
      r.short = !!f.short;
    }
    if (turned.length) put(heard, turned.join(' '));
  }

  function drawAll() {
    for (const r of state.rows.values()) for (const d of r.bag) d.dispose();
    list.replaceChildren();
    state.rows.clear();
    form.phases.forEach((p, i) => drawRow(p, i + 1));
    sayFits();
  }

  /** He is in a phase: a field of it has the focus, or its Work list or a date picker is open. */
  const inUse = () => list.contains(document.activeElement) || !!list.querySelector('[aria-expanded="true"]');

  /** Propose afresh (while he has changed none) and draw; else only the numbers. */
  function redraw() {
    sayWhat();
    if (!state.touched && state.counts) {
      const next = hasMaterial() ? stPlanProposePhases(form, state.counts) : [];
      const same = JSON.stringify(next) === JSON.stringify(form.phases.map(({ key, ...rest }) => rest));
      // Never redrawn under him: while he is in a phase, the new proposal waits until he leaves the phases.
      if (!same && inUse()) state.waiting = true;
      else if (!same) {
        state.waiting = false;
        form.phases = next.map((p) => ({ ...p, key: ++state.key }));
        drawAll();
        return;
      }
    }
    if (state.counts) {
      for (const p of form.phases) p.items = stPlanItemsOf(p.work, state.counts);
      // A Work list is set again only when what it offers changed (not on every keystroke, nor under him while it is open).
      for (const r of state.rows.values()) {
        const works = JSON.stringify(worksOf(r.p));
        if (works !== r.works && r.work.element.getAttribute('aria-expanded') !== 'true' && !r.work.element.querySelector('[aria-expanded="true"]')) { r.works = works; r.work.setItems(worksOf(r.p)); }
      }
    }
    sayFits();
  }
  list.addEventListener('focusout', () => {
    // After the focus has moved: a picker that opened takes it to the body, and he is still in the phase.
    setTimeout(() => { if (state.waiting && !ctx.disposed() && !inUse()) { redraw(); changed(); } }, 0);
  });

  async function readMaterial() {
    const mine = ++state.read;
    const placed = await stPlanPlacing(form.subjectId, null).catch(() => null);
    // A read begun later (a tool reported meanwhile) has the newer counts: this one is dropped.
    if (ctx.disposed() || mine !== state.read) return;
    state.counts = stPlanMaterialCounts(placed || {});
    redraw();
    changed();
  }

  function addPhase() {
    const days = stPlanFormStudyDays(form);
    const last = form.phases.length ? form.phases[form.phases.length - 1].end : '';
    const from = days.find((d) => !last || d.date > last) || days[days.length - 1];
    const day = from ? from.date : (stPlanDateOf(form.start) ? form.start : stPlanToday());
    // The first work the subject holds, in study order; Read when it holds nothing yet.
    const work = (ST_PLAN_PROPOSE.find((w) => w.work !== 'Quizzes' && stPlanItemsOf(w.work, state.counts || {}) > 0) || { work: 'Read' }).work;
    const minutes = (ST_PLAN_PROPOSE.find((w) => w.work === work) || { minutes: 15 }).minutes;
    const key = ++state.key;
    const p = { key, name: stPlanPhaseNameFor(work, form.phases, null), work, items: stPlanItemsOf(work, state.counts || {}), minutes, start: day, end: day };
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

  // A tool's report (the problems a tool holds) can come in after the sheet opens: read the material again then.
  ctx.add({ dispose: bus.on('progress', () => { if (!ctx.disposed()) void readMaterial(); }) });
  // The rows' controls go with the sheet.
  ctx.add({ dispose: () => { for (const r of state.rows.values()) for (const d of r.bag) d.dispose(); state.rows.clear(); } });
  sayWhat();
  void readMaterial();
  return { box, redraw, addPhase, removePhase };
}
