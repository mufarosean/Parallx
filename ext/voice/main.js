// main.js — Voice: speak instead of typing, and hear the answer
// (docs/master-list/voice-both-ways-local.md).
//
// Two buttons beside Send. The microphone (Ctrl+Shift+Space) writes what is
// said in the chat box as it is said, and puts it right as it goes
// (writer.js); Escape puts back what was there. Talk (Ctrl+Alt+Space) is a conversation (talk.js). The Listen
// From the Start setting begins one without a hand, for when it is called by
// name.

import { LISTENING, appRunner, createListener } from './hear.js';
import { STREAMING, createLive } from './live.js';
import { microphoneTrouble, openMicrophone } from './microphone.js';
import { POCKET, createPocket } from './pocket.js';
import { createMouth, asSaid } from './speak.js';
import { createTalk } from './talk.js';
import { createWriter } from './writer.js';
import { TURNS, createTurns } from './turn.js';
import { VOICES } from './voices.js';

const IDLE = { icon: 'mic', title: 'Speak (Ctrl+Shift+Space)' }, ON = { icon: 'square', title: 'Stop Listening', active: true }, GETTING_READY = { icon: 'loader', title: 'Getting Ready. Keep Talking, or Press to Stop', active: true };
const TALK = { off: { icon: 'audio-lines', title: 'Talk (Ctrl+Alt+Space)' }, listening: { icon: 'audio-lines', title: 'Listening. Press to End', active: true }, thinking: { icon: 'loader', title: 'Thinking. Press to End', active: true }, speaking: { icon: 'volume-2', title: 'Speaking. Press to End', active: true } };
const invoke = (...a) => window.parallxElectron.optionalBridges.invoke(...a);
const size = (list) => Math.round(list.reduce((n, m) => n + m.bytes, 0) / 1e6);

export function activate(api, context) {
  const keep = (d) => { context.subscriptions.push(d); return d; };
  const setting = (name) => api.workspace.getConfiguration('voice').get(name);
  const trouble = (what) => void api.window.showErrorMessage(typeof what === 'string' ? what : microphoneTrouble(what));
  const cores = Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / 2))); // small steps, made often: more cores only wait on each other
  const live = createLive(appRunner(invoke, 'hear', cores)), listen = createListener(appRunner(invoke, 'check')), turns = createTurns(appRunner(invoke, 'turn', 1));
  const voiceNow = () => (VOICES[setting('voice')] ? setting('voice') : 'eve'), SPEAKING = () => [...POCKET, VOICES[voiceNow()]], TALKING = () => [...STREAMING, ...TURNS, ...SPEAKING()];
  const quickWriter = createWriter(live, null), writer = createWriter(live, listen); // words as they are said, given their full stops as they go
  const speaks = createPocket(appRunner(invoke, 'speak', cores), async (name) => { const r = await invoke('models:read', VOICES[name]); if (!r?.ok) throw new Error(r?.error || 'That voice is not here.'); return r.data; });
  const dictateButton = keep(api.chat.registerInputAction({ id: 'voice.speak', ...IDLE, command: 'voice.dictate' }));
  const talkButton = keep(api.chat.registerInputAction({ id: 'voice.talk', ...TALK.off, command: 'voice.talk' }));

  // ── What it needs is fetched once, when the person says so ──
  let fetching = null;
  const missing = async (list) => { const out = []; for (const m of list) if (!(await invoke('models:status', m))?.present) out.push(m); return out; };
  async function setUp(list, { ask = true } = {}) {
    if (fetching) { await fetching; }
    const need = await missing(list); if (!need.length) return true; if (!ask) return false;
    const yes = { title: `Download ${size(need)} MB` };
    const said = await api.window.showInformationMessage(`Voice needs ${need.some((m) => LISTENING.includes(m) || STREAMING.includes(m)) ? 'its listener' : POCKET.includes(need[0]) ? 'its voice' : 'a small addition'}, ${size(need)} MB, fetched once. After that everything said stays on this computer.`, yes, { title: 'Not Now' });
    if (said?.title !== yes.title) return false;
    fetching = (async () => {
      dictateButton.update({ icon: 'loader', title: 'Fetching What Voice Needs…', active: true });
      try {
        for (const m of need) { const r = await invoke('models:download', m); if (!r?.ok) { trouble(`Voice was not set up: ${r?.error ?? 'the download stopped'}`); return false; } }
        void live.warm().catch(() => {}); return true;
      } finally { fetching = null; dictateButton.update(IDLE); }
    })();
    return fetching;
  }

  // ── The microphone: words into the box ──
  let now = null, lastTime = null; // the last time someone dictated: when it was pressed, when the microphone opened, when words came
  async function startDictating(box) {
    if (!(await setUp([...STREAMING, ...LISTENING]))) return;
    const wasTalking = talk.on(); talk.stop();
    const before = box.getText(), lead = box.spaceFirst ? ' ' : before && !/\s$/.test(before) ? `${before} ` : before;
    const pressed = performance.now(), times = [], job = now = { box, before, lead, put: before, mic: null, wasTalking, hears: null };
    const put = (text) => { if (box.getText() !== job.put) return false; job.put = text; box.setText(text); return true; }; job.putText = put;
    void listen(new Float32Array(8_000)).catch(() => {}); // loaded while the first words are said
    // Lit at once: the sound is kept from the first moment, whether or not the listener is loaded yet.
    dictateButton.update(ON); job.hears = writer.begin((text) => { if (now === job && text) { times.push(performance.now()); if (!put(lead + text) && box.end) void stopDictating(); } }); lastTime = { times, pressed };
    try { job.mic = await openMicrophone((level) => { const l = Math.round(level * 10) / 10, look = live.pace() === null ? GETTING_READY : ON; if (now === job && (l !== job.level || look !== job.look)) { box.level?.(l); job.level = l; job.look = look; dictateButton.update({ ...look, level: l }); } }, (block) => job.hears.hear(block), { forget: true }); lastTime.open = performance.now(); } catch (err) { if (now === job) now = null; box.end?.(); dictateButton.update(IDLE); trouble(err); return; }
    if (now !== job) job.mic.stop(); // stopped before it had opened
  }
  async function stopDictating(keepWords = true) {
    const job = now; if (!job) return; now = null; dictateButton.update(IDLE);
    const spoken = job.mic?.spoken(); job.mic?.stop();
    if (!keepWords) { job.hears.drop(); job.box.setText(job.before); job.box.end?.(); return; }
    if (job.wasTalking) void handsFree();
    try {
      const text = await job.hears.end({ within: 1_500 }); if (text) job.putText(job.lead + text);
      if (!text && !spoken) { void api.window.showInformationMessage('Nothing was heard. Check that the right microphone is on.'); return; }
    } catch (err) { trouble(`What you said could not be written: ${err?.message ?? err}`); } finally { job.box.end?.(); }
  }

  // ── Talk: a conversation ──
  const make = (sentence, stopped) => speaks(asSaid(sentence), voiceNow(), { stopped });
  /** Its voice loaded and warm: the first thing it says is not kept waiting. */
  const warmVoice = async () => { for await (const s of make('Yes.', () => false)) if (s.length) break; };
  const boxNow = async () => { let box = api.chat.currentInput(); if (!box) { await api.commands.executeCommand('chat.show'); for (let i = 0; i < 20 && !(box = api.chat.currentInput()); i++) await new Promise((r) => setTimeout(r, 100)); } if (!box) throw new Error('The chat is not open.'); return box; };
  let careful = false; // the careful listener is here too (it comes with dictation): a conversation is written with it
  const talk = createTalk({
    openMic: openMicrophone, live: { begin: (onWords) => (careful ? writer : quickWriter).begin(onWords) }, turns, mouth: createMouth(make), trouble,
    patience: () => ({ short: 2, long: 8 })[setting('patience')] ?? 4,
    spoken: () => api.commands.executeCommand('commands.spoken'),
    run: (id) => api.commands.executeCommand(id).catch(() => false),
    show: (text) => { const box = api.chat.currentInput(); if (box) box.setText(text); },
    send: async (text, { joins }) => { const box = await boxNow(); box.setText(text); box.send({ spoken: setting('thinkFirst') ? 'careful' : 'quick', joins }); },
    hold: (words) => api.chat.currentInput()?.hold(words),
    onState: (state, level) => talkButton.update({ ...TALK[state], level }),
    reads: () => setting('speakAnswers') || 'spoken',
  });
  /** Its voice is loaded while the first question is being asked. */
  async function begin(how) { careful = !(await missing(LISTENING)).length; if (careful) void listen(new Float32Array(8_000)).catch(() => {}); if (await talk.start(how)) void warmVoice().catch(() => {}); }
  async function toggleTalk() {
    if (talk.on()) { talk.stop(); return; }
    if (now) await stopDictating();
    if (await setUp(TALKING())) await begin();
  }
  /** By itself when Parallx opens, if that was asked for and what it needs is here. */
  async function handsFree() { if (setting('handsFree') && !now && await setUp(TALKING(), { ask: false })) await begin({ needsName: true }); }

  const onKey = (e) => { if (e.key === 'Escape' && now) { e.preventDefault(); e.stopPropagation(); void stopDictating(false); } };
  window.addEventListener('keydown', onKey, true);
  keep({ dispose: () => { window.removeEventListener('keydown', onKey, true); void stopDictating(false); talk.dispose(); } });
  keep(api.chat.onDidWrite((a) => talk.answer(a, false)));
  keep(api.chat.onDidAnswer((a) => talk.answer(a, true)));
  void api.commands.executeCommand('speech.setSpeaker', (text) => talk.say(text)).then((d) => { if (d) keep(d); });
  keep(api.workspace.onDidChangeConfiguration(async () => { if (setting('handsFree')) { if (!talk.on() && await setUp(TALKING())) void handsFree(); } }));

  keep(api.commands.registerCommand('voice.dictate', async () => { if (now) await stopDictating(); else await startDictating(api.window.currentTextPlace?.() ?? await boxNow()); }));
  keep(api.commands.registerCommand('voice.talk', toggleTalk));
  keep(api.commands.registerCommand('voice.quiet', () => mouthQuiet()));
  const mouthQuiet = () => (talk.state() === 'speaking' ? (talk.hush(), true) : talk.justHushed());
  keep(api.commands.registerCommand('voice.setUp', () => setUp([...LISTENING, ...TALKING()])));
  // Picked in Settings, a voice is heard at once.
  let last = voiceNow();
  keep(api.workspace.onDidChangeConfiguration(async () => { if (voiceNow() === last) return; last = voiceNow(); if (await setUp(SPEAKING())) await createMouth(make).say(['Hi. This is how I sound.']).catch(trouble); }));
  // Measured where it runs, since that decides whether words keep up with the speaker.
  keep(api.commands.registerCommand('voice.check', async () => {
    if (!(await setUp([...LISTENING, ...TALKING()]))) return null;
    const t0 = performance.now(); await live.warm(); const ready = Math.round(performance.now() - t0), s = live.begin(); s.hear(new Float32Array(16_000 * 4)); await s.end();
    const step = live.pace(), t1 = performance.now(); let first = 0, made = 0; for await (const x of make('This is how quickly I can speak on this computer.', () => false)) { first ||= Math.round(performance.now() - t1); made += x.length / 24_000; }
    const speed = made / ((performance.now() - t1) / 1000);
    const l = lastTime, own = l?.open && l.times.length ? ` When you last dictated, the microphone opened after ${Math.round(l.open - l.pressed)} ms and the first words came ${Math.round(l.times[0] - l.open)} ms later.` : '';
    void api.window.showInformationMessage(`Listening: ${step} ms for each 160 ms of speech${step > 150 ? ', too slow to keep up with you' : ', it keeps up'}. Ready in ${ready} ms. Its voice begins after ${first} ms and is made ${speed.toFixed(1)} times as fast as it is heard.${own}`);
    return { step, ready, first, speed };
  }));
  void handsFree();
  // Loaded a little after Parallx opens, so the first word is not kept waiting.
  const early = setTimeout(async () => { if (!(await missing(STREAMING)).length) await live.warm().catch(() => {}); }, 1_500); keep({ dispose: () => clearTimeout(early) });
}

export function deactivate() {}
