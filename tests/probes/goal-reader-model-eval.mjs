// goal-reader-model-eval.mjs: can the person's own model read a goal from a
// sentence? It talks to their Ollama on purpose, with the very words and answer
// form Habits uses (ext/habits/goal-reader.js), and prints what each sentence
// became. No app is opened. Run it only with their OK.
//
//   node tests/probes/goal-reader-model-eval.mjs [model]
import { readGoal } from '../../ext/habits/goal-reader.js';
import { dayOf, isoOf } from '../../ext/habits/model.js';

const SENTENCES = ['Lose 50 pounds this year', 'Paint 100 times in 2027', 'Pass my exam this fall', 'read 24 books', 'Run 500 miles', 'get down to 180 from 230 by august', 'bench press 225', 'learn spanish', 'play guitar more', 'run a 5k in under 25 minutes', 'Save 10000 dollars', 'Finish my novel by June', 'I want to gain 10 pounds of muscle', 'call mom every week'];
const host = process.env.OLLAMA_HOST?.replace(/^(?!http)/, 'http://') ?? 'http://127.0.0.1:11434';
const model = process.argv[2] ?? (await (await fetch(`${host}/api/tags`)).json()).models[0]?.name;
const lm = {
  getActiveModel: () => model,
  async* sendChatRequest(id, messages, { format, temperature, think }) {
    const reply = await (await fetch(`${host}/api/chat`, { method: 'POST', body: JSON.stringify({ model: id, messages, format, think, stream: false, options: { temperature } }) })).json();
    if (reply.error) throw new Error(reply.error);
    yield { content: reply.message.content };
  },
  parseJson: (text) => JSON.parse(text),
};
console.log(model);
for (const sentence of SENTENCES) {
  const from = Date.now(), d = await readGoal(lm, sentence, { today: dayOf('2027-01-02'), year: 2027, habits: ['Journal', 'Paint', 'Walk'] });
  console.log(`\n"${sentence}" ${((Date.now() - from) / 1000).toFixed(1)} s`);
  if (!d) { console.log('  not read: the form opens'); continue; }
  console.log(`  ${d.name} [${d.icon}] ${d.kind}, from ${d.start}, change ${d.change}, to ${d.target} ${d.unit}, by ${isoOf(d.by)} ${d.question}`);
  if (d.steps.length) console.log(`  steps: ${d.steps.join(' | ')}`);
  console.log(`  habits: ${d.habits.map((h) => `${h.name} x${h.perWeek}${h.each ? ` (${h.each})` : ''}`).join(' | ')}`);
}
