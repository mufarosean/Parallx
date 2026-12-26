// main.js — Voice: speak instead of typing, and hear the answer
// (docs/master-list/voice-both-ways-local.md).
//
// Two buttons beside Send. The microphone (Ctrl+Shift+Space) writes what is
// said in the chat box as it is said (live.js) and, once it is stopped, puts
// right what a second, more careful listener heard better (hear.js); Escape puts back what
// was there. Talk (Ctrl+Alt+Space) is a conversation (talk.js). The Listen
// From the Start setting begins one without a hand, for when it is called by
// name.

import { LISTENING, appRunner, createListener } from './hear.js';
import { STREAMING, createLive } from './live.js';
import { microphoneTrouble, openMicrophone } from './microphone.js';
import { SPEAKING, createMouth, createSpeaker } from './speak.js';
import { createTalk } from './talk.js';
import { phonemize } from './vendor/phonemizer.js';
import { VOICES } from './vendor/voices.js';

const IDLE = { icon: 'mic', title: 'Speak (Ctrl+Shift+Space)' }, ON = { icon: 'square', title: 'Stop Listening', active: true };
const TALK = { off: { icon: 'audio-lines', title: 'Talk (Ctrl+Alt+Space)' }, listening: { icon: 'audio-lines', title: 'Listening. Press to End', active: true }, thinking: { icon: 'loader', title: 'Thinking. Press to End', active: true }, speaking: { icon: 'volume-2', title: 'Speaking. Press to End', active: true } };
const invoke = (...a) => window.parallxElectron.optionalBridges.invoke(...a);
const size = (list) => Math.round(list.reduce((n, m) => n + m.bytes, 0) / 1e6);

export function activate(api, context) {
  const keep = (d) => { context.subscriptions.push(d); return d; };
  const setting = (name) => api.workspace.getConfiguration('voice').get(name);
  const trouble = (what) => void api.window.showErrorMessage(typeof what === 'string' ? what : microphoneTrouble(what));
  const live = createLive(appRunner(invoke, 'hear')), listen = createListener(appRunner(invoke, 'check')), speakRun = appRunner(invoke, 'speak');
  const dictateButton = keep(api.chat.registerInputAction({ id: 'voice.speak', ...IDLE, command: 'voice.dictate' }));
  const talkButton = keep(api.chat.registerInputAction({ id: 'voice.talk', ...TALK.off, command: 'voice.talk' }));

  // ── What it needs is fetched once, when the person says so ──
  let fetching = null;
  const missing = async (list) => { const out = []; for (const m of list) if (!(await invoke('models:status', m))?.present) out.push(m); return out; };
  async function setUp(list, { ask = true } = {}) {
    if (fetching) { await fetching; }
    const need = await missing(list); if (!need.length) return true; if (!ask) return false;
    const yes = { title: `Download ${size(need)} MB` };
    const said = await api.window.showInformationMessage(`Voice needs ${need.some((m) => LISTENING.includes(m) || STREAMING.includes(m)) ? 'its listener' : 'its voice'}, ${size(need)} MB, fetched once. After that everything said stays on this computer.`, yes, { title: 'Not Now' });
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
  let now = null;
  async function startDictating(box) {
    if (!(await setUp([...STREAMING, ...LISTENING]))) return;
    const wasTalking = talk.on(); talk.stop();
    const before = box.getText(), lead = before && !/\s$/.test(before) ? `${before} ` : before;
    const job = now = { box, before, lead, put: before, mic: null, wasTalking, hears: null };
    const put = (text) => { if (box.getText() !== job.put) return false; job.put = text; box.setText(text); return true; }; job.putText = put;
    // Lit at once: the sound is kept from the first moment, whether or not the listener is loaded yet.
    dictateButton.update(ON); job.hears = live.begin((text) => { if (now === job && text) put(lead + text); });
    try { job.mic = await openMicrophone((level) => { const l = Math.round(level * 10) / 10; if (now === job && l !== job.level) { job.level = l; dictateButton.update({ ...ON, level: l }); } }, (block) => job.hears.hear(block)); } catch (err) { if (now === job) now = null; dictateButton.update(IDLE); trouble(err); return; }
    if (now !== job) job.mic.stop(); // stopped before it had opened
  }
  async function stopDictating(keepWords = true) {
    const job = now; if (!job) return; now = null; dictateButton.update(IDLE);
    const sound = job.mic?.sound(), spoken = job.mic?.spoken(); job.mic?.stop();
    if (!keepWords) { job.hears.drop(); job.box.setText(job.before); return; }
    if (job.wasTalking) void handsFree();
    try {
      const text = await job.hears.end(); if (text) job.putText(job.lead + text);
      if (!text && !spoken) { void api.window.showInformationMessage('Nothing was heard. Check that the right microphone is on.'); return; }
      // The careful listener hears all of it at once, which the live one cannot: its words replace the live ones unless they were touched or sent meanwhile.
      const better = sound?.length ? await listen(sound).catch(() => '') : ''; if (better && job.box.getText() === job.put) job.putText(job.lead + better);
    } catch (err) { trouble(`What you said could not be written: ${err?.message ?? err}`); }
  }

  // ── Talk: a conversation ──
  const make = async (sentence) => {
    const id = VOICES[setting('voice')] ? setting('voice') : 'af_heart';
    return (make.speaker ??= createSpeaker(speakRun, phonemize))(sentence, VOICES[id], id.startsWith('b') ? 'en' : 'en-us', Number(setting('speed')) || 1);
  };
  const boxNow = async () => { let box = api.chat.currentInput(); if (!box) { await api.commands.executeCommand('chat.show'); for (let i = 0; i < 20 && !(box = api.chat.currentInput()); i++) await new Promise((r) => setTimeout(r, 100)); } if (!box) throw new Error('The chat is not open.'); return box; };
  const talk = createTalk({
    openMic: openMicrophone, live, mouth: createMouth(make), trouble,
    spoken: () => api.commands.executeCommand('commands.spoken'),
    run: (id) => api.commands.executeCommand(id).catch(() => false),
    show: (text) => { const box = api.chat.currentInput(); if (box) box.setText(text); },
    send: async (text) => { const box = await boxNow(); box.setText(text); box.send(); },
    onState: (state, level) => talkButton.update({ ...TALK[state], level }),
    reads: () => setting('speakAnswers') || 'spoken',
  });
  /** Its voice is loaded while the first question is being asked. */
  async function begin(how) { if (await talk.start(how)) void make('Yes.').catch(() => {}); }
  async function toggleTalk() {
    if (talk.on()) { talk.stop(); return; }
    if (now) await stopDictating();
    if (await setUp([...STREAMING, ...SPEAKING])) await begin();
  }
  /** By itself when Parallx opens, if that was asked for and what it needs is here. */
  async function handsFree() { if (setting('handsFree') && !now && await setUp([...STREAMING, ...SPEAKING], { ask: false })) await begin({ needsName: true }); }

  const onKey = (e) => { if (e.key === 'Escape' && now) { e.preventDefault(); e.stopPropagation(); void stopDictating(false); } };
  window.addEventListener('keydown', onKey, true);
  keep({ dispose: () => { window.removeEventListener('keydown', onKey, true); void stopDictating(false); talk.stop(); } });
  keep(api.chat.onDidWrite(({ text }) => talk.answer(text, false)));
  keep(api.chat.onDidAnswer(({ text }) => talk.answer(text, true)));
  void api.commands.executeCommand('speech.setSpeaker', (text) => talk.say(text)).then((d) => { if (d) keep(d); });
  keep(api.workspace.onDidChangeConfiguration(async () => { if (setting('handsFree')) { if (!talk.on() && await setUp([...STREAMING, ...SPEAKING])) void handsFree(); } }));

  keep(api.commands.registerCommand('voice.dictate', async () => { if (now) await stopDictating(); else await startDictating(await boxNow()); }));
  keep(api.commands.registerCommand('voice.talk', toggleTalk));
  keep(api.commands.registerCommand('voice.quiet', () => mouthQuiet()));
  const mouthQuiet = () => talk.state() === 'speaking' && (talk.hush(), true);
  keep(api.commands.registerCommand('voice.setUp', () => setUp([...STREAMING, ...LISTENING, ...SPEAKING])));
  void handsFree();
  // Loaded a little after Parallx opens, so the first word is not kept waiting.
  const early = setTimeout(async () => { if (!(await missing(STREAMING)).length) await live.warm().catch(() => {}); }, 4_000); keep({ dispose: () => clearTimeout(early) });
}

export function deactivate() {}
