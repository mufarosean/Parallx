// @vitest-environment jsdom
// The kit's dialog (src/ui/dialog.ts, api.ui.showDialog): a modal with a
// name, its two buttons, Tab kept inside, Escape closing it without doing
// anything, and the focus given back.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { showDialog } from '../../src/ui/dialog';
import { createInput, createSelect, installKitCommands } from '../../src/ui/kit';
import { closeDialogCommand } from '../../src/commands/viewCommands';

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); ran.length = 0; onCommand = () => undefined; });
/** The commands the dialog's buttons run: Close Dialog as the app registers it, and the tool's own. */
const ran: unknown[][] = [];
let onCommand: (id: string, ...args: unknown[]) => unknown = () => undefined;
installKitCommands({ executeCommand: async (id: string, ...args: unknown[]) => { ran.push([id, ...args]); return id === closeDialogCommand.id ? (closeDialogCommand.handler as () => unknown)() : onCommand(id, ...args); } });
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const key = (el: Element, k: string, more: KeyboardEventInit = {}): boolean => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).map((b) => b.textContent);

describe('the dialog', () => {
  it('is a modal named by its title, with Cancel and the button that does the thing, each led by an icon', async () => {
    const d = showDialog({ id: 'test.dialog', title: 'Replan', description: 'Three tasks would move.', primary: { label: 'Replan', icon: 'refresh-cw', command: 'test.replan' } });
    const box = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(box).toBe(d.element);
    expect([box.getAttribute('aria-modal'), box.getAttribute('aria-label')]).toEqual(['true', 'Replan']);
    expect(box.querySelector('[role="heading"]')?.textContent).toBe('Replan');
    expect(box.textContent).toContain('Three tasks would move.');
    expect(buttons()).toEqual(['Cancel', 'Replan']);
    expect(Array.from(box.querySelectorAll('button')).every((b) => !!b.querySelector('svg'))).toBe(true);
    await tick();
    expect(document.activeElement?.textContent).toBe('Replan');
    expect(d.open).toBe(true);
  });

  it('its main button runs the tool\'s command, which closes it; Cancel and Escape close without it; the focus goes back', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    const d = showDialog({ id: 'test.dialog', title: 'Replan', primary: { label: 'Replan', icon: 'refresh-cw', command: 'test.replan', args: ['confirm'] }, onClose });
    onCommand = () => d.close();
    const [, confirm] = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'));
    confirm.click();
    await tick();
    expect(ran).toEqual([['test.replan', 'confirm']]);
    expect(document.querySelector('[role="dialog"]')).toBe(null);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);

    ran.length = 0;
    const d2 = showDialog({ id: 'test.dialog', title: 'Replan', primary: { label: 'Replan', icon: 'refresh-cw', command: 'test.replan' } });
    await tick();
    key(document.activeElement as Element, 'Escape');
    expect([d2.open, document.querySelector('[role="dialog"]')]).toEqual([false, null]);
    expect(document.activeElement).toBe(opener);
    const d3 = showDialog({ id: 'test.dialog', title: 'Replan', primary: { label: 'Replan', icon: 'refresh-cw', command: 'test.replan' } });
    (document.querySelector('[role="dialog"] button') as HTMLButtonElement).click();
    await tick();
    expect(d3.open).toBe(false);
    expect(ran).toEqual([[closeDialogCommand.id]]);
    // Close Dialog with none open does nothing.
    expect((closeDialogCommand.handler as () => unknown)()).toBe(false);
  });

  it('stays open while its command leaves it open, and focuses its first field', async () => {
    const d = showDialog({ id: 'test.break', title: 'Add Break', primary: { label: 'Add Break', icon: 'plus', command: 'test.addBreak' } });
    const name = createInput(d.body, { id: 'test.break.name', label: 'Name' });
    await tick();
    expect(document.activeElement).toBe(name.element.querySelector('input'));
    const confirm = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')).pop()!;
    confirm.click();
    await tick();
    expect(d.open).toBe(true);
    onCommand = () => d.close();
    confirm.click();
    await tick();
    expect(d.open).toBe(false);
  });

  it('focuses a choice when that is its first field, not the button past it', async () => {
    const d = showDialog({ id: 'test.pick', title: 'Choose', primary: { label: 'Use', icon: 'check', command: 'test.use' } });
    const pick = createSelect(d.body, { id: 'test.pick.which', label: 'Which', items: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], value: 'a', onChange: () => undefined });
    await tick();
    expect(d.body.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).not.toBe('Use');
    pick.dispose(); d.close();
  });

  it('a press outside closes a question, but not a form: what is typed in a form is not lost to a stray press', async () => {
    const q = showDialog({ id: 'test.q', title: 'Replan', primary: { label: 'Replan', icon: 'refresh-cw', command: 'test.replan' } });
    const backdrop = () => document.querySelector('.ui-overlay') as HTMLElement;
    backdrop().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(q.open).toBe(false);
    const f = showDialog({ id: 'test.form', title: 'New Plan', form: true, wide: true, primary: { label: 'Create', icon: 'plus', command: 'test.create' } });
    const name = createInput(f.body, { id: 'test.form.name', label: 'Name' });
    name.value = 'Spring';
    backdrop().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(f.open).toBe(true);
    expect(name.value).toBe('Spring');
    expect(f.element.classList.contains('px-dialog--wide')).toBe(true);
    // Escape still closes it.
    await tick();
    key(document.activeElement as Element, 'Escape');
    expect(f.open).toBe(false);
  });

  it('keeps Tab inside it, and a second dialog closes the first', async () => {
    // jsdom lays nothing out: every control counts as on screen.
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    const d = showDialog({ id: 'test.dialog', title: 'One', primary: { label: 'Go', icon: 'check', command: 'test.go' } });
    await tick();
    const [cancel, confirm] = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'));
    confirm.focus();
    // Tab from the last control is taken by the dialog: it goes to the first, never outside.
    expect(key(confirm, 'Tab')).toBe(false);
    expect(document.activeElement).toBe(cancel);
    expect(key(cancel, 'Tab', { shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(confirm);
    const d2 = showDialog({ id: 'test.dialog2', title: 'Two' });
    expect([d.open, d2.open]).toEqual([false, true]);
    expect(document.querySelectorAll('[role="dialog"]').length).toBe(1);
    expect(buttons()).toEqual(['Close']);
    d2.close();
  });
});
