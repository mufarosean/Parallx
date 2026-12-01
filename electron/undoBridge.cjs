// undoBridge.cjs — database:undo: the companion's undo, over every database
// of the workspace.
//
// What a run changes in the workspace database and in every open extension
// database is noted while a capture is open, and can be taken back
// (undoLog.cjs). `op` is begin, end, count, undo, check, describe or prune.

'use strict';

const OPS = ['begin', 'end', 'count', 'undo', 'check', 'describe', 'prune', 'ensure'];

function setupUndoBridge(ipcMain, databaseManager, extensionDatabaseManager, normalizeDatabaseError) {
  ipcMain.handle('database:undo', async (_event, op, captureId, opts) => {
    try {
      if (!OPS.includes(op)) return { error: { code: 'INVALID_OP', message: `Unknown undo step: ${op}` } };
      const workspace = databaseManager.isOpen ? await databaseManager.undo(op, captureId, opts) : null;
      const extensions = await extensionDatabaseManager.undoAll(op, captureId, opts);
      return { error: null, workspace, extensions };
    } catch (err) {
      return { error: normalizeDatabaseError(err) };
    }
  });
}

module.exports = { setupUndoBridge };
