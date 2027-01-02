// companionLearning.ts — what the companion learns from watching (docs/AUTONOMY.md,
// piece 5).
//
// It does not learn that he opened a tab. It learns work: something a tool
// holds as due, and the time of day he usually clears it. Each day he does,
// that is one observation. From enough of them it holds a habit ("he usually
// reviews his cards by 9 PM"), weighted by how much it has seen: with n days
// seen, its weight is n / (n + K), so a habit seen twice counts for little
// and one seen for two weeks for much. A habit is used for one thing: a due
// item is not worth speaking about until he is past his usual time.
//
// It also keeps what he said back to what it told him, by the thing it was
// about, so "not now" three times running is heard.

import type { ICompanionDatabase } from './companionStore.js';
import type { PeriodState } from './companionTypes.js';

/** How many days of seeing it weigh as much as not knowing: the K of n / (n + K). */
export const HABIT_K = 4;
/** A habit is used once its weight reaches this (four days seen, with K = 4). */
export const HABIT_USED_AT = 0.5;
/** Days looked back over. */
export const HABIT_WINDOW_DAYS = 21;
/** He is "past his usual time" this long after it, at least. */
const MARGIN_MIN = 30;
/** "Not now" this many times running, and it is left alone for a while. */
export const NOT_NOW_RUN = 3;
export const LEFT_ALONE_MS = 7 * 24 * 3_600_000;

export interface IHabit {
  /** The expectation it is about. */
  readonly key: string;
  readonly objective: string;
  readonly toolName?: string;
  /** His usual time of day, in minutes after midnight. */
  readonly usualMinute: number;
  /** How far his times spread, in minutes. */
  readonly spreadMinutes: number;
  /** Days it was seen, within the window. */
  readonly seen: number;
  readonly windowDays: number;
  /** n / (n + K). */
  readonly weight: number;
  /** Used to decide when to speak (weight high enough and not forgotten). */
  readonly used: boolean;
  /** He asked for it to be forgotten: seen again since, shown, never used. */
  readonly forgotten: boolean;
  readonly lastSeenAt: number;
  /** When it had first been seen on enough days to be used; the day he can say it was learned. */
  readonly usedSince?: number;
}

export interface IVerdictTally {
  readonly about: string;
  readonly doIt: number;
  readonly notNow: number;
  readonly stop: number;
  /** "Not now" answers in a row, the latest first. */
  readonly notNowRunning: number;
  readonly lastAt: number;
}

/** Something it does not tell him about, because he said so. */
export interface IQuiet {
  readonly about: string;
  /** What it last told him of it, in its words. */
  readonly words?: string;
  /** When he said it: the Stop, or the last "not now" of the run. */
  readonly since: number;
  /** When it speaks of it again by itself; a Stop has no such time. */
  readonly until?: number;
}

export interface IHeldNow {
  readonly id: string;
  readonly objective: string;
  readonly state: PeriodState;
  readonly toolName?: string;
  readonly toolId?: string;
  readonly dueAt?: number;
}

export interface ILearningHost {
  now(): number;
  database(): ICompanionDatabase | undefined;
  kept(name: string): Promise<string | undefined>;
  keep(name: string, value: string): Promise<void>;
}

export function dayOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function minuteOfDay(ms: number): number {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
}

/** A time of day in words: 1260 → "9:00 PM". */
export function minuteWords(minute: number): string {
  const d = new Date(2000, 0, 1, Math.floor(minute / 60), minute % 60);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function median(sorted: readonly number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** A habit from the times of day something was done, one for each day. */
export function habitFrom(minutes: readonly number[]): { usualMinute: number; spreadMinutes: number; weight: number } {
  const sorted = [...minutes].sort((a, b) => a - b);
  const usual = median(sorted);
  // The spread is the middle half of his times: one odd day does not widen it.
  const lo = sorted[Math.floor(sorted.length / 4)];
  const hi = sorted[Math.max(Math.floor(sorted.length / 4), Math.ceil((3 * sorted.length) / 4) - 1)];
  return { usualMinute: usual, spreadMinutes: Math.max(0, hi - lo), weight: sorted.length / (sorted.length + HABIT_K) };
}

export class CompanionLearning {
  /** What was due when it last looked, by id: its due time then. */
  private _wasDue = new Map<string, { objective: string; toolName?: string; dueAt?: number }>();

  constructor(private readonly _host: ILearningHost) {}

  // ── Watching ──────────────────────────────────────────────────────────────

  /**
   * Compare what tools hold now with what was due at the last look. Something
   * that was due and is still held, and is no longer due (or is due later),
   * was done by him: that is one observation for today.
   */
  async observe(held: readonly IHeldNow[]): Promise<void> {
    const now = this._host.now();
    const byId = new Map(held.map((h) => [h.id, h]));
    for (const [id, was] of this._wasDue) {
      const h = byId.get(id);
      // Gone altogether (the tool was turned off, the thing deleted): nothing was done.
      if (!h) continue;
      // Due at another time that has also passed is still due: nothing was done.
      const stillDue = (h.state === 'due' || h.state === 'missed') && (h.dueAt === undefined || h.dueAt <= now);
      if (!stillDue) await this._seen(id, was.objective, was.toolName, now);
    }
    const next = new Map<string, { objective: string; toolName?: string; dueAt?: number }>();
    for (const h of held) {
      if ((h.state === 'due' || h.state === 'missed') && (h.dueAt === undefined || h.dueAt <= now)) {
        next.set(h.id, { objective: h.objective, ...(h.toolName ?? h.toolId ? { toolName: h.toolName ?? h.toolId } : {}), ...(h.dueAt !== undefined ? { dueAt: h.dueAt } : {}) });
      }
    }
    this._wasDue = next;
  }

  private async _seen(key: string, objective: string, tool: string | undefined, at: number): Promise<void> {
    const db = this._host.database();
    if (!db?.isOpen) return;
    try {
      // The first time in a day is the one kept: it is when he got to it.
      await db.run('INSERT OR IGNORE INTO companion_observations (key, day, at, objective, tool) VALUES (?, ?, ?, ?, ?)', [key, dayOf(at), at, objective, tool ?? null]);
      await db.run('DELETE FROM companion_observations WHERE at < ?', [at - 90 * 24 * 3_600_000]);
    } catch { /* an observation that cannot be kept is one day not learned from */ }
  }

  // ── What it holds ─────────────────────────────────────────────────────────

  async listHabits(): Promise<IHabit[]> {
    const db = this._host.database();
    if (!db?.isOpen) return [];
    const since = this._host.now() - HABIT_WINDOW_DAYS * 24 * 3_600_000;
    let rows: Array<{ key: string; at: number; objective: string; tool: string | null }>;
    try {
      rows = await db.all('SELECT key, at, objective, tool FROM companion_observations WHERE at >= ? ORDER BY at', [since]);
    } catch { return []; }
    const byKey = new Map<string, typeof rows>();
    for (const r of rows) { const list = byKey.get(r.key); if (list) list.push(r); else byKey.set(r.key, [r]); }
    const out: IHabit[] = [];
    for (const [key, list] of byKey) {
      if (list.length < 2) continue;
      const shape = habitFrom(list.map((r) => minuteOfDay(Number(r.at))));
      const last = list[list.length - 1];
      const forgotten = !!(await this._host.kept(`forget:${key}`));
      const used = shape.weight >= HABIT_USED_AT && !forgotten;
      // Kept the first time it is used: the days looked back over move on, the day it was learned does not.
      let since = used ? Number(await this._host.kept(`used:${key}`)) || 0 : 0;
      if (used && !since) {
        // Of every day kept, not only those looked back over: a habit of months was not learned this month.
        const all = await db.all<{ at: number }>('SELECT at FROM companion_observations WHERE key = ? ORDER BY at', [key]).catch(() => list);
        const nth = all.findIndex((_r, i) => (i + 1) / (i + 1 + HABIT_K) >= HABIT_USED_AT);
        since = Number(all[Math.max(0, nth)].at);
        await this._host.keep(`used:${key}`, String(since));
      }
      out.push({
        key, objective: last.objective, ...(last.tool ? { toolName: last.tool } : {}),
        ...shape, seen: list.length, windowDays: HABIT_WINDOW_DAYS,
        used,
        forgotten,
        lastSeenAt: Number(last.at),
        ...(since ? { usedSince: since } : {}),
      });
    }
    return out.sort((a, b) => b.weight - a.weight || a.objective.localeCompare(b.objective));
  }

  /** Stop using a habit for good, and drop what was seen of it. New days are still seen and shown, not used. */
  async forget(key: string): Promise<void> {
    const db = this._host.database();
    try { await db?.run('DELETE FROM companion_observations WHERE key = ?', [key]); } catch { /* nothing to forget */ }
    await this._host.keep(`forget:${key}`, '1');
    await this._host.keep(`used:${key}`, '');
  }

  /** What he said back to what it told him, by the thing it was about. */
  async listVerdicts(): Promise<IVerdictTally[]> {
    const db = this._host.database();
    if (!db?.isOpen) return [];
    let rows: Array<{ about: string; verdict: string; closed_at: number }>;
    try {
      rows = await db.all(`SELECT about, verdict, closed_at FROM companion_notices WHERE about IS NOT NULL AND verdict IS NOT NULL ORDER BY closed_at DESC`);
    } catch { return []; }
    const again = await this._spokenAgain();
    const by = new Map<string, { doIt: number; notNow: number; stop: number; run: number; running: boolean; lastAt: number }>();
    for (const r of rows) {
      const t = by.get(r.about) ?? { doIt: 0, notNow: 0, stop: 0, run: 0, running: true, lastAt: Number(r.closed_at) };
      if (r.verdict === 'do-it') t.doIt++; else if (r.verdict === 'stop') t.stop++; else t.notNow++;
      // Answers from before he let it speak again are counted, and no longer hold it back.
      if (t.running && r.verdict === 'not-now' && Number(r.closed_at) > (again.get(r.about) ?? 0)) t.run++; else t.running = false;
      by.set(r.about, t);
    }
    return [...by].map(([about, t]) => ({ about, doIt: t.doIt, notNow: t.notNow, stop: t.stop, notNowRunning: t.run, lastAt: t.lastAt }));
  }

  /** What he let it speak of again, and when. */
  private async _spokenAgain(): Promise<Map<string, number>> {
    return new Map((await this._keptUnder('again:')).map((k) => [k.name, Number(k.value)]));
  }

  private async _keptUnder(prefix: string): Promise<Array<{ name: string; value: string }>> {
    const db = this._host.database();
    if (!db?.isOpen) return [];
    try {
      const rows = await db.all<{ name: string; value: string }>('SELECT name, value FROM companion_kept WHERE substr(name, 1, ?) = ?', [prefix.length, prefix]);
      return rows.map((r) => ({ name: r.name.slice(prefix.length), value: r.value }));
    } catch { return []; }
  }

  /** What it stays quiet about: each Stop, and what he said "not now" to often enough to be left alone for now. */
  async listQuiet(): Promise<IQuiet[]> {
    const db = this._host.database();
    if (!db?.isOpen) return [];
    const now = this._host.now();
    const out = new Map<string, IQuiet>();
    for (const v of await this.listVerdicts()) {
      if (v.notNowRunning >= NOT_NOW_RUN && now - v.lastAt < LEFT_ALONE_MS) out.set(v.about, { about: v.about, since: v.lastAt, until: v.lastAt + LEFT_ALONE_MS });
    }
    for (const k of await this._keptUnder('stop:')) {
      // A Stop on what one run said is about that once (runAbout): what ran goes on being told.
      if (/#[^#:]*$/.test(k.name)) continue;
      out.set(k.name, { about: k.name, since: Number(k.value) });
    }
    return Promise.all([...out.values()].map(async (q) => {
      const row = await db.get<{ text: string }>('SELECT text FROM companion_notices WHERE about = ? ORDER BY ts DESC LIMIT 1', [q.about]).catch(() => undefined);
      return row?.text ? { ...q, words: row.text } : q;
    }));
  }

  /** Let it speak of this again: a Stop is taken back, and the "not now"s said so far hold nothing back. */
  async speakAgain(about: string): Promise<void> {
    await this._host.database()?.run('DELETE FROM companion_kept WHERE name IN (?, ?)', [`stop:${about}`, `looked:${about}`]); // looked at once for each due time: now once more
    await this._host.keep(`again:${about}`, String(this._host.now()));
  }

  // ── Using it ──────────────────────────────────────────────────────────────

  /**
   * Is a due thing worth looking at now? Not before he is past his usual time
   * for it, and not while he keeps saying "not now". Gives the words that say
   * what is known of his habit, for the brief.
   */
  async weigh(id: string, habits: readonly IHabit[], verdicts: readonly IVerdictTally[]): Promise<{ wait: boolean; words?: string }> {
    const now = this._host.now();
    const tally = verdicts.find((v) => v.about === id);
    if (tally && tally.notNowRunning >= NOT_NOW_RUN && now - tally.lastAt < LEFT_ALONE_MS) return { wait: true };
    const habit = habits.find((h) => h.key === id && h.used);
    if (!habit) return { wait: false };
    const words = `He usually does this by ${minuteWords(habit.usualMinute)} (seen on ${habit.seen} of the last ${habit.windowDays} days).`;
    const pastAt = habit.usualMinute + Math.max(MARGIN_MIN, habit.spreadMinutes);
    return { wait: minuteOfDay(now) < pastAt, words };
  }
}
