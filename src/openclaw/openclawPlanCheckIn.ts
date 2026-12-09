// openclawPlanCheckIn.ts — the plan, shown back to the model at the two
// moments it is dropped.
//
// Models forget to update their plan in the middle of a long run of tool
// calls, and finish a turn with steps still open. Telling them so in the
// system prompt is not enough. So the turn loop asks this at two points:
//   - after each round of tool calls: past CHECK_IN_EVERY calls without a
//     plan_update, one line goes on the end of the last tool result, the text
//     the model reads next (no extra model call);
//   - when the model is about to end its turn with steps still open: one more
//     round, once per turn, to update the plan or keep working.
// The model decides what to do; this only puts the plan in front of it.
// Pure: it reads the plan through a getter and keeps a count.

export interface IPlanCheckInPlan {
  readonly goal: string;
  readonly steps: readonly { readonly text: string; readonly status: string }[];
}

/** Tool calls without a plan update before the plan is shown back. */
export const CHECK_IN_EVERY = 5;
const PLAN_TOOL = 'plan_update';

function openSteps(plan: IPlanCheckInPlan | undefined): readonly { readonly text: string; readonly status: string }[] {
  return plan ? plan.steps.filter((s) => s.status !== 'done') : [];
}

function quoteSteps(steps: readonly { readonly text: string }[]): string {
  const shown = steps.slice(0, 3).map((s) => `"${s.text}"`).join(', ');
  return steps.length > 3 ? `${shown} and ${steps.length - 3} more` : shown;
}

export class PlanCheckIn {
  private _sinceUpdate = 0;
  private _askedAtEnd = false;

  constructor(private readonly _readPlan: () => IPlanCheckInPlan | undefined) {}

  /** After a round of tool calls: a line for the end of the last result, or nothing. */
  afterRound(toolNames: readonly string[]): string | undefined {
    if (toolNames.includes(PLAN_TOOL)) { this._sinceUpdate = 0; return undefined; }
    this._sinceUpdate += toolNames.length;
    if (this._sinceUpdate < CHECK_IN_EVERY) return undefined;
    const plan = this._readPlan();
    const open = openSteps(plan);
    if (open.length === 0) return undefined;
    this._sinceUpdate = 0;
    const active = open.find((s) => s.status === 'active');
    const now = active ? `"${active.text}" is marked active` : `${quoteSteps(open)} ${open.length === 1 ? 'is' : 'are'} still open`;
    return `\n\n[Your plan: ${now}. If that is no longer true, update it with plan_update before going on.]`;
  }

  /** When the model would end its turn: one message to send it back, once a turn, or nothing. */
  beforeFinish(): string | undefined {
    if (this._askedAtEnd) return undefined;
    const open = openSteps(this._readPlan());
    if (open.length === 0) return undefined;
    this._askedAtEnd = true;
    return `Before you finish: your plan still shows ${quoteSteps(open)} as not done. `
      + 'If they are done, mark them done with plan_update (when every step is done the plan closes). '
      + 'If work is left that you can do now, do it. If they wait on the user, leave them open. '
      + 'Do not repeat your answer.';
  }
}
