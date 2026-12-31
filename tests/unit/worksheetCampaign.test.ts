// Worksheets: what the kept campaign's work earned. A quota per day, pace,
// streak, XP and levels, cleared papers.
import { describe, it, expect } from 'vitest';
import { campaignProgress, addDays } from '../../src/built-in/worksheet/campaign.js';
import { planCampaign } from './fixtures/worksheetRecord';

const DAY = 86400000;
const START = Date.parse('2026-09-08T09:00:00');
const NOW = Date.parse('2026-09-11T12:00:00'); // day 4 of the campaign
const item = (id: number, paper: string, attemptState = '', attemptCount = 0) => ({
  id, title: `P${id}`, paper, source: 'rf', kind: 'quant', quadrant: 0, attemptState, attemptCount, seconds: 0, lastAttemptAt: 0,
});
const attempt = (itemId: number, selfGrade: string, at: number, imported = false) => ({ itemId, selfGrade, at, seconds: 60, imported });
/** Cells changed on the sheet, no rating given: the campaign's other proof of work. */
const worked = (itemId: number, at: number) => ({ itemId, selfGrade: '', at, seconds: 60, imported: false, workedAt: at });

const bank = [
  item(1, 'brosius'), item(2, 'brosius'), item(3, 'brosius'), item(4, 'brosius'),
  item(5, 'clark'), item(6, 'clark', 'hard', 1), item(7, 'clark'), item(8, 'clark'),
  item(9, '', 'easy', 1), // generated, never part of a campaign
];
const campaign = planCampaign(8, 4, START); // 2 a day

describe('the last day asks only for what is left', () => {
  // Five problems over three days: two, two, then one. Finishing that one is a full day.
  const five = [item(1, 'brosius'), item(2, 'brosius'), item(3, 'clark'), item(4, 'clark'), item(5, 'clark')];
  const plan = planCampaign(5, 3, START);
  const day = (n: number) => START + n * 24 * 60 * 60 * 1000;
  const all = [attempt(1, 'easy', day(0)), attempt(2, 'easy', day(0)), attempt(3, 'easy', day(1)), attempt(4, 'easy', day(1)), attempt(5, 'hard', day(2))];
  it('closes the campaign as full with the streak intact', () => {
    const p = campaignProgress(plan, five, all, day(2) + 3600000);
    expect(p.finished).toBe(true);
    expect(p.target).toBe(1);
    expect(p.streak).toBe(3);
    expect(p.fullDays).toBe(3);
  });
});

describe('planCampaign', () => {
  it('sizes the daily target from what is left and the days given', () => {
    expect(campaign).toMatchObject({ startDay: '2026-09-08', days: 4, dailyTarget: 2 });
    expect(planCampaign(331, 18).dailyTarget).toBe(19);
    expect(addDays('2026-09-30', 1)).toBe('2026-10-01');
  });
});

describe('campaignProgress', () => {
  const attempts = [
    attempt(1, 'easy', START + 1 * 3600000), attempt(2, 'hard', START + 2 * 3600000),   // day 1: full
    attempt(3, 'medium', START + 1 * DAY),                                               // day 2: partial
    attempt(3, 'easy', START + 1 * DAY + 3600000),                                       // re-rated the same day: still one problem
                                                                                         // day 3: missed
    attempt(5, 'easy', NOW - 3600000),                                                   // day 4 (today): one so far
    attempt(6, 'hard', START - 5 * DAY),                                                 // before the campaign: does not count
    attempt(7, 'easy', START + 2 * DAY, true),                                           // imported: never counts
    attempt(9, 'easy', START + 1 * DAY),                                                 // generated item: not a workbook problem
  ];
  const p = campaignProgress(campaign, bank, attempts, NOW);
  it('counts each problem once, on the day it first counted, workbook problems only', () => {
    expect(p.total).toBe(8);
    expect(p.done).toBe(4);
  });
  it('knows the pace and the streak', () => {
    expect(p.delta).toBe(-4);
    expect(p.streak).toBe(0); // yesterday was missed
    expect(p.fullDays).toBe(1);
  });
  it('pays XP for problems, Easy and full days, and names the level', () => {
    // 4 problems, 3 latest-Easy (1, 3, 5), 1 full day.
    expect(p.xp).toBe(4 * 10 + 3 * 5 + 50);
    expect(p.level).toBe(1);
    expect(campaignProgress(campaign, bank, attempts, NOW, 3 * 300).level).toBe(4);
    expect(campaignProgress(campaign, bank, attempts, NOW, 10_000).level).toBe(10); // the last
  });
  it('tracks papers and clears one when every problem in it is done', () => {
    expect(p.papers).toBe(2);
    expect(p.clearedPapers).toBe(0);
    const more = campaignProgress(campaign, bank, [...attempts, attempt(4, 'medium', NOW - 60000)], NOW);
    expect(more.clearedPapers).toBe(1);
    expect(more.streak).toBe(1); // today became full
  });
  it('is finished when every problem is done', () => {
    const all = bank.filter((b) => b.paper).map((b, i) => attempt(b.id, 'easy', START + i * 60000));
    expect(campaignProgress(campaign, bank, all, NOW).finished).toBe(true);
  });
});

// Work counts, not only the rating.
describe('work counts as done', () => {
  const attempts = [
    attempt(1, 'easy', START + 3600000),        // day 1: worked and rated
    worked(2, START + 4 * 3600000),             // day 1: worked, never rated
    attempt(3, 'medium', START + 1 * DAY, true), // imported: still not proof of anything
    worked(3, START + 1 * DAY + 3600000),       // day 2: but working it is
    attempt(9, '', START + 1 * DAY),            // neither worked nor rated: nothing
  ];
  const p = campaignProgress(campaign, bank, attempts, NOW);

  it('credits a problem that was worked but never rated', () => {
    expect(p.done).toBe(3);
    expect(p.fullDays).toBe(1); // day 1, by the unrated one
  });

  it('never credits an imported rating', () => {
    expect(campaignProgress(campaign, bank, [attempt(3, 'medium', START + DAY, true)], NOW).done).toBe(0);
  });

  it('gives the day XP for the work and the Easy bonus only for the rating', () => {
    // Day 1: two problems (20) + one Easy (5) + a full day (50); day 2: one (10).
    expect(p.xp).toBe(85);
  });

  it('keeps a rating when the problem is worked again afterwards', () => {
    const again = [attempt(1, 'easy', START + 3600000), worked(1, START + 5 * 3600000)];
    // One problem and its Easy bonus.
    expect(campaignProgress(campaign, bank, again, NOW).xp).toBe(15);
  });

  it('counts a problem on the day it was worked, even when the rating comes a day later', () => {
    // One attempt row: cells first changed on day 1, rated on day 2.
    const later = [{ itemId: 1, selfGrade: 'medium', at: START + 1 * DAY, seconds: 300, imported: false, workedAt: START + 3600000 }];
    // With one other problem on day 1, that day is full; the day of the rating is not.
    const p2 = campaignProgress(campaign, bank, [...later, worked(2, START + 7200000)], NOW);
    expect(p2.fullDays).toBe(1);
    expect(campaignProgress(campaign, bank, [...later, worked(2, START + 1 * DAY)], NOW).fullDays).toBe(0);
  });

  it('never moves a full day when its problem is worked again days later', () => {
    const rows = [worked(1, START + 3600000), worked(2, START + 4 * 3600000), worked(1, START + 2 * DAY)];
    const p2 = campaignProgress(campaign, bank, rows, NOW);
    expect(p2.done).toBe(2);
    expect(p2.fullDays).toBe(1);
  });
});
