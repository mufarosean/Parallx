// ═══════════════════════════════════════════════════════════════════════════
// SECTION 67: PROGRESS — a place of a subject
// ═══════════════════════════════════════════════════════════════════════════

/** The Progress place of a subject. */
async function renderProgress(host, route, ctx) {
  const data = await stPapersLoad(route.subjectId, stPlanToday());
  if (ctx.disposed()) return;
  const pane = stBlock(host, 'div', 'st-home');
  const inner = stBlock(pane, 'div', 'st-home__in');
  const p = stPageParts(ctx, pane, inner, () => data);
  const head = p.block(inner, 'st-home__head');
  if (data.state !== 'papers') { stStudyHead(head, p, { view: 'progress' }); stPageEmpty(p.block(inner, 'st-home__empty'), p, data.state, 'study.progress'); return; }
  stStudyHead(head, p, { view: 'progress', plan: data.plan, subject: data.subject, today: stPlanToday(), title: data.subject.name });
}
