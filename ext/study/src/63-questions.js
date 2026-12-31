// ═══════════════════════════════════════════════════════════════════════════
// SECTION 63: QUESTIONS — a place of a subject
// ═══════════════════════════════════════════════════════════════════════════

/** The Questions place of a subject. */
async function renderQuestions(host, route, ctx) {
  const data = await stPapersLoad(route.subjectId, stPlanToday());
  if (ctx.disposed()) return;
  const pane = stBlock(host, 'div', 'st-home');
  const inner = stBlock(pane, 'div', 'st-home__in');
  const p = stPageParts(ctx, pane, inner, () => data);
  const head = p.block(inner, 'st-home__head');
  if (data.state !== 'papers') { stStudyHead(head, p, { view: 'questions' }); stPageEmpty(p.block(inner, 'st-home__empty'), p, data.state, 'study.questions'); return; }
  stStudyHead(head, p, { view: 'questions', plan: data.plan, subject: data.subject, today: stPlanToday(), title: data.subject.name });
}
