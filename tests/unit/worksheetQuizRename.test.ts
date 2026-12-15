// @vitest-environment jsdom
// Worksheets' Quizzes list: Rename… keeps its field while the data changes.
// Any change redraws the list (a quiz's own save of its place included); a
// redraw that came while the name was being typed took the field away, so
// the name typed went nowhere. The redraw now waits for the field.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  listeners: new Set<() => void>(),
  menus: [] as { label?: string; onSelect?: () => void }[][],
  renamed: [] as [string, string][],
  name: 'Mack (1994)',
}));

vi.mock('../../src/built-in/worksheet/worksheetData.js', () => ({
  onWorksheetDataChanged: (fn: () => void) => { h.listeners.add(fn); return { dispose: () => h.listeners.delete(fn) }; },
  listQuizSessions: async () => [{ id: 'q1', name: h.name, itemIds: [1, 2], position: 1, startedAt: 1, finishedAt: null }],
  listItems: async () => [],
  getSessionGrades: async () => new Map(),
  renameQuizSession: async (id: string, name: string) => { h.renamed.push([id, name]); h.name = name; for (const fn of h.listeners) fn(); },
  reopenQuizSession: async () => {},
  deleteQuizSession: async () => {},
}));
vi.mock('../../src/built-in/worksheet/actions.js', () => ({
  openBuilder: () => {}, openPastQuiz: async () => {}, startQuizWith: () => {},
  showMenu: (_a: HTMLElement, items: { label?: string; onSelect?: () => void }[]) => { h.menus.push(items); },
}));

import { createQuizzesPane } from '../../src/built-in/worksheet/panes/quizzesPane.js';

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };
const field = (root: HTMLElement) => root.querySelector<HTMLInputElement>('input[aria-label="Quiz name"]');

describe('Quizzes: Rename…', () => {
  beforeEach(() => { h.listeners.clear(); h.menus.length = 0; h.renamed.length = 0; h.name = 'Mack (1994)'; document.body.replaceChildren(); });

  it('keeps the field through a change to the data, and keeps the name typed', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const pane = createQuizzesPane(host);
    await settle();
    host.querySelector<HTMLButtonElement>('[title="More actions for Mack (1994)"]')!.click();
    h.menus.at(-1)!.find((i) => i.label === 'Rename…')!.onSelect!();
    const input = field(host)!;
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);

    for (const fn of h.listeners) fn(); // a change elsewhere, while the name is typed
    await settle();
    expect(field(host)).toBe(input);
    expect(input.isConnected).toBe(true);

    input.value = 'Chain Ladder Drill';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(h.renamed).toEqual([['q1', 'Chain Ladder Drill']]);
    expect(field(host)).toBeNull();
    expect(host.textContent).toContain('Chain Ladder Drill');
    pane.dispose();
  });

  it('draws the change it held once the field is let go unchanged', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const pane = createQuizzesPane(host);
    await settle();
    host.querySelector<HTMLButtonElement>('[title="More actions for Mack (1994)"]')!.click();
    h.menus.at(-1)!.find((i) => i.label === 'Rename…')!.onSelect!();
    const input = field(host)!;
    h.name = 'Renamed Elsewhere';
    for (const fn of h.listeners) fn();
    await settle();
    expect(host.textContent).not.toContain('Renamed Elsewhere');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(h.renamed).toEqual([]);
    expect(field(host)).toBeNull();
    expect(host.textContent).toContain('Renamed Elsewhere');
    pane.dispose();
  });
});
