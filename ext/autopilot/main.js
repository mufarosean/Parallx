// main.js — Autopilot: Parallx worked by pressing, typing and scrolling, the
// way a person would (docs/master-list/autopilot.md).
//
// A job comes from the chat (its autopilot_run tool) or the Do a Job…
// command. One runs at a time: reader.js looks, pilot.js chooses with the
// chat's own model, caution.js says what to ask first, hands.js acts, and
// stage.js shows it.

import { act, onOwnInput, settled } from './hands.js';
import { pilot } from './pilot.js';
import { readScreen } from './reader.js';
import { createStage } from './stage.js';

const STOPPED = 'You stopped it.';
const runs = []; // the last few jobs, whole: what was on screen, what was thought, what came of it
let current = null; // the job that is running: { stop, answer, say }

/** Input Autopilot made itself, so what the person does can be told from it. */
function personWatch({ onStop, onTakeOver }) {
  // Kept until it arrives: a busy machine delivers a press late, and one forgotten by then would pass for the person's.
  const mine = []; const off = onOwnInput((e) => { mine.push(e); if (mine.length > 40) mine.shift(); });
  const isMine = (test) => { const i = mine.findIndex(test); if (i < 0) return false; mine.splice(i, 1); return true; };
  const inBar = (e) => !!e.target?.closest?.('[data-autopilot]');
  const key = (e) => {
    if (!e.isTrusted || /^(Shift|Control|Alt|Meta)$/.test(e.key)) return;
    if (isMine((m) => m.key && m.key.toLowerCase() === e.key.toLowerCase().replace('arrow', '').replace(/^ $/, 'space'))) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onStop(); } else if (!inBar(e)) onTakeOver();
  };
  const press = (e) => { if (e.isTrusted && !inBar(e) && !isMine((m) => m.at && Math.hypot(m.at.x - e.clientX, m.at.y - e.clientY) < 4)) onTakeOver(); };
  window.addEventListener('keydown', key, true); window.addEventListener('pointerdown', press, true);
  return () => { off(); window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', press, true); };
}

async function run(api, job, { signal } = {}) {
  if (current) return { ok: false, said: 'Autopilot is already on a job.', steps: [], lost: [] };
  const models = await api.lm.getModels().catch(() => []);
  const model = api.lm.getActiveModel?.() || models[0]?.id;
  const sees = !!models.find((m) => m.id === model)?.capabilities?.includes('vision'), thinks = !!models.find((m) => m.id === model)?.capabilities?.includes('thinking');
  if (!model) return { ok: false, said: 'Autopilot needs a chat model. Pick one in the chat first.', steps: [], lost: [] };

  const over = new AbortController(); let held = null, release = null;
  const stop = () => { over.abort(); release?.(); };
  const takeOver = () => { if (held || stage.asking()) return; held = new Promise((r) => { release = r; }); stage.waiting('You have the app. Autopilot waits.'); };
  const resume = () => { if (!held) return; held = null; release?.(); release = null; stage.working(); };
  const stage = createStage(api.ui, job);
  const endWatch = personWatch({ onStop: stop, onTakeOver: takeOver });
  signal?.addEventListener?.('abort', stop);
  current = { stop, takeOver, handBack: resume, answer: (v) => stage.answer(v) };

  const gate = async () => { while (held && !over.signal.aborted) await held; if (over.signal.aborted) throw new Error(STOPPED); };
  const read = () => stage.through(async () => readScreen(document, { gestures: api.ui.gesturesOf, drawing: api.ui.drawingOf }));
  const think = async (messages, format, { loose = false, deep = false } = {}) => { // loose: it is stuck, so let it try something less likely; deep: and take its time
    let text = '', reasoning = '';
    for await (const c of api.lm.sendChatRequest(model, messages, { format, think: deep && thinks, temperature: loose ? .7 : 0, engine: { label: 'Autopilot' } }, over.signal)) { if (c?.content) text += c.content; if (c?.thinking) reasoning += c.thinking; }
    const said = api.lm.parseJson(text); return said && reasoning ? { ...said, reasoning } : said;
  };
  /** What a picture of the screen shows, from a model that can see. */
  const look = async (question) => {
    const data = await stage.away(() => window.parallxElectron.optionalBridges.invoke('input:picture')); let text = '';
    for await (const c of api.lm.sendChatRequest(model, [{ role: 'user', content: `This is a picture of an app's window. ${question}\nSay only what you can see, plainly and exactly: where it is and what is wrong or right with it.`, images: [{ data, mimeType: 'image/png' }] }], { think: false, engine: { label: 'Autopilot' } }, over.signal)) if (c?.content) text += c.content;
    return text.trim();
  };
  const orStop = (p) => Promise.race([p, new Promise((_, no) => over.signal.addEventListener('abort', () => no(new Error(STOPPED)), { once: true }))]);
  const did = [], lost = []; let spoke = Date.now();
  const kept = (r) => { runs.unshift({ job, when: new Date().toISOString(), model, ...r }); runs.length = Math.min(runs.length, 5); return r; };
  try {
    return kept(await orStop(pilot(job, {
      did, lost,
      gate, read, think, ...(sees ? { look } : {}),
      // Aloud too, now and then, in a conversation: someone talking hears what it is doing.
      show: ({ thought }) => { stage.say(thought); if (thought && Date.now() - spoke > 9_000) { spoke = Date.now(); void api.commands.executeCommand('speech.say', thought); } },
      act: async (screen, step) => {
        const item = screen.items.find((i) => i.n === Number(step.target));
        await stage.goTo(step.action === 'key' || step.action === 'scroll' ? null : item?.at); await gate();
        const done = await stage.through(async () => { const r = await act(screen, step, () => readScreen(document, { gestures: api.ui.gesturesOf, drawing: api.ui.drawingOf })); await settled(document); return r; });
        stage.rest(); return done;
      },
      confirm: (ask) => { void api.commands.executeCommand('speech.say', `${ask.question} ${ask.why}`); return stage.ask(ask); }, // aloud too, for someone not looking
      answer: async (question) => { stage.say(question); return api.window.showInputBox({ prompt: question, placeholder: 'Your answer' }); },
    })));
  } catch (err) {
    if (over.signal.aborted) return kept({ ok: false, said: STOPPED, steps: did, lost, stopped: true });
    return kept({ ok: false, said: `It could not go on: ${err?.message ?? err}`, steps: did, lost });
  } finally { endWatch(); stage.close(); current = null; signal?.removeEventListener?.('abort', stop); }
}

const short = (t, n) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
/** For the chat: what was done, what it was thinking at each step and what came of it, so a run that failed is explained by what happened and not by a guess. */
export const report = (r) => [`${r.ok ? 'Done' : 'Not done'}: ${r.said}`,
  r.notes?.length && `What it noted:\n${r.notes.map((n) => `- ${n}`).join('\n')}`,
  !r.ok && r.read?.length && `What it read on the page:\n${short(r.read.join(' / '), 4000)}`,
  `Each step, why, and what came of it:\n${r.steps.map((s, i) => `${i + 1}. ${s.did}${s.thought ? ` (it thought: "${short(s.thought, 140)}")` : ''}${s.came ? ` → ${short(s.came, 140)}` : ''}`).join('\n') || 'nothing'}`,
  !r.ok && !r.stopped && 'autopilot_last_run shows any step in full: the screen as it was read and the whole of its reasoning.'].filter(Boolean).join('\n\n');
/** One step of a run in full. */
export const stepReport = (r, n) => { const s = r.steps[n - 1]; return s ? `Job: ${r.job}\nStep ${n} of ${r.steps.length}: ${s.did}\nIt thought: ${s.thought ?? 'nothing said'}\n${s.reasoning ? `Its reasoning:\n${s.reasoning}\n` : ''}What came of it: ${s.came ?? ''}\n\nThe screen as it read it before the step:\n${s.screen ?? 'not kept'}` : `That run has ${r.steps.length} steps.`; };

export function activate(api, context) {
  const on = (d) => context.subscriptions.push(d);
  on(api.commands.registerCommand('autopilot.doJob', async (given) => {
    const job = typeof given === 'string' ? given : await api.window.showInputBox({ prompt: 'What should Autopilot do?', placeholder: 'For example: add a task to call the dentist on Friday' });
    if (!job?.trim()) return null;
    const r = await run(api, job.trim());
    if (typeof given !== 'string') { if (r.ok) void api.window.showInformationMessage(`Autopilot is done. ${r.said}`); else if (!r.stopped) void api.window.showWarningMessage(`Autopilot stopped. ${r.said}`); }
    return r;
  }));
  // What the bar's buttons run, and a spoken word can: each does nothing when there is nothing to do it to, and says so.
  for (const [name, does] of [['stop', () => (current ? (current.stop(), true) : false)], ['takeOver', () => (current ? (current.takeOver(), true) : false)], ['handBack', () => (current ? (current.handBack(), true) : false)], ['yes', () => !!current?.answer(true)], ['no', () => !!current?.answer(false)]]) on(api.commands.registerCommand(`autopilot.${name}`, does));
  // For the probes that prove the reader and the hands.
  on(api.commands.registerCommand('autopilot.readScreen', () => readScreen(document, { gestures: api.ui.gesturesOf, drawing: api.ui.drawingOf })));
  on(api.commands.registerCommand('autopilot.act', async (step) => { const r = await act(readScreen(document, { gestures: api.ui.gesturesOf, drawing: api.ui.drawingOf }), step); await settled(document); return r; }));
  on(api.chat.registerTool('autopilot_run', {
    description: 'Work Parallx for the person by pressing, typing and scrolling on screen, the way they would, while they watch. It can also read a page to its end and, with a model that sees, look at how the screen looks. Use it when they ask you to do something in the app and no other tool does it. Give the whole job in one go, in plain words, with every name, date and text it needs.',
    parameters: { type: 'object', properties: { job: { type: 'string', description: 'What to do, in plain words, with everything needed to do it.' } }, required: ['job'] },
    alwaysLoad: true, profiles: ['standard'], // it stands in for whatever has no tool, for small models too
    requiresConfirmation: false, // the person asked and watches; what cannot be undone is asked about as it comes (caution.js)
    handler: async (args, token) => {
      const job = String(args.job ?? '').trim(); if (!job) return { content: 'Give the job.', isError: true };
      const ctl = new AbortController(); const sub = token?.onCancellationRequested?.(() => ctl.abort());
      try { const r = await run(api, job, { signal: ctl.signal }); return { content: report(r), isError: !r.ok }; } finally { sub?.dispose?.(); }
    },
  }));
  on(api.chat.registerTool('autopilot_last_run', {
    description: 'What Autopilot was thinking in its last job: each step, why it was taken and what came of it. Give a step number for that step in full, with the screen as it was read. Use it to find out why a job failed, before trying again or explaining it.',
    parameters: { type: 'object', properties: { step: { type: 'number', description: 'A step to see in full.' } } }, requiresConfirmation: false,
    handler: async (args) => { const r = runs[0]; return { content: r ? (Number(args.step) ? stepReport(r, Number(args.step)) : `Job: ${r.job}\n${report(r)}`) : 'Autopilot has done no job since Parallx was opened.' }; },
  }));
  on({ dispose: () => current?.stop() });
}

export function deactivate() {}
