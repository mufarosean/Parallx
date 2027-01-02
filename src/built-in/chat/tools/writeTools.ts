// writeTools.ts — File write/edit/delete tool registrations

import type {
  IChatTool,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
  IChatToolInvocationCallContext,
} from '../../../services/chatTypes.js';
import type {
  IBuiltInToolFileSystem,
  IBuiltInToolFileWriter,
} from '../chatTypes.js';
import { markReadCut, markResourceSeen, resourceReadState, wasResourceSeen, fileResourceKey } from '../../../services/toolResourceRegistry.js';
import { INTENT_PARAM_NAME, INTENT_PARAM_SCHEMA } from '../../../services/toolIntent.js';
import { recordCheckpoint } from '../../../services/fileCheckpointService.js';
import { answering, flagArg, readRoom, textArg, wordsArg } from './toolArgs.js';
import { bigLoss, bulletList, filledLines, itemsGone, standInLine, standInRefusal } from './contentLoss.js';
import { describeChange } from './fileCallWords.js';

/**
 * Files whose bytes are not their text: Word, Excel, PDF, slides, e-books,
 * images, archives. Reading one gives its extracted text; writing text back
 * over it breaks the file (an edit corrupted a workbook this way). The write
 * tools refuse them and say what to do instead.
 */
const BINARY_DOCUMENT = /\.(pdf|docx?|xls[xmb]?|pptx?|epub|od[tsp]|numbers|pages|key|zip|png|jpe?g|gif|webp|bmp|tiff?|heic|mp[34]|m4a|wav|mov|sqlite|db)$/i;

/** The refusal for writing text into a binary document, or undefined when the path is a text file. */
export function binaryDocumentRefusal(path: string, verb: 'edit' | 'write', isDocument = BINARY_DOCUMENT.test(path)): IToolResult | undefined {
  if (!isDocument) return undefined;
  return {
    content: `"${path}" is not a text file (a document, workbook, image or archive): text ${verb === 'edit' ? 'edited into' : 'written over'} it would break it. `
      + 'Write what you have into a new text file instead (for example .md, or .csv for a table), and tell the user.',
    isError: true,
  };
}

/** Checkpoint the prior state; a failure never blocks the write. */
export function checkpointSafely(
  path: string,
  priorContent: string | null,
  tool: string,
  intent: unknown,
): string {
  try {
    const entry = recordCheckpoint({
      path,
      priorContent,
      tool,
      intent: typeof intent === 'string' && intent.trim() ? intent.trim() : undefined,
    });
    return ` (checkpoint #${entry.id}, /rewind restores)`;
  } catch {
    return ' (no checkpoint: the file is larger than the checkpoint cap)';
  }
}

/**
 * Workspace-relative path → absolute, with the separator the ROOT uses.
 * The root is the honest platform signal (a drive letter or backslashes
 * mean Windows); the old `globalThis.process ? '\\' : '/'` test detected
 * Node, not Windows.
 */
function absoluteWorkspacePath(workspaceRoot: string, relativePath: string): string {
  const joined = workspaceRoot.replace(/[\\/]$/, '') + '/' + relativePath.replace(/^[\\/]/, '');
  const windows = /^[A-Za-z]:/.test(workspaceRoot) || workspaceRoot.includes('\\');
  return windows ? joined.replace(/\//g, '\\') : joined;
}

/**
 * The ONE way a workspace file goes to the trash: fs_delete_file calls it,
 * and the checkpoint service is handed it (bound in registerBuiltInTools)
 * for /rewind of a created file.
 */
export function makeWorkspaceFileRemover(workspaceRoot: string | undefined) {
  return async (relativePath: string): Promise<{ error: { message: string } | null; deletedPermanently?: boolean }> => {
    const electron = (globalThis as Record<string, unknown>).parallxElectron as Record<string, unknown> | undefined;
    const fsBridge = electron?.fs as { delete?: (path: string, options?: { useTrash?: boolean }) => Promise<{ error: { code: string; message: string } | null; deletedPermanently?: boolean }> } | undefined;
    if (!fsBridge?.delete) {
      return { error: { message: 'no file system bridge available' } };
    }
    const absPath = workspaceRoot ? absoluteWorkspacePath(workspaceRoot, relativePath) : relativePath;
    const result = await fsBridge.delete(absPath, { useTrash: 'auto' as unknown as boolean });
    return { error: result.error ? { message: result.error.message } : null, deletedPermanently: result.deletedPermanently };
  };
}

// ── Tool helpers ──

function requireFs(fs: IBuiltInToolFileSystem | undefined): asserts fs is IBuiltInToolFileSystem {
  if (!fs) {
    throw new Error('File system is not available; no workspace folder is open');
  }
}

function requireWriter(writer: IBuiltInToolFileWriter | undefined): asserts writer is IBuiltInToolFileWriter {
  if (!writer) {
    throw new Error('File writer is not available; no workspace folder is open');
  }
}

/**
 * Sanitize a relative path: normalize separators, reject path traversal,
 * and validate against .parallxignore.
 */
export function sanitizeRelativePath(relPath: string, writer: IBuiltInToolFileWriter): string {
  // Normalize
  let clean = relPath.replace(/\\/g, '/');
  if (clean === '.' || clean === './' || clean === '') {
    clean = '.';
  } else if (clean.startsWith('./')) {
    clean = clean.slice(2);
  } else if (clean.startsWith('/')) {
    clean = clean.slice(1) || '.';
  }

  // Reject absolute paths
  if (clean.startsWith('/') || /^[a-zA-Z]:/.test(clean)) {
    throw new Error(`Absolute paths are not allowed: "${relPath}"`);
  }

  // Reject path traversal
  if (clean.includes('..')) {
    throw new Error(`Path traversal ("..") is not allowed: "${relPath}"`);
  }

  // Check .parallxignore rules
  if (!writer.isPathAllowed(clean)) {
    throw new Error(`Path "${clean}" is blocked by .parallxignore rules`);
  }

  return clean;
}

// ── Tool definitions ──

/** A path that names a file: the workspace folder itself is not one. */
function filePathArg(args: Record<string, unknown>, writer: IBuiltInToolFileWriter): string {
  const clean = sanitizeRelativePath(wordsArg(args, 'path') ?? '', writer).replace(/\/+$/, '');
  if (clean === '.' || clean === '') throw new Error('`path` must name a file; the workspace folder itself was given.');
  return clean;
}

/** Whether a path is a folder, as its parent lists it. */
async function isFolder(fs: IBuiltInToolFileSystem, path: string): Promise<boolean> {
  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1).toLowerCase();
  try {
    return (await fs.readdir(slash < 0 ? '.' : path.slice(0, slash))).some((e) => e.type === 'directory' && e.name.toLowerCase() === name);
  } catch { return false; }
}

/** After a write: remember what the file holds now (read back, since an open editor may settle its line ends). */
async function markWritten(fs: IBuiltInToolFileSystem | undefined, sessionId: string | undefined, path: string, written: string): Promise<void> {
  if (!sessionId) return;
  let content = written;
  try { content = (await fs?.readFileContent(path))?.content ?? written; } catch { /* what was written stands */ }
  markResourceSeen(sessionId, fileResourceKey(path), { content });
}

/** After an anchored edit: what the model knew of the file stands (all or a part), with the edit in it. */
async function markEdited(fs: IBuiltInToolFileSystem | undefined, sessionId: string | undefined, path: string, before: string, after: string): Promise<void> {
  if (!sessionId) return;
  const known = resourceReadState(sessionId, fileResourceKey(path), before);
  await markWritten(fs, sessionId, path, after);
  if (!known?.whole || known.changed) markReadCut(sessionId, fileResourceKey(path));
}

export function createWriteFileTool(
  fs: IBuiltInToolFileSystem | undefined,
  writer: IBuiltInToolFileWriter | undefined,
): IChatTool {
  return {
    name: 'fs_write_file',
    alwaysLoad: true,
    displaySummary: 'Create or overwrite a workspace file on disk (approval).',
    description: 'Create a workspace FILE on disk, or replace ALL of an existing one with `content`. To change part of a file use `fs_edit_file`: anything you leave out of `content` is gone. Path is relative to workspace root, forward slashes, no `./` or `..`. For canvas pages (the canvas page DB) use `canvas_create_page` or `canvas_edit_page` instead.',
    parameters: {
      type: 'object',
      required: ['path', 'content'],
      properties: {
        path: { type: 'string', description: 'Relative path.' },
        content: { type: 'string', description: 'The whole file, as text (JSON too), never only the part you changed.' },
        allow_shrink: { type: 'boolean', description: 'true when the file is meant to lose much of what it holds. Without it such a write is refused with what would go.' },
        [INTENT_PARAM_NAME]: INTENT_PARAM_SCHEMA,
      },
    },
    describeCall: describeChange('file-text', 'Wrote'),
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'file-system',
    handler: answering(async (args, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> => {
      requireWriter(writer);
      if (!wordsArg(args, 'path')) return { content: 'path is required', isError: true };
      const content = textArg(args, 'content');
      if (content === undefined) {
        return { content: 'content is required: the whole text of the file. Nothing was written. To empty a file, send "" with allow_shrink: true.', isError: true };
      }
      const allowShrink = flagArg(args, 'allow_shrink') === true;

      try {
        const cleanPath = filePathArg(args, writer);
        const binary = binaryDocumentRefusal(cleanPath, 'write');
        if (binary) return binary;

        // Does the file exist? null = unknown (the check itself failed);
        // unknown is never treated as "absent".
        let existed: boolean | null = null;
        if (fs) {
          try { existed = await fs.exists(cleanPath); } catch { existed = null; }
        }
        if (existed && fs && await isFolder(fs, cleanPath)) return { content: `"${cleanPath}" is a folder, not a file. Nothing was written.`, isError: true };

        const sessionId = invocation?.sessionId;
        const key = fileResourceKey(cleanPath);
        // Replacing a file the session has never read destroys content the
        // model has not seen. Creating a new file is always allowed.
        if (existed !== false && sessionId && !wasResourceSeen(sessionId, key)) {
          return {
            content: `"${cleanPath}" already exists and you have not read it this session. `
              + `Read it first with fs_read_file — overwriting unseen content is not allowed. `
              + `(If you intend a partial change, use fs_edit_file after reading.)`,
            isError: true,
          };
        }

        // What the file holds before it is gone. Absent → checkpoint null, so
        // /rewind removes the created file; readable → its text; there but
        // unreadable, or existence unknown → NO checkpoint (a null one would
        // make /rewind delete a real file and call it restored).
        let priorContent: string | null = null;
        let priorKnown = existed === false;
        if (existed === true && fs) {
          try {
            const prior = await fs.readFileContent(cleanPath);
            // Read through a document reader (the core's, or a running tool's for its own file type):
            // what was read is not what the file holds, so text written over it would break it.
            if (prior.type === 'rich-document') return binaryDocumentRefusal(cleanPath, 'write', true)!;
            priorContent = prior.content;
            priorKnown = true;
          } catch {
            priorKnown = false;
          }
        }

        const before = priorContent === null ? [] : filledLines(priorContent);
        const after = filledLines(content);
        const standIn = standInLine(priorContent ?? '', content);
        if (standIn) return { content: standInRefusal(standIn), isError: true };
        if (priorContent !== null && sessionId) {
          const read = resourceReadState(sessionId, key, priorContent);
          const lines = priorContent.split('\n').length;
          if (read?.changed) {
            return { content: `Nothing was written. "${cleanPath}" has changed since you read it. Read it again with fs_read_file, then send it with your change in it, or use fs_edit_file.`, isError: true };
          }
          const longerThanARead = priorContent.length > readRoom(invocation);
          if (read && !read.whole && !(allowShrink && longerThanARead)) {
            const onward = longerThanARead
              ? 'It is longer than one read. If the user wants the whole file made anew, send it again with allow_shrink: true.'
              : 'Or read the whole file first.';
            return { content: `Nothing was written. You have read only part of "${cleanPath}" (it has ${lines} lines), and this would replace all of it. Use fs_edit_file to change the part you read. ${onward}`, isError: true };
          }
          const gone = allowShrink ? null : bigLoss(before, after);
          if (gone) {
            return {
              content: `Nothing was written. "${cleanPath}" has ${before.length} lines with text and your content has ${after.length}. These would be lost:\n${bulletList(gone)}\n`
                + 'To change part of the file use fs_edit_file. If the user wants all of this gone, send it again with allow_shrink: true.',
              isError: true,
            };
          }
        }
        if (priorContent === content) return { content: `"${cleanPath}" already holds exactly this. Nothing was changed.` };

        const checkpointNote = priorKnown
          ? checkpointSafely(cleanPath, priorContent, 'fs_write_file', args[INTENT_PARAM_NAME])
          : ' (no checkpoint: the previous content could not be read)';

        await writer.writeFile(cleanPath, content);
        await markWritten(fs, sessionId, cleanPath, content);

        const size = `${content.split('\n').length} lines, ${content.length} chars`;
        if (priorContent === null) return { content: `${existed === false ? 'Created' : 'Overwrote'} "${cleanPath}" (${size})${checkpointNote}` };
        const gone = itemsGone(before, after);
        return {
          content: `Overwrote "${cleanPath}" (${size}; it had ${priorContent.split('\n').length} lines, ${priorContent.length} chars)${checkpointNote}. `
            + `Lines added or rewritten: ${itemsGone(after, before).length}.`
            + (gone.length ? ` Lines no longer there: ${gone.length}:\n${bulletList(gone, 8)}` : ' No line was removed.'),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: `Failed to write file: ${msg}`, isError: true };
      }
    }),
  };
}

export function createEditFileTool(
  fs: IBuiltInToolFileSystem | undefined,
  writer: IBuiltInToolFileWriter | undefined,
): IChatTool {
  return {
    name: 'fs_edit_file',
    alwaysLoad: true,
    displaySummary: 'Edit a workspace file on disk (approval).',
    description: 'Edit a workspace FILE on disk by exact find-and-replace. old_content must match exactly (whitespace-sensitive). For canvas pages use `canvas_edit_block` or `canvas_edit_page` instead.',
    parameters: {
      type: 'object',
      required: ['path', 'old_content', 'new_content'],
      properties: {
        path: { type: 'string', description: 'Relative path.' },
        old_content: { type: 'string', description: 'Exact text to replace.' },
        new_content: { type: 'string', description: 'Replacement text. "" deletes old_content.' },
        [INTENT_PARAM_NAME]: INTENT_PARAM_SCHEMA,
      },
    },
    describeCall: describeChange('pencil', 'Changed'),
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'file-system',
    handler: answering(async (args, _token: ICancellationToken, invocation?: IChatToolInvocationCallContext): Promise<IToolResult> => {
      requireFs(fs);
      requireWriter(writer);

      if (!wordsArg(args, 'path')) {
        return { content: 'path is required', isError: true };
      }
      let oldContent = textArg(args, 'old_content') ?? '';
      const sent = textArg(args, 'new_content');
      if (sent === undefined) {
        return { content: 'new_content is required: the text that takes old_content\'s place. Nothing was changed. To delete old_content, send new_content as "".', isError: true };
      }
      let newContent = sent;
      if (!oldContent) {
        return { content: 'old_content is required — provide the exact text to replace', isError: true };
      }

      try {
        const cleanPath = filePathArg(args, writer);
        const binary = binaryDocumentRefusal(cleanPath, 'edit');
        if (binary) return binary;

        // Read before edit. An anchor recalled from a stale
        // context can still match text whose surroundings changed; editing a
        // file the session has never read is how those edits land wrong.
        if (invocation?.sessionId && !wasResourceSeen(invocation.sessionId, fileResourceKey(cleanPath))) {
          return {
            content: `You have not read "${cleanPath}" this session. `
              + `Read it first with fs_read_file, then retry the edit with an anchor from the CURRENT content.`,
            isError: true,
          };
        }

        const currentResult = await fs!.readFileContent(cleanPath);
        // Its text was extracted from a document format (any extension): writing it back would break the file.
        if (currentResult.type === 'rich-document') return binaryDocumentRefusal(cleanPath, 'edit', true)!;
        const currentContent = currentResult.content;

        // A read shows lines without their Windows line ends; the file keeps them.
        if (oldContent.includes('\n') && !oldContent.includes('\r') && !currentContent.includes(oldContent) && currentContent.includes('\r\n')) {
          oldContent = oldContent.replace(/\n/g, '\r\n');
          newContent = newContent.replace(/\r?\n/g, '\r\n');
        }
        if (oldContent === newContent) return { content: 'old_content and new_content are the same, so nothing was changed.', isError: true };
        const standIn = standInLine(currentContent, newContent);
        if (standIn) return { content: standInRefusal(standIn), isError: true };

        // Find the old content
        const idx = currentContent.indexOf(oldContent);
        if (idx === -1) {
          return {
            content: `Could not find the specified old_content in "${cleanPath}". ` +
              `Make sure it matches exactly (including whitespace and indentation). ` +
              `Use fs_read_file to see the current content.`,
            isError: true,
          };
        }

        // Check for multiple matches (ambiguous replace)
        const secondIdx = currentContent.indexOf(oldContent, idx + 1);
        if (secondIdx !== -1) {
          return {
            content: `The old_content matches multiple locations in "${cleanPath}" (at positions ${idx} and ${secondIdx}). ` +
              `Include more surrounding context to make the match unique.`,
            isError: true,
          };
        }

        // Apply the edit — checkpointing the pre-edit state first.
        const checkpointNote = checkpointSafely(cleanPath, currentContent, 'fs_edit_file', args[INTENT_PARAM_NAME]);
        const newFile = currentContent.slice(0, idx) + newContent + currentContent.slice(idx + oldContent.length);

        await writer.writeFile(cleanPath, newFile);

        await markEdited(fs, invocation?.sessionId, cleanPath, currentContent, newFile);

        // Report stats + a verification snippet: the edited region with two
        // lines of surrounding context from the NEW file, so the model can
        // confirm the edit landed where it intended without a follow-up read.
        const oldLines = oldContent.split('\n').length;
        const newLines = newContent.split('\n').length;
        const beforeLineCount = newFile.slice(0, idx).split('\n').length; // 1-indexed line of edit start
        const fileLines = newFile.split('\n');
        const snippetStart = Math.max(0, beforeLineCount - 1 - 2);
        const snippetEnd = Math.min(fileLines.length, beforeLineCount - 1 + newLines + 2);
        const snippet = fileLines.slice(snippetStart, snippetEnd)
          .map((l, i) => `${snippetStart + i + 1}| ${l}`)
          .join('\n');
        const gone = itemsGone(filledLines(oldContent), filledLines(newContent));
        const what = newContent === '' ? `deleted ${oldLines} line(s) of text` : `replaced ${oldLines} line(s) with ${newLines} line(s)`;
        return {
          content: `Edited "${cleanPath}": ${what}; the rest is as it was (${fileLines.length} lines now)${checkpointNote}.`
            + (gone.length ? `\n\nNo longer there as it was:\n${bulletList(gone)}` : '')
            + `\n\nResult (lines ${snippetStart + 1}-${snippetEnd}):\n\`\`\`\n${snippet}\n\`\`\``,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: `Failed to edit file: ${msg}`, isError: true };
      }
    }),
  };
}

// ── Delete file tool ──

export function createDeleteFileTool(
  fs: IBuiltInToolFileSystem | undefined,
  writer: IBuiltInToolFileWriter | undefined,
  workspaceRoot?: string,
): IChatTool {
  return {
    name: 'fs_delete_file',
    displaySummary: 'Delete a workspace file on disk (approval).',
    description: 'Delete ONE workspace FILE on disk (moves to trash when possible). Folders are refused: name each file. For canvas pages, deletion isn\'t exposed through chat tools — direct the user to delete from the canvas sidebar.',
    parameters: {
      type: 'object',
      required: ['path'],
      properties: {
        path: { type: 'string', description: 'Relative path.' },
        [INTENT_PARAM_NAME]: INTENT_PARAM_SCHEMA,
      },
    },
    describeCall: describeChange('trash-2', 'Deleted'),
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'file-system',
    handler: answering(async (args): Promise<IToolResult> => {
      requireFs(fs);
      requireWriter(writer);
      if (!wordsArg(args, 'path')) return { content: 'path is required', isError: true };

      try {
        const cleanPath = filePathArg(args, writer);

        // Verify file exists
        const exists = await fs!.exists(cleanPath);
        if (!exists) {
          return { content: `File "${cleanPath}" does not exist.`, isError: true };
        }
        if (await isFolder(fs, cleanPath)) {
          return { content: `"${cleanPath}" is a folder. Nothing was deleted: this deletes one file at a time. List it with fs_list_files and name the files, or ask the user to delete the folder in the Explorer.`, isError: true };
        }

        // Checkpoint the content when readable (trash remains the
        // deeper net for deletes).
        let deleteCheckpointNote = '';
        try {
          const prior = await fs!.readFileContent(cleanPath);
          // A document's extracted text is not its content: a checkpoint of it would restore a broken file.
          if (prior.type !== 'rich-document') deleteCheckpointNote = checkpointSafely(cleanPath, prior.content, 'fs_delete_file', args[INTENT_PARAM_NAME]);
        } catch { /* binary/unreadable — trash covers it */ }

        // Delete to trash through the one shared remover.
        const result = await makeWorkspaceFileRemover(workspaceRoot)(cleanPath);
        if (result.error) {
          return { content: `Failed to delete "${cleanPath}": ${result.error.message}`, isError: true };
        }
        const where = result.deletedPermanently === true
          ? `permanently: it is not in the trash${deleteCheckpointNote ? '' : ', and it cannot be brought back'}`
          : 'moved to trash';
        return { content: `Deleted the file "${cleanPath}" (${where})${deleteCheckpointNote}` };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: `Failed to delete file: ${msg}`, isError: true };
      }
    }),
  };
}
