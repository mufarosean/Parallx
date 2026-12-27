// viewContainerPress.test.ts — a person's press of a view container's icon,
// told to whoever asked (src/services/viewContainerPress.ts), and the kinds
// of planned work the two tools' progress providers say they hold.
import { describe, it, expect } from 'vitest';
import { onDidPressViewContainer, reportViewContainerPressed } from '../../src/services/viewContainerPress';
import { worksheetProgressProvider } from '../../src/built-in/worksheet/progressProvider';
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
  it('Worksheets holds problems and quizzes, Flashcards holds cards', () => {
    const ws = worksheetProgressProvider({ listItems: async () => [], onDidChange: () => ({ dispose() {} }), openQuiz() {} });
    expect(ws.workKinds).toEqual(['problems', 'quiz', 'exam']);
    expect(fcProgressProvider({ all: async () => [], onDidChange: () => ({ dispose() {} }) }).workKinds).toEqual(['cards']);
  });
});
