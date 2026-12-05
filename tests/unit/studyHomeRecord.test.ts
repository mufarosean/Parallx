// studyHomeRecord.test.ts — what Study's Home says, worked out
// (ext/study/src/18-home-model.js), a paper's doors (61-paper-card.js) and
// when the old plan is still enough to be taken into the record. Every date
// and every clock reading is handed in.

import { describe, it, expect } from 'vitest';
// @ts-expect-error — JS module with no types
import { __testables as T } from '../../ext/study/main.js';

// Start Wednesday 2027-01-06, exam Monday 2027-02-01. Three hours Monday to Thursday, four on Saturday.
const plan = (days: [string, any][] = []) => ({
  id: 1, name: 'Spring', start: '2027-01-06', exam: '2027-02-01',
  studyDays: { Mon: 3, Tue: 3, Wed: 3, Thu: 3, Sat: 4 },
  breaks: [{ name: 'Trip', start: '2027-01-14', end: '2027-01-16' }],
  phases: [{ id: 1, name: 'Reading', start: '2027-01-06', end: '2027-01-20', ord: 1 }, { id: 2, name: 'Problems', start: '2027-01-21', end: '2027-01-31', ord: 2 }],
  days: new Map(days),
});
const task = (id: number, date: string, more: Record<string, unknown> = {}) => ({ id, date, ord: id, paperId: 0, kind: 'read', title: `Task ${id}`, minutesPlanned: 30, minutesDone: null, doneAt: 0, doneOn: '', ...more });
const names: Record<number, string> = { 7: 'Mack (1994)', 8: 'Venter (1998)' };
const paperName = (id: number) => names[id] || '';
const by = (tasks: any[]) => { const m = new Map<string, any[]>(); for (const t of tasks) m.set(t.date, [...(m.get(t.date) || []), t]); return m; };

describe('dates and days in words', () => {
  it('says a date day first, with its year or its weekday when asked', () => {
    expect(T.stHomeDate('2027-04-30', { year: true })).toBe('30 April 2027');
    expect(T.stHomeDate('2026-12-05', { weekday: true })).toBe('Saturday 5 December');
    expect(T.stHomeDate('not a date')).toBe('');
  });

  it('names a day from today: today, tomorrow, yesterday, its weekday inside a week, else its date', () => {
    expect(T.stHomeDayName('2027-01-07', '2027-01-07')).toBe('Today');
    expect(T.stHomeDayName('2027-01-08', '2027-01-07')).toBe('Tomorrow');
    expect(T.stHomeDayName('2027-01-06', '2027-01-07')).toBe('Yesterday');
    expect(T.stHomeDayName('2027-01-04', '2027-01-07')).toBe('Monday');
    expect(T.stHomeDayName('2027-01-21', '2027-01-07')).toBe('21 January');
    expect(T.stHomeFrom('2027-01-06', '2027-01-07')).toBe('From yesterday');
    expect(T.stHomeFrom('2027-01-04', '2027-01-07')).toBe('From Monday');
    expect(T.stHomeFrom('2026-12-20', '2027-01-07')).toBe('From 20 December');
  });
});

describe('the exam line', () => {
  it('says the date, the week, the phase, the days to go and the hours this week', () => {
    expect(T.stHomeExamLine(plan(), '2027-01-07', { planned: 13, done: 0.5 })).toEqual({
      date: '1 February 2027', week: { n: 1, of: 5 }, phase: 'Reading', daysToGo: 25, done: '0.5', planned: '13', before: false, over: false,
    });
  });

  it('knows a plan that has not started and one whose exam has come', () => {
    expect(T.stHomeExamLine(plan(), '2027-01-02', null)).toMatchObject({ before: true, over: false, done: '0', planned: '0', phase: '' });
    expect(T.stHomeExamLine(plan(), '2027-02-01', null)).toMatchObject({ before: false, over: true, daysToGo: 0 });
  });
});

describe('the line of weeks', () => {
  it('has a part for each week, the one today is in marked, and every phase named once', () => {
    const w = T.stHomeWeeks(plan(), '2027-01-12');
    expect(w.weeks.map((x: any) => x.state)).toEqual(['past', 'now', 'next', 'next', 'next']);
    expect(w.label).toBe('Weeks to the exam: week 2 of 5, Reading');
    expect(w.phases).toEqual([{ name: 'Reading', weeks: 3, now: true }, { name: 'Problems', weeks: 1, now: false }]);
    // The exam's own week holds no study day.
    expect(w.weeks[4].rest).toBe(true);
    expect(w.weeks[0].rest).toBe(false);
  });

  it('before the plan starts no week is the one', () => {
    const w = T.stHomeWeeks(plan(), '2027-01-01');
    expect(w.weeks.every((x: any) => x.state === 'next')).toBe(true);
    expect(w.label).toBe('Weeks to the exam: 5 weeks');
  });
});

describe('the week as a strip', () => {
  const tasks = by([task(1, '2027-01-07', { paperId: 7, doneAt: 5, minutesDone: 90 }), task(2, '2027-01-07', { paperId: 7 }), task(3, '2027-01-09', { paperId: 8 })]);

  it('is seven days, Monday to Sunday, each with its hours or Off, its paper and how much of it is done', () => {
    const s = T.stHomeStrip(plan(), '2027-01-07', tasks, paperName);
    expect(s.map((d: any) => d.name)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(s.map((d: any) => d.figure)).toEqual(['Off', 'Off', '3 h', '3 h', 'Off', '4 h', 'Off']);
    expect(s[3]).toMatchObject({ value: '2027-01-07', today: true, off: false, sub: 'Mack (1994)', progress: 0.5, label: 'Thursday 7 January, today, 3 h, Mack (1994)' });
    expect(s[5]).toMatchObject({ sub: 'Venter (1998)', progress: 0, label: 'Saturday 9 January, 4 h, Venter (1998)' });
    expect(s[4]).toMatchObject({ off: true, label: 'Friday 8 January, off' });
    expect('progress' in s[4]).toBe(false);
  });

  it('a day he took off says off, a paper he put on a day is the day\'s', () => {
    const s = T.stHomeStrip(plan([['2027-01-07', { hours: null, off: true, paperId: 0, pinned: true }], ['2027-01-09', { hours: 2, off: false, paperId: 7, pinned: true }]]), '2027-01-07', tasks, paperName);
    expect(s[3].figure).toBe('Off');
    expect(s[5]).toMatchObject({ figure: '2 h', sub: 'Mack (1994)' });
  });

  it('a break names itself on its days', () => {
    const s = T.stHomeStrip(plan(), '2027-01-14', new Map(), paperName);
    expect(s[3]).toMatchObject({ off: true, sub: 'Trip', label: 'Thursday 14 January, today, off, Trip' });
  });
});

describe('a day\'s paper', () => {
  it('is the one he put on it, else the paper most of its tasks are of', () => {
    const tasks = [task(1, 'd', { paperId: 8 }), task(2, 'd', { paperId: 7 }), task(3, 'd', { paperId: 7 }), task(4, 'd')];
    expect(T.stHomePaperOfDay({ paperId: 0 }, tasks)).toBe(7);
    expect(T.stHomePapersOfDay({ paperId: 0 }, tasks)).toEqual([7, 8]);
    expect(T.stHomePapersOfDay({ paperId: 8 }, tasks)).toEqual([8, 7]);
    expect(T.stHomePaperOfDay({ paperId: 0 }, [])).toBe(0);
  });
});

describe('a day\'s line and rows', () => {
  it('says the weekday, the hours planned and what is done', () => {
    const eff = T.stDayEffective(plan(), '2027-01-07');
    expect(T.stHomeDayLine(eff, [], '2027-01-07')).toBe('Thursday · 3 h planned');
    expect(T.stHomeDayLine(eff, [task(1, '2027-01-07', { doneAt: 1, minutesDone: 50 })], '2027-01-07')).toBe('Thursday · 3 h planned · 50 min done');
    expect(T.stHomeDayLine(T.stDayEffective(plan(), '2027-01-08'), [], '2027-01-07')).toBe('Friday · Day off');
    expect(T.stHomeDayLine(T.stDayEffective(plan(), '2027-01-14'), [], '2027-01-07')).toBe('14 January · Day off, Trip');
  });

  it('rows are in his order, each with the minutes its field holds, the first not ticked the next one', () => {
    const rows = T.stHomeRows([task(2, 'd', { ord: 1, doneAt: 9, minutesDone: 12 }), task(1, 'd', { ord: 3 }), task(3, 'd', { ord: 2, minutesPlanned: 45 })]);
    expect(rows.map((r: any) => [r.task.id, r.done, r.minutes, r.next])).toEqual([[2, true, 12, false], [3, false, 45, true], [1, false, 30, false]]);
    expect(T.stHomeRows([task(1, 'd', { doneAt: 1 })]).some((r: any) => r.next)).toBe(false);
  });
});

describe('the closed day', () => {
  it('says what was done and names tomorrow\'s paper and hours', () => {
    const tasks = by([task(1, '2027-01-06', { doneAt: 1, minutesDone: 60 }), task(2, '2027-01-06', { doneAt: 2, minutesDone: 15 }), task(3, '2027-01-07', { paperId: 7 })]);
    expect(T.stHomeClosed(plan(), '2027-01-06', tasks.get('2027-01-06'), tasks, paperName)).toEqual({ done: '2 tasks, 1 h 15 min', tomorrow: 'Tomorrow: Mack (1994), 3 h planned' });
  });

  it('a day off tomorrow is said, with the next day that has hours', () => {
    const tasks = by([task(1, '2027-01-07', { doneAt: 1, minutesDone: 0 }), task(3, '2027-01-09', { paperId: 8 })]);
    expect(T.stHomeClosed(plan(), '2027-01-07', tasks.get('2027-01-07'), tasks, paperName)).toEqual({ done: '1 task', tomorrow: 'Tomorrow: a day off. Next: Saturday, Venter (1998), 4 h planned' });
  });

  it('the day before the exam says the exam', () => {
    expect(T.stHomeClosed(plan(), '2027-01-31', [], new Map(), paperName).tomorrow).toBe('Tomorrow: the exam.');
  });
});

describe('so far', () => {
  it('has the papers, the hours and a row for each tool that reports work tried', () => {
    const rows = T.stHomeSoFar({ papers: 5, papersDone: 1, hours: 75, hoursDone: 0.5, tasks: 20, tasksDone: 2 }, [{ name: 'Problems', good: 14, tried: 22 }, { name: 'Cards', good: 0, tried: 0 }]);
    expect(rows).toEqual([
      { label: 'Papers', figure: '1 of 5 papers', part: 0.2 },
      { label: 'Hours', figure: '0.5 of 75', part: 0.5 / 75 },
      { label: 'Problems right', figure: '14 of 22 tried', part: 14 / 22 },
    ]);
    expect(T.stHomeSoFar(null)).toEqual([]);
  });
});

describe('Add Task\'s form', () => {
  it('is a task once it has a title; a kind not known is other, minutes that are none are none', () => {
    expect(T.stHomeDraftTask({ title: '  Zebra   drill ', kind: 'problems', paperId: '7', minutes: 25 })).toEqual({ title: 'Zebra drill', kind: 'problems', paperId: 7, minutes: 25 });
    expect(T.stHomeDraftTask({ title: 'A', kind: 'dance', paperId: '', minutes: null })).toEqual({ title: 'A', kind: 'other', paperId: 0, minutes: 0 });
    expect(T.stHomeDraftTask({ title: '   ' })).toBeNull();
    expect(T.stHomeDraftTask(null)).toBeNull();
  });
});

describe('what a task can open', () => {
  it('follows its kind and what its paper and the tools have', () => {
    const has = { guide: true, notes: false, tool: true, exam: false };
    expect(T.stHomeCanOpen({ kind: 'read' }, has)).toBe(true);
    expect(T.stHomeCanOpen({ kind: 'notes' }, has)).toBe(false);
    expect(T.stHomeCanOpen({ kind: 'mixed' }, has)).toBe(true);
    expect(T.stHomeCanOpen({ kind: 'problems' }, { ...has, tool: false })).toBe(false);
    expect(T.stHomeCanOpen({ kind: 'exam' }, has)).toBe(false);
    expect(T.stHomeCanOpen({ kind: 'other' }, has)).toBe(false);
  });
});

describe('a paper\'s doors', () => {
  const paper = { id: 7, name: 'Mack (1994)', alsoCalled: 'Mack 1994', guidePages: 40, notesPageId: 'n1' };
  const guide = { id: 1, kind: 'guide', path: 'Guides/Mack.pdf', pageId: '', pages: 40, pageReached: 11 };
  const source = { id: 2, kind: 'source', path: 'Papers/Mack 1994.pdf', pageId: '', pages: 0, pageReached: 0 };
  const problems = { id: 'ws', name: 'Problems', canOpen: true, groups: [{ group: 'g1', label: 'Mack 1994', total: 4, good: 1, middling: 1, poor: 0 }, { group: 'g2', label: 'Venter', total: 9, good: 9 }] };

  it('are Guide at the page reached, Source, Notes and a door for each tool that holds its work', () => {
    const d = T.stPaperDoors(paper, [guide, source], [problems]);
    expect(d.map((x: any) => [x.door, x.label, x.figure])).toEqual([['guide', 'Guide', 'p. 11 of 40'], ['source', 'Source', ''], ['notes', 'Notes', ''], ['tool', 'Problems', '1 of 4']]);
    expect(d[0].figureLabel).toBe('page 11 of 40');
    expect(d[3]).toMatchObject({ ref: 'ws', figureLabel: '1 right of 4' });
  });

  it('a door is there only while something is behind it', () => {
    const bare = { ...paper, notesPageId: '' };
    expect(T.stPaperDoors(bare, [], [])).toEqual([]);
    expect(T.stPaperDoors(bare, [{ ...guide, pages: 0, pageReached: 0 }], []).map((x: any) => [x.door, x.figure])).toEqual([['guide', 'p. 1 of 40']]);
    // The tool turned off is no longer in the list; one that holds none of the paper's work, or cannot open it, has no door.
    expect(T.stPaperDoors(paper, [guide], []).map((x: any) => x.door)).toEqual(['guide', 'notes']);
    expect(T.stPaperDoors(paper, [], [{ ...problems, groups: [problems.groups[1]] }]).map((x: any) => x.door)).toEqual(['notes']);
    expect(T.stPaperDoors(paper, [], [{ ...problems, canOpen: false }]).map((x: any) => x.door)).toEqual(['notes']);
    expect(T.stPaperDoors(null, [guide], [problems])).toEqual([]);
  });

  it('a tool\'s door carries the tool\'s own word', () => {
    const d = T.stPaperDoors(paper, [], [{ ...problems, id: 'fc', name: 'Cards' }]);
    expect(d[1]).toMatchObject({ door: 'tool', label: 'Cards', ref: 'fc' });
  });

  it('a paper\'s groups are matched by its name, then what it is also called', () => {
    expect(T.stPaperGroups(paper, problems.groups).map((g: any) => g.group)).toEqual(['g1']);
    expect(T.stPaperGroups({ ...paper, name: 'Chain ladder', alsoCalled: 'Mack 1994' }, problems.groups).map((g: any) => g.group)).toEqual(['g1']);
    expect(T.stPaperGroups({ ...paper, name: 'Chain ladder', alsoCalled: '' }, problems.groups)).toEqual([]);
  });
});

describe('when the old plan is still', () => {
  it('waits for it to be read, to stop being read again, and for nothing to have touched it for a while', () => {
    expect(T.stHomePlanSettled(null, 10_000)).toBe(false);
    expect(T.stHomePlanSettled({ synced: false }, 10_000)).toBe(false);
    expect(T.stHomePlanSettled({ synced: true, dirty: true }, 10_000)).toBe(false);
    // Read at 8 s, the tools' counts touched it at 9 s: still at 11.5 s, not before.
    const live = { synced: true, dirty: false, readAt: 8_000, touchedAt: 9_000 };
    expect(T.stHomePlanSettled(live, 10_000)).toBe(false);
    expect(T.stHomePlanSettled(live, 11_499)).toBe(false);
    expect(T.stHomePlanSettled(live, 11_500)).toBe(true);
    expect(T.stHomePlanSettled({ synced: true, dirty: false }, 10_000)).toBe(true);
  });

  it('a plan that cannot be read is not waited for', () => {
    expect(T.stHomePlanSettled({ synced: true, dirty: true, problem: 'Its databases could not be read.', touchedAt: 9_999 }, 10_000)).toBe(true);
  });
});

describe('the card model for the app\'s Home', () => {
  it('opens Study\'s Home when today has tasks, and says the phase and what is done', () => {
    const model = T.stHomeCardModel([{ subject: { id: 1, name: 'Exam 7', bankId: 4 }, eff: { hours: 3 }, phase: 'Reading', tasks: [task(1, 'd')], carried: [], doneHours: 0.5 }]);
    expect(T.stHomeCard(model)).toEqual({
      id: 'today', icon: 'px-study', number: '3', unit: 'hours planned', line: 'Exam 7, Reading. 0.5 h done.',
      action: { label: 'Open Today', icon: 'calendar-check', command: 'study.openHome' },
    });
    expect(T.stHomeCard(T.stHomeCardModel([{ subject: { id: 1, name: 'Exam 7', bankId: 4 }, eff: { hours: 0 }, phase: '', tasks: [], carried: [], doneHours: 0 }]))).toBeNull();
  });
});
