// viewContainerPress.test.ts — a person's press of a view container's icon,
// told to whoever asked (src/services/viewContainerPress.ts), and the kind
// of planned work a tool's progress provider says it holds.
import { describe, it, expect } from 'vitest';
import { onDidPressViewContainer, reportViewContainerPressed } from '../../src/services/viewContainerPress';
// @ts-expect-error — JS module with no types
import { fcProgressProvider } from '../../ext/flashcards/progress.js';

describe('a view container\'s icon pressed', () => {
  it('is heard with the container\'s id, until the listener is disposed', () => {
    const heard: string[] = [];
    const sub = onDidPressViewContainer((id) => heard.push(id));
    reportViewContainerPressed('study-container');
    reportViewContainerPressed('other');
    sub.dispose();
    reportViewContainerPressed('study-container');
    expect(heard).toEqual(['study-container', 'other']);
  });
});

describe('the kinds of planned work a tool holds', () => {
  it('Flashcards holds cards', () => {
    expect(fcProgressProvider({ all: async () => [], onDidChange: () => ({ dispose() {} }) }).workKinds).toEqual(['cards']);
  });
});
