// planTools.ts — `plan_update` chat tool (M85 — the planning organ)
//
// The gap this closes: the agent's plan used to live only inside the context
// window, so it died at compaction / history trimming / session reload, and
// long multi-step tasks drifted. `plan_update` writes a durable plan onto the
// SESSION (persisted to SQLite with it), and the context engine re-injects it
// into EVERY assembly as its own section OUTSIDE conversation history — so it
// is compaction-immune by construction.
//
// Design mirrors the proven Claude Code TodoWrite shape: a one-line goal,
// a short step list with pending/active/done statuses, and a free-text
// current-state note. Hard caps keep it a mission statement, not a scratchpad
// (the same curation forcing-function as the MEMORY.md caps).

import type {
  IChatTool,
  IChatSessionPlan,
  IChatSessionPlanStep,
  IChatToolInvocationCallContext,
  ICancellationToken,
  IToolResult,
} from '../../../services/chatTypes.js';
import { answering, flagArg, listArg, textListArg, wordsArg } from './toolArgs.js';

// ── Caps (curation forcing function) ────────────────────────────────────────

export const PLAN_MAX_STEPS = 12;
export const PLAN_MAX_STEP_CHARS = 140;
export const PLAN_MAX_GOAL_CHARS = 160;
export const PLAN_MAX_NOTE_CHARS = 500;

const VALID_STATUSES = new Set(['pending', 'active', 'done']);

// ── Host contract ────────────────────────────────────────────────────────────

/**
 * Session plan accessors, provided by chat/main.ts from the ChatService.
 * The tool never touches sessions directly — the host owns mutation,
 * change-event firing, and persistence scheduling.
 */
export interface IPlanToolHost {
  readPlan(sessionId: string): IChatSessionPlan | undefined;
  writePlan(sessionId: string, plan: IChatSessionPlan | undefined): void;
}

// ── Prompt formatting (shared by the tool result and the context engine) ────

/**
 * Render a plan for model consumption. Used both as the tool result (so the
 * model sees exactly what was stored) and as the per-turn "## Active Plan"
 * context section.
 */
export function formatSessionPlan(plan: IChatSessionPlan): string {
  const lines: string[] = [`Goal: ${plan.goal}`];
  if (plan.steps.length > 0) {
    const marker = (s: IChatSessionPlanStep): string =>
      s.status === 'done' ? '[x]' : s.status === 'active' ? '[>]' : '[ ]';
    lines.push('Steps:');
    for (const step of plan.steps) {
      lines.push(`${marker(step)} ${step.text}`);
    }
  }
  if (plan.note) {
    lines.push(`Now: ${plan.note}`);
  }
  return lines.join('\n');
}

// ── Validation ───────────────────────────────────────────────────────────────

function validationError(message: string): IToolResult {
  return { content: message, isError: true };
}

const sameStep = (a: string, b: string): boolean => {
  const bare = (t: string): string => t.toLowerCase().replace(/[\s.]+$/, '').replace(/\s+/g, ' ');
  return bare(a) === bare(b);
};

/** The steps sent, each readable or an error. A step with no status keeps the one it has. */
function parseSteps(raw: readonly unknown[], existing: readonly IChatSessionPlanStep[]): { steps?: IChatSessionPlanStep[]; error?: string } {
  const steps: IChatSessionPlanStep[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i] as Record<string, unknown> | null;
    const text = typeof entry?.text === 'string' ? entry.text.trim() : '';
    if (!text) return { error: `steps[${i}].text is required` };
    if (text.length > PLAN_MAX_STEP_CHARS) {
      return { error: `steps[${i}].text is ${text.length} chars (max ${PLAN_MAX_STEP_CHARS}). Shorten it to the essential action.` };
    }
    const status = entry?.status ?? existing.find((s) => sameStep(s.text, text))?.status ?? 'pending';
    if (typeof status !== 'string' || !VALID_STATUSES.has(status)) {
      return { error: `steps[${i}].status ${JSON.stringify(status)} is invalid — use pending, active, or done` };
    }
    steps.push({ text, status: status as IChatSessionPlanStep['status'] });
  }
  return { steps };
}

/** The plan's steps with these in them: a step it has takes its new status in place, a new one goes at the end. */
function mergeSteps(existing: readonly IChatSessionPlanStep[], sent: readonly IChatSessionPlanStep[]): IChatSessionPlanStep[] {
  const out = [...existing];
  for (const step of sent) {
    const at = out.findIndex((s) => sameStep(s.text, step.text));
    if (at >= 0) out[at] = { ...out[at], status: step.status };
    else out.push(step);
  }
  return out;
}

// ── Tool ─────────────────────────────────────────────────────────────────────

export function createPlanUpdateTool(host: IPlanToolHost | undefined): IChatTool {
  return {
    name: 'plan_update',
    alwaysLoad: true,
    displaySummary: 'Create or update your durable working plan for this session.',
    description: 'Create or update your durable working plan for this session. '
      + 'The plan survives context compaction and session reloads, and is shown back to you every turn — it is your mission anchor for multi-step work. '
      + 'Set `goal` once, keep `steps` short (max 12, statuses: pending/active/done), and keep `note` = what is in flight right now + the immediate next action. '
      + 'Update statuses AS YOU WORK, not at the end. Whatever you leave out keeps its current value: send only the steps that changed, with the text they have in the plan, and new ones. Pass `clear: true` when the task is fully complete.',
    parameters: {
      type: 'object',
      properties: {
        goal: { type: 'string', description: `One-line mission statement (max ${PLAN_MAX_GOAL_CHARS} chars). Required on first call.` },
        steps: {
          type: 'array',
          description: `Steps to update or add (a plan holds at most ${PLAN_MAX_STEPS}). A step already in the plan is matched by its text and takes the new status; a new one goes at the end; steps you do not send stay.`,
          items: {
            type: 'object',
            required: ['text'],
            properties: {
              text: { type: 'string', description: `Step description (max ${PLAN_MAX_STEP_CHARS} chars).` },
              status: { type: 'string', enum: ['pending', 'active', 'done'] },
            },
          },
        },
        remove_steps: { type: 'array', items: { type: 'string' }, description: 'Texts of steps to take out of the plan.' },
        replace_steps: { type: 'boolean', description: 'true: `steps` is the whole new list, and any step not in it is dropped. For planning again from the start.' },
        note: { type: 'string', description: `Current state + immediate next action (max ${PLAN_MAX_NOTE_CHARS} chars).` },
        clear_note: { type: 'boolean', description: 'true removes the note.' },
        clear: { type: 'boolean', description: 'Remove the plan entirely (task complete).' },
      },
    },
    requiresConfirmation: false,
    permissionLevel: 'always-allowed',
    category: 'plan',
    source: 'built-in',
    handler: answering(async (
      args: Record<string, unknown>,
      _token: ICancellationToken,
      invocation?: IChatToolInvocationCallContext,
    ): Promise<IToolResult> => {
      if (!host) return validationError('Plan host not available');
      const sessionId = invocation?.sessionId;
      if (!sessionId) return validationError('plan_update requires a session context (none provided for this invocation)');

      const existing = host.readPlan(sessionId);

      if (flagArg(args, 'clear') === true) {
        if (!existing) return { content: 'There is no plan to clear.' };
        host.writePlan(sessionId, undefined);
        const open = existing.steps.filter((s) => s.status !== 'done');
        return { content: open.length ? `Plan cleared. ${open.length} of its steps were not done: ${open.map((s) => `"${s.text}"`).join(', ')}.` : 'Plan cleared.' };
      }

      const rawGoal = wordsArg(args, 'goal');
      if (rawGoal !== undefined && rawGoal.length > PLAN_MAX_GOAL_CHARS) {
        return validationError(`goal is ${rawGoal.length} chars (max ${PLAN_MAX_GOAL_CHARS}).`);
      }
      const goal = rawGoal ?? existing?.goal;
      if (!goal) {
        return validationError('goal is required on the first plan_update call — state the mission in one line.');
      }

      const had = existing?.steps ?? [];
      const parsed = parseSteps(listArg(args, 'steps') ?? [], had);
      if (parsed.error) return validationError(parsed.error);
      const removing = textListArg(args, 'remove_steps') ?? [];
      const unknown = removing.filter((t) => !had.some((s) => sameStep(s.text, t)));
      if (unknown.length > 0) return validationError(`The plan has no step ${unknown.map((t) => `"${t}"`).join(', ')}. Nothing was changed. Its steps: ${had.map((s) => `"${s.text}"`).join(', ') || 'none'}.`);
      const replacing = flagArg(args, 'replace_steps') === true;
      if (replacing && args.steps === undefined) return validationError('replace_steps needs `steps`: the whole new list. Nothing was changed.');
      const steps = (replacing ? parsed.steps! : mergeSteps(had, parsed.steps!)).filter((s) => !removing.some((t) => sameStep(s.text, t)));
      if (steps.length > PLAN_MAX_STEPS) {
        return validationError(`Too many steps (${steps.length}). The plan is capped at ${PLAN_MAX_STEPS} steps — merge or drop the least important ones (\`remove_steps\`), or send the whole new list with replace_steps: true. Nothing was changed.`);
      }

      const sentNote = wordsArg(args, 'note');
      if (sentNote !== undefined && sentNote.length > PLAN_MAX_NOTE_CHARS) {
        return validationError(`note is ${sentNote.length} chars (max ${PLAN_MAX_NOTE_CHARS}). Keep it to current state + next action.`);
      }
      const note = flagArg(args, 'clear_note') === true ? undefined : sentNote ?? existing?.note;

      const dropped = had.filter((s) => s.status !== 'done' && !steps.some((n) => sameStep(n.text, s.text)));
      const droppedLine = dropped.length ? `\n\nTaken out of the plan, not done: ${dropped.map((s) => `"${s.text}"`).join(', ')}.` : '';
      const plan: IChatSessionPlan = { goal, steps, note, updatedAt: Date.now() };
      // Every step done is the plan finished: it closes, so no plan is left behind open.
      if (steps.length > 0 && steps.every((s) => s.status === 'done')) {
        host.writePlan(sessionId, undefined);
        return { content: `Every step is done, so the plan is closed.${droppedLine}` };
      }
      host.writePlan(sessionId, plan);

      // Echo the stored plan verbatim — verification material for the model.
      return { content: `Plan updated.\n\n${formatSessionPlan(plan)}${droppedLine}` };
    }),
  };
}
