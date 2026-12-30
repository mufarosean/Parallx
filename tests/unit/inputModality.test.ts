// @vitest-environment jsdom
// The focus ring is for moving through the app by keyboard, not for moving the caret in a text.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { installInputModality } from '../../src/ui/inputModality';

afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });
const press = (target: Element, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
const now = () => document.documentElement.dataset.inputModality;

describe('installInputModality', () => {
  it('keys that move the caret in a page are not moving through the app; leaving the page by keyboard is', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div contenteditable="true" tabindex="0"><p>Text</p></div><button>B</button>';
    const page = document.querySelector('div')!, button = document.querySelector('button')!;
    const d = installInputModality(); page.focus();
    document.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'mouse' }));
    for (const k of ['ArrowDown', 'Home', 'Tab', 'Escape']) press(page.firstElementChild!, k);
    vi.runAllTimers(); expect(now()).toBe('pointer');
    press(page, 'Tab'); button.focus(); vi.runAllTimers(); expect(now()).toBe('keyboard');
    d.dispose(); expect(now()).toBeUndefined();
  });
  it('outside a text every moving key counts at once; typing and shortcuts do not', () => {
    document.body.innerHTML = '<button>B</button>'; const b = document.querySelector('button')!;
    const d = installInputModality(); press(b, 'a'); expect(now()).toBeUndefined();
    press(b, 'ArrowDown'); expect(now()).toBe('keyboard'); d.dispose();
  });
});
