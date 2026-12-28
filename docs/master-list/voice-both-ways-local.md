# Voice, both ways, local (after the surfaces are polished)

**His words:** "I do have interest in adding voice, just not quite yet. I
feel like I need to improve the surfaces a bit more, make the app feel
more polished before going to voice."

**Words stay as written (2026-12-28).** His words: the new dictation "changes
sentences after user has stopped. And it rewrites words and completely changes
the meaning of a sentence."
- The careful listener put its own words in place of the live ones at every
  pause and again after Stop. It now gives full stops, commas and capitals
  only (`punctuate`, `ext/voice/writer.js`), in dictation and in Talk.
- After Stop: the word being said is finished, the last marks go in, and
  nothing changes after about a second and a half.
- Measured with the real listeners, two recordings of 25 s: 6 and 16 rewrites
  of words on screen before, none after.
- The price: a word the live listener mishears stays.
- *Checked afterwards, on his question whether this was researched* (it had
  not been). Wrong words, real listeners, not his voice: 44 clips of phone
  calls (345 words), live 62, careful 73; 32 of volunteers reading (248
  words), live 28, careful 20; one audiobook reader (261 words), live 17,
  careful 8. The careful one is no safer on natural talk, and it invents:
  "not able to fulfill in Q4" became "not able to complete initial thoughts".
- Its full stops are worth having: 27 sentences run together, the live one
  ended 14, the live words with the careful one's marks 21.
- *What a product does.* OpenWhispr ships the same live listener and "commits
  the streamed text the moment you stop (no second decode" (its 1.7.6 release
  notes, read through a search). Apple's speech API does replace rough words
  with better ones, only when an app asks for it (WWDC25, session 277, the same way).
- *A longer look ahead, set aside.* The same listener in 0.56 s steps, the
  one OpenWhispr lists: NVIDIA's card gives 7.07% wrong against 7.67% at
  0.16 s; here 87 against 90 of 593 words, for half the processor time. Words
  would come about 0.4 s later, and lag was his first complaint.
- Not read (blocked here): Superwhisper, Wispr Flow, Microsoft's voice typing
  page, Google's study of captions that change.
- `voice-dictate-probe` now fails if a written word changes. The unit test of
  `covers` changed with what it does.

**Sentences while he dictates (2026-12-27).** His words: "the new way of
dictating does not end sentences. It just goes on and on. It streams fine,
but the writing is one long sentence."
- The live listener hears no further than the word it is on, so talk that
  runs on gets few full stops; the careful one, which puts them in, only ran
  when dictation stopped. It now runs at every small pause, and every five
  seconds without one, over what was said since the last settled sentence
  (`ext/voice/writer.js`). Finished sentences are not heard again, so a long
  dictation stays quick and stopping waits only for the last of it.
- No ums (his yes, 2026-12-27): um, uh and er are left out of what is written,
  here and in Talk. Ending on one still tells Talk he has more to say.
- Talk is written the same way once dictation's listener has been fetched.

**How it talks (2026-12-27).** His words: "I like Eve, my issue is that the
cadence and the way it talks does not feel natural … it is when it is reading,
it sounds robotic in the way it talks. Not like how you talk or ChatGPT."
- Read from a real model's spoken answers: the voice was given reports to
  read ("I'm about to summarize the upcoming events for this week. The tools
  returned the following events"). The rule for spoken turns now shows how
  people talk, with examples (`SPOKEN_RULE`, `src/services/spokenTurn.ts`).
  The same question to the same 4B model: "Oh, the budget's a bit tight this
  month. You're over on groceries, mostly."
- Sentences that are ready are said in one breath (up to 32 words), so the
  melody carries across them; each used to start over.
- Eve is the default voice. Amounts and hours are said as people say them.
- What is left between this and ChatGPT's voice: that one hears and speaks
  with one model; here a voice reads words, and cannot take its tone from how
  he sounded.

**Made a conversation (2026-12-26), after he used Talk.** His words: "It
should feel more like a conversation"; "the model waits until it had one
tasks to respond. This is wrong"; "when I take a pause to think while
talking, the voice ends"; "The voice sounds robotic and not natural at all."
- *Pauses.* It no longer goes by silence. Smart Turn v3.2 (pipecat, BSD
  2-Clause, 9 MB) judges from how it was said whether he is done; words that
  cannot end there ("and", "to the") hold it open as well. Done: it answers
  after half a second. Not done: it waits 4 seconds (a setting: 2, 4 or 8).
- *Going on after it was sent.* As he speaks again the answer stops, unless
  it has already used a tool, and both parts go as one message. Nothing said
  is ever queued. Once a tool was used, what he adds turns the answer
  (`spokenSend.ts`).
- *Speaking while it works.* A spoken message tells the model to say what it
  is about to do before each step, and each piece is spoken as it is written.
  Quiet for 2.5 seconds, the app says a word itself, then every 12 seconds.
  Autopilot says what it is doing now and then.
- *Quicker.* A spoken question is answered without reasoning first (a
  setting, Think Before Answering Aloud, turns it on).
- *The voice.* Kyutai Pocket TTS (CC BY 4.0, 125 MB and about 6 MB a voice)
  in place of Kokoro: it carries on a real person's recording instead of
  reading a table of sounds. 21 voices, run by the app's own model runner.
  Its speed setting went: the model has none.
- *Set aside.* Breeze TTS 2 scores highest of what fits the card, but needs
  one developer's own program and 3.6 GB; not built. Chatterbox scores under
  Kokoro in the arena read.
- Voice: Check How Fast It Is Here times listening and speaking on the
  machine it runs on.

**Made live (2026-12-26), after he used it.** His words: "both work, but not
well. There is a lag. I can't see a stream of what I say as I say it. It
feels clunky."
- The cause was the design: every half second it read everything said so far
  again from the start, and Talk showed nothing until a second's silence.
- Words are now written as they are said, by a listener made for it (NVIDIA
  Nemotron Speech Streaming 0.6B English, NVIDIA Open Model License, 662 MB,
  on the processor): 0.16 s of sound at a time, never rewritten. When
  dictation stops, Parakeet hears the whole of it once more and puts right
  what it heard better, unless the text was touched or sent. Two listeners,
  as RealtimeSTT pairs them.
- Talk shows what it hears as it is said, sends after 0.7 s of silence, and
  begins to speak while the answer is still being written
  (`api.chat.onDidWrite`).
- Also mended: the models were unloaded after two minutes (now an hour, and
  the listener is loaded when Parallx opens); speaking and listening shared a
  worker (each has its own lane now); the button's ring made the chat read
  its skills again about fifteen times a second.
- Measured in the cloud, 4 cores, no graphics card: Talk sent 5.3 s after the
  last word appeared, now 0.8 to 0.9 s; the voice is heard 1.0 s after the
  chat is asked, with a stand-in model that answers at once.
- English only while speaking; Parakeet's other languages come only at the
  end. Not timed on his machine.
- Checks: the chat's list of files (`chatGateCompliance.test.ts`) has the new
  `followAnswers.ts`, allowed to import no other part of the chat.

**Dictation is built (2026-12-26),** on his go ("automatically work through
all parts of this including dictation until we are done"). An extension,
`ext/voice`, off until turned on.
- A microphone beside Send, and Ctrl+Shift+Space. The words appear as they
  are said and wait in the box to be read before they are sent; Escape puts
  back what was there. The button's ring moves with the voice.
- Parakeet TDT 0.6B v3 (CC BY 4.0) through the app's own model runner, on
  the processor; 660 MB, fetched once when he says so. Nothing is sent
  anywhere.
- A check changed with it: `chatGateCompliance.test.ts` keeps a list of every
  file in the chat and what each may import. The two new files behind the
  button beside Send were added to it (`chatInputActions.ts`, allowed to
  import no other part of the chat, and its stylesheet). No rule was loosened.
- The chat's part is generic: `api.chat.registerInputAction` (a button
  beside Send that runs a command) and `api.chat.currentInput`.
- Proved in the cloud: a 13 s recording written word for word in 0.65 s on
  4 processor cores, outside the app. Inside it, played into the
  microphone, the first words came after 4 s and the last 3 s after the
  end, on the same machine. `voice-dictate-probe` 7 of 7.
- Not known: his microphone, his voice, the delay on his machine.

**Answers aloud and hands-free are built (2026-12-26).**
- Talk, a second button beside Send (Ctrl+Alt+Space): what is said goes to
  the chat and the answer is read aloud. Speaking over it stops it.
- Listen From the Start (a setting, off): Parallx listens whenever it is
  open and does what follows its name, "Parallax, ...". Nothing needs to be
  pressed.
- The voice is Kokoro 82M (Apache 2.0), 92 MB, on the processor, with four
  voices to choose from. An answer is made fit for the ear first: no code or
  tables, numbers and money as they are said, about 90 words and then "The
  rest is on the screen."
- A command can name the words that run it (`spoken` in a manifest): "stop",
  "yes" and "no" work Autopilot this way. A tool with something to say
  aloud runs `speech.say`. The core names neither tool.
- Proved in the cloud (`voice-talk-probe`, 5 of 5): a recording calling it by
  name, nothing pressed; the chat was asked "Make a new page called
  Groceries."; the answer was spoken, and the listener wrote it back word
  for word.
- Not known: how well it hears him across a room, whether it hears itself
  through his speakers, whether it wakes when it should not.

**What it is.** Qwen3-ASR (0.6B and 1.7B): speech recognition plus
forced alignment (word timestamps). Qwen3-TTS and Breeze TTS 2: voice
design from a plain description, cloning from a short sample, streaming.
The extension: dictate into a page; read a page or a flashcard deck
aloud; in Creations, give each character a described voice so a chat can
be heard; transcripts of his own recordings linked to the moment.

**Gate.** Polish first, by his call. Not started until he reopens it.

**He raised it again (2026-12-26):** "what if we gave it a voice, not some
siri robotic voice, but a real one. We add a feature to be able to do
voice transcription, where I can speak and the AI writes what I say in
chat? We could even go as far as full on conversation feature." So the
wish is now dictation into the chat, a natural voice, and conversation
after that. Whether this opens the gate is his to say.

**Research (2026-11-12, each model's own card, repository or licence
page read that day; the two rankings read from their own data).**

- *All three named models exist, and none is the pick.* Qwen3-ASR
  (Apache 2.0) needs a second model for word timings, five minutes at a
  time, and streams only through a Linux-style server. Qwen3-TTS (Apache
  2.0) was measured by a user slower than real time on an RTX 5090 under
  Windows in the official package (issue 89), has no streaming in that
  package, and both issues were closed "not planned". Breeze TTS 2 is
  BreezeBlue's, and its weights are "for research and non-commercial use
  only".
- *Listening.* On the Open ASR Leaderboard (data version 10-11-2026) the
  0.6B Parakeet models now beat Whisper: parakeet-tdt-0.6b-v3 7.04,
  whisper-large-v3 8.24, whisper-large-v3-turbo 8.75. Qwen3-ASR-1.7B is
  6.15; the best open model with timings and speakers built in, NVIDIA
  Nemotron 3.5 Transcribe (6.13), is 34B and will not share a card with
  a chat model.
- *Speaking.* The best-ranked open voices carry strings: Fish Audio
  Drama 3 (35B, free under $500k revenue), Breeze TTS 2 (non-commercial).
  Permissive ones: Kokoro-82M (Apache, runs without a GPU, fixed voices),
  Phonon 31M (Apache, English, 64 MB), VoxCPM2 (Apache, 2B, a voice from
  a written description, cloning, streaming, about 8 GB as stated),
  Ming-3.0-tts (MIT, 0.5B, three weeks old, tested on data-centre cards
  only), the MOSS-TTS family (Apache). Chatterbox was retired by its
  maker in August 2026.
- *Products.* Handy and Superwhisper both ship Parakeet for dictation:
  one shortcut, hold or toggle, the text lands where the cursor is.
  SillyTavern's character voices are a voice map: one voice per
  character from a list, "Only narrate quotes", a play button on each
  message. None of the documented flows makes a voice from a
  description.
- *Runtimes with no Python:* transcribe.cpp (MIT, JavaScript bindings,
  many listening models) and sherpa-onnx (Apache, a Node addon,
  listening and speaking).

**Recommendation (Claude's, 2026-11-12; his yes owed, and the gate
above still holds: this opens nothing).**

- *Scope, by his call (2026-11-12):* "I only care about AI chat for
  voice, not Creations AI characters." Voice is talking to the AI chat
  and hearing it answer. Character voices, voices made from a
  description and cloning are out, and with them VoxCPM2, Ming and the
  consent question. Dictating into a page and reading a page or a deck
  aloud are not asked for either.
- *Speaking to the chat:* Parakeet-TDT-0.6b-v3. Small enough to sit
  beside the chat model or run without a GPU, with punctuation. It is
  push to talk: he holds a key or the mic button, speaks, and the words
  land in the chat box. Words appearing as he speaks, or a hands-free
  conversation that knows when he has stopped, would add the same-size
  NVIDIA streaming model and a voice detector; not asked yet.
- *The chat answering aloud:* Kokoro-82M, off the GPU so it never
  competes with the chat model, speaking the reply sentence by sentence
  while it is still being written, with a way to stop it.
- *How it stays modular:* the chat is core and Voice is an extension, so
  the chat gains two generic contribution points (something that fills
  the input, something that reads a reply) and Voice registers into
  them. Turned off, the mic and the speaker button go.
- *Checked against the app (2026-11-12).* The chat's extension points
  today are tools, drop handlers and answer forms
  (`parallx.chat`); the two points above do not exist and are the first
  build. Both models are small ONNX files, so they belong in the app's
  own model runner (fetched on a click, by hash, no Python), not in a
  new engine. Neither touches Ollama, so the engine broker and his chat
  model are left alone. Kokoro has a JavaScript build (SillyTavern runs
  it in the browser); how Parakeet's decoding runs in the runner is to
  be checked before anything else.
- *Passed over:* the three named models, for the reasons above; Whisper
  (now behind Parakeet); every voice-design and cloning model.
- *First step, when he reopens Voice:* his ear. One chat answer read by
  Kokoro and by Phonon, and his own speech through Parakeet into the
  chat box.

**Second pass (2026-11-12), for his build.** His words: the app is
personal, never sold or published, so decisions are made for his
machine and any licence that allows personal use; and the answer is to
go past the easy one. The recommendation above (push to talk, a plain
reading voice) is the floor, not the aim. Research read that day:

- *Nobody has turn-taking solved.* TurnBench (2026-08-27): "No system
  is simultaneously fast, selective, and high-recall." Kyutai's semantic
  detector catches 77% of turn ends and 90% of interruptions; Pipecat's
  Smart Turn catches 75% of turn ends and 11% of interruptions.
- *No local stack publishes its delay on a consumer card,* and the open
  ones (Kyutai Unmute, LiveKit Agents, Pipecat) are Linux or WSL.
- *The best-sounding voice that fits is Breeze TTS 2,* and it fits
  badly. A user's figures on an RTX 4090: its fast path takes 17 to
  18 GB; its small build takes 5.3 GB and runs at about real time on an
  idle card; and "Sharing the GPU with another heavy job slows speech
  down 3 to 5x." Beside a chat model that is writing, it would stutter.
- *A list of his words helps recognition, if short.* Phrase boosting
  raised key-phrase scores from 42.5 to 70.4 in its paper (not measured
  on Parakeet v3); speech models given long lists get worse.
- *A spoken answer is a different text.* Listeners preferred answers
  written for the ear in 76.2% of comparisons (EMNLP 2024); OpenAI's
  voice guide: one or two short sentences, numbers read out, a short
  line before a tool runs.

**Recommendation, second pass (Claude's; his yes owed; the gate holds).**
A conversation with the chat in which only the voice touches the
graphics card:

- *Everything that listens runs on the processor:* Parakeet v3 (a
  ten-second turn in about a third of a second, on Windows as it is), a
  detector for "he has finished" and one for "he is interrupting". The
  card stays the chat model's.
- *It knows his words:* each turn the recogniser is handed a short list
  taken from the page that is open and the conversation so far.
- *It says a short answer and writes the full one:* the chat model
  writes the cited answer for the screen and one or two sentences for
  the ear, with marks for how to say them.
- *The voice speaks in one burst.* The short spoken text is made into
  sound in one go, when the chat model is not writing, then played. That
  is what lets the best voice (Breeze TTS 2) be used at all on a shared
  card; Kokoro on the processor is the voice when an answer should be
  spoken as it is written.
- *No headphones:* the microphone and the speech both run inside the
  app's window, where Chromium's echo canceller can hear both.
- *Push to talk always works,* because the detectors will be wrong
  sometimes.
- *First step, when he reopens Voice:* on his card, beside his loaded
  chat model, measure the delay from the end of his sentence to the
  first sound for each voice; then his ear on both.

**Unknown, second pass.** Whether he has or wants WSL (Breeze and most
voices are Linux only); the echo canceller with his speakers; whether
his chat model writes good speaking marks; every delay on a 5090.

**Unknown.** Which runtime carries Parakeet and Kokoro inside the app;
whether he wants push to talk only or a hands-free conversation.
