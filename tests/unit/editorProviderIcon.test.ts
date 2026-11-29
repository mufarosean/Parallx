// editorProviderIcon.test.ts — a tab always has an icon (getting around,
// piece 11, generic): a tool's editor provider may name its type's icon,
// shown on a tab whose own icon the registry lacks (a Workspace Graph tab
// saved with the older 'codicon-graph', which no registry has).

import { describe, expect, it } from 'vitest';
import { ToolEditorInput } from '../../src/api/bridges/editorsBridge';
import { getIcon } from '../../src/ui/iconRegistry';

const plain = { createEditorPane: () => ({ dispose() {} }) };
const typed = { icon: 'globe', createEditorPane: () => ({ dispose() {} }) };

describe('a tool tab\'s icon falls back to its type\'s', () => {
  it('an unknown icon, no provider icon: none (as before)', () => {
    const input = new ToolEditorInput('graph', 'Graph', 'codicon-graph', undefined, plain, 't:graph:main', 't', 'main');
    expect(input.iconHtml).toBeUndefined();
  });

  it('an unknown icon: the provider\'s', () => {
    const input = new ToolEditorInput('graph', 'Graph', 'codicon-graph', undefined, typed, 't:graph:main', 't', 'main');
    expect(input.iconHtml).toBe(getIcon('globe'));
  });

  it('a known icon or a drawing of its own wins', () => {
    expect(new ToolEditorInput('graph', 'Graph', 'table', undefined, typed, 'a', 't').iconHtml).toBe(getIcon('table'));
    expect(new ToolEditorInput('graph', 'Graph', undefined, '<svg data-own/>', typed, 'b', 't').iconHtml).toBe('<svg data-own/>');
  });
});
