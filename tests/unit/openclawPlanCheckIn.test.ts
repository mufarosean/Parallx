// The plan, shown back to the model at the two moments it is dropped: in the
// middle of a long run of tool calls, and when it would finish with steps open.

import { describe, it, expect } from 'vitest';
import { CHECK_IN_EVERY, PlanCheckIn, type IPlanCheckInPlan } from '../../src/openclaw/openclawPlanCheckIn';

const plan = (statuses: string[]): IPlanCheckInPlan => ({ goal: 'Quote', steps: statuses.map((status, i) => ({ text: `step ${i + 1}`, status })) });

describe('PlanCheckIn while working', () => {
  it(`shows the plan after ${CHECK_IN_EVERY} calls without an update, then counts again`, () => {
    const c = new PlanCheckIn(() => plan(['done', 'active', 'pending']));
    for (let i = 0; i < CHECK_IN_EVERY - 1; i++) expect(c.afterRound(['web_search'])).toBeUndefined();
    expect(c.afterRound(['web_fetch'])).toMatch(/"step 2" is marked active.*plan_update/);
    expect(c.afterRound(['web_fetch'])).toBeUndefined();
  });

  it('a plan update resets the count; no plan or a finished plan says nothing', () => {
    const c = new PlanCheckIn(() => plan(['active']));
    c.afterRound(['a', 'b', 'c', 'd']);
    expect(c.afterRound(['plan_update'])).toBeUndefined();
    expect(c.afterRound(['a', 'b', 'c', 'd'])).toBeUndefined();
    expect(new PlanCheckIn(() => undefined).afterRound(['a', 'b', 'c', 'd', 'e'])).toBeUndefined();
    expect(new PlanCheckIn(() => plan(['done'])).afterRound(['a', 'b', 'c', 'd', 'e'])).toBeUndefined();
  });
});

describe('PlanCheckIn before finishing', () => {
  it('sends the model back once a turn when steps are open, naming them', () => {
    const c = new PlanCheckIn(() => plan(['done', 'pending', 'pending']));
    expect(c.beforeFinish()).toMatch(/"step 2", "step 3" as not done/);
    expect(c.beforeFinish()).toBeUndefined();
  });

  it('says nothing when there is no plan or every step is done', () => {
    expect(new PlanCheckIn(() => undefined).beforeFinish()).toBeUndefined();
    expect(new PlanCheckIn(() => plan(['done', 'done'])).beforeFinish()).toBeUndefined();
  });
});
