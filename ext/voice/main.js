// main.js — Voice: speak, and it is written in the chat box
// (docs/master-list/voice-both-ways-local.md).
//
// A button beside Send, and Ctrl+Shift+Space. Pressed, it listens and the
// words appear as they are said; pressed again, it stops and leaves them to
// be read before they are sent. Escape stops and puts back what was there.

import { LISTENING, appRunner, createListener } from './hear.js';
import { microphoneTrouble, openMicrophone } from './microphone.js';

const IDLE = { icon: 'mic', title: 'Speak (Ctrl+Shift+Space)' }, ON = { icon: 'square', title: 'Stop Listening', active: true }, WRITING = { icon: 'loader', title: 'Writing What You Said…', active: true };
const invoke = (...a) => window.parallxElectron.optionalBridges.invoke(...a);
const megabytes = Math.round(LISTENING.reduce((n, m) => n + m.bytes, 0) / 1e6);

export function activate(api, context) {
  const keep = (d) => { context.subscriptions.push(d); return d; };
  const listen = createListener(appRunner(invoke));
  const button = keep(api.chat.registerInputAction({ id: 'voice.speak', ...IDLE, command: 'voice.dictate' }));
  let now = null, opening = false, fetching = null;

  const ready = async () => { for (const m of LISTENING) if (!(await invoke('models:status', m))?.present) return false; return true; };

  /** The listener is fetched once, when the person says so. */
  async function setUp() {
    if (fetching) return fetching;
    if (await ready()) return true;
    const yes = { title: `Download ${megabytes} MB` };
    const said = await api.window.showInformationMessage(`Voice needs its listener, ${megabytes} MB, fetched once. After that what you say stays on this computer.`, yes, { title: 'Not Now' });
    if (said?.title !== yes.title) return false;
    fetching = (async () => {
      button.update({ icon: 'loader', title: 'Fetching the Listener…', active: true });
      try {
        for (const m of LISTENING) { const r = await invoke('models:download', m); if (!r?.ok) { void api.window.showErrorMessage(`The listener was not fetched: ${r?.error ?? 'the download stopped'}`); return false; } }
        void api.window.showInformationMessage('Voice is ready. Press the microphone and speak.'); return true;
      } finally { fetching = null; button.update(IDLE); }
    })();
    return fetching;
  }

  async function start(box) {
    if (opening || !(await setUp())) return;
    opening = true;
    const before = box.getText(), lead = before && !/\s$/.test(before) ? `${before} ` : before, over = new AbortController();
    let mic; try { mic = await openMicrophone((level) => { if (now?.mic === mic) button.update({ ...ON, level }); }); } catch (err) { void api.window.showErrorMessage(microphoneTrouble(err)); return; } finally { opening = false; }
    const job = now = { box, before, lead, mic, over, busy: null };
    button.update(ON);
    // The words so far, again and again while they are being said: a second of speech takes a small part of one to write.
    const draft = async () => { while (now === job && !over.signal.aborted) { const from = Date.now(), n = mic.seconds(); if (n > .6 && n < 40 && mic.spoken()) { const text = await listen(mic.sound(), over.signal).catch(() => ''); if (now === job && text) box.setText(lead + text); } await new Promise((r) => setTimeout(r, Math.max(500, (Date.now() - from) * 1.5))); } };
    job.busy = draft();
  }

  async function stop(keepWords = true) {
    const job = now; if (!job) return; now = null;
    const sound = job.mic.sound(); job.mic.stop(); job.over.abort();
    if (!keepWords) { job.box.setText(job.before); button.update(IDLE); return; }
    button.update(WRITING); await job.busy;
    try { const text = job.mic.spoken() ? await listen(sound) : ''; job.box.setText(text ? job.lead + text : job.before); if (!text) void api.window.showInformationMessage('Nothing was heard. Check that the right microphone is on.'); } catch (err) { void api.window.showErrorMessage(`What you said could not be written: ${err?.message ?? err}`); } finally { button.update(IDLE); }
  }

  const toggle = (box) => (now ? stop() : start(box));
  const onKey = (e) => { if (e.key === 'Escape' && now) { e.preventDefault(); e.stopPropagation(); void stop(false); } };
  window.addEventListener('keydown', onKey, true);
  keep({ dispose: () => { window.removeEventListener('keydown', onKey, true); void stop(false); } });

  keep(api.commands.registerCommand('voice.dictate', async () => {
    if (!now && !api.chat.currentInput()) await api.commands.executeCommand('chat.show');
    const box = api.chat.currentInput(); if (now || box) await toggle(box);
  }));
  keep(api.commands.registerCommand('voice.setUp', () => setUp()));
}

export function deactivate() {}
