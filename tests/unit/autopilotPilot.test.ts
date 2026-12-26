// autopilotPilot.test.ts — Autopilot's loop and what it asks about first (ext/autopilot/pilot.js, caution.js).
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain-JS extension module
import { byName, pilot, targetOf, wayOf, whatChanged } from '../../ext/autopilot/pilot.js';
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
    const r = rig([screenOf(item(1, 'New Task')), screenOf(item(1, 'Create Task'))], [step('click', '[1]'), step('done', '', 'the task'), yes]);
    const out = await pilot('add a task', r.deps);
    expect(out).toMatchObject({ ok: true, said: 'the task' }); expect(r.act).toHaveBeenCalledOnce();
  });
  it('goes on when it said done too early, and is told what is missing', async () => {
    const r = rig([screenOf(item(1, 'Tasks')), screenOf(item(1, 'New Task'))], [step('done'), { proof: '', finished: false, missing: 'no task was made' }, step('click', '1'), step('done'), yes]);
    const out = await pilot('add a task', r.deps);
    expect(out.ok).toBe(true); expect(r.think.mock.calls[2][0][1].content).toContain('it is not: no task was made'); expect(out.lost).toHaveLength(1);
  });
  it('asks before it presses Delete, and does not when the answer is no', async () => {
    const no = vi.fn(async () => false); const r = rig([screenOf(item(1, 'Delete Page'))], [step('click', '1'), step('stuck')], { confirm: no });
    await pilot('tidy up', r.deps); expect(no).toHaveBeenCalledOnce(); expect(r.act).not.toHaveBeenCalled();
  });
  it('says whose menu it is about', async () => {
    const no = vi.fn(async (_a: { question: string }) => false); const menu = screenOf(item(1, 'Delete', 'menu item')); menu.text = `MENU\n${menu.text}`;
    const r = rig([screenOf(item(1, 'alpha.md', 'row', { does: ['click', 'right-click'] })), menu], [step('right-click', '1'), step('click', '1'), step('stuck')], { confirm: no });
    await pilot('tidy up', r.deps); expect(no.mock.calls[0][0].question).toBe('Click "Delete" for alpha.md?');
  });
  it('asks before Enter when Delete has the focus', async () => {
    const no = vi.fn(async () => false); const r = rig([screenOf(item(1, 'Delete', 'button', { state: ['focused'] }))], [step('key', '', 'Enter'), step('stuck')], { confirm: no });
    await pilot('go on', r.deps); expect(no).toHaveBeenCalledOnce(); expect(r.act).not.toHaveBeenCalled();
  });
  it('takes a button\'s name given as a key for a press of the button', async () => {
    const r = rig([screenOf(item(4, 'Create Task')), screenOf(item(1, 'x'))], [step('key', '', 'Create Task'), step('stuck')]);
    await pilot('j', r.deps); expect(r.act).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'click', target: '4' }));
  });
  it.each([["41 button 'Save'", '41'], ['[41]', '41'], ['A', 'A'], ['Area B', 'B'], ['', '']])('reads the target "%s"', async (said, target) => {
    const r = rig([screenOf(item(41, 'Save')), screenOf(item(1, 'x'))], [step('scroll', said, 'down'), step('stuck')]);
    await pilot('j', r.deps); expect(r.act).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ target }));
  });
  it('clicks what has no menu when asked for its menu, and takes a number put in the wrong place', async () => {
    const r = rig([screenOf(item(7, 'View')), screenOf(item(1, 'x'))], [step('right-click', '', 'click control [7]'), step('stuck')]);
    await pilot('j', r.deps); expect(r.act).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'click', target: '7' }));
  });
  it('stops when nothing it does changes anything', async () => {
    const r = rig([screenOf(item(1, 'A'))], Array.from({ length: 20 }, () => step('click', '1')));
    const out = await pilot('j', r.deps); expect(out.ok).toBe(false); expect(r.act).toHaveBeenCalledOnce(); // what changed nothing is not done twice
  });
  const pageOf = (...lines: string[]) => ({ items: [], areas: [], text: `MAIN PAGE\n${lines.map((l) => `- ${l}`).join('\n')}\n\nMORE THAN IS SHOWN\nArea A "Page" (Main page): scroll down` });
  it('keeps what it read while scrolling, and its notes, for the answer and for the check of it', async () => {
    const r = rig([pageOf('First line'), pageOf('Second line')], [{ ...step('scroll', 'A', 'down'), note: 'the first is fine' }, step('done', '', 'something hasty'), { answer: 'Two lines, both fine.' }, yes]);
    const out = await pilot('read the page', r.deps); expect(out).toMatchObject({ ok: true, said: 'Two lines, both fine.', notes: ['the first is fine'], read: ['First line', 'Second line'] });
    const asked = r.think.mock.calls[1][0][1].content; expect(asked).toContain('READ SO FAR ON THE PAGE\n- First line\n- Second line'); expect(asked).toContain('YOUR NOTES\n- the first is fine');
    expect(r.think.mock.calls[2][0][1].content).toContain('- Second line'); expect(r.think.mock.calls[2][0][1].content).not.toContain('THE SCREEN NOW'); expect(r.think.mock.calls[3][0][1].content).toContain('THE ANSWER GIVEN\nTwo lines, both fine.');
  });
  it('is told what it tried on this very screen, thinks harder when nothing new comes, and does not go round for ever', async () => {
    const a = pageOf('Top'), b = pageOf('Bottom'); let at = 0; const act = vi.fn(async () => { at = 1 - at; return { ok: true }; });
    const think = vi.fn(async (_m: { content: string }[], schema: { required: string[] }, _o?: { deep?: boolean }) => (schema.required.includes('finished') ? { proof: '', finished: false, missing: 'x' } : step('scroll', 'A', at ? 'up' : 'down')));
    const out = await pilot('look', { read: async () => [a, b][at], act, think }); expect(out).toMatchObject({ ok: false, said: 'It went round in circles.' }); expect(act.mock.calls.length).toBeLessThan(6);
    expect(think.mock.calls.some((c) => c[0][1].content.includes('Already tried on this very screen'))).toBe(true); expect(think.mock.calls.some((c) => c[2]?.deep)).toBe(true);
  });
  it('looks at a picture when the model can see, and offers it only then', async () => {
    const look = vi.fn(async () => 'the heading overlaps the picture'); const r = rig([screenOf(item(1, 'A'))], [step('look', '', 'Does anything overlap?'), step('done', '', 'Yes, the heading.'), yes], { look });
    const out = await pilot('check the look', r.deps); expect(look).toHaveBeenCalledWith('Does anything overlap?'); expect(out.notes[0]).toContain('the heading overlaps the picture'); expect(r.think.mock.calls[0][0][0].content).toContain('- look:');
    const blind = rig([screenOf(item(1, 'A'))], [step('stuck')]); await pilot('j', blind.deps); expect(blind.think.mock.calls[0][0][0].content).not.toContain('- look:');
  });
  it('keeps with each step what it was thinking and the screen it saw', async () => {
    const r = rig([screenOf(item(1, 'A')), screenOf(item(1, 'B'))], [{ ...step('click', '1'), thought: 'Open A', reasoning: 'A is the way in' }, step('stuck')]);
    const out = await pilot('j', r.deps); expect(out.steps[0]).toMatchObject({ thought: 'Open A', reasoning: 'A is the way in', screen: '[1] button "A"' });
    const { report, stepReport } = await import('../../ext/autopilot/main.js' as string); expect(report(out)).toContain('it thought: "Open A"'); expect(stepReport({ job: 'j', ...out }, 1)).toContain('A is the way in');
  });
  it('looks whether it has arrived before doing one thing a third time', async () => {
    const months = ['January', 'February', 'March', 'April'].map((m) => ({ ...screenOf(item(1, 'Next Month')), text: `[1] button "Next Month"\n- ${m}` }));
    const r = rig(months, [step('click', '1'), step('click', '1'), step('click', '1'), yes]);
    const out = await pilot('show March', r.deps); expect(out.ok).toBe(true); expect(r.act).toHaveBeenCalledTimes(2);
  });
  it('scrolls the way that was meant, however it was put', async () => {
    expect(wayOf({ text: 'scroll down to the bottom of the page' })).toBe('down'); expect(wayOf({ text: 'bottom' })).toBe('bottom'); expect(wayOf({ text: '', target: '', thought: 'I scroll up again' })).toBe('up'); expect(wayOf({ text: '' })).toBe('down');
    expect(targetOf({ items: [] }, { action: 'scroll', target: 'bottom', control: "Area A 'Editor' (Main page)" })).toBe('A');
  });
  it('stops at once when the person stops it', async () => {
    let n = 0; const r = rig([screenOf(item(1, 'A'))], [step('click', '1')], { gate: async () => { if (++n > 1) throw new Error('stopped'); } });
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
  const press = { action: 'click' };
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

describe('byName', () => {
  const s = screenOf(item(1, 'Rename… F2', 'menu item'), item(2, 'Delete', 'menu item'), item(3, 'Dashboard', 'tab'), item(9, 'Dashboard', 'tab'));
  it.each([['Delete', '1', '2'], ['Delete', '2', '2'], ['[2] menu item "Delete"', '7', '2'], ['Dashboard', '8', '9'], ['', '1', '1'], ['Nothing like it', '1', '1'], ['Rename', '1', '1']])('named %s, numbered %s: %s', (control, target, out) => { expect(byName(s, { action: 'click', control, target })).toBe(out); });
});

describe('targetOf', () => {
  const s = screenOf(item(3, 'Search', 'text field'), item(5, 'Title', 'text field', { state: ['focused', 'empty'] }), item(18, 'New Task'));
  it.each([[{ action: 'click', target: '[18]' }, '18'], [{ action: 'click', target: '', text: '18' }, '18'], [{ action: 'click', target: '', text: 'click control [18]' }, '18'], [{ action: 'type', target: '', text: '2027' }, '5'], [{ action: 'scroll', target: 'Area A' }, 'A'], [{ action: 'click', target: '', text: 'the 3 of them' }, '']])('%j', (a, out) => { expect(targetOf(s, a)).toBe(out); });
});
