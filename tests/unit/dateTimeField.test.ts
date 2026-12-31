// @vitest-environment jsdom
// The app's date and time fields: parsing and day arithmetic that no time
// zone can shift, the kit contract, and the pickers by keyboard.
import { describe, it, expect, beforeEach } from 'vitest';
import { addDays, addMonths, dateWords, parseYmd, parseTypedYmd, formatYmd, parseTime, nearestStep, TIME_STEPS } from '../../src/ui/dateTimeField';
import { createDateField, createTimeField, createSurface } from '../../src/ui/kit';
import { scene } from '../../src/ui/scene';

describe('date helpers', () => {
  it('writes a date with the day before the month, as the app does ("22 January 2027"), in whatever order the locale has them', () => {
    const parts = (d: string) => d.split(' ');
    const w = dateWords({ y: 2027, m: 0, d: 22 });
    expect(w).not.toContain(',');
    expect(parts(w)[1]).toBe('22');
    expect(parts(w)[3]).toBe('2027');
    expect(parts(dateWords({ y: 2026, m: 11, d: 17 }, { weekday: 'short', month: 'short', day: 'numeric' }))).toHaveLength(3);
    expect(parts(dateWords({ y: 2026, m: 11, d: 17 }, { weekday: 'short', month: 'short', day: 'numeric' }))[1]).toBe('17');
  });

  it('parses and writes YYYY-MM-DD, refusing days that do not exist', () => {
    expect(parseYmd('2026-10-15')).toEqual({ y: 2026, m: 9, d: 15 });
    expect(parseYmd('2026-02-30')).toBeNull();
    expect(parseYmd('15/10/2026')).toBeNull();
    expect(formatYmd({ y: 2026, m: 0, d: 5 })).toBe('2026-01-05');
  });
  it('moves by days across months and years, and by months held to the month end', () => {
    expect(addDays({ y: 2026, m: 11, d: 31 }, 1)).toEqual({ y: 2027, m: 0, d: 1 });
    expect(addDays({ y: 2026, m: 2, d: 1 }, -1)).toEqual({ y: 2026, m: 1, d: 28 });
    expect(addMonths({ y: 2026, m: 0, d: 31 }, 1)).toEqual({ y: 2026, m: 1, d: 28 });
    expect(addMonths({ y: 2026, m: 0, d: 15 }, -1)).toEqual({ y: 2025, m: 11, d: 15 });
  });
});

describe('parseTime', () => {
  it('reads the ways people type a time', () => {
    expect(parseTime('2:30 pm')).toBe('14:30');
    expect(parseTime('2.30p')).toBe('14:30');
    expect(parseTime('12am')).toBe('00:00');
    expect(parseTime('12 PM')).toBe('12:00');
    expect(parseTime('1430')).toBe('14:30');
    expect(parseTime('9')).toBe('09:00');
    expect(parseTime('noon')).toBe('12:00');
  });
  it('refuses what is not a time', () => {
    expect(parseTime('25:00')).toBeNull();
    expect(parseTime('13pm')).toBeNull();
    expect(parseTime('2:75')).toBeNull();
    expect(parseTime('soon')).toBeNull();
  });
  it('finds the 15-minute step at or before a time', () => {
    expect(TIME_STEPS[nearestStep('14:37')]).toBe('14:30');
    expect(TIME_STEPS[nearestStep('00:00')]).toBe('00:00');
  });
});

describe('kit date and time fields', () => {
  let host: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '';
    scene.reset();
    host = document.createElement('div');
    document.body.appendChild(host);
    createSurface(host, { id: 'test', owner: 'core', label: 'Test' });
  });
  const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  it('a date field is one input in the scene, named with its value, and picks a day by keyboard', () => {
    const changes: string[] = [];
    const f = createDateField(host, { id: 'test.due', label: 'Due date', value: '2026-10-15', onChange: (v) => changes.push(v) });
    expect(f.element.getAttribute('data-px-id')).toBe('test.due');
    expect(f.element.getAttribute('aria-haspopup')).toBe('dialog');
    expect(f.element.getAttribute('aria-label')).toMatch(/^Due date, /);
    expect(scene.find('test.due')[0].state?.()).toEqual({ kind: 'value', value: '2026-10-15' });

    f.element.click();
    expect(f.element.getAttribute('aria-expanded')).toBe('true');
    const grid = document.querySelector('.px-datepicker [role="grid"]')!;
    expect(document.activeElement?.getAttribute('aria-selected')).toBe('true');
    key(grid, 'ArrowRight');
    key(document.querySelector('.px-datepicker [role="grid"]')!, 'ArrowDown');
    key(document.querySelector('.px-datepicker [role="grid"]')!, 'Enter');
    expect(f.value).toBe('2026-10-23');
    expect(changes).toEqual(['2026-10-23']);
    expect(document.querySelector('.px-datepicker')).toBeNull();
    expect(document.activeElement).toBe(f.element);
  });

  it('Page Down moves a month, held to its last day', () => {
    const f = createDateField(host, { id: 'test.d', label: 'Date', value: '2026-01-31' });
    f.element.click();
    key(document.querySelector('.px-datepicker [role="grid"]')!, 'PageDown');
    key(document.querySelector('.px-datepicker [role="grid"]')!, 'Enter');
    expect(f.value).toBe('2026-02-28');
  });

  it('a date field takes a typed date: the month follows as it is typed, Enter picks it, a wrong one stays open and marked', () => {
    expect(parseTypedYmd(' 2027-4-2 ')).toEqual({ y: 2027, m: 3, d: 2 });
    expect(parseTypedYmd('2027-02-30')).toBeNull();
    const changes: string[] = [];
    const f = createDateField(host, { id: 'test.typed', label: 'First day', value: '2026-12-07', onChange: (v) => changes.push(v) });
    f.element.click();
    const input = document.querySelector<HTMLInputElement>('.px-datepicker__input')!;
    expect(input.getAttribute('aria-label')).toBe('Type first day');
    input.value = '2027-03-1';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.querySelector('.px-datepicker [role="grid"]')!.getAttribute('aria-label')).toBe('March 2027');
    input.value = 'soon';
    key(input, 'Enter');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.querySelector('.px-datepicker')).not.toBeNull();
    input.value = '2027-01-08';
    key(input, 'Enter');
    expect(f.value).toBe('2027-01-08');
    expect(changes).toEqual(['2027-01-08']);
    expect(document.querySelector('.px-datepicker')).toBeNull();
  });

  it('a digit typed over the open month begins a date in the field, so Enter takes what is typed and not the day under the keys', () => {
    const f = createDateField(host, { id: 'test.type-over', label: 'Exam date', value: '', prefill: '2027-05-03' });
    f.element.click();
    const day = document.activeElement as HTMLElement;
    expect(day.closest('.px-datepicker')).not.toBeNull();
    key(day, '2');
    const input = document.querySelector<HTMLInputElement>('.px-datepicker__input')!;
    expect([document.activeElement, input.value]).toEqual([input, '2']);
    input.value = '2027-04-27';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    key(input, 'Enter');
    expect(f.value).toBe('2027-04-27');
  });

  it('a date field is typed into as well as picked: a digit on the field opens it with the typed field holding it, and Enter takes the date', () => {
    const changes: string[] = [];
    const f = createDateField(host, { id: 'test.type-on', label: 'Exam date', value: '2026-12-07', onChange: (v) => changes.push(v) });
    f.element.focus();
    expect(key(f.element, '2')).toBe(false);
    const input = document.querySelector<HTMLInputElement>('.px-datepicker__input')!;
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('2');
    input.value = '2027-04-30';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    key(input, 'Enter');
    expect([f.value, changes, document.activeElement]).toEqual(['2027-04-30', ['2027-04-30'], f.element]);
    // A letter, or a digit with Ctrl, is not typing a date: nothing opens.
    key(f.element, 'a');
    f.element.dispatchEvent(new KeyboardEvent('keydown', { key: '3', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(document.querySelector('.px-datepicker')).toBeNull();
  });

  it('a date field can be empty: it shows its placeholder, its value is none, and the month opens on its prefill until a day is picked', () => {
    const changes: string[] = [];
    const f = createDateField(host, { id: 'test.empty', label: 'Exam date', value: '', placeholder: 'Choose the exam date', prefill: '2027-04-20', onChange: (v) => changes.push(v) });
    expect([f.value, f.element.textContent, f.element.getAttribute('aria-label')]).toEqual(['', 'Choose the exam date', 'Exam date, none chosen']);
    expect(f.element.classList.contains('px-pickfield--empty')).toBe(true);
    expect(scene.find('test.empty')[0].state?.()).toEqual({ kind: 'value', value: '' });
    f.element.click();
    expect(document.querySelector('.px-datepicker [role="grid"]')!.getAttribute('aria-label')).toBe('April 2027');
    // Nothing is chosen in the month it opens on, and closing it chooses nothing.
    expect(document.querySelectorAll('.px-datepicker [aria-selected="true"]').length).toBe(0);
    key(document.querySelector('.px-datepicker [role="grid"]')!, 'Enter');
    expect([f.value, changes]).toEqual(['2027-04-20', ['2027-04-20']]);
    expect(f.element.classList.contains('px-pickfield--empty')).toBe(false);
    f.value = '';
    expect([f.value, f.element.textContent]).toEqual(['', 'Choose the exam date']);
    // Without a placeholder it says so plainly.
    expect(createDateField(host, { id: 'test.empty2', label: 'Date', value: '' }).element.textContent).toBe('Choose a date');
  });

  it('Tab stays inside an open date picker (it is on the body, outside any dialog)', () => {
    const f = createDateField(host, { id: 'test.loop', label: 'Date', value: '2026-10-15' });
    f.element.click();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.querySelector('.px-datepicker [role="grid"]')!.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    key(document.querySelector('.px-datepicker [role="grid"]')!, 'Escape');
  });

  it('a time field takes a typed time, or the highlighted step, and can be disabled', () => {
    const f = createTimeField(host, { id: 'test.t', label: 'Due time', value: '09:00' });
    f.element.click();
    const input = document.querySelector<HTMLInputElement>('.px-timepicker__input')!;
    expect(document.activeElement).toBe(input);
    input.value = '2:45 pm';
    input.dispatchEvent(new Event('input'));
    key(input, 'Enter');
    expect(f.value).toBe('14:45');
    f.element.click();
    const input2 = document.querySelector<HTMLInputElement>('.px-timepicker__input')!;
    key(input2, 'ArrowDown');
    key(input2, 'Enter');
    expect(f.value).toBe('15:00');
    f.disabled = true;
    f.element.click();
    expect(document.querySelector('.px-timepicker')).toBeNull();
  });
});
