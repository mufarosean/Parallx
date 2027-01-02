// goal-reader.js — a goal said in a sentence, read by the person's own model:
// its kind, its numbers, its date, its steps, and the habits that would get
// them there. Every AI call Habits makes goes through `ask` here. What comes
// back is only a draft: it is checked, and he changes what it got wrong.

import { dayOf, isDay, isoOf, partsOf, say, yearSpan } from './model.js';

/** The icons the model may choose from, by what they stand for. */
const ICONS = ['scale', 'footprints', 'dumbbell', 'bike', 'person-standing', 'heart', 'salad', 'apple', 'droplet', 'bed', 'moon', 'sun', 'book-open', 'graduation-cap', 'file-text', 'notebook-pen', 'pencil', 'palette', 'camera', 'music', 'guitar', 'languages', 'code', 'brain', 'piggy-bank', 'wallet', 'briefcase', 'phone', 'users', 'house', 'leaf', 'plane', 'mountain', 'trophy', 'timer', 'target', 'star'];
const COLORS = ['teal', 'violet', 'red', 'amber', 'blue', 'green', 'pink', 'orange', 'lime'];
const STEPS_AT_MOST = 12, HABITS_AT_MOST = 3;

const text = { type: 'string' }, number = { type: 'number' }, icon = { type: 'string', enum: ICONS };
export const GOAL_SCHEMA = {
  type: 'object',
  properties: {
    name: text,
    icon,
    kind: { type: 'string', enum: ['measure', 'total', 'steps'] },
    unit: text,
    amount: number,
    amount_is: { type: 'string', enum: ['change_down', 'change_up', 'end_value', 'none'] },
    now: number,
    question: text,
    by: text,
    steps: { type: 'array', items: text },
    habits: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: text, icon, times_a_week: { type: 'integer' }, each_time: { type: 'string', enum: ['adds_one', 'asks_number', 'does_not_update'] } },
        required: ['name', 'icon', 'times_a_week', 'each_time'],
      },
    },
  },
  required: ['name', 'icon', 'kind', 'unit', 'amount', 'amount_is', 'now', 'question', 'by', 'steps', 'habits'],
};

/** `habits`: the names of the ones he has. */
export function goalMessages(sentence, { today, year, habits }) {
  return [
    { role: 'system', content: `You turn one sentence about a goal into data. Answer with JSON only.
Today is ${say(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} (${isoOf(today)}). The goal is for ${year}.

name: the goal as a short title, at most 5 words, in Title Case, without the year. Keep the person's own number: "Lose 50 Pounds", "Read 24 Books".
kind, one of:
- "measure": one number that is measured again and again, and only the latest counts: body weight, a race time, a lift, followers, a resting heart rate.
- "total": things that are counted or added up over the year: books read, miles run, times painted, hours practised.
- "steps": something that is done or not done and has no number: pass an exam, move house, launch a website.
unit: what the number counts, plural and lowercase: "pounds", "books", "miles", "times". "" for steps.
amount: the number in the sentence. 0 when there is none.
amount_is: "change_down" for an amount to lose or cut ("lose 50 pounds"), "change_up" for an amount to gain or save ("gain 10 pounds", "save 5000 dollars"), "end_value" for the number to end on ("weigh 180", "run 5K in 25 minutes") and for every total, "none" for steps.
now: for a measure, where the person is today if the sentence says it. Otherwise 0. Never guess it.
question: for a measure, a short question asking for the number today: "What do you weigh today?". Otherwise "".
by: the date it should be done, YYYY-MM-DD. ${year}-12-31 unless the sentence says when. "this spring" is ${year}-05-31, "this summer" ${year}-08-31, "this fall" ${year}-11-30, "by June" ${year}-06-30, "in 3 months" three months from today.
steps: for "steps" only, 3 to 6 short steps in order, the last one being the goal reached. Otherwise [].
habits: 2 or 3 small things to do every week that would get there, each at most 3 words in Title Case ("Weigh In", "Walk", "Cook at Home"). Ordinary, safe and doable. times_a_week is 1 to 7.
- each_time says what doing the habit does to the goal's number.
- For a measure the first habit is the measuring itself, once a week, with "asks_number".
- For a total the first habit is the thing counted: "adds_one" when one time is one, "asks_number" when a time can be any amount, like miles.
- For a total, times_a_week is the amount divided by the weeks left, rounded up.
- Every other habit, and every habit of "steps", is "does_not_update".
${habits.length ? `The person already has these habits. ${habits.join(', ')}. Where one of those is exactly the thing to do, give it by that exact name. Leave out the ones that do nothing for this goal.` : ''}` },
    { role: 'user', content: sentence },
  ];
}

/** Units one time cannot be one of: the habit then asks how many. */
const MEASURED = /^(miles?|km|kilomet|met(er|re)|steps|yards|hours?|minutes?|mins?|pages|words|dollars|\$|pounds|kg|kilos|calories|pushups|push-ups|reps|laps)/i;

/** Whether two names share a word (Run, Running): a habit he has counts toward a total only when it is that thing. A small model said Journal for dollars saved. */
const stems = (text) => text.toLowerCase().match(/\p{L}{3,}/gu)?.map((w) => w.slice(0, 4)) ?? [];
const related = (a, b) => stems(a).some((w) => stems(b).includes(w));

/** What can only go up, whatever the model said: a small one had savings go down. */
const GROWS = /^(save|gain|earn|grow|raise|increase|build|put (away|aside))\b/i;

const words = (value, most) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const amountOf = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null);

/**
 * The model's answer as a draft, or null when there is no goal in it.
 * A draft: { name, icon, color, kind ('reach' | 'add' | 'steps'), change, start,
 * target, unit, by, question, steps, habits }. `change` (signed) is what a
 * 'reach' goal with no start yet moves by: the target follows once he says it.
 */
export function readDraft(answer, { today, year, habits: mine, used = 0 }) {
  const name = words(answer?.name, 60);
  const kind = { measure: 'reach', total: 'add', steps: 'steps' }[answer?.kind];
  if (!name || !kind) return null;
  const color = COLORS[used % COLORS.length];
  const draft = { name, icon: ICONS.includes(answer.icon) ? answer.icon : 'target', color, kind, change: null, start: null, target: null, unit: kind === 'steps' ? '' : words(answer.unit, 24) || 'times', by: yearSpan(dayOf(`${year}-06-15`))[1], question: '', steps: [], habits: [] };
  const by = words(answer.by, 10);
  if (isDay(by) && dayOf(by) > today && partsOf(dayOf(by)).year <= year + 20) draft.by = dayOf(by);
  const amount = amountOf(answer.amount);
  if (kind === 'steps') {
    draft.steps = [...new Set((Array.isArray(answer.steps) ? answer.steps : []).map((s) => words(s, 80)).filter(Boolean))].slice(0, STEPS_AT_MOST);
    if (!draft.steps.length) draft.steps = [name];
  } else if (amount === null) return null; // a number goal with no number: the form asks for it
  else if (kind === 'add') { draft.start = 0; draft.target = amount; } else {
    const sign = { change_down: GROWS.test(name) ? 1 : -1, change_up: 1 }[answer.amount_is];
    if (sign) draft.change = sign * amount; else draft.target = amount;
    draft.start = amountOf(answer.now);
    if (draft.start !== null && sign) draft.target = draft.start + draft.change;
    draft.question = words(answer.question, 90) || 'Where are you today?';
  }
  const seen = new Set();
  for (const h of Array.isArray(answer.habits) ? answer.habits : []) {
    const title = words(h?.name, 40), key = title.toLowerCase();
    const has = mine.find((m) => m.toLowerCase() === key) ?? null;
    if (!title || seen.has(key) || draft.habits.length === HABITS_AT_MOST || (has && kind === 'add' && !related(has, `${name} ${draft.unit}`))) continue;
    seen.add(key);
    draft.habits.push({
      name: title, icon: ICONS.includes(h.icon) ? h.icon : 'star', perWeek: Math.min(7, Math.max(1, Math.round(Number(h.times_a_week)) || 1)),
      has, each: null,
    });
  }
  // One habit carries the number: the first the model says does, else the first.
  if (kind !== 'steps' && draft.habits.length) {
    const says = (answer.habits ?? []).find((h) => ['adds_one', 'asks_number'].includes(h?.each_time) && draft.habits.some((d) => d.name === words(h.name, 40)));
    const carrier = draft.habits.find((h) => h.name === words(says?.name, 40)) ?? draft.habits[0];
    carrier.each = kind === 'reach' || says?.each_time === 'asks_number' || MEASURED.test(draft.unit) ? 'ask' : 'one';
    draft.habits = [carrier, ...draft.habits.filter((h) => h !== carrier)];
  }
  // What is measured says it best: a scale for a weight, whatever else the model thought of.
  if (draft.habits[0]?.each && (kind === 'reach' || ['target', 'star'].includes(draft.icon))) draft.icon = draft.habits[0].icon;
  // Each its own color, the carrier the goal's.
  draft.habits.forEach((h, k) => { h.color = COLORS[(used + k) % COLORS.length]; });
  return draft;
}

/** The one way to the model. Resolves null when no model is there or `signal` stopped it. */
async function ask(lm, messages, options, signal) {
  const model = lm && (lm.getActiveModel?.() ?? (await lm.getModels())[0]?.id);
  if (!model) return null;
  let said = '';
  for await (const chunk of lm.sendChatRequest(model, messages, options, signal)) said += chunk.content ?? '';
  return signal?.aborted ? null : lm.parseJson(said);
}

/** Read a sentence into a draft; null when it could not be (no model, or no goal with its number in it). */
export async function readGoal(lm, sentence, about, signal) {
  const answer = await ask(lm, goalMessages(sentence, about), { temperature: 0.2, think: false, format: GOAL_SCHEMA, engine: { label: 'Read a goal' } }, signal);
  return answer && readDraft(answer, about);
}
