// terminalTools.ts — Terminal/command tool registrations

import { answering, numberArg, textArg } from './toolArgs.js';
import { INTENT_PARAM_NAME, INTENT_PARAM_SCHEMA } from '../../../services/toolIntent.js';
import type {
  IChatTool,
  IToolResult,
  ICancellationToken,
  ToolPermissionLevel,
} from '../../../services/chatTypes.js';
import type {
  IBuiltInToolTerminal,
} from '../chatTypes.js';

// ── Constants ──

/** Text that is destructive wherever it stands in a command. */
const NEVER_ANYWHERE = ['rm -rf /', 'mkfs', 'dd if=', ':(){:|:&};:'];

/**
 * Programs that are never run, matched where a command begins: at the start,
 * after ; & | or a line break, inside $( ), and after what runs another
 * command (sudo, cmd /c, bash -c "…"). The same letters elsewhere are only
 * text: `git log --format=%h`, `Get-Date -Format`, `npm run format`.
 */
const NEVER_RUN = new RegExp(
  '(?:^|[;&|\\n(`{]|\\b(?:sudo|doas|nohup|exec|env|xargs|then|do|else|start|start-process|saps|cmd(?:\\.exe)?\\s+/[ckCK])\\s|\\s-(?:c|command|filepath)\\s)'
  + '\\s*(?:(?:-[a-z]+|\\w+=\\S*)\\s+)*["\']?(?:[\\w:.~-]*[\\\\/])*'
  + '(?:(?:format|shutdown|reboot|halt|poweroff|diskpart|format-volume|clear-disk|initialize-disk|stop-computer|restart-computer)(?:\\.com|\\.exe)?|init\\s+[06]|systemctl\\s+(?:poweroff|reboot|halt))'
  + '(?=$|[\\s"\';&|)}])',
  'i',
);

export function isCommandBlocked(command: string): boolean {
  const lower = command.toLowerCase().trim();
  return NEVER_ANYWHERE.some((text) => lower.includes(text)) || NEVER_RUN.test(lower);
}

/** Exit code 1 that says "nothing found" or "they differ", not "it failed". */
const FOUND_NOTHING = /^\s*(?:grep|rg|findstr|fc|diff|git\s+(?:grep|diff))\b/i;

// ── Tool definition ──

export function createRunCommandTool(terminal: IBuiltInToolTerminal | undefined, workspaceRoot?: string): IChatTool {
  return {
    name: 'terminal_run_command',
    alwaysLoad: true,
    displaySummary: 'Run a shell command (approval).',
    description: 'Run a shell command in the workspace directory. Dangerous commands are blocked.',
    parameters: {
      type: 'object',
      required: ['command'],
      properties: {
        command: { type: 'string', description: 'Shell command.' },
        timeout: { type: 'number', description: 'Timeout in milliseconds (default 30000, one minute is 60000).' },
        [INTENT_PARAM_NAME]: INTENT_PARAM_SCHEMA,
      },
    },
    requiresConfirmation: true,
    permissionLevel: 'requires-approval' as ToolPermissionLevel,
    category: 'terminal',
    handler: answering(async (args: Record<string, unknown>, _token: ICancellationToken): Promise<IToolResult> => {
      if (!terminal) {
        return { content: 'Terminal is not available — running outside Electron.', isError: true };
      }

      const command = (textArg(args, 'command') ?? '').trim();
      if (!command) {
        return { content: 'command is required', isError: true };
      }

      // Security: check blocklist
      if (isCommandBlocked(command)) {
        return { content: `Command blocked for safety: "${command}"`, isError: true };
      }

      const timeout = numberArg(args, 'timeout', { min: 1_000 }) ?? 30000;

      try {
        const result = await terminal.exec(command, { cwd: workspaceRoot, timeout });

        if (result.error) {
          return { content: `Command error: ${result.error.message}\n\nStdout:\n${result.stdout}\n\nStderr:\n${result.stderr}`, isError: true };
        }

        let output = '';
        if (result.stdout) { output += result.stdout; }
        if (result.stderr) { output += (output ? '\n\n[stderr]\n' : '') + result.stderr; }
        if (!output) { output = '(no output)'; }

        // A long output keeps its start and its end: the error is at the end.
        const MAX_OUTPUT = 50_000;
        if (output.length > MAX_OUTPUT) {
          output = `${output.slice(0, MAX_OUTPUT / 2)}\n\n... (${output.length - MAX_OUTPUT} of ${output.length} characters left out here) ...\n\n${output.slice(-MAX_OUTPUT / 2)}`;
        }

        if (result.exitCode === 0) return { content: `$ ${command}\n\n${output}` };
        if (typeof result.exitCode !== 'number') {
          return { content: `$ ${command}\n\nStopped: it printed more than can be kept (${String(result.exitCode)}). What it printed first:\n\n${output}`, isError: true };
        }
        if (result.exitCode === 1 && !result.stderr && FOUND_NOTHING.test(command)) return { content: `$ ${command} (exit code: 1, which here means ${result.stdout ? 'differences were found' : 'nothing was found'})\n\n${output}` };
        return { content: `$ ${command} (exit code: ${result.exitCode}: the command failed)\n\n${output}`, isError: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { content: `Failed to execute command: ${msg}`, isError: true };
      }
    }),
  };
}
