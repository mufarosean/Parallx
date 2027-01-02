// @vitest-environment jsdom
/** studyNewDay.test.ts: a page open over midnight (the computer asleep) is on the new day at the first look, and the first press on it is not lost. */
import { afterEach, expect, it, vi } from 'vitest';
import { loadStudy } from './fixtures/studyDoor';

afterEach(() => { vi.useRealTimers(); });

it('a press on the morning after reaches what it was on, then the page is of today', async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-04T22:00:00'));
  const S = loadStudy(['stAtEachNewDay']); let drawn = 0; let pressed = 0;
  const host = document.body.appendChild(document.createElement('div'));
  const draw = () => { drawn++; host.replaceChildren(); const b = host.appendChild(document.createElement('button')); b.addEventListener('click', () => { pressed++; }); };
  draw(); const h = S.stAtEachNewDay(draw);
  vi.setSystemTime(new Date('2027-01-05T08:00:00'));
  const b = host.querySelector('button')!;
  b.dispatchEvent(new Event('pointerdown', { bubbles: true })); expect(b.isConnected).toBe(true); b.click();
  expect([pressed, drawn]).toEqual([1, 1]);
  await vi.advanceTimersByTimeAsync(400);
  expect(drawn).toBe(2);
  vi.setSystemTime(new Date('2027-01-06T08:00:00')); window.dispatchEvent(new Event('focus'));
  expect(drawn).toBe(3);
  h.dispose(); vi.setSystemTime(new Date('2027-01-07T08:00:00')); window.dispatchEvent(new Event('focus'));
  expect(drawn).toBe(3);
});
