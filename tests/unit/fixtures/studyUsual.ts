// studyUsual.ts — three phases as a person might set them, for tests whose
// subject is not the phases themselves: the papers one by one, everything
// mixed with coverage quizzes, then the practice exams up to the exam.
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** A phase of some problems added to the plan's own, `perDay` of them a day; `id` changes the one there is. */
export async function cook(X: any, planId: number, d: { id?: number; start: string; end: string; perDay?: number; name?: string }, today: string) {
  const now = (await X.stRecPlan(planId)).phases.filter((p: any) => p.id !== d.id).map((p: any) => ({ id: p.id, name: p.name, start: p.start, end: p.end, rule: p.rule }));
  return X.stRecPhasesSet(planId, [...now, { id: d.id || 0, name: d.name || 'Cook', start: d.start, end: d.end, rule: { do: [{ what: 'problems', from: 'source:rf' }], how: 'mixed', ...(d.perDay ? { perDay: d.perDay } : {}) } }], { today });
}

export function usual(start: string, exam: string) {
  const days = Math.round((Date.parse(exam) - Date.parse(start)) / 864e5);
  const last = Math.min(21, Math.floor(days / 4)); const mix = Math.min(28, Math.floor(days / 4));
  const exams = plus(exam, -last); const mixed = plus(exams, -mix);
  return [
    { id: 0, name: 'Learn', start, end: plus(mixed, -1), rule: { do: [{ what: 'read' }, { what: 'questions' }, { what: 'problems' }, { what: 'cards' }], how: 'paper' } },
    { id: 0, name: 'Mixed', start: mixed, end: plus(exams, -1), rule: { do: [{ what: 'questions' }, { what: 'problems' }, { what: 'quizzes' }], how: 'mixed' } },
    { id: 0, name: 'Practice Exams', start: exams, end: plus(exam, -1), rule: { do: [{ what: 'problems', from: 'result:poor' }, { what: 'exams' }, { what: 'due' }], how: 'mixed' } },
  ];
}
