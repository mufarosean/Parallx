// autopilotPilot.test.ts — Autopilot's loop and what it asks about first (ext/autopilot/pilot.js, caution.js).
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { pilot, whatChanged } from '../../ext/autopilot/pilot.js';
// @ts-expect-error a plain-JS extension module
import { asksFirst, refuses } from '../../ext/autopilot/caution.js';
// @ts-expect-error a plain-JS extension module
import { stillThere } from '../../ext/autopilot/hands.js';

const item = (n: number, name: string, kind = 'button', more = {}) => ({ n, name, kind, place: 'Main page', state: [] as string[], el: {}, does: ['press'], ...more });
const screenOf = (...items: ReturnType<typeof item>[]) => ({ items, areas: [], text: items.map((i) => `[${i.n}] ${i.kind} "${i.name}"`).join('\n') });
/** A made-up app: `screens` in turn, one further after each act; `answers` are the model's. */
function rig(screens: ReturnType<typeof screenOf>[], answers: object[], more = {}) {
  let at = 0; const act = vi.fn(async () => { at = Math.min(at + 1, screens.length - 1); return { ok: true }; });
  const think = vi.fn(async (_m: { content: string }[], _s: object) => answers.shift());
  return { act, think, deps: { read: async () => screens[at], act, think, confirm: vi.fn(async () => true), answer: vi.fn(async () => 'the blue one'), ...more } };
}
const step = (action: string, target = '', text = '') => ({ thought: 't', action, target, text });
const yes = { proof: 'x', finished: true, missing: '' };

describe('pilot', () => {
  it('does steps until the check agrees it is done', async () => {
    const r = rig([screenOf(item(1, 'New Task')), screenOf(item(1, 'Create Task'))], [step('press', '[1]'), step('done', '', 'the task'), yes]);
    const out = await pilot('add a task', r.deps);
    expect(out).toMatchObject({ ok: true, said: 'the task' }); expect(r.act).toHaveBeenCalledOnce();
  });
  it('goes on when it said done too early, and is told what is missing', async () => {
    const r = rig([screenOf(item(1, 'Tasks')), screenOf(item(1, 'New Task'))], [step('done'), { proof: '', finished: false, missing: 'no task was made' }, step('press', '1'), step('done'), yes]);
    const out = await pilot('add a task', r.deps);
    expect(out.ok).toBe(true); expect(r.think.mock.calls[2][0][1].content).toContain('it is not: no task was made'); expect(out.lost).toHaveLength(1);
  });
  it('asks before it presses Delete, and does not when the answer is no', async () => {
    const no = vi.fn(async () => false); const r = rig([screenOf(item(1, 'Delete Page'))], [step('press', '1'), step('stuck')], { confirm: no });
    await pilot('tidy up', r.deps); expect(no).toHaveBeenCalledOnce(); expect(r.act).not.toHaveBeenCalled();
  });
  it('asks before Enter when Delete has the focus', async () => {
    const no = vi.fn(async () => false); const r = rig([screenOf(item(1, 'Delete', 'button', { state: ['focused'] }))], [step('key', '', 'Enter'), step('stuck')], { confirm: no });
    await pilot('go on', r.deps); expect(no).toHaveBeenCalledOnce(); expect(r.act).not.toHaveBeenCalled();
  });
  it('takes a button\'s name given as a key for a press of the button', async () => {
    const r = rig([screenOf(item(4, 'Create Task')), screenOf(item(1, 'x'))], [step('key', '', 'Create Task'), step('stuck')]);
    await pilot('j', r.deps); expect(r.act).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'press', target: '4' }));
  });
  it.each([["41 button 'Save'", '41'], ['[41]', '41'], ['A', 'A'], ['Area B', 'B'], ['', '']])('reads the target "%s"', async (said, target) => {
    const r = rig([screenOf(item(41, 'Save')), screenOf(item(1, 'x'))], [step('scroll', said, 'down'), step('stuck')]);
    await pilot('j', r.deps); expect(r.act).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ target }));
  });
  it('stops when nothing it does changes anything', async () => {
    const r = rig([screenOf(item(1, 'A'))], Array.from({ length: 20 }, () => step('press', '1')));
    const out = await pilot('j', r.deps); expect(out.ok).toBe(false); expect(r.act).toHaveBeenCalledTimes(5); expect(out.lost.length).toBe(5);
  });
  it('stops at once when the person stops it', async () => {
    let n = 0; const r = rig([screenOf(item(1, 'A'))], [step('press', '1')], { gate: async () => { if (++n > 1) throw new Error('stopped'); } });
    await expect(pilot('j', r.deps)).rejects.toThrow('stopped'); expect(r.act).not.toHaveBeenCalled();
  });
  it('puts a question to the person and carries the answer on', async () => {
    const r = rig([screenOf(item(1, 'A'))], [step('ask', '', 'Which one?'), step('stuck')]);
    await pilot('j', r.deps); expect(r.think.mock.calls[1][0][1].content).toContain('they said: the blue one');
  });
});

describe('whatChanged', () => {
  it('does not take renumbering or focus for a change', () => { expect(whatChanged('[1] button "A"\n[2] button "B" (focused)', '[3] button "A"\n[4] button "B"')).toBe('nothing changed'); });
  it('names what came and what went', () => { expect(whatChanged('- one', '- two')).toBe('now there: - two | gone: - one'); });
});

describe('caution', () => {
  const press = { action: 'press' };
  it.each(['Delete', 'Remove From Album', 'Send', 'Empty Trash', 'Pay Now', 'Allow', 'Sign Out'])('asks before "%s"', (n) => { expect(asksFirst(press, item(1, n))).not.toBeNull(); });
  it.each(['New Page', 'Clear Search', 'Send to Chat', 'Sort order', 'Save', 'Undo'])('does not ask before "%s"', (n) => { expect(asksFirst(press, item(1, n))).toBeNull(); });
  it('never types a password, nor closes the window', () => {
    expect(refuses({ action: 'type' }, item(1, 'Key', 'text field', { el: { type: 'password' } }))).toMatch(/passwords/);
    expect(refuses(press, item(1, 'Close', 'button', { place: 'Title bar' }))).toMatch(/window/);
    expect(refuses(press, item(1, 'Close', 'button', { place: 'Dialog: New Task' }))).toBeNull();
  });
});

describe('stillThere', () => {
  const at = (isConnected: boolean, name = 'New Page') => ({ ...item(1, name), el: { isConnected } });
  it('finds the control again when the page drew itself anew', () => { const fresh = at(true); expect(stillThere(at(false), () => ({ items: [at(true, 'Other'), fresh] }))).toBe(fresh); });
  it('does not read again when it is there, and keeps the lost one when nothing matches', () => { const now = vi.fn(() => ({ items: [] })); const here = at(true), gone = at(false); expect(stillThere(here, now)).toBe(here); expect(now).not.toHaveBeenCalled(); expect(stillThere(gone, now)).toBe(gone); });
});
