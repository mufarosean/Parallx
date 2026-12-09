// companionNoticing.ts — what the loop does besides routines (docs/AUTONOMY.md,
// piece 4).
//
// Three things, all on the one loop:
// - Noticing. An expectation that is past due or missed is a reason to look.
//   One turn of the model is briefed with the reasons, what changed since it
//   last looked and what he asked it to watch. It may act, tell him, ask him,
//   or stay quiet.
// - What it tells or asks him is kept as a notice until he reacts. His
//   reaction is a verdict, kept too: it is what the companion learns from.
// - Duties. A scheduled job that is code, not a model turn, handed to the
//   loop by a part of the app. The loop runs it when its period is owed, also
//   when the time passed while the app was closed.

import { Emitter, type Event } from '../../platform/events.js';
import type { IDisposable } from '../../platform/lifecycle.js';
import type { AutomationScheduleSpec } from '../../openclaw/cronScheduleSpec.js';
import { currentPeriod } from './companionSchedule.js';
import type { ICompanionDatabase } from './companionStore.js';
import type { IExpectationView, IRecordDraft, IRecordEntry, IRecordQuery, PeriodState } from './companionTypes.js';
import { CompanionLearning, type IHeldNow } from './companionLearning.js';

export type NoticeKind = 'notice' | 'question';

/**
 * What a routine's run tells or asks is about that routine, yet each is its
 * own notice: `<expectation>#<mark>`. So two questions from one run are both
 * kept, and Stop on one does not silence the routine. `aboutBase` gives the
 * expectation back.
 */
export function runAbout(expectationId: string | undefined, now: number): string | undefined {
  return expectationId ? `${expectationId}#${now.toString(36)}${Math.random().toString(36).slice(2, 6)}` : undefined;
}
export function aboutBase(about: string): string { return about.split('#')[0]; }
export type NoticeVerdict = 'do-it' | 'not-now' | 'stop';

/** Something the companion told him or asked him, waiting for his reaction. */
export interface INotice {
  /** The Record entry that holds the words. */
  readonly id: number;
  readonly kind: NoticeKind;
  readonly text: string;
  /** The expectation it is about. */
  readonly about?: string;
  /** What the companion could do about it, in words. */
  readonly offer?: string;
  readonly ts: number;
}

/** A scheduled job that is code. */
export interface IDuty {
  readonly id: string;
  readonly objective: string;
  readonly schedule: AutomationScheduleSpec;
  /** When it was last done, where the part that owns it knows (a refresh's own stamp). */
  lastDoneAt?(): number | undefined | Promise<number | undefined>;
  run(): Promise<{ ok: boolean; detail: string }>;
}

/** A reason to look: an expectation past due or missed. */
export interface INoticeReason {
  readonly id: string;
  readonly objective: string;
  readonly state: PeriodState;
  readonly toolName?: string;
  readonly detail?: string;
  readonly dueAt?: number;
  /** The period it is owed in: looked at once in each. */
  readonly periodKey: string;
}

export interface INoticingHost {
  now(): number;
  database(): ICompanionDatabase | undefined;
  append(draft: IRecordDraft): Promise<IRecordEntry | undefined>;
  getRecord(query: IRecordQuery): Promise<IRecordEntry[]>;
  getMark(name: string): Promise<number>;
  setMark(name: string, recordId: number): Promise<void>;
  /** The reasons there are now, from what tools hold and what the loop itself could not do. */
  reasons(): Promise<INoticeReason[]>;
  /** Everything tools hold now, whatever its state: what it learns from. */
  held?(): Promise<readonly IHeldNow[]>;
  /** Is a run of the loop going? */
  busy(): boolean;
  /** Put work on the loop: one thing at a time. */
  enqueue(work: () => Promise<void>): Promise<void>;
  changed(): void;
  readonly retryDelaysMs: readonly number[];
}

/** How a turn of the model is run for the companion. Attached by what can run one. */
export type NoticingTurn = (turn: { text: string; label: string }) => Promise<{ ok: boolean; text: string }>;

/** The loop looks by itself no more often than this. */
export const NOTICING_EVERY_MS = 30 * 60_000;
const MARK = 'noticing';
/** A duty that comes round more often than this is written in the Record only when it fails. */
const QUIET_UNDER_MS = 3_600_000;
const CHANGES_SHOWN = 30;
const TEXT_MAX = 2_000;

interface DutyKept { periodKey: string; state: PeriodState; reason?: string; tries: number; nextTryAt?: number; doneAt?: number }

function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** The period a tool-held expectation is owed in: its own due time, else the day. */
export function reasonPeriod(dueAt: number | undefined, now: number): string {
  return dueAt !== undefined ? `due:${dueAt}` : `day:${dayKey(now)}`;
}

/** The reasons among what tools hold: past its due time, or said to be missed. */
export function heldReasons(held: ReadonlyArray<{ id: string; objective: string; state: PeriodState; toolId?: string; toolName?: string; detail?: string; dueAt?: number }>, now: number): INoticeReason[] {
  const out: INoticeReason[] = [];
  for (const h of held) {
    if (h.state !== 'missed' && !(h.state === 'due' && h.dueAt !== undefined && h.dueAt <= now)) continue;
    out.push({
      id: h.id, objective: h.objective, state: h.state, periodKey: reasonPeriod(h.dueAt, now),
      ...(h.toolName ?? h.toolId ? { toolName: h.toolName ?? h.toolId } : {}),
      ...(h.detail ? { detail: h.detail } : {}), ...(h.dueAt !== undefined ? { dueAt: h.dueAt } : {}),
    });
  }
  return out;
}

function clip(text: unknown, max = TEXT_MAX): string {
  const words = typeof text === 'string' ? text.trim() : '';
  return words.length > max ? `${words.slice(0, max - 1)}…` : words;
}

export class CompanionNoticing {
  private readonly _onDidChangeNotices = new Emitter<void>();
  /** A notice was raised or closed. */
  readonly onDidChangeNotices: Event<void> = this._onDidChangeNotices.event;

  private readonly _duties = new Map<string, IDuty>();
  private readonly _dutyRunning = new Set<string>();
  private readonly _watches = new Set<() => readonly string[] | Promise<readonly string[]>>();
  private _turn: NoticingTurn | undefined;
  /** Notices raised by the turn that is running: a silent turn raises none. */
  private _noticingNow = false;
  /** Notices being closed now: a second press while the first is under way does nothing. */
  private readonly _closing = new Set<number>();

  /** What it has learned from watching: his usual times, and what he said back. */
  readonly learning: CompanionLearning;

  constructor(private readonly _host: INoticingHost) {
    this.learning = new CompanionLearning({ now: () => _host.now(), database: () => _host.database(), kept: (n) => this._kept(n), keep: (n, v) => this._keep(n, v) });
  }

  dispose(): void {
    this._duties.clear();
    this._watches.clear();
    this._turn = undefined;
    this._onDidChangeNotices.dispose();
  }

  attachTurn(turn: NoticingTurn | undefined): void { this._turn = turn; }

  /** Something a reader shows changed (a habit learned or forgotten). */
  announce(): void { this._onDidChangeNotices.fire(); }

  /** Does the loop have anything of this kind to come back for? */
  get active(): boolean { return this._duties.size > 0; }

  // ── Small facts kept between wakes ────────────────────────────────────────

  private async _kept(name: string): Promise<string | undefined> {
    const db = this._host.database();
    if (!db?.isOpen) return undefined;
    try { return (await db.get<{ value: string }>('SELECT value FROM companion_kept WHERE name = ?', [name]))?.value; } catch { return undefined; }
  }

  private async _keep(name: string, value: string): Promise<void> {
    const db = this._host.database();
    if (!db?.isOpen) return;
    try {
      await db.run('INSERT INTO companion_kept (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value', [name, value]);
    } catch { /* a fact that cannot be kept is asked for again */ }
  }

  // ── Watches: what he asked it to keep an eye on ───────────────────────────

  registerWatches(list: () => readonly string[] | Promise<readonly string[]>): IDisposable {
    this._watches.add(list);
    return { dispose: () => { this._watches.delete(list); } };
  }

  private async _watchList(): Promise<string[]> {
    const out: string[] = [];
    for (const list of [...this._watches]) {
      try { for (const w of await list()) { const words = clip(w, 300); if (words) out.push(words); } } catch { /* a part that cannot say is left out */ }
    }
    return out;
  }

  // ── Notices ───────────────────────────────────────────────────────────────

  /** The model's words to him, kept until he reacts. Gives the notice's id. */
  async raise(kind: NoticeKind, input: { text: string; about?: string; offer?: string; attemptId?: string }): Promise<number | undefined> {
    const text = clip(input.text);
    if (!text) return undefined;
    const about = clip(input.about, 300) || undefined;
    const offer = kind === 'notice' ? (clip(input.offer, 600) || undefined) : undefined;
    if (about && await this._kept(`stop:${about}`)) return undefined;
    // One open notice of a kind about one thing: told again, it is the same notice.
    const had = about ? (await this.listNotices()).find((n) => n.about === about && n.kind === kind) : undefined;
    if (had) return had.id;
    const entry = await this._host.append({
      kind: 'said', actor: 'companion', text,
      ...(about && !about.startsWith('tool:') && !about.startsWith('duty:') ? { expectationId: aboutBase(about) } : {}),
      ...(input.attemptId ? { attemptId: input.attemptId } : {}),
      data: { notice: { kind, ...(about ? { about } : {}), ...(offer ? { offer } : {}), open: true } },
    });
    const db = this._host.database();
    if (!entry || !db?.isOpen) return undefined;
    await db.run(
      'INSERT OR REPLACE INTO companion_notices (id, kind, text, about, offer, ts, open) VALUES (?, ?, ?, ?, ?, ?, 1)',
      [entry.id, kind, text, about ?? null, offer ?? null, entry.ts],
    );
    this._onDidChangeNotices.fire();
    return entry.id;
  }

  /** The open ones, oldest first. */
  async listNotices(): Promise<INotice[]> {
    const db = this._host.database();
    if (!db?.isOpen) return [];
    try {
      const rows = await db.all<{ id: number; kind: string; text: string; about: string | null; offer: string | null; ts: number }>(
        'SELECT id, kind, text, about, offer, ts FROM companion_notices WHERE open = 1 ORDER BY id');
      return rows.map((r) => ({
        id: Number(r.id),
        kind: r.kind === 'question' ? 'question' : 'notice',
        text: r.text,
        ...(r.about ? { about: r.about } : {}),
        ...(r.offer ? { offer: r.offer } : {}),
        ts: Number(r.ts),
      }));
    } catch { return []; }
  }

  private async _open(noticeId: number): Promise<INotice | undefined> {
    return (await this.listNotices()).find((n) => n.id === noticeId);
  }

  /** His reaction to something it told him. */
  async react(noticeId: number, verdict: NoticeVerdict): Promise<void> {
    if (verdict !== 'do-it' && verdict !== 'not-now' && verdict !== 'stop') throw new Error('The verdict is "do-it", "not-now" or "stop".');
    if (this._closing.has(noticeId)) return;
    this._closing.add(noticeId);
    try { await this._react(noticeId, verdict); } finally { this._closing.delete(noticeId); }
  }

  private async _react(noticeId: number, verdict: NoticeVerdict): Promise<void> {
    const notice = await this._open(noticeId);
    if (!notice) return;
    if (verdict === 'do-it' && !notice.offer) throw new Error('This notice offers nothing to do.');
    const db = this._host.database()!;
    await db.run('UPDATE companion_notices SET open = 0, verdict = ?, closed_at = ? WHERE id = ?', [verdict, this._host.now(), noticeId]);
    if (verdict === 'stop' && notice.about) await this._keep(`stop:${notice.about}`, String(this._host.now()));
    const said = verdict === 'do-it' ? 'You said: do it.' : verdict === 'stop' ? 'You said: stop telling me this.' : 'You said: not now.';
    await this._host.append({
      kind: 'note', actor: 'owner', text: `${said} (${clip(notice.text, 200)})`,
      data: { verdict: { notice: noticeId, verdict, ...(notice.about ? { about: notice.about } : {}) } },
    });
    this._onDidChangeNotices.fire();
    if (verdict === 'do-it') {
      const turn = this._turn;
      const task = `You told the owner: "${notice.text}"\nYou offered: ${notice.offer}\nHe said yes. Do what you offered now, with the tools you have, then say in one sentence what you did.`;
      void this._host.enqueue(async () => {
        if (!turn) {
          await this._host.append({ kind: 'note', actor: 'app', text: 'It could not be done: nothing here can run a turn of the model.' });
          return;
        }
        try { await turn({ text: task, label: clip(notice.offer, 80) }); } catch (err) {
          await this._host.append({ kind: 'note', actor: 'app', text: `It could not be done: ${err instanceof Error ? err.message : String(err)}` });
        }
      });
    }
  }

  /** A try that waits for him, put away for now: kept across restarts, so the bell leaves it out. */
  async putAway(attemptId: string): Promise<void> { await this._keep(`away:${attemptId}`, String(this._host.now())); this._onDidChangeNotices.fire(); }
  async isPutAway(attemptId: string): Promise<boolean> { return !!(await this._kept(`away:${attemptId}`)); }

  /** His answer to something it asked. */
  async answer(noticeId: number, text: string): Promise<void> {
    const words = clip(text);
    if (!words) throw new Error('The answer is empty.');
    if (this._closing.has(noticeId)) return;
    this._closing.add(noticeId);
    try { await this._answer(noticeId, words); } finally { this._closing.delete(noticeId); }
  }

  private async _answer(noticeId: number, words: string): Promise<void> {
    const notice = await this._open(noticeId);
    if (!notice) return;
    const db = this._host.database()!;
    await db.run('UPDATE companion_notices SET open = 0, answer = ?, closed_at = ? WHERE id = ?', [words, this._host.now(), noticeId]);
    const own = notice.about && !notice.about.startsWith('tool:') && !notice.about.startsWith('duty:');
    await this._host.append({
      kind: 'said', actor: 'owner', text: words,
      ...(own ? { expectationId: aboutBase(notice.about!) } : {}),
      data: { answer: { question: noticeId, ...(notice.about ? { about: notice.about } : {}) } },
    });
    this._onDidChangeNotices.fire();
  }

  /** What he has answered about an expectation, for the brief of its next try. */
  async answersFor(expectationId: string): Promise<string> {
    const db = this._host.database();
    if (!db?.isOpen) return '';
    try {
      const rows = await db.all<{ text: string; answer: string }>(
        `SELECT text, answer FROM companion_notices WHERE (about = ? OR about LIKE ?) AND kind = 'question' AND answer IS NOT NULL ORDER BY id DESC LIMIT 5`, [expectationId, `${expectationId}#%`]);
      if (rows.length === 0) return '';
      return ['What you asked him about this, and what he answered:', ...rows.reverse().map((r) => `- You asked: ${r.text}\n  He answered: ${r.answer}`)].join('\n');
    } catch { return ''; }
  }

  // ── Noticing ──────────────────────────────────────────────────────────────

  /**
   * Look at what is past due or missed, once for each in its period. By
   * itself the loop looks no more than once in NOTICING_EVERY_MS; asked, now.
   */
  async notice(asked: boolean): Promise<void> {
    // Watching comes first, and needs no model: what he cleared since the last look is one more day seen.
    if (this._host.held) { try { await this.learning.observe(await this._host.held()); } catch { /* not learned from this time */ } }
    const turn = this._turn;
    if (!turn || this._host.busy() || this._noticingNow) return;
    const now = this._host.now();
    const habits = await this.learning.listHabits();
    const verdicts = await this.learning.listVerdicts();
    const known = new Map<string, string>();
    const fresh: INoticeReason[] = [];
    // What he has been told about and not yet answered is not raised a second time.
    const told = new Set((await this.listNotices()).map((n) => n.about));
    for (const r of await this._host.reasons()) {
      if (told.has(r.id) || await this._kept(`stop:${r.id}`)) continue;
      if (await this._kept(`looked:${r.id}`) === r.periodKey) continue;
      // Not before he is past his own usual time for it, nor while he keeps saying not now.
      const weighed = await this.learning.weigh(r.id, habits, verdicts);
      if (weighed.wait) continue;
      if (weighed.words) known.set(r.id, weighed.words);
      fresh.push(r);
    }
    if (fresh.length === 0) return;
    if (!asked) {
      const last = Number(await this._kept('noticing:last') ?? 0);
      if (now - last < NOTICING_EVERY_MS) return;
    }
    // Looked at, whatever the model does with it: not raised again this period.
    for (const r of fresh) await this._keep(`looked:${r.id}`, r.periodKey);
    await this._keep('noticing:last', String(now));

    const mark = await this._host.getMark(MARK);
    const since = (await this._host.getRecord({ sinceId: mark }))
      .filter((e) => e.kind === 'note' && e.actor !== 'owner' && e.actor !== 'app' && e.actor !== 'companion');
    const all = await this._host.getRecord({ limit: 1 });
    const watches = await this._watchList();

    const lines: string[] = ['Due or missed:'];
    for (const r of fresh) {
      const by = r.toolName ? ` (held by ${r.toolName})` : ' (a routine of yours that was not done)';
      const when = r.dueAt !== undefined ? `, due ${new Date(r.dueAt).toLocaleString()}` : '';
      lines.push(`- [${r.id}] ${r.objective}${by}: ${r.state}${when}${r.detail ? `. ${r.detail}` : ''}${known.has(r.id) ? ` ${known.get(r.id)}` : ''}`);
    }
    lines.push('', since.length ? 'What changed since you last looked:' : 'Nothing was reported as changed since you last looked.');
    for (const e of since.slice(-CHANGES_SHOWN)) lines.push(`- ${e.actor}: ${clip(e.text, 240)}`);
    if (watches.length) { lines.push('', 'What he asked you to watch:'); for (const w of watches) lines.push(`- ${w}`); }
    const brief = lines.join('\n');

    await this._host.append({
      kind: 'wake', actor: 'app',
      text: `Noticing: ${fresh.length === 1 ? `"${fresh[0].objective}" is ${fresh[0].state}` : `${fresh.length} things are due or missed`}.`,
      data: { noticing: true, reasons: fresh.map((r) => r.id) },
    });
    const briefed = await this._host.append({ kind: 'brief', actor: 'app', text: brief, data: { noticing: true } });
    const newest = Math.max(all[all.length - 1]?.id ?? 0, briefed?.id ?? 0);
    if (newest > mark) await this._host.setMark(MARK, newest);

    const task = [
      'You are looking over what is due in his workspace. Nobody asked: you decide whether anything here is worth his attention.',
      brief,
      'If something is worth acting on and you can do it well, do it with your tools. If he should know, call companion_tell once, in one or two plain sentences, with `about` set to the id in brackets, and `offer` only if there is one thing you could do for him about it. If you need something from him for later, call companion_ask. If nothing here is worth his attention, do nothing and answer with the single word NOTHING. Most of the time, nothing is the right answer.',
    ].join('\n\n');
    this._noticingNow = true;
    let failed: string | undefined;
    try {
      const done = await turn({ text: task, label: 'Noticing' });
      if (!done.ok) failed = done.text || 'the model did not answer';
    } catch (err) {
      failed = err instanceof Error ? err.message : String(err);
    } finally {
      this._noticingNow = false;
    }
    if (failed !== undefined) {
      // A look that did not happen is not a look: these are looked at again, after the usual pause.
      for (const r of fresh) await this._keep(`looked:${r.id}`, '');
      await this._host.append({ kind: 'note', actor: 'app', text: `It could not look: ${clip(failed, 300)}. It will look again later.`, data: { noticing: true } });
    }
  }

  // ── Duties ────────────────────────────────────────────────────────────────

  registerDuty(duty: IDuty): IDisposable {
    if (!duty || typeof duty.id !== 'string' || !duty.id || typeof duty.run !== 'function' || !duty.schedule || !clip(duty.objective)) {
      throw new Error('registerDuty needs { id, objective, schedule, run }.');
    }
    this._duties.set(duty.id, duty);
    this._host.changed();
    return {
      dispose: () => {
        if (this._duties.get(duty.id) === duty) { this._duties.delete(duty.id); this._host.changed(); }
      },
    };
  }

  private async _dutyKept(id: string): Promise<DutyKept | undefined> {
    const raw = await this._kept(`duty:${id}`);
    if (!raw) return undefined;
    try { return JSON.parse(raw) as DutyKept; } catch { return undefined; }
  }

  /** Where a duty stands in the period `now` falls in. */
  private async _dutyState(duty: IDuty): Promise<{ period: ReturnType<typeof currentPeriod>; kept?: DutyKept; state: PeriodState }> {
    // An "every N" schedule counts from a fixed point, so a restart does not move its slots.
    const period = currentPeriod(duty.schedule, this._host.now(), 0);
    if (!period) return { period, state: 'pending' };
    const keptAll = await this._dutyKept(duty.id);
    const kept = keptAll?.periodKey === period.key ? keptAll : undefined;
    let done: number | undefined;
    try { done = await duty.lastDoneAt?.(); } catch { done = undefined; }
    if (typeof done === 'number' && done >= period.start) return { period, kept, state: 'met' };
    if (kept?.state === 'met') return { period, kept, state: 'met' };
    if (kept && kept.tries > this._host.retryDelaysMs.length) return { period, kept, state: 'missed' };
    return { period, kept, state: 'due' };
  }

  async listDuties(): Promise<IExpectationView[]> {
    const out: IExpectationView[] = [];
    for (const duty of this._duties.values()) {
      const { period, kept, state } = await this._dutyState(duty);
      out.push({
        id: `duty:${duty.id}`,
        objective: clip(duty.objective, 300),
        state,
        running: this._dutyRunning.has(duty.id),
        ...(period?.end ? { dueAt: state === 'met' ? period.end : period.start } : period ? { dueAt: period.start } : {}),
        ...(kept?.reason && state !== 'met' ? { reason: kept.reason } : {}),
      });
    }
    return out;
  }

  /** Run every duty whose period is owed. One at a time, on the loop. */
  async runDuties(asked: boolean): Promise<void> {
    for (const duty of [...this._duties.values()]) {
      if (this._duties.get(duty.id) !== duty) continue;
      const { period, kept, state } = await this._dutyState(duty);
      if (!period || state !== 'due') continue;
      const now = this._host.now();
      if (!asked && kept?.nextTryAt !== undefined && kept.nextTryAt > now) continue;
      const tries = (kept?.tries ?? 0) + 1;
      const name = clip(duty.objective, 300);
      // A run of its own in the Record, so it reads as one card. A job that comes
      // round more often than hourly is written down only when it fails: the
      // Record is for what he would want to read.
      const quiet = period.end !== null && period.end - period.start < QUIET_UNDER_MS;
      const data = { duty: duty.id, periodStart: period.start, tries, runId: `duty:${duty.id}:${period.start}:${tries}`, label: name, origin: 'app' };
      if (!quiet) await this._host.append({
        kind: 'wake', actor: 'app',
        text: `${name} is due (since ${new Date(period.start).toLocaleString()}) and not done. Try ${tries}.`,
        data,
      });
      this._dutyRunning.add(duty.id);
      this._host.changed();
      let outcome: { ok: boolean; detail: string };
      try {
        const got = await duty.run();
        outcome = { ok: got?.ok === true, detail: clip(got?.detail) || (got?.ok === true ? 'It was done.' : 'It was not done.') };
      } catch (err) {
        outcome = { ok: false, detail: err instanceof Error ? err.message : String(err) };
      } finally {
        this._dutyRunning.delete(duty.id);
      }
      const delay = this._host.retryDelaysMs[tries - 1];
      const next: DutyKept = outcome.ok
        ? { periodKey: period.key, state: 'met', tries, doneAt: this._host.now() }
        : { periodKey: period.key, state: delay === undefined ? 'missed' : 'due', reason: outcome.detail, tries, ...(delay !== undefined ? { nextTryAt: this._host.now() + delay } : {}) };
      await this._keep(`duty:${duty.id}`, JSON.stringify(next));
      if (!quiet || (!outcome.ok && tries === 1)) await this._host.append({
        kind: 'check', actor: 'app',
        text: outcome.ok ? `Done: ${name}. ${outcome.detail}` : `Not done: ${name}. ${outcome.detail}`,
        data: { ...data, met: outcome.ok },
      });
      this._host.changed();
    }
  }
}
