// ═════════════════════════════════════════════════════════════════════
// SECTION 77: HIS QUIZZES ON THE APP'S HOME — the one left open, and them all
// ═════════════════════════════════════════════════════════════════════
//
// While a quiz is open with an answer in it, one card: how far it is, its
// name, Resume. Among the things last worked on, every quiz by last use. A
// quiz made for a day that holds no answer yet is waiting, not left open:
// it is in neither (stWaitingQuizzes).

const ST_HOME_QUIZZES_SQL = `SELECT s.id, s.name, s.started_at, s.finished_at, s.touched_at, p.name AS paper,
    (SELECT COUNT(*) FROM st_session_items i WHERE i.session_id = s.id) AS n,
    (SELECT COUNT(*) FROM st_session_items i WHERE i.session_id = s.id AND (i.answered_at > 0 OR EXISTS (SELECT 1 FROM st_sheet_work w WHERE w.session_id = s.id AND w.question_id = i.question_id AND w.completed = 1))) AS answered,
    EXISTS (SELECT 1 FROM st_sheet_work w WHERE w.session_id = s.id AND w.worked_at > 0) AS worked,
    (SELECT MAX(i.answered_at) FROM st_session_items i WHERE i.session_id = s.id) AS last_at
  FROM st_sessions s LEFT JOIN st_papers p ON p.id = s.paper_id`;

const stHomeQuizAt = (r) => Number(r.finished_at) || Math.max(Number(r.touched_at) || 0, Number(r.last_at) || 0, Number(r.started_at) || 0);

/** PURE. The quiz left open as a card, or null. */
function stHomeQuizCard(r) {
  if (!r || !(Number(r.n) > 0)) return null;
  const at = Math.max(1, Math.min(Number(r.answered) + 1, Number(r.n)));
  return { id: 'quiz', icon: 'list-checks', number: `${at} of ${r.n}`, line: `${r.name || 'Quiz'}, the quiz you left open.`, action: { label: 'Resume', icon: 'arrow-right', command: 'study.openQuiz', args: [Number(r.id)] } };
}

/** PURE. A quiz as a thing on Home. */
function stHomeQuizItem(r, open) {
  const n = Number(r.n) || 0;
  const at = Math.max(1, Math.min(Number(r.answered) + 1, n));
  return {
    id: String(r.id), title: r.name || 'Quiz', kind: 'Quiz', icon: 'list-checks', where: r.paper || undefined,
    summary: Number(r.finished_at) ? 'Completed.' : `Left open on question ${at} of ${n}.`,
    stat: { value: String(n), unit: n === 1 ? 'question' : 'questions' }, touchedAt: stHomeQuizAt(r), open: () => open(Number(r.id)),
  };
}

/** The quizzes that were begun, last used first. */
async function stHomeQuizzes(where = '', params = []) {
  const rows = (await db.all(`${ST_HOME_QUIZZES_SQL}${where}`, params)).filter((r) => Number(r.n) > 0 && (Number(r.finished_at) || Number(r.answered) || Number(r.worked)));
  return rows.sort((a, b) => stHomeQuizAt(b) - stHomeQuizAt(a));
}

async function stOpenQuizById(id) {
  const session = await stGetSession(Number(id));
  if (!session) return false;
  await stOpenPane({ view: session.finishedAt ? 'results' : 'session', sessionId: session.id });
  return true;
}

/** What both listen to: an answer, a session begun or finished, the data. */
const stHomeQuizHeard = (listener) => { const offs = [onDataChanged(() => listener()), bus.on('session', () => listener())]; return { dispose: () => { for (const off of offs) stOff(off); } }; };

function registerHomeQuizzes(context) {
  context.subscriptions.push(_api.commands.registerCommand('study.openQuiz', (id) => stOpenQuizById(id)));
  if (typeof _api.home?.registerCardProvider === 'function') {
    context.subscriptions.push(_api.home.registerCardProvider({ id: 'quiz', read: async () => stHomeQuizCard((await stHomeQuizzes(' WHERE s.finished_at = 0'))[0]), onDidChange: stHomeQuizHeard }));
  }
  if (typeof _api.home?.registerSource !== 'function') return;
  const open = (id) => void _api.commands.executeCommand('study.openQuiz', id);
  context.subscriptions.push(_api.home.registerSource({
    id: 'quizzes', label: 'Study',
    listRecent: async (limit) => (await stHomeQuizzes()).slice(0, limit).map((r) => stHomeQuizItem(r, open)),
    find: async (ids) => { const want = ids.map(Number).filter(Boolean); return want.length ? (await stHomeQuizzes(` WHERE s.id IN (${stPlaceholders(want)})`, want)).map((r) => stHomeQuizItem(r, open)) : []; },
    onDidChange: stHomeQuizHeard,
  }));
}
