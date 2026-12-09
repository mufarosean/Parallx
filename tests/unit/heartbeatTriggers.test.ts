// heartbeatTriggers.test.ts — M87 S1 acceptance: the deterministic trigger
// engine (docs/Parallx_Milestone_87.md §4, UC1–UC3 + invariants).
// Pure functions, zero model calls, zero DOM.

import { describe, expect, it } from 'vitest';
import {
  evaluateTriggers,
  type IHeartbeatFacts,
  type IHeartbeatLedger,
} from '../../src/openclaw/heartbeatTriggers';

const DAY = 86_400_000;
const NOW = new Date(2026, 6, 19, 12, 0, 0).getTime();

function facts(partial: Partial<IHeartbeatFacts>): IHeartbeatFacts {
  return { tasks: [], ...partial };
}

function task(over: Partial<IHeartbeatFacts['tasks'][number]>): IHeartbeatFacts['tasks'][number] {
  return { id: 't1', title: 'Task', status: 'planned', dueAt: null, createdAt: NOW - DAY, ...over };
}

// ─── UC2: review-queue triage ────────────────────────────────────────────────

describe('UC2 — review-queue triage', () => {
  function reviewing(n: number, oldestAgeDays: number) {
    return Array.from({ length: n }, (_, i) => task({
      id: `r${i}`,
      title: `Captured ${i}`,
      status: 'reviewing',
      createdAt: i === 0 ? NOW - oldestAgeDays * DAY : NOW - DAY,
    }));
  }

  it('fires ONE notification when the queue is big AND the oldest has aged', () => {
    const r = evaluateTriggers(facts({ tasks: reviewing(5, 4) }), {}, NOW);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ key: 'review-queue', kind: 'review-queue', delivery: 'notification' });
    expect(r.findings[0].title).toContain('5');
    expect(r.findings[0].detail).toContain('Captured 0');
  });

  it('stays quiet below the size threshold', () => {
    const r = evaluateTriggers(facts({ tasks: reviewing(4, 10) }), {}, NOW);
    expect(r.findings).toHaveLength(0);
  });

  it('stays quiet when the queue is big but young', () => {
    const r = evaluateTriggers(facts({ tasks: reviewing(6, 1) }), {}, NOW);
    expect(r.findings).toHaveLength(0);
  });
});

// ─── UC3: overdue follow-up (the water-leak loop) ────────────────────────────

describe('UC3 — overdue follow-up', () => {
  it('fires a task-shaped follow-up for a planned task > overdueDays past due', () => {
    const overdue = task({ id: 'leak', title: 'Call plumber about the leak', dueAt: NOW - 2 * DAY });
    const r = evaluateTriggers(facts({ tasks: [overdue] }), {}, NOW);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ key: 'overdue-task:leak', kind: 'overdue-task', delivery: 'task' });
    expect(r.findings[0].title).toBe('Follow up: Call plumber about the leak');
  });

  it('resolves silently: done/cancelled/reviewing tasks never fire', () => {
    const r = evaluateTriggers(facts({ tasks: [
      task({ id: 'a', status: 'done', dueAt: NOW - 5 * DAY }),
      task({ id: 'b', status: 'cancelled', dueAt: NOW - 5 * DAY }),
      task({ id: 'c', status: 'reviewing', dueAt: NOW - 5 * DAY }),
    ]}), {}, NOW);
    expect(r.findings).toHaveLength(0);
  });

  it('stays quiet inside the overdue window and for undated tasks', () => {
    const r = evaluateTriggers(facts({ tasks: [
      task({ id: 'a', dueAt: NOW - DAY / 2 }),
      task({ id: 'b', dueAt: null }),
    ]}), {}, NOW);
    expect(r.findings).toHaveLength(0);
  });
});

// ─── UC4: sync failure (rising edge) ─────────────────────────────────────────

describe('UC4 — sync failure rising edge', () => {
  it('fires ONE notification when sync starts failing, then stays quiet while it persists', () => {
    const first = evaluateTriggers(facts({ sync: { failed: true, detail: 'google: 401' } }), {}, NOW);
    expect(first.findings).toHaveLength(1);
    expect(first.findings[0]).toMatchObject({ key: 'sync-failure', kind: 'sync-failure', delivery: 'notification' });
    expect(first.findings[0].detail).toContain('401');
    // The engine marked the ongoing failure in the ledger it returned.
    expect(typeof first.ledger['state:sync-failing']).toBe('number');

    const second = evaluateTriggers(facts({ sync: { failed: true, detail: 'google: 401' } }), first.ledger, NOW + DAY);
    expect(second.findings).toHaveLength(0);
  });

  it('recovery re-arms the edge: success clears the marker, a NEW failure fires again', () => {
    const failing = evaluateTriggers(facts({ sync: { failed: true, detail: 'x' } }), {}, NOW);
    const recovered = evaluateTriggers(facts({ sync: { failed: false, detail: null } }), failing.ledger, NOW + DAY);
    expect(recovered.ledger['state:sync-failing']).toBeUndefined();

    const again = evaluateTriggers(
      facts({ sync: { failed: true, detail: 'y' } }),
      recovered.ledger,
      NOW + 2 * DAY,
    );
    expect(again.findings).toHaveLength(1);
  });

  it('unconfigured sync (null) never fires and never writes state', () => {
    const r = evaluateTriggers(facts({ sync: null }), {}, NOW);
    expect(r.findings).toHaveLength(0);
    expect(r.ledger['state:sync-failing']).toBeUndefined();
  });
});

// ─── UC5: morning digest ─────────────────────────────────────────────────────

describe('UC5 — morning digest', () => {
  const at = (h: number, m = 0) => new Date(2026, 6, 20, h, m).getTime();

  it('fires inside [07:00,09:00) local on a busy day', () => {
    const r = evaluateTriggers(facts({ today: { events: 2, tasksDue: 3 } }), {}, at(8));
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].key).toBe('morning-digest:2026-07-20');
    expect(r.findings[0].title).toBe('Today: 2 events, 3 tasks due');
    expect(r.findings[0].delivery).toBe('notification');
  });

  it('never fires outside the window', () => {
    for (const h of [6, 9, 13, 21]) {
      expect(evaluateTriggers(facts({ today: { events: 2, tasksDue: 1 } }), {}, at(h)).findings).toHaveLength(0);
    }
  });

  it('never fires on an empty day', () => {
    const r = evaluateTriggers(facts({ today: { events: 0, tasksDue: 0 } }), {}, at(8));
    expect(r.findings).toHaveLength(0);
  });

  it('never fires twice in one day (date-keyed), but fires the NEXT day', () => {
    const first = evaluateTriggers(facts({ today: { events: 1, tasksDue: 0 } }), {}, at(7, 10));
    const ledger = { ...first.ledger, [first.findings[0].key]: at(7, 10) }; // lane stamped
    const sameDay = evaluateTriggers(facts({ today: { events: 1, tasksDue: 0 } }), ledger, at(8, 30));
    expect(sameDay.findings).toHaveLength(0);
    expect(sameDay.suppressed).toBe(1);

    const nextDay = evaluateTriggers(
      facts({ today: { events: 1, tasksDue: 0 } }),
      sameDay.ledger,
      new Date(2026, 6, 21, 8).getTime(),
    );
    expect(nextDay.findings).toHaveLength(1);
    expect(nextDay.findings[0].key).toBe('morning-digest:2026-07-21');
  });

  it('singular grammar: 1 event, 1 task', () => {
    const r = evaluateTriggers(facts({ today: { events: 1, tasksDue: 1 } }), {}, at(8));
    expect(r.findings[0].title).toBe('Today: 1 event, 1 task due');
  });
});

// ─── UC7: AGENTS.md staleness ────────────────────────────────────────────────

describe('UC7 — AGENTS.md staleness', () => {
  const agents = (hash: string, churn: number) => facts({ agentsMd: { hashPrefix: hash, recentPageUpdates: churn } });

  it('first sighting stamps the hash and stays silent', () => {
    const r = evaluateTriggers(agents('abcd1234', 20), {}, NOW);
    expect(r.findings).toHaveLength(0);
    expect(r.ledger['agents-seen:abcd1234']).toBe(NOW);
  });

  it('same hash 30d later + churn ⇒ ONE refresh nudge', () => {
    const seen = { 'agents-seen:abcd1234': NOW - 31 * DAY };
    const r = evaluateTriggers(agents('abcd1234', 8), seen, NOW);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ key: 'agents-stale:abcd1234', kind: 'agents-stale', delivery: 'notification' });
    expect(r.findings[0].detail).toContain('/init');
  });

  it('stale but QUIET workspace (low churn) stays silent', () => {
    const seen = { 'agents-seen:abcd1234': NOW - 40 * DAY };
    const r = evaluateTriggers(agents('abcd1234', 2), seen, NOW);
    expect(r.findings).toHaveLength(0);
  });

  it('a regenerated file (new hash) resets the clock', () => {
    const seen = { 'agents-seen:abcd1234': NOW - 40 * DAY };
    const r = evaluateTriggers(agents('ffff0000', 20), seen, NOW);
    expect(r.findings).toHaveLength(0);
    expect(r.ledger['agents-seen:ffff0000']).toBe(NOW);
  });

  it('missing file (null hash) never fires', () => {
    const r = evaluateTriggers(facts({ agentsMd: { hashPrefix: null, recentPageUpdates: 50 } }), {}, NOW);
    expect(r.findings).toHaveLength(0);
  });
});

// ─── Invariants: cooldowns, ledger, quiet days ───────────────────────────────

describe('cooldowns and ledger', () => {
  const overdue = task({ id: 'leak', title: 'Leak', dueAt: NOW - 2 * DAY });

  it('zero facts ⇒ zero findings (a quiet day stays quiet)', () => {
    const r = evaluateTriggers(facts({}), {}, NOW);
    expect(r.findings).toHaveLength(0);
    expect(r.suppressed).toBe(0);
  });

  it('a key inside its cooldown is suppressed and counted', () => {
    const ledger: IHeartbeatLedger = { 'overdue-task:leak': NOW - DAY };
    const r = evaluateTriggers(facts({ tasks: [overdue] }), ledger, NOW);
    expect(r.findings).toHaveLength(0);
    expect(r.suppressed).toBe(1);
  });

  it('the same key fires again after its cooldown expires', () => {
    const ledger: IHeartbeatLedger = { 'overdue-task:leak': NOW - 4 * DAY };
    const r = evaluateTriggers(facts({ tasks: [overdue] }), ledger, NOW);
    expect(r.findings).toHaveLength(1);
  });

  it('the returned ledger is pruned but NOT stamped for new findings', () => {
    const ledger: IHeartbeatLedger = {
      ancient: NOW - 90 * DAY,       // pruned (retention)
      recent: NOW - DAY,             // kept
    };
    const r = evaluateTriggers(facts({ tasks: [overdue] }), ledger, NOW);
    expect(r.ledger).toEqual({ recent: NOW - DAY });
    expect(r.ledger['overdue-task:leak']).toBeUndefined();
  });

  it('is pure: same inputs give identical outputs', () => {
    const f = facts({ tasks: [overdue] });
    const a = evaluateTriggers(f, {}, NOW);
    const b = evaluateTriggers(f, {}, NOW);
    expect(a).toEqual(b);
  });
});
