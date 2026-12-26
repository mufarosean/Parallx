// main.js — Voice: speak instead of typing, and hear the answer
// (docs/master-list/voice-both-ways-local.md).
//
// Two buttons beside Send. The microphone (Ctrl+Shift+Space) writes what is
// said in the chat box, to be read before it is sent; Escape puts back what
// was there. Talk (Ctrl+Alt+Space) is a conversation (talk.js). The Listen
// From the Start setting begins one without a hand, for when it is called by
// name.

import { LISTENING, appRunner, createListener } from './hear.js';
import { microphoneTrouble, openMicrophone } from './microphone.js';
import { SPEAKING, createMouth, createSpeaker } from './speak.js';
import { createTalk } from './talk.js';
import { phonemize } from './vendor/phonemizer.js';
import { VOICES } from './vendor/voices.js';

const IDLE = { icon: 'mic', title: 'Speak (Ctrl+Shift+Space)' }, ON = { icon: 'square', title: 'Stop Listening', active: true }, WRITING = { icon: 'loader', title: 'Writing What You Said…', active: true };
const TALK = { off: { icon: 'audio-lines', title: 'Talk (Ctrl+Alt+Space)' }, listening: { icon: 'audio-lines', title: 'Listening. Press to End', active: true }, thinking: { icon: 'loader', title: 'Thinking. Press to End', active: true }, speaking: { icon: 'volume-2', title: 'Speaking. Press to End', active: true } };
const invoke = (...a) => window.parallxElectron.optionalBridges.invoke(...a);
const size = (list) => Math.round(list.reduce((n, m) => n + m.bytes, 0) / 1e6);

export function activate(api, context) {
  const keep = (d) => { context.subscriptions.push(d); return d; };
  const setting = (name) => api.workspace.getConfiguration('voice').get(name);
  const trouble = (what) => void api.window.showErrorMessage(typeof what === 'string' ? what : microphoneTrouble(what));
  const run = appRunner(invoke), listen = createListener(run);
  const dictateButton = keep(api.chat.registerInputAction({ id: 'voice.speak', ...IDLE, command: 'voice.dictate' }));
  const talkButton = keep(api.chat.registerInputAction({ id: 'voice.talk', ...TALK.off, command: 'voice.talk' }));

  // ── What it needs is fetched once, when the person says so ──
  let fetching = null;
  const missing = async (list) => { const out = []; for (const m of list) if (!(await invoke('models:status', m))?.present) out.push(m); return out; };
  async function setUp(list, { ask = true } = {}) {
    if (fetching) { await fetching; }
    const need = await missing(list); if (!need.length) return true; if (!ask) return false;
    const yes = { title: `Download ${size(need)} MB` };
    const said = await api.window.showInformationMessage(`Voice needs ${need.some((m) => LISTENING.includes(m)) ? 'its listener' : 'its voice'}, ${size(need)} MB, fetched once. After that everything said stays on this computer.`, yes, { title: 'Not Now' });
    if (said?.title !== yes.title) return false;
    fetching = (async () => {
      dictateButton.update({ icon: 'loader', title: 'Fetching What Voice Needs…', active: true });
      try {
        for (const m of need) { const r = await invoke('models:download', m); if (!r?.ok) { trouble(`Voice was not set up: ${r?.error ?? 'the download stopped'}`); return false; } }
        return true;
      } finally { fetching = null; dictateButton.update(IDLE); }
    })();
    return fetching;
  }

  // ── The microphone: words into the box ──
  let now = null, opening = false;
  async function startDictating(box) {
    if (opening || !(await setUp(LISTENING))) return;
    opening = true; const wasTalking = talk.on(); talk.stop();
    const before = box.getText(), lead = before && !/\s$/.test(before) ? `${before} ` : before, over = new AbortController();
    let mic; try { mic = await openMicrophone((level) => { if (now?.mic === mic) dictateButton.update({ ...ON, level }); }); } catch (err) { trouble(err); return; } finally { opening = false; }
    const job = now = { box, before, lead, mic, over, busy: null, wasTalking };
    dictateButton.update(ON);
    // The words so far, again and again while they are being said: a second of speech takes a small part of one to write.
    const draft = async () => { while (now === job && !over.signal.aborted) { const from = Date.now(), n = mic.seconds(); if (n > .6 && n < 40 && mic.spoken()) { const text = await listen(mic.sound(), over.signal).catch(() => ''); if (now === job && text) box.setText(lead + text); } await new Promise((r) => setTimeout(r, Math.max(500, (Date.now() - from) * 1.5))); } };
    job.busy = draft();
  }
  async function stopDictating(keepWords = true) {
    const job = now; if (!job) return; now = null;
    const sound = job.mic.sound(), spoken = job.mic.spoken(); job.mic.stop(); job.over.abort();
    if (!keepWords) { job.box.setText(job.before); dictateButton.update(IDLE); return; }
    dictateButton.update(WRITING); await job.busy;
    try { const text = spoken ? await listen(sound) : ''; job.box.setText(text ? job.lead + text : job.before); if (!text) void api.window.showInformationMessage('Nothing was heard. Check that the right microphone is on.'); } catch (err) { trouble(`What you said could not be written: ${err?.message ?? err}`); } finally { dictateButton.update(IDLE); }
    if (job.wasTalking) void handsFree();
  }

  // ── Talk: a conversation ──
  const make = async (sentence) => {
    const id = VOICES[setting('voice')] ? setting('voice') : 'af_heart';
    return (make.speaker ??= createSpeaker(run, phonemize))(sentence, VOICES[id], id.startsWith('b') ? 'en' : 'en-us', Number(setting('speed')) || 1);
  };
  const boxNow = async () => { let box = api.chat.currentInput(); if (!box) { await api.commands.executeCommand('chat.show'); for (let i = 0; i < 20 && !(box = api.chat.currentInput()); i++) await new Promise((r) => setTimeout(r, 100)); } if (!box) throw new Error('The chat is not open.'); return box; };
  const talk = createTalk({
    openMic: openMicrophone, listen, mouth: createMouth(make), trouble,
    spoken: () => api.commands.executeCommand('commands.spoken'),
    run: (id) => api.commands.executeCommand(id).catch(() => false),
    send: async (text) => { const box = await boxNow(); box.setText(text); box.send(); },
    onState: (state, level) => talkButton.update({ ...TALK[state], level }),
    reads: () => setting('speakAnswers') || 'spoken',
  });
  async function toggleTalk() {
    if (talk.on()) { talk.stop(); return; }
    if (now) await stopDictating();
    if (await setUp([...LISTENING, ...SPEAKING])) await talk.start();
  }
  /** By itself when Parallx opens, if that was asked for and what it needs is here. */
  async function handsFree() { if (setting('handsFree') && !now && await setUp([...LISTENING, ...SPEAKING], { ask: false })) await talk.start({ needsName: true }); }

  const onKey = (e) => { if (e.key === 'Escape' && now) { e.preventDefault(); e.stopPropagation(); void stopDictating(false); } };
  window.addEventListener('keydown', onKey, true);
  keep({ dispose: () => { window.removeEventListener('keydown', onKey, true); void stopDictating(false); talk.stop(); } });
  keep(api.chat.onDidAnswer(({ text }) => talk.answered(text)));
  void api.commands.executeCommand('speech.setSpeaker', (text) => talk.say(text)).then((d) => { if (d) keep(d); });
  keep(api.workspace.onDidChangeConfiguration(async () => { if (setting('handsFree')) { if (!talk.on() && await setUp([...LISTENING, ...SPEAKING])) void handsFree(); } }));

  keep(api.commands.registerCommand('voice.dictate', async () => { if (now) await stopDictating(); else await startDictating(await boxNow()); }));
  keep(api.commands.registerCommand('voice.talk', toggleTalk));
  keep(api.commands.registerCommand('voice.quiet', () => mouthQuiet()));
  const mouthQuiet = () => talk.state() === 'speaking' && (talk.hush(), true);
  keep(api.commands.registerCommand('voice.setUp', () => setUp([...LISTENING, ...SPEAKING])));
  void handsFree();
}

export function deactivate() {}
