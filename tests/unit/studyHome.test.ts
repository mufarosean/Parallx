// studyHome.test.ts — what is left of the old Home's pure parts, through the
// generated ext/study/main.js: his measured pace (the New Plan sheet) and
// Study's card on the app's Home. The drawn Home's own model is tested in
// studyHomeRecord.test.ts.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables as T } from '../../ext/study/main.js';

describe('his measured pace', () => {
  const { stPlanPace, stPlanPaceWords, stPlanRules, stPlanDays, stPlanPhases } = T;
  const log = (Kind: string, Minutes: unknown, Items: unknown) => ({ pageId: 'r', title: '', values: { Kind, Minutes, Items } });

  it('is minutes per item by kind and over all, from the rows that hold both', () => {
    const p = stPlanPace([log('Problems', 60, 6), log('Problems', 30, 4), log('Cards', 10, 20), log('Reading', 45, null), log('Questions', 0, 5)]);
    expect(p.kinds.problems).toEqual({ per: 9, items: 10, minutes: 90 });
    expect(p.kinds.cards).toEqual({ per: 0.5, items: 20, minutes: 10 });
    expect(p.kinds.reading).toBeUndefined();
    expect(p.kinds.questions).toBeUndefined();
    expect(p.all).toEqual({ per: 3.33, items: 30, minutes: 100 });
  });
  it('gives no pace from fewer than five items: that is one sitting, not a pace', () => {
    const p = stPlanPace([log('Problems', 40, 4)]);
    expect(p.all).toBeNull();
    expect(p.kinds).toEqual({});
    expect(stPlanPace(null)).toEqual({ all: null, kinds: {} });
  });
  it('is set beside the minutes per item he gave a phase, and stands in for them when he gave none', () => {
    let n = 0;
    const row = (title: string, values: Record<string, unknown>) => ({ pageId: `p-${++n}`, title, values });
    const rules = (minutes: unknown) => stPlanRules({
      plan: { 'Exam Date': '2027-02-01', 'Start Date': '2027-01-04', 'Hours Goal': 0, Following: 'Standard' },
      week: [row('Every day', { Days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], Account: 'Personal', Floor: 1, Standard: 2, Stretch: 3 })],
      phases: [row('Problems', { Kind: 'Study', Start: '2027-01-04', End: '2027-01-31', Items: 600, 'Minutes per Item': minutes })],
    });
    const pace = stPlanPace([log('Problems', 900, 100)]);          // 9 min an item
    const given = rules(5);
    const [a] = stPlanPhases(given, stPlanDays(given), pace);      // 28 days at 2 h is 56 h
    expect(a.fit).toMatchObject({ needs: 50, short: ['Floor'], given: true, measured: { per: 9, items: 100, needs: 90, short: ['Floor', 'Standard', 'Stretch'] } });
    const none = rules(null);
    const [b] = stPlanPhases(none, stPlanDays(none), pace);
    expect(b.fit).toMatchObject({ needs: 90, given: false });
    const [c] = stPlanPhases(none, stPlanDays(none));
    expect(c.fit).toBeNull();
  });
  it('is said with what it rests on', () => {
    expect(stPlanPaceWords({ per: 9, items: 100, needs: 90 }, 56)).toBe('At your pace (9 min an item, over 100 items) it needs 90 h, has 56 h.');
    expect(stPlanPaceWords({ per: 4, items: 30, needs: 40 }, 56)).toBe('At your pace (4 min an item, over 30 items) it fits: 40 h of work in 56 h.');
    expect(stPlanPaceWords(null, 56)).toBe('');
  });
});

describe('stHomeCard: Study\'s card on the app\'s Home', () => {
  const subject = (name: string, bankId: number, today: { phase: string; planned: number; done: number } | null) =>
    ({ id: bankId, name, bankId, plan: today === undefined ? null : { today } });

  it('has no card when no plan gives today any hours', () => {
    expect(T.stHomeCard({ subjects: [] })).toBeNull();
    expect(T.stHomeCard({ subjects: [{ id: 1, name: 'Exam 7', bankId: 4, plan: null }] })).toBeNull();
    expect(T.stHomeCard({ subjects: [subject('Exam 7', 4, null)] })).toBeNull();
    expect(T.stHomeCard({ subjects: [subject('Exam 7', 4, { phase: 'Reading', planned: 0, done: 0 })] })).toBeNull();
  });

  it('says the hours planned today, the subject and its phase, and starts a session on it', () => {
    expect(T.stHomeCard({ subjects: [subject('Exam 7', 4, { phase: 'Reading', planned: 2, done: 0 })] })).toEqual({
      id: 'today', icon: 'px-study', number: '2', unit: 'hours planned', line: 'Exam 7, Reading. Not started.',
      action: { label: 'Start Session', icon: 'play', command: 'study.open', args: [{ bankIds: [4] }] },
    });
  });

  it('says one hour in the singular and what is done', () => {
    const card = T.stHomeCard({ subjects: [subject('Exam 7', 4, { phase: '', planned: 1, done: 0.5 })] });
    expect(card).toMatchObject({ number: '1', unit: 'hour planned', line: 'Exam 7. 0.5 h done.' });
  });

  it('adds every subject\'s hours and starts on the one with the most today', () => {
    const card = T.stHomeCard({ subjects: [
      subject('Exam 7', 4, { phase: 'Reading', planned: 1.5, done: 0.25 }),
      subject('Exam 8', 9, { phase: 'Practice', planned: 2, done: 0.5 }),
      subject('Exam 9', 11, null),
    ] });
    expect(card).toMatchObject({ number: '3.5', line: '2 subjects. 0.8 h done.' });
    expect(card.action.args).toEqual([{ bankIds: [9] }]);
  });
});

describe('Study on the app\'s Home: its subjects and its first step', () => {
  const now = new Date(2026, 11, 22, 9, 0).getTime();
  it('gives each subject as a thing, the one last worked on first', () => {
    const opened: number[] = [];
    const items = T.stHomeSubjectItems([
      { id: 1, name: 'Exam 7', created_at: new Date(2026, 10, 1).getTime(), papers: 22, last_day: '2026-12-20' },
      { id: 2, name: 'Exam 8', created_at: new Date(2026, 10, 2).getTime(), papers: 1, last_day: '2026-12-22' },
      { id: 3, name: 'Exam 9', created_at: new Date(2026, 10, 3).getTime(), papers: 0, last_day: null },
    ], now, (id: number) => opened.push(id));
    expect(items.map((i: { title: string }) => i.title)).toEqual(['Exam 8', 'Exam 7', 'Exam 9']);
    expect(items[0]).toMatchObject({ id: '2', kind: 'Subject', stat: { value: '1', unit: 'paper' }, touchedAt: now }); // worked on today: not later than now
    expect(items[1]).toMatchObject({ stat: { value: '22', unit: 'papers' }, summary: 'Last worked on 2026-12-20.', touchedAt: new Date(2026, 11, 20, 23, 59).getTime() });
    expect(items[2]).toMatchObject({ summary: 'No work logged yet.', touchedAt: new Date(2026, 10, 3).getTime() });
    items[1].open();
    expect(opened).toEqual([1]);
  });
  it('has a first step with no number', () => {
    expect(T.ST_HOME_FIRST_STEP.number).toBeUndefined();
    expect(T.ST_HOME_FIRST_STEP.action.command).toBe('study.newSubject');
  });
});
