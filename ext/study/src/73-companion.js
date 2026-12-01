// ─── The companion ──────────────────────────────────────────────────────────
//
// What Study tells the companion while it runs: its sessions and subjects
// (found by search and read by the AI), and each plan's exam date as
// something expected. All of it leaves with the extension.

/** A session as a record: its name is its title. */
function stCompanionSession(s) {
  const done = Number(s.finishedAt) > 0;
  return {
    id: `session-${s.id}`,
    title: String(s.name || `Session ${s.id}`),
    text: `A study session${s.mode ? ` (${s.mode})` : ''}. ${done ? 'Finished' : `Open, at question ${Number(s.position || 0) + 1} of ${s.size}`}. Started ${new Date(s.startedAt).toLocaleString()}.`,
    uri: `parallx://study/session/${s.id}`,
    updatedAt: s.finishedAt || s.startedAt || undefined,
  };
}

/** A subject as a record. */
function stCompanionSubject(subject) {
  return {
    id: `subject-${subject.id}`,
    title: String(subject.name),
    text: 'A subject in Study: its units, questions and work log.',
    open: () => { void stOpenPane({ view: 'subject', subjectId: subject.id }); },
  };
}

function stCompanionMatches(record, words) {
  const hay = `${record.title} ${record.text || ''}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** The exam of each plan as something expected, by the plan's Exam Date. */
async function stCompanionExams() {
  const door = stSubjectDoor();
  if (!door) return [];
  const plans = await db.all('SELECT id, name, plan_db FROM st_plans ORDER BY id');
  const out = [];
  for (const plan of plans) {
    try {
      const rows = await door.listRows(plan.plan_db);
      const exam = stPlanDateOf(stPlanCell(rows[0] ? rows[0].values : null, 'Exam Date'));
      if (!exam) continue;
      const dueAt = new Date(`${exam}T00:00:00`).getTime();
      if (Number.isFinite(dueAt)) out.push({ id: `exam-${plan.id}`, objective: `The exam for ${plan.name}`, dueAt, detail: `Exam date ${exam}` });
    } catch { /* a plan whose table is gone holds no date */ }
  }
  return out;
}

function registerCompanion(context) {
  const companion = _api.companion;
  if (!companion) return;
  const all = async () => {
    const [sessions, subjects] = await Promise.all([stListSessions().catch(() => []), stListSubjects().catch(() => [])]);
    return [...sessions.map(stCompanionSession), ...subjects.map(stCompanionSubject)];
  };
  try {
    if (typeof companion.registerRecords === 'function') {
      context.subscriptions.push(companion.registerRecords({
        kind: 'study',
        label: 'Study',
        search: async (query, limit) => {
          const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
          return (await all()).filter((r) => stCompanionMatches(r, words)).slice(0, limit);
        },
        recent: async (limit) => (await all()).slice(0, limit),
      }));
    }
    if (typeof companion.registerExpectations === 'function') {
      context.subscriptions.push(companion.registerExpectations({
        list: () => stCompanionExams(),
        onDidChange: (listener) => onDataChanged(listener),
      }));
    }
  } catch (err) {
    console.warn('[Study] companion registration failed:', err);
  }
}
