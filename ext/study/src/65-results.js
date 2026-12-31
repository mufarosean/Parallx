// ═══════════════════════════════════════════════════════════════════════════
// SECTION 65b: REVIEW — a session's answers as they were marked
// ═══════════════════════════════════════════════════════════════════════════
//
// renderReview: every answer of a session, or one problem of a quiz on its
// sheet, to see its solution and rate it (66-quiz-results.js). The results
// themselves are renderResults (60-pane.js).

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

// ── Review ──────────────────────────────────────────────────────────────────

async function renderReview(host, route, ctx) {
  const session = await stGetSession(route.sessionId);
  if (!session) throw new Error('This session no longer exists.');
  if (route.itemId) { await renderProblemReview(host, session, route.itemId, ctx); return; }
  const scope = stSessionScope(session);
  const materialIds = Array.isArray(scope.materialIds) ? scope.materialIds : [];
  const items = ((await stListSessionItems(session.id)) || []).slice().sort((a, b) => ((a.draw || 0) - (b.draw || 0)) || ((a.ord || 0) - (b.ord || 0)));
  const questions = await stQuestionMap(scope, items.map((i) => i.questionId));
  const concepts = new Map((await stSessionConcepts(materialIds, questions)).map((c) => [c.id, c]));

  const sess = stBlock(null, 'div', 'st-sess');
  host.appendChild(sess);
  stToolbar(sess, { name: session.name, sessionId: session.id, meta: 'Review', strand: false, closeTitle: 'Back to Results', onClose: () => ctx.setRoute({ view: 'results', sessionId: session.id }) });
  const main = stBlock(null, 'div', 'st-sess-main');
  sess.appendChild(main);
  const list = stBlock(null, 'div', 'st-review');
  main.appendChild(list);

  let n = 0;
  for (const item of items) {
    const q = questions.get(item.questionId);
    if (!q) continue;
    n++;
    list.appendChild(stReviewItemEl(item, q, concepts.get(q.conceptId), n));
  }
  if (!n) list.appendChild(stBlock(null, 'div', 'st-muted', 'No answers yet.'));
}
