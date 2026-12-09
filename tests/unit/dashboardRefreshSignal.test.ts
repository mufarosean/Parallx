// A widget refresh you started tells the app so, with the command that does
// it again: that is what lets a daily habit of it be offered as a routine.

import { describe, it, expect, vi } from 'vitest';
import { signalUserRefresh } from '../../src/built-in/dashboard/dashboardCommandTarget';

describe('signalUserRefresh', () => {
  it('signals your refresh with the command that repeats it', () => {
    const executeCommand = vi.fn(async () => true);
    signalUserRefresh({ executeCommand }, 'w-1', 'AI News');
    expect(executeCommand).toHaveBeenCalledWith('parallx.autonomy.signal', expect.objectContaining({
      source: 'dashboard', actor: 'user', title: 'refresh AI News',
      repeat: { commandId: 'dashboard.refreshWidget', args: ['w-1'] },
    }));
  });

  it('never throws when nothing listens', () => {
    expect(() => signalUserRefresh(undefined, 'w-1', 'AI News')).not.toThrow();
    expect(() => signalUserRefresh({ executeCommand: () => Promise.reject(new Error('no bus')) }, 'w-1', 'x')).not.toThrow();
  });
});
