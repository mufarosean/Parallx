// calendarSources.test.ts — the core's calendar seam.
//
// A calendar tool registers a source (its busy time, its calendars, a place
// for other tools' entries); a tool that has days to show puts its entries
// through the registry and registers an opener for them. The registry hands
// each owner's entries to every source, keeps them for a source that comes
// later, forgets them when the owner's opener goes, and fires onDidChange for
// every coming and going. The core command hands the live object to
// extensions, and the seam names no tool.

import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCalendarRegistry, calendarRegistry, type ICalendarEntry, type ICalendarSource } from '../../src/services/calendarSources.js';
import { calendarGetRegistry } from '../../src/commands/calendarCommands.js';
import { ALL_BUILTIN_COMMANDS } from '../../src/commands/structuralCommands.js';

function source(id: string, over: Partial<ICalendarSource> = {}) {
  const puts: { owner: string; label: string; entries: readonly ICalendarEntry[] }[] = [];
  const listeners = new Set<() => void>();
  const src: ICalendarSource = {
    id, name: id,
    listBusy: async () => [{ id: `${id}-1`, title: 'Trip', startAt: 0, endAt: 1, allDay: true, calendarId: 'c1' }],
    listCalendars: async () => [{ id: 'c1', name: 'Leave' }],
    putEntries: async (owner, label, entries) => { puts.push({ owner, label, entries }); },
    onDidChange: (l) => { listeners.add(l); return { dispose: () => listeners.delete(l) }; },
    ...over,
  };
  return { src, puts, fire: () => { for (const l of listeners) l(); } };
}

const entry = (sourceId: string): ICalendarEntry => ({ sourceId, title: `Day ${sourceId}`, startAt: 10, endAt: 20, allDay: true });

describe('calendar registry', () => {
  it('lists busy time and calendars from every source, and nothing with none', async () => {
    const r = createCalendarRegistry();
    expect(r.hasSource()).toBe(false);
    expect(await r.listBusy(0, 10)).toEqual([]);
    expect(await r.listCalendars()).toEqual([]);
    const a = source('a');
    const d = r.registerSource(a.src);
    expect(r.hasSource()).toBe(true);
    expect((await r.listBusy(0, 10)).map((e) => e.title)).toEqual(['Trip']);
    expect((await r.listCalendars()).map((c) => c.name)).toEqual(['Leave']);
    d.dispose();
    expect(r.hasSource()).toBe(false);
  });

  it('hands an owner\'s entries to the source with the opener\'s label, and keeps them for a source that comes later', async () => {
    const r = createCalendarRegistry();
    r.registerOpener('tool.x', { label: 'Tool X', open: async () => true });
    await r.putEntries('tool.x', [entry('d1')]);
    const a = source('a');
    r.registerSource(a.src);
    await Promise.resolve();
    expect(a.puts.at(-1)).toEqual({ owner: 'tool.x', label: 'Tool X', entries: [entry('d1')] });
    await r.putEntries('tool.x', [entry('d2')]);
    expect(a.puts.at(-1)?.entries).toEqual([entry('d2')]);
  });

  it('forgets an owner\'s entries and opener when its opener goes, and fires a change', async () => {
    const r = createCalendarRegistry();
    const fired = vi.fn();
    r.onDidChange(fired);
    const d = r.registerOpener('tool.x', { label: 'Tool X', open: async () => true });
    expect(fired).toHaveBeenCalledTimes(1);
    expect(r.getOpener('tool.x')?.label).toBe('Tool X');
    await r.putEntries('tool.x', [entry('d1')]);
    d.dispose();
    expect(fired).toHaveBeenCalledTimes(2);
    expect(r.getOpener('tool.x')).toBeUndefined();
    const a = source('a');
    r.registerSource(a.src);
    await Promise.resolve();
    expect(a.puts).toEqual([]);
  });

  it('fires a change when a source comes, goes, or says its calendar changed', () => {
    const r = createCalendarRegistry();
    const fired = vi.fn();
    r.onDidChange(fired);
    const a = source('a');
    const d = r.registerSource(a.src);
    expect(fired).toHaveBeenCalledTimes(1);
    a.fire();
    expect(fired).toHaveBeenCalledTimes(2);
    d.dispose();
    expect(fired).toHaveBeenCalledTimes(3);
    a.fire();
    expect(fired).toHaveBeenCalledTimes(3);
  });

  it('passes a busy filter to each source and holds a source that ignores it to it', async () => {
    const r = createCalendarRegistry();
    const seen: unknown[] = [];
    const rows = [
      { id: '1', title: 'Trip', startAt: 0, endAt: 1, allDay: true, calendarId: 'leave' },
      { id: '2', title: 'Dentist', startAt: 0, endAt: 1, allDay: false, calendarId: 'leave' },
      { id: '3', title: 'Offsite', startAt: 0, endAt: 1, allDay: true, calendarId: 'work' },
      { id: '4', title: 'Mine', startAt: 0, endAt: 1, allDay: true, calendarId: 'leave', owner: 'tool.x' },
    ];
    r.registerSource(source('a', { listBusy: async (_f, _t, filter) => { seen.push(filter); return rows; } }).src);
    const filter = { calendarIds: ['leave'], allDayOnly: true, exceptOwner: 'tool.x' };
    expect((await r.listBusy(0, 10, filter)).map((e) => e.title)).toEqual(['Trip']);
    expect(seen.at(-1)).toEqual(filter);
    expect((await r.listBusy(0, 10)).length).toBe(4);
    expect((await r.listBusy(0, 10, { calendarIds: [] })).length).toBe(0);
  });

  it('a source that fails is skipped, not fatal', async () => {
    const r = createCalendarRegistry();
    r.registerSource(source('bad', { listBusy: async () => { throw new Error('boom'); }, listCalendars: async () => { throw new Error('boom'); } }).src);
    r.registerSource(source('good').src);
    expect((await r.listBusy(0, 1)).length).toBe(1);
    expect((await r.listCalendars()).length).toBe(1);
  });

  it('refuses an owner without an id', async () => {
    const r = createCalendarRegistry();
    expect(() => r.registerOpener('', { label: 'X', open: async () => true })).toThrow();
    await expect(r.putEntries('', [])).rejects.toThrow();
  });
});

describe('calendar.getRegistry', () => {
  it('is a built-in command that returns the one live registry', () => {
    expect(ALL_BUILTIN_COMMANDS.some((c) => c.id === 'calendar.getRegistry')).toBe(true);
    expect((calendarGetRegistry.handler as () => unknown)()).toBe(calendarRegistry);
  });

  it('the seam names no tool', () => {
    const text = readFileSync(resolve(__dirname, '../../src/services/calendarSources.ts'), 'utf8')
      + readFileSync(resolve(__dirname, '../../src/commands/calendarCommands.ts'), 'utf8');
    expect(text).not.toMatch(/planner|study|google|flashcards|worksheet/i);
  });
});

describe('day loads: counts a tool puts on the calendar\'s days', () => {
  const provider = (id: string, loads: { dayStartMs: number; count: number; label: string }[] = []) => {
    const listeners = new Set<() => void>();
    return { id, getDayLoads: async () => loads, onDidChange: (l: () => void) => { listeners.add(l); return { dispose: () => { listeners.delete(l); } }; }, fire: () => { for (const l of [...listeners]) l(); }, listeners };
  };

  it('lists the providers that are registered, and says when one comes, goes or changes', async () => {
    const r = createCalendarRegistry();
    const heard = vi.fn();
    r.onDidChangeDayLoads(heard);
    expect(r.listDayLoadProviders()).toEqual([]);
    const cards = provider('cards', [{ dayStartMs: 10, count: 3, label: 'cards due' }]);
    const sub = r.registerDayLoadProvider(cards);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(r.listDayLoadProviders().map((p) => p.id)).toEqual(['cards']);
    expect(await r.listDayLoadProviders()[0].getDayLoads(0, 100)).toEqual([{ dayStartMs: 10, count: 3, label: 'cards due' }]);
    cards.fire();
    expect(heard).toHaveBeenCalledTimes(2);
    sub.dispose();
    expect(heard).toHaveBeenCalledTimes(3);
    expect(r.listDayLoadProviders()).toEqual([]);
    // Gone: its changes are no longer heard, and it holds no listener of the registry's.
    expect(cards.listeners.size).toBe(0);
    cards.fire();
    expect(heard).toHaveBeenCalledTimes(3);
    sub.dispose();
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('keeps one provider to an id (the later takes its place), and a stale handle removes nothing', () => {
    const r = createCalendarRegistry();
    const first = provider('cards');
    const second = provider('cards');
    const a = r.registerDayLoadProvider(first);
    r.registerDayLoadProvider(second);
    expect(r.listDayLoadProviders()).toEqual([second]);
    expect(first.listeners.size).toBe(0);
    a.dispose();
    expect(r.listDayLoadProviders()).toEqual([second]);
  });

  it('refuses a provider with no id or no getDayLoads, and takes one with no change signal', () => {
    const r = createCalendarRegistry();
    expect(() => r.registerDayLoadProvider({ id: '', getDayLoads: async () => [] })).toThrow();
    expect(() => r.registerDayLoadProvider({ id: 'x' } as never)).toThrow();
    r.registerDayLoadProvider({ id: 'quiet', getDayLoads: async () => [] });
    expect(r.listDayLoadProviders().map((p) => p.id)).toEqual(['quiet']);
  });

  it('does not stir the calendar\'s own change signal, nor the other way', () => {
    const r = createCalendarRegistry();
    const all = vi.fn(); const loads = vi.fn();
    r.onDidChange(all); r.onDidChangeDayLoads(loads);
    r.registerDayLoadProvider(provider('cards'));
    expect(all).not.toHaveBeenCalled();
    r.registerOpener('someone', { label: 'Someone', open: async () => true });
    expect(loads).toHaveBeenCalledTimes(1);
  });
});
