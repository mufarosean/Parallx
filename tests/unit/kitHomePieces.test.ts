// @vitest-environment jsdom
// The four kit pieces added on 2026-12-05: the number field, reorderable
// rows, the day strip and the button with a figure.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createNumberField } from '../../src/ui/numberField';
import { makeReorderable } from '../../src/ui/reorder';
import { createDayStrip } from '../../src/ui/dayStrip';
import { createFigureButton } from '../../src/ui/figureButton';

afterEach(() => { document.body.replaceChildren(); });

const key = (el: Element, k: string, more: KeyboardEventInit = {}): void => {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
};

describe('the number field', () => {
  it('is a number input named by its label, with its unit after it', () => {
    const f = createNumberField(document.body, { label: 'Minutes for Read', value: 45, min: 0, unit: 'min' });
    expect(f.input.type).toBe('number');
    expect(f.input.getAttribute('aria-label')).toBe('Minutes for Read');
    expect(f.input.value).toBe('45');
    expect(f.input.min).toBe('0');
    expect(f.element.textContent).toContain('min');
    f.dispose();
    expect(document.body.children.length).toBe(0);
  });

  it('takes the number on change and on Enter, once', () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const f = createNumberField(document.body, { label: 'Minutes', value: 45, min: 0, onChange, onSubmit });
    f.input.value = '25';
    f.input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(25);
    expect(f.value).toBe(25);
    f.input.value = '30';
    key(f.input, 'Enter');
    expect(onChange).toHaveBeenLastCalledWith(30);
    expect(onSubmit).toHaveBeenCalledWith(30);
    key(f.input, 'Enter');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('does not take what is outside its bounds: the field goes back', () => {
    const onChange = vi.fn();
    const f = createNumberField(document.body, { label: 'Minutes', value: 45, min: 0, max: 600, onChange });
    f.input.value = '-5';
    f.input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).not.toHaveBeenCalled();
    expect(f.input.value).toBe('45');
    f.input.value = '';
    f.input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('setting its value does not call onChange', () => {
    const onChange = vi.fn();
    const f = createNumberField(document.body, { label: 'Minutes', onChange });
    f.value = 12;
    expect(f.input.value).toBe('12');
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('reorderable rows', () => {
  const build = () => {
    const list = document.createElement('div');
    document.body.appendChild(list);
    let names = ['One', 'Two', 'Three'];
    const draw = (): void => {
      list.replaceChildren();
      for (const n of names) {
        const row = document.createElement('div');
        row.dataset.name = n;
        const b = document.createElement('button');
        b.textContent = n;
        row.appendChild(b);
        list.appendChild(row);
      }
    };
    draw();
    const rows = (): HTMLElement[] => Array.from(list.children) as HTMLElement[];
    const moves: Array<[number, number]> = [];
    const r = makeReorderable(list, {
      rows,
      nameOf: (row) => row.dataset.name ?? '',
      onMove: (from, to) => {
        moves.push([from, to]);
        const next = names.slice();
        next.splice(to, 0, next.splice(from, 1)[0]);
        names = next;
        draw();
        r.refresh();
      },
    });
    return { list, rows, moves, r, order: () => names.join(' ') };
  };

  it('Alt+ArrowUp on a control of the row moves it up, keeps the focus on it and says so', () => {
    const { list, rows, moves, order } = build();
    const btn = rows()[2].querySelector('button')!;
    btn.focus();
    key(btn, 'ArrowUp', { altKey: true });
    expect(moves).toEqual([[2, 1]]);
    expect(order()).toBe('One Three Two');
    expect((document.activeElement as HTMLElement).textContent).toBe('Three');
    const said = list.nextElementSibling!;
    expect(said.getAttribute('aria-live')).toBe('polite');
    expect(said.textContent).toBe('Three moved up, now 2 of 3.');
  });

  it('at the end of the list nothing moves, and that is said', () => {
    const { list, rows, moves } = build();
    const btn = rows()[0].querySelector('button')!;
    key(btn, 'ArrowUp', { altKey: true });
    expect(moves).toEqual([]);
    expect(list.nextElementSibling!.textContent).toBe('One is first.');
  });

  it('an arrow without Alt is left alone', () => {
    const { rows, moves } = build();
    key(rows()[1].querySelector('button')!, 'ArrowDown');
    expect(moves).toEqual([]);
  });

  it('gives Move Up and Move Down for the row menu, disabled where they cannot be done', () => {
    const { rows, r, order } = build();
    const first = r.menuItems(rows()[0]);
    expect(first.map((i) => i.label)).toEqual(['Move Up', 'Move Down']);
    expect(first[0].disabled).toBe(true);
    expect(first[1].disabled).toBe(false);
    first[1].onSelect?.();
    expect(order()).toBe('Two One Three');
    expect(r.menuItems(rows()[2])[1].disabled).toBe(true);
  });

  it('Move Up from the row\'s menu puts the focus back on the control that opened the menu, in the moved row', () => {
    // Rows of a tick and a menu button; the first row has one control more (a Start), as the next task's row does.
    const list = document.createElement('div');
    document.body.appendChild(list);
    let names = ['One', 'Two', 'Three'];
    const draw = (): void => {
      list.replaceChildren();
      names.forEach((n, i) => {
        const row = document.createElement('div');
        row.dataset.name = n;
        const mk = (kind: string): HTMLButtonElement => { const b = document.createElement('button'); b.textContent = `${kind} ${n}`; b.setAttribute('data-px-id', `t.${kind}.${n}`); row.appendChild(b); return b; };
        mk('tick');
        if (i === 0) mk('start');
        mk('more').setAttribute('aria-haspopup', 'menu');
        list.appendChild(row);
      });
    };
    draw();
    const rows = (): HTMLElement[] => Array.from(list.children) as HTMLElement[];
    const r = makeReorderable(list, {
      rows, nameOf: (row) => row.dataset.name ?? '',
      onMove: (from, to) => { const next = names.slice(); next.splice(to, 0, next.splice(from, 1)[0]); names = next; draw(); r.refresh(); },
    });
    // The menu is asked for with the focus on the row's More button; by the time an item is chosen the focus is in the menu.
    (rows()[1].querySelector('[aria-haspopup="menu"]') as HTMLElement).focus();
    const items = r.menuItems(rows()[1]);
    const inMenu = document.createElement('button'); document.body.appendChild(inMenu); inMenu.focus();
    items[0].onSelect?.();
    expect(names.join(' ')).toBe('Two One Three');
    expect((document.activeElement as HTMLElement).textContent).toBe('more Two');
    // A menu opened with the focus elsewhere (a right-click): the row's menu button.
    inMenu.focus();
    r.menuItems(rows()[2])[0].onSelect?.();
    expect((document.activeElement as HTMLElement).textContent).toBe('more Three');
    // Alt+Arrow keeps the focus on the control it was pressed on.
    const tick = rows()[2].querySelector('button') as HTMLElement;
    tick.focus();
    key(tick, 'ArrowUp', { altKey: true });
    expect((document.activeElement as HTMLElement).textContent).toBe(tick.textContent);
    r.dispose();
  });

  it('dispose takes the live region and the key handler away', () => {
    const { list, rows, r, moves } = build();
    r.dispose();
    expect(list.nextElementSibling).toBeNull();
    key(rows()[1].querySelector('button')!, 'ArrowUp', { altKey: true });
    expect(moves).toEqual([]);
  });
});

describe('the day strip', () => {
  const days = [
    { value: 'a', name: 'Mon', figure: '2 h', label: 'Monday 1 June, 2 h', progress: 0.5, sub: 'First' },
    { value: 'b', name: 'Tue', figure: 'Off', label: 'Tuesday 2 June, off', off: true },
    { value: 'c', name: 'Wed', figure: '3 h', label: 'Wednesday 3 June, 3 h', today: true },
  ];

  it('draws one button a day, named in full, one pressed', () => {
    const s = createDayStrip(document.body, { id: 't.days', label: 'Days of this week', days, value: 'c' });
    const btns = Array.from(s.element.querySelectorAll('button'));
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(days.map((d) => d.label));
    expect(btns.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
    expect(btns.map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
    // Today is told to a screen reader as the current date, not by colour alone.
    expect(btns.map((b) => b.getAttribute('aria-current'))).toEqual([null, null, 'date']);
    expect(s.element.getAttribute('role')).toBe('group');
    expect(btns[0].textContent).toContain('2 h');
    expect(btns[1].textContent).toContain('Off');
  });

  it('a press chooses the day and tells the caller; the pressed one again does nothing', () => {
    const onChange = vi.fn();
    const s = createDayStrip(document.body, { id: 't.days', label: 'Days', days, value: 'c', onChange });
    const btns = Array.from(s.element.querySelectorAll('button'));
    btns[0].click();
    expect(onChange).toHaveBeenCalledWith('a');
    expect(s.value).toBe('a');
    expect(btns[0].getAttribute('aria-pressed')).toBe('true');
    expect(btns[2].getAttribute('aria-pressed')).toBe('false');
    btns[0].click();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('the arrow keys move the focus along it, Home and End to its ends', () => {
    const s = createDayStrip(document.body, { id: 't.days', label: 'Days', days, value: 'a' });
    const btns = Array.from(s.element.querySelectorAll('button'));
    btns[0].focus();
    key(btns[0], 'ArrowRight');
    expect(document.activeElement).toBe(btns[1]);
    key(btns[1], 'End');
    expect(document.activeElement).toBe(btns[2]);
    key(btns[2], 'ArrowRight');
    expect(document.activeElement).toBe(btns[2]);
    key(btns[2], 'Home');
    expect(document.activeElement).toBe(btns[0]);
    expect(s.value).toBe('a');
  });

  it('pressed is the day shown and current is today: two days, both marked, neither turning the other off', () => {
    const s = createDayStrip(document.body, { id: 't.days', label: 'Days', days, value: 'a' });
    const btns = Array.from(s.element.querySelectorAll('button'));
    expect(btns.map((b) => [b.getAttribute('aria-pressed'), b.getAttribute('aria-current')])).toEqual([['true', null], ['false', null], ['false', 'date']]);
    // Today's mark is on its name, not on the line a narrow strip hides.
    expect(btns[2].classList.contains('px-day-strip__day--today')).toBe(true);
    expect(btns[2].querySelector('.px-day-strip__name')).not.toBeNull();
    btns[2].click();
    expect(btns.map((b) => [b.getAttribute('aria-pressed'), b.getAttribute('aria-current')])).toEqual([['false', null], ['false', null], ['true', 'date']]);
  });

  it('a day he set carries a pin beside its figure', () => {
    const s = createDayStrip(document.body, { id: 't.days', label: 'Days', days: [{ ...days[0], pinned: true, label: 'Monday 1 June, 2 h, set by you' }, days[1]], value: 'a' });
    const btns = Array.from(s.element.querySelectorAll('button'));
    expect(btns[0].querySelector('.px-day-strip__figure .px-day-strip__pin svg')).not.toBeNull();
    expect(btns[0].querySelector('.px-day-strip__pin')!.getAttribute('aria-hidden')).toBe('true');
    expect(btns[0].getAttribute('aria-label')).toBe('Monday 1 June, 2 h, set by you');
    expect(btns[1].querySelector('.px-day-strip__pin')).toBeNull();
  });

  it('update draws new days and keeps the choice', () => {
    const s = createDayStrip(document.body, { id: 't.days', label: 'Days', days, value: 'a' });
    s.update([{ ...days[0], figure: '4 h' }, days[1]], 'b');
    const btns = Array.from(s.element.querySelectorAll('button'));
    expect(btns.length).toBe(2);
    expect(btns[0].textContent).toContain('4 h');
    expect(btns[1].getAttribute('aria-pressed')).toBe('true');
  });
});

describe('the button with a figure', () => {
  it('shows the figure after its words and says both', () => {
    const b = createFigureButton(document.body, { id: null, label: 'Guide', icon: 'book-open', figure: 'p. 11 of 31', figureLabel: 'page 11 of 31' });
    expect(b.element.textContent).toContain('Guide');
    expect(b.element.querySelector('.px-btn__figure')!.textContent).toBe('p. 11 of 31');
    expect(b.element.getAttribute('aria-label')).toBe('Guide, page 11 of 31');
  });

  it('without a figure it is a plain button; setFigure changes it in place', () => {
    const b = createFigureButton(document.body, { id: null, label: 'Notes', icon: 'file-text' });
    expect(b.element.getAttribute('aria-label')).toBeNull();
    expect((b.element.querySelector('.px-btn__figure') as HTMLElement).hidden).toBe(true);
    b.setFigure('3 of 8');
    expect(b.element.getAttribute('aria-label')).toBe('Notes, 3 of 8');
    b.setFigure('');
    expect(b.element.getAttribute('aria-label')).toBeNull();
  });
});

describe('Home left in front follows the clock', () => {
  it('says each entry\'s time again as it is now, without drawing the feed again', async () => {
    const { retime } = await import('../../src/built-in/home/homeParts');
    const feed = document.createElement('ul');
    const now = Date.now();
    feed.innerHTML = `<li><span class="home-entry__when" data-touched="${now - 5 * 60e3}">5m ago</span></li><li><span class="home-entry__when">kept</span></li>`;
    const first = feed.querySelector('.home-entry__when') as HTMLElement;
    retime(feed, now + 60e3);
    expect(first.textContent).toBe('6m ago');
    expect(feed.querySelector('.home-entry__when')).toBe(first); // the same element: the keys and the pointer stay where they were
    expect(feed.querySelectorAll('.home-entry__when')[1].textContent).toBe('kept');
  });
});
