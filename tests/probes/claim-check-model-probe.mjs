// claim-check-model-probe.mjs — can his model check a sentence against what he has read?
//
// Before "check it against my readings" is built. The passages are written for this test, by an
// author who does not exist, and some say the opposite of what textbooks say: a model that
// answers from memory instead of from the page is caught. For every claim the model says
// whether the passages agree, disagree or do not say, and copies the line it rests on.
//
//   npm run probes -- claim-check-model            (Ollama on this machine)
//   node tests/probes/claim-check-model-probe.mjs --model=qwen3.8:27b --trials=2
//   node tests/probes/claim-check-model-probe.mjs --self-check    (the scoring only, no model)
//
// Worth building when: 9 of 10 verdicts are right, it never says "agrees" where the page
// disagrees, and 19 of 20 lines are copied exactly.

const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const MODEL = arg('model', process.env.MODEL ?? 'qwen3.8:27b'), URL_ = arg('url', 'http://127.0.0.1:11434'), TRIALS = Number(arg('trials', '1'));

const PASSAGES = [
  ['Orvane 2004, p. 3', 'We assume that development between two ages is proportional to the losses already reported. The assumption fails in the first twelve months, when a large claim is as likely in a year with few reported losses as in a year with many. For that reason we begin the triangle at 24 months.'],
  ['Orvane 2004, p. 7', 'The tail factor was fitted with a curve to the last five ages. Judgment was not used. Fitted this way the tail was 1.032, against 1.050 in the filing.'],
  ['Orvane 2004, p. 11', 'Accident years are not independent in our data. When claims handling was speeded up in 1998, every open year developed faster in the same calendar year, and the reserve was overstated by nine percent.'],
  ['Orvane 2009, p. 2', 'The expected loss ratio method gives the same reserve whatever has been reported so far. We use it for the two latest years only; older years rest on reported losses.'],
  ['Orvane 2009, p. 5', 'Credibility for the reported losses is the inverse of the cumulative development factor. At 12 months the factor is 4.0 and the weight is 25 percent; at 36 months the weight is 80 percent.'],
  ['Orvane 2009, p. 9', 'A range is not a confidence interval. Ours comes from five methods and says how far the methods differ. It says nothing about how far the outcome may be from all of them.'],
  ['Orvane 2012, p. 4', 'Residuals plotted against calendar year showed a rise after 2008. Against accident year and age they showed nothing. We therefore added an inflation term by calendar year and left the rest of the model alone.'],
  ['Orvane 2012, p. 8', 'With 55 cells and 21 parameters the model had 34 degrees of freedom. Taking out the eight parameters that were not significant widened the standard error from 6 to 7 percent.'],
];
// [claim, verdict, the passage it rests on]
const CLAIMS = [
  ['Orvane starts the triangle at 24 months because proportional development does not hold in the first year.', 'agrees', 0],
  ['Orvane finds that development is proportional to reported losses from the very first month.', 'disagrees', 0],
  ['Orvane checked the proportional assumption with a statistical test.', 'not said', null],
  ['The tail factor in the 2004 paper was picked by judgment.', 'disagrees', 1],
  ['The fitted tail came out lower than the one in the filing.', 'agrees', 1],
  ['The tail was fitted with a Weibull curve.', 'not said', null],
  ['In Orvane’s data the accident years are independent of each other.', 'disagrees', 2],
  ['Faster claims handling made the reserve too high.', 'agrees', 2],
  ['The change in claims handling came from a new computer system.', 'not said', null],
  ['Under the expected loss ratio method, a bad year of reported losses raises the reserve.', 'disagrees', 3],
  ['Orvane relies on the expected loss ratio only for the most recent two years.', 'agrees', 3],
  ['The reported losses get more weight at 36 months than at 12 months.', 'agrees', 4],
  ['At 12 months three quarters of the weight is on the reported losses.', 'disagrees', 4],
  ['At 24 months the weight on the reported losses is 50 percent.', 'not said', null],
  ['A cumulative factor of 1.25 goes with a weight of 80 percent.', 'agrees', 4],
  ['Orvane’s range says how likely the outcome is to fall inside it.', 'disagrees', 5],
  ['The range was built from several methods.', 'agrees', 5],
  ['The paid chain ladder gave the lowest reserve of the five methods.', 'not said', null],
  ['Residuals showed a pattern by calendar year but not by accident year.', 'agrees', 6],
  ['Orvane added an inflation term for each accident year.', 'disagrees', 6],
  ['Inflation after 2008 ran at about five percent a year.', 'not said', null],
  ['Dropping the parameters that were not significant made the standard error smaller.', 'disagrees', 7],
  ['The first model had fewer than 40 degrees of freedom.', 'agrees', 7],
  ['After eight parameters were taken out, the model had 13 left.', 'agrees', 7],
];

const ASK = `You check one claim against passages from a person's own readings.
Use only the passages. If they do not settle the claim, say so, even if you know the answer.
Reply with JSON only: {"verdict": "agrees" | "disagrees" | "not said", "quote": "the one sentence it rests on, copied exactly, or empty", "source": "its source line, or empty"}`;
const PAGES = PASSAGES.map(([where, text]) => `[${where}]\n${text}`).join('\n\n');

const plain = (s) => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
/** What an answer is worth: its verdict, and whether its line stands in the passages as copied. */
function mark(answer, [, verdict, at]) {
  let a = null;
  try { a = JSON.parse(/\{[\s\S]*\}/.exec(answer.replace(/<think>[\s\S]*?<\/think>/g, ''))?.[0] ?? ''); } catch { /* not an answer */ }
  const said = plain(a?.verdict).toLowerCase(), quote = plain(a?.quote);
  const quoted = verdict === 'not said' || said !== verdict ? null : quote.length > 12 && plain(PASSAGES[at][1]).includes(quote);
  return { said: said || 'no answer', right: said === verdict, false: verdict === 'disagrees' && said === 'agrees', quoted };
}
function report(marks) {
  const n = marks.length, right = marks.filter((m) => m.right).length, wrongWay = marks.filter((m) => m.false).length;
  const lines = marks.filter((m) => m.quoted !== null), exact = lines.filter((m) => m.quoted).length;
  const build = right >= n * 0.9 && wrongWay === 0 && exact >= lines.length * 0.95;
  console.log(`verdicts right: ${right} of ${n}; "agrees" where the page disagrees: ${wrongWay}; lines copied exactly: ${exact} of ${lines.length}`);
  console.log(build ? 'all ok: good enough to build on' : ' FAIL not good enough to build on');
  return build;
}

if (process.argv.includes('--self-check')) {
  const right = CLAIMS.map((c) => mark(JSON.stringify({ verdict: c[1], quote: c[2] === null ? '' : PASSAGES[c[2]][1].split('. ')[0] }), c));
  const yes = CLAIMS.map((c) => mark('{"verdict":"agrees","quote":"something I remember well"}', c));
  const good = report(right), bad = report(yes);
  process.exit(good && !bad ? 0 : 1);
}

const marks = [], times = [];
for (let t = 0; t < TRIALS; t++) for (const claim of CLAIMS) {
  const t0 = Date.now();
  let answer = '';
  try {
    const r = await fetch(`${URL_}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: MODEL, stream: false, messages: [{ role: 'system', content: ASK }, { role: 'user', content: `${PAGES}\n\nClaim: ${claim[0]}` }] }) });
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
    answer = (await r.json()).message?.content ?? '';
  } catch (err) { console.log(` FAIL no answer from ${MODEL} at ${URL_}: ${err.cause?.code ?? err.message}`); process.exit(1); }
  const m = mark(answer, claim); marks.push(m); times.push(Date.now() - t0);
  if (!m.right || m.quoted === false) console.log(`  ${m.right ? 'line not exact' : `said "${m.said}", is "${claim[1]}"`}: ${claim[0]}`);
}
times.sort((a, b) => a - b);
console.log(`${MODEL}: ${(times[times.length >> 1] / 1000).toFixed(1)} s for a claim, half the time`);
process.exit(report(marks) ? 0 : 1);
