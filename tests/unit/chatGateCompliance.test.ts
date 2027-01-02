/**
 * chatGateCompliance.test.ts — Structural gate compliance test for the chat built-in
 *
 * Reads every chat child file's source and asserts that its relative
 * imports only come from designated allowed sources.  This test is the
 * automated guardrail for chat's folder-scoped architecture.
 *
 * If this test fails, someone added a cross-folder import that violates
 * the gate rules.  Fix it by moving the symbol to chatTypes.ts or
 * adjusting the import to go through an allowed path.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { resolve, relative } from 'path';

// ── Chat root ───────────────────────────────────────────────────────────────

const CHAT_DIR = resolve(__dirname, '../../src/built-in/chat');

// ── Exempt files (can import anything — orchestrators / non-TS) ─────────────

const EXEMPT_FILES = new Set([
  'main.ts',                        // Top-level activation orchestrator
  'manifest.ts',                    // The tool's manifest: declarative data
  'parallx-manifest.json',          // Tool manifest
  'defaults/SOUL.md',               // Default prompt file
  'defaults/TOOLS.md',              // Default prompt file
  'input/chatInput.css',            // Stylesheet
  'input/chatInputActions.css',            // Stylesheet
  'widgets/chatWidget.css',         // Stylesheet
  'widgets/chatView.css',           // Stylesheet
  'widgets/chatTokenStatusBar.css', // Stylesheet
  'rendering/chatCitationMarks.css', // Stylesheet
  'rendering/chatMessageMeta.css',   // Stylesheet
  'rendering/chatCitationPeek.css',  // Stylesheet
  'rendering/extensionReview.css',   // Stylesheet
  'rendering/appConnections.css',    // Stylesheet
  'skills/build-mini-app.md',        // Skill text, imported ?raw
  'skills/build-extension.md',       // Skill text, imported ?raw
  'rendering/starter-view-app.md',   // What a new Mini-App view runs, imported ?raw
  'skills/builtInSkillManifests.ts',      // Built-in skill manifest registry (M41)
  'skills/defaultSkillContents.ts',       // Default skill file contents for /init (M45)
  'chatProgrammaticAccess.ts',            // M48 selection→AI bridge (thin ChatWidget wrapper)
]);

// ── Per-file import rules ───────────────────────────────────────────────────
//
// For each non-exempt .ts file, list the intra-chat path prefixes that are
// allowed in its relative imports.  The test only checks relative imports
// that resolve within the chat directory.  External and platform imports
// are always permitted.
//
// `chatTypes` is always allowed (it is the type hub) and does not need to
// be listed here.  Every other intra-chat import target must be listed
// explicitly for the importing file.

const FOLDER_RULES: Record<string, string[]> = {

  // ── Root leaves ─────────────────────────────────────────────────────────
  // chatTypes.ts and chatIcons.ts have their own purity tests below.

  // ── config/ — imports only chatTypes ────────────────────────────────────


  // ── data/ — data service hub ────────────────────────────────────────────
  'data/chatDataService.ts': ['providers/', 'widgets/', 'config/', 'tools/', 'utilities/'],

  // ── input/ — chat input components ──────────────────────────────────────
  'input/chatContextAttachments.ts': ['chatIcons'],
  'input/chatContextPills.ts':       ['chatIcons'],
  'input/chatInputActions.ts':       [],
  'input/chatInputPart.ts':          ['chatIcons', 'input/'],
  'input/chatMentionAutocomplete.ts': ['chatIcons'],
  'input/chatRequestParser.ts':      [],

  // ── pickers/ — model/mode/tool pickers ──────────────────────────────────
  'pickers/chatModelPicker.ts': ['chatIcons'],
  'pickers/chatModePicker.ts':  ['chatIcons'],
  'pickers/chatContextWindowPicker.ts': ['chatIcons'],
  // ── rendering/ — message rendering ──────────────────────────────────────
  'rendering/chatApproval.ts':      [],  // the one approval node (live prompt + transcript)
  'rendering/chatCodeActions.ts':   [],
  'rendering/chatContentParts.ts':  ['chatIcons', 'rendering/'],
  'rendering/chatCitationMarks.ts': [],  // citation looks + parallx:// link checks
  'archivedRunViewer.ts':           ['rendering/'],  // M91 — read-only archived-run transcript viewer
  'rendering/chatDiffViewer.ts':    [],
  'rendering/chatListRenderer.ts':  ['chatIcons', 'rendering/'],
  'rendering/chatMessageMeta.ts':   [],  // the time under a message; an answer's line of time and speed
  'rendering/chatCitationPeek.ts':  [],  // a citation's card: the piece of the page it rests on
  'rendering/chatMindMap.ts':       [],  // M102 — pure parse/layout/render, imports nothing
  'rendering/chatTaskCards.ts':     [],
  'rendering/answerFormBlocks.ts':  ['rendering/', 'skills/'],  // chat's page blocks + step command for ui/answerForms
  'rendering/miniAppData.ts':      [],  // the one database a mini-app on a page is given, and Choose Database…
  'rendering/miniAppMedia.ts':     [],  // the one folder of his files a mini-app on a page is given, and Choose Folder…
  'rendering/miniAppPython.ts':    [],  // a mini-app's own Python, run on his machine once he allows it (Allow Python…)
  'rendering/miniAppEditTools.ts': ['rendering/', 'tools/toolArgs', 'tools/contentLoss'],  // the AI changes a mini-app where it is on a page (mini_app_list, _read, _update)
  'rendering/miniAppView.ts':      ['rendering/'],  // a mini-app as a view of a database
  'rendering/miniAppLibrary.ts':   ['rendering/'],  // one mini-app on many pages: the Mini-Apps database, Save To Library / Use Library App… / Use Own Copy
  'rendering/miniApps.ts':          [],  // a mini-app's tab, dashboard widget, Open In Tab / Pin To Dashboard
  'rendering/extensionReview.ts':   [],
  'rendering/appConnections.ts':    [],  // the person's permission for apps using their tools  // extension_propose + the review tab: Install only on the person's press

  // ── tools/ — built-in tool implementations ──────────────────────────────
  'tools/builtInTools.ts':  ['tools/'],
  'tools/toolArgs.ts':      [],                // reads a tool's arguments; what it cannot read is an error
  'tools/contentLoss.ts':   [],                // what a rewrite would lose, before it is written
  'tools/notebookCells.ts': ['tools/toolArgs', 'tools/contentLoss'],
  'tools/fileTools.ts':     ['tools/'],         // sourceReading: live text as labelled blocks
  'tools/sourceReading.ts': [],
  'tools/memoryCheckpoints.ts': [],   // memory_write leaves /rewind checkpoints
  'tools/skillDraftTool.ts': ['tools/toolArgs', 'tools/writeTools'],  // the AI drafts a skill into .parallx/skills/_drafts for review
  'tools/memoryTools.ts':   ['tools/toolArgs', 'tools/contentLoss'],
  'tools/mindTools.ts':     ['tools/toolArgs'],                // living-system — mind_remember (the agent curates its own MIND)
  'tools/pageTools.ts':     ['tools/'],
  'tools/planTools.ts':     ['tools/toolArgs'],                // M85 — plan_update (the planning organ)
  'tools/terminalTools.ts': ['tools/toolArgs'],
  'tools/transcriptTools.ts': ['tools/toolArgs'],
  'tools/writeTools.ts':    ['tools/toolArgs', 'tools/contentLoss', 'tools/fileCallWords'],
  'tools/fileCallWords.ts': [],                 // what a file tool's call did, in words: pure functions
  'tools/surfaceTools.ts':  ['tools/toolArgs'],                // M58 W6 — surface_send / surface_list
  'tools/cronTools.ts':     ['tools/toolArgs'],                // M58 W4 — 8 cron_* scheduler actions
  'tools/subagentTools.ts': ['tools/toolArgs'],                // M58 W5 — sessions_spawn
  'tools/autonomyLogTool.ts': ['tools/toolArgs'],              // M58-real post-ship UX reshape — autonomy_log
  'tools/activityLogTool.ts': ['tools/toolArgs'],              // activity journal — the read-only activity_log tool
  'tools/heartbeatWatchTool.ts': ['tools/toolArgs', 'tools/writeTools'],           // M87 S2 — heartbeat_watch (standing watches in HEARTBEAT.md)
  'tools/workflowTools.ts': ['tools/toolArgs'],                // workflows S2 — workflow_suggest (a disabled draft for the Workflows panel)
  'tools/blockApi.ts':      [],                // M60 Phase δ — pure helpers for property query + block walking
  'tools/blockTools.ts':    ['tools/'],        // M60 Phase δ — query_pages_by_property + read/edit/insert/link block
  'tools/parallxLinkTool.ts': [],              // M66 §4a — link_create URI minter
  'tools/notebookTools.ts': ['tools/'],        // notebook_create/read/edit_cell/run — reuses writeTools' path sanitiser
  'tools/appCommandTools.ts': [],              // M70 — app__find_commands + app__run_command
  'tools/appDescribeTool.ts': ['tools/toolArgs'],              // Phase C — app__describe (the introspection join, read-only)
  'tools/pythonTools.ts':   ['tools/toolArgs'],                // M94 — python_run_script / install / list packages
  'surfaces/chatSurface.ts': [],                // M58 W6 — ChatSurfacePlugin (trace logger)

  // ── widgets/ — chat widget components ───────────────────────────────────
  'widgets/autonomyActivityWidget.ts': [],  // M86 — dashboard widget contribution (contract types from api/bridges, outside chat)
  'widgets/chatSessionSidebar.ts': ['chatIcons'],
  'widgets/chatTokenStatusBar.ts': ['chatIcons'],
  'widgets/chatEngineChip.ts':     ['widgets/'],  // model + context + usage in one chip
  'widgets/chatView.ts':          ['providers/', 'widgets/'],
  'widgets/chatWidget.ts':        ['chatIcons', 'input/', 'rendering/', 'pickers/', 'providers/', 'widgets/'],
  'widgets/chatEmptyStateKeys.ts': ['pickers/'],  // the empty state's strip reads the mode picker's metadata

  // ── providers/ — LLM providers ──────────────────────────────────────────
  'providers/ollamaProvider.ts': ['providers/'],  // ollamaContextFit: the size that fits, from Ollama's numbers
  'providers/ollamaContextFit.ts': [],
  'providers/ollamaContextSizes.ts': [],
  'providers/anthropicProvider.ts': [],
  'providers/openaiCompatibleProvider.ts': [],
  'providers/openaiCompatibleRegistration.ts': ['providers/'],  // settings + live registration

  // ── utilities/ — mention resolution, shared helpers ──────────────────
  'utilities/followAnswers.ts':     [],
  'utilities/backgroundPromptRunner.ts': [],  // M86 C4 — headless prompt turns (imports openclaw/services, outside chat)
  'utilities/engineBrokerPresence.ts': [],
  'utilities/memoryCommands.ts': [],
  'utilities/skillDraftCommands.ts': [],  // review of the AI's skill drafts (imports services, outside chat)  // the agent's lessons, readable and correctable (imports services, outside chat)  // tells the engine broker you are here (imports services, outside chat)
  'utilities/chatAgentTaskWidgetAdapter.ts': [],
  'utilities/chatBridgeParticipantRuntime.ts': ['utilities/'],
  'utilities/chatGroundedResponseHelpers.ts': ['utilities/'],
  'utilities/chatMentionResolver.ts': [],
  'utilities/chatContextDefault.ts': [],
  'utilities/graphicsCard.ts': [],
  'utilities/chatParticipantInterpretation.ts': ['utilities/'],
  'utilities/chatParticipantRuntimeTrace.ts': [],
  'utilities/chatPermissionMode.ts':         [],  // the permission mode: the skills' gate and the per-workspace preference
  'utilities/chatRuntimePromptMessages.ts': [],
  'utilities/chatScopeResolver.ts':          [],
  'utilities/chatTokenBarAdapter.ts':        ['widgets/'],
  'utilities/chatTurnRouter.ts':             ['utilities/'],
  'utilities/chatTurnSemantics.ts':          [],
  'utilities/chatViewerOpeners.ts':          [],
  'utilities/chatWidgetAttachmentAdapter.ts': [],
  'utilities/chatWidgetPickerAdapter.ts':    [],
  'utilities/chatWidgetRequestAdapter.ts':   [],
  'utilities/chatWidgetSessionAdapter.ts':   [],
  'utilities/chatWorkspaceDigest.ts':        [],
};

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Extract all relative import paths from a TypeScript source string.
 * Matches both static and dynamic imports:
 *   - Static:  `from './foo.js'`, `from '../bar/baz.js'`
 *   - Dynamic: `import('./foo.js')`, `import('../bar/baz.js')`
 * Excludes JSDoc `@see {@link import(...)}` references (not executable).
 * Returns the raw path strings (e.g. `'./chatTypes.js'`).
 */
function extractRelativeImports(source: string): string[] {
  const matches: string[] = [];

  // Static: from '...' and from "..." where path starts with .
  const staticRegex = /from\s+['"](\.\.?\/.+?)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = staticRegex.exec(source)) !== null) {
    matches.push(m[1]);
  }

  // Dynamic: import('...') and import("...") where path starts with .
  // Negative lookbehind excludes @link references inside JSDoc comments.
  const dynamicRegex = /(?<!@link\s)(?<!\{@link\s)import\(\s*['"](\.\.?\/.+?)['"]\s*\)/g;
  while ((m = dynamicRegex.exec(source)) !== null) {
    matches.push(m[1]);
  }

  return matches;
}

/**
 * Check whether a relative import path resolves to something inside
 * the chat directory.  Returns the chat-relative posix path if so,
 * or null if it resolves outside chat (platform, ui, services, etc.).
 */
function resolveToChatRelative(
  childFile: string,
  importPath: string,
): string | null {
  const childDir = resolve(CHAT_DIR, childFile, '..');
  // Strip .js extension and resolve
  const stripped = importPath.replace(/\.js$/, '');
  const absTarget = resolve(childDir, stripped);
  const rel = relative(CHAT_DIR, absTarget);

  // If the resolved path goes outside CHAT_DIR, it's not a chat import
  if (rel.startsWith('..')) return null;

  // Normalise to posix separators
  return rel.split('\\').join('/');
}

/**
 * Recursively collect all .ts files (excluding .d.ts) under a directory.
 * Returns chat-relative posix paths.
 */
function collectTsFiles(dir: string, base: string = ''): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = resolve(dir, entry);
    const rel = base ? `${base}/${entry}` : entry;
    if (statSync(full).isDirectory()) {
      files.push(...collectTsFiles(full, rel));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.d.ts')) {
      files.push(rel);
    }
  }
  return files;
}

/**
 * Collect all non-.ts files (CSS, etc.) under a directory.
 * Returns chat-relative posix paths.
 */
function collectNonTsFiles(dir: string, base: string = ''): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = resolve(dir, entry);
    const rel = base ? `${base}/${entry}` : entry;
    if (statSync(full).isDirectory()) {
      files.push(...collectNonTsFiles(full, rel));
    } else if (!entry.endsWith('.ts')) {
      files.push(rel);
    }
  }
  return files;
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe('Chat Gate Architecture Compliance', () => {

  // ── Per-file import validation ──────────────────────────────────────────

  for (const [childPath, allowedImports] of Object.entries(FOLDER_RULES)) {
    it(`${childPath} imports only from allowed sources`, () => {
      const fullPath = resolve(CHAT_DIR, childPath);
      if (!existsSync(fullPath)) {
        // File was removed — skip (the coverage test below catches orphan rules)
        return;
      }

      const source = readFileSync(fullPath, 'utf-8');
      const imports = extractRelativeImports(source);

      for (const imp of imports) {
        const chatRel = resolveToChatRelative(childPath, imp);

        // Import resolves outside chat — always allowed
        if (chatRel === null) continue;

        // chatTypes is always allowed (type hub)
        if (chatRel === 'chatTypes') continue;

        // Check if any allowed import prefix matches the resolved path
        const isAllowed = allowedImports.some(prefix => chatRel.startsWith(prefix));

        expect(isAllowed).toBe(true);
        if (!isAllowed) {
          console.error(
            `[GATE VIOLATION] ${childPath} imports '${imp}' → resolves to '${chatRel}'\n` +
            `  Allowed: chatTypes, ${allowedImports.length ? allowedImports.join(', ') : '(none — should have zero intra-chat imports beyond chatTypes)'}`,
          );
        }
      }
    });
  }

  // ── Type hub purity: chatTypes.ts has zero intra-chat imports ───────────

  it('chatTypes.ts has zero intra-chat imports (type hub purity)', () => {
    const fullPath = resolve(CHAT_DIR, 'chatTypes.ts');
    const source = readFileSync(fullPath, 'utf-8');
    const imports = extractRelativeImports(source);
    const intraChatImports: string[] = [];

    for (const imp of imports) {
      const chatRel = resolveToChatRelative('chatTypes.ts', imp);
      if (chatRel !== null) {
        intraChatImports.push(`${imp} → ${chatRel}`);
      }
    }

    expect(intraChatImports).toEqual([]);
    if (intraChatImports.length > 0) {
      console.error(
        `[TYPE HUB VIOLATION] chatTypes.ts must have zero intra-chat imports.\n` +
        `  Found: ${intraChatImports.join(', ')}`,
      );
    }
  });

  // ── Icon leaf purity: chatIcons.ts has zero intra-chat imports ──────────

  it('chatIcons.ts has zero intra-chat imports (icon leaf purity)', () => {
    const fullPath = resolve(CHAT_DIR, 'chatIcons.ts');
    const source = readFileSync(fullPath, 'utf-8');
    const imports = extractRelativeImports(source);
    const intraChatImports: string[] = [];

    for (const imp of imports) {
      const chatRel = resolveToChatRelative('chatIcons.ts', imp);
      if (chatRel !== null) {
        intraChatImports.push(`${imp} → ${chatRel}`);
      }
    }

    expect(intraChatImports).toEqual([]);
    if (intraChatImports.length > 0) {
      console.error(
        `[ICON LEAF VIOLATION] chatIcons.ts must have zero intra-chat imports.\n` +
        `  Found: ${intraChatImports.join(', ')}`,
      );
    }
  });

  // ── Coverage: every .ts file in chat is accounted for ───────────────────

  it('every chat .ts file is in FOLDER_RULES or EXEMPT_FILES', () => {
    const allTsFiles = collectTsFiles(CHAT_DIR);
    const missingFiles: string[] = [];

    // chatTypes.ts and chatIcons.ts are covered by their own purity tests
    const specialFiles = new Set(['chatTypes.ts', 'chatIcons.ts']);

    for (const file of allTsFiles) {
      if (EXEMPT_FILES.has(file)) continue;
      if (specialFiles.has(file)) continue;
      if (FOLDER_RULES[file] !== undefined) continue;
      missingFiles.push(file);
    }

    expect(missingFiles).toEqual([]);
    if (missingFiles.length > 0) {
      console.error(
        `[COVERAGE GAP] The following .ts files are not tracked in the chat gate compliance test.\n` +
        `Add them to FOLDER_RULES, EXEMPT_FILES, or the special purity-test set:\n` +
        missingFiles.map(f => `  - ${f}`).join('\n'),
      );
    }
  });

  // ── Coverage: every non-TS file is accounted for ────────────────────────

  it('every chat non-TS file (CSS) is in EXEMPT_FILES', () => {
    const allNonTsFiles = collectNonTsFiles(CHAT_DIR);
    const missingFiles: string[] = [];

    for (const file of allNonTsFiles) {
      // Construct base name for checking — CSS in subfolders need full path
      if (EXEMPT_FILES.has(file)) continue;
      missingFiles.push(file);
    }

    expect(missingFiles).toEqual([]);
    if (missingFiles.length > 0) {
      console.error(
        `[COVERAGE GAP] The following non-TS files are not tracked:\n` +
        missingFiles.map(f => `  - ${f}`).join('\n'),
      );
    }
  });

  // ── Root file count ≤ 5 ────────────────────────────────────────────────

  it('chat root has ≤ 5 .ts files', () => {
    const rootEntries = readdirSync(CHAT_DIR);
    // manifest.ts is declarative data, not a module of the root.
    const rootTsFiles = rootEntries.filter(
      e => e.endsWith('.ts') && !e.endsWith('.d.ts') && e !== 'manifest.ts' && statSync(resolve(CHAT_DIR, e)).isFile(),
    );

    expect(rootTsFiles.length).toBeLessThanOrEqual(5);
    if (rootTsFiles.length > 5) {
      console.error(
        `[ROOT BLOAT] Chat root has ${rootTsFiles.length} .ts files (max 5):\n` +
        rootTsFiles.map(f => `  - ${f}`).join('\n'),
      );
    }
  });
});
