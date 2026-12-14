// @vitest-environment jsdom
// Choose Database… for a mini-app (miniAppData.ts): what Use Database makes
// and keeps when the choice is a new database.
import { describe, expect, it, afterEach } from 'vitest';
import { installKitCommands } from '../../src/ui/kit';
import { closeDialogCommand } from '../../src/commands/viewCommands';
import { openChooseDatabase, useChosenDatabase, type MiniAppBinding, type MiniAppDatabases } from '../../src/built-in/chat/rendering/miniAppData';

installKitCommands({ executeCommand: async (id: string) => (id === closeDialogCommand.id ? (closeDialogCommand.handler as () => unknown)() : undefined) });
afterEach(() => { (closeDialogCommand.handler as () => unknown)(); document.body.replaceChildren(); });

describe('Choose Database, New Database', () => {
  it('a declared column called Name is the row\'s own name: it is not made a second time, and is kept as not used', async () => {
    const made: unknown[] = [];
    const dbs = {
      list: async () => [],
      get: async () => null,
      create: async (options: { title: string; columns: { name: string; type: string }[] }) => {
        made.push(options);
        // As the door answers: a column named like the title column is refused.
        if (options.columns.some((c) => c.name.toLowerCase() === 'name')) throw new Error('Two columns are named "Name".');
        return { id: 'new', title: options.title, columns: [] };
      },
    } as unknown as MiniAppDatabases;
    let picked: MiniAppBinding | null = null;
    await openChooseDatabase(dbs, { title: 'Tracker', data: [{ name: 'name', type: 'text' }, { name: 'Status', type: 'select' }] }, null, (b) => { picked = b; });
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain('with these columns: Status.');
    await useChosenDatabase();
    expect(made).toEqual([{ title: 'Tracker', columns: [{ name: 'Status', type: 'select' }] }]);
    expect(picked).toEqual({ database: 'new', columns: { name: '', Status: 'Status' } });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
