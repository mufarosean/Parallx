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
  const think = async (messages, format, { loose = false } = {}) => { // loose: it is stuck, so let it try something less likely
    let text = '';
    for await (const c of api.lm.sendChatRequest(model, messages, { format, think: false, temperature: loose ? .7 : 0, engine: { label: 'Autopilot' } }, over.signal)) if (c?.content) text += c.content;
    return api.lm.parseJson(text);
  };
  const orStop = (p) => Promise.race([p, new Promise((_, no) => over.signal.addEventListener('abort', () => no(new Error(STOPPED)), { once: true }))]);
  const did = [], lost = [];
  try {
    return await orStop(pilot(job, {
      did, lost,
      gate, read, think,
      show: ({ thought }) => stage.say(thought),
      act: async (screen, step) => {
        const item = screen.items.find((i) => i.n === Number(step.target));
        await stage.goTo(step.action === 'key' || step.action === 'scroll' ? null : item?.at); await gate();
        const done = await stage.through(async () => { const r = await act(screen, step, () => readScreen(document, { gestures: api.ui.gesturesOf, drawing: api.ui.drawingOf })); await settled(document); return r; });
        stage.rest(); return done;
      },
      confirm: (ask) => { void api.commands.executeCommand('speech.say', `${ask.question} ${ask.why}`); return stage.ask(ask); }, // aloud too, for someone not looking
      answer: async (question) => { stage.say(question); return api.window.showInputBox({ prompt: question, placeholder: 'Your answer' }); },
    }));
  } catch (err) {
    if (over.signal.aborted) return { ok: false, said: STOPPED, steps: did, lost, stopped: true };
    return { ok: false, said: `It could not go on: ${err?.message ?? err}`, steps: did, lost };
  } finally { endWatch(); stage.close(); current = null; signal?.removeEventListener?.('abort', stop); }
}

const report = (r) => `${r.ok ? 'Done' : 'Not done'}: ${r.said}\n\nWhat it did:\n${r.steps.map((s, i) => `${i + 1}. ${s.did}`).join('\n') || 'nothing'}`;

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
    description: 'Work Parallx for the person by pressing, typing and scrolling on screen, the way they would, while they watch. Use it when they ask you to do something in the app and no other tool does it. Give the whole job in one go, in plain words, with every name, date and text it needs.',
    parameters: { type: 'object', properties: { job: { type: 'string', description: 'What to do, in plain words, with everything needed to do it.' } }, required: ['job'] },
    alwaysLoad: true, profiles: ['standard'], // it stands in for whatever has no tool, for small models too
    requiresConfirmation: false, // the person asked and watches; what cannot be undone is asked about as it comes (caution.js)
    handler: async (args, token) => {
      const job = String(args.job ?? '').trim(); if (!job) return { content: 'Give the job.', isError: true };
      const ctl = new AbortController(); const sub = token?.onCancellationRequested?.(() => ctl.abort());
      try { const r = await run(api, job, { signal: ctl.signal }); return { content: report(r), isError: !r.ok }; } finally { sub?.dispose?.(); }
    },
  }));
  on({ dispose: () => current?.stop() });
}

export function deactivate() {}
