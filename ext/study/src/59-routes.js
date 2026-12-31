// ═══════════════════════════════════════════════════════════════════════════
// SECTION 59: ROUTES — the tab each view lives in, back from its id, its name
// ═══════════════════════════════════════════════════════════════════════════

/** The tab a route lives in. */
function stRouteInstanceId(route) {
  if (!route) return 'setup';
  if (route.view === 'setup') return 'setup';
  if (route.view === 'home') return 'home';
  if (route.view === 'newSubject') return 'new-subject';
  if (route.view === 'papers') return `papers-${Number(route.subjectId) || 0}-${Number(route.paperId) || 0}`;
  if (route.view === 'weak' || route.view === 'marked') return route.view;
  if (route.view === 'questions' || route.view === 'progress') return `${route.view}-${Number(route.subjectId) || 0}`;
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
  m = /^(questions|progress)-(\d+)$/.exec(id);
  if (m) return { view: m[1], ...(Number(m[2]) ? { subjectId: Number(m[2]) } : {}) };
  m = /^papers-(\d+)-(\d+)$/.exec(id);
  if (m) return { view: 'papers', ...(Number(m[1]) ? { subjectId: Number(m[1]) } : {}), ...(Number(m[2]) ? { paperId: Number(m[2]) } : {}) };
  // An older build's subject and a unit: Papers on the subject.
  m = /^(?:subject|unit)-(\d+)(?:-.+)?$/.exec(id);
  if (m) return { view: 'papers', subjectId: Number(m[1]) };
  m = /^plan-(\d+)$/.exec(id);
  if (m) return { view: 'plan', planId: Number(m[1]) };
  return { view: 'setup', materialIds: [] };
}

async function stRouteTitle(route) {
  try {
    if (route.view === 'home') return 'Study';
    if (route.view === 'setup') return 'New Session';
    if (route.view === 'newSubject') return 'New Subject';
    if (route.view === 'papers') return 'Papers';
    if (route.view === 'questions') return 'Questions';
    if (route.view === 'progress') return 'Progress';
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
